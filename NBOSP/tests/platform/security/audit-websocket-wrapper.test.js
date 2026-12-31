import { describe, it, expect, vi } from 'vitest';

// App-facing API audit — the patched global WebSocket must keep native event
// shapes: onmessage gets event.data = the frame, onclose gets code/reason/wasClean.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

// Pull the shim's NovaWebSocket constructor out of the real shim source.
function loadNovaWebSocket() {
  const shim = AppSandbox._internal.buildCapabilityShim(false);
  const start = shim.indexOf('function NovaWebSocket(url, protocols) {');
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  let end = -1;
  for (let i = shim.indexOf('{', start); i < shim.length; i++) {
    if (shim[i] === '{') depth++;
    else if (shim[i] === '}' && --depth === 0) { end = i + 1; break; }
  }
  const wsEventListeners = {};
  const sent = [];
  const ipc = vi.fn((type) => {
    if (type === 'nova:net:websocket') return Promise.resolve({ success: true, wsId: 'ws_native_1', readyState: 1 });
    return Promise.resolve({ success: true });
  });
  // ...plus the readyState constants assigned right after it in the shim.
  const constants = shim.indexOf('NovaWebSocket.CLOSED = 3;', end);
  expect(constants).toBeGreaterThan(end);
  const source = shim.slice(start, constants + 'NovaWebSocket.CLOSED = 3;'.length);
  const NovaWebSocket = new Function('ipc', 'wsEventListeners', `${source}; return NovaWebSocket;`)(ipc, wsEventListeners);
  return { NovaWebSocket, wsEventListeners, sent, ipc };
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('patched window.WebSocket', () => {
  it('delivers text frames as event.data strings, not the {wsId,data} push envelope', async () => {
    const { NovaWebSocket, wsEventListeners } = loadNovaWebSocket();
    const ws = new NovaWebSocket('wss://socket.example.com/feed');
    await flush();
    expect(ws.readyState).toBe(1);
    const seen = [];
    ws.onmessage = (event) => seen.push(event);

    wsEventListeners.ws_native_1.message[0]({ wsId: 'ws_native_1', data: '{"hello":"world"}' });

    expect(seen).toEqual([{ data: '{"hello":"world"}' }]);
    expect(() => JSON.parse(seen[0].data)).not.toThrow();
  });

  it('delivers binary frames as a Blob in event.data', async () => {
    const { NovaWebSocket, wsEventListeners } = loadNovaWebSocket();
    const ws = new NovaWebSocket('wss://socket.example.com/feed');
    await flush();
    let seen = null;
    ws.addEventListener('message', (event) => { seen = event.data; });

    const payload = new Blob([new Uint8Array([1, 2, 3])]);
    wsEventListeners.ws_native_1.message[0]({ wsId: 'ws_native_1', data: payload });

    expect(seen).toBeInstanceOf(Blob);
  });

  it('fires onclose with native code/reason/wasClean and reports CLOSED', async () => {
    const { NovaWebSocket, wsEventListeners } = loadNovaWebSocket();
    const ws = new NovaWebSocket('wss://socket.example.com/feed');
    await flush();
    let closeEvent = null;
    ws.onclose = (event) => { closeEvent = event; };

    wsEventListeners.ws_native_1.close[0]({ wsId: 'ws_native_1', code: 1000, reason: 'done', clean: true });

    expect(closeEvent).toEqual({ code: 1000, reason: 'done', wasClean: true });
    expect(ws.readyState).toBe(NovaWebSocket.CLOSED);
    expect(wsEventListeners.ws_native_1).toBeUndefined();
  });
});
