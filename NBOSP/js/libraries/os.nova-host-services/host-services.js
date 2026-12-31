'use strict';

// os.nova-host-services — the NBOSP 3.1 host-service expansion.
//
// Implements the host services behind the 11 new permissions (catalog 53 → 64)
// and the ungated multi-window/display/auth/protocol surfaces, as one kit
// (SandboxHostServicesKit) that os.sandbox-ipc late-binds through getters in
// API_HANDLERS, exactly like SandboxVpnKit/SandboxStorageKit:
//
//   window.multi.v1 / display.v1  → nova:window:create / setPosition,
//                                   nova:display:getAll (no permission)
//   auth.v1                       → nova:auth:verify (5/min, trusted dialog)
//   tray.v1                       → nova:tray:*  (system:tray)
//   shortcuts.v1                  → nova:shortcuts:* (system:shortcuts:global)
//   widgets.v1                    → nova:widgets:* (system:widgets)
//   screenCapture.v1/systemAudio  → nova:media:getDisplayMedia / getSystemAudio
//                                   (device:screen-capture / device:audio-loopback)
//   persistHandles.v1             → nova:fs:retainHandle / listHandles /
//                                   releaseHandle (fs:persist-handles)
//   trash.v1                      → nova:fs:trash:list / restore / empty
//                                   (fs:trash)
//   geofence.v1                   → nova:device:geolocation:watch / unwatch /
//                                   addGeofence / removeGeofence + update /
//                                   geofence pushes (device:geolocation:background)
//   bgTask.v1                     → nova:background:startTask / stopTask +
//                                   taskStopped push (system:background:task)
//   autofill.v1                   → nova:autofill:registerProvider / reply +
//                                   query push (system:autofill)
//   protocolIntent.v1             → the NovaProtocolRouter delivering
//                                   protocolIntent {scheme, url} on launch and
//                                   live nova:app:protocol pushes
//
// Sandbox-lifetime state (tray icons, shortcuts, widgets, watches, geofences,
// tasks, autofill providers) is keyed by sandboxId and torn down by
// lifecycle.js through teardownSandbox() (see cleanupSandboxRecord).

const g = (typeof window !== 'undefined' ? window : globalThis);
const { grantedFor, recordMediaLease, t } = g.SandboxPermissionsKit;
const { activeSandboxes } = g.SandboxStateKit;
const { log, respond, respondError, generateRequestId, getNativeGeolocation } = g.SandboxIpcKit;

// ── Shared constants ────────────────────────────────────────────────────────

// Sliding-window rate limiter shared by the kit's budgeted channels.
const rateLimitLogs = new Map(); // key -> array of timestamps (ms)
function checkRateLimit(key, max, windowMs = 60 * 1000) {
  const now = Date.now();
  const times = (rateLimitLogs.get(key) || []).filter(time => time > now - windowMs);
  if (times.length >= max) {
    rateLimitLogs.set(key, times);
    return false;
  }
  times.push(now);
  rateLimitLogs.set(key, times);
  return true;
}
function clearRateLimits(prefix) {
  for (const key of [...rateLimitLogs.keys()]) {
    if (String(key).startsWith(prefix)) rateLimitLogs.delete(key);
  }
}

function sanitizeText(value, max, fallback = '') {
  if (typeof value !== 'string') return fallback;
  return value.slice(0, max);
}

// The app-facing sandbox record for a call. Handlers receive { payload,
// requestId, app, webview, sandbox } exactly like the ipc.js handlers.
function sandboxIdOf(webview, sandbox) {
  return sandbox?.sandboxId || webview?.dataset?.sandboxId || null;
}

// Best-effort host DOM container for app-requested surfaces (tray icons,
// widgets). Absent in tests and headless hosts — the state registry and the
// permission/push contract still hold; only the visual representation is
// skipped.
function hostSurfaceContainer(id) {
  if (typeof document === 'undefined') return null;
  let host = document.getElementById(id);
  if (!host) {
    host = document.createElement('div');
    host.id = id;
    // Never let app-requested chrome capture pointer events outside the
    // widget's own content: the container itself is inert.
    host.style.pointerEvents = 'none';
    document.body?.appendChild?.(host);
  }
  return host;
}

// ── 1. Tray (system:tray — capability tray.v1) ──────────────────────────────
//
// Host tray icon service. One icon per app, at most 32 menu items; menu item
// clicks are pushed back as nova:tray:action. The icon/toolkit renders through
// the host tray surface when one exists and always keeps the registry state
// (tests assert state + pushes, never pixels).

const TRAY_MENU_MAX = 32;
const TRAY_TOOLTIP_MAX = 100;
const TRAY_ACTION_ID_MAX = 64;
const TRAY_ACTION_SLUG_RE = /^[a-zA-Z0-9_-]+$/;
// Icons reuse the notification icon allowlist — the same svgIcon() renderer
// backs both surfaces, so the same charset discipline applies.
const TRAY_ICON_IDS = new Set(g.SandboxIpcKit.ALLOWED_NOTIF_ICONS || [
  'archive', 'bell', 'bookmark', 'box', 'clock', 'file', 'folder', 'globe',
  'image', 'layout', 'lock', 'monitor', 'music', 'package', 'play', 'refresh',
  'search', 'sound', 'star', 'unlock', 'users', 'x',
]);
const trayRegistry = new Map(); // sandboxId -> { trayId, tooltip, icon, menu, el }

function sanitizeTrayMenu(menu) {
  if (menu === undefined || menu === null) return { ok: true, menu: null };
  if (!Array.isArray(menu)) return { ok: false };
  if (menu.length > TRAY_MENU_MAX) return { ok: false };
  const items = [];
  const seen = new Set();
  for (const item of menu) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { ok: false };
    const id = typeof item.id === 'string' && TRAY_ACTION_SLUG_RE.test(item.id) && item.id.length <= TRAY_ACTION_ID_MAX
      ? item.id : null;
    if (!id) return { ok: false };
    if (seen.has(id)) return { ok: false };
    seen.add(id);
    const label = typeof item.label === 'string' && item.label.trim() ? item.label.slice(0, 100) : null;
    if (!label) return { ok: false };
    items.push({ id, label, disabled: item.disabled === true });
  }
  return { ok: true, menu: items };
}

function renderTrayIcon(app, entry) {
  if (typeof document === 'undefined') return null;
  try {
    // The real taskbar tray; the body container is only for hosts without one.
    const tray = document.querySelector?.('.taskbar-tray');
    const host = tray || hostSurfaceContainer('nova-app-tray-icons');
    if (!host) return null;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'tray-btn nova-app-tray-icon';
    el.dataset.appId = app.id;
    el.title = entry.tooltip || app.name || app.id;
    el.setAttribute?.('aria-label', el.title);
    // The icon glyph reuses the notification icon renderer when present; a
    // neutral dot otherwise. App content never flows in here beyond the
    // allowlisted icon id + tooltip text.
    if (typeof g.svgIcon === 'function' && entry.icon && TRAY_ICON_IDS.has(entry.icon)) {
      el.innerHTML = g.svgIcon(entry.icon, 16);
    } else {
      el.textContent = '•';
    }
    el.style.pointerEvents = 'auto';
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      showTrayMenu(app, entry, el);
    });
    // Replace in place so an update doesn't reshuffle the tray.
    const clock = tray?.querySelector?.('#tray-clock');
    if (entry.el?.isConnected) entry.el.replaceWith(el);
    else if (clock) host.insertBefore(el, clock);
    else host.appendChild(el);
    return el;
  } catch (error) {
    log('debug', 'Tray icon render failed', error);
    return null;
  }
}

function showTrayMenu(app, entry, anchor) {
  if (!entry.menu?.length || typeof document === 'undefined') return;
  try {
    const existing = document.getElementById('nova-tray-menu');
    existing?.remove?.();
    const menu = document.createElement('div');
    menu.id = 'nova-tray-menu';
    menu.className = 'tray-menu';
    menu.popover = 'auto';
    menu.setAttribute?.('role', 'menu');
    // Keyboard reachability: the menu is appended at the end of <body>, so
    // without moving focus into it a keyboard user has to tab through the
    // rest of the shell to reach it. Focus the first enabled item; focus
    // returns to the icon when the menu closes from inside it.
    const restoreFocus = () => {
      if (menu.contains(document.activeElement)) anchor.focus?.();
    };
    for (const item of entry.menu) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tray-menu-item';
      btn.setAttribute?.('role', 'menuitem');
      btn.disabled = item.disabled === true;
      btn.textContent = item.label;
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        restoreFocus();
        menu.remove();
        deliverTrayAction(app, entry, item.id);
      });
      menu.appendChild(btn);
    }
    menu.addEventListener('toggle', (event) => {
      if (event.newState === 'closed') {
        restoreFocus();
        menu.remove();
      }
    });
    document.body?.appendChild?.(menu);
    menu.showPopover?.();
    menu.querySelector?.('.tray-menu-item:not([disabled])')?.focus?.();

    // Measured after showing, because a hidden popover has no width. Opens
    // away from whichever screen edge the icon is on.
    const rect = anchor.getBoundingClientRect?.();
    if (rect) {
      const maxLeft = window.innerWidth - menu.offsetWidth - 8;
      menu.style.inset = 'auto';
      menu.style.left = `${Math.max(8, Math.min(rect.left, maxLeft))}px`;
      if (rect.top > window.innerHeight / 2) {
        menu.style.bottom = `${window.innerHeight - rect.top + 8}px`;
      } else {
        menu.style.top = `${rect.bottom + 8}px`;
      }
    }
  } catch (error) {
    log('debug', 'Tray menu render failed', error);
  }
}

// The app's single tray icon, wherever it lives in the per-sandbox registry.
function findAppTrayEntry(appId) {
  for (const entry of trayRegistry.values()) {
    if (entry.appId === appId) return entry;
  }
  return null;
}

function deliverTrayAction(app, entry, actionId) {
  // Keyed by the sandbox that created the icon, never "the first window of
  // this app": a click on one app icon must land in the window whose menu
  // the user opened, not a sibling window that merely shares the app id.
  const sandbox = activeSandboxes.get(entry.sandboxId);
  const webview = sandbox?.webview;
  if (!webview) return;
  respond(webview, 'nova:tray:action', generateRequestId(), {
    trayId: entry.trayId,
    actionId,
  });
}

function handleTrayCreate({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:tray')) {
    return respondError(webview, 'nova:tray:create', requestId, 'PERMISSION_DENIED', 'system:tray permission required');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  // The documented limit is one icon per app (limits.md, errors.md). It was
  // counted per sandbox, so every window of a multi-window app could add
  // its own icon under the same app label.
  if (!sandboxId || findAppTrayEntry(app.id)) {
    return respondError(webview, 'nova:tray:create', requestId, 'RESOURCE_LIMIT', 'An app may have at most 1 tray icon');
  }
  const tooltip = sanitizeText(payload?.tooltip, TRAY_TOOLTIP_MAX, '') || (app.name || app.id);
  const icon = typeof payload?.icon === 'string' && TRAY_ICON_IDS.has(payload.icon) ? payload.icon : null;
  const menuResult = sanitizeTrayMenu(payload?.menu);
  if (!menuResult.ok) {
    return respondError(webview, 'nova:tray:create', requestId, 'INVALID_ARGS', `Tray menus are limited to ${TRAY_MENU_MAX} items with unique id/label entries`);
  }
  const entry = {
    trayId: `tray_${String(app.id).replace(/[^a-zA-Z0-9_-]/g, '_')}`,
    appId: app.id,
    sandboxId,
    tooltip, icon, menu: menuResult.menu || [],
    el: null,
  };
  entry.el = renderTrayIcon(app, entry);
  trayRegistry.set(sandboxId, entry);
  return respond(webview, 'nova:tray:create', requestId, { success: true, trayId: entry.trayId });
}

function handleTrayUpdate({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:tray')) {
    return respondError(webview, 'nova:tray:update', requestId, 'PERMISSION_DENIED', 'system:tray permission required');
  }
  // The icon is the app's (one per app), so any of its windows may update
  // it; menu clicks still go to the window that created it.
  const entry = findAppTrayEntry(app.id);
  if (!entry) {
    return respondError(webview, 'nova:tray:update', requestId, 'NOT_FOUND', 'No tray icon is registered for this app');
  }
  if (payload?.tooltip !== undefined) {
    entry.tooltip = sanitizeText(payload.tooltip, TRAY_TOOLTIP_MAX, entry.tooltip) || entry.tooltip;
  }
  if (payload?.icon !== undefined) {
    entry.icon = typeof payload.icon === 'string' && TRAY_ICON_IDS.has(payload.icon) ? payload.icon : null;
  }
  if (payload?.menu !== undefined) {
    const menuResult = sanitizeTrayMenu(payload.menu);
    if (!menuResult.ok) {
      return respondError(webview, 'nova:tray:update', requestId, 'INVALID_ARGS', `Tray menus are limited to ${TRAY_MENU_MAX} items with unique id/label entries`);
    }
    entry.menu = menuResult.menu || [];
  }
  entry.el = renderTrayIcon(app, entry);
  return respond(webview, 'nova:tray:update', requestId, { success: true, trayId: entry.trayId });
}

function handleTrayRemove({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:tray')) {
    return respondError(webview, 'nova:tray:remove', requestId, 'PERMISSION_DENIED', 'system:tray permission required');
  }
  const entry = findAppTrayEntry(app.id);
  if (!entry) {
    return respond(webview, 'nova:tray:remove', requestId, { success: true, removed: false });
  }
  entry.el?.remove?.();
  trayRegistry.delete(entry.sandboxId);
  return respond(webview, 'nova:tray:remove', requestId, { success: true, removed: true });
}

// ── 2. Global shortcuts (system:shortcuts:global — shortcuts.v1) ───────────
//
// Host global hotkey registry. Accelerators are "Ctrl+Alt+P"-style; the
// reserved OS keys (Super/Meta/Cmd and the bare OS hotkeys) are rejected so an
// app can never shadow the window manager or the OS shell. Max 16 per app.
// When NW's global hotkey API is available the accelerator is also registered
// with the OS; the DOM capture listener covers the in-shell path and tests.

const SHORTCUTS_MAX_PER_APP = 16;
const SHORTCUT_ACCELERATOR_MAX = 64;
const SHORTCUT_MODIFIERS = new Set(['ctrl', 'alt', 'shift']);
const SHORTCUT_KEYS = new Set([
  'a','b','c','d','e','f','g','h','i','j','k','l','m','n','o','p','q','r','s','t','u','v','w','x','y','z',
  '0','1','2','3','4','5','6','7','8','9',
  'space','tab','insert','delete','home','end','pageup','pagedown',
  'arrowup','arrowdown','arrowleft','arrowright',
  ...Array.from({ length: 24 }, (unused, i) => `f${i + 1}`),
]);
// Reserved OS keys: the Super/Meta/Cmd modifier family belongs to the OS
// shell (window management, launcher, overview) and is never app-grabbable.
const SHORTCUT_RESERVED_KEYS = new Set(['super', 'meta', 'cmd', 'command', 'win', 'esc', 'escape']);

const shortcutsRegistry = new Map(); // sandboxId -> Map<shortcutId, {accelerator, handler, native}>
let shortcutsDomListenerInstalled = false;

function normalizeAccelerator(accelerator) {
  if (typeof accelerator !== 'string' || !accelerator.trim() || accelerator.length > SHORTCUT_ACCELERATOR_MAX) return { error: 'invalid' };
  const parts = accelerator.split('+').map(part => part.trim().toLowerCase()).filter(Boolean);
  if (!parts.length) return { error: 'invalid' };
  const modifiers = [];
  const keys = [];
  for (const part of parts) {
    if (SHORTCUT_MODIFIERS.has(part)) modifiers.push(part);
    else if (SHORTCUT_RESERVED_KEYS.has(part)) return { error: 'reserved' };
    else if (SHORTCUT_KEYS.has(part)) keys.push(part);
    else return { error: 'invalid' };
  }
  if (keys.length !== 1) return { error: 'invalid' };
  return { accelerator: [...new Set(modifiers)].sort().join('+') + '+' + keys[0] };
}

function acceleratorMatchesEvent(accelerator, event) {
  const parts = accelerator.split('+');
  const key = parts.pop();
  const modifiers = new Set(parts);
  const eventKey = event.key?.toLowerCase?.() || '';
  const keyMatches = key === eventKey
    || (key === 'space' && eventKey === ' ')
    || (key === 'arrowup' && eventKey === 'arrowup');
  if (!keyMatches) return false;
  const ctrl = event.ctrlKey || event.metaKey === true && false;
  const eventModifiers = new Set([
    ...(event.ctrlKey ? ['ctrl'] : []),
    ...(event.altKey ? ['alt'] : []),
    ...(event.shiftKey ? ['shift'] : []),
  ]);
  if (modifiers.size !== eventModifiers.size) return false;
  for (const modifier of modifiers) {
    if (!eventModifiers.has(modifier)) return false;
  }
  return true;
}

function ensureShortcutsDomListener() {
  if (shortcutsDomListenerInstalled || typeof document === 'undefined') return;
  shortcutsDomListenerInstalled = true;
  document.addEventListener('keydown', (event) => {
    if (!shortcutsRegistry.size) return;
    for (const [sandboxId, shortcuts] of shortcutsRegistry) {
      for (const [shortcutId, entry] of shortcuts) {
        if (!acceleratorMatchesEvent(entry.accelerator, event)) continue;
        // The host, not the app, observes the physical keystroke — apps only
        // learn that THEIR shortcut fired, never raw key events.
        const sandbox = activeSandboxes.get(sandboxId);
        if (!sandbox?.webview || !grantedFor({ id: sandbox.appId, unit: sandbox.unit }, 'system:shortcuts:global')) continue;
        event.preventDefault();
        event.stopPropagation();
        respond(sandbox.webview, 'nova:shortcuts:triggered', generateRequestId(), {
          shortcutId,
          accelerator: entry.accelerator,
        });
        return;
      }
    }
  }, { capture: true });
}

function unregisterNativeShortcut(entry) {
  // NW.js spells these registerGlobalHotKey/unregisterGlobalHotKey (capital K).
  if (entry?.native && typeof g.nw !== 'undefined' && g.nw?.App?.unregisterGlobalHotKey) {
    try { g.nw.App.unregisterGlobalHotKey(entry.native); } catch (_) { /* best-effort */ }
  }
}

// How long registerNativeShortcut waits for NW.js to report that the OS took
// the hotkey. nw.App.registerGlobalHotKey() returns undefined (verified on
// NW.js 0.123.0); the only refusal signal is the shortcut's `failed`
// callback, which NW.js invokes asynchronously from its UI thread. A refusal
// therefore has to be observed within a window, and the window has to be
// long enough that a slow UI thread cannot turn a refusal into a false
// success. Only a NEW registration on NW.js waits; every other path
// (re-registering, no native API, the test harness) answers immediately.
const SHORTCUT_NATIVE_SETTLE_MS = 350;

function registerNativeShortcut(app, sandboxId, entry) {
  if (typeof g.nw === 'undefined' || !g.nw?.App?.registerGlobalHotKey || typeof g.nw?.Shortcut !== 'function') {
    return Promise.resolve({ registered: true, native: false });
  }
  return new Promise(resolve => {
    let settled = false;
    const settle = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => settle({ registered: true, native: true }), SHORTCUT_NATIVE_SETTLE_MS);
    try {
      // nw.Shortcut reads the modifiers from the `key` combination only (a
      // separate `modifiers` option is ignored), so the whole normalized
      // accelerator ("alt+ctrl+p") is passed as `key`. Without that the bare key
      // would be grabbed system-wide.
      const shortcut = new g.nw.Shortcut({
        key: entry.accelerator,
        active: () => {
          // Same check as the host DOM listener: the owner must still be live
          // and still hold the permission (a revoked app keeps nothing).
          const owner = activeSandboxes.get(sandboxId);
          if (!owner?.webview || !grantedFor({ id: owner.appId, unit: owner.unit }, 'system:shortcuts:global')) return;
          respond(owner.webview, 'nova:shortcuts:triggered', generateRequestId(), {
            shortcutId: entry.shortcutId,
            accelerator: entry.accelerator,
          });
        },
        failed: (error) => {
          // The OS refused the hotkey (usually another app already has it).
          // Reported to the caller as HOTKEY_UNAVAILABLE when it lands inside
          // the settle window; after that the registration was already
          // answered as successful and only the in-shell DOM path remains,
          // as before.
          log('warn', `Global hotkey ${entry.accelerator} was not registered by the OS for ${app.id}`, error);
          settle({ registered: false, native: false });
        },
      });
      g.nw.App.registerGlobalHotKey(shortcut);
      entry.native = shortcut;
    } catch (error) {
      // nw.Shortcut throws synchronously on an accelerator it cannot parse.
      log('debug', `Native hotkey registration failed for ${app.id}`, error);
      settle({ registered: false, native: false });
    }
  });
}

