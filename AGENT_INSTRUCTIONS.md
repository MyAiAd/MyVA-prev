# PicoClaw Corrections & MCP Build — Instructions for Agent

You are building MCP (Model Context Protocol) client support into a PicoClaw fork, and fixing incorrect integration assumptions from an earlier PRD. PicoClaw is a Go-based AI agent runtime that lives as a git submodule inside a Next.js app called MyVA.

## How to work

You will execute user stories **one at a time, in priority order**. Each story is a small, focused unit of work. Do not skip ahead. Do not combine stories.

For each story:

1. **Read the story** from `/home/sage/Code/MyVA/prd-picoclaw-corrections-and-mcp.json` and if you need to, consult `/home/sage/Code/MyVA/prd-picoclaw-corrections-and-mcp.md`
2. **Implement exactly what the acceptance criteria say.** Do not add extra features. Do not refactor unrelated code. Do not "improve" things outside the story's scope.
3. **Verify every acceptance criterion.** If it says "go build ./... passes", run `go build ./...` and confirm. If it says "Typecheck passes", run the appropriate check. If it says "docker exec ... returns a response", run it.
4. **Commit after each story.** Use the format: `git commit -m "US-XXX: [story title]"`
5. **Move to the next story only after the current one fully passes.**

## Key context you need to know

### Repository structure
```
/home/sage/Code/MyVA/                    # Next.js 14 app (the "spine")
├── services/picoclaw/                   # Git submodule — PicoClaw Go codebase
│   ├── cmd/picoclaw/main.go            # Entry point (gateway + agent commands)
│   ├── pkg/tools/                       # Built-in tools (ReadFile, Exec, etc.)
│   ├── pkg/config/config.go            # Config parsing
│   ├── pkg/channels/                    # Telegram, Discord channel implementations
│   ├── config/config.example.json      # Template config
│   ├── docker-compose.yml              # PicoClaw's own compose
│   ├── Dockerfile                       # PicoClaw's own Dockerfile
│   ├── go.mod / go.sum                 # Go dependencies
│   └── workspace/                       # Runtime data (sessions, skills, memory)
│       ├── sessions/                    # Conversation history JSON files
│       └── skills/                      # Skill markdown files
├── services/ralphy/                     # Git submodule — Ralphy coding agent
├── lib/picoclaw-client.ts              # TypeScript client (stories US-084-v2)
├── docker-compose.yml                   # Top-level orchestration (story US-095-v2)
└── prd-picoclaw-corrections-and-mcp.*  # This PRD (json + md)
```

### What PicoClaw is
PicoClaw is a lightweight Go AI agent. It has two modes:
- **Gateway mode**: `picoclaw gateway` — persistent service that listens on Telegram/Discord channels
- **Agent mode**: `picoclaw agent -m "message" --session "key"` — one-shot message processing

The gateway does **NOT** expose an HTTP/REST API for chat. Next.js talks to it via `docker exec` into the running container.

### PicoClaw's existing extensibility
- **Tools**: Built-in Go functions (ReadFile, WriteFile, Exec, WebSearch, etc.) in `pkg/tools/`. Compiled into the binary.
- **Skills**: Markdown files in `workspace/skills/`. Each skill has a `SKILL.md` that the agent reads. The agent uses built-in tools (usually Exec) to perform the skill's actions.

### What you are adding: MCP client support
MCP (Model Context Protocol) is a standard for connecting AI agents to external tool servers. You are adding an MCP **client** to PicoClaw so it can:
1. Connect to MCP servers (via stdio subprocess or HTTP)
2. Discover what tools they offer (`tools/list`)
3. Call those tools when the LLM requests them (`tools/call`)
4. Return results back to the LLM conversation

Use the **official Go MCP SDK**: `github.com/modelcontextprotocol/go-sdk/mcp`

### What NOT to do
- Do NOT modify PicoClaw's existing tools, skills, or channel systems. MCP is additive.
- Do NOT create an HTTP proxy route for PicoClaw. It's accessed via docker exec.
- Do NOT use Redis for PicoClaw. Redis is only for the Ralphy job queue (a separate system).
- Do NOT write MCP server code. You are building the client side only.
- Do NOT refactor PicoClaw's codebase. Keep changes minimal and isolated.

## Story execution order

The stories are ordered by dependency. Execute them in priority order (1 through 13):

| Priority | ID | Title | Type |
|----------|-----|-------|------|
| 1 | US-083-v2 | Configure and deploy PicoClaw container | Config/ops |
| 2 | US-084-v2 | PicoClaw client using docker exec | TypeScript |
| 3 | US-088-v2 | Ralphy build queue skill as SKILL.md | Markdown |
| 4 | US-089-v2 | Configure PicoClaw Telegram bot | Config/ops |
| 5 | US-095-v2 | Platform docker-compose orchestration | Docker/ops |
| 6 | US-096-v2 | Nginx reverse proxy without PicoClaw route | Config/ops |
| 7 | US-MCP-001 | Add Go MCP SDK dependency | Go |
| 8 | US-MCP-002 | MCP server configuration in config.json | Go |
| 9 | US-MCP-003 | MCP client manager — connect, discover, call | Go |
| 10 | US-MCP-004 | Bridge MCP tools into PicoClaw ToolRegistry | Go |
| 11 | US-MCP-005 | Initialize MCP on gateway and agent startup | Go |
| 12 | US-MCP-006 | End-to-end MCP tool usage in agent conversation | Go/test |
| 13 | US-MCP-007 | MCP setup documentation and docker-compose sidecar | Docs |

Stories 1–6 are corrections to integration assumptions. Stories 7–13 are the MCP build.

## Per-story verification checklist

After implementing each story, verify:
- [ ] Every acceptance criterion from the JSON is satisfied
- [ ] `go build ./...` passes (for Go stories in services/picoclaw/)
- [ ] `go test ./...` passes (for Go stories that add tests)
- [ ] No unrelated files were modified
- [ ] Changes committed with proper message format

## Important Go details for MCP stories

The MCP code lives in one new package plus minimal wiring:

```
services/picoclaw/pkg/tools/mcp/
├── manager.go       # MCPManager: connect, disconnect, discover, call
├── bridge.go        # RegisterMCPTools: bridge MCP into ToolRegistry
└── manager_test.go  # Tests with in-memory MCP transport
```

Modified existing files (minimal changes):
- `pkg/config/config.go` — add `MCPConfig` struct parsing
- `cmd/picoclaw/main.go` — ~20 lines in `gatewayCmd()`, ~15 lines in `agentCmd()` to init MCP
- `go.mod` / `go.sum` — add SDK dependency

The official Go MCP SDK patterns you'll use:
```go
import "github.com/modelcontextprotocol/go-sdk/mcp"

// Stdio transport (launches subprocess)
transport := &mcp.CommandTransport{Command: exec.Command("npx", "-y", "@anthropic/mcp-fs", "/path")}

// HTTP transport
transport := mcp.NewStreamableClientTransport("https://mcp.example.com/sse", nil)

// Connect
client := mcp.NewClient(&mcp.Implementation{Name: "picoclaw", Version: "v1.0.0"}, nil)
session, err := client.Connect(ctx, transport, nil)

// Discover tools
tools, err := session.ListTools(ctx, nil)

// Call a tool
result, err := session.CallTool(ctx, &mcp.CallToolParams{
    Name: "tool_name",
    Arguments: map[string]any{"key": "value"},
})
```

## Start

Begin with story US-083-v2 (priority 1). Read it from the JSON file. Implement it. Verify it. Commit. Move to priority 2.
