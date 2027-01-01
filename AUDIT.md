# Nova UI kit audit

End-to-end audit of `NBOSP/js/libraries/os.nova-ui/` (nova-ui.js, nova-ui.css,
manifest.json), its tests, tooling, docs and consumers.

This file is the audit's memory. If work is interrupted: `git pull`, read this
file and `git log`, and resume from "Next step".

Started 2027-01-01 from `main` at `adaa59a1`.

## How to read this file

- **Baseline** — targeted test results before any change.
- **Checklist** — one row per component. Code / screenshots / a11y / docs are
  ticked separately; a row is done only when all four are ticked or a note says
  why not.
- **Findings** — every defect or suspicion. Status is one of: open, fixed (with
  the commit that fixed it), unconfirmed (could not be reproduced, left alone),
  left alone (with the reason).
- **Next step** — exactly what is about to happen next.

Severity: **high** breaks a control or loses user input; **medium** is a wrong
state, a leak, or an accessibility failure on a common path; **low** is a
cosmetic or edge-case defect.

Security findings that are not fixed yet appear here as an id, the component
and "security, open" only. Details are added after the fix is pushed.

## Setup

- `npm ci` in `NBOSP/` (118 packages, 0 vulnerabilities).
- `node build-apps.mjs` builds the `.novaapp` / `.novalib` packages. It rewrites
  the tracked `js/apps/novaapp-manifest.json` with new cache keys; that change
  is a build side effect and is never committed.

## Baseline

Targeted files (the full suite is not run):

```sh
npx vitest run tests/platform/core/nova-ui.test.js \
  tests/platform/core/nova-ui-interactions.test.js \
  tests/platform/core/novaui-libraries.test.js \
  tests/tools/novaui-conformance.test.js \
  tests/tools/novaui-gallery.test.js \
  tests/tools/novaui-screenshots.test.js
```

Result on untouched `main` at `adaa59a1`, before and after `node build-apps.mjs`
(same result both times):

**Test Files  3 failed | 3 passed (6) — Tests  5 failed | 318 passed (323)**

| # | File | Test | Note |
|---|------|------|------|
| B1 | nova-ui.test.js | forced-state classes > pairs each state pseudo-class with its forcing class in the same rule | `nova-text-field input:focus-visible` has no `.nova-focus` pair |
| B2 | nova-ui.test.js | layout primitives > takes every stack and grid gap from the spacing tokens | a layout rule sets `gap: initial` instead of a token |
| B3 | novaui-libraries.test.js | os.nova-rich-text bundle > uses NovaUI prompt for link URLs instead of the native prompt | no `nova-modal` after clicking "Insert link" |
| B4 | novaui-libraries.test.js | os.nova-charts bundle > activates slice paths with Enter and keyboard cursor charts with Space | Enter on a slice path does not fire its click |
| B5 | novaui-conformance.test.js | the checked-in allowlist > matches the tree exactly | `js/apps/appmanager/app.js:modal-overlay` expected 0, allowlist says 1 |

These five fail before any audit change. Each is investigated as a finding
below; a fix must come with its own reproduction.

## Checklist

Paths: `NBOSP/js/libraries/os.nova-ui/nova-ui.js` (4,972 lines) and
`nova-ui.css` (2,530 lines), both read in full before the first change.

### Elements (53)

