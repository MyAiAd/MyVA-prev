# ZeroClaw Swap — Build Instructions

> **For:** An LLM agent (Claude, Cursor, Amp, etc.) executing these stories against the MyVA codebase.
> **Date:** February 2026
> **Branch:** `ralph/zeroclaw-swap`

---

## What You're Building

You are replacing the AI agent backend in a Next.js web application called **MyVA**. The current backend is **PicoClaw** (a Go binary in a Docker container). You are swapping it to **ZeroClaw** (a Rust binary in a Docker container). The web app talks to the agent by running `docker exec` into the container and executing a CLI command — this pattern stays the same, only the binary and config format change.

You are also building **MCP (Model Context Protocol) support** into ZeroClaw's Rust codebase so the app can pass user-configured MCP servers to the agent.

---

## Repository Structure

```
/home/sage/Code/MyVA/              ← The main Next.js app (PRIVATE repo)
├── app/                           ← Next.js app router
│   └── api/agent/chat/route.ts    ← API route that invokes the agent (YOU MODIFY THIS)
├── lib/
│   ├── picoclaw-client.ts         ← Current agent client (YOU REPLACE THIS)
│   └── zeroclaw-client.ts         ← New agent client (YOU CREATE THIS)
├── services/
│   ├── picoclaw/                  ← Git submodule → MyAiAd/picoclaw (YOU REMOVE THIS)
│   ├── zeroclaw/                  ← Git submodule → MyAiAd/zeroclaw (YOU ADD THIS)
│   └── zeroclaw-runtime/          ← Wrapper Dockerfile in MyVA repo (YOU CREATE THIS)
├── docker-compose.yml             ← Service definitions (YOU MODIFY THIS)
├── scripts/deploy.sh              ← Deployment script (YOU MODIFY THIS)
├── docs/                          ← Documentation (YOU MODIFY THIS)
└── .env.local                     ← Secrets (never committed)

/home/sage/Code/MyVA/services/zeroclaw/   ← ZeroClaw Rust source (PUBLIC repo: MyAiAd/zeroclaw)
├── src/
│   ├── config/schema.rs           ← Config struct (YOU MODIFY THIS for MCP)
│   ├── agent/loop_.rs             ← Agent loop (YOU MODIFY THIS for MCP tool routing)
│   ├── tools/                     ← Built-in tools (reference these)
│   └── mcp/                       ← MCP module (YOU CREATE THIS)
├── Cargo.toml
├── Dockerfile                     ← Upstream Dockerfile (reference, don't use directly)
└── AGENTS.md                      ← Coding guidelines for ZeroClaw contributions
```

**Two repos, two languages:**
- MyVA stories (TypeScript/Next.js): US-001 through US-011, US-016 through US-021
- ZeroClaw stories (Rust): US-012 through US-015

When working on Rust stories, commit to `services/zeroclaw/` and then update the submodule pointer in the parent MyVA repo.

---

## Tech Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| Web app | Next.js 14, TypeScript, React | App Router, Server Actions |
| Database | Supabase (PostgreSQL + Auth + Vault) | RLS on all tables, secrets in Vault |
| Agent runtime | ZeroClaw (Rust) | Single binary, `~/.zeroclaw/config.toml` |
| Agent invocation | `docker exec` into running container | NOT an HTTP API — there is no REST endpoint |
| Agent config | TOML (`config.toml`) | NOT JSON like PicoClaw was |
| Container orchestration | Docker Compose | Root `docker-compose.yml` |
| Voice | Whisper (STT) + Kokoro (TTS) | Separate Docker services, NOT affected by this swap |
| Deployment | Hetzner VPS, Nginx, Cloudflare | `scripts/deploy.sh` |

---

## How the Agent Integration Works

This is the most important thing to understand. The web app does NOT call an HTTP API. It runs a shell command inside a Docker container.

### Current flow (PicoClaw — what you're replacing):

```
User sends message in web UI
  → Next.js API route: app/api/agent/chat/route.ts
  → Builds env overrides (PICOCLAW_AGENTS_DEFAULTS_PROVIDER, etc.)
  → Calls PicoClawClient.sendMessage()
  → Executes: docker exec picoclaw-gateway picoclaw agent -m "message" --session "web:user_abc123"
  → PicoClaw processes message, calls LLM, runs tools
  → stdout = assistant response
  → Parsed and returned to frontend
```

### New flow (ZeroClaw — what you're building):

