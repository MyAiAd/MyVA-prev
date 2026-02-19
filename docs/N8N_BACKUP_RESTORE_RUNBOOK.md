# n8n Backup / Restore Runbook

This runbook covers:
- workflow + metadata backups,
- restore procedure,
- retention and log rotation controls.

## Prerequisites

- `N8N_API_KEY` configured
- `N8N_URL` reachable from host (default `http://127.0.0.1:5678`)
- Python 3 available

## 1) Create Backup

```bash
export N8N_API_KEY=your_n8n_api_key
export N8N_URL=http://127.0.0.1:5678

python3 scripts/n8n-backup.py --out-dir backups/n8n
```

Output example:

```
backups/n8n/n8n-backup-20260219-090000/
  manifest.json
  workflows-list.json
  credentials-list.json
  workflows/*.json
```

### Optional schema dump

To include n8n schema dump (requires `pg_dump` and DB vars):

```bash
export N8N_DB_DUMP=true
export N8N_DB_HOST=...
export N8N_DB_PORT=5432
export N8N_DB_NAME=postgres
export N8N_DB_USER=postgres
export N8N_DB_PASSWORD=...
python3 scripts/n8n-backup.py --out-dir backups/n8n
```

## 2) Restore Workflows

### Dry run first

```bash
python3 scripts/n8n-restore.py \
  --backup-dir backups/n8n/n8n-backup-YYYYMMDD-HHMMSS \
  --dry-run
```

### Apply restore

```bash
python3 scripts/n8n-restore.py \
  --backup-dir backups/n8n/n8n-backup-YYYYMMDD-HHMMSS
```

Notes:
- Restore is idempotent by workflow name (updates existing, creates missing).
- Credential values are **not** restored from API metadata. Recreate credentials via MyVA connection flows and provisioning helpers.

## 3) Post-Restore Verification

1. Verify workflow count in n8n UI/API.
2. Re-apply MCP metadata/toggles if needed:

```bash
cd workflows
N8N_API_KEY=... N8N_URL=http://127.0.0.1:5678 ./scripts/enable-mcp.sh
```

3. Verify orchestrator remains disabled:

```bash
cd workflows
N8N_API_KEY=... N8N_URL=http://127.0.0.1:5678 ./scripts/disable-orchestrator.sh
```

4. Run a known tool call from ZeroClaw (example: list tools) in target environment.

## 4) Retention and Log Rotation Controls

Configured in `docker-compose.yml` via env-driven values:

- `N8N_EXECUTIONS_DATA_MAX_AGE` (default `168` hours / 7 days)
- `N8N_EXECUTIONS_DATA_PRUNE` (default `true`)
- `N8N_LOG_MAX_SIZE` (default `50m`)
- `N8N_LOG_MAX_FILE` (default `3`)

Tune these in environment without code changes.

## 5) Operational Recommendation

- Schedule backups at least daily.
- Store backup artifacts off-host (object storage or secure backup server).
- Run restore dry-run at least weekly to keep restore path reliable.
