# N8N Remediation Recertification Report

Date: 2026-02-19  
Branch: `cursor/n8n-readiness-evaluation-8e01`

## Scope of Recertification

This report validates remediation stories `N8N-REM-US-001` through `N8N-REM-US-008` with strict evidence-based gates.

## Automated Checks

1. `npm run typecheck` -> **PASS**
2. `npm run ci:check:n8n` -> **PASS**
3. Curated workflow static-credential audit -> **PASS**
4. Onboarding/OAuth/proactive contract audit -> **PASS**
5. Canonical Street workflow file check (`__Street-estate.json` only) -> **PASS**

## Key Remediation Outcomes

- Remaining static credentials were removed from curated property workflows.
- Apex27 and Street now support per-user credentials via Vault + n8n provisioning.
- Settings and onboarding both expose full connection flows.
- OAuth flows now support safe onboarding return continuity.
- Proactive Gmail/Calendar ingest workflows are now versioned in `/workflows`.
- Gmail/Calendar push routes are hardened to resolve user identity from realistic payload/channel metadata.

## Rollout Verdict

### Codebase Readiness
**PASS (code-level)**: remediation objectives are implemented and static checks pass.

### Production Readiness
**CONDITIONAL / NOT FINALIZED**: production GO requires Hetzner drill/signoff evidence.

Required before final production GO:
- Execute `scripts/n8n-hetzner-drill.sh` in target environment.
- Capture outcomes in `docs/N8N_PRODUCTION_SIGNOFF_TEMPLATE.md`.
- Verify live n8n/ZeroClaw/proactive webhook behavior on Hetzner runtime.

Until those are complete, production verdict remains **NO-GO (pending environment evidence)**.

