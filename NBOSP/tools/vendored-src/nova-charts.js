// <nova-chart> source for os.nova-charts. tools/vendor-bundles.mjs bundles
// this entry with uPlot into js/libraries/os.nova-charts/nova-charts.js.
// The app-facing surface is element-only: a `type` attribute plus plain
// data properties — no public reactivity, signals or template API.
//
// Line, area and bar time-series render through uPlot on canvas; pie,
// donut and sparkline are hand-written SVG (createElementNS + text nodes —
// no markup strings, so a strict script-src CSP stays clean). Every colour
// is read from the --nova-* token set at render time, so charts follow the
// user's theme.
import uPlot from 'uplot';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PALETTE_FALLBACK = ['#58a6ff', '#3fb950', '#d29922', '#f85149', '#79b8ff', '#8b949e'];
// What uPlot's legend shows for a missing value, and a plain number
// formatter for numeric x labels (uPlot's own are not exported).
const LEGEND_DISP = '--';
const fmtNum = new Intl.NumberFormat().format;

function novaTokens() {
  const styles = getComputedStyle(document.documentElement);
  const read = (name, fallback) => (styles.getPropertyValue(name) || '').trim() || fallback;
  return {
    text: read('--nova-text', '#e6edf3'),
    text2: read('--nova-text-2', '#8b949e'),
    border: read('--nova-border', 'rgba(255, 255, 255, 0.12)'),
    accent: read('--nova-accent', '#58a6ff'),
    accentHover: read('--nova-accent-hover', '#79b8ff'),
    success: read('--nova-success', '#3fb950'),
    warning: read('--nova-warning', '#d29922'),
    danger: read('--nova-danger', '#f85149'),
    font: read('--nova-font', 'system-ui, sans-serif'),
  };
}

function withAlpha(color, alpha) {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) {
    const value = Math.round(alpha * 255).toString(16).padStart(2, '0');
    return `${color}${value}`;
  }
  return color;
}

