# PRD: Mid-Chat Model Switching for ZeroClaw

## Introduction

Enable users to dynamically switch AI models during conversations using natural language commands (e.g., "use Claude for this", "think harder", "switch to GPT"). The system uses a three-layer architecture: a pre-router that intercepts model-switch intent before the LLM call, a native ZeroClaw tool the AI can invoke programmatically, and a self-realization layer where the AI can autonomously escalate to a more capable model when it detects its own limitations.

This feature spans two codebases:

- **MyVA** (Next.js, TypeScript) — the web application, chat API route, settings, and UI
- **ZeroClaw** (Rust) — the agent runtime at `services/zeroclaw/`. ZeroClaw is a Rust binary that runs as a Docker service. The web app communicates with it via `docker exec zeroclaw-agent zeroclaw agent -m "message"` with per-project HOME directory isolation. ZeroClaw also runs a Telegram channel natively via `zeroclaw daemon`.

**Critical architecture context:**
- ZeroClaw does NOT expose HTTP APIs — web integration uses `docker exec` into the running container
- ZeroClaw uses TOML config (`~/.zeroclaw/config.toml`), not JSON
- Session isolation is via `HOME=/state/<sessionKey>` — each project gets its own `~/.zeroclaw/` directory with independent config, SQLite memory, and workspace
- ZeroClaw env var overrides: `PROVIDER`, `ZEROCLAW_MODEL`, `ZEROCLAW_WORKSPACE`, `ZEROCLAW_GATEWAY_PORT` — but `api_key` and `default_temperature` have NO env var override and must be in `config.toml`
- Model overrides for web are passed as `-e PROVIDER=<provider> -e ZEROCLAW_MODEL=<model>` on the `docker exec` command
- ZeroClaw's built-in tools: `shell`, `file_read`, `file_write`, `memory_store`, `memory_recall`, `memory_forget`, `browser_open`, `http_request`
- **ZeroClaw now has MCP support** (`src/mcp/` module with stdio + HTTP/SSE transports, `McpManager`, tool discovery and routing). The `set_model_preference` tool will be added as a **native ZeroClaw tool** in Rust, following the same trait-based pattern as existing tools in `src/tools/`.
- Telegram uses ZeroClaw's native channel system (`zeroclaw daemon` mode) with code in `src/channels/telegram.rs`
- ZeroClaw coding guidelines are in `services/zeroclaw/AGENTS.md`: trait-driven, minimal deps, never log secrets, `cargo test` + `cargo clippy -- -D warnings` + `cargo fmt` required

---

## Goals

- Allow users to switch AI providers/models mid-conversation using natural language
- Support four model tiers: economy, standard, high, max — each mapping to specific provider models
- Make model preferences sticky by default within a session, with one-shot override support
- Enable AI self-escalation to more capable models when it detects task complexity beyond its capabilities (opt-in)
- Work identically across web and Telegram channels
- Inform users transparently when a model switch occurs and why
- Show a "thinking with a better model..." indicator during AI-initiated re-runs
- Respect user cost constraints by offering fallbacks when preferred providers aren't configured
- Expose `/model` command in Telegram for users to check/change active model

---

## Model Tier Mappings (2026)

