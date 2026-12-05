import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resetTestStorage } from '../../setup.js';
import { prepareEntryCjsFactory } from '../../helpers/novalib-entries.js';
// app-permission-manager moved verbatim into the os.app-permission-manager
// NovaLib library (phase I whole-file conversion); loadApm() evaluates the
// ENTRY as a CommonJS-style module with the flat require's cached-instance
// semantics (vi.resetModules() never busted the CJS cache — the load()
// indirection below just re-reads the same surface).
const freshApmModule = await prepareEntryCjsFactory('os.app-permission-manager');
let apmModule;
function loadApm() { return (apmModule ??= freshApmModule().exports); }

globalThis.window = globalThis;
globalThis.Notify = { show: vi.fn() };
globalThis.AppRegistry = { getApp: vi.fn((id) => ({ id, name: id })) };

const STORAGE_KEY = 'nova_app_permissions';

function load(authFetch) {
  vi.resetModules();
  if (authFetch) globalThis.SessionManager = { authFetch };
  else delete globalThis.SessionManager;
  return loadApm();
}

const reply = (status, json) => ({ status, ok: status >= 200 && status < 300, json });
const checkReturns = (status) => vi.fn(async (path) =>
  path.endsWith('/check') ? reply(200, { success: true, data: { status } }) : reply(200, { success: true, data: { sealed: true } }));

async function seedStoredGrant() {
  const APM = load(null);
  await APM.grantPermission('fs:read:images', 'app.a', { reason: 'test' });
  return JSON.parse(localStorage.getItem(STORAGE_KEY));
}

describe('AppPermissionManager integrity check (server seal)', () => {
  beforeEach(() => {
    resetTestStorage();
    globalThis.AppRegistry = { getApp: vi.fn((id) => ({ id, name: id })) };
  });
  afterEach(() => {
    delete globalThis.SessionManager;
    vi.restoreAllMocks();
  });

  it('keeps grants the server vouches for', async () => {
    await seedStoredGrant();
    const authFetch = checkReturns('ok');
    const APM = load(authFetch);
    APM.initialize();
    expect(await APM.whenIntegrityChecked()).toBe('ok');
    expect(APM.isGranted('fs:read:images', 'app.a')).toBe(true);
    expect(authFetch).toHaveBeenCalledTimes(1);
  });

  it('seals what is on disk for an account that has no seal yet', async () => {
    const stored = await seedStoredGrant();
    const authFetch = checkReturns('unsealed');
    const APM = load(authFetch);
    APM.initialize();
    expect(await APM.whenIntegrityChecked()).toBe('adopted');
    expect(APM.isGranted('fs:read:images', 'app.a')).toBe(true);
    const seal = authFetch.mock.calls.find(([p]) => p.endsWith('/seal'));
    expect(seal[1].method).toBe('PUT');
    expect(seal[1].body.grants).toEqual(stored);
  });

  it('discards stored grants the server does not recognise', async () => {
    const stored = await seedStoredGrant();
    stored.push({ ...stored[0], appId: 'evil.app', permission: 'net:external' });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));

    const authFetch = checkReturns('tampered');
    const APM = load(authFetch);
    APM.initialize();
    expect(APM.isGranted('net:external', 'evil.app')).toBe(true); // sync load, not yet checked
    expect(await APM.whenIntegrityChecked()).toBe('tampered');
    expect(APM.isGranted('net:external', 'evil.app')).toBe(false);
    expect(APM.isGranted('fs:read:images', 'app.a')).toBe(false);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual([]);
  });

  it('keeps grants made while the check was in flight', async () => {
    await seedStoredGrant();
    let release;
    const gate = new Promise((r) => { release = r; });
    const authFetch = vi.fn(async (path) => {
      if (path.endsWith('/check')) {
        await gate;
        return reply(200, { success: true, data: { status: 'tampered' } });
      }
      return reply(200, { success: true, data: { sealed: true } });
    });
    const APM = load(authFetch);
    APM.initialize();
    await APM.grantPermission('net:external', 'app.b', { reason: 'test' });
    release();
    expect(await APM.whenIntegrityChecked()).toBe('tampered');
    expect(APM.isGranted('fs:read:images', 'app.a')).toBe(false);
    expect(APM.isGranted('net:external', 'app.b')).toBe(true);
  });

  it('keeps grants when the server cannot be reached', async () => {
    await seedStoredGrant();
    const APM = load(vi.fn(async () => reply(0, null)));
    APM.initialize();
    expect(await APM.whenIntegrityChecked()).toBe('error');
    expect(APM.isGranted('fs:read:images', 'app.a')).toBe(true);
  });

  it('keeps grants when there is no session yet', async () => {
    await seedStoredGrant();
    const APM = load(vi.fn(async () => reply(401, { success: false })));
    APM.initialize();
    expect(await APM.whenIntegrityChecked()).toBe('no-session');
    expect(APM.isGranted('fs:read:images', 'app.a')).toBe(true);
  });

  it('skips the check when there is no session transport', async () => {
    await seedStoredGrant();
    const APM = load(null);
    APM.initialize();
    expect(await APM.whenIntegrityChecked()).toBe('unavailable');
    expect(APM.isGranted('fs:read:images', 'app.a')).toBe(true);
  });

  it('seals the table after each save', async () => {
    const authFetch = checkReturns('ok');
    const APM = load(authFetch);
    await APM.grantPermission('fs:read:images', 'app.a', { reason: 'test' });
    await vi.waitFor(() => expect(authFetch).toHaveBeenCalled());
    const [path, opts] = authFetch.mock.calls.at(-1);
    expect(path).toBe('/api/auth/permissions/seal');
    expect(opts.body.grants.map((g) => g.permission)).toContain('fs:read:images');
  });
});
