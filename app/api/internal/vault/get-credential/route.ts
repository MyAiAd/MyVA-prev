/**
 * US-003: Internal Vault GET credential endpoint
 * Called by n8n workflows to retrieve per-tenant credentials at runtime.
 *
 * Auth: X-Internal-Token header must match INTERNAL_SERVICE_TOKEN env var.
 * This route is internal-only — n8n accesses it via Docker internal network.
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

  let body: { user_id?: string; credential_type?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { user_id, credential_type } = body;

  if (!user_id || typeof user_id !== 'string') {
    return NextResponse.json({ error: 'user_id is required' }, { status: 400 });
  }

  if (!credential_type || !VALID_CREDENTIAL_TYPES.includes(credential_type as CredentialType)) {
    return NextResponse.json(
      { error: `credential_type must be one of: ${VALID_CREDENTIAL_TYPES.join(', ')}` },
      { status: 400 }
    );
  }

  // Use service role client — bypasses RLS (vault functions check auth.uid)
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const { data, error } = await supabase.rpc('get_api_key_service', {
    p_user_id: user_id,
    p_key_name: credential_type,
  });

  if (error) {
    // Do NOT log the error details — could leak info about vault contents
    return NextResponse.json({ error: 'Failed to retrieve credential' }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json(
      { error: 'not_found', message: 'Credential not found — user has not connected this service' },
      { status: 404 }
    );
  }

  // Return value — never log this
  return NextResponse.json({ value: data });
}
