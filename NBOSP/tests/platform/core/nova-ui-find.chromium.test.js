// What jsdom cannot answer: highlight ranges, focus, layout and the shortcut
// path in a real browser. Skipped, visibly, when no Chromium is installed.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const executable = [process.env.NOVA_CHROMIUM, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  .find(candidate => candidate && existsSync(candidate));
const ORIGIN = 'http://find.test';
const LIBRARIES = path.resolve(process.cwd(), 'js/libraries');
const read = file => readFileSync(path.join(LIBRARIES, file), 'utf8');

describe.skipIf(!executable)('find bar in Chromium', () => {
  let browser;
  let page;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: executable, args: ['--no-sandbox'] });
    page = await browser.newPage({ viewport: { width: 900, height: 640 } });
    await page.route(`${ORIGIN}/**`, route => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (name.endsWith('.js')) return route.fulfill({ contentType: 'text/javascript', body: read(name) });
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>
          ${read('os.nova-ui/nova-ui.css')}${read('os.find-bar/find-bar.css')}
          body{margin:0;background:#0d1117;color:#f0f3f6;font:14px system-ui}
          .app-window{position:absolute;left:40px;top:30px;width:560px;height:420px;border:1px solid #30363d}
          .window-content{position:absolute;inset:36px 0 0;overflow:auto;padding:8px}
          nova-virtual-list{display:block;height:160px;overflow:auto}
        </style><body></body>`,
      });
    });
  });

  afterAll(async () => { await browser?.close(); });

  const load = async html => {
    await page.goto(`${ORIGIN}/`);
    await page.addScriptTag({
      type: 'module',
      content: "import '/os.nova-ui/nova-ui.js'; import '/os.find-bar/find-bar.js';",
    });
    await page.waitForFunction(() => window.NovaFind);
    await page.evaluate(markup => {
      document.body.innerHTML = `<div class="app-window"><div class="window-content" tabindex="-1">${markup}</div></div>`;
    }, html);
    await page.focus('.window-content');
  };
  const highlighted = name => page.evaluate(key => [...CSS.highlights.get(key) ?? []].map(String), name);
  const countText = () => page.textContent('.nova-find-count');
  const open = async query => {
    await page.keyboard.press('Control+f');
    await page.keyboard.type(query);
    await page.waitForFunction(() => !['', 'Searching…'].includes(document.querySelector('.nova-find-count').textContent));
  };

  it('highlights the exact characters, across tags and accents', async () => {
    await load('<p>he<b>llo</b> and Héllo</p>');
    await open('hello');
    expect(await countText()).toBe('1/2');
    expect(await highlighted('nova-find-current')).toEqual(['hello']);
    expect(await highlighted('nova-find')).toEqual(['Héllo']);
  });

  it('returns focus and removes every highlight on Escape', async () => {
    await load('<p>hello</p>');
    await open('hello');
    expect(await page.evaluate(() => document.activeElement.closest('.nova-find') !== null)).toBe(true);
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.activeElement.className)).toBe('window-content');
    expect(await highlighted('nova-find')).toEqual([]);
    expect(await highlighted('nova-find-current')).toEqual([]);
  });

  it('scrolls a virtual list to a row that did not exist, and paints it', async () => {
    await load('<nova-virtual-list></nova-virtual-list>');
    await page.evaluate(() => {
      document.querySelector('nova-virtual-list').items = Array.from({ length: 5000 }, (_, i) => `row number ${i}`);
    });
    await open('number 4321');
    await page.waitForFunction(() => [...CSS.highlights.get('nova-find-current')].length === 1);
    expect(await highlighted('nova-find-current')).toEqual(['number 4321']);
  });

  it('scrolls a data table to the cell', async () => {
    await load('<nova-data-table style="display:block;height:220px"></nova-data-table>');
    await page.evaluate(() => {
      const table = document.querySelector('nova-data-table');
      table.columns = [{ key: 'name', label: 'Name' }];
      table.items = Array.from({ length: 900 }, (_, i) => ({ name: `file-${i}.txt` }));
    });
    await open('file-777');
    await page.waitForFunction(() => [...CSS.highlights.get('nova-find-current')].length === 1);
    expect(await highlighted('nova-find-current')).toEqual(['file-777']);
    if (process.env.NOVA_FIND_SHOTS) await page.screenshot({ path: path.join(process.env.NOVA_FIND_SHOTS, 'table.png') });
  });

  it('highlights inside an open shadow root', async () => {
    await load('<div id="host"></div>');
    await page.evaluate(() => {
      document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<p>needle</p>';
    });
    await open('needle');
    expect(await highlighted('nova-find-current')).toEqual(['needle']);
  });

  it('moves out of the way of the current match and stays inside the window', async () => {
    await load('<p style="text-align:right">needle</p>');
    await open('needle');
    const boxes = await page.evaluate(() => {
      const rect = element => element.getBoundingClientRect().toJSON();
      return {
        bar: rect(document.querySelector('.nova-find')),
        match: rect([...CSS.highlights.get('nova-find-current')][0]),
        win: rect(document.querySelector('.app-window')),
      };
    });
    expect(boxes.bar.top).toBeGreaterThan(boxes.match.bottom);
    expect(boxes.bar.left).toBeGreaterThanOrEqual(boxes.win.left);
    expect(boxes.bar.right).toBeLessThanOrEqual(boxes.win.right);
    if (process.env.NOVA_FIND_SHOTS) await page.screenshot({ path: path.join(process.env.NOVA_FIND_SHOTS, 'low.png') });
    await page.evaluate(() => { document.querySelector('.app-window').style.width = '200px'; });
    const narrow = await page.locator('.nova-find').boundingBox();
    expect(narrow.width).toBeLessThanOrEqual(200);
  });

  it('works inside a modal dialog, and Escape closes the bar before the modal', async () => {
    await load('<p>needle</p><nova-modal heading="M"><p>needle in modal</p></nova-modal>');
    await page.evaluate(() => { document.querySelector('nova-modal').open = true; });
    await page.focus('dialog [data-nova-dismiss]');
    await open('needle');
    expect(await countText()).toBe('1/1');
    await page.click('.nova-find [aria-label="Next match"]');
    await page.focus('.nova-find input');
    await page.keyboard.press('Escape');
    expect(await page.locator('.nova-find').count()).toBe(0);
    expect(await page.evaluate(() => document.querySelector('dialog').open)).toBe(true);
  });

  it('stays responsive while searching a huge document', async () => {
    await load(`<div>${'<p>lorem ipsum dolor sit amet</p>'.repeat(20000)}</div>`);
    await open('lorem');
    await page.waitForFunction(() => document.querySelector('.nova-find-count').textContent === '1/1000+', null, { timeout: 30000 });
  });
});
