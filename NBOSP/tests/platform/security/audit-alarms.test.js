import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — nova:ready flushes the one-shot alarms that fired
// while the app was closed, wherever the alarm record is stored.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const Ipc = globalThis.SandboxIpcKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;
const app = { id: 'com.example.alarms', name: 'Alarms' };

function openWindow() {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId: 'sandbox_alarms', appId: app.id, unit: null, webview };
  activeSandboxes.set('sandbox_alarms', sandbox);
  return { responses, webview, sandbox };
}

function seedAlarms(storageKey, queue) {
  localStorage.setItem(Ipc.ALARMS_STORAGE_KEY, JSON.stringify({ version: 1, apps: { [storageKey]: { alarms: {}, queue } } }));
}

const queued = [
  { name: 'pill', firedAt: new Date().toISOString(), scheduledTime: Date.now() - 60_000 },
  { name: 'meeting', firedAt: new Date().toISOString(), scheduledTime: Date.now() - 30_000 },
];

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(Ipc.ALARMS_STORAGE_KEY);
  activeSandboxes.clear();
});

describe('nova:ready — queued one-shot alarms', () => {
  it('delivers alarms stored under the owner-scoped key the alarm handlers use', async () => {
    vi.stubGlobal('AppOwnership', {
      ownerIdForAppId: () => 'owner-1', ownerToken: () => 'tok1', legacyOwnerIdForAppId: () => 'owner-1',
    });
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
  vi.stubGlobal('OS', { version: '0.0.0-test' });
    seedAlarms('com.example.alarms/tok1', queued);
    const { responses, webview, sandbox } = openWindow();

    await AppSandbox._internal.handleAPICall('nova:ready', {}, 'ready:1', app, webview, sandbox);

    const alarms = responses.filter(message => message.type === 'nova:background:alarm:response');
    expect(alarms.map(message => message.result)).toEqual([
      { name: 'pill', alarm: { name: 'pill', when: null, periodMinutes: null, scheduledTime: queued[0].scheduledTime }, firedAt: queued[0].firedAt, queued: true },
      { name: 'meeting', alarm: { name: 'meeting', when: null, periodMinutes: null, scheduledTime: queued[1].scheduledTime }, firedAt: queued[1].firedAt, queued: true },
    ]);
    const saved = JSON.parse(localStorage.getItem(Ipc.ALARMS_STORAGE_KEY));
    expect(saved.apps['com.example.alarms/tok1'].queue).toEqual([]);
  });

  it('still delivers alarms stored under the legacy bare app-id key', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
  vi.stubGlobal('OS', { version: '0.0.0-test' });
    seedAlarms('com.example.alarms', queued.slice(0, 1));
    const { responses, webview, sandbox } = openWindow();

    await AppSandbox._internal.handleAPICall('nova:ready', {}, 'ready:1', app, webview, sandbox);

    const alarms = responses.filter(message => message.type === 'nova:background:alarm:response');
    expect(alarms).toHaveLength(1);
    expect(alarms[0].result).toMatchObject({ name: 'pill', queued: true });
  });

  it('delivers nothing without system:schedule', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    vi.stubGlobal('OS', {});
    seedAlarms('com.example.alarms', queued.slice(0, 1));
    const { responses, webview, sandbox } = openWindow();
    await AppSandbox._internal.handleAPICall('nova:ready', {}, 'ready:1', app, webview, sandbox);
    expect(responses.filter(message => message.type === 'nova:background:alarm:response')).toHaveLength(0);
  });
});
