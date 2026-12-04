'use strict';

// os.package-trust — trust-store verification and key fingerprinting.
//
// Extracted verbatim from js/platform/core/app-package.js (shared-
// JavaScript-to-NovaLib refactor, split map item 5): verifyAgainstTrustStore
// (signature check against every trust entry with revocation pre-check) and
// fingerprintPublicKey (the canonicalized SHA-256 signer identity).

const {
  AppPackage, verifyPackage, getSigningMethod, DEFAULT_SIGNING_METHOD,
  _crypto, _getNodeCrypto,
} = (typeof window !== 'undefined' ? window : globalThis).AppPackageKit;

  async function verifyAgainstTrustStore(pkg, trustStore, revocationCheck) {
    if (!pkg || !pkg.signature || !Array.isArray(trustStore)) return { trusted: false, signer: null };
    if (typeof revocationCheck === 'function' && revocationCheck(pkg.signature)) {
      return { trusted: false, signer: null, revoked: true };
    }
    for (const entry of trustStore) {
      try {
        const method = entry.method || getSigningMethod(pkg) || DEFAULT_SIGNING_METHOD;
        const ok = await verifyPackage(pkg, entry.publicKey, method);
        if (ok) {
          const signerIdentity = await fingerprintPublicKey(entry.publicKey);
          return { trusted: true, signer: entry.name || null, signerIdentity, method };
        }
      } catch (_) { /* try next entry */ }
    }
    return { trusted: false, signer: null };
  }

  async function fingerprintPublicKey(publicKey) {
    const canonicalize = value => {
      if (typeof value === 'function') return JSON.stringify(`function:${value.name}:${value.toString()}`);
      if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
      if (value && typeof value === 'object') {
        return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
      }
      return JSON.stringify(value);
    };
    const bytes = new TextEncoder().encode(canonicalize(publicKey));
    let digest;
    if (typeof _crypto?.subtle?.digest === 'function') {
      digest = new Uint8Array(await _crypto.subtle.digest('SHA-256', bytes));
    } else {
      const nodeCrypto = _getNodeCrypto();
      if (!nodeCrypto?.createHash) throw new Error('SHA-256 is unavailable for signer identity');
      digest = nodeCrypto.createHash('sha256').update(bytes).digest();
    }
    return `sha256:${Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')}`;
  }

// --- Facade attachment -------------------------------------------------------
AppPackage.verifyAgainstTrustStore = verifyAgainstTrustStore;
AppPackage.fingerprintPublicKey = fingerprintPublicKey;

export { verifyAgainstTrustStore, fingerprintPublicKey };
