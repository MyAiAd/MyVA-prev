# MCP Bridge Build Instructions — Rust (ZeroClaw Submodule)

> **For:** An LLM agent implementing US-012 through US-015 in the ZeroClaw Rust codebase.
> **Repo:** `MyAiAd/zeroclaw` (fork of `zeroclaw-labs/zeroclaw`)
> **Path on disk:** `/home/sage/Code/MyVA/services/zeroclaw/`
> **Language:** Rust (100%). No TypeScript in this task.
> **Toolchain:** `cargo build --release`, `cargo test`, `cargo clippy -- -D warnings`, `cargo fmt`

---

## What You're Building

You are adding **MCP (Model Context Protocol) client support** to ZeroClaw so it can connect to external MCP servers, discover their tools, and expose those tools to the LLM alongside ZeroClaw's built-in tools (shell, file_read, file_write, etc.).

ZeroClaw currently has NO MCP support. You are creating it from scratch.

---

## ZeroClaw Architecture (Read This First)

ZeroClaw is a trait-driven Rust agent runtime. Before writing any code, **read `AGENTS.md`** at the repo root. Key rules from that file:

- Implement traits and register in factory modules
- Minimal dependencies — avoid adding crates unless clearly justified
- Never log secrets, tokens, raw credentials, or sensitive payloads
- `src/security/`, `src/gateway/`, `src/tools/` are high-risk surfaces — extra care required
- Return structured `ToolResult`; avoid panics in runtime path
- Prefer explicit errors over silent fallback
- All changes need: `cargo test`, `cargo clippy -- -D warnings`, `cargo fmt`
- Conventional commit titles, small PRs preferred

### Source Layout

```
services/zeroclaw/
├── src/
│   ├── main.rs                    ← CLI entry point
│   ├── config/
│   │   ├── mod.rs
│   │   └── schema.rs              ← Config struct with serde (YOU MODIFY for [mcp])
│   ├── agent/
│   │   ├── mod.rs
│   │   └── loop_.rs               ← Agent loop: tool dispatch happens here (YOU MODIFY)
│   ├── providers/
│   │   ├── mod.rs                 ← Provider trait + factory
│   │   └── reliable.rs            ← ReliableProvider with retry/fallback
│   ├── channels/
│   │   ├── mod.rs                 ← Channel trait + factory
│   │   └── telegram.rs            ← Telegram channel impl
│   ├── tools/
│   │   ├── mod.rs                 ← Tool trait + built-in tool registry (STUDY THIS)
│   │   ├── shell.rs               ← Shell tool impl (reference)
│   │   ├── file_read.rs           ← File read tool impl (reference)
│   │   ├── file_write.rs          ← File write tool impl (reference)
│   │   ├── browser_open.rs        ← Brave search tool
│   │   └── memory_*.rs            ← Memory tools
│   ├── memory/
│   │   ├── mod.rs                 ← Memory trait
│   │   └── sqlite.rs              ← SQLite backend
│   ├── security/                  ← Sandboxing, Landlock, path validation
│   └── mcp/                       ← NEW MODULE (YOU CREATE)
│       ├── mod.rs
│       ├── types.rs
│       ├── manager.rs
│       └── transport.rs
├── tests/                         ← Integration tests
├── Cargo.toml
├── Cargo.lock
└── AGENTS.md                      ← Coding guidelines (READ FIRST)
```

### Key Traits You Need to Understand

**Before writing MCP code, examine these files in the repo:**

1. **`src/tools/mod.rs`** — This defines the Tool trait and `ToolDefinition`/`ToolResult` types. Your MCP tools must produce output in this exact format. Look for:
   - The `Tool` trait (likely has an `execute` method)
   - `ToolDefinition` struct (name, description, input schema as JSON)
   - `ToolResult` struct (output string + optional details)
   - The tool registry/factory function that collects all built-in tools

2. **`src/agent/loop_.rs`** — This is the agent loop. It:
   - Builds tool definitions (collecting from `src/tools/`)
   - Sends them to the LLM provider via the Provider trait
   - When the LLM requests a tool call, dispatches to the right tool
   - Returns the tool result to the LLM
   - Loops until the LLM stops requesting tools
   
   **You need to modify this to also collect MCP tools and route MCP tool calls.**

