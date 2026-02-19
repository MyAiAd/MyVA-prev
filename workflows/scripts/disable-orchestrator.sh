#!/usr/bin/env bash
# US-018: Disable MyAi_Personal_Assistant orchestrator
# ZeroClaw is now the brain — n8n is the hands.

set -euo pipefail

N8N_URL="${N8N_URL:-http://127.0.0.1:5678}"
N8N_API_KEY="${N8N_API_KEY:?N8N_API_KEY is required}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
python3 "$SCRIPT_DIR/sync-workflows.py" --mode orchestrator
python3 "$SCRIPT_DIR/sync-workflows.py" --mode verify
