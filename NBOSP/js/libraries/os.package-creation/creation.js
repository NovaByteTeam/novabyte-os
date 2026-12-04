'use strict';

// os.package-creation — package creation.
//
// Extracted verbatim from js/platform/core/app-package.js (shared-
// JavaScript-to-NovaLib refactor, split map item 5): createPackage — manifest
// validation, file encoding, optional signing and opt-in integrity stamp.
// validateManifest (os.package-validation) and computeIntegrity
// (os.package-integrity) resolve through the AppPackage facade those
// libraries already attached (they load earlier in tag order).

const { AppPackage, NOVAAPP_FORMAT_VERSION, DEFAULT_SIGNING_METHOD, signPackage } = (typeof window !== 'undefined' ? window : globalThis).AppPackageKit;
const validateManifest = AppPackage.validateManifest;
const computeIntegrity = AppPackage.computeIntegrity;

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

// --- Facade attachment -------------------------------------------------------
AppPackage.createPackage = createPackage;

export { createPackage };
