import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// App-facing API audit — one active geolocation watch per app, across windows.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;
const app = { id: 'com.example.geo', name: 'Geo' };

function openWindow(sandboxId, appId = app.id) {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId, appId, unit: null, webview };
  activeSandboxes.set(sandboxId, sandbox);
  return { sandbox, webview, responses };
}

async function call(channel, payload, webview, sandbox, caller = app) {
  await AppSandbox._internal.handleAPICall(channel, payload, `${channel}:1`, caller, webview, sandbox);
}

beforeEach(() => {
  HostServices._resetState();
  vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
});

afterEach(() => {
  HostServices._resetState();
  vi.unstubAllGlobals();
  activeSandboxes.clear();
});

describe('device:geolocation:watch across two windows', () => {
  it('allows one watch per app and routes it to the window that started it', async () => {
    const a = openWindow('sandbox_geo_a');
    const b = openWindow('sandbox_geo_b');
    await call('nova:device:geolocation:watch', { options: { intervalMs: 60000 } }, a.webview, a.sandbox);
    await call('nova:device:geolocation:watch', {}, b.webview, b.sandbox);
    expect(a.responses[0].result).toMatchObject({ success: true });
    expect(b.responses[0].error).toMatchObject({ code: 'RESOURCE_LIMIT', message: 'An app may have at most 1 active geolocation watch' });

    // Another app is unaffected.
    const other = openWindow('sandbox_other', 'com.example.other');
    await call('nova:device:geolocation:watch', { options: { intervalMs: 60000 } }, other.webview, other.sandbox, { id: 'com.example.other' });
    expect(other.responses[0].result.success).toBe(true);
  });

  it('lets any window of the app stop its watch, then a window may start a new one', async () => {
    const a = openWindow('sandbox_geo_a');
    const b = openWindow('sandbox_geo_b');
    await call('nova:device:geolocation:watch', { options: { intervalMs: 60000 } }, a.webview, a.sandbox);

    await call('nova:device:geolocation:unwatch', { watchId: 'gw_bogus' }, b.webview, b.sandbox);
    expect(b.responses[0].result).toEqual({ success: true, cleared: false });

    await call('nova:device:geolocation:unwatch', {}, b.webview, b.sandbox);
    expect(b.responses[1].result).toEqual({ success: true, cleared: true });

    await call('nova:device:geolocation:watch', { options: { intervalMs: 60000 } }, b.webview, b.sandbox);
    expect(b.responses[2].result.success).toBe(true);

    // Closing the owning window frees the app's watch again.
    HostServices.teardownSandbox(b.sandbox);
    await call('nova:device:geolocation:watch', { options: { intervalMs: 60000 } }, a.webview, a.sandbox);
    expect(a.responses[1].result.success).toBe(true);
  });
});
