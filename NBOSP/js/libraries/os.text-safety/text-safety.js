'use strict';

// os.text-safety — canonical HTML/text escaping for the whole shell.
//
// Extracted verbatim from js/core/utils/base-utils.js (shared-JavaScript-to-
// NovaLib refactor). The entry keeps the classic-script contract: every
// public function is installed on window (or globalThis outside a browser)
// at load time exactly like the flat-module script it replaces, and the same
// functions are exported for ES-module consumers (NovaLibraries loader,
// vitest). Cross-library callers (os.icons) resolve these through the
// installed globals and declare the dependency in their manifest `uses`.
//
// DOM access is feature-detected so the file can be imported in Node/jsdom
// for testing without throwing at parse time. Hot paths (HTML escaping)
// avoid per-call allocation through the pooled escaper element.

const hasDocument = (typeof document !== 'undefined') && (typeof document.createElement === 'function');

// Pooled element used by the DOM-based escapers. Allocating a fresh <div>
// on every escape call shows up in profiles when escapeText is called inside
// list-render loops; one shared element is enough because we only read
// innerHTML back synchronously.
const escaperEl = hasDocument ? document.createElement('div') : null;

// Canonical HTML escaper. Uses the DOM when available because it correctly
// handles characters the regex would miss (NBSP -> &nbsp;, etc.). Falls back
// to a regex in non-DOM environments. Always escapes the five characters
// that matter for text content and both single- and double-quoted
// attributes: & < > " '. The DOM only escapes four of those (and jsdom
// escapes none of ", '), so we force-escape " and ' afterwards for
// cross-browser consistency.
function domEscape(value) {
  const s = String(value);
  if (!escaperEl) {
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  escaperEl.textContent = s;
  return escaperEl.innerHTML
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Escape a value for safe insertion as HTML text or attribute value.
// Treats null/undefined as empty string; everything else is stringified.
function sanitiseHTML(str) {
  if (str == null) return '';
  return domEscape(str);
}

// String-only variant kept for backward compatibility with existing
// callers. Non-strings return empty string.
function escapeText(str) {
  if (typeof str !== 'string') return '';
  return domEscape(str);
}

// Regex-only escaper for cases where the caller already knows the input is
// a primitive. Same five-character escape set as domEscape.
function escapeHtml(s) {
  return domEscape(s);
}

// SECURITY (2026-11-12 audit, finding F3): every icon string that flows
// into an attribute is HTML-escaped here, whatever the caller passed.
// Icon values arrive from untrusted sources (installed .novaapp manifest
// icons, .lnk shortcut-file content, web-app records), and this function
// feeds ~80 innerHTML sinks in the privileged Node-context shell — a raw
// injection is host-level RCE, so no branch interpolates unescaped input
// anymore. Lives with text-safety because it is a pure escaper; os.icons
// consumes it through the installed global.
function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Emoji content is embedded as element text, so it needs entity escaping
// for element content, not attribute escaping.
function escapeIconText(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.domEscape = domEscape;
  window.sanitiseHTML = sanitiseHTML;
  window.escapeText = escapeText;
  window.escapeHtml = escapeHtml;
  window.escapeAttr = escapeAttr;
  window.escapeIconText = escapeIconText;
} else if (typeof globalThis !== 'undefined') {
  globalThis.domEscape = domEscape;
  globalThis.sanitiseHTML = sanitiseHTML;
  globalThis.escapeText = escapeText;
  globalThis.escapeHtml = escapeHtml;
  globalThis.escapeAttr = escapeAttr;
  globalThis.escapeIconText = escapeIconText;
}

export { domEscape, sanitiseHTML, escapeText, escapeHtml, escapeAttr, escapeIconText };
