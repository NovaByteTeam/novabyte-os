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

  it('lets any window of the app update/remove the app icon and frees the slot on owner close', async () => {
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

    HostServices.teardownSandbox(owner.sandbox);
    expect(trayIcons()).toHaveLength(1);
    HostServices.teardownSandbox(other.sandbox);
    expect(trayIcons()).toHaveLength(0);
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
