/**
 * US-021: Google Workspace OAuth Callback
 * Handles OAuth 2.0 authorization code flow for Google integration.
 *
 * Scopes requested:
 *   gmail.send, gmail.readonly, gmail.modify, calendar.events, calendar.readonly,
 *   drive.file, drive.readonly, docs, sheets, youtube.upload (youtube shared)
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { timingSafeEqual } from 'crypto';
import { provisionGoogleCredentials, revokeGoogleCredentials } from '@/lib/n8n-credentials';
import { buildOauthRedirectUrl, sanitizeOauthReturnTo } from '@/lib/oauth-return';

export const runtime = 'nodejs';

async function invokeProactiveSetup(baseUrl: string, userId: string) {
  const internalToken = process.env.INTERNAL_SERVICE_TOKEN;
  if (!internalToken) {
    return {
      gmail: { ok: false, reason: 'missing_internal_service_token' },
      calendar: { ok: false, reason: 'missing_internal_service_token' },
    };
  }

  const callSetup = async (path: string) => {
    try {
      const response = await fetch(`${baseUrl}${path}?user_id=${encodeURIComponent(userId)}`, {
        method: 'GET',
        headers: {
          'X-Internal-Token': internalToken,
        },
        signal: AbortSignal.timeout(8000),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        return {
          ok: false,
          reason: payload?.error || `http_${response.status}`,
        };
      }

      return { ok: true, payload };
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof Error ? error.message : 'unknown_setup_error',
      };
    }
  };

  const [gmail, calendar] = await Promise.all([
    callSetup('/api/n8n/gmail-push/setup'),
    callSetup('/api/n8n/calendar-push/setup'),
  ]);

  return { gmail, calendar };
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const returnTo = sanitizeOauthReturnTo(request.cookies.get('google_oauth_return_to')?.value);

  const redirectWithError = (errorCode: string) => {
    const response = NextResponse.redirect(
      buildOauthRedirectUrl(baseUrl, returnTo, {
        error: errorCode,
        section: 'connections',
      })
    );
    response.cookies.set('google_oauth_state', '', {
      path: '/api/auth/callback/google',
      maxAge: 0,
    });
    response.cookies.set('google_oauth_return_to', '', {
      path: '/api/auth/callback/google',
      maxAge: 0,
    });
    return response;
  };

  const redirectWithSuccess = () => {
    const response = NextResponse.redirect(
      buildOauthRedirectUrl(baseUrl, returnTo, {
        google_connected: 'true',
        section: 'connections',
      })
    );
    response.cookies.set('google_oauth_state', '', {
      path: '/api/auth/callback/google',
      maxAge: 0,
    });
    response.cookies.set('google_oauth_return_to', '', {
      path: '/api/auth/callback/google',
      maxAge: 0,
    });
    return response;
  };

  if (error) return redirectWithError('google_oauth_denied');
  if (!code) return redirectWithError('google_no_code');

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return redirectWithError('not_authenticated');
  }

  const storedState = request.cookies.get('google_oauth_state')?.value;
  if (!state || !storedState || state.length !== storedState.length) {
    return redirectWithError('google_state_mismatch');
  }
  if (!timingSafeEqual(Buffer.from(state), Buffer.from(storedState)) || !state.startsWith(`${user.id}:`)) {
    return redirectWithError('google_state_mismatch');
  }

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return redirectWithError('google_oauth_not_configured');
  }

  try {
    // Exchange auth code for tokens
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${baseUrl}/api/auth/callback/google`,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenResponse.json().catch(() => ({})) as {
      access_token?: string;
      refresh_token?: string;
      scope?: string;
      error?: string;
    };

    if (!tokenResponse.ok || tokenData.error || !tokenData.access_token) {
      return redirectWithError('google_token_failed');
    }

    let refreshToken = tokenData.refresh_token;
    if (!refreshToken) {
      // Google may omit refresh_token on subsequent grants; reuse stored refresh if present.
      const { data: existingRefresh } = await supabase.rpc('get_api_key', {
        p_user_id: user.id,
        p_key_name: 'google_refresh',
      });
      refreshToken = existingRefresh ?? undefined;
    }

    if (!refreshToken) {
      return redirectWithError('google_refresh_missing');
    }

    // Fetch user info from Google
    const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const googleUser = await userInfoResponse.json() as {
      id?: string;
      email?: string;
      name?: string;
      picture?: string;
    };

    // Store refresh token in Vault
    const refreshStore = await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'google_refresh',
      p_key_value: refreshToken,
    });
    if (refreshStore.error) {
      return redirectWithError('google_store_refresh_failed');
    }

    // Store access token in Vault
    const accessStore = await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'google_access',
      p_key_value: tokenData.access_token,
    });
    if (accessStore.error) {
      return redirectWithError('google_store_access_failed');
    }

    // Provision all Google credentials in n8n (Path B)
    try {
      await provisionGoogleCredentials(
        user.id,
        tokenData.access_token,
        refreshToken,
        tokenData.scope ?? ''
      );
    } catch (n8nErr) {
      // Roll back stored tokens + partially provisioned credentials to avoid split state.
      await Promise.allSettled([
        supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'google_access' }),
        supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'google_refresh' }),
        revokeGoogleCredentials(user.id),
      ]);
      console.error('n8n credential provisioning failed:', n8nErr);
      return redirectWithError('google_n8n_provision_failed');
    }

    // Upsert user_connections row
    const googleUpsert = await supabase.from('user_connections').upsert(
      {
        user_id: user.id,
        provider: 'google',
        provider_user_id: googleUser.id ?? user.id,
        display_name: googleUser.email,
        access_token_vault_key: `google_refresh_${user.id}`,
        metadata: {
          email: googleUser.email,
          name: googleUser.name,
          picture: googleUser.picture,
          scopes: tokenData.scope?.split(' ') ?? [],
        },
        connected_at: new Date().toISOString(),
        revoked_at: null,
      },
      { onConflict: 'user_id,provider' }
    );
    if (googleUpsert.error) {
      return redirectWithError('google_connection_upsert_failed');
    }

    // Also upsert youtube entry (shares Google OAuth)
    const youtubeUpsert = await supabase.from('user_connections').upsert(
      {
        user_id: user.id,
        provider: 'youtube',
        provider_user_id: googleUser.id ?? user.id,
        display_name: googleUser.email,
        access_token_vault_key: `google_refresh_${user.id}`,
        metadata: { email: googleUser.email, via: 'google' },
        connected_at: new Date().toISOString(),
        revoked_at: null,
      },
      { onConflict: 'user_id,provider' }
    );
    if (youtubeUpsert.error) {
      return redirectWithError('youtube_connection_upsert_failed');
    }

    // Connect-time proactive trigger setup (Gmail Pub/Sub watch + Calendar watch channel).
    const proactiveSetup = await invokeProactiveSetup(baseUrl, user.id);
    if (!proactiveSetup.gmail.ok || !proactiveSetup.calendar.ok) {
      console.warn('[Google OAuth] Proactive setup partially failed', {
        userId: user.id.slice(0, 8),
        gmail: proactiveSetup.gmail,
        calendar: proactiveSetup.calendar,
      });
    }

    return redirectWithSuccess();
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    return redirectWithError('google_oauth_failed');
  }
}
