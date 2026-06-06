import { describe, expect, it } from 'vitest';
import {
  FieldEncryptor,
  InMemoryIdempotencyStore,
  assertPublicPayloadSafe,
  scanForbiddenLanguage
} from './index.js';

describe('security primitives', () => {
  it('encrypts and decrypts vault fields', () => {
    const encryptor = FieldEncryptor.development();
    const encrypted = encryptor.encrypt('person@example.com');
    expect(encrypted).not.toContain('person@example.com');
    expect(encryptor.decrypt(encrypted)).toBe('person@example.com');
  });

  it('replays identical idempotent requests and rejects mismatched bodies', async () => {
    const store = new InMemoryIdempotencyStore();
    const first = await store.run({ tenantId: 't', userId: 'u' }, 'key-1', { amount: 1 }, async () => ({ ok: true }));
    const replay = await store.run({ tenantId: 't', userId: 'u' }, 'key-1', { amount: 1 }, async () => ({ ok: false }));

    expect(first.replayed).toBe(false);
    expect(replay.replayed).toBe(true);
    expect(replay.response).toEqual({ ok: true });
    await expect(store.run({ tenantId: 't', userId: 'u' }, 'key-1', { amount: 2 }, async () => ({ ok: false }))).rejects.toThrow(
      'different request body'
    );
  });

  it('blocks private fields in public payloads', () => {
    expect(() => assertPublicPayloadSafe({ publicProfileId: 'pub_1', email: 'hidden@example.com' })).toThrow(
      'private identity fields'
    );
  });

  it('finds non-advisory forbidden language', () => {
    expect(scanForbiddenLanguage('This is recommended for you and risk-free')).toEqual([
      'recommended for you',
      'risk-free'
    ]);
  });
});
