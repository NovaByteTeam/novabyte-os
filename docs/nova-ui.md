# NovaUI kit (`os.nova-ui`)

NovaUI is the UI kit that ships with NovaByte OS. It gives your app design
tokens that follow the user's theme, a set of custom elements for the
controls most apps need (buttons, switches, lists, dialogs, banners), and a
few helpers for patterns that markup alone can't express. You use it for
your own app's interface. Nothing requires it: plain HTML and your own CSS
work fine, and the kit only pays off when you want your app to look and
behave like the rest of the OS without rebuilding focus handling, keyboard
support and ARIA roles yourself.

`os.nova-ui` is the core of the framework. The heavier or more specialised
pieces are companion libraries that belong to NovaUI too. You add only the
ones you need to `uses`:

| Library | What it adds |
|---|---|
| `os.nova-rich-text` | The `<nova-rich-text>` editor. See [`nova-rich-text.md`](nova-rich-text.md). |
| `os.nova-charts` | The `<nova-chart>` element for line, area, bar, pie, donut and sparkline charts. See [`nova-charts.md`](nova-charts.md). |
| `os.nova-vlist` | A virtual list for rows of different heights (§8). |
| `os.lit-html` | Templates for your own app's DOM: lit-html's `html`, `render` and directives such as `repeat` (§8). |
| `os.lucide` | The Lucide icon set and the functions that turn icons into `<svg>` elements (§8). |
| `os.signals-core` | Signals for your own app state (§8). |
| `os.nova-store` | Binds signals to elements with one cleanup call (§8). |

## Visual gallery

The in-repo NovaUI Gallery is the visual catalog for the kit: it includes live
token specimens, core element states, layout and data widgets, the
interactive additions (combobox, toasts, tooltips, resizable splits,
editable tables, draggable trees, forms and the command palette), and the
chart, rich-text, icon and variable-height-list companions. Run
`node tools/novaui-gallery/serve-live.mjs` from `NBOSP`, then open
`http://127.0.0.1:5173/tools/novaui-gallery/live.html`. Utility companions
such as lit-html and signals are intentionally not represented as UI.

| | |
|---|---|
| Library id | `os.nova-ui` |
| API version | `1` |
| Files | `nova-ui.js` (elements and helpers), `nova-ui.css` (tokens and element styles) |
| Export | `NovaUI` (frozen namespace object) |
| Dependencies | none at app level |
| Runs in | webview and iframe app pages |

## Contents