function svgElement(tag, attributes = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

// One SVG arc segment from startAngle to endAngle (radians), optionally
// hollow for the donut shape.
function arcPath(cx, cy, outerRadius, innerRadius, start, end) {
  const point = (radius, angle) => [
    cx + radius * Math.sin(angle),
    cy - radius * Math.cos(angle),
  ];
  const largeArc = end - start > Math.PI ? 1 : 0;
  const [outerStartX, outerStartY] = point(outerRadius, start);
  const [outerEndX, outerEndY] = point(outerRadius, end);
  if (innerRadius <= 0) {
    return `M ${cx} ${cy} L ${outerStartX} ${outerStartY} A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEndX} ${outerEndY} Z`;
  }
  const [innerEndX, innerEndY] = point(innerRadius, end);
  const [innerStartX, innerStartY] = point(innerRadius, start);
  return [
    `M ${outerStartX} ${outerStartY}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEndX} ${outerEndY}`,
    `L ${innerEndX} ${innerEndY}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStartX} ${innerStartY}`,
    'Z',
  ].join(' ');
}

function renderPie(body, slices, { donut, tokens, size, palette }) {
  const total = slices.reduce((sum, slice) => sum + Math.max(slice.value, 0), 0);
  const svg = svgElement('svg', {
    width: size,
    height: size,
    viewBox: `0 0 ${size} ${size}`,
    role: 'img',
    class: 'nova-chart-svg',
  });

  if (total <= 0) {
    const empty = svgElement('circle', { cx: size / 2, cy: size / 2, r: size / 2 - 2, fill: 'none', stroke: tokens.border, 'stroke-width': 1 });
    svg.append(empty);
  } else {
    const radius = size / 2 - 2;
    const innerRadius = donut ? radius * 0.58 : 0;
    let angle = 0;
    slices.forEach((slice, index) => {
      const share = Math.max(slice.value, 0) / total;
      if (share <= 0) return;
      const sweep = share * Math.PI * 2;
      const path = svgElement('path', {
        d: arcPath(size / 2, size / 2, radius, innerRadius, angle, angle + Math.min(sweep, Math.PI * 2 - 0.0001)),
        fill: slice.color ?? palette[index % palette.length],
        stroke: tokens.border,
        'stroke-width': 1,
        'data-nova-slice-index': index,
      });
      // The name and share are announced by the group legend below; each
      // arc also carries its own accessible label and is a click target
      // for drill-down (the element translates clicks into chartclick).
      path.setAttribute('role', 'img');
      path.setAttribute('tabindex', '0');
      path.style.setProperty('cursor', 'pointer');
      path.setAttribute('aria-label', `${slice.label ?? ''} ${Math.round(share * 100)}%`.trim());
      svg.append(path);
      angle += sweep;
    });
  }
  body.append(svg);

  const legend = document.createElement('div');
  legend.className = 'nova-chart-legend';
  slices.forEach((slice, index) => {
    const row = document.createElement('span');
    row.className = 'nova-chart-legend-item';
    const dot = document.createElement('span');
    dot.className = 'nova-chart-legend-dot';
    dot.style.setProperty('background', slice.color ?? palette[index % palette.length]);
    const label = document.createElement('span');
    label.textContent = `${slice.label ?? ''} ${total > 0 ? Math.round((Math.max(slice.value, 0) / total) * 100) : 0}%`.trim();
    row.append(dot, label);
    legend.append(row);
  });
  body.append(legend);
}

function renderSparkline(body, values, { tokens, width, height }) {
  const svg = svgElement('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: 'none',
    role: 'img',
    class: 'nova-chart-svg',
  });
  const finite = values.filter(value => Number.isFinite(value));
  if (finite.length >= 2) {
    const min = Math.min(...finite);
    const max = Math.max(...finite);
    const span = max - min || 1;
    const stepX = width / Math.max(values.length - 1, 1);
    const points = values.map((value, index) => {
      const x = index * stepX;
      const y = height - 2 - ((value - min) / span) * (height - 4);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });
    svg.append(svgElement('polyline', {
      points: points.join(' '),
      fill: 'none',
      stroke: tokens.accent,
      'stroke-width': 1.5,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    }));
    const fill = svgElement('polygon', {
      points: [`0,${height}`, ...points, `${width},${height}`].join(' '),
      fill: withAlpha(tokens.accent, 0.14),
      stroke: 'none',
    });
    svg.prepend(fill);
  }
  body.append(svg);
}

// Labels may be numbers, date-parseable strings (time series) or arbitrary
// categories; uPlot needs numeric x values either way.
// The x axis takes numbers, date strings or plain categories. Numeric
// labels plot on a linear axis; categories plot as indexes and the axis
// shows the app's own strings through categoryLabel.
function toXValues(labels) {
  const categoryLabel = index => (Number.isInteger(index) && index >= 0 && index < labels.length
    ? String(labels[index])
    : '');
  if (labels.every(value => Number.isFinite(Number(value)))) {
    return { values: labels.map(Number), time: false, numeric: true, categoryLabel };
  }
  const parsed = labels.map(value => Date.parse(value));
  if (parsed.every(value => Number.isFinite(value))) return { values: parsed, time: true, numeric: false, categoryLabel: () => '' };
  return { values: labels.map((_, index) => index), time: false, numeric: false, categoryLabel };
}

