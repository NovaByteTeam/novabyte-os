import { describe, expect, it } from 'vitest';

const AppOwnership = require('../../../js/platform/core/app-ownership.js').AppOwnership;

describe('AppOwnership', () => {
  it('distinguishes different signing keys even when publisher names match', () => {
    const ownerA = AppOwnership.ownerIdForRecord({
      verified: true,
      signer: 'Same publisher',
      signerIdentity: `sha256:${'a'.repeat(64)}`,
    });
    const ownerB = AppOwnership.ownerIdForRecord({
      verified: true,
      signer: 'Same publisher',
      signerIdentity: `sha256:${'b'.repeat(64)}`,
    });

    expect(ownerA).not.toBe(ownerB);
    expect(AppOwnership.dataSegment('com.example.app', ownerA))
      .not.toBe(AppOwnership.dataSegment('com.example.app', ownerB));
    expect(AppOwnership.partitionId('com.example.app', ownerA))
      .not.toBe(AppOwnership.partitionId('com.example.app', ownerB));
  });

  it('does not assign a signing identity to unverified, revoked or tampered records', () => {
    const signerIdentity = `sha256:${'d'.repeat(64)}`;
    expect(AppOwnership.ownerIdForRecord({
      verified: false,
      signer: 'Publisher',
      signerIdentity,
    })).toBe('unverified');
    expect(AppOwnership.ownerIdForRecord({
      verified: true,
      signer: 'Publisher',
      signerIdentity,
      revoked: true,
    })).toBe('unverified');
    expect(AppOwnership.ownerIdForRecord({
      verified: true,
      signer: 'Publisher',
      signerIdentity,
      tampered: true,
    })).toBe('unverified');
    expect(AppOwnership.ownerIdForRecord({
      verified: true,
      signer: 'Publisher',
      signerIdentity: 'invalid',
    })).toBe('unverified');
  });

  it('keeps legacy data on the original owner namespace and scopes a new signer separately', () => {
    const previousRegistry = globalThis.AppRegistry;
    let record = {
      id: 'com.example.migration',
      verified: true,
      signer: 'Publisher',
      signerIdentity: `sha256:${'e'.repeat(64)}`,
      legacyDataOwnerId: `signer:sha256:${'e'.repeat(64)}`,
    };
    globalThis.AppRegistry = { getApp: () => record };
    try {
      expect(AppOwnership.dataSegmentForAppId(record.id)).toBe(record.id);
      record = {
        ...record,
        signerIdentity: `sha256:${'f'.repeat(64)}`,
      };
      expect(AppOwnership.dataSegmentForAppId(record.id)).not.toBe(record.id);
    } finally {
      if (previousRegistry === undefined) delete globalThis.AppRegistry;
      else globalThis.AppRegistry = previousRegistry;
    }
  });

  it('retains the original scoped data segment when verified legacy metadata is migrated', () => {
    const previousRegistry = globalThis.AppRegistry;
    const appId = 'com.example.scoped-migration';
    const ownerA = `signer:sha256:${'7'.repeat(64)}`;
    const originalSegment = AppOwnership.dataSegment(appId, ownerA);
    let record = {
      id: appId,
      verified: true,
      signer: 'Publisher',
      signerIdentity: ownerA.slice('signer:'.length),
      legacyDataOwnerId: ownerA,
      dataSegmentByOwner: { [ownerA]: originalSegment },
    };
    globalThis.AppRegistry = { getApp: () => record };
    try {
      expect(AppOwnership.dataSegmentForAppId(appId)).toBe(originalSegment);
      record = {
        ...record,
        signerIdentity: `sha256:${'8'.repeat(64)}`,
      };
      expect(AppOwnership.dataSegmentForAppId(appId)).not.toBe(originalSegment);
    } finally {
      if (previousRegistry === undefined) delete globalThis.AppRegistry;
      else globalThis.AppRegistry = previousRegistry;
    }
  });
});
