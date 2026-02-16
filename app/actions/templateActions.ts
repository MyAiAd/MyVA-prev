'use server';

import { createClient } from '@/lib/database';
import { revalidatePath } from 'next/cache';

export async function saveAsTemplate(wheelId: string, title: string, description: string): Promise<{ success: boolean; error?: string; templateId?: string }> {
  try {
    const supabase = createClient();
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    // Fetch the wheel with its categories
    const { data: wheel, error: wheelError } = await supabase
      .from('wheels')
      .select(`
        *,
        categories (
          name,
          description
        )
      `)
      .eq('id', wheelId)
      .eq('user_id', user.id)
      .single();

    if (wheelError || !wheel) {
      return { success: false, error: 'Wheel not found' };
    }

    // Create template from wheel categories
    const categories = (wheel.categories || []).map((cat: any) => ({
      name: cat.name,
      description: cat.description || null
    }));

    const { data: template, error: templateError } = await supabase
      .from('templates')
      .insert({
        user_id: user.id,
        title,
        description,
        categories,
        is_system: false,
        is_public: false
      })
      .select()
      .single();

    if (templateError) {
      console.error('Error creating template:', templateError);
      return { success: false, error: 'Failed to create template' };
    }

    revalidatePath('/templates');
    return { success: true, templateId: template.id };
  } catch (error) {
    console.error('Error in saveAsTemplate:', error);
    return { success: false, error: 'Internal server error' };
  }
}

export async function submitTemplateForPublic(templateId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = createClient();
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    const { error } = await supabase
      .from('templates')
      .update({
        submitted_at: new Date().toISOString()
      })
      .eq('id', templateId)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error submitting template:', error);
      return { success: false, error: 'Failed to submit template' };
    }

    revalidatePath('/templates');
    return { success: true };
  } catch (error) {
    console.error('Error in submitTemplateForPublic:', error);
    return { success: false, error: 'Internal server error' };
  }
}
