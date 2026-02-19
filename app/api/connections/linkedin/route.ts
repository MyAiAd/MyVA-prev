/**
 * US-024: LinkedIn OAuth Connection Management
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';

export async function GET() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: connection } = await supabase
    .from('user_connections').select('*').eq('user_id', user.id).eq('provider', 'linkedin').is('revoked_at', null).single();

  if (connection) return NextResponse.json({ connected: true, display_name: connection.display_name, connected_at: connection.connected_at });
  return NextResponse.json({ connected: false });
}

export async function POST() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const authUrl = new URL('https://www.linkedin.com/oauth/v2/authorization');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', process.env.LINKEDIN_CLIENT_ID!);
  authUrl.searchParams.set('redirect_uri', `${baseUrl}/api/auth/callback/linkedin`);
  authUrl.searchParams.set('scope', 'openid profile email w_member_social');
  authUrl.searchParams.set('state', user.id);

  return NextResponse.json({ redirect_url: authUrl.toString() });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'linkedin_token' });
  await supabase.from('user_connections').update({ revoked_at: new Date().toISOString() }).eq('user_id', user.id).eq('provider', 'linkedin');

  return NextResponse.json({ success: true });
}
