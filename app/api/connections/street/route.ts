/**
 * Street API Key Connection Management
 * Street provides UK lettings offers and listing data.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { provisionApiKeyHeaderCredential, revokeApiKeyHeaderCredential } from '@/lib/n8n-credentials';

export const runtime = 'nodejs';

export async function GET() {
  const supabase = createRouteHandlerClient({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: hasKey } = await supabase.rpc('has_api_key', {
    p_user_id: user.id,
    p_key_name: 'street_token',
  });

  const { data: connection } = await supabase
    .from('user_connections')
    .select('connected_at, display_name')
    .eq('user_id', user.id)
    .eq('provider', 'street')
    .is('revoked_at', null)
    .single();

  return NextResponse.json({
    connected: hasKey === true,
    connected_at: connection?.connected_at,
    display_name: connection?.display_name,
  });
}

export async function POST(request: NextRequest) {
  const supabase = createRouteHandlerClient({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  let body: { apiKey?: string };
  try {
    body = (await request.json()) as { apiKey?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const apiKey = body.apiKey?.trim();
  if (!apiKey || apiKey.length < 12) {
    return NextResponse.json({ error: 'Valid Street API key is required' }, { status: 400 });
  }

  let testResponse: Response;
  try {
    testResponse = await fetch(
      'https://street.co.uk/open-api/v1/lettings-offers?page[number]=1&page[size]=1',
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/vnd.api+json',
          'Content-Type': 'application/vnd.api+json',
        },
        signal: AbortSignal.timeout(8000),
      }
    );
  } catch {
    return NextResponse.json(
      { error: 'Street connectivity test failed — please retry' },
      { status: 502 }
    );
  }

  if (testResponse.status === 401 || testResponse.status === 403) {
    return NextResponse.json(
      { error: 'Invalid Street API key — connection test failed' },
      { status: 400 }
    );
  }
  if (!testResponse.ok && testResponse.status >= 500) {
    return NextResponse.json(
      { error: 'Street service is unavailable — please retry' },
      { status: 502 }
    );
  }

  const vaultStore = await supabase.rpc('store_api_key', {
    p_user_id: user.id,
    p_key_name: 'street_token',
    p_key_value: apiKey,
  });
  if (vaultStore.error) {
    return NextResponse.json({ error: 'Failed to store Street key' }, { status: 500 });
  }

  try {
    await provisionApiKeyHeaderCredential(user.id, 'street', apiKey);
  } catch (err) {
    await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'street_token' });
    console.error('n8n Street credential provisioning failed:', err);
    return NextResponse.json(
      { error: 'Failed to provision Street credential in n8n' },
      { status: 502 }
    );
  }

  const upsert = await supabase.from('user_connections').upsert(
    {
      user_id: user.id,
      provider: 'street',
      provider_user_id: user.id,
      display_name: 'Street API Key',
      access_token_vault_key: `street_token_${user.id}`,
      metadata: { key_prefix: `${apiKey.slice(0, 8)}...` },
      connected_at: new Date().toISOString(),
      revoked_at: null,
    },
    { onConflict: 'user_id,provider' }
  );
  if (upsert.error) {
    await Promise.allSettled([
      supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'street_token' }),
      revokeApiKeyHeaderCredential(user.id, 'street'),
    ]);
    return NextResponse.json(
      { error: 'Failed to persist Street connection state' },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const vaultDelete = await supabase.rpc('delete_api_key', {
    p_user_id: user.id,
    p_key_name: 'street_token',
  });
  if (vaultDelete.error) {
    return NextResponse.json(
      { error: 'Failed to delete Street key from Vault' },
      { status: 500 }
    );
  }

  try {
    await revokeApiKeyHeaderCredential(user.id, 'street');
  } catch (err) {
    console.error('n8n Street credential deletion failed:', err);
    return NextResponse.json(
      { error: 'Failed to delete Street credential from n8n' },
      { status: 502 }
    );
  }

  const revokeUpdate = await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'street');
  if (revokeUpdate.error) {
    return NextResponse.json(
      { error: 'Failed to mark Street connection as revoked' },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}