3. **`src/config/schema.rs`** — The `Config` struct with serde derives. You add `[mcp]` here.

4. **`src/providers/mod.rs`** — The Provider trait has `chat_with_system` and `chat_with_history`. These accept tool definitions. Understand the tool definition format the providers expect.

---

## Story-by-Story Instructions

### US-012: MCP Config Schema

**File:** `src/config/schema.rs`

Add a new `[mcp]` section to the Config struct:

```rust
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct McpConfig {
    #[serde(default)]
    pub servers: HashMap<String, McpServerConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpServerConfig {
    pub transport: McpTransport,
    /// For stdio: command to spawn
    #[serde(default)]
    pub command: Option<String>,
    /// For stdio: arguments to the command
    #[serde(default)]
    pub args: Vec<String>,
    /// For http: URL of the MCP server
    #[serde(default)]
    pub url: Option<String>,
    /// Environment variables for the spawned process (stdio only)
    #[serde(default)]
    pub env: HashMap<String, String>,
    /// Whether this server is active
    #[serde(default = "default_true")]
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum McpTransport {
    Stdio,
    Http,
}

fn default_true() -> bool { true }
```

Add `mcp: McpConfig` to the main `Config` struct with `#[serde(default)]`.

**Environment variable override:** Add to the existing `apply_env_overrides()` method:

```rust
if let Ok(mcp_json) = std::env::var("ZEROCLAW_MCP_SERVERS") {
    if let Ok(mcp_config) = serde_json::from_str::<McpConfig>(&mcp_json) {
        self.mcp = mcp_config;
    } else {
        tracing::warn!("Failed to parse ZEROCLAW_MCP_SERVERS JSON, using config file values");
    }
}
```

**Test:** Write a unit test that deserializes a TOML config with `[mcp]` section and verifies the struct populates correctly. Also test that a config with NO `[mcp]` section defaults to empty servers.

### US-013: MCP Stdio Transport + JSON-RPC

**New files:** `src/mcp/mod.rs`, `src/mcp/types.rs`, `src/mcp/transport.rs`, `src/mcp/manager.rs`

**Register the module:** Add `pub mod mcp;` to `src/main.rs` or wherever top-level modules are declared.

#### `src/mcp/types.rs` — JSON-RPC and MCP protocol types

```rust
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize)]
pub struct JsonRpcRequest {
    pub jsonrpc: String,  // always "2.0"
    pub id: Option<u64>,  // None for notifications
    pub method: String,
    pub params: Option<Value>,
}

#[derive(Debug, Deserialize)]
pub struct JsonRpcResponse {
    pub jsonrpc: String,
    pub id: Option<u64>,
    pub result: Option<Value>,
    pub error: Option<JsonRpcError>,
}

#[derive(Debug, Deserialize)]
pub struct JsonRpcError {
    pub code: i64,
    pub message: String,
    pub data: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpToolDefinition {
    pub name: String,
    pub description: Option<String>,
    #[serde(rename = "inputSchema")]
    pub input_schema: Value,
}

#[derive(Debug, Deserialize)]
pub struct McpToolResult {
    pub content: Vec<McpContent>,
    #[serde(default)]
    pub is_error: bool,
}

#[derive(Debug, Deserialize)]
pub struct McpContent {
    #[serde(rename = "type")]
    pub content_type: String,
    pub text: Option<String>,
}
```

#### `src/mcp/transport.rs` — Stdio transport

The stdio transport:
1. Spawns a child process (`Command::new(command).args(args).envs(env)`)
2. Pipes stdin/stdout for JSON-RPC communication
3. Each message is a single JSON line terminated by `\n`
4. Reads responses line-by-line from stdout

