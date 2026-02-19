#!/usr/bin/env bash
# Idempotent workflow import/update + MCP sync
# Usage: N8N_API_KEY=... N8N_URL=http://127.0.0.1:5678 ./import-workflows.sh

set -euo pipefail

N8N_URL="${N8N_URL:-http://127.0.0.1:5678}"
N8N_API_KEY="${N8N_API_KEY:?N8N_API_KEY is required}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

python3 "$SCRIPT_DIR/sync-workflows.py" --mode full
python3 "$SCRIPT_DIR/sync-workflows.py" --mode verify
