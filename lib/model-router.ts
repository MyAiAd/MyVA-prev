/**
 * Model Router — Pre-routing for model switch detection
 *
 * Detects model-switch requests in user messages via regex (fast path)
 * and LLM classification (slow path for ambiguous cases).
 */

import type { ModelTier, ModelProvider, ModelEntry } from './model-tiers';
import {
  resolveProviderAlias,
  getModelForTier,
  getDefaultTier,
  getMaxTierForProvider,
  isValidProvider,
  PROVIDER_ALIASES,
} from './model-tiers';
import type { MyVASettings } from './myva-onboarding';
import type { ModelPreference, ResolvedModel, MessageIntent } from './session-model';
import { resolveModelPreference, createModelPreference } from './session-model';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface RegexDetectionResult {
  provider: ModelProvider | null;
  tier: ModelTier | null;
  persistence: 'sticky' | 'one_shot';
  matchedPattern: string;
  matchedText: string;
}

export interface LLMClassificationResult {
  is_model_request: boolean;
  provider: string | null;
  tier: ModelTier | null;
  persistence: 'sticky' | 'one_shot' | null;
  extracted_question: string | null;
}

export interface ModelRouteResult {
  shouldSwitch: boolean;
  provider?: ModelProvider;
  model?: string;
  tier?: ModelTier;
  persistence: 'sticky' | 'one_shot';
  cleanedMessage: string;
  notification?: string;
  switchOnly?: boolean;
  displayName?: string;
  costPer1MTokens?: number;
  source?: 'message' | 'session' | 'default';
  /** True if user requested provider that isn't configured and no OpenRouter fallback */
  unavailableProvider?: boolean;
  /** The provider the user requested that isn't available */
  requestedProvider?: ModelProvider;
  /** Friendly message explaining alternatives when provider unavailable */
  unavailableMessage?: string;
}

// -----------------------------------------------------------------------------
// Regex Patterns (US-005)
// -----------------------------------------------------------------------------

const PROVIDER_PATTERN = /\b(?:use|switch\s+to|try)\s+(claude|gpt|openai|anthropic|gemini|deepseek)\b/i;
const ESCALATION_PATTERN = /\b(?:think\s+harder|smarter\s+model|more\s+reasoning|deep(?:er)?\s+analysis|your\s+(?:best|smartest|strongest)|absolute\s+best)\b/i;
const DE_ESCALATION_PATTERN = /\b(?:quick(?:er)?\s+(?:answer|response)|simpler\s+model|cheaper|faster)\b/i;
const STICKY_PATTERN = /\b(?:from\s+now\s+on|for\s+(?:the\s+)?rest|going\s+forward)\b/i;
const ONE_SHOT_PATTERN = /\b(?:just\s+(?:for\s+)?this|only\s+this\s+(?:one|time))\b/i;
const MAX_TIER_PATTERN = /\b(?:absolute\s+best|your\s+(?:very\s+)?best|maximum|strongest)\b/i;
const HIGH_TIER_PATTERN = /\b(?:think\s+harder|smarter|more\s+reasoning|deep(?:er)?)\b/i;

/**
 * Detect model switch intent using regex patterns.
 * Returns null if no switch detected.
 */
