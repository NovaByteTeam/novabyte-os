// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE_UTILS_ENTRIES } from '../../helpers/base-utils-libraries.js';

describe('in-page native select popups', () => {
  let select;

  beforeEach(async () => {
    document.body.innerHTML = '';
    vi.resetModules();
    delete window.__novaSelectPopupInstalled;
    // base-utils.js was split into NovaLib libraries; the select popup now
    // lives in js/libraries/os.select-popup. Re-import after resetModules so
    // each test gets a fresh install exactly like the old require() did.
    for (const rel of BASE_UTILS_ENTRIES) {
      await import(`../../../${rel}`);
    }

    select = document.createElement('select');
    select.innerHTML = [
      '<option value="first">First option</option>',
      '<option value="second">Second option</option>',
      '<option value="disabled" disabled>Unavailable option</option>',
    ].join('');
    document.body.appendChild(select);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('opens a positioned listbox and commits pointer selection with native events', () => {
    const rect = { left: 40, right: 160, top: 100, bottom: 130, width: 120, height: 30 };
    vi.spyOn(select, 'getBoundingClientRect').mockReturnValue(rect);
    const changed = vi.fn();
    select.addEventListener('change', changed);

    const openEvent = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
    select.dispatchEvent(openEvent);

    const popup = document.querySelector('.nova-select-popup');
    expect(openEvent.defaultPrevented).toBe(true);
    expect(popup.getAttribute('role')).toBe('listbox');
    expect(popup.style.left).toBe('40px');
    expect(popup.style.top).toBe('134px');
    expect(popup.style.width).toBe('120px');
    expect(select.getAttribute('aria-expanded')).toBe('true');

    const secondOption = popup.querySelector('[data-option-index="1"]');
    secondOption.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));

    expect(select.value).toBe('second');
    expect(changed).toHaveBeenCalledOnce();
    expect(document.querySelector('.nova-select-popup')).toBeNull();
    expect(select.getAttribute('aria-expanded')).toBe('false');
  });

  it('widens the listbox to fit its options instead of matching the trigger width', () => {
    const rect = { left: 40, right: 120, top: 100, bottom: 130, width: 80, height: 30 };
    select.options[1].textContent = 'A much longer option label';
    vi.spyOn(select, 'getBoundingClientRect').mockReturnValue(rect);
    const measureElement = HTMLElement.prototype.getBoundingClientRect;
    const popupMeasurement = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function () {
        if (this.classList?.contains('nova-select-popup')) return { width: 180 };
        return measureElement.call(this);
      });

    try {
      select.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
      const popup = document.querySelector('.nova-select-popup');
      expect(popup.style.width).toBe('180px');
      expect(popup.style.left).toBe('40px');
    } finally {
      popupMeasurement.mockRestore();
    }
  });

  it('supports keyboard navigation, skips disabled options, and commits on Enter', () => {
    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.querySelector('.nova-select-popup')).not.toBeNull();

    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(select.getAttribute('aria-activedescendant')).toContain('option-1');

    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(select.getAttribute('aria-activedescendant')).toContain('option-1');

    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(select.value).toBe('second');
    expect(document.querySelector('.nova-select-popup')).toBeNull();
  });

  it('closes on Escape without changing the selected value', () => {
    select.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    expect(select.value).toBe('first');
    expect(document.querySelector('.nova-select-popup')).toBeNull();
    expect(select.getAttribute('aria-expanded')).toBe('false');
  });

  it('stays open when the listbox scrolls and closes when the page scrolls', () => {
    select.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
    const popup = document.querySelector('.nova-select-popup');
    expect(popup).not.toBeNull();

    popup.dispatchEvent(new Event('scroll', { bubbles: true }));

    expect(document.querySelector('.nova-select-popup')).not.toBeNull();
    document.dispatchEvent(new Event('scroll'));
    expect(document.querySelector('.nova-select-popup')).toBeNull();
    expect(select.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when the trigger is clicked again without reopening on click', () => {
    select.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
    expect(document.querySelector('.nova-select-popup')).not.toBeNull();
    select.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));

    select.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
    select.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));

    expect(document.querySelector('.nova-select-popup')).toBeNull();
  });

  it('leaves selects under data-nova-native-select to the browser', () => {
    select.setAttribute('data-nova-native-select', '');
    const pointer = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
    select.dispatchEvent(pointer);
    const keyboard = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    select.dispatchEvent(keyboard);

    expect(pointer.defaultPrevented).toBe(false);
    expect(keyboard.defaultPrevented).toBe(false);
    expect(document.querySelector('.nova-select-popup')).toBeNull();
  });
});
