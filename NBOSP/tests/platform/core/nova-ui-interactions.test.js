// @vitest-environment jsdom
// ── The 2026-12 kit additions: combobox, toast, tooltip, resizable split,
// data-table editing/selection/reordering, tree drag-and-drop, form
// participation and the command palette. One behaviour test per feature,
// mirroring the contracts nova-ui.md documents. ──────────────────────────
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NovaUI } from '../../../js/libraries/os.nova-ui/nova-ui.js';

const settle = () => new Promise(resolve => setTimeout(resolve, 20));

function key(element, value, extra = {}) {
  element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...extra }));
}

// jsdom has no DragEvent: a plain Event with a overridden target drives the
// same listeners (dragstart/dragover/drop read only target and dataTransfer).
function dropOn(target) {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'target', { value: target });
  target.dispatchEvent(event);
}

describe('nova-combobox', () => {
  it('registers with the combobox role and adopts option children', () => {
    expect(customElements.get('nova-combobox')).toBeTruthy();
    const combo = document.createElement('nova-combobox');
    combo.setAttribute('aria-label', 'Country');
    combo.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option><option value="dk">Denmark</option>';
    document.body.append(combo);
    expect(combo.getAttribute('role')).toBe('combobox');
    expect(combo.getAttribute('aria-expanded')).toBe('false');
    expect(combo.__popup.querySelectorAll('[role="option"]')).toHaveLength(3);
  });

  describe('nova search clear', () => {
    it('uses a vector clear button and clears the search field', () => {
      const field = document.createElement('nova-text-field');
      field.setAttribute('type', 'search');
      field.setAttribute('value', 'query');
      document.body.append(field);
      const input = field.querySelector('input');
      const clear = field.querySelector('.nova-search-clear');
      expect(clear).not.toBeNull();
      expect(clear.querySelector('.nova-close-icon')?.tagName.toLowerCase()).toBe('svg');
      expect(clear.hidden).toBe(false);
      clear.click();
      expect(input.value).toBe('');
      expect(field.value).toBe('');
      expect(clear.hidden).toBe(true);
    });

    describe('nova prompt', () => {
      it('returns the entered value and removes the modal', async () => {
        const result = NovaUI.createNovaPrompt({
          heading: 'Link URL',
          label: 'Link URL',
          initialValue: '',
          confirmLabel: 'Apply',
        });
        const modal = document.querySelector('nova-modal');
        const field = modal.querySelector('nova-text-field');
        field.value = 'https://example.test';
        modal.querySelectorAll('nova-button')[1].click();
        await expect(result).resolves.toBe('https://example.test');
        expect(document.querySelector('nova-modal')).toBeNull();
      });
    });
  });

  it('filters options by the typed query', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option>';
    document.body.append(combo);
    combo.__input.value = 'swed';
    combo.__filter('swed');
    expect(combo.__popup.querySelectorAll('[role="option"]')).toHaveLength(1);
    expect(combo.__popup.querySelector('[role="option"]').dataset.value).toBe('se');
  });

  it('selects a single value from the popup and reports change', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option>';
    document.body.append(combo);
    const changes = vi.fn();
    combo.addEventListener('change', changes);
    combo.__choose('no');
    expect(combo.value).toBe('no');
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('renders and removes multi-select pills', () => {
    const combo = document.createElement('nova-combobox');
    combo.setAttribute('multiple', '');
    combo.innerHTML = '<option value="se">Sweden</option><option value="dk">Denmark</option>';
    document.body.append(combo);
    combo.selectedValues = ['se', 'dk'];
    expect(combo.__pills.querySelectorAll('.nova-combobox-pill')).toHaveLength(2);
    expect(JSON.parse(combo.value)).toEqual(['se', 'dk']);
    combo.__pills.querySelector('.nova-combobox-pill-remove').click();
    expect(combo.selectedValues).toEqual(['dk']);
  });

  it('renders selected values assigned before connection', () => {
    const combo = document.createElement('nova-combobox');
    combo.setAttribute('multiple', '');
    combo.innerHTML = '<option value="ada@nova.dev">ada@nova.dev</option>';
    combo.selectedValues = ['ada@nova.dev'];
    document.body.append(combo);
    expect(combo.__pills.querySelectorAll('.nova-combobox-pill')).toHaveLength(1);
    expect(combo.__pills.textContent).toContain('ada@nova.dev');
  });

  it('navigates the popup with the keyboard', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option>';
    document.body.append(combo);
    combo.__input.focus();
    key(combo.__input, 'ArrowDown');
    expect(combo.getAttribute('aria-expanded')).toBe('true');
    expect(combo.__activeOption).toBeTruthy();
    expect(combo.getAttribute('aria-activedescendant')).toBe(combo.__activeOption.id);
  });

  it('does not show a permanent active row until keyboard navigation', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option>';
    document.body.append(combo);
    combo.__showPopup();
    expect(combo.__activeOption).toBeNull();
    expect(combo.__popup.querySelector('[active]')).toBeNull();
    expect(combo.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('positions its popup in the viewport instead of inside overflow ancestors', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option>';
    document.body.append(combo);
    combo.getBoundingClientRect = () => ({
      left: 20,
      top: 40,
      right: 220,
      bottom: 68,
      width: 200,
      height: 28,
    });
    combo.__showPopup();
    expect(combo.__popup.style.left).toBe('20px');
    expect(combo.__popup.style.top).toBe('72px');
    expect(combo.__popup.style.width).toBe('200px');
  });

  it('places its popup by the containing block a transformed ancestor gives it', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option>';
    document.body.append(combo);
    // Inside an app window (transform: scale(1)) fixed coordinates count
    // from the window, not the viewport: the field is 300,200 into it.
    combo.getBoundingClientRect = () => ({
      left: 320, top: 240, right: 520, bottom: 268, width: 200, height: 28,
    });
    combo.__showPopup();
    combo.__popup.getBoundingClientRect = () => ({
      left: 300, top: 200, right: 520, bottom: 300, width: 220, height: 100,
    });
    combo.__placePopup();
    expect(combo.__popup.style.left).toBe('20px');
    expect(combo.__popup.style.top).toBe('72px');
    expect(combo.__popup.style.width).toBe('200px');
  });

  it('gives comboboxes without an id a popup id of their own', () => {
    const host = document.createElement('div');
    host.innerHTML = '<nova-combobox aria-label="One"><option>a</option></nova-combobox>'
      + '<nova-combobox aria-label="Two"><option>b</option></nova-combobox>';
    document.body.append(host);
    const [one, two] = host.children;
    expect(one.getAttribute('aria-controls')).not.toBe(two.getAttribute('aria-controls'));
    expect(document.getElementById(one.getAttribute('aria-controls'))).toBe(one.__popup);
    expect(document.getElementById(two.getAttribute('aria-controls'))).toBe(two.__popup);
  });

  it('closes on a click outside, before and after a move in the page', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option>';
    document.body.append(combo);
    combo.__showPopup();
    document.body.click();
    expect(combo.open).toBe(false);
    combo.remove();
    document.body.append(combo);
    combo.__showPopup();
    expect(combo.open).toBe(true);
    document.body.click();
    expect(combo.open).toBe(false);
  });

  it('closes on page scroll but not when the popup itself scrolls', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option>';
    document.body.append(combo);
    combo.__showPopup();
    document.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(combo.open).toBe(false);

    combo.__showPopup();
    const popupScroll = new Event('scroll', { bubbles: true });
    combo.__popup.dispatchEvent(popupScroll);
    expect(combo.open).toBe(true);
  });

  it('restores the full option list after a filtered single selection', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option><option value="dk">Denmark</option>';
    document.body.append(combo);
    combo.__input.value = 'Norway';
    combo.__filter('Norway');
    combo.__choose('no');
    expect(combo.__input.value).toBe('Norway');
    expect(combo.__popup.querySelectorAll('[role="option"]')).toHaveLength(3);
  });

  it('handles each key once: arrows move one option and Backspace removes one pill', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option><option value="dk">Denmark</option>';
    document.body.append(combo);
    combo.__input.focus();
    // The key reaches the inner input and then bubbles to the host.
    key(combo.__input, 'ArrowDown');
    expect(combo.__activeOption?.dataset.value).toBe('se');
    key(combo.__input, 'ArrowDown');
    expect(combo.__activeOption?.dataset.value).toBe('no');
    key(combo.__input, 'ArrowUp');
    expect(combo.__activeOption?.dataset.value).toBe('se');

    const multi = document.createElement('nova-combobox');
    multi.setAttribute('multiple', '');
    multi.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option>';
    document.body.append(multi);
    multi.selectedValues = ['se', 'no'];
    key(multi.__input, 'Backspace');
    expect(multi.selectedValues).toEqual(['se']);
  });

  it('still handles keys from inside the control but outside the input', () => {
    const combo = document.createElement('nova-combobox');
    combo.setAttribute('multiple', '');
    combo.innerHTML = '<option value="se">Sweden</option><option value="no">Norway</option>';
    document.body.append(combo);
    combo.selectedValues = ['se', 'no'];
    const remove = combo.__pills.querySelector('.nova-combobox-pill-remove');
    key(remove, 'Backspace');
    expect(combo.selectedValues).toEqual(['se']);
  });

  it('removes its document click listener on disconnect', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option>';
    document.body.append(combo);
    const hide = vi.spyOn(combo, '__hidePopup');
    combo.remove();
    // Disconnecting hides the popup itself; a later document click must not.
    hide.mockClear();
    document.body.click();
    expect(hide).not.toHaveBeenCalled();
  });

  it('opens and closes from the chevron', () => {
    const combo = document.createElement('nova-combobox');
    combo.innerHTML = '<option value="se">Sweden</option>';
    document.body.append(combo);
    combo.__chevron.click();
    expect(combo.open).toBe(true);
    combo.__chevron.click();
    expect(combo.open).toBe(false);
  });
});

