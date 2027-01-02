# 10. NovaUI kit — components and helpers

The shared UI kit is the system library `os.nova-ui` (API version 1,
exports `NovaUI`, no app-level dependencies). An app declares
`uses: [{ "id": "os.nova-ui", "api": 1 }]`, the runtime defines
`window.NovaLibraries`, and the import resolves to the module namespace —
destructure the export (`const { NovaUI } = await
NovaLibraries.import('os.nova-ui')`). Full tokens, helper signatures,
styling rules and troubleshooting live in [`nova-ui.md`](../ui/nova-ui/index.md);
this section is the component inventory.

Every element below registers from `nova-ui.js` and styles itself with
the `--nova-*` token set, which is bridged from the host theme
(§2 of [`nova-ui.md`](../ui/nova-ui/index.md)). There is no shadow DOM: apps can add
layout classes. Attributes are the common configuration surface; only
documented properties are supported property APIs.

| Element | Kind | Attributes | Events | Purpose |
|---|---|---|---|---|
| `nova-button` | action | `disabled`, `busy`, `invalid`, `variant` | click | Push button; Enter and Space activate it. `busy` blocks activation and shows a spinner before the label. `invalid` adds a danger border and reflects `aria-invalid="true"` without disabling activation. `variant="primary"` fills the button with the accent, `variant="danger"` colors the label with the danger token. |
| `nova-toggle` | input | `checked`, `disabled`, `busy`, `name`, `value`, `required` | `beforechange`, `change` | Switch with `role="switch"` and synced `aria-checked`. Cancelable `beforechange` (detail `checked` = proposed state) fires before every interactive flip and `change` (detail `checked` = new state) after it; `busy` blocks activation, sets `aria-busy` and shows a spinner. |
| `nova-checkbox` | input | `checked`, `disabled`, `busy`, `name`, `value`, `required` | `beforechange`, `change` | Checkbox with `role="checkbox"`; the label is its text. Same `beforechange`, `change` and `busy` contract as `nova-toggle`. |
| `nova-text-field` | input | `type`, `value`, `placeholder`, `maxlength`, `min`, `max`, `step`, `readonly`, `invalid`, `disabled`, `name`, `required`, `pattern`, `reveal`, `reveal-label`, `hide-label` | `input`, `change` | Text input wrapper; `focus()` and `select()` forward to the inner input. `type="date"`, `"time"`, `"datetime-local"`, `"month"` and `"week"` retain native values with NovaUI pickers by default; `data-nova-native-picker` opts out. |
| `nova-select` | input | `value`, `disabled`, `name`, `required` | `change` | Select wrapper. Native `<select>` elements in apps using `os.nova-ui` use NovaByte's popup by default; `data-nova-native-select` opts out for a select or subtree. |
| `nova-combobox` | input | `value`, `placeholder`, `disabled`, `multiple`, `name` | `input`, `change` | Searchable listbox: `<option>` children or an `items` array of `{ value, label }`; typing filters, arrows navigate, `multiple` renders removable pills. `input` carries the typed text as `detail.query` for remote filtering; a `name` submits the chosen value (comma-joined in `multiple` mode). |
| `nova-stepper` | input | `value`, `min`, `max`, `step`, `disabled`, `invalid`, `placeholder`, `name`, `required` | `input`, `change` | Number field with increment and decrement buttons. |
| `nova-field` | input | `label`, `hint`, `error` | — | Labelled field shell for a slotted control; `hint` shows helper text, `error` replaces it, describes the control through `aria-describedby` and marks an inner text field invalid. A switch, a checkbox or a choice group is named and described on the element itself, and a click on the label text flips it once. |
| `nova-slider` | input | `value`, `min`, `max`, `step`, `disabled`, `name` | `input`, `change` | Slider built on an inner native range input that provides the slider role; `input` while dragging, `change` on commit; fill follows `--nova-slider-progress`. |
| `nova-progress` | status | `value`, `max` | — | Determinate bar with `aria-value*` reflection and a `--nova-progress` fill. |
| `nova-empty-state` | status | `heading`, `hint` | — | Empty panel with room for actions. |
| `nova-banner` | status | `variant`, `dismissible`, `dismiss-label` | `dismiss` | Inline notice; `dismissible` renders a button that fires `dismiss`; the app decides whether to remove the banner. |
| `nova-toast` | feedback | `variant`, `duration`, `dismiss-label`, `action-label`, `open` | `dismiss`, `action` | Floating transient notice stacked bottom-right; `duration` auto-dismisses (`0` pins). Usually shown through `NovaUI.createNovaToast`. |
| `nova-tooltip` | feedback | `for`, `placement`, `delay` | — | Hover/focus hint anchored to the `for` element; `placement` picks the side, `delay` delays the show. |
| `nova-avatar` | status | `size`, `label` | — | Initials in a circle (`role="img"`, named from `label` or the initials). |
| `nova-list` | navigation | — | — | Selectable list shell for `nova-list-item` children. |
| `nova-list-item` | navigation | `selected`, `disabled`, `value` | `select` | Selectable row with exclusive selection inside its list; `select` carries the row's `value` as `detail.value`. |
| `nova-sidebar` | navigation | — | — | Vertical listbox shell for single-choice rows in windowed apps. |
| `nova-tabs` | navigation | — | — | Tab row with roving tabindex for `nova-tab` children. |
| `nova-tab` | navigation | `selected`, `disabled` | `select` | Arrow keys move focus; click, Enter or Space activates and selects exclusively. |
| `nova-breadcrumb` | navigation | — | — | Address-bar shell for `nova-crumb` children with CSS separators. |
| `nova-crumb` | navigation | `current`, `disabled` | `select` | One path segment; `current` renders as plain text. |
| `nova-nav` | navigation | — | — | App-level navigation shell for `nova-nav-item` children. |
| `nova-nav-item` | navigation | `selected`, `disabled` | `select` | Navigation entry with the list selection contract. |
| `nova-row` | layout | `label`, `description`, `action` | `click` (with `action`) | One row of a `nova-group`; with `label` (and `description`) the row draws its own text column, names the control inside after it and drops a too-wide control below the text; with `action` the whole row is a button. |
| `nova-sheet` | overlay | `open`, `heading`, `placement`, `detents`, `detent` | `close`, `detentchange` | Modal surface: the element is the backdrop, the panel is `role="dialog"` with `aria-modal` and focus; Escape, backdrop and the header close button dispatch `close`. `detents` adds rest heights and a grabber to a bottom sheet. |
| `nova-modal` | overlay | `open`, `heading` | `close` | Focus-trapping dialog variant of the sheet contract. |
| `nova-disclosure` | overlay | `open`, `heading` | `toggle` | Collapsible section with a summary control. |
| `nova-popover` | overlay | `for`, `placement` | — | Anchored popover; usually created via `createNovaPopover`. |
| `nova-segmented` | input | `multiple` | `change` | Group of `nova-segment` children; the `value` property reads or sets the selected segment. With `multiple` it is a set of toggle chips: `selectedValues` is the array of selected values, the arrows only move the focus and Space or a click toggles. |
| `nova-segment` | input | `value`, `selected`, `disabled` | — | One mutually exclusive button inside `nova-segmented`. |
| `nova-radio-group` | input | — | `change` | Vertical radiogroup for `nova-radio` children; the `value` property reads or sets the checked radio, arrows move and check together. |
| `nova-radio` | input | `value`, `checked`, `disabled` | — | One mutually exclusive choice inside `nova-radio-group`; the label is its text. |
| `nova-swatch-picker` | input | `size`, `justify`, `disabled` | `change` | Radiogroup of colour swatches for `nova-swatch` children; the `value` property reads or sets the checked swatch, every arrow key moves and checks. |
| `nova-swatch` | input | `value`, `checked`, `label`, `disabled` | — | One colour choice inside `nova-swatch-picker`; `value` is the colour and `label` its accessible name. |
| `nova-menu` | action | `label`, `disabled`, `open` | `select` | Button-triggered action menu: `nova-menu-item` children or an `items` array of `{ label, value, disabled, hint }` plus `'separator'` entries; arrows navigate, focus returns to the trigger, choosing or Escape auto-closes. |
| `nova-menu-item` | action | `value`, `disabled`, `hint`, `shortcut`, `label` | — | One entry of a `nova-menu`, written in markup: its text is the label (`label` stands in when there is none), `hint` is the entry's `title`, `shortcut` is shown right-aligned and reported as `aria-keyshortcuts` without being bound. Nested `nova-menu-item`s make a submenu. |
| `nova-file-drop` | input | `accept`, `multiple`, `disabled`, `label`, `hint` | `filechoose` | File picker and drop zone: click or Enter opens the system picker, drops are collected directly; `filechoose` carries `detail.files`, the `files` property lists the chosen `File` objects. |
| `nova-vstack` | layout | `gap`, `align`, `justify`, `min-item-size`, `expand`, `fixed`, `layout-priority`, `container` | — | Vertical flex stack; configurable properties map onto `--nova-*` custom properties. |
| `nova-hstack` | layout | `gap`, `align`, `justify`, `wrap`, `min-item-size`, `collapse`, `expand`, `fixed`, `layout-priority`, `container` | — | Horizontal flex stack; `min-item-size` wraps children and `collapse` stacks them when its query container is narrow. |
| `nova-zstack` | layout | `align`, `justify`, `expand`, `layout-priority`, `container` | — | Children layered in one grid cell. |
| `nova-spacer` | layout | `expand` | — | Flexible gap (`flex: 1`) that pushes siblings apart. |
| `nova-grid` | layout | `gap`, `align`, `justify`, `min-item-size`, `columns`, `expand`, `layout-priority`, `container` | — | Responsive grid: fixed column presets (`columns="2"`…"7") or intrinsic `repeat(auto-fit, minmax(min-item-size, 1fr))` columns. |
| `nova-center` | layout | `align`, `justify`, `fill`, `expand`, `layout-priority`, `container` | — | Centers its content on both axes; `fill` stretches to full height. |
| `nova-layout` | layout | `type`, `gap` | — | Optional CSS Layout API upgrade (`flow`, `circular`, `equal-width`); `flow`/`circular` fall back to a vertical stack and `equal-width` to an equal-column grid if the worklet cannot load. |
| `nova-page` | layout | `centered` | — | Page content wrapper; `centered` centers it with `margin-inline: auto`, so combine it with a `max-width` (or the layout sizing properties). |
| `nova-scroll` | layout | `axis` | — | Region that scrolls on its own (`overscroll-behavior: contain`); `axis="vertical"` or `axis="horizontal"` limits it to one direction. |
| `nova-virtual-list` | data | `row-height`, `overscan` | — | Fixed-row-height windowing over the `items` property with a `renderItem` callback; only the visible window plus overscan exists in the DOM. |
| `nova-data-table` | data | `row-height`, `selectable`, `editable`, `resizable-columns`, `reorderable-columns` | `sortchange`, `cellactivate`, `selectionchange`, `cellchange`, `cellcancel`, `columnresize`, `columnreorder` | Sortable `role="grid"` on top of the virtual list: `columns`/`items` properties, sticky header, `aria-sort` announcements, keyboard cursor via `aria-activedescendant`. `selectable` adds a checkbox column, `editable` (per column) inline cell editing (`cellchange` on commit, `cellcancel` on Escape, focus returns to the table), `renderCell` renders nodes into cells, and the column attributes add resize handles and header drag reordering. |
| `nova-tree` | data | `draggable-tree`, `multi-select` | `select`, `expand`, `nodemove` | `role="tree"` from nested `items` objects (`{ id, label, children, expanded, icon }`); arrows move, expand and collapse, Enter/Space select; `selectedId`/`selectedIds` properties plus `expand(id)`/`collapse(id)`/`toggle(id)`, which also act on a node that started collapsed. `multi-select` adds per-row checkboxes; `draggable-tree` adds drag-and-drop reparenting with a cancelable `nodemove`. |
| `nova-split` | layout | `resizable`, `vertical`, `step`, `min`, `max` | `resize` | Fill-height split with `nova-pane` children; `resizable` grows a keyboard-accessible drag divider that fires `resize` with `detail.pixels`. |
| `nova-tile-grid` | layout | `columns`, `rows` (a count or a CSS track list), `row-height` | — | Uneven columns and rows; children take `col`, `row`, `col-span` and `row-span`, and changes apply at once. |
| `nova-adaptive` | layout | `breakpoint` (default 640) | `breakpointchange` | Shows children marked `show-when="wide"` or `"narrow"` by its own width. |
| `nova-navigation-view` | navigation | `rail-below` (860), `drawer-below` (520), `open` | — | `nova-sidebar` plus content: full sidebar, then icon rail (`icon` on items), then slide-out drawer. |
| `nova-list-detail` | layout | `breakpoint` (640), `show-detail` | `back` | List then detail. When narrow, one shows at a time; your app sets `show-detail` on selection. |
| `nova-dock` | layout | `slot="header"` / `"footer"` on children | — | Fixed header and footer with scrolling content. Give it a height. |
| `nova-canvas` | layout | `x`, `y`, `z` on children | — | Free positioning in pixels; `z` sets stacking order. Changes apply at once. Add `solid` to a child that overlaps others to give it an opaque background. |
| `nova-viewbox` | layout | — | — | Scales its first child to fit. |
| `nova-relative-panel` | layout | `gap`; `right-of`, `left-of`, `below`, `above`, `align-left`, `align-top`, `align-right`, `align-bottom`, `center-x`, `center-y` on children | — | Places children relative to siblings (by `id`) or, for empty align and center rules, the panel. Opposite rules stretch a child. |
| `nova-command-bar` | action | — | — | Toolbar that moves commands that do not fit into a "⋯" menu; left/right arrows move. |
| `nova-menu-bar` | action | — | — | Row of `nova-menu` children with left/right arrow navigation. |
| `nova-grid-view` | data | `multi-select` | `selectionchange`, `activate` | Selectable tiles; each child needs a `value`. |
| `nova-toggle-button` | action | `pressed`, `disabled` | `change` | Button that stays pressed until activated again. |
| `nova-split-button` | action | `label` | `primary`, `select` | Main button beside a menu of `nova-menu-item` children. |
| `nova-calendar-view` | input | `value` | `change` | Always-visible month grid. |
| `nova-color-picker` | input | `value` | `change` | Color area, hue slider and hex field. |
| `nova-chip-group` | input | — | `change` | Group of filter chips. |
| `nova-chip` | input | `value`, `selected`, `disabled` | `change` | Toggle button with `aria-pressed`. |
| `nova-tag-input` | input | `placeholder`, `disabled` | `change` | Free-text tags; `values` property. |
| `nova-wizard` | navigation | `back-label`, `next-label`, `finish-label` | `beforenext`, `stepchange`, `finish` | Step-by-step flow. |
| `nova-wizard-step` | navigation | `heading` | — | One step of a wizard. |
| `nova-progress-ring` | feedback | `value`, `max` | — | Circular percentage. |
| `nova-rating` | input | `value`, `max` | `change` | Star rating. |
| `nova-pips-pager` | navigation | `count`, `selected` | `change` | Dots for moving between pages. |
| `nova-carousel` | navigation | `selected` | `change` | One child per slide. Swipe, trackpad scroll or mouse drag, arrow buttons, pips and arrow keys. No autoplay. |
| `nova-hotkey-recorder` | input | `value`, `disabled` | `change` | Records a `createNovaShortcut` combo such as `ctrl+shift+k`. Needs Ctrl, Alt or Meta unless it is an F key. |
| `nova-emoji-picker` | input | none | `pick` | Searchable emoji and text symbols. |
| `nova-index-scrubber` | navigation | `letters`, `for` | `pick` | A-Z rail that scrolls the list named by `for`. |
| `nova-fab` | input | `label`, `extended`, `disabled`, `position`, `fixed` | `click` | Floating action button. |
| `nova-teaching-tip` | overlay | `target`, `heading`, `open` | `close` | Tip placed below a target element. |

