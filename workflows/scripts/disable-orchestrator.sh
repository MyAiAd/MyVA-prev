#!/usr/bin/env bash
# US-018: Disable MyAi_Personal_Assistant orchestrator
# ZeroClaw is now the brain — n8n is the hands.

set -euo pipefail

N8N_URL="${N8N_URL:-http://127.0.0.1:5678}"
N8N_API_KEY="${N8N_API_KEY:?N8N_API_KEY is required}"

echo "Fetching workflow list..."

ORCHESTRATOR_ID=$(curl -s \
  -H "X-N8N-API-KEY: $N8N_API_KEY" \
  "$N8N_URL/api/v1/workflows?limit=100" | \
  python3 -c "
import sys, json
data = json.load(sys.stdin).get('data', [])
for wf in data:
    if 'Personal_Assistant' in wf.get('name', '') or 'MyAi' in wf.get('name', ''):
        print(wf['id'])
        break
")

if [[ -z "$ORCHESTRATOR_ID" ]]; then
  echo "MyAi_Personal_Assistant workflow not found (may not be imported yet)"
  exit 0
fi

echo "Found orchestrator workflow: $ORCHESTRATOR_ID"
echo "Setting to INACTIVE (NOT deleted — kept for reference)..."

curl -s -X PATCH \
  "$N8N_URL/api/v1/workflows/$ORCHESTRATOR_ID" \
  -H "X-N8N-API-KEY: $N8N_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"active": false}' | python3 -c "import sys, json; d = json.load(sys.stdin); print('✓ Set to inactive:', d.get('active', '?'))"

echo ""
echo "✓ Orchestrator disabled. ZeroClaw is now the sole brain."
echo "  ZeroClaw handles multi-step tool chaining natively via its agent loop."
echo "  All 13 sub-agent workflows remain active and callable via MCP."
