'use strict';

// Localised strings — NovaI18n core engine (js/core/core/i18n.js) evaluated
// before this service script; identity fallback for stripped-down contexts.
var _t = (typeof window !== 'undefined' && typeof window._t === 'function')
  ? window._t
  : (key, vars) => key;

// TRAY — WiFi

const trayWifi = document.getElementById('tray-wifi');
if (trayWifi) {
  trayWifi.addEventListener('click', (e) => {
    e.stopPropagation();
    const existing = document.getElementById('wifi-popup');
    if (existing) {
      existing.remove();
      window.ShellPopupCoordinator?.unregister('wifi');
      return;
    }

    // One flyout at a time: opening the wifi popup closes every other
    // shell popup (volume, calendar, power menu, notification panel, ...).
    window.ShellPopupCoordinator?.closeAllExcept('wifi');

    const popup = document.createElement('div');
    popup.id = 'wifi-popup';
    popup.className = 'wifi-popup';
    // Only positioning stays inline — the glass treatment (backdrop blur +
    // translucent background, matching the volume/calendar popups) lives
    // in the .wifi-popup rule in style.css.
    popup.style.cssText = 'position:fixed;bottom:60px;z-index:9999';
    document.body.appendChild(popup);

    const closeWifiPopup = () => {
      document.getElementById('wifi-popup')?.remove();
      window.ShellPopupCoordinator?.unregister('wifi');
    };
    window.ShellPopupCoordinator?.register('wifi', closeWifiPopup);

    // Dismiss on any outside click. Looked up by id inside the handler so
    // reopening the popup doesn't leave stale closures over a removed element.
    document.addEventListener('click', closeWifiPopup, { once: true });

    const rect = trayWifi.getBoundingClientRect();
    popup.style.left = Math.max(0, rect.left - 80) + 'px';

    const header = document.createElement('div');
    header.style.cssText = 'font-weight:600;margin-bottom:8px;';
    header.textContent = _t('shell.tray.network');

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px;';
    const dot = document.createElement('span');
    const statusText = document.createElement('span');
    // navigator.onLine only means "an interface is up", which is true with the
    // virtual cable unplugged. Ask NetworkManager for real connectivity.
    const setState = (color, text) => {
      dot.style.color = color;
      statusText.textContent = text;
    };
    setState('var(--text-muted)', _t('shell.tray.checkingNetwork'));
    row.append(dot, statusText);

    popup.append(header, row);

    // ── Quick settings: real radio toggles ─────────────────────────────
    // The flyout used to be a passive status readout with ZERO interactive
    // elements — the OS "quick controls" did nothing because nothing was
    // wired to click. Wi-Fi and Bluetooth both have first-class backends
    // (NovaConnectivity through NovaByteSystem.hardware.network); the
    // toggles read the live state and flip it, best-effort and honest
    // about failures (the status line re-reads after every change).
    const divider = document.createElement('div');
    divider.style.cssText = 'height:1px;background:var(--border-subtle,rgba(255,255,255,0.1));margin:12px 0 4px;';
    popup.appendChild(divider);

    const nm = window.NovaByteSystem?.hardware?.network;
    let liveStatus = null;

    const makeToggle = (labelKey, onKey, offKey, readState, apply) => {
      const toggleRow = document.createElement('div');
      toggleRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:10px;font-size:13px;';
      const labelEl = document.createElement('span');
      labelEl.textContent = _t(labelKey);
      const btnEl = document.createElement('button');
      btnEl.type = 'button';
      btnEl.style.cssText = 'background:var(--bg-inset,rgba(255,255,255,0.06));border:1px solid var(--border,#444);border-radius:7px;color:var(--text-primary,#eee);padding:5px 12px;font-size:12px;cursor:pointer;';
      const render = () => {
        const state = readState();
        if (state === null || state === undefined) {
          btnEl.textContent = _t('shell.tray.toggleUnavailable');
          btnEl.disabled = true;
        } else {
          btnEl.textContent = _t(state ? offKey : onKey);
          btnEl.disabled = false;
        }
      };
      btnEl.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        if (btnEl.disabled || typeof apply !== 'function') return;
        btnEl.disabled = true;
        try {
          await apply(!readState());
        } catch (_) { /* the status re-read below surfaces the outcome */ }
        await refreshStatus();
      });
      toggleRow.append(labelEl, btnEl);
      popup.appendChild(toggleRow);
      render();
      return { render };
    };

    const wifiToggle = makeToggle(
      'shell.tray.wifi',
      'shell.tray.wifiToggleOn', 'shell.tray.wifiToggleOff',
      () => (liveStatus && liveStatus.supported ? liveStatus.wifiEnabled : null),
      nm && typeof nm.setWifiEnabled === 'function' ? nm.setWifiEnabled.bind(nm) : null,
    );
    const bluetoothToggle = makeToggle(
      'shell.tray.bluetooth',
      'shell.tray.bluetoothToggleOn', 'shell.tray.bluetoothToggleOff',
      () => (liveStatus && liveStatus.supported === false ? null : (liveStatus ? liveStatus.bluetoothEnabled : null)),
      nm && typeof nm.setBluetoothEnabled === 'function' ? nm.setBluetoothEnabled.bind(nm) : null,
    );

    async function refreshStatus() {
      if (!nm || typeof nm.getStatus !== 'function') {
        const up = navigator.onLine;
        setState(up ? 'var(--text-success)' : 'var(--text-danger)', up ? _t('shell.tray.connectedToNetwork') : _t('shell.tray.noInternet'));
        return;
      }
      try {
        const status = await nm.getStatus();
        liveStatus = status;
        if (!status || !status.supported) {
          const up = navigator.onLine;
          setState(up ? 'var(--text-success)' : 'var(--text-danger)', up ? _t('shell.tray.connectedToNetwork') : _t('shell.tray.noInternet'));
        } else if (status.connectivity === 'full') {
          setState('var(--text-success)', _t('shell.tray.connectedToInternet'));
        } else if (status.connectivity === 'limited' || status.connectivity === 'portal') {
          setState('var(--text-warning, orange)', _t('shell.tray.connectedNoInternet'));
        } else if (status.connectivity === 'unknown' && /^connected/.test(status.networkState)) {
          setState('var(--text-success)', _t('shell.tray.connectedToNetwork'));
        } else {
          setState('var(--text-danger)', status.networkState === 'disconnected' ? _t('shell.tray.notConnectedCable') : _t('shell.tray.noInternet'));
        }
      } catch (_) {
        setState('var(--text-danger)', _t('shell.tray.networkStatusUnavailable'));
      }
      wifiToggle.render();
      bluetoothToggle.render();
    }
    void refreshStatus();
  });
}

