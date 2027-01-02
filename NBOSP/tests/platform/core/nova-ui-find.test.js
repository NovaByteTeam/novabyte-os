// @vitest-environment jsdom
// The find bar's edge-case table, one block per row. Highlighting, focus and
// anything needing layout live in nova-ui-find.chromium.test.js.
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../js/libraries/os.nova-ui/nova-ui.js';
import {
  createDataProvider, createFindBar, createTextProvider, createWebviewProvider, openFind, registerProvider,
} from '../../../js/libraries/os.find-bar/find-bar.js';

// tests/setup.js swaps in a bare AbortController whose signal can't throw.
globalThis.AbortController = class {
  signal = {
    aborted: false,
    addEventListener() {},
    removeEventListener() {},
    throwIfAborted() {
      if (this.aborted) throw new DOMException('Aborted', 'AbortError');
    },
  };
  abort() { this.signal.aborted = true; }
};

const settle = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));

function mount(html) {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

const count = async (html, query) => (await createTextProvider(mount(html)).search(query)).total;

function appWindow(html) {
  const win = document.createElement('div');
  win.className = 'app-window';
  win.innerHTML = `<div class="window-content">${html}</div>`;
  document.body.append(win);
  return win;
}

const type = async (bar, value) => {
  bar.input.value = value;
  bar.input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await settle();
};
const press = (target, key, extra = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
  target.dispatchEvent(event);
  return event;
};
const countText = bar => bar.element.querySelector('.nova-find-count').textContent;
const noteText = bar => bar.element.querySelector('.nova-find-note').textContent;

afterEach(() => {
  document.body.replaceChildren();
  delete globalThis.OS;
});

describe('text split across tags', () => {
  it('matches across inline tags', async () => {
    expect(await count('<p>he<b>llo</b> there</p>', 'hello')).toBe(1);
  });

  it('never matches across blocks, cells or line breaks', async () => {
    expect(await count('<div>he</div><div>llo</div>', 'hello')).toBe(0);
    expect(await count('<table><tr><td>he</td><td>llo</td></tr></table>', 'hello')).toBe(0);
    expect(await count('<p>he<br>llo</p>', 'hello')).toBe(0);
  });

  it('treats source line wrapping as one space', async () => {
    expect(await count('<p>quick\n      brown</p>', 'quick brown')).toBe(1);
  });
});

describe('accents, emoji and other scripts', () => {
  it('folds case and Latin accents both ways', async () => {
    expect(await count('<p>Café CAFE cafe\u0301</p>', 'cafe')).toBe(3);
    expect(await count('<p>cafe</p>', 'CAFÉ')).toBe(1);
  });

  it('maps a match back to the original characters', async () => {
    const root = mount('<p>a ﬁle, İstanbul</p>');
    const provider = createTextProvider(root);
    expect((await provider.search('file')).total).toBe(1);
    expect((await provider.search('istanbul')).total).toBe(1);
  });

  it('keeps marks that change the letter', async () => {
    expect(await count('<p>が</p>', 'か')).toBe(0);
    expect(await count('<p>й</p>', 'и')).toBe(0);
  });

  it('does not match half of an emoji cluster', async () => {
    expect(await count('<p>👨‍👩‍👧</p>', '👨')).toBe(0);
    expect(await count('<p>👨‍👩‍👧</p>', '👨‍👩‍👧')).toBe(1);
  });
});

describe('hidden text', () => {
  it('skips what cannot be seen', async () => {
    const html = '<p hidden>x</p><p style="display:none">x</p><p style="visibility:hidden">x</p>'
      + '<div inert><p>x</p></div>'
      + '<span style="position:absolute;overflow:hidden;width:1px;height:1px">x</span>';
    expect(await count(html, 'x')).toBe(0);
  });

  it('keeps visible text that is aria-hidden, and visible children of hidden parents', async () => {
    expect(await count('<p aria-hidden="true">x</p>', 'x')).toBe(1);
    expect(await count('<div style="visibility:hidden"><p style="visibility:visible">x</p></div>', 'x')).toBe(1);
  });
});

describe('closed disclosures and inactive tabs', () => {
  it('searches only the summary of a closed disclosure', async () => {
    expect(await count('<details><summary>x</summary><p>x</p></details>', 'x')).toBe(1);
    expect(await count('<details open><summary>x</summary><p>x</p></details>', 'x')).toBe(2);
  });
});

describe('inputs and textareas', () => {
  it('searches values but never passwords, and says so', async () => {
    const provider = createTextProvider(mount('<input value="secret"><textarea>secret</textarea>'
      + '<input type="password" value="secret">'));
    const result = await provider.search('secret');
    expect(result.total).toBe(2);
    expect(result.notes).toEqual(['Password fields are not searched.']);
  });

  it('marks the current field', async () => {
    const root = mount('<input value="abc">');
    const provider = createTextProvider(root);
    await provider.search('abc');
    provider.next();
    expect(root.firstChild.hasAttribute('data-nova-find-current')).toBe(true);
    provider.clear();
    expect(root.firstChild.hasAttribute('data-nova-find-current')).toBe(false);
  });
});

describe('shadow DOM', () => {
  it('searches open roots', async () => {
    const root = mount('<div></div>');
    root.firstChild.attachShadow({ mode: 'open' }).innerHTML = '<p>needle</p>';
    expect((await createTextProvider(root).search('needle')).total).toBe(1);
  });
});

describe('virtual lists and data tables', () => {
  const rows = Array.from({ length: 2000 }, (_, i) => `row ${i}`);

  it('searches rows that were never rendered, then asks for the row', async () => {
    const reveal = vi.fn(async () => []);
    const provider = createDataProvider({ count: () => rows.length, texts: i => [rows[i]], reveal });
    expect((await provider.search('row 1999')).total).toBe(1);
    provider.next();
    expect(reveal).toHaveBeenCalledWith(1999);
  });

  it('counts a nova-virtual-list through its items', async () => {
    const win = appWindow('<nova-virtual-list></nova-virtual-list>');
    const list = win.querySelector('nova-virtual-list');
    list.items = rows;
    const bar = createFindBar({ host: win, root: win.firstChild });
    await type(bar, 'row 1999');
    expect(countText(bar)).toBe('1/1');
  });

  it('searches data-table cells one at a time, and its headers as text', async () => {
    const win = appWindow('<nova-data-table></nova-data-table>');
    const table = win.querySelector('nova-data-table');
    table.columns = [{ key: 'a', label: 'Alpha' }, { key: 'b', label: 'Beta' }];
    table.items = [{ a: 'foo', b: 'bar' }];
    await settle();
    const bar = createFindBar({ host: win, root: win.firstChild });
    await type(bar, 'foobar');
    expect(countText(bar)).toBe('No results');
    await type(bar, 'bar');
    expect(countText(bar)).toBe('1/1');
    await type(bar, 'alpha');
    expect(countText(bar)).toBe('1/1');
  });

  it('re-reads when the items are swapped', async () => {
    const win = appWindow('<nova-virtual-list></nova-virtual-list>');
    const list = win.querySelector('nova-virtual-list');
    list.items = ['apple'];
    const bar = createFindBar({ host: win, root: win.firstChild });
    await type(bar, 'apple');
    list.items = ['apple', 'apple pie'];
    await settle(300);
    expect(countText(bar)).toBe('1/2');
  });
});

describe('canvas, images and frames', () => {
  it('says what it could not search', async () => {
    const result = await createTextProvider(mount('<canvas></canvas><iframe></iframe>')).search('x');
    expect(result.notes).toEqual(['Drawings and charts are not searched.', 'Embedded pages are not searched.']);
  });

  it('uses a provider registered for such content', async () => {
    const win = appWindow('<canvas></canvas>');
    const search = vi.fn(async () => ({ total: 3, capped: false, notes: [] }));
    let current = -1;
    const unregister = registerProvider(win.querySelector('canvas'), {
      get current() { return current; },
      search,
      next: () => { current += 1; return current < 3; },
      previous: () => false,
      clear: () => { current = -1; },
    });
    const bar = createFindBar({ host: win, root: win.firstChild });
    await type(bar, 'x');
    expect(countText(bar)).toBe('1/3');
    expect(noteText(bar)).toBe('');
    unregister();
  });
});

describe('webviews', () => {
  const guest = total => {
    let ordinal = 0;
    return {
      find: vi.fn((_, options, done) => {
        ordinal = options.backward ? ordinal - 1 : ordinal + 1;
        done({ numberOfMatches: total, activeMatchOrdinal: ordinal, canceled: false });
      }),
      stopFinding: vi.fn(),
    };
  };

  it('uses the native find and admits its limits', async () => {
    const webview = guest(4);
    const provider = createWebviewProvider(webview);
    const result = await provider.search('x');
    expect(result.total).toBe(4);
    expect(result.notes).toEqual(['Only what this app has drawn so far is searched.']);
    provider.clear();
    expect(webview.stopFinding).toHaveBeenCalledWith('clear');
  });

  it('reports a guest it cannot search as a failure, not zero matches', async () => {
    const provider = createWebviewProvider({ find: () => { throw new Error('gone'); } });
    const result = await provider.search('x');
    expect(result.failed).toBe(true);
  });

  it('opens from the relayed guest shortcut', () => {
    const win = appWindow('<webview></webview>');
    const webview = win.querySelector('webview');
    webview.executeScript = vi.fn();
    webview.dispatchEvent(new Event('loadstop'));
    expect(webview.executeScript).toHaveBeenCalledOnce();
    const message = new Event('consolemessage');
    message.message = '__nova_find_shortcut__';
    webview.dispatchEvent(message);
    expect(win.querySelector('.nova-find')).not.toBeNull();
  });
});

describe('content changing while open', () => {
  it('re-runs and keeps its place', async () => {
    const win = appWindow('<p>x</p><p>x</p><p>x</p>');
    const bar = createFindBar({ host: win, root: win.firstChild });
    await type(bar, 'x');
    press(bar.input, 'Enter');
    expect(countText(bar)).toBe('2/3');
    win.firstChild.insertAdjacentHTML('beforeend', '<p>x</p>');
    await settle(300);
    expect(countText(bar)).toBe('2/4');
  });
});

describe('huge documents', () => {
  it('caps at 1000 and shows a plus', async () => {
    const win = appWindow(`<p>${'x '.repeat(1500)}</p>`);
    const bar = createFindBar({ host: win, root: win.firstChild });
    await type(bar, 'x');
    await settle(200);
    expect(countText(bar)).toBe('1/1000+');
  });

  it('abandons a search when a newer one starts', async () => {
    const controller = new AbortController();
    const provider = createTextProvider(mount('<p>x</p>'));
    controller.abort();
    await expect(provider.search('x', { signal: controller.signal })).rejects.toThrow();
  });
});

describe('modals', () => {
  it('searches only the modal and puts the bar inside it', async () => {
    const win = appWindow('<p>x</p><dialog open><p>x</p></dialog>');
    const bar = openFind(win.querySelector('p'));
    expect(bar.element.parentElement.tagName).toBe('DIALOG');
    await type(bar, 'x');
    expect(countText(bar)).toBe('1/1');
  });

  it('drops a bar that a newly opened modal has covered', async () => {
    const win = appWindow('<p>x</p>');
    const bar = openFind(win.querySelector('p'));
    win.firstChild.insertAdjacentHTML('beforeend', '<dialog open>hi</dialog>');
    await settle();
    expect(bar.element.isConnected).toBe(false);
  });
});

describe('IME typing', () => {
  it('neither searches nor acts on Enter while composing', async () => {
    const win = appWindow('<p>にほん にほん</p>');
    const bar = createFindBar({ host: win, root: win.firstChild });
    bar.input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    await type(bar, 'にほん');
    expect(countText(bar)).toBe('');
    expect(press(bar.input, 'Enter', { isComposing: true }).defaultPrevented).toBe(false);
    bar.input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await settle();
    expect(countText(bar)).toBe('1/2');
  });
});

describe('keyboard and screen readers', () => {
  it('opens on Ctrl+F for a window, and leaves terminals and handled keys alone', () => {
    const win = appWindow('<p tabindex="0">x</p><div class="xterm"><textarea></textarea></div>');
    expect(press(win.querySelector('textarea'), 'f', { ctrlKey: true }).defaultPrevented).toBe(false);
    const claim = event => event.preventDefault();
    document.addEventListener('keydown', claim);
    press(win.querySelector('p'), 'f', { ctrlKey: true });
    document.removeEventListener('keydown', claim);
    expect(win.querySelector('.nova-find')).toBeNull();
    expect(press(win.querySelector('p'), 'f', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(win.querySelector('.nova-find')).not.toBeNull();
  });

  it('labels its controls, wraps both ways and restores focus on Escape', async () => {
    const win = appWindow('<button>back</button><p>x x</p>');
    const button = win.querySelector('button');
    button.focus();
    const bar = createFindBar({ host: win, root: win.firstChild });
    expect(document.activeElement).toBe(bar.input);
    expect(bar.element.getAttribute('role')).toBe('search');
    expect([...bar.element.querySelectorAll('button, input')].every(el => el.hasAttribute('aria-label'))).toBe(true);
    await type(bar, 'x');
    press(bar.input, 'Enter', { shiftKey: true });
    expect(countText(bar)).toBe('2/2');
    press(bar.input, 'Enter');
    expect(countText(bar)).toBe('1/2');
    press(bar.input, 'Escape');
    expect(bar.element.isConnected).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('tears itself down when its window is closed', async () => {
    const win = appWindow('<p>x</p>');
    const onClose = vi.fn();
    createFindBar({ host: win, root: win.firstChild, onClose });
    win.remove();
    await settle();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
