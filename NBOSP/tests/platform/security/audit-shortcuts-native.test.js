import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — a "global" shortcut is documented to fire
// machine-wide, which only nw.App.registerGlobalHotKey can deliver (the
// host DOM listener never sees keystrokes typed inside a guest webview).
// The fake below follows NW.js' own wrapper (src/resources/api_nw_shortcut.js
// and api_nw_app.js): the methods are registerGlobalHotKey /
// unregisterGlobalHotKey, and nw.Shortcut reads { key, active, failed } only
// — modifiers must be part of the `key` combination; a `modifiers` option is
// ignored, which would leave a bare key grabbed system-wide.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;

const ALIASES = {
  space: 'Space', tab: 'Tab', insert: 'Insert', delete: 'Delete', home: 'Home', end: 'End',
  pageup: 'PageUp', pagedown: 'PageDown',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
  ...'abcdefghijklmnopqrstuvwxyz'.split('').reduce((map, letter) => ({ ...map, [letter]: `Key${letter.toUpperCase()}`, [`key${letter}`]: `Key${letter.toUpperCase()}` }), {}),
  ...Array.from({ length: 10 }, (unused, d) => [`${d}`, `Digit${d}`]).reduce((map, [d, code]) => ({ ...map, [d]: code, [`digit${d}`]: code }), {}),
  ...Array.from({ length: 24 }, (unused, i) => [`f${i + 1}`, `F${i + 1}`]).reduce((map, [f, code]) => ({ ...map, [f]: code }), {}),
};
const MODIFIER = /^ctrl|alt|shift|command$/i;

function toAccelerator(key) {
  const parts = String(key).split('+');
  const modifiers = { alt: false, command: false, ctrl: false, shift: false };
  let code = ALIASES[parts.pop().toLowerCase()];
  if (!code) throw new TypeError("Invalid 'key' format.");
  for (const part of parts) {
    modifiers[part.toLowerCase()] = MODIFIER.test(part);
  }
  return { key: code, modifiers };
}

function localKey(accelerator) {
  return `${+accelerator.modifiers.alt}-${+accelerator.modifiers.command}-${+accelerator.modifiers.ctrl}-${+accelerator.modifiers.shift}-${accelerator.key}`;
}

function installNw() {
  const registry = new Map();
  const constructed = [];
  const unregistrations = [];
  const native = { accept: true };
  class Shortcut {
    constructor(option) {
      if (typeof option !== 'object') throw new TypeError('Invalid option.');
      if (!option.key) throw new TypeError("Shortcut requires 'key' to specify key combinations.");
      if (option.failed !== undefined && typeof option.failed !== 'function') throw new TypeError("'failed' must be a valid function.");
      this.active = option.active;
      this.failed = option.failed;
      this._accelerator = toAccelerator(option.key);
      constructed.push(option);
    }
  }
  const App = {
    registerGlobalHotKey: shortcut => {
      if (native.accept) registry.set(localKey(shortcut._accelerator), shortcut);
      else shortcut.failed?.(new Error('Unable to register the hotkey'));
    },
    unregisterGlobalHotKey: shortcut => {
      unregistrations.push(shortcut);
      if (!registry.delete(localKey(shortcut._accelerator))) shortcut.failed?.(new Error('Unable to unregister the hotkey'));
    },
  };
  vi.stubGlobal('nw', { App, Shortcut });
  // Press a combination as the OS would: only what NW.js actually registered fires.
  return {
    constructed, unregistrations, native,
    press: (mods, key) => registry.get(`${+mods.includes('alt')}-${+mods.includes('command')}-${+mods.includes('ctrl')}-${+mods.includes('shift')}-${key}`)?.active?.(),
    registeredCount: () => registry.size,
  };
}

function openWindow(accelerators) {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId: 'sandbox_hot', appId: 'com.example.hotkeys', unit: null, webview };
  activeSandboxes.set('sandbox_hot', sandbox);
  return { responses, webview, sandbox, app: { id: sandbox.appId, name: 'Hotkeys' } };
}

async function call(channel, payload, win) {
  await AppSandbox._internal.handleAPICall(
    channel, payload, `${channel}:1`, win.app, win.webview, win.sandbox,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  HostServices?._resetState?.();
  activeSandboxes.clear();
});

