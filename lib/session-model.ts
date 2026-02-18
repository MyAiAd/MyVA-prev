/**
 * Session Model Preference Management
 *
 * Helpers for storing and retrieving model preferences in agent session state.
 * Session data is stored in agent_sessions.session_data JSONB column.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ModelTier, ModelProvider, ModelEntry } from './model-tiers';
import { getModelForTier, getDefaultTier, resolveProviderAlias } from './model-tiers';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface ModelPreference {
  provider: string;
  model: string;
  tier: ModelTier;
  set_at: string;
  set_by: 'user' | 'ai';
}

export interface SessionData {
  project_id: string;
  session_key: string;
  model_preference?: ModelPreference;
}

export interface ResolvedModel {
  provider: ModelProvider;
  model: string;
  tier: ModelTier;
  source: 'message' | 'session' | 'default';
  displayName: string;
  costPer1MTokens: number;
}

export interface MessageIntent {
  provider?: ModelProvider;
  tier?: ModelTier;
  persistence: 'sticky' | 'one_shot';
}

// -----------------------------------------------------------------------------
// Session Preference Helpers
// -----------------------------------------------------------------------------

/**
 * Get the current model preference from session state.
 */
export async function getSessionModelPreference(
  supabase: SupabaseClient,
  sessionId: string
): Promise<ModelPreference | null> {
  const { data, error } = await supabase
    .from('agent_sessions')
    .select('session_data')
    .eq('id', sessionId)
    .single();

  if (error || !data?.session_data) {
    return null;
  }

  const sessionData = data.session_data as SessionData;
  return sessionData.model_preference ?? null;
}

/**
 * Set the model preference in session state.
 */
export async function setSessionModelPreference(
  supabase: SupabaseClient,
  sessionId: string,
  preference: ModelPreference
): Promise<boolean> {
  // First get the current session_data to preserve other fields
  const { data: current } = await supabase
    .from('agent_sessions')
    .select('session_data')
    .eq('id', sessionId)
    .single();

  const currentData = (current?.session_data as SessionData) ?? {};

  const { error } = await supabase
    .from('agent_sessions')
    .update({
      session_data: {
        ...currentData,
        model_preference: preference,
      },
    })
    .eq('id', sessionId);

  return !error;
}

/**
 * Clear the model preference from session state (revert to user defaults).
 */
export async function clearSessionModelPreference(
  supabase: SupabaseClient,
  sessionId: string
): Promise<boolean> {
  // First get the current session_data to preserve other fields
  const { data: current } = await supabase
    .from('agent_sessions')
    .select('session_data')
    .eq('id', sessionId)
    .single();

  const currentData = (current?.session_data as SessionData) ?? {};

  // Remove model_preference while keeping other fields
  const { model_preference: _, ...rest } = currentData;

  const { error } = await supabase
    .from('agent_sessions')
    .update({
      session_data: rest,
    })
    .eq('id', sessionId);

  return !error;
}

// -----------------------------------------------------------------------------
// Precedence Resolution
// -----------------------------------------------------------------------------

/**
 * Resolve which model to use based on precedence:
 * 1. Explicit message intent (highest)
 * 2. Session sticky preference
 * 3. User default settings (lowest)
 *
 * Returns the resolved model with source information.
 */
export function resolveModelPreference(
  messageIntent: MessageIntent | null,
  sessionPreference: ModelPreference | null,
  userDefaultProvider: string,
  userDefaultModel: string
): ResolvedModel {
  // 1. Check explicit message intent (highest priority)
  if (messageIntent) {
    const provider = messageIntent.provider ?? resolveProviderAlias(userDefaultProvider) ?? 'openai';
    const tier = messageIntent.tier ?? getDefaultTier();
    const entry = getModelForTier(provider, tier);

    if (entry) {
      return {
        provider: entry.provider,
        model: entry.modelId,
        tier,
        source: 'message',
        displayName: entry.displayName,
        costPer1MTokens: entry.costPer1MTokens,
      };
    }
  }

  // 2. Check session sticky preference
  if (sessionPreference) {
    const provider = resolveProviderAlias(sessionPreference.provider);
    if (provider) {
      const entry = getModelForTier(provider, sessionPreference.tier);
      if (entry) {
        return {
          provider: entry.provider,
          model: entry.modelId,
          tier: sessionPreference.tier,
          source: 'session',
          displayName: entry.displayName,
          costPer1MTokens: entry.costPer1MTokens,
        };
      }
    }
  }

  // 3. Fall back to user default settings
  const provider = resolveProviderAlias(userDefaultProvider) ?? 'openai';
  const tier = getDefaultTier();
  const entry = getModelForTier(provider, tier);

  if (entry) {
    return {
      provider: entry.provider,
      model: entry.modelId,
      tier,
      source: 'default',
      displayName: entry.displayName,
      costPer1MTokens: entry.costPer1MTokens,
    };
  }

  // Ultimate fallback
  return {
    provider: 'openai',
    model: userDefaultModel || 'openai/gpt-4.1',
    tier: 'standard',
    source: 'default',
    displayName: 'GPT-4.1',
    costPer1MTokens: 2.0,
  };
}

/**
 * Create a ModelPreference object from a resolved model.
 */
export function createModelPreference(
  resolved: ResolvedModel,
  setBy: 'user' | 'ai'
): ModelPreference {
  return {
    provider: resolved.provider,
    model: resolved.model,
    tier: resolved.tier,
    set_at: new Date().toISOString(),
    set_by: setBy,
  };
}
