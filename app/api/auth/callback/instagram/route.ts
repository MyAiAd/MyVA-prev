/**
 * US-024: Instagram/Facebook OAuth Callback
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  if (error || !code) {
    return NextResponse.redirect(`${baseUrl}/dashboard/settings?error=instagram_oauth_failed&section=connections`);
  }

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${baseUrl}/auth?error=not_authenticated`);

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

    const tokenData = await tokenResponse.json() as { access_token?: string; error?: { message?: string } };
    if (tokenData.error || !tokenData.access_token) {
      return NextResponse.redirect(`${baseUrl}/dashboard/settings?error=instagram_token_failed&section=connections`);
    }

    // Get Instagram business account
    const meResponse = await fetch(
      `https://graph.facebook.com/v18.0/me?fields=id,name,instagram_business_account&access_token=${tokenData.access_token}`
    );
    const meData = await meResponse.json() as { id?: string; name?: string; instagram_business_account?: { id?: string } };

    const igAccountId = meData.instagram_business_account?.id;

    await supabase.rpc('store_api_key', { p_user_id: user.id, p_key_name: 'instagram_token', p_key_value: tokenData.access_token });

    await supabase.from('user_connections').upsert({
      user_id: user.id, provider: 'instagram',
      provider_user_id: igAccountId ?? meData.id ?? user.id,
      display_name: meData.name ?? 'Instagram Account',
      access_token_vault_key: `instagram_token_${user.id}`,
      metadata: { fb_user_id: meData.id, ig_account_id: igAccountId, name: meData.name },
      connected_at: new Date().toISOString(), revoked_at: null,
    }, { onConflict: 'user_id,provider' });

    return NextResponse.redirect(`${baseUrl}/dashboard/settings?instagram_connected=true&section=connections`);
  } catch (err) {
    console.error('Instagram OAuth callback error:', err);
    return NextResponse.redirect(`${baseUrl}/dashboard/settings?error=instagram_oauth_failed&section=connections`);
  }
}
