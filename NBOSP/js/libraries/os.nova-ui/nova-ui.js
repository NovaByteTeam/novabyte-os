'use strict';

// os.nova-ui — shared UI kit. Tokens live in nova-ui.css; this file keeps
// them in sync for sandboxed guests and registers the <nova-*> elements.
//
// Elements use light DOM on purpose: the library's stylesheet is injected as a
// plain <style>, which would not reach into a shadow root, and apps can still
// override a control with ordinary CSS.

const API_VERSION = 1;

// Host variable (as exposed in appearance.tokens) -> public --nova-* name.
// The host owns the whitelist of variables it hands out; a name missing from
// the payload just leaves the CSS fallback in place.
const TOKEN_MAP = Object.freeze({
  '--bg-base': '--nova-bg',
  '--bg-elevated': '--nova-bg-elevated',
  '--bg-sunken': '--nova-bg-sunken',
  '--bg-hover': '--nova-bg-hover',
  '--text-primary': '--nova-text',
  '--text-secondary': '--nova-text-2',
  '--text-muted': '--nova-text-muted',
  '--text-danger': '--nova-danger',
  '--text-success': '--nova-success',
  '--text-warning': '--nova-warning',
  '--accent': '--nova-accent',
  '--accent-hover': '--nova-accent-hover',
  '--accent-muted': '--nova-accent-muted',
  '--text-on-accent': '--nova-on-accent',
  '--border-subtle': '--nova-border-subtle',
  '--border-default': '--nova-border',
  '--border-strong': '--nova-border-strong',
  '--r-sm': '--nova-r-sm',
  '--r-md': '--nova-r-md',
  '--r-lg': '--nova-r-lg',
  '--r-xs': '--nova-r-control',
  '--shadow-sm': '--nova-elevation-1',
  '--shadow-md': '--nova-elevation-2',
  '--shadow-lg': '--nova-elevation-3',
  '--font-ui': '--nova-font',
  '--font-size': '--nova-font-size',
  '--t-fast': '--nova-t-fast',
  '--t-normal': '--nova-t',
});

const hasDom = typeof document !== 'undefined' && typeof customElements !== 'undefined';

function applyAppearance(appearance, root = document.documentElement) {
  if (!appearance || typeof appearance !== 'object') return;

  const tokens = appearance.tokens;
  if (tokens && typeof tokens === 'object') {
    for (const [hostName, novaName] of Object.entries(TOKEN_MAP)) {
      if (typeof tokens[hostName] === 'string' && tokens[hostName]) {
        root.style.setProperty(novaName, tokens[hostName]);
      }
    }
    if (typeof tokens['color-scheme'] === 'string' && tokens['color-scheme']) {
      root.style.colorScheme = tokens['color-scheme'];
    }
  }

  // Flags drive CSS through attributes so components never branch on them.
  root.dataset.novaMotion = appearance.reduceMotion === true ? 'reduced' : 'full';
  root.dataset.novaContrast = appearance.highContrast === true ? 'high' : 'normal';
  // The style is default when absent: no attribute, no override.
  if (appearance.novaStyle === 'flat') root.dataset.novaStyle = 'flat';
  else delete root.dataset.novaStyle;
}

function syncDisabled(element) {
  const disabled = element.hasAttribute('disabled');
  element.setAttribute('aria-disabled', String(disabled));
  if (disabled) element.removeAttribute('tabindex');
  else if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '0');
}

function makeActivatable(element, { role, activate }) {
  if (!element.hasAttribute('role')) element.setAttribute('role', role);
  syncDisabled(element);

  // Capture phase on the element itself, so a disabled control swallows
  // programmatic .click() calls too, not just pointer events.
  element.addEventListener('click', event => {
    if (element.hasAttribute('disabled')) {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  }, true);

  element.addEventListener('click', () => activate());
  element.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!element.hasAttribute('disabled')) element.click();
  });
}