The `NovaUI` namespace additionally exposes the composition helpers —
`applyAppearance`, `applyNativeControls`, `createNovaPopover`, `createNovaContextMenu`, `createNovaShortcut`, `createNovaUndoStack`, `createNovaLongPress`,
`createNovaSwipeActions`, `createNovaPullToRefresh`,
`createNovaToggle`, `createNovaDragReorder`, `createNovaToast`,
`createNovaPrompt`, `createNovaCommandPalette`, `createNovaRubberBand`,
`createNovaQuickLook`, `createNovaInspector`, `createNovaJumpList`,
`createNovaHoverCard`, `ready`, and the `tokens`
array — whose signatures are documented in §4 of
[`nova-ui.md`](../ui/nova-ui/index.md). UI-building helpers validate required targets
and throw `TypeError` for invalid arguments. `applyAppearance` ignores a
missing or invalid appearance object, and `ready` resolves to a boolean.

Setting a documented property or attribute updates a kit element by
itself. Apps set documented properties or attributes and listen to events.
Every input control with a `name` — including `nova-combobox` — submits
with a surrounding `<form>` and takes part in the browser's validation
through `required`, `pattern`, `min`, `max` and `step`. For app state,
templates, icons and variable-height lists, see `os.signals-core`,
`os.nova-store`, `os.lit-html`, `os.lucide` and `os.nova-vlist` in
[`nova-ui.md`](../ui/nova-ui/index.md) §8.

Companion libraries provide rich text editing and charting alongside the
core NovaUI elements:

| Library | Element | Public surface | Purpose |
|---|---|---|---|
| `os.nova-rich-text` (API 1, shared) | `<nova-rich-text>` | `value` (HTML), `disabled`, `toolbar`, `input`, `focus()`, `setLink()`, `insertImage()` | Rich text editor with a formatting toolbar; `value` is HTML, `toolbar` accepts command arrays/JSON, and methods apply links/images without prompts. See [`nova-rich-text.md`](../ui/nova-rich-text.md). |
| `os.nova-charts` (API 1, shared) | `<nova-chart>` | `type`, `height`, `bar-grouping`/`barGrouping`, `labels`, `series`, `slices`, `charthover`, `chartclick`, `legendtoggle` | Line, area, bar, pie, donut and sparkline charts; numeric labels plot on a linear axis, pointer and keyboard clicks both fire `chartclick`, and legend clicks toggle series. See [`nova-charts.md`](../ui/nova-charts.md). |

---
