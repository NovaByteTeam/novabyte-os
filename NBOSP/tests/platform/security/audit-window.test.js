import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — nova:window:setPosition must not change anything
// when it rejects.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;
const app = { id: 'com.example.windows', name: 'Windows' };

function setup(state) {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId: 'sandbox_win', appId: app.id, unit: null, webview, windowId: 'win-1' };
  activeSandboxes.set('sandbox_win', sandbox);
  state.element = { style: {} };
  vi.stubGlobal('OS', { windows: new Map([['win-1', state]]) });
  vi.stubGlobal('WM', {
    clampWindowRect: (_s, x, y, w, h) => ({ x: Math.max(0, x), y: Math.max(0, y), w, h }),
    getWorkArea: () => ({ left: 0, top: 0, width: 1920, height: 1080 }),
    updateTaskbar: vi.fn(),
  });
  return { responses, webview, sandbox };
}

async function call(channel, payload, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(channel, payload, `${channel}:1`, app, webview, sandbox);
}

afterEach(() => {
  vi.unstubAllGlobals();
  activeSandboxes.clear();
});

describe('nova:window:maximize', () => {
  it('toggles the calling sandbox\'s window and is best-effort when the window is gone', async () => {
    const toggleMaximize = vi.fn();
    vi.stubGlobal('WM', { toggleMaximize });
    const responses = [];
    const webview = { __directResponder: message => responses.push(message) };
    const app = { id: 'com.example.windows' };

    await AppSandbox._internal.handleAPICall('nova:window:maximize', {}, 'max:1', app, webview, { sandboxId: 's', appId: app.id, windowId: 'win-9' });
    await AppSandbox._internal.handleAPICall('nova:window:maximize', {}, 'max:2', app, webview, { sandboxId: 's', appId: app.id });

    expect(toggleMaximize).toHaveBeenCalledTimes(1);
    expect(toggleMaximize).toHaveBeenCalledWith('win-9');
    expect(responses.map(message => message.result)).toEqual([{ success: true }, { success: true }]);
  });
});

describe('nova:window:setPosition', () => {
  it('leaves a maximized window untouched when it rejects with INVALID_OPERATION', async () => {
    const state = { appId: app.id, x: 100, y: 80, width: 600, height: 400, maximized: true };
    const { responses, webview, sandbox } = setup(state);

    await call('nova:window:setPosition', { x: -50, y: 20 }, webview, sandbox);

    expect(responses[0].error).toMatchObject({ code: 'INVALID_OPERATION', message: 'Unmaximize the window before setting its position' });
    expect(state).toMatchObject({ x: 100, y: 80, maximized: true });
    expect(state.element.style.left).toBeUndefined();
  });

  it('moves an unmaximized window, clamps to the work area, and reports the result', async () => {
    const state = { appId: app.id, x: 100, y: 80, width: 600, height: 400, maximized: false };
    const { responses, webview, sandbox } = setup(state);

    await call('nova:window:setPosition', { x: -50, y: 20 }, webview, sandbox);

    expect(responses[0].result).toEqual({ success: true, x: 0, y: 20 });
    expect(state.x).toBe(0);
    expect(state.y).toBe(20);
    expect(state.element.style.left).toBe('0px');
  });
});
