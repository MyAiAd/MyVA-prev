import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/database-server';

export async function POST(request: NextRequest) {
  try {
    const supabase = createServerClient();
    
    // Check auth
    const { data: { user } } = await supabase.auth.getUser();
    let authenticatedUser = user;
    const authHeader = request.headers.get('authorization');
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!authenticatedUser && bearerToken) {
      const { data: { user: tokenUser } } = await supabase.auth.getUser(bearerToken);
      authenticatedUser = tokenUser;
    }
    if (!authenticatedUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { 
      categoryId, 
      wheelId, 
      action, 
      whatItTakes, 
      currentRating, 
      targetRating, 
      deadline 
    } = body;

    // Validation
    if (!categoryId || !wheelId || !action || !deadline) {
      return NextResponse.json(
        { error: 'Missing required fields' }, 
        { status: 400 }
      );
    }

    if (currentRating < 1 || currentRating > 10 || targetRating < 1 || targetRating > 10) {
      return NextResponse.json(
        { error: 'Ratings must be between 1 and 10' }, 
        { status: 400 }
      );
    }

    if (targetRating <= currentRating) {
      return NextResponse.json(
        { error: 'Target rating must be higher than current rating' }, 
        { status: 400 }
      );
    }

    // Insert action plan
    const { data: actionPlan, error } = await supabase
      .from('action_plans')
      .insert({
        user_id: authenticatedUser.id,
        category_id: categoryId,
        wheel_id: wheelId,
        goal: action,
        what_it_takes: whatItTakes || null,
        current_rating: currentRating,
        target_rating: targetRating,
        deadline,
        status: 'pending'
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating action plan:', error);
      return NextResponse.json(
        { error: 'Failed to create action plan' }, 
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, actionPlan });
  } catch (error) {
    console.error('Error in POST /api/action-plans:', error);
    return NextResponse.json(
      { error: 'Internal server error' }, 
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = createServerClient();
    
    // Check auth
    const { data: { user } } = await supabase.auth.getUser();
    let authenticatedUser = user;
    const authHeader = request.headers.get('authorization');
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!authenticatedUser && bearerToken) {
      const { data: { user: tokenUser } } = await supabase.auth.getUser(bearerToken);
      authenticatedUser = tokenUser;
    }
    if (!authenticatedUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch all action plans for the user with category and wheel data
    const { data: actionPlans, error } = await supabase
      .from('action_plans')
      .select(`
        *,
        categories (
          id,
          name,
          wheel_id
        ),
        wheels (
          id,
          title
        )
      `)
      .eq('user_id', authenticatedUser.id)
      .order('deadline', { ascending: true });

    if (error) {
      console.error('Error fetching action plans:', error);
      return NextResponse.json(
        { error: 'Failed to fetch action plans' }, 
        { status: 500 }
      );
    }

    return NextResponse.json({ actionPlans: actionPlans || [] });
  } catch (error) {
    console.error('Error in GET /api/action-plans:', error);
    return NextResponse.json(
      { error: 'Internal server error' }, 
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = createServerClient();
    
    // Check auth
    const { data: { user } } = await supabase.auth.getUser();
    let authenticatedUser = user;
    const authHeader = request.headers.get('authorization');
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!authenticatedUser && bearerToken) {
      const { data: { user: tokenUser } } = await supabase.auth.getUser(bearerToken);
      authenticatedUser = tokenUser;
    }
    if (!authenticatedUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { id, status, deadline, new_rating_after_completion } = body;

    if (!id) {
      return NextResponse.json(
        { error: 'Missing action plan ID' }, 
        { status: 400 }
      );
    }

    const updates: any = {};
    
    if (status) {
      updates.status = status;
      if (status === 'completed') {
        updates.completed_at = new Date().toISOString();
      }
    }
    
    if (deadline) {
      updates.deadline = deadline;
    }
    
    if (new_rating_after_completion !== undefined) {
      updates.new_rating_after_completion = new_rating_after_completion;
    }

    // Update action plan (RLS ensures user owns it)
    const { data: actionPlan, error } = await supabase
      .from('action_plans')
      .update(updates)
      .eq('id', id)
      .eq('user_id', authenticatedUser.id)
      .select()
      .single();

    if (error) {
      console.error('Error updating action plan:', error);
      return NextResponse.json(
        { error: 'Failed to update action plan' }, 
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, actionPlan });
  } catch (error) {
    console.error('Error in PATCH /api/action-plans:', error);
    return NextResponse.json(
      { error: 'Internal server error' }, 
      { status: 500 }
    );
  }
}
