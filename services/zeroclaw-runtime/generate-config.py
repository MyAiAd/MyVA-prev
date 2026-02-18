#!/usr/bin/env python3
"""
ZeroClaw container startup config generator.

Reads environment variables and writes /root/.zeroclaw/config.toml before
the zeroclaw daemon starts. This lets secrets be injected at runtime rather
than baked into the image or committed as files.

Env vars consumed:
  ZEROCLAW_API_KEY / API_KEY   — Provider API key
  PROVIDER / ZEROCLAW_PROVIDER — Provider name (openrouter, anthropic, etc.)
  ZEROCLAW_MODEL               — Model identifier
  ZEROCLAW_TEMPERATURE         — Temperature (default: 0.7)
  TELEGRAM_BOT_TOKEN           — Telegram bot token (optional)
  TELEGRAM_ALLOWED_USERS       — Comma-separated Telegram user IDs (optional)
"""

import os
import sys

def q(s: str) -> str:
    """Escape a string for TOML double-quoted string."""
    return s.replace('\\', '\\\\').replace('"', '\\"')

def main():
    config_dir = os.environ.get("ZEROCLAW_CONFIG_DIR", "/root/.zeroclaw")
    config_path = os.path.join(config_dir, "config.toml")

    os.makedirs(config_dir, exist_ok=True)

    # Core settings
    api_key       = os.environ.get("ZEROCLAW_API_KEY") or os.environ.get("API_KEY", "")
    provider      = os.environ.get("PROVIDER") or os.environ.get("ZEROCLAW_PROVIDER", "openrouter")
    model         = os.environ.get("ZEROCLAW_MODEL", "openai/gpt-4o")
    temperature   = os.environ.get("ZEROCLAW_TEMPERATURE", "0.7")
    workspace_dir = os.environ.get("ZEROCLAW_WORKSPACE", f"{config_dir.rstrip('/.zeroclaw')}/workspace")

    # Validate temperature
    try:
        temp_float = float(temperature)
        if not (0.0 <= temp_float <= 2.0):
            temp_float = 0.7
    except ValueError:
        temp_float = 0.7

    # Telegram
    telegram_token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    telegram_users_raw = os.environ.get("TELEGRAM_ALLOWED_USERS", "")
    telegram_users = [u.strip() for u in telegram_users_raw.split(",") if u.strip()] if telegram_users_raw else []

    lines = [
        f'api_key = "{q(api_key)}"',
        f'default_provider = "{q(provider)}"',
        f'default_model = "{q(model)}"',
        f'default_temperature = {temp_float}',
        '',
        '[memory]',
        'backend = "sqlite"',
        'auto_save = true',
        '',
        '[autonomy]',
        'level = "supervised"',
        'workspace_only = true',
        'allowed_commands = ["git", "ls", "cat", "grep", "curl", "python3", "find", "echo", "pwd", "wc", "head", "tail", "mkdir", "cp", "mv", "rm", "touch"]',
        # forbidden_paths is required (no serde default) — list system paths that should never be accessed
        # NOTE: /root is intentionally omitted because the container default HOME is /root
        # NOTE: /state is intentionally omitted because per-project HOMEs live there
        'forbidden_paths = ["/etc", "/proc", "/sys", "/dev", "/boot", "/bin", "/sbin", "/usr", "~/.ssh", "~/.gnupg", "~/.aws"]',
        'max_actions_per_hour = 20',
        'max_cost_per_day_cents = 500',
        '',
        '[gateway]',
        'require_pairing = false',
        'allow_public_bind = false',
        'port = 3000',
        # Keep gateway loopback-only to avoid daemon bind warnings while
        # still allowing channel workers (Telegram, etc.) to run normally.
        'host = "127.0.0.1"',
    ]

    # channels_config.cli is a required field (no serde default)
    if telegram_token:
        users_toml = "[" + ", ".join(f'"{q(u)}"' for u in telegram_users) + "]"
        lines += [
            '',
            '[channels_config]',
            'cli = true',
            '',
            '[channels_config.telegram]',
            f'bot_token = "{q(telegram_token)}"',
            f'allowed_users = {users_toml}',
        ]
    else:
        lines += [
            '',
            '[channels_config]',
            'cli = true',
        ]

    config_content = "\n".join(lines) + "\n"

    with open(config_path, "w") as f:
        f.write(config_content)

    print(f"[zeroclaw-entrypoint] Config written to {config_path}", flush=True)
    print(f"[zeroclaw-entrypoint] Provider: {provider}, Model: {model}", flush=True)
    if telegram_token:
        print(f"[zeroclaw-entrypoint] Telegram: enabled ({len(telegram_users)} allowed users)", flush=True)
    else:
        print(f"[zeroclaw-entrypoint] Telegram: disabled (TELEGRAM_BOT_TOKEN not set)", flush=True)

if __name__ == "__main__":
    main()
