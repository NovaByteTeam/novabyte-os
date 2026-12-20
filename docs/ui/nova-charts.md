# NovaUI charts (`os.nova-charts`)

`os.nova-charts` provides a single `<nova-chart>` element for common
time-series and part-to-whole visualizations. Set the chart type in markup
and supply data through JavaScript properties. Line, area and bar charts
draw on a canvas; pie, donut and sparkline charts draw with SVG.

| | |
|---|---|
| Library id | `os.nova-charts` |
| API version | `1` |
| Files | `nova-charts.js`, `nova-charts.css` |
| Export | `NovaChart` |
| Dependencies | None at app level |
| Runs in | webview and iframe app pages |

## Contents

- [1. Add a chart](#1-add-a-chart)
- [2. Chart types](#2-chart-types)
- [3. Attributes and properties](#3-attributes-and-properties)
- [4. Interaction and accessibility](#4-interaction-and-accessibility)
- [5. Sizing and appearance](#5-sizing-and-appearance)
- [6. Limitations and workarounds](#6-limitations-and-workarounds)
- [7. Environment notes](#7-environment-notes)

## 1. Add a chart

Declare the library in the app manifest:

```json
{
  "uses": [
    { "id": "os.nova-charts", "api": 1 }
  ]
}
```

Import it to register `<nova-chart>`:

```js
await NovaLibraries.import('os.nova-charts');
```

Choose a chart type in markup, then set its data properties. Line, area
and bar charts take `labels` and `series`:

```html
<nova-chart id="downloads" type="line" height="240"
  aria-label="Daily uploads and downloads"></nova-chart>
```

```js
const chart = document.querySelector('#downloads');

chart.labels = ['2026-12-01', '2026-12-02', '2026-12-03'];
chart.series = [
  { label: 'Uploads', values: [12, 9, 24] },
  { label: 'Downloads', values: [40, 38, 52] },
];
```

The chart redraws by itself whenever you assign `type`, `height`,
`barGrouping`, `labels`, `series` or `slices`, or when one of its markup
attributes changes. There is no draw or update method to call, and series
and slices cannot be written in markup: assign the properties from
JavaScript.

To change the chart later, assign the property again. The next example
switches the same element to a bar chart with new data and per-series
colors:

```js
const chart = document.querySelector('#downloads');

chart.type = 'bar';
chart.height = 220;
chart.labels = ['Mon', 'Tue', 'Wed', 'Thu'];
chart.series = [
  { label: 'Uploads', values: [12, 18, 24, 30], stroke: '#58a6ff' },
  { label: 'Downloads', values: [40, 52, 61, 58], stroke: '#3fb950' },
];
```

## 2. Chart types

### Line chart

`type="line"` is the default. Each `series` entry draws one line across
the labels, and the legend lists every series name.

```html
<nova-chart id="signups" type="line" height="200"
  aria-label="Signups per day"></nova-chart>
```

```js
const signups = document.querySelector('#signups');

signups.labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
signups.series = [
  { label: 'Organic', values: [4, 7, 6, 9, 11] },
  { label: 'Referral', values: [2, 2, 4, 3, 5] },
];
```

### Area chart

`type="area"` draws the same lines as a line chart and fills the space
below each one.

```html
<nova-chart id="active-users" type="area" height="180"
  aria-label="Weekly active users"></nova-chart>
```

```js
const users = document.querySelector('#active-users');

users.labels = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
users.series = [
  { label: 'Active users', values: [120, 132, 128, 150] },
];
```

### Bar chart

`type="bar"` draws one bar per series value. With several series, the
`bar-grouping` attribute decides whether the bars of one label sit on top
of each other (`overlap`, the default) or next to each other (`side`):

```html
<nova-chart id="traffic" type="bar" bar-grouping="side"
  height="220" aria-label="Uploads and downloads by day"></nova-chart>
```

```js
const traffic = document.querySelector('#traffic');

traffic.barGrouping = 'side';
traffic.labels = ['Mon', 'Tue', 'Wed'];
traffic.series = [
  { label: 'Uploads', values: [12, 18, 24] },
  { label: 'Downloads', values: [40, 52, 61] },
];
```

`barGrouping` only matters for bar charts; line, area, pie, donut and
sparkline charts ignore it.

### Pie chart

`type="pie"` takes `slices` instead of `labels` and `series`. Each slice
is `{ label, value, color? }`; `color` is optional and sets the slice
fill.

```html
<nova-chart id="storage" type="pie" height="220"
  aria-label="Storage use by category"></nova-chart>
```

```js
const storage = document.querySelector('#storage');

storage.slices = [
  { label: 'Documents', value: 45, color: '#58a6ff' },
  { label: 'Media', value: 35, color: '#3fb950' },
  { label: 'Other', value: 20, color: '#d29922' },
];
```

### Donut chart

`type="donut"` uses the same `slices` data as a pie chart and leaves a
hole in the middle. Shares are calculated from the positive values only;
zero and negative values get no slice.

```html
<nova-chart id="costs" type="donut" height="220"
  aria-label="Monthly cost by service"></nova-chart>
```

```js
const costs = document.querySelector('#costs');

costs.slices = [
  { label: 'Compute', value: 60 },
  { label: 'Storage', value: 25 },
  { label: 'Network', value: 15 },
];
```

### Sparkline

`type="sparkline"` draws a single small line from the `values` of the
first `series` entry. It has no axes, no legend and no hover readout, so
put the number it illustrates next to it in your own markup. `height` is
the only size option it needs.

```html
<nova-chart id="cpu" type="sparkline" height="48"
  aria-label="CPU usage over the last seven samples"></nova-chart>
```

```js
document.querySelector('#cpu').series = [
  { label: 'CPU', values: [3, 5, 4, 8, 6, 9, 7] },
];
```

## 3. Attributes and properties

Every option can be set as a markup attribute or as a JavaScript
property. The attribute is the initial value; after that, read and write
the property.

| Attribute | Property | Values | Default |
|---|---|---|---|
| `type` | `type` | `line`, `area`, `bar`, `pie`, `donut`, `sparkline` | `line` |
| `height` | `height` | Height in CSS pixels, as a number | `200` |
| `bar-grouping` | `barGrouping` | `overlap` or `side` (bar charts only) | `overlap` |
| — | `labels` | Array of x labels for line, area and bar charts | `[]` |
| — | `series` | Array of `{ label, values, stroke? }` for line, area and bar charts; the first entry also feeds a sparkline | `[]` |
| — | `slices` | Array of `{ label, value, color? }` for pie and donut charts | `[]` |

Rules that apply to the data properties:

- `labels`, `series` and `slices` must be arrays. Any other value
  (`null`, a string, a number) is treated as an empty array.
- Each `values` array lines up with `labels` by position: the first value
  belongs to the first label, and so on. Use `null` for a missing point.
- A series without a `label` is shown as `Series 1`, `Series 2`, … in the
  order of the `series` array.
- `stroke` on a series and `color` on a slice accept any CSS color. Left
  out, colors come from the NovaUI palette.
- A chart with no data shows an empty plot and a legend with `--` as the
  readout; nothing is drawn until the data arrives.
- A value for `type` that is not in the table above falls back to a line
  chart. A `height` that is not a number falls back to `200`.

Which kind of x labels you pass changes how the plot is spaced:

- Text labels such as `['Mon', 'Tue', 'Wed']` are placed by position.
  Their text is not printed on the x axis, so show the current label in
  your own readout (see the `charthover` example below).
- Labels that are all dates, such as `['2026-12-01', '2026-12-02']`, are
  placed on a time scale with date ticks on the x axis.
- Numbers as labels are not supported in this version (see
  [Limitations and workarounds](#6-limitations-and-workarounds)).

## 4. Interaction and accessibility

### Pointer readouts with `charthover`

`charthover` fires while the pointer moves over a line, area or bar
chart. Its detail is `{ index, label, values }`: `index` is the position
in `labels` under the pointer, `label` is the label at that position and
`values` is an array of `{ label, value }` entries, one per series.

The event fires twice for each pointer position: first with
`values: null`, then with the series values. Skip the events whose
`values` is `null`. For text labels `label` is the index number, and for
date labels it is the date as a number of milliseconds, so read the
readable text from `chart.labels[index]`:

```js
const chart = document.querySelector('#downloads');
const status = document.querySelector('#hover-status');

chart.addEventListener('charthover', event => {
  const { index, values } = event.detail;
  if (values === null) return;
  const readout = values.map(entry => `${entry.label} ${entry.value}`);
  status.textContent = `${chart.labels[index]}: ${readout.join(', ')}`;
});
```

`charthover` is not fired by pie, donut or sparkline charts.

### Keyboard selection with `chartclick`

Line, area and bar charts are focusable with the Tab key. Arrow Left and
Arrow Right move a cursor along the labels, starting at the first one,
and Enter or Space fires `chartclick` with
`{ index, label, values }`, where `label` is the text of the label at
`index`:

```js
const chart = document.querySelector('#downloads');

chart.addEventListener('chartclick', event => {
  const { index, label, values } = event.detail;
  showDayDetails(label, values);     // e.g. open a panel for that day
});
```

Pie and donut slices are focusable too. Enter, Space or a click on a
slice fires `chartclick` with `{ kind: 'slice', index, label, value }`,
where `index` is the position in `slices`:

```js
const storage = document.querySelector('#storage');

storage.addEventListener('chartclick', event => {
  const { kind, label, value } = event.detail;
  if (kind === 'slice') showCategory(label, value);
});
```

In this version a pointer click on a line, area or bar chart does not
fire `chartclick`; only the keyboard does. To react to a mouse click,
remember the last hovered index and listen for the pointer release on the
chart:

```js
const chart = document.querySelector('#downloads');
let hoveredIndex = null;

chart.addEventListener('charthover', event => {
  if (event.detail.values !== null) hoveredIndex = event.detail.index;
});

chart.addEventListener('mouseup', () => {
  if (hoveredIndex === null) return;
  showDayDetails(chart.labels[hoveredIndex]);
});
```

### Zoom

Dragging horizontally across a line, area or bar chart zooms in on that
part of the labels. Double-click the chart to zoom out again.

### Roles and labels

The chart element has the `img` role, so a screen reader treats it as one
image. Always give it an `aria-label` that says what it shows, as in the
examples above, and offer the same data in another form (a table or a
text summary) when the numbers matter. Pie and donut slices carry their
label and share as their accessible name, and each slice is a tab stop.

## 5. Sizing and appearance

A chart fills the width of its container and is as tall as `height`
(200 pixels unless you change it). Limit the width with a wrapper:

```html
<section class="summary-chart">
  <nova-chart type="area" height="180"
    aria-label="Weekly active users"></nova-chart>
</section>
```

```text
.summary-chart {
  max-inline-size: 48rem;
}
```

The pie and donut graphic is never larger than the chart width or its
height, and its legend sits below it. Colors come from the NovaUI
`--nova-*` tokens for the axes, grid and legend, and from the palette for
the series. Load `os.nova-ui` in the app to use the shared theme tokens;
without it the chart falls back to its built-in colors.

To color one series or slice yourself, set `stroke` on the series or
`color` on the slice:

```js
const chart = document.querySelector('#signups');

chart.series = [
  { label: 'Organic', values: [4, 7, 6, 9, 11], stroke: '#3fb950' },
  { label: 'Referral', values: [2, 2, 4, 3, 5], stroke: '#d29922' },
];
```

You can style the parts around the plot through the chart's class names:
`.nova-chart-body` wraps the whole graphic, `.u-legend` is the legend,
and `.u-axis` are the axes. Do not set sizes on these inner elements;
size the chart through `height` and the width of its container instead.

## 6. Limitations and workarounds

| Situation | What happens | What to do |
|---|---|---|
| Labels are all numbers or numeric strings (`[10, 20, 30]`, `['10', '20']`) | Nothing is drawn and `charthover` does not fire. | Use text or ISO date labels, for example `['10 kg', '20 kg']` or `['2026-12-01', '2026-12-02']`. |
| Date labels and the legend readout | The legend shows a wrong year next to the values. | Read the date from `chart.labels[event.detail.index]` in `charthover` and show it in your own status line. |
| Pointer click on a line, area or bar chart | No `chartclick` event. | Use the `mouseup` pattern in section 4, or offer the keyboard path. |
| Text labels on the x axis | The label text is not printed on the axis. | Show the current label in a status line fed by `charthover`, or use ISO date labels when the data is a time series. |
| Legend readout values | The first legend row reads `Value` (or `Time` for dates) and shows `--` until the pointer is over the plot. | This row is the x value; the series rows below it hold the numbers. |
| Unknown `type` value | The property keeps the value you set, and the chart draws a line chart. | Use one of the six listed types. |
| Showing and hiding series from the legend | Clicking a legend entry does nothing in this version. | Assign a `series` array that contains only the entries you want to show. |

## 7. Environment notes

- Line, area and bar charts need a browser 2D canvas. Where no canvas is
  available (for example in some headless test environments), the library
  logs a warning and leaves the plot empty instead of stopping the page.
  Pie, donut and sparkline charts use SVG and work without a canvas.
- Canvas charts resize to their container when the browser provides
  `ResizeObserver`; no extra code is needed for a responsive layout.
- The element has no markup syntax for `labels`, `series` or `slices`.
  Assign them as properties after the element is in the page.
