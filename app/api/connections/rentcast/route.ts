/**
 * RentCast API Key Connection Management
 * RentCast provides US rental market data (rent estimates, market trends, listings).
 * Used by the __ReVa-rentcast workflow.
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
    p_key_name: 'rentcast_key',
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

  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 10) {
    return NextResponse.json({ error: 'Valid RentCast API key is required' }, { status: 400 });
  }

  // Test the key against RentCast API
  let testResponse: Response;
  try {
    testResponse = await fetch(
      'https://api.rentcast.io/v1/markets?zipCode=90210&historyRange=1',
      {
        headers: { 'X-Api-Key': apiKey },
        signal: AbortSignal.timeout(8000),
      }
    );
  } catch {
    return NextResponse.json({ error: 'RentCast connectivity test failed — please retry' }, { status: 502 });
  }

  if (testResponse.status === 401 || testResponse.status === 403) {
    return NextResponse.json({ error: 'Invalid RentCast API key — connection test failed' }, { status: 400 });
  }

  const vaultStore = await supabase.rpc('store_api_key', {
    p_user_id: user.id,
    p_key_name: 'rentcast_key',
    p_key_value: apiKey,
  });
  if (vaultStore.error) {
    return NextResponse.json({ error: 'Failed to store RentCast key' }, { status: 500 });
  }

  try {
    await provisionApiKeyHeaderCredential(user.id, 'rentcast', apiKey);
  } catch (err) {
    await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'rentcast_key' });
    console.error('n8n RentCast credential provisioning failed:', err);
    return NextResponse.json({ error: 'Failed to provision RentCast credential in n8n' }, { status: 502 });
  }

  const upsert = await supabase.from('user_connections').upsert(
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
  if (upsert.error) {
    await Promise.allSettled([
      supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'rentcast_key' }),
      revokeApiKeyHeaderCredential(user.id, 'rentcast'),
    ]);
    return NextResponse.json({ error: 'Failed to persist RentCast connection state' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const vaultDelete = await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'rentcast_key' });
  if (vaultDelete.error) {
    return NextResponse.json({ error: 'Failed to delete RentCast key from Vault' }, { status: 500 });
  }

  try {
    await revokeApiKeyHeaderCredential(user.id, 'rentcast');
  } catch (err) {
    console.error('n8n RentCast credential deletion failed:', err);
    return NextResponse.json({ error: 'Failed to delete RentCast credential from n8n' }, { status: 502 });
  }

  const revokeUpdate = await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'rentcast');
  if (revokeUpdate.error) {
    return NextResponse.json({ error: 'Failed to mark RentCast connection as revoked' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
