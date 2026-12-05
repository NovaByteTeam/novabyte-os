import { execFileSync } from 'node:child_process';
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readStrippedEntrySource } from '../helpers/novalib-entries.js';

const projectDir = fileURLToPath(new URL('../..', import.meta.url));

// trust-store moved verbatim into the os.trust-store NovaLib library (phase
// I whole-file conversion); the anchor extraction reads the library ENTRY —
// the same source text the flat used to carry.
async function systemAnchorJwk() {
  const trustStoreSource = await readStrippedEntrySource('os.trust-store');
  const systemKeyMatch = trustStoreSource.match(
    /const NOVABYTE_SYSTEM_SIGNING_PUBLIC_JWK = (\{[\s\S]*?\n  \};)/,
  );
  expect(systemKeyMatch).not.toBeNull();
  return JSON.parse(systemKeyMatch[1].slice(0, -1));
}

/** Builds one throwaway app and returns its parsed .novaapp package. */
function buildApp(appsDir, app, env) {
  execFileSync(process.execPath, [
    path.join(projectDir, 'build-apps.mjs'),
    appsDir,
    app.directory,
  ], {
    cwd: projectDir,
    stdio: 'ignore',
    env,
  });
  return JSON.parse(readFileSync(path.join(appsDir, `${app.id}.novaapp`), 'utf8'));
}

function writeAppSource(appsDir, app) {
  const appDir = path.join(appsDir, app.directory);
  mkdirSync(appDir, { recursive: true });
  writeFileSync(path.join(appDir, 'manifest.json'), JSON.stringify({
    id: app.id,
    name: app.id,
    version: '1.0.0',
    entry: app.entry,
    guestEntry: app.entry,
    system: true,
    systemService: true,
    permissions: [],
    ...(app.icon ? { icon: app.icon } : {}),
  }));
  writeFileSync(path.join(appDir, app.entry), app.source);
  if (app.icon && app.iconSource) {
    const iconPath = path.join(appDir, app.icon);
    mkdirSync(path.dirname(iconPath), { recursive: true });
    writeFileSync(iconPath, app.iconSource);
  }
}

function signedPayload(pkg) {
  return JSON.stringify({
    novabyte_app: pkg.novabyte_app,
    manifest: pkg.manifest,
    files: pkg.files,
    compiled_at: pkg.compiled_at,
  });
}

