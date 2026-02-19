/**
 * US-024: X/Twitter OAuth Callback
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
    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?error=twitter_oauth_failed&section=connections`
    );
  }

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${baseUrl}/auth?error=not_authenticated`);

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
        code_verifier: 'challenge',
      }),
    });

    const tokenData = await tokenResponse.json() as {
      access_token?: string;
      refresh_token?: string;
      error?: string;
    };

    if (tokenData.error || !tokenData.access_token) {
      return NextResponse.redirect(
        `${baseUrl}/dashboard/settings?error=twitter_token_failed&section=connections`
      );
    }

    // Fetch user info
    const userResponse = await fetch('https://api.twitter.com/2/users/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const twitterUser = await userResponse.json() as {
      data?: { id?: string; username?: string; name?: string };
    };

    await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'twitter_token',
      p_key_value: tokenData.access_token,
    });

    await supabase.from('user_connections').upsert(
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

    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?twitter_connected=true&section=connections`
    );
  } catch (err) {
    console.error('Twitter OAuth callback error:', err);
    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?error=twitter_oauth_failed&section=connections`
    );
  }
}
