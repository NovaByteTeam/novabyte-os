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
  '--font-mono': '--nova-font-mono',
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
  root.dataset.novaTransparency =
    appearance.transparentSurfaces === false || appearance.highContrast === true
      ? 'reduced'
      : 'full';
  // The style is default when absent: no attribute, no override.
  if (appearance.novaStyle === 'flat') root.dataset.novaStyle = 'flat';
  else delete root.dataset.novaStyle;
}

function applyNativeControls(root) {
  if (!root || root.nodeType !== Node.ELEMENT_NODE) {
    throw new TypeError('applyNativeControls: root must be an element');
  }

  const previous = root.getAttribute('data-nova-ui-controls');
  root.setAttribute('data-nova-ui-controls', '');
  return () => {
    if (previous === null) root.removeAttribute('data-nova-ui-controls');
    else root.setAttribute('data-nova-ui-controls', previous);
  };
}

  // The host of a wrapped input is a plain element, so aria-label and
  // aria-labelledby written on it name nothing: assistive technology reads
  // the native control inside. Both are mirrored onto that control. Only a
  // value written here is removed again, so a name that nova-row or nova-field
  // put on the control directly is left alone; a name written here does take
  // precedence over the label a field wrote (aria-labelledby outranks
  // aria-label, so that label is dropped first).
  const NOVA_LABEL_ATTRIBUTES = ['aria-label', 'aria-labelledby'];
  function novaMirrorLabel(host, control) {
    if (!control) return;
    const written = control.__novaMirroredLabel ?? (control.__novaMirroredLabel = {});
    for (const name of NOVA_LABEL_ATTRIBUTES) {
      const value = host.getAttribute(name);
      if (value !== null) {
        const fieldLabel = control.__novaFieldLabel;
        if (fieldLabel) {
          if (control.getAttribute('aria-labelledby') === fieldLabel) control.removeAttribute('aria-labelledby');
          control.__novaFieldLabel = null;
        }
        control.setAttribute(name, value);
        written[name] = value;
      } else if (written[name] !== undefined && control.getAttribute(name) === written[name]) {
        control.removeAttribute(name);
        delete written[name];
      }
    }
  }

  function syncDisabled(element) {
  const disabled = element.hasAttribute('disabled');
  element.setAttribute('aria-disabled', String(disabled));
  if (disabled) element.removeAttribute('tabindex');
  else if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '0');
}

function createNovaCloseIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('nova-close-icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M6 6L18 18M18 6L6 18');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2.5');
  path.setAttribute('stroke-linecap', 'round');
  svg.append(path);
  return svg;
}

// The eye on a password field's reveal button. `hidden` adds the slash of
// the eye-off form, for the state in which the text is showing.
function createNovaEyeIcon(hidden) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('nova-reveal-icon');
  const stroke = d => {
    const path = document.createElementNS(namespace, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
  };
  stroke('M2 12c2.7-5 6-7 10-7s7.3 2 10 7c-2.7 5-6 7-10 7s-7.3-2-10-7z');
  stroke('M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z');
  if (hidden) stroke('M4 4l16 16');
  return svg;
}

// A user-initiated flip of a checked control. `beforechange` fires first
// with the proposed state and is cancelable — an app can veto the flip with
// event.preventDefault(), or a factory-provided onBeforeChange returning
// false. Only interactive flips come through here, so a programmatic
// `checked` write still never fires `change`, which reports the new state
// in its detail as beforechange reports the proposed one.
function requestFlip(element, { onBeforeChange } = {}) {
  const proposed = !element.checked;
  const request = new CustomEvent('beforechange', {
    bubbles: true,
    cancelable: true,
    detail: { checked: proposed },
  });
  element.dispatchEvent(request);
  if (request.defaultPrevented) return;
  if (typeof onBeforeChange === 'function' && onBeforeChange(proposed) === false) return;
  element.checked = proposed;
  element.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: { checked: proposed } }));
}

function makeActivatable(element, { role, activate }) {
  if (!element.hasAttribute('role')) element.setAttribute('role', role);
  syncDisabled(element);
  if (element.hasAttribute('busy')) element.setAttribute('aria-busy', 'true');

  // Capture phase on the element itself, so a disabled or busy control
  // swallows programmatic .click() calls too, not just pointer events.
  element.addEventListener('click', event => {
    if (element.hasAttribute('disabled') || element.hasAttribute('busy')) {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  }, true);

  element.addEventListener('click', () => activate());
  element.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!element.hasAttribute('disabled') && !element.hasAttribute('busy')) element.click();
  });
}

// Roving tabindex plus arrow-key navigation for list-like containers. Only
// one item is in the tab order (the selected one, else the first enabled).
// `vertical` adds ArrowUp/ArrowDown beside the horizontal pair, for a row
// that wraps; `isDisabled` lets a group speak for its items as well, and
// `followFocus` may be a function when selecting on focus depends on a
// mode that can change.
function rovingGroup(container, selector, {
  horizontal = false, vertical = false, followFocus = false,
  isDisabled = item => item.hasAttribute('disabled'),
} = {}) {
  const enabled = () => Array.from(container.querySelectorAll(selector)).filter(item => !isDisabled(item));

  const setStop = stop => {
    for (const item of enabled()) item.setAttribute('tabindex', item === stop ? '0' : '-1');
  };

  const refresh = () => {
    const items = enabled();
    setStop(items.find(item => item.hasAttribute('selected') || item.hasAttribute('checked')) || items[0]);
  };

  const onFocusIn = event => {
    const item = event.target.closest?.(selector);
    if (item && !isDisabled(item)) setStop(item);
  };

  const forward = [], backward = [];
  if (horizontal) forward.push('ArrowRight'), backward.push('ArrowLeft');
  if (vertical) forward.push('ArrowDown'), backward.push('ArrowUp');
  if (!forward.length) forward.push('ArrowDown'), backward.push('ArrowUp');
  const onKeyDown = event => {
    const items = enabled();
    const index = items.indexOf(event.target.closest?.(selector));
    if (index < 0) return;
    let target;
    if (forward.includes(event.key)) target = items[(index + 1) % items.length];
    else if (backward.includes(event.key)) target = items[(index - 1 + items.length) % items.length];
    else if (event.key === 'Home') target = items[0];
    else if (event.key === 'End') target = items[items.length - 1];
    else return;
    event.preventDefault();
    target.focus();
    if (typeof followFocus === 'function' ? followFocus() : followFocus) target.click();
  };

  // tabindex writes are not observed, so refresh() cannot retrigger itself.
  const observer = new MutationObserver(refresh);
  observer.observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['selected', 'checked', 'disabled'],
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
  if (typeof window !== 'undefined' && !window.__novaInputModalityInstalled) {
    window.__novaInputModalityInstalled = true;
    document.addEventListener('pointerdown', () => {
      document.documentElement.dataset.novaInputModality = 'pointer';
    }, true);
    document.addEventListener('keydown', event => {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
        delete document.documentElement.dataset.novaInputModality;
      }
    }, true);
  }

  // ── Internal reactive core ─────────────────────────────────────────────
  // Private to the kit: apps set properties or attributes and the element
  // re-renders itself. None of this is exported on the NovaUI namespace and
  // there is deliberately no public signals/template API — the kit owns the
  // reactivity so app code only ever writes properties or attributes.
  //
  // A reactive property is a typed property with attribute reflection. The
  // write path stores the parsed value, reflects the attribute and queues a
  // render; an attribute edit from outside flows back through
  // novaSyncAttribute. The loop guard is value comparison: a reflection
  // serializes losslessly, so the attribute change it causes always parses
  // back to the value already stored and cannot loop.
  const novaRenderQueue = new Set();
  let novaRenderScheduled = false;

  function scheduleNovaRender(element) {
    novaRenderQueue.add(element);
    if (novaRenderScheduled) return;
    novaRenderScheduled = true;
    queueMicrotask(() => {
      novaRenderScheduled = false;
      // Drain rounds: a render that schedules another element (a table
      // feeding its virtual list) runs in this same microtask. The cap
      // stops a pathological render loop from spinning forever.
      for (let round = 0; novaRenderQueue.size > 0 && round < 8; round++) {
        for (const queued of [...novaRenderQueue]) {
          novaRenderQueue.delete(queued);
          if (!queued.isConnected || typeof queued.__render !== 'function') continue;
          try {
            queued.__render();
          } catch (error) {
            console.error('[NovaUI] re-render failed:', error);
          }
        }
      }
    });
  }

  function novaParseAttribute(type, raw) {
    if (type === 'boolean') return raw !== null;
    if (type === 'number') {
      if (raw === null) return null;
      const number = Number(raw);
      return Number.isFinite(number) ? number : null;
    }
    return raw ?? '';
  }

  function novaSerializeValue(type, value) {
    if (type === 'boolean') return value ? '' : null;
    if (type === 'number') return value === null || value === undefined ? null : String(value);
    return value === null || value === undefined ? null : String(value);
  }

  function novaCoerce(type, value) {
    if (type === 'boolean') return Boolean(value);
    if (type === 'number') {
      if (value === null || value === undefined || value === '') return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }
    return value === null || value === undefined ? '' : String(value);
  }

  function novaState(element) {
    return element.__novaState ?? (element.__novaState = Object.create(null));
  }

  // Defines one reactive property on a class prototype and records the spec
  // for novaSyncAttribute. attribute defaults to the kebab-case name.
  function defineNovaReactiveProperty(klass, name, spec = {}) {
    const attribute = spec.attribute ?? name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
    const type = spec.type ?? 'string';
    const reflect = spec.reflect !== false;

    Object.defineProperty(klass.prototype, name, {
      get() {
        const state = novaState(this);
        if (!(name in state)) state[name] = novaParseAttribute(type, this.getAttribute(attribute));
        return state[name];
      },
      set(value) {
        const state = novaState(this);
        if (!(name in state)) state[name] = novaParseAttribute(type, this.getAttribute(attribute));
        const next = novaCoerce(type, value);
        if (state[name] === next) return;
        state[name] = next;
        if (reflect) {
          const serialized = novaSerializeValue(type, next);
          if (serialized === null) this.removeAttribute(attribute);
          else if (this.getAttribute(attribute) !== serialized) this.setAttribute(attribute, serialized);
        }
        scheduleNovaRender(this);
      },
      configurable: true,
      enumerable: true,
    });

    (klass.__novaReactive ??= []).push({ name, attribute, type });
  }

  // Elements call this first from attributeChangedCallback: a change caused
  // by the property's own reflection parses back to the stored value and is
  // skipped, an external attribute edit updates the state and queues a
  // render. Returns whether the state changed.
  function novaSyncAttribute(element, name) {
    for (const spec of element.constructor.__novaReactive ?? []) {
      if (spec.attribute !== name) continue;
      const state = novaState(element);
      if (!(spec.name in state)) state[spec.name] = novaParseAttribute(spec.type, element.getAttribute(name));
      const parsed = novaParseAttribute(spec.type, element.getAttribute(name));
      if (state[spec.name] === parsed) return false;
      state[spec.name] = parsed;
      scheduleNovaRender(element);
      return true;
    }
    return false;
  }
  class NovaButton extends HTMLElement {
    static get observedAttributes() { return ['disabled', 'invalid']; }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }
    get invalid() { return this.hasAttribute('invalid'); }
    set invalid(value) { this.toggleAttribute('invalid', Boolean(value)); }
    // The stylesheet keys off the attribute, so the property has to reflect it.
    get variant() { return this.getAttribute('variant'); }
    set variant(value) {
      if (value) this.setAttribute('variant', value);
      else this.removeAttribute('variant');
    }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      makeActivatable(this, { role: 'button', activate() {} });
      this.syncInvalid();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'invalid') this.syncInvalid();
      else syncDisabled(this);
    }

    syncInvalid() {
      if (this.invalid) this.setAttribute('aria-invalid', 'true');
      else this.removeAttribute('aria-invalid');
    }
  }

  class NovaToggle extends HTMLElement {
    static get observedAttributes() { return ['checked', 'disabled', 'busy', 'name', 'value', 'required']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('aria-checked', String(this.checked));
      this.setAttribute('aria-busy', String(this.hasAttribute('busy')));
      makeActivatable(this, {
        role: 'switch',
        activate: () => this.__novaActivate(),
      });
      attachNovaCheckboxBridge(this);
    }

    // A click on the control itself, which a label around it forwards to
    // the hidden checkbox right after (see attachNovaCheckboxBridge).
    __novaActivate() {
      markNovaDirectClick(this);
      const result = requestFlip(this, { onBeforeChange: this.__novaOnBeforeChange });
      novaSyncFormCheckbox(this);
      return result;
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      novaSyncAttribute(this, name);
      if (name === 'checked') this.setAttribute('aria-checked', String(this.checked));
      else if (name === 'busy') this.setAttribute('aria-busy', String(this.hasAttribute('busy')));
      else syncDisabled(this);
      novaSyncFormCheckbox(this);
    }

    // The batched re-render: converges the announced state with the stored
    // properties after one or more reactive writes in the same turn.
    __render() {
      this.setAttribute('aria-checked', String(this.checked));
      this.setAttribute('aria-busy', String(this.hasAttribute('busy')));
      syncDisabled(this);
      novaSyncFormCheckbox(this);
    }
  }

  defineNovaReactiveProperty(NovaToggle, 'checked', { type: 'boolean' });
  defineNovaReactiveProperty(NovaToggle, 'disabled', { type: 'boolean' });
  defineNovaReactiveProperty(NovaToggle, 'busy', { type: 'boolean' });
  defineNovaReactiveProperty(NovaToggle, 'value', { type: 'string' });

  // The label text is the element's own content; the box is a ::before.
  // packages and users build label > input[type=checkbox] + span rows by
  // hand today; this is the drop-in for them.
  class NovaCheckbox extends HTMLElement {
    static get observedAttributes() { return ['checked', 'disabled', 'busy', 'name', 'value', 'required']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('aria-checked', String(this.checked));
      this.setAttribute('aria-busy', String(this.hasAttribute('busy')));
      makeActivatable(this, {
        role: 'checkbox',
        activate: () => this.__novaActivate(),
      });
      attachNovaCheckboxBridge(this);
    }

    // The same two-click contract as the switch's.
    __novaActivate() {
      markNovaDirectClick(this);
      const result = requestFlip(this, { onBeforeChange: this.__novaOnBeforeChange });
      novaSyncFormCheckbox(this);
      return result;
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      novaSyncAttribute(this, name);
      if (name === 'checked') this.setAttribute('aria-checked', String(this.checked));
      else if (name === 'busy') this.setAttribute('aria-busy', String(this.hasAttribute('busy')));
      else syncDisabled(this);
      novaSyncFormCheckbox(this);
    }

    __render() {
      this.setAttribute('aria-checked', String(this.checked));
      this.setAttribute('aria-busy', String(this.hasAttribute('busy')));
      syncDisabled(this);
      novaSyncFormCheckbox(this);
    }
  }

  defineNovaReactiveProperty(NovaCheckbox, 'checked', { type: 'boolean' });
  defineNovaReactiveProperty(NovaCheckbox, 'disabled', { type: 'boolean' });
  defineNovaReactiveProperty(NovaCheckbox, 'busy', { type: 'boolean' });
  defineNovaReactiveProperty(NovaCheckbox, 'value', { type: 'string' });

  // The host element carries the attributes and the events; a native input
  // inside does the real editing. users, settings and browser build raw
  // <input>s with type, placeholder, maxlength and min/max/step today; the
  // known set passes through. input and change are re-dispatched from the
  // host, so apps hear exactly one event per edit with the host as target.
  class NovaTextField extends HTMLElement {
    static get observedAttributes() {
      return ['type', 'value', 'placeholder', 'disabled', 'invalid', 'readonly', 'maxlength',
        'name', 'required', 'pattern', 'min', 'max', 'step', 'reveal', 'reveal-label', 'hide-label',
        ...NOVA_LABEL_ATTRIBUTES];
    }

    get value() { return this.__input ? this.__input.value : (this.getAttribute('value') ?? ''); }
    set value(next) {
      if (!this.__input) { this.setAttribute('value', next ?? ''); return; }
      this.__input.value = next ?? '';
      this.__syncSearchClear();
    }

    get invalid() { return this.hasAttribute('invalid'); }
    set invalid(value) { this.toggleAttribute('invalid', Boolean(value)); }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    get readonly() { return this.hasAttribute('readonly'); }
    set readonly(value) { this.toggleAttribute('readonly', Boolean(value)); }

    // Form participation: attributes forward to the inner input, whose
    // value a surrounding <form> collects natively.
    get name() { return this.__input ? this.__input.name : (this.getAttribute('name') ?? ''); }
    set name(next) { this.setAttribute('name', next ?? ''); }
    get required() { return this.hasAttribute('required'); }
    set required(value) { this.toggleAttribute('required', Boolean(value)); }
    get pattern() { return this.getAttribute('pattern'); }
    set pattern(value) {
      if (value === null || value === undefined || value === false) this.removeAttribute('pattern');
      else this.setAttribute('pattern', String(value));
    }

    // The editing surface is the inner input; the host forwards the focus
    // calls apps make on the field (the launcher focuses and selects its
    // search on every open, Settings does the same for its fields).
    focus(options) { this.__input?.focus(options); }
    select() { this.__input?.select(); }

    // Whether a password field's text is showing. Assign it to show or hide
    // the text from script; the reveal button does the same.
    get revealed() { return this.__revealed === true; }
    set revealed(value) { this.__syncReveal(Boolean(value)); }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      const input = document.createElement('input');
      this.__input = input;
      novaMirrorLabel(this, input);
      if (!this.hasAttribute('type')) input.setAttribute('type', 'text');
      for (const name of ['type', 'value', 'placeholder', 'readonly', 'maxlength', 'min', 'max', 'step',
        'name', 'required', 'pattern']) {
        if (this.hasAttribute(name)) input.setAttribute(name, this.getAttribute(name));
      }
      if (this.hasAttribute('disabled')) input.disabled = true;
      if (this.hasAttribute('invalid')) input.setAttribute('aria-invalid', 'true');
      this.append(input);
      input.addEventListener('input', () => {
        if (input.value !== (this.getAttribute('value') ?? '')) this.setAttribute('value', input.value);
        this.__syncSearchClear();
        this.dispatchEvent(new Event('input', { bubbles: true }));
      });
      input.addEventListener('change', () => {
        this.dispatchEvent(new Event('change', { bubbles: true }));
      });
      // Swallow the inner events' journey past the host: ancestors hear the
      // re-dispatched copy only, never both.
      this.addEventListener('input', event => { if (event.target === input) event.stopImmediatePropagation(); });
      this.addEventListener('change', event => { if (event.target === input) event.stopImmediatePropagation(); });
      this.addEventListener('click', () => {
        if (!this.hasAttribute('disabled')) input.focus();
      });
      this.__syncSearchClear();
      this.__syncReveal();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady || !this.__input) return;
      const input = this.__input;
      if (name === 'disabled') input.disabled = this.hasAttribute('disabled');
      else if (name === 'invalid') {
        if (this.hasAttribute('invalid')) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      } else if (name === 'value') {
        if (input.value !== (this.getAttribute('value') ?? '')) input.value = this.getAttribute('value') ?? '';
      } else if (NOVA_LABEL_ATTRIBUTES.includes(name)) novaMirrorLabel(this, input);
      else if (this.hasAttribute(name)) input.setAttribute(name, this.getAttribute(name));
      else input.removeAttribute(name);
      this.__syncSearchClear();
      this.__syncReveal();
    }

    __syncSearchClear() {
      const input = this.__input;
      if (!input) return;
      if (input.type !== 'search') {
        this.__searchClear?.remove();
        this.__searchClear = null;
        return;
      }
      if (!this.__searchClear) {
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'nova-search-clear';
        clear.setAttribute('aria-label', 'Clear search');
        clear.append(createNovaCloseIcon());
        clear.addEventListener('click', event => {
          event.stopPropagation();
          input.value = '';
          this.setAttribute('value', '');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.focus();
        });
        this.__searchClear = clear;
        this.append(clear);
      }
      this.__searchClear.hidden = input.value === '';
      this.__searchClear.disabled = input.disabled || input.readOnly;
    }

    // With `reveal`, a password field carries an eye button that shows or
    // hides its text. The host keeps type="password"; only the inner input
    // switches to text while the text is showing. The button is named after
    // the action it is about to take, from the labels the app supplies so
    // they follow the language.
    __syncReveal(show = this.__revealed === true) {
      // The state is kept even before the field has its input, so a value
      // set early applies when the field connects.
      this.__revealed = show;
      const input = this.__input;
      if (!input) return;
      const applicable = this.hasAttribute('reveal') && this.getAttribute('type') === 'password';
      if (!applicable) {
        this.__revealButton?.remove();
        this.__revealButton = null;
        this.__revealed = false;
        if (input.type === 'text' && this.getAttribute('type') === 'password') input.type = 'password';
        return;
      }
      if (!this.__revealButton) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'nova-reveal';
        button.addEventListener('click', event => {
          event.stopPropagation();
          this.__syncReveal(!this.__revealed);
          input.focus();
        });
        this.__revealButton = button;
        this.append(button);
      }
      this.__revealed = show;
      input.type = show ? 'text' : 'password';
      const label = show
        ? (this.getAttribute('hide-label') || 'Hide password')
        : (this.getAttribute('reveal-label') || 'Show password');
      this.__revealButton.setAttribute('aria-label', label);
      this.__revealButton.title = label;
      this.__revealButton.replaceChildren(createNovaEyeIcon(show));
      this.__revealButton.disabled = input.disabled || input.readOnly;
    }
  }
  novaProxyValidation(NovaTextField, element => element.__input);

  // Options live inside a native select so the dropdown stays native; any
  // <option> appended to the host, before or after connection, is moved in.
  // store and system-dialogs build raw selects with option children today.
  class NovaSelect extends HTMLElement {
    static get observedAttributes() { return ['value', 'disabled', 'name', 'required', ...NOVA_LABEL_ATTRIBUTES]; }

    constructor() {
      super();
      // Registered here so it runs before any app listener on the host,
      // including ones added before the element is connected.
      this.addEventListener('change', event => {
        if (this.__select && event.target === this.__select) event.stopImmediatePropagation();
      });
    }

    get value() { return this.__select ? this.__select.value : (this.getAttribute('value') ?? ''); }
    set value(next) {
      if (this.__select) this.__select.value = next ?? '';
      else this.setAttribute('value', next ?? '');
    }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    get name() { return this.__select ? this.__select.name : (this.getAttribute('name') ?? ''); }
    set name(next) { this.setAttribute('name', next ?? ''); }
    get required() { return this.hasAttribute('required'); }
    set required(value) { this.toggleAttribute('required', Boolean(value)); }

    connectedCallback() {
      if (this.__novaReady) {
        // A move takes the observer away with the teardown: options that
        // arrive after it are adopted again.
        this.__optionsObserver = new MutationObserver(() => this.__moveOptions());
        this.__optionsObserver.observe(this, { childList: true });
        this.__moveOptions();
        return;
      }
      this.__novaReady = true;
      const select = document.createElement('select');
      this.__select = select;
      novaMirrorLabel(this, select);
      for (const name of ['name', 'required']) {
        if (this.hasAttribute(name)) select.setAttribute(name, this.getAttribute(name));
      }
      this.append(select);
      this.__moveOptions();
      if (this.hasAttribute('value')) select.value = this.getAttribute('value');
      if (this.hasAttribute('disabled')) select.disabled = true;
      select.addEventListener('change', () => {
        // The attribute mirrors the choice, so options adopted later re-apply
        // the value the app or the user last set instead of the first option.
        if (this.getAttribute('value') !== select.value) this.setAttribute('value', select.value);
        this.dispatchEvent(new Event('change', { bubbles: true }));
      });
      this.__optionsObserver = new MutationObserver(() => this.__moveOptions());
      this.__optionsObserver.observe(this, { childList: true });
    }

    __moveOptions() {
      for (const child of [...this.childNodes]) {
        if (child.nodeType === Node.ELEMENT_NODE && child !== this.__select
          && child.getAttribute?.('aria-hidden') !== 'true') this.__select.append(child);
      }
      // A value written before its option existed could not select anything;
      // the browser then selects the first option, so apply the value again.
      if (this.hasAttribute('value') && this.__select.value !== this.getAttribute('value')) {
        this.__select.value = this.getAttribute('value');
      }
    }

    disconnectedCallback() {
      this.__optionsObserver?.disconnect();
      this.__optionsObserver = null;
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady || !this.__select) return;
      const select = this.__select;
      if (name === 'disabled') select.disabled = this.hasAttribute('disabled');
      else if (name === 'name') select.setAttribute('name', this.getAttribute('name') ?? '');
      else if (name === 'required') {
        if (this.hasAttribute('required')) select.setAttribute('required', '');
        else select.removeAttribute('required');
      } else if (NOVA_LABEL_ATTRIBUTES.includes(name)) novaMirrorLabel(this, select);
      else select.value = this.getAttribute('value') ?? '';
    }
  }
  novaProxyValidation(NovaSelect, element => element.__select);

  // users' quota field is a raw input[type=number] with min/max/step; the
  // stepper adds the flanking buttons. The input's own arrow keys step
  // natively, so the buttons carry tabindex="-1" and stay out of the tab
  // order. Bumps clamp to min/max and round to the step's decimals, so
  // fractional steps never produce float garbage.
  class NovaStepper extends HTMLElement {
    static get observedAttributes() {
      return ['value', 'min', 'max', 'step', 'disabled', 'invalid', 'placeholder', 'name', 'required', ...NOVA_LABEL_ATTRIBUTES];
    }

    get value() { return this.__input ? this.__input.value : (this.getAttribute('value') ?? ''); }
    set value(next) {
      if (this.__input) this.__input.value = next ?? '';
      else this.setAttribute('value', next ?? '');
    }

    get invalid() { return this.hasAttribute('invalid'); }
    set invalid(value) { this.toggleAttribute('invalid', Boolean(value)); }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    get name() { return this.__input ? this.__input.name : (this.getAttribute('name') ?? ''); }
    set name(next) { this.setAttribute('name', next ?? ''); }
    get required() { return this.hasAttribute('required'); }
    set required(value) { this.toggleAttribute('required', Boolean(value)); }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      const minus = document.createElement('button');
      minus.type = 'button';
      minus.textContent = '−';
      minus.tabIndex = -1;
      minus.setAttribute('aria-hidden', 'true');
      const input = document.createElement('input');
      input.type = 'number';
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.textContent = '+';
      plus.tabIndex = -1;
      plus.setAttribute('aria-hidden', 'true');
      this.__input = input;
      novaMirrorLabel(this, input);
      for (const name of ['value', 'placeholder', 'min', 'max', 'step', 'name', 'required']) {
        if (this.hasAttribute(name)) input.setAttribute(name, this.getAttribute(name));
      }
      if (this.hasAttribute('disabled')) input.disabled = true;
      if (this.hasAttribute('invalid')) input.setAttribute('aria-invalid', 'true');
      this.append(minus, input, plus);
      minus.addEventListener('click', () => this.__bump(-1));
      plus.addEventListener('click', () => this.__bump(1));
      input.addEventListener('input', () => {
        if (input.value !== (this.getAttribute('value') ?? '')) this.setAttribute('value', input.value);
        this.dispatchEvent(new Event('input', { bubbles: true }));
      });
      input.addEventListener('change', () => this.dispatchEvent(new Event('change', { bubbles: true })));
      this.addEventListener('input', event => { if (event.target === input) event.stopImmediatePropagation(); });
      this.addEventListener('change', event => { if (event.target === input) event.stopImmediatePropagation(); });
    }

    __bump(direction) {
      if (this.hasAttribute('disabled')) return;
      const input = this.__input;
      const step = Math.abs(parseFloat(this.getAttribute('step'))) || 1;
      const current = parseFloat(input.value);
      const floor = parseFloat(this.getAttribute('min'));
      const base = Number.isFinite(current) ? current : (Number.isFinite(floor) ? floor : 0);
      let next = base + direction * step;
      const ceil = parseFloat(this.getAttribute('max'));
      if (Number.isFinite(floor)) next = Math.max(next, floor);
      if (Number.isFinite(ceil)) next = Math.min(next, ceil);
      const decimals = (String(this.getAttribute('step') ?? '').split('.')[1] ?? '').length;
      next = Number(next.toFixed(Math.min(decimals, 6)));
      input.value = String(next);
      this.setAttribute('value', String(next));
      this.dispatchEvent(new Event('input', { bubbles: true }));
      this.dispatchEvent(new Event('change', { bubbles: true }));
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady || !this.__input) return;
      const input = this.__input;
      if (name === 'disabled') input.disabled = this.hasAttribute('disabled');
      else if (name === 'invalid') {
        if (this.hasAttribute('invalid')) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      } else if (name === 'value') {
        if (input.value !== (this.getAttribute('value') ?? '')) input.value = this.getAttribute('value') ?? '';
      } else if (NOVA_LABEL_ATTRIBUTES.includes(name)) novaMirrorLabel(this, input);
      else if (this.hasAttribute(name)) input.setAttribute(name, this.getAttribute(name));
      else input.removeAttribute(name);
    }
  }
  novaProxyValidation(NovaStepper, element => element.__input);

  // The label wraps the control, so a click on the label text focuses it;
  // the label text comes from the attribute, the control from the light DOM.
  // hint shows helper text under the control, error shows a message in the
  // danger color and marks the control invalid for assistive technology.
  let novaFieldSerial = 0;
  // Controls that carry their accessible self on the host rather than on
  // an inner form control: the field names and describes the host itself.
  const NOVA_FIELD_NAMED_ON_HOST = new Set(['NOVA-TOGGLE', 'NOVA-CHECKBOX', 'NOVA-SEGMENTED', 'NOVA-RADIO-GROUP', 'NOVA-SWATCH-PICKER']);

  class NovaField extends HTMLElement {
    // `id` is observed so the message id, which is derived from it, follows
    // an id the app gives the field after connection.
    static get observedAttributes() { return ['label', 'hint', 'error', 'id']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      const label = document.createElement('label');
      this.__label = label;
      this.__text = document.createTextNode(this.getAttribute('label') ?? '');
      label.append(this.__text);
      this.append(label);
      for (const child of [...this.childNodes]) {
        if (child !== label) label.append(child);
      }
      // Without an id of its own the field takes a serial, so two fields never
      // share an id and aria-describedby finds the right text.
      const serial = this.id ? null : ++novaFieldSerial;
      label.id = this.id ? `${this.id}-label` : `nova-field-${serial}-label`;
      this.__message = document.createElement('div');
      this.__message.className = 'nova-field-message';
      this.__message.id = this.id ? `${this.id}-message` : `nova-field-${serial}-message`;
      this.append(this.__message);
      // A switch or a checkbox cannot be the target of `for`, so the label's
      // own target would be the hidden checkbox the control submits with. A
      // click on the label text then focuses the control and flips it, as a
      // native label does for a checkbox.
      label.addEventListener('click', event => {
        const control = this.__labelControl;
        if (!control || !control.isConnected || control.contains(event.target)) return;
        event.preventDefault();
        control.focus();
        control.click();
      });
      this.__syncMessage();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady || !this.__text) return;
      if (name === 'id' && this.id) {
        this.__label.id = `${this.id}-label`;
        this.__message.id = `${this.id}-message`;
      }
      if (name === 'label') this.__text.textContent = this.getAttribute('label') ?? '';
      // Every change can move the name or the description of a control.
      this.__syncMessage();
    }

    // A <label> names its first labelable descendant. For a kit control whose
    // input is not that descendant — the stepper's minus button comes first —
    // the input is pointed at the label directly. A name the app gave the
    // control, now or later, wins.
    __pointAtLabel(target) {
      const previous = target.__novaFieldLabel;
      if (previous) {
        if (target.getAttribute('aria-labelledby') === previous) target.removeAttribute('aria-labelledby');
        target.__novaFieldLabel = null;
      }
      // A click on the label focuses the control the label names, so the label
      // is bound to the input with `for` as well; otherwise it would focus the
      // stepper's minus button.
      this.__label.htmlFor = target.id || (target.id = `${this.__label.id}-control`);
      if (target.hasAttribute('aria-label') || target.hasAttribute('aria-labelledby')) return;
      if (!this.__text.textContent) return;
      target.setAttribute('aria-labelledby', this.__label.id);
      target.__novaFieldLabel = this.__label.id;
    }

    // The control inside is described by the message element; error also
    // sets aria-invalid on it, so the browser's own announcement carries the
    // state without the app wiring ids by hand.
    __syncMessage() {
      if (!this.__message) return;
      const error = this.getAttribute('error');
      const hint = this.getAttribute('hint');
      if (error !== null) {
        this.__message.textContent = error;
        this.__message.setAttribute('role', 'alert');
        this.__message.setAttribute('data-nova-error', '');
      } else {
        this.__message.textContent = hint ?? '';
        this.__message.removeAttribute('role');
        this.__message.removeAttribute('data-nova-error');
      }
      const describedby = (error !== null || hint !== null) ? this.__message.id : null;
      // Switches, checkboxes and choice groups carry their role on the host,
      // so the host is named and described; the hidden checkbox a switch or
      // a checkbox submits with is not a control of its own.
      this.__labelControl = null;
      for (const control of this.querySelectorAll('nova-text-field, nova-select, nova-combobox, nova-stepper, '
        + 'nova-toggle, nova-checkbox, nova-segmented, nova-radio-group, nova-swatch-picker, input, select, textarea')) {
        if (control.classList.contains('nova-form-participant')) continue;
        const tag = control.tagName ?? '';
        const onHost = NOVA_FIELD_NAMED_ON_HOST.has(tag);
        const target = !onHost && tag.startsWith('NOVA-') ? control.querySelector('input, select, textarea') ?? control : control;
        if (describedby) target.setAttribute('aria-describedby', describedby);
        else target.removeAttribute('aria-describedby');
        if (onHost) {
          // A custom element cannot be the target of `for`: the label names
          // it through aria-labelledby, unless the app named it itself.
          if (!target.hasAttribute('aria-label') && !target.hasAttribute('aria-labelledby') && this.__text.textContent) {
            target.setAttribute('aria-labelledby', this.__label.id);
          }
          if (tag === 'NOVA-TOGGLE' || tag === 'NOVA-CHECKBOX') this.__labelControl ??= target;
        } else if (target !== control && tag !== 'NOVA-COMBOBOX') {
          this.__pointAtLabel(target);
        }
        if (control.matches?.('nova-text-field')) {
          if (error !== null) control.setAttribute('invalid', '');
          else if (!this.hasAttribute('data-nova-field-keep-invalid')) control.removeAttribute('invalid');
        }
      }
    }
  }

  // ── Form participation ───────────────────────────────────────────────────
  // The kit's controls wrap real form controls, so they join a surrounding
  // <form> natively: name/required/pattern (and pattern's friends) forward
  // to the inner input or select, whose value the form already collects.
  // Enter submits, FormData sees the field and checkValidity runs the
  // browser's own constraint validation. Controls without an inner form
  // control (checkbox, toggle) carry a hidden checkbox kept in sync.
  const NOVA_FORM_ATTRIBUTES = ['name', 'required', 'pattern', 'min', 'max', 'step', 'maxlength'];

  function novaForwardFormAttributes(element, target) {
    if (!target) return;
    for (const attribute of NOVA_FORM_ATTRIBUTES) {
      if (!element.hasAttribute(attribute)) {
        if (attribute === 'required') target.removeAttribute('required');
        else target.removeAttribute(attribute);
        continue;
      }
      const value = element.getAttribute(attribute);
      // required is boolean on the native control too.
      if (attribute === 'required') target.setAttribute('required', '');
      else target.setAttribute(attribute, value);
    }
  }

  // Proxy the validation surface apps expect on a form field onto the inner
  // control, so host.checkValidity() answers with the browser's verdict.
  // `klass` is the element class itself: the members land on its prototype.
  function novaProxyValidation(klass, getTarget) {
    for (const member of ['checkValidity', 'reportValidity']) {
      Object.defineProperty(klass.prototype, member, {
        value(...args) {
          const target = getTarget(this);
          return typeof target?.[member] === 'function' ? target[member](...args) : true;
        },
        configurable: true,
        enumerable: false,
      });
    }
    for (const member of ['validity', 'validationMessage', 'form']) {
      Object.defineProperty(klass.prototype, member, {
        get() {
          const target = getTarget(this);
          return target?.[member] ?? null;
        },
        configurable: true,
        enumerable: false,
      });
    }
  }

  // The checkbox/toggle form bridge: a hidden native checkbox whose name,
  // value and checkedness track the host, so a flipped switch submits like
  // any native checkbox (unchecked boxes submit nothing).
  //
  // A <label> around the control (a field's, or the app's own) cannot target
  // the custom element with `for`: it focuses its first labelable
  // descendant, this checkbox, and forwards its own click to it. For a click
  // on the control itself that happens right after the control's own click
  // handler ran, in the same task but past the microtask checkpoint (Chromium
  // 143; jsdom forwards synchronously), so a click on the control marks
  // itself here and the mark lasts until that task is over.
  function markNovaDirectClick(element) {
    clearTimeout(element.__novaDirectClickTimer);
    element.__novaDirectClick = true;
    element.__novaDirectClickTimer = setTimeout(() => { element.__novaDirectClick = false; }, 0);
  }

  function attachNovaCheckboxBridge(element) {
    if (element.__novaCheckboxBridged) return;
    element.__novaCheckboxBridged = true;
    const hidden = document.createElement('input');
    hidden.type = 'checkbox';
    hidden.className = 'nova-form-participant';
    hidden.setAttribute('aria-hidden', 'true');
    hidden.tabIndex = -1;
    element.__formHidden = hidden;
    element.append(hidden);
    const sync = () => {
      const name = element.getAttribute('name');
      if (name === null || name === '') hidden.name = '';
      else hidden.name = name;
      const value = element.getAttribute('value') ?? 'on';
      hidden.value = value;
      hidden.checked = element.checked === true;
      hidden.required = element.hasAttribute('required');
      hidden.disabled = element.hasAttribute('disabled');
    };
    element.__novaSyncFormCheckbox = sync;
    element.addEventListener('change', sync);
    // The forwarded click is swallowed and never flips the checkbox itself.
    // It counts as the user's click, flipping the control once and leaving
    // the focus on it as a native label does for a checkbox, only when the
    // control saw no click of its own: a click on the control already flipped
    // it, and the label's focusing steps, which land on this checkbox, are
    // undone then as well.
    hidden.addEventListener('click', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const enabled = !element.hasAttribute('disabled') && !element.hasAttribute('busy');
      if (element.__novaDirectClick) {
        if (document.activeElement === hidden && enabled) element.focus();
      } else if (enabled) {
        element.focus();
        requestFlip(element, { onBeforeChange: element.__novaOnBeforeChange });
      }
      element.__novaDirectClick = false;
      // The browser flips the checkbox before dispatch and, the click being
      // prevented, flips it back after the dispatch: in jsdom at once, in
      // Chromium past the microtask checkpoint. Settle it under the
      // control's state in a microtask and again in a later task.
      queueMicrotask(sync);
      setTimeout(sync, 0);
    });
    sync();
  }

  function novaSyncFormCheckbox(element) {
    element.__novaSyncFormCheckbox?.();
  }


  // A native range input keeps the dragging behaviour; the host paints the
  // filled portion of the track through --nova-slider-progress, which this
  // element keeps in sync with value, min and max. browser's preference
  // sliders and music's volume control are the use sites.
  class NovaSlider extends HTMLElement {
    static get observedAttributes() { return ['value', 'min', 'max', 'step', 'disabled', 'name', ...NOVA_LABEL_ATTRIBUTES]; }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    get name() { return this.__input ? this.__input.name : (this.getAttribute('name') ?? ''); }
    set name(next) { this.setAttribute('name', next ?? ''); }

    get value() { return this.__input ? this.__input.value : (this.getAttribute('value') ?? ''); }
    set value(next) {
      if (this.__input) {
        this.__input.value = next ?? '';
        // A programmatic set must keep the filled track in sync exactly like
        // a user drag does — the tray's per-user volume restore sets .value
        // directly and the fill would otherwise stay at the stale percent.
        this.__syncProgress();
      } else {
        this.setAttribute('value', next ?? '');
      }
    }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      const input = document.createElement('input');
      input.type = 'range';
      this.__input = input;
      novaMirrorLabel(this, input);
      for (const name of ['value', 'min', 'max', 'step', 'name']) {
        if (this.hasAttribute(name)) input.setAttribute(name, this.getAttribute(name));
      }
      if (this.hasAttribute('disabled')) input.disabled = true;
      this.append(input);
      input.addEventListener('input', () => {
        if (input.value !== (this.getAttribute('value') ?? '')) this.setAttribute('value', input.value);
        this.__syncProgress();
        this.dispatchEvent(new Event('input', { bubbles: true }));
      });
      input.addEventListener('change', () => this.dispatchEvent(new Event('change', { bubbles: true })));
      this.addEventListener('input', event => { if (event.target === input) event.stopImmediatePropagation(); });
      this.addEventListener('change', event => { if (event.target === input) event.stopImmediatePropagation(); });
      this.__syncProgress();
    }

    __syncProgress() {
      const input = this.__input;
      // Without the attributes a native range spans 0 to 100.
      const min = input.min === '' ? 0 : parseFloat(input.min);
      const max = input.max === '' ? 100 : parseFloat(input.max);
      const value = parseFloat(input.value);
      if (Number.isFinite(min) && Number.isFinite(max) && max > min && Number.isFinite(value)) {
        const percent = ((value - min) / (max - min)) * 100;
        this.style.setProperty('--nova-slider-progress', `${percent}%`);
      } else {
        this.style.removeProperty('--nova-slider-progress');
      }
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady || !this.__input) return;
      const input = this.__input;
      if (name === 'disabled') input.disabled = this.hasAttribute('disabled');
      else if (NOVA_LABEL_ATTRIBUTES.includes(name)) novaMirrorLabel(this, input);
      else if (this.hasAttribute(name)) input.setAttribute(name, this.getAttribute(name));
      else input.removeAttribute(name);
      if (name === 'value' || name === 'min' || name === 'max') this.__syncProgress();
    }
  }

  // browser, packages and notifications render hand-built empty states; the
  // heading and hint are attributes, the slotted children are the actions.
  class NovaEmptyState extends HTMLElement {
    static get observedAttributes() { return ['heading', 'hint']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      const heading = document.createElement('div');
      heading.className = 'nova-title';
      this.__heading = document.createTextNode(this.getAttribute('heading') ?? '');
      heading.append(this.__heading);
      const hint = document.createElement('div');
      hint.className = 'nova-caption';
      this.__hint = document.createTextNode(this.getAttribute('hint') ?? '');
      hint.append(this.__hint);
      this.prepend(heading, hint);
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      const node = name === 'heading' ? this.__heading : this.__hint;
      if (node) node.textContent = this.getAttribute(name) ?? '';
    }
  }

  // users and settings build hand-styled message rows; the variant maps onto
  // the token palette and `dismissible` adds a close button that dispatches
  // `dismiss` — the app decides whether to remove the banner.
  class NovaBanner extends HTMLElement {
    static get observedAttributes() { return ['variant', 'dismissible', 'dismiss-label']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.__syncDismissible();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'dismiss-label') {
        this.querySelector('button[data-nova-dismiss]')?.setAttribute(
          'aria-label', this.getAttribute('dismiss-label') || 'Dismiss');
      } else if (name === 'dismissible') this.__syncDismissible();
    }

    __syncDismissible() {
      const existing = this.querySelector('button[data-nova-dismiss]');
      if (!this.hasAttribute('dismissible')) {
        existing?.remove();
        return;
      }
      if (existing) return;
      const close = document.createElement('button');
      close.type = 'button';
      close.dataset.novaDismiss = '';
      close.setAttribute('aria-label', this.getAttribute('dismiss-label') || 'Dismiss');
      close.append(createNovaCloseIcon());
      close.addEventListener('click', () => {
        this.dispatchEvent(new CustomEvent('dismiss', { bubbles: true }));
      });
      this.append(close);
    }
  }

  // system-dialogs' address bar is the pattern: clickable past segments, a
  // non-interactive current segment, separators between them drawn in CSS.
  // current and disabled are set before insertion, like the dialogs' bar,
  // which is rebuilt on every navigation.
  class NovaCrumb extends HTMLElement {
    static get observedAttributes() { return ['current', 'disabled']; }

    get value() { return this.getAttribute('value') ?? this.textContent; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.__syncCurrent();
      this.__syncActivatable();
    }

    // A crumb is a link unless it is the current page. The state can change
    // after connection, so this is not decided at connection alone.
    __syncActivatable() {
      if (this.hasAttribute('current') || this.__novaActivatable) return;
      this.__novaActivatable = true;
      makeActivatable(this, { role: 'link', activate: () => this.choose() });
    }

    choose() {
      if (this.hasAttribute('current')) return;
      this.dispatchEvent(new CustomEvent('select', {
        bubbles: true,
        detail: { value: this.getAttribute('value') ?? this.textContent },
      }));
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'current') {
        this.__syncCurrent();
        this.__syncActivatable();
      } else syncDisabled(this);
    }

    __syncCurrent() {
      const current = this.hasAttribute('current');
      if (current) this.setAttribute('aria-current', 'page');
      else this.removeAttribute('aria-current');
      // The current page is not a destination, so it leaves the Tab order.
      if (this.__novaActivatable) {
        if (current) this.setAttribute('tabindex', '-1');
        else syncDisabled(this);
      }
    }
  }

  class NovaBreadcrumb extends HTMLElement {
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'navigation');
    }
  }

  // Whether an element is laid out and so can take focus. A display:none
  // button still reports tabIndex 0, so a trap that only reads tabIndex
  // would count it and let Tab leave the panel. Engines without layout
  // (jsdom) give the panel no rects either; there the check is skipped.
  function novaTakesSpace(panel, element) {
    if (panel.getClientRects().length === 0) return true;
    if (element.getClientRects().length === 0) return false;
    return getComputedStyle(element).visibility !== 'hidden';
  }

  // system-dialogs' file dialog is the pattern: a dimmed overlay with one
  // dialog panel. Escape, the backdrop and the close button all ask the app
  // to close by dispatching `close` — the app owns the open attribute.
  class NovaSheet extends HTMLElement {
    static get observedAttributes() { return ['open', 'heading', 'detents', 'detent', 'placement']; }

    connectedCallback() {
      if (this.__novaReady) {
        // A sheet moved while it is open keeps the focus inside it, and
        // children added after the move land in the panel again.
        this.__observePanel();
        if (this.open && !this.contains(document.activeElement)) this.__panel.focus();
        return;
      }
      this.__novaReady = true;
      const panel = document.createElement('div');
      panel.className = 'nova-sheet-panel';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-label', this.getAttribute('heading') ?? '');
      panel.tabIndex = -1;
      this.__panel = panel;
      const header = document.createElement('div');
      header.className = 'nova-sheet-header';
      const title = document.createElement('div');
      title.className = 'nova-title';
      this.__heading = document.createTextNode(this.getAttribute('heading') ?? '');
      title.append(this.__heading);
      const close = document.createElement('button');
      close.type = 'button';
      close.dataset.novaDismiss = '';
      close.setAttribute('aria-label', 'Close');
      close.append(createNovaCloseIcon());
      close.addEventListener('click', () => this.dispatchEvent(new CustomEvent('close', { bubbles: true })));
      header.append(title, close);
      panel.append(header);
      for (const child of [...this.childNodes]) panel.append(child);
      this.append(panel);
      panel.addEventListener('keydown', event => {
        if (event.key === 'Escape') this.dispatchEvent(new CustomEvent('close', { bubbles: true }));
        else if (event.key === 'Tab') {
          const focusable = [...panel.querySelectorAll(
            'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), '
            + 'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          )].filter(element => element.tabIndex >= 0 && novaTakesSpace(panel, element));
          if (focusable.length === 0) {
            event.preventDefault();
            panel.focus();
            return;
          }
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) {
            event.preventDefault();
            first.focus();
          }
        }
      });
      this.addEventListener('click', event => {
        if (this.open && event.target === this) this.dispatchEvent(new CustomEvent('close', { bubbles: true }));
      });
      this.__observePanel();
      this.__syncDetents();
      if (this.open) {
        this.__rememberOpener();
        this.__panel.focus();
      }
    }

    // Content appended to the sheet lands in the panel. Watched on every
    // connection: a move takes the observer away with the teardown.
    __observePanel() {
      const adopt = () => {
        for (const child of [...this.childNodes]) {
          if (child.nodeType === Node.ELEMENT_NODE && child !== this.__panel) this.__panel.append(child);
        }
      };
      this.__panelObserver = new MutationObserver(adopt);
      this.__panelObserver.observe(this, { childList: true });
      adopt();
    }

    disconnectedCallback() {
      this.__panelObserver?.disconnect();
      this.__panelObserver = null;
      // A grabber drag cannot end once the sheet is gone: Chromium fires no
      // pointerup or pointercancel at a capture target that left the page.
      this.__cancelGrabberDrag?.();
      // A sheet taken out of the page while it is open is closed for the
      // user. The opener is kept: a sheet that is only moved opens again
      // with the same one.
      if (this.open) this.__restoreFocus(true);
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady || !this.__panel) return;
      novaSyncAttribute(this, name);
      if (name === 'detents' || name === 'detent' || name === 'placement') {
        this.__syncDetents();
      } else if (name === 'heading') {
        this.__heading.textContent = this.getAttribute('heading') ?? '';
        this.__panel.setAttribute('aria-label', this.getAttribute('heading') ?? '');
      } else if (this.open) {
        this.__rememberOpener();
        this.__panel.focus();
      } else {
        this.__restoreFocus(false);
      }
    }

    // Heights as fractions of the sheet, smallest first. Bad entries are dropped.
    __detents() {
      if (this.getAttribute('placement') !== 'bottom') return [];
      const values = (this.getAttribute('detents') ?? '').split(/[\s,]+/).map(Number);
      return [...new Set(values.filter(value => value > 0 && value <= 1))].sort((a, b) => a - b);
    }

    __detentIndex(stops) {
      const index = Math.trunc(Number(this.getAttribute('detent')) || 0);
      return Math.min(stops.length - 1, Math.max(0, index));
    }

    __setHeight(fraction) {
      const height = fraction === null ? '' : `${fraction * 100}%`;
      this.__panel.style.height = height;
      this.__panel.style.maxHeight = height;
    }

    __moveTo(index) {
      const stops = this.__detents();
      const next = Math.min(stops.length - 1, Math.max(0, index));
      const previous = this.__detentIndex(stops);
      this.setAttribute('detent', String(next));
      if (next !== previous) novaEmit(this, 'detentchange', { detent: next, fraction: stops[next] });
    }

    __requestClose() { this.dispatchEvent(new CustomEvent('close', { bubbles: true })); }

    __syncDetents() {
      const stops = this.__detents();
      if (!stops.length) {
        if (this.__grabber) {
          this.__grabber.remove();
          this.__grabber = null;
          this.__setHeight(null);
        }
        return;
      }
      if (!this.__grabber) this.__grabber = this.__buildGrabber();
      const index = this.__detentIndex(stops);
      this.__grabber.setAttribute('aria-label', `Sheet height ${Math.round(stops[index] * 100)}%, use up and down arrows`);
      this.__setHeight(stops[index]);
    }

    __buildGrabber() {
      const grabber = novaEl('button', { type: 'button', class: 'nova-sheet-grabber' });
      let drag = null;
      grabber.addEventListener('keydown', event => {
        const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const current = this.__detentIndex(this.__detents());
        if (step < 0 && current === 0) this.__requestClose();
        else this.__moveTo(current + step);
      });
      grabber.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        grabber.setPointerCapture?.(event.pointerId);
        drag = { y: event.clientY, height: this.__panel.offsetHeight, room: this.clientHeight, fraction: null };
      });
      grabber.addEventListener('pointermove', event => {
        if (!drag || !drag.room) return;
        // The button was released where the grabber never heard it: the
        // pointer now passes over it unpressed, which is not a drag.
        if (!(event.buttons & 1)) return end({ type: 'pointercancel' });
        drag.fraction = Math.min(1, Math.max(0, (drag.height + drag.y - event.clientY) / drag.room));
        this.__setHeight(drag.fraction);
      });
      const end = event => {
        if (!drag) return;
        const { fraction } = drag;
        drag = null;
        const stops = this.__detents();
        if (event.type === 'pointercancel' || fraction === null || !stops.length) return this.__syncDetents();
        // Dragged well under the smallest stop: treat it as a dismissal.
        if (fraction < stops[0] / 2) {
          this.__syncDetents();
          return this.__requestClose();
        }
        const nearest = stops.reduce((best, stop, i) => Math.abs(stop - fraction) < Math.abs(stops[best] - fraction) ? i : best, 0);
        this.__moveTo(nearest);
        this.__syncDetents();
      };
      this.__cancelGrabberDrag = () => { if (drag) end({ type: 'pointercancel' }); };
      grabber.addEventListener('pointerup', end);
      grabber.addEventListener('pointercancel', end);
      this.__panel.prepend(grabber);
      return grabber;
    }

    // The element that has the focus when the sheet opens gets it back when
    // the sheet closes, as with a native dialog. Nothing is remembered when
    // no element has the focus, or when it is inside the sheet already.
    __rememberOpener() {
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement && !this.contains(active)) {
        this.__opener = active;
      }
    }

    // The focus goes back to the opener unless the app has already moved it
    // somewhere else on the page; where it is now is inside the closing
    // sheet, or nowhere because the closing sheet took it along.
    __restoreFocus(keepOpener) {
      const opener = this.__opener;
      if (!keepOpener) this.__opener = null;
      const active = document.activeElement;
      const lost = !active || active === document.body || active === document.documentElement || this.contains(active);
      if (opener && lost && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    }

    __render() {
      if (!this.__panel) return;
      this.__heading.textContent = this.getAttribute('heading') ?? '';
      this.__panel.setAttribute('aria-label', this.getAttribute('heading') ?? '');
    }
  }

  defineNovaReactiveProperty(NovaSheet, 'open', { type: 'boolean' });
  defineNovaReactiveProperty(NovaSheet, 'heading', { type: 'string' });

  // browser's tab strip is the pattern: a tablist of tabs, one selected;
  // the app renders and switches the panels — the kit only owns the strip.
  class NovaTabs extends HTMLElement {
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'tablist');
      this.__novaStop = rovingGroup(this, 'nova-tab', { horizontal: true });
    }

    disconnectedCallback() {
      this.__novaStop?.();
      this.__novaStop = null;
    }
  }

  class NovaTab extends HTMLElement {
    static get observedAttributes() { return ['selected', 'disabled']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('aria-selected', String(this.hasAttribute('selected')));
      makeActivatable(this, { role: 'tab', activate: () => this.choose() });
      if (this.hasAttribute('closable')) {
        const close = document.createElement('span');
        close.className = 'nova-tab-close';
        close.setAttribute('aria-hidden', 'true');
        close.textContent = '×';
        close.addEventListener('click', event => { event.stopPropagation(); this.close(); });
        this.append(close);
        this.addEventListener('keydown', event => { if (event.key === 'Delete') this.close(); });
      }
    }

    close() {
      const detail = { value: this.getAttribute('value') };
      if (!this.dispatchEvent(new CustomEvent('close', { bubbles: true, cancelable: true, detail }))) return;
      const next = this.nextElementSibling ?? this.previousElementSibling;
      const wasSelected = this.hasAttribute('selected');
      this.remove();
      if (wasSelected) next?.choose?.();
      next?.focus();
    }

    choose() {
      if (this.hasAttribute('selected')) return;
      const group = this.closest('nova-tabs');
      if (group) exclusiveSelect(group, 'nova-tab', this);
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

  // settings' app-permission rows are the pattern: a header row that toggles
  // a body, with a chevron that turns when open and aria-expanded following.
  class NovaDisclosure extends HTMLElement {
    static get observedAttributes() { return ['open', 'heading']; }

    connectedCallback() {
      if (this.__novaReady) {
        // A move takes the observer away with the teardown: children
        // added after it land in the body again.
        this.__observeBody();
        return;
      }
      this.__novaReady = true;
      const header = document.createElement('button');
      header.type = 'button';
      header.className = 'nova-disclosure-header';
      const chevron = document.createElement('span');
      chevron.setAttribute('aria-hidden', 'true');
      chevron.textContent = '›';
      this.__chevron = chevron;
      this.__heading = document.createTextNode(this.getAttribute('heading') ?? '');
      header.append(chevron, this.__heading);
      header.addEventListener('click', () => {
        this.open = !this.open;
        this.dispatchEvent(new CustomEvent('toggle', {
          bubbles: true,
          detail: { open: this.open },
        }));
      });
      const body = document.createElement('div');
      body.className = 'nova-disclosure-body';
      this.__header = header;
      this.__body = body;
      this.append(header, body);
      for (const child of [...this.childNodes]) {
        if (child !== header && child !== body) body.append(child);
      }
      this.__observeBody();
      this.__syncOpen();
    }

    disconnectedCallback() {
      this.__bodyObserver?.disconnect();
      this.__bodyObserver = null;
    }

    // Content appended to the disclosure lands in the body. Watched on
    // every connection: a move takes the observer away with the teardown.
    __observeBody() {
      const adopt = () => {
        for (const child of [...this.childNodes]) {
          if (child.nodeType === Node.ELEMENT_NODE && child !== this.__header && child !== this.__body) {
            this.__body.append(child);
          }
        }
      };
      this.__bodyObserver = new MutationObserver(adopt);
      this.__bodyObserver.observe(this, { childList: true });
      adopt();
    }

    // The body unfolds with a bounce and its rows drop in one after another.
    // Only on a real change, so a first render stays still.
    __setBody(open) {
      const body = this.__body;
      const changed = this.__wasOpen !== undefined && this.__wasOpen !== open;
      this.__wasOpen = open;
      if (!changed && this.__unfold) return;
      const from = body.offsetHeight;
      this.__unfold?.cancel();
      this.__unfold = null;
      body.style.display = '';
      if (!changed || !body.animate || !novaMotionOk(this)) {
        body.style.display = open ? '' : 'none';
        return;
      }
      const shut = { height: '0px', paddingBottom: '0px', overflow: 'hidden' };
      const full = { height: `${body.offsetHeight}px`, overflow: 'hidden' };
      const unfold = body.animate(
        open ? [from ? { ...full, height: `${from}px` } : shut, full] : [full, shut],
        open ? { duration: 460, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' }
          : { duration: 220, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' });
      this.__unfold = unfold;
      unfold.onfinish = () => {
        if (!open) body.style.display = 'none';
        unfold.cancel();
        this.__unfold = null;
      };
      if (!open) return;
      [...body.children].forEach((child, index) => child.animate(
        [{ opacity: 0.01, translate: '0 -14px', scale: '0.96', filter: 'blur(6px)' },
          { opacity: 1, translate: '0 0', scale: '1', filter: 'blur(0)' }],
        { duration: 380, delay: 60 + Math.min(index, 8) * 55,
          easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'backwards' }));
    }

    __syncOpen() {
      const open = this.hasAttribute('open');
      this.__setBody(open);
      this.__chevron.style.transform = open ? 'rotate(90deg)' : 'rotate(0deg)';
      this.__header.setAttribute('aria-expanded', String(open));
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady || !this.__body) return;
      novaSyncAttribute(this, name);
      if (name === 'heading') this.__heading.textContent = this.getAttribute('heading') ?? '';
      else this.__syncOpen();
    }

    __render() {
      if (!this.__body) return;
      this.__heading.textContent = this.getAttribute('heading') ?? '';
      this.__syncOpen();
    }
  }

  defineNovaReactiveProperty(NovaDisclosure, 'open', { type: 'boolean' });
  defineNovaReactiveProperty(NovaDisclosure, 'heading', { type: 'string' });

  // ── Experimental surface (Part D) ──────────────────────────────────────
  // These ship behind the same contracts as the rest of the kit but are
  // newer and may still move; they get gallery sections and tests like
  // everything else.

  // A horizontal navigation landmark. Items are plain children styled by
  // the kit; `selected` marks the current page the way tabs mark selection
  // — the same attribute name as the lists, segments and tabs, because
  // exclusiveSelect drives it.
  class NovaNav extends HTMLElement {
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'navigation');
    }
  }

  // A plain row stays inert; [action] makes the whole row a button, so it
  // must not contain other controls. With `label` (and an optional
  // `description`) the row draws its own text column, so everything else
  // inside it is the control, and it names that control for assistive
  // technology: settings, browser and the other list-like apps built this
  // column by hand before.
  const NOVA_ROW_NAMED_ON_HOST = new Set(['NOVA-TOGGLE', 'NOVA-CHECKBOX', 'NOVA-SEGMENTED', 'NOVA-RADIO-GROUP', 'NOVA-SWATCH-PICKER']);
  const NOVA_ROW_NAMED_INNER = new Set(['NOVA-TEXT-FIELD', 'NOVA-SELECT', 'NOVA-SLIDER', 'NOVA-STEPPER', 'NOVA-COMBOBOX']);
  const NOVA_ROW_CONTROLS = [...NOVA_ROW_NAMED_ON_HOST, ...NOVA_ROW_NAMED_INNER]
    .map(tag => tag.toLowerCase()).concat(['input', 'select', 'textarea']).join(',');
  let novaRowSerial = 0;

  class NovaRow extends HTMLElement {
    static get observedAttributes() { return ['label', 'description', 'aria-label']; }

    get label() { return this.getAttribute('label') ?? ''; }
    set label(value) {
      if (value === null || value === undefined || value === '') this.removeAttribute('label');
      else this.setAttribute('label', String(value));
    }
    get description() { return this.getAttribute('description') ?? ''; }
    set description(value) {
      if (value === null || value === undefined || value === '') this.removeAttribute('description');
      else this.setAttribute('description', String(value));
    }

    connectedCallback() {
      if (this.__novaReady) {
        // A move takes the observer away with the teardown: controls that
        // arrive after it are named again.
        this.__observeControls();
        return;
      }
      this.__novaReady = true;
      if (this.hasAttribute('action')) makeActivatable(this, { role: 'button', activate: () => {} });
      this.__syncText();
    }

    disconnectedCallback() {
      this.__rowObserver?.disconnect();
      this.__rowObserver = null;
    }

    // Controls may arrive after the row is built, or be swapped or named
    // later. aria-label is watched so a name the app gives a control later
    // replaces the one the row lent it.
    __observeControls() {
      if (!this.__text || this.__rowObserver) return;
      this.__rowObserver = new MutationObserver(() => this.__nameControls());
      this.__rowObserver.observe(this, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label'],
      });
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'aria-label') this.__nameButton();
      else this.__syncText();
    }

    // The text column: a label over a description, first in the row so the
    // controls keep their place at the end. It is built once and then kept
    // in step with the attributes.
    __syncText() {
      if (!this.hasAttribute('label')) {
        this.__removeText();
        return;
      }
      if (!this.__text) {
        const base = this.id ? `${this.id}-` : `nova-row-${++novaRowSerial}-`;
        this.__labelEl = document.createElement('span');
        this.__labelEl.className = 'nova-row-label';
        this.__labelEl.id = `${base}label`;
        this.__descEl = document.createElement('span');
        this.__descEl.className = 'nova-caption nova-row-desc';
        this.__descEl.id = `${base}description`;
        this.__text = document.createElement('div');
        this.__text.className = 'nova-row-text';
        this.__text.append(this.__labelEl, this.__descEl);
        this.prepend(this.__text);
        this.__observeControls();
      }
      this.__labelEl.textContent = this.label;
      const description = this.description;
      this.__descEl.textContent = description;
      this.__descEl.hidden = description === '';
      this.__nameButton();
      this.__nameControls();
    }

    __removeText() {
      if (!this.__text) return;
      for (const target of this.__named ?? []) {
        if (target.getAttribute('aria-labelledby') === this.__labelEl.id) target.removeAttribute('aria-labelledby');
      }
      for (const target of this.__described ?? []) {
        if (target.getAttribute('aria-describedby') === this.__descEl.id) target.removeAttribute('aria-describedby');
      }
      this.__named = this.__described = null;
      this.__rowObserver?.disconnect();
      this.__rowObserver = null;
      this.__text.remove();
      if (this.getAttribute('aria-labelledby') === this.__labelEl.id) this.removeAttribute('aria-labelledby');
      if (this.__rowDescribed) {
        if (this.getAttribute('aria-describedby') === this.__descEl.id) this.removeAttribute('aria-describedby');
        this.__rowDescribed = false;
      }
      this.__text = this.__labelEl = this.__descEl = null;
    }

    // An action row is itself the control: its name is the label and its
    // description is the description, unless the app named it itself.
    __nameButton() {
      if (!this.__text || !this.hasAttribute('action')) return;
      const selfNamed = this.hasAttribute('aria-label') || (this.hasAttribute('aria-labelledby')
        && this.getAttribute('aria-labelledby') !== this.__labelEl.id);
      if (selfNamed) {
        if (this.getAttribute('aria-labelledby') === this.__labelEl.id) this.removeAttribute('aria-labelledby');
        return;
      }
      this.setAttribute('aria-labelledby', this.__labelEl.id);
      if (this.__descEl.hidden) {
        if (this.__rowDescribed) this.removeAttribute('aria-describedby');
        this.__rowDescribed = false;
      } else {
        if (!this.hasAttribute('aria-describedby')) this.setAttribute('aria-describedby', this.__descEl.id);
        this.__rowDescribed = this.getAttribute('aria-describedby') === this.__descEl.id;
      }
    }

    // Points every control inside at the label (and the description), unless
    // the app gave it a name of its own; a name the app adds later wins too.
    // The accessible element of a kit control is its host when that carries
    // the role, and the native form control inside otherwise.
    __nameControls() {
      if (!this.__text) return;
      const labelId = this.__labelEl.id;
      const descId = this.__descEl.id;
      const descTarget = this.__descEl.hidden ? null : descId;
      const named = [], described = [];
      for (const control of this.querySelectorAll(NOVA_ROW_CONTROLS)) {
        const tag = control.tagName;
        let target = control;
        if (NOVA_ROW_NAMED_INNER.has(tag)) {
          // The inner control is built when the kit control connects, which
          // can be after the row's own first pass; the observer returns to it.
          target = control.querySelector('input, select, textarea');
          if (!target) continue;
        } else if (!NOVA_ROW_NAMED_ON_HOST.has(tag)) {
          // A native control inside a kit control is named with that
          // control, and a hidden one is not a control at all.
          if (control.closest([...NOVA_ROW_NAMED_INNER].map(t => t.toLowerCase()).join(','))) continue;
          if (control.hidden || control.type === 'hidden' || control.closest('[hidden]')
            || control.getAttribute('aria-hidden') === 'true') continue;
        }
        const ours = target.getAttribute('aria-labelledby') === labelId;
        if (target.hasAttribute('aria-label')) {
          // aria-labelledby outranks aria-label, so ours has to go.
          if (ours) target.removeAttribute('aria-labelledby');
        } else if (!target.hasAttribute('aria-labelledby')) {
          target.setAttribute('aria-labelledby', labelId);
        }
        if (target.getAttribute('aria-labelledby') === labelId) named.push(target);

        const ownDescription = target.getAttribute('aria-describedby');
        if (descTarget) {
          if (ownDescription === null || ownDescription === descId) target.setAttribute('aria-describedby', descTarget);
        } else if (ownDescription === descId) {
          target.removeAttribute('aria-describedby');
        }
        if (target.getAttribute('aria-describedby') === descId) described.push(target);
      }
      // Controls that have left the row take our references with them.
      for (const target of this.__named ?? []) {
        if (!named.includes(target) && target.getAttribute('aria-labelledby') === labelId) target.removeAttribute('aria-labelledby');
      }
      for (const target of this.__described ?? []) {
        if (!described.includes(target) && target.getAttribute('aria-describedby') === descId) target.removeAttribute('aria-describedby');
      }
      this.__named = named;
      this.__described = described;
    }
  }

  class NovaNavItem extends HTMLElement {
    static get observedAttributes() { return ['selected', 'disabled']; }
    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.__syncSelected();
      makeActivatable(this, { role: 'link', activate: () => this.choose() });
    }

    choose() {
      if (this.hasAttribute('selected')) return;
      const group = this.closest('nova-nav');
      if (group) exclusiveSelect(group, 'nova-nav-item', this);
      this.dispatchEvent(new CustomEvent('select', {
        bubbles: true,
        detail: { value: this.getAttribute('value') },
      }));
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'selected') this.__syncSelected();
      else syncDisabled(this);
    }

    __syncSelected() {
      if (this.hasAttribute('selected')) this.setAttribute('aria-current', 'page');
      else this.removeAttribute('aria-current');
    }
  }

  // The native <dialog> underneath gives focus trapping, Escape and focus
  // restoration for free; the contract stays nova-sheet's: Escape, the
  // backdrop and the close button all dispatch `close`, and the app owns
  // the `open` attribute. In engines without showModal (jsdom), the modal
  // falls back to the plain open attribute so the panel still shows.
  class NovaModal extends HTMLElement {
    static get observedAttributes() { return ['open', 'heading']; }

    get open() { return this.hasAttribute('open'); }
    set open(value) { this.toggleAttribute('open', Boolean(value)); }

    connectedCallback() {
      if (this.__novaReady) {
        // A move takes the observer away with the teardown: children
        // added after it land in the dialog again.
        this.__observeDialog();
        // It also takes an open dialog's modality, which the browser drops
        // when the element leaves the document: the modal is shown again.
        if (this.open) {
          if (this.__dialog.open) this.__showModally();
          else this.__syncShow();
        }
        return;
      }
      this.__novaReady = true;
      const dialog = document.createElement('dialog');
      dialog.className = 'nova-modal-panel';
      this.__dialog = dialog;
      const header = document.createElement('div');
      header.className = 'nova-sheet-header';
      const title = document.createElement('div');
      title.className = 'nova-title';
      this.__heading = document.createTextNode(this.getAttribute('heading') ?? '');
      title.append(this.__heading);
      const close = document.createElement('button');
      close.type = 'button';
      close.dataset.novaDismiss = '';
      close.setAttribute('aria-label', 'Close');
      close.append(createNovaCloseIcon());
      close.addEventListener('click', () => this.dispatchEvent(new CustomEvent('close', { bubbles: true })));
      header.append(title, close);
      dialog.append(header);
      for (const child of [...this.childNodes]) dialog.append(child);
      this.append(dialog);
      this.__observeDialog();
      dialog.addEventListener('cancel', event => {
        // The UA's Escape path: keep the dialog open (the app owns `open`)
        // and translate the request into the kit's `close` contract.
        event.preventDefault();
        this.dispatchEvent(new CustomEvent('close', { bubbles: true }));
      });
      dialog.addEventListener('click', event => {
        // Clicks on ::backdrop land on the dialog element itself, and so do
        // clicks on the panel's own padding or the gaps between its
        // children; only a point outside the panel is the backdrop.
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside = event.clientX > rect.left && event.clientX < rect.right
          && event.clientY > rect.top && event.clientY < rect.bottom;
        if (!inside) this.dispatchEvent(new CustomEvent('close', { bubbles: true }));
      });
      dialog.addEventListener('close', () => {
        // A close the kit did not cause (a UA-internal close, another
        // script closing the dialog) still means "close me". The kit's own
        // programmatic close sets __suppressClose, and this event, which
        // the browser queues rather than fires at once, consumes it: a
        // modal closed and reopened in one tick must not report a close.
        if (this.__suppressClose) {
          this.__suppressClose = false;
          return;
        }
        if (this.open) this.dispatchEvent(new CustomEvent('close', { bubbles: true }));
      });
      if (this.open) this.__syncShow();
    }

    disconnectedCallback() {
      this.__dialogObserver?.disconnect();
      this.__dialogObserver = null;
    }

    // Content appended to the modal lands in the dialog. Watched on every
    // connection: a move takes the observer away with the teardown.
    __observeDialog() {
      const adopt = () => {
        for (const child of [...this.childNodes]) {
          if (child.nodeType === Node.ELEMENT_NODE && child !== this.__dialog) this.__dialog.append(child);
        }
      };
      this.__dialogObserver = new MutationObserver(adopt);
      this.__dialogObserver.observe(this, { childList: true });
      adopt();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady || !this.__dialog) return;
      if (name === 'heading') {
        this.__heading.textContent = this.getAttribute('heading') ?? '';
        this.__dialog.setAttribute('aria-label', this.getAttribute('heading') ?? '');
      } else this.__syncShow();
    }

    // showModal needs a closed dialog, so an open one is closed first; the
    // close event this queues is consumed by the dialog's close listener.
    __showModally() {
      const dialog = this.__dialog;
      this.__suppressClose = true;
      try {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      } catch (error) {
        this.__suppressClose = false;
        throw error;
      }
      try {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      } catch {
        dialog.setAttribute('open', '');
      }
    }

    __syncShow() {
      if (this.open) {
        if (!this.__dialog.open) {
          try {
            if (typeof this.__dialog.showModal === 'function') this.__dialog.showModal();
            else this.__dialog.setAttribute('open', '');
          } catch {
            this.__dialog.setAttribute('open', '');
          }
        }
        this.__dialog.setAttribute('aria-label', this.getAttribute('heading') ?? '');
      } else if (this.__dialog.open) {
        this.__suppressClose = true;
        try {
          if (typeof this.__dialog.close === 'function') this.__dialog.close();
          else this.__dialog.removeAttribute('open');
        } catch (error) {
          this.__suppressClose = false;
          throw error;
        }
      }
    }
  }

  // nova-list and nova-sidebar share behaviour; they only differ in styling.
  // Type-to-jump for lists, trees and tables. match() returns null when the key
  // is not typing, otherwise the row to move to (-1 when nothing matches).
  function createTypeAhead(timeout = 600) {
    let buffer = '';
    let typedAt = 0;
    const pending = () => buffer !== '' && Date.now() - typedAt < timeout;
    function match(event, labels, current) {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
        || event.key.length !== 1 || event.target.closest?.('input, textarea, select, [contenteditable]')) return null;
      // A leading space still selects; inside a word it is part of the name.
      if (event.key === ' ' && !pending()) return null;
      if (!pending()) buffer = '';
      buffer += event.key.toLocaleLowerCase();
      typedAt = Date.now();
      // Tapping one letter repeatedly steps through the names starting with it.
      const repeated = [...buffer].every(letter => letter === buffer[0]);
      const needle = repeated ? buffer[0] : buffer;
      const start = repeated ? current + 1 : Math.max(current, 0);
      for (let step = 0; step < labels.length; step += 1) {
        const index = (start + step) % labels.length;
        if (String(labels[index] ?? '').trim().toLocaleLowerCase().startsWith(needle)) return index;
      }
      return -1;
    }
    return { match, pending };
  }

  class NovaListBase extends HTMLElement {
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'listbox');
      this.__novaStop = rovingGroup(this, 'nova-list-item');
      if (this.__novaWired) return;
      this.__novaWired = true;
      if (this.hasAttribute('multi-select')) this.setAttribute('aria-multiselectable', 'true');
      // Capture runs before the row's own activation, which has no event.
      this.addEventListener('click', event => { this.__novaClick = event; }, true);
      this.addEventListener('keydown', event => this.__onMultiKey(event));
      // Capture, so a space inside a typed name never reaches the row.
      this.__typeAhead = createTypeAhead();
      this.addEventListener('keydown', event => this.__onType(event), true);
    }

    __onType(event) {
      const rows = this.__rows().filter(row => !row.hidden);
      const current = rows.indexOf(event.target.closest?.('nova-list-item'));
      if (current < 0) return;
      const index = this.__typeAhead.match(event, rows.map(row => row.textContent), current);
      if (index === null) return;
      event.preventDefault();
      event.stopPropagation();
      rows[index]?.focus();
    }

    disconnectedCallback() {
      this.__novaStop?.();
      this.__novaStop = null;
    }

    get selectedValues() {
      return this.__rows().filter(row => row.hasAttribute('selected')).map(row => row.getAttribute('value'));
    }

    __rows() {
      return [...this.querySelectorAll('nova-list-item:not([disabled])')];
    }

    __pick(row) {
      const click = this.__novaClick;
      this.__novaClick = null;
      const anchor = this.__rows().includes(this.__anchor) ? this.__anchor : null;
      if (click?.shiftKey && anchor) this.__selectRange(anchor, row);
      // detail 0 is Enter or Space, which toggle like Ctrl+click.
      else if (click?.ctrlKey || click?.metaKey || click?.detail === 0) {
        row.toggleAttribute('selected');
        this.__anchor = row;
      } else {
        exclusiveSelect(this, 'nova-list-item', row);
        this.__anchor = row;
      }
      this.__announce(row);
    }

    __selectRange(from, to) {
      const rows = this.__rows();
      const [start, end] = [rows.indexOf(from), rows.indexOf(to)].sort((x, y) => x - y);
      rows.forEach((row, index) => row.toggleAttribute('selected', index >= start && index <= end));
    }

    __onMultiKey(event) {
      if (!this.hasAttribute('multi-select')) return;
      const row = document.activeElement;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        for (const each of this.__rows()) each.setAttribute('selected', '');
        this.__announce(row);
      } else if (event.shiftKey && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)
        && this.__rows().includes(row)) {
        // The roving handler has already moved focus to the new end.
        this.__anchor ??= row;
        this.__selectRange(this.__anchor, row);
        this.__announce(row);
      }
    }

    __announce(row) {
      novaEmit(this, 'select', { value: row?.getAttribute('value') ?? null, values: this.selectedValues });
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
      const group = this.closest('nova-list, nova-sidebar');
      if (group?.hasAttribute('multi-select')) {
        group.__pick(this);
        return;
      }
      if (this.hasAttribute('selected') || !group) return;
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

  // One choice out of a few short options. With `multiple` the same row is
  // a set of toggle chips: several segments stay selected, the arrows only
  // move the focus and Space or a click toggles. The contract follows the
  // combobox: selectedValues is the array of chosen values and value is
  // that array as JSON.
  class NovaSegmented extends HTMLElement {
    static get observedAttributes() { return ['multiple']; }

    get multiple() { return this.hasAttribute('multiple'); }
    set multiple(value) { this.toggleAttribute('multiple', Boolean(value)); }

    get value() {
      if (this.multiple) return JSON.stringify(this.selectedValues);
      const segment = this.querySelector('nova-segment[selected]');
      return segment ? segment.getAttribute('value') : null;
    }

    set value(next) {
      if (!this.multiple) {
        this.selectedValues = next === null || next === undefined ? [] : [next];
        return;
      }
      let values = [];
      try {
        const parsed = JSON.parse(next ?? '[]');
        if (Array.isArray(parsed)) values = parsed;
      } catch {
        // An unparsable value selects nothing.
      }
      this.selectedValues = values;
    }

    // The chosen values in the order of the segments. Assigning it selects
    // exactly those segments, from script, without firing change.
    get selectedValues() {
      return [...this.querySelectorAll('nova-segment[selected]')].map(segment => segment.getAttribute('value'));
    }

    set selectedValues(values) {
      const chosen = new Set((Array.isArray(values) ? values : []).map(value => String(value)));
      for (const segment of this.querySelectorAll('nova-segment')) {
        segment.toggleAttribute('selected', chosen.has(segment.getAttribute('value')));
      }
    }

    // No "already set up" guard here: the modal and other containers move
    // their children, which disconnects and reconnects the group, and the
    // keyboard navigation has to be rebuilt after such a move.
    connectedCallback() {
      this.__novaOwnRole ??= !this.hasAttribute('role');
      this.__syncMode();
      this.__novaStop?.();
      this.__novaStop = rovingGroup(this, 'nova-segment', {
        horizontal: true,
        followFocus: () => !this.multiple,
      });
      this.__observeSize();
    }

    disconnectedCallback() {
      this.__novaStop?.();
      this.__novaStop = null;
      this.__novaSizeObserver?.disconnect();
      this.__novaSizeObserver = null;
      this.__novaSegmentObserver?.disconnect();
      this.__novaSegmentObserver = null;
    }

    // The labels can be together wider than the width given to the control.
    // __syncCaps then caps the segments that are wider than a common limit:
    // the widest labels give up width until the row fits, so a label that is
    // not wider than that limit keeps its own width and the wider ones share
    // what is left and fold. The caps are pixel values, so they are measured
    // again when the control, its container or its segments change.
    __observeSize() {
      this.__novaSegmentObserver ??= new MutationObserver(() => this.__syncCaps());
      this.__novaSegmentObserver.observe(this, { childList: true });
      if (typeof ResizeObserver !== 'function') {
        this.__syncCaps();
        return;
      }
      this.__novaSizeObserver?.disconnect();
      this.__novaSizeObserver ??= new ResizeObserver(() => this.__syncCaps());
      this.__novaSizeObserver.observe(this);
      // A capped row keeps its width when the container grows, so the
      // container is watched as well.
      if (this.parentElement) this.__novaSizeObserver.observe(this.parentElement);
    }

    __syncCaps() {
      const segments = [...this.querySelectorAll('nova-segment')];
      // Only a width or a change of segments means new caps. The caps make
      // the control taller, which is a resize of its own and must not start
      // a second pass.
      const key = `${this.clientWidth}|${this.parentElement?.clientWidth ?? 0}|${segments.length}`;
      if (key === this.__novaCapKey) return;
      this.__novaCapKey = key;
      for (const segment of segments) segment.style.removeProperty('--nova-segment-cap');
      // Zero means the control is not laid out, or hidden.
      if (!segments.length || !this.clientWidth) return;
      const style = getComputedStyle(this);
      const gap = Number.parseFloat(style.columnGap) || 0;
      const inner = this.clientWidth
        - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0)
        - gap * (segments.length - 1);
      const widths = segments.map(segment => segment.getBoundingClientRect().width);
      if (widths.reduce((sum, width) => sum + width, 0) <= inner) return;
      // The narrowest labels keep their width until the remaining width
      // would leave more than that for each of the rest.
      const ascending = [...widths].sort((a, b) => a - b);
      let share = inner;
      let count = ascending.length;
      for (const width of ascending) {
        if (width * count >= share) break;
        share -= width;
        count -= 1;
      }
      const limit = share / count;
      const first = getComputedStyle(segments[0]);
      const chrome = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth']
        .reduce((sum, name) => sum + (Number.parseFloat(first[name]) || 0), 0);
      segments.forEach((segment, index) => {
        // max-width applies to the content box. A segment at most as wide as
        // the limit is left alone, so a rounding difference cannot fold it.
        if (widths[index] <= limit + 0.5) return;
        segment.style.setProperty('--nova-segment-cap', `${Math.max(limit - chrome, 0)}px`);
      });
    }

    attributeChangedCallback() {
      this.__syncMode();
    }

    // One choice is a radio group; several are a group of checkboxes.
    __syncMode() {
      if (this.__novaOwnRole) this.setAttribute('role', this.multiple ? 'group' : 'radiogroup');
      for (const segment of this.querySelectorAll('nova-segment')) segment.__sync?.();
    }

    choose(segment) {
      if (segment.hasAttribute('disabled')) return;
      if (this.multiple) {
        segment.toggleAttribute('selected');
        this.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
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
      this.__novaOwnRole = !this.hasAttribute('role');
      makeActivatable(this, {
        role: 'radio',
        activate: () => this.closest('nova-segmented')?.choose(this),
      });
      this.__sync();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'selected') this.__sync();
      else syncDisabled(this);
    }

    __sync() {
      if (this.__novaOwnRole) this.setAttribute('role', this.closest('nova-segmented')?.multiple ? 'checkbox' : 'radio');
      this.setAttribute('aria-checked', String(this.hasAttribute('selected')));
    }
  }

  // No value attribute means indeterminate.
  class NovaProgress extends HTMLElement {
    static get observedAttributes() { return ['value', 'max']; }

    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'progressbar');
      this.__novaReady = true;
      this.render();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      novaSyncAttribute(this, name);
      this.render();
    }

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

    __render() { this.render(); }
  }

  defineNovaReactiveProperty(NovaProgress, 'value', { type: 'number' });
  defineNovaReactiveProperty(NovaProgress, 'max', { type: 'number' });

  // Initials in a circle. The apps compute the initials into the text
  // content and the CSS sizes and colours the circle; this class only adds
  // the image semantics: role=img plus an accessible name from the `label`
  // attribute or, failing that, the initials themselves. With neither — a
  // purely decorative avatar — the element stays unnamed and an explicit
  // aria-hidden keeps working.
  class NovaAvatar extends HTMLElement {
    static get observedAttributes() { return ['label']; }

    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
      this.#syncLabel();
      // The name is the text when `label` is absent, and an app may rewrite
      // the text at any time.
      this.__novaTextObserver ??= new MutationObserver(() => this.#syncLabel());
      this.__novaTextObserver.observe(this, { childList: true, characterData: true, subtree: true });
    }

    disconnectedCallback() {
      this.__novaTextObserver?.disconnect();
    }

    attributeChangedCallback(name) {
      novaSyncAttribute(this, name);
      if (this.isConnected) this.#syncLabel();
    }

    __render() {
      if (!this.isConnected) return;
      this.#syncLabel();
    }

    #syncLabel() {
      const label = this.getAttribute('label') || this.textContent.trim();
      if (label) this.setAttribute('aria-label', label);
      else this.removeAttribute('aria-label');
    }
  }

  defineNovaReactiveProperty(NovaAvatar, 'label', { type: 'string' });

  // ── Data widgets ─────────────────────────────────────────────────────────
  // Light DOM, virtualized and keyboard-reachable. Rich state (arrays,
  // callbacks) is property-only — it never reflects to an attribute — and
  // writes flow through the same batched render cycle as everything else.
  // Content reaches the DOM as text nodes or prepared nodes; the widgets
  // never build HTML from strings, so app pages stay script-CSP clean.

  const NOVA_VLIST_ROW_HEIGHT = 36;
  // Queued so the find bar re-reads after the sort or swap has been applied.
  function announceNovaFindData(element) {
    queueMicrotask(() => element.dispatchEvent(new CustomEvent('nova-find-data', { bubbles: true })));
  }

  let novaDataTableSerial = 0;
  const NOVA_VLIST_OVERSCAN = 3;

  // Fixed-row-height windowing: the sizer div carries the full content
  // height so the scrollbar is honest, and only the visible rows (plus an
  // overscan) exist in the DOM at any time.
  class NovaVirtualList extends HTMLElement {
    static get observedAttributes() { return ['row-height', 'overscan']; }

    get items() { return this.__novaItems ?? []; }
    set items(value) {
      this.__novaItems = Array.isArray(value) ? value : [];
      scheduleNovaRender(this);
      announceNovaFindData(this);
    }

    get renderItem() { return this.__novaRenderItem ?? null; }
    set renderItem(value) {
      if (value !== null && value !== undefined && typeof value !== 'function') {
        throw new TypeError('nova-virtual-list: renderItem must be a function');
      }
      this.__novaRenderItem = value ?? null;
      scheduleNovaRender(this);
    }

    get visibleRange() { return this.__novaWindow ?? { first: 0, last: -1 }; }

    // What the shell's find bar searches. Set searchText(item, index) when
    // rendering a row is too costly, or has side effects.
    get novaFindSource() {
      // A data table's body searches cell values, not rendered rows.
      if (this.__novaTable) return this.__novaTable.__findSource();
      return {
        count: () => this.items.length,
        texts: index => {
          const item = this.items[index];
          if (typeof this.searchText === 'function') return [String(this.searchText(item, index))];
          const content = this.__novaRenderItem ? this.__novaRenderItem(item, index) : item;
          return [content instanceof Node ? content.textContent : String(content ?? '')];
        },
        reveal: async index => {
          this.scrollToIndex(index);
          await new Promise(resolve => requestAnimationFrame(() => resolve()));
          return [...this.querySelectorAll(`.nova-vlist-row[aria-posinset="${index + 1}"]`)];
        },
      };
    }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      if (!this.hasAttribute('role')) this.setAttribute('role', 'list');
      if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0');
      const sizer = document.createElement('div');
      sizer.className = 'nova-vlist-sizer';
      this.__sizer = sizer;
      this.append(sizer);
      this.addEventListener('scroll', () => scheduleNovaRender(this), { passive: true });
      this.addEventListener('keydown', event => this.__scrollByKey(event));
      scheduleNovaRender(this);
    }

    // Aligns a row into view; virtualized tables drive this from keyboard
    // navigation.
    scrollToIndex(index, { align = 'nearest' } = {}) {
      const rowHeight = this.__rowHeight();
      const top = index * rowHeight;
      if (align === 'center') {
        this.scrollTop = Math.max(top + rowHeight / 2 - this.clientHeight / 2, 0);
      } else if (align === 'start' || top < this.scrollTop) this.scrollTop = top;
      else if (align === 'end' || top + rowHeight > this.scrollTop + this.clientHeight) {
        this.scrollTop = Math.max(top + rowHeight - this.clientHeight, 0);
      }
      scheduleNovaRender(this);
    }

    __rowHeight() {
      return Math.max(Number(this.rowHeight) > 0 ? Number(this.rowHeight) : NOVA_VLIST_ROW_HEIGHT, 1);
    }

    __scrollByKey(event) {
      // Keys pressed inside a control in a row (the data table's inline
      // editor, a button a renderer returned) belong to that control; a
      // re-render here would take the control away from under the user.
      if (event.target !== this
        && event.target.closest?.('button, input, select, textarea, a[href], [contenteditable]')) return;
      const rowHeight = this.__rowHeight();
      const jumps = {
        ArrowDown: rowHeight * 3,
        ArrowUp: -rowHeight * 3,
        PageDown: Math.max(this.clientHeight, rowHeight * 3),
        PageUp: -Math.max(this.clientHeight, rowHeight * 3),
        Home: -this.scrollTop,
        End: this.__sizer.scrollHeight,
      };
      if (!(event.key in jumps)) return;
      event.preventDefault();
      this.scrollTop += jumps[event.key];
      scheduleNovaRender(this);
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      novaSyncAttribute(this, name);
      scheduleNovaRender(this);
    }

    __render() {
      if (!this.__sizer) return;
      const rowHeight = this.__rowHeight();
      const items = this.__novaItems ?? [];
      // No overscan attribute means the documented default of 3.
      const overscan = this.overscan === null
        ? NOVA_VLIST_OVERSCAN
        : Math.max(Number(this.overscan) || 0, 0);
      this.__sizer.style.setProperty('height', `${items.length * rowHeight}px`);

      const first = Math.max(Math.floor(this.scrollTop / rowHeight) - overscan, 0);
      const visible = Math.ceil(this.clientHeight / rowHeight) + 2 * overscan + 1;
      const last = Math.min(first + visible, items.length) - 1;
      this.__novaWindow = { first, last };

      // Rebuild the window each pass: the window is small by construction,
      // and rows carry no per-row state worth diffing.
      this.__sizer.textContent = '';
      for (let index = first; index <= last; index++) {
        const row = document.createElement('div');
        row.className = 'nova-vlist-row';
        row.setAttribute('role', this.__novaRowRole ?? 'listitem');
        row.setAttribute('aria-setsize', String(items.length));
        row.setAttribute('aria-posinset', String(index + 1));
        row.style.setProperty('top', `${index * rowHeight}px`);
        row.style.setProperty('height', `${rowHeight}px`);
        const content = this.__novaRenderItem
          ? this.__novaRenderItem(items[index], index)
          : (items[index] === null || items[index] === undefined ? '' : String(items[index]));
        if (typeof content === 'string') row.append(content);
        else if (content) row.append(content);
        this.__sizer.append(row);
      }
    }
  }

  defineNovaReactiveProperty(NovaVirtualList, 'rowHeight', { type: 'number', attribute: 'row-height' });
  defineNovaReactiveProperty(NovaVirtualList, 'overscan', { type: 'number' });

  // Sortable, keyboard-navigable grid on top of the virtual list. The
  // header lives outside the scrolling body (sticky), the body is the
  // virtual list with row roles, and the keyboard moves a cursor that is
  // announced with aria-activedescendant — DOM focus stays on the grid, so
  // a re-render can never drop it.
  class NovaDataTable extends HTMLElement {
    static get observedAttributes() { return ['row-height', 'selectable', 'editable', 'resizable-columns', 'reorderable-columns']; }

    get columns() { return this.__novaColumns ?? []; }
    set columns(value) {
      this.__novaColumns = Array.isArray(value) ? value : [];
      scheduleNovaRender(this);
    }

    get items() { return this.__novaItems ?? []; }
    set items(value) {
      this.__novaItems = Array.isArray(value) ? value : [];
      this.__novaSelectedRows = new Set();
      scheduleNovaRender(this);
      announceNovaFindData(this);
    }

    get sortKey() { return this.__novaSortKey ?? null; }
    set sortKey(value) {
      this.__novaSortKey = typeof value === 'string' && value ? value : null;
      if (this.__novaSortKey && !this.sortDir) this.__novaSortDir = 'asc';
      scheduleNovaRender(this);
      announceNovaFindData(this);
    }

    get sortDir() { return this.__novaSortDir ?? null; }
    set sortDir(value) {
      this.__novaSortDir = value === 'asc' || value === 'desc' ? value : null;
      scheduleNovaRender(this);
      announceNovaFindData(this);
    }

    get selectedRows() { return [...(this.__novaSelectedRows ?? [])]; }
    set selectedRows(values) {
      this.__novaSelectedRows = new Set(Array.isArray(values) ? values : []);
      scheduleNovaRender(this);
    }

    get selectable() { return this.hasAttribute('selectable'); }
    set selectable(value) { this.toggleAttribute('selectable', Boolean(value)); }
    get editable() { return this.hasAttribute('editable'); }
    set editable(value) { this.toggleAttribute('editable', Boolean(value)); }

    // Optional row renderer: renderCell(value, { item, column, index, col })
    // returns a Node (the cell shows it as-is) or anything else (shown as
    // text). Leave it unset for plain text cells.
    get renderCell() { return this.__novaRenderCell ?? null; }
    set renderCell(value) {
      this.__novaRenderCell = typeof value === 'function' ? value : null;
      scheduleNovaRender(this);
    }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      if (!this.hasAttribute('role')) this.setAttribute('role', 'grid');
      if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0');
      // Cell ids are unique per table: two tables on one page would repeat
      // them, and aria-activedescendant of the second would name a cell of
      // the first.
      this.__novaCellSerial ??= ++novaDataTableSerial;
      this.__cursor = { row: 0, col: 0 };
      this.__novaSelectedRows ??= new Set();
      this.__novaColumnOrder = null;
      this.__novaColumnWidths = {};

      const header = document.createElement('div');
      header.className = 'nova-table-header';
      header.setAttribute('role', 'rowgroup');
      this.__headerRow = document.createElement('div');
      this.__headerRow.className = 'nova-table-row';
      this.__headerRow.setAttribute('role', 'row');
      header.append(this.__headerRow);
      this.__header = header;

      const body = document.createElement('div');
      body.className = 'nova-table-body';
      const list = document.createElement('nova-virtual-list');
      list.setAttribute('role', 'rowgroup');
      list.__novaRowRole = 'row';
      list.__novaTable = this;
      this.__list = list;
      body.append(list);
      this.__body = body;

      this.append(header, body);
      this.__typeAhead = createTypeAhead();
      this.addEventListener('keydown', event => this.__jumpByTyping(event) || this.__navigate(event));
      this.addEventListener('click', event => this.__onClick(event));
      // Cells cut off by their column show the full text on hover.
      this.__truncationCard = createNovaHoverCard(this, cell => {
        const text = cell.querySelector('.nova-table-cell-text');
        return text && text.scrollWidth > text.clientWidth ? text.textContent : null;
      }, { selector: '.nova-table-cell' });
      // Double-click on an editable cell opens the inline editor directly.
      this.addEventListener('dblclick', event => {
        if (!this.editable) return;
        const row = event.target.closest('.nova-vlist-row');
        if (!row || !this.__list.contains(row)) return;
        const index = [...this.__list.querySelectorAll('.nova-vlist-row')].indexOf(row);
        const cells = row.querySelectorAll('.nova-table-cell');
        const cellIndex = [...cells].indexOf(event.target.closest('.nova-table-cell'));
        if (cellIndex < 0) return;
        const ordered = this.__orderedColumns();
        const column = ordered[cellIndex - (this.selectable ? 1 : 0)];
        if (column?.editable) this.__beginEdit(index, column);
      });
      this.__initColumnResize();
      scheduleNovaRender(this);
    }

    __findSource() {
      let sorted = null;
      return {
        count: () => (sorted = this.__sortedItems()).length,
        texts: index => {
          const item = (sorted ??= this.__sortedItems())[index];
          return this.__orderedColumns().map((column, col) => {
            const value = item?.[column.key];
            if (typeof this.renderCell === 'function') {
              const rendered = this.renderCell(value, { item, column, index, col });
              return rendered instanceof Node ? rendered.textContent : String(rendered ?? '');
            }
            return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
          });
        },
        reveal: async index => {
          this.__list.scrollToIndex(index);
          await new Promise(resolve => requestAnimationFrame(() => resolve()));
          const row = this.__list.querySelector(`.nova-vlist-row[aria-posinset="${index + 1}"]`);
          return [...row?.querySelectorAll('.nova-table-cell:not(.nova-table-select-cell)') ?? []];
        },
      };
    }

    disconnectedCallback() {
      this.__truncationCard?.hide();
    }

    // Matches against the first column, which is where names live.
    __jumpByTyping(event) {
      const key = this.__orderedColumns()[0]?.key;
      const current = this.__cursor?.row ?? 0;
      const row = this.__typeAhead.match(event, this.__sortedItems().map(item => item?.[key]), current);
      if (row === null) return false;
      event.preventDefault();
      if (row >= 0) {
        this.__cursor = { row, col: this.__cursor?.col ?? 0 };
        this.__list.scrollToIndex(row);
        scheduleNovaRender(this);
      }
      return true;
    }

    __orderedColumns() {
      const columns = this.__novaColumns ?? [];
      if (!this.__novaColumnOrder) return columns;
      const order = [...this.__novaColumnOrder];
      return columns.slice().sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    }

    __columnByKey(key) {
      return (this.__novaColumns ?? []).find(column => column.key === key) ?? null;
    }

    __onClick(event) {
      // Row selection checkbox column.
      const checkCell = event.target.closest('[data-nova-select-row]');
      if (checkCell) {
        event.preventDefault();
        const index = Number(checkCell.dataset.novaSelectRow);
        const item = this.__sortedItems()[index];
        if (this.__novaSelectedRows.has(index)) this.__novaSelectedRows.delete(index);
        else this.__novaSelectedRows.add(index);
        this.__announceSelection(item);
        scheduleNovaRender(this);
        return;
      }
      // Header select-all checkbox.
      if (event.target.closest('[data-nova-select-all]')) {
        const rows = this.__sortedItems().length;
        if (this.__novaSelectedRows.size >= rows) this.__novaSelectedRows.clear();
        else this.__novaSelectedRows = new Set(this.__sortedItems().map((_, index) => index));
        this.__announceSelection(null);
        scheduleNovaRender(this);
        return;
      }
      // Column reorder: header drag with a data key.
      const dragHeader = event.target.closest('[data-nova-column-key]');
      if (dragHeader && this.hasAttribute('reorderable-columns')) {
        // Reordering happens through dragstart (below); this is the drop.
      }
    }

    __announceSelection(item) {
      this.dispatchEvent(new CustomEvent('selectionchange', {
        bubbles: true,
        detail: {
          selectedRows: [...this.__novaSelectedRows],
          selectedItems: this.__sortedItems().filter((_, index) => this.__novaSelectedRows.has(index)),
          item,
        },
      }));
    }

    // Inline cell editing: double-click (or Enter twice) on an editable
    // column swaps the cell's text for an input; commit on Enter/blur,
    // cancel on Escape. The item object is never mutated — `cellchange`
    // carries the proposed value and the app decides.
    __beginEdit(index, column) {
      if (!this.editable || !column?.editable) return;
      const item = this.__sortedItems()[index];
      if (!item) return;
      const row = this.__list.querySelector(`.nova-vlist-row[style*="top: ${index * this.__rowHeight()}px"]`)
        ?? this.__list.querySelectorAll('.nova-vlist-row')[index];
      const cell = row?.querySelectorAll('.nova-table-cell')[this.__orderedColumns().indexOf(column)
        + (this.selectable ? 1 : 0)];
      if (!cell || cell.querySelector('input')) return;
      const input = document.createElement('input');
      input.className = 'nova-input nova-table-cell-editor';
      input.value = String(item?.[column.key] ?? '');
      input.setAttribute('aria-label', `Edit ${column.label ?? column.key}`);
      cell.textContent = '';
      cell.append(input);
      input.focus();
      input.select();
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        scheduleNovaRender(this);
        // The editor swallowed the table's focus when it opened; give it
        // back so arrow keys keep moving the cursor.
        Promise.resolve().then(() => this.focus());
      };
      const commit = () => {
        if (closed) return;
        this.dispatchEvent(new CustomEvent('cellchange', {
          bubbles: true,
          detail: { index, key: column.key, value: input.value, item, previous: item?.[column.key] },
        }));
        close();
      };
      const cancel = () => {
        if (closed) return;
        this.dispatchEvent(new CustomEvent('cellcancel', {
          bubbles: true,
          detail: { index, key: column.key, item },
        }));
        close();
      };
      input.addEventListener('keydown', editEvent => {
        if (editEvent.key === 'Enter') {
          editEvent.preventDefault();
          commit();
        } else if (editEvent.key === 'Escape') {
          editEvent.preventDefault();
          cancel();
        }
      });
      // A blur that happens while the table itself is being torn down must
      // not report a commit; only user-initiated blurs commit.
      input.addEventListener('blur', () => {
        if (closed) return;
        commit();
      });
    }

    // Pointer-based column resizing: a drag edge on each column header.
    __initColumnResize() {
      this.__header.addEventListener('pointerdown', event => {
        if (!this.hasAttribute('resizable-columns')) return;
        const handle = event.target.closest('.nova-table-resize-handle');
        if (!handle) return;
        const key = handle.dataset.novaColumnKey;
        event.preventDefault();
        const column = this.__columnByKey(key);
        const start = event.clientX;
        const startWidth = this.__novaColumnWidths[key]
          ?? handle.parentElement.getBoundingClientRect().width ?? 120;
        const move = moveEvent => {
          const next = Math.max(startWidth + moveEvent.clientX - start, 40);
          this.__novaColumnWidths[key] = next;
          handle.parentElement.style.setProperty('width', `${next}px`);
        };
        const up = () => {
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', up);
          this.dispatchEvent(new CustomEvent('columnresize', {
            bubbles: true,
            detail: { key, width: this.__novaColumnWidths[key], column },
          }));
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
      });
    }

    __rowHeight() {
      return Math.max(Number(this.getAttribute('row-height')) > 0
        ? Number(this.getAttribute('row-height')) : NOVA_VLIST_ROW_HEIGHT, 1);
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      novaSyncAttribute(this, name);
      scheduleNovaRender(this);
    }

    __sortedItems() {
      const items = this.__novaItems ?? [];
      const { sortKey, sortDir } = this;
      if (!sortKey) return items;
      const direction = sortDir === 'desc' ? -1 : 1;
      return [...items].sort((a, b) => {
        const av = a?.[sortKey];
        const bv = b?.[sortKey];
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * direction;
        return String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true }) * direction;
      });
    }

    __toggleSort(key) {
      if (this.sortKey === key) this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        this.__novaSortKey = key;
        this.__novaSortDir = 'asc';
        announceNovaFindData(this);
      }
      this.dispatchEvent(new CustomEvent('sortchange', {
        bubbles: true,
        detail: { key: this.sortKey, dir: this.sortDir },
      }));
      scheduleNovaRender(this);
    }

    __navigate(event) {
      // A key pressed inside one of the table's own controls (a header
      // button, the select-all box, a resize handle, the inline editor)
      // belongs to that control: the caret in the editor moves with the
      // arrows, and Enter on a sort button must not also activate a cell.
      if (event.target !== this
        && event.target.closest?.('button, input, select, textarea, a[href], [role="separator"]')) return;
      const rows = (this.__novaItems ?? []).length;
      const cols = (this.__novaColumns ?? []).length;
      if (rows === 0 || cols === 0) return;
      const cursor = { ...this.__cursor };
      if (event.key === 'ArrowDown') cursor.row = Math.min(cursor.row + 1, rows - 1);
      else if (event.key === 'ArrowUp') cursor.row = Math.max(cursor.row - 1, 0);
      else if (event.key === 'ArrowRight') cursor.col = Math.min(cursor.col + 1, cols - 1 + (this.selectable ? 1 : 0));
      else if (event.key === 'ArrowLeft') cursor.col = Math.max(cursor.col - 1, 0);
      else if (event.key === 'Home' && !event.ctrlKey) cursor.col = 0;
      else if (event.key === 'End' && !event.ctrlKey) cursor.col = cols - 1 + (this.selectable ? 1 : 0);
      else if (event.key === 'PageDown') cursor.row = Math.min(cursor.row + 10, rows - 1);
      else if (event.key === 'PageUp') cursor.row = Math.max(cursor.row - 10, 0);
      else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const item = this.__sortedItems()[this.__cursor.row];
        const ordered = this.__orderedColumns();
        const column = ordered[this.__cursor.col - (this.selectable ? 1 : 0)] ?? ordered[0];
        this.dispatchEvent(new CustomEvent('cellactivate', {
          bubbles: true,
          detail: { row: this.__cursor.row, col: this.__cursor.col, item },
        }));
        // A second Enter (or the F2 key) on an editable cell begins the
        // inline editor; the first Enter just activates.
        if (event.key === 'Enter' && (event.detail === 1 || this.__novaEditArmed)
          && this.editable && column?.editable) {
          this.__beginEdit(this.__cursor.row, column);
        }
        this.__novaEditArmed = event.key === 'Enter' && !this.__novaEditArmed;
        return;
      } else if (event.key === 'F2') {
        event.preventDefault();
        const ordered = this.__orderedColumns();
        const column = ordered[this.__cursor.col - (this.selectable ? 1 : 0)] ?? ordered[0];
        this.__beginEdit(this.__cursor.row, column);
        return;
      } else return;
      event.preventDefault();
      this.__cursor = cursor;
      this.__list.scrollToIndex(cursor.row);
      scheduleNovaRender(this);
    }

    // A column's alignment, as components.md spells it (start, center, end)
    // and as the older examples spell it (left, right).
    __align(column, target) {
      const align = column?.align;
      if (align) target.style.setProperty('justify-content',
        align === 'end' || align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start');
    }

    __columnWidth(column) {
      if (column?.key && this.__novaColumnWidths?.[column.key]) {
        return `width: ${this.__novaColumnWidths[column.key]}px;`;
      }
      return column?.width ? `width: ${column.width};` : '';
    }

    __render() {
      if (!this.__list) return;
      const columns = this.__orderedColumns();
      const items = this.__sortedItems();
      const rowHeight = this.__rowHeight();
      this.setAttribute('aria-colcount', String(columns.length + (this.selectable ? 1 : 0)));
      this.setAttribute('aria-rowcount', String(items.length + 1));

      this.__headerRow.textContent = '';
      if (this.selectable) {
        const cell = document.createElement('div');
        cell.className = 'nova-table-columnheader nova-table-select-all';
        cell.setAttribute('role', 'columnheader');
        const all = document.createElement('input');
        all.type = 'checkbox';
        all.setAttribute('aria-label', 'Select all rows');
        all.checked = items.length > 0 && this.__novaSelectedRows.size >= items.length;
        all.dataset.novaSelectAll = '';
        cell.append(all);
        this.__headerRow.append(cell);
      }
      for (const column of columns) {
        const cell = document.createElement('div');
        cell.className = 'nova-table-columnheader';
        cell.setAttribute('role', 'columnheader');
        cell.setAttribute('scope', 'col');
        cell.style.cssText = this.__columnWidth(column);
        if (this.hasAttribute('reorderable-columns')) {
          cell.draggable = true;
          cell.dataset.novaColumnKey = column.key;
          cell.addEventListener('dragstart', event => {
            this.__novaDragColumnKey = column.key;
            event.dataTransfer?.setData('text/plain', column.key);
          });
          cell.addEventListener('dragover', event => {
            if (this.__novaDragColumnKey && this.__novaDragColumnKey !== column.key) event.preventDefault();
          });
          cell.addEventListener('drop', event => {
            event.preventDefault();
            const from = this.__novaDragColumnKey;
            this.__novaDragColumnKey = null;
            if (!from || from === column.key) return;
            const order = (this.__novaColumnOrder ?? (this.__novaColumnOrder = columns.map(entry => entry.key)));
            const fromIndex = order.indexOf(from);
            const toIndex = order.indexOf(column.key);
            if (fromIndex === -1 || toIndex === -1) return;
            order.splice(toIndex, 0, ...order.splice(fromIndex, 1));
            this.dispatchEvent(new CustomEvent('columnreorder', {
              bubbles: true,
              detail: { order: [...order], from, to: column.key },
            }));
            scheduleNovaRender(this);
          });
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = column.label ?? String(column.key ?? '');
        this.__align(column, button);
        if (column.sortable) {
          button.setAttribute('aria-label', `${column.label ?? column.key}, activate to sort`);
          button.addEventListener('click', () => this.__toggleSort(column.key));
          cell.setAttribute('aria-sort', this.sortKey === column.key
            ? (this.sortDir === 'desc' ? 'descending' : 'ascending') : 'none');
        } else {
          button.disabled = true;
        }
        cell.append(button);
        if (this.hasAttribute('resizable-columns')) {
          const handle = document.createElement('div');
          handle.className = 'nova-table-resize-handle';
          handle.dataset.novaColumnKey = column.key;
          handle.setAttribute('role', 'separator');
          handle.setAttribute('aria-orientation', 'vertical');
          handle.setAttribute('aria-label', `Resize ${column.label ?? column.key} column`);
          handle.tabIndex = 0;
          handle.addEventListener('keydown', event => {
            const width = this.__novaColumnWidths[column.key]
              ?? cell.getBoundingClientRect().width ?? 120;
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              this.__novaColumnWidths[column.key] = Math.max(width - 16, 40);
              scheduleNovaRender(this);
              this.dispatchEvent(new CustomEvent('columnresize', {
                bubbles: true,
                detail: { key: column.key, width: this.__novaColumnWidths[column.key], column },
              }));
            } else if (event.key === 'ArrowRight') {
              event.preventDefault();
              this.__novaColumnWidths[column.key] = width + 16;
              scheduleNovaRender(this);
              this.dispatchEvent(new CustomEvent('columnresize', {
                bubbles: true,
                detail: { key: column.key, width: this.__novaColumnWidths[column.key], column },
              }));
            }
          });
          cell.append(handle);
        }
        this.__headerRow.append(cell);
      }

      const cursor = this.__cursor ?? { row: 0, col: 0 };
      this.__list.rowHeight = rowHeight;
      this.__list.items = items;
      this.__list.renderItem = (item, index) => {
        const fragment = document.createDocumentFragment();
        if (this.selectable) {
          const checkCell = document.createElement('div');
          checkCell.className = 'nova-table-cell nova-table-select-cell';
          const check = document.createElement('input');
          check.type = 'checkbox';
          check.setAttribute('aria-label', `Select row ${index + 1}`);
          check.checked = this.__novaSelectedRows.has(index);
          check.dataset.novaSelectRow = String(index);
          checkCell.append(check);
          fragment.append(checkCell);
        }
        columns.forEach((column, col) => {
          const cell = document.createElement('div');
          cell.className = 'nova-table-cell';
          cell.id = `nova-table-cell-${this.__novaCellSerial}-${index}-${col + (this.selectable ? 1 : 0)}`;
          cell.style.cssText = this.__columnWidth(column);
          this.__align(column, cell);
          if (index === cursor.row && col + (this.selectable ? 1 : 0) === cursor.col) cell.classList.add('nova-table-active');
          if (this.editable && column.editable) cell.classList.add('nova-table-cell-editable');
          const value = item?.[column.key];
          // The cell is a flex box, where bare text never ellipsizes and a
          // right-aligned overflow loses its leading digits.
          const appendText = text => {
            const span = document.createElement('span');
            span.className = 'nova-table-cell-text';
            span.textContent = text;
            cell.append(span);
          };
          if (typeof this.renderCell === 'function') {
            const rendered = this.renderCell(value, { item, column, index, col });
            if (rendered instanceof Node) cell.append(rendered);
            else if (rendered != null) appendText(String(rendered));
          } else {
            appendText(typeof value === 'string' || typeof value === 'number' ? String(value) : '');
          }
          fragment.append(cell);
        });
        return fragment;
      };
      // The cursor row is announced on the grid itself; DOM focus never
      // enters the rebuilt body, so virtualization cannot drop it.
      if (items.length > 0) this.setAttribute('aria-activedescendant', `nova-table-cell-${this.__novaCellSerial}-${cursor.row}-${cursor.col}`);
      else this.removeAttribute('aria-activedescendant');
    }
  }


  defineNovaReactiveProperty(NovaDataTable, 'rowHeight', { type: 'number', attribute: 'row-height' });

  // Collapsible tree with full arrow-key movement: Right expands or enters
  // the first child, Left collapses or jumps to the parent. Nodes come from
  // the items property as { id, label, children, expanded, icon } plain
  // objects; expansion toggles live in the element, never written back into
  // app objects. The `draggable` attribute adds drag-and-drop reparenting: a
  // row dropped on another row fires `nodemove` (detail: id, from, to) and
  // the app re-parents its own data — dropping into a descendant is
  // canceled so a subtree can never become its own child.
  class NovaTree extends HTMLElement {
    static get observedAttributes() { return ['draggable-tree', 'multi-select']; }

    get items() { return this.__novaItems ?? []; }
    set items(value) {
      this.__novaItems = Array.isArray(value) ? value : [];
      scheduleNovaRender(this);
    }

    get selectedId() { return this.__novaSelectedId ?? null; }
    set selectedId(value) {
      this.__novaSelectedId = value === null || value === undefined ? null : String(value);
      this.__novaSelectedIds = this.__novaSelectedId === null ? [] : [this.__novaSelectedId];
      scheduleNovaRender(this);
    }

    get multiSelect() { return this.hasAttribute('multi-select'); }
    set multiSelect(value) { this.toggleAttribute('multi-select', Boolean(value)); }

    // All selected node ids: one entry, or several with multi-select.
    get selectedIds() { return [...(this.__novaSelectedIds ?? [])]; }
    set selectedIds(values) {
      this.__novaSelectedIds = Array.isArray(values) ? values.map(value => String(value)) : [];
      this.__novaSelectedId = this.__novaSelectedIds[0] ?? null;
      scheduleNovaRender(this);
    }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      if (!this.hasAttribute('role')) this.setAttribute('role', 'tree');
      this.__collapsed = new Set();
      this.__forcedOpen = new Set();
      this.__active = 0;
      this.addEventListener('keydown', event => this.__navigate(event));
      this.addEventListener('click', event => this.__onClick(event));
      this.__initDrag();
      scheduleNovaRender(this);
    }

    attributeChangedCallback(name) {
      if (name === 'draggable-tree' && this.__novaReady) {
        this.__initDrag();
        scheduleNovaRender(this);
      } else if (name === 'multi-select' && this.__novaReady) {
        scheduleNovaRender(this);
      }
    }

    // expand() and toggle() also open a node whose item says expanded: false;
    // the forced-open state lives in the element, so app objects stay intact.
    expand(id) {
      const key = String(id);
      this.__collapsed.delete(key);
      this.__forcedOpen.add(key);
      this.__rerender();
    }
    collapse(id) {
      const key = String(id);
      this.__collapsed.add(key);
      this.__forcedOpen.delete(key);
      this.__rerender();
    }
    toggle(id) {
      const key = String(id);
      if (this.__isOpen({ id: key })) this.collapse(key);
      else this.expand(key);
      this.__rerender();
    }

    __rerender() { scheduleNovaRender(this); }

    // Focus follows the cursor after the batched render has rebuilt the
    // rows, so the tab stop always lands on the row the cursor points at.
    __focusActive() {
      Promise.resolve().then(() => {
        this.querySelectorAll('.nova-tree-row')[this.__active]?.focus();
      });
    }

    __isOpen(item) {
      if (this.__collapsed.has(String(item.id))) return false;
      if (this.__forcedOpen.has(String(item.id))) return true;
      return item.expanded !== false;
    }

    __flatten(items, level, parentIndex, out) {
      for (const item of items ?? []) {
        if (!item || typeof item !== 'object') continue;
        const index = out.length;
        const children = Array.isArray(item.children) ? item.children : [];
        out.push({ item, level, parentIndex, hasChildren: children.length > 0 });
        if (children.length > 0 && this.__isOpen(item)) {
          this.__flatten(children, level + 1, index, out);
        }
      }
      return out;
    }

    __visible() {
      return this.__flatten(this.__novaItems ?? [], 1, -1, []);
    }

    __onClick(event) {
      const row = event.target.closest?.('.nova-tree-row');
      if (!row || !this.contains(row)) return;
      // Ids may be numbers; the row carries the string form.
      const index = this.__visible().findIndex(entry => String(entry.item.id) === row.dataset.id);
      if (event.target.classList.contains('nova-tree-chevron')) {
        this.toggle(row.dataset.id);
        this.__active = Math.max(index, 0);
        this.__focusActive();
        return;
      }
      if (event.target.classList.contains('nova-tree-check')) {
        this.__active = Math.max(index, 0);
        this.__select(row.dataset.id, { additive: true });
        return;
      }
      this.__active = Math.max(index, 0);
      this.__select(row.dataset.id, { additive: event.ctrlKey || event.metaKey });
    }

    // ── Drag-and-drop reparenting ────────────────────────────────────────
    // Rows become draggable sources and drop targets only when the tree
    // carries `draggable-tree`. The DOM visual (a .nova-tree-drop-target
    // class) is a hint; the data never changes here — `nodemove` tells the
    // app what the user asked for.
    __initDrag() {
      if (this.__novaTreeDragWired) return;
      this.__novaTreeDragWired = true;
      this.addEventListener('dragstart', event => {
        if (!this.hasAttribute('draggable-tree')) return;
        const row = event.target.closest?.('.nova-tree-row');
        if (!row || !this.contains(row)) return;
        this.__novaDragId = row.dataset.id;
        event.dataTransfer?.setData('text/plain', row.dataset.id);
        event.dataTransfer && (event.dataTransfer.effectAllowed = 'move');
      });
      this.addEventListener('dragover', event => {
        if (!this.hasAttribute('draggable-tree') || !this.__novaDragId) return;
        const row = event.target.closest?.('.nova-tree-row');
        if (!row || !this.contains(row)) return;
        if (row.dataset.id === this.__novaDragId
          || this.__isDescendant(this.__novaDragId, row.dataset.id)
          || !this.__canAcceptChildren(row.dataset.id)) return;
        event.preventDefault();
        this.querySelectorAll('.nova-tree-drop-target').forEach(node => node.classList.remove('nova-tree-drop-target'));
        row.classList.add('nova-tree-drop-target');
      });
      this.addEventListener('dragleave', event => {
        const row = event.target.closest?.('.nova-tree-row');
        if (row) row.classList.remove('nova-tree-drop-target');
      });
      this.addEventListener('drop', event => {
        if (!this.hasAttribute('draggable-tree')) return;
        event.preventDefault();
        const row = event.target.closest?.('.nova-tree-row');
        this.querySelectorAll('.nova-tree-drop-target').forEach(node => node.classList.remove('nova-tree-drop-target'));
        const from = this.__novaDragId;
        this.__novaDragId = null;
        if (!row || !this.contains(row) || !from) return;
        if (row.dataset.id === from || this.__isDescendant(from, row.dataset.id)) return;
        const detail = { id: from, from: this.__parentOf(from), to: row.dataset.id };
        const request = new CustomEvent('nodemove', { bubbles: true, cancelable: true, detail });
        this.dispatchEvent(request);
        if (!request.defaultPrevented) {
          // Default behavior: re-parent inside the element's own copy of
          // the items, so a plain tree works without any app wiring.
          const moved = this.__findNode(from);
          if (moved) {
            const target = this.__findNode(row.dataset.id);
            if (target && Array.isArray(target.children)) {
              this.__removeNode(from);
              (target.children ??= []).push(moved);
              this.__collapsed.delete(String(target.id));
              scheduleNovaRender(this);
            }
          }
        }
      });
      this.addEventListener('dragend', () => {
        this.__novaDragId = null;
        this.querySelectorAll('.nova-tree-drop-target').forEach(node => node.classList.remove('nova-tree-drop-target'));
      });
    }

    __canAcceptChildren(id) {
      return Array.isArray(this.__findNode(id)?.children);
    }

    __findNode(id, list = this.__novaItems ?? []) {
      for (const item of list) {
        if (String(item?.id) === String(id)) return item;
        const found = this.__findNode(id, Array.isArray(item?.children) ? item.children : []);
        if (found) return found;
      }
      return null;
    }

    __parentOf(id, list = this.__novaItems ?? [], parent = null) {
      for (const item of list) {
        if (String(item?.id) === String(id)) return parent;
        const children = Array.isArray(item?.children) ? item.children : [];
        const found = this.__parentOf(id, children, item);
        if (found !== null) return found;
      }
      return null;
    }

    __removeNode(id, list = this.__novaItems ?? []) {
      const index = list.findIndex(item => String(item?.id) === String(id));
      if (index !== -1) return list.splice(index, 1)[0];
      for (const item of list) {
        if (Array.isArray(item?.children)) {
          const removed = this.__removeNode(id, item.children);
          if (removed) return removed;
        }
      }
      return null;
    }

    __isDescendant(ancestorId, maybeDescendantId) {
      const ancestor = this.__findNode(ancestorId);
      if (!ancestor || !Array.isArray(ancestor.children)) return false;
      return Boolean(this.__findNode(maybeDescendantId, ancestor.children));
    }

    __select(id, { additive = false } = {}) {
      const key = id === null || id === undefined ? null : String(id);
      const entry = this.__visible().find(candidate => String(candidate.item.id) === key);
      if (this.multiSelect) {
        const current = new Set(this.__novaSelectedIds ?? []);
        if (key === null) current.clear();
        else if (additive) current.has(key) ? current.delete(key) : current.add(key);
        else { current.clear(); current.add(key); }
        this.__novaSelectedIds = [...current];
        this.__novaSelectedId = this.__novaSelectedIds[0] ?? null;
      } else {
        this.__novaSelectedId = key;
        this.__novaSelectedIds = key === null ? [] : [key];
      }
      this.dispatchEvent(new CustomEvent('select', {
        bubbles: true,
        detail: {
          id: this.__novaSelectedId,
          ids: [...(this.__novaSelectedIds ?? [])],
          item: entry?.item ?? null,
          items: (this.__novaSelectedIds ?? []).map(selectedId => this.__findNode(selectedId)).filter(Boolean),
        },
      }));
      scheduleNovaRender(this);
    }

    __navigate(event) {
      const rows = this.__visible();
      if (rows.length === 0) return;
      const active = Math.min(Math.max(this.__active, 0), rows.length - 1);
      this.__typeAhead ??= createTypeAhead();
      const typed = this.__typeAhead.match(event, rows.map(entry => entry.item.label ?? entry.item.id), active);
      if (typed !== null) {
        event.preventDefault();
        if (typed < 0) return;
        this.__active = typed;
        scheduleNovaRender(this);
        this.__focusActive();
        return;
      }
      if (event.key === 'ArrowDown') this.__active = Math.min(active + 1, rows.length - 1);
      else if (event.key === 'ArrowUp') this.__active = Math.max(active - 1, 0);
      else if (event.key === 'Home') this.__active = 0;
      else if (event.key === 'End') this.__active = rows.length - 1;
      else if (event.key === 'ArrowRight') {
        const entry = rows[active];
        if (entry.hasChildren && !this.__isOpen(entry.item)) {
          this.expand(entry.item.id);
          this.dispatchEvent(new CustomEvent('expand', {
            bubbles: true,
            detail: { id: String(entry.item.id), expanded: true },
          }));
          this.__focusActive();
          return;
        }
        this.__active = Math.min(active + 1, rows.length - 1);
      } else if (event.key === 'ArrowLeft') {
        const entry = rows[active];
        if (entry.hasChildren && this.__isOpen(entry.item)) {
          this.collapse(entry.item.id);
          this.dispatchEvent(new CustomEvent('expand', {
            bubbles: true,
            detail: { id: String(entry.item.id), expanded: false },
          }));
          this.__focusActive();
          return;
        }
        this.__active = Math.max(entry.parentIndex, 0);
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.__active = active;
        this.__select(rows[active].item.id);
        return;
      } else return;
      event.preventDefault();
      scheduleNovaRender(this);
      this.__focusActive();
    }

    __render() {
      if (!this.__novaReady) return;
      const rows = this.__visible();
      this.__active = Math.min(Math.max(this.__active, 0), Math.max(rows.length - 1, 0));
      this.textContent = '';
      rows.forEach((entry, index) => {
        const { item, level, hasChildren } = entry;
        const selected = (this.__novaSelectedIds ?? []).includes(String(item.id))
          || (this.__novaSelectedId !== null && String(item.id) === this.__novaSelectedId);
        const row = document.createElement('div');
        row.className = 'nova-tree-row';
        row.setAttribute('role', 'treeitem');
        row.dataset.id = String(item.id ?? index);
        row.setAttribute('aria-level', String(level));
        if (hasChildren) row.setAttribute('aria-expanded', String(this.__isOpen(item)));
        if (selected) row.setAttribute('aria-selected', 'true');
        row.tabIndex = index === this.__active ? 0 : -1;
        if (this.hasAttribute('draggable-tree')) row.draggable = true;
        row.style.setProperty('padding-left', `calc(((${level} - 1) * var(--nova-space-6)) + var(--nova-space-4))`);
        const chevron = document.createElement('span');
        if (hasChildren) {
          chevron.className = 'nova-tree-chevron';
          chevron.textContent = '▾';
        } else {
          chevron.className = 'nova-tree-chevron-placeholder';
        }
        chevron.setAttribute('aria-hidden', 'true');
        row.append(chevron);
        // multi-select rows carry a checkbox before the icon; its state is
        // the row's aria-selected, kept in sync by the render.
        if (this.multiSelect) {
          const check = document.createElement('span');
          check.className = 'nova-tree-check';
          check.setAttribute('role', 'checkbox');
          check.setAttribute('aria-checked', String(selected));
          check.setAttribute('aria-label', `Select ${String(item.label ?? item.id ?? '')}`);
          check.tabIndex = -1;
          row.setAttribute('aria-selected', String(selected));
          row.append(check);
        }
        if (item.icon) {
          const icon = document.createElement('span');
          icon.className = 'nova-tree-icon';
          icon.setAttribute('aria-hidden', 'true');
          icon.textContent = String(item.icon);
          row.append(icon);
        }
        const label = document.createElement('span');
        label.className = 'nova-tree-label';
        label.textContent = String(item.label ?? item.id ?? '');
        row.append(label);
        this.append(row);
      });
    }
  }

  // ── Searchable combobox and tag input ────────────────────────────────────
  // nova-select wraps a static dropdown; apps with long lists need a
  // filterable one, and recipient pickers need multi-select pills. The
  // combobox owns the filter, the listbox popup and the keyboard contract;
  // options come as children (like nova-select) or the items property.
  let novaComboboxSerial = 0;
  class NovaCombobox extends HTMLElement {
    static get observedAttributes() { return ['value', 'placeholder', 'disabled', 'multiple', 'name']; }

    get items() { return this.__novaItems ?? null; }
    set items(value) {
      this.__novaItems = Array.isArray(value) ? value : null;
      this.__syncOptions();
    }

    get value() {
      if (this.multiple) return JSON.stringify(this.__novaSelectedValues ?? []);
      return this.__novaSelectedValues?.[0] ?? '';
    }
    set value(next) {
      if (this.multiple) {
        try {
          const parsed = JSON.parse(next ?? '[]');
          this.__novaSelectedValues = Array.isArray(parsed) ? parsed.map(String) : [];
        } catch {
          this.__novaSelectedValues = [];
        }
      } else {
        this.__novaSelectedValues = next === null || next === undefined ? [] : [String(next)];
      }
      this.__syncSelection();
    }

    get selectedValues() { return [...(this.__novaSelectedValues ?? [])]; }
    set selectedValues(values) {
      this.__novaSelectedValues = Array.isArray(values) ? values.map(v => String(v ?? '')) : [];
      this.__syncSelection();
    }

    get multiple() { return this.hasAttribute('multiple'); }
    set multiple(value) { this.toggleAttribute('multiple', Boolean(value)); }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    get open() { return this.__popup?.hasAttribute('open') === true; }

    // Form participation: a hidden text input carries the chosen value. In
    // multiple mode it holds the selected values as a comma-joined string,
    // matching what a plain text field would submit.
    get name() { return this.getAttribute('name') ?? ''; }
    set name(value) { this.setAttribute('name', value ?? ''); }

    get form() { return this.__formHidden?.form ?? null; }

    connectedCallback() {
      if (this.__novaReady) {
        // A move takes the outside-click listener away with the teardown.
        document.addEventListener('click', this.__onDocClick);
        return;
      }
      this.__novaReady = true;
      if (!this.hasAttribute('role')) this.setAttribute('role', 'combobox');
      this.setAttribute('aria-expanded', 'false');
      this.setAttribute('aria-haspopup', 'listbox');
      // Two comboboxes without an id would otherwise share one popup id.
      const popupId = this.id ? `${this.id}-listbox` : `nova-combobox-${++novaComboboxSerial}-listbox`;
      this.setAttribute('aria-controls', popupId);

      this.__novaSelectedValues ??= [];

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'nova-input nova-combobox-input';
      input.setAttribute('role', 'searchbox');
      input.setAttribute('aria-label', this.getAttribute('aria-label') || 'Search options');
      if (this.hasAttribute('placeholder')) input.placeholder = this.getAttribute('placeholder');
      if (this.hasAttribute('disabled')) input.disabled = true;
      this.__input = input;

      const pills = document.createElement('div');
      pills.className = 'nova-combobox-pills';
      pills.setAttribute('role', 'list');
      pills.setAttribute('aria-label', 'Selected options');
      this.__pills = pills;

      const popup = document.createElement('div');
      popup.className = 'nova-combobox-popup';
      popup.setAttribute('role', 'listbox');
      popup.id = popupId;
      popup.setAttribute('aria-label', this.getAttribute('aria-label') || 'Options');
      this.__popup = popup;

      const chevron = document.createElement('span');
      chevron.className = 'nova-combobox-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      chevron.textContent = '▾';
      this.__chevron = chevron;

      this.append(input, pills, chevron, popup);

      const formHidden = document.createElement('input');
      formHidden.type = 'text';
      formHidden.className = 'nova-form-participant';
      formHidden.setAttribute('aria-hidden', 'true');
      formHidden.tabIndex = -1;
      formHidden.readOnly = true;
      this.__formHidden = formHidden;
      this.append(formHidden);

      this.__syncOptions();
      this.__syncSelection();

      input.addEventListener('input', () => {
        // An input event from the element, with the typed text in detail:
        // the hook remote option lists use to fetch matches as the user
        // types. Replace this.items in the handler; the list stays open.
        // The native event's journey past the host is swallowed so apps
        // hear exactly one event, with the element as target.
        const custom = new CustomEvent('input', {
          bubbles: true,
          detail: { query: input.value },
        });
        this.dispatchEvent(custom);
        this.__filter(input.value);
      });
      input.addEventListener('focus', () => this.__showPopup());
      input.addEventListener('keydown', event => this.__onKeydown(event));
      chevron.addEventListener('click', event => {
        event.stopPropagation();
        if (this.open) this.__hidePopup();
        else {
          input.focus();
          this.__showPopup();
        }
      });
      // Keys from the inner field were handled above; the host listener is
      // for focus elsewhere in the control, such as a pill's remove button.
      this.addEventListener('keydown', event => { if (event.target !== input) this.__onKeydown(event); });
      // One input event per keystroke: the element's own (with detail.query)
      // replaces the native one from the inner field, as on nova-text-field.
      this.addEventListener('input', event => { if (event.target === input) event.stopImmediatePropagation(); });
      popup.addEventListener('mousedown', event => event.preventDefault());
      popup.addEventListener('click', event => {
        const option = event.target.closest('[role="option"]');
        if (!option || !popup.contains(option)) return;
        this.__choose(option.dataset.value);
      });
      this.__onDocClick = event => {
        if (this.isConnected && !this.contains(event.target)) this.__hidePopup();
      };
      document.addEventListener('click', this.__onDocClick);
      this.__positionPopup = () => this.__placePopup();
      this.__onPopupScroll = event => {
        if (event.target?.nodeType && this.__popup.contains(event.target)) return;
        this.__hidePopup();
      };
      this.__hidePopup();
    }

    // Options from children <option> or the items property ({ value, label }).
    __options() {
      if (Array.isArray(this.__novaItems)) {
        return this.__novaItems.map((item, index) => ({
          value: String(item?.value ?? item ?? index),
          label: String(item?.label ?? item?.value ?? item ?? ''),
        }));
      }
      return [...this.querySelectorAll('option')].map(option => ({
        value: option.getAttribute('value') ?? option.textContent,
        label: option.textContent,
      }));
    }

    __syncOptions() {
      if (!this.__popup) return;
      const query = (this.__input?.value ?? '').trim().toLowerCase();
      this.__popup.textContent = '';
      for (const option of this.__options()) {
        if (query && !option.label.toLowerCase().includes(query)
          && !option.value.toLowerCase().includes(query)) continue;
        const row = document.createElement('div');
        row.className = 'nova-combobox-option';
        row.setAttribute('role', 'option');
        row.dataset.value = option.value;
        row.textContent = option.label;
        if (this.__novaSelectedValues?.includes(option.value)) {
          row.setAttribute('aria-selected', 'true');
          row.setAttribute('selected', '');
        }
        this.__popup.append(row);
      }
      this.__activeOption = null;
      this.__markActive();
      if (this.__popup.hasAttribute('open')) {
        this.__popup.setAttribute('aria-expanded', String(this.__popup.childElementCount > 0));
      }
    }

    __filter() { this.__syncOptions(); this.__showPopup(); }

    __markActive() {
      for (const option of this.__popup?.querySelectorAll('[role="option"]') ?? []) {
        option.toggleAttribute('active', option === this.__activeOption);
        if (option === this.__activeOption) {
          this.setAttribute('aria-activedescendant', option.id
            || (option.id = `nova-combobox-option-${Math.random().toString(36).slice(2, 8)}`));
        }
      }
      if (!this.__activeOption) this.removeAttribute('aria-activedescendant');
    }

    __showPopup() {
      if (this.disabled) return;
      this.__popup.setAttribute('open', '');
      this.setAttribute('aria-expanded', 'true');
      this.__placePopup();
      if (!this.__novaPopupPositioned) {
        this.__novaPopupPositioned = true;
        window.addEventListener('resize', this.__positionPopup);
        document.addEventListener('scroll', this.__onPopupScroll, true);
      }
    }

    __hidePopup() {
      this.__popup?.removeAttribute('open');
      this.setAttribute('aria-expanded', 'false');
      if (this.__novaPopupPositioned) {
        this.__novaPopupPositioned = false;
        window.removeEventListener('resize', this.__positionPopup);
        document.removeEventListener('scroll', this.__onPopupScroll, true);
      }
      if (this.__input && !this.multiple) {
        this.__input.value = '';
        this.__syncOptions();
        const current = this.__options().find(option => option.value === this.__novaSelectedValues?.[0]);
        this.__input.value = current?.label ?? '';
      } else if (this.__input) {
        this.__input.value = '';
        this.__syncOptions();
      }
    }

    __placePopup() {
      if (!this.__popup?.hasAttribute('open')) return;
      const rect = this.getBoundingClientRect();
      const style = getComputedStyle(this);
      const gap = parseFloat(style.getPropertyValue('--nova-space-2')) || 4;
      const margin = 4;
      const width = Math.max(rect.width, 0);
      const left = Math.min(
        Math.max(rect.left, margin),
        Math.max(window.innerWidth - width - margin, margin),
      );
      const desiredTop = rect.bottom + gap;
      const popupHeight = this.__popup.offsetHeight;
      const top = desiredTop + popupHeight <= window.innerHeight - margin
        ? desiredTop
        : Math.max(rect.top - popupHeight - gap, margin);
      // A transformed ancestor (every app window) makes `fixed` relative to
      // itself, so measure where the popup's 0,0 lands and subtract it.
      this.__popup.style.setProperty('left', '0px');
      this.__popup.style.setProperty('top', '0px');
      const origin = this.__popup.getBoundingClientRect();
      this.__popup.style.setProperty('left', `${left - origin.left}px`);
      this.__popup.style.setProperty('top', `${top - origin.top}px`);
      this.__popup.style.setProperty('width', `${width}px`);
    }

    __onKeydown(event) {
      if (this.disabled) return;
      const options = [...this.__popup.querySelectorAll('[role="option"]')];
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        this.__showPopup();
        if (!options.length) return;
        const index = options.indexOf(this.__activeOption);
        const next = this.__activeOption
          ? (event.key === 'ArrowDown'
            ? options[(index + 1) % options.length]
            : options[(index - 1 + options.length) % options.length])
          : (event.key === 'ArrowDown' ? options[0] : options[options.length - 1]);
        this.__activeOption = next;
        this.__markActive();
      } else if (event.key === 'Enter') {
        if (this.open && this.__activeOption) {
          event.preventDefault();
          this.__choose(this.__activeOption.dataset.value);
        }
      } else if (event.key === 'Escape') {
        if (this.open) {
          event.preventDefault();
          this.__hidePopup();
        }
      } else if (event.key === 'Backspace' && this.multiple
        && !this.__input.value && this.__novaSelectedValues.length) {
        this.__unselect(this.__novaSelectedValues[this.__novaSelectedValues.length - 1]);
      }
    }

    __choose(value) {
      if (this.multiple) {
        if (this.__novaSelectedValues.includes(value)) this.__unselect(value);
        else {
          this.__novaSelectedValues.push(value);
          this.__syncSelection();
          this.dispatchEvent(new Event('change', { bubbles: true }));
        }
        this.__input.value = '';
        this.__syncOptions();
        this.__showPopup();
        this.__input.focus();
      } else {
        this.__novaSelectedValues = [String(value)];
        this.__syncSelection();
        this.__hidePopup();
        this.__input.focus();
        this.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    __unselect(value) {
      this.__novaSelectedValues = this.__novaSelectedValues.filter(entry => entry !== value);
      this.__syncSelection();
      this.dispatchEvent(new Event('change', { bubbles: true }));
    }

    __syncSelection() {
      if (!this.__pills) return;
      if (this.__formHidden) {
        this.__formHidden.name = this.getAttribute('name') || '';
        this.__formHidden.value = this.multiple
          ? (this.__novaSelectedValues ?? []).join(',')
          : (this.__novaSelectedValues?.[0] ?? '');
        this.__formHidden.disabled = this.disabled;
      }
      this.__pills.textContent = '';
      if (this.multiple) {
        for (const value of this.__novaSelectedValues ?? []) {
          const option = this.__options().find(entry => entry.value === value);
          const pill = document.createElement('span');
          pill.className = 'nova-combobox-pill';
          pill.setAttribute('role', 'listitem');
          const text = document.createElement('span');
          text.textContent = option?.label ?? value;
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'nova-combobox-pill-remove';
          remove.setAttribute('aria-label', `Remove ${option?.label ?? value}`);
          remove.append(createNovaCloseIcon());
          remove.addEventListener('click', () => this.__unselect(value));
          pill.append(text, remove);
          this.__pills.append(pill);
        }
      }
      this.__syncOptions();
    }

    disconnectedCallback() {
      this.__hidePopup();
      document.removeEventListener('click', this.__onDocClick);
    }
  }

  // ── Floating feedback ────────────────────────────────────────────────────
  // nova-banner is inline by design; transient confirmations ("Copied",
  // "Archived") need a floating stack that times itself out and never
  // steals focus. One element per message, stacked in a fixed container,
  // Escape dismisses. The queue lives in the DOM, not in JS state, so two
  // windows never share a stack.
  class NovaToast extends HTMLElement {
    static get observedAttributes() { return ['variant', 'duration', 'dismiss-label', 'action-label']; }

    static region() {
      if (typeof document === 'undefined') return null;
      let region = document.querySelector('.nova-toast-region');
      if (!region) {
        region = document.createElement('div');
        region.className = 'nova-toast-region';
        region.setAttribute('role', 'region');
        region.setAttribute('aria-label', 'Notifications');
        document.body.append(region);
      }
      return region;
    }

    // Creates, shows and returns a toast. The default duration of 5000ms
    // auto-dismisses; duration="0" keeps it until dismissed.
    static show({ message, variant = 'info', duration = 5000, dismissLabel = 'Dismiss', actionLabel } = {}) {
      const toast = document.createElement('nova-toast');
      toast.setAttribute('variant', variant);
      toast.setAttribute('duration', String(duration));
      toast.setAttribute('dismiss-label', dismissLabel);
      if (actionLabel) toast.setAttribute('action-label', actionLabel);
      toast.textContent = message ?? '';
      NovaToast.region()?.append(toast);
      toast.show();
      return toast;
    }

    show() {
      if (!this.isConnected) NovaToast.region()?.append(this);
      this.setAttribute('open', '');
      // Five seconds is the documented default. A missing attribute must not
      // read as 0, which pins the toast: only an explicit 0 (or a value that
      // is not a positive number) keeps it.
      const raw = this.getAttribute('duration');
      const duration = raw === null ? 5000 : Number(raw);
      clearTimeout(this.__novaToastTimer);
      // An actionable toast must not vanish while the user is reaching for it.
      const held = this.__novaHovered || this.__novaFocused;
      if (!held && Number.isFinite(duration) && duration > 0) {
        this.__novaToastTimer = setTimeout(() => this.dismiss(), duration);
      }
    }

    dismiss() {
      clearTimeout(this.__novaToastTimer);
      this.removeAttribute('open');
      this.dispatchEvent(new CustomEvent('dismiss', { bubbles: true }));
      this.remove();
    }

    __syncAction() {
      const label = this.getAttribute('action-label');
      if (!label) {
        this.__action?.remove();
        this.__action = null;
        return;
      }
      if (!this.__action) {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'nova-toast-action';
        action.addEventListener('click', () => {
          if (!this.hasAttribute('open')) return;
          this.dispatchEvent(new CustomEvent('action', { bubbles: true }));
          this.dismiss();
        });
        this.__action = action;
        this.insertBefore(action, this.querySelector(':scope > .nova-toast-close'));
      }
      this.__action.textContent = label;
    }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('role', 'status');
      this.__syncAction();
      const hold = (flag, value) => {
        if (!this.__action) return;
        this[flag] = value;
        // Removing a focused toast fires focusout; restarting the timer then
        // would dismiss it a second time.
        if (this.isConnected && this.hasAttribute('open')) this.show();
      };
      this.addEventListener('pointerenter', () => hold('__novaHovered', true));
      this.addEventListener('pointerleave', () => hold('__novaHovered', false));
      this.addEventListener('focusin', () => hold('__novaFocused', true));
      this.addEventListener('focusout', () => hold('__novaFocused', false));
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'nova-toast-close';
      close.dataset.novaDismiss = '';
      close.setAttribute('aria-label', this.getAttribute('dismiss-label') || 'Dismiss');
      close.append(createNovaCloseIcon());
      close.addEventListener('click', () => this.dismiss());
      this.__close = close;
      this.append(close);
      this.addEventListener('keydown', event => {
        if (event.key === 'Escape') this.dismiss();
      });
    }

    attributeChangedCallback(name) {
      if (name === 'action-label' && this.__novaReady) this.__syncAction();
      if (name === 'dismiss-label' && this.__close) {
        this.__close.setAttribute('aria-label', this.getAttribute('dismiss-label') || 'Dismiss');
      }
    }
  }

  // Hover/focus tooltips: `for` names the anchor element (the popover
  // element's anchor pattern), `delay` delays the show in milliseconds
  // (default 0), `placement` picks the side. Focus-visible and hover both
  // open it; Escape and leaving the anchor close it. The text is the
  // element's own content.
  class NovaTooltip extends HTMLElement {
    static get observedAttributes() { return ['for', 'placement', 'delay']; }

    connectedCallback() {
      if (!this.__novaReady) {
        this.__novaReady = true;
        this.setAttribute('role', 'tooltip');
        this.__positionTooltip = () => this.__placeTooltip();
        this.__onEscapeKey = event => {
          if (event.key === 'Escape') this.hide();
        };
      }
      // Wired and listened on every connection: a move takes the anchor
      // listeners and the document ones away with its teardown.
      this.__wire();
      window.addEventListener('resize', this.__positionTooltip);
      document.addEventListener('scroll', this.__positionTooltip, true);
      document.addEventListener('keydown', this.__onEscapeKey);
    }

    disconnectedCallback() {
      clearTimeout(this.__novaTooltipTimer);
      this.hide();
      this.__teardown();
      window.removeEventListener('resize', this.__positionTooltip);
      document.removeEventListener('scroll', this.__positionTooltip, true);
      document.removeEventListener('keydown', this.__onEscapeKey);
    }

    attributeChangedCallback() {
      if (this.__novaReady) this.__wire();
    }

    __wire() {
      this.__teardown();
      const forId = this.getAttribute('for');
      const scope = this.getRootNode() ?? document;
      const anchor = forId ? scope.getElementById?.(forId) : this.previousElementSibling;
      if (!anchor) return;
      this.__anchor = anchor;
      if (!anchor.id) anchor.id = `nova-tooltip-anchor-${++popoverSequence}`;
      this.setAttribute('data-nova-tooltip-for', anchor.id);

      const delay = Math.max(Number(this.getAttribute('delay')) || 0, 0);
      const show = () => {
        clearTimeout(this.__novaTooltipTimer);
        this.__novaTooltipTimer = setTimeout(() => this.show(), delay);
      };
      const hide = () => {
        clearTimeout(this.__novaTooltipTimer);
        this.removeAttribute('open');
      };
      // A pointer click focuses the anchor too: only the keyboard shows
      // the tip, which the kit's input modality tells apart.
      const showOnFocus = () => {
        if (document.documentElement.dataset.novaInputModality !== 'pointer') show();
      };
      anchor.addEventListener('mouseenter', show);
      anchor.addEventListener('mouseleave', hide);
      anchor.addEventListener('focus', showOnFocus);
      anchor.addEventListener('blur', hide);
      this.__tooltipTeardown = () => {
        anchor.removeEventListener('mouseenter', show);
        anchor.removeEventListener('mouseleave', hide);
        anchor.removeEventListener('focus', showOnFocus);
        anchor.removeEventListener('blur', hide);
      };
    }

    __teardown() {
      this.__tooltipTeardown?.();
      this.__tooltipTeardown = null;
    }

    show() {
      this.setAttribute('open', '');
      this.__placeTooltip();
    }

    __placeTooltip() {
      if (!this.hasAttribute('open') || !this.__anchor) return;
      const anchor = this.__anchor.getBoundingClientRect();
      const tooltip = this.getBoundingClientRect();
      const width = tooltip.width || this.offsetWidth;
      const height = tooltip.height || this.offsetHeight;
      const gap = 6;
      const margin = 4;
      let placement = this.getAttribute('placement') || 'top';
      let left;
      let top;

      const fitsTop = anchor.top - gap - height >= margin;
      const fitsBottom = anchor.bottom + gap + height <= window.innerHeight - margin;
      if (placement === 'top' && !fitsTop && fitsBottom) placement = 'bottom';
      if (placement === 'bottom' && !fitsBottom && fitsTop) placement = 'top';

      if (placement === 'bottom') {
        left = anchor.left + (anchor.width - width) / 2;
        top = anchor.bottom + gap;
      } else if (placement === 'left') {
        left = anchor.left - width - gap;
        top = anchor.top + (anchor.height - height) / 2;
      } else if (placement === 'right') {
        left = anchor.right + gap;
        top = anchor.top + (anchor.height - height) / 2;
      } else {
        left = anchor.left + (anchor.width - width) / 2;
        top = anchor.top - height - gap;
      }

      left = Math.min(Math.max(left, margin), Math.max(window.innerWidth - width - margin, margin));
      top = Math.min(Math.max(top, margin), Math.max(window.innerHeight - height - margin, margin));
      // A transformed ancestor (every app window) makes `fixed` relative to
      // itself, so measure where the tooltip's 0,0 lands and subtract it.
      this.style.setProperty('left', '0px');
      this.style.setProperty('top', '0px');
      const origin = this.getBoundingClientRect();
      this.style.setProperty('left', `${left - origin.left}px`);
      this.style.setProperty('top', `${top - origin.top}px`);
    }

    hide() { this.removeAttribute('open'); }
    toggle() { this.hasAttribute('open') ? this.hide() : this.show(); }
  }

  // ── Resizable split panes ────────────────────────────────────────────────
  // nova-split is a CSS flex row by default; the `resizable` attribute adds
  // a draggable handle between the panes. Dragging sets flex-basis on the
  // first pane (the CSS keeps pane min-width honest); the keyboard contract
  // mirrors a native separator: ArrowLeft/Right (or Up/Down when vertical)
  // step by `step` pixels, Home/End snap to the minimum/maximum, and every
  // change dispatches `resize` with detail.pixels.
  class NovaSplit extends HTMLElement {
    static get observedAttributes() { return ['resizable', 'vertical', 'step', 'min', 'max']; }

    get resizable() { return this.hasAttribute('resizable'); }
    set resizable(value) { this.toggleAttribute('resizable', Boolean(value)); }

    connectedCallback() {
      if (!this.__novaReady) {
        this.__novaReady = true;
        this.__syncHandle();
      }
      this.__observeSize();
    }

    disconnectedCallback() {
      this.__novaSizeObserver?.disconnect();
      this.__novaSizeObserver = null;
    }

    __observeSize() {
      if (typeof ResizeObserver !== 'function') return;
      this.__novaSizeObserver ??= new ResizeObserver(() => this.__fit());
      this.__novaSizeObserver.observe(this);
      const first = this.querySelector(':scope > :not(.nova-split-handle)');
      if (first) this.__novaSizeObserver.observe(first);
    }

    // A dragged pane keeps a fixed basis, which a smaller split can no longer
    // hold. Shrink it, then report the new range and size.
    __fit() {
      const handle = this.querySelector(':scope > .nova-split-handle');
      if (!handle) return;
      const first = this.querySelector(':scope > :not(.nova-split-handle)');
      const basis = parseFloat(first?.style.getPropertyValue('flex').split(' ').pop());
      const maximum = this.__maximum(handle);
      if (maximum > 0 && basis > maximum) {
        first.style.setProperty('flex', `0 0 ${maximum}px`);
        this.__announce(handle, maximum);
      }
      this.__syncHandleAria(handle);
    }

    attributeChangedCallback(name) {
      if (!this.isConnected) return;
      if (name === 'resizable') this.__syncHandle();
      else this.__syncHandleAria(this.querySelector(':scope > .nova-split-handle'));
    }

    __syncHandle() {
      const existing = this.querySelector(':scope > .nova-split-handle');
      if (!this.resizable) {
        existing?.remove();
        return;
      }
      if (existing) return;
      const handle = document.createElement('div');
      handle.className = 'nova-split-handle';
      handle.setAttribute('role', 'separator');
      handle.tabIndex = 0;
      handle.setAttribute('aria-label', 'Resize panes');
      handle.addEventListener('pointerdown', event => this.__onPointerDown(event, handle));
      handle.addEventListener('keydown', event => this.__onKeyDown(event, handle));
      // Sizes may be unknown or stale until someone reaches the handle.
      handle.addEventListener('focus', () => this.__syncHandleAria(handle));
      // The handle sits between the panes in DOM order.
      const panes = [...this.children].filter(child => child !== handle);
      if (panes.length >= 2) panes[0].after(handle);
      else this.append(handle);
      this.__syncHandleAria(handle);
    }

    // A focusable separator is a widget, so assistive technology needs its
    // orientation, the keys that move it and its range. All three follow the
    // attributes, which may change after the handle was built.
    __syncHandleAria(handle) {
      if (!handle) return;
      const vertical = this.hasAttribute('vertical');
      // ARIA orients the bar itself: stacked panes have a horizontal one.
      handle.setAttribute('aria-orientation', vertical ? 'horizontal' : 'vertical');
      handle.setAttribute('aria-keyshortcuts', vertical ? 'ArrowUp ArrowDown Home End' : 'ArrowLeft ArrowRight Home End');
      const minimum = Math.max(Number(this.getAttribute('min')) || 80, 0);
      const maximum = this.__maximum(handle);
      handle.setAttribute('aria-valuemin', String(minimum));
      if (maximum > 0) handle.setAttribute('aria-valuemax', String(maximum));
      else handle.removeAttribute('aria-valuemax');
      const first = [...this.children].find(child => child !== handle);
      const size = first ? (vertical ? first.offsetHeight : first.offsetWidth) : 0;
      if (size > 0) handle.setAttribute('aria-valuenow', String(Math.round(size)));
    }

    // Without `max` the first pane may fill the split, and no further. Zero
    // means no limit is known: nothing has been laid out yet.
    __maximum(handle) {
      const explicit = Math.max(Number(this.getAttribute('max')) || 0, 0);
      if (explicit > 0) return explicit;
      const vertical = this.hasAttribute('vertical');
      const room = vertical ? this.clientHeight - handle.offsetHeight : this.clientWidth - handle.offsetWidth;
      return Math.max(room, 0);
    }

    __step() { return Math.max(Number(this.getAttribute('step')) || 10, 1); }

    __onPointerDown(event, handle) {
      if (event.button !== 0) return;
      event.preventDefault();
      const first = [...this.children].find(child => child.classList?.contains('nova-split-handle') === false
        && child !== handle);
      if (!first) return;
      const vertical = this.hasAttribute('vertical');
      const start = vertical ? event.clientY : event.clientX;
      const startSize = vertical ? first.offsetHeight : first.offsetWidth;
      const minimum = Math.max(Number(this.getAttribute('min')) || 80, 0);
      const maximum = this.__maximum(handle);
      const move = moveEvent => {
        const delta = (vertical ? moveEvent.clientY : moveEvent.clientX) - start;
        let next = Math.max(startSize + delta, minimum);
        if (maximum > 0) next = Math.min(next, maximum);
        first.style.setProperty('flex', `0 0 ${next}px`);
        this.__announce(handle, next);
      };
      const up = () => {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
    }

    __onKeyDown(event, handle) {
      const vertical = this.hasAttribute('vertical');
      const decrease = vertical ? 'ArrowUp' : 'ArrowLeft';
      const increase = vertical ? 'ArrowDown' : 'ArrowRight';
      if (![decrease, increase, 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const first = [...this.children].find(child => child !== handle && child.classList?.contains('nova-split-handle') === false);
      if (!first) return;
      const minimum = Math.max(Number(this.getAttribute('min')) || 80, 0);
      const maximum = this.__maximum(handle);
      const current = parseFloat(first.style.getPropertyValue('flex').split(' ').pop())
        || (vertical ? first.offsetHeight : first.offsetWidth);
      let next = current;
      const step = this.__step();
      if (event.key === decrease) next = Math.max(current - step, minimum);
      else if (event.key === increase) next = current + step;
      else if (event.key === 'Home') next = minimum;
      else next = maximum > 0 ? maximum : current;
      if (maximum > 0) next = Math.min(next, maximum);
      first.style.setProperty('flex', `0 0 ${next}px`);
      this.__announce(handle, next);
    }

    __announce(handle, pixels) {
      handle.setAttribute('aria-valuenow', String(Math.round(pixels)));
      this.dispatchEvent(new CustomEvent('resize', { bubbles: true, detail: { pixels } }));
    }
  }

  // ── Layout elements ─────────────────────────────────────────────────────
  // App developers write no layout CSS: these elements map a few attributes
  // onto inline custom properties that nova-ui.css consumes. A value may be
  // a preset name (tight, normal, loose), a bare number (px) or any CSS
  // length. The SwiftUI negotiation knobs are attributes too: expand is
  // frame(maxWidth: .infinity) -> grow to fill, fixed is fixedSize() ->
  // ideal size that never shrinks, layout-priority lowers the flex shrink
  // ratio (priority 2 shrinks half as fast as its siblings).
  const LAYOUT_SPACE_PRESETS = Object.freeze({
    tight: 'var(--nova-space-2)',
    normal: 'var(--nova-space-6)',
    loose: 'var(--nova-space-8)',
  });
  const LAYOUT_BASE_ATTRIBUTES = Object.freeze([
    'padding', 'padding-inline', 'padding-block',
    'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height',
  ]);
  const LAYOUT_BASE_PROPERTY_MAP = Object.freeze({
    padding: '--nova-layout-padding',
    'padding-inline': '--nova-layout-padding-inline',
    'padding-block': '--nova-layout-padding-block',
    width: '--nova-layout-width',
    height: '--nova-layout-height',
    'min-width': '--nova-layout-min-width',
    'max-width': '--nova-layout-max-width',
    'min-height': '--nova-layout-min-height',
    'max-height': '--nova-layout-max-height',
  });
  const LAYOUT_SPACE_ATTRIBUTES = new Set(['gap', 'padding', 'padding-inline', 'padding-block']);

  function layoutLength(value) {
    if (value === null || value === undefined || value === '') return null;
    if (Object.hasOwn(LAYOUT_SPACE_PRESETS, value)) return LAYOUT_SPACE_PRESETS[value];
    if (/^\d+(\.\d+)?$/.test(String(value))) return `${value}px`;
    return String(value);
  }

  function layoutSpacing(value) {
    if (value === null || value === undefined || value.trim() === '') return null;
    return value.replace(/(^|[\t\n\r ]+)(tight|normal|loose|\d+(?:\.\d+)?)(?=$|[\t\n\r ])/g,
      (match, prefix, token) => `${prefix}${layoutLength(token)}`);
  }

  function layoutDimension(value) {
    if (value === null || value === undefined || value === '') return null;
    return /^\d+(\.\d+)?$/.test(String(value)) ? `${value}px` : String(value);
  }

  function layoutWrap(value) {
    if (value === null) return null;
    if (value === 'nowrap' || value === 'reverse') return value === 'reverse' ? 'wrap-reverse' : 'nowrap';
    return 'wrap';
  }

  // The real path of this library's entry while it is being imported, as the
  // host loader records it. Pages outside the loader resolve from the OS root,
  // including tools served from nested paths.
  const NOVA_LIBRARY_ENTRY_URL = typeof globalThis.__NOVALIB_ACTIVE_ENTRY_URL === 'string'
    && globalThis.__NOVALIB_ACTIVE_ENTRY_URL
    ? globalThis.__NOVALIB_ACTIVE_ENTRY_URL
    : null;

  function novaLayoutWorkletUrl() {
    // The worklet ships outside the library package: .novalib packages carry
    // exactly one JS file (the entry), so js/nova-layout-worklet.js is
    // served beside novalib-loader.js instead.
    if (NOVA_LIBRARY_ENTRY_URL) {
      try {
        return new URL('../../nova-layout-worklet.js', NOVA_LIBRARY_ENTRY_URL).href;
      } catch {
        // Fall through to the packaged path.
      }
    }
    return new URL('../../js/nova-layout-worklet.js', document.baseURI).href;
  }

  class NovaLayoutBase extends HTMLElement {
    // layout-priority is observed by every layout element: it lowers the
    // flex shrink ratio of the element inside its own parent.
    static get observedAttributes() {
      return [...new Set([...LAYOUT_BASE_ATTRIBUTES, ...(this.ATTRIBUTES ?? []), 'layout-priority'])];
    }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      for (const name of this.constructor.observedAttributes) this.__applyAttribute(name);
    }

    attributeChangedCallback(name) {
      if (this.__novaReady) this.__applyAttribute(name);
    }

    __applyAttribute(name) {
      if (name === 'layout-priority') {
        const priority = Number(this.getAttribute('layout-priority'));
        if (Number.isFinite(priority) && priority > 0) this.style.setProperty('--nova-layout-priority', String(priority));
        else this.style.removeProperty('--nova-layout-priority');
        return;
      }
      const property = this.constructor.PROPERTY_MAP?.[name] ?? LAYOUT_BASE_PROPERTY_MAP[name];
      if (!property) return;
      const raw = this.getAttribute(name);
      const value = name === 'wrap'
        ? layoutWrap(raw)
        : LAYOUT_SPACE_ATTRIBUTES.has(name)
          ? layoutSpacing(raw)
          : LAYOUT_BASE_ATTRIBUTES.includes(name) || name === 'min-item-size'
            // A bare number is pixels here too: passed through as "120" it
            // made the flex declaration invalid and the attribute inert.
            ? layoutDimension(raw)
            : raw;
      if (value === null) this.style.removeProperty(property);
      else this.style.setProperty(property, value);
    }
  }

  // Property mirrors for every configured attribute, so apps can set
  // properties or attributes interchangeably.
  function defineLayoutProperties(klass, names) {
    for (const name of names) {
      const attribute = name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
      Object.defineProperty(klass.prototype, name, {
        get() {
          if (klass.BOOLEAN_ATTRIBUTES?.includes(attribute)) return this.hasAttribute(attribute);
          return this.getAttribute(attribute);
        },
        set(value) {
          if (value === null || value === undefined || value === false) this.removeAttribute(attribute);
          else this.setAttribute(attribute, value === true ? '' : String(value));
        },
        configurable: true,
        enumerable: true,
      });
    }
  }

  defineLayoutProperties(NovaLayoutBase, [
    'padding', 'paddingInline', 'paddingBlock',
    'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight',
    'expand', 'fixed', 'container', 'layoutPriority',
  ]);
  NovaLayoutBase.BOOLEAN_ATTRIBUTES = ['expand', 'fixed', 'container'];

  class NovaVStack extends NovaLayoutBase {}
  NovaVStack.ATTRIBUTES = ['gap', 'align', 'justify', 'min-item-size'];
  NovaVStack.PROPERTY_MAP = {
    gap: '--nova-stack-gap',
    align: '--nova-stack-align',
    justify: '--nova-stack-justify',
    'min-item-size': '--nova-vstack-min-item',
  };
  defineLayoutProperties(NovaVStack, ['gap', 'align', 'justify', 'minItemSize']);

  // The width from which a collapsing row stacks its children. The stylesheet
  // has the same number in its container query.
  const NOVA_COLLAPSE_WIDTH = 480;

  class NovaHStack extends NovaLayoutBase {
    connectedCallback() {
      super.connectedCallback();
      this.__observeCollapse();
    }

    disconnectedCallback() {
      this.__novaCollapseObserver?.disconnect();
      this.__novaCollapseObserver = null;
    }

    attributeChangedCallback(name) {
      super.attributeChangedCallback(name);
      if ((name === 'collapse' || name === 'container') && this.isConnected) this.__observeCollapse();
    }

    // `collapse` stacks a narrow row. The stylesheet reacts to the width of
    // the nearest ancestor with `container`. A row that carries `container`
    // itself is that container for its own children, but it cannot query its
    // own width, so the element watches the row and marks it when it is
    // narrow; the stylesheet stacks a marked row in the same way.
    __observeCollapse() {
      this.__novaCollapseObserver?.disconnect();
      this.__novaCollapseObserver = null;
      if (!this.hasAttribute('collapse') || !this.hasAttribute('container')) {
        this.classList.remove('nova-collapsed');
        return;
      }
      const sync = () => this.classList.toggle('nova-collapsed', this.getBoundingClientRect().width <= NOVA_COLLAPSE_WIDTH);
      if (typeof ResizeObserver === 'function') {
        this.__novaCollapseObserver = new ResizeObserver(sync);
        this.__novaCollapseObserver.observe(this);
      }
      sync();
    }
  }
  NovaHStack.ATTRIBUTES = ['gap', 'align', 'justify', 'wrap', 'collapse', 'container', 'min-item-size'];
  NovaHStack.PROPERTY_MAP = {
    gap: '--nova-stack-gap',
    align: '--nova-stack-align',
    justify: '--nova-stack-justify',
    wrap: '--nova-stack-wrap',
    'min-item-size': '--nova-hstack-min-item',
  };
  defineLayoutProperties(NovaHStack, ['gap', 'align', 'justify', 'wrap', 'collapse', 'minItemSize']);
  NovaHStack.BOOLEAN_ATTRIBUTES = ['collapse'];

  class NovaZStack extends NovaLayoutBase {}
  NovaZStack.ATTRIBUTES = ['align', 'justify'];
  NovaZStack.PROPERTY_MAP = {
    align: '--nova-zstack-align',
    justify: '--nova-zstack-justify',
  };
  defineLayoutProperties(NovaZStack, ['align', 'justify']);

  class NovaSpacer extends NovaLayoutBase {}
  NovaSpacer.ATTRIBUTES = [];

  class NovaGrid extends NovaLayoutBase {}
  NovaGrid.ATTRIBUTES = ['gap', 'align', 'justify', 'min-item-size'];
  NovaGrid.PROPERTY_MAP = {
    gap: '--nova-grid-gap',
    align: '--nova-grid-align',
    justify: '--nova-grid-justify',
    'min-item-size': '--nova-grid-min-item',
  };
  defineLayoutProperties(NovaGrid, ['gap', 'align', 'justify', 'columns', 'minItemSize']);

  class NovaCenter extends NovaLayoutBase {}
  NovaCenter.ATTRIBUTES = ['align', 'justify'];
  NovaCenter.PROPERTY_MAP = {
    align: '--nova-center-align',
    justify: '--nova-center-justify',
  };
  defineLayoutProperties(NovaCenter, ['align', 'justify', 'fill']);
  NovaCenter.BOOLEAN_ATTRIBUTES = ['fill'];

  class NovaPage extends NovaLayoutBase {}
  NovaPage.ATTRIBUTES = ['centered'];
  NovaPage.BOOLEAN_ATTRIBUTES = ['centered'];
  defineLayoutProperties(NovaPage, ['centered']);

  class NovaScroll extends NovaLayoutBase {}
  NovaScroll.ATTRIBUTES = ['axis'];
  defineLayoutProperties(NovaScroll, ['axis']);

  // Optional upgrade: a CSS Layout API worklet for container shapes plain
  // CSS cannot express (flow with measuring, circular, equal-width). Every
  // step is guarded: without CSS.layoutWorklet, without @supports accepting
  // the display value, or when the packaged worklet file is not reachable
  // from the page, the element keeps its plain-CSS fallback.
  let novaLayoutModuleTask = null;

  class NovaLayout extends NovaLayoutBase {
    static ATTRIBUTES = ['type', 'gap'];
    static PROPERTY_MAP = {
      type: '--nova-layout-type',
      gap: '--nova-layout-gap',
    };

    connectedCallback() {
      super.connectedCallback();
      if (this.__novaLayoutUpgrading) return;
      this.__novaLayoutUpgrading = true;
      Promise.resolve().then(async () => {
        if (!('layoutWorklet' in CSS)) return;
        novaLayoutModuleTask ??= (async () => {
          try {
            await CSS.layoutWorklet.addModule(novaLayoutWorkletUrl());
          } catch (error) {
            console.warn('NovaUI: failed to load the CSS layout worklet.', error);
            return false;
          }
          if (!CSS.supports('display', 'layout(nova-layout)')) {
            console.warn('NovaUI: the CSS layout worklet loaded, but this browser does not support display: layout(nova-layout).');
            return false;
          }
          return true;
        })();
        if (!await novaLayoutModuleTask) return;
        this.classList.add('nova-layout-upgraded');
      });
    }
  }

  // ── Button-triggered action menu ────────────────────────────────────────
  // A button that opens a list of actions: the missing piece next to the
  // right-click context menu. Markup stays with the app (nova-menu-item
  // children), the element owns the popup, the arrow-key order, focus return
  // to the trigger and auto-close on selection, outside click or scroll.
  // Popup ids must be unique for a trigger to point at its own popup with
  // aria-controls; menus written without an id take a serial instead.
  let novaMenuSerial = 0;

  class NovaMenu extends HTMLElement {
    static get observedAttributes() { return ['label', 'placement', 'disabled', 'open']; }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    get open() { return this.__popup?.hasAttribute('open') === true; }

    connectedCallback() {
      if (this.__novaReady) {
        this.__attachDocumentListeners();
        this.__observeItems();
        return;
      }
      this.__novaReady = true;
      if (!this.hasAttribute('role')) this.setAttribute('role', 'group');

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'nova-menu-trigger';
      const label = document.createElement('span');
      label.className = 'nova-menu-label';
      label.textContent = this.getAttribute('label') ?? '';
      this.__label = label;
      trigger.append(label);
      const chevron = document.createElement('span');
      chevron.className = 'nova-menu-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      chevron.textContent = '▾';
      trigger.append(chevron);
      this.__trigger = trigger;
      this.append(trigger);

      const popup = document.createElement('div');
      popup.className = 'nova-menu-popup';
      popup.setAttribute('role', 'menu');
      popup.id = this.id ? `${this.id}-popup` : `nova-menu-${++novaMenuSerial}-popup`;
      popup.setAttribute('aria-label', this.getAttribute('aria-label') || this.getAttribute('label') || 'Menu');
      this.__popup = popup;
      this.append(popup);
      // Submenus live beside the popup, not inside it: its backdrop-filter and
      // scrolling would trap and clip them.
      this.__submenus = document.createElement('div');
      this.__submenus.className = 'nova-menu-submenus';
      this.append(this.__submenus);
      this.__renderItems();
      // The popup state belongs on the button that opens it: aria-haspopup
      // and aria-expanded are not allowed on the host's group role, so there
      // they would never be announced.
      trigger.setAttribute('aria-haspopup', 'menu');
      trigger.setAttribute('aria-controls', popup.id);
      trigger.setAttribute('aria-expanded', 'false');

      trigger.addEventListener('click', () => this.toggle());
      this.addEventListener('keydown', event => this.__onKeydown(event));
      this.addEventListener('click', event => {
        const item = event.target.closest?.('.nova-menu-item');
        if (!item || !this.contains(item)) return;
        if (item.__novaSubmenu) this.__openSubmenu(item, true);
        else this.__choose(item);
      });
      // The delay lets the pointer cross a sibling row on its way diagonally
      // into an open submenu.
      this.addEventListener('pointerover', event => {
        const item = event.target.closest?.('.nova-menu-item');
        clearTimeout(this.__submenuTimer);
        if (!item || item.getAttribute('aria-disabled') === 'true') return;
        this.__submenuTimer = setTimeout(() => {
          if (item.__novaSubmenu) this.__openSubmenu(item, false);
          else this.__closeSubmenus(item.parentElement);
        }, 200);
      });
      this.__onDocClick = event => {
        if (this.isConnected && !this.contains(event.target)) this.hide();
      };
      this.__onScroll = event => {
        if (!this.open || this.__popup?.contains(event.target) || this.__submenus.contains(event.target)) return;
        // The focused item disappears with the popup, so the focus goes back
        // to the trigger, as it does for Escape.
        const hadFocus = this.__popup.contains(document.activeElement)
          || this.__submenus.contains(document.activeElement);
        this.hide();
        if (hadFocus && this.isConnected) this.__trigger?.focus();
      };
      this.__attachDocumentListeners();
      this.__observeItems();
      // An open attribute in the markup starts the menu expanded.
      if (this.hasAttribute('open')) this.show();
    }

    disconnectedCallback() {
      if (this.__globalListenersAttached) {
        document.removeEventListener('click', this.__onDocClick);
        document.removeEventListener('scroll', this.__onScroll, true);
        this.__globalListenersAttached = false;
      }
      this.__itemsObserver?.disconnect();
      this.__itemsObserver = null;
      this.hide();
    }

    // Items written as nova-menu-item children can arrive after the menu is
    // on the page; the popup mirrors that markup, so it is rebuilt on change
    // with the focus kept on the item at the same position.
    __observeItems() {
      if (this.__itemsObserver) return;
      this.__itemsObserver = new MutationObserver(records => {
        // Rendering writes into the trigger and popups; only the app's own
        // markup should trigger a rebuild.
        const generated = [this.__trigger, this.__popup, this.__submenus];
        const fromApp = record => (record.target === this
          ? record.type === 'childList'
          : !generated.some(part => part.contains(record.target)));
        if (!records.some(fromApp)) return;
        const path = this.open ? this.__focusPath() : [];
        this.__renderItems();
        if (this.open) {
          this.__place();
          this.__restorePath(path);
        }
      });
      this.__itemsObserver.observe(this, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['value', 'hint', 'shortcut', 'label', 'disabled'],
      });
    }

    // Row indexes from the root popup down to the focused row.
    __focusPath() {
      const path = [];
      let item = document.activeElement;
      while (item?.classList?.contains('nova-menu-item') && this.contains(item)) {
        path.unshift(this.__menuItems(item.parentElement).indexOf(item));
        item = item.parentElement.__novaParent;
      }
      return path;
    }

    __restorePath(path) {
      let popup = this.__popup;
      let item = null;
      for (const index of path) {
        if (item) {
          if (!item.__novaSubmenu) break;
          this.__openSubmenu(item, false);
          popup = item.__novaSubmenu;
        }
        item = this.__menuItems(popup)[index];
        if (!item) break;
        item.focus();
      }
    }

    __attachDocumentListeners() {
      if (this.__globalListenersAttached) return;
      document.addEventListener('click', this.__onDocClick);
      document.addEventListener('scroll', this.__onScroll, true);
      this.__globalListenersAttached = true;
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'label' && this.__label) this.__label.textContent = this.getAttribute('label') ?? '';
      else if (name === 'disabled' && this.__trigger) this.__trigger.disabled = this.disabled;
      else if (name === 'open') {
        // Reflect the declarative open attribute: writing it opens the menu
        // without moving focus, removing it closes.
        if (this.hasAttribute('open')) {
          if (!this.open) {
            this.__popup?.setAttribute('open', '');
            this.__trigger?.setAttribute('aria-expanded', 'true');
          }
        } else if (this.open) {
          this.hide();
        }
      }
    }

    // Items come from nova-menu-item children ({ value, disabled }) or the
    // items property ({ label, value, disabled, hint }); separators are
    // 'separator' entries or <div class="nova-menu-separator"> children.
    get items() { return this.__novaItems ?? null; }
    set items(value) {
      this.__novaItems = Array.isArray(value) ? value : null;
      this.__renderItems();
    }

    __renderItems() {
      if (!this.__popup) return;
      this.__popup.textContent = '';
      this.__submenus.textContent = '';
      if (Array.isArray(this.__novaItems)) this.__fillFromEntries(this.__popup, this.__novaItems);
      this.__fillFromMarkup(this.__popup, this);
    }

    __fillFromEntries(popup, entries) {
      for (const entry of entries) {
        if (entry === 'separator') { popup.append(this.__separator()); continue; }
        const node = this.__itemNode({
          value: String(entry?.value ?? entry?.label ?? ''),
          label: String(entry?.label ?? entry?.value ?? ''),
          disabled: entry?.disabled === true,
          hint: entry?.hint,
          shortcut: entry?.shortcut,
        });
        popup.append(node);
        if (entry?.items?.length) this.__fillFromEntries(this.__submenu(node), entry.items);
      }
    }

    // The declarative children stay in the DOM (display:none) and the popup
    // mirrors them, so the app's markup remains the source of truth.
    __fillFromMarkup(popup, source) {
      for (const child of [...source.children]) {
        if (child.classList.contains('nova-menu-separator')) {
          popup.append(this.__separator());
          continue;
        }
        if (child.tagName !== 'NOVA-MENU-ITEM') continue;
        child.style.display = 'none';
        // A submenu parent's textContent would include its children's labels.
        const label = [...child.childNodes]
          .filter(part => part.nodeType === Node.TEXT_NODE)
          .map(part => part.textContent).join('').trim() || child.getAttribute('label') || child.textContent.trim();
        const node = this.__itemNode({
          value: child.getAttribute('value') ?? label,
          label,
          disabled: child.hasAttribute('disabled'),
          hint: child.getAttribute('hint') ?? undefined,
          shortcut: child.getAttribute('shortcut') ?? undefined,
        });
        node.dataset.novaSource = '';
        child.__novaMirror = node;
        popup.append(node);
        if (child.querySelector(':scope > nova-menu-item')) this.__fillFromMarkup(this.__submenu(node), child);
      }
    }

    __submenu(parent) {
      const popup = document.createElement('div');
      popup.className = 'nova-menu-popup nova-menu-submenu';
      popup.setAttribute('role', 'menu');
      popup.setAttribute('aria-label', parent.textContent);
      popup.id = `nova-menu-${++novaMenuSerial}-submenu`;
      popup.__novaParent = parent;
      parent.__novaSubmenu = popup;
      parent.setAttribute('aria-haspopup', 'menu');
      parent.setAttribute('aria-expanded', 'false');
      parent.setAttribute('aria-controls', popup.id);
      this.__submenus.append(popup);
      return popup;
    }

    __openSubmenu(item, takeFocus) {
      if (item.getAttribute('aria-disabled') === 'true') return;
      this.__closeSubmenus(item.parentElement);
      const popup = item.__novaSubmenu;
      popup.setAttribute('open', '');
      item.setAttribute('aria-expanded', 'true');
      this.__placeSubmenu(item, popup);
      if (takeFocus) this.__enabledItems(popup)[0]?.focus();
    }

    // Closes every submenu opened from a row of `popup`, however deep.
    __closeSubmenus(popup) {
      for (const item of this.__menuItems(popup)) {
        const child = item.__novaSubmenu;
        if (!child?.hasAttribute('open')) continue;
        this.__closeSubmenus(child);
        child.removeAttribute('open');
        item.setAttribute('aria-expanded', 'false');
      }
    }

    __enabledItems(popup) {
      return this.__menuItems(popup).filter(item => item.getAttribute('aria-disabled') !== 'true');
    }

    __separator() {
      const line = document.createElement('div');
      line.className = 'nova-menu-separator';
      line.setAttribute('role', 'separator');
      return line;
    }

    __itemNode({ value, label, disabled, hint, shortcut }) {
      const node = document.createElement('div');
      node.className = 'nova-menu-item';
      node.setAttribute('role', 'menuitem');
      node.dataset.value = value;
      node.textContent = label;
      if (disabled) {
        node.setAttribute('aria-disabled', 'true');
        node.classList.add('nova-menu-item-disabled');
      }
      if (hint) node.setAttribute('title', String(hint));
      // Drawn by CSS so it stays out of the label reported by `select`.
      if (shortcut) {
        node.dataset.shortcut = formatNovaShortcut(shortcut);
        node.setAttribute('aria-keyshortcuts', ariaNovaShortcut(shortcut));
      }
      node.tabIndex = -1;
      return node;
    }

    __menuItems(popup = this.__popup) {
      return [...popup.querySelectorAll(':scope > .nova-menu-item')];
    }

    show() {
      if (this.disabled) return;
      if (!this.__popup) return;
      this.__popup.setAttribute('open', '');
      this.__trigger?.setAttribute('aria-expanded', 'true');
      this.__place();
      const first = this.__menuItems().find(item => item.getAttribute('aria-disabled') !== 'true');
      first?.focus();
    }

    hide() {
      clearTimeout(this.__submenuTimer);
      if (this.__popup) this.__closeSubmenus(this.__popup);
      this.__popup?.removeAttribute('open');
      this.__trigger?.setAttribute('aria-expanded', 'false');
      // Keep the declarative open attribute in sync, like the sheet does.
      this.removeAttribute('open');
    }

    close() {
      this.hide();
      // Focus goes back to the trigger, as WCAG asks of a menu.
      if (this.isConnected) this.__trigger?.focus();
    }

    toggle() { this.open === true ? this.close() : this.show(); }

    __place() {
      const rect = this.getBoundingClientRect();
      const popup = this.__popup;
      popup.style.setProperty('min-width', `${Math.max(rect.width, 0)}px`);
      // A transformed ancestor (every app window) makes `fixed` relative to
      // itself, so measure where 0,0 lands and subtract it.
      popup.style.setProperty('left', '0px');
      popup.style.setProperty('top', '0px');
      popup.style.setProperty('bottom', 'auto');
      const origin = popup.getBoundingClientRect();
      const height = popup.offsetHeight;
      const margin = 4;
      const bounds = this.__bounds();
      const below = rect.bottom + 4 + height <= bounds.bottom - margin;
      const top = below ? rect.bottom + 4 : Math.max(rect.top - height - 4, bounds.top + margin);
      const left = Math.min(
        Math.max(rect.left, bounds.left + margin),
        Math.max(bounds.right - popup.offsetWidth - margin, bounds.left + margin),
      );
      popup.style.setProperty('left', `${left - origin.left}px`);
      popup.style.setProperty('top', `${top - origin.top}px`);
    }

    // The transformed ancestor that re-anchors `fixed` also clips the popup.
    __bounds() {
      for (let el = this.parentElement; el; el = el.parentElement) {
        const { transform } = getComputedStyle(el);
        if (transform && transform !== 'none') return el.getBoundingClientRect();
      }
      return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    }

    __placeSubmenu(item, popup) {
      popup.style.setProperty('left', '0px');
      popup.style.setProperty('top', '0px');
      const origin = popup.getBoundingClientRect();
      const row = item.getBoundingClientRect();
      const bounds = this.__bounds();
      const margin = 4;
      const fitsRight = row.right + popup.offsetWidth <= bounds.right - margin;
      const left = fitsRight ? row.right : Math.max(row.left - popup.offsetWidth, bounds.left + margin);
      const top = Math.max(Math.min(row.top, bounds.bottom - popup.offsetHeight - margin), bounds.top + margin);
      popup.style.setProperty('left', `${left - origin.left}px`);
      popup.style.setProperty('top', `${top - origin.top}px`);
    }

    __onKeydown(event) {
      const focused = document.activeElement;
      const popup = focused?.classList?.contains('nova-menu-item') ? focused.parentElement : this.__popup;
      const parent = popup.__novaParent;
      if (event.key === 'Escape') {
        if (!this.open) return;
        event.preventDefault();
        // Escape leaves one level; a surrounding sheet must not see it.
        event.stopPropagation();
        if (parent) {
          this.__closeSubmenus(parent.parentElement);
          parent.focus();
        } else this.close();
        return;
      }
      if (!this.open) return;
      const enabled = this.__enabledItems(popup);
      if (event.key === 'ArrowRight' && focused?.__novaSubmenu) {
        event.preventDefault();
        event.stopPropagation();
        this.__openSubmenu(focused, true);
      } else if (event.key === 'ArrowLeft' && parent) {
        event.preventDefault();
        event.stopPropagation();
        this.__closeSubmenus(parent.parentElement);
        parent.focus();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (enabled.length === 0) return;
        const current = enabled.indexOf(focused);
        const next = event.key === 'ArrowDown'
          ? enabled[(current + 1) % enabled.length]
          : enabled[(current - 1 + enabled.length) % enabled.length];
        next.focus();
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        (event.key === 'Home' ? enabled[0] : enabled[enabled.length - 1])?.focus();
      } else if (event.key === 'Enter' || event.key === ' ') {
        if (focused?.classList?.contains('nova-menu-item')) {
          event.preventDefault();
          if (focused.__novaSubmenu) this.__openSubmenu(focused, true);
          else this.__choose(focused);
        }
      } else if (event.key === 'Tab') {
        this.close();
      }
    }

    __choose(node) {
      if (node.getAttribute('aria-disabled') === 'true') return;
      const value = node.dataset.value;
      this.dispatchEvent(new CustomEvent('select', {
        bubbles: true,
        detail: { value, label: node.textContent },
      }));
      this.close();
    }
  }

  class NovaMenuItem extends HTMLElement {
    static get observedAttributes() { return ['disabled']; }

    // The popup shows a mirror of this element (NovaMenu.__renderItems);
    // keep the mirror's disabled state in step when the app changes this
    // element after the menu is on the page.
    attributeChangedCallback(name) {
      if (name !== 'disabled' || !this.__novaMirror) return;
      const mirror = this.__novaMirror;
      const disabled = this.hasAttribute('disabled');
      if (disabled) mirror.setAttribute('aria-disabled', 'true');
      else mirror.removeAttribute('aria-disabled');
      mirror.classList.toggle('nova-menu-item-disabled', disabled);
    }
  }

  // ── Vertical radio group ────────────────────────────────────────────────
  // nova-segmented is the horizontal pill row; long option lists need a
  // vertical control. Same contract as the segmented control: children carry
  // value + selected, the group reports through change (no detail), and the
  // arrows follow focus and select together.
  class NovaRadioGroup extends HTMLElement {
    get value() {
      const radio = this.querySelector('nova-radio[checked], nova-radio[selected]');
      return radio ? radio.getAttribute('value') : null;
    }
    set value(next) {
      for (const radio of this.querySelectorAll('nova-radio')) {
        radio.toggleAttribute('checked', radio.getAttribute('value') === String(next));
      }
    }

    // Rebuilt on every connection, without an "already set up" guard: a
    // modal moves its children, which disconnects and reconnects the group,
    // and the arrow keys have to come back after such a move.
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'radiogroup');
      // The roving order tracks `checked`, the radio equivalent of selected.
      this.__novaStop?.();
      this.__novaStop = rovingGroup(this, 'nova-radio', { horizontal: false, followFocus: true });
    }

    disconnectedCallback() {
      this.__novaStop?.();
      this.__novaStop = null;
    }

    choose(radio) {
      if (radio.hasAttribute('checked') || radio.hasAttribute('disabled')) return;
      for (const entry of this.querySelectorAll('nova-radio')) {
        entry.toggleAttribute('checked', entry === radio);
      }
      this.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  class NovaRadio extends HTMLElement {
    static get observedAttributes() { return ['checked', 'disabled', 'label']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      makeActivatable(this, {
        role: 'radio',
        activate: () => this.closest('nova-radio-group')?.choose(this),
      });
      this.__sync();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'disabled') syncDisabled(this);
      this.__sync();
    }

    __sync() {
      this.setAttribute('aria-checked', String(this.hasAttribute('checked')));
      if (this.textContent.trim() === '' && this.hasAttribute('label')) {
        this.textContent = this.getAttribute('label');
      }
    }
  }

  // ── Colour swatch picker ───────────────────────────────────────────────
  // settings, setup and calendar each drew a row of coloured buttons and
  // kept their own selection state; this is the kit's. The contract is the
  // radio group's — children carry value + checked, the group reports
  // through change (no detail) and the arrows follow focus and select
  // together — except that the colour is the choice and the label is only
  // for assistive technology.
  class NovaSwatchPicker extends HTMLElement {
    static get observedAttributes() { return ['disabled', 'justify']; }

    get value() {
      const swatch = this.querySelector('nova-swatch[checked]');
      return swatch ? swatch.getAttribute('value') : null;
    }

    set value(next) {
      for (const swatch of this.querySelectorAll('nova-swatch')) {
        swatch.toggleAttribute('checked', swatch.getAttribute('value') === String(next));
      }
    }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    // Rebuilt on every connection, without an "already set up" guard: a
    // modal moves its children, which reconnects the picker, and the
    // keyboard navigation has to come back after such a move.
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'radiogroup');
      // Swatches wrap onto several rows in a narrow window, so every arrow
      // key moves through them; a disabled picker takes its swatches out of
      // the tab order without touching their own state.
      this.__novaStop?.();
      this.__novaStop = rovingGroup(this, 'nova-swatch', {
        horizontal: true, vertical: true, followFocus: true,
        isDisabled: swatch => swatch.hasAttribute('disabled') || this.disabled,
      });
      this.__sync();
    }

    disconnectedCallback() {
      this.__novaStop?.();
      this.__novaStop = null;
    }

    attributeChangedCallback() {
      this.__sync();
    }

    __sync() {
      this.setAttribute('aria-disabled', String(this.disabled));
      const justify = this.getAttribute('justify');
      if (justify) this.style.justifyContent = justify;
      else this.style.removeProperty('justify-content');
      // A disabled picker leaves no tab stop behind; rovingGroup then
      // restores the stop on the checked swatch once it is enabled again,
      // since it observes `disabled` on the picker as well as the swatches.
      if (this.disabled) {
        for (const swatch of this.querySelectorAll('nova-swatch')) swatch.removeAttribute('tabindex');
      }
    }

    choose(swatch) {
      if (this.disabled || swatch.hasAttribute('checked') || swatch.disabled) return;
      for (const entry of this.querySelectorAll('nova-swatch')) {
        entry.toggleAttribute('checked', entry === swatch);
      }
      this.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  class NovaSwatch extends HTMLElement {
    static get observedAttributes() { return ['checked', 'disabled', 'value', 'label']; }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      makeActivatable(this, {
        role: 'radio',
        activate: () => this.closest('nova-swatch-picker')?.choose(this),
      });
      this.__sync();
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'disabled') syncDisabled(this);
      this.__sync();
    }

    __sync() {
      this.setAttribute('aria-checked', String(this.hasAttribute('checked')));
      // The colour reaches the stylesheet as a custom property, so the disc
      // is drawn in CSS and an unparsable colour simply leaves it empty.
      this.style.setProperty('--nova-swatch-color', this.getAttribute('value') ?? '');
      // A swatch is never unnamed: without a label the colour value is the
      // name. The label doubles as the tooltip, since the disc itself shows
      // only the colour.
      const label = this.getAttribute('label') || this.getAttribute('value') || '';
      this.setAttribute('aria-label', label);
      if (this.getAttribute('label')) this.setAttribute('title', this.getAttribute('label'));
      else this.removeAttribute('title');
    }
  }

  // ── File picker and drop zone ──────────────────────────────────────────
  // A styled surface for choosing files: click opens the NovaByte picker
  // when available, while drag-and-drop remains browser-native. The element
  // reports File objects through filechoose without inspecting their contents.
  function novaFileFromDescriptor(descriptor) {
    if (!descriptor || typeof descriptor.name !== 'string' || typeof descriptor.content !== 'string') {
      throw new TypeError('NovaByte file picker returned an invalid file');
    }

    let content = descriptor.content;
    if (descriptor.encoding === 'base64') {
      const binary = atob(content);
      content = Uint8Array.from(binary, character => character.charCodeAt(0));
    } else if (descriptor.encoding !== undefined) {
      throw new TypeError(`NovaByte file picker returned unsupported encoding: ${descriptor.encoding}`);
    }

    return new File([content], descriptor.name, {
      type: typeof descriptor.mimeType === 'string' ? descriptor.mimeType : '',
    });
  }

  class NovaFileDrop extends HTMLElement {
    static get observedAttributes() { return ['accept', 'multiple', 'disabled', 'label', 'hint']; }

    get files() { return [...(this.__novaFiles ?? [])]; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      if (!this.hasAttribute('role')) this.setAttribute('role', 'button');
      if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0');
      this.setAttribute('aria-label', this.getAttribute('aria-label') || this.getAttribute('label') || 'Choose files');

      const input = document.createElement('input');
      input.type = 'file';
      input.className = 'nova-form-participant';
      input.setAttribute('aria-hidden', 'true');
      input.tabIndex = -1;
      if (this.hasAttribute('accept')) input.accept = this.getAttribute('accept');
      if (this.hasAttribute('multiple')) input.multiple = true;
      this.__input = input;
      this.append(input);

      const label = document.createElement('span');
      label.className = 'nova-file-drop-label';
      label.textContent = this.getAttribute('label') ?? 'Choose files or drop them here';
      this.__label = label;
      const hint = document.createElement('span');
      hint.className = 'nova-file-drop-hint';
      hint.textContent = this.getAttribute('hint') ?? '';
      this.__hint = hint;
      this.append(label, hint);

      input.addEventListener('change', () => {
        this.__novaFiles = [...input.files];
        this.__announce();
      });
      this.addEventListener('click', event => {
        if (event.target !== input && !this.disabled) void this.__openPicker();
      });
      this.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          if (!this.disabled) void this.__openPicker();
        }
      });
      this.addEventListener('dragover', event => {
        if (this.disabled) return;
        event.preventDefault();
        this.setAttribute('data-dragging', '');
      });
      this.addEventListener('dragleave', () => this.removeAttribute('data-dragging'));
      this.addEventListener('drop', event => {
        event.preventDefault();
        this.removeAttribute('data-dragging');
        if (this.disabled) return;
        const dropped = [...(event.dataTransfer?.files ?? [])];
        if (!this.hasAttribute('multiple')) this.__novaFiles = dropped.slice(0, 1);
        else this.__novaFiles = dropped;
        this.__announce();
      });
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'disabled') syncDisabled(this);
      else if (name === 'accept' && this.__input) {
        if (this.hasAttribute('accept')) this.__input.accept = this.getAttribute('accept');
        else this.__input.removeAttribute('accept');
      } else if (name === 'multiple' && this.__input) {
        this.__input.multiple = this.hasAttribute('multiple');
      } else if (name === 'label' && this.__label) {
        this.__label.textContent = this.getAttribute('label') ?? 'Choose files or drop them here';
      } else if (name === 'hint' && this.__hint) {
        this.__hint.textContent = this.getAttribute('hint') ?? '';
      }
    }

    async __openPicker() {
      const os = globalThis.novaOS;
      const pickOpen = os?.dialog?.pickOpen;
      if (typeof pickOpen !== 'function') {
        this.__input.click();
        return;
      }

      const options = {};
      if (this.hasAttribute('accept')) options.accept = this.getAttribute('accept');
      if (this.hasAttribute('multiple')) options.multiple = true;

      try {
        const result = await pickOpen.call(os.dialog, options);
        if (result?.cancelled) return;
        if (!result || result.success !== true) {
          throw new Error(result?.message || 'NovaByte file picker failed');
        }

        const descriptors = Array.isArray(result.files)
          ? result.files
          : result.file
            ? [result.file]
            : [];
        if (descriptors.length === 0) {
          throw new TypeError('NovaByte file picker returned no files');
        }

        this.__novaFiles = descriptors.map(novaFileFromDescriptor);
        if (!this.hasAttribute('multiple')) this.__novaFiles = this.__novaFiles.slice(0, 1);
        this.__announce();
      } catch (error) {
        this.dispatchEvent(new CustomEvent('fileerror', {
          bubbles: true,
          detail: { error },
        }));
      }
    }

    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    __announce() {
      const files = this.__novaFiles ?? [];
      this.setAttribute('aria-label', files.length === 0
        ? (this.getAttribute('aria-label') || this.getAttribute('label') || 'Choose files')
        : `${files.length} file${files.length === 1 ? '' : 's'} selected`);
      this.dispatchEvent(new CustomEvent('filechoose', {
        bubbles: true,
        detail: { files: [...files] },
      }));
    }
  }

  // Command bar, menu bar, grid view, toggle/split buttons, calendar, colour
  // picker, teaching tip, progress ring, rating and pips pager.
  const novaEl = (tag, attrs = {}, text) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const novaEmit = (node, type, detail) =>
    node.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));
  const NOVA_STEP = { ArrowLeft: -1, ArrowRight: 1 };

  // Builds once; re-renders when an observed attribute changes.
  class NovaSimple extends HTMLElement {
    connectedCallback() {
      if (this.__ready) return;
      this.__ready = true;
      this.setup();
      this.render();
    }
    attributeChangedCallback() { if (this.__ready) this.render(); }
    setup() {}
    render() {}
    number(name, fallback) {
      const value = parseFloat(this.getAttribute(name));
      return Number.isFinite(value) ? value : fallback;
    }
  }

  class NovaCommandBar extends NovaSimple {
    setup() {
      this.setAttribute('role', 'toolbar');
      this.__more = novaEl('nova-menu', { label: '⋯', 'aria-label': 'More commands' });
      this.__more.addEventListener('select', event => {
        event.stopPropagation();
        this.__hidden[Number(event.detail.value)]?.click();
      });
      this.append(this.__more);
      this.addEventListener('keydown', event => {
        const step = NOVA_STEP[event.key];
        if (!step || this.__more.contains(event.target)
          && this.__more.open) return;
        const stops = [...this.__commands().filter(c => !c.hidden && !c.disabled), this.__more]
          .filter(c => !c.hidden)
          .map(c => c === this.__more ? c.querySelector('button') : c);
        const at = stops.indexOf(event.target);
        if (at < 0) return;
        event.preventDefault();
        stops[(at + step + stops.length) % stops.length].focus();
      });
      if (typeof ResizeObserver === 'function') {
        this.__resize = new ResizeObserver(() => this.render());
        this.__resize.observe(this);
      }
    }
    __commands() { return [...this.children].filter(c => c !== this.__more); }
    render() {
      const commands = this.__commands();
      for (const c of commands) c.hidden = false;
      this.__more.hidden = true;
      this.__hidden = [];
      if (this.scrollWidth <= this.clientWidth) return;
      this.__more.hidden = false;
      for (let i = commands.length - 1; i >= 0 && this.scrollWidth > this.clientWidth; i--) {
        commands[i].hidden = true;
        this.__hidden.unshift(commands[i]);
      }
      this.__more.items = this.__hidden.map((c, i) => ({
        label: c.textContent.trim(), value: String(i), disabled: c.hasAttribute('disabled'),
      }));
    }
  }

  class NovaChip extends HTMLElement {
    static get observedAttributes() { return ['selected', 'disabled']; }

    connectedCallback() {
      if (this.__novaReady) return;
      this.__novaReady = true;
      this.setAttribute('aria-pressed', String(this.hasAttribute('selected')));
      if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
      makeActivatable(this, {
        role: 'button',
        activate: () => {
          this.toggleAttribute('selected');
          const values = [...(this.closest('nova-chip-group')?.querySelectorAll('nova-chip[selected]') ?? [this])]
            .filter(chip => chip.hasAttribute('selected')).map(chip => chip.getAttribute('value'));
          novaEmit(this, 'change', { values });
        },
      });
    }

    attributeChangedCallback(name) {
      if (!this.__novaReady) return;
      if (name === 'selected') this.setAttribute('aria-pressed', String(this.hasAttribute('selected')));
      else syncDisabled(this);
    }
  }

  class NovaChipGroup extends NovaSimple {
    get selectedValues() {
      return [...this.querySelectorAll('nova-chip[selected]')].map(chip => chip.getAttribute('value'));
    }
    setup() { this.setAttribute('role', 'group'); }
  }

  class NovaTagInput extends NovaSimple {
    static get observedAttributes() { return ['placeholder', 'disabled', 'name', 'required', 'value']; }

    // The same JSON-array `value` as the other multiple-choice controls.
    get value() { return this.values.length ? JSON.stringify(this.values) : ''; }
    set value(next) {
      let parsed = [];
      try {
        parsed = JSON.parse(next || '[]');
      } catch {
        // An unparsable value selects nothing, as in nova-segmented.
      }
      this.values = Array.isArray(parsed) ? parsed : [];
    }

    attributeChangedCallback(name) {
      if (!this.__ready) return;
      if (name === 'value') this.value = this.getAttribute('value');
      else this.render();
    }

    connectedCallback() {
      super.connectedCallback();
      this.__form = this.closest('form');
      // reset fires before the browser restores fields, and can be cancelled.
      this.__onReset ??= event => queueMicrotask(() => {
        if (!event.defaultPrevented) this.value = this.getAttribute('value');
      });
      this.__form?.addEventListener('reset', this.__onReset);
    }

    disconnectedCallback() {
      this.__form?.removeEventListener('reset', this.__onReset);
    }

    get values() { return [...(this.__values ?? [])]; }
    set values(next) {
      this.__values = [...new Set((next ?? []).map(value => String(value).trim()).filter(Boolean))];
      if (this.__input) this.render();
    }

    setup() {
      // A value assigned before the upgrade sits on the instance and hides the setter.
      if (Object.hasOwn(this, 'values')) {
        const early = this.values;
        delete this.values;
        this.values = early;
      }
      this.__values ??= [];
      if (!this.__values.length && this.hasAttribute('value')) this.value = this.getAttribute('value');
      this.__hidden = novaEl('input', {
        type: 'text', class: 'nova-form-participant', 'aria-hidden': 'true', tabindex: '-1',
      });
      this.__list = novaEl('span', { class: 'nova-tag-list' });
      this.__input = novaEl('input', { type: 'text', class: 'nova-tag-field' });
      this.__input.setAttribute('aria-label', this.getAttribute('aria-label') || 'Add tag');
      this.append(this.__list, this.__input, this.__hidden);
      // The inner field's own change event would pass for the element's.
      this.__input.addEventListener('change', event => event.stopPropagation());
      // Text still in the field when the user heads for Submit counts as a tag.
      this.__input.addEventListener('blur', event => {
        const text = this.__input.value.trim();
        if (!text || this.contains(event.relatedTarget)) return;
        this.__input.value = '';
        if (!this.__values.includes(text)) this.__commit([...this.__values, text]);
      });
      this.__input.addEventListener('keydown', event => {
        if (event.isComposing) return;
        const text = this.__input.value.trim();
        if (event.key === 'Enter' || event.key === ',') {
          event.preventDefault();
          if (!text) return;
          this.__input.value = '';
          if (!this.__values.includes(text)) this.__commit([...this.__values, text]);
        } else if (event.key === 'Backspace' && !this.__input.value && this.__values.length) {
          this.__commit(this.__values.slice(0, -1));
        }
      });
    }

    __commit(values) {
      this.values = values;
      novaEmit(this, 'change', { values: this.values });
    }

    render() {
      const disabled = this.hasAttribute('disabled');
      this.__input.disabled = disabled;
      this.__input.placeholder = this.getAttribute('placeholder') ?? '';
      // Validation sits on the visible field: a read-only input is exempt from it.
      this.__input.required = this.hasAttribute('required') && this.__values.length === 0;
      this.__hidden.name = this.getAttribute('name') ?? '';
      this.__hidden.value = this.value;
      this.__hidden.disabled = disabled;
      this.__list.replaceChildren(...this.__values.map(value => {
        const tag = novaEl('span', { class: 'nova-tag' }, value);
        const remove = novaEl('button', { type: 'button', 'aria-label': `Remove ${value}` }, '\u00d7');
        remove.disabled = disabled;
        remove.addEventListener('click', () => {
          this.__commit(this.__values.filter(other => other !== value));
          this.__input.focus();
        });
        tag.append(remove);
        return tag;
      }));
    }
  }

  class NovaWizardStep extends HTMLElement {}

  class NovaWizard extends NovaSimple {
    static get observedAttributes() { return ['back-label', 'next-label', 'finish-label']; }

    get index() { return this.__index ?? 0; }
    set index(next) { this.__go(Number(next) || 0); }

    __steps() { return [...this.querySelectorAll(':scope > nova-wizard-step')]; }

    setup() {
      this.__index ??= 0;
      this.__title = novaEl('div', { class: 'nova-title', tabindex: '-1', 'aria-live': 'polite' });
      this.__footer = novaEl('div', { class: 'nova-wizard-actions' });
      this.__back = novaEl('nova-button');
      this.__next = novaEl('nova-button', { variant: 'primary' });
      this.__footer.append(this.__back, this.__next);
      this.prepend(this.__title);
      this.append(this.__footer);
      this.__back.addEventListener('click', () => this.__go(this.index - 1));
      this.__next.addEventListener('click', () => {
        const proceed = this.dispatchEvent(new CustomEvent('beforenext', {
          bubbles: true, cancelable: true, detail: { index: this.index },
        }));
        if (!proceed) return;
        if (this.index === this.__steps().length - 1) novaEmit(this, 'finish', {});
        else this.__go(this.index + 1);
      });
      // Steps added later belong above the buttons.
      this.__observer = new MutationObserver(() => {
        if (this.lastElementChild !== this.__footer) this.append(this.__footer);
        this.render();
      });
      this.__observer.observe(this, { childList: true });
    }

    __go(index) {
      const last = Math.max(this.__steps().length - 1, 0);
      const next = Math.min(Math.max(index, 0), last);
      if (next === this.index) return;
      this.__index = next;
      if (!this.__ready) return;
      this.render();
      this.__title.focus();
      novaEmit(this, 'stepchange', { index: next });
    }

    render() {
      const steps = this.__steps();
      this.__index = Math.min(this.index, Math.max(steps.length - 1, 0));
      steps.forEach((step, at) => { step.hidden = at !== this.index; });
      const heading = steps[this.index]?.getAttribute('heading') ?? '';
      this.__title.textContent = `${this.index + 1}/${steps.length} ${heading}`.trim();
      this.__back.textContent = this.getAttribute('back-label') || 'Back';
      this.__back.toggleAttribute('disabled', this.index === 0);
      const final = this.index === steps.length - 1;
      this.__next.textContent = final
        ? this.getAttribute('finish-label') || 'Finish'
        : this.getAttribute('next-label') || 'Next';
    }
  }

  class NovaMenuBar extends NovaSimple {
    setup() {
      this.setAttribute('role', 'menubar');
      this.addEventListener('keydown', event => {
        const step = NOVA_STEP[event.key];
        if (!step) return;
        const menus = [...this.querySelectorAll(':scope > nova-menu')];
        const at = menus.findIndex(m => m.contains(event.target));
        if (at < 0) return;
        event.preventDefault();
        const wasOpen = menus[at].open;
        const next = menus[(at + step + menus.length) % menus.length];
        menus[at].hide();
        next.querySelector('.nova-menu-trigger').focus();
        if (wasOpen) next.show();
      });
    }
  }

  class NovaGridView extends NovaSimple {
    get selectedValues() {
      return this.__items().filter(i => i.getAttribute('aria-selected') === 'true')
        .map(i => i.getAttribute('value'));
    }
    __items() { return [...this.children]; }
    __pick(item, additive) {
      const multi = this.hasAttribute('multi-select');
      for (const other of this.__items()) {
        if (other === item) {
          const on = multi && additive ? other.getAttribute('aria-selected') !== 'true' : true;
          other.setAttribute('aria-selected', String(on));
        } else if (!multi || !additive) other.setAttribute('aria-selected', 'false');
      }
      this.__focus(item);
      novaEmit(this, 'selectionchange', { values: this.selectedValues });
    }
    __focus(item) {
      for (const other of this.__items()) other.tabIndex = other === item ? 0 : -1;
      item.focus();
    }
    setup() {
      this.setAttribute('role', 'listbox');
      if (this.hasAttribute('multi-select')) this.setAttribute('aria-multiselectable', 'true');
      this.__items().forEach((item, i) => {
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', 'false');
        item.tabIndex = i ? -1 : 0;
      });
      const own = event => this.__items().find(i => i.contains(event.target));
      this.addEventListener('click', event => {
        const item = own(event);
        if (item) this.__pick(item, event.ctrlKey || event.metaKey);
      });
      this.addEventListener('dblclick', event => {
        const item = own(event);
        if (item) novaEmit(this, 'activate', { value: item.getAttribute('value') });
      });
      this.addEventListener('keydown', event => {
        const items = this.__items();
        const at = items.indexOf(own(event));
        if (at < 0) return;
        const columns = items.filter(i => i.offsetTop === items[0].offsetTop).length || 1;
        const step = { ...NOVA_STEP, ArrowUp: -columns, ArrowDown: columns }[event.key];
        if (step) this.__focus(items[at + step] ?? items[at]);
        else if (event.key === ' ') this.__pick(items[at], true);
        else if (event.key === 'Enter') novaEmit(this, 'activate', { value: items[at].getAttribute('value') });
        else return;
        event.preventDefault();
      });
    }
  }

  class NovaToggleButton extends NovaSimple {
    static get observedAttributes() { return ['pressed', 'disabled']; }
    get pressed() { return this.hasAttribute('pressed'); }
    set pressed(value) { this.toggleAttribute('pressed', Boolean(value)); }
    setup() {
      this.setAttribute('role', 'button');
      const flip = () => {
        if (this.hasAttribute('disabled')) return;
        this.pressed = !this.pressed;
        novaEmit(this, 'change', { pressed: this.pressed });
      };
      this.addEventListener('click', flip);
      this.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        flip();
      });
    }
    render() {
      const off = this.hasAttribute('disabled');
      this.tabIndex = off ? -1 : 0;
      this.setAttribute('aria-disabled', String(off));
      this.setAttribute('aria-pressed', String(this.pressed));
    }
  }

  // <nova-split-button label="Save"> with nova-menu-item children.
  class NovaSplitButton extends NovaSimple {
    setup() {
      const main = novaEl('nova-button', {}, this.getAttribute('label') ?? '');
      const menu = novaEl('nova-menu', { label: '', 'aria-label': 'More options' });
      menu.append(...this.querySelectorAll(':scope > nova-menu-item'));
      main.addEventListener('click', event => {
        event.stopPropagation();
        novaEmit(this, 'primary', {});
      });
      this.append(main, menu);
    }
  }

  const novaIso = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
  const novaDate = text => {
    const [y, m, d] = String(text).split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d) : new Date();
  };

  class NovaCalendarView extends NovaSimple {
    static get observedAttributes() { return ['value']; }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(v) { this.setAttribute('value', v); }
    setup() {
      this.setAttribute('role', 'group');
      this.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.dataset.month) {
          this.__month.setMonth(this.__month.getMonth() + Number(button.dataset.month));
          this.__draw();
          this.querySelector(`[data-month="${button.dataset.month}"]`).focus();
        } else this.__choose(button.dataset.date);
      });
      this.addEventListener('keydown', event => {
        const step = { ...NOVA_STEP, ArrowUp: -7, ArrowDown: 7 }[event.key];
        const from = event.target.dataset?.date;
        if (!step || !from) return;
        event.preventDefault();
        const to = novaDate(from);
        to.setDate(to.getDate() + step);
        this.__month = new Date(to.getFullYear(), to.getMonth(), 1);
        this.__draw(novaIso(to));
        this.querySelector(`[data-date="${novaIso(to)}"]`).focus();
      });
    }
    __choose(date) {
      this.value = date;
      this.querySelector(`[data-date="${date}"]`)?.focus();
      novaEmit(this, 'change', { value: date });
    }
    render() {
      const date = novaDate(this.value);
      this.__month = new Date(date.getFullYear(), date.getMonth(), 1);
      this.__draw();
    }
    __draw(focusDate) {
      const month = this.__month;
      const head = novaEl('div', { class: 'nova-cal-head' });
      head.append(
        novaEl('button', { type: 'button', 'data-month': '-1', 'aria-label': 'Previous month' }, '‹'),
        novaEl('strong', { 'aria-live': 'polite' },
          month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
        novaEl('button', { type: 'button', 'data-month': '1', 'aria-label': 'Next month' }, '›'));
      const grid = novaEl('div', { class: 'nova-cal-grid' });
      for (let i = 0; i < 7; i++) {
        grid.append(novaEl('span', {}, new Date(2024, 0, 1 + i)
          .toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2)));
      }
      const day = new Date(month);
      day.setDate(1 - (month.getDay() + 6) % 7);
      const today = novaIso(new Date());
      const inMonth = text => text.slice(0, 7) === novaIso(month).slice(0, 7);
      const stop = focusDate ?? (inMonth(this.value) ? this.value : novaIso(month));
      for (let i = 0; i < 42; i++, day.setDate(day.getDate() + 1)) {
        const iso = novaIso(day);
        const button = novaEl('button', {
          type: 'button', 'data-date': iso, tabindex: iso === stop ? '0' : '-1',
          'aria-label': day.toLocaleDateString(undefined, { dateStyle: 'full' }),
          'aria-pressed': String(iso === this.value),
        }, String(day.getDate()));
        if (!inMonth(iso)) button.className = 'outside';
        if (iso === today) button.setAttribute('aria-current', 'date');
        grid.append(button);
      }
      this.replaceChildren(head, grid);
    }
  }

  class NovaColorPicker extends NovaSimple {
    static get observedAttributes() { return ['value']; }
    get value() { return this.getAttribute('value') || '#58a6ff'; }
    set value(v) { this.setAttribute('value', v); }
    setup() {
      this.setAttribute('role', 'group');
      this.__hsv = [0, 1, 1];
      this.__area = novaEl('div', {
        class: 'nova-color-area', tabindex: '0', role: 'slider',
        'aria-label': 'Saturation and brightness',
      });
      this.__thumb = novaEl('i');
      this.__area.append(this.__thumb);
      this.__hue = novaEl('input', { type: 'range', min: '0', max: '360', class: 'nova-color-hue', 'aria-label': 'Hue' });
      this.__hex = novaEl('input', { type: 'text', maxlength: '7', 'aria-label': 'Hex colour' });
      this.append(this.__area, this.__hue, this.__hex);
      const point = event => {
        const box = this.__area.getBoundingClientRect();
        const clamp = n => Math.min(1, Math.max(0, n));
        this.__set(this.__hsv[0], clamp((event.clientX - box.left) / box.width),
          clamp(1 - (event.clientY - box.top) / box.height));
      };
      this.__area.addEventListener('pointerdown', event => {
        this.__area.setPointerCapture(event.pointerId);
        point(event);
      });
      this.__area.addEventListener('pointermove', event => {
        if (this.__area.hasPointerCapture(event.pointerId)) point(event);
      });
      this.__area.addEventListener('keydown', event => {
        const move = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] }[event.key];
        if (!move) return;
        event.preventDefault();
        const [h, s, v] = this.__hsv;
        this.__set(h, Math.min(1, Math.max(0, s + move[0])), Math.min(1, Math.max(0, v + move[1])));
      });
      this.__hue.addEventListener('input', event => {
        event.stopPropagation();
        this.__set(Number(this.__hue.value), this.__hsv[1], this.__hsv[2]);
      });
      this.__hex.addEventListener('change', event => {
        event.stopPropagation();
        if (!/^#[0-9a-f]{6}$/i.test(this.__hex.value)) { this.__paint(); return; }
        this.value = this.__hex.value.toLowerCase();
        novaEmit(this, 'change', { value: this.value });
      });
    }
    __set(h, s, v) {
      this.__hsv = [h, s, v];
      const channel = n => {
        const k = (n + h / 60) % 6;
        return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))))
          .toString(16).padStart(2, '0');
      };
      this.__own = true;
      this.value = `#${channel(5)}${channel(3)}${channel(1)}`;
      this.__own = false;
      this.__paint();
      novaEmit(this, 'change', { value: this.value });
    }
    render() {
      if (this.__own) return;
      const [r, g, b] = (this.value.match(/[0-9a-f]{2}/gi) ?? ['0', '0', '0']).map(x => parseInt(x, 16) / 255);
      const v = Math.max(r, g, b), d = v - Math.min(r, g, b);
      const h = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
      this.__hsv = [h * 60, v ? d / v : 0, v];
      this.__paint();
    }
    __paint() {
      const [h, s, v] = this.__hsv;
      this.__area.style.setProperty('--hue', h);
      this.__thumb.style.left = `${s * 100}%`;
      this.__thumb.style.top = `${(1 - v) * 100}%`;
      this.__area.setAttribute('aria-valuenow', Math.round(s * 100));
      this.__area.setAttribute('aria-valuetext', this.value);
      this.__hue.value = h;
      this.__hex.value = this.value;
    }
  }

  class NovaProgressRing extends NovaSimple {
    static get observedAttributes() { return ['value', 'max']; }
    setup() { this.setAttribute('role', 'progressbar'); }
    render() {
      const max = this.number('max', 100) || 100;
      const percent = Math.round(Math.min(1, Math.max(0, this.number('value', 0) / max)) * 100);
      this.style.setProperty('--percent', percent);
      this.setAttribute('aria-valuenow', percent);
      this.replaceChildren(novaEl('span', {}, `${percent}%`));
    }
  }

  class NovaRating extends NovaSimple {
    static get observedAttributes() { return ['value', 'max']; }
    get value() { return this.number('value', 0); }
    set value(v) { this.setAttribute('value', v); }
    setup() {
      this.setAttribute('role', 'slider');
      this.tabIndex = 0;
      const pick = n => {
        const next = Math.min(this.number('max', 5), Math.max(0, n));
        // A step or a click that leaves the value as it was is not a change.
        if (next === this.value) return;
        this.value = next;
        novaEmit(this, 'change', { value: this.value });
      };
      this.addEventListener('click', event => {
        if (event.target.dataset.star) pick(Number(event.target.dataset.star));
      });
      this.addEventListener('keydown', event => {
        const step = { ...NOVA_STEP, ArrowDown: -1, ArrowUp: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        pick(this.value + step);
      });
    }
    render() {
      const max = this.number('max', 5);
      this.setAttribute('aria-valuemin', '0');
      this.setAttribute('aria-valuemax', max);
      this.setAttribute('aria-valuenow', this.value);
      this.replaceChildren(...Array.from({ length: max }, (_, i) => novaEl('span',
        { 'data-star': i + 1, 'aria-hidden': 'true', class: i < this.value ? 'on' : '' },
        i < this.value ? '★' : '☆')));
    }
  }

  class NovaPipsPager extends NovaSimple {
    static get observedAttributes() { return ['count', 'selected']; }
    get selected() { return this.number('selected', 0); }
    set selected(v) { this.setAttribute('selected', v); }
    setup() {
      this.setAttribute('role', 'group');
      const pick = n => {
        const last = this.number('count', 1) - 1;
        // Without a pip there is no page to move to.
        if (last < 0) return;
        const next = Math.min(last, Math.max(0, n));
        if (next === this.selected) return;
        this.selected = next;
        this.children[next].focus();
        novaEmit(this, 'change', { selected: next });
      };
      this.addEventListener('click', event => {
        if (event.target.dataset.page) pick(Number(event.target.dataset.page));
      });
      this.addEventListener('keydown', event => {
        const step = NOVA_STEP[event.key];
        if (!step) return;
        event.preventDefault();
        pick(this.selected + step);
      });
    }
    render() {
      const count = this.number('count', 1);
      // A selected page beyond the last pip would leave the pager without
      // a pip in the tab order.
      if (count > 0 && this.selected >= count) {
        this.selected = count - 1;
        return;
      }
      while (this.children.length > count) this.lastChild.remove();
      while (this.children.length < count) this.append(novaEl('button', { type: 'button' }));
      [...this.children].forEach((pip, i) => {
        pip.dataset.page = i;
        pip.tabIndex = i === this.selected ? 0 : -1;
        pip.setAttribute('aria-label', `Page ${i + 1}`);
        pip.setAttribute('aria-current', String(i === this.selected));
      });
    }
  }

  // <nova-teaching-tip target="#id" heading="…" open>Body text</nova-teaching-tip>
  class NovaTeachingTip extends NovaSimple {
    static get observedAttributes() { return ['open', 'heading', 'target']; }
    setup() {
      this.setAttribute('role', 'dialog');
      this.__title = novaEl('strong', {}, '');
      const close = novaEl('button', { type: 'button', 'aria-label': 'Close tip' }, '×');
      close.addEventListener('click', () => this.__close());
      this.prepend(this.__title, close);
      this.addEventListener('keydown', event => { if (event.key === 'Escape') this.__close(); });
      this.__place = () => this.render();
    }
    // Listened on every connection: a move takes the listener away with the
    // teardown and brings it back here.
    connectedCallback() {
      super.connectedCallback();
      window.addEventListener('resize', this.__place);
      // Capture, because scroll events from inner scrollers do not bubble.
      document.addEventListener('scroll', this.__place, true);
    }
    disconnectedCallback() {
      window.removeEventListener('resize', this.__place);
      document.removeEventListener('scroll', this.__place, true);
    }
    __close() {
      this.removeAttribute('open');
      document.querySelector(this.getAttribute('target'))?.focus();
      novaEmit(this, 'close', {});
    }
    // False once the target is wholly outside the window or a clipping ancestor.
    __inView(target, box) {
      const outside = area => box.bottom <= area.top || box.top >= area.bottom
        || box.right <= area.left || box.left >= area.right;
      if (outside({ top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth })) return false;
      for (let node = target.parentElement; node && node !== document.documentElement; node = node.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(node);
        const clips = [overflowX, overflowY].some(value => value && value !== 'visible');
        if (clips && outside(node.getBoundingClientRect())) return false;
      }
      return true;
    }
    render() {
      // The title follows the heading; the name is the heading as well while
      // the app gives none of its own.
      const heading = this.getAttribute('heading') ?? '';
      this.__title.textContent = heading;
      this.__title.hidden = heading === '';
      const labelled = this.getAttribute('aria-label');
      if (labelled === null || labelled === this.__novaLabel) {
        this.__novaLabel = heading || 'Tip';
        this.setAttribute('aria-label', this.__novaLabel);
      }
      const target = document.querySelector(this.getAttribute('target'));
      if (!this.hasAttribute('open') || !target) return;
      const box = target.getBoundingClientRect();
      // A tip must not point at something scrolled away. It stays while it
      // holds focus, which hiding would drop.
      const shown = this.__inView(target, box) || this.contains(document.activeElement);
      this.style.setProperty('visibility', shown ? '' : 'hidden');
      const left = Math.max(8, Math.min(box.left, window.innerWidth - this.offsetWidth - 8));
      const top = box.bottom + 10;
      // A transformed ancestor (every app window) makes `fixed` relative to
      // itself, so measure where the tip's 0,0 lands and subtract it.
      this.style.setProperty('left', '0px');
      this.style.setProperty('top', '0px');
      const origin = this.getBoundingClientRect();
      this.style.setProperty('left', `${left - origin.left}px`);
      this.style.setProperty('top', `${top - origin.top}px`);
    }
  }

  // Layout: tile grid, adaptive regions, navigation view, list/detail, dock,
  // canvas, view box and relative panel.
  class NovaSized extends NovaSimple {
    connectedCallback() {
      super.connectedCallback();
      if (typeof ResizeObserver === 'function') {
        this.__observer ??= new ResizeObserver(() => this.render());
        this.__observer.observe(this);
        for (const child of this.children) this.__observer.observe(child);
      }
    }
    disconnectedCallback() { this.__observer?.disconnect(); }
    // A width of 0 means not laid out yet, which counts as wide.
    below(name, fallback) {
      return this.clientWidth > 0 && this.clientWidth < this.number(name, fallback);
    }
  }

  // Lays out again when a child is added or removed, or when one of the
  // layout attributes on a child changes.
  class NovaPlaced extends NovaSized {
    static childAttributes = [];
    connectedCallback() {
      super.connectedCallback();
      this.__children ??= new MutationObserver(records => {
        if (!records.some(r => r.type === 'childList' ? r.target === this : r.target.parentElement === this)) return;
        for (const child of this.children) this.__observer?.observe(child);
        this.render();
      });
      this.__children.observe(this, {
        childList: true, subtree: true, attributeFilter: this.constructor.childAttributes,
      });
    }
    disconnectedCallback() {
      super.disconnectedCallback();
      this.__children?.disconnect();
    }
  }

  class NovaTileGrid extends NovaPlaced {
    static get observedAttributes() { return ['columns', 'rows', 'row-height']; }
    static childAttributes = ['col', 'row', 'col-span', 'row-span'];
    render() {
      const tracks = (value, size) => /^\d+$/.test(value) ? `repeat(${value}, ${size})` : value;
      this.style.gridTemplateColumns = tracks(this.getAttribute('columns') ?? '4', 'minmax(0, 1fr)');
      const auto = `minmax(${this.number('row-height', 80)}px, auto)`;
      this.style.gridTemplateRows = tracks(this.getAttribute('rows') ?? '', auto);
      this.style.gridAutoRows = auto;
      for (const child of this.children) {
        for (const [axis, property] of [['col', 'gridColumn'], ['row', 'gridRow']]) {
          const start = child.getAttribute(axis);
          const span = child.getAttribute(`${axis}-span`);
          child.style[property] = start || span ? `${start || 'auto'} / span ${span || 1}` : '';
        }
      }
    }
  }

  class NovaAdaptive extends NovaSized {
    static get observedAttributes() { return ['breakpoint']; }
    render() {
      const narrow = this.below('breakpoint', 640);
      const changed = narrow !== this.hasAttribute('narrow');
      this.toggleAttribute('narrow', narrow);
      for (const child of this.children) {
        const when = child.getAttribute('show-when');
        if (when) child.hidden = (when === 'narrow') !== narrow;
      }
      if (changed) novaEmit(this, 'breakpointchange', { narrow });
    }
  }

  class NovaNavigationView extends NovaSized {
    static get observedAttributes() { return ['rail-below', 'drawer-below', 'open']; }
    setup() {
      this.__toggle = novaEl('button', { type: 'button', class: 'nova-nav-toggle', 'aria-label': 'Navigation' }, '☰');
      this.__toggle.addEventListener('click', () => this.toggleAttribute('open'));
      this.prepend(this.__toggle);
      this.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !this.hasAttribute('open')) return;
        this.removeAttribute('open');
        this.__toggle.focus();
      });
      this.addEventListener('click', event => {
        if (event.target.closest('nova-sidebar > nova-list-item')) this.removeAttribute('open');
      });
    }
    render() {
      const mode = this.below('drawer-below', 520) ? 'drawer' : this.below('rail-below', 860) ? 'rail' : 'full';
      this.setAttribute('mode', mode);
      this.__toggle.hidden = mode !== 'drawer';
      this.__toggle.setAttribute('aria-expanded', String(this.hasAttribute('open')));
      for (const item of this.querySelectorAll(':scope > nova-sidebar > nova-list-item')) {
        const name = item.textContent.trim();
        if (!item.hasAttribute('icon')) item.setAttribute('icon', name.charAt(0));
        item.title = mode === 'rail' ? name : '';
      }
    }
  }

  // First child is the list, second the detail.
  class NovaListDetail extends NovaSized {
    static get observedAttributes() { return ['breakpoint', 'show-detail']; }
    setup() {
      this.__back = novaEl('button', { type: 'button', class: 'nova-back' }, '‹ Back');
      this.__back.addEventListener('click', () => {
        this.removeAttribute('show-detail');
        novaEmit(this, 'back', {});
      });
      this.prepend(this.__back);
    }
    render() {
      const [, list, detail] = this.children;
      const narrow = this.below('breakpoint', 640);
      const open = this.hasAttribute('show-detail');
      this.toggleAttribute('narrow', narrow);
      this.__back.hidden = !(narrow && open);
      if (list) list.hidden = narrow && open;
      if (detail) detail.hidden = narrow && !open;
    }
  }

  // Children marked slot="header" and slot="footer" stay put; the rest scrolls.
  class NovaDock extends NovaSimple {
    setup() {
      const body = novaEl('div', { class: 'nova-dock-body' });
      const header = this.querySelector(':scope > [slot="header"]');
      const footer = this.querySelector(':scope > [slot="footer"]');
      body.append(...[...this.childNodes].filter(node => node !== header && node !== footer));
      this.append(...[header, body, footer].filter(Boolean));
    }
  }

  class NovaCanvas extends NovaPlaced {
    static childAttributes = ['x', 'y', 'z'];
    render() {
      for (const child of this.children) {
        child.style.left = `${Number(child.getAttribute('x')) || 0}px`;
        child.style.top = `${Number(child.getAttribute('y')) || 0}px`;
        child.style.zIndex = child.getAttribute('z') ?? '';
      }
    }
  }

  // Scales its first child to fit, keeping the proportions.
  class NovaViewbox extends NovaSized {
    render() {
      const child = this.firstElementChild;
      if (!child?.offsetWidth || !child.offsetHeight || !this.clientWidth) return;
      const scale = Math.min(this.clientWidth / child.offsetWidth,
        this.clientHeight ? this.clientHeight / child.offsetHeight : Infinity);
      child.style.transform = `translate(-50%, -50%) scale(${scale})`;
    }
  }

  // Each rule names a sibling by id. The align and center rules use the panel
  // itself when left empty. Rules may name later siblings.
  const NOVA_AXES = [
    { after: 'right-of', before: 'left-of', start: 'align-left', end: 'align-right', center: 'center-x',
      cross: ['below', 'above'], pos: 'left', size: 'width', offset: 'offsetLeft', length: 'offsetWidth', panel: 'clientWidth' },
    { after: 'below', before: 'above', start: 'align-top', end: 'align-bottom', center: 'center-y',
      cross: ['right-of', 'left-of'], pos: 'top', size: 'height', offset: 'offsetTop', length: 'offsetHeight', panel: 'clientHeight' },
  ];

  class NovaRelativePanel extends NovaPlaced {
    static get observedAttributes() { return ['gap']; }
    static childAttributes = ['id', ...NOVA_AXES.flatMap(a => [a.after, a.before, a.start, a.end, a.center])];
    render() {
      const children = [...this.children];
      const gap = this.number('gap', 8);
      // Back to natural sizes, and drop only the sizes this panel set.
      for (const child of children) {
        for (const size of child.__novaStretched ?? []) child.style[size] = '';
        child.__novaStretched = [];
      }
      for (const axis of NOVA_AXES) {
        const done = new Map();
        const busy = new Set();
        const place = child => {
          if (done.has(child)) return done.get(child);
          // A loop of rules falls back to the panel's edge.
          if (busy.has(child)) return { at: 0, length: child[axis.length] };
          busy.add(child);
          const find = name => {
            const id = child.getAttribute(name);
            const found = id && children.find(c => c !== child && c.id === id);
            return found ? place(found) : null;
          };
          const panel = { at: 0, length: this[axis.panel] };
          const aligned = name => child.getAttribute(name) === '' ? panel : find(name);
          const after = find(axis.after), before = find(axis.before);
          const start = aligned(axis.start), end = aligned(axis.end), center = aligned(axis.center);
          const low = after ? after.at + after.length + gap : start?.at;
          const high = before ? before.at - gap : end && end.at + end.length;
          let length = child[axis.length];
          let at = low ?? (high !== undefined && high !== null ? high - length : undefined);
          if (low !== undefined && high !== undefined && high !== null) {
            length = Math.max(0, high - low);
            child.style[axis.size] = `${length}px`;
            child.__novaStretched.push(axis.size);
          }
          if (at === undefined && center) at = center.at + (center.length - length) / 2;
          // With no rule on this axis, line up with the neighbour on the other.
          at ??= (find(axis.cross[0]) ?? find(axis.cross[1]))?.at ?? 0;
          child.style[axis.pos] = `${at}px`;
          busy.delete(child);
          const box = { at, length };
          done.set(child, box);
          return box;
        };
        children.forEach(place);
      }
    }
  }

  class NovaCarousel extends NovaSimple {
    static get observedAttributes() { return ['selected']; }
    get selected() { return this.number('selected', 0); }
    set selected(value) { this.setAttribute('selected', value); }

    connectedCallback() {
      super.connectedCallback();
      this.__mutations ??= new MutationObserver(() => this.__adopt());
      this.__mutations.observe(this, { childList: true });
      this.__mutations.observe(this.__track, { childList: true });
      if (typeof ResizeObserver === 'function') {
        this.__size ??= new ResizeObserver(() => this.__align('auto'));
        this.__size.observe(this.__track);
      }
      this.__adopt();
    }

    disconnectedCallback() {
      this.__mutations?.disconnect();
      this.__size?.disconnect();
      clearTimeout(this.__settle);
    }

    setup() {
      this.setAttribute('role', 'region');
      this.setAttribute('aria-roledescription', 'carousel');
      this.__track = novaEl('div', { class: 'nova-carousel-track', tabindex: '0' });
      this.__previous = novaEl('button', { type: 'button', 'aria-label': 'Previous slide' }, '‹');
      this.__next = novaEl('button', { type: 'button', 'aria-label': 'Next slide' }, '›');
      this.__pips = document.createElement('nova-pips-pager');
      this.__pips.setAttribute('aria-label', 'Slides');
      this.__controls = novaEl('div', { class: 'nova-carousel-controls' });
      this.__controls.append(this.__previous, this.__pips, this.__next);
      this.__track.append(...this.childNodes);
      this.append(this.__track, this.__controls);
      this.__previous.addEventListener('click', () => this.__go(this.selected - 1));
      this.__next.addEventListener('click', () => this.__go(this.selected + 1));
      this.__pips.addEventListener('change', event => {
        event.stopPropagation();
        this.__go(event.detail.selected);
      });
      this.__track.addEventListener('keydown', event => {
        // Arrows typed in a field on a slide belong to the field.
        if (event.target !== this.__track) return;
        const rtl = getComputedStyle(this).direction === 'rtl';
        const step = (NOVA_STEP[event.key] ?? 0) * (rtl ? -1 : 1);
        if (!step) return;
        event.preventDefault();
        this.__go(this.selected + step);
      });
      this.__bindMouseDrag();
      // Swipes scroll natively; read the page once the scrolling stops.
      this.__track.addEventListener('scroll', () => {
        clearTimeout(this.__settle);
        this.__settle = setTimeout(() => {
          if (this.__drag) return;
          this.__track.style.scrollSnapType = '';
          const width = this.__track.clientWidth;
          if (width) this.__go(Math.round(Math.abs(this.__track.scrollLeft) / width), { scroll: false });
        }, 120);
      });
    }

    // Touch and trackpads scroll natively, so only the mouse needs help.
    __bindMouseDrag() {
      const track = this.__track;
      let swallowClick = false;
      track.addEventListener('pointerdown', event => {
        swallowClick = false;
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        if (event.target.closest('button, a[href], input, textarea, select, label, [contenteditable], nova-slider')) return;
        this.__drag = { x: event.clientX, left: track.scrollLeft, moved: 0 };
      });
      track.addEventListener('pointermove', event => {
        if (!this.__drag) return;
        // The button was released outside before the drag captured the pointer.
        if (!(event.buttons & 1)) return end(event);
        this.__drag.moved = event.clientX - this.__drag.x;
        if (!swallowClick) {
          if (Math.abs(this.__drag.moved) < 5) return;
          swallowClick = true;
          track.setPointerCapture?.(event.pointerId);
          track.style.scrollSnapType = 'none';
        }
        track.scrollLeft = this.__drag.left - this.__drag.moved;
      });
      const end = event => {
        if (!this.__drag) return;
        const { moved } = this.__drag;
        this.__drag = null;
        if (!swallowClick) return;
        const rtl = getComputedStyle(this).direction === 'rtl';
        const far = event.type !== 'pointercancel' && Math.abs(moved) > track.clientWidth * 0.15;
        if (far) this.__go(this.selected + (moved < 0 ? 1 : -1) * (rtl ? -1 : 1), { scroll: false });
        this.__align('smooth');
        // Snapping returns once scrolling settles; this covers a drag that ends in place.
        clearTimeout(this.__settle);
        this.__settle = setTimeout(() => { track.style.scrollSnapType = ''; }, 500);
      };
      track.addEventListener('pointerup', end);
      track.addEventListener('pointercancel', end);
      track.addEventListener('dragstart', event => { if (this.__drag) event.preventDefault(); });
      track.addEventListener('click', event => {
        if (!swallowClick) return;
        swallowClick = false;
        event.preventDefault();
        event.stopPropagation();
      }, true);
    }

    __adopt() {
      for (const node of [...this.childNodes]) {
        if (node.nodeType === Node.ELEMENT_NODE && node !== this.__track && node !== this.__controls) this.__track.append(node);
      }
      this.render();
      this.__align('auto');
    }

    __go(index, { scroll = true } = {}) {
      const next = Math.min(this.__track.children.length - 1, Math.max(0, index));
      if (next < 0 || next === this.selected) return;
      this.__quiet = !scroll;
      this.selected = next;
      this.__quiet = false;
      novaEmit(this, 'change', { selected: next });
    }

    __align(behavior) {
      const slides = this.__track.children;
      const slide = slides[this.selected];
      if (!slide) return;
      this.__track.scrollTo?.({ left: slide.offsetLeft - slides[0].offsetLeft, behavior: novaMotionOk(this) ? behavior : 'auto' });
    }

    render() {
      const slides = [...this.__track.children];
      const clamped = Math.min(Math.max(0, Math.trunc(this.selected)), Math.max(0, slides.length - 1));
      if (slides.length && clamped !== this.selected) {
        this.selected = clamped;
        return;
      }
      // Off-screen slides must not be reachable by Tab or screen readers.
      slides.forEach((slide, i) => { slide.inert = i !== clamped; });
      this.__controls.hidden = slides.length < 2;
      this.__pips.setAttribute('count', slides.length);
      this.__pips.setAttribute('selected', clamped);
      // A focused button that becomes disabled would drop focus to the page.
      const focused = document.activeElement;
      this.__previous.disabled = clamped === 0;
      this.__next.disabled = clamped >= slides.length - 1;
      if ((focused === this.__previous && this.__previous.disabled) || (focused === this.__next && this.__next.disabled)) this.__track.focus();
      if (!this.__quiet) this.__align('smooth');
    }
  }

  // Keys that cannot round-trip through the "ctrl+shift+k" shortcut format.
  const NOVA_MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock'];

  class NovaHotkeyRecorder extends NovaSimple {
    static get observedAttributes() { return ['value', 'disabled', 'aria-label']; }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(value) { this.setAttribute('value', value); }

    setup() {
      this.__button = novaEl('button', { type: 'button' });
      this.__hint = novaEl('span', { class: 'nova-caption', role: 'status' });
      this.append(this.__button, this.__hint);
      this.__button.addEventListener('click', () => this.__record(!this.__recording));
      this.__button.addEventListener('blur', () => this.__record(false));
      this.__button.addEventListener('keydown', event => this.__onKey(event));
      // Space fires click on keyup, which would restart recording.
      this.__button.addEventListener('keyup', event => { if (this.__recording || event.key === ' ') event.preventDefault(); });
    }

    __record(on, hint = '') {
      this.__recording = on && !this.hasAttribute('disabled');
      this.__hint.textContent = this.__recording ? 'Esc cancels, Backspace clears' : hint;
      this.render();
    }

    __commit(value) {
      const changed = value !== this.value;
      this.value = value;
      this.__record(false);
      if (changed) novaEmit(this, 'change', { value });
    }

    __onKey(event) {
      if (!this.__recording) return;
      if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) return this.__record(false);
      // Nothing typed while recording may trigger the app's own shortcuts.
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || event.isComposing || NOVA_MODIFIER_KEYS.includes(event.key)) return;
      const mods = ['ctrl', 'meta', 'alt', 'shift'].filter(mod => event[`${mod}Key`]);
      if (!mods.length && event.key === 'Escape') return this.__record(false);
      if (!mods.length && (event.key === 'Backspace' || event.key === 'Delete')) return this.__commit('');
      if (event.key === '+' || event.key === ' ' || event.key === 'Dead' || event.key === 'Unidentified') {
        this.__hint.textContent = 'That key cannot be used';
        return;
      }
      if (!mods.some(mod => mod !== 'shift') && !/^F\d{1,2}$/.test(event.key)) {
        this.__hint.textContent = 'Add Ctrl, Alt or Meta';
        return;
      }
      this.__commit([...mods, event.key.length === 1 ? event.key.toLowerCase() : event.key].join('+'));
    }

    render() {
      let label = 'Not set';
      if (this.value) {
        try { label = formatNovaShortcut(this.value); }
        catch (error) {
          if (!(error instanceof TypeError)) throw error;
          label = 'Invalid shortcut';
        }
      }
      if (this.hasAttribute('disabled')) this.__recording = false;
      this.__button.textContent = this.__recording ? 'Press keys…' : label;
      this.__button.disabled = this.hasAttribute('disabled');
      this.__button.setAttribute('aria-pressed', String(Boolean(this.__recording)));
      this.__button.setAttribute('aria-label', `${this.getAttribute('aria-label') ?? 'Shortcut'}: ${this.__button.textContent}`);
    }
  }

  // "glyph name" pairs. Regenerate with `node tools/generate-emoji-data.mjs`.
  const NOVA_EMOJI = {
    // emoji-data:start
    "Smileys & Emotion": "😀 grinning face|😃 grinning face with big eyes|😄 grinning face with smiling eyes|😁 beaming face with smiling eyes|😆 grinning squinting face|😅 grinning face with sweat|🤣 rolling on the floor laughing|😂 face with tears of joy|🙂 slightly smiling face|🙃 upside-down face|🫠 melting face|😉 winking face|😊 smiling face with smiling eyes|😇 smiling face with halo|🥰 smiling face with hearts|😍 smiling face with heart-eyes|🤩 star-struck|😘 face blowing a kiss|😗 kissing face|☺️ smiling face|😚 kissing face with closed eyes|😙 kissing face with smiling eyes|🥲 smiling face with tear|😋 face savoring food|😛 face with tongue|😜 winking face with tongue|🤪 zany face|😝 squinting face with tongue|🤑 money-mouth face|🤗 smiling face with open hands|🤭 face with hand over mouth|🫢 face with open eyes and hand over mouth|🫣 face with peeking eye|🤫 shushing face|🤔 thinking face|🫡 saluting face|🤐 zipper-mouth face|🤨 face with raised eyebrow|😐 neutral face|😑 expressionless face|😶 face without mouth|🫥 dotted line face|😶‍🌫️ face in clouds|😏 smirking face|😒 unamused face|🙄 face with rolling eyes|😬 grimacing face|😮‍💨 face exhaling|🤥 lying face|🫨 shaking face|🙂‍↔️ head shaking horizontally|🙂‍↕️ head shaking vertically|😌 relieved face|😔 pensive face|😪 sleepy face|🤤 drooling face|😴 sleeping face|🫩 face with bags under eyes|😷 face with medical mask|🤒 face with thermometer|🤕 face with head-bandage|🤢 nauseated face|🤮 face vomiting|🤧 sneezing face|🥵 hot face|🥶 cold face|🥴 woozy face|😵 face with crossed-out eyes|😵‍💫 face with spiral eyes|🤯 exploding head|🤠 cowboy hat face|🥳 partying face|🥸 disguised face|😎 smiling face with sunglasses|🤓 nerd face|🧐 face with monocle|😕 confused face|🫤 face with diagonal mouth|😟 worried face|🙁 slightly frowning face|☹️ frowning face|😮 face with open mouth|😯 hushed face|😲 astonished face|😳 flushed face|🫪 distorted face|🥺 pleading face|🥹 face holding back tears|😦 frowning face with open mouth|😧 anguished face|😨 fearful face|😰 anxious face with sweat|😥 sad but relieved face|😢 crying face|😭 loudly crying face|😱 face screaming in fear|😖 confounded face|😣 persevering face|😞 disappointed face|😓 downcast face with sweat|😩 weary face|😫 tired face|🥱 yawning face|😤 face with steam from nose|😡 enraged face|😠 angry face|🤬 face with symbols on mouth|😈 smiling face with horns|👿 angry face with horns|💀 skull|☠️ skull and crossbones|💩 pile of poo|🤡 clown face|👹 ogre|👺 goblin|👻 ghost|👽 alien|👾 alien monster|🤖 robot|😺 grinning cat|😸 grinning cat with smiling eyes|😹 cat with tears of joy|😻 smiling cat with heart-eyes|😼 cat with wry smile|😽 kissing cat|🙀 weary cat|😿 crying cat|😾 pouting cat|🙈 see-no-evil monkey|🙉 hear-no-evil monkey|🙊 speak-no-evil monkey|💌 love letter|💘 heart with arrow|💝 heart with ribbon|💖 sparkling heart|💗 growing heart|💓 beating heart|💞 revolving hearts|💕 two hearts|💟 heart decoration|❣️ heart exclamation|💔 broken heart|❤️‍🔥 heart on fire|❤️‍🩹 mending heart|❤️ red heart|🩷 pink heart|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|🩵 light blue heart|💜 purple heart|🤎 brown heart|🖤 black heart|🩶 grey heart|🤍 white heart|💋 kiss mark|💯 hundred points|💢 anger symbol|🫯 fight cloud|💥 collision|💫 dizzy|💦 sweat droplets|💨 dashing away|🕳️ hole|💬 speech balloon|👁️‍🗨️ eye in speech bubble|🗨️ left speech bubble|🗯️ right anger bubble|💭 thought balloon|💤 ZZZ",
    "People & Body": "👋 waving hand|🤚 raised back of hand|🖐️ hand with fingers splayed|✋ raised hand|🖖 vulcan salute|🫱 rightwards hand|🫲 leftwards hand|🫳 palm down hand|🫴 palm up hand|🫷 leftwards pushing hand|🫸 rightwards pushing hand|👌 OK hand|🤌 pinched fingers|🤏 pinching hand|✌️ victory hand|🤞 crossed fingers|🫰 hand with index finger and thumb crossed|🤟 love-you gesture|🤘 sign of the horns|🤙 call me hand|👈 backhand index pointing left|👉 backhand index pointing right|👆 backhand index pointing up|🖕 middle finger|👇 backhand index pointing down|☝️ index pointing up|🫵 index pointing at the viewer|👍 thumbs up|👎 thumbs down|✊ raised fist|👊 oncoming fist|🤛 left-facing fist|🤜 right-facing fist|👏 clapping hands|🙌 raising hands|🫶 heart hands|👐 open hands|🤲 palms up together|🤝 handshake|🙏 folded hands|✍️ writing hand|💅 nail polish|🤳 selfie|💪 flexed biceps|🦾 mechanical arm|🦿 mechanical leg|🦵 leg|🦶 foot|👂 ear|🦻 ear with hearing aid|👃 nose|🧠 brain|🫀 anatomical heart|🫁 lungs|🦷 tooth|🦴 bone|👀 eyes|👁️ eye|👅 tongue|👄 mouth|🫦 biting lip|👶 baby|🧒 child|👦 boy|👧 girl|🧑 person|👱 person blond hair|👨 man|🧔 person beard|🧔‍♂️ man beard|🧔‍♀️ woman beard|👨‍🦰 man red hair|👨‍🦱 man curly hair|👨‍🦳 man white hair|👨‍🦲 man bald|👩 woman|👩‍🦰 woman red hair|🧑‍🦰 person red hair|👩‍🦱 woman curly hair|🧑‍🦱 person curly hair|👩‍🦳 woman white hair|🧑‍🦳 person white hair|👩‍🦲 woman bald|🧑‍🦲 person bald|👱‍♀️ woman blond hair|👱‍♂️ man blond hair|🧓 older person|👴 old man|👵 old woman|🙍 person frowning|🙍‍♂️ man frowning|🙍‍♀️ woman frowning|🙎 person pouting|🙎‍♂️ man pouting|🙎‍♀️ woman pouting|🙅 person gesturing NO|🙅‍♂️ man gesturing NO|🙅‍♀️ woman gesturing NO|🙆 person gesturing OK|🙆‍♂️ man gesturing OK|🙆‍♀️ woman gesturing OK|💁 person tipping hand|💁‍♂️ man tipping hand|💁‍♀️ woman tipping hand|🙋 person raising hand|🙋‍♂️ man raising hand|🙋‍♀️ woman raising hand|🧏 deaf person|🧏‍♂️ deaf man|🧏‍♀️ deaf woman|🙇 person bowing|🙇‍♂️ man bowing|🙇‍♀️ woman bowing|🤦 person facepalming|🤦‍♂️ man facepalming|🤦‍♀️ woman facepalming|🤷 person shrugging|🤷‍♂️ man shrugging|🤷‍♀️ woman shrugging|🧑‍⚕️ health worker|👨‍⚕️ man health worker|👩‍⚕️ woman health worker|🧑‍🎓 student|👨‍🎓 man student|👩‍🎓 woman student|🧑‍🏫 teacher|👨‍🏫 man teacher|👩‍🏫 woman teacher|🧑‍⚖️ judge|👨‍⚖️ man judge|👩‍⚖️ woman judge|🧑‍🌾 farmer|👨‍🌾 man farmer|👩‍🌾 woman farmer|🧑‍🍳 cook|👨‍🍳 man cook|👩‍🍳 woman cook|🧑‍🔧 mechanic|👨‍🔧 man mechanic|👩‍🔧 woman mechanic|🧑‍🏭 factory worker|👨‍🏭 man factory worker|👩‍🏭 woman factory worker|🧑‍💼 office worker|👨‍💼 man office worker|👩‍💼 woman office worker|🧑‍🔬 scientist|👨‍🔬 man scientist|👩‍🔬 woman scientist|🧑‍💻 technologist|👨‍💻 man technologist|👩‍💻 woman technologist|🧑‍🎤 singer|👨‍🎤 man singer|👩‍🎤 woman singer|🧑‍🎨 artist|👨‍🎨 man artist|👩‍🎨 woman artist|🧑‍✈️ pilot|👨‍✈️ man pilot|👩‍✈️ woman pilot|🧑‍🚀 astronaut|👨‍🚀 man astronaut|👩‍🚀 woman astronaut|🧑‍🚒 firefighter|👨‍🚒 man firefighter|👩‍🚒 woman firefighter|👮 police officer|👮‍♂️ man police officer|👮‍♀️ woman police officer|🕵️ detective|🕵️‍♂️ man detective|🕵️‍♀️ woman detective|💂 guard|💂‍♂️ man guard|💂‍♀️ woman guard|🥷 ninja|👷 construction worker|👷‍♂️ man construction worker|👷‍♀️ woman construction worker|🫅 person with crown|🤴 prince|👸 princess|👳 person wearing turban|👳‍♂️ man wearing turban|👳‍♀️ woman wearing turban|👲 person with skullcap|🧕 woman with headscarf|🤵 person in tuxedo|🤵‍♂️ man in tuxedo|🤵‍♀️ woman in tuxedo|👰 person with veil|👰‍♂️ man with veil|👰‍♀️ woman with veil|🤰 pregnant woman|🫃 pregnant man|🫄 pregnant person|🤱 breast-feeding|👩‍🍼 woman feeding baby|👨‍🍼 man feeding baby|🧑‍🍼 person feeding baby|👼 baby angel|🎅 Santa Claus|🤶 Mrs. Claus|🧑‍🎄 Mx Claus|🦸 superhero|🦸‍♂️ man superhero|🦸‍♀️ woman superhero|🦹 supervillain|🦹‍♂️ man supervillain|🦹‍♀️ woman supervillain|🧙 mage|🧙‍♂️ man mage|🧙‍♀️ woman mage|🧚 fairy|🧚‍♂️ man fairy|🧚‍♀️ woman fairy|🧛 vampire|🧛‍♂️ man vampire|🧛‍♀️ woman vampire|🧜 merperson|🧜‍♂️ merman|🧜‍♀️ mermaid|🧝 elf|🧝‍♂️ man elf|🧝‍♀️ woman elf|🧞 genie|🧞‍♂️ man genie|🧞‍♀️ woman genie|🧟 zombie|🧟‍♂️ man zombie|🧟‍♀️ woman zombie|🧌 troll|🫈 hairy creature|💆 person getting massage|💆‍♂️ man getting massage|💆‍♀️ woman getting massage|💇 person getting haircut|💇‍♂️ man getting haircut|💇‍♀️ woman getting haircut|🚶 person walking|🚶‍♂️ man walking|🚶‍♀️ woman walking|🚶‍➡️ person walking facing right|🚶‍♀️‍➡️ woman walking facing right|🚶‍♂️‍➡️ man walking facing right|🧍 person standing|🧍‍♂️ man standing|🧍‍♀️ woman standing|🧎 person kneeling|🧎‍♂️ man kneeling|🧎‍♀️ woman kneeling|🧎‍➡️ person kneeling facing right|🧎‍♀️‍➡️ woman kneeling facing right|🧎‍♂️‍➡️ man kneeling facing right|🧑‍🦯 person with white cane|🧑‍🦯‍➡️ person with white cane facing right|👨‍🦯 man with white cane|👨‍🦯‍➡️ man with white cane facing right|👩‍🦯 woman with white cane|👩‍🦯‍➡️ woman with white cane facing right|🧑‍🦼 person in motorized wheelchair|🧑‍🦼‍➡️ person in motorized wheelchair facing right|👨‍🦼 man in motorized wheelchair|👨‍🦼‍➡️ man in motorized wheelchair facing right|👩‍🦼 woman in motorized wheelchair|👩‍🦼‍➡️ woman in motorized wheelchair facing right|🧑‍🦽 person in manual wheelchair|🧑‍🦽‍➡️ person in manual wheelchair facing right|👨‍🦽 man in manual wheelchair|👨‍🦽‍➡️ man in manual wheelchair facing right|👩‍🦽 woman in manual wheelchair|👩‍🦽‍➡️ woman in manual wheelchair facing right|🏃 person running|🏃‍♂️ man running|🏃‍♀️ woman running|🏃‍➡️ person running facing right|🏃‍♀️‍➡️ woman running facing right|🏃‍♂️‍➡️ man running facing right|🧑‍🩰 ballet dancer|💃 woman dancing|🕺 man dancing|🕴️ person in suit levitating|👯 people with bunny ears|👯‍♂️ men with bunny ears|👯‍♀️ women with bunny ears|🧖 person in steamy room|🧖‍♂️ man in steamy room|🧖‍♀️ woman in steamy room|🧗 person climbing|🧗‍♂️ man climbing|🧗‍♀️ woman climbing|🤺 person fencing|🏇 horse racing|⛷️ skier|🏂 snowboarder|🏌️ person golfing|🏌️‍♂️ man golfing|🏌️‍♀️ woman golfing|🏄 person surfing|🏄‍♂️ man surfing|🏄‍♀️ woman surfing|🚣 person rowing boat|🚣‍♂️ man rowing boat|🚣‍♀️ woman rowing boat|🏊 person swimming|🏊‍♂️ man swimming|🏊‍♀️ woman swimming|⛹️ person bouncing ball|⛹️‍♂️ man bouncing ball|⛹️‍♀️ woman bouncing ball|🏋️ person lifting weights|🏋️‍♂️ man lifting weights|🏋️‍♀️ woman lifting weights|🚴 person biking|🚴‍♂️ man biking|🚴‍♀️ woman biking|🚵 person mountain biking|🚵‍♂️ man mountain biking|🚵‍♀️ woman mountain biking|🤸 person cartwheeling|🤸‍♂️ man cartwheeling|🤸‍♀️ woman cartwheeling|🤼 people wrestling|🤼‍♂️ men wrestling|🤼‍♀️ women wrestling|🤽 person playing water polo|🤽‍♂️ man playing water polo|🤽‍♀️ woman playing water polo|🤾 person playing handball|🤾‍♂️ man playing handball|🤾‍♀️ woman playing handball|🤹 person juggling|🤹‍♂️ man juggling|🤹‍♀️ woman juggling|🧘 person in lotus position|🧘‍♂️ man in lotus position|🧘‍♀️ woman in lotus position|🛀 person taking bath|🛌 person in bed|🧑‍🤝‍🧑 people holding hands|👭 women holding hands|👫 woman and man holding hands|👬 men holding hands|💏 kiss|👩‍❤️‍💋‍👨 kiss woman, man|👨‍❤️‍💋‍👨 kiss man, man|👩‍❤️‍💋‍👩 kiss woman, woman|💑 couple with heart|👩‍❤️‍👨 couple with heart woman, man|👨‍❤️‍👨 couple with heart man, man|👩‍❤️‍👩 couple with heart woman, woman|👨‍👩‍👦 family man, woman, boy|👨‍👩‍👧 family man, woman, girl|👨‍👩‍👧‍👦 family man, woman, girl, boy|👨‍👩‍👦‍👦 family man, woman, boy, boy|👨‍👩‍👧‍👧 family man, woman, girl, girl|👨‍👨‍👦 family man, man, boy|👨‍👨‍👧 family man, man, girl|👨‍👨‍👧‍👦 family man, man, girl, boy|👨‍👨‍👦‍👦 family man, man, boy, boy|👨‍👨‍👧‍👧 family man, man, girl, girl|👩‍👩‍👦 family woman, woman, boy|👩‍👩‍👧 family woman, woman, girl|👩‍👩‍👧‍👦 family woman, woman, girl, boy|👩‍👩‍👦‍👦 family woman, woman, boy, boy|👩‍👩‍👧‍👧 family woman, woman, girl, girl|👨‍👦 family man, boy|👨‍👦‍👦 family man, boy, boy|👨‍👧 family man, girl|👨‍👧‍👦 family man, girl, boy|👨‍👧‍👧 family man, girl, girl|👩‍👦 family woman, boy|👩‍👦‍👦 family woman, boy, boy|👩‍👧 family woman, girl|👩‍👧‍👦 family woman, girl, boy|👩‍👧‍👧 family woman, girl, girl|🗣️ speaking head|👤 bust in silhouette|👥 busts in silhouette|🫂 people hugging|👪 family|🧑‍🧑‍🧒 family adult, adult, child|🧑‍🧑‍🧒‍🧒 family adult, adult, child, child|🧑‍🧒 family adult, child|🧑‍🧒‍🧒 family adult, child, child|👣 footprints|🫆 fingerprint",
    "Animals & Nature": "🐵 monkey face|🐒 monkey|🦍 gorilla|🦧 orangutan|🐶 dog face|🐕 dog|🦮 guide dog|🐕‍🦺 service dog|🐩 poodle|🐺 wolf|🦊 fox|🦝 raccoon|🐱 cat face|🐈 cat|🐈‍⬛ black cat|🦁 lion|🐯 tiger face|🐅 tiger|🐆 leopard|🐴 horse face|🫎 moose|🫏 donkey|🐎 horse|🦄 unicorn|🦓 zebra|🦌 deer|🦬 bison|🐮 cow face|🐂 ox|🐃 water buffalo|🐄 cow|🐷 pig face|🐖 pig|🐗 boar|🐽 pig nose|🐏 ram|🐑 ewe|🐐 goat|🐪 camel|🐫 two-hump camel|🦙 llama|🦒 giraffe|🐘 elephant|🦣 mammoth|🦏 rhinoceros|🦛 hippopotamus|🐭 mouse face|🐁 mouse|🐀 rat|🐹 hamster|🐰 rabbit face|🐇 rabbit|🐿️ chipmunk|🦫 beaver|🦔 hedgehog|🦇 bat|🐻 bear|🐻‍❄️ polar bear|🐨 koala|🐼 panda|🦥 sloth|🦦 otter|🦨 skunk|🦘 kangaroo|🦡 badger|🐾 paw prints|🦃 turkey|🐔 chicken|🐓 rooster|🐣 hatching chick|🐤 baby chick|🐥 front-facing baby chick|🐦 bird|🐧 penguin|🕊️ dove|🦅 eagle|🦆 duck|🦢 swan|🦉 owl|🦤 dodo|🪶 feather|🦩 flamingo|🦚 peacock|🦜 parrot|🪽 wing|🐦‍⬛ black bird|🪿 goose|🐦‍🔥 phoenix|🐸 frog|🐊 crocodile|🐢 turtle|🦎 lizard|🐍 snake|🐲 dragon face|🐉 dragon|🦕 sauropod|🦖 T-Rex|🐳 spouting whale|🐋 whale|🐬 dolphin|🫍 orca|🦭 seal|🐟 fish|🐠 tropical fish|🐡 blowfish|🦈 shark|🐙 octopus|🐚 spiral shell|🪸 coral|🪼 jellyfish|🦀 crab|🦞 lobster|🦐 shrimp|🦑 squid|🦪 oyster|🐌 snail|🦋 butterfly|🐛 bug|🐜 ant|🐝 honeybee|🪲 beetle|🐞 lady beetle|🦗 cricket|🪳 cockroach|🕷️ spider|🕸️ spider web|🦂 scorpion|🦟 mosquito|🪰 fly|🪱 worm|🦠 microbe|💐 bouquet|🌸 cherry blossom|💮 white flower|🪷 lotus|🏵️ rosette|🌹 rose|🥀 wilted flower|🌺 hibiscus|🌻 sunflower|🌼 blossom|🌷 tulip|🪻 hyacinth|🌱 seedling|🪴 potted plant|🌲 evergreen tree|🌳 deciduous tree|🌴 palm tree|🌵 cactus|🌾 sheaf of rice|🌿 herb|☘️ shamrock|🍀 four leaf clover|🍁 maple leaf|🍂 fallen leaf|🍃 leaf fluttering in wind|🪹 empty nest|🪺 nest with eggs|🍄 mushroom|🪾 leafless tree",
    "Food & Drink": "🍇 grapes|🍈 melon|🍉 watermelon|🍊 tangerine|🍋 lemon|🍋‍🟩 lime|🍌 banana|🍍 pineapple|🥭 mango|🍎 red apple|🍏 green apple|🍐 pear|🍑 peach|🍒 cherries|🍓 strawberry|🫐 blueberries|🥝 kiwi fruit|🍅 tomato|🫒 olive|🥥 coconut|🥑 avocado|🍆 eggplant|🥔 potato|🥕 carrot|🌽 ear of corn|🌶️ hot pepper|🫑 bell pepper|🥒 cucumber|🥬 leafy green|🥦 broccoli|🧄 garlic|🧅 onion|🥜 peanuts|🫘 beans|🌰 chestnut|🫚 ginger root|🫛 pea pod|🍄‍🟫 brown mushroom|🫜 root vegetable|🍞 bread|🥐 croissant|🥖 baguette bread|🫓 flatbread|🥨 pretzel|🥯 bagel|🥞 pancakes|🧇 waffle|🧀 cheese wedge|🍖 meat on bone|🍗 poultry leg|🥩 cut of meat|🥓 bacon|🍔 hamburger|🍟 french fries|🍕 pizza|🌭 hot dog|🥪 sandwich|🌮 taco|🌯 burrito|🫔 tamale|🥙 stuffed flatbread|🧆 falafel|🥚 egg|🍳 cooking|🥘 shallow pan of food|🍲 pot of food|🫕 fondue|🥣 bowl with spoon|🥗 green salad|🍿 popcorn|🧈 butter|🧂 salt|🥫 canned food|🍱 bento box|🍘 rice cracker|🍙 rice ball|🍚 cooked rice|🍛 curry rice|🍜 steaming bowl|🍝 spaghetti|🍠 roasted sweet potato|🍢 oden|🍣 sushi|🍤 fried shrimp|🍥 fish cake with swirl|🥮 moon cake|🍡 dango|🥟 dumpling|🥠 fortune cookie|🥡 takeout box|🍦 soft ice cream|🍧 shaved ice|🍨 ice cream|🍩 doughnut|🍪 cookie|🎂 birthday cake|🍰 shortcake|🧁 cupcake|🥧 pie|🍫 chocolate bar|🍬 candy|🍭 lollipop|🍮 custard|🍯 honey pot|🍼 baby bottle|🥛 glass of milk|☕ hot beverage|🫖 teapot|🍵 teacup without handle|🍶 sake|🍾 bottle with popping cork|🍷 wine glass|🍸 cocktail glass|🍹 tropical drink|🍺 beer mug|🍻 clinking beer mugs|🥂 clinking glasses|🥃 tumbler glass|🫗 pouring liquid|🥤 cup with straw|🧋 bubble tea|🧃 beverage box|🧉 mate|🧊 ice|🥢 chopsticks|🍽️ fork and knife with plate|🍴 fork and knife|🥄 spoon|🔪 kitchen knife|🫙 jar|🏺 amphora",
    "Travel & Places": "🌍 globe showing Europe-Africa|🌎 globe showing Americas|🌏 globe showing Asia-Australia|🌐 globe with meridians|🗺️ world map|🗾 map of Japan|🧭 compass|🏔️ snow-capped mountain|⛰️ mountain|🛘 landslide|🌋 volcano|🗻 mount fuji|🏕️ camping|🏖️ beach with umbrella|🏜️ desert|🏝️ desert island|🏞️ national park|🏟️ stadium|🏛️ classical building|🏗️ building construction|🧱 brick|🪨 rock|🪵 wood|🛖 hut|🏘️ houses|🏚️ derelict house|🏠 house|🏡 house with garden|🏢 office building|🏣 Japanese post office|🏤 post office|🏥 hospital|🏦 bank|🏨 hotel|🏩 love hotel|🏪 convenience store|🏫 school|🏬 department store|🏭 factory|🏯 Japanese castle|🏰 castle|💒 wedding|🗼 Tokyo tower|🗽 Statue of Liberty|⛪ church|🕌 mosque|🛕 hindu temple|🕍 synagogue|⛩️ shinto shrine|🕋 kaaba|⛲ fountain|⛺ tent|🌁 foggy|🌃 night with stars|🏙️ cityscape|🌄 sunrise over mountains|🌅 sunrise|🌆 cityscape at dusk|🌇 sunset|🌉 bridge at night|♨️ hot springs|🎠 carousel horse|🛝 playground slide|🎡 ferris wheel|🎢 roller coaster|💈 barber pole|🎪 circus tent|🚂 locomotive|🚃 railway car|🚄 high-speed train|🚅 bullet train|🚆 train|🚇 metro|🚈 light rail|🚉 station|🚊 tram|🚝 monorail|🚞 mountain railway|🚋 tram car|🚌 bus|🚍 oncoming bus|🚎 trolleybus|🚐 minibus|🚑 ambulance|🚒 fire engine|🚓 police car|🚔 oncoming police car|🚕 taxi|🚖 oncoming taxi|🚗 automobile|🚘 oncoming automobile|🚙 sport utility vehicle|🛻 pickup truck|🚚 delivery truck|🚛 articulated lorry|🚜 tractor|🏎️ racing car|🏍️ motorcycle|🛵 motor scooter|🦽 manual wheelchair|🦼 motorized wheelchair|🛺 auto rickshaw|🚲 bicycle|🛴 kick scooter|🛹 skateboard|🛼 roller skate|🚏 bus stop|🛣️ motorway|🛤️ railway track|🛢️ oil drum|⛽ fuel pump|🛞 wheel|🚨 police car light|🚥 horizontal traffic light|🚦 vertical traffic light|🛑 stop sign|🚧 construction|⚓ anchor|🛟 ring buoy|⛵ sailboat|🛶 canoe|🚤 speedboat|🛳️ passenger ship|⛴️ ferry|🛥️ motor boat|🚢 ship|✈️ airplane|🛩️ small airplane|🛫 airplane departure|🛬 airplane arrival|🪂 parachute|💺 seat|🚁 helicopter|🚟 suspension railway|🚠 mountain cableway|🚡 aerial tramway|🛰️ satellite|🚀 rocket|🛸 flying saucer|🛎️ bellhop bell|🧳 luggage|⌛ hourglass done|⏳ hourglass not done|⌚ watch|⏰ alarm clock|⏱️ stopwatch|⏲️ timer clock|🕰️ mantelpiece clock|🕛 twelve o’clock|🕧 twelve-thirty|🕐 one o’clock|🕜 one-thirty|🕑 two o’clock|🕝 two-thirty|🕒 three o’clock|🕞 three-thirty|🕓 four o’clock|🕟 four-thirty|🕔 five o’clock|🕠 five-thirty|🕕 six o’clock|🕡 six-thirty|🕖 seven o’clock|🕢 seven-thirty|🕗 eight o’clock|🕣 eight-thirty|🕘 nine o’clock|🕤 nine-thirty|🕙 ten o’clock|🕥 ten-thirty|🕚 eleven o’clock|🕦 eleven-thirty|🌑 new moon|🌒 waxing crescent moon|🌓 first quarter moon|🌔 waxing gibbous moon|🌕 full moon|🌖 waning gibbous moon|🌗 last quarter moon|🌘 waning crescent moon|🌙 crescent moon|🌚 new moon face|🌛 first quarter moon face|🌜 last quarter moon face|🌡️ thermometer|☀️ sun|🌝 full moon face|🌞 sun with face|🪐 ringed planet|⭐ star|🌟 glowing star|🌠 shooting star|🌌 milky way|☁️ cloud|⛅ sun behind cloud|⛈️ cloud with lightning and rain|🌤️ sun behind small cloud|🌥️ sun behind large cloud|🌦️ sun behind rain cloud|🌧️ cloud with rain|🌨️ cloud with snow|🌩️ cloud with lightning|🌪️ tornado|🌫️ fog|🌬️ wind face|🌀 cyclone|🌈 rainbow|🌂 closed umbrella|☂️ umbrella|☔ umbrella with rain drops|⛱️ umbrella on ground|⚡ high voltage|❄️ snowflake|☃️ snowman|⛄ snowman without snow|☄️ comet|🔥 fire|💧 droplet|🌊 water wave",
    "Activities": "🎃 jack-o-lantern|🎄 Christmas tree|🎆 fireworks|🎇 sparkler|🧨 firecracker|✨ sparkles|🎈 balloon|🎉 party popper|🎊 confetti ball|🎋 tanabata tree|🎍 pine decoration|🎎 Japanese dolls|🎏 carp streamer|🎐 wind chime|🎑 moon viewing ceremony|🧧 red envelope|🎀 ribbon|🎁 wrapped gift|🎗️ reminder ribbon|🎟️ admission tickets|🎫 ticket|🎖️ military medal|🏆 trophy|🏅 sports medal|🥇 1st place medal|🥈 2nd place medal|🥉 3rd place medal|⚽ soccer ball|⚾ baseball|🥎 softball|🏀 basketball|🏐 volleyball|🏈 american football|🏉 rugby football|🎾 tennis|🥏 flying disc|🎳 bowling|🏏 cricket game|🏑 field hockey|🏒 ice hockey|🥍 lacrosse|🏓 ping pong|🏸 badminton|🥊 boxing glove|🥋 martial arts uniform|🥅 goal net|⛳ flag in hole|⛸️ ice skate|🎣 fishing pole|🤿 diving mask|🎽 running shirt|🎿 skis|🛷 sled|🥌 curling stone|🎯 bullseye|🪀 yo-yo|🪁 kite|🔫 water pistol|🎱 pool 8 ball|🔮 crystal ball|🪄 magic wand|🎮 video game|🕹️ joystick|🎰 slot machine|🎲 game die|🧩 puzzle piece|🧸 teddy bear|🪅 piñata|🪩 mirror ball|🪆 nesting dolls|♠️ spade suit|♥️ heart suit|♦️ diamond suit|♣️ club suit|♟️ chess pawn|🃏 joker|🀄 mahjong red dragon|🎴 flower playing cards|🎭 performing arts|🖼️ framed picture|🎨 artist palette|🧵 thread|🪡 sewing needle|🧶 yarn|🪢 knot",
    "Objects": "👓 glasses|🕶️ sunglasses|🥽 goggles|🥼 lab coat|🦺 safety vest|👔 necktie|👕 t-shirt|👖 jeans|🧣 scarf|🧤 gloves|🧥 coat|🧦 socks|👗 dress|👘 kimono|🥻 sari|🩱 one-piece swimsuit|🩲 briefs|🩳 shorts|👙 bikini|👚 woman’s clothes|🪭 folding hand fan|👛 purse|👜 handbag|👝 clutch bag|🛍️ shopping bags|🎒 backpack|🩴 thong sandal|👞 man’s shoe|👟 running shoe|🥾 hiking boot|🥿 flat shoe|👠 high-heeled shoe|👡 woman’s sandal|🩰 ballet shoes|👢 woman’s boot|🪮 hair pick|👑 crown|👒 woman’s hat|🎩 top hat|🎓 graduation cap|🧢 billed cap|🪖 military helmet|⛑️ rescue worker’s helmet|📿 prayer beads|💄 lipstick|💍 ring|💎 gem stone|🔇 muted speaker|🔈 speaker low volume|🔉 speaker medium volume|🔊 speaker high volume|📢 loudspeaker|📣 megaphone|📯 postal horn|🔔 bell|🔕 bell with slash|🎼 musical score|🎵 musical note|🎶 musical notes|🎙️ studio microphone|🎚️ level slider|🎛️ control knobs|🎤 microphone|🎧 headphone|📻 radio|🎷 saxophone|🎺 trumpet|🪊 trombone|🪗 accordion|🎸 guitar|🎹 musical keyboard|🎻 violin|🪕 banjo|🥁 drum|🪘 long drum|🪇 maracas|🪈 flute|🪉 harp|📱 mobile phone|📲 mobile phone with arrow|☎️ telephone|📞 telephone receiver|📟 pager|📠 fax machine|🔋 battery|🪫 low battery|🔌 electric plug|💻 laptop|🖥️ desktop computer|🖨️ printer|⌨️ keyboard|🖱️ computer mouse|🖲️ trackball|💽 computer disk|💾 floppy disk|💿 optical disk|📀 dvd|🧮 abacus|🎥 movie camera|🎞️ film frames|📽️ film projector|🎬 clapper board|📺 television|📷 camera|📸 camera with flash|📹 video camera|📼 videocassette|🔍 magnifying glass tilted left|🔎 magnifying glass tilted right|🕯️ candle|💡 light bulb|🔦 flashlight|🏮 red paper lantern|🪔 diya lamp|📔 notebook with decorative cover|📕 closed book|📖 open book|📗 green book|📘 blue book|📙 orange book|📚 books|📓 notebook|📒 ledger|📃 page with curl|📜 scroll|📄 page facing up|📰 newspaper|🗞️ rolled-up newspaper|📑 bookmark tabs|🔖 bookmark|🏷️ label|🪙 coin|💰 money bag|🪎 treasure chest|💴 yen banknote|💵 dollar banknote|💶 euro banknote|💷 pound banknote|💸 money with wings|💳 credit card|🧾 receipt|💹 chart increasing with yen|✉️ envelope|📧 e-mail|📨 incoming envelope|📩 envelope with arrow|📤 outbox tray|📥 inbox tray|📦 package|📫 closed mailbox with raised flag|📪 closed mailbox with lowered flag|📬 open mailbox with raised flag|📭 open mailbox with lowered flag|📮 postbox|🗳️ ballot box with ballot|✏️ pencil|✒️ black nib|🖋️ fountain pen|🖊️ pen|🖌️ paintbrush|🖍️ crayon|📝 memo|💼 briefcase|📁 file folder|📂 open file folder|🗂️ card index dividers|📅 calendar|📆 tear-off calendar|🗒️ spiral notepad|🗓️ spiral calendar|📇 card index|📈 chart increasing|📉 chart decreasing|📊 bar chart|📋 clipboard|📌 pushpin|📍 round pushpin|📎 paperclip|🖇️ linked paperclips|📏 straight ruler|📐 triangular ruler|✂️ scissors|🗃️ card file box|🗄️ file cabinet|🗑️ wastebasket|🔒 locked|🔓 unlocked|🔏 locked with pen|🔐 locked with key|🔑 key|🗝️ old key|🔨 hammer|🪓 axe|⛏️ pick|⚒️ hammer and pick|🛠️ hammer and wrench|🗡️ dagger|⚔️ crossed swords|💣 bomb|🪃 boomerang|🏹 bow and arrow|🛡️ shield|🪚 carpentry saw|🔧 wrench|🪛 screwdriver|🔩 nut and bolt|⚙️ gear|🗜️ clamp|⚖️ balance scale|🦯 white cane|🔗 link|⛓️‍💥 broken chain|⛓️ chains|🪝 hook|🧰 toolbox|🧲 magnet|🪜 ladder|🪏 shovel|⚗️ alembic|🧪 test tube|🧫 petri dish|🧬 dna|🔬 microscope|🔭 telescope|📡 satellite antenna|💉 syringe|🩸 drop of blood|💊 pill|🩹 adhesive bandage|🩼 crutch|🩺 stethoscope|🩻 x-ray|🚪 door|🛗 elevator|🪞 mirror|🪟 window|🛏️ bed|🛋️ couch and lamp|🪑 chair|🚽 toilet|🪠 plunger|🚿 shower|🛁 bathtub|🪤 mouse trap|🪒 razor|🧴 lotion bottle|🧷 safety pin|🧹 broom|🧺 basket|🧻 roll of paper|🪣 bucket|🧼 soap|🫧 bubbles|🪥 toothbrush|🧽 sponge|🧯 fire extinguisher|🛒 shopping cart|🚬 cigarette|⚰️ coffin|🪦 headstone|⚱️ funeral urn|🧿 nazar amulet|🪬 hamsa|🗿 moai|🪧 placard|🪪 identification card",
    "Symbols": "🏧 ATM sign|🚮 litter in bin sign|🚰 potable water|♿ wheelchair symbol|🚹 men’s room|🚺 women’s room|🚻 restroom|🚼 baby symbol|🚾 water closet|🛂 passport control|🛃 customs|🛄 baggage claim|🛅 left luggage|⚠️ warning|🚸 children crossing|⛔ no entry|🚫 prohibited|🚳 no bicycles|🚭 no smoking|🚯 no littering|🚱 non-potable water|🚷 no pedestrians|📵 no mobile phones|🔞 no one under eighteen|☢️ radioactive|☣️ biohazard|⬆️ up arrow|↗️ up-right arrow|➡️ right arrow|↘️ down-right arrow|⬇️ down arrow|↙️ down-left arrow|⬅️ left arrow|↖️ up-left arrow|↕️ up-down arrow|↔️ left-right arrow|↩️ right arrow curving left|↪️ left arrow curving right|⤴️ right arrow curving up|⤵️ right arrow curving down|🔃 clockwise vertical arrows|🔄 counterclockwise arrows button|🔙 BACK arrow|🔚 END arrow|🔛 ON! arrow|🔜 SOON arrow|🔝 TOP arrow|🛐 place of worship|⚛️ atom symbol|🕉️ om|✡️ star of David|☸️ wheel of dharma|☯️ yin yang|✝️ latin cross|☦️ orthodox cross|☪️ star and crescent|☮️ peace symbol|🕎 menorah|🔯 dotted six-pointed star|🪯 khanda|♈ Aries|♉ Taurus|♊ Gemini|♋ Cancer|♌ Leo|♍ Virgo|♎ Libra|♏ Scorpio|♐ Sagittarius|♑ Capricorn|♒ Aquarius|♓ Pisces|⛎ Ophiuchus|🔀 shuffle tracks button|🔁 repeat button|🔂 repeat single button|▶️ play button|⏩ fast-forward button|⏭️ next track button|⏯️ play or pause button|◀️ reverse button|⏪ fast reverse button|⏮️ last track button|🔼 upwards button|⏫ fast up button|🔽 downwards button|⏬ fast down button|⏸️ pause button|⏹️ stop button|⏺️ record button|⏏️ eject button|🎦 cinema|🔅 dim button|🔆 bright button|📶 antenna bars|🛜 wireless|📳 vibration mode|📴 mobile phone off|♀️ female sign|♂️ male sign|⚧️ transgender symbol|✖️ multiply|➕ plus|➖ minus|➗ divide|🟰 heavy equals sign|♾️ infinity|‼️ double exclamation mark|⁉️ exclamation question mark|❓ red question mark|❔ white question mark|❕ white exclamation mark|❗ red exclamation mark|〰️ wavy dash|💱 currency exchange|💲 heavy dollar sign|⚕️ medical symbol|♻️ recycling symbol|⚜️ fleur-de-lis|🔱 trident emblem|📛 name badge|🔰 Japanese symbol for beginner|⭕ hollow red circle|✅ check mark button|☑️ check box with check|✔️ check mark|❌ cross mark|❎ cross mark button|➰ curly loop|➿ double curly loop|〽️ part alternation mark|✳️ eight-spoked asterisk|✴️ eight-pointed star|❇️ sparkle|©️ copyright|®️ registered|™️ trade mark|🫟 splatter|#️⃣ keycap #|*️⃣ keycap *|0️⃣ keycap 0|1️⃣ keycap 1|2️⃣ keycap 2|3️⃣ keycap 3|4️⃣ keycap 4|5️⃣ keycap 5|6️⃣ keycap 6|7️⃣ keycap 7|8️⃣ keycap 8|9️⃣ keycap 9|🔟 keycap 10|🔠 input latin uppercase|🔡 input latin lowercase|🔢 input numbers|🔣 input symbols|🔤 input latin letters|🅰️ A button (blood type)|🆎 AB button (blood type)|🅱️ B button (blood type)|🆑 CL button|🆒 COOL button|🆓 FREE button|ℹ️ information|🆔 ID button|Ⓜ️ circled M|🆕 NEW button|🆖 NG button|🅾️ O button (blood type)|🆗 OK button|🅿️ P button|🆘 SOS button|🆙 UP! button|🆚 VS button|🈁 Japanese “here” button|🈂️ Japanese “service charge” button|🈷️ Japanese “monthly amount” button|🈶 Japanese “not free of charge” button|🈯 Japanese “reserved” button|🉐 Japanese “bargain” button|🈹 Japanese “discount” button|🈚 Japanese “free of charge” button|🈲 Japanese “prohibited” button|🉑 Japanese “acceptable” button|🈸 Japanese “application” button|🈴 Japanese “passing grade” button|🈳 Japanese “vacancy” button|㊗️ Japanese “congratulations” button|㊙️ Japanese “secret” button|🈺 Japanese “open for business” button|🈵 Japanese “no vacancy” button|🔴 red circle|🟠 orange circle|🟡 yellow circle|🟢 green circle|🔵 blue circle|🟣 purple circle|🟤 brown circle|⚫ black circle|⚪ white circle|🟥 red square|🟧 orange square|🟨 yellow square|🟩 green square|🟦 blue square|🟪 purple square|🟫 brown square|⬛ black large square|⬜ white large square|◼️ black medium square|◻️ white medium square|◾ black medium-small square|◽ white medium-small square|▪️ black small square|▫️ white small square|🔶 large orange diamond|🔷 large blue diamond|🔸 small orange diamond|🔹 small blue diamond|🔺 red triangle pointed up|🔻 red triangle pointed down|💠 diamond with a dot|🔘 radio button|🔳 white square button|🔲 black square button",
    "Flags": "🏁 chequered flag|🚩 triangular flag|🎌 crossed flags|🏴 black flag|🏳️ white flag|🏳️‍🌈 rainbow flag|🏳️‍⚧️ transgender flag|🏴‍☠️ pirate flag|🇦🇨 flag Ascension Island|🇦🇩 flag Andorra|🇦🇪 flag United Arab Emirates|🇦🇫 flag Afghanistan|🇦🇬 flag Antigua & Barbuda|🇦🇮 flag Anguilla|🇦🇱 flag Albania|🇦🇲 flag Armenia|🇦🇴 flag Angola|🇦🇶 flag Antarctica|🇦🇷 flag Argentina|🇦🇸 flag American Samoa|🇦🇹 flag Austria|🇦🇺 flag Australia|🇦🇼 flag Aruba|🇦🇽 flag Åland Islands|🇦🇿 flag Azerbaijan|🇧🇦 flag Bosnia & Herzegovina|🇧🇧 flag Barbados|🇧🇩 flag Bangladesh|🇧🇪 flag Belgium|🇧🇫 flag Burkina Faso|🇧🇬 flag Bulgaria|🇧🇭 flag Bahrain|🇧🇮 flag Burundi|🇧🇯 flag Benin|🇧🇱 flag St. Barthélemy|🇧🇲 flag Bermuda|🇧🇳 flag Brunei|🇧🇴 flag Bolivia|🇧🇶 flag Caribbean Netherlands|🇧🇷 flag Brazil|🇧🇸 flag Bahamas|🇧🇹 flag Bhutan|🇧🇻 flag Bouvet Island|🇧🇼 flag Botswana|🇧🇾 flag Belarus|🇧🇿 flag Belize|🇨🇦 flag Canada|🇨🇨 flag Cocos (Keeling) Islands|🇨🇩 flag Congo - Kinshasa|🇨🇫 flag Central African Republic|🇨🇬 flag Congo - Brazzaville|🇨🇭 flag Switzerland|🇨🇮 flag Côte d’Ivoire|🇨🇰 flag Cook Islands|🇨🇱 flag Chile|🇨🇲 flag Cameroon|🇨🇳 flag China|🇨🇴 flag Colombia|🇨🇵 flag Clipperton Island|🇨🇶 flag Sark|🇨🇷 flag Costa Rica|🇨🇺 flag Cuba|🇨🇻 flag Cape Verde|🇨🇼 flag Curaçao|🇨🇽 flag Christmas Island|🇨🇾 flag Cyprus|🇨🇿 flag Czechia|🇩🇪 flag Germany|🇩🇬 flag Diego Garcia|🇩🇯 flag Djibouti|🇩🇰 flag Denmark|🇩🇲 flag Dominica|🇩🇴 flag Dominican Republic|🇩🇿 flag Algeria|🇪🇦 flag Ceuta & Melilla|🇪🇨 flag Ecuador|🇪🇪 flag Estonia|🇪🇬 flag Egypt|🇪🇭 flag Western Sahara|🇪🇷 flag Eritrea|🇪🇸 flag Spain|🇪🇹 flag Ethiopia|🇪🇺 flag European Union|🇫🇮 flag Finland|🇫🇯 flag Fiji|🇫🇰 flag Falkland Islands|🇫🇲 flag Micronesia|🇫🇴 flag Faroe Islands|🇫🇷 flag France|🇬🇦 flag Gabon|🇬🇧 flag United Kingdom|🇬🇩 flag Grenada|🇬🇪 flag Georgia|🇬🇫 flag French Guiana|🇬🇬 flag Guernsey|🇬🇭 flag Ghana|🇬🇮 flag Gibraltar|🇬🇱 flag Greenland|🇬🇲 flag Gambia|🇬🇳 flag Guinea|🇬🇵 flag Guadeloupe|🇬🇶 flag Equatorial Guinea|🇬🇷 flag Greece|🇬🇸 flag South Georgia & South Sandwich Islands|🇬🇹 flag Guatemala|🇬🇺 flag Guam|🇬🇼 flag Guinea-Bissau|🇬🇾 flag Guyana|🇭🇰 flag Hong Kong SAR China|🇭🇲 flag Heard & McDonald Islands|🇭🇳 flag Honduras|🇭🇷 flag Croatia|🇭🇹 flag Haiti|🇭🇺 flag Hungary|🇮🇨 flag Canary Islands|🇮🇩 flag Indonesia|🇮🇪 flag Ireland|🇮🇱 flag Israel|🇮🇲 flag Isle of Man|🇮🇳 flag India|🇮🇴 flag British Indian Ocean Territory|🇮🇶 flag Iraq|🇮🇷 flag Iran|🇮🇸 flag Iceland|🇮🇹 flag Italy|🇯🇪 flag Jersey|🇯🇲 flag Jamaica|🇯🇴 flag Jordan|🇯🇵 flag Japan|🇰🇪 flag Kenya|🇰🇬 flag Kyrgyzstan|🇰🇭 flag Cambodia|🇰🇮 flag Kiribati|🇰🇲 flag Comoros|🇰🇳 flag St. Kitts & Nevis|🇰🇵 flag North Korea|🇰🇷 flag South Korea|🇰🇼 flag Kuwait|🇰🇾 flag Cayman Islands|🇰🇿 flag Kazakhstan|🇱🇦 flag Laos|🇱🇧 flag Lebanon|🇱🇨 flag St. Lucia|🇱🇮 flag Liechtenstein|🇱🇰 flag Sri Lanka|🇱🇷 flag Liberia|🇱🇸 flag Lesotho|🇱🇹 flag Lithuania|🇱🇺 flag Luxembourg|🇱🇻 flag Latvia|🇱🇾 flag Libya|🇲🇦 flag Morocco|🇲🇨 flag Monaco|🇲🇩 flag Moldova|🇲🇪 flag Montenegro|🇲🇫 flag St. Martin|🇲🇬 flag Madagascar|🇲🇭 flag Marshall Islands|🇲🇰 flag North Macedonia|🇲🇱 flag Mali|🇲🇲 flag Myanmar (Burma)|🇲🇳 flag Mongolia|🇲🇴 flag Macao SAR China|🇲🇵 flag Northern Mariana Islands|🇲🇶 flag Martinique|🇲🇷 flag Mauritania|🇲🇸 flag Montserrat|🇲🇹 flag Malta|🇲🇺 flag Mauritius|🇲🇻 flag Maldives|🇲🇼 flag Malawi|🇲🇽 flag Mexico|🇲🇾 flag Malaysia|🇲🇿 flag Mozambique|🇳🇦 flag Namibia|🇳🇨 flag New Caledonia|🇳🇪 flag Niger|🇳🇫 flag Norfolk Island|🇳🇬 flag Nigeria|🇳🇮 flag Nicaragua|🇳🇱 flag Netherlands|🇳🇴 flag Norway|🇳🇵 flag Nepal|🇳🇷 flag Nauru|🇳🇺 flag Niue|🇳🇿 flag New Zealand|🇴🇲 flag Oman|🇵🇦 flag Panama|🇵🇪 flag Peru|🇵🇫 flag French Polynesia|🇵🇬 flag Papua New Guinea|🇵🇭 flag Philippines|🇵🇰 flag Pakistan|🇵🇱 flag Poland|🇵🇲 flag St. Pierre & Miquelon|🇵🇳 flag Pitcairn Islands|🇵🇷 flag Puerto Rico|🇵🇸 flag Palestinian Territories|🇵🇹 flag Portugal|🇵🇼 flag Palau|🇵🇾 flag Paraguay|🇶🇦 flag Qatar|🇷🇪 flag Réunion|🇷🇴 flag Romania|🇷🇸 flag Serbia|🇷🇺 flag Russia|🇷🇼 flag Rwanda|🇸🇦 flag Saudi Arabia|🇸🇧 flag Solomon Islands|🇸🇨 flag Seychelles|🇸🇩 flag Sudan|🇸🇪 flag Sweden|🇸🇬 flag Singapore|🇸🇭 flag St. Helena|🇸🇮 flag Slovenia|🇸🇯 flag Svalbard & Jan Mayen|🇸🇰 flag Slovakia|🇸🇱 flag Sierra Leone|🇸🇲 flag San Marino|🇸🇳 flag Senegal|🇸🇴 flag Somalia|🇸🇷 flag Suriname|🇸🇸 flag South Sudan|🇸🇹 flag São Tomé & Príncipe|🇸🇻 flag El Salvador|🇸🇽 flag Sint Maarten|🇸🇾 flag Syria|🇸🇿 flag Eswatini|🇹🇦 flag Tristan da Cunha|🇹🇨 flag Turks & Caicos Islands|🇹🇩 flag Chad|🇹🇫 flag French Southern Territories|🇹🇬 flag Togo|🇹🇭 flag Thailand|🇹🇯 flag Tajikistan|🇹🇰 flag Tokelau|🇹🇱 flag Timor-Leste|🇹🇲 flag Turkmenistan|🇹🇳 flag Tunisia|🇹🇴 flag Tonga|🇹🇷 flag Türkiye|🇹🇹 flag Trinidad & Tobago|🇹🇻 flag Tuvalu|🇹🇼 flag Taiwan|🇹🇿 flag Tanzania|🇺🇦 flag Ukraine|🇺🇬 flag Uganda|🇺🇲 flag U.S. Outlying Islands|🇺🇳 flag United Nations|🇺🇸 flag United States|🇺🇾 flag Uruguay|🇺🇿 flag Uzbekistan|🇻🇦 flag Vatican City|🇻🇨 flag St. Vincent & Grenadines|🇻🇪 flag Venezuela|🇻🇬 flag British Virgin Islands|🇻🇮 flag U.S. Virgin Islands|🇻🇳 flag Vietnam|🇻🇺 flag Vanuatu|🇼🇫 flag Wallis & Futuna|🇼🇸 flag Samoa|🇽🇰 flag Kosovo|🇾🇪 flag Yemen|🇾🇹 flag Mayotte|🇿🇦 flag South Africa|🇿🇲 flag Zambia|🇿🇼 flag Zimbabwe|🏴󠁧󠁢󠁥󠁮󠁧󠁿 flag England|🏴󠁧󠁢󠁳󠁣󠁴󠁿 flag Scotland|🏴󠁧󠁢󠁷󠁬󠁳󠁿 flag Wales",
    // emoji-data:end
    // Text symbols are not emoji, so the dataset lacks them.
    'Text symbols': '❤️ red heart|✅ check done|❌ cross|⚠️ warning|→ right arrow|← left arrow|↑ up arrow|↓ down arrow|• bullet|— em dash|… ellipsis|© copyright|® registered|™ trademark|° degree|± plus minus|× multiply|÷ divide|≠ not equal|≤ less equal|≥ greater equal|∞ infinity|€ euro|£ pound|¥ yen|⌘ command|⌥ option|⇧ shift',
  };
  const NOVA_EMOJI_LIMIT = 200;

  class NovaEmojiPicker extends NovaSimple {
    setup() {
      this.setAttribute('role', 'group');
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Emoji and symbols');
      this.__category = Object.keys(NOVA_EMOJI)[0];
      this.__search = novaEl('input', { type: 'search', class: 'nova-input', placeholder: 'Search', 'aria-label': 'Search emoji and symbols' });
      this.__tabs = novaEl('div', { class: 'nova-emoji-categories' });
      this.__grid = novaEl('div', { class: 'nova-emoji-grid' });
      this.__empty = novaEl('p', { class: 'nova-caption', role: 'status' });
      for (const name of Object.keys(NOVA_EMOJI)) {
        const tab = novaEl('button', { type: 'button' }, name);
        tab.addEventListener('click', () => {
          this.__category = name;
          this.__search.value = '';
          this.render();
        });
        this.__tabs.append(tab);
      }
      this.append(this.__search, this.__tabs, this.__grid, this.__empty);
      this.__search.addEventListener('input', event => { event.stopPropagation(); this.render(); });
      this.__search.addEventListener('change', event => event.stopPropagation());
      this.__search.addEventListener('keydown', event => {
        if (event.key !== 'ArrowDown') return;
        event.preventDefault();
        this.__grid.firstElementChild?.focus();
      });
      this.__grid.addEventListener('click', event => {
        const cell = event.target.closest('button');
        if (cell) novaEmit(this, 'pick', { emoji: cell.textContent, name: cell.title });
      });
      this.__grid.addEventListener('keydown', event => this.__onGridKey(event));
    }

    __onGridKey(event) {
      const cells = [...this.__grid.children];
      const at = cells.indexOf(event.target);
      if (at < 0) return;
      // Count the cells in the first row, since the width decides the columns.
      const columns = cells.filter(cell => cell.offsetTop === cells[0].offsetTop).length || 1;
      const next = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - columns, ArrowDown: at + columns, Home: 0, End: cells.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      if (!cells[next]) return;
      cells[at].tabIndex = -1;
      cells[next].tabIndex = 0;
      cells[next].focus();
    }

    render() {
      const query = this.__search.value.trim().toLowerCase();
      const groups = query ? Object.values(NOVA_EMOJI) : [NOVA_EMOJI[this.__category]];
      const matches = groups.join('|').split('|').map(entry => {
        const space = entry.indexOf(' ');
        return [entry.slice(0, space), entry.slice(space + 1)];
      }).filter(([, name]) => name.toLowerCase().includes(query));
      // A one-letter search matches thousands, too many buttons to build per keystroke.
      const shown = query ? matches.slice(0, NOVA_EMOJI_LIMIT) : matches;
      this.__grid.replaceChildren(...shown.map(([glyph, name], i) => {
        const cell = novaEl('button', { type: 'button', title: name, 'aria-label': name }, glyph);
        cell.tabIndex = i === 0 ? 0 : -1;
        return cell;
      }));
      this.__empty.textContent = !matches.length ? 'No matches'
        : shown.length < matches.length ? `Showing ${shown.length} of ${matches.length}, keep typing` : '';
      [...this.__tabs.children].forEach(tab => tab.setAttribute('aria-pressed', String(!query && tab.textContent === this.__category)));
    }
  }

  class NovaIndexScrubber extends NovaSimple {
    static get observedAttributes() { return ['letters']; }

    setup() {
      this.tabIndex = 0;
      this.setAttribute('role', 'slider');
      this.setAttribute('aria-orientation', 'vertical');
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Jump to letter');
      this.__at = 0;
      let dragging = false;
      const fromPointer = event => {
        const box = this.getBoundingClientRect();
        if (box.height) this.__pick(Math.floor((event.clientY - box.top) / box.height * this.__letters.length));
      };
      this.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        dragging = true;
        this.focus();
        this.setPointerCapture?.(event.pointerId);
        fromPointer(event);
      });
      this.addEventListener('pointermove', event => { if (dragging) fromPointer(event); });
      for (const type of ['pointerup', 'pointercancel']) this.addEventListener(type, () => { dragging = false; });
      this.addEventListener('keydown', event => {
        const next = { ArrowUp: this.__at - 1, ArrowDown: this.__at + 1, Home: 0, End: this.__letters.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        this.__pick(next);
      });
    }

    __pick(index) {
      const at = Math.min(this.__letters.length - 1, Math.max(0, index));
      const letter = this.__letters[at];
      const changed = at !== this.__at;
      this.__at = at;
      this.__announce();
      this.__scrollTo(at);
      if (changed) novaEmit(this, 'pick', { letter });
    }

    // Letters with no entry fall forward to the next one, then back.
    __scrollTo(at) {
      const list = document.getElementById(this.getAttribute('for') ?? '');
      if (!list) return;
      const marked = [...list.querySelectorAll('[data-index-letter]')];
      const find = letter => marked.find(item => item.dataset.indexLetter.toUpperCase() === letter.toUpperCase());
      const order = [...this.__letters.slice(at), ...this.__letters.slice(0, at).reverse()];
      const target = order.map(find).find(Boolean);
      // scrollTop, not scrollIntoView, so the page around the list stays put.
      if (target) list.scrollTop += target.getBoundingClientRect().top - list.getBoundingClientRect().top;
    }

    __announce() {
      this.setAttribute('aria-valuemin', '1');
      this.setAttribute('aria-valuemax', String(this.__letters.length));
      this.setAttribute('aria-valuenow', String(this.__at + 1));
      this.setAttribute('aria-valuetext', this.__letters[this.__at]);
    }

    render() {
      const custom = [...(this.getAttribute('letters') ?? '').replace(/\s/g, '')];
      this.__letters = custom.length ? custom : [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'];
      this.__at = Math.min(this.__at, this.__letters.length - 1);
      this.replaceChildren(...this.__letters.map(letter => novaEl('span', { 'aria-hidden': 'true' }, letter)));
      this.__announce();
    }
  }

  // <nova-fab label="New note" extended>+</nova-fab>
  class NovaFab extends NovaSimple {
    static get observedAttributes() { return ['label', 'extended', 'disabled']; }
    setup() {
      this.__button = novaEl('button', { type: 'button' });
      const icon = novaEl('span', { 'aria-hidden': 'true' });
      icon.append(...this.childNodes);
      if (!icon.childNodes.length) icon.textContent = '+';
      this.__text = novaEl('span', { class: 'nova-fab-label' });
      this.__button.append(icon, this.__text);
      this.append(this.__button);
    }
    render() {
      const label = this.getAttribute('label') || 'Add';
      this.__text.textContent = label;
      this.__text.hidden = !this.hasAttribute('extended');
      this.__button.setAttribute('aria-label', label);
      this.__button.title = label;
      this.__button.disabled = this.hasAttribute('disabled');
    }
  }

  const ELEMENTS = {
    'nova-button': NovaButton,
    'nova-toggle': NovaToggle,
    'nova-avatar': NovaAvatar,
    'nova-list': NovaList,
    'nova-sidebar': NovaSidebar,
    'nova-list-item': NovaListItem,
    'nova-segmented': NovaSegmented,
    'nova-segment': NovaSegment,
    'nova-progress': NovaProgress,
    'nova-checkbox': NovaCheckbox,
    'nova-text-field': NovaTextField,
    'nova-select': NovaSelect,
    'nova-stepper': NovaStepper,
    'nova-field': NovaField,
    'nova-slider': NovaSlider,
    'nova-empty-state': NovaEmptyState,
    'nova-banner': NovaBanner,
    'nova-breadcrumb': NovaBreadcrumb,
    'nova-crumb': NovaCrumb,
    'nova-sheet': NovaSheet,
    'nova-tabs': NovaTabs,
    'nova-tab': NovaTab,
    'nova-disclosure': NovaDisclosure,
    'nova-nav': NovaNav,
    'nova-nav-item': NovaNavItem,
    'nova-modal': NovaModal,
    'nova-row': NovaRow,
    'nova-vstack': NovaVStack,
    'nova-hstack': NovaHStack,
    'nova-zstack': NovaZStack,
    'nova-spacer': NovaSpacer,
    'nova-grid': NovaGrid,
    'nova-center': NovaCenter,
    'nova-layout': NovaLayout,
    'nova-page': NovaPage,
    'nova-scroll': NovaScroll,
    'nova-virtual-list': NovaVirtualList,
    'nova-data-table': NovaDataTable,
    'nova-tree': NovaTree,
    'nova-combobox': NovaCombobox,
    'nova-toast': NovaToast,
    'nova-tooltip': NovaTooltip,
    'nova-split': NovaSplit,
    'nova-menu': NovaMenu,
    'nova-menu-item': NovaMenuItem,
    'nova-radio-group': NovaRadioGroup,
    'nova-radio': NovaRadio,
    'nova-swatch-picker': NovaSwatchPicker,
    'nova-swatch': NovaSwatch,
    'nova-file-drop': NovaFileDrop,
    'nova-command-bar': NovaCommandBar,
    'nova-menu-bar': NovaMenuBar,
    'nova-chip': NovaChip,
    'nova-chip-group': NovaChipGroup,
    'nova-tag-input': NovaTagInput,
    'nova-wizard-step': NovaWizardStep,
    'nova-wizard': NovaWizard,
    'nova-grid-view': NovaGridView,
    'nova-toggle-button': NovaToggleButton,
    'nova-split-button': NovaSplitButton,
    'nova-calendar-view': NovaCalendarView,
    'nova-color-picker': NovaColorPicker,
    'nova-progress-ring': NovaProgressRing,
    'nova-rating': NovaRating,
    'nova-pips-pager': NovaPipsPager,
    'nova-teaching-tip': NovaTeachingTip,
    'nova-tile-grid': NovaTileGrid,
    'nova-adaptive': NovaAdaptive,
    'nova-navigation-view': NovaNavigationView,
    'nova-list-detail': NovaListDetail,
    'nova-dock': NovaDock,
    'nova-canvas': NovaCanvas,
    'nova-viewbox': NovaViewbox,
    'nova-relative-panel': NovaRelativePanel,
    'nova-carousel': NovaCarousel,
    'nova-hotkey-recorder': NovaHotkeyRecorder,
    'nova-emoji-picker': NovaEmojiPicker,
    'nova-index-scrubber': NovaIndexScrubber,
    'nova-fab': NovaFab,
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
  const subscribe = appearance?.onChange ?? appearance?.subscribe;
  if (typeof subscribe !== 'function') return false;
  try {
    // Both bridge forms deliver the current appearance first, then changes.
    await subscribe.call(appearance, applyAppearance);
    return true;
  } catch (error) {
    console.warn('[NovaUI] appearance unavailable, using default tokens:', error);
    return false;
  }
})();

  // The native popover attribute gives light dismiss, top layer and Escape;
  // this element self-wires CSS anchor positioning: `for` names the anchor
  // element, `placement` is the position-area. show/hide/toggle fall back to
  // the open attribute where the platform API is missing (jsdom).
  // Corner placements are named side-start / side-end; position-area spells
  // the same placement "side span-start", and rejects the shorter form.
  function popoverPositionArea(placement) {
    const [side, align] = String(placement ?? 'bottom').split('-');
    if (!align) return side;
    const along = side === 'left' || side === 'right';
    // span-* names the way the panel grows, away from the edge it lines up with.
    const span = along ? (align === 'start' ? 'bottom' : 'top') : (align === 'start' ? 'right' : 'left');
    return `${side} span-${span}`;
  }

  class NovaPopover extends HTMLElement {
    static get observedAttributes() { return ['for', 'placement']; }

    connectedCallback() {
      if (!this.__novaReady) {
        this.__novaReady = true;
        if (!this.hasAttribute('popover')) this.setAttribute('popover', '');
        if (!this.id) this.id = `nova-popover-${++popoverSequence}`;
        this.__syncWiring();
      }
      if (!this.__onScroll) {
        this.__onScroll = event => {
          if (event.target?.nodeType && this.contains(event.target)) return;
          if (this.hasAttribute('open') || this.matches(':popover-open')) this.hide();
        };
      }
      document.addEventListener('scroll', this.__onScroll, true);
    }

    disconnectedCallback() {
      document.removeEventListener('scroll', this.__onScroll, true);
      this.__releaseAnchor();
    }

    attributeChangedCallback() {
      if (!this.__novaReady) return;
      this.__syncWiring();
    }

    __syncWiring() {
      this.__releaseAnchor();
      const forId = this.getAttribute('for');
      if (!forId) return;
      const scope = this.getRootNode() ?? document;
      const anchor = scope.getElementById?.(forId);
      if (!anchor) return;
      const ident = `--nova-popover-anchor-${++popoverSequence}`;
      anchor.style.setProperty('anchor-name', ident);
      this.__anchor = anchor;
      this.__ident = ident;
      this.style.setProperty('position-anchor', ident);
      this.style.setProperty('position-area', popoverPositionArea(this.getAttribute('placement')));
    }

    __releaseAnchor() {
      if (!this.__anchor) return;
      if (this.__anchor.style.getPropertyValue('anchor-name') === this.__ident) {
        this.__anchor.style.setProperty('anchor-name', '');
      }
      this.__anchor = null;
      this.__ident = null;
    }

    show() {
      try {
        if (typeof this.showPopover === 'function') {
          this.showPopover();
          return;
        }
      } catch {
        // Not implemented here: fall through to the attribute fallback.
      }
      this.setAttribute('open', '');
    }

    hide() {
      try {
        if (typeof this.hidePopover === 'function') {
          this.hidePopover();
          return;
        }
      } catch {
        // Fall through.
      }
      this.removeAttribute('open');
    }

    toggle() {
      if (this.matches(':popover-open') || this.hasAttribute('open')) this.hide();
      else this.show();
    }
  }

  let popoverSequence = 0;
  let commandPaletteSequence = 0;

  // Programmatic form of the element: assigns the anchor an id when it has
  // none, builds the panel and returns controls. The element stays the
  // attribute-driven path apps can also write by hand.
  function createNovaPopover(anchor, { content, placement = 'bottom' } = {}) {    if (!anchor || anchor.nodeType !== Node.ELEMENT_NODE) {
      throw new TypeError('createNovaPopover: anchor must be an element');
    }
    if (!anchor.id) anchor.id = `nova-popover-anchor-${++popoverSequence}`;
    const popover = document.createElement('nova-popover');
    popover.setAttribute('for', anchor.id);
    popover.setAttribute('placement', placement);
    if (content) popover.append(content);
    function destroy() {
      popover.hide();
      popover.remove();
    }
    return Object.freeze({
      element: popover,
      show: () => popover.show(),
      hide: () => popover.hide(),
      toggle: () => popover.toggle(),
      destroy,
    });
  }

  // A right-click menu on top of the popover element and the list
  // primitives. The menu positions itself at the pointer (fixed coordinates
  // inside the top layer), the native popover gives light dismiss and
  // Escape, and choosing an item runs its action and closes the menu.
  // items: [{ label, action, disabled }, 'separator'].
  // Declarations are hoisted, which matters: menus already in the page upgrade
  // before this point in the module runs.
  function isNovaApple() {
    return /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');
  }

  // "Mod" is Command on Apple hardware and Ctrl elsewhere.
  function parseNovaShortcut(combo) {
    const parts = String(combo).split('+').map(part => part.trim()).filter(Boolean);
    const key = parts.pop();
    const mods = new Set(parts.map(part => part.toLowerCase()));
    if (mods.delete('mod')) mods.add(isNovaApple() ? 'meta' : 'ctrl');
    if (!key || [...mods].some(mod => !['ctrl', 'meta', 'alt', 'shift'].includes(mod))) {
      throw new TypeError(`NovaUI shortcut: cannot read "${combo}"`);
    }
    return { key, mods };
  }

  function formatNovaShortcut(combo) {
    const { key, mods } = parseNovaShortcut(combo);
    const names = isNovaApple()
      ? { ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' }
      : { ctrl: 'Ctrl+', alt: 'Alt+', shift: 'Shift+', meta: 'Meta+' };
    const prefix = Object.keys(names).filter(mod => mods.has(mod)).map(mod => names[mod]).join('');
    return prefix + (key.length === 1 ? key.toUpperCase() : key);
  }

  function ariaNovaShortcut(combo) {
    const { key, mods } = parseNovaShortcut(combo);
    const names = { ctrl: 'Control', meta: 'Meta', alt: 'Alt', shift: 'Shift' };
    return [...mods].map(mod => names[mod]).concat(key).join('+');
  }

  function createNovaShortcut(combo, action, { target = document, allowInFields = false, signal } = {}) {
    if (typeof action !== 'function') throw new TypeError('createNovaShortcut: action must be a function');
    const { key, mods } = parseNovaShortcut(combo);
    function onKeydown(event) {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      if (event.key.toLowerCase() !== key.toLowerCase()) return;
      if (['ctrl', 'meta', 'alt', 'shift'].some(mod => event[`${mod}Key`] !== mods.has(mod))) return;
      // Ctrl+Z, Ctrl+A and friends belong to the field unless the app opts in.
      const origin = event.composedPath()[0];
      if (!allowInFields && (origin?.isContentEditable || origin?.closest?.('input, textarea, select, [contenteditable]'))) return;
      // A binding whose target is inside the dialog still works there.
      const dialogs = [...document.querySelectorAll('nova-sheet[open], nova-modal[open]')];
      if (dialogs.length && !dialogs.some(dialog => dialog.contains(target))) return;
      event.preventDefault();
      action(event);
    }
    const destroy = () => target.removeEventListener('keydown', onKeydown);
    if (!signal?.aborted) {
      target.addEventListener('keydown', onKeydown);
      signal?.addEventListener('abort', destroy, { once: true });
    }
    return Object.freeze({ destroy });
  }

  // Records actions the app has already carried out. A failed undo or redo
  // leaves the entry where it was, so it can be retried.
  function createNovaUndoStack({ limit = 100, onChange } = {}) {
    const done = [];
    const undone = [];
    let busy = false;
    let generation = 0;
    const changed = () => onChange?.();

    async function step(from, to, method) {
      const entry = from.at(-1);
      if (busy || !entry) return false;
      busy = true;
      const startedAt = generation;
      try {
        await entry[method]();
      } finally {
        busy = false;
      }
      // A push or clear while the action ran makes this entry stale.
      if (startedAt === generation) to.push(from.pop());
      changed();
      return true;
    }

    return Object.freeze({
      push(entry) {
        if (typeof entry?.undo !== 'function' || typeof entry.redo !== 'function') {
          throw new TypeError('createNovaUndoStack: an entry needs undo and redo functions');
        }
        generation += 1;
        done.push(entry);
        if (done.length > limit) done.shift();
        undone.length = 0;
        changed();
      },
      undo: () => step(done, undone, 'undo'),
      redo: () => step(undone, done, 'redo'),
      clear() {
        generation += 1;
        done.length = 0;
        undone.length = 0;
        changed();
      },
      get canUndo() { return done.length > 0; },
      get canRedo() { return undone.length > 0; },
      get undoLabel() { return done.at(-1)?.label ?? ''; },
      get redoLabel() { return undone.at(-1)?.label ?? ''; },
    });
  }

  function listenNova(target, handlers) {
    const controller = new AbortController();
    for (const [type, handler, options] of handlers) {
      target.addEventListener(type, handler, { ...options, signal: controller.signal });
    }
    return controller;
  }

  // Held touch or pen, or the context menu gesture (right-click, Menu key).
  function createNovaLongPress(target, action, { delay = 500, slop = 10 } = {}) {
    if (!target?.addEventListener || typeof action !== 'function') {
      throw new TypeError('createNovaLongPress: needs a target and an action');
    }
    let timer = null;
    let start = null;
    let fired = false;
    const cancel = () => {
      clearTimeout(timer);
      start = null;
    };
    const listeners = listenNova(target, [
      ['pointerdown', event => {
        fired = false;
        cancel();
        if (event.pointerType === 'mouse' || event.isPrimary === false) return;
        start = { x: event.clientX, y: event.clientY };
        timer = setTimeout(() => {
          fired = true;
          action(event);
        }, delay);
      }],
      ['pointermove', event => {
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > slop) cancel();
      }],
      ['pointerup', cancel],
      ['pointercancel', cancel],
      // The lift after a long press must not also count as a tap.
      ['click', event => {
        if (!fired) return;
        fired = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, { capture: true }],
      ['contextmenu', event => {
        // A held finger raises contextmenu too; the timer owns that press.
        if (fired || start) {
          event.preventDefault();
          return;
        }
        if (event.defaultPrevented) return;
        event.preventDefault();
        action(event);
      }],
    ]);
    return Object.freeze({
      destroy() {
        cancel();
        listeners.abort();
      },
    });
  }

  // Swipe a row left to reveal its actions. They are real buttons, so Tab
  // reaches them too and focus reveals them.
  function createNovaSwipeActions(row, actions) {
    if (!row?.append || !Array.isArray(actions) || actions.length === 0) {
      throw new TypeError('createNovaSwipeActions: needs a row and a non-empty array of actions');
    }
    const content = document.createElement('div');
    content.className = 'nova-swipe-content';
    content.append(...row.childNodes);
    const tray = document.createElement('div');
    tray.className = 'nova-swipe-actions';
    let open = false;
    let drag = null;
    let swiped = false;
    const offset = px => row.style.setProperty('--nova-swipe', `${px}px`);
    const settle = next => {
      open = next;
      offset(next ? -tray.offsetWidth : 0);
    };
    for (const { label, action, variant } of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      if (variant) button.dataset.variant = variant;
      button.addEventListener('click', event => {
        event.stopPropagation();
        settle(false);
        action?.();
      });
      // Enter on an action must not also activate the row around it.
      button.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
      });
      tray.append(button);
    }
    row.classList.add('nova-swipe-row');
    row.append(content, tray);

    const release = () => {
      if (!drag) return;
      const { moved } = drag;
      drag = null;
      row.classList.remove('nova-swiping');
      if (moved !== null) settle(-moved > tray.offsetWidth / 2);
    };
    const listeners = listenNova(row, [
      ['pointerdown', event => {
        swiped = false;
        if (event.button !== 0 || tray.contains(event.target)) return;
        drag = { x: event.clientX, y: event.clientY, base: open ? -tray.offsetWidth : 0, moved: null };
      }],
      ['pointermove', event => {
        if (!drag) return;
        const dx = event.clientX - drag.x;
        if (drag.moved === null) {
          if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - drag.y)) return;
          row.setPointerCapture?.(event.pointerId);
          row.classList.add('nova-swiping');
          swiped = true;
        }
        drag.moved = Math.max(Math.min(drag.base + dx, 0), -tray.offsetWidth);
        offset(drag.moved);
      }],
      ['pointerup', release],
      ['pointercancel', release],
      ['click', event => {
        if (!swiped) return;
        swiped = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, { capture: true }],
      // Nothing hints that a mouse can drag a row, so right-click opens it.
      // Focusing an action lets the focusout below close it again.
      ['contextmenu', event => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        settle(true);
        tray.firstElementChild.focus();
      }],
      ['keydown', event => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        settle(false);
      }],
      ['focusin', event => { if (tray.contains(event.target)) settle(true); }],
      ['focusout', event => { if (!row.contains(event.relatedTarget)) settle(false); }],
    ]);

    return Object.freeze({
      open: () => settle(true),
      close: () => settle(false),
      destroy() {
        listeners.abort();
        row.classList.remove('nova-swipe-row', 'nova-swiping');
        row.style.removeProperty('--nova-swipe');
        tray.remove();
        content.replaceWith(...content.childNodes);
      },
    });
  }

  // Touch events rather than pointer events: the browser cancels a pointer as
  // soon as it scrolls, and only touchmove can stop that.
  function createNovaPullToRefresh(scroller, onRefresh, { threshold = 56, label = 'Refreshing' } = {}) {
    if (!scroller?.prepend || typeof onRefresh !== 'function') {
      throw new TypeError('createNovaPullToRefresh: needs a scroll container and a refresh function');
    }
    const indicator = document.createElement('div');
    indicator.className = 'nova-pull-indicator';
    indicator.setAttribute('role', 'status');
    const spinner = document.createElement('nova-spinner');
    spinner.setAttribute('aria-hidden', 'true');
    const announcement = document.createElement('span');
    announcement.className = 'nova-pull-label';
    indicator.append(spinner, announcement);
    scroller.prepend(indicator);
    scroller.classList.add('nova-pull-scroller');
    let startY = null;
    let pulled = 0;
    let refreshing = false;
    const height = px => indicator.style.setProperty('height', `${px}px`);

    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      height(threshold);
      announcement.textContent = label;
      try {
        await onRefresh();
      } finally {
        refreshing = false;
        announcement.textContent = '';
        height(0);
      }
    }
    function finish() {
      startY = null;
      if (refreshing) return undefined;
      const far = pulled >= threshold;
      pulled = 0;
      if (far) return refresh();
      height(0);
      return undefined;
    }
    // Without a tab stop of its own, clicking the list would not give it the keys.
    const addedTabIndex = !scroller.hasAttribute('tabindex');
    if (addedTabIndex) scroller.setAttribute('tabindex', '-1');
    const listeners = listenNova(scroller, [
      // A mouse cannot pull, so F5 and Ctrl/Cmd+R refresh the focused list.
      ['keydown', event => {
        const reload = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey
          && event.key.toLowerCase() === 'r';
        if (event.key !== 'F5' && !reload) return;
        event.preventDefault();
        event.stopPropagation();
        refresh();
      }],
      ['touchstart', event => {
        startY = !refreshing && scroller.scrollTop <= 0 && event.touches.length === 1
          ? event.touches[0].clientY : null;
      }, { passive: true }],
      ['touchmove', event => {
        if (startY === null) return;
        const distance = event.touches[0].clientY - startY;
        if (distance <= 0) {
          pulled = 0;
          height(0);
          return;
        }
        event.preventDefault();
        // Half speed gives the pull some resistance.
        pulled = Math.min(distance / 2, threshold * 1.5);
        height(pulled);
      }, { passive: false }],
      ['touchend', finish],
      ['touchcancel', () => {
        pulled = 0;
        finish();
      }],
    ]);
    return Object.freeze({
      destroy() {
        listeners.abort();
        indicator.remove();
        if (addedTabIndex) scroller.removeAttribute('tabindex');
        scroller.classList.remove('nova-pull-scroller');
      },
    });
  }

  // How far inside the menu the pointer that opened it ends up: past the
  // rounded corner, which would leave a pointer in the exact corner outside
  // the box. A fifth of the radius more than a diagonal needs, so that the
  // hit test is not a borderline case at any corner.
  function novaContextMenuInset(popover) {
    const radius = parseFloat(getComputedStyle(popover).borderTopLeftRadius) || 0;
    return Math.ceil(radius * 0.35) + 2;
  }

  function createNovaContextMenu(target, items) {
    if (!target || target.nodeType !== Node.ELEMENT_NODE) {
      throw new TypeError('createNovaContextMenu: target must be an element');
    }
    const dynamic = typeof items === 'function';
    if (!dynamic && (!Array.isArray(items) || items.length === 0)) {
      throw new TypeError('createNovaContextMenu: items must be a non-empty array or a function');
    }
    let open = false;

    // Keeps a popover on screen, flipping to the other side of its anchor.
    // A flipped menu ends inset over the anchor rather than flush beside it:
    // the pointer has to stay inside the box (see onContextMenu).
    function place(popover, x, y, flipX, flipY = y, inset = 0) {
      popover.style.setProperty('left', `${x}px`);
      popover.style.setProperty('top', `${y}px`);
      popover.show();
      const box = popover.getBoundingClientRect();
      if (box.right > window.innerWidth) popover.style.setProperty('left', `${Math.max(flipX + inset - box.width, 0)}px`);
      if (box.bottom > window.innerHeight) popover.style.setProperty('top', `${Math.max(flipY + inset - box.height, 0)}px`);
    }

    const firstEntry = popover => popover.querySelector(':scope > nova-list > nova-list-item:not([disabled])');

    function build(entries, label) {
      const popover = document.createElement('nova-popover');
      popover.className = 'nova-context-menu';
      popover.setAttribute('popover', '');
      popover.setAttribute('role', 'menu');
      popover.style.setProperty('position', 'fixed');
      popover.setAttribute('aria-label', label);
      const list = document.createElement('nova-list');
      // The popover is the menu; a listbox between it and its items is invalid.
      list.setAttribute('role', 'none');
      popover.append(list);
      // Tab leaves the menu, so it closes. Hiding hands focus back first and
      // the browser then tabs on from there.
      popover.addEventListener('keydown', event => {
        if (event.key === 'Tab') hide();
      });
      let openChild = null;
      const closeChild = () => {
        openChild?.popover.hide();
        openChild?.entry.setAttribute('aria-expanded', 'false');
        openChild = null;
      };
      popover.__novaCloseChild = closeChild;
      for (const item of entries) {
        if (item === 'separator') {
          const line = document.createElement('div');
          line.className = 'nova-menu-separator';
          line.setAttribute('role', 'separator');
          list.append(line);
          continue;
        }
        const entry = document.createElement('nova-list-item');
        entry.setAttribute('role', 'menuitem');
        if (item.danger) entry.classList.add('nova-menu-danger');
        // A copy, so one node can serve every menu built from these entries.
        if (item.icon) {
          const icon = item.icon.cloneNode(true);
          icon.setAttribute('aria-hidden', 'true');
          entry.append(icon);
        }
        entry.append(item.label);
        if (item.shortcut) {
          const hint = document.createElement('span');
          hint.className = 'nova-menu-shortcut';
          hint.textContent = item.shortcut;
          entry.append(hint);
        }
        list.append(entry);
        if (item.disabled) {
          entry.setAttribute('disabled', '');
          continue;
        }
        // Submenus are children of this popover, not of its list, so the
        // list's arrow keys stay on its own rows.
        const child = item.items?.length ? build(item.items, item.label) : null;
        const openSubmenu = takeFocus => {
          if (openChild?.entry !== entry) {
            closeChild();
            openChild = { popover: child, entry };
            const row = entry.getBoundingClientRect();
            place(child, row.right, row.top, row.left);
            entry.setAttribute('aria-expanded', 'true');
          }
          if (takeFocus) firstEntry(child)?.focus();
        };
        if (child) {
          popover.append(child);
          entry.setAttribute('aria-haspopup', 'menu');
          entry.setAttribute('aria-expanded', 'false');
          child.addEventListener('keydown', event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            closeChild();
            entry.focus();
          });
          entry.addEventListener('keydown', event => {
            if (event.key !== 'ArrowRight') return;
            event.preventDefault();
            openSubmenu(true);
          });
        }
        entry.addEventListener('pointerenter', () => (child ? openSubmenu(false) : closeChild()));
        entry.addEventListener('click', event => {
          event.stopImmediatePropagation();
          if (child) {
            openSubmenu(true);
            return;
          }
          hide();
          item.action?.();
        });
      }
      return popover;
    }

    let menu = dynamic ? null : build(items, 'Context menu');
    function onContextMenu(event) {
      if (dynamic) {
        const entries = items(event);
        hide();
        menu?.remove();
        menu = null;
        // Nothing to offer here, so the browser's own menu is left alone.
        if (!entries?.length) return;
        menu = build(entries, 'Context menu');
        // The caller cannot append a menu that does not exist yet.
        document.body.append(menu);
      }
      event.preventDefault();
      menu.__novaCloseChild();
      // Fixed coordinates inside the top layer: the pointer is the anchor.
      // The popover's margin is the gap to an anchor, and its rounded corner
      // leaves the exact corner outside the box; the browser hides a popover
      // when the pointer is released outside it, and Chromium fires
      // contextmenu on mousedown on Linux and macOS, so the menu closes again
      // at once unless the pointer ends up inside the menu.
      menu.style.setProperty('margin', '0');
      const inset = novaContextMenuInset(menu);
      place(menu, event.clientX - inset, event.clientY - inset, event.clientX, event.clientY, inset);
      open = true;
      firstEntry(menu)?.focus();
    }
    function hide() {
      if (!open) return;
      open = false;
      menu.__novaCloseChild();
      menu.hide();
    }
    target.addEventListener('contextmenu', onContextMenu);
    function destroy() {
      target.removeEventListener('contextmenu', onContextMenu);
      hide();
      menu?.remove();
    }
    return Object.freeze({ get element() { return menu; }, hide, destroy });
  }

  // A screen reader only hears a live region that existed before its text
  // changed. It goes beside the container, because anything outside an open
  // modal dialog is inert.
  function createNovaAnnouncer(container) {
    const region = document.createElement('span');
    region.className = 'nova-announcer';
    region.setAttribute('role', 'status');
    if (container.parentNode && container !== document.body) container.after(region);
    else document.body.append(region);
    return {
      say: text => { region.textContent = text; },
      destroy: () => region.remove(),
    };
  }

  // Gives items that have no tab stop one, so keys can reach them, and covers
  // items added later. `roving` leaves a single item in the tab order.
  function keepNovaItemsFocusable(container, items, { roving = false, prepare } = {}) {
    const added = new Set();
    const sync = () => {
      const current = items();
      for (const item of current) {
        prepare?.(item);
        if (item.hasAttribute('tabindex') || item.matches('a[href], button, input, select, textarea, nova-list-item')) continue;
        added.add(item);
        item.setAttribute('tabindex', roving ? '-1' : '0');
      }
      if (roving && added.size && !current.some(item => item.getAttribute('tabindex') === '0')) {
        current.find(item => added.has(item))?.setAttribute('tabindex', '0');
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(container, { childList: true, subtree: true });
    sync();
    return {
      added,
      destroy() {
        observer.disconnect();
        for (const item of added) item.removeAttribute('tabindex');
      },
    };
  }

  // Pointer-plus-keyboard reordering of a container's direct children.
  // Dragging moves the live DOM nodes (a .nova-dragging class carries the
  // visual), pointerup dispatches `reorder` with detail.from/detail.to and
  // the new order; Alt+ArrowUp/Down does the same from the keyboard.
  function createNovaDragReorder(container, {
    selector = ':scope > *',
    announce = (item, position, total) => `Moved to position ${position} of ${total}`,
  } = {}) {
    if (!container || container.nodeType !== Node.ELEMENT_NODE) {
      throw new TypeError('createNovaDragReorder: container must be an element');
    }
    const DRAG_THRESHOLD = 4;
    const DRAG_LIFT = 6;
    const items = () => [...container.querySelectorAll(selector)];
    let dragged = null;
    let activePointerId = null;
    let startY = 0;
    let pointerOffsetY = 0;
    let dragOffsetY = 0;
    let isDragging = false;
    let dragStartIndex = -1;
    const announcer = createNovaAnnouncer(container);
    const focusable = keepNovaItemsFocusable(container, items);
    const report = item => announcer.say(announce(item, indexOf(item) + 1, items().length));

    function indexOf(item) {
      return items().indexOf(item);
    }

    function move(item, toIndex) {
      const list = items();
      const from = list.indexOf(item);
      if (from === -1 || toIndex < 0 || toIndex >= list.length || toIndex === from) return;
      const reference = list[toIndex];
      container.insertBefore(item, toIndex > from ? reference.nextSibling : reference);
      container.dispatchEvent(new CustomEvent('reorder', {
        bubbles: true,
        detail: { item, from, to: toIndex, order: items() },
      }));
    }

    function onPointerDown(event) {
      if (dragged || event.button !== 0) return;
      const item = items().find(candidate => candidate === event.target || candidate.contains(event.target));
      if (!item) return;
      dragged = item;
      dragStartIndex = indexOf(item);
      activePointerId = Number.isInteger(event.pointerId) ? event.pointerId : null;
      startY = event.clientY;
      pointerOffsetY = event.clientY - item.getBoundingClientRect().top;
      dragOffsetY = -DRAG_LIFT;
      isDragging = false;
      if (activePointerId !== null && typeof container.setPointerCapture === 'function') {
        container.setPointerCapture(activePointerId);
      }
    }

    function onPointerMove(event) {
      if (!dragged) return;
      if (activePointerId !== null && event.pointerId !== activePointerId) return;
      if (!isDragging) {
        if (Math.abs(event.clientY - startY) < DRAG_THRESHOLD) return;
        isDragging = true;
        dragged.classList.add('nova-dragging');
        dragged.style.setProperty('--nova-drag-offset-y', `${dragOffsetY}px`);
      }
      event.preventDefault();
      const siblings = items().filter(item => item !== dragged);
      const targetIndex = siblings.findIndex(other => {
        const box = other.getBoundingClientRect();
        return event.clientY < box.top + box.height / 2;
      });
      // Moving a focused node drops its focus, so hand it back.
      const held = dragged.contains(document.activeElement) ? document.activeElement : null;
      move(dragged, targetIndex === -1 ? siblings.length : targetIndex);
      held?.focus({ preventScroll: true });
      const draggedRect = dragged.getBoundingClientRect();
      const flowTop = draggedRect.top - dragOffsetY;
      const listRect = container.getBoundingClientRect();
      const minTop = listRect.top;
      const maxTop = Math.max(minTop, listRect.bottom - draggedRect.height);
      const desiredTop = event.clientY - pointerOffsetY - DRAG_LIFT;
      const boundedTop = Math.min(Math.max(desiredTop, minTop), maxTop);
      dragOffsetY = boundedTop - flowTop;
      dragged.style.setProperty('--nova-drag-offset-y', `${dragOffsetY}px`);
    }

    function onPointerUp(event) {
      if (!dragged) return;
      if (activePointerId !== null && event && event.pointerId !== activePointerId) return;
      const item = dragged;
      const pointerId = activePointerId;
      if (indexOf(item) !== dragStartIndex) report(item);
      item.classList.remove('nova-dragging');
      item.style.removeProperty('--nova-drag-offset-y');
      dragged = null;
      activePointerId = null;
      isDragging = false;
      pointerOffsetY = 0;
      dragOffsetY = 0;
      if (pointerId !== null && container.hasPointerCapture?.(pointerId)) {
        container.releasePointerCapture(pointerId);
      }
    }

    function onWindowBlur() {
      onPointerUp();
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') onPointerUp();
    }

    function onKeyDown(event) {
      if (!event.altKey) return;
      const focused = event.target;
      const item = items().find(candidate => candidate.contains(focused));
      if (!item) return;
      const index = indexOf(item);
      if (event.key === 'ArrowUp' && index > 0) {
        event.preventDefault();
        move(item, index - 1);
        report(item);
        // Moving a focused node in the DOM drops its focus; keep it on
        // what had it so the next arrow continues the reorder.
        focused.focus();
      } else if (event.key === 'ArrowDown' && index < items().length - 1) {
        event.preventDefault();
        move(item, index + 1);
        report(item);
        focused.focus();
      }
    }

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    container.addEventListener('lostpointercapture', onPointerUp);
    container.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    function destroy() {
      onPointerUp();
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
      container.removeEventListener('lostpointercapture', onPointerUp);
      container.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      focusable.destroy();
      announcer.destroy();
    }

    return Object.freeze({ destroy });
  }

  // settings builds rows of label + switch by hand today; this is the row.
  // The label is text (never HTML), the switch is a nova-toggle, and
  // onChange receives the new state — the kit never writes settings, the
  // app decides what a flip means. `signal` removes the listener with the
  // page lifecycle, matching the settings rows' AbortSignal cleanup.
  function createNovaToggle({ label, ariaLabel, checked = false, disabled = false, busy = false, rowClass = '', labelClass = '', signal, onChange, onBeforeChange }) {
    if (typeof label !== 'string' || !label) throw new TypeError('createNovaToggle: label must be a non-empty string');
    if (typeof onChange !== 'function') throw new TypeError('createNovaToggle: onChange must be a function');
    if (onBeforeChange !== undefined && typeof onBeforeChange !== 'function') {
      throw new TypeError('createNovaToggle: onBeforeChange must be a function');
    }
    const row = document.createElement('div');
    row.className = rowClass || 'nova-toggle-row';
    const labelEl = document.createElement('span');
    if (labelClass) labelEl.className = labelClass;
    labelEl.textContent = label;
    const toggle = document.createElement('nova-toggle');
    toggle.setAttribute('aria-label', ariaLabel || label);
    toggle.checked = checked === true;
    if (disabled) toggle.setAttribute('disabled', '');
    if (busy) toggle.setAttribute('busy', '');
    // Read by requestFlip inside the element; returning false vetoes the flip.
    if (onBeforeChange) toggle.__novaOnBeforeChange = onBeforeChange;
    toggle.addEventListener('change', () => {
      if (toggle.hasAttribute('disabled')) return;
      onChange(toggle.checked);
    }, { signal });
    row.append(labelEl, toggle);
    return row;
  }

  // Transient floating feedback without touching the OS notification
  // centre. One call, one toast; the element's own static region manager
  // handles stacking. NovaToast.show is reached through the registry, so
  // this helper stays usable wherever the kit loads.
  function createNovaToast({ message, variant = 'info', duration = 5000, dismissLabel = 'Dismiss', onDismiss, actionLabel, onAction }) {
    if (typeof message !== 'string' || !message) {
      throw new TypeError('createNovaToast: message must be a non-empty string');
    }
    const constructor = typeof customElements !== 'undefined' ? customElements.get('nova-toast') : null;
    if (!constructor || typeof constructor.show !== 'function') {
      throw new Error('createNovaToast: the nova-toast element is not registered');
    }
    const toast = constructor.show({ message, variant, duration, dismissLabel, actionLabel });
    if (typeof onAction === 'function') toast.addEventListener('action', onAction);
    if (typeof onDismiss === 'function') toast.addEventListener('dismiss', onDismiss);
    return toast;
  }

  function createNovaPrompt({
    heading = 'Enter a value',
    label = 'Value',
    initialValue = '',
    confirmLabel = 'OK',
    cancelLabel = 'Cancel',
  } = {}) {
    if (typeof heading !== 'string' || typeof label !== 'string'
      || typeof initialValue !== 'string' || typeof confirmLabel !== 'string'
      || typeof cancelLabel !== 'string') {
      throw new TypeError('createNovaPrompt: options must contain strings');
    }
    const modal = document.createElement('nova-modal');
    modal.setAttribute('heading', heading);
    const field = document.createElement('nova-text-field');
    field.setAttribute('aria-label', label);
    field.value = initialValue;
    const actions = document.createElement('div');
    actions.className = 'nova-prompt-actions';
    const cancel = document.createElement('nova-button');
    cancel.textContent = cancelLabel;
    const confirm = document.createElement('nova-button');
    confirm.textContent = confirmLabel;
    actions.append(cancel, confirm);
    modal.append(field, actions);
    document.body.append(modal);

    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        modal.open = false;
        modal.remove();
        resolve(value);
      };
      modal.addEventListener('close', () => finish(null), { once: true });
      cancel.addEventListener('click', () => finish(null));
      confirm.addEventListener('click', () => finish(field.value));
      field.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          finish(field.value);
        }
      });
      modal.open = true;
      field.focus();
    });
  }

  // A Ctrl+K / Cmd+K quick switcher: one modal, one searchable list. This
  // composes the kit's own pieces (nova-modal + the combobox's filter
  // pattern) rather than adding another primitive. `commands` entries are
  // { label, hint?, keywords?, action } — the filter matches label,
  // keywords and hint with a simple subsequence score, Enter runs the
  // highlighted command, arrows move, Escape closes. The palette never
  // binds itself; `open()` shows it and returns focus on close.
  function createNovaCommandPalette({ commands = [], placeholder = 'Type a command…', heading = 'Commands', shortcut = true, signal } = {}) {
    if (!Array.isArray(commands)) throw new TypeError('createNovaCommandPalette: commands must be an array');

    const overlay = document.createElement('nova-modal');
    overlay.setAttribute('heading', heading);
    overlay.className = 'nova-command-palette';

    const search = document.createElement('nova-text-field');
    search.setAttribute('type', 'search');
    search.setAttribute('placeholder', placeholder);
    search.setAttribute('aria-label', 'Search commands');
    search.className = 'nova-command-palette-input';

    const list = document.createElement('nova-list');
    list.className = 'nova-command-palette-list';
    list.setAttribute('aria-label', 'Matching commands');

    const empty = document.createElement('nova-empty-state');
    empty.setAttribute('heading', 'No matching command');
    empty.setAttribute('hint', 'Try another search term.');
    empty.style.display = 'none';

    overlay.append(search, list, empty);
    document.body.append(overlay);

    // Focus stays in the search field, so it has to name the highlighted row.
    const input = search.querySelector('input');
    list.id = `nova-command-palette-${++commandPaletteSequence}`;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'true');

    let activeIndex = 0;
    let visible = [...commands];

    const score = (command, query) => {
      const haystack = [command.label, command.hint, ...(command.keywords ?? [])]
        .filter(Boolean).join(' ').toLowerCase();
      const needle = query.trim().toLowerCase();
      if (!needle) return 1;
      if (haystack.includes(needle)) return 2;
      // Subsequence match: every character appears in order.
      let cursor = 0;
      for (const character of needle) {
        cursor = haystack.indexOf(character, cursor);
        if (cursor === -1) return 0;
        cursor += 1;
      }
      return 1;
    };

    const renderList = () => {
      const query = search.value ?? '';
      visible = commands.filter(command => score(command, query) > 0);
      list.textContent = '';
      activeIndex = Math.min(activeIndex, Math.max(visible.length - 1, 0));
      visible.forEach((command, index) => {
        const item = document.createElement('nova-list-item');
        item.textContent = command.label;
        if (command.hint) item.setAttribute('title', command.hint);
        item.id = `${list.id}-${index}`;
        if (index === activeIndex) item.setAttribute('selected', '');
        item.addEventListener('click', () => run(index));
        list.append(item);
      });
      empty.style.display = visible.length === 0 ? '' : 'none';
      const active = list.children[activeIndex];
      if (active) input.setAttribute('aria-activedescendant', active.id);
      else input.removeAttribute('aria-activedescendant');
      active?.scrollIntoView?.({ block: 'nearest' });
    };

    const run = index => {
      const command = visible[index];
      if (!command) return;
      close();
      command.action?.();
    };

    const open = () => {
      search.value = '';
      activeIndex = 0;
      renderList();
      overlay.setAttribute('open', '');
      // Focus lands in the search field once the dialog is up.
      Promise.resolve().then(() => search.focus());
    };
    const close = () => overlay.removeAttribute('open');
    const toggle = () => (overlay.hasAttribute('open') ? close() : open());

    search.addEventListener('input', () => { activeIndex = 0; renderList(); });
    search.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        activeIndex = Math.min(activeIndex + 1, visible.length - 1);
        renderList();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        activeIndex = Math.max(activeIndex - 1, 0);
        renderList();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        run(activeIndex);
      }
    });
    overlay.addEventListener('close', close);

    const onShortcut = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        toggle();
      }
    };
    if (shortcut) document.addEventListener('keydown', onShortcut, { signal });

    function destroy() {
      document.removeEventListener('keydown', onShortcut);
      overlay.remove();
    }
    if (signal) signal.addEventListener('abort', destroy, { once: true });

    renderList();
    return Object.freeze({ element: overlay, open, close, toggle, destroy });
  }

  // Drag a box from empty space to select. Ctrl/Cmd toggles, Shift adds,
  // Escape puts the old selection back. From the keyboard: Space toggles,
  // Shift+arrows extend, Ctrl/Cmd+A takes all, Escape clears. Virtualized rows that are not in the
  // DOM cannot be hit.
  function createNovaRubberBand(container, {
    selector = ':scope > *',
    onChange,
    announce = count => `${count} selected`,
  } = {}) {
    if (!container?.addEventListener || !container.querySelectorAll) {
      throw new TypeError('createNovaRubberBand: needs a container element');
    }
    const band = document.createElement('div');
    band.className = 'nova-band';
    band.setAttribute('aria-hidden', 'true');
    const madeRelative = ['', 'static'].includes(getComputedStyle(container).position);
    if (madeRelative) container.style.setProperty('position', 'relative');
    container.classList.add('nova-band-host');
    const items = () => [...container.querySelectorAll(selector)]
      .filter(item => item !== band && !item.hidden && !item.hasAttribute('disabled'));
    const isListRow = item => item.localName === 'nova-list-item';
    const isSelected = item => (isListRow(item)
      ? item.hasAttribute('selected') : item.getAttribute('aria-selected') === 'true');
    const selected = () => items().filter(isSelected);
    let drag = null;

    // aria-selected means nothing on a plain element, so a bare grid of them
    // becomes a listbox. Anything with semantics of its own keeps them.
    const plain = element => ['div', 'span'].includes(element.localName) && !element.hasAttribute('role');
    const isListbox = plain(container) && items().length > 0
      && items().every(item => plain(item) && !item.querySelector('a[href], button, input, select, textarea, [tabindex]'));
    if (isListbox) {
      container.setAttribute('role', 'listbox');
      container.setAttribute('aria-multiselectable', 'true');
    }
    const focusable = keepNovaItemsFocusable(container, items, {
      roving: true,
      prepare: item => {
        if (!isListbox || !plain(item)) return;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(isSelected(item)));
      },
    });
    const announcer = createNovaAnnouncer(container);
    let anchor = null;
    let anchorBase = null;

    function focusItem(item) {
      if (focusable.added.has(item)) {
        for (const other of focusable.added) other.setAttribute('tabindex', other === item ? '0' : '-1');
      }
      item.focus();
    }

    // The item in the row above or below that is nearest sideways. A single
    // row, or nothing laid out, steps through the list instead.
    function vertical(list, index, direction) {
      const box = list[index].getBoundingClientRect();
      const linear = list[index + direction] ?? list[index];
      if (!box.height) return linear;
      const others = list.map(item => ({ item, rect: item.getBoundingClientRect() }));
      const beyond = others.filter(({ rect }) => (direction > 0
        ? rect.top >= box.bottom - 1 : rect.bottom <= box.top + 1));
      if (beyond.length === 0) {
        const oneRow = others.every(({ rect }) => rect.top < box.bottom - 1 && rect.bottom > box.top + 1);
        return oneRow ? linear : list[index];
      }
      const gap = rect => Math.abs(rect.top - box.top);
      const side = rect => Math.abs(rect.left - box.left);
      return beyond.sort((a, b) => gap(a.rect) - gap(b.rect) || side(a.rect) - side(b.rect))[0].item;
    }

    function onKeyDown(event) {
      const list = items();
      // Keys pressed in a control inside an item stay that control's.
      const index = list.indexOf(event.target);
      if (index < 0 || event.altKey) return;
      const mod = event.ctrlKey || event.metaKey;
      const steps = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1, Home: -list.length, End: list.length };
      let next = null;
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') next = vertical(list, index, steps[event.key]);
      else if (Object.hasOwn(steps, event.key)) next = list[Math.max(0, Math.min(index + steps[event.key], list.length - 1))];
      let chosen = false;
      if (next && event.shiftKey && !mod) {
        if (!list.includes(anchor)) {
          anchor = event.target;
          anchorBase = new Set(selected());
        }
        const from = list.indexOf(anchor);
        const to = list.indexOf(next);
        select(item => {
          const at = list.indexOf(item);
          return anchorBase.has(item) || (at >= Math.min(from, to) && at <= Math.max(from, to));
        });
        focusItem(next);
        chosen = true;
      } else if (next && !mod) {
        // nova-list moves its own focus.
        anchor = null;
        if (isListRow(event.target)) return;
        focusItem(next);
      } else if (event.key === ' ' && !mod) {
        anchor = null;
        select(item => (item === event.target ? !isSelected(item) : isSelected(item)));
        chosen = true;
      } else if (mod && event.key.toLowerCase() === 'a') {
        anchor = null;
        select(() => true);
        chosen = true;
      } else if (event.key === 'Escape' && !drag && selected().length) {
        anchor = null;
        select(() => false);
        chosen = true;
      } else return;
      event.preventDefault();
      event.stopPropagation();
      if (chosen) announcer.say(announce(selected().length));
    }
    container.addEventListener('keydown', onKeyDown, true);

    function select(wanted) {
      let changed = false;
      for (const item of items()) {
        const on = wanted(item);
        if (on === isSelected(item)) continue;
        changed = true;
        if (isListRow(item)) item.toggleAttribute('selected', on);
        else {
          item.setAttribute('aria-selected', String(on));
          item.classList.toggle('nova-band-selected', on);
        }
      }
      if (changed) onChange?.(selected());
    }

    // Content coordinates, so the box stays anchored while the container scrolls.
    function toContent(clientX, clientY) {
      const box = container.getBoundingClientRect();
      return {
        x: clientX - box.left - container.clientLeft + container.scrollLeft,
        y: clientY - box.top - container.clientTop + container.scrollTop,
      };
    }

    function draw() {
      const end = toContent(drag.clientX, drag.clientY);
      const clamp = (value, max) => Math.max(0, max ? Math.min(value, max) : value);
      const x = clamp(end.x, drag.maxX);
      const y = clamp(end.y, drag.maxY);
      const left = Math.min(drag.start.x, x);
      const top = Math.min(drag.start.y, y);
      const right = Math.max(drag.start.x, x);
      const bottom = Math.max(drag.start.y, y);
      for (const [name, value] of [['left', left], ['top', top], ['width', right - left], ['height', bottom - top]]) {
        band.style.setProperty(name, `${value}px`);
      }
      select(item => {
        const box = item.getBoundingClientRect();
        const from = toContent(box.left, box.top);
        const hit = from.x < right && from.x + box.width > left && from.y < bottom && from.y + box.height > top;
        if (drag.toggle) return hit !== drag.base.has(item);
        return hit || (drag.add && drag.base.has(item));
      });
    }

    // Holding the pointer near an edge keeps scrolling toward it.
    function autoScroll() {
      const box = container.getBoundingClientRect();
      const speed = (point, start, end) => (point > end - 24 ? 12 : point < start + 24 ? -12 : 0);
      const before = [container.scrollLeft, container.scrollTop];
      container.scrollLeft += speed(drag.clientX, box.left, box.right);
      container.scrollTop += speed(drag.clientY, box.top, box.bottom);
      if (before[0] !== container.scrollLeft || before[1] !== container.scrollTop) draw();
      drag.frame = requestAnimationFrame(autoScroll);
    }

    function finish(cancelled) {
      if (!drag) return;
      const { started, base, add, toggle, controller, frame } = drag;
      drag = null;
      controller.abort();
      cancelAnimationFrame(frame);
      band.remove();
      if (cancelled) {
        if (started) select(item => base.has(item));
        return;
      }
      if (!started) {
        if (!add && !toggle) select(() => false);
        return;
      }
      // The click that ends a drag must not reach anything under it.
      const swallow = event => event.stopPropagation();
      container.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => container.removeEventListener('click', swallow, { capture: true }), 0);
    }

    function onPointerDown(event) {
      if (drag || event.button !== 0 || event.pointerType === 'touch') return;
      const hit = event.target.closest?.(`${selector.replace(':scope > ', '')}, button, input, select, textarea, a`);
      if (hit && hit !== container && container.contains(hit)) return;
      const box = container.getBoundingClientRect();
      // A press on the scrollbar is a scroll, not a selection.
      if (container.clientWidth && (event.clientX - box.left - container.clientLeft >= container.clientWidth
        || event.clientY - box.top - container.clientTop >= container.clientHeight)) return;
      const controller = new AbortController();
      drag = {
        controller,
        clientX: event.clientX,
        clientY: event.clientY,
        start: toContent(event.clientX, event.clientY),
        base: new Set(selected()),
        add: event.shiftKey,
        toggle: event.ctrlKey || event.metaKey,
        maxX: container.scrollWidth,
        maxY: container.scrollHeight,
        started: false,
      };
      const { signal } = controller;
      window.addEventListener('pointermove', move => {
        const distance = Math.hypot(move.clientX - drag.clientX, move.clientY - drag.clientY);
        if (!drag.started && distance < 4) return;
        drag.clientX = move.clientX;
        drag.clientY = move.clientY;
        if (!drag.started) {
          drag.started = true;
          container.append(band);
          drag.frame = requestAnimationFrame(autoScroll);
        }
        draw();
      }, { signal });
      window.addEventListener('pointerup', () => finish(false), { signal });
      window.addEventListener('pointercancel', () => finish(true), { signal });
      window.addEventListener('blur', () => finish(true), { signal });
      window.addEventListener('keydown', press => {
        if (press.key !== 'Escape' || !drag.started) return;
        press.preventDefault();
        press.stopPropagation();
        finish(true);
      }, { signal, capture: true });
      container.addEventListener('scroll', () => { if (drag.started) draw(); }, { signal });
    }

    container.addEventListener('pointerdown', onPointerDown);
    return Object.freeze({
      get selected() { return selected(); },
      clear: () => select(() => false),
      destroy() {
        finish(true);
        container.removeEventListener('pointerdown', onPointerDown);
        container.removeEventListener('keydown', onKeyDown, true);
        focusable.destroy();
        announcer.destroy();
        if (isListbox) {
          container.removeAttribute('role');
          container.removeAttribute('aria-multiselectable');
          for (const item of items()) item.removeAttribute('role');
        }
        container.classList.remove('nova-band-host');
        if (madeRelative) container.style.removeProperty('position');
      },
    });
  }

  // Space previews the focused item and Space or Escape closes it. Focus stays
  // in the list, so the arrow keys move the preview along.
  function createNovaQuickLook(container, render, { selector = 'nova-list-item', label = 'Preview' } = {}) {
    if (!container?.addEventListener || typeof render !== 'function') {
      throw new TypeError('createNovaQuickLook: needs a container and a render function');
    }
    let panel = null;
    function close() {
      panel?.hide();
      panel?.remove();
      panel = null;
    }
    function show(item) {
      const content = render(item);
      if (content === null || content === undefined) {
        close();
        return false;
      }
      if (!panel) {
        panel = document.createElement('nova-popover');
        panel.setAttribute('popover', 'manual');
        panel.setAttribute('role', 'region');
        panel.setAttribute('aria-label', label);
        panel.setAttribute('aria-live', 'polite');
        panel.className = 'nova-quick-look';
        document.body.append(panel);
        panel.show();
      }
      panel.replaceChildren(content);
      return true;
    }
    const listeners = listenNova(container, [
      ['keydown', event => {
        if (event.key === 'Escape' && panel) {
          event.preventDefault();
          event.stopPropagation();
          close();
          return;
        }
        if (event.key !== ' ' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey
          || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
        const item = event.target.closest?.(selector);
        if (!item) return;
        // A held key must not flicker the panel open and shut.
        if (!event.repeat) {
          if (panel) close();
          else if (!show(item)) return;
        }
        event.preventDefault();
        event.stopPropagation();
      }, { capture: true }],
      ['focusin', event => {
        const item = event.target.closest?.(selector);
        if (panel && item) show(item);
      }],
      ['focusout', event => {
        if (!container.contains(event.relatedTarget) && !panel?.contains(event.relatedTarget)) close();
      }],
    ]);
    return Object.freeze({
      get isOpen() { return panel !== null; },
      close,
      destroy() {
        close();
        listeners.abort();
      },
    });
  }

  // A side panel describing the selection. The caller decides what to show:
  // describe(items) returns { title, fields: [{ label, value }] }.
  function createNovaInspector(describe, { label = 'Inspector', empty = 'Nothing selected' } = {}) {
    if (typeof describe !== 'function') throw new TypeError('createNovaInspector: describe must be a function');
    const element = document.createElement('aside');
    element.className = 'nova-inspector';
    element.setAttribute('aria-label', label);
    function update(selection) {
      const items = selection === null || selection === undefined ? [] : [selection].flat();
      if (items.length === 0) {
        const note = document.createElement('p');
        note.textContent = empty;
        element.replaceChildren(note);
        return;
      }
      const { title, fields = [] } = describe(items);
      const heading = document.createElement('h2');
      heading.textContent = title;
      const list = document.createElement('dl');
      for (const field of fields) {
        const term = document.createElement('dt');
        term.textContent = field.label;
        const detail = document.createElement('dd');
        if (field.value instanceof Node) detail.append(field.value);
        else detail.textContent = String(field.value ?? '—');
        list.append(term, detail);
      }
      element.replaceChildren(heading, list);
    }
    update(null);
    return Object.freeze({ element, update, destroy: () => element.remove() });
  }

  // Right-click menu of recent items and tasks, for a dock or launcher icon.
  // recent() is read on every open so the list is never stale.
  function createNovaJumpList(target, { recent = () => [], tasks = [], limit = 10 } = {}) {
    if (!target?.addEventListener || typeof recent !== 'function') {
      throw new TypeError('createNovaJumpList: needs a target and a recent function');
    }
    let menu = null;
    const close = () => {
      menu?.destroy();
      menu = null;
    };
    const listeners = listenNova(target, [
      ['contextmenu', event => {
        if (event.defaultPrevented) return;
        const opened = recent().slice(0, limit);
        const entries = [...opened, ...(opened.length && tasks.length ? ['separator'] : []), ...tasks];
        close();
        if (entries.length === 0) return;
        event.preventDefault();
        const anchor = document.createElement('div');
        menu = createNovaContextMenu(anchor, entries);
        document.body.append(menu.element);
        // The Menu key reports 0,0: anchor to the icon instead.
        const box = target.getBoundingClientRect();
        const fromKeyboard = event.clientX === 0 && event.clientY === 0;
        anchor.dispatchEvent(new MouseEvent('contextmenu', {
          cancelable: true,
          clientX: fromKeyboard ? box.left : event.clientX,
          clientY: fromKeyboard ? box.top : event.clientY,
        }));
      }],
    ]);
    return Object.freeze({
      close,
      destroy() {
        close();
        listeners.abort();
      },
    });
  }

  // A richer tooltip that stays open while the pointer is on it and closes on
  // Escape. With a selector, one card serves every match inside the target.
  function createNovaHoverCard(target, render, { selector = null, delay = 500, closeDelay = 150 } = {}) {
    if (!target?.addEventListener || typeof render !== 'function') {
      throw new TypeError('createNovaHoverCard: needs a target and a render function');
    }
    let card = null;
    let anchor = null;
    let openTimer = null;
    let closeTimer = null;
    let cardEvents = null;
    let describedBy = null;

    function hide() {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      cardEvents?.abort();
      if (card) {
        if (describedBy === null) anchor.removeAttribute('aria-describedby');
        else anchor.setAttribute('aria-describedby', describedBy);
        card.hide();
        card.remove();
      }
      card = null;
      anchor = null;
    }
    const hideSoon = () => {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      closeTimer = setTimeout(hide, closeDelay);
    };

    function show(element) {
      hide();
      if (!element.isConnected) return;
      const content = render(element);
      if (content === null || content === undefined) return;
      anchor = element;
      card = document.createElement('nova-popover');
      card.setAttribute('popover', 'manual');
      card.setAttribute('role', 'tooltip');
      card.className = 'nova-hover-card';
      card.append(content);
      document.body.append(card);
      describedBy = anchor.getAttribute('aria-describedby');
      anchor.setAttribute('aria-describedby', card.id);
      const box = anchor.getBoundingClientRect();
      card.show();
      const size = card.getBoundingClientRect();
      const left = Math.max(Math.min(box.left, window.innerWidth - size.width), 0);
      // Small enough that the pointer crosses it well within closeDelay.
      const gap = 6;
      const above = box.bottom + gap + size.height > window.innerHeight;
      card.style.setProperty('left', `${left}px`);
      card.style.setProperty('top', `${above ? Math.max(box.top - size.height - gap, 0) : box.bottom + gap}px`);
      cardEvents = listenNova(card, [
        ['pointerenter', () => clearTimeout(closeTimer)],
        ['pointerleave', hideSoon],
      ]);
      document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        hide();
      }, { capture: true, signal: cardEvents.signal });
      document.addEventListener('scroll', event => {
        if (!card.contains(event.target)) hide();
      }, { capture: true, signal: cardEvents.signal });
    }

    const match = node => {
      if (!selector) return target;
      const found = node?.closest?.(selector);
      return found && target.contains(found) ? found : null;
    };
    function enter(element, wait) {
      clearTimeout(closeTimer);
      if (element === anchor) return;
      clearTimeout(openTimer);
      openTimer = setTimeout(() => show(element), wait);
    }
    const leave = event => {
      const from = match(event.target);
      if (from && !from.contains(event.relatedTarget) && !card?.contains(event.relatedTarget)) hideSoon();
    };
    const listeners = listenNova(target, [
      ['pointerover', event => {
        const element = match(event.target);
        if (element && event.pointerType !== 'touch') enter(element, delay);
      }],
      ['pointerout', leave],
      ['focusin', event => {
        const element = match(event.target);
        if (element) enter(element, delay);
      }],
      ['focusout', leave],
      ['pointerdown', hide],
    ]);
    return Object.freeze({
      hide,
      destroy() {
        hide();
        listeners.abort();
      },
    });
  }

  const NovaUI = Object.freeze({
    api: API_VERSION,
    tokens: Object.freeze(Object.values(TOKEN_MAP)),
    applyAppearance,
    applyNativeControls,
    createNovaPopover,
    createNovaContextMenu,
    createNovaToggle,
    createNovaDragReorder,
    createNovaToast,
    createNovaShortcut,
    createNovaUndoStack,
    createNovaLongPress,
    createNovaSwipeActions,
    createNovaPullToRefresh,
    createNovaPrompt,
    createNovaCommandPalette,
    createNovaRubberBand,
    createNovaQuickLook,
    createNovaInspector,
    createNovaJumpList,
    createNovaHoverCard,
    ready,
  });

// The popover element lands after the ELEMENTS table above, so it registers
// here instead.
if (hasDom && !customElements.get('nova-popover')) customElements.define('nova-popover', NovaPopover);

export { NovaUI };

function novaMotionOk(element) {
  return document.documentElement.dataset.novaMotion !== 'reduced' && !element.closest('.reduce-motion')
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// The stepper's own effect: the number rolls in the direction of travel, or
// shakes when it is already at its limit. Only the text moves, not the dividers.
function novaStepperEffect(stepper, button) {
  const input = stepper.querySelector('input');
  if (!input?.animate) return;
  const up = button === [...stepper.querySelectorAll('button')].pop();
  const before = input.value;
  // Paint-only properties throughout: anything that resizes a part would
  // push the rest of the page around.
  button.animate([
    // Rounded for the whole animation, so the highlight is never a square.
    { scale: '1', borderRadius: '999px', backgroundColor: 'rgba(127, 127, 127, 0.35)' },
    { scale: '0.85', borderRadius: '999px', offset: 0.3 },
    { scale: '1', borderRadius: '999px', backgroundColor: 'transparent' },
  ], { duration: 320, easing: 'ease-out' });
  // Stop the last click's animation first: mid-flight the text colour reads
  // as transparent, and the number would be painted invisible.
  input.getAnimations().forEach(animation => animation.cancel());
  const { color } = getComputedStyle(input);
  const at = (x, y, blur = 0) => ({ color: 'transparent', textShadow: `${x}px ${y}px ${blur}px ${color}` });
  // Runs after the click handler has stepped the value.
  setTimeout(() => {
    if (input.value === before) {
      input.animate([0, 7, -6, 3, 0].map(x => at(x, 0)), { duration: 300 });
      return;
    }
    input.animate([at(0, up ? 10 : -10, 3), at(0, 0)],
      { duration: 340, easing: 'cubic-bezier(0.34, 1.7, 0.64, 1)' });
  });
}

// Press effect: squish and blur, spring back past full size, and send out an
// accent ring. On click rather than :active, so taps and keys show it too.
document.addEventListener('click', event => {
  const control = event.target.closest?.(
    'nova-button, nova-toggle, nova-toggle-button, nova-checkbox, nova-radio, nova-chip, nova-swatch, ' +
    'nova-tab, nova-segment, nova-nav-item, nova-list-item, .nova-menu-item, .nova-menu-trigger, button');
  if (!control || control.matches('[disabled]') || !novaMotionOk(control)) return;
  const stepper = control.closest('nova-stepper');
  if (stepper) { novaStepperEffect(stepper, control); return; }
  control.animate?.([
    { scale: '1', filter: 'blur(0) brightness(1)' },
    { scale: '0.92', filter: 'blur(2px) brightness(1.35)', offset: 0.25 },
    { scale: '1.04', filter: 'blur(0) brightness(1.1)', offset: 0.6 },
    { scale: '1', filter: 'blur(0) brightness(1)' },
  ], { duration: 420, easing: 'ease-out' });
  const accent = getComputedStyle(control).getPropertyValue('--nova-accent').trim() || '#66a8ff';
  control.animate?.(
    [{ boxShadow: `0 0 0 0 ${accent}` }, { boxShadow: '0 0 0 10px transparent' }],
    { duration: 500, easing: 'ease-out' });
}, true);
