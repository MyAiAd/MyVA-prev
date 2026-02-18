/**
 * Model Router Integration Tests (US-027)
 *
 * Tests for the TypeScript pre-router pipeline.
 * These 10 cases match the Rust parity tests in US-028.
 *
 * Run with: npx tsx __tests__/model-router.test.ts
 */

import { detectModelSwitchRegex, extractCleanMessage } from '../lib/model-router';

// Simple test framework
let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✓ ${name}`);
    passed++;
  } catch (error) {
    console.error(`✗ ${name}`);
    console.error(`  ${error instanceof Error ? error.message : error}`);
    failed++;
  }
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message?: string) {
  if (actual !== expected) {
    throw new Error(message ?? `Expected ${expected}, got ${actual}`);
  }
}

// ---------------------------------------------------------------------------
// Test Cases — 10 parity cases matching US-028 (Rust)
// ---------------------------------------------------------------------------

console.log('\n=== Model Router Tests (US-027) ===\n');

// Test 1: "Use Claude to explain X" — switch to anthropic standard, cleaned: "explain X"
test('1. Use Claude to explain quantum physics', () => {
  const result = detectModelSwitchRegex('Use Claude to explain quantum physics');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'anthropic', 'Provider should be anthropic');

  const cleaned = extractCleanMessage('Use Claude to explain quantum physics', result);
  // After stripping "Use Claude to", we should get "quantum physics" or similar
  assert(cleaned !== null, 'Cleaned message should not be null');
  assert(cleaned!.toLowerCase().includes('quantum') || cleaned!.toLowerCase().includes('physics'),
    `Cleaned message should contain the question: got "${cleaned}"`);
});

// Test 2: "Think harder about this" — switch to high tier
test('2. Think harder about this', () => {
  const result = detectModelSwitchRegex('Think harder about this problem');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.tier, 'high', 'Tier should be high');
});

// Test 3: "Switch to GPT for the rest" — openai, sticky
test('3. Switch to GPT for the rest of the conversation', () => {
  const result = detectModelSwitchRegex('Switch to GPT for the rest of the conversation');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'openai', 'Provider should be openai');
  assertEqual(result!.persistence, 'sticky', 'Persistence should be sticky');
});

// Test 4: "Just for this one, use Gemini" — google, one_shot
test('4. Just for this one, use Gemini', () => {
  const result = detectModelSwitchRegex('Just for this one, use Gemini');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'google', 'Provider should be google');
  assertEqual(result!.persistence, 'one_shot', 'Persistence should be one_shot');
});

// Test 5: "What's the weather?" — no switch
test('5. What is the weather (no switch)', () => {
  const result = detectModelSwitchRegex("What's the weather today?");
  assertEqual(result, null, 'Should not detect model switch');
});

// Test 6: "Your absolute best" — max tier
test('6. Give me your absolute best analysis', () => {
  const result = detectModelSwitchRegex('Give me your absolute best analysis');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.tier, 'max', 'Tier should be max');
});

// Test 7: "Switch to Claude" — switchOnly (no question)
test('7. Switch to Claude (switch only)', () => {
  const result = detectModelSwitchRegex('Switch to Claude');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'anthropic', 'Provider should be anthropic');

  const cleaned = extractCleanMessage('Switch to Claude', result);
  assertEqual(cleaned, null, 'Cleaned message should be null (switch only)');
});

// Test 8: "Use a cheaper model" — economy tier
test('8. Use a cheaper model', () => {
  const result = detectModelSwitchRegex('Use a cheaper model for this');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.tier, 'economy', 'Tier should be economy');
});

// Test 9: "Faster please" — economy tier (de-escalation)
test('9. Faster please', () => {
  const result = detectModelSwitchRegex('Can you give me a faster response');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.tier, 'economy', 'Tier should be economy');
});

// Test 10: "Switch to DeepSeek" — deepseek provider
test('10. Switch to DeepSeek', () => {
  const result = detectModelSwitchRegex('Try DeepSeek for this task');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'deepseek', 'Provider should be deepseek');
});

// ---------------------------------------------------------------------------
// Additional edge case tests
// ---------------------------------------------------------------------------

console.log('\n=== Additional Edge Cases ===\n');

test('Combined provider + tier: Use GPT with maximum effort', () => {
  const result = detectModelSwitchRegex('Use GPT for your absolute best answer');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'openai', 'Provider should be openai');
  assertEqual(result!.tier, 'max', 'Tier should be max');
});

test('Anthropic alias: Use Claude', () => {
  const result = detectModelSwitchRegex('Use Claude');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'anthropic', 'Provider should be anthropic');
});

test('OpenAI alias: Use GPT', () => {
  const result = detectModelSwitchRegex('Use GPT');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'openai', 'Provider should be openai');
});

test('Google alias: Use Gemini', () => {
  const result = detectModelSwitchRegex('Try Gemini');
  assert(result !== null, 'Should detect model switch');
  assertEqual(result!.provider, 'google', 'Provider should be google');
});

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log('\n=== Test Summary ===\n');
console.log(`Total: ${passed + failed}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);

if (failed > 0) {
  process.exit(1);
}
