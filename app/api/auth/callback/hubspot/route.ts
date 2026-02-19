/**
 * US-022: HubSpot OAuth Callback
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { createN8nCredential } from '@/lib/n8n-credentials';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  if (error || !code) {
    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?error=hubspot_oauth_failed&section=connections`
    );
  }

  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${baseUrl}/auth?error=not_authenticated`);
  }

  try {
    const tokenResponse = await fetch('https://api.hubapi.com/oauth/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env.HUBSPOT_CLIENT_ID!,
        client_secret: process.env.HUBSPOT_CLIENT_SECRET!,
        redirect_uri: `${baseUrl}/api/auth/callback/hubspot`,
        code,
      }),
    });

    const tokenData = await tokenResponse.json() as {
      access_token?: string;
      refresh_token?: string;
      hub_id?: number;
      error?: string;
    };

    if (tokenData.error || !tokenData.access_token) {
      return NextResponse.redirect(
        `${baseUrl}/dashboard/settings?error=hubspot_token_failed&section=connections`
      );
    }

    // Store token in Vault
    await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'hubspot_token',
      p_key_value: tokenData.access_token,
    });

    // Provision n8n credential
    try {
      await createN8nCredential(user.id, 'hubspotApi', {
        accessToken: tokenData.access_token,
      });
    } catch (n8nErr) {
      console.error('n8n HubSpot credential provisioning failed (non-fatal):', n8nErr);
    }

    // Upsert user_connections
    await supabase.from('user_connections').upsert(
      {
        user_id: user.id,
        provider: 'hubspot',
        provider_user_id: String(tokenData.hub_id ?? user.id),
        display_name: `HubSpot Hub #${tokenData.hub_id}`,
        access_token_vault_key: `hubspot_token_${user.id}`,
        metadata: {
          hub_id: tokenData.hub_id,
          has_refresh_token: !!tokenData.refresh_token,
        },
        connected_at: new Date().toISOString(),
        revoked_at: null,
      },
      { onConflict: 'user_id,provider' }
    );

    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?hubspot_connected=true&section=connections`
    );
  } catch (err) {
    console.error('HubSpot OAuth callback error:', err);
    return NextResponse.redirect(
      `${baseUrl}/dashboard/settings?error=hubspot_oauth_failed&section=connections`
    );
  }
}
