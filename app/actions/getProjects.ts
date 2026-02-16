'use server';

import { createClient } from '@/lib/database';

export interface Project {
  id: string;
  name: string;
  description: string | null;
  status: 'planning' | 'building' | 'delivered' | 'archived';
  github_repo_url: string | null;
  created_at: string;
  updated_at: string;
}

export async function getProjects(): Promise<Project[]> {
  try {
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return [];
    }

    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error fetching projects:', error);
      return [];
    }

    return data || [];
  } catch (error) {
    console.error('Unexpected error in getProjects:', error);
    return [];
  }
}
