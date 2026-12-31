# NovaByte OS `.novaapp` Developer Guide

This guide covers the third-party app workflow: create a web app, describe it
in a manifest, package and sign it, install it, and use OS APIs safely.
Detailed recipes are in [`examples.md`](./examples/index.md); facade signatures,
payloads, errors, and limits are in [`api-reference.md`](../reference/index.md).

## 1. Start here

| If you want to | Read |
|---|---|
| Build and install a first app | §3 |
| Find a manifest field | §4 |
| Build, package, sign, or distribute | [`build.md`](./build.md) |
| Understand install and trust warnings | §5 and [`build.md`](./build.md) |
| Request a permission or handle denial | §7 and [`permissions.md`](./permissions/index.md) |
| Use an OS API | §8 and [`api-reference.md`](../reference/index.md) |
| Run work outside a window | §9 and [`nxf.md`](./nxf.md) |
| Preserve data across updates/uninstall | §10 |

### Audit crosswalk

Use this table to locate contract details without treating one document as
the complete source for every topic:

| Topic | Primary reference |
|---|---|
| Manifest fields, nested schemas, validation, and CSP | [`guide.md`](./guide.md) §4 and §6.3 |
| Package formats, bundling, signing, trust, and scanner outcomes | [`build.md`](./build.md) |
| Method signatures, payload wrapping, normalized returns, and raw channels | [`api-reference.md`](../reference/index.md) §§3–5 |
| Permissions, prompt modes, dual gates, browser-origin prompts, and revocation | [`permissions.md`](./permissions/index.md) |
| App startup, queued events, teardown, persistence, and guest behavior | This guide §6, §9, and §10 |
| NXF unit permissions and execution boundaries | [`nxf.md`](./nxf.md) |
| Legacy names and removed app-facing APIs | [`legacy-and-removed.md`](./legacy-and-removed.md) |
| Runnable recipes and copyable IPC examples | [`examples.md`](./examples/index.md) |

## 2. App model

A `.novaapp` is a folder of web assets (`HTML`, JavaScript, CSS, images, fonts,
and other static files), a root `manifest.json`, and the packaged files. The
OS runs third-party apps in a sandboxed web view. Use the supported
`window.novaOS` (v2) or `window.nova` (v1) APIs to access OS services; do not
expect Node.js, host-page objects, or direct filesystem access.

Prefer `window.novaOS` where the method exists. It is the current, frozen
facade; `window.nova` remains supported for legacy and v1-only features.
`nova.ipc(type, payload)` is the low-level escape hatch for documented
channels without a facade method. See [`api-reference.md`](../reference/index.md)
for the complete public API.

## 3. Your first app

### 3.1 Project layout

Create a directory for your app under a parent directory of your choice. Its
name is for your convenience; the manifest `id` determines the package name.

```text
my-apps/
└── hello/
    ├── manifest.json
    ├── index.html
    ├── app.js
    └── styles.css
```

`manifest.json`:

```json
{
  "id": "com.example.hello",
  "name": "Hello",
  "version": "1.0.0",
  "entry": "index.html",
  "description": "A first NovaByte OS app"
}
```

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" href="styles.css">
    <script defer src="app.js"></script>
    <title>Hello</title>
  </head>
  <body>
    <main>
      <h1>Hello</h1>
      <p id="status">Starting</p>
    </main>
  </body>
</html>
```

`app.js`:

```js
const status = document.querySelector('#status');

async function start() {
  const info = await window.novaOS.ready.get();
  status.textContent = `Hello, ${info.appId}!`;
  await window.novaOS.storage.set('lastRun', new Date().toISOString());
}