describe('NovaApp build signatures (AOSP-style test keys)', () => {
  it('embeds a package-local icon in both packaged manifest copies', () => {
    const appsDir = mkdtempSync(path.join(os.tmpdir(), 'novabyte-app-build-icon-'));
    const app = {
      directory: 'icon-app',
      id: 'com.nbosp.icon-app',
      entry: 'service.js',
      source: 'window.iconAppStarted = true;',
      icon: 'assets/icon.svg',
      iconSource: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    };

    try {
      writeAppSource(appsDir, app);
      const pkg = buildApp(appsDir, app, {
        ...process.env,
        NBOSP_SYSTEM_SIGNING_KEY_PATH: '',
        NBOSP_SYSTEM_SIGNING_KEY: '',
      });
      const expectedIcon = `data:image/svg+xml;base64,${Buffer.from(app.iconSource).toString('base64')}`;

      expect(pkg.manifest.icon).toBe(expectedIcon);
      expect(JSON.parse(Buffer.from(pkg.files['manifest.json'], 'base64').toString('utf8')).icon)
        .toBe(expectedIcon);
      expect(Buffer.from(pkg.files[app.icon], 'base64').toString('utf8')).toBe(app.iconSource);
    } finally {
      rmSync(appsDir, { recursive: true, force: true });
    }
  });

  it('default build signs with the committed PUBLIC test key — the fresh-clone/fork story (2026-11-12 follow-up to audit F1)', async () => {
    // The first F1 fix removed the committed key and required an env key for
    // every build, which produced UNSIGNED packages no trust anchor matched:
    // anyone forking the repo built an OS whose system apps could not verify
    // at all. The Android/AOSP model is used instead — the default build
    // signs with the deliberately-public test pair committed at
    // NBOSP/keys/test-system-key.json, and the trust-store anchor points at
    // its public half, so every clone and fork builds a System-verifiable
    // OS out of the box (like an AOSP build signed with the public
    // platform test keys).
    expect(existsSync(path.join(projectDir, 'keys', 'test-system-key.json'))).toBe(true);
    const testKey = JSON.parse(readFileSync(path.join(projectDir, 'keys', 'test-system-key.json'), 'utf8'));

    const anchor = await systemAnchorJwk();
    // The trust-store anchor IS the committed test key's public half.
    expect(anchor.x).toBe(testKey.x);
    expect(anchor).toMatchObject({ kty: 'OKP', crv: 'Ed25519' });

    const appsDir = mkdtempSync(path.join(os.tmpdir(), 'novabyte-app-build-default-'));
    const app = {
      directory: 'clock',
      id: 'com.nbosp.clock',
      entry: 'service.js',
      source: 'window.clockStarted = true;',
    };
    try {
      writeAppSource(appsDir, app);
      const pkg = buildApp(appsDir, app, {
        ...process.env,
        NBOSP_SYSTEM_SIGNING_KEY_PATH: '',
        NBOSP_SYSTEM_SIGNING_KEY: '',
      });

      expect(pkg.manifest.id).toBe(app.id);
      expect(pkg.manifest.systemService).toBe(true);
      expect(pkg.signing.method).toBe('ed25519');
      expect(pkg.signing.signer).toBe('NovaByte System');
      // Test-key builds are labelled 'test' — the build-tier field the OS
      // surfaces as systemSignatureTier() 'test-keys' (Android's
      // ro.build.tags=test-keys equivalent). It rides inside pkg.signing,
      // which is excluded from the signed payload.
      expect(pkg.signing.tier).toBe('test');
      expect(pkg.signature).toBe(pkg.signing.signature);

      const anchorKey = createPublicKey({ key: anchor, format: 'jwk' });
      // The signature verifies against the trust-store anchor: a fresh
      // clone's build IS System-verifiable with zero configuration.
      expect(
        verify(null, Buffer.from(signedPayload(pkg), 'utf8'), anchorKey, Buffer.from(pkg.signature, 'hex')),
      ).toBe(true);

      // Tampering the payload breaks the signature.
      const tampered = JSON.stringify({
        novabyte_app: pkg.novabyte_app,
        manifest: pkg.manifest,
        files: { ...pkg.files, [app.entry]: Buffer.from('window.tampered = true;').toString('base64') },
        compiled_at: pkg.compiled_at,
      });
      expect(
        verify(null, Buffer.from(tampered, 'utf8'), anchorKey, Buffer.from(pkg.signature, 'hex')),
      ).toBe(false);

      // Integrity is still recorded (bundled system apps are gated on it).
      expect(pkg.integrity.method).toBe('sha512');
      expect(pkg.integrity.payloadHash).toMatch(/^[a-f0-9]{128}$/);
    } finally {
      rmSync(appsDir, { recursive: true, force: true });
    }
  });

  it('an env-supplied RELEASE key signs with tier "release" and does not verify against the default test anchor', async () => {
    const appsDir = mkdtempSync(path.join(os.tmpdir(), 'novabyte-app-build-release-'));
    const app = {
      directory: 'shell-ui',
      id: 'com.nbosp.shell-ui',
      entry: 'wm.js',
      source: 'window.shellUiStarted = true;',
    };
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const keyFile = path.join(appsDir, 'release-signing-key.json');
    writeFileSync(keyFile, JSON.stringify(privateKey.export({ format: 'jwk' })));
    const releasePublicJwk = publicKey.export({ format: 'jwk' });

    try {
      writeAppSource(appsDir, app);
      const pkg = buildApp(appsDir, app, {
        ...process.env,
        NBOSP_SYSTEM_SIGNING_KEY_PATH: keyFile,
      });

      expect(pkg.signing.method).toBe('ed25519');
      // Env-supplied keys are RELEASE keys: tier 'release', and the runtime
      // anchor must be rotated to match via NBOSP_SYSTEM_SIGNING_PUBLIC_JWK
      // (server-injected meta) — see keys/README.md.
      expect(pkg.signing.tier).toBe('release');

      const releaseKey = createPublicKey({ key: releasePublicJwk, format: 'jwk' });
      expect(
        verify(null, Buffer.from(signedPayload(pkg), 'utf8'), releaseKey, Buffer.from(pkg.signature, 'hex')),
      ).toBe(true);

      // Against the DEFAULT (test) anchor the release signature must NOT
      // verify — that is the point of rotating.
      const anchor = await systemAnchorJwk();
      expect(anchor.x).not.toBe(releasePublicJwk.x);
      const anchorKey = createPublicKey({ key: anchor, format: 'jwk' });
      expect(
        verify(null, Buffer.from(signedPayload(pkg), 'utf8'), anchorKey, Buffer.from(pkg.signature, 'hex')),
      ).toBe(false);
    } finally {
      rmSync(appsDir, { recursive: true, force: true });
    }
  });
});
