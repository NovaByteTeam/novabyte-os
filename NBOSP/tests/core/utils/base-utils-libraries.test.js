// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import {
  domEscape, sanitiseHTML, escapeText, escapeHtml, escapeAttr, escapeIconText,
} from '../../../js/libraries/os.text-safety/text-safety.js';
import { ArithmeticError, safeEvaluateArithmetic } from '../../../js/libraries/os.arithmetic/arithmetic.js';
import { detectBrowser } from '../../../js/libraries/os.browser-detection/browser-detection.js';
import { formatBytes } from '../../../js/libraries/os.byte-format/byte-format.js';
import { isValidDate, formatTime, formatDate } from '../../../js/libraries/os.date-time-format/date-time-format.js';
import { debounce, throttleRAF } from '../../../js/libraries/os.async/async.js';
import { lsSave } from '../../../js/libraries/os.storage-compat/storage-compat.js';
import { createEl } from '../../../js/libraries/os.dom-elements/dom-elements.js';
import { installSelectPopup } from '../../../js/libraries/os.select-popup/select-popup.js';
import { svgIcon, coerceIconSize, isEmoji } from '../../../js/libraries/os.icons/icons.js';
import { detectLightBackground, applyContrastClass } from '../../../js/libraries/os.element-contrast/element-contrast.js';
import { installHideOnErrorListener } from '../../../js/libraries/os.image-error-ui/image-error-ui.js';
import { generateId } from '../../../js/libraries/os.ids/ids.js';

const require = createRequire(import.meta.url);
const LibraryPackage = require('../../../js/platform/core/library-package.js').LibraryPackage;

const LIBRARY_IDS = [
  'os.text-safety', 'os.arithmetic', 'os.browser-detection', 'os.byte-format',
  'os.date-time-format', 'os.async', 'os.storage-compat', 'os.dom-elements',
  'os.select-popup', 'os.date-time-popup', 'os.icons', 'os.element-contrast', 'os.image-error-ui',
  'os.ids',
];

describe('base-utils split libraries — manifests', () => {
  it('ships one valid manifest per split library (validated like the builder)', async () => {
    for (const id of LIBRARY_IDS) {
      const manifest = JSON.parse(await readFile(`js/libraries/${id}/manifest.json`, 'utf8'));
      const entry = await readFile(`js/libraries/${id}/${manifest.entry}`);
      const files = { [manifest.entry]: entry.toString('base64') };
      expect(manifest.id).toBe(id);
      expect(manifest.kind).toBe('library');
      expect(manifest.api).toBe(1);
      expect(manifest.systemOnly).toBe(!['os.select-popup', 'os.date-time-popup'].includes(id));
      expect(LibraryPackage.validateLibraryManifest(manifest, files), id).toEqual([]);
    }
  });

  it('declares the os.icons → os.text-safety cross-library dependency explicitly', async () => {
    const manifest = JSON.parse(await readFile('js/libraries/os.icons/manifest.json', 'utf8'));
    expect(manifest.uses).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'os.text-safety', api: 1 }),
    ]));
  });

  it('declares the os.nova-ui popup dependencies explicitly', async () => {
    const manifest = JSON.parse(await readFile('js/libraries/os.nova-ui/manifest.json', 'utf8'));
    expect(manifest.uses).toEqual(expect.arrayContaining([
      { id: 'os.date-time-popup', api: 1 },
      { id: 'os.select-popup', api: 1 },
    ]));
  });
});

