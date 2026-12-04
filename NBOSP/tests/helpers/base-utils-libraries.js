// tests/helpers/base-utils-libraries.js
//
// Loader utilities for the thirteen NovaLib libraries that replaced
// js/core/utils/base-utils.js (shared-JavaScript-to-NovaLib refactor).
//
// Two execution modes mirror the two pre-existing harness styles:
//
//   1. ES-module import (vitest pipeline / Node realm):
//      `await importBaseUtilsEntries()` returns the module namespaces.
//      Use `attachBaseUtils(window, modules)` to install the classic-script
//      global surface onto a specific window — cover-loader's Node realm
//      mirrors a JSDOM window first, exactly like the old requireFresh()
//      prelude did.
//
//   2. Classic in-realm evaluation (JSDOM window.eval, app-harness style):
//      `await evalBaseUtilsEntries(window)` reads each entry source, strips
//      the trailing ES-module export statement, and evals the rest inside
//      the given window — the same treatment app-harness applied to the
//      original flat-module file. The export statement is the only
//      module-specific syntax in an entry, so the stripped source is exactly
//      the classic-script behavior.
//
// Entry order matters: os.text-safety must be installed before os.icons
// (icons resolves escapeAttr/escapeIconText through the installed globals).

import { readFile } from 'node:fs/promises';

export const BASE_UTILS_ENTRIES = [
  'js/libraries/os.text-safety/text-safety.js',
  'js/libraries/os.arithmetic/arithmetic.js',
  'js/libraries/os.browser-detection/browser-detection.js',
  'js/libraries/os.byte-format/byte-format.js',
  'js/libraries/os.date-time-format/date-time-format.js',
  'js/libraries/os.async/async.js',
  'js/libraries/os.storage-compat/storage-compat.js',
  'js/libraries/os.dom-elements/dom-elements.js',
  'js/libraries/os.image-error-ui/image-error-ui.js',
  'js/libraries/os.icons/icons.js',
  'js/libraries/os.select-popup/select-popup.js',
  'js/libraries/os.element-contrast/element-contrast.js',
  'js/libraries/os.ids/ids.js',
];

const NBOSP_BASE = new URL('../../', import.meta.url);
const EXPORT_LINE_RE = /\nexport \{[^}]*\};?\s*$/;

/** Strip the single trailing export statement so the source parses as a classic script. */
function stripExportStatement(source, relPath) {
  const stripped = source.replace(EXPORT_LINE_RE, '\n');
  if (stripped === source || /(^|\n)\s*export\b/.test(stripped)) {
    throw new Error(`base-utils library entry has an unexpected export layout: ${relPath}`);
  }
  return stripped;
}

/** Import every entry through the vitest/Node ESM pipeline. Returns an array of module namespaces. */
export async function importBaseUtilsEntries() {
  const modules = [];
  for (const rel of BASE_UTILS_ENTRIES) {
    // Relative specifier so the vitest pipeline resolves it as ESM (an
    // absolute file:// URL would fall back to Node's CJS parse and fail on
    // the entry's export statement).
    modules.push(await import(`../../${rel}`));
  }
  return modules;
}

/** Install the classic-script global surface onto `w` from imported module namespaces. */
export function attachBaseUtils(w, modules) {
  for (const mod of modules) {
    for (const [name, value] of Object.entries(mod)) {
      try {
        w[name] = value;
      } catch { /* non-writable window property — skip like the original did */ }
    }
  }
}

/** Import + attach in one call (Node realm; window is expected on globalThis). */
export async function installBaseUtilsGlobals() {
  attachBaseUtils((typeof window !== 'undefined' && window) || globalThis, await importBaseUtilsEntries());
}

/** Evaluate each entry as a classic script inside the given window (app-harness realm). */
export async function evalBaseUtilsEntries(w) {
  for (const rel of BASE_UTILS_ENTRIES) {
    const source = await readFile(new URL(rel, NBOSP_BASE), 'utf8');
    w.eval(stripExportStatement(source, rel));
  }
}