describe('nova-toast', () => {
  it('shows through the shared region and dismisses', () => {
    const toast = NovaUI.createNovaToast({ message: 'Copied to clipboard' });
    expect(toast.tagName).toBe('NOVA-TOAST');
    expect(toast.hasAttribute('open')).toBe(true);
    expect(toast.getAttribute('role')).toBe('status');
    expect(document.querySelector('.nova-toast-region')).not.toBeNull();
    toast.dismiss();
    expect(toast.isConnected).toBe(false);
  });

  describe('nova close icons', () => {
    it('uses an inline SVG for generated close and remove buttons', () => {
      const toast = NovaUI.createNovaToast({ message: 'Saved', duration: 0 });
      const icon = toast.querySelector('.nova-close-icon');
      expect(icon?.tagName.toLowerCase()).toBe('svg');
      expect(icon?.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(icon?.querySelector('path')?.getAttribute('d')).toBe('M6 6L18 18M18 6L6 18');
      toast.dismiss();
    });
  });

  it('keeps a zero-duration toast until dismissed', () => {
    vi.useFakeTimers();
    const toast = NovaUI.createNovaToast({ message: 'Pinned', duration: 0 });
    vi.advanceTimersByTime(10_000);
    expect(toast.hasAttribute('open')).toBe(true);
    toast.dismiss();
    vi.useRealTimers();
  });

  it('auto-dismisses after the duration', () => {
    vi.useFakeTimers();
    const dismissed = vi.fn();
    const toast = NovaUI.createNovaToast({ message: 'Timed', duration: 100, onDismiss: dismissed });
    vi.advanceTimersByTime(150);
    expect(dismissed).toHaveBeenCalledTimes(1);
    expect(toast.isConnected).toBe(false);
    vi.useRealTimers();
  });

  it('dismisses a toast written in markup without a duration after five seconds', () => {
    vi.useFakeTimers();
    // Five seconds is the documented default of the duration attribute. On
    // the markup path nothing writes the attribute before show().
    const toast = document.createElement('nova-toast');
    toast.textContent = 'Saved';
    document.body.append(toast);
    const dismissed = vi.fn();
    toast.addEventListener('dismiss', dismissed);
    toast.show();
    vi.advanceTimersByTime(4999);
    expect(dismissed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(dismissed).toHaveBeenCalledTimes(1);
    expect(toast.isConnected).toBe(false);
    vi.useRealTimers();
  });
});

describe('nova-tooltip', () => {
  it('opens on anchor hover and closes on leave', async () => {
    const anchor = document.createElement('button');
    anchor.id = 'tip-anchor';
    const tip = document.createElement('nova-tooltip');
    tip.setAttribute('for', 'tip-anchor');
    tip.setAttribute('delay', '0');
    tip.textContent = 'Saves the draft';
    document.body.append(anchor, tip);
    anchor.dispatchEvent(new MouseEvent('mouseenter'));
    await settle();
    expect(tip.hasAttribute('open')).toBe(true);
    anchor.dispatchEvent(new MouseEvent('mouseleave'));
    expect(tip.hasAttribute('open')).toBe(false);
  });

  it('opens on anchor focus for keyboard users', async () => {
    const anchor = document.createElement('button');
    anchor.id = 'tip-focus-anchor';
    const tip = document.createElement('nova-tooltip');
    tip.setAttribute('for', 'tip-focus-anchor');
    tip.setAttribute('delay', '0');
    tip.textContent = 'Hint';
    document.body.append(anchor, tip);
    anchor.dispatchEvent(new FocusEvent('focus'));
    await settle();
    expect(tip.hasAttribute('open')).toBe(true);
    anchor.dispatchEvent(new FocusEvent('blur'));
    expect(tip.hasAttribute('open')).toBe(false);
  });

  it('positions the tooltip from its named anchor', () => {
    const anchor = document.createElement('button');
    anchor.id = 'tip-position-anchor';
    const tip = document.createElement('nova-tooltip');
    tip.setAttribute('for', 'tip-position-anchor');
    tip.setAttribute('placement', 'bottom');
    document.body.append(anchor, tip);
    anchor.getBoundingClientRect = () => ({
      left: 100, top: 40, right: 140, bottom: 60, width: 40, height: 20,
    });
    tip.getBoundingClientRect = () => ({
      left: 0, top: 0, right: 80, bottom: 30, width: 80, height: 30,
    });
    tip.show();
    expect(tip.style.left).toBe('80px');
    expect(tip.style.top).toBe('66px');
  });

  it('places itself by the containing block a transformed ancestor gives it', () => {
    const anchor = document.createElement('button');
    anchor.id = 'tip-window-anchor';
    const tip = document.createElement('nova-tooltip');
    tip.setAttribute('for', anchor.id);
    tip.setAttribute('placement', 'bottom');
    document.body.append(anchor, tip);
    // Inside an app window (transform: scale(1)) fixed coordinates count
    // from the window: the tooltip's 0,0 is 300,200 into the viewport.
    tip.getBoundingClientRect = () => ({ left: 300, top: 200, right: 380, bottom: 230, width: 80, height: 30 });
    anchor.getBoundingClientRect = () => ({ left: 320, top: 240, right: 360, bottom: 260, width: 40, height: 20 });
    tip.show();
    expect(tip.style.left).toBe('0px');
    expect(tip.style.top).toBe('66px');
  });
});

describe('nova-split resizable', () => {
  it('adds a keyboard-accessible separator handle', () => {
    const split = document.createElement('nova-split');
    split.setAttribute('resizable', '');
    const left = document.createElement('nova-pane');
    const right = document.createElement('nova-pane');
    split.append(left, right);
    document.body.append(split);
    const handle = split.querySelector('.nova-split-handle');
    expect(handle).not.toBeNull();
    expect(handle.getAttribute('role')).toBe('separator');
    expect(handle.getAttribute('tabindex')).toBe('0');
    expect(handle.previousElementSibling).toBe(left);
    expect(handle.nextElementSibling).toBe(right);

    const resizes = vi.fn();
    split.addEventListener('resize', resizes);
    key(handle, 'ArrowRight');
    expect(resizes).toHaveBeenCalledTimes(1);
    expect(typeof resizes.mock.calls[0][0].detail.pixels).toBe('number');
  });

  it('removes the handle when resizable is cleared', () => {
    const split = document.createElement('nova-split');
    split.setAttribute('resizable', '');
    split.append(document.createElement('nova-pane'), document.createElement('nova-pane'));
    document.body.append(split);
    split.removeAttribute('resizable');
    expect(split.querySelector('.nova-split-handle')).toBeNull();
  });

  it('tells assistive technology the keys, orientation and range of the handle', () => {
    const split = document.createElement('nova-split');
    split.setAttribute('resizable', '');
    split.setAttribute('vertical', '');
    split.setAttribute('min', '120');
    split.setAttribute('max', '360');
    const first = document.createElement('nova-pane');
    split.append(first, document.createElement('nova-pane'));
    // jsdom lays nothing out; stand in for the first pane's measured size.
    Object.defineProperty(first, 'offsetHeight', { value: 240 });
    document.body.append(split);
    const handle = split.querySelector('.nova-split-handle');
    expect(handle.getAttribute('aria-orientation')).toBe('horizontal');
    // A vertical split answers Arrow Up and Arrow Down, so that is what the
    // handle must advertise.
    expect(handle.getAttribute('aria-keyshortcuts')).toBe('ArrowUp ArrowDown Home End');
    expect(handle.getAttribute('aria-valuemin')).toBe('120');
    expect(handle.getAttribute('aria-valuemax')).toBe('360');
    expect(handle.getAttribute('aria-valuenow')).toBe('240');

    split.removeAttribute('vertical');
    expect(handle.getAttribute('aria-orientation')).toBe('vertical');
    expect(handle.getAttribute('aria-keyshortcuts')).toBe('ArrowLeft ArrowRight Home End');
  });

  it('stacks the panes of a vertical split', () => {
    // jsdom lays nothing out, so the stylesheet is read as text like the
    // kit's other layout contracts. The handle's vertical rules give it
    // width: auto; in a row that is a 0px box (Chromium: 0 × 7px), so the
    // panes have to be stacked for the handle to exist at all.
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8');
    expect(stylesheet).toMatch(/nova-split\[vertical\]\s*\{[^}]*flex-direction:\s*column;/);
  });
});

describe('nova-data-table interactions', () => {
  function buildTable() {
    const table = document.createElement('nova-data-table');
    table.setAttribute('selectable', '');
    table.setAttribute('editable', '');
    table.setAttribute('resizable-columns', '');
    table.setAttribute('reorderable-columns', '');
    table.columns = [
      { key: 'name', label: 'Name', sortable: true, editable: true },
      { key: 'size', label: 'Size', sortable: true },
    ];
    table.items = [{ name: 'Alpha', size: 12 }, { name: 'Beta', size: 24 }];
    document.body.append(table);
    return table;
  }

  it('renders the selection column and fires selectionchange', async () => {
    const table = buildTable();
    await settle();
    expect(table.querySelector('[data-nova-select-all]')).not.toBeNull();
    expect(table.querySelectorAll('[data-nova-select-row]')).toHaveLength(2);

    const changes = vi.fn();
    table.addEventListener('selectionchange', changes);
    table.querySelector('[data-nova-select-row]').click();
    await settle();
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0].detail.selectedRows).toEqual([0]);
    expect(table.selectedRows).toEqual([0]);
  });

  it('opens the inline editor on dblclick and reports cellchange', async () => {
    const table = buildTable();
    await settle();
    const changes = vi.fn();
    table.addEventListener('cellchange', changes);
    const cell = table.__list.querySelectorAll('.nova-table-cell')[1];
    cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();
    const editor = table.querySelector('.nova-table-cell-editor');
    expect(editor).not.toBeNull();
    editor.value = 'Renamed';
    key(editor, 'Enter');
    await settle();
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0].detail).toMatchObject({ key: 'name', value: 'Renamed' });
  });

  it('leaves keys pressed inside its own controls to them', async () => {
    const table = buildTable();
    await settle();
    table.focus();
    key(table, 'Enter');
    key(table, 'Enter');
    await settle();
    const editor = table.querySelector('.nova-table-cell-editor');
    expect(editor).not.toBeNull();
    const activations = vi.fn();
    table.addEventListener('cellactivate', activations);
    // The caret moves inside the editor; the grid cursor stays put.
    key(editor, 'ArrowRight');
    key(editor, 'Home');
    key(editor, 'ArrowDown');
    key(editor, 'End');
    await settle();
    expect(table.querySelector('.nova-table-cell-editor')).toBe(editor);
    expect(table.__cursor).toEqual({ row: 0, col: 0 });
    // Enter commits once and does not activate the cell a second time.
    key(editor, 'Enter');
    await settle();
    expect(activations).not.toHaveBeenCalled();
    expect(table.__cursor).toEqual({ row: 0, col: 0 });

    const handle = table.querySelectorAll('.nova-table-resize-handle')[1];
    handle.focus();
    key(handle, 'ArrowRight');
    await settle();
    expect(table.__cursor).toEqual({ row: 0, col: 0 });
    const sort = table.querySelector('.nova-table-columnheader button');
    sort.focus();
    key(sort, 'Enter');
    expect(activations).not.toHaveBeenCalled();
  });

  it('exposes keyboard and pointer column resize handles', async () => {
    const table = buildTable();
    await settle();
    expect(table.querySelectorAll('.nova-table-resize-handle')).toHaveLength(2);
    const handle = table.querySelector('.nova-table-resize-handle');
    const resizes = vi.fn();
    table.addEventListener('columnresize', resizes);
    key(handle, 'ArrowRight');
    await settle();
    expect(resizes).toHaveBeenCalledTimes(1);
    expect(resizes.mock.calls[0][0].detail.key).toBe('name');
  });

  it('reorders columns through header drop and reports columnreorder', async () => {
    const table = buildTable();
    await settle();
    const headers = table.querySelectorAll('.nova-table-columnheader[data-nova-column-key]');
    expect(headers).toHaveLength(2);
    const events = vi.fn();
    table.addEventListener('columnreorder', events);
    // Simulate the drag sequence the header wires up (dragstart sets the
    // source key; dragover previews; drop commits the reorder).
    const [first, second] = headers;
    const startEvent = new Event('dragstart', { bubbles: true });
    Object.defineProperty(startEvent, 'target', { value: first });
    first.dispatchEvent(startEvent);
    expect(table.__novaDragColumnKey).toBe('name');
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(dropEvent, 'target', { value: second });
    second.dispatchEvent(dropEvent);
    await settle();
    expect(events).toHaveBeenCalledTimes(1);
    expect(events.mock.calls[0][0].detail.order).toEqual(['size', 'name']);
  });
});

