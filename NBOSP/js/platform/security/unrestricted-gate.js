'use strict';

// js/platform/security/unrestricted-gate.js — composed UnrestrictedGate surface.
//
// unrestricted-gate.js moved verbatim into the NovaLib library os.unrestricted-gate
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface with zero logic duplicated here.

import { UnrestrictedGate } from '../../libraries/os.unrestricted-gate/unrestricted-gate.js';

export default UnrestrictedGate;
export { UnrestrictedGate };
