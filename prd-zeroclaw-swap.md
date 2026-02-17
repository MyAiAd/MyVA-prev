# PRD: Swap PicoClaw to ZeroClaw

## Introduction

Replace MyVA's PicoClaw agent backend (Go submodule, `docker exec` integration, `services/picoclaw`) with ZeroClaw (Rust) while preserving all existing agent capabilities: web chat, voice I/O, Telegram channel, tool execution, and per-project isolation. The migration includes building MCP server support into ZeroClaw so MyVA's user-configured MCP servers continue working, rotating leaked secrets from the PicoClaw config, and providing a runtime rollback flag until the swap is verified stable.

**Why swap:** ZeroClaw is a Rust-based, trait-driven agent runtime with stronger security defaults (workspace scoping, allowlists, Landlock sandboxing), built-in SQLite memory with hybrid vector+keyword retrieval, 23+ provider support, and an active upstream community (~4.8k stars). PicoClaw (Go) is lighter but lacks MCP support entirely and has a less mature security model. ZeroClaw's `agent -m` CLI mode is a near drop-in replacement for PicoClaw's, making the swap low-risk at the invocation layer.

**Key architectural constraint:** ZeroClaw, like PicoClaw, does not expose an HTTP API for programmatic chat. The proven `docker exec ... agent -m "message"` pattern is preserved. The main differences are: config format (TOML vs JSON), session isolation mechanism (per-project HOME dirs vs `--session` flag), and binary name/paths (`~/.zeroclaw/` vs `~/.picoclaw/`).

## Goals

- Replace PicoClaw submodule and Docker service with ZeroClaw equivalents
- Implement `lib/zeroclaw-client.ts` as a drop-in replacement for `lib/picoclaw-client.ts`
- Achieve per-project session isolation using per-project ZeroClaw HOME directories (no ZeroClaw code changes needed)
- Build MCP server support (stdio + HTTP transports) into ZeroClaw's Rust codebase so MyVA's existing MCP settings work end-to-end
- Rotate all secrets leaked in `services/picoclaw/config/config.json` and prevent future leaks
- Maintain all day-one features: web chat, voice input/output (Whisper+Kokoro), Telegram channel, tool execution (shell, file_read, file_write)
- Provide a runtime rollback flag (`AGENT_BACKEND=zeroclaw|picoclaw`) until stable

## User Stories

---

### Phase 0: Security Fix

#### US-001: Rotate leaked secrets and add guardrails
**Description:** As a developer, I need to remove real API keys/tokens from tracked config files and rotate any that were committed, so that secrets are not exposed in the repository.

**Acceptance Criteria:**
- [ ] `services/picoclaw/config/config.json` replaced with `config.example.json` containing placeholder values
- [ ] Any real tokens found in git history documented for rotation: OpenRouter API key, Telegram bot token, Brave Search key
- [ ] All identified tokens rotated in their respective provider dashboards
- [ ] `.gitignore` updated to exclude `services/picoclaw/config/config.json` and `services/zeroclaw/config/config.toml`
- [ ] A pre-commit hook or CI check added that rejects commits containing known secret patterns (e.g., `sk-or-`, `sk-ant-`, bot tokens matching `[0-9]+:[A-Za-z0-9_-]+`)
- [ ] Secrets moved to `.env.local` (local dev) and deployment secret store (production)
- [ ] Typecheck passes

---

### Phase 1: Submodule and Docker Service Swap

#### US-002: Replace PicoClaw submodule with ZeroClaw
**Description:** As a developer, I need the `services/picoclaw` git submodule removed and replaced with `services/zeroclaw` pointing to the ZeroClaw fork, so the codebase references the correct agent runtime.

**Acceptance Criteria:**
- [ ] `git submodule deinit services/picoclaw` and entry removed from `.gitmodules`
- [ ] `git submodule add https://github.com/MyAiAd/zeroclaw.git services/zeroclaw` added
- [ ] `.gitmodules` updated with the new entry
- [ ] `git submodule update --init --recursive` succeeds cleanly
- [ ] Old `services/picoclaw` directory fully removed from the working tree
- [ ] Typecheck passes

