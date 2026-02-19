/**
 * US-004: Internal Vault SET credential endpoint
 * Called by n8n workflows to write back refreshed tokens (e.g. Google OAuth refresh).
 *
 * Auth: X-Internal-Token header must match INTERNAL_SERVICE_TOKEN env var.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const VALID_CREDENTIAL_TYPES = [
  'google_refresh',
  'google_access',
  'hubspot_token',
  'openai_key',
  'heygen_key',
  'twitter_token',
  'linkedin_token',
  'instagram_token',
  'youtube_token',
  'openrouter_key',
  'tavily_key',
  'rentcast_key',
] as const;

type CredentialType = (typeof VALID_CREDENTIAL_TYPES)[number];

export async function POST(request: NextRequest) {
  // Validate internal service token
  const internalToken = request.headers.get('X-Internal-Token');
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN;

  if (!expectedToken || !internalToken || internalToken !== expectedToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { user_id?: string; credential_type?: string; value?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { user_id, credential_type, value } = body;

  if (!user_id || typeof user_id !== 'string') {
    return NextResponse.json({ error: 'user_id is required' }, { status: 400 });
  }

  if (!credential_type || !VALID_CREDENTIAL_TYPES.includes(credential_type as CredentialType)) {
    return NextResponse.json(
      { error: `credential_type must be one of: ${VALID_CREDENTIAL_TYPES.join(', ')}` },
      { status: 400 }
    );
  }

  if (!value || typeof value !== 'string' || value.trim().length === 0) {
    return NextResponse.json({ error: 'value is required' }, { status: 400 });
  }

  // Use service role client
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const { error } = await supabase.rpc('store_api_key_service', {
    p_user_id: user_id,
    p_key_name: credential_type,
    p_key_value: value,
  });

  if (error) {
    return NextResponse.json({ error: 'Failed to store credential' }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
