import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Verify project ownership
    const { data: project } = await supabase
      .from('projects')
      .select('id')
      .eq('id', params.id)
      .eq('user_id', user.id)
      .single();

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Fetch wheels with project_id
    const { data: wheels, error } = await supabase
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
      .eq('project_id', params.id)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching wheels:', error);
      return NextResponse.json(
        { error: 'Failed to fetch wheels' },
        { status: 500 }
      );
    }

    // Calculate average rating for each wheel
    const wheelsWithStats = (wheels || []).map((wheel: any) => {
      const categories = wheel.categories || [];
      const categoryCount = categories.length;

      let totalRating = 0;
      let ratingCount = 0;

      categories.forEach((category: any) => {
        const ratings = category.ratings || [];
        if (ratings.length > 0) {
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
        averageRating: Math.round(averageRating * 10) / 10,
        categoryCount,
      };
    });

    return NextResponse.json({ wheels: wheelsWithStats });
  } catch (error) {
    console.error('Error in GET /api/projects/[id]/wheels:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
