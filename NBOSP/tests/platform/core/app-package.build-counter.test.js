import { describe, it, expect } from 'vitest';
import AppPackage from '../../../js/platform/core/app-package.js';

const manifest = {
  id: 'com.test.app',
  name: 'Test App',
  version: '1.0.0',
  entry: 'index.html',
};
const signerIdentity = `sha256:${'a'.repeat(64)}`;
const installedPackage = {
  novabyte_app: '1.0',
  compiled_at: '2026-12-01T00:00:00.000Z',
  manifest: { ...manifest, buildNumber: 8 },
  files: { 'index.html': btoa('<h1>Same</h1>') },
  verified: true,
  signerIdentity,
};

describe('AppPackage signed buildNumber policy', () => {
  it('accepts supported declared-store policies and rejects unknown or malformed ones', () => {
    expect(AppPackage.validateManifest({
      ...manifest,
      stores: {
        files: { onUninstall: 'keep' },
        secrets: { onUninstall: 'delete' },
        alarms: {},
        config: { onUninstall: 'delete' },
      },
    }).valid).toBe(true);
    for (const stores of [
      [],
      { files: 'keep' },
      { unknown: { onUninstall: 'keep' } },
      { files: { onUninstall: 'purge' } },
      { secrets: { onUninstall: 'keep', path: '/outside' } },
    ]) {
      expect(AppPackage.validateManifest({ ...manifest, stores }).valid).toBe(false);
    }
  });

  it('accepts a positive build number and signs it as part of the manifest', async () => {
    expect(AppPackage.validateManifest({ ...manifest, buildNumber: 1 }).valid).toBe(true);
    const keyPair = await AppPackage.generateSigningKeyPair('ed25519');
    const pkg = await AppPackage.createPackage(
      { ...manifest, buildNumber: 1 },
      { 'index.html': '<h1>App</h1>' },
    );
    pkg.signature = await AppPackage.signPackage(pkg, keyPair.privateJwk, { method: 'ed25519' });

    await expect(AppPackage.verifyPackage(pkg, keyPair.publicJwk, 'ed25519')).resolves.toBe(true);
    pkg.manifest.buildNumber = 2;
    await expect(AppPackage.verifyPackage(pkg, keyPair.publicJwk, 'ed25519')).resolves.toBe(false);
  });

  it('rejects non-positive, fractional, and unsafe build numbers', () => {
    for (const buildNumber of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '9']) {
      expect(AppPackage.validateManifest({ ...manifest, buildNumber }).valid).toBe(false);
    }
  });

  it('requires a trusted signer when a package declares a build number', async () => {
    await expect(AppPackage.assertBuildCounter({
      manifest: { ...manifest, buildNumber: 9 },
    }, null, { verified: false }))
      .rejects.toThrow(/requires a trusted signature/i);
  });

  it('enforces trusted counters through the normal install entry point', async () => {
    globalThis.window ??= globalThis;
    globalThis.Scanner = { scanBase64: async () => ({ safe: true }) };
    globalThis.window.Scanner = globalThis.Scanner;
    await expect(AppPackage.installPackage({
      novabyte_app: '1.0',
      compiled_at: '2026-12-01T00:00:00.000Z',
      manifest: { ...manifest, buildNumber: 1 },
      files: { 'index.html': btoa('<h1>App</h1>') },
      signature: null,
    }, { skipVerify: true })).rejects.toThrow(/requires a trusted signature/i);
  });

  it('refuses missing and lower build numbers for the same signer', async () => {
    const options = { verified: true, signerIdentity };
    await expect(AppPackage.assertBuildCounter({
      manifest,
    }, installedPackage, options)).rejects.toThrow(/buildNumber is required/i);
    await expect(AppPackage.assertBuildCounter({
      manifest: { ...manifest, buildNumber: 7 },
    }, installedPackage, options)).rejects.toThrow(/lower than installed build/i);
  });

  it('allows an identical equal build but refuses changed signed contents', async () => {
    await expect(AppPackage.assertBuildCounter(installedPackage, installedPackage, {
      verified: true,
      signerIdentity,
    })).resolves.toBe(true);
    await expect(AppPackage.assertBuildCounter({
      ...installedPackage,
      files: { 'index.html': btoa('<h1>Changed</h1>') },
    }, installedPackage, {
      verified: true,
      signerIdentity,
    })).rejects.toThrow(/different signed contents/i);
  });

  it('starts a new counter sequence for a different signer', async () => {
    await expect(AppPackage.assertBuildCounter({
      manifest: { ...manifest, buildNumber: 1 },
    }, installedPackage, {
      verified: true,
      signerIdentity: `sha256:${'b'.repeat(64)}`,
    })).resolves.toBe(true);
  });

  it('requires a counter to replace a counted package even for a different signer', async () => {
    await expect(AppPackage.assertBuildCounter({
      manifest,
    }, installedPackage, {
      verified: true,
      signerIdentity: `sha256:${'b'.repeat(64)}`,
    })).rejects.toThrow(/buildNumber is required/i);
  });

  it('allows a higher build number for the same signer', async () => {
    await expect(AppPackage.assertBuildCounter({
      manifest: { ...manifest, buildNumber: 9 },
    }, installedPackage, {
      verified: true,
      signerIdentity,
    })).resolves.toBe(true);
  });
});
