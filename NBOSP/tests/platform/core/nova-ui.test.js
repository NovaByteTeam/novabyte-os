// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NovaUI } from '../../../js/libraries/os.nova-ui/nova-ui.js';

// ── os.nova-ui — behaviour of the <nova-*> elements and the token bridge ──
//
// jsdom applies no CSS, so these tests cover what the elements do (roles,
// keyboard, selection, events, token sync). How they look is checked by
// tools/novaui-screenshots.mjs in a real browser.

const KIT = '../../../js/libraries/os.nova-ui/nova-ui.js';

function mount(html) {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.append(host);
  return host;
}

function key(element, value) {
  element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
}

// Roving tabindex is refreshed by a MutationObserver, which delivers on a
// microtask; settle before reading tabindex after changing the DOM.
const settle = () => new Promise(resolve => queueMicrotask(resolve));

// The id of the grid cell at a cursor position: the row at `row` of the
// order the table shows, column `col` (the checkbox column counts as 0).
function cursorCell(table, row, col) {
  return table.querySelectorAll('.nova-vlist-row')[row].querySelectorAll('.nova-table-cell')[col].id;
}

beforeEach(() => {
  document.body.innerHTML = '';
  delete globalThis.nova;
  delete globalThis.novaOS;
  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset.novaMotion;
  delete document.documentElement.dataset.novaContrast;
  delete document.documentElement.dataset.novaTransparency;
  delete document.documentElement.dataset.novaStyle;
  delete document.documentElement.dataset.novaInputModality;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('public surface', () => {
  it('declares api 1 and the token names it consumes', () => {
    expect(NovaUI.api).toBe(1);
    expect(NovaUI.tokens.length).toBeGreaterThan(20);
    for (const name of NovaUI.tokens) expect(name).toMatch(/^--nova-[a-z0-9-]+$/);
    expect(new Set(NovaUI.tokens).size).toBe(NovaUI.tokens.length);
  });

  it('derives focus rings from the mapped accent token', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8');
    expect(stylesheet).toMatch(/--nova-focus-ring-color:\s*var\(--nova-accent\);/);
  });

  it('applies reduced-motion and reduced-transparency rules in sandboxed pages', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8');
    expect(stylesheet).toMatch(/:root\[data-nova-motion="reduced"\]\s*\{[^}]*--nova-t-fast:\s*0ms linear !important;[^}]*\}/);
    expect(stylesheet).toMatch(/:root\[data-nova-motion="reduced"\] \*,[\s\S]*?transition-duration:\s*0ms !important;/);
    expect(stylesheet).toMatch(/:root\[data-nova-transparency="reduced"\],[\s\S]*?--nova-blur:\s*none !important;/);
  });

  it('registers every element exactly once', () => {
    for (const name of ['nova-button', 'nova-toggle', 'nova-checkbox', 'nova-text-field', 'nova-select',
      'nova-stepper', 'nova-slider', 'nova-field', 'nova-empty-state', 'nova-banner', 'nova-breadcrumb',
      'nova-crumb', 'nova-sheet', 'nova-tabs', 'nova-tab', 'nova-disclosure', 'nova-nav', 'nova-nav-item',
      'nova-modal', 'nova-list', 'nova-sidebar', 'nova-list-item', 'nova-segmented', 'nova-segment',
      'nova-progress', 'nova-page', 'nova-scroll']) {
      expect(customElements.get(name), name).toBeInstanceOf(Function);
    }
  });
});

describe('appearance bridge', () => {
  it('suppresses focus rings in pointer mode and restores them on keyboard input', () => {
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(document.documentElement.dataset.novaInputModality).toBe('pointer');

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.documentElement.dataset.novaInputModality).toBeUndefined();
  });

  it('opts native controls into NovaUI styling and restores the previous opt-in state', () => {
    const root = document.createElement('div');
    const restore = NovaUI.applyNativeControls(root);

    expect(root.hasAttribute('data-nova-ui-controls')).toBe(true);
    restore();
    expect(root.hasAttribute('data-nova-ui-controls')).toBe(false);

    root.setAttribute('data-nova-ui-controls', 'existing');
    const restoreExisting = NovaUI.applyNativeControls(root);
    restoreExisting();
    expect(root.getAttribute('data-nova-ui-controls')).toBe('existing');
  });

  it('rejects a non-element root for native control styling', () => {
    expect(() => NovaUI.applyNativeControls(document.createTextNode('not a root')))
      .toThrow(TypeError);
  });

  it('maps host variables to --nova-* names on the root', () => {
    const root = document.createElement('div');
    NovaUI.applyAppearance({
      tokens: { '--bg-base': '#07090f', '--accent': '#58a6ff', '--not-a-token': '#000000', 'color-scheme': 'dark' },
    }, root);

    expect(root.style.getPropertyValue('--nova-bg')).toBe('#07090f');
    expect(root.style.getPropertyValue('--nova-accent')).toBe('#58a6ff');
    expect(root.style.getPropertyValue('--nova-bg-elevated')).toBe('');
    expect(root.style.colorScheme).toBe('dark');
  });

  it('leaves a token unchanged when the host does not send it', () => {
    const root = document.createElement('div');
    root.style.setProperty('--nova-text', '#keep');
    NovaUI.applyAppearance({ tokens: { '--bg-base': '#ffffff' } }, root);
    expect(root.style.getPropertyValue('--nova-text')).toBe('#keep');
  });

  it('ignores payloads that are not appearance objects and tokens it cannot read', () => {
    const root = document.createElement('div');
    NovaUI.applyAppearance(null, root);
    NovaUI.applyAppearance('dark', root);
    expect(root.style.getPropertyValue('--nova-bg')).toBe('');
    expect(root.dataset.novaMotion).toBeUndefined();

    // An object with unusable tokens still carries the flags, which are off.
    NovaUI.applyAppearance({ tokens: 'nope' }, root);
    expect(root.style.getPropertyValue('--nova-bg')).toBe('');
    expect(root.dataset.novaMotion).toBe('full');
    expect(root.dataset.novaContrast).toBe('normal');
  });

  it('turns the appearance flags into root attributes', () => {
    const root = document.createElement('div');
    NovaUI.applyAppearance({
      reduceMotion: true,
      highContrast: true,
      transparentSurfaces: false,
    }, root);
    expect(root.dataset.novaMotion).toBe('reduced');
    expect(root.dataset.novaContrast).toBe('high');
    expect(root.dataset.novaTransparency).toBe('reduced');

    NovaUI.applyAppearance({
      reduceMotion: false,
      highContrast: false,
      transparentSurfaces: true,
    }, root);
    expect(root.dataset.novaMotion).toBe('full');
    expect(root.dataset.novaContrast).toBe('normal');
    expect(root.dataset.novaTransparency).toBe('full');
  });

  it('applies the style flag: flat sets the attribute, default and absence clear it', () => {
    const root = document.createElement('div');
    NovaUI.applyAppearance({ novaStyle: 'flat' }, root);
    expect(root.dataset.novaStyle).toBe('flat');

    NovaUI.applyAppearance({ novaStyle: 'default' }, root);
    expect(root.dataset.novaStyle).toBeUndefined();

    // An absent style is the default style.
    NovaUI.applyAppearance({ novaStyle: 'flat' }, root);
    NovaUI.applyAppearance({}, root);
    expect(root.dataset.novaStyle).toBeUndefined();
  });

  it('is idle when the page has no appearance bridge', async () => {
    expect(await NovaUI.ready).toBe(false);
  });

  it('subscribes to the bridge, applies the first appearance and follows changes', async () => {
    let publish;
    const onChange = vi.fn(async listener => {
      publish = listener;
      listener({
        tokens: { '--bg-base': '#07090f', '--accent': '#0966d3' },
        transparentSurfaces: true,
        reduceMotion: false,
      });
      return () => {};
    });
    globalThis.nova = { appearance: { onChange } };
    vi.resetModules();
    const fresh = await import(KIT);

    expect(await fresh.NovaUI.ready).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(document.documentElement.style.getPropertyValue('--nova-bg')).toBe('#07090f');
    expect(document.documentElement.style.getPropertyValue('--nova-accent')).toBe('#0966d3');

    publish({
      tokens: { '--bg-base': '#ffffff', '--accent': '#cc5500' },
      highContrast: true,
      transparentSurfaces: false,
      reduceMotion: true,
    });
    expect(document.documentElement.style.getPropertyValue('--nova-bg')).toBe('#ffffff');
    expect(document.documentElement.style.getPropertyValue('--nova-accent')).toBe('#cc5500');
    expect(document.documentElement.dataset.novaContrast).toBe('high');
    expect(document.documentElement.dataset.novaTransparency).toBe('reduced');
    expect(document.documentElement.dataset.novaMotion).toBe('reduced');
  });

  it('falls back to default tokens when the bridge throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    globalThis.nova = { appearance: { onChange: async () => { throw new Error('no bridge'); } } };
    vi.resetModules();
    const fresh = await import(KIT);

    expect(await fresh.NovaUI.ready).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('nova-button', () => {
  it('is a focusable button that reports whether it is disabled', () => {
    const [button] = mount('<nova-button>Save</nova-button>').children;
    expect(button.getAttribute('role')).toBe('button');
    expect(button.getAttribute('aria-disabled')).toBe('false');
    expect(button.tabIndex).toBe(0);

    button.setAttribute('disabled', '');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('tabindex')).toBe(false);

    button.removeAttribute('disabled');
    expect(button.getAttribute('aria-disabled')).toBe('false');
    expect(button.tabIndex).toBe(0);
  });

  it('reflects invalid state accessibly without disabling activation', () => {
    const [button] = mount('<nova-button invalid>Save</nova-button>').children;
    const click = vi.fn();
    button.addEventListener('click', click);
    expect(button.invalid).toBe(true);
    expect(button.getAttribute('aria-invalid')).toBe('true');

    button.click();
    expect(click).toHaveBeenCalledOnce();

    button.invalid = false;
    expect(button.hasAttribute('invalid')).toBe(false);
    expect(button.hasAttribute('aria-invalid')).toBe(false);

    button.invalid = true;
    expect(button.getAttribute('aria-invalid')).toBe('true');
  });

  it('blocks clicks and Enter/Space while disabled, including for listeners above it', () => {
    const host = mount('<section><nova-button disabled>Save</nova-button></section>');
    const button = host.querySelector('nova-button');
    const clicks = vi.fn();
    host.addEventListener('click', clicks);

    button.click();
    key(button, 'Enter');
    key(button, ' ');
    expect(clicks).not.toHaveBeenCalled();

    button.removeAttribute('disabled');
    button.click();
    key(button, 'Enter');
    key(button, ' ');
    key(button, 'a');
    expect(clicks).toHaveBeenCalledTimes(3);
  });

  it('keeps a role the app set itself', () => {
    const [button] = mount('<nova-button role="menuitem">Open</nova-button>').children;
    expect(button.getAttribute('role')).toBe('menuitem');
  });

  it('styles invalid buttons with the danger border token', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-button\[invalid\]\s*\{\s*border-color:\s*var\(--nova-danger\);\s*\}/);
  });
});

describe('nova-toggle', () => {
  it('is a switch that flips on click and announces the change', () => {
    const [toggle] = mount('<nova-toggle>Wi-Fi</nova-toggle>').children;
    const changes = vi.fn();
    toggle.addEventListener('change', changes);

    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.checked).toBe(false);

    toggle.click();
    expect(toggle.checked).toBe(true);
    expect(toggle.hasAttribute('checked')).toBe(true);
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    toggle.click();
    expect(toggle.checked).toBe(false);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it('accepts a checked attribute or property without firing change', () => {
    const [toggle] = mount('<nova-toggle checked>Wi-Fi</nova-toggle>').children;
    const changes = vi.fn();
    toggle.addEventListener('change', changes);
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    toggle.checked = false;
    expect(toggle.hasAttribute('checked')).toBe(false);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    toggle.checked = true;
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(changes).not.toHaveBeenCalled();
  });

  it('does not flip while disabled', () => {
    const [toggle] = mount('<nova-toggle disabled>Wi-Fi</nova-toggle>').children;
    const changes = vi.fn();
    toggle.addEventListener('change', changes);

    toggle.click();
    key(toggle, 'Enter');
    expect(toggle.checked).toBe(false);
    expect(changes).not.toHaveBeenCalled();
  });

  it('can be activated from the keyboard', () => {
    const [toggle] = mount('<nova-toggle>Wi-Fi</nova-toggle>').children;
    key(toggle, ' ');
    expect(toggle.checked).toBe(true);
  });

  it('reports the new state in change, as beforechange reports the proposed one', () => {
    const [toggle] = mount('<nova-toggle></nova-toggle>').children;
    const changes = [];
    toggle.addEventListener('change', event => changes.push(event.detail));
    toggle.click();
    toggle.click();
    expect(changes).toEqual([{ checked: true }, { checked: false }]);
  });

  it('flips once inside a label, from a click on the switch and from a click on the label', async () => {
    // The browser flips the hidden checkbox back after the prevented forwarded
    // click and settles it in a later task, as the bridge does.
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    const [label] = mount('<label>Wi-Fi <nova-toggle name="wifi"></nova-toggle></label>').children;
    const toggle = label.querySelector('nova-toggle');
    const hidden = toggle.querySelector('.nova-form-participant');
    const changes = vi.fn();
    toggle.addEventListener('change', changes);
    // A label cannot target a custom element: it forwards its click to the
    // first labelable descendant, the hidden form checkbox, after the switch
    // handled the click itself. The forwarded click must not count. Chromium
    // focuses that checkbox right before forwarding the click.
    toggle.addEventListener('click', event => { if (event.target === hidden) hidden.focus(); }, true);
    toggle.click();
    expect(toggle.checked).toBe(true);
    expect(changes).toHaveBeenCalledTimes(1);
    await settle();
    expect(hidden.checked).toBe(true);
    expect(document.activeElement).toBe(toggle);
    label.click();
    expect(toggle.checked).toBe(false);
    expect(changes).toHaveBeenCalledTimes(2);
    await settle();
    expect(hidden.checked).toBe(false);
    expect(document.activeElement).toBe(toggle);
    toggle.setAttribute('disabled', '');
    label.click();
    await settle();
    expect(toggle.checked).toBe(false);
    expect(changes).toHaveBeenCalledTimes(2);
    expect(hidden.checked).toBe(false);
  });

  it('flips once when a click on the switch inside a label is canceled by beforechange', async () => {
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    const [label] = mount('<label>Wi-Fi <nova-toggle checked name="wifi"></nova-toggle></label>').children;
    const toggle = label.querySelector('nova-toggle');
    const hidden = toggle.querySelector('.nova-form-participant');
    toggle.addEventListener('beforechange', event => event.preventDefault());
    const changes = vi.fn();
    toggle.addEventListener('change', changes);
    toggle.addEventListener('click', event => { if (event.target === hidden) hidden.focus(); }, true);
    toggle.click();
    await settle();
    expect(toggle.checked).toBe(true);
    expect(hidden.checked).toBe(true);
    expect(changes).not.toHaveBeenCalled();
    // The label would have moved the focus to the checkbox: it stays on the switch.
    expect(document.activeElement).toBe(toggle);
  });

  it('lays its label text out beside the switch, not under the thumb', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    // The host is a flex row, the track is ::before and the thumb ::after, so
    // the text content follows the switch like a checkbox's label.
    expect(stylesheet).toMatch(/nova-toggle\s*\{[^}]*display:\s*inline-flex;[^}]*gap:\s*var\(--nova-space-4\);/);
    expect(stylesheet).not.toMatch(/nova-toggle\s*\{[^}]*width:\s*var\(--nova-switch-width\)/);
    expect(stylesheet).toMatch(/nova-toggle::before\s*\{[^}]*width:\s*var\(--nova-switch-width\);[^}]*border:\s*var\(--nova-border-width\) solid var\(--nova-border\);/);
    expect(stylesheet).toMatch(/nova-toggle::after\s*\{[^}]*left:\s*calc\(var\(--nova-switch-inset\) \+ var\(--nova-border-width\)\);[^}]*border-radius:\s*50%;[^}]*background:\s*var\(--nova-switch-thumb\);/);
    expect(stylesheet).toMatch(/nova-toggle\[checked\]::before\s*\{[^}]*background:\s*var\(--nova-accent\);/);
    expect(stylesheet).toMatch(/nova-toggle\[checked\]::after\s*\{\s*transform:/);
    expect(stylesheet).toMatch(/nova-toggle:hover::before,\s*nova-toggle\.nova-hover::before\s*\{[^}]*background:\s*var\(--nova-bg-hover\);/);
  });
});

describe('createNovaToggle', () => {
  it('builds a label-plus-switch row and reports the new state on change', () => {
    const seen = [];
    const row = NovaUI.createNovaToggle({
      label: 'Reduce motion', checked: true, rowClass: 'settings-row',
      onChange: next => seen.push(next),
    });
    document.body.append(row);
    expect(row.className).toBe('settings-row');
    expect(row.querySelector('span').textContent).toBe('Reduce motion');
    const toggle = row.querySelector('nova-toggle');
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    toggle.click();
    expect(seen).toEqual([false]);
  });

  it('uses the label as the switch aria-label unless one is given', () => {
    const row = NovaUI.createNovaToggle({ label: 'Clock', onChange: () => {} });
    document.body.append(row);
    expect(row.querySelector('nova-toggle').getAttribute('aria-label')).toBe('Clock');
    const row2 = NovaUI.createNovaToggle({ label: 'Clock', ariaLabel: 'Toggle clock', onChange: () => {} });
    document.body.append(row2);
    expect(row2.querySelector('nova-toggle').getAttribute('aria-label')).toBe('Toggle clock');
  });

  it('carries the host row and label classes when given', () => {
    const row = NovaUI.createNovaToggle({
      label: 'Time format', rowClass: 'nook-row', labelClass: 'nook-row-label', onChange: () => {},
    });
    expect(row.className).toBe('nook-row');
    expect(row.querySelector('span').className).toBe('nook-row-label');
  });

  it('validates its arguments before touching the DOM', () => {
    expect(() => NovaUI.createNovaToggle({ label: '', onChange: () => {} })).toThrow(TypeError);
    expect(() => NovaUI.createNovaToggle({ label: 'x' })).toThrow(TypeError);
  });

  it('honours a signal so rows clean up with the page lifecycle', () => {
    const controller = new AbortController();
    const seen = [];
    const row = NovaUI.createNovaToggle({ label: 'x', signal: controller.signal, onChange: () => seen.push(1) });
    document.body.append(row);
    row.querySelector('nova-toggle').click();
    controller.abort();
    row.querySelector('nova-toggle').click();
    expect(seen).toHaveLength(1);
  });
});

describe('nova-avatar', () => {
  it('is an image labelled by its initials', () => {
    const [avatar] = mount('<nova-avatar>NB</nova-avatar>').children;
    expect(avatar.getAttribute('role')).toBe('img');
    expect(avatar.getAttribute('aria-label')).toBe('NB');
  });

  it('prefers the label attribute and follows label changes', () => {
    const [avatar] = mount('<nova-avatar label="Nova Byte">NB</nova-avatar>').children;
    expect(avatar.getAttribute('aria-label')).toBe('Nova Byte');
    avatar.setAttribute('label', 'Guest');
    expect(avatar.getAttribute('aria-label')).toBe('Guest');
    avatar.removeAttribute('label');
    expect(avatar.getAttribute('aria-label')).toBe('NB');
  });

  it('follows a change of its text, inside a nested element and after a move', async () => {
    const host = mount('<nova-avatar>AL</nova-avatar><nova-avatar><span>AL</span></nova-avatar>');
    const [avatar, nested] = host.children;
    avatar.textContent = 'GH';
    nested.firstElementChild.textContent = 'GH';
    await settle();
    expect(avatar.getAttribute('aria-label')).toBe('GH');
    expect(nested.getAttribute('aria-label')).toBe('GH');
    avatar.textContent = '';
    nested.remove();
    host.append(nested);
    nested.firstElementChild.textContent = '';
    await settle();
    expect(avatar.hasAttribute('aria-label')).toBe(false);
    expect(nested.hasAttribute('aria-label')).toBe(false);
    nested.firstElementChild.textContent = 'GR';
    await settle();
    expect(nested.getAttribute('aria-label')).toBe('GR');
  });

  it('keeps text longer than the circle inside it', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    // The circle is a fixed-size box; without overflow it the text draws
    // over whatever follows the avatar.
    const rule = stylesheet.match(/nova-avatar\s*\{[^}]*\}/)?.[0];
    expect(rule).toMatch(/overflow:\s*hidden/);
    expect(rule).toMatch(/white-space:\s*nowrap/);
  });

  it('stays unnamed when decorative and keeps an explicit aria-hidden', () => {
    const [avatar] = mount('<nova-avatar aria-hidden="true"></nova-avatar>').children;
    expect(avatar.getAttribute('role')).toBe('img');
    expect(avatar.hasAttribute('aria-label')).toBe(false);
    expect(avatar.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('nova-checkbox tick placement', () => {
  it('centres the tick on the box, not on the top edge of a taller host', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = css.match(/nova-checkbox\[checked\]::after\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/top:\s*calc\(50% - var\(--nova-checkbox-size\) \* 0\.357\)/);
    expect(rule).toMatch(/left:\s*calc\(var\(--nova-checkbox-size\) \* 0\.34\)/);
  });
});

describe('nova-checkbox', () => {
  it('is a checkbox that flips on click and announces the change', () => {
    const [box] = mount('<nova-checkbox>Skip verify</nova-checkbox>').children;
    const changes = vi.fn();
    box.addEventListener('change', changes);

    expect(box.getAttribute('role')).toBe('checkbox');
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(box.checked).toBe(false);
    expect(box.textContent).toBe('Skip verify');

    box.click();
    expect(box.checked).toBe(true);
    expect(box.hasAttribute('checked')).toBe(true);
    expect(box.getAttribute('aria-checked')).toBe('true');
    box.click();
    expect(box.checked).toBe(false);
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(changes).toHaveBeenCalledTimes(2);
    expect(changes.mock.calls.map(call => call[0].detail)).toEqual([{ checked: true }, { checked: false }]);
  });

  it('accepts a checked attribute or property without firing change', () => {
    const [box] = mount('<nova-checkbox checked>Skip verify</nova-checkbox>').children;
    const changes = vi.fn();
    box.addEventListener('change', changes);
    expect(box.getAttribute('aria-checked')).toBe('true');

    box.checked = false;
    expect(box.hasAttribute('checked')).toBe(false);
    expect(box.getAttribute('aria-checked')).toBe('false');
    box.checked = true;
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(changes).not.toHaveBeenCalled();
  });

  it('does not flip while disabled', () => {
    const [box] = mount('<nova-checkbox disabled>Skip verify</nova-checkbox>').children;
    box.click();
    key(box, 'Enter');
    expect(box.checked).toBe(false);
  });

  it('can be activated from the keyboard', () => {
    const [box] = mount('<nova-checkbox>Skip verify</nova-checkbox>').children;
    key(box, ' ');
    expect(box.checked).toBe(true);
  });
});

describe('nova-radio-group and nova-radio', () => {
  it('keeps its arrow keys after a move in the DOM', async () => {
    const host = mount('<nova-radio-group><nova-radio value="a">A</nova-radio><nova-radio value="b">B</nova-radio></nova-radio-group>');
    const group = host.firstElementChild;
    const other = document.createElement('div');
    document.body.append(other);
    other.append(group);
    await settle();
    key(group.querySelector('nova-radio'), 'ArrowDown');
    await settle();
    expect(document.activeElement?.getAttribute('value')).toBe('b');
    expect(group.value).toBe('b');
  });

  it('reflects disabled to assistive technology when it is set later', () => {
    const [radio] = mount('<nova-radio value="a">A</nova-radio>').children;
    expect(radio.getAttribute('aria-disabled')).toBe('false');
    radio.setAttribute('disabled', '');
    expect(radio.getAttribute('aria-disabled')).toBe('true');
    expect(radio.hasAttribute('tabindex')).toBe(false);
    radio.removeAttribute('disabled');
    expect(radio.getAttribute('aria-disabled')).toBe('false');
    expect(radio.getAttribute('tabindex')).toBe('0');
  });
});

describe('selected segment focus', () => {
  it('draws the focus ring in the on-accent colour over the accent fill', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/nova-segment\[selected\]:focus-visible,\s*nova-segment\[selected\]\.nova-focus\s*\{[^}]*outline-color:\s*var\(--nova-on-accent\)/);
  });
});

