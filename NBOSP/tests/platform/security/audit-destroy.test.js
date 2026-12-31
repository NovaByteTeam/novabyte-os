import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// App-facing API audit — closing one window of a multi-window app must not
// take state away from the app's other windows.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const activeSandboxes = AppSandbox._internal._activeSandboxes;
const watchers = globalThis.SandboxStorageKit.fsWatchers;

function openWindow(sandboxId, appId) {
  const responses = [];
  const webview = {
    __directResponder: message => responses.push(message),
    getAttribute: () => 'allow-same-origin',
  };
  const sandbox = { sandboxId, appId, unit: null, webview, cleanup: vi.fn() };
  activeSandboxes.set(sandboxId, sandbox);
  return { sandbox, webview, responses };
}

async function call(channel, payload, app, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(
    channel, payload, `${channel}:${Math.random().toString(36).slice(2, 8)}`,
    app, webview, sandbox,
  );
}

function seedWatcher(id, owner, appId) {
  watchers.set(id, { appId, app: { id: appId }, sandbox: owner.sandbox, webview: owner.webview, timer: null, debounceTimer: null });
}

const app = { id: 'com.example.multi', name: 'Multi' };

beforeEach(() => {
  globalThis.SandboxHostServicesKit?._resetState?.();
  watchers.clear();
  AppSandbox._internal.appBadgeState.clear();
  vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.SandboxHostServicesKit?._resetState?.();
  watchers.clear();
  AppSandbox._internal.appBadgeState.clear();
  activeSandboxes.clear();
});

describe('destroy() with two windows of one app', () => {
  it('keeps the other window\'s fs watchers and the app badge; clears them when the last window closes', async () => {
    const a = openWindow('sandbox_a', app.id);
    const b = openWindow('sandbox_b', app.id);
    seedWatcher('w_a', a, app.id);
    seedWatcher('w_b', b, app.id);
    await call('nova:badge:set', { count: 5 }, app, a.webview, a.sandbox);
    expect(a.responses[0].result).toEqual({ success: true, badge: { count: 5 } });
    expect(AppSandbox.getBadge(app.id)).toEqual({ count: 5 });

    expect(AppSandbox.destroy('sandbox_a')).toBe(true);

    expect(a.sandbox.cleanup).toHaveBeenCalledOnce();
    expect(watchers.has('w_a')).toBe(false);
    expect(watchers.has('w_b')).toBe(true);
    // The app is still running in its second window, so its badge stays.
    expect(AppSandbox.getBadge(app.id)).toEqual({ count: 5 });

    expect(AppSandbox.destroy('sandbox_b')).toBe(true);
    expect(watchers.has('w_b')).toBe(false);
    expect(AppSandbox.getBadge(app.id)).toBeNull();
  });

  it('keeps the app badge for a window that is detached to the background', async () => {
    const a = openWindow('sandbox_a', app.id);
    const background = openWindow('sandbox_bg', app.id);
    background.sandbox.backgrounded = true;
    await call('nova:badge:set', { text: 'NEW' }, app, a.webview, a.sandbox);

    AppSandbox.destroy('sandbox_a');

    expect(AppSandbox.getBadge(app.id)).toEqual({ text: 'NEW' });
  });

  it('a badge set by one window is not carried to another app', async () => {
    const a = openWindow('sandbox_a', app.id);
    const other = openWindow('sandbox_other', 'com.example.other');
    await call('nova:badge:set', { count: 2 }, app, a.webview, a.sandbox);
    AppSandbox.destroy('sandbox_other');
    expect(AppSandbox.getBadge(app.id)).toEqual({ count: 2 });
    AppSandbox.destroy('sandbox_a');
    expect(AppSandbox.getBadge(app.id)).toBeNull();
  });
});