| Component | Code | Screenshots | a11y | Docs | Notes / findings |
|-----------|:----:|:-----------:|:----:|:----:|------------------|
| nova-button | [ ] | [ ] | [ ] | [ ] | |
| nova-toggle | [ ] | [ ] | [ ] | [ ] | |
| nova-checkbox | [ ] | [ ] | [ ] | [ ] | |
| nova-text-field | [ ] | [ ] | [ ] | [ ] | |
| nova-select | [ ] | [ ] | [ ] | [ ] | |
| nova-stepper | [ ] | [ ] | [ ] | [ ] | |
| nova-slider | [ ] | [ ] | [ ] | [ ] | |
| nova-field | [ ] | [ ] | [ ] | [ ] | |
| nova-segmented / nova-segment | [ ] | [ ] | [ ] | [ ] | |
| nova-radio-group / nova-radio | [ ] | [ ] | [ ] | [ ] | |
| nova-swatch-picker / nova-swatch | [ ] | [ ] | [ ] | [ ] | |
| nova-combobox | [ ] | [ ] | [ ] | [ ] | |
| nova-menu / nova-menu-item | [ ] | [ ] | [ ] | [ ] | |
| nova-tabs / nova-tab | [ ] | [ ] | [ ] | [ ] | |
| nova-list / nova-sidebar / nova-list-item | [ ] | [ ] | [ ] | [ ] | |
| nova-nav / nova-nav-item | [ ] | [ ] | [ ] | [ ] | |
| nova-breadcrumb / nova-crumb | [ ] | [ ] | [ ] | [ ] | |
| nova-disclosure | [ ] | [ ] | [ ] | [ ] | |
| nova-row | [ ] | [ ] | [ ] | [ ] | |
| nova-sheet | [ ] | [ ] | [ ] | [ ] | |
| nova-modal | [ ] | [ ] | [ ] | [ ] | |
| nova-toast | [ ] | [ ] | [ ] | [ ] | |
| nova-tooltip | [ ] | [ ] | [ ] | [ ] | |
| nova-popover | [ ] | [ ] | [ ] | [ ] | |
| nova-banner | [ ] | [ ] | [ ] | [ ] | |
| nova-empty-state | [ ] | [ ] | [ ] | [ ] | |
| nova-progress | [ ] | [ ] | [ ] | [ ] | |
| nova-avatar | [ ] | [ ] | [ ] | [ ] | |
| nova-file-drop | [ ] | [ ] | [ ] | [ ] | |
| nova-split | [ ] | [ ] | [ ] | [ ] | |
| nova-vstack / nova-hstack / nova-zstack | [ ] | [ ] | [ ] | [ ] | |
| nova-grid / nova-center / nova-spacer | [ ] | [ ] | [ ] | [ ] | |
| nova-layout / nova-page / nova-scroll | [ ] | [ ] | [ ] | [ ] | |
| nova-virtual-list | [ ] | [ ] | [ ] | [ ] | |
| nova-data-table | [ ] | [ ] | [ ] | [ ] | |
| nova-tree | [ ] | [ ] | [ ] | [ ] | |

### Helpers and cross-cutting surface

| Area | Code | Screenshots | a11y | Docs | Notes / findings |
|------|:----:|:-----------:|:----:|:----:|------------------|
| createNovaPopover / createNovaContextMenu | [ ] | [ ] | [ ] | [ ] | |
| createNovaDragReorder | [ ] | [ ] | [ ] | [ ] | |
| createNovaToggle / createNovaToast | [ ] | [ ] | [ ] | [ ] | |
| createNovaPrompt / createNovaCommandPalette | [ ] | [ ] | [ ] | [ ] | |
| applyAppearance / applyNativeControls / token bridge | [ ] | [ ] | [ ] | [ ] | |
| Reactive core (defineNovaReactiveProperty, scheduleNovaRender) | [ ] | [ ] | [ ] | [ ] | |
| rovingGroup / makeActivatable / requestFlip | [ ] | [ ] | [ ] | [ ] | |
| Form participation (hidden participants, validation proxy) | [ ] | [ ] | [ ] | [ ] | |
| Seven themes, reduceMotion, highContrast, removeTransparency | [ ] | [ ] | [ ] | [ ] | |
| default and flat styles, custom accent (light and dark) | [ ] | [ ] | [ ] | [ ] | |
| Disconnect / reconnect cleanup across all elements | [ ] | n/a | [ ] | [ ] | |

### Tooling, tests and docs

| Area | Reviewed | Notes / findings |
|------|:--------:|------------------|
| tools/novaui-conformance.mjs + allowlist | [ ] | |
| tools/novaui-screenshots.mjs | [ ] | |
| tools/novaui-gallery/ (gallery.js, live.html, serve-live.mjs) | [ ] | |
| tests/platform/core/nova-ui.test.js | [ ] | |
| tests/platform/core/nova-ui-interactions.test.js | [ ] | |
| tests/tools/novaui-*.test.js | [ ] | |
| docs/ui/nova-ui/* | [ ] | |
| docs/reference/nova-ui.md | [ ] | |
| docs/app/examples/nova-ui*.md | [ ] | |
| Consumers of the kit in js/apps and js/libraries | [ ] | |

## Findings

Filled in as each component is audited. Ids: F-01… for defects, S-01… for
security, D-01… for documentation defects.

### From the baseline

| Id | Sev | Where | How reproduced | Status |
|----|-----|-------|----------------|--------|
| B1 | low | nova-ui.css, forced-state classes | baseline test | open — investigate |
| B2 | low | nova-ui.css, layout gap | baseline test | open — investigate |
| B3 | medium | os.nova-rich-text link prompt | baseline test | open — investigate |
| B4 | medium | os.nova-charts slice keyboard activation | baseline test | open — investigate |
| B5 | low | tools/novaui-conformance-allowlist.json | baseline test | open — investigate |

### Not reproduced in plain Chromium

The screenshot tool renders in plain Chromium with stubs, not NW.js. Anything
that depends on NW.js or the host bridge and could not be checked there is
listed here with the reason.

## Next step

Read nova-ui.css in full, then the tests, tooling and docs; then audit
components newest-first (nova-swatch-picker, nova-row, nova-segmented multiple,
nova-text-field reveal) with tight screenshots.
