// Shared harness for per-app tests (tests/apps/*.test.js).
//
// Every js/apps/<name> folder is a NovaApp: a window app ships index.html +
// app.js and registers itself through the host's global registerApp();
// a service app ships service.js and attaches a frozen service object to
// window. This harness loads either kind into a real JSDOM window the same
// way the host does — eval the script, capture what it registered — and
// hands the test the registered descriptor plus helpers to drive it.
//
// Usage (window app):
//   const { loadWindowApp, initApp } = await import('../../helpers/app-harness.js');
//   const { dom, app } = await loadWindowApp('clock');
//   const content = initApp(app);
//   // drive content.querySelector(...) — real DOM, real event handlers
//
// Usage (service app):
//   const { dom, window } = await loadServiceApp('wallpaper');
//   window.WallpaperService.apply(...)
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { evalBaseUtilsEntries } from './base-utils-libraries.js';
import { evalEntries } from './novalib-entries.js';

const APPS_BASE = new URL('../../js/apps/', import.meta.url);
// Localisation — the OS page loads the i18n engine before any app or service
// script, and the com.nbosp.localisation service registers the English
// catalogue before boot(). Mirror that ordering here: evaluate the real
// engine, then register the real en.json, so app tests exercise the same
// translation path the shell does (instead of asserting on stale hardcoded
// copies of the English strings). i18n moved verbatim into the os.i18n
// NovaLib library (phase I whole-file conversion), so the harness evaluates
// that library ENTRY (classic script, export statement stripped) inside each
// window — the exact treatment the flat file's w.eval received.
const I18N_LIB = 'os.i18n';
const EN_LOCALE_URL = new URL('../../js/apps/localisation/locales/en.json', import.meta.url);
let enCataloguePromise = null;
function enCatalogue() {
  enCataloguePromise ??= readFile(EN_LOCALE_URL, 'utf8').then(raw => JSON.parse(raw));
  return enCataloguePromise;
}
// Platform prefs helper — index.html loads it globally, so every app harness
// gets it too. Without window.NovaRegistry it falls back to the legacy
// localStorage keys, matching the pre-registry behavior these tests wrote
// their assertions against. registry-prefs moved verbatim into the
// os.registry-prefs NovaLib library (phase I whole-file conversion), so the
// harness evaluates that library ENTRY (classic script, export statement
// stripped) inside each window — the exact treatment the flat file received.
const REGISTRY_PREFS_LIB = 'os.registry-prefs';

