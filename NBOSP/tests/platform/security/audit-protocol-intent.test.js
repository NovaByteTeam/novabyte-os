// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — the launch protocolIntent replays once, to the
// first onProtocol listener, as documented.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const intent = { scheme: 'notesapp', url: 'notesapp://open/note-42' };
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

function loadV2Facade() {
  const sandboxWindow = {
    nova: {},
    __NOVA_APP_OPTIONS__: { protocolIntent: { ...intent } },
    addEventListener() {}, removeEventListener() {},
  };
  const ipc = vi.fn(() => Promise.resolve({ success: true }));
  const source = AppSandbox._internal.buildNovaOSFacadeSource();
  const load = new Function('window', 'ipc', source);
  load(sandboxWindow, ipc);
  return sandboxWindow;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('app.onProtocol — launch-time protocolIntent', () => {
  it('replays the launch intent once, to the first listener only', async () => {
    const guest = loadV2Facade();
    const first = [];
    const second = [];
    guest.novaOS.app.onProtocol(value => first.push(value));
    guest.novaOS.app.onProtocol(value => second.push(value));
    await flush();
    // Registered long after launch: must not see the old open again.
    const late = [];
    guest.novaOS.app.onProtocol(value => late.push(value));
    await flush();

    expect(first).toEqual([intent]);
    expect(second).toEqual([]);
    expect(late).toEqual([]);
  });

  it('still hands the launch intent over when the first listener is removed before the microtask', async () => {
    const guest = loadV2Facade();
    const removed = [];
    const survivor = [];
    const off = guest.novaOS.app.onProtocol(value => removed.push(value));
    guest.novaOS.app.onProtocol(value => survivor.push(value));
    off();
    await flush();
    expect(removed).toEqual([]);
    expect(survivor).toEqual([intent]);
  });

  it('rejects a non-function callback without consuming the launch intent', async () => {
    const guest = loadV2Facade();
    await expect(guest.novaOS.app.onProtocol(null)).rejects.toThrow(TypeError);
    const got = [];
    guest.novaOS.app.onProtocol(value => got.push(value));
    await flush();
    expect(got).toEqual([intent]);
  });

  it('applies the same rule in the v1 facade', () => {
    const shim = AppSandbox._internal.buildCapabilityShim(false);
    expect(shim).toContain('let protocolLaunchDelivered = false;');
    expect(shim).toContain('if (protocolLaunchDelivered || !protocolListeners.includes(callback)) return;');
    expect(() => new Function(shim.replace(/^<script>/, '').replace(/<\/script>$/, ''))).not.toThrow();
  });
});