function renderUPlot(body, config) {
  const { type, labels, series, width, height, palette, tokens, barGrouping, onHover, onClick, onLegend } = config;
  const x = toXValues(labels);
  const tokens_ = tokens;
  const seriesCount = series.length;
  // Side-by-side grouped bars: each series takes its own slice of the x
  // slot through uPlot's bar align offset, instead of all of them
  // overlapping on the slot center.
  const grouped = type === 'bar' && barGrouping === 'side' && seriesCount > 1;
  const groupWidth = grouped ? 0.9 / seriesCount : 0.7;
  const bandOffset = index => (grouped
    ? ((index / Math.max(seriesCount, 1)) - 0.5) * (0.9 - groupWidth)
    : 0);

  const uPlotSeries = [
    // The x series' legend cell shows the app's own label for the point.
    {
      value: (_self, val) => {
        if (val == null) return LEGEND_DISP;
        if (x.time === true) return new Date(val).toLocaleDateString();
        if (x.numeric === true) return fmtNum(val);
        return x.categoryLabel(val);
      },
      label: x.time === true ? 'Date' : 'X',
    },
    ...series.map((entry, index) => {
      const stroke = entry.stroke ?? palette[index % palette.length];
      return {
        label: entry.label ?? `Series ${index + 1}`,
        stroke,
        width: 2,
        spanGaps: true,
        fill: type === 'area' ? withAlpha(stroke, 0.18) : undefined,
        paths: type === 'bar'
          ? uPlot.paths.bars({
              size: [groupWidth],
              gap: 2,
              align: grouped ? bandOffset(index) : 0,
            })
          : undefined,
      };
    }),
  ];

  const options = {
    width,
    height,
    legend: { show: type !== 'sparkline' },
    cursor: {
      show: type !== 'sparkline',
      // uPlot's drag-click handler swallows the click that ends a drag, so
      // an ordinary click on the plot never reaches the element. Drag zoom
      // keeps its own events; a plain click bubbles to chartclick.
      drag: { setScale: true, x: true, y: false, dist: 0, uni: null, click: null },
      move: (plot, left, top) => {
        if (left < 0) return [left, top];
        const index = plot.posToIdx(left);
        const value = plot.data[0][index];
        // Hover reports the snapped index and label to the element.
        if (onHover && index >= 0) onHover({ index, label: value, values: null });
        return value == null ? [left, top] : [plot.valToPos(value, 'x'), top];
      },
    },
    scales: { x: { time: x.time === true } },
    axes: [
      {
        stroke: tokens_.text2,
        grid: { stroke: tokens_.border },
        ticks: { stroke: tokens_.border },
        font: `10px ${tokens_.font}`,
        // Categorical labels plot as indexes; the axis shows the app's
        // own strings. Numeric labels keep uPlot's number ticks; dates
        // stay in the app's timezone.
        values: x.numeric === true
          ? undefined
          : (_self, splits) => splits.map(split => x.categoryLabel(split)),
      },
      {
        stroke: tokens_.text2,
        grid: { stroke: tokens_.border },
        ticks: { stroke: tokens_.border },
        font: `10px ${tokens_.font}`,
      },
    ],
    series: uPlotSeries,
  };
  const data = [x.values, ...series.map(entry => entry.values)];

  // Headless environments (jsdom tests, page snapshots) have no 2D canvas
  // context: uPlot constructs but its draw pass crashes outside any try.
  // Probe once and go inert before touching uPlot, so a chart can never
  // break the page; a real app page always has canvas.
  if (!document.createElement('canvas').getContext('2d')) {
    console.warn('[nova-charts] canvas rendering unavailable here');
    return null;
  }

  let plot = null;
  try {
    plot = new uPlot(options, data, body);
  } catch (error) {
    console.warn('[nova-charts] canvas rendering failed:', error?.message ?? error);
    return null;
  }

  // Interactive callbacks: translate a pointer x position into a data
  // index, then report the label and every series value at that index.
  const report = (left, handler) => {
    if (typeof handler !== 'function') return;
    const index = plot.posToIdx(left);
    if (index == null || index < 0) return;
    const label = plot.data[0][index];
    const values = series.map((entry, seriesIndex) => ({
      label: entry.label ?? `Series ${seriesIndex + 1}`,
      value: plot.data[seriesIndex + 1]?.[index] ?? null,
    }));
    handler({ index, label, values });
  };
  if (onHover) {
    body.addEventListener('mousemove', event => {
      const rect = plot.over.getBoundingClientRect();
      const left = event.clientX - rect.left;
      if (left >= 0 && left <= rect.width) report(left, onHover);
    });
  }
  if (onClick) {
    body.addEventListener('click', event => {
      // A legend click toggles a series; it is not a chart click.
      if (event.target.closest?.('.u-legend')) return;
      const rect = plot.over.getBoundingClientRect();
      const left = event.clientX - rect.left;
      if (left >= 0 && left <= rect.width) report(left, onClick);
    });
  }

  // Legend labels toggle their series: uPlot keeps the hidden state in
  // series[i].show; a hidden series reports null until shown again.
  // uPlot's own legend handler runs first (toggle + isolate); this layer
  // only reports the resulting state through legendtoggle.
  const legendTable = body.querySelector('.u-legend');
  if (legendTable && typeof onLegend === 'function') {
    legendTable.addEventListener('click', event => {
      const labelCell = event.target.closest('tr th');
      if (!labelCell || !legendTable.contains(labelCell)) return;
      const row = labelCell.parentElement;
      const index = [...row.parentElement.children].indexOf(row);
      const entry = plot.series[index];
      if (!entry || index === 0) return;
      onLegend({ index: index - 1, label: entry.label, show: entry.show !== false });
    });
  }
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => {
      const nextWidth = body.clientWidth || width;
      if (nextWidth > 0 && Math.abs(nextWidth - plot.width) > 1) plot.setSize({ width: nextWidth, height });
    });
    observer.observe(body);
    if (body.__novaChartResize) body.__novaChartResize.disconnect();
    body.__novaChartResize = observer;
  }
  return plot;
}

