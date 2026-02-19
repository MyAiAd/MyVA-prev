#!/usr/bin/env python3
"""
Backup n8n workflows + metadata via n8n REST API.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import pathlib
import re
import subprocess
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


def slug(value: str) -> str:
    clean = re.sub(r"[^a-zA-Z0-9._-]+", "_", value.strip())
    return clean[:120] or "workflow"


def maybe_dump_schema(target_dir: pathlib.Path) -> Optional[str]:
    dump_enabled = os.environ.get("N8N_DB_DUMP", "false").lower() == "true"
    if not dump_enabled:
        return None

    required = ["N8N_DB_HOST", "N8N_DB_PORT", "N8N_DB_NAME", "N8N_DB_USER", "N8N_DB_PASSWORD"]
    missing = [k for k in required if not os.environ.get(k)]
    if missing:
        print(f"warning: skipping DB dump; missing vars: {', '.join(missing)}")
        return None

    if not shutil_which("pg_dump"):
        print("warning: skipping DB dump; pg_dump not installed")
        return None

    out_file = target_dir / "db-n8n-schema.sql"
    cmd = [
        "pg_dump",
        "-h",
        os.environ["N8N_DB_HOST"],
        "-p",
        os.environ["N8N_DB_PORT"],
        "-U",
        os.environ["N8N_DB_USER"],
        "-d",
        os.environ["N8N_DB_NAME"],
        "-n",
        "n8n",
        "--no-owner",
        "--no-privileges",
        "-f",
        str(out_file),
    ]
    env = dict(os.environ)
    env["PGPASSWORD"] = os.environ["N8N_DB_PASSWORD"]
    try:
        subprocess.run(cmd, check=True, env=env, capture_output=True)
        return out_file.name
    except subprocess.CalledProcessError as err:
        print(f"warning: pg_dump failed: {err.stderr.decode(errors='replace')[:300]}")
        return None


def shutil_which(binary: str) -> bool:
    from shutil import which

    return which(binary) is not None


def run(output_root: pathlib.Path) -> None:
    timestamp = dt.datetime.utcnow().strftime("%Y%m%d-%H%M%S")
    backup_dir = output_root / f"n8n-backup-{timestamp}"
    workflows_dir = backup_dir / "workflows"
    workflows_dir.mkdir(parents=True, exist_ok=True)

    workflows_resp = api("GET", "/workflows?limit=250")
    workflows = workflows_resp.get("data", [])
    (backup_dir / "workflows-list.json").write_text(
        json.dumps(workflows_resp, indent=2), encoding="utf-8"
    )

    full_workflows: List[Dict[str, Any]] = []
    for wf in workflows:
        workflow_id = wf.get("id")
        if not workflow_id:
            continue
        details = api("GET", f"/workflows/{workflow_id}")
        full_workflows.append(details)
        name = details.get("name", f"workflow_{workflow_id}")
        (workflows_dir / f"{slug(name)}.json").write_text(
            json.dumps(details, indent=2), encoding="utf-8"
        )

    credentials_resp = api("GET", "/credentials")
    (backup_dir / "credentials-list.json").write_text(
        json.dumps(credentials_resp, indent=2), encoding="utf-8"
    )

    schema_file = maybe_dump_schema(backup_dir)
    manifest = {
        "created_at_utc": dt.datetime.utcnow().isoformat() + "Z",
        "n8n_url": N8N_URL,
        "workflows_count": len(full_workflows),
        "credentials_count": len(credentials_resp.get("data", [])),
        "files": {
            "workflows_list": "workflows-list.json",
            "credentials_list": "credentials-list.json",
            "workflows_dir": "workflows",
            "db_schema_dump": schema_file,
        },
    }
    (backup_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    print(f"backup created: {backup_dir}")
    print(f"workflows backed up: {len(full_workflows)}")
    print(f"credentials metadata backed up: {len(credentials_resp.get('data', []))}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Backup n8n workflows and metadata")
    parser.add_argument(
        "--out-dir",
        default="backups/n8n",
        help="Root output directory (default: backups/n8n)",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    run(pathlib.Path(args.out_dir).resolve())
