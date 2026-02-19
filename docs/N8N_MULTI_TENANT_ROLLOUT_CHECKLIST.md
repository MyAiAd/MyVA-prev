# MyVA n8n Multi-Tenant Rollout Checklist (Frozen Baseline v1)

Created: 2026-02-19  
Scope: MyVA (`/srv/MyVA` on Hetzner) + ZeroClaw + n8n + Supabase  
Branch for execution: `cursor/n8n-readiness-evaluation-8e01`

## Immutable Baseline Rule

This checklist is the **frozen source of truth** for rollout scope and order.  
Do **not** edit this file after creation.  
Track progress and story outcomes in: `progress-n8n-rollout.txt`.

---

## Execution Protocol

1. Complete stories in strict order (`N8N-US-001` -> `N8N-US-036`).
2. One story per implementation pass.
3. For each story:
   - implement minimum required changes,
   - run specified pass/fail tests,
   - commit and push,
   - update `progress-n8n-rollout.txt` only.
4. If a story fails, log failure evidence and remediation plan in progress tracker.
5. Do not mark a story passed without reproducible evidence.

---

## Phase A - Program Preflight (N8N-US-001 to N8N-US-006)

### N8N-US-001 - Freeze rollout artifacts and tracking model
- Deliverables:
  - Checklist frozen (this file).
  - Mutable tracker file created (`progress-n8n-rollout.txt`).
  - PRD aligned to this checklist created.
- Pass/Fail test:
  - All three artifacts exist and reference each other.

### N8N-US-002 - Define environment contract
- Deliverables:
  - Add `.env.example` (or equivalent template) including all required n8n/ZeroClaw/internal-token vars.
  - Document required vs optional variables and defaults.
- Pass/Fail test:
  - Fresh setup can identify missing env vars before runtime.

### N8N-US-003 - Restore quality gate tooling
- Deliverables:
  - Ensure TypeScript tooling exists in repo (`tsc --noEmit` runnable).
  - Ensure `npm run typecheck` succeeds locally/CI.
- Pass/Fail test:
  - `npm run typecheck` exits 0.

### N8N-US-004 - Lock runtime topology (Hetzner truth)
- Deliverables:
  - Document and implement final topology:
    - Next.js runtime location (PM2 host or container),
    - n8n reachability from Next.js runtime,
    - internal URL contract (`N8N_INTERNAL_URL`).
  - Eliminate ambiguous hostnames/paths.
- Pass/Fail test:
  - Next.js can reach n8n `/healthz` in deployed topology.

### N8N-US-005 - Deployment preflight checks
- Deliverables:
  - `scripts/deploy.sh` validates required env vars for n8n stack before deploy.
  - Fail-fast behavior with actionable error output.
- Pass/Fail test:
  - Deploy script aborts correctly when a required variable is missing.

### N8N-US-006 - CI/automation gate for n8n changes
- Deliverables:
  - Add CI checks for typecheck and key n8n-related lint/tests.
  - Ensure docs/scripts are validated when modified.
- Pass/Fail test:
  - CI run fails on intentional regression in n8n integration code.

---

## Phase B - Core Infrastructure (N8N-US-007 to N8N-US-011)

### N8N-US-007 - Harden n8n Docker service definition
- Deliverables:
  - Finalize `docker-compose.yml` n8n service for Postgres backend, persistent volume, resource limits, healthcheck, non-public exposure.
  - Confirm secure defaults (telemetry off, execution retention configured).
- Pass/Fail test:
  - `docker compose config` valid and runtime healthcheck reaches healthy state.

### N8N-US-008 - Integrate n8n into deploy lifecycle
- Deliverables:
  - Deploy script builds/restarts n8n service when required.
  - Health checks include n8n container and endpoint.
- Pass/Fail test:
  - End-to-end deploy cycle reports n8n healthy.

### N8N-US-009 - Enable n8n MCP server auth path
- Deliverables:
  - MCP auth strategy finalized (token/header/path behavior).
  - `N8N_MCP_TOKEN` flow verified from MyVA -> ZeroClaw -> n8n.
- Pass/Fail test:
  - MCP endpoint accepts authenticated request and lists tools.

### N8N-US-010 - Automate workflow import/publish/MCP enablement
- Deliverables:
  - Scripts reliably import workflows and set publish/MCP flags/descriptions.
  - Idempotent behavior for re-runs.
- Pass/Fail test:
  - Running scripts twice yields no duplicate/broken workflow state.

