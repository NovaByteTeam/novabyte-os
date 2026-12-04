'use strict';

// os.dom-elements — tiny DOM element builder.
//
// Extracted verbatim from js/core/utils/base-utils.js.

// Tiny DOM builder. Supports className/class, textContent, innerHTML, style
// (object or string), on* event handlers, boolean attributes, and arbitrary
// attributes. Uses setAttribute('class', ...) so the same call works for
// HTML and SVG elements (el.className is read-only on SVG).
function createEl(tag, attrs, children) {
  const el = document.createElement(tag);

  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null) continue;

      if (key === 'className' || key === 'class') {
        el.setAttribute('class', value);
      } else if (key === 'textContent') {
        el.textContent = value;
      } else if (key === 'innerHTML') {
        el.innerHTML = value;
      } else if (key === 'style') {
        if (typeof value === 'object') {
          Object.assign(el.style, value);
        } else {
          el.style.cssText = String(value);
        }
      } else if (key === 'dataset' && typeof value === 'object') {
        for (const [dk, dv] of Object.entries(value)) {
          el.dataset[dk] = dv;
        }
      } else if (key.startsWith('on') && typeof value === 'function') {
        el.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (typeof value === 'boolean') {
        if (value) el.setAttribute(key, '');
        else el.removeAttribute(key);
      } else {
        el.setAttribute(key, value);
      }
    }
  }

  if (children != null) {
    if (Array.isArray(children)) {
      // Batch appends via a fragment so we trigger a single reflow.
      const frag = document.createDocumentFragment();
      for (const child of children) {
        // Preserve original falsy-skip behaviour so visuals stay identical
        // for callers that pass sparse arrays.
        if (!child && child !== 0) continue;
        if (typeof child === 'string' || typeof child === 'number') {
          frag.appendChild(document.createTextNode(String(child)));
        } else if (child instanceof Node) {
          frag.appendChild(child);
        }
        // else: silently skip unknown types — matches original behaviour.
      }
      el.appendChild(frag);
    } else if (typeof children === 'string' || typeof children === 'number') {
      el.textContent = String(children);
    } else if (children instanceof Node) {
      el.appendChild(children);
    } else {
      // Unknown child type — coerce to string for safety.
      el.textContent = String(children);
    }
  }

  return el;
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.createEl = createEl;
} else if (typeof globalThis !== 'undefined') {
  globalThis.createEl = createEl;
}

export { createEl };
