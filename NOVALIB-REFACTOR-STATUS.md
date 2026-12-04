# NBOSP NovaLib refactor — status

Shared-JavaScript-to-NovaLib refactor per the split map
(`nbosp-novalib-matrix.md`). One commit per completed phase; each phase is
behavior-preserving (zero new test failures vs the pre-refactor baseline,
full suite green at every step) and ends with
`node build-apps.mjs --libraries-only` regenerating the signed `.novalib`
catalog and `git diff --check` clean.

## Completed phases (64 signed libraries)

| phase | source → libraries | commit |
| --- | --- | --- |
| 1 | `js/core/utils/base-utils.js` → 13 (`os.text-safety` … `os.ids`) | `3e9b743` (pre-existing) |
| 2 | `js/core/services/workers.js` → 4 (`os.worker-filesystem/search/crypto/factory`) | `16f9f07` |
| 3 | `js/core/services/fs.js` → 10 (`os.fs-*`, facade + `FSNativeInternals` bridge) | `eb9f49a` |
| 4 | `js/core/core/boot.js` → 9 (`os.boot-*`, `os.shell-clock`) | `cc9ec69` |
| 5 | `js/platform/core/app-package.js` → 9 (`os.package-*`, `os.library-resolution`; flat path stays as composed re-export module for tests + `package-packer.js`'s build-time `require`) | `3bdff5c` |
| 6 | `js/platform/core/app-registry.js` → 5 (`os.app-registry-ownership/events/state`, `os.app-registration`, `os.app-launch`) | `311cabd` |
| 7 | `js/platform/core/nova-registry.js` → 9 (`os.registry-*`; state-holder + kits; flat path stays as CJS composed surface) | `e46dc67` |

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

### Phase H — `js/platform/security/app-sandbox.js` → 8 libraries (16,214 lines)

Map: `os.sandbox-lifecycle`, `os.sandbox-permissions`, `os.sandbox-ipc`,
`os.sandbox-network`, `os.sandbox-storage`, `os.sandbox-webview`,
`os.sandbox-vpn`, `os.root-audit`. The file interleaves the subsystems
around one large closure (StorageLedger ~490, MacPolicy ~748, serialMirror
~1434, network classification ~1513+, webview popup/controller, VPN
handlers ~159-210, root audit ~109-280, IPC/pending-call maps, the sandbox
factory and the api surface at ~16046). Sub-state objects (StorageLedger,
MacPolicy, serialMirror) are self-contained IIFEs inside the closure and
split out cleanly; the rest needs the kit pattern above, with
`activeSandboxes`/pending-IPC maps/root-audit state on a shared kit and
`_resetState` (test-only surface) split across owners.

The split map also calls for loader consolidation: the unrestricted-context
library loader (`buildUnrestrictedLibraryApi`) should delegate to the
single bootstrap (`libraryLoaderScript`-style loader) — AppSandbox must
not keep a second loader implementation. `boot.js`'s
`startBundledLauncher` consumes `AppSandbox._internal
.buildUnrestrictedLibraryApi` (see `os.home-launch`) — keep that entry
point working while consolidating.

### Phase I — remaining index.html references → ~33 libraries

Whole-file conversions (one coherent job each): `os.frame-security`,
`os.user-scope`, `os.system-fetch`, `os.app-ownership` (the
`js/platform/core/app-ownership.js` FILE — the registry's ownership
bindings already live in `os.app-registry-ownership`), `os.connectivity`,
`os.factory-reset`, `os.multiuser-migration`, `os.kernel`, `os.i18n`,
`os.nxf`, `os.package-signing`, `os.library-package`, `os.trust-store`,
`os.unrestricted-gate`, `os.nova-app-package-store`, `os.nova-app-launcher`,
`os.app-id-aliases`, `os.app-permission-manager`, `os.app-secrets`,
`os.root-broker`, `os.app-scheduler`, `os.nova-package-watcher`,
`os.popup-coordinator`, `os.system-service-loader`, `os.init`,
`os.app-config`, `os.nova-reg-file`, `os.nova-reg-cli`, `os.settings-shim`,
`os.registry-prefs`, `os.registry-system-state`, `os.registry-boot-state`,
`os.app-permissions-bootstrap`.

Not converted: `/js/purify.min.js` (vendored DOMPurify), `ui-init.js` (page
shell), `package-packer.js` (build-time tool, never in index.html).

For each: entry = verbatim file + `export` of its public surface (the
`window.*` installs already exist in these files), `manifest.json` with
`uses` declaring cross-library globals already converted, index.html tag →
module tag at the same position, modules app +test rows, and — for files
with CJS importers (i18n.js, registry-prefs.js, trust-store.js, …) — the
composed-module pattern from phase 5/7.

## Inventory

64 signed libraries after phase 7:
`os.app-launch`, `os.app-management`, `os.app-registration`,
`os.app-registry-events`, `os.app-registry-ownership`, `os.app-registry-state`,
13× `os.<base-utils>`, `os.autostart`, `os.boot-orchestrator`, `os.boot-state`,
10× `os.fs-*`, `os.home-launch`, `os.installed-app-loading`,
`os.library-resolution`, `os.media`, `os.media-bytes`, 9× `os.package-*`,
9× `os.registry-*`, `os.release-history`, `os.revocation-recovery`,
`os.shell-clock`, `os.system-app-reconciliation`, `os.system-recovery`,
4× `os.worker-*`, `os.version`.

Full suite after phase 7: 3227 total, 3092 passed / 135 failed — the
failure set is byte-identical to the pre-refactor baseline (135
environment-dependent failures; the 2 catalog baseline failures were fixed
by rebuilding the `.novalib` artifacts that commit `a95381d` stopped
tracking).
