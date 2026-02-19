/**
 * US-004: Internal Vault SET credential endpoint
 * Called by n8n workflows to write back refreshed tokens (e.g. Google OAuth refresh).
 *
 * Auth: X-Internal-Token header must match INTERNAL_SERVICE_TOKEN env var.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'crypto';
import { z } from 'zod';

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

const requestSchema = z.object({
  user_id: z.string().uuid(),
  credential_type: z.enum(VALID_CREDENTIAL_TYPES),
  value: z.string().trim().min(1).max(10_000),
});

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 100;
const requestBuckets = new Map<string, { count: number; resetAt: number }>();

function isInternalTokenValid(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

function checkRateLimit(bucketKey: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const current = requestBuckets.get(bucketKey);

  if (!current || now >= current.resetAt) {
    requestBuckets.set(bucketKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }

  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return { allowed: true };
}

export async function POST(request: NextRequest) {
  // Validate internal service token
  const internalToken = request.headers.get('X-Internal-Token');
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN;

  if (!isInternalTokenValid(internalToken, expectedToken)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid request payload', details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const { user_id, credential_type, value } = parsed.data as {
    user_id: string;
    credential_type: CredentialType;
    value: string;
  };

  const rate = checkRateLimit(`vault_set:${user_id}`);
  if (!rate.allowed) {
    const response = NextResponse.json(
      { error: 'rate_limited', message: 'Too many credential updates. Please retry shortly.' },
      { status: 429 }
    );
    if (rate.retryAfterSec) {
      response.headers.set('Retry-After', String(rate.retryAfterSec));
    }
    return response;
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Server credential service is not configured' }, { status: 500 });
  }

  // Use service role client
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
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
