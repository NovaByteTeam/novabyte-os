// tests/platform/core/iframe-heartbeat.test.js — the ping that tells a hung iframe app
// from a busy one. setupIframeBridge and the in-frame bootstrap are exercised together
// over real MessageChannels. ipc.js is too large to import standalone, so the bridge's
// source is cut out of the file and evaluated against a fake frame.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const read = (rel) => fs.readFileSync(path.resolve(__dirname, '../../../', rel), 'utf8');

function loadBridge() {
  const src = read('js/libraries/os.sandbox-ipc/ipc.js');
  const start = src.indexOf('const IFRAME_PING_INTERVAL_MS');
  const end = src.indexOf('function _resetIpcState');
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const context = {
    MessageChannel, CustomEvent, performance, setInterval, clearInterval, console,
    activeSandboxes: new Map(), API_HANDLERS: {}, GUEST_FORBIDDEN_IPC_APIS: new Set(),
    log: () => {}, resolveLegacyIpcType: (t) => t, respondError: () => {}, handleAPICall: () => {},
  };
  vm.createContext(context);
  vm.runInContext(`${src.slice(start, end)}\nthis.setupIframeBridge = setupIframeBridge;`, context);
  return context.setupIframeBridge;
}

// The bootstrap's echo, copied from what buildIframeBootstrap emits.
function bootstrapScript() {
  const src = read('js/libraries/os.sandbox-webview/webview.js');
  const m = src.match(/var p=e\.ports\[0\],h=e\.ports\[1\];if\(h\)h\.onmessage=function\(\)\{h\.postMessage\(1\)\};/);
  expect(m, 'bootstrap must echo pings on its second port').toBeTruthy();
}

// A frame whose document either answers pings or is "hung" (ignores them).
function makeFrame({ answers = true } = {}) {
  const frame = new EventTarget();
  frame.contentWindow = {
    postMessage: (_msg, _origin, ports) => {
      const [, ping] = ports;
      if (answers) {
        ping.onmessage = () => ping.postMessage(1);
      }
      // A hung document never runs its handlers; the port just queues.
    },
  };
  frame.hung = () => { frame.contentWindow.postMessage = () => {}; };
  return frame;
}

describe('iframe heartbeat', () => {
  let setupIframeBridge;
  beforeEach(() => {
    vi.useFakeTimers();
    setupIframeBridge = loadBridge();
  });
  afterEach(() => vi.useRealTimers());

  const track = (frame) => {
    const events = [];
    frame.addEventListener('nova:unresponsive', () => events.push('unresponsive'));
    frame.addEventListener('nova:responsive', () => events.push('responsive'));
    return events;
  };

  it('bootstrap echoes pings on the second port', () => {
    bootstrapScript();
  });

  it('stays quiet while the app answers', async () => {
    const frame = makeFrame();
    const events = track(frame);
    const teardown = setupIframeBridge(frame, { id: 'a' }, 's1', 't');
    frame.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(20000);
    expect(events).toEqual([]);
    teardown();
  });

  it('reports a hung app after 5 s and not before', async () => {
    const frame = makeFrame({ answers: false });
    const events = track(frame);
    setupIframeBridge(frame, { id: 'a' }, 's1', 't');
    frame.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(4000);
    expect(events).toEqual([]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(events).toEqual(['unresponsive']);
    await vi.advanceTimersByTimeAsync(10000);
    expect(events).toEqual(['unresponsive']); // fires once, not every tick
  });

  it('reports recovery when the app answers again', async () => {
    const frame = makeFrame({ answers: true });
    const events = track(frame);
    let pingPort;
    frame.contentWindow.postMessage = (_m, _o, ports) => { pingPort = ports[1]; };
    setupIframeBridge(frame, { id: 'a' }, 's1', 't');
    frame.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(7000);
    expect(events).toEqual(['unresponsive']);
    pingPort.onmessage = () => pingPort.postMessage(1); // the loop ended, queued pings drain
    await vi.advanceTimersByTimeAsync(2000);
    expect(events).toEqual(['unresponsive', 'responsive']);
  });

  it('clears the flag and stops pinging on teardown', async () => {
    const frame = makeFrame({ answers: false });
    const events = track(frame);
    const teardown = setupIframeBridge(frame, { id: 'a' }, 's1', 't');
    frame.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(7000);
    teardown();
    expect(events).toEqual(['unresponsive', 'responsive']);
    await vi.advanceTimersByTimeAsync(20000);
    expect(events).toHaveLength(2);
  });
});

describe('capability shim in an opaque-origin frame', () => {
  // The claim-port message must not name location.origin when the document origin is
  // "null": that throws "target origin does not match the recipient window's origin".
  const targetExpr = () => {
    const src = read('js/libraries/os.sandbox-webview/webview.js');
    const m = src.match(/kind: 'claim-port' \}, (.+)\);/);
    expect(m, 'claim-port postMessage not found').toBeTruthy();
    return m[1];
  };
  const targetFor = (win) => new Function('window', `return ${targetExpr()};`)(win);

  it('uses * when the document origin is opaque', () => {
    expect(targetFor({ origin: 'null', location: { origin: 'https://127.0.0.1:3004' } })).toBe('*');
  });

  it('keeps the exact origin for webview apps', () => {
    expect(targetFor({ origin: 'https://localhost:3003', location: { origin: 'https://localhost:3003' } }))
      .toBe('https://localhost:3003');
  });
});
