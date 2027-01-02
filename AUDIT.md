# Nova UI audit — recent additions

Working notes for an audit of the Nova UI additions in
`git diff f77476f3..0960f141` (`NBOSP/js/libraries/os.nova-ui/`, the global
scrollbars, the emoji data generator, their gallery section, tests and docs).
Each item is read, screenshotted, checked for accessibility and checked
against the docs. A bug is reproduced before it is fixed; one fix, its test
and its docs go in one commit on `main`.

An earlier audit file (`AUDIT.md`, the end-to-end kit audit) was removed from
`main` in `e29583f6`; this file is new and only covers the additions above.

Screenshots are kept out of the repository. They come from
`NBOSP/tools/novaui-screenshots.mjs` and from a Playwright harness outside
the repo (plain Chromium with stubs, tight crops at deviceScaleFactor 3 or
more).

## Baseline

Targeted tests before any change, on `e29583f6` (Node 24.24, `npm ci`,
`node build-apps.mjs`):

```
npx vitest run tests/platform/core/nova-ui tests/tools/novaui tests/docs.test.js
```

Result: **10 files passed, 966 tests passed, 0 failed** with
`NOVA_CHROMIUM` pointing at a Chromium (the Playwright cache build 143).
Without it the eight find-bar tests in `nova-ui-find.chromium.test.js` are
skipped: 9 files passed, 1 skipped, 958 passed, 8 skipped.

`npm ci` and `node build-apps.mjs` rewrite tracked build output locally:
`js/apps/novaapp-manifest.json` (cache keys) and the vendored
`os.nova-charts/nova-charts.js`. They are restored and never committed. A
third local change after `npm ci` is a finding (N1 below): the install
regenerates `js/libraries/THIRD-PARTY-NOTICES.md` and drops the
`unicode-emoji-json` notice the scope added by hand.

Every test run was preceded and followed by `git stash list` and
`git status`: no stash was ever created.

## Checklist

Columns are ticked separately: **code** read, **shots** screenshotted and
looked at, **a11y** keyboard, focus, ARIA and contrast checked, **docs**
checked against the source.

| Item | Code | Shots | A11y | Docs | Notes |
|---|---|---|---|---|---|
| 1. Split handle (centring, 1px seam, hover/active) | ✓ | ✓ | ✓ | ✓ | rest, hover, focus-visible, active and the three forced classes, horizontal and vertical, at 1.25, 1.5, 2 and 3; rest and hover in 7 themes, each flag alone and all three with the flat style, four accents, RTL with an odd height. N2 fixed: a vertical split never stacked its panes. Left alone: with a near-black accent on a dark theme the hover and focus states of the handle are invisible (the accent paints them) |
| 2. Global scrollbars and `data-nova-native-scrollbar` opt-out (style.css, nova-ui.css, store app) | ✓ | ✓ | ✓ | ✓ | rest, hover and active on both axes, the corner, RTL, the opt-out on an ancestor, on the scroll box and on `<html>`, `scrollbar-color` and `scrollbar-width` set by hand, with and without the host stylesheet, in 7 themes, highContrast with the flat style, a white and a black accent; the kit's own scroll areas (textarea, `nova-scroll`, `nova-virtual-list`, the select popup) and the store's `.store-page` with its stylesheet. Measured in Chromium 143: kit 10px, opt-out and `scrollbar-color` 15px native. No code bug; the docs now say that `scrollbar-color` is inherited. Noted: the project's screenshot tool hides scrollbars (Playwright's `--hide-scrollbars`), and the store app does not open in it |
| 3. `nova-sheet` detents and grabber, sheet z-index | ✓ | ✓ | ✓ | ✓ | each detent on a normal, a short (720×260) and a narrow (320×520) viewport, the grabber at rest, hover, keyboard focus and the forced classes, mid-drag and after the snap, dismissal by ArrowDown and by a drag, a long heading, long content, no heading, RTL, 7 themes, each flag alone and all three with the flat style, a white and a black accent; a FAB and a tooltip next to an open sheet. N3 fixed (a drag that never saw its pointer up); docs corrected: the sheet is a fixed overlay at `z-index: 100`, not top layer; detents were missing from the sheet table and the reference; "no drag-to-dismiss" now has its exception. Left alone: the grabber has no hover style |
| 4. `nova-carousel` including mouse drag | | | | | |
| 5. `nova-hotkey-recorder` | | | | | |
| 6. `nova-emoji-picker` and `tools/generate-emoji-data.mjs` | | | | | |
| 7. `nova-index-scrubber` | | | | | |
| 8. `nova-fab` | | | | | |
| 9. Gallery section, tests, docs, third-party notice, forced-state change in `nova-ui.test.js` | | | | | |
| Known issue: "Searching…" vs "1/1" assertion fails under load | | | | | |
| Known issue: uncommitted work ended up in a git stash | | | | | |

## Findings

Status is one of: open, fixed (commit), unconfirmed, left alone (why).
Unfixed security issues carry only an id, the component and
"security, open".

| Id | Severity | Component | File:line | How reproduced | Status |
|---|---|---|---|---|---|
| N1 | low (licence) | third-party notice | `tools/postinstall-vendor-bundles.mjs`, `js/libraries/THIRD-PARTY-NOTICES.md:545` | `npm ci` regenerates the notice file from its own list and the hand-added `unicode-emoji-json 0.9.0` section (the scope's only licence notice for the inlined emoji table) disappears from the working tree | open |
| N3 | low | `nova-sheet` grabber | `nova-ui.js` `__buildGrabber` (pointermove), `disconnectedCallback` | pressed the grabber, took the sheet out of the page and put it back before releasing: Chromium fires no `pointerup`, `pointercancel` or `lostpointercapture` at a capture target that left the page, so the drag never ended and the panel kept following the unpressed pointer (Chromium 143 probe: 46.07% after the move, 44.83% on the next hover; failing unit test) | fixed, this commit |
| N2 | medium (functional) | `nova-split` | `nova-ui.css:2741` (`nova-split[vertical] .nova-split-handle`) | `components.md` promises that `vertical` "stacks the panes", the handle's vertical rules and the Up/Down keys assume a column, but no rule ever made `nova-split` a column: Chromium shows `flex-direction: row` and a 0 × 7px handle that cannot be seen, hovered or dragged (probe and screenshots; failing stylesheet test) | fixed, f4cc00df |

## Decisions and notes

- (none yet)

## Not verified

- (filled in at the end)

## Next step

Item 4: `nova-carousel`, including the mouse drag (read the code, screenshot
rest, hover, focus, one slide, many slides, narrow and RTL, drag with the
mouse and check the listeners and timers on disconnect and reconnect).
