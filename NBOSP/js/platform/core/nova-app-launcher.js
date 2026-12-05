'use strict';

// js/platform/core/nova-app-launcher.js — composed buildNovaAppConfig surface.
//
// nova-app-launcher.js moved verbatim into the NovaLib library os.nova-app-launcher
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface with zero logic duplicated here.

import { buildNovaAppConfig } from '../../libraries/os.nova-app-launcher/nova-app-launcher.js';

export default buildNovaAppConfig;
export { buildNovaAppConfig };
