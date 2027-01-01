#!/usr/bin/env node
// Renders NovaByte in plain Chromium (no NW.js) and saves screenshots of the
// shell, built-in apps and the NovaUI gallery across themes and appearance
// flags. NW.js-specific behaviour (Node integration, native dialogs, window
// chrome, the <webview> tag) is not reproduced: see "stubs" and
// "notReproduced" in the report for exactly what stands in for it.
//
// Needs the same tree a real start uses: dependencies installed and apps
// built (node build-apps.mjs). DOMPurify is copied from node_modules the way
// scripts/bootstrap.js does on prestart.
//
// Usage (from NBOSP/):
//   node tools/novaui-screenshots.mjs --probe
//   node tools/novaui-screenshots.mjs --app com.nbosp.calculator --themes nova-dark,nova-light
//   node tools/novaui-screenshots.mjs --gallery --flags all
//
// Flags:
//   --probe            boot only, capture the desktop, write the report
//   --app <id>         built-in app id to open at its default window size (repeatable)
//   --gallery          open the component gallery fixture
//   --themes <list>    comma-separated theme ids (default: all seven)
//   --flags <list>     none (default) | all | comma list of reduceMotion,highContrast,removeTransparency
//   --styles <list>    data-nova-style values (default: default; valid: default, flat)
//   --accent <hex>     accent colour to apply (default: none)
//   --matrix <kind>    standard (default) or full, see captureScenarios
//   --out <dir>        screenshot directory (default: ../novaui-shots next to the repo)
//   --data-dir <dir>   scratch server data (default: ../novaui-render-data next to the repo)
//   --port <n>         loopback port for the OS server (default: 3117)
//   --browser <path>   Chromium executable (default: newest Playwright cache build)
//   --fresh            delete the scratch data first (first-boot setup runs again)
//
// Each run writes report.json next to the images: browser version, stubs,
// polyfills, console and network errors, and the computed tokens behind
// every capture.

import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);

const NBOSP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_DIR = path.resolve(NBOSP_DIR, '..');
export const ALL_THEMES = Object.freeze(['nova-dark', 'nova-light', 'nord', 'dracula', 'catppuccin', 'tokyo-night', 'gruvbox']);
export const ALL_FLAGS = Object.freeze(['reduceMotion', 'highContrast', 'removeTransparency']);
// The kit's real style values (nova-ui.js applies only "flat"; ipc.js
// validates novaStyle against default|flat). Anything else is deleted by the
// kit's appearance sync, so capturing it would record a render that never
// differed from the default — the whitelist lives here, not in the kit.
export const ALL_STYLES = Object.freeze(['default', 'flat']);
const BOOT_TIMEOUT_MS = 120_000;

// Exported for the argument tests: the whitelist rejections here are the
// tool's contract, so they are pinned like the capture matrix is.
export function parseArgs(argv) {
  const options = {
    probe: false, app: [], gallery: false, gallerySlices: 0, themes: [...ALL_THEMES], flags: 'none',
    styles: ['default'], accent: null, matrix: 'standard',
    out: path.join(REPO_DIR, '..', 'novaui-shots'),
    dataDir: path.join(REPO_DIR, '..', 'novaui-render-data'),
    port: 3117, browser: null, fresh: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[i];
    };
    switch (arg) {
      case '--probe': options.probe = true; break;
      case '--app': options.app.push(value()); break;
      case '--gallery': options.gallery = true; break;
      case '--gallery-slices': options.gallerySlices = Number(value()); break;
      case '--themes': {
        const list = value();
        options.themes = list === 'all' ? [...ALL_THEMES] : list.split(',').map(s => s.trim()).filter(Boolean);
        break;
      }
      case '--flags': options.flags = value(); break;
      case '--styles': options.styles = value().split(',').map(s => s.trim()).filter(Boolean); break;
      case '--accent': options.accent = value(); break;
      case '--matrix': options.matrix = value(); break;
      case '--out': options.out = path.resolve(value()); break;
      case '--data-dir': options.dataDir = path.resolve(value()); break;
      case '--port': options.port = Number(value()); break;
      case '--browser': options.browser = path.resolve(value()); break;
      case '--fresh': options.fresh = true; break;
      default: throw new Error(`Unknown argument: ${arg}`);
    }
  }
  for (const theme of options.themes) {
    if (!ALL_THEMES.includes(theme)) throw new Error(`Unknown theme: ${theme}`);
  }
  if (options.flags === 'all') options.flags = [...ALL_FLAGS];
  else if (options.flags === 'none') options.flags = [];
  else options.flags = options.flags.split(',').map(s => s.trim()).filter(Boolean);
  for (const flag of options.flags) {
    if (!ALL_FLAGS.includes(flag)) throw new Error(`Unknown flag: ${flag}`);
  }
  for (const style of options.styles) {
    if (!ALL_STYLES.includes(style)) throw new Error(`Unknown style: ${style} (the kit knows: ${[...ALL_STYLES].join(', ')})`);
  }
  if (!['standard', 'full'].includes(options.matrix)) throw new Error('--matrix must be standard or full');
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) {
    throw new Error('--port must be an integer between 1024 and 65535');
  }
  return options;
}