- [Visual gallery](#visual-gallery)
- [1. Declaring and importing](#1-declaring-and-importing)
- [2. Design tokens](#2-design-tokens)
- [3. Components](#3-components)
  - [CSS-only primitives](#css-only-primitives)
  - [Common interaction patterns](#common-interaction-patterns)
- [4. Helpers](#4-helpers)
- [5. Styling rules](#5-styling-rules)
- [6. Things that trip people up](#6-things-that-trip-people-up)
- [7. Troubleshooting](#7-troubleshooting)
- [8. App state, templates, icons and variable-height lists](#8-app-state-templates-icons-and-variable-height-lists)

The library is versioned. An app that declares `api: 1` keeps working for
as long as the 1.x line exists, and a breaking change ships as a new API
version that you opt into by raising the number. The `api` value is checked
when the package is installed, so a manifest asking for a version the OS
can't provide fails at install instead of breaking at render time.

## 1. Declaring and importing

Dependencies go in the manifest's `uses` array. System libraries (every id
that starts with `os.`) are pinned by API version and must not carry a
signer or hash. Third-party libraries are the opposite: pinned by signer
and the SHA-256 of the exact `.novalib` bytes, with no `api`.

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 }
  ]
}
```

Once your manifest declares `uses`, the runtime defines
`window.NovaLibraries` in your app's page. The import resolves to the
library's module namespace, so destructure the named export. Calling
helpers on the namespace itself throws.

```js
// The manifest declared: uses: [{ id: 'os.nova-ui', api: 1 }]
const kit = await NovaLibraries.import('os.nova-ui');
const NovaUI = kit?.NovaUI;
if (typeof NovaUI?.createNovaToggle === 'function') {
  document.querySelector('#panel').appendChild(
    NovaUI.createNovaToggle({ label: 'Wi-Fi', checked: true, onChange() {} }),
  );
} else {
  // Bare HTML without the loader, or a test harness: render a plain control.
  document.querySelector('#status').textContent = 'NovaUI unavailable; using fallback controls';
}
```

Keep a plain fallback for contexts where the loader never arrives, such as
a test harness that loads your HTML on its own. The kit changes how a
control looks and announces itself, not what it means, so both paths should
behave the same.

An app that declares third-party libraries in `uses` must be signed by a
trusted signer. Apps that use only `os.*` libraries do not need a third-party
signature. Libraries are resolved when the package is installed; see
[`build.md`](build.md) for signing and [section 7](#7-troubleshooting) for
related errors.

## 2. Design tokens

The kit styles itself with `--nova-*` custom properties, bridged from the
OS theme variables. Style your own UI with the kit tokens and it follows
the user's theme and appearance settings without any code on your side.
The host variables are only one part of the token set: the kit also defines
spacing, typography, control sizing, focus, motion, and component-size tokens.
Those are CSS tokens, not entries in `NovaUI.tokens`; that object contains
only the host-to-kit appearance mappings.

| OS theme variable | Kit token |
|---|---|
| `--bg-base` | `--nova-bg` |
| `--bg-elevated` | `--nova-bg-elevated` |
| `--bg-sunken` | `--nova-bg-sunken` |
| `--bg-hover` | `--nova-bg-hover` |
| `--text-primary` | `--nova-text` |
| `--text-secondary` | `--nova-text-2` |
| `--text-muted` | `--nova-text-muted` |
| `--text-danger` | `--nova-danger` |
| `--text-success` | `--nova-success` |
| `--text-warning` | `--nova-warning` |
| `--accent` | `--nova-accent` |
| `--accent-hover` | `--nova-accent-hover` |
| `--accent-muted` | `--nova-accent-muted` |
| `--text-on-accent` | `--nova-on-accent` |
| `--border-subtle` | `--nova-border-subtle` |
| `--border-default` | `--nova-border` |
| `--border-strong` | `--nova-border-strong` |
| `--r-xs` | `--nova-r-control` |
| `--r-sm` | `--nova-r-sm` |
| `--r-md` | `--nova-r-md` |
| `--r-lg` | `--nova-r-lg` |
| `--shadow-sm` | `--nova-elevation-1` |
| `--shadow-md` | `--nova-elevation-2` |
| `--shadow-lg` | `--nova-elevation-3` |
| `--font-ui` | `--nova-font` |
| `--font-size` | `--nova-font-size` |
| `--t-fast` | `--nova-t-fast` |
| `--t-normal` | `--nova-t` |

The rest of the stylesheet tokens have built-in defaults and can be
overridden in app CSS when a component needs a deliberate size adjustment:

| Purpose | Tokens |
|---|---|
| Borders and elevation | `--nova-border-width`, `--nova-elevation-0` through `--nova-elevation-3` |
| Spacing and responsive sizing | `--nova-space-1` through `--nova-space-8`, `--nova-grid-min` |
| Type | `--nova-font-size-caption`, `--nova-font-size-title`, `--nova-font-weight-selected`, `--nova-font-weight-title`, `--nova-line-height` |
| Controls | `--nova-control-height`, `--nova-checkbox-size`, `--nova-switch-width`, `--nova-switch-height`, `--nova-switch-inset`, `--nova-switch-thumb`, `--nova-slider-track`, `--nova-slider-thumb`, `--nova-stepper-width`, `--nova-textarea-min-height` |
| Status and data visuals | `--nova-badge-size`, `--nova-spinner-size`, `--nova-spinner-cycle`, `--nova-spinner-track`, `--nova-progress-height`, `--nova-progress-indeterminate`, `--nova-progress-cycle`, `--nova-progress-idle-opacity`, `--nova-avatar-size` |
| Layout and overlays | `--nova-toolbar-height`, `--nova-sidebar-width`, `--nova-overlay`, `--nova-blur` |
| Focus, motion and disabled state | `--nova-disabled-opacity`, `--nova-focus-ring-width`, `--nova-focus-ring-offset`, `--nova-focus-ring-offset-field`, `--nova-focus-ring-inset`, `--nova-focus-ring-color`, `--nova-t-slow` |

`NovaUI.tokens` lists the kit side of that map, and
`NovaUI.applyAppearance(overrides, root?)` writes appearance overrides as
inline custom properties on a root element. Sandboxed apps get the theme
through the appearance bridge, which exposes a whitelisted subset of these
tokens (never the glass or blur variables) and applies them to your page's
root. The bridge follows theme and accent changes, and applies reduced-motion
and reduced-transparency settings to NovaUI components.

For app-specific styling, set a documented `--nova-*` token on your page or
component ancestor. Use the OS-mapped tokens for colors and typography; the
kit's other tokens (for example `--nova-space-6`,
`--nova-control-height`, and `--nova-focus-ring-width`) are useful for
matching its spacing and sizing. Avoid redefining a mapped token globally
unless the whole app should intentionally diverge from the active OS theme.

`NovaUI.applyNativeControls(root)` opts an app root into NovaUI styling for
its existing native buttons, text fields, selects, textareas and choice
controls. It returns a cleanup function that restores the root's previous
opt-in attribute. NovaByte's trusted built-in apps that declare `os.nova-ui`
in `uses` receive this automatically at launch; the native nodes are kept in
place so existing event handlers and app-specific layout styles continue to
work.

Apps using `os.nova-ui` also get NovaByte's custom popup for native
`<select>` elements by default. Add `data-nova-native-select` to a select or
an ancestor to keep the browser's native popup for that control or subtree.
Native `date`, `time`, `datetime-local` and `month` inputs also use kit-styled
pickers by default. Add `data-nova-native-picker` to an input or ancestor to
keep the browser's native picker. The custom time editor follows the locale's
`clockFormat` setting (defaulting to 12-hour time), using scrollable value
columns and showing AM/PM when set to 12-hour time.

Three page-appearance data attributes change how the kit renders. Their selectors are
`:root` rules, so set these attributes on `document.documentElement` to
affect the page. `applyAppearance` writes them to its `root` argument;
passing a subtree scopes token overrides there, but does not activate the
root-only motion, contrast, transparency or style rules.

- `data-nova-motion="full|reduced"` selects normal motion or zero-duration
  transitions and animations. `applyAppearance` writes `reduced` when
  `reduceMotion` is true and `full` otherwise.
- `data-nova-contrast="normal|high"` reflects the system's contrast setting.
  `applyAppearance` writes `high` when `highContrast` is true and `normal`
  otherwise; high contrast also disables NovaUI panel blur.
- `data-nova-transparency="full|reduced"` controls NovaUI's frosted panels.
  The appearance bridge writes `reduced` when `transparentSurfaces` is false
  or high contrast is enabled.
- `data-nova-style="flat"` selects the flat style: no elevation, stronger
  borders, tighter radii.

## 3. Components

The interactive and data elements register from `nova-ui.js`. They are
light-DOM custom elements, so token variables cascade into them and you can
add your own classes for layout. Attributes drive behavior; only properties
listed below are supported property APIs. CSS-only primitives are described
separately because they do not have JavaScript behavior. The compact
attribute and event inventory is in
[`api-reference.md`](api-reference.md#10-novaui-kit--components-and-helpers).

### Actions and input

- `nova-button`: a push button. `disabled` blocks activation.
  `invalid` adds the danger border and sets `aria-invalid="true"` without
  blocking activation. Click, Enter and Space all activate it. `busy` blocks
  activation, sets `aria-busy` when present at connection and shows a small
  decorative spinner before the label (the primary variant tints it to
  match); keep `aria-busy` in sync if you change the state later.
  `variant` picks a preset treatment: `variant="primary"` fills the button
  with the accent color, `variant="danger"` colors the label with the
  danger token.
- `nova-toggle`: a switch with `role="switch"`. `checked` works as an
  attribute and a property, `aria-checked` stays in sync, and user flips
  emit `change`. A programmatic `checked` write does not emit a user
  `change` event. `disabled` blocks flips. A cancelable
  `beforechange` event fires first with `detail.checked` set to the
  proposed state — call `event.preventDefault()` to veto the flip — and
  the `busy` attribute blocks click and keyboard activation, sets
  `aria-busy` and shows a spinner in place of the thumb.
- `nova-checkbox`: `role="checkbox"` with the same `checked`, `disabled`,
  `change`, `beforechange` and `busy` contract as `nova-toggle` (the
  spinner replaces the box). The label is the element's text. A checked
  write made by your code updates its announced state but does not emit a
  user `change` event.
- `nova-text-field`: a text input wrapper. Attributes map onto the inner
  input (`type`, `value`, `placeholder`, `maxlength`, `min`, `max`, `step`,
  `readonly`, `invalid`, `disabled`), `input` and `change` events pass
  through with the custom element as the event target, and `focus()` and
  `select()` forward to the inner input. The
  date and time types (`date`, `time`, `datetime-local`, `month`) keep their
  native value formats. In apps with NovaUI's picker support they use the
  themed picker by default; `data-nova-native-picker` opts out.
- `nova-select`: a select wrapper with `value`, `disabled` and `change`.
  Put native `<option>` elements inside it. The `value` property and
  attribute reflect the selected option; user selection emits `change`.
- `nova-combobox`: a searchable listbox for lists too long to scroll. Set
  `placeholder` for the hint text and put `<option>` children in it, or
  assign an `items` array of `{ value, label }` objects. Typing filters the
  options (label and value both match, case-insensitively); ArrowDown and
  ArrowUp move through the filtered list, Enter chooses, Escape closes and
  Backspace removes the last pill in multiple mode. With the `multiple`
  attribute, chosen values render as removable pills: clicking a pill's ×,
  or Backspace on an empty input, removes it. The selection is
  `selectedValues` (an array property); `value` is the single value, or a
  JSON array string in multiple mode. Both fire `change` on user edits.
- `nova-stepper`: a number field with increment and decrement buttons.
  Takes `value`, `min`, `max`, `step`, `disabled`, `invalid` and
  `placeholder`, and fires `input` while editing and `change` on commit.
  The buttons apply the configured step and clamp to `min`/`max`.
- `nova-field`: a labelled field shell. The `label` attribute supplies a
  real label for the control inside it. Put one control in each field; this
  lets a click on the label focus that control.
- `nova-slider`: a slider built on an inner native range input, with
  `value`, `min`, `max`, `step` and `disabled`. It fires `input` while
  dragging and `change` on commit, and keeps its fill in sync through
  `--nova-slider-progress`. The inner range control provides the slider
  role and the keyboard behavior; give the slider an accessible name with a
  surrounding `nova-field` or `aria-label`.

### Form participation

The input controls wrap real form controls, so they participate in a
surrounding `<form>` natively. `name`, `required` and `pattern` (and
`min`, `max`, `step`, `maxlength` where they apply) forward to the inner
input or select, which means `new FormData(form)` collects every kit
control, Enter submits the form, and `checkValidity()` / `reportValidity()`
on the element answer through the browser's own constraint validation.
`nova-checkbox` and `nova-toggle` carry no inner form control, so they
keep a hidden checkbox in sync instead: a checked control submits its
`value` attribute (default `on`), an unchecked one submits nothing, exactly
like a native checkbox. An app can therefore write a plain `<form>` of kit
controls and read it with the platform's FormData:

```html
<form id="setup">
  <nova-field label="Document title">
    <nova-text-field name="title" required></nova-text-field>
  </nova-field>
  <nova-checkbox name="publish" value="yes">Publish immediately</nova-checkbox>
  <nova-slider name="zoom" value="60"></nova-slider>
  <nova-button variant="primary">Save</nova-button>
</form>
```

```js
document.querySelector('#setup').addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.target);
  if (!event.target.checkValidity()) return;
  console.log(data.get('title'), data.get('publish'), data.get('zoom'));
});
```

### Feedback and status

- `nova-progress`: a determinate bar. `value` and `max` are clamped and
  announced through `aria-valuenow`, `aria-valuemin` and `aria-valuemax`.
  Without `value`, it is indeterminate. Add an accessible name when the
  progress is meaningful to assistive technology. The fill follows
  `--nova-progress`.
- `nova-empty-state`: an empty panel with `heading` and `hint`
  attributes and room for actions in its content.
- `nova-banner`: an inline notice. `variant` picks the style (`info`,
  `success`, `warning`, `danger`). `dismissible` renders a dismiss button,
  with its accessible name from `dismiss-label` (default: "Dismiss"). The
  button fires `dismiss`; your app handles whether and when to remove the
  banner. For transient messages that float over the app, use `nova-toast`.
- `nova-toast`: a floating transient notice for in-app feedback ("Copied
  to clipboard", "Item archived") that should not clutter the OS
  notification centre. Toasts stack bottom-right in a shared region the
  element manages itself. `variant` picks the accent stripe (`info`,
  `success`, `warning`, `danger`), `duration` sets the auto-dismiss
  timeout in milliseconds (default `5000`; `0` keeps it until dismissed),
  and the × button or Escape fires `dismiss` and removes the toast. The
  usual way to show one is the helper:
- `nova-tooltip`: a hover/focus hint anchored to another element. `for`
  names the anchor's id (the same pattern as `nova-popover`), `placement`
  picks the side (`top`, the default, `bottom`, `left`, `right`) and
  `delay` delays the show in milliseconds (default `400`; `0` shows
  immediately). Hover and focus both open it; leaving the anchor or Escape
  closes it. The text is the element's content. Unlike a `title` attribute
  it is keyboard reachable and styled by the theme.
- `nova-avatar`: initials in a circle. You compute the initials and put
  them in the text content. The element adds `role="img"` and an accessible
  name from `label` or the initials. `size` picks a variant (`small`, the
  default, or `large`). An avatar with no name stays unnamed and respects
  an explicit `aria-hidden`.

### Navigation

- `nova-list` with `nova-list-item` children: a selectable list. Items
  manage `selected` and `disabled`, selection is exclusive within the list,
  and selecting a different item fires `select` with `detail.value`.
  Arrow keys move focus within the list; Enter or Space selects the focused
  item. The selected item is announced with `aria-selected`.
- `nova-sidebar`: a vertical navigation shell for windowed apps, built on
  the list contract. Like `nova-list`, its role is `listbox`; use it for a
  single-choice collection, not as a substitute for a navigation landmark.
- `nova-tabs` with `nova-tab` children: a tab row with roving tabindex.
  Arrow keys move keyboard focus; click, Enter or Space activates a tab.
  Activation fires `select`. The app owns the associated tab panels and
  should expose their selected/hidden state.
- `nova-breadcrumb` with `nova-crumb` children: a path bar. Separators are
  generated by CSS, `current` marks the present segment (plain text, not a
  button), and the other crumbs fire `select` with `detail.value` on
  activation. Set `disabled` on a crumb to remove it from interaction.
- `nova-nav` with `nova-nav-item` children: app-level navigation in a
  navigation landmark. Selecting a different item makes it exclusive
  within the group and fires `select` with `detail.value`.

### Containers and overlays

- `nova-sheet`: a modal surface. The element is the backdrop, and the
  built-in panel carries `role="dialog"`, `aria-modal="true"` and focus.
  The `heading` attribute renders a header row with a close button. Open
  it by setting `open`. Escape, a backdrop click and the close button all
  dispatch `close`, and your app decides what closing means.
- `nova-modal`: the focus-trapping dialog variant of the same contract,
  with `open`, `heading` and `close`.
- `nova-disclosure`: a collapsible section. `heading` renders the summary
  control, `open` reflects the state, and user toggling flips `open` itself
  and then dispatches `toggle` with `detail.open`. Set `open` back in
  response to the event if your app needs to control the panel state, for
  example to confirm before collapsing.
- `nova-popover`: an anchored popover. `for` names the anchor element's id
  and `placement` picks the side. Create it through
  `NovaUI.createNovaPopover` so positioning and dismissal are wired up.
- `nova-segmented` with `nova-segment` children: a radio-style group of
  mutually exclusive buttons. The group fires `change` after the selection
  moves.

### Layout elements

The layout elements are real custom elements configured with attributes,
which they map onto `--nova-*` custom properties. Listed layout properties
are camel-cased mirrors of their hyphenated attributes (for example
`minItemSize` mirrors `min-item-size`); not every supported attribute has a
property mirror.

- `nova-vstack` and `nova-hstack`: vertical and horizontal flex rows.
  `gap`, `align`, `justify` and (on hstack) `wrap` configure them. A value
  is a preset name (`tight`, `normal`, `loose`), a bare number (px) or any
  CSS length. `min-item-size` gives every child an intrinsic basis, so the
  row or column wraps once the space drops under it.
- `nova-zstack`: children layered in one grid cell (place them all on top
  of each other); `align` and `justify` position the layers.
- `nova-spacer`: the flexible gap that pushes siblings apart (`flex: 1`).
- `nova-grid`: a responsive card grid. The columns presets (`columns="2"`
  through `columns="6"`) keep their fixed repeats, and `min-item-size`
  drives `repeat(auto-fit, minmax(min, 1fr))` so the column count follows
  the available width.
- `nova-center`: centers its content on both axes; `align` and `justify`
  override the defaults, and `fill` stretches it to the full height.
- `expand` makes `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-center`,
  `nova-grid` or `nova-spacer` grow to fill available space. `fixed` applies
  to `nova-vstack` and `nova-hstack` to prevent shrinking. `layout-priority`
  applies to `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-grid` and
  `nova-center`; a higher value lowers that element's shrink ratio relative
  to its siblings.
- `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-grid` and
  `nova-center` support the opt-in `container` attribute, which turns the
  element into a query container. A `nova-hstack` marked `collapse` changes
  to a column when its nearest container is 480px wide or narrower. Do not
  add `container` unless you need container queries; inline-size containment
  affects intrinsic sizing.

```html
<nova-vstack gap="normal">
  <nova-hstack align="center">
    <strong>Library</strong>
    <nova-spacer></nova-spacer>
    <nova-button id="new-item">New item</nova-button>
  </nova-hstack>
  <nova-grid min-item-size="180">
    <nova-card>First item</nova-card>
    <nova-card>Second item</nova-card>
  </nova-grid>
</nova-vstack>
```

`nova-card` in this example is a CSS-only surface, not a registered
behavioral component.

`nova-layout` is the optional CSS Layout API upgrade for three arrangements:
`type="flow"` stacks children vertically with the configured gap,
`type="circular"` places children around a circle, and
`type="equal-width"` gives each child an equal-width slot in a row. Without
CSS Layout API support or if the worklet cannot load, `flow` and
`circular` fall back to a vertical flex stack, while `equal-width` falls
back to an equal-column grid. The fallback stays usable; only the circular
arrangement is unavailable without the worklet.

### Data widgets

The data widgets render large lists without writing layout or
virtualization code. All are light DOM, styled by the kit tokens, and all
render content as text or prepared nodes — they never build HTML from
strings.

- `nova-virtual-list`: fixed-row-height windowing. Set the `items`
  property (an array) and a `renderItem` callback (return a string or a
  node; strings become text nodes), tune `row-height` (default 36px) and
  `overscan` (default 3 rows), and
  only the visible window plus the overscan exists in the DOM. Rows are
  `role="listitem"` with `aria-setsize` and `aria-posinset`. Focus the
  list, then use Up/Down to scroll by three rows, Page Up/Down by about a
  viewport, and Home/End to reach either end. `visibleRange` reports the
  current `{ first, last }` row indexes, and `scrollToIndex(index, options)`
  brings a row into view (`options.align` may be `"nearest"`, `"start"` or
  `"end"`).
- Rows of different heights (chat messages, mail, cards) need
  `createVariableList` from `os.nova-vlist` instead; see §8.
- `nova-data-table`: a sortable grid built on the virtual list. Set
  `columns` (`{ key, label, sortable, align, width, editable }` objects)
  and `items` as properties. Each column's `key` selects a field from each
  item; `label` is the header, `width` is a CSS width, `align` is `left`,
  `center` or `right`, and `editable` opts the column into inline editing.
  A sortable header changes the table's `sortKey` and `sortDir` (`"asc"`
  or `"desc"`) and sorts a copy of the input array. `sortchange` has
  `{ key, dir }` in its detail. The keyboard cursor moves with arrows,
  Home/End, and Page Up/Down; Enter or Space emits `cellactivate` with
  zero-based `{ row, col, item }`. The active cell is announced through
  `aria-activedescendant`.
  Interaction attributes extend the same grid without new elements:
  - `selectable` prepends a checkbox column. Each row's checkbox toggles
    that row and the header's checkbox toggles every row; either way a
    `selectionchange` event reports `{ selectedRows, selectedItems }`
    (zero-based indexes into the sorted view and the corresponding item
    objects). The selection is also the `selectedRows` property.
  - `editable` (with per-column `editable: true`) turns on inline cell
    editing. Double-click a cell, or press Enter twice / F2 on it, to swap
    the text for an input. Enter or blur commits and fires `cellchange`
    with `{ index, key, value, previous, item }`; Escape cancels. The item
    objects are never mutated — your app applies the change it accepts.
  - `resizable-columns` adds a drag edge to each header. Dragging or
    focusing the edge and pressing the arrow keys resizes the column and
    fires `columnresize` with `{ key, width }`.
  - `reorderable-columns` makes headers draggable. Dropping one header on
    another reorders the columns and fires `columnreorder` with
    `{ order, from, to }`.
- `nova-tree`: a `role="tree"` from the `items` property (plain
  `{ id, label, children, expanded }` objects). Arrow keys move the
  cursor, Right expands or enters the first child, Left collapses or jumps
  to the parent, Home/End jump, and Enter or Space selects. Clicking a row
  also selects it; clicking its disclosure chevron toggles its children.
  `select` carries `{ id, item }`; keyboard expansion/collapse fires
  `expand` with `{ id, expanded }`. Selection is exposed as the
  `selectedId` property, and `expand(id)`, `collapse(id)` and `toggle(id)`
  drive expansion programmatically without dispatching user events.
  `expanded: false` starts a parent collapsed; expansion changes are kept
  internally and never written back into your item objects. IDs should be
  unique within the tree.
  The `draggable-tree` attribute adds drag-and-drop reparenting: rows
  become draggable, dropping a row on another fires a cancelable
  `nodemove` with `{ id, from, to }` (`from` is the dragged node's current
  parent), and — unless your app calls `event.preventDefault()` — the
  element re-parents the node inside its own copy of the items. A drop
  onto the node itself or into its own subtree is refused, so a branch can
  never become its own child. Handle `nodemove` and call
  `preventDefault()` when your app owns the data and must persist the
  change itself.

```js
const table = document.querySelector('nova-data-table');
table.columns = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'size', label: 'Size', sortable: true, align: 'right' },
];
table.items = [
  { name: 'Report.txt', size: 1200 },
  { name: 'Archive.zip', size: 8400 },
];
table.addEventListener('sortchange', event => {
  console.log(event.detail.key, event.detail.dir);
});
table.addEventListener('cellactivate', event => {
  openRecord(event.detail.item);
});
```

`nova-virtual-list` and `nova-data-table` recreate their rendered window
when data or scroll position changes. Keep row-specific state in your app
data, not in generated row nodes.

### CSS-only primitives

These tags are styled by `nova-ui.css` but are not registered by the
library and have no built-in events or state management. They are useful
for composing app markup; supply native semantics where appropriate.

| Element | Use |
|---|---|
| `nova-spinner` | Decorative loading indicator. Pair it with visible or screen-reader text that explains what is loading. `size="large"` selects the larger size. Under reduced motion its animation stops, like every other kit animation. |
| `nova-badge` | Compact status or count label. `variant="danger"` and `variant="neutral"` change its treatment; `dot` makes a dot marker, so provide an accessible name or mark it decorative as appropriate. |
| `nova-card` | Static elevated content surface. Put headings, body content and actions in its light DOM. |
| `nova-stack` | Simple vertical flex stack; `gap="tight"` or `gap="loose"` adjusts spacing. |
| `nova-split` / `nova-pane` | Fill-height split layout. `nova-pane` scrolls its own content; give the parent a bounded height. Add `resizable` to `nova-split` for a user-resizable divider (see below). |
| `nova-toolbar` | Horizontal toolbar surface with aligned children. |
| `nova-group` / `nova-row` | Grouped rows with separators, useful for settings and detail lists. |
| `.nova-app`, `.nova-title`, `.nova-caption` | Page typography and surface classes. Add `nova-app` to the page root to apply the page defaults. |
| `.nova-input`, `.nova-textarea` | Styling for native text inputs and textareas, including focus and invalid states. These styles are available without `applyNativeControls`. |

For the native input styles, set `aria-invalid="true"` for invalid
controls. To opt existing native buttons and choice controls into NovaUI
styling, use `applyNativeControls` (§2 and §4); that helper adds the
required opt-in attribute to a root and returns a cleanup function.

### Resizable split panes

`nova-split` with the `resizable` attribute grows a draggable divider
between its panes, the way a mail client or file manager sidebar resizes.
Dragging the handle sets the first pane's size; the handle is a real
`role="separator"` in the tab order, so keyboard users get the same
control: the arrow keys step by `step` pixels (default 10), Home snaps to
the minimum and End to the maximum. `min` and `max` bound the size in CSS
pixels (defaults: 80 and unbounded), and every change dispatches `resize`
with `detail.pixels`. `vertical` swaps the orientation for stacked panes.

```html
<nova-split resizable min="120" max="360">
  <nova-pane id="sidebar">…</nova-pane>
  <nova-pane>…</nova-pane>
</nova-split>
```

```js
const split = document.querySelector('nova-split');
split.addEventListener('resize', () => {
  // Persist the size the user chose.
  saveSetting('sidebarWidth', split.querySelector('nova-pane').offsetWidth);
});
```

### Common interaction patterns

Use the component event as the user-action signal and properties/attributes
as the current state. Events bubble, so a form or list parent can handle
them without attaching a listener to every child.

```html
<nova-field label="Display name">
  <nova-text-field id="display-name" placeholder="Name"></nova-text-field>
</nova-field>
<nova-list id="views">
  <nova-list-item value="recent" selected>Recent</nova-list-item>
  <nova-list-item value="shared">Shared</nova-list-item>
</nova-list>
```

```js
const field = document.querySelector('#display-name');
const views = document.querySelector('#views');

field.addEventListener('input', () => {
  console.log(field.value);
});
views.addEventListener('select', event => {
  console.log('Selected view:', event.detail.value);
});
```

For form submission, read each field's `value` property and validate it in
the app. These wrappers are not native form-associated custom elements:
they do not automatically submit with a `<form>` or participate in native
constraint validation. Use explicit labels, names, error messages and
validation state in your form.

## 4. Helpers

The frozen `NovaUI` object exposes the elements plus the patterns that need
more than markup:

| Helper | Purpose |
|---|---|
| `applyAppearance(overrides, root?)` | Write appearance overrides as inline custom properties on a root element. |
| `applyNativeControls(root)` | Apply NovaUI tokens and control states to native form controls below an app root. Returns a cleanup function. |
| `createNovaPopover(target, options)` | Build an anchored popover with outside-click dismissal. Returns a handle with `destroy()`. |
| `createNovaContextMenu(target, items)` | Attach a right-click and keyboard context menu of actions. Returns a handle with `destroy()`. |
| `createNovaToggle(options)` | Build a label and switch row. `label` is the text and also the switch's `aria-label` unless `ariaLabel` overrides it. Also takes `checked`, `disabled`, `busy`, `rowClass` and `labelClass` for your own row styling, an optional `signal` for lifecycle cleanup, `onChange(next)`, which receives the new state, and an optional `onBeforeChange(next)` — return `false` there (or cancel the element's `beforechange` event) to veto the flip. The kit never stores anything; what a flip means is up to your app. |
| `createNovaDragReorder(container, options)` | Keyboard and pointer list reordering. Returns a handle with `destroy()`. |
| `createNovaToast(options)` | Show a floating toast. Takes `message` (required), `variant` (`info`, the default, `success`, `warning`, `danger`), `duration` in milliseconds (default 5000, `0` pins it), `dismissLabel` and an optional `onDismiss` callback; returns the `nova-toast` element, which is already shown and stacked. Prefer this over hand-rolled overlays or the OS notification centre for small in-app confirmations. |
| `createNovaCommandPalette(options)` | Build a Ctrl+K / Cmd+K quick switcher from the kit's own pieces (a `nova-modal` with a search field and a filtered `nova-list`). `commands` is an array of `{ label, hint?, keywords?, action }`; the filter matches label, hint and keywords, falls back to ordered-subsequence matching, and Enter runs the highlighted command. `placeholder`, `heading` and `shortcut` (set it `false` to bind your own keys) round out the options, and an optional `signal` cleans the palette up with your page. Returns `{ element, open, close, toggle, destroy }`. |
| `ready` | A promise that resolves `true` when the OS appearance bridge is connected, or `false` when that bridge is unavailable. The elements register when the module is imported; they do not depend on this promise. |

Helpers that build UI validate required targets and callbacks, and throw
`TypeError` for invalid arguments. `applyAppearance` ignores a missing or
invalid appearance object; `ready` resolves to a boolean.

A command palette in one call — the fuzzy-searchable Ctrl+K switcher
modern desktop apps rely on:

```js
const kit = await NovaLibraries.import('os.nova-ui');
const NovaUI = kit?.NovaUI;
if (typeof NovaUI?.createNovaCommandPalette === 'function') {
  NovaUI.createNovaCommandPalette({
    commands: [
      { label: 'Go to inbox', keywords: ['mail'], action: () => show('inbox') },
      { label: 'New message', hint: 'Compose', action: compose },
      { label: 'Toggle high contrast', action: () => toggleContrast() },
    ],
  });
  // Ctrl+K (or Cmd+K) now opens and closes it; Enter runs the pick.
} else {
  // Without the loader (or in a test harness) the app binds its own keys.
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') openSwitcher();
  });
}
```

## 5. Styling rules

Style with the kit tokens, not hardcoded colors and not the OS theme
variables. An app that hardcodes `--bg-base` breaks the moment the theme
changes, while `--nova-bg` follows it. To adjust an element, use its
documented attributes and the custom properties the kit sets
(`--nova-progress`, `--nova-slider-progress`, `--nova-avatar-size`). There
is no shadow DOM, so there are no internals to pierce with selectors.

Layout is the kit's job now. Compose screens from the layout elements in
§3 — `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-spacer`,
`nova-grid`, `nova-center` — and configure them with attributes instead of
writing flex or grid CSS. For the rare case the attributes cannot express,
the elements are opt-in query containers (`container` attribute), so your
own `@container` rules can respond to their size. The older CSS-only
primitives (`nova-stack`, `nova-split`, `nova-toolbar`, `nova-row`,
`nova-group`) still style by tag with no JavaScript and remain fine to
use.

Use documented attributes and properties to configure kit elements, and
listen to their events to respond to user edits. Avoid changing generated
child nodes directly; use the component's public API instead. For app state,
templates, icons and variable-height lists, see §8.

## 6. Things that trip people up

- **Timing.** An element made with `createElement` upgrades immediately,
  but its roles, tab management and activation are set up when it's
  connected to the document. Add it to the page before you assert on its
  role or dispatch a click in a test.
- **Confirm before applying.** A `nova-toggle` or `nova-checkbox` fires a
  cancelable `beforechange` with the proposed state before it flips, so
  "confirm before applying" no longer needs a hand-built control — veto
  the event (or return `false` from `createNovaToggle`'s
  `onBeforeChange`) and the switch stays put.
- **Destructure the export.** `NovaLibraries.import('os.nova-ui')` returns
  the module namespace. `const { NovaUI } = await ...` works; calling
  `createNovaToggle` on the namespace throws in the middle of rendering.
- **Dynamic elements are fine.** Elements you build in script work the
  same as ones in your markup.
- **Data widgets take properties, not markup.** `nova-virtual-list`,
  `nova-data-table` and `nova-tree` read their rows from the `items`
  property — set it after creating the element (or re-set it when the data
  changes) and the element re-renders itself.

## 7. Troubleshooting

These are the messages the runtime reports when a library can't be
resolved, usually in the app's console or on its error page.

| Message | Cause | Fix |
|---|---|---|
| `Apps using third-party libraries must have a valid trusted package signature` | The app declares a third-party library in `uses` but isn't signed by a signer in the OS trust store. Apps that only use `os.*` libraries such as `os.nova-ui` don't need a signature. | Sign the package with a trusted key and reinstall. See [`build.md`](build.md). |
| `Apps using libraries must not have a revoked package signature` | The app's signature is on the revocation list. | Rebuild and re-sign with a different key. |
| `System library "os.nova-ui" is missing from the OS catalog` | The OS has no record of the library for this app. This also happens when an app was installed before its libraries were stored. | Reinstall the app so its libraries are resolved and stored. Check the id is spelled `os.nova-ui`. |
| `System library "os.nova-ui" API does not match the OS catalog` | The `api` in your manifest differs from the version the OS ships. | Declare `api: 1`. |
| `Invalid library references: ...` | The `uses` array failed validation, for example a system library that carries a hash or a third-party library that carries an `api`. | Fix the entry to match section 1. |
| `Library "<id>" has an invalid or untrusted signature` | The library package itself failed signature verification. | For a third-party library, rebuild and re-sign it with a trusted key. |

## 8. App state, templates, icons and variable-height lists

Five libraries cover state that outlives a single element, templates for
your own markup, icons, and lists whose rows aren't one fixed height.
Declare what you use:

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 },
    { "id": "os.lit-html", "api": 1 },
    { "id": "os.lucide", "api": 1 },
    { "id": "os.signals-core", "api": 1 },
    { "id": "os.nova-store", "api": 1 },
    { "id": "os.nova-vlist", "api": 1 }
  ]
}
```

