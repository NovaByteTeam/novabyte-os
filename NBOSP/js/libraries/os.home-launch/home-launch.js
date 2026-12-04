'use strict';

// os.home-launch — bundled launcher and configured home-app launch.
//
// Extracted verbatim from js/core/core/boot.js (shared-JavaScript-to-
// NovaLib refactor, split map item 4): startBundledLauncher (the trusted
// in-OS-page launcher with tray preservation and the unrestricted library
// bootstrap), startConfiguredHomeApp (saved / one-session / interrupted
// home choice, root-access gate, the AppSandbox home surface and the
// launcher fallback), HOME_START_TIMEOUT_MS, launchWithTimeout,
// HOME_ONCE_SESSION_KEY and consumeSessionHomeOverride.
//
// BootState resolves through the installed global from os.boot-state. The
// orchestrator installs window.boot / window.Boot and the
// Object.defineProperty(Boot, 'startConfiguredHomeApp') getter that returns
// this library's installed global.

const BootState = (typeof window !== 'undefined' ? window : globalThis).BootState;

// ── App Loader ─────────────────────────────────────────────────────
async function startBundledLauncher() {
const launcherId = 'com.nbosp.launcher';
const app = OS.apps?.[launcherId];
if (!app) throw new Error(`Bundled launcher ${launcherId} is not registered`);
if (!window.UnrestrictedGate?.checkUnrestrictedApp) {
  throw new Error('UnrestrictedGate is unavailable');
}

const gate = await window.UnrestrictedGate.checkUnrestrictedApp(app);
if (!gate.allowed) {
  throw new Error(`UnrestrictedGate rejected ${launcherId}: ${gate.reason}`);
}

const readPackageText = (path) => {
  const encoded = app.files?.[path];
  if (typeof encoded !== 'string') throw new Error(`Launcher package is missing ${path}`);
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

const root = document.getElementById('launcher-root');
if (!root) throw new Error('Launcher root is missing from the OS page');
const entry = app.unrestrictedEntry || app.manifest?.unrestrictedEntry;
if (typeof entry !== 'string' || !entry) {
  throw new Error('Launcher package has no unrestrictedEntry');
}
const launcherHtml = readPackageText(app.entry || app.manifest?.entry || 'index.html');
const launcherStyles = readPackageText('style.css');
const launcherSource = readPackageText(entry);

let libraryApi = null;
if (Array.isArray(app.manifest?.uses) && app.manifest.uses.length > 0) {
  const prepareLibraries = window.AppSandbox?._internal?.buildUnrestrictedLibraryApi;
  if (typeof prepareLibraries !== 'function') {
    throw new Error('Unrestricted library loader is unavailable');
  }
  libraryApi = await prepareLibraries(app);
  if (!libraryApi) throw new Error('Bundled launcher libraries were not loaded');
}

// ── Tray preservation across launcher re-renders ───────────────────
// The launcher moves #system-tray-root (an OS-page element whose tray
// buttons carry the tray service's listeners — attached once, at boot)
// INSIDE its taskbar. Re-running the launcher (log off → log back in,
// user switch, per-account mount) replaces the whole launcher DOM with
// innerHTML, which would destroy the tray node with it: the fresh
// launcher then finds no #system-tray-root to re-attach and the tray
// items vanish until a full page reload. Park the node on the body
// before the wipe; the launcher script re-parents it into the new
// taskbar (and flips its display back to 'contents') moments later.
const trayRoot = document.getElementById('system-tray-root');
if (trayRoot && root.contains(trayRoot)) {
  trayRoot.style.display = 'none';
  document.body.appendChild(trayRoot);
}

root.innerHTML = launcherHtml;

let styles = document.getElementById('launcher-package-styles');
if (!styles) {
  styles = document.createElement('style');
  styles.id = 'launcher-package-styles';
  document.head.appendChild(styles);
}
styles.textContent = launcherStyles;

const script = document.createElement('script');
script.textContent = `${launcherSource}\n//# sourceURL=novaapp:${launcherId}/${entry}\n`;
const previousLibraries = window.__novaUnrestrictedLibraries;
if (libraryApi) window.__novaUnrestrictedLibraries = libraryApi;
else delete window.__novaUnrestrictedLibraries;
try {
  document.head.appendChild(script);
} catch (error) {
  libraryApi?.dispose();
  throw error;
} finally {
  if (previousLibraries === undefined) delete window.__novaUnrestrictedLibraries;
  else window.__novaUnrestrictedLibraries = previousLibraries;
}

if (typeof window.renderLaunchpad !== 'function' ||
    typeof window.toggleLaunchpad !== 'function' ||
    typeof window.renderDesktopIcons !== 'function' ||
    typeof window.updateTaskbar !== 'function') {
  libraryApi?.dispose();
  throw new Error('Launcher entry did not expose the full shell API');
}

Boot._cacheDom();
window.applyLauncherSettings(OS.settings.get.bind(OS.settings));
WM.attachTaskbar();
window.renderDesktopIcons();
window.renderLaunchpad();
window.updateTaskbar();
}

// A non-bundled Home app that hangs or crashes the page never lets boot reach
// os-booted, and init.js answers that by restarting the machine into recovery.
// Because the choice is persisted, it would do the same on every boot. So the
// attempt is marked before launch and cleared after; a marker found at startup
// means the last attempt never finished, and the default is reset.
// The pending id lives in HKNS/system/boot/homeLaunchPending via BootState
// (legacy nova_home_launch_pending stays as the fail-soft shadow).
const HOME_START_TIMEOUT_MS = 5000; // well under the 15s boot watchdog

function launchWithTimeout(promise, ms, label) {
let timer;
const timeout = new Promise((_, reject) => {
  timer = setTimeout(() => reject(new Error(`${label} did not start within ${ms}ms`)), ms);
});
return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const HOME_ONCE_SESSION_KEY = 'novabyte:home-launch-override:v1';

function consumeSessionHomeOverride() {
let serialized;
try {
  serialized = sessionStorage.getItem(HOME_ONCE_SESSION_KEY);
  if (serialized === null) return null;
  sessionStorage.removeItem(HOME_ONCE_SESSION_KEY);
} catch (error) {
  console.error('[BOOT] Could not read the one-session Home choice:', error);
  return null;
}

let staged;
try {
  staged = JSON.parse(serialized);
} catch (error) {
  console.error('[BOOT] The one-session Home choice is malformed:', error);
  return null;
}

const sessionUid = typeof SessionManager !== 'undefined'
  ? SessionManager?.state?.()?.uid
  : undefined;
const scopeUid = typeof NovaUserScope !== 'undefined'
  ? NovaUserScope?.uid?.()
  : undefined;
const activeUid = typeof sessionUid === 'string'
  ? sessionUid
  : (typeof scopeUid === 'string' ? scopeUid : '');
const candidates = DefaultApps?.getAppsForCategory?.('home');
if (!staged || staged.uid !== activeUid || typeof staged.appId !== 'string'
  || !Array.isArray(candidates) || !candidates.some(candidate => candidate.id === staged.appId)) {
  console.warn('[BOOT] Ignoring a stale or unavailable one-session Home choice');
  return null;
}
return staged.appId;
}

async function startConfiguredHomeApp() {
const bundledLauncherId = 'com.nbosp.launcher';
const savedHomeId = DefaultApps?.getDefault?.('home') || null;
const oneSessionHomeId = consumeSessionHomeOverride();
const isOneSessionHome = Boolean(oneSessionHomeId);
let selectedId = oneSessionHomeId || savedHomeId || bundledLauncherId;
const root = document.getElementById('launcher-root');
if (!root) throw new Error('Launcher root is missing from the OS page');

const interruptedId = BootState.homeLaunchPending();
if (interruptedId) {
  console.error(`[BOOT] Home app "${interruptedId}" never finished starting last time; restoring the saved Home choice`);
  BootState.clearHomeLaunchPending();
  if (selectedId !== bundledLauncherId) {
    if (selectedId === savedHomeId) DefaultApps.setDefault?.('home', null);
    selectedId = bundledLauncherId;
  }
}

if (selectedId === bundledLauncherId) {
  window.__NOVA_ACTIVE_HOME_APP_ID__ = bundledLauncherId;
  await startBundledLauncher();
} else {
  const app = OS.apps?.[selectedId];
  if (!app || !DefaultApps.getAppsForCategory('home').some(candidate => candidate.id === selectedId)) {
    console.error(`[BOOT] Selected Home app "${selectedId}" is unavailable or no longer declares the Home role; using ${bundledLauncherId}`);
    window.__NOVA_ACTIVE_HOME_APP_ID__ = bundledLauncherId;
    await startBundledLauncher();
  } else if ((app.permissions || app.manifest?.permissions || []).includes('system:root')
    && (typeof AppPermissionManager === 'undefined'
      || AppPermissionManager.isGranted('system:root', app.id) !== true)) {
    console.warn(`[BOOT] Selected Home app "${selectedId}" requires unavailable root access; using ${bundledLauncherId}`);
    if ((!isOneSessionHome || selectedId === savedHomeId)
      && typeof DefaultApps.setDefault === 'function' && !DefaultApps.setDefault('home', null)) {
      console.error(`[BOOT] Could not clear unavailable Home app "${selectedId}" from the default-app settings`);
    }
    window.__NOVA_ACTIVE_HOME_APP_ID__ = bundledLauncherId;
    root.replaceChildren();
    await startBundledLauncher();
  } else if (typeof AppSandbox === 'undefined' || typeof AppSandbox.launchHome !== 'function') {
    throw new Error('AppSandbox Home surface runtime is unavailable');
  } else {
    window.__NOVA_ACTIVE_HOME_APP_ID__ = selectedId;
    const homeContainer = document.createElement('div');
    homeContainer.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:10;';
    root.replaceChildren(homeContainer);
    BootState.setHomeLaunchPending(selectedId);
    try {
      // launchRootApp resolves null on failure (after scheduling its own
      // reload), so a falsy result has to count as a failed start.
      const launched = await launchWithTimeout(AppSandbox.launchHome(app, homeContainer), HOME_START_TIMEOUT_MS, `Home app ${selectedId}`);
      if (!launched) throw new Error('launchHome returned no surface');
      BootState.clearHomeLaunchPending();
    } catch (error) {
      console.error(`[BOOT] Failed to start selected Home app "${selectedId}"; falling back to ${bundledLauncherId}:`, error);
      BootState.clearHomeLaunchPending();
      homeContainer.remove();
      if (!isOneSessionHome || selectedId === savedHomeId) {
        DefaultApps.setDefault?.('home', null);
      }
      window.__NOVA_ACTIVE_HOME_APP_ID__ = bundledLauncherId;
      root.replaceChildren();
      await startBundledLauncher();
    }
  }
}

OS.events.on('settings:changed', ({ key }) => {
  if (key !== 'defaultApps') return;
  const nextId = DefaultApps?.getDefault?.('home') || bundledLauncherId;
  if (nextId !== window.__NOVA_ACTIVE_HOME_APP_ID__) location.reload();
});
}

const g = (typeof window !== 'undefined' ? window : globalThis);
g.startBundledLauncher = startBundledLauncher;
g.startConfiguredHomeApp = startConfiguredHomeApp;

export { startBundledLauncher, startConfiguredHomeApp, launchWithTimeout, consumeSessionHomeOverride, HOME_START_TIMEOUT_MS, HOME_ONCE_SESSION_KEY };
