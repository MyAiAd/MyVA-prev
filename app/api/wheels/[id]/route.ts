import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const supabase = createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: wheel, error } = await supabase
      .from('wheels')
      .select(`
        id,
        title,
        created_at,
        categories (
          id,
          name,
          color,
          ratings (
            rating,
            created_at
          )
        )
      `)
      .eq('id', params.id)
      .eq('user_id', user.id)
      .single();

    if (error || !wheel) {
      return NextResponse.json({ error: 'Wheel not found' }, { status: 404 });
    }

    return NextResponse.json({ wheel });
  } catch (error) {
    console.error('Error fetching wheel:', error);
    return NextResponse.json(
      { error: 'Failed to fetch wheel' },
      { status: 500 }
    );
  }
}