// TRAY — Volume

// Guard all four elements — any one missing would throw on addEventListener.
const volumeBtn = document.getElementById('tray-volume');
const volumePopup = document.getElementById('volume-popup');
const volumeSlider = document.getElementById('volume-slider');
const volumeValue = document.getElementById('volume-value');

// Restores the persisted per-user volume (settings key 'volume', registry
// path HKNU/settings/volume, kernel default 80) into the live session:
// OS.volume, the tray slider, every open browser webview, and an
// 'os:volumeChanged' event so the Music app mirrors it. The session manager
// calls this after every user switch / session mount; returns the applied
// (clamped 0-100) volume, or null when settings are unavailable here.
let applySavedVolume = null;

if (volumeBtn && volumePopup && volumeSlider && volumeValue) {
  let volumePopupPinned = false;

  // ── Persisted volume ────────────────────────────────────────────────
  // At service-eval time the registry cache is still empty (the tray loads
  // before boot() hydrates settings), so this init mostly pins the default
  // onto the hardcoded value="80" slider; the real per-user restore happens
  // when the session manager calls TrayService.applySavedVolume() after
  // mounting a user, and via the settings:changed mirror below.
  const persistedVolume = Number(OS.settings?.get?.('volume'));
  const syncVolumeSliderAppearance = () => {
    const level = Number(volumeSlider.value);
    if (!Number.isFinite(level)) return;
    volumeSlider.style.setProperty('--volume-level', `${Math.min(100, Math.max(0, level))}%`);
  };
  if (Number.isFinite(persistedVolume)) {
    OS.volume = persistedVolume;
    volumeSlider.value = String(persistedVolume);
    volumeValue.textContent = persistedVolume + '%';
  }
  syncVolumeSliderAppearance();

  // Closes the volume popup through its regular close path and drops it
  // from the shell popup coordinator. A pinned popup (tray right-click)
  // deliberately survives — the pin exists to keep it open.
  const closeVolumePopup = () => {
    if (volumePopupPinned) return;
    volumePopup.classList.remove('active');
    window.ShellPopupCoordinator?.unregister('volume');
  };

  volumeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const rect = volumeBtn.getBoundingClientRect();
    volumePopup.style.left = rect.left + 'px';
    volumePopup.style.bottom = '60px';
    const opening = !volumePopup.classList.contains('active');
    // One flyout at a time: opening this popup closes every other shell popup.
    if (opening) window.ShellPopupCoordinator?.closeAllExcept('volume');
    volumePopup.classList.toggle('active', opening);
    if (opening) window.ShellPopupCoordinator?.register('volume', closeVolumePopup);
    else window.ShellPopupCoordinator?.unregister('volume');
  });

  volumeBtn.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    volumePopupPinned = !volumePopupPinned;
  });

  volumeSlider.addEventListener('click', (e) => { e.stopPropagation(); });

  // Pushes the current system volume into every <audio>/<video> element inside
  // every open browser window's webview(s). Exposed on OS so browser.js can
  // call it for a freshly-created webview too (new tabs/popups otherwise
  // wouldn't pick up the system volume until the user next touched the slider).
  OS.applyVolumeToWebviews = function applyVolumeToWebviews(volumePercent, targetWebview) {
    if (!Number.isFinite(volumePercent)) return;
    // Clamp and JSON-stringify the volume before injecting it into webview
    // JavaScript. Never build the executed source by concatenating a value
    // directly into it — even one that's "supposed" to be a safe number —
    // because if this pattern gets copied elsewhere with a less-trusted
    // value, it becomes an injection point.
    const safeVolume = Math.min(1, Math.max(0, volumePercent / 100));
    const volumeLiteral = JSON.stringify(safeVolume);
    const code =
      `(function(){var v=${volumeLiteral};` +
      `document.querySelectorAll('audio,video').forEach(function(el){el.volume=v;});})();`;

    // NW.js <webview> exposes executeScript({code}, callback) — there is no
    // executeJavaScript() (that's Electron's API name, not NW.js's), so a
    // single specific webview can be targeted directly (e.g. right after
    // it's created) without waiting for the slider to fire again.
    const pushTo = (webview) => {
      if (typeof webview.executeScript !== 'function') return;
      try {
        webview.executeScript({ code }, () => {
          // Swallow chrome.runtime.lastError: an inactive/not-yet-ready
          // webview rejecting the call shouldn't surface as a console error.
          void chrome?.runtime?.lastError;
        });
      } catch (_) { /* webview not ready yet — ignore */ }
    };

    if (targetWebview) { pushTo(targetWebview); return; }

    if (!OS.windows) return;
    for (const state of OS.windows.values()) {
      if (state.appId !== 'com.nbosp.browser') continue;
      const webviews = state.element?.querySelectorAll?.('webview');
      if (!webviews) continue;
      for (const webview of webviews) pushTo(webview);
    }
  };

  // Debounced persistence of slider moves — the settings write is a
  // synchronous registry commit, so it must not ride every input tick.
  let volumePersistTimer = null;

  volumeSlider.addEventListener('input', () => {
    // Number() returns NaN for garbage input; parseInt with radix works too but
    // Number() is stricter about rejecting trailing chars. NaN is rejected below.
    const newVolume = Number(volumeSlider.value);
    if (!Number.isFinite(newVolume)) return;

    OS.volume = newVolume;
    syncVolumeSliderAppearance();
    volumeValue.textContent = newVolume + '%';
    OS.events?.emit?.('os:volumeChanged', { volume: newVolume });
    OS.events?.emit?.('system:volumeChanged', { volume: newVolume });

    OS.applyVolumeToWebviews(newVolume);

    // Per-user hive write (HKNU/settings/volume), trailing-edge debounced so
    // a fast drag produces exactly one commit of the final value.
    if (volumePersistTimer) clearTimeout(volumePersistTimer);
    volumePersistTimer = setTimeout(() => {
      volumePersistTimer = null;
      try {
        OS.settings?.set?.('volume', OS.volume);
      } catch { /* settings unavailable — volume stays session-only */ }
    }, 500);
  });

  // Mirror 'volume' writes from OTHER surfaces (Music app, NovaReg, the
  // reg CLI, remote settings sync): update OS.volume, the slider and every
  // webview. Our own debounced set() above also emits settings:changed, so
  // the equality guard short-circuits that echo — only genuinely external
  // changes flow through here, which also breaks any feedback loop.
  OS.events?.on?.('settings:changed', (event) => {
    if (!event || event.key !== 'volume') return;
    const incoming = Number(event.value);
    if (!Number.isFinite(incoming) || incoming === Number(OS.volume)) return;
    const applied = Math.min(100, Math.max(0, incoming));
    OS.volume = applied;
    volumeSlider.value = String(applied);
    syncVolumeSliderAppearance();
    volumeValue.textContent = applied + '%';
    OS.applyVolumeToWebviews(applied);
    OS.events?.emit?.('os:volumeChanged', { volume: applied });
    OS.events?.emit?.('system:volumeChanged', { volume: applied });
  });

  // Session-manager hook (user switch / session mount): see declaration
  // above the element guard for the full contract.
  applySavedVolume = function applySavedVolume() {
    const saved = Number(OS.settings?.get?.('volume'));
    if (!Number.isFinite(saved)) return null;
    const applied = Math.min(100, Math.max(0, saved));
    OS.volume = applied;
    volumeSlider.value = String(applied);
    syncVolumeSliderAppearance();
    volumeValue.textContent = applied + '%';
    OS.applyVolumeToWebviews(applied);
    OS.events?.emit?.('os:volumeChanged', { volume: applied });
    OS.events?.emit?.('system:volumeChanged', { volume: applied });
    return applied;
  };

  volumePopup.addEventListener('click', (e) => { e.stopPropagation(); });

  document.addEventListener('click', closeVolumePopup);
}

