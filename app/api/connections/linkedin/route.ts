/**
 * US-024: LinkedIn OAuth Connection Management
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
    .from('user_connections').select('*').eq('user_id', user.id).eq('provider', 'linkedin').is('revoked_at', null).single();

  if (connection) return NextResponse.json({ connected: true, display_name: connection.display_name, connected_at: connection.connected_at });
  return NextResponse.json({ connected: false });
}

export async function POST(request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  if (!process.env.LINKEDIN_CLIENT_ID) {
    return NextResponse.json({ error: 'LinkedIn OAuth is not configured' }, { status: 500 });
  }
  const oauthState = `${user.id}:${randomUUID()}`;
  const returnTo = sanitizeOauthReturnTo(new URL(request.url).searchParams.get('return_to'));

  const authUrl = new URL('https://www.linkedin.com/oauth/v2/authorization');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', process.env.LINKEDIN_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', `${baseUrl}/api/auth/callback/linkedin`);
  authUrl.searchParams.set('scope', 'openid profile email w_member_social');
  authUrl.searchParams.set('state', oauthState);

  const response = NextResponse.json({ redirect_url: authUrl.toString() });
  response.cookies.set('linkedin_oauth_state', oauthState, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/linkedin',
    maxAge: 60 * 10,
  });
  response.cookies.set('linkedin_oauth_return_to', returnTo, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/linkedin',
    maxAge: 60 * 10,
  });
  return response;
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const vaultDelete = await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'linkedin_token' });
  if (vaultDelete.error) {
    return NextResponse.json({ error: 'Failed to delete LinkedIn token from Vault' }, { status: 500 });
  }
  try {
    await revokeSocialBearerCredential(user.id, 'linkedin');
  } catch (err) {
    console.error('n8n LinkedIn credential deletion failed:', err);
    return NextResponse.json({ error: 'Failed to delete LinkedIn credential from n8n' }, { status: 502 });
  }
  const revokeUpdate = await supabase.from('user_connections').update({ revoked_at: new Date().toISOString() }).eq('user_id', user.id).eq('provider', 'linkedin');
  if (revokeUpdate.error) {
    return NextResponse.json({ error: 'Failed to mark LinkedIn connection as revoked' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
