// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NovaUI } from '../../js/libraries/os.nova-ui/nova-ui.js';

// ── tools/novaui-gallery/gallery.js — the fixture the captures tune on ──
//
// The gallery is a plain script (the screenshot tool injects it with
// addScriptTag, not as a module), so the tests evaluate the source in the
// jsdom window against stub OS/WM globals and the real kit elements.

const GALLERY_SOURCE = readFileSync(path.join(process.cwd(), 'tools/novaui-gallery/gallery.js'), 'utf8');
const LIVE_PAGE_SOURCE = readFileSync(path.join(process.cwd(), 'tools/novaui-gallery/live.html'), 'utf8');
const GALLERY_ID = 'dev.novaui.gallery';

function bootGallery(settingsData = {}) {
  const settings = {
    get: vi.fn(key => settingsData[key]),
    set: vi.fn((key, value) => { settingsData[key] = value; }),
  };
  const shell = {
    apps: {},
    windows: new Map(),
    settings,
    events: { emit: vi.fn(), on: vi.fn(), off: vi.fn() },
  };
  globalThis.OS = shell;
  globalThis.WM = { createWindow: vi.fn(() => ({ id: 'window-1' })) };
  // The gallery resolves its globals through `window`, which in the jsdom
  // environment may be the window object rather than globalThis itself.
  if (globalThis.window && globalThis.window !== globalThis) {
    globalThis.window.OS = shell;
    globalThis.window.WM = globalThis.WM;
  }
  new Function(GALLERY_SOURCE)();
  return { settings };
}

function openGallery(settingsData) {
  const context = bootGallery(settingsData);
  const state = window.NovaUIGallery.open();
  return { ...context, state };
}

function mountedGallery(settingsData) {
  const { settings } = openGallery(settingsData);
  const app = globalThis.OS.apps[GALLERY_ID];
  const content = document.createElement('div');
  document.body.append(content);
  // The kit attaches its listeners in connectedCallback, so the content has
  // to be in the document before init for clicks and changes to do anything.
  const windowState = { cleanups: [] };
  app.init(content, windowState);
  return { settings, content, windowState };
}

const control = (root, ariaLabel) => root.querySelector(`[aria-label="${ariaLabel}"]`);

function uninstallStubs() {
  delete globalThis.OS;
  delete globalThis.WM;
  delete window.NovaVariableList;
  delete window.NovaLucide;
  if (globalThis.window && globalThis.window !== globalThis) {
    delete globalThis.window.OS;
    delete globalThis.window.WM;
  }
}

beforeEach(() => {
  document.body.innerHTML = '';
  document.head.querySelectorAll('style[data-novaui-gallery]').forEach(node => node.remove());
  delete document.documentElement.dataset.novaStyle;
  uninstallStubs();
});

afterEach(() => {
  uninstallStubs();
});

