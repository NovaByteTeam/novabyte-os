'use strict';

// os.image-error-ui — delegated hide-on-error listener for <img> icons.
//
// Extracted verbatim from js/core/utils/base-utils.js, including the
// load-time installation the original performed (idempotent through the
// window.__baseUtilsHideOnErrorInstalled marker).

const hasWindow = (typeof window !== 'undefined');
const hasDocument = (typeof document !== 'undefined') && (typeof document.createElement === 'function');

// One-time delegated listener that hides <img data-hide-on-error> elements
// when their src fails to load. This replaces the inline onerror handlers
// the original file embedded in every svgIcon output, which were both a
// CSP violation (script-src 'unsafe-inline') and an unnecessary per-image
// attribute. The visual outcome is identical: broken icons disappear.
function installHideOnErrorListener() {
  if (!hasWindow || !hasDocument) return;
  if (window.__baseUtilsHideOnErrorInstalled) return;
  window.__baseUtilsHideOnErrorInstalled = true;
  // Capture phase: error events on <img> do not bubble.
  document.addEventListener('error', (event) => {
    const target = event.target;
    if (target && target.tagName === 'IMG' && target.hasAttribute('data-hide-on-error')) {
      target.style.visibility = 'hidden';
    }
  }, true);
}

// The original base-utils.js installed this listener at script load time;
// preserve that behavior at library load time (svgIcon output relies on it).
installHideOnErrorListener();

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.installHideOnErrorListener = installHideOnErrorListener;
} else if (typeof globalThis !== 'undefined') {
  globalThis.installHideOnErrorListener = installHideOnErrorListener;
}

export { installHideOnErrorListener };
