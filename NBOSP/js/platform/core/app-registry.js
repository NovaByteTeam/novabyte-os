'use strict';

// js/platform/core/app-registry.js — composed AppRegistry surface.
//
// app-registry.js was split into the five os.app-registry-* NovaLib
// libraries (shared-JavaScript-to-NovaLib refactor, split map item 6);
// every implementation lives in js/libraries/. This file remains as the
// composed module for the importers of this exact path (the test suites'
// require()/import()): it imports the entries in dependency order (they
// install window.AppRegistry and their kits as they load) and re-exports
// the original IIFE return surface. The auto-initialize tail runs here too
// for CJS importers exactly like the flat file did (initialize is
// idempotent; the page loads the entries through module tags instead and
// never both).

import '../../libraries/os.app-registry-ownership/ownership.js';
import '../../libraries/os.app-registry-events/events.js';
import { AppRegistry } from '../../libraries/os.app-registry-state/state.js';
import '../../libraries/os.app-registration/registration.js';
import '../../libraries/os.app-launch/launch.js';

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => AppRegistry.initialize());
  } else {
    AppRegistry.initialize();
  }
}

export { AppRegistry };
export default AppRegistry;

export { initialize } from '../../libraries/os.app-registry-state/state.js';
export { getOwnerBinding } from '../../libraries/os.app-registry-ownership/ownership.js';
export { onInstall, onUninstall } from '../../libraries/os.app-registry-events/events.js';
export { registerApp, registerSystemService, unregisterSystemService, unregisterApp, uninstallApp, updateApp } from '../../libraries/os.app-registration/registration.js';
export { launchApp, checkPermissions, getApp, isRegistered, isInstalled, getAllApps, getAppsByCategory, getStats } from '../../libraries/os.app-launch/launch.js';
