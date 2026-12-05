import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resetTestStorage } from '../../setup.js';
import { prepareEntryCjsFactory } from '../../helpers/novalib-entries.js';
// app-permission-manager moved verbatim into the os.app-permission-manager
// NovaLib library (phase I whole-file conversion). The flat's require()
// kept ONE cached instance across the whole file (see the comment below
// about clearing leftover grants) — loadApm() keeps exactly that.
const freshApmModule = await prepareEntryCjsFactory('os.app-permission-manager');
let apmModule;
function loadApm() { return (apmModule ??= freshApmModule().exports); }

globalThis.Notify = { show: vi.fn() };
globalThis.window = globalThis;

const APP_ID = 'com.example.notes';

const unitManifest = {
  id: APP_ID,
  name: 'Notes',
  version: '1.0.0',
  entry: 'index.html',
  nxf: 1,
  permissions: ['fs:read:images', 'push:receive'],
  units: [
    { name: 'ui', run: 'window', file: 'index.html', can: ['fs:read:images'] },
    { name: 'push', run: 'push', file: 'push.js', can: ['push:receive'] },
  ],
};

describe('AppPermissionManager.isGrantedForUnit', () => {
  let APM;
  let currentManifest;

  beforeEach(async () => {
    resetTestStorage();
    vi.resetModules();
    currentManifest = unitManifest;
    globalThis.NXF = require('../../../js/platform/core/nxf.js').NXF;
    globalThis.AppRegistry = {
      getApp: vi.fn((id) => (id === APP_ID ? { id, name: 'Notes', manifest: currentManifest } : { id, name: id })),
    };
    APM = loadApm();
    // require() keeps the module cached across tests, so clear leftover grants.
    await APM.revokeAllPermissions(APP_ID);
  });

  afterEach(() => {
    delete globalThis.NXF;
    vi.restoreAllMocks();
  });

  it('denies access when a unit identity is missing', async () => {
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('push:receive', APP_ID)).toBe(false);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, undefined)).toBe(false);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, '')).toBe(false);
  });

  it('lets a unit use what it lists and the app holds', async () => {
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'push')).toBe(true);
  });

  it('resolves NXF manifests from OS.apps when the app is not in AppRegistry', async () => {
    globalThis.AppRegistry.getApp.mockReturnValue(null);
    vi.stubGlobal('OS', {
      apps: {
        [APP_ID]: { id: APP_ID, manifest: currentManifest },
      },
    });

    try {
      await APM.grantPermission('push:receive', APP_ID);
      expect(APM.isGrantedForUnit('push:receive', APP_ID, 'push')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stops a unit using a permission the app holds but the unit does not list', async () => {
    await APM.grantPermission('fs:read:images', APP_ID);
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGranted('fs:read:images', APP_ID)).toBe(true);
    expect(APM.isGrantedForUnit('fs:read:images', APP_ID, 'push')).toBe(false);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'ui')).toBe(false);
  });

  it('stops a unit using something it lists but the app was never granted', () => {
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'push')).toBe(false);
  });

  it('follows the app when its grant is revoked', async () => {
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'push')).toBe(true);
    await APM.revokePermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'push')).toBe(false);
  });

  it('denies a unit name that does not exist', async () => {
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'ghost')).toBe(false);
  });

  it('denies units for a manifest with an unsupported NXF version', async () => {
    currentManifest = { ...unitManifest, nxf: 2 };
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'main')).toBe(false);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'push')).toBe(false);
  });

  it('denies a named unit for an app the registry does not know', async () => {
    globalThis.AppRegistry.getApp = vi.fn(() => null);
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'push')).toBe(false);
  });

  it('denies a named unit when the NXF module is not loaded', async () => {
    delete globalThis.NXF;
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'push')).toBe(false);
  });

  it('gives an older app one unrestricted unit', async () => {
    currentManifest = {
      id: APP_ID, name: 'Notes', version: '1.0.0', entry: 'index.html',
      permissions: ['fs:read:images', 'push:receive'],
    };
    await APM.grantPermission('fs:read:images', APP_ID);
    await APM.grantPermission('push:receive', APP_ID);
    expect(APM.isGrantedForUnit('fs:read:images', APP_ID, 'main')).toBe(true);
    expect(APM.isGrantedForUnit('push:receive', APP_ID, 'main')).toBe(true);
  });

  it('matches a unit that lists a legacy permission name against the current one', async () => {
    currentManifest = {
      id: APP_ID, name: 'Notes', version: '1.0.0', entry: 'index.html', nxf: 1,
      permissions: ['vfs:read'],
      units: [{ name: 'ui', run: 'window', file: 'index.html', can: ['vfs:read'] }],
    };
    await APM.grantPermission('fs:access', APP_ID, { reason: 'test' });
    expect(APM.isGrantedForUnit('fs:access', APP_ID, 'ui')).toBe(true);
  });
});
