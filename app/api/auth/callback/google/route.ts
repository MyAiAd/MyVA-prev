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
import { provisionGoogleCredentials } from '@/lib/n8n-credentials';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  if (error) {
    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?error=google_oauth_denied&section=connections`
    );
  }

  if (!code) {
    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?error=google_no_code&section=connections`
    );
  }

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${baseUrl}/auth?error=not_authenticated`);
  }

  try {
    // Exchange auth code for tokens
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${baseUrl}/api/auth/callback/google`,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenResponse.json() as {
      access_token?: string;
      refresh_token?: string;
      scope?: string;
      error?: string;
    };

    if (tokenData.error || !tokenData.access_token || !tokenData.refresh_token) {
      console.error('Google token exchange failed:', tokenData.error);
      return NextResponse.redirect(
        `${baseUrl}/dashboard/settings?error=google_token_failed&section=connections`
      );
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
    await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'google_refresh',
      p_key_value: tokenData.refresh_token,
    });

    // Store access token in Vault
    await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'google_access',
      p_key_value: tokenData.access_token,
    });

    // Provision all Google credentials in n8n (Path B)
    try {
      await provisionGoogleCredentials(
        user.id,
        tokenData.access_token,
        tokenData.refresh_token,
        tokenData.scope ?? ''
      );
    } catch (n8nErr) {
      // Don't block the user — n8n credential provisioning can be retried
      console.error('n8n credential provisioning failed (non-fatal):', n8nErr);
    }

    // Upsert user_connections row
    await supabase.from('user_connections').upsert(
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

    // Also upsert youtube entry (shares Google OAuth)
    await supabase.from('user_connections').upsert(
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

    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?google_connected=true&section=connections`
    );
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?error=google_oauth_failed&section=connections`
    );
  }
}
