/**
 * US-023: Tavily API Key Connection Management
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { provisionApiKeyHeaderCredential, revokeApiKeyHeaderCredential } from '@/lib/n8n-credentials';

export const runtime = 'nodejs';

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

  let body: { apiKey?: string };
  try {
    body = await request.json() as { apiKey?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const { apiKey } = body;

  if (!apiKey || typeof apiKey !== 'string' || !apiKey.startsWith('tvly-')) {
    return NextResponse.json({ error: 'Valid Tavily API key is required (must start with tvly-)' }, { status: 400 });
  }

  // Test the key
  let testResponse: Response;
  try {
    testResponse = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey, query: 'test', max_results: 1 }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return NextResponse.json({ error: 'Tavily connectivity test failed — please retry' }, { status: 502 });
  }

  if (!testResponse.ok && testResponse.status === 401) {
    return NextResponse.json({ error: 'Invalid Tavily API key — connection test failed' }, { status: 400 });
  }

  const vaultStore = await supabase.rpc('store_api_key', {
    p_user_id: user.id,
    p_key_name: 'tavily_key',
    p_key_value: apiKey,
  });
  if (vaultStore.error) {
    return NextResponse.json({ error: 'Failed to store Tavily key' }, { status: 500 });
  }

  try {
    await provisionApiKeyHeaderCredential(user.id, 'tavily', apiKey);
  } catch (err) {
    await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'tavily_key' });
    console.error('n8n Tavily credential provisioning failed:', err);
    return NextResponse.json({ error: 'Failed to provision Tavily credential in n8n' }, { status: 502 });
  }

  const upsert = await supabase.from('user_connections').upsert(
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
  if (upsert.error) {
    await Promise.allSettled([
      supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'tavily_key' }),
      revokeApiKeyHeaderCredential(user.id, 'tavily'),
    ]);
    return NextResponse.json({ error: 'Failed to persist Tavily connection state' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const vaultDelete = await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'tavily_key' });
  if (vaultDelete.error) {
    return NextResponse.json({ error: 'Failed to delete Tavily key from Vault' }, { status: 500 });
  }

  try {
    await revokeApiKeyHeaderCredential(user.id, 'tavily');
  } catch (err) {
    console.error('n8n Tavily credential deletion failed:', err);
    return NextResponse.json({ error: 'Failed to delete Tavily credential from n8n' }, { status: 502 });
  }

  const revokeUpdate = await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'tavily');
  if (revokeUpdate.error) {
    return NextResponse.json({ error: 'Failed to mark Tavily connection as revoked' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
