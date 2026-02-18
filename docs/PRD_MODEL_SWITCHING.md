# PRD: Mid-Chat Model Switching for Zeroclaw

> **Status**: Draft
> **Created**: 2026-02-18
> **Author**: Claude (with user collaboration)

## Executive Summary

A three-layer system enabling users to dynamically switch AI models during conversations using natural language. The system supports immediate routing, persistent preferences, AI self-escalation, and works across both web and Telegram channels.

---

## 1. Confirmed Decisions

| Question | Decision |
|----------|----------|
| **Model tiers** | User says provider name → app picks best model for that tier |
| **Persistence** | Sticky by default; one-shot if user specifies |
| **Telegram** | Modify Zeroclaw Rust code for native detection |
| **Cost controls** | Inform user of equivalent + offer OpenRouter fallback |
| **Self-realization** | User-enabled setting + system prompt instructions |
| **MCP tool scope** | Re-run current message on new model |
| **Pre-router** | Regex for obvious → LLM for ambiguous |
| **Notification** | Prepend brief note to response |

---

## 2. Model Tier Mappings (2026)

Based on [OpenRouter's current offerings](https://openrouter.ai/models):

| Tier | Provider | Model ID | Cost/1M tokens |
|------|----------|----------|----------------|
| **economy** | anthropic | `anthropic/claude-haiku-4.5` | ~$0.80 |
| | openai | `openai/o4-mini` | ~$1.20 |
| | deepseek | `deepseek/deepseek-v3.2` | ~$0.14 |
| **standard** | anthropic | `anthropic/claude-sonnet-4.5` | ~$3.00 |
| | openai | `openai/gpt-4.1` | ~$2.00 |
| | google | `google/gemini-2.5-flash` | ~$0.75 |
| **high** | anthropic | `anthropic/claude-opus-4.5` | ~$15.00 |
| | openai | `openai/o3` | ~$15.00 |
| | google | `google/gemini-3-pro-preview` | ~$7.00 |
| **max** | anthropic | `anthropic/claude-opus-4.6` | ~$20.00 |
| | openai | `openai/o3-pro` | ~$60.00 |

**Tier selection logic**: When user says "use Claude", map to their configured tier:
- If no tier specified → use `standard`
- "smarter Claude" / "think harder" → `high`
- "fastest" / "quick answer" → `economy`
- "your absolute best" → `max`

---

## 3. Three-Layer Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           USER MESSAGE                                       │
│            "Use Claude to explain quantum entanglement"                      │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                    ┌───────────────┴───────────────┐
                    │                               │
                    ▼                               ▼
        ┌───────────────────┐           ┌───────────────────┐
        │   WEB CHANNEL     │           │ TELEGRAM CHANNEL  │
        │   (Next.js API)   │           │ (Zeroclaw Daemon) │
        └─────────┬─────────┘           └─────────┬─────────┘
                  │                               │
                  ▼                               ▼
┌─────────────────────────────────┐   ┌─────────────────────────────────┐
│   LAYER 1: PRE-ROUTER           │   │   LAYER 1: RUST DETECTOR        │
│   ────────────────────────────  │   │   ────────────────────────────  │
│   1. Regex match obvious cases  │   │   1. Regex in Rust on incoming  │
│   2. LLM classify ambiguous     │   │      message before LLM call    │
│   3. Extract actual question    │   │   2. Override provider/model    │
│   4. Route to correct model     │   │      in agent config            │
│   5. Update session preference  │   │   3. Update session state       │
└─────────────────┬───────────────┘   └─────────────────┬───────────────┘
                  │                                     │
                  └──────────────┬──────────────────────┘
                                 │
                                 ▼
              ┌─────────────────────────────────────────┐
              │           ZEROCLAW AGENT                │
              │   ─────────────────────────────────────  │
              │   Has MCP tool: set_model_preference    │
              │   Has system prompt: self-escalation    │
              │                                          │
              │   LAYER 2: MCP TOOL                      │
              │   • AI can invoke to change model       │
              │   • Re-queues current message on        │
              │     new model if requested              │
              │                                          │
              │   LAYER 3: SELF-REALIZATION             │
              │   • Detects own limitations             │
              │   • Invokes MCP tool to escalate        │
              │   • Only active if user enabled         │
              └─────────────────────────────────────────┘
                                 │
                                 ▼
              ┌─────────────────────────────────────────┐
              │              RESPONSE                    │
              │   *Switched to Claude Opus for this*    │
              │   Quantum entanglement is...            │
              └─────────────────────────────────────────┘
```

---

## 4. Layer 1: Pre-Router (Web + Telegram)

### 4.1 Intent Detection Patterns

**Regex patterns (fast path)**:

```typescript
const MODEL_SWITCH_PATTERNS = [
  // Explicit provider requests
  /\b(?:use|switch\s+to|try)\s+(claude|gpt|openai|anthropic|gemini|deepseek)/i,

  // Tier escalation
  /\b(?:think\s+harder|smarter\s+model|more\s+reasoning|deep(?:er)?\s+analysis)/i,
  /\b(?:your\s+(?:best|smartest|strongest))/i,

  // Tier de-escalation
  /\b(?:quick(?:er)?\s+(?:answer|response)|simpler\s+model|cheaper|faster)/i,

  // Persistence modifiers
  /\b(?:from\s+now\s+on|for\s+(?:the\s+)?rest|going\s+forward)/i,  // sticky
  /\b(?:just\s+(?:for\s+)?this|only\s+this\s+(?:one|time))/i,       // one-shot
];
```

**LLM classifier prompt (for ambiguous cases)**:

```
Classify if this message requests a model change. Return JSON:
{
  "is_model_request": boolean,
  "provider": "anthropic"|"openai"|"google"|"deepseek"|null,
  "tier": "economy"|"standard"|"high"|"max"|null,
  "persistence": "sticky"|"one_shot"|null,
  "extracted_question": "the actual question without the model request"
}

Message: "{user_message}"
```

### 4.2 Web Implementation (TypeScript)

**New file**: `lib/model-router.ts`

```typescript
interface ModelRouteResult {
  shouldSwitch: boolean;
  provider?: string;
  model?: string;
  tier?: 'economy' | 'standard' | 'high' | 'max';
  persistence: 'sticky' | 'one_shot';
  cleanedMessage: string;
  notification?: string;  // "Switched to Claude Opus for this response"
}

async function routeMessage(
  message: string,
  userSettings: MyVASettings,
  sessionPreference?: { provider: string; model: string }
): Promise<ModelRouteResult>;
```

**Integration point**: `app/api/agent/chat/route.ts` line ~363, before `buildZeroClawEnv()`:

```typescript
// NEW: Check for model-switch intent
const routeResult = await routeMessage(message, myva, sessionPreference);
if (routeResult.shouldSwitch) {
  // Override provider/model for this request
  // Update session preference if sticky
  // Use routeResult.cleanedMessage as the actual message
}
```

### 4.3 Telegram Implementation (Rust)

**File to modify**: `services/zeroclaw/src/channels/telegram.rs`

Add model detection before message processing in `process_channel_message()`:

```rust
struct ModelSwitchIntent {
    provider: Option<String>,
    tier: Option<ModelTier>,
    persistence: Persistence,
    cleaned_message: String,
}

fn detect_model_switch(message: &str) -> Option<ModelSwitchIntent> {
    // Regex-based detection in Rust
    // Returns None if no switch detected
}
```

**Session state**: Store current model preference in the SQLite memory database under a special key `_session_model_preference`.

---

## 5. Layer 2: MCP Tool

### 5.1 Tool Definition

**Name**: `set_model_preference`

**Schema**:
```json
{
  "name": "set_model_preference",
  "description": "Change the AI model for this conversation. Use when the user asks to switch models, or when you determine a different model would be better suited for the task.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "provider": {
        "type": "string",
        "enum": ["anthropic", "openai", "google", "deepseek", "openrouter"],
        "description": "The AI provider to use"
      },
      "tier": {
        "type": "string",
        "enum": ["economy", "standard", "high", "max"],
        "description": "Reasoning tier: economy=fast/cheap, standard=balanced, high=complex tasks, max=most capable"
      },
      "rerun_current": {
        "type": "boolean",
        "default": true,
        "description": "If true, re-process the current message with the new model"
      },
      "reason": {
        "type": "string",
        "description": "Why you're changing models (for logging)"
      }
    },
    "required": ["tier"]
  }
}
```

### 5.2 Implementation Approach

**Option A: External MCP Server** (simpler, but adds latency)
- Create a small Node.js/Python MCP server
- Expose `set_model_preference` tool
- Tool writes to a state file or calls back to MyVA API

**Option B: Built-in Zeroclaw Tool** (more integrated, recommended)
- Add `set_model_preference` as a native Zeroclaw tool alongside `shell`, `file_read`, etc.
- Tool updates the in-process config and triggers re-execution

**Recommended**: Option B — add as a native tool in `services/zeroclaw/src/tools/`

### 5.3 Re-run Current Message Flow

When `rerun_current: true`:

```
1. AI calls set_model_preference(tier: "high", rerun_current: true)
2. Zeroclaw:
   a. Saves the preference to session state
   b. Updates runtime config with new provider/model
   c. Clears current turn from history
   d. Re-invokes the agent loop with the original message