export function detectModelSwitchRegex(message: string): RegexDetectionResult | null {
  let provider: ModelProvider | null = null;
  let tier: ModelTier | null = null;
  let persistence: 'sticky' | 'one_shot' = 'sticky';
  let matchedPattern = '';
  let matchedText = '';

  // Check for explicit provider request
  const providerMatch = message.match(PROVIDER_PATTERN);
  if (providerMatch) {
    const rawProvider = providerMatch[1].toLowerCase();
    provider = resolveProviderAlias(rawProvider);
    matchedPattern = 'provider';
    matchedText = providerMatch[0];
  }

  // Check for tier escalation
  if (MAX_TIER_PATTERN.test(message)) {
    tier = 'max';
    matchedPattern = matchedPattern ? `${matchedPattern}+max` : 'max';
    const match = message.match(MAX_TIER_PATTERN);
    if (match) matchedText = matchedText || match[0];
  } else if (HIGH_TIER_PATTERN.test(message)) {
    tier = 'high';
    matchedPattern = matchedPattern ? `${matchedPattern}+high` : 'high';
    const match = message.match(HIGH_TIER_PATTERN);
    if (match) matchedText = matchedText || match[0];
  } else if (ESCALATION_PATTERN.test(message) && !tier) {
    tier = 'high';
    matchedPattern = matchedPattern ? `${matchedPattern}+escalation` : 'escalation';
    const match = message.match(ESCALATION_PATTERN);
    if (match) matchedText = matchedText || match[0];
  }

  // Check for tier de-escalation
  if (DE_ESCALATION_PATTERN.test(message)) {
    tier = 'economy';
    matchedPattern = matchedPattern ? `${matchedPattern}+economy` : 'economy';
    const match = message.match(DE_ESCALATION_PATTERN);
    if (match) matchedText = matchedText || match[0];
  }

  // Check for persistence modifiers
  if (ONE_SHOT_PATTERN.test(message)) {
    persistence = 'one_shot';
  }
  // Sticky is default, only override if one-shot not detected

  // Only return result if we detected something
  if (!provider && !tier) {
    return null;
  }

  return {
    provider,
    tier,
    persistence,
    matchedPattern,
    matchedText,
  };
}

// -----------------------------------------------------------------------------
// LLM Classification (US-006)
// -----------------------------------------------------------------------------

const LLM_CLASSIFIER_PROMPT = `Classify if this message requests a model change. Return ONLY valid JSON:
{
  "is_model_request": boolean,
  "provider": "anthropic"|"openai"|"google"|"deepseek"|null,
  "tier": "economy"|"standard"|"high"|"max"|null,
  "persistence": "sticky"|"one_shot"|null,
  "extracted_question": "the actual question without the model request, or null if only a switch command"
}

Message: "{message}"`;

/**
 * Classify model intent using a cheap LLM call.
 * Only called when regex detection returns null but we suspect intent.
 * Has a 3-second timeout — on timeout, assumes no switch.
 */
export async function classifyModelIntent(
  message: string,
  apiKey: string,
  baseUrl: string = 'https://openrouter.ai/api/v1'
): Promise<LLMClassificationResult | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'openai/gpt-4.1-mini', // Economy model for classification
        messages: [
          {
            role: 'user',
            content: LLM_CLASSIFIER_PROMPT.replace('{message}', message),
          },
        ],
        max_tokens: 200,
        temperature: 0,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      console.warn('[model-router] LLM classifier failed:', response.status);
      return null;
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) return null;

    // Parse JSON from response
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const result = JSON.parse(jsonMatch[0]) as LLMClassificationResult;
    return result;
  } catch (error) {
    clearTimeout(timeout);
    if ((error as Error).name === 'AbortError') {
      console.warn('[model-router] LLM classifier timeout');
    } else {
      console.warn('[model-router] LLM classifier error:', error);
    }
    return null;
  }
}

// -----------------------------------------------------------------------------
// Message Cleaning (US-007)
// -----------------------------------------------------------------------------

// Patterns to strip from messages
const STRIP_PATTERNS = [
  /\b(?:use|switch\s+to|try)\s+(?:claude|gpt|openai|anthropic|gemini|deepseek)\s*/gi,
  /\b(?:think\s+harder|smarter\s+model|more\s+reasoning|deep(?:er)?\s+analysis)\s*/gi,
  /\b(?:quick(?:er)?\s+(?:answer|response)|simpler\s+model|cheaper|faster)\s*/gi,
  /\b(?:from\s+now\s+on|for\s+(?:the\s+)?rest|going\s+forward)\s*/gi,
  /\b(?:just\s+(?:for\s+)?this|only\s+this\s+(?:one|time))\s*/gi,
  /\b(?:your\s+(?:very\s+)?(?:best|smartest|strongest)|absolute\s+best|maximum|strongest)\s*/gi,
  /\bplease\s+use\s+a?\s*/gi,
  /\bcan\s+you\s+use\s*/gi,
  /\bto\s+(?:explain|analyze|help)/gi, // "Use Claude to explain" -> "explain"
];