// Host-provided globals every window app may touch. Overridable per test via
// the `stubs` option (keys listed here win unless overridden).
export function installCommonStubs(w, stubs = {}) {
  const ipcCalls = [];
  const nova = {
    calls: ipcCalls,
    ipc(type, payload) {
      ipcCalls.push({ type, payload });
      const h = stubs.novaHandlers?.[type];
      if (h) return Promise.resolve(h(payload));
      return Promise.resolve({ ok: true });
    },
    on() { return () => {}; },
    send() {},
  };
  const defaults = {
    // Desktop shell path builder (real one lives in shell-ui/desktop.js).
    AppDirs: {
      getAppDataPath: (appId, kind) => `/data/${appId}/${kind ?? 'files'}`,
      ensureAppDataFolder: () => Promise.resolve(),
      bootstrap: () => Promise.resolve(),
      syncKey: () => {},
    },
    nova,
    // v2 facade — apps probe it with optional chaining; a capabilities Set
    // plus no-op methods is enough unless a test overrides.
    novaOS: {
      capabilities: new Set(stubCapabilities(stubs)),
      apiVersion: 2,
    },
    nw: stubs.nw ?? {
      Window: { get: () => ({ on() {}, close() {}, show() {} }) },
      App: { quit() {} },
      Shell: { openExternal() {} },
    },
    fetch: stubs.fetch ?? (() => Promise.resolve({
      ok: false, status: 404, json: () => Promise.resolve({}),
    })),
    Scanner: { scanBase64: async () => ({ safe: true }) },
  };
  for (const [key, value] of Object.entries(defaults)) {
    if (stubs[key] === null) continue; // explicit null = "leave absent"
    w[key] = value;
  }
  // Escape hatch for app-specific host globals not covered above, e.g.
  // { stubs: { extra: { __novaUnrestrictedPackage: { files: {} } } } }.
  // Applied before scripts are eval'd; plain values win, functions are bound
  // to the window so `document`/`window` resolve correctly inside them.
  for (const [key, value] of Object.entries(stubs.extra ?? {})) {
    w[key] = typeof value === 'function' ? value.bind(w) : value;
  }
  // Common browser APIs jsdom lacks; inert unless an app exercises them.
  if (typeof w.matchMedia !== 'function') {
    w.matchMedia = () => ({ matches: false, media: '', addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} });
  }
  if (typeof w.ResizeObserver !== 'function') {
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  }
  if (typeof w.IntersectionObserver !== 'function') {
    w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  }
  if (typeof w.AudioContext === 'undefined' && typeof w.webkitAudioContext === 'undefined') {
    w.AudioContext = class {
      constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
      createOscillator() { return { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; }
      createGain() { return { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
    };
  }
}

function stubCapabilities(stubs) {
  return stubs.capabilities ?? [];
}

async function evalScripts(dom, appBase, scripts, extraFirst = []) {
  for (const url of extraFirst) {
    dom.window.eval(await readFile(url, 'utf8'));
  }
  for (const script of scripts) {
    dom.window.eval(await readFile(new URL(script, appBase), 'utf8'));
  }
}

/**
 * Bring the NovaI18n engine online exactly the way the OS page does: eval
 * the real core script, then register the real English catalogue into it.
 * App code under test resolves _t() through genuine lookups, so assertions
 * stay honest against the shipped locale bundle.
 */
async function installI18n(w) {
  await evalEntries(w, [I18N_LIB]);
  w.NovaI18n.registerResources({ en: await enCatalogue() });
}

/**
 * Load a window app (index.html + app.js) into JSDOM and capture what it
 * registers with registerApp().
 * @param {string} appName folder name under js/apps/
 * @param {object} [opts] { scripts, html, stubs, withBaseUtils }
 */
export async function loadWindowApp(appName, opts = {}) {
  const { scripts = ['app.js'], html = 'index.html', stubs = {}, withBaseUtils = true } = opts;
  const appBase = new URL(`${appName}/`, APPS_BASE);
  const dom = new JSDOM(await readFile(new URL(html, appBase), 'utf8'), {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: `https://localhost/js/apps/${appName}/${html}`,
  });
  installCommonStubs(dom.window, stubs);
  const registered = [];
  dom.window.registerApp = (config) => registered.push(config);
  await installI18n(dom.window);
  // base-utils was split into NovaLib libraries (tests/helpers/
  // base-utils-libraries.js). Each entry is evaluated inside the JSDOM
  // window after stripping its trailing export statement — the exact
  // classic-script treatment BASE_UTILS_URL received.
  if (withBaseUtils) await evalBaseUtilsEntries(dom.window);
  await evalEntries(dom.window, [REGISTRY_PREFS_LIB]);
  await evalScripts(dom, appBase, scripts);
  return { dom, window: dom.window, document: dom.window.document, registered, app: registered[0] ?? null };
}

/**
 * Load a service app (service.js, no html). Service scripts attach a frozen
 * object to window; they run against an empty document.
 * @param {string} appName folder name under js/apps/
 * @param {object} [opts] { scripts, stubs, withBaseUtils }
 */
export async function loadServiceApp(appName, opts = {}) {
  const { scripts = ['service.js'], stubs = {}, withBaseUtils = false } = opts;
  const appBase = new URL(`${appName}/`, APPS_BASE);
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: `https://localhost/js/apps/${appName}/service.js`,
  });
  installCommonStubs(dom.window, stubs);
  const registered = [];
  dom.window.registerApp = (config) => registered.push(config);
  await installI18n(dom.window);
  // Same split-library prelude as loadWindowApp (see above).
  if (withBaseUtils) await evalBaseUtilsEntries(dom.window);
  await evalEntries(dom.window, [REGISTRY_PREFS_LIB]);
  await evalScripts(dom, appBase, scripts);
  return { dom, window: dom.window, document: dom.window.document, registered };
}

/**
 * Run a registered app's init() against a detached content element, the way
 * the window manager does, and return the content element for querying.
 */
export function initApp(app, { state = {}, window: w, options = {} } = {}) {
  if (!app || typeof app.init !== 'function') {
    throw new TypeError('registerApp descriptor has no init()');
  }
  const doc = (w ?? globalThis.window).document;
  const content = doc.createElement('div');
  app.init(content, state, options);
  return content;
}

/** Await microtasks + a macrotask so queued promise chains settle. */
export async function settle(ms = 25) {
  await new Promise((r) => setTimeout(r, ms));
}
