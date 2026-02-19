/**
 * US-024: X/Twitter OAuth 2.0 Connection Management
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { revokeSocialBearerCredential } from '@/lib/n8n-credentials';
import { sanitizeOauthReturnTo } from '@/lib/oauth-return';

export const runtime = 'nodejs';

function base64UrlEncode(input: Buffer): string {
  return input
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export async function GET() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: connection } = await supabase
    .from('user_connections')
    .select('*')
    .eq('user_id', user.id)
    .eq('provider', 'twitter')
    .is('revoked_at', null)
    .single();

  if (connection) {
    return NextResponse.json({
      connected: true,
      username: connection.display_name,
      connected_at: connection.connected_at,
    });
  }
  return NextResponse.json({ connected: false });
}

export async function POST(request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const redirectUri = `${baseUrl}/api/auth/callback/twitter`;
  if (!process.env.TWITTER_CLIENT_ID) {
    return NextResponse.json({ error: 'Twitter OAuth is not configured' }, { status: 500 });
  }

  const oauthState = `${user.id}:${randomUUID()}`;
  const returnTo = sanitizeOauthReturnTo(new URL(request.url).searchParams.get('return_to'));
  const codeVerifier = base64UrlEncode(randomBytes(48));
  const codeChallenge = base64UrlEncode(createHash('sha256').update(codeVerifier).digest());

  const authUrl = new URL('https://twitter.com/i/oauth2/authorize');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', process.env.TWITTER_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', 'tweet.read tweet.write users.read offline.access');
  authUrl.searchParams.set('state', oauthState);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  const response = NextResponse.json({ redirect_url: authUrl.toString() });
  response.cookies.set('twitter_oauth_state', oauthState, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/twitter',
    maxAge: 60 * 10,
  });
  response.cookies.set('twitter_oauth_verifier', codeVerifier, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/twitter',
    maxAge: 60 * 10,
  });
  response.cookies.set('twitter_oauth_return_to', returnTo, {
    httpOnly: true,
    secure: baseUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/callback/twitter',
    maxAge: 60 * 10,
  });
  return response;
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const vaultDelete = await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'twitter_token' });
  if (vaultDelete.error) {
    return NextResponse.json({ error: 'Failed to delete Twitter token from Vault' }, { status: 500 });
  }

  try {
    await revokeSocialBearerCredential(user.id, 'twitter');
  } catch (err) {
    console.error('n8n Twitter credential deletion failed:', err);
    return NextResponse.json({ error: 'Failed to delete Twitter credential from n8n' }, { status: 502 });
  }

  const revokeUpdate = await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'twitter');
  if (revokeUpdate.error) {
    return NextResponse.json({ error: 'Failed to mark Twitter connection as revoked' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
