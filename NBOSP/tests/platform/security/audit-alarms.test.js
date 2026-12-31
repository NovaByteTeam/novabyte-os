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

describe('alarm firing across windows', () => {
  const storageKey = 'com.example.multi/tok1';

  function seed(alarms) {
    localStorage.setItem(Ipc.ALARMS_STORAGE_KEY, JSON.stringify({ version: 1, apps: { [storageKey]: { alarms, queue: [] } } }));
  }

  function live(sandboxId, appId = 'com.example.multi') {
    const responses = [];
    const sandbox = { sandboxId, appId, unit: null, webview: { __directResponder: message => responses.push(message) } };
    activeSandboxes.set(sandboxId, sandbox);
    return { sandbox, responses };
  }

  afterEach(() => {
    localStorage.removeItem(Ipc.ALARMS_STORAGE_KEY);
  });

  it('fires a one-shot in every live window of the app that holds the grant, consuming it once', () => {
    vi.stubGlobal('AppOwnership', { ownerIdForAppId: () => 'owner-1', ownerToken: () => 'tok1', legacyOwnerIdForAppId: () => 'owner-1' });
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
    vi.stubGlobal('OS', { apps: { 'com.example.multi': { id: 'com.example.multi' }, 'com.example.other': { id: 'com.example.other' } } });
    const when = Date.now() - 5000;
    seed({ pill: { when, nextFire: when } });
    const first = live('sandbox_m_a');
    const second = live('sandbox_m_b');
    const other = live('sandbox_other', 'com.example.other');

    Ipc.fireAlarm('com.example.multi', 'pill', storageKey);

    const alarmOf = ({ responses }) => responses.find(message => message.type === 'nova:background:alarm:response')?.result;
    expect(alarmOf(first)).toMatchObject({ name: 'pill', alarm: { name: 'pill', when, periodMinutes: null, scheduledTime: when } });
    expect(alarmOf(second)).toMatchObject({ name: 'pill' });
    expect(Number.isFinite(Date.parse(alarmOf(first).firedAt))).toBe(true);
    expect(other.responses).toHaveLength(0);
    // Delivered, so the one-shot is consumed and not queued for the next launch.
    const record = JSON.parse(localStorage.getItem(Ipc.ALARMS_STORAGE_KEY)).apps[storageKey];
    expect(record.alarms).toEqual({});
    expect(record.queue).toEqual([]);
  });

  it('queues a one-shot only when no live window holds the grant', () => {
    vi.stubGlobal('AppOwnership', { ownerIdForAppId: () => 'owner-1', ownerToken: () => 'tok1', legacyOwnerIdForAppId: () => 'owner-1' });
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    vi.stubGlobal('OS', { apps: { 'com.example.multi': { id: 'com.example.multi' } } });
    const when = Date.now() - 5000;
    seed({ pill: { when, nextFire: when } });
    const window = live('sandbox_m_a');

    Ipc.fireAlarm('com.example.multi', 'pill', storageKey);

    expect(window.responses).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem(Ipc.ALARMS_STORAGE_KEY)).apps[storageKey].queue)
      .toEqual([expect.objectContaining({ name: 'pill' })]);
  });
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

describe('alarm firing while the app is closed', () => {
  const storageKey = 'com.example.closed/tok1';
  const appId = 'com.example.closed';
  const readRecord = () => JSON.parse(localStorage.getItem(Ipc.ALARMS_STORAGE_KEY)).apps[storageKey];
  let requestWake;
  let show;

  function seed(alarms) {
    localStorage.setItem(Ipc.ALARMS_STORAGE_KEY, JSON.stringify({ version: 1, apps: { [storageKey]: { alarms, queue: [] } } }));
  }

  beforeEach(() => {
    vi.stubGlobal('AppOwnership', { ownerIdForAppId: () => 'owner-1', ownerToken: () => 'tok1', legacyOwnerIdForAppId: () => 'owner-1' });
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
    vi.stubGlobal('OS', { apps: { [appId]: { id: appId, name: 'Closed' } } });
    requestWake = vi.fn();
    vi.stubGlobal('AppScheduler', { requestWake });
    show = vi.fn(() => ({ id: 'n1' }));
    vi.stubGlobal('Notify', { show });
  });

  afterEach(() => {
    localStorage.removeItem(Ipc.ALARMS_STORAGE_KEY);
    vi.unstubAllGlobals();
  });

  it('wakes the app and posts a notification for a missed one-shot, and still queues it for the ready handshake', () => {
    const when = Date.now() - 5000;
    seed({ pill: { when, nextFire: when } });

    Ipc.fireAlarm(appId, 'pill', storageKey);

    expect(requestWake).toHaveBeenCalledWith(appId);
    expect(show).toHaveBeenCalledTimes(1);
    // The OS's own text plus the alarm's name — never free-form app content.
    expect(show.mock.calls[0][0]).toMatchObject({
      title: 'Alarm: pill',
      body: 'Closed scheduled this alarm.',
      type: 'info',
      appName: 'Closed',
      appId,
    });
    expect(readRecord().alarms).toEqual({});
    expect(readRecord().queue).toEqual([expect.objectContaining({ name: 'pill', scheduledTime: when })]);
  });

  it('wakes the app for a missed periodic alarm, delivers it once on the way up, and posts no notification', () => {
    const firedAt = Date.now() - 60_000;
    seed({ sync: { periodMinutes: 15, nextFire: firedAt } });

    Ipc.fireAlarm(appId, 'sync', storageKey);

    expect(requestWake).toHaveBeenCalledWith(appId);
    expect(show).not.toHaveBeenCalled();
    const record = readRecord();
    expect(record.queue.filter(item => item.name === 'sync')).toEqual([expect.objectContaining({ name: 'sync', scheduledTime: firedAt })]);
    // Still scheduled, and the next occurrence is in the future.
    expect(record.alarms.sync.nextFire).toBeGreaterThan(Date.now());
  });

  it('replaces a periodic alarm\'s queued entry instead of stacking one per occurrence', () => {
    const firedAt = Date.now() - 60_000;
    seed({ sync: { periodMinutes: 15, nextFire: firedAt } });
    Ipc.fireAlarm(appId, 'sync', storageKey);
    const record = readRecord();
    // The next occurrence "fires" while the app is still closed.
    Ipc.fireAlarm(appId, 'sync', storageKey);
    expect(readRecord().queue.filter(item => item.name === 'sync')).toHaveLength(1);
    expect(readRecord().queue).toHaveLength(record.queue.length);
  });

  it('adds nothing when a live window took the alarm', () => {
    const responses = [];
    activeSandboxes.set('sandbox_closed', { sandboxId: 'sandbox_closed', appId, unit: null, webview: { __directResponder: message => responses.push(message) } });
    const when = Date.now() - 5000;
    seed({ pill: { when, nextFire: when } });

    Ipc.fireAlarm(appId, 'pill', storageKey);

    expect(responses.some(message => message.type === 'nova:background:alarm:response')).toBe(true);
    expect(requestWake).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });
});