3. New model processes the message
4. Response includes notification: "*Switched to Claude Opus*"
```

---

## 6. Layer 3: Self-Realization

### 6.1 User Setting

**New setting in MyVASettings**:

```typescript
interface MyVAAgentDefaults {
  // ... existing fields
  auto_escalation: boolean;  // default: false
}
```

### 6.2 System Prompt Addition

When `auto_escalation: true`, append to system prompt:

```
## Model Self-Escalation

You are currently running on {current_model} ({current_tier} tier).

You have access to the `set_model_preference` tool. Use it when:

1. **Task complexity exceeds your capabilities**:
   - Multi-step mathematical proofs
   - Complex code architecture decisions
   - Nuanced analysis requiring extended reasoning

2. **You find yourself uncertain or hedging**:
   - If you would say "I'm not entirely sure" or "this might be wrong"
   - If the task requires expertise you lack confidence in

3. **User explicitly asks for deeper thinking**:
   - "Think harder", "analyze more carefully", "I need your best work"

When escalating, briefly explain why: "This proof requires extended reasoning, switching to a higher-capability model."

Available tiers (you are on {current_tier}):
- economy: Fast, simple tasks
- standard: Balanced capability
- high: Complex reasoning
- max: Most capable, highest cost

Do NOT escalate for:
- Simple factual questions
- Casual conversation
- Tasks you can handle confidently
```

### 6.3 Cost Awareness

When AI attempts to escalate but user lacks the API key:

```
AI invokes: set_model_preference(tier: "max")

