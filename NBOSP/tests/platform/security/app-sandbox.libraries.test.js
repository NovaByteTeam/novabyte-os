// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest';
import { createHash, createPrivateKey, sign, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { URL as NodeURL } from 'node:url';
import AppSandbox from '../../../js/platform/security/app-sandbox.js';
import PackageSigning from '../../../js/platform/core/package-signing.js';

const systemKey = JSON.parse(readFileSync(new NodeURL('../../../keys/test-system-key.json', import.meta.url), 'utf8'));
const systemPrivateKey = createPrivateKey({ key: systemKey, format: 'jwk' });
const trustStore = [{
  name: 'NovaByte System',
  method: 'ed25519',
  publicKey: { kty: systemKey.kty, crv: systemKey.crv, x: systemKey.x },
}];

function signedSystemLibrary(id = 'os.fixture') {
  const manifest = {
    id,
    name: 'Sandbox Fixture Library',
    version: '1.0.0',
    kind: 'library',
    api: 1,
    entry: 'index.js',
    styles: ['fixture.css'],
    exports: ['value', 'NovaUI'],
    uses: [],
  };
  const pkg = {
    novabyte_app: true,
    manifest,
    files: {
      'index.js': Buffer.from(
        "export const value = 'loaded';\n" +
        "export const NovaUI = Object.freeze({ applyNativeControls(root) { root.setAttribute('data-nova-ui-controls', ''); return () => root.removeAttribute('data-nova-ui-controls'); } });"
      ).toString('base64'),
      'fixture.css': Buffer.from('.fixture { color: red; }').toString('base64'),
    },
    compiled_at: 1700000000000,
    signing: { method: 'ed25519', signer: 'NovaByte System' },
  };
  pkg.signature = sign(null, Buffer.from(PackageSigning.createPayload(pkg)), systemPrivateKey).toString('hex');
  pkg.signing.signature = pkg.signature;
  return pkg;
}

function signedSystemApp(libraryId) {
  const manifest = {
    id: 'com.nbosp.library-fixture',
    name: 'Library Fixture',
    version: '1.0.0',
    entry: 'index.html',
    system: true,
    uses: [{ id: libraryId, api: 1 }],
  };
  const pkg = {
    novabyte_app: true,
    manifest,
    files: { 'index.html': Buffer.from('<!doctype html><title>fixture</title>').toString('base64') },
    compiled_at: 1700000000000,
    signing: { method: 'ed25519', signer: 'NovaByte System' },
  };
  pkg.signature = sign(null, Buffer.from(PackageSigning.createPayload(pkg)), systemPrivateKey).toString('hex');
  pkg.signing.signature = pkg.signature;
  return {
    ...pkg,
    ...manifest,
    verified: true,
    signer: 'NovaByte System',
    system: true,
    manifest,
    files: pkg.files,
  };
}

function signedUnrestrictedApp(libraryId) {
  const manifest = {
    id: 'com.nbosp.hostfixture',
    name: 'Host Library Fixture',
    version: '1.0.0',
    entry: 'index.html',
    unrestrictedEntry: 'host.js',
    system: true,
    uses: [{ id: libraryId, api: 1 }],
  };
  const source = `window.__hostEntryNovaLibraries = typeof window.NovaLibraries?.import === 'function';
window.AppRegistry.registerApp({
  id: 'com.nbosp.hostfixture',
  async init(_container, _state, options) {
    window.__hostInitNovaLibraries = typeof window.NovaLibraries?.import === 'function'
      && window.NovaLibraries === options.novaLibraries;
    window.__hostNativeControls = _container.hasAttribute('data-nova-ui-controls');
    const library = await options.novaLibraries.import('${libraryId}');
    window.__hostLibraryValue = library.value;
  }
});`;
  const pkg = {
    novabyte_app: true,
    manifest,
    files: { 'host.js': Buffer.from(source).toString('base64') },
    compiled_at: 1700000000000,
    signing: { method: 'ed25519', signer: 'NovaByte System' },
  };
  pkg.signature = sign(null, Buffer.from(PackageSigning.createPayload(pkg)), systemPrivateKey).toString('hex');
  pkg.signing.signature = pkg.signature;
  return {
    ...pkg,
    ...manifest,
    verified: true,
    signer: 'NovaByte System',
    system: true,
    manifest,
    files: pkg.files,
  };
}

describe('AppSandbox shared libraries', () => {
  it('denies guest browser geolocation so apps use the native OS API', () => {
    const showModal = vi.fn();
    const originalShowModal = window.showModal;
    window.showModal = showModal;
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
    const listeners = new Map();
    const webview = {
      addEventListener: vi.fn((name, handler) => listeners.set(name, handler)),
      removeEventListener: vi.fn((name, handler) => listeners.delete(name, handler)),
    };
    const teardown = window.SandboxWebviewKit.setupPermissionRequestGate(
      webview,
      { id: 'com.example.location' }
    );
    const request = { allow: vi.fn(), deny: vi.fn() };

    try {
      listeners.get('permissionrequest')({ permission: 'geolocation', request });
      expect(request.allow).not.toHaveBeenCalled();
      expect(request.deny).toHaveBeenCalledOnce();
      expect(showModal).not.toHaveBeenCalled();
    } finally {
      teardown();
      window.showModal = originalShowModal;
      vi.unstubAllGlobals();
    }
  });

  it('requires both device grants for NW.js generic media requests', () => {
    const granted = new Set();
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => granted.has(permission) });
    const listeners = new Map();
    const webview = {
      addEventListener: vi.fn((name, handler) => listeners.set(name, handler)),
      removeEventListener: vi.fn((name, handler) => listeners.delete(name)),
    };
    const teardown = window.SandboxWebviewKit.setupPermissionRequestGate(
      webview,
      { id: 'com.example.media' }
    );
    const request = () => ({ allow: vi.fn(), deny: vi.fn() });

    try {
      for (const permissions of [[], ['device:camera'], ['device:microphone']]) {
        granted.clear();
        permissions.forEach(permission => granted.add(permission));
        const mediaRequest = request();
        listeners.get('permissionrequest')({ permission: 'media', request: mediaRequest });
        expect(mediaRequest.allow).not.toHaveBeenCalled();
        expect(mediaRequest.deny).toHaveBeenCalledOnce();
      }

      granted.add('device:camera');
      granted.add('device:microphone');
      const mediaRequest = request();
      listeners.get('permissionrequest')({ permission: 'media', request: mediaRequest });
      expect(mediaRequest.allow).toHaveBeenCalledOnce();
      expect(mediaRequest.deny).not.toHaveBeenCalled();
    } finally {
      teardown();
      vi.unstubAllGlobals();
    }
  });

  it('prompts nested webviews through the host only after both media grants', async () => {
    const granted = new Set();
    const showModal = vi.fn(async () => true);
    const originalShowModal = window.showModal;
    window.showModal = showModal;
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => granted.has(permission) });
    const listeners = new Map();
    const webview = {
      addEventListener: vi.fn((name, handler) => listeners.set(name, handler)),
      removeEventListener: vi.fn((name, handler) => listeners.delete(name)),
      getURL: () => 'https://nested.example.test/',
    };
    const teardown = window.SandboxWebviewKit.setupPermissionRequestGate(
      webview,
      { id: 'com.example.nested-media' },
      { promptForSite: true }
    );

    try {
      const deniedRequest = { url: 'about:blank', allow: vi.fn(), deny: vi.fn() };
      listeners.get('permissionrequest')({
        permission: 'media',
        request: deniedRequest,
        url: 'about:blank',
      });
      expect(deniedRequest.deny).toHaveBeenCalledOnce();
      expect(showModal).not.toHaveBeenCalled();

      granted.add('device:camera');
      granted.add('device:microphone');
      const allowedRequest = { url: 'about:blank', allow: vi.fn(), deny: vi.fn() };
      listeners.get('permissionrequest')({
        permission: 'media',
        request: allowedRequest,
        url: 'about:blank',
      });
      await vi.waitFor(() => expect(allowedRequest.allow).toHaveBeenCalledOnce());

      expect(showModal).toHaveBeenCalledOnce();
      expect(showModal.mock.calls[0][1]).toContain('https://nested.example.test');
      expect(allowedRequest.deny).not.toHaveBeenCalled();
    } finally {
      teardown();
      window.showModal = originalShowModal;
      vi.unstubAllGlobals();
    }
  });

  it('prompts webapp guests for geolocation only on HTTPS and after the app grant', async () => {
    const showModal = vi.fn(async () => true);
    const originalShowModal = window.showModal;
    window.showModal = showModal;
    vi.stubGlobal('AppPermissionManager', {
      isGranted: permission => permission === 'device:geolocation',
    });
    const listeners = new Map();
    const webview = {
      addEventListener: vi.fn((name, handler) => listeners.set(name, handler)),
      removeEventListener: vi.fn((name, handler) => listeners.delete(name)),
    };
    const teardown = window.SandboxWebviewKit.setupPermissionRequestGate(
      webview,
      { id: 'webapp.example-location', type: 'webapp' }
    );

    try {
      const insecureRequest = { allow: vi.fn(), deny: vi.fn() };
      listeners.get('permissionrequest')({
        permission: 'geolocation',
        request: { ...insecureRequest, url: 'http://location.example.test/' },
        url: 'http://location.example.test/',
      });
      expect(insecureRequest.allow).not.toHaveBeenCalled();
      expect(showModal).not.toHaveBeenCalled();

      const request = { url: 'https://location.example.test/', allow: vi.fn(), deny: vi.fn() };
      listeners.get('permissionrequest')({
        permission: 'geolocation',
        request,
        url: 'https://location.example.test/',
      });
      await vi.waitFor(() => expect(request.allow).toHaveBeenCalledOnce());
      expect(showModal).toHaveBeenCalledOnce();
      expect(showModal.mock.calls[0][1]).toContain('https://location.example.test');
    } finally {
      teardown();
      window.showModal = originalShowModal;
      vi.unstubAllGlobals();
    }
  });

  it('normalizes native geolocation results and applies the requested accuracy and timeout', async () => {
    const execFile = vi.fn((_command, _args, _options, callback) => {
      callback(null, JSON.stringify({
        latitude: 52.52,
        longitude: 13.405,
        altitude: null,
        accuracy: 18,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
        timestamp: 1730000000000,
      }), '');
    });
    const position = await window.SandboxIpcKit.getNativeGeolocation(
      { enableHighAccuracy: true, timeout: 5000 },
      execFile
    );

    expect(execFile).toHaveBeenCalledWith(
      '/usr/bin/nbosp-geolocation',
      ['--high-accuracy'],
      expect.objectContaining({ encoding: 'utf8', maxBuffer: 4096, timeout: 1666 }),
      expect.any(Function)
    );
    expect(position).toEqual({
      coords: {
        latitude: 52.52,
        longitude: 13.405,
        altitude: null,
        accuracy: 18,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      },
      timestamp: 1730000000000,
    });
  });

  it('falls back to a city-level fix when a high-accuracy native request times out', async () => {
    const execFile = vi.fn((_command, args, _options, callback) => {
      if (args.includes('--high-accuracy')) {
        callback({ code: 'ETIMEDOUT', killed: true, message: 'timed out' }, '', '');
        return;
      }
      callback(null, JSON.stringify({
        latitude: 47.6,
        longitude: -122.3,
        accuracy: 25000,
        timestamp: 1730000000000,
      }), '');
    });

    const position = await window.SandboxIpcKit.getNativeGeolocation(
      { enableHighAccuracy: true, timeout: 5000 },
      execFile
    );

    expect(execFile).toHaveBeenCalledTimes(2);
    expect(execFile.mock.calls.map(([, args, options]) => [args, options.timeout])).toEqual([
      [['--high-accuracy'], 1666],
      [[], 3334],
    ]);
    expect(position.coords.accuracy).toBe(25000);
  });

  it('returns permission denied before requesting a location', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });

    try {
      const responses = [];
      await AppSandbox._internal.handleAPICall(
        'nova:device:geolocation',
        { options: {} },
        'location-request',
        { id: 'com.example.location' },
        { __directResponder: response => responses.push(response) },
        {}
      );

      expect(responses[0].error).toMatchObject({ code: 'PERMISSION_DENIED' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports timeout and malformed native location responses explicitly', async () => {
    for (const [result, expectedCode] of [
      [{ code: 'ETIMEDOUT', killed: true, message: 'timed out' }, 'TIMEOUT'],
      [null, 'GEOLOCATION_ERROR'],
    ]) {
      const execFile = vi.fn((_command, _args, _options, callback) => {
        if (result) callback(result, '', 'request timed out');
        else callback(null, 'not json', '');
      });
      const request = window.SandboxIpcKit.getNativeGeolocation({}, execFile);
      if (expectedCode === 'TIMEOUT') {
        await expect(request).rejects.toMatchObject({
          code: expectedCode,
          message: 'No native location fix was available within 30000 ms',
        });
      } else {
        await expect(request).rejects.toMatchObject({ code: expectedCode });
      }
    }
  });

  it('executes an OS-signed system library export from the injected sandbox loader', async () => {
    const previousCrypto = globalThis.crypto;
    globalThis.crypto = webcrypto;
    const libraryPackage = signedSystemLibrary();
    const raw = JSON.stringify(libraryPackage);
    const hash = createHash('sha256').update(raw).digest('hex');
    const app = signedSystemApp(libraryPackage.manifest.id);
    const store = { getLibraries: vi.fn(async () => [{ hash, package: libraryPackage, raw, dependencies: [] }]) };
    vi.stubGlobal('AppPackage', require('../../../js/platform/core/app-package.js'));
    vi.stubGlobal('TrustStore', {
      list: () => trustStore,
      isRevoked: () => false,
    });
    window.NovaAppPackageStore = store;

    try {
      const bootstrap = await AppSandbox._internal.buildLibraryBootstrap(app);
      const script = bootstrap.replace(/^<script>\s*/, '').replace(/\s*<\/script>$/, '');
      const mockWindow = {};
      const styles = [];
      const mockDocument = {
        head: { appendChild: style => styles.push(style.textContent) },
        createElement: () => ({ textContent: '' }),
      };
      class TestBlob {
        constructor(parts) { this.source = parts.join(''); }
      }
      const mockUrl = {
        createObjectURL: blob => `data:text/javascript;base64,${Buffer.from(blob.source).toString('base64')}`,
        revokeObjectURL: vi.fn(),
      };
      vi.stubGlobal('__testImport', url => import(url));
      const callFromApp = new Function(
        'window',
        'document',
        'URL',
        'Blob',
        `${script.replace('await import(url)', 'await globalThis.__testImport(url)')}; return window.NovaLibraries.import('os.fixture');`,
      );
      const module = await callFromApp(mockWindow, mockDocument, mockUrl, TestBlob);

      expect(module.value).toBe('loaded');
      expect(styles.join('\n')).toContain('.fixture');
      expect(store.getLibraries).toHaveBeenCalledWith(app);
    } finally {
      globalThis.crypto = previousCrypto;
      vi.unstubAllGlobals();
      delete window.NovaAppPackageStore;
    }
  });

  it('passes verified library imports to unrestricted app init without exposing a persistent global', async () => {
    const previousCrypto = globalThis.crypto;
    globalThis.crypto = webcrypto;
    const libraryPackage = signedSystemLibrary();
    const raw = JSON.stringify(libraryPackage);
    const app = signedUnrestrictedApp(libraryPackage.manifest.id);
    const registry = new Map();
    const appRegistry = {
      getApp: id => registry.get(id) || null,
      registerApp: config => {
        registry.set(config.id, config);
        return config;
      },
    };
    const originalAppend = document.body.appendChild.bind(document.body);
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation(node => {
      if (node.dataset?.novaUnrestrictedApp) {
        new Function('window', node.textContent)(window);
        return node;
      }
      return originalAppend(node);
    });
    vi.stubGlobal('AppPackage', require('../../../js/platform/core/app-package.js'));
    vi.stubGlobal('AppRegistry', appRegistry);
    vi.stubGlobal('TrustStore', {
      list: () => trustStore,
      isRevoked: () => false,
    });
    window.AppRegistry = appRegistry;

    try {
      const result = await AppSandbox._internal.launchUnrestrictedHostApp(
        app,
        document.createElement('div'),
        { id: 'host-library-window', cleanups: [] },
        {},
        false,
        {
          trustStore,
          revocationCheck: () => false,
          systemLibraryCatalog: [{
            id: libraryPackage.manifest.id,
            api: libraryPackage.manifest.api,
            file: `js/libraries/${libraryPackage.manifest.id}.novalib`,
            package: libraryPackage,
            raw,
          }],
          moduleImporter: async source => {
            const exports = {};
            new Function('exports', source.replace(
              /^export const ([A-Za-z_$][\w$]*)\s*=/gm,
              'exports.$1 =',
            ))(exports);
            return exports;
          },
        },
      );

      expect(window.__hostLibraryValue).toBe('loaded');
      // The same frozen surface the guest bootstrap defines, visible to the
      // entry script and init, and gone again once the launch is over.
      expect(window.__hostEntryNovaLibraries).toBe(true);
      expect(window.__hostInitNovaLibraries).toBe(true);
      expect(window.__novaUnrestrictedLibraries).toBeUndefined();
      expect(window.NovaLibraries).toBeUndefined();
      expect(registry.has('com.nbosp.hostfixture')).toBe(true);
      result.cleanup();
    } finally {
      appendSpy.mockRestore();
      globalThis.crypto = previousCrypto;
      vi.unstubAllGlobals();
      delete window.AppRegistry;
      delete window.__hostLibraryValue;
      delete window.__hostEntryNovaLibraries;
      delete window.__hostInitNovaLibraries;
    }
  });

  it('applies declared NovaUI native-control styling and restores the app root on cleanup', async () => {
    const previousCrypto = globalThis.crypto;
    globalThis.crypto = webcrypto;
    const libraryPackage = signedSystemLibrary('os.nova-ui');
    const raw = JSON.stringify(libraryPackage);
    const app = signedUnrestrictedApp('os.nova-ui');
    const registry = new Map();
    const appRegistry = {
      getApp: id => registry.get(id) || null,
      registerApp: config => {
        registry.set(config.id, config);
        return config;
      },
    };
    const originalAppend = document.body.appendChild.bind(document.body);
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation(node => {
      if (node.dataset?.novaUnrestrictedApp) {
        new Function('window', node.textContent)(window);
        return node;
      }
      return originalAppend(node);
    });
    vi.stubGlobal('AppPackage', require('../../../js/platform/core/app-package.js'));
    vi.stubGlobal('AppRegistry', appRegistry);
    vi.stubGlobal('TrustStore', { list: () => trustStore, isRevoked: () => false });
    window.AppRegistry = appRegistry;
    const container = document.createElement('div');

    try {
      const result = await AppSandbox._internal.launchUnrestrictedHostApp(
        app,
        container,
        { id: 'host-native-controls-window', cleanups: [] },
        {},
        false,
        {
          trustStore,
          revocationCheck: () => false,
          systemLibraryCatalog: [{
            id: libraryPackage.manifest.id,
            api: libraryPackage.manifest.api,
            file: `js/libraries/${libraryPackage.manifest.id}.novalib`,
            package: libraryPackage,
            raw,
          }],
          moduleImporter: async source => {
            const exports = {};
            new Function('exports', source.replace(
              /^export const ([A-Za-z_$][\w$]*)\s*=/gm,
              'exports.$1 =',
            ))(exports);
            return exports;
          },
        },
      );

      expect(window.__hostNativeControls).toBe(true);
      expect(container.hasAttribute('data-nova-ui-controls')).toBe(true);
      result.cleanup();
      expect(container.hasAttribute('data-nova-ui-controls')).toBe(false);
    } finally {
      appendSpy.mockRestore();
      globalThis.crypto = previousCrypto;
      vi.unstubAllGlobals();
      delete window.AppRegistry;
      delete window.__hostNativeControls;
      delete window.__hostLibraryValue;
      delete window.__hostEntryNovaLibraries;
      delete window.__hostInitNovaLibraries;
    }
  });
});
