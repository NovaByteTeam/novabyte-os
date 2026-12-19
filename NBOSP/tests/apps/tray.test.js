// tests/apps/tray.test.js — service app: tray flyouts (wifi, volume, calendar, battery).
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resetTestStorage } from '../setup.js';
import { loadServiceApp, settle } from '../helpers/app-harness.js';

const TRAY_MARKUP = `
  <span id="tray-wifi"></span>
  <button id="tray-volume"></button>
  <div id="volume-popup"></div>
  <nova-slider id="volume-slider" class="volume-slider" min="0" max="100" value="80"></nova-slider>
  <span id="volume-value"></span>
  <span id="tray-clock"></span>
  <div id="calendar-popup">
    <div id="calendar-popup-title"></div>
    <div id="calendar-popup-weekdays"></div>
    <div id="calendar-popup-grid"></div>
    <button id="calendar-popup-prev"></button>
    <button id="calendar-popup-next"></button>
  </div>
  <span id="tray-battery"></span>
  <button id="tray-power" aria-expanded="false"></button>
  <div id="power-menu">
    <button role="menuitem" data-power-action="logoff">Log off</button>
    <div data-power-separator></div>
    <button role="menuitem" data-power-action="restart">Restart</button>
    <button role="menuitem" data-power-action="poweroff">Power off</button>
  </div>`;

// The kit is an ES module whose only module syntax is the trailing export;
// strip it so the classic-script eval registers the elements (nova-slider,
// nova-toggle) before the service runs — the calculator nova treatment.
async function installKit(window) {
  const kitSource = await readFile(new URL('../../js/libraries/os.nova-ui/nova-ui.js', import.meta.url), 'utf8');
  window.eval(kitSource.replace(/\nexport \{[^}]*\};?\s*$/, ''));
}

// The tray wires its DOM listeners while service.js is being evaluated (it
// grabs #tray-* elements at the top of the script), so the harness's
// load-then-use order can't provide the markup in time. We therefore load with
// scripts: [] (stubs still installed), populate the real jsdom document, and
// eval the service script manually — the same mechanism the host uses, just
// with the shell markup present.
async function loadTray({ osOverrides = {}, NovaByteSystem, navigatorExtras, globals = {} } = {}) {
  const os = {
    volume: 0,
    events: { emit: (...a) => emitted.push(a) },
    windows: new Map(),
    ...osOverrides,
  };
  const emitted = [];
  const { dom, window, document } = await loadServiceApp('tray', {
    scripts: [],
    stubs: { extra: { OS: os, ...(NovaByteSystem ? { NovaByteSystem } : {}), ...globals } },
  });
  await installKit(window);
  document.body.innerHTML = TRAY_MARKUP;
  for (const [key, value] of Object.entries(navigatorExtras ?? {})) {
    Object.defineProperty(window.navigator, key, { value, configurable: true });
  }
  window.eval(await readFile(new URL('../../js/apps/tray/service.js', import.meta.url), 'utf8'));
  return { dom, window, document, os, emitted };
}

