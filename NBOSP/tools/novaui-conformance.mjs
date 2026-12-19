#!/usr/bin/env node
// NovaUI conformance ratchet.
//
// Each Phase 2 conversion supersedes host-built patterns with kit
// primitives (the list lives in NOVAUI-PROGRESS.md and in SUPERSEDED
// below). This script ratchets those leftovers: a superseded class may
// appear at most as often as the allowlist in
// tools/novaui-conformance-allowlist.json permits, per file. Conversions
// shrink their entry; new uses — or a converted surface regressing — fail
// the run with a nonzero exit.
//
// Usage (from NBOSP/):
//   node tools/novaui-conformance.mjs            # check against the allowlist
//   node tools/novaui-conformance.mjs --report   # print every count
//   node tools/novaui-conformance.mjs --update   # rewrite the allowlist from the tree
//
// Matching is boundary-aware on purpose: "empty-state" must not match the
// kit's own nova-empty-state tag, and "modal-title" must not match
// "modal-titlebar" — a lookbehind/ahead on word and hyphen characters does
// both. False negatives (a use the regex misses) are acceptable — the
// ratchet only has to tighten, never loosen.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NBOSP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWLIST_PATH = path.join(NBOSP_DIR, 'tools', 'novaui-conformance-allowlist.json');

// Superseded host patterns and the kit primitive that replaced them.
export const SUPERSEDED = Object.freeze({
  'modal-overlay': 'nova-sheet',
  'modal-title': 'nova-sheet header (.nova-title)',
  'system-file-dialog-title': 'nova-sheet header (.nova-title)',
  'system-file-dialog-crumb': 'nova-crumb',
  'system-file-dialog-crumb-sep': 'nova-crumb CSS separators',
  'system-file-dialog-crumb-current': 'nova-crumb[current]',
  'toast-close': 'nova-banner dismissible',
  'empty-state': 'nova-empty-state',
});

// Every source the shell and its apps actually ship: app trees plus the
// host page and its stylesheet. Test sources are not scanned — they pin
// contracts and legitimately name superseded classes.
function scanTargets(root = NBOSP_DIR) {
  const appsDir = path.join(root, 'js', 'apps');
  const targets = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|html|css)$/.test(entry.name)) targets.push(full);
    }
  };
  if (fs.existsSync(appsDir)) walk(appsDir);
  for (const name of ['index.html', 'style.css']) {
    const full = path.join(root, name);
    if (fs.existsSync(full)) targets.push(full);
  }
  return targets;
}

// Occurrences of a superseded class in one source string. The lookbehind
// excludes hyphen-preceded compounds (nova-empty-state, launchpad-no-
// results) and the lookahead excludes longer host class names sharing the
// prefix (modal-titlebar). CSS class selectors (.foo) and JS class
// strings both match.
export function countMatches(source, className) {
  const pattern = new RegExp(`(?<![\\w-])${className}(?![\\w-])`, 'g');
  return (source.match(pattern) || []).length;
}

// { file: { class: count } } for the whole tree.
export function measure(root = NBOSP_DIR) {
  const counts = {};
  for (const file of scanTargets(root)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const className of Object.keys(SUPERSEDED)) {
      const n = countMatches(source, className);
      if (n > 0) {
        const key = path.relative(root, file);
        (counts[key] ??= {})[className] = n;
      }
    }
  }
  return counts;
}

// Violations = counts above the allowlist. A file/class pair missing from
// the allowlist is treated as allowed zero.
export function compare(counts, allowlist) {
  const violations = [];
  for (const [file, byClass] of Object.entries(counts)) {
    const allowed = allowlist[file] ?? {};
    for (const [className, n] of Object.entries(byClass)) {
      const limit = allowed[className] ?? 0;
      if (n > limit) {
        violations.push({ file, className, count: n, limit, replacement: SUPERSEDED[className] });
      }
    }
  }
  return violations;
}

function main() {
  const argv = process.argv.slice(2);
  const report = argv.includes('--report');
  const update = argv.includes('--update');
  const counts = measure();
  const allowlist = fs.existsSync(ALLOWLIST_PATH)
    ? JSON.parse(fs.readFileSync(ALLOWLIST_PATH, 'utf8'))
    : {};

  if (update) {
    fs.writeFileSync(ALLOWLIST_PATH, `${JSON.stringify(counts, null, 2)}\n`);
    console.log(`allowlist rewritten: ${Object.keys(counts).length} files, ${Object.values(counts).reduce((n, byClass) => n + Object.values(byClass).length, 0)} entries`);
    return;
  }

  const violations = compare(counts, allowlist);
  if (report || violations.length) {
    for (const [file, byClass] of Object.entries(counts)) {
      for (const [className, n] of Object.entries(byClass)) {
        const limit = allowlist[file]?.[className] ?? 0;
        const mark = n > limit ? ' OVER' : '';
        console.log(`${file}  ${className}=${n} (allowed ${limit})${mark}`);
      }
    }
  }
  if (violations.length) {
    for (const v of violations) {
      console.error(`SUPERSEDED REGRESSION: ${v.file} uses ${v.className} x${v.count} (allowed ${v.limit}) — replace with ${v.replacement}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`novaui conformance: ${Object.keys(counts).length} files with superseded usage, all within the allowlist`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
