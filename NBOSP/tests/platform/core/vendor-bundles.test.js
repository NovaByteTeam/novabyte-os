// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { html, render, repeat, nothing } from '../../../js/libraries/os.lit-html/lit-html.js';
import { signal, computed, effect, batch } from '../../../js/libraries/os.signals-core/signals-core.js';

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