### N8N-US-011 - Backup/restore and retention controls
- Deliverables:
  - Document and script n8n backup/restore strategy (DB + workflow metadata).
  - Set retention/log rotation policies.
- Pass/Fail test:
  - Restore test can recover workflows and execute a known tool.

---

## Phase C - Security and Internal APIs (N8N-US-012 to N8N-US-015)

### N8N-US-012 - Harden `POST /api/internal/vault/get-credential`
- Deliverables:
  - Strong input validation and strict credential type enum.
  - Rate limiting and secure error responses.
  - No credential logging.
- Pass/Fail test:
  - Invalid payload rejected; valid payload succeeds; rate limit enforced.

### N8N-US-013 - Harden `POST /api/internal/vault/set-credential`
- Deliverables:
  - Strong validation, bounded input sizes, secure error model.
  - Rate limiting and logging redaction.
- Pass/Fail test:
  - Token write works; malformed write rejected; no sensitive output in logs.

### N8N-US-014 - Internal route access controls and token policy
- Deliverables:
  - Enforce internal-only policy beyond shared token where possible.
  - Add token rotation runbook and expiry policy.
- Pass/Fail test:
  - External/unauthorized request cannot invoke internal credential routes.

### N8N-US-015 - Credential access audit trail
- Deliverables:
  - Structured audit entries for credential read/write operations (without secret values).
  - Correlation IDs for tracing.
- Pass/Fail test:
  - Audit log shows request lineage while secrets remain redacted.

---

## Phase D - Connections and Credential Provisioning (N8N-US-016 to N8N-US-022)

### N8N-US-016 - Google OAuth + n8n credential provisioning
- Deliverables:
  - Full Google connect/disconnect lifecycle.
  - Vault tokens + n8n Google credential set provisioning/revocation.
  - Optional push setup trigger wiring.
- Pass/Fail test:
  - Connect Google -> credentials appear in Vault+n8n; disconnect removes both.

### N8N-US-017 - HubSpot OAuth + n8n credential provisioning
- Deliverables:
  - Full HubSpot connect/disconnect lifecycle.
  - Vault + n8n hubspot credential synchronization.
- Pass/Fail test:
  - HubSpot credential exists in n8n after connect and is removed on disconnect.

### N8N-US-018 - OpenAI key flow + n8n credential provisioning
- Deliverables:
  - Validate/store/remove OpenAI key.
  - Create/delete n8n `openAiApi` credential.
- Pass/Fail test:
  - Key test endpoint passes and n8n credential is created.

### N8N-US-019 - HeyGen/Tavily/RentCast key flows
- Deliverables:
  - Validate/store/remove keys for all three services.
  - Provision needed n8n credential types or documented header-auth strategy.
  - Ensure `user_connections` supports all providers in migrations.
- Pass/Fail test:
  - All three services can connect/disconnect with consistent status and no DB constraint errors.

### N8N-US-020 - Social OAuth hardening
- Deliverables:
  - Implement proper PKCE for X/Twitter.
  - Enforce state verification in all OAuth callbacks (Google/HubSpot/LinkedIn/Instagram/Twitter).
- Pass/Fail test:
  - Callback with invalid/missing state is rejected.

### N8N-US-021 - Connections UI reliability pass
- Deliverables:
  - Confirm all cards map to real APIs and statuses.
  - Resolve status/display mismatches and stale state refresh bugs.
- Pass/Fail test:
  - Browser verification: each connect/disconnect action reflects accurate status after refresh.

### N8N-US-022 - Expand n8n credential helper coverage
- Deliverables:
  - Ensure `lib/n8n-credentials.ts` supports all credential types used by workflows.
  - Add resilient upsert/delete/list behavior and error handling.
- Pass/Fail test:
  - Credential helper can provision and fetch every required type without manual API calls.

---

## Phase E - Workflow Multi-Tenant Refactor (N8N-US-023 to N8N-US-030)

### N8N-US-023 - Refactor `__Email_Agent`
- Deliverables:
  - Remove personal assumptions (e.g., Sage signoff).
  - Remove hardcoded static credentials.
  - Accept `user_id` and operate with tenant-specific credentials.
- Pass/Fail test:
  - Email operations run for tenant A and fail safely for tenant B when unconnected.

### N8N-US-024 - Refactor `__Calendar_Agent`
- Deliverables:
  - Remove hardcoded `sage@...` calendar references.
  - Dynamic calendar resolution for connected user.
- Pass/Fail test:
  - Calendar CRUD works using tenant credentials only.

