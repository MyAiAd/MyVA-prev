/**
 * US-025: Gmail Push Notification Webhook Handler
 * Google Pub/Sub pushes to this endpoint when a new email arrives for a watched mailbox.
 * This handler is called from n8n's Gmail Push trigger workflow, NOT directly by Google.
 *
 * Flow:
 *   Google Pub/Sub → n8n webhook → n8n fetches email → n8n calls /api/agent/event
 *
 * This route is for n8n to call after it processes the Pub/Sub message and fetches email details.
 * Auth: X-Internal-Token
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { registerAgentEventDedupe } from '@/lib/agent-event-dedupe';
import { buildErrorContract } from '@/lib/error-contract';

interface GmailPushPayload {
  user_id?: string;
  email_address?: string;
  user_email?: string;
  sender: string;
  subject: string;
  snippet: string;
  message_id?: string;
  history_id: string;
}

export async function POST(request: NextRequest) {
  const internalToken = request.headers.get('X-Internal-Token');
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN;

  if (!expectedToken || !internalToken || internalToken !== expectedToken) {
    return NextResponse.json(
      buildErrorContract({
        code: 'unauthorized',
        message: 'Unauthorized internal Gmail push request.',
      }),
      { status: 401 }
    );
  }

  let payload: GmailPushPayload;
  try {
    payload = await request.json() as GmailPushPayload;
  } catch {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: 'Invalid JSON body.',
      }),
      { status: 400 }
    );
  }

  const { user_id, sender, subject, snippet, message_id, history_id } = payload;

  const messageId = message_id || history_id;
  if (!messageId) {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: 'message_id or history_id is required.',
      }),
      { status: 400 }
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const resolveUserId = async (): Promise<string | null> => {
    if (user_id) return user_id;

    const email = payload.email_address || payload.user_email;
    if (!email) return null;

    const direct = await supabase
      .from('user_connections')
      .select('user_id')
      .eq('provider', 'google')
      .is('revoked_at', null)
      .ilike('display_name', email)
      .limit(1)
      .maybeSingle();

    if (direct.data?.user_id) {
      return direct.data.user_id;
    }

    const metadataMatch = await supabase
      .from('user_connections')
      .select('user_id')
      .eq('provider', 'google')
      .is('revoked_at', null)
      .contains('metadata', { email })
      .limit(1)
      .maybeSingle();

    return metadataMatch.data?.user_id ?? null;
  };

  const resolvedUserId = await resolveUserId();
  if (!resolvedUserId) {
    return NextResponse.json(
      buildErrorContract({
        code: 'validation_error',
        message: 'Unable to resolve user for Gmail push payload.',
        guidance: 'Include user_id directly or include email_address that matches a connected Google account.',
      }),
      { status: 400 }
    );
  }

  const dedupeKey = history_id || messageId;
  const dedupe = await registerAgentEventDedupe(supabase, {
    userId: resolvedUserId,
    source: 'gmail_push',
    dedupeKey,
    eventType: 'new_email',
    payload: { message_id: messageId, history_id, sender, subject },
  });
  if (dedupe.error) {
    console.error('[GmailPush] Durable dedupe failed (continuing):', dedupe.error);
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
      user_id: resolvedUserId,
      event_type: 'new_email',
      event_id: `gmail:${dedupeKey}`,
      source: 'gmail_push',
      data: { sender, subject, snippet, message_id: messageId, history_id, email_address: payload.email_address },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!agentEventResponse.ok) {
    const details = await agentEventResponse.text().catch(() => 'unknown_error');
    return NextResponse.json(
      buildErrorContract({
        code: 'service_unavailable',
        message: 'Failed to forward gmail push event.',
        details: { upstream: details.slice(0, 300) },
      }),
      { status: 502 }
    );
  }

  return NextResponse.json({ success: true });
}

/**
 * GET /api/n8n/gmail-push/setup
 * Called when user connects Google — sets up Gmail push notifications.
 * Call gmail.users.watch() for the user's account.
 */
export async function GET(request: NextRequest) {
  const internalToken = request.headers.get('X-Internal-Token');
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN;

  if (!expectedToken || !internalToken || internalToken !== expectedToken) {
    return NextResponse.json(
      buildErrorContract({
        code: 'unauthorized',
        message: 'Unauthorized Gmail push setup request.',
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

  // Get user's Google access token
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

  // Setup Gmail watch via Google API
  const n8nWebhookUrl = process.env.N8N_WEBHOOK_URL;
  const gcpProject = process.env.GCP_PROJECT_ID;

  if (!n8nWebhookUrl || !gcpProject) {
    return NextResponse.json(
      buildErrorContract({
        code: 'service_unavailable',
        message: 'GCP_PROJECT_ID or N8N_WEBHOOK_URL not configured.',
      }),
      { status: 500 }
    );
  }

  try {
    const watchResponse = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/watch',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          topicName: `projects/${gcpProject}/topics/gmail-push`,
          labelIds: ['INBOX'],
        }),
      }
    );

    const watchData = await watchResponse.json() as {
      historyId?: string;
      expiration?: string;
      error?: { message?: string };
    };

    if (watchData.error) {
      return NextResponse.json(
        buildErrorContract({
          code: 'service_unavailable',
          message: `Gmail watch failed: ${watchData.error.message}`,
        }),
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      historyId: watchData.historyId,
      expiration: watchData.expiration,
      message: 'Gmail push notifications enabled. Renew every 6 days.',
    });
  } catch (err) {
    console.error('Gmail watch setup error:', err);
    return NextResponse.json(
      buildErrorContract({
        code: 'service_unavailable',
        message: 'Failed to setup Gmail watch.',
      }),
      { status: 500 }
    );
  }
}
