# Infrastructure Separation Log — MindShift vs MyVA

## Date: 2026-02-16

## Background

MyVA was forked from the MindShift client project. Both are separate products with separate infrastructure. This document logs the changes made to ensure MyVA's codebase does not reference or affect MindShift's infrastructure.

---

## Two Separate Projects

| Property | MindShift (CLIENT) | MyVA (OURS) |
|---|---|---|
| **GitHub repo** | `github.com/MyAiAd/MindShift` (PUBLIC) | `github.com/MyAiAd/MyVA` (PRIVATE) |
| **Hetzner server** | `77.42.72.2` | `100.89.244.111` (Tailscale) |
| **Server path** | `/opt/mind-shift/app` | `/srv/MyVA` |
| **Domain** | `mind-shift.click` | `myva.click` |
| **API domain** | `api.mind-shift.click` | `api.myva.click` |
| **PM2 process** | `mindshift-app` | `myva` |
| **Deploy user** | `deploy` (direct SSH) | `deploy` (via Tailscale) |

---

## Changes Made (2026-02-16)

### 1. GitHub Actions Workflows
- `.github/workflows/deploy-kokoro.yml`: Changed host from `77.42.72.2` → `100.89.244.111`, path from `/opt/my-va/deploy-kokoro.sh` → `/srv/MyVA/deploy-kokoro.sh`, key from `HETZNER_SSH_KEY` → `DEPLOY_SSH_PRIVATE_KEY`
- `.github/workflows/deploy.yml`: Already correct (uses `100.89.244.111` and `/srv/MyVA`)

### 2. Deployment Scripts
- `scripts/fix-deployment.sh`: Rewrote to use `deploy@100.89.244.111`, path `/srv/MyVA`, domain `myva.click`
- `scripts/diagnose-myva-502.sh`: Rewrote to use correct MyVA server, domain, and paths
- `scripts/diagnose-502.sh`: Updated domain from `my-va.click` → `myva.click`
- `scripts/deploy.sh`: Changed REPO_DIR from `/opt/myva` → `/srv/MyVA`
- `scripts/deploy-whisper.sh`: Changed path from `/opt/myva/whisper-service` → `/srv/MyVA/whisper-service`

### 3. Service Configuration
- `whisper-service/whisper-service.service`: Changed all paths from `/opt/my-va/app/whisper-service` → `/srv/MyVA/whisper-service`
- `whisper-service/logrotate.conf`: Changed path from `/opt/myva/whisper-service` → `/srv/MyVA/whisper-service`
- `whisper-service/app/main.py`: Changed CORS origin from `my-va.click` → `myva.click`

### 4. Source Code
- `scripts/generate-static-audio.js`: Changed Kokoro API URL from `api.my-va.click` → `api.myva.click`

### 5. Documentation (bulk domain/IP/path fixes)
All `.md` files updated:
- Domain: `my-va.click` → `myva.click` (and `api.my-va.click` → `api.myva.click`)
- Server IP: `77.42.72.2` → `100.89.244.111`
- Paths: `/opt/my-va/*` and `/opt/myva/*` → `/srv/MyVA/*`

Files affected: `nextSteps`, `KOKORO_TROUBLESHOOTING.md`, `HETZNER_FULL_DEPLOYMENT.md`, `KOKORO_DEPLOYMENT.md`, `audioFix.md`, `CORRECTED_STATUS.md`, `whisperVersion.md`, `docs/whisper-migration.md`, `ralph-iteration-template.md`, `prd-whisper.json`, and others.

### 6. MindShift Server Verification
- Confirmed `77.42.72.2` still points to `git@github.com:MyAiAd/MindShift.git`
- PM2 process `mindshift-app` running and healthy (HTTP 200)
- No MyVA code remains on the MindShift server (git reset --hard performed)

---

## Remaining Server-Side Work (requires Tailscale SSH to 100.89.244.111)

The following needs to be verified/configured on the MyVA server once Tailscale access is available:

1. **Caddy/Nginx config** - Must serve `myva.click` and `api.myva.click`
2. **Git remote** - Must point to `github.com/MyAiAd/MyVA`
3. **PM2 process** - Should be named `myva`, not `mindshift-app`
4. **App path** - Should be `/srv/MyVA`
5. **Environment variables** - Must reference MyVA Supabase, not MindShift's
6. **Cloudflare DNS** - `myva.click` A record must point to the correct Hetzner public IP
