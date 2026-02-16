import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { category_id, rating, note } = body;

    // Validate inputs
    if (!category_id) {
      return NextResponse.json({ error: 'Category ID required' }, { status: 400 });
    }

    if (typeof rating !== 'number' || rating < 1 || rating > 10) {
      return NextResponse.json({ error: 'Rating must be between 1 and 10' }, { status: 400 });
    }

    // Verify the category belongs to a wheel owned by this user
    const { data: category, error: categoryError } = await supabase
      .from('categories')
      .select('id, wheel_id, wheels!inner(user_id)')
      .eq('id', category_id)
      .single();

    if (categoryError || !category) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    if ((category as any).wheels.user_id !== user.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // Insert the new rating
    const { data: newRating, error: insertError } = await supabase
      .from('ratings')
      .insert({
        category_id,
        rating,
        note: note || null,
      })
      .select()
      .single();

    if (insertError) {
      console.error('Error inserting rating:', insertError);
      return NextResponse.json({ error: 'Failed to create rating' }, { status: 500 });
    }

    return NextResponse.json({ rating: newRating }, { status: 201 });
  } catch (error) {
    console.error('Error in ratings API:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