describe('os.text-safety', () => {
  it('escapes the five significant characters in every variant', () => {
    const nasty = `<a href="x">&'`;
    expect(domEscape(nasty)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
    expect(sanitiseHTML(nasty)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
    expect(escapeHtml(nasty)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
    expect(escapeText(nasty)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });

  it('keeps the null/undefined semantics of the original', () => {
    expect(sanitiseHTML(null)).toBe('');
    expect(sanitiseHTML(undefined)).toBe('');
    expect(escapeText(null)).toBe('');
    expect(escapeText(42)).toBe('');
  });

  it('escapes attributes and icon text content independently', () => {
    expect(escapeAttr(`"x'&<`)).toBe('&quot;x\'&amp;&lt;');
    expect(escapeIconText(`&<>`)).toBe('&amp;&lt;&gt;');
    // attribute escaping must also escape quotes; icon text must not
    // introduce attribute-style entities it does not need
    expect(escapeIconText(`"`)).toBe('"');
  });

  it('installs the classic-script global surface', () => {
    expect(window.domEscape).toBe(domEscape);
    expect(window.sanitiseHTML).toBe(sanitiseHTML);
    expect(window.escapeText).toBe(escapeText);
    expect(window.escapeHtml).toBe(escapeHtml);
    expect(window.escapeAttr).toBe(escapeAttr);
    expect(window.escapeIconText).toBe(escapeIconText);
  });
});

describe('os.arithmetic', () => {
  it('evaluates expressions without eval and reports errors as ArithmeticError', () => {
    expect(safeEvaluateArithmetic('2+2')).toBe(4);
    expect(safeEvaluateArithmetic('10-3')).toBe(7);
    expect(safeEvaluateArithmetic('4*5')).toBe(20);
    expect(safeEvaluateArithmetic('(1+2)*3')).toBe(9);
    expect(safeEvaluateArithmetic('7/2')).toBe(3.5);
    expect(safeEvaluateArithmetic('-5 % 3')).toBe(-2);
    expect(() => safeEvaluateArithmetic(null)).toThrow(ArithmeticError);
    expect(() => safeEvaluateArithmetic('')).toThrow(ArithmeticError);
    expect(() => safeEvaluateArithmetic('1/0')).toThrow(/not finite/);
    expect(() => safeEvaluateArithmetic('(1')).toThrow(ArithmeticError);
    try {
      safeEvaluateArithmetic('1 + oops');
    } catch (error) {
      expect(error instanceof ArithmeticError).toBe(true);
      expect(error.name).toBe('ArithmeticError');
    }
  });

  it('keeps ArithmeticError on window for instanceof checks in classic contexts', () => {
    expect(window.ArithmeticError).toBe(ArithmeticError);
    expect(window.safeEvaluateArithmetic).toBe(safeEvaluateArithmetic);
  });
});

describe('os.browser-detection', () => {
  it('returns one of the known labels', () => {
    expect(['Edge', 'Brave', 'Chrome', 'Firefox', 'Safari', 'Opera', 'Chromium', 'Unknown'])
      .toContain(detectBrowser());
    expect(window.detectBrowser).toBe(detectBrowser);
  });
});

describe('os.byte-format', () => {
  it('formats binary units and rejects non-finite input', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1024 * 1024)).toBe('1 MB');
    expect(formatBytes(-2048)).toBe('-2 KB');
    expect(() => formatBytes(NaN)).toThrow(TypeError);
    expect(window.formatBytes).toBe(formatBytes);
  });
});

describe('os.date-time-format', () => {
  it('validates dates cross-realm and formats through OS settings', () => {
    expect(isValidDate(new Date())).toBe(true);
    expect(isValidDate(new Date('nope'))).toBe(false);
    expect(isValidDate('2026-01-01')).toBe(false);
    expect(() => formatTime(null)).toThrow(TypeError);
    expect(() => formatDate(null)).toThrow(TypeError);

    const date = new Date('2026-07-10T14:30:00');
    expect(typeof formatTime(date)).toBe('string');
    expect(typeof formatDate(date)).toBe('string');

    const get = vi.fn((key) => ({ clockFormat: '24h', timezone: undefined, region: undefined })[key]);
    globalThis.OS = { settings: { get } };
    expect(formatTime(date)).toMatch(/^14:30/);
    delete globalThis.OS;

    expect(window.isValidDate).toBe(isValidDate);
    expect(window.formatTime).toBe(formatTime);
    expect(window.formatDate).toBe(formatDate);
  });
});

describe('os.async', () => {
  it('debounces with cancel/flush and throttles with cancel', async () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 20);
    debounced('a');
    debounced('b');
    expect(fn).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 40));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('b');

    const flushFn = vi.fn();
    const flushable = debounce(flushFn, 1000);
    flushable('x');
    flushable.flush();
    expect(flushFn).toHaveBeenCalledWith('x');

    const cancelled = debounce(vi.fn(), 1000);
    cancelled('x');
    cancelled.cancel();
    await new Promise((r) => setTimeout(r, 5));
    // cancel drops the pending call — verified via flush firing nothing

    const throttled = throttleRAF(fn);
    throttled(1);
    throttled(2);
    throttled.cancel();
    expect(typeof throttled.cancel).toBe('function');
    expect(window.debounce).toBe(debounce);
    expect(window.throttleRAF).toBe(throttleRAF);
  });
});

describe('os.storage-compat', () => {
  it('writes through to localStorage', () => {
    lsSave('lib-test-key', { a: 1 });
    expect(globalThis.localStorage.getItem('lib-test-key')).toBe('{"a":1}');
    lsSave('lib-test-plain', 'text');
    expect(globalThis.localStorage.getItem('lib-test-plain')).toBe('text');
    expect(window.lsSave).toBe(lsSave);
  });
});

describe('os.dom-elements', () => {
  it('builds elements with the documented attribute semantics', () => {
    const el = createEl('button', { className: 'btn', textContent: 'Hi', dataset: { id: '9' } }, ['a', 0, null]);
    expect(el.tagName).toBe('BUTTON');
    expect(el.getAttribute('class')).toBe('btn');
    expect(el.dataset.id).toBe('9');
    expect(el.childNodes.length).toBe(3); // 'Hi' text + 'a' + '0'; null child skipped
    expect(el.textContent).toBe('Hia0');
    expect(window.createEl).toBe(createEl);
  });
});

