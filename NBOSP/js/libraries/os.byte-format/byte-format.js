'use strict';

// os.byte-format — human-readable byte-count formatting.
//
// Extracted verbatim from js/core/utils/base-utils.js.

const BYTE_UNITS = Object.freeze(['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']);

// Format a byte count into a human-readable string with binary units
// (1024-based). Handles zero, negatives, and values larger than 1 YB
// without producing "NaN undefined".
function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n)) {
    throw new TypeError('formatBytes: expected a finite number, got ' + String(bytes));
  }
  if (n === 0) return '0 B';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(abs) / Math.log(k)), BYTE_UNITS.length - 1);
  return sign + parseFloat((abs / Math.pow(k, i)).toFixed(1)) + ' ' + BYTE_UNITS[i];
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.formatBytes = formatBytes;
} else if (typeof globalThis !== 'undefined') {
  globalThis.formatBytes = formatBytes;
}

export { formatBytes };
