'use server';

import { createClient } from '@/lib/database';

export interface WheelSummary {
  id: string;
  title: string;
  created_at: string;
  averageRating: number;
  categoryCount: number;
}

export interface GetWheelsOptions {
  startDate?: string;
  endDate?: string;
}

/**
 * Fetch all wheels for the authenticated user
 * Returns descriptive wheels (top-level, not drill-downs) sorted newest first
 */
export async function getMyWheels(options?: GetWheelsOptions): Promise<WheelSummary[]> {
  try {
    const supabase = createClient();

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return [];
    }

    // Build query with optional date filtering
    let query = supabase
      .from('wheels')
      .select(`
        id,
        title,
        created_at,
        categories (
          id,
          ratings (
            rating,
            created_at
          )
        )
      `)
      .eq('user_id', user.id);

    // Apply date filters if provided
    if (options?.startDate) {
      query = query.gte('created_at', options.startDate);
    }
    if (options?.endDate) {
      // Add 1 day to include the end date
      const endDatePlusOne = new Date(options.endDate);
      endDatePlusOne.setDate(endDatePlusOne.getDate() + 1);
      query = query.lt('created_at', endDatePlusOne.toISOString());
    }

    query = query.order('created_at', { ascending: false });

    const { data: wheels, error: wheelsError } = await query;

    if (wheelsError || !wheels) {
      console.error('Error fetching wheels:', wheelsError);
      return [];
    }

    // Calculate average rating for each wheel
    const wheelSummaries: WheelSummary[] = wheels.map((wheel: any) => {
      const categories = wheel.categories || [];
      const categoryCount = categories.length;

      // Get the most recent rating for each category
      let totalRating = 0;
      let ratingCount = 0;

      categories.forEach((category: any) => {
        const ratings = category.ratings || [];
        if (ratings.length > 0) {
          // Sort by created_at desc to get most recent
          const sortedRatings = ratings.sort(
            (a: any, b: any) => 
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
          totalRating += sortedRatings[0].rating;
          ratingCount++;
        }
      });

      const averageRating = ratingCount > 0 ? totalRating / ratingCount : 0;

      return {
        id: wheel.id,
        title: wheel.title,
        created_at: wheel.created_at,
        averageRating: Math.round(averageRating * 10) / 10, // Round to 1 decimal
        categoryCount,
      };
    });

    return wheelSummaries;
  } catch (error) {
    console.error('Unexpected error fetching wheels:', error);
    return [];
  }
}
