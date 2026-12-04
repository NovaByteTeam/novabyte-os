'use strict';

// js/platform/core/registry-boot-state.js — composed RegistryBootState surface.
//
// registry-boot-state.js moved verbatim into the NovaLib library os.registry-boot-state
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface with zero logic
// duplicated here.

import { RegistryBootState } from '../../libraries/os.registry-boot-state/registry-boot-state.js';

export default RegistryBootState;
export { RegistryBootState };
