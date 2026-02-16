'use server';

import { createClient } from '@/lib/database';

export interface WheelDetail {
  id: string;
  title: string;
  description: string | null;
  created_at: string;
  categories: Array<{
    id: string;
    name: string;
    color: string;
    order_index: number;
    currentRating: number;
    hasChildren: boolean;
  }>;
}

/**
 * Fetch detailed wheel information including categories and current ratings
 */
export async function getWheelDetail(wheelId: string): Promise<WheelDetail | null> {
  try {
    const supabase = createClient();

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return null;
    }

    // Fetch wheel with categories
    const { data: wheel, error: wheelError } = await supabase
      .from('wheels')
      .select(`
        id,
        title,
        description,
        created_at,
        categories (
          id,
          name,
          color,
          order_index,
          ratings (
            rating,
            created_at
          )
        )
      `)
      .eq('id', wheelId)
      .eq('user_id', user.id)
      .single();

    if (wheelError || !wheel) {
      return null;
    }

    // Check if each category has child wheels (drill-downs)
    const categoryIds = (wheel.categories || []).map((cat: any) => cat.id);
    const { data: childWheels } = await supabase
      .from('wheels')
      .select('id')
      .in('parent_category_id', categoryIds);

    const childWheelByCategoryId = new Set(
      (childWheels || []).map((w: any) => w.parent_category_id)
    );

    // Process categories with current ratings
    const categories = (wheel.categories || [])
      .sort((a: any, b: any) => a.order_index - b.order_index)
      .map((category: any) => {
        // Get most recent rating
        const ratings = category.ratings || [];
        const sortedRatings = ratings.sort(
          (a: any, b: any) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        const currentRating = sortedRatings[0]?.rating || 5;

        return {
          id: category.id,
          name: category.name,
          color: category.color,
          order_index: category.order_index,
          currentRating,
          hasChildren: childWheelByCategoryId.has(category.id),
        };
      });

    return {
      id: wheel.id,
      title: wheel.title,
      description: wheel.description,
      created_at: wheel.created_at,
      categories,
    };
  } catch (error) {
    console.error('Unexpected error fetching wheel detail:', error);
    return null;
  }
}
