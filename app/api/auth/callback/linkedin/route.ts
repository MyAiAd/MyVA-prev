/**
 * US-024: LinkedIn OAuth Callback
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
  const returnTo = sanitizeOauthReturnTo(request.cookies.get('linkedin_oauth_return_to')?.value);

  const clearStateCookie = (response: NextResponse) => {
    response.cookies.set('linkedin_oauth_state', '', { path: '/api/auth/callback/linkedin', maxAge: 0 });
    response.cookies.set('linkedin_oauth_return_to', '', { path: '/api/auth/callback/linkedin', maxAge: 0 });
    return response;
  };
  const redirectWithError = (errorCode: string) =>
    clearStateCookie(
      NextResponse.redirect(
        buildOauthRedirectUrl(baseUrl, returnTo, {
          error: errorCode,
          section: 'connections',
        })
      )
    );
  const redirectWithSuccess = () =>
    clearStateCookie(
      NextResponse.redirect(
        buildOauthRedirectUrl(baseUrl, returnTo, {
          linkedin_connected: 'true',
          section: 'connections',
        })
      )
    );

  if (error || !code) return redirectWithError('linkedin_oauth_failed');

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return redirectWithError('not_authenticated');

  const storedState = request.cookies.get('linkedin_oauth_state')?.value;
  if (!state || !storedState || state.length !== storedState.length) {
    return redirectWithError('linkedin_state_mismatch');
  }
  if (!timingSafeEqual(Buffer.from(state), Buffer.from(storedState)) || !state.startsWith(`${user.id}:`)) {
    return redirectWithError('linkedin_state_mismatch');
  }

  if (!process.env.LINKEDIN_CLIENT_ID || !process.env.LINKEDIN_CLIENT_SECRET) {
    return redirectWithError('linkedin_oauth_not_configured');
  }

  try {
    const redirectUri = `${baseUrl}/api/auth/callback/linkedin`;
    const tokenResponse = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: process.env.LINKEDIN_CLIENT_ID!,
        client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
      }),
    });

    const tokenData = await tokenResponse.json().catch(() => ({})) as { access_token?: string; error?: string };
    if (!tokenResponse.ok || tokenData.error || !tokenData.access_token) {
      return redirectWithError('linkedin_token_failed');
    }

    // Fetch profile
    const profileResponse = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileResponse.json() as { sub?: string; name?: string; email?: string };

    const vaultStore = await supabase.rpc('store_api_key', { p_user_id: user.id, p_key_name: 'linkedin_token', p_key_value: tokenData.access_token });
    if (vaultStore.error) {
      return redirectWithError('linkedin_store_token_failed');
    }

    try {
      await provisionSocialBearerCredential(user.id, 'linkedin', tokenData.access_token);
    } catch (err) {
      await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'linkedin_token' });
      console.error('n8n LinkedIn credential provisioning failed:', err);
      return redirectWithError('linkedin_n8n_provision_failed');
    }

    const upsert = await supabase.from('user_connections').upsert({
      user_id: user.id, provider: 'linkedin',
      provider_user_id: profile.sub ?? user.id,
      display_name: profile.name ?? profile.email,
      access_token_vault_key: `linkedin_token_${user.id}`,
      metadata: { name: profile.name, email: profile.email },
      connected_at: new Date().toISOString(), revoked_at: null,
    }, { onConflict: 'user_id,provider' });
    if (upsert.error) {
      await Promise.allSettled([
        supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'linkedin_token' }),
        revokeSocialBearerCredential(user.id, 'linkedin'),
      ]);
      return redirectWithError('linkedin_connection_upsert_failed');
    }

    return redirectWithSuccess();
  } catch (err) {
    console.error('LinkedIn OAuth callback error:', err);
    return redirectWithError('linkedin_oauth_failed');
  }
}
