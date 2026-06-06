import { describe, expect, it } from 'vitest';
import { createSessionScope, findSensitiveKeys } from '@floorsignal/security';
import { InMemoryIdentityVaultAdapter } from './index.js';

describe('identity vault boundary', () => {
  it('creates encrypted private identity and a safe public profile projection', async () => {
    const scope = createSessionScope({ tenantId: 'tenant', userId: 'user-1' });
    const vault = new InMemoryIdentityVaultAdapter();
    const identity = await vault.createPrivateIdentity(scope, {
      tenantId: 'tenant',
      userId: 'user-1',
      email: 'creator@example.com',
      legalName: 'Creator Person'
    });
    const profile = await vault.createPublicProfile(scope, {
      tenantId: 'tenant',
      displayHandle: 'Alpha Growth Twin',
      profileKind: 'creator'
    });

    await vault.linkPublicProfile(scope, identity.id, profile.id, 'creator');

    expect(identity.encryptedEmail).not.toContain('creator@example.com');
    expect(profile.displayHandle).toBe('alpha_growth_twin');
    expect(findSensitiveKeys(profile)).toEqual([]);
    expect(vault.getAccessLogs().length).toBeGreaterThanOrEqual(3);
  });

  it('never returns vault links through public profile listing', async () => {
    const scope = createSessionScope({ tenantId: 'tenant', userId: 'user-1' });
    const vault = new InMemoryIdentityVaultAdapter();
    const identity = await vault.createPrivateIdentity(scope, {
      tenantId: 'tenant',
      userId: 'user-1',
      email: 'hidden@example.com'
    });
    const profile = await vault.createPublicProfile(scope, {
      tenantId: 'tenant',
      displayHandle: 'public_member',
      profileKind: 'member'
    });
    await vault.linkPublicProfile(scope, identity.id, profile.id, 'account_owner');

    const publicProfiles = await vault.listPublicProfiles();
    expect(JSON.stringify(publicProfiles)).not.toContain(identity.id);
    expect(JSON.stringify(publicProfiles)).not.toContain('hidden@example.com');
    expect(findSensitiveKeys(publicProfiles)).toEqual([]);
  });
});