### N8N-US-025 - Refactor `__Contact_Agent`
- Deliverables:
  - Ensure HubSpot tools use tenant-scoped credentials.
  - Structured not-connected errors.
- Pass/Fail test:
  - Contact lookup/create works for connected user and fails gracefully when disconnected.

### N8N-US-026 - Refactor `__Content_Creator_Agent`
- Deliverables:
  - Tenant-specific key usage for LLM/search dependencies.
  - Remove any hardcoded personal credentials.
- Pass/Fail test:
  - Content generation succeeds for connected user with expected output shape.

### N8N-US-027 - Refactor image workflows (`__create-Image`, `__edit-Image`, `__search-Images`)
- Deliverables:
  - Remove Telegram delivery assumptions.
  - Return payloads to ZeroClaw for channel delivery.
  - Tenant-scoped OpenAI/Drive/Sheets auth.
- Pass/Fail test:
  - Image create/edit/search works and returns usable result payloads to caller.

### N8N-US-028 - Refactor long-form/social pipelines (`__blog-Post`, `__linkedIn-Post`)
- Deliverables:
  - Remove Telegram nodes and personal account references.
  - Tenant-scoped credentials and return-to-agent response model.
- Pass/Fail test:
  - Pipeline completes and returns content/assets metadata without Telegram dependency.

### N8N-US-029 - Refactor platform/video/doc workflows (`__Post-tool`, `__HeyGen_tool`, `__faceless-Video`, `__Create-doc`)
- Deliverables:
  - Dynamic tenant credentials and platform identities.
  - No hardcoded account IDs/person IDs/channel IDs.
- Pass/Fail test:
  - At least one successful path per workflow in tenant-isolated test runs.

### N8N-US-030 - Publish final MCP toolset and retire orchestrator
- Deliverables:
  - `MyAi_Personal_Assistant` inactive and not MCP-exposed.
  - All target workflows published and MCP-enabled with accurate descriptions.
- Pass/Fail test:
  - ZeroClaw tool list contains expected n8n tools and excludes orchestrator.

---

## Phase F - ZeroClaw and Proactive Eventing (N8N-US-031 to N8N-US-033)

### N8N-US-031 - Activate ZeroClaw routing prompt in live chat path
- Deliverables:
  - Ensure n8n-aware system prompt generation is actually injected in runtime path.
  - Include connected services and tool-routing rules.
- Pass/Fail test:
  - Conversation traces show routing rules applied and correct tool-selection behavior.

### N8N-US-032 - MCP resilience and fallback behavior
- Deliverables:
  - Validate reconnect behavior after n8n restart.
  - Ensure graceful degradation when MCP unavailable.
- Pass/Fail test:
  - Restart n8n during session: ZeroClaw recovers or returns controlled error.

### N8N-US-033 - Proactive event chain completion
- Deliverables:
  - Gmail/Calendar push setup invoked at connect-time.
  - Durable dedupe (not in-memory only) for event IDs/tokens.
  - Event -> `POST /api/agent/event` -> user notification flow completed.
- Pass/Fail test:
  - Triggered email/calendar events produce one correct agent-side action without duplicates.

---

## Phase G - Hardening, QA, and Launch (N8N-US-034 to N8N-US-036)

### N8N-US-034 - Usage logging + rate limiting integration
- Deliverables:
  - Integrate `n8n_usage_log` writes into execution path.
  - Enforce per-category rate limits with user-facing reset metadata.
- Pass/Fail test:
  - Exceeding limits returns deterministic rate-limit response and logs event.

### N8N-US-035 - Structured error contract end-to-end
- Deliverables:
  - Standard error payloads across workflows and API handlers.
  - Agent maps technical errors to actionable user guidance.
- Pass/Fail test:
  - Simulated auth/not-connected/rate-limit failures return expected contract.

### N8N-US-036 - Final Hetzner production rollout + rollback drill
- Deliverables:
  - End-to-end UAT checklist executed on Hetzner.
  - Runbook for rollback validated.
  - Go-live signoff package with evidence links.
- Pass/Fail test:
  - Production dry run passes all critical scenarios; rollback tested and timed.

---

## Global Acceptance Gates (Must All Be True)

1. Multi-tenant isolation: no cross-tenant credential reuse in successful tests.
2. No hardcoded personal credentials in active workflows.
3. ZeroClaw orchestrates; n8n executes; legacy orchestrator disabled.
4. Internal credential APIs are protected, rate-limited, and audited.
5. Full connect -> tool call -> proactive event -> user notification loop validated.
6. Hetzner deployment and rollback runbooks are tested, not theoretical.