```
User sends message in web UI
  → Next.js API route: app/api/agent/chat/route.ts
  → Builds env overrides (PROVIDER, ZEROCLAW_MODEL, etc.)
  → Calls ZeroClawClient.sendMessage()
  → Bootstraps per-project HOME dir if first message (writes config.toml)
  → Executes: docker exec -e HOME=/state/<key> -e PROVIDER=openrouter -e ZEROCLAW_MODEL=anthropic/claude-sonnet-4 zeroclaw-agent zeroclaw agent -m "message"
  → ZeroClaw processes message, calls LLM, runs tools
  → stdout = assistant response (stderr = logs)
  → Parsed and returned to frontend
```

### Key difference: session isolation

- **PicoClaw** used `--session "web:user_abc123"` flag → session stored in workspace JSON files
- **ZeroClaw** has NO `--session` flag → we set `HOME=/state/<sessionKey>` so each project gets its own `~/.zeroclaw/` directory with independent config, memory (SQLite), and workspace

---

## ZeroClaw Specifics You Need to Know

### Config format (TOML, not JSON)

ZeroClaw uses `~/.zeroclaw/config.toml`. A minimal working config:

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
allowed_commands = ["git", "npm", "cargo", "ls", "cat", "grep", "curl", "node", "python", "find", "echo", "pwd", "wc", "head", "tail"]

[gateway]
require_pairing = false
allow_public_bind = false
```

### Confirmed environment variable overrides

These are the ONLY env vars confirmed from ZeroClaw's official Dockerfile:

| Env var | Overrides | Notes |
|---------|-----------|-------|
| `PROVIDER` | `default_provider` | e.g., `openrouter`, `anthropic`, `ollama` |
| `ZEROCLAW_MODEL` | `default_model` | e.g., `anthropic/claude-sonnet-4-20250514` |
| `ZEROCLAW_WORKSPACE` | workspace path | |
| `ZEROCLAW_GATEWAY_PORT` | gateway port | |
| `OLLAMA_API_KEY` | Ollama-specific API key | |

**There is NO confirmed env var for `api_key` or `default_temperature`.** These must be set in `config.toml`. This is why the per-project HOME bootstrap writes a config file — it's the only way to set per-user API keys.

### CLI commands

```bash
zeroclaw agent -m "Hello"       # One-shot message (what we use)
zeroclaw agent                   # Interactive mode (not used)
zeroclaw status                  # Health check (used for Docker health)
zeroclaw daemon                  # Long-running mode (container CMD)
zeroclaw doctor                  # Diagnostics
zeroclaw channel doctor          # Channel health
zeroclaw onboard --api-key ...   # Setup wizard (not used — we write config directly)
```

### Built-in tools

ZeroClaw ships these tools (no code needed):
- `shell` — execute commands (respects `allowed_commands` allowlist)
- `file_read` — read files (respects `workspace_only`)
- `file_write` — write files (respects `workspace_only`)
- `memory_store`, `memory_recall`, `memory_forget` — SQLite memory
- `browser_open` — Brave search + domain allowlist
- `http_request` — HTTP calls with domain allowlist

### What ZeroClaw does NOT have (that PicoClaw had)

- No `--session` flag (we use HOME dir isolation instead)
- No Skills system (PicoClaw had markdown-based SKILL.md hot-loading)
- No `max_tool_iterations` (ZeroClaw uses `max_actions_hour` and `max_cost_day` rate limits instead)
- No `max_tokens` env var (delegates to provider defaults)
- No MCP support (YOU ARE BUILDING THIS in US-012 through US-015)

---

## The Existing PicoClaw Client (Your Reference)

The file `lib/picoclaw-client.ts` is your primary reference. Your `lib/zeroclaw-client.ts` should match its public interface. Key things to preserve:

```typescript
// These interfaces must stay the same shape
interface MessageResponse { content: string; sessionId: string; timestamp: string; toolsUsed?: string[] }
interface SessionResponse { sessionId: string; userId: string; channel: "web" | "telegram" | "discord"; createdAt: string }

// These methods must exist with the same signatures
getSessionKey(userId: string, projectId?: string): string
createSession(userId: string, projectId?: string): Promise<SessionResponse>
sendMessage(sessionKey: string, message: string, context?: {...}): Promise<MessageResponse>
getSessionHistory(sessionKey: string): Promise<Message[]>
getStatus(): Promise<string>

// This convenience function must exist for Server Actions
sendAgentMessage(params: { userId, projectId?, message, context? }): Promise<MessageResponse>

