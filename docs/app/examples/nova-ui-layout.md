# 42. NovaUI layout, data widgets, and the heavy companions

The kit now composes layout too: you configure elements with attributes
instead of writing flex or grid CSS. The full attribute maps live in
[`nova-ui.md`](../../ui/nova-ui/index.md); the companion libraries are documented in
[`nova-rich-text.md`](../../ui/nova-rich-text.md) and
[`nova-charts.md`](../../ui/nova-charts.md).

Stacks, grids and the negotiation knobs — the configurable attributes in
nova-ui.md's property lists have matching camel-cased JS properties, and
values accept preset names, bare numbers or CSS lengths:

```html
<nova-vstack gap="loose">
  <nova-hstack gap="tight" align="center" min-item-size="120px" wrap>
    <nova-button>Back</nova-button>
    <nova-spacer></nova-spacer>
    <nova-button variant="primary" expand>Save</nova-button>
  </nova-hstack>
  <nova-zstack align="center">
    <nova-progress value="70" max="100"></nova-progress>
    <nova-badge dot></nova-badge>
  </nova-zstack>
  <nova-grid min-item-size="180px">
    <nova-card>Card one</nova-card>
    <nova-card>Card two</nova-card>
    <nova-card>Card three</nova-card>
  </nova-grid>
  <nova-center fill>
    <nova-empty-state heading="Nothing here yet" hint="Import a file to begin."></nova-empty-state>
  </nova-center>
</nova-vstack>
```

`nova-layout` upgrades itself to the CSS Layout API when the engine flag
and the packaged worklet are available; without it, `flow` and `circular`
stay a vertical flex stack and `equal-width` an equal-column grid — `type`
picks the shape:

```html
<nova-layout type="equal-width" gap="8">
  <nova-card>Equal</nova-card>
  <nova-card>slices</nova-card>
  <nova-card>of one row</nova-card>
</nova-layout>
```

`nova-page` wraps and centers page content; `nova-scroll` is a region that
scrolls on its own, with `axis` limiting it to one direction:

```html
<nova-page centered>
  <nova-hstack expand collapse>
    <nova-sidebar aria-label="Views">
      <nova-list-item value="inbox" selected>Inbox</nova-list-item>
      <nova-list-item value="today">Today</nova-list-item>
    </nova-sidebar>
    <nova-scroll axis="vertical">
      <nova-list-item value="one">First row</nova-list-item>
      <nova-list-item value="two">Second row</nova-list-item>
    </nova-scroll>
  </nova-hstack>
</nova-page>
```

The data widgets take their rows from properties — markup stays empty and
re-renders happen by themselves:

```html
<nova-virtual-list id="messages" row-height="36" overscan="4"></nova-virtual-list>
<nova-data-table id="files"></nova-data-table>
<nova-tree id="folders"></nova-tree>
```

```js
const list = document.querySelector('#messages');
list.items = Array.from({ length: 5000 }, (_, i) => `Message ${i + 1}`);
list.renderItem = item => item;

const table = document.querySelector('#files');
table.columns = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'size', label: 'Size', sortable: true, align: 'right', width: '90px' },
];
table.items = [
  { name: 'report.pdf', size: 48213 },
  { name: 'notes.md', size: 1042 },
];
table.sortKey = 'size';
table.sortDir = 'asc';

const tree = document.querySelector('#folders');
tree.items = [
  { id: 'docs', label: 'Documents', children: [{ id: 'tax', label: 'Tax 2026' }] },
  { id: 'media', label: 'Media' },
];
tree.selectedId = 'docs';
document.querySelector('#status').textContent = `loaded ${list.items.length} rows and ${table.columns.length} columns`;
```

Setting any property re-renders the widget on the next microtask. The
widgets report back with events — `sortchange` with `{ key, dir }` after a
header click, `cellactivate` with `{ row, col, item }` on Enter in the
table, and `select` with `{ id, item }` plus `expand` with
`{ id, expanded }` in the tree — and the app decides what those mean.

The interactive additions cover the patterns the plain widgets leave open.
A searchable combobox for long lists, floating feedback instead of OS
notifications, tooltips that keyboard users can reach, and a resizable
split:

```html
<nova-combobox id="country" placeholder="Search countries…">
  <option value="se">Sweden</option>
  <option value="no">Norway</option>
  <option value="dk">Denmark</option>
</nova-combobox>
<nova-combobox id="recipients" multiple placeholder="Add recipients…"></nova-combobox>
<nova-button id="copy">Copy link</nova-button>
<button id="save" type="button">Save</button>
<nova-tooltip for="save">Saves the draft to the journal.</nova-tooltip>
<nova-toast variant="success" duration="4000">Fallback notice for non-JS contexts.</nova-toast>
<nova-split resizable min="120" max="360">
  <nova-pane id="sidebar"></nova-pane>
  <nova-pane></nova-pane>
</nova-split>
```

```js
document.querySelector('#copy').addEventListener('click', () => {
  const kit = window.NovaUI;
  kit?.createNovaToast?.({ message: 'Link copied to the clipboard.' });
});
const recipients = document.querySelector('#recipients');
recipients.items = ['ada@nova.dev', 'grace@nova.dev'].map(value => ({ value, label: value }));
recipients.addEventListener('change', () => {
  document.querySelector('#status').textContent = recipients.selectedValues.join(', ');
});
```

The data widgets grow interaction attributes: `selectable` adds the
checkbox column, `editable` per-column inline editing, and the tree takes
`draggable-tree` for drag-and-drop reparenting:

```html
<nova-data-table id="files" selectable editable resizable-columns reorderable-columns></nova-data-table>
<nova-tree id="folders" draggable-tree></nova-tree>
```

