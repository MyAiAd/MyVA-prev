# Project Cleanup & n8n Integration Execution Guide

---

## Part 1: Project Files — What to Delete, Keep, and Add

### DELETE (completed work, no longer needed as active project knowledge)

| File | Reason |
|---|---|
| `prd__3_.json` | The 98-story MyVA platform PRD. All stories completed. Archive locally but remove from project. |
| `prd-life-wheel.md` | Life Wheel PRD. All stories completed. Archive locally. |
| `prd-myva-platform.md` | MyVA platform PRD (markdown version). Completed. Archive locally. |
| `prd-whisper.json` | Whisper STT PRD. All 20/20 stories passed. Completed. Archive locally. |
| `wheel.png` | Life Wheel reference image. Feature is built. No longer needed as project context. |

### KEEP (still actively relevant)

| File | Reason |
|---|---|
| `ZEROCLAW_INTEGRATION.md` | **Keep.** Active reference for how ZeroClaw connects to MyVA. Needed for n8n integration work. |
| `ZEROCLAW_CONFIG_MAPPING.md` | **Keep.** Active reference for config/env var mapping. Needed for ZEROCLAW_MCP_SERVERS injection. |
| `PRD_MODEL_SWITCHING.md` | **Keep.** Model switching is implemented but this doc has architectural context for the MCP tool layer that's relevant to how n8n tools will appear alongside native tools. |

### ADD (new files for n8n integration phase)

| File | Source |
|---|---|
| `prd-n8n-integration.json` | The 30-story Ralph JSON — output from this conversation |
| `prd-n8n-integration.md` | The narrative PRD with architecture, decisions, and open questions |

### How to do it in Claude Projects

1. Go to your Claude Project
2. Remove these 5 files from Project Knowledge: `prd__3_.json`, `prd-life-wheel.md`, `prd-myva-platform.md`, `prd-whisper.json`, `wheel.png`
3. Upload these 2 new files to Project Knowledge: `prd-n8n-integration.json`, `prd-n8n-integration.md`
4. Keep the 3 existing files: `ZEROCLAW_INTEGRATION.md`, `ZEROCLAW_CONFIG_MAPPING.md`, `PRD_MODEL_SWITCHING.md`

**Recommended:** Before deleting, download all 5 completed files to a local `archive/completed-2026-02/` folder for reference.

---

## Part 2: Execution Instructions for Non-Ralph LLM

The following instructions are designed to be given to any capable coding LLM (Claude, GPT-4, Codex, etc.) to execute the n8n integration stories sequentially. Each story is self-contained with clear acceptance criteria.

---

### Context Document (Give This to the LLM First)

```
# MyVA n8n Integration — Execution Context

## What Is MyVA
MyVA is a voice-enabled AI personal assistant platform. It uses:
- **ZeroClaw** (Rust binary): The AI agent runtime. Runs in Docker. Processes user
  messages, calls tools, maintains memory. No HTTP API — accessed via `docker exec`.
- **Next.js**: Web app and API routes. Handles auth, UI, settings.
- **Supabase**: PostgreSQL database with Row-Level Security. Supabase Vault for
  encrypted secret storage (API keys, OAuth tokens).
- **Docker Compose**: All services orchestrated together on a single Hetzner server
  (4 vCPU, 16GB RAM).

## How ZeroClaw Works
- Users send messages via Telegram or web chat
- Next.js API route receives message, calls `docker exec` into the ZeroClaw container
- ZeroClaw processes message with LLM, can call tools (shell, file, memory, http, MCP)
- Response returned via stdout
- Per-user isolation: each user gets their own HOME directory in /state/<sessionKey>/
- Config (API keys, model, provider) written to per-user config.toml during bootstrap

## How ZeroClaw Connects to MCP Servers
ZeroClaw has native MCP support. Pass MCP server config as env var on docker exec:
```bash
docker exec \
  -e HOME=/state/web:project_abc_12345678 \
  -e PROVIDER=openrouter \
  -e ZEROCLAW_MODEL=anthropic/claude-sonnet-4 \
  -e ZEROCLAW_MCP_SERVERS='{"servers":{"n8n":{"transport":"sse","url":"http://n8n:5678/mcp/abc123","enabled":true}}}' \
  zeroclaw-agent \
  zeroclaw agent -m "send an email to john about tomorrow"
