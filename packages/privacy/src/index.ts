import { randomUUID } from 'node:crypto';
import type {
  IdentityProfileLink,
  PrivateIdentityVaultRecord,
  PublicProfile,
  SessionScope
} from '@floorsignal/domain';
import { nowIso } from '@floorsignal/domain';
import { FieldEncryptor, assertPublicPayloadSafe, createAuditEvent, stableHash } from '@floorsignal/security';

export interface CreatePrivateIdentityInput {
  tenantId: string;
  userId: string;
  email?: string;
  legalName?: string;
  phone?: string;
  address?: string;
  taxRef?: string;
}

export interface CreatePublicProfileInput {
  tenantId: string;
  displayHandle?: string;
  profileKind: PublicProfile['profileKind'];
  bio?: string;
}

export interface IdentityVaultAccessLog {
  id: string;
  tenantId: string;
  actorUserId: string;
  privateIdentityId?: string;
  purpose: string;
  reason: string;
  correlationId: string;
  createdAt: string;
}

export interface IdentityVaultAdapter {
  createPrivateIdentity(scope: SessionScope, input: CreatePrivateIdentityInput): Promise<PrivateIdentityVaultRecord>;
  createPublicProfile(scope: SessionScope, input: CreatePublicProfileInput): Promise<PublicProfile>;
  linkPublicProfile(
    scope: SessionScope,
    privateIdentityId: string,
    publicProfileId: string,
    purpose: IdentityProfileLink['linkPurpose']
  ): Promise<IdentityProfileLink>;
  rotatePublicHandle(scope: SessionScope, publicProfileId: string, nextHandle: string): Promise<PublicProfile>;
  tokenizeBrokerRef(scope: SessionScope, privateIdentityId: string, provider: string, externalRef: string): Promise<string>;
  tokenizePayoutRef(scope: SessionScope, privateIdentityId: string, provider: string, externalRef: string): Promise<string>;
  auditAccess(scope: SessionScope, privateIdentityId: string | undefined, purpose: string, reason: string): Promise<void>;
  getPublicProfile(publicProfileId: string): Promise<PublicProfile | undefined>;
  listPublicProfiles(): Promise<PublicProfile[]>;
  getPrivateIdentityByUser(scope: SessionScope, userId: string, reason: string): Promise<PrivateIdentityVaultRecord | undefined>;
  getAccessLogs(): IdentityVaultAccessLog[];
}

export class InMemoryIdentityVaultAdapter implements IdentityVaultAdapter {
  private readonly identities = new Map<string, PrivateIdentityVaultRecord>();
  private readonly publicProfiles = new Map<string, PublicProfile>();
  private readonly links = new Map<string, IdentityProfileLink>();
  private readonly tokenRefs = new Map<string, string>();
  private readonly accessLogs: IdentityVaultAccessLog[] = [];

  constructor(private readonly encryptor: FieldEncryptor = FieldEncryptor.development()) {}

  async createPrivateIdentity(scope: SessionScope, input: CreatePrivateIdentityInput): Promise<PrivateIdentityVaultRecord> {
    const now = nowIso();
    const identity: PrivateIdentityVaultRecord = {
      id: randomUUID(),
      tenantId: input.tenantId,
      userId: input.userId,
      encryptedEmail: input.email ? this.encryptor.encrypt(input.email) : undefined,
      encryptedLegalName: input.legalName ? this.encryptor.encrypt(input.legalName) : undefined,
      encryptedPhone: input.phone ? this.encryptor.encrypt(input.phone) : undefined,
      encryptedAddress: input.address ? this.encryptor.encrypt(input.address) : undefined,
      encryptedTaxRef: input.taxRef ? this.encryptor.encrypt(input.taxRef) : undefined,
      createdAt: now,
      updatedAt: now
    };

    this.identities.set(identity.id, identity);
    await this.auditAccess(scope, identity.id, 'identity.create', 'account bootstrap');
    return identity;
  }

  async createPublicProfile(scope: SessionScope, input: CreatePublicProfileInput): Promise<PublicProfile> {
    const now = nowIso();
    const profile: PublicProfile = {
      id: randomUUID(),
      tenantId: input.tenantId,
      displayHandle: normalizeHandle(input.displayHandle ?? generatePseudonymousHandle()),
      bio: input.bio,
      badges: [],
      profileKind: input.profileKind,
      createdAt: now,
      updatedAt: now
    };
    assertPublicPayloadSafe(profile);
    this.publicProfiles.set(profile.id, profile);
    await this.auditAccess(scope, undefined, 'public_profile.create', 'pseudonymous profile bootstrap');
    return profile;
  }

