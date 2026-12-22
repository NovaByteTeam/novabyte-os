import { describe, expect, it, afterAll } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';

const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
globalThis.window ??= globalThis;
Object.defineProperty(globalThis, 'crypto', {
  value: (await import('node:crypto')).webcrypto,
  configurable: true,
  writable: true,
});

const PackagePacker = require('../../../js/platform/core/package-packer.js');
const AppPackage = require('../../../js/platform/core/app-package.js');
const LibraryPackage = require('../../../js/platform/core/library-package.js').LibraryPackage;

const systemPrivateJwk = JSON.parse(readFileSync(new URL('../../../keys/test-system-key.json', import.meta.url), 'utf8'));
const systemPublicJwk = { kty: systemPrivateJwk.kty, crv: systemPrivateJwk.crv, x: systemPrivateJwk.x };

afterAll(() => {
  if (originalCryptoDescriptor) {
    Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
  } else {
    delete globalThis.crypto;
  }
});

/** The libraries the OS ships . */
export const EXPECTED_LIBRARY_IDS = [
  'os.app-management', 'os.media', 'os.version', // pre-existing worktree libraries
  'os.text-safety', 'os.arithmetic', 'os.browser-detection', 'os.byte-format',
  'os.date-time-format', 'os.async', 'os.storage-compat', 'os.dom-elements',
  'os.select-popup', 'os.icons', 'os.element-contrast', 'os.image-error-ui', 'os.ids',
  'os.nova-ui', 'os.date-time-popup', 'os.lit-html', 'os.signals-core', // vendored declarative-UI bundles
];

/** Libraries sandboxed (third-party) apps may request through "uses". */
const SHARED_WITH_THIRD_PARTY = [
  'os.nova-ui', 'os.date-time-popup', 'os.select-popup', 'os.lit-html', 'os.signals-core', 'os.lucide',
  'os.nova-rich-text', 'os.nova-charts', // NovaUI heavy companions
  'os.nova-store', 'os.nova-vlist',
  'os.temporal-fmt', 'os.zod', 'os.nitpicky-md', 'os.papaparse',
];

function loadCatalog() {
  return JSON.parse(readFileSync(new URL('../../../js/libraries/novalib-manifest.json', import.meta.url), 'utf8'));
}

function loadPackage(entry) {
  const pkgPath = new URL(`../../../${entry.file}`, import.meta.url);
  expect(existsSync(pkgPath), entry.file).toBe(true);
  return JSON.parse(readFileSync(pkgPath, 'utf8'));
}

describe('signed .novalib catalog (build-apps.mjs --libraries-only output)', () => {
  it('lists every shipped library with the reserved os. prefix and API version', () => {
    const catalog = loadCatalog();
    const ids = catalog.map((entry) => entry.id);
    for (const id of EXPECTED_LIBRARY_IDS) {
      expect(ids, `catalog missing ${id}`).toContain(id);
    }
    for (const id of SHARED_WITH_THIRD_PARTY) {
      const shared = catalog.find(entry => entry.id === id);
      expect(shared?.systemOnly, `${id} must be usable by sandboxed apps`).toBe(false);
    }
    for (const entry of catalog) {
      expect(entry.id.startsWith('os.')).toBe(true);
      expect(entry.api).toBe(1);
      expect(typeof entry.systemOnly).toBe('boolean');
      if (!SHARED_WITH_THIRD_PARTY.includes(entry.id)) {
        expect(entry.systemOnly, entry.id).toBe(true);
      }
      expect(entry.file).toMatch(/^js\/libraries\/[A-Za-z0-9._-]+\.novalib$/);
    }
  });

  it('ships one signed, integrity-checked package per catalog entry', async () => {
    const catalog = loadCatalog();
    for (const entry of catalog) {
      const pkg = loadPackage(entry);
      expect(pkg.novabyte_app).toBe(true);
      expect(pkg.manifest.id).toBe(entry.id);
      expect(pkg.manifest.kind).toBe('library');

      // Manifest validates with the exact rules the builder applies.
      const files = {};
      for (const [name, encoded] of Object.entries(pkg.files)) {
        files[name] = typeof encoded === 'string' ? encoded : encoded.toString('base64');
      }
      expect(LibraryPackage.validateLibraryManifest(pkg.manifest, files), entry.id).toEqual([]);

      // Signature verifies against the NovaByte System test-key trust anchor.
      const signatureOk = await AppPackage.verifyPackage(pkg, systemPublicJwk, pkg.signing?.method);
      expect(signatureOk, `${entry.id} signature must verify as NovaByte System`).toBe(true);
      expect(pkg.signing.signer).toBe('NovaByte System');

      // Integrity block verifies (or is explicitly 'none' and skipped).
      const integrity = await PackagePacker.verifyPackageIntegrity(pkg);
      if (pkg.integrity && pkg.integrity.method !== 'none') {
        expect(integrity, `${entry.id} integrity must verify`).toBe(true);
      }
    }
  }, 120000);

  it('recomputes a different signature when the package content differs (tamper detection)', async () => {
    const catalog = loadCatalog();
    const entry = catalog.find((item) => item.id === 'os.text-safety');
    const pkg = loadPackage(entry);
    // Tamper with the entry source; the stored signature must stop verifying.
    pkg.files[pkg.manifest.entry] = Buffer.from('export const tampered = 1;').toString('base64');
    const signatureOk = await AppPackage.verifyPackage(pkg, systemPublicJwk, pkg.signing?.method);
    expect(signatureOk).toBe(false);
  });
});
