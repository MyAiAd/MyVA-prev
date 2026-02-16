'use server';

import { createClient } from '@/lib/database';

export async function exportMyData(): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const supabase = createClient();
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    // Fetch all user data
    const [
      wheelsResult,
      actionPlansResult,
      templatesResult,
      projectsResult,
      buildJobsResult,
      connectionsResult,
      profileResult
    ] = await Promise.all([
      supabase.from('wheels').select('*, categories(*), ratings(*)').eq('user_id', user.id),
      supabase.from('action_plans').select('*').eq('user_id', user.id),
      supabase.from('templates').select('*').eq('user_id', user.id),
      supabase.from('projects').select('*').eq('user_id', user.id),
      supabase.from('build_jobs').select('*').eq('user_id', user.id),
      supabase.from('user_connections').select('*').eq('user_id', user.id),
      supabase.from('profiles').select('*').eq('user_id', user.id).single()
    ]);

    const exportData = {
      exportDate: new Date().toISOString(),
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at
      },
      profile: profileResult.data || null,
      wheels: wheelsResult.data || [],
      actionPlans: actionPlansResult.data || [],
      templates: templatesResult.data || [],
      projects: projectsResult.data || [],
      buildJobs: buildJobsResult.data || [],
      connections: (connectionsResult.data || []).map((conn: any) => ({
        ...conn,
        access_token_vault_key: '[REDACTED]' // Don't export actual keys
      }))
    };

    return { success: true, data: exportData };
  } catch (error) {
    console.error('Error exporting data:', error);
    return { success: false, error: 'Failed to export data' };
  }
}
