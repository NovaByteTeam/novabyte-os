// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

// ── the appearance bridge whitelist ──
//
// Guests read the host theme through getPublicAppearance().tokens, whose
// names come from PUBLIC_APPEARANCE_TOKEN_VARS. The kit's restyle tokens
// ride on the host's radius and shadow variables, so those must be handed
// out; the host-only glass variables must never be.
//
// Like iframe-heartbeat.test.js, the whitelist region is cut out of ipc.js
// rather than imported: the module is too entangled to load standalone. The
// slice spans the whitelist, readAppearanceTokens and getPublicAppearance.

const source = fs.readFileSync(path.resolve(__dirname, '../../../js/libraries/os.sandbox-ipc/ipc.js'), 'utf8');
const start = source.indexOf('const PUBLIC_APPEARANCE_TOKEN_VARS');
const end = source.indexOf('async function handleAppearanceGet');
if (!(start > -1 && end > start)) throw new Error('appearance region not found in ipc.js');

function loadAppearance(settingsGet) {
  const context = {
    document: globalThis.document,
    getComputedStyle: globalThis.window.getComputedStyle,
    OS: { settings: { get: settingsGet || (() => undefined) } },
  };
  vm.createContext(context);
  vm.runInContext(`${source.slice(start, end)}\nthis.getPublicAppearance = getPublicAppearance;`, context);
  return context.getPublicAppearance;
}

function setRootVars(pairs) {
  for (const [name, value] of Object.entries(pairs)) {
    document.documentElement.style.setProperty(name, value);
  }
}

beforeEach(() => {
  document.documentElement.removeAttribute('style');
});

describe('getPublicAppearance token whitelist', () => {
  it('hands the radius and shadow variables the kit tokens fall back to', () => {
    // jsdom resolves no stylesheet variables, so every asserted name is set
    // inline; in the OS these come from the theme on :root.
    setRootVars({
      '--r-xs': '6px', '--shadow-sm': '0 1px 3px rgba(0, 0, 0, 0.4)',
      '--shadow-md': 's-m', '--shadow-lg': 's-l', '--r-sm': '10px', '--accent': '#58a6ff',
      '--font-size': '15px',
    });
    const { tokens } = loadAppearance()();
    expect(tokens['--r-xs']).toBe('6px');
    expect(tokens['--shadow-sm']).toBe('0 1px 3px rgba(0, 0, 0, 0.4)');
    expect(tokens['--shadow-md']).toBe('s-m');
    expect(tokens['--shadow-lg']).toBe('s-l');
    // The font size rides the payload too, so guest kit text follows the
    // host's font-size setting.
    expect(tokens['--font-size']).toBe('15px');
    // The pre-existing entries keep flowing.
    expect(tokens['--r-sm']).toBeTruthy();
    expect(tokens['--accent']).toBeTruthy();
  });

  it('never leaks the host-only glass variables, even when the host defines them', () => {
    setRootVars({
      '--glass-bg': 'leak-me', '--glass-shine': 'leak-me', '--lg-bg': 'leak-me',
      '--lg-blur': 'leak-me', '--window-blur': 'leak-me', '--r-xs': '6px',
    });
    const { tokens } = loadAppearance()();
    for (const name of Object.keys(tokens)) {
      expect(name).not.toMatch(/^--(glass|lg)-/);
      expect(name).not.toBe('--window-blur');
    }
    expect(tokens['--r-xs']).toBe('6px');
  });

  it('reports only host variable names, never the public --nova-* names', () => {
    setRootVars({ '--nova-bg': '#ff0000', '--nova-space-3': '9px' });
    const { tokens } = loadAppearance()();
    for (const name of Object.keys(tokens)) expect(name).not.toMatch(/^--nova-/);
  });

  it('keeps the appearance payload shape the bridge promises', () => {
    const appearance = loadAppearance()();
    expect(Object.keys(appearance).sort()).toEqual(
      ['accentColor', 'highContrast', 'novaStyle', 'reduceMotion', 'theme', 'tokens', 'transparentSurfaces']);
    expect(appearance.theme).toBe('nova-dark');
    expect(appearance.transparentSurfaces).toBe(true);
  });

  it('carries the style flag from the novaStyle setting', () => {
    expect(loadAppearance()().novaStyle).toBe('default');
    expect(loadAppearance(key => (key === 'novaStyle' ? 'flat' : undefined))().novaStyle).toBe('flat');
  });
});
