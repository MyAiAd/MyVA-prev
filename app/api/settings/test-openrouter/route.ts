import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

/**
 * POST /api/settings/test-openrouter
 * Tests the user's OpenRouter API key by making a test request
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    
    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Retrieve API key from Vault using the helper function
    const { data: apiKey, error: vaultError } = await supabase.rpc('get_api_key', {
      p_user_id: user.id,
      p_key_name: 'openrouter_key'
    });

    if (vaultError || !apiKey) {
      return NextResponse.json({ 
        success: false,
        error: 'No API key found. Please save your OpenRouter API key first.' 
      }, { status: 400 });
    }

    // Test the API key with a simple request to OpenRouter
    const testResponse = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
        'X-Title': 'MyVA Platform'
      }
    });

    if (!testResponse.ok) {
      const errorData = await testResponse.json().catch(() => ({}));
      return NextResponse.json({
        success: false,
        error: `OpenRouter API error: ${testResponse.status} ${testResponse.statusText}`,
        details: errorData.error?.message || 'Invalid API key or insufficient permissions'
      }, { status: 400 });
    }

    const models = await testResponse.json();
    
    return NextResponse.json({
      success: true,
      message: 'Connection successful! API key is valid.',
      modelCount: models.data?.length || 0,
      sampleModels: models.data?.slice(0, 3).map((m: any) => m.id) || []
    });

  } catch (error) {
    console.error('Error testing OpenRouter connection:', error);
    return NextResponse.json({ 
      success: false,
      error: 'Failed to test connection',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}
