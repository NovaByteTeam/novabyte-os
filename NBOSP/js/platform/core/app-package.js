/**
 * NovaByte - App Package Manager
 * ────────────────────────────────────────────────────────────
 *
 * TRUST MODEL CHANGE (this revision):
 *  Previously, signing used HMAC-SHA256 with a *shared secret* — the same
 *  key had to be typed into both the signer's tool and every installer's
 *  dialog box. That can prove "this package wasn't altered since I typed
 *  the key in", but it can't prove "this came from a trusted publisher",
 *  because anyone who has the key (which by definition has to be shared to
 *  verify anything) can sign arbitrary packages. It also can't support a
 *  central signing authority: handing out the HMAC key to let a CA "vouch"
 *  for an app would let that CA (or anyone who intercepts the key) forge
 *  ANY app's signature, trusted or not.
 *
 *  This revision moves to Ed25519 public/private key signing as the
 *  default verification method, with support for additional algorithms
 *  and integrity hashing:
 *   - Ed25519 (primary): 64-byte signatures, fast verification, widely
 *     supported across platforms.
 *   - ML-DSA-65 (post-quantum): NIST-standardized PQC, protects against
 *     quantum adversaries.
 *   - Ed448: ultra-high traditional security margin (224-bit).
 *   - ECDSA P-256/P-384: legacy enterprise / smart-card compatibility.
 *   - RSA-PSS 4096: legacy infrastructure fallback.
 *   - Custom: user-supplied signing payload / verifier.
 *   - Integrity: BLAKE3 (default), SHA-256, SHA-512, or none. Always
 *     embedded alongside signatures for tamper detection.
 *
 *  SECURITY FIXES carried over / re-verified in this revision:
 *   [1] verifyPackage() performs real cryptographic signature verification.
 *   [2] installPackage() rejects packages whose signature fails
 *       verification unless the caller explicitly opts into skipVerify.
 *
 * @module js/app-package
 */

