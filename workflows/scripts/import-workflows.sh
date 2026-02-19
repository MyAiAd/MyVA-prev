#!/usr/bin/env bash
# Import all n8n workflows via REST API
# Usage: N8N_API_KEY=... N8N_URL=http://127.0.0.1:5678 ./import-workflows.sh

set -euo pipefail

N8N_URL="${N8N_URL:-http://127.0.0.1:5678}"
N8N_API_KEY="${N8N_API_KEY:?N8N_API_KEY is required}"
WORKFLOWS_DIR="$(dirname "$0")/.."

echo "Importing workflows to $N8N_URL..."

# __Street-estate (5) and (6) are identical exports of the same workflow.
# Skip (6) to avoid duplicate import.
SKIP_PATTERNS=("__Street-estate (6)")

for json_file in "$WORKFLOWS_DIR"/*.json; do
  workflow_name=$(basename "$json_file" .json)

  # Check if this file should be skipped
  skip=false
  for pattern in "${SKIP_PATTERNS[@]}"; do
    if [[ "$workflow_name" == "$pattern" ]]; then
      echo "  ⏭ Skipping duplicate: $workflow_name"
      skip=true
      break
    fi
  done
  [[ "$skip" == "true" ]] && continue

  echo "  → Importing: $workflow_name"
  
  response=$(curl -s -w "\n%{http_code}" \
    -X POST "$N8N_URL/api/v1/workflows" \
    -H "X-N8N-API-KEY: $N8N_API_KEY" \
    -H "Content-Type: application/json" \
    -d "@$json_file")
  
  http_code=$(echo "$response" | tail -n1)
  body=$(echo "$response" | head -n -1)
  
  if [[ "$http_code" == "200" || "$http_code" == "201" ]]; then
    wf_id=$(echo "$body" | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])" 2>/dev/null || echo "unknown")
    echo "    ✓ Imported (id: $wf_id)"
  else
    echo "    ✗ Failed (HTTP $http_code): $body"
  fi
done

echo ""
echo "Done. Run ./enable-mcp.sh to enable MCP access on all workflows."