describe('nova-tree drag-and-drop', () => {
  function buildTree() {
    const tree = document.createElement('nova-tree');
    tree.setAttribute('draggable-tree', '');
    tree.items = [
      { id: 'home', label: 'Home', expanded: true, children: [{ id: 'docs', label: 'Documents', children: [] }] },
      { id: 'trash', label: 'Trash', children: [] },
    ];
    document.body.append(tree);
    return tree;
  }

  it('marks rows draggable and fires nodemove on a drop', async () => {
    const tree = buildTree();
    await settle();
    expect([...tree.querySelectorAll('.nova-tree-row')].every(row => row.draggable)).toBe(true);
    const moves = vi.fn();
    tree.addEventListener('nodemove', moves);
    tree.__novaDragId = 'docs';
    const trashRow = [...tree.querySelectorAll('.nova-tree-row')].find(row => row.dataset.id === 'trash');
    dropOn(trashRow);
    await settle();
    expect(moves).toHaveBeenCalledTimes(1);
    expect(moves.mock.calls[0][0].detail).toMatchObject({ id: 'docs', to: 'trash' });
  });

  it('reparents by default into the target node', async () => {
    const tree = buildTree();
    await settle();
    tree.__novaDragId = 'docs';
    const trashRow = [...tree.querySelectorAll('.nova-tree-row')].find(row => row.dataset.id === 'trash');
    dropOn(trashRow);
    await settle();
    expect(tree.items[1].children.some(child => child.id === 'docs')).toBe(true);
    // The moved node expands its new parent by default.
    expect(tree.__collapsed.has('trash')).toBe(false);
  });

  it('refuses a drop into the dragged node\'s own subtree', async () => {
    const tree = buildTree();
    await settle();
    const moves = vi.fn();
    tree.addEventListener('nodemove', moves);
    // 'docs' lives inside 'home': dropping home onto docs is a cycle.
    tree.__novaDragId = 'home';
    const docsRow = [...tree.querySelectorAll('.nova-tree-row')].find(row => row.dataset.id === 'docs');
    dropOn(docsRow);
    await settle();
    expect(moves).not.toHaveBeenCalled();
    expect(tree.__isDescendant('home', 'docs')).toBe(true);
    // home is still a root node.
    expect(tree.items[0].id).toBe('home');
  });

  it('does not turn a leaf into a folder through default reparenting', async () => {
    const tree = buildTree();
    tree.items.push({ id: 'report', label: 'Report.txt' });
    await settle();
    tree.__novaDragId = 'docs';
    const reportRow = [...tree.querySelectorAll('.nova-tree-row')]
      .find(row => row.dataset.id === 'report');
    dropOn(reportRow);
    await settle();
    expect(tree.items[0].children.some(child => child.id === 'docs')).toBe(true);
    expect(tree.items.find(item => item.id === 'report').children).toBeUndefined();
  });

  it('lets the app veto the default reparent with preventDefault', async () => {
    const tree = buildTree();
    await settle();
    tree.addEventListener('nodemove', event => event.preventDefault());
    tree.__novaDragId = 'docs';
    const trashRow = [...tree.querySelectorAll('.nova-tree-row')].find(row => row.dataset.id === 'trash');
    dropOn(trashRow);
    await settle();
    expect(tree.items[1].children.some(child => child.id === 'docs')).toBe(false);
  });
});

