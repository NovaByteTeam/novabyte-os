'use strict';

const { mkdir, readFile, readdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { createHash, createPrivateKey } = require('node:crypto');
// package-signing moved verbatim into the os.package-signing NovaLib library
// (phase I whole-file conversion); the flat path is now a composed ESM module,
// so require(esm) returns the module namespace — take the named binding.
const { PackageSigning } = require('./package-signing.js');

const EXCLUDED_FILES = new Set(['_package-meta.json']);

async function collectFiles(dir, baseDir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectFiles(fullPath, baseDir));
      continue;
    }
    if (EXCLUDED_FILES.has(entry.name)) continue;
    files.push(path.relative(baseDir, fullPath).split(path.sep).join('/'));
  }
  return files.sort();
}

async function packageDirectory(appDir, options = {}) {
  const manifestPath = path.join(appDir, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const files = {};
  for (const relPath of await collectFiles(appDir, appDir)) {
    files[relPath] = (await readFile(path.join(appDir, relPath))).toString('base64');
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

  if (manifest.unrestrictedEntry && !files[manifest.unrestrictedEntry]) {
    const appId = manifest.id ?? path.basename(appDir);
    const appsDir = options.appsDir || path.dirname(appDir);
    const existingPackagePath = path.join(appsDir, `${appId}.novaapp`);
    let existingPackage;
    try {
      existingPackage = JSON.parse(await readFile(existingPackagePath, 'utf8'));
    } catch (error) {
      throw new Error(
        `Cannot preserve manifest unrestrictedEntry "${manifest.unrestrictedEntry}" from ${existingPackagePath}: ${error.message}`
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
    signing: { method: 'none' },
    integrity: { method: 'none' },
  };
}

function parseEd25519PrivateJwk(raw, origin) {
  let jwk;
  try {
    jwk = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Signing key from ${origin} is not valid JSON: ${error.message}`);
  }
  if (!jwk || typeof jwk !== 'object') {
    throw new Error('Signing key must contain a JWK object.');
  }
  if (jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519') {
    throw new Error('Signing key must be an Ed25519 OKP JWK.');
  }
  if (typeof jwk.x !== 'string' || !jwk.x) {
    throw new Error('Signing key does not contain an Ed25519 public `x` value.');
  }
  if (typeof jwk.d !== 'string' || !jwk.d) {
    throw new Error('Signing key does not contain an Ed25519 private `d` value.');
  }
  return jwk;
}

async function loadSigningKey(options = {}) {
  const env = options.env || process.env;
  const defaultKeyPath = options.defaultKeyPath;
  const keyPath = env.NBOSP_SYSTEM_SIGNING_KEY_PATH;
  const keyInline = env.NBOSP_SYSTEM_SIGNING_KEY;
  let raw;
  let origin;
  let tier = 'test';

  if (typeof keyPath === 'string' && keyPath.length > 0) {
    origin = keyPath;
    tier = 'release';
    try {
      raw = await readFile(keyPath, 'utf8');
    } catch (error) {
      throw new Error(`Unable to read signing key at ${keyPath}: ${error.message}`);
    }
  } else if (typeof keyInline === 'string' && keyInline.trim().length > 0) {
    origin = 'NBOSP_SYSTEM_SIGNING_KEY (inline)';
    tier = 'release';
    raw = keyInline;
  } else {
    if (!defaultKeyPath) throw new Error('A default test signing key path is required.');
    origin = defaultKeyPath;
    try {
      raw = await readFile(defaultKeyPath, 'utf8');
    } catch (error) {
      throw new Error(
        `Default test signing key missing at ${defaultKeyPath}: ${error.message}. ` +
        'Restore the key or set NBOSP_SYSTEM_SIGNING_KEY_PATH / NBOSP_SYSTEM_SIGNING_KEY.'
      );
    }
  }

  const jwk = parseEd25519PrivateJwk(raw, origin);
  return {
    key: createPrivateKey({ key: jwk, format: 'jwk' }),
    tier,
    origin,
  };
}

function signPackage(pkg, signing, signer = 'NovaByte System') {
  pkg.signing = PackageSigning.signEd25519(pkg, signing.key, signing.tier, require('node:crypto'), signer);
  pkg.signature = pkg.signing.signature;
  pkg.integrity = PackageSigning.computeSha512Integrity(pkg, require('node:crypto'));
  return pkg;
}

function computeCacheKey(pkg) {
  return createHash('sha256')
    .update(JSON.stringify({ manifest: pkg.manifest, files: pkg.files }))
    .digest('hex');
}

async function writePackage(filePath, pkg) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(pkg, null, 2));
}

async function readPackage(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function inspectPackage(pkg) {
  return {
    format: pkg?.novabyte_app ?? null,
    id: pkg?.manifest?.id ?? null,
    name: pkg?.manifest?.name ?? null,
    version: pkg?.manifest?.version ?? null,
    kind: pkg?.manifest?.kind || 'application',
    entry: pkg?.manifest?.entry ?? null,
    fileCount: Object.keys(pkg?.files || {}).length,
    files: Object.keys(pkg?.files || {}),
    hasSignature: typeof pkg?.signature === 'string' && pkg.signature.length > 0,
    signingMethod: pkg?.signing?.method ?? null,
    signer: pkg?.signing?.signer || pkg?.signer || null,
    signingTier: pkg?.signing?.tier ?? null,
    integrityMethod: pkg?.integrity?.method ?? null,
    compiledAt: pkg?.compiled_at ?? null,
    size: Buffer.byteLength(JSON.stringify(pkg)),
  };
}

async function verifyPackageSignature(pkg, publicKey) {
  const method = pkg?.signing?.method;
  if (!method || !pkg?.signature) return false;
  const AppPackage = require('./app-package.js');
  return AppPackage.verifyPackage(pkg, publicKey, method);
}

async function verifyPackageIntegrity(pkg) {
  if (!pkg?.integrity || pkg.integrity.method === 'none') return null;
  return require('./app-package.js').verifyIntegrity(pkg);
}

module.exports = Object.freeze({
  collectFiles,
  packageDirectory,
  parseEd25519PrivateJwk,
  loadSigningKey,
  signPackage,
  computeCacheKey,
  writePackage,
  readPackage,
  inspectPackage,
  verifyPackageSignature,
  verifyPackageIntegrity,
});