```rust
use tokio::process::{Command, Child};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use std::sync::atomic::{AtomicU64, Ordering};

pub struct StdioTransport {
    child: Child,
    stdin: tokio::process::ChildStdin,
    stdout_reader: BufReader<tokio::process::ChildStdout>,
    next_id: AtomicU64,
}

impl StdioTransport {
    pub async fn spawn(
        command: &str,
        args: &[String],
        env: &HashMap<String, String>,
    ) -> Result<Self, McpError> {
        let mut cmd = Command::new(command);
        cmd.args(args)
            .envs(env)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null());  // MCP servers log to stderr
        
        let mut child = cmd.spawn()?;
        let stdin = child.stdin.take().ok_or(McpError::SpawnFailed)?;
        let stdout = child.stdout.take().ok_or(McpError::SpawnFailed)?;
        
        Ok(Self {
            child,
            stdin,
            stdout_reader: BufReader::new(stdout),
            next_id: AtomicU64::new(1),
        })
    }
    
    pub async fn send_request(&mut self, method: &str, params: Option<Value>) -> Result<Value, McpError> {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let request = JsonRpcRequest {
            jsonrpc: "2.0".into(),
            id: Some(id),
            method: method.into(),
            params,
        };
        
        let mut line = serde_json::to_string(&request)?;
        line.push('\n');
        
        self.stdin.write_all(line.as_bytes()).await?;
        self.stdin.flush().await?;
        
        // Read response (with timeout)
        let mut response_line = String::new();
        tokio::time::timeout(
            std::time::Duration::from_secs(30),
            self.stdout_reader.read_line(&mut response_line),
        ).await
            .map_err(|_| McpError::Timeout)??;
        
        let response: JsonRpcResponse = serde_json::from_str(&response_line)?;
        
        if let Some(error) = response.error {
            return Err(McpError::ServerError(error.message));
        }
        
        response.result.ok_or(McpError::EmptyResult)
    }
    
    pub async fn send_notification(&mut self, method: &str, params: Option<Value>) -> Result<(), McpError> {
        let request = JsonRpcRequest {
            jsonrpc: "2.0".into(),
            id: None,  // notifications have no id
            method: method.into(),
            params,
        };
        
        let mut line = serde_json::to_string(&request)?;
        line.push('\n');
        
        self.stdin.write_all(line.as_bytes()).await?;
        self.stdin.flush().await?;
        Ok(())
    }
    
    pub async fn shutdown(&mut self) {
        let _ = self.child.kill().await;
    }
}
```

**IMPORTANT:** Some MCP servers use the HTTP-style `Content-Length` header framing instead of newline-delimited JSON. Check the MCP spec — the official stdio transport uses `Content-Length: N\r\n\r\n{json}` framing (like LSP). Your implementation MUST handle this:

```
Content-Length: 123\r\n
\r\n
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{...}}
```

Read from stdout by: parse `Content-Length` header → read exactly N bytes → parse as JSON. This is critical — newline-delimited will NOT work with most MCP servers.

#### `src/mcp/manager.rs` — McpManager

