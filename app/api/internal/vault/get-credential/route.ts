/**
 * US-003: Internal Vault GET credential endpoint
 * Called by n8n workflows to retrieve per-tenant credentials at runtime.
 *
 * Auth: X-Internal-Token header must match INTERNAL_SERVICE_TOKEN env var.
 * This route is internal-only — n8n accesses it via Docker internal network.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { validateInternalServiceRequest } from '@/lib/internal-network-auth';
import { emitCredentialAudit } from '@/lib/credential-audit';
import { buildErrorContract } from '@/lib/error-contract';
import {
  N8N_WORKFLOW_CATEGORIES,
  checkN8nRateLimit,
  getRetryAfterSeconds,
  logN8nExecution,
  type N8nWorkflowCategory,
} from '@/lib/n8n-usage';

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
  workflow_name: z.string().trim().min(1).max(120).optional(),
  workflow_category: z.enum(N8N_WORKFLOW_CATEGORIES).optional(),
});

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 100;
const requestBuckets = new Map<string, { count: number; resetAt: number }>();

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
  const correlationId =
    request.headers.get('x-correlation-id') ?? request.headers.get('x-request-id') ?? randomUUID();

  let auditUserId = 'unknown';
  let auditCredentialType = 'unknown';
  const respond = (
    body: Record<string, unknown>,
    status: number,
    outcome: 'success' | 'not_found' | 'validation_error' | 'unauthorized' | 'forbidden' | 'rate_limited' | 'error',
    details?: Record<string, unknown>
  ) => {
    emitCredentialAudit({
      action: 'vault_get',
      correlationId,
      userId: auditUserId,
      credentialType: auditCredentialType,
      outcome,
      statusCode: status,
      details,
    });

    const errorCode = typeof body.error === 'string' ? body.error : undefined;
    const extraDetails =
      details ??
      Object.fromEntries(
        Object.entries(body).filter(([key]) => key !== 'error' && key !== 'message')
      );
    const responseBody = errorCode
      ? buildErrorContract({
          code: errorCode,
          message: typeof body.message === 'string' ? body.message : String(body.error),
          details: Object.keys(extraDetails).length > 0 ? extraDetails : undefined,
        })
      : body;

    const response = NextResponse.json(responseBody, { status });
    response.headers.set('X-Correlation-ID', correlationId);
    return response;
  };

  const internalAuthFailure = validateInternalServiceRequest(request);
  if (internalAuthFailure) {
    const status = internalAuthFailure.status;
    return respond(
      { error: status === 403 ? 'Forbidden' : 'Unauthorized' },
      status,
      status === 403 ? 'forbidden' : 'unauthorized'
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond({ error: 'Invalid JSON body' }, 400, 'validation_error');
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return respond(
      { error: 'Invalid request payload', details: parsed.error.flatten().fieldErrors },
      400,
      'validation_error'
    );
  }

  const { user_id, credential_type } = parsed.data as { user_id: string; credential_type: CredentialType };
  const workflowName = parsed.data.workflow_name ?? `vault_get_${credential_type}`;
  const workflowCategory = parsed.data.workflow_category as N8nWorkflowCategory | undefined;
  auditUserId = user_id;
  auditCredentialType = credential_type;
  const startedAtMs = Date.now();

  const rate = checkRateLimit(`vault_get:${user_id}`);
  if (!rate.allowed) {
    const response = respond(
      { error: 'rate_limited', message: 'Too many credential requests. Please retry shortly.' },
      429,
      'rate_limited'
    );
    if (rate.retryAfterSec) {
      response.headers.set('Retry-After', String(rate.retryAfterSec));
    }
    return response;
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return respond({ error: 'Server credential service is not configured' }, 500, 'error');
  }

  // Use service role client — bypasses RLS (vault functions check auth.uid)
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } }
  );

  const logExecution = async (status: 'success' | 'error' | 'rate_limited', errorMessage?: string) => {
    await logN8nExecution(supabase, {
      userId: user_id,
      workflowName,
      status,
      durationMs: Date.now() - startedAtMs,
      errorMessage,
      metadata: {
        endpoint: 'vault_get_credential',
        credential_type,
        workflow_category: workflowCategory ?? null,
      },
    }).catch((logError) => {
      console.warn('[Vault GET] Failed to log n8n usage:', logError);
    });
  };

  if (workflowCategory) {
    const limit = await checkN8nRateLimit(supabase, user_id, workflowCategory);
    if (limit.error) {
      console.warn('[Vault GET] Rate limit check failed (continuing):', limit.error);
    } else if (limit.state && !limit.state.allowed) {
      await logExecution('rate_limited', `category:${workflowCategory}`);
      const retryAfterSec = getRetryAfterSeconds(limit.state.reset_at);
      const response = respond(
        {
          error: 'rate_limited',
          message: `Rate limit reached for ${workflowCategory} workflows.`,
          category: workflowCategory,
          limit: limit.state.limit,
          used: limit.state.used,
          remaining: limit.state.remaining,
          reset_at: limit.state.reset_at,
        },
        429,
        'rate_limited'
      );
      response.headers.set('Retry-After', String(retryAfterSec));
      return response;
    }
  }

  const { data, error } = await supabase.rpc('get_api_key_service', {
    p_user_id: user_id,
    p_key_name: credential_type,
  });

  if (error) {
    // Do NOT log the error details — could leak info about vault contents
    await logExecution('error', 'vault_get_failed');
    return respond({ error: 'Failed to retrieve credential' }, 500, 'error');
  }

  if (!data) {
    await logExecution('error', 'credential_not_found');
    return respond(
      { error: 'not_found', message: 'Credential not found — user has not connected this service' },
      404,
      'not_found'
    );
  }

  // Return value — never log this
  await logExecution('success');
  return respond({ value: data }, 200, 'success', { value_present: true });
}