describe('registration', () => {
  it('keeps live preview windows from offsetting viewport-fixed popups', () => {
    const windowRule = LIVE_PAGE_SOURCE.match(/\.live-window\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(windowRule).toMatch(/position:\s*absolute/);
    expect(windowRule).toMatch(/inset:\s*0/);
    expect(windowRule).not.toMatch(/transform:/);
  });

  it('registers itself in OS.apps and opens through WM.createWindow', () => {
    const { state } = openGallery();
    const app = globalThis.OS.apps[GALLERY_ID];
    expect(app.id).toBe(GALLERY_ID);
    expect(app.name).toBe('NovaUI Gallery');
    expect(app.defaultSize).toEqual([880, 620]);
    expect(app.minSize).toEqual([540, 400]);
    expect(typeof app.init).toBe('function');
    expect(globalThis.WM.createWindow).toHaveBeenCalledWith(GALLERY_ID);
    expect(state).toEqual({ id: 'window-1' });
  });

  it('keeps its registration when opened twice', () => {
    openGallery();
    const first = globalThis.OS.apps[GALLERY_ID];
    window.NovaUIGallery.open();
    expect(globalThis.OS.apps[GALLERY_ID]).toBe(first);
  });

  it('refuses to run outside the shell', () => {
    delete globalThis.OS;
    new Function(GALLERY_SOURCE)();
    expect(() => window.NovaUIGallery.open()).toThrow('OS.apps is unavailable');
  });
});

describe('the built surface', () => {
  it('uses only public kit elements and classes', () => {
    const { content, windowState } = mountedGallery();
    expect(content.className).toContain('nova-app');
    expect(content.className).toContain('nova-gallery');
    for (const name of ['nova-button', 'nova-toggle', 'nova-checkbox', 'nova-badge', 'nova-text-field',
      'nova-select', 'nova-stepper', 'nova-slider', 'nova-field', 'nova-spinner', 'nova-empty-state',
      'nova-banner', 'nova-avatar', 'nova-breadcrumb', 'nova-crumb', 'nova-sheet', 'nova-tabs',
      'nova-tab', 'nova-disclosure', 'nova-nav', 'nova-nav-item', 'nova-modal', 'nova-popover',
      'nova-card', 'nova-list',
      'nova-list-item', 'nova-sidebar', 'nova-segmented', 'nova-segment', 'nova-progress', 'nova-split',
      'nova-pane', 'nova-toolbar', 'nova-spacer', 'nova-group', 'nova-row', 'nova-stack', 'nova-grid',
      'nova-carousel', 'nova-hotkey-recorder', 'nova-emoji-picker', 'nova-index-scrubber', 'nova-fab']) {
      expect(content.querySelectorAll(name).length, name).toBeGreaterThan(0);
    }
    for (const className of ['nova-hover', 'nova-focus', 'nova-pressed']) {
      expect(content.querySelectorAll(`.${className}`).length, className).toBeGreaterThan(0);
    }
    expect(document.head.querySelectorAll('style[data-novaui-gallery]').length).toBe(1);
    expect(document.head.querySelector('style[data-novaui-gallery]').textContent)
      .toMatch(/\.nova-gallery \.ng-fill\s*\{[^}]*padding:\s*var\(--nova-space-5\) var\(--nova-space-7\)/);
    // Stylesheet, settings listener and scroll tracking cleanup.
    expect(windowState.cleanups.length).toBe(3);
  });

  it('injects the stylesheet once across two windows', () => {
    mountedGallery();
    const app = globalThis.OS.apps[GALLERY_ID];
    app.init(document.createElement('div'), { cleanups: [] });
    expect(document.head.querySelectorAll('style[data-novaui-gallery]').length).toBe(1);
  });

  it('shows invalid as a supported button state', () => {
    const { content } = mountedGallery();
    expect(content.querySelector('nova-button[invalid]')).not.toBeNull();
    expect(content.querySelector('nova-button[invalid]').getAttribute('aria-invalid')).toBe('true');
    expect(content.textContent).toContain('invalid styling comes with the text-field component');
  });

  it('updates the email field error as the address is corrected', () => {
    const { content } = mountedGallery();
    const email = content.querySelector('[aria-label="Field email error"]');
    const field = email.closest('nova-field');
    const input = email.querySelector('input');

    expect(field.getAttribute('error')).toBe('Add an @ sign to the address.');
    email.value = 'not-an-address@';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(field.getAttribute('error')).toBe('Enter a complete email address, like name@example.com.');

    email.value = 'person@example.test';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(field.hasAttribute('error')).toBe(false);
    expect(email.hasAttribute('invalid')).toBe(false);
  });

  it('shows forced interaction states for the audited controls', async () => {
    const { content } = mountedGallery();
    await Promise.resolve();
    for (const selector of [
      '#ng-toggles nova-toggle.nova-hover',
      '#ng-toggles nova-toggle.nova-pressed',
      '#ng-selects nova-select.nova-hover',
      '#ng-steppers button.nova-hover',
      '#ng-steppers button.nova-pressed',
      '#ng-sliders nova-slider.nova-hover',
      '#ng-sliders nova-slider.nova-pressed',
      '#ng-filedrop nova-file-drop.nova-focus',
      '#ng-breadcrumbs nova-crumb.nova-focus',
      '#ng-banners button[data-nova-dismiss].nova-focus',
      '#ng-combobox .nova-combobox-pill-remove.nova-focus',
      '#ng-feedback .nova-toast-close.nova-focus',
      '#ng-data .nova-table-columnheader button.nova-focus',
      '#ng-tabs nova-tab.nova-pressed',
    ]) {
      expect(content.querySelector(selector), selector).not.toBeNull();
    }
    const remove = content.querySelector('#ng-combobox .nova-combobox-pill-remove.nova-focus');
    expect(remove).not.toBe(document.activeElement);
    expect(remove.closest('.ng-cell').querySelector(':scope > .nova-caption').textContent)
      .toContain('forced focus style only');
    const header = content.querySelector('#ng-data .nova-table-columnheader button.nova-focus');
    expect(header).not.toBe(document.activeElement);
    expect(header.closest('.ng-cell').querySelector(':scope > .nova-caption').textContent)
      .toContain('forced focus style');
  });

  it('keeps menus and toast notifications closed until the user asks for them', () => {
    const { content } = mountedGallery();
    expect(content.querySelectorAll('nova-menu[open]')).toHaveLength(0);
    expect(document.querySelectorAll('nova-toast[open]')).toHaveLength(0);
    const menu = content.querySelector('#ng-menus nova-menu[aria-label="More actions"]');
    menu.querySelector('.nova-menu-trigger').click();
    expect(menu.open).toBe(true);
    expect(menu.querySelector('.nova-menu-item')).not.toBeNull();
    content.querySelector('#ng-menus').dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(menu.open).toBe(false);
  });

  it('shows token specimens and companion sections', () => {
    const { content } = mountedGallery();
    expect(content.querySelectorAll('#ng-tokens .ng-token-sample').length).toBeGreaterThan(10);
    expect(content.querySelectorAll('#ng-tokens .ng-space-sample')).toHaveLength(8);
    expect(content.querySelectorAll('#ng-tokens .ng-token-shape').length).toBeGreaterThan(5);
    expect(content.querySelector('#ng-variable-list').textContent).toContain('os.nova-vlist not loaded');
    expect(content.querySelector('#ng-icons').textContent).toContain('os.lucide not loaded');
    const sheet = content.querySelector('#ng-sheets nova-sheet');
    expect(sheet.hasAttribute('open')).toBe(false);
  });

  it('includes boundary-value examples for empty, long, invalid and extreme content', () => {
    const { content } = mountedGallery();
    const edgeCases = content.querySelector('#ng-edge-cases');
    expect(edgeCases).not.toBeNull();
    expect(edgeCases.querySelector('nova-text-field[pattern][required][invalid]')).not.toBeNull();
    expect(edgeCases.querySelector('nova-text-field[maxlength]')?.value).toBe('Value longer than maxlength');
    expect(edgeCases.querySelector('nova-select[required] option[value=""]')).not.toBeNull();
    expect(edgeCases.querySelector('nova-slider[min="50"][max="50"]')).not.toBeNull();
    expect(edgeCases.querySelector('nova-data-table[aria-label="Empty table"]').items).toEqual([]);
    expect(edgeCases.querySelector('nova-tree').selectedIds).toEqual(['leaf', 'missing-id']);
    expect(edgeCases.querySelector('nova-file-drop[disabled]')).not.toBeNull();
    const styles = document.head.querySelector('style[data-novaui-gallery]').textContent;
    expect(styles).toMatch(/ng-edge-row nova-card\s*\{[^}]*max-width:\s*100%/);
    expect(styles).toMatch(/ng-edge-row nova-tree \.nova-tree-label\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it('opens the complete app demo from the gallery toolbar', () => {
    const { content } = mountedGallery();
    content.querySelector('nova-button').click();
    const entry = globalThis.OS.apps[window.NovaUIGallery.demoAppId];
    expect(entry.name).toBe('NovaUI Project Desk');
    expect(globalThis.WM.createWindow).toHaveBeenCalledWith(window.NovaUIGallery.demoAppId);
    expect(content.querySelector('[data-demo-status]').textContent).toBe('Demo app launched.');
    const appContent = document.createElement('div');
    document.body.append(appContent);
    const windowState = { cleanups: [] };
    entry.init(appContent, windowState);
    const app = appContent.querySelector('.nova-app');
    expect(app.tagName).toBe('NOVA-VSTACK');
    expect(app.querySelector('nova-hstack[collapse] > nova-sidebar')).not.toBeNull();
    expect(app.querySelector('nova-scroll[expand] nova-page[centered]')).not.toBeNull();
    expect([...app.style].every(property => property.startsWith('--nova-'))).toBe(true);
    const styles = document.head.querySelector('style[data-novaui-gallery]').textContent;
    expect(styles).not.toContain('.ng-demo-app');
    windowState.cleanups.forEach(cleanup => cleanup());
  });

  it('launches a mail app composed from NovaUI elements without app CSS', () => {
    const { content } = mountedGallery();
    content.querySelector('[data-mail-launch]').click();
    const entry = globalThis.OS.apps[window.NovaUIGallery.mailAppId];
    expect(entry.name).toBe('NovaUI Mail');
    expect(globalThis.WM.createWindow).toHaveBeenCalledWith(window.NovaUIGallery.mailAppId);
    expect(content.querySelector('[data-demo-status]').textContent).toBe('Mail app launched.');

    const appContent = document.createElement('div');
    document.body.append(appContent);
    const windowState = { cleanups: [] };
    entry.init(appContent, windowState);
    const app = appContent.querySelector('.nova-app');
    expect(app.tagName).toBe('NOVA-VSTACK');
    expect([...app.children].every(child => child.tagName.startsWith('NOVA-'))).toBe(true);
    expect(app.querySelector('main, header, form, style')).toBeNull();
    expect(app.querySelector('nova-hstack[collapse] > nova-sidebar')).not.toBeNull();
    expect(app.querySelector('nova-scroll[expand] nova-page[centered]')).not.toBeNull();
    expect(app.querySelector('nova-list[aria-label="Messages"]')).not.toBeNull();
    expect(app.querySelector('[data-message-pane]').getAttribute('width')).toBe('16rem');
    expect(app.querySelector('nova-modal[heading="New message"]')).not.toBeNull();
    expect(app.querySelector('nova-modal').open).toBe(false);
    expect(entry.init.toString()).not.toMatch(/el\(['"](?:div|main|header|form|input|button|span|p)\b/);
    const styles = document.head.querySelector('style[data-novaui-gallery]').textContent;
    expect(styles).not.toContain('.ng-mail');
    windowState.cleanups.forEach(cleanup => cleanup());
  });

  it('launches a pure NovaUI settings app and persists supported settings', () => {
    const { content, settings } = mountedGallery({
      theme: 'nord', novaStyle: 'flat', accentColor: '#3fbf9f', reduceMotion: true, highContrast: false,
    });
    content.querySelector('[data-settings-launch]').click();
    const entry = globalThis.OS.apps[window.NovaUIGallery.settingsAppId];
    expect(entry.name).toBe('NovaUI Settings');
    expect(globalThis.WM.createWindow).toHaveBeenCalledWith(window.NovaUIGallery.settingsAppId);
    expect(content.querySelector('[data-demo-status]').textContent).toBe('Settings app launched.');

    const appContent = document.createElement('div');
    document.body.append(appContent);
    const windowState = { cleanups: [] };
    entry.init(appContent, windowState);
    const app = appContent.querySelector('.nova-app');
    expect(app.tagName).toBe('NOVA-VSTACK');
    expect([...app.children].every(child => child.tagName.startsWith('NOVA-'))).toBe(true);
    expect(app.querySelector('main, header, form, style')).toBeNull();
    expect(entry.init.toString()).not.toMatch(/el\(['"](?:div|main|header|form|input|button|span|p)\b/);
    expect(app.querySelector('[data-settings-section="appearance"]').hidden).toBe(false);
    expect(app.querySelector('[aria-label="Theme"]').value).toBe('nord');
    // The preferences are kit rows: the row carries the label and names the switch.
    const motionRow = app.querySelector('nova-row[label="Reduce motion"]');
    expect(motionRow.querySelector('nova-toggle').getAttribute('aria-labelledby')).not.toBeNull();
    expect(motionRow.getAttribute('description')).toBe('Limit interface animation.');
    expect(app.querySelector('[data-settings-section="accessibility"]').hidden).toBe(true);
    // The accent is a swatch picker over the OS presets: an accent stored
    // from outside the row shows the default preset, and choosing a swatch
    // saves its colour.
    const accentPicker = app.querySelector('nova-swatch-picker[aria-label="Accent color"]');
    expect(accentPicker.querySelectorAll('nova-swatch')).toHaveLength(8);
    expect(accentPicker.value).toBe('#58a6ff');
    accentPicker.value = '#3fb950';
    app.querySelector('[data-settings-save]').click();
    expect(settings.set).toHaveBeenCalledWith('theme', 'nord');
    expect(settings.set).toHaveBeenCalledWith('novaStyle', 'flat');
    expect(settings.set).toHaveBeenCalledWith('accentColor', '#3fb950');
    expect(settings.set).toHaveBeenCalledWith('reduceMotion', true);
    expect(settings.set).toHaveBeenCalledWith('doNotDisturb', false);
    expect(app.querySelector('[data-settings-status]').textContent).toBe('Settings saved.');
    // An accent from outside the row (the picker then reports null) is not
    // written over: the save keeps what the settings service already holds.
    settings.set.mockClear();
    accentPicker.value = '#123456';
    app.querySelector('[data-settings-save]').click();
    expect(settings.set).toHaveBeenCalledWith('accentColor', '#3fb950');
    app.querySelector('[value="accessibility"]').click();
    expect(app.querySelector('[data-settings-section="accessibility"]').hidden).toBe(false);
    expect(app.querySelector('[data-settings-section="appearance"]').hidden).toBe(true);
    app.querySelector('[data-settings-reset]').click();
    expect(app.querySelector('[data-settings-status]').textContent).toContain('Defaults loaded');
    windowState.cleanups.forEach(cleanup => cleanup());
  });

  it('launches a NovaUI calendar with selectable views and event create/edit flows', () => {
    const { content } = mountedGallery();
    content.querySelector('[data-calendar-launch]').click();
    const entry = globalThis.OS.apps[window.NovaUIGallery.calendarAppId];
    expect(entry.name).toBe('NovaUI Calendar');
    expect(globalThis.WM.createWindow).toHaveBeenCalledWith(window.NovaUIGallery.calendarAppId);
    expect(content.querySelector('[data-demo-status]').textContent).toBe('Calendar app launched.');

    const appContent = document.createElement('div');
    document.body.append(appContent);
    const windowState = { cleanups: [] };
    entry.init(appContent, windowState);
    const app = appContent.querySelector('.nova-app');
    expect(app.tagName).toBe('NOVA-VSTACK');
    expect([...app.children].every(child => child.tagName.startsWith('NOVA-'))).toBe(true);
    expect(app.querySelector('main, header, form, style')).toBeNull();
    expect(entry.init.toString()).not.toMatch(/el\(['"](?:div|main|header|form|input|button|span|p)\b/);
    expect(app.querySelector('[data-calendar-grid] nova-button[data-calendar-day]')).not.toBeNull();
    expect(app.querySelector('[data-calendar-grid]').getAttribute('columns')).toBe('7');
    expect(app.querySelector('[data-calendar-event-pane]').getAttribute('width')).toBe('16rem');
    expect(app.querySelectorAll('[data-calendar-day] > nova-vstack > nova-vstack[height="1.5rem"][min-height="1.5rem"]'))
      .toHaveLength(42);
    expect(app.querySelectorAll('[data-calendar-grid] > nova-vstack[height="3rem"][min-height="3rem"]'))
      .toHaveLength(42);
    expect(app.querySelector('[data-calendar-day][aria-current="date"] nova-badge').getAttribute('variant'))
      .toBe('neutral');
    expect(app.querySelector('[data-calendar-event-id="event-1"]').textContent).toContain('Design review');

    const editor = app.querySelector('[data-calendar-editor]');
    app.querySelector('[data-calendar-new]').click();
    expect(editor.open).toBe(true);
    app.querySelector('[data-calendar-save]').click();
    expect(app.querySelector('nova-modal .nova-caption')?.textContent)
      .toContain('Add a title, date, and time');
    app.querySelector('[aria-label="Event title"]').value = 'Kit review';
    app.querySelector('[aria-label="Event time"]').value = '15:00';
    app.querySelector('[data-calendar-save]').click();
    expect(editor.open).toBe(false);
    const createdEvent = app.querySelector('[data-calendar-event-id="event-4"]');
    expect(createdEvent.textContent).toContain('Kit review');
    createdEvent.click();
    app.querySelector('[data-calendar-edit="event-4"]').click();
    expect(editor.open).toBe(true);
    app.querySelector('[aria-label="Event title"]').value = 'Kit review updated';
    app.querySelector('[data-calendar-save]').click();
    expect(app.querySelector('[data-calendar-event-id="event-4"]').textContent)
      .toContain('Kit review updated');

    const view = app.querySelector('[aria-label="Calendar view"]');
    view.value = 'agenda';
    view.dispatchEvent(new Event('change', { bubbles: true }));
    expect(app.querySelector('[data-calendar-grid]').hidden).toBe(true);
    expect(app.querySelector('[data-calendar-period]').textContent).toContain('Agenda from');
    expect(app.querySelectorAll('[data-calendar-event-id]')).toHaveLength(4);
    windowState.cleanups.forEach(cleanup => cleanup());
  });

  it('filters mail, selects messages, and archives from the reading pane', () => {
    mountedGallery();
    const content = document.createElement('div');
    document.body.append(content);
    const windowState = { cleanups: [] };
    window.NovaUIGallery.mailEntry().init(content, windowState);
    const list = content.querySelector('nova-list[aria-label="Messages"]');
    const readingPane = content.querySelector('[data-reading-pane]');
    const search = content.querySelector('[aria-label="Search mail"]');

    const jordanItem = list.querySelector('[data-message-id="jordan-invoice"]');
    jordanItem.click();
    expect(list.querySelector('[data-message-id="jordan-invoice"]')).toBe(jordanItem);
    expect(jordanItem.querySelector('[data-unread-badge]')).toBeNull();
    expect(readingPane.textContent).toContain('Invoice question');

    list.querySelector('[data-message-id="sam-release-notes"]').click();
    expect(readingPane.textContent).toContain('Release notes');

    search.value = 'invoice';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(list.querySelectorAll('nova-list-item')).toHaveLength(1);
    expect(list.querySelector('[data-message-id="jordan-invoice"]')).not.toBeNull();

    readingPane.querySelector('[data-mail-action="archive"]').click();
    expect(list.querySelectorAll('nova-list-item')).toHaveLength(0);
    expect(content.querySelector('[data-mail-status]').textContent).toBe('Message archived.');

    content.querySelector('[data-folder="archive"]').click();
    expect(list.querySelectorAll('nova-list-item')).toHaveLength(1);
    expect(list.querySelector('[data-message-id="jordan-invoice"]')).not.toBeNull();

    const unarchive = readingPane.querySelector('[data-mail-action="unarchive"]');
    expect(unarchive.textContent).toBe('Unarchive');
    unarchive.click();
    expect(list.querySelectorAll('nova-list-item')).toHaveLength(0);
    expect(content.querySelector('[data-mail-status]').textContent).toBe('Message unarchived.');
    content.querySelector('[data-folder="inbox"]').click();
    expect(list.querySelector('[data-message-id="jordan-invoice"]')).not.toBeNull();
    windowState.cleanups.forEach(cleanup => cleanup());
  });

  it('sends a composed message into the Sent folder', () => {
    mountedGallery();
    const content = document.createElement('div');
    document.body.append(content);
    const windowState = { cleanups: [] };
    window.NovaUIGallery.mailEntry().init(content, windowState);
    const compose = content.querySelector('[data-compose-open]');
    const composer = content.querySelector('nova-modal');
    expect(composer.querySelector('nova-vstack[width]').getAttribute('width'))
      .toBe('min(80vw, 32rem)');

    compose.click();
    expect(composer.open).toBe(true);
    content.querySelector('[data-compose-send]').click();
    expect(content.querySelector('nova-modal .nova-caption')?.textContent)
      .toContain('Add a recipient');

    content.querySelector('[aria-label="Recipient"]').value = 'reader@example.test';
    content.querySelector('[aria-label="Subject"]').value = 'A test message';
    content.querySelector('[aria-label="Message"]').value = 'Hello from NovaUI Mail.';
    content.querySelector('[data-compose-send]').click();
    expect(composer.open).toBe(false);
    expect(content.querySelector('[data-folder="sent"]').hasAttribute('selected')).toBe(true);
    expect(content.querySelector('[data-message-id^="sent-"]')).not.toBeNull();
    expect(content.querySelector('[data-reading-pane]').textContent).toContain('A test message');
    windowState.cleanups.forEach(cleanup => cleanup());
  });

  it('does not report a launch when the window manager creates no window', () => {
    const { content } = mountedGallery();
    globalThis.WM.createWindow.mockReturnValueOnce(null);
    content.querySelector('nova-button').click();
    expect(content.querySelector('[data-demo-status]').textContent)
      .toContain('Window manager did not create a demo window');
  });

  it('runs the complete app form flow and exposes validation feedback', () => {
    mountedGallery();
    const content = document.createElement('div');
    document.body.append(content);
    const windowState = { cleanups: [] };
    window.NovaUIGallery.demoEntry().init(content, windowState);
    const title = content.querySelector('[aria-label="New task title"]');
    const add = content.querySelector('form nova-button');
    const count = content.querySelector('[data-task-count]');
    const status = content.querySelector('[data-app-status]');
    const table = content.querySelector('nova-data-table');
    const emptyState = content.querySelector('nova-empty-state');
    expect(emptyState.hidden).toBe(true);

    add.click();
    expect(count.textContent).toBe('3');
    expect(status.textContent).toContain('Enter a task title');
    expect(title.hasAttribute('invalid')).toBe(true);

    title.value = '   ';
    add.click();
    expect(count.textContent).toBe('3');
    expect(status.textContent).toContain('Enter a task title');

    title.value = 'Test empty-state handling';
    add.click();
    expect(count.textContent).toBe('4');
    expect(table.items[0]).toEqual({
      title: 'Test empty-state handling',
      owner: 'Ada',
      status: 'Todo',
    });
    expect(status.textContent).toContain('Added "Test empty-state handling"');

    content.querySelector('[data-filter="completed"]').click();
    expect(table.items).toHaveLength(1);
    expect(table.items[0].status).toBe('Done');
    content.querySelector('[data-filter="archived"]').click();
    expect(table.hidden).toBe(true);
    expect(emptyState.hidden).toBe(false);
    emptyState.querySelector('nova-button').click();
    expect(table.items).toHaveLength(4);
    expect(content.querySelector('[data-filter="all"]').hasAttribute('selected')).toBe(true);
    expect(KIT_CSS).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important/);

    windowState.cleanups.forEach(cleanup => cleanup());
    expect(windowState.cleanups).toHaveLength(1);
  });

  it('opens the sheet on request and closes it from its close event', () => {
    const { content } = mountedGallery();
    const section = content.querySelector('#ng-sheets');
    const sheet = section.querySelector('nova-sheet');
    section.querySelector('.ng-sheet-demo nova-button').click();
    expect(sheet.hasAttribute('open')).toBe(true);
    sheet.dispatchEvent(new Event('close'));
    expect(sheet.hasAttribute('open')).toBe(false);
  });

  it('shows a labeled permission row in the disclosure example', () => {
    const { content } = mountedGallery();
    const section = content.querySelector('#ng-disclosures');
    const open = section.querySelector('nova-disclosure[open]');
    const row = open.querySelector('.ng-permission-row');
    expect(row.querySelector('span').textContent).toBe('Camera');
    expect(row.querySelector('nova-toggle').getAttribute('aria-label')).toBe('Allow camera access');
    expect(section.querySelector('.ng-cell > .nova-caption').textContent).toBe('open by default');
    expect(section.querySelectorAll('.ng-cell > .nova-caption')[1].textContent).toBe('collapsed by default');
  });

  it('closes the sample modal from either action button', () => {
    const { content } = mountedGallery();
    const section = content.querySelector('#ng-modals');
    const trigger = section.querySelector('.ng-cell > nova-button');
    const modal = section.querySelector('nova-modal');
    const [cancel, confirm] = modal.querySelectorAll('nova-button');

    trigger.click();
    expect(modal.hasAttribute('open')).toBe(true);
    cancel.click();
    expect(modal.hasAttribute('open')).toBe(false);

    trigger.click();
    confirm.click();
    expect(modal.hasAttribute('open')).toBe(false);
  });

  it('centers the popover demo anchor in the content pane', () => {
    const { content } = mountedGallery();
    const stage = content.querySelector('#ng-popovers .ng-popover-stage');
    expect(stage.querySelector('#ng-popover-anchor')).not.toBeNull();
    expect(document.head.querySelector('style[data-novaui-gallery]').textContent)
      .toMatch(/\.ng-popover-stage\s*\{[^}]*width:\s*100%[^}]*justify-content:\s*center/);
  });

  it('keeps the layout toolbar caption with the toolbar example', () => {
    const { content } = mountedGallery();
    const demo = content.querySelector('#ng-layout .ng-layout-toolbar');
    expect(demo.querySelector('nova-toolbar')).not.toBeNull();
    expect(demo.querySelector('.nova-caption').textContent).toBe('nova-toolbar + nova-spacer');
    const detachedCaptions = [...content.querySelectorAll('#ng-layout .ng-cell > .nova-caption')]
      .filter(caption => !caption.previousElementSibling);
    expect(detachedCaptions).toHaveLength(0);
  });
});

describe('appearance controls', () => {
  it('writes theme, accent and style through the settings service', () => {
    const { settings, content } = mountedGallery();
    const theme = control(content, 'Theme');
    theme.value = 'nord';
    theme.dispatchEvent(new Event('change', { bubbles: true }));
    expect(settings.set).toHaveBeenCalledWith('theme', 'nord');

    const accent = control(content, 'Accent colour');
    accent.value = '#00ff00';
    accent.dispatchEvent(new Event('change', { bubbles: true }));
    expect(settings.set).toHaveBeenCalledWith('accentColor', '#00ff00');

    const style = control(content, 'data-nova-style');
    style.value = 'flat';
    style.dispatchEvent(new Event('change', { bubbles: true }));
    expect(settings.set).toHaveBeenCalledWith('novaStyle', 'flat');
    expect(document.documentElement.dataset.novaStyle).toBe('flat');
    style.value = 'default';
    style.dispatchEvent(new Event('change', { bubbles: true }));
    expect(settings.set).toHaveBeenCalledWith('novaStyle', 'default');
    expect(document.documentElement.dataset.novaStyle).toBeUndefined();
  });

  it('mirrors a flat setting onto the root when the gallery is built', () => {
    mountedGallery({ novaStyle: 'flat' });
    expect(document.documentElement.dataset.novaStyle).toBe('flat');
    expect(control(document.body, 'data-nova-style').value).toBe('flat');
  });

  it('follows theme and style changes made outside the gallery', () => {
    const { settings, content } = mountedGallery();
    const handler = globalThis.OS.events.on.mock.calls
      .find(([event]) => event === 'settings:changed')?.[1];
    expect(handler).toBeInstanceOf(Function);

    // Someone else wrote the setting; the changed event carries only the key.
    settings.set('theme', 'nord');
    handler({ key: 'theme' });
    expect(control(content, 'Theme').value).toBe('nord');

    handler({ key: 'novaStyle' });
    expect(control(content, 'data-nova-style').value).toBe('default');
    expect(document.documentElement.dataset.novaStyle).toBeUndefined();

    settings.set('novaStyle', 'flat');
    handler({ key: 'novaStyle' });
    expect(control(content, 'data-nova-style').value).toBe('flat');
    expect(document.documentElement.dataset.novaStyle).toBe('flat');
  });

  it('reverts a control whose settings write failed', () => {
    const { settings, content } = mountedGallery();
    settings.set.mockImplementationOnce(() => { throw new Error('settings unavailable'); });
    const theme = control(content, 'Theme');
    const before = theme.value;
    theme.value = 'nord';
    theme.dispatchEvent(new Event('change', { bubbles: true }));
    expect(theme.value).toBe(before);
    expect(settings.set).toHaveBeenCalledWith('theme', 'nord');
  });

  it('flips appearance flags from the toggles', () => {
    const { settings, content } = mountedGallery();
    const flag = control(content, 'High contrast');
    expect(flag.checked).toBe(false);
    flag.click();
    expect(flag.checked).toBe(true);
    expect(settings.set).toHaveBeenCalledWith('highContrast', true);
    flag.click();
    expect(settings.set).toHaveBeenCalledWith('highContrast', false);
  });

  it('reads the flags the shell already set', () => {
    const { content } = mountedGallery({ reduceMotion: true });
    expect(control(content, 'Reduce motion').checked).toBe(true);
  });

  it('switches the pane between solid and glass surfaces', () => {
    const { content } = mountedGallery();
    const surface = content.querySelector('[data-role="surface"]');
    surface.value = 'glass';
    surface.dispatchEvent(new Event('change', { bubbles: true }));
    const pane = content.querySelector('nova-pane');
    expect(content.dataset.novaSurface).toBe('glass');
    expect(content.matches('.nova-gallery[data-nova-surface="glass"]')).toBe(true);
    expect(pane.hasAttribute('data-nova-surface')).toBe(false);
    surface.value = 'solid';
    surface.dispatchEvent(new Event('change', { bubbles: true }));
    expect(content.hasAttribute('data-nova-surface')).toBe(false);
  });

  it('navigates sections from the sidebar', () => {
    const { content } = mountedGallery();
    const pane = content.querySelector('.nova-gallery > nova-split > nova-pane');
    const items = [...content.querySelectorAll('.nova-gallery > nova-split > nova-sidebar > nova-list-item')];
    // One nav item per section: derived, so adding a section never needs a
    // magic number here.
    expect(items.length).toBe(pane.querySelectorAll(':scope > div[id^="ng-"]').length);
    expect(items.length).toBeGreaterThan(27);
    const scrollTo = vi.fn();
    pane.scrollTo = scrollTo;
    pane.getBoundingClientRect = () => ({ top: 20 });
    const section = content.querySelector('#ng-segmented');
    section.getBoundingClientRect = () => ({ top: 220 });
    section.scrollIntoView = vi.fn();
    const segmented = items.find(item => item.textContent === 'Segmented control');
    expect(segmented).toBeDefined();
    segmented.click();
    expect(scrollTo).toHaveBeenCalledWith({ top: expect.any(Number), behavior: 'auto' });
    expect(section.scrollIntoView).not.toHaveBeenCalled();
    expect(segmented.hasAttribute('selected')).toBe(true);
    pane.dispatchEvent(new Event('scroll'));
    expect(segmented.hasAttribute('selected')).toBe(true);
  });

  it('updates the selected sidebar item while the pane is scrolled', () => {
    const { content } = mountedGallery();
    const pane = content.querySelector('.nova-gallery > nova-split > nova-pane');
    const sections = [...pane.children];
    const target = content.querySelector('#ng-variable-list');
    const targetIndex = sections.indexOf(target);
    pane.getBoundingClientRect = () => ({ top: 100 });
    Object.defineProperty(pane, 'clientHeight', { configurable: true, value: 600 });
    sections.forEach((section, index) => {
      section.getBoundingClientRect = () => ({ top: index < targetIndex ? -100 : index === targetIndex ? 150 : 5000 });
    });

    pane.dispatchEvent(new Event('scroll'));

    const sidebar = content.querySelector('.nova-gallery > nova-split > nova-sidebar');
    expect(sidebar.querySelectorAll('nova-list-item[selected]')).toHaveLength(1);
    expect(sidebar.querySelector('nova-list-item[selected]').textContent).toBe('Variable-height list');
  });
});

// ── Coverage guard ─────────────────────────────────────────────────────────
// The gallery is only worth tuning on if it shows everything the kit ships.
// These tests read the kit's own registry and stylesheet, so a new element,
// CSS-only element or NovaUI helper without a gallery counterpart fails here
// instead of going quietly untested.

const KIT_DIR = path.join(process.cwd(), 'js/libraries/os.nova-ui');
const KIT_SOURCE = readFileSync(path.join(KIT_DIR, 'nova-ui.js'), 'utf8');
const KIT_CSS = readFileSync(path.join(KIT_DIR, 'nova-ui.css'), 'utf8');

// Tags the stylesheet's selectors mention that are not elements: theme,
// animation and state names.
const NOT_ELEMENTS = new Set([
  'nova-dark', 'nova-indeterminate', 'nova-spin', 'nova-busy-spin',
  'nova-busy-spin-checked', 'nova-skeleton-pulse', 'nova-ui',
]);

function registeredElements() {
  const table = KIT_SOURCE.match(/const ELEMENTS = \{([\s\S]*?)\n  \};/)?.[1] ?? '';
  const names = [...table.matchAll(/'(nova-[a-z0-9-]+)':/g)].map(match => match[1]);
  // The popover registers after the table, on its own line.
  if (/customElements\.define\('nova-popover'/.test(KIT_SOURCE)) names.push('nova-popover');
  return names;
}

function cssOnlyElements(registered) {
  const tags = new Set([...KIT_CSS.matchAll(/(?:^|[\s,>+~(])(nova-[a-z0-9-]+)/gm)].map(match => match[1]));
  return [...tags].filter(tag => !registered.includes(tag) && !NOT_ELEMENTS.has(tag));
}

// Wraps every NovaUI function in a spy and hands the copy to the gallery the
// way an app's loader would, so the test can see which helpers it exercised.
function spiedKit() {
  const spies = {};
  const kit = { ...NovaUI };
  for (const [key, value] of Object.entries(NovaUI)) {
    if (typeof value === 'function') kit[key] = spies[key] = vi.fn(value);
  }
  return { kit, spies };
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('kit coverage', () => {
  it('switches stepper hover immediately between its two buttons', () => {
    const buttonRule = KIT_CSS.match(/nova-stepper button\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(buttonRule).toMatch(/transition:\s*none/);
  });

  it('shows every element the kit registers', () => {
    const { content } = mountedGallery();
    const registered = registeredElements();
    // Guard the guard: if the parse ever returns nothing, say so loudly.
    expect(registered.length).toBeGreaterThan(30);
    const missing = registered.filter(name => content.querySelectorAll(name).length === 0);
    expect(missing, `kit elements with no gallery section: ${missing.join(', ')}`).toEqual([]);
  });

  it('shows every CSS-only element the stylesheet styles', () => {
    const { content } = mountedGallery();
    const cssOnly = cssOnlyElements(registeredElements());
    expect(cssOnly.length).toBeGreaterThan(5);
    const missing = cssOnly.filter(name => content.querySelectorAll(name).length === 0);
    expect(missing, `styled tags with no gallery section: ${missing.join(', ')}`).toEqual([]);
  });

  it('keeps forced radio states distinct', () => {
    const { content } = mountedGallery();
    const radios = content.querySelectorAll(
      '#ng-radios nova-radio-group[aria-label="Forced states"] nova-radio',
    );
    expect(radios[0].classList.contains('nova-hover')).toBe(true);
    expect(radios[1].classList.contains('nova-focus')).toBe(true);
    expect(radios[2].hasAttribute('checked')).toBe(true);
    expect(radios[2].classList.contains('nova-focus')).toBe(false);
  });

  it('exercises every function the NovaUI namespace exports', async () => {
    const { kit, spies } = spiedKit();
    window.NovaUI = kit;
    try {
      const { content } = mountedGallery();
      await settle();
      content.querySelector('#ng-feedback nova-button').click();
      await settle();
      const promptButton = [...content.querySelectorAll('#ng-helpers nova-button')]
        .find(button => button.textContent === 'Prompt');
      promptButton.click();
      await settle();
      document.querySelector('nova-modal').querySelectorAll('nova-button')[0].click();
    } finally {
      delete window.NovaUI;
    }
    const names = Object.keys(spies);
    expect(names.length).toBeGreaterThanOrEqual(5);
    const untouched = names.filter(name => spies[name].mock.calls.length === 0);
    expect(untouched, `NovaUI exports the gallery never calls: ${untouched.join(', ')}`).toEqual([]);
  });

  it('says so when the NovaUI helpers are unavailable', async () => {
    const { content } = mountedGallery();
    await settle();
    expect(content.querySelector('#ng-helpers').textContent).toContain('NovaUI helpers unavailable');
  });

  it('builds working helper demos once the kit is reachable', async () => {
    window.NovaUI = NovaUI;
    let content;
    try {
      ({ content } = mountedGallery());
      await settle();
    } finally {
      delete window.NovaUI;
    }
    const helpers = content.querySelector('#ng-helpers');
    expect(helpers.textContent).not.toContain('unavailable');
    expect(helpers.querySelector('nova-toggle[aria-label="Wi-Fi"]')).not.toBeNull();
    expect(helpers.querySelector('nova-popover[role="menu"]')).not.toBeNull();
    expect(helpers.querySelectorAll('.ng-drag > .ng-tile').length).toBe(4);
    expect(helpers.querySelector('.ng-drag').getAttribute('role')).toBe('list');
    expect(helpers.querySelectorAll('.ng-drag > [tabindex="0"]')).toHaveLength(4);
    expect(getComputedStyle(helpers.querySelector('.ng-drag > .ng-tile')).userSelect).toBe('none');
    expect(helpers.querySelectorAll('.ng-native-controls')).toHaveLength(2);
    const plainBox = [...helpers.querySelectorAll('.ng-native-controls')]
      .find(box => box.hasAttribute('data-nova-native-select'));
    expect(plainBox).toBeDefined();
    expect(plainBox.querySelector('select').closest('[data-nova-native-select]')).toBe(plainBox);
    expect(helpers.querySelector('.ng-token-box nova-progress')).not.toBeNull();
    // applyNativeControls opts in exactly one of the two native boxes.
    expect(helpers.querySelectorAll('[data-nova-ui-controls]').length).toBe(1);
    // applyAppearance wrote its accent on the scoped box, not the page.
    const scoped = [...helpers.querySelectorAll('.ng-box')].find(box => box.style.getPropertyValue('--nova-accent'));
    expect(scoped).toBeDefined();
    expect(document.documentElement.style.getPropertyValue('--nova-accent')).toBe('');
  });

  it('shows the busy states and the veto the kit does have', () => {
    const { content } = mountedGallery();
    expect(content.querySelector('nova-button[busy]')).not.toBeNull();
    expect(content.querySelector('nova-toggle[busy]')).not.toBeNull();
    expect(content.querySelector('nova-checkbox[busy]')).not.toBeNull();
    expect(content.querySelector('nova-banner[dismiss-label]')).not.toBeNull();
    const changes = vi.fn();
    const vetoed = control(content, 'Gallery toggle vetoed');
    const normal = control(content, 'Gallery toggle off');
    vetoed.addEventListener('change', changes);
    vetoed.click();
    expect(vetoed.checked).toBe(false);
    expect(changes).not.toHaveBeenCalled();
    normal.click();
    expect(normal.checked).toBe(true);
  });

  it('feeds the data widgets through properties', () => {
    const { content } = mountedGallery();
    expect(content.querySelector('nova-virtual-list').items.length).toBe(1000);
    const table = content.querySelector('nova-data-table');
    expect(table.columns.map(column => column.key)).toEqual(['name', 'kind', 'size']);
    expect(table.items.length).toBe(200);
    expect(getComputedStyle(table.querySelector('nova-virtual-list')).width).toBe('100%');
    const tree = content.querySelector('nova-tree');
    expect(tree.selectedId).toBe('report');
    expect(getComputedStyle(tree).height).toBe('auto');
  });

  it('covers every layout attribute the kit documents', () => {
    const { content } = mountedGallery();
    const stacks = content.querySelector('#ng-stacks');
    for (const selector of ['nova-vstack[gap="tight"]', 'nova-vstack[gap="20"]', 'nova-hstack[wrap]',
      'nova-hstack[wrap="reverse"]', 'nova-hstack[justify]', 'nova-hstack[min-item-size]', 'nova-zstack',
      'nova-center[fill]', 'nova-grid[min-item-size]', '[expand]', '[fixed]', '[layout-priority]',
      '[container]', 'nova-hstack[collapse]']) {
      expect(stacks.querySelector(selector), selector).not.toBeNull();
    }
    for (const type of ['flow', 'circular', 'equal-width']) {
      expect(content.querySelector(`nova-layout[type="${type}"]`), type).not.toBeNull();
    }
    expect(content.querySelector('#ng-layout nova-page[max-width][centered][padding]')).not.toBeNull();
    expect(content.querySelector('#ng-layout nova-scroll[axis="vertical"][height]')).not.toBeNull();
    const collapseExamples = stacks.querySelectorAll('nova-vstack[container]');
    expect(collapseExamples[0].style.width).toBe('180px');
    expect(collapseExamples[1].style.width).toBe('520px');
    const circular = content.querySelector('#ng-layout-worklet nova-layout[type="circular"]');
    expect(circular.style.minHeight).toBe('160px');
    expect(circular.style.height).toBe('');
  });

  // Last on purpose: defining a custom element cannot be undone inside one
  // test file, so the stubs go in after the fallback has been checked.
  it('shows the companion libraries, or says they are missing', async () => {
    const before = mountedGallery().content;
    expect(before.querySelector('#ng-charts').textContent).toContain('nova-chart is undefined');
    expect(before.querySelector('#ng-rich-text').textContent).toContain('nova-rich-text is undefined');
    expect(before.querySelector('#ng-variable-list').textContent).toContain('os.nova-vlist not loaded');
    expect(before.querySelector('#ng-icons').textContent).toContain('os.lucide not loaded');

    customElements.define('nova-chart', class extends HTMLElement {});
    customElements.define('nova-rich-text', class extends HTMLElement {});
    window.NovaVariableList = {
      createVariableList(host, options) {
        const row = options.renderRow(options.items[0], 0);
        row.classList.add('nova-vlist-row');
        host.append(row);
        return { scrollToIndex: vi.fn(), setItems: vi.fn(), destroy: vi.fn() };
      },
    };
    window.NovaLucide = {
      icons: Object.fromEntries(['Activity', 'Check', 'ChevronDown', 'FileText', 'Folder',
        'Heart', 'Home', 'Search', 'Settings', 'Wifi'].map(name => [name, []])),
      createElement: vi.fn(() => document.createElementNS('http://www.w3.org/2000/svg', 'svg')),
    };
    const after = mountedGallery().content;
    await settle();
    for (const type of ['line', 'area', 'bar', 'pie', 'donut', 'sparkline']) {
      expect(after.querySelector(`nova-chart[type="${type}"]`), type).not.toBeNull();
    }
    // Two stock editors plus the custom-toolbar demo with link and image.
    expect(after.querySelectorAll('nova-rich-text').length).toBe(3);
    expect(after.querySelector('nova-rich-text[disabled]')).not.toBeNull();
    expect(after.querySelector('nova-chart[bar-grouping="side"]')).not.toBeNull();
    expect(after.querySelectorAll('#ng-charts .ng-chart-readout')).toHaveLength(5);
    expect(after.querySelector('#ng-variable-list .nova-vlist-row')).not.toBeNull();
    expect(after.querySelectorAll('#ng-icons .ng-icon-swatch')).toHaveLength(10);
  });
});