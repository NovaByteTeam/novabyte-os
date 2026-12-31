#!/usr/bin/env node
// Headless screenshot harness for the apps in NBOSP/js/apps.
//
// Each run opens one app in a plain Chromium page that loads the real OS
// stylesheet, the real NovaUI kit (CSS and elements) and the real shell
// helpers (i18n with the English catalogue, createEl, svgIcon, modals,
// context menu), then runs the app's own app.js inside a window shell built
// like the one shell-ui/wm.js makes. Everything the app reads from the host
// (FS, services, registry, settings) is stubbed by the app's scenario file
// under scenarios/, so the screenshots show populated states.
//
// Usage (from the repo root):
//   node scripts/nova-harness/run.mjs --app com.nbosp.downloads
//   node scripts/nova-harness/run.mjs --app com.nbosp.files --scenario populated --theme nova-light
//   node scripts/nova-harness/run.mjs --list
//
// Flags:
//   --app <id>        app id or folder name (repeatable)
//   --scenario <name> scenario key in scenarios/<app>.mjs (repeatable, default "default")
//   --theme <list>    comma list of shell theme ids (default nova-dark)
//   --size <WxH>      window size, overriding the manifest default
//   --out <dir>       screenshot directory (default ../nova-harness-shots next to the repo)
//   --full            also save the whole page, not only the window
//   --eval <js>       evaluate a page expression after the scenario and print its JSON
//   --browser <path>  Chromium executable (default: Playwright's cached build)
//
// Needs Playwright (playwright or playwright-core) resolvable from NBOSP or
// the global npm root.

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const NBOSP = path.join(REPO, 'NBOSP');
const APPS = path.join(NBOSP, 'js', 'apps');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

export function parseArgs(argv) {
  const options = { app: [], scenario: ['default'], theme: ['nova-dark'], size: null, out: null, full: false, browser: null, list: false, eval: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[++i];
    };
    switch (arg) {
      case '--app': options.app.push(value()); break;
      case '--scenario': options.scenario = value().split(','); break;
      case '--theme': options.theme = value().split(','); break;
      case '--size': options.size = value(); break;
      case '--out': options.out = value(); break;
      case '--full': options.full = true; break;
      case '--eval': options.eval = value(); break;
      case '--browser': options.browser = value(); break;
      case '--list': options.list = true; break;
      default: throw new Error(`Unknown argument ${arg}`);
    }
  }
  return options;
}

export function resolveAppId(name) {
  if (fs.existsSync(path.join(APPS, name))) return JSON.parse(fs.readFileSync(path.join(APPS, name, 'manifest.json'), 'utf8')).id;
  for (const folder of fs.readdirSync(APPS)) {
    const manifest = path.join(APPS, folder, 'manifest.json');
    if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).id === name) return name;
  }
  throw new Error(`No app found for ${name}`);
}

export function appFolder(appId) {
  for (const folder of fs.readdirSync(APPS)) {
    const manifest = path.join(APPS, folder, 'manifest.json');
    if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).id === appId) return folder;
  }
  throw new Error(`No app folder found for ${appId}`);
}

async function loadPlaywright() {
  const candidates = [NBOSP, path.join(globalThis.process.env.HOME ?? '', '.npm-global', 'lib', 'node_modules')];
  try { candidates.unshift(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()); } catch { /* no npm */ }
  for (const base of candidates) {
    for (const name of ['playwright', 'playwright-core']) {
      try {
        const entry = createRequire(path.join(base, 'noop.js')).resolve(`${name}/package.json`);
        return import(pathToFileURL(path.join(path.dirname(entry), 'index.mjs')).href);
      } catch { /* try the next one */ }
    }
  }
  throw new Error('Playwright is not installed; run npm ci in NBOSP or install playwright');
}

