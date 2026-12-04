'use strict';

// js/core/services/factory-reset.js — composed NovaFactoryReset surface.
//
// factory-reset.js moved verbatim into the NovaLib library os.factory-reset
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface and the members its importers destructure with zero logic
// duplicated here.

import { NovaFactoryReset } from '../../libraries/os.factory-reset/factory-reset.js';

export default NovaFactoryReset;
export { NovaFactoryReset };
export const { clearDirectoryContents, isNbospLinuxRuntime, performLinuxFactoryReset } = NovaFactoryReset;