describe('names of wrapped inputs', () => {
  // The wrapper is a plain element, so a name written on it must reach the
  // native control inside, which is what assistive technology reads.
  const mountHost = html => {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
    return host;
  };

  it('passes aria-label and aria-labelledby from the wrapper to the control inside', () => {
    const host = mountHost(`<label id="visible-label">Visible</label>
      <nova-text-field aria-label="Name"></nova-text-field>
      <nova-select aria-label="Colour"><option value="a">A</option></nova-select>
      <nova-stepper aria-label="Quantity" value="1"></nova-stepper>
      <nova-slider aria-label="Volume" value="1"></nova-slider>
      <nova-text-field aria-labelledby="visible-label"></nova-text-field>`);
    expect(host.querySelector('nova-text-field input').getAttribute('aria-label')).toBe('Name');
    expect(host.querySelector('nova-select select').getAttribute('aria-label')).toBe('Colour');
    expect(host.querySelector('nova-stepper input').getAttribute('aria-label')).toBe('Quantity');
    expect(host.querySelector('nova-slider input').getAttribute('aria-label')).toBe('Volume');
    expect(host.querySelectorAll('nova-text-field input')[1].getAttribute('aria-labelledby')).toBe('visible-label');

    // A name given or changed later follows, and only a name the wrapper
    // wrote itself is removed again.
    const field = host.querySelector('nova-text-field');
    field.setAttribute('aria-label', 'Renamed');
    expect(field.querySelector('input').getAttribute('aria-label')).toBe('Renamed');
    field.removeAttribute('aria-label');
    expect(field.querySelector('input').hasAttribute('aria-label')).toBe(false);
    host.remove();
  });

  it('keeps the name nova-row gave the control when the wrapper has none of its own', async () => {
    const host = mountHost('<nova-group><nova-row label="Wi-Fi"><nova-text-field></nova-text-field></nova-row></nova-group>');
    const wrapper = host.querySelector('nova-text-field');
    const inner = wrapper.querySelector('input');
    // The row names controls from its observer, once they are on the page.
    await settle();
    expect(inner.getAttribute('aria-labelledby')).toBe(host.querySelector('.nova-row-label').id);

    wrapper.setAttribute('aria-label', 'Passphrase');
    expect(inner.getAttribute('aria-label')).toBe('Passphrase');
    wrapper.removeAttribute('aria-label');
    expect(inner.hasAttribute('aria-label')).toBe(false);
    host.remove();
  });

  it('names a stepper inside a field after the field label', () => {
    // A <label> names its first labelable descendant, which for a stepper is
    // the minus button, so the field points the input at its label directly.
    const host = mountHost('<nova-field label="Quantity"><nova-stepper value="1"></nova-stepper></nova-field>');
    const inner = host.querySelector('nova-stepper input');
    const label = host.querySelector('nova-field > label');
    expect(label.id).toBeTruthy();
    expect(inner.getAttribute('aria-labelledby')).toBe(label.id);
    // A click on the label must focus the input, not the stepper's button.
    expect(label.htmlFor).toBe(inner.id);

    // A name the app gives the stepper itself wins over the field label.
    host.querySelector('nova-stepper').setAttribute('aria-label', 'How many');
    expect(inner.getAttribute('aria-label')).toBe('How many');
    expect(inner.hasAttribute('aria-labelledby')).toBe(false);
    host.remove();
  });
});

describe('wrapper focus rings', () => {
  // The wrapper (field, select, stepper, slider) draws the kit ring; the
  // native control inside must not add the browser's own ring within it.
  it('resets the inner outline of every wrapper that carries the ring', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = css.match(/[^{}]+\{[^{}]*\}/g) ?? [];
    const reset = rules.find(text => /nova-text-field\s+input:focus/.test(text) && /outline:\s*0/.test(text));
    expect(reset).toBeTruthy();
    for (const inner of ['nova-text-field input', 'nova-select select', 'nova-stepper input', 'nova-slider input']) {
      expect(reset).toMatch(new RegExp(`${inner.replace(' ', '\\s+')}\\:focus`));
    }
  });

  it('hides the browser spin buttons inside the stepper, which has its own', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/nova-stepper input::-webkit-inner-spin-button\s*\{[^}]*-webkit-appearance:\s*none/);
  });
});

describe('reduced transparency and high contrast', () => {
  // jsdom computes no styles, so the stylesheet is read as text like the
  // other CSS-only tests. The OS themes give --bg-elevated an alpha (nova-dark
  // is 80% opaque), so a panel that loses its blur must also lose that alpha.
  const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  it('collapses elevated panels onto the opaque base surface', () => {
    expect(css).toMatch(
      /:root\[data-nova-transparency="reduced"\],\s*:root\[data-nova-contrast="high"\]\s*\{[^}]*--nova-bg-elevated:\s*var\(--nova-bg\)\s*!important/,
    );
    expect(css).toMatch(
      /:root\[data-nova-transparency="reduced"\],\s*:root\[data-nova-contrast="high"\]\s*\{[^}]*--nova-blur:\s*none\s*!important/,
    );
  });

  it('keeps the frosted panel surface translucent when neither flag is set', () => {
    expect(css).toMatch(/:root\s*\{[^}]*--nova-bg-elevated:\s*var\(--bg-elevated,\s*rgba\(/);
  });
});

describe('nova-radio focus', () => {
  it('draws the focus ring inside the row so hover fill stays separate', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(
      /nova-radio:focus-visible,\s*nova-radio\.nova-focus\s*\{[^}]*outline-offset:\s*var\(--nova-focus-ring-inset\)/,
    );
  });
});

describe('beforechange and busy (nova-toggle / nova-checkbox)', () => {
  // The busy spinner is CSS-only; the stylesheet is read as text here the
  // same way the forced-state test does it.
  const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  it('fires a cancelable beforechange with the proposed state before flipping', () => {
    const [toggle] = mount('<nova-toggle>Wi-Fi</nova-toggle>').children;
    const requests = [];
    toggle.addEventListener('beforechange', event => requests.push({ checked: event.detail.checked, cancelable: event.cancelable }));

    toggle.click();
    expect(requests).toEqual([{ checked: true, cancelable: true }]);
    expect(toggle.checked).toBe(true);
  });

  it('does not flip and does not fire change when beforechange is canceled', () => {
    const [toggle] = mount('<nova-toggle checked>Wi-Fi</nova-toggle>').children;
    const changes = vi.fn();
    toggle.addEventListener('change', changes);
    toggle.addEventListener('beforechange', event => event.preventDefault());

    toggle.click();
    key(toggle, 'Enter');
    expect(toggle.checked).toBe(true);
    expect(changes).not.toHaveBeenCalled();
  });

  it('passes the proposed state to beforechange on the checkbox too', () => {
    const [box] = mount('<nova-checkbox checked>Skip verify</nova-checkbox>').children;
    const proposed = [];
    box.addEventListener('beforechange', event => proposed.push(event.detail.checked));
    box.click();
    expect(proposed).toEqual([false]);
    expect(box.checked).toBe(false);
  });

  it('lets createNovaToggle veto the flip through onBeforeChange returning false', () => {
    let allow = true;
    const guard = vi.fn(() => allow);
    const seen = [];
    const row = NovaUI.createNovaToggle({
      label: 'Sync', onChange: next => seen.push(next), onBeforeChange: guard,
    });
    document.body.append(row);
    const toggle = row.querySelector('nova-toggle');
    toggle.click();
    toggle.click();
    expect(seen).toEqual([true, false]);
    allow = false;
    toggle.click();
    expect(guard).toHaveBeenCalledTimes(3);
    expect(seen).toEqual([true, false]);
    expect(toggle.checked).toBe(false);
  });

  it('rejects a non-function onBeforeChange before touching the DOM', () => {
    expect(() => NovaUI.createNovaToggle({ label: 'x', onChange: () => {}, onBeforeChange: 'no' }))
      .toThrow(TypeError);
  });

  it('blocks click and keyboard activation while busy and reflects aria-busy', () => {
    const host = mount('<section><nova-toggle busy>Wi-Fi</nova-toggle></section>');
    const toggle = host.querySelector('nova-toggle');
    const changes = vi.fn();
    toggle.addEventListener('change', changes);

    expect(toggle.getAttribute('aria-busy')).toBe('true');
    toggle.click();
    key(toggle, 'Enter');
    key(toggle, ' ');
    expect(toggle.checked).toBe(false);
    expect(changes).not.toHaveBeenCalled();

    const [box] = mount('<nova-checkbox busy>Skip verify</nova-checkbox>').children;
    box.click();
    key(box, ' ');
    expect(box.checked).toBe(false);
    expect(box.getAttribute('aria-busy')).toBe('true');

    // Clearing busy re-enables activation and keeps aria-busy in sync.
    box.removeAttribute('busy');
    expect(box.getAttribute('aria-busy')).toBe('false');
    box.click();
    expect(box.checked).toBe(true);
  });

  it('keeps the busy state silent for programmatic checked writes', () => {
    const [toggle] = mount('<nova-toggle busy>Wi-Fi</nova-toggle>').children;
    const changes = vi.fn();
    toggle.addEventListener('change', changes);
    toggle.checked = true;
    expect(toggle.checked).toBe(true);
    expect(changes).not.toHaveBeenCalled();
  });

  it('styles busy controls with visible, state-appropriate spinners', () => {
    expect(stylesheet).toMatch(/nova-button\[busy\]::before\s*\{[^}]*animation:\s*nova-spin/);
    expect(stylesheet).toMatch(/nova-button\[variant="primary"\]\[busy\]::before\s*\{[^}]*border-top-color:\s*var\(--nova-on-accent\);/);
    expect(stylesheet).toMatch(/nova-toggle\[busy\]::after,\s*nova-checkbox\[busy\]::before\s*\{[^}]*box-sizing:\s*border-box;[^}]*animation:\s*nova-busy-spin/);
    expect(stylesheet).toMatch(/nova-toggle\[checked\]\[busy\]::after\s*\{\s*animation-name:\s*nova-busy-spin-checked;/);
    expect(stylesheet).toMatch(/@keyframes nova-busy-spin-checked\s*\{\s*from\s*\{\s*transform:\s*translateX\(calc\(var\(--nova-switch-width\) - var\(--nova-switch-height\)\)\) rotate\(0deg\);\s*\}\s*to\s*\{\s*transform:\s*translateX\(calc\(var\(--nova-switch-width\) - var\(--nova-switch-height\)\)\) rotate\(360deg\);\s*\}\s*\}/);
    expect(stylesheet).toContain('animation: nova-spin');
    expect(stylesheet).toMatch(/nova-toggle\[busy\]::after,\s*nova-checkbox\[busy\]::before\s*\{[^}]*border:\s*2px solid color-mix\(in srgb, var\(--nova-text\) 55%, transparent\);[^}]*border-top-color:\s*var\(--nova-accent\);/);
    expect(stylesheet).toMatch(/nova-toggle\[checked\]\[busy\]::after\s*\{[^}]*border-top-color:\s*var\(--nova-on-accent\);/);
    expect(stylesheet).toMatch(/nova-checkbox\[busy\]\[checked\]::before\s*\{\s*background:\s*var\(--nova-accent-muted\);\s*\}/);
    expect(stylesheet).toMatch(/nova-checkbox\[busy\]\[checked\]::after\s*\{\s*content:\s*none;/);
  });
});

describe('nova-text-field', () => {
  it('shows a visible hover state for pointer and forced gallery hover', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-text-field:hover,\s*nova-text-field\.nova-hover\s*\{[^}]*background:\s*var\(--nova-bg-hover\)[^}]*border-color:\s*var\(--nova-border-strong\)/);
  });

  it('keeps the inner native input square so only the host controls the field radius', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-text-field input\s*\{[^}]*border-radius:\s*0;/);
  });

  it('renders color inputs as compact swatches', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-text-field\[type="color"\]\s*\{[^}]*width:\s*3rem/);
    expect(stylesheet).toMatch(/nova-text-field\[type="color"\] input::-webkit-color-swatch\s*\{[^}]*border:\s*0/);
  });

  describe('reveal', () => {
    const mountField = attributes => {
      const field = document.createElement('nova-text-field');
      field.setAttribute('type', 'password');
      field.setAttribute('value', 'hunter2');
      for (const [name, value] of Object.entries(attributes)) field.setAttribute(name, value);
      document.body.append(field);
      return field;
    };

    it('adds a button only to a password field with reveal', () => {
      expect(mountField({}).querySelector('.nova-reveal')).toBeNull();
      expect(mountField({ reveal: '', type: 'text' }).querySelector('.nova-reveal')).toBeNull();
      expect(mountField({ reveal: '', type: 'search' }).querySelector('.nova-search-clear')).not.toBeNull();
    });

    it('shows an eye button named by the app that toggles the inner input only', () => {
      const field = mountField({ reveal: '', 'reveal-label': 'Passwort anzeigen', 'hide-label': 'Passwort verbergen' });
      const input = field.querySelector('input');
      const button = field.querySelector('.nova-reveal');
      expect(button.tagName.toLowerCase()).toBe('button');
      expect(button.getAttribute('aria-label')).toBe('Passwort anzeigen');
      expect(button.title).toBe('Passwort anzeigen');
      expect(button.querySelectorAll('svg.nova-reveal-icon path').length).toBe(2);
      expect(input.type).toBe('password');
      expect(field.revealed).toBe(false);

      button.click();
      expect(input.type).toBe('text');
      expect(field.getAttribute('type')).toBe('password');
      expect(field.revealed).toBe(true);
      expect(button.getAttribute('aria-label')).toBe('Passwort verbergen');
      // The eye gains its slash while the text is showing.
      expect(button.querySelectorAll('path').length).toBe(3);

      button.click();
      expect(input.type).toBe('password');
      expect(button.getAttribute('aria-label')).toBe('Passwort anzeigen');
      expect(button.querySelectorAll('path').length).toBe(2);
    });

    it('falls back to English labels and follows the revealed property', () => {
      const field = mountField({ reveal: '' });
      const button = field.querySelector('.nova-reveal');
      expect(button.getAttribute('aria-label')).toBe('Show password');
      field.revealed = true;
      expect(field.querySelector('input').type).toBe('text');
      expect(button.getAttribute('aria-label')).toBe('Hide password');
      field.revealed = false;
      expect(field.querySelector('input').type).toBe('password');
    });

    it('follows later changes to the labels, the type, the switch and disabled', () => {
      const field = mountField({ reveal: '', 'reveal-label': 'Show' });
      const input = field.querySelector('input');
      const button = field.querySelector('.nova-reveal');
      field.setAttribute('reveal-label', 'Zeigen');
      expect(button.getAttribute('aria-label')).toBe('Zeigen');
      field.setAttribute('disabled', '');
      expect(button.disabled).toBe(true);
      field.removeAttribute('disabled');
      field.revealed = true;
      field.removeAttribute('reveal');
      expect(field.querySelector('.nova-reveal')).toBeNull();
      expect(input.type).toBe('password');
      expect(field.revealed).toBe(false);
      field.setAttribute('reveal', '');
      expect(field.querySelector('.nova-reveal')).not.toBeNull();
      field.setAttribute('type', 'search');
      expect(field.querySelector('.nova-reveal')).toBeNull();
    });

    it('keeps the field editable and its value intact across a reveal', () => {
      const field = mountField({ reveal: '', name: 'secret' });
      field.revealed = true;
      expect(field.value).toBe('hunter2');
      expect(field.querySelector('input').name).toBe('secret');
      expect(field.getAttribute('type')).toBe('password');
    });
  });

  it('is a text input wrapper that mirrors value both ways', () => {
    const [field] = mount('<nova-text-field placeholder="Display name">').children;
    const input = field.querySelector('input');
    expect(input).toBeTruthy();
    expect(input.getAttribute('type')).toBe('text');
    expect(input.getAttribute('placeholder')).toBe('Display name');

    field.value = 'Zoe';
    expect(input.value).toBe('Zoe');
    field.setAttribute('value', 'Ana');
    expect(input.value).toBe('Ana');
  });

  it('forwards focus and select to the inner input', () => {
    const [field] = mount('<nova-text-field value="query">').children;
    field.focus();
    expect(document.activeElement).toBe(field.querySelector('input'));
    field.select();
    // jsdom has no real selection, but the call must land on the input —
    // the host itself is not selectable.
    expect(field.selectionStart).toBeUndefined();
  });

  it('re-dispatches input and change from the host, with the host as target', () => {
    const [field] = mount('<nova-text-field>').children;
    const seen = [];
    document.body.addEventListener('input', event => seen.push(['input', event.target]));
    document.body.addEventListener('change', event => seen.push(['change', event.target]));
    const input = field.querySelector('input');
    input.value = 'x';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(seen).toEqual([['input', field], ['change', field]]);
  });

  it('mirrors type, disabled and invalid onto the inner input', () => {
    const [field] = mount('<nova-text-field type="password" value="1234" invalid disabled>').children;
    const input = field.querySelector('input');
    expect(input.getAttribute('type')).toBe('password');
    expect(input.disabled).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');

    field.removeAttribute('disabled');
    expect(input.disabled).toBe(false);
    field.invalid = false;
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });

  it('passes the numeric attributes through and keeps them mirrored', () => {
    const [field] = mount('<nova-text-field type="number" min="1" max="32" step="0.5" maxlength="6">').children;
    const input = field.querySelector('input');
    expect(input.getAttribute('min')).toBe('1');
    expect(input.getAttribute('max')).toBe('32');
    expect(input.getAttribute('step')).toBe('0.5');
    expect(input.getAttribute('maxlength')).toBe('6');
    field.setAttribute('min', '2');
    expect(input.getAttribute('min')).toBe('2');
  });

  it('forwards the date and time types to the inner input', () => {
    for (const type of ['date', 'time', 'datetime-local', 'month', 'week']) {
      const [field] = mount(`<nova-text-field type="${type}">`).children;
      expect(field.querySelector('input').getAttribute('type')).toBe(type);
      expect(field.querySelector('input').value).toBe('');
    }
    const [field] = mount('<nova-text-field type="date" value="2026-02-14">').children;
    expect(field.querySelector('input').getAttribute('value')).toBe('2026-02-14');
    field.setAttribute('type', 'week');
    expect(field.querySelector('input').getAttribute('type')).toBe('week');
  });
});

describe('nova-select', () => {
  it('ships the custom native-select popup styles in the kit', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-select select\s*\{[^}]*width:\s*100%/);
    expect(stylesheet).toMatch(/\.nova-select-popup\s*\{[^}]*background:\s*var\(--nova-bg-elevated\)/);
    expect(stylesheet).toMatch(/\.nova-select-option\s*\{[^}]*white-space:\s*nowrap/);
    expect(stylesheet).toMatch(/\.nova-select-option:hover,\s*\.nova-select-option\.active,\s*\.nova-select-option\.nova-hover\s*\{[^}]*background:\s*var\(--nova-accent-muted\)/);
    expect(stylesheet).toMatch(/\.nova-date-time-popup\s*\{[^}]*background:\s*var\(--nova-bg-elevated\)/);
    expect(stylesheet).toMatch(/\.nova-date-time-wheels \.nova-date-time-column\s*\{[^}]*background:\s*var\(--nova-bg-elevated\)/);
  });

  it('adopts option children into a native select', () => {
    const [select] = mount(
      '<nova-select><option value="15">15 minutes</option><option value="60">1 hour</option></nova-select>').children;
    const inner = select.querySelector('select');
    expect(inner).toBeTruthy();
    expect(inner.options.length).toBe(2);
    expect(inner.options[0].value).toBe('15');
    expect(inner.options[1].textContent).toBe('1 hour');
  });

  it('mirrors value and change, including options added later', async () => {
    const [select] = mount('<nova-select value="60"><option value="15">15</option></nova-select>').children;
    const inner = select.querySelector('select');
    const changes = vi.fn();
    document.body.addEventListener('change', changes);

    const option = document.createElement('option');
    option.value = '1440';
    option.textContent = '24 hours';
    select.append(option);
    // Adoption runs through a MutationObserver, which delivers on a
    // microtask; settle before reading.
    await settle();
    expect(inner.options.length).toBe(2);

    select.value = '1440';
    expect(inner.value).toBe('1440');
    inner.dispatchEvent(new Event('change', { bubbles: true }));
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0].target).toBe(select);
  });

  it('adopts options added after a move in the page', async () => {
    const [select] = mount('<nova-select value="b"><option value="a">A</option></nova-select>').children;
    const inner = select.querySelector('select');
    select.remove();
    document.body.append(select);
    select.append(new Option('B', 'b'));
    await settle();
    expect(inner.options.length).toBe(2);
    expect(inner.value).toBe('b');
    // Nothing is left outside the inner select.
    expect([...select.children].map(child => child.tagName)).toEqual(['SELECT']);
  });

  it('mirrors disabled onto the inner select', () => {
    const [select] = mount('<nova-select disabled><option value="60">1 hour</option></nova-select>').children;
    expect(select.querySelector('select').disabled).toBe(true);
    select.removeAttribute('disabled');
    expect(select.querySelector('select').disabled).toBe(false);
  });

  it('keeps the chosen option when disabled, name or required changes', () => {
    const [select] = mount('<nova-select name="unit"><option value="15">15 minutes</option><option value="60">1 hour</option></nova-select>').children;
    const inner = select.querySelector('select');
    select.value = '60';
    select.disabled = true;
    expect(inner.disabled).toBe(true);
    expect(select.value).toBe('60');
    select.disabled = false;
    select.required = true;
    select.name = 'other';
    expect(select.value).toBe('60');
    expect(inner.value).toBe('60');
  });

  it('applies a value written before its option exists', async () => {
    const [select] = mount('<nova-select value="60"><option value="15">15 minutes</option></nova-select>').children;
    expect(select.value).toBe('');
    const option = document.createElement('option');
    option.value = '60';
    option.textContent = '1 hour';
    select.append(option);
    await settle();
    expect(select.value).toBe('60');
    expect(select.querySelector('select').selectedOptions[0].textContent).toBe('1 hour');
  });

  it("mirrors the user's choice to the value attribute, so options added later keep it", async () => {
    const [select] = mount('<nova-select value="15"><option value="15">15 minutes</option><option value="60">1 hour</option></nova-select>').children;
    const inner = select.querySelector('select');
    inner.value = '60';
    inner.dispatchEvent(new Event('change', { bubbles: true }));
    expect(select.getAttribute('value')).toBe('60');
    const option = document.createElement('option');
    option.value = '1440';
    option.textContent = '24 hours';
    select.append(option);
    await settle();
    expect(inner.value).toBe('60');
  });
});

