# Nova UI kit audit

Working notes for an end-to-end audit of the Nova UI kit
(`NBOSP/js/libraries/os.nova-ui/`). Each component is read, screenshotted,
checked for accessibility and checked against the docs. Bugs are reproduced
before they are fixed; one fix, its test and its docs go in one commit on
`main`.

Screenshots are kept out of the repository.

## Baseline

Targeted tests before any change, on `17a0041c` (Node 24, `npm ci`,
`node build-apps.mjs`):

```
npx vitest run tests/platform/core/nova-ui.test.js \
  tests/platform/core/nova-ui-interactions.test.js \
  tests/platform/core/nova-ui-desktop.test.js \
  tests/platform/core/novaui-libraries.test.js \
  tests/tools/novaui-conformance.test.js \
  tests/tools/novaui-gallery.test.js \
  tests/tools/novaui-screenshots.test.js
```

Result: **7 files passed, 398 tests passed, 0 failed.**

`npm ci` and `node build-apps.mjs` rewrite two tracked files locally
(`js/apps/novaapp-manifest.json` cache keys and the vendored
`os.nova-charts/nova-charts.js` bundle). They are build output and are not
part of any commit in this audit.

## Checklist

Columns are ticked separately: **code** read, **shots** screenshotted and
looked at, **a11y** keyboard, focus, ARIA and contrast checked, **docs**
checked against the source.

| Component | Code | Shots | A11y | Docs | Notes |
|---|---|---|---|---|---|
| nova-button | | | | | |
| nova-toggle | | | | | |
| nova-checkbox | | | | | |
| nova-text-field | | | | | |
| nova-select | | | | | |
| nova-stepper | | | | | |
| nova-slider | | | | | |
| nova-field | | | | | |
| nova-row | | | | | |
| nova-avatar | | | | | |
| nova-progress | | | | | |
| nova-progress-ring | | | | | |
| nova-empty-state | | | | | |
| nova-banner | | | | | |
| nova-breadcrumb / nova-crumb | | | | | |
| nova-sheet | | | | | |
| nova-modal | | | | | |
| nova-tabs / nova-tab | | | | | |
| nova-disclosure | | | | | |
| nova-nav / nova-nav-item | | | | | |
| nova-list / nova-list-item | | | | | |
| nova-sidebar | | | | | |
| nova-segmented / nova-segment | | | | | |
| nova-radio-group / nova-radio | | | | | |
| nova-chip / nova-chip-group | | | | | |
| nova-tag-input | | | | | |
| nova-combobox | | | | | |
| nova-virtual-list | | | | | |
| nova-data-table | | | | | |
| nova-tree | | | | | |
| nova-grid-view | | | | | |
| nova-tile-grid | | | | | |
| nova-calendar-view | | | | | |
| nova-color-picker | | | | | |
| nova-swatch-picker / nova-swatch | | | | | |
| nova-rating | | | | | |
| nova-pips-pager | | | | | |
| nova-toggle-button | | | | | |
| nova-split-button | | | | | |
| nova-menu / nova-menu-item | | | | | |
| nova-menu-bar | | | | | |
| nova-command-bar | | | | | |
| nova-popover | | | | | |
| nova-tooltip | | | | | |
| nova-teaching-tip | | | | | |
| nova-toast | | | | | |
| nova-file-drop | | | | | |
| nova-split | | | | | |
| nova-wizard / nova-wizard-step | | | | | |
| nova-dock | | | | | |
| nova-canvas / nova-viewbox | | | | | |
| nova-relative-panel | | | | | |
| nova-adaptive | | | | | |
| nova-navigation-view | | | | | |
| nova-list-detail | | | | | |
| nova-vstack / hstack / zstack / spacer | | | | | |
| nova-grid / center / layout / page / scroll | | | | | |
| helpers (createNova*) | | | | | |
| tokens, appearance, seven themes, flags, styles | | | | | |
| tooling (conformance, screenshots, gallery) | | | | | |
| docs (ui/nova-ui, reference, examples) | | | | | |
| consumers of the kit | | | | | |

## Findings

Status is one of: open, fixed (commit), unconfirmed, left alone (why).
Unfixed security issues carry only an id, the component and
"security, open".

| Id | Severity | Component | File:line | How reproduced | Status |
|---|---|---|---|---|---|
| — | — | — | — | — | — |

## Next step

Read the rest of `nova-ui.js`, `nova-ui.css`, the tests, the tooling and the
docs, then start the component-by-component audit with `nova-button`.