```rust
pub struct McpManager {
    servers: HashMap<String, McpServer>,
}

struct McpServer {
    name: String,
    transport: StdioTransport,  // or HttpTransport later
    tools: Vec<McpToolDefinition>,
}

impl McpManager {
    pub async fn from_config(config: &McpConfig) -> Self {
        let mut servers = HashMap::new();
        
        for (name, server_config) in &config.servers {
            if !server_config.enabled {
                continue;
            }
            
            match server_config.transport {
                McpTransport::Stdio => {
                    let command = match &server_config.command {
                        Some(cmd) => cmd,
                        None => {
                            tracing::warn!("MCP server {name} missing command, skipping");
                            continue;
                        }
                    };
                    
                    match Self::init_stdio_server(name, command, &server_config.args, &server_config.env).await {
                        Ok(server) => { servers.insert(name.clone(), server); }
                        Err(e) => {
                            tracing::warn!("MCP server {name} failed to initialize: {e}");
                            // Continue — other servers still work
                        }
                    }
                }
                McpTransport::Http => {
                    // US-014 adds this
                    tracing::warn!("MCP HTTP transport not yet implemented for server {name}");
                }
            }
        }
        
        Self { servers }
    }
    
    async fn init_stdio_server(
        name: &str,
        command: &str,
        args: &[String],
        env: &HashMap<String, String>,
    ) -> Result<McpServer, McpError> {
        let mut transport = StdioTransport::spawn(command, args, env).await?;
        
        // 1. Initialize
        let init_params = serde_json::json!({
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": {
                "name": "zeroclaw",
                "version": "0.1.0"
            }
        });
        let _init_result = transport.send_request("initialize", Some(init_params)).await?;
        
        // 2. Send initialized notification
        transport.send_notification("notifications/initialized", None).await?;
        
        // 3. List tools
        let tools_result = transport.send_request("tools/list", None).await?;
        let tools: Vec<McpToolDefinition> = serde_json::from_value(
            tools_result.get("tools").cloned().unwrap_or(Value::Array(vec![]))
        )?;
        
        tracing::info!("MCP server {name} initialized with {} tools", tools.len());
        
        Ok(McpServer {
            name: name.to_string(),
            transport,
            tools,
        })
    }
    
    /// Get all MCP tools as ZeroClaw ToolDefinitions, prefixed with server name
    pub fn tool_definitions(&self) -> Vec<ToolDefinition> {
        // Convert McpToolDefinition → ZeroClaw's ToolDefinition
        // Prefix names: server "github", tool "create_issue" → "github_create_issue"
        // SEE BELOW for how to map to ZeroClaw's exact ToolDefinition format
        todo!("Examine src/tools/mod.rs for the exact ToolDefinition struct")
    }
    
    /// Call a tool by its prefixed name
    pub async fn call_tool(&mut self, prefixed_name: &str, arguments: Value) -> Result<ToolResult, McpError> {
        // Parse "github_create_issue" → server "github", tool "create_issue"
        // Find the server, call tools/call via transport
        let (server_name, tool_name) = Self::parse_prefixed_name(prefixed_name)?;
        
        let server = self.servers.get_mut(&server_name)
            .ok_or(McpError::ServerNotFound(server_name))?;
        
        let params = serde_json::json!({
            "name": tool_name,
            "arguments": arguments,
        });
        
        let result = server.transport.send_request("tools/call", Some(params)).await?;
        let mcp_result: McpToolResult = serde_json::from_value(result)?;
        
        // Convert McpToolResult → ZeroClaw ToolResult
        let output = mcp_result.content.iter()
            .filter_map(|c| c.text.as_deref())
            .collect::<Vec<_>>()
            .join("\n");
        
        // Truncate to 100KB
        let output = if output.len() > 100_000 {
            format!("{}...\n[truncated to 100KB]", &output[..100_000])
        } else {
            output
        };
        
        Ok(ToolResult { output, is_error: mcp_result.is_error })
    }
    
    pub async fn shutdown(&mut self) {
        for (_, server) in &mut self.servers {
            server.transport.shutdown().await;
        }
    }
}
```

**Tests:** Write unit tests using a mock stdio process. You can create a simple script that responds to JSON-RPC on stdin/stdout, or mock at the transport layer.

### US-014: MCP HTTP/SSE Transport

**Extend `src/mcp/transport.rs`**

The HTTP/SSE transport:
1. Opens an SSE connection to `{url}/sse` for server→client messages
2. Sends JSON-RPC requests via `POST {url}/message` 
3. The SSE stream delivers responses keyed by request ID

Use `reqwest` for HTTP (already in Cargo.toml for provider HTTP calls — check). If not present, add `reqwest = { version = "0.12", features = ["json", "stream"] }`.

For SSE, use `eventsource-stream` or manually parse the SSE format from the reqwest streaming response.

**Retry logic:** 3 attempts with 1s/2s/4s exponential backoff on connection failure.

Add the HTTP transport variant to `McpManager::from_config()`.

### US-015: Expose MCP Tools to Agent Loop

**File to modify:** `src/agent/loop_.rs`

This is the integration point. You need to:

1. **At agent startup:** Create `McpManager::from_config(&config.mcp)` 
2. **When building tool definitions:** Merge built-in tools + MCP tools
3. **When dispatching tool calls:** Check if the tool name is an MCP tool (prefixed with server name), if so route to `McpManager::call_tool()`, otherwise route to built-in tool executor
4. **On agent exit:** Call `McpManager::shutdown()`

**CRITICAL: Examine how the existing code works before modifying.** The agent loop likely does something like:

```rust
// Pseudocode of what the loop probably looks like (READ THE ACTUAL CODE)
let tools = collect_builtin_tools(&config);
let tool_defs = tools.iter().map(|t| t.definition()).collect();

loop {
    let response = provider.chat_with_history(messages, tool_defs).await?;
    
    if let Some(tool_call) = response.tool_call {
        let result = execute_tool(&tools, &tool_call).await?;
        messages.push(tool_result_message(result));
    } else {
        return response.content;
    }
}
```

You modify this to:

```rust
let builtin_tools = collect_builtin_tools(&config);
let mcp_manager = McpManager::from_config(&config.mcp).await;
let mcp_tool_defs = mcp_manager.tool_definitions();

let all_tool_defs = builtin_tools.definitions()
    .chain(mcp_tool_defs.iter())
    .collect();

loop {
    let response = provider.chat_with_history(messages, all_tool_defs).await?;
    
    if let Some(tool_call) = response.tool_call {
        let result = if mcp_manager.is_mcp_tool(&tool_call.name) {
            mcp_manager.call_tool(&tool_call.name, tool_call.arguments).await?
        } else {
            execute_builtin_tool(&builtin_tools, &tool_call).await?
        };
        messages.push(tool_result_message(result));
    } else {
        break response.content;
    }
}

mcp_manager.shutdown().await;
```

**Security filtering:** Before exposing MCP tools, filter out any that could bypass ZeroClaw's security:
- Skip tools with names containing `file`, `write`, `exec`, `shell` if they come from untrusted servers
- Or simpler: just expose all MCP tools but document the risk (MCP servers are user-configured, so the user trusts them)

---

## Dependencies You May Need

Check `Cargo.toml` for what's already available:

| Crate | Likely present? | Used for |
|-------|----------------|----------|
| `serde`, `serde_json` | ✅ Yes | JSON serialization |
| `tokio` | ✅ Yes (async runtime) | Async process spawn, I/O |
| `tracing` | ✅ Yes | Logging |
| `reqwest` | ✅ Probably | HTTP client (for HTTP/SSE transport) |
| `toml` | ✅ Yes | Config parsing |

