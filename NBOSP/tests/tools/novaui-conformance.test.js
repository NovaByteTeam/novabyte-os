import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import {
  SUPERSEDED,
  compare,
  countMatches,
  measure,
} from '../../tools/novaui-conformance.mjs';

// ── tools/novaui-conformance.mjs — the superseded-usage ratchet
//
// Every Phase 2 conversion leaves its superseded host pattern behind in
// comments and CSS until the final cleanup pass. The allowlist records
// exactly how many uses remain, per file; the tree may not exceed it. These
// tests pin the matcher's boundary rules, the violation logic, and keep the
// checked-in allowlist in lockstep with the tree (no slack that could mask
// a regression, no stale entries that survive a conversion).

describe('superseded class matcher', () => {
  it('tracks the kit replacements from the progress log', () => {
    expect(SUPERSEDED['modal-overlay']).toBe('nova-sheet');
    expect(SUPERSEDED['empty-state']).toBe('nova-empty-state');
    expect(SUPERSEDED['toast-close']).toBe('nova-banner dismissible');
    expect(Object.keys(SUPERSEDED)).toHaveLength(8);
  });

  it('counts host usage in class strings and CSS selectors', () => {
    expect(countMatches(`createEl('div', { className: 'empty-state' });`, 'empty-state')).toBe(1);
    expect(countMatches(`.empty-state { color: red; }\n.empty-state .hint {}`, 'empty-state')).toBe(2);
  });

  it('never counts the kit element that replaced the pattern', () => {
    // nova-empty-state carries "empty-state" after a hyphen; the lookbehind
    // excludes it, or every converted file would look like a violation.
    expect(countMatches(`<nova-empty-state heading="x"></nova-empty-state>`, 'empty-state')).toBe(0);
    expect(countMatches(`nova-crumb[current]`, 'system-file-dialog-crumb')).toBe(0);
  });

  it('respects word boundaries on both ends', () => {
    expect(countMatches('modal-titlebar', 'modal-title')).toBe(0);
    expect(countMatches('modal-title', 'modal-title')).toBe(1);
    expect(countMatches('data-modal-title-x', 'modal-title')).toBe(0);
  });
});

describe('ratchet comparison', () => {
  it('fails new files and counts above the allowance', () => {
    const violations = compare(
      { 'a/app.js': { 'modal-overlay': 3 } },
      { 'a/app.js': { 'modal-overlay': 2 } },
    );
    expect(violations).toEqual([
      { file: 'a/app.js', className: 'modal-overlay', count: 3, limit: 2, replacement: 'nova-sheet' },
    ]);
    expect(compare({ 'b/new.js': { 'toast-close': 1 } }, {})).toHaveLength(1);
  });

  it('passes at or below the allowance and ignores clean files', () => {
    expect(compare(
      { 'a/app.js': { 'modal-overlay': 2 }, 'b/ok.js': { 'empty-state': 1 } },
      { 'a/app.js': { 'modal-overlay': 2 }, 'b/ok.js': { 'empty-state': 1 } },
    )).toEqual([]);
    expect(compare({}, { 'gone/app.js': { 'modal-overlay': 4 } })).toEqual([]);
  });
});

describe('the checked-in allowlist', () => {
  const allowlistPath = new URL('../../tools/novaui-conformance-allowlist.json', import.meta.url);
  const allowlist = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));

  it('matches the tree exactly: no regressions, no slack, no stale entries', () => {
    const counts = measure();
    // No file may exceed its allowance…
    expect(compare(counts, allowlist)).toEqual([]);
    // …and every allowance must still be earned: an entry that no longer
    // matches the tree (a conversion landed, or counts drifted) means the
    // allowlist has to be rewritten in the same commit.
    for (const [file, byClass] of Object.entries(allowlist)) {
      for (const [className, limit] of Object.entries(byClass)) {
        expect(counts[file]?.[className] ?? 0, `${file}:${className}`).toBe(limit);
      }
    }
    expect(Object.keys(allowlist).length).toBeGreaterThan(0);
  });

  it('only allowlists classes the kit actually replaced', () => {
    for (const byClass of Object.values(allowlist)) {
      for (const className of Object.keys(byClass)) {
        expect(SUPERSEDED[className], className).toBeTruthy();
      }
    }
  });

  it('lives in tools/, not docs/ (the DOC_FILES contract is untouched)', () => {
    expect(allowlistPath.pathname.includes('/docs/')).toBe(false);
    expect(allowlistPath.pathname.endsWith('novaui-conformance-allowlist.json')).toBe(true);
  });
});
