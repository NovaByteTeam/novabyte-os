#!/usr/bin/env node

/**
 * NBOSP App Builder
 * ────────────────────────────────────────────────────────────
 * Repackages every app under js/apps/<id>/ into a single
 * js/apps/<id>.novaapp file.
 *
 * Every file in the app folder is bundled (manifest, html, js, css,
 * assets/, images, fonts, whatever's there), recursing into
 * subdirectories.
 * Package-local icon files under assets/ are embedded as data URLs in the
 * packaged manifest so icon rendering never depends on the global assets dir.
 *
 * The one exception is _package-meta.json — that's leftover metadata
 * from a previous build, not something the app loads at runtime, so
 * re-bundling it would embed a stale signature block inside the new
 * package.
 *
 * This script never deletes or modifies the source folder. It only
 * writes the .novaapp file alongside it.
 *
 * ── Signing (AOSP-style test keys) ──────────────────────────
 *
 * Generated packages are signed with the NovaByte System Ed25519 key
 * (signer identity "NovaByte System").
 *
 * Key selection follows the Android/AOSP model (see keys/README.md):
 *
 *   1. NBOSP_SYSTEM_SIGNING_KEY_PATH — path to a JWK JSON file holding
 *      your OFFLINE release private key (never committed).
 *   2. NBOSP_SYSTEM_SIGNING_KEY      — inline JWK JSON (same rule).
 *   3. Default: the PUBLIC test pair committed at
 *      NBOSP/keys/test-system-key.json — NovaByte's equivalent of
 *      AOSP's platform test keys.
 *
 * A fresh clone or fork with no configuration therefore builds
 * TEST-SIGNED packages that verify as "NovaByte System" against the
 * trust-store anchor — exactly like an AOSP build signed with the
 * public platform test keys boots and works out of the box. Packages
 * built this way carry signing.tier "test" and the OS reports
 * systemSignatureTier() "test-keys".
 *
 * A configured env key is treated as the RELEASE key: packages carry
 * signing.tier "release" and the matching trust anchor must be rotated
 * on the serving side through NBOSP_SYSTEM_SIGNING_PUBLIC_JWK (the
 * server injects it into the page; see trust-store.js).
 *
 * The 2026-11-12 audit (F1) removed a committed development key whose
 * private half matched the trust anchor while the build still REQUIRED
 * an env key — producing unsigned, unverifiable packages for every
 * fresh clone, which broke forks. The AOSP-style committed test key
 * restores the working default without pretending the test key is a
 * secret: it is public on purpose, honestly labelled, and production
 * machines rotate per keys/README.md.
 *
 * Usage:
 *
 *   node build-apps.mjs [apps-dir] [app-directory ...]
 *
 * Defaults to js/apps relative to this script's location.
 */

import {
  mkdir,
  readdir,
  readFile,
  writeFile,
  stat,
} from 'node:fs/promises';

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import {
  createHash,
  createPrivateKey,
} from 'node:crypto';

const require = createRequire(import.meta.url);
const PackageSigning = require('./js/platform/core/package-signing.js');
const LibraryPackage = require('./js/platform/core/library-package.js');

const EXCLUDED_FILES = new Set([
  '_package-meta.json',
]);

const scriptDir = path.dirname(
  fileURLToPath(import.meta.url)
);

const projectRoot = scriptDir;

const buildLibrariesOnly = process.argv[2] === '--libraries-only';
const appsDir = path.resolve(
  buildLibrariesOnly
    ? path.join(projectRoot, 'js', 'apps')
    : process.argv[2] ?? path.join(projectRoot, 'js', 'apps')
);
const requestedApps = buildLibrariesOnly ? [] : process.argv.slice(3);

/*
 * ── Signing configuration ─────────────────────────────────────────────
 *
 * Priority (Android/AOSP model — see the header comment and
 * NBOSP/keys/README.md):
 *   1. NBOSP_SYSTEM_SIGNING_KEY_PATH — release private key file (JWK)
 *   2. NBOSP_SYSTEM_SIGNING_KEY     — release private key inline JWK JSON
 *   3. The committed public test pair at keys/test-system-key.json
 * A supplied-but-malformed key is a hard error — a silently-wrong
 * signature would be worse than no signature. An empty-string env var
 * counts as unset, so a plain `node build-apps.mjs` in a fresh clone
 * still gets test-key signing.
 */
