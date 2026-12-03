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

  function signEd25519(pkg, privateKey, tier, cryptoImpl = require('node:crypto')) {
    const signature = cryptoImpl.sign(
      null,
      Buffer.from(createPayload(pkg), 'utf8'),
      privateKey,
    );
    return {
      method: 'ed25519',
      signer: 'NovaByte System',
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
        Object.entries(pkg.files).map(([file, encoded]) => [
          file,
          hash(Buffer.from(encoded, 'base64')),
        ]),
      ),
    };
  }

  return Object.freeze({
    createPayload,
    signatureCandidates,
    bytesToBase64Url,
    signEd25519,
    computeSha512Integrity,
  });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PackageSigning;
if (typeof window !== 'undefined') window.PackageSigning = PackageSigning;