  async linkPublicProfile(
    scope: SessionScope,
    privateIdentityId: string,
    publicProfileId: string,
    purpose: IdentityProfileLink['linkPurpose']
  ): Promise<IdentityProfileLink> {
    if (!this.identities.has(privateIdentityId)) {
      throw new Error('Private identity not found');
    }
    if (!this.publicProfiles.has(publicProfileId)) {
      throw new Error('Public profile not found');
    }

    const link: IdentityProfileLink = {
      id: randomUUID(),
      tenantId: scope.tenantId,
      privateIdentityId,
      publicProfileId,
      linkPurpose: purpose,
      createdAt: nowIso()
    };
    this.links.set(link.id, link);
    await this.auditAccess(scope, privateIdentityId, 'identity.link_public_profile', purpose);
    return link;
  }

  async rotatePublicHandle(scope: SessionScope, publicProfileId: string, nextHandle: string): Promise<PublicProfile> {
    const existing = this.publicProfiles.get(publicProfileId);
    if (!existing) {
      throw new Error('Public profile not found');
    }
    const profile = { ...existing, displayHandle: normalizeHandle(nextHandle), updatedAt: nowIso() };
    assertPublicPayloadSafe(profile);
    this.publicProfiles.set(profile.id, profile);
    await this.auditAccess(scope, undefined, 'public_profile.rotate_handle', 'user requested handle rotation');
    return profile;
  }

  async tokenizeBrokerRef(scope: SessionScope, privateIdentityId: string, provider: string, externalRef: string): Promise<string> {
    return this.createTokenRef(scope, privateIdentityId, `broker:${provider}`, externalRef);
  }

  async tokenizePayoutRef(scope: SessionScope, privateIdentityId: string, provider: string, externalRef: string): Promise<string> {
    return this.createTokenRef(scope, privateIdentityId, `payout:${provider}`, externalRef);
  }

  async auditAccess(scope: SessionScope, privateIdentityId: string | undefined, purpose: string, reason: string): Promise<void> {
    this.accessLogs.push({
      id: randomUUID(),
      tenantId: scope.tenantId,
      actorUserId: scope.userId,
      privateIdentityId,
      purpose,
      reason,
      correlationId: scope.correlationId,
      createdAt: nowIso()
    });
  }

  async getPublicProfile(publicProfileId: string): Promise<PublicProfile | undefined> {
    const profile = this.publicProfiles.get(publicProfileId);
    if (profile) {
      assertPublicPayloadSafe(profile);
    }
    return profile;
  }

  async listPublicProfiles(): Promise<PublicProfile[]> {
    const profiles = [...this.publicProfiles.values()];
    assertPublicPayloadSafe(profiles);
    return profiles;
  }

  async getPrivateIdentityByUser(
    scope: SessionScope,
    userId: string,
    reason: string
  ): Promise<PrivateIdentityVaultRecord | undefined> {
    const identity = [...this.identities.values()].find((record) => record.userId === userId && record.tenantId === scope.tenantId);
    await this.auditAccess(scope, identity?.id, 'identity.lookup_by_user', reason);
    return identity;
  }

  getAccessLogs(): IdentityVaultAccessLog[] {
    return [...this.accessLogs];
  }

  getAuditEvents(scope: SessionScope) {
    return this.accessLogs.map((entry) =>
      createAuditEvent(scope, entry.purpose, 'private_identity_vault', entry.privateIdentityId, {
        reason: entry.reason,
        accessLogId: entry.id
      })
    );
  }

  private async createTokenRef(scope: SessionScope, privateIdentityId: string, provider: string, externalRef: string): Promise<string> {
    if (!this.identities.has(privateIdentityId)) {
      throw new Error('Private identity not found');
    }
    const tokenRef = `vault_${stableHash({ privateIdentityId, provider, externalRef, nonce: randomUUID() }).slice(0, 24)}`;
    this.tokenRefs.set(tokenRef, this.encryptor.encrypt(externalRef));
    await this.auditAccess(scope, privateIdentityId, 'identity.tokenize_external_ref', provider);
    return tokenRef;
  }
}

export function normalizeHandle(handle: string): string {
  const cleaned = handle
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);

  if (cleaned.length < 3) {
    return generatePseudonymousHandle();
  }

  return cleaned;
}

export function generatePseudonymousHandle(): string {
  const adjectives = ['signal', 'delta', 'orbit', 'cobalt', 'vector', 'lattice', 'atlas'];
  const nouns = ['pilot', 'model', 'floor', 'twin', 'ledger', 'signal', 'profile'];
  const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  return `${adjective}_${noun}_${randomUUID().slice(0, 6)}`;
}
