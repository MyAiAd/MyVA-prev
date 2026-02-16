import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Verify project ownership
    const { data: project } = await supabase
      .from('projects')
      .select('id')
      .eq('id', params.id)
      .eq('user_id', user.id)
      .single();

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Fetch build jobs for this project
    const { data: jobs, error } = await supabase
      .from('build_jobs')
      .select('*')
      .eq('project_id', params.id)
      .eq('user_id', user.id)
      .order('queued_at', { ascending: false });

    if (error) {
      console.error('Error fetching build jobs:', error);
      return NextResponse.json(
        { error: 'Failed to fetch build jobs' },
        { status: 500 }
      );
    }

    return NextResponse.json({ jobs: jobs || [] });
  } catch (error) {
    console.error('Error in GET /api/projects/[id]/build-jobs:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
