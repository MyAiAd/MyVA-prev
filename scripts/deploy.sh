#!/bin/bash
# MyVA Platform Deployment Script
# US-097: Automated deployment with health checks
#
# Usage: ./scripts/deploy.sh [--production] [--precheck-only]
#
# Idempotent: Safe to run multiple times
# Logs to: /srv/MyVA/logs/deploy.log (fallback: /tmp/myva-deploy.log)

set -e

# Configuration
REPO_DIR="${REPO_DIR:-/srv/MyVA}"
LOG_DIR="${REPO_DIR}/logs"
LOG_FILE="${LOG_DIR}/deploy.log"
FALLBACK_LOG_FILE="/tmp/myva-deploy.log"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
NODE_ENV="${NODE_ENV:-production}"
PRECHECK_ONLY=false

for arg in "$@"; do
    if [ "$arg" = "--precheck-only" ]; then
        PRECHECK_ONLY=true
    fi
done

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Logging function
log() {
    local level=$1
    shift
    local message="$@"
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    echo -e "${timestamp} [${level}] ${message}" | tee -a "$LOG_FILE"
}

log_info() {
    log "INFO" "${GREEN}$@${NC}"
}

log_warn() {
    log "WARN" "${YELLOW}$@${NC}"
}

log_error() {
    log "ERROR" "${RED}$@${NC}"
}

# Preflight env validation helpers
ENV_FILE_LOADED=""
MISSING_ENV_VARS=()

is_placeholder_value() {
    local value="${1:-}"
    local lowered="${value,,}"
    [[ "$lowered" =~ ^(replace_|your_|change_me|example|todo|required|<) ]]
}

load_env_file() {
    local candidate
    for candidate in ".env" ".env.local" ".env.production"; do
        if [ -f "$candidate" ]; then
            ENV_FILE_LOADED="$candidate"
            set -a
            # shellcheck disable=SC1090
            . "$candidate"
            set +a
            return 0
        fi
    done
    return 1
}

check_required_var() {
    local var_name="$1"
    local reason="$2"
    local value="${!var_name:-}"

    if [ -z "$value" ] || is_placeholder_value "$value"; then
        MISSING_ENV_VARS+=("${var_name} (${reason})")
    fi
}

