# Build Instructions: Mid-Chat Model Switching

> **Purpose:** These instructions tell an autonomous LLM agent how to implement the model-switching feature using the Ralph methodology. If you are an LLM reading this, follow these instructions exactly.

---

## What is Ralph?

Ralph is a methodology for autonomous code implementation. You receive a `prd.json` file containing an ordered list of user stories. You execute them **one at a time, in strict priority order**. Each story is a small, self-contained unit of work.

### Core Rules

1. **Execute stories in priority order.** Never skip ahead. Never work on US-005 before US-004 is done.
2. **One story at a time.** Complete and verify one story before starting the next.
3. **Verify before marking done.** Every story has acceptance criteria. Check ALL of them.
4. **Track progress.** Maintain a `progress.txt` file documenting what you've done.
5. **If a story fails verification, fix it before moving on.** Do not accumulate broken stories.

### Progress Tracking

Create and maintain `progress.txt` at the project root:

```
# Model Switching Progress
Started: [date]

## US-001: Create model tier mapping configuration file
Status: ✅ DONE
Files: lib/model-tiers.ts
Notes: Created with all 4 tiers and provider mappings

## US-002: Add auto_escalation setting to MyVASettings
Status: ✅ DONE
Files: lib/myva-onboarding.ts, types/myva.ts
Notes: Added auto_escalation: false default

## US-003: ...
Status: 🔄 IN PROGRESS
```

---

## Project Architecture — What You Need to Know

### Two Codebases, Two Languages

This project spans **two repositories** in **two languages**:

| Codebase | Language | Location | Build Tool | Verification |
|----------|----------|----------|------------|-------------|
| **MyVA** (web app) | TypeScript / Next.js | Project root | `npm` / `next` | `npx tsc --noEmit` (typecheck) |
| **ZeroClaw** (agent runtime) | Rust | `services/zeroclaw/` | `cargo` | `cargo check`, `cargo test`, `cargo clippy -- -D warnings` |

**Stories US-001 through US-011, US-021, US-023–US-027** are TypeScript in the MyVA repo.
**Stories US-012 through US-020, US-022, US-028** are Rust in the ZeroClaw submodule.

### How the Web App Talks to ZeroClaw

The MyVA Next.js app does **NOT** call an HTTP API. It runs a shell command inside a Docker container:

```
User sends message → Next.js API route (app/api/agent/chat/route.ts)
  → docker exec -e HOME=/state/<sessionKey> -e PROVIDER=openrouter -e ZEROCLAW_MODEL=anthropic/claude-sonnet-4.5 zeroclaw-agent zeroclaw agent -m "message"
  → ZeroClaw processes message, calls LLM, runs tools
  → stdout = response
  → Parsed and returned to frontend
```

**Model switching for web** works by overriding the `-e PROVIDER` and `-e ZEROCLAW_MODEL` environment variables on the `docker exec` command.

### How Telegram Works

ZeroClaw runs a Telegram channel natively via `zeroclaw daemon` mode. The Telegram channel code is at `services/zeroclaw/src/channels/telegram.rs`. It processes messages directly — no Next.js involved.

**Model switching for Telegram** works by modifying the agent config in Rust before the LLM call, and persisting preferences in SQLite memory.

### ZeroClaw Config

ZeroClaw uses TOML (`~/.zeroclaw/config.toml`), not JSON:

```toml
api_key = "sk-or-v1-..."
default_provider = "openrouter"
default_model = "anthropic/claude-sonnet-4-20250514"
default_temperature = 0.7

[memory]
backend = "sqlite"
auto_save = true

[autonomy]
level = "supervised"
workspace_only = true
allowed_commands = ["git", "npm", "cargo", "ls", "cat", "grep", "curl", "node", "python"]
```

**Env var overrides** (confirmed from Dockerfile):
- `PROVIDER` → overrides `default_provider`
- `ZEROCLAW_MODEL` → overrides `default_model`
- `ZEROCLAW_WORKSPACE` → overrides workspace path
- `ZEROCLAW_GATEWAY_PORT` → overrides gateway port

**No env var for `api_key` or `default_temperature`** — these MUST be in config.toml.

### ZeroClaw Built-in Tools

