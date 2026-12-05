'use strict';

// js/platform/security/app-permissions-bootstrap.js — composed AppPermissionsMap surface.
//
// app-permissions-bootstrap.js moved verbatim into the NovaLib library os.app-permissions-bootstrap
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface with zero logic duplicated here.

import { AppPermissionsMap } from '../../libraries/os.app-permissions-bootstrap/app-permissions-bootstrap.js';

export default AppPermissionsMap;
export { AppPermissionsMap };
