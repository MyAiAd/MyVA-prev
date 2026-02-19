# PRD: n8n Integration — Agent Automation Backbone for MyVA

## Introduction

This PRD defines the integration of n8n as MyVA's automation backbone, connecting ZeroClaw (the AI agent brain) to a full suite of productivity and creative workflows: email, calendar, contacts/CRM, content creation, image generation/editing, social media posting, video creation, and document generation.

The architecture uses **n8n's native MCP Server** capability to expose workflows as tools that ZeroClaw discovers and calls automatically. For the reverse direction (event-driven triggers like "new email arrived"), n8n sends webhooks to ZeroClaw's gateway, enabling proactive agent behavior.

Sage has 14 existing n8n workflows (all active and production-tested) that form the complete suite. These currently use Sage's personal credentials and a separate Telegram bot. This PRD converts them into a multi-tenant system where each MyVA customer's credentials are injected at runtime from Supabase Vault.

**The vision:** One agent that manages your email, calendar, contacts, content, images, video, and social presence — proactively, not just reactively.

### Existing n8n Workflows (To Be Adapted)

| Workflow | Nodes | Function |
|---|---|---|
| `MyAi_Personal_Assistant` | 21 | Main orchestrator — routes to sub-agents |
| `__Email_Agent` | 12 | Gmail: send, read, search, reply, draft, label, mark unread |
| `__Calendar_Agent` | 10 | Google Calendar: create, get, update, delete events |
| `__Contact_Agent` | 15 | HubSpot: contacts, companies, deals, lists |
| `__Content_Creator_Agent` | 6 | Blog content via Tavily research + Anthropic |
| `__blog-Post` | 12 | Full blog pipeline: research → write → image → Drive → Telegram |
| `__linkedIn-Post` | 12 | LinkedIn post pipeline with image generation |
| `__create-Image` | 8 | GPT Image generation → Drive → Sheets log |
| `__edit-Image` | 7 | Image editing via OpenAI → Drive → Sheets log |
| `__Post-tool` | 10 | Social routing: YouTube, X, LinkedIn, Instagram |
| `__HeyGen_tool` | 13 | AI avatar video creation with script writing |
| `__faceless-Video` | 24 | Faceless video: images → audio → render → Drive |
| `__Create-doc` | 5 | Google Docs creation from content |
| `Articles_to_Video_Content` | 37 | Hacker News → analysis → video → multi-platform post |

---

## Goals

- Expose all 14 n8n workflows to ZeroClaw via n8n's MCP Server so the agent can call them as tools
- Replace hardcoded personal credentials with per-tenant credential injection from Supabase Vault
- Enable proactive agent behavior via n8n trigger workflows that push events to ZeroClaw's gateway
- Run n8n as a Docker service alongside ZeroClaw on the existing Hetzner server (4 vCPU, 16GB RAM)
- Provide onboarding UI for customers to connect their Google, HubSpot, social, and AI accounts
- Maintain the existing n8n workflows' architecture (orchestrator + sub-agent pattern) while making them multi-tenant

---

## Architecture

```
Customer (Telegram / Web / Voice)
        ↕
    ZeroClaw (agent brain, Rust)
        ↕ MCP protocol (SSE)
    n8n MCP Server (exposes workflows as tools)
        ↕ executes workflows
    n8n Workflows (email, calendar, images, video, etc.)
        ↕ authenticated API calls
    Google / HubSpot / OpenAI / HeyGen / YouTube / X / etc.

    ── Reverse direction (proactive) ──
    n8n Trigger Workflows (new email, calendar change)
        → webhook POST to ZeroClaw gateway
        → agent processes event, decides action
        → agent calls n8n tools to respond
```

### Credential Flow (Per-Tenant)

```
1. Customer connects Google account via MyVA onboarding
2. OAuth tokens stored in Supabase Vault: google_refresh_{user_id}
3. When ZeroClaw calls n8n MCP tool, user_id is passed as context
4. n8n workflow receives user_id → calls Supabase Vault API → retrieves creds
5. n8n uses those creds for the Google/HubSpot/etc API call
6. Tokens refreshed automatically by n8n, new tokens written back to Vault
```

