/**
 * US-027: Agent Event API Endpoint
 * n8n trigger workflows call this to feed events (new email, calendar reminder) into ZeroClaw.
 *
 * Auth: X-Internal-Token header must match INTERNAL_SERVICE_TOKEN.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getZeroClawClient } from '@/lib/zeroclaw-client';
import { registerAgentEventDedupe } from '@/lib/agent-event-dedupe';
import { buildErrorContract } from '@/lib/error-contract';
import {
  checkN8nRateLimit,
  getRetryAfterSeconds,
  logN8nExecution,
  type N8nWorkflowCategory,
} from '@/lib/n8n-usage';

type EventType = 'new_email' | 'calendar_reminder' | 'calendar_change';

interface AgentEvent {
  user_id: string;
  event_type: EventType;
  event_id?: string;
  source?: 'gmail_push' | 'calendar_push' | 'agent_event';
  data: Record<string, unknown>;
}

// Simple in-memory rate limiter: max 10 events per user per minute
const eventCounts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const key = userId;
  const entry = eventCounts.get(key);

  if (!entry || entry.resetAt < now) {
    eventCounts.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }

  if (entry.count >= 10) {
    return false;
  }

  entry.count++;
  return true;
}

function buildEventMessage(event: AgentEvent): string {
  switch (event.event_type) {
    case 'new_email': {
      const { sender, subject, snippet } = event.data as {
        sender?: string;
        subject?: string;
        snippet?: string;
      };
      return [
        `[SYSTEM EVENT: new_email]`,
        `You have received a new email.`,
        sender ? `From: ${sender}` : '',
        subject ? `Subject: ${subject}` : '',
        snippet ? `Preview: ${snippet}` : '',
        `Please assess this email and decide: should I notify the user, suggest a reply, or handle it automatically? Report your decision and any action taken.`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'calendar_reminder': {
      const { title, start_time, attendees } = event.data as {
        title?: string;
        start_time?: string;
        attendees?: string[];
      };
      return [
        `[SYSTEM EVENT: calendar_reminder]`,
        `Upcoming calendar event in 30 minutes or less.`,
        title ? `Event: ${title}` : '',
        start_time ? `Starts at: ${start_time}` : '',
        attendees?.length ? `Attendees: ${attendees.join(', ')}` : '',
        `Please notify the user about this upcoming event.`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'calendar_change': {
      const { title, change_type } = event.data as {
        title?: string;
        change_type?: string;
      };
      return [
        `[SYSTEM EVENT: calendar_change]`,
        `A calendar event was ${change_type ?? 'modified'}.`,
        title ? `Event: ${title}` : '',
        `Please inform the user about this calendar change if relevant.`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    default:
      return `[SYSTEM EVENT: ${event.event_type}]\n${JSON.stringify(event.data)}`;
  }
}

function deriveEventDedupeKey(event: AgentEvent): string {
  if (event.event_id && event.event_id.trim().length > 0) {
    return event.event_id.trim();
  }

  const messageId = typeof event.data.message_id === 'string' ? event.data.message_id : '';
  const historyId = typeof event.data.history_id === 'string' ? event.data.history_id : '';
  const syncToken = typeof event.data.sync_token === 'string' ? event.data.sync_token : '';
  const title = typeof event.data.title === 'string' ? event.data.title : '';
  const startTime = typeof event.data.start_time === 'string' ? event.data.start_time : '';

  if (event.event_type === 'new_email') {
    return `email:${messageId || historyId || JSON.stringify(event.data)}`;
  }

  if (event.event_type === 'calendar_reminder' || event.event_type === 'calendar_change') {
    return `calendar:${syncToken || `${event.event_type}:${title}:${startTime}`}`;
  }

  return `${event.event_type}:${JSON.stringify(event.data)}`;
}

function buildEventNotification(event: AgentEvent): { title: string; body: string } {
  switch (event.event_type) {
    case 'new_email': {
      const sender = typeof event.data.sender === 'string' ? event.data.sender : 'Unknown sender';
      const subject = typeof event.data.subject === 'string' ? event.data.subject : 'New message';
      return {
        title: 'New email received',
        body: `${sender}: ${subject}`,
      };
    }
    case 'calendar_reminder': {
      const title = typeof event.data.title === 'string' ? event.data.title : 'Upcoming event';
      const start = typeof event.data.start_time === 'string' ? event.data.start_time : '';
      return {
        title: 'Calendar reminder',
        body: start ? `${title} at ${start}` : title,
      };
    }
    case 'calendar_change': {
      const title = typeof event.data.title === 'string' ? event.data.title : 'Calendar update';
      const changeType = typeof event.data.change_type === 'string' ? event.data.change_type : 'updated';
      return {
        title: 'Calendar event changed',
        body: `${title} was ${changeType}`,
      };
    }
    default:
      return {
        title: 'New assistant event',
        body: event.event_type,
      };
  }
}

function eventTypeToWorkflowCategory(eventType: EventType): N8nWorkflowCategory {
  if (eventType === 'new_email') return 'email';
  return 'calendar';
}

export async function POST(request: NextRequest) {
  // Validate internal service token
  const internalToken = request.headers.get('X-Internal-Token');
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN;

  if (!expectedToken || !internalToken || internalToken !== expectedToken) {
    return NextResponse.json(
      buildErrorContract({
        code: 'unauthorized',
        message: 'Unauthorized internal event request.',
      }),
      { status: 401 }
    );
  }

  let body: AgentEvent;
  try {
    body = await request.json() as AgentEvent;
  } catch {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: 'Invalid JSON body.',
      }),
      { status: 400 }
    );
  }

  const { user_id, event_type, event_id, source, data } = body;

  if (!user_id || !event_type || !data) {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: 'user_id, event_type, and data are required.',
      }),
      { status: 400 }
    );
  }

  const validEventTypes: EventType[] = ['new_email', 'calendar_reminder', 'calendar_change'];
  if (!validEventTypes.includes(event_type)) {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: `event_type must be one of: ${validEventTypes.join(', ')}`,
      }),
      { status: 400 }
    );
  }

  const normalizedSource =
    source === 'gmail_push' || source === 'calendar_push' || source === 'agent_event'
      ? source
      : 'agent_event';
  const workflowCategory = eventTypeToWorkflowCategory(event_type);
  const workflowName = `${normalizedSource}:${event_type}`;
  const startedAtMs = Date.now();

  // Rate limit: 10 events per user per minute
  if (!checkRateLimit(user_id)) {
    return NextResponse.json(
      buildErrorContract({
        code: 'rate_limited',
        message: 'Too many events for this user. Try again in 1 minute.',
        retryAfterSeconds: 60,
      }),
      { status: 429 }
    );
  }

  // Verify the user exists
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, settings')
    .eq('id', user_id)
    .single();

  if (!profile) {
    return NextResponse.json(
      buildErrorContract({
        code: 'not_found',
        message: 'User not found.',
      }),
      { status: 404 }
    );
  }

  // Durable dedupe guard (prevents duplicate processing across restarts/deploys).
  const eventEnvelope: AgentEvent = { user_id, event_type, event_id, source: normalizedSource, data };
  const dedupe = await registerAgentEventDedupe(supabase, {
    userId: user_id,
    source: normalizedSource,
    dedupeKey: deriveEventDedupeKey(eventEnvelope),
    eventType: event_type,
    payload: data,
  });
  if (dedupe.error) {
    console.error('[AgentEvent] Durable dedupe failed (continuing):', dedupe.error);
  }
  if (dedupe.isDuplicate) {
    return NextResponse.json({ success: true, duplicate: true });
  }

  const rate = await checkN8nRateLimit(supabase, user_id, workflowCategory);
  if (rate.error) {
    console.warn('[AgentEvent] Rate limit check failed (continuing):', rate.error);
  } else if (rate.state && !rate.state.allowed) {
    await logN8nExecution(supabase, {
      userId: user_id,
      workflowName,
      status: 'rate_limited',
      durationMs: Date.now() - startedAtMs,
      errorMessage: `category:${workflowCategory}`,
      metadata: {
        endpoint: 'agent_event',
        event_type,
        source: normalizedSource,
        category: workflowCategory,
      },
    }).catch((logError) => {
      console.warn('[AgentEvent] Failed to log rate_limited usage:', logError);
    });

    const retryAfterSec = getRetryAfterSeconds(rate.state.reset_at);
    const response = NextResponse.json(
      buildErrorContract({
        code: 'rate_limited',
        message: `Rate limit reached for ${workflowCategory} workflows.`,
        retryAfterSeconds: retryAfterSec,
        details: {
          category: workflowCategory,
          limit: rate.state.limit,
          used: rate.state.used,
          remaining: rate.state.remaining,
          reset_at: rate.state.reset_at,
        },
      }),
      { status: 429 }
    );
    response.headers.set('Retry-After', String(retryAfterSec));
    return response;
  }

  // Route event to user's ZeroClaw session
  const eventMessage = buildEventMessage(eventEnvelope);
  const notification = buildEventNotification(eventEnvelope);

  try {
    const zeroClient = getZeroClawClient();
    const sessionKey = zeroClient.getSessionKey(user_id);

    // Fetch connected services for this user
    const { data: connections } = await supabase
      .from('user_connections')
      .select('provider')
      .eq('user_id', user_id)
      .is('revoked_at', null);
    const connectedServices = (connections ?? []).map((c: { provider: string }) => c.provider);

    // Build n8n MCP config
    const mcpConfig = zeroClient.buildN8nMcpConfig(connectedServices);

    const envOverrides: Record<string, string> = {};
    if (mcpConfig) {
      envOverrides.ZEROCLAW_MCP_SERVERS = mcpConfig;
    }

    // Record a user-visible notification event for end-to-end proactive flow auditing.
    let notificationId: string | null = null;
    const { data: notificationRecordId, error: notificationError } = await supabase.rpc('record_notification', {
      p_user_id: user_id,
      p_notification_type: `agent_${event_type}`,
      p_title: notification.title,
      p_body: notification.body,
      p_delivery_method: 'push',
      p_delivery_status: 'pending',
      p_related_entity_type: 'agent_event',
      p_related_entity_id: null,
      p_push_subscription_id: null,
      p_scheduled_for: null,
    });
    if (notificationError) {
      console.warn('[AgentEvent] Failed to record notification history:', notificationError.message);
    } else if (typeof notificationRecordId === 'string') {
      notificationId = notificationRecordId;
    }

    // Fire and don't await — we don't want to block the n8n trigger.
    // Delivery state is tracked in notification_history for downstream user channels.
    zeroClient
      .sendMessage(sessionKey, eventMessage, undefined, envOverrides)
      .then(async (response) => {
        await logN8nExecution(supabase, {
          userId: user_id,
          workflowName,
          status: 'success',
          durationMs: Date.now() - startedAtMs,
          metadata: {
            endpoint: 'agent_event',
            event_type,
            source: normalizedSource,
            category: workflowCategory,
          },
        }).catch((logError) => {
          console.warn('[AgentEvent] Failed to log successful usage:', logError);
        });

        if (notificationId) {
          await supabase
            .from('notification_history')
            .update({
              delivery_status: 'sent',
              sent_at: new Date().toISOString(),
            })
            .eq('id', notificationId);
        }
        // Log success
        console.log(`[AgentEvent] ${event_type} processed for user ${user_id.slice(0, 8)}: ${response.content.slice(0, 100)}`);
      })
      .catch(async (err) => {
        await logN8nExecution(supabase, {
          userId: user_id,
          workflowName,
          status: 'error',
          durationMs: Date.now() - startedAtMs,
          errorMessage: err instanceof Error ? err.message : 'agent_event_failed',
          metadata: {
            endpoint: 'agent_event',
            event_type,
            source: normalizedSource,
            category: workflowCategory,
          },
        }).catch((logError) => {
          console.warn('[AgentEvent] Failed to log failed usage:', logError);
        });

        if (notificationId) {
          await supabase
            .from('notification_history')
            .update({
              delivery_status: 'failed',
            })
            .eq('id', notificationId);
        }
        console.error(`[AgentEvent] Failed to process ${event_type} for user ${user_id.slice(0, 8)}:`, err);
      });

    return NextResponse.json({ success: true, message: 'Event queued for processing' });
  } catch (err) {
    console.error('[AgentEvent] Error routing event:', err);
    return NextResponse.json(
      buildErrorContract({
        code: 'internal_error',
        message: 'Failed to route event.',
      }),
      { status: 500 }
    );
  }
}
