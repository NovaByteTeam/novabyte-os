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

function syncDisabled(element) {
  const disabled = element.hasAttribute('disabled');
  element.setAttribute('aria-disabled', String(disabled));
  if (disabled) element.removeAttribute('tabindex');
  else if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '0');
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

  if (!customElements.get('nova-button')) customElements.define('nova-button', NovaButton);
  if (!customElements.get('nova-toggle')) customElements.define('nova-toggle', NovaToggle);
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
