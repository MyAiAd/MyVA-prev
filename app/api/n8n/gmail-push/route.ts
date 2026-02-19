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

interface GmailPushPayload {
  user_id: string;
  sender: string;
  subject: string;
  snippet: string;
  message_id: string;
  history_id: string;
}

// Track last history_id per user to prevent duplicate notifications
const lastHistoryIds = new Map<string, string>();

export async function POST(request: NextRequest) {
  const internalToken = request.headers.get('X-Internal-Token');
  const expectedToken = process.env.INTERNAL_SERVICE_TOKEN;

  if (!expectedToken || !internalToken || internalToken !== expectedToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let payload: GmailPushPayload;
  try {
    payload = await request.json() as GmailPushPayload;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { user_id, sender, subject, snippet, message_id, history_id } = payload;

  if (!user_id || !message_id) {
    return NextResponse.json({ error: 'user_id and message_id are required' }, { status: 400 });
  }

  // Deduplication: skip if we've already processed this history_id
  const lastId = lastHistoryIds.get(user_id);
  if (lastId && lastId >= history_id) {
    return NextResponse.json({ success: true, duplicate: true });
  }
  lastHistoryIds.set(user_id, history_id);

  // Forward to agent event endpoint
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  await fetch(`${baseUrl}/api/agent/event`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Token': process.env.INTERNAL_SERVICE_TOKEN!,
    },
    body: JSON.stringify({
      user_id,
      event_type: 'new_email',
      data: { sender, subject, snippet, message_id },
    }),
  });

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
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(request.url);
  const userId = url.searchParams.get('user_id');

  if (!userId) {
    return NextResponse.json({ error: 'user_id is required' }, { status: 400 });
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
    return NextResponse.json({ error: 'User has no Google access token' }, { status: 404 });
  }

  // Setup Gmail watch via Google API
  const n8nWebhookUrl = process.env.N8N_WEBHOOK_URL;
  const gcpProject = process.env.GCP_PROJECT_ID;

  if (!n8nWebhookUrl || !gcpProject) {
    return NextResponse.json({ error: 'GCP_PROJECT_ID or N8N_WEBHOOK_URL not configured' }, { status: 500 });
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
      return NextResponse.json({ error: `Gmail watch failed: ${watchData.error.message}` }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      historyId: watchData.historyId,
      expiration: watchData.expiration,
      message: 'Gmail push notifications enabled. Renew every 6 days.',
    });
  } catch (err) {
    console.error('Gmail watch setup error:', err);
    return NextResponse.json({ error: 'Failed to setup Gmail watch' }, { status: 500 });
  }
}