/**
 * Extract the clean message by removing model-switch commands.
 * Returns null if the result is empty (switch-only command).
 */
export function extractCleanMessage(
  message: string,
  detectionResult: RegexDetectionResult | LLMClassificationResult | null
): string | null {
  // If LLM classification provided an extracted question, use it
  if (detectionResult && 'extracted_question' in detectionResult && detectionResult.extracted_question) {
    const cleaned = detectionResult.extracted_question.trim();
    return cleaned.length > 0 ? cleaned : null;
  }

  // Otherwise, strip patterns from the original message
  let cleaned = message;
  for (const pattern of STRIP_PATTERNS) {
    cleaned = cleaned.replace(pattern, ' ');
  }

  // Clean up extra whitespace and punctuation
  cleaned = cleaned
    .replace(/^\s*[,.:;]?\s*/, '') // Leading punctuation
    .replace(/\s*[,.:;]?\s*$/, '') // Trailing punctuation
    .replace(/\s+/g, ' ') // Multiple spaces
    .trim();

  return cleaned.length > 0 ? cleaned : null;
}

// -----------------------------------------------------------------------------
// Main Orchestrator (US-008)
// -----------------------------------------------------------------------------

/**
 * Route a message through the model-switch detection pipeline.
 *
 * Flow:
 * 1. Try regex detection (fast path)
 * 2. If no match, try LLM classification (slow path, only if API key available)
 * 3. Clean the message
 * 4. Resolve final model from tiers
 */
