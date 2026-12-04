'use strict';

// os.app-registry-events — install/uninstall subscriptions and notifications.
//
// Extracted verbatim from js/platform/core/app-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 6): the _onInstalled /
// _onUninstalled hook arrays (FIX [R4] — arrays, not single overwriteable
// references) and the onInstall/onUninstall registration functions. The
// notification fan-out loops stay inside registerApp/unregisterApp
// (os.app-registration) verbatim and iterate the SAME arrays exposed here
// through window.AppRegistryEventsKit.

const _onInstalled   = [];
const _onUninstalled = [];

  // ── Hooks ──────────────────────────────────────────────────────────────────

  // FIX [R4]: arrays instead of single overwriteable references
  function onInstall(cb)   { if (typeof cb === 'function') _onInstalled.push(cb); }
  function onUninstall(cb) { if (typeof cb === 'function') _onUninstalled.push(cb); }

const g = (typeof window !== 'undefined' ? window : globalThis);
g.AppRegistryEventsKit = { _onInstalled, _onUninstalled };

export { onInstall, onUninstall };
