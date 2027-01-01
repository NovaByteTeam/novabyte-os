import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {
  ALL_FLAGS,
  ALL_STYLES,
  ALL_THEMES,
  assertKitEvidence,
  captureScenarios,
  galleryKit,
  jsPolyfillSource,
  nodeStubSource,
  nwStubSource,
  parseArgs,
} from '../../tools/novaui-screenshots.mjs';

// ── tools/novaui-screenshots.mjs — what stands in for NW.js in plain Chromium
//
// The tool renders the OS without NW.js, so the host document gets stand-ins
// for the globals NW.js provides. These tests run the generated page scripts
// in a bare sandbox and pin down what they do, because a stand-in that
// quietly behaves like the real thing would make the screenshots lie.

// A page-like sandbox: `window` is the global object, as in a browser. Event
// listeners are kept by type so a test can fire one.
function pageSandbox() {
  const sandbox = vm.createContext({ listeners: {} });
  run(sandbox, 'window = globalThis; window.addEventListener = (type, listener) => { listeners[type] = listener; };');
  return sandbox;
}

const run = (sandbox, source) => vm.runInContext(source, sandbox);

describe('renderer stand-ins', () => {
  it('records what the page asked require() for and keeps Node out of the page', () => {
    const sandbox = pageSandbox();
    run(sandbox, nodeStubSource('/tmp/novaui-scratch'));

    expect(run(sandbox, 'typeof window.process')).toBe('undefined');
    expect(run(sandbox, `
      (() => {
        window.require('fs'); window.require('os'); window.require('path');
        try { window.require('child_process'); } catch (error) {}
        return window.__novauiNodeStub.calls;
      })()`)).toEqual([
      'fs.(module)', 'os.(module)', 'path.(module)', 'child_process.(module)',
    ]);
    expect(run(sandbox, 'window.__novauiNodeStub.modules')).toEqual({ fs: 1, path: 1, os: 1, child_process: 1 });
  });

  it('gives an empty filesystem: nothing exists, reads fail, writes are dropped', () => {
    const sandbox = pageSandbox();
    run(sandbox, nodeStubSource('/tmp/novaui-scratch'));

    expect(run(sandbox, `window.require('fs').existsSync('/x')`)).toBe(false);
    expect(run(sandbox, `window.require('fs').readdirSync('/x').length`)).toBe(0);
    expect(run(sandbox, `window.require('fs').writeFileSync('/x', 'y')`)).toBeUndefined();
    expect(run(sandbox, `(() => {
      try { window.require('fs').readFileSync('/x'); return 'read'; } catch (error) { return error.code; }
    })()`)).toBe('ENOENT');
    expect(run(sandbox, `(() => {
      try { window.require('fs').createReadStream('/x'); return 'stream'; } catch (error) { return error.message; }
    })()`)).toBe('fs.createReadStream is not available in the plain-Chromium renderer');
  });

  it('points os.homedir() and os.tmpdir() at the scratch data dir', () => {
    const sandbox = pageSandbox();
    run(sandbox, nodeStubSource('/tmp/novaui-scratch'));

    expect(run(sandbox, `window.require('os').homedir()`)).toBe('/tmp/novaui-scratch');
    expect(run(sandbox, `window.require('os').tmpdir()`)).toBe('/tmp/novaui-scratch');
    expect(run(sandbox, `window.require('os').cpus().length`)).toBe(0);
    expect(run(sandbox, `window.require('os').EOL`)).toBe('\n');
  });

  it('offers only the path test a service runs at startup', () => {
    const sandbox = pageSandbox();
    run(sandbox, nodeStubSource('/tmp/novaui-scratch'));

    expect(run(sandbox, `window.require('path').isAbsolute('/a')`)).toBe(true);
    expect(run(sandbox, `window.require('path').isAbsolute('a')`)).toBe(false);
    expect(run(sandbox, `window.require('path').sep`)).toBe(path.posix.sep);
    for (const name of ['join', 'dirname', 'basename', 'extname', 'resolve']) {
      expect(run(sandbox, `(() => {
        try { window.require('path').${name}('a'); return 'ok'; } catch (error) { return error.message; }
      })()`), name).toBe(`path.${name} is not available in the plain-Chromium renderer`);
    }
  });

  it('refuses any other module and non-module arguments', () => {
    const sandbox = pageSandbox();
    run(sandbox, nodeStubSource('/tmp/novaui-scratch'));

    expect(run(sandbox, `(() => {
      try { window.require('crypto'); return 'ok'; } catch (error) { return error.message; }
    })()`)).toBe('crypto.(module) is not available in the plain-Chromium renderer');
    expect(run(sandbox, `(() => {
      try { window.require(''); return 'ok'; } catch (error) { return error.message; }
    })()`)).toBe('require() needs a module id');
  });

  it('installs an inert nw object with the parts the shell reads at boot', async () => {
    const sandbox = pageSandbox();
    run(sandbox, nwStubSource());

    expect(run(sandbox, 'typeof window.nw.App.quit')).toBe('function');
    expect(run(sandbox, 'typeof window.nw.Window.get().close')).toBe('function');
    expect(run(sandbox, 'typeof window.nw.Clipboard.get().set')).toBe('function');
    expect(run(sandbox, 'window.nw.Clipboard.get().get()')).toBe('');
    await expect(run(sandbox, 'window.nw.Screen.chooseDesktopMedia()')).resolves.toEqual([]);
    // A rejected loader promise is not always reported by the browser, so
    // the page keeps its own record of errors.
    expect(run(sandbox, `(() => {
      listeners.error({ message: 'boom', filename: 'x.js', lineno: 3 });
      return window.__novauiBootErrors;
    })()`)).toEqual(['error: boom @ x.js:3']);
  });
});

