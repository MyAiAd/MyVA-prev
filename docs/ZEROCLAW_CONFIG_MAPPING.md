# ZeroClaw Configuration Mapping

> Reference for mapping PicoClaw environment variables to their ZeroClaw equivalents.
> See [ZEROCLAW_INTEGRATION.md](./ZEROCLAW_INTEGRATION.md) for the full architecture overview.

## Quick Reference

| PicoClaw Env Var | ZeroClaw Equivalent | Method | Notes |
|---|---|---|---|
| `PICOCLAW_AGENTS_DEFAULTS_PROVIDER` | `PROVIDER` | docker exec env var | Confirmed from ZeroClaw Dockerfile |
| `PICOCLAW_AGENTS_DEFAULTS_MODEL` | `ZEROCLAW_MODEL` | docker exec env var | Confirmed from ZeroClaw Dockerfile |
| `PICOCLAW_AGENTS_DEFAULTS_TEMPERATURE` | `default_temperature` in config.toml | Per-project config bootstrap | No confirmed env var; inject via config file |
| `PICOCLAW_AGENTS_DEFAULTS_MAX_TOKENS` | *(no equivalent)* | — | **GAP** — ZeroClaw delegates to provider defaults |
| `PICOCLAW_AGENTS_DEFAULTS_MAX_TOOL_ITERATIONS` | `autonomy.max_actions_hour` + `autonomy.max_cost_day` | config.toml | **Behavioral change** — see below |
| `PICOCLAW_AGENTS_DEFAULTS_RESTRICT_TO_WORKSPACE` | `autonomy.workspace_only` | config.toml | Same semantics |
| `PICOCLAW_PROVIDERS_<NAME>_API_KEY` | `api_key` in config.toml | Per-project config bootstrap | **No confirmed env var** — must be in file |
| `PICOCLAW_TOOLS_WEB_BRAVE_API_KEY` | `browser_open` built-in tool | config.toml `[browser]` section | ZeroClaw uses `browser_open` with allowlist |
| `PICOCLAW_CHANNELS_TELEGRAM_TOKEN` | `[channels_config.telegram].token` | config.toml + `TELEGRAM_BOT_TOKEN` env | Native ZeroClaw channel support |
| `PICOCLAW_MCP_SERVERS` | `ZEROCLAW_MCP_SERVERS` | docker exec env var | JSON format — see MCP section |

---

## Detailed Mappings

### Provider Configuration

#### `PICOCLAW_AGENTS_DEFAULTS_PROVIDER` → `PROVIDER`

**PicoClaw (old):**
```bash
docker exec picoclaw-gateway env PICOCLAW_AGENTS_DEFAULTS_PROVIDER=openrouter ...
```

**ZeroClaw (new):**
```bash
docker exec -e PROVIDER=openrouter zeroclaw-agent zeroclaw agent -m "message"
```

Confirmed from ZeroClaw's official Dockerfile:
```
ENV PROVIDER="openrouter"
```

**Supported values:** `openrouter`, `anthropic`, `openai`, `ollama`, `groq`, `gemini`, `azure`, `bedrock`, `vertex`, and 10+ more.

---

#### `PICOCLAW_AGENTS_DEFAULTS_MODEL` → `ZEROCLAW_MODEL`

**PicoClaw (old):**
```bash
docker exec picoclaw-gateway env PICOCLAW_AGENTS_DEFAULTS_MODEL=anthropic/claude-sonnet-4 ...
```

**ZeroClaw (new):**
```bash
docker exec -e ZEROCLAW_MODEL=anthropic/claude-sonnet-4-20250514 zeroclaw-agent zeroclaw agent -m "message"
```

Confirmed from ZeroClaw's official Dockerfile:
```
ENV ZEROCLAW_MODEL="llama3.2"
```

---

### API Key Configuration

#### `PICOCLAW_PROVIDERS_OPENROUTER_API_KEY` → `api_key` in config.toml

**GAP: There is no confirmed `ZEROCLAW_API_KEY` (or similar) environment variable.**

The `api_key` top-level field in ZeroClaw's `~/.zeroclaw/config.toml` controls the API key.
MyVA handles this by bootstrapping a per-project config.toml on first message:

```toml
# Written to /state/<sessionKey>/.zeroclaw/config.toml by ZeroClawClient.bootstrapProjectHome()
api_key = "sk-or-v1-..."   # Retrieved from Supabase Vault
default_provider = "openrouter"
default_model = "anthropic/claude-sonnet-4-20250514"
default_temperature = 0.7
```

This is why `docker exec` always includes `-e HOME=/state/<sessionKey>` — it forces ZeroClaw to
read config from the per-project directory, not from the container's default `/root/.zeroclaw/`.

---

### Temperature Configuration

#### `PICOCLAW_AGENTS_DEFAULTS_TEMPERATURE` → `default_temperature` in config.toml

**GAP: No confirmed `ZEROCLAW_TEMPERATURE` environment variable exists.**

Inject via per-project config.toml bootstrap:
```toml
default_temperature = 0.7
```

The bootstrap writes this from the user's settings on first message. If the user changes
temperature settings later, the next bootstrap will overwrite the config (bootstrap is
idempotent — it only writes if the file doesn't exist, so settings changes require the
state directory for that project to be cleared or a new project to be created).

---

### Tool Iteration Limits

#### `PICOCLAW_AGENTS_DEFAULTS_MAX_TOOL_ITERATIONS` → `autonomy.max_actions_hour` + `autonomy.max_cost_day`