### Signals

`os.signals-core` exports `signal`, `computed`, `effect`, `batch`,
`untracked` and `Signal`. A `signal` holds a value in `.value`; a
`computed` derives one; an `effect` re-runs whenever a signal it read
changes, and returns a function that stops it.

### Binding state to elements

`os.nova-store` exports `createScope(signals)`, which takes the
`os.signals-core` module and returns a scope that owns every effect and
listener you create through it. Calling `dispose()` stops them all, so a
screen that goes away leaves nothing behind.

```js
const signals = await NovaLibraries.import('os.signals-core');
const { createScope } = await NovaLibraries.import('os.nova-store');
const { signal, computed } = signals;

const scope = createScope(signals);
const count = signal(0);
const label = computed(() => `Clicked ${count.value} times`);

const button = document.createElement('button');
document.body.append(button);
scope.bindText(button, label);
scope.listen(button, 'click', () => { count.value += 1; });

button.click();
document.querySelector('#status').textContent = button.textContent;
scope.dispose();
```

| Scope method | Purpose |
|---|---|
| `effect(callback)` | Run `callback` now and again whenever the signals it reads change. Stopped by `dispose()`. |
| `listen(target, type, handler, options?)` | `addEventListener` that `dispose()` removes. |
| `bindProperty(element, property, source)` | Keep `element[property]` equal to a signal or a function that reads signals. |
| `bindText(element, source)` | `bindProperty` for `textContent`. |
| `bindAttribute(element, name, source)` | Keep an attribute in sync. `false` and `null` remove it; `true` sets it empty. |
| `bindModel(element, property, model, options?)` | Two-way binding between a signal and an element property. Writes back to `model` on `options.event` (default `change`), through `options.parse` if given. |
| `dispose()` | Stop every effect and remove every listener the scope made. Safe to call twice; the scope rejects new work afterwards. |

