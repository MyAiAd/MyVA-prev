#!/usr/bin/env bash
# N8N-US-036: Hetzner production dry-run + rollback drill
# Usage:
#   N8N_API_KEY=... N8N_INTERNAL_URL=http://127.0.0.1:5678 bash scripts/n8n-hetzner-drill.sh [--with-rollback]

set -euo pipefail

WITH_ROLLBACK=false
for arg in "$@"; do
  if [ "$arg" = "--help" ] || [ "$arg" = "-h" ]; then
    echo "Usage: N8N_API_KEY=... N8N_INTERNAL_URL=http://127.0.0.1:5678 bash scripts/n8n-hetzner-drill.sh [--with-rollback]"
    exit 0
  fi
  if [ "$arg" = "--with-rollback" ]; then
    WITH_ROLLBACK=true
  fi
done

TIMESTAMP="$(date '+%Y%m%d-%H%M%S')"
OUT_DIR="${N8N_DRILL_OUT_DIR:-./drills/n8n-uat-${TIMESTAMP}}"
LOG_FILE="${OUT_DIR}/drill.log"
STEPS_FILE="${OUT_DIR}/steps.tsv"

mkdir -p "$OUT_DIR"
touch "$LOG_FILE" "$STEPS_FILE"

log() {
  local level="$1"
  shift
  local msg="$*"
  printf '%s [%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$level" "$msg" | tee -a "$LOG_FILE"
}

run_step() {
  local step_name="$1"
  shift
  local started ended duration
  started="$(date +%s)"
  log "INFO" "START: ${step_name}"
  if "$@" >>"$LOG_FILE" 2>&1; then
    ended="$(date +%s)"
    duration="$((ended - started))"
    printf '%s\tPASS\t%s\n' "$step_name" "$duration" >>"$STEPS_FILE"
    log "INFO" "PASS: ${step_name} (${duration}s)"
  else
    ended="$(date +%s)"
    duration="$((ended - started))"
    printf '%s\tFAIL\t%s\n' "$step_name" "$duration" >>"$STEPS_FILE"
    log "ERROR" "FAIL: ${step_name} (${duration}s)"
    exit 1
  fi
}

require_env() {
  local var_name="$1"
  if [ -z "${!var_name:-}" ]; then
    log "ERROR" "Missing required env var: ${var_name}"
    exit 1
  fi
}

require_env "N8N_API_KEY"
require_env "N8N_INTERNAL_URL"

log "INFO" "Writing drill artifacts to: ${OUT_DIR}"
log "INFO" "Rollback mode: ${WITH_ROLLBACK}"
log "INFO" "Git commit: $(git rev-parse --short HEAD)"

run_step "Deploy precheck" bash scripts/deploy.sh --precheck-only
run_step "Next.js health check" curl -fsS "http://localhost:3000"
run_step "n8n health check" curl -fsS "${N8N_INTERNAL_URL%/}/healthz"
run_step "Workflow MCP verification" python3 workflows/scripts/sync-workflows.py --mode verify
run_step "n8n backup snapshot" python3 scripts/n8n-backup.py --out-dir "${OUT_DIR}/backups"

if [ "$WITH_ROLLBACK" = true ]; then
  LATEST_BACKUP="$(ls -1dt "${OUT_DIR}"/backups/n8n-backup-* | head -1)"
  run_step "n8n restore dry-run" python3 scripts/n8n-restore.py --backup-dir "$LATEST_BACKUP" --dry-run
fi

{
  echo "# N8N Hetzner Drill Summary"
  echo
  echo "- Timestamp: ${TIMESTAMP}"
  echo "- Git commit: $(git rev-parse --short HEAD)"
  echo "- Output dir: ${OUT_DIR}"
  echo "- Rollback mode: ${WITH_ROLLBACK}"
  echo
  echo "## Step Results"
  echo
  echo "| Step | Status | Duration (s) |"
  echo "|---|---|---|"
  while IFS=$'\t' read -r step status duration; do
    echo "| ${step} | ${status} | ${duration} |"
  done <"$STEPS_FILE"
  echo
  echo "## Evidence Files"
  echo
  echo "- Drill log: \`${LOG_FILE}\`"
  echo "- Step timing data: \`${STEPS_FILE}\`"
  echo "- Backup artifacts: \`${OUT_DIR}/backups\`"
} >"${OUT_DIR}/SUMMARY.md"

log "INFO" "Drill complete. Summary: ${OUT_DIR}/SUMMARY.md"
