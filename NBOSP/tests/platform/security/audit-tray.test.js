// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// App-facing API audit — tray (system:tray) across two windows of one app.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;

function openWindow(sandboxId, appId) {
  const responses = [];
  openWindowResponses.set(sandboxId, responses);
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

const openWindowResponses = new Map();

function trayIcons() {
  return [...document.querySelectorAll('.nova-app-tray-icon')];
}

beforeEach(() => {
  HostServices?._resetState?.();
  vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
  // The real taskbar tray from index.html (b1a93f9 mounts app icons here).
  document.body.innerHTML = '<div id="system-tray-root"><div class="taskbar-tray">' +
    '<button type="button" class="tray-btn" id="tray-bell"></button>' +
    '<button type="button" class="tray-clock" id="tray-clock"></button>' +
    '<button type="button" class="tray-btn" id="tray-power"></button></div></div>';
});

afterEach(() => {
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
  activeSandboxes.clear();
  document.body.innerHTML = '';
});

describe('nova:tray:* — one icon per app, delivered to the owning window', () => {
  const app = { id: 'com.example.tray2', name: 'Tray Two' };

  it('mounts the icon in the taskbar tray ahead of the clock with its tooltip as the accessible name', async () => {
    const { sandbox, webview, responses } = openWindow('sandbox_tray_a', app.id);
    await call('nova:tray:create', { tooltip: 'Inbox', icon: 'bell', menu: [{ id: 'open', label: 'Open' }] }, app, webview, sandbox);

    expect(responses[0].result).toEqual({ success: true, trayId: 'tray_com_example_tray2' });
    const icon = trayIcons()[0];
    expect(icon.parentElement.classList.contains('taskbar-tray')).toBe(true);
    expect(icon.nextElementSibling?.id).toBe('tray-clock');
    expect(icon.getAttribute('aria-label')).toBe('Inbox');
    expect(icon.disabled).toBe(false);
  });

  it('rejects a second icon from another window of the same app (documented limit: 1 icon/app)', async () => {
    const first = openWindow('sandbox_tray_a', app.id);
    const second = openWindow('sandbox_tray_b', app.id);

    await call('nova:tray:create', { tooltip: 'one' }, app, first.webview, first.sandbox);
    await call('nova:tray:create', { tooltip: 'two' }, app, second.webview, second.sandbox);

    expect(first.responses[0].result.success).toBe(true);
    expect(second.responses[0].error.code).toBe('RESOURCE_LIMIT');
    expect(second.responses[0].error.message).toBe('An app may have at most 1 tray icon');
    expect(trayIcons()).toHaveLength(1);
  });

  it('routes a menu click to the window that owns the icon, not a later window of the same app', async () => {
    const owner = openWindow('sandbox_tray_a', app.id);
    const later = openWindow('sandbox_tray_b', app.id);
    await call('nova:tray:create', { tooltip: 'one', menu: [{ id: 'compose', label: 'Compose' }] }, app, owner.webview, owner.sandbox);

    trayIcons()[0].click();
    document.querySelector('#nova-tray-menu .tray-menu-item').click();

    expect(owner.responses[1].type).toBe('nova:tray:action:response');
    expect(owner.responses[1].result).toEqual({ trayId: 'tray_com_example_tray2', actionId: 'compose' });
    expect(later.responses).toHaveLength(0);
    // The menu closes after a choice, and the click never dismisses anything else.
    expect(document.getElementById('nova-tray-menu')).toBeNull();
  });

  it('opens the menu with focus on its first item (keyboard reachable) and returns focus to the icon after a choice', async () => {
    const { sandbox, webview } = openWindow('sandbox_tray_a', app.id);
    await call('nova:tray:create', { tooltip: 'one', menu: [{ id: 'first', label: 'First', disabled: true }, { id: 'go', label: 'Go' }] }, app, webview, sandbox);
    const icon = trayIcons()[0];
    icon.focus();

    // Enter on the focused tray icon is a click.
    icon.click();

    const menu = document.getElementById('nova-tray-menu');
    expect(menu.getAttribute('role')).toBe('menu');
    const items = [...menu.querySelectorAll('.tray-menu-item')];
    expect(items.map(item => item.getAttribute('role'))).toEqual(['menuitem', 'menuitem']);
    expect(document.activeElement).toBe(items[1]);
    expect(document.activeElement.textContent).toBe('Go');

    // Enter on the focused item chooses it; focus comes back to the icon.
    document.activeElement.click();
    expect(document.getElementById('nova-tray-menu')).toBeNull();
    expect(document.activeElement).toBe(icon);
    expect(openWindowResponses.get('sandbox_tray_a').at(-1).result).toEqual({ trayId: 'tray_com_example_tray2', actionId: 'go' });
  });

  it('lets any window of the app update/remove the app icon; the icon outlives its windows', async () => {
    const owner = openWindow('sandbox_tray_a', app.id);
    const other = openWindow('sandbox_tray_b', app.id);
    await call('nova:tray:create', { tooltip: 'one' }, app, owner.webview, owner.sandbox);

    await call('nova:tray:update', { tooltip: 'renamed', menu: [{ id: 'go', label: 'Go' }] }, app, other.webview, other.sandbox);
    expect(other.responses[0].result).toEqual({ success: true, trayId: 'tray_com_example_tray2' });
    expect(trayIcons()[0].getAttribute('aria-label')).toBe('renamed');

    await call('nova:tray:remove', {}, app, other.webview, other.sandbox);
    expect(other.responses[1].result).toEqual({ success: true, removed: true });
    expect(trayIcons()).toHaveLength(0);

    // After the app has no icon, a window may create one again.
    await call('nova:tray:create', { tooltip: 'back' }, app, other.webview, other.sandbox);
    expect(other.responses[2].result.success).toBe(true);

    // Closing the app keeps its icon: it belongs to the app, not to the
    // window that created it, so nobody has to recreate it after a relaunch.
    HostServices.teardownSandbox(owner.sandbox);
    expect(trayIcons()).toHaveLength(1);
    HostServices.teardownSandbox(other.sandbox);
    expect(trayIcons()).toHaveLength(1);
    expect(trayIcons()[0].getAttribute('aria-label')).toBe('back');
  });

  it('a menu click on a closed app opens it and hands the choice over once the app is ready', async () => {
    const createWindow = vi.fn();
    vi.stubGlobal('WM', { createWindow });
    const owner = openWindow('sandbox_tray_a', app.id);
    await call('nova:tray:create', { tooltip: 'one', menu: [{ id: 'compose', label: 'Compose' }] }, app, owner.webview, owner.sandbox);
    // The app closes: its sandbox is torn down and gone from the live set.
    HostServices.teardownSandbox(owner.sandbox);
    activeSandboxes.delete('sandbox_tray_a');

    trayIcons()[0].click();
    document.querySelector('#nova-tray-menu .tray-menu-item').click();

    // Nothing was pushed into a closed app; the app is opened instead.
    expect(owner.responses).toHaveLength(1);
    expect(createWindow).toHaveBeenCalledWith(app.id);
    expect(HostServices.trayPendingActions.get(app.id)).toEqual([{ trayId: 'tray_com_example_tray2', actionId: 'compose' }]);

    // The app comes up: the queued choice is the first thing it hears.
    const relaunched = openWindow('sandbox_tray_b', app.id);
    expect(HostServices.flushPendingTrayActions(app, relaunched.webview, relaunched.sandbox)).toBe(1);
    expect(relaunched.responses).toEqual([
      expect.objectContaining({ type: 'nova:tray:action:response', result: { trayId: 'tray_com_example_tray2', actionId: 'compose' } }),
    ]);
    expect(HostServices.trayPendingActions.has(app.id)).toBe(false);
    // From now on clicks go straight to the live window again, no relaunch.
    trayIcons()[0].click();
    document.querySelector('#nova-tray-menu .tray-menu-item').click();
    expect(relaunched.responses).toHaveLength(2);
    expect(createWindow).toHaveBeenCalledTimes(1);
  });

  it('a relaunched app takes its existing icon over instead of being refused, and a second open window still is', async () => {
    const first = openWindow('sandbox_tray_a', app.id);
    await call('nova:tray:create', { tooltip: 'one' }, app, first.webview, first.sandbox);
    HostServices.teardownSandbox(first.sandbox);
    activeSandboxes.delete('sandbox_tray_a');

    const second = openWindow('sandbox_tray_b', app.id);
    await call('nova:tray:create', { tooltip: 'two' }, app, second.webview, second.sandbox);
    expect(second.responses[0].result).toEqual({ success: true, trayId: 'tray_com_example_tray2' });
    expect(trayIcons()).toHaveLength(1);
    expect(trayIcons()[0].getAttribute('aria-label')).toBe('two');

    const third = openWindow('sandbox_tray_c', app.id);
    await call('nova:tray:create', { tooltip: 'three' }, app, third.webview, third.sandbox);
    expect(third.responses[0].error.code).toBe('RESOURCE_LIMIT');
    expect(trayIcons()).toHaveLength(1);
  });

  it('shows the app\'s own icon in a tile, never a bare system glyph that could pass for the notification bell', async () => {
    vi.stubGlobal('svgIcon', (name, size) => `<svg data-icon="${name}" width="${size}"></svg>`);
    vi.stubGlobal('OS', { apps: { [app.id]: { ...app, icon: 'lock' } } });
    const { sandbox, webview } = openWindow('sandbox_tray_a', app.id);
    await call('nova:tray:create', { tooltip: 'one' }, app, webview, sandbox);
    const icon = trayIcons()[0];
    const glyph = icon.querySelector('.nova-app-tray-glyph');
    expect(glyph).not.toBeNull();
    expect(glyph.getAttribute('aria-hidden')).toBe('true');
    // Default: the app's own icon.
    expect(glyph.innerHTML).toContain('data-icon="lock"');
    expect(glyph.innerHTML).not.toContain('data-icon="bell"');

    // An explicitly requested glyph is honoured, but only inside the app
    // tile, so it still reads as "this app", not as the system bell.
    await call('nova:tray:update', { icon: 'bell' }, app, webview, sandbox);
    expect(trayIcons()[0].querySelector('.nova-app-tray-glyph').innerHTML).toContain('data-icon="bell"');
    expect(trayIcons()[0].classList.contains('nova-app-tray-icon')).toBe(true);

    // An app without any icon gets its initial instead of a system glyph.
    vi.stubGlobal('OS', { apps: { [app.id]: { ...app, icon: undefined } } });
    await call('nova:tray:update', { icon: 'nope-not-allowed' }, app, webview, sandbox);
    expect(trayIcons()[0].querySelector('.nova-app-tray-glyph').textContent).toBe('T');
  });

  it('brings persisted icons back after a restart, and drops the ones whose app is gone', async () => {
    vi.stubGlobal('OS', { apps: { [app.id]: { ...app }, 'com.example.gone': { id: 'com.example.gone', name: 'Gone' } } });
    const owner = openWindow('sandbox_tray_a', app.id);
    const gone = openWindow('sandbox_tray_gone', 'com.example.gone');
    const goneApp = { id: 'com.example.gone', name: 'Gone' };
    await call('nova:tray:create', { tooltip: 'one', menu: [{ id: 'go', label: 'Go' }] }, app, owner.webview, owner.sandbox);
    await call('nova:tray:create', { tooltip: 'gone' }, goneApp, gone.webview, gone.sandbox);

    // A restart: nothing is live any more, only what was persisted.
    HostServices.trayRegistry.get(app.id).el.remove();
    HostServices.trayRegistry.get(goneApp.id).el.remove();
    HostServices.trayRegistry.clear();
    activeSandboxes.clear();
    vi.stubGlobal('OS', { apps: { [app.id]: { ...app } } }); // the other app was uninstalled meanwhile
    expect(trayIcons()).toHaveLength(0);

    HostServices.restoreTrayIcons();
    expect(trayIcons()).toHaveLength(1);
    expect(trayIcons()[0].getAttribute('aria-label')).toBe('one');
    expect(HostServices.trayRegistry.get(app.id).sandboxId).toBeNull();

    // Restoring twice never doubles an icon.
    HostServices.restoreTrayIcons();
    expect(trayIcons()).toHaveLength(1);

    // A menu on the restored icon opens the closed app.
    const createWindow = vi.fn();
    vi.stubGlobal('WM', { createWindow });
    trayIcons()[0].click();
    document.querySelector('#nova-tray-menu .tray-menu-item').click();
    expect(createWindow).toHaveBeenCalledWith(app.id);
  });

  it('still denies every tray call without system:tray', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const { sandbox, webview, responses } = openWindow('sandbox_tray_a', app.id);
    await call('nova:tray:create', { tooltip: 'x' }, app, webview, sandbox);
    await call('nova:tray:update', { tooltip: 'x' }, app, webview, sandbox);
    await call('nova:tray:remove', {}, app, webview, sandbox);
    for (const response of responses) {
      expect(response.error.code).toBe('PERMISSION_DENIED');
    }
    expect(trayIcons()).toHaveLength(0);
  });
});
