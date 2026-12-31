import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// App-facing API audit — background tasks (system:background:task): the
// documented pinned Stop badge, revocation, and the app-wide task cap.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;

function openWindow(sandboxId, appId) {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId, appId, unit: null, webview };
  activeSandboxes.set(sandboxId, sandbox);
  return { sandbox, webview, responses };
}

async function call(channel, payload, app, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(
    channel, payload, `${channel}:${Math.random().toString(36).slice(2, 8)}`,
    app, webview, sandbox,
  );
}

function stubNotify() {
  const shown = [];
  const Notify = {
    show: vi.fn(opts => { shown.push(opts); return { id: `n${shown.length}` }; }),
    unpin: vi.fn(),
  };
  vi.stubGlobal('Notify', Notify);
  return { Notify, shown };
}

const app = { id: 'com.example.tasks', name: 'Tasks' };

beforeEach(() => {
  HostServices?._resetState?.();
  vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
  activeSandboxes.clear();
});

describe('nova:background:startTask — pinned Stop badge the user can act on', () => {
  it('posts a pinned notification through Notify.show whose action stops the task and removes the badge', async () => {
    const { Notify, shown } = stubNotify();
    const { sandbox, webview, responses } = openWindow('sandbox_task_1', app.id);
    await call('nova:background:startTask', { name: 'encode' }, app, webview, sandbox);
    expect(responses[0].result).toMatchObject({ success: true, name: 'encode' });
    const taskId = responses[0].result.taskId;
    const pinId = `pin_task_sandbox_task_1_${taskId}`;

    // Notify.pin does not exist; the service only pins through show().
    expect(Notify.show).toHaveBeenCalledOnce();
    const badge = shown[0];
    expect(badge).toMatchObject({ pinned: true, pinId, title: 'encode', appName: 'Tasks', appId: app.id });
    expect(typeof badge.action).toBe('function');
    expect(badge.actionLabel).toBeTruthy();
    expect(HostServices.hasActiveBackgroundTasks('sandbox_task_1')).toBe(true);

    // The user presses the badge's Stop action.
    badge.action();

    expect(HostServices.hasActiveBackgroundTasks('sandbox_task_1')).toBe(false);
    expect(Notify.unpin).toHaveBeenCalledWith(pinId);
    expect(responses[1]).toMatchObject({
      type: 'nova:background:taskStopped:response',
      result: { taskId, name: 'encode', reason: 'stopped' },
    });
    expect(Number.isFinite(Date.parse(responses[1].result.at))).toBe(true);

    // stopTask after that is a no-op, and there is nothing left to unpin twice.
    await call('nova:background:stopTask', { taskId }, app, webview, sandbox);
    expect(responses[2].result).toEqual({ success: true, stopped: false });
  });

  it('removes the badge when the app stops the task and when the window closes', async () => {
    const { Notify } = stubNotify();
    const a = openWindow('sandbox_task_a', app.id);
    const b = openWindow('sandbox_task_b', app.id);
    await call('nova:background:startTask', { name: 'sync' }, app, a.webview, a.sandbox);
    await call('nova:background:startTask', { name: 'index' }, app, b.webview, b.sandbox);

    await call('nova:background:stopTask', { taskId: a.responses[0].result.taskId }, app, a.webview, a.sandbox);
    expect(Notify.unpin).toHaveBeenCalledWith(`pin_task_sandbox_task_a_${a.responses[0].result.taskId}`);
    expect(HostServices.hasActiveBackgroundTasks('sandbox_task_b')).toBe(true);

    HostServices.teardownSandbox(b.sandbox);
    expect(Notify.unpin).toHaveBeenCalledWith(`pin_task_sandbox_task_b_${b.responses[0].result.taskId}`);
    expect(b.responses[1]).toMatchObject({
      type: 'nova:background:taskStopped:response',
      result: { taskId: b.responses[0].result.taskId, reason: null },
    });
  });

  it('caps tasks at 4 per app across its windows', async () => {
    const a = openWindow('sandbox_task_a', app.id);
    const b = openWindow('sandbox_task_b', app.id);
    for (let i = 0; i < 4; i++) await call('nova:background:startTask', {}, app, a.webview, a.sandbox);
    await call('nova:background:startTask', {}, app, b.webview, b.sandbox);
    expect(b.responses[0].error).toMatchObject({ code: 'RESOURCE_LIMIT', message: 'An app may run at most 4 background tasks' });
  });
});

describe('revoking system:background:task', () => {
  it('stops the app\'s tasks, removes their badges, and tells each owning window', async () => {
    const { Notify } = stubNotify();
    const a = openWindow('sandbox_task_a', app.id);
    const b = openWindow('sandbox_task_b', app.id);
    const other = openWindow('sandbox_other', 'com.example.other');
    await call('nova:background:startTask', { name: 'sync' }, app, a.webview, a.sandbox);
    await call('nova:background:startTask', { name: 'index' }, app, b.webview, b.sandbox);
    await call('nova:background:startTask', { name: 'theirs' }, { id: 'com.example.other' }, other.webview, other.sandbox);
    vi.clearAllMocks();

    AppSandbox.handlePermissionRevoked('system:background:task', app.id);

    expect(HostServices.hasActiveBackgroundTasks('sandbox_task_a')).toBe(false);
    expect(HostServices.hasActiveBackgroundTasks('sandbox_task_b')).toBe(false);
    expect(a.responses[1]).toMatchObject({ type: 'nova:background:taskStopped:response', result: { reason: 'revoked' } });
    expect(b.responses[1]).toMatchObject({ type: 'nova:background:taskStopped:response', result: { reason: 'revoked' } });
    expect(Notify.unpin).toHaveBeenCalledTimes(2);
    // Another app's tasks are untouched.
    expect(HostServices.hasActiveBackgroundTasks('sandbox_other')).toBe(true);
    expect(other.responses).toHaveLength(1);
  });
});
