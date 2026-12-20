# 3. Components

The interactive and data elements register from `nova-ui.js`. They are
light-DOM custom elements, so token variables cascade into them and you can
add your own classes for layout. Attributes drive behavior; only properties
listed below are supported property APIs. CSS-only primitives are described
separately because they do not have JavaScript behavior. The compact
attribute and event inventory is in
[`api-reference.md`](../../reference/nova-ui.md#10-novaui-kit--components-and-helpers).

## Actions and input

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

## Form participation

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

## Feedback and status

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

## Navigation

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

## Containers and overlays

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

## Layout elements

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

## Data widgets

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

## CSS-only primitives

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

## Resizable split panes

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

## Common interaction patterns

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