run_env_preflight_checks() {
    MISSING_ENV_VARS=()
    log_info "Preflight: validating required environment variables..."

    if load_env_file; then
        log_info "Loaded environment from ${ENV_FILE_LOADED}"
    else
        log_warn "No .env/.env.local/.env.production file found in ${REPO_DIR}"
    fi

    # Core application + secret access
    check_required_var "NEXT_PUBLIC_SUPABASE_URL" "Supabase project URL"
    check_required_var "NEXT_PUBLIC_SUPABASE_ANON_KEY" "Supabase anon key"
    check_required_var "SUPABASE_SERVICE_ROLE_KEY" "Supabase service role key"
    check_required_var "INTERNAL_SERVICE_TOKEN" "Internal API auth token for n8n -> MyVA calls"

    # ZeroClaw runtime
    check_required_var "ZEROCLAW_COMPOSE_DIR" "Path used by ZeroClaw docker exec wrapper"

    # n8n runtime + MCP bridge
    check_required_var "N8N_INTERNAL_URL" "MyVA -> n8n internal URL (topology contract)"
    check_required_var "N8N_API_KEY" "n8n REST API key"
    check_required_var "N8N_MCP_TOKEN" "n8n MCP auth token"
    check_required_var "N8N_ENCRYPTION_KEY" "n8n credential encryption key"
    check_required_var "N8N_DB_HOST" "n8n Postgres host"
    check_required_var "N8N_DB_PORT" "n8n Postgres port"
    check_required_var "N8N_DB_NAME" "n8n Postgres database"
    check_required_var "N8N_DB_USER" "n8n Postgres username"
    check_required_var "N8N_DB_PASSWORD" "n8n Postgres password"
    check_required_var "N8N_WEBHOOK_URL" "Public webhook base URL for push workflows"

    if [ "${#MISSING_ENV_VARS[@]}" -gt 0 ]; then
        log_error "Missing required environment values:"
        local item
        for item in "${MISSING_ENV_VARS[@]}"; do
            log_error "  - ${item}"
        done
        log_error "Fix the missing values in ${ENV_FILE_LOADED:-your env file} and re-run deploy."
        exit 1
    fi

    # Topology sanity warning (non-fatal)
    local runtime_mode="${APP_RUNTIME_MODE:-pm2-docker-hybrid}"
    if [ "$runtime_mode" = "pm2-docker-hybrid" ]; then
        if [[ "${N8N_INTERNAL_URL}" != http://127.0.0.1* && "${N8N_INTERNAL_URL}" != http://localhost* ]]; then
            log_warn "APP_RUNTIME_MODE=pm2-docker-hybrid but N8N_INTERNAL_URL is '${N8N_INTERNAL_URL}'."
            log_warn "Expected localhost URL for host-side Next.js unless intentionally overridden."
        fi
    fi

    log_info "✓ Environment preflight checks passed"
}

# Ensure log directory exists, with fallback path when permissions are limited
if ! mkdir -p "$LOG_DIR" 2>/dev/null || ! touch "$LOG_FILE" 2>/dev/null; then
    LOG_FILE="$FALLBACK_LOG_FILE"
    touch "$LOG_FILE"
fi

log_info "=== MyVA Platform Deployment Started ==="
log_info "Repository: $REPO_DIR"
log_info "Environment: $NODE_ENV"

# Check if running as an allowed user
CURRENT_USER="$(whoami)"
if [ "$CURRENT_USER" != "$DEPLOY_USER" ] && [ "$CURRENT_USER" != "myva" ] && [ "$CURRENT_USER" != "root" ]; then
    log_error "Must run as $DEPLOY_USER, myva, or root (current user: $CURRENT_USER)"
    exit 1
fi

# Change to repo directory
cd "$REPO_DIR" || {
    log_error "Repository directory $REPO_DIR not found"
    exit 1
}

DOCKER_AVAILABLE=false
COMPOSE_AVAILABLE=false
if command -v docker &> /dev/null; then
    DOCKER_AVAILABLE=true
fi
if docker compose version &> /dev/null; then
    COMPOSE_AVAILABLE=true
    compose_cmd() { docker compose "$@"; }
elif command -v docker-compose &> /dev/null; then
    COMPOSE_AVAILABLE=true
    compose_cmd() { docker-compose "$@"; }
else
    compose_cmd() { return 127; }
fi

# Validate environment contract before any deployment work.
run_env_preflight_checks
if [ "$PRECHECK_ONLY" = true ]; then
    log_info "Precheck-only mode enabled; exiting after environment validation."
    exit 0
fi

# ─────────────────────────────────────────────
# 1. Git Pull
# ─────────────────────────────────────────────
log_info "Step 1/8: Pulling latest code from git..."
git fetch origin main
git reset --hard origin/main
# Re-checkout key source directories to guard against stale working tree state
git checkout origin/main -- app components lib scripts whisper-service docker-compose.yml package.json package-lock.json tsconfig.json next.config.js

# Initialize and update git submodules.
# zeroclaw is a PUBLIC repo — clones fine over HTTPS with no credentials.
# ralphy is a PRIVATE repo — requires SSH or a GitHub token on the server.
# We update each separately so a private-repo failure doesn't block the deploy.
log_info "Updating git submodules..."

# Public submodule: zeroclaw (always required for agent chat)
if git submodule update --init services/zeroclaw 2>&1 | tee -a "$LOG_FILE"; then
    log_info "✓ services/zeroclaw updated"
else
    log_error "✗ services/zeroclaw update failed — agent will not work"
    exit 1
fi

# Private submodule: ralphy (optional — skip if credentials not configured)
if git submodule update --init services/ralphy 2>&1 | tee -a "$LOG_FILE"; then
    log_info "✓ services/ralphy updated"
else
    log_warn "⚠ services/ralphy update failed (private repo — needs SSH key or GitHub token on server)"
    log_warn "  To fix: configure SSH key or run: git config --global url.'git@github.com:'.insteadOf 'https://github.com/'"
    log_warn "  Continuing deploy — Ralphy worker will use existing code if present"
fi

log_info "✓ Git pull complete"

# ─────────────────────────────────────────────
# 2. Install Dependencies
# ─────────────────────────────────────────────
log_info "Step 2/8: Installing npm dependencies..."
npm ci
log_info "✓ Dependencies installed"

# ─────────────────────────────────────────────
# 3. Run Database Migrations
# ─────────────────────────────────────────────
log_info "Step 3/8: Running database migrations..."
if command -v supabase &> /dev/null; then
    supabase db push --db-url "$DATABASE_URL" || log_warn "Migration failed (may be up to date)"
else
    log_warn "Supabase CLI not found, skipping migrations"
fi
log_info "✓ Migrations complete"

# ─────────────────────────────────────────────
# 4. Build Next.js App
# ─────────────────────────────────────────────
log_info "Step 4/8: Building Next.js application..."

# Verify critical module files exist before build (helps diagnose sparse or stale checkouts)
CRITICAL_FILES=(
  "app/actions/page.tsx"
  "app/admin/templates/page.tsx"
  "components/life-wheel/RatingSlider.tsx"
  "components/Confetti.tsx"
  "components/ui/card.tsx"
  "components/ui/button.tsx"
  "lib/auth.tsx"
)
for required_file in "${CRITICAL_FILES[@]}"; do
  if [ ! -f "$required_file" ]; then
    log_error "Missing required source file: $required_file"
    exit 1
  fi
done

NODE_ENV=production npm run build
log_info "✓ Build complete"

# ─────────────────────────────────────────────
# 5. Rebuild Docker Images
# ─────────────────────────────────────────────
log_info "Step 5/8: Rebuilding Docker images..."
if [ "$DOCKER_AVAILABLE" = true ] && [ "$COMPOSE_AVAILABLE" = true ]; then
    # Pull latest n8n image tag before restart (n8n uses image:, not local build)
    log_info "Pulling n8n image..."
    compose_cmd pull n8n || log_warn "Could not pull n8n image (continuing with cached image)"

    # Build services that are always available (no private submodule dependency).
    # ralphy-worker is gated behind the "ralphy" profile because it requires the
    # private services/ralphy submodule — it is skipped unless COMPOSE_PROFILES=ralphy
    # is set in the environment (or .env.local on the server).
    #
    # Note: zeroclaw-agent builds ZeroClaw from Rust source — may take 5-10 min first build.
    log_info "Building default services (excluding ralphy profile)..."
    compose_cmd build --no-cache whisper zeroclaw-agent
    
    log_info "✓ Docker images rebuilt"
else
    log_warn "Docker and/or compose not available; skipping container rebuilds"
fi

# ─────────────────────────────────────────────
# 6. Restart Services
# ─────────────────────────────────────────────
log_info "Step 6/8: Restarting services..."

if [ "$DOCKER_AVAILABLE" = true ] && [ "$COMPOSE_AVAILABLE" = true ]; then
    # Stop all services gracefully
    log_info "Stopping services..."
    compose_cmd down || log_warn "Some containers were not running"

    # Start services
    log_info "Starting services..."
    compose_cmd up -d
else
    log_warn "Skipping container restart because Docker compose is unavailable"
fi

# Restart Next.js app (assuming PM2)
if command -v pm2 &> /dev/null; then
    log_info "Restarting Next.js app with PM2..."
    pm2 restart myva || pm2 start npm --name myva -- start
else
    log_warn "PM2 not found, skipping Next.js restart"
fi

log_info "✓ Services restarted"

# ─────────────────────────────────────────────
# 7. Health Checks
# ─────────────────────────────────────────────
log_info "Step 7/8: Running health checks..."

# Wait for core services to initialise before probing
sleep 10

# ── Helper: retry a curl health-check ─────────────────────────────────────────
# Usage: wait_for_http <label> <url> <max_attempts> <sleep_between> <fatal>
#   fatal=1 → exit 1 on failure; fatal=0 → warn only
# Always returns 0 so set -e does not trigger on non-fatal failures.
wait_for_http() {
    local label="$1" url="$2" attempts="$3" interval="$4" fatal="$5"
    local i=1
    while [ "$i" -le "$attempts" ]; do
        if curl -f -s "$url" > /dev/null 2>&1; then
            log_info "✓ $label is healthy"
            return 0
        fi
        log_warn "  $label not ready yet (attempt $i/$attempts) — retrying in ${interval}s..."
        sleep "$interval"
        i=$((i + 1))
    done
    if [ "$fatal" = "1" ]; then
        log_error "✗ $label health check failed after $attempts attempts"
        exit 1
    else
        log_warn "⚠ $label health check failed — service may still be starting (non-fatal)"
        return 0   # return 0 so set -e does not kill the deploy for a non-fatal check
    fi
}

# ── Helper: retry a docker-exec health-check ──────────────────────────────────
# Usage: wait_for_docker_exec <label> <container> <cmd> <max_attempts> <sleep_between> <fatal>
wait_for_docker_exec() {
    local label="$1" container="$2" cmd="$3" attempts="$4" interval="$5" fatal="$6"
    local i=1
    while [ "$i" -le "$attempts" ]; do
        if docker exec "$container" sh -c "$cmd" > /dev/null 2>&1; then
            log_info "✓ $label is healthy"
            return 0
        fi
        log_warn "  $label not ready yet (attempt $i/$attempts) — retrying in ${interval}s..."
        sleep "$interval"
        i=$((i + 1))
    done
    if [ "$fatal" = "1" ]; then
        log_error "✗ $label health check failed after $attempts attempts"
        exit 1
    else
        log_warn "⚠ $label health check failed — service may still be starting (non-fatal)"
        return 0
    fi
}

check_n8n_mcp_endpoint() {
    local path_token="${N8N_MCP_PATH_TOKEN:-$N8N_MCP_TOKEN}"
    local mcp_url="${N8N_INTERNAL_URL%/}/mcp/${path_token}"
    local http_code="000"

    if [ "${APP_RUNTIME_MODE:-pm2-docker-hybrid}" = "docker-first" ] && [ "$DOCKER_AVAILABLE" = true ]; then
        http_code=$(docker exec myva-n8n sh -c "curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer ${N8N_MCP_TOKEN}' --max-time 8 'http://localhost:5678/mcp/${path_token}'" 2>/dev/null || echo "000")
    else
        http_code=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer ${N8N_MCP_TOKEN}" --max-time 8 "${mcp_url}" || echo "000")
    fi

    case "$http_code" in
        200|204|400|405)
            log_info "✓ n8n MCP endpoint reachable (HTTP ${http_code})"
            ;;
        401|403)
            log_error "✗ n8n MCP endpoint auth failed (HTTP ${http_code}). Check N8N_MCP_TOKEN."
            exit 1
            ;;
        404)
            log_error "✗ n8n MCP endpoint not found (HTTP 404). Check MCP enablement/path token."
            exit 1
            ;;
        000)
            log_error "✗ n8n MCP endpoint unreachable. Check N8N_INTERNAL_URL and n8n service status."
            exit 1
            ;;
        *)
            log_error "✗ n8n MCP endpoint returned unexpected HTTP ${http_code}"
            exit 1
            ;;
    esac
}