// Roving tabindex plus arrow-key navigation for list-like containers. Only
// one item is in the tab order (the selected one, else the first enabled).
function rovingGroup(container, selector, { horizontal = false, followFocus = false } = {}) {
  const enabled = () => Array.from(container.querySelectorAll(selector))
    .filter(item => !item.hasAttribute('disabled'));

  const setStop = stop => {
    for (const item of enabled()) item.setAttribute('tabindex', item === stop ? '0' : '-1');
  };

  const refresh = () => {
    const items = enabled();
    setStop(items.find(item => item.hasAttribute('selected')) || items[0]);
  };

  const onFocusIn = event => {
    const item = event.target.closest?.(selector);
    if (item && !item.hasAttribute('disabled')) setStop(item);
  };

  const next = horizontal ? 'ArrowRight' : 'ArrowDown';
  const previous = horizontal ? 'ArrowLeft' : 'ArrowUp';
  const onKeyDown = event => {
    const items = enabled();
    const index = items.indexOf(event.target.closest?.(selector));
    if (index < 0) return;
    let target;
    if (event.key === next) target = items[(index + 1) % items.length];
    else if (event.key === previous) target = items[(index - 1 + items.length) % items.length];
    else if (event.key === 'Home') target = items[0];
    else if (event.key === 'End') target = items[items.length - 1];
    else return;
    event.preventDefault();
    target.focus();
    if (followFocus) target.click();
  };

  // tabindex writes are not observed, so refresh() cannot retrigger itself.
  const observer = new MutationObserver(refresh);
  observer.observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['selected', 'disabled'],
  });
  container.addEventListener('focusin', onFocusIn);
  container.addEventListener('keydown', onKeyDown);
  refresh();

  return () => {
    observer.disconnect();
    container.removeEventListener('focusin', onFocusIn);
    container.removeEventListener('keydown', onKeyDown);
  };
}

function exclusiveSelect(group, selector, chosen) {
  for (const item of group.querySelectorAll(selector)) {
    item.toggleAttribute('selected', item === chosen);
  }
}