describe('TrayService service (js/apps/tray)', () => {
  beforeEach(() => resetTestStorage());

  it('attaches a frozen TrayService that mirrors OS.applyVolumeToWebviews', async () => {
    const { window, os } = await loadTray();
    const svc = window.TrayService;
    expect(svc).toBeTruthy();
    expect(Object.isFrozen(svc)).toBe(true);
    expect(Object.keys(svc)).toEqual(['applyVolumeToWebviews', 'applySavedVolume']);
    expect(svc.applyVolumeToWebviews).toBe(os.applyVolumeToWebviews); // same function, defined by the volume section
    expect(typeof svc.applyVolumeToWebviews).toBe('function');
    // Session-manager hook: per-user volume restore on user switch.
    expect(typeof svc.applySavedVolume).toBe('function');
  });

  it('volume slider: updates OS volume, label, emits os:volumeChanged and pushes to webviews', async () => {
    const webview = { executeScript: (args) => webview.calls.push(args) };
    webview.calls = [];
    const otherWebview = { executeScript: () => { throw new Error('should not be touched'); } };
    const { window, document, os, emitted } = await loadTray({
      osOverrides: {
        windows: new Map([
          ['w1', { appId: 'com.nbosp.browser', element: { querySelectorAll: (sel) => (sel === 'webview' ? [webview] : []) } }],
          ['w2', { appId: 'com.nbosp.notes', element: { querySelectorAll: () => [otherWebview] } }],
        ]),
      },
    });

    const slider = document.getElementById('volume-slider');
    // The user path: the kit's inner range input, whose input event the
    // slider re-dispatches from the host.
    const input = slider.querySelector('input');
    input.value = '37';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));

    expect(os.volume).toBe(37);
    // The kit keeps the filled track in sync; the host carries no
    // --volume-level variable any more.
    expect(slider.style.getPropertyValue('--nova-slider-progress')).toBe('37%');
    expect(document.getElementById('volume-value').textContent).toBe('37%');
    expect(emitted).toContainEqual(['os:volumeChanged', { volume: 37 }]);
    expect(emitted).toContainEqual(['system:volumeChanged', { volume: 37 }]);
    expect(webview.calls).toHaveLength(1);
    // the injected script JSON-encodes the clamped volume — never raw concatenation
    expect(webview.calls[0].code).toContain('var v=0.37;');
  });

  it('applyVolumeToWebviews: clamps out-of-range values, ignores NaN, targets single webview', async () => {
    const webview = { executeScript: (args) => webview.calls.push(args.code) };
    webview.calls = [];
    const target = { executeScript: (args) => target.calls.push(args.code) };
    target.calls = [];
    const { window } = await loadTray({
      osOverrides: {
        windows: new Map([['w1', { appId: 'com.nbosp.browser', element: { querySelectorAll: () => [webview] } }]]),
      },
    });
    const apply = window.TrayService.applyVolumeToWebviews;

    apply(150);
    expect(webview.calls.at(-1)).toContain('var v=1;');
    apply(-5);
    expect(webview.calls.at(-1)).toContain('var v=0;');
    apply(Number.NaN);
    expect(webview.calls).toHaveLength(2); // NaN ignored

    apply(55, target);
    expect(target.calls).toEqual([expect.stringContaining('var v=0.55;')]);
    expect(webview.calls).toHaveLength(2); // broadcast not re-sent
  });

  it('init: restores the persisted volume onto OS.volume and the slider', async () => {
    const { document, os } = await loadTray({
      osOverrides: { settings: { get: (key) => (key === 'volume' ? 42 : undefined), set: vi.fn() } },
    });
    expect(os.volume).toBe(42);
    expect(document.getElementById('volume-slider').value).toBe('42');
    // The programmatic restore keeps the kit's filled track in sync too.
    expect(document.getElementById('volume-slider').style.getPropertyValue('--nova-slider-progress')).toBe('42%');
    expect(document.getElementById('volume-value').textContent).toBe('42%');
  });

  it('slider input: persists the final volume through OS.settings.set after the debounce', async () => {
    const set = vi.fn();
    const { window, document } = await loadTray({
      osOverrides: { settings: { get: () => 80, set } },
    });
    const slider = document.getElementById('volume-slider');
    const input = slider.querySelector('input');
    input.value = '37';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.value = '64';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(set).not.toHaveBeenCalled(); // still inside the 500ms debounce window
    await new Promise((resolve) => setTimeout(resolve, 550));
    expect(set).toHaveBeenCalledTimes(1); // one trailing-edge commit of the final value
    expect(set).toHaveBeenCalledWith('volume', 64);
  });

  it('applySavedVolume: clamps the persisted volume, updates OS.volume/slider/webviews and emits os:volumeChanged', async () => {
    const webview = { executeScript: (args) => webview.calls.push(args.code) };
    webview.calls = [];
    const { window, document, os, emitted } = await loadTray({
      osOverrides: {
        settings: { get: (key) => (key === 'volume' ? 137 : undefined), set: vi.fn() },
        windows: new Map([
          ['w1', { appId: 'com.nbosp.browser', element: { querySelectorAll: (sel) => (sel === 'webview' ? [webview] : []) } }],
        ]),
      },
    });

    const applied = window.TrayService.applySavedVolume();
    expect(applied).toBe(100); // clamped to 0-100
    expect(os.volume).toBe(100);
    expect(document.getElementById('volume-slider').value).toBe('100');
    expect(document.getElementById('volume-slider').style.getPropertyValue('--nova-slider-progress')).toBe('100%');
    expect(document.getElementById('volume-value').textContent).toBe('100%');
    expect(webview.calls.at(-1)).toContain('var v=1;');
    expect(emitted).toContainEqual(['os:volumeChanged', { volume: 100 }]);
    expect(emitted).toContainEqual(['system:volumeChanged', { volume: 100 }]);
  });

  it('mirrors external settings:changed volume writes and ignores its own echo', async () => {
    const emitted = [];
    const listeners = [];
    const { window, document, os } = await loadTray({
      osOverrides: {
        settings: { get: () => 80, set: vi.fn() },
        events: {
          emit: (...a) => emitted.push(a),
          on: (name, fn) => { if (name === 'settings:changed') listeners.push(fn); },
        },
      },
    });
    const slider = document.getElementById('volume-slider');
    expect(listeners).toHaveLength(1); // exactly one settings:changed subscription

    // External write (e.g. the Music app): volume mirrored everywhere.
    listeners[0]({ key: 'volume', value: 25 });
    expect(os.volume).toBe(25);
    expect(slider.value).toBe('25');
    expect(slider.style.getPropertyValue('--nova-slider-progress')).toBe('25%');
    expect(document.getElementById('volume-value').textContent).toBe('25%');
    expect(emitted).toContainEqual(['os:volumeChanged', { volume: 25 }]);
    expect(emitted).toContainEqual(['system:volumeChanged', { volume: 25 }]);

    // Unrelated keys are ignored.
    const count = emitted.length;
    listeners[0]({ key: 'theme', value: 'nova-dark' });
    expect(emitted.length).toBe(count);

    // An echo of our own write (value equal to OS.volume) is skipped — no loop.
    listeners[0]({ key: 'volume', value: 25 });
    expect(emitted.length).toBe(count);
    expect(os.volume).toBe(25);
  });

  it('volume popup: button toggles it, outside click closes it, right-click pins it', async () => {
    const { window, document } = await loadTray();
    const btn = document.getElementById('tray-volume');
    const popup = document.getElementById('volume-popup');

    btn.click();
    expect(popup.classList.contains('active')).toBe(true);
    document.body.click(); // not pinned -> closes
    expect(popup.classList.contains('active')).toBe(false);

    btn.click();
    btn.dispatchEvent(new window.MouseEvent('contextmenu', { cancelable: true })); // pin
    document.body.click();
    expect(popup.classList.contains('active')).toBe(true); // pinned stays open
    btn.dispatchEvent(new window.MouseEvent('contextmenu', { cancelable: true })); // unpin
    document.body.click();
    expect(popup.classList.contains('active')).toBe(false);
  });

  it('calendar popup: opens on today, renders a 42-cell Monday-first grid with today highlighted', async () => {
    const { window, document } = await loadTray();
    const today = new Date();
    const fmt = (d, opts) => d.toLocaleDateString([], opts);

    document.getElementById('tray-clock').click();
    const popup = document.getElementById('calendar-popup');
    expect(popup.classList.contains('active')).toBe(true);
    expect(document.getElementById('calendar-popup-title').textContent).toBe(
      fmt(new Date(today.getFullYear(), today.getMonth(), 1), { month: 'long', year: 'numeric' }));

    const weekdayLabels = [...document.getElementById('calendar-popup-weekdays').children].map((s) => s.textContent);
    expect(weekdayLabels).toHaveLength(7);
    expect(weekdayLabels[0]).toBe(fmt(new Date(1970, 0, 5), { weekday: 'short' })); // a Monday

    const cells = [...document.getElementById('calendar-popup-grid').children];
    expect(cells).toHaveLength(42); // always padded to 6 rows
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    const leading = (first.getDay() + 6) % 7;
    expect(cells[leading].textContent).toBe('1'); // day 1 sits under the right weekday
    expect(cells[leading - 1].classList.contains('is-outside-month')).toBe(true);
    const todayCell = cells.find((c) => c.classList.contains('is-today'));
    expect(todayCell.textContent).toBe(String(today.getDate()));
  });

  it('calendar popup: prev/next navigate months and roll over year boundaries', async () => {
    const { window, document } = await loadTray();
    const today = new Date();
    const fmt = (d) => d.toLocaleDateString([], { month: 'long', year: 'numeric' });

    document.getElementById('tray-clock').click();
    document.getElementById('calendar-popup-next').click();
    expect(document.getElementById('calendar-popup-title').textContent).toBe(
      fmt(new Date(today.getFullYear(), today.getMonth() + 1, 1)));

    // walk back 2 -> previous month; crossing into the previous year rolls over
    document.getElementById('calendar-popup-prev').click();
    document.getElementById('calendar-popup-prev').click();
    expect(document.getElementById('calendar-popup-title').textContent).toBe(
      fmt(new Date(today.getFullYear(), today.getMonth() - 1, 1)));

    // no cell in another month is highlighted as today
    expect(document.getElementById('calendar-popup-grid').querySelector('.is-today')).toBe(null);
    document.body.click();
    expect(document.getElementById('calendar-popup').classList.contains('active')).toBe(false); // outside click closes
  });

  it('wifi popup: shows NetworkManager connectivity when available, toggles and dismisses', async () => {
    const { window, document } = await loadTray({
      NovaByteSystem: {
        hardware: { network: { getStatus: async () => ({ supported: true, connectivity: 'full', networkState: 'connected' }) } },
      },
    });
    const wifi = document.getElementById('tray-wifi');

    wifi.click();
    let popup = document.getElementById('wifi-popup');
    expect(popup).toBeTruthy();
    expect(popup.textContent).toContain('Network');
    await settle();
    expect(popup.textContent).toContain('Connected to the internet');

    wifi.click(); // second click on the tray icon toggles it closed
    expect(document.getElementById('wifi-popup')).toBe(null);

    wifi.click(); // reopen, then an outside click dismisses (the once-listener)
    popup = document.getElementById('wifi-popup');
    expect(popup).toBeTruthy();
    document.body.click();
    expect(document.getElementById('wifi-popup')).toBe(null);
  });

  it('wifi popup: falls back to navigator.onLine and reports getStatus failures', async () => {
    const { window, document } = await loadTray(); // no NovaByteSystem -> onLine fallback
    document.getElementById('tray-wifi').click();
    await settle();
    expect(document.getElementById('wifi-popup').textContent).toContain('Connected to network');

    const { window: w2, document: d2 } = await loadTray({
      NovaByteSystem: { hardware: { network: { getStatus: async () => ({ supported: true, connectivity: 'limited' }) } } },
    });
    d2.getElementById('tray-wifi').click();
    await settle();
    expect(d2.getElementById('wifi-popup').textContent).toContain('Connected, but no internet access');

    const { window: w3, document: d3 } = await loadTray({
      NovaByteSystem: { hardware: { network: { getStatus: async () => { throw new Error('down'); } } } },
    });
    d3.getElementById('tray-wifi').click();
    await settle();
    expect(d3.getElementById('wifi-popup').textContent).toContain('Network status unavailable');
  });

  it('battery: renders level percentage and live-updates on levelchange', async () => {
    const listeners = {};
    const battery = {
      level: 0.87,
      charging: false,
      addEventListener: (type, fn) => { listeners[type] = fn; },
      removeEventListener: () => {},
    };
    const { window, document } = await loadTray({
      navigatorExtras: { getBattery: async () => battery },
    });
    await settle();
    const btn = document.getElementById('tray-battery');
    expect(btn.textContent).toBe('87%');

    battery.level = 0.5;
    listeners.levelchange(); // live update path
    expect(btn.textContent).toBe('50%');
    expect(Object.isFrozen(window.TrayService)).toBe(true);
  });
  describe('power menu', () => {
    const linuxAccounts = (extra = {}) => ({
      process: { platform: 'linux' },
      NovaUserScope: { enabled: () => true },
      SessionManager: { logout: async () => ({ ok: true }) },
      ...extra,
    });

    // jsdom has no popover support, so drive the toggle events by hand.
    const toggle = (window, menu, type, newState) => {
      const event = Object.assign(new window.Event(type, { cancelable: true }), { newState });
      menu.dispatchEvent(event);
      return event;
    };
    const item = (document, action) => document.querySelector(`[data-power-action="${action}"]`);
    const click = async (document, action) => {
      item(document, action).click();
      await settle();
    };

    it('shows all three entries on Linux with accounts on, and syncs aria-expanded', async () => {
      const { window, document } = await loadTray({ globals: linuxAccounts() });
      const menu = document.getElementById('power-menu');

      const opening = toggle(window, menu, 'beforetoggle', 'open');
      expect(opening.defaultPrevented).toBe(false);
      expect(['logoff', 'restart', 'poweroff'].map((a) => item(document, a).hidden)).toEqual([false, false, false]);
      expect(document.querySelector('[data-power-separator]').hidden).toBe(false);

      toggle(window, menu, 'toggle', 'open');
      expect(document.getElementById('tray-power').getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(item(document, 'logoff'));
      toggle(window, menu, 'toggle', 'closed');
      expect(document.getElementById('tray-power').getAttribute('aria-expanded')).toBe('false');
    });

    it('hides restart and power off off-Linux, and refuses to open when nothing is left', async () => {
      const { window, document } = await loadTray({ globals: linuxAccounts({ process: { platform: 'win32' } }) });
      const menu = document.getElementById('power-menu');

      expect(toggle(window, menu, 'beforetoggle', 'open').defaultPrevented).toBe(false);
      expect(item(document, 'logoff').hidden).toBe(false);
      expect(item(document, 'restart').hidden).toBe(true);
      expect(item(document, 'poweroff').hidden).toBe(true);
      expect(document.querySelector('[data-power-separator]').hidden).toBe(true);

      const bare = await loadTray();
      const bareMenu = bare.document.getElementById('power-menu');
      expect(toggle(bare.window, bareMenu, 'beforetoggle', 'open').defaultPrevented).toBe(true);
    });

    it('log off signs out only after the dialog is confirmed', async () => {
      const logout = vi.fn(async () => ({ ok: true }));
      const showModal = vi.fn(async () => 'confirm');
      const { window, document } = await loadTray({
        globals: linuxAccounts({ SessionManager: { logout }, showModal }),
      });
      toggle(window, document.getElementById('power-menu'), 'beforetoggle', 'open');

      await click(document, 'logoff');
      expect(showModal.mock.calls[0][0]).toBe('Log off?');
      expect(logout).toHaveBeenCalledTimes(1);

      showModal.mockResolvedValueOnce('cancel');
      await click(document, 'logoff');
      expect(logout).toHaveBeenCalledTimes(1);
    });

    it('restart and power off call the system power API after confirming', async () => {
      const power = { restart: vi.fn(async () => {}), powerOff: vi.fn(async () => {}) };
      const { window, document } = await loadTray({
        NovaByteSystem: { hardware: { power } },
        globals: linuxAccounts({ showModal: async () => 'confirm' }),
      });
      toggle(window, document.getElementById('power-menu'), 'beforetoggle', 'open');

      await click(document, 'restart');
      expect(power.restart).toHaveBeenCalledTimes(1);
      expect(power.powerOff).not.toHaveBeenCalled();
      await click(document, 'poweroff');
      expect(power.powerOff).toHaveBeenCalledTimes(1);
    });

    it('does nothing without a confirmation dialog, and reports a failed action', async () => {
      const power = { restart: vi.fn(async () => {}) };
      const noDialog = await loadTray({
        NovaByteSystem: { hardware: { power } },
        globals: linuxAccounts(),
      });
      toggle(noDialog.window, noDialog.document.getElementById('power-menu'), 'beforetoggle', 'open');
      await click(noDialog.document, 'restart');
      expect(power.restart).not.toHaveBeenCalled();

      const show = vi.fn();
      const failing = await loadTray({
        globals: linuxAccounts({ showModal: async () => 'confirm', Notify: { show } }),
      });
      toggle(failing.window, failing.document.getElementById('power-menu'), 'beforetoggle', 'open');
      await click(failing.document, 'poweroff'); // no power API on this system
      expect(show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Power off failed', type: 'error' }));
    });

    it('arrow keys, Home and End move focus between visible entries', async () => {
      const { window, document } = await loadTray({ globals: linuxAccounts() });
      const menu = document.getElementById('power-menu');
      toggle(window, menu, 'beforetoggle', 'open');
      item(document, 'logoff').focus();

      const press = (key) => menu.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      press('ArrowDown');
      expect(document.activeElement).toBe(item(document, 'restart'));
      press('End');
      expect(document.activeElement).toBe(item(document, 'poweroff'));
      press('ArrowDown'); // wraps
      expect(document.activeElement).toBe(item(document, 'logoff'));
      press('ArrowUp'); // wraps back
      expect(document.activeElement).toBe(item(document, 'poweroff'));
    });
  });
});
