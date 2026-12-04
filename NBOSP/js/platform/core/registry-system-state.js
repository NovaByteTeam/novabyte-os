'use strict';

// js/platform/core/registry-system-state.js — composed RegistrySystemState surface.
//
// registry-system-state.js moved verbatim into the NovaLib library os.registry-system-state
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface and the members its importers destructure with zero logic
// duplicated here.

import { RegistrySystemState } from '../../libraries/os.registry-system-state/registry-system-state.js';

export default RegistrySystemState;
export { RegistrySystemState };
export const { PATHS, LEGACY_KEYS, installedApps, setInstalledApps, isMachineApp, scopedUid,
  multiUserOn, appPermissions, setAppPermissions, alarms, setAlarms, push, setPush, pushDeviceId,
  setPushDeviceId, storeUpdateInterval, setStoreUpdateInterval, storeNotified, setStoreNotified,
  webApps, setWebApps, builtinMeta, setBuiltinMeta, shareInbound, setShareInbound, permLastSweep,
  setPermLastSweep, permsBootstrapped, markPermsBootstrapped, ensureAdopted, _internal,
} = RegistrySystemState;
