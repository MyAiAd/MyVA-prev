/**
 * Model Tier Configuration
 *
 * Central mapping of provider names and tier levels to OpenRouter model IDs.
 * Used by both web pre-router and Telegram model switching.
 */

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export type ModelTier = 'economy' | 'standard' | 'high' | 'max';

export type ModelProvider = 'anthropic' | 'openai' | 'google' | 'deepseek';

export interface ModelEntry {
  provider: ModelProvider;
  modelId: string;
  displayName: string;
  costPer1MTokens: number;
}

// -----------------------------------------------------------------------------
// Provider Aliases
// -----------------------------------------------------------------------------

export const PROVIDER_ALIASES: Record<string, ModelProvider> = {
  claude: 'anthropic',
  gpt: 'openai',
  gemini: 'google',
};

// -----------------------------------------------------------------------------
// Model Tier Mappings
// -----------------------------------------------------------------------------

export const MODEL_TIERS: Record<ModelTier, Partial<Record<ModelProvider, ModelEntry>>> = {
  economy: {
    anthropic: {
      provider: 'anthropic',
      modelId: 'anthropic/claude-haiku-4.5',
      displayName: 'Claude Haiku 4.5',
      costPer1MTokens: 0.80,
    },
    openai: {
      provider: 'openai',
      modelId: 'openai/o4-mini',
      displayName: 'GPT-4o Mini',
      costPer1MTokens: 1.20,
    },
    deepseek: {
      provider: 'deepseek',
      modelId: 'deepseek/deepseek-v3.2',
      displayName: 'DeepSeek V3.2',
      costPer1MTokens: 0.14,
    },
  },
  standard: {
    anthropic: {
      provider: 'anthropic',
      modelId: 'anthropic/claude-sonnet-4.5',
      displayName: 'Claude Sonnet 4.5',
      costPer1MTokens: 3.00,
    },
    openai: {
      provider: 'openai',
      modelId: 'openai/gpt-4.1',
      displayName: 'GPT-4.1',
      costPer1MTokens: 2.00,
    },
    google: {
      provider: 'google',
      modelId: 'google/gemini-2.5-flash',
      displayName: 'Gemini 2.5 Flash',
      costPer1MTokens: 0.75,
    },
  },
  high: {
    anthropic: {
      provider: 'anthropic',
      modelId: 'anthropic/claude-opus-4.5',
      displayName: 'Claude Opus 4.5',
      costPer1MTokens: 15.00,
    },
    openai: {
      provider: 'openai',
      modelId: 'openai/o3',
      displayName: 'o3',
      costPer1MTokens: 15.00,
    },
    google: {
      provider: 'google',
      modelId: 'google/gemini-3-pro-preview',
      displayName: 'Gemini 3 Pro',
      costPer1MTokens: 7.00,
    },
  },
  max: {
    anthropic: {
      provider: 'anthropic',
      modelId: 'anthropic/claude-opus-4.6',
      displayName: 'Claude Opus 4.6',
      costPer1MTokens: 20.00,
    },
    openai: {
      provider: 'openai',
      modelId: 'openai/o3-pro',
      displayName: 'o3 Pro',
      costPer1MTokens: 60.00,
    },
  },
};

// -----------------------------------------------------------------------------
// Helper Functions
// -----------------------------------------------------------------------------

/**
 * Get the model entry for a given provider and tier.
 * Returns null if the combination is not available.
 */
export function getModelForTier(provider: ModelProvider, tier: ModelTier): ModelEntry | null {
  return MODEL_TIERS[tier]?.[provider] ?? null;
}

/**
 * Get the default tier level.
 */
export function getDefaultTier(): ModelTier {
  return 'standard';
}

/**
 * Resolve a provider alias to the canonical provider name.
 * Returns the input if it's already a valid provider or not an alias.
 */
export function resolveProviderAlias(input: string): ModelProvider | null {
  const normalized = input.toLowerCase().trim();

  // Check if it's already a valid provider
  if (isValidProvider(normalized)) {
    return normalized as ModelProvider;
  }

  // Check aliases
  if (normalized in PROVIDER_ALIASES) {
    return PROVIDER_ALIASES[normalized];
  }

  return null;
}

/**
 * Check if a string is a valid provider name.
 */
export function isValidProvider(value: string): value is ModelProvider {
  return ['anthropic', 'openai', 'google', 'deepseek'].includes(value);
}

/**
 * Check if a string is a valid tier name.
 */
export function isValidTier(value: string): value is ModelTier {
  return ['economy', 'standard', 'high', 'max'].includes(value);
}

/**
 * Get all available tiers for a provider.
 */
export function getAvailableTiersForProvider(provider: ModelProvider): ModelTier[] {
  const tiers: ModelTier[] = [];
  for (const tier of ['economy', 'standard', 'high', 'max'] as ModelTier[]) {
    if (MODEL_TIERS[tier]?.[provider]) {
      tiers.push(tier);
    }
  }
  return tiers;
}

/**
 * Get the highest available tier for a provider.
 */
export function getMaxTierForProvider(provider: ModelProvider): ModelTier | null {
  const tiers = getAvailableTiersForProvider(provider);
  if (tiers.length === 0) return null;

  // Tiers are ordered from lowest to highest
  const tierOrder: ModelTier[] = ['economy', 'standard', 'high', 'max'];
  for (let i = tierOrder.length - 1; i >= 0; i--) {
    if (tiers.includes(tierOrder[i])) {
      return tierOrder[i];
    }
  }
  return null;
}