Pass a signal or a function as `source`. `bindModel` suits kit form
elements, which only fire `change` and `input` for user edits, so a write
from the signal never bounces back.

### Templates

Templates for your own markup come from `os.lit-html`, which is lit-html
3.3.3. Reach for it when `bindText` and its siblings stop being enough, which usually means a
list, a conditional, or a whole screen you'd rather describe as one
template than assemble with `createElement`.

It exports `html`, `svg`, `mathml`, `render` and `nothing`, the standard
directives (`repeat`, `map`, `keyed`, `when`, `choose`, `guard`, `cache`,
`ifDefined`, `join`, `live`, `range`, `ref`, `templateContent`, `until`,
`asyncAppend`, `asyncReplace`), and `directive` and `AsyncDirective` for
writing your own.
It also exports `unsafeHTML`, `unsafeSVG` and `unsafeMathML`; see the last
point below before you use them.

`render(template, container)` draws a template into a container. Call it
again with new values and it patches only the parts that changed, so the
existing DOM stays put. Wrap the call in `scope.effect` and any signal read
while the template is built re-renders it when that signal changes.

```js
const { html, render, repeat } = await NovaLibraries.import('os.lit-html');
const signals = await NovaLibraries.import('os.signals-core');
const { createScope } = await NovaLibraries.import('os.nova-store');
const { signal, computed } = signals;

const scope = createScope(signals);
const todos = signal([
  { id: 1, text: 'Buy milk', done: false },
  { id: 2, text: 'Write docs', done: true },
]);
const remaining = computed(() => todos.value.filter(todo => !todo.done).length);

const host = document.createElement('div');
document.body.append(host);

const toggle = id => {
  todos.value = todos.value.map(todo =>
    todo.id === id ? { ...todo, done: !todo.done } : todo);
};

scope.effect(() => render(html`
  <p>${remaining.value} left</p>
  <ul>
    ${repeat(todos.value, todo => todo.id, todo => html`
      <li>
        <label>
          <input type="checkbox" .checked=${todo.done} @change=${() => toggle(todo.id)}>
          ${todo.text}
        </label>
      </li>`)}
  </ul>`, host));

host.querySelector('input').click();
document.querySelector('#status').textContent = host.querySelector('p').textContent;
scope.dispose();
```

