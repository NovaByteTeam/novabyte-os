import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const NBOSP_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CLI_PATH = path.join(NBOSP_ROOT, 'nxf.mjs');
const TEST_KEY_PATH = path.join(NBOSP_ROOT, 'keys', 'test-system-key.json');

describe('nxf CLI', () => {
  it('packs, inspects, and verifies a signed package, and rejects tampering', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'novabyte-nxf-cli-'));
    const sourceDir = path.join(root, 'sample-app');
    const packagePath = path.join(root, 'sample.novaapp');
    const publicKeyPath = path.join(root, 'public-key.json');
    mkdirSync(sourceDir, { recursive: true });
    writeFileSync(path.join(sourceDir, 'manifest.json'), JSON.stringify({
      id: 'com.example.sample',
      name: 'Sample',
      version: '1.0.0',
      entry: 'index.html',
    }));
    writeFileSync(path.join(sourceDir, 'index.html'), '<!doctype html><title>Sample</title>');

    try {
      const privateJwk = JSON.parse(readFileSync(TEST_KEY_PATH, 'utf8'));
      writeFileSync(publicKeyPath, JSON.stringify({
        kty: privateJwk.kty,
        crv: privateJwk.crv,
        x: privateJwk.x,
      }));

      execFileSync(process.execPath, [CLI_PATH, 'pack', sourceDir, '--output', packagePath], { stdio: 'pipe' });
      const info = JSON.parse(execFileSync(process.execPath, [CLI_PATH, 'info', packagePath], { encoding: 'utf8' }));
      expect(info).toMatchObject({
        id: 'com.example.sample',
        kind: 'application',
        hasSignature: true,
        signingMethod: 'ed25519',
        integrityMethod: 'sha512',
      });

      const verifyArgs = [CLI_PATH, 'verify', packagePath, '--public-key', publicKeyPath];
      const verified = JSON.parse(execFileSync(process.execPath, verifyArgs, { encoding: 'utf8' }));
      expect(verified).toEqual({ signature: 'valid', integrity: 'valid' });

      const libraryDir = path.join(root, 'sample-library');
      const libraryPath = path.join(root, 'sample.novalib');
      mkdirSync(libraryDir);
      writeFileSync(path.join(libraryDir, 'manifest.json'), JSON.stringify({
        kind: 'library',
        id: 'com.example.sample',
        name: 'Sample Library',
        version: '1.0.0',
        entry: 'index.js',
        exports: ['value'],
      }));
      writeFileSync(path.join(libraryDir, 'index.js'), 'export const value = 42;');
      execFileSync(process.execPath, [CLI_PATH, 'pack', libraryDir, '--output', libraryPath], { stdio: 'pipe' });
      const libraryInfo = JSON.parse(execFileSync(process.execPath, [CLI_PATH, 'info', libraryPath], { encoding: 'utf8' }));
      expect(libraryInfo.kind).toBe('library');
      expect(JSON.parse(execFileSync(process.execPath, [
        CLI_PATH,
        'verify',
        libraryPath,
        '--public-key',
        publicKeyPath,
      ], { encoding: 'utf8' }))).toEqual({ signature: 'valid', integrity: 'valid' });

      const pkg = JSON.parse(readFileSync(packagePath, 'utf8'));
      pkg.files['index.html'] = Buffer.from('tampered').toString('base64');
      writeFileSync(packagePath, JSON.stringify(pkg));
      let failure;
      try {
        execFileSync(process.execPath, verifyArgs, { encoding: 'utf8' });
      } catch (error) {
        failure = error;
      }
      expect(failure?.status).toBe(1);
      expect(failure?.stdout).toContain('"signature": "invalid"');
      expect(failure?.stdout).toContain('"integrity": "invalid"');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
