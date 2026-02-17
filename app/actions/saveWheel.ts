'use server';

import { createServerClient } from '@/lib/database-server';
import { revalidatePath } from 'next/cache';

interface CategoryInput {
  name: string;
  rating: number;
  color?: string;
}

interface SaveWheelInput {
  title: string;
  description?: string;
  categories: CategoryInput[];
  parentWheelId?: string;
  parentCategoryId?: string;
  projectId?: string;
  templateId?: string;
  accessToken?: string;
}

interface SaveWheelResult {
  success: boolean;
  wheelId?: string;
  error?: string;
}

/**
 * Server action: Save a new wheel with categories and initial ratings
 * Creates wheel record, category records, and rating records
 * Returns new wheel ID on success
 */
export async function saveWheel(input: SaveWheelInput): Promise<SaveWheelResult> {
  try {
    const supabase = createServerClient();

    // Get authenticated user
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    let authenticatedUser = user;

    // Fallback: support explicit bearer token when cookie auth is unavailable
    if ((!authenticatedUser || authError) && input.accessToken) {
      const { data: { user: tokenUser }, error: tokenAuthError } = await supabase.auth.getUser(input.accessToken);
      if (!tokenAuthError && tokenUser) {
        authenticatedUser = tokenUser;
      }
    }

    if (!authenticatedUser) {
      return { success: false, error: 'Authentication required' };
    }

    // Validate input
    if (!input.title || input.title.trim().length === 0) {
      return { success: false, error: 'Title is required' };
    }

    if (!input.categories || input.categories.length < 3) {
      return { success: false, error: 'At least 3 categories are required' };
    }

    if (input.categories.length > 12) {
      return { success: false, error: 'Maximum 12 categories allowed' };
    }

    // Validate all ratings are 1-10
    for (const cat of input.categories) {
      if (cat.rating < 1 || cat.rating > 10) {
        return { success: false, error: `Rating for "${cat.name}" must be between 1 and 10` };
      }
    }

    // Insert wheel
    const { data: wheel, error: wheelError } = await supabase
      .from('wheels')
      .insert({
        user_id: authenticatedUser.id,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        project_id: input.projectId || null,
        template_id: input.templateId || null,
      })
      .select('id')
      .single();

    if (wheelError || !wheel) {
      console.error('Error creating wheel:', wheelError);
      return { success: false, error: 'Failed to create wheel' };
    }

    // Insert categories with order_index
    const categoriesData = input.categories.map((cat, index) => ({
      wheel_id: wheel.id,
      name: cat.name.trim(),
      color: cat.color || `hsl(${(index * 360) / input.categories.length}, 70%, 60%)`,
      order_index: index,
    }));

    const { data: insertedCategories, error: categoriesError } = await supabase
      .from('categories')
      .insert(categoriesData)
      .select('id, name, order_index');

    if (categoriesError || !insertedCategories) {
      console.error('Error creating categories:', categoriesError);
      // Rollback: delete the wheel
      await supabase.from('wheels').delete().eq('id', wheel.id);
      return { success: false, error: 'Failed to create categories' };
    }

    // Insert initial ratings for each category
    const ratingsData = insertedCategories.map((cat, index) => ({
      category_id: cat.id,
      rating: input.categories[index].rating,
      note: null,
    }));

    const { error: ratingsError } = await supabase
      .from('ratings')
      .insert(ratingsData);

    if (ratingsError) {
      console.error('Error creating ratings:', ratingsError);
      // Ratings are optional, don't fail the whole operation
      // But log for debugging
    }

    // Revalidate relevant paths
    revalidatePath('/');
    revalidatePath('/wheels');
    if (input.projectId) {
      revalidatePath(`/projects/${input.projectId}`);
    }

    return {
      success: true,
      wheelId: wheel.id,
    };
  } catch (error) {
    console.error('Unexpected error saving wheel:', error);
    return {
      success: false,
      error: 'An unexpected error occurred',
    };
  }
}
