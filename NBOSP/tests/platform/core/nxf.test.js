import { describe, it, expect } from 'vitest';

const NXF = require('../../../js/platform/core/nxf.js').NXF;

function manifest(extra = {}) {
  return {
    id: 'com.example.notes',
    name: 'Notes',
    version: '1.0.0',
    entry: 'index.html',
    permissions: ['fs:read:images', 'push:receive'],
    optionalPermissions: ['fs:access'],
    ...extra,
  };
}

const windowUnit = { name: 'ui', run: 'window', file: 'index.html', can: ['fs:read:images'] };
const pushUnit = { name: 'push', run: 'push', file: 'push.js', can: ['push:receive'] };

describe('NXF (js/platform/core/nxf.js)', () => {
  describe('older apps without nxf', () => {
    it('get one implicit window unit with no limit', () => {
      const units = NXF.unitsOf(manifest());
      expect(units).toHaveLength(1);
      expect(units[0]).toMatchObject({ name: 'main', run: 'window', file: 'index.html', can: null, implicit: true });
    });

    it('allow every permission through the implicit unit', () => {
      expect(NXF.unitAllows(manifest(), 'main', 'anything:at-all')).toBe(true);
    });

    it('validate with no errors and no warnings', () => {
      expect(NXF.validateManifest(manifest())).toEqual({ errors: [], warnings: [] });
    });

    it('ignore units when nxf is not set, with a warning', () => {
      const m = manifest({ units: [windowUnit, pushUnit] });
      const result = NXF.validateManifest(m);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toHaveLength(1);
      expect(NXF.unitsOf(m)).toHaveLength(1);
      expect(NXF.unitsOf(m)[0].implicit).toBe(true);
    });
  });

  describe('unitsOf with nxf: 1', () => {
    it('returns declared units as written', () => {
      const units = NXF.unitsOf(manifest({ nxf: 1, units: [windowUnit, pushUnit] }));
      expect(units.map((u) => u.name)).toEqual(['ui', 'push']);
      expect(units.some((u) => u.implicit)).toBe(false);
    });

    it('adds an implicit window unit when none is declared', () => {
      const units = NXF.unitsOf(manifest({ nxf: 1, units: [pushUnit] }));
      expect(units.map((u) => u.name)).toEqual(['main', 'push']);
      expect(units[0].can).toBeNull();
    });

    it('gives a unit with no can list nothing', () => {
      const units = NXF.unitsOf(manifest({ nxf: 1, units: [{ name: 'sync', run: 'background', file: 'sync.js' }] }));
      expect(units.find((u) => u.name === 'sync').can).toEqual([]);
    });

    it('treats nxf: 1 with no units like an older app', () => {
      const m = manifest({ nxf: 1 });
      expect(NXF.validateManifest(m)).toEqual({ errors: [], warnings: [] });
      expect(NXF.unitsOf(m)).toHaveLength(1);
    });
  });

  describe('unitAllows', () => {
    const m = manifest({ nxf: 1, units: [windowUnit, pushUnit] });

    it('allows only what the unit lists', () => {
      expect(NXF.unitAllows(m, 'push', 'push:receive')).toBe(true);
      expect(NXF.unitAllows(m, 'push', 'fs:read:images')).toBe(false);
      expect(NXF.unitAllows(m, 'ui', 'push:receive')).toBe(false);
    });

    it('denies a unit that does not exist', () => {
      expect(NXF.unitAllows(m, 'ghost', 'push:receive')).toBe(false);
    });

    it('compares names after normalising them', () => {
      const legacy = manifest({
        nxf: 1,
        permissions: ['fs:access'],
        units: [{ name: 'ui', run: 'window', file: 'index.html', can: ['fs:access'] }],
      });
      const normalise = (p) => (p === 'vfs:read' ? 'fs:access' : p);
      expect(NXF.unitAllows(legacy, 'ui', 'vfs:read', normalise)).toBe(true);
      expect(NXF.unitAllows(legacy, 'ui', 'vfs:read')).toBe(false);
    });
  });

  describe('validateManifest', () => {
    const errorsFor = (units, extra = {}) => NXF.validateManifest(manifest({ nxf: 1, units, ...extra })).errors;

    it('accepts a well-formed set of units', () => {
      expect(errorsFor([windowUnit, pushUnit])).toEqual([]);
    });

    it('refuses an nxf version it does not know', () => {
      const result = NXF.validateManifest(manifest({ nxf: 2, units: [windowUnit] }));
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatch(/Unsupported nxf version 2/);
    });

    it('refuses units that are not a non-empty array', () => {
      expect(errorsFor('nope')[0]).toMatch(/non-empty array/);
      expect(errorsFor([])[0]).toMatch(/non-empty array/);
    });

    it('refuses more than the maximum number of units', () => {
      const many = Array.from({ length: NXF.MAX_UNITS + 1 }, (_, i) => ({ name: `u${i}`, run: 'background', file: 'a.js' }));
      expect(errorsFor(many)[0]).toMatch(/more than/);
    });

    it('refuses bad or repeated names', () => {
      expect(errorsFor([{ ...pushUnit, name: 'Push!' }]).join()).toMatch(/name must be/);
      expect(errorsFor([pushUnit, { ...pushUnit }]).join()).toMatch(/used twice/);
    });

    it('refuses an unknown run kind', () => {
      expect(errorsFor([{ ...pushUnit, run: 'daemon' }]).join()).toMatch(/run must be one of/);
    });

    it('refuses unsafe file paths', () => {
      for (const file of ['../x.js', '/etc/passwd', 'a\\b.js', 'a//b.js', '', 42]) {
        expect(errorsFor([{ ...pushUnit, file }]).join()).toMatch(/safe relative path/);
      }
    });

    it('refuses can entries the app never declared', () => {
      const errors = errorsFor([{ ...pushUnit, can: ['push:receive', 'network:fetch'] }]);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatch(/network:fetch/);
    });

    it('accepts can entries from optionalPermissions', () => {
      expect(errorsFor([{ ...pushUnit, can: ['fs:access'] }])).toEqual([]);
    });

    it('refuses a can that is not an array of strings', () => {
      expect(errorsFor([{ ...pushUnit, can: 'push:receive' }]).join()).toMatch(/array of permission names/);
      expect(errorsFor([{ ...pushUnit, can: [1] }]).join()).toMatch(/array of permission names/);
    });

    it('refuses two window units', () => {
      expect(errorsFor([windowUnit, { ...windowUnit, name: 'ui2' }]).join()).toMatch(/only one unit may run as a window/);
    });

    it('requires the window unit to run the manifest entry', () => {
      expect(errorsFor([{ ...windowUnit, file: 'other.html' }]).join()).toMatch(/must be the manifest entry/);
    });

    it('reserves the name main for the window unit', () => {
      expect(errorsFor([{ ...pushUnit, name: 'main' }]).join()).toMatch(/reserved/);
    });

    it('refuses units that are not objects', () => {
      expect(errorsFor([null])[0]).toMatch(/must be an object/);
      expect(errorsFor([['x']])[0]).toMatch(/must be an object/);
    });
  });

  describe('validatePackageFiles', () => {
    const m = manifest({ nxf: 1, units: [windowUnit, pushUnit] });

    it('passes when every unit file is packaged', () => {
      expect(NXF.validatePackageFiles(m, { 'index.html': 'YQ==', 'push.js': 'YQ==' })).toEqual([]);
    });

    it('names the unit whose file is missing', () => {
      const errors = NXF.validatePackageFiles(m, { 'index.html': 'YQ==' });
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatch(/Unit "push"/);
    });

    it('does not mistake inherited object keys for files', () => {
      const tricky = manifest({ nxf: 1, units: [{ name: 'x', run: 'background', file: 'constructor' }] });
      expect(NXF.validatePackageFiles(tricky, {})).toHaveLength(1);
    });

    it('checks nothing for older apps', () => {
      expect(NXF.validatePackageFiles(manifest(), {})).toEqual([]);
    });
  });
});
