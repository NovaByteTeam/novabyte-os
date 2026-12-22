// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { html, render, repeat, nothing } from '../../../js/libraries/os.lit-html/lit-html.js';
import { signal, computed, effect, batch } from '../../../js/libraries/os.signals-core/signals-core.js';
import { createElement, createIcons, icons } from '../../../js/libraries/os.lucide/lucide.js';
import * as temporalFmt from '../../../js/libraries/os.temporal-fmt/temporal-fmt.js';
import { z, ZodError } from '../../../js/libraries/os.zod/zod.js';
import { analyze, renderSafeMarkdown, sanitizeHtml } from '../../../js/libraries/os.nitpicky-md/nitpicky-md.js';
import * as Papa from '../../../js/libraries/os.papaparse/papaparse.js';

describe('os.lit-html bundle', () => {
  let host;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });

  it('renders and re-renders templates into live DOM', () => {
    render(html`<p class="greet">Hello ${'Nova'}</p>`, host);
    expect(host.querySelector('.greet')?.textContent).toBe('Hello Nova');
    render(html`<p class="greet">Hello ${'again'}</p>`, host);
    expect(host.querySelector('.greet')?.textContent).toBe('Hello again');
    expect(host.querySelectorAll('.greet').length).toBe(1);
  });

  it('reconciles the repeat directive across renders', () => {
    render(html`<ul>${repeat(['a', 'b'], item => item, item => html`<li>${item}</li>`)}</ul>`, host);
    expect(host.querySelectorAll('li').length).toBe(2);
    render(html`<ul>${repeat(['a', 'b', 'c'], item => item, item => html`<li>${item}</li>`)}</ul>`, host);
    expect(host.querySelectorAll('li').length).toBe(3);
    expect(host.querySelectorAll('li')[2].textContent).toBe('c');
  });

  it('binds events through the template', () => {
    const clicked = vi.fn();
    render(html`<button @click=${clicked}>Go</button>`, host);
    host.querySelector('button').click();
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('renders nothing where nothing is passed', () => {
    render(html`<p>${nothing}</p>`, host);
    // lit keeps an anchor comment for the part, but no text or element.
    expect(host.querySelector('p')?.textContent).toBe('');
    expect(host.querySelector('p')?.children.length).toBe(0);
  });
});

describe('os.signals-core bundle', () => {
  it('tracks and recomputes', () => {
    const count = signal(1);
    const doubled = computed(() => count.value * 2);
    expect(doubled.value).toBe(2);

    let runs = 0;
    const stop = effect(() => {
      doubled.value;
      runs += 1;
    });
    expect(runs).toBe(1);
    count.value = 2;
    expect(doubled.value).toBe(4);
    expect(runs).toBe(2);
    stop();
    count.value = 3;
    expect(runs).toBe(2);
  });

  it('batches writes into one effect run', () => {
    const a = signal(1);
    const b = signal(2);
    let runs = 0;
    const stop = effect(() => {
      a.value;
      b.value;
      runs += 1;
    });
    expect(runs).toBe(1);
    batch(() => {
      a.value = 10;
      b.value = 20;
    });
    expect(runs).toBe(2);
    stop();
  });
});