// This singleton factory must exist
getZeroClawClient(): ZeroClawClient
```

The `sendMessage` implementation changes significantly (HOME dir bootstrapping, different env vars, different output parsing), but everything upstream that calls it should not need to change.

---

## Per-Project HOME Directory Bootstrapping

This is new logic that PicoClaw didn't need. On the FIRST message to any project:

1. Derive session key: `web:project_<projectId>_<userId.slice(0,8)>` or `web:user_<userId.slice(0,8)>`
2. Derive home dir: `/state/<sessionKey>/`
3. Check if `/state/<sessionKey>/.zeroclaw/config.toml` exists
4. If NOT:
   - Create `/state/<sessionKey>/.zeroclaw/`
   - Create `/state/<sessionKey>/.zeroclaw/workspace/`
   - Write `config.toml` with the user's API key, provider, model, temperature, and expanded `allowed_commands`
5. On every `docker exec` call, pass `-e HOME=/state/<sessionKey>` so ZeroClaw reads from this project-specific config

The `/state/` directory is a Docker volume mount (`./services/zeroclaw/state:/state`) and persists across container restarts.

---

## MCP Bridge (Rust — US-012 through US-015)

You are adding MCP client support to ZeroClaw so it can connect to external MCP servers and expose their tools to the LLM. This is Rust code in the `services/zeroclaw/` submodule.

### What MCP is

MCP (Model Context Protocol) is a JSON-RPC protocol for AI agents to discover and call tools from external servers. Two transports:
- **stdio:** Spawn a local process, speak JSON-RPC over stdin/stdout
- **HTTP/SSE:** Connect to a remote URL, send requests via HTTP POST, receive events via SSE

### What you're building

1. **Config schema** (`src/config/schema.rs`): Add `[mcp]` section with `servers` map
2. **Transport layer** (`src/mcp/transport.rs`): stdio and HTTP/SSE implementations
3. **Manager** (`src/mcp/manager.rs`): Lifecycle, initialization, tool discovery
4. **Agent loop integration** (`src/agent/loop_.rs`): Route MCP tool calls alongside built-in tools

### MCP JSON-RPC flow

```
Client (ZeroClaw)                    Server (MCP process)
    ──── initialize ────>
    <──── initialize response ────
    ──── initialized notification ────>
    ──── tools/list ────>
    <──── tools/list response ────
    ... (agent loop runs, LLM decides to call a tool) ...
    ──── tools/call { name, arguments } ────>
    <──── tools/call result ────
```

### How MyVA passes MCP config

The API route builds a JSON string and passes it as `ZEROCLAW_MCP_SERVERS` env var:

```bash
docker exec \
  -e HOME=/state/web:project_abc_12345678 \
  -e PROVIDER=openrouter \
  -e ZEROCLAW_MODEL=anthropic/claude-sonnet-4 \
  -e ZEROCLAW_MCP_SERVERS='{"servers":{"github":{"transport":"stdio","command":"npx","args":["-y","@modelcontextprotocol/server-github"]}}}' \
  zeroclaw-agent \
  zeroclaw agent -m "Create a GitHub issue for the login bug"
```

### ZeroClaw coding guidelines

Read `services/zeroclaw/AGENTS.md` before writing Rust code. Key rules:
- Trait-driven: implement traits and register in factory modules
- Minimal dependencies: avoid adding crates unless justified
- Never log secrets or tokens
- Security surfaces (`src/security/`, `src/tools/`) require extra care
- All PRs need `cargo test`, `cargo clippy -- -D warnings`, `cargo fmt`

---

## Rollback Flag

During the transition, `app/api/agent/chat/route.ts` should support both backends:

```typescript
const backend = process.env.AGENT_BACKEND || 'zeroclaw';

