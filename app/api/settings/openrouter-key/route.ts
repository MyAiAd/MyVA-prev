import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

/**
 * POST /api/settings/openrouter-key
 * Stores user's OpenRouter API key in Supabase Vault
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    
    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get API key from request body
    const body = await request.json();
    const { apiKey } = body;

    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length === 0) {
      return NextResponse.json({ error: 'API key is required' }, { status: 400 });
    }

    // Store in Vault using the helper function from migration 066
    const { data, error } = await supabase.rpc('store_api_key', {
      p_user_id: user.id,
      p_key_name: 'openrouter_key',
      p_key_value: apiKey.trim()
    });

    if (error) {
      console.error('Error storing API key:', error);
      return NextResponse.json({ error: 'Failed to store API key' }, { status: 500 });
    }

    return NextResponse.json({ 
      success: true, 
      message: 'API key stored successfully',
      vaultKey: data // secret name (not the actual key)
    });
  } catch (error) {
    console.error('Unexpected error storing API key:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * DELETE /api/settings/openrouter-key
 * Removes user's OpenRouter API key from Supabase Vault
 */
export async function DELETE(request: NextRequest) {
  try {
    const supabase = createClient();
    
    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Delete from Vault using the helper function
    const { data, error } = await supabase.rpc('delete_api_key', {
      p_user_id: user.id,
      p_key_name: 'openrouter_key'
    });

    if (error) {
      console.error('Error deleting API key:', error);
      return NextResponse.json({ error: 'Failed to delete API key' }, { status: 500 });
    }

    return NextResponse.json({ 
      success: true, 
      message: 'API key removed successfully',
      deleted: data
    });
  } catch (error) {
    console.error('Unexpected error deleting API key:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * GET /api/settings/openrouter-key
 * Checks if user has an OpenRouter API key stored (doesn't return the actual key)
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = createClient();
    
    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if key exists using the helper function
    const { data, error } = await supabase.rpc('has_api_key', {
      p_user_id: user.id,
      p_key_name: 'openrouter_key'
    });

    if (error) {
      console.error('Error checking API key:', error);
      return NextResponse.json({ error: 'Failed to check API key' }, { status: 500 });
    }

    return NextResponse.json({ 
      exists: data === true,
      message: data ? 'API key is configured' : 'No API key found'
    });
  } catch (error) {
    console.error('Unexpected error checking API key:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