Tool response:
"You requested the 'max' tier, but the user only has 'anthropic' configured
which maxes out at 'high' tier (Claude Opus 4.5).

Options:
1. Use Claude Opus 4.5 (high tier) - your best available via Anthropic
2. Use OpenRouter to access Claude Opus 4.6 (max tier) - requires OpenRouter key

Which would you prefer? Or ask the user."
```

---

## 7. Session State Management

### 7.1 Where to Store Model Preference

**Web sessions**: Add to `agent_sessions.session_data` JSONB:

```typescript
interface SessionData {
  project_id: string;
  session_key: string;
  model_preference?: {
    provider: string;
    model: string;
    tier: string;
    set_at: string;
    set_by: 'user' | 'ai';
  };
}
```

**Telegram sessions**: Store in Zeroclaw's SQLite memory:

```sql
-- Special memory entry
INSERT INTO memories (key, value, category, session_id)
VALUES ('_model_preference', '{"provider":"anthropic","tier":"high"}', 'system', ?);
```

### 7.2 Preference Precedence

1. **Explicit in current message** (highest): "use GPT for this"
2. **Session sticky preference**: Set by previous message in same session
3. **User default settings** (lowest): From `profiles.settings.myva`

---

## 8. Response Formatting

### 8.1 Model Switch Notification

Prepend to response when model changed:

```
*Switched to Claude Opus for this response*