const hasDom = typeof document !== 'undefined' && typeof HTMLElement !== 'undefined';

class NovaChart extends (hasDom ? HTMLElement : class {}) {
  static get observedAttributes() { return ['type', 'height', 'bar-grouping']; }

  get type() { return this.getAttribute('type') ?? 'line'; }
  set type(value) { this.setAttribute('type', value ?? 'line'); }

  // bar-grouping: 'overlap' (default, all series share the x slot) or
  // 'side' (each series takes its own slice of the slot).
  get barGrouping() { return this.getAttribute('bar-grouping') ?? 'overlap'; }
  set barGrouping(value) { this.setAttribute('bar-grouping', value ?? 'overlap'); }

  // x-axis labels: numbers, date strings or categories.
  get labels() { return this.__novaLabels ?? []; }
  set labels(value) {
    this.__novaLabels = Array.isArray(value) ? value : [];
    this.__schedule();
  }

  // [{ label, values: number[], stroke? }] for line/area/bar.
  get series() { return this.__novaSeries ?? []; }
  set series(value) {
    this.__novaSeries = Array.isArray(value) ? value : [];
    this.__schedule();
  }

  // [{ label, value, color? }] for pie/donut.
  get slices() { return this.__novaSlices ?? []; }
  set slices(value) {
    this.__novaSlices = Array.isArray(value) ? value : [];
    this.__schedule();
  }

  get height() {
    const height = Number(this.getAttribute('height'));
    return Number.isFinite(height) && height > 0 ? height : 200;
  }
  set height(value) { this.setAttribute('height', String(value)); }