describe('nova-combobox', () => {
  it('hides source options and fixes a blurred popup to the viewport', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-combobox > option\s*\{\s*display:\s*none;\s*\}/);
    expect(stylesheet).toMatch(/nova-combobox \.nova-combobox-popup\s*\{[^}]*position:\s*fixed;/);
    expect(stylesheet).toMatch(/nova-combobox \.nova-combobox-popup\s*\{[^}]*backdrop-filter:\s*var\(--nova-blur\)/);
  });
});

describe('nova-toast', () => {
  it('uses the NovaUI blur token on the frosted toast surface', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-toast\s*\{[^}]*backdrop-filter:\s*var\(--nova-blur\)/);
  });

  it('runs the action once, then closes', () => {
    const toast = mount('<nova-toast action-label="Undo" duration="0">Deleted</nova-toast>').firstElementChild;
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    toast.addEventListener('action', onAction);
    toast.addEventListener('dismiss', onDismiss);
    toast.show();
    const button = toast.querySelector('.nova-toast-action');
    button.click();
    button.click();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(toast.isConnected).toBe(false);
  });

  it('holds the timer while an actionable toast has focus', () => {
    vi.useFakeTimers();
    try {
      const toast = mount('<nova-toast action-label="Undo" duration="100">Deleted</nova-toast>').firstElementChild;
      toast.show();
      toast.dispatchEvent(new Event('focusin', { bubbles: true }));
      vi.advanceTimersByTime(500);
      expect(toast.isConnected).toBe(true);
      toast.dispatchEvent(new Event('focusout', { bubbles: true }));
      vi.advanceTimersByTime(100);
      expect(toast.isConnected).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('nova-tooltip', () => {
  it('opens, closes and follows the window again after a move in the page', async () => {
    const host = mount('<div><button id="anchor">Hover me</button><nova-tooltip id="tip" for="anchor">Hint</nova-tooltip></div>');
    const anchor = host.querySelector('#anchor');
    const tip = host.querySelector('#tip');
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    anchor.focus();
    await settle();
    expect(tip.hasAttribute('open')).toBe(true);
    tip.remove();
    // Out of the page, a tip does not stay open for its next connection.
    expect(tip.hasAttribute('open')).toBe(false);
    document.body.append(tip);
    anchor.blur();
    anchor.focus();
    await settle();
    expect(tip.hasAttribute('open')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(tip.hasAttribute('open')).toBe(false);
    const places = vi.spyOn(tip, '__placeTooltip');
    anchor.blur();
    anchor.focus();
    await settle();
    expect(tip.hasAttribute('open')).toBe(true);
    places.mockClear();
    window.dispatchEvent(new Event('resize'));
    expect(places).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('scroll'));
    expect(places).toHaveBeenCalledTimes(2);
  });

  it('shows for keyboard focus and for a focus on its own, not for the focus of a pointer click', async () => {
    const host = mount('<button id="tip-anchor">Anchor</button><nova-tooltip for="tip-anchor">Tip</nova-tooltip>');
    const anchor = host.querySelector('#tip-anchor');
    const tip = host.querySelector('nova-tooltip');
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    anchor.focus();
    await settle();
    expect(tip.hasAttribute('open')).toBe(false);
    key(document, 'Tab');
    anchor.blur();
    anchor.focus();
    await settle();
    expect(tip.hasAttribute('open')).toBe(true);
    tip.hide();
    document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    tip.show();
    await settle();
    expect(tip.hasAttribute('open')).toBe(true);
  });

  it('releases its document keydown listener on disconnect', () => {
    const hide = vi.fn();
    const host = mount('<button id="tip-anchor">Anchor</button><nova-tooltip for="tip-anchor">Tip</nova-tooltip>');
    const tip = host.querySelector('nova-tooltip');
    tip.hide = hide;
    host.remove();
    // Closed once with the teardown, and not by anything that follows.
    expect(hide).toHaveBeenCalledTimes(1);
    key(document, 'Escape');
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('uses a viewport-fixed blurred surface', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-tooltip\s*\{[^}]*position:\s*fixed;/);
    expect(stylesheet).toMatch(/nova-tooltip\s*\{[^}]*backdrop-filter:\s*var\(--nova-blur\)/);
  });
});

describe('nova-stepper', () => {
  it('steps from the buttons, clamped to min and max', () => {
    const [stepper] = mount('<nova-stepper value="1" min="1" max="2" step="1">').children;
    const [, input] = stepper.querySelectorAll('button, input');
    expect(input.type).toBe('number');
    expect(input.getAttribute('min')).toBe('1');
    expect(input.getAttribute('max')).toBe('2');

    const plus = stepper.querySelectorAll('button')[1];
    plus.click();
    expect(stepper.value).toBe('2');
    plus.click();
    expect(stepper.value).toBe('2');
    stepper.querySelectorAll('button')[0].click();
    expect(stepper.value).toBe('1');
    stepper.querySelectorAll('button')[0].click();
    expect(stepper.value).toBe('1');
  });

  it('starts an empty field at min and never produces float garbage', () => {
    const [stepper] = mount('<nova-stepper min="1" max="32" step="0.5">').children;
    const plus = stepper.querySelectorAll('button')[1];
    plus.click();
    expect(stepper.value).toBe('1.5');
    expect(stepper.querySelector('input').value).toBe('1.5');

    const [decimal] = mount('<nova-stepper step="0.1">').children;
    const plusSmall = decimal.querySelectorAll('button')[1];
    plusSmall.click();
    plusSmall.click();
    plusSmall.click();
    expect(decimal.value).toBe('0.3');
  });

  it('announces one input and one change per bump, from the host', () => {
    const [stepper] = mount('<nova-stepper value="2" step="1">').children;
    const seen = [];
    document.body.addEventListener('input', event => seen.push(['input', event.target]));
    document.body.addEventListener('change', event => seen.push(['change', event.target]));
    stepper.querySelectorAll('button')[1].click();
    expect(seen).toEqual([['input', stepper], ['change', stepper]]);
    expect(stepper.getAttribute('value')).toBe('3');
  });

  it('does not step while disabled and mirrors invalid', () => {
    const [stepper] = mount('<nova-stepper disabled invalid value="2" step="1">').children;
    stepper.querySelectorAll('button')[1].click();
    expect(stepper.value).toBe('2');
    expect(stepper.querySelector('input').disabled).toBe(true);
    expect(stepper.querySelector('input').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('nova-field', () => {
  it('gives every field its own message id and follows a later id', () => {
    const host = mount('<nova-field label="A" hint="First hint"></nova-field><nova-field label="B" hint="Second hint"></nova-field>');
    const [first, second] = host.children;
    const firstMessage = first.querySelector('.nova-field-message').id;
    const secondMessage = second.querySelector('.nova-field-message').id;
    expect(firstMessage).not.toBe(secondMessage);
    expect(firstMessage).toMatch(/^nova-field-\d+-message$/);
    expect(document.getElementById(secondMessage).textContent).toBe('Second hint');
    second.id = 'later-field';
    expect(second.querySelector('.nova-field-message').id).toBe('later-field-message');
  });

  it('wraps the control in a label carrying the label attribute', () => {
    const [field] = mount('<nova-field label="Display name"><nova-text-field></nova-text-field></nova-field>').children;
    const label = field.querySelector('label');
    expect(label).toBeTruthy();
    expect(label.textContent).toContain('Display name');
    expect(label.querySelector('nova-text-field')).toBeTruthy();
    // Clicking the label text still leaves the control in place.
    label.click();
    expect(label.querySelector('nova-text-field')).toBeTruthy();
  });

  it('names and describes a switch on its host and keeps the hidden form checkbox out of it', () => {
    const [field] = mount('<nova-field id="fd" label="Wi-Fi" hint="Turn on"><nova-toggle name="wifi"></nova-toggle></nova-field>').children;
    const toggle = field.querySelector('nova-toggle');
    const hidden = field.querySelector('.nova-form-participant');
    expect(toggle.getAttribute('aria-labelledby')).toBe('fd-label');
    expect(toggle.getAttribute('aria-describedby')).toBe('fd-message');
    expect(hidden.hasAttribute('aria-describedby')).toBe(false);
    expect(field.querySelector('label').htmlFor).toBe('');
    field.setAttribute('error', 'No network');
    expect(toggle.getAttribute('aria-describedby')).toBe('fd-message');
    expect(toggle.hasAttribute('invalid')).toBe(false);
  });

  it('keeps the name an app gave a control in the field', () => {
    const [field] = mount('<nova-field id="fd" label="Wi-Fi" hint="How to connect"><nova-checkbox aria-label="Network"></nova-checkbox><nova-segmented aria-label="View"><nova-segment>One</nova-segment></nova-segmented></nova-field>').children;
    expect(field.querySelector('nova-checkbox').hasAttribute('aria-labelledby')).toBe(false);
    expect(field.querySelector('nova-segmented').hasAttribute('aria-labelledby')).toBe(false);
    expect(field.querySelector('nova-segmented').getAttribute('aria-describedby')).toBe('fd-message');
  });

  it('names and describes a choice group on its host', () => {
    const [field] = mount('<nova-field id="fd" label="View" hint="Pick one"><nova-segmented><nova-segment>One</nova-segment></nova-segmented></nova-field>').children;
    const group = field.querySelector('nova-segmented');
    expect(group.getAttribute('aria-labelledby')).toBe('fd-label');
    expect(group.getAttribute('aria-describedby')).toBe('fd-message');
    // A custom element cannot be the target of `for`.
    expect(field.querySelector('label').htmlFor).toBe('');
  });

  it('focuses and flips a switch in the field from a click on the label text', () => {
    const [field] = mount('<nova-field id="fd" label="Wi-Fi"><nova-toggle></nova-toggle></nova-field>').children;
    const toggle = field.querySelector('nova-toggle');
    const hidden = field.querySelector('.nova-form-participant');
    const hiddenFocus = vi.spyOn(hidden, 'focus');
    const changes = vi.fn();
    toggle.addEventListener('change', changes);
    field.querySelector('label').click();
    expect(hiddenFocus).not.toHaveBeenCalled();
    expect(changes).toHaveBeenCalledTimes(1);
    expect(toggle.checked).toBe(true);
    expect(hidden.checked).toBe(true);
    expect(document.activeElement).toBe(toggle);
    // A click on the control itself is its own.
    toggle.click();
    expect(changes).toHaveBeenCalledTimes(2);
    expect(toggle.checked).toBe(false);
  });

  it('updates the label text without touching the control', () => {
    const [field] = mount('<nova-field label="Before"><input></nova-field>').children;
    field.setAttribute('label', 'After');
    const label = field.querySelector('label');
    expect(label.textContent).toContain('After');
    expect(label.querySelector('input')).toBeTruthy();
  });
});

describe('nova-slider', () => {
  it('fills the track of a slider without min and max', () => {
    const [slider] = mount('<nova-slider></nova-slider>').children;
    expect(slider.value).toBe('50');
    expect(slider.style.getPropertyValue('--nova-slider-progress')).toBe('50%');
  });

  it('wraps a native range input with the app attributes', () => {
    const [slider] = mount('<nova-slider value="0.5" min="0" max="1" step="0.02">').children;
    const input = slider.querySelector('input');
    expect(input.type).toBe('range');
    expect(input.getAttribute('min')).toBe('0');
    expect(input.getAttribute('max')).toBe('1');
    expect(input.getAttribute('step')).toBe('0.02');
    expect(input.value).toBe('0.5');
  });

  it('re-dispatches input from the host and keeps the track in sync', () => {
    const [slider] = mount('<nova-slider value="0" min="0" max="100">').children;
    const seen = [];
    document.body.addEventListener('input', event => seen.push(['input', event.target]));
    const input = slider.querySelector('input');
    input.value = '40';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(seen).toEqual([['input', slider]]);
    expect(slider.getAttribute('value')).toBe('40');
    expect(slider.style.getPropertyValue('--nova-slider-progress')).toBe('40%');
    expect(slider.querySelector('input').style.getPropertyValue('--nova-slider-progress')).toBe('');
  });

  it('an app listening on the host hears exactly one input per drag', () => {
    // The inner journey is swallowed with stopImmediatePropagation, not
    // stopPropagation — same-node listeners must not see the original event
    // on top of the re-dispatch, or every drag applies twice.
    const [slider] = mount('<nova-slider value="0" min="0" max="100">').children;
    const seen = [];
    slider.addEventListener('input', event => seen.push(event));
    const input = slider.querySelector('input');
    input.value = '40';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(seen).toHaveLength(1);
    expect(seen[0].target).toBe(slider);
  });

  it('keeps the track in sync when the host value is set programmatically', () => {
    // The tray's per-user volume restore writes .value directly — the fill
    // must follow it the same way a user drag does.
    const [slider] = mount('<nova-slider value="10" min="0" max="100">').children;
    slider.value = '42';
    expect(slider.querySelector('input').value).toBe('42');
    expect(slider.style.getPropertyValue('--nova-slider-progress')).toBe('42%');
  });

  it('clears the progress only when min and max leave the value meaningless', () => {
    const [slider] = mount('<nova-slider value="40" min="0" max="100">').children;
    // Without the attributes a native range spans 0 to 100, so the fill stays.
    slider.removeAttribute('max');
    expect(slider.style.getPropertyValue('--nova-slider-progress')).toBe('40%');
    slider.setAttribute('min', '200');
    expect(slider.style.getPropertyValue('--nova-slider-progress')).toBe('');
  });

  it('mirrors disabled onto the inner input', () => {
    const [slider] = mount('<nova-slider disabled value="40">').children;
    expect(slider.querySelector('input').disabled).toBe(true);
    slider.removeAttribute('disabled');
    expect(slider.querySelector('input').disabled).toBe(false);
  });
});

describe('nova-empty-state', () => {
  it('renders heading and hint ahead of the slotted actions', () => {
    const [state] = mount(
      '<nova-empty-state heading="No results" hint="Try again."><nova-button>Clear</nova-button></nova-empty-state>').children;
    expect(state.querySelector('.nova-title').textContent).toBe('No results');
    expect(state.querySelector('.nova-caption').textContent).toBe('Try again.');
    expect(state.querySelector('.nova-caption').nextElementSibling.tagName).toBe('NOVA-BUTTON');
  });

  it('updates the texts without touching the actions', () => {
    const [state] = mount('<nova-empty-state heading="Before" hint="Hint"><input></nova-empty-state>').children;
    state.setAttribute('heading', 'After');
    state.setAttribute('hint', 'New hint');
    expect(state.querySelector('.nova-title').textContent).toBe('After');
    expect(state.querySelector('.nova-caption').textContent).toBe('New hint');
    expect(state.querySelector('input')).toBeTruthy();
  });
});

describe('nova-banner', () => {
  it('adds and removes the dismiss button with the attribute', () => {
    const [banner] = mount('<nova-banner dismissible>Storage is almost full.</nova-banner>').children;
    const close = banner.querySelector('button[data-nova-dismiss]');
    expect(close.getAttribute('aria-label')).toBe('Dismiss');
    expect(banner.textContent).toContain('Storage is almost full.');

    banner.removeAttribute('dismissible');
    expect(banner.querySelector('button[data-nova-dismiss]')).toBeNull();
    banner.setAttribute('dismissible', '');
    expect(banner.querySelector('button[data-nova-dismiss]')).toBeTruthy();
  });

  it('dispatches dismiss and honours a custom label', () => {
    const [banner] = mount('<nova-banner dismissible dismiss-label="Schließen">Text</nova-banner>').children;
    const dismissed = vi.fn();
    banner.addEventListener('dismiss', dismissed);
    banner.querySelector('button[data-nova-dismiss]').click();
    expect(dismissed).toHaveBeenCalledTimes(1);
    expect(banner.querySelector('button[data-nova-dismiss]').getAttribute('aria-label')).toBe('Schließen');
    banner.setAttribute('dismiss-label', 'Fermer');
    expect(banner.querySelector('button[data-nova-dismiss]').getAttribute('aria-label')).toBe('Fermer');
  });
});

describe('nova-breadcrumb and nova-crumb', () => {
  it('becomes a link when current is removed after connection', () => {
    const [crumb] = mount('<nova-crumb current>Here</nova-crumb>').children;
    expect(crumb.hasAttribute('tabindex')).toBe(false);
    crumb.removeAttribute('current');
    expect(crumb.getAttribute('role')).toBe('link');
    expect(crumb.getAttribute('tabindex')).toBe('0');
    expect(crumb.hasAttribute('aria-current')).toBe(false);
    const chosen = vi.fn();
    crumb.addEventListener('select', chosen);
    crumb.click();
    expect(chosen).toHaveBeenCalledTimes(1);
    // And the current page leaves the Tab order again.
    crumb.setAttribute('current', '');
    expect(crumb.getAttribute('aria-current')).toBe('page');
    expect(crumb.getAttribute('tabindex')).toBe('-1');
  });

  const crumbMarkup = `
    <nova-breadcrumb aria-label="Current folder">
      <nova-crumb value="/home">Home</nova-crumb>
      <nova-crumb value="/home/z">z</nova-crumb>
      <nova-crumb value="/home/z/Documents" current>Documents</nova-crumb>
    </nova-breadcrumb>`;

  it('keeps the focus ring outside the crumb text', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8');
    expect(stylesheet).toMatch(
      /nova-crumb:focus-visible,\s*nova-crumb\.nova-focus\s*\{[^}]*outline-offset:\s*var\(--nova-focus-ring-offset\)/,
    );
  });

  it('is a navigation whose current crumb is announced but inert', () => {
    const crumbs = mount(crumbMarkup).querySelectorAll('nova-crumb');
    expect(crumbs[0].closest('nova-breadcrumb').getAttribute('role')).toBe('navigation');
    expect(crumbs[2].getAttribute('aria-current')).toBe('page');

    const picked = vi.fn();
    document.body.addEventListener('select', picked);
    crumbs[2].click();
    expect(picked).not.toHaveBeenCalled();
  });

  it('dispatches select with the value on click and Enter', () => {
    const crumbs = mount(crumbMarkup).querySelectorAll('nova-crumb');
    const picked = vi.fn();
    document.body.addEventListener('select', picked);
    crumbs[1].click();
    expect(picked).toHaveBeenCalledTimes(1);
    expect(picked.mock.calls[0][0].detail.value).toBe('/home/z');
    key(crumbs[0], 'Enter');
    expect(picked).toHaveBeenCalledTimes(2);
    expect(picked.mock.calls[1][0].detail.value).toBe('/home');
  });

  it('falls back to text content when no value attribute exists', () => {
    const [crumb] = mount('<nova-crumb>Library</nova-crumb>').children;
    expect(crumb.value).toBe('Library');
    const picked = vi.fn();
    crumb.addEventListener('select', picked);
    crumb.click();
    expect(picked.mock.calls[0][0].detail.value).toBe('Library');
  });
});

describe('nova-sheet', () => {
  function sheetMarkup(open) {
    return `<nova-sheet heading="Open file"${open ? ' open' : ''}><div class="nova-caption">Body</div></nova-sheet>`;
  }

  it('is a modal dialog panel inside the overlay', () => {
    const [sheet] = mount(sheetMarkup(true)).children;
    const panel = sheet.querySelector('.nova-sheet-panel');
    expect(sheet.getAttribute('open')).toBe('');
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.getAttribute('aria-label')).toBe('Open file');
    expect(panel.textContent).toContain('Body');
  });

  it('blurs what is behind sheet and popover panels but leaves the page behind the overlay sharp', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const body = selector => css.match(new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^{]*\\{([^}]*)\\}`))?.[1] ?? '';
    expect(css).toMatch(/--nova-blur:\s*blur\(/);
    expect(body('.nova-sheet-panel,\n.nova-modal-panel')).toMatch(/backdrop-filter:\s*var\(--nova-blur\)/);
    expect(body('nova-sheet')).not.toMatch(/backdrop-filter/);
    expect(body('nova-popover[popover]')).toMatch(/backdrop-filter:\s*var\(--nova-blur\)/);
  });

  it('dispatches close from Escape, the backdrop and the close button', () => {
    const [sheet] = mount(sheetMarkup(true)).children;
    const closed = vi.fn();
    sheet.addEventListener('close', closed);
    const panel = sheet.querySelector('.nova-sheet-panel');

    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(1);
    sheet.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(2);
    sheet.querySelector('.nova-sheet-header button').click();
    expect(closed).toHaveBeenCalledTimes(3);
    // A click inside the panel is not a backdrop click.
    panel.querySelector('.nova-caption').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(3);
  });

  it('takes focus onto the panel when opened', () => {
    const [sheet] = mount(sheetMarkup(true)).children;
    expect(document.activeElement).toBe(sheet.querySelector('.nova-sheet-panel'));
  });

  it('gives the focus back to the element that had it when the sheet opened', () => {
    const host = mount('<button id="share">Share</button><nova-sheet heading="Share"></nova-sheet>');
    const opener = host.querySelector('#share');
    const sheet = host.querySelector('nova-sheet');
    opener.focus();
    sheet.open = true;
    expect(document.activeElement).toBe(sheet.querySelector('.nova-sheet-panel'));
    sheet.open = false;
    expect(document.activeElement).toBe(opener);
  });

  it('leaves the focus where the app has put it when the sheet closes', () => {
    const host = mount('<button id="share">Share</button><nova-sheet heading="Share"></nova-sheet><input id="elsewhere">');
    const sheet = host.querySelector('nova-sheet');
    host.querySelector('#share').focus();
    sheet.open = true;
    const elsewhere = host.querySelector('#elsewhere');
    elsewhere.focus();
    sheet.open = false;
    expect(document.activeElement).toBe(elsewhere);
  });

  it('returns the focus when it leaves the page while open, and keeps the opener across a move', () => {
    const host = mount('<button id="share">Share</button><nova-sheet heading="Share"></nova-sheet>');
    const opener = host.querySelector('#share');
    const sheet = host.querySelector('nova-sheet');
    opener.focus();
    sheet.open = true;

    // Moved: out of the page and back.
    sheet.remove();
    expect(document.activeElement).toBe(opener);
    host.append(sheet);
    expect(document.activeElement).toBe(sheet.querySelector('.nova-sheet-panel'));
    sheet.open = false;
    expect(document.activeElement).toBe(opener);

    // Removed for good.
    sheet.open = true;
    sheet.remove();
    expect(document.activeElement).toBe(opener);
  });

  it('leaves the focus alone when there is no element to return it to', () => {
    document.activeElement?.blur?.();
    const host = mount('<button id="gone">Gone</button><nova-sheet heading="Share"></nova-sheet><input id="untouched">');
    const opener = host.querySelector('#gone');
    const sheet = host.querySelector('nova-sheet');
    sheet.open = true;
    sheet.open = false;
    expect(document.activeElement).not.toBe(host.querySelector('#untouched'));

    opener.focus();
    sheet.open = true;
    opener.remove();
    sheet.open = false;
    expect(document.activeElement).not.toBe(host.querySelector('#untouched'));
    expect(sheet.__opener).toBeNull();
  });

  it('traps Tab between the panel and its focusable controls', () => {
    const [sheet] = mount(`<nova-sheet heading="Open file" open><button>Action</button></nova-sheet>`).children;
    const panel = sheet.querySelector('.nova-sheet-panel');
    const close = panel.querySelector('button[data-nova-dismiss]');
    const action = panel.querySelector('button:not([data-nova-dismiss])');
    action.focus();
    action.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Tab', bubbles: true, cancelable: true,
    }));
    expect(document.activeElement).toBe(close);
    close.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Tab', shiftKey: true, bubbles: true, cancelable: true,
    }));
    expect(document.activeElement).toBe(action);
  });

  it('does not count a hidden control as the last Tab stop', () => {
    const [sheet] = mount(`<nova-sheet heading="Open file" open><button id="visible">Visible</button><button id="hidden" style="display:none">Hidden</button></nova-sheet>`).children;
    const panel = sheet.querySelector('.nova-sheet-panel');
    // Stand in for layout: the panel is on screen, the hidden button is not.
    panel.getClientRects = () => [{}];
    for (const button of panel.querySelectorAll('button')) button.getClientRects = () => [{}];
    panel.querySelector('#hidden').getClientRects = () => [];
    const close = panel.querySelector('button[data-nova-dismiss]');
    const visible = panel.querySelector('#visible');
    visible.focus();
    visible.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(close);
    close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(visible);
  });
});

describe('nova-tabs and nova-tab', () => {
  const tabMarkup = `
    <nova-tabs aria-label="Views">
      <nova-tab value="open">Open tabs</nova-tab>
      <nova-tab value="saved" selected>Saved</nova-tab>
      <nova-tab value="history">History</nova-tab>
      <nova-tab value="synced" disabled>Synced</nova-tab>
    </nova-tabs>`;

  it('is a tablist whose selected tab is announced', () => {
    const tabs = mount(tabMarkup).querySelectorAll('nova-tab');
    expect(tabs[0].closest('nova-tabs').getAttribute('role')).toBe('tablist');
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');
  });

  it('moves the tab stop with the arrow keys, like the lists do', () => {
    const tabs = mount(tabMarkup).querySelectorAll('nova-tab');
    const picked = vi.fn();
    document.body.addEventListener('select', picked);
    tabs[0].click();
    expect(tabs[0].hasAttribute('selected')).toBe(true);
    expect(tabs[1].hasAttribute('selected')).toBe(false);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(picked).toHaveBeenCalledTimes(1);
    expect(picked.mock.calls[0][0].detail.value).toBe('open');
    key(tabs[0], 'ArrowRight');
    expect(tabs[1].getAttribute('tabindex')).toBe('0');
    expect(picked).toHaveBeenCalledTimes(1);
  });

  it('ignores clicks on a selected or disabled tab', () => {
    const tabs = mount(tabMarkup).querySelectorAll('nova-tab');
    const picked = vi.fn();
    document.body.addEventListener('select', picked);
    tabs[1].click();
    tabs[3].click();
    expect(picked).not.toHaveBeenCalled();
  });
});

describe('nova-disclosure', () => {
  it('toggles the body from the header and follows with aria-expanded', () => {
    const [disclosure] = mount(
      '<nova-disclosure heading="App permissions" open><div class="nova-caption">Rows</div></nova-disclosure>').children;
    const header = disclosure.querySelector('.nova-disclosure-header');
    const body = disclosure.querySelector('.nova-disclosure-body');
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(disclosure.querySelector('.nova-caption')).toBeTruthy();

    const toggled = vi.fn();
    disclosure.addEventListener('toggle', toggled);
    header.click();
    expect(toggled).toHaveBeenCalledTimes(1);
    expect(toggled.mock.calls[0][0].detail.open).toBe(false);
    expect(disclosure.hasAttribute('open')).toBe(false);
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(body.style.display).toBe('none');
    header.click();
    expect(toggled.mock.calls[1][0].detail.open).toBe(true);
    expect(disclosure.querySelector('.nova-caption')).toBeTruthy();
  });
});

describe('nova-nav and nova-nav-item (experimental)', () => {
  const navMarkup = `
    <nova-nav aria-label="Primary">
      <nova-nav-item value="home">Home</nova-nav-item>
      <nova-nav-item value="library" selected>Library</nova-nav-item>
      <nova-nav-item value="admin" disabled>Admin</nova-nav-item>
    </nova-nav>`;

  it('is a navigation whose active item is announced but inert', () => {
    const items = mount(navMarkup).querySelectorAll('nova-nav-item');
    expect(items[0].closest('nova-nav').getAttribute('role')).toBe('navigation');
    expect(items[1].getAttribute('aria-current')).toBe('page');

    const picked = vi.fn();
    document.body.addEventListener('select', picked);
    items[1].click();
    items[2].click();
    expect(picked).not.toHaveBeenCalled();
  });

  it('moves the active item exclusively and announces the value', () => {
    const items = mount(navMarkup).querySelectorAll('nova-nav-item');
    const picked = vi.fn();
    document.body.addEventListener('select', picked);
    items[0].click();
    expect(items[0].hasAttribute('selected')).toBe(true);
    expect(items[0].getAttribute('aria-current')).toBe('page');
    expect(items[1].hasAttribute('selected')).toBe(false);
    expect(items[1].getAttribute('aria-current')).toBeNull();
    expect(picked).toHaveBeenCalledTimes(1);
    expect(picked.mock.calls[0][0].detail.value).toBe('home');

    items[1].click();
    expect(items[1].hasAttribute('selected')).toBe(true);
    expect(items[0].hasAttribute('selected')).toBe(false);
    expect(picked).toHaveBeenCalledTimes(2);
    expect(picked.mock.calls[1][0].detail.value).toBe('library');
  });
});

describe('nova-modal (experimental)', () => {
  function modalMarkup(open) {
    return `<nova-modal heading="Confirm"${open ? ' open' : ''}><div class="nova-caption">Body</div></nova-modal>`;
  }

  it('hides the panel while the modal is closed', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8');
    expect(stylesheet).toMatch(/nova-modal:not\(\[open\]\)\s*>\s*\.nova-modal-panel\s*\{\s*display:\s*none\s*;?\s*\}/);
  });

  it('is a dialog panel inside the element with the heading announced', () => {
    const [modal] = mount(modalMarkup(true)).children;
    const dialog = modal.querySelector('dialog');
    expect(modal.getAttribute('open')).toBe('');
    expect(dialog.className).toBe('nova-modal-panel');
    expect(dialog.getAttribute('aria-label')).toBe('Confirm');
    expect(dialog.textContent).toContain('Body');
    expect(dialog.querySelector('button[data-nova-dismiss]').getAttribute('aria-label')).toBe('Close');
  });

  it('dispatches close from Escape, the backdrop and the close button', () => {
    const [modal] = mount(modalMarkup(true)).children;
    const closed = vi.fn();
    modal.addEventListener('close', closed);
    const dialog = modal.querySelector('dialog');

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(closed).toHaveBeenCalledTimes(1);
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(2);
    modal.querySelector('.nova-sheet-header button').click();
    expect(closed).toHaveBeenCalledTimes(3);
    // A click inside the panel is not a backdrop click.
    dialog.querySelector('.nova-caption').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(3);
  });

  it('does not treat a click on the panel padding as a backdrop click', () => {
    const [modal] = mount(modalMarkup(true)).children;
    const dialog = modal.querySelector('dialog');
    dialog.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 400, width: 400, height: 300 });
    const closed = vi.fn();
    modal.addEventListener('close', closed);
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 104, clientY: 104 }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 480, clientY: 380 }));
    expect(closed).not.toHaveBeenCalled();
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 250 }));
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('does not report a close for a modal closed and reopened in one tick', async () => {
    const [modal] = mount(modalMarkup(false)).children;
    const closed = vi.fn();
    modal.addEventListener('close', closed);
    modal.open = true;
    modal.open = false;
    modal.open = true;
    // The dialog's own close event is queued, not fired at once.
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(closed).not.toHaveBeenCalled();
    expect(modal.open).toBe(true);
  });

  it('closes the dialog once when the app honours close by clearing open', () => {
    const [modal] = mount(modalMarkup(true)).children;
    const dialog = modal.querySelector('dialog');
    const closed = vi.fn();
    modal.addEventListener('close', () => {
      closed();
      modal.removeAttribute('open');
    });
    modal.querySelector('.nova-sheet-header button').click();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(modal.hasAttribute('open')).toBe(false);
    expect(dialog.open).toBe(false);
  });
});

describe('NovaUI.createNovaPopover (experimental)', () => {
  it('falls back to the other side when the anchor is near an edge', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8');
    expect(stylesheet).toMatch(/nova-popover\[popover\]\s*\{[^}]*position-try-fallbacks:\s*flip-block, flip-inline, flip-block flip-inline;/);
  });

  function anchoredPopover(placement) {
    const anchor = document.createElement('nova-button');
    document.body.append(anchor);
    const controls = NovaUI.createNovaPopover(anchor, { content: 'Body', placement });
    return { anchor, controls };
  }

  it('wires an anchor-positioning pair and the native popover attribute', () => {
    const { anchor, controls } = anchoredPopover('top');
    const popover = controls.element;
    document.body.append(popover);
    expect(popover.tagName).toBe('NOVA-POPOVER');
    expect(popover.getAttribute('popover')).toBe('');
    const ident = anchor.style.getPropertyValue('anchor-name');
    expect(ident).toMatch(/^--nova-popover-anchor-\d+$/);
    expect(popover.style.getPropertyValue('position-anchor')).toBe(ident);
    expect(popover.style.getPropertyValue('position-area')).toBe('top');
    expect(popover.textContent).toBe('Body');
    popover.remove();
    anchor.remove();
  });

  it('shows, hides and toggles through the API or the attribute fallback', () => {
    const { anchor, controls } = anchoredPopover('bottom');
    const popover = controls.element;
    const isOpen = () => popover.matches(':popover-open') || popover.hasAttribute('open');

    controls.show();
    expect(isOpen()).toBe(true);
    controls.hide();
    expect(isOpen()).toBe(false);
    controls.toggle();
    expect(isOpen()).toBe(true);

    controls.destroy();
    expect(popover.isConnected).toBe(false);
    expect(anchor.style.getPropertyValue('anchor-name')).toBe('');
    anchor.remove();
  });

  it('closes on page scroll but stays open while its content scrolls', () => {
    const { anchor, controls } = anchoredPopover('bottom');
    document.body.append(controls.element);
    controls.show();
    controls.element.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(controls.element.matches(':popover-open') || controls.element.hasAttribute('open')).toBe(true);

    document.dispatchEvent(new Event('scroll'));

    expect(controls.element.matches(':popover-open') || controls.element.hasAttribute('open')).toBe(false);
    controls.destroy();
    anchor.remove();
  });

  it('rejects a missing anchor', () => {
    expect(() => NovaUI.createNovaPopover(null)).toThrow(TypeError);
  });
});

describe('NovaUI.createNovaContextMenu (experimental)', () => {
  it('keeps the menu on screen when opened near the right and bottom edges', () => {
    const target = document.createElement('div');
    document.body.append(target);
    const controls = NovaUI.createNovaContextMenu(target, [{ label: 'Open', action: () => {} }]);
    const menu = controls.element;
    menu.getBoundingClientRect = () => ({ right: 760, bottom: 590, width: 160, height: 90, left: 600, top: 500 });
    window.innerWidth = 700;
    window.innerHeight = 560;
    try {
      // Opened a little up and left of the pointer so that the pointer ends
      // up inside the rounded menu box (2px here, where jsdom gives the
      // popover no border radius); flipped to stay on screen, the box still
      // overlaps the pointer by as much on each flipped side.
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 600, clientY: 500 }));
      expect(menu.style.left).toBe('442px');
      expect(menu.style.top).toBe('412px');
    } finally {
      window.innerWidth = 1024;
      window.innerHeight = 768;
    }
  });

  it('puts the menu box under the pointer so that a released right button lands inside it', () => {
    const host = menuHost();
    const controls = NovaUI.createNovaContextMenu(host, [{ label: 'Open' }]);
    document.body.append(controls.element);
    host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 80 }));
    // The stylesheet gives a popover a margin as its gap to an anchor, and
    // its rounded corner leaves the exact corner outside the box. The
    // pointer is this menu's anchor: outside the box, the browser's light
    // dismiss on the release of the button closes the menu it just opened
    // (Chromium fires contextmenu on mousedown on Linux and macOS).
    expect(controls.element.style.margin).toBe('0px');
    // jsdom gives the popover no border radius, so the inset is 2px.
    expect(controls.element.style.left).toBe('118px');
    expect(controls.element.style.top).toBe('78px');
  });

  it('scrolls a menu taller than the viewport and keeps it on screen when it opens upwards', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8');
    expect(stylesheet).toMatch(/nova-popover\[popover\]\.nova-context-menu\s*\{[^}]*max-height:[^}]*overflow-y:\s*auto/);
    const host = menuHost();
    const controls = NovaUI.createNovaContextMenu(host, menuItems().items);
    const menu = controls.element;
    host.append(menu);
    // The stylesheet caps the menu at the viewport height minus its margin.
    menu.getBoundingClientRect = () => ({ right: 300, bottom: 1177, width: 160, height: 584, left: 100, top: 593 });
    window.innerHeight = 600;
    try {
      host.dispatchEvent(new MouseEvent('contextmenu', { clientX: 100, clientY: 595, bubbles: true, cancelable: true }));
      expect(menu.classList.contains('nova-context-menu')).toBe(true);
      // (595 + 2 of the inset - 584, see the test above for the inset)
      expect(menu.style.top).toBe('13px');
    } finally {
      window.innerHeight = 768;
      controls.destroy();
      host.remove();
    }
  });

  function menuHost() {
    const host = document.createElement('div');
    document.body.append(host);
    return host;
  }

  function menuItems() {
    const done = vi.fn();
    return {
      done,
      items: [
        { label: 'Open', action: done },
        'separator',
        { label: 'Remove', disabled: true },
      ],
    };
  }

  it('builds a fresh menu from a function on each right-click', () => {
    const host = menuHost();
    let entries = [{ label: 'First' }];
    const controls = NovaUI.createNovaContextMenu(host, () => entries);
    const rightClick = () => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      host.dispatchEvent(event);
      return event;
    };
    try {
      expect(controls.element).toBeNull();
      rightClick();
      const first = controls.element;
      expect(first.isConnected).toBe(true);
      entries = [{ label: 'Second' }];
      rightClick();
      expect(first.isConnected).toBe(false);
      expect(controls.element.textContent).toBe('Second');
      entries = [];
      expect(rightClick().defaultPrevented).toBe(false);
      expect(controls.element).toBeNull();
    } finally {
      controls.destroy();
      host.remove();
    }
  });

  it('opens at the pointer with the kit menu primitives', () => {
    const host = menuHost();
    const { done, items } = menuItems();
    const controls = NovaUI.createNovaContextMenu(host, items);
    host.append(controls.element);
    try {
      host.dispatchEvent(new MouseEvent('contextmenu', { clientX: 40, clientY: 60, bubbles: true, cancelable: true }));
      const menu = controls.element;
      expect(menu.tagName).toBe('NOVA-POPOVER');
      expect(menu.getAttribute('role')).toBe('menu');
      // The menu's corner sits a little up and left of the pointer.
      expect(menu.style.getPropertyValue('left')).toBe('38px');
      expect(menu.style.getPropertyValue('top')).toBe('58px');
      const entries = [...menu.querySelectorAll('nova-list-item')];
      expect(entries.map(entry => entry.textContent)).toEqual(['Open', 'Remove']);
      expect(entries[0].getAttribute('role')).toBe('menuitem');
      expect(entries[0].hasAttribute('selected')).toBe(false);
      expect(entries[1].hasAttribute('disabled')).toBe(true);
      expect(menu.querySelector('.nova-menu-separator')).toBeTruthy();

      entries[0].click();
      expect(done).toHaveBeenCalledTimes(1);
      expect(isPopoverOpen(menu)).toBe(false);
      expect(entries[0].hasAttribute('selected')).toBe(false);
    } finally {
      controls.destroy();
      host.remove();
    }
  });

  describe('nova-menu', () => {
    it('positions the popup in the viewport instead of clipping inside overflow', () => {
      const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css).toMatch(/\.nova-menu-popup\s*\{[^}]*position:\s*fixed;/);
      expect(css).toMatch(/\.nova-menu-popup\s*\{[^}]*backdrop-filter:\s*var\(--nova-blur\)/);
      expect(css).toMatch(/\.nova-menu-item\s*\{[^}]*box-sizing:\s*border-box;/);
      expect(css).toMatch(/\.nova-menu-item\s*\{[^}]*border-radius:\s*var\(--nova-r-control\)/);
    });

    it('styles the trigger like a NovaUI button', () => {
      const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css).toMatch(
        /\.nova-menu-trigger\s*\{[^}]*border:\s*var\(--nova-border-width\) solid var\(--nova-border\)[^}]*background:\s*var\(--nova-bg-elevated\)/,
      );
      expect(css).toMatch(/\.nova-menu-trigger\s*\{[^}]*appearance:\s*none;/);
    });

    it('reports the popup state on the trigger button', () => {
      const host = document.createElement('div');
      host.innerHTML = '<nova-menu label="Actions"><nova-menu-item value="open">Open</nova-menu-item></nova-menu>';
      document.body.append(host);
      const menu = host.querySelector('nova-menu');
      const trigger = menu.querySelector('.nova-menu-trigger');
      // aria-haspopup and aria-expanded belong to the button that opens the
      // popup; neither is allowed on the host's group role.
      expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
      expect(trigger.getAttribute('aria-controls')).toBe(menu.querySelector('.nova-menu-popup').id);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(menu.hasAttribute('aria-expanded')).toBe(false);
      menu.show();
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      menu.hide();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      host.remove();
    });

    it('gives menus without an id distinct popup ids', () => {
      const host = document.createElement('div');
      host.innerHTML = '<nova-menu label="A"><nova-menu-item value="a">A</nova-menu-item></nova-menu>'
        + '<nova-menu label="B"><nova-menu-item value="b">B</nova-menu-item></nova-menu>';
      document.body.append(host);
      const ids = [...host.querySelectorAll('.nova-menu-popup')].map(popup => popup.id);
      expect(ids[0]).toBeTruthy();
      expect(ids[0]).not.toBe(ids[1]);
      host.remove();
    });

    it('returns the focus to the trigger when a scroll dismisses it', () => {
      const host = document.createElement('div');
      host.innerHTML = '<nova-menu label="Actions"><nova-menu-item value="open">Open</nova-menu-item></nova-menu>';
      document.body.append(host);
      const menu = host.querySelector('nova-menu');
      menu.show();
      expect(document.activeElement?.classList.contains('nova-menu-item')).toBe(true);
      host.dispatchEvent(new Event('scroll', { bubbles: true }));
      expect(menu.open).toBe(false);
      expect(document.activeElement).toBe(menu.querySelector('.nova-menu-trigger'));
      host.remove();
    });

    it('follows a menu item disabled or enabled after connecting', () => {
      const host = document.createElement('div');
      host.innerHTML = '<nova-menu label="Actions"><nova-menu-item value="undo">Undo</nova-menu-item></nova-menu>';
      document.body.append(host);
      const menu = host.querySelector('nova-menu');
      const item = host.querySelector('nova-menu-item');
      const mirror = () => menu.querySelector('.nova-menu-item');
      expect(mirror().hasAttribute('aria-disabled')).toBe(false);
      item.setAttribute('disabled', '');
      expect(mirror().getAttribute('aria-disabled')).toBe('true');
      expect(mirror().classList.contains('nova-menu-item-disabled')).toBe(true);
      item.removeAttribute('disabled');
      expect(mirror().hasAttribute('aria-disabled')).toBe(false);
      expect(mirror().classList.contains('nova-menu-item-disabled')).toBe(false);
      host.remove();
    });

    it('renders menu items added after connecting', () => {
      const host = document.createElement('div');
      host.innerHTML = '<nova-menu label="Actions"><nova-menu-item value="open">Open</nova-menu-item></nova-menu>';
      document.body.append(host);
      const menu = host.querySelector('nova-menu');
      const late = document.createElement('nova-menu-item');
      late.setAttribute('value', 'late');
      late.textContent = 'Late';
      menu.append(late);
      return new Promise(resolve => setTimeout(resolve, 0)).then(() => {
        expect([...menu.querySelectorAll('.nova-menu-item')].map(node => node.dataset.value)).toEqual(['open', 'late']);
        host.remove();
      });
    });

    it('dismisses on outside click without stealing focus from the clicked target', () => {
      const host = document.createElement('div');
      host.innerHTML = `
        <nova-menu label="Actions">
          <nova-menu-item value="open">Open</nova-menu-item>
        </nova-menu>
        <button id="outside">Outside</button>
      `;
      document.body.append(host);
      const menu = host.querySelector('nova-menu');
      const outside = host.querySelector('#outside');
      menu.show();
      expect(menu.open).toBe(true);

      outside.focus();
      outside.click();
      expect(menu.open).toBe(false);
      expect(document.activeElement).toBe(outside);
    });

    it('dismisses on scroll and restores global listeners after reconnecting', () => {
      const host = document.createElement('div');
      host.innerHTML = '<nova-menu label="Actions"><nova-menu-item value="open">Open</nova-menu-item></nova-menu>';
      const menu = host.querySelector('nova-menu');
      document.body.append(host);

      menu.show();
      expect(menu.open).toBe(true);
      host.dispatchEvent(new Event('scroll', { bubbles: true }));
      expect(menu.open).toBe(false);

      menu.show();
      host.remove();
      expect(menu.open).toBe(false);

      document.body.append(host);
      menu.show();
      host.dispatchEvent(new Event('scroll', { bubbles: true }));
      expect(menu.open).toBe(false);
      host.remove();
    });
  });

  it('blocks the native menu and cleans up on destroy', () => {
    const host = menuHost();
    const { done, items } = menuItems();
    const controls = NovaUI.createNovaContextMenu(host, items);
    try {
      const event = new MouseEvent('contextmenu', { clientX: 1, clientY: 1, cancelable: true });
      host.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      controls.destroy();
      expect(controls.element.isConnected).toBe(false);
      host.dispatchEvent(new MouseEvent('contextmenu', { clientX: 1, clientY: 1, cancelable: true }));
      expect(done).not.toHaveBeenCalled();
    } finally {
      host.remove();
    }
  });
});

describe('NovaUI.createNovaDragReorder (experimental)', () => {
  function dragList() {
    const container = document.createElement('ul');
    for (const label of ['one', 'two', 'three']) {
      const item = document.createElement('li');
      item.textContent = label;
      container.append(item);
    }
    document.body.append(container);
    return container;
  }

  const drag = (element, type, y, pointerId = 1) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y, button: 0 });
    Object.defineProperty(event, 'pointerId', { value: pointerId });
    return event;
  };

  it('reorders live nodes on drag and announces from, to and the order', () => {
    const container = dragList();
    const controls = NovaUI.createNovaDragReorder(container);
    try {
      const [one, two] = container.children;
      const nested = document.createElement('span');
      nested.textContent = one.textContent;
      one.replaceChildren(nested);
      container.setPointerCapture = vi.fn();
      container.hasPointerCapture = vi.fn(() => true);
      container.releasePointerCapture = vi.fn();
      container.getBoundingClientRect = () => ({ top: 0, bottom: 90, height: 90 });
      const reordered = vi.fn();
      container.addEventListener('reorder', reordered);
      // jsdom rects are all zeros; stand in for the layout engine.
      [...container.children].forEach(item => {
        item.getBoundingClientRect = () => {
          const top = [...container.children].indexOf(item) * 30
            + (Number.parseFloat(item.style.getPropertyValue('--nova-drag-offset-y')) || 0);
          return { top, height: 30, bottom: top + 30 };
        };
      });

      nested.dispatchEvent(drag(nested, 'pointerdown', 0));
      expect(one.classList.contains('nova-dragging')).toBe(false);
      expect(container.setPointerCapture).toHaveBeenCalledWith(1);
      // one crosses two's midpoint (45px) → one lands at index 1.
      nested.dispatchEvent(drag(nested, 'pointermove', 50, 2));
      expect([...container.children].map(item => item.textContent)).toEqual(['one', 'two', 'three']);
      nested.dispatchEvent(drag(nested, 'pointermove', 50));
      expect(one.classList.contains('nova-dragging')).toBe(true);
      expect(one.style.getPropertyValue('--nova-drag-offset-y')).toBe('14px');
      expect(reordered).toHaveBeenCalledTimes(1);
      expect(reordered.mock.calls[0][0].detail.from).toBe(0);
      expect(reordered.mock.calls[0][0].detail.to).toBe(1);

      nested.dispatchEvent(drag(nested, 'pointermove', 46));
      expect([...container.children].map(item => item.textContent)).toEqual(['two', 'one', 'three']);
      expect(reordered).toHaveBeenCalledTimes(1);
      nested.dispatchEvent(drag(nested, 'pointermove', 200));
      expect([...container.children].map(item => item.textContent)).toEqual(['two', 'three', 'one']);
      expect(one.style.getPropertyValue('--nova-drag-offset-y')).toBe('0px');
      expect(reordered).toHaveBeenCalledTimes(2);
      nested.dispatchEvent(drag(nested, 'pointerup', 200));
      expect(one.classList.contains('nova-dragging')).toBe(false);
      expect(one.style.getPropertyValue('--nova-drag-offset-y')).toBe('');
      expect(container.releasePointerCapture).toHaveBeenCalledWith(1);
      expect([...container.children].map(item => item.textContent)).toEqual(['two', 'three', 'one']);
    } finally {
      controls.destroy();
      container.remove();
    }
  });

  it('reorders with Alt+Arrow from the keyboard', () => {
    const container = dragList();
    const controls = NovaUI.createNovaDragReorder(container);
    try {
      const last = container.children[2];
      last.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }));
      expect([...container.children].map(item => item.textContent)).toEqual(['one', 'three', 'two']);
      last.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
      expect([...container.children].map(item => item.textContent)).toEqual(['one', 'two', 'three']);
    } finally {
      controls.destroy();
      container.remove();
    }
  });

  it('keeps the keyboard focus on the item it moved', () => {
    const container = dragList();
    const controls = NovaUI.createNovaDragReorder(container);
    try {
      const last = container.children[2];
      const refocus = vi.spyOn(last, 'focus');
      last.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }));
      expect(refocus).toHaveBeenCalledTimes(1);
    } finally {
      controls.destroy();
      container.remove();
    }
  });

  it('clears the lifted item when the window loses focus', () => {
    const container = dragList();
    const controls = NovaUI.createNovaDragReorder(container);
    try {
      const [first] = container.children;
      container.setPointerCapture = vi.fn();
      container.hasPointerCapture = vi.fn(() => true);
      container.releasePointerCapture = vi.fn();
      container.getBoundingClientRect = () => ({ top: 0, bottom: 90, height: 90 });
      [...container.children].forEach(item => {
        item.getBoundingClientRect = () => {
          const top = [...container.children].indexOf(item) * 30
            + (Number.parseFloat(item.style.getPropertyValue('--nova-drag-offset-y')) || 0);
          return { top, height: 30, bottom: top + 30 };
        };
      });

      first.dispatchEvent(drag(first, 'pointerdown', 0));
      first.dispatchEvent(drag(first, 'pointermove', 30));
      expect(first.classList.contains('nova-dragging')).toBe(true);

      window.dispatchEvent(new Event('blur'));
      expect(first.classList.contains('nova-dragging')).toBe(false);
      expect(first.style.getPropertyValue('--nova-drag-offset-y')).toBe('');
      expect(container.releasePointerCapture).toHaveBeenCalledWith(1);
    } finally {
      controls.destroy();
      container.remove();
    }
  });
});

function isPopoverOpen(popover) {
  return popover.matches(':popover-open') || popover.hasAttribute('open');
}

describe('nova-list and nova-sidebar', () => {
  const markup = `
    <nova-list aria-label="Views">
      <nova-list-item value="a" selected>Alpha</nova-list-item>
      <nova-list-item value="b">Bravo</nova-list-item>
      <nova-list-item value="c">Charlie</nova-list-item>
    </nova-list>`;

  it('is a listbox whose selected item is the tab stop', () => {
    const list = mount(markup).querySelector('nova-list');
    const items = [...list.querySelectorAll('nova-list-item')];
    expect(list.getAttribute('role')).toBe('listbox');
    for (const item of items) expect(item.getAttribute('role')).toBe('option');
    expect(items.map(item => item.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(items.map(item => item.tabIndex)).toEqual([0, -1, -1]);
  });

  it('selects one item on click and tells the app which one', async () => {
    const list = mount(markup).querySelector('nova-list');
    const items = [...list.querySelectorAll('nova-list-item')];
    const selected = vi.fn();
    list.addEventListener('select', selected);

    items[1].click();
    await settle();

    expect(items.map(item => item.hasAttribute('selected'))).toEqual([false, true, false]);
    expect(items.map(item => item.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(items.map(item => item.tabIndex)).toEqual([-1, 0, -1]);
    expect(selected).toHaveBeenCalledTimes(1);
    expect(selected.mock.calls[0][0].detail).toEqual({ value: 'b' });

    // Choosing the current item again is not a change.
    items[1].click();
    expect(selected).toHaveBeenCalledTimes(1);
  });

  it('moves focus with the arrow keys, wrapping at both ends', async () => {
    const list = mount(markup).querySelector('nova-list');
    const items = [...list.querySelectorAll('nova-list-item')];

    items[0].focus();
    key(items[0], 'ArrowDown');
    expect(document.activeElement).toBe(items[1]);
    key(items[1], 'ArrowDown');
    expect(document.activeElement).toBe(items[2]);
    key(items[2], 'ArrowDown');
    expect(document.activeElement).toBe(items[0]);
    key(items[0], 'ArrowUp');
    expect(document.activeElement).toBe(items[2]);
    key(items[2], 'Home');
    expect(document.activeElement).toBe(items[0]);
    key(items[0], 'End');
    expect(document.activeElement).toBe(items[2]);
    // Horizontal keys do nothing in a vertical list.
    key(items[2], 'ArrowRight');
    expect(document.activeElement).toBe(items[2]);
    // Moving focus does not select.
    expect(items.map(item => item.hasAttribute('selected'))).toEqual([true, false, false]);
  });

  it('selects from the keyboard with Enter or Space', () => {
    const list = mount(markup).querySelector('nova-list');
    const items = [...list.querySelectorAll('nova-list-item')];
    items[2].focus();
    key(items[2], 'Enter');
    expect(items[2].hasAttribute('selected')).toBe(true);
    expect(items[0].hasAttribute('selected')).toBe(false);
  });

  it('skips disabled items for focus and selection', async () => {
    const list = mount(markup).querySelector('nova-list');
    const items = [...list.querySelectorAll('nova-list-item')];
    items[1].setAttribute('disabled', '');
    await settle();
    const selected = vi.fn();
    list.addEventListener('select', selected);

    expect(items.map(item => item.tabIndex)).toEqual([0, -1, -1]);
    items[1].click();
    expect(selected).not.toHaveBeenCalled();
    items[0].focus();
    key(items[0], 'ArrowDown');
    expect(document.activeElement).toBe(items[2]);
    key(items[2], 'ArrowDown');
    expect(document.activeElement).toBe(items[0]);
  });

  it('follows items added and removed after connecting', async () => {
    const list = mount(markup).querySelector('nova-list');
    const added = document.createElement('nova-list-item');
    added.setAttribute('value', 'd');
    added.textContent = 'Delta';
    list.append(added);
    await settle();

    expect(added.getAttribute('role')).toBe('option');
    expect(added.tabIndex).toBe(-1);
    added.click();
    await settle();
    expect(added.hasAttribute('selected')).toBe(true);
    expect(added.tabIndex).toBe(0);

    const first = list.querySelector('nova-list-item');
    first.remove();
    await settle();
    key(added, 'ArrowDown');
    expect(document.activeElement).toBe(list.querySelectorAll('nova-list-item')[0]);
  });

  it('does not select or navigate outside a list', () => {
    const [loose] = mount('<nova-list-item value="x">Loose</nova-list-item>').children;
    const selected = vi.fn();
    loose.addEventListener('select', selected);
    loose.click();
    key(loose, 'ArrowDown');
    expect(loose.hasAttribute('selected')).toBe(false);
    expect(selected).not.toHaveBeenCalled();
  });

  it('keeps selection separate per list, including sidebars', async () => {
    const host = mount(`${markup}<nova-sidebar><nova-list-item value="s" selected>Side</nova-list-item></nova-sidebar>`);
    const [listItem, sideItem] = [host.querySelector('nova-list nova-list-item:nth-child(2)'), host.querySelector('nova-sidebar nova-list-item')];
    listItem.click();
    await settle();
    expect(listItem.hasAttribute('selected')).toBe(true);
    expect(sideItem.hasAttribute('selected')).toBe(true);
    expect(host.querySelector('nova-sidebar').getAttribute('role')).toBe('listbox');
  });
});

describe('nova-segmented', () => {
  const markup = `
    <nova-segmented aria-label="Size">
      <nova-segment value="s">Small</nova-segment>
      <nova-segment value="m" selected>Medium</nova-segment>
      <nova-segment value="l">Large</nova-segment>
    </nova-segmented>`;

  it('is a radio group that exposes the chosen value', () => {
    const group = mount(markup).querySelector('nova-segmented');
    const segments = [...group.querySelectorAll('nova-segment')];
    expect(group.getAttribute('role')).toBe('radiogroup');
    for (const segment of segments) expect(segment.getAttribute('role')).toBe('radio');
    expect(segments.map(segment => segment.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(segments.map(segment => segment.tabIndex)).toEqual([-1, 0, -1]);
    expect(group.value).toBe('m');
  });

  describe('labels wider than the control', () => {
    // jsdom lays nothing out, so the width given to the control and the
    // natural width of each segment are stood in for.
    function row(widths, inner) {
      const group = mount(`<nova-segmented aria-label="Size">${widths.map((_, index) => `<nova-segment${index === 0 ? ' selected' : ''}>Label ${index}</nova-segment>`).join('')}</nova-segmented>`)
        .querySelector('nova-segmented');
      const measure = (nextWidths, nextInner) => {
        Object.defineProperty(group, 'clientWidth', { value: nextInner, configurable: true });
        [...group.children].forEach((segment, index) => { segment.getBoundingClientRect = () => ({ width: nextWidths[index] }); });
        group.__syncCaps();
      };
      measure(widths, inner);
      const caps = () => [...group.children].map(segment => segment.style.getPropertyValue('--nova-segment-cap') || null);
      return { group, measure, caps };
    }

    it('caps only the labels wider than the common limit', () => {
      // The short labels keep their width; the long one takes what is left.
      expect(row([48, 348, 53], 250).caps()).toEqual([null, '149px', null]);
    });

    it('gives labels of about the same width an equal share', () => {
      expect(row([135, 159, 135], 240).caps()).toEqual(['80px', '80px', '80px']);
    });

    it('leaves a row that fits alone and follows the width it is given', () => {
      // A row that fits is left alone. Caps come and go with the width the
      // control is given, which is what the element watches.
      const { measure, caps } = row([48, 53, 60], 250);
      expect(caps()).toEqual([null, null, null]);

      measure([48, 348, 53], 240);
      expect(caps()).toEqual([null, '139px', null]);
      measure([48, 348, 53], 600);
      expect(caps()).toEqual([null, null, null]);
      measure([48, 348, 53], 240);
      expect(caps()).toEqual([null, '139px', null]);
    });

    it('measures a segment added after connecting', async () => {
      const { group, caps } = row([48], 250);
      expect(caps()).toEqual([null]);
      const late = document.createElement('nova-segment');
      late.textContent = 'A long label';
      late.getBoundingClientRect = () => ({ width: 348 });
      group.append(late);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(caps()).toEqual([null, '202px']);
    });
  });

  it('chooses a segment on click and reports the change', async () => {
    const group = mount(markup).querySelector('nova-segmented');
    const segments = [...group.querySelectorAll('nova-segment')];
    const changes = vi.fn();
    group.addEventListener('change', changes);

    segments[2].click();
    await settle();
    expect(group.value).toBe('l');
    expect(segments.map(segment => segment.hasAttribute('selected'))).toEqual([false, false, true]);
    expect(segments.map(segment => segment.tabIndex)).toEqual([-1, -1, 0]);
    expect(changes).toHaveBeenCalledTimes(1);

    segments[2].click();
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('sets the value from a property without reporting a change', () => {
    const group = mount(markup).querySelector('nova-segmented');
    const segments = [...group.querySelectorAll('nova-segment')];
    const changes = vi.fn();
    group.addEventListener('change', changes);

    group.value = 's';
    expect(segments.map(segment => segment.hasAttribute('selected'))).toEqual([true, false, false]);
    group.value = 'zzz';
    expect(group.value).toBeNull();
    expect(changes).not.toHaveBeenCalled();
  });

  it('selects while moving with the left and right arrows', () => {
    const group = mount(markup).querySelector('nova-segmented');
    const segments = [...group.querySelectorAll('nova-segment')];
    const changes = vi.fn();
    group.addEventListener('change', changes);

    segments[1].focus();
    key(segments[1], 'ArrowRight');
    expect(document.activeElement).toBe(segments[2]);
    expect(group.value).toBe('l');
    key(segments[2], 'ArrowRight');
    expect(group.value).toBe('s');
    key(segments[0], 'ArrowLeft');
    expect(group.value).toBe('l');
    key(segments[2], 'Home');
    expect(group.value).toBe('s');
    key(segments[0], 'End');
    expect(group.value).toBe('l');
    // Vertical keys do nothing in a horizontal group.
    key(segments[2], 'ArrowDown');
    expect(document.activeElement).toBe(segments[2]);
    expect(changes).toHaveBeenCalledTimes(5);
  });

  it('skips a disabled segment', async () => {
    const group = mount(markup).querySelector('nova-segmented');
    const segments = [...group.querySelectorAll('nova-segment')];
    segments[2].setAttribute('disabled', '');
    await settle();
    const changes = vi.fn();
    group.addEventListener('change', changes);

    segments[2].click();
    expect(group.value).toBe('m');
    key(segments[1], 'ArrowRight');
    expect(document.activeElement).toBe(segments[0]);
    expect(group.value).toBe('s');
    expect(changes).toHaveBeenCalledTimes(1);
  });

  describe('with multiple', () => {
    const chips = `
      <nova-segmented multiple aria-label="Repeat on">
        <nova-segment value="mon" selected>Mon</nova-segment>
        <nova-segment value="tue">Tue</nova-segment>
        <nova-segment value="wed" selected>Wed</nova-segment>
        <nova-segment value="thu" disabled>Thu</nova-segment>
      </nova-segmented>`;

    it('is a group of checkboxes that reports every selected value', () => {
      const group = mount(chips).querySelector('nova-segmented');
      const segments = [...group.querySelectorAll('nova-segment')];
      expect(group.multiple).toBe(true);
      expect(group.getAttribute('role')).toBe('group');
      expect(segments.map(segment => segment.getAttribute('role'))).toEqual(['checkbox', 'checkbox', 'checkbox', 'checkbox']);
      expect(segments.map(segment => segment.getAttribute('aria-checked'))).toEqual(['true', 'false', 'true', 'false']);
      expect(group.selectedValues).toEqual(['mon', 'wed']);
      expect(group.value).toBe('["mon","wed"]');
    });

    it('toggles a chip on click and on Space, reporting each change', async () => {
      const group = mount(chips).querySelector('nova-segmented');
      const segments = [...group.querySelectorAll('nova-segment')];
      const changes = vi.fn();
      group.addEventListener('change', changes);

      segments[1].click();
      await settle();
      expect(group.selectedValues).toEqual(['mon', 'tue', 'wed']);
      expect(segments[1].getAttribute('aria-checked')).toBe('true');
      segments[0].click();
      await settle();
      expect(group.selectedValues).toEqual(['tue', 'wed']);
      segments[3].click();
      expect(group.selectedValues).toEqual(['tue', 'wed']);
      key(segments[2], ' ');
      expect(group.selectedValues).toEqual(['tue']);
      key(segments[1], 'Enter');
      expect(group.selectedValues).toEqual([]);
      // The disabled chip's click changes nothing, so four of these toggle.
      expect(changes).toHaveBeenCalledTimes(4);
      // Every chip stays reachable: with nothing selected the tab stop
      // moves to the first enabled chip (on the observer's microtask).
      await settle();
      expect(segments.map(segment => segment.tabIndex)).toEqual([0, -1, -1, -1]);
    });

    it('moves the focus with the arrows without changing the selection', () => {
      const group = mount(chips).querySelector('nova-segmented');
      const segments = [...group.querySelectorAll('nova-segment')];
      const changes = vi.fn();
      group.addEventListener('change', changes);

      segments[0].focus();
      key(segments[0], 'ArrowRight');
      expect(document.activeElement).toBe(segments[1]);
      expect(group.selectedValues).toEqual(['mon', 'wed']);
      key(segments[1], 'ArrowRight');
      expect(document.activeElement).toBe(segments[2]);
      key(segments[2], 'ArrowRight');
      expect(document.activeElement).toBe(segments[0]);
      key(segments[0], 'End');
      expect(document.activeElement).toBe(segments[2]);
      expect(changes).not.toHaveBeenCalled();
    });

    it('sets the selection from a property without reporting a change', () => {
      const group = mount(chips).querySelector('nova-segmented');
      const changes = vi.fn();
      group.addEventListener('change', changes);

      group.selectedValues = ['tue'];
      expect(group.querySelectorAll('nova-segment[selected]').length).toBe(1);
      // A programmatic selection may include a disabled segment, as in single mode.
      group.value = '["mon","thu"]';
      expect(group.selectedValues).toEqual(['mon', 'thu']);
      group.value = 'not json';
      expect(group.selectedValues).toEqual([]);
      expect(changes).not.toHaveBeenCalled();
    });

    it('keeps its arrow keys after being moved to another parent, as a modal does', async () => {
      const group = mount(chips).querySelector('nova-segmented');
      const segments = [...group.querySelectorAll('nova-segment')];
      const host = document.createElement('div');
      document.body.append(host);
      host.append(group);
      await settle();
      segments[0].focus();
      key(segments[0], 'ArrowRight');
      expect(document.activeElement).toBe(segments[1]);
      expect(group.selectedValues).toEqual(['mon', 'wed']);
      expect(group.getAttribute('role')).toBe('group');
    });

    it('returns to one choice when multiple is removed', () => {
      const group = mount(chips).querySelector('nova-segmented');
      const segments = [...group.querySelectorAll('nova-segment')];
      group.multiple = false;
      expect(group.getAttribute('role')).toBe('radiogroup');
      expect(segments[0].getAttribute('role')).toBe('radio');
      // The segments that were selected stay so until one is chosen.
      segments[1].click();
      expect(group.selectedValues).toEqual(['tue']);
      expect(group.value).toBe('tue');
    });
  });
});

describe('nova-swatch-picker', () => {
  const markup = `
    <nova-swatch-picker aria-label="Accent colour">
      <nova-swatch value="#58a6ff" label="Blue"></nova-swatch>
      <nova-swatch value="#3fb950" label="Green" checked></nova-swatch>
      <nova-swatch value="#d29922"></nova-swatch>
    </nova-swatch-picker>`;

  it('is a radio group whose swatches are named and coloured from their attributes', () => {
    const picker = mount(markup).querySelector('nova-swatch-picker');
    const swatches = [...picker.querySelectorAll('nova-swatch')];
    expect(picker.getAttribute('role')).toBe('radiogroup');
    expect(picker.getAttribute('aria-disabled')).toBe('false');
    for (const swatch of swatches) expect(swatch.getAttribute('role')).toBe('radio');
    expect(swatches.map(swatch => swatch.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(swatches.map(swatch => swatch.tabIndex)).toEqual([-1, 0, -1]);
    expect(swatches.map(swatch => swatch.getAttribute('aria-label'))).toEqual(['Blue', 'Green', '#d29922']);
    expect(swatches.map(swatch => swatch.getAttribute('title'))).toEqual(['Blue', 'Green', null]);
    expect(swatches[0].style.getPropertyValue('--nova-swatch-color')).toBe('#58a6ff');
    expect(picker.value).toBe('#3fb950');
  });

  it('chooses a swatch on click and reports the change once', async () => {
    const picker = mount(markup).querySelector('nova-swatch-picker');
    const swatches = [...picker.querySelectorAll('nova-swatch')];
    const changes = vi.fn();
    picker.addEventListener('change', changes);

    swatches[2].click();
    await settle();
    expect(picker.value).toBe('#d29922');
    expect(swatches.map(swatch => swatch.hasAttribute('checked'))).toEqual([false, false, true]);
    expect(swatches.map(swatch => swatch.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(swatches.map(swatch => swatch.tabIndex)).toEqual([-1, -1, 0]);
    expect(changes).toHaveBeenCalledTimes(1);

    swatches[2].click();
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('sets the value from a property without reporting a change', () => {
    const picker = mount(markup).querySelector('nova-swatch-picker');
    const swatches = [...picker.querySelectorAll('nova-swatch')];
    const changes = vi.fn();
    picker.addEventListener('change', changes);

    picker.value = '#58a6ff';
    expect(swatches.map(swatch => swatch.hasAttribute('checked'))).toEqual([true, false, false]);
    picker.value = '#ffffff';
    expect(picker.value).toBeNull();
    expect(changes).not.toHaveBeenCalled();
  });

  it('selects while moving with every arrow key, wrapping at the ends', async () => {
    const picker = mount(markup).querySelector('nova-swatch-picker');
    const swatches = [...picker.querySelectorAll('nova-swatch')];
    const changes = vi.fn();
    picker.addEventListener('change', changes);

    swatches[1].focus();
    key(swatches[1], 'ArrowRight');
    expect(picker.value).toBe('#d29922');
    key(swatches[2], 'ArrowDown');
    expect(document.activeElement).toBe(swatches[0]);
    expect(picker.value).toBe('#58a6ff');
    key(swatches[0], 'ArrowLeft');
    expect(picker.value).toBe('#d29922');
    key(swatches[2], 'ArrowUp');
    expect(picker.value).toBe('#3fb950');
    key(swatches[1], 'Home');
    expect(picker.value).toBe('#58a6ff');
    key(swatches[0], 'End');
    expect(picker.value).toBe('#d29922');
    expect(changes).toHaveBeenCalledTimes(6);
  });

  it('skips a disabled swatch', async () => {
    const picker = mount(markup).querySelector('nova-swatch-picker');
    const swatches = [...picker.querySelectorAll('nova-swatch')];
    swatches[2].setAttribute('disabled', '');
    await settle();
    const changes = vi.fn();
    picker.addEventListener('change', changes);

    swatches[2].click();
    expect(picker.value).toBe('#3fb950');
    key(swatches[1], 'ArrowRight');
    expect(document.activeElement).toBe(swatches[0]);
    expect(picker.value).toBe('#58a6ff');
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('takes every swatch out of the tab order while the picker is disabled', async () => {
    const picker = mount(markup).querySelector('nova-swatch-picker');
    const swatches = [...picker.querySelectorAll('nova-swatch')];
    const changes = vi.fn();
    picker.addEventListener('change', changes);

    picker.disabled = true;
    await settle();
    expect(picker.getAttribute('aria-disabled')).toBe('true');
    expect(swatches.map(swatch => swatch.tabIndex)).toEqual([-1, -1, -1]);
    swatches[0].click();
    key(swatches[1], 'ArrowRight');
    expect(picker.value).toBe('#3fb950');
    expect(changes).not.toHaveBeenCalled();

    picker.disabled = false;
    await settle();
    expect(picker.getAttribute('aria-disabled')).toBe('false');
    expect(swatches.map(swatch => swatch.tabIndex)).toEqual([-1, 0, -1]);
    swatches[0].click();
    expect(picker.value).toBe('#58a6ff');
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('keeps its arrow keys after being moved to another parent, as a modal does', async () => {
    const picker = mount(markup).querySelector('nova-swatch-picker');
    const swatches = [...picker.querySelectorAll('nova-swatch')];
    const host = document.createElement('div');
    document.body.append(host);
    host.append(picker);
    await settle();
    swatches[1].focus();
    key(swatches[1], 'ArrowRight');
    expect(document.activeElement).toBe(swatches[2]);
    expect(picker.value).toBe('#d29922');
  });

  it('draws the colour and the selection ring from tokens', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/--nova-swatch-size:\s*\d+px;/);
    expect(css).toMatch(/--nova-swatch-size-small:\s*\d+px;/);
    expect(css).toMatch(/--nova-swatch-size-large:\s*\d+px;/);
    expect(css).toMatch(/nova-swatch::before\s*\{[^}]*background:\s*var\(--nova-swatch-color, transparent\)/);
    expect(css).toMatch(/nova-swatch\[checked\],[^{]*\{[^}]*border-color:\s*var\(--nova-text\)/);
    expect(css).toMatch(/nova-swatch:focus-visible,\s*nova-swatch\.nova-focus\s*\{/);
  });
});

describe('nova-row label and description', () => {
  const markup = `
    <nova-row id="wifi-row" label="Wi-Fi" description="Connect to wireless networks">
      <nova-toggle checked></nova-toggle>
    </nova-row>`;
  const row = () => mount(markup).querySelector('nova-row');

  it('draws its text column before the control and names the control after it', () => {
    const element = row();
    const text = element.querySelector('.nova-row-text');
    const label = element.querySelector('.nova-row-label');
    const description = element.querySelector('.nova-row-desc');
    expect(text).toBeTruthy();
    expect(element.firstElementChild).toBe(text);
    expect(label.textContent).toBe('Wi-Fi');
    expect(label.id).toBe('wifi-row-label');
    expect(description.textContent).toBe('Connect to wireless networks');
    expect(description.classList.contains('nova-caption')).toBe(true);
    expect(description.hidden).toBe(false);
    const toggle = element.querySelector('nova-toggle');
    expect(toggle.getAttribute('aria-labelledby')).toBe(label.id);
    expect(toggle.getAttribute('aria-describedby')).toBe(description.id);
  });

  it('names the native control inside a kit field, and a native control directly', async () => {
    const element = mount(`
      <nova-row id="home" label="Homepage">
        <nova-text-field value="https://example.test"></nova-text-field>
      </nova-row>
      <nova-row id="port" label="Port">
        <select><option>80</option></select>
      </nova-row>`).querySelectorAll('nova-row');
    // A kit field builds its inner control when it connects, which can be
    // after the row's first pass; the row returns to it on a microtask.
    await settle();
    const field = element[0].querySelector('nova-text-field');
    expect(field.hasAttribute('aria-labelledby')).toBe(false);
    expect(field.querySelector('input').getAttribute('aria-labelledby')).toBe('home-label');
    expect(element[1].querySelector('select').getAttribute('aria-labelledby')).toBe('port-label');
  });

  it('keeps the description optional and tracks it as it changes', async () => {
    const element = mount('<nova-row id="quiet" label="Quiet"><nova-toggle></nova-toggle></nova-row>').querySelector('nova-row');
    const toggle = element.querySelector('nova-toggle');
    const description = element.querySelector('.nova-row-desc');
    expect(description.hidden).toBe(true);
    expect(toggle.hasAttribute('aria-describedby')).toBe(false);

    element.description = 'Mute every alert';
    await settle();
    expect(description.hidden).toBe(false);
    expect(description.textContent).toBe('Mute every alert');
    expect(toggle.getAttribute('aria-describedby')).toBe(description.id);

    element.removeAttribute('description');
    await settle();
    expect(toggle.hasAttribute('aria-describedby')).toBe(false);

    element.label = 'Silent mode';
    expect(element.querySelector('.nova-row-label').textContent).toBe('Silent mode');
    element.removeAttribute('label');
    await settle();
    expect(element.querySelector('.nova-row-text')).toBeNull();
    expect(toggle.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('leaves a control the app named alone, and yields to a name added later', async () => {
    const element = mount('<nova-row label="Wi-Fi"><nova-toggle aria-label="Wireless LAN"></nova-toggle></nova-row>').querySelector('nova-row');
    const toggle = element.querySelector('nova-toggle');
    expect(toggle.getAttribute('aria-label')).toBe('Wireless LAN');
    expect(toggle.hasAttribute('aria-labelledby')).toBe(false);

    toggle.removeAttribute('aria-label');
    await settle();
    expect(toggle.getAttribute('aria-labelledby')).toBe(element.querySelector('.nova-row-label').id);
    toggle.setAttribute('aria-label', 'Network radio');
    await settle();
    expect(toggle.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('names a control appended after the row was built', async () => {
    const element = row();
    const select = document.createElement('nova-select');
    select.append(document.createElement('option'));
    element.append(select);
    await settle();
    expect(select.querySelector('select').getAttribute('aria-labelledby')).toBe('wifi-row-label');
  });

  it('is a button named after the label when it is an action row', () => {
    const element = mount(`
      <nova-row id="accounts" label="Manage accounts" description="Add or remove users" action>
        <span>3 users</span>
      </nova-row>`).querySelector('nova-row');
    expect(element.getAttribute('role')).toBe('button');
    expect(element.getAttribute('aria-labelledby')).toBe('accounts-label');
    expect(element.getAttribute('aria-describedby')).toBe('accounts-description');
    expect(element.tabIndex).toBe(0);
    const named = mount('<nova-row id="version" label="Version" aria-label="NovaByte version" action></nova-row>').querySelector('nova-row');
    expect(named.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('wraps a wide control under the text column', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/nova-row:has\(> \.nova-row-text\)\s*\{\s*flex-wrap:\s*wrap;/);
    expect(css).toMatch(/\.nova-row-text\s*\{[^}]*flex:\s*1 1 0;/);
  });
});

describe('nova-row after a move', () => {
  it('still names a control that arrives after the row moved, and follows a name the app gives later', async () => {
    const host = mount('<div><nova-row label="Quiet"><nova-toggle></nova-toggle></nova-row></div>');
    const row = host.querySelector('nova-row');
    const labelId = row.querySelector('.nova-row-label').id;
    await settle();
    expect(row.querySelector('nova-toggle').getAttribute('aria-labelledby')).toBe(labelId);
    row.remove();
    document.body.append(row);
    const late = document.createElement('nova-toggle');
    row.append(late);
    await settle();
    expect(late.getAttribute('aria-labelledby')).toBe(labelId);
    late.setAttribute('aria-label', 'Late');
    await settle();
    expect(late.hasAttribute('aria-labelledby')).toBe(false);
    // The same through a text field's inner input.
    const field = document.createElement('nova-text-field');
    row.append(field);
    await settle();
    await settle();
    expect(field.querySelector('input').getAttribute('aria-labelledby')).toBe(labelId);
  });
});

describe('nova-progress', () => {
  it('is indeterminate without a value', () => {
    const [bar] = mount('<nova-progress></nova-progress>').children;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.hasAttribute('aria-valuenow')).toBe(false);
    expect(bar.style.getPropertyValue('--nova-progress')).toBe('');
  });

  it('reports the value, the range and the filled share', () => {
    const [bar] = mount('<nova-progress value="30"></nova-progress>').children;
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-valuenow')).toBe('30');
    expect(bar.style.getPropertyValue('--nova-progress')).toBe('30%');
  });

  it('honours max, clamps to the range and follows attribute changes', () => {
    const [bar] = mount('<nova-progress value="25" max="50"></nova-progress>').children;
    expect(bar.getAttribute('aria-valuemax')).toBe('50');
    expect(bar.style.getPropertyValue('--nova-progress')).toBe('50%');

    bar.setAttribute('value', '80');
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(bar.style.getPropertyValue('--nova-progress')).toBe('100%');

    bar.setAttribute('value', '-5');
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(bar.style.getPropertyValue('--nova-progress')).toBe('0%');

    bar.setAttribute('value', 'not-a-number');
    expect(bar.getAttribute('aria-valuenow')).toBe('0');

    bar.removeAttribute('value');
    expect(bar.hasAttribute('aria-valuenow')).toBe(false);
    expect(bar.style.getPropertyValue('--nova-progress')).toBe('');
  });

  it('exposes value as a property', () => {
    const [bar] = mount('<nova-progress></nova-progress>').children;
    expect(bar.value).toBeNull();
    bar.value = 40;
    expect(bar.value).toBe(40);
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    bar.value = null;
    expect(bar.hasAttribute('value')).toBe(false);
  });
});

describe('forced-state classes', () => {
  // jsdom applies no CSS, so the stylesheet is read as text instead. A rule
  // that styles a pointer or keyboard state must style the class that forces
  // the same state on the same element, or a gallery cannot show that state
  // next to the others.
  // Vitest runs from NBOSP/, the directory holding vitest.config.js. In the
  // jsdom environment import.meta.url is not a file URL, so the stylesheet is
  // located from the working directory. Comments are removed first, because
  // they name the classes without being selectors.
  const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const forced = { ':hover': '.nova-hover', ':focus-visible': '.nova-focus', ':active': '.nova-pressed' };
  const rules = [...stylesheet.matchAll(/([^{}]+)\{[^{}]*\}/g)].map(match => match[1].split(/,(?![^()]*\))/).map(part => part.trim()));

  it('pairs each state pseudo-class with its forcing class in the same rule', () => {
    for (const [state, className] of Object.entries(forced)) {
      const stateParts = parts => parts.filter(part =>
        part.includes(state) && !part.includes(`:not(${className})`)
        // Already paired inside :is(), or a scrollbar part, which cannot take a class.
        && !part.includes(className) && !part.includes('::-webkit-scrollbar'));
      const rulesUsingState = rules.filter(parts => stateParts(parts).length > 0);
      expect(rulesUsingState.length, state).toBeGreaterThan(0);
      for (const parts of rulesUsingState) {
        const forcedParts = stateParts(parts).map(part => part.replace(state, className));
        expect(parts.filter(part => part.includes(className) && !part.includes(state)
          && !part.includes(`:not(${className})`)), parts.join(', '))
          .toEqual(forcedParts);
      }
    }
  });

  it('provides interactive state feedback for the audited controls', () => {
    for (const selector of [
      /nova-toggle:hover::before,\s*nova-toggle\.nova-hover::before/,
      /nova-toggle:active,\s*nova-toggle\.nova-pressed/,
      /nova-select:not\(\[disabled\]\):hover select,\s*nova-select:not\(\[disabled\]\)\.nova-hover select/,
      /nova-file-drop:focus-visible,\s*nova-file-drop\.nova-focus/,
      /nova-crumb:focus-visible,\s*nova-crumb\.nova-focus/,
      /nova-banner > button\[data-nova-dismiss\]:focus-visible,\s*nova-banner > button\[data-nova-dismiss\]\.nova-focus/,
      /\.nova-sheet-header button:focus-visible,\s*\.nova-sheet-header button\.nova-focus/,
      /\.nova-table-columnheader button:focus-visible,\s*\.nova-table-columnheader button\.nova-focus/,
      /nova-combobox \.nova-combobox-pill-remove:focus-visible,\s*nova-combobox \.nova-combobox-pill-remove\.nova-focus/,
      /nova-toast \.nova-toast-close:focus-visible,\s*nova-toast \.nova-toast-close\.nova-focus/,
      /nova-slider:hover input::-webkit-slider-thumb,\s*nova-slider\.nova-hover input::-webkit-slider-thumb/,
      /nova-slider:active input::-webkit-slider-thumb,\s*nova-slider\.nova-pressed input::-webkit-slider-thumb/,
      /nova-segment:active,\s*nova-segment\.nova-pressed/,
    ]) {
      expect(stylesheet).toMatch(selector);
    }
  });
});

describe('layout primitives', () => {
  it('takes a bare number of pixels for min-item-size', () => {
    const [row] = mount('<nova-hstack min-item-size="120"></nova-hstack>').children;
    expect(row.style.getPropertyValue('--nova-hstack-min-item')).toBe('120px');
    row.minItemSize = '3rem';
    expect(row.style.getPropertyValue('--nova-hstack-min-item')).toBe('3rem');
  });

  it('mirrors every documented layout attribute as a property', () => {
    // The guide promises a property of the same name for each attribute in
    // its table; these five had none, so assigning them did nothing.
    const [grid, center, row, stack] = mount(
      '<nova-grid></nova-grid><nova-center></nova-center><nova-hstack></nova-hstack><nova-vstack></nova-vstack>',
    ).children;
    grid.columns = '3';
    expect(grid.getAttribute('columns')).toBe('3');
    expect(grid.columns).toBe('3');
    grid.columns = null;
    expect(grid.hasAttribute('columns')).toBe(false);

    for (const [element, name] of [[center, 'fill'], [row, 'collapse'], [stack, 'container']]) {
      element[name] = true;
      expect(element.hasAttribute(name)).toBe(true);
      expect(element[name]).toBe(true);
      element[name] = false;
      expect(element.hasAttribute(name)).toBe(false);
    }

    stack.layoutPriority = 2;
    expect(stack.getAttribute('layout-priority')).toBe('2');
    expect(stack.layoutPriority).toBe('2');
    stack.layoutPriority = null;
    expect(stack.hasAttribute('layout-priority')).toBe(false);
  });

  // Same stylesheet-as-text approach as the forced-state test above.
  const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const primitiveRules = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(match => ({ selectors: match[1].split(',').map(part => part.trim()), body: match[2] }))
    .filter(rule => rule.selectors.some(selector => selector.startsWith('nova-stack') || selector.startsWith('nova-grid')));

  it('keeps layout attributes local to each element', () => {
    const sharedRule = stylesheet.match(/:where\(nova-vstack,[^)]*\)\s*\{([^}]*)\}/)?.[1] ?? '';
    for (const property of [
      '--nova-layout-width', '--nova-layout-height', '--nova-layout-padding',
      '--nova-stack-gap', '--nova-stack-align', '--nova-grid-gap', '--nova-grid-min-item',
      '--nova-zstack-align', '--nova-center-align', '--nova-layout-gap',
    ]) {
      expect(sharedRule).toContain(`${property}: initial;`);
    }
  });

  it('takes every stack and grid gap from the spacing tokens', () => {
    expect(primitiveRules.length).toBeGreaterThan(3);
    for (const rule of primitiveRules) {
      // A declaration, not the tail of a custom property such as --nova-stack-gap.
      const gap = rule.body.match(/(?:^|[;\s])gap:\s*([^;]+);/);
      // A gap is either the bare spacing token or an attribute-mapped custom
      // property (layout elements) whose fallback is the spacing token, so
      // the scale still governs every default.
      if (gap) {
        expect(gap[1].trim(), rule.selectors.join(', '))
          .toMatch(/^var\(--nova-space-\d\)$|^var\(--nova-[a-z-]+, ?var\(--nova-space-\d\)\)$/);
      }
    }
  });

  it('exposes the grid column presets as fixed repeats', () => {
    for (const columns of [2, 3, 4, 5, 6, 7]) {
      const preset = primitiveRules.find(rule => rule.selectors.includes(`nova-grid[columns="${columns}"]`));
      expect(preset, `columns=${columns}`).toBeTruthy();
      expect(preset.body).toContain(`repeat(${columns}, minmax(0, 1fr))`);
    }
  });

  it('declares nova-grid-min on the root with the rest of the scale', () => {
    const root = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map(match => ({ selectors: match[1].split(',').map(part => part.trim()), body: match[2] }))
      .find(rule => rule.selectors.includes(':root'));
    expect(root.body).toContain('--nova-grid-min');
  });
});

describe('nova-hstack collapse', () => {
  // jsdom lays nothing out, so the row's width is stood in for.
  function row(attributes) {
    const [element] = mount(`<nova-hstack ${attributes}></nova-hstack>`).children;
    element.setWidth = width => {
      element.getBoundingClientRect = () => ({ width });
      element.__observeCollapse();
      return element;
    };
    return element;
  }

  it('marks a narrow row that is its own container and follows its width', () => {
    // Such a row cannot query its own width, so the element does it.
    const element = row('collapse container');
    element.setWidth(700);
    expect(element.classList.contains('nova-collapsed')).toBe(false);
    element.setWidth(300);
    expect(element.classList.contains('nova-collapsed')).toBe(true);
    element.setWidth(520);
    expect(element.classList.contains('nova-collapsed')).toBe(false);
  });

  it('drops the mark when the row stops collapsing or being a container', () => {
    const element = row('collapse container');
    element.setWidth(300);
    element.removeAttribute('collapse');
    expect(element.classList.contains('nova-collapsed')).toBe(false);
    element.collapse = true;
    expect(element.classList.contains('nova-collapsed')).toBe(true);
    element.container = false;
    expect(element.classList.contains('nova-collapsed')).toBe(false);
  });

  it('leaves a row inside a container to the stylesheet', () => {
    expect(row('collapse').setWidth(300).classList.contains('nova-collapsed')).toBe(false);
  });

  it('stacks a marked row like the query stacks a row in a narrow container', () => {
    const css = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/nova-hstack\[collapse\]\.nova-collapsed\s*\{[^}]*flex-direction:\s*column/);
    expect(css).toMatch(/nova-hstack\[collapse\]\.nova-collapsed > nova-sidebar\s*\{[^}]*flex-direction:\s*row/);
    // Inside the query, the children take their stacked look only from a row
    // that an ancestor container stacked; one that is its own container is
    // marked by the element instead, so the two can never disagree.
    const query = css.slice(css.indexOf('@container (max-width: 480px)'));
    expect(query).toMatch(/nova-hstack\[collapse\]:not\(\[container\]\) > nova-sidebar\s*\{/);
    expect(query).not.toMatch(/nova-hstack\[collapse\] > nova-sidebar/);
  });
});

describe('layout elements', () => {
  const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  it('registers the layout elements and their property mirrors', () => {
    for (const name of ['nova-vstack', 'nova-hstack', 'nova-zstack', 'nova-spacer', 'nova-grid',
      'nova-center', 'nova-layout', 'nova-page', 'nova-scroll']) {
      expect(customElements.get(name), name).toBeInstanceOf(Function);
    }
    const [stack] = mount('<nova-hstack>Row</nova-hstack>').children;
    expect('gap' in stack).toBe(true);
    expect('align' in stack).toBe(true);
    expect('justify' in stack).toBe(true);
    expect('wrap' in stack).toBe(true);
    expect('minItemSize' in stack).toBe(true);
    expect(stack.gap).toBe(null);
  });

  it('maps attributes onto the internal custom properties', () => {
    const [stack] = mount(
      '<nova-hstack gap="12" align="end" justify="center" wrap min-item-size="120px">Row</nova-hstack>',
    ).children;
    expect(stack.style.getPropertyValue('--nova-stack-gap')).toBe('12px');
    expect(stack.style.getPropertyValue('--nova-stack-align')).toBe('end');
    expect(stack.style.getPropertyValue('--nova-stack-justify')).toBe('center');
    expect(stack.style.getPropertyValue('--nova-stack-wrap')).toBe('wrap');
    expect(stack.style.getPropertyValue('--nova-hstack-min-item')).toBe('120px');

    // Property writes mirror to the attribute, which re-applies the mapping.
    stack.gap = '8px';
    expect(stack.getAttribute('gap')).toBe('8px');
    expect(stack.style.getPropertyValue('--nova-stack-gap')).toBe('8px');
    stack.removeAttribute('gap');
    expect(stack.style.getPropertyValue('--nova-stack-gap')).toBe('');
  });

  it('maps page insets and frame constraints and exposes property mirrors', () => {
    const [page] = mount(
      '<nova-page centered padding="normal tight" padding-inline="12" max-width="48rem" min-height="320">Page</nova-page>',
    ).children;
    expect(page.centered).toBe(true);
    expect(page.padding).toBe('normal tight');
    expect(page.style.getPropertyValue('--nova-layout-padding')).toBe('var(--nova-space-6) var(--nova-space-2)');
    expect(page.style.getPropertyValue('--nova-layout-padding-inline')).toBe('12px');
    expect(page.style.getPropertyValue('--nova-layout-max-width')).toBe('48rem');
    expect(page.style.getPropertyValue('--nova-layout-min-height')).toBe('320px');

    page.centered = false;
    page.maxWidth = '60rem';
    expect(page.hasAttribute('centered')).toBe(false);
    expect(page.getAttribute('max-width')).toBe('60rem');
    expect(page.style.getPropertyValue('--nova-layout-max-width')).toBe('60rem');
  });

  it('provides axis-controlled scroll regions and flex expansion without forced width', () => {
    const [scroll] = mount('<nova-scroll axis="vertical" expand padding="tight">Content</nova-scroll>').children;
    expect(scroll.axis).toBe('vertical');
    expect(scroll.expand).toBe(true);
    expect(scroll.style.getPropertyValue('--nova-layout-padding')).toBe('var(--nova-space-2)');
    scroll.axis = 'horizontal';
    expect(scroll.getAttribute('axis')).toBe('horizontal');
    expect(stylesheet).toMatch(/nova-scroll\[axis="vertical"\]\s*\{[^}]*overflow-x:\s*hidden;[^}]*overflow-y:\s*auto;/);
    expect(stylesheet).toMatch(/nova-scroll\[axis="horizontal"\]\s*\{[^}]*overflow-x:\s*auto;[^}]*overflow-y:\s*hidden;/);
    expect(stylesheet).toMatch(/nova-scroll\[expand\][^{]*\{[^}]*flex-grow:\s*1;[^}]*min-width:\s*0;/);
    const expandRule = stylesheet.match(/nova-vstack\[expand\],[^{]*\{[^}]*\}/)?.[0];
    expect(expandRule).not.toMatch(/width:\s*100%/);
  });

  it('accepts preset names, bare numbers and wrap keywords', () => {
    const [stack] = mount('<nova-vstack gap="tight">Col</nova-vstack>').children;
    expect(stack.style.getPropertyValue('--nova-stack-gap')).toBe('var(--nova-space-2)');
    stack.gap = '2';
    expect(stack.style.getPropertyValue('--nova-stack-gap')).toBe('2px');
    stack.gap = '0.5rem';
    expect(stack.style.getPropertyValue('--nova-stack-gap')).toBe('0.5rem');

    const [row] = mount('<nova-hstack wrap="reverse">Row</nova-hstack>').children;
    expect(row.style.getPropertyValue('--nova-stack-wrap')).toBe('wrap-reverse');
  });

  it('maps the grid knobs: gap, min-item-size and the fixed column presets stay CSS', () => {
    const [grid] = mount('<nova-grid gap="loose" min-item-size="220px">Cards</nova-grid>').children;
    expect(grid.style.getPropertyValue('--nova-grid-gap')).toBe('var(--nova-space-8)');
    expect(grid.style.getPropertyValue('--nova-grid-min-item')).toBe('220px');

    const [zstack] = mount('<nova-zstack align="start">Layers</nova-zstack>').children;
    expect(zstack.style.getPropertyValue('--nova-zstack-align')).toBe('start');
    const [center] = mount('<nova-center justify="end">Hi</nova-center>').children;
    expect(center.style.getPropertyValue('--nova-center-justify')).toBe('end');
  });

  it('lowers the shrink ratio through layout-priority and drops invalid values', () => {
    const [stack] = mount('<nova-hstack layout-priority="2">Row</nova-hstack>').children;
    expect(stack.style.getPropertyValue('--nova-layout-priority')).toBe('2');
    stack.setAttribute('layout-priority', 'nope');
    expect(stack.style.getPropertyValue('--nova-layout-priority')).toBe('');
  });

  it('styles the SwiftUI negotiation knobs as attribute selectors', () => {
    expect(stylesheet).toMatch(/nova-hstack\[expand\][^{]*\{[^}]*flex-grow: 1/);
    expect(stylesheet).toMatch(/nova-vstack\[fixed\][^{]*\{[^}]*width: max-content/);
    expect(stylesheet).toMatch(/flex-shrink: calc\(1 \/ max\(var\(--nova-layout-priority\), 1\)\)/);
    expect(stylesheet).toMatch(/nova-hstack\[min-item-size\] > \* \{[^}]*var\(--nova-hstack-min-item, 160px\)/);
    expect(stylesheet).toMatch(/nova-vstack\[min-item-size\] > \* \{[^}]*var\(--nova-vstack-min-item, 160px\)/);
    // The kit stylesheet stays unlayered like the rest of the file.
    expect(stylesheet).not.toContain('@layer');
  });

  it('keeps hidden components hidden and turns collapsed sidebars into horizontal navigation', () => {
    expect(stylesheet).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
    // Scoped to a row that an ancestor container stacked; a row that is its
    // own container is marked by the element instead.
    expect(stylesheet).toMatch(/@container \(max-width: 480px\)[\s\S]*?nova-hstack\[collapse\]:not\(\[container\]\) > nova-sidebar\s*\{[^}]*width:\s*100%/);
    expect(stylesheet).toMatch(/nova-hstack\[collapse\]\.nova-collapsed > nova-sidebar\s*\{[^}]*width:\s*100%/);
  });

  it('stays on the plain-CSS fallback when the layout worklet is missing', async () => {
    // jsdom has no CSS Layout API: the element must never claim the upgrade.
    expect('layoutWorklet' in CSS).toBe(false);
    const [layout] = mount('<nova-layout type="circular" gap="4">Ring</nova-layout>').children;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(layout.classList.contains('nova-layout-upgraded')).toBe(false);
    expect(layout.style.getPropertyValue('--nova-layout-type')).toBe('circular');
    expect(layout.style.getPropertyValue('--nova-layout-gap')).toBe('4px');

    const fallback = stylesheet.match(/nova-layout\s*\{[^}]*\}/)?.[0];
    expect(fallback).toContain('display: flex');
    expect(stylesheet).toMatch(/@supports \(display: layout\(nova-layout\)\)/);
    // The worklet ships as a plain module beside the loader, not inside the
    // single-entry library package.
    const worklet = readFileSync(path.join(process.cwd(), 'js/nova-layout-worklet.js'), 'utf8');
    expect(worklet).toContain("registerLayout('nova-layout'");
    expect(worklet).toContain('async intrinsicSizes(children, edges, styleMap)');
    expect(worklet).toContain('async layout(children, edges, constraintSpace, styleMap)');
    expect(worklet).not.toContain('async *layout(');
    expect(worklet).not.toMatch(/eval\(|new Function/);
  });

  it('registers the custom layout before checking its display support', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(CSS, 'layoutWorklet');
    const base = document.createElement('base');
    base.href = 'http://127.0.0.1:5173/tools/novaui-gallery/';
    document.head.append(base);
    let registered = false;
    const addModule = vi.fn(async () => { registered = true; });
    Object.defineProperty(CSS, 'layoutWorklet', {
      configurable: true,
      value: { addModule },
    });
    const supports = vi.spyOn(CSS, 'supports').mockImplementation(() => registered);

    try {
      const [layout] = mount('<nova-layout type="circular">Ring</nova-layout>').children;
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(addModule).toHaveBeenCalledOnce();
      expect(addModule).toHaveBeenCalledWith('http://127.0.0.1:5173/js/nova-layout-worklet.js');
      expect(supports).toHaveBeenCalledWith('display', 'layout(nova-layout)');
      expect(layout.classList.contains('nova-layout-upgraded')).toBe(true);
    } finally {
      supports.mockRestore();
      base.remove();
      if (descriptor) Object.defineProperty(CSS, 'layoutWorklet', descriptor);
      else delete CSS.layoutWorklet;
    }
  });

  it('places intrinsic-sized circular items inside the layout bounds', async () => {
    const source = readFileSync(path.join(process.cwd(), 'js/nova-layout-worklet.js'), 'utf8');
    let Layout;
    runInNewContext(source, {
      registerLayout(name, definition) {
        expect(name).toBe('nova-layout');
        Layout = definition;
      },
    });

    const widths = [44, 36, 38, 42, 40, 34];
    const children = widths.map(width => ({
      intrinsicSizes: async () => ({ minContentSize: width, maxContentSize: width }),
      layoutNextFragment: vi.fn(async ({ fixedInlineSize }) => ({
        inlineSize: fixedInlineSize,
        blockSize: 24,
      })),
    }));
    const layout = new Layout();
    const result = await layout.layout(
      children,
      { inlineStart: 0, inlineEnd: 0 },
      { fixedInlineSize: 160 },
      new Map([['--nova-layout-type', 'circular'], ['--nova-layout-gap', '0px']]),
    );

    expect(children.map(child => child.layoutNextFragment.mock.calls[0][0].fixedInlineSize)).toEqual(widths);
    expect(result.autoBlockSize).toBe(160);
    expect(result.childFragments.every(fragment =>
      fragment.inlineOffset >= 0
      && fragment.blockOffset >= 0
      && fragment.inlineOffset + fragment.inlineSize <= result.autoBlockSize
      && fragment.blockOffset + fragment.blockSize <= result.autoBlockSize)).toBe(true);
  });

  it('reports equal-width layout height through autoBlockSize', async () => {
    const source = readFileSync(path.join(process.cwd(), 'js/nova-layout-worklet.js'), 'utf8');
    let Layout;
    runInNewContext(source, {
      registerLayout(_name, definition) {
        Layout = definition;
      },
    });

    const layout = new Layout();
    const result = await layout.layout(
      [
        { layoutNextFragment: async () => ({ inlineSize: 50, blockSize: 24 }) },
        { layoutNextFragment: async () => ({ inlineSize: 50, blockSize: 32 }) },
        { layoutNextFragment: async () => ({ inlineSize: 50, blockSize: 28 }) },
      ],
      { inlineStart: 0, inlineEnd: 0 },
      { fixedInlineSize: 180 },
      new Map([['--nova-layout-type', 'equal-width'], ['--nova-layout-gap', '4px']]),
    );

    expect(result.autoBlockSize).toBe(32);
  });

  it('reports flow layout height including inter-item gaps', async () => {
    const source = readFileSync(path.join(process.cwd(), 'js/nova-layout-worklet.js'), 'utf8');
    let Layout;
    runInNewContext(source, {
      registerLayout(_name, definition) {
        Layout = definition;
      },
    });

    const layout = new Layout();
    const result = await layout.layout(
      [
        { layoutNextFragment: async () => ({ inlineSize: 80, blockSize: 20 }) },
        { layoutNextFragment: async () => ({ inlineSize: 80, blockSize: 24 }) },
        { layoutNextFragment: async () => ({ inlineSize: 80, blockSize: 16 }) },
      ],
      { inlineStart: 0, inlineEnd: 0 },
      { fixedInlineSize: 120 },
      new Map([['--nova-layout-type', 'flow'], ['--nova-layout-gap', '4px']]),
    );

    expect(result.autoBlockSize).toBe(68);
  });
});

describe('internal reactivity (properties, attributes, batched renders)', () => {
  it('reflects property writes to attributes and follows external attribute edits', () => {
    const [toggle] = mount('<nova-toggle>Wi-Fi</nova-toggle>').children;
    toggle.checked = true;
    expect(toggle.hasAttribute('checked')).toBe(true);
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    // An attribute edit from outside is picked up as the new state.
    toggle.removeAttribute('checked');
    expect(toggle.checked).toBe(false);
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    const [progress] = mount('<nova-progress max="100">').children;
    progress.value = 50;
    expect(progress.getAttribute('value')).toBe('50');
    expect(progress.getAttribute('aria-valuenow')).toBe('50');
    progress.value = null;
    expect(progress.hasAttribute('value')).toBe(false);
    expect(progress.hasAttribute('aria-valuenow')).toBe(false);
    progress.max = 20;
    expect(progress.getAttribute('max')).toBe('20');
  });

  it('gives wrapper inputs a property for every key attribute', () => {
    const [button] = mount('<nova-button>Save</nova-button>').children;
    button.disabled = true;
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    button.disabled = false;
    expect(button.getAttribute('aria-disabled')).toBe('false');

    const [field] = mount('<nova-text-field>Type</nova-text-field>').children;
    field.disabled = true;
    field.readonly = true;
    expect(field.querySelector('input').disabled).toBe(true);
    expect(field.querySelector('input').hasAttribute('readonly')).toBe(true);

    const [slider] = mount('<nova-slider min="0" max="10">').children;
    slider.disabled = true;
    expect(slider.querySelector('input').disabled).toBe(true);
  });

  it('skips reflection and renders when a property is set to its current value', async () => {
    const [toggle] = mount('<nova-toggle checked>Wi-Fi</nova-toggle>').children;
    const mutations = [];
    const observer = new MutationObserver(records => mutations.push(...records));
    observer.observe(toggle, { attributes: true });

    toggle.checked = true;
    toggle.checked = true;
    await settle();
    expect(mutations).toEqual([]);

    // A genuine change reflects exactly once.
    toggle.checked = false;
    await settle();
    const changed = mutations.filter(record => record.attributeName === 'checked');
    expect(changed).toHaveLength(1);
    observer.disconnect();
  });

  it('coalesces several property writes in one turn into a single re-render', async () => {
    const [progress] = mount('<nova-progress value="10" max="100">').children;
    await settle();
    const renders = vi.fn();
    const base = progress.__render.bind(progress);
    progress.__render = () => {
      renders();
      base();
    };

    progress.value = 20;
    progress.value = 30;
    progress.value = 40;
    await settle();
    expect(renders).toHaveBeenCalledTimes(1);
    expect(progress.getAttribute('aria-valuenow')).toBe('40');
  });
});

describe('nova-virtual-list', () => {
  const bigSet = () => Array.from({ length: 1000 }, (_, index) => `item ${index}`);

  it('registers as an element with property parity for its attributes', () => {
    expect(customElements.get('nova-virtual-list')).toBeInstanceOf(Function);
    const [list] = mount('<nova-virtual-list row-height="40" overscan="2">').children;
    expect(list.rowHeight).toBe(40);
    expect(list.overscan).toBe(2);
    list.rowHeight = 20;
    expect(list.getAttribute('row-height')).toBe('20');
  });

  it('renders only the window plus overscan for a large item set', async () => {
    const [list] = mount('<nova-virtual-list row-height="40" overscan="2">').children;
    list.items = bigSet();
    await settle();

    const rows = list.querySelectorAll('.nova-vlist-row');
    expect(rows.length).toBeLessThan(20);
    expect(list.querySelector('.nova-vlist-sizer').style.getPropertyValue('height')).toBe('40000px');
    expect(rows[0].getAttribute('role')).toBe('listitem');
    expect(rows[0].getAttribute('aria-posinset')).toBe('1');
    expect(rows[0].getAttribute('aria-setsize')).toBe('1000');
    expect(rows[0].textContent).toBe('item 0');
    expect(list.visibleRange.first).toBe(0);
    expect(list.visibleRange.last).toBe(rows.length - 1);
  });

  it('moves the window when the list scrolls', async () => {
    const [list] = mount('<nova-virtual-list row-height="40" overscan="2">').children;
    list.items = bigSet();
    await settle();

    list.scrollTop = 100 * 40;
    list.dispatchEvent(new Event('scroll'));
    await settle();
    const rows = list.querySelectorAll('.nova-vlist-row');
    expect(rows[0].textContent).toBe('item 98');
    expect(rows[0].getAttribute('aria-posinset')).toBe('99');
  });

  it('scrolls a row to the start, the centre or the end of the viewport', () => {
    const [list] = mount('<nova-virtual-list row-height="40" overscan="2">').children;
    list.items = bigSet();
    Object.defineProperty(list, 'clientHeight', { value: 240, configurable: true });
    list.scrollToIndex(10, { align: 'center' });
    expect(list.scrollTop).toBe(10 * 40 + 20 - 120);
    list.scrollToIndex(10, { align: 'start' });
    expect(list.scrollTop).toBe(400);
    list.scrollToIndex(10, { align: 'end' });
    expect(list.scrollTop).toBe(10 * 40 + 40 - 240);
    // Never above the first row.
    list.scrollToIndex(1, { align: 'center' });
    expect(list.scrollTop).toBe(0);
  });

  it('renders through the renderItem callback without building HTML from strings', async () => {
    const [list] = mount('<nova-virtual-list row-height="40">').children;
    const hostile = '<img src=x onerror=alert(1)>';
    list.items = [{ name: hostile }];
    list.renderItem = item => item.name;
    await settle();
    let row = list.querySelector('.nova-vlist-row');
    expect(row.querySelector('img')).toBe(null);
    expect(row.textContent).toBe(hostile);

    // Prepared nodes are appended as-is.
    list.renderItem = item => {
      const strong = document.createElement('strong');
      strong.textContent = item.name;
      return strong;
    };
    await settle();
    row = list.querySelector('.nova-vlist-row');
    expect(row.querySelector('strong')?.textContent).toBe(hostile);
  });
});

describe('nova-data-table', () => {
  const columns = [
    { key: 'name', label: 'Name', sortable: true },
    { key: 'size', label: 'Size', sortable: true, align: 'right', width: '80px' },
    { key: 'note', label: 'Note' },
  ];
  const rows = () => [
    { name: 'zeta', size: 30, note: 'last' },
    { name: 'alpha', size: 10, note: 'first' },
    { name: 'mid', size: 20, note: 'middle' },
  ];

  it('only paints the initial cursor while the grid is focused', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(
      /nova-data-table:not\(:focus\):not\(\.nova-focus\) \.nova-table-cell\.nova-table-active\s*\{[^}]*background:\s*transparent;/,
    );
  });

  it('renders a grid with the sticky header contract and the counts', async () => {
    const [table] = mount('<nova-data-table row-height="32">').children;
    table.columns = columns;
    table.items = rows();
    await settle();

    expect(table.getAttribute('role')).toBe('grid');
    expect(table.getAttribute('aria-colcount')).toBe('3');
    expect(table.getAttribute('aria-rowcount')).toBe('4');
    const headers = [...table.querySelectorAll('[role="columnheader"]')];
    expect(headers).toHaveLength(3);
    expect(headers[0].querySelector('button')?.textContent).toBe('Name');
    expect(headers[2].querySelector('button')?.disabled).toBe(true);
    expect(headers[1].style.getPropertyValue('width')).toBe('80px');

    const body = table.querySelector('nova-virtual-list');
    expect(body.getAttribute('role')).toBe('rowgroup');
    expect(body.querySelectorAll('[role="row"]')).toHaveLength(3);
    expect(body.querySelectorAll('[role="row"]')[0].querySelectorAll('.nova-table-cell')).toHaveLength(3);
    expect(table.getAttribute('aria-activedescendant')).toBe(cursorCell(table, 0, 0));
  });

  it('gives every table its own cell ids, so the cursor names a cell of its own grid', async () => {
    const [first, second] = mount('<nova-data-table></nova-data-table><nova-data-table></nova-data-table>').children;
    first.columns = second.columns = [{ key: 'name', label: 'Name' }];
    first.items = second.items = rows();
    await settle();
    const firstIds = [...first.querySelectorAll('.nova-table-cell')].map(cell => cell.id);
    const secondIds = [...second.querySelectorAll('.nova-table-cell')].map(cell => cell.id);
    expect(new Set([...firstIds, ...secondIds]).size).toBe(6);
    expect(first.getAttribute('aria-activedescendant')).toBe(firstIds[0]);
    expect(second.getAttribute('aria-activedescendant')).toBe(secondIds[0]);
    key(second, 'ArrowDown');
    await settle();
    expect(document.getElementById(second.getAttribute('aria-activedescendant')).closest('nova-data-table')).toBe(second);
  });

  it('sorts on header clicks, announces aria-sort and fires sortchange', async () => {
    const [table] = mount('<nova-data-table>').children;
    table.columns = columns;
    table.items = rows();
    await settle();
    const sorts = [];
    table.addEventListener('sortchange', event => sorts.push(event.detail));

    const nameButton = table.querySelector('[role="columnheader"] button');
    nameButton.click();
    await settle();
    expect(sorts).toEqual([{ key: 'name', dir: 'asc' }]);
    let cells = [...table.querySelectorAll('.nova-table-cell')].filter(cell => cell.id.endsWith('-0'));
    expect(cells.map(cell => cell.textContent)).toEqual(['alpha', 'mid', 'zeta']);
    expect(table.querySelector('[aria-sort]')?.getAttribute('aria-sort')).toBe('ascending');

    nameButton.click();
    await settle();
    expect(sorts[1]).toEqual({ key: 'name', dir: 'desc' });
    cells = [...table.querySelectorAll('.nova-table-cell')].filter(cell => cell.id.endsWith('-0'));
    expect(cells.map(cell => cell.textContent)).toEqual(['zeta', 'mid', 'alpha']);

    // The app's own array is never reordered.
    expect(table.items[0].name).toBe('zeta');
  });

  it('aligns a column as documented, by start, center or end as well as left or right', async () => {
    const [table] = mount('<nova-data-table>').children;
    table.columns = [
      { key: 'start', label: 'Start', align: 'start' },
      { key: 'middle', label: 'Middle', align: 'center' },
      { key: 'end', label: 'End', align: 'end' },
      { key: 'left', label: 'Left', align: 'left' },
      { key: 'right', label: 'Right', align: 'right' },
      { key: 'none', label: 'None' },
    ];
    table.items = [{ start: 1, middle: 2, end: 3, left: 4, right: 5, none: 6 }];
    await settle();
    const justify = cell => cell.style.getPropertyValue('justify-content');
    const expected = ['flex-start', 'center', 'flex-end', 'flex-start', 'flex-end', ''];
    expect([...table.querySelectorAll('.nova-vlist-row .nova-table-cell')].map(justify)).toEqual(expected);
    expect([...table.querySelectorAll('.nova-table-columnheader button')].map(justify)).toEqual(expected);
  });

  it('sorts numbers numerically through the sortKey property', async () => {
    const [table] = mount('<nova-data-table>').children;
    table.columns = columns;
    table.items = rows();
    table.sortKey = 'size';
    table.sortDir = 'asc';
    await settle();
    const cells = [...table.querySelectorAll('.nova-table-cell')].filter(cell => cell.id.endsWith('-1'));
    expect(cells.map(cell => cell.textContent)).toEqual(['10', '20', '30']);
    expect(table.querySelector('[role="columnheader"][aria-sort="ascending"]')).toBeTruthy();
  });

  it('moves the cursor with the keyboard and activates cells', async () => {
    const [table] = mount('<nova-data-table>').children;
    table.columns = columns;
    table.items = rows();
    await settle();

    key(table, 'ArrowDown');
    await settle();
    expect(table.getAttribute('aria-activedescendant')).toBe(cursorCell(table, 1, 0));
    key(table, 'ArrowRight');
    await settle();
    expect(table.getAttribute('aria-activedescendant')).toBe(cursorCell(table, 1, 1));

    const activations = [];
    table.addEventListener('cellactivate', event => activations.push(event.detail));
    key(table, 'Enter');
    expect(activations).toEqual([{ row: 1, col: 1, item: table.items[1] }]);

    key(table, 'Home');
    key(table, 'ArrowUp');
    key(table, 'ArrowUp');
    await settle();
    expect(table.getAttribute('aria-activedescendant')).toBe(cursorCell(table, 0, 0));
  });
});

describe('nova-tree', () => {
  const treeItems = () => [
    { id: 'a', label: 'A', children: [
      { id: 'a1', label: 'A1' },
      { id: 'a2', label: 'A2', children: [{ id: 'a2x', label: 'A2x' }] },
    ] },
    { id: 'b', label: 'B' },
  ];

  const mountTree = async () => {
    const [tree] = mount('<nova-tree>').children;
    tree.items = treeItems();
    await settle();
    return tree;
  };

  it('renders visible nodes with levels and expanded state', async () => {
    const tree = await mountTree();
    expect(tree.getAttribute('role')).toBe('tree');
    const items = [...tree.querySelectorAll('[role="treeitem"]')];
    expect(items.map(item => item.textContent.replace('▾', ''))).toEqual(['A', 'A1', 'A2', 'A2x', 'B']);
    expect(items[0].getAttribute('aria-level')).toBe('1');
    expect(items[1].getAttribute('aria-level')).toBe('2');
    expect(items[3].getAttribute('aria-level')).toBe('3');
    expect(items[0].getAttribute('aria-expanded')).toBe('true');
    expect(items[1].hasAttribute('aria-expanded')).toBe(false);
    expect(items[1].querySelector('.nova-tree-chevron-placeholder')).toBeTruthy();
    expect(items[0].querySelector('.nova-tree-chevron')).toBeTruthy();
    expect(items[0].tabIndex).toBe(0);
    expect(items[1].tabIndex).toBe(-1);
  });

  it('keeps the clicked row active when ids are numbers', async () => {
    const [tree] = mount('<nova-tree>').children;
    tree.items = [{ id: 1, label: 'One' }, { id: 2, label: 'Two' }, { id: 3, label: 'Three' }];
    await settle();
    const rows = tree.querySelectorAll('.nova-tree-row');
    rows[2].click();
    expect(tree.__active).toBe(2);
    expect(tree.selectedId).toBe('3');
    await settle();
    // The arrows continue from the clicked row, not from the first one.
    // Focus follows the cursor after the batched render has rebuilt the rows.
    const focusSettled = () => new Promise(resolve => setTimeout(resolve, 0));
    key(document.querySelector('.nova-tree-row'), 'ArrowUp');
    await focusSettled();
    expect(document.activeElement?.dataset.id).toBe('2');
    // The rows were rebuilt by the render, so query them again.
    tree.querySelectorAll('.nova-tree-row')[0].click();
    await settle();
    key(document.querySelector('.nova-tree-row'), 'ArrowDown');
    await focusSettled();
    expect(document.activeElement?.dataset.id).toBe('2');
  });

  it('moves with the arrows, expands, collapses and jumps to the parent', async () => {
    const tree = await mountTree();
    const rows = () => [...tree.querySelectorAll('[role="treeitem"]')];

    key(tree, 'ArrowDown');
    await settle();
    expect(rows()[1].tabIndex).toBe(0);
    expect(document.activeElement).toBe(rows()[1]);

    // ArrowRight on the open A2 enters its first child.
    key(tree, 'ArrowDown');
    await settle();
    key(tree, 'ArrowRight');
    await settle();
    expect(rows().map(row => row.dataset.id)).toEqual(['a', 'a1', 'a2', 'a2x', 'b']);
    expect(document.activeElement).toBe(rows()[3]);

    // ArrowLeft on a leaf jumps to its parent, again collapses it.
    key(tree, 'ArrowLeft');
    await settle();
    expect(document.activeElement).toBe(rows()[2]);
    key(tree, 'ArrowLeft');
    await settle();
    expect(rows()).toHaveLength(4);
    const a2 = rows().find(row => row.dataset.id === 'a2');
    expect(a2.getAttribute('aria-expanded')).toBe('false');

    key(tree, 'ArrowRight');
    await settle();
    expect(rows()).toHaveLength(5);
    expect(rows().find(row => row.dataset.id === 'a2').getAttribute('aria-expanded')).toBe('true');
  });

  it('selects with Enter and click, and the chevron toggles without selecting', async () => {
    const tree = await mountTree();
    const selections = [];
    tree.addEventListener('select', event => selections.push(event.detail));

    key(tree, ' ');
    await settle();
    // Single select keeps id/item, and ids/items mirror the choice as arrays
    // so multi-select consumers read one shape.
    expect(selections).toEqual([{ id: 'a', ids: ['a'], item: treeItems()[0], items: [treeItems()[0]] }]);
    expect(tree.selectedId).toBe('a');
    expect(tree.querySelector('[aria-selected="true"]')?.dataset.id).toBe('a');

    const chevron = tree.querySelector('.nova-tree-chevron');
    chevron.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(selections).toHaveLength(1);
    expect(tree.querySelector('[aria-expanded="false"]')).toBeTruthy();
  });
});

describe('nova-file-drop', () => {
  it('reflects disabled set after connection', () => {
    const [drop] = mount('<nova-file-drop label="Drop here"></nova-file-drop>').children;
    expect(drop.getAttribute('tabindex')).toBe('0');
    drop.setAttribute('disabled', '');
    expect(drop.getAttribute('aria-disabled')).toBe('true');
    expect(drop.hasAttribute('tabindex')).toBe(false);
    drop.removeAttribute('disabled');
    expect(drop.getAttribute('aria-disabled')).toBe('false');
    expect(drop.getAttribute('tabindex')).toBe('0');
  });


  it('uses the NovaByte picker and preserves the File-based event contract', async () => {
    const pickOpen = vi.fn().mockResolvedValue({
      success: true,
      file: { name: 'notes.txt', content: 'hello', mimeType: 'text/plain', size: 5 },
      files: [{ name: 'notes.txt', content: 'hello', mimeType: 'text/plain', size: 5 }],
    });
    globalThis.novaOS = { dialog: { pickOpen } };
    const [drop] = mount('<nova-file-drop accept=".txt" multiple></nova-file-drop>').children;
    const chosen = vi.fn();
    drop.addEventListener('filechoose', chosen);

    drop.click();
    await vi.waitFor(() => expect(chosen).toHaveBeenCalledTimes(1));

    expect(pickOpen).toHaveBeenCalledWith({ accept: '.txt', multiple: true });
    expect(drop.files[0]).toBeInstanceOf(File);
    expect(drop.files[0].name).toBe('notes.txt');
    expect(drop.files[0].type).toBe('text/plain');
    expect(chosen.mock.calls[0][0].detail.files[0]).toBe(drop.files[0]);
  });

  it('opens the NovaByte picker from Enter and Space', () => {
    const pickOpen = vi.fn().mockResolvedValue({ cancelled: true });
    globalThis.novaOS = { dialog: { pickOpen } };
    const [drop] = mount('<nova-file-drop></nova-file-drop>').children;

    for (const keyName of ['Enter', ' ']) {
      const event = new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true });
      drop.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }

    expect(pickOpen).toHaveBeenCalledTimes(2);
  });

  it('decodes base64 picker content and does not announce cancellation', async () => {
    const pickOpen = vi.fn()
      .mockResolvedValueOnce({
        success: true,
        files: [{ name: 'bytes.bin', content: 'AQID', encoding: 'base64', mimeType: 'application/octet-stream' }],
      })
      .mockResolvedValueOnce({ cancelled: true });
    globalThis.novaOS = { dialog: { pickOpen } };
    const [drop] = mount('<nova-file-drop multiple></nova-file-drop>').children;
    const chosen = vi.fn();
    drop.addEventListener('filechoose', chosen);

    drop.click();
    await vi.waitFor(() => expect(chosen).toHaveBeenCalledTimes(1));
    expect(drop.files[0].size).toBe(3);
    const bytes = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve([...new Uint8Array(reader.result)]);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(drop.files[0]);
    });
    expect(bytes).toEqual([1, 2, 3]);

    drop.click();
    await Promise.resolve();
    expect(chosen).toHaveBeenCalledTimes(1);
  });

  it('reports picker failures and does not silently fall back to the native picker', async () => {
    const pickOpen = vi.fn().mockRejectedValue(new Error('picker unavailable'));
    globalThis.novaOS = { dialog: { pickOpen } };
    const [drop] = mount('<nova-file-drop></nova-file-drop>').children;
    const input = drop.querySelector('input');
    const nativeClick = vi.spyOn(input, 'click');
    const failed = vi.fn();
    drop.addEventListener('fileerror', failed);

    drop.click();
    await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));

    expect(failed.mock.calls[0][0].detail.error.message).toBe('picker unavailable');
    expect(nativeClick).not.toHaveBeenCalled();
  });

  it('uses the native picker when NovaByte is unavailable and keeps drop handling', () => {
    const [drop] = mount('<nova-file-drop></nova-file-drop>').children;
    const input = drop.querySelector('input');
    const nativeClick = vi.spyOn(input, 'click').mockImplementation(() => {});

    drop.click();
    expect(nativeClick).toHaveBeenCalledTimes(1);

    drop.disabled = true;
    drop.click();
    key(drop, 'Enter');
    expect(nativeClick).toHaveBeenCalledTimes(1);

    drop.disabled = false;
    const file = new File(['dropped'], 'drop.txt', { type: 'text/plain' });
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [file] } });
    drop.dispatchEvent(event);

    expect(drop.files).toEqual([file]);
  });
});

describe('text without spaces', () => {
  it('wraps inside tags, chips, the tooltip and the teaching tip', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-chip,\s*\.nova-tag\s*\{[^}]*max-width:\s*100%;[^}]*overflow-wrap:\s*anywhere;/);
    expect(stylesheet).toMatch(/nova-tooltip\s*\{[^}]*max-width:\s*260px;[^}]*overflow-wrap:\s*anywhere;/);
    expect(stylesheet).toMatch(/nova-teaching-tip\s*\{[^}]*overflow-wrap:\s*anywhere;/);
  });

  it('wraps inside the file drop zone', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stylesheet).toMatch(/nova-file-drop\s*\{[^}]*overflow-wrap:\s*anywhere;/);
  });
});

describe('nova-breadcrumb and long names', () => {
  it('wraps a current crumb with a long or unbreakable name inside the row', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-ui/nova-ui.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    // A crumb is a flex item: without min-width 0 it stays as wide as its
    // longest word and draws past the end of the row, separator included.
    expect(stylesheet).toMatch(/nova-crumb\s*\{[^}]*min-width:\s*0;[^}]*overflow-wrap:\s*anywhere;/);
  });
});

describe('nova-teaching-tip', () => {
  it('keeps placing itself on a window resize after a move', () => {
    const host = mount('<nova-button id="b">Search</nova-button><div><nova-teaching-tip id="tip" target="#b" open>Type to search.</nova-teaching-tip></div>');
    const tip = host.querySelector('#tip');
    const renders = vi.spyOn(tip, 'render');
    expect(tip.getAttribute('role')).toBe('dialog');
    window.dispatchEvent(new Event('resize'));
    expect(renders).toHaveBeenCalledTimes(1);
    tip.remove();
    document.body.append(tip);
    renders.mockClear();
    window.dispatchEvent(new Event('resize'));
    expect(renders).toHaveBeenCalledTimes(1);
    tip.remove();
    renders.mockClear();
    window.dispatchEvent(new Event('resize'));
    expect(renders).not.toHaveBeenCalled();
  });
  it('follows a change of its heading and keeps a name the app gave it', () => {
    const [plain, named] = mount('<nova-teaching-tip id="tip" target="#x" heading="Find" open>Text</nova-teaching-tip>'
      + '<nova-teaching-tip id="named" target="#x" heading="Find" aria-label="Search help" open>Text</nova-teaching-tip>').children;
    expect(plain.querySelector('strong').textContent).toBe('Find');
    expect(plain.getAttribute('aria-label')).toBe('Find');
    plain.setAttribute('heading', 'Narrow the results');
    expect(plain.querySelector('strong').textContent).toBe('Narrow the results');
    expect(plain.getAttribute('aria-label')).toBe('Narrow the results');
    // Without a heading the dialog still has a name.
    plain.setAttribute('heading', '');
    expect(plain.getAttribute('aria-label')).toBe('Tip');
    plain.setAttribute('aria-label', 'A name of the app');
    plain.setAttribute('heading', 'Later');
    expect(plain.getAttribute('aria-label')).toBe('A name of the app');
    expect(named.getAttribute('aria-label')).toBe('Search help');
    named.setAttribute('heading', 'Other');
    expect(named.getAttribute('aria-label')).toBe('Search help');
    expect(named.querySelector('strong').textContent).toBe('Other');
  });
});

describe('nova-teaching-tip placement', () => {
  it('places itself by the containing block a transformed ancestor gives it', () => {
    const host = mount('<button id="tip-target">Search</button><nova-teaching-tip target="#tip-target" open>Type to search.</nova-teaching-tip>');
    const tip = host.querySelector('nova-teaching-tip');
    // Inside an app window (transform: scale(1)) fixed coordinates count
    // from the window: the tip's 0,0 is 300,200 into the viewport.
    tip.getBoundingClientRect = () => ({ left: 300, top: 200, right: 566, bottom: 265, width: 266, height: 65 });
    host.querySelector('#tip-target').getBoundingClientRect = () => ({ left: 340, top: 240, right: 418, bottom: 272, width: 78, height: 32 });
    tip.render();
    expect(tip.style.left).toBe('40px');
    expect(tip.style.top).toBe('82px');
  });
});

describe('nova-pips-pager', () => {
  it('draws one pip per page, keeps the selected one in the tab order and moves with the arrow keys', () => {
    const [pager] = mount('<nova-pips-pager count="4" selected="1" aria-label="Pages"></nova-pips-pager>').children;
    const changes = [];
    pager.addEventListener('change', event => changes.push(event.detail.selected));
    expect(pager.getAttribute('role')).toBe('group');
    expect(pager.children.length).toBe(4);
    const stops = () => [...pager.children].map(pip => pip.tabIndex);
    expect(stops()).toEqual([-1, 0, -1, -1]);
    expect(pager.children[1].getAttribute('aria-label')).toBe('Page 2');
    expect(pager.children[1].getAttribute('aria-current')).toBe('true');
    key(pager, 'ArrowRight');
    key(pager, 'ArrowRight');
    expect(pager.selected).toBe(3);
    expect(stops()).toEqual([-1, -1, -1, 0]);
    key(pager, 'ArrowLeft');
    key(pager, 'ArrowLeft');
    key(pager, 'ArrowLeft');
    key(pager, 'ArrowLeft');
    expect(pager.selected).toBe(0);
    // The last one had nothing to move to.
    expect(changes).toEqual([2, 3, 2, 1, 0]);
    pager.children[2].click();
    expect(pager.selected).toBe(2);
    expect(stops()).toEqual([-1, -1, 0, -1]);
    pager.setAttribute('count', '2');
    expect(pager.children.length).toBe(2);
    expect(stops()).toEqual([-1, 0]);
  });

  it('ignores arrow keys and clicks when it has no pips', () => {
    const [pager] = mount('<nova-pips-pager count="0"></nova-pips-pager>').children;
    const changes = vi.fn();
    pager.addEventListener('change', changes);
    expect(() => { key(pager, 'ArrowRight'); key(pager, 'ArrowLeft'); }).not.toThrow();
    expect(pager.getAttribute('selected')).toBe(null);
    expect(changes).not.toHaveBeenCalled();
    // A pip that was clicked just before the count dropped.
    const pip = document.createElement('button');
    pip.dataset.page = '0';
    pager.append(pip);
    pager.setAttribute('count', '1');
    pip.click();
    expect(pager.selected).toBe(0);
    expect(changes).not.toHaveBeenCalled();
  });

  it('keeps the selected page on the last pip when the count shrinks below it', () => {
    const [pager] = mount('<nova-pips-pager count="5" selected="3"></nova-pips-pager>').children;
    pager.setAttribute('count', '2');
    expect(pager.selected).toBe(1);
    expect([...pager.children].map(pip => pip.tabIndex)).toEqual([-1, 0]);
    expect(pager.children[1].getAttribute('aria-current')).toBe('true');
    // The page comes back when the count grows again.
    pager.setAttribute('count', '5');
    expect(pager.selected).toBe(1);
    pager.selected = 4;
    expect(pager.children[4].tabIndex).toBe(0);
  });
});

describe('nova-rating', () => {
  it('fires change only when the value changes', () => {
    const [rating] = mount('<nova-rating value="0" aria-label="Rating"></nova-rating>').children;
    const changes = [];
    rating.addEventListener('change', event => changes.push(event.detail.value));
    expect(rating.getAttribute('role')).toBe('slider');
    expect(rating.getAttribute('aria-valuemin')).toBe('0');
    expect(rating.getAttribute('aria-valuemax')).toBe('5');
    expect(rating.getAttribute('aria-valuenow')).toBe('0');
    expect(rating.children.length).toBe(5);
    expect(rating.children[0].textContent).toBe('☆');
    // Already at the lowest value.
    key(rating, 'ArrowLeft');
    expect(changes).toEqual([]);
    rating.children[2].click();
    expect(changes).toEqual([3]);
    expect(rating.getAttribute('aria-valuenow')).toBe('3');
    expect(rating.children[2].textContent).toBe('★');
    // The same star again.
    rating.children[2].click();
    expect(changes).toEqual([3]);
    key(rating, 'ArrowRight');
    key(rating, 'ArrowRight');
    // Already at the highest value.
    key(rating, 'ArrowRight');
    expect(changes).toEqual([3, 4, 5]);
    expect(rating.value).toBe(5);
  });
});

describe('children added to a sheet, modal or disclosure after a move', () => {
  const move = element => { element.remove(); document.body.append(element); return element; };
  const adopted = () => new Promise(resolve => queueMicrotask(resolve));

  it('sheet: they land in the panel', async () => {
    const sheet = move(mount('<nova-sheet open><p>First</p></nova-sheet>').children[0]);
    const later = document.createElement('p');
    later.textContent = 'Later';
    sheet.append(later);
    await adopted();
    expect(sheet.querySelector('.nova-sheet-panel').contains(later)).toBe(true);
    expect([...sheet.children].map(child => child.className)).toEqual(['nova-sheet-panel']);
  });

  it('modal: they land in the dialog', async () => {
    const modal = move(mount('<nova-modal open><p>First</p></nova-modal>').children[0]);
    const later = document.createElement('p');
    later.textContent = 'Later';
    modal.append(later);
    await adopted();
    expect(modal.querySelector('dialog').contains(later)).toBe(true);
    expect([...modal.children].map(child => child.className)).toEqual(['nova-modal-panel']);
  });

  it('modal: an open one is shown modally again, without reporting a close', async () => {
    const modal = mount('<nova-modal open><p>First</p></nova-modal>').children[0];
    const dialog = modal.querySelector('dialog');
    // jsdom gives a dialog no API; the browser's is emulated on the element.
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    dialog.close = vi.fn(() => dialog.removeAttribute('open'));
    const closed = vi.fn();
    modal.addEventListener('close', closed);
    move(modal);
    // The browser drops a dialog's modality when it leaves the document,
    // and showModal needs a closed dialog.
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(closed).not.toHaveBeenCalled();
  });

  it('disclosure: they land in the body', async () => {
    const disclosure = move(mount('<nova-disclosure open heading="More"><p>First</p></nova-disclosure>').children[0]);
    const later = document.createElement('p');
    later.textContent = 'Later';
    disclosure.append(later);
    await adopted();
    expect(disclosure.querySelector('.nova-disclosure-body').contains(later)).toBe(true);
    expect([...disclosure.children].map(child => child.className)).toEqual(['nova-disclosure-header', 'nova-disclosure-body']);
  });
});
