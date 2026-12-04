import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const nobleHashesMock = {
  blake3: (data) => {
    if (typeof data === 'string') data = new TextEncoder().encode(data);
    const bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) bytes[i] = (data[i] + 1) % 256;
    return bytes;
  },
};

describe('AppPackage (js/platform/core/app-package.js)', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.doMock('@noble/hashes', () => nobleHashesMock);
    globalThis.AppRegistry = {
      getApp: vi.fn(() => null),
      registerApp: vi.fn((config) => config),
      unregisterApp: vi.fn(() => false),
    };
    window.NovaAppPackageStore = {
      installApp: vi.fn(async () => ({})),
      removeApp: vi.fn(async () => true),
    };
    globalThis.crypto = {
      randomUUID: () => 'test-uuid',
      getRandomValues: (arr) => { for (let i = 0; i < arr.length; i++) arr[i] = (Math.random() * 256) | 0; return arr; },
      subtle: {
        importKey: vi.fn().mockResolvedValue({}),
        sign: vi.fn().mockResolvedValue(new Uint8Array(32).fill(0xAB)),
        verify: vi.fn().mockResolvedValue(true),
        generateKey: vi.fn().mockResolvedValue({
          publicKey: { type: 'public', algorithm: { name: 'Ed25519' } },
          privateKey: { type: 'private', algorithm: { name: 'Ed25519' } },
        }),
        // Input-dependent digest: a constant mock made every hash identical,
        // so integrity checks could never detect tampering and the
        // "rejects tampered file content" assertions always failed. This
        // folds the input into a deterministic 32-byte digest instead —
        // same bytes in, same hash out; different bytes, different hash.
        digest: vi.fn(async (_algo, data) => {
          const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
          const out = new Uint8Array(32);
          for (let i = 0; i < bytes.length; i++) out[i % 32] = (out[i % 32] ^ bytes[i]) & 0xFF;
          out[31] = (out[31] ^ bytes.length) & 0xFF;
          return out.buffer;
        }),
      },
    };
  });

  const validManifest = {
    id: 'com.test.app',
    name: 'Test App',
    version: '1.0.0',
    entry: 'index.html',
  };

  describe('validateManifest', () => {
    it('returns valid for a correct manifest', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      const result = validateManifest(validManifest);
      expect(result.valid).toBe(true);
    });

    it('requires webapp packages to declare an absolute http(s) url without credentials', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      const webapp = { ...validManifest, type: 'webapp' };
      expect(validateManifest({ ...webapp, url: 'https://example.com/app' }).valid).toBe(true);
      for (const url of [undefined, '', '/api/apps', 'javascript:alert(1)', 'file:///etc/passwd', 'https://u:p@example.com/']) {
        expect(validateManifest({ ...webapp, url }).valid).toBe(false);
      }
    });

    it('accepts well-formed file handler declarations and rejects malformed ones', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      expect(validateManifest({
        ...validManifest,
        handles: { protocols: ['https:'], extensions: ['.md'], mimeTypes: ['text/markdown', 'image/*'] },
      }).valid).toBe(true);
      const invalid = validateManifest({
        ...validManifest,
        handles: { extensions: ['md'], mimeTypes: ['image/*/extra'], unexpected: [] },
      });
      expect(invalid.valid).toBe(false);
      expect(invalid.errors).toEqual(expect.arrayContaining([
        'handles.unexpected is not supported',
        'handles.extensions[0] is invalid',
        'handles.mimeTypes[0] is invalid',
      ]));
    });

    it('accepts valid app IPC declarations and rejects unsupported or malformed exports', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      expect(validateManifest({
        ...validManifest,
        ipc: {
          exports: ['service:com.example.clock.current', 'provider:com.example.contacts.lookup'],
          receives: ['com.example.notes.changed'],
        },
      }).valid).toBe(true);
      const invalid = validateManifest({
        ...validManifest,
        ipc: {
          exports: ['service:../escape', 'unknown:endpoint'],
          receives: ['BAD ACTION'],
          unexpected: [],
        },
      });
      expect(invalid.valid).toBe(false);
      expect(invalid.errors).toEqual(expect.arrayContaining([
        'ipc.unexpected is not supported',
        'ipc.exports[0] is invalid',
        'ipc.exports[1] is invalid',
        'ipc.receives[0] is invalid',
      ]));
    });

    it('flags missing required fields', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      const result = validateManifest({ id: 'com.test' });
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('returns invalid for null manifest', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      let threw = false;
      let result = null;
      try {
        result = validateManifest(null);
      } catch (e) {
        threw = true;
      }
      expect(threw || (result && result.valid === false)).toBe(true);
    });
  });

  describe('createPackage', () => {
    it('creates a package with manifest and files', async () => {
      const { createPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, {
        'index.html': '<h1>Hello</h1>',
        'app.js': 'console.log(1)',
      });
      expect(pkg.novabyte_app).toBe('1.0');
      expect(pkg.manifest.id).toBe('com.test.app');
      expect(Object.keys(pkg.files).length).toBe(2);
      expect(pkg.signing).toBeNull();
      expect(pkg.integrity).toBeNull();
    });

    it('creates empty package with no files', async () => {
      const { createPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, {});
      expect(pkg).toBeDefined();
      expect(Object.keys(pkg.files).length).toBe(0);
    });

    it('embeds integrity hashes when integrityMethod is provided', async () => {
      const { createPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'sha256' });
      expect(pkg.integrity).toBeDefined();
      expect(pkg.integrity.method).toBe('sha256');
      expect(typeof pkg.integrity.payloadHash).toBe('string');
    });
  });

  describe('listSigningMethods / listIntegrityMethods', () => {
    it('returns signing methods with expected entries', async () => {
      const { listSigningMethods } = await import('../../../js/platform/core/app-package.js');
      const methods = listSigningMethods();
      const ids = methods.map(m => m.id);
      expect(ids).toContain('ed25519');
      expect(ids).toContain('ml-dsa-65');
      expect(ids).toContain('ed448');
      expect(ids).toContain('ecdsa-p256');
      expect(ids).toContain('ecdsa-p384');
      expect(ids).toContain('rsa-pss-4096');
      expect(ids).toContain('custom');
      expect(methods.find(m => m.id === 'ed25519').experimental).toBeFalsy();
      expect(methods.find(m => m.id === 'ml-dsa-65').experimental).toBe(true);
    });

    it('returns integrity methods with expected entries', async () => {
      const { listIntegrityMethods } = await import('../../../js/platform/core/app-package.js');
      const methods = listIntegrityMethods();
      const ids = methods.map(m => m.id);
      expect(ids).toContain('blake3');
      expect(ids).toContain('sha256');
      expect(ids).toContain('sha512');
      expect(ids).toContain('none');
    });
  });

  describe('getSigningMethod / getIntegrityMethod', () => {
    it('reads signing method from package', async () => {
      const { getSigningMethod } = await import('../../../js/platform/core/app-package.js');
      const pkg = { signing: { method: 'ed25519' } };
      expect(getSigningMethod(pkg)).toBe('ed25519');
    });

    it('returns null for unknown signing method', async () => {
      const { getSigningMethod } = await import('../../../js/platform/core/app-package.js');
      const pkg = { signing: { method: 'unknown' } };
      expect(getSigningMethod(pkg)).toBeNull();
    });

    it('reads integrity method from package', async () => {
      const { getIntegrityMethod } = await import('../../../js/platform/core/app-package.js');
      const pkg = { integrity: { method: 'sha256' } };
      expect(getIntegrityMethod(pkg)).toBe('sha256');
    });

    it('returns null when no integrity block', async () => {
      const { getIntegrityMethod } = await import('../../../js/platform/core/app-package.js');
      expect(getIntegrityMethod({})).toBeNull();
    });
  });

  describe('computeIntegrity / verifyIntegrity', () => {
    it('computes blake3 integrity hashes', async () => {
      const { createPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'blake3' });
      expect(pkg.integrity.method).toBe('blake3');
      expect(typeof pkg.integrity.payloadHash).toBe('string');
      expect(Object.keys(pkg.integrity.fileHashes).length).toBe(1);
    });

    it('computes sha256 integrity hashes', async () => {
      const { createPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, { 'a.txt': 'abc' }, { integrityMethod: 'sha256' });
      expect(pkg.integrity.method).toBe('sha256');
      expect(typeof pkg.integrity.payloadHash).toBe('string');
    });

    it('skips integrity when method is none', async () => {
      const { createPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, { 'a.txt': 'abc' }, { integrityMethod: 'none' });
      expect(pkg.integrity).toBeNull();
    });

    it('verifies integrity for a valid package', async () => {
      const { createPackage, verifyIntegrity } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'sha256' });
      const ok = await verifyIntegrity(pkg);
      expect(ok).toBe(true);
    });

    it('rejects tampered file content', async () => {
      const { createPackage, verifyIntegrity } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'sha256' });
      pkg.files['index.html'] = btoa(unescape(encodeURIComponent('<h1>Tampered</h1>')));
      const ok = await verifyIntegrity(pkg);
      expect(ok).toBe(false);
    });

    it('returns false when no integrity block', async () => {
      const { createPackage, verifyIntegrity } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, {});
      const ok = await verifyIntegrity(pkg);
      expect(ok).toBe(false);
    });
  });

  describe('signPackage / verifyPackage (multi-method)', () => {
    const fakePrivateJwk = { kty: 'OKP', crv: 'Ed25519', x: 'x', d: 'd' };
    const fakePublicJwk = { kty: 'OKP', crv: 'Ed25519', x: 'x' };

    it('signs a package with Ed25519 and returns a signature string', async () => {
      const { createPackage, signPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, {});
      const sig = await signPackage(pkg, fakePrivateJwk, { method: 'ed25519' });
      expect(typeof sig).toBe('string');
      expect(sig.length).toBeGreaterThan(0);
      // signPackage is a pure primitive — it does not mutate the envelope;
      // createPackage is what records the method on pkg.signing.
      const signed = await createPackage(validManifest, {}, {
        signingKey: fakePrivateJwk, signingMethod: 'ed25519',
      });
      expect(signed.signing?.method).toBe('ed25519');
      expect(typeof signed.signature).toBe('string');
      expect(signed.signature.length).toBeGreaterThan(0);
    });

    it('verifies a package against a public key with explicit method', async () => {
      const { createPackage, signPackage, verifyPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, {});
      const sig = await signPackage(pkg, fakePrivateJwk, { method: 'ed25519' });
      pkg.signature = sig;
      const ok = await verifyPackage(pkg, fakePublicJwk, 'ed25519');
      expect(ok).toBe(true);
    });

    it('supports custom signing via function', async () => {
      const { createPackage, signPackage, verifyPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, {});
      const customSig = 'custom-sig-123';
      const verifier = vi.fn().mockResolvedValue(true);
      const sig = await signPackage(pkg, () => Promise.resolve(customSig), { method: 'custom' });
      expect(sig).toBe(customSig);
      pkg.signature = sig;
      const ok = await verifyPackage(pkg, verifier, 'custom');
      expect(ok).toBe(true);
      expect(verifier).toHaveBeenCalledWith(customSig, expect.any(String));
    });

    it('returns false for null package', async () => {
      const { verifyPackage } = await import('../../../js/platform/core/app-package.js');
      const result = await verifyPackage(null, fakePublicJwk, 'ed25519');
      expect(result).toBe(false);
    });

    it('rejects a package when the trust store has no matching entries', async () => {
      const { createPackage, signPackage, verifyAgainstTrustStore } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, {});
      pkg.signature = await signPackage(pkg, fakePrivateJwk, { method: 'ed25519' });
      const result = await verifyAgainstTrustStore(pkg, []);
      expect(result.trusted).toBe(false);
      expect(result.signer).toBe(null);
    });

    it('returns a stable key fingerprint independent of the display name', async () => {
      const { createPackage, generateSigningKeyPair, signPackage, verifyAgainstTrustStore } =
        await import('../../../js/platform/core/app-package.js');
      const pair = await generateSigningKeyPair('ed25519');
      const pkg = await createPackage(validManifest, {});
      pkg.signature = await signPackage(pkg, pair.privateJwk, { method: 'ed25519' });

      const first = await verifyAgainstTrustStore(pkg, [{
        name: 'Publisher One',
        publicKey: pair.publicJwk,
        method: 'ed25519',
      }]);
      const renamed = await verifyAgainstTrustStore(pkg, [{
        name: 'Publisher Two',
        publicKey: pair.publicJwk,
        method: 'ed25519',
      }]);

      expect(first.trusted).toBe(true);
      expect(first.signerIdentity).toMatch(/^sha256:[a-f0-9]{64}$/);
      expect(renamed.signerIdentity).toBe(first.signerIdentity);
    });
  });

  describe('installPackage', () => {
    it('allows install when integrity fallback is enabled and signature is missing', async () => {
      const { createPackage, installPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'sha256' });
      const result = await installPackage(pkg, {
        skipVerify: false,
        trustStore: [],
        allowUnverified: true,
        allowIntegrityFallback: true,
      });
      expect(result.verified).toBe(true);
      expect(result.success).toBe(true);
    });

    it('rejects install when neither signature nor integrity is valid and fallback is disabled', async () => {
      const { createPackage, installPackage } = await import('../../../js/platform/core/app-package.js');
      const pkg = await createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'none' });
      let threw = false;
      try {
        await installPackage(pkg, {
          skipVerify: false,
          trustStore: [],
          allowUnverified: false,
          allowIntegrityFallback: false,
        });
      } catch (e) {
        threw = true;
      }
      expect(threw).toBe(true);
    });

    it('preserves package trust metadata on the registered bundled app', async () => {
      const { installPackage } = await import('../../../js/platform/core/app-package.js');
      const previousPackageStore = window.NovaAppPackageStore;
      const storeInstall = vi.fn(async () => {});
      window.NovaAppPackageStore = { installApp: storeInstall };
      try {
        const pkg = {
          novabyte_app: '1.0',
          compiled_at: 123456789,
          manifest: { ...validManifest, system: true },
          files: { 'index.html': '' },
          signature: null,
          signing: null,
          integrity: { method: 'none' },
        };

        await installPackage(pkg, { source: 'system-bundle' });

        const registeredApp = globalThis.AppRegistry.registerApp.mock.calls[0][0];
        expect(registeredApp).toMatchObject({
          source: 'system-bundle',
          verified: true,
          signer: 'NovaByte System',
          system: true,
          manifest: pkg.manifest,
          integrity: pkg.integrity,
          signing: pkg.signing,
          novabyte_app: pkg.novabyte_app,
          compiled_at: pkg.compiled_at,
        });
        expect(storeInstall).toHaveBeenCalledWith(expect.objectContaining({
          system: true,
          source: 'system-bundle',
        }));
      } finally {
        if (previousPackageStore === undefined) delete window.NovaAppPackageStore;
        else window.NovaAppPackageStore = previousPackageStore;
      }
    });

    it('does not content-scan verified system packages', async () => {
      const { installPackage } = await import('../../../js/platform/core/app-package.js');
      const previousWindowScanner = window.Scanner;
      const previousGlobalScanner = globalThis.Scanner;
      const scanBase64 = vi.fn(async () => ({ safe: false, reason: 'test detection' }));
      window.Scanner = { scanBase64 };
      globalThis.Scanner = window.Scanner;

      try {
        await installPackage({
          novabyte_app: '1.0',
          compiled_at: 123456789,
          manifest: { ...validManifest, id: 'com.nbosp.test', entry: 'app.js', system: true },
          files: { 'app.js': 'eval("bundled system app")' },
          signature: null,
          signing: null,
          integrity: { method: 'none' },
        }, { source: 'system-bundle' });

        expect(scanBase64).not.toHaveBeenCalled();
      } finally {
        if (previousWindowScanner === undefined) delete window.Scanner;
        else window.Scanner = previousWindowScanner;
        if (previousGlobalScanner === undefined) delete globalThis.Scanner;
        else globalThis.Scanner = previousGlobalScanner;
      }
    });

    it('still scans an unverified package that claims to be a system app', async () => {
      const { installPackage } = await import('../../../js/platform/core/app-package.js');
      const previousWindowScanner = window.Scanner;
      const previousGlobalScanner = globalThis.Scanner;
      const scanBase64 = vi.fn(async () => ({ safe: true }));
      window.Scanner = { scanBase64 };
      globalThis.Scanner = window.Scanner;

      try {
        await installPackage({
          novabyte_app: '1.0',
          compiled_at: 123456789,
          manifest: { ...validManifest, system: true },
          files: { 'index.html': '<h1>Test</h1>' },
          signature: null,
          signing: null,
          integrity: { method: 'none' },
        }, { trustStore: [], allowUnverified: true });

        expect(scanBase64).toHaveBeenCalled();
      } finally {
        if (previousWindowScanner === undefined) delete window.Scanner;
        else window.Scanner = previousWindowScanner;
        if (previousGlobalScanner === undefined) delete globalThis.Scanner;
        else globalThis.Scanner = previousGlobalScanner;
      }
    });

    describe('close-before-replace (2026-11-16)', () => {
      // installPackage() funnels every force-replace of an already-installed
      // .novaapp (Packages tool "Force overwrite", MyAppsManager forced
      // installs, boot reconcile, the system-bundle watcher). A replacement
      // must shut the running instances of the OLD app down BEFORE the
      // registry entry / package-store record are swapped underneath them.
      //
      // NOTE on restore scope: the second half of THIS FILE runs at file
      // top level (outside the describe with the shared beforeEach), so it
      // inherits whatever globalThis.AppRegistry the last test here left
      // behind. Snapshot and restore the mock implementations too, not just
      // the WM/OS/AppSandbox/Notify globals.
      const snapshot = () => ({
        WM: globalThis.WM,
        OS: globalThis.OS,
        AppSandbox: globalThis.AppSandbox,
        Notify: globalThis.Notify,
        registryGetApp: globalThis.AppRegistry?.getApp,
        registryRegisterApp: globalThis.AppRegistry?.registerApp,
      });
      const restore = (snap) => {
        for (const key of ['WM', 'OS', 'AppSandbox', 'Notify']) {
          if (snap[key] === undefined) delete globalThis[key];
          else globalThis[key] = snap[key];
        }
        if (globalThis.AppRegistry) {
          if (snap.registryGetApp === undefined) delete globalThis.AppRegistry.getApp;
          else globalThis.AppRegistry.getApp = snap.registryGetApp;
          if (snap.registryRegisterApp === undefined) delete globalThis.AppRegistry.registerApp;
          else globalThis.AppRegistry.registerApp = snap.registryRegisterApp;
        }
      };
      let snap;

      beforeEach(() => { snap = snapshot(); });
      afterEach(() => restore(snap));

      const runningEnvironment = () => {
        const order = [];
        globalThis.WM = {
          closeWindow: vi.fn(async (wid) => { order.push(`closeWindow:${wid}`); }),
        };
        globalThis.OS = {
          windows: new Map([
            ['win-1', { appId: 'com.test.app' }],
            ['win-2', { appId: 'com.test.app' }],
            ['win-3', { appId: 'com.other.app' }],
          ]),
        };
        globalThis.AppSandbox = {
          getAllSandboxes: vi.fn(() => [
            { appId: 'com.test.app', sandboxId: 'sb-bg', backgrounded: true },
            { appId: 'com.test.app', sandboxId: 'sb-fg', backgrounded: false },
            { appId: 'com.other.app', sandboxId: 'sb-other', backgrounded: true },
          ]),
          terminateBackground: vi.fn((sid) => { order.push(`terminateBackground:${sid}`); }),
        };
        globalThis.Notify = { unpin: vi.fn() };
        return order;
      };

      it('force-replacing a running app closes its windows and backgrounded sandboxes BEFORE the registry swap', async () => {
        const { installPackage } = await import('../../../js/platform/core/app-package.js');
        const order = runningEnvironment();
        globalThis.AppRegistry.getApp = vi.fn(() => ({ id: 'com.test.app', name: 'Test App', version: '1.0.0' }));
        const registerApp = vi.fn((config) => { order.push('registerApp'); return config; });
        globalThis.AppRegistry.registerApp = registerApp;

        const pkg = {
          novabyte_app: '1.0',
          compiled_at: 123456789,
          manifest: { ...validManifest, version: '2.0.0' },
          files: { 'index.html': '' },
          signature: null,
          signing: null,
          integrity: { method: 'none' },
        };
        const result = await installPackage(pkg, { skipVerify: true, force: true });

        expect(result.success).toBe(true);
        // Only the replaced app's windows, each with forceKill so a
        // system:background:live grant can't leave an orphaned webview.
        expect(globalThis.WM.closeWindow).toHaveBeenCalledTimes(2);
        expect(globalThis.WM.closeWindow).toHaveBeenCalledWith('win-1', { forceKill: true });
        expect(globalThis.WM.closeWindow).toHaveBeenCalledWith('win-2', { forceKill: true });
        // Only the replaced app's BACKGROUNDED sandbox; the foreground one
        // belongs to a window the close above already handled, and other
        // apps' sandboxes are untouched.
        expect(globalThis.AppSandbox.terminateBackground).toHaveBeenCalledTimes(1);
        expect(globalThis.AppSandbox.terminateBackground).toHaveBeenCalledWith('sb-bg');
        expect(globalThis.Notify.unpin).toHaveBeenCalledWith('pin_bg_com.test.app');
        // Strict ordering: full shutdown of the old instance, then swap.
        expect(order.indexOf('registerApp')).toBeGreaterThan(order.indexOf('terminateBackground:sb-bg'));
        for (const wid of ['win-1', 'win-2']) {
          expect(order.indexOf(`closeWindow:${wid}`)).toBeLessThan(order.indexOf('registerApp'));
        }
      });

      it('a fresh install (nothing registered under the id) closes nothing', async () => {
        const { installPackage } = await import('../../../js/platform/core/app-package.js');
        runningEnvironment();
        globalThis.AppRegistry.getApp = vi.fn(() => null);

        const pkg = {
          novabyte_app: '1.0',
          compiled_at: 123456789,
          manifest: validManifest,
          files: { 'index.html': '' },
          signature: null,
          signing: null,
          integrity: { method: 'none' },
        };
        const result = await installPackage(pkg, { skipVerify: true });

        expect(result.success).toBe(true);
        expect(globalThis.WM.closeWindow).not.toHaveBeenCalled();
        expect(globalThis.AppSandbox.terminateBackground).not.toHaveBeenCalled();
      });

      it('a non-forced duplicate still throws and closes nothing', async () => {
        const { installPackage } = await import('../../../js/platform/core/app-package.js');
        runningEnvironment();
        globalThis.AppRegistry.getApp = vi.fn(() => ({ id: 'com.test.app', name: 'Test App', version: '1.0.0' }));

        const pkg = {
          novabyte_app: '1.0',
          compiled_at: 123456789,
          manifest: validManifest,
          files: { 'index.html': '' },
          signature: null,
          signing: null,
          integrity: { method: 'none' },
        };
        await expect(installPackage(pkg, { skipVerify: true }))
          .rejects.toThrow(/already installed/i);
        expect(globalThis.WM.closeWindow).not.toHaveBeenCalled();
        expect(globalThis.AppSandbox.terminateBackground).not.toHaveBeenCalled();
        expect(globalThis.AppRegistry.registerApp).not.toHaveBeenCalled();
      });

      it('survives hosts without WM/AppSandbox (bare test VMs, pre-window boot)', async () => {
        const { installPackage, closeRunningAppInstances } = await import('../../../js/platform/core/app-package.js');
        // No WM/OS/AppSandbox/Notify globals at all — closeRunningAppInstances
        // must be a silent no-op, not a crash.
        await expect(closeRunningAppInstances('com.test.app')).resolves.toBe(false);

        globalThis.AppRegistry.getApp = vi.fn(() => ({ id: 'com.test.app', name: 'Test App', version: '1.0.0' }));
        const pkg = {
          novabyte_app: '1.0',
          compiled_at: 123456789,
          manifest: { ...validManifest, version: '2.0.0' },
          files: { 'index.html': '' },
          signature: null,
          signing: null,
          integrity: { method: 'none' },
        };
        const result = await installPackage(pkg, { skipVerify: true, force: true });
        expect(result.success).toBe(true);
      });
    });
  });
});

  const validManifest = {
    id: 'com.test.app',
    name: 'Test App',
    version: '1.0.0',
    entry: 'index.html',
  };

  describe('validateManifest', () => {
    it('returns valid for a correct manifest', () => {
      const result = AppPackage.validateManifest(validManifest);
      expect(result.valid).toBe(true);
    });

    it('requires unrestrictedEntry for the separate system:root permission', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      expect(validateManifest({
        ...validManifest,
        permissions: ['system:root'],
      }).errors).toContain('system:root requires unrestrictedEntry to name a packaged JavaScript file');
      expect(validateManifest({
        ...validManifest,
        permissions: ['system:root'],
        unrestrictedEntry: 'root.js',
      }).valid).toBe(true);
    });

    it('accepts the supported Home role and rejects unknown app roles', () => {
      expect(AppPackage.validateManifest({
        ...validManifest,
        handles: { roles: ['home'] },
      }).valid).toBe(true);
      expect(AppPackage.validateManifest({
        ...validManifest,
        handles: { roles: ['system-admin'] },
      }).valid).toBe(false);
    });

    it('flags missing required fields', () => {
      const result = AppPackage.validateManifest({ id: 'com.test' });
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('returns invalid for null manifest', () => {
      let threw = false;
      let result = null;
      try {
        result = AppPackage.validateManifest(null);
      } catch (e) {
        threw = true;
      }
      expect(threw || (result && result.valid === false)).toBe(true);
    });
  });

  describe('createPackage', () => {
    it('creates a package with manifest and files', async () => {
      const pkg = await AppPackage.createPackage(validManifest, {
        'index.html': '<h1>Hello</h1>',
        'app.js': 'console.log(1)',
      });
      expect(pkg.novabyte_app).toBe('1.0');
      expect(pkg.manifest.id).toBe('com.test.app');
      expect(Object.keys(pkg.files).length).toBe(2);
      expect(pkg.signing).toBeNull();
      expect(pkg.integrity).toBeNull();
    });

    it('creates empty package with no files', async () => {
      const pkg = await AppPackage.createPackage(validManifest, {});
      expect(pkg).toBeDefined();
      expect(Object.keys(pkg.files).length).toBe(0);
    });

    it('rejects root packages when their declared entry is not packaged', async () => {
      const { createPackage } = await import('../../../js/platform/core/app-package.js');
      await expect(createPackage({
        ...validManifest,
        permissions: ['system:root'],
        unrestrictedEntry: 'root.js',
      }, {
        'index.html': '<p>root</p>',
      })).rejects.toThrow('Root package is missing unrestrictedEntry file "root.js"');
    });

    it('embeds integrity hashes when integrityMethod is provided', async () => {
      const pkg = await AppPackage.createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'sha256' });
      expect(pkg.integrity).toBeDefined();
      expect(pkg.integrity.method).toBe('sha256');
      expect(pkg.integrity.payloadHash).toBeDefined();
      expect(typeof pkg.integrity.payloadHash).toBe('string');
    });
  });

  describe('listSigningMethods / listIntegrityMethods', () => {
    it('returns signing methods with expected entries', () => {
      const methods = AppPackage.listSigningMethods();
      const ids = methods.map(m => m.id);
      expect(ids).toContain('ed25519');
      expect(ids).toContain('ml-dsa-65');
      expect(ids).toContain('ed448');
      expect(ids).toContain('ecdsa-p256');
      expect(ids).toContain('ecdsa-p384');
      expect(ids).toContain('rsa-pss-4096');
      expect(ids).toContain('custom');
      expect(methods.find(m => m.id === 'ed25519').experimental).toBeFalsy();
      expect(methods.find(m => m.id === 'ml-dsa-65').experimental).toBe(true);
    });

    it('returns integrity methods with expected entries', () => {
      const methods = AppPackage.listIntegrityMethods();
      const ids = methods.map(m => m.id);
      expect(ids).toContain('blake3');
      expect(ids).toContain('sha256');
      expect(ids).toContain('sha512');
      expect(ids).toContain('none');
    });
  });

  describe('getSigningMethod / getIntegrityMethod', () => {
    it('reads signing method from package', () => {
      const pkg = { signing: { method: 'ed25519' } };
      expect(AppPackage.getSigningMethod(pkg)).toBe('ed25519');
    });

    it('returns null for unknown signing method', () => {
      const pkg = { signing: { method: 'unknown' } };
      expect(AppPackage.getSigningMethod(pkg)).toBeNull();
    });

    it('reads integrity method from package', () => {
      const pkg = { integrity: { method: 'sha256' } };
      expect(AppPackage.getIntegrityMethod(pkg)).toBe('sha256');
    });

    it('returns null when no integrity block', () => {
      expect(AppPackage.getIntegrityMethod({})).toBeNull();
    });
  });

  describe('computeIntegrity / verifyIntegrity', () => {
    it('computes blake3 integrity hashes', async () => {
      const pkg = await AppPackage.createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'blake3' });
      expect(pkg.integrity.method).toBe('blake3');
      expect(typeof pkg.integrity.payloadHash).toBe('string');
      expect(Object.keys(pkg.integrity.fileHashes).length).toBe(1);
    });

    it('computes sha256 integrity hashes', async () => {
      const pkg = await AppPackage.createPackage(validManifest, { 'a.txt': 'abc' }, { integrityMethod: 'sha256' });
      expect(pkg.integrity.method).toBe('sha256');
      expect(typeof pkg.integrity.payloadHash).toBe('string');
    });

    it('skips integrity when method is none', async () => {
      const pkg = await AppPackage.createPackage(validManifest, { 'a.txt': 'abc' }, { integrityMethod: 'none' });
      expect(pkg.integrity).toBeNull();
    });

    it('verifies integrity for a valid package', async () => {
      const pkg = await AppPackage.createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'sha256' });
      const ok = await AppPackage.verifyIntegrity(pkg);
      expect(ok).toBe(true);
    });

    it('rejects tampered file content', async () => {
      const pkg = await AppPackage.createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'sha256' });
      pkg.files['index.html'] = btoa(unescape(encodeURIComponent('<h1>Tampered</h1>')));
      const ok = await AppPackage.verifyIntegrity(pkg);
      expect(ok).toBe(false);
    });

    it('returns false when no integrity block', async () => {
      const pkg = await AppPackage.createPackage(validManifest, {});
      const ok = await AppPackage.verifyIntegrity(pkg);
      expect(ok).toBe(false);
    });
  });

  describe('signPackage / verifyPackage (multi-method)', () => {
    const fakePrivateJwk = { kty: 'OKP', crv: 'Ed25519', x: 'x', d: 'd' };
    const fakePublicJwk = { kty: 'OKP', crv: 'Ed25519', x: 'x' };

    it('signs a package with Ed25519 and returns a signature string', async () => {
      const pkg = await AppPackage.createPackage(validManifest, {});
      const sig = await AppPackage.signPackage(pkg, fakePrivateJwk, { method: 'ed25519' });
      expect(typeof sig).toBe('string');
      expect(sig.length).toBeGreaterThan(0);
      // signPackage is a pure primitive — createPackage records the method.
      const signed = await AppPackage.createPackage(validManifest, {}, {
        signingKey: fakePrivateJwk, signingMethod: 'ed25519',
      });
      expect(signed.signing?.method).toBe('ed25519');
      expect(typeof signed.signature).toBe('string');
    });

    it('verifies a package against a public key with explicit method', async () => {
      const pkg = await AppPackage.createPackage(validManifest, {});
      const sig = await AppPackage.signPackage(pkg, fakePrivateJwk, { method: 'ed25519' });
      pkg.signature = sig;
      const ok = await AppPackage.verifyPackage(pkg, fakePublicJwk, 'ed25519');
      expect(ok).toBe(true);
    });

    it('supports custom signing via function', async () => {
      const pkg = await AppPackage.createPackage(validManifest, {});
      const customSig = 'custom-sig-123';
      const verifier = vi.fn().mockResolvedValue(true);
      const sig = await AppPackage.signPackage(pkg, () => Promise.resolve(customSig), { method: 'custom' });
      expect(sig).toBe(customSig);
      pkg.signature = sig;
      const ok = await AppPackage.verifyPackage(pkg, verifier, 'custom');
      expect(ok).toBe(true);
      expect(verifier).toHaveBeenCalledWith(customSig, expect.any(String));
    });

    it('returns false for null package', async () => {
      const result = await AppPackage.verifyPackage(null, fakePublicJwk, 'ed25519');
      expect(result).toBe(false);
    });

    it('rejects a package when the trust store has no matching entries', async () => {
      const AppPackageFresh = require('../../../js/platform/core/app-package.js');
      const pkg = await AppPackageFresh.createPackage(validManifest, {});
      pkg.signature = await AppPackageFresh.signPackage(pkg, fakePrivateJwk, { method: 'ed25519' });
      const result = await AppPackageFresh.verifyAgainstTrustStore(pkg, []);
      expect(result.trusted).toBe(false);
      expect(result.signer).toBe(null);
    });
  });

  describe('installPackage', () => {
    it('allows install when integrity fallback is enabled and signature is missing', async () => {
      const pkg = await AppPackage.createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'sha256' });
      const result = await AppPackage.installPackage(pkg, {
        skipVerify: false,
        trustStore: [],
        allowUnverified: true,
        allowIntegrityFallback: true,
      });
      expect(result.verified).toBe(true);
      expect(result.success).toBe(true);
    });

    it('rejects install when neither signature nor integrity is valid and fallback is disabled', async () => {
      const pkg = await AppPackage.createPackage(validManifest, { 'index.html': '<h1>Hello</h1>' }, { integrityMethod: 'none' });
      let threw = false;
      try {
        await AppPackage.installPackage(pkg, {
          skipVerify: false,
          trustStore: [],
          allowUnverified: false,
          allowIntegrityFallback: false,
        });
      } catch (e) {
        threw = true;
      }
      expect(threw).toBe(true);
    });
  });