// TRAY — Calendar

// Guard all elements — any one missing would throw on addEventListener.
const trayClock = document.getElementById('tray-clock');
const calendarPopup = document.getElementById('calendar-popup');
const calendarPopupTitle = document.getElementById('calendar-popup-title');
const calendarPopupWeekdays = document.getElementById('calendar-popup-weekdays');
const calendarPopupGrid = document.getElementById('calendar-popup-grid');
const calendarPopupPrev = document.getElementById('calendar-popup-prev');
const calendarPopupNext = document.getElementById('calendar-popup-next');

if (trayClock && calendarPopup && calendarPopupTitle && calendarPopupWeekdays &&
    calendarPopupGrid && calendarPopupPrev && calendarPopupNext) {
  // The month currently shown in the popup — defaults to today's month and
  // resets back to it every time the popup is (re)opened, matching the
  // Windows 11 clock-flyout behavior in the reference screenshot.
  let viewYear = 0;
  let viewMonth = 0;

  function renderCalendarPopup() {
    const today = new Date();
    const first = new Date(viewYear, viewMonth, 1);
    calendarPopupTitle.textContent =
      first.toLocaleDateString([], { month: 'long', year: 'numeric' });

    // Weekday header — Monday-first, matching the reference screenshot
    // (Mo Tu We Th Fr Sa Su) rather than the US Sunday-first convention.
    calendarPopupWeekdays.innerHTML = '';
    // Jan 5 1970 was a Monday — cheap way to get locale-correct short
    // weekday labels in Monday-first order without hardcoding names.
    for (let i = 0; i < 7; i++) {
      const label = new Date(1970, 0, 5 + i).toLocaleDateString([], { weekday: 'short' });
      calendarPopupWeekdays.appendChild(
        Object.assign(document.createElement('span'), { textContent: label }));
    }

    // getDay() is Sunday-first (0-6); convert to Monday-first (0-6) so the
    // grid lines up under the weekday header above.
    const firstWeekday = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    calendarPopupGrid.innerHTML = '';
    const addDay = (dayNum, outside) => {
      const span = document.createElement('span');
      span.textContent = String(dayNum);
      if (outside) span.classList.add('is-outside-month');
      calendarPopupGrid.appendChild(span);
      return span;
    };

    // Leading days from the previous month, to fill the grid to a Monday start.
    for (let i = firstWeekday - 1; i >= 0; i--) {
      addDay(daysInPrevMonth - i, true);
    }
    // Days in the current month — highlight today if it falls in this month.
    for (let d = 1; d <= daysInMonth; d++) {
      const span = addDay(d, false);
      if (viewYear === today.getFullYear() && viewMonth === today.getMonth() && d === today.getDate()) {
        span.classList.add('is-today');
      }
    }
    // Trailing days from the next month. Always pad out to exactly 6 rows
    // (42 cells total), not just "however many the month needs" — a 5-row
    // month (e.g. Sept 2024) and a 6-row month (e.g. Oct 2024) would
    // otherwise produce different grid heights, which shifts the whole
    // popup's position on every month change since it's bottom-anchored.
    const cellsSoFar = firstWeekday + daysInMonth;
    const trailing = 42 - cellsSoFar;
    for (let d = 1; d <= trailing; d++) {
      addDay(d, true);
    }
  }

  // Closes the calendar popup through its regular close path and drops it
  // from the shell popup coordinator.
  const closeCalendarPopup = () => {
    calendarPopup.classList.remove('active');
    window.ShellPopupCoordinator?.unregister('calendar');
  };

  trayClock.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = !calendarPopup.classList.contains('active');
    if (opening) {
      // One flyout at a time: opening the calendar closes every other
      // shell popup (volume, wifi, power menu, notification panel, ...).
      window.ShellPopupCoordinator?.closeAllExcept('calendar');
      const today = new Date();
      viewYear = today.getFullYear();
      viewMonth = today.getMonth();
      renderCalendarPopup();
      const rect = trayClock.getBoundingClientRect();
      calendarPopup.style.left = 'auto';
      calendarPopup.style.right = (window.innerWidth - rect.right) + 'px';
      calendarPopup.style.bottom = (window.innerHeight - rect.top) + 'px';
      window.ShellPopupCoordinator?.register('calendar', closeCalendarPopup);
    } else {
      window.ShellPopupCoordinator?.unregister('calendar');
    }
    calendarPopup.classList.toggle('active', opening);
  });

  calendarPopupPrev.addEventListener('click', (e) => {
    e.stopPropagation();
    viewMonth -= 1;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    renderCalendarPopup();
  });

  calendarPopupNext.addEventListener('click', (e) => {
    e.stopPropagation();
    viewMonth += 1;
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderCalendarPopup();
  });

  calendarPopup.addEventListener('click', (e) => { e.stopPropagation(); });

  document.addEventListener('click', closeCalendarPopup);
}

// TRAY — Battery

// Track the battery object and its listeners so re-calling updateBattery (e.g.
// after a theme change) doesn't stack duplicate levelchange listeners.
let _batteryWatch = null;

async function updateBattery() {
  const batteryBtn = document.getElementById('tray-battery');
  if (!batteryBtn) return;
  if (!('getBattery' in navigator)) return;

  try {
    const battery = await navigator.getBattery();

    // If we're already watching this same battery object, don't re-subscribe.
    if (_batteryWatch?.battery === battery) return;
    // If we were watching a different one (page reload preserved the getter
    // result but the closure went stale), drop the old listener first.
    if (_batteryWatch) {
      _batteryWatch.battery.removeEventListener('levelchange', _batteryWatch.update);
    }

    const update = () => {
      const level = Math.round(battery.level * 100);
      batteryBtn.textContent = '';
      const span = document.createElement('span');
      span.style.fontSize = '11px';
      span.textContent = `${level}%`;
      batteryBtn.appendChild(span);
    };

    battery.addEventListener('levelchange', update);
    _batteryWatch = { battery, update };
    update();
  } catch { /* getBattery rejected — battery info unavailable, silently ignore */ }
}
updateBattery();

// TRAY — Battery status popup

// #tray-battery had NO click handler anywhere — a dead tray button by
// construction. Clicking it now opens a small status popup (level, charge
// state) using the same glass-flyout + one-flyout-at-a-time coordination
// as every other tray popup.
(() => {
  const batteryBtn = document.getElementById('tray-battery');
  if (!batteryBtn) return;

  const describeBattery = (battery) => {
    const level = Math.round(battery.level * 100);
    let state = '';
    if (battery.charging) state = _t('shell.tray.batteryCharging');
    else if (level >= 100) state = _t('shell.tray.batteryFull');
    else state = _t('shell.tray.batteryDischarging');
    return { level, state };
  };

  batteryBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const existing = document.getElementById('battery-popup');
    if (existing) {
      existing.remove();
      window.ShellPopupCoordinator?.unregister('battery');
      return;
    }
    window.ShellPopupCoordinator?.closeAllExcept('battery');

    const popup = document.createElement('div');
    popup.id = 'battery-popup';
    popup.className = 'wifi-popup';
    popup.style.cssText = 'position:fixed;bottom:60px;z-index:9999';
    document.body.appendChild(popup);

    const close = () => {
      document.getElementById('battery-popup')?.remove();
      window.ShellPopupCoordinator?.unregister('battery');
    };
    window.ShellPopupCoordinator?.register('battery', close);
    document.addEventListener('click', close, { once: true });
    popup.addEventListener('click', (ev) => { ev.stopPropagation(); });

    const rect = batteryBtn.getBoundingClientRect();
    popup.style.left = Math.max(0, rect.left - 60) + 'px';

    const header = document.createElement('div');
    header.style.cssText = 'font-weight:600;margin-bottom:8px;';
    header.textContent = _t('shell.tray.battery');

    const body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:6px;font-size:13px;';
    if (!('getBattery' in navigator)) {
      body.textContent = _t('shell.tray.networkStatusUnavailable');
    } else {
      try {
        const battery = await navigator.getBattery();
        const info = describeBattery(battery);
        const levelEl = document.createElement('div');
        levelEl.textContent = `${info.level}%`;
        const stateEl = document.createElement('div');
        stateEl.style.cssText = 'color:var(--text-muted);';
        stateEl.textContent = info.state;
        body.append(levelEl, stateEl);
      } catch (_) {
        body.textContent = _t('shell.tray.networkStatusUnavailable');
      }
    }
    popup.append(header, body);
  });
})();

