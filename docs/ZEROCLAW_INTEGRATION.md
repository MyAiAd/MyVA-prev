# ZeroClaw Agent Integration

ZeroClaw is the AI agent runtime powering MyVA's agent chat, Telegram channel, and tool execution. It is a Rust binary accessed via `docker exec` — there is no HTTP API.

## Architecture Overview

```
User sends message in browser
  ↓
Next.js API route: app/api/agent/chat/route.ts
  ↓
ZeroClawClient (lib/zeroclaw-client.ts)
  ↓  1. Bootstrap per-project HOME dir if first message (writes config.toml)
  ↓  2. Execute docker exec with HOME override
docker exec -e HOME=/state/<sessionKey> -e PROVIDER=openrouter -e ZEROCLAW_MODEL=... \
  zeroclaw-agent zeroclaw agent -m "message"
  ↓
ZeroClaw (Rust) processes message → calls LLM → runs tools
  ↓
stdout = assistant response  /  stderr = structured logs
  ↓
Response returned to browser
```

The `zeroclaw-agent` Docker container runs continuously as a daemon. Each user message spawns one `docker exec` call that exits when ZeroClaw produces a response. The container never restarts between requests.

---

## Per-Project Session Isolation

ZeroClaw has **no `--session` flag**. Session isolation is achieved by setting `HOME=/state/<sessionKey>` on every `docker exec`. This causes ZeroClaw to read from `~/.zeroclaw/` relative to the per-project HOME, giving each project its own:

- `config.toml` — API key, provider, model, temperature
- SQLite memory database — conversation memory and recall
- `workspace/` — file workspace for tools

### Session key format

```
# For a project-specific session:
web:project_<projectId>_<userId.slice(0,8)>

# For a user without a project:
web:user_<userId.slice(0,8)>
```

### Per-project HOME directory

```
/state/
  web:project_abc123_12345678/
    .zeroclaw/
      config.toml          ← per-project API key + settings
      workspace/           ← file workspace for tool use
      zeroclaw.db          ← SQLite memory database
```

The `/state/` directory is a Docker volume (`./services/zeroclaw/state:/state`) that persists across container restarts.

---

## First-Message Bootstrapping

On the **first message** to any project, `ZeroClawClient.bootstrapProjectHome()` runs:

1. Checks if `/state/<sessionKey>/.zeroclaw/config.toml` exists (on host, via volume mount)
2. If not, creates the directory structure
3. Writes `config.toml` with:
   - `api_key` from Supabase Vault for the user's selected provider
   - `default_provider` and `default_model` from user settings
   - `default_temperature` from user settings
   - `[autonomy]` with `workspace_only = true` and expanded `allowed_commands`
   - `[memory]` with SQLite backend

**Subsequent messages** skip the bootstrap (idempotent check on config.toml existence).

---

## Environment Variables

### Docker exec flags (per-request overrides)

| Flag | Effect |
|---|---|
| `-e HOME=/state/<sessionKey>` | **Required** — per-project isolation |
| `-e ZEROCLAW_API_KEY=sk-or-v1-...` | Provider API key (confirmed env var) |
| `-e PROVIDER=openrouter` | Override default provider |
| `-e ZEROCLAW_MODEL=anthropic/claude-sonnet-4-20250514` | Override model |
| `-e ZEROCLAW_TEMPERATURE=0.7` | Override temperature (confirmed env var) |
| `-e ZEROCLAW_MCP_SERVERS=<json>` | MCP server configuration (optional) |

### MyVA application env vars

| Var | Default | Description |
|---|---|---|
| `AGENT_BACKEND` | `zeroclaw` | Set to `picoclaw` to roll back to the old backend |
| `ZEROCLAW_COMPOSE_DIR` | required | Path to the MyVA repo root (where docker-compose.yml lives) |
| `ZEROCLAW_CONTAINER_NAME` | `zeroclaw-agent` | Docker container name |
| `ZEROCLAW_TIMEOUT_MS` | `120000` | Timeout per agent message in ms |
| `ZEROCLAW_MODE` | `exec` | `exec` or `run` (exec into running container vs ephemeral) |

---

## Config Mapping (PicoClaw → ZeroClaw)

See [ZEROCLAW_CONFIG_MAPPING.md](./ZEROCLAW_CONFIG_MAPPING.md) for a full table.

Key differences:
- `api_key` must be in `config.toml` — there is no `ZEROCLAW_API_KEY` env var
- `temperature` must be in `config.toml` — there is no `ZEROCLAW_TEMPERATURE` env var
- `max_tool_iterations` is replaced by `autonomy.max_actions_hour` (rate limit, not per-request cap)
- `max_tokens` has no equivalent — delegates to provider defaults

---

## MCP Server Wiring

User-configured MCP servers from MyVA settings are passed as a JSON env var:

```bash
docker exec \
  -e HOME=/state/web:project_abc_12345678 \
  -e PROVIDER=openrouter \
  -e ZEROCLAW_MODEL=anthropic/claude-sonnet-4 \
  -e ZEROCLAW_MCP_SERVERS='{"servers":{"github":{"transport":"stdio","command":"npx","args":["-y","@modelcontextprotocol/server-github"]}}}' \
  zeroclaw-agent \
  zeroclaw agent -m "Create a GitHub issue for the login bug"
```

The `ZEROCLAW_MCP_SERVERS` override is built in `buildZeroClawEnv()` in the API route from the user's MCP server configuration stored in their MyVA profile.

---

## Telegram Channel