#### US-003: ZeroClaw runtime Dockerfile in MyVA
**Description:** As a developer, I need a wrapper Dockerfile in the MyVA repo (not the submodule) that builds ZeroClaw from source and provides a long-running container suitable for `docker exec`.

**Acceptance Criteria:**
- [ ] `services/zeroclaw-runtime/Dockerfile` created in MyVA repo
- [ ] Multi-stage Rust build: builder stage compiles `cargo build --release` from `services/zeroclaw`, runner stage copies the binary into a minimal image (e.g., `debian:bookworm-slim` or `ubuntu:24.04`)
- [ ] Runtime image installs only required runtime deps (ca-certificates, libssl if needed)
- [ ] Default CMD runs `zeroclaw daemon` (provides health endpoint + keeps container alive)
- [ ] Binary is at `/usr/local/bin/zeroclaw` in the final image
- [ ] A default `config.toml` with example/placeholder values is copied to `/root/.zeroclaw/config.toml`
- [ ] `docker build -f services/zeroclaw-runtime/Dockerfile .` succeeds
- [ ] Final image size is under 50MB
- [ ] Typecheck passes

#### US-004: Replace picoclaw-gateway with zeroclaw-agent in docker-compose.yml
**Description:** As a developer, I need the root `docker-compose.yml` updated to replace the `picoclaw-gateway` service with a `zeroclaw-agent` service so the container is available for `docker exec` invocations.

**Acceptance Criteria:**
- [ ] `picoclaw-gateway` service block removed from `docker-compose.yml`
- [ ] New `zeroclaw-agent` service added with:
  - `build.context: .` and `build.dockerfile: services/zeroclaw-runtime/Dockerfile`
  - `container_name: zeroclaw-agent`
  - `restart: unless-stopped`
  - Volume mount: `./services/zeroclaw/state:/state` (persistent per-project state)
  - Volume mount: `./services/zeroclaw-runtime/config.toml:/root/.zeroclaw/config.toml:ro` (base config)
  - Environment variables from `.env` for secrets (API keys, tokens)
  - Resource limits: `cpus: '1.0'`, `mem_limit: 512m`
- [ ] Health check: `test: ["CMD", "zeroclaw", "status"]`, interval 30s, timeout 10s, retries 3
- [ ] `docker compose up zeroclaw-agent` starts successfully
- [ ] `docker exec zeroclaw-agent zeroclaw status` returns clean output showing provider, memory, and channel status
- [ ] Typecheck passes

---

### Phase 2: ZeroClaw Client and API Route

#### US-005: Implement lib/zeroclaw-client.ts
**Description:** As a developer, I need a TypeScript client that wraps `docker exec` invocations to the ZeroClaw container, providing the same interface as the existing PicoClaw client but adapted for ZeroClaw's config format and session model.

**Acceptance Criteria:**
- [ ] New file `lib/zeroclaw-client.ts` created
- [ ] `ZeroClawClient` class with constructor accepting `ZeroClawConfig` (composeDir, containerName, timeoutMs, mode)
- [ ] `getSessionKey(userId, projectId?)` returns deterministic session key matching PicoClaw's format: `web:project_<projectId>_<userPrefix>` or `web:user_<userPrefix>`
- [ ] `getProjectHomeDir(sessionKey)` returns `/state/<sessionKey>/` — the per-project ZeroClaw HOME directory
- [ ] `sendMessage(sessionKey, message, envOverrides?)` executes: `docker exec -e HOME=<projectHome> -e PROVIDER=... -e ZEROCLAW_MODEL=... zeroclaw-agent zeroclaw agent -m <escapedMessage>` and returns parsed stdout
- [ ] `getStatus()` executes `docker exec zeroclaw-agent zeroclaw status` and returns the output
- [ ] `getSessionHistory(sessionKey)` reads the ZeroClaw memory/session state from the per-project home dir (implementation may differ from PicoClaw's JSON files — inspect ZeroClaw's SQLite memory backend)
- [ ] Shell escaping uses `$'...'` syntax matching the existing PicoClaw approach
- [ ] Output parsing strips ZeroClaw's log lines (INFO/WARN/DEBUG lines from stderr) and returns clean assistant content
- [ ] `ZeroClawError` error class with error codes: `TIMEOUT`, `EXEC_FAILED`, `CONFIG_MISSING`
- [ ] `getZeroClawClient()` singleton factory reading from env vars: `ZEROCLAW_COMPOSE_DIR`, `ZEROCLAW_CONTAINER_NAME` (default: `zeroclaw-agent`), `ZEROCLAW_TIMEOUT_MS` (default: `120000`), `ZEROCLAW_MODE` (default: `exec`)
- [ ] `sendAgentMessage()` convenience function matching PicoClaw's signature for use in Server Actions
- [ ] Typecheck passes