ZeroClaw ships: `shell`, `file_read`, `file_write`, `memory_store`, `memory_recall`, `memory_forget`, `browser_open`, `http_request`.

You are adding `set_model_preference` as a new native tool following the same trait pattern in `src/tools/`.

### ZeroClaw Has MCP Support

ZeroClaw already has MCP (Model Context Protocol) support built:
- `src/mcp/` module with `manager.rs`, `transport.rs`, `types.rs`
- Supports stdio and HTTP/SSE transports
- MCP tools appear alongside built-in tools
- Configured via `[mcp].servers` in config.toml or `ZEROCLAW_MCP_SERVERS` env var

The `set_model_preference` tool is a **native tool** (not MCP). It lives in `src/tools/`, not `src/mcp/`.

### ZeroClaw Rust Coding Guidelines

Before writing any Rust code, read `services/zeroclaw/AGENTS.md`. Key rules:
- **Trait-driven:** implement traits and register in factory modules
- **Minimal dependencies:** avoid adding crates unless justified
- **Never log secrets or tokens**
- **All code must pass:** `cargo test`, `cargo clippy -- -D warnings`, `cargo fmt`

---

## Story Execution Guide

### Phase 1: Foundation (TypeScript) — US-001 through US-004

These create the data layer. No UI, no integration — just types, config, and helpers.

**US-001** creates `lib/model-tiers.ts` — the central mapping of tiers to models. Every other story references this.

**US-002** adds a boolean setting. Tiny change in two files.

**US-003** extends an existing JSONB interface and creates helper functions. No DB migration needed.

**US-004** creates the precedence resolver. Depends on US-001 and US-003.

**Verify after Phase 1:** `npx tsc --noEmit` passes. All new files importable.

---

### Phase 2: Web Pre-Router (TypeScript) — US-005 through US-011

These build the detection → classification → routing pipeline for the web channel.

**US-005** is the regex fast-path. Compile regexes once, test against messages.

**US-006** is the LLM slow-path. Only called when regex misses. Use the cheapest model. 3-second timeout.

**US-007** strips switch commands from messages.

**US-008** orchestrates 005+006+007+004 into one `routeMessage()` call.

**US-009** is the critical integration: wiring `routeMessage()` into the existing `app/api/agent/chat/route.ts`. **Read the existing file carefully before modifying.** The model override happens via `-e PROVIDER` and `-e ZEROCLAW_MODEL` on the `docker exec` command.

**US-010** and **US-011** are response formatting.

**Verify after Phase 2:** Typecheck passes. The chat route calls `routeMessage()` before `docker exec`. Saying "use Claude" in web chat triggers a model switch.

---

### Phase 3: Telegram Pre-Router (Rust) — US-012 through US-016

> **⚠️ LANGUAGE SWITCH TO RUST.** All verification is `cargo check` + `cargo test` + `cargo clippy`. NOT `npx tsc`.

**US-012** mirrors US-001 in Rust. Same data, different language.

**US-013** mirrors US-005 in Rust. Same regex patterns. The `regex` crate compiles patterns — use `lazy_static!` or `once_cell::Lazy`.

**US-014** uses ZeroClaw's existing memory system to store preferences in SQLite.

**US-015** wires the router into `src/channels/telegram.rs`.

**US-016** adds the `/model` slash command.

**Verify after Phase 3:** `cargo test` passes in `services/zeroclaw/`. Telegram messages like "use Claude" trigger switches. `/model` responds with current model.

---

### Phase 4: Native Tool (Rust) — US-017 through US-020

These add `set_model_preference` as a native tool the AI can invoke.

**US-017** defines and registers the tool. Follow the existing trait pattern in `src/tools/`.

**US-018** implements the execution handler.

**US-019** is the most complex story: re-running the current message on a new model. The flow is:
1. AI calls `set_model_preference(tier: "high", rerun_current: true)`
2. Tool saves preference, updates config
3. Sends "Thinking with a better model..." indicator
4. Clears current tool-use turn from history
5. Re-invokes agent loop with original message

**US-020** adds a safety cap: max 2 switches per turn.

**Verify after Phase 4:** The AI can invoke `set_model_preference` during conversation. Re-run works. Escalation capped at 2.

---

