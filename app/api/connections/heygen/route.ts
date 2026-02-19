/**
 * US-023: HeyGen API Key Connection Management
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
    p_key_name: 'heygen_key',
  });

  const { data: connection } = await supabase
    .from('user_connections')
    .select('connected_at, display_name')
    .eq('user_id', user.id)
    .eq('provider', 'heygen')
    .is('revoked_at', null)
    .single();

  return NextResponse.json({
    connected: hasKey === true,
    connected_at: connection?.connected_at,
  });
}

export async function POST(request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = await request.json() as { apiKey?: string };
  const { apiKey } = body;

  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 10) {
    return NextResponse.json({ error: 'Valid HeyGen API key is required' }, { status: 400 });
  }

  // Test the key
  const testResponse = await fetch('https://api.heygen.com/v2/user/remaining_quota', {
    headers: { 'X-Api-Key': apiKey },
  });

  if (!testResponse.ok) {
    return NextResponse.json({ error: 'Invalid HeyGen API key — connection test failed' }, { status: 400 });
  }

  await supabase.rpc('store_api_key', {
    p_user_id: user.id,
    p_key_name: 'heygen_key',
    p_key_value: apiKey,
  });

  await supabase.from('user_connections').upsert(
    {
      user_id: user.id,
      provider: 'heygen',
      provider_user_id: user.id,
      display_name: 'HeyGen API Key',
      access_token_vault_key: `heygen_key_${user.id}`,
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

  await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'heygen_key' });

  await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'heygen');

  return NextResponse.json({ success: true });
}
