import { createPrivateKey, webcrypto } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { loadSystemLibraries } from '../../../js/novalib-loader.js';

const require = createRequire(import.meta.url);
const PackagePacker = require('../../../js/platform/core/package-packer.js');
const signingJwk = JSON.parse(readFileSync(new URL('../../../keys/test-system-key.json', import.meta.url), 'utf8'));
const signing = {
  key: createPrivateKey({ key: signingJwk, format: 'jwk' }),
  tier: 'test',
};

function signedLibrary(id, source, { systemOnly = true, api = 1 } = {}) {
  const pkg = {
    novabyte_app: true,
    manifest: {
      id,
      kind: 'library',
      api,
      systemOnly,
      entry: 'entry.js',
      exports: ['api'],
      styles: [],
      uses: [],
    },
    files: { 'entry.js': Buffer.from(source).toString('base64') },
    compiled_at: 1,
  };
  PackagePacker.signPackage(pkg, signing);
  return pkg;
}

function createDocument(ids, releaseKey = null) {
  const styles = [];
  return {
    baseURI: 'https://localhost/',
    styles,
    querySelector: () => releaseKey ? { content: JSON.stringify(releaseKey) } : null,
    querySelectorAll: () => ids.map(novalibId => ({ dataset: { novalibId } })),
    createElement: () => ({ textContent: '' }),
    head: { appendChild: style => styles.push(style) },
  };
}