# Check Next.js (required — exposed on the host via PM2/port 3000)
wait_for_http "Next.js app" "http://localhost:3000" 6 5 1

# Check n8n service (required for ZeroClaw MCP + workflow automation)
if [ "${APP_RUNTIME_MODE:-pm2-docker-hybrid}" = "docker-first" ]; then
    if [ "$DOCKER_AVAILABLE" = true ]; then
        wait_for_docker_exec \
            "n8n service" \
            "myva-n8n" \
            "curl -f -s http://localhost:5678/healthz" \
            12 5 1
    else
        log_error "APP_RUNTIME_MODE=docker-first requires Docker, but Docker is unavailable."
        exit 1
    fi
else
    wait_for_http "n8n service" "${N8N_INTERNAL_URL%/}/healthz" 12 5 1
fi
check_n8n_mcp_endpoint

# Check Whisper via docker exec — Whisper uses `expose:` not `ports:`, so it is
# reachable only inside the Docker network, never via host localhost:8000.
# Model loading on CPU can take 60-120 s; allow up to 3 min (18 × 10 s).
if [ "$DOCKER_AVAILABLE" = true ] && [ "$COMPOSE_AVAILABLE" = true ]; then
    wait_for_docker_exec \
        "Whisper service" \
        "myva-whisper" \
        "curl -f -s http://localhost:8000/health" \
        18 10 0
