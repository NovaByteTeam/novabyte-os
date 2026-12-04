'use strict';

// js/platform/core/app-package.js — composed AppPackage surface.
//
// app-package.js was split into the nine os.package-* NovaLib libraries
// (shared-JavaScript-to-NovaLib refactor, split map item 5); every
// implementation now lives in js/libraries/. This file remains as the
// composed module for the importers of this exact path (the test suites and
// package-packer.js's build-time require — Node 24's require(esm) handles
// it): it imports the entries in dependency order (they install the
// window.AppPackage facade and the AppPackageKit internals as they load)
// and re-exports the original IIFE return surface, so both
// `import('app-package.js')` and `require('./app-package.js')` keep
// returning the same API with zero logic duplicated here.

import '../../libraries/os.package-key-operations/key-operations.js';
import '../../libraries/os.package-integrity/integrity.js';
import '../../libraries/os.package-validation/validation.js';
import '../../libraries/os.package-inspection/inspection.js';
import '../../libraries/os.package-trust/trust.js';
import '../../libraries/os.package-content-scan/content-scan.js';
import '../../libraries/os.package-creation/creation.js';
import '../../libraries/os.library-resolution/library-resolution.js';
import '../../libraries/os.package-install/install.js';
import { AppPackage } from '../../libraries/os.package-key-operations/key-operations.js';

export default AppPackage;

export { generateSigningKeyPair, signPackage, verifyPackage, getSigningMethod, getIntegrityMethod, listSigningMethods, listIntegrityMethods, SIGNING_METHODS, INTEGRITY_METHODS, DEFAULT_SIGNING_METHOD, DEFAULT_INTEGRITY_METHOD, NOVAAPP_FORMAT_VERSION } from '../../libraries/os.package-key-operations/key-operations.js';
export { computeIntegrity, verifyIntegrity } from '../../libraries/os.package-integrity/integrity.js';
export { validateManifest, validatePackageFiles } from '../../libraries/os.package-validation/validation.js';
export { extractPackage, inspectPackage } from '../../libraries/os.package-inspection/inspection.js';
export { verifyAgainstTrustStore, fingerprintPublicKey } from '../../libraries/os.package-trust/trust.js';
export { scanPackageContent } from '../../libraries/os.package-content-scan/content-scan.js';
export { createPackage } from '../../libraries/os.package-creation/creation.js';
export { resolveLibraries } from '../../libraries/os.library-resolution/library-resolution.js';
export { installPackage, assertBuildCounter, compareVersions, assertVersionNotDowngrade, uninstallPackage, closeRunningAppInstances } from '../../libraries/os.package-install/install.js';