Based on [OpenRouter's current offerings](https://openrouter.ai/models):

| Tier | anthropic | openai | google | deepseek |
|------|-----------|--------|--------|----------|
| **economy** | claude-haiku-4.5 (~$0.80) | o4-mini (~$1.20) | — | deepseek-v3.2 (~$0.14) |
| **standard** | claude-sonnet-4.5 (~$3.00) | gpt-4.1 (~$2.00) | gemini-2.5-flash (~$0.75) | — |
| **high** | claude-opus-4.5 (~$15.00) | o3 (~$15.00) | gemini-3-pro-preview (~$7.00) | — |
| **max** | claude-opus-4.6 (~$20.00) | o3-pro (~$60.00) | — | — |

**Tier selection logic**: When user says "use Claude", map to their configured tier:
- If no tier specified → use `standard`
- "smarter Claude" / "think harder" → `high`
- "fastest" / "quick answer" → `economy`
- "your absolute best" → `max`

---

## Three-Layer Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                       USER MESSAGE                           │
│          "Use Claude to explain quantum entanglement"        │
└──────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              │                               │
              ▼                               ▼
  ┌───────────────────┐           ┌───────────────────┐
  │   WEB CHANNEL     │           │ TELEGRAM CHANNEL  │
  │   (Next.js API)   │           │ (ZeroClaw Daemon) │
  └─────────┬─────────┘           └─────────┬─────────┘
            │                               │
            ▼                               ▼
┌─────────────────────────┐   ┌─────────────────────────┐
│  LAYER 1: TS PRE-ROUTER │   │  LAYER 1: RUST DETECTOR │
│  ──────────────────────  │   │  ──────────────────────  │
│  1. Regex fast path      │   │  1. Regex in Rust        │
│  2. LLM classify         │   │  2. /model command       │
│     ambiguous            │   │  3. Override PROVIDER +  │
│  3. Extract question     │   │     ZEROCLAW_MODEL in    │
│  4. Override PROVIDER +  │   │     agent config         │
│     ZEROCLAW_MODEL on    │   │  4. Update SQLite memory │
│     docker exec          │   │                          │
│  5. Update session_data  │   │                          │
└────────────┬────────────┘   └────────────┬────────────┘
             │                              │
             └──────────────┬───────────────┘
                            │
                            ▼
          ┌─────────────────────────────────────┐
          │         ZEROCLAW AGENT (Rust)        │
          │  ─────────────────────────────────  │
          │  Has native tool: set_model_pref    │
          │  Has system prompt: self-escalation │
          │                                      │
          │  LAYER 2: NATIVE TOOL                │
          │  • AI invokes set_model_preference   │
          │  • Re-queues message on new model    │
          │  • Shows "thinking with a better     │
          │    model..." indicator                │
          │                                      │
          │  LAYER 3: SELF-REALIZATION           │
          │  • Detects own limitations            │
          │  • Invokes tool to escalate           │
          │  • Only active if user enabled        │
          └─────────────────────────────────────┘
                            │
                            ▼
          ┌─────────────────────────────────────┐
          │              RESPONSE                │
          │  *Switched to Claude Opus*           │
          │  Quantum entanglement is...          │
          └─────────────────────────────────────┘
```

---

## User Stories

---

### Phase 1: Foundation — Configuration & Data Layer (TypeScript)

---

### US-001: Create model tier mapping configuration file
**Description:** As a developer, I need a central configuration that maps provider names and tier levels to specific OpenRouter model IDs so that all routing logic references a single source of truth.

**Acceptance Criteria:**
- [ ] Create `lib/model-tiers.ts` exporting a `MODEL_TIERS` constant
- [ ] Define four tiers: `economy`, `standard`, `high`, `max`
- [ ] Each tier contains entries for providers: `anthropic`, `openai`, `google`, `deepseek` (where applicable)
- [ ] Each entry has: `provider`, `modelId` (OpenRouter format e.g. `anthropic/claude-sonnet-4.5`), `displayName`, `costPer1MTokens` (number)
- [ ] Export `getModelForTier(provider: string, tier: string)` returning `ModelEntry | null`
- [ ] Export `getDefaultTier()` returning `'standard'`
- [ ] Export `PROVIDER_ALIASES` map: `{ claude: 'anthropic', gpt: 'openai', gemini: 'google' }`
- [ ] Export TypeScript types: `ModelTier`, `ModelProvider`, `ModelEntry`
- [ ] Include 2026 model data inline per the tier table in this PRD
- [ ] Typecheck passes

---

### US-002: Add auto_escalation setting to MyVASettings
**Description:** As a user, I want an opt-in setting that allows the AI to automatically switch to a more capable model when it determines the task exceeds its current model's abilities.

**Acceptance Criteria:**
- [ ] Add `auto_escalation: boolean` (default `false`) to the `MyVAAgentDefaults` interface
- [ ] Update `lib/myva-onboarding.ts` to include `auto_escalation: false` in default settings
- [ ] Setting is read from `profiles.settings.myva.agent_defaults.auto_escalation`
- [ ] No UI toggle yet — setting is only programmatically accessible (UI added in US-024)
- [ ] Typecheck passes

---

### US-003: Add model_preference field to session state schema
**Description:** As a developer, I need the session data schema to support storing a user's current model preference so it persists across messages within a session.

**Acceptance Criteria:**
- [ ] Extend the `SessionData` TypeScript interface (used in `agent_sessions.session_data` JSONB) with an optional `model_preference` field containing: `provider` (string), `model` (string), `tier` (string), `set_at` (ISO string), `set_by` ('user' | 'ai')
- [ ] No database migration needed — `session_data` is already JSONB
- [ ] Create `lib/session-model.ts` with helpers: `getSessionModelPreference()`, `setSessionModelPreference()`, `clearSessionModelPreference()`
- [ ] Typecheck passes

---

### US-004: Define model preference precedence logic
**Description:** As a developer, I need a function that resolves which model to use for a given request by checking explicit message intent, session sticky preference, and user default settings in priority order.

**Acceptance Criteria:**
- [ ] Create `resolveModelPreference()` in `lib/session-model.ts`
- [ ] Precedence: 1) explicit intent in current message, 2) session sticky preference, 3) user default from `profiles.settings.myva`
- [ ] Signature: `resolveModelPreference(messageIntent, sessionData, userSettings): ResolvedModel`
- [ ] `ResolvedModel` includes: `provider`, `model`, `tier`, `source: 'message' | 'session' | 'default'`
- [ ] Typecheck passes

---

### Phase 2: Layer 1 — Web Pre-Router (TypeScript)

---

### US-005: Create regex-based model switch detection
**Description:** As a developer, I need fast regex-based detection of obvious model-switch requests in user messages so that clear commands like "use Claude" or "switch to GPT" are caught without an LLM call.

**Acceptance Criteria:**
- [ ] Create `lib/model-router.ts` with a `detectModelSwitchRegex(message: string)` function
- [ ] Detect explicit provider requests: `/\b(?:use|switch\s+to|try)\s+(claude|gpt|openai|anthropic|gemini|deepseek)/i`
- [ ] Detect tier escalation: `/\b(?:think\s+harder|smarter\s+model|more\s+reasoning|deep(?:er)?\s+analysis)/i` and `/\b(?:your\s+(?:best|smartest|strongest))/i`
- [ ] Detect tier de-escalation: `/\b(?:quick(?:er)?\s+(?:answer|response)|simpler\s+model|cheaper|faster)/i`
- [ ] Detect persistence modifiers — sticky: `/\b(?:from\s+now\s+on|for\s+(?:the\s+)?rest|going\s+forward)/i`, one-shot: `/\b(?:just\s+(?:for\s+)?this|only\s+this\s+(?:one|time))/i`
- [ ] Return `RegexDetectionResult | null` with: `provider?`, `tier?`, `persistence`, `matchedPattern`
- [ ] Default persistence to `'sticky'` when no modifier detected
- [ ] Map natural language to tiers: "think harder"/"smarter" → `high`, "fastest"/"quick" → `economy`, "your absolute best" → `max`
- [ ] Typecheck passes

---

### US-006: Create LLM-based ambiguous intent classifier
**Description:** As a developer, I need an LLM-based classifier for ambiguous messages where the regex doesn't match but the message might still contain a model-switch request.

**Acceptance Criteria:**
- [ ] Add `classifyModelIntent(message: string)` function in `lib/model-router.ts`
- [ ] Uses the user's configured economy-tier model (cheapest) for classification
- [ ] Prompt returns JSON: `{ is_model_request, provider, tier, persistence, extracted_question }`
- [ ] Timeout: 3 seconds max — if timeout, assume no model switch and pass through
- [ ] Only called when regex detection returns `null`
- [ ] Typecheck passes

---

### US-007: Create message cleaning / question extraction
**Description:** As a developer, I need a function that strips the model-switch command from the user's message, leaving only the actual question.

**Acceptance Criteria:**
- [ ] Add `extractCleanMessage(message, detectionResult)` to `lib/model-router.ts`
- [ ] For regex matches: remove the matched portion and trim
- [ ] For LLM classification: use the `extracted_question` field
- [ ] If cleaned message is empty (user only said "switch to Claude"): return `null` — caller confirms switch without querying model
- [ ] Edge case: "Use Claude to explain quantum physics" → "explain quantum physics"
- [ ] Edge case: "Switch to GPT" → `null` (switch-only)
- [ ] Typecheck passes

---

### US-008: Build the main routeMessage orchestrator
**Description:** As a developer, I need a top-level `routeMessage()` function that orchestrates regex → LLM classify → clean message → resolve model into a single call.

**Acceptance Criteria:**
- [ ] Add `routeMessage()` as the main export of `lib/model-router.ts`
- [ ] Signature: `routeMessage(message, userSettings, sessionPreference?): Promise<ModelRouteResult>`
- [ ] `ModelRouteResult`: `{ shouldSwitch, provider?, model?, tier?, persistence, cleanedMessage, notification?, switchOnly? }`
- [ ] Flow: regex detect → (if null) LLM classify → extract clean message → resolve model from tiers config
- [ ] If resolved provider isn't available (no API key), set notification to suggest alternatives or OpenRouter fallback
- [ ] Typecheck passes

---

### US-009: Integrate pre-router into web chat API route
**Description:** As a developer, I need to wire the model router into `app/api/agent/chat/route.ts` so every web chat message is checked for model-switch intent before the ZeroClaw `docker exec` call.

**Acceptance Criteria:**
- [ ] Before the `docker exec` call in the chat route, call `routeMessage()`
- [ ] If `routeResult.shouldSwitch`: override `-e PROVIDER=<provider> -e ZEROCLAW_MODEL=<model>` on the `docker exec` command
- [ ] If `persistence === 'sticky'`: update `agent_sessions.session_data.model_preference` via Supabase
- [ ] Use `routeResult.cleanedMessage` as the message sent to ZeroClaw
- [ ] If `routeResult.switchOnly` (no question): respond immediately with confirmation, skip `docker exec`
- [ ] Read session preference from `agent_sessions.session_data` at start of handler
- [ ] Typecheck passes

---

### US-010: Generate model switch notification in responses
**Description:** As a user, I want a brief note at the top of a response when the AI model has been switched.

**Acceptance Criteria:**
- [ ] When model switched, prepend notification to response content
- [ ] User-initiated format: `*Switched to {displayName} for this response*`
- [ ] Sticky switch format: `*Now using {displayName} for this session*`
- [ ] One-shot format: `*Using {displayName} for this response only*`
- [ ] Notification is italicized markdown, separated by blank line
- [ ] Typecheck passes

---

### US-011: Extend API response shape with model metadata
**Description:** As a developer, I need the chat API response to include which model was used and whether a switch occurred.

**Acceptance Criteria:**
- [ ] Extend `MessageResponse` with: `modelUsed?: { provider, model, tier }`, `modelSwitched?: boolean`, `switchReason?: string`
- [ ] Populate on every response (even when no switch — `modelSwitched: false`)
- [ ] Typecheck passes

---

### Phase 3: Layer 1 — Telegram Pre-Router (Rust)

> **⚠️ LANGUAGE SWITCH: The following stories modify Rust code in `services/zeroclaw/src/`.** Use `cargo check`, `cargo test`, and `cargo clippy -- -D warnings`. TypeScript typecheck is NOT applicable. Read `services/zeroclaw/AGENTS.md` before writing code. Commit to `MyAiAd/zeroclaw` repo, then update submodule pointer in MyVA.

---

### US-012: Create Rust model tier configuration module
**Description:** As a developer, I need a Rust equivalent of the TypeScript model tier mappings so the Telegram channel and native tools can resolve providers and tiers without calling back to Next.js.

**Acceptance Criteria:**
- [ ] Create `services/zeroclaw/src/model_tiers.rs`
- [ ] Define `enum ModelTier { Economy, Standard, High, Max }` with `Display` and `FromStr` traits
- [ ] Define `enum ModelProvider { Anthropic, OpenAI, Google, DeepSeek }` with `Display` and `FromStr` traits
- [ ] Define `struct ModelEntry { provider: ModelProvider, model_id: String, display_name: String, cost_per_1m: f64 }`
- [ ] Implement `get_model_for_tier(provider: &ModelProvider, tier: &ModelTier) -> Option<ModelEntry>`
- [ ] Implement `get_default_tier() -> ModelTier` returning `Standard`
- [ ] Include `PROVIDER_ALIASES` hashmap: `{"claude" => Anthropic, "gpt" => OpenAI, "gemini" => Google}`
- [ ] Same model data as US-001 TypeScript version
- [ ] `cargo check` passes
- [ ] `cargo test` passes for unit tests

---

### US-013: Create Rust regex-based model switch detector
**Description:** As a developer, I need regex-based model-switch detection in Rust that mirrors the TypeScript patterns, for use by the Telegram channel and the native `set_model_preference` tool.

**Acceptance Criteria:**
- [ ] Create `services/zeroclaw/src/model_router.rs`
- [ ] Define `struct ModelSwitchIntent { provider: Option<ModelProvider>, tier: Option<ModelTier>, persistence: Persistence, cleaned_message: String, switch_only: bool }`
- [ ] Define `enum Persistence { Sticky, OneShot }`
- [ ] Implement `detect_model_switch(message: &str) -> Option<ModelSwitchIntent>`
- [ ] Use the `regex` crate with same patterns as US-005 (TypeScript parity)
- [ ] Extract cleaned message (original minus switch command)
- [ ] If cleaned message is empty, set `switch_only: true`
- [ ] Unit tests: at least 10 messages (same cases as US-005 for parity)
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### US-014: Store model preference in ZeroClaw SQLite memory
**Description:** As a developer, I need to persist the user's model preference in ZeroClaw's SQLite memory so it survives across messages within a Telegram session.

**Acceptance Criteria:**
- [ ] Add functions using ZeroClaw's existing `memory_store`/`memory_recall` system:
  - `save_model_preference(memory: &MemoryBackend, pref: &ModelPreference) -> Result<()>`
  - `load_model_preference(memory: &MemoryBackend) -> Result<Option<ModelPreference>>`
  - `clear_model_preference(memory: &MemoryBackend) -> Result<()>`
- [ ] Define `struct ModelPreference { provider: String, model_id: String, tier: String, set_at: String, set_by: String }`
- [ ] Store under key `_system_model_preference` in the `system` category
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### US-015: Integrate model router into Telegram channel message processing
**Description:** As a developer, I need to wire the Rust model router into the Telegram channel's message pipeline so model-switch intents are detected and applied before the LLM call.

**Acceptance Criteria:**
- [ ] Modify `services/zeroclaw/src/channels/telegram.rs` message processing function
- [ ] Before LLM call: run `detect_model_switch()` on incoming message
- [ ] If switch detected: resolve model via `get_model_for_tier()`, override agent config's `model` field, save to SQLite if sticky, use cleaned message
- [ ] If no switch detected: check SQLite for sticky preference, apply if present
- [ ] If `switch_only`: send confirmation to Telegram and return early
- [ ] Prepend switch notification to response: `*Switched to {display_name}*`
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### US-016: Add /model Telegram command
**Description:** As a Telegram user, I want a `/model` command that shows my current active model and allows me to change it.

**Acceptance Criteria:**
- [ ] Register `/model` command in ZeroClaw's Telegram command handler
- [ ] `/model` with no arguments: respond with "Currently using: {display_name} ({tier} tier via {provider})"
- [ ] `/model claude` → switch to Anthropic standard tier
- [ ] `/model gpt high` → switch to OpenAI high tier
- [ ] `/model economy` → switch current provider to economy tier
- [ ] `/model reset` → clear sticky preference, revert to user default
- [ ] Invalid input: respond with usage help listing available providers and tiers
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### Phase 4: Layer 2 — Native ZeroClaw Tool (Rust)

> **⚠️ LANGUAGE: Rust.** These stories add a new native tool to `services/zeroclaw/src/tools/`. Follow the existing tool trait pattern used by `shell`, `file_read`, etc.

---

### US-017: Create set_model_preference tool definition and registration
**Description:** As a developer, I need to define and register the `set_model_preference` native tool so the AI agent can programmatically invoke model switches via tool use.

**Acceptance Criteria:**
- [ ] Create `services/zeroclaw/src/tools/model_preference.rs`
- [ ] Implement ZeroClaw's tool trait (same pattern as `shell`, `file_read`, etc.)
- [ ] Tool name: `set_model_preference`
- [ ] Tool description: "Change the AI model for this conversation. Use when the user asks to switch models, or when you determine a different model would be better suited for the task."
- [ ] Input schema properties: `provider` (optional string enum), `tier` (required string enum: economy/standard/high/max), `rerun_current` (boolean, default true), `reason` (optional string)
- [ ] Register tool in `services/zeroclaw/src/tools/mod.rs` (or factory module)
- [ ] Tool appears in agent's available tools list
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### US-018: Implement set_model_preference tool execution
**Description:** As a developer, I need the tool execution handler that changes the model when the AI invokes `set_model_preference`.

**Acceptance Criteria:**
- [ ] Tool handler resolves tier + provider to specific model using `model_tiers` module (US-012)
- [ ] Validates model is available (checks config for provider API key or OpenRouter availability)
- [ ] Saves preference to SQLite memory via US-014 helpers
- [ ] Returns confirmation: "Model preference updated to {displayName} ({tier} tier). Note: ~${cost}/1M tokens."
- [ ] If tier/provider unavailable, returns informative error: "Requested '{tier}' via {provider}, but user only has {available} configured. Options: {list}. Or suggest adding OpenRouter key."
- [ ] Tool never panics — always returns a tool result (success or error)
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### US-019: Implement re-run current message on new model
**Description:** As a developer, I need `rerun_current: true` behavior that re-processes the current message with the newly selected model, showing a "thinking with a better model..." indicator.

**Acceptance Criteria:**
- [ ] When `rerun_current: true`:
  1. Save preference to session state
  2. Update runtime config with new provider/model
  3. Clear current turn from conversation history (the tool-use turn)
  4. Send intermediate indicator to user: "*Thinking with a better model...*" (for Telegram, send as a message; for web, include in streaming response)
  5. Re-invoke agent loop with original user message
  6. New model processes message from scratch
- [ ] Response from new model includes: `*Switched to {displayName} for this response*`
- [ ] When `rerun_current: false`: save preference, return confirmation, new model takes effect on NEXT message
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### US-020: Add escalation cap to prevent infinite model switching loops
**Description:** As a developer, I need a safeguard that prevents the AI from endlessly escalating models in a single turn.

**Acceptance Criteria:**
- [ ] Track escalation count per conversation turn (resets each new user message)
- [ ] Maximum 2 model switches per turn
- [ ] On 3rd attempt: tool returns "Maximum model switches reached for this message. Proceeding with current model ({current_model})."
- [ ] Log warning when cap is hit
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### Phase 5: Layer 3 — Self-Realization (TypeScript + Rust)

---

### US-021: Add self-escalation system prompt instructions
**Description:** As a developer, I need to append self-escalation instructions to the agent's system prompt when `auto_escalation` is enabled.

> **Language: TypeScript** — system prompt is assembled in the Next.js API route before being passed to ZeroClaw.

**Acceptance Criteria:**
- [ ] In system prompt construction logic, check `userSettings.myva.agent_defaults.auto_escalation`
- [ ] When enabled, append block instructing the AI about `set_model_preference` tool usage:
  - Use when task complexity exceeds capabilities (multi-step proofs, complex architecture)
  - Use when uncertain or hedging ("I'm not entirely sure", "this might be wrong")
  - Use when user asks for deeper thinking
  - Do NOT escalate for simple factual questions, casual conversation, confident tasks
  - Available tiers listed with current tier indicated
- [ ] Substitute `{current_model}` and `{current_tier}` with actual resolved values
- [ ] When `auto_escalation` is `false`: do NOT include this section
- [ ] Typecheck passes

---

### US-022: Implement cost-awareness in self-escalation tool responses
**Description:** As a developer, I need the `set_model_preference` tool to inform the AI about cost and availability constraints during escalation.

> **Language: Rust** — this is in the tool handler (US-018 extension).

**Acceptance Criteria:**
- [ ] When AI escalates but requested tier exceeds available providers: tool response includes max available tier, alternatives, and suggestion to ask user about OpenRouter
- [ ] When OpenRouter IS configured: fulfill any tier request via OpenRouter
- [ ] Include approximate cost: "Note: {model} costs ~${cost}/1M tokens"
- [ ] `cargo check` passes
- [ ] `cargo test` passes

---

### Phase 6: Polish & UI (TypeScript)

---

### US-023: Handle unavailable provider gracefully in web UI
**Description:** As a user, if I request a provider that isn't configured, I want a helpful message explaining my options.

**Acceptance Criteria:**
- [ ] When `routeMessage()` resolves to an unconfigured provider: do NOT call ZeroClaw, return friendly message listing available providers and suggesting OpenRouter
- [ ] If OpenRouter IS configured: auto-fallback and note "Using {model} via OpenRouter"
- [ ] Typecheck passes

---

### US-024: Add auto-escalation toggle to settings UI
**Description:** As a user, I want to enable or disable AI auto-escalation from my settings page.

**Acceptance Criteria:**
- [ ] In MyVA settings (agent defaults section): toggle for "Allow AI to auto-escalate models"
- [ ] Reads/writes `profiles.settings.myva.agent_defaults.auto_escalation`
- [ ] Default: off
- [ ] Helper text: "When enabled, the AI can switch to a more capable (and more expensive) model if it determines the task requires it. You'll always be notified."
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

---

### US-025: Display model badge in web chat UI
**Description:** As a user, I want to see which AI model generated each response.

**Acceptance Criteria:**
- [ ] Each agent message bubble shows a small badge with model name (e.g., "Claude Sonnet", "GPT-4.1")
- [ ] Badge uses `modelUsed` field from API response (US-011)
- [ ] If `modelSwitched: true`: badge has subtle highlight/icon indicating a switch
- [ ] Badge is unobtrusive — small text below message bubble
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

---

### US-026: Handle ambiguous model requests with sensible defaults
**Description:** As a user, if I say something like "use Claude" without specifying a tier, the system should pick the standard tier by default.

**Acceptance Criteria:**
- [ ] Provider detected but no tier → default to `standard` for that provider
- [ ] Tier detected but no provider → use user's default provider at requested tier
- [ ] Neither clear but LLM says `is_model_request: true` → use classifier's best guess, default `standard` and user's default provider for any `null` fields
- [ ] Log ambiguous resolutions for debugging
- [ ] Typecheck passes

---

### US-027: Write integration tests for web pre-router
**Description:** As a developer, I need tests verifying the full pre-router pipeline.

**Acceptance Criteria:**
- [ ] Test file at `__tests__/model-router.test.ts`
- [ ] Test cases:
  1. "Use Claude to explain X" → shouldSwitch: true, provider: anthropic, tier: standard, cleanedMessage: "explain X"
  2. "Think harder about this" → shouldSwitch: true, tier: high
  3. "Switch to GPT for the rest" → shouldSwitch: true, provider: openai, persistence: sticky
  4. "Just use Gemini for this one" → shouldSwitch: true, provider: google, persistence: one_shot
  5. "What's the weather?" → shouldSwitch: false
  6. "Your absolute best" → shouldSwitch: true, tier: max
  7. "Switch to Claude" (no question) → switchOnly: true
  8. "Use a cheaper model" → shouldSwitch: true, tier: economy
  9. "Faster please" → shouldSwitch: true, tier: economy
  10. "Switch to DeepSeek" → shouldSwitch: true, provider: deepseek
- [ ] Tests pass
- [ ] Typecheck passes

---

### US-028: Write tests for Rust model router
**Description:** As a developer, I need unit tests for the Rust detection and routing logic to ensure parity with TypeScript.

> **⚠️ LANGUAGE: Rust.** Use `cargo test`.

**Acceptance Criteria:**
- [ ] Test module in `services/zeroclaw/src/model_router.rs`
- [ ] Same 10 test cases as US-027 (TypeScript parity)
- [ ] Additional tests for `ModelTier` and `ModelProvider` enum parsing
- [ ] Tests for `/model` command parsing (US-016)
- [ ] `cargo test` passes
- [ ] `cargo check` passes

---

## Error Handling

| Scenario | Handling |
|----------|----------|
| User asks for unavailable provider | Inform with alternatives; auto-fallback to OpenRouter if configured |
| OpenRouter rate limited | Fall back to user's direct provider keys |
| Model switch mid-tool-chain | Complete current tool chain, apply switch to next turn |
| Ambiguous model request | LLM classifier resolves; default to standard tier if still unclear |
| Self-escalation loop | Cap at 2 escalations per turn (US-020) |
| LLM classifier timeout (3s) | Treat as no-switch, pass original message through |
| Empty message after stripping command | Confirm switch only, don't query model |
| `docker exec` model override fails | Log error, fall back to session/default model |

## Functional Requirements

- FR-1: Detect model-switch intent via two-stage pipeline: fast regex first, LLM classifier for ambiguous cases
- FR-2: Model preferences sticky within session by default; one-shot with "just for this"
- FR-3: Four tiers (economy/standard/high/max) with configurable provider-to-model mappings
- FR-4: Web pre-router intercepts intent in `app/api/agent/chat/route.ts` before `docker exec` call, overriding `-e PROVIDER` and `-e ZEROCLAW_MODEL`
- FR-5: Telegram detects intent in Rust regex before LLM call in `telegram.rs`
- FR-6: `/model` Telegram command for checking/changing active model
- FR-7: `set_model_preference` native ZeroClaw tool (Rust) for programmatic switching
- FR-8: `rerun_current: true` re-processes current message on new model with "thinking with a better model..." indicator
- FR-9: Self-escalation opt-in via settings, bounded by per-turn cap of 2
- FR-10: Every switch produces visible notification prepended to response
- FR-11: API response includes `modelUsed`, `modelSwitched`, `switchReason` metadata
- FR-12: Unavailable providers trigger fallback suggestions or OpenRouter auto-fallback
- FR-13: Rust and TypeScript regex patterns identical for detection parity

## Non-Goals (Out of Scope)

- Cross-session model preference memory (preferences reset each session)
- Team/org-level model restrictions or admin controls
- Usage analytics or cost tracking dashboards
- A/B testing or quality comparison across models
- Automatic model selection based on content analysis (without user opt-in)
- Custom model tier definitions by users
- Streaming partial responses during model switch (response is complete before delivery)
- Model switching for voice-mode conversations (voice always uses session default)

## Technical Considerations

- **Model override mechanism:** Web channel overrides model via `-e PROVIDER=<provider> -e ZEROCLAW_MODEL=<model>` env vars on the `docker exec` command. `api_key` and `temperature` cannot be overridden via env — they're in `config.toml` written during per-project HOME bootstrap.
- **OpenRouter as universal fallback:** All tier mappings use OpenRouter model IDs. If a user has an OpenRouter key in their `config.toml`, any model is accessible.
- **LLM classifier cost:** Uses cheapest available model (~$0.14/1M tokens for DeepSeek economy). Negligible even with frequent calls.
- **Regex compilation:** Both TypeScript and Rust compile regexes once at module load, not per-message. Rust uses `lazy_static!` or `once_cell::Lazy`.
- **Session data size:** `model_preference` adds ~200 bytes to `session_data` JSONB — negligible.
- **Native tool pattern:** `set_model_preference` follows the same trait-based pattern as `shell`, `file_read`, etc. in `src/tools/`. Check `services/zeroclaw/AGENTS.md` for coding guidelines.
- **Concurrent safety:** Multiple `docker exec` calls work in parallel — each uses a separate HOME dir with its own SQLite. No file locking conflicts.
- **Telegram vs Web parity:** Both channels detect the same patterns. Telegram additionally has `/model` command. Web has LLM classifier fallback (Telegram is regex-only for latency).

## Success Metrics

- Model switch detected and applied within 200ms for regex matches (no perceptible delay)
- LLM classifier adds no more than 3 seconds for ambiguous cases
- Users can switch models in one natural language command — no menu navigation
- Self-escalation triggers appropriately on complex tasks (review first 50 escalations)
- Zero false positive switches on normal conversation (validated via test suite)
- Rust and TypeScript regex detection produce identical results on shared test cases
- `/model` command response time under 500ms

## Open Questions

1. Should the LLM classifier be available for Telegram too (at higher latency cost), or is regex-only sufficient?
2. When the AI self-escalates with `rerun_current: true`, should the "thinking with a better model..." indicator be a separate Telegram message that gets edited/deleted when the real response arrives, or stay as a permanent prefix?
3. How should model switching interact with ZeroClaw's existing tool chains — if the AI is mid-tool-use (e.g., `browser_open` → analyze results) and wants to escalate, should it finish the current chain first?
4. Should `/model` support setting a default provider (not just tier)? e.g., `/model default openai`
5. Should web chat have a model selector dropdown in the input area as an alternative to natural language switching?
