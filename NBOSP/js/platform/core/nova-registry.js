'use strict';

// js/platform/core/nova-registry.js — composed NovaRegistry surface (CJS/UMD).
//
// nova-registry.js was split into the nine os.registry-* NovaLib libraries
// (shared-JavaScript-to-NovaLib refactor, split map item 7); every
// implementation lives in js/libraries/ and the page loads them through
// module tags (see index.html). This file remains for the importers of this
// exact path — every one of them takes the engine object as the default
// (import NovaRegistry from / require()): it requires the entries in
// dependency order (Node 24's require(esm) evaluates them; they install
// window.NovaRegistry and their kits as they load) and exports the engine
// object exactly like the flat UMD file did.

require('../../libraries/os.registry-paths/paths.js');
require('../../libraries/os.registry-storage/storage.js');
require('../../libraries/os.registry-events/events.js');
require('../../libraries/os.registry-transactions/transactions.js');
require('../../libraries/os.registry-keys/keys.js');
require('../../libraries/os.registry-values/values.js');
require('../../libraries/os.registry-acl/acl.js');
require('../../libraries/os.registry-settings-bridge/settings-bridge.js');
require('../../libraries/os.registry-user-hives/user-hives.js');

const NovaRegistry = require('../../libraries/os.registry-storage/storage.js').NovaRegistry;

if (typeof window !== 'undefined' && window) window.NovaRegistry = NovaRegistry;
module.exports = NovaRegistry;
