import { describe, it, expect, afterAll, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const dataDir = mkdtempSync(join(tmpdir(), 'nova-seals-'));
process.env.NBOSP_DATA_DIR = dataDir;

const require = createRequire(import.meta.url);
const usersDb = require('../../server/security/users-db.js');

const grant = (appId, permission, extra = {}) => ({
  appId, ownerId: 'owner-1', permission, granted: true,
  grantedAt: '2026-12-01T00:00:00.000Z', ...extra,
});

afterAll(() => {
  usersDb.close();
  rmSync(dataDir, { recursive: true, force: true });
});

beforeEach(() => usersDb.wipeAll(null));

describe('permission seals', () => {
  it('reports unsealed until the first seal, then ok', () => {
    const grants = [grant('a', 'fs:read:images')];
    expect(usersDb.checkPermissions('u1', grants)).toBe('unsealed');
    usersDb.sealPermissions('u1', grants);
    expect(usersDb.checkPermissions('u1', grants)).toBe('ok');
  });

  it('ignores row and key order', () => {
    const a = grant('a', 'fs:read:images', { zeta: 1, alpha: 2 });
    const b = grant('b', 'net:external');
    usersDb.sealPermissions('u1', [a, b]);
    expect(usersDb.checkPermissions('u1', [b, { alpha: 2, zeta: 1, ...a }])).toBe('ok');
  });

  it('flags an added, changed or removed grant', () => {
    const base = [grant('a', 'fs:read:images')];
    usersDb.sealPermissions('u1', base);
    expect(usersDb.checkPermissions('u1', [...base, grant('evil', 'system:root')])).toBe('tampered');
    expect(usersDb.checkPermissions('u1', [{ ...base[0], granted: false }])).toBe('tampered');
    expect(usersDb.checkPermissions('u1', [])).toBe('tampered');
  });

  it('does not let one account vouch for another', () => {
    const grants = [grant('a', 'fs:read:images')];
    usersDb.sealPermissions('u1', grants);
    usersDb.sealPermissions('u2', []);
    expect(usersDb.checkPermissions('u2', grants)).toBe('tampered');
  });

  it('accepts the previous table once, so an interrupted save is not tampering', () => {
    const v1 = [grant('a', 'fs:read:images')];
    const v2 = [...v1, grant('b', 'net:external')];
    const v3 = [...v2, grant('c', 'push:receive')];
    usersDb.sealPermissions('u1', v1);
    usersDb.sealPermissions('u1', v2);
    expect(usersDb.checkPermissions('u1', v1)).toBe('ok');
    usersDb.sealPermissions('u1', v3);
    expect(usersDb.checkPermissions('u1', v1)).toBe('tampered');
    expect(usersDb.checkPermissions('u1', v2)).toBe('ok');
  });

  it('keeps prev_tag when the same table is sealed twice', () => {
    const v1 = [grant('a', 'fs:read:images')];
    const v2 = [...v1, grant('b', 'net:external')];
    usersDb.sealPermissions('u1', v1);
    usersDb.sealPermissions('u1', v2);
    usersDb.sealPermissions('u1', v2);
    expect(usersDb.checkPermissions('u1', v1)).toBe('ok');
  });

  it('rejects malformed input', () => {
    for (const bad of [null, {}, 'x', [null], [{ appId: 1, permission: 'x' }], [{ appId: 'a' }]]) {
      let code = null;
      try { usersDb.sealPermissions('u1', bad); } catch (e) { code = e.code; }
      expect(code).toBe('INVALID_ARGS');
    }
  });

  it('drops the seal when the account is wiped', () => {
    usersDb.sealPermissions('u1', []);
    usersDb.wipeAll(null);
    expect(usersDb.checkPermissions('u1', [])).toBe('unsealed');
  });

  it.skipIf(process.platform === 'win32')('writes the key file owner-only', () => {
    usersDb.sealPermissions('u1', []);
    expect(statSync(join(dataDir, 'data', 'permission-seal.key')).mode & 0o077).toBe(0);
  });
});
