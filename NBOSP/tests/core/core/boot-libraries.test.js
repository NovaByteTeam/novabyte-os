// @vitest-environment happy-dom
import { describe, expect, it, beforeEach, beforeAll, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LibraryPackage = require('../../../js/platform/core/library-package.js').LibraryPackage;

const BOOT_LIBRARY_IDS = [
  'os.boot-state', 'os.shell-clock', 'os.system-recovery', 'os.autostart',
  'os.home-launch', 'os.revocation-recovery', 'os.system-app-reconciliation',
  'os.installed-app-loading', 'os.boot-orchestrator',
];

// The tag order index.html installs: boot-state first, providers, then the
// orchestrator (which const-binds the provider globals at ITS load time) —
// plus the runtime dependencies boot() itself resolves (worker payloads +
// factory, the FS facade, ids, date-time formatting for the clock).
const BOOT_ENTRY_ORDER = [
  'os.worker-filesystem/worker-filesystem.js',
  'os.worker-search/worker-search.js',
  'os.worker-crypto/worker-crypto.js',
  'os.worker-factory/worker-factory.js',
  'os.ids/ids.js',
  'os.date-time-format/date-time-format.js',
  'os.fs-memory-tree/memory-tree.js',
  'os.fs-search/search.js',
  'os.boot-state/boot-state.js',
  'os.shell-clock/shell-clock.js',
  'os.system-recovery/system-recovery.js',
  'os.autostart/autostart.js',
  'os.home-launch/home-launch.js',
  'os.revocation-recovery/revocation-recovery.js',
  'os.system-app-reconciliation/system-app-reconciliation.js',
  'os.installed-app-loading/installed-app-loading.js',
  'os.boot-orchestrator/boot-orchestrator.js',
];

function installBootStubs() {
  const order = [];
  globalThis.__bootOrder = order;
  globalThis.OS = {
    settings: {
      volatile: false,
      _map: new Map(),
      get(key) { return this._map.get(key); },
      set(key, value) { this._map.set(key, value); },
      async load() { order.push('settings:load'); },
      applySafeModeDefaults() { order.push('settings:safe-mode-defaults'); },
    },
    events: { on() {}, emit() {} },
    workers: {},
    apps: {},
    version: '3.0.2',
    logger: { log() {} },
    _safeModeActive: false,
  };
  globalThis.WM = {
    init: () => order.push('wm:init'),
    updateTaskbar: () => {},
    attachTaskbar: () => {},
    createWindow: () => {},
  };
  globalThis.renderDesktopIcons = () => order.push('render:desktop-icons');
  globalThis.renderLaunchpad = () => {};
  globalThis.updateNotificationBadge = () => order.push('badge');
  globalThis.EventLog = { log() {} };
  globalThis.applyTheme = () => order.push('theme');
  globalThis.DefaultApps = { getDefault: () => null, getAppsForCategory: () => [], setDefault: () => {} };
  // A fake worker factory: the payloads are installed by the os.worker-*
  // entries; boot() only needs the call()/terminate() surface to resolve.
  globalThis.createWorker = () => ({ call: async () => ({}), terminate() {} });
}

describe('boot split libraries — manifests', () => {
  it('ships one valid manifest per split library (validated like the builder)', async () => {
    for (const id of BOOT_LIBRARY_IDS) {
      const manifest = JSON.parse(await readFile(`js/libraries/${id}/manifest.json`, 'utf8'));
      const entry = await readFile(`js/libraries/${id}/${manifest.entry}`);
      const files = { [manifest.entry]: entry.toString('base64') };
      expect(manifest.id).toBe(id);
      expect(manifest.version).toBe('3.0.2');
      expect(manifest.kind).toBe('library');
      expect(manifest.api).toBe(1);
      expect(manifest.systemOnly).toBe(true);
      expect(LibraryPackage.validateLibraryManifest(manifest, files), id).toEqual([]);
    }
  });

  it('declares the provider dependencies explicitly in uses', async () => {
    const usesOf = async id => (JSON.parse(await readFile(`js/libraries/${id}/manifest.json`, 'utf8'))).uses.map(u => u.id);
    expect(await usesOf('os.boot-orchestrator')).toEqual(expect.arrayContaining([
      'os.boot-state', 'os.home-launch', 'os.system-app-reconciliation',
      'os.installed-app-loading', 'os.autostart', 'os.system-recovery', 'os.shell-clock',
    ]));
    expect(await usesOf('os.installed-app-loading')).toEqual(expect.arrayContaining(['os.boot-state', 'os.revocation-recovery']));
    expect(await usesOf('os.home-launch')).toEqual(['os.boot-state']);
    expect(await usesOf('os.system-recovery')).toEqual(['os.boot-state']);
    expect(await usesOf('os.shell-clock')).toEqual(['os.date-time-format']);
  });
});

describe('boot split libraries — composed boot() (integration)', () => {
  // Load the whole group once, in index.html tag order, before any test.
  beforeAll(async () => {
    for (const [id] of [['boot-screen'], ['desktop'], ['taskbar'], ['tray-time'], ['tray-date'],
      ['boot-version-pill'], ['safe-mode-banner'], ['launcher-root'], ['wallpaper']]) {
      if (!document.getElementById(id)) {
        const el = document.createElement('div');
        el.id = id;
        document.body.appendChild(el);
      }
    }
    installBootStubs();
    for (const entry of BOOT_ENTRY_ORDER) {
      await import(`../../../js/libraries/${entry}`);
    }
  });

  beforeEach(() => {
    document.body.classList.remove('os-booted');
    if (window.Boot) {
      window.Boot._dom = null;
      window.Boot._registry = null;
    }
    installBootStubs();
  });

  it('installs window.boot / window.Boot and the provider globals', () => {
    expect(typeof window.boot).toBe('function');
    expect(typeof window.Boot).toBe('object');
    expect(typeof window.BootState).toBe('object');
    expect(typeof window.BootStorage).toBe('object');
    expect(typeof window.startShellClock).toBe('function');
    expect(typeof window.startConfiguredHomeApp).toBe('function');
    expect(typeof window.reconcileBundledNovaApps).toBe('function');
    expect(typeof window.loadInstalledNovaApps).toBe('function');
    expect(typeof window.launchAutostartApps).toBe('function');
    expect(typeof window.scanForRevokedApps).toBe('function');
    expect(typeof window.triggerRecovery).toBe('function');
    expect(typeof window.consumeSafeModeFile).toBe('function');
  });

  it('runs the full boot() procedure and reaches os-booted', async () => {
    await window.boot();
    expect(document.body.classList.contains('os-booted')).toBe(true);
    // markBootSuccess cleared the watchdog + attempts flags on the way.
    expect(window.BootState.flag('forceRecovery')).toBe(false);
    // boot() froze the hook registries at the end.
    expect(() => window.Boot.hooks.before.push(() => {})).toThrow();
  });

  it('boot() drives the ordered stages in the flat file\'s sequence', async () => {
    await window.boot();
    const order = globalThis.__bootOrder;
    const settingsAt = order.indexOf('settings:load');
    const wmAt = order.indexOf('wm:init');
    const themeAt = order.indexOf('theme');
    expect(settingsAt).toBeGreaterThan(-1);
    expect(themeAt).toBeGreaterThan(settingsAt);
    expect(wmAt).toBeGreaterThan(themeAt);
    expect(order.indexOf('render:desktop-icons')).toBeGreaterThan(wmAt);
  });

  it('boot() wires the per-account desktop helpers onto Boot', async () => {
    await window.boot();
    expect(typeof window.Boot.launchAutostartApps).toBe('function');
    expect(typeof window.Boot.resumeAutostartAfterUnlock).toBe('function');
    expect(typeof window.Boot.startConfiguredHomeApp).toBe('function');
    expect(typeof window.Boot.reloadUserNovaApps).toBe('function');
  });

  it('startShellClock writes the taskbar clock (os.shell-clock)', () => {
    document.getElementById('tray-time').textContent = '';
    window.Boot._cacheDom();
    window.startShellClock();
    expect(document.getElementById('tray-time').textContent).not.toBe('');
    expect(document.getElementById('tray-date').textContent).not.toBe('');
  });

  it('the boot-time syntax-error listener routes to recovery (os.system-recovery)', () => {
    document.body.classList.remove('os-booted');
    const before = window.BootState.attempts().length;
    const event = new window.ErrorEvent('error', { message: 'SyntaxError: Unexpected token }' });
    window.dispatchEvent(event);
    expect(window.BootState.attempts().length).toBeGreaterThan(before);
  });
});
