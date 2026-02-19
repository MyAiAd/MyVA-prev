#!/usr/bin/env python3
"""
Idempotent n8n workflow sync helper.

Modes:
  - full          : import/update workflows + apply active/MCP settings
  - import        : import/update workflows only
  - mcp           : apply active/MCP settings to already imported workflows
  - orchestrator  : disable orchestrator workflow only
  - verify        : assert curated MCP toolset state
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


def match_description_key(name: str) -> Optional[str]:
    for key in DESCRIPTIONS:
        if name == key or name.startswith(key):
            return key
    return None


def read_mcp_state(settings: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(settings, dict):
        return {"enabled": False, "description": ""}

    mcp_obj = settings.get("mcp")
    if isinstance(mcp_obj, dict):
        enabled = bool(mcp_obj.get("enabled", False))
        description = str(mcp_obj.get("description", "") or "")
        return {"enabled": enabled, "description": description}

    enabled = bool(
        settings.get("availableInMcp")
        or settings.get("availableInMCP")
        or settings.get("mcpEnabled")
    )
    description = str(settings.get("mcpDescription", "") or "")
    return {"enabled": enabled, "description": description}


def resolve_toolset_policy(name: str) -> Dict[str, Any]:
    if is_orchestrator(name):
        return {
            "target": False,
            "active": False,
            "mcp_enabled": False,
            "description": "INACTIVE - retired orchestrator",
        }

    description = match_description(name)
    if description:
        return {
            "target": True,
            "active": True,
            "mcp_enabled": True,
            "description": description,
        }

    return {
        "target": False,
        "active": None,
        "mcp_enabled": False,
        "description": "Not exposed via MCP (not in curated toolset)",
    }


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

    policy = resolve_toolset_policy(name)

    # Keep orchestrator inactive and target tools active.
    if policy["active"] is not None:
        patch_active_state(workflow_id, bool(policy["active"]))

    details = api("GET", f"/workflows/{workflow_id}")
    settings = details.get("settings", {}) if isinstance(details, dict) else {}
    success = try_patch_mcp_settings(
        workflow_id,
        settings,
        bool(policy["mcp_enabled"]),
        str(policy["description"]),
    )

    if success:
        state = "enabled" if policy["mcp_enabled"] else "disabled"
        scope = "target" if policy["target"] else "non-target"
        print(f"✓ MCP {state}: {name} ({scope})")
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


def verify_curated_toolset() -> None:
    workflows = list_workflows()
    if not workflows:
        fail("No workflows returned from n8n API")

    missing_targets: List[str] = []
    target_failures: List[str] = []
    orchestrator_failures: List[str] = []
    unlisted_mcp_enabled: List[str] = []
    found_targets = {key: [] for key in DESCRIPTIONS.keys()}

    for workflow in workflows:
        workflow_id = workflow.get("id")
        name = workflow.get("name", "")
        if not workflow_id or not name:
            continue

        details = api("GET", f"/workflows/{workflow_id}")
        active = bool(details.get("active", False))
        settings = details.get("settings", {}) if isinstance(details, dict) else {}
        mcp_state = read_mcp_state(settings)
        mcp_enabled = bool(mcp_state["enabled"])
        mcp_description = str(mcp_state["description"] or "").strip()

        matched_key = match_description_key(name)
        if matched_key:
            found_targets[matched_key].append(name)
            expected_description = DESCRIPTIONS[matched_key].strip()
            if not active:
                target_failures.append(f"{name}: expected active=true")
            if not mcp_enabled:
                target_failures.append(f"{name}: expected MCP enabled=true")
            if mcp_description != expected_description:
                target_failures.append(
                    f"{name}: expected MCP description '{expected_description}', got '{mcp_description}'"
                )
            continue

        if is_orchestrator(name):
            if active:
                orchestrator_failures.append(f"{name}: expected active=false")
            if mcp_enabled:
                orchestrator_failures.append(f"{name}: expected MCP enabled=false")
            continue

        if mcp_enabled:
            unlisted_mcp_enabled.append(name)

    for target_name, matches in found_targets.items():
        if not matches:
            missing_targets.append(target_name)

    if missing_targets or target_failures or orchestrator_failures or unlisted_mcp_enabled:
        if missing_targets:
            print("✗ Missing target workflows:")
            for item in missing_targets:
                print(f"  - {item}")
        if target_failures:
            print("✗ Target workflow failures:")
            for item in target_failures:
                print(f"  - {item}")
        if orchestrator_failures:
            print("✗ Orchestrator policy failures:")
            for item in orchestrator_failures:
                print(f"  - {item}")
        if unlisted_mcp_enabled:
            print("✗ Non-target workflows exposed via MCP:")
            for item in unlisted_mcp_enabled:
                print(f"  - {item}")
        fail("Curated MCP toolset verification failed")

    print(
        f"✓ Curated MCP toolset verified ({len(DESCRIPTIONS)} targets enabled, orchestrator disabled, non-target MCP exposure blocked)."
    )


def run(mode: str) -> None:
    print(f"n8n URL: {N8N_URL}")
    print(f"mode: {mode}")

    if mode == "orchestrator":
        disable_orchestrator_only()
        return

    if mode == "verify":
        verify_curated_toolset()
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
        choices=["full", "import", "mcp", "orchestrator", "verify"],
        default="full",
        help="Sync mode (default: full)",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    run(args.mode)
