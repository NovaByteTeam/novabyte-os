import { describe, it, expect, vi, afterEach } from 'vitest';
import childProcess from 'node:child_process';


// App-facing API audit — the desktop-capture pickers must end in a stream.
// The facade calls getUserMedia with the picked stream id, which raises the
// generic NW 'media' request the shim's gate has to allow.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const activeSandboxes = AppSandbox._internal._activeSandboxes;
// Leases are keyed by app id and live for a few seconds, so each case uses
// its own app to keep them independent.
function openWindow(id) {
  const app = { id, name: 'Capture' };
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId: `sandbox_${id}`, appId: id, unit: null, webview };
  activeSandboxes.set(sandbox.sandboxId, sandbox);
  return { app, responses, webview, sandbox };
}

async function call(channel, payload, app, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(channel, payload, `${channel}:1`, app, webview, sandbox);
}

// The next getUserMedia from the guest: NW raises one generic media request.
function mediaRequestDecision(app) {
  const listeners = new Map();
  const webview = {
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: vi.fn(),
  };
  const teardown = globalThis.SandboxWebviewKit.setupPermissionRequestGate(webview, app);
  const request = { allow: vi.fn(), deny: vi.fn() };
  listeners.get('permissionrequest')({ permission: 'media', request });
  teardown();
  return request;
}

afterEach(() => {
  vi.unstubAllGlobals();
  activeSandboxes.clear();
});

describe('nova:media:getDisplayMedia / getSystemAudio', () => {
  it('lets the picked screen capture become a stream with only device:screen-capture', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:screen-capture' });
    vi.stubGlobal('chrome', {
      desktopCapture: { chooseDesktopMedia: (sources, done) => done('desktop-stream-1', [{ id: 's0', name: 'Screen 1' }]) },
    });
    const { app, responses, webview, sandbox } = openWindow('com.example.screen');
    await call('nova:media:getDisplayMedia', {}, app, webview, sandbox);
    expect(responses[0].result).toMatchObject({ success: true, streamId: 'desktop-stream-1', source: { name: 'Screen 1', type: 'screen' } });

    const request = mediaRequestDecision(app);
    expect(request.allow).toHaveBeenCalledOnce();
    expect(request.deny).not.toHaveBeenCalled();
  });

  it('lets the picked system-audio loopback become a stream with only device:audio-loopback', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:audio-loopback' });
    vi.stubGlobal('chrome', {
      desktopCapture: { chooseDesktopMedia: (sources, done) => done('audio-stream-1', [{ id: 'a0', name: 'Monitor' }]) },
    });
    // The handler probes the sound server through child_process.execFile; a
    // host without PulseAudio/PipeWire answers UNAVAILABLE before the picker,
    // which this case is not about.
    vi.spyOn(childProcess, 'execFile').mockImplementation((_file, _args, _options, done) => done(null));
    const { app, responses, webview, sandbox } = openWindow('com.example.loopback');
    await call('nova:media:getSystemAudio', {}, app, webview, sandbox);
    expect(responses[0].result).toMatchObject({ success: true, streamId: 'audio-stream-1', monitor: 'default' });

    const request = mediaRequestDecision(app);
    expect(request.allow).toHaveBeenCalledOnce();
  });

  it('does not loosen the gate for apps without the capture permission', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const { app, responses, webview, sandbox } = openWindow('com.example.nocapture');
    await call('nova:media:getDisplayMedia', {}, app, webview, sandbox);
    expect(responses[0].error.code).toBe('PERMISSION_DENIED');
    const request = mediaRequestDecision(app);
    expect(request.allow).not.toHaveBeenCalled();
    expect(request.deny).toHaveBeenCalledOnce();
  });

  it('revoking the capture permission after the pick denies the stream', async () => {
    const held = new Set(['device:screen-capture']);
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => held.has(permission) });
    vi.stubGlobal('chrome', {
      desktopCapture: { chooseDesktopMedia: (sources, done) => done('desktop-stream-2', [{ id: 's0', name: 'Screen 1' }]) },
    });
    const { app, responses, webview, sandbox } = openWindow('com.example.revoked-capture');
    await call('nova:media:getDisplayMedia', {}, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);
    held.clear();
    const request = mediaRequestDecision(app);
    expect(request.allow).not.toHaveBeenCalled();
    expect(request.deny).toHaveBeenCalledOnce();
  });
});