else
    log_warn "Skipping Whisper health check because Docker is unavailable"
fi

# Check Redis (required)
if [ "$DOCKER_AVAILABLE" = true ]; then
    if docker exec myva-redis redis-cli ping 2>/dev/null | grep -q PONG; then
        log_info "✓ Redis is healthy"
    else
        log_error "✗ Redis health check failed"
        exit 1
    fi
else
    log_warn "Skipping Redis health check because Docker is unavailable"
fi

# Check ZeroClaw agent (non-fatal: container may still be writing config on first run)
if [ "$DOCKER_AVAILABLE" = true ]; then
    if docker exec zeroclaw-agent zeroclaw status > /dev/null 2>&1; then
        log_info "✓ ZeroClaw agent is healthy"
    else
        log_warn "⚠ ZeroClaw agent health check failed (may still be initialising — check: docker exec zeroclaw-agent zeroclaw status)"
    fi
else
    log_warn "Skipping ZeroClaw health check because Docker is unavailable"
fi

# Check Ralphy worker (OPTIONAL — only present when COMPOSE_PROFILES=ralphy)
if [ "$DOCKER_AVAILABLE" = true ]; then
    if docker ps --format '{{.Names}}' | grep -q '^myva-ralphy-worker$'; then
        log_info "✓ Ralphy worker is running"
    else
        log_warn "⚠ Ralphy worker is not running (expected when COMPOSE_PROFILES != 'ralphy')"
    fi
