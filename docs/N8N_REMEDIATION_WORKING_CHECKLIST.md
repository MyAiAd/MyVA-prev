# MyVA n8n Remediation Working Checklist

Created: 2026-02-19  
Execution branch: `cursor/n8n-readiness-evaluation-8e01`  
Tracking mode: mutable (update as stories progress)

## Status Legend

- PENDING
- IN_PROGRESS
- PASSED
- FAILED
- BLOCKED

## Story Board

| Story ID | Title | Status | Pass/Fail Evidence |
|---|---|---|---|
| N8N-REM-US-001 | Freeze remediation artifacts and story tracker | PASSED | `python3` cross-link check passed |
| N8N-REM-US-002 | Canonicalize Street workflow asset and sync policy | PASSED | Street canonicalization check script passed |
| N8N-REM-US-003 | Add per-user Apex27/Street credential support (DB + API + helper) | PASSED | static checks + typecheck passed |
| N8N-REM-US-004 | Refactor RentCast/Apex27/Street workflows to tenant-scoped credentials only | PASSED | static credential audit + typecheck passed |
| N8N-REM-US-005 | Upgrade Settings UX and system prompt coverage for property providers | PASSED | settings coverage check + typecheck passed |
| N8N-REM-US-006 | Add full onboarding connection flows with OAuth return continuity | PASSED | onboarding continuity check + typecheck passed |
| N8N-REM-US-007 | Version proactive Gmail/Calendar n8n workflow assets + route hardening | PASSED | proactive check + typecheck + n8n contract passed |
| N8N-REM-US-008 | Final strict recertification and rollout readiness verdict | PASSED | recertification report + all final checks passed |

## Acceptance Criteria by Story

### N8N-REM-US-001
- PRD/checklist/progress/JSON tracker files exist and cross-reference.
- Checklist starts mutable and records status.

### N8N-REM-US-002
- Only one canonical Street workflow file remains.
- Workflow sync policy no longer depends on duplicate file skip hacks.

### N8N-REM-US-003
- `user_connections` provider constraint includes `apex27` and `street`.
- New connection APIs exist for Apex27 and Street (GET/POST/DELETE).
- Tokens are stored per-user in Vault and provisioned per-user into n8n credentials.

### N8N-REM-US-004
- No static credential names in active curated property workflows.
- Property workflows use tenant-scoped credential naming expressions.
- Typecheck and static workflow credential audit pass.

### N8N-REM-US-005
- Settings connections UI exposes Apex27 + Street.
- Connected-services routing prompt includes provider-aware property tool routing.

### N8N-REM-US-006
- Onboarding wizard includes a full service-connections step.
- OAuth returns can continue onboarding (not forced to dashboard settings).
- Users can still manage connections later from settings/dashboard.

### N8N-REM-US-007
- Proactive Gmail/Calendar n8n workflow artifacts are versioned under `/workflows`.
- Setup/webhook route handling supports realistic payload mapping and dedupe-safe forwarding.

### N8N-REM-US-008
- Re-run final checks (typecheck, n8n contract check, static workflow credential audit).
- Produce strict readiness verdict with explicit blockers or GO recommendation.
- Require Hetzner drill/signoff evidence for production GO.

