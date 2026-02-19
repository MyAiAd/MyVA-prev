#!/usr/bin/env bash
# Apply MCP metadata/toggles on already imported workflows
# Usage: N8N_API_KEY=... N8N_URL=http://127.0.0.1:5678 ./enable-mcp.sh

set -euo pipefail

N8N_URL="${N8N_URL:-http://127.0.0.1:5678}"
N8N_API_KEY="${N8N_API_KEY:?N8N_API_KEY is required}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
python3 "$SCRIPT_DIR/sync-workflows.py" --mode mcp
python3 "$SCRIPT_DIR/sync-workflows.py" --mode verify
