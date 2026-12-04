import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const baseManifest = {
  id: 'com.test.units',
  name: 'Units',
  version: '1.0.0',
  entry: 'index.html',
  permissions: ['push:receive'],
};

const goodUnits = [
  { name: 'ui', run: 'window', file: 'index.html', can: [] },
  { name: 'push', run: 'push', file: 'push.js', can: ['push:receive'] },
];

describe('AppPackage.validateManifest with NXF units', () => {
  beforeEach(() => {
    vi.resetModules();
    globalThis.AppRegistry = { getApp: vi.fn(() => null), registerApp: vi.fn(), unregisterApp: vi.fn() };
  });

  afterEach(() => {
    delete globalThis.NXF;
  });

  describe.each([
    ['the browser global', () => { globalThis.NXF = require('../../../js/platform/core/nxf.js').NXF; }],
    ['the Node require fallback', () => { delete globalThis.NXF; }],
  ])('loaded through %s', (_label, setup) => {
    beforeEach(setup);

    it('accepts a valid NXF manifest', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      const result = validateManifest({ ...baseManifest, nxf: 1, units: goodUnits });
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('rejects a unit asking for a permission the app never declared', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      const units = [{ name: 'push', run: 'push', file: 'push.js', can: ['network:fetch'] }];
      const result = validateManifest({ ...baseManifest, nxf: 1, units });
      expect(result.valid).toBe(false);
      expect(result.errors.join()).toMatch(/network:fetch/);
    });

    it('rejects an nxf version it does not understand', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      const result = validateManifest({ ...baseManifest, nxf: 2, units: goodUnits });
      expect(result.valid).toBe(false);
      expect(result.errors.join()).toMatch(/Unsupported nxf version/);
    });

    it('still validates an older manifest exactly as before', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      const result = validateManifest(baseManifest);
      expect(result).toEqual({ valid: true, errors: [], warnings: [] });
    });

    it('warns, but does not fail, when units appear without nxf', async () => {
      const { validateManifest } = await import('../../../js/platform/core/app-package.js');
      const result = validateManifest({ ...baseManifest, units: goodUnits });
      expect(result.valid).toBe(true);
      expect(result.warnings.join()).toMatch(/units is ignored/);
    });
  });
});
