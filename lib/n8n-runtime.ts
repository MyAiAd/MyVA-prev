/**
 * Runtime topology helpers for resolving n8n internal URLs.
 *
 * Canonical current deployment:
 * - Next.js on host (PM2)
 * - n8n in Docker, bound to localhost host port
 *
 * Portable alternative:
 * - docker-first, where services resolve via Docker DNS (http://n8n:5678)
 */

export type AppRuntimeMode = 'pm2-docker-hybrid' | 'docker-first';

export function getAppRuntimeMode(): AppRuntimeMode {
  const raw = (process.env.APP_RUNTIME_MODE ?? 'pm2-docker-hybrid').trim().toLowerCase();
  if (raw === 'docker-first') return 'docker-first';
  return 'pm2-docker-hybrid';
}

export function getDefaultN8nInternalUrl(mode = getAppRuntimeMode()): string {
  if (mode === 'docker-first') {
    return 'http://n8n:5678';
  }
  return 'http://127.0.0.1:5678';
}

export function getN8nInternalUrl(): string {
  const configured = process.env.N8N_INTERNAL_URL?.trim();
  if (configured) return configured;
  return getDefaultN8nInternalUrl();
}

export function getN8nMcpToken(): string | undefined {
  const token = process.env.N8N_MCP_TOKEN?.trim();
  return token && token.length > 0 ? token : undefined;
}

export function getN8nMcpPathToken(): string | undefined {
  const explicitPathToken = process.env.N8N_MCP_PATH_TOKEN?.trim();
  if (explicitPathToken && explicitPathToken.length > 0) {
    return explicitPathToken;
  }
  return getN8nMcpToken();
}