describe('Map upsert polyfill', () => {
  // Node 24 has neither method, so a browser that does is imitated by
  // defining them first and checking the polyfill leaves them alone.
  it('changes nothing when the browser already has both methods', () => {
    const sandbox = pageSandbox();
    run(sandbox, 'Map.prototype.getOrInsertComputed = function native() {}; Map.prototype.getOrInsert = function native() {};');
    run(sandbox, jsPolyfillSource());

    expect(run(sandbox, 'Map.prototype.getOrInsertComputed.name + Map.prototype.getOrInsert.name')).toBe('nativenative');
    expect(run(sandbox, 'window.__novauiPolyfills')).toEqual([]);
  });

  function olderBrowser() {
    const sandbox = pageSandbox();
    run(sandbox, 'delete Map.prototype.getOrInsertComputed; delete Map.prototype.getOrInsert;');
    run(sandbox, jsPolyfillSource());
    return sandbox;
  }

  it('fills in both methods when they are missing', () => {
    expect(run(olderBrowser(), 'window.__novauiPolyfills')).toEqual(['Map.prototype.getOrInsertComputed', 'Map.prototype.getOrInsert']);
  });

  // Steps below follow proposal-upsert (https://tc39.es/proposal-upsert/).
  it('getOrInsertComputed returns a stored value without calling the callback', () => {
    const sandbox = olderBrowser();
    expect(run(sandbox, `
      (() => {
        'use strict';
        const map = new Map([['a', 1], ['u', undefined]]);
        let calls = 0;
        const stored = map.getOrInsertComputed('a', () => { calls += 1; return 9; });
        const storedUndefined = map.getOrInsertComputed('u', () => { calls += 1; return 9; });
        return JSON.stringify([stored, storedUndefined, calls, map.size]);
      })()`)).toBe(JSON.stringify([1, null, 0, 2]));
  });

  it('getOrInsertComputed inserts the computed value and returns it', () => {
    const sandbox = olderBrowser();
    expect(run(sandbox, `
      (() => {
        'use strict';
        const map = new Map();
        let seen;
        const made = map.getOrInsertComputed('k', function (key) { seen = [key, typeof this]; return { fresh: true }; });
        return JSON.stringify([made === map.get('k'), map.size, seen]);
      })()`)).toBe(JSON.stringify([true, 1, ['k', 'undefined']]));
  });

  it('getOrInsertComputed overwrites an entry the callback itself added', () => {
    const sandbox = olderBrowser();
    expect(run(sandbox, `
      (() => {
        'use strict';
        const map = new Map();
        const made = map.getOrInsertComputed('k', () => { map.set('k', 'early'); return 'late'; });
        return JSON.stringify([made, map.get('k'), map.size]);
      })()`)).toBe(JSON.stringify(['late', 'late', 1]));
  });

  it('getOrInsertComputed rejects a non-callable callback before looking the key up', () => {
    const sandbox = olderBrowser();
    expect(run(sandbox, `(() => {
      try { new Map([['a', 1]]).getOrInsertComputed('a', null); return 'ok'; } catch (error) { return error.message; }
    })()`)).toBe('getOrInsertComputed callback is not callable');
  });

  it('both methods reject a receiver that is not a Map', () => {
    const sandbox = olderBrowser();
    expect(run(sandbox, `(() => {
      try { Map.prototype.getOrInsertComputed.call({}, 'a', () => 1); return 'ok'; } catch (error) { return error.message; }
    })()`)).toBe('getOrInsertComputed called on a non-Map');
    expect(run(sandbox, `(() => {
      try { Map.prototype.getOrInsert.call({}, 'a', 1); return 'ok'; } catch (error) { return error.message; }
    })()`)).toBe('getOrInsert called on a non-Map');
  });

  it('getOrInsert keeps a stored value and adds a missing one', () => {
    const sandbox = olderBrowser();
    expect(run(sandbox, `
      (() => {
        'use strict';
        const map = new Map([['a', 1]]);
        const kept = map.getOrInsert('a', 2);
        const added = map.getOrInsert('b', 2);
        return JSON.stringify([kept, added, map.get('a'), map.get('b'), map.size]);
      })()`)).toBe(JSON.stringify([1, 2, 1, 2, 2]));
  });
});

