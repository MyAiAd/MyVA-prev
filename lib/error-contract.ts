export type StructuredErrorCode =
  | 'not_connected'
  | 'rate_limited'
  | 'unauthorized'
  | 'forbidden'
  | 'validation_error'
  | 'not_found'
  | 'mcp_unavailable'
  | 'service_unavailable'
  | 'internal_error'
  | 'provider_unavailable'
  | string;

interface BuildErrorContractOptions {
  code: StructuredErrorCode;
  message: string;
  details?: Record<string, unknown>;
  retryable?: boolean;
  retryAfterSeconds?: number;
  guidance?: string;
}

function defaultGuidance(code: StructuredErrorCode): string {
  switch (code) {
    case 'not_connected':
      return 'Connect the required service in Settings > Connections and retry.';
    case 'rate_limited':
      return 'Wait until the reset time, then retry.';
    case 'unauthorized':
      return 'Re-authenticate and retry the request.';
    case 'forbidden':
      return 'This action is not allowed from the current context.';
    case 'validation_error':
      return 'Fix the request payload and retry.';
    case 'not_found':
      return 'Verify the requested resource exists for this user.';
    case 'mcp_unavailable':
    case 'service_unavailable':
      return 'The automation service is temporarily unavailable. Retry shortly.';
    case 'provider_unavailable':
      return 'Select a connected provider or add credentials in Settings.';
    default:
      return 'Try again. If the issue persists, contact support.';
  }
}

export function buildErrorContract(options: BuildErrorContractOptions): Record<string, unknown> {
  return {
    error: options.code,
    message: options.message,
    guidance: options.guidance ?? defaultGuidance(options.code),
    retryable:
      options.retryable ??
      (options.code === 'rate_limited' ||
        options.code === 'service_unavailable' ||
        options.code === 'mcp_unavailable'),
    retry_after_seconds: options.retryAfterSeconds,
    details: options.details,
    timestamp: new Date().toISOString(),
  };
}
