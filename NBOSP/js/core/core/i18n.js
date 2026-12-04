'use strict';

// js/core/core/i18n.js — composed NovaI18n, _t surface.
//
// i18n.js moved verbatim into the NovaLib library os.i18n
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface with zero logic duplicated here.

import { NovaI18n, _t } from '../../libraries/os.i18n/i18n.js';

export default NovaI18n;
export { NovaI18n, _t };
