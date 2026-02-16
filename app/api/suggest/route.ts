import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';

export const runtime = 'nodejs';
export const maxDuration = 30;

interface SuggestRequest {
  type: 'top-level' | 'sub-categories';
  parentCategory?: string;
  description?: string; // For template generation (US-065)
}

/**
 * POST /api/suggest
 * 
 * Generate category name suggestions via OpenRouter API
 * Uses user's API key from Supabase Vault
 * Returns ONLY category names (no descriptions or advice)
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Parse request body
    const body: SuggestRequest = await request.json();
    const { type, parentCategory, description } = body;

    // Retrieve API key from Supabase Vault
    const { data: keyData, error: keyError } = await supabase
      .rpc('get_user_api_key', { user_id: user.id });

    if (keyError || !keyData) {
      return NextResponse.json(
        { error: 'OpenRouter API key not configured. Please add your API key in Settings.' },
        { status: 401 }
      );
    }

    const apiKey = keyData;

    // Construct constrained system prompt
    let systemPrompt = '';
    let userPrompt = '';

    if (description) {
      // US-065: Template generation from description
      systemPrompt = `You are a helpful assistant that suggests life category names based on a user's situation.
Return ONLY a JSON array of 6-8 category name strings. No descriptions, explanations, or other text.
Example format: ["Health", "Career", "Relationships", "Finances"]`;
      
      userPrompt = `Based on this situation, suggest 6-8 relevant life categories:

${description}

Return ONLY a JSON array of category names.`;
    } else if (type === 'sub-categories' && parentCategory) {
      // Sub-category suggestions
      systemPrompt = `You are a helpful assistant that suggests sub-category names for a parent category.
Return ONLY a JSON array of 5-7 sub-category name strings. No descriptions, explanations, or other text.
Example format: ["Exercise", "Nutrition", "Sleep", "Mental Health"]`;
      
      userPrompt = `Suggest 5-7 sub-categories for: ${parentCategory}

Return ONLY a JSON array of sub-category names.`;
    } else {
      // Top-level category suggestions
      systemPrompt = `You are a helpful assistant that suggests life category names.
Return ONLY a JSON array of 8-10 category name strings. No descriptions, explanations, or other text.
Example format: ["Health", "Career", "Relationships", "Finances", "Personal Growth"]`;
      
      userPrompt = `Suggest 8-10 common life categories for a Life Wheel assessment.

Return ONLY a JSON array of category names.`;
    }

    // Call OpenRouter API
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
        'X-Title': 'MyVA - Category Suggestions',
      },
      body: JSON.stringify({
        model: 'anthropic/claude-3.5-sonnet',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.7,
        max_tokens: 300,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('OpenRouter API error:', response.status, errorText);
      return NextResponse.json(
        { error: 'AI service error', details: errorText },
        { status: 500 }
      );
    }

    const result = await response.json();
    const content = result.choices?.[0]?.message?.content || '';

    // Parse JSON array from response
    let suggestions: string[] = [];
    try {
      // Extract JSON array from content (in case there's surrounding text)
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        suggestions = JSON.parse(jsonMatch[0]);
      } else {
        // Try parsing entire content as JSON
        suggestions = JSON.parse(content);
      }

      // Ensure all items are strings and filter out non-names
      suggestions = suggestions
        .filter(item => typeof item === 'string')
        .map(item => item.trim())
        .filter(item => item.length > 0 && item.length <= 30);

    } catch (parseError) {
      console.error('Failed to parse AI response:', content);
      return NextResponse.json(
        { error: 'Failed to parse suggestions' },
        { status: 500 }
      );
    }

    return NextResponse.json({ suggestions });

  } catch (error) {
    console.error('Category suggestion error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Suggestion failed' },
      { status: 500 }
    );
  }
}