---

## User Stories

### Phase 1: Infrastructure (n8n + MCP Bridge)

#### US-001: Deploy n8n Docker service
**Description:** As a developer, I need n8n running as a Docker service alongside ZeroClaw on Hetzner.

**Acceptance Criteria:**
- [ ] `docker-compose.yml` includes n8n service with persistent volume for data
- [ ] n8n accessible on internal Docker network (NOT publicly exposed)
- [ ] n8n configured with `N8N_ENCRYPTION_KEY` from env
- [ ] n8n uses PostgreSQL (Supabase or dedicated) as execution backend, NOT SQLite
- [ ] Memory usage under 512MB at idle
- [ ] Health check: `curl http://n8n:5678/healthz` returns 200
- [ ] n8n admin UI accessible via Tailscale/Cloudflare tunnel for Sage only
- [ ] Typecheck passes (MyVA docker-compose changes)

#### US-002: Enable n8n MCP Server and expose workflow endpoints
**Description:** As a developer, I need n8n's MCP Server feature enabled so workflows can be discovered by ZeroClaw.

**Acceptance Criteria:**
- [ ] MCP access enabled in n8n instance settings
- [ ] Authentication configured: Bearer token auth for MCP connections
- [ ] MCP bearer token stored in environment variable `N8N_MCP_TOKEN`
- [ ] MCP SSE endpoint available at `http://n8n:5678/mcp/{path}`
- [ ] Test: MCP client can connect and list available tools
- [ ] Document the MCP endpoint URL and auth method

#### US-003: Wire ZeroClaw to n8n MCP Server
**Description:** As a developer, I need ZeroClaw to connect to n8n's MCP Server so the agent sees n8n workflows as callable tools.

**Acceptance Criteria:**
- [ ] MyVA config bootstrap (`ZeroClawClient.bootstrapProjectHome()`) injects `ZEROCLAW_MCP_SERVERS` env var pointing to n8n MCP endpoint
- [ ] MCP server config JSON format: `{"servers":{"n8n":{"transport":"sse","url":"http://n8n:5678/mcp/{path}","headers":{"Authorization":"Bearer {token}"}}}}`
- [ ] ZeroClaw agent can discover n8n tools (verify with `zeroclaw agent -m "list your tools"`)
- [ ] ZeroClaw agent can call an n8n tool and receive response
- [ ] MCP connection survives n8n restarts (ZeroClaw reconnects automatically)
- [ ] Typecheck passes

#### US-004: Create Supabase Vault helper functions for n8n credential retrieval
**Description:** As a developer, I need an API endpoint that n8n can call to retrieve per-tenant credentials from Supabase Vault.

**Acceptance Criteria:**
- [ ] Next.js API route: `POST /api/internal/vault/get-credential`
- [ ] Accepts: `{ user_id, credential_type }` where type is one of: `google_refresh`, `google_access`, `hubspot_token`, `openai_key`, `heygen_key`, `twitter_token`, `linkedin_token`, `instagram_token`, `youtube_token`
- [ ] Returns decrypted credential value from Supabase Vault
- [ ] Endpoint is internal-only: only accessible from Docker network (verify via nginx/middleware)
- [ ] Auth: requires internal service token (shared secret between n8n and MyVA)
- [ ] Rate limited: 100 requests/minute per user_id
- [ ] Credentials never logged
- [ ] Typecheck passes

#### US-005: Create Supabase Vault helper for n8n credential storage (token refresh)
**Description:** As a developer, I need an API endpoint that n8n can call to store refreshed tokens back to Supabase Vault.

**Acceptance Criteria:**
- [ ] Next.js API route: `POST /api/internal/vault/set-credential`
- [ ] Accepts: `{ user_id, credential_type, value }`
- [ ] Stores encrypted value in Supabase Vault using existing `storeApiKey()` pattern
- [ ] Endpoint is internal-only (Docker network)
- [ ] Auth: internal service token
- [ ] Typecheck passes

---

### Phase 2: Adapt Core Productivity Workflows (Multi-Tenant)

