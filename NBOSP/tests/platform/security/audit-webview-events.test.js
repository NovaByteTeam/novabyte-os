import { describe, it, expect, vi, afterEach } from 'vitest';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

// App-facing API audit — listeners on <webview> must use the events NW.js and
// Chromium actually emit. Electron-only names (console-message, crashed,
// loaderror) never fire there: the documented guest console mirror received
// nothing, and NovaBrowserView's documented `crash` event could not occur.
// Shapes below follow Chromium's webview_tag.json.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const WebviewKit = globalThis.SandboxWebviewKit;
const ORIGIN = 'https://localhost:3003';

function makeWebview() {
  const listeners = new Map();
  const webview = {
    tagName: 'webview', listeners, dataset: {}, style: { cssText: '' }, attrs: {}, contentScripts: [],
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
    addContentScripts(scripts) { webview.contentScripts.push(...scripts); },
  };
  webview.emit = (name, event) => { for (const fn of [...(listeners.get(name) || [])]) fn(event); };
  return webview;
}

function stubDocument() {
  vi.stubGlobal('document', {
    createElement: tag => (tag === 'webview' ? makeWebview() : { style: { cssText: '' }, attrs: {}, children: [], appendChild: child => child, append() {}, setAttribute() {}, remove() {} }),
    body: { appendChild() {} },
  });
  vi.stubGlobal('window', { location: { origin: ORIGIN }, innerWidth: 1024, innerHeight: 768, __NOVA_TEST_MODE__: true });
  vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  AppSandbox._internal._resetState();
});

describe('guest console mirror', () => {
  it('maps Chromium consolemessage levels (-1 verbose .. 2 error) and line numbers', () => {
    const describe = WebviewKit.describeGuestConsole;
    expect(describe({ message: 'boot', level: 0, line: 12, sourceId: 'https://app/api/apps/serve/sandbox_x/app.js' }))
      .toEqual({ level: 'info', text: ' [app.js:12] boot' });
    expect(describe({ message: 'bad', level: 2, sourceId: 'https://app/x.js' })).toEqual({ level: 'error', text: ' [x.js] bad' });
    expect(describe({ message: 'warn', level: 1 }).level).toBe('warn');
    expect(describe({ message: 'noise', level: -1 }).level).toBe('debug');
    expect(describe({ message: '', level: 0 })).toBeNull();
    expect(describe(undefined)).toBeNull();
  });

  it('listens for consolemessage on every sandbox webview and mirrors the lines host-side', () => {
    stubDocument();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const info = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = { id: 'com.example.chatty', name: 'Chatty', entry: 'index.html', files: { 'index.html': '' } };
    const webview = AppSandbox.createSandbox(app, { innerHTML: '' }, { id: 'win-1' });
    try {
      expect(webview.listeners.has('console-message')).toBe(false);
      expect(webview.listeners.get('consolemessage').length).toBeGreaterThan(0);

      webview.emit('consolemessage', { message: 'token exchange failed', level: 2, line: 40, sourceId: 'https://localhost:3003/api/apps/serve/s/app.js' });
      webview.emit('consolemessage', { message: 'relay posted', level: 0, sourceId: 'https://localhost:3003/api/apps/serve/s/relay.js' });
      webview.emit('consolemessage', { message: 'verbose', level: -1 });

      expect(error).toHaveBeenCalledWith('[AppSandbox]', 'guest console app=com.example.chatty [app.js:40] token exchange failed');
      expect(info).toHaveBeenCalledWith('[AppSandbox]', 'guest console app=com.example.chatty [relay.js] relay posted');
      // Debug stays off the serial mirror by design.
      expect(warn).not.toHaveBeenCalled();
    } finally {
      AppSandbox._internal._activeSandboxes.get(webview.dataset.sandboxId)?.cleanup();
    }
  });
});

