# NovaUI charts (`os.nova-charts`)

`os.nova-charts` provides a single `<nova-chart>` element for common
time-series and part-to-whole visualizations. Set its chart type and supply
data through JavaScript properties. Line, area and bar charts use canvas;
pie, donut and sparkline charts use SVG.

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
- [2. Data and chart options](#2-data-and-chart-options)
- [3. Interaction and accessibility](#3-interaction-and-accessibility)
- [4. Sizing and appearance](#4-sizing-and-appearance)
- [5. Environment notes](#5-environment-notes)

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

Choose a chart type in markup, then set its data properties:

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

The chart updates when its type or height attributes change, or when one of
its data properties is assigned. Data properties are set in JavaScript;
they are not parsed from markup attributes.

The same element can change type and data in one app:

```js
const chart = document.querySelector('#downloads');

chart.type = 'area';
chart.height = 240;
chart.labels = ['2026-12-01', '2026-12-02', '2026-12-03'];
chart.series = [
  { label: 'Uploads', values: [12, 9, 24], stroke: '#58a6ff' },
  { label: 'Downloads', values: [40, 38, 52], stroke: '#3fb950' },
];
```

## 2. Data and chart options

| Attribute or property | Behavior |
|---|---|
| `type` | `line` by default; also supports `area`, `bar`, `pie`, `donut` and `sparkline`. |
| `height` | Height in CSS pixels. Defaults to `200`. The pie and donut graphic is no larger than either the chart width or this height; its legend is placed below it. |
| `bar-grouping` | How multiple bar series share an x slot: `overlap` (the default) draws every series on the slot center, so the bars stack on the same x; `side` gives each series its own slice of the slot and draws them side by side. Bar charts only. |
| `labels` | X values for line, area and bar charts. Numeric labels use a numeric scale; when all labels are date-parseable they use a time scale. Other labels are plotted by index, rather than shown as category tick labels. |
| `series` | Array of `{ label, values, stroke? }` objects for line, area and bar charts. Each `values` entry corresponds by index to a label. `stroke` optionally sets the series color. |
| `slices` | Array of `{ label, value, color? }` objects for pie and donut charts. `color` optionally sets a slice color. |

Area charts fill below each series line. By default bar charts are
outlined and plot each series using the same x values, so multiple bar
series overlap rather than appearing side by side; set
`bar-grouping="side"` when the series should stand next to each other. The
first and last bars may also meet the plot edges. Pie and donut charts
calculate shares from positive slice values; zero and negative values
contribute no area. If all values are zero or negative, the graphic is an
empty outline.

A sparkline reads the `values` array from the first `series` entry. It uses
the accent color and has no axes or legend. It is intended as a compact
visual companion to a value or summary supplied elsewhere in the app.

Series and slice colors default to the NovaUI palette. Changes to the data
properties are batched and rendered automatically; apps do not call a
separate draw method.

For side-by-side bars, set `barGrouping` (or the `bar-grouping` attribute)
to `side`:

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

Pie and donut charts use `slices`, not `labels`/`series`:

```html
<nova-chart id="share" type="pie" height="220"
  aria-label="Storage use by category"></nova-chart>

<nova-chart id="storage" type="donut" height="220"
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

A sparkline uses only the first series entry and ignores axes and legends:

```html
<nova-chart id="cpu" type="sparkline" height="48"
  aria-label="CPU usage over the last seven samples"></nova-chart>
```

```js
document.querySelector('#cpu').series = [
  { label: 'CPU', values: [3, 5, 4, 8, 6, 9, 7] },
];
```

## 3. Interaction and accessibility

Line, area and bar charts show a hover crosshair. The crosshair snaps to the
nearest x value, and the legend reports the series values at that position.
Click a series name in the legend to show or hide that series. Pie and donut
charts show a read-only legend with each slice's label and percentage.

Charts report where the user points and clicks so apps can build
drill-downs and live readouts:

- `charthover` fires while the pointer moves over a line, area or bar
  chart. Its detail is `{ index, label, values }` — the data index under
  the pointer, its x label, and an array of
  `{ label, value }` entries, one per series.
- `chartclick` fires on a click in the same `{ index, label, values }`
  shape for line, area and bar charts. Pie and donut slices are click
  targets themselves: each arc carries `tabindex="0"`, and clicking (or
  Enter on a focused slice) fires `chartclick` with
  `{ kind: 'slice', index, label, value }`.
- Use a click to drill down (filter a table by the clicked category) and a
  hover to feed a status line. Both events bubble from the chart element.

```js
const chart = document.querySelector('#downloads');
chart.addEventListener('chartclick', event => {
  const { index, label, values } = event.detail;
  filterTableByDay(label);          // drill into the clicked day
  console.log(values);              // [{ label: 'Uploads', value: 12 }, …]
});
```

For live pointer readouts, listen to `charthover`:

```js
const chart = document.querySelector('#downloads');
const status = document.querySelector('#status');
chart.addEventListener('charthover', event => {
  const { index, label, values } = event.detail;
  status.textContent = `${label}: ${values.map(entry =>
    `${entry.label}=${entry.value}`).join(', ')}`;
});
```

Canvas charts are tab-reachable. Arrow Left/Right move the keyboard cursor
between x values, and Enter/Space dispatches `chartclick` for the current
cursor. Pie and donut slice paths are also tab-reachable; Enter/Space on a
slice dispatches the same slice-shaped `chartclick`.

The chart host has the `img` accessibility role by default. Give informative
charts an `aria-label` that describes their data and purpose, as in the
example above. Pie and donut segments also have accessible labels containing
their names and shares.

## 4. Sizing and appearance

Charts fill the width of their container. Set `height` on the element to
choose the plot or graphic height:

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

The stylesheet uses NovaUI's `--nova-*` color and typography tokens for the
series palette, axes, grid and legend. Load `os.nova-ui` in the app for the
shared theme tokens; otherwise the chart uses its built-in color fallbacks.
Canvas charts resize to their container when `ResizeObserver` is available.

## 5. Environment notes

- Line, area and bar charts require a browser 2D canvas context. In
  environments without one (for example, some headless test environments),
  the chart warns and leaves that plot empty instead of stopping the page.
  Pie, donut and sparkline charts use SVG and do not require canvas.
- Numeric labels are treated as numeric x values; date-parseable labels are
  treated as dates only when the full label list parses as dates. Arbitrary
  categories use their array positions, so their text is not displayed on
  the x-axis.
- The element has no markup syntax for series or slices. Assign `labels`,
  `series` and `slices` as properties after selecting the chart type.
