const DEFAULT_OAUTH_RETURN_TO = '/dashboard/settings?section=connections';

const ALLOWED_OAUTH_RETURN_PATHS = new Set([
  '/dashboard/settings',
  '/onboarding/myva/connections',
]);

export function sanitizeOauthReturnTo(candidate: string | null | undefined): string {
  if (!candidate || typeof candidate !== 'string') {
    return DEFAULT_OAUTH_RETURN_TO;
  }

  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return DEFAULT_OAUTH_RETURN_TO;
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (!ALLOWED_OAUTH_RETURN_PATHS.has(parsed.pathname)) {
      return DEFAULT_OAUTH_RETURN_TO;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_OAUTH_RETURN_TO;
  }
}

export function buildOauthRedirectUrl(
  baseUrl: string,
  returnPath: string,
  params: Record<string, string>
): string {
  const safeReturnPath = sanitizeOauthReturnTo(returnPath);
  const target = new URL(safeReturnPath, baseUrl);
  Object.entries(params).forEach(([key, value]) => {
    target.searchParams.set(key, value);
  });
  return target.toString();
}