[actual response content]
```

Or for AI-initiated escalation:

```
*Escalated to Claude Opus for complex reasoning*

[actual response content]
```

### 8.2 API Response Shape

Extend `MessageResponse`:

```typescript
interface MessageResponse {
  content: string;
  sessionId: string;
  timestamp: string;
  toolsUsed?: string[];
  // NEW fields
  modelUsed?: {
    provider: string;
    model: string;
    tier: string;
  };
  modelSwitched?: boolean;
  switchReason?: string;
}
```

---

## 9. Error Handling

| Scenario | Handling |
|----------|----------|
| User asks for unavailable provider | Inform: "Claude isn't configured. Your options: [list]. Or use OpenRouter?" |
| OpenRouter rate limited | Fall back to user's direct provider keys |
| Model switch mid-complex-task | Complete current tool chain, then switch |
| User says "use X" but X is ambiguous | LLM classifier resolves, or ask: "Did you mean Claude Sonnet or Claude Opus?" |
| Self-escalation loops | Cap at 2 escalations per conversation |

---

## 10. Implementation Phases

### Phase 1: Foundation
- [ ] Add `auto_escalation` to MyVASettings
- [ ] Create model tier mapping configuration
- [ ] Add `model_preference` to session state schema

### Phase 2: Layer 1 (Web Pre-Router)
- [ ] Create `lib/model-router.ts` with regex + LLM classification
- [ ] Integrate into `app/api/agent/chat/route.ts`
- [ ] Add response notification formatting

### Phase 3: Layer 1 (Telegram)
- [ ] Add Rust regex detection in `telegram.rs`
- [ ] Update `process_channel_message()` to apply overrides
- [ ] Store preference in SQLite memory

### Phase 4: Layer 2 (MCP Tool)
- [ ] Add `set_model_preference` tool to Zeroclaw
- [ ] Implement re-run current message logic
- [ ] Wire tool into agent loop

### Phase 5: Layer 3 (Self-Realization)
- [ ] Add system prompt instructions
- [ ] Implement escalation cap
- [ ] Add cost-awareness logic

### Phase 6: Polish
- [ ] Add UI toggle for auto-escalation
- [ ] Add model badge to chat UI
- [ ] Write tests for all layers

---

## 11. Files to Create/Modify

| File | Action | Purpose |
|------|--------|---------|
| `lib/model-router.ts` | Create | Pre-router logic |
| `lib/model-tiers.ts` | Create | Tier→model mappings |
| `lib/myva-onboarding.ts` | Modify | Add `auto_escalation` setting |
| `app/api/agent/chat/route.ts` | Modify | Integrate pre-router |
| `services/zeroclaw/src/channels/telegram.rs` | Modify | Add Rust detection |
| `services/zeroclaw/src/channels/mod.rs` | Modify | Session preference storage |
| `services/zeroclaw/src/tools/model_preference.rs` | Create | Native MCP tool |
| `services/zeroclaw/src/tools/mod.rs` | Modify | Register new tool |
| `supabase/migrations/XXX_add_session_model_preference.sql` | Create | Schema migration |

---

## 12. Open Questions (For Future Iterations)

1. **Cross-session memory**: Should model preference carry across sessions?
2. **Team/org defaults**: Admin-set model restrictions?
3. **Usage analytics**: Track model switches for cost optimization?
4. **A/B testing**: Compare response quality across models?

---

## References

- [OpenRouter Models](https://openrouter.ai/models)
- [Claude Opus 4.6 on OpenRouter](https://openrouter.ai/anthropic/claude-opus-4.6)
- [Anthropic on OpenRouter](https://openrouter.ai/provider/anthropic)
