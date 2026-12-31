// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

// The webview runtime gives an app page an opaque origin (a CSP `sandbox`
// directive on the serve route). Two parts of the guest-side plumbing read the
// page's origin and must keep working when it serialises as "null": the
// isolated IPC transport's port handshake, and the shim's decision whether a
// fetch() is for one of the app's own bundled files.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const BRIDGE_MARKER = '__NOVA_BRIDGE__';
const SANDBOX = 'sandbox_test.app_0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

// The page is one document of an app bundle, as the serve route delivers it.
history.replaceState({}, '', `/api/apps/serve/${SANDBOX}/pages/index.html`);

const nativeFetch = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })));
window.fetch = nativeFetch;

let sent = [];
let shimSource = '';
beforeAll(() => {
  shimSource = AppSandbox._internal.buildCapabilityShim(true);
  const script = shimSource.slice(shimSource.indexOf('<script>') + 8, shimSource.lastIndexOf('</script>'));
  new Function(script)();
  // The isolated transport's half of the handshake: hand the shim its port.
  const port = { postMessage: (message) => sent.push(message), start: () => {}, onmessage: null };
  window.dispatchEvent(new window.MessageEvent('message', {
    data: { __novaBridge: BRIDGE_MARKER, kind: 'claim-port-ack' }, source: window, ports: [port],
  }));
});

const netRequests = () => sent.filter(message => message.kind === 'request' && message.type === 'nova:net:fetch');

beforeEach(() => {
  sent = [];
  nativeFetch.mockClear();
});

describe('guest shim — fetch of the app\'s own files', () => {
  it('goes to the native fetch for a bundled file, relative or absolute', async () => {
    await window.fetch('data.json');
    await window.fetch(`/api/apps/serve/${SANDBOX}/assets/config.json`);
    expect(nativeFetch).toHaveBeenCalledTimes(2);
    expect(netRequests()).toHaveLength(0);
  });

  it('still goes through the network bridge for everything else on the OS origin', () => {
    void window.fetch('/api/health');
    void window.fetch(`/api/apps/serve/${SANDBOX}_other/x.json`);
    expect(nativeFetch).not.toHaveBeenCalled();
    expect(netRequests().map(request => request.payload.url)).toEqual(['/api/health', `/api/apps/serve/${SANDBOX}_other/x.json`]);
  });

  it('decides against the page URL\'s origin, not window.location.origin, which is "null" for an opaque origin', () => {
    expect(shimSource).toContain('resolvedForSelfCheck.origin === ownDocumentOrigin');
    expect(shimSource).not.toContain('resolvedForSelfCheck.origin === window.location.origin');
    expect(shimSource).toContain('new URL(window.location.href).origin');
  });
});

describe('isolated IPC transport — port handshake', () => {
  const install = () => {
    const source = globalThis.SandboxWebviewKit.buildIsolatedTransportScript();
    new Function(source)();
    const postMessage = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    return postMessage;
  };
  const claim = (origin) => window.dispatchEvent(new window.MessageEvent('message', {
    data: { __novaBridge: BRIDGE_MARKER, kind: 'claim-port' }, source: window, origin,
  }));

  it('answers a claim from an opaque origin with targetOrigin "*", transferring the port', () => {
    const postMessage = install();
    claim('null');
    expect(postMessage).toHaveBeenCalledTimes(1);
    const [data, targetOrigin, transfer] = postMessage.mock.calls[0];
    expect(data).toEqual({ __novaBridge: BRIDGE_MARKER, kind: 'claim-port-ack' });
    expect(targetOrigin).toBe('*');
    expect(transfer).toHaveLength(1);
  });

  it('keeps the page origin as the target when the page has a real origin', () => {
    const postMessage = install();
    claim('https://localhost:3003');
    expect(postMessage.mock.calls[0][1]).toBe('https://localhost:3003');
  });

  it('ignores claims that are not the shim\'s one-time handshake message', () => {
    const postMessage = install();
    window.dispatchEvent(new window.MessageEvent('message', { data: { __novaBridge: BRIDGE_MARKER, kind: 'other' }, source: window, origin: 'null' }));
    window.dispatchEvent(new window.MessageEvent('message', { data: { __novaBridge: BRIDGE_MARKER, kind: 'claim-port' }, source: null, origin: 'null' }));
    expect(postMessage).not.toHaveBeenCalled();
  });
});
