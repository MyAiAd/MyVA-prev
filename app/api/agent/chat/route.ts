import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';
import { getPicoClawClient, PicoClawError } from '@/lib/picoclaw-client';

export const runtime = 'nodejs';
export const maxDuration = 120;

/**
 * POST /api/agent/chat
 *
 * Send a message to PicoClaw and persist both user + agent messages.
 *
 * Body: { projectId: string; message: string }
 * Returns: { content, sessionId, timestamp, toolsUsed? }
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json();
    const { projectId, message } = body as {
      projectId?: string;
      message?: string;
    };

    if (!message?.trim()) {
      return NextResponse.json(
        { error: 'Message is required' },
        { status: 400 }
      );
    }

    if (!projectId) {
      return NextResponse.json(
        { error: 'projectId is required' },
        { status: 400 }
      );
    }

    // Verify the user owns this project
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id, name, description, prd_content')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: 'Project not found' },
        { status: 404 }
      );
    }

    // Get or create agent session
    const client = getPicoClawClient();
    const sessionKey = client.getSessionKey(user.id, projectId);

    // Upsert session in agent_sessions
    const { data: session, error: sessionError } = await supabase
      .from('agent_sessions')
      .upsert(
        {
          user_id: user.id,
          channel: 'web',
          session_data: { project_id: projectId, session_key: sessionKey },
        },
        { onConflict: 'user_id,channel' }
      )
      .select('id')
      .single();

    // Fall back to finding existing session if upsert fails
    let sessionId: string;
    if (sessionError || !session) {
      const { data: existingSession } = await supabase
        .from('agent_sessions')
        .select('id')
        .eq('user_id', user.id)
        .eq('channel', 'web')
        .single();

      if (!existingSession) {
        // Create fresh session
        const { data: newSession, error: createError } = await supabase
          .from('agent_sessions')
          .insert({
            user_id: user.id,
            channel: 'web',
            session_data: { project_id: projectId, session_key: sessionKey },
          })
          .select('id')
          .single();

        if (createError || !newSession) {
          return NextResponse.json(
            { error: 'Failed to create agent session' },
            { status: 500 }
          );
        }
        sessionId = newSession.id;
      } else {
        sessionId = existingSession.id;
      }
    } else {
      sessionId = session.id;
    }

    // Send message to PicoClaw
    const response = await client.sendMessage(sessionKey, message.trim(), {
      projectName: project.name,
      projectDescription: project.description ?? undefined,
      prdContent: project.prd_content ?? undefined,
    });

    // Persist user message
    await supabase.from('agent_messages').insert({
      session_id: sessionId,
      role: 'user',
      content: message.trim(),
    });

    // Persist agent response
    await supabase.from('agent_messages').insert({
      session_id: sessionId,
      role: 'agent',
      content: response.content,
    });

    return NextResponse.json({
      content: response.content,
      sessionId,
      timestamp: response.timestamp,
      toolsUsed: response.toolsUsed,
    });
  } catch (error) {
    console.error('[Agent Chat] Error:', error);

    if (error instanceof PicoClawError) {
      const status = error.code === 'TIMEOUT' ? 504 : 502;
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status }
      );
    }

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
