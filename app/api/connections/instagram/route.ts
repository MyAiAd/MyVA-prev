/**
 * US-024: Instagram/Facebook OAuth Connection Management
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';

export async function GET() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: connection } = await supabase
    .from('user_connections').select('*').eq('user_id', user.id).eq('provider', 'instagram').is('revoked_at', null).single();

  if (connection) return NextResponse.json({ connected: true, display_name: connection.display_name, connected_at: connection.connected_at });
  return NextResponse.json({ connected: false });
}

export async function POST() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const authUrl = new URL('https://www.facebook.com/v18.0/dialog/oauth');
  authUrl.searchParams.set('client_id', process.env.INSTAGRAM_CLIENT_ID!);
  authUrl.searchParams.set('redirect_uri', `${baseUrl}/api/auth/callback/instagram`);
  authUrl.searchParams.set('scope', 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement');
  authUrl.searchParams.set('state', user.id);
  authUrl.searchParams.set('response_type', 'code');

  return NextResponse.json({ redirect_url: authUrl.toString() });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'instagram_token' });
  await supabase.from('user_connections').update({ revoked_at: new Date().toISOString() }).eq('user_id', user.id).eq('provider', 'instagram');

  return NextResponse.json({ success: true });
}
