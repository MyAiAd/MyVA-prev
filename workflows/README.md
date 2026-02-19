# n8n Workflow Integration — Import Guide

## US-007 through US-017: Workflow Adaptation

The 13 n8n workflows in this directory are adapted for multi-tenant use in MyVA.
Each workflow has been modified from the original single-tenant versions to:

1. Accept `user_id` as an input parameter
2. Retrieve credentials at runtime from `POST /api/internal/vault/get-credential`
3. Remove Telegram delivery (ZeroClaw handles delivery to the user)
4. Enable MCP access with descriptive tool descriptions

## Sync Workflows (Idempotent)

```bash
# Set your n8n API key (from n8n Settings > API)
export N8N_API_KEY=your_api_key_here
export N8N_URL=http://localhost:5678  # or http://n8n:5678 from inside Docker

# Import/update workflows and apply MCP metadata
./scripts/import-workflows.sh
```

The sync script is idempotent:
- Existing workflows are updated in place by name
- Missing workflows are created
- Re-running does not create duplicate copies
- Curated MCP verification runs after sync and fails if target tools are missing/misconfigured

## Workflow Descriptions (MCP Tool Names)

| Workflow | MCP Tool Description | Required Connection |
|---|---|---|
| `__Email_Agent.json` | Email management: send, read, search, reply, draft, label, mark unread emails via Gmail | Google |
| `__Calendar_Agent.json` | Calendar management: create, view, update, delete Google Calendar events | Google |
| `__Contact_Agent.json` | CRM management: manage contacts, companies, deals in HubSpot | HubSpot |
| `__Content_Creator_Agent.json` | Content creation: write researched blog posts and articles with web research | OpenAI + Tavily |
| `__create-Image.json` | Image generation: create AI images from text prompts, saved to Google Drive | OpenAI + Google |
| `__edit-Image.json` | Image editing: modify existing images using AI, saved to Google Drive | OpenAI + Google |
| `__search-Images.json` | Image search: find existing images from the Drive image library by description | Google (Sheets + Drive) + OpenRouter |
| `__Post-tool (1).json` | Social media posting: publish to YouTube, X/Twitter, LinkedIn, Instagram | Google + Twitter/LinkedIn/Instagram |
| `__blog-Post.json` | Blog post pipeline: research, write, generate header image, save to Drive | OpenAI + Google + Tavily |
| `__linkedIn-Post.json` | LinkedIn post pipeline: research, write, generate image, format for LinkedIn | OpenAI + LinkedIn + Google |
| `__HeyGen_tool.json` | AI avatar video: write script and generate HeyGen talking-head video | HeyGen + Tavily |
| `__faceless-Video.json` | Faceless video: create narrated video with AI images from topic | OpenAI + Google |
| `__Create-doc.json` | Document creation: create formatted Google Docs from content | Google |
| `__ReVa-rentcast.json` | Rental market data: US rent estimates, comparable rentals, and market trends via RentCast | RentCast + OpenAI |
| `__Apex27-estate.json` | UK property data: answer questions about Apex27 property listings and details | OpenAI |
| `__Street-estate.json` | UK lettings data: answer questions about Street.co.uk rental offers and listings | OpenAI |
| `__Gmail_Push_Ingest.json` | Proactive trigger ingest: normalize Gmail push payloads and forward to `/api/n8n/gmail-push` | Google (push metadata) |
| `__Calendar_Push_Ingest.json` | Proactive trigger ingest: normalize Calendar webhook payloads and forward to `/api/n8n/calendar-push` | Google (push metadata) |
| `MyAi_Personal_Assistant (3).json` | INACTIVE — retired. ZeroClaw is now the orchestrator. | — |

> **Note:** `__Street-estate.json` is the canonical Street workflow export in this repository.
> **Note:** Proactive ingest workflows call back into MyVA using:
> - `MYVA_INTERNAL_BASE_URL` (preferred), or
> - `NEXT_PUBLIC_SITE_URL`, or fallback `http://host.docker.internal:3000`
>
> Ensure `INTERNAL_SERVICE_TOKEN` (or `N8N_INTERNAL_SERVICE_TOKEN`) is available in n8n env.

## Multi-Tenant Credential Pattern

Each workflow follows this pattern at the start:

```
[MCP Trigger / Webhook Trigger]
    ↓
[HTTP Request: Get Google refresh token]
  POST http://myva-app:3000/api/internal/vault/get-credential
  Headers: X-Internal-Token: ${INTERNAL_SERVICE_TOKEN}
  Body: { user_id: "{{ $json.user_id }}", credential_type: "google_refresh" }
    ↓
[Use credential in Gmail/Calendar/Drive nodes]
```

## MCP Metadata / Toggle Sync

If workflows are already imported and you only want to re-apply MCP metadata:

```bash
./scripts/enable-mcp.sh
```

> Note: n8n MCP settings fields may vary by n8n version.  
> The sync script applies multiple API payload variants and will print a warning if your instance requires manual UI toggles.
> The script then runs `--mode verify` to enforce that only the curated toolset is MCP-exposed.

You can run verification directly:

```bash
./scripts/sync-workflows.py --mode verify
```

## US-018: Disable Orchestrator

After all workflows are imported and MCP-enabled:

```bash
./scripts/disable-orchestrator.sh
```

This sets `MyAi_Personal_Assistant` to inactive and removes MCP access.
ZeroClaw becomes the sole orchestrator — it chains tools natively.