Inside a template, `.name=${value}` sets a property, `?name=${value}` toggles
a boolean attribute, `@event=${handler}` adds a listener, and a bare
`name=${value}` sets an attribute.

- **Keyed rows keep their DOM.** `repeat(items, getKey, render)` reuses the
  node for each key and moves it when the list is reordered, so focus and
  half-typed input in a row survive. `map(items, render)` is lighter and
  reuses nodes by position. Pick `map` when rows hold no state of their own.
- **Cleanup.** `scope.dispose()` stops the effect, so the template stops
  updating. It doesn't clear the container; remove the host yourself.
- **Kit elements work in templates.** `nova-button` and the rest go in a
  template like any other tag. The calculator app builds its keypad that
  way, with `@click` on each button.
- **Interpolated strings are text.** `${value}` never becomes markup, so a
  string containing `<b>` shows up as the characters. `unsafeHTML`,
  `unsafeSVG` and `unsafeMathML` are the exception: they parse a string as
  markup, which is the thing the kit's elements deliberately never do. Don't
  pass them anything a user or a remote server supplied.

### Icons

`os.lucide` is the Lucide icon set, around 2,500 icons. (`os.icons` is
reserved for system apps.) It exports three things: `icons`, a map keyed by
PascalCase name (`icons.Search`, `icons.ChevronDown`); `createElement(icon,
attributes?)`, which returns an `<svg>` element for one icon; and
`createIcons({ icons })`, which replaces every `<i data-lucide="name">`
placeholder in the page with its icon. Placeholder names are the kebab-case
form of the key, so `icons.ChevronDown` is `data-lucide="chevron-down"`.