describe('form participation', () => {
  it('submits kit controls through FormData', async () => {
    const form = document.createElement('form');
    const field = document.createElement('nova-text-field');
    field.setAttribute('name', 'title');
    field.setAttribute('required', '');
    field.value = 'Hello';
    const select = document.createElement('nova-select');
    select.setAttribute('name', 'role');
    select.innerHTML = '<option value="admin">Admin</option>';
    const box = document.createElement('nova-checkbox');
    box.setAttribute('name', 'agree');
    box.setAttribute('value', 'yes');
    box.checked = true;
    const slider = document.createElement('nova-slider');
    slider.setAttribute('name', 'zoom');
    slider.setAttribute('value', '60');
    const stepper = document.createElement('nova-stepper');
    stepper.setAttribute('name', 'quota');
    stepper.setAttribute('value', '5');
    form.append(field, select, box, slider, stepper);
    document.body.append(form);
    await settle();

    expect(field.__input.name).toBe('title');
    expect(field.__input.required).toBe(true);
    expect(select.__select.name).toBe('role');
    expect(box.__formHidden.type).toBe('checkbox');
    expect(box.__formHidden.checked).toBe(true);
    expect(box.__formHidden.value).toBe('yes');
    expect(slider.__input.name).toBe('zoom');
    expect(stepper.__input.name).toBe('quota');

    const data = new FormData(form);
    expect(data.get('title')).toBe('Hello');
    expect(data.get('role')).toBe('admin');
    expect(data.get('agree')).toBe('yes');
    expect(data.get('zoom')).toBe('60');
    expect(data.get('quota')).toBe('5');
  });

  it('answers checkValidity through the native control', async () => {
    const field = document.createElement('nova-text-field');
    field.setAttribute('name', 'title');
    field.setAttribute('required', '');
    document.body.append(field);
    await settle();
    expect(field.checkValidity()).toBe(false);
    field.value = 'Filled';
    expect(field.checkValidity()).toBe(true);
  });

  it('keeps the checkbox bridge in sync with interactive flips', async () => {
    const box = document.createElement('nova-checkbox');
    box.setAttribute('name', 'agree');
    box.setAttribute('value', 'yes');
    document.body.append(box);
    await settle();
    expect(box.__formHidden.checked).toBe(false);
    box.click();
    expect(box.__formHidden.checked).toBe(true);
    const form = document.createElement('form');
    form.append(box);
    expect(new FormData(form).get('agree')).toBe('yes');
    box.click();
    expect(new FormData(form).get('agree')).toBe(null);
  });
});

