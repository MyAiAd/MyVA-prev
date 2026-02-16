import { createClient } from '@/lib/database';
import { NextRequest, NextResponse } from 'next/server';

export async function GET() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Check admin role (super_admin)
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'super_admin') {
    return NextResponse.json({ error: 'Forbidden - Admin access required' }, { status: 403 });
  }

  // Get pending templates (submitted but not approved)
  const { data: pendingTemplates, error } = await supabase
    .from('templates')
    .select(`
      *,
      user:users!templates_user_id_fkey(id, display_name, email)
    `)
    .not('submitted_at', 'is', null)
    .is('approved_at', null)
    .eq('is_public', false)
    .order('submitted_at', { ascending: true });

  if (error) {
    console.error('Error fetching pending templates:', error);
    return NextResponse.json({ error: 'Failed to fetch templates' }, { status: 500 });
  }

  return NextResponse.json({ templates: pendingTemplates || [] });
}

export async function PATCH(request: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Check admin role (super_admin)
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'super_admin') {
    return NextResponse.json({ error: 'Forbidden - Admin access required' }, { status: 403 });
  }

  const body = await request.json();
  const { templateId, action } = body;

  if (!templateId || !action) {
    return NextResponse.json({ error: 'Template ID and action required' }, { status: 400 });
  }

  if (action === 'approve') {
    // Approve: set is_public true, approved_at now()
    const { error } = await supabase
      .from('templates')
      .update({
        is_public: true,
        approved_at: new Date().toISOString(),
      })
      .eq('id', templateId);

    if (error) {
      console.error('Error approving template:', error);
      return NextResponse.json({ error: 'Failed to approve template' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Template approved and published' });
  } else if (action === 'reject') {
    // Reject: reset submitted_at to null
    const { error } = await supabase
      .from('templates')
      .update({
        submitted_at: null,
      })
      .eq('id', templateId);

    if (error) {
      console.error('Error rejecting template:', error);
      return NextResponse.json({ error: 'Failed to reject template' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Template rejected' });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}