const DEFAULT_SIGNER = 'NovaByte System';
const TEST_KEY_PATH = path.join(projectRoot, 'keys', 'test-system-key.json');


/**
 * Recursively collects every file under `dir`.
 *
 * Paths returned by this function are relative to `baseDir` and always
 * use forward slashes so the package's file keys remain portable.
 */
async function collectFiles(dir, baseDir) {
  const entries = await readdir(dir, {
    withFileTypes: true,
  });

  const out = [];

  for (const entry of entries) {
    const fullPath = path.join(
      dir,
      entry.name
    );

    if (entry.isDirectory()) {
      out.push(
        ...(await collectFiles(
          fullPath,
          baseDir
        ))
      );

      continue;
    }

    if (EXCLUDED_FILES.has(entry.name)) {
      continue;
    }

    const relPath = path
      .relative(baseDir, fullPath)
      .split(path.sep)
      .join('/');

    out.push(relPath);
  }

  /*
   * Sorting makes the package deterministic with respect to filesystem
   * enumeration order.
   */
  return out.sort();
}

/**
 * Parses and validates an Ed25519 OKP private-key JWK.
 * @throws on malformed input — never silently.
 */
function parseEd25519PrivateJwk(raw, origin) {
  let jwk;

  try {
    jwk = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Signing key from ${origin} is not valid JSON: ${err.message}`
    );
  }

  if (!jwk || typeof jwk !== 'object') {
    throw new Error(
      'Signing key must contain a JWK object.'
    );
  }

  if (
    jwk.kty !== 'OKP' ||
    jwk.crv !== 'Ed25519'
  ) {
    throw new Error(
      'Signing key must be an Ed25519 OKP JWK.'
    );
  }

  if (
    typeof jwk.x !== 'string' ||
    !jwk.x
  ) {
    throw new Error(
      'Signing key does not contain an Ed25519 public `x` value.'
    );
  }

  if (
    typeof jwk.d !== 'string' ||
    !jwk.d
  ) {
    throw new Error(
      'Signing key does not contain an Ed25519 private `d` value.'
    );
  }

  return jwk;
}

/**
 * Loads the Ed25519 private signing key.
 *
 * Priority:
 *   1. NBOSP_SYSTEM_SIGNING_KEY_PATH — path to a JWK JSON file holding
 *      the operator's OFFLINE release key (keep the file outside this
 *      repository).
 *   2. NBOSP_SYSTEM_SIGNING_KEY     — inline JWK JSON string (release).
 *   3. The committed AOSP-style public test pair at
 *      NBOSP/keys/test-system-key.json — the default every fresh clone
 *      and fork signs with, so default builds verify as
 *      'NovaByte System' everywhere.
 *
 * Returns { key, tier, origin } — tier is 'release' for env-supplied
 * keys and 'test' for the committed test pair. A key that IS supplied
 * but malformed is a hard error — a silently-wrong signature would be
 * worse than no signature.
 */
async function loadSigningKey() {
  const keyPath = process.env.NBOSP_SYSTEM_SIGNING_KEY_PATH;
  const keyInline = process.env.NBOSP_SYSTEM_SIGNING_KEY;

  let raw = null;
  let origin = '';
  let tier = 'test';

  if (typeof keyPath === 'string' && keyPath.length > 0) {
    origin = keyPath;
    tier = 'release';
    try {
      raw = await readFile(keyPath, 'utf8');
    } catch (err) {
      throw new Error(
        `Unable to read signing key at ${keyPath}: ${err.message}`
      );
    }
  } else if (typeof keyInline === 'string' && keyInline.trim().length > 0) {
    origin = 'NBOSP_SYSTEM_SIGNING_KEY (inline)';
    tier = 'release';
    raw = keyInline;
  } else {
    origin = TEST_KEY_PATH;
    try {
      raw = await readFile(TEST_KEY_PATH, 'utf8');
    } catch (err) {
      throw new Error(
        `Default test signing key missing at ${TEST_KEY_PATH}: ${err.message}. ` +
        'Restore NBOSP/keys/test-system-key.json (see keys/README.md) or set ' +
        'NBOSP_SYSTEM_SIGNING_KEY_PATH / NBOSP_SYSTEM_SIGNING_KEY.'
      );
    }
  }

  const jwk = parseEd25519PrivateJwk(raw, origin);

  return {
    key: createPrivateKey({
      key: jwk,
      format: 'jwk',
    }),
    tier,
    origin,
  };
}

/**
 * Creates the exact deterministic byte representation that is signed.
 *
 * IMPORTANT:
 *
 * The `signing` field is deliberately excluded because it contains
 * the signature itself. Including it would create a circular signing
 * dependency.
 *
 * The verifier MUST construct this same payload before verification.
 */
/**
 * Signs the canonical payload using Ed25519. `tier` records HOW the
 * build was signed — 'test' (the committed AOSP-style public test key)
 * or 'release' (an env-supplied offline key) — so downstream surfaces
 * can label test-key builds honestly, the way Android tags
 * ro.build.tags=test-keys. The tier lives INSIDE pkg.signing, which is
 * excluded from createSigningPayload(), so it cannot affect the
 * signature bytes.
 */
function signPackage(pkg, privateKey, tier) {
  return PackageSigning.signEd25519(pkg, privateKey, tier);
}

function computePackageIntegrity(pkg) {
  return PackageSigning.computeSha512Integrity(pkg);
}

function computePackageCacheKey(pkg) {
  return createHash('sha256')
    .update(JSON.stringify({ manifest: pkg.manifest, files: pkg.files }))
    .digest('hex');
}

async function updatePackageCacheKeys(builtPackages) {
  const manifestPath = path.join(appsDir, 'novaapp-manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw new Error(`Cannot update NovaApp cache keys in ${manifestPath}: ${error.message}`);
  }
  if (!Array.isArray(manifest)) {
    throw new Error(`Cannot update NovaApp cache keys: ${manifestPath} must contain an array`);
  }

  /* The runtime SystemServiceLoader rejects a bundle entry without
   * systemService: true — the production build (build.mjs) stamps it from
   * each package manifest. Dev builds used to write bare
   * { id, file, cacheKey } entries, so every system service failed the
   * loader's entry validation and dev machines booted without the
   * session/lock-screen/tray services. Stamp the same flag here so a
   * dev manifest and a production manifest are interchangeable. */
  let changed = false;
  const manifestIds = new Set(manifest.map(bundle => bundle?.id));
  for (const bundle of manifest) {
    const built = builtPackages.get(bundle?.id);
    if (built) {
      if (bundle.cacheKey !== built.cacheKey) {
        bundle.cacheKey = built.cacheKey;
        changed = true;
      }
      if (built.systemService === true && bundle.systemService !== true) {
        bundle.systemService = true;
        changed = true;
      }
    }
  }
  for (const [id, built] of builtPackages) {
    if (manifestIds.has(id)) continue;
    manifest.push({
      id,
      file: `js/apps/${id}.novaapp`,
      cacheKey: built.cacheKey,
      ...(built.systemService === true ? { systemService: true } : {}),
    });
    changed = true;
  }
  if (changed) {
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
}

/**
 * Builds one application package in memory.
 */
async function packageApp(appDir) {
  const manifestRaw = await readFile(
    path.join(appDir, 'manifest.json'),
    'utf8'
  );

  const manifest = JSON.parse(
    manifestRaw
  );

  const relPaths = await collectFiles(
    appDir,
    appDir
  );

  const files = {};

  for (const relPath of relPaths) {
    const buf = await readFile(
      path.join(appDir, relPath)
    );

    files[relPath] = buf.toString(
      'base64'
    );
  }

  if (typeof manifest.icon === 'string' && manifest.icon.startsWith('assets/')) {
    const iconData = files[manifest.icon];
    if (typeof iconData !== 'string') {
      throw new Error(`Manifest icon "${manifest.icon}" is missing from ${appDir}`);
    }

    const extension = path.extname(manifest.icon).toLowerCase();
    const mimeTypes = {
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.ico': 'image/x-icon',
    };
    const mimeType = mimeTypes[extension];
    if (!mimeType) {
      throw new Error(`Unsupported package icon type "${extension}" in ${appDir}`);
    }

    manifest.icon = `data:${mimeType};base64,${iconData}`;
    files['manifest.json'] = Buffer.from(
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8',
    ).toString('base64');
  }

  // Preserve a manifest-declared alternate entry from the existing package
  // only when that entry has no source copy in the app directory.
  if (manifest.unrestrictedEntry && !files[manifest.unrestrictedEntry]) {
    const appId = manifest.id ?? path.basename(appDir);
    const existingPackagePath = path.join(appsDir, `${appId}.novaapp`);
    let existingPackage;
    try {
      existingPackage = JSON.parse(await readFile(existingPackagePath, 'utf8'));
    } catch (err) {
      throw new Error(
        `Cannot preserve manifest unrestrictedEntry "${manifest.unrestrictedEntry}" from ${existingPackagePath}: ${err.message}`
      );
    }
    const bundledEntry = existingPackage.files?.[manifest.unrestrictedEntry];
    if (typeof bundledEntry !== 'string') {
      throw new Error(
        `Manifest unrestrictedEntry "${manifest.unrestrictedEntry}" is missing from both ${appDir} and ${existingPackagePath}`
      );
    }
    files[manifest.unrestrictedEntry] = bundledEntry;
  }

  return {
    novabyte_app: true,
    compiled_at: Date.now(),
    manifest,
    files,

    /*
     * Filled after the package has been assembled and before it is
     * written to disk.
     */
    signing: {
      method: 'none',
    },

    integrity: {
      method: 'none',
    },
  };
}

async function buildOne(
  appDirName,
  signing
) {
  const appDir = path.join(
    appsDir,
    appDirName
  );

  const manifestPath = path.join(
    appDir,
    'manifest.json'
  );

  try {
    await stat(manifestPath);
  } catch {
    console.log(
      `- skip ${appDirName}: no manifest.json, not an app dir`
    );

    return null;
  }

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const pkg = await packageApp(
    appDir
  );

  const appId =
    pkg.manifest.id ??
    appDirName;

  // SECURITY (2026-11-15 audit, finding LOW-8): the manifest id is
  // package-controlled and flows into the output filename and the
  // novaapp-manifest registry. A manifest with "id": "../../evil" wrote the
  // signed package outside js/apps (and planted a traversal path in the
  // registry list). The install-time validator was never applied here.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(String(appId)) || String(appId).includes('..')) {
    throw new Error(
      `Invalid app id in ${manifestPath}: ${JSON.stringify(appId)} — must be [A-Za-z0-9._-] with no path separators or traversal`
    );
  }

  /*
   * Sign the package before writing it. Every build signs now — default
   * builds with the committed AOSP-style test pair (tier 'test'), env-
   * configured builds with the operator's offline release key (tier
   * 'release'). `signing` itself is excluded from the signing payload,
   * so the signature does not end up signing itself.
   */
  pkg.signing = signPackage(
    pkg,
    signing.key,
    signing.tier
  );
  pkg.signature = pkg.signing.signature;
  pkg.integrity = computePackageIntegrity(pkg);
  const cacheKey = computePackageCacheKey(pkg);

  const outPath = path.join(
    appsDir,
    `${appId}.novaapp`
  );

  const fileCount =
    Object.keys(pkg.files).length;

  await writeFile(
    outPath,
    JSON.stringify(pkg, null, 2)
  );

  console.log(
    `✓ ${appDirName} -> ${path.relative(
      appsDir,
      outPath
    )} (${fileCount} file${
      fileCount === 1 ? '' : 's'
    }, ${`signed as ${pkg.signing.signer} (${signing.tier === 'release' ? 'release key' : 'TEST KEY'})`}, source untouched)`
  );
  return { id: appId, cacheKey, systemService: manifest.systemService === true };
}

async function buildLibraries(signing) {
  const librariesDir = path.join(projectRoot, 'js', 'libraries');
  await mkdir(librariesDir, { recursive: true });
  const entries = await readdir(librariesDir, { withFileTypes: true });
  const directories = entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  const catalog = [];

  for (const directory of directories) {
    const sourceDir = path.join(librariesDir, directory);
    const manifest = JSON.parse(await readFile(path.join(sourceDir, 'manifest.json'), 'utf8'));
    const relPaths = await collectFiles(sourceDir, sourceDir);
    const files = {};
    for (const relPath of relPaths) {
      if (relPath !== 'manifest.json' && !relPath.endsWith('.js') && !relPath.endsWith('.css')) {
        throw new Error(`Unsupported file in library ${manifest.id}: ${relPath}`);
      }
      files[relPath] = (await readFile(path.join(sourceDir, relPath))).toString('base64');
    }

    const errors = LibraryPackage.validateLibraryManifest(manifest, files);
    if (errors.length) throw new Error(`Invalid library ${manifest.id}: ${errors.join('; ')}`);
    if (!manifest.id.startsWith('os.')) {
      throw new Error(`Bundled OS library id must use the reserved "os." prefix: ${manifest.id}`);
    }

    const pkg = {
      novabyte_app: true,
      manifest,
      files,
      compiled_at: Date.now(),
    };
    pkg.signing = PackageSigning.signEd25519(pkg, signing.key, signing.tier);
    pkg.signature = pkg.signing.signature;
    pkg.integrity = PackageSigning.computeSha512Integrity(pkg);

    const file = `${manifest.id}.novalib`;
    await writeFile(path.join(librariesDir, file), JSON.stringify(pkg, null, 2));
    catalog.push({
      id: manifest.id,
      api: manifest.api,
      file: `js/libraries/${file}`,
      systemOnly: manifest.systemOnly === true,
    });
    console.log(`✓ ${manifest.id} -> ${file} (signed as ${DEFAULT_SIGNER})`);
  }

  await writeFile(
    path.join(librariesDir, 'novalib-manifest.json'),
    `${JSON.stringify(catalog, null, 2)}\n`,
  );
}

async function main() {
  if (buildLibrariesOnly) {
    const signing = await loadSigningKey();
    await buildLibraries(signing);
    return;
  }

  const entries = await readdir(
    appsDir,
    {
      withFileTypes: true,
    }
  );

  const availableDirs = entries
    .filter(
      (entry) => entry.isDirectory()
    )
    .map(
      (entry) => entry.name
    );
  const missingApps = requestedApps.filter(
    (name) => !availableDirs.includes(name)
  );
  if (missingApps.length > 0) {
    throw new Error(
      `App directory not found: ${missingApps.join(', ')}`
    );
  }
  const dirs = requestedApps.length > 0
    ? availableDirs.filter((name) => requestedApps.includes(name))
    : availableDirs;

  if (dirs.length === 0) {
    console.log(
      `No app directories found in ${appsDir}`
    );

    return;
  }

  const signing =
    await loadSigningKey();

  if (signing.tier === 'release') {
    console.log(
      `Signing key: RELEASE key from ${signing.origin}`
    );
    console.log(
      `Signer: ${DEFAULT_SIGNER} (tier: release)`
    );
    console.log(
      'Signature: Ed25519'
    );
    console.log(
      'Rotate the runtime anchor to match: set NBOSP_SYSTEM_SIGNING_PUBLIC_JWK'
    );
    console.log(
      'for the server so trust-store.js verifies against this key (see keys/README.md).'
    );
  } else {
    console.log(
      'Signing key: AOSP-style PUBLIC test key (NBOSP/keys/test-system-key.json)'
    );
    console.log(
      `Signer: ${DEFAULT_SIGNER} (tier: test — build reports test-keys)`
    );
    console.log(
      'Signature: Ed25519'
    );
  }

  console.log(
    `Building ${dirs.length} app(s) from ${appsDir}\n`
  );

  const builtPackages = new Map();
  for (const dirName of dirs) {
    const built = await buildOne(
      dirName,
      signing
    );
    if (built) builtPackages.set(built.id, built);
  }
  await updatePackageCacheKeys(builtPackages);
  if (appsDir === path.join(projectRoot, 'js', 'apps')) await buildLibraries(signing);
}

main().catch((err) => {
  console.error(
    'Build failed:',
    err
  );

  process.exitCode = 1;
});