describe('createNovaCommandPalette', () => {
  it('builds, opens, runs and destroys', () => {
    let ran = null;
    const palette = NovaUI.createNovaCommandPalette({
      commands: [
        { label: 'Go home', keywords: ['navigate'], action: () => { ran = 'home'; } },
        { label: 'New file', hint: 'Create a document', action: () => { ran = 'file'; } },
      ],
    });
    expect(palette.element.classList.contains('nova-command-palette')).toBe(true);
    expect(palette.element.querySelectorAll('nova-list-item')).toHaveLength(2);
    expect(palette.element.hasAttribute('open')).toBe(false);

    palette.open();
    expect(palette.element.hasAttribute('open')).toBe(true);
    palette.element.querySelector('nova-list-item').click();
    expect(ran).toBe('home');
    expect(palette.element.hasAttribute('open')).toBe(false);

    palette.destroy();
    expect(palette.element.isConnected).toBe(false);
  });

  it('filters commands by query and keyboard-navigates', () => {
    const palette = NovaUI.createNovaCommandPalette({
      commands: [
        { label: 'Go home', action() {} },
        { label: 'New file', action() {} },
      ],
    });
    palette.open();
    palette.element.querySelector('nova-text-field').value = 'file';
    palette.element.querySelector('nova-text-field').dispatchEvent(new Event('input', { bubbles: true }));
    expect(palette.element.querySelectorAll('nova-list-item')).toHaveLength(1);
    expect(palette.element.querySelector('nova-list-item').textContent).toBe('New file');
    palette.destroy();
  });
});