function startServer() {
  return new Promise(resolve => {
    const server = http.createServer((request, response) => {
      const url = new URL(request.url, 'http://localhost');
      let file = null;
      if (url.pathname.startsWith('/nbosp/')) file = path.join(NBOSP, decodeURIComponent(url.pathname.slice('/nbosp/'.length)));
      else if (url.pathname.startsWith('/harness/')) file = path.join(HERE, decodeURIComponent(url.pathname.slice('/harness/'.length)));
      else if (url.pathname.startsWith('/assets/')) file = path.join(NBOSP, decodeURIComponent(url.pathname));
      if (!file || !file.startsWith(REPO) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        response.writeHead(404).end('not found');
        return;
      }
      response.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(response);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const scenariosDir = path.join(HERE, 'scenarios');
  if (options.list) {
    for (const file of fs.readdirSync(scenariosDir).filter(name => name.endsWith('.mjs')).sort()) {
      const { default: definition } = await import(pathToFileURL(path.join(scenariosDir, file)).href);
      console.log(`${file.replace(/\.mjs$/, '')}: ${Object.keys(definition.scenarios ?? { default: {} }).join(', ')}`);
    }
    return;
  }
  if (!options.app.length) throw new Error('Pass --app <id>, or --list to see the scenarios');

  const { chromium } = await loadPlaywright();
  const { server, base } = await startServer();
  const out = path.resolve(options.out ?? path.join(REPO, '..', 'nova-harness-shots'));
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(options.browser ? { executablePath: options.browser } : {});
  let failures = 0;
  try {
    for (const appName of options.app) {
      const appId = resolveAppId(appName);
      const folder = appFolder(appId);
      const scenarioFile = path.join(scenariosDir, `${folder}.mjs`);
      // An app without a scenario file runs with the generic stubs only.
      const { default: definition } = fs.existsSync(scenarioFile)
        ? await import(pathToFileURL(scenarioFile).href)
        : { default: { scenarios: { default: {} } } };
      for (const scenarioName of options.scenario) {
        const scenario = definition.scenarios?.[scenarioName];
        if (!scenario) throw new Error(`Scenario "${scenarioName}" is not defined in ${path.relative(REPO, scenarioFile)}`);
        for (const theme of options.theme) {
          const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
          const page = await context.newPage();
          const problems = [];
          page.on('pageerror', error => problems.push(`pageerror: ${error.message}`));
          page.on('console', message => {
            if (message.type() === 'error' || message.type() === 'warning') problems.push(`console.${message.type()}: ${message.text()}`);
          });
          page.on('requestfailed', request => problems.push(`requestfailed: ${request.url()}`));
          page.on('response', response => { if (response.status() >= 400) problems.push(`http ${response.status()}: ${response.url()}`); });
          if (scenario.setup) {
            // setup() travels as source: a function or arrow is used as is,
            // an object method is rewrapped into a callable expression.
            const source = scenario.setup.toString();
            const expression = /^(?:async\s*)?(?:function\b|\()/.test(source) ? `(${source})` : `({ ${source} }).setup`;
            await page.addInitScript(new Function(`window.__novaHarnessSetupSource = ${JSON.stringify(expression)};`));
          }
          // route() may answer network requests before the page boots.
          if (scenario.route) await scenario.route(page);
          const query = new URLSearchParams({ app: appId, folder, scenario: scenarioName, theme });
          if (options.size) query.set('size', options.size);
          await page.goto(`${base}/harness/page.html?${query}`);
          let ready = true;
          try {
            await page.waitForFunction(() => window.__novaHarness && window.__novaHarness.state !== 'booting', null, { timeout: 60_000 });
          } catch (error) {
            problems.push(`timeout: ${error.message.split('\n')[0]}`);
            ready = false;
          }
          if (ready) {
            const harness = await page.evaluate(() => ({ state: window.__novaHarness.state, error: window.__novaHarness.error, errors: window.__novaHarness.errors }));
            if (harness.state === 'error') {
              problems.push(`harness: ${harness.error}`);
              ready = false;
            }
            for (const error of harness.errors) problems.push(`app: ${error}`);
          }
          if (ready && scenario.run) {
            try {
              await scenario.run(page, { appId, theme, base });
            } catch (error) {
              problems.push(`steps: ${error.message.split('\n')[0]}`);
            }
          }
          if (ready && options.eval) {
            const value = await page.evaluate(options.eval);
            console.log(`eval: ${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}`);
          }
          if (ready) {
            await page.evaluate(() => document.fonts?.ready);
            await page.waitForTimeout(scenario.settle ?? 400);
            const file = path.join(out, `${folder}.${scenarioName}.${theme}.png`);
            await page.locator('.app-window').screenshot({ path: file });
            if (options.full) await page.screenshot({ path: file.replace(/\.png$/, '.full.png') });
            console.log(`saved ${file}`);
          }
          for (const problem of problems) console.log(`  ${problem}`);
          if (!ready || problems.some(problem => /^(pageerror|harness|app):/.test(problem))) failures += 1;
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (failures) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
