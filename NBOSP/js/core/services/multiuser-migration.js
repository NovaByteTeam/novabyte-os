'use strict';

// js/core/services/multiuser-migration.js — composed MultiUserMigration surface.
//
// multiuser-migration.js moved verbatim into the NovaLib library os.multiuser-migration
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface and the members its importers destructure with zero logic
// duplicated here.

import { MultiUserMigration } from '../../libraries/os.multiuser-migration/multiuser-migration.js';

export default MultiUserMigration;
export { MultiUserMigration };
export const { run, upgradeUserLayout, sweepMachineHome, MIGRATION_MARKER, MULTI_USER_FLAG } = MultiUserMigration;
