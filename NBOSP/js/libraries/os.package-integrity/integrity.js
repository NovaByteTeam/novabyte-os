'use strict';

// os.package-integrity — integrity computation and verification.
//
// Extracted verbatim from js/platform/core/app-package.js (shared-
// JavaScript-to-NovaLib refactor, split map item 5): _getHasher, the
// bounded-concurrency mapper, computeIntegrity and verifyIntegrity (with the
// fail-closed 'none'/missing-digest rule). Kit internals (_crypto,
// _getNobleHashes, _getPackageSigning, _signingPayload and the integrity
// tables) resolve through the AppPackageKit installed by
// os.package-key-operations.

const {
  AppPackage, _crypto, INTEGRITY_METHODS, DEFAULT_INTEGRITY_METHOD,
  _getNobleHashes, _getPackageSigning, _signingPayload,
} = (typeof window !== 'undefined' ? window : globalThis).AppPackageKit;

  // ─── Integrity helpers ──────────────────────────────────────────────────────

  function _getHasher(method) {
    const m = method || DEFAULT_INTEGRITY_METHOD;
    const spec = INTEGRITY_METHODS[m];
    if (!spec) throw new Error(`Unknown integrity method: ${m}`);
    if (m === 'none') return null;
    if (m === 'blake3') {
      const nh = _getNobleHashes();
      if (!nh) throw new Error('@noble/hashes is not available — install it to use BLAKE3');
      return {
        hash: (data) => Array.from(nh.blake3(data)).map(b => b.toString(16).padStart(2, '0')).join(''),
        label: spec.label,
      };
    }
    // m is lowercase ('sha256'/'sha512'), but WebCrypto requires the
    // dashed uppercase form ('SHA-256'/'SHA-512') — a prior version of
    // this lookup compared against uppercase keys ({'SHA-256': ...}[m])
    // which never matched lowercase m, so it always fell through to
    // m.toUpperCase() = 'SHA256' (no dash), which subtle.digest rejects
    // with "Unrecognized name".
    const algo = { sha256: { name: 'SHA-256' }, sha512: { name: 'SHA-512' } }[m];
    if (!algo) throw new Error(`Unknown integrity method: ${m}`);
    const hasher = _crypto.subtle.digest.bind(_crypto.subtle);
    return {
      hash: async (data) => {
        if (typeof data === 'string') data = new TextEncoder().encode(data);
        const buf = await hasher(algo, data);
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      },
      label: spec.label,
    };
  }

  async function mapWithConcurrency(items, mapper, concurrency = 4) {
    const results = new Array(items.length);
    let nextIndex = 0;
    const workerCount = Math.min(items.length, concurrency);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex++;
        results[index] = await mapper(items[index]);
      }
    }));
    return results;
  }

  async function computeIntegrity(pkg, method = DEFAULT_INTEGRITY_METHOD) {
    const m = method || DEFAULT_INTEGRITY_METHOD;
    if (m === 'sha512') {
      const signing = _getPackageSigning();
      if (!signing) throw new Error('Shared package-signing module is unavailable');
      return signing.computeSha512IntegrityWebCrypto(pkg, _crypto.subtle);
    }
    const hasher = _getHasher(m);
    if (!hasher) return { method: 'none', payloadHash: null, fileHashes: {} };

    const payload = new TextEncoder().encode(_signingPayload(pkg));
    const payloadHash = await hasher.hash(payload);

    const fileEntries = await mapWithConcurrency(Object.entries(pkg.files || {}), async ([relPath, encoded]) => {
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return [relPath, await hasher.hash(bytes)];
    });

    return { method: m, payloadHash, fileHashes: Object.fromEntries(fileEntries) };
  }

  async function verifyIntegrity(pkg) {
    if (!pkg || !pkg.integrity) return false;
    const { method, payloadHash, fileHashes } = pkg.integrity;
    // Fail closed: a block recorded with method 'none' (or without a
    // payload digest) proves nothing — there are no hashes to compare, so
    // there is nothing to verify. Returning true here let any package that
    // simply skipped hashing ride the integrity-only install path as
    // "verified".
    if (method === 'none' || !payloadHash) return false;

    if (method === 'sha512') {
      const signing = _getPackageSigning();
      return !!signing && signing.verifySha512IntegrityWebCrypto(pkg, _crypto.subtle);
    }

    const hasher = _getHasher(method);
    if (!hasher) return false;

    const payload = new TextEncoder().encode(_signingPayload(pkg));
    const currentPayloadHash = await hasher.hash(payload);
    if (currentPayloadHash !== payloadHash) return false;

    const entries = Object.entries(fileHashes || {});
    if (entries.some(([relPath]) => !pkg.files?.[relPath])) return false;

    const checks = await mapWithConcurrency(entries, async ([relPath, expectedHash]) => {
      const encoded = pkg.files?.[relPath];
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return (await hasher.hash(bytes)) === expectedHash;
    });
    return checks.every(Boolean);
  }

// --- Facade attachment -------------------------------------------------------
AppPackage.computeIntegrity = computeIntegrity;
AppPackage.verifyIntegrity = verifyIntegrity;

export { computeIntegrity, verifyIntegrity, mapWithConcurrency, _getHasher };
