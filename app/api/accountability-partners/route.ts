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

  // Get partners where user is owner
  const { data: myPartners, error: myPartnersError } = await supabase
    .from('accountability_partners')
    .select(`
      *,
      partner:users!accountability_partners_partner_user_id_fkey(id, email, display_name)
    `)
    .eq('owner_user_id', user.id)
    .is('revoked_at', null)
    .order('granted_at', { ascending: false });

  if (myPartnersError) {
    console.error('Error fetching partners:', myPartnersError);
    return NextResponse.json({ error: 'Failed to fetch partners' }, { status: 500 });
  }

  // Get partners where user is the partner (people who shared with me)
  const { data: watchingMe, error: watchingError } = await supabase
    .from('accountability_partners')
    .select(`
      *,
      owner:users!accountability_partners_owner_user_id_fkey(id, email, display_name)
    `)
    .eq('partner_user_id', user.id)
    .is('revoked_at', null)
    .order('granted_at', { ascending: false });

  if (watchingError) {
    console.error('Error fetching watching list:', watchingError);
    return NextResponse.json({ error: 'Failed to fetch watching list' }, { status: 500 });
  }

  return NextResponse.json({
    myPartners: myPartners || [],
    watchingMe: watchingMe || [],
  });
}

export async function POST(request: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { email } = body;

  if (!email || typeof email !== 'string') {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }

  // Look up user by email
  const { data: partner, error: lookupError } = await supabase
    .from('users')
    .select('id, email, display_name')
    .eq('email', email.toLowerCase())
    .single();

  if (lookupError || !partner) {
    return NextResponse.json({ error: 'User not found. They must have a MyVA account first.' }, { status: 404 });
  }

  // Check if already a partner
  const { data: existing } = await supabase
    .from('accountability_partners')
    .select('id, revoked_at')
    .eq('owner_user_id', user.id)
    .eq('partner_user_id', partner.id)
    .single();

  if (existing && !existing.revoked_at) {
    return NextResponse.json({ error: 'This user is already your accountability partner' }, { status: 400 });
  }

  // If previously revoked, reactivate
  if (existing && existing.revoked_at) {
    const { error: reactivateError } = await supabase
      .from('accountability_partners')
      .update({ revoked_at: null, granted_at: new Date().toISOString() })
      .eq('id', existing.id);

    if (reactivateError) {
      console.error('Error reactivating partner:', reactivateError);
      return NextResponse.json({ error: 'Failed to reactivate partner' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Accountability partner reactivated',
      partner: { id: partner.id, email: partner.email, display_name: partner.display_name },
    });
  }

  // Insert new partnership
  const { data: newPartnership, error: insertError } = await supabase
    .from('accountability_partners')
    .insert({
      owner_user_id: user.id,
      partner_user_id: partner.id,
    })
    .select()
    .single();

  if (insertError) {
    console.error('Error creating partnership:', insertError);
    return NextResponse.json({ error: 'Failed to create partnership' }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    message: 'Accountability partner added',
    partnership: newPartnership,
    partner: { id: partner.id, email: partner.email, display_name: partner.display_name },
  });
}

export async function DELETE(request: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const partnershipId = searchParams.get('id');

  if (!partnershipId) {
    return NextResponse.json({ error: 'Partnership ID required' }, { status: 400 });
  }

  // Revoke partnership (set revoked_at)
  const { error } = await supabase
    .from('accountability_partners')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', partnershipId)
    .eq('owner_user_id', user.id); // Only owner can revoke

  if (error) {
    console.error('Error revoking partnership:', error);
    return NextResponse.json({ error: 'Failed to revoke partnership' }, { status: 500 });
  }

  return NextResponse.json({ success: true, message: 'Partnership revoked' });
}
