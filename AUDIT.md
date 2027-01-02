# Nova UI kit audit

Working notes for an end-to-end audit of the Nova UI kit
(`NBOSP/js/libraries/os.nova-ui/`). Each component is read, screenshotted,
checked for accessibility and checked against the docs. Bugs are reproduced
before they are fixed; one fix, its test and its docs go in one commit on
`main`.

Screenshots are kept out of the repository. They were taken with a small
Playwright harness outside the repo: the kit alone in plain Chromium 143
(Playwright cache; NW.js ships Chromium 160), the real theme table from
`js/apps/shell-ui/desktop.js`, tight crops at deviceScaleFactor 3 with
further zooms into corners, rings and text baselines.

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

The same set after the fixes, on `ecad0b6d`: **7 files passed, 435 tests
passed, 0 failed** (the tests added with each fix account for the
difference; no test was weakened and the conformance allowlist was not
extended).

CI (`ci-novaapp.yml`) also runs the docs contract suite,
`npx vitest run tests/docs.test.js`, which executes every JavaScript
example in the docs in a sandbox. It is not part of the targeted set
above and was run late: on `a5874647` it is **486 passed, 0 failed**
after F33.

Not in the kit scope but noticed: `tests/apps/settings.test.js` fails 23 of
24 tests on the untouched tree as well (the Settings tests predate its move
onto the kit layout); the same count fails after the first fix, which touches
`js/apps/settings/style.css`.

`npm ci` and `node build-apps.mjs` rewrite two tracked files locally
(`js/apps/novaapp-manifest.json` cache keys and the vendored
`os.nova-charts/nova-charts.js` bundle). They are build output and are not
part of any commit in this audit.

What the harness cannot reproduce: NW.js (Node integration, `<webview>`,
native dialogs), the shell's window chrome and the select/date companions'
real popups (the companions are loaded, but their popups are drawn by the
OS). App windows in the host document carry `transform: scale(1)`, so fixed
popups inside them were checked in a transformed container.

## Checklist

Columns are ticked separately: **code** read, **shots** screenshotted and
looked at (rest in all seven themes plus hover, keyboard focus, active,
disabled, long text, no spaces, zero and many items, narrow widths),
**a11y** keyboard, focus, ARIA and contrast checked, **docs** checked against
the source.