describe('capture matrix', () => {
  const count = options => captureScenarios({ themes: ALL_THEMES, styles: ['default'], ...options }).length;

  it('covers all seven themes and the three appearance flags', () => {
    expect(ALL_THEMES).toHaveLength(7);
    expect([...ALL_FLAGS].sort()).toEqual(['highContrast', 'reduceMotion', 'removeTransparency']);
  });

  it('captures each theme once when no flag is requested', () => {
    expect(count({ flags: [] })).toBe(7);
  });

  it('adds each requested flag alone and all together, on the first theme', () => {
    expect(count({ flags: [...ALL_FLAGS] })).toBe(7 + 4);
    expect(count({ flags: ['highContrast'] })).toBe(7 + 1);
  });

  it('repeats the flag and style passes on every theme with the full matrix', () => {
    expect(count({ flags: [...ALL_FLAGS], matrix: 'full' })).toBe(7 * 5);
  });

  it('adds the default style when only extra styles are listed', () => {
    const scenarios = captureScenarios({ themes: ['nova-dark'], flags: [], styles: ['flat'] });
    expect(scenarios.map(scenario => scenario.style)).toEqual(['default', 'flat']);
    expect(count({ flags: [...ALL_FLAGS], styles: ['flat'] })).toBe(6 + 5 * 2);
  });

  it('lists one plain capture for a single theme', () => {
    const scenarios = captureScenarios({ themes: ['nova-dark'], flags: [], styles: ['default'] });
    expect(scenarios).toEqual([{ theme: 'nova-dark', flags: [], style: 'default' }]);
  });
});

describe('style whitelist', () => {
  it('knows only the values the kit applies: default and flat', () => {
    expect([...ALL_STYLES]).toEqual(['default', 'flat']);
  });

  it('accepts the kit values on the command line', () => {
    expect(parseArgs(['--styles', 'default']).styles).toEqual(['default']);
    expect(parseArgs(['--styles', 'flat']).styles).toEqual(['flat']);
    expect(parseArgs([]).styles).toEqual(['default']);
  });

  it('rejects a style the kit would silently delete, before any browser starts', () => {
    // The kit deletes any data-nova-style it does not know, so a bogus value
    // used to produce a default render wearing the wrong file name.
    expect(() => parseArgs(['--styles', 'glass'])).toThrow('Unknown style: glass');
    expect(() => parseArgs(['--styles', 'default,glass'])).toThrow('Unknown style: glass');
  });
});

describe('gallery kit files', () => {
  it('names the kit stylesheet, its companions and the module, all present in the tree', () => {
    const kit = galleryKit();
    expect(kit.styles.map(file => path.basename(file))).toEqual(['nova-ui.css', 'nova-vlist.css', 'nova-charts.css', 'nova-rich-text.css']);
    for (const file of kit.styles) expect(fs.existsSync(file), file).toBe(true);
    expect(kit.module).toBe('js/libraries/os.nova-ui/nova-ui.js');
    expect(fs.existsSync(path.join(path.dirname(kit.styles[0]), 'nova-ui.js'))).toBe(true);
  });
});

describe('kit evidence guard', () => {
  const evidence = kitElements => ({ kitElements });

  it('fails a capture whose app declares uses but rendered no kit elements', () => {
    expect(() => assertKitEvidence(
      { label: 'com.nbosp.calculator', uses: ['os.nova-ui', 'os.lit-html', 'os.signals-core'] },
      evidence(0),
    )).toThrow(/com.nbosp.calculator declares uses .* 0 kit elements/);
    expect(() => assertKitEvidence({ label: 'app', uses: ['os.nova-ui'] }, undefined)).toThrow();
  });

  it('passes apps without uses and captures with kit elements on the page', () => {
    expect(() => assertKitEvidence({ label: 'app', uses: [] }, evidence(0))).not.toThrow();
    expect(() => assertKitEvidence({ label: 'app', uses: undefined }, evidence(0))).not.toThrow();
    expect(() => assertKitEvidence({ label: 'app', uses: ['os.nova-ui'] }, evidence(21))).not.toThrow();
  });
});
