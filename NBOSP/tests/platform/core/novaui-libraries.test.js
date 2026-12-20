// @vitest-environment jsdom
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NovaRichText } from '../../../js/libraries/os.nova-rich-text/nova-rich-text.js';
import { NovaChart } from '../../../js/libraries/os.nova-charts/nova-charts.js';

// ── os.nova-rich-text and os.nova-charts — element-only smoke tests ──────
//
// The bundles register <nova-*> elements and expose nothing else: apps set
// attributes and properties exactly like the os.nova-ui kit. jsdom has no
// canvas, so the uPlot-backed chart modes take their documented inert path
// here; the SVG modes and the editor run for real.

const settle = () => new Promise(resolve => queueMicrotask(resolve));

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('os.nova-rich-text bundle', () => {
  it('registers <nova-rich-text> and boots the editor with a toolbar', () => {
    expect(customElements.get('nova-rich-text')).toBe(NovaRichText);
    const element = document.createElement('nova-rich-text');
    element.innerHTML = '<p>Hello <strong>Nova</strong></p>';
    document.body.append(element);

    expect(element.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('true');
    expect(element.value).toContain('<strong>Nova</strong>');
    // os.nova-ui is not loaded here, so the toolbar falls back to native
    // buttons with the same activation contract. The default toolbar is
    // the fourteen built-ins, link and image before undo/redo.
    const buttons = [...element.querySelectorAll('.nova-rich-text-toolbar button')];
    expect(buttons.length).toBe(14);
    expect(buttons[0].getAttribute('aria-label')).toBe('Bold');
    expect(buttons[10].getAttribute('aria-label')).toBe('Insert link');
    expect(buttons[11].getAttribute('aria-label')).toBe('Insert image');
  });

  it('replaces content through the value property without firing input', () => {
    const element = document.createElement('nova-rich-text');
    document.body.append(element);
    const inputs = vi.fn();
    element.addEventListener('input', inputs);

    element.value = '<p>Replaced</p>';
    expect(element.value).toContain('Replaced');
    expect(inputs).not.toHaveBeenCalled();
  });

  it('runs toolbar commands, flips aria-pressed and reports edits through input', () => {
    const element = document.createElement('nova-rich-text');
    element.value = '<p>plain</p>';
    document.body.append(element);
    const inputs = vi.fn();
    element.addEventListener('input', inputs);

    // The selection starts collapsed, so a mark toggle would only set a
    // stored mark; the heading command converts the current node, which is
    // visible in the serialized value.
    const h1 = element.querySelector('[aria-label="Heading 1"]');
    expect(h1.getAttribute('aria-pressed')).toBe('false');
    h1.click();
    expect(element.value).toContain('<h1>');
    expect(h1.getAttribute('aria-pressed')).toBe('true');
    expect(inputs).toHaveBeenCalled();
  });

  it('uses NovaUI prompt for link URLs instead of the native prompt', async () => {
    const { NovaUI } = await import('../../../js/libraries/os.nova-ui/nova-ui.js');
    globalThis.NovaUI = NovaUI;
    const promptSpy = vi.fn();
    vi.stubGlobal('prompt', promptSpy);
    const element = document.createElement('nova-rich-text');
    document.body.append(element);
    element.querySelector('[aria-label="Insert link"]').click();
    await settle();
    expect(document.querySelector('nova-modal')).not.toBeNull();
    expect(promptSpy).not.toHaveBeenCalled();
    document.querySelector('nova-modal').querySelectorAll('nova-button')[0].click();
    delete globalThis.NovaUI;
    vi.unstubAllGlobals();
  });

  it('blocks editing while disabled and reflects the attribute to a property', () => {
    const element = document.createElement('nova-rich-text');
    document.body.append(element);
    element.disabled = true;
    expect(element.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('false');
    element.disabled = false;
    expect(element.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('true');
  });
});

describe('os.nova-charts bundle', () => {
  it('keeps uPlot sizing intrinsic and its legend in normal flow', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-charts/nova-charts.css'), 'utf8');
    expect(stylesheet).toMatch(/\.nova-chart-body \.uplot\s*\{[^}]*width:\s*min-content/);
    expect(stylesheet).toMatch(/\.nova-chart-body \.uplot canvas\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/);
    expect(stylesheet).toMatch(/\.nova-chart-body \.u-legend\s*\{[^}]*margin:\s*var\(--nova-space-4\) auto 0/);
    expect(stylesheet).not.toMatch(/\.nova-chart-body \.uplot\s*\{[^}]*display:\s*grid/);
    expect(stylesheet).toMatch(/\.nova-chart-body \.u-cursor-pt\s*\{[^}]*border-radius:\s*50%/);
    expect(stylesheet).toMatch(/\.nova-chart-body \.u-cursor-pt\.u-off\s*\{\s*display:\s*none/);
  });

  it('registers <nova-chart> with type and height as attributes, data as properties', () => {
    expect(customElements.get('nova-chart')).toBe(NovaChart);
    const element = document.createElement('nova-chart');
    document.body.append(element);
    expect(element.type).toBe('line');
    element.type = 'pie';
    expect(element.getAttribute('type')).toBe('pie');
    element.slices = [{ label: 'A', value: 1 }];
    expect(element.hasAttribute('slices')).toBe(false);
    expect(element.height).toBe(200);
  });

  it('renders pie and donut slices as SVG arcs with a legend', async () => {
    const element = document.createElement('nova-chart');
    element.type = 'pie';
    document.body.append(element);
    element.slices = [
      { label: 'Image', value: 60 },
      { label: 'Text', value: 40 },
    ];
    await settle();

    expect(element.querySelectorAll('path').length).toBe(2);
    const legend = [...element.querySelectorAll('.nova-chart-legend-item')];
    expect(legend).toHaveLength(2);
    expect(legend[0].textContent).toContain('Image');
    expect(legend[0].textContent).toContain('60%');
    expect(element.querySelector('.nova-chart-body').style.height).toBe('');
    expect(element.querySelector('svg').getAttribute('width')).toBe('200');
    expect(element.querySelector('svg').getAttribute('height')).toBe('200');

    element.type = 'donut';
    await settle();
    expect(element.querySelectorAll('path').length).toBe(2);
  });

  it('fires chartclick with the slice data when a pie slice is clicked', async () => {
    const element = document.createElement('nova-chart');
    element.type = 'pie';
    document.body.append(element);
    element.slices = [
      { label: 'Image', value: 60 },
      { label: 'Text', value: 40 },
    ];
    await settle();

    const clicks = vi.fn();
    element.addEventListener('chartclick', clicks);
    const slice = element.querySelector('path[data-nova-slice-index="0"]');
    expect(slice).not.toBeNull();
    expect(slice.getAttribute('tabindex')).toBe('0');
    // SVG elements have no .click() in jsdom; a bubbled event drives the
    // same delegated listener.
    slice.dispatchEvent(new Event('click', { bubbles: true }));
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(clicks.mock.calls[0][0].detail).toMatchObject({ kind: 'slice', index: 0, label: 'Image', value: 60 });
  });

  it('activates slice paths with Enter and keyboard cursor charts with Space', async () => {
    const pie = document.createElement('nova-chart');
    pie.type = 'pie';
    document.body.append(pie);
    pie.slices = [{ label: 'Image', value: 60 }];
    await settle();
    const sliceClicks = vi.fn();
    pie.addEventListener('chartclick', sliceClicks);
    pie.querySelector('path').dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true,
    }));
    expect(sliceClicks).toHaveBeenCalledTimes(1);

    const chart = document.createElement('nova-chart');
    chart.labels = ['A', 'B'];
    chart.series = [{ label: 'Count', values: [1, 2] }];
    document.body.append(chart);
    await settle();
    const chartClicks = vi.fn();
    chart.addEventListener('chartclick', chartClicks);
    chart.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowRight', bubbles: true, cancelable: true,
    }));
    chart.dispatchEvent(new KeyboardEvent('keydown', {
      key: ' ', bubbles: true, cancelable: true,
    }));
    expect(chartClicks).toHaveBeenCalledTimes(1);
    expect(chartClicks.mock.calls[0][0].detail).toMatchObject({
      index: 1, label: 'B', values: [{ label: 'Count', value: 2 }],
    });
  });

  it('uses shape-following keyboard focus instead of a browser rectangle', () => {
    const stylesheet = readFileSync(path.join(process.cwd(), 'js/libraries/os.nova-charts/nova-charts.css'), 'utf8');
    expect(stylesheet).toMatch(
      /\.nova-chart-svg path\[data-nova-slice-index\]:focus\s*\{\s*outline:\s*none;\s*\}/,
    );
    expect(stylesheet).toMatch(
      /\.nova-chart-svg path\[data-nova-slice-index\]:focus-visible\s*\{[^}]*filter:\s*drop-shadow\(0 0 2px var\(--nova-focus-ring-color\)\)/,
    );
  });

  it('exposes bar-grouping as an attribute with overlap as the default', () => {
    const element = document.createElement('nova-chart');
    document.body.append(element);
    expect(element.barGrouping).toBe('overlap');
    element.barGrouping = 'side';
    expect(element.getAttribute('bar-grouping')).toBe('side');
    expect(element.observedAttributes === undefined).toBe(true);
  });

  it('renders a sparkline as SVG without axes or legend', async () => {
    const element = document.createElement('nova-chart');
    element.type = 'sparkline';
    document.body.append(element);
    element.series = [{ label: 'cpu', values: [1, 3, 2, 5, 4] }];
    await settle();

    const polyline = element.querySelector('polyline');
    expect(polyline?.getAttribute('points')).toBeTruthy();
    expect(element.querySelector('.nova-chart-legend')).toBe(null);
    expect(element.querySelector('.uplot')).toBe(null);
  });

  it('stays inert for canvas modes where canvas is unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const element = document.createElement('nova-chart');
    document.body.append(element);
    element.labels = [1, 2, 3, 4];
    element.series = [{ label: 'latency', values: [10, 20, 15, 30] }];
    await settle();

    // jsdom has no 2D canvas context or ResizeObserver: the bundle warns and
    // leaves the body empty instead of crashing the page.
    expect(warn).toHaveBeenCalled();
    expect(element.querySelector('.uplot')).toBe(null);
    warn.mockRestore();
  });
});