async function handleShortcutsRegister({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:shortcuts:global')) {
    return respondError(webview, 'nova:shortcuts:register', requestId, 'PERMISSION_DENIED', 'system:shortcuts:global permission required');
  }
  const normalized = normalizeAccelerator(payload?.accelerator);
  if (normalized.error === 'reserved') {
    return respondError(webview, 'nova:shortcuts:register', requestId, 'INVALID_ARGS', 'Reserved OS keys cannot be used in global shortcuts');
  }
  if (!normalized.accelerator) {
    return respondError(webview, 'nova:shortcuts:register', requestId, 'INVALID_ARGS', 'A global shortcut needs a valid accelerator like Ctrl+Alt+P with at least one non-modifier key');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  if (!sandboxId) {
    return respondError(webview, 'nova:shortcuts:register', requestId, 'UNAVAILABLE', 'App sandbox is not active');
  }
  if (!shortcutsRegistry.has(sandboxId)) shortcutsRegistry.set(sandboxId, new Map());
  const shortcuts = shortcutsRegistry.get(sandboxId);
  const appShortcutCount = [...shortcutsRegistry.values()]
    .reduce((total, map) => total + [...map.values()].filter(entry => entry.appId === app.id).length, 0);
  if (appShortcutCount >= SHORTCUTS_MAX_PER_APP && ![...shortcuts.values()].some(entry => entry.accelerator === normalized.accelerator)) {
    return respondError(webview, 'nova:shortcuts:register', requestId, 'RESOURCE_LIMIT', 'An app may register at most 16 global shortcuts');
  }
  const existing = [...shortcuts.values()].find(entry => entry.accelerator === normalized.accelerator);
  if (existing) {
    return respond(webview, 'nova:shortcuts:register', requestId, {
      success: true, shortcutId: existing.shortcutId, accelerator: existing.accelerator, replaced: true,
    });
  }
  const entry = {
    shortcutId: `sc_${generateRequestId().slice(4)}`,
    accelerator: normalized.accelerator,
    appId: app.id,
    native: null,
  };
  shortcuts.set(entry.shortcutId, entry);
  const native = await registerNativeShortcut(app, sandboxId, entry);
  if (!native.registered) {
    // Nothing is registered: a hotkey the OS refused is reported as a
    // failure rather than left as an in-shell-only shortcut the app believes
    // works machine-wide.
    shortcuts.delete(entry.shortcutId);
    return respondError(webview, 'nova:shortcuts:register', requestId, 'HOTKEY_UNAVAILABLE',
      `The OS refused the global hotkey ${entry.accelerator}; it may already be taken by another app`);
  }
  ensureShortcutsDomListener();
  return respond(webview, 'nova:shortcuts:register', requestId, {
    success: true, shortcutId: entry.shortcutId, accelerator: entry.accelerator,
  });
}

function handleShortcutsUnregister({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:shortcuts:global')) {
    return respondError(webview, 'nova:shortcuts:unregister', requestId, 'PERMISSION_DENIED', 'system:shortcuts:global permission required');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  const shortcuts = sandboxId ? shortcutsRegistry.get(sandboxId) : null;
  if (!shortcuts || !shortcuts.size) {
    return respond(webview, 'nova:shortcuts:unregister', requestId, { success: true, removed: false });
  }
  if (payload?.shortcutId) {
    const entry = shortcuts.get(payload.shortcutId);
    if (!entry) {
      return respond(webview, 'nova:shortcuts:unregister', requestId, { success: true, removed: false });
    }
    unregisterNativeShortcut(entry);
    shortcuts.delete(payload.shortcutId);
    return respond(webview, 'nova:shortcuts:unregister', requestId, { success: true, removed: true });
  }
  for (const entry of shortcuts.values()) unregisterNativeShortcut(entry);
  shortcuts.clear();
  return respond(webview, 'nova:shortcuts:unregister', requestId, { success: true, removed: true });
}

// ── 3. Widgets (system:widgets — widgets.v1) ────────────────────────────────
//
// Host desktop/taskbar widget container. Widget HTML is sanitized with
// DOMPurify and rendered under a script-free CSP (same posture as app
// overlays), max 4 widgets per app, 30 updates per minute. Only
// [data-nova-action]/[data-nova-field] interactions are pushed back — the
// app never receives raw DOM events.

const WIDGETS_MAX_PER_APP = 4;
const WIDGET_HTML_MAX = 100_000;
const WIDGET_CSS_MAX = 50_000;
const WIDGET_ACTION_MAX = 100;
const WIDGET_VALUE_MAX = 4096;
const WIDGET_FIELD_MAX = 100;
const WIDGET_UPDATE_RATE_MAX = 30;
const widgetsRegistry = new Map(); // sandboxId -> Map<widgetId, {html, css, el}>

function sanitizeWidgetHtml(html) {
  if (typeof html !== 'string' || !html || html.length > WIDGET_HTML_MAX) return null;
  if (typeof g.DOMPurify?.sanitize === 'function') {
    try {
      return g.DOMPurify.sanitize(html, { FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'base', 'meta', 'link'], FORBID_ATTR: ['srcdoc'] });
    } catch (_) { return null; }
  }
  // No DOMPurify in the host (headless test): reject active content markers
  // rather than rendering unsanitized app HTML. Fail closed.
  if (/<script|javascript:|srcdoc|<iframe|<object|<embed|on[a-z]+\s*=/i.test(html)) return null;
  return html;
}

function renderWidget(app, entry) {
  if (typeof document === 'undefined') return null;
  try {
    const host = hostSurfaceContainer('nova-app-widgets');
    if (!host) return null;
    entry.el?.remove?.();
    const el = document.createElement('div');
    el.className = 'nova-app-widget';
    el.dataset.appId = app.id;
    el.style.pointerEvents = 'auto';
    // App markup and app css live in a shadow root: a stylesheet inside it
    // can only match the widget's own content. Until now the app's css was
    // a global <style> in the trusted shell document, able to restyle or hide
    // any OS chrome. The shell styles the card itself (.nova-app-widget in
    // style.css); app css never reaches it.
    const root = el.attachShadow ? el.attachShadow({ mode: 'open' }) : el;
    root.innerHTML = entry.html;
    if (entry.css && root !== el) {
      const style = document.createElement('style');
      style.textContent = entry.css;
      root.appendChild(style);
    }
    // The script-free CSP posture: never allow inline handlers to run even
    // if sanitization let one slip through — strip every on* attribute of
    // the live subtree before attaching.
    for (const node of root.querySelectorAll?.('*') || []) {
      for (const attribute of [...(node.attributes || [])]) {
        if (/^on[a-z]+$/i.test(attribute.name)) node.removeAttribute(attribute.name);
      }
    }
    // Listeners sit on the shadow root so event.target is the app's own
    // element; only [data-nova-action]/[data-nova-field] interactions are
    // pushed back — the app never receives raw DOM events.
    const forward = (type) => (event) => {
      const target = event.target?.closest?.('[data-nova-action], [data-nova-field]');
      if (!target) return;
      deliverWidgetEvent(app, entry, {
        type,
        action: sanitizeText(target.dataset?.novaAction, WIDGET_ACTION_MAX) || null,
        field: sanitizeText(target.dataset?.novaField, WIDGET_FIELD_MAX) || null,
        value: target.value !== undefined ? sanitizeText(String(target.value), WIDGET_VALUE_MAX) : undefined,
      });
    };
    for (const type of ['click', 'input', 'change']) root.addEventListener(type, forward(type));
    host.appendChild(el);
    return el;
  } catch (error) {
    log('debug', 'Widget render failed', error);
    return null;
  }
}

function deliverWidgetEvent(app, entry, detail) {
  // Keyed by the sandbox that created the widget. Looking up "the first
  // sandbox of this app with any widget" sent an interaction on one
  // window's widget to a sibling window of the same app.
  const sandbox = entry.sandboxId ? activeSandboxes.get(entry.sandboxId) : null;
  const webview = sandbox?.webview;
  if (!webview) return;
  respond(webview, 'nova:widgets:event', generateRequestId(), {
    widgetId: entry.widgetId,
    type: detail.type,
    action: detail.action,
    field: detail.field,
    ...(detail.value !== undefined ? { value: detail.value } : {}),
    ...(detail.type === 'change' && detail.value !== undefined && typeof detail.value === 'string'
      ? { checked: /^(?:true|on|checked)$/i.test(detail.value) } : {}),
  });
}

function handleWidgetsUpdate({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:widgets')) {
    return respondError(webview, 'nova:widgets:update', requestId, 'PERMISSION_DENIED', 'system:widgets permission required');
  }
  if (!checkRateLimit(`widgets:${app.id}`, WIDGET_UPDATE_RATE_MAX)) {
    return respondError(webview, 'nova:widgets:update', requestId, 'RATE_LIMITED', 'Max 30 widget updates per minute');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  if (!sandboxId) {
    return respondError(webview, 'nova:widgets:update', requestId, 'UNAVAILABLE', 'App sandbox is not active');
  }
  const html = sanitizeWidgetHtml(payload?.html);
  if (html === null) {
    return respondError(webview, 'nova:widgets:update', requestId, 'INVALID_ARGS', 'Widget HTML is required, limited to 100000 characters, and must survive sanitization');
  }
  const css = typeof payload?.css === 'string' && payload.css.length <= WIDGET_CSS_MAX ? payload.css : '';
  if (!widgetsRegistry.has(sandboxId)) widgetsRegistry.set(sandboxId, new Map());
  const widgets = widgetsRegistry.get(sandboxId);
  // An explicit widgetId targets an existing widget; without one, update()
  // CREATES the next widget (the 4-widget cap below is what stops an app
  // that keeps calling update() from hoarding slots). A widgetId that is
  // not one of this sandbox's widgets also creates, so `created` is the
  // only way the caller can tell the two outcomes apart.
  let entry = null;
  if (typeof payload?.widgetId === 'string' && payload.widgetId) {
    entry = widgets.get(payload.widgetId) || null;
  }
  if (entry) {
    entry.html = html;
    entry.css = css;
    entry.el = renderWidget(app, entry);
    return respond(webview, 'nova:widgets:update', requestId, { success: true, widgetId: entry.widgetId, created: false });
  }
  const appWidgetCount = [...widgetsRegistry.values()]
    .reduce((total, map) => total + [...map.values()].filter(candidate => candidate.appId === app.id).length, 0);
  if (appWidgetCount >= WIDGETS_MAX_PER_APP) {
    return respondError(webview, 'nova:widgets:update', requestId, 'RESOURCE_LIMIT', 'An app may have at most 4 widgets');
  }
  const widgetId = `wdg_${generateRequestId().slice(4)}`;
  entry = { widgetId, appId: app.id, sandboxId, html, css, el: null };
  widgets.set(widgetId, entry);
  entry.el = renderWidget(app, entry);
  return respond(webview, 'nova:widgets:update', requestId, { success: true, widgetId, created: true });
}

function handleWidgetsRemove({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:widgets')) {
    return respondError(webview, 'nova:widgets:remove', requestId, 'PERMISSION_DENIED', 'system:widgets permission required');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  const widgets = sandboxId ? widgetsRegistry.get(sandboxId) : null;
  if (!widgets || !widgets.size) {
    return respond(webview, 'nova:widgets:remove', requestId, { success: true, removed: false });
  }
  if (typeof payload?.widgetId === 'string' && payload.widgetId) {
    const entry = widgets.get(payload.widgetId);
    if (!entry) {
      return respond(webview, 'nova:widgets:remove', requestId, { success: true, removed: false });
    }
    entry.el?.remove?.();
    widgets.delete(payload.widgetId);
    return respond(webview, 'nova:widgets:remove', requestId, { success: true, removed: true });
  }
  for (const entry of widgets.values()) entry.el?.remove?.();
  widgets.clear();
  return respond(webview, 'nova:widgets:remove', requestId, { success: true, removed: true });
}

// ── 4. Screen capture & system audio (device:screen-capture / audio-loopback) ─
//
// Both pickers are user-mediated: the trusted host modal
// (chrome.desktopCapture.chooseDesktopMedia) shows the screen/window list,
// the app only ever receives a Chromium desktop stream id for the source the
// user picked. The facade turns that id into a real MediaStream inside the app
// document; the host handler never exposes more than the id + display name.

// Chromium's picker callback is (streamId, { canRequestAudioTrack }): the facts
// it gives about the pick are the id itself and its "screen:"/"window:" prefix
// (content::DesktopMediaID::ToString); a name arrives only from runtimes that
// provide one. The id is single-use and expires within seconds, so the app must
// turn it into a stream right away. An audio track exists only if "audio" was
// requested and the user kept "Share audio" ticked; Chromium documents that
// without it one must not ask getUserMedia for audio.
function describeDesktopPick(streamId, options, sources) {
  const id = typeof streamId === 'string' ? streamId : '';
  const videoSources = sources.filter(source => source !== 'audio');
  const prefix = id.split(':')[0];
  return {
    streamId: id,
    canRequestAudioTrack: options?.canRequestAudioTrack === true,
    source: {
      id,
      name: typeof options?.name === 'string' ? options.name : '',
      type: prefix === 'screen' || prefix === 'window'
        ? prefix
        : (videoSources.length === 1 ? videoSources[0] : null),
    },
  };
}

function chooseDesktopMedia(sources) {
  return new Promise((resolve) => {
    const chromeApi = g.chrome?.desktopCapture;
    if (!chromeApi?.chooseDesktopMedia) {
      resolve({ unavailable: true });
      return;
    }
    try {
      chromeApi.chooseDesktopMedia(sources, (streamId, options) => {
        if (!streamId) {
          // A refused request reports through chrome.runtime.lastError inside
          // the callback; an empty id without one is the user dismissing.
          const message = g.chrome?.runtime?.lastError?.message;
          resolve(message ? { error: new Error(message) } : { cancelled: true });
          return;
        }
        resolve(describeDesktopPick(streamId, options, sources));
      });
    } catch (error) {
      resolve({ error });
    }
  });
}

function handleMediaGetDisplayMedia({ payload, requestId, app, webview }) {
  if (!grantedFor(app, 'device:screen-capture')) {
    return respondError(webview, 'nova:media:getDisplayMedia', requestId, 'PERMISSION_DENIED', 'device:screen-capture permission required');
  }
  const audioToo = payload?.audio === true;
  return chooseDesktopMedia(audioToo ? ['screen', 'window', 'audio'] : ['screen', 'window']).then((outcome) => {
    if (outcome.unavailable) {
      return respondError(webview, 'nova:media:getDisplayMedia', requestId, 'UNAVAILABLE', 'Screen capture picker is unavailable');
    }
    if (outcome.error) {
      return respondError(webview, 'nova:media:getDisplayMedia', requestId, 'ERROR', outcome.error?.message || 'Screen capture picker failed');
    }
    if (outcome.cancelled) {
      return respond(webview, 'nova:media:getDisplayMedia', requestId, { cancelled: true });
    }
    // The facade turns the stream id into a stream with getUserMedia, which
    // raises the generic 'media' request: lease this kind so the webview gate
    // asks for device:screen-capture, not camera+microphone.
    recordMediaLease(app.id, 'screen');
    return respond(webview, 'nova:media:getDisplayMedia', requestId, {
      success: true,
      streamId: outcome.streamId,
      source: outcome.source,
      // Only reported when the picker actually registered an audio track.
      ...(audioToo && outcome.canRequestAudioTrack ? { audio: true } : {}),
    });
  });
}

// System audio loopback: the host first probes the Linux sound server
// (PulseAudio pactl / PipeWire pw-cli) so an honest UNAVAILABLE surfaces when
// there is no monitor to route, then the same trusted picker provides the
// desktop stream id the facade turns into an audio-only MediaStream.
function probeSystemAudioStack(execFile) {
  return new Promise((resolve) => {
    let childProcess = null;
    try {
      childProcess = (execFile || (typeof require === 'function' ? require('child_process').execFile : null));
    } catch (_) { childProcess = null; }
    if (!childProcess) {
      resolve(false);
      return;
    }
    try {
      childProcess('pactl', ['info'], { timeout: 2000 }, (error) => resolve(!error));
    } catch (_) {
      resolve(false);
    }
  });
}

function handleMediaGetSystemAudio({ payload, requestId, app, webview }) {
  if (!grantedFor(app, 'device:audio-loopback')) {
    return respondError(webview, 'nova:media:getSystemAudio', requestId, 'PERMISSION_DENIED', 'device:audio-loopback permission required');
  }
  return probeSystemAudioStack().then((stackAvailable) => {
    if (!stackAvailable) {
      return respondError(webview, 'nova:media:getSystemAudio', requestId, 'UNAVAILABLE', 'System audio loopback is unavailable');
    }
    // The stream id only carries an audio track when the picker offered
    // "Share audio" and the user kept it ticked; Chromium rejects an audio
    // request on any other id, so an unticked box is a cancelled pick.
    return chooseDesktopMedia(['screen', 'audio']).then((outcome) => {
      if (outcome.unavailable) {
        return respondError(webview, 'nova:media:getSystemAudio', requestId, 'UNAVAILABLE', 'Screen capture picker is unavailable');
      }
      if (outcome.error) {
        return respondError(webview, 'nova:media:getSystemAudio', requestId, 'ERROR', outcome.error?.message || 'System audio capture failed');
      }
      if (outcome.cancelled || !outcome.canRequestAudioTrack) {
        return respond(webview, 'nova:media:getSystemAudio', requestId, { cancelled: true });
      }
      recordMediaLease(app.id, 'system-audio');
      return respond(webview, 'nova:media:getSystemAudio', requestId, {
        success: true,
        streamId: outcome.streamId,
        monitor: 'default',
      });
    });
  });
}

// ── 5. Persisted file handles (fs:persist-handles — persistHandles.v1) ──────
//
// A sandbox may retain user-picked file/folder ids across restarts. Only an
// id the user picked THIS session (sandbox.pickedFileIds) can be retained —
// the retention store is keyed per (uid, appId, signer) so a reinstalled or
// re-signed build never inherits another identity's handles. Max 32 per app;
// on the next launch lifecycle rehydrates them into pickedFileIds so
// nova:fs:read/nova:fs:write honor them exactly like a fresh pick.

const PERSIST_HANDLES_MAX = 32;
const PERSIST_HANDLE_PURPOSE_MAX = 200;

function persistHandlesStorageKey(appId, signer) {
  const uid = (typeof NovaUserScope !== 'undefined' && NovaUserScope?.uid?.()) || '';
  const signerTag = (typeof require === 'function' ? safeSignerTag(signer) : String(signer || 'unsigned'));
  return `novabyte:persist-handles:${uid}:${appId}:${signerTag}`;
}

// A stable, filesystem-safe tag for the signer string (sha256 hex prefix when
// node crypto is reachable, else a bounded sanitized digest).
function safeSignerTag(signer) {
  const value = String(signer || 'unsigned');
  try {
    const cryptoModule = require('crypto');
    return cryptoModule.createHash('sha256').update(value).digest('hex').slice(0, 16);
  } catch (_) {
    let hash = 0;
    for (let i = 0; i < value.length; i++) hash = ((hash * 31) + value.charCodeAt(i)) & 0x7fffffff;
    return `alt${hash.toString(16)}`;
  }
}

// Uninstall: retained handles are keyed per (uid, appId, signer); without
// this a reinstalled app inherited the previous install's retained ids.
function clearPersistedHandles(appId, signer) {
  try {
    g.localStorage?.removeItem?.(persistHandlesStorageKey(appId, signer));
    return true;
  } catch (_) {
    return false;
  }
}

function loadPersistedHandles(appId, signer) {
  try {
    const raw = g.localStorage?.getItem?.(persistHandlesStorageKey(appId, signer));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(entry => entry && typeof entry.id === 'string')
      ? parsed.slice(0, PERSIST_HANDLES_MAX) : [];
  } catch (_) {
    return [];
  }
}

function savePersistedHandles(appId, signer, handles) {
  try {
    g.localStorage?.setItem?.(persistHandlesStorageKey(appId, signer), JSON.stringify(handles.slice(0, PERSIST_HANDLES_MAX)));
    return true;
  } catch (_) {
    return false;
  }
}

function appSignerOf(app) {
  return app?.signer || 'unsigned';
}

function handleFsRetainHandle({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'fs:persist-handles')) {
    return respondError(webview, 'nova:fs:retainHandle', requestId, 'PERMISSION_DENIED', 'fs:persist-handles permission required');
  }
  const id = payload?.id;
  if (typeof id !== 'string' || !id || id.length > 4096) {
    return respondError(webview, 'nova:fs:retainHandle', requestId, 'INVALID_ARGS', 'id is required');
  }
  // Only an id this session's user actually picked can be retained — this is
  // what keeps retention from becoming a durable fs:access forgery.
  if (!(sandbox?.pickedFileIds instanceof Set) || !sandbox.pickedFileIds.has(id)) {
    return respondError(webview, 'nova:fs:retainHandle', requestId, 'INVALID_ARGS', 'Only files picked by the user in this session can be retained');
  }
  const handles = loadPersistedHandles(app.id, appSignerOf(app));
  if (handles.length >= PERSIST_HANDLES_MAX && !handles.some(entry => entry.id === id)) {
    return respondError(webview, 'nova:fs:retainHandle', requestId, 'RATE_LIMITED', 'Max 32 retained file handles per app');
  }
  const purpose = sanitizeText(payload?.purpose, PERSIST_HANDLE_PURPOSE_MAX, '') || null;
  const existing = handles.find(entry => entry.id === id);
  const retainedAt = new Date().toISOString();
  if (existing) {
    existing.purpose = purpose;
    existing.retainedAt = retainedAt;
  } else {
    handles.push({ handleId: `fh_${generateRequestId().slice(4)}`, id, purpose, retainedAt });
  }
  const persisted = savePersistedHandles(app.id, appSignerOf(app), handles);
  const entry = handles.find(candidate => candidate.id === id);
  return respond(webview, 'nova:fs:retainHandle', requestId, {
    success: true,
    handleId: entry.handleId,
    retainedAt,
    ...(persisted ? {} : { persisted: false }),
  });
}

function handleFsListHandles({ payload, requestId, app, webview }) {
  if (!grantedFor(app, 'fs:persist-handles')) {
    return respondError(webview, 'nova:fs:listHandles', requestId, 'PERMISSION_DENIED', 'fs:persist-handles permission required');
  }
  const handles = loadPersistedHandles(app.id, appSignerOf(app));
  return respond(webview, 'nova:fs:listHandles', requestId, {
    success: true,
    handles: handles.map(entry => ({
      handleId: entry.handleId,
      id: entry.id,
      purpose: entry.purpose || null,
      retainedAt: entry.retainedAt,
    })),
  });
}

function handleFsReleaseHandle({ payload, requestId, app, webview }) {
  if (!grantedFor(app, 'fs:persist-handles')) {
    return respondError(webview, 'nova:fs:releaseHandle', requestId, 'PERMISSION_DENIED', 'fs:persist-handles permission required');
  }
  const handleId = payload?.handleId;
  if (typeof handleId !== 'string' || !handleId) {
    return respondError(webview, 'nova:fs:releaseHandle', requestId, 'INVALID_ARGS', 'handleId is required');
  }
  const handles = loadPersistedHandles(app.id, appSignerOf(app));
  const remaining = handles.filter(entry => entry.handleId !== handleId);
  if (remaining.length === handles.length) {
    return respond(webview, 'nova:fs:releaseHandle', requestId, { success: true, released: false });
  }
  savePersistedHandles(app.id, appSignerOf(app), remaining);
  return respond(webview, 'nova:fs:releaseHandle', requestId, { success: true, released: true });
}

// Rehydrate retained handles at sandbox creation. Called by lifecycle.js for
// every new sandbox; ids that no longer resolve are dropped lazily on the
// next retain/list cycle (an FS id is not a durable token, only the pointer
// to the user's earlier pick).
function rehydratePersistedHandles(sandboxRecord, app) {
  if (!sandboxRecord || !app?.id) return;
  try {
    if (!(sandboxRecord.pickedFileIds instanceof Set)) sandboxRecord.pickedFileIds = new Set();
    if (!grantedFor({ id: app.id, unit: sandboxRecord.unit }, 'fs:persist-handles')) return;
    for (const entry of loadPersistedHandles(app.id, appSignerOf(app))) {
      sandboxRecord.pickedFileIds.add(entry.id);
    }
  } catch (error) {
    log('debug', 'Persist-handle rehydration failed', error);
  }
}

// ── 6. Trash (fs:trash — trash.v1) ──────────────────────────────────────────
//
// Host Trash/Recycle Bin service over the existing FS trash tree
// (FS.specialFolders.trash + os.fs-trash's deleteToTrash/emptyTrash). list /
// restore need only fs:trash; empty additionally asks the user to confirm
// because it permanently destroys every app's trashed files.

function trashRootId() {
  const FS = g.FS;
  return FS?.specialFolders?.trash || null;
}

function trashChildren() {
  const FS = g.FS;
  const rootId = trashRootId();
  if (!FS || !rootId) return [];
  const nodes = [];
  const walk = (parentId) => {
    for (const node of FS.files.values()) {
      if (node.parentId === parentId) {
        nodes.push(node);
        if (node.type === 'folder') walk(node.id);
      }
    }
  };
  walk(rootId);
  return nodes;
}

function handleFsTrashList({ payload, requestId, app, webview }) {
  if (!grantedFor(app, 'fs:trash')) {
    return respondError(webview, 'nova:fs:trash:list', requestId, 'PERMISSION_DENIED', 'fs:trash permission required');
  }
  if (!trashRootId()) {
    return respondError(webview, 'nova:fs:trash:list', requestId, 'UNAVAILABLE', 'Trash is unavailable');
  }
  const items = trashChildren().map(node => ({
    id: node.id,
    name: node.name,
    type: node.type,
    mimeType: node.mimeType || 'application/octet-stream',
    size: node.type === 'file' ? Number(node.size || 0) : 0,
    parentId: node.parentId || null,
  }));
  return respond(webview, 'nova:fs:trash:list', requestId, { success: true, items });
}

function handleFsTrashRestore({ payload, requestId, app, webview }) {
  if (!grantedFor(app, 'fs:trash')) {
    return respondError(webview, 'nova:fs:trash:restore', requestId, 'PERMISSION_DENIED', 'fs:trash permission required');
  }
  const id = payload?.id;
  if (typeof id !== 'string' || !id) {
    return respondError(webview, 'nova:fs:trash:restore', requestId, 'INVALID_ARGS', 'id is required');
  }
  const FS = g.FS;
  if (!FS || !trashRootId()) {
    return respondError(webview, 'nova:fs:trash:restore', requestId, 'UNAVAILABLE', 'Trash is unavailable');
  }
  const node = FS.files.get(id);
  if (!node || node.parentId !== trashRootId()) {
    return respondError(webview, 'nova:fs:trash:restore', requestId, 'NOT_FOUND', 'File is not in Trash');
  }
  // Restore back where it came from; an unreadable/missing original parent
  // falls back to the Desktop exactly like the Files app's restore.
  const originalParent = node.originalParentId && FS.files.has(node.originalParentId)
    ? node.originalParentId
    : (FS.specialFolders.desktop || trashRootId());
  const restored = Object.assign({}, node, { parentId: originalParent });
  try {
    FS.files.set(restored.id, restored);
    delete restored.originalParentId;
    return Promise.resolve((typeof OS !== 'undefined' && OS?.workers?.fs?.call
      ? OS.workers.fs.call('putFiles', [restored]).catch(() => {})
      : Promise.resolve())).then(() => {
      g.OS?.events?.emit?.('fs:trash:changed');
      return respond(webview, 'nova:fs:trash:restore', requestId, {
        success: true, restored: true, parentId: originalParent,
      });
    });
  } catch (error) {
    return respondError(webview, 'nova:fs:trash:restore', requestId, 'ERROR', error?.message || 'Restore failed');
  }
}

function handleFsTrashEmpty({ payload, requestId, app, webview }) {
  if (!grantedFor(app, 'fs:trash')) {
    return respondError(webview, 'nova:fs:trash:empty', requestId, 'PERMISSION_DENIED', 'fs:trash permission required');
  }
  const FS = g.FS;
  if (!FS || !trashRootId()) {
    return respondError(webview, 'nova:fs:trash:empty', requestId, 'UNAVAILABLE', 'Trash is unavailable');
  }
  if (typeof g.window?.confirm !== 'function' && typeof window?.confirm !== 'function') {
    return respondError(webview, 'nova:fs:trash:empty', requestId, 'UNAVAILABLE', 'User confirmation is required to empty Trash');
  }
  const confirmed = (typeof window !== 'undefined' ? window : g).confirm(`Allow ${app.name || app.id} to permanently empty the Trash?`);
  if (!confirmed) {
    return respond(webview, 'nova:fs:trash:empty', requestId, { cancelled: true });
  }
  const rootId = trashRootId();
  const before = trashChildren().length;
  try {
    const emptied = (typeof FS.emptyTrash === 'function' ? FS.emptyTrash() : 0);
    g.OS?.events?.emit?.('fs:trash:changed');
    return respond(webview, 'nova:fs:trash:empty', requestId, {
      success: true,
      emptied: typeof emptied === 'number' ? emptied : before,
    });
  } catch (error) {
    return respondError(webview, 'nova:fs:trash:empty', requestId, 'ERROR', error?.message || 'Emptying Trash failed');
  }
}

// ── 7. Background geolocation + geofencing (device:geolocation:background) ──
//
// Continuous GeoClue polling plus geofences. One watch per app (the hardware
// fix is the scarce resource), minimum 1 s poll interval, max 16 geofences
// with a 50 m minimum radius. Fixes arrive as nova:device:geolocation:update
// pushes; geofence transitions (enter/exit with hysteresis — a fence only
// re-arms after the position clears the boundary) as :geofence pushes.

const GEO_WATCH_INTERVAL_DEFAULT_MS = 5000;
const GEO_WATCH_INTERVAL_MIN_MS = 1000;
const GEO_WATCH_INTERVAL_MAX_MS = 60000;
const GEOFENCES_MAX_PER_APP = 16;
const GEOFENCE_MIN_RADIUS_M = 50;
const EARTH_RADIUS_M = 6378137;
const geoWatches = new Map(); // sandboxId -> { watchId, appId, intervalMs, enableHighAccuracy, timer }
const geofences = new Map(); // sandboxId -> Map<geofenceId, {name, latitude, longitude, radius, inside}>

function haversineMeters(latLngA, latLngB) {
  const toRad = (value) => value * Math.PI / 180;
  const dLat = toRad(latLngB.latitude - latLngA.latitude);
  const dLng = toRad(latLngB.longitude - latLngA.longitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(latLngA.latitude)) * Math.cos(toRad(latLngB.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

function deliverGeoPush(sandbox, type, data) {
  if (!sandbox?.webview) return;
  respond(sandbox.webview, `nova:device:geolocation:${type}`, generateRequestId(), data);
}

function geoPollOnce(sandboxId) {
  const watch = geoWatches.get(sandboxId);
  const sandbox = activeSandboxes.get(sandboxId);
  if (!watch || !sandbox) return;
  // The watch dies with its grant: re-check on every poll so revocation
  // stops delivery even between polls.
  if (!grantedFor({ id: sandbox.appId, unit: sandbox.unit }, 'device:geolocation:background')) {
    stopGeoWatch(sandboxId, 'revoked');
    return;
  }
  let position = null;
  try {
    position = getNativeGeolocation({
      enableHighAccuracy: watch.enableHighAccuracy === true,
      timeout: Math.min(watch.intervalMs, 30000),
    });
  } catch (error) {
    log('debug', `Geolocation watch poll failed for ${sandbox.appId}`, error);
  }
  if (!position) return;
  deliverGeoPush(sandbox, 'update', {
    watchId: watch.watchId,
    position: {
      coords: position.coords,
      timestamp: position.timestamp,
    },
  });
  evaluateGeofences(sandboxId, position.coords);
}

function evaluateGeofences(sandboxId, coords) {
  const fences = geofences.get(sandboxId);
  if (!fences || !fences.size) return;
  const sandbox = activeSandboxes.get(sandboxId);
  if (!sandbox?.webview) return;
  for (const [geofenceId, fence] of fences) {
    const distance = haversineMeters(coords, fence);
    const inside = distance <= fence.radius;
    if (inside === fence.inside) continue;
    fence.inside = inside;
    deliverGeoPush(sandbox, 'geofence', {
      geofenceId,
      name: fence.name || null,
      type: inside ? 'enter' : 'exit',
      latitude: coords.latitude,
      longitude: coords.longitude,
      at: new Date().toISOString(),
    });
  }
}

function stopGeoWatch(sandboxId, reason) {
  const watch = geoWatches.get(sandboxId);
  if (!watch) return false;
  if (watch.timer) clearInterval(watch.timer);
  geoWatches.delete(sandboxId);
  const sandbox = activeSandboxes.get(sandboxId);
  if (sandbox?.webview && reason) {
    respond(sandbox.webview, 'nova:device:geolocation:unwatched', generateRequestId(), {
      watchId: watch.watchId,
      reason,
    });
  }
  return true;
}

function handleGeoWatch({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'device:geolocation:background')) {
    return respondError(webview, 'nova:device:geolocation:watch', requestId, 'PERMISSION_DENIED', 'device:geolocation:background permission required');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  if (!sandboxId) {
    return respondError(webview, 'nova:device:geolocation:watch', requestId, 'UNAVAILABLE', 'App sandbox is not active');
  }
  // One watch per app (limits.md), across all of its windows. It was counted
  // per sandbox, so every window of a multi-window app could poll location.
  if ([...geoWatches.values()].some(watch => watch.appId === app.id)) {
    return respondError(webview, 'nova:device:geolocation:watch', requestId, 'RESOURCE_LIMIT', 'An app may have at most 1 active geolocation watch');
  }
  const options = payload?.options && typeof payload.options === 'object' && !Array.isArray(payload.options) ? payload.options : {};
  let intervalMs = GEO_WATCH_INTERVAL_DEFAULT_MS;
  if (options.intervalMs !== undefined) {
    if (typeof options.intervalMs !== 'number' || !Number.isFinite(options.intervalMs)) {
      return respondError(webview, 'nova:device:geolocation:watch', requestId, 'INVALID_ARGS', 'intervalMs must be a number of milliseconds');
    }
    intervalMs = Math.min(Math.max(Math.floor(options.intervalMs), GEO_WATCH_INTERVAL_MIN_MS), GEO_WATCH_INTERVAL_MAX_MS);
  }
  if (options.enableHighAccuracy !== undefined && typeof options.enableHighAccuracy !== 'boolean') {
    return respondError(webview, 'nova:device:geolocation:watch', requestId, 'INVALID_ARGS', 'enableHighAccuracy must be a boolean');
  }
  const watchId = `gw_${generateRequestId().slice(4)}`;
  const entry = {
    watchId,
    appId: app.id,
    intervalMs,
    enableHighAccuracy: options.enableHighAccuracy === true,
    timer: setInterval(() => geoPollOnce(sandboxId), intervalMs),
  };
  geoWatches.set(sandboxId, entry);
  return respond(webview, 'nova:device:geolocation:watch', requestId, {
    success: true, watchId, intervalMs,
  });
}

function handleGeoUnwatch({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'device:geolocation:background')) {
    return respondError(webview, 'nova:device:geolocation:unwatch', requestId, 'PERMISSION_DENIED', 'device:geolocation:background permission required');
  }
  // The watch is the app's, whichever of its windows started it.
  const watchEntry = [...geoWatches.entries()].find(([, watch]) => watch.appId === app.id) || null;
  const watch = watchEntry ? watchEntry[1] : null;
  if (payload?.watchId !== undefined && (!watch || payload.watchId !== watch.watchId)) {
    return respond(webview, 'nova:device:geolocation:unwatch', requestId, { success: true, cleared: false });
  }
  const cleared = watchEntry ? stopGeoWatch(watchEntry[0]) : false;
  return respond(webview, 'nova:device:geolocation:unwatch', requestId, { success: true, cleared: !!cleared });
}

function handleGeoAddGeofence({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'device:geolocation:background')) {
    return respondError(webview, 'nova:device:geolocation:addGeofence', requestId, 'PERMISSION_DENIED', 'device:geolocation:background permission required');
  }
  const { latitude, longitude, radius, name } = payload ?? {};
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return respondError(webview, 'nova:device:geolocation:addGeofence', requestId, 'INVALID_ARGS', 'latitude (-90..90) and longitude (-180..180) are required numbers');
  }
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius < GEOFENCE_MIN_RADIUS_M) {
    return respondError(webview, 'nova:device:geolocation:addGeofence', requestId, 'INVALID_ARGS', 'geofence radius must be at least 50 meters');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  if (!sandboxId) {
    return respondError(webview, 'nova:device:geolocation:addGeofence', requestId, 'UNAVAILABLE', 'App sandbox is not active');
  }
  if (!geofences.has(sandboxId)) geofences.set(sandboxId, new Map());
  const fences = geofences.get(sandboxId);
  const appFenceCount = [...geofences.values()]
    .reduce((total, map) => total + [...map.values()].filter(entry => entry.appId === app.id).length, 0);
  if (appFenceCount >= GEOFENCES_MAX_PER_APP) {
    return respondError(webview, 'nova:device:geolocation:addGeofence', requestId, 'RESOURCE_LIMIT', 'Max 16 geofences per app');
  }
  const geofenceId = `gf_${generateRequestId().slice(4)}`;
  fences.set(geofenceId, {
    appId: app.id,
    name: sanitizeText(name, 64) || null,
    latitude, longitude,
    radius: Math.floor(radius),
    inside: null,
  });
  return respond(webview, 'nova:device:geolocation:addGeofence', requestId, {
    success: true, geofenceId, radius: Math.floor(radius),
  });
}

function handleGeoRemoveGeofence({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'device:geolocation:background')) {
    return respondError(webview, 'nova:device:geolocation:removeGeofence', requestId, 'PERMISSION_DENIED', 'device:geolocation:background permission required');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  const fences = sandboxId ? geofences.get(sandboxId) : null;
  const geofenceId = payload?.geofenceId;
  if (typeof geofenceId !== 'string' || !geofenceId) {
    return respondError(webview, 'nova:device:geolocation:removeGeofence', requestId, 'INVALID_ARGS', 'geofenceId is required');
  }
  if (!fences || !fences.has(geofenceId)) {
    return respond(webview, 'nova:device:geolocation:removeGeofence', requestId, { success: true, removed: false });
  }
  fences.delete(geofenceId);
  return respond(webview, 'nova:device:geolocation:removeGeofence', requestId, { success: true, removed: true });
}

// ── 8. Long-running background tasks (system:background:task — bgTask.v1) ──
//
// Foreground-origin tasks that outlive the 10 s wake cutoff: while a task is
// running the scheduler re-arms the wake deadline instead of tearing the
// sandbox down (bounded by TASK_MAX_EXTENSION_MS), and each task pins a
// Stop-badge notification whose Terminate stops the task. Max 4 per app.

const TASKS_MAX_PER_APP = 4;
const TASK_NAME_MAX = 64;
const TASK_MAX_EXTENSION_MS = 30 * 60 * 1000; // 30 min hard ceiling per wake
const tasksRegistry = new Map(); // sandboxId -> Map<taskId, {taskId, name, startedAt, pinId}>

function taskPinId(sandboxId, taskId) {
  return `pin_task_${sandboxId}_${taskId}`;
}

function hasActiveBackgroundTasks(sandboxId) {
  const tasks = tasksRegistry.get(sandboxId);
  return !!tasks && tasks.size > 0;
}

function deliverTaskStopped(sandboxId, task, reason) {
  const sandbox = activeSandboxes.get(sandboxId);
  if (!sandbox?.webview) return;
  respond(sandbox.webview, 'nova:background:taskStopped', generateRequestId(), {
    taskId: task.taskId,
    name: task.name || null,
    reason,
    at: new Date().toISOString(),
  });
}

function stopTaskInternal(sandboxId, taskId, reason) {
  const tasks = tasksRegistry.get(sandboxId);
  if (!tasks) return false;
  const task = taskId ? tasks.get(taskId) : [...tasks.values()][0] || null;
  if (!task) return false;
  tasks.delete(task.taskId);
  if (tasks.size === 0) tasksRegistry.delete(sandboxId);
  if (typeof g.Notify !== 'undefined' && g.Notify?.unpin) {
    try { g.Notify.unpin(taskPinId(sandboxId, task.taskId)); } catch (_) {}
  }
  deliverTaskStopped(sandboxId, task, reason);
  return true;
}

function handleBackgroundStartTask({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:background:task')) {
    return respondError(webview, 'nova:background:startTask', requestId, 'PERMISSION_DENIED', 'system:background:task permission required');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  if (!sandboxId) {
    return respondError(webview, 'nova:background:startTask', requestId, 'UNAVAILABLE', 'App sandbox is not active');
  }
  const name = sanitizeText(payload?.name, TASK_NAME_MAX) || null;
  if (!tasksRegistry.has(sandboxId)) tasksRegistry.set(sandboxId, new Map());
  const tasks = tasksRegistry.get(sandboxId);
  const appTaskCount = [...tasksRegistry.values()]
    .reduce((total, map) => total + [...map.values()].filter(entry => entry.appId === app.id).length, 0);
  if (appTaskCount >= TASKS_MAX_PER_APP) {
    return respondError(webview, 'nova:background:startTask', requestId, 'RESOURCE_LIMIT', 'An app may run at most 4 background tasks');
  }
  const taskId = `bt_${generateRequestId().slice(4)}`;
  const task = { taskId, appId: app.id, name, startedAt: new Date().toISOString(), pinId: taskPinId(sandboxId, taskId) };
  tasks.set(taskId, task);
  // Pinned Stop badge — the notification's Terminate stops the task without
  // tearing the sandbox down; the pinned entry also survives until the task
  // stops or the sandbox closes (see teardownSandbox).
  // The notifications service pins through show({ pinned, pinId }) — it has
  // no pin(); calling it did nothing, so the documented Stop badge never
  // appeared and the user had no way to stop a task.
  if (typeof g.Notify !== 'undefined' && typeof g.Notify.show === 'function') {
    try {
      g.Notify.show({
        title: name || `${app.name || app.id} task`,
        body: 'Stop it from the taskbar notification.',
        type: 'info',
        appName: app.name || app.id,
        appId: app.id,
        category: 'background',
        pinned: true,
        pinId: task.pinId,
        actionLabel: t('shell.notifications.terminate') || 'Terminate',
        action: () => {
          try { stopTaskInternal(sandboxId, taskId, 'stopped'); }
          finally { g.Notify.unpin?.(task.pinId); }
        },
      });
    } catch (error) {
      log('debug', 'Task Stop badge pin failed', error);
    }
  }
  return respond(webview, 'nova:background:startTask', requestId, {
    success: true, taskId, ...(name ? { name } : {}),
  });
}

function handleBackgroundStopTask({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:background:task')) {
    return respondError(webview, 'nova:background:stopTask', requestId, 'PERMISSION_DENIED', 'system:background:task permission required');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  const taskId = payload?.taskId;
  if (typeof taskId !== 'string' || !taskId) {
    return respondError(webview, 'nova:background:stopTask', requestId, 'INVALID_ARGS', 'taskId is required');
  }
  const stopped = sandboxId ? stopTaskInternal(sandboxId, taskId, 'stopped') : false;
  return respond(webview, 'nova:background:stopTask', requestId, { success: true, stopped });
}

// ── 9. Autofill broker (system:autofill — autofill.v1) ──────────────────────
//
// Credential/passkey autofill: an app registers as a provider for a set of
// types; the trusted host popup (NovaAutofillBroker.query) pushes a query into
// the provider's live sandbox and waits for nova:autofill:reply. Credentials
// only ever flow provider → the trusted broker → the requesting host surface —
// never through the requesting app sandbox.

const AUTOFILL_TYPES = new Set(['password', 'passkey', 'card', 'address']);
const AUTOFILL_FIELDS_MAX = 32;
const AUTOFILL_VALUE_MAX = 4096;
const AUTOFILL_QUERY_TIMEOUT_MS = 60 * 1000;
const AUTOFILL_SUGGESTIONS_MAX = 16;
const AUTOFILL_LABEL_MAX = 120;
const autofillProviders = new Map(); // sandboxId -> {appId, types:Set}
const autofillPending = new Map(); // callId -> {resolve, timer, sandboxId, provider}

// One suggestion the OS may show the user: a display label, a secondary
// line, and the fields that get filled when the user picks it. `fields`
// never leave the trusted host until then.
function sanitizeAutofillSuggestion(raw, index) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const fields = sanitizeAutofillFields(raw.fields);
  if (!fields) return null;
  const text = (value) => typeof value === 'string' ? value.slice(0, AUTOFILL_LABEL_MAX) : '';
  const id = typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : String(index);
  return { id, title: text(raw.title), subtitle: text(raw.subtitle), fields };
}

function sanitizeAutofillSuggestions(list) {
  if (!Array.isArray(list) || !list.length || list.length > AUTOFILL_SUGGESTIONS_MAX) return null;
  const out = [];
  for (let index = 0; index < list.length; index++) {
    const suggestion = sanitizeAutofillSuggestion(list[index], index);
    if (!suggestion) return null;
    out.push(suggestion);
  }
  return out;
}

function sanitizeAutofillFields(fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return null;
  const out = {};
  let count = 0;
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value !== 'string') return null;
    if (++count > AUTOFILL_FIELDS_MAX) return null;
    if (value.length > AUTOFILL_VALUE_MAX) return null;
    out[name] = value;
  }
  return out;
}

function handleAutofillRegisterProvider({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:autofill')) {
    return respondError(webview, 'nova:autofill:registerProvider', requestId, 'PERMISSION_DENIED', 'system:autofill permission required');
  }
  const types = payload?.types;
  if (!Array.isArray(types) || !types.length || !types.every(type => typeof type === 'string' && AUTOFILL_TYPES.has(type))) {
    return respondError(webview, 'nova:autofill:registerProvider', requestId, 'INVALID_ARGS', 'types must be a non-empty subset of password, passkey, card, address');
  }
  const sandboxId = sandboxIdOf(webview, sandbox);
  if (!sandboxId) {
    return respondError(webview, 'nova:autofill:registerProvider', requestId, 'UNAVAILABLE', 'App sandbox is not active');
  }
  autofillProviders.set(sandboxId, { appId: app.id, types: new Set(types) });
  return respond(webview, 'nova:autofill:registerProvider', requestId, { success: true, types });
}

function handleAutofillReply({ payload, requestId, app, webview, sandbox }) {
  if (!grantedFor(app, 'system:autofill')) {
    return respondError(webview, 'nova:autofill:reply', requestId, 'PERMISSION_DENIED', 'system:autofill permission required');
  }
  const callId = payload?.callId;
  if (typeof callId !== 'string' || !callId) {
    return respondError(webview, 'nova:autofill:reply', requestId, 'INVALID_ARGS', 'callId is required');
  }
  const pending = autofillPending.get(callId);
  if (!pending) {
    return respondError(webview, 'nova:autofill:reply', requestId, 'NOT_FOUND', 'Autofill query is no longer active');
  }
  // Only the provider sandbox the query was pushed to may answer it: the
  // callId identifies a credential hand-off, not a public reply slot.
  if (pending.sandboxId !== sandboxIdOf(webview, sandbox)
      || !autofillProviders.has(pending.sandboxId)) {
    return respondError(webview, 'nova:autofill:reply', requestId, 'NOT_FOUND', 'Autofill query is no longer active');
  }
  if (payload?.cancelled === true) {
    clearTimeout(pending.timer);
    autofillPending.delete(callId);
    pending.resolve({ cancelled: true });
    return respond(webview, 'nova:autofill:reply', requestId, { success: true, delivered: true });
  }
  // Validate first: a malformed reply must not consume the query, so the
  // provider can correct itself and answer again while the query lives.
  let suggestions = null;
  if (payload?.suggestions !== undefined) {
    // A list the OS presents; the user picks one and only that one is filled.
    suggestions = sanitizeAutofillSuggestions(payload.suggestions);
    if (!suggestions) {
      return respondError(webview, 'nova:autofill:reply', requestId, 'INVALID_ARGS', 'suggestions must be an array of 1 to 16 items of {id?, title?, subtitle?, fields}');
    }
  } else {
    const fields = sanitizeAutofillFields(payload?.fields);
    if (!fields) {
      return respondError(webview, 'nova:autofill:reply', requestId, 'INVALID_ARGS', 'fields must be an object of at most 32 string values of at most 4096 characters');
    }
    // A single reply is one suggestion, so the popup shows it as such.
    suggestions = [{ id: '0', title: '', subtitle: '', fields }];
  }
  clearTimeout(pending.timer);
  autofillPending.delete(callId);
  pending.resolve({ suggestions, fields: suggestions[0].fields, provider: pending.provider });
  return respond(webview, 'nova:autofill:reply', requestId, { success: true, delivered: true });
}

// Trusted-host broker surface: a host UI (or a test) calls
// NovaAutofillBroker.query({...}) — the popup that presents providers is host
// chrome (NovaAutofillUI below); the broker only routes the query to the
// provider's sandbox and awaits its reply. One provider per (type) per app;
// the most recently registered provider for a type wins.
//
// A query resolves to one of:
//   { cancelled:true, reason:'no-provider'|'provider-not-running'|'timeout'|'cancelled' }
//   { suggestions:[{id,title,subtitle,fields}], fields, provider:{appId,sandboxId,name} }
// `fields` is the first suggestion's fields, kept so a caller that predates
// suggestion lists still receives what it always did.
const NovaAutofillBroker = {
  providers(type) {
    return [...autofillProviders.entries()]
      .filter(([, provider]) => provider.types.has(type))
      .map(([sandboxId, provider]) => ({ sandboxId, appId: provider.appId }));
  },
  // Ends a query the user walked away from. The provider's late reply is
  // answered with NOT_FOUND like any expired query.
  cancel(callId) {
    const pending = autofillPending.get(callId);
    if (!pending) return false;
    clearTimeout(pending.timer);
    autofillPending.delete(callId);
    pending.resolve({ cancelled: true, reason: 'cancelled' });
    return true;
  },
  query({ type, formFields = [], origin = null, sandboxId, callId: requestedCallId, requester = null }) {
    if (!AUTOFILL_TYPES.has(type)) {
      return Promise.reject(new Error('Unknown autofill type'));
    }
    const target = sandboxId && autofillProviders.has(sandboxId)
      ? { sandboxId }
      : NovaAutofillBroker.providers(type)[0] || null;
    if (!target) {
      return Promise.resolve({ cancelled: true, reason: 'no-provider' });
    }
    const sandbox = activeSandboxes.get(target.sandboxId);
    if (!sandbox?.webview) {
      return Promise.resolve({ cancelled: true, reason: 'provider-not-running' });
    }
    const providerAppId = autofillProviders.get(target.sandboxId).appId;
    const provider = {
      appId: providerAppId,
      sandboxId: target.sandboxId,
      name: autofillProviderName(sandbox, providerAppId),
    };
    // A caller that wants to cancel the query keeps the id it chose.
    const callId = typeof requestedCallId === 'string' && /^af_[\w-]{4,64}$/.test(requestedCallId)
      ? requestedCallId
      : `af_${generateRequestId().slice(4)}`;
    const cleanFormFields = (Array.isArray(formFields) ? formFields : []).slice(0, AUTOFILL_FIELDS_MAX)
      .filter(field => field && typeof field === 'object' && typeof field.name === 'string')
      .map(field => ({ name: field.name.slice(0, 100), type: typeof field.type === 'string' ? field.type.slice(0, 32) : 'text' }));
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        autofillPending.delete(callId);
        resolve({ cancelled: true, reason: 'timeout' });
      }, AUTOFILL_QUERY_TIMEOUT_MS);
      autofillPending.set(callId, { resolve, timer, sandboxId: target.sandboxId, provider });
      respond(sandbox.webview, 'nova:autofill:query', generateRequestId(), {
        callId,
        type,
        origin: typeof origin === 'string' ? origin.slice(0, 2048) : null,
        formFields: cleanFormFields,
        // Which app's field asked, so a provider can scope what it offers.
        requester: requester && typeof requester === 'object'
          ? {
            appId: typeof requester.appId === 'string' ? requester.appId.slice(0, 128) : '',
            name: typeof requester.name === 'string' ? requester.name.slice(0, AUTOFILL_LABEL_MAX) : '',
          }
          : null,
      });
    });
  },
};

