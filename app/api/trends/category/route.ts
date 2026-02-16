import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export async function GET(request: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const searchParams = request.nextUrl.searchParams;
    const categoryName = searchParams.get('name');

    if (!categoryName) {
      return NextResponse.json({ error: 'Category name required' }, { status: 400 });
    }

    // Query all wheels with this category (case-insensitive match)
    const { data: wheels, error } = await supabase
      .from('wheels')
      .select(`
        id,
        title,
        created_at,
        categories!inner (
          id,
          name,
          ratings (
            rating,
            created_at
          )
        )
      `)
      .eq('user_id', user.id)
      .ilike('categories.name', categoryName)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching trend data:', error);
      return NextResponse.json({ error: 'Failed to fetch trend data' }, { status: 500 });
    }

    // Process wheels to get trend data
    const trendData = (wheels || [])
      .map((wheel: any) => {
        // Find the matching category (case-insensitive)
        const matchingCategory = wheel.categories.find(
          (cat: any) => cat.name.toLowerCase() === categoryName.toLowerCase()
        );

        if (!matchingCategory || !matchingCategory.ratings?.length) {
          return null;
        }

        // Get the most recent rating for this category at the time of wheel creation
        const sortedRatings = matchingCategory.ratings.sort(
          (a: any, b: any) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );

        return {
          wheelId: wheel.id,
          wheelTitle: wheel.title,
          date: wheel.created_at,
          rating: sortedRatings[0].rating,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return NextResponse.json({ trendData });
  } catch (error) {
    console.error('Error in category trend API:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
