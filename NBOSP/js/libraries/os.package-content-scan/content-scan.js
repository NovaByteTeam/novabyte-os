'use strict';

// os.package-content-scan — heuristic content scanner integration.
//
// Extracted verbatim from js/platform/core/app-package.js (shared-
// JavaScript-to-NovaLib refactor, split map item 5): scanPackageContent —
// every base64 file through window.Scanner with fail-closed behavior.

const { AppPackage } = (typeof window !== 'undefined' ? window : globalThis).AppPackageKit;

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

// --- Facade attachment -------------------------------------------------------
AppPackage.scanPackageContent = scanPackageContent;

export { scanPackageContent };
