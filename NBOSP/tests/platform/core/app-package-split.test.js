// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LibraryPackage = require('../../../js/platform/core/library-package.js').LibraryPackage;

const PACKAGE_LIBRARY_IDS = [
  'os.package-key-operations', 'os.package-integrity', 'os.package-validation',
  'os.package-inspection', 'os.package-trust', 'os.package-content-scan',
  'os.package-creation', 'os.library-resolution', 'os.package-install',
];

// app-package.js was split into the nine os.package-* / os.library-resolution
// libraries; the flat path stays only as a composed re-export module for its
// importers (tests + package-packer's build-time require). The behavioral
// surface is pinned by app-package.test.js, app-package.units.test.js,
// app-package.libraries.test.js and app-package.build-counter.test.js —
// which load the composed module and exercise the full API. This file pins
// the split itself: manifests, declared dependencies, the facade
// composition order and the composed module's export surface.
describe('app-package split libraries — manifests', () => {
  it('ships one valid manifest per split library (validated like the builder)', async () => {
    for (const id of PACKAGE_LIBRARY_IDS) {
      const manifest = JSON.parse(await readFile(`js/libraries/${id}/manifest.json`, 'utf8'));
      const entry = await readFile(`js/libraries/${id}/${manifest.entry}`);
      const files = { [manifest.entry]: entry.toString('base64') };
      expect(manifest.id).toBe(id);
      expect(manifest.version).toBe('3.0.2');
      expect(manifest.kind).toBe('library');
      expect(manifest.api).toBe(1);
      expect(manifest.systemOnly).toBe(true);
      expect(LibraryPackage.validateLibraryManifest(manifest, files), id).toEqual([]);
    }
  });

  it('declares the dependency order the facade needs', async () => {
    const usesOf = async id => (JSON.parse(await readFile(`js/libraries/${id}/manifest.json`, 'utf8'))).uses.map(u => u.id);
    expect(await usesOf('os.package-key-operations')).toEqual([]);
    expect(await usesOf('os.package-integrity')).toEqual(['os.package-key-operations']);
    expect(await usesOf('os.package-validation')).toEqual(['os.package-key-operations']);
    expect(await usesOf('os.package-trust')).toEqual(expect.arrayContaining(['os.package-key-operations', 'os.package-inspection']));
    expect(await usesOf('os.package-creation')).toEqual(expect.arrayContaining(['os.package-key-operations', 'os.package-validation', 'os.package-integrity']));
    expect(await usesOf('os.library-resolution')).toEqual(expect.arrayContaining(['os.package-key-operations', 'os.package-trust']));
    expect(await usesOf('os.package-install')).toEqual(expect.arrayContaining([
      'os.package-key-operations', 'os.package-integrity', 'os.package-validation',
      'os.package-trust', 'os.package-content-scan', 'os.library-resolution',
    ]));
  });
});

describe('app-package split libraries — composed surface', () => {
  it('composes the complete AppPackage facade and re-exports the original API', async () => {
    const api = await import('../../../js/platform/core/app-package.js');
    const surface = [
      'validateManifest', 'validatePackageFiles', 'scanPackageContent', 'compareVersions',
      'assertVersionNotDowngrade', 'createPackage', 'signPackage', 'verifyPackage',
      'verifyAgainstTrustStore', 'generateSigningKeyPair', 'resolveLibraries',
      'installPackage', 'assertBuildCounter', 'uninstallPackage', 'extractPackage', 'inspectPackage',
      'computeIntegrity', 'verifyIntegrity', 'closeRunningAppInstances',
      'getSigningMethod', 'getIntegrityMethod', 'listSigningMethods', 'listIntegrityMethods',
    ];
    for (const name of surface) {
      expect(typeof api[name], name).toBe('function');
      expect(typeof globalThis.window.AppPackage[name], 'window.AppPackage.' + name).toBe('function');
    }
    expect(api.SIGNING_METHODS.ed25519).toBeTruthy();
    expect(api.INTEGRITY_METHODS.blake3).toBeTruthy();
    expect(api.DEFAULT_SIGNING_METHOD).toBe('ed25519');
    expect(api.DEFAULT_INTEGRITY_METHOD).toBe('blake3');
    expect(api.NOVAAPP_FORMAT_VERSION).toBe('1.0');
    expect(api.default).toBe(globalThis.window.AppPackage);
  });
});
