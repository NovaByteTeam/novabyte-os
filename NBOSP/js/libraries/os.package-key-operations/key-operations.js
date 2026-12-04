'use strict';

// os.package-key-operations — key material, signing methods, package signing.
//
// Extracted verbatim from js/platform/core/app-package.js (shared-JavaScript-
// to-NovaLib refactor, split map item 5). This is the foundation of the
// AppPackage surface: the method tables (SIGNING_METHODS/INTEGRITY_METHODS,
// ed25519 / ml-dsa-65 / ed448 / custom + blake3 / sha256 / sha512 / none),
// the lazy module getters (Node crypto, @noble/hashes, @noble/post-quantum,
// the shared package-signing module, nxf, library-package), the canonical
// signing payload / signature candidates helpers, key conversion
// (_toCryptoKey), keypair generation, package signing/verification, and the
// signing/integrity method readers.
//
// The entry creates the window.AppPackage facade (every other library of
// this group attaches its functions onto the same object) and exposes the
// shared internals as window.AppPackageKit so the focused libraries can
// const-bind them at their load time exactly like the flat IIFE's closure
// scope did.
//
// Boundary corrections vs the split map (documented): signPackage /
// verifyPackage (unlisted there) live here as the core signing operations on
// these tables; getSigningMethod/getIntegrityMethod/listSigningMethods/
// listIntegrityMethods were mapped to os.package-inspection but read THESE
// tables and are called by signPackage/verifyPackage, so they live here.
// The lazy require fallbacks for nxf.js / library-package.js gained
// entry-relative paths ('../../platform/core/...') — the flat file resolved
// them against its own directory.

const AppPackage = {};

