import { afterAll, describe, expect, it, vi } from 'vitest';
import { createHash, createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
globalThis.window ??= globalThis;
Object.defineProperty(globalThis, 'crypto', {
  value: (await import('node:crypto')).webcrypto,
  configurable: true,
  writable: true,
});
const AppPackage = require('../../../js/platform/core/app-package.js');
const PackageSigning = require('../../../js/platform/core/package-signing.js').PackageSigning;
const fixtureKey = generateKeyPairSync('ed25519');
const fixturePublicJwk = fixtureKey.publicKey.export({ format: 'jwk' });
const systemPrivateJwk = JSON.parse(readFileSync(new URL('../../../keys/test-system-key.json', import.meta.url), 'utf8'));
const systemPrivateKey = createPrivateKey({ key: systemPrivateJwk, format: 'jwk' });
const systemPublicJwk = { kty: systemPrivateJwk.kty, crv: systemPrivateJwk.crv, x: systemPrivateJwk.x };
const trustStore = [
  { name: 'NovaByte System', method: 'ed25519', publicKey: systemPublicJwk },
  { name: 'Example Publisher', method: 'ed25519', publicKey: fixturePublicJwk },
];

afterAll(() => {
  if (originalCryptoDescriptor) {
    Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
  } else {
    delete globalThis.crypto;
  }
});

function packageWithSignature(manifest, files, key, signer) {
  const encoded = Object.fromEntries(
    Object.entries(files).map(([file, value]) => [
      file,
      Buffer.from(value, 'utf8').toString('base64'),
    ]),
  );
  const manifestSource = JSON.stringify(manifest);
  encoded['manifest.json'] = Buffer.from(manifestSource, 'utf8').toString('base64');
  const pkg = {
    novabyte_app: true,
    manifest,
    files: encoded,
    compiled_at: 1700000000000,
    signing: { method: 'ed25519', signer },
  };
  pkg.signature = sign(null, Buffer.from(PackageSigning.createPayload(pkg)), key).toString('hex');
  pkg.signing.signature = pkg.signature;
  return pkg;
}

function thirdPartyLibrary(manifestOverrides = {}) {
  const source = readFileSync(
    new URL('../../fixtures/libraries/com.example.palette/index.js', import.meta.url),
    'utf8',
  );
  const css = readFileSync(
    new URL('../../fixtures/libraries/com.example.palette/palette.css', import.meta.url),
    'utf8',
  );
  const manifest = {
    id: 'com.example.palette',
    name: 'Example Palette',
    version: '1.0.0',
    kind: 'library',
    entry: 'index.js',
    styles: ['palette.css'],
    exports: ['palette'],
    uses: [],
    ...manifestOverrides,
  };
  return packageWithSignature(manifest, { 'index.js': source, 'palette.css': css }, fixtureKey.privateKey, 'Example Publisher');
}

function systemLibrary(id, overrides = {}) {
  const manifest = {
    id,
    name: id,
    version: '1.0.0',
    kind: 'library',
    api: 1,
    entry: 'index.js',
    exports: ['value'],
    uses: [],
    ...overrides,
  };
  return packageWithSignature(manifest, { 'index.js': 'export const value = true;' }, systemPrivateKey, 'NovaByte System');
}

function appPackage({ uses, system = false, packageSigner = system ? 'NovaByte System' : 'Example Publisher', key = system ? systemPrivateKey : fixtureKey.privateKey, files = {} }) {
  return packageWithSignature({
    id: system ? 'com.nbosp.testsystemapp' : 'com.example.testapp',
    name: 'Test App',
    version: '1.0.0',
    entry: 'index.html',
    ...(system ? { system: true } : {}),
    uses,
  }, { 'index.html': '<!doctype html><title>fixture</title>', ...files }, key, packageSigner);
}

function systemCatalog(...packages) {
  return packages.map(pkg => ({
    id: pkg.manifest.id,
    api: pkg.manifest.api,
    file: `js/libraries/${pkg.manifest.id}.novalib`,
    package: pkg,
  }));
}

function embedLibrary(pkg, fileName = 'vendor.bin') {
  const raw = JSON.stringify(pkg);
  return {
    raw,
    sha256: createHash('sha256').update(raw).digest('hex'),
    files: { [fileName]: raw },
  };
}

function resolve(pkg, catalog = []) {
  return AppPackage.resolveLibraries(pkg, {
    trustStore,
    revocationCheck: () => false,
    systemLibraryCatalog: catalog,
  });
}

describe('shared library package resolution', () => {
  it('resolves a third-party library by signed kind, signer, and hash independent of its carrier extension', async () => {
    const library = thirdPartyLibrary();
    const embedded = embedLibrary(library);
    const app = appPackage({
      uses: [{ id: library.manifest.id, signer: 'Example Publisher', sha256: embedded.sha256 }],
      files: embedded.files,
    });

    const result = await resolve(app);

    expect(result.packages).toHaveLength(1);
    expect(result.packages[0]).toMatchObject({ id: library.manifest.id, hash: embedded.sha256, system: false });
    expect(result.hashes).toEqual([embedded.sha256]);
  });

  it('installs an app and passes its verified shared libraries to the package store', async () => {
    window.Scanner = { scanBase64: async () => ({ safe: true }) };
    const library = thirdPartyLibrary();
    const embedded = embedLibrary(library, 'offline/payload.dat');
    const app = appPackage({
      uses: [{ id: library.manifest.id, signer: 'Example Publisher', sha256: embedded.sha256 }],
      files: embedded.files,
    });
    const store = { installApp: vi.fn(async () => ({})) };
    vi.stubGlobal('AppRegistry', {
      getApp: () => null,
      registerApp: config => config,
      unregisterApp: vi.fn(),
    });
    window.NovaAppPackageStore = store;

    try {
      const result = await AppPackage.installPackage(app, {
        trustStore,
        revocationCheck: () => false,
      });

      expect(result).toMatchObject({ success: true, verified: true, signer: 'Example Publisher' });
      expect(store.installApp).toHaveBeenCalledWith(expect.objectContaining({
        libraryHashes: [embedded.sha256],
        libraryPackages: [expect.objectContaining({ id: library.manifest.id, hash: embedded.sha256 })],
      }));
    } finally {
      delete window.NovaAppPackageStore;
      vi.unstubAllGlobals();
    }
  });

  it('resolves pinned third-party library dependencies as one chain', async () => {
    const dependency = thirdPartyLibrary({ id: 'com.example.palette-dependency' });
    const embeddedDependency = embedLibrary(dependency, 'offline/dependency.data');
    const parent = thirdPartyLibrary({
      id: 'com.example.palette-parent',
      uses: [{
        id: dependency.manifest.id,
        signer: 'Example Publisher',
        sha256: embeddedDependency.sha256,
      }],
    });
    const embeddedParent = embedLibrary(parent, 'offline/parent.data');
    const app = appPackage({
      uses: [{
        id: parent.manifest.id,
        signer: 'Example Publisher',
        sha256: embeddedParent.sha256,
      }],
      files: { ...embeddedParent.files, ...embeddedDependency.files },
    });

    const result = await resolve(app);

    expect(result.packages).toHaveLength(2);
    expect(result.packages.find(record => record.id === parent.manifest.id).dependencies)
      .toEqual([embeddedDependency.sha256]);
    expect(result.packages.find(record => record.id === dependency.manifest.id).hash)
      .toBe(embeddedDependency.sha256);
  });

  it('rejects missing packages, wrong hashes, and wrong signers', async () => {
    const library = thirdPartyLibrary();
    const embedded = embedLibrary(library);
    const files = embedded.files;
    await expect(resolve(appPackage({
      uses: [{ id: library.manifest.id, signer: 'Example Publisher', sha256: embedded.sha256 }],
    }))).rejects.toThrow(/is missing/);
    await expect(resolve(appPackage({
      uses: [{ id: library.manifest.id, signer: 'Example Publisher', sha256: '0'.repeat(64) }],
      files,
    }))).rejects.toThrow(/is missing/);
    await expect(resolve(appPackage({
      uses: [{ id: library.manifest.id, signer: 'Another Publisher', sha256: embedded.sha256 }],
      files,
    }))).rejects.toThrow(/signer mismatch/);

    const tampered = JSON.parse(embedded.raw);
    tampered.manifest.name = 'Tampered Palette';
    const tamperedCarrier = embedLibrary(tampered);
    await expect(resolve(appPackage({
      uses: [{ id: library.manifest.id, signer: 'Example Publisher', sha256: tamperedCarrier.sha256 }],
      files: tamperedCarrier.files,
    }))).rejects.toThrow(/invalid or untrusted signature/);
  });

  it('rejects a package with a signed non-library kind', async () => {
    const wrongKind = thirdPartyLibrary({ kind: 'app' });
    const embedded = embedLibrary(wrongKind);
    const app = appPackage({
      uses: [{ id: wrongKind.manifest.id, signer: 'Example Publisher', sha256: embedded.sha256 }],
      files: embedded.files,
    });
    await expect(resolve(app)).rejects.toThrow(/signed kind "library"/);
  });

  it('loads the OS-signed system package for the requested API major and refuses a mismatch', async () => {
    const library = systemLibrary('os.fixture');
    const app = appPackage({ uses: [{ id: 'os.fixture', api: 1 }] });
    const result = await resolve(app, systemCatalog(library));
    expect(result.packages[0]).toMatchObject({ id: 'os.fixture', system: true });

    await expect(resolve(
      appPackage({ uses: [{ id: 'os.fixture', api: 2 }] }),
      systemCatalog(library),
    )).rejects.toThrow(/API mismatch/);
  });

  describe('apps without a trusted signature', () => {
    const unsigned = uses => {
      const app = appPackage({ uses });
      delete app.signature;
      delete app.signing;
      return app;
    };
    const strangerSigned = uses => appPackage({ uses, key: generateKeyPairSync('ed25519').privateKey });

    it('can use a non-systemOnly system library', async () => {
      const library = systemLibrary('os.fixture');
      for (const app of [unsigned([{ id: 'os.fixture', api: 1 }]), strangerSigned([{ id: 'os.fixture', api: 1 }])]) {
        const result = await resolve(app, systemCatalog(library));
        expect(result.packages[0]).toMatchObject({ id: 'os.fixture', system: true });
      }
    });

    it('still cannot use a systemOnly library', async () => {
      await expect(resolve(
        unsigned([{ id: 'os.sealed', api: 1 }]),
        systemCatalog(systemLibrary('os.sealed', { systemOnly: true })),
      )).rejects.toThrow(/restricted to system apps/);
    });

    it('still cannot use a third-party library', async () => {
      const library = thirdPartyLibrary();
      const embedded = embedLibrary(library);
      const app = unsigned([{ id: library.manifest.id, signer: 'Example Publisher', sha256: embedded.sha256 }]);
      app.files = { ...app.files, ...embedded.files };
      await expect(resolve(app)).rejects.toThrow(/third-party libraries must have a valid trusted package signature/);
    });

    it('is blocked outright when its signature is revoked', async () => {
      const app = appPackage({ uses: [{ id: 'os.fixture', api: 1 }] });
      await expect(AppPackage.resolveLibraries(app, {
        trustStore,
        revocationCheck: signature => signature === app.signature,
        systemLibraryCatalog: systemCatalog(systemLibrary('os.fixture')),
      })).rejects.toThrow(/revoked package signature/);
    });
  });

  it('refuses third-party claims to reserved OS ids and system-only libraries', async () => {
    const notSystemSigned = packageWithSignature({
      ...systemLibrary('os.forged').manifest,
    }, { 'index.js': 'export const value = true;' }, fixtureKey.privateKey, 'Example Publisher');
    const reservedApp = appPackage({ uses: [{ id: 'os.forged', api: 1 }] });
    await expect(resolve(reservedApp, systemCatalog(notSystemSigned))).rejects.toThrow(/not signed by NovaByte System/);

    const systemOnly = systemLibrary('os.sealed', { systemOnly: true });
    await expect(resolve(
      appPackage({ uses: [{ id: 'os.sealed', api: 1 }] }),
      systemCatalog(systemOnly),
    )).rejects.toThrow(/restricted to system apps/);
  });

  it('refuses third-party dependencies from system apps and from system-library chains', async () => {
    const thirdParty = thirdPartyLibrary();
    const embedded = embedLibrary(thirdParty);
    await expect(resolve(appPackage({
      system: true,
      uses: [{ id: thirdParty.manifest.id, signer: 'Example Publisher', sha256: embedded.sha256 }],
      files: embedded.files,
    }))).rejects.toThrow(/System apps cannot load third-party libraries/);

    const systemParent = systemLibrary('os.parent', {
      uses: [{
        id: thirdParty.manifest.id,
        signer: 'Example Publisher',
        sha256: embedded.sha256,
      }],
    });
    await expect(resolve(
      appPackage({ uses: [{ id: 'os.parent', api: 1 }] }),
      systemCatalog(systemParent),
    )).rejects.toThrow(/System library dependencies must be system libraries/);
  });

  it('refuses circular chains and enforces depth and total-library caps', async () => {
    const circularA = systemLibrary('os.loopa', { uses: [{ id: 'os.loopb', api: 1 }] });
    const circularB = systemLibrary('os.loopb', { uses: [{ id: 'os.loopa', api: 1 }] });
    await expect(resolve(
      appPackage({ uses: [{ id: 'os.loopa', api: 1 }] }),
      systemCatalog(circularA, circularB),
    )).rejects.toThrow(/Circular library dependency/);

    const chain = Array.from({ length: 9 }, (_, index) => systemLibrary(
      `os.depth${index}`,
      { uses: index === 8 ? [] : [{ id: `os.depth${index + 1}`, api: 1 }] },
    ));
    await expect(resolve(
      appPackage({ uses: [{ id: 'os.depth0', api: 1 }] }),
      systemCatalog(...chain),
    )).rejects.toThrow(/depth exceeds 8/);

    const libraries = Array.from({ length: 33 }, (_, index) => {
      const pkg = thirdPartyLibrary({ id: `com.example.palette${index}` });
      return { pkg, ...embedLibrary(pkg, `packages/lib-${index}.data`) };
    });
    const wideApp = appPackage({
      uses: libraries.map(({ pkg, sha256 }) => ({
        id: pkg.manifest.id,
        signer: 'Example Publisher',
        sha256,
      })),
      files: Object.assign({}, ...libraries.map(item => item.files)),
    });
    await expect(resolve(wideApp)).rejects.toThrow(/count exceeds 32/);
  });

  it('rejects malformed library permissions and unsupported file types', () => {
    const valid = {
      id: 'com.example.invalid',
      version: '1.0.0',
      kind: 'library',
      entry: 'index.js',
      exports: ['value'],
    };
    const support = require('../../../js/platform/core/library-package.js').LibraryPackage;
    expect(support.validateLibraryManifest({ ...valid, can: [] }, { 'index.js': 'YQ==' }))
      .toContain('Libraries cannot declare "can"');
    expect(support.validateLibraryManifest({ ...valid, units: [] }, { 'index.js': 'YQ==' }))
      .toContain('Libraries cannot declare "units"');
    expect(support.validateLibraryManifest({ ...valid, background: 'worker.js' }, { 'index.js': 'YQ==' }))
      .toContain('Libraries cannot declare "background"');
    expect(support.validateLibraryManifest(valid, {
      'index.js': 'YQ==',
      'worker.wasm': 'YQ==',
    })).toContain('Libraries only support JavaScript and CSS files: "worker.wasm"');
  });

  // A3 pins: a system-library use carries only the id and the api — no
  // version, signer or hash — so what the guest receives is whatever the
  // OS catalog serves at resolve time, and a restyle reaches every
  // api-matching guest without any change on the app's side.
  describe('system library versioning', () => {
    it('delivers the package the catalog serves at resolve time', async () => {
      const app = appPackage({ uses: [{ id: 'os.novaui-fix', api: 1 }] });
      const first = await resolve(app, systemCatalog(systemLibrary('os.novaui-fix')));
      expect(first.packages[0]).toMatchObject({ id: 'os.novaui-fix', system: true });

      const restyled = systemLibrary('os.novaui-fix', { version: '1.0.1' });
      const second = await resolve(app, systemCatalog(restyled));
      expect(second.packages[0].package.manifest.version).toBe('1.0.1');
      expect(second.packages[0].hash).not.toBe(first.packages[0].hash);
    });

    it('serves the current package over the file path the real catalog uses', async () => {
      const restyled = systemLibrary('os.novaui-fix', { version: '1.0.2' });
      const raw = JSON.stringify(restyled);
      const result = await AppPackage.resolveLibraries(
        appPackage({ uses: [{ id: 'os.novaui-fix', api: 1 }] }),
        {
          trustStore,
          revocationCheck: () => false,
          systemLibraryCatalog: [{ id: 'os.novaui-fix', api: 1, file: 'js/libraries/os.novaui-fix.novalib' }],
          fetchImpl: async () => ({ ok: true, status: 200, text: async () => raw }),
        },
      );
      expect(result.packages[0].package.manifest.version).toBe('1.0.2');
    });

    it('refuses to pin a signer or hash onto a system-library use', () => {
      const support = require('../../../js/platform/core/library-package.js').LibraryPackage;
      expect(support.validateUses([{ id: 'os.nova-ui', api: 1, signer: 'NovaByte System' }]))
        .toContain('uses[0] cannot pin a signer or hash for a system library');
      expect(support.validateUses([{ id: 'os.nova-ui', api: 1, sha256: 'a'.repeat(64) }]))
        .toContain('uses[0] cannot pin a signer or hash for a system library');
      expect(support.validateUses([{ id: 'os.nova-ui', api: 1 }])).toEqual([]);
    });

    it('refuses a catalog entry whose api disagrees with the package it serves', async () => {
      const library = systemLibrary('os.catalog-api');
      const catalog = [{ id: 'os.catalog-api', api: 2, file: 'js/libraries/os.catalog-api.novalib', package: library }];
      await expect(resolve(appPackage({ uses: [{ id: 'os.catalog-api', api: 1 }] }), catalog))
        .rejects.toThrow(/API does not match the OS catalog/);
    });
  });
});
