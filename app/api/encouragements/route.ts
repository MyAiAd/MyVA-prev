import { createServerClient } from '@/lib/database-server';
import { NextRequest, NextResponse } from 'next/server';

// Get encouragements for current user (received from partners)
export async function GET(request: NextRequest) {
  const supabase = createServerClient();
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

  // Get encouragements sent to me (where I'm the owner)
  const { data: encouragements, error } = await supabase
    .from('encouragements')
    .select(`
      *,
      accountability_partner:accountability_partners!inner(
        id,
        owner_user_id,
        partner:users!accountability_partners_partner_user_id_fkey(id, email, display_name)
      )
    `)
    .eq('accountability_partner.owner_user_id', authenticatedUser.id)
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    console.error('Error fetching encouragements:', error);
    return NextResponse.json({ error: 'Failed to fetch encouragements' }, { status: 500 });
  }

  return NextResponse.json({ encouragements: encouragements || [] });
}

// Send encouragement (partner sends to owner)
export async function POST(request: NextRequest) {
  const supabase = createServerClient();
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
  const { ownerUserId, message } = body;

  if (!ownerUserId || !message) {
    return NextResponse.json({ error: 'Owner user ID and message required' }, { status: 400 });
  }

  if (message.length > 500) {
    return NextResponse.json({ error: 'Message must be 500 characters or less' }, { status: 400 });
  }

  // Verify partnership exists and is active
  const { data: partnership, error: lookupError } = await supabase
    .from('accountability_partners')
    .select('id')
    .eq('owner_user_id', ownerUserId)
    .eq('partner_user_id', authenticatedUser.id)
    .is('revoked_at', null)
    .single();

  if (lookupError || !partnership) {
    return NextResponse.json(
      { error: 'You are not an active accountability partner for this user' },
      { status: 403 }
    );
  }

  // Insert encouragement
  const { data: encouragement, error: insertError } = await supabase
    .from('encouragements')
    .insert({
      accountability_partner_id: partnership.id,
      message: message.trim(),
    })
    .select()
    .single();

  if (insertError) {
    console.error('Error creating encouragement:', insertError);
    return NextResponse.json({ error: 'Failed to send encouragement' }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    message: 'Encouragement sent!',
    encouragement,
  });
}
