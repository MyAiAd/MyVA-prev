import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export async function POST(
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

    // Get project and verify ownership
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', params.id)
      .eq('user_id', user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Verify PRD exists
    if (!project.prd_content || project.prd_content.trim().length === 0) {
      return NextResponse.json(
        { error: 'PRD is empty. Write your PRD first.' },
        { status: 400 }
      );
    }

    // TODO: Get OpenRouter API key from Vault (US-025/026)
    // For now, we'll create the build job in 'queued' status
    // The actual Ralphy worker will be implemented in US-091/092

    // Create build job
    const { data: buildJob, error: jobError } = await supabase
      .from('build_jobs')
      .insert({
        user_id: user.id,
        project_id: params.id,
        prd_content: project.prd_content,
        status: 'queued',
        github_repo_url: project.github_repo_url,
        total_stories: 0, // Will be set by Ralphy
        completed_stories: 0,
      })
      .select()
      .single();

    if (jobError || !buildJob) {
      console.error('Error creating build job:', jobError);
      return NextResponse.json(
        { error: 'Failed to queue build job' },
        { status: 500 }
      );
    }

    // TODO: Push to Redis queue (US-092)
    // For now, job will sit in 'queued' status

    return NextResponse.json({ jobId: buildJob.id }, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/projects/[id]/queue-build:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