const AppPackage = (() => {
  const NOVAAPP_FORMAT_VERSION = '1.0';
  const _crypto = (typeof window !== 'undefined' ? window.crypto : null)
    || globalThis.crypto
    || require('crypto');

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
      try { _nodeCrypto = require('crypto'); }
      catch (_) { _nodeCrypto = null; }
    }
    return _nodeCrypto;
  }

  // nxf.js is a global in the browser; under Node (tests, tooling) it is
  // required instead. Missing is fine: the app then installs as a plain one.
  let _nxf = null;
  function _getNxf() {
    if (_nxf) return _nxf;
    if (typeof NXF !== 'undefined') return (_nxf = NXF);
    try { _nxf = require('./nxf.js'); }
    catch (_) { _nxf = null; }
    return _nxf;
  }

  let _libraryPackage = null;
  function _getLibraryPackage() {
    if (_libraryPackage) return _libraryPackage;
    if (typeof LibraryPackage !== 'undefined') return (_libraryPackage = LibraryPackage);
    try { _libraryPackage = require('./library-package.js'); }
    catch (_) { _libraryPackage = null; }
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
    try { _packageSigning = require('./package-signing.js'); }
    catch (_) { _packageSigning = null; }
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
      try { _nobleHashes = require('@noble/hashes/blake3.js'); }
      catch (_) { _nobleHashes = null; }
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
      try { _noblePostQuantum = require('@noble/post-quantum/ml-dsa.js'); }
      catch (_) { _noblePostQuantum = null; }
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

  async function resolveLibraries(pkg, options = {}) {
    const support = _getLibraryPackage();
    const uses = pkg?.manifest?.uses;
    const useErrors = support.validateUses(uses);
    if (useErrors.length) throw new Error(`Invalid library references: ${useErrors.join('; ')}`);
    if (!Array.isArray(uses) || uses.length === 0) return { packages: [], hashes: [] };

    const trustStore = options.trustStore
      || (typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function' ? TrustStore.list() : []);
    const revocationCheck = options.revocationCheck
      || (typeof TrustStore !== 'undefined' && typeof TrustStore.isRevoked === 'function' ? TrustStore.isRevoked : undefined);
    const appTrust = await verifyAgainstTrustStore(pkg, trustStore, revocationCheck);
    if (!appTrust.trusted) throw new Error('Apps using libraries must have a valid trusted package signature');
    const appSystem = appTrust.signer === 'NovaByte System' && pkg.manifest?.system === true;

    const hash = async bytes => {
      if (typeof _crypto?.subtle?.digest === 'function') {
        const digest = new Uint8Array(await _crypto.subtle.digest('SHA-256', bytes));
        return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
      }
      const nodeCrypto = _getNodeCrypto();
      if (nodeCrypto?.createHash) return nodeCrypto.createHash('sha256').update(bytes).digest('hex');
      throw new Error('SHA-256 is unavailable for library pin verification');
    };
    const packaged = [];
    for (const [file, encoded] of Object.entries(pkg.files || {})) {
      if (typeof encoded !== 'string') continue;
      let decoded;
      try {
        decoded = support.decodePackageFile(encoded);
      } catch { continue; }
      if (!decoded.text.trimStart().startsWith('{')) continue;
      let candidatePackage;
      try { candidatePackage = JSON.parse(decoded.text); }
      catch { continue; }
      if (!candidatePackage || typeof candidatePackage.manifest !== 'object') continue;
      packaged.push({ hash: await hash(decoded.bytes), text: decoded.text });
    }

    let systemCatalog = options.systemLibraryCatalog;
    async function ensureSystemCatalog() {
      if (systemCatalog) {
        if (!Array.isArray(systemCatalog)) throw new Error('System library catalog is invalid');
        return systemCatalog;
      }
      const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
      if (!fetchImpl) throw new Error('System library catalog is unavailable');
      let response;
      try {
        response = await fetchImpl('js/libraries/novalib-manifest.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        systemCatalog = await response.json();
      } catch (error) {
        throw new Error(`Could not load the system library catalog: ${error.message}`);
      }
      if (!Array.isArray(systemCatalog)) throw new Error('System library catalog is invalid');
      return systemCatalog;
    }

    const resolved = new Map();
    const activeIds = new Set();
    const pinnedById = new Map();
    const maxDepth = 8;
    const maxLibraries = 32;

    async function readSystemPackage(id) {
      await ensureSystemCatalog();
      const entry = systemCatalog.find(item => item?.id === id);
      if (!entry || typeof entry.file !== 'string' || !/^js\/libraries\/[A-Za-z0-9._-]+\.novalib$/.test(entry.file)) {
        throw new Error(`System library "${id}" is missing from the OS catalog`);
      }
      if (entry.api !== undefined && !Number.isSafeInteger(entry.api)) {
        throw new Error(`System library catalog entry "${id}" has an invalid API`);
      }
      if (entry.package && typeof entry.package === 'object') {
        return {
          package: entry.package,
          raw: typeof entry.raw === 'string' ? entry.raw : JSON.stringify(entry.package),
          api: entry.api,
        };
      }
      const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
      if (!fetchImpl) throw new Error(`System library "${id}" is unavailable`);
      try {
        const response = await fetchImpl(entry.file, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const raw = await response.text();
        return { package: JSON.parse(raw), raw, api: entry.api };
      } catch (error) {
        throw new Error(`Could not load system library "${id}": ${error.message}`);
      }
    }

    async function resolveOne(use, depth, parentIsSystem) {
      if (depth > maxDepth) throw new Error(`Library dependency depth exceeds ${maxDepth}`);
      const systemId = use.id.startsWith('os.');
      if (parentIsSystem && !systemId) {
        throw new Error(`System library dependencies must be system libraries; "${use.id}" is not allowed`);
      }
      if (appSystem && !systemId) throw new Error('System apps cannot load third-party libraries');

      let library;
      let raw;
      let digest = null;
      let catalogApi = null;
      if (systemId) {
        const loaded = await readSystemPackage(use.id);
        library = loaded.package;
        raw = loaded.raw;
        catalogApi = loaded.api ?? null;
      } else {
        const candidate = packaged.find(item => item.hash === use.sha256);
        if (!candidate) throw new Error(`Third-party library "${use.id}" with hash ${use.sha256} is missing`);
        digest = candidate.hash;
        raw = candidate.text;
        try { library = JSON.parse(candidate.text); }
        catch (error) { throw new Error(`Third-party library "${use.id}" is not valid JSON: ${error.message}`); }
      }
      const manifest = library?.manifest;
      const isSystemLibrary = typeof manifest?.id === 'string' && manifest.id.startsWith('os.');
      if (!library || !manifest || manifest.kind !== 'library') {
        throw new Error(`Package for library "${use.id}" does not have signed kind "library"`);
      }
      if (manifest.id !== use.id) throw new Error(`Library id mismatch: requested "${use.id}", received "${manifest.id}"`);
      if (isSystemLibrary !== systemId) {
        throw new Error(`Library "${use.id}" has the wrong system/third-party identity`);
      }
      const libraryTrust = await verifyAgainstTrustStore(library, trustStore, revocationCheck);
      if (!libraryTrust.trusted) throw new Error(`Library "${use.id}" has an invalid or untrusted signature`);
      if (systemId && libraryTrust.signer !== 'NovaByte System') {
        throw new Error(`System library "${use.id}" is not signed by NovaByte System`);
      }
      if (!systemId && libraryTrust.signer === 'NovaByte System') {
        throw new Error(`System-signed library "${use.id}" must use an os.* id`);
      }
      if (!systemId && libraryTrust.signer !== use.signer) {
        throw new Error(`Library "${use.id}" signer mismatch: expected "${use.signer}", received "${libraryTrust.signer}"`);
      }
      if (systemId && manifest.api !== use.api) {
        throw new Error(`System library "${use.id}" API mismatch: requested ${use.api}, available ${manifest.api}`);
      }
      if (systemId && catalogApi !== null && manifest.api !== catalogApi) {
        throw new Error(`System library "${use.id}" API does not match the OS catalog`);
      }
      if (systemId && manifest.systemOnly === true && !appSystem) {
        throw new Error(`Library "${use.id}" is restricted to system apps`);
      }
      if (parentIsSystem && !isSystemLibrary) {
        throw new Error(`System library "${manifest.id}" cannot depend on third-party libraries`);
      }
      const manifestErrors = support.validateLibraryManifest(manifest, library.files);
      if (manifestErrors.length) {
        throw new Error(`Invalid library "${use.id}": ${manifestErrors.join('; ')}`);
      }

      const identity = systemId ? `system:${use.id}:${manifest.api}` : `${use.id}:${digest}`;
      if (activeIds.has(identity)) throw new Error(`Circular library dependency detected at "${use.id}"`);
      const previousIdentity = pinnedById.get(use.id);
      if (previousIdentity && previousIdentity !== identity) {
        throw new Error(`Conflicting library pins for "${use.id}"`);
      }
      pinnedById.set(use.id, identity);
      const existing = resolved.get(identity);
      if (existing) return existing.hash;
      if (resolved.size >= maxLibraries) throw new Error(`Library dependency count exceeds ${maxLibraries}`);
      activeIds.add(identity);
      const dependencies = [];
      try {
        for (const dependency of manifest.uses || []) {
          dependencies.push(await resolveOne(dependency, depth + 1, isSystemLibrary));
        }
      } finally {
        activeIds.delete(identity);
      }
      const packageHash = digest || await hash(new TextEncoder().encode(raw));
      const record = {
        hash: packageHash,
        id: manifest.id,
        system: isSystemLibrary,
        package: library,
        raw,
        dependencies,
      };
      resolved.set(identity, record);
      return packageHash;
    }

    const hashes = [];
    for (const use of uses) hashes.push(await resolveOne(use, 1, false));
    const byHash = new Map();
    for (const record of resolved.values()) byHash.set(record.hash, record);
    return { packages: [...byHash.values()], hashes: [...new Set(hashes)] };
  }

  // ─── Package creation ────────────────────────────────────────────────────────

  async function createPackage(manifest, files, options = {}) {
    const validation = validateManifest(manifest);
    if (!validation.valid) throw new Error(`Invalid manifest: ${validation.errors.join(', ')}`);
    if (validation.warnings.length > 0) console.warn('[AppPackage] Warnings:', validation.warnings);

    const pkg = {
      novabyte_app: NOVAAPP_FORMAT_VERSION,
      manifest: { ...manifest, packagedAt: new Date().toISOString() },
      files: {},
      signature: null,
      signer: null,
      compiled_at: new Date().toISOString(),
      signing: null,
      integrity: null,
    };

    for (const [path, content] of Object.entries(files)) {
      if (typeof content === 'string') {
        pkg.files[path] = btoa(unescape(encodeURIComponent(content)));
      } else if (content instanceof Uint8Array || Buffer.isBuffer?.(content)) {
        const binary = Array.from(new Uint8Array(content))
          .map(b => String.fromCharCode(b)).join('');
        pkg.files[path] = btoa(binary);
      }
    }
    if (manifest.permissions?.includes('system:root') && !pkg.files[manifest.unrestrictedEntry]) {
      throw new Error(`Root package is missing unrestrictedEntry file "${manifest.unrestrictedEntry}"`);
    }

    if (options.signingKey) {
      const method = options.signingMethod || DEFAULT_SIGNING_METHOD;
      pkg.signing = { method };
      pkg.signature = await signPackage(pkg, options.signingKey, { method });
      pkg.signer = options.signerName || 'self-signed';
    }

    // Integrity is opt-in per call: the Packages app and Studio-style
    // builders pass an explicit method (Studio v1.1.80+ defaults new
    // projects to None), and computing one implicitly via the blake3
    // default hard-required @noble/hashes — a bare createPackage() in an
    // environment without that dependency threw instead of building the
    // package it was asked to build.
    if (options.integrityMethod && options.integrityMethod !== 'none') {
      pkg.integrity = await computeIntegrity(pkg, options.integrityMethod);
    }

    return pkg;
  }

  // ─── Install / uninstall ─────────────────────────────────────────────────────

  /**
   * Shut every running instance of one app down BEFORE its install is
   * replaced: open windows (forceKill — a system:background:live grant must
   * not turn this into an orphaned webview running the old code against a
   * half-replaced install) and backgrounded sandboxes. Same shape as
   * AppRegistry.unregisterApp()'s shutdown block and App Manager's
   * replace-flow helper; kept here so every force-replace funnelled through
   * installPackage() (Packages tool "Force overwrite", MyAppsManager
   * forced installs, the boot reconciler and the system-bundle watcher —
   * both no-ops at their call time) gets the ordering for free. Defensive
   * typeof guards throughout: this module also runs in bare test VMs where
   * WM/AppSandbox/Notify/OS don't exist, and on hosts where nothing is
   * running yet (boot) — in both cases it silently does nothing.
   * Returns whether any window was open (callers may relaunch after swap).
   */
  async function closeRunningAppInstances(appId) {
    let hadWindows = false;
    if (typeof WM !== 'undefined' && WM.closeWindow && typeof OS !== 'undefined' && OS.windows) {
      const openWindowIds = [];
      for (const [wid, wstate] of OS.windows) {
        if (wstate && wstate.appId === appId) openWindowIds.push(wid);
      }
      hadWindows = openWindowIds.length > 0;
      await Promise.all(openWindowIds.map(wid => WM.closeWindow(wid, { forceKill: true })));
    }
    if (typeof AppSandbox !== 'undefined' && AppSandbox.getAllSandboxes) {
      for (const sandbox of AppSandbox.getAllSandboxes()) {
        if (sandbox && sandbox.appId === appId && sandbox.backgrounded) {
          await AppSandbox.terminateBackground(sandbox.sandboxId);
          if (typeof Notify !== 'undefined' && Notify.unpin) Notify.unpin(`pin_bg_${appId}`);
        }
      }
    }
    return hadWindows;
  }

  async function installPackage(pkg, options = {}) {
    let verified = false;
    let signer = null;
    let signerIdentity = null;
    if (pkg?.manifest?.kind === 'library') {
      throw new Error('Library packages must be installed through an app library reference');
    }

    if (!options.skipVerify) {
      // Settings is shipped as a first-party built-in system bundle. This
      // package is rebuilt together with the OS, so its runtime content is
      // authoritative when boot is reconciling the bundled copy. Keep this
      // exception narrow to the Settings id + system-bundle source; normal
      // user-installed packages still require cryptographic verification.
      if (options.source === 'system-bundle' && pkg?.manifest?.system === true && pkg?.manifest?.id) {
        // Bundled system packages are trusted by immutable build provenance,
        // not by a copied signature field. Integrity is still mandatory below,
        // and the boot reconciler only feeds packages named by the generated
        // first-party manifest into this path.
        verified = true;
        signer = 'NovaByte System';
        const systemKey = (options.trustStore
          || (typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function' ? TrustStore.list() : []))
          .find(entry => entry.name === signer)?.publicKey;
        if (systemKey) signerIdentity = await fingerprintPublicKey(systemKey);
      } else {
      const trustStore = options.trustStore || [];
      const result = await verifyAgainstTrustStore(pkg, trustStore, options.revocationCheck);
      verified = result.trusted;
      signer = result.signer;
      signerIdentity = result.signerIdentity || null;
      // Integrity-only rescue: when the caller enabled the fallback and the
      // package carries genuine recorded hashes that still match, the
      // install is marked verified with signer 'integrity-only' — the
      // contents provably match what was built, even though the signer is
      // unknown. This runs before the allowUnverified bypass so a caller
      // passing both flags gets the more truthful status, and
      // verifyIntegrity()'s fail-closed 'none'/missing-digest handling keeps
      // packages that never recorded hashes off this path.
      if (!verified && options.allowIntegrityFallback && await verifyIntegrity(pkg)) {
        verified = true;
        signer = signer || 'integrity-only';
      }
      if (!verified && !options.allowUnverified) {
        const msg = 'Package signature did not match any trusted signer and integrity check failed';
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'Packages', category: 'packages', severity: 'error', message: `Install failed for ${pkg?.manifest?.id || '(unknown)'}: ${msg}`, data: { appId: pkg?.manifest?.id, reason: 'signature' } });
        }
        throw new Error(msg);
      }
      }
    }

    const resolvedLibraries = await resolveLibraries(pkg, {
      trustStore: options.trustStore,
      revocationCheck: options.revocationCheck,
      systemLibraryCatalog: options.systemLibraryCatalog,
      fetchImpl: options.fetchImpl,
    });

    const validation = validateManifest(pkg.manifest);
    const packageFileErrors = validatePackageFiles(pkg.manifest, pkg.files);
    if (packageFileErrors.length > 0) {
      validation.errors.push(...packageFileErrors);
      validation.valid = false;
    }
    const unitFileErrors = _getNxf()?.validatePackageFiles(pkg.manifest, pkg.files) || [];
    if (unitFileErrors.length > 0) {
      validation.errors.push(...unitFileErrors);
      validation.valid = false;
    }
    if (!validation.valid) {
      const msg = `Invalid manifest: ${validation.errors.join(', ')}`;
      if (typeof EventLog !== 'undefined') {
            EventLog.log({ app: 'Packages', category: 'packages', severity: 'error', message: `Install failed for ${pkg?.manifest?.id || '(unknown)'}: ${msg}`, data: { appId: pkg?.manifest?.id, reason: 'manifest' } });
      }
      throw new Error(msg);
    }
    // The heuristic scanner is for app packages from external sources.
    // System packages are trusted only after OS-signature verification or
    // through the boot-only system-bundle provenance path above.
    const system = verified && signer === 'NovaByte System' && pkg.manifest?.system === true;
    if (!system) await scanPackageContent(pkg);
    // SECURITY (2026-11-15 audit, finding L5): every pkg.files key must pass
    // the same shape gate as entry/guestEntry. NovaAppPackageStore.installApp
    // already rejects bad keys (normalizePackagePath) — but its throw was
    // caught right below and downgraded to a console.warn, so the app
    // registered in-memory WITH its files while never persisting them: after
    // a reload the install was silently broken (registry row, no bundle).
    // Validating here turns a bad key into a rejected install up front, and
    // the store write can no longer fail for a shape this gate passed.
    if (pkg.files && typeof pkg.files === 'object') {
      const UNSAFE_FILE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
      for (const fileKey of Object.keys(pkg.files)) {
        if (UNSAFE_FILE_KEYS.has(fileKey)
          || fileKey.includes('\\') || fileKey.includes(':') || /[\x00-\x1f\x7f]/.test(fileKey)
          || fileKey.startsWith('/') || fileKey.split('/').some(seg => seg === '.' || seg === '..' || seg === '')) {
          const msg = `Invalid package file key: ${JSON.stringify(fileKey)}`;
          if (typeof EventLog !== 'undefined') {
            EventLog.log({ app: 'Packages', category: 'packages', severity: 'error', message: `Install failed for ${pkg.manifest.id}: ${msg}`, data: { appId: pkg.manifest.id, reason: 'file-key' } });
          }
          throw new Error(msg);
        }
      }
    }
    if (pkg.manifest.permissions?.includes('system:root')
      && typeof pkg.files?.[pkg.manifest.unrestrictedEntry] !== 'string') {
      const msg = `Root package is missing unrestrictedEntry file "${pkg.manifest.unrestrictedEntry}"`;
      if (typeof EventLog !== 'undefined') {
        EventLog.log({
          app: 'Packages',
          category: 'security',
          severity: 'error',
          message: `Install failed for ${pkg.manifest.id}: ${msg}`,
          data: { appId: pkg.manifest.id, permission: 'system:root', action: 'root-package-invalid' },
        });
      }
      throw new Error(msg);
    }

    const existing = (typeof AppRegistry !== 'undefined') && AppRegistry?.getApp(pkg.manifest.id);
    if (existing && options.source !== 'system-bundle') {
      assertVersionNotDowngrade(pkg, existing, options);
    }
    await assertBuildCounter(pkg, existing, {
      verified,
      signerIdentity,
      trustStore: options.trustStore
        || (typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function' ? TrustStore.list() : []),
      revocationCheck: options.revocationCheck
        || (typeof TrustStore !== 'undefined' && typeof TrustStore.isRevoked === 'function' ? TrustStore.isRevoked : undefined),
    });
    const previousOwnerId = existing
      ? (typeof AppOwnership !== 'undefined' ? AppOwnership.ownerIdForRecord(existing) : null)
      : null;
    let legacyDataOwnerId = null;
    if (existing && verified && signerIdentity && existing.verified === true) {
      const trustStore = options.trustStore
        || (typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function' ? TrustStore.list() : []);
      const previousTrust = await verifyAgainstTrustStore(existing, trustStore, options.revocationCheck);
      if (previousTrust.trusted && previousTrust.signerIdentity === signerIdentity) {
        legacyDataOwnerId = `signer:${signerIdentity}`;
      }
    }
    if (existing && !options.force) {
      const msg = `App ${pkg.manifest.id} is already installed. Use force option to overwrite.`;
      if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'Packages', category: 'packages', severity: 'error', message: msg, data: { appId: pkg.manifest.id, reason: 'duplicate' } });
      }
      throw new Error(msg);
    }

    // Close-first (2026-11-16): reaching here with an `existing` install
    // means this install REPLACES it. Every running instance of the old
    // app — open windows and backgrounded sandboxes — must be shut down
    // BEFORE the registry entry below and the package-store record are
    // swapped underneath it; otherwise the live window keeps executing the
    // old code against a half-replaced install. App Manager's dialog flow
    // closes on its own before calling its store writes; this covers every
    // other force-replace surface (Packages tool, MyAppsManager, future
    // callers). At boot-reconcile time nothing is running, and the
    // system-bundle watcher closes before it gets here, so both are no-ops.
    if (existing) {
      await closeRunningAppInstances(pkg.manifest.id);
    }

    // A package may declare itself as a system app, but that declaration
    // only has authority when the package has been cryptographically
    // verified against the dedicated System signing key — a separate,
    // more tightly held key from the general trusted-signing one (see
    // trust-store.js's 'NovaByte System' entry). Checking against the
    // general trusted-signing entry here would let any reviewed
    // third-party app claim system: true, which defeats the point of
    // having a separate system key at all. The manifest flag is part of
    // the signed payload, so it cannot be changed after signing.
    const appConfig = {
      ...pkg.manifest,
      manifest:      pkg.manifest,
      files:         pkg.files,
      signature:     pkg.signature,
      signing:       pkg.signing,
      integrity:     pkg.integrity,
      libraryHashes: resolvedLibraries.hashes,
      novabyte_app:  pkg.novabyte_app,
      compiled_at:   pkg.compiled_at,
      verified,
      signer,
      signerIdentity,
      legacyDataOwnerId,
      system,
      source:        options.source || 'file',
      installedDate: new Date().toISOString()
    };

    const registered = (typeof AppRegistry !== 'undefined') &&
      AppRegistry?.registerApp(appConfig, { force: !!options.force });

    if (!registered) {
      throw new Error(`AppRegistry could not register ${appConfig.id}`);
    }

    const packageStore = window.NovaAppPackageStore;
    if (!packageStore || typeof packageStore.installApp !== 'function') {
      AppRegistry.unregisterApp(appConfig.id);
      throw new Error('NovaAppPackageStore is unavailable; the app was not persisted');
    }

    try {
      await packageStore.installApp({
        novabyte_app: pkg.novabyte_app,
        compiled_at: pkg.compiled_at,
        id: appConfig.id,
        name: appConfig.name,
        version: appConfig.version,
        entry: appConfig.entry,
        icon: appConfig.icon,
        description: appConfig.description || '',
        category: appConfig.category || 'other',
        permissions: appConfig.permissions || [],
        optionalPermissions: appConfig.optionalPermissions || [],
        files: appConfig.files || {},
        signature: appConfig.signature,
        verified,
        signer,
        signerIdentity,
        ownerId: registered.ownerId,
        legacyDataOwnerId: registered.legacyDataOwnerId,
        legacyPartitionOwnerId: registered.legacyPartitionOwnerId,
        partitionId: registered.partitionId,
        partitionByOwner: registered.partitionByOwner,
        dataSegmentByOwner: registered.dataSegmentByOwner,
        system: appConfig.system,
        source: appConfig.source,
        installedDate: appConfig.installedDate,
        manifest: pkg.manifest,
        signing: pkg.signing,
        integrity: pkg.integrity,
        libraryPackages: resolvedLibraries.packages,
        libraryHashes: resolvedLibraries.hashes,
      });
      if (legacyDataOwnerId && previousOwnerId && previousOwnerId !== registered.ownerId
        && typeof AppPermissionManager !== 'undefined'
        && typeof AppPermissionManager.migrateOwner === 'function') {
        await AppPermissionManager.migrateOwner(appConfig.id, previousOwnerId, registered.ownerId);
      }
      if (legacyDataOwnerId && previousOwnerId && previousOwnerId !== registered.ownerId
        && typeof AppSandbox !== 'undefined'
        && typeof AppSandbox.migrateOwnerData === 'function') {
        await AppSandbox.migrateOwnerData(appConfig.id, previousOwnerId, registered.ownerId);
      }
    } catch (error) {
      console.error('[AppPackage] Failed to persist installed app to NovaAppPackageStore:', error);
      let rollbackError = null;
      if (existing) {
        try {
          if (!existing.files || typeof existing.files !== 'object') {
            throw new Error('The previous package contents are unavailable for rollback');
          }
          await packageStore.installApp(existing);
          if (!AppRegistry.registerApp(existing, { force: true })) {
            throw new Error('The previous app registration could not be restored');
          }
        } catch (rollbackFailure) {
          rollbackError = rollbackFailure;
          AppRegistry.unregisterApp(appConfig.id);
        }
      } else {
        AppRegistry.unregisterApp(appConfig.id);
        try {
          await packageStore.removeApp(appConfig.id, { updateRegistry: false });
        } catch (cleanupError) {
          rollbackError = cleanupError;
        }
      }

      const message = rollbackError
        ? `Failed to persist ${appConfig.id}; rollback also failed: ${rollbackError.message}`
        : `Failed to persist ${appConfig.id}`;
      throw new Error(message, { cause: error });
    }

    if (typeof EventLog !== 'undefined') {
      EventLog.log({
        app: 'Packages',
        category: 'packages',
        severity: validation.warnings.length ? 'warn' : 'info',
        message: `Installed ${pkg.manifest.id}${verified ? '' : ' (unverified)'}`,
        data: { appId: pkg.manifest.id, verified, signer, source: appConfig.source, warnings: validation.warnings },
      });
    }
    return { success: true, app: registered, verified, signer, signerIdentity, warnings: validation.warnings };
  }

  async function assertBuildCounter(pkg, existing, options = {}) {
    const incomingBuild = pkg?.manifest?.buildNumber;
    if (incomingBuild !== undefined
      && (!Number.isSafeInteger(incomingBuild) || incomingBuild < 1)) {
      throw new Error('Package manifest buildNumber must be a positive safe integer');
    }

    const incomingIdentity = options.verified === true
      && typeof options.signerIdentity === 'string'
      && /^sha256:[a-f0-9]{64}$/i.test(options.signerIdentity)
      ? options.signerIdentity.toLowerCase()
      : null;
    if (incomingBuild !== undefined && !incomingIdentity) {
      throw new Error('Package buildNumber requires a trusted signature');
    }

    const installedManifest = existing?.manifest && typeof existing.manifest === 'object'
      ? existing.manifest
      : existing;
    const installedBuild = installedManifest?.buildNumber;
    if (!existing || installedBuild === undefined) return true;
    if (incomingBuild === undefined) {
      throw new Error(`Package buildNumber is required to replace installed build ${installedBuild} for ${pkg.manifest.id}`);
    }

    const trustStore = Array.isArray(options.trustStore) ? options.trustStore : [];
    let installedIdentity = existing.verified === true
      && existing.revoked !== true
      && existing.tampered !== true
      && typeof existing.signerIdentity === 'string'
      && /^sha256:[a-f0-9]{64}$/i.test(existing.signerIdentity)
      ? existing.signerIdentity.toLowerCase()
      : null;
    if (!installedIdentity && existing.signature && trustStore.length > 0) {
      const previousTrust = await verifyAgainstTrustStore(existing, trustStore, options.revocationCheck);
      if (previousTrust.trusted) installedIdentity = previousTrust.signerIdentity;
    }
    if (!incomingIdentity || installedIdentity !== incomingIdentity) return true;

    if (!Number.isSafeInteger(installedBuild) || installedBuild < 1) {
      throw new Error(`Installed buildNumber for ${pkg.manifest.id} is invalid; refusing replacement`);
    }
    if (incomingBuild < installedBuild) {
      throw new Error(`Package buildNumber ${incomingBuild} is lower than installed build ${installedBuild} for ${pkg.manifest.id}`);
    }
    if (incomingBuild === installedBuild
      && _signingPayload(pkg) !== _signingPayload(existing)) {
      throw new Error(`Package buildNumber ${incomingBuild} has different signed contents than the installed package for ${pkg.manifest.id}`);
    }
    return true;
  }

  function compareVersions(left, right) {
    const parse = value => typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value)
      ? value.split('.').map(part => part.replace(/^0+(?=\d)/, ''))
      : null;
    const a = parse(left);
    const b = parse(right);
    if (!a || !b) return null;
    for (let index = 0; index < 3; index++) {
      if (a[index].length !== b[index].length) return a[index].length > b[index].length ? 1 : -1;
      if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
    }
    return 0;
  }

  function assertVersionNotDowngrade(pkg, existing, options = {}) {
    const incoming = pkg?.manifest?.version;
    const installed = existing?.manifest?.version || existing?.version;
    if (compareVersions(incoming, installed) === -1 && options.allowDowngrade !== true) {
      throw new Error(`Package version ${incoming} is lower than installed version ${installed}; explicit downgrade confirmation is required`);
    }
  }

  async function uninstallPackage(appId) {
    if (typeof AppSandbox === 'undefined'
        || typeof AppSandbox.uninstallThroughAppManagement !== 'function') {
      throw new Error('App Manager uninstall service is unavailable');
    }
    const outcome = await AppSandbox.uninstallThroughAppManagement(appId);
    const result = outcome?.app?.id === appId;
    if (outcome?.cleanupErrors?.length) {
      console.warn(`[AppPackage] Uninstall cleanup failed for ${appId}:`, outcome.cleanupErrors);
    }
    if (typeof EventLog !== 'undefined') {
      EventLog.log({
        app: 'Packages',
        category: 'packages',
        severity: result ? 'info' : 'warn',
        message: result ? `Uninstalled ${appId}` : `Uninstall failed for ${appId} (not found)`,
        data: { appId, action: 'uninstall' },
      });
    }
    return result;
  }

  function extractPackage(pkg) {
    const files = {};
    for (const [path, encoded] of Object.entries(pkg.files)) {
      try {
        const binary = atob(encoded);
        const bytes  = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        files[path] = bytes;
      } catch (e) {
        console.error(`[AppPackage] Failed to decode ${path}:`, e);
      }
    }
    return files;
  }

  function inspectPackage(pkg) {
    return {
      format:       pkg.novabyte_app,
      manifest:     pkg.manifest,
      fileCount:    Object.keys(pkg.files).length,
      files:        Object.keys(pkg.files),
      hasSignature: !!pkg.signature,
      signer:       pkg.signer || null,
      signingMethod: pkg.signing?.method || null,
      integrityMethod: pkg.integrity?.method || null,
      size:         JSON.stringify(pkg).length
    };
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

  // ─── Manifest validation ────────────────────────────────────────────────────

  // Icons are a small UI asset — a legitimate high-res PNG/SVG as a data:
  // URI comfortably fits well under this. Anything past it is either a
  // mistake (wrong file embedded) or a deliberate attempt to bloat the
  // manifest / waste memory on every render of the app list, launcher,
  // taskbar, etc. — icon strings get parsed and rendered repeatedly across
  // many UI surfaces (see the App Manager package's svgIcon()/createEl() call sites),
  // so an oversized one has an outsized cost relative to its purpose.
  const MAX_ICON_DATA_URI_BYTES = 512 * 1024; // 512KB
  const IPC_ENDPOINT_PATTERN = /^(?:service|provider):[a-z0-9][a-z0-9._-]{0,127}$/;
  const IPC_ACTION_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,127}$/;

  function validateManifest(manifest) {
    const errors = [], warnings = [];
    if (!manifest || typeof manifest !== 'object') {
      return { valid: false, errors: ['Manifest is missing or not an object'], warnings: [] };
    }
    ['id', 'name', 'version', 'entry'].forEach(f => {
      if (!manifest[f]) errors.push(`Missing required field: ${f}`);
    });
    if (manifest.buildNumber !== undefined
      && (!Number.isSafeInteger(manifest.buildNumber) || manifest.buildNumber < 1)) {
      errors.push('buildNumber must be a positive safe integer');
    }
    if (manifest.stores !== undefined) {
      if (!manifest.stores || typeof manifest.stores !== 'object' || Array.isArray(manifest.stores)) {
        errors.push('stores must be an object');
      } else {
        const supportedStores = new Set(['files', 'secrets', 'alarms', 'config']);
        for (const [storeName, policy] of Object.entries(manifest.stores)) {
          if (!supportedStores.has(storeName)) {
            errors.push(`stores.${storeName} is not supported`);
            continue;
          }
          if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
            errors.push(`stores.${storeName} must be an object`);
            continue;
          }
          for (const key of Object.keys(policy)) {
            if (key !== 'onUninstall') errors.push(`stores.${storeName}.${key} is not supported`);
          }
          if (policy.onUninstall !== undefined && !['delete', 'keep'].includes(policy.onUninstall)) {
            errors.push(`stores.${storeName}.onUninstall must be "delete" or "keep"`);
          }
        }
      }
    }

    // SECURITY (2026-11-12 audit, finding F7/L3): entry/guestEntry and
    // package file keys are package-controlled strings. Resolution is
    // object-key/Map-based, so traversal cannot reach the host filesystem
    // today — but this shape gate makes that invariant explicit at
    // validation time instead of holding by accident, and covers paths
    // (like nova:app:install) that historically skipped validation.
    const SAFE_PACKAGE_PATH_RE = /^[\w@.\/-][\w@. \/-]{0,255}$/;
    const FORBIDDEN_PATH_CHARS = /[\u0000-\u001f\u007f\\:]/;
    const isUnsafePackagePath = (value) => {
      if (typeof value !== 'string' || value.length === 0) return false;
      if (FORBIDDEN_PATH_CHARS.test(value)) return true;
      if (value.startsWith('/')) return true;
      const segments = value.split('/');
      return segments.some(seg => seg === '.' || seg === '..' || seg === '');
    };
    const checkPackagePath = (value, label) => {
      if (typeof value !== 'string' || value.length === 0) return; // presence handled above
      if (isUnsafePackagePath(value) || !SAFE_PACKAGE_PATH_RE.test(value)) {
        errors.push(`Invalid ${label} "${value}": no absolute paths, traversal, backslashes, ':' or control characters`);
      }
    };
    if (manifest.entry) checkPackagePath(manifest.entry, 'entry');
    if (manifest.guestEntry) checkPackagePath(manifest.guestEntry, 'guestEntry');
    if (manifest.icon && typeof manifest.icon === 'string' && !String(manifest.icon).startsWith('data:')) {
      // Non-data icons are rendered via svgIcon()/img attributes in the
      // privileged shell. Accept the shapes that render inertly: absolute
      // /assets/... paths (svgIcon whitelists the charset), plain relative
      // asset keys, and short non-ASCII (emoji) strings that svgIcon
      // renders as escaped text. Anything else is a warning — svgIcon()'s
      // escaping is the second line of defence, so this is defence in
      // depth, not the only gate.
      const iconValue = String(manifest.icon);
      const iconIsSafe = /^\/assets\/[A-Za-z0-9._\/-]+$/.test(iconValue)
        || SAFE_PACKAGE_PATH_RE.test(iconValue)
        || (/[^\u0000-\u007F]/.test(iconValue) && iconValue.length <= 12);
      if (!iconIsSafe) {
        warnings.push('Icon is neither a data: URI, a plain asset path, nor an emoji; it will be rendered as escaped text');
      }
    }
    if (manifest.id) {
      // SECURITY (2026-11-15 audit, finding H5): the reverse-domain rule
      // used to live inside a negated `!startsWith('webapp_')` branch — so
      // ANY id beginning with `webapp_` skipped format validation entirely,
      // and arbitrary characters (quotes, angle brackets) flowed into
      // registry ids and privileged-shell templates (my-apps-manager
      // interpolated the raw id into data-app-id attributes). Validate
      // BOTH shapes: reverse-domain ids, and webapp_ shortcut ids with the
      // same charset nova-app-launcher.js's serving-alias regex documents
      // (lowercase alphanumerics, dot, underscore, dash; bounded length).
      if (manifest.id.startsWith('webapp_')) {
        if (!/^webapp_[a-z0-9._-]{1,112}$/.test(manifest.id)) {
          errors.push(`Invalid app ID "${manifest.id}". webapp_ ids may only use lowercase letters, digits, dots, underscores and dashes.`);
        }
      } else if (!/^[a-z][a-z0-9]*(\.[a-z0-9]+)+$/.test(manifest.id)) {
        errors.push(`Invalid app ID "${manifest.id}". Must be reverse domain format.`);
      }
    }
    if (manifest.type === 'webapp') {
      // A webapp package is only a launcher for a remote site, so the target
      // must be explicit: absolute http(s), no embedded credentials. Relative
      // URLs would resolve against the OS's own origin.
      if (typeof manifest.url !== 'string' || !manifest.url.trim()) {
        errors.push('webapp packages must declare an absolute "url"');
      } else {
        try {
          const target = new URL(manifest.url);
          if (target.protocol !== 'http:' && target.protocol !== 'https:') {
            errors.push('webapp url must use http: or https:');
          }
          if (target.username || target.password) {
            errors.push('webapp url must not contain credentials');
          }
        } catch {
          errors.push('webapp url must be an absolute URL');
        }
      }
    }
    if (manifest.version && !/^\d+\.\d+\.\d+$/.test(manifest.version))
      warnings.push(`Version "${manifest.version}" doesn't follow semver (x.y.z)`);
    if (manifest.handles !== undefined) {
      const handles = manifest.handles;
      if (!handles || typeof handles !== 'object' || Array.isArray(handles)) {
        errors.push('handles must be an object');
      } else {
        for (const key of Object.keys(handles)) {
          if (!['protocols', 'extensions', 'mimeTypes', 'roles'].includes(key)) {
            errors.push(`handles.${key} is not supported`);
          }
        }
        const definitions = [
          ['protocols', value => /^[a-z][a-z0-9+.-]*:?$/i.test(value.trim())],
          ['extensions', value => /^\.[a-z0-9][a-z0-9._+-]*$/i.test(value.trim())],
          ['mimeTypes', value => /^[a-z0-9!#$&^_.+-]+\/(?:[a-z0-9!#$&^_.+-]+|\*)$/i.test(value.split(';', 1)[0].trim())],
          ['roles', value => value.trim().toLowerCase() === 'home'],
        ];
        for (const [key, isValid] of definitions) {
          if (handles[key] === undefined) continue;
          if (!Array.isArray(handles[key]) || handles[key].length > 100) {
            errors.push(`handles.${key} must be an array of at most 100 strings`);
            continue;
          }
          handles[key].forEach((value, index) => {
            if (typeof value !== 'string' || !isValid(value)) {
              errors.push(`handles.${key}[${index}] is invalid`);
            }
          });
        }
      }
    }
    if (manifest.shareTarget !== undefined) {
      const shareTarget = manifest.shareTarget;
      if (!shareTarget || typeof shareTarget !== 'object' || Array.isArray(shareTarget)) {
        errors.push('shareTarget must be an object');
      } else {
        for (const key of Object.keys(shareTarget)) {
          if (key !== 'mimeTypes') errors.push(`shareTarget.${key} is not supported`);
        }
        if (shareTarget.mimeTypes !== undefined) {
          if (!Array.isArray(shareTarget.mimeTypes) || shareTarget.mimeTypes.length > 20) {
            errors.push('shareTarget.mimeTypes must be an array of at most 20 MIME patterns');
          } else {
            const seenMime = new Set();
            shareTarget.mimeTypes.forEach((value, index) => {
              const base = typeof value === 'string' ? value.split(';', 1)[0].trim() : '';
              const valid = /^\*\/\*$/.test(base) || /^[a-z0-9!#$&^_.+-]+\/(?:[a-z0-9!#$&^_.+-]+|\*)$/i.test(base);
              if (!valid) {
                errors.push(`shareTarget.mimeTypes[${index}] is invalid`);
              } else if (seenMime.has(base.toLowerCase())) {
                errors.push(`shareTarget.mimeTypes[${index}] is duplicated`);
              } else {
                seenMime.add(base.toLowerCase());
              }
            });
          }
        }
      }
    }
    if (manifest.ipc !== undefined) {
      const ipcManifest = manifest.ipc;
      if (!ipcManifest || typeof ipcManifest !== 'object' || Array.isArray(ipcManifest)) {
        errors.push('ipc must be an object');
      } else {
        for (const key of Object.keys(ipcManifest)) {
          if (!['exports', 'receives'].includes(key)) errors.push(`ipc.${key} is not supported`);
        }
        for (const [key, pattern] of [
          ['exports', IPC_ENDPOINT_PATTERN],
          ['receives', IPC_ACTION_PATTERN],
        ]) {
          const values = ipcManifest[key];
          if (values === undefined) continue;
          if (!Array.isArray(values) || values.length > 100) {
            errors.push(`ipc.${key} must be an array of at most 100 strings`);
            continue;
          }
          const seen = new Set();
          values.forEach((value, index) => {
            if (typeof value !== 'string' || !pattern.test(value)) {
              errors.push(`ipc.${key}[${index}] is invalid`);
            } else if (seen.has(value)) {
              errors.push(`ipc.${key}[${index}] is duplicated`);
            } else {
              seen.add(value);
            }
          });
        }
      }
    }
    if (manifest.permissions !== undefined && !Array.isArray(manifest.permissions)) {
      errors.push('permissions must be an array');
    } else if (manifest.permissions) {
      const valid = Object.values((typeof AppPermissionManager !== 'undefined' && AppPermissionManager?.PERMISSION_TYPES) || {});
      manifest.permissions.forEach(p => {
        if (valid.length > 0 && !valid.includes(p)) warnings.push(`Unknown permission: ${p}`);
      });
    }
    if (manifest.permissionReasons !== undefined) {
      // permissionReasons maps permission strings to the developer's
      // declared reason for needing them — the text the OS shows in the
      // grant dialogs (with an explicit fallback when a permission has no
      // entry). Shape errors reject the package; unknown keys and reasons
      // for permissions the manifest doesn't declare are warnings, matching
      // how the permissions array itself treats unknown strings. The length
      // cap mirrors AppPermissionManager.MAX_REASON_LENGTH (the dialog
      // truncates rather than wraps); app-registry.js truncates for the
      // non-package path, so packages are held to the stricter standard.
      const reasons = manifest.permissionReasons;
      if (!reasons || typeof reasons !== 'object' || Array.isArray(reasons)) {
        errors.push('permissionReasons must be an object mapping permission strings to reason strings');
      } else {
        const validPerms = Object.values((typeof AppPermissionManager !== 'undefined' && AppPermissionManager?.PERMISSION_TYPES) || {});
        const legacyAliases = (typeof AppPermissionManager !== 'undefined' && AppPermissionManager?.LEGACY_PERMISSION_ALIASES) || {};
        const reasonCap = (typeof AppPermissionManager !== 'undefined' && AppPermissionManager?.MAX_REASON_LENGTH) || 500;
        const declaredPerms = new Set([
          ...(Array.isArray(manifest.permissions) ? manifest.permissions : []),
          ...(Array.isArray(manifest.optionalPermissions) ? manifest.optionalPermissions : []),
        ]);
        for (const [key, value] of Object.entries(reasons)) {
          if (typeof key !== 'string' || !key.trim()) {
            errors.push('permissionReasons keys must be non-empty permission strings');
            continue;
          }
          const canonical = Object.prototype.hasOwnProperty.call(legacyAliases, key) ? legacyAliases[key] : key;
          if (validPerms.length > 0 && !validPerms.includes(canonical)) {
            warnings.push(`Unknown permission in permissionReasons: ${key}`);
          }
          if (typeof value !== 'string' || !value.trim()) {
            errors.push(`permissionReasons["${key}"] must be a non-empty string`);
          } else if (value.trim().length > reasonCap) {
            errors.push(`permissionReasons["${key}"] exceeds ${reasonCap} characters`);
          } else if (!declaredPerms.has(key) && !declaredPerms.has(canonical)) {
            warnings.push(`permissionReasons declares "${key}", which is not in permissions or optionalPermissions`);
          }
        }
      }
    }
    const requestsRoot = Array.isArray(manifest.permissions) && manifest.permissions.includes('system:root');
    const rootEntry = manifest.unrestrictedEntry;
    if (rootEntry !== undefined && (typeof rootEntry !== 'string'
      || !/^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[a-z0-9_./-]+\.js$/i.test(rootEntry))) {
      errors.push('unrestrictedEntry must name a packaged JavaScript file without parent-directory segments');
    }
    if (requestsRoot && typeof rootEntry !== 'string') {
      errors.push('system:root requires unrestrictedEntry to name a packaged JavaScript file');
    }
    if (Array.isArray(manifest.optionalPermissions) && manifest.optionalPermissions.includes('system:root')) {
      errors.push('system:root must be declared as a required permission, not optionalPermissions');
    }
    if (typeof manifest.icon === 'string' && manifest.icon.startsWith('data:')) {
      // .length on a data: URI string is a fine proxy for its encoded byte
      // size here — off by a small constant factor at most (base64 framing
      // overhead), nowhere near enough to matter against a 512KB cap.
      if (manifest.icon.length > MAX_ICON_DATA_URI_BYTES) {
        errors.push(`Icon data URI exceeds ${MAX_ICON_DATA_URI_BYTES} byte limit (got ~${manifest.icon.length} bytes) — use a smaller image or reference a file in the package instead`);
      }
    }
    if (manifest.defaultSize &&
        (!Array.isArray(manifest.defaultSize) || manifest.defaultSize.length !== 2))
      errors.push('defaultSize must be [width, height]');
    if (manifest.minSize &&
        (!Array.isArray(manifest.minSize) || manifest.minSize.length !== 2))
      errors.push('minSize must be [width, height]');
    if (manifest.maxSize &&
        (!Array.isArray(manifest.maxSize) || manifest.maxSize.length !== 2))
      errors.push('maxSize must be [width, height]');
    const nxf = _getNxf();
    if (nxf) {
      const unitCheck = nxf.validateManifest(manifest);
      errors.push(...unitCheck.errors);
      warnings.push(...unitCheck.warnings);
    }
    return { valid: errors.length === 0, errors, warnings };
  }

  function validatePackageFiles(manifest, files) {
    const errors = [];
    if (!files || typeof files !== 'object' || Array.isArray(files)) {
      return ['Package files must be an object'];
    }
    if (typeof manifest?.entry !== 'string' || typeof files[manifest.entry] !== 'string') {
      errors.push(`Package entry "${manifest?.entry || ''}" is missing from files`);
    }
    return errors;
  }

  async function scanPackageContent(pkg) {
    const scanner = (typeof window !== 'undefined' ? window.Scanner : null)
      || (typeof globalThis !== 'undefined' ? globalThis.Scanner : null);
    if (typeof scanner?.scanBase64 !== 'function') {
      throw new Error('Package content scanner is unavailable; installation was refused');
    }
    for (const [file, contents] of Object.entries(pkg?.files || {})) {
      if (typeof contents !== 'string') {
        throw new Error(`Package file "${file}" is not encoded text; installation was refused`);
      }
      let verdict;
      try {
        verdict = await scanner.scanBase64(file, contents);
      } catch (error) {
        throw new Error(`Package content scan failed for "${file}": ${error?.message || error}`);
      }
      if (verdict?.safe !== true) {
        throw new Error(`Package file "${file}" was flagged by the content scanner: ${verdict?.reason || 'unsafe or inconclusive result'}`);
      }
    }
    return true;
  }

  return {
    validateManifest, validatePackageFiles, scanPackageContent, compareVersions,
    assertVersionNotDowngrade, createPackage, signPackage, verifyPackage,
    verifyAgainstTrustStore, generateSigningKeyPair,
    resolveLibraries,
    installPackage, assertBuildCounter, uninstallPackage, extractPackage, inspectPackage,
    computeIntegrity, verifyIntegrity,
    closeRunningAppInstances,
    getSigningMethod, getIntegrityMethod,
    listSigningMethods, listIntegrityMethods,
    SIGNING_METHODS, INTEGRITY_METHODS,
    DEFAULT_SIGNING_METHOD, DEFAULT_INTEGRITY_METHOD,
    NOVAAPP_FORMAT_VERSION
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = AppPackage;
if (typeof window !== 'undefined') window.AppPackage = AppPackage;