#### US-006: Refactor `__Email_Agent` workflow for multi-tenant credentials
**Description:** As a developer, I need the Email Agent workflow to use per-tenant Gmail credentials instead of Sage's personal account.

**Acceptance Criteria:**
- [ ] Workflow receives `user_id` parameter from MCP tool call
- [ ] First node: HTTP Request to `/api/internal/vault/get-credential` with `user_id` + `google_refresh`
- [ ] Gmail nodes use credential retrieved at runtime (n8n Header Auth or custom auth)
- [ ] All 7 email operations work: send, read, search, reply, draft, label, mark unread
- [ ] System prompt updated: signs off with user's name (from user profile), not "Sage"
- [ ] Workflow registered in n8n MCP with clear tool descriptions
- [ ] Test: ZeroClaw can call "send email" with a test user's credentials

#### US-007: Refactor `__Calendar_Agent` workflow for multi-tenant credentials
**Description:** As a developer, I need the Calendar Agent to use per-tenant Google Calendar credentials.

**Acceptance Criteria:**
- [ ] Workflow receives `user_id` parameter
- [ ] Retrieves Google OAuth token from Vault
- [ ] All 5 calendar operations work: create event, create with attendee, get events, update, delete
- [ ] Calendar ID dynamically set from user's primary calendar (not hardcoded `sage@myai.ad`)
- [ ] Workflow registered in n8n MCP
- [ ] Test: ZeroClaw can call "create calendar event" for a test user

#### US-008: Refactor `__Contact_Agent` workflow for multi-tenant credentials
**Description:** As a developer, I need the Contact Agent to use per-tenant HubSpot credentials.

**Acceptance Criteria:**
- [ ] Workflow receives `user_id` parameter
- [ ] Retrieves HubSpot API token from Vault
- [ ] All HubSpot operations work: get/create/update contacts, companies, deals, lists
- [ ] Workflow registered in n8n MCP
- [ ] Test: ZeroClaw can call "get contacts" for a test user

---

### Phase 3: Adapt Creative Workflows (Multi-Tenant)

#### US-009: Refactor `__Content_Creator_Agent` workflow for multi-tenant
**Description:** As a developer, I need the Content Creator to use per-tenant API keys for LLM and research.

**Acceptance Criteria:**
- [ ] Workflow receives `user_id` parameter
- [ ] Retrieves user's OpenRouter/Anthropic API key from Vault (or uses platform key with usage tracking)
- [ ] Tavily API key: platform-level (shared) or per-tenant if customer provides their own
- [ ] Content creation works end-to-end
- [ ] Workflow registered in n8n MCP
- [ ] Test: ZeroClaw can request blog content

#### US-010: Refactor `__create-Image` and `__edit-Image` workflows for multi-tenant
**Description:** As a developer, I need image generation/editing to use per-tenant OpenAI keys and Google Drive.

**Acceptance Criteria:**
- [ ] Both workflows receive `user_id` parameter
- [ ] Retrieve OpenAI API key from Vault for image generation
- [ ] Retrieve Google Drive OAuth token from Vault for file storage
- [ ] Google Sheets logging uses customer's sheet (or platform log sheet)
- [ ] Telegram send replaced with: return image URL/base64 to ZeroClaw (agent handles delivery)
- [ ] Both workflows registered in n8n MCP
- [ ] Test: ZeroClaw can request image creation and receive result

#### US-011: Refactor `__Post-tool` workflow for multi-tenant social posting
**Description:** As a developer, I need social media posting to use per-tenant credentials for each platform.

**Acceptance Criteria:**
- [ ] Workflow receives `user_id` + `platform` parameters
- [ ] Retrieves platform-specific OAuth tokens from Vault (YouTube, X, LinkedIn, Instagram)
- [ ] Platform router works for all 4 platforms
- [ ] Returns post URL/ID on success
- [ ] Workflow registered in n8n MCP
- [ ] Test: ZeroClaw can post to at least one platform with test credentials