```html
<button aria-label="Search"><i data-lucide="search"></i></button>
```

Call `createIcons({ icons })` once the placeholders are in the page. When
you build elements in script, `createElement(icons.Search, { width: 16,
height: 16 })` gives you the `<svg>` to append. Icons are 24 by 24 by
default and stroked with `currentColor`, so they follow the text colour of
the element they sit in and need no theming code.

Importing `os.lucide` no longer constructs every icon. Accessing
`icons.Search` decodes that icon on demand, and `createIcons` decodes only
the icons used by matching placeholders. Explicitly enumerating all icon
values still materializes the full set.

An icon has no accessible name. Give an icon-only button an `aria-label`, as
above, and set `aria-hidden="true"` on an icon that sits beside visible text.

The whole set is one library of roughly 520 KB, so declare `os.lucide` only
in apps that show icons. It works in templates too: put a `createElement`
result in a `${}` slot, or render the placeholder markup and call
`createIcons` afterwards.

### Variable-height lists

`os.nova-vlist` exports `createVariableList(host, options)`. It measures
each rendered row, so rows can be any height, and only the visible rows
plus the overscan exist in the DOM. Give `host` a height; the list fills it.

```js
const { createVariableList } = await NovaLibraries.import('os.nova-vlist');

const host = document.createElement('div');
host.style.blockSize = '240px';
document.body.append(host);

const messages = Array.from({ length: 500 }, (_, index) => ({
  id: index,
  text: 'Message '.repeat(1 + (index % 6)),
}));

const list = createVariableList(host, {
  items: messages,
  label: 'Messages',
  getKey: item => item.id,
  estimateSize: () => 48,
  renderRow: item => {
    const row = document.createElement('div');
    row.textContent = item.text;
    return row;
  },
});

list.scrollToIndex(250);
document.querySelector('#status').textContent = list.element.getAttribute('aria-label');
list.destroy();
```

