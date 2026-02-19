#!/usr/bin/env python3
"""
Idempotent n8n workflow sync helper.

Modes:
  - full          : import/update workflows + apply active/MCP settings
  - import        : import/update workflows only
  - mcp           : apply active/MCP settings to already imported workflows
  - orchestrator  : disable orchestrator workflow only
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional


N8N_URL = os.environ.get("N8N_URL", "http://127.0.0.1:5678").rstrip("/")
N8N_API_KEY = os.environ.get("N8N_API_KEY", "")
WORKFLOWS_DIR = pathlib.Path(__file__).resolve().parent.parent

ORCHESTRATOR_HINTS = ("MyAi_Personal_Assistant", "Personal_Assistant")
SKIP_FILES = {"__Street-estate (6).json"}

DESCRIPTIONS: Dict[str, str] = {
    "__Email_Agent": "Email management: send, read, search, reply, draft, label, mark unread emails via Gmail",
    "__Calendar_Agent": "Calendar management: create, view, update, delete Google Calendar events",
    "__Contact_Agent": "CRM management: manage contacts, companies, deals in HubSpot",
    "__Content_Creator_Agent": "Content creation: write researched blog posts and articles with web research",
    "__create-Image": "Image generation: create AI images from text prompts, saved to Google Drive",
    "__edit-Image": "Image editing: modify existing images using AI, saved to Google Drive",
    "__search-Images": "Image search: find existing images from the Drive image library by description",
    "__Post-tool": "Social media posting: publish to YouTube, X/Twitter, LinkedIn, Instagram",
    "__blog-Post": "Blog post pipeline: research, write, generate header image, save to Drive",
    "__linkedIn-Post": "LinkedIn post pipeline: research, write, generate image, format for LinkedIn",
    "__HeyGen_tool": "AI avatar video: write script and generate HeyGen talking-head video",
    "__faceless-Video": "Faceless video: create narrated video with AI images from topic",
    "__Create-doc": "Document creation: create formatted Google Docs from content",
    "__ReVa-rentcast": "Rental market data: US rent estimates, comparable rentals, and market trends",
    "__Apex27-estate": "UK property data: answer questions about Apex27 property listings and details",
    "__Street-estate": "UK lettings data: answer questions about Street.co.uk rental offers and listings",
}


def fail(msg: str) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def api(method: str, path: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    if not N8N_API_KEY:
        fail("N8N_API_KEY is required")

    url = f"{N8N_URL}/api/v1{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        url=url,
        data=data,
        method=method,
        headers={
            "X-N8N-API-KEY": N8N_API_KEY,
            "Content-Type": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{method} {path} -> HTTP {err.code}: {body[:400]}") from err
    except urllib.error.URLError as err:
        raise RuntimeError(f"{method} {path} -> URL error: {err}") from err


def list_workflow_files() -> List[pathlib.Path]:
    files = sorted(p for p in WORKFLOWS_DIR.glob("*.json") if p.name not in SKIP_FILES)
    return files


def list_workflows() -> List[Dict[str, Any]]:
    response = api("GET", "/workflows?limit=250")
    return response.get("data", [])


def is_orchestrator(name: str) -> bool:
    return any(hint in name for hint in ORCHESTRATOR_HINTS)


def match_description(name: str) -> Optional[str]:
    for key, value in DESCRIPTIONS.items():
        if name == key or name.startswith(key):
            return value
    return None


def workflow_payload_from_file(file_path: pathlib.Path) -> Dict[str, Any]:
    source = json.loads(file_path.read_text(encoding="utf-8"))
    return {
        "name": source.get("name", file_path.stem),
        "nodes": source.get("nodes", []),
        "connections": source.get("connections", {}),
        "settings": source.get("settings", {}),
        "active": bool(source.get("active", True)),
    }


def upsert_workflow(file_path: pathlib.Path, existing_by_name: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    payload = workflow_payload_from_file(file_path)
    name = payload["name"]
    existing = existing_by_name.get(name)

    if existing:
        workflow_id = existing["id"]
        updated = api("PATCH", f"/workflows/{workflow_id}", payload)
        print(f"↻ updated: {name} (id={workflow_id})")
        return updated

    created = api("POST", "/workflows", payload)
    print(f"+ created: {name} (id={created.get('id', 'unknown')})")
    return created


def patch_active_state(workflow_id: str, active: bool) -> None:
    api("PATCH", f"/workflows/{workflow_id}", {"active": active})


def try_patch_mcp_settings(workflow_id: str, existing_settings: Dict[str, Any], enabled: bool, description: str) -> bool:
    candidates = [
        {"availableInMcp": enabled, "mcpDescription": description},
        {"availableInMCP": enabled, "mcpDescription": description},
        {"mcpEnabled": enabled, "mcpDescription": description},
        {"mcp": {"enabled": enabled, "description": description}},
    ]

    for candidate in candidates:
        merged = dict(existing_settings or {})
        merged.update(candidate)
        try:
            api("PATCH", f"/workflows/{workflow_id}", {"settings": merged})
            return True
        except RuntimeError:
            continue
    return False


def apply_mcp_settings(workflow: Dict[str, Any]) -> None:
    workflow_id = workflow.get("id")
    name = workflow.get("name", "")
    if not workflow_id or not name:
        return

    enabled = not is_orchestrator(name)
    description = match_description(name) or ("INACTIVE - retired orchestrator" if not enabled else "")

    # Keep orchestrator inactive. Everything else should stay active by default.
    patch_active_state(workflow_id, enabled)

    details = api("GET", f"/workflows/{workflow_id}")
    settings = details.get("settings", {}) if isinstance(details, dict) else {}
    success = try_patch_mcp_settings(workflow_id, settings, enabled, description)

    if success:
        state = "enabled" if enabled else "disabled"
        print(f"✓ MCP {state}: {name}")
    else:
        print(f"⚠ MCP settings not updated via API for: {name} (manual UI toggle may still be required)")


def disable_orchestrator_only() -> None:
    workflows = list_workflows()
    found = [w for w in workflows if is_orchestrator(w.get("name", ""))]
    if not found:
        print("No orchestrator workflow found.")
        return
    for workflow in found:
        workflow_id = workflow["id"]
        patch_active_state(workflow_id, False)
        apply_mcp_settings({"id": workflow_id, "name": workflow.get("name", "")})


def run(mode: str) -> None:
    print(f"n8n URL: {N8N_URL}")
    print(f"mode: {mode}")

    if mode == "orchestrator":
        disable_orchestrator_only()
        return

    existing = list_workflows()
    existing_by_name = {w.get("name", ""): w for w in existing}

    synced_workflows: List[Dict[str, Any]] = []
    if mode in {"full", "import"}:
        files = list_workflow_files()
        if not files:
            fail(f"No workflow json files found in {WORKFLOWS_DIR}")

        for file_path in files:
            try:
                synced = upsert_workflow(file_path, existing_by_name)
                synced_workflows.append(synced)
                name = synced.get("name")
                if name:
                    existing_by_name[name] = synced
            except RuntimeError as err:
                print(f"✗ sync failed for {file_path.name}: {err}")
                raise

    if mode in {"full", "mcp"}:
        workflows = list_workflows()
        for workflow in workflows:
            apply_mcp_settings(workflow)

    print("Done.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Idempotent n8n workflow sync")
    parser.add_argument(
        "--mode",
        choices=["full", "import", "mcp", "orchestrator"],
        default="full",
        help="Sync mode (default: full)",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    run(args.mode)