| Component | Code | Shots | A11y | Docs | Notes |
|---|---|---|---|---|---|
| nova-button | ✓ | ✓ | ✓ | ✓ | rest, hover, focus, active, disabled, invalid, busy, long label in 7 themes |
| nova-toggle | ✓ | ✓ | ✓ | ✓ | F1: text content drew under the thumb; F14: flipped twice inside a label; fixed in 191b710c and 51421be0 |
| nova-checkbox | ✓ | ✓ | ✓ | ✓ | F14: flipped twice inside a label; fixed in 51421be0 |
| nova-text-field | ✓ | ✓ | ✓ | ✓ | search clear, reveal eye, color, date, number, long and unbreakable values |
| nova-select | ✓ | ✓ | ✓ | ✓ | zero items and 40 items render; F26: options added after a move were ignored; fixed |
| nova-stepper | ✓ | ✓ | ✓ | ✓ | empty field starts at min |
| nova-slider | ✓ | ✓ | ✓ | ✓ | fill without min/max |
| nova-field | ✓ | ✓ | ✓ | ✓ | F11: named the hidden checkbox, not the switch; fixed. Switch and checkbox in 7 themes, label click, click on the control, keyboard |
| nova-row | ✓ | ✓ | ✓ | ✓ | F15: controls arriving after a move were no longer named; fixed. Label and description rows with switch, text field, stepper, select and an action row, hover, focus, long label in 7 themes |
| nova-avatar | ✓ | ✓ | ✓ | ✓ | F12: stale name after a text change; fixed. 3 sizes, label only, empty, nested text, long text in 7 themes; F12 and F16 (long text overflowed the circle) fixed |
| nova-progress | ✓ | ✓ | ✓ | ✓ | bar at 0, 65 and 100 % in 7 themes |
| nova-progress-ring | ✓ | ✓ | ✓ | ✓ | 0, 65, 100 %, without `value`, zoomed arc ends and text |
| nova-empty-state | ✓ | ✓ | ✓ | ✓ | heading, hint and focus ring in 7 themes |
| nova-banner | ✓ | ✓ | ✓ | ✓ | rest, hover, focus and the dismiss button in 7 themes |
| nova-breadcrumb / nova-crumb | ✓ | ✓ | ✓ | ✓ | F27 fixed (b9608d8f); long and unbroken current crumb, hover and focus in 7 themes |
| nova-sheet | ✓ | ✓ | ✓ | ✓ | F23 fixed; content added after a move is adopted in Chromium as well. Panel, close button focus, `placement="bottom"`, without heading and Escape in nova-dark; rest in 7 themes. Children stretch the full panel width (design, left alone) |
| nova-modal | ✓ | ✓ | ✓ | ✓ | F23 and F32 fixed. Dialog, close button focus and backdrop in nova-dark; rest in 7 themes; Escape and the focus trap before and after a move |
| nova-tabs / nova-tab | ✓ | ✓ | ✓ | ✓ | hover, focus and corner in 7 themes. A very long tab label wraps into a tall tab (extreme input, left alone) |
| nova-disclosure | ✓ | ✓ | ✓ | ✓ | F23 fixed; content added after a move is adopted in Chromium as well. Header hover and focus in 7 themes. Body text is secondary by design (left alone) |
| nova-nav / nova-nav-item | ✓ | ✓ | ✓ | ✓ | hover and focus in 7 themes |
| nova-list / nova-list-item | ✓ | ✓ | ✓ | ✓ | selected, disabled, hover and focus in 7 themes; type-to-jump by its tests |
| nova-sidebar | ✓ | ✓ | ✓ | ✓ | full, rail and drawer in the navigation view; the drawer toggle clears the content with the documented markup |
| nova-segmented / nova-segment | ✓ | ✓ | ✓ | ✓ | narrow rows fold as documented |
| nova-radio-group / nova-radio | ✓ | ✓ | ✓ | ✓ | |
| nova-chip / nova-chip-group | ✓ | ✓ | ✓ | ✓ | F6: a label without spaces overflowed the chip; fixed |
| nova-tag-input | ✓ | ✓ | ✓ | ✓ | F6: a tag without spaces overflowed the field; fixed |
| nova-combobox | ✓ | ✓ | ✓ | ✓ | popup misplaced in a transformed ancestor (fixed); duplicate popup ids (fixed); outside click ignored after a move (F22, fixed). Rest, focus ring, popup and corner in nova-dark, rest in 7 themes; the popup stays on screen at the right edge (576–796 of 800); findings F4 F5 F22 |
| nova-virtual-list | ✓ | ✓ | ✓ | ✓ | F28: `scrollToIndex` ignored `align: center`; fixed. 1000 rows and an empty list in 7 themes |
| nova-data-table | ✓ | ✓ | ✓ | ✓ | F3 and F7 fixed (commits above); 40 rows, selection column, aligned column in 7 themes; F8 wording fixed |
| nova-tree | ✓ | ✓ | ✓ | ✓ | data-views sheet in 7 themes (branches open); keyboard and drag by its tests |
| nova-grid-view | ✓ | ✓ | ✓ | ✓ | later tiles not set up, as documented; rest and focus ring in nova-dark, rest in 7 themes |
| nova-tile-grid | ✓ | ✓ | ✓ | ✓ | spans in the layout-panels sheet, 7 themes; no semantics of its own; axe clean in 7 themes; no semantics of its own |
| nova-calendar-view | ✓ | ✓ | ✓ | ✓ | desktop-controls sheet in 7 themes, zoomed corner; keyboard by its tests |
| nova-color-picker | ✓ | ✓ | ✓ | ✓ | `#rrggbb` only, as documented; zoomed corner |
| nova-swatch-picker / nova-swatch | ✓ | ✓ | ✓ | ✓ | broken values render empty |
| nova-rating | ✓ | ✓ | ✓ | ✓ | F17: `change` fired when a key or click left the value as it was; fixed |
| nova-pips-pager | ✓ | ✓ | ✓ | ✓ | F10: `count="0"` crash on an arrow key, and a selection beyond the last pip left no tab stop; fixed |
| nova-toggle-button | ✓ | ✓ | ✓ | ✓ | desktop-controls sheet in 7 themes |
| nova-split-button | ✓ | ✓ | ✓ | ✓ | read once, as documented; split focus ring in 7 themes |
| nova-menu / nova-menu-item | ✓ | ✓ | ✓ | ✓ | open, empty, disabled, long entry, focus and hover in the default theme, open menu in 7 themes; F8 role wording fixed |
| nova-menu-bar | ✓ | ✓ | ✓ | ✓ | bar, focus ring, open menu and an empty menu; 7 themes |
| nova-command-bar | ✓ | ✓ | ✓ | ✓ | desktop-controls sheet in 7 themes |
| nova-popover | ✓ | ✓ | ✓ | ✓ | F29: the context menu closed as soon as the right button was released; fixed. F30: a menu taller than the window did not scroll; fixed. Anchored popovers, the palette and the prompt placed right inside a transformed window, screenshotted in nova-dark and nova-light |
| nova-tooltip | ✓ | ✓ | ✓ | ✓ | misplaced in a transformed ancestor (fixed); opened on the focus of a pointer click (F13); dead after a move in the page (F20); an unbroken word overflowed the tip; all fixed; findings F4 F13 F20 |
| nova-teaching-tip | ✓ | ✓ | ✓ | ✓ | F9, F19 and F18 fixed (resize after a move, placement inside a window, `heading`/`target` changes followed). Open, focus, hover, heading set later, long and unbroken text in 7 themes; F21 (an unbroken word overflowed the tip) fixed |
| nova-toast | ✓ | ✓ | ✓ | ✓ | plain, action and danger toasts, action hover and focus, a stack of them; 7 themes |
| nova-file-drop | ✓ | ✓ | ✓ | ✓ | F31: an unbreakable label drew past the zone; fixed. Rest, hover, focus, disabled and a long label in 7 themes |
| nova-split | ✓ | ✓ | ✓ | ✓ | handle hover and focus in 7 themes; F34 fixed: orientation, range, End, resize |
| nova-wizard / nova-wizard-step | ✓ | ✓ | ✓ | ✓ | three steps, Back disabled on the first, focus ring on Next, a long heading; 7 themes |
| nova-dock | ✓ | ✓ | ✓ | ✓ | layout-panels sheet in 7 themes; no semantics of its own; axe clean in 7 themes; no semantics of its own |
| nova-canvas / nova-viewbox | ✓ | ✓ | ✓ | ✓ | layout-panels sheet in 7 themes; no semantics of its own; axe clean in 7 themes; no semantics of its own |
| nova-relative-panel | ✓ | ✓ | ✓ | ✓ | layout-panels sheet in 7 themes; no semantics of its own; axe clean in 7 themes; no semantics of its own |
| nova-adaptive | ✓ | ✓ | ✓ | ✓ | wide and narrow content in the layout-panels sheet, 7 themes; axe clean in 7 themes; no semantics of its own |
| nova-navigation-view | ✓ | ✓ | ✓ | ✓ | drawer mode opens from its toggle (labelled Navigation); the earlier overlap of the toggle and the content was the harness's own padding |
| nova-list-detail | ✓ | ✓ | ✓ | ✓ | list and detail in 7 themes; `back` by its tests |
| nova-vstack / hstack / zstack / spacer | ✓ | ✓ | ✓ | ✓ | layout-stacks sheet in 7 themes; axe clean in 7 themes; no sideways overflow at 320px |
| nova-grid / center / layout / page / scroll | ✓ | ✓ | ✓ | ✓ | layout-stacks sheet in 7 themes; axe flags nova-scroll as not focusable; Chromium does focus and scroll it from the keyboard |
| helpers (createNova*) | ✓ | ✓ | ✓ | ✓ | F8: `createNovaToggle`'s `signal` is an AbortSignal, not a store signal; docs fixed. F29 and F30 in `createNovaContextMenu` fixed. Captured: prompt, palette, inspector (empty and filled), quick look, hover card, jump list, rubber band, drag reorder, swipe actions, pull to refresh, context menu with shortcut, separator, danger entry and submenu, toast, toggle. Long press, shortcut and undo stack draw nothing; their teardown read and covered by the unit tests; F35–F40 fixed |
| tokens, appearance, seven themes, flags, styles | ✓ | ✓ | ✓ | ✓ | accent parts (button, banner, chip, progress, tabs, toggle) under reduceMotion, highContrast and removeTransparency in the default and flat styles, rest/hover/focus. A very light or very dark accent makes accent-coloured text (a selected tab) low on contrast: the accent is the host's choice (left alone); F41 fixed; reduced motion checked. A host accent colour can still be low contrast |
| tooling (conformance, screenshots, gallery) | ✓ | n/a | n/a | n/a | read; their tests run in the targeted set |
| CSS-only primitives (spinner, badge, card, stack, toolbar, group) | ✓ | ✓ | ✓ | ✓ | css-only sheet, row focus and skeleton corner in nova-dark; rest in 7 themes; axe clean in 7 themes; F42 fixed |
| docs (ui/nova-ui, reference, examples) | ✓ | n/a | n/a | ✓ | F8 fixed; the palette Escape wording was already right. Since: context menu placement and scroll (helpers.md), file-drop wrapping (components.md). F33: the toggle example broke the docs contract suite; fixed |
| consumers of the kit | ✓ | n/a | n/a | ✓ | Settings painted the toggle host; moved to its track; the apps’ own accessibility was not audited |