ZeroClaw has native Telegram support via the daemon mode. The base config.toml includes:

```toml
# services/zeroclaw-runtime/config.toml
[channels_config.telegram]
token = ""                      # Set via TELEGRAM_BOT_TOKEN env var in docker-compose.yml
allowed_users = []              # Set via TELEGRAM_ALLOWED_USERS env var
```

To verify Telegram is configured:
```bash
docker exec zeroclaw-agent zeroclaw channel doctor
```

---

## Built-in Tools

ZeroClaw ships these tools (no configuration needed):

| Tool | Description | Config |
|---|---|---|
| `shell` | Execute shell commands | `autonomy.allowed_commands` allowlist |
| `file_read` | Read files | `autonomy.workspace_only` restriction |
| `file_write` | Write files | `autonomy.workspace_only` restriction |
| `memory_store` | Store facts in SQLite | automatic |
| `memory_recall` | Retrieve stored facts | automatic |
| `memory_forget` | Delete stored facts | automatic |
| `browser_open` | Web search (Brave) | `browser.allowed_domains` allowlist |
| `http_request` | HTTP calls | `http.allowed_domains` allowlist |

MyVA expands the default `allowed_commands` to include:
`git, npm, cargo, ls, cat, grep, curl, node, python, python3, find, echo, pwd, wc, head, tail`

---

## Health Checks

```bash
# Check container status
docker exec zeroclaw-agent zeroclaw status

# Run full diagnostics
docker exec zeroclaw-agent zeroclaw doctor

# Check channel health (Telegram, etc.)
docker exec zeroclaw-agent zeroclaw channel doctor

# Quick smoke test (uses default HOME — not per-project)
docker exec zeroclaw-agent zeroclaw agent -m "Hello, are you working?"
```

---

## Rollback to PicoClaw

If ZeroClaw has issues, set in production `.env`:

```bash
AGENT_BACKEND=picoclaw
```

Then restart the Next.js app (`pm2 restart myva`). No code deploy needed. PicoClaw code remains in `lib/picoclaw-client.ts` and is preserved in the rollback path of the API route until US-021 (final cleanup) is executed.

---

## Docker Compose Service

```yaml
zeroclaw-agent:
  build:
    context: .
    dockerfile: services/zeroclaw-runtime/Dockerfile
  container_name: zeroclaw-agent
  restart: unless-stopped
  environment:
    - PROVIDER=${ZEROCLAW_PROVIDER:-openrouter}
    - ZEROCLAW_MODEL=${ZEROCLAW_MODEL:-anthropic/claude-sonnet-4-20250514}
    - TELEGRAM_BOT_TOKEN=${TELEGRAM_BOT_TOKEN:-}
    - TELEGRAM_ALLOWED_USERS=${TELEGRAM_ALLOWED_USERS:-}
  volumes:
    - ./services/zeroclaw/state:/state           # Persistent per-project HOME dirs
    - ./services/zeroclaw-runtime/config.toml:/root/.zeroclaw/config.toml:ro  # Base config
  healthcheck:
    test: ["CMD", "zeroclaw", "status"]
    interval: 30s
    timeout: 10s
    retries: 3
```

---

## Repository Structure

```
services/
  zeroclaw/              ← Git submodule → github.com/MyAiAd/zeroclaw (Rust source)
    src/
      config/schema.rs   ← Config struct (add [mcp] section in US-012)
      agent/loop_.rs     ← Agent loop (MCP tool routing in US-015)
      mcp/               ← MCP module (created in US-013–015)
    Cargo.toml
    Dockerfile           ← Upstream Dockerfile (reference only, not used directly)
    AGENTS.md            ← Coding guidelines for ZeroClaw contributions

  zeroclaw-runtime/      ← MyVA wrapper (THIS REPO)
    Dockerfile           ← Multi-stage build from zeroclaw submodule source
    config.toml          ← Default config with placeholder values

  zeroclaw/state/        ← Docker volume mount point for per-project HOME dirs
    web:project_xxx/     ← Created by bootstrap on first message
      .zeroclaw/
        config.toml
        workspace/

lib/
  zeroclaw-client.ts     ← TypeScript client wrapping docker exec
  picoclaw-client.ts     ← Legacy client (kept for rollback)

app/api/agent/chat/
  route.ts               ← API route — selects backend via AGENT_BACKEND env var
```

---

## Verification Checklist

```bash
# 1. Container health
docker exec zeroclaw-agent zeroclaw status
# Expected: Provider, Model, Memory: sqlite, Autonomy: Supervised

# 2. Basic chat (uses container default HOME)
docker exec -e HOME=/state/test -e PROVIDER=openrouter zeroclaw-agent \
  zeroclaw agent -m "Hello, what can you do?"

# 3. Per-project isolation
docker exec -e HOME=/state/project_a zeroclaw-agent zeroclaw agent -m "Remember: I am project A"
docker exec -e HOME=/state/project_b zeroclaw-agent zeroclaw agent -m "What project am I?"
# project_b should NOT know about project_a

# 4. File tool
docker exec -e HOME=/state/test zeroclaw-agent zeroclaw agent -m "Create a file called hello.txt with 'hi there'"
docker exec zeroclaw-agent cat /state/test/.zeroclaw/workspace/hello.txt
# Should contain "hi there"

# 5. No secrets in tracked files
grep -r "sk-or-\|sk-ant-\|[0-9]\{9,\}:[A-Za-z0-9_-]\{35,\}" \
  --include='*.json' --include='*.toml' --include='*.ts' .
# Should return nothing
```