describe('nova:shortcuts:register on the NW.js runtime', () => {
  it('registers the whole accelerator with nw.App.registerGlobalHotKey so it fires machine-wide', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'system:shortcuts:global' });
    const nw = installNw();
    const win = openWindow();

    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+PageUp' }, win);

    expect(win.responses[0].result).toMatchObject({ success: true, accelerator: 'alt+ctrl+pageup' });
    // Exactly the options NW.js reads: the combination carries the modifiers.
    expect(nw.constructed).toHaveLength(1);
    expect(nw.constructed[0].key).toBe('alt+ctrl+pageup');
    expect(nw.constructed[0]).not.toHaveProperty('modifiers');
    expect(nw.registeredCount()).toBe(1);

    nw.press(['ctrl', 'alt'], 'PageUp');
    expect(win.responses[1]).toMatchObject({ type: 'nova:shortcuts:triggered:response', result: { accelerator: 'alt+ctrl+pageup' } });

    // The bare key (the pre-fix shape) was never grabbed from other apps.
    nw.press([], 'PageUp');
    expect(win.responses).toHaveLength(2);
  });

  it.each([
    'Ctrl+Shift+F5', 'Ctrl+Space', 'Shift+ArrowDown', 'Ctrl+Tab', 'Alt+Home', 'Ctrl+7', 'Ctrl+A',
  ])('hands NW.js a valid key combination for %s', async accelerator => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'system:shortcuts:global' });
    const nw = installNw();
    const win = openWindow();

    await call('nova:shortcuts:register', { accelerator }, win);

    expect(win.responses[0].result).toMatchObject({ success: true, accelerator: nw.constructed[0].key });
    expect(nw.registeredCount()).toBe(1);
  });

  it('unregister hands NW.js the same Shortcut object and the hotkey stops firing', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'system:shortcuts:global' });
    const nw = installNw();
    const win = openWindow();
    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+PageUp' }, win);
    const { shortcutId } = win.responses[0].result;

    await call('nova:shortcuts:unregister', { shortcutId }, win);

    expect(win.responses[1].result).toEqual({ success: true, removed: true });
    expect(nw.unregistrations).toHaveLength(1);
    expect(nw.registeredCount()).toBe(0);
    nw.press(['ctrl', 'alt'], 'PageUp');
    expect(win.responses).toHaveLength(2);
  });

  it('reports HOTKEY_UNAVAILABLE when the OS refuses the hotkey, and nothing stays registered', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'system:shortcuts:global' });
    const nw = installNw();
    nw.native.accept = false;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const win = openWindow();

    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+K' }, win);

    expect(win.responses[0]).toMatchObject({
      type: 'nova:shortcuts:register:response',
      error: { code: 'HOTKEY_UNAVAILABLE', message: 'The OS refused the global hotkey alt+ctrl+k; it may already be taken by another app' },
    });
    expect(win.responses[0].result).toBeNull();
    expect(nw.registeredCount()).toBe(0);
    expect(warn).toHaveBeenCalledWith('[AppSandbox]', 'Global hotkey alt+ctrl+k was not registered by the OS for com.example.hotkeys', expect.any(Error));

    // The refused entry was dropped, so a later successful registration of the
    // same accelerator is a fresh shortcut rather than a replacement of it.
    nw.native.accept = true;
    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+K' }, win);
    expect(win.responses[1].result).toMatchObject({ success: true, accelerator: 'alt+ctrl+k' });
    expect(win.responses[1].result).not.toHaveProperty('replaced');
    expect(nw.registeredCount()).toBe(1);
  });

  it('reports HOTKEY_UNAVAILABLE for a refusal NW.js delivers asynchronously', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'system:shortcuts:global' });
    const nw = installNw();
    // NW.js answers from its UI thread: the failed callback lands in a later task.
    globalThis.nw.App.registerGlobalHotKey = shortcut => {
      setTimeout(() => shortcut.failed(new Error('Unable to register the hotkey')), 20);
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const win = openWindow();

    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+J' }, win);

    expect(win.responses[0].error).toMatchObject({ code: 'HOTKEY_UNAVAILABLE' });
    expect(warn).toHaveBeenCalled();
  });

  it('reports HOTKEY_UNAVAILABLE when nw.Shortcut rejects the accelerator', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'system:shortcuts:global' });
    const nw = installNw();
    // The native layer throws synchronously on a combination it cannot parse.
    globalThis.nw.Shortcut = class { constructor() { throw new TypeError("Invalid 'key' format."); } };
    const win = openWindow();

    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+L' }, win);

    expect(win.responses[0].error).toMatchObject({ code: 'HOTKEY_UNAVAILABLE' });
    expect(nw.registeredCount()).toBe(0);
  });
});
