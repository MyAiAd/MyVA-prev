'use server';

import { createClient } from '@/lib/database';
import { revalidatePath } from 'next/cache';

interface UpdateWheelTitleInput {
  wheelId: string;
  title: string;
}

interface DeleteWheelInput {
  wheelId: string;
}

/**
 * Server action: Update wheel title
 */
export async function updateWheelTitle(input: UpdateWheelTitleInput): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return { success: false, error: 'Authentication required' };
    }

    if (!input.title || input.title.trim().length === 0) {
      return { success: false, error: 'Title is required' };
    }

    // Update wheel (RLS ensures user can only update their own)
    const { error: updateError } = await supabase
      .from('wheels')
      .update({ title: input.title.trim() })
      .eq('id', input.wheelId)
      .eq('user_id', user.id);

    if (updateError) {
      console.error('Error updating wheel title:', updateError);
      return { success: false, error: 'Failed to update title' };
    }

    revalidatePath(`/wheels/${input.wheelId}`);
    revalidatePath('/dashboard');

    return { success: true };
  } catch (error) {
    console.error('Unexpected error updating wheel title:', error);
    return { success: false, error: 'An unexpected error occurred' };
  }
}

/**
 * Server action: Delete wheel
 * Cascade deletes categories, ratings, and action plans
 */
export async function deleteWheel(input: DeleteWheelInput): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return { success: false, error: 'Authentication required' };
    }

    // Delete wheel (RLS ensures user can only delete their own)
    // Database cascades will handle related records
    const { error: deleteError } = await supabase
      .from('wheels')
      .delete()
      .eq('id', input.wheelId)
      .eq('user_id', user.id);

    if (deleteError) {
      console.error('Error deleting wheel:', deleteError);
      return { success: false, error: 'Failed to delete wheel' };
    }

    revalidatePath('/dashboard');

    return { success: true };
  } catch (error) {
    console.error('Unexpected error deleting wheel:', error);
    return { success: false, error: 'An unexpected error occurred' };
  }
}