  connectedCallback() {
    if (this.__novaReady) return;
    this.__novaReady = true;
    if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
    // Line, area and bar charts are one Tab stop with a keyboard cursor;
    // pie and donut charts are reached through their slices.
    this.__novaChartCursor = 0;
    if (this.type !== 'pie' && this.type !== 'donut') this.tabIndex = 0;
    this.__body = document.createElement('div');
    this.__body.className = 'nova-chart-body';
    // Slice paths are clickable drill-down targets: clicking a pie or
    // donut slice fires chartclick with the slice's data.
    this.__body.addEventListener('click', event => {
      const path = event.target.closest?.('path[data-nova-slice-index]');
      if (!path || !this.__body.contains(path)) return;
      const index = Number(path.dataset.novaSliceIndex);
      const slice = (this.__novaSlices ?? [])[index];
      if (slice) this.dispatchEvent(new CustomEvent('chartclick', {
        bubbles: true,
        detail: { kind: 'slice', index, label: slice.label ?? '', value: slice.value ?? null },
      }));
    });
    this.__body.addEventListener('keydown', event => {
      const path = event.target.closest?.('path[data-nova-slice-index]');
      if (!path || !this.__body.contains(path)) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      path.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    // Arrow Left and Right move the cursor along the labels; Enter or
    // Space reports the labelled point through chartclick.
    this.addEventListener('keydown', event => {
      if (this.type === 'pie' || this.type === 'donut') return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const count = Math.max((this.__novaLabels ?? []).length, 1);
        const direction = event.key === 'ArrowRight' ? 1 : -1;
        this.__novaChartCursor = (this.__novaChartCursor + direction + count) % count;
        return;
      }
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      const index = this.__novaChartCursor;
      const label = (this.__novaLabels ?? [])[index] ?? index;
      const values = (this.__novaSeries ?? []).map((entry, seriesIndex) => ({
        label: entry.label ?? `Series ${seriesIndex + 1}`,
        value: entry.values?.[index] ?? null,
      }));
      if (values.length > 0) {
        this.dispatchEvent(new CustomEvent('chartclick', { bubbles: true, detail: { index, label, values } }));
      }
    });
    this.append(this.__body);
    this.__schedule();
  }

  disconnectedCallback() {
    this.__body?.__novaChartResize?.disconnect();
    this.__plot?.destroy();
    this.__plot = null;
    this.__novaReady = false;
  }

  attributeChangedCallback() { this.__schedule(); }

  __schedule() {
    if (this.__renderQueued) return;
    this.__renderQueued = true;
    queueMicrotask(() => {
      this.__renderQueued = false;
      if (this.isConnected) this.render();
    });
  }

  render() {
    if (!this.__body) return;
    this.__plot?.destroy();
    this.__plot = null;
    this.__body.textContent = '';
    const tokens = novaTokens();
    const palette = [tokens.accent, tokens.success, tokens.warning, tokens.danger, tokens.accentHover, tokens.text2];
    const type = this.type;
    const width = Math.max(this.clientWidth || 320, 80);
    const height = this.height;

    if (type === 'pie' || type === 'donut') {
      renderPie(this.__body, this.__novaSlices ?? [], { donut: type === 'donut', tokens, palette, size: Math.min(width, height) });
    } else if (type === 'sparkline') {
      renderSparkline(this.__body, this.__novaSeries[0]?.values ?? [], { tokens, width, height });
    } else {
      this.__plot = renderUPlot(this.__body, {
        type,
        labels: this.__novaLabels ?? [],
        series: this.__novaSeries ?? [],
        width,
        height,
        palette,
        tokens,
        barGrouping: this.barGrouping,
        // Element events: apps listen on the element, the renderer reports
        // translated data points. chartclick drives drill-downs (filter a
        // table by the clicked bar); charthover feeds readouts.
        onHover: detail => this.dispatchEvent(new CustomEvent('charthover', { bubbles: true, detail })),
        onClick: detail => this.dispatchEvent(new CustomEvent('chartclick', { bubbles: true, detail })),
        onLegend: detail => this.dispatchEvent(new CustomEvent('legendtoggle', { bubbles: true, detail })),
      }) ?? null;
    }
  }
}

if (hasDom && typeof customElements !== 'undefined' && !customElements.get('nova-chart')) {
  customElements.define('nova-chart', NovaChart);
}

export { NovaChart };