const doms = [];
function guestWithBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', {
    url: 'https://app.local/index.html',
    runScripts: 'outside-only',
  });
  doms.push(dom);
  const w = dom.window;
  w.ResizeObserver = class { observe() {} disconnect() {} };
  const raw = AppSandbox._internal.buildCapabilityShim(true);
  vm.runInContext(raw.replace(/^<script>/, '').replace(/<\/script>\s*$/, ''), dom.getInternalVMContext());
  // The host end of the shim's MessagePort: answer nested-webview requests
  // and push guest events the way the trusted host does.
  const requests = [];
  const port = { onmessage: null, start() {}, postMessage(message) { requests.push(message); } };
  w.dispatchEvent(new w.MessageEvent('message', {
    source: w, data: { __novaBridge: '__NOVA_BRIDGE__', kind: 'claim-port-ack' }, ports: [port],
  }));
  return {
    w, requests,
    answer: (predicate, result) => {
      const message = requests.find(item => item.kind === 'request' && predicate(item));
      port.onmessage({ data: { type: `${message.type}:response`, requestId: message.requestId, result } });
    },
    push: (proxyId, eventName, fields) => {
      port.onmessage({ data: { type: 'nova:nested-webview:event:response', result: { proxyId, eventName, ...fields } } });
    },
  };
}

afterEach(() => {
  while (doms.length) doms.pop().window.close();
});

describe('NovaBrowserView crash', () => {
  it('emits crash from Chromium\'s exit event with reason crash or abnormal, and not for a normal exit', async () => {
    const guest = guestWithBrowser();
    const container = guest.w.document.getElementById('host');
    const creating = guest.w.nova.browser.createView({ container, pollingInterval: 0 });
    await vi.waitFor(() => expect(guest.requests.some(item => item.type === 'nova:nested-webview' && item.payload?.action === 'create')).toBe(true));
    guest.answer(item => item.payload?.action === 'create', { success: true });
    const view = await creating;
    const proxyId = container.firstElementChild.__nestedId;

    const seen = [];
    view.on('crash', event => seen.push(event.detail));
    view.on('close', event => seen.push(['close', event.detail]));

    guest.push(proxyId, 'exit', { processID: 42, reason: 'normal' });
    guest.push(proxyId, 'exit', { processID: 43, reason: 'kill' });
    await Promise.resolve();
    expect(seen).toEqual([]);

    guest.push(proxyId, 'exit', { processID: 44, reason: 'crash' });
    guest.push(proxyId, 'exit', { processID: 45, reason: 'abnormal' });
    await Promise.resolve();
    expect(seen).toEqual([
      { url: '', isTopLevel: true, reason: 'crash', errorCode: null, errorDescription: '' },
      { url: '', isTopLevel: true, reason: 'abnormal', errorCode: null, errorDescription: '' },
    ]);

    view.destroy();
    guest.push(proxyId, 'exit', { processID: 46, reason: 'crash' });
    expect(seen).toHaveLength(2);
  });

  it('still reports load failures through navigation-error and relays download requests', async () => {
    const guest = guestWithBrowser();
    const container = guest.w.document.getElementById('host');
    const creating = guest.w.nova.browser.createView({ container, pollingInterval: 0 });
    await vi.waitFor(() => expect(guest.requests.some(item => item.payload?.action === 'create')).toBe(true));
    guest.answer(item => item.payload?.action === 'create', { success: true });
    const view = await creating;
    const proxyId = container.firstElementChild.__nestedId;

    const events = [];
    view.on('navigation-error', event => events.push(['navigation-error', event.detail]));
    view.on('download-request', event => events.push(['download-request', event.detail]));
    guest.push(proxyId, 'loadabort', { url: 'https://example.test/', isTopLevel: true, reason: 'ERR_CONNECTION_REFUSED' });
    guest.push(proxyId, 'permissionrequest', { permission: 'download', request: { url: 'https://example.test/file.zip' } });

    expect(events).toEqual([
      ['navigation-error', { url: 'https://example.test/', isTopLevel: true, reason: 'ERR_CONNECTION_REFUSED', errorCode: null, errorDescription: '' }],
      ['download-request', { url: 'https://example.test/file.zip' }],
    ]);
    view.destroy();
  });
});