### Phase 5: Self-Realization (Mixed) — US-021 through US-022

**US-021** (TypeScript) appends self-escalation instructions to the system prompt when `auto_escalation` is enabled.

**US-022** (Rust) makes the tool handler cost-aware.

---

### Phase 6: Polish & UI (TypeScript) — US-023 through US-028

**US-023** handles unavailable providers gracefully.

**US-024** adds the settings toggle. **This has a browser verification step.**

**US-025** adds model badges to chat. **Browser verification required.**

**US-026** handles ambiguous defaults.

**US-027** and **US-028** are test suites (TypeScript and Rust respectively). Both use the **same 10 test cases** for parity:

1. "Use Claude to explain X" → switch to anthropic standard, cleaned: "explain X"
2. "Think harder about this" → switch to high tier
3. "Switch to GPT for the rest" → openai, sticky
4. "Just use Gemini for this one" → google, one_shot
5. "What's the weather?" → no switch
6. "Your absolute best" → max tier
7. "Switch to Claude" → switchOnly (no question)
8. "Use a cheaper model" → economy
9. "Faster please" → economy
10. "Switch to DeepSeek" → deepseek

---

## File Map

### Files to CREATE (TypeScript)

| File | Story | Purpose |
|------|-------|---------|
| `lib/model-tiers.ts` | US-001 | Tier→model mapping config |
| `lib/session-model.ts` | US-003, US-004 | Session preference helpers + precedence |
| `lib/model-router.ts` | US-005–US-008 | Pre-router: regex, LLM classify, clean, orchestrate |
| `__tests__/model-router.test.ts` | US-027 | Integration tests |

### Files to MODIFY (TypeScript)

| File | Story | Change |
|------|-------|--------|
| `lib/myva-onboarding.ts` | US-002 | Add `auto_escalation: false` default |
| MyVA settings types file | US-002 | Add `auto_escalation` to interface |
| `app/api/agent/chat/route.ts` | US-009 | Wire routeMessage() before docker exec |
| Chat message response type | US-011 | Add modelUsed, modelSwitched fields |
| System prompt builder | US-021 | Append self-escalation instructions |
| Settings page component | US-024 | Add auto-escalation toggle |
| Chat message bubble component | US-025 | Add model badge |

### Files to CREATE (Rust — in `services/zeroclaw/src/`)

| File | Story | Purpose |
|------|-------|---------|
| `model_tiers.rs` | US-012 | Tier→model mapping (Rust equivalent) |
| `model_router.rs` | US-013 | Regex detection (Rust equivalent) |
| `tools/model_preference.rs` | US-017–US-019 | Native set_model_preference tool |

### Files to MODIFY (Rust — in `services/zeroclaw/src/`)

| File | Story | Change |
|------|-------|--------|
| `channels/telegram.rs` | US-015, US-016 | Wire model router + /model command |
| `tools/mod.rs` | US-017 | Register new tool |
| Memory module | US-014 | Model preference storage helpers |

---

## Common Pitfalls

1. **Don't use HTTP calls to ZeroClaw.** It doesn't have an HTTP API. Use `docker exec`.
2. **Model override is via env vars on docker exec**, not config file changes: `-e PROVIDER=anthropic -e ZEROCLAW_MODEL=anthropic/claude-opus-4.5`
3. **api_key has NO env var override.** It must be in config.toml. Don't try to pass it via docker exec -e.
4. **Rust stories commit to the zeroclaw submodule repo** (`MyAiAd/zeroclaw`), then the submodule pointer in MyVA is updated.
5. **Regex patterns must be identical** between TypeScript (US-005) and Rust (US-013). Copy-paste the patterns, don't rewrite.
6. **The LLM classifier (US-006) is web-only.** Telegram uses regex-only for latency reasons.
7. **The `set_model_preference` tool is a native ZeroClaw tool**, not an MCP tool. It goes in `src/tools/`, not `src/mcp/`.
8. **Read `services/zeroclaw/AGENTS.md`** before writing any Rust. It has coding guidelines.
9. **Browser verification** is required for US-024 and US-025. Use the dev-browser skill.
10. **Test parity matters.** US-027 (TS) and US-028 (Rust) must use the same 10 test inputs and expect the same outputs.