#### US-012: Refactor `__blog-Post` and `__linkedIn-Post` for multi-tenant
**Description:** As a developer, I need the full blog and LinkedIn post pipelines multi-tenant.

**Acceptance Criteria:**
- [ ] Both workflows receive `user_id` parameter
- [ ] Credential retrieval for: OpenRouter (content), OpenAI (images), Google Drive, Google Sheets
- [ ] Telegram delivery replaced with return-to-agent pattern
- [ ] Both registered in n8n MCP
- [ ] Test: end-to-end blog creation through ZeroClaw

#### US-013: Refactor `__HeyGen_tool` and `__faceless-Video` for multi-tenant
**Description:** As a developer, I need video creation workflows multi-tenant.

**Acceptance Criteria:**
- [ ] Both workflows receive `user_id` parameter
- [ ] HeyGen: retrieve per-tenant HeyGen API key from Vault
- [ ] Faceless video: retrieve OpenAI key (images), OpenRouter key (script), Google Drive token
- [ ] Video delivery: return download URL to agent (agent sends to user via their channel)
- [ ] Both registered in n8n MCP
- [ ] Test: ZeroClaw can request video creation

#### US-014: Refactor `__Create-doc` for multi-tenant
**Description:** As a developer, I need document creation to use per-tenant Google Drive credentials.

**Acceptance Criteria:**
- [ ] Workflow receives `user_id` parameter
- [ ] Retrieves Google Drive + Google Sheets tokens from Vault
- [ ] Document created in customer's Drive (not Sage's)
- [ ] Registered in n8n MCP
- [ ] Test: ZeroClaw can create a document

---

### Phase 4: Remove Hardcoded Orchestrator (ZeroClaw IS the Orchestrator)

#### US-015: Retire `MyAi_Personal_Assistant` orchestrator — ZeroClaw replaces it
**Description:** As a developer, I need to recognize that ZeroClaw's agent loop replaces the n8n orchestrator workflow entirely.

**Acceptance Criteria:**
- [ ] `MyAi_Personal_Assistant` workflow disabled (kept for reference, not active)
- [ ] ZeroClaw's system prompt includes routing instructions for all n8n MCP tools
- [ ] ZeroClaw handles the "look up contact first, then send email" chaining natively (its agent loop supports multi-step tool calls)
- [ ] ZeroClaw handles voice transcription natively (via Whisper integration) — no need for n8n Telegram voice handler
- [ ] Test: user says "send an email to John about tomorrow's meeting" → ZeroClaw calls contact lookup → then email send → confirms to user
- [ ] Test: user says "create a blog post about AI trends and post it to LinkedIn" → ZeroClaw chains content creator → image gen → LinkedIn post

#### US-016: Update ZeroClaw system prompt with n8n tool routing
**Description:** As a developer, I need ZeroClaw's system prompt to understand all available n8n tools and when to use them.

**Acceptance Criteria:**
- [ ] System prompt includes tool categories and routing rules (similar to existing `MyAi_Personal_Assistant` prompt but adapted for MCP tool names)
- [ ] Prompt includes chaining rules: "For sending emails, first look up the contact, then send"
- [ ] Prompt includes current date/time injection
- [ ] Prompt is per-tenant customizable (stored in user settings, injected at bootstrap)
- [ ] Test: agent correctly routes at least 5 different request types

---

### Phase 5: Proactive Agent (Event Triggers)

#### US-017: Create n8n trigger workflow: New Email Notification
**Description:** As a developer, I need n8n to detect new emails and notify ZeroClaw so the agent can act proactively.

**Acceptance Criteria:**
- [ ] New n8n workflow with Gmail Trigger node (polling every 5 minutes)
- [ ] On new email: sends webhook POST to ZeroClaw gateway with `{ user_id, event: "new_email", summary, sender, subject }`
- [ ] ZeroClaw gateway accepts webhook and feeds into agent loop
- [ ] Agent decides: notify user, auto-draft reply, or ignore based on user preferences
- [ ] Workflow uses per-tenant Gmail credentials from Vault
- [ ] Polling interval configurable per tenant (settings page)

