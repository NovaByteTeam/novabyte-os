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
      'nova-pane', 'nova-toolbar', 'nova-spacer', 'nova-group', 'nova-row', 'nova-stack', 'nova-grid']) {
      expect(content.querySelectorAll(name).length, name).toBeGreaterThan(0);
    }
    for (const className of ['nova-hover', 'nova-focus', 'nova-pressed']) {
      expect(content.querySelectorAll(`.${className}`).length, className).toBeGreaterThan(0);
    }
    expect(document.head.querySelectorAll('style[data-novaui-gallery]').length).toBe(1);
    // The stylesheet removal and the settings:changed listener disposal.
    expect(windowState.cleanups.length).toBe(2);
  });

  it('injects the stylesheet once across two windows', () => {
    mountedGallery();
    const app = globalThis.OS.apps[GALLERY_ID];
    app.init(document.createElement('div'), { cleanups: [] });
    expect(document.head.querySelectorAll('style[data-novaui-gallery]').length).toBe(1);
  });

  it('labels the states the kit does not have yet', () => {
    const { content } = mountedGallery();
    expect(content.textContent).toContain('not in the kit yet');
    expect(content.textContent).toContain('invalid styling comes with the text-field component');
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
    expect(pane.dataset.novaSurface).toBe('glass');
    surface.value = 'solid';
    surface.dispatchEvent(new Event('change', { bubbles: true }));
    expect(pane.dataset.novaSurface).toBe('solid');
  });

  it('navigates sections from the sidebar', () => {
    const { content } = mountedGallery();
    const items = [...content.querySelectorAll('nova-split > nova-sidebar > nova-list-item')];
    expect(items.length).toBe(27);
    const scrolled = [];
    // jsdom does not implement scrollIntoView; stand in for the browser API
    // and record what the gallery scrolled to.
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () { scrolled.push(this.id); };
    // Nav order is flags, buttons, toggles, checkboxes, text fields, selects,
    // steppers, sliders, fields, lists, segmented, progress, spinners,
    // badges, avatars, banners, empty states, sheets, tabs, disclosures,
    // navs, modals, popovers, breadcrumbs, cards, inputs, layout; the flags
    // section is first so its toggles are visible in every capture.
    items[10].click();
    expect(scrolled).toEqual(['ng-segmented']);
    if (original === undefined) delete Element.prototype.scrollIntoView;
    else Element.prototype.scrollIntoView = original;
  });
});