// The name shown next to a suggestion: the provider app's registered name,
// falling back to its id. An app never supplies this text itself.
function autofillProviderName(sandbox, appId) {
  const registryApp = typeof g.AppRegistry?.getApp === 'function' ? g.AppRegistry.getApp(appId) : null;
  const name = sandbox?.app?.name || sandbox?.manifest?.name || registryApp?.name || g.OS?.apps?.[appId]?.name;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, AUTOFILL_LABEL_MAX) : appId;
}

// ── 9b. Autofill host UI (no permission on the requesting side) ─────────────
//
// The OS-drawn suggestion popup. When the user focuses a fillable field in an
// app, the guest shim reports it (nova:autofill:focus); the host asks every
// provider for that field kind, shows the merged list in its own chrome over
// the app, and on an explicit click or Enter writes exactly one value into
// exactly that field (nova:autofill:fill). The list itself never enters the
// requesting app: it is drawn by the host and only the picked value goes back.
//
// The requesting app supplies the focus report, so it is untrusted input:
// it can make the popup appear at a field of its choosing (the user still
// has to pick), never read what the popup shows. This is the same phishing
// surface every browser autofill has, which is why every suggestion carries
// the provider's name and secrets are masked.

const AUTOFILL_FOCUS_RATE_MAX = 30;        // focus reports per app per minute
const AUTOFILL_FIELD_KIND_TYPE = Object.freeze({ password: 'password', passkey: 'passkey', card: 'card', address: 'address' });
const AUTOFILL_STATUS_AUTOCLOSE_MS = 2500;
const AUTOFILL_SECRET_KEY = /pass|secret|pin|cvv|csc|security.?code|otp|token/i;
const AUTOFILL_CARD_KEY = /^(cc-?(number|num)|card(number|no)|pan)$/i;
let autofillSession = null;                // the one open popup, if any
let autofillSessionSeq = 0;

function closeAutofill(reason = 'closed') {
  const session = autofillSession;
  if (!session) return false;
  autofillSession = null;
  for (const callId of session.callIds) NovaAutofillBroker.cancel(callId);
  session.callIds.clear();
  if (session.el) session.el.remove();
  session.el = null;
  if (session.watchFrame) cancelAnimationFrame(session.watchFrame);
  session.watchFrame = null;
  clearTimeout(session.statusTimer);
  session.statusTimer = null;
  if (session.detachWindowListeners) session.detachWindowListeners();
  session.detachWindowListeners = null;
  // Tell the guest the popup is gone so it stops forwarding keys.
  if (reason !== 'filled') {
    try { respond(session.webview, 'nova:autofill:state', generateRequestId(), { focusId: session.focusId, open: false }); } catch (_) { /* guest gone */ }
  }
  return true;
}

function closeAutofillForSandbox(sandboxId) {
  if (autofillSession && autofillSession.sandboxId === sandboxId) closeAutofill('app-closed');
}

// Which value of a suggestion goes into the field that asked. Secrets go
// only into a password box; anything else is matched by field name, then by
// the autocomplete hint, then the first non-secret value.
function autofillValueFor(fields, field) {
  const entries = Object.entries(fields || {});
  if (!entries.length) return null;
  const secretOf = () => entries.find(([key]) => AUTOFILL_SECRET_KEY.test(key))?.[1] ?? null;
  // Only a password box receives a secret.
  if (field.type === 'password' || field.kind === 'passkey') {
    return entries.find(([key]) => /^pass(word)?$/i.test(key))?.[1] ?? secretOf() ?? null;
  }
  if (field.kind === 'card') {
    return entries.find(([key]) => AUTOFILL_CARD_KEY.test(key))?.[1] ?? entries.find(([key]) => !AUTOFILL_SECRET_KEY.test(key))?.[1] ?? null;
  }
  const name = String(field.name || '').toLowerCase();
  const byName = name ? entries.find(([key]) => key.toLowerCase() === name) : null;
  if (byName) return byName[1];
  const hint = String(field.autocomplete || '').toLowerCase().split(/\s+/).filter(Boolean);
  for (const token of hint) {
    const match = entries.find(([key]) => key.toLowerCase() === token || key.toLowerCase().endsWith('-' + token) || key.toLowerCase().endsWith(token));
    if (match) return match[1];
  }
  return entries.find(([key]) => !AUTOFILL_SECRET_KEY.test(key))?.[1] ?? null;
}

