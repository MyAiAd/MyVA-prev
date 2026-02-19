# N8N Hetzner Production UAT + Rollback Drill

This runbook is the execution package for **N8N-US-036**.

It standardizes:
- production dry-run checks,
- rollback rehearsal timing,
- go-live evidence capture.

## 1) Prerequisites

Run on the Hetzner host (`/srv/MyVA`) with the production environment loaded.

Required:
- `N8N_API_KEY`
- `N8N_INTERNAL_URL` (typically `http://127.0.0.1:5678`)
- `INTERNAL_SERVICE_TOKEN`
- deployment env already configured for `scripts/deploy.sh --precheck-only`

## 2) Execute the Drill

### Dry run (no restore dry-run)

```bash
bash scripts/n8n-hetzner-drill.sh
```

### Dry run + rollback rehearsal

```bash
bash scripts/n8n-hetzner-drill.sh --with-rollback
```

Artifacts are written to:

```text
drills/n8n-uat-YYYYMMDD-HHMMSS/
  drill.log
  steps.tsv
  SUMMARY.md
  backups/n8n-backup-*/...
```

## 3) Critical Pass Criteria

All of the following must be PASS in `SUMMARY.md`:
- Deploy precheck
- Next.js health check
- n8n health check
- Workflow MCP verification
- n8n backup snapshot
- (if rollback mode) n8n restore dry-run

## 4) Manual UAT Assertions (record evidence)

After script PASS, validate manually and record links/screenshots:

1. **ZeroClaw chat path**
   - Ask for an email/calendar action and verify tool routing.
2. **MCP curated set**
   - Confirm orchestrator is excluded and target workflows are visible.
3. **Proactive event path**
   - Trigger one Gmail/Calendar event and verify single processing (no duplicate).
4. **Rate-limit/error contract behavior**
   - Force one rate-limited path and capture deterministic error payload.
5. **Rollback readiness**
   - Confirm latest backup directory exists and restore dry-run output is clean.

## 5) Go-Live Signoff

Complete:
- `docs/N8N_PRODUCTION_SIGNOFF_TEMPLATE.md`

Attach:
- drill `SUMMARY.md`
- selected excerpts from `drill.log`
- links to UAT screenshots/log captures
- rollback dry-run timing and operator name/date

## 6) Rollback Trigger Conditions

Rollback is required if any critical condition is observed:
- n8n MCP verification fails
- persistent 5xx on `/api/agent/chat` due automation path
- duplicate proactive events despite dedupe
- credential retrieval failures across connected users

Use:
- `docs/N8N_BACKUP_RESTORE_RUNBOOK.md`
- restore from latest known-good backup captured by drill.
