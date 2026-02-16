'use server';

import { createClient } from '@/lib/database';

export interface Template {
  id: string;
  user_id: string | null;
  title: string;
  description: string;
  categories: Array<{ name: string; description?: string }>;
  is_system: boolean;
  is_public: boolean;
  submitted_at: string | null;
  approved_at: string | null;
}

export async function getTemplates(): Promise<Template[]> {
  const supabase = createClient();

  // Get system templates + public approved templates + user's own templates
  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from('templates')
    .select('*')
    .or(`is_system.eq.true,and(is_public.eq.true,approved_at.is.not.null)${user ? `,user_id.eq.${user.id}` : ''}`)
    .order('is_system', { ascending: false })
    .order('title', { ascending: true });

  if (error) {
    console.error('Error fetching templates:', error);
    return [];
  }

  return data || [];
}

export async function getTemplateById(id: string): Promise<Template | null> {
  const supabase = createClient();

  const { data, error } = await supabase
    .from('templates')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    console.error('Error fetching template:', error);
    return null;
  }

  return data;
}
