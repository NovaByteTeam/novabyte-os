'use strict';

// js/platform/security/system-fetch.js — composed __novaSystemFetchInstalled surface.
//
// system-fetch.js moved verbatim into the NovaLib library os.system-fetch
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface with zero logic duplicated here.

import { __novaSystemFetchInstalled } from '../../libraries/os.system-fetch/system-fetch.js';

export default __novaSystemFetchInstalled;
export { __novaSystemFetchInstalled };
