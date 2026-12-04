'use strict';

// js/platform/core/package-signing.js — composed PackageSigning surface.
//
// package-signing.js moved verbatim into the NovaLib library os.package-signing
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface with zero logic duplicated here.

import { PackageSigning } from '../../libraries/os.package-signing/package-signing.js';

export default PackageSigning;
export { PackageSigning };
