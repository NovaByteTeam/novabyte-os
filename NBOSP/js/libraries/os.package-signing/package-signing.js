'use strict';

const PackageSigning = (() => {
  function createPayload(pkg) {
    return JSON.stringify({
      novabyte_app: pkg.novabyte_app,
      manifest: pkg.manifest,
      files: pkg.files,
      compiled_at: pkg.compiled_at,
    });
  }

  function signatureCandidates(signature) {
    const value = String(signature || '').trim();
    if (!value) return [];
    const candidates = [];
    if (/^[0-9a-fA-F]+$/.test(value) && value.length >= 2 && value.length % 2 === 0) {
      candidates.push(new Uint8Array(value.match(/.{2}/g).map(byte => parseInt(byte, 16))));
    }
    if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(value) && value.length >= 2) {
      try {
        const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
        const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
        candidates.push(Uint8Array.from(binary, char => char.charCodeAt(0)));
      } catch {
        // The hex candidate, if present, remains usable.
      }
    }
    return candidates;
  }

  function bytesToBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function signEd25519WebCrypto(pkg, privateKey, subtle = globalThis.crypto?.subtle) {
    if (!subtle?.sign) throw new Error('WebCrypto signing is unavailable');
    const signature = await subtle.sign(
      { name: 'Ed25519' },
      privateKey,
      new TextEncoder().encode(createPayload(pkg)),
    );
    return bytesToBase64Url(new Uint8Array(signature));
  }

  async function verifyEd25519WebCrypto(pkg, signature, publicKey, subtle = globalThis.crypto?.subtle) {
    if (!subtle?.verify) return false;
    const payload = new TextEncoder().encode(createPayload(pkg));
    for (const candidate of signatureCandidates(signature)) {
      try {
        if (await subtle.verify({ name: 'Ed25519' }, publicKey, candidate, payload)) return true;
      } catch {
        // A signature encoding with the wrong length or format is not valid.
      }
    }
    return false;
  }

  function signEd25519(pkg, privateKey, tier, cryptoImpl = require('node:crypto'), signer = 'NovaByte System') {
    const signature = cryptoImpl.sign(
      null,
      Buffer.from(createPayload(pkg), 'utf8'),
      privateKey,
    );
    return {
      method: 'ed25519',
      signer,
      tier: tier === 'release' ? 'release' : 'test',
      signature: signature.toString('hex'),
    };
  }

  function computeSha512Integrity(pkg, cryptoImpl = require('node:crypto')) {
    const hash = value => cryptoImpl.createHash('sha512').update(value).digest('hex');
    return {
      method: 'sha512',
      payloadHash: hash(createPayload(pkg)),
      fileHashes: Object.fromEntries(
        Object.entries(pkg.files || {}).map(([file, encoded]) => [
          file,
          hash(Buffer.from(encoded, 'base64')),
        ]),
      ),
    };
  }

  async function computeSha512IntegrityWebCrypto(pkg, subtle = globalThis.crypto?.subtle) {
    if (!subtle?.digest) throw new Error('WebCrypto integrity hashing is unavailable');
    const hash = async bytes => {
      const digest = new Uint8Array(await subtle.digest('SHA-512', bytes));
      return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    };
    const fileEntries = await Promise.all(Object.entries(pkg.files || {}).map(async ([file, encoded]) => {
      const binary = atob(encoded);
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      return [file, await hash(bytes)];
    }));
    return {
      method: 'sha512',
      payloadHash: await hash(new TextEncoder().encode(createPayload(pkg))),
      fileHashes: Object.fromEntries(fileEntries),
    };
  }

  async function verifySha512IntegrityWebCrypto(pkg, subtle = globalThis.crypto?.subtle) {
    if (!pkg?.integrity || pkg.integrity.method !== 'sha512' || !pkg.integrity.payloadHash || !subtle?.digest) {
      return false;
    }
    try {
      const actual = await computeSha512IntegrityWebCrypto(pkg, subtle);
      if (actual.payloadHash !== pkg.integrity.payloadHash) return false;
      const expectedFiles = pkg.integrity.fileHashes;
      if (!expectedFiles || typeof expectedFiles !== 'object' || Array.isArray(expectedFiles)) return false;
      const entries = Object.entries(expectedFiles);
      if (entries.length !== Object.keys(pkg.files || {}).length) return false;
      return entries.every(([file, hash]) => actual.fileHashes[file] === hash);
    } catch {
      return false;
    }
  }

  return Object.freeze({
    createPayload,
    signatureCandidates,
    bytesToBase64Url,
    signEd25519WebCrypto,
    verifyEd25519WebCrypto,
    signEd25519,
    computeSha512Integrity,
    computeSha512IntegrityWebCrypto,
    verifySha512IntegrityWebCrypto,
  });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PackageSigning;
if (typeof window !== 'undefined') window.PackageSigning = PackageSigning;

// above is unchanged; the export below re-exposes the top-level
// bindings so the entry serves module importers and the classic
// page identically (evalEntries strips exactly the export statement).

export { PackageSigning };