describe('nova-menu submenus', () => {
  const press = (el, key) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

  it('walks into a submenu and back, and selects only leaf rows', () => {
    document.body.innerHTML = '<nova-menu label="File"><nova-menu-item>Export<nova-menu-item value="pdf" shortcut="Ctrl+P">PDF</nova-menu-item></nova-menu-item></nova-menu>';
    const menu = document.querySelector('nova-menu');
    const onSelect = vi.fn();
    menu.addEventListener('select', onSelect);
    menu.show();
    const parent = document.activeElement;
    expect(parent.textContent).toBe('Export');
    parent.click();
    expect(onSelect).not.toHaveBeenCalled();
    press(document.activeElement, 'ArrowLeft');
    expect(document.activeElement).toBe(parent);
    press(parent, 'ArrowRight');
    press(document.activeElement, 'Enter');
    expect(onSelect.mock.calls[0][0].detail).toEqual({ value: 'pdf', label: 'PDF' });
    expect(menu.open).toBe(false);
    expect(parent.getAttribute('aria-expanded')).toBe('false');
    menu.remove();
  });
});

describe('createNovaShortcut', () => {
  it('matches exact modifiers, leaves text fields alone and unbinds', () => {
    document.body.innerHTML = '<input>';
    const action = vi.fn();
    const binding = NovaUI.createNovaShortcut('Ctrl+S', action);
    const press = (el, extra) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, ...extra }));
    press(document.body);
    press(document.body, { shiftKey: true });
    press(document.querySelector('input'));
    expect(action).toHaveBeenCalledTimes(1);
    binding.destroy();
    press(document.body);
    expect(action).toHaveBeenCalledTimes(1);
  });
});

