/**
 * US-024: LinkedIn OAuth Callback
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
    return NextResponse.redirect(`${baseUrl}/dashboard/settings?error=linkedin_oauth_failed&section=connections`);
  }

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${baseUrl}/auth?error=not_authenticated`);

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

    const tokenData = await tokenResponse.json() as { access_token?: string; error?: string };
    if (tokenData.error || !tokenData.access_token) {
      return NextResponse.redirect(`${baseUrl}/dashboard/settings?error=linkedin_token_failed&section=connections`);
    }

    // Fetch profile
    const profileResponse = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileResponse.json() as { sub?: string; name?: string; email?: string };

    await supabase.rpc('store_api_key', { p_user_id: user.id, p_key_name: 'linkedin_token', p_key_value: tokenData.access_token });

    await supabase.from('user_connections').upsert({
      user_id: user.id, provider: 'linkedin',
      provider_user_id: profile.sub ?? user.id,
      display_name: profile.name ?? profile.email,
      access_token_vault_key: `linkedin_token_${user.id}`,
      metadata: { name: profile.name, email: profile.email },
      connected_at: new Date().toISOString(), revoked_at: null,
    }, { onConflict: 'user_id,provider' });

    return NextResponse.redirect(`${baseUrl}/dashboard/settings?linkedin_connected=true&section=connections`);
  } catch (err) {
    console.error('LinkedIn OAuth callback error:', err);
    return NextResponse.redirect(`${baseUrl}/dashboard/settings?error=linkedin_oauth_failed&section=connections`);
  }
}
