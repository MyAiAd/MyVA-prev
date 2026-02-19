/**
 * US-022: HubSpot OAuth Callback
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { timingSafeEqual } from 'crypto';
import { provisionHubSpotCredential, revokeHubSpotCredential } from '@/lib/n8n-credentials';
import { buildOauthRedirectUrl, sanitizeOauthReturnTo } from '@/lib/oauth-return';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const returnTo = sanitizeOauthReturnTo(request.cookies.get('hubspot_oauth_return_to')?.value);

  const redirectWithError = (errorCode: string) => {
    const response = NextResponse.redirect(
      buildOauthRedirectUrl(baseUrl, returnTo, {
        error: errorCode,
        section: 'connections',
      })
    );
    response.cookies.set('hubspot_oauth_state', '', {
      path: '/api/auth/callback/hubspot',
      maxAge: 0,
    });
    response.cookies.set('hubspot_oauth_return_to', '', {
      path: '/api/auth/callback/hubspot',
      maxAge: 0,
    });
    return response;
  };

  const redirectWithSuccess = () => {
    const response = NextResponse.redirect(
      buildOauthRedirectUrl(baseUrl, returnTo, {
        hubspot_connected: 'true',
        section: 'connections',
      })
    );
    response.cookies.set('hubspot_oauth_state', '', {
      path: '/api/auth/callback/hubspot',
      maxAge: 0,
    });
    response.cookies.set('hubspot_oauth_return_to', '', {
      path: '/api/auth/callback/hubspot',
      maxAge: 0,
    });
    return response;
  };

  if (error || !code) return redirectWithError('hubspot_oauth_failed');

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return redirectWithError('not_authenticated');
  }

  const storedState = request.cookies.get('hubspot_oauth_state')?.value;
  if (!state || !storedState || state.length !== storedState.length) {
    return redirectWithError('hubspot_state_mismatch');
  }
  if (!timingSafeEqual(Buffer.from(state), Buffer.from(storedState)) || !state.startsWith(`${user.id}:`)) {
    return redirectWithError('hubspot_state_mismatch');
  }

  if (!process.env.HUBSPOT_CLIENT_ID || !process.env.HUBSPOT_CLIENT_SECRET) {
    return redirectWithError('hubspot_oauth_not_configured');
  }

  try {
    const tokenResponse = await fetch('https://api.hubapi.com/oauth/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env.HUBSPOT_CLIENT_ID,
        client_secret: process.env.HUBSPOT_CLIENT_SECRET,
        redirect_uri: `${baseUrl}/api/auth/callback/hubspot`,
        code,
      }),
    });

    const tokenData = await tokenResponse.json().catch(() => ({})) as {
      access_token?: string;
      refresh_token?: string;
      hub_id?: number;
      expires_in?: number;
      error?: string;
    };

    if (!tokenResponse.ok || tokenData.error || !tokenData.access_token) {
      return redirectWithError('hubspot_token_failed');
    }

    // Store token in Vault
    const vaultStore = await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'hubspot_token',
      p_key_value: tokenData.access_token,
    });
    if (vaultStore.error) {
      return redirectWithError('hubspot_store_token_failed');
    }

    // Provision n8n credential
    try {
      await provisionHubSpotCredential(user.id, tokenData.access_token);
    } catch (n8nErr) {
      await Promise.allSettled([
        supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'hubspot_token' }),
        revokeHubSpotCredential(user.id),
      ]);
      console.error('n8n HubSpot credential provisioning failed:', n8nErr);
      return redirectWithError('hubspot_n8n_provision_failed');
    }

    // Upsert user_connections
    const upsert = await supabase.from('user_connections').upsert(
      {
        user_id: user.id,
        provider: 'hubspot',
        provider_user_id: String(tokenData.hub_id ?? user.id),
        display_name: tokenData.hub_id ? `HubSpot Hub #${tokenData.hub_id}` : 'HubSpot Account',
        access_token_vault_key: `hubspot_token_${user.id}`,
        metadata: {
          hub_id: tokenData.hub_id,
          has_refresh_token: !!tokenData.refresh_token,
          expires_in: tokenData.expires_in,
        },
        connected_at: new Date().toISOString(),
        revoked_at: null,
      },
      { onConflict: 'user_id,provider' }
    );
    if (upsert.error) {
      return redirectWithError('hubspot_connection_upsert_failed');
    }

    return redirectWithSuccess();
  } catch (err) {
    console.error('HubSpot OAuth callback error:', err);
    return redirectWithError('hubspot_oauth_failed');
  }
}