#### US-018: Create n8n trigger workflow: Calendar Reminder
**Description:** As a developer, I need n8n to send upcoming meeting reminders to ZeroClaw.

**Acceptance Criteria:**
- [ ] New n8n workflow polling Google Calendar every 15 minutes
- [ ] Detects events starting within the next 30 minutes
- [ ] Sends webhook to ZeroClaw: `{ user_id, event: "calendar_reminder", title, start_time, attendees }`
- [ ] Agent notifies user via their active channel (Telegram/web)
- [ ] Deduplication: same event not triggered twice
- [ ] Per-tenant credentials from Vault

#### US-019: ZeroClaw gateway webhook endpoint for n8n events
**Description:** As a developer, I need ZeroClaw's gateway to accept event webhooks from n8n.

**Acceptance Criteria:**
- [ ] MyVA API route: `POST /api/agent/event` accepts n8n webhook payloads
- [ ] Validates internal service token
- [ ] Routes to correct user's ZeroClaw session
- [ ] Triggers agent processing of the event
- [ ] Agent response delivered to user's last active channel
- [ ] Typecheck passes

---

### Phase 6: Customer Onboarding (Connect Services)

#### US-020: Settings page: "Connections" tab with service cards
**Description:** As a user, I want to see all available service connections and their status.

**Acceptance Criteria:**
- [ ] Settings → Connections tab shows cards for: Google Workspace, HubSpot, OpenAI, HeyGen, YouTube, X/Twitter, LinkedIn, Instagram
- [ ] Each card shows: service icon, name, connection status (connected/disconnected), connected email/username
- [ ] Connected cards show "Disconnect" button
- [ ] Disconnected cards show "Connect" button
- [ ] Responsive grid layout
- [ ] Typecheck passes
- [ ] Verify in browser

#### US-021: Google Workspace OAuth connection flow
**Description:** As a user, I want to connect my Google account so the agent can manage my email, calendar, and drive.

**Acceptance Criteria:**
- [ ] "Connect Google" button initiates OAuth 2.0 flow
- [ ] OAuth consent screen requests scopes: `gmail.send`, `gmail.readonly`, `gmail.modify`, `calendar.events`, `calendar.readonly`, `drive.file`, `drive.readonly`, `docs`, `sheets`
- [ ] On success: refresh token stored in Supabase Vault as `google_refresh_{user_id}`
- [ ] Access token stored as `google_access_{user_id}`
- [ ] User's Google email stored in `user_connections` table
- [ ] Connection status updates to "Connected" with email displayed
- [ ] Disconnect: revokes token with Google, removes from Vault
- [ ] Typecheck passes
- [ ] Verify in browser

#### US-022: HubSpot OAuth connection flow
**Description:** As a user, I want to connect my HubSpot account for contact/CRM management.

**Acceptance Criteria:**
- [ ] "Connect HubSpot" initiates OAuth flow
- [ ] Scopes: `crm.objects.contacts.read`, `crm.objects.contacts.write`, `crm.objects.companies.read`, `crm.objects.deals.read`
- [ ] Tokens stored in Vault as `hubspot_token_{user_id}`
- [ ] Connection status reflected on card
- [ ] Typecheck passes
- [ ] Verify in browser

#### US-023: OpenAI API key input (for image generation)
**Description:** As a user, I want to enter my OpenAI API key for image generation capabilities.

**Acceptance Criteria:**
- [ ] "Connect OpenAI" shows password-masked API key input (same pattern as existing OpenRouter key input, US-025 from original PRD)
- [ ] Key stored in Vault as `openai_key_{user_id}`
- [ ] Test connection button: calls OpenAI models endpoint to verify key
- [ ] Explanation text: "Your OpenAI key enables AI image generation and editing"
- [ ] Typecheck passes
- [ ] Verify in browser

#### US-024: Social media OAuth connections (YouTube, X, LinkedIn, Instagram)
**Description:** As a user, I want to connect my social media accounts for automated posting.