describe('system NovaLib bootstrap', () => {
  it('loads signed .novalib entry contents in index order, not source .js files', async () => {
    const first = signedLibrary('os.first', 'export const api = "first";');
    const second = signedLibrary('os.second', 'export const api = "second";');
    const catalog = [
      { id: 'os.second', api: 1, systemOnly: true, file: 'js/libraries/os.second.novalib' },
      { id: 'os.first', api: 1, systemOnly: true, file: 'js/libraries/os.first.novalib' },
    ];
    const packages = new Map([
      ['js/libraries/os.first.novalib', first],
      ['js/libraries/os.second.novalib', second],
    ]);
    const requested = [];
    const imported = [];

    const loaded = await loadSystemLibraries({
      document: createDocument(['os.first', 'os.second']),
      subtle: webcrypto.subtle,
      globalObject: {},
      fetchImpl: async path => {
        requested.push(path);
        if (path === 'js/libraries/novalib-manifest.json') {
          return { ok: true, json: async () => catalog };
        }
        const pkg = packages.get(path);
        return pkg
          ? { ok: true, json: async () => pkg }
          : { ok: false, status: 404 };
      },
      moduleImporter: async (source, id) => {
        imported.push({ source, id });
        return { api: id };
      },
    });

    expect(loaded).toEqual(['os.first', 'os.second']);
    expect(imported).toEqual([
      { id: 'os.first', source: 'export const api = "first";' },
      { id: 'os.second', source: 'export const api = "second";' },
    ]);
    expect(requested).toEqual([
      'js/libraries/novalib-manifest.json',
      'js/libraries/os.first.novalib',
      'js/libraries/os.second.novalib',
    ]);
    expect(requested.some(path => path.endsWith('.js'))).toBe(false);
  });

  it('rejects a modified package before evaluating its entry', async () => {
    const pkg = signedLibrary('os.tampered', 'export const api = true;');
    pkg.files['entry.js'] = Buffer.from('export const api = false;').toString('base64');
    const imported = [];

    await expect(loadSystemLibraries({
      document: createDocument(['os.tampered']),
      subtle: webcrypto.subtle,
      globalObject: {},
      fetchImpl: async path => path === 'js/libraries/novalib-manifest.json'
        ? {
          ok: true,
          json: async () => [{
            id: 'os.tampered',
            api: 1,
            systemOnly: true,
            file: 'js/libraries/os.tampered.novalib',
          }],
        }
        : { ok: true, json: async () => pkg },
      moduleImporter: async (...args) => imported.push(args),
    })).rejects.toThrow('Package signature verification failed for "os.tampered"');
    expect(imported).toEqual([]);
  });

  it('loads a library that sandboxed apps may also use when index.html lists it', async () => {
    // systemOnly restricts which apps may request a library through "uses";
    // it must not stop the host document from loading it.
    const pkg = signedLibrary('os.shared', 'export const api = "shared";', { systemOnly: false });
    const imported = [];

    const loaded = await loadSystemLibraries({
      document: createDocument(['os.shared']),
      subtle: webcrypto.subtle,
      globalObject: {},
      fetchImpl: async path => path === 'js/libraries/novalib-manifest.json'
        ? {
          ok: true,
          json: async () => [{
            id: 'os.shared',
            api: 1,
            systemOnly: false,
            file: 'js/libraries/os.shared.novalib',
          }],
        }
        : { ok: true, json: async () => pkg },
      moduleImporter: async (...args) => {
        imported.push(args);
        return { api: true };
      },
    });

    expect(loaded).toEqual(['os.shared']);
    expect(imported).toEqual([['export const api = "shared";', 'os.shared']]);
  });

  it('rejects a package whose API differs from the catalog entry', async () => {
    const pkg = signedLibrary('os.apiskew', 'export const api = true;', { api: 2 });
    const imported = [];

    await expect(loadSystemLibraries({
      document: createDocument(['os.apiskew']),
      subtle: webcrypto.subtle,
      globalObject: {},
      fetchImpl: async path => path === 'js/libraries/novalib-manifest.json'
        ? {
          ok: true,
          json: async () => [{
            id: 'os.apiskew',
            api: 1,
            systemOnly: true,
            file: 'js/libraries/os.apiskew.novalib',
          }],
        }
        : { ok: true, json: async () => pkg },
      moduleImporter: async (...args) => imported.push(args),
    })).rejects.toThrow('Package API is invalid for "os.apiskew"');
    expect(imported).toEqual([]);
  });

  it('uses package markers in index.html instead of loading library entry sources', () => {
    const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
    const ids = [...html.matchAll(/data-novalib-id="([^"]+)"/g)].map(match => match[1]);
    const catalog = JSON.parse(readFileSync(
      new URL('../../../js/libraries/novalib-manifest.json', import.meta.url),
      'utf8',
    ));

    expect(html).toContain('src="js/novalib-loader.js"');
    expect(html).not.toMatch(/<script[^>]+src="js\/libraries\/[^"]+\.js"/);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const entries = catalog.filter(entry => entry.id === id);
      expect(entries, `catalog entry for ${id}`).toHaveLength(1);
      expect(entries[0].file).toBe(`js/libraries/${id}.novalib`);
      expect(existsSync(new URL(`../../../${entries[0].file}`, import.meta.url))).toBe(true);
    }
  });

  it('verifies and evaluates every generated package referenced by index.html', async () => {
    const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
    const ids = [...html.matchAll(/data-novalib-id="([^"]+)"/g)].map(match => match[1]);
    const catalog = JSON.parse(readFileSync(
      new URL('../../../js/libraries/novalib-manifest.json', import.meta.url),
      'utf8',
    ));
    const packages = new Map(catalog.map(entry => [
      entry.file,
      JSON.parse(readFileSync(new URL(`../../../${entry.file}`, import.meta.url), 'utf8')),
    ]));
    const imported = [];

    const loaded = await loadSystemLibraries({
      document: createDocument(ids),
      subtle: webcrypto.subtle,
      globalObject: {},
      fetchImpl: async path => {
        if (path === 'js/libraries/novalib-manifest.json') {
          return { ok: true, json: async () => catalog };
        }
        const pkg = packages.get(path);
        return pkg
          ? { ok: true, json: async () => pkg }
          : { ok: false, status: 404 };
      },
      moduleImporter: async (source, id) => {
        imported.push({ source, id });
        const manifest = packages.get(`js/libraries/${id}.novalib`).manifest;
        return Object.fromEntries((manifest.exports || []).map(name => [name, true]));
      },
    });

    expect(loaded).toEqual(ids);
    expect(imported).toHaveLength(ids.length);
    expect(imported[0].id).toBe(ids[0]);
    expect(imported.at(-1).id).toBe(ids.at(-1));
  });
});
