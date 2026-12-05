# NBOSP NovaLib refactor — status

Shared-JavaScript-to-NovaLib refactor per the split map
(`nbosp-novalib-matrix.md`). One commit per completed phase; each phase is
behavior-preserving (zero new test failures vs the pre-refactor baseline,
full suite green at every step) and ends with
`node build-apps.mjs --libraries-only` regenerating the signed `.novalib`
catalog and `git diff --check` clean.

## Completed phases (72 signed libraries)

| phase | source → libraries | commit |
| --- | --- | --- |
| 1 | `js/core/utils/base-utils.js` → 13 (`os.text-safety` … `os.ids`) | `3e9b743` (pre-existing) |
| 2 | `js/core/services/workers.js` → 4 (`os.worker-filesystem/search/crypto/factory`) | `16f9f07` |
| 3 | `js/core/services/fs.js` → 10 (`os.fs-*`, facade + `FSNativeInternals` bridge) | `eb9f49a` |
| 4 | `js/core/core/boot.js` → 9 (`os.boot-*`, `os.shell-clock`) | `cc9ec69` |
| 5 | `js/platform/core/app-package.js` → 9 (`os.package-*`, `os.library-resolution`; flat path stays as composed re-export module for tests + `package-packer.js`'s build-time `require`) | `3bdff5c` |
| 6 | `js/platform/core/app-registry.js` → 5 (`os.app-registry-ownership/events/state`, `os.app-registration`, `os.app-launch`) | `311cabd` |
| 7 | `js/platform/core/nova-registry.js` → 9 (`os.registry-*`; state-holder + kits; flat path stays as CJS composed surface) | `e46dc67` |
| 8 | `js/platform/security/app-sandbox.js` → 8 (`os.sandbox-permissions`/`root-audit`/`ipc`/`network`/`vpn`/`storage`/`webview`/`lifecycle`; flat path stays as composed module) | this commit |

Patterns established by the completed phases (follow them for the rest):

- Every entry is a classic-script-compatible ES module: verbatim code,
  `window.*` installs at load time, same surface re-`export`ed.
- Shared closure state crosses library boundaries through installed kits
  (`AppPackageKit`, `AppRegistryKit`, `RegistryPathsKit`/`EngineKit`/…,
  `FSNativeInternals`); consumers const-bind them at load time in tag order.
- Where the flat closure order was circular, the owning library resolves
  through its kit at call time (documented in the entry header).
- Flat paths with CJS importers (`app-package.js`, `nova-registry.js`)
  remain as composed modules (ESM re-exports / `require(esm)` composer)
  re-exporting the original surface, so tests and `package-packer.js`
  keep working unchanged.
- Lazy `require()` fallbacks go through `_entryRequire` (require /
  globalThis.require / Node-native `process.getBuiltinModule('module')
  .createRequire(import.meta.url)`) so they work in the vite pipeline, the
  NW.js kiosk AND `require(esm)` importers.
- The modules dev app (`js/apps/modules/app.js`) gains one row per entry;
  `tests/apps/modules.test.js` pins the default list.
- Trailing whitespace is stripped in generated entries so
  `git diff --check` stays clean.

## Remaining work

### Phase H — `js/platform/security/app-sandbox.js` → 8 libraries (COMPLETED)

Map: `os.sandbox-lifecycle`, `os.sandbox-permissions`, `os.sandbox-ipc`,
`os.sandbox-network`, `os.sandbox-storage`, `os.sandbox-webview`,
`os.sandbox-vpn`, `os.root-audit`. Done as planned: the three sub-state
IIFEs (StorageLedger → os.sandbox-storage, MacPolicy →
os.sandbox-permissions, serialMirror → os.sandbox-ipc) split out
verbatim; the rest through the kit pattern. `activeSandboxes` lives on
SandboxStateKit (created by os.sandbox-permissions, the first tag) and
every entry const-binds the Map itself — its identity never changes.
`respond`/`respondError`/`log`/codecs are installed by os.sandbox-ipc
(third tag) and const-bound by the subsystem libraries that follow.
API_HANDLERS keeps its literal shape, with the 35 cross-library handler
entries as getters (`get 'nova:fs:read'() { return
g.SandboxStorageKit.handleFsRead; }`) so the dispatch resolves at lookup
time. `_resetState` is split across owners: each library installs a
`_resetState` on its kit (same statement order inside its own state) and
the facade's reset calls them in the original global order. The
library-loading code (libraryLoaderScript, buildLibraryBootstrap,
importLibraryModule, buildUnrestrictedLibraryApi) lives solely in
os.sandbox-webview — one loader implementation, with
`AppSandbox._internal.buildUnrestrictedLibraryApi` preserved for
boot.js's `startBundledLauncher` (see os.home-launch). The flat
`app-sandbox.js` path remains as the composed module for the test suites
and the server's build-identity probe. Verified: full suite green with a
byte-identical failure set vs the pre-refactor baseline (135 environment
failures), plus a babel-based static check proving every identifier in
every entry resolves to a module binding or a pre-existing global.

### Phase I — remaining index.html references → ~33 libraries (READY, survey done)

Whole-file conversions (one coherent job each). The survey below is done
and verified; execution is mechanical per file. Not converted:
`/js/purify.min.js` (vendored DOMPurify), `ui-init.js` (page shell),
`package-packer.js` (build-time tool, never in index.html).

For each: entry = verbatim file + appended surface binding +
`export { ... };`, manifest.json (exports non-empty per
validateLibraryManifest), index.html classic tag → module tag at the same
position, modules-app row + pinned DEFAULT_MODULES row + count bumps
(71 → N). The flat path then depends on its importers:

**Group A — plain `import` / `require` importers only** (flat becomes an
ESM composed module: `import '<entry>'; export { X as default, X } from
'<entry>';` — require(esm) returns the namespace with the named bindings,
default imports get the aggregate):
os.popup-coordinator (js/apps/shell-ui/popup-coordinator.js — NO
importers at all), os.connectivity (dynamic import in its test),
os.factory-reset, os.multiuser-migration, os.user-scope (default import),
os.app-config, os.settings-shim (default import), os.registry-prefs
(default import), os.registry-system-state, os.registry-boot-state,
os.nova-reg-file, os.nova-reg-cli, os.package-signing, os.library-package
(require(esm) namespace consumers incl. nxf.mjs), os.nxf, os.app-ownership,
os.app-secrets, os.app-id-aliases, os.nova-package-watcher,
os.nova-app-package-store (require for side-effect + window global),
os.frame-security (require for side-effect + window global),
os.i18n (window attach NovaI18n/_t; 15 test-harness/app importers),
os.kernel (top-level OS const; window attach).

**Group B — tests use requireFresh (`delete require.cache` — ESM cache
cannot be busted) or read+eval the flat source** — those tests must first
switch to the novalib-entries evalEntries-style loader (read the ENTRY,
strip the trailing `export {...};`, eval fresh), then the flat becomes a
composed module like Group A:
os.trust-store (requireFresh), os.unrestricted-gate (requireFresh),
os.app-scheduler (requireFresh), os.kernel test (KERNEL_PATH requireFresh
— kernel itself is Group A but its test needs the eval loader),
os.system-fetch (requireFresh SF_PATH), os.app-permission-manager
(requireFresh + many importers incl. tests/helpers/env.js),
os.root-broker (w.eval(readFile(FLAT))), os.init /
recovery-request (readFileSync + context eval), os.system-service-loader
(readFile + eval), os.nova-app-launcher (require-fresh harness:
tests/platform/core/nova-app-launcher-harness.js `delete
require.cache[LAUNCHER_PATH]` — harness must read+strip+eval the entry).

Surface bindings per file (aggregate const → export directly; window
attach → append `const Name = (typeof window !== 'undefined' ? window :
globalThis).<attach>;`):
FrameSecurity→window.FrameSecurity; UserScope→window.NovaUserScope (CJS
UserScope); SystemFetch→window.fetch install (marker
__novaSystemFetchInstalled); AppOwnership (top-level const);
NovaConnectivity→window.NovaConnectivity; NovaFactoryReset→
window.NovaFactoryReset; MultiUserMigration→window.MultiUserMigration;
OS (top-level const, window.OS); NovaI18n→window.NovaI18n; NXF
(top-level const); PackageSigning (top-level); LibraryPackage
(top-level); TrustStore (top-level); UnrestrictedGate (top-level);
NovaAppPackageStore→window.NovaAppPackageStore; buildNovaAppConfig→
window.buildNovaAppConfig (nova-app-launcher); NovaAppIdAliases→
window.NovaAppIdAliases; AppPermissionManager (top-level + window);
AppSecrets (top-level + window); NovaRoot→window.NovaRoot;
AppScheduler (top-level + window); NovaPackageWatcher→
window.NovaPackageWatcher; ShellPopupCoordinator→
window.ShellPopupCoordinator; SystemServiceLoader→
window.SystemServiceLoader; NovaRecovery→window.NovaRecovery (init);
NovaAppConfig→window.NovaAppConfig; NovaRegFile (top-level); NovaRegCLI
(top-level); NovaSettingsShim→window.NovaSettingsShim; RegistryPrefs→
window.RegistryPrefs; RegistrySystemState→window.RegistrySystemState;
RegistryBootState→window.RegistryBootState; AppPermissionsMap→
window.AppPermissionsMap.

Test count pins to bump when rows are added (tests/apps/modules.test.js):
the DEFAULT_MODULES path list, the row-count assertions (71 → 71+N,
72 → 72+N), and the "Last run: 0 ok, 71 failed (71 total)" summary.

## Inventory

105 signed libraries after phase-I tranche 3 (72 at phase 8 + 11 + 12 + 10):
`os.app-launch`, `os.app-management`, `os.app-registration`,
`os.app-registry-events`, `os.app-registry-ownership`, `os.app-registry-state`,
13× `os.<base-utils>`, `os.autostart`, `os.boot-orchestrator`, `os.boot-state`,
10× `os.fs-*`, `os.home-launch`, `os.installed-app-loading`,
`os.library-resolution`, `os.media`, `os.media-bytes`, 9× `os.package-*`,
9× `os.registry-*`, `os.release-history`, `os.revocation-recovery`,
`os.shell-clock`, `os.system-app-reconciliation`, `os.system-recovery`,
4× `os.worker-*`, `os.version`,
8× phase-H sandbox libraries (`os.sandbox-permissions`, `os.root-audit`,
`os.sandbox-ipc`, `os.sandbox-network`, `os.sandbox-vpn`, `os.sandbox-storage`,
`os.sandbox-webview`, `os.sandbox-lifecycle`),
10× phase-I tranche-3 whole-file conversions (`os.system-fetch`,
`os.root-broker`, `os.trust-store`, `os.unrestricted-gate`,
`os.app-scheduler`, `os.system-service-loader`, `os.nova-app-launcher`,
`os.app-permission-manager`, `os.app-permissions-bootstrap`, `os.init` —
same verbatim-move + composed-flat pattern; index.html now loads EVERY
library entry as a module tag — the only remaining classic tags are the
vendored /js/purify.min.js and the ui-init.js page bootstrap wired into
server.js's CSP nonce regex; the trust-store entry anchors its
revocation store back to the historical js/platform/security/ location
(document.currentScript is null under module scripts, so the entry finds
its own tag by src signature and maps to the legacy directory);
entries with internal relative require()s re-anchored to
'../../../js/platform/...' from the new js/libraries location; the
Modules app's classic app-permission-manager row became the
os.app-permission-manager library row (103 defaults: 3 classic + 100
NovaLib entries); CJS-flavoured test loaders use prepareEntryCjsFactory
(trust-store, unrestricted-gate, app-scheduler, system-fetch,
app-permission-manager suites + the launcher harness + env.js), JSDOM
evals use evalEntries (root-broker, system-service-loader), and VM-context
readers use readStrippedEntrySource (system-fetch-signing, init,
recovery-request, guest-bridge GA9 parity scan)),
11× phase-I tranche-1 whole-file conversions (`os.app-config`,
`os.connectivity`, `os.factory-reset`, `os.multiuser-migration`,
`os.nova-reg-cli`, `os.nova-reg-file`, `os.popup-coordinator`,
`os.registry-boot-state`, `os.registry-prefs`, `os.registry-system-state`,
`os.settings-shim` — each flat file became a composed module re-exporting
the library entry; index.html script tags replaced in place;
popup-coordinator.js deleted outright, its importers now reference the
library entry),
12× phase-I tranche-2 whole-file conversions (`os.frame-security`,
`os.user-scope`, `os.app-ownership`, `os.kernel`, `os.i18n`, `os.nxf`,
`os.package-signing`, `os.library-package`, `os.nova-app-package-store`,
`os.app-id-aliases`, `os.app-secrets`, `os.nova-package-watcher` — same
verbatim-move + composed-flat pattern; require(esm) consumers take the
named binding from the returned namespace (package-packer.js, build-apps.mjs,
nxf.mjs and the CJS test harnesses); the internal lazy require fallbacks in
os.app-secrets and app-permission-manager re-anchored to the new entry
location and destructure the composed flat's named binding; the i18n
harness/cover-loader/VM-context tests evaluate the os.i18n entry per
window (evalEntries); kernel/app-secrets tests freshly evaluate their
entries through prepareEntryCjsFactory (entry-anchored require, module,
exports — the requireFresh replacement)).

Full suite after phase-I tranche 3: 3227 total, 3092 passed / 135
failed — the failure set is byte-identical to the pre-refactor baseline (135
environment-dependent failures; the 2 catalog baseline failures were fixed
by rebuilding the `.novalib` artifacts that commit `a95381d` stopped
tracking). Group-B VM-context tests that read+eval a converted flat file now
source it via `readStrippedEntrySource(id)` from tests/helpers/novalib-entries.js
(recovery-request.test.js was the first; system-fetch / root-broker /
system-service-loader / nova-app-launcher follow the same pattern when their
flats convert). CJS-flavoured flats (entries whose internals use bare
`require` — kernel, app-secrets) load through `prepareEntryCjsFactory(id)` /
`loadEntryAsCjs(id)` from the same helper: a sync factory that re-evaluates
the stripped entry inside new Function('require','module','exports', ...)
with a require ANCHORED AT THE ENTRY FILE — the requireFresh replacement,
since the ESM cache cannot be busted.

Environment note (2026-12-04): full-suite runs leak `nbosp-startup-*`
server children; once ~80 have accumulated the 4 GB cgroup memory cap makes
every further child spawn fail (npm pack under vitest dies with SIGABRT,
vitest workers fail with EAGAIN spawn errors, and process-spawn-heavy scans
time out). pkill -f nbosp-startup before a suite run when that recurs —
those symptoms are environmental, not refactor regressions.