// Sync module resolution across every load realm this entry runs in:
// classic/CJS realms (vite pipeline) have `require`; NW.js exposes
// window.require to module scripts; Node-native ESM realms (require(esm)
// importers like package-packer and the CJS test harnesses) have neither —
// there, process.getBuiltinModule('module').createRequire(import.meta.url)
// resolves the same relative specifiers synchronously. A plain browser
// blob-module realm has no Node at all and every caller keeps its documented
// "module unavailable" fallback, exactly like the flat file's failed require.
function _entryRequire(id) {
  if (typeof require === 'function') {
    try { return require(id); } catch (_) { return null; }
  }
  if (typeof globalThis.require === 'function') {
    try { return globalThis.require(id); } catch (_) { return null; }
  }
  const nodeModule = globalThis.process?.getBuiltinModule?.('module');
  if (nodeModule) {
    try { return nodeModule.createRequire(import.meta.url)(id); } catch (_) { return null; }
  }
  return null;
}


  const NOVAAPP_FORMAT_VERSION = '1.0';
  const _crypto = (typeof window !== 'undefined' ? window.crypto : null)
    || globalThis.crypto
    || _entryRequire('crypto');

  // Separate, explicit Node `crypto` module — NOT the same as `_crypto`
  // above, which resolves to SubtleCrypto (window.crypto) in NW.js's
  // renderer. Ed448 isn't implemented by any browser's SubtleCrypto, but
  // NW.js also exposes real Node `require`, and Node's crypto module
  // (OpenSSL-backed) supports Ed448 natively. Lazily required and
  // optional-chained so this file still loads in a context without Node
  // (e.g. a plain browser tab) — Ed448 just won't be available there.
  let _nodeCrypto = null;
  function _getNodeCrypto() {
    if (!_nodeCrypto) {
      _nodeCrypto = _entryRequire('crypto');
    }
    return _nodeCrypto;
  }

  // nxf.js is a global in the browser; under Node (tests, tooling) it is
  // required instead. Missing is fine: the app then installs as a plain one.
  let _nxf = null;
  function _getNxf() {
    if (_nxf) return _nxf;
    if (typeof NXF !== 'undefined') return (_nxf = NXF);
        const resolvedNxf = _entryRequire('../../platform/core/nxf.js');
    _nxf = resolvedNxf && resolvedNxf.NXF ? resolvedNxf.NXF : resolvedNxf;
    return _nxf;
  }

  let _libraryPackage = null;
  function _getLibraryPackage() {
    if (_libraryPackage) return _libraryPackage;
    if (typeof LibraryPackage !== 'undefined') return (_libraryPackage = LibraryPackage);
        const resolvedLibraryPackage = _entryRequire('../../platform/core/library-package.js');
    _libraryPackage = resolvedLibraryPackage && resolvedLibraryPackage.LibraryPackage
      ? resolvedLibraryPackage.LibraryPackage : resolvedLibraryPackage;
    return _libraryPackage;
  }

  // ─── Supported methods ──────────────────────────────────────────────────────

  // `algo` is the SIGN/VERIFY-time algorithm identifier (what sign()/
  // verify() pass to SubtleCrypto). generateKey() needs a DIFFERENT shape
  // for several of these (namedCurve for ECDSA; modulusLength +
  // publicExponent for RSA-PSS), so that's kept as a separate `keygenAlgo`
  // below instead of reusing `algo` for both — reusing it was the bug:
  // generateKey() was being called with sign-time params it doesn't
  // understand (`hash` instead of `namedCurve`, no `modulusLength` at all).
  const SIGNING_METHODS = {
    'ed25519':      { label: 'Ed25519',      algo: { name: 'Ed25519' },                  keygenAlgo: { name: 'Ed25519' },                                                                             keyType: 'OKP', crv: 'Ed25519' },
    'ml-dsa-65':    { label: 'ML-DSA-65',    algo: 'ml-dsa-65',                          keygenAlgo: null,                                                                                            keyType: 'OKP', crv: 'ML-DSA-65', experimental: true },
    'ed448':        { label: 'Ed448',        algo: { name: 'Ed448' },                    keygenAlgo: { name: 'Ed448' },                                                                               keyType: 'OKP', crv: 'Ed448', experimental: true },
    'ecdsa-p256':   { label: 'ECDSA P-256',  algo: { name: 'ECDSA', hash: 'SHA-256' },   keygenAlgo: { name: 'ECDSA', namedCurve: 'P-256' },                                                          keyType: 'EC',  crv: 'P-256' },
    'ecdsa-p384':   { label: 'ECDSA P-384',  algo: { name: 'ECDSA', hash: 'SHA-384' },   keygenAlgo: { name: 'ECDSA', namedCurve: 'P-384' },                                                          keyType: 'EC',  crv: 'P-384' },
    'rsa-pss-4096': { label: 'RSA-PSS 4096', algo: { name: 'RSA-PSS', hash: 'SHA-384', saltLength: 48 }, keygenAlgo: { name: 'RSA-PSS', hash: 'SHA-384', modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]) }, keyType: 'RSA', crv: null, modulusLength: 4096 },
    'custom':       { label: 'Custom',       algo: 'custom',                             keygenAlgo: null,                                                                                            keyType: null,  crv: null },
  };

  const INTEGRITY_METHODS = {
    'blake3': { label: 'BLAKE3',  bits: 256 },
    'sha256': { label: 'SHA-256', bits: 256 },
    'sha512': { label: 'SHA-512', bits: 512 },
    'none':   { label: 'None',     bits: null },
  };

  const DEFAULT_SIGNING_METHOD = 'ed25519';
  const DEFAULT_INTEGRITY_METHOD = 'blake3';

  let _packageSigning = null;
  function _getPackageSigning() {
    if (_packageSigning) return _packageSigning;
    if (typeof PackageSigning !== 'undefined') return (_packageSigning = PackageSigning);
        const resolvedPackageSigning = _entryRequire('../../platform/core/package-signing.js');
    _packageSigning = resolvedPackageSigning && resolvedPackageSigning.PackageSigning
      ? resolvedPackageSigning.PackageSigning : resolvedPackageSigning;
    return _packageSigning;
  }

  // ─── Noble hashes / post-quantum (lazy require) ────────────────────────────

  let _nobleHashes = null;
  let _noblePostQuantum = null;

  function _getNobleHashes() {
    if (!_nobleHashes) {
      // Same pattern as @noble/post-quantum above: @noble/hashes's root
      // index.js deliberately throws ("root module cannot be imported:
      // import submodules instead") — blake3 only exists at the
      // blake3.js subpath. Requiring the bare package name always
      // threw here, which is why this looked like "not installed" even
      // when it was.
      _nobleHashes = _entryRequire('@noble/hashes/blake3.js');
    }
    return _nobleHashes;
  }

  function _getNoblePostQuantum() {
    if (!_noblePostQuantum) {
      // @noble/post-quantum's root index.js deliberately throws
      // ("root module cannot be imported: import submodules instead") —
      // ml_dsa65 only exists at the ml-dsa.js subpath, and it's exported
      // as snake_case (ml_dsa65), not mlDsa65. Requiring the bare package
      // name always threw here, which is why this looked like "not
      // installed" even when it was.
      _noblePostQuantum = _entryRequire('@noble/post-quantum/ml-dsa.js');
    }
    return _noblePostQuantum;
  }

  // ─── Canonical payload for signing ──────────────────────────────────────────

  function _signingPayload(pkg) {
    const signing = _getPackageSigning();
    if (!signing) throw new Error('Shared package-signing module is unavailable');
    return signing.createPayload(pkg);
  }

  // Signature encoding helpers.
  //
  // NOVAAPP.md documents the package signature as base64url, and tools
  // mirroring Studio's build (repackage.js et al.) emit base64url — but
  // signPackage/verifyPackage historically emitted and parsed plain hex.
  // A correctly-signed base64url package therefore NEVER verified against
  // the trust store (hex parsing mangled the bytes), silently pinning every
  // such package at Unverified forever, even after its key was trusted.
  // Signing now emits the documented base64url; verification accepts BOTH
  // encodings (hex first, then base64/base64url) so packages from either
  // generation verify. Both interpretations are tried in order when a
  // string is ambiguous (hex chars are also valid base64).

  function _bytesToBase64Url(bytes) {
    return _getPackageSigning().bytesToBase64Url(bytes);
  }

  function _signatureCandidates(signature) {
    return _getPackageSigning().signatureCandidates(signature);
  }

  // ─── Key material helpers ───────────────────────────────────────────────────

  async function _toCryptoKey(key, usage, method) {
    if (!key) throw new Error('No key provided');
    if (typeof key === 'object' && typeof key.type === 'string' && key.algorithm) {
      return key;
    }
    const m = method || DEFAULT_SIGNING_METHOD;
    const spec = SIGNING_METHODS[m];
    if (!spec) throw new Error(`Unknown signing method: ${m}`);

    // ml-dsa-65 keys are hex strings (see generateSigningKeyPair), not JWK
    // JSON, so this must run before the generic JSON.parse gate below —
    // parsing a hex string as JSON always throws, which was rejecting
    // every valid ML-DSA-65 key before it ever reached this branch.
    if (m === 'ml-dsa-65') {
      const npq = _getNoblePostQuantum();
      if (!npq) throw new Error('@noble/post-quantum is not available — install it to use ML-DSA-65');
      // Real API takes/returns raw key bytes directly to sign()/verify() —
      // there's no importKey step and no keyFromJwk (that was invented).
      // Keys are stored as hex strings here (see generateSigningKeyPair),
      // so just decode hex back to bytes.
      const hexStr = typeof key === 'string' ? key : null;
      if (!hexStr || !/^[0-9a-fA-F]+$/.test(hexStr)) {
        throw new Error('ML-DSA-65 keys must be a hex string (from generateSigningKeyPair)');
      }
      const bytes = new Uint8Array(hexStr.match(/.{2}/g).map(b => parseInt(b, 16)));
      return bytes;
    }

    let jwk = key;
    if (typeof key === 'string') {
      try { jwk = JSON.parse(key); }
      catch (_) { throw new Error('String keys must be a JWK JSON string'); }
    }
    if (m === 'ed448') {
      const nc = _getNodeCrypto();
      if (!nc) throw new Error('Ed448 requires Node crypto (available in NW.js), which is not present in this environment');
      // Node's createPublicKey/createPrivateKey accept a JWK directly —
      // unlike ML-DSA-65, Ed448 JWKs round-trip fine through Node crypto,
      // no hex workaround needed here.
      return usage === 'sign'
        ? nc.createPrivateKey({ key: jwk, format: 'jwk' })
        : nc.createPublicKey({ key: jwk, format: 'jwk' });
    }
    if (m === 'custom') {
      return jwk;
    }
    // importKey needs the KEYGEN shape (namedCurve for ECDSA, modulusLength
    // for RSA-PSS), not spec.algo, which is the SIGN/VERIFY-time shape
    // (hash instead of namedCurve). Using spec.algo here threw "passed
    // algorithm cannot be converted to 'EcKeyImportParams' because
    // 'namedCurve' is required" for every ECDSA import — the same
    // algo-vs-keygenAlgo mixup already fixed for generateKey() below, but
    // this call site was missed.
    return _crypto.subtle.importKey('jwk', jwk, spec.keygenAlgo, true, [usage]);
  }

  // ─── Keypair generation ─────────────────────────────────────────────────────

  async function generateSigningKeyPair(method = DEFAULT_SIGNING_METHOD) {
    const m = method || DEFAULT_SIGNING_METHOD;
    const spec = SIGNING_METHODS[m];
    if (!spec) throw new Error(`Unsupported signing method: ${m}`);

    if (m === 'ml-dsa-65') {
      const npq = _getNoblePostQuantum();
      if (!npq) throw new Error('@noble/post-quantum is not available — install it to use ML-DSA-65');
      // Real API (ml_dsa65.keygen()) returns { secretKey, publicKey } as
      // raw Uint8Array — there is no .toJwk() on these (that was invented
      // against a nonexistent API). Hex-encode them instead, matching how
      // this file already hex-encodes signatures elsewhere; publicJwk/
      // privateJwk are kept as field names for compatibility with callers
      // but hold hex strings, not JWK JSON, for this method.
      const keypair = npq.ml_dsa65.keygen();
      const toHex = (bytes) => Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
      return {
        publicKey:  keypair.publicKey,
        privateKey: keypair.secretKey,
        publicJwk:  toHex(keypair.publicKey),
        privateJwk: toHex(keypair.secretKey),
      };
    }

    if (m === 'custom') {
      throw new Error('Cannot generate a keypair for custom signing — provide your own key material');
    }

    if (m === 'ed448') {
      const nc = _getNodeCrypto();
      if (!nc) {
        throw new Error('Ed448 requires Node crypto (available in NW.js) — not present in this environment (e.g. a plain browser tab)');
      }
      // Node's OpenSSL-backed crypto supports Ed448 keygen with direct
      // JWK output, so this can populate publicJwk/privateJwk for real
      // (no hex workaround needed, unlike ML-DSA-65 above).
      const { publicKey, privateKey } = nc.generateKeyPairSync('ed448', {
        publicKeyEncoding:  { format: 'jwk' },
        privateKeyEncoding: { format: 'jwk' },
      });
      return {
        publicKey,
        privateKey,
        publicJwk:  publicKey,
        privateJwk: privateKey,
      };
    }

    const pair = await _crypto.subtle.generateKey(spec.keygenAlgo, true, ['sign', 'verify']);
    const [publicJwk, privateJwk] = await Promise.all([
      _crypto.subtle.exportKey('jwk', pair.publicKey),
      _crypto.subtle.exportKey('jwk', pair.privateKey),
    ]);
    return { publicKey: pair.publicKey, privateKey: pair.privateKey, publicJwk, privateJwk };
  }


  // ─── Signing & verification ─────────────────────────────────────────────────

  async function signPackage(pkg, privateKey, options = {}) {
    const method = options.method || getSigningMethod(pkg) || DEFAULT_SIGNING_METHOD;
    const spec = SIGNING_METHODS[method];
    if (!spec) throw new Error(`Unsupported signing method: ${method}`);

    if (method === 'custom') {
      const payload = _signingPayload(pkg);
      const signature = typeof privateKey === 'function'
        ? await privateKey(payload)
        : String(privateKey);
      return signature;
    }

    if (method === 'ed25519') {
      const signing = _getPackageSigning();
      if (!signing) throw new Error('Shared package-signing module is unavailable');
      const cryptoKey = await _toCryptoKey(privateKey, 'sign', method);
      return signing.signEd25519WebCrypto(pkg, cryptoKey, _crypto.subtle);
    }

    if (method === 'ml-dsa-65') {
      const npq = _getNoblePostQuantum();
      if (!npq) throw new Error('@noble/post-quantum is not available — install it to use ML-DSA-65');
      // ml_dsa65.sign(msg, secretKey) is a plain function returning a raw
      // Uint8Array signature — no signingKey.sign(...) method, no .toHex().
      const secretKeyBytes = await _toCryptoKey(privateKey, 'sign', method);
      const payload = new TextEncoder().encode(_signingPayload(pkg));
      const sig = npq.ml_dsa65.sign(payload, secretKeyBytes);
      return Array.from(sig).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    if (method === 'ed448') {
      const nc = _getNodeCrypto();
      if (!nc) throw new Error('Ed448 requires Node crypto (available in NW.js), which is not present in this environment');
      // EdDSA (Ed448/Ed25519) uses one-shot sign with algorithm=null —
      // there's no separate digest step, unlike ECDSA/RSA above.
      const keyObj = await _toCryptoKey(privateKey, 'sign', method);
      const payload = Buffer.from(_signingPayload(pkg), 'utf8');
      const sig = nc.sign(null, payload, keyObj);
      return sig.toString('hex');
    }

    const payload = new TextEncoder().encode(_signingPayload(pkg));
    const cryptoKey = await _toCryptoKey(privateKey, 'sign', method);
    const sig = await _crypto.subtle.sign(spec.algo, cryptoKey, payload);
    // Documented format: base64url (see _signatureCandidates).
    return _bytesToBase64Url(new Uint8Array(sig));
  }

  async function verifyPackage(pkg, publicKey, method) {
    if (!pkg || !pkg.signature) return false;
    const m = method || getSigningMethod(pkg) || DEFAULT_SIGNING_METHOD;
    const spec = SIGNING_METHODS[m];
    if (!spec) return false;

    if (m === 'custom') {
      try {
        const payload = _signingPayload(pkg);
        return typeof publicKey === 'function' ? await publicKey(pkg.signature, payload) : false;
      } catch (_) { return false; }
    }

    if (m === 'ed25519') {
      try {
        const signing = _getPackageSigning();
        if (!signing) return false;
        const cryptoKey = await _toCryptoKey(publicKey, 'verify', m);
        return signing.verifyEd25519WebCrypto(pkg, pkg.signature, cryptoKey, _crypto.subtle);
      } catch (_) {
        return false;
      }
    }

    if (m === 'ml-dsa-65') {
      try {
        const npq = _getNoblePostQuantum();
        if (!npq) return false;
        // ml_dsa65.verify(sig, msg, publicKey) is a plain function taking
        // raw byte arrays — no Signature.fromHex or verifyKey.verify(...)
        // method (those don't exist on the real API).
        const publicKeyBytes = await _toCryptoKey(publicKey, 'verify', m);
        const payload = new TextEncoder().encode(_signingPayload(pkg));
        const sigMatch = pkg.signature.match(/.{2}/g);
        if (!sigMatch) return false;
        const sigBytes = new Uint8Array(sigMatch.map(b => parseInt(b, 16)));
        return npq.ml_dsa65.verify(sigBytes, payload, publicKeyBytes);
      } catch (_) { return false; }
    }

    if (m === 'ed448') {
      try {
        const nc = _getNodeCrypto();
        if (!nc) return false;
        const keyObj = await _toCryptoKey(publicKey, 'verify', m);
        const payload = Buffer.from(_signingPayload(pkg), 'utf8');
        const sigMatch = pkg.signature.match(/.{2}/g);
        if (!sigMatch) return false;
        const sigBytes = Buffer.from(sigMatch.map(b => parseInt(b, 16)));
        return nc.verify(null, payload, keyObj, sigBytes);
      } catch (_) { return false; }
    }

    try {
      const payload = new TextEncoder().encode(_signingPayload(pkg));
      const cryptoKey = await _toCryptoKey(publicKey, 'verify', m);
      // Accept the documented base64url form AND the hex form historical
      // builds emitted — see _signatureCandidates.
      for (const sigBytes of _signatureCandidates(pkg.signature)) {
        try {
          if (await _crypto.subtle.verify(spec.algo, cryptoKey, sigBytes, payload)) return true;
        } catch (_) { /* wrong length/encoding for this key — next candidate */ }
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  // ─── Method readers ─────────────────────────────────────────────────────────

  function getSigningMethod(pkg) {
    if (!pkg || !pkg.signing) return null;
    const m = pkg.signing.method;
    return SIGNING_METHODS[m] ? m : null;
  }

  function getIntegrityMethod(pkg) {
    if (!pkg || !pkg.integrity) return null;
    const m = pkg.integrity.method;
    return INTEGRITY_METHODS[m] ? m : null;
  }

  function listSigningMethods() {
    return Object.entries(SIGNING_METHODS).map(([id, spec]) => ({ id, label: spec.label, experimental: !!spec.experimental }));
  }

  function listIntegrityMethods() {
    return Object.entries(INTEGRITY_METHODS).map(([id, spec]) => ({ id, label: spec.label }));
  }

const g = (typeof window !== 'undefined' ? window : globalThis);
g.AppPackage = AppPackage;
g.AppPackageKit = {
  AppPackage,
  NOVAAPP_FORMAT_VERSION,
  _crypto,
  SIGNING_METHODS,
  INTEGRITY_METHODS,
  DEFAULT_SIGNING_METHOD,
  DEFAULT_INTEGRITY_METHOD,
  _getNodeCrypto,
  _getNobleHashes,
  _getNoblePostQuantum,
  _getPackageSigning,
  _getNxf,
  _getLibraryPackage,
  _signingPayload,
  _bytesToBase64Url,
  _signatureCandidates,
  _toCryptoKey,
  signPackage,
  verifyPackage,
  getSigningMethod,
  getIntegrityMethod,
};

// --- Facade attachment (implementation moved from app-package.js) ---------
AppPackage.generateSigningKeyPair = generateSigningKeyPair;
AppPackage.signPackage = signPackage;
AppPackage.verifyPackage = verifyPackage;
AppPackage.getSigningMethod = getSigningMethod;
AppPackage.getIntegrityMethod = getIntegrityMethod;
AppPackage.listSigningMethods = listSigningMethods;
AppPackage.listIntegrityMethods = listIntegrityMethods;
AppPackage.SIGNING_METHODS = SIGNING_METHODS;
AppPackage.INTEGRITY_METHODS = INTEGRITY_METHODS;
AppPackage.DEFAULT_SIGNING_METHOD = DEFAULT_SIGNING_METHOD;
AppPackage.DEFAULT_INTEGRITY_METHOD = DEFAULT_INTEGRITY_METHOD;
AppPackage.NOVAAPP_FORMAT_VERSION = NOVAAPP_FORMAT_VERSION;

export {
  AppPackage, NOVAAPP_FORMAT_VERSION,
  SIGNING_METHODS, INTEGRITY_METHODS,
  DEFAULT_SIGNING_METHOD, DEFAULT_INTEGRITY_METHOD,
  generateSigningKeyPair, signPackage, verifyPackage,
  getSigningMethod, getIntegrityMethod, listSigningMethods, listIntegrityMethods,
};