if (backend === 'picoclaw') {
  // Use existing PicoClawClient (unchanged)
} else {
  // Use new ZeroClawClient
}
```

This lets the team flip `AGENT_BACKEND=picoclaw` in production if ZeroClaw has issues, without deploying code.

---

## Story Execution Order

Execute in this exact order. Each story depends on the ones before it.

### Phase 0: Security
1. **US-001** — Rotate secrets, update .gitignore

### Phase 1: Infrastructure swap
2. **US-002** — Remove PicoClaw submodule, add ZeroClaw submodule
3. **US-003** — Create `services/zeroclaw-runtime/Dockerfile`
4. **US-004** — Update `docker-compose.yml` (remove picoclaw-gateway, add zeroclaw-agent)

### Phase 2: TypeScript client + API route
5. **US-005** — Create `lib/zeroclaw-client.ts` skeleton (types, config, factory, errors)
6. **US-006** — Implement session keys + HOME dir bootstrapping + config.toml generation
7. **US-007** — Implement `sendMessage()` with docker exec + output parsing
8. **US-008** — Implement convenience methods (`getStatus`, `getSessionHistory`, `sendAgentMessage`)
9. **US-009** — Switch `app/api/agent/chat/route.ts` to ZeroClaw with `AGENT_BACKEND` rollback flag

### Phase 3: Config + verification
10. **US-010** — Write `docs/ZEROCLAW_CONFIG_MAPPING.md`
11. **US-011** — Verify tool execution in container (shell, file_read, file_write)

### Phase 4: MCP bridge (Rust code in services/zeroclaw/)
12. **US-012** — Add `[mcp]` config schema to ZeroClaw
13. **US-013** — Implement MCP stdio transport + JSON-RPC
14. **US-014** — Implement MCP HTTP/SSE transport
15. **US-015** — Wire MCP tools into agent loop as native tool definitions
16. **US-016** — Wire `ZEROCLAW_MCP_SERVERS` env var in MyVA API route

### Phase 5: Channels + voice verification
17. **US-017** — Configure Telegram in ZeroClaw
18. **US-018** — Verify voice (Whisper/Kokoro) still works (should require zero code changes)

### Phase 6: Deployment + cleanup
19. **US-019** — Update `scripts/deploy.sh` and CI
20. **US-020** — Replace PicoClaw docs with ZeroClaw docs
21. **US-021** — Delete all PicoClaw artifacts (only after stable in production)

---

## Verification Checklist (After All Stories Complete)

```bash
# 1. Container health
docker exec zeroclaw-agent zeroclaw status
# Should show: Provider, Model, Memory: sqlite, Autonomy: Supervised

# 2. Basic chat
docker exec -e HOME=/state/test -e PROVIDER=openrouter zeroclaw-agent zeroclaw agent -m "Hello, what can you do?"
# Should return a coherent response

# 3. Per-project isolation
docker exec -e HOME=/state/project_a zeroclaw-agent zeroclaw agent -m "Remember: I am project A"
docker exec -e HOME=/state/project_b zeroclaw-agent zeroclaw agent -m "What project am I?"
# project_b should NOT know about project_a

# 4. Tool execution
docker exec -e HOME=/state/test zeroclaw-agent zeroclaw agent -m "Create a file called hello.txt with 'hi there'"
docker exec zeroclaw-agent cat /state/test/.zeroclaw/workspace/hello.txt
# Should contain "hi there"

# 5. Web chat end-to-end
# Open the app, go to a project's agent chat, send a message, verify response appears

# 6. Rollback
# Set AGENT_BACKEND=picoclaw in .env, restart, verify PicoClaw still works

# 7. No secrets in tracked files
grep -r "sk-or-\|sk-ant-" --include='*.json' --include='*.toml' .
# Should return nothing
```

---

## Common Pitfalls

1. **Don't use `ZEROCLAW_API_KEY` as an env var** — it doesn't exist. Write `api_key` to `config.toml` instead.
2. **Don't forget `-e HOME=...`** on every docker exec — without it, all projects share one session.
3. **ZeroClaw logs to stderr, response to stdout** — your output parser must separate them. Log lines look like `2026-02-15T11:49:50.211711Z INFO zeroclaw::agent::loop_: Memory initialized backend="sqlite"`.
4. **ZeroClaw's `forbidden_paths` includes `/root`** — since we set `HOME=/state/<key>`, this won't conflict, but if you leave HOME as `/root`, file operations will be blocked.
5. **The Rust MCP stories (US-012–015) are in a different repo** — commit to `services/zeroclaw/`, push to `MyAiAd/zeroclaw`, then `cd /home/sage/Code/MyVA && git add services/zeroclaw && git commit -m "Update zeroclaw submodule"`.
6. **`allowed_commands` defaults are restrictive** — ZeroClaw defaults to `git, npm, cargo, ls, cat, grep`. MyVA needs more (`curl, node, python, find, echo, pwd, wc, head, tail`). Set this in every per-project config.toml.
7. **The TOML generator must produce valid TOML** — use a library or carefully escape strings. A malformed config.toml will make ZeroClaw exit with an error on every message.
