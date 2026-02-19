# Internal Service Token Rotation Runbook

This covers rotation for `INTERNAL_SERVICE_TOKEN`, used by:
- MyVA internal API routes (`/api/internal/vault/*`, `/api/agent/event`, etc.)
- n8n workflows and services calling those routes

## Rotation Principle

- Token must be high-entropy and never committed to git.
- Rotation should be coordinated to avoid split-brain auth failures.
- Old token should be invalidated immediately after cutover.

## Steps

1. Generate new token:

```bash
openssl rand -hex 48
```

2. Update token in server env files (same value in all relevant services):
   - Next.js runtime env
   - n8n runtime env (`N8N_INTERNAL_SERVICE_TOKEN`/`INTERNAL_SERVICE_TOKEN` mapping)

3. Restart services in controlled order:
   - n8n containers/services
   - MyVA app service

4. Validate:
   - `bash scripts/deploy.sh --precheck-only` passes
   - Internal vault endpoints reject old token and accept new token
   - n8n workflows that access Vault/API succeed

5. Observe logs for 401 spikes for 15-30 minutes.

## Emergency Rollback

If internal auth failures spike after rotation:
1. Revert to prior token in both services.
2. Restart n8n + MyVA.
3. Investigate config mismatch before next rotation attempt.