function maskAutofillValue(key, value, kind) {
  const text = String(value ?? '');
  if (AUTOFILL_SECRET_KEY.test(key)) return '••••••••';
  if (AUTOFILL_CARD_KEY.test(key) || (kind === 'card' && /^\d[\d -]{7,}$/.test(text))) {
    const digits = text.replace(/\D/g, '');
    return digits.length >= 8 ? '•••• ' + digits.slice(-4) : '••••••••';
  }
  return text.length > 60 ? text.slice(0, 57) + '…' : text;
}

// What the popup shows for one suggestion. The provider may supply a title
// and subtitle; otherwise they are derived from the fields, with secrets
// masked everywhere.
function describeAutofillSuggestion(suggestion, kind) {
  const entries = Object.entries(suggestion.fields);
  const secret = entries.find(([key]) => AUTOFILL_SECRET_KEY.test(key));
  const shown = entries.find(([key]) => secret ? key !== secret[0] : true);
  const masked = secret ? maskAutofillValue(secret[0], secret[1], kind) : '';
  const title = suggestion.title
    || (shown ? maskAutofillValue(shown[0], shown[1], kind) : '')
    || (kind === 'password' ? (t('shell.autofill.password') || 'Password') : (t('shell.autofill.suggestion') || 'Suggestion'));
  const subtitle = suggestion.subtitle || masked || (shown && secret === null ? '' : entries.length > 1 ? (t('shell.autofill.moreFields', { count: entries.length }) || `${entries.length} fields`) : '');
  return { title, subtitle };
}

function autofillAnchorRect(session) {
  const webviewRect = session.webview?.getBoundingClientRect?.();
  if (!webviewRect) return null;
  const field = session.field;
  const scaleX = field.viewport?.width > 0 ? webviewRect.width / field.viewport.width : 1;
  const scaleY = field.viewport?.height > 0 ? webviewRect.height / field.viewport.height : 1;
  const rect = field.rect || { x: 0, y: 0, width: webviewRect.width, height: 0 };
  return {
    left: webviewRect.left + rect.x * scaleX,
    top: webviewRect.top + rect.y * scaleY,
    width: rect.width * scaleX,
    height: rect.height * scaleY,
  };
}

