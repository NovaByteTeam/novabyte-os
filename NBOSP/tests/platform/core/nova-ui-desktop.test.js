// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NovaUI } from '../../../js/libraries/os.nova-ui/nova-ui.js';

const settle = () => new Promise(resolve => setTimeout(resolve, 20));
const key = (element, value, extra = {}) => {
  const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...extra });
  element.dispatchEvent(event);
  return event;
};
const pointer = (target, type, props = {}) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...props });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  target.dispatchEvent(event);
};
function list(names) {
  const element = document.createElement('nova-list');
  for (const name of names) {
    const row = document.createElement('nova-list-item');
    row.textContent = name;
    element.append(row);
  }
  document.body.append(element);
  return element;
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('type-to-jump', () => {
  it('jumps by prefix in a list, and cycles on a repeated letter', () => {
    vi.useFakeTimers();
    const [music, reports, recipes] = list(['Music', 'Reports', 'Recipes']).children;
    music.focus();
    key(music, 'r');
    key(document.activeElement, 'e');
    key(document.activeElement, 'c');
    expect(document.activeElement).toBe(recipes);
    vi.advanceTimersByTime(700);
    key(recipes, 'r');
    expect(document.activeElement).toBe(reports);
    key(reports, 'r');
    expect(document.activeElement).toBe(recipes);
  });

  it('keeps a space inside a name from selecting, and ignores shortcuts', () => {
    const element = list(['Music', 'My files']);
    const [music, files] = element.children;
    const selected = vi.fn();
    element.addEventListener('select', selected);
    music.focus();
    expect(key(music, 'm', { ctrlKey: true }).defaultPrevented).toBe(false);
    key(music, 'm');
    key(document.activeElement, 'y');
    key(document.activeElement, ' ');
    expect(document.activeElement).toBe(files);
    expect(selected).not.toHaveBeenCalled();
  });

  it('moves the tree and table cursors', async () => {
    const tree = document.createElement('nova-tree');
    tree.items = [{ id: 'a', label: 'Apps' }, { id: 'Downloads' }];
    const table = document.createElement('nova-data-table');
    table.columns = [{ key: 'name', label: 'Name' }];
    table.items = [{ name: 'Apps' }, { name: 'Reports' }];
    document.body.append(tree, table);
    await settle();
    key(tree.querySelector('.nova-tree-row'), 'd');
    await settle();
    expect(document.activeElement.dataset.id).toBe('Downloads');
    key(table, 'r');
    await settle();
    expect(table.getAttribute('aria-activedescendant')).toBe(table.querySelectorAll('.nova-vlist-row')[1].querySelector('.nova-table-cell').id);
  });
});

describe('createNovaRubberBand', () => {
  function grid() {
    const host = document.createElement('div');
    const rect = (x, width) => () => ({ left: x, top: 10, width, height: 20, right: x + width, bottom: 30 });
    host.getBoundingClientRect = rect(0, 300);
    for (const x of [10, 60, 200]) {
      const item = document.createElement('div');
      item.getBoundingClientRect = rect(x, 30);
      host.append(item);
    }
    document.body.append(host);
    return host;
  }
  const drag = (host, extra = {}) => {
    pointer(host, 'pointerdown', { clientX: 0, clientY: 0, ...extra });
    pointer(window, 'pointermove', { clientX: 100, clientY: 40 });
  };

  it('selects what the box touches and toggles with Ctrl', () => {
    const host = grid();
    const band = NovaUI.createNovaRubberBand(host);
    const [first, second, third] = host.children;
    drag(host);
    pointer(window, 'pointerup');
    expect(band.selected).toEqual([first, second]);
    drag(host, { ctrlKey: true });
    pointer(window, 'pointerup');
    expect(band.selected).toEqual([]);
    third.setAttribute('aria-selected', 'true');
    drag(host, { shiftKey: true });
    pointer(window, 'pointerup');
    expect(band.selected).toEqual([first, second, third]);
    band.destroy();
    expect(host.style.position).toBe('');
  });

  it('restores the old selection on Escape, and ignores presses on items', () => {
    const host = grid();
    const band = NovaUI.createNovaRubberBand(host);
    drag(host);
    key(document.body, 'Escape');
    expect(band.selected).toEqual([]);
    expect(host.querySelector('.nova-band')).toBeNull();
    drag(host.firstElementChild);
    expect(host.querySelector('.nova-band')).toBeNull();
    band.destroy();
  });
});

describe('createNovaQuickLook', () => {
  it('opens on Space, follows focus, and closes on Space or Escape', () => {
    const element = list(['One', 'Two']);
    const [one, two] = element.children;
    const look = NovaUI.createNovaQuickLook(element, row => document.createTextNode(row.textContent));
    one.focus();
    key(one, ' ');
    expect(document.querySelector('.nova-quick-look').textContent).toBe('One');
    two.focus();
    expect(document.querySelector('.nova-quick-look').textContent).toBe('Two');
    key(two, ' ', { repeat: true });
    expect(look.isOpen).toBe(true);
    key(two, ' ');
    expect(look.isOpen).toBe(false);
    key(two, ' ');
    key(two, 'Escape');
    expect(document.querySelector('.nova-quick-look')).toBeNull();
    look.destroy();
  });

  it('leaves Space alone when there is nothing to preview', () => {
    const element = list(['One']);
    const look = NovaUI.createNovaQuickLook(element, () => null);
    element.firstElementChild.focus();
    key(element.firstElementChild, ' ');
    expect(look.isOpen).toBe(false);
    look.destroy();
  });
});

describe('createNovaInspector', () => {
  it('describes the selection as text and shows the empty note', () => {
    const inspector = NovaUI.createNovaInspector(items => ({
      title: `${items.length} selected`,
      fields: [{ label: 'Name', value: '<b>x</b>' }, { label: 'Size', value: null }],
    }));
    expect(inspector.element.textContent).toBe('Nothing selected');
    inspector.update({});
    expect(inspector.element.querySelector('h2').textContent).toBe('1 selected');
    expect(inspector.element.querySelector('b')).toBeNull();
    expect(inspector.element.querySelectorAll('dd')[1].textContent).toBe('—');
    inspector.update([]);
    expect(inspector.element.textContent).toBe('Nothing selected');
  });
});

describe('createNovaJumpList', () => {
  it('reads recent items on each open and stays out of the way when empty', () => {
    const icon = document.createElement('button');
    document.body.append(icon);
    let recent = [];
    const opened = vi.fn();
    const jump = NovaUI.createNovaJumpList(icon, { recent: () => recent });
    const open = () => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
      icon.dispatchEvent(event);
      return event;
    };
    expect(open().defaultPrevented).toBe(false);
    recent = [{ label: 'notes.txt', action: opened }];
    expect(open().defaultPrevented).toBe(true);
    const entry = document.querySelector('nova-list-item');
    expect(entry.textContent).toBe('notes.txt');
    entry.click();
    expect(opened).toHaveBeenCalledTimes(1);
    jump.destroy();
    expect(document.querySelector('nova-popover')).toBeNull();
  });
});

describe('createNovaHoverCard', () => {
  it('waits, stays while hovered, and closes on Escape', () => {
    vi.useFakeTimers();
    const target = document.createElement('button');
    document.body.append(target);
    const hover = NovaUI.createNovaHoverCard(target, () => document.createTextNode('Details'));
    pointer(target, 'pointerover');
    vi.advanceTimersByTime(499);
    expect(document.querySelector('.nova-hover-card')).toBeNull();
    vi.advanceTimersByTime(1);
    const card = document.querySelector('.nova-hover-card');
    expect(target.getAttribute('aria-describedby')).toBe(card.id);
    pointer(target, 'pointerout');
    pointer(card, 'pointerenter');
    vi.advanceTimersByTime(1000);
    expect(card.isConnected).toBe(true);
    key(document.body, 'Escape');
    expect(card.isConnected).toBe(false);
    expect(target.hasAttribute('aria-describedby')).toBe(false);
    hover.destroy();
  });
});
