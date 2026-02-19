/**
 * US-005: n8n Credential Provisioning Helper
 *
 * When a user connects a service (Google, HubSpot, etc.), MyVA:
 * 1. Stores the OAuth token in Supabase Vault
 * 2. Calls n8n REST API to create a matching credential in n8n's store
 *
 * This is "Path B" — credentials live in n8n's credential store,
 * provisioned programmatically. This preserves native Google/HubSpot nodes.
 *
 * Naming convention: {type}_{userId_first8chars} (e.g., gmailOAuth2_abc12345)
 */

import { getN8nInternalUrl } from '@/lib/n8n-runtime';

const N8N_API_URL = getN8nInternalUrl();
const N8N_API_KEY = process.env.N8N_API_KEY ?? '';

type N8nCredentialType =
  | 'gmailOAuth2'
  | 'googleCalendarOAuth2Api'
  | 'googleDriveOAuth2Api'
  | 'googleSheetsOAuth2Api'
  | 'googleDocsOAuth2Api'
  | 'hubspotApi'
  | 'openAiApi'
  | 'youTubeOAuth2Api';

interface N8nCredentialData {
  [key: string]: string | boolean | number;
}

interface N8nCredential {
  id: string;
  name: string;
  type: string;
}

const API_KEY_HEADER_CONFIG = {
  heygen: { headerName: 'X-Api-Key' },
  tavily: { headerName: 'X-Api-Key' },
  rentcast: { headerName: 'X-Api-Key' },
  apex27: { headerName: 'Authorization', valuePrefix: 'Bearer ' },
  street: { headerName: 'Authorization', valuePrefix: 'Bearer ' },
  twitter: { headerName: 'Authorization', valuePrefix: 'Bearer ' },
  linkedin: { headerName: 'Authorization', valuePrefix: 'Bearer ' },
  instagram: { headerName: 'Authorization', valuePrefix: 'Bearer ' },
} as const;

export type ApiKeyHeaderProvider = keyof typeof API_KEY_HEADER_CONFIG;

const GOOGLE_CREDENTIAL_MAP = [
  ['gmailOAuth2', 'gmail'],
  ['googleCalendarOAuth2Api', 'calendar'],
  ['googleDriveOAuth2Api', 'drive'],
  ['googleSheetsOAuth2Api', 'sheets'],
  ['googleDocsOAuth2Api', 'docs'],
  ['youTubeOAuth2Api', 'youtube'],
] as const;

type GoogleCredentialType = (typeof GOOGLE_CREDENTIAL_MAP)[number][0];
type GoogleProvisionedCredentialIds = {
  gmail: string;
  calendar: string;
  drive: string;
  sheets: string;
  docs: string;
  youtube: string;
};

// ─────────────────────────────────────────────
// Build credential data per type
// ─────────────────────────────────────────────

function buildCredentialData(
  type: N8nCredentialType,
  params: Record<string, string>
): N8nCredentialData {
  switch (type) {
    case 'gmailOAuth2':
    case 'googleCalendarOAuth2Api':
    case 'googleDriveOAuth2Api':
    case 'googleSheetsOAuth2Api':
    case 'googleDocsOAuth2Api':
    case 'youTubeOAuth2Api':
      return {
        clientId: process.env.GOOGLE_CLIENT_ID ?? '',
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
        accessToken: params.accessToken ?? '',
        refreshToken: params.refreshToken ?? '',
        oauthTokenData: JSON.stringify({
          access_token: params.accessToken ?? '',
          refresh_token: params.refreshToken ?? '',
          token_type: 'Bearer',
          scope: params.scope ?? '',
        }),
      };

    case 'hubspotApi':
      return {
        accessToken: params.accessToken ?? '',
      };

    case 'openAiApi':
      return {
        apiKey: params.apiKey ?? '',
      };

    default: {
      const exhaustive: never = type;
      throw new Error(`Unsupported credential type: ${exhaustive}`);
    }
  }
}

// ─────────────────────────────────────────────
// n8n REST API helpers
// ─────────────────────────────────────────────