describe('batch three and follow-ups', () => {
  const press = (el, key, extra) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...extra }));
  const mount = markup => {
    document.body.innerHTML = markup;
    return document.body.firstElementChild;
  };

  it('toggles, ranges and selects all in a multi-select list', () => {
    const list = mount('<nova-list multi-select><nova-list-item value="a">a</nova-list-item><nova-list-item value="b">b</nova-list-item><nova-list-item value="c">c</nova-list-item></nova-list>');
    const [a, , c] = list.children;
    const click = (el, extra) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, ...extra }));
    click(a);
    click(c, { shiftKey: true });
    expect(list.selectedValues).toEqual(['a', 'b', 'c']);
    click(c, { ctrlKey: true });
    expect(list.selectedValues).toEqual(['a', 'b']);
    click(c);
    expect(list.selectedValues).toEqual(['c']);
    c.focus();
    press(c, 'a', { ctrlKey: true });
    expect(list.selectedValues).toEqual(['a', 'b', 'c']);
  });

  it('adds and removes tags from the keyboard', () => {
    const tags = mount('<nova-tag-input></nova-tag-input>');
    const input = tags.querySelector('input');
    for (const text of ['one', 'one', 'two']) {
      input.value = text;
      press(input, 'Enter');
    }
    expect(tags.values).toEqual(['one', 'two']);
    press(input, 'Backspace');
    expect(tags.values).toEqual(['one']);
  });

  it('lets beforenext block a wizard and finishes on the last step', () => {
    const wizard = mount('<nova-wizard><nova-wizard-step heading="A"></nova-wizard-step><nova-wizard-step heading="B"></nova-wizard-step></nova-wizard>');
    const next = wizard.querySelector('nova-button[variant="primary"]');
    wizard.addEventListener('beforenext', event => event.preventDefault(), { once: true });
    next.click();
    expect(wizard.index).toBe(0);
    next.click();
    expect(wizard.index).toBe(1);
    const onFinish = vi.fn();
    wizard.addEventListener('finish', onFinish);
    next.click();
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('rebuilds a menu when nested markup changes', async () => {
    const menu = mount('<nova-menu label="F"><nova-menu-item>Export<nova-menu-item>PDF</nova-menu-item></nova-menu-item></nova-menu>');
    menu.querySelector('nova-menu-item nova-menu-item').textContent = 'PNG';
    await Promise.resolve();
    expect(menu.querySelector('.nova-menu-submenu').textContent).toBe('PNG');
  });

  it('opens a context submenu and runs its action', () => {
    const host = mount('<div></div>');
    const action = vi.fn();
    const controls = NovaUI.createNovaContextMenu(host, [{ label: 'More', items: [{ label: 'Deep', action }] }]);
    host.append(controls.element);
    host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const [parent, deep] = controls.element.querySelectorAll('nova-list-item');
    press(parent, 'ArrowRight');
    expect(parent.getAttribute('aria-expanded')).toBe('true');
    deep.click();
    expect(action).toHaveBeenCalledTimes(1);
    controls.destroy();
  });

  it('keeps page shortcuts quiet while a modal is open', () => {
    mount('<nova-modal open></nova-modal>');
    const action = vi.fn();
    const binding = NovaUI.createNovaShortcut('Ctrl+S', action);
    press(document.body, 's', { ctrlKey: true });
    document.body.innerHTML = '';
    press(document.body, 's', { ctrlKey: true });
    expect(action).toHaveBeenCalledTimes(1);
    binding.destroy();
  });
});