function listArg(value) {
  return Array.isArray(value) ? value : String(value).split(',').map(s => s.trim()).filter(Boolean);
}

// The newest cached Playwright Chromium. playwright-core pins one build, but
// any cached build is accepted so a slightly older cache still renders.
export function findChromium(override) {
  if (override) {
    if (!fs.existsSync(override)) throw new Error(`Browser not found: ${override}`);
    return override;
  }
  const pinned = chromium.executablePath();
  if (fs.existsSync(pinned)) return pinned;
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  const builds = fs.existsSync(cache)
    ? fs.readdirSync(cache).filter(name => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.slice(10)) - Number(a.slice(10)))
    : [];
  for (const build of builds) {
    for (const relative of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const candidate = path.join(cache, build, relative);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error('No Chromium build found; pass --browser <path>');
}

function chromiumVersion(executable) {
  const result = spawnSync(executable, ['--version'], { encoding: 'utf8' });
  return (result.stdout || result.stderr || '').trim();
}

export function nwStubSource() {
  // NW.js globals the host document reads at boot. Everything is inert: the
  // goal is only to keep `typeof nw` branches from throwing in plain Chromium.
  // Errors are also recorded inside the page: a rejected top-level module
  // await (how the system library loader fails) is not always reported
  // through the browser's console events.
  return `(() => {
    window.__novauiBootErrors = [];
    window.addEventListener('error', event => window.__novauiBootErrors.push(
      'error: ' + event.message + ' @ ' + event.filename + ':' + event.lineno));
    window.addEventListener('unhandledrejection', event => window.__novauiBootErrors.push(
      'unhandledrejection: ' + String(event.reason && event.reason.stack || event.reason)));
    const inert = () => {};
    const inertWindow = () => ({
      on: inert, off: inert, once: inert, showDevTools: inert, reload: inert,
      toggleFullscreen: inert, setFullscreen: inert, isFullscreen: () => false,
      focus: inert, show: inert, hide: inert, close: inert, maximize: inert,
      minimize: inert, restore: inert, setShadow: inert, setIgnoreGdkFocus: inert,
    });
    const clipboard = { get: () => '', set: inert, clear: inert };
    class Inert {}
    window.nw = {
      App: {
        fullArgv: [], argv: [], dataPath: '', startPath: '',
        on: inert, off: inert, once: inert, quit: inert, closeAllWindows: inert,
        addStartupPath: inert, crashFolder: '', manifest: {},
      },
      Window: { get: inertWindow, open: inert },
      Clipboard: { get: () => clipboard },
      Menu: { create: () => new Inert(), buildFromTemplate: () => new Inert() },
      MenuItem: Inert,
      Tray: Inert,
      Screen: { screens: {}, on: inert, off: inert, chooseDesktopMedia: () => Promise.resolve([]) },
      Shell: { openExternal: inert, openItem: inert, showItemInFolder: inert },
      Shortcut: { on: inert, off: inert },
    };
  })();`;
}

// Node's require, which NW.js gives the host document. Three system services
// call require('fs') / require('os') / require('path') while they start, and
// the window manager refuses to open windows until one of them is up. The
// modules below are inert stand-ins and `process` is deliberately left
// undefined, so native backends that test for it decline and their browser
// fallbacks run. Every call is recorded so the report can say what the page
// asked for. homedir() and tmpdir() point inside the scratch data dir.
export function nodeStubSource(dataDir) {
  return `(() => {
    const use = window.__novauiNodeStub = { modules: {}, calls: [] };
    const note = (id, name) => {
      if (use.calls.length < 400) use.calls.push(id + '.' + name);
    };
    const unavailableError = (id, name) =>
      new Error(id + '.' + name + ' is not available in the plain-Chromium renderer');
    const unavailable = (id, name) => {
      note(id, name);
      throw unavailableError(id, name);
    };
    const missing = (id, name) => {
      note(id, name);
      throw Object.assign(new Error("ENOENT: the renderer's filesystem stand-in is empty"), { code: 'ENOENT' });
    };
    const dropped = (id, name) => { note(id, name); };
    const listed = (id, name, result) => { note(id, name); return result; };
    const methods = (id, table) => new Proxy(table, {
      get(target, name) {
        if (typeof name !== 'string' || name.startsWith('_')) return undefined;
        return name in target ? target[name] : () => unavailable(id, name);
      },
    });
    const scratch = ${JSON.stringify(dataDir)};
    const enoent = ['readFileSync', 'statSync', 'lstatSync', 'realpathSync', 'readlinkSync',
      'openSync', 'accessSync'];
    window.require = id => {
      if (typeof id !== 'string' || !id) throw new TypeError('require() needs a module id');
      use.modules[id] = (use.modules[id] || 0) + 1;
      note(id, '(module)');
      if (id === 'fs') {
        const fs = Object.fromEntries(enoent.map(name => [name, () => missing('fs', name)]));
        fs.existsSync = () => listed('fs', 'existsSync', false);
        fs.readdirSync = () => listed('fs', 'readdirSync', []);
        for (const name of ['mkdirSync', 'writeFileSync', 'appendFileSync', 'renameSync',
          'unlinkSync', 'rmSync', 'copyFileSync', 'chmodSync', 'rmdirSync']) fs[name] = () => dropped('fs', name);
        fs.constants = { F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1 };
        return methods('fs', fs);
      }
      if (id === 'os') {
        return methods('os', {
          EOL: '\\n',
          platform: () => listed('os', 'platform', 'linux'),
          arch: () => listed('os', 'arch', 'x64'),
          type: () => listed('os', 'type', 'Linux'),
          release: () => listed('os', 'release', ''),
          homedir: () => listed('os', 'homedir', scratch),
          tmpdir: () => listed('os', 'tmpdir', scratch),
          cpus: () => listed('os', 'cpus', []),
          totalmem: () => listed('os', 'totalmem', 0),
          freemem: () => listed('os', 'freemem', 0),
          networkInterfaces: () => listed('os', 'networkInterfaces', {}),
        });
      }
      if (id === 'path') {
        // Only the string test a service runs at startup. Joining and
        // splitting are left out on purpose: a re-implementation could
        // quietly disagree with Node, and nothing rendered here needs them.
        return methods('path', {
          sep: '/',
          delimiter: ':',
          isAbsolute: value => listed('path', 'isAbsolute', typeof value === 'string' && value.startsWith('/')),
        });
      }
      // Already recorded above as a module request.
      throw unavailableError(id, '(module)');
    };
  })();`;
}

// Built-ins newer than the cached rendering Chromium (143) that the OS's own
// code already calls. The NW.js target (Chromium 160) has them natively:
// Map.prototype.getOrInsert and getOrInsertComputed shipped in Chrome 145
// (MDN compatibility data), so only those are filled in here, per spec.
export function jsPolyfillSource() {
  return `(() => {
    'use strict';
    window.__novauiPolyfills = [];
    if (typeof Map.prototype.getOrInsertComputed !== 'function') {
      Map.prototype.getOrInsertComputed = function getOrInsertComputed(key, callbackfn) {
        if (!(this instanceof Map)) throw new TypeError('getOrInsertComputed called on a non-Map');
        if (typeof callbackfn !== 'function') throw new TypeError('getOrInsertComputed callback is not callable');
        if (this.has(key)) return this.get(key);
        const value = callbackfn(key);
        this.set(key, value);
        return value;
      };
      window.__novauiPolyfills.push('Map.prototype.getOrInsertComputed');
    }
    if (typeof Map.prototype.getOrInsert !== 'function') {
      Map.prototype.getOrInsert = function getOrInsert(key, value) {
        if (!(this instanceof Map)) throw new TypeError('getOrInsert called on a non-Map');
        if (this.has(key)) return this.get(key);
        this.set(key, value);
        return value;
      };
      window.__novauiPolyfills.push('Map.prototype.getOrInsert');
    }
  })();`;
}

// index.html loads the gitignored js/purify.min.js, which prestart
// (scripts/bootstrap.js) copies from node_modules. Without the copy the page
// logs a 404 and anything that sanitises HTML renders differently.
function syncPurify(log) {
  const source = path.join(NBOSP_DIR, 'node_modules', 'dompurify', 'dist', 'purify.min.js');
  const dest = path.join(NBOSP_DIR, 'js', 'purify.min.js');
  if (fs.existsSync(source) && fs.existsSync(dest)
    && fs.readFileSync(source).equals(fs.readFileSync(dest))) return;
  if (!fs.existsSync(source)) throw new Error(`DOMPurify is not installed: ${source} (run npm ci)`);
  fs.copyFileSync(source, dest);
  log(`copied js/purify.min.js from node_modules/dompurify (as scripts/bootstrap.js does)`);
}

export async function startServer(options, log) {
  syncPurify(log);
  fs.mkdirSync(options.dataDir, { recursive: true });
  const envPath = path.join(options.dataDir, '.env');
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(envPath, [
      `PORT=${options.port}`,
      'HOST=127.0.0.1',
      'HTTPS=false',
      `SESSION_SECRET=${crypto.randomBytes(64).toString('hex')}`,
      `NBOSP_CRED_KEY=${crypto.randomBytes(32).toString('hex')}`,
      'RATE_LIMIT_WINDOW_MS=900000',
      'RATE_LIMIT_MAX_REQUESTS=100',
      `CORS_ORIGIN=https://localhost:${options.port},https://127.0.0.1:${options.port}`,
      '',
    ].join('\n'), { mode: 0o600 });
  }
  process.env.NBOSP_DATA_DIR = options.dataDir;
  process.env.HTTPS = 'false';
  process.env.NB_WATCHDOG = '0';
  // Shared by the server and (in NW.js) the host renderer to trust OS-UI traffic.
  process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET = crypto.randomBytes(32).toString('hex');
  await require('../scripts/env').ensureEnv(NBOSP_DIR);
  log(`server: node ${process.version} on http://127.0.0.1:${options.port}, data in ${options.dataDir}`);
  return require('../server/core/index.js');
}