```
ZeroClaw discovers tools from the MCP server automatically. The LLM sees them
as callable tools alongside built-in ones (shell, file_read, etc).

## Supabase Vault Pattern
Existing helper functions:
- `storeApiKey(userId, key)` — stores encrypted in Vault
- `getApiKey(userId)` — retrieves and decrypts
- Secret naming: `{type}_{user_id}` (e.g., `openrouter_key_abc123`)

## Key Files
- `lib/zeroclaw-client.ts` — ZeroClawClient class, bootstrapProjectHome(), docker exec
- `app/api/agent/chat/route.ts` — Main chat API route
- `docker-compose.yml` — Service orchestration
- `.env` — Environment variables

## What n8n Is
n8n is an open-source workflow automation platform. It runs as a Docker service.
Workflows are visual pipelines of nodes (triggers, actions, logic). n8n has a
native MCP Server feature that exposes workflows as tools that AI agents can call.

## The Architecture We're Building
- n8n runs alongside ZeroClaw in Docker
- n8n exposes 13 workflows as MCP tools (email, calendar, contacts, content, images, video, social posting, docs)
- ZeroClaw discovers these tools via MCP and calls them when users ask
- Per-tenant credentials: when customer connects Google/HubSpot/etc in MyVA Settings,
  we store tokens in Supabase Vault AND create matching n8n credentials via n8n REST API
- n8n workflows use these dynamically-provisioned credentials
- For proactive events: Gmail Push (Pub/Sub) and Calendar Push (webhook channels) 
  send to n8n webhook → n8n calls MyVA API → ZeroClaw notifies user

## Credential Strategy (Path B)
We do NOT refactor n8n workflows to use raw HTTP calls. Instead:
1. Customer connects Google in Settings → OAuth flow → refresh token
2. Refresh token stored in Supabase Vault
3. MyVA calls n8n REST API to create a gmailOAuth2 credential in n8n's store
   for this specific user (named gmail_{userId_first8chars})
4. n8n workflow uses this credential natively — no workflow changes needed
5. Same pattern for Calendar, Drive, HubSpot, etc.

## Existing n8n Workflows
We have 14 pre-built n8n workflows (JSON files). They currently use hardcoded
personal credentials. The job is to:
1. Import them into n8n
2. Adapt triggers for MCP compatibility
3. Add user_id parameter handling
4. Add credential lookup/provisioning step
5. Remove Telegram delivery (ZeroClaw handles delivery)
6. Enable MCP access with good descriptions
```

---

### Story Execution Template (Give This With Each Story)

```
# Story Execution Instructions

Execute the following user story. Work within the existing codebase.

## Rules
1. Make the MINIMUM changes needed to satisfy acceptance criteria
2. Do NOT refactor unrelated code
3. Do NOT add features beyond what's specified
4. Run typecheck after changes: `npm run typecheck` or `npx tsc --noEmit`
5. If a criterion says "Verify in browser" — navigate to the page and confirm visually
6. If you're unsure about existing code patterns, READ the existing files first
   before writing new code. Match the patterns already in use.

## Story
[PASTE THE SPECIFIC STORY FROM prd-n8n-integration.json HERE]

## Available Context
- ZeroClaw integration docs are in ZEROCLAW_INTEGRATION.md and ZEROCLAW_CONFIG_MAPPING.md
- Existing Vault helpers are in the codebase (search for storeApiKey, getApiKey)
- Existing user_connections table schema is already in place
- Docker compose is at ./docker-compose.yml
- Environment variables are in .env

## When Done
Report:
1. Files created/modified (with brief description of changes)
2. Each acceptance criterion: PASS or FAIL with evidence
3. Any issues encountered or assumptions made
```

---

### Execution Order & Dependencies

Execute stories strictly in this order. Each story may depend on previous ones.