## Findings

Status is one of: open, fixed (commit), unconfirmed, left alone (why).
Unfixed security issues carry only an id, the component and
"security, open".

| Id | Severity | Component | File:line | How reproduced | Status |
|---|---|---|---|---|---|
| F1 | medium (visual) | nova-toggle | nova-ui.css:309–363 | `<nova-toggle checked>Wi-Fi</nova-toggle>`, the documented and tested markup, wrapped the text inside the 40px switch and spilled it over the rows below (screenshot, all seven themes); stylesheet test added | fixed, 191b710c |
| F2 | low (a11y/docs) | nova-toggle, nova-checkbox | nova-ui.js:181 | `change` was a plain `Event`; components.md promises `event.detail.checked` (failing unit test) | fixed, 463729e9 |
| F3 | medium (a11y) | nova-data-table | nova-ui.js:2847 | two tables on one page: cell ids `nova-table-cell-0-0` repeat and the second table's `aria-activedescendant` resolves to the first table's cell (Chromium and jsdom probes; failing unit test) | fixed, 34a2a21e |
| F4 | medium (visual) | nova-combobox, nova-tooltip | nova-ui.js:3489–3508, 3799–3834 | inside `transform: scale(1)` (every app window) the fixed popup/tooltip opened at the viewport coordinates of its anchor, offset by the container (Chromium probe: anchor at 300,200, popup at 600,446, tooltip at 607,367; failing unit tests) | combobox fixed 96f2a4c8; tooltip fixed 9eba35ae |
| F5 | low (a11y) | nova-combobox | nova-ui.js:3327, 3349 | two comboboxes without an id shared `nova-combobox-listbox`; both `aria-controls` pointed at the first popup (jsdom probe; failing unit test) | fixed, 96f2a4c8 |
| F6 | low (visual) | nova-tag-input, nova-chip | nova-ui.css:1971, 1996 | a tag without spaces longer than the box draws past the input's border (screenshot; stylesheet test) | fixed, af50e213 |
| F7 | low (visual) | nova-data-table | nova-ui.js:2784, 2849 | `align: 'end'` (documented) left-aligned; only `'right'` (examples doc) aligned end (jsdom and Chromium probes; failing unit test) | fixed, ea67370e |
| F8 | docs | several | docs/ | corrected against the source: `createNovaToggle`'s `signal` is an `AbortSignal` (the example used a store signal); `nova-menu`'s popup, not the element, has the `menu` role; the table's first Enter activates and a second one edits; `scrollToIndex` `center` is implemented (F28); `nova-menu-item`'s `shortcut` and `label` were missing from the reference. The palette's Escape wording was already right | fixed, 3a2be2d0 |
| F9 | low | nova-teaching-tip | nova-ui.js:5676–5679 | window resize listener removed on disconnect and never re-added on reconnect (jsdom: one render before, none after a move; failing unit test) | fixed, cf41ad6f |
| F10 | low | nova-pips-pager | nova-ui.js:5636–5640 | `count="0"` then ArrowRight throws `Cannot read properties of undefined (reading 'focus')`, and a `selected` page beyond the last pip after `count` shrinks left no pip in the tab order (jsdom; failing unit tests) | fixed, f13eb80c |
| F11 | low (a11y) | nova-field | nova-ui.js:951–963 | a switch or checkbox inside a field had no `aria-labelledby` and no `aria-describedby`: the hidden form checkbox got the description and the label's `for`; a click on the label text focused that hidden checkbox (jsdom and Chromium probes; failing unit tests) | fixed, b5a077c7 |
| F12 | low (a11y) | nova-avatar | nova-ui.js:2225–2229 | text content changed after connection leaves the old `aria-label` (jsdom: `AL` stays after `textContent = 'GH'`; failing unit test) | fixed, 6a59d0ed |
| F13 | low (a11y) | nova-tooltip | nova-ui.js:3779 | showed on the focus a pointer click gives the anchor as well, which the code comment and docs exclude (jsdom and Chromium probes; failing unit test) | fixed, 69af5b0a |
| F20 | medium | nova-tooltip | nova-ui.js:3839–3857 | after a move in the page a tooltip never opened again, no longer closed on Escape and no longer followed resize or scroll: the teardown removed the anchor and document listeners and the first-connection guard kept them from coming back (jsdom; failing unit test) | fixed, 6448af9a |
| F14 | high (functional) | nova-toggle, nova-checkbox | nova-ui.js:451, 1024–1050 | a control inside any `<label>`, `nova-field`'s included, flipped twice on a mouse click and stayed as it was: the control flipped on its own click, then the label focused the hidden form checkbox and dispatched a trusted click to it, which bubbled into the control and flipped it again (Chromium 143 trace: same task, after the microtask checkpoint; jsdom forwards synchronously; failing unit test). The hidden checkbox was left out of step with the control | fixed, 51421be0 |
| F17 | low | nova-rating | nova-ui.js:5716–5718 | ArrowLeft at 0, ArrowRight at `max` or a click on the star that is already the value fired `change` with the old value (jsdom; failing unit test) | fixed, 2ef780bf |
| F21 | low (visual) | nova-teaching-tip | nova-ui.css:2846 | a word without spaces longer than the 240px tip, and a long unbroken word in a tooltip, draw past the border (screenshots; stylesheet test) | fixed, af50e213 |
| F15 | low (a11y) | nova-row | nova-ui.js:1634–1644, 1675–1678 | after a move the row no longer named controls that arrived later or followed a name the app gave one: the observer was removed by the teardown and the first-connection guard kept it from coming back (jsdom; failing unit test) | fixed, eb2209b0 |
| F26 | low | nova-select | nova-ui.js:765–768, 749 | `<option>`s added after a move stayed outside the inner select and never appeared (jsdom; failing unit test) | fixed, 0b329287 |
| F22 | low | nova-combobox | nova-ui.js:3498, 3705–3707 | after a move the popup stayed open on a click outside the combobox: the document click listener was removed by the teardown and not re-added (jsdom; failing unit test) | fixed, 9310ced7 |
| F23 | medium | nova-sheet, nova-modal, nova-disclosure | nova-ui.js:1402–1416, 1560–1573, 1863–1902 | content appended to a sheet, modal or disclosure after a move stayed outside the panel, dialog or body and did not render inside it: the child observer was removed by the teardown and not re-added (jsdom; failing unit tests) | fixed, b205924c |
| F27 | low (visual) | nova-breadcrumb / nova-crumb | nova-ui.css:1375–1382 | the current crumb with a long name (or one without spaces) stayed as wide as the row and drew past it, its separator cut off at the left (screenshot; Chromium: 474px wide in a 420px row; stylesheet test) | fixed, b9608d8f |
| F28 | low | nova-virtual-list | nova-ui.js:2422–2429 | `scrollToIndex(i, { align: 'center' })` is documented and used in the docs example but centred nothing: `center` fell through to the nearest-row rule (jsdom: 200 instead of 300; failing unit test) | fixed, 9824860d |
| F29 | high (functional) | createNovaContextMenu / nova-popover | nova-ui.js:6707–6714, 6729–6738, 6850–6852; nova-ui.css:1640–1656 | a context menu closed again as soon as the right button was released: Chromium fires `contextmenu` on mousedown (Linux and macOS) and hides a popover whose box does not contain the pointer when it is released; the menu's margin and its 14px rounded corner left the pointer outside the box (Chromium 143 trace: `beforetoggle open` then `beforetoggle closed` before `pointerup`). The first fix put the box 4px past the pointer and still lost the menu at a corner (hit test: the exact corner is outside the rounded box); the inset now follows the menu's radius (7px at 14px) and the flips keep the pointer inside at the other edges. Chromium: a real right click at each edge with a short, a wide, a tall and a wide-and-tall menu leaves it open, and arrows, submenu and Escape work; unit tests updated to the new placement | fixed, a031d4d9 and 1892b00a |
| F30 | medium | createNovaContextMenu / nova-popover | nova-ui.css:1669–1673; nova-ui.js:6742 | a menu taller than the viewport had no height limit and did not scroll, so its lower rows were off the screen and out of reach of the pointer (Chromium: 24 one-line entries make an 840px menu in a 600px window, the last row at 795–827; `max-height: none`, scroll height equal to the client height). The menu built by the helper now carries `nova-context-menu`: the stylesheet caps it at the viewport height minus its margin and lets it scroll, and the flip keeps the capped box on screen (stylesheet test; Chromium after the fix: 0–584, scrolls 838 of 582, every row reachable; a 16-row submenu opens at 4–572) | fixed, 6aa46633 |
| F31 | low (visual) | nova-file-drop | nova-ui.css:1141–1157 | a `label` or `hint` without spaces longer than the zone drew past it on both sides over what lies around (Chromium: a 448px label spans −122..326 in a 180px zone; screenshot; stylesheet test). The zone now wraps its text; docs updated | fixed, df3ed7c4 |
| F32 | medium (a11y) | nova-modal | nova-ui.js:1865–1876, 1957–1971 | an open modal moved in the page lost its modality: the browser drops a `<dialog>`'s modality when it leaves the document, and the reconnect branch of the kit only restored its observer. The dialog stayed open without a backdrop or focus trap and Escape no longer dispatched `close` (Chromium: `:modal` false after a move, Escape `close` once before it and not after; failing unit test with an emulated dialog API). On reconnect an open modal is now closed and shown modally again without reporting a close; Chromium after the fix: `:modal` true, focus inside, Escape dispatches `close` | fixed, ecad0b6d |
| F33 | high (CI) | docs | docs/ui/nova-ui/helpers.md:201–220 | the docs contract suite that CI runs on every push failed on `main` from 3a2be2d0: the rewritten `createNovaToggle` example built an `AbortController`, which the suite's sandbox does not provide, and had dropped the `typeof` guard that its stand-in library needs (1 of 486 examples failed: `AbortController is not defined`); the guard is back and the example is right for real use | fixed, see next commit |
| F18 | low | nova-teaching-tip | nova-ui.js:5799–5806, 5822 | `heading` and `target` are documented attributes, but a change after connection left the old title, the old accessible name and the old place (jsdom; failing unit test); the kit also overwrote an `aria-label` the app gave | fixed, c4154bff |
| F19 | medium (visual) | nova-teaching-tip | nova-ui.js:5818–5819 | inside `transform: scale(1)` (every app window) the fixed tip opened at the viewport coordinates of its target, offset by the window (Chromium probe: target at 340,240, tip at 640,482 instead of 340,282; failing unit test) | fixed, 53d0a71b |
| F16 | low (visual) | nova-avatar | nova-ui.css:1341–1355 | text longer than the circle (`AlexanderandBeatrice`, no spaces) is not cut and draws over its neighbours (screenshot, all seven themes; stylesheet test added) | fixed, 90dc4937 |
| F34 | medium (a11y) | nova-split | nova-ui.js | handle orientation was inverted; without `max` there was no `aria-valuemax`, End did nothing and the arrows pushed the pane past the split; values went stale on resize | fixed |
| F35 | medium (a11y) | createNovaCommandPalette | nova-ui.js | the focused search field did not name the highlighted command | fixed |
| F36 | medium (a11y) | createNovaContextMenu | nova-ui.js | a `listbox` sat between the `menu` and its items; Tab left the menu open | fixed |
| F37 | medium (a11y) | createNovaDragReorder | nova-ui.js | Alt+Arrow from a control inside an item did nothing; moves were not announced; plain items had no tab stop; a mouse drag dropped focus | fixed |
| F38 | low (a11y) | createNovaPullToRefresh | nova-ui.js | the live region had a label and no content | fixed |
| F39 | medium (a11y) | createNovaRubberBand | nova-ui.js | selection was mouse only | fixed |
| F40 | low | nova-teaching-tip | nova-ui.js | the tip did not follow its target on scroll | fixed |
| F41 | low (a11y) | nova-light theme | desktop.js | muted, accent, danger, success and warning text were about 4.2:1 on the hover background | fixed |
| F42 | low (a11y) | nova-spinner and busy controls | nova-ui.css | forced colours closed the ring, hiding the motion | fixed |

## Not verified

- No screen reader was run. Roles, names and live region text were read from
  Chromium's accessibility tree.
- A teaching tip whose target scrolls out of an inner scrolling panel follows
  it and can show outside the panel.
- NW.js and the shell: Node integration, `<webview>`, native dialogs, the
  window chrome, the select and date companions' real popups (the OS
  draws them). Everything here was seen in plain Chromium 143.
- Firefox and Safari: the kit's target is the OS's Chromium; the
  `<dialog>` modality loss after a move was seen in Chromium and the fix
  covers the attribute fallback as well, but no other engine was run.
- The touch helpers (long press, swipe actions, pull to refresh)
  were exercised with the mouse and the keyboard, not with touch events.
- `--states all` (every state, not only rest) was run on a second theme
  only for the toggle, the checkbox and the field; the other sheets have
  their states in nova-dark and their rest state in all seven themes.
- `tests/apps/settings.test.js` fails 23 of 24 on the untouched tree; it
  is outside the kit and was not touched.

## Next step

F34–F42 are fixed; the targeted set passes with 930 tests. The full test suite
was not run for them. Listen to the helpers with NVDA or Orca.