describe('os.lucide bundle', () => {
  it('keeps vendored library manifest versions in sync with installed npm packages', () => {
    const packages = {
      'os.lit-html': 'lit-html',
      'os.signals-core': '@preact/signals-core',
      'os.lucide': 'lucide',
      'os.nova-rich-text': '@tiptap/core',
      'os.nova-charts': 'uplot',
      'os.nova-vlist': '@tanstack/virtual-core',
      'os.temporal-fmt': 'temporal-fmt',
      'os.zod': 'zod',
      'os.nitpicky-md': 'nitpicky-md',
      'os.papaparse': 'papaparse',
    };

    for (const [libraryId, packageName] of Object.entries(packages)) {
      const manifest = JSON.parse(readFileSync(`js/libraries/${libraryId}/manifest.json`, 'utf8'));
      const packageManifest = JSON.parse(readFileSync(`node_modules/${packageName}/package.json`, 'utf8'));
      expect(manifest.version, libraryId).toBe(packageManifest.version);
    }

    const markdown = JSON.parse(readFileSync('js/libraries/os.nitpicky-md/manifest.json', 'utf8'));
    const purifier = JSON.parse(readFileSync('node_modules/dompurify/package.json', 'utf8'));
    expect(readFileSync('js/libraries/os.nitpicky-md/nitpicky-md.js', 'utf8'))
      .toContain(`DOMPurify ${purifier.version}`);
    expect(markdown.exports).toContain('renderSafeMarkdown');
    expect(markdown.exports).toContain('analyze');
    expect(markdown.exports).not.toContain('render');
    expect(markdown.exports).not.toContain('renderNode');
  });

  it('stores icon definitions as lazy data instead of eager module declarations', () => {
    const source = readFileSync('js/libraries/os.lucide/lucide.js', 'utf8');
    expect(source).toContain('var iconData = ');
    expect(source).not.toMatch(/^var [A-Z][A-Za-z0-9]+ = \[/m);
  });

  it('retains the full icon map without eagerly rendering unused icons', () => {
    expect(Object.keys(icons).length).toBeGreaterThan(2000);

    const accessed = [];
    const lazyIcons = new Proxy({
      Search: icons.Search,
      Calendar: icons.Calendar,
    }, {
      get(target, name, receiver) {
        if (typeof name === 'string') accessed.push(name);
        return Reflect.get(target, name, receiver);
      },
    });
    document.body.innerHTML = '<i data-lucide="search"></i>';
    createIcons({ icons: lazyIcons });

    expect(accessed).toEqual(['Search']);
    expect(document.querySelector('svg')).not.toBeNull();
  });

  it('builds an svg element from an icon node', () => {
    const svg = createElement(icons.Search);
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.querySelectorAll('*').length).toBeGreaterThan(0);
  });

  it('passes attributes through to the svg', () => {
    const svg = createElement(icons.Check, { width: 32, height: 32, 'aria-hidden': 'true' });
    expect(svg.getAttribute('width')).toBe('32');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  it('replaces data-lucide placeholders with svg icons', () => {
    document.body.innerHTML = '<i data-lucide="search"></i>';
    createIcons({ icons });
    expect(document.querySelector('i[data-lucide]')).toBeNull();
    expect(document.querySelector('svg')).not.toBeNull();
  });
});

describe('os.temporal-fmt bundle', () => {
  it('formats and strictly parses native Temporal values', () => {
    const date = Temporal.PlainDate.from('2026-08-04');
    expect(temporalFmt.format(date, 'yyyy-MM-dd')).toBe('2026-08-04');
    expect(temporalFmt.parse('yyyy-MM-dd', '2026-08-04').equals(date)).toBe(true);
    expect(() => temporalFmt.parse('yyyy-MM-dd', '2026-02-30')).toThrow();
  });
});

describe('os.zod bundle', () => {
  it('validates data and exposes its typed validation error', () => {
    const schema = z.object({ name: z.string() });
    expect(schema.safeParse({ name: 'Nova' }).success).toBe(true);
    const invalid = schema.safeParse({ name: 1 });
    expect(invalid.success).toBe(false);
    expect(invalid.error).toBeInstanceOf(ZodError);
  });
});

describe('os.nitpicky-md bundle', () => {
  it('reports near-miss diagnostics and sanitizes rendered HTML', () => {
    expect(analyze('#Heading').diagnostics.some(diagnostic => diagnostic.code === 'atx-missing-space')).toBe(true);

    const rendered = renderSafeMarkdown('# Hello\n\n<script>alert(1)</script><img src=x onerror=alert(1)>');
    expect(rendered).toContain('<h1>Hello</h1>');
    expect(rendered).not.toMatch(/<script|onerror=/i);
    expect(sanitizeHtml('<a href="javascript:alert(1)">link</a>')).not.toContain('javascript:');
  });
});

describe('os.papaparse bundle', () => {
  it('parses header rows and serializes CSV', () => {
    expect(Papa.parse('name,count\nNova,2', { header: true }).data)
      .toEqual([{ name: 'Nova', count: '2' }]);
    expect(Papa.unparse([{ name: 'Nova', count: 2 }]))
      .toBe('name,count\r\nNova,2');
  });
});
