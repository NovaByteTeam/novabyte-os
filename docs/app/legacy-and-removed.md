# Legacy and removed APIs

This page identifies compatibility surfaces that remain available in older
NovaByte OS apps and APIs that are removed or unsupported in the current
app-facing contract.

Use the status labels below before adding or maintaining integration code:

| Status | Meaning |
|---|---|
| **Deprecated, retained** | Still implemented for compatibility, but its payload and permission behavior follow the legacy row. Do not use it in new code. |
| **Legacy alias** | An old name that resolves to a current API. New manifests and code should use the current name. |
| **Removed** | The channel, global, or manifest field is unavailable or not enforced. Do not provide a fallback that depends on it. |
| **Host-only** | Exposed only to trusted OS code, not sandboxed `.novaapp` guests. |

The current app-facing APIs are documented in
[`api-reference.md`](../reference/index.md), the manifest workflow is in
[`guide.md`](./guide.md), and runnable migration recipes are in
[`examples.md`](./examples/index.md).

## Contents

1. [Migration rules](#1-migration-rules)
2. [Retained v1 facade](#2-retained-v1-facade)
3. [Deprecated file-picker routes](#3-deprecated-file-picker-routes)
4. [Deprecated legacy filesystem aliases](#4-deprecated-legacy-filesystem-aliases)
5. [Deprecated legacy permission names](#5-deprecated-legacy-permission-names)
6. [Deprecated system information channel](#6-deprecated-system-information-channel)
7. [Legacy external web-app shortcuts](#7-legacy-external-web-app-shortcuts)
8. [Removed security and patch-date APIs](#8-removed-security-and-patch-date-apis)
9. [Removed host globals and private bridge state](#9-removed-host-globals-and-private-bridge-state)
10. [Migration checklist](#10-migration-checklist)

---

## 1. Migration rules

| Old surface | Current replacement | Notes |
|---|---|---|
| `nova:dialog:open` / `nova:dialog:save` | `novaOS.dialog.pickOpen` / `novaOS.dialog.pickSave` | `style:'system'` still selects the deprecated routes for compatibility. |
| `nova:vfs:*` channels | `nova:fs:*` channels | The handler names and modern permission/path rules apply. |
| `vfs:*` manifest permissions | `fs:*` manifest permissions | Legacy names map to `fs:access` or `fs:metadata`. |
| `nova:system:info` | `novaOS.ready.get()` for the launch snapshot; no full replacement for deprecated uptime | Read `securityPatch` and app/OS facts from the ready snapshot. |
| `nova:security:check` | None | Removed; do not use it as an OS security verdict or launch gate. |
| `minSecurityPatch` | None | Removed and no longer validated or enforced. |
| `NovaSecurityAPI` | None | Host-only and removed from app-facing runtime. |
| `window.__novaPrivateStore` | `novaOS.storage.*` or `novaOS.secrets.*` | Private implementation state is not an app contract. |
| `webapp_*` / `wa_*` shortcuts | A packaged `.novaapp` or `nova.browser.createView()` | These are built-in Web App Manager host shortcuts, not third-party app APIs. |

The following rules apply to every migration:

- Prefer `window.novaOS` for a v2 method that exists.
- Keep `window.nova` only for supported v1-only features such as appearance,
  files, overlays, wallpaper, Home, browser views, and app-to-app IPC.
- Use `nova.ipc(type, payload)` only for a documented channel that has no
  facade wrapper.
- Do not declare an unknown permission as a custom compatibility grant.
- Rebuild and reinstall the app after changing a manifest or permission name.
- Treat removal and deprecation as build-time migration issues, not runtime
  error handling you can ignore.

## 2. Retained v1 facade

`window.nova` remains supported for compatibility and contains some v1-only
surfaces. It is not evidence that every old Nova API is supported.

The v1 members that remain public include:

- Core IPC: `nova.ipc`, `nova.ipc.provide`, `nova.ipc.call`,
  `nova.ipc.broadcast`, and `nova.ipc.onBroadcast`
- App lifecycle: `nova.app.getInfo`, `nova.app.launch`,
  `nova.app.getLaunchOptions`, `nova.app.onLaunch`, and
  `nova.app.onStateChange`
- Files: `nova.files.open` and `nova.files.save`
- `nova.share`
- Data portability: `nova.data.export/import/backup/restore`
- Appearance: `nova.appearance.get/set/onChange`
- Host UI: `nova.contextMenu.*`, `nova.overlay.*`
- Default Home app: `nova.home.*`
- Wallpaper: `nova.wallpaper.set`
- Calendar and contacts: `nova.calendar.*`, `nova.contacts.*`
- App management: `nova.apps.*`
- Admin and mail: `nova.admin.*`, `nova.mail.*`
- Browser views: `nova.browser.createView`, `nova.browser.download`
- Runtime helpers: `nova.requestPermission`, `nova.openUrl`,
  `nova.openWith`, `nova.onEvent`, `nova.onBackgroundWake`,
  `nova.backgroundWakeDone`, `nova.stayAliveInBackground`,
  `nova.websocket`, and `nova.getUserMedia`

New code should use `window.novaOS` wherever that namespace exposes the same
operation. For example:

```js
// v2 preferred
const text = await window.novaOS.clipboard.readText();

// v1-only compatibility
const appearance = await window.nova.appearance.get();
```

See [`api-reference.md`](../reference/index.md) §§3–4 for exact v1/v2 signatures.

## 3. Deprecated file-picker routes

**Status:** Deprecated, retained.

`nova:dialog:open` and `nova:dialog:save` are older host-rendered file-picker
routes. They remain registered for compatibility, but new apps should use:

| Compatibility route | Current route |
|---|---|
| `nova:dialog:open` | `novaOS.dialog.pickOpen` or `nova:sysdialog:open` |
| `nova:dialog:save` | `novaOS.dialog.pickSave` or `nova:sysdialog:save` |
| `novaOS.dialog.pickOpen({ style:'system' })` | Explicitly selects `nova:dialog:open` legacy behavior |
| `novaOS.dialog.pickSave({ style:'system' })` | Explicitly selects `nova:dialog:save` legacy behavior |

The legacy routes are user-mediated and do not replace the permission
boundary. The picker only grants scoped access to files the user actively
chooses.

Compatibility example:

```js
try {
  const legacyResult = await window.nova.ipc('nova:dialog:open', {
    title: 'Open an existing document',
    accept: ['.txt', 'text/plain']
  });
  if (legacyResult.cancelled) console.log('User cancelled');
} catch (error) {
  console.warn(error.code, error.message);
}
```

Preferred new-app example:

```js
const result = await window.novaOS.dialog.pickOpen({
  title: 'Open an existing document',
  accept: ['.txt', 'text/plain'],
  multiple: false
});

if (!result.cancelled && result.file) {
  console.log(result.file.name);
}
```

The legacy routes do not gain current picker limits or schemas through their
compatibility wrappers. Reference the exact channel row in
[`api-reference.md`](../reference/index.md) §5.3 and keep migration code isolated
to existing apps.

### Failure modes

| Code | Meaning |
|---|---|
| `INVALID_ARGS` | Invalid picker options or malformed `accept` values |
| `PERMISSION_DENIED` | Selected file or folder is outside the accessible sandbox scope |
| `WRITE_ERROR` | Legacy save operation failed |
| `UNAVAILABLE` | Confirmation or picker service unavailable |
| `PICKER_ERROR` | V1-style picker failure |

## 4. Deprecated legacy filesystem aliases

**Status:** Legacy alias.

The following channels are resolved to their modern `nova:fs:*` handlers before
permission and path checks:

| Legacy channel | Current channel |
|---|---|
| `nova:vfs:read`, `vfs:read` | `nova:fs:read` |
| `nova:vfs:write`, `vfs:write` | `nova:fs:write` |
| `nova:vfs:delete`, `vfs:delete` | `nova:fs:delete` |
| `nova:vfs:list`, `vfs:list` | `nova:fs:list` |
| `nova:vfs:mkdir`, `vfs:mkdir` | `nova:fs:mkdir` |
| `nova:vfs:stat`, `vfs:stat` | `nova:fs:stat` |
| `nova:vfs:rename`, `vfs:rename` | `nova:fs:rename` |
| `nova:vfs:move`, `vfs:move` | `nova:fs:move` |
| `nova:vfs:metadata`, `nova:vfs:metedata`, `vfs:metadata`, `vfs:metedata` | `nova:fs:stat` |

Do not use payload behavior from an older documentation version as a migration
assumption. The payload and response become those of the modern handler.

```js
// Existing app compatibility only
try {
  await window.nova.ipc('nova:vfs:write', {
    path: '/data/notes.txt',
    content: 'legacy-compatible write'
  });
} catch (error) {
  console.warn(error.code, error.message);
}

// Preferred new app
await window.novaOS.fs.appdata.write('notes.txt', 'hello');
```

Modern paths, permissions, confirmation rules, and ownership checks are
documented in [`api-reference.md`](../reference/index.md) §§4.3 and 5.2.

## 5. Deprecated legacy permission names

**Status:** Legacy alias.

Older manifests may contain these names:

| Legacy permission | Current permission |
|---|---|
| `vfs:access`, `vfs:read`, `vfs:write`, `vfs:delete` | `fs:access` |
| `vfs:metadata` | `fs:metadata` |

Legacy permission names remain compatibility aliases. New manifests must use
the current names, because unknown permission strings are warnings rather than
custom grants.

```json
{
  "permissions": ["fs:access", "fs:metadata"]
}
```

Do not combine legacy and current names unless a compatibility build needs
both and you have intentionally verified behavior on old and current runtimes.
The runtime cannot grant access just because a legacy alias appears in an
unknown custom permission field.

See [`permissions.md`](./permissions/index.md) §4 for the exact filesystem permissions,
risk levels, prompts, and gate behavior.

## 6. Deprecated system information channel

**Status:** Deprecated, retained.

`nova:system:info` is a compatibility route originally exposed by an older app
bridge. It currently requires `system:info` and returns:

```js
const legacySystemInfoShape = {
  success: true,
  os: {
    version: '...',
    securityPatch: 'YYYY-MM-DD',
    username: '...',
    uptime: 12345
  }
};
console.log(legacySystemInfoShape.os.uptime);
```

The channel remains supported for existing apps, but no facade has been added
as a replacement for its complete shape.

```js
// Legacy compatibility
try {
  await window.nova.ipc('nova:system:info', {});
} catch (error) {
  console.warn(error.code, error.message);
}

// Preferred current startup snapshot
const snapshot = await window.novaOS.ready.get();
console.log(snapshot.appId, snapshot.osVersion, snapshot.securityPatch);
```

Migration guidance:

- Use `novaOS.ready.get()` for app identity, app permissions, optional
  permissions, OS version, security patch date, and username facts that the
  current snapshot exposes.
- Use `nova:system:info` only when an existing app must retain `uptime`.
- Do not rely on `username` through `nova:system:info` as a replacement for
  an account-management API.
- A missing `system:info` grant rejects the legacy channel with
  `PERMISSION_DENIED`.

`username` exposure and exact snapshot behavior are described in
[`api-reference.md`](../reference/index.md) §§2.3 and 5.26.

## 7. Legacy external web-app shortcuts

**Status:** Removed as a third-party app contract; retained in the built-in
Web App Manager host.

IDs such as `webapp_*` / `wa_*` are legacy URL-shortcut entries created by the
built-in Web App Manager. They:

- are not a `.novaapp` development target;
- do not expose a third-party manifest or app-level `device:*` grant layer;
- use trusted host guests and host-origin location/media prompts;
- are not an app-facing replacement for `nova.browser.createView()`.

Do not create or reference these IDs in a third-party `.novaapp` manifest.
Package local app assets for a normal app, or embed a supported live browser
view in a `.novaapp`:

```json
{
  "allowNestedWebview": true,
  "permissions": [
    "sandbox:nested-webview",
    "net:external"
  ]
}
```

```js
const browserElement = document.getElementById('browser');
if (browserElement) {
  const view = await window.nova.browser.createView({
    container: browserElement,
    url: 'https://example.com'
  });
  await view.destroy();
}
```

The nested view must hold the live `sandbox:nested-webview` grant and the
manifest opt-in. Navigation still needs the matching network permission.
Location/media site prompts are separate from app-level `device:*` grants.
See [`permissions.md`](./permissions/index.md) §2 and
[`api-reference.md`](../reference/index.md) §3.23.

### Unsupported private state

`window.__novaPrivateStore` is not a supported API. It is not guaranteed
between releases and must not be used for app persistence. Use
`novaOS.storage.*` for ordinary JSON state and `novaOS.secrets.*` for
credentials.

## 8. Removed security and patch-date APIs

**Status:** Removed.

The current runtime does not support:

| Removed surface | Former purpose | Current behavior |
|---|---|---|
| `nova:security:check` | Old app-to-host patch/compliance check | Channel is unsupported |
| `minSecurityPatch` manifest field | Launch-time patch-date gate | Field is removed and ignored |
| `NovaSecurityAPI` host global | Host patch-management helpers | Host-only API is unavailable to apps |
| Old `postMessage` security protocol | Compliance check from a sandboxed page | Protocol is removed; no app-facing replacement |
| Legacy 180-day permission patch policy | Automatic launch gate for selected sensitive permissions | Policy is not enforced |

### Removed manifest field

Do not add `minSecurityPatch` to a manifest:

```json
{
  "id": "com.example.passwordmanager",
  "name": "Password Manager",
  "version": "1.0.0",
  "entry": "index.html",
  "minSecurityPatch": "2026-03-01"
}
```

That field was historically interpreted as an ISO date. It could make much
older runtimes block launch or show an update prompt. It did not prove that an
app or OS was secure, and it is not used by the current runtime.

Older runtimes could also apply a rolling 180-day policy to manifests that
used any of:

- `fs:write`
- `fs:delete`
- `device:geolocation`
- `system:settings`
- `admin:system`

The current runtime does not apply that policy and does not map
`minSecurityPatch` to a launch result.

### Removed `postMessage` request

Older runtime code accepted a `nova:security:check` request carrying
`minPatchDate` and an optional `reason`. It returned a
`nova:security:result` response containing `compliant`, `current`, and
`required`.

That protocol is unsupported now. Calling `nova:security:check` or sending
the old `postMessage` payload does not perform a compliance check.

### Removed host global

Trusted OS code may have exposed `NovaSecurityAPI` with these former helpers:

| Removed method | Former behavior |
|---|---|
| `getCurrentPatchDate()` | Returned the reported patch date as a `Date` |
| `getCurrentPatchString()` | Returned `YYYY-MM-DD` |
| `recordPatch(isoDate)` | Updated the host patch value |
| `meetsRequirement(requiredDate)` | Compared two patch dates |
| `hasSensitivePermissions(permissions)` | Checked old sensitive permission names |
| `enforce(windowId, app, contentEl)` | Applied the old launch-time gate |

These members were host-runtime helpers, not supported app APIs.

## 9. Removed host globals and private bridge state

**Status:** Removed or unsupported for sandboxed apps.

Do not reference these as app-facing APIs:

| Name | Status | Migration |
|---|---|---|
| `NovaSecurityAPI` | Removed host global | Use no app patch-management API |
| `window.__novaPrivateStore` | Unsupported private state | Use `novaOS.storage.*` or `novaOS.secrets.*` |
| `window.__NOVA_APP_OPTIONS__` | Raw launch internals | Use `nova.app.getLaunchOptions()` |
| Private app-sandbox/bridge objects | Implementation details | Use `window.novaOS`, `window.nova`, or a documented `nova:*` channel |

`window.__NOVA_APP_OPTIONS__` is the only launch-internal name in this table
that has a supported facade; it is still not safe to read or mutate directly.

## 10. Migration checklist

Before treating an app as migrated:

1. Replace `nova:vfs:*` calls and `vfs:*` manifest permissions.
2. Replace `nova:dialog:*` usage unless the app intentionally maintains a
   compatibility-only branch.
3. Replace `nova:system:info` with `novaOS.ready.get()` unless uptime is
   genuinely required.
4. Remove `minSecurityPatch` and the old `postMessage` compliance protocol.
5. Remove references to `NovaSecurityAPI` and `window.__novaPrivateStore`.
6. Keep `webapp_*` / `wa_*` assumptions out of `.novaapp` manifests.
7. Rebuild, reinstall, and test denied, revoked, and grant-lifetime states.
8. Validate the package as described in [`build.md`](./build.md) and the
   manifest rules in [`guide.md`](./guide.md).

### Current patch-date access

The current runtime still reports a security patch date in the launch
snapshot:

```js
const { securityPatch } = await window.novaOS.ready.get();
const requiredPatch = '2026-03-01';

if (typeof securityPatch !== 'string' || securityPatch < requiredPatch) {
  console.log('Sensitive feature policy blocked by patch level');
}
```

This is only app-defined policy. `securityPatch` is a reported
`string | null`; the runtime does not enforce it as an OS-wide security
verdict. It does not verify patch contents, block launch, or replace
permission prompts.

### Cross-references

- API signatures and raw channels: [`api-reference.md`](../reference/index.md)
- Manifest fields and app lifecycle: [`guide.md`](./guide.md)
- Packaging and signing: [`build.md`](./build.md)
- Permission catalog and prompts: [`permissions.md`](./permissions/index.md)
- Runnable migration examples: [`examples.md`](./examples/index.md)
