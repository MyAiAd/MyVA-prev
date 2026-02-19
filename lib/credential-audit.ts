import { createHash } from 'crypto';

type AuditAction = 'vault_get' | 'vault_set';
type AuditOutcome =
  | 'success'
  | 'not_found'
  | 'validation_error'
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  | 'error';

interface CredentialAuditEvent {
  action: AuditAction;
  correlationId: string;
  userId: string;
  credentialType: string;
  outcome: AuditOutcome;
  statusCode: number;
  details?: Record<string, unknown>;
}

function hashUserId(userId: string): string {
  return createHash('sha256').update(userId).digest('hex').slice(0, 16);
}

export function emitCredentialAudit(event: CredentialAuditEvent): void {
  const payload = {
    event: 'credential_operation',
    action: event.action,
    correlation_id: event.correlationId,
    user_hash: hashUserId(event.userId || 'unknown'),
    credential_type: event.credentialType || 'unknown',
    outcome: event.outcome,
    status_code: event.statusCode,
    details: event.details ?? {},
    timestamp: new Date().toISOString(),
  };

  // Structured audit event. Never include plaintext secret values.
  console.info(JSON.stringify(payload));
}
