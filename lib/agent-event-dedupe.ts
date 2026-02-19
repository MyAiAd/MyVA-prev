import { createHash } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type AgentEventDedupeSource = 'gmail_push' | 'calendar_push' | 'agent_event';

interface RegisterEventDedupeOptions {
  userId: string;
  source: AgentEventDedupeSource;
  dedupeKey: string;
  eventType?: string;
  payload?: unknown;
  ttlSeconds?: number;
}

interface RegisterEventDedupeResult {
  isDuplicate: boolean;
  error?: string;
}

function hashPayload(payload: unknown): string {
  const normalized = JSON.stringify(payload ?? {});
  return createHash('sha256').update(normalized).digest('hex');
}

export async function registerAgentEventDedupe(
  supabase: SupabaseClient,
  options: RegisterEventDedupeOptions
): Promise<RegisterEventDedupeResult> {
  const key = options.dedupeKey?.trim();
  if (!key) {
    return { isDuplicate: false, error: 'dedupe_key_required' };
  }

  const payloadHash = hashPayload(options.payload);
  const { data, error } = await supabase.rpc('register_agent_event_dedupe', {
    p_user_id: options.userId,
    p_source: options.source,
    p_dedupe_key: key,
    p_event_type: options.eventType ?? null,
    p_payload_hash: payloadHash,
    p_ttl_seconds: options.ttlSeconds ?? 14 * 24 * 60 * 60,
  });

  if (error) {
    return {
      isDuplicate: false,
      error: error.message,
    };
  }

  return {
    isDuplicate: data === false,
  };
}