if (hasDom) {
  class NovaButton extends HTMLElement {
    static get observedAttributes() { return ['disabled']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      makeActivatable(this, { role: 'button', activate() {} });
    }

    attributeChangedCallback() { if (this.__novaReady) syncDisabled(this); }
  }

  class NovaToggle extends HTMLElement {
    static get observedAttributes() { return ['checked', 'disabled']; }

    get checked() { return this.hasAttribute('checked'); }
    set checked(value) { this.toggleAttribute('checked', Boolean(value)); }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('aria-checked', String(this.checked));
      makeActivatable(this, {
        role: 'switch',
        activate: () => {
          this.checked = !this.checked;
          this.dispatchEvent(new Event('change', { bubbles: true }));
        },
      });
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'checked') this.setAttribute('aria-checked', String(this.checked));
      else syncDisabled(this);
    }
  }

  // The label text is the element's own content; the box is a ::before.
  // packages and users build label > input[type=checkbox] + span rows by
  // hand today; this is the drop-in for them.
  class NovaCheckbox extends HTMLElement {
    static get observedAttributes() { return ['checked', 'disabled']; }

    get checked() { return this.hasAttribute('checked'); }
    set checked(value) { this.toggleAttribute('checked', Boolean(value)); }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('aria-checked', String(this.checked));
      makeActivatable(this, {
        role: 'checkbox',
        activate: () => {
          this.checked = !this.checked;
          this.dispatchEvent(new Event('change', { bubbles: true }));
        },
      });
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'checked') this.setAttribute('aria-checked', String(this.checked));
      else syncDisabled(this);
    }
  }

  // nova-list and nova-sidebar share behaviour; they only differ in styling.
  class NovaListBase extends HTMLElement {
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'listbox');
      this.__novaStop = rovingGroup(this, 'nova-list-item');
    }

    disconnectedCallback() {
      this.__novaStop?.();
      this.__novaStop = null;
    }
  }
  class NovaList extends NovaListBase {}
  class NovaSidebar extends NovaListBase {}

  class NovaListItem extends HTMLElement {
    static get observedAttributes() { return ['selected', 'disabled']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('aria-selected', String(this.hasAttribute('selected')));
      makeActivatable(this, { role: 'option', activate: () => this.choose() });
    }

    // Selection is single-choice within the nearest list or sidebar.
    choose() {
      if (this.hasAttribute('selected')) return;
      const group = this.closest('nova-list, nova-sidebar');
      if (!group) return;
      exclusiveSelect(group, 'nova-list-item', this);
      this.dispatchEvent(new CustomEvent('select', {
        bubbles: true,
        detail: { value: this.getAttribute('value') },
      }));
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'selected') this.setAttribute('aria-selected', String(this.hasAttribute('selected')));
      else syncDisabled(this);
    }
  }

  class NovaSegmented extends HTMLElement {
    get value() {
      const segment = this.querySelector('nova-segment[selected]');
      return segment ? segment.getAttribute('value') : null;
    }

    set value(next) {
      for (const segment of this.querySelectorAll('nova-segment')) {
        segment.toggleAttribute('selected', segment.getAttribute('value') === String(next));
      }
    }

    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'radiogroup');
      this.__novaStop = rovingGroup(this, 'nova-segment', { horizontal: true, followFocus: true });
    }

    disconnectedCallback() {
      this.__novaStop?.();
      this.__novaStop = null;
    }

    choose(segment) {
      if (segment.hasAttribute('selected')) return;
      exclusiveSelect(this, 'nova-segment', segment);
      this.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  class NovaSegment extends HTMLElement {
    static get observedAttributes() { return ['selected', 'disabled']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('aria-checked', String(this.hasAttribute('selected')));
      makeActivatable(this, {
        role: 'radio',
        activate: () => this.closest('nova-segmented')?.choose(this),
      });
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'selected') this.setAttribute('aria-checked', String(this.hasAttribute('selected')));
      else syncDisabled(this);
    }
  }

  // No value attribute means indeterminate.
  class NovaProgress extends HTMLElement {
    static get observedAttributes() { return ['value', 'max']; }

    get value() { return this.hasAttribute('value') ? Number(this.getAttribute('value')) : null; }
    set value(next) {
      if (next === null || next === undefined) this.removeAttribute('value');
      else this.setAttribute('value', String(next));
    }

    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'progressbar');
      this.__novaReady = true;
      this.render();
    }

    attributeChangedCallback() { if (this.__novaReady) this.render(); }

    render() {
      if (!this.hasAttribute('value')) {
        this.removeAttribute('aria-valuenow');
        this.style.removeProperty('--nova-progress');
        return;
      }
      const max = Number(this.getAttribute('max')) > 0 ? Number(this.getAttribute('max')) : 100;
      const value = Math.min(Math.max(Number(this.getAttribute('value')) || 0, 0), max);
      this.setAttribute('aria-valuemin', '0');
      this.setAttribute('aria-valuemax', String(max));
      this.setAttribute('aria-valuenow', String(value));
      this.style.setProperty('--nova-progress', `${(value / max) * 100}%`);
    }
  }

  const ELEMENTS = {
    'nova-button': NovaButton,
    'nova-toggle': NovaToggle,
    'nova-list': NovaList,
    'nova-sidebar': NovaSidebar,
    'nova-list-item': NovaListItem,
    'nova-segmented': NovaSegmented,
    'nova-segment': NovaSegment,
    'nova-progress': NovaProgress,
    'nova-checkbox': NovaCheckbox,
  };
  for (const [name, constructor] of Object.entries(ELEMENTS)) {
    if (!customElements.get(name)) customElements.define(name, constructor);
  }
}

// Sandboxed guests get tokens over the appearance bridge. Trusted host-DOM
// apps have no window.nova and already inherit the host's variables via the
// CSS fallbacks, so there is nothing to connect.
const ready = (async () => {
  const appearance = hasDom ? globalThis.nova?.appearance : null;
  if (typeof appearance?.subscribe !== 'function') return false;
  try {
    // subscribe() calls back immediately with the current appearance, then on
    // every change.
    await appearance.subscribe(applyAppearance);
    return true;
  } catch (error) {
    console.warn('[NovaUI] appearance unavailable, using default tokens:', error);
    return false;
  }
})();

const NovaUI = Object.freeze({
  api: API_VERSION,
  tokens: Object.freeze(Object.values(TOKEN_MAP)),
  applyAppearance,
  ready,
});

export { NovaUI };
