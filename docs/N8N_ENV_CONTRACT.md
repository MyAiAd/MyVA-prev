# n8n Rollout Environment Contract

This document defines the environment variable contract for MyVA + ZeroClaw + n8n rollout.

Canonical source template: `.env.example`

## Topology Modes

Current canonical deployment (what repo scripts/docs show today):
- `APP_RUNTIME_MODE=pm2-docker-hybrid`
- Next.js on host (PM2)
- n8n and agent services in Docker
- n8n binds host-local port only (`127.0.0.1:${N8N_HOST_PORT:-5678}`)

Portable alternative (supported for future installs):
- `APP_RUNTIME_MODE=docker-first`
- Next.js and n8n in same Docker network
- `N8N_INTERNAL_URL=http://n8n:5678`

## Required Variables (Hard Fail)

These are required for base app + n8n integration to function.

- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `INTERNAL_SERVICE_TOKEN`
- `ZEROCLAW_COMPOSE_DIR`
- `N8N_INTERNAL_URL`
- `N8N_API_KEY`
- `N8N_MCP_TOKEN`
- `N8N_ENCRYPTION_KEY`
- `N8N_DB_HOST`
- `N8N_DB_PORT`
- `N8N_DB_NAME`
- `N8N_DB_USER`
- `N8N_DB_PASSWORD`
- `N8N_WEBHOOK_URL`

## Required Later for Proactive Eventing

- `GCP_PROJECT_ID` (required when enabling Gmail/Calendar push workflows)
- `MYVA_INTERNAL_BASE_URL` (recommended for n8n proactive ingest workflows to call back into MyVA APIs)

## Provider Keys (Warn if Missing, unless provider is enabled)

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `HUBSPOT_CLIENT_ID`, `HUBSPOT_CLIENT_SECRET`
- `TWITTER_CLIENT_ID`, `TWITTER_CLIENT_SECRET`
- `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`
- `INSTAGRAM_CLIENT_ID`, `INSTAGRAM_CLIENT_SECRET`

## Optional Defaults

- `AGENT_BACKEND` (default `zeroclaw`)
- `N8N_HOST_PORT` (default `5678` in PM2-host topology)
- `N8N_MCP_PATH_TOKEN` (optional path token if MCP URL path differs from auth token)
- `N8N_EXECUTIONS_DATA_MAX_AGE` (default `168` hours = 7 days)
- `N8N_EXECUTIONS_DATA_PRUNE` (default `true`)
- `N8N_LOG_MAX_SIZE` (default `50m`)
- `N8N_LOG_MAX_FILE` (default `3`)
- `MYVA_INTERNAL_BASE_URL` (default fallback in workflows: `http://host.docker.internal:3000`)
- `ZEROCLAW_PROVIDER`
- `ZEROCLAW_MODEL`
- `ZEROCLAW_TEMPERATURE`
- `WHISPER_SERVICE_URL`
- `KOKORO_SERVICE_URL`
- `REDIS_URL`

## Validation Command

Use this before deploy/runtime:

```bash
npm run env:validate:n8n -- --env-file .env.local
```

Server-side deploy preflight (without running full deploy):

```bash
bash scripts/deploy.sh --precheck-only
```

If `--env-file` is omitted, validator will probe:
1. `.env.local`
2. `.env.production`
3. `.env`

The validator fails if required values are missing or obvious placeholders.
