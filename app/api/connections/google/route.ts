/**
 * US-021: Google Workspace Connection Management
 * GET  — initiate OAuth flow (redirect to Google)
 * DELETE — disconnect (revoke tokens, remove from Vault and n8n)
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { randomUUID } from 'crypto';
import { revokeGoogleCredentials } from '@/lib/n8n-credentials';
import { sanitizeOauthReturnTo } from '@/lib/oauth-return';

export const runtime = 'nodejs';

const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/youtube.upload',
].join(' ');

export async function GET(request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  // Check if already connected
  const { data: connection } = await supabase
    .from('user_connections')
    .select('*')
    .eq('user_id', user.id)
    .eq('provider', 'google')
    .is('revoked_at', null)
    .single();

  if (connection) {
    return NextResponse.json({
      connected: true,
      email: connection.display_name,
      metadata: connection.metadata,
      connected_at: connection.connected_at,
    });
  }

  return NextResponse.json({ connected: false });
}

export async function POST(request: NextRequest) {
  // Initiate OAuth — return redirect URL for client to follow
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const redirectUri = `${baseUrl}/api/auth/callback/google`;
  if (!process.env.GOOGLE_CLIENT_ID) {
    return NextResponse.json({ error: 'Google OAuth is not configured' }, { status: 500 });
  }

  const oauthState = `${user.id}:${randomUUID()}`;
  const returnTo = sanitizeOauthReturnTo(new URL(request.url).searchParams.get('return_to'));

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', GOOGLE_SCOPES);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent'); // Force refresh token issuance
  authUrl.searchParams.set('state', oauthState);

  const response = NextResponse.json({ redirect_url: authUrl.toString() });
  response.cookies.set('google_oauth_state', oauthState, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/google',
    maxAge: 60 * 10,
  });
  response.cookies.set('google_oauth_return_to', returnTo, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/google',
    maxAge: 60 * 10,
  });
  return response;
}

export async function DELETE(_request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  // Revoke Google token
  const { data: refreshToken } = await supabase.rpc('get_api_key', {
    p_user_id: user.id,
    p_key_name: 'google_refresh',
  });

  if (refreshToken) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${refreshToken}`, { method: 'POST' }).catch(() => {
      // Non-fatal — continue cleanup even if revoke fails
    });
  }

  // Remove from Vault
  const refreshDelete = await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'google_refresh' });
  const accessDelete = await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'google_access' });
  if (refreshDelete.error || accessDelete.error) {
    return NextResponse.json({ error: 'Failed to remove Google credentials from Vault' }, { status: 500 });
  }

  // Remove n8n credentials
  try {
    await revokeGoogleCredentials(user.id);
  } catch (err) {
    console.error('n8n credential revocation failed:', err);
    return NextResponse.json({ error: 'Failed to remove Google credentials from n8n' }, { status: 502 });
  }

  // Mark connections as revoked
  const revokeUpdate = await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .in('provider', ['google', 'youtube']);
  if (revokeUpdate.error) {
    return NextResponse.json({ error: 'Failed to mark Google connection as revoked' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