You may need to add:
- Nothing if `reqwest` with streaming is already present
- `eventsource-stream` for SSE parsing (or implement manually — it's simple)

**Keep deps minimal.** ZeroClaw optimizes for binary size. Don't add crates for convenience.

---

## Execution Order

1. **US-012** first — config schema. Small, self-contained, everything else depends on it.
2. **US-013** next — stdio transport + manager. This is the largest story. Test with a mock process.
3. **US-014** — HTTP/SSE transport. Extends transport.rs, reuses manager.
4. **US-015** last — agent loop integration. Requires understanding the existing loop code deeply.

---

## Commit and Submodule Workflow

Since this code lives in the `MyAiAd/zeroclaw` fork (a submodule of MyVA):

```bash
# 1. Work in the submodule
cd /home/sage/Code/MyVA/services/zeroclaw/

# 2. Create a branch
git checkout -b feat/mcp-bridge

# 3. Make changes, test
cargo test
cargo clippy -- -D warnings
cargo fmt

# 4. Commit (conventional commits)
git add src/mcp/ src/config/schema.rs src/agent/loop_.rs Cargo.toml
git commit -m "feat(mcp): add MCP client support with stdio and HTTP transports"

# 5. Push to fork
git push origin feat/mcp-bridge

# 6. Update submodule pointer in parent repo
cd /home/sage/Code/MyVA/
git add services/zeroclaw
git commit -m "chore: update zeroclaw submodule with MCP bridge"
```

---

## Verification

```bash
# In the submodule directory
cd services/zeroclaw/

# Must all pass
cargo test
cargo clippy -- -D warnings
cargo fmt -- --check

# Build the binary
cargo build --release
ls -lh target/release/zeroclaw  # Should still be ~3-4MB

# Test MCP with a real server (e.g., the filesystem MCP server)
echo '[mcp.servers.filesystem]
transport = "stdio"
command = "npx"
args = ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]' >> ~/.zeroclaw/config.toml

./target/release/zeroclaw agent -m "List the files in /tmp using the filesystem tool"
# Should invoke the MCP filesystem server and return results
```

---

## Common Pitfalls

1. **MCP uses Content-Length framing, not newline-delimited JSON.** The stdio transport MUST parse `Content-Length: N\r\n\r\n` headers. This is the #1 thing people get wrong. See the [MCP spec](https://spec.modelcontextprotocol.io/specification/basic/transports/#stdio).

2. **Don't panic in the runtime path.** All MCP errors should be `Result<T, McpError>` — never `unwrap()` or `expect()` on transport I/O. If an MCP server crashes mid-session, log a warning and continue with built-in tools only.

3. **Tool name collisions.** Prefix ALL MCP tool names with `{server_name}_`. If server "github" has tool "create_issue", expose it as "github_create_issue". This prevents collisions with built-in tools.

4. **Output size.** MCP tool results can be huge (entire file contents, API responses). Truncate to 100KB before returning to the agent loop, or the LLM context window will overflow.

5. **Process lifecycle.** Stdio MCP servers must be spawned ONCE at agent startup and killed on exit. Don't respawn per tool call — the initialization handshake is expensive and servers maintain state.

6. **The agent loop file is the riskiest edit.** `src/agent/loop_.rs` is the core of ZeroClaw. Make surgical changes. Don't restructure the loop — just add MCP tool collection and dispatch alongside the existing built-in tool logic.

7. **Check what `ToolDefinition` actually looks like.** Don't assume — read `src/tools/mod.rs`. The struct may have fields beyond name/description/schema (e.g., `category`, `requires_confirmation`, etc.). Your MCP tools must match this exactly.

8. **serde_json::Value for tool arguments.** MCP tool arguments are arbitrary JSON. Pass them through as `Value` — don't try to deserialize into typed structs.

---

# Telegram `channel doctor` — What's Actually Blocking

The LLM implementing US-017 has configured `[channels_config.telegram]` in config.toml with the token from `.env.local`. The remaining issue is that `zeroclaw channel doctor` needs to reach the Telegram Bot API to verify the webhook.

## What `channel doctor` does

From ZeroClaw's README, `channel doctor` performs a health check on each configured channel. For Telegram, this means:
1. Reading the bot token from config
2. Calling `https://api.telegram.org/bot{token}/getMe` to verify the token is valid
3. Optionally checking webhook status via `getWebhookInfo`

## What you need to do

1. **Start the container:** `docker compose up zeroclaw-agent`
2. **Verify network access:** The container needs outbound HTTPS to `api.telegram.org`. Check that DNS resolves and port 443 is reachable:
   ```bash
   docker exec zeroclaw-agent curl -s https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe
   ```
3. **Run channel doctor:**
   ```bash
   docker exec zeroclaw-agent zeroclaw channel doctor
   ```
4. **If Telegram shows healthy:** Done. The config is correct.
5. **If it fails with auth errors:** The token is wrong or expired. Regenerate via @BotFather.

## Telegram allowlist setup

ZeroClaw's Telegram allowlist uses usernames (without @) or numeric user IDs. The recommended flow from the README:

1. Set `allowed_users = []` (deny all) initially
2. Start the daemon: `docker exec zeroclaw-agent zeroclaw daemon`
3. Send a message to the bot from your Telegram account
4. Check logs — ZeroClaw will log: `ignoring message from unauthorized user: <identity>`
5. Add that identity to the allowlist: `zeroclaw channel bind-telegram <identity>`
6. Or add it directly to config.toml: `allowed_users = ["your_username"]`

## Gateway mode and concurrent docker exec

ZeroClaw's daemon mode handles Telegram polling/webhooks. It runs concurrently with `docker exec zeroclaw agent -m` calls from MyVA. They share the same binary and config but operate independently — daemon handles channels, exec handles one-shot messages. The SQLite memory is shared (same HOME dir for daemon), so the agent has context across both channels.

**Potential issue:** If the daemon is running and you also do `docker exec ... agent -m`, both are reading/writing the same SQLite database. ZeroClaw should handle this (SQLite supports concurrent readers), but if you see locking errors, ensure the daemon and exec use WAL mode (`PRAGMA journal_mode=WAL`). This is likely already the case.
