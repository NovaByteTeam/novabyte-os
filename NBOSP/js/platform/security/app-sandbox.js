'use strict';

// js/platform/security/app-sandbox.js — composed AppSandbox surface.
//
// app-sandbox.js was split into the eight Phase-H NovaLib libraries
//:
//   os.sandbox-permissions, os.root-audit, os.sandbox-ipc,
//   os.sandbox-network, os.sandbox-vpn, os.sandbox-storage,
//   os.sandbox-webview, os.sandbox-lifecycle
// and every implementation now lives in js/libraries/. This file remains
// as the composed module for the importers of this exact path (the test
// suites and the server's build-identity probe): it imports the entries
// in dependency order — they install the window.AppSandbox facade and
// the Sandbox*Kit internals as they load — and re-exports the original
// IIFE return surface, so `import('app-sandbox.js')` keeps returning the
// same API with zero logic duplicated here. The original file's CommonJS
// tail (`module.exports = AppSandbox`) is superseded by the ESM default
// export; nothing requires this module through CJS.

import '../../libraries/os.sandbox-permissions/permissions.js';
import '../../libraries/os.root-audit/root-audit.js';
import '../../libraries/os.sandbox-ipc/ipc.js';
import '../../libraries/os.sandbox-network/network.js';
import '../../libraries/os.sandbox-vpn/vpn.js';
import '../../libraries/os.sandbox-storage/storage.js';
import '../../libraries/os.nova-host-services/host-services.js';
import '../../libraries/os.sandbox-webview/webview.js';
import { AppSandbox } from '../../libraries/os.sandbox-lifecycle/lifecycle.js';

export default AppSandbox;
export { AppSandbox };
