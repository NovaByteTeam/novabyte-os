'use strict';

// os.package-inspection — package extraction and inspection.
//
// Extracted verbatim from js/platform/core/app-package.js (shared-
// JavaScript-to-NovaLib refactor, split map item 5): extractPackage (base64
// file decode) and inspectPackage (the metadata summary). The
// signing/integrity METHOD READERS moved to os.package-key-operations —
// documented correction — they read that library's method tables and are
// consumed by signPackage/verifyPackage.

const { AppPackage } = (typeof window !== 'undefined' ? window : globalThis).AppPackageKit;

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


// --- Facade attachment -------------------------------------------------------
AppPackage.extractPackage = extractPackage;
AppPackage.inspectPackage = inspectPackage;

export { extractPackage, inspectPackage };