describe('AppPackage.validateManifest — permissionReasons', () => {
  const baseManifest = {
    id: 'com.test.reasons',
    name: 'Reasons App',
    version: '1.0.0',
    entry: 'index.html',
  };
  const PERM_STUB = {
    PERMISSION_TYPES: { SYSTEM_ROOT: 'system:root', FS_ACCESS: 'fs:access', FS_READ_IMAGES: 'fs:read:images', NET_EXTERNAL: 'net:external' },
    LEGACY_PERMISSION_ALIASES: { 'vfs:read': 'fs:access' },
    MAX_REASON_LENGTH: 500,
  };

  afterEach(() => {
    delete globalThis.AppPermissionManager;
  });

  it('accepts a well-formed map without warnings', async () => {
    globalThis.AppPermissionManager = PERM_STUB;
    const { validateManifest } = await import('../../../js/platform/core/app-package.js');
    const result = validateManifest({
      ...baseManifest,
      permissions: ['fs:read:images', 'net:external'],
      permissionReasons: {
        'fs:read:images': 'Displays a gallery of shared images.',
        'net:external': 'Calls the app\u2019s own API.',
      },
    });
    expect(result.valid).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  it('rejects non-object values (strings, arrays, null)', async () => {
    globalThis.AppPermissionManager = PERM_STUB;
    const { validateManifest } = await import('../../../js/platform/core/app-package.js');
    for (const bad of ['nope', ['system:root'], null]) {
      const result = validateManifest({ ...baseManifest, permissionReasons: bad });
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('permissionReasons must be an object mapping permission strings to reason strings');
    }
  });

  it('rejects values that are not non-empty strings within the cap', async () => {
    globalThis.AppPermissionManager = PERM_STUB;
    const { validateManifest } = await import('../../../js/platform/core/app-package.js');
    const result = validateManifest({
      ...baseManifest,
      permissions: ['system:root'],
      permissionReasons: { 'system:root': '   ' },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('permissionReasons["system:root"] must be a non-empty string');

    const tooLong = validateManifest({
      ...baseManifest,
      permissions: ['system:root'],
      permissionReasons: { 'system:root': 'x'.repeat(501) },
    });
    expect(tooLong.valid).toBe(false);
    expect(tooLong.errors).toContain('permissionReasons["system:root"] exceeds 500 characters');
  });

  it('warns on unknown permission keys and on reasons for undeclared permissions', async () => {
    globalThis.AppPermissionManager = PERM_STUB;
    const { validateManifest } = await import('../../../js/platform/core/app-package.js');
    const result = validateManifest({
      ...baseManifest,
      permissions: ['net:external'],
      permissionReasons: {
        'net:external': 'Calls its API.',          // declared — fine
        'fs:read:images': 'Never requested.',      // known but undeclared → warning
        'not:a:permission': 'Typo.',               // unknown → warning
      },
    });
    expect(result.valid).toBe(true);
    expect(result.warnings).toEqual(expect.arrayContaining([
      'Unknown permission in permissionReasons: not:a:permission',
      'permissionReasons declares "fs:read:images", which is not in permissions or optionalPermissions',
    ]));
  });

  it('accepts a reason for a permission declared in optionalPermissions and translates legacy alias keys', async () => {
    globalThis.AppPermissionManager = PERM_STUB;
    const { validateManifest } = await import('../../../js/platform/core/app-package.js');
    const optional = validateManifest({
      ...baseManifest,
      optionalPermissions: ['fs:read:images'],
      permissionReasons: { 'fs:read:images': 'Gallery feature, optional.' },
    });
    expect(optional.valid).toBe(true);
    expect(optional.warnings).toEqual([]);

    const legacy = validateManifest({
      ...baseManifest,
      permissions: ['fs:access'],
      permissionReasons: { 'vfs:read': 'Opens files the user picks.' },
    });
    expect(legacy.valid).toBe(true);
    expect(legacy.warnings).toEqual([]);
  });

  it('honors AppPermissionManager.MAX_REASON_LENGTH as the cap when available', async () => {
    globalThis.AppPermissionManager = { ...PERM_STUB, MAX_REASON_LENGTH: 50 };
    const { validateManifest } = await import('../../../js/platform/core/app-package.js');
    const result = validateManifest({
      ...baseManifest,
      permissions: ['net:external'],
      permissionReasons: { 'net:external': 'x'.repeat(51) },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('permissionReasons["net:external"] exceeds 50 characters');
  });

  it('still validates shapes without an AppPermissionManager global (standalone tooling)', async () => {
    const { validateManifest } = await import('../../../js/platform/core/app-package.js');
    const result = validateManifest({
      ...baseManifest,
      permissionReasons: { 'whatever:key': '' },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('permissionReasons["whatever:key"] must be a non-empty string');
  });
});