**Acceptance Criteria:**
- [ ] Each platform has its own "Connect" button with appropriate OAuth flow
- [ ] YouTube: Google OAuth with `youtube.upload` scope (can share flow with Google Workspace connection)
- [ ] X/Twitter: OAuth 2.0 with `tweet.write` scope
- [ ] LinkedIn: OAuth 2.0 with `w_member_social` scope
- [ ] Instagram: Facebook Graph API OAuth with `instagram_basic`, `instagram_content_publish`
- [ ] All tokens stored in Vault with pattern `{platform}_token_{user_id}`
- [ ] Typecheck passes
- [ ] Verify in browser

#### US-025: HeyGen API key input
**Description:** As a user, I want to enter my HeyGen API key for AI avatar video creation.

**Acceptance Criteria:**
- [ ] Password-masked API key input
- [ ] Key stored in Vault as `heygen_key_{user_id}`
- [ ] Test connection button
- [ ] Typecheck passes
- [ ] Verify in browser

---

### Phase 7: Polish and Hardening

#### US-026: n8n workflow error handling and retry logic
**Description:** As a developer, I need robust error handling so agent tool failures are graceful.

**Acceptance Criteria:**
- [ ] All n8n workflows have error handler nodes that return structured error messages (not raw stack traces)
- [ ] Credential errors return: `{ error: "google_not_connected", message: "Please connect your Google account in Settings" }`
- [ ] Rate limit errors return: `{ error: "rate_limited", message: "Too many requests, retrying in 60 seconds" }`
- [ ] n8n execution failures logged to platform monitoring
- [ ] ZeroClaw agent handles errors gracefully: informs user and suggests fix

#### US-027: Usage tracking and rate limiting per tenant
**Description:** As a developer, I need to track n8n workflow usage per tenant for billing and abuse prevention.

**Acceptance Criteria:**
- [ ] Each n8n workflow execution logs: `user_id`, `workflow_name`, `timestamp`, `duration_ms`, `status`
- [ ] Execution logs stored in Supabase table: `n8n_usage_log`
- [ ] Rate limits per tenant: 100 email operations/day, 50 calendar operations/day, 20 image generations/day, 5 video creations/day
- [ ] Rate limit exceeded: agent informs user of limit and reset time
- [ ] Admin dashboard shows usage per tenant

#### US-028: Monitoring and alerting for n8n service
**Description:** As a developer, I need n8n health monitoring integrated with platform monitoring.

**Acceptance Criteria:**
- [ ] n8n health check integrated into MyVA's `zeroclaw doctor` equivalent
- [ ] Alert (Telegram to Sage) if n8n goes down
- [ ] Alert if n8n execution failure rate exceeds 10% in any 1-hour window
- [ ] n8n execution history retained for 7 days (configurable)
- [ ] Log rotation for n8n container

---

## Functional Requirements

### Integration Architecture
- FR-1: n8n runs as a Docker service on the same Hetzner server, accessible only via Docker network
- FR-2: ZeroClaw connects to n8n via MCP protocol (SSE transport) using `ZEROCLAW_MCP_SERVERS` env var
- FR-3: n8n connects back to ZeroClaw/MyVA via internal webhook URLs for event triggers
- FR-4: All inter-service communication authenticated with shared service tokens
- FR-5: n8n admin UI accessible only via Tailscale/Cloudflare tunnel (never public)

### Credential Management
- FR-6: All customer OAuth tokens and API keys stored in Supabase Vault, never in n8n's credential store directly
- FR-7: n8n workflows retrieve credentials at runtime via internal API call to MyVA
- FR-8: Token refresh handled by n8n workflows, refreshed tokens written back to Vault
- FR-9: Credential retrieval API is internal-only (Docker network), authenticated with service token
- FR-10: Credentials never appear in n8n execution logs or ZeroClaw tool output

### Agent Behavior
- FR-11: ZeroClaw is the sole orchestrator — it decides which n8n tools to call and in what order
- FR-12: The n8n `MyAi_Personal_Assistant` orchestrator is retired; ZeroClaw replaces it
- FR-13: Multi-step operations (lookup contact → send email) handled by ZeroClaw's agent loop natively
- FR-14: Proactive events from n8n triggers are processed by ZeroClaw and delivered to user's last active channel
- FR-15: Agent system prompt customizable per tenant

