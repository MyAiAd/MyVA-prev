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

  const body = await request.json() as { apiKey?: string };
  const { apiKey } = body;

  if (!apiKey || typeof apiKey !== 'string' || !apiKey.startsWith('sk-')) {
    return NextResponse.json({ error: 'Valid OpenAI API key is required (must start with sk-)' }, { status: 400 });
  }

  // Verify key by calling OpenAI
  const testResponse = await fetch('https://api.openai.com/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!testResponse.ok) {
    return NextResponse.json({ error: 'Invalid OpenAI API key — connection test failed' }, { status: 400 });
  }

  // Store in Vault
  await supabase.rpc('store_api_key', {
    p_user_id: user.id,
    p_key_name: 'openai_key',
    p_key_value: apiKey,
  });

  // Provision n8n credential
  try {
    await createN8nCredential(user.id, 'openAiApi', { apiKey });
  } catch (err) {
    console.error('n8n OpenAI credential provisioning failed (non-fatal):', err);
  }

  // Upsert connection record
  await supabase.from('user_connections').upsert(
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

  return NextResponse.json({ success: true });
}

export async function DELETE() {
  const supabase = createRouteHandlerClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  await supabase.rpc('delete_api_key', { p_user_id: user.id, p_key_name: 'openai_key' });

  try {
    await deleteN8nCredential(user.id, 'openAiApi');
  } catch (err) {
    console.error('n8n credential deletion failed (non-fatal):', err);
  }

  await supabase
    .from('user_connections')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('provider', 'openai');

  return NextResponse.json({ success: true });
}