start().catch(error => {
  status.textContent = 'Could not start.';
  console.error(error);
});
```

The bridge is injected before your app scripts run. The ready handshake runs
automatically; `novaOS.ready.get()` reads the launch snapshot and is safe to
call again. Storage is per-app and needs no permission. See
[`examples.md`](./examples/index.md) for runnable examples.

### 3.2 Build and export

Build and export the project with **NovaByte Studio** or its standalone CLI.
These are packaging tools, not app runtime requirements. For build targets,
signing, and distribution, see [`build.md`](./build.md).

### 3.3 Install and launch

For local development, open App Manager and choose **Install**, or drop the
`.novaapp` file into App Manager. The Files app also offers **Install** from
the package context menu. Installation is per user account.

At first launch, the OS may ask for required permissions. Denying a permission
does not block launch; calls that need it fail with `PERMISSION_DENIED`. An
optional permission is requested by your app when the feature is first used.
The user can review or revoke grants in Settings or App Manager. See §7 and
[`permissions.md`](./permissions/index.md).

## 4. Manifest reference

The manifest is a UTF-8 JSON object at the root of the app directory. The
required fields are `id`, `name`, `version`, and `entry`. The entry must name
a packaged file using a safe relative path. Prefer a reverse-domain app id
that you control, such as `com.example.notes`.

| Field | Purpose and notes |
|---|---|
| `id` | Stable app identity, normally reverse-domain. Do not change it between releases. |
| `name` | Display name shown in the launcher, windows, and permission prompts. |
| `version` | User-facing version string. Use semantic versions for releases. |
| `entry` | Main HTML file, relative to the app directory and included in the package. |
| `guestEntry` | Optional legacy field; if supplied, it is validated as a safe relative package path. The current app runtime does not load it, so do not rely on it as an entry point. |
| `type`, `url` | Legacy hosted-web-app form: `type: "webapp"` requires an absolute credential-free `http:` or `https:` URL. For new apps, package local app content instead. |
| `description`, `author`, `email`, `website` | App/listing metadata. |
| `icon` | App icon as a packaged asset path (for example, `assets/icon.svg`), a `data:` URI, or a short emoji (up to 12 characters). Packaged image assets support SVG, PNG, JPG/JPEG, GIF, WebP, and ICO; the packager embeds an `assets/` icon as a data URI. A data-URI string is accepted when `manifest.icon.length <= 524,288` JavaScript UTF-16 code units; this is a string-length limit, not a byte limit. |
| `categories` | Categories used for app discovery and listings. |
| `permissions` | Required permissions. Include only capabilities the app actually needs. |
| `optionalPermissions` | Permissions requested only when the user reaches a feature that needs them. |
| `permissionReasons` | Map each permission to a clear, user-facing explanation (up to 500 characters). |
| `buildNumber` | Optional positive integer used to order trusted signed builds. Increment it for each release when using build numbers. |
| `defaultSize`, `minSize`, `maxSize` | Optional `[number, number]` pairs `[widthPx, heightPx]`. Defaults are `defaultSize: [800, 600]`, `minSize: [400, 300]`, and `maxSize: null` (no maximum). Use finite positive pixel values. Validation checks only truthy supplied values for the two-item array shape; it does not validate element types, ranges, or whether the minimum exceeds the maximum. |
| `resizable`, `frame`, `transparent`, `alwaysOnTop`, `startMinimized` | Window behavior. Use `transparent` only when the app UI is designed for it. |
| `sandbox` | Supported sandbox options. Same-origin access requires both `sandbox.allowSameOrigin: true` and the `sandbox:same-origin` grant. |
| `allowPopupsToEscapeSandbox` | Opt-in for OAuth-style popups; it also requires the `sandbox:escape-popups` grant. |
| `allowNestedWebview` | Opt-in for embedded browser views; it also requires `sandbox:nested-webview`. |
| `runtime` | Optional. `"iframe"` asks to run in a sandboxed iframe instead of a webview, which starts faster but isolates less. No permission is needed, but the app cannot be transparent or use camera, microphone, geolocation, nested webviews, popups or a VPN boundary. If any condition fails, or the app has hung the OS before, it runs in a webview without an error. See [`internal/iframe-runtime.md`](../internal/iframe-runtime.md). |
| `handles` | File types or protocols the app can open. It is a selection declaration, not a permission. |
| `ipc` | App-to-app endpoints in `exports` and accepted broadcast actions in `receives`. Requires `apps:communicate`. |
| `notifications` | Declared notification channels and their initial importance. |
| `shareTarget` | MIME types accepted through the OS share sheet. Receiving shares also requires `system:share-target`. |
| `nxf`, `units` | Optional NXF unit declarations; see [`nxf.md`](./nxf.md). |
| `uses` | Shared-library dependencies: system libraries (`os.` ids) pin an API version, third-party libraries pin signer and hash; see [`build.md`](./build.md#embed-and-pin-a-library-in-an-app) and [`nova-ui.md`](../ui/nova-ui/index.md). |
| `link` | OS libraries the app imports as `nova:<name>`, for example `["files@1", "share"]`. Use it for everything that can be linked; direct `window.nova` access to those libraries remains for compatibility only. See [`linking.md`](./linking.md). |
| `stores` | Uninstall behavior for app files, config, secrets, and alarms; see §10. |
| `registryScopes` | Optional write scopes for selected registry paths. Declaring this replaces the default HKNU app scope. |
| `devOnly` | Hide and block launch unless Developer Mode is enabled. |
| `unrestrictedEntry` | Host-page JavaScript entry for the exceptional `system:root` execution tier. Requires the root permission, device settings, explicit consent, and a packaged JS file. Avoid unless the app genuinely needs it. |
| `minSecurityPatch` | Removed legacy field; only much older runtimes used it for patch-date launch checks. The current runtime does not enforce it; see [`legacy-and-removed.md`](./legacy-and-removed.md). |

Unknown permission strings are not a way to define custom permissions; use
the catalog in [`permissions.md`](./permissions/index.md). Validation and installation
are separate: always install a build during development and fix all
manifest/package errors before distributing it.

### 4.1 Shared libraries: NovaLibraries and the NovaUI kit

A declared `uses` entry is what makes the runtime define
`window.NovaLibraries` in your app's page. Import through it and
destructure the named export; the import resolves to the library's module
namespace:

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
```

Keep a hand-built fallback for contexts where the loader never arrives
(bare guest HTML without a loader, test harnesses) — the kit should
change how a control looks and announces itself, not what it means. An
app that declares `uses` must be signed by a trusted signer. The UI kit
itself, its design tokens, the custom elements, the `NovaUI` helpers and
the library error messages are documented in [`nova-ui.md`](../ui/nova-ui/index.md).

### 4.2 Default-app handlers

Declare file or protocol associations under `handles`. Supported keys are
`extensions`, `mimeTypes`, `protocols`, and `roles`. Extensions include the
leading dot; matching is case-insensitive. The `home` role is reserved for
the Home surface. The user chooses whether your app becomes the default.