export function attachDiagnostics(page, log = () => {}) {
  const diagnostics = { console: [], consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], badResponses: [] };
  page.on('console', message => {
    const text = `${message.type()}: ${message.text()}`;
    diagnostics.console.push(text.slice(0, 400));
    if (message.type() === 'error') diagnostics.consoleErrors.push(text.slice(0, 400));
    else if (message.type() === 'warning') diagnostics.consoleWarnings.push(text.slice(0, 400));
    else log(`  [console] ${text.slice(0, 200)}`);
  });
  page.on('pageerror', error => diagnostics.pageErrors.push(String(error?.stack || error).slice(0, 600)));
  page.on('requestfailed', request => {
    diagnostics.failedRequests.push(`${request.method()} ${request.url()} -> ${request.failure()?.errorText}`);
  });
  // The console prints a bare "Failed to load resource" for these; keep the URL.
  page.on('response', response => {
    if (response.status() >= 400) diagnostics.badResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`);
  });
  return diagnostics;
}

export async function bootShell(page, options, log) {
  await page.goto(`http://127.0.0.1:${options.port}/`, { waitUntil: 'domcontentloaded', timeout: BOOT_TIMEOUT_MS });
  try {
    await page.waitForFunction(() => document.body?.classList.contains('os-booted'), undefined, { timeout: BOOT_TIMEOUT_MS });
  } catch (error) {
    // Leave evidence behind: a failed boot is a result, not just a timeout.
    const state = await page.evaluate(() => ({
      url: location.href,
      title: document.title,
      bodyClasses: document.body?.className || '',
      bodyChildren: [...(document.body?.children || [])].slice(0, 12).map(node => `${node.tagName.toLowerCase()}#${node.id}.${node.className}`.slice(0, 80)),
      globals: ['OS', 'AppSandbox', 'AppRegistry', 'WM', 'SessionManager', 'NovaLibraries'].map(name => [name, typeof window[name]]),
      systemLibraries: document.querySelectorAll('script[data-novalib-id]').length,
      loadedStyleBlocks: document.querySelectorAll('style').length,
      bootErrors: (window.__novauiBootErrors || []).slice(0, 10),
    })).catch(() => null);
    await page.screenshot({ path: path.join(options.out, 'boot-failed.png') }).catch(() => {});
    throw new Error(`Shell did not reach os-booted within ${BOOT_TIMEOUT_MS} ms. Page state: ${JSON.stringify(state)}`);
  }

  // Same first-boot recipe as os/package/nbosp-kiosk/capture-doc-screenshots.mjs.
  // A data dir that already holds the account starts at the account picker
  // instead (SessionManager.active() is false until someone signs in), so the
  // account is signed in with its PIN rather than created again. The public
  // account list hides usernames by default, so the display name identifies it.
  const ACCOUNT = { displayName: 'NovaUI Preview', pin: '2468' };
  const setup = await page.evaluate(async account => {
    const manager = window.SessionManager;
    if (manager?.active?.()) return { ok: true, existing: true };
    const accounts = await manager.listAccounts();
    const known = accounts.users.find(user => user.displayName === account.displayName)
      ?? (accounts.users.length === 1 ? accounts.users[0] : null);
    if (known) return { ...(await manager.login({ uid: known.uid, secret: account.pin })), existing: true };
    if (typeof manager.setupOwner !== 'function') throw new Error('First-boot account setup is unavailable');
    return manager.setupOwner({
      displayName: account.displayName,
      username: 'novaui-preview',
      pin: account.pin,
      passphrase: 'Temporary screenshot account',
    });
  }, ACCOUNT);
  if (!setup?.ok) throw new Error(`Could not enter the screenshot account: ${JSON.stringify(setup)}`);
  if (!setup.existing) {
    await page.evaluate(async () => {
      const setupWindows = [...window.OS.windows.values()].filter(state => state.appId === 'com.nbosp.setup');
      await Promise.all(setupWindows.map(state => window.WM.closeWindow(state.id, { forceKill: true })));
    });
  }
  await page.waitForFunction(() => window.SessionManager?.active?.() === true
    && (!document.getElementById('lock-screen')
      || getComputedStyle(document.getElementById('lock-screen')).display === 'none'), undefined, { timeout: 90_000 });
  log(`shell booted (${setup.existing ? 'existing account' : 'first boot, account created'})`);
}

async function setAppearance(page, { theme, flags, style, accent }) {
  await page.evaluate(async ({ theme, flags, style, accent }) => {
    const set = (key, value) => window.OS?.settings?.set?.(key, value);
    if (theme) set('theme', theme);
    if (accent !== undefined) set('accentColor', accent);
    for (const key of ['reduceMotion', 'highContrast', 'removeTransparency']) {
      set(key, flags.includes(key));
    }
    // Write the setting so the appearance payload and any fixture following
    // settings:changed agree, and mirror it on the root: apps other than the
    // gallery have no style consumer yet, so the attribute is the render path.
    set('novaStyle', style && style !== 'default' ? style : 'default');
    if (style && style !== 'default') document.documentElement.dataset.novaStyle = style;
    // "default" means the switch is absent, so the unmodified rendering is captured.
    else delete document.documentElement.dataset.novaStyle;
    // applyTheme and the appearance bridge both settle on later ticks.
    await new Promise(resolve => setTimeout(resolve, 250));
  }, { theme, flags, style, accent });
}

// Themes with appearance flags off, then the requested flags (each alone,
// then all together) and each extra style on the first theme. The full
// matrix repeats the flag and style passes for every theme.
export function captureScenarios(options) {
  const styles = options.styles.includes('default') ? options.styles : ['default', ...options.styles];
  const flagSets = [[]];
  for (const flag of options.flags) flagSets.push([flag]);
  if (options.flags.length > 1) flagSets.push([...options.flags]);
  const scenarios = [];
  for (const [index, theme] of options.themes.entries()) {
    const passes = options.matrix === 'full' || index === 0
      ? flagSets.flatMap(flags => styles.map(style => ({ theme, flags, style })))
      : [{ theme, flags: [], style: 'default' }];
    scenarios.push(...passes);
  }
  return scenarios;
}

const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function waitForWindow(page, appId) {
  const selector = `.app-window[data-app-id="${appId}"]`;
  await page.waitForFunction(sel => {
    const windows = [...document.querySelectorAll(sel)];
    const win = windows[windows.length - 1];
    const content = win?.querySelector('.window-content');
    return !!win && !win.classList.contains('opening') && !!content && content.children.length > 0;
  }, selector, { timeout: 45_000 });
}

// Opens an app the way the launcher does. Only the position is forced; the
// size comes from the app's own defaults so the capture shows the layout
// users get, not a stretched one.
async function openApp(page, appId, options = {}) {
  const installed = await page.evaluate(id => !!window.OS?.apps?.[id], appId);
  if (!installed) throw new Error(`App is not installed in this shell: ${appId}`);
  await page.evaluate((id, size) => { window.WM.createWindow(id, { x: 40, y: 40, ...size }); }, appId, options);
  await waitForWindow(page, appId);
}

async function closeApp(page, appId) {
  await page.evaluate(id => {
    const open = [...window.OS.windows.values()].filter(state => state.appId === id);
    for (const state of open) window.WM.closeWindow(state.id, { forceKill: true });
  }, appId);
}

// A capture of an app whose manifest declares "uses" must show kit
// elements: zero means the libraries never reached the app and it silently
// fell back to its classic mount, so the picture would lie about the very
// thing the capture is supposed to prove. Exported for the argument tests.
export function assertKitEvidence(target, evidence) {
  if (!Array.isArray(target.uses) || target.uses.length === 0) return;
  if ((evidence?.kitElements ?? 0) > 0) return;
  throw new Error(`${target.label} declares uses (${target.uses.join(', ')}) but the capture found 0 kit elements — the libraries never reached the app (window held ${evidence?.contentChildren ?? '?'} children: ${String(evidence?.contentSnippet ?? '').slice(0, 160)})`);
}

// What the browser computed for a capture. Screenshots are the primary
// record; these values say whether a theme, flag or style actually changed
// the window and whether the app is on the kit.
async function collectEvidence(page, appId) {
  return page.evaluate(id => {
    const windows = [...document.querySelectorAll(`.app-window[data-app-id="${id}"]`)];
    const win = windows[windows.length - 1];
    const content = win?.querySelector('.window-content') || win;
    const rootStyle = getComputedStyle(document.documentElement);
    const read = name => rootStyle.getPropertyValue(name).trim();
    const style = getComputedStyle(content);
    return {
      tokens: Object.fromEntries(['--bg-base', '--bg-elevated', '--text-primary', '--accent', '--text-on-accent',
        '--nova-bg', '--nova-bg-elevated', '--nova-text', '--nova-accent'].map(name => [name, read(name)])),
      surface: {
        background: style.backgroundColor,
        color: style.color,
        fontSize: style.fontSize,
      },
      // Every kit element on the page, whatever the kit's current component
      // list is — a hardcoded tag list went stale the moment C1 added the
      // first component beyond the Phase 0 primitives.
      kitElements: [...content.querySelectorAll('*')].filter(el => el.tagName.toLowerCase().startsWith('nova-')).length,
      kitClasses: content.querySelectorAll('[class*="nova-"]').length,
      // What the window actually held when the evidence was taken — the
      // uses-declaring guard reports this, so a silent fallback, an error
      // page and a timing race are distinguishable from each other.
      contentChildren: content.children.length,
      contentSnippet: content.innerHTML.slice(0, 300),
      rootAttributes: { ...document.documentElement.dataset },
    };
  }, appId);
}

// What the gallery fixture needs from the kit. The fixture registers no app
// manifest, so nothing declares `uses` for it: the launcher scopes library
// styles to the app that declares them and removes them when that app
// closes, so a gallery opened directly renders without a single kit rule.
// These are the same files tools/novaui-gallery/live.html links.
export function galleryKit() {
  const libraries = path.join(NBOSP_DIR, 'js', 'libraries');
  return {
    styles: [
      path.join(libraries, 'os.nova-ui', 'nova-ui.css'),
      path.join(libraries, 'os.nova-vlist', 'nova-vlist.css'),
      path.join(libraries, 'os.nova-charts', 'nova-charts.css'),
      path.join(libraries, 'os.nova-rich-text', 'nova-rich-text.css'),
    ],
    module: 'js/libraries/os.nova-ui/nova-ui.js',
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const log = line => console.log(line);
  if (options.fresh) fs.rmSync(options.dataDir, { recursive: true, force: true });
  fs.mkdirSync(options.out, { recursive: true });

  const executable = findChromium(options.browser);
  const browserVersion = chromiumVersion(executable);
  log(`browser: ${browserVersion} (${executable})`);

  let serverModule;
  let browser;
  let diagnostics = null;
  const report = {
    generatedAt: new Date().toISOString(),
    browser: browserVersion,
    browserExecutable: executable,
    nwjsTarget: 'NW.js 0.123.0 (Chromium 160, per docs/guide.md)',
    node: process.version,
    stubs: ['window.nw (inert App/Window/Clipboard/Menu/Tray/Screen/Shell/Shortcut)',
      'window.require (inert fs, os and path stand-ins; every other module throws; process is left undefined)'],
    notReproduced: ['Node integration: real built-in modules, process, child_process',
      '<webview> sandboxed apps and the third-party guest path',
      'native window chrome, menus, tray, clipboard, file dialogs',
      'NW.js-level keyboard shortcuts (F5 reload, F12 devtools)'],
    screenshots: [],
    errors: {},
  };
  let page = null;

  try {
    serverModule = await startServer(options, log);
    delete process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET;
    browser = await chromium.launch({ executablePath: executable, headless: true, args: ['--no-sandbox'] });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.addInitScript(nwStubSource());
    await context.addInitScript(nodeStubSource(options.dataDir));
    await context.addInitScript(jsPolyfillSource());
    page = await context.newPage();
    diagnostics = attachDiagnostics(page, log);

    await bootShell(page, options, log);

    await settle(page);
    report.surface = await page.evaluate(() => ({
      bodyClasses: document.body.className,
      rootAttributes: { ...document.documentElement.dataset },
      novaUiDefined: ['nova-button', 'nova-toggle', 'nova-list', 'nova-segmented'].map(name => [name, !!customElements.get(name)]),
      installedApps: Object.keys(window.OS?.apps || {}).length,
    }));

    if (options.probe) {
      await settle(page);
      const file = path.join(options.out, 'probe-desktop.png');
      await page.screenshot({ path: file, animations: 'disabled' });
      report.screenshots.push({ file: path.basename(file), target: 'desktop' });
    } else {
      const targets = [];
      await page.evaluate(() => {
        const real = window.AppDirs;
        window.AppDirs = {
          ...real,
          getAppDataPath: (id, kind) => real?.getAppDataPath?.(id, kind) || `/novaui-stub/${id}/${kind}`,
        };
      });
      report.stubs.push('window.AppDirs.getAppDataPath (placeholder path when there is no real app data directory)');
      for (const appId of options.app) {
        await openApp(page, appId);
        const uses = await page.evaluate(id => {
          const uses = window.OS?.apps?.[id]?.manifest?.uses;
          return Array.isArray(uses) ? uses.map(use => use?.id).filter(Boolean) : [];
        }, appId);
        targets.push({ name: appId.replace(/^com\.nbosp\./, ''), label: appId, appId, uses });
      }
      if (options.gallery) {
        const kit = galleryKit();
        for (const stylesheet of kit.styles) await page.addStyleTag({ path: stylesheet });
        await page.evaluate(async url => { window.NovaUI ??= (await import(url)).NovaUI; }, new URL(kit.module, page.url()).href);
        await page.addScriptTag({ path: path.join(NBOSP_DIR, 'tools', 'novaui-gallery', 'gallery.js') });
        await page.evaluate(() => window.NovaUIGallery.open());
        const appId = await page.evaluate(() => window.NovaUIGallery.id);
        await waitForWindow(page, appId);
        // Pin the pane to the top: the section scroll used to depend on
        // whatever had focus when the capture ran.
        await page.evaluate(id => {
          const win = document.querySelector(`.app-window[data-app-id="${id}"]`);
          win?.querySelector('.nova-gallery nova-pane')?.scrollTo(0, 0);
        }, appId);
        const galleryMetrics = await page.evaluate(id => {
          const pane = document.querySelector(`.app-window[data-app-id="${id}"] .nova-gallery nova-pane`);
          return pane ? { groups: pane.querySelectorAll('nova-group').length, scroll: pane.scrollHeight, view: pane.clientHeight } : null;
        }, appId);
        log(`gallery: ${galleryMetrics?.groups} groups, scrollHeight ${galleryMetrics?.scroll}, clientHeight ${galleryMetrics?.view}`);
        targets.push({
          name: 'gallery', label: appId, appId, uses: [],
          slices: options.gallerySlices > 0 ? options.gallerySlices : 0,
        });
      }
      if (!targets.length) throw new Error('Nothing to capture: pass --probe, --app <id> or --gallery');

      for (const scenario of captureScenarios(options)) {
        await setAppearance(page, { ...scenario, accent: options.accent });
        for (const target of targets) {
          await settle(page);
          const base = `${target.name}__${scenario.theme}__${scenario.flags.join('+') || 'none'}__${scenario.style}`;
          // Slice captures walk the pane; the single capture stays the
          // default. Slices overlap by one row so no section is cut in two.
          if (target.slices > 1) {
            const height = await page.evaluate(id => {
              const pane = document.querySelector(`.app-window[data-app-id="${id}"] .nova-gallery nova-pane`);
              return pane ? { scroll: pane.scrollHeight, view: pane.clientHeight } : null;
            }, target.appId);
            const steps = Math.max(1, Math.ceil((height.scroll - height.view) / (height.view - 60)));
            const maxTop = Math.max(0, height.scroll - height.view);
            for (let i = 0; i <= steps; i++) {
              await page.evaluate(([id, top]) => {
                document.querySelector(`.app-window[data-app-id="${id}"] .nova-gallery nova-pane`).scrollTop = top;
              }, [target.appId, Math.min(i * (height.view - 60), maxTop)]);
              await settle(page);
              const fileName = `${base}__s${i + 1}.png`;
              await page.locator(`.app-window[data-app-id="${target.appId}"]`).last().screenshot({ path: path.join(options.out, fileName), animations: 'disabled' });
              report.screenshots.push({ file: fileName, target: target.label, slice: i + 1, ...scenario, accent: options.accent });
            }
            continue;
          }
          const file = path.join(options.out, `${base}.png`);
          await page.locator(`.app-window[data-app-id="${target.appId}"]`).last().screenshot({ path: file, animations: 'disabled' });
          const evidence = await collectEvidence(page, target.appId);
          assertKitEvidence(target, evidence);
          report.screenshots.push({ file: base + '.png', target: target.label, ...scenario, accent: options.accent, evidence });
        }
        log(`captured ${scenario.theme} flags=${scenario.flags.join('+') || 'none'} style=${scenario.style}`);
      }

      for (const target of targets) await closeApp(page, target.appId);
    }
  } catch (error) {
    report.errors.fatal = String(error?.stack || error).slice(0, 1200);
    throw error;
  } finally {
    if (diagnostics) report.errors.afterBoot = diagnostics;
    if (page && !page.isClosed()) {
      report.nodeStubUse = await page.evaluate(() => window.__novauiNodeStub || null).catch(() => null);
      report.polyfills = await page.evaluate(() => window.__novauiPolyfills || null).catch(() => null);
    }
    if (browser) await browser.close().catch(() => {});
    if (serverModule?.server?.listening) {
      await new Promise(resolve => serverModule.server.close(resolve));
      serverModule.closeResources?.();
    }
    fs.writeFileSync(path.join(options.out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  }
  log(`report: ${path.join(options.out, 'report.json')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // The server keeps timers open; exit explicitly once everything is closed.
  main().then(() => process.exit(0)).catch(error => {
    console.error(error?.stack || error);
    process.exit(1);
  });
}