#### US-006: Per-project isolation via HOME directory bootstrapping
**Description:** As a developer, I need each MyVA project to get its own ZeroClaw HOME directory so that session history, memory, and workspace are isolated between projects without patching ZeroClaw's source code.

**Acceptance Criteria:**
- [ ] On first message to a project, `sendMessage()` checks if `/state/<sessionKey>/.zeroclaw/config.toml` exists
- [ ] If not, creates the directory structure: `/state/<sessionKey>/.zeroclaw/` and `/state/<sessionKey>/.zeroclaw/workspace/`
- [ ] Copies or generates a minimal `config.toml` in that home dir with: `api_key` set to the user's provider key, `default_provider` and `default_model` matching the user's settings, `default_temperature` from user settings, `[memory]` backend set to `sqlite` with `auto_save = true`, `[autonomy]` level `supervised`, `workspace_only = true`, `allowed_commands` expanded for MyVA use (add `curl`, `node`, `python`, `find`, `echo`, `pwd`, `wc`, `head`, `tail` beyond ZeroClaw's defaults)
- [ ] Subsequent agent invocations for the same project reuse the existing home dir (no re-bootstrap)
- [ ] Two different project IDs for the same user produce separate home dirs with independent memory and history
- [ ] The `/state/` volume persists across container restarts
- [ ] Typecheck passes

#### US-007: Switch API route to ZeroClaw with rollback flag
**Description:** As a developer, I need `app/api/agent/chat/route.ts` updated to use `ZeroClawClient` by default, with a runtime flag to fall back to PicoClaw during the transition period.

**Acceptance Criteria:**
- [ ] New env var `AGENT_BACKEND` accepts `zeroclaw` (default) or `picoclaw`
- [ ] When `AGENT_BACKEND=zeroclaw`: route imports and uses `getZeroClawClient()` and `sendAgentMessage()` from `lib/zeroclaw-client.ts`
- [ ] When `AGENT_BACKEND=picoclaw`: route imports and uses the existing `getPicoClawClient()` from `lib/picoclaw-client.ts` (unchanged)
- [ ] Environment variable mapping for ZeroClaw per-request overrides:
  - `PROVIDER` ← selected provider name (openrouter, anthropic, openai, ollama, etc.) — confirmed from ZeroClaw Dockerfile
  - `ZEROCLAW_MODEL` ← model identifier — confirmed from ZeroClaw Dockerfile
  - `api_key` injected via per-project `config.toml` (no confirmed env var for this; bootstrap writes it into the project HOME's config.toml)
  - `default_temperature` injected via per-project `config.toml`
- [ ] Provider key lookup from Supabase Vault unchanged
- [ ] Project context (name, description, PRD excerpt) prepended to message unchanged
- [ ] Response shape (`MessageResponse`) identical for both backends
- [ ] Typecheck passes

---

### Phase 3: Config Mapping and Tool Verification

#### US-008: Map MyVA onboarding settings to ZeroClaw config
**Description:** As a developer, I need the MyVA settings page provider/model configuration to correctly map to ZeroClaw's config schema so that user-selected providers and models work.

**Acceptance Criteria:**
- [ ] Document the mapping from PicoClaw env vars to ZeroClaw equivalents:
  - `PICOCLAW_AGENTS_DEFAULTS_PROVIDER` → `PROVIDER` env var (confirmed) or `default_provider` in config.toml
  - `PICOCLAW_AGENTS_DEFAULTS_MODEL` → `ZEROCLAW_MODEL` env var (confirmed) or `default_model` in config.toml
  - `PICOCLAW_AGENTS_DEFAULTS_MAX_TOKENS` → no direct ZeroClaw equivalent; document gap (ZeroClaw delegates to provider defaults)
  - `PICOCLAW_AGENTS_DEFAULTS_TEMPERATURE` → `default_temperature` in config.toml (no confirmed env var; inject via config file)
  - `PICOCLAW_AGENTS_DEFAULTS_MAX_TOOL_ITERATIONS` → no equivalent; ZeroClaw uses `autonomy.max_actions_hour` (default 20) and `autonomy.max_cost_day` (default $5.00) — document this behavioral change
  - `PICOCLAW_AGENTS_DEFAULTS_RESTRICT_TO_WORKSPACE` → `autonomy.workspace_only` in config.toml (default: true)
- [ ] Verify each mapped env var actually works by running `docker exec -e VAR=val zeroclaw-agent zeroclaw agent -m "test"` and confirming the override takes effect
- [ ] If ZeroClaw doesn't support a specific env override, document the gap and use config.toml injection as fallback
- [ ] Quick-start defaults produce a working agent call (OpenRouter + claude-sonnet-4)
- [ ] Typecheck passes

#### US-009: Verify built-in tool execution (shell, file ops)
**Description:** As a developer, I need to confirm ZeroClaw's built-in tools (shell, file_read, file_write) work correctly within the container and respect workspace policy.

**Acceptance Criteria:**
- [ ] `zeroclaw agent -m "List the files in your workspace"` executes the `shell` tool and returns a directory listing
- [ ] `zeroclaw agent -m "Create a file called test.txt with the content 'hello world'"` uses `file_write` and the file appears in the workspace
- [ ] `zeroclaw agent -m "Read the contents of test.txt"` uses `file_read` and returns the content
- [ ] Attempting to read a file outside the workspace (e.g., `/etc/passwd`) is blocked by workspace policy
- [ ] Tool execution respects `autonomy.allowed_commands` allowlist
- [ ] All tests run inside the Docker container via `docker exec`
- [ ] Typecheck passes

---

### Phase 4: MCP Bridge in ZeroClaw

#### US-010: MCP config schema in ZeroClaw
**Description:** As a developer, I need ZeroClaw's config schema extended with an `[mcp]` section that defines MCP server connections, so MyVA can pass user-configured MCP servers to the agent.

**Acceptance Criteria:**
- [ ] New `[mcp]` section added to ZeroClaw's `Config` struct in `src/config/schema.rs`
- [ ] Schema supports a `servers` map where each entry has:
  - `transport`: `"stdio"` or `"http"` (enum)
  - `command` + `args` (for stdio transport — the process to spawn)
  - `url` (for HTTP transport — the SSE/HTTP endpoint)
  - `env`: optional key-value map of environment variables to set for the spawned process
  - `enabled`: boolean (default true)
- [ ] `Config::load_or_init()` handles the new section gracefully (missing = empty servers map)
- [ ] Environment variable override: `ZEROCLAW_MCP_SERVERS` accepts a JSON string that overrides the config file's `[mcp]` section (for per-request injection from MyVA)
- [ ] `cargo test` passes with the new config fields
- [ ] `cargo clippy` passes with zero warnings

#### US-011: MCP stdio transport manager
**Description:** As a developer, I need ZeroClaw to spawn MCP server processes (stdio transport), perform the JSON-RPC initialization handshake, discover available tools, and call tools on demand.

**Acceptance Criteria:**
- [ ] New module `src/mcp/` with `mod.rs`, `manager.rs`, `transport.rs`, `types.rs`
- [ ] `McpManager` struct that reads `[mcp].servers` from config and manages server lifecycle
- [ ] For `stdio` servers: spawns the process with configured `command`, `args`, and `env`
- [ ] Implements MCP JSON-RPC over stdin/stdout:
  - Sends `initialize` request with client capabilities
  - Receives `initialize` response with server capabilities
  - Sends `initialized` notification
  - Sends `tools/list` request and caches the returned tool definitions
  - Sends `tools/call` requests with tool name and arguments, returns the result
- [ ] Server process is kept alive for the duration of the agent session (not respawned per call)
- [ ] Timeout: each JSON-RPC call has a configurable timeout (default 30s)
- [ ] Output size cap: tool call results truncated to 100KB to prevent context window overflow
- [ ] Graceful shutdown: server processes killed on agent exit
- [ ] `cargo test` passes (unit tests with mock stdio process)
- [ ] `cargo clippy` passes with zero warnings

#### US-012: MCP HTTP/SSE transport support
**Description:** As a developer, I need ZeroClaw to connect to MCP servers over HTTP/SSE transport so that remote MCP servers (not local processes) can be used.

**Acceptance Criteria:**
- [ ] `transport.rs` extended with HTTP/SSE transport implementation
- [ ] For `http` servers: connects to the configured `url` via SSE for server-to-client messages
- [ ] Sends JSON-RPC requests via HTTP POST to the server's message endpoint
- [ ] Same initialization handshake as stdio: `initialize` → `initialized` → `tools/list`
- [ ] `tools/call` works over the HTTP transport
- [ ] Connection retry with exponential backoff (3 attempts, 1s/2s/4s)
- [ ] Timeout per request: 30s (configurable)
- [ ] `cargo test` passes
- [ ] `cargo clippy` passes with zero warnings

#### US-013: Expose MCP tools to the LLM as native tool definitions
**Description:** As a developer, I need MCP-discovered tools to appear alongside ZeroClaw's built-in tools (shell, file_read, etc.) in the tool definitions sent to the LLM, so the agent can call MCP tools naturally.

**Acceptance Criteria:**
- [ ] On agent startup, `McpManager` initializes all configured MCP servers and collects their tool lists
- [ ] Each MCP tool is converted to ZeroClaw's internal `ToolDefinition` format (name, description, input JSON schema)
- [ ] MCP tool names are prefixed with the server name to avoid collisions (e.g., `github_create_issue` for a tool `create_issue` from server `github`)
- [ ] When the LLM calls an MCP tool, the agent loop routes it to `McpManager::call_tool()` instead of the built-in tool executor
- [ ] MCP tool results are returned to the LLM in the same format as built-in tool results
- [ ] Security: MCP tools that match forbidden patterns (e.g., tools requesting filesystem access outside workspace) are filtered out
- [ ] If an MCP server fails to initialize, it logs a warning and the remaining tools still work
- [ ] `cargo test` passes
- [ ] `cargo clippy` passes with zero warnings

#### US-014: Wire MCP servers from MyVA to ZeroClaw
**Description:** As a developer, I need the MyVA API route to pass user-configured MCP servers to ZeroClaw via the `ZEROCLAW_MCP_SERVERS` environment variable on each `docker exec` call.

**Acceptance Criteria:**
- [ ] `app/api/agent/chat/route.ts` reads the user's MCP server configuration from their MyVA settings (same source as existing PicoClaw MCP config)
- [ ] Builds a JSON string matching ZeroClaw's `[mcp].servers` schema
- [ ] Passes it as `ZEROCLAW_MCP_SERVERS=<json>` in the `docker exec` environment
- [ ] End-to-end test: configure one MCP server in MyVA settings → send a chat message that would trigger a tool from that server → verify the tool call succeeds and result appears in the agent's response
- [ ] If no MCP servers configured, the env var is omitted (ZeroClaw runs with built-in tools only)
- [ ] Typecheck passes

---

### Phase 5: Channel and Voice Integration

#### US-015: Telegram channel configuration for ZeroClaw
**Description:** As a developer, I need ZeroClaw's Telegram channel configured so that users who previously connected Telegram via PicoClaw can continue chatting with the agent from Telegram.

**Acceptance Criteria:**
- [ ] ZeroClaw's `config.toml` includes `[channels_config.telegram]` section with:
  - `token` read from env var (not hardcoded)
  - `allowed_users` populated from the user's connection in `user_connections` table
- [ ] `zeroclaw channel doctor` reports Telegram as healthy
- [ ] A message sent from an allowed Telegram user reaches the agent and gets a response
- [ ] Unauthorized Telegram users receive a rejection message
- [ ] Gateway mode (`zeroclaw daemon`) handles Telegram webhooks concurrently with `docker exec` agent calls
- [ ] Typecheck passes

#### US-016: Verify voice input/output integration unchanged
**Description:** As a developer, I need to confirm that the Whisper (STT) and Kokoro (TTS) integration in the agent chat UI works identically after the backend swap, since voice I/O is handled by the Next.js frontend and is agent-backend-agnostic.

**Acceptance Criteria:**
- [ ] Mic button in agent chat → audio sent to Whisper → transcribed text sent to ZeroClaw via API route → response displayed
- [ ] TTS toggle → agent response text sent to Kokoro → audio played back
- [ ] Voice Mode (continuous VAD) → mic auto-activates after TTS finishes → cycle continues
- [ ] No changes needed to Whisper/Kokoro integration code (confirm by diff — zero changes to voice-related files)
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

---

### Phase 6: Deployment, Health, and Cleanup

#### US-017: Update deployment scripts and health checks
**Description:** As a developer, I need deployment scripts and CI updated to reference ZeroClaw instead of PicoClaw, with working health checks.

**Acceptance Criteria:**
- [ ] `scripts/deploy.sh` updated: health check uses `docker exec zeroclaw-agent zeroclaw status` instead of `curl http://localhost:8080/health`
- [ ] GitHub Actions workflow updated to build the ZeroClaw Docker image
- [ ] Deployment smoke test: after deploy, `zeroclaw status` returns clean output and `zeroclaw doctor` shows no errors
- [ ] No references to `picoclaw` remain in deployment scripts
- [ ] Typecheck passes

#### US-018: Update documentation
**Description:** As a developer, I need all PicoClaw documentation replaced with ZeroClaw equivalents so future developers understand the current architecture.

**Acceptance Criteria:**
- [ ] `docs/PICOCLAW_INTEGRATION.md` replaced with `docs/ZEROCLAW_INTEGRATION.md`
- [ ] New doc covers: architecture (docker exec pattern), config mapping, per-project isolation via HOME dirs, MCP server wiring, environment variables, Telegram setup
- [ ] README updated to reference ZeroClaw instead of PicoClaw
- [ ] `PICOCLAW_INTEGRATION_UPDATED.md` archived or removed
- [ ] All code comments referencing PicoClaw updated to ZeroClaw
- [ ] Typecheck passes

#### US-019: Remove PicoClaw and finalize
**Description:** As a developer, once ZeroClaw is verified stable in production (rollback flag no longer needed), I need all PicoClaw artifacts removed from the codebase.

**Acceptance Criteria:**
- [ ] `AGENT_BACKEND` flag confirmed unnecessary (ZeroClaw running stable for at least 1 week in production)
- [ ] `lib/picoclaw-client.ts` deleted
- [ ] All `PICOCLAW_*` environment variables removed from `.env.example`, `.env.local`, deployment configs
- [ ] `picoclaw-gateway` service fully removed from `docker-compose.yml` (should already be gone from US-004 but verify no remnants)
- [ ] `services/picoclaw/` directory confirmed removed (should be gone from US-002)
- [ ] `AGENT_BACKEND` switch logic removed from `app/api/agent/chat/route.ts` — ZeroClaw is the only path
- [ ] `grep -r "picoclaw\|PicoClaw\|PICOCLAW" --include='*.ts' --include='*.tsx' --include='*.md' --include='*.yml' --include='*.yaml' --include='*.json'` returns zero results (excluding git history)
- [ ] Typecheck passes

---

## Functional Requirements

- FR-1: ZeroClaw container available via `docker exec zeroclaw-agent zeroclaw agent -m "message"` with response on stdout
- FR-2: Per-project session isolation via separate HOME directories under `/state/<sessionKey>/`
- FR-3: Per-request provider/model/temperature overrides via environment variables on `docker exec`
- FR-4: MCP servers configurable via `ZEROCLAW_MCP_SERVERS` JSON env var, supporting both stdio and HTTP transports
- FR-5: MCP tools appear as callable tools alongside ZeroClaw's built-in tools (shell, file_read, file_write, http_request, browser_open)
- FR-6: Telegram channel functional through ZeroClaw's native channel support
- FR-7: Runtime rollback flag `AGENT_BACKEND=zeroclaw|picoclaw` for transition period
- FR-8: No secrets committed to tracked files — all secrets via env vars or secret store
- FR-9: Voice I/O (Whisper + Kokoro) unaffected by backend swap — zero changes to voice code
- FR-10: Health check via `docker exec zeroclaw-agent zeroclaw status` in deployment scripts

## Non-Goals (Out of Scope)

- **No PicoClaw session migration** — clean break, users start fresh ZeroClaw sessions
- **No ZeroClaw HTTP API integration** — sticking with the proven `docker exec` pattern; HTTP API can be evaluated later if ZeroClaw adds one
- **No Discord channel** — was already skipped in the PicoClaw phase
- **No multi-agent delegation** — ZeroClaw supports it upstream (Issue #218) but not needed for MyVA yet
- **No AIEOS identity configuration** — interesting ZeroClaw feature but not required for the swap
- **No ZeroClaw daemon mode as primary** — daemon runs for health/channels, but chat invocation remains one-shot `agent -m`
- **No Ralphy skill porting** — Ralphy is deferred; when it's ready, a ZeroClaw-compatible equivalent will be created separately
- **No changes to the chat UI** — the frontend is agent-backend-agnostic by design

## Technical Considerations

- **ZeroClaw config is TOML** (not JSON like PicoClaw). The per-project bootstrap must generate valid TOML files.
- **ZeroClaw reads `~/.zeroclaw/config.toml`** — per-project isolation works by setting `HOME=/state/<key>` so each project gets `~/.zeroclaw/` resolved to a different path. Confirmed: `zeroclaw agent -m` has NO `--session` flag, so HOME dir isolation is the correct (and only) approach.
- **ZeroClaw's memory backend is SQLite** — each per-project home gets its own SQLite database. This is an upgrade from PicoClaw's JSON session files. Memory is stored at `~/.zeroclaw/workspace/` within each HOME.
- **Confirmed env vars from ZeroClaw's Dockerfile:** `PROVIDER`, `ZEROCLAW_MODEL`, `ZEROCLAW_WORKSPACE`, `ZEROCLAW_GATEWAY_PORT`. API key and temperature have no confirmed env var — inject via per-project `config.toml`.
- **Rust compilation time:** The Docker build will take 5-10 minutes for a fresh `cargo build --release`. CI caching of the `target/` directory is strongly recommended. ZeroClaw uses `rustls` for TLS (no OpenSSL dependency in default config, though some builds may need `libssl-dev`).
- **Binary size:** ZeroClaw release binary is ~3.4MB. The Docker image should be well under 50MB. ZeroClaw's Dockerfile has both a `dev` stage (Debian with debug tools) and a `release` stage (distroless, ~15MB total). Use the distroless stage for production but dev stage for `docker exec` debugging.
- **MCP implementation is in the ZeroClaw submodule repo** — changes need to be committed to `MyAiAd/zeroclaw` and the submodule pointer updated in MyVA. No upstream PR to `zeroclaw-labs/zeroclaw`.
- **ZeroClaw's `allowed_commands`** defaults are restrictive (`git, npm, cargo, ls, cat, grep`). MyVA needs to expand this list for tool execution (add `curl, node, python, find, echo, pwd, wc, head, tail`). Configure via `autonomy.allowed_commands` in config.toml.
- **Rate limiting replaces iteration limiting:** ZeroClaw uses `autonomy.max_actions_hour` (default 20) and `autonomy.max_cost_day` ($5.00) instead of PicoClaw's per-request `max_tool_iterations`. This is a behavioral change — the agent is rate-limited globally rather than per-conversation-turn.
- **Concurrent `docker exec`** calls work because each uses a separate HOME dir with its own SQLite database — no file locking conflicts.
- **Web search:** ZeroClaw has `browser_open` (Brave + allowlist) built in. No custom search tool needed. Configure the allowlist to include search provider domains.

## Success Metrics

- All existing agent chat conversations work end-to-end with ZeroClaw (text and voice)
- MCP tool calls succeed from web chat with at least one configured MCP server
- Telegram messages routed correctly through ZeroClaw's channel system
- `docker exec zeroclaw-agent zeroclaw status` returns healthy in production
- Zero secrets in tracked files (verified by CI check)
- Rollback to PicoClaw takes < 1 minute (flip `AGENT_BACKEND=picoclaw` and restart)
- No regression in agent response latency (ZeroClaw Rust binary boots faster than PicoClaw Go binary)

## Resolved Questions

1. **ZeroClaw env override naming (RESOLVED):** Verified from ZeroClaw's official Dockerfile and README. The confirmed env vars are:
   - `PROVIDER` — overrides `default_provider` in config.toml (note: NOT `ZEROCLAW_DEFAULT_PROVIDER`)
   - `ZEROCLAW_MODEL` — overrides `default_model`
   - `ZEROCLAW_WORKSPACE` — overrides workspace path
   - `ZEROCLAW_GATEWAY_PORT` — overrides gateway port
   - `api_key` is a top-level config.toml field; there is no confirmed `ZEROCLAW_API_KEY` env var — use config.toml injection per project HOME dir, or verify at implementation time whether the Rust `Config::apply_env_overrides()` maps it
   - `OLLAMA_API_KEY` — provider-specific override for Ollama
   - All stories updated to use these confirmed names.
2. **MCP upstream PR (RESOLVED — keep in fork):** MCP bridge stays in `MyAiAd/zeroclaw` only. The repo is public but intended as a submodule of the private MyVA repo. No upstream PR to `zeroclaw-labs/zeroclaw`.
3. **ZeroClaw `--session` equivalent (RESOLVED — none exists):** Confirmed: `zeroclaw agent -m` has no `--session` flag. Memory is SQLite-backed at `~/.zeroclaw/workspace/`. The per-project HOME directory approach is correct and necessary. No simplification possible.
4. **Web search tool (RESOLVED — use browser_open):** ZeroClaw ships `browser_open` (Brave + domain allowlist) and `http_request` (domain allowlist). These are sufficient for search. No custom search tool needed. Configure `browser_open` allowlist to include search providers (Brave Search, DuckDuckGo) and any domains the user's workflow requires.
5. **Max tool iterations (RESOLVED — keep ZeroClaw's model):** ZeroClaw uses `autonomy.max_actions_hour` (default 20) and `autonomy.max_cost_day` (default $5.00) — these are hourly/daily rate limits, not per-session iteration caps like PicoClaw's `max_tool_iterations`. Keep ZeroClaw's native rate-limit model as-is. MyVA's existing `max_tool_iterations` setting will have no direct equivalent; document this as a behavioral change (agent self-limits by rate, not by iteration count per request).
