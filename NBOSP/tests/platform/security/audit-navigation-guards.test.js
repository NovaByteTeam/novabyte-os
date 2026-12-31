import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — navigation guards must run on the runtime's hooks.
// NW.js gives a <webview> no `will-navigate` event (that is Electron's), so a
// listener for it never fires and the VPN-boundary navigation guard blocked
// nothing. The guard now runs on the guest's main-frame requests through
// webview.request.onBeforeRequest (blocking; verified on NW.js 0.123.0).

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const ORIGIN = 'https://localhost:3003';

function makeWebview() {
  const listeners = new Map();
  const requestHooks = [];
  const webview = {
    tagName: 'webview', listeners, dataset: {}, style: { cssText: '' }, attrs: {},
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
    },
    removeEventListener(name, fn) {
      const queue = listeners.get(name) || [];
      const index = queue.indexOf(fn);
      if (index !== -1) queue.splice(index, 1);
    },
    setAttribute(name, value) { webview.attrs[name] = value; },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(webview.attrs, name) ? webview.attrs[name] : null; },
    removeAttribute(name) { delete webview.attrs[name]; },
    // webview.request: the per-guest request hook NW.js provides.
    request: { onBeforeRequest: { addListener: vi.fn((hook, filter, extras) => requestHooks.push({ hook, filter, extras })), removeListener: vi.fn() } },
  };
  webview.requestHooks = requestHooks;
  webview.emit = (name, event) => { for (const fn of [...(listeners.get(name) || [])]) fn(event); };
  return webview;
}

let webview;
function stubDocument() {
  vi.stubGlobal('document', {
    createElement: tag => {
      if (tag !== 'webview') return { style: { cssText: '' }, attrs: {}, children: [], appendChild: child => child, append() {}, setAttribute() {}, remove() {} };
      webview = makeWebview();
      return webview;
    },
    body: { appendChild() {} },
  });
  vi.stubGlobal('window', { location: { origin: ORIGIN }, innerWidth: 1024, innerHeight: 768, __NOVA_TEST_MODE__: true });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  AppSandbox._internal._resetState();
});

const vpnApp = { id: 'com.example.vpn', name: 'VPN', entry: 'index.html', files: { 'index.html': '' }, permissions: ['vpn:provider'] };

describe('VPN boundary navigation guard', () => {
  it('cancels main-frame requests off the app origin while the boundary is required', () => {
    stubDocument();
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'vpn:provider' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    webview = undefined;
    AppSandbox.createSandbox(vpnApp, { innerHTML: '' }, { id: 'win-1' });
    try {
      // One blocking hook over every URL, registered before the first navigation.
      expect(webview.listeners.has('will-navigate')).toBe(false);
      expect(webview.requestHooks).toHaveLength(1);
      const { hook, filter, extras } = webview.requestHooks[0];
      expect(filter).toEqual({ urls: ['<all_urls>'] });
      expect(extras).toEqual(['blocking']);

      // The app's own page and subresources pass.
      expect(hook({ type: 'main_frame', url: `${ORIGIN}/api/apps/serve/sandbox_com.example.vpn/index.html` })).toEqual({});
      expect(hook({ type: 'image', url: 'https://img.example.net/logo.png' })).toEqual({});
      expect(hook({ type: 'sub_frame', url: 'https://evil.example.net/' })).toEqual({});
      expect(hook({ type: 'xmlhttprequest', url: 'https://api.example.net/' })).toEqual({});

      // A top-level navigation anywhere else is cancelled, and logged as before.
      expect(hook({ type: 'main_frame', url: 'https://evil.example.net/collect' })).toEqual({ cancel: true });
      expect(warn).toHaveBeenCalledWith('[AppSandbox]', 'Blocked unmanaged navigation from VPN provider app com.example.vpn: https://evil.example.net/collect');
      expect(hook({ type: 'main_frame', url: 'http://localhost:3003/other' })).toEqual({ cancel: true });
      expect(hook({ type: 'main_frame', url: 'not a url' })).toEqual({ cancel: true });
    } finally {
      AppSandbox._internal._activeSandboxes.get(webview.dataset.sandboxId)?.cleanup();
    }
  });

  it('leaves navigation alone for apps that do not need the boundary', () => {
    stubDocument();
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    webview = undefined;
    AppSandbox.createSandbox({ ...vpnApp, id: 'com.example.plain', permissions: [] }, { innerHTML: '' }, { id: 'win-2' });
    try {
      const { hook } = webview.requestHooks[0];
      expect(hook({ type: 'main_frame', url: 'https://anything.example.net/' })).toEqual({});
    } finally {
      AppSandbox._internal._activeSandboxes.get(webview.dataset.sandboxId)?.cleanup();
    }
  });

  it('works on webviews without webview.request (the hook stays optional)', () => {
    vi.stubGlobal('document', {
      createElement: tag => {
        if (tag !== 'webview') return { style: { cssText: '' }, attrs: {}, children: [], appendChild: child => child, append() {}, setAttribute() {}, remove() {} };
        webview = makeWebview();
        delete webview.request;
        return webview;
      },
      body: { appendChild() {} },
    });
    vi.stubGlobal('window', { location: { origin: ORIGIN }, innerWidth: 1024, innerHeight: 768, __NOVA_TEST_MODE__: true });
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
    expect(() => AppSandbox.createSandbox(vpnApp, { innerHTML: '' }, { id: 'win-3' })).not.toThrow();
    AppSandbox._internal._activeSandboxes.get(webview.dataset.sandboxId)?.cleanup();
  });
});