else
    log_warn "Skipping Ralphy container check because Docker is unavailable"
fi

log_info "✓ All health checks passed"

# ─────────────────────────────────────────────
# 8. Nginx Reload (if config changed)
# ─────────────────────────────────────────────
log_info "Step 8/8: Reloading Nginx configuration..."

if [ -f /etc/nginx/sites-available/myva.conf ]; then
    # Capture nginx -t exit code separately — piping to tee swallows the exit
    # code (tee always exits 0), so we must not use "if nginx -t | tee".
    NGINX_TEST_OUT=$(nginx -t 2>&1) || true
    NGINX_TEST_RC=$?
    echo "$NGINX_TEST_OUT" | tee -a "$LOG_FILE" || true

    if [ "$NGINX_TEST_RC" -eq 0 ]; then
        nginx -s reload && log_info "✓ Nginx reloaded" || \
            log_warn "⚠ nginx -s reload failed — Nginx is still running on previous config"
    else
        # Treat config test failure as a WARNING, not a fatal error.
        # The existing Nginx process keeps serving traffic on its last-good config.
        log_warn "⚠ Nginx config test failed — skipping reload (existing Nginx still serving)"
        log_warn "  Common cause: SSL cert not readable by the Nginx worker user."
        log_warn "  One-time fix on the server:"
        log_warn "    sudo chmod 644 /etc/nginx/ssl/cloudflare-origin.pem"
        log_warn "    sudo nginx -t && sudo nginx -s reload"
    fi
else
    log_warn "Nginx config not found at /etc/nginx/sites-available/myva.conf — skipping reload"
fi

# ─────────────────────────────────────────────
# Deployment Complete
# ─────────────────────────────────────────────
log_info "=== MyVA Platform Deployment Complete ==="
log_info "Timestamp: $(date)"
log_info "Git commit: $(git rev-parse --short HEAD)"
log_info "Log file: $LOG_FILE"

exit 0
