/**
 * US-022: HubSpot Connection Management
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { deleteN8nCredential } from '@/lib/n8n-credentials';

const HUBSPOT_SCOPES = [
  'crm.objects.contacts.read',
  'crm.objects.contacts.write',
  'crm.objects.companies.read',
  'crm.objects.deals.read',
].join(' ');

export async function GET() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: connection } = await supabase
    .from('user_connections')
    .select('*')
    .eq('user_id', user.id)
    .eq('provider', 'hubspot')
    .is('revoked_at', null)
    .single();

  if (connection) {
    return NextResponse.json({
      connected: true,
      display_name: connection.display_name,
      metadata: connection.metadata,
      connected_at: connection.connected_at,
    });
  }
  return NextResponse.json({ connected: false });
}

export async function POST() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const redirectUri = `${baseUrl}/api/auth/callback/hubspot`;

  const authUrl = new URL('https://app.hubspot.com/oauth/authorize');
  authUrl.searchParams.set('client_id', process.env.HUBSPOT_CLIENT_ID!);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', HUBSPOT_SCOPES);
  authUrl.searchParams.set('state', user.id);

  return NextResponse.json({ redirect_url: authUrl.toString() });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'hubspot_token' });

  try {
    await deleteN8nCredential(user.id, 'hubspotApi');
  } catch (err) {
    console.error('n8n credential deletion failed (non-fatal):', err);
  }

  await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'hubspot');

  return NextResponse.json({ success: true });
}

export { GET as HEAD };