async function n8nRequest<T>(
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  if (!N8N_API_KEY) {
    throw new Error('N8N_API_KEY is not configured');
  }

  const response = await fetch(`${N8N_API_URL}/api/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-N8N-API-KEY': N8N_API_KEY,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => 'unknown');
    throw new Error(`n8n API ${method} ${path} failed: ${response.status} ${text}`);
  }

  return response.json() as Promise<T>;
}

// ─────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────

/**
 * Create (or replace) an n8n credential for a user.
 * Returns the n8n credential ID.
 */
export async function createN8nCredential(
  userId: string,
  type: N8nCredentialType,
  params: Record<string, string>
): Promise<string> {
  const userPrefix = userId.slice(0, 8);
  const credentialName = `${type}_${userPrefix}`;

  // Delete existing credential with same name if present (idempotent upsert)
  await deleteN8nCredential(userId, type).catch(() => {
    // Ignore "not found" errors on delete
  });

  const data = buildCredentialData(type, params);

  const created = await n8nRequest<N8nCredential>('POST', '/credentials', {
    name: credentialName,
    type,
    data,
  });

  return created.id;
}

/**
 * Delete an n8n credential for a user by type.
 * Finds the credential by its naming convention and deletes it.
 */
export async function deleteN8nCredential(
  userId: string,
  type: N8nCredentialType
): Promise<boolean> {
  const userPrefix = userId.slice(0, 8);
  const credentialName = `${type}_${userPrefix}`;

  // List credentials and find by name
  const response = await n8nRequest<{ data: N8nCredential[] }>('GET', '/credentials');
  const existing = response.data?.find(
    (c) => c.name === credentialName && c.type === type
  );

  if (!existing) {
    return false;
  }

  await n8nRequest('DELETE', `/credentials/${existing.id}`);
  return true;
}

/**
 * Get an n8n credential ID for a user by type.
 * Returns null if not found.
 */
export async function getN8nCredential(
  userId: string,
  type: N8nCredentialType
): Promise<N8nCredential | null> {
  const userPrefix = userId.slice(0, 8);
  const credentialName = `${type}_${userPrefix}`;

  const response = await n8nRequest<{ data: N8nCredential[] }>('GET', '/credentials');
  const found = response.data?.find(
    (c) => c.name === credentialName && c.type === type
  );

  return found ?? null;
}

/**
 * Provision all Google credentials for a user in n8n.
 * Called when user successfully connects Google in Settings.
 */
export async function provisionGoogleCredentials(
  userId: string,
  accessToken: string,
  refreshToken: string,
  scope: string
): Promise<GoogleProvisionedCredentialIds> {
  const params = { accessToken, refreshToken, scope };
  const createdTypes: GoogleCredentialType[] = [];
  const provisioned: Partial<GoogleProvisionedCredentialIds> = {};

  try {
    for (const [type, key] of GOOGLE_CREDENTIAL_MAP) {
      const id = await createN8nCredential(userId, type, params);
      createdTypes.push(type);
      provisioned[key] = id;
    }
  } catch (err) {
    // Roll back partial Google credential creation on failure.
    await Promise.allSettled(createdTypes.map((type) => deleteN8nCredential(userId, type)));
    throw new Error(
      `Google n8n credential provisioning failed and was rolled back: ${
        err instanceof Error ? err.message : 'unknown error'
      }`
    );
  }

  return provisioned as GoogleProvisionedCredentialIds;
}

/**
 * Remove all Google credentials for a user from n8n.
 * Called when user disconnects Google in Settings.
 */
export async function revokeGoogleCredentials(userId: string): Promise<void> {
  const results = await Promise.allSettled(
    GOOGLE_CREDENTIAL_MAP.map(([type]) => deleteN8nCredential(userId, type))
  );
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length > 0) {
    throw new Error(`Failed to revoke ${failed.length} Google n8n credentials`);
  }
}

function providerCredentialName(provider: ApiKeyHeaderProvider, userId: string): string {
  return `httpHeaderAuth_${provider}_${userId.slice(0, 8)}`;
}

/**
 * Provision provider API-key credentials in n8n as HTTP Header credentials.
 * Used for providers that are key-based (HeyGen/Tavily/RentCast).
 */
export async function provisionApiKeyHeaderCredential(
  userId: string,
  provider: ApiKeyHeaderProvider,
  apiKey: string
): Promise<string> {
  const config = API_KEY_HEADER_CONFIG[provider];
  const name = providerCredentialName(provider, userId);
  const valuePrefix = 'valuePrefix' in config ? config.valuePrefix : '';

  // Ensure idempotent upsert.
  await revokeApiKeyHeaderCredential(userId, provider).catch(() => {
    // ignore delete errors during upsert prep
  });

  const created = await n8nRequest<N8nCredential>('POST', '/credentials', {
    name,
    type: 'httpHeaderAuth',
    data: {
      name: config.headerName,
      value: `${valuePrefix}${apiKey}`,
    },
  });

  return created.id;
}

export async function revokeApiKeyHeaderCredential(
  userId: string,
  provider: ApiKeyHeaderProvider
): Promise<boolean> {
  const name = providerCredentialName(provider, userId);
  const response = await n8nRequest<{ data: N8nCredential[] }>('GET', '/credentials');
  const existing = response.data?.find((c) => c.name === name && c.type === 'httpHeaderAuth');
  if (!existing) return false;
  await n8nRequest('DELETE', `/credentials/${existing.id}`);
  return true;
}

export async function provisionHubSpotCredential(userId: string, accessToken: string): Promise<string> {
  return createN8nCredential(userId, 'hubspotApi', { accessToken });
}

export async function revokeHubSpotCredential(userId: string): Promise<boolean> {
  return deleteN8nCredential(userId, 'hubspotApi');
}

export async function provisionOpenAICredential(userId: string, apiKey: string): Promise<string> {
  return createN8nCredential(userId, 'openAiApi', { apiKey });
}

export async function revokeOpenAICredential(userId: string): Promise<boolean> {
  return deleteN8nCredential(userId, 'openAiApi');
}

export async function provisionSocialBearerCredential(
  userId: string,
  provider: 'twitter' | 'linkedin' | 'instagram',
  accessToken: string
): Promise<string> {
  return provisionApiKeyHeaderCredential(userId, provider, accessToken);
}

export async function revokeSocialBearerCredential(
  userId: string,
  provider: 'twitter' | 'linkedin' | 'instagram'
): Promise<boolean> {
  return revokeApiKeyHeaderCredential(userId, provider);
}

export async function listN8nCredentialsForUser(userId: string): Promise<N8nCredential[]> {
  const userPrefix = userId.slice(0, 8);
  const response = await n8nRequest<{ data: N8nCredential[] }>('GET', '/credentials');
  return response.data?.filter((c) => c.name.includes(`_${userPrefix}`)) ?? [];
}
