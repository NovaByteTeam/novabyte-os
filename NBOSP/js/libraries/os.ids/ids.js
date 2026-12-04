'use strict';

// os.ids — UUID / identifier generation.
//
// Extracted verbatim from js/core/utils/base-utils.js.

const hasWindow = (typeof window !== 'undefined');

// Generate a UUID. Prefers the native crypto.randomUUID for cryptographic
// quality; falls back to a Math.random-based RFC 4122 v4 layout for
// non-secure contexts (e.g. HTTP, sandboxed iframes without crypto).
function generateId() {
  if (hasWindow && window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.generateId = generateId;
} else if (typeof globalThis !== 'undefined') {
  globalThis.generateId = generateId;
}

export { generateId };
