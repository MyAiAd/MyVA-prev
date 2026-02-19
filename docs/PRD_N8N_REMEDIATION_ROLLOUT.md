# PRD - MyVA n8n Remediation Rollout (Evidence-Based)

Version: 1.0  
Date: 2026-02-19  
Status: Frozen baseline for remediation execution

## 1) Objective

Close rollout blockers preventing a true end-to-end multi-tenant n8n deployment and produce strict rollout-readiness evidence.

This remediation focuses on:
- eliminating remaining static credential usage in active curated workflows,
- enforcing per-user credentials for all providers (including Apex27 and Street),
- delivering full connection flows in onboarding and settings,
- versioning proactive webhook workflows in repo,
- adding a strict final recertification gate before any production GO decision.

## 2) Scope

### In Scope
- Active curated workflow fixes for `__ReVa-rentcast`, `__Apex27-estate`, and `__Street-estate`.
- Canonicalization of duplicate Street workflow artifacts.
- Per-user credential support and UI/API flows for Apex27 and Street.
- Onboarding wizard connection flow parity with settings connections.
- OAuth callback return-target support for onboarding UX continuity.
- Versioned proactive n8n workflow JSON artifacts for Gmail/Calendar push handling.
- Final rollout recertification checklist and evidence package.

### Out of Scope
- Rewriting unrelated n8n workflows not in the curated MCP toolset.
- Introducing tenant-global/shared credentials (explicitly disallowed).
- Declaring production GO without Hetzner drill/signoff evidence.

## 3) Execution Artifacts

- **Frozen PRD (this document)**: `docs/PRD_N8N_REMEDIATION_ROLLOUT.md`
- **Mutable checklist**: `docs/N8N_REMEDIATION_WORKING_CHECKLIST.md`
- **Mutable progress log**: `progress-n8n-remediation.txt`
- **Machine-readable story tracker**: `prd-n8n-remediation.json`

## 4) Story Order (Ralph)

1. `N8N-REM-US-001` - Freeze remediation artifacts and story tracker.
2. `N8N-REM-US-002` - Canonicalize Street workflow asset and sync policy.
3. `N8N-REM-US-003` - Add per-user Apex27/Street credential support (DB + API + helper).
4. `N8N-REM-US-004` - Refactor RentCast/Apex27/Street workflows to tenant-scoped credentials only.
5. `N8N-REM-US-005` - Upgrade Settings UX and system prompt coverage for all property providers.
6. `N8N-REM-US-006` - Add full onboarding connection flows with OAuth return continuity.
7. `N8N-REM-US-007` - Version proactive Gmail/Calendar n8n workflow assets + route hardening.
8. `N8N-REM-US-008` - Final strict recertification of prior rollout stories and produce GO/NO-GO evidence.

## 5) Non-Negotiable Rules

- Per-user credentials across all providers.
- No hardcoded personal/static credentials in active curated workflows.
- One story per pass with explicit pass/fail evidence.
- Commit + push each story after verification.
- Final readiness requires strict gate evidence, including Hetzner drill/signoff inputs.

## 6) Success Criteria

Technical:
- Curated MCP workflows use tenant-scoped credential expressions only.
- Apex27 and Street are first-class per-user connections.
- Onboarding supports complete connection lifecycle (not only settings).
- Proactive workflows are versioned and sync-managed.

Operational:
- End-to-end recertification report clearly states GO/NO-GO with evidence links.
- Any unresolved risk is documented as blocker, not silently accepted.