```js
const files = document.querySelector('#files');
files.addEventListener('selectionchange', event => {
  document.querySelector('#status').textContent = `${event.detail.selectedRows.length} selected`;
});
files.addEventListener('cellchange', event => {
  document.querySelector('#status').textContent = `${event.detail.key} → ${event.detail.value}`;
});
document.querySelector('#folders').addEventListener('nodemove', event => {
  document.querySelector('#status').textContent = `${event.detail.id} → ${event.detail.to}`;
});
```

Kit controls also join a native `<form>`: `name`, `required` and
`pattern` forward to the inner inputs, so `new FormData(form)` and
`checkValidity()` work without extra wiring. And
`NovaUI.createNovaCommandPalette({ commands })` composes the kit's modal,
search field and list into a Ctrl+K quick switcher in one call.

The heavy companions stay element-only like the kit. Declare both
libraries, then use the elements with attributes and properties:

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 },
    { "id": "os.nova-rich-text", "api": 1 },
    { "id": "os.nova-charts", "api": 1 }
  ]
}
```

```html
<nova-rich-text id="notes" aria-label="Release notes">
  <p>Shipped today:</p>
  <ul><li>Fixed the tray icon</li></ul>
</nova-rich-text>
<nova-chart type="bar" height="180"></nova-chart>
<nova-chart type="donut" height="160"></nova-chart>
```

```js
const notes = document.querySelector('#notes');
notes.toolbar = ['bold', 'italic', 'separator', 'link', 'image', 'separator', 'undo', 'redo'];
document.querySelector('#status').textContent = `draft saved (${notes.value.length} chars)`;

const timeline = document.querySelector('nova-chart[type="bar"]');
timeline.barGrouping = 'side';
timeline.labels = ['Mon', 'Tue', 'Wed'];
timeline.series = [
  { label: 'Uploads', values: [12, 9, 24] },
  { label: 'Downloads', values: [40, 38, 52] },
];
timeline.addEventListener('chartclick', event => {
  document.querySelector('#status').textContent = `${event.detail.label}: ${event.detail.values.map(v => `${v.label}=${v.value}`).join(', ')}`;
});

const share = document.querySelector('nova-chart[type="donut"]');
share.slices = [
  { label: 'Images', value: 60 },
  { label: 'Text', value: 40 },
];
share.addEventListener('chartclick', event => {
  document.querySelector('#status').textContent = `drill into ${event.detail.label}`;
});
```

The editor reports user edits through `input` (read `value` for the
serialized HTML); charts re-render whenever `labels`, `series` or `slices`
change, and `chartclick` / `charthover` carry the clicked or hovered data
point back to the app.

## Desktop controls

Empty forms of each element. See the NovaUI components page for their children and events.

```html
<nova-command-bar></nova-command-bar>
<nova-menu-bar></nova-menu-bar>
<nova-grid-view></nova-grid-view>
<nova-toggle-button></nova-toggle-button>
<nova-split-button label="Save"></nova-split-button>
<nova-calendar-view value="2027-01-14"></nova-calendar-view>
<nova-color-picker value="#58a6ff"></nova-color-picker>
<nova-progress-ring value="65"></nova-progress-ring>
<nova-rating value="3"></nova-rating>
<nova-pips-pager count="5"></nova-pips-pager>
<nova-teaching-tip target="#save" heading="Tip"></nova-teaching-tip>
```

## Carousel, shortcuts, emoji, index rail and FAB

```html
<nova-carousel aria-label="Photos"><nova-card>One</nova-card><nova-card>Two</nova-card></nova-carousel>
<nova-hotkey-recorder value="ctrl+shift+k" aria-label="Quick search"></nova-hotkey-recorder>
<nova-emoji-picker></nova-emoji-picker>
<div id="people"><div data-index-letter="A">Ada</div></div>
<nova-index-scrubber for="people"></nova-index-scrubber>
<nova-fab label="New note" extended></nova-fab>
<nova-sheet placement="bottom" detents="0.4 0.9" heading="Details"></nova-sheet>
```

## Adaptive and panel layouts

```html
<nova-tile-grid columns="1fr 2fr 1fr">
  <nova-card row-span="2">Tall</nova-card>
  <nova-card col-span="2">Wide</nova-card>
  <nova-card>One</nova-card>
  <nova-card>Two</nova-card>
</nova-tile-grid>

<nova-adaptive breakpoint="500">
  <span show-when="wide">Wide view</span>
  <span show-when="narrow">Narrow view</span>
</nova-adaptive>

<nova-navigation-view>
  <nova-sidebar aria-label="Sections">
    <nova-list-item value="home" icon="⌂" selected>Home</nova-list-item>
    <nova-list-item value="files" icon="▤">Files</nova-list-item>
  </nova-sidebar>
  <div>Content</div>
</nova-navigation-view>

<nova-list-detail>
  <nova-list aria-label="Mail">
    <nova-list-item value="a" selected>Invoice</nova-list-item>
  </nova-list>
  <div>Message body</div>
</nova-list-detail>

<nova-dock style="height:140px">
  <strong slot="header">Header</strong>
  <p>Scrolling content</p>
  <small slot="footer">Footer</small>
</nova-dock>

<nova-canvas style="height:100px">
  <nova-button x="10" y="10">A</nova-button>
  <nova-button x="90" y="50">B</nova-button>
</nova-canvas>

<nova-viewbox style="height:90px">
  <strong>Scale to fit</strong>
</nova-viewbox>

<nova-relative-panel style="height:110px">
  <nova-button id="rp-a">First</nova-button>
  <nova-button right-of="rp-a">Right of first</nova-button>
  <nova-button below="rp-a">Below first</nova-button>
  <nova-button align-right align-bottom>Corner</nova-button>
</nova-relative-panel>
```

---
