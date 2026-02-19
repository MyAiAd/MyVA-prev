/**
 * US-023: Tavily API Key Connection Management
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
    p_key_name: 'tavily_key',
  });

  return NextResponse.json({ connected: hasKey === true });
}

export async function POST(request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = await request.json() as { apiKey?: string };
  const { apiKey } = body;

  if (!apiKey || typeof apiKey !== 'string' || !apiKey.startsWith('tvly-')) {
    return NextResponse.json({ error: 'Valid Tavily API key is required (must start with tvly-)' }, { status: 400 });
  }

  // Test the key
  const testResponse = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey, query: 'test', max_results: 1 }),
  });

  if (!testResponse.ok && testResponse.status === 401) {
    return NextResponse.json({ error: 'Invalid Tavily API key — connection test failed' }, { status: 400 });
  }

  await supabase.rpc('store_api_key', {
    p_user_id: user.id,
    p_key_name: 'tavily_key',
    p_key_value: apiKey,
  });

  await supabase.from('user_connections').upsert(
    {
      user_id: user.id,
      provider: 'tavily',
      provider_user_id: user.id,
      display_name: 'Tavily API Key',
      access_token_vault_key: `tavily_key_${user.id}`,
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

  await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'tavily_key' });

  await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'tavily');

  return NextResponse.json({ success: true });
}
