import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export const runtime = 'nodejs';

/**
 * GET /api/agent/history?projectId=xxx
 *
 * Fetch persisted agent chat messages for a project.
 * Returns messages ordered by created_at ascending.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId');

    if (!projectId) {
      return NextResponse.json(
        { error: 'projectId is required' },
        { status: 400 }
      );
    }

    // Find the user's web session
    const { data: session } = await supabase
      .from('agent_sessions')
      .select('id')
      .eq('user_id', user.id)
      .eq('channel', 'web')
      .single();

    if (!session) {
      return NextResponse.json({ messages: [] });
    }

    // Fetch messages for this session
    const { data: messages, error } = await supabase
      .from('agent_messages')
      .select('id, session_id, role, content, created_at')
      .eq('session_id', session.id)
      .order('created_at', { ascending: true })
      .limit(200);

    if (error) {
      console.error('[Agent History] Error:', error);
      return NextResponse.json(
        { error: 'Failed to fetch messages' },
        { status: 500 }
      );
    }

    return NextResponse.json({ messages: messages || [] });
  } catch (error) {
    console.error('[Agent History] Error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
