# NXF units

An app used to be one lump. Whatever the user granted it, every line of its
code could use. If the push handler had an injection bug, the attacker got the
file access and the network along with it.

NXF lets an app split into units and give each one only the permissions it
needs. A push handler that only holds `push:receive` can't read files, even if
someone takes it over.

## The manifest

Add `nxf: 1` and a `units` list:

```json
{
  "id": "com.example.notes",
  "name": "Notes",
  "version": "1.2.0",
  "entry": "index.html",
  "permissions": ["fs:read:images", "push:receive"],
  "nxf": 1,
  "units": [
    { "name": "ui",   "run": "window", "file": "index.html", "can": ["fs:read:images"] },
    { "name": "push", "run": "push",   "file": "push.js",    "can": ["push:receive"] }
  ]
}
```

Units sit inside the manifest, so the existing package signature covers them.
Nothing else about packaging, signing or installing changed.

## Rules

- `name` is lowercase letters, digits and hyphens, up to 32 characters, and
  unique within the app. `main` is reserved for the window unit.
- `run` is `window`, `background` or `push`.
- `file` is a path inside the package, and the file has to be in it.
- `can` lists permissions, and every one must also be in the app's
  `permissions` or `optionalPermissions`. A unit can't claim something the app
  never declared. Leave `can` out and the unit gets nothing.
- At most 16 units, and at most one `window` unit, whose `file` must equal
  `entry`.
- A unit never gets more than the user granted the app. The check is the
  unit's `can` list and the app's grant, both.

## Older apps

An app without `nxf` gets one implicit window unit, `main`, with no extra
limit. It behaves exactly as before. So does an NXF app that declares no
window unit.

A runtime that predates NXF ignores `nxf` and `units` and runs the app as a
normal one. That keeps the app working, but it also means units give no
protection there.

`units` without `nxf: 1` is ignored with a warning, not an error. An `nxf`
value other than 1 is refused, because guessing at a newer format could
quietly hand out more access than the author meant.

## Shared libraries

Libraries are independent of `nxf: 1`. An app requests them in its signed
manifest:

```json
{
  "uses": [
    { "id": "os.example", "api": 1 },
    {
      "id": "com.example.colors",
      "signer": "Example Publisher",
      "sha256": "64-lowercase-hex-characters"
    }
  ]
}
```

A `.novalib` is the same signed JSON container as a `.novaapp`. The signed
`manifest.kind` value, not its filename, must be `"library"`. Libraries have
an `entry` JavaScript ES module, an `exports` list of named exports, and
optional `styles` containing CSS paths. The current format supports one JS
entry and CSS files only; JS must be bundled into the entry and cannot import
relative files. Libraries cannot declare `can`, `units`, permissions, or a
background/worker entry.

Sandboxed apps use a resolved export through the injected loader:

```js
await NovaLibraries.ready;
const { value } = await NovaLibraries.import('os.example');
```

An unrestricted OS app that has already passed the existing host-execution
gate receives the same API as `options.novaLibraries` in its `init()` call.
This only makes library code available to apps that already run unrestricted;
it does not change the gate or grant new privileges. Apps without `uses` keep
their existing launch behavior.
The bundled Launcher is evaluated by the OS boot loader rather than the
regular host-app launcher; boot resolves its declared libraries through the
same verifier and exposes them only while the launcher entry is evaluated.

Libraries execute with the calling app's authority. Merely importing one
grants nothing, and privileged OS operations continue to check the caller at
operation time. Libraries do not get a separate background process or a
broader capability bridge. This runtime does not yet propagate NXF unit
identities through the app sandbox, so unit-specific permission restrictions
are not enforced here; the existing NXF limitation below still applies.

IDs beginning `os.` are reserved for libraries shipped with the OS. The OS
catalog supplies the current package for the requested API major;
system packages must verify against the NovaByte System signing key. This
build ships `os.app-management` API 1, a system-only shared `.novaapp`
uninstall workflow used by App Manager, Store, and Launcher. It delegates
package removal to the OS app registry, which continues to reject system-app
removal, then performs shared data, permission, shortcut, and shell-state
cleanup. `os.version` API 1 is system-only and provides the shared semantic
version comparison and release-note/track helpers used by Store and Store
Update Service. The system service loader resolves and exposes its declared
libraries only while evaluating that service's scripts. `os.media` API 1 is
system-only and centralizes the paged MediaStore query and filesystem-record
hydration shared by Gallery and Music; app-specific filtering and sorting stay
in each app. System apps cannot use third-party libraries.
Third-party IDs cannot use the `os.` prefix; their requests pin both the
trusted signer name and the SHA-256 of the complete `.novalib` bytes. A
package may carry a library package in its files for offline installation.
Libraries may also pin dependencies the same way; the installer resolves and
verifies the complete chain before installing, rejects missing/mismatched/
circular chains, and caps resolution at 8 levels and 32 libraries.

Verified library packages are stored once per hash in the shared package
store. Installed apps and dependent libraries hold references; unused
third-party copies are collected when those references are removed. A missing
package, bad signature/signer/hash, invalid kind, unsupported API, or
unresolvable dependency fails closed with a library-specific error.

`build-apps.mjs --libraries-only` builds any supplied `js/libraries/*` source
directories into OS-signed `.novalib` files and writes the OS catalog. As with
system app builds, the default development signature uses the public test key;
release builds must configure the offline signing key and matching runtime
trust anchor.

## Checking a permission

```js
AppPermissionManager.isGrantedForUnit('push:receive', appId, 'push');
```

With no unit name this is the same as `isGranted`. A unit name that doesn't
exist, or an app the registry doesn't know, is denied.

## What isn't done yet

Two parts are still missing, and units don't protect anything until they're in.

1. Nothing starts `background` or `push` units as their own thing yet. Only the
   window unit runs, through the existing launch path.
2. The roughly 99 existing `isGranted(permission, app.id)` calls in
   `app-sandbox.js` don't know about units, so they treat every caller as the
   whole app. `isGrantedForUnit` only restricts code whose caller passes a unit
   name. Switching those calls over is mechanical but touches a lot of a
   15,000-line file, so it should be its own change with its own review.

The install-time check that each unit's file is in the package is covered by
`NXF.validatePackageFiles` tests, but not by an end-to-end install test: the
install tests in this repo already fail in the test environment, which has no
`NovaAppPackageStore`.