describe('tag input forms, undo and long press', () => {
  it('submits, validates and resets with a form', async () => {
    document.body.innerHTML = '<form><nova-tag-input name="tags" required value=\'["a"]\'></nova-tag-input></form>';
    const form = document.querySelector('form');
    const tags = form.querySelector('nova-tag-input');
    const field = tags.querySelector('.nova-tag-field');
    expect(new FormData(form).get('tags')).toBe('["a"]');
    tags.values = [];
    expect(field.required).toBe(true);
    field.value = 'b';
    field.dispatchEvent(new FocusEvent('blur'));
    expect(new FormData(form).get('tags')).toBe('["b"]');
    expect(field.required).toBe(false);
    form.reset();
    await Promise.resolve();
    expect(tags.values).toEqual(['a']);
  });

  it('undoes, redoes, and keeps an entry whose undo failed', async () => {
    const stack = NovaUI.createNovaUndoStack();
    let count = 1;
    let fail = true;
    stack.push({
      label: 'Add',
      undo: () => { if (fail) throw new Error('disk'); count -= 1; },
      redo: () => { count += 1; },
    });
    await expect(stack.undo()).rejects.toThrow('disk');
    expect(stack.canUndo).toBe(true);
    fail = false;
    expect(await stack.undo()).toBe(true);
    expect(stack.redoLabel).toBe('Add');
    await stack.redo();
    expect(count).toBe(1);
  });

  it('fires a held touch but not a held mouse', () => {
    vi.useFakeTimers();
    try {
      const target = document.createElement('div');
      const action = vi.fn();
      const press = NovaUI.createNovaLongPress(target, action);
      for (const pointerType of ['mouse', 'touch']) {
        const event = new MouseEvent('pointerdown');
        Object.defineProperty(event, 'pointerType', { value: pointerType });
        target.dispatchEvent(event);
        vi.advanceTimersByTime(600);
      }
      expect(action).toHaveBeenCalledTimes(1);
      press.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('helper accessibility', () => {
  it('limits a split without max to its own size', () => {
    const split = document.createElement('nova-split');
    split.setAttribute('resizable', '');
    const first = document.createElement('nova-pane');
    split.append(first, document.createElement('nova-pane'));
    Object.defineProperty(split, 'clientWidth', { value: 500 });
    document.body.append(split);
    const handle = split.querySelector('.nova-split-handle');
    expect(handle.getAttribute('aria-valuemax')).toBe('500');
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(handle.getAttribute('aria-valuenow')).toBe('500');
    split.remove();
  });

  it('points the palette search field at the highlighted command', () => {
    const palette = NovaUI.createNovaCommandPalette({ commands: [{ label: 'Alpha' }, { label: 'Beta' }] });
    palette.open();
    const input = palette.element.querySelector('input');
    const active = () => document.getElementById(input.getAttribute('aria-activedescendant'))?.textContent;
    expect(input.getAttribute('role')).toBe('combobox');
    expect(active()).toBe('Alpha');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(active()).toBe('Beta');
    input.value = 'zzz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
    palette.destroy();
  });

  it('keeps menu items directly in a menu', () => {
    const menu = NovaUI.createNovaContextMenu(document.createElement('div'), [{ label: 'Copy' }]);
    expect(menu.element.getAttribute('aria-label')).toBe('Context menu');
    expect(menu.element.querySelector('nova-list').getAttribute('role')).toBe('none');
  });

  it('reorders from a control inside an item and keeps focus on it', () => {
    const list = document.createElement('ul');
    list.innerHTML = '<li><button>one</button></li><li><button>two</button></li>';
    document.body.append(list);
    const reorder = NovaUI.createNovaDragReorder(list);
    const button = list.querySelector('button');
    button.focus();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    expect(list.textContent).toBe('twoone');
    expect(document.activeElement).toBe(button);
    reorder.destroy();
    list.remove();
  });

  it('announces a refresh as live region content', () => {
    const scroller = document.createElement('div');
    document.body.append(scroller);
    const pull = NovaUI.createNovaPullToRefresh(scroller, () => new Promise(() => {}));
    scroller.dispatchEvent(new KeyboardEvent('keydown', { key: 'F5', bubbles: true }));
    expect(scroller.querySelector('[role="status"]').textContent).toBe('Refreshing');
    pull.destroy();
    scroller.remove();
  });
});
