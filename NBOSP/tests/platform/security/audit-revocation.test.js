// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// App-facing API audit — revoking a host-service permission must take back
// what the permission created, in every window of the app.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;

function openWindow(sandboxId, app) {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId, appId: app.id, unit: null, webview };
  activeSandboxes.set(sandboxId, sandbox);
  return { sandbox, webview, responses, app };
}

async function call(channel, payload, app, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(
    channel, payload, `${channel}:${Math.random().toString(36).slice(2, 8)}`,
    app, webview, sandbox,
  );
}

const app = { id: 'com.example.surfaces', name: 'Surfaces' };
const other = { id: 'com.example.bystander', name: 'Bystander' };

function granted(permissions) {
  const held = new Set(permissions);
  vi.stubGlobal('AppPermissionManager', {
    isGranted: permission => held.has(permission),
    // The manager revokes by removing the grant, then notifying AppSandbox.
    revoke(permission, appId) {
      held.delete(permission);
      AppSandbox.handlePermissionRevoked(permission, appId);
    },
  });
}

function inner(widget, selector) {
  return widget.shadowRoot?.querySelector(selector) ?? widget.querySelector(selector);
}

beforeEach(() => {
  HostServices?._resetState?.();
  vi.stubGlobal('DOMPurify', { sanitize: html => html });
  document.body.innerHTML = '<div id="system-tray-root"><div class="taskbar-tray">' +
    '<button type="button" class="tray-clock" id="tray-clock"></button></div></div>';
});

afterEach(() => {
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
  activeSandboxes.clear();
  document.body.innerHTML = '';
});

