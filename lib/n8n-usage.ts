import type { SupabaseClient } from '@supabase/supabase-js';

export const N8N_WORKFLOW_CATEGORIES = [
  'email',
  'calendar',
  'contacts',
  'image_create',
  'image_edit',
  'video_heygen',
  'video_faceless',
  'social_post',
  'content_create',
  'doc_create',
  'blog_pipeline',
  'linkedin_pipeline',
  'web_search',
] as const;

export type N8nWorkflowCategory = (typeof N8N_WORKFLOW_CATEGORIES)[number];
export type N8nExecutionStatus = 'success' | 'error' | 'rate_limited';

export interface N8nRateLimitState {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  reset_at: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function checkN8nRateLimit(
  supabase: SupabaseClient,
  userId: string,
  category: N8nWorkflowCategory
): Promise<{ state?: N8nRateLimitState; error?: string }> {
  const { data, error } = await supabase.rpc('check_n8n_rate_limit', {
    p_user_id: userId,
    p_workflow_category: category,
  });

  if (error) {
    return { error: error.message };
  }
  if (!isRecord(data)) {
    return { error: 'invalid_rate_limit_response' };
  }

  return {
    state: {
      allowed: Boolean(data.allowed),
      used: Number(data.used ?? 0),
      limit: Number(data.limit ?? 0),
      remaining: Number(data.remaining ?? 0),
      reset_at: String(data.reset_at ?? ''),
    },
  };
}

export async function logN8nExecution(
  supabase: SupabaseClient,
  options: {
    userId: string;
    workflowName: string;
    status: N8nExecutionStatus;
    durationMs?: number;
    errorMessage?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await supabase.rpc('log_n8n_execution', {
    p_user_id: options.userId,
    p_workflow_name: options.workflowName,
    p_status: options.status,
    p_duration_ms: options.durationMs ?? null,
    p_error_message: options.errorMessage ?? null,
    p_metadata: options.metadata ?? null,
  });
}

export function getRetryAfterSeconds(resetAt: string): number {
  const resetMs = Date.parse(resetAt);
  if (Number.isNaN(resetMs)) return 60;
  return Math.max(1, Math.ceil((resetMs - Date.now()) / 1000));
}
