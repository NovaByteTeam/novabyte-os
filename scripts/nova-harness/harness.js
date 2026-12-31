// Browser side of the screenshot harness: loads the real stylesheets,
// libraries and shell helpers, builds a window like shell-ui/wm.js does,
// then runs the app's own app.js against the scenario's stubs.

import { createMemoryFs, installHostLinks } from './stubs.js';

const params = new URLSearchParams(location.search);
const appId = params.get('app');
const folder = params.get('folder');
const themeName = params.get('theme') || 'nova-dark';
const sizeParam = params.get('size');

const harness = window.__novaHarness = {
  state: 'booting', appId, error: null, errors: [], registered: null, scenario: params.get('scenario'),
};

window.addEventListener('error', event => {
  harness.errors.push(String(event.error?.stack || event.message));
});
window.addEventListener('unhandledrejection', event => {
  harness.errors.push(`Unhandled rejection: ${String(event.reason?.stack || event.reason)}`);
});

const NB = '/nbosp/js/';
async function library(id) {
  const manifest = await (await fetch(`${NB}libraries/${id}/manifest.json`)).json();
  return import(`${NB}libraries/${id}/${manifest.entry}`);
}

function loadClassicScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(script);
  });
}

async function shellThemes() {
  const source = await (await fetch(`${NB}apps/shell-ui/desktop.js`)).text();
  const start = source.indexOf('const THEMES = {');
  const end = source.indexOf('\n};', start);
  if (start === -1 || end === -1) throw new Error('Could not find the THEMES table in shell-ui/desktop.js');
  return new Function(`return ${source.slice(start + 'const THEMES = '.length, end + 2)}`)();
}

function applyTheme(tokens) {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
  root.style.colorScheme = tokens['--color-scheme'] || 'dark';
}

function buildWindow(manifest, name, iconSrc) {
  const [width, height] = sizeParam
    ? sizeParam.toLowerCase().split('x').map(Number)
    : (manifest.defaultSize ?? [640, 480]);
  const win = createEl('div', {
    className: 'app-window focused',
    role: 'dialog',
    'aria-label': name,
    style: { left: '120px', top: '60px', width: `${width}px`, height: `${height}px`, zIndex: 100 },
  });
  win.dataset.windowId = 'win-1';
  win.dataset.appId = appId;
  for (const direction of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    win.appendChild(createEl('div', { className: `window-resize-handle ${direction}`, 'aria-hidden': 'true' }));
  }
  const icon = createEl('div', { className: 'window-titlebar-icon' });
  icon.innerHTML = /^assets\//.test(iconSrc)
    ? `<img src="${NB}apps/${folder}/${iconSrc}" width="16" height="16" alt="" aria-hidden="true">`
    : svgIcon(iconSrc, 16);
  const titleText = createEl('span', { className: 'window-titlebar-text', textContent: name });
  const controls = createEl('div', { className: 'window-controls' });
  for (const kind of ['close', 'minimize', 'maximize']) {
    controls.appendChild(createEl('button', { className: `window-control-btn ${kind}`, 'aria-label': kind }));
  }
  const titlebar = createEl('div', { className: 'window-titlebar' });
  titlebar.append(icon, titleText, controls);
  const content = createEl('div', { className: 'window-content' });
  win.append(titlebar, content);
  if (manifest.transparent === true) win.classList.add('app-window--transparent');
  document.body.appendChild(win);
  return { win, titlebar, titleText, content, width, height };
}

async function boot() {
  if (!folder) throw new Error('The harness needs ?folder=<app folder name>');
  document.documentElement.dataset.harnessTheme = themeName;
  // The shell page loads these before any app script; keep the same order.
  await library('os.text-safety');
  await library('os.image-error-ui');
  await library('os.dom-elements');
  await library('os.icons');
  const { NovaI18n } = await library('os.i18n');
  window._t = NovaI18n.t.bind(NovaI18n);
  window.NovaI18n = NovaI18n;
  NovaI18n.registerResources({ en: await (await fetch(`${NB}apps/localisation/locales/en.json`)).json() });
  await library('os.kernel');
  await library('os.storage-compat');
  await library('os.byte-format');
  await library('os.registry-prefs');

  const OS = window.OS;
  OS.workers = {
    fs: { call: async (type, payload) => { OS.logger.debug('[harness] workers.fs', type, payload); return null; } },
    crypto: { call: async (type, payload) => { OS.logger.debug('[harness] workers.crypto', type, payload); return null; } },
  };
  if (!window.FS) window.FS = createMemoryFs();
  harness.fs = window.FS;

  const { NovaUI } = await library('os.date-time-popup').then(() => library('os.select-popup')).then(() => library('os.nova-ui'));
  harness.NovaUI = NovaUI;
  await loadClassicScript(`${NB}apps/shell-ui/modals.js`);
  await loadClassicScript(`${NB}apps/shell-ui/menu.js`);

  const themes = await shellThemes();
  applyTheme(themes[themeName] ?? themes['nova-dark']);

  const manifest = await (await fetch(`${NB}apps/${folder}/manifest.json`)).json();
  installHostLinks(window);

  // The scenario's setup() (sent as source by run.mjs) may add to the host
  // surface before the app runs; it usually defines window.__novaHarnessSetup.
  if (typeof window.__novaHarnessSetupSource === 'string') {
    const setup = new Function(`return ${window.__novaHarnessSetupSource}`)();
    await setup(window, harness);
  }
  if (typeof window.__novaHarnessSetup === 'function') await window.__novaHarnessSetup(window, harness);

  window.registerApp = config => { harness.registered = config; };
  window.__novaUnrestrictedPackage = { id: appId, manifest, icon: manifest.icon, files: {} };
  const links = Object.freeze(Object.fromEntries(
    (manifest.hostLink ?? []).filter(name => window[name] !== undefined).map(name => [name, window[name]]),
  ));
  window.__novaLink = links;

  const appStyle = await (await fetch(`${NB}apps/${folder}/style.css`).catch(() => ({ text: async () => '' }))).text();
  const styleNode = document.createElement('style');
  styleNode.dataset.novaappStyle = appId;
  styleNode.textContent = appStyle;
  document.head.appendChild(styleNode);

  const { win, titlebar, titleText, content, width, height } = buildWindow(manifest, manifest.name, manifest.icon);
  NovaUI.applyNativeControls(content);

  try {
    await loadClassicScript(`${NB}apps/${folder}/app.js`);
  } finally {
    delete window.__novaLink;
  }
  const registered = harness.registered;
  if (!registered || typeof registered.init !== 'function') {
    throw new Error(`${appId} did not register an init() function`);
  }
  const state = {
    id: 'win-1', appId, element: win, content, titlebar, titleText,
    x: 120, y: 60, width, height, minWidth: manifest.minSize?.[0], minHeight: manifest.minSize?.[1],
    fullscreen: false, maximized: false, minimized: false, cleanups: [],
  };
  OS.windows.set(state.id, state);
  harness.state = state;
  // The same import surface the runtime hands a host-mounted app that declares `uses`.
  await registered.init.call(registered, content, state, { novaLibraries: { import: id => library(id) } });
  harness.content = content;
}

boot().then(() => {
  harness.state = 'ready';
}, error => {
  harness.error = String(error?.stack || error);
  console.error('[harness]', error);
  harness.state = 'error';
});
