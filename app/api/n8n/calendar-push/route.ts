/**
 * US-026: Google Calendar Push Notification Webhook Handler
 * n8n receives calendar change notifications from Google and calls this endpoint
 * to feed events into the agent.
 *
 * Auth: X-Internal-Token
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { registerAgentEventDedupe } from '@/lib/agent-event-dedupe';
import { buildErrorContract } from '@/lib/error-contract';

interface CalendarPushPayload {
  user_id: string;
  event_type: 'calendar_reminder' | 'calendar_change';
  title: string;
  start_time?: string;
  end_time?: string;
  attendees?: string[];
  change_type?: 'created' | 'updated' | 'deleted';
  sync_token?: string;
}

export async function POST(request: NextRequest) {
  const internalToken = request.headers.get('X-Internal-Token');
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN;

  if (!expectedToken || !internalToken || internalToken !== expectedToken) {
    return NextResponse.json(
      buildErrorContract({
        code: 'unauthorized',
        message: 'Unauthorized internal calendar push request.',
      }),
      { status: 401 }
    );
  }

  let payload: CalendarPushPayload;
  try {
    payload = await request.json() as CalendarPushPayload;
  } catch {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: 'Invalid JSON body.',
      }),
      { status: 400 }
    );
  }

  const { user_id, event_type, title, start_time, attendees, change_type, sync_token } = payload;

  if (!user_id || !event_type || !title) {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: 'user_id, event_type, and title are required.',
      }),
      { status: 400 }
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const dedupeKey =
    sync_token || `${event_type}:${title}:${start_time ?? ''}:${change_type ?? ''}`.trim();
  const dedupe = await registerAgentEventDedupe(supabase, {
    userId: user_id,
    source: 'calendar_push',
    dedupeKey,
    eventType: event_type,
    payload: { title, start_time, change_type, sync_token },
  });
  if (dedupe.error) {
    console.error('[CalendarPush] Durable dedupe failed (continuing):', dedupe.error);
  }
  if (dedupe.isDuplicate) {
    return NextResponse.json({ success: true, duplicate: true });
  }

  // Forward to agent event endpoint
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const agentEventResponse = await fetch(`${baseUrl}/api/agent/event`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Token': process.env.INTERNAL_SERVICE_TOKEN!,
    },
    body: JSON.stringify({
      user_id,
      event_type,
      event_id: `calendar:${dedupeKey}`,
      source: 'calendar_push',
      data: { title, start_time, attendees, change_type, sync_token },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!agentEventResponse.ok) {
    const details = await agentEventResponse.text().catch(() => 'unknown_error');
    return NextResponse.json(
      buildErrorContract({
        code: 'service_unavailable',
        message: 'Failed to forward calendar push event.',
        details: { upstream: details.slice(0, 300) },
      }),
      { status: 502 }
    );
  }

  return NextResponse.json({ success: true });
}

/**
 * GET /api/n8n/calendar-push/setup?user_id=<uuid>
 * Sets up Google Calendar push notifications for a user via webhook channels.
 */
export async function GET(request: NextRequest) {
  const internalToken = request.headers.get('X-Internal-Token');
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN;

  if (!expectedToken || !internalToken || internalToken !== expectedToken) {
    return NextResponse.json(
      buildErrorContract({
        code: 'unauthorized',
        message: 'Unauthorized calendar push setup request.',
      }),
      { status: 401 }
    );
  }

  const url = new URL(request.url);
  const userId = url.searchParams.get('user_id');

  if (!userId) {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: 'user_id is required.',
      }),
      { status: 400 }
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const { data: accessToken } = await supabase.rpc('get_api_key_service', {
    p_user_id: userId,
    p_key_name: 'google_access',
  });

  if (!accessToken) {
    return NextResponse.json(
      buildErrorContract({
        code: 'not_connected',
        message: 'User has no Google access token.',
      }),
      { status: 404 }
    );
  }

  const n8nWebhookUrl = process.env.N8N_WEBHOOK_URL;
  if (!n8nWebhookUrl) {
    return NextResponse.json(
      buildErrorContract({
        code: 'service_unavailable',
        message: 'N8N_WEBHOOK_URL not configured.',
      }),
      { status: 500 }
    );
  }

  const channelId = `calendar-${userId.slice(0, 8)}-${Date.now()}`;
  const expirationMs = Date.now() + 6 * 24 * 60 * 60 * 1000; // 6 days

  try {
    const watchResponse = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events/watch',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: channelId,
          type: 'web_hook',
          address: `${n8nWebhookUrl}webhook/calendar-sync`,
          expiration: expirationMs.toString(),
          params: { user_id: userId },
        }),
      }
    );

    const watchData = await watchResponse.json() as {
      id?: string;
      expiration?: string;
      error?: { message?: string };
    };

    if (watchData.error) {
      return NextResponse.json(
        buildErrorContract({
          code: 'service_unavailable',
          message: `Calendar watch failed: ${watchData.error.message}`,
        }),
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      channel_id: watchData.id,
      expiration: watchData.expiration,
      message: 'Calendar push notifications enabled. Renew every 6 days.',
    });
  } catch (err) {
    console.error('Calendar watch setup error:', err);
    return NextResponse.json(
      buildErrorContract({
        code: 'service_unavailable',
        message: 'Failed to setup calendar watch.',
      }),
      { status: 500 }
    );
  }
}
