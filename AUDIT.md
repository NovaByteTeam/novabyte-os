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

- **CI** (`CI NovaApp Linux x64`): red on `main` before the audit (`adaa59a1`)
  and on every push since, at the step "Validate Chromium runtime probe". It
  asserts that IPC channel handlers in `os.sandbox-ipc` have spec rows in
  `os/package/nbosp-kiosk`, which is outside the kit and untouched here. Because
  the job stops there, its "Run docs contract suite" step never runs in CI;
  that suite and the kit tests pass locally (757 tests in the targeted run).

## Checklist

Paths: `NBOSP/js/libraries/os.nova-ui/nova-ui.js` (4,972 lines) and
`nova-ui.css` (2,530 lines), both read in full before the first change.

### Elements (53)

| Component | Code | Screenshots | a11y | Docs | Notes / findings |
|-----------|:----:|:-----------:|:----:|:----:|------------------|
| nova-button | [x] | [x] | [x] | [x] | D-05; a forced narrow width lets the nowrap label spill over the border (documented: the label never folds) |
| nova-toggle | [x] | [x] | [x] | [x] | no defects; the control table and the Forms section match the code |
| nova-checkbox | [x] | [x] | [x] | [x] | no defects; the control table and the Forms section match the code |
| nova-text-field | [x] | [x] | [x] | [x] | F-17 |
| nova-select | [x] | [x] | [x] | [x] | F-01, F-02, F-34, F-37; open popup at rest, with the keyboard, at two screen edges and in the light theme |
| nova-stepper | [x] | [x] | [x] | [x] | no defects |
| nova-slider | [x] | [x] | [x] | [x] | F-25 |
| nova-field | [x] | [x] | [x] | [x] | F-12 |
| nova-segmented / nova-segment | [x] | [x] | [x] | [x] | F-16 fixed; F-23 left alone |
| nova-radio-group / nova-radio | [x] | [x] | [x] | [x] | F-06, F-07 |
| nova-swatch-picker / nova-swatch | [x] | [x] | [x] | [x] | no defects |
| nova-combobox | [x] | [x] | [x] | [x] | F-03, F-04, D-01; the host is the combobox with `aria-expanded`, the list a `listbox`; filtering, pills and disabled state |
| nova-menu / nova-menu-item | [x] | [x] | [x] | [x] | F-32, D-08 |
| nova-tabs / nova-tab | [x] | [x] | [x] | [x] | no defects |
| nova-list / nova-sidebar / nova-list-item | [x] | [x] | [x] | [x] | no defects |
| nova-nav / nova-nav-item | [x] | [x] | [x] | [x] | no defects |
| nova-breadcrumb / nova-crumb | [x] | [x] | [x] | [x] | F-13; the current crumb carries `aria-current="page"` and leaves the Tab order (Chromium) |
| nova-disclosure | [x] | [x] | [x] | [x] | no defects; the section matches the code (`toggle` with `detail.open`) |
| nova-row | [x] | [x] | [x] | [x] | no defects; the control inside is named from the label in Chromium; the section matches the code |
| nova-sheet | [x] | [x] | [x] | [x] | F-24 fixed; focus is not restored to the opener on close (not promised by the docs, left alone) |
| nova-modal | [x] | [x] | [x] | [x] | F-14, F-15 fixed; a move in the DOM while open keeps it open |
| nova-toast | [x] | [x] | [x] | [x] | F-36; `status` role, named close button with a focus ring, long text wraps, timer cleared on dismiss |
| nova-tooltip | [x] | [x] | [x] | [x] | F-05; flips below the anchor at the top edge (screenshot) |
| nova-popover | [x] | [x] | [x] | [x] | F-26 |
| nova-banner | [x] | [x] | [x] | [x] | no defects; the section matches the code |
| nova-empty-state | [x] | [x] | [x] | [x] | no defects; the section matches the code |
| nova-progress | [x] | [x] | [x] | [x] | no defects; `aria-valuemin/max/now` follow the attributes, `max` defaults to 100 |
| nova-avatar | [x] | [x] | [x] | [x] | no defects; `img` role, name from `label` or the text, sizes 24/34/44 |
| nova-file-drop | [x] | [x] | [x] | [x] | F-08 |
| nova-split | [x] | [x] | [x] | [x] | F-33; horizontal and vertical handle focus rings, drag and keys checked |
| nova-vstack / nova-hstack / nova-zstack | [x] | [x] | n/a | [x] | F-28, F-29, F-38 |
| nova-grid / nova-center / nova-spacer | [x] | [x] | n/a | [x] | F-38; the layout table now matches the properties |
| nova-layout / nova-page / nova-scroll | [x] | [x] | n/a | [x] | screenshots taken; the layout table matches (`collapse` at 480px, worklet fallback) |
| nova-virtual-list | [x] | [x] | [x] | [x] | key handler now leaves keys pressed in row controls alone; rows clip long text without an ellipsis (cosmetic, left alone) |
| nova-data-table | [x] | [x] | [x] | [x] | F-10, F-11, D-03 |
| nova-tree | [x] | [x] | [x] | [x] | F-09 |

