#!/bin/sh
# ZeroClaw container entrypoint
# Generates /root/.zeroclaw/config.toml from environment variables,
# then starts the zeroclaw daemon (or whatever CMD was passed).
set -e

echo "[zeroclaw-entrypoint] Generating config from environment..."
python3 /usr/local/bin/generate-zeroclaw-config.py

# Restrict config file permissions (ZeroClaw warns if world-readable)
chmod 600 /root/.zeroclaw/config.toml 2>/dev/null || true

echo "[zeroclaw-entrypoint] Starting zeroclaw $*"
exec zeroclaw "$@"