| Option | Contract |
|---|---|
| `renderRow(item, index)` | Required. Returns a new element for the row. |
| `items` | The array to show (default empty). |
| `getKey(item, index)` | Stable key per item (default the index). Use an id so rows survive inserts and removals above them. |
| `estimateSize(item, index)` | Row height in pixels before it is measured (default 64). A close guess keeps the scrollbar steady. |
| `overscan` | Extra rows rendered beyond the viewport (default 6). |
| `label` | Accessible name of the list (default `List`). |
| `emptyText` | Text shown when there are no items. |

The returned handle has `element` (the scrolling list), `setItems(next)`,
`scrollToIndex(index, options?)` and `destroy()`. Rows are
`role="listitem"` with `aria-setsize` and `aria-posinset`, and the list is
focusable, so arrow keys, Page Up/Down, Home and End scroll it.

Two rules for rows: don't give them margins (use padding inside the row,
because the measured height can't see a margin), and treat items as
immutable. A row is reused while its item object is the same, so replace
the item in a new array and call `setItems` to change what it shows.

Rows can use `os.lit-html` as well. Make the row element yourself and
`render` into it. Because items are immutable, a row only needs rendering
once.

```js
const { html, render } = await NovaLibraries.import('os.lit-html');

const renderRow = item => {
  const row = document.createElement('div');
  render(html`<strong>${item.author}</strong> ${item.text}`, row);
  return row;
};
```
