// tests/helpers/novalib-entries.js
//
// Generic loader utilities for NovaLib library entries.
// Base-utils was the first group; worker/fs/boot/package/registry/sandbox
// splits follow the same contract.
//
// An entry is a classic-script-compatible ES module: it installs its public
// surface onto window at load time AND exports the same bindings. Two
// execution modes mirror the two pre-existing harness styles:
//
//   1. ES-module import (vitest pipeline / Node realm):
//      `await importEntries(ids)` returns the module namespaces.
//      `attachEntries(window, modules)` installs the classic-script global
//      surface onto a specific window.
//
//   2. Classic in-realm evaluation (JSDOM window.eval, app-harness style):
//      `await evalEntries(w, ids)` reads each entry source, strips the
//      trailing ES-module export statement, and evals the rest inside the
//      given window. The export statement is the only module-specific syntax
//      an entry is allowed to carry, so the stripped source is exactly the
//      classic-script behavior.
//
// Entry paths resolve through js/libraries/<id>/<entry-from-manifest>.js.

import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const NBOSP_BASE = new URL('../../', import.meta.url);
const EXPORT_LINE_RE = /\nexport \{[^}]*\};?\s*$/;

const manifestCache = new Map();

async function entryPathFor(id) {
  let entry = manifestCache.get(id);
  if (!entry) {
    const manifest = JSON.parse(await readFile(new URL(`js/libraries/${id}/manifest.json`, NBOSP_BASE), 'utf8'));
    entry = manifest.entry;
    manifestCache.set(id, entry);
  }
  return `js/libraries/${id}/${entry}`;
}

export function entryPathsFor(ids) {
  return ids.map(id => `js/libraries/${id}/`);
}

/** Strip the single trailing export statement so the source parses as a classic script. */
function stripExportStatement(source, relPath) {
  const stripped = source.replace(EXPORT_LINE_RE, '\n');
  if (stripped === source || /(^|\n)\s*export\b/.test(stripped)) {
    throw new Error(`library entry has an unexpected export layout: ${relPath}`);
  }
  return stripped;
}

/** Import entries through the vitest/Node ESM pipeline. Returns namespaces in order. */
export async function importEntries(ids) {
  const modules = [];
  for (const id of ids) {
    const rel = await entryPathFor(id);
    // Relative specifier so the vitest pipeline resolves it as ESM (an
    // absolute file:// URL would fall back to Node's CJS parse and fail on
    // the entry's export statement).
    modules.push(await import(`../../${rel}`));
  }
  return modules;
}

/** Install the classic-script global surface onto `w` from imported namespaces. */
export function attachEntries(w, modules) {
  for (const mod of modules) {
    for (const [name, value] of Object.entries(mod)) {
      try {
        w[name] = value;
      } catch { /* non-writable window property — skip like the original did */ }
    }
  }
}

/** Import + attach in one call (Node realm; window is expected on globalThis). */
export async function installLibraryGlobals(ids) {
  attachEntries((typeof window !== 'undefined' && window) || globalThis, await importEntries(ids));
}

/** Read an entry with its trailing export statement stripped — for VM-context
 *  harnesses that runInNewContext the classic script (e.g. recovery-request).
 *  Same stripping rule as evalEntries, delivered as source text. */
export async function readStrippedEntrySource(id) {
  const rel = await entryPathFor(id);
  const source = await readFile(new URL(rel, NBOSP_BASE), 'utf8');
  return stripExportStatement(source, rel);
}

/** Evaluate the stripped entry as a CommonJS-style module: the classic
 *  script runs inside new Function('require','module','exports', ...) with a
 *  require ANCHORED AT THE ENTRY FILE (relative requires inside the entry
 *  resolve exactly like the flat script's own CJS location), and the entry's
 *  `if (typeof module !== 'undefined' && module.exports)` guard populates
 *  module.exports — so the return value is the object the flat's CJS
 *  module.exports carried. Fresh evaluation on every call: the replacement
 *  for tests that used to delete require.cache and re-require the flat
 *  (the ESM cache cannot be busted that way). */
/** Prepare a SYNC factory that freshly evaluates the stripped entry as a
 *  CommonJS-style module (see loadEntryAsCjs). The factory returns the whole
 *  module object (`{ exports }`) so callers pick either the module.exports
 *  surface (flats that had it) or the window attach. */
export async function prepareEntryCjsFactory(id) {
  const { createRequire } = await import('node:module');
  const rel = await entryPathFor(id);
  const source = await readFile(new URL(rel, NBOSP_BASE), 'utf8');
  const stripped = stripExportStatement(source, rel);
  const req = createRequire(new URL(rel, NBOSP_BASE));
  return () => {
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', stripped)(req, mod, mod.exports);
    return mod;
  };
}

/** One-shot convenience: fresh CJS evaluation, returns module.exports. */
export async function loadEntryAsCjs(id) {
  const factory = await prepareEntryCjsFactory(id);
  return factory().exports;
}

/** Evaluate each entry as a classic script inside the given window. */
export async function evalEntries(w, ids) {
  for (const id of ids) {
    const rel = await entryPathFor(id);
    const source = await readFile(new URL(rel, NBOSP_BASE), 'utf8');
    w.eval(stripExportStatement(source, rel));
  }
}

/** Read the on-disk manifest for a library id (tests validate these like the builder). */
export async function readManifest(id) {
  return JSON.parse(await readFile(new URL(`js/libraries/${id}/manifest.json`, NBOSP_BASE), 'utf8'));
}

/** Resolve an entry's source path (for direct file reads). */
export async function entryRelPath(id) {
  return entryPathFor(id);
}

/** Sync twin of loadEntryAsCjs for the CommonJS integration harness
 *  (tests/helpers/env.js), which cannot use top-level await. Same evaluation
 *  contract: stripped entry, entry-anchored require, fresh module each call. */
export function loadEntryAsCjsSync(id) {
  const manifest = JSON.parse(readFileSync(new URL(`js/libraries/${id}/manifest.json`, NBOSP_BASE), 'utf8'));
  const rel = `js/libraries/${id}/${manifest.entry}`;
  const stripped = stripExportStatement(readFileSync(new URL(rel, NBOSP_BASE), 'utf8'), rel);
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', stripped)(createRequire(new URL(rel, NBOSP_BASE)), mod, mod.exports);
  return mod.exports;
}
