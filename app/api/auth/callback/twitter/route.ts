/**
 * US-024: X/Twitter OAuth Callback
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { timingSafeEqual } from 'crypto';
import { provisionSocialBearerCredential, revokeSocialBearerCredential } from '@/lib/n8n-credentials';
import { buildOauthRedirectUrl, sanitizeOauthReturnTo } from '@/lib/oauth-return';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const returnTo = sanitizeOauthReturnTo(request.cookies.get('twitter_oauth_return_to')?.value);

  const clearOauthCookies = (response: NextResponse) => {
    response.cookies.set('twitter_oauth_state', '', { path: '/api/auth/callback/twitter', maxAge: 0 });
    response.cookies.set('twitter_oauth_verifier', '', { path: '/api/auth/callback/twitter', maxAge: 0 });
    response.cookies.set('twitter_oauth_return_to', '', { path: '/api/auth/callback/twitter', maxAge: 0 });
    return response;
  };
  const redirectWithError = (errorCode: string) =>
    clearOauthCookies(
      NextResponse.redirect(
        buildOauthRedirectUrl(baseUrl, returnTo, {
          error: errorCode,
          section: 'connections',
        })
      )
    );
  const redirectWithSuccess = () =>
    clearOauthCookies(
      NextResponse.redirect(
        buildOauthRedirectUrl(baseUrl, returnTo, {
          twitter_connected: 'true',
          section: 'connections',
        })
      )
    );

  if (error || !code) return redirectWithError('twitter_oauth_failed');

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return redirectWithError('not_authenticated');

  const storedState = request.cookies.get('twitter_oauth_state')?.value;
  if (!state || !storedState || state.length !== storedState.length) {
    return redirectWithError('twitter_state_mismatch');
  }
  if (!timingSafeEqual(Buffer.from(state), Buffer.from(storedState)) || !state.startsWith(`${user.id}:`)) {
    return redirectWithError('twitter_state_mismatch');
  }

  const codeVerifier = request.cookies.get('twitter_oauth_verifier')?.value;
  if (!codeVerifier) {
    return redirectWithError('twitter_pkce_missing');
  }

  if (!process.env.TWITTER_CLIENT_ID || !process.env.TWITTER_CLIENT_SECRET) {
    return redirectWithError('twitter_oauth_not_configured');
  }

  try {
    const redirectUri = `${baseUrl}/api/auth/callback/twitter`;
    const credentials = Buffer.from(
      `${process.env.TWITTER_CLIENT_ID}:${process.env.TWITTER_CLIENT_SECRET}`
    ).toString('base64');

    const tokenResponse = await fetch('https://api.twitter.com/2/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${credentials}`,
      },
      body: new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      }),
    });

    const tokenData = await tokenResponse.json().catch(() => ({})) as {
      access_token?: string;
      refresh_token?: string;
      error?: string;
    };

    if (!tokenResponse.ok || tokenData.error || !tokenData.access_token) {
      return redirectWithError('twitter_token_failed');
    }

    // Fetch user info
    const userResponse = await fetch('https://api.twitter.com/2/users/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const twitterUser = await userResponse.json() as {
      data?: { id?: string; username?: string; name?: string };
    };

    const vaultStore = await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'twitter_token',
      p_key_value: tokenData.access_token,
    });
    if (vaultStore.error) {
      return redirectWithError('twitter_store_token_failed');
    }

    try {
      await provisionSocialBearerCredential(user.id, 'twitter', tokenData.access_token);
    } catch (err) {
      await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'twitter_token' });
      console.error('n8n Twitter credential provisioning failed:', err);
      return redirectWithError('twitter_n8n_provision_failed');
    }

    const upsert = await supabase.from('user_connections').upsert(
      {
        user_id: user.id,
        provider: 'twitter',
        provider_user_id: twitterUser.data?.id ?? user.id,
        display_name: `@${twitterUser.data?.username ?? 'unknown'}`,
        access_token_vault_key: `twitter_token_${user.id}`,
        metadata: {
          username: twitterUser.data?.username,
          name: twitterUser.data?.name,
          has_refresh_token: !!tokenData.refresh_token,
        },
        connected_at: new Date().toISOString(),
        revoked_at: null,
      },
      { onConflict: 'user_id,provider' }
    );
    if (upsert.error) {
      await Promise.allSettled([
        supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'twitter_token' }),
        revokeSocialBearerCredential(user.id, 'twitter'),
      ]);
      return redirectWithError('twitter_connection_upsert_failed');
    }

    return redirectWithSuccess();
  } catch (err) {
    console.error('Twitter OAuth callback error:', err);
    return redirectWithError('twitter_oauth_failed');
  }
}
