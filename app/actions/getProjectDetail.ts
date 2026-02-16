'use server';

import { createClient } from '@/lib/database';
import { notFound } from 'next/navigation';

export interface ProjectDetail {
  id: string;
  name: string;
  description: string | null;
  prd_content: string | null;
  github_repo_url: string | null;
  status: 'planning' | 'building' | 'delivered' | 'archived';
  created_at: string;
  updated_at: string;
}

export async function getProjectDetail(projectId: string): Promise<ProjectDetail | null> {
  try {
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return null;
    }

    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (error || !data) {
      return null;
    }

    return data;
  } catch (error) {
    console.error('Error fetching project detail:', error);
    return null;
  }
}
