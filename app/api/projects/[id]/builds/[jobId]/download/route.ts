/**
 * US-094: Zip Download from Supabase Storage
 * API endpoint to generate signed download URLs for build artifacts
 */

import { createServerClient } from '@/lib/database-server';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string; jobId: string } }
) {
  try {
    const supabase = createServerClient();

    // Authenticate user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: projectId, jobId } = params;

    // Verify the build job belongs to the user
    const { data: job, error: jobError } = await supabase
      .from('build_jobs')
      .select('*')
      .eq('id', jobId)
      .eq('project_id', projectId)
      .eq('user_id', user.id)
      .single();

    if (jobError || !job) {
      return NextResponse.json({ error: 'Build job not found' }, { status: 404 });
    }

    // Get project name for filename
    const { data: project } = await supabase
      .from('projects')
      .select('name')
      .eq('id', projectId)
      .single();

    const projectName = project?.name || 'project';
    const date = new Date().toISOString().split('T')[0];
    
    // File path: {user_id}/{project_id}/build-{job_id}.zip
    const filePath = `${user.id}/${projectId}/build-${jobId}.zip`;

    // Check if file exists in storage
    const { data: fileData, error: fileError } = await supabase.storage
      .from('build-artifacts')
      .list(filePath.split('/').slice(0, -1).join('/'), {
        search: `build-${jobId}.zip`,
      });

    if (fileError || !fileData || fileData.length === 0) {
      return NextResponse.json(
        { error: 'Build artifact not found. The build may not have completed yet.' },
        { status: 404 }
      );
    }

    // Generate signed URL (24-hour expiry)
    const { data: signedUrlData, error: signedUrlError } = await supabase.storage
      .from('build-artifacts')
      .createSignedUrl(filePath, 86400); // 24 hours in seconds

    if (signedUrlError || !signedUrlData) {
      console.error('Error generating signed URL:', signedUrlError);
      return NextResponse.json(
        { error: 'Failed to generate download URL' },
        { status: 500 }
      );
    }

    // Return the signed URL and suggested filename
    return NextResponse.json({
      downloadUrl: signedUrlData.signedUrl,
      filename: `${projectName}-${date}.zip`,
      expiresAt: new Date(Date.now() + 86400 * 1000).toISOString(),
    });
  } catch (error) {
    console.error('Error in download endpoint:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
