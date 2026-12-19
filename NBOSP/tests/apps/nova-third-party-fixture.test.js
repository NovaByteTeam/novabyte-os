// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import * as lit from '../../js/libraries/os.lit-html/lit-html.js';
import * as signals from '../../js/libraries/os.signals-core/signals-core.js';

// Anchored on the process cwd (vitest runs with the repo root as cwd);
// import.meta.url is not dependable once the vendored bundles are in the
// import chain.
const appPath = path.resolve('tests/fixtures/packages/com.example.nova-fixture/app.js');
const htmlPath = path.resolve('tests/fixtures/packages/com.example.nova-fixture/index.html');
const manifestPath = path.resolve('tests/fixtures/packages/com.example.nova-fixture/manifest.json');
const kitPath = path.resolve('js/libraries/os.nova-ui/nova-ui.js');
const catalogPath = path.resolve('js/libraries/novalib-manifest.json');

// Stands in for the guest bootstrap the same way the calculator fixture
// harness does: the real kit eval'd with its trailing export stripped (the
// contract novalib-entries.js relies on) and the real vendored bundles
// behind the platform's frozen { import, ready } shape.
async function boot({ withLibraries = true } = {}) {
  const [source, html, kitSource] = await Promise.all([
    readFile(appPath, 'utf8'),
    readFile(htmlPath, 'utf8'),
    readFile(kitPath, 'utf8'),
  ]);
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.eval(kitSource.replace(/\nexport \{[^}]*\};?\s*$/, ''));
  if (withLibraries) {
    dom.window.NovaLibraries = {
      import: async id => ({ 'os.lit-html': lit, 'os.signals-core': signals })[id],
      ready: Promise.resolve(),
    };
  }
  dom.window.eval(source);
  await new Promise(resolve => setTimeout(resolve, 0));
  return dom;
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('third-party nova fixture (com.example.nova-fixture)', () => {
  it('declares libraries that exist as third-party-sharable system libraries', async () => {
    const [manifest, catalog] = await Promise.all([
      readFile(manifestPath, 'utf8').then(JSON.parse),
      readFile(catalogPath, 'utf8').then(JSON.parse),
    ]);
    expect(manifest.uses.length).toBe(3);
    for (const use of manifest.uses) {
      const entry = catalog.find(item => item.id === use.id);
      expect(entry, `${use.id} in the system catalog`).toBeTruthy();
      expect(entry.api).toBe(use.api);
      expect(entry.systemOnly, `${use.id} usable by sandboxed apps`).toBe(false);
    }
  });

  it('degrades to a danger banner when NovaLibraries is unavailable', async () => {
    const dom = await boot({ withLibraries: false });
    try {
      const doc = dom.window.document;
      const banner = doc.querySelector('#fixture-root nova-banner');
      expect(banner?.getAttribute('variant')).toBe('danger');
      expect(banner?.getAttribute('text')).toContain('manifest "uses"');
      expect(doc.querySelector('#fixture-root nova-button')).toBeNull();
    } finally {
      dom.window.close();
    }
  });

  it('renders kit elements through a lit template driven by signals', async () => {
    const dom = await boot();
    try {
      const doc = dom.window.document;
      const root = doc.querySelector('#fixture-root');
      expect(root.querySelector('nova-banner')?.getAttribute('variant')).toBe('info');
      expect(root.querySelector('nova-button')?.textContent).toBe('Add item');
      expect(doc.getElementById('fx-count')?.textContent).toBe('Clicked 0 times');
      expect(root.querySelectorAll('#fx-list li').length).toBe(2);

      doc.getElementById('fx-inc').click();
      await tick();
      expect(doc.getElementById('fx-count')?.textContent).toBe('Clicked 1 times');
      expect(root.querySelectorAll('#fx-list li').length).toBe(3);
      expect(root.querySelectorAll('#fx-list li')[2].textContent).toBe('item 3');

      doc.getElementById('fx-inc').click();
      await tick();
      expect(doc.getElementById('fx-count')?.textContent).toBe('Clicked 2 times');
      expect(root.querySelectorAll('#fx-list li').length).toBe(4);
    } finally {
      dom.window.close();
    }
  });
});
