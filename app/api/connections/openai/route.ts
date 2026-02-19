/**
 * US-023: OpenAI API Key Connection Management
 * GET  — check if key exists
 * POST — store key (body: { apiKey: string })
 * DELETE — remove key
 */

import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { createN8nCredential, deleteN8nCredential } from '@/lib/n8n-credentials';

export const runtime = 'nodejs';

export async function GET() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: hasKey } = await supabase.rpc('has_api_key', {
    p_user_id: user.id,
    p_key_name: 'openai_key',
  });

  const { data: connection } = await supabase
    .from('user_connections')
    .select('connected_at, display_name')
    .eq('user_id', user.id)
    .eq('provider', 'openai')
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
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  let body: { apiKey?: string };
  try {
    body = await request.json() as { apiKey?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const { apiKey } = body;

  if (!apiKey || typeof apiKey !== 'string' || !apiKey.startsWith('sk-')) {
    return NextResponse.json({ error: 'Valid OpenAI API key is required (must start with sk-)' }, { status: 400 });
  }

  // Verify key by calling OpenAI
  let testResponse: Response;
  try {
    testResponse = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return NextResponse.json({ error: 'OpenAI connectivity check failed — please retry' }, { status: 502 });
  }

  if (!testResponse.ok) {
    return NextResponse.json({ error: 'Invalid OpenAI API key — connection test failed' }, { status: 400 });
  }

  // Store in Vault
  const storeResult = await supabase.rpc('store_api_key', {
    p_user_id: user.id,
    p_key_name: 'openai_key',
    p_key_value: apiKey,
  });
  if (storeResult.error) {
    return NextResponse.json({ error: 'Failed to store OpenAI key' }, { status: 500 });
  }

  // Provision n8n credential
  try {
    await createN8nCredential(user.id, 'openAiApi', { apiKey });
  } catch (err) {
    await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'openai_key' });
    console.error('n8n OpenAI credential provisioning failed:', err);
    return NextResponse.json({ error: 'Failed to provision OpenAI credential in n8n' }, { status: 502 });
  }

  // Upsert connection record
  const upsert = await supabase.from('user_connections').upsert(
    {
      user_id: user.id,
      provider: 'openai',
      provider_user_id: user.id,
      display_name: 'OpenAI API Key',
      access_token_vault_key: `openai_key_${user.id}`,
      metadata: { key_prefix: apiKey.slice(0, 7) + '...' },
      connected_at: new Date().toISOString(),
      revoked_at: null,
    },
    { onConflict: 'user_id,provider' }
  );
  if (upsert.error) {
    await Promise.allSettled([
      supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'openai_key' }),
      deleteN8nCredential(user.id, 'openAiApi'),
    ]);
    return NextResponse.json({ error: 'Failed to persist OpenAI connection state' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const vaultDelete = await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'openai_key' });
  if (vaultDelete.error) {
    return NextResponse.json({ error: 'Failed to delete OpenAI key from Vault' }, { status: 500 });
  }

  try {
    await deleteN8nCredential(user.id, 'openAiApi');
  } catch (err) {
    console.error('n8n credential deletion failed:', err);
    return NextResponse.json({ error: 'Failed to delete OpenAI credential from n8n' }, { status: 502 });
  }

  const revokeUpdate = await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'openai');
  if (revokeUpdate.error) {
    return NextResponse.json({ error: 'Failed to mark OpenAI connection as revoked' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
