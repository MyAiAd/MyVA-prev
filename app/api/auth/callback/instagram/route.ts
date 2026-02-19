/**
 * US-024: Instagram/Facebook OAuth Callback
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
  const returnTo = sanitizeOauthReturnTo(request.cookies.get('instagram_oauth_return_to')?.value);

  const clearStateCookie = (response: NextResponse) => {
    response.cookies.set('instagram_oauth_state', '', { path: '/api/auth/callback/instagram', maxAge: 0 });
    response.cookies.set('instagram_oauth_return_to', '', { path: '/api/auth/callback/instagram', maxAge: 0 });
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
          instagram_connected: 'true',
          section: 'connections',
        })
      )
    );

  if (error || !code) return redirectWithError('instagram_oauth_failed');

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return redirectWithError('not_authenticated');

  const storedState = request.cookies.get('instagram_oauth_state')?.value;
  if (!state || !storedState || state.length !== storedState.length) {
    return redirectWithError('instagram_state_mismatch');
  }
  if (!timingSafeEqual(Buffer.from(state), Buffer.from(storedState)) || !state.startsWith(`${user.id}:`)) {
    return redirectWithError('instagram_state_mismatch');
  }

  if (!process.env.INSTAGRAM_CLIENT_ID || !process.env.INSTAGRAM_CLIENT_SECRET) {
    return redirectWithError('instagram_oauth_not_configured');
  }

  try {
    const redirectUri = `${baseUrl}/api/auth/callback/instagram`;
    const tokenResponse = await fetch('https://graph.facebook.com/v18.0/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.INSTAGRAM_CLIENT_ID!,
        client_secret: process.env.INSTAGRAM_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        code,
      }),
    });

    const tokenData = await tokenResponse.json().catch(() => ({})) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenResponse.ok || tokenData.error || !tokenData.access_token) {
      return redirectWithError('instagram_token_failed');
    }

    // Get Instagram business account
    const meResponse = await fetch(
      `https://graph.facebook.com/v18.0/me?fields=id,name,instagram_business_account&access_token=${tokenData.access_token}`
    );
    const meData = await meResponse.json() as { id?: string; name?: string; instagram_business_account?: { id?: string } };

    const igAccountId = meData.instagram_business_account?.id;

    const vaultStore = await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'instagram_token',
      p_key_value: tokenData.access_token,
    });
    if (vaultStore.error) {
      return redirectWithError('instagram_store_token_failed');
    }

    try {
      await provisionSocialBearerCredential(user.id, 'instagram', tokenData.access_token);
    } catch (err) {
      await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'instagram_token' });
      console.error('n8n Instagram credential provisioning failed:', err);
      return redirectWithError('instagram_n8n_provision_failed');
    }

    const upsert = await supabase.from('user_connections').upsert({
      user_id: user.id, provider: 'instagram',
      provider_user_id: igAccountId ?? meData.id ?? user.id,
      display_name: meData.name ?? 'Instagram Account',
      access_token_vault_key: `instagram_token_${user.id}`,
      metadata: { fb_user_id: meData.id, ig_account_id: igAccountId, name: meData.name },
      connected_at: new Date().toISOString(), revoked_at: null,
    }, { onConflict: 'user_id,provider' });
    if (upsert.error) {
      await Promise.allSettled([
        supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'instagram_token' }),
        revokeSocialBearerCredential(user.id, 'instagram'),
      ]);
      return redirectWithError('instagram_connection_upsert_failed');
    }

    return redirectWithSuccess();
  } catch (err) {
    console.error('Instagram OAuth callback error:', err);
    return redirectWithError('instagram_oauth_failed');
  }
}
