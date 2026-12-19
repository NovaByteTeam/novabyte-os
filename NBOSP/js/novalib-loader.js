'use strict';

const DEFAULT_SYSTEM_KEY = Object.freeze({
  kty: 'OKP',
  crv: 'Ed25519',
  x: '1TNRWqX25g25bnbnW1RlytMqzp4XQwuqJA33XL_plIA',
});

function systemSigningKey(document) {
  const raw = document.querySelector('meta[name="nova-system-signing-jwk"]')?.content;
  if (!raw) return DEFAULT_SYSTEM_KEY;

  try {
    const key = JSON.parse(raw);
    if (key?.kty === 'OKP' && key?.crv === 'Ed25519' && typeof key.x === 'string' && key.x) {
      return key;
    }
  } catch {
    // Match TrustStore: malformed release metadata leaves the default test anchor active.
  }
  console.warn('[NovaLibraries] Invalid system signing JWK; using the default test-key anchor');
  return DEFAULT_SYSTEM_KEY;
}

function decodeBase64Utf8(value) {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function packagePayload(pkg) {
  return JSON.stringify({
    novabyte_app: pkg.novabyte_app,
    manifest: pkg.manifest,
    files: pkg.files,
    compiled_at: pkg.compiled_at,
  });
}

async function verifySystemPackage(pkg, id, catalogApi, publicKey, subtle) {
  if (pkg?.novabyte_app !== true || pkg?.manifest?.kind !== 'library' || pkg.manifest.id !== id) {
    throw new Error(`Package identity is invalid for "${id}"`);
  }
  // systemOnly is not checked here: it only restricts which sandboxed apps may
  // request a library through "uses" (AppPackage.resolveLibraries). The host
  // loads what index.html lists, and trust comes from the signature below.
  if (pkg.manifest.api !== catalogApi) {
    throw new Error(`Package API is invalid for "${id}"`);
  }
  if (pkg.signing?.method !== 'ed25519'
    || pkg.signing?.signer !== 'NovaByte System'
    || pkg.signature !== pkg.signing.signature
    || !/^[0-9a-f]{128}$/i.test(pkg.signature || '')) {
    throw new Error(`Package signature metadata is invalid for "${id}"`);
  }

  const signature = Uint8Array.from(pkg.signature.match(/.{2}/g), byte => parseInt(byte, 16));
  const valid = await subtle.verify(
    { name: 'Ed25519' },
    publicKey,
    signature,
    new TextEncoder().encode(packagePayload(pkg)),
  );
  if (!valid) throw new Error(`Package signature verification failed for "${id}"`);
}

async function importPackageEntry(source) {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    return await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadSystemLibraries(options = {}) {
  const document = options.document || globalThis.document;
  const fetchImpl = options.fetchImpl || globalThis.fetch?.bind(globalThis);
  const subtle = options.subtle || globalThis.crypto?.subtle;
  const moduleImporter = options.moduleImporter || importPackageEntry;
  const globalObject = options.globalObject || globalThis;

  if (!document || typeof document.querySelectorAll !== 'function') {
    throw new Error('System library loader requires a document');
  }
  if (typeof fetchImpl !== 'function') throw new Error('System library loader requires fetch');
  if (!subtle?.importKey || !subtle?.verify) throw new Error('Ed25519 WebCrypto verification is unavailable');

  const ids = [...document.querySelectorAll('script[data-novalib-id]')]
    .map(element => element.dataset?.novalibId || element.getAttribute('data-novalib-id'));
  if (new Set(ids).size !== ids.length) throw new Error('System library load order contains duplicate ids');

  const catalogResponse = await fetchImpl('js/libraries/novalib-manifest.json', { cache: 'no-store' });
  if (!catalogResponse.ok) {
    throw new Error(`Could not load the system library catalog: HTTP ${catalogResponse.status}`);
  }
  const catalog = await catalogResponse.json();
  if (!Array.isArray(catalog)) throw new Error('System library catalog is invalid');

  const publicJwk = systemSigningKey(document);
  const publicKey = await subtle.importKey('jwk', publicJwk, { name: 'Ed25519' }, false, ['verify']);
  const packages = await Promise.all(ids.map(async id => {
    if (!/^os\.[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || id.includes('..')) {
      throw new Error(`Invalid system library id in load order: ${JSON.stringify(id)}`);
    }

    const entries = catalog.filter(item => item?.id === id);
    if (entries.length !== 1) throw new Error(`System library "${id}" must appear exactly once in the catalog`);
    const entry = entries[0];
    if (entry.file !== `js/libraries/${id}.novalib`
      || !Number.isSafeInteger(entry.api)) {
      throw new Error(`System library catalog entry "${id}" is invalid`);
    }

    const response = await fetchImpl(entry.file, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load system library "${id}": HTTP ${response.status}`);
    const pkg = await response.json();
    await verifySystemPackage(pkg, id, entry.api, publicKey, subtle);

    const manifest = pkg.manifest;
    if (!/^[A-Za-z0-9._-]+\.js$/.test(manifest.entry || '')
      || typeof pkg.files?.[manifest.entry] !== 'string') {
      throw new Error(`System library "${id}" has an invalid entry`);
    }

    const styles = manifest.styles || [];
    if (!Array.isArray(styles)) throw new Error(`System library "${id}" has invalid styles`);
    const styleSources = styles.map(stylePath => {
      if (typeof stylePath !== 'string' || typeof pkg.files?.[stylePath] !== 'string') {
        throw new Error(`System library "${id}" is missing a declared style`);
      }
      return decodeBase64Utf8(pkg.files[stylePath]);
    });
    return {
      id,
      manifest,
      source: decodeBase64Utf8(pkg.files[manifest.entry]),
      styleSources,
    };
  }));

  const loaded = [];
  for (const { id, manifest, source, styleSources } of packages) {
    for (const css of styleSources) {
      const style = document.createElement('style');
      style.textContent = css;
      (document.head || document.documentElement).appendChild(style);
    }

    const activeEntryUrl = new URL(
      `js/libraries/${id}/${manifest.entry}`,
      document.baseURI || globalThis.location?.href || 'http://localhost/',
    ).href;
    const previousEntryUrl = globalObject.__NOVALIB_ACTIVE_ENTRY_URL;
    globalObject.__NOVALIB_ACTIVE_ENTRY_URL = activeEntryUrl;
    let module;
    try {
      module = await moduleImporter(source, id);
    } finally {
      if (previousEntryUrl === undefined) delete globalObject.__NOVALIB_ACTIVE_ENTRY_URL;
      else globalObject.__NOVALIB_ACTIVE_ENTRY_URL = previousEntryUrl;
    }

    for (const name of manifest.exports || []) {
      if (!Object.prototype.hasOwnProperty.call(module, name)) {
        throw new Error(`System library "${id}" is missing export "${name}"`);
      }
    }
    loaded.push(id);
  }
  return loaded;
}

if (typeof document !== 'undefined'
  && document.querySelectorAll?.('script[data-novalib-id]').length) {
  await loadSystemLibraries();
}
