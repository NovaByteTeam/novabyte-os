'use strict';

// os.element-contrast — dark/light background contrast detection for
// floating shell elements.
//
// Extracted verbatim from js/core/utils/base-utils.js. applyContrastClass
// keeps calling the installed detectLightBackground global exactly like the
// original (so an override/stub of the global remains observable).

// Detect whether the element at (x, y) sits on a light background so
// floating UI (tray, badges) can flip its contrast class.
function detectLightBackground(x, y) {
  try {
    const el = document.elementFromPoint(x, y);
    if (!el) return false;
    if (el.tagName === 'WEBVIEW' || el.closest('webview')) return true;
    if (el.closest('canvas')) return true;
    const bg = getComputedStyle(el).backgroundColor;
    const m = bg.match(/\d+/g);
    if (!m || m.length < 3) return false;
    const r = parseInt(m[0], 10);
    const g = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    return luminance > 160;
  } catch (e) {
    return false;
  }
}

function applyContrastClass(element, x, y) {
  if (!element) return;
  const scope = (typeof window !== 'undefined' && window) || globalThis;
  if (scope.detectLightBackground(x, y)) {
    element.classList.add('light-bg');
  } else {
    element.classList.remove('light-bg');
  }
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.detectLightBackground = detectLightBackground;
  window.applyContrastClass = applyContrastClass;
} else if (typeof globalThis !== 'undefined') {
  globalThis.detectLightBackground = detectLightBackground;
  globalThis.applyContrastClass = applyContrastClass;
}

export { detectLightBackground, applyContrastClass };
