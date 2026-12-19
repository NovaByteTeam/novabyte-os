# NovaUI charts (`os.nova-charts`)

`os.nova-charts` is the OS's charting library. It ships one element,
`<nova-chart>`, which renders line, area and bar time-series on canvas,
and pie, donut and sparkline charts as SVG.
Everything is styled from the kit's `--nova-*` token set at render time,
so charts follow the user's theme without any code on your side.

| | |
|---|---|
| Library id | `os.nova-charts` |
| API version | `1` |
| Files | `nova-charts.js` (the element), `nova-charts.css` (chart styling) |
| Export | `NovaChart` (the element class) |
| Dependencies | none |
| Runs in | webview and iframe app pages |

## 1. Declaring and importing

Declare the library in the manifest's `uses` array; the import registers
the element:

```json
{
  "uses": [
    { "id": "os.nova-charts", "api": 1 }
  ]
}
```

```js
// The import registers the element.
await NovaLibraries.import('os.nova-charts');
document.querySelector('#status').textContent = 'charts ready';
```

## 2. The element

One element, six chart kinds, selected with the `type` attribute. The
data lives in plain properties — arrays never reflect to attributes:

```html
<nova-chart type="bar" height="180" id="timeline"></nova-chart>
```

```js
const timeline = document.querySelector('#timeline');
timeline.labels = ['2026-12-01', '2026-12-02', '2026-12-03'];
timeline.series = [
  { label: 'Uploads', values: [12, 9, 24] },
  { label: 'Downloads', values: [40, 38, 52] },
];
document.querySelector('#status').textContent = `plotted ${timeline.series.length} series`;
```

| Attribute / property | Contract |
|---|---|
| `type` | `line` (default), `area`, `bar` — canvas time-series; `pie`, `donut`, `sparkline` — SVG. |
| `height` | Chart height in CSS pixels (default 200). |
| `labels` | x-axis values: numbers, date-parseable strings (rendered as a time scale) or arbitrary categories (plotted by index). |
| `series` | `[{ label, values: number[], stroke? }]` for the canvas kinds and sparklines. |
| `slices` | `[{ label, value, color? }]` for pie and donut. |

Setting any of these re-renders the chart on the next microtask; the app
never drives drawing itself. Series colours default to the token palette
(`--nova-accent`, `--nova-success`, `--nova-warning`, `--nova-danger`,
…), and axes, grid and legend use the text and border tokens, so a theme
or appearance change restyles the next render.

Pie and donut slices carry an accessible label with their share, and the
legend names each slice with its percentage. The sparkline renders a bare
stroke with a soft fill and no axes or legend — it is decoration around a
number the app announces.

## 3. Styling rules

Style with the kit tokens, not hardcoded colours; `nova-charts.css` applies
the token set to the chart. Sizing follows the element's width; the canvas resizes with its container when the platform
ResizeObserver is available.

## 4. Things that trip people up

- **Canvas needs a canvas.** In environments without a 2D canvas context
  (jsdom tests, page snapshots) the element warns and stays inert instead
  of crashing the page; the SVG kinds still render there.
- **Labels decide the scale.** Date strings give you a real time axis;
  arbitrary categories are plotted by index with a numeric axis.
- **Data is property-only.** There is no markup form for rows or slices —
  set `series`/`slices`/`labels` on the element.
