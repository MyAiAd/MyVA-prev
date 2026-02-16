/**
 * US-082: GitHub OAuth Callback
 * Handles OAuth flow for GitHub integration
 */

import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const state = requestUrl.searchParams.get('state');
  const next = requestUrl.searchParams.get('next') || '/dashboard/settings';

  if (!code) {
    return NextResponse.redirect(new URL('/dashboard/settings?error=no_code', request.url));
  }

  try {
    const supabase = createRouteHandlerClient({ cookies });

    // Get user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.redirect(new URL('/auth?error=not_authenticated', request.url));
    }

    // Exchange code for access token
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
      }),
    });

    const tokenData = await tokenResponse.json();

    if (tokenData.error) {
      console.error('GitHub OAuth error:', tokenData);
      return NextResponse.redirect(
        new URL(`/dashboard/settings?error=github_oauth_failed`, request.url)
      );
    }

    const accessToken = tokenData.access_token;

    // Get GitHub user info
    const userResponse = await fetch('https://api.github.com/user', {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/vnd.github.v3+json',
      },
    });

    const githubUser = await userResponse.json();

    // Store access token in Vault
    const { data: vaultKey, error: vaultError } = await supabase.rpc('store_api_key', {
      user_id: user.id,
      key_name: `github_token`,
      key_value: accessToken,
    });

    if (vaultError) {
      console.error('Vault storage error:', vaultError);
      return NextResponse.redirect(
        new URL(`/dashboard/settings?error=vault_failed`, request.url)
      );
    }

    // Store connection metadata in user_connections table
    const { error: connectionError } = await supabase
      .from('user_connections')
      .upsert({
        user_id: user.id,
        provider: 'github',
        provider_user_id: githubUser.id.toString(),
        access_token_vault_key: vaultKey,
        metadata: {
          username: githubUser.login,
          name: githubUser.name,
          avatar_url: githubUser.avatar_url,
          scopes: tokenData.scope?.split(',') || [],
        },
        connected_at: new Date().toISOString(),
        revoked_at: null,
      }, {
        onConflict: 'user_id,provider',
      });

    if (connectionError) {
      console.error('Connection storage error:', connectionError);
      return NextResponse.redirect(
        new URL(`/dashboard/settings?error=connection_failed`, request.url)
      );
    }

    // Success! Redirect to settings
    return NextResponse.redirect(
      new URL(`${next}?github_connected=true`, request.url)
    );
  } catch (error) {
    console.error('GitHub OAuth error:', error);
    return NextResponse.redirect(
      new URL(`/dashboard/settings?error=oauth_failed`, request.url)
    );
  }
}