### Multi-Tenancy
- FR-16: One n8n instance serves all tenants — isolation achieved via per-request credential injection
- FR-17: Each workflow execution is stateless with respect to credentials — no credential caching in n8n
- FR-18: Usage tracking per tenant for billing and rate limiting
- FR-19: Tenants can connect/disconnect services independently without affecting other tenants

---

## Non-Goals (Out of Scope)

- No n8n admin UI for customers — they interact via the agent only
- No custom workflow builder for customers — workflows are platform-provided
- No per-tenant n8n instances — single instance, credential injection
- No real-time streaming of n8n execution progress to users (agent reports completion)
- No self-hosted email (SMTP) — Gmail API only for email operations
- No WhatsApp/Signal/iMessage integration in this phase (future PRD)
- `Articles_to_Video_Content` workflow deferred to future phase (complex, 37 nodes, needs Runway/Leonardo API keys)

---

## Technical Considerations

### Resource Budget (Hetzner: 4 vCPU, 16GB RAM)

| Service | Estimated RAM | Notes |
|---|---|---|
| n8n | 300-500MB | PostgreSQL backend, steady state |
| ZeroClaw | <50MB | Rust binary, negligible |
| Next.js (MyVA) | 200-400MB | Node.js process |
| Supabase | Hosted | External service |
| Whisper/Kokoro | 1-2GB | Voice processing |
| **Total** | ~1.5-3GB | Well within 16GB |

### n8n MCP Server Limitations
- n8n MCP exposes only published workflows with supported triggers
- Each workflow must have an `executeWorkflowTrigger` or `webhook` trigger to be MCP-callable
- Workflow descriptions become tool descriptions — must be clear and specific
- MCP connection uses SSE (Server-Sent Events), which ZeroClaw supports natively

### Credential Injection Pattern
The existing n8n workflows use `gmailOAuth2`, `googleCalendarOAuth2Api`, `googleDriveOAuth2Api` credential types which expect credentials stored in n8n's credential manager. For multi-tenant, we must replace these with HTTP Request nodes that use tokens retrieved from Vault. This is the biggest refactor effort.

**Alternative approach:** Use n8n's credential API to programmatically create per-tenant credentials in n8n's store, scoped by user_id prefix. This avoids refactoring every Google node but requires n8n API calls during onboarding. Worth evaluating during US-006.

---

## Success Metrics

- Agent can successfully execute all 13 workflow types (email, calendar, contacts, content, blog, LinkedIn, image create, image edit, social post, HeyGen video, faceless video, doc create, web search) through natural language requests
- Average n8n tool call latency < 5 seconds for simple operations (send email, create event)
- Customer can connect Google Workspace in under 2 minutes from Settings
- Zero credential leakage: no tokens in logs, tool output, or error messages
- Proactive agent (email/calendar triggers) working for at least 3 test users
- n8n service uptime > 99.5% over 30-day period

---

## Open Questions

1. **n8n credential injection:** Should we refactor every Google/HubSpot node to use HTTP Request + raw tokens, OR use n8n's API to create per-tenant credentials in n8n's store? The latter is cleaner for node compatibility but stores tokens in two places (Vault + n8n).
2. **MCP tool granularity:** Should each sub-workflow be a separate MCP tool (13 tools), or should we keep the orchestrator pattern where one "personal_assistant" tool routes internally? Separate tools give the LLM more control; orchestrator reduces tool count.
3. **Platform API keys vs. customer keys:** For OpenAI image generation and Tavily search, should we offer platform-level API keys (included in subscription) or require customers to bring their own? Platform keys simplify onboarding but add cost.
4. **n8n license:** n8n Community Edition is AGPLv3. Since we're running it as a service (not distributing), this is fine. But verify with legal if selling MyVA as SaaS with n8n embedded has implications.
5. **Polling frequency for triggers:** Gmail and Calendar polling has API quota implications. Per-tenant polling at 5-minute intervals × 100 tenants = 1,200 API calls/hour per service. Need to verify Google API quotas.
