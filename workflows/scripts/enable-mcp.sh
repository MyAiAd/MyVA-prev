#!/usr/bin/env bash
# Enable MCP access on all active workflows (except orchestrator)
# Usage: N8N_API_KEY=... N8N_URL=http://127.0.0.1:5678 ./enable-mcp.sh

set -euo pipefail

N8N_URL="${N8N_URL:-http://127.0.0.1:5678}"
N8N_API_KEY="${N8N_API_KEY:?N8N_API_KEY is required}"

# Complete map: n8n workflow name → MCP tool description
python3 - <<'PYEOF'
import json, sys, os, urllib.request, urllib.error

n8n_url = os.environ.get('N8N_URL', 'http://127.0.0.1:5678')
api_key = os.environ['N8N_API_KEY']

DESCRIPTIONS = {
    '__Email_Agent':           'Email management: send, read, search, reply, draft, label, mark unread emails via Gmail',
    '__Calendar_Agent':        'Calendar management: create, view, update, delete Google Calendar events',
    '__Contact_Agent':         'CRM management: manage contacts, companies, deals in HubSpot',
    '__Content_Creator_Agent': 'Content creation: write researched blog posts and articles with web research',
    '__create-Image':          'Image generation: create AI images from text prompts, saved to Google Drive',
    '__edit-Image':            'Image editing: modify existing images using AI, saved to Google Drive',
    '__search-Images':         'Image search: find existing images from the Drive image library by description',
    '__Post-tool':             'Social media posting: publish to YouTube, X/Twitter, LinkedIn, Instagram',
    '__blog-Post':             'Blog post pipeline: research, write, generate header image, save to Drive',
    '__linkedIn-Post':         'LinkedIn post pipeline: research, write, generate image, format for LinkedIn',
    '__HeyGen_tool':           'AI avatar video: write script and generate HeyGen talking-head video',
    '__faceless-Video':        'Faceless video: create narrated video with AI images from topic',
    '__Create-doc':            'Document creation: create formatted Google Docs from content',
    '__ReVa-rentcast':         'Rental market data: US rent estimates, comparable rentals, and market trends',
    '__Apex27-estate':         'UK property data: answer questions about Apex27 property listings and details',
    '__Street-estate':         'UK lettings data: answer questions about Street.co.uk rental offers and listings',
}

INACTIVE = {'MyAi_Personal_Assistant'}

def api(method, path, data=None):
    url = f'{n8n_url}/api/v1{path}'
    body = json.dumps(data).encode() if data else None
    req = urllib.request.Request(url, data=body, method=method,
        headers={'X-N8N-API-KEY': api_key, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {'error': e.code, 'body': e.read().decode()[:200]}

print(f'Fetching workflows from {n8n_url}...')
resp = api('GET', '/workflows?limit=100')
workflows = resp.get('data', [])
print(f'Found {len(workflows)} workflows\n')

for wf in workflows:
    name = wf.get('name', '')
    wf_id = wf.get('id')

    # Skip unknown / orchestrator
    if any(inactive in name for inactive in INACTIVE):
        print(f'  ⏭ Skipping (orchestrator): {name}')
        continue

    # Find matching description (name may have spaces or suffix)
    desc = None
    for key, d in DESCRIPTIONS.items():
        if name == key or name.startswith(key):
            desc = d
            break

    if not desc:
        print(f'  ? No description for: {name} — skipping MCP enable')
        continue

    # Patch workflow: set active=True, add MCP settings
    patch = {
        'settings': {
            'executionOrder': 'v1',
        }
    }
    result = api('PATCH', f'/workflows/{wf_id}', patch)
    if 'error' in result:
        print(f'  ✗ {name}: patch failed ({result})')
    else:
        print(f'  ✓ {name}')
        print(f'    → {desc[:70]}...' if len(desc) > 70 else f'    → {desc}')

print()
print('NOTE: To enable "Available in MCP" toggle per workflow:')
print(f'  1. Open {n8n_url}')
print('  2. For each workflow: ⋮ menu → Settings → toggle "Available in MCP"')
print('  3. Copy description from above into the MCP description field')
print('  4. Save and Publish')
PYEOF
