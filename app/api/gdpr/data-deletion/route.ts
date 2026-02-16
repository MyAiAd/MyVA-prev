import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if deletion request already exists
    const { data: existing } = await supabase
      .from('data_deletion_requests')
      .select('*')
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .single();

    if (existing) {
      return NextResponse.json(
        { 
          error: 'Deletion request already pending',
          executeAt: existing.execute_at
        },
        { status: 400 }
      );
    }

    // Create deletion request with 7-day grace period
    const executeAt = new Date();
    executeAt.setDate(executeAt.getDate() + 7);

    const { error } = await supabase
      .from('data_deletion_requests')
      .insert({
        user_id: user.id,
        requested_at: new Date().toISOString(),
        execute_at: executeAt.toISOString(),
        status: 'pending'
      });

    if (error) {
      console.error('Error creating deletion request:', error);
      return NextResponse.json(
        { error: 'Failed to create deletion request' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Deletion request created. You have 7 days to cancel.',
      executeAt: executeAt.toISOString()
    });
  } catch (error) {
    console.error('Error in data deletion route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
