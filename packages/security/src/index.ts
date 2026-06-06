import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AuditEvent, SessionScope } from '@floorsignal/domain';
import { nowIso } from '@floorsignal/domain';

export const sensitiveFieldNames = [
  'email',
  'legalName',
  'phone',
  'address',
  'taxId',
  'taxRef',
  'brokerToken',
  'brokerAccountNumber',
  'brokerUsername',
  'oauthToken',
  'refreshToken',
  'payoutToken',
  'payoutAccount',
  'privateIdentityId',
  'kycProviderId',
  'fraudScore',
  'ipAddress',
  'deviceFingerprint',
  'encryptedEmail',
  'encryptedLegalName',
  'encryptedPhone',
  'encryptedAddress',
  'encryptedTaxRef'
] as const;

const sensitiveFieldSet = new Set<string>(sensitiveFieldNames.map((field) => field.toLowerCase()));

export function stableHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(sortJson(value))).digest('hex');
}

export function constantTimeEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJson);
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, nested]) => [key, sortJson(nested)])
    );
  }

  return value;
}

export class FieldEncryptor {
  private readonly key: Buffer;

  constructor(base64Key: string) {
    const key = Buffer.from(base64Key, 'base64');
    if (key.length !== 32) {
      throw new Error('FLOORSIGNAL_IDENTITY_VAULT_KEY_BASE64 must decode to exactly 32 bytes');
    }
    this.key = key;
  }

  static development(): FieldEncryptor {
    return new FieldEncryptor(Buffer.alloc(32, 7).toString('base64'));
  }

  encrypt(plainText: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const cipherText = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1.${iv.toString('base64')}.${tag.toString('base64')}.${cipherText.toString('base64')}`;
  }

  decrypt(payload: string): string {
    const [version, ivBase64, tagBase64, cipherTextBase64] = payload.split('.');
    if (version !== 'v1' || !ivBase64 || !tagBase64 || !cipherTextBase64) {
      throw new Error('Unsupported encrypted payload format');
    }
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivBase64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagBase64, 'base64'));
    const plainText = Buffer.concat([
      decipher.update(Buffer.from(cipherTextBase64, 'base64')),
      decipher.final()
    ]);
    return plainText.toString('utf8');
  }
}

export interface IdempotencyRecord<TResponse = unknown> {
  key: string;
  tenantId: string;
  userId?: string;
  requestHash: string;
  status: 'started' | 'completed' | 'failed';
  response?: TResponse;
  createdAt: string;
  updatedAt: string;
}

export class IdempotencyConflictError extends Error {
  constructor(key: string) {
    super(`Idempotency key ${key} was reused with a different request body`);
  }
}

export class InMemoryIdempotencyStore {
  private readonly records = new Map<string, IdempotencyRecord>();

  async run<TResponse>(
    scope: Pick<SessionScope, 'tenantId' | 'userId'>,
    key: string,
    requestBody: unknown,
    handler: () => Promise<TResponse>
  ): Promise<{ response: TResponse; replayed: boolean }> {
    const scopedKey = `${scope.tenantId}:${scope.userId}:${key}`;
    const requestHash = stableHash(requestBody);
    const existing = this.records.get(scopedKey);

    if (existing) {
      if (!constantTimeEquals(existing.requestHash, requestHash)) {
        throw new IdempotencyConflictError(key);
      }
      if (existing.status === 'completed') {
        return { response: existing.response as TResponse, replayed: true };
      }
    }

    const now = nowIso();
    this.records.set(scopedKey, {
      key,
      tenantId: scope.tenantId,
      userId: scope.userId,
      requestHash,
      status: 'started',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    });

    try {
      const response = await handler();
      this.records.set(scopedKey, {
        key,
        tenantId: scope.tenantId,
        userId: scope.userId,
        requestHash,
        status: 'completed',
        response,
        createdAt: existing?.createdAt ?? now,
        updatedAt: nowIso()
      });
      return { response, replayed: false };
    } catch (error) {
      this.records.set(scopedKey, {
        key,
        tenantId: scope.tenantId,
        userId: scope.userId,
        requestHash,
        status: 'failed',
        createdAt: existing?.createdAt ?? now,
        updatedAt: nowIso()
      });
      throw error;
    }
  }
}

export class AuthorizationPolicy {
  assertPermission(scope: SessionScope, permission: string): void {
    if (!scope.permissions.includes(permission) && !scope.permissions.includes('admin:*')) {
      throw new Error(`Missing permission: ${permission}`);
    }
  }

  assertOwnsUserResource(scope: SessionScope, ownerUserId: string): void {
    if (scope.userId !== ownerUserId && !scope.permissions.includes('admin:*')) {
      throw new Error('Access denied for resource owner');
    }
  }
}

export function createAuditEvent(
  scope: Pick<SessionScope, 'tenantId' | 'userId' | 'publicProfileId' | 'requestId' | 'correlationId' | 'idempotencyKey'>,
  action: string,
  subjectType: string,
  subjectId: string | undefined,
  metadata: Record<string, unknown> = {}
): AuditEvent {
  return {
    id: randomUUID(),
    tenantId: scope.tenantId,
    actorUserId: scope.userId,
    actorPublicProfileId: scope.publicProfileId,
    action,
    subjectType,
    subjectId,
    requestId: scope.requestId,
    correlationId: scope.correlationId,
    idempotencyKey: scope.idempotencyKey,
    metadata: redactSensitive(metadata),
    createdAt: nowIso()
  };
}

export function redactSensitive<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(redactSensitive) as T;
  }

  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      output[key] = sensitiveFieldSet.has(key.toLowerCase()) ? '[REDACTED]' : redactSensitive(nested);
    }
    return output as T;
  }

  return value;
}

export function findSensitiveKeys(value: unknown, path = '$'): string[] {
  if (!value || typeof value !== 'object') {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findSensitiveKeys(item, `${path}[${index}]`));
  }

  return Object.entries(value as Record<string, unknown>).flatMap(([key, nested]) => {
    const nextPath = `${path}.${key}`;
    const current = sensitiveFieldSet.has(key.toLowerCase()) ? [nextPath] : [];
    return [...current, ...findSensitiveKeys(nested, nextPath)];
  });
}

export function assertPublicPayloadSafe(payload: unknown): void {
  const matches = findSensitiveKeys(payload);
  if (matches.length > 0) {
    throw new Error(`Public payload contains private identity fields: ${matches.join(', ')}`);
  }
}

export const forbiddenUiLanguage = [
  'guaranteed',
  'safe profit',
  'recommended for you',
  'you should buy',
  'you should sell',
  'financial advisor',
  'investment advice',
  'risk-free',
  'certain return',
  'best stock for you',
  'advisor'
] as const;

export function scanForbiddenLanguage(text: string): string[] {
  const normalized = text.toLowerCase();
  return forbiddenUiLanguage.filter((term) => normalized.includes(term));
}

export function createSessionScope(input: {
  tenantId: string;
  userId: string;
  sessionId?: string;
  publicProfileId?: string;
  permissions?: string[];
  requestId?: string;
  correlationId?: string;
  idempotencyKey?: string;
}): SessionScope {
  return {
    tenantId: input.tenantId,
    userId: input.userId,
    sessionId: input.sessionId ?? randomUUID(),
    publicProfileId: input.publicProfileId,
    permissions: input.permissions ?? ['user:*'],
    requestId: input.requestId ?? randomUUID(),
    correlationId: input.correlationId ?? randomUUID(),
    idempotencyKey: input.idempotencyKey
  };
}
