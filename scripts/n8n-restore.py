#!/usr/bin/env python3
"""
Restore n8n workflows from a backup directory created by scripts/n8n-backup.py.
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


def fail(msg: str) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def api(method: str, path: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    if not N8N_API_KEY:
        fail("N8N_API_KEY is required")
    url = f"{N8N_URL}/api/v1{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url=url,
        data=data,
        method=method,
        headers={
            "X-N8N-API-KEY": N8N_API_KEY,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{method} {path} -> HTTP {err.code}: {body[:400]}") from err
    except urllib.error.URLError as err:
        raise RuntimeError(f"{method} {path} -> URL error: {err}") from err


def workflow_restore_payload(source: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "name": source.get("name"),
        "nodes": source.get("nodes", []),
        "connections": source.get("connections", {}),
        "settings": source.get("settings", {}),
        "active": bool(source.get("active", True)),
    }


def load_backup_workflows(backup_dir: pathlib.Path) -> List[Dict[str, Any]]:
    workflows_dir = backup_dir / "workflows"
    if not workflows_dir.exists():
        fail(f"Backup workflows directory not found: {workflows_dir}")
    workflows: List[Dict[str, Any]] = []
    for file_path in sorted(workflows_dir.glob("*.json")):
        workflows.append(json.loads(file_path.read_text(encoding="utf-8")))
    if not workflows:
        fail(f"No workflow files found in {workflows_dir}")
    return workflows


def upsert_workflow(payload: Dict[str, Any], existing_by_name: Dict[str, Dict[str, Any]], dry_run: bool) -> str:
    name = payload.get("name", "")
    if not name:
        return "skipped (missing name)"

    existing = existing_by_name.get(name)
    if existing:
        workflow_id = existing.get("id")
        if dry_run:
            return f"would update id={workflow_id}"
        api("PATCH", f"/workflows/{workflow_id}", payload)
        return f"updated id={workflow_id}"

    if dry_run:
        return "would create"
    created = api("POST", "/workflows", payload)
    return f"created id={created.get('id', 'unknown')}"


def run(backup_dir: pathlib.Path, dry_run: bool) -> None:
    if not backup_dir.exists():
        fail(f"Backup directory not found: {backup_dir}")

    workflows = load_backup_workflows(backup_dir)
    existing = api("GET", "/workflows?limit=250").get("data", [])
    existing_by_name = {w.get("name", ""): w for w in existing}

    updated = 0
    created = 0
    for source in workflows:
        payload = workflow_restore_payload(source)
        result = upsert_workflow(payload, existing_by_name, dry_run=dry_run)
        name = payload.get("name", "unnamed")
        print(f"{name}: {result}")
        if result.startswith("updated") or result.startswith("would update"):
            updated += 1
        elif result.startswith("created") or result.startswith("would create"):
            created += 1

    print("")
    mode = "dry-run" if dry_run else "apply"
    print(f"restore mode: {mode}")
    print(f"workflows processed: {len(workflows)}")
    print(f"updated: {updated}")
    print(f"created: {created}")
    print("")
    print("note: credentials are not restored from backup metadata.")
    print("credential values should be re-provisioned from Vault via MyVA connection flows.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Restore n8n workflows from backup")
    parser.add_argument("--backup-dir", required=True, help="Path to backup directory")
    parser.add_argument("--dry-run", action="store_true", help="Print actions without modifying n8n")
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    run(pathlib.Path(args.backup_dir).resolve(), dry_run=args.dry_run)
