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
const appPath = path.resolve('js/apps/calculator/app.js');
const htmlPath = path.resolve('js/apps/calculator/index.html');
const kitPath = path.resolve('js/libraries/os.nova-ui/nova-ui.js');

// The platform defines window.NovaLibraries for apps whose manifest declares
// "uses"; the calculator's bootstrap mounts the nova fixture on that surface.
// This harness stands in for the platform with the real vendored bundles and
// the real kit, so the fixture is exercised end to end in jsdom.
async function boot() {
  const [source, html, kitSource] = await Promise.all([
    readFile(appPath, 'utf8'),
    readFile(htmlPath, 'utf8'),
    readFile(kitPath, 'utf8'),
  ]);
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  // The kit is an ES module whose only module syntax is the trailing export;
  // strip it so the classic-script eval registers the elements in this realm
  // (the same contract tests/helpers/novalib-entries.js relies on).
  dom.window.eval(kitSource.replace(/\nexport \{[^}]*\};?\s*$/, ''));
  dom.window.NovaLibraries = {
    import: async id => ({ 'os.lit-html': lit, 'os.signals-core': signals })[id],
    ready: Promise.resolve(),
  };
  dom.window.eval(source);
  // The mount settles on the next tick after the library imports resolve;
  // signal-driven effects land on the microtask queue after each write.
  await new Promise(resolve => setTimeout(resolve, 0));
  return dom;
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('Calculator nova mount (C7 fixture)', () => {
  it('mounts kit elements and evaluates through them', async () => {
    const dom = await boot();
    try {
      const doc = dom.window.document;
      const display = doc.querySelector('#calculator-display');
      expect(display?.tagName).toBe('NOVA-TEXT-FIELD');
      expect(display.querySelector('input')).toBeTruthy();

      const buttons = [...doc.querySelectorAll('#calculator-grid nova-button')];
      expect(buttons.length).toBe(21);
      for (const key of ['7', '+', '3', '=']) {
        buttons.find(button => button.getAttribute('data-key') === key).click();
      }
      await tick();
      expect(display.value).toBe('10');
    } finally {
      dom.window.close();
    }
  });

  it('drives the display and the result line from signals', async () => {
    const dom = await boot();
    try {
      const doc = dom.window.document;
      const display = doc.querySelector('#calculator-display');
      const result = display.nextElementSibling;
      expect(result.textContent).toBe('Ready');

      const find = key => [...doc.querySelectorAll('#calculator-grid nova-button')]
        .find(button => button.getAttribute('data-key') === key);
      find('7').click();
      await tick();
      expect(display.value).toBe('7');
      expect(result.textContent).toBe('= 7');

      find('⌫').click();
      await tick();
      expect(display.value).toBe('');
      expect(result.textContent).toBe('Ready');
    } finally {
      dom.window.close();
    }
  });

  it('keeps the keyboard mapping on the content', async () => {
    const dom = await boot();
    try {
      const doc = dom.window.document;
      const content = doc.getElementById('calculator-root');
      const display = doc.querySelector('#calculator-display');
      for (const key of ['1', '0', '*', '3']) {
        content.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      }
      content.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await tick();
      expect(display.value).toBe('30');
    } finally {
      dom.window.close();
    }
  });
});