### Helpers and cross-cutting surface

| Area | Code | Screenshots | a11y | Docs | Notes / findings |
|------|:----:|:-----------:|:----:|:----:|------------------|
| createNovaPopover / createNovaContextMenu | [x] | [x] | [x] | [x] | F-27 |
| createNovaDragReorder | [x] | n/a | [x] | [x] | F-30 |
| createNovaToggle / createNovaToast | [x] | [x] | [x] | [x] | no defects |
| createNovaPrompt / createNovaCommandPalette | [x] | n/a | [x] | [x] | no defects: palette opens focused, filters, runs on Enter, closes on Escape (Chromium) |
| applyAppearance / applyNativeControls / token bridge | [x] | [x] | [x] | [x] | F-31, D-06: flags written to `data-nova-*` (unit tests); token bridge writes `--nova-*` inline; `applyNativeControls` marks the container and returns a remover; flags are read from the document root only (documented) |
| Reactive core (defineNovaReactiveProperty, scheduleNovaRender) | [x] | n/a | [x] | [x] | exercised by the layout, tree, segmented, slider and progress tests; one draw per turn, property-only data, non-arrays read as empty |
| rovingGroup / makeActivatable / requestFlip | [x] | n/a | [x] | [x] | the roving group is rebuilt on reconnect (radio group, swatch picker), a crumb's activatable state follows `current` (F-13), `beforechange` veto and busy are tested on toggle and checkbox |
| Form participation (hidden participants, validation proxy) | [x] | n/a | [x] | [x] | real form in Chromium: FormData, required toggle and field, reportValidity focus, requestSubmit all correct |
| Seven themes, reduceMotion, highContrast, removeTransparency | [x] | [x] | [x] | [x] | strip of every control kind in the seven themes, the three flags and flat style (DSF 3, all viewed): text, borders, selection and the error state stay legible; reduceMotion is a no-op in a still by nature; F-31 found with a kit-only probe |
| default and flat styles, custom accent (light and dark) | [x] | [x] | [x] | [x] | flat: no elevation, 4px control radius, stronger border; near-white and near-black accents: on-accent text follows the token everywhere; the toggle thumb is fixed white and only merges with the track under a near-white accent (cosmetic, no fix) |
| Disconnect / reconnect cleanup across all elements | [x] | n/a | [x] | [x] | document and window listeners are removed on disconnect (combobox, tooltip, menu, context menu) and re-attached on reconnect; observers disconnected (select, menu, charts); rich text parks its document |

### Tooling, tests and docs

