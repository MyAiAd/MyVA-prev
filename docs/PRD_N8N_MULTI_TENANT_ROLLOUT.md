# PRD - MyVA n8n Multi-Tenant Rollout (Hetzner + ZeroClaw)

Version: 1.0  
Date: 2026-02-19  
Status: Execution-ready (pending open-question resolution)

## 1) Objective

Deliver a fully working, production-safe, multi-tenant n8n automation backbone for MyVA where:
- ZeroClaw is the sole orchestrator,
- n8n executes workflows as MCP tools,
- all credentials are tenant-scoped,
- proactive events (email/calendar) feed back into agent behavior,
- deployment is reliable on Hetzner.

## 2) Scope

### In Scope
- n8n runtime hardening and Hetzner deployment integration.
- ZeroClaw MCP integration and runtime reliability.
- Multi-tenant credential management across OAuth/API-key providers.
- Workflow refactor to remove hardcoded personal credentials and channel assumptions.
- Proactive trigger pipeline (Gmail/Calendar -> n8n -> MyVA event API -> ZeroClaw).
- Usage logging, rate limiting, error contracts, and launch runbook.

### Out of Scope
- Customer-facing visual workflow builder.
- Per-tenant n8n instances.
- New external channels beyond current integrations.

## 3) Canonical Execution Plan

The canonical story sequence is frozen in:
- `docs/N8N_MULTI_TENANT_ROLLOUT_CHECKLIST.md`

Progress tracking is mutable in:
- `progress-n8n-rollout.txt`

Machine-readable story plan:
- `prd-n8n-rollout-master.json`

Rule:
- Checklist stays immutable.
- Progress tracker records pass/fail outcomes, evidence, and learnings.

## 4) Architecture (Target State)

1. User request enters MyVA (web/Telegram).
2. MyVA invokes ZeroClaw.
3. ZeroClaw discovers and calls n8n tools via MCP.
4. n8n executes tenant-scoped workflows using provisioned credentials.
5. Workflow returns structured payload to ZeroClaw.
6. ZeroClaw handles user-facing response delivery.
7. Trigger workflows send proactive events to `/api/agent/event` for agent-driven follow-up.

Security principles:
- Secrets never leave Vault/plain logs.
- Internal APIs require internal auth and protection controls.
- Errors are structured and user-safe (no raw token/API leakage).

## 5) Success Criteria

Technical:
- 100% of active n8n workflows use tenant-scoped credentials.
- 0 hardcoded personal credentials in active workflows.
- ZeroClaw can discover and call complete MCP toolset.
- n8n health and MCP readiness visible in platform health checks.

Behavioral:
- Multi-step commands (contact lookup -> send email) executed correctly by ZeroClaw.
- Proactive events produce deterministic, non-duplicated user-facing outcomes.

Operational:
- Hetzner deployment and rollback tested and documented.
- Rate limits and usage logs enforced and queryable.

## 6) Risks and Mitigations

1. **Topology mismatch (PM2 Next.js vs Docker n8n reachability)**
   - Mitigation: explicit topology decision and `N8N_INTERNAL_URL` contract.

2. **Workflow drift (JSON not matching deployed n8n state)**
   - Mitigation: idempotent import/publish scripts + post-deploy validation.

3. **Credential leakage**
   - Mitigation: strict logging redaction, secure error contracts, internal API controls.

4. **OAuth fragility**
   - Mitigation: state validation everywhere; PKCE for Twitter; callback hardening.

5. **Proactive duplicate events**
   - Mitigation: durable dedupe store (not process memory only).

## 7) Test Strategy

Per story:
- deterministic pass/fail test from checklist,
- evidence recorded in progress tracker,
- commit/push only after pass.

System gates:
- tool discovery test,
- tenant-isolation test matrix,
- proactive event E2E,
- failure-mode tests (not connected/auth expired/rate limited),
- deployment and rollback drill on Hetzner.

## 8) Release Strategy

1. Complete checklist stories in order.
2. Run staging-equivalent validation.
3. Execute Hetzner production dry run.
4. Execute go-live with active monitoring.
5. Keep rollback runbook and timing data validated.

## 9) Dependencies

- Google/HubSpot/Twitter/LinkedIn/Instagram app credentials and redirect URIs.
- n8n API key + MCP token + encryption key.
- Supabase service role and Vault helper functions.
- Hetzner deployment environment and DNS/tunnel strategy.

## 10) Execution Discipline

- One story per pass.
- No skipping order.
- Checklist immutable; progress tracker mutable.
- Each pass must include:
  - code changes,
  - tests,
  - commit,
  - push,
  - evidence log update.