**Behavioral change:** PicoClaw used a per-conversation-turn iteration cap (`max_tool_iterations`).
ZeroClaw uses global rate limits:

```toml
[autonomy]
level = "supervised"
# Replaces max_tool_iterations — but these are HOURLY/DAILY limits, not per-request
# max_actions_hour = 20       # (ZeroClaw default)
# max_cost_day = 5.00         # (ZeroClaw default, in USD)
```

**Implication:** ZeroClaw's `max_actions_hour` is a rolling 1-hour window across all requests
from that project HOME directory. This is a **more lenient** model for typical usage (a single
multi-tool request won't hit the limit) but could rate-limit heavy users across many requests.

The MyVA settings page field `max_tool_iterations` has no direct ZeroClaw equivalent and is
currently not forwarded in the ZeroClaw env builder. Users relying on strict per-request
iteration caps should be informed of this behavioral change.

---

### Workspace Restriction

#### `PICOCLAW_AGENTS_DEFAULTS_RESTRICT_TO_WORKSPACE` → `autonomy.workspace_only`

Same semantics, different location:

**PicoClaw (old):**
```bash
PICOCLAW_AGENTS_DEFAULTS_RESTRICT_TO_WORKSPACE=true
```

**ZeroClaw (new, in config.toml):**
```toml
[autonomy]
workspace_only = true
```

When `workspace_only = true`, ZeroClaw's `file_read` and `file_write` tools are restricted
to the workspace directory (`~/.zeroclaw/workspace/` within the per-project HOME). This is
always `true` for MyVA deployments.

---

### Max Tokens

#### `PICOCLAW_AGENTS_DEFAULTS_MAX_TOKENS` → *(no equivalent)*

**GAP: ZeroClaw has no `max_tokens` configuration.**

ZeroClaw delegates token limits to the provider's defaults. Most providers (OpenRouter,
Anthropic, OpenAI) set reasonable defaults. If you need explicit token limits, the only
option is to use a model that has the desired context window and rely on provider-level limits.

---

### MCP Servers

#### `PICOCLAW_MCP_SERVERS` → `ZEROCLAW_MCP_SERVERS`

Both use JSON strings, but the schema differs slightly:

**PicoClaw format (old):**
```json
{
  "github": {
    "transport": "stdio",
    "command": "npx",
    "args": ["-y", "@modelcontextprotocol/server-github"],
    "url": "",
    "enabled": true
  }
}
```

**ZeroClaw format (new — note `servers` wrapper):**
```json
{
  "servers": {
    "github": {
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "enabled": true
    }
  }
}
```

The `ZEROCLAW_MCP_SERVERS` env var is passed on docker exec and overrides the `[mcp]` section
of ZeroClaw's config.toml for that invocation.

---

## Confirmed ZeroClaw Env Vars

These env vars are confirmed from ZeroClaw's `Config::apply_env_overrides()` in `src/config/schema.rs`:

| Env Var | Alias | Effect | Source |
|---|---|---|---|
| `ZEROCLAW_API_KEY` | `API_KEY` | Overrides `api_key` in config.toml | `apply_env_overrides()` line 1974 |
| `PROVIDER` | `ZEROCLAW_PROVIDER` | Overrides `default_provider` | `apply_env_overrides()` line 1999 |
| `ZEROCLAW_MODEL` | — | Overrides `default_model` | `apply_env_overrides()` line 2007 |
| `ZEROCLAW_TEMPERATURE` | — | Overrides `default_temperature` | `apply_env_overrides()` line 2043 |
| `ZEROCLAW_WORKSPACE` | — | Overrides workspace path | `apply_env_overrides()` line 2014 |
| `ZEROCLAW_GATEWAY_PORT` | `PORT` | Overrides gateway port | `apply_env_overrides()` line 2022 |
| `ZEROCLAW_GATEWAY_HOST` | `HOST` | Overrides gateway host | `apply_env_overrides()` line 2030 |
| `ZEROCLAW_ALLOW_PUBLIC_BIND` | — | Allows public interface bind | `apply_env_overrides()` line 2038 |
| `GLM_API_KEY` | — | GLM/Zhipu-specific API key | `apply_env_overrides()` |
| `ZAI_API_KEY` | — | Z.AI-specific API key | `apply_env_overrides()` |
| `OLLAMA_API_KEY` | — | Ollama base URL/key | ZeroClaw source |
| `ZEROCLAW_MCP_SERVERS` | — | JSON string — overrides `[mcp].servers` | MyVA extension (US-016) |

**Correction from original PRD:** `ZEROCLAW_API_KEY` and `ZEROCLAW_TEMPERATURE` DO exist as confirmed env vars in `apply_env_overrides()`. The PRD stated they didn't exist — this was incorrect. MyVA now passes them as `-e` flags on `docker exec`, which is simpler and more secure than writing them to config.toml files. The per-project config.toml still includes them as fallbacks.

---

## Session Isolation: PicoClaw vs ZeroClaw

| Aspect | PicoClaw | ZeroClaw |
|---|---|---|
| Session flag | `--session "web:project_xxx_12345678"` | *(none)* |
| Isolation mechanism | JSON session files in `workspace/sessions/` | Per-project HOME dirs at `/state/<key>/` |
| Memory backend | JSON files | SQLite (vector + keyword hybrid) |
| Config per session | Not possible — single shared config.json | Yes — each HOME has its own config.toml |
| State persistence | Container volume mount | Docker volume mount at `/state` |
| Concurrent requests | Safe (separate session files) | Safe (separate HOME dirs, separate SQLite DBs) |
