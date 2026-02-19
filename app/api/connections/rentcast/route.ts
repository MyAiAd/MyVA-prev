/**
 * RentCast API Key Connection Management
 * RentCast provides US rental market data (rent estimates, market trends, listings).
 * Used by the __ReVa-rentcast workflow.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';

export async function GET() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: hasKey } = await supabase.rpc('has_api_key', {
    p_user_id: user.id,
    p_key_name: 'rentcast_key',
  });

  return NextResponse.json({ connected: hasKey === true });
}

export async function POST(request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = await request.json() as { apiKey?: string };
  const { apiKey } = body;

  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 10) {
    return NextResponse.json({ error: 'Valid RentCast API key is required' }, { status: 400 });
  }

  // Test the key against RentCast API
  const testResponse = await fetch(
    'https://api.rentcast.io/v1/markets?zipCode=90210&historyRange=1',
    { headers: { 'X-Api-Key': apiKey } }
  );

  if (testResponse.status === 401 || testResponse.status === 403) {
    return NextResponse.json({ error: 'Invalid RentCast API key — connection test failed' }, { status: 400 });
  }

  await supabase.rpc('store_api_key', {
    p_user_id: user.id,
    p_key_name: 'rentcast_key',
    p_key_value: apiKey,
  });

  await supabase.from('user_connections').upsert(
    {
      user_id: user.id,
      provider: 'rentcast',
      provider_user_id: user.id,
      display_name: 'RentCast API Key',
      access_token_vault_key: `rentcast_key_${user.id}`,
      metadata: { key_prefix: apiKey.slice(0, 8) + '...' },
      connected_at: new Date().toISOString(),
      revoked_at: null,
    },
    { onConflict: 'user_id,provider' }
  );

  return NextResponse.json({ success: true });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'rentcast_key' });

  await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'rentcast');

  return NextResponse.json({ success: true });
}