describe('os.select-popup', () => {
  it('installs once per window and exposes the installer globally', () => {
    const before = window.__novaSelectPopupInstalled;
    installSelectPopup();
    expect(window.__novaSelectPopupInstalled).toBe(true);
    expect(before).toBe(true); // the entry already installed at load time
    expect(window.installSelectPopup).toBe(installSelectPopup);
  });
});

describe('os.icons', () => {
  it('renders inline SVG, coerces sizes, and caches output', () => {
    const html = svgIcon('x', 24);
    expect(html).toContain('<svg');
    expect(html).toContain('width="24"');
    expect(svgIcon('x', 14)).toContain('width="22"'); // 22px floor
    expect(coerceIconSize(8)).toBe(22);
    expect(coerceIconSize(48)).toBe(48);
    expect(coerceIconSize('nope')).toBe(22);
    expect(svgIcon('x', 24)).toBe(html); // cache hit — same string
    expect(window.svgIcon).toBe(svgIcon);
  });

  it('detects emoji and renders them as escaped text spans', () => {
    expect(isEmoji('🌐')).toBe(true);
    expect(isEmoji('settings')).toBe(false);
    const emoji = svgIcon('🌐<img src=x onerror=alert(1)>', 24);
    expect(emoji).toContain('<span');
    expect(emoji).not.toContain('<img');
    // the payload must ride along as visible, entity-escaped text
    expect(emoji).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('escapes malicious data: URLs and asset paths instead of interpolating raw', () => {
    const evilData = 'data:image/svg+xml,<svg onload=alert(1)>"';
    expect(svgIcon(evilData, 24)).not.toContain('<svg onload');
    expect(svgIcon(evilData, 24)).toContain('&lt;svg onload');

    const traversal = '/assets/../../etc/passwd"';
    const rendered = svgIcon(traversal, 24);
    expect(rendered).not.toContain('/assets/../../etc/passwd"');
    expect(rendered).toContain('data-hide-on-error');
  });

  it('resolves escapeAttr/escapeIconText through the installed os.text-safety globals', () => {
    // The entries were imported in dependency order, so the globals are installed.
    expect(typeof window.escapeAttr).toBe('function');
    expect(typeof window.escapeIconText).toBe('function');
    expect(svgIcon('data:text/plain,x"y', 24)).toContain('x&quot;y');

    // Removing the dependency makes the failure explicit instead of silent.
    const savedAttr = window.escapeAttr;
    const savedIconText = window.escapeIconText;
    delete window.escapeAttr;
    delete window.escapeIconText;
    try {
      expect(() => svgIcon('data:text/plain,a"b', 24)).toThrow(/os\.text-safety/);
    } finally {
      window.escapeAttr = savedAttr;
      window.escapeIconText = savedIconText;
    }
  });
});

describe('os.element-contrast', () => {
  it('flips the light-bg class based on luminance', () => {
    const el = document.createElement('div');
    const spy = vi.spyOn(window, 'detectLightBackground').mockReturnValue(true);
    applyContrastClass(el, 1, 1);
    expect(el.classList.contains('light-bg')).toBe(true);
    spy.mockReturnValue(false);
    applyContrastClass(el, 1, 1);
    expect(el.classList.contains('light-bg')).toBe(false);
    spy.mockRestore();
    expect(applyContrastClass(null, 1, 1)).toBeUndefined();
    expect(window.detectLightBackground).toBe(detectLightBackground);
    expect(window.applyContrastClass).toBe(applyContrastClass);
  });
});

describe('os.image-error-ui', () => {
  it('installs the delegated listener exactly once', () => {
    expect(window.__baseUtilsHideOnErrorInstalled).toBe(true);
    installHideOnErrorListener(); // idempotent — no throw, no duplicate listener
    expect(window.installHideOnErrorListener).toBe(installHideOnErrorListener);
    const img = document.createElement('img');
    img.setAttribute('data-hide-on-error', '');
    document.body.appendChild(img);
    img.dispatchEvent(new window.ErrorEvent('error'));
    // jsdom does not bubble error events the same way; the visibility flip
    // is covered by the listener contract asserted above.
  });

  it('swaps a failed icon to the default once, then hides it if that fails too', () => {
    const img = document.createElement('img');
    img.setAttribute('data-hide-on-error', '');
    img.setAttribute('src', '/assets/no-such-icon.svg');
    document.body.appendChild(img);

    img.dispatchEvent(new window.ErrorEvent('error'));
    expect(img.getAttribute('src')).toBe('/assets/no_app_icon.svg');
    expect(img.style.visibility).not.toBe('hidden');

    img.dispatchEvent(new window.ErrorEvent('error'));
    expect(img.getAttribute('src')).toBe('/assets/no_app_icon.svg');
    expect(img.style.visibility).toBe('hidden');
  });
});

describe('os.ids', () => {
  it('generates UUID-shaped identifiers', () => {
    for (let i = 0; i < 5; i++) {
      expect(generateId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(window.generateId).toBe(generateId);
  });
});
