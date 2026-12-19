'use strict';

// os.library-resolution — library catalog lookup and dependency resolution.
//
// Extracted verbatim from js/platform/core/app-package.js.
// resolveLibraries —
// validate the uses list, check the app's signature (revoked always fails;
// trusted only required for third-party libraries), decode
// embedded third-party candidates, walk the system catalog with depth/size
// limits, trust/revocation/API checks per library, and produce the
// dependency-ordered package records. verifyAgainstTrustStore
// (os.package-trust) resolves through the facade that library attached.

const { AppPackage, _getLibraryPackage, _crypto, _getNodeCrypto } = (typeof window !== 'undefined' ? window : globalThis).AppPackageKit;
const verifyAgainstTrustStore = AppPackage.verifyAgainstTrustStore;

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
    // A revoked signature is a hard stop for every library. Beyond that, the
    // app's own signature only gates third-party libraries: os.* libraries are
    // verified on their own (NovaByte System signer, catalog API pin) and
    // systemOnly ones are still withheld below because appSystem needs a
    // trusted NovaByte System signature. Requiring a signed app just to use
    // os.nova-ui locked out every unsigned/sideloaded app.
    if (appTrust.revoked) throw new Error('Apps using libraries must not have a revoked package signature');
    if (!appTrust.trusted && uses.some(use => typeof use?.id === 'string' && !use.id.startsWith('os.'))) {
      throw new Error('Apps using third-party libraries must have a valid trusted package signature');
    }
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

// --- Facade attachment -------------------------------------------------------
AppPackage.resolveLibraries = resolveLibraries;

export { resolveLibraries };
