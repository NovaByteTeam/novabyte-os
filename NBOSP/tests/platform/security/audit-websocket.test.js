import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — binary WebSocket frames must reach the app.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const app = { id: 'com.example.sockets', name: 'Sockets' };
const Webview = globalThis.SandboxWebviewKit;

function openSocket() {
  const pushed = [];
  const emit = vi.fn();
  const socket = { readyState: 1, send: vi.fn(), close: vi.fn() };
  const WebSocketMock = vi.fn(function () { return socket; });
  vi.stubGlobal('WebSocket', WebSocketMock);
  vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'net:websocket' });
  vi.stubGlobal('OS', { events: { on: vi.fn(), off: vi.fn(), emit } });
  return { pushed, emit, socket };
}

async function open(pushed) {
  await AppSandbox._internal.handleAPICall(
    'nova:net:websocket', { url: 'wss://socket.example.com/feed' }, 'ws:1', app,
    { __directResponder: message => pushed.push(message) }, { wsConnections: new Map() },
  );
}

const bytesToBase64 = (bytes) => Buffer.from(bytes).toString('base64');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('nova:net:ws:message — binary frames', () => {
  it('carries an ArrayBuffer frame as base64 and leaves text frames as strings', async () => {
    const { pushed, emit, socket } = openSocket();
    await open(pushed);
    expect(socket.binaryType).toBe('arraybuffer');

    const bytes = new Uint8Array([0, 1, 2, 3, 250, 251, 252, 253, 254, 255]);
    socket.onmessage({ data: bytes.buffer.slice(0) });
    socket.onmessage({ data: 'plain text' });

    const messages = pushed.filter(message => message.type === 'nova:net:ws:message:response');
    expect(messages[0].result).toEqual({ wsId: expect.any(String), data: bytesToBase64(bytes), encoding: 'base64' });
    expect(messages[1].result).toEqual({ wsId: expect.any(String), data: 'plain text' });
    expect(emit.mock.calls.map(call => [call[0], call[1]])).toEqual([
      ['nova:net:ws:message', { appId: app.id, wsId: messages[0].result.wsId, data: bytesToBase64(bytes), encoding: 'base64' }],
      ['nova:net:ws:message', { appId: app.id, wsId: messages[0].result.wsId, data: 'plain text' }],
    ]);
  });

  it('carries a Blob frame (provider sockets) as base64 once its bytes are readable', async () => {
    const { pushed, emit, socket } = openSocket();
    await open(pushed);
    socket.onmessage({ data: new Blob([new Uint8Array([200, 201])]) });
    await vi.waitFor(() => expect(pushed.filter(message => message.type === 'nova:net:ws:message:response')).toHaveLength(1));
    expect(pushed.find(message => message.type === 'nova:net:ws:message:response').result)
      .toEqual({ wsId: expect.any(String), data: bytesToBase64([200, 201]), encoding: 'base64' });
    expect(emit.mock.calls[0][1]).toMatchObject({ appId: app.id, data: bytesToBase64([200, 201]), encoding: 'base64' });
  });

  it('still closes the socket when a binary frame exceeds the frame limit', async () => {
    const { pushed, socket } = openSocket();
    await open(pushed);
    socket.onmessage({ data: new ArrayBuffer(1024 * 1024 + 1) });
    expect(socket.close).toHaveBeenCalledWith(1009, 'Frame exceeds OS limit');
    expect(pushed.find(message => message.type === 'nova:net:ws:error:response').result.error)
      .toMatch(/exceeds 1048576 bytes/);
  });
});

describe('guest shim — base64 frames become the documented Blob', () => {
  it('decodeWsFrame rebuilds a Blob and keeps every other field; text and other payloads pass through', () => {
    const decode = Webview.decodeWsFrame;
    const bytes = new Uint8Array([0, 1, 2, 3, 250, 251, 252, 253, 254, 255]);
    const decoded = decode({ wsId: 'ws_1', data: bytesToBase64(bytes), encoding: 'base64' });
    expect(decoded.wsId).toBe('ws_1');
    expect(decoded.encoding).toBeUndefined();
    expect(decoded.data).toBeInstanceOf(Blob);
    return decoded.data.arrayBuffer().then(buffer => {
      expect([...new Uint8Array(buffer)]).toEqual([...bytes]);
      expect(decode({ wsId: 'ws_1', data: 'text' })).toEqual({ wsId: 'ws_1', data: 'text' });
      expect(decode({ appId: 'a', wsId: 'ws_1', data: bytesToBase64([7]), encoding: 'base64' }))
        .toMatchObject({ appId: 'a', wsId: 'ws_1' });
      expect(decode(null)).toBeNull();
    });
  });

  it('is embedded in the capability shim and used for both delivery paths', () => {
    const shim = AppSandbox._internal.buildCapabilityShim(false);
    expect(shim).toContain('function decodeWsFrame(result)');
    expect(shim).toContain("msg.result.event === 'nova:net:ws:message' ? decodeWsFrame(msg.result.data) : msg.result.data");
    expect(shim).toContain("const wsPush = kind === 'message' ? decodeWsFrame(msg.result) : msg.result;");
    expect(() => new Function(shim.replace(/^<script>/, '').replace(/<\/script>$/, ''))).not.toThrow();
  });
});
