# PRD: PicoClaw Integration Corrections & MCP Support

## Introduction

This PRD addresses two concerns:

1. **Corrections to the original MyVA PRD** — Several PicoClaw user stories (US-083, US-084, US-088, US-089, US-090, US-095, US-096) were written based on incorrect assumptions about how PicoClaw works. The original PRD assumed PicoClaw exposes an HTTP/WebSocket gateway API for programmatic chat. In reality, PicoClaw's gateway mode is a **channel dispatcher** (Telegram, Discord) — not an HTTP API. It does not expose REST endpoints like `/chat` or `/sessions`. Integration must use `docker exec` into the running container to invoke `picoclaw agent -m "message"`.

2. **New feature: MCP (Model Context Protocol) client support** — PicoClaw currently has no MCP support (confirmed by [Issue #77](https://github.com/sipeed/picoclaw/issues/77), closed without implementation). We will build an MCP client into our PicoClaw fork so the agent can discover and call tools from any MCP server. This uses the official Go MCP SDK (`github.com/modelcontextprotocol/go-sdk/mcp`) maintained by Google and Anthropic.

**Scope:** This PRD replaces the following stories from the original `prd.json`: US-083, US-084, US-088, US-089, US-090, US-095, US-096. It also adds new stories for MCP support. Stories not mentioned here (US-085, US-086, US-087, US-091–US-094, US-097, US-098) remain unchanged.

---

## Goals

- Fix incorrect assumptions about PicoClaw's architecture so Ralph builds the right integration code
- Implement MCP client support in PicoClaw so the agent can connect to any MCP-compatible server (HubSpot, filesystem, Supabase, custom servers)
- Keep PicoClaw's ultra-lightweight profile — MCP is additive, not a replacement for the existing Skills/Tools system
- Maintain fork compatibility — MCP code is isolated in `pkg/tools/mcp/` so upstream merges stay clean

---

## What Was Wrong in the Original PRD

### US-083 (PicoClaw Dockerfile)
**Wrong assumption:** "Multi-stage Go Dockerfile" needed as new work, with "Config: OpenRouter provider, internal gateway, Redis connection."

**Reality:** PicoClaw already has its own Dockerfile and docker-compose.yml in the upstream repo. Redis is not used by PicoClaw at all — that was conflated with the Ralphy job queue. The "story" is actually just: copy config.example.json, add API key, run `docker compose --profile gateway up -d`.

### US-084 (Gateway API Client)
**Wrong assumption:** "Calls over internal Docker network" to PicoClaw's gateway HTTP API with functions like `createSession`, `sendMessage`, `getSessionHistory`.

**Reality:** PicoClaw's gateway has no HTTP chat API. The gateway binds to a host:port for internal health/management only. Integration uses `docker exec picoclaw-gateway picoclaw agent -m "message" --session "web:user_xxx"`. Sessions are JSON files in `workspace/sessions/`, not database rows. The client already written in our previous conversation uses `child_process.exec` — not `fetch`.

### US-088 (Ralphy Job Queue Skill)
**Wrong assumption:** "Skill at `skills/ralphy-queue/`" with "Redis key format: `ralphy:jobs:{job_id}`."

**Reality:** PicoClaw skills are markdown files (SKILL.md), not code. PicoClaw does not talk to Redis. A Ralphy skill would be a SKILL.md describing curl commands to hit Next.js API routes. PicoClaw's `Exec` tool runs the curls. The actual queue logic lives in Next.js.

### US-089/US-090 (Telegram/Discord Connections)
**Wrong assumption:** Complex web UI flows with unique codes, `user_connections` table lookups, Settings page integration.

**Reality:** PicoClaw already has built-in Telegram and Discord support in `pkg/channels/`. You go to BotFather, get a token, put it in PicoClaw's `config.json`, restart the gateway. The bot works independently of the web UI. The web UI "Connect Telegram" flow described in the PRD is polish on top of something that already works at the bot level.

### US-095 (Docker Compose)
**Wrong assumption:** "Services: redis, whisper, kokoro, picoclaw, ralphy-worker" in a single compose file.

**Reality:** PicoClaw has its own docker-compose.yml in its repo (as a git submodule at `services/picoclaw/`). Whisper/Kokoro have their own. The MyVA-level compose should orchestrate across these, not duplicate them. PicoClaw does not need Redis.

### US-096 (Nginx Reverse Proxy)
**Wrong assumption:** "/api/agent → PicoClaw gateway" as a routable HTTP endpoint.

**Reality:** PicoClaw gateway is not an HTTP API for external callers. Next.js talks to PicoClaw via `docker exec`, not HTTP proxy. The Nginx route for `/api/agent` is unnecessary. Remove it.

---

## User Stories

### Corrected Stories (Replacing Originals)

#### US-083-v2: Configure and deploy PicoClaw container
**Description:** As a developer, I need PicoClaw running as a Docker service on Hetzner using its existing Dockerfile and docker-compose.

**Acceptance Criteria:**
- [ ] Copy `services/picoclaw/config/config.example.json` to `services/picoclaw/config/config.json`
- [ ] Configure `config.json` with OpenRouter provider: api_key and api_base (`https://openrouter.ai/api/v1`)
- [ ] Configure `config.json` with agent defaults: model `anthropic/claude-sonnet-4-20250514`, max_tokens 8192
- [ ] Configure `config.json` gateway section: host `0.0.0.0`, port `8080`
- [ ] Run `docker compose --profile gateway up -d` from `services/picoclaw/`
- [ ] Container starts and stays running (`docker ps` shows healthy/running)
- [ ] `docker exec picoclaw-gateway picoclaw status` shows provider configured
- [ ] `docker exec picoclaw-gateway picoclaw agent -m "Hello"` returns a response
- [ ] Workspace volume bind-mounted for session persistence across restarts
- [ ] Typecheck passes

#### US-084-v2: PicoClaw client using docker exec
**Description:** As a developer, I need a TypeScript client that talks to PicoClaw via `docker exec` since PicoClaw has no HTTP chat API.

**Acceptance Criteria:**
- [ ] `lib/picoclaw-client.ts` with `PicoClawClient` class
- [ ] `getSessionKey(userId, projectId?)` generates deterministic session keys like `web:user_{userId}` or `web:project_{projectId}_{userId}`
- [ ] `sendMessage(sessionKey, message, context?)` runs `docker exec picoclaw-gateway picoclaw agent -m "message" --session "sessionKey"` via `child_process.exec`
- [ ] Optional project context (name, description, PRD excerpt) prepended to message
- [ ] `getSessionHistory(sessionKey)` reads `workspace/sessions/{sessionKey}.json` via `docker exec cat`
- [ ] `listSkills()` reads `workspace/skills/` directory listing via `docker exec ls`
- [ ] `isHealthy()` checks container state via `docker inspect`
- [ ] `PicoClawError` class with error codes: TIMEOUT, EXEC_FAILED, CONFIG_MISSING
- [ ] Singleton factory `getPicoClawClient()` using env vars: `PICOCLAW_COMPOSE_DIR`, `PICOCLAW_SERVICE_NAME`, `PICOCLAW_MODE`, `PICOCLAW_TIMEOUT_MS`
- [ ] `sendAgentMessage()` helper for Next.js Server Actions
- [ ] Shell escaping handles quotes, newlines, special characters safely
- [ ] Agent output parsed to strip PicoClaw logo/header lines from stdout
- [ ] Typecheck passes

#### US-088-v2: Ralphy build queue skill as SKILL.md
**Description:** As a developer, I need a PicoClaw skill that tells the agent how to manage Ralphy build jobs via Next.js API routes.

**Acceptance Criteria:**
- [ ] Create `services/picoclaw/workspace/skills/ralphy-queue/SKILL.md`
- [ ] SKILL.md describes curl commands for: queue a build (POST /api/build-jobs), check status (GET /api/build-jobs/{id}), cancel (DELETE /api/build-jobs/{id}), list jobs (GET /api/build-jobs?user_id={id})
- [ ] PicoClaw agent, when asked about builds, uses its built-in `Exec` tool to run the curl commands
- [ ] No Go code needed — this is a markdown-only skill
- [ ] Skill appears in `picoclaw skills list` output
- [ ] Typecheck passes (for any Next.js API routes referenced)

#### US-089-v2: Configure PicoClaw Telegram bot
**Description:** As a developer, I need PicoClaw's built-in Telegram channel configured so the bot responds to messages.

**Acceptance Criteria:**
- [ ] Create Telegram bot via BotFather, obtain bot token
- [ ] Add to `config.json`: `channels.telegram.enabled: true`, `channels.telegram.token: "BOT_TOKEN"`, `channels.telegram.allow_from: ["TELEGRAM_USER_ID"]`
- [ ] Restart PicoClaw gateway: `docker compose --profile gateway restart`
- [ ] Send message to bot on Telegram — bot responds via PicoClaw agent
- [ ] Bot uses same agent config (model, skills, workspace) as web integration
- [ ] Document the setup steps in DEPLOYMENT.md
- [ ] Typecheck passes

#### US-095-v2: Platform docker-compose orchestration
**Description:** As a developer, I need a top-level docker-compose that coordinates PicoClaw (submodule), Whisper/Kokoro (existing), and Ralphy worker.

**Acceptance Criteria:**
- [ ] `docker-compose.yml` at MyVA project root
- [ ] Extends or references `services/picoclaw/docker-compose.yml` for PicoClaw service
- [ ] Includes existing Whisper/Kokoro services
- [ ] Includes ralphy-worker service (Node.js, polls Redis queue)
- [ ] Includes Redis service (for Ralphy job queue only — PicoClaw does not use Redis)
- [ ] Shared Docker network: `myva-internal` for inter-service communication
- [ ] PicoClaw gateway NOT exposed to public internet (internal only, accessed via docker exec from Next.js on same host)
- [ ] Resource limits: PicoClaw 1 CPU / 512MB, Whisper 2 CPU / 2GB, ralphy-worker 0.5 CPU / 512MB
- [ ] `docker compose up` starts all services successfully
- [ ] Health checks on all services
- [ ] Typecheck passes

#### US-096-v2: Nginx reverse proxy (without PicoClaw route)
**Description:** As a developer, I need Nginx routing for web app and voice services. PicoClaw is NOT proxied — it is accessed via docker exec.

**Acceptance Criteria:**
- [ ] Routes: `/` → Next.js, `/api/stt` → Whisper, `/api/tts` → Kokoro
- [ ] NO route for `/api/agent` — PicoClaw is internal only, no HTTP proxy needed
- [ ] SSL via Cloudflare origin cert
- [ ] Non-443 ports blocked by Cloudflare
- [ ] Rate limiting: voice 30/min per IP
- [ ] Fail2ban rules for API abuse
- [ ] Typecheck passes

---

### New Stories: MCP Client Support

#### US-MCP-001: Add Go MCP SDK dependency to PicoClaw fork
**Description:** As a developer, I need the official Go MCP SDK added to PicoClaw's go.mod so we can build MCP client functionality.

**Acceptance Criteria:**
- [ ] Run `go get github.com/modelcontextprotocol/go-sdk@latest` in `services/picoclaw/`
- [ ] `go.mod` and `go.sum` updated with MCP SDK dependency
- [ ] `go build ./cmd/picoclaw/` still compiles cleanly
- [ ] No conflicts with existing dependencies
- [ ] Existing tests pass (`go test ./...`)
- [ ] Typecheck passes

#### US-MCP-002: MCP client manager in pkg/tools/mcp/
**Description:** As a developer, I need an MCP client manager that can connect to multiple MCP servers, discover their tools, and route tool calls.

**Acceptance Criteria:**
- [ ] New package at `pkg/tools/mcp/manager.go`
- [ ] `MCPManager` struct with `Connect(serverConfig)`, `Disconnect(serverName)`, `ListTools()`, `CallTool(serverName, toolName, args)`
- [ ] Supports two transport types: stdio (launches subprocess) and HTTP/SSE (connects to URL)
- [ ] `MCPServerConfig` struct: `Name string`, `Transport string` ("stdio" | "http"), `Command string` (for stdio), `Args []string` (for stdio), `URL string` (for http)
- [ ] On `Connect()`: creates MCP client session, calls `tools/list` to discover available tools, caches tool schemas
- [ ] On `CallTool()`: looks up server by tool name, calls `tools/call` with proper params, returns result
- [ ] Handles server disconnection and reconnection gracefully
- [ ] Timeout per tool call (configurable, default 30s)
- [ ] Thread-safe: multiple goroutines can call tools concurrently
- [ ] `go build ./...` passes
- [ ] Unit tests for manager with mock MCP server

#### US-MCP-003: Register MCP tools in PicoClaw's ToolRegistry
**Description:** As a developer, I need MCP-discovered tools to appear in PicoClaw's existing ToolRegistry so the agent can call them alongside built-in tools.

**Acceptance Criteria:**
- [ ] New file `pkg/tools/mcp/bridge.go`
- [ ] `RegisterMCPTools(registry *tools.ToolRegistry, manager *MCPManager)` function
- [ ] For each MCP tool discovered: creates a wrapper that implements PicoClaw's tool interface
- [ ] Wrapper converts PicoClaw tool call format → MCP `CallToolRequest`, and MCP `CallToolResult` → PicoClaw tool response
- [ ] Tool names prefixed to avoid collisions: `mcp_{serverName}_{toolName}` (e.g., `mcp_hubspot_search_contacts`)
- [ ] Tool descriptions from MCP schema included in PicoClaw's context building (so the LLM knows what tools are available)
- [ ] JSON schema from MCP tool is formatted into the tool description for the LLM
- [ ] If an MCP server disconnects, its tools are removed from the registry
- [ ] `go build ./...` passes
- [ ] Unit tests with mock tools

#### US-MCP-004: MCP server configuration in config.json
**Description:** As a developer, I need MCP servers configurable via PicoClaw's existing config.json so users can add/remove MCP servers without code changes.

**Acceptance Criteria:**
- [ ] New section in `config.json`: `"mcp": { "servers": { ... } }`
- [ ] Each server entry: `{ "transport": "stdio"|"http", "command": "npx", "args": ["-y", "@anthropic/mcp-fs", "/path"], "url": "https://mcp.example.com/sse", "enabled": true }`
- [ ] Update `pkg/config/config.go` to parse MCP config into `MCPConfig` struct
- [ ] Example config entries for common servers: filesystem, HubSpot
- [ ] Servers with `enabled: false` are skipped
- [ ] Invalid configs logged as warnings, don't crash the gateway
- [ ] `go build ./...` passes

#### US-MCP-005: Initialize MCP connections on gateway startup
**Description:** As a developer, I need MCP servers connected when the PicoClaw gateway starts, so tools are available immediately.

**Acceptance Criteria:**
- [ ] In `cmd/picoclaw/main.go` `gatewayCmd()`: after existing tool registration, read MCP config and call `MCPManager.Connect()` for each enabled server
- [ ] Call `RegisterMCPTools()` to add discovered tools to the registry
- [ ] Gateway startup log shows: "MCP: Connected to {N} servers, {M} tools registered"
- [ ] If an MCP server fails to connect: log warning, continue starting other servers (don't block gateway)
- [ ] On gateway shutdown: disconnect all MCP servers cleanly
- [ ] Also wire up for `agentCmd()` (agent mode) so MCP tools work in one-shot mode too
- [ ] `go build ./...` passes
- [ ] Integration test: start gateway with a test MCP server, verify tools appear

#### US-MCP-006: MCP tools work end-to-end in agent conversation
**Description:** As a user, I want the PicoClaw agent to use MCP tools when they're relevant to my request.

**Acceptance Criteria:**
- [ ] Configure a test MCP server (e.g., filesystem server pointing to a test directory)
- [ ] Send message to agent: "List the files in /tmp/test-dir"
- [ ] Agent discovers `mcp_filesystem_list_directory` tool and uses it
- [ ] Agent response includes the file listing from the MCP tool result
- [ ] Tool call visible in debug logs
- [ ] Works in both gateway mode (via Telegram/web) and agent mode (via `docker exec`)
- [ ] No regression in existing built-in tools (ReadFile, Exec, etc. still work)
- [ ] `go build ./...` passes

#### US-MCP-007: Update docker-compose for MCP server sidecar support
**Description:** As a developer, I need docker-compose support for running MCP servers as sidecar containers alongside PicoClaw.

**Acceptance Criteria:**
- [ ] Add optional MCP server services to `services/picoclaw/docker-compose.yml` (commented out by default)
- [ ] Example: filesystem MCP server as a sidecar
- [ ] PicoClaw config uses HTTP transport to connect to sidecar MCP servers on internal network
- [ ] For stdio-based MCP servers: PicoClaw launches them as subprocesses (no separate container needed)
- [ ] Document both approaches in `services/picoclaw/MCP_SETUP.md`
- [ ] `docker compose --profile gateway up -d` still works with MCP servers disabled
- [ ] Typecheck passes

---

## Functional Requirements

### Corrected Integration (replacing original FR-4 through FR-8)
- FR-C1: PicoClaw runs from its own docker-compose.yml in `services/picoclaw/`. MyVA's top-level compose extends it. PicoClaw does NOT use Redis.
- FR-C2: Next.js communicates with PicoClaw via `docker exec` using `child_process.exec` in server actions. There is no HTTP proxy route for PicoClaw.
- FR-C3: Each user gets an isolated PicoClaw session via session keys (`web:user_{userId}`). Sessions stored as JSON files in PicoClaw's workspace, not in Supabase.
- FR-C4: PicoClaw skills are SKILL.md files (markdown), not Go code. The agent uses built-in `Exec` tool to perform skill actions (like curling API endpoints).
- FR-C5: Telegram and Discord integration uses PicoClaw's built-in channel support in `pkg/channels/`. Configuration is in `config.json`, not in the web UI.

### MCP Client
- FR-M1: MCP client uses the official Go SDK (`github.com/modelcontextprotocol/go-sdk/mcp`). No custom protocol implementation.
- FR-M2: MCP tools are registered into PicoClaw's existing ToolRegistry with `mcp_{server}_{tool}` naming to avoid collisions with built-in tools.
- FR-M3: MCP servers are configured in `config.json` under a new `mcp.servers` section. No code changes needed to add new MCP servers.
- FR-M4: MCP supports both stdio transport (subprocess) and HTTP/SSE transport (remote URL). Both transport types configurable per server.
- FR-M5: MCP is additive — all existing PicoClaw functionality (tools, skills, channels, sessions) works unchanged. MCP tools appear alongside built-in tools.
- FR-M6: MCP code is isolated in `pkg/tools/mcp/` to minimize merge conflicts with upstream PicoClaw.
- FR-M7: If an MCP server is unavailable, the agent still works with all other tools. MCP failures are logged, not fatal.

---

## Non-Goals

- **Not replacing PicoClaw's existing tool system** — MCP is additive. Built-in tools (ReadFile, Exec, etc.) and Skills remain.
- **Not building an MCP server** — We're building the client side only. PicoClaw consumes MCP tools, it doesn't expose them.
- **Not contributing upstream yet** — We build in our fork first. Upstream PR is a future consideration.
- **Not building a web UI for MCP server management** — MCP servers are configured in config.json. A settings UI can come later.
- **Not supporting MCP resources or prompts** — Only MCP tool calling is implemented. Resources and prompts are future scope.

---

## Design Considerations

### MCP Code Isolation
All MCP code lives in `pkg/tools/mcp/` to keep the fork diff minimal:
```
services/picoclaw/
├── pkg/tools/mcp/
│   ├── manager.go      # MCPManager: connect, disconnect, discover, call
│   ├── bridge.go       # RegisterMCPTools: bridge MCP tools into ToolRegistry
│   └── manager_test.go # Unit tests with mock MCP server
├── pkg/config/
│   └── config.go       # Modified: add MCPConfig parsing
└── cmd/picoclaw/
    └── main.go         # Modified: init MCP on startup
```

### Config Example
```json
{
  "agents": { "defaults": { "model": "anthropic/claude-sonnet-4-20250514" } },
  "providers": { "openrouter": { "api_key": "..." } },
  "channels": { "telegram": { "enabled": true, "token": "..." } },
  "gateway": { "host": "0.0.0.0", "port": 8080 },
  "mcp": {
    "servers": {
      "filesystem": {
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-filesystem", "/data"],
        "enabled": true
      },
      "hubspot": {
        "transport": "http",
        "url": "https://mcp.hubspot.com/anthropic",
        "enabled": false
      }
    }
  }
}
```

### How Tool Discovery Works
1. Gateway starts → reads `mcp.servers` from config
2. For each enabled server: `MCPManager.Connect()` opens transport, creates MCP session
3. Calls `tools/list` on each server → gets `[]mcp.Tool` with names, descriptions, JSON schemas
4. `RegisterMCPTools()` wraps each MCP tool as a PicoClaw tool in the ToolRegistry
5. PicoClaw's context builder includes these tools in the LLM prompt (same as built-in tools)
6. When the LLM calls `mcp_hubspot_search_contacts(query: "...")`, the bridge routes it to the HubSpot MCP server

---

## Technical Considerations

### Go MCP SDK Usage
The official SDK (`github.com/modelcontextprotocol/go-sdk/mcp`) provides:
- `mcp.NewClient()` — creates client instance
- `mcp.CommandTransport` — stdio transport (subprocess)
- `mcp.NewStreamableClientTransport()` — HTTP transport
- `session.ListTools()` — discover tools
- `session.CallTool()` — invoke a tool

### PicoClaw's ToolRegistry Interface
PicoClaw tools implement a simple interface (in `pkg/tools/`). The MCP bridge creates wrappers that:
1. Accept PicoClaw's tool call format (tool name + JSON args from LLM)
2. Convert to MCP `CallToolParams` (name + arguments map)
3. Call `session.CallTool(ctx, params)`
4. Convert `CallToolResult` back to PicoClaw's response format (text content)

### Resource Impact
- MCP manager: ~10MB additional memory for SDK + active connections
- Stdio MCP servers: each subprocess uses its own memory (varies by server)
- HTTP MCP servers: negligible — just HTTP client connections
- No impact on PicoClaw's Go binary size beyond the SDK (~2MB)

---

## Success Metrics

- MCP tools discovered and registered within 5 seconds of gateway startup
- MCP tool calls complete within 30 seconds (configurable timeout)
- No regression in existing PicoClaw agent response time
- Agent correctly selects MCP tools when relevant to user queries
- MCP server disconnection handled gracefully — no crashes
- Fork diff is isolated to `pkg/tools/mcp/`, `pkg/config/config.go`, and `cmd/picoclaw/main.go`

---

## Open Questions

- Should MCP tool names be shortened? `mcp_hubspot_search_contacts` is verbose in the LLM context. Could use `hubspot_search_contacts` if collisions are checked.
- Should we implement MCP resources (read-only data) in addition to tools? Resources would let the agent read from external data sources without tool calls.
- When upstream PicoClaw adds MCP support, do we adopt theirs and discard ours? This depends on whether their implementation matches our needs.