`handles.protocols` is wired into the host protocol router: opening a URL
with one of your declared schemes (case-insensitive, leading scheme
characters per the manifest pattern, no `http`/`https`/`file`/`ws`/`wss`)
routes to the saved per-scheme default or the first registered handler —
launching it with a `protocolIntent` `{scheme, url}`, or pushing
`nova:app:protocol` to an already-running sandbox instead of opening a second
window. Receive intents with `nova.app.onProtocol(cb)` /
`novaOS.app.onProtocol(cb)`; the launch that carried the intent replays it to
the first listener on registration. Like `handles` itself, protocol routing is
a selection declaration, not a permission — but see §6.2 for the one file
exception and [`examples.md`](./examples/host-services.md#404-custom-url-protocols-protocolintentv1--manifesthandlesprotocols-no-permission) for the
full flow.

### 4.3 App-to-app IPC

Declare endpoints your app serves in `ipc.exports` and actions it receives in
`ipc.receives`. Both apps need `apps:communicate`; the caller also needs the
endpoint/action to be declared. Calls time out after 25 seconds; payloads are
limited to 256 KiB by default. See [`examples.md`](./examples/index.md) §9.

### 4.4 Manifest examples

A permission-aware app should include a reason for every requested
capability:

```json
{
  "id": "com.example.notes",
  "name": "Notes",
  "version": "1.0.0",
  "entry": "index.html",
  "permissions": ["device:notifications"],
  "optionalPermissions": ["clipboard:read"],
  "permissionReasons": {
    "device:notifications": "Tell you when a note reminder is due.",
    "clipboard:read": "Import text when you choose Paste."
  }
}
```

### 4.5 Validation and errors

Manifest validation reports errors that block a valid package and warnings
that need review. The installer can add package, signature, trust, and scanner
errors; exact presentation can vary by install path.

| Area | Validation to expect |
|---|---|
| Required fields and identity | `id`, `name`, `version`, and `entry` are required. App ids use reverse-domain format; the legacy `webapp_` form has a separate lowercase id pattern. |
| Package paths | `entry` and optional `guestEntry` must be safe relative paths (no absolute paths, traversal segments, backslashes, colons, or control characters); `entry` must be included in the package. A root `unrestrictedEntry` must be a packaged JavaScript file. |
| Version and build | A non-`x.y.z` version is a warning. `buildNumber`, when present, must be a positive safe integer. |
| Permissions | `permissions` must be `string[]`. Unknown permission names are warnings, not custom grants. `system:root` must be required (not optional) and paired with `unrestrictedEntry`. |
| Permission reasons | `permissionReasons` must be `{[permission:string]:string}`; each value must be a non-empty string of at most 500 characters. Unknown or undeclared permission keys are warnings. |
| File and share handlers | `handles` must use supported keys whose values are `string[]` of at most 100 valid strings. `shareTarget.mimeTypes` is `string[]` with at most 20 valid, unique MIME patterns. |
| App IPC | `ipc.exports` and `ipc.receives` are `string[]` with at most 100 unique names each, matching the endpoint/action patterns in [`api-reference.md`](../reference/index.md) §5.14. |
| Uninstall retention | `stores` has optional `files`, `secrets`, `alarms`, and `config` entries; each `onUninstall` value must be `keep` or `delete`. |
| Window sizes and icon | `defaultSize`, `minSize`, and `maxSize`, when provided, must each be `[number, number]`. A data-URI icon is accepted when `manifest.icon.length <= 524,288` JavaScript UTF-16 code units; this is a string-length check, not a byte-size check. |
| Linking | `link`, when present, must be an array of known `name` or `name@version` strings with no repeats; see [`linking.md`](./linking.md). |
| NXF | Unit declarations are validated as described in [`nxf.md`](./nxf.md); unit files must be packaged. |

An error such as `Invalid app ID "<id>". Must be reverse domain format.`,
`Invalid entry`, `Missing required manifest fields`, or
`Unit "<name>" file "<path>" is not among the packaged files`
requires correcting the manifest or package. Warnings (for example an
unknown permission or non-semver version) do not grant capabilities and
should be resolved before release. A valid manifest alone does not establish
package integrity, signer trust, or scanner approval; see
[`build.md`](./build.md#package-format-and-signing), §5, and
[`examples.md`](./examples/index.md) for common install symptoms. The integrity
block and `payloadHash` — what is hashed, and when it is recomputed — are
specified in [`build.md`](./build.md#the-integrity-block-and-payloadhash).

### 4.6 Nested manifest field schemas

Most nested manifest fields are object or array schemas. Unknown keys may be
warnings or ignored by a specific subsystem; validate the shapes below instead
of assuming JSON object fields are automatically retained.

| Field | Supported shape and behavior |
|---|---|
| `sandbox` | `{ allowSameOrigin?: boolean }`. `allowSameOrigin` also requires `sandbox:same-origin`; it adds `allow-same-origin` to the app page sandbox. |
| `allowPopupsToEscapeSandbox` | Boolean top-level opt-in. It also requires `sandbox:escape-popups`; declaring the permission alone is not the opt-in. |
| `allowNestedWebview` | Boolean top-level opt-in. It also requires `sandbox:nested-webview`. |
| `handles` | `{ extensions?: string[], mimeTypes?: string[], protocols?: string[], roles?: string[] }`. At most 100 values per key; extensions include the leading dot, MIME patterns support `type/*`, and `roles` only accepts `home`. |
| `ipc` | `{ exports?: string[], receives?: string[] }`. At most 100 unique values; exports use `service:` or `provider:` endpoint names, and receives use app-broadcast action names. Both apps need `apps:communicate`. |
| `notifications.channels` | Array of `{ id:string, name:string, importance?:'none'\|'low'\|'default'\|'high', description?:string }`. Channel ids match `^[a-zA-Z0-9_-]+$`, names are non-empty, and at most 32 channels are created per app. |
| `shareTarget` | `{ mimeTypes:string[] }`. At most 20 unique patterns; wildcard forms `*/*` and `type/*` are supported. Receiving also requires `system:share-target`. |
| `uses` | System libraries (`os.` ids) use `{ id:string, api:number }`: `api` must be a positive integer, and a signer or hash is rejected. Third-party libraries use `{ id:string, signer:string, sha256:string }`: the hash must match the exact `.novalib` bytes, and `api` is rejected. |
| `stores` | `{ files?: { onUninstall?: 'keep'\|'delete' }, secrets?: {...}, alarms?: {...}, config?: {...} }`. Other store names and keys are rejected. |
| `registryScopes` | `{ write?: string[] }` for designated HKNU write prefixes. `read` is not a scope grant: registry reads use the normal read permission and protected-hive ACL rules. An explicit field replaces the default scope; an empty object opts out of the default HKNU write scope. |
| `nxf` / `units` | `nxf:1` and `units?:{ name, run:'window'\|'background'\|'push', file, can?:string[] }[]`. The window unit must use `entry`; see [`nxf.md`](./nxf.md). |
| `unrestrictedEntry` | Packaged JavaScript path for `system:root`. It must be a safe relative path and the permission must be required, not optional. |

Defaults and opt-in behavior are also significant:

- `defaultSize` defaults to `[800, 600]`, `minSize` to `[400, 300]`, and
  `maxSize` to `null`.
- `resizable`, `frame`, `transparent`, `alwaysOnTop`, and `startMinimized`
  use the runtime's window defaults unless supplied.
- Omitting `nxf` keeps ordinary single-window behavior.
- Omitting `stores` leaves the normal uninstall cleanup behavior; only the
  listed store kinds support `onUninstall`.
- Omitting `registryScopes` gives the app its default own-HKNA scope and,
  for a third-party app, the default `HKNU/software/<appId>/` write scope.

These schemas describe package intent. Installing, signing, trust decisions,
and content-scanner approval are separate validation stages; see
[`build.md`](./build.md#package-format-and-signing).

## 5. Installation and trust prompts

App Manager is the recommended manual installation path. It checks the
package structure, entry file, content, integrity, signature, and trust
status. Depending on the result, it may show a warning and ask for an
explicit decision. A package that is malformed, flagged as malicious, or
claims a protected system identity without the required trust is blocked.

Install warnings are meaningful: investigate the publisher and package
before proceeding. During development, install your own build on a test
device. Do not use developer-only bypasses as release or distribution
instructions.

## 6. Runtime model

Third-party apps run in the sandbox. Access to OS services is provided through
the bridge and controlled by the app's permission declarations, the user's
grants, and any additional limits for a particular operation. Use
`novaOS.capabilities.has(name)` to detect whether an API surface exists; it
does not indicate whether the user granted its permission.

The entry page receives `window.novaOS` and `window.nova` before app scripts
run. Other packaged HTML pages do not necessarily receive the shim, so route
app logic through the entry page or feature-detect the bridge. `fetch`,
XHR, and WebSocket requests are mediated; external and internal destinations
have different permission and protocol requirements. See the Networking
section of [`api-reference.md`](../reference/index.md) and
[`examples.md`](./examples/index.md) §5.

The default app page has a restrictive sandbox. Dynamic JavaScript evaluation
(`eval` and `new Function`) is unavailable; remote scripts are not a
substitute for bundling app code. Keep code, styles, and assets in the
package.

### 6.1 Root access

Third-party packages can request `system:root`, but this is an exceptional,
high-risk permission—not a normal app capability. It requires a packaged
`unrestrictedEntry`, Developer Mode and Root Access enabled on the device,
and explicit user consent. The entry runs in the OS host page, outside the
ordinary app sandbox. For Unix-root commands, it must use the OS-owned
RootBroker (`window.NovaRoot`), which separately checks authorization and
runs commands through passwordless `sudo`. Do not request root for a
distributed app unless its core purpose genuinely requires it. See the
[`system:root` permission entry](./permissions/catalog-system.md#systemroot--risk-critical--category-system)
for the API and limitations.

An unsigned or unverified third-party package does not acquire root merely
by listing the permission. The normal install warning and explicit root
consent still apply, and the prompt identifies it as an unverified publisher.

### 6.2 Window and page lifecycle

Use the manifest for initial window size and behavior, and
`novaOS.window` for supported runtime controls. Window closure normally ends
the app session. A background-live grant and explicit per-session opt-in can
keep the app active after its window closes; the user sees that it remains
active and can terminate it. See §9.

Two later additions to this lifecycle: `novaOS.window.create(options)` spawns
secondary windows of the same app (up to 8 open at once; the entry runs again
with a secondary marker in the launch options, so route your UI on
`nova.app.getLaunchOptions()`), and a host-attached file-open intent now
seeds the intent file's id into the new sandbox's picked-file set —
`nova:fs:read`/`nova:fs:write` honor that one file for the sandbox lifetime
without any filesystem grant. Apps cannot forge the grant:
`nova:app:launch` strips `fileIntent`/`fileId`/`folderId` from app-supplied
options, so only a trusted host surface (desktop double-click, Open with,
Files) can attach one.

Window control now covers the full control set: `setFullscreen()` toggles
true edge-to-edge fullscreen (covering the OS taskbar/top bar, prior bounds
restored on `false`), `setAlwaysOnTop()` pins or unpins the window,
`focus()` raises one of the app's own windows, and `setPointerLock()` is the
OS-level pointer lock for 3D games and remote desktop apps — it drives the
browser's real Pointer Lock API inside the app's own content (calling
`requestPointerLock()` directly is equally permitted), so the cursor is
hidden and trapped and `mousemove` delivers relative `movementX`/
`movementY`. The host releases the lock automatically on Escape, focus
moving to another window, or window close, and re-engages it after in-app
navigations. `window.onChange(cb)` receives
`{windowId, event, bounds}` for every window of the app — user-driven
drags/resizes/close and app-driven move/resize/fullscreen alike. The full
payload and error contracts are in [`api-reference.md`](../reference/index.md) §4.8
and §5.10.

Window control now covers the full control set: `setFullscreen()` toggles
true edge-to-edge fullscreen (covering the OS taskbar/top bar, prior bounds
restored on `false`), `setAlwaysOnTop()` pins or unpins the window,
`focus()` raises one of the app's own windows, and `setPointerLock()` is the
OS-level pointer lock for 3D games and remote desktop apps — it drives the
browser's real Pointer Lock API inside the app's own content (calling
`requestPointerLock()` directly is equally permitted), so the cursor is
hidden and trapped and `mousemove` delivers relative `movementX`/
`movementY`. The host releases the lock automatically on Escape, focus
moving to another window, or window close, and re-engages it after in-app
navigations. `window.onChange(cb)` receives
`{windowId, event, bounds}` for every window of the app — user-driven
drags/resizes/close and app-driven move/resize/fullscreen alike. The full
payload and error contracts are in [`api-reference.md`](../reference/index.md) §4.8
and §5.10.

### 6.3 Scripts, modules, and external resources

Put JavaScript in files included in the `.novaapp` package and reference them
with relative paths from your HTML:

```html
<script defer src="./app.js"></script>
<script defer src="./features/search.js"></script>
```

To use OS libraries from your scripts, load them as modules and import what
you [link](./linking.md).

These are packaged external scripts (separate files, not remote scripts).
The installer accepts only relative script paths that stay inside the app
package. At launch, the host defers packaged `<script src>` files until HTML
parsing finishes and preserves their document order; `async` is normalized
away so downloads cannot race app initialization. The capability bridge is
inserted before app scripts run.

Do not load JavaScript or ES modules from a remote URL, use remote CSS
`@import`, or put executable `<script>` blocks directly in an
HTML file. The package scanner rejects these patterns, and the Content
Security Policy also does not allow remote script sources. Bundle dependencies
into package files instead. `eval()` and `new Function()` are blocked;
`'wasm-unsafe-eval'` permits WebAssembly compilation/instantiation without
enabling JavaScript string evaluation.

The effective app policy is:

```text
default-src 'self' blob: data: 'unsafe-inline';
script-src  'self' blob: 'unsafe-inline' 'wasm-unsafe-eval';
style-src   'self' 'unsafe-inline' blob: data:;
img-src     'self' blob: data: https:;
font-src    'self' blob: data:;
connect-src 'self' blob:;
```

In practice, packaged scripts and same-origin assets work; HTTPS images are
allowed, but remote scripts, stylesheets, fonts, and direct network requests
are not. Use the permission-checked `fetch`/XHR/WebSocket APIs for network
access. Package scanning is a fail-closed install check, so a flagged package
cannot be installed through the normal flow.

Two documented variants exist. When the nested-webview opt-in permits external
frames, the policy adds `frame-src http: https:`. When an app VPN is active,
the page is switched to a stricter boundary policy: remote images are blocked
(`img-src 'self' blob: data:`), `frame-src` is `'none'`, `object-src`,
`form-action`, `base-uri`, `worker-src`, and `prefetch-src` are restricted, and
`RTCPeerConnection` is removed. The base policy above is the normal app
policy.

#### Package content scanner

The scanner checks each packaged file, not just the manifest entry point.
It uses static byte and text heuristics to identify disguised executables,
active content in rendered markup, suspicious code obfuscation or dynamic
code generation, and anomalously encoded text. HTML-like files receive
active-content checks; script references must be package-local. JavaScript,
CSS, and other text files are checked heuristically, not fully parsed or
proven safe. The scanner is not an antivirus engine, and its detection rules
are implementation details that may change.

Build and inspect the emitted production package. Keep executable code in
packaged files, avoid inline scripts and remote resources, and do not ship
eval-based development-tool output (including eval-based source-map modes).
Large or generated bundles can trigger heuristic checks; do not treat a
scanner pass as proof that a package is safe.

A flagged file fails the install (fail closed) with no override, and a
valid signature does not bypass the check. The programmatic install error
names the offending file, a stable rule id (for example `high-entropy` or
`obfuscated-content`), and the scanner's reason; the rule id stays the
same in every OS language, while the reason text is localized. When a
bundle or dependency is blocked, inspect the named file and rebuild it
without the flagged pattern: disable eval-based bundler output, keep
script references package-local instead of inline or remote, keep binary
payloads out of text files, and remove native executables. Then rebuild,
re-sign, and re-test the exact package. If a legitimate third-party
dependency keeps getting flagged, ship a rebuilt and inspected variant of
it — no file can be exempted from scanning.

### 6.4 Web APIs: what is blocked

App pages run in Chromium. The web-native APIs in this table are blocked or do
not work in the sandbox. Every other web-native API is not blocked.

| Web API | In the sandbox | Use instead |
|---|---|---|
| `eval()`, `new Function()` | Blocked by the page's Content Security Policy (§6.3). WebAssembly compilation and instantiation are not affected. | Bundle code into package files. |
| Remote scripts, stylesheets and fonts | Blocked by the Content Security Policy (§6.3). HTTPS images are allowed. | Bundle them into the package. |
| Synchronous `XMLHttpRequest` | Rejected. | Asynchronous `fetch` or XHR. |
| Frames that load `http(s)` pages, such as `<iframe src="https://...">` | Blocked unless a sandbox grant permits external frames (§6.3). | `sandbox:iframe` (HTTPS frames only), or `allowNestedWebview` with the `sandbox:nested-webview` grant (§4). |
| `localStorage`, `sessionStorage`, IndexedDB, cookies | In both runtimes the page has an opaque origin and DOM storage throws `SecurityError` without both the `sandbox.allowSameOrigin` manifest opt-in and the `sandbox:same-origin` grant. In the webview runtime the `sandbox` attribute alone would not do that, because NW.js does not apply it to a `<webview>`; the opaque origin comes from the Content Security Policy that serves the page, built from the same token set. With the opt-in and grant the page runs at its app-serving origin and browser storage works in the app's Chromium partition; it is not the host's session cookie jar or a cross-app store. The host also schedules its app partition for cleanup when the final sandbox closes. Guest sessions use a volatile partition. | `novaOS.storage` for durable structured values; `novaOS.fs.appdata` for app-owned files. |
| Reading another frame's DOM (`iframe.contentWindow.document`) | A frame in the app's own package loads, but the page's opaque origin makes it cross-origin: its document cannot be read or scripted, and a page of the OS origin that sends `X-Frame-Options: SAMEORIGIN` cannot be framed at all. | `postMessage` between the page and the frame, with `'*'` as the target origin from the opaque side and `event.origin` of `'null'` expected from it. |
| `navigator.geolocation` | Direct requests from an ordinary sandboxed app page are denied. The built-in Browser and Web App Manager use host site prompts; App Manager-launched `.novaapp` webapp guests and permitted nested views also require the app's `device:geolocation` grant before an HTTPS site prompt. | `novaOS.geolocation.getCurrentPosition()` with `device:geolocation` for ordinary app features; see [`permissions.md`](./permissions/index.md#browser-and-webview-site-origin-prompts) for the webview behavior. |
| `navigator.mediaDevices.getUserMedia()` | Denied unless the app holds the matching `device:camera` or `device:microphone` grant. Not available in the iframe runtime. | `novaOS.media.getUserMedia()` |
| `new Notification()` | Native browser notification permission is not a supported app contract; browser permission requests without an OS mapping are denied. | `novaOS.notifications.show()` or `post()` with `device:notifications`. |
| Any other browser permission prompt | Denied. Only camera and microphone (with the grants above) and pointer lock are allowed through. | The matching NovaByte API; see §8. |
| `requestFullscreen()` | Denied. The OS-level edge-to-edge replacement owns window bounds. | `novaOS.window.setFullscreen()` for true edge-to-edge fullscreen (prior bounds restored on exit). |
| `RTCPeerConnection` | Removed while an app VPN boundary is active (§6.3). Not blocked otherwise. | None. |
| `window.open()` in the iframe runtime | Blocked. Apps that set `runtime: "iframe"` have no popups. | Remove `runtime: "iframe"`, or open a URL with `novaOS.app.openUrl(url)`. |
| `@media (prefers-color-scheme)` | Does not work in the sandbox. | `nova.appearance.get()` and `nova.appearance.onChange(cb)` (no permission), or the NovaUI `--nova-*` tokens ([`nova-ui.md`](../ui/nova-ui/index.md) §2). |

The APIs below are not blocked either, but they only affect the app page or
invoke Chromium behavior. Use the NovaByte API when you need the OS-level effect.

| Web API | What it does in an app | Use instead |
|---|---|---|
| `document.title` | Changes the page title only; it does not set the OS title bar. | `novaOS.window.setTitle(title)` |
| `window.close()`, `resizeTo()`, `moveTo()` | Do not manage the NovaByte window. | `novaOS.window.close/minimize/maximize/resize()`; moving and raising are app-facing: `setPosition(x, y, windowId?)` and `focus(windowId?)`. |
| `window.open()` and `<a target="_blank">` | In the default webview runtime, popups are permitted (they are in the default token set); the OS displays them in its popup overlay and they remain sandboxed by default. Escaping that sandbox requires the top-level `allowPopupsToEscapeSandbox` manifest opt-in and a live `sandbox:escape-popups` grant, checked for each popup. | `novaOS.app.openUrl(url)` for a credential-free HTTP(S) URL in the user's default browser. |
| `navigator.clipboard` | Chromium decides the request on its own terms; it is not the NovaByte permission contract. | `novaOS.clipboard.readText/writeText()` with the matching clipboard permission. |
| `requestPointerLock()` | Allowed: the app's own content may call it directly. | `novaOS.window.setPointerLock()` for the OS-level pointer lock. It drives the browser's real Pointer Lock API (cursor hidden and trapped, relative `movementX`/`movementY` on `mousemove`) and is released automatically on Escape, focus moving to another window, or window close. |
| `alert()`, `confirm()`, `prompt()` | Chromium modal dialogs (the default sandbox includes `allow-modals`), not NovaByte-styled OS dialogs. | Use app UI for messages and confirmations; `novaOS.dialog` is for OS file pickers. |
| `fetch`, `XMLHttpRequest`, `WebSocket`, `navigator.sendBeacon` | Replaced with versions that go through the OS bridge and are checked against the network permissions. A direct connection to another origin never leaves the page (`connect-src 'self' blob:`). | The same APIs; see the Networking section of [`api-reference.md`](../reference/index.md). |

Browser storage is separate from the host's `novaOS.storage`, app files, and
secrets. For user data that must survive a relaunch, use those NovaByte stores
instead of relying on browser-origin storage or cookies.

Mediated `fetch` does not send the OS host's session cookies: internal requests
omit credentials and external requests go through the server proxy. Do not put
usernames or passwords in URLs. `novaOS.app.openUrl()` and WebSocket URLs
explicitly reject embedded credentials; `fetch` does not promise to strip URL
userinfo or provide the same validation error, and the underlying fetch may
fail.

### Best Practices

- Register push, alarm, and inbound-share listeners immediately during
  startup, before unrelated asynchronous initialization can delay them.
  Queued events may be delivered as startup completes. Push delivery is
  at-least-once, so record handled message `id` values and ignore duplicates.
- Use `capabilities.has()` to check API availability, not as proof of
  permission. Check `permissions.checkRateLimited()` before prompting, handle
  a `false` permission result, and handle `PERMISSION_DENIED` from the
  protected operation at runtime.
- Bundle production assets under the strict app CSP: no inline `<script>`,
  `eval()`/`new Function()`, eval-based devtool or source-map output, or remote
  CDN imports.
- For progress, update a notification using a stable tag instead of creating
  a new notification each time. New posts are limited to 10 per minute, while
  tagged updates have a separate 60-per-minute budget. Remove event listeners
  and stop filesystem watches with `off`/`unwatch` when they are no longer
  needed.
- Keep credentials out of general `storage`; use `novaOS.secrets` for small
  secrets and `novaOS.storage` for ordinary app data.

## 7. Permissions and user consent

Declare required permissions in `permissions` and point-of-use permissions
in `optionalPermissions`. Add a clear `permissionReasons` string for each:
the explanation is shown to the user when consent is requested. Ask for the
narrowest permission that enables the feature.

Low-risk permissions may be granted automatically at launch unless the user
has denied them previously. Required sensitive permissions can be presented
in a consent prompt; optional permissions are requested when needed. Denial
does not prevent the app from opening. Handle `PERMISSION_DENIED` by disabling
or explaining the affected feature, not by assuming the grant.

Request an optional permission just before the user invokes its feature:

```js
const allowed = await window.novaOS.permissions.request(
  'clipboard:read',
  'Read text when you choose Paste'
);

if (allowed) {
  const text = await window.novaOS.clipboard.readText();
  // Use the text only for the requested feature.
}
```

Some capabilities have additional gates: `fs:access` is a Settings-only
special permission; same-origin, escaping popups, and nested web views need
both manifest opt-in and a live user grant. The permission catalog explains
each prompt, denial behavior, and any extra consent required.

### Revocation and mid-session fallback

Grant checks are repeated for protected operations; a previous successful call
does not create a permanent capability. If the user revokes a permission:

- later calls reject with `PERMISSION_DENIED`;
- sensitive event subscriptions are removed or stop delivery;
- nested-webview grants may close active nested views;
- file and registry operations lose access according to their path rules;
- already-open MediaStreams or sockets may be stopped or fail after the host
  re-checks authorization.

Apps should disable the affected control or show a short explanation, check
the grant at point of use, and leave unrelated features available. Do not retry
a denied permission in a loop. Use `permissions.checkRateLimited(permission)`
before a runtime prompt and stop prompting when it reports a cooldown.

## 8. Use OS services

Use the v2 facade when available and catch rejected calls. Permission and
validation errors include a `code` property:

```js
try {
  await window.novaOS.notifications.post({
    title: 'Saved',
    body: 'Your note is ready.'
  });
} catch (error) {
  if (error.code === 'PERMISSION_DENIED') {
    // Explain why notifications are unavailable.
  } else {
    console.error(error.code, error.message);
  }
}
```

| Need | Start with |
|---|---|
| App settings/data | `novaOS.storage` |
| App-private files or user-picked files | `novaOS.fs` and `novaOS.dialog` |
| Network | patched `fetch` / `XMLHttpRequest`; declare `net:external` and/or `net:internal` |
| Notifications | `novaOS.notifications` and `device:notifications` |
| Share content | `novaOS.app.share`; receive with `shareTarget` and `system:share-target` |
| Schedule an alarm | `novaOS.alarms` and `system:schedule` |
| Background work | `novaOS.background` or NXF units |
| App-to-app calls | `nova.ipc` and `apps:communicate` |
| Secrets | `novaOS.secrets` and `secrets:store` |
| Export/import app data | `novaOS.data` and `data:export` / `data:backup` |
| Calendar/contacts/mail | corresponding `novaOS` namespace and permissions |
| Secondary windows & displays | `novaOS.window.create` / `setPosition`, `novaOS.display.getAll` |
| In-app re-authentication | `novaOS.auth.verify` (trusted dialog, 5/min) |
| Custom URL schemes | `manifest.handles.protocols` + `nova.app.onProtocol` |
| Tray icon / global shortcuts / widgets | `novaOS.tray`, `novaOS.shortcuts`, `novaOS.widgets` |
| Screen or system-audio capture | `novaOS.media.getDisplayMedia` / `getSystemAudio` |
| Remember picked files | `novaOS.fs.retainHandle` / `listHandles` |
| Save media to shared folders | `novaOS.fs.write` into `shared:/Pictures` etc. (`fs:write:media`) |
| Trash management | `novaOS.fs.trash` |
| Continuous location / geofences | `novaOS.geolocation.watchPosition` + `addGeofence` |
| Long background tasks | `novaOS.background.startTask` (pinned Stop badge) |
| Autofill provider | `novaOS.autofill.registerProvider` + `onQuery` |

See [`api-reference.md`](../reference/index.md) for exact arguments, return values,
limits, and errors; [`examples.md`](./examples/index.md) provides complete recipes.

## 9. Background work

Choose the mechanism that matches the work:

| Requirement | API / permission | Behavior |
|---|---|---|
| Schedule a future event while the app can run | `novaOS.alarms`, `system:schedule` | Alarms are delivered to a live app; they do not start a closed app. |
| Run short periodic work while closed | `system:background` or an NXF background unit | The OS wakes eligible apps on a schedule; keep each task brief and call `wakeDone` when finished. |
| Keep a live session after closing the window | `system:background:live` plus `novaOS.background.stayAlive()` | Per-session opt-in; the OS indicates that the app is still running. |
| Start at boot | `system:autostart` and the user's App Manager boot-list setting | The user must enable the app in App Manager or Settings; app code cannot silently add itself. |
| Handle server messages | `push:receive` / an NXF push unit | Delivery can be delayed or repeated; make handlers idempotent. |

Background and push units require an NXF-capable runtime and should be
isolated with the smallest possible `can` list. See [`nxf.md`](./nxf.md) and
[`examples.md`](./examples/index.md) §§6–8.

## 10. App data, updates, and uninstall

`novaOS.storage` and files under the app-private root belong to your app.
Use data export/backup APIs when users need portability; secrets are not
included in those envelopes. See [`examples.md`](./examples/index.md) §§2–3 and 17.

Keep the same app id and signing owner for normal updates. A change of signer
does not inherit the previous owner's private state or permission grants.
Use `buildNumber` when you need the installer to compare trusted builds.

The optional `stores` field can retain selected app-owned stores after
uninstall:

```json
{
  "stores": {
    "files": { "onUninstall": "keep" },
    "config": { "onUninstall": "delete" },
    "secrets": { "onUninstall": "delete" },
    "alarms": { "onUninstall": "delete" }
  }
}
```

Retention does not keep the installed package, grants, or unrelated app
state. Do not use it to target user-owned Documents or Downloads.

Guest sessions are volatile: guest registry hives and guest-mounted app
storage are not durable account state. Browser-storage partitions are also
separate from `novaOS.storage`, and the host may clean a guest/app partition
when the session or final sandbox ends. Data that must survive a normal
relaunch should use `novaOS.storage`, app-private `novaOS.fs.appdata`, or
`novaOS.secrets` when applicable. Backup/export may be used for app-key/value
portability, but secrets are never included.

Locking or switching away from an account can suspend or park protected server
sessions. The app-facing bridge does not promise that stay-alive sandboxes,
push delivery, mail, admin, or `/api` fetch routes continue unchanged while
the account is locked or suspended. A stay-alive app should catch
`UNAVAILABLE`, `NETWORK_ERROR`, permission denial, and route-specific failures;
retry after the user unlocks or resumes the account, and do not treat a locked
desktop as a successful logout or data loss.

## 11. Development and troubleshooting

1. Edit the source folder.
2. Rebuild the package.
3. Install or replace it through App Manager.
4. Close and relaunch the app to test a clean runtime session.
5. Inspect the console and check permission state in Settings.

| Symptom | Check |
|---|---|
| Install says required field is missing | Check `manifest.json` for `id`, `name`, `version`, and `entry`. |
| Entry file is missing | Confirm the `entry` path is relative to the app directory and the file is packaged. |
| Permission call rejects | Check the manifest declaration, user grant, reason, and any feature-specific opt-in. |
| App cannot reach a URL | Check whether it is public or internal, whether the corresponding network permission is granted, and whether the URL uses HTTPS/WSS as required. |
| A change does not appear | Rebuild, reinstall, then relaunch; verify the installed version and package id. |
| Package shows an unverified warning | Confirm which key signed it and whether the recipient's OS trusts that publisher. Do not suppress the warning for distribution. |
| App fails on another OS version | Feature-detect with `novaOS.capabilities.has()` and gracefully handle missing APIs or permissions. |

Developer Mode may expose additional OS tools. Those tools can inspect or
change OS internals; they are not app APIs and should not be required by a
third-party app.

## 12. Common limits

The runtime may enforce tighter device or policy limits than a category
summary. Use [`api-reference.md`](../reference/index.md) for the exact values,
units, and error codes.

| Area | Typical limit |
|---|---|
| Storage value | 5 MiB per key/value; app quota is configurable |
| Permission reason | 500 characters |
| File picker | 10 MB (10,000,000 bytes) per picked file on the styled picker and `nova.files.open` (`style:'system'` reads the sandbox VFS with no cap); multi-select up to 25 files |
| Notification channels | 32 per app |
| Notification posts | 10 new posts/minute; tagged updates have a separate budget |
| WebSocket | 4 sockets per app; 1 MiB frames; 30 sends/second |
| App-to-app IPC | 256 KiB payload by default; 25-second reply timeout |
| Named alarms | 32 per app; recurring period at least 15 minutes |
| Push delivery | Host queue 8; server mailbox 64 messages/token for 7 days; NXF push-unit sandbox deadline 10 seconds |
| Permission prompts | 3 requests per permission per minute before cooldown |
| Auth verification | 5 per minute per app (trusted PIN/passphrase dialog) |
| Global shortcuts | 16 per app; tray 1 icon (32 menu items); widgets 4 (30 updates/min) |
| App windows | 8 open windows per app |
| Geofences | 16 per app, minimum 50 m radius; 1 active location watch |
| Background tasks | 4 per app; 30-minute wake-extension ceiling |
| Retained file handles | 32 per app (user-picked files only) |

## 13. OS compatibility

The supported app runtime is the NovaByte OS Linux ISO running
[NW.js 0.123.0](https://nwjs.io/blog/v0.123.0/) with Chromium 160.
These docs define that environment; other operating systems and browser
engines are not supported contracts. Within the supported runtime, use
capability detection instead of assuming every device has every API:

```js
if (window.novaOS.capabilities.has('storage.v2')) {
  await window.novaOS.storage.set('theme', 'dark');
}
```

Capability availability does not mean permission is granted. Handle missing
facades, rejected calls, and denied consent. NXF permission boundaries only
apply on runtimes that support NXF; see [`nxf.md`](./nxf.md).

The public app contract is the NovaByte OS Linux/NW.js environment. Incidental
Chromium or NW.js behavior is not a NovaByte error code: for example, a native
`DOMException`, refused `fetch`, or WebSocket close event must be handled as
the browser reports it. Non-Linux branches documented for geolocation and
development builds are implementation fallbacks, not a guarantee of identical
device providers or validation across operating systems. The API reference
marks platform-specific behavior explicitly; when a facade exists, prefer it
and do not key public app logic to a Chromium implementation detail.