function positionAutofillPopup(session) {
  const el = session.el;
  const anchor = autofillAnchorRect(session);
  if (!el || !anchor) return;
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
  const margin = 8;
  const gap = 4;
  const anchorBottom = anchor.top + anchor.height;
  const availableBelow = viewportHeight - anchorBottom - margin - gap;
  const availableAbove = anchor.top - margin - gap;
  const openAbove = availableBelow < 120 && availableAbove > availableBelow;
  const availableHeight = Math.max(64, openAbove ? availableAbove : availableBelow);
  el.style.maxWidth = `${Math.max(0, viewportWidth - margin * 2)}px`;
  el.style.width = 'max-content';
  const naturalWidth = el.getBoundingClientRect().width;
  const width = Math.min(Math.max(anchor.width, Math.min(280, naturalWidth), naturalWidth), viewportWidth - margin * 2);
  // Physical coordinates: the popup hugs the field's inline start, which is
  // the left edge in LTR and the right edge in RTL.
  const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
  const preferredLeft = rtl ? anchor.left + anchor.width - width : anchor.left;
  const left = Math.min(Math.max(margin, preferredLeft), Math.max(margin, viewportWidth - width - margin));
  el.style.width = `${width}px`;
  el.style.maxHeight = `${Math.min(320, availableHeight)}px`;
  el.style.left = `${left}px`;
  el.style.right = 'auto';
  if (openAbove) {
    el.style.top = 'auto';
    el.style.bottom = `${Math.max(margin, viewportHeight - anchor.top + gap)}px`;
  } else {
    el.style.bottom = 'auto';
    el.style.top = `${Math.min(anchorBottom + gap, viewportHeight - margin)}px`;
  }
}

function renderAutofillStatus(session, text, isError = false, busy = false) {
  const el = session.el;
  el.textContent = '';
  el.setAttribute('aria-busy', busy ? 'true' : 'false');
  el.removeAttribute('aria-activedescendant');
  const status = document.createElement('div');
  status.className = 'nova-autofill-status' + (isError ? ' error' : '');
  status.setAttribute('role', 'status');
  status.textContent = text;
  el.appendChild(status);
  session.options = [];
  session.activeIndex = -1;
  session.live.textContent = text;
}

