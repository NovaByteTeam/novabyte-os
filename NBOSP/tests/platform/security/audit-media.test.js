import { describe, it, expect, vi, afterEach } from 'vitest';
import childProcess from 'node:child_process';

// App-facing API audit — the desktop-capture pickers must end in a stream.
// The facade calls getUserMedia with the picked stream id, which raises the
// generic NW 'media' request the shim's gate has to allow.
//
// The picker stubs follow Chromium's real chrome.desktopCapture contract: the
// callback is (streamId, { canRequestAudioTrack }) — no id/name list — and the
// stream id is "screen:<id>:<window>" or "window:<id>:<window>"
// (content::DesktopMediaID::ToString).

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

// Answers the picker like Chromium does and records what was asked for.
function installPicker(answer) {
  const calls = [];
  vi.stubGlobal('chrome', {
    runtime: { lastError: null },
    desktopCapture: {
      chooseDesktopMedia: (sources, done) => {
        calls.push(sources);
        done(...answer(sources));
      },
    },
  });
  return calls;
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
  vi.restoreAllMocks();
  activeSandboxes.clear();
});

describe('nova:media:getDisplayMedia / getSystemAudio', () => {
  it('lets the picked screen capture become a stream with only device:screen-capture', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:screen-capture' });
    const calls = installPicker(() => ['screen:0:0', { canRequestAudioTrack: false }]);
    const { app, responses, webview, sandbox } = openWindow('com.example.screen');
    await call('nova:media:getDisplayMedia', {}, app, webview, sandbox);
    expect(calls).toEqual([['screen', 'window']]);
    expect(responses[0].result).toEqual({
      success: true, streamId: 'screen:0:0', source: { id: 'screen:0:0', name: '', type: 'screen' },
    });

    const request = mediaRequestDecision(app);
    expect(request.allow).toHaveBeenCalledOnce();
    expect(request.deny).not.toHaveBeenCalled();
  });

  it('describes a window pick and a runtime-supplied name', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:screen-capture' });
    installPicker(() => ['window:123:0', { canRequestAudioTrack: false, name: 'Notes — Editor' }]);
    const { app, responses, webview, sandbox } = openWindow('com.example.windowpick');
    await call('nova:media:getDisplayMedia', {}, app, webview, sandbox);
    expect(responses[0].result.source).toEqual({ id: 'window:123:0', name: 'Notes — Editor', type: 'window' });
  });

  it('asks for audio only when the raw channel asks, and reports it only when the picker registered a track', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:screen-capture' });
    let shareAudio = true;
    const calls = installPicker(() => ['screen:0:0', { canRequestAudioTrack: shareAudio }]);
    const first = openWindow('com.example.audioyes');
    await call('nova:media:getDisplayMedia', { audio: true }, first.app, first.webview, first.sandbox);
    expect(calls[0]).toEqual(['screen', 'window', 'audio']);
    expect(first.responses[0].result.audio).toBe(true);

    shareAudio = false;
    const second = openWindow('com.example.audiono');
    await call('nova:media:getDisplayMedia', { audio: true }, second.app, second.webview, second.sandbox);
    expect(second.responses[0].result).not.toHaveProperty('audio');
    expect(second.responses[0].result).toMatchObject({ success: true, streamId: 'screen:0:0' });
  });

  it('lets the picked system-audio loopback become a stream with only device:audio-loopback', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:audio-loopback' });
    const calls = installPicker(() => ['screen:0:0', { canRequestAudioTrack: true }]);
    // The handler probes the sound server through child_process.execFile; a
    // host without PulseAudio/PipeWire answers UNAVAILABLE before the picker,
    // which this case is not about.
    vi.spyOn(childProcess, 'execFile').mockImplementation((_file, _args, _options, done) => done(null));
    const { app, responses, webview, sandbox } = openWindow('com.example.loopback');
    await call('nova:media:getSystemAudio', {}, app, webview, sandbox);
    // Without "audio" in the sources Chromium never registers an audio track,
    // and documents that the id must not be used to ask for one.
    expect(calls).toEqual([['screen', 'audio']]);
    expect(responses[0].result).toEqual({ success: true, streamId: 'screen:0:0', monitor: 'default' });

    const request = mediaRequestDecision(app);
    expect(request.allow).toHaveBeenCalledOnce();
  });

  it('treats a screen picked without "Share audio" as a cancelled system-audio capture', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:audio-loopback' });
    installPicker(() => ['screen:0:0', { canRequestAudioTrack: false }]);
    vi.spyOn(childProcess, 'execFile').mockImplementation((_file, _args, _options, done) => done(null));
    const { app, responses, webview, sandbox } = openWindow('com.example.noaudio');
    await call('nova:media:getSystemAudio', {}, app, webview, sandbox);
    expect(responses[0].result).toEqual({ cancelled: true });
    // No lease: the next generic media request is not loosened.
    const request = mediaRequestDecision(app);
    expect(request.deny).toHaveBeenCalledOnce();
    expect(request.allow).not.toHaveBeenCalled();
  });

  it('reports a dismissed picker as cancelled and leases nothing', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:screen-capture' });
    installPicker(() => ['', {}]);
    const { app, responses, webview, sandbox } = openWindow('com.example.dismissed');
    await call('nova:media:getDisplayMedia', {}, app, webview, sandbox);
    expect(responses[0].result).toEqual({ cancelled: true });
    const request = mediaRequestDecision(app);
    expect(request.deny).toHaveBeenCalledOnce();
    expect(request.allow).not.toHaveBeenCalled();
  });

  it('reports a refused pick as ERROR instead of a cancellation', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'device:screen-capture' });
    vi.stubGlobal('chrome', {
      runtime: { lastError: null },
      desktopCapture: {
        chooseDesktopMedia: (_sources, done) => {
          chrome.runtime.lastError = { message: 'The specified target is not active.' };
          done('', {});
        },
      },
    });
    const { app, responses, webview, sandbox } = openWindow('com.example.refused');
    await call('nova:media:getDisplayMedia', {}, app, webview, sandbox);
    expect(responses[0].error).toMatchObject({ code: 'ERROR', message: 'The specified target is not active.' });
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
    installPicker(() => ['screen:0:0', { canRequestAudioTrack: false }]);
    const { app, responses, webview, sandbox } = openWindow('com.example.revoked-capture');
    await call('nova:media:getDisplayMedia', {}, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);
    held.clear();
    const request = mediaRequestDecision(app);
    expect(request.allow).not.toHaveBeenCalled();
    expect(request.deny).toHaveBeenCalledOnce();
  });
});
