/**
 * US-024: Instagram/Facebook OAuth Connection Management
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { randomUUID } from 'crypto';
import { revokeSocialBearerCredential } from '@/lib/n8n-credentials';
import { sanitizeOauthReturnTo } from '@/lib/oauth-return';

export const runtime = 'nodejs';

export async function GET() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: connection } = await supabase
    .from('user_connections').select('*').eq('user_id', user.id).eq('provider', 'instagram').is('revoked_at', null).single();

  if (connection) return NextResponse.json({ connected: true, display_name: connection.display_name, connected_at: connection.connected_at });
  return NextResponse.json({ connected: false });
}

export async function POST(request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  if (!process.env.INSTAGRAM_CLIENT_ID) {
    return NextResponse.json({ error: 'Instagram OAuth is not configured' }, { status: 500 });
  }
  const oauthState = `${user.id}:${randomUUID()}`;
  const returnTo = sanitizeOauthReturnTo(new URL(request.url).searchParams.get('return_to'));
  const authUrl = new URL('https://www.facebook.com/v18.0/dialog/oauth');
  authUrl.searchParams.set('client_id', process.env.INSTAGRAM_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', `${baseUrl}/api/auth/callback/instagram`);
  authUrl.searchParams.set('scope', 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement');
  authUrl.searchParams.set('state', oauthState);
  authUrl.searchParams.set('response_type', 'code');

  const response = NextResponse.json({ redirect_url: authUrl.toString() });
  response.cookies.set('instagram_oauth_state', oauthState, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/instagram',
    maxAge: 60 * 10,
  });
  response.cookies.set('instagram_oauth_return_to', returnTo, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/instagram',
    maxAge: 60 * 10,
  });
  return response;
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const vaultDelete = await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'instagram_token' });
  if (vaultDelete.error) {
    return NextResponse.json({ error: 'Failed to delete Instagram token from Vault' }, { status: 500 });
  }
  try {
    await revokeSocialBearerCredential(user.id, 'instagram');
  } catch (err) {
    console.error('n8n Instagram credential deletion failed:', err);
    return NextResponse.json({ error: 'Failed to delete Instagram credential from n8n' }, { status: 502 });
  }
  const revokeUpdate = await supabase.from('user_connections').update({ revoked_at: new Date().toISOString() }).eq('user_id', user.id).eq('provider', 'instagram');
  if (revokeUpdate.error) {
    return NextResponse.json({ error: 'Failed to mark Instagram connection as revoked' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