| Area | Reviewed | Notes / findings |
|------|:--------:|------------------|
| tools/novaui-conformance.mjs + allowlist | [x] | B5, F-21: the allowlist was rewritten from the tree, dropping three stale entries; `node tools/novaui-conformance.mjs` passes |
| tools/novaui-screenshots.mjs | [x] | F-22: `--gallery` captured the gallery unstyled; the kit stylesheets are installed first now |
| tools/novaui-gallery/ (gallery.js, live.html, serve-live.mjs) | [x] | reviewed as the largest consumer; its `aria-label` on selects and steppers now reaches the controls (F-37) |
| tests/platform/core/nova-ui.test.js | [x] | 226 tests pass; 35 added during the audit |
| tests/platform/core/nova-ui-interactions.test.js | [x] | 42 tests pass; 5 added during the audit |
| tests/tools/novaui-*.test.js | [x] | conformance and screenshots suites pass (targeted run) |
| docs/ui/nova-ui/* | [x] | every page read against the source: components, helpers, tokens, declaring, styling, things, troubleshooting, index, companions (D-01 to D-09) |
| docs/reference/nova-ui.md | [x] | inventory checked element by element against the registry and the source (D-07) |
| docs/app/examples/nova-ui*.md | [x] | every attribute, property and event detail in both examples checked against the source (D-07) |
| Consumers of the kit in js/apps and js/libraries | [x] | 69 files outside the kit use its tags (settings, appmanager, novareg, email, browser, users, packages and the gallery); none reads the menu host's ARIA state, shows a markup toast without a `duration`, or depends on behaviour changed by a fix; charts and rich-text bundles regenerated from their sources (F-19, F-20) |

## Findings

Filled in as each component is audited. Ids: F-01… for defects, S-01… for
security, D-01… for documentation defects.

### Defects and suspicions

Reproduced with a failing test (jsdom unless noted) or a screenshot before the
fix. Hashes are filled in on the update after the fix commit.

| Id | Sev | Component | Where | How reproduced | Status |
|----|-----|-----------|-------|----------------|--------|
| F-01 | high | nova-select | nova-ui.js `NovaSelect.attributeChangedCallback` | choose option B, set `disabled` → value became "" | fixed in b60ea6d6 |
| F-02 | medium | nova-select | nova-ui.js `NovaSelect.__moveOptions` | `value="b"` with option B appended after connection → first option selected | fixed in b60ea6d6 |
| F-03 | high | nova-combobox | nova-ui.js `NovaCombobox.connectedCallback` (keydown on input and host) | ArrowDown moves two options; Backspace removes two pills; confirmed in Chromium | fixed in 5343a0e7 |
| F-04 | medium | nova-combobox | nova-ui.js `NovaCombobox.connectedCallback` (document click) | listener added on connect, never removed | fixed in 5343a0e7 |
| F-05 | medium | nova-tooltip | nova-ui.js `NovaTooltip.connectedCallback` (document keydown) | listener added on connect, never removed | fixed in d5013fb3 |
| F-06 | medium | nova-radio-group | nova-ui.js `NovaRadioGroup.connectedCallback` | move the group in the DOM → arrow keys stop working | fixed in d5013fb3 |
| F-07 | low | nova-radio | nova-ui.js `NovaRadio.attributeChangedCallback` | `disabled` added after connection → `aria-disabled="false"` | fixed in d5013fb3 |
| F-08 | low | nova-file-drop | nova-ui.js `NovaFileDrop.attributeChangedCallback` | `disabled` added after connection → still a Tab stop, no `aria-disabled` | fixed in d5013fb3 |
| F-09 | medium | nova-tree | nova-ui.js `NovaTree.__onClick` | numeric ids → click sets the active row to 0, ArrowDown starts from the top | fixed in 08e28539 |
| F-10 | high | nova-data-table | nova-ui.js `NovaDataTable.__navigate`, `NovaVirtualList.__scrollByKey` | ArrowLeft in the inline editor closes it; Home/End/arrows in it reached the virtual list's scroll handler, which rebuilt the rows; Enter fired a second `cellactivate` | fixed in 08e28539 |
| F-11 | low | nova-data-table | nova-ui.js `NovaDataTable.__navigate` | ArrowRight on a resize handle also moved the cell cursor; Enter on a sort button fired `cellactivate` | fixed in 08e28539 |
| F-12 | low | nova-field | nova-ui.js `NovaField.connectedCallback` | two fields without `id` shared the message id `nova-field-message`, so `aria-describedby` on the second control named the first field's text; an `id` given after connection was not followed | fixed in 6ab078e7 |
| F-13 | low | nova-crumb | nova-ui.js `NovaCrumb.connectedCallback` | `current` removed after connection → no role, not focusable; a crumb made current later kept its Tab stop | fixed in 6ab078e7 |
| F-14 | high | nova-modal | nova-ui.js `NovaModal` dialog click handler | click on the panel's own padding fires `close` (Chromium) | fixed in e51ffc8c |
| F-15 | medium | nova-modal | nova-ui.js `NovaModal.__syncShow` | `open=false; open=true` in one tick → `close` fires while open (Chromium) | fixed in e51ffc8c |
| F-16 | medium | nova-segment | nova-ui.css focus rule | selected segment: inset accent ring on an accent fill → no visible focus ring (screenshot + computed style) | fixed in d49306e9 |
| F-17 | low | nova-text-field | nova-ui.css inner input outline reset | baseline B1: the reset was keyed on `:focus-visible`, which the forced-state test cannot pair; it is keyed on `:focus` now | fixed in d49306e9 |
| F-18 | low | layout test | nova-ui.test.js gap-token regex | baseline B2: `--nova-stack-gap: initial` read as `gap: initial` (test false positive) | fixed in d49306e9 |
| F-19 | medium | os.nova-rich-text | js/libraries/os.nova-rich-text/nova-rich-text.js (generated from tools/vendored-src/nova-rich-text.js) | baseline B3: native `prompt()` used although docs promise the NovaUI prompt. Cause: the bundle is generated from tools/vendored-src, earlier fixes were made in the built bundle only, and the regeneration in e49e7335 discarded them (also the content kept across a move in the DOM). Ported to the source and regenerated | fixed in 9e4b0953 |
| F-20 | medium | os.nova-charts | js/libraries/os.nova-charts/nova-charts.js (generated from tools/vendored-src/nova-charts.js) | baseline B4: keyboard `chartclick` removed (e49e7335) while docs and test still promise it. Same cause as F-19; also lost and now restored: `legendtoggle`, categorical axis labels, plain clicks reaching `chartclick`, and the focus outline on a slice | fixed in 9e4b0953 |
| F-21 | low | conformance allowlist | tools/novaui-conformance-allowlist.json | baseline B5: three entries (appmanager modal-overlay and modal-title, settings empty-state) no longer matched the tree after conversions; the allowlist is rewritten from the tree, which only removes entries | fixed in e851bd87 |
| F-22 | medium | screenshot tool | tools/novaui-screenshots.mjs `--gallery` | gallery fixture declares no `uses`, so the launcher injects no kit stylesheet; every gallery capture was unstyled (screenshot + document probe). The tool now installs the kit stylesheets and exposes window.NovaUI before opening the gallery, as live.html does | fixed in c6a65bec |
| F-24 | medium | nova-sheet | nova-ui.js `NovaSheet` Tab handler | a `display:none` control still reports tabIndex 0, so Tab left the `aria-modal` panel for the page behind it (real key presses in Chromium) | fixed in e51ffc8c |
| F-25 | low | nova-slider | nova-ui.js `NovaSlider.__syncProgress` | a slider without `min`/`max` showed the thumb at the native 50% but no filled track; an existing test expected the empty fill | fixed in d49306e9 |
| D-05 | low | docs | docs/ui/nova-ui/components.md nova-button, nova-slider | `primary` was documented as white text (it is the on-accent color); the slider's 0–100 default range was undocumented | fixed in d49306e9 |
| F-26 | medium | nova-popover | nova-ui.css `nova-popover[popover]` | anchored within its own height of any window edge, the popover opened entirely off screen (measured in Chromium at five edges) | fixed in 15f392cb |
| F-27 | medium | createNovaContextMenu | nova-ui.js `onContextMenu` | a right-click near the right or bottom edge put the menu off screen; it now opens leftwards or upwards from the pointer | fixed in 15f392cb |
| F-28 | low | nova-hstack, nova-vstack | nova-ui.js `NovaLayoutBase.__applyAttribute` | `min-item-size="120"` was passed through as the unitless `120`, which made the `flex` declaration invalid and the attribute inert; `120px` worked | fixed in 594f82db |
| F-29 | low | nova-hstack `collapse` | nova-ui.css container query | in a collapsed row of auto height the content `nova-pane` gets `flex: 1 1 0%` and `overflow: auto`, so it shows nothing; needs a definite height; no app uses `collapse` | left alone |
| F-30 | low | createNovaDragReorder | nova-ui.js `onKeyDown` | moving a focused node in the DOM drops its focus, so an Alt+Arrow reorder left the user on the page body (Chromium); the moved child is refocused | fixed in 27a5e2d8 |
| F-31 | medium | nova-ui.css appearance flags | `:root[data-nova-transparency="reduced"], :root[data-nova-contrast="high"]` rule | with `transparentSurfaces: false` or `highContrast: true` the rule only removed the panel blur; `--nova-bg-elevated` kept the theme alpha (80% in nova-dark, 22% in the kit fallback), so every menu, select, combobox, popover, tooltip, toast and dialog panel showed the page through it with no blur (computed style and screenshot, host-variable and guest-token paths); the accessibility setting made panels harder to read. Elevated surfaces now take the opaque base surface, as the OS host does in this mode | fixed in 64880985 |
| D-06 | low | docs | docs/ui/nova-ui/helpers.md applyAppearance, tokens.md | `highContrast` was documented as switching to the high-contrast colors (the kit changes no colors; they come from the tokens) and `transparentSurfaces` as removing transparent backgrounds (before F-31 it removed only the blur); both rows and the attribute list now say what happens, and that the flags are read from the document root only | fixed in 64880985 |
| D-07 | low | docs | docs/ui/nova-ui/styling.md, docs/reference/nova-ui.md, docs/app/examples/nova-ui.md | styling.md listed `nova-split` and `nova-row` among CSS-only primitives with no JavaScript (both are script-handled elements) and said a hardcoded `--bg-base` breaks when the theme changes (sandboxed pages never receive `--bg-base`; only `--nova-*` is delivered); the reference inventory omitted `nova-list-item`'s `value`, said `collapse(id)` opens nodes, and called `tokens` a map (it is a frozen array); the overlay example implied a disclosure fires `close` (it fires `toggle`) | fixed in d5d371bb |
| F-32 | low | nova-menu, nova-menu-item | nova-ui.js `NovaMenu.connectedCallback`, `__onScroll`, `NovaMenuItem` | `aria-haspopup`/`aria-expanded` sat on the host's `group` role, where assistive technology ignores them, instead of the trigger button; two menus without an `id` shared the popup id `nova-menu-popup`; a scroll dismissal hid the popup while a menu item still had the focus, so the focus fell to the page; setting `disabled` on a `nova-menu-item` after connecting (or adding one later) never reached the popup. The trigger now owns the state and points at a unique popup id, a scroll returns the focus to the trigger, and item changes are mirrored (jsdom tests) | fixed in 6077842f |
| D-08 | low | docs | docs/ui/nova-ui/components.md nova-menu | the focus promise covered outside clicks (focus stays where the click landed) and scrolling (before F-32 the focus was lost); the section now states both and that items may change after connecting | fixed in 6077842f |
| F-33 | low | nova-split | nova-ui.js `NovaSplit.__syncHandle` | the divider is a focusable `separator` but advertised `ArrowLeft ArrowRight` even when `vertical` (it answers Arrow Up/Down then), `aria-orientation` never followed a later `vertical` change, and the range required of a focusable separator (`aria-valuemin`, `aria-valuemax`, `aria-valuenow`) was missing | fixed in 11018f8a |
| F-34 | low | nova-select, nova-stepper, nova-slider | nova-ui.css `nova-select select:focus` rule | the wrapper draws the kit focus ring, but the native control inside kept the browser's own ring, so keyboard focus showed a white ring inside the blue one on all three (text field and combobox had the reset; these did not). Seen at DSF 3 with real Tab presses | fixed in f0e06d50 |
| F-35 | low | nova-stepper | nova-ui.css `nova-stepper input::-webkit-inner-spin-button` | the number input kept the browser's spin buttons, a second pair of steppers inside the 64px field that also pushed the number off centre | fixed in f0e06d50 |
| F-36 | low | nova-toast | nova-ui.js `NovaToast.show()` | the element documents a default `duration` of 5000 ms, but a toast written in markup and shown with `show()` read the missing attribute as 0 and never dismissed; `createNovaToast` was unaffected because it always writes the attribute. A missing attribute now means five seconds; `duration="0"` still pins the toast (fake-timer test) | fixed in 21e7c6d7 |
| F-37 | medium | nova-text-field, nova-select, nova-stepper, nova-slider, nova-field | nova-ui.js `novaMirrorLabel`, `NovaField.__pointAtLabel` | the guides name these controls with `aria-label` on the element (a dozen examples, the gallery too), but the element has no role and the native control inside received nothing, so every one of them was an unnamed control for assistive technology (measured in Chromium: inner `aria-label` null, `labels` 0); `nova-combobox` was fine. A stepper inside `nova-field` was also unnamed, because the field's `<label>` binds to the stepper's first button. `aria-label`/`aria-labelledby` are now mirrored onto the inner control and follow later changes without removing a name `nova-row` or `nova-field` wrote; the field points a stepper's input at its label and binds the label to it with `for`, so a click on the label focuses the input (jsdom tests, Chromium probe) | fixed in 5ce00359 |
| F-38 | low | nova-grid, nova-center, nova-hstack, all layout elements | nova-ui.js `defineLayoutProperties` calls | the layout table promises a property for every attribute, but `columns`, `fill`, `collapse`, `container` and `layoutPriority` had none, so assigning them did nothing (Chromium probe: attribute stays null) | fixed in da5c5142 |
| D-09 | low | docs | docs/ui/nova-ui/components.md "Errors, defaults and stacking" | the stacking paragraph put the dropdown lists at `z-index: 40` with menu popups; the select, date-time and combobox lists are fixed at the browser's maximum like tooltips and toasts | fixed in 50a220ea |
| D-04 | low | docs | docs/ui/nova-ui/components.md nova-tree | "your objects are never mutated" did not hold for an uncancelled `nodemove`, whose default reparents the array passed as `items`; the tree section now says so | fixed in d5013fb3 |
| D-01 | low | docs | docs/ui/nova-ui/components.md nova-combobox | text said the list closes after each choice with `multiple`; the code keeps it open. Backspace shortcut undocumented | fixed in 5343a0e7 |
| D-03 | low | docs | docs/ui/nova-ui/components.md nova-data-table | text said sorting is done by the app and to reassign `items`; the table sorts its own view, and reassigning `items` clears the selection | fixed in 08e28539 |
| D-02 | low | docs | docs/reference/system-libraries.md | generated catalog stale after dependency bumps (lucide, rich-text, vlist); the docs suite CI runs is red on main | fixed in 97887590 |
| F-23 | low | nova-segmented | nova-ui.css | stretched control with long labels overflows its container | unconfirmed — no doc claim; left alone unless a consumer hits it |

Notes on things checked and found correct so far: nova-swatch-picker and
nova-swatch (reconnect rebuilds the roving group; unparsable colours leave an
empty disc), nova-row (label, description, action, wrapped controls, no-space
labels), nova-text-field reveal and search clear (icons, readonly/disabled
buttons, long values, native types).

## Not reproduced in plain Chromium

The screenshots were taken in plain Chromium 143 (Playwright), not the
NW.js runtime the OS ships with, and with the fallback fonts of the
container (no Segoe UI). Not checked, with the reason:

- The appearance bridge from the real host (`window.nova.appearance`) to a
  sandboxed guest: `applyAppearance` was exercised with a payload shaped like
  the host's (`ipc.js` `getPublicAppearance`) on a plain page instead.
- The OS file picker and native `<dialog>` rendering under NW.js, and the
  webview sandbox path for library loading.
- `nova-layout`'s CSS Layout API worklet (`flow`, `circular`,
  `equal-width`): Chromium was launched without the layout worklet flag, so
  only the documented fallbacks were seen.
- The OS host's own `.no-glass` (high contrast) mode leaves `--bg-elevated`
  translucent for kit popups in trusted host-DOM apps, because no
  `data-nova-contrast` attribute is written there; that lives in
  `NBOSP/style.css`, outside the kit, and was not changed.
- Real assistive technology: accessible names and states were checked as
  computed roles and attributes, not with a screen reader.

## Next step

None. Every checklist row is ticked and every finding is resolved or
explained above.