export async function routeMessage(
  message: string,
  userSettings: MyVASettings,
  sessionPreference?: ModelPreference | null,
  options?: {
    apiKey?: string;
    skipLLMClassifier?: boolean;
  }
): Promise<ModelRouteResult> {
  const userDefaultProvider = userSettings.agents.defaults.provider;
  const userDefaultModel = userSettings.agents.defaults.model;

  // Step 1: Try regex detection
  let detection: RegexDetectionResult | LLMClassificationResult | null = detectModelSwitchRegex(message);

  // Step 2: If no regex match and we have an API key, try LLM classification
  if (!detection && options?.apiKey && !options?.skipLLMClassifier) {
    const llmResult = await classifyModelIntent(message, options.apiKey);
    if (llmResult?.is_model_request) {
      detection = llmResult;
    }
  }

  // If no detection, return no-switch result
  if (!detection) {
    // Still resolve to get current model info
    const resolved = resolveModelPreference(
      null,
      sessionPreference ?? null,
      userDefaultProvider,
      userDefaultModel
    );

    return {
      shouldSwitch: false,
      provider: resolved.provider,
      model: resolved.model,
      tier: resolved.tier,
      persistence: 'sticky',
      cleanedMessage: message,
      source: resolved.source,
      displayName: resolved.displayName,
      costPer1MTokens: resolved.costPer1MTokens,
    };
  }

  // Step 3: Build message intent from detection
  let provider: ModelProvider | null = null;
  let tier: ModelTier | null = null;
  let persistence: 'sticky' | 'one_shot' = 'sticky';
  let ambiguous = false;

  if ('matchedPattern' in detection) {
    // Regex result
    provider = detection.provider;
    tier = detection.tier;
    persistence = detection.persistence;
  } else {
    // LLM result
    if (detection.provider) {
      provider = resolveProviderAlias(detection.provider);
    }
    tier = detection.tier;
    persistence = detection.persistence ?? 'sticky';
  }

  // US-026: Handle ambiguous requests with sensible defaults and logging
  // Provider detected no tier -> standard
  if (provider && !tier) {
    tier = 'standard';
    ambiguous = true;
    console.log(`[model-router] Ambiguous: provider=${provider} without tier, defaulting to standard`);
  }
  // Tier detected no provider -> user default provider
  if (tier && !provider) {
    provider = resolveProviderAlias(userDefaultProvider) ?? 'anthropic';
    ambiguous = true;
    console.log(`[model-router] Ambiguous: tier=${tier} without provider, defaulting to ${provider}`);
  }
  // Neither clear but LLM detected intent -> default to standard tier, user default provider
  if ('is_model_request' in detection && detection.is_model_request && !provider && !tier) {
    provider = resolveProviderAlias(userDefaultProvider) ?? 'anthropic';
    tier = 'standard';
    ambiguous = true;
    console.log(`[model-router] Ambiguous: LLM detected model request but unclear intent, defaulting to ${provider}/${tier}`);
  }

  // Step 4: Clean the message
  const cleanedMessage = extractCleanMessage(message, detection);
  const switchOnly = cleanedMessage === null;

  // Step 5: Resolve the model
  const intent: MessageIntent = {
    provider: provider ?? undefined,
    tier: tier ?? undefined,
    persistence,
  };

  const resolved = resolveModelPreference(
    intent,
    sessionPreference ?? null,
    userDefaultProvider,
    userDefaultModel
  );

  // Step 6: Check if provider is available
  let notification: string | undefined;
  let unavailableProvider = false;
  let unavailableMessage: string | undefined;
  const configuredProviders = userSettings.agents.providers.map((p) => p.name.toLowerCase());
  const hasOpenRouter = configuredProviders.includes('openrouter');

  if (provider && !configuredProviders.includes(provider)) {
    if (hasOpenRouter) {
      // US-023: Auto-fallback via OpenRouter with notification
      notification = `*Using ${resolved.displayName} via OpenRouter*\n\n`;
    } else {
      // US-023: Provider not configured and no OpenRouter - mark as unavailable
      unavailableProvider = true;
      const available = configuredProviders.filter((p) => p !== 'openrouter').join(', ') || 'none';
      unavailableMessage = `I can't use ${provider} because it's not configured in your settings.\n\n` +
        `**Available providers:** ${available || 'none configured'}\n\n` +
        `**To fix this**, you can either:\n` +
        `1. Add an API key for ${provider} in Settings → AI Providers\n` +
        `2. Add OpenRouter which gives access to all providers via a single API key\n\n` +
        `Would you like me to proceed with your default model (${resolved.displayName}) instead?`;
      notification = `*${provider} not configured*\n\n`;
    }
  } else {
    // Build notification based on persistence
    if (persistence === 'one_shot') {
      notification = `*Using ${resolved.displayName} for this response only*\n\n`;
    } else {
      notification = `*Now using ${resolved.displayName} for this session*\n\n`;
    }
  }

  return {
    shouldSwitch: true,
    provider: resolved.provider,
    model: resolved.model,
    tier: resolved.tier,
    persistence,
    cleanedMessage: cleanedMessage ?? '',
    notification,
    switchOnly,
    displayName: resolved.displayName,
    costPer1MTokens: resolved.costPer1MTokens,
    source: 'message',
    unavailableProvider,
    requestedProvider: unavailableProvider ? provider ?? undefined : undefined,
    unavailableMessage,
  };
}

/**
 * Generate notification text for a model switch.
 */
export function generateSwitchNotification(
  displayName: string,
  persistence: 'sticky' | 'one_shot',
  source: 'user' | 'ai'
): string {
  if (source === 'ai') {
    return `*Escalated to ${displayName} for complex reasoning*\n\n`;
  }

  if (persistence === 'one_shot') {
    return `*Using ${displayName} for this response only*\n\n`;
  }

  return `*Now using ${displayName} for this session*\n\n`;
}