```
PHASE 1: INFRASTRUCTURE (do these first, in order)
  US-001: Add n8n to docker-compose.yml
  US-002: Enable n8n MCP Server
  US-003: Vault GET credential API endpoint
  US-004: Vault SET credential API endpoint  
  US-005: n8n credential provisioning helper (lib/n8n-credentials.ts)
  US-006: Wire ZeroClaw → n8n MCP in bootstrap

  ⚠️  CHECKPOINT: After US-006, verify ZeroClaw can see n8n MCP endpoint.
  Run: docker exec zeroclaw-agent zeroclaw agent -m "what tools do you have"
  You should see n8n in the tool list (even if no workflows exposed yet).

PHASE 2: WORKFLOW ADAPTATIONS (can be parallelized if using multiple agents)
  US-007: Email Agent → MCP
  US-008: Calendar Agent → MCP
  US-009: Contact Agent → MCP
  US-010: Content Creator → MCP
  US-011: Create Image → MCP
  US-012: Edit Image → MCP
  US-013: Social Post Tool → MCP
  US-014: Blog + LinkedIn Posts → MCP
  US-015: HeyGen Video → MCP
  US-016: Faceless Video → MCP
  US-017: Create Doc → MCP

  ⚠️  CHECKPOINT: After US-017, all 13 tools should be visible to ZeroClaw.
  Run: docker exec zeroclaw-agent zeroclaw agent -m "list all available tools"

PHASE 3: ORCHESTRATION SWITCHOVER
  US-018: Disable old n8n orchestrator
  US-019: Update ZeroClaw system prompt with tool routing

  ⚠️  CHECKPOINT: Test multi-step chain.
  "Send an email to John Smith about tomorrow's meeting"
  Should trigger: contact lookup → email send → confirmation.

PHASE 4: ONBOARDING UI
  US-020: Connections settings page (UI shell)
  US-021: Google OAuth flow
  US-022: HubSpot OAuth flow
  US-023: API key inputs (OpenAI, HeyGen, Tavily)
  US-024: Social media OAuth (YouTube, X, LinkedIn, Instagram)

  ⚠️  CHECKPOINT: Connect a test Google account. Verify credential appears
  in both Supabase Vault AND n8n credential store.

PHASE 5: PROACTIVE TRIGGERS
  US-025: Gmail Push via Pub/Sub
  US-026: Calendar Push via webhook channels
  US-027: Agent event API endpoint

  ⚠️  CHECKPOINT: Send a test email to connected Google account.
  Verify agent receives notification and can inform user.

PHASE 6: HARDENING
  US-028: Usage tracking table + rate limits
  US-029: Structured error handling for all workflows
  US-030: Health monitoring and alerting
```

---

### Tips for the Executing LLM

1. **For Phase 2 workflow adaptations:** The n8n workflow JSON files need to be imported
   into n8n first. Use n8n's REST API: `POST /api/v1/workflows` with the workflow JSON.
   Then modify them via the API or admin UI. The key changes per workflow are:
   - Change trigger to MCP-compatible type
   - Add `user_id` as input parameter
   - Add credential resolution step (call Vault API → ensure n8n credential exists)
   - Remove Telegram send nodes (return data to caller instead)
   - Write clear MCP description

2. **For Path B credentials:** The n8n REST API for creating credentials is:
   ```
   POST http://n8n:5678/api/v1/credentials
   Headers: X-N8N-API-KEY: {api_key}
   Body: {
     "name": "gmailOAuth2_abc12345",
     "type": "gmailOAuth2",
     "data": { /* credential-specific fields */ }
   }
   ```
   Each credential type has different required fields. Check n8n docs or inspect
   existing credentials via `GET /api/v1/credentials` to see the schema.

3. **For Google Push (US-025/026):** These require a GCP project with:
   - Pub/Sub API enabled
   - A topic created
   - A push subscription pointing to your n8n webhook URL
   - The n8n webhook URL must be publicly reachable (route through Cloudflare/nginx)
   - `gmail.users.watch()` called per user on Google connect

4. **n8n MCP exposure:** After importing a workflow, enable MCP access:
   - Via API: Update workflow settings to include MCP access flag
   - Via admin UI: Workflow menu → Settings → "Available in MCP" toggle
   - Add a clear description (this becomes the tool description the LLM sees)

5. **Testing tool calls:** The fastest way to verify a tool works end-to-end:
   ```bash
   docker exec -e HOME=/state/test_user \
     -e ZEROCLAW_MCP_SERVERS='{"servers":{"n8n":{...}}}' \
     zeroclaw-agent zeroclaw agent -m "send a test email to test@example.com"
   ```

---

## Part 3: n8n Workflow JSON Files

The executing LLM will need access to the 14 n8n workflow JSON files for import.
These are the files Sage uploaded to this conversation:

| File | Workflow |
|---|---|
| `MyAi_Personal_Assistant__3_.json` | Main orchestrator (to be retired in US-018) |
| `__Email_Agent.json` | Gmail operations |
| `__Calendar_Agent.json` | Google Calendar operations |
| `__Contact_Agent.json` | HubSpot CRM operations |
| `__Content_Creator_Agent.json` | Blog/content creation |
| `__blog-Post.json` | Full blog pipeline |
| `__linkedIn-Post.json` | LinkedIn post pipeline |
| `__create-Image.json` | AI image generation |
| `__edit-Image.json` | AI image editing |
| `__Post-tool__1_.json` | Social media router |
| `__HeyGen_tool.json` | HeyGen video creation |
| `__faceless-Video.json` | Faceless video pipeline |
| `__Create-doc.json` | Google Docs creation |
| `Articles_to_Video_Content.json` | Article→video pipeline (DEFERRED — not in current PRD) |

Place these in a `workflows/` directory accessible to the executing agent.
