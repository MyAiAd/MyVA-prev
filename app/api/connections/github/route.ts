/**
 * API Route: GitHub Connection Management
 * GET: Check connection status
 * DELETE: Disconnect GitHub
 */

import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const supabase = createRouteHandlerClient({ cookies });
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    // Check for GitHub connection
    const { data: connection, error } = await supabase
      .from('user_connections')
      .select('*')
      .eq('user_id', user.id)
      .eq('provider', 'github')
      .is('revoked_at', null)
      .single();

    if (error || !connection) {
      return NextResponse.json({ connected: false });
    }

    return NextResponse.json({
      connected: true,
      username: connection.metadata?.username,
      avatar_url: connection.metadata?.avatar_url,
      connected_at: connection.connected_at,
    });
  } catch (error) {
    console.error('Error checking GitHub connection:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const supabase = createRouteHandlerClient({ cookies });
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    // Revoke GitHub connection (set revoked_at)
    const { error } = await supabase
      .from('user_connections')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('provider', 'github');

    if (error) {
      throw error;
    }

    // Note: We keep the token in Vault for audit trail, just mark as revoked
    // If you want to delete from Vault too, add:
    // await supabase.rpc('delete_api_key', { user_id: user.id, key_name: 'github_token' });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error disconnecting GitHub:', error);
    return NextResponse.json({ error: 'Failed to disconnect' }, { status: 500 });
  }
}