describe('revocation releases host-service state', () => {
  it('system:tray: the icon leaves the taskbar and its menu can no longer reach any window', async () => {
    granted(['system:tray']);
    const a = openWindow('sandbox_a', app);
    const b = openWindow('sandbox_b', app);
    const stranger = openWindow('sandbox_s', other);
    await call('nova:tray:create', { tooltip: 'mine', menu: [{ id: 'go', label: 'Go' }] }, app, a.webview, a.sandbox);
    await call('nova:tray:create', { tooltip: 'theirs' }, other, stranger.webview, stranger.sandbox);
    expect(document.querySelectorAll('.nova-app-tray-icon')).toHaveLength(2);

    AppPermissionManager.revoke('system:tray', app.id);

    expect(document.querySelectorAll('.nova-app-tray-icon')).toHaveLength(1);
    expect(document.querySelector('.nova-app-tray-icon').dataset.appId).toBe(other.id);
    expect(a.responses).toHaveLength(1);
    expect(b.responses).toHaveLength(0);
  });

  it('system:shortcuts:global: native hotkeys are unregistered and a stale hotkey no longer fires', async () => {
    granted(['system:shortcuts:global']);
    const registered = [];
    // Spelled as NW.js spells them (api_nw_app.js): registerGlobalHotKey.
    const native = {
      App: {
        registerGlobalHotKey: vi.fn(shortcut => registered.push(shortcut)),
        unregisterGlobalHotKey: vi.fn(),
      },
      Shortcut: class { constructor(opts) { this.opts = opts; } },
    };
    vi.stubGlobal('nw', native);
    const a = openWindow('sandbox_a', app);
    const b = openWindow('sandbox_b', app);
    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+K' }, app, a.webview, a.sandbox);
    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+J' }, app, b.webview, b.sandbox);
    expect(registered).toHaveLength(2);
    // A hotkey that was already queued before unregistration must not deliver.
    registered[1].opts.active();
    expect(b.responses[1].type).toBe('nova:shortcuts:triggered:response');

    AppPermissionManager.revoke('system:shortcuts:global', app.id);

    expect(native.App.unregisterGlobalHotKey).toHaveBeenCalledTimes(2);
    for (const shortcut of registered) shortcut.opts.active();
    expect(a.responses).toHaveLength(1);
    expect(b.responses).toHaveLength(2);
  });

  it('system:shortcuts:global: a hotkey is not delivered once the grant is gone, even before cleanup', async () => {
    const grantedNow = { value: true };
    vi.stubGlobal('AppPermissionManager', { isGranted: () => grantedNow.value });
    const registered = [];
    vi.stubGlobal('nw', {
      App: { registerGlobalHotKey: vi.fn(shortcut => registered.push(shortcut)), unregisterGlobalHotKey: vi.fn() },
      Shortcut: class { constructor(opts) { this.opts = opts; } },
    });
    const a = openWindow('sandbox_a', app);
    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+K' }, app, a.webview, a.sandbox);
    grantedNow.value = false;
    registered[0].opts.active();
    expect(a.responses).toHaveLength(1);
  });

  it('system:widgets: every window\'s widgets leave the desktop; another app\'s stay', async () => {
    granted(['system:widgets']);
    const a = openWindow('sandbox_a', app);
    const b = openWindow('sandbox_b', app);
    const stranger = openWindow('sandbox_s', other);
    await call('nova:widgets:update', { html: '<button data-nova-action="a">A</button>' }, app, a.webview, a.sandbox);
    await call('nova:widgets:update', { html: '<button data-nova-action="b">B</button>' }, app, b.webview, b.sandbox);
    await call('nova:widgets:update', { html: '<button data-nova-action="s">S</button>' }, other, stranger.webview, stranger.sandbox);
    const hosts = () => [...document.querySelectorAll('.nova-app-widget')];
    expect(hosts()).toHaveLength(3);

    AppPermissionManager.revoke('system:widgets', app.id);

    expect(hosts()).toHaveLength(1);
    expect(hosts()[0].dataset.appId).toBe(other.id);
    inner(hosts()[0], '[data-nova-action]').click();
    expect(stranger.responses[1].type).toBe('nova:widgets:event:response');
  });

  it('device:geolocation:background: the watch stops with reason "revoked" and the fences are dropped', async () => {
    granted(['device:geolocation:background']);
    const a = openWindow('sandbox_a', app);
    await call('nova:device:geolocation:watch', { options: { intervalMs: 1000 } }, app, a.webview, a.sandbox);
    await call('nova:device:geolocation:addGeofence', { latitude: 1, longitude: 1, radius: 100 }, app, a.webview, a.sandbox);
    expect(a.responses[0].result.success).toBe(true);

    AppPermissionManager.revoke('device:geolocation:background', app.id);

    expect(a.responses[2]).toMatchObject({
      type: 'nova:device:geolocation:unwatched:response',
      result: { watchId: a.responses[0].result.watchId, reason: 'revoked' },
    });
    // With nothing registered, a new watch needs the grant, which is gone.
    await call('nova:device:geolocation:watch', {}, app, a.webview, a.sandbox);
    expect(a.responses[3].error.code).toBe('PERMISSION_DENIED');
  });

  it('system:autofill: the provider deregisters and its pending query is cancelled', async () => {
    granted(['system:autofill']);
    const a = openWindow('sandbox_a', app);
    const stranger = openWindow('sandbox_s', other);
    await call('nova:autofill:registerProvider', { types: ['password'] }, app, a.webview, a.sandbox);
    await call('nova:autofill:registerProvider', { types: ['card'] }, other, stranger.webview, stranger.sandbox);
    expect(HostServices.NovaAutofillBroker.providers('password')).toHaveLength(1);
    const query = HostServices.NovaAutofillBroker.query({ type: 'password', sandboxId: 'sandbox_a' });

    AppPermissionManager.revoke('system:autofill', app.id);

    await expect(query).resolves.toEqual({ cancelled: true, reason: 'provider-not-running' });
    expect(HostServices.NovaAutofillBroker.providers('password')).toEqual([]);
    expect(HostServices.NovaAutofillBroker.providers('card')).toEqual([{ sandboxId: 'sandbox_s', appId: other.id }]);
  });

  it('an unrelated permission leaves the surfaces alone', async () => {
    granted(['system:tray', 'notifications']);
    const a = openWindow('sandbox_a', app);
    await call('nova:tray:create', { tooltip: 'mine' }, app, a.webview, a.sandbox);
    AppPermissionManager.revoke('notifications', app.id);
    expect(document.querySelectorAll('.nova-app-tray-icon')).toHaveLength(1);
  });
});