// TRAY — Power menu

(function setupPowerMenu() {
  const button = document.getElementById('tray-power');
  const menu = document.getElementById('power-menu');
  if (!button || !menu) return;

  const visibleItems = () => [...menu.querySelectorAll('[role="menuitem"]:not([hidden])')];

  // Re-checked on every open: the session and the platform aren't settled
  // yet when this script first runs.
  function refreshItems() {
    const isLinux = typeof process !== 'undefined' && process.platform === 'linux';
    const canLogOff = typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.() &&
      typeof SessionManager !== 'undefined' && typeof SessionManager?.logout === 'function';
    menu.querySelector('[data-power-action="logoff"]').hidden = !canLogOff;
    menu.querySelector('[data-power-action="restart"]').hidden = !isLinux;
    menu.querySelector('[data-power-action="poweroff"]').hidden = !isLinux;
    menu.querySelector('[data-power-separator]').hidden = !(canLogOff && isLinux);
  }

  menu.addEventListener('beforetoggle', (event) => {
    if (event.newState !== 'open') return;
    refreshItems();
    // Nothing to offer (not Linux, no accounts): don't open an empty box.
    if (!visibleItems().length) event.preventDefault();
  });

  menu.addEventListener('toggle', (event) => {
    const open = event.newState === 'open';
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      // One flyout at a time: opening the power menu closes every other
      // shell popup. hidePopover() is the menu's own close path; the
      // matching 'toggle' (closed) event below unregisters it.
      window.ShellPopupCoordinator?.closeAllExcept('power');
      window.ShellPopupCoordinator?.register('power', () => menu.hidePopover?.());
      visibleItems()[0]?.focus();
    } else {
      window.ShellPopupCoordinator?.unregister('power');
    }
  });

  menu.addEventListener('keydown', (event) => {
    const items = visibleItems();
    const at = items.indexOf(document.activeElement);
    let next = null;
    if (event.key === 'ArrowDown') next = items[(at + 1) % items.length];
    else if (event.key === 'ArrowUp') next = items[(at <= 0 ? items.length : at) - 1];
    else if (event.key === 'Home') next = items[0];
    else if (event.key === 'End') next = items[items.length - 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  });

  menu.addEventListener('click', (event) => {
    const item = event.target.closest('[data-power-action]');
    if (!item) return;
    menu.hidePopover?.();
    runPowerAction(item.dataset.powerAction);
  });

  // Copy is resolved at call time so the confirmation dialog follows the
  // active language without re-wiring the menu.
  const COPY = {
    logoff: {
      get title() { return _t('shell.tray.confirmLogoffTitle'); },
      get body() { return _t('shell.tray.confirmLogoffBody'); },
      get confirm() { return _t('shell.power.logoff'); },
      danger: false,
    },
    restart: {
      get title() { return _t('shell.tray.confirmRestartTitle'); },
      get body() { return _t('shell.tray.confirmRestartBody'); },
      get confirm() { return _t('shell.power.restart'); },
      danger: true,
    },
    poweroff: {
      get title() { return _t('shell.tray.confirmPowerOffTitle'); },
      get body() { return _t('shell.tray.confirmPowerOffBody'); },
      get confirm() { return _t('shell.power.powerOff'); },
      danger: true,
    },
  };

  async function runPowerAction(action) {
    const copy = COPY[action];
    if (!copy) return;
    // No dialog means no confirmation, and we don't power off without one.
    if (typeof showModal !== 'function') return;
    const answer = await showModal(copy.title, copy.body, [
      { label: _t('common.cancel'), value: null },
      { label: copy.confirm, danger: copy.danger, value: 'confirm' },
    ]);
    if (answer !== 'confirm') return;

    try {
      if (action === 'logoff') {
        const result = await SessionManager.logout();
        if (result?.ok === false) throw new Error(result.message || _t('shell.tray.actionFailed', { action: copy.confirm }));
        return;
      }
      const power = window.NovaByteSystem?.hardware?.power;
      const run = action === 'restart' ? power?.restart : power?.powerOff;
      if (typeof run !== 'function') throw new Error('NovaByte System power API is unavailable');
      await run();
    } catch (error) {
      console.error(`[Tray] ${action} failed:`, error);
      if (typeof Notify !== 'undefined') {
        Notify.show({ title: _t('shell.tray.actionFailed', { action: copy.confirm }), body: error.message, type: 'error', appName: 'System' });
      }
    }
  }
})();

window.TrayService = Object.freeze({
  applyVolumeToWebviews: OS.applyVolumeToWebviews,
  // Per-user volume restore — called by the session manager on every user
  // switch / session mount. No-op (returns null) when the tray markup (and
  // therefore the volume section) is absent.
  applySavedVolume: applySavedVolume ?? (() => null),
});