function renderAutofillOptions(session) {
  const el = session.el;
  const kind = session.field.kind;
  el.textContent = '';
  el.setAttribute('aria-busy', 'false');
  session.options = [];
  session.activeIndex = -1;
  const groups = new Map();
  for (const item of session.items) {
    if (!groups.has(item.provider.name)) groups.set(item.provider.name, []);
    groups.get(item.provider.name).push(item);
  }
  for (const [providerName, items] of groups) {
    const heading = document.createElement('div');
    heading.className = 'nova-autofill-provider';
    heading.setAttribute('role', 'presentation');
    heading.textContent = providerName;
    el.appendChild(heading);
    for (const item of items) {
      const option = document.createElement('div');
      option.className = 'nova-autofill-option';
      option.id = `nova-autofill-option-${session.seq}-${session.options.length}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.tabIndex = -1;
      const description = describeAutofillSuggestion(item.suggestion, kind);
      const title = document.createElement('span');
      title.className = 'nova-autofill-title';
      title.dir = 'auto';
      title.textContent = description.title;
      option.appendChild(title);
      if (description.subtitle) {
        const subtitle = document.createElement('span');
        subtitle.className = 'nova-autofill-subtitle';
        subtitle.dir = 'auto';
        subtitle.textContent = description.subtitle;
        option.appendChild(subtitle);
      }
      const index = session.options.length;
      // mousedown, not click: the guest keeps focus, so no focus shuffle
      // can close the popup between the press and the release.
      option.addEventListener('mousedown', (event) => {
        event.preventDefault();
        if (autofillSession === session) fillAutofill(session, index);
      });
      el.appendChild(option);
      session.options.push({ el: option, item });
    }
  }
  const count = session.options.length;
  // From now on the guest forwards the field's arrow/Enter/Escape keys.
  if (count) {
    try { respond(session.webview, 'nova:autofill:state', generateRequestId(), { focusId: session.focusId, open: true }); } catch (_) { /* guest gone */ }
  }
  session.live.textContent = count
    ? (t('shell.autofill.announced', { count }) || `${count} autofill suggestions. Use the arrow keys to move and Enter to fill.`)
    : '';
}

function setAutofillActive(session, index) {
  const count = session.options.length;
  if (!count) return;
  session.activeIndex = ((index % count) + count) % count;
  session.options.forEach(({ el }, i) => el.setAttribute('aria-selected', i === session.activeIndex ? 'true' : 'false'));
  const active = session.options[session.activeIndex].el;
  session.el.setAttribute('aria-activedescendant', active.id);
  active.scrollIntoView?.({ block: 'nearest' });
}

function fillAutofill(session, index) {
  const entry = session.options[index];
  if (!entry) return;
  const value = autofillValueFor(entry.item.suggestion.fields, session.field);
  if (value === null) return;
  try {
    respond(session.webview, 'nova:autofill:fill', generateRequestId(), { focusId: session.focusId, value });
  } catch (_) { /* guest gone */ }
  closeAutofill('filled');
}

function openAutofill(session) {
  if (typeof document === 'undefined' || !document.body) return;
  const el = document.createElement('div');
  el.className = 'nova-autofill-popup nova-select-popup';
  el.id = `nova-autofill-popup-${session.seq}`;
  el.setAttribute('role', 'listbox');
  el.setAttribute('aria-label', t('shell.autofill.label') || 'Autofill suggestions');
  el.setAttribute('aria-busy', 'true');
  const live = document.createElement('div');
  live.className = 'nova-autofill-live';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  document.body.appendChild(live);
  session.el = el;
  session.live = live;
  document.body.appendChild(el);
  renderAutofillStatus(session, t('shell.autofill.loading') || 'Searching…', false, true);
  positionAutofillPopup(session);

  // The popup must stay glued to the field: the OS window moving or being
  // resized, or the app window being dragged inside the desktop, all move
  // the webview under it. Watch the anchor and close when it moves.
  const anchor = autofillAnchorRect(session);
  const watch = () => {
    if (autofillSession !== session) return;
    const now = autofillAnchorRect(session);
    if (!now || !anchor || now.left !== anchor.left || now.top !== anchor.top || now.width !== anchor.width || now.height !== anchor.height) {
      closeAutofill('moved');
      return;
    }
    session.watchFrame = requestAnimationFrame(watch);
  };
  session.watchFrame = requestAnimationFrame(watch);
  const onWindowBlur = () => closeAutofill('blur');
  const onOutsidePointer = (event) => { if (event.target !== el && !el.contains(event.target)) closeAutofill('outside'); };
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('pointerdown', onOutsidePointer, true);
  const nwWindow = typeof g.nw !== 'undefined' && typeof g.nw.Window?.get === 'function' ? g.nw.Window.get() : null;
  const onNwMove = () => closeAutofill('moved');
  nwWindow?.on?.('move', onNwMove);
  nwWindow?.on?.('resize', onNwMove);
  session.detachWindowListeners = () => {
    window.removeEventListener('blur', onWindowBlur);
    document.removeEventListener('pointerdown', onOutsidePointer, true);
    try { nwWindow?.removeListener?.('move', onNwMove); nwWindow?.removeListener?.('resize', onNwMove); } catch (_) { /* already gone */ }
    live.remove();
  };
}

function scheduleAutofillClose(session, delay) {
  clearTimeout(session.statusTimer);
  session.statusTimer = setTimeout(() => {
    if (autofillSession === session) closeAutofill('dismissed');
  }, delay);
}

async function queryAutofillProviders(session) {
  const kind = session.field.kind;
  const callIds = new Set();
  const settled = NovaAutofillBroker.providers(kind).map((provider) => {
    const callId = `af_ui_${generateRequestId().slice(4)}`;
    callIds.add(callId);
    return NovaAutofillBroker.query({
      type: AUTOFILL_FIELD_KIND_TYPE[kind],
      formFields: [{ name: session.field.name, type: session.field.type }],
      sandboxId: provider.sandboxId,
      callId,
      requester: { appId: session.app.id, name: session.app.name },
    }).then((result) => ({ provider, result }), (error) => ({ provider, result: { cancelled: true, reason: 'error', error } }));
  });
  session.callIds = callIds;
  session.providerAppIds = new Set(NovaAutofillBroker.providers(kind).map((provider) => provider.appId));
  const answers = await Promise.all(settled);
  // The user may have moved to another field, scrolled, or closed the app
  // while the providers were thinking: a reply for that field is dropped.
  if (autofillSession !== session) return;
  callIds.clear();
  const items = [];
  let failures = 0;
  for (const { provider, result } of answers) {
    if (result?.suggestions?.length) {
      for (const suggestion of result.suggestions) {
        items.push({ provider: result.provider || provider, suggestion });
      }
    } else if (!result?.cancelled || result.reason === 'timeout' || result.reason === 'error') {
      failures += 1;
    }
  }
  if (items.length) {
    session.items = items;
    renderAutofillOptions(session);
    positionAutofillPopup(session);
    return;
  }
  if (!NovaAutofillBroker.providers(kind).length) {
    renderAutofillStatus(session, t('shell.autofill.noProvider') || 'No autofill provider is available');
  } else if (failures === answers.length) {
    renderAutofillStatus(session, t('shell.autofill.providerError') || 'The autofill provider did not answer', true);
  } else {
    renderAutofillStatus(session, t('shell.autofill.noResults') || 'No suggestions');
  }
  positionAutofillPopup(session);
  scheduleAutofillClose(session, AUTOFILL_STATUS_AUTOCLOSE_MS);
}

function handleAutofillFocus({ payload, app, webview, sandbox }) {
  if (!checkRateLimit(`autofill-focus:${app.id}`, AUTOFILL_FOCUS_RATE_MAX)) return null;
  const sandboxId = sandboxIdOf(webview, sandbox);
  const kind = AUTOFILL_FIELD_KIND_TYPE[payload?.kind] ? payload.kind : null;
  const rect = payload?.rect;
  if (!sandboxId || !kind || !rect || typeof webview?.getBoundingClientRect !== 'function') return null;
  closeAutofill('refocused');
  const session = {
    seq: ++autofillSessionSeq,
    focusId: typeof payload.focusId === 'string' ? payload.focusId.slice(0, 64) : '',
    sandboxId,
    app,
    webview,
    field: {
      kind,
      name: typeof payload.name === 'string' ? payload.name.slice(0, 100) : '',
      type: typeof payload.type === 'string' ? payload.type.slice(0, 32) : 'text',
      autocomplete: typeof payload.autocomplete === 'string' ? payload.autocomplete.slice(0, 100) : '',
      rect: {
        x: Number(rect.x) || 0, y: Number(rect.y) || 0,
        width: Math.max(0, Math.min(Number(rect.width) || 0, 10000)),
        height: Math.max(0, Math.min(Number(rect.height) || 0, 10000)),
      },
      viewport: {
        width: Math.max(1, Math.min(Number(payload?.viewport?.width) || 1, 100000)),
        height: Math.max(1, Math.min(Number(payload?.viewport?.height) || 1, 100000)),
      },
    },
    items: [], options: [], activeIndex: -1, callIds: new Set(),
    el: null, live: null, watchFrame: null, statusTimer: null, detachWindowListeners: null,
  };
  autofillSession = session;
  openAutofill(session);
  queryAutofillProviders(session).catch(() => {
    if (autofillSession === session) {
      renderAutofillStatus(session, t('shell.autofill.providerError') || 'The autofill provider did not answer', true);
      scheduleAutofillClose(session, AUTOFILL_STATUS_AUTOCLOSE_MS);
    }
  });
  return null;
}

function handleAutofillBlur({ payload }) {
  const session = autofillSession;
  if (session && session.focusId === payload?.focusId) closeAutofill('blur');
  return null;
}

function handleAutofillDismiss({ payload }) {
  const session = autofillSession;
  if (session && session.focusId === payload?.focusId) closeAutofill('dismissed');
  return null;
}

function handleAutofillKey({ payload }) {
  const session = autofillSession;
  if (!session || session.focusId !== payload?.focusId) return null;
  const key = payload.key;
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (!session.options.length) return null;
    setAutofillActive(session, key === 'ArrowDown' ? session.activeIndex + 1 : session.activeIndex <= 0 ? session.options.length - 1 : session.activeIndex - 1);
  } else if (key === 'Enter') {
    if (session.activeIndex >= 0) fillAutofill(session, session.activeIndex);
    else if (session.options.length === 1) fillAutofill(session, 0);
    else closeAutofill('dismissed');
  } else if (key === 'Escape') {
    closeAutofill('dismissed');
  }
  return null;
}

// ── 10. Auth verification (auth.v1 — ungated, 5/min) ────────────────────────
//
// nova:auth:verify shows the trusted host PIN/passphrase/WebAuthn
// re-verification dialog and resolves true/false. The secret travels only
// dialog → SessionManager.unlock (the /api/auth/reverify round trip); the app
// sandbox only ever receives the boolean.

const AUTH_VERIFY_RATE_MAX = 5;
const AUTH_REASON_MAX = 200;
const authVerifyRateLogs = new Map(); // appId -> array of timestamps

const AUTH_VERIFY_CSS = `
#nova-auth-verify { position:fixed; inset:0; z-index:99999; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,.55); font-family:var(--font-ui,system-ui,sans-serif); }
#nova-auth-verify .nav-card { box-sizing:border-box; width:min(92vw,380px); padding:22px 24px 20px; border:1px solid var(--border-default,rgba(255,255,255,.12)); border-radius:var(--r-md,14px); background:color-mix(in srgb,var(--bg-base,#07090f) 82%,transparent); backdrop-filter:blur(18px) saturate(1.15); box-shadow:0 24px 80px rgba(0,0,0,.6); color:var(--text-primary,#e6edf3); font-size:14px; }
#nova-auth-verify .nav-title { margin:0 0 6px; font-size:16px; font-weight:650; letter-spacing:-.01em; }
#nova-auth-verify .nav-sub { margin:0; line-height:1.5; color:var(--text-secondary,#adbac7); }
#nova-auth-verify .nav-reason { margin:6px 0 0; font-size:12.5px; line-height:1.45; color:var(--text-muted,#8b949e); }
#nova-auth-verify .nav-input { box-sizing:border-box; width:100%; margin:16px 0 18px; padding:9px 12px; border:1px solid var(--border-default,rgba(255,255,255,.12)); border-radius:var(--r-xs,6px); background:rgba(0,0,0,.28); color:inherit; font:inherit; outline:0; }
#nova-auth-verify .nav-input::placeholder { color:var(--text-muted,#8b949e); }
#nova-auth-verify .nav-input:focus { border-color:var(--accent,#58a6ff); box-shadow:0 0 0 3px var(--accent-muted,rgba(88,166,255,.15)); }
#nova-auth-verify .nav-actions { display:flex; justify-content:flex-end; gap:8px; }
#nova-auth-verify .nav-btn { padding:7px 16px; border:1px solid var(--border-default,rgba(255,255,255,.12)); border-radius:var(--r-xs,6px); background:rgba(255,255,255,.05); color:inherit; font:inherit; cursor:pointer; transition:background .12s,border-color .12s; }
#nova-auth-verify .nav-btn:hover { background:rgba(255,255,255,.1); }
#nova-auth-verify .nav-btn:focus-visible { outline:2px solid var(--accent,#58a6ff); outline-offset:2px; }
#nova-auth-verify .nav-primary { border-color:transparent; background:var(--accent,#58a6ff); color:#07090f; font-weight:600; }
#nova-auth-verify .nav-primary:hover { background:var(--accent-hover,#79b8ff); }
@media (prefers-reduced-motion:no-preference) { #nova-auth-verify .nav-card { animation:nav-in .18s cubic-bezier(.16,1,.3,1); } }
@keyframes nav-in { from { opacity:0; transform:translateY(8px) scale(.98); } }
`;

async function showAuthVerifyDialog(app, reason) {
  const dialogHost = typeof document !== 'undefined' ? document.body : null;
  if (!dialogHost) {
    return { ok: false, code: 'UNAVAILABLE', message: 'Auth verification dialog is unavailable' };
  }
  return new Promise((resolve) => {
    try {
      const overlay = document.createElement('div');
      overlay.id = 'nova-auth-verify';
      const style = document.createElement('style');
      style.textContent = AUTH_VERIFY_CSS;
      const card = document.createElement('form');
      card.className = 'nav-card';
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-labelledby', 'nova-auth-verify-title');
      const title = document.createElement('h3');
      title.id = 'nova-auth-verify-title';
      title.className = 'nav-title';
      title.textContent = 'Verify it is you';
      const sub = document.createElement('p');
      sub.className = 'nav-sub';
      sub.textContent = `${app?.name || 'This app'} asks you to re-enter your PIN or passphrase.`;
      const input = document.createElement('input');
      input.className = 'nav-input';
      input.type = 'password';
      input.placeholder = 'PIN or passphrase';
      input.autocomplete = 'off';
      input.setAttribute('aria-label', 'PIN or passphrase');
      const buttons = document.createElement('div');
      buttons.className = 'nav-actions';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'nav-btn';
      cancel.textContent = 'Cancel';
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.className = 'nav-btn nav-primary';
      submit.textContent = 'Verify';
      buttons.append(cancel, submit);
      card.append(title, sub);
      if (reason) {
        const why = document.createElement('p');
        why.className = 'nav-reason';
        why.textContent = `Reason: ${reason}`;
        card.append(why);
      }
      card.append(input, buttons);
      overlay.append(style, card);
      dialogHost.appendChild(overlay);
      input.focus();
      const done = (secret) => {
        overlay.remove();
        if (secret === null) resolve({ ok: false, cancelled: true });
        else resolve({ ok: true, secret });
      };
      cancel.addEventListener('click', () => done(null));
      overlay.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { event.preventDefault(); done(null); }
      });
      card.addEventListener('submit', (event) => {
        event.preventDefault();
        done(input.value);
      });
    } catch (error) {
      resolve({ ok: false, code: 'UNAVAILABLE', message: 'Auth verification dialog is unavailable' });
    }
  }).then(async (dialogOutcome) => {
    if (!dialogOutcome.ok || dialogOutcome.cancelled) return dialogOutcome.cancelled ? { cancelled: true } : dialogOutcome;
    if (typeof g.SessionManager?.unlock !== 'function') {
      return { ok: false, code: 'UNAVAILABLE', message: 'Session re-verification is unavailable' };
    }
    try {
      const result = await g.SessionManager.unlock(dialogOutcome.secret);
      return result?.ok === true ? { ok: true } : { ok: false, code: 'VERIFY_FAILED' };
    } catch (_) {
      return { ok: false, code: 'VERIFY_FAILED' };
    }
  });
}

async function handleAuthVerify({ payload, requestId, app, webview }) {
  const now = Date.now();
  const times = (authVerifyRateLogs.get(app.id) || []).filter(time => time > now - 60_000);
  if (times.length >= AUTH_VERIFY_RATE_MAX) {
    authVerifyRateLogs.set(app.id, times);
    return respondError(webview, 'nova:auth:verify', requestId, 'RATE_LIMITED', 'Max 5 authentication verifications per minute');
  }
  times.push(now);
  authVerifyRateLogs.set(app.id, times);
  const reason = typeof payload?.reason === 'string' ? payload.reason.slice(0, AUTH_REASON_MAX) : null;
  const outcome = await showAuthVerifyDialog(app, reason);
  if (outcome?.cancelled) {
    return respond(webview, 'nova:auth:verify', requestId, { success: true, verified: false, cancelled: true });
  }
  if (outcome?.ok === true) {
    return respond(webview, 'nova:auth:verify', requestId, { success: true, verified: true });
  }
  if (outcome?.code === 'UNAVAILABLE') {
    return respondError(webview, 'nova:auth:verify', requestId, 'UNAVAILABLE', outcome.message || 'Session re-verification is unavailable');
  }
  return respond(webview, 'nova:auth:verify', requestId, { success: true, verified: false });
}

// ── 11. Multi-window & displays (window.multi.v1 / display.v1 — ungated) ───
//
// nova:window:create spawns a secondary OS window running the same app's entry
// (launch options mark it secondary so the app can route its UI); max 8 open
// windows per app. nova:window:setPosition moves one of the app's OWN
// windows. nova:display:getAll reports Chromium's display geometry.

const WINDOWS_MAX_PER_APP = 8;

function appWindowCount(appId) {
  if (typeof OS === 'undefined' || !OS?.windows) return 0;
  let count = 0;
  for (const state of OS.windows.values()) {
    if (state.appId === appId) count += 1;
  }
  return count;
}

// ── nova:window:changed fan-out (NBOSP 3.2) ─────────────────────────────────
// WM (and the window IPC handlers below) call this after every window-state
// change a sandbox should hear about: user drags, user resizes, app-driven
// move/resize/fullscreen, and close. The push reaches EVERY live sandbox of
// the window's app, so a primary window's sandbox hears its secondary
// window's changes exactly like its own (novaOS.window.onChange). Bounds are
// snapshotted before the event is delivered — 'closed' in particular fires
// while the WM state entry is still readable.
function notifyWindowChanged(state, event) {
  if (!state?.appId || typeof state.id !== 'string') return 0;
  if (!activeSandboxes.size) return 0;
  const bounds = {
    x: Number.isFinite(Number(state.x)) ? Number(state.x) : 0,
    y: Number.isFinite(Number(state.y)) ? Number(state.y) : 0,
    width: Number.isFinite(Number(state.width)) ? Number(state.width) : 0,
    height: Number.isFinite(Number(state.height)) ? Number(state.height) : 0,
  };
  let delivered = 0;
  for (const sandbox of [...activeSandboxes.values()]) {
    if (sandbox.appId !== state.appId || !sandbox.webview) continue;
    try {
      respond(sandbox.webview, 'nova:window:changed', generateRequestId(), {
        windowId: state.id,
        event,
        bounds,
      });
      delivered += 1;
    } catch (_) { /* one sandbox's push must never block the rest */ }
  }
  return delivered;
}

// Shared precondition for the app-addressable window mutations: resolve the
// target window (calling sandbox's own by default), verify it belongs to the
// calling app, and hand back the WM state. Returns either { state } or an
// already-sent error response on the CALLING webview.
function resolveOwnWindowState(channel, payload, requestId, app, webview, sandbox) {
  if (typeof OS === 'undefined' || typeof WM === 'undefined') {
    respondError(webview, channel, requestId, 'UNAVAILABLE', 'Window manager not available');
    return { error: true };
  }
  const windowId = typeof payload?.windowId === 'string' && payload.windowId
    ? payload.windowId
    : sandbox?.windowId || null;
  const state = windowId && OS.windows?.get ? OS.windows.get(windowId) : null;
  if (!state) {
    respondError(webview, channel, requestId, 'NOT_FOUND', 'Window not found');
    return { error: true };
  }
  if (state.appId !== app.id) {
    respondError(webview, channel, requestId, 'PERMISSION_DENIED', 'That window belongs to another app');
    return { error: true };
  }
  return { state };
}

async function handleWindowCreate({ payload, requestId, app, webview }) {
  if (appWindowCount(app.id) >= WINDOWS_MAX_PER_APP) {
    return respondError(webview, 'nova:window:create', requestId, 'RESOURCE_LIMIT', 'An app may have at most 8 open windows');
  }
  if (typeof WM === 'undefined' || typeof WM.createWindow !== 'function') {
    return respondError(webview, 'nova:window:create', requestId, 'UNAVAILABLE', 'Window manager not available');
  }
  const options = (payload?.options && typeof payload.options === 'object' && !Array.isArray(payload.options)) ? payload.options : {};
  const launch = {};
  for (const key of ['width', 'height', 'x', 'y']) {
    if (typeof options[key] === 'number' && Number.isFinite(options[key])) launch[key] = options[key];
  }
  for (const key of ['fullscreen', 'frame', 'alwaysOnTop']) {
    if (typeof options[key] === 'boolean') launch[key] = options[key];
  }
  const title = typeof options.title === 'string' ? options.title.slice(0, 200) : null;
  try {
    const win = WM.createWindow(app.id, launch);
    if (!win) {
      return respondError(webview, 'nova:window:create', requestId, 'UNAVAILABLE', 'Window could not be created');
    }
    if (title) {
      try {
        const state = typeof OS !== 'undefined' ? OS.windows.get(win.id) : null;
        if (state) {
          state.titleText.textContent = title;
        }
      } catch (_) { /* best-effort title */ }
    }
    // Launch-option flags the WM itself owns (frame / alwaysOnTop) may need a
    // post-create application for the created window — the createWindow
    // options path only understands fullscreen natively today.
    try {
      const state = typeof OS !== 'undefined' ? OS.windows.get(win.id) : null;
      if (state && options.alwaysOnTop === true && WM.setAlwaysOnTop) {
        WM.setAlwaysOnTop(win.id, true);
      }
    } catch (_) { /* best-effort flag */ }
    return respond(webview, 'nova:window:create', requestId, { success: true, windowId: win.id });
  } catch (error) {
    return respondError(webview, 'nova:window:create', requestId, 'ERROR', error?.message || 'Window creation failed');
  }
}

async function handleWindowSetPosition({ payload, requestId, app, webview, sandbox }) {
  if (typeof OS === 'undefined' || typeof WM === 'undefined') {
    return respondError(webview, 'nova:window:setPosition', requestId, 'UNAVAILABLE', 'Window manager not available');
  }
  const { x, y } = payload ?? {};
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    return respondError(webview, 'nova:window:setPosition', requestId, 'INVALID_ARGS', 'x and y must be finite numbers');
  }
  const windowId = typeof payload?.windowId === 'string' && payload.windowId
    ? payload.windowId
    : sandbox?.windowId || null;
  const state = windowId ? OS.windows.get(windowId) : null;
  if (!state) {
    return respondError(webview, 'nova:window:setPosition', requestId, 'NOT_FOUND', 'Window not found');
  }
  if (state.appId !== app.id) {
    return respondError(webview, 'nova:window:setPosition', requestId, 'PERMISSION_DENIED', 'That window belongs to another app');
  }
  // Reject before touching state: a rejected call used to overwrite the
  // maximized window's restore position.
  if (state.maximized) {
    return respondError(webview, 'nova:window:setPosition', requestId, 'INVALID_OPERATION', 'Unmaximize the window before setting its position');
  }
  const clamped = typeof WM.clampWindowRect === 'function'
    ? WM.clampWindowRect(state, x, y, state.width, state.height, WM.getWorkArea?.())
    : { x, y, w: state.width, h: state.height };
  state.x = clamped.x;
  state.y = clamped.y;
  state.element.style.left = `${state.x}px`;
  state.element.style.top = `${state.y}px`;
  notifyWindowChanged(state, 'moved');
  return respond(webview, 'nova:window:setPosition', requestId, { success: true, x: state.x, y: state.y });
}

// ── NBOSP 3.2 window controls (all ungated — the app's own windows only) ──

async function handleWindowSetFullscreen({ payload, requestId, app, webview, sandbox }) {
  const fullscreen = payload?.fullscreen === undefined ? true : payload.fullscreen === true;
  const resolved = resolveOwnWindowState('nova:window:setFullscreen', payload, requestId, app, webview, sandbox);
  if (resolved.error) return;
  const { state } = resolved;
  if (typeof WM.setFullscreen !== 'function') {
    return respondError(webview, 'nova:window:setFullscreen', requestId, 'UNAVAILABLE', 'Window manager not available');
  }
  WM.setFullscreen(state.id, fullscreen);
  return respond(webview, 'nova:window:setFullscreen', requestId, {
    success: true, fullscreen: state.fullscreen === true,
  });
}

async function handleWindowSetAlwaysOnTop({ payload, requestId, app, webview, sandbox }) {
  if (typeof payload?.alwaysOnTop !== 'boolean') {
    return respondError(webview, 'nova:window:setAlwaysOnTop', requestId, 'INVALID_ARGS', 'alwaysOnTop must be a boolean');
  }
  const resolved = resolveOwnWindowState('nova:window:setAlwaysOnTop', payload, requestId, app, webview, sandbox);
  if (resolved.error) return;
  const { state } = resolved;
  if (typeof WM.setAlwaysOnTop !== 'function') {
    return respondError(webview, 'nova:window:setAlwaysOnTop', requestId, 'UNAVAILABLE', 'Window manager not available');
  }
  WM.setAlwaysOnTop(state.id, payload.alwaysOnTop);
  return respond(webview, 'nova:window:setAlwaysOnTop', requestId, {
    success: true, alwaysOnTop: state.alwaysOnTop === true,
  });
}

async function handleWindowSetPictureInPicture({ payload, requestId, app, webview, sandbox }) {
  const channel = 'nova:window:setPictureInPicture';
  if (typeof payload?.enabled !== 'boolean') {
    return respondError(webview, channel, requestId, 'INVALID_ARGS', 'enabled must be a boolean');
  }
  const resolved = resolveOwnWindowState(channel, payload, requestId, app, webview, sandbox);
  if (resolved.error) return;
  const { state } = resolved;
  if (typeof WM.setPictureInPicture !== 'function') {
    return respondError(webview, channel, requestId, 'UNAVAILABLE', 'Window manager not available');
  }
  // An offer asks for the floating video player; without one the window itself shrinks.
  if (payload.enabled && payload.offer !== undefined) {
    if (typeof payload.offer !== 'string' || payload.offer.length > 65536) {
      return respondError(webview, channel, requestId, 'INVALID_ARGS', 'offer must be an SDP string of at most 64 KiB');
    }
    try {
      const answer = await WM.openPipPlayer(state.id, payload.offer);
      return respond(webview, channel, requestId, { success: true, enabled: true, windowId: state.id, answer });
    } catch (error) {
      return respondError(webview, channel, requestId, 'UNAVAILABLE', `Could not open the video player: ${error.message}`);
    }
  }
  if (!payload.enabled) WM.closePipPlayer(state.id);
  WM.setPictureInPicture(state.id, payload.enabled);
  return respond(webview, channel, requestId, { success: true, enabled: !!state.pip, windowId: state.id });
}

async function handleWindowFocus({ payload, requestId, app, webview, sandbox }) {
  const resolved = resolveOwnWindowState('nova:window:focus', payload, requestId, app, webview, sandbox);
  if (resolved.error) return;
  const { state } = resolved;
  if (typeof WM.focusWindow !== 'function') {
    return respondError(webview, 'nova:window:focus', requestId, 'UNAVAILABLE', 'Window manager not available');
  }
  WM.focusWindow(state.id);
  return respond(webview, 'nova:window:focus', requestId, { success: true });
}

async function handleWindowSetPointerLock({ payload, requestId, app, webview, sandbox }) {
  if (typeof payload?.locked !== 'boolean') {
    return respondError(webview, 'nova:window:setPointerLock', requestId, 'INVALID_ARGS', 'locked must be a boolean');
  }
  const resolved = resolveOwnWindowState('nova:window:setPointerLock', payload, requestId, app, webview, sandbox);
  if (resolved.error) return;
  const { state } = resolved;
  if (typeof WM.setPointerLock !== 'function') {
    return respondError(webview, 'nova:window:setPointerLock', requestId, 'UNAVAILABLE', 'Window manager not available');
  }
  WM.setPointerLock(state.id, payload.locked);
  return respond(webview, 'nova:window:setPointerLock', requestId, {
    success: true, locked: state.pointerLocked === true,
  });
}

async function handleDisplayGetAll({ payload, requestId, app, webview }) {
  // NW.js names the fields scaleFactor / work_area, and GetAllDisplays()
  // orders by display id, so the first entry is not reliably the primary. The
  // arrangement is laid out from the origin display, which is the primary.
  let displays = [];
  const screens = typeof g.nw !== 'undefined' && g.nw?.Screen?.screens;
  if (screens?.length) {
    const primary = screens.find(screen => (screen.bounds?.x ?? 0) === 0 && (screen.bounds?.y ?? 0) === 0) || screens[0];
    displays = screens.map((screen, index) => {
      const bounds = screen.bounds || {};
      return {
        id: `display-${index}`,
        index,
        x: bounds.x ?? 0,
        y: bounds.y ?? 0,
        width: bounds.width ?? 0,
        height: bounds.height ?? 0,
        scaleFactor: screen.scaleFactor || 1,
        isPrimary: screen === primary,
        workArea: screen.work_area ?? null,
      };
    });
  } else if (typeof screen !== 'undefined' && screen) {
    displays = [{
      id: 'display-0',
      index: 0,
      x: 0,
      y: 0,
      width: screen.width || (g.innerWidth || 0),
      height: screen.height || (g.innerHeight || 0),
      scaleFactor: (g.devicePixelRatio || 1),
      isPrimary: true,
      workArea: null,
    }];
  }
  // With one screen the shell's own window sits on it, so the area the window
  // manager actually keeps windows in (the screen minus the taskbar) is the
  // work area to report. WM's rectangle is in CSS pixels, like NW's bounds.
  if (displays.length === 1 && typeof g.WM?.getWorkArea === 'function') {
    let area = null;
    try { area = g.WM.getWorkArea(); } catch (_) { /* geometry below falls back to the bounds */ }
    if (area && [area.left, area.top, area.width, area.height].every(Number.isFinite)) {
      const only = displays[0];
      only.workArea = { x: only.x + area.left, y: only.y + area.top, width: area.width, height: area.height };
    }
  }
  return respond(webview, 'nova:display:getAll', requestId, {
    success: true,
    displays: displays.map(display => ({
      ...display,
      workArea: display.workArea ?? { x: display.x, y: display.y, width: display.width, height: display.height },
    })),
  });
}

// ── 12. Custom URL protocols (protocolIntent — ungated like openWith) ──────
//
// The host protocol router: manifest.handles.protocols is a selection
// declaration (like handles.extensions), so routing is user-visible behavior,
// not a grant. NovaProtocolRouter.route(url) resolves the scheme's handlers,
// prefers the saved per-scheme default, delivers protocolIntent
// {scheme, url} on launch (WM.createWindow options) or as a live
// nova:app:protocol push into an already-running sandbox.

const NovaProtocolRouter = {
  appsForScheme(scheme) {
    const normalized = String(scheme || '').toLowerCase();
    const candidates = [];
    const seen = new Set();
    const consider = (app) => {
      if (!app?.id || seen.has(app.id)) return;
      const manifest = app.manifest && typeof app.manifest === 'object' ? app.manifest : app;
      const protocols = Array.isArray(manifest?.handles?.protocols) ? manifest.handles.protocols : null;
      if (protocols && protocols.some(entry => typeof entry === 'string' && entry.replace(/:$/, '').toLowerCase() === normalized)) {
        seen.add(app.id);
        candidates.push(app);
      }
    };
    if (typeof APP_REGISTRY !== 'undefined' && Array.isArray(APP_REGISTRY)) {
      for (const candidate of APP_REGISTRY) consider(candidate);
    } else if (typeof OS !== 'undefined' && OS?.apps) {
      for (const candidate of Object.values(OS.apps)) consider(candidate);
    }
    return candidates;
  },
  protocolDefault(scheme) {
    try {
      const raw = g.localStorage?.getItem?.('novabyte:protocol-defaults');
      if (!raw) return null;
      const map = JSON.parse(raw);
      return map && typeof map[scheme] === 'string' ? map[scheme] : null;
    } catch (_) {
      return null;
    }
  },
  setProtocolDefault(scheme, appId) {
    try {
      const raw = g.localStorage?.getItem?.('novabyte:protocol-defaults');
      const map = raw ? JSON.parse(raw) : {};
      map[scheme] = appId;
      g.localStorage?.setItem?.('novabyte:protocol-defaults', JSON.stringify(map));
      return true;
    } catch (_) {
      return false;
    }
  },
  // route('myapp://open/notes') — resolves the handler and delivers the intent.
  route(url, options = {}) {
    let parsed = null;
    try {
      parsed = new URL(String(url));
    } catch (_) {
      return Promise.resolve({ cancelled: true, reason: 'invalid-url' });
    }
    const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
    if (!scheme || ['http', 'https', 'file', 'ws', 'wss'].includes(scheme)) {
      return Promise.resolve({ cancelled: true, reason: 'reserved-scheme' });
    }
    const candidates = NovaProtocolRouter.appsForScheme(scheme);
    if (!candidates.length) {
      return Promise.resolve({ cancelled: true, reason: 'no-protocol-handlers' });
    }
    const defaultId = options.appId || NovaProtocolRouter.protocolDefault(scheme);
    const target = candidates.find(candidate => candidate.id === defaultId) || candidates[0];
    const intent = { scheme, url: String(url) };
    // Live delivery: an already-running sandbox for the target app receives a
    // push instead of a second window (the user's single instance keeps
    // handling protocol opens).
    const live = [...activeSandboxes.values()].find(sandbox => sandbox.appId === target.id && !sandbox.backgrounded);
    if (live?.webview) {
      respond(live.webview, 'nova:app:protocol', generateRequestId(), intent);
      return Promise.resolve({ success: true, appId: target.id, delivered: 'live', protocolIntent: intent });
    }
    if (typeof WM === 'undefined' || typeof WM.createWindow !== 'function') {
      return Promise.resolve({ cancelled: true, reason: 'window-manager-unavailable' });
    }
    try {
      const win = WM.createWindow(target.id, { protocolIntent: intent });
      return Promise.resolve({
        success: !!win,
        appId: target.id,
        windowId: win?.id || null,
        protocolIntent: intent,
      });
    } catch (_) {
      return Promise.resolve({ cancelled: true, reason: 'launch-failed' });
    }
  },
};

// ── 13. System power & lock events (system:sleep / wake / lock) ─────────────
//
// SessionManager already emits session:suspended / session:resumed /
// session:locked onto the OS event bus; this bridge re-publishes those as the
// app-visible system:sleep / system:wake / system:lock names (all three are
// benign allowlist entries — no system:events grant, no domain gate: they carry
// no payload beyond the fact the machine slept, woke, or locked). The names
// are distinct from system:power, which stays a dormant allowlist entry.
// NW.js's own freeze/resume page-lifecycle events ride along as a second,
// hardware-level producer when the runtime delivers them.

let systemEventBridgeInstalled = false;
function ensureSystemEventBridge() {
  if (systemEventBridgeInstalled) return;
  systemEventBridgeInstalled = true;
  const events = g.OS?.events;
  if (!events?.on || !events.emit) return;
  const bridge = (sourceName, targetName, shape) => {
    try {
      events.on(sourceName, (data) => {
        try { events.emit(targetName, shape ? shape(data) : {}); } catch (_) {}
      });
    } catch (_) { /* bus optional in headless hosts */ }
  };
  bridge('session:suspended', 'system:sleep');
  bridge('session:resumed', 'system:wake');
  bridge('session:locked', 'system:lock');
  if (typeof document !== 'undefined') {
    // NW.js/Chromium page-lifecycle producers: 'freeze' reaches a backgrounded
    // renderer at suspend time, 'resume' at wake. Guarded — many hosts never
    // deliver them, and the SessionManager bridge above remains the primary
    // producer either way.
    try {
      document.addEventListener('freeze', () => {
        try { events.emit('system:sleep', {}); } catch (_) {}
      });
      document.addEventListener('resume', () => {
        try { events.emit('system:wake', {}); } catch (_) {}
      });
    } catch (_) { /* document optional */ }
  }
}

// ── 14. Sandbox-lifetime teardown ────────────────────────────────────────────
//
// lifecycle.js calls teardownSandbox(sandboxRecord) from
// cleanupSandboxRecord: every registry keyed by sandboxId releases its state
// here, pushes stop, pinned badges unpin, and background tasks report
// taskStopped with the sandbox-closed reason.

function cancelAutofillQueriesFor(sandboxId, reason) {
  for (const [callId, pending] of [...autofillPending]) {
    if (pending.sandboxId !== sandboxId) continue;
    clearTimeout(pending.timer);
    autofillPending.delete(callId);
    pending.resolve({ cancelled: true, reason });
  }
}

// Called from os.sandbox-lifecycle's handlePermissionRevoked. Host-service
// state lives in per-sandbox registries and nothing removed it when the
// permission behind it was revoked: the tray icon kept delivering actions,
// registered hotkeys, widgets, watches, tasks and provider entries stayed. The
// handlers all re-check the grant on the way in; this is the way out.
const SURFACE_REVOKERS = Object.freeze({
  'system:tray'(appId) {
    for (const [sandboxId, entry] of [...trayRegistry]) {
      if (entry.appId !== appId) continue;
      entry.el?.remove?.();
      trayRegistry.delete(sandboxId);
    }
  },
  'system:shortcuts:global'(appId) {
    for (const [sandboxId, shortcuts] of [...shortcutsRegistry]) {
      if (![...shortcuts.values()].some(entry => entry.appId === appId)) continue;
      for (const entry of shortcuts.values()) unregisterNativeShortcut(entry);
      shortcutsRegistry.delete(sandboxId);
    }
  },
  'system:widgets'(appId) {
    for (const [sandboxId, widgets] of [...widgetsRegistry]) {
      for (const [widgetId, entry] of [...widgets]) {
        if (entry.appId !== appId) continue;
        entry.el?.remove?.();
        widgets.delete(widgetId);
      }
      if (!widgets.size) widgetsRegistry.delete(sandboxId);
    }
  },
  'device:geolocation:background'(appId) {
    for (const [sandboxId, watch] of [...geoWatches]) {
      if (watch.appId === appId) stopGeoWatch(sandboxId, 'revoked');
    }
    for (const [sandboxId, fences] of [...geofences]) {
      for (const [geofenceId, fence] of [...fences]) {
        if (fence.appId === appId) fences.delete(geofenceId);
      }
      if (!fences.size) geofences.delete(sandboxId);
    }
  },
  'system:background:task'(appId) {
    for (const [sandboxId, tasks] of [...tasksRegistry]) {
      if (![...tasks.values()].some(entry => entry.appId === appId)) continue;
      for (const task of [...tasks.keys()]) stopTaskInternal(sandboxId, task, 'revoked');
      tasksRegistry.delete(sandboxId);
    }
  },
  'system:autofill'(appId) {
    // A popup showing that provider's suggestions goes with its grant.
    if (autofillSession?.providerAppIds?.has(appId)) closeAutofill('permission-revoked');
    for (const [sandboxId, provider] of [...autofillProviders]) {
      if (provider.appId !== appId) continue;
      autofillProviders.delete(sandboxId);
      cancelAutofillQueriesFor(sandboxId, 'provider-not-running');
    }
  },
});

function revokeSandboxSurfaces(appId, permission) {
  const revoke = Object.prototype.hasOwnProperty.call(SURFACE_REVOKERS, permission) ? SURFACE_REVOKERS[permission] : null;
  if (!revoke || !appId) return false;
  try {
    revoke(appId);
  } catch (error) {
    log('warn', `Could not release ${permission} surfaces for ${appId}`, error);
  }
  return true;
}

function teardownSandbox(sandboxRecord) {
  // An app that closes takes its autofill popup with it.
  try { closeAutofillForSandbox(sandboxRecord?.sandboxId); } catch (_) { /* no popup */ }
  if (!sandboxRecord?.sandboxId) return;
  const { sandboxId } = sandboxRecord;
  // Tray icon + DOM node.
  const trayEntry = trayRegistry.get(sandboxId);
  if (trayEntry) {
    trayEntry.el?.remove?.();
    trayRegistry.delete(sandboxId);
  }
  // Global shortcuts (host DOM listener + native hotkeys).
  const shortcuts = shortcutsRegistry.get(sandboxId);
  if (shortcuts) {
    for (const entry of shortcuts.values()) unregisterNativeShortcut(entry);
    shortcutsRegistry.delete(sandboxId);
  }
  // Widgets.
  const widgets = widgetsRegistry.get(sandboxId);
  if (widgets) {
    for (const entry of widgets.values()) entry.el?.remove?.();
    widgetsRegistry.delete(sandboxId);
  }
  // Geolocation watch + geofences.
  if (geoWatches.has(sandboxId)) stopGeoWatch(sandboxId);
  geofences.delete(sandboxId);
  // Background tasks — stop them silently (the sandbox is going away; the
  // taskStopped push would have nowhere to land).
  const tasks = tasksRegistry.get(sandboxId);
  if (tasks) {
    for (const task of [...tasks.values()]) {
      stopTaskInternal(sandboxId, task.taskId, null);
    }
    tasksRegistry.delete(sandboxId);
  }
  // Autofill provider registration + only the queries pushed to it.
  if (autofillProviders.delete(sandboxId)) cancelAutofillQueriesFor(sandboxId, 'provider-not-running');
  clearRateLimits(`widgets:${sandboxRecord.appId}`);
}

// ── 15. Wake-deadline bypass for running tasks ──────────────────────────────
//
// AppScheduler's endWake consults this before tearing down a wake-owned
// sandbox: while the app has at least one running background task the wake
// deadline re-arms (up to TASK_MAX_EXTENSION_MS total) instead of enforcing
// the 10 s cutoff.

function wakeDeadlineExtensionMs(sandboxId) {
  if (!hasActiveBackgroundTasks(sandboxId)) return 0;
  const tasks = tasksRegistry.get(sandboxId);
  const oldest = [...tasks.values()].reduce((min, task) => {
    const started = Date.parse(task.startedAt) || Date.now();
    return Math.min(min, started);
  }, Date.now());
  const elapsed = Date.now() - oldest;
  return Math.max(0, Math.min(TASK_MAX_EXTENSION_MS - elapsed, 10 * 1000));
}

// ── Kit assembly ─────────────────────────────────────────────────────────────

const SandboxHostServicesKit = {
  // constants (mirrored into docs §7)
  TRAY_MENU_MAX, SHORTCUTS_MAX_PER_APP, WIDGETS_MAX_PER_APP, WIDGET_UPDATE_RATE_MAX,
  PERSIST_HANDLES_MAX, GEOFENCES_MAX_PER_APP, GEOFENCE_MIN_RADIUS_M, TASKS_MAX_PER_APP,
  TASK_MAX_EXTENSION_MS, WINDOWS_MAX_PER_APP, AUTH_VERIFY_RATE_MAX,
  GEO_WATCH_INTERVAL_MIN_MS, GEO_WATCH_INTERVAL_MAX_MS,
  // handlers (registered by os.sandbox-ipc's API_HANDLERS getters)
  handleTrayCreate, handleTrayUpdate, handleTrayRemove,
  handleShortcutsRegister, handleShortcutsUnregister,
  handleWidgetsUpdate, handleWidgetsRemove,
  handleMediaGetDisplayMedia, handleMediaGetSystemAudio,
  handleFsRetainHandle, handleFsListHandles, handleFsReleaseHandle,
  handleFsTrashList, handleFsTrashRestore, handleFsTrashEmpty,
  handleGeoWatch, handleGeoUnwatch, handleGeoAddGeofence, handleGeoRemoveGeofence,
  handleBackgroundStartTask, handleBackgroundStopTask,
  handleAutofillFocus, handleAutofillBlur, handleAutofillDismiss, handleAutofillKey,
  // The open popup, if any (read-only): { focusId, sandboxId, field, options }.
  get autofillSession() { return autofillSession; },
  closeAutofill,
  handleAutofillRegisterProvider, handleAutofillReply,
  handleAuthVerify, handleWindowCreate, handleWindowSetPosition, handleDisplayGetAll,
  handleWindowSetFullscreen, handleWindowSetAlwaysOnTop, handleWindowSetPictureInPicture, handleWindowFocus, handleWindowSetPointerLock,
  notifyWindowChanged,
  // lifecycle integration (called from os.sandbox-lifecycle)
  rehydratePersistedHandles, clearPersistedHandles, teardownSandbox, revokeSandboxSurfaces,
  // scheduler integration (called from os.app-scheduler)
  hasActiveBackgroundTasks, wakeDeadlineExtensionMs,
  // boot integration (called from os.sandbox-ipc setupAPIBridge)
  ensureSystemEventBridge,
  // host surfaces
  NovaProtocolRouter, NovaAutofillBroker,
  // test/reset hook
  _resetState() {
    for (const sandboxId of [...trayRegistry.keys()]) {
      trayRegistry.get(sandboxId)?.el?.remove?.();
    }
    trayRegistry.clear();
    shortcutsRegistry.clear();
    widgetsRegistry.clear();
    geoWatches.clear();
    geofences.clear();
    tasksRegistry.clear();
    closeAutofill('reset');
    autofillProviders.clear();
    autofillPending.clear();
    authVerifyRateLogs.clear();
    rateLimitLogs.clear();
    systemEventBridgeInstalled = false;
  },
};
g.SandboxHostServicesKit = SandboxHostServicesKit;

export { SandboxHostServicesKit, NovaProtocolRouter, NovaAutofillBroker };
