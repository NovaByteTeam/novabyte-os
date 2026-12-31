import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — nova:display:getAll must report the real work area
// and the real primary, using NW.js's own Screen fields (scaleFactor,
// work_area, bounds). nw.Screen.screens is a getter over Chromium's
// GetAllDisplays(), which is ordered by display id, not by role.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const app = { id: 'com.example.displays', name: 'Displays' };

function nwScreen(screens) {
  // Each read of nw.Screen.screens is a fresh native call, as in NW.js.
  vi.stubGlobal('nw', { Screen: Object.defineProperty({}, 'screens', { get: () => screens }) });
}

async function displays() {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId: 'sandbox_display', appId: app.id, unit: null, webview };
  await AppSandbox._internal.handleAPICall('nova:display:getAll', {}, 'display:1', app, webview, sandbox);
  return responses[0].result.displays;
}

const screenAt = (x, y, width, height, extra = {}) => ({
  id: x, scaleFactor: 1, isBuiltIn: false, rotation: 0, touchSupport: 0,
  bounds: { x, y, width, height }, work_area: { x, y, width, height }, ...extra,
});

afterEach(() => {
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
});

describe('nova:display:getAll', () => {
  it('reads scaleFactor and work_area from NW.js screen entries', async () => {
    nwScreen([screenAt(0, 0, 1920, 1080, { scaleFactor: 1.25, work_area: { x: 0, y: 24, width: 1920, height: 1056 } })]);
    vi.stubGlobal('WM', { getWorkArea: () => ({ left: 0, top: 0, right: 1920, bottom: 1048, width: 1920, height: 1048 }) });

    const list = await displays();

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: 'display-0', index: 0, x: 0, y: 0, width: 1920, height: 1080, scaleFactor: 1.25, isPrimary: true,
    });
  });

  it('reports the window manager\'s usable area as the work area on the single screen', async () => {
    nwScreen([screenAt(0, 0, 1920, 1080)]);
    vi.stubGlobal('WM', { getWorkArea: () => ({ left: 0, top: 0, right: 1920, bottom: 1048, width: 1920, height: 1048, taskbarHidden: false }) });

    const list = await displays();

    expect(list[0].workArea).toEqual({ x: 0, y: 0, width: 1920, height: 1048 });
  });

  it('keeps NW.js\'s work_area per display and falls back to the bounds without the window manager', async () => {
    nwScreen([screenAt(0, 0, 1920, 1080, { work_area: { x: 0, y: 0, width: 1920, height: 1000 } })]);
    const list = await displays();
    expect(list[0].workArea).toEqual({ x: 0, y: 0, width: 1920, height: 1000 });

    nwScreen([{ id: 3, scaleFactor: 2, bounds: { x: 0, y: 0, width: 2560, height: 1440 }, work_area: { x: 0, y: 0, width: 2560, height: 1400 } }]);
    const [{ workArea }] = await displays();
    expect(workArea).toEqual({ x: 0, y: 0, width: 2560, height: 1400 });
  });

  it('marks the display at the arrangement origin as primary, not the first entry', async () => {
    nwScreen([screenAt(-1920, 0, 1920, 1080), screenAt(0, 0, 2560, 1440)]);
    vi.stubGlobal('WM', { getWorkArea: vi.fn() });

    const list = await displays();

    expect(list.map(display => display.isPrimary)).toEqual([false, true]);
    expect(list[0]).toMatchObject({ id: 'display-0', index: 0, x: -1920, y: 0, width: 1920, height: 1080 });
    // Several screens: the window manager's area belongs to one of them only.
    expect(WM.getWorkArea).not.toHaveBeenCalled();
    expect(list[1]).toMatchObject({ id: 'display-1', index: 1, workArea: { x: 0, y: 0, width: 2560, height: 1440 } });
  });

  it('falls back to the virtual screen with the window manager area, or the bounds without it', async () => {
    vi.stubGlobal('screen', { width: 1280, height: 720 });
    vi.stubGlobal('WM', { getWorkArea: () => ({ left: 0, top: 0, right: 1280, bottom: 680, width: 1280, height: 680 }) });
    globalThis.devicePixelRatio = 1.5;
    try {
      const list = await displays();
      expect(list).toEqual([{
        id: 'display-0', index: 0, x: 0, y: 0, width: 1280, height: 720, scaleFactor: 1.5, isPrimary: true,
        workArea: { x: 0, y: 0, width: 1280, height: 680 },
      }]);
    } finally {
      delete globalThis.devicePixelRatio;
    }

    vi.stubGlobal('WM', {});
    const [only] = await displays();
    expect(only.workArea).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
  });
});
