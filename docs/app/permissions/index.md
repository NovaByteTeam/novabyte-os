# Permissions reference (.novaapp)

NovaByte OS apps use a catalog of **64 permissions in 11 categories**. Declare
needed permissions in the manifest, explain them in `permissionReasons`, and
handle denial as a normal app state. The complete catalog begins in §4.

A required permission goes in `permissions`; a point-of-use permission goes
in `optionalPermissions`. Low-risk permissions may be granted automatically
at launch. Other required permissions can be presented to the user before the
app opens. Optional permissions should be requested only when the related
feature is used.

Request a permission at runtime with
`window.novaOS.permissions.request(name, reason)` (v2, resolves to a boolean)
or `window.nova.requestPermission(name, reason)` (v1). See [`guide.md`](../guide.md)
for the project and manifest workflow, [`api-reference.md`](../../reference/index.md)
for API signatures and errors, and [`examples.md`](../examples/index.md) for recipes.

**Denial does not block launch.** Calls that need a permission reject with
`PERMISSION_DENIED`. Check the result of a runtime request and provide a
useful fallback when access is not granted.

## Contents

1. [How requesting works](#1-how-requesting-works)
2. [What the user sees](#2-what-the-user-sees)
3. [Grant lifetime](#3-grant-lifetime)
4. [The reference — all 64 permissions](#4-the-reference--all-64-permissions)
5. [Legacy `vfs:*` aliases](./legacy.md#5-legacy-vfs-aliases)
6. [Consolidated quick-reference table](./quick-reference.md#6-consolidated-quick-reference-table)

---

## 1. How requesting works

### Manifest declaration

```json
{
  "id": "com.example.notes",
  "permissions": ["fs:read:images", "system:app-launch"],
  "optionalPermissions": ["clipboard:read"],
  "permissionReasons": {
    "fs:read:images": "Show shared photos as note attachments.",
    "system:app-launch": "Open the image editor you choose.",
    "clipboard:read": "Read text when you choose Paste."
  }
}
```

- `permissions` lists capabilities the app needs. The OS may ask for consent
  at launch; low-risk permissions can be granted automatically.
- `optionalPermissions` is for features that are useful but not required to
  open the app. Request these when the user chooses the feature.
- `permissionReasons` maps each permission to a short explanation shown in
  the consent UI. Keep it specific and user-facing; the limit is 500
  characters.
- Unknown permission names are not custom permissions and will not grant
  access. Use only permissions from the catalog below.

### NXF unit permissions

With `nxf: 1`, a unit's `can` list can further restrict the app's declared
permissions. A call needs both the app's user grant and permission in the
active unit's allowlist. See [`nxf.md`](../nxf.md).

### Runtime request

```js
const allowed = await window.novaOS.permissions.request(
  'clipboard:read',
  'Read text when you choose Paste'
);

if (allowed) {
  const text = await window.novaOS.clipboard.readText();
  // Use the text for the Paste action.
}
```

Runtime prompts are rate-limited to discourage repeated prompts. After three
requests for the same permission in a 60-second window, further requests may
be denied without showing a dialog; use
`novaOS.permissions.checkRateLimited(name)` to check whether the app should
wait before asking again. The v2 request returns `true` when granted and
`false` when denied.

To read the LIVE state of a permission without prompting, use
`novaOS.permissions.query(name)` → `'granted' | 'denied' | 'prompt'` (raw
channel: `nova:permissions:query`). It needs no permission of its own, only
ever answers about the caller's own grants, and never shows a dialog, so it is
safe to call in render paths:

```js
const state = await window.novaOS.permissions.query('clipboard:read');
// 'granted' | 'denied' | 'prompt'
if (state === 'prompt') {
  // A runtime request would show the consent dialog now.
  const allowed = await window.novaOS.permissions.request(
    'clipboard:read', 'Read text when you choose Paste'
  );
  // render your paste button as enabled/disabled per `allowed`
} else {
  // render the paste button only when state === 'granted'
}
```

`'prompt'` means neither granted nor explicitly denied. This is distinct from
`ready.get()`, whose `permissions`/`optionalPermissions` arrays are a
LAUNCH-TIME snapshot: they do not reflect revocations or runtime grants made
after launch, which is exactly what `query()` reads.

To read the LIVE state of a permission without prompting, use
`novaOS.permissions.query(name)` → `'granted' | 'denied' | 'prompt'` (raw
channel: `nova:permissions:query`). It needs no permission of its own, only
ever answers about the caller's own grants, and never shows a dialog, so it is
safe to call in render paths:

```js
const state = await window.novaOS.permissions.query('clipboard:read');
// 'granted' | 'denied' | 'prompt'
if (state === 'prompt') {
  // A runtime request would show the consent dialog now.
  const allowed = await window.novaOS.permissions.request(
    'clipboard:read', 'Read text when you choose Paste'
  );
  // render your paste button as enabled/disabled per `allowed`
} else {
  // render the paste button only when state === 'granted'
}
```

`'prompt'` means neither granted nor explicitly denied. This is distinct from
`ready.get()`, whose `permissions`/`optionalPermissions` arrays are a
LAUNCH-TIME snapshot: they do not reflect revocations or runtime grants made
after launch, which is exactly what `query()` reads.

To read the LIVE state of a permission without prompting, use
`novaOS.permissions.query(name)` → `'granted' | 'denied' | 'prompt'` (raw
channel: `nova:permissions:query`). It needs no permission of its own, only
ever answers about the caller's own grants, and never shows a dialog, so it is
safe to call in render paths:

```js
const state = await window.novaOS.permissions.query('clipboard:read');
// 'granted' | 'denied' | 'prompt'
if (state === 'prompt') {
  // A runtime request would show the consent dialog now.
  const allowed = await window.novaOS.permissions.request(
    'clipboard:read', 'Read text when you choose Paste'
  );
  // render your paste button as enabled/disabled per `allowed`
} else {
  // render the paste button only when state === 'granted'
}
```

`'prompt'` means neither granted nor explicitly denied. This is distinct from
`ready.get()`, whose `permissions`/`optionalPermissions` arrays are a
LAUNCH-TIME snapshot: they do not reflect revocations or runtime grants made
after launch, which is exactly what `query()` reads.

To read the LIVE state of a permission without prompting, use
`novaOS.permissions.query(name)` → `'granted' | 'denied' | 'prompt'` (raw
channel: `nova:permissions:query`). It needs no permission of its own, only
ever answers about the caller's own grants, and never shows a dialog, so it is
safe to call in render paths:

```js
const state = await window.novaOS.permissions.query('clipboard:read');
// 'granted' | 'denied' | 'prompt'
if (state === 'prompt') {
  // A runtime request would show the consent dialog now.
  const allowed = await window.novaOS.permissions.request(
    'clipboard:read', 'Read text when you choose Paste'
  );
  // render your paste button as enabled/disabled per `allowed`
} else {
  // render the paste button only when state === 'granted'
}
```

`'prompt'` means neither granted nor explicitly denied. This is distinct from
`ready.get()`, whose `permissions`/`optionalPermissions` arrays are a
LAUNCH-TIME snapshot: they do not reflect revocations or runtime grants made
after launch, which is exactly what `query()` reads.

`fs:access` is special access: apps cannot prompt for it. The user enables or
revokes it in App Manager. Some other features also require a manifest opt-in
in addition to a permission grant; those conditions are called out in the
relevant entries below.

### Consent mode matrix

Use the narrowest declaration and prompt mode that matches the feature:

| Situation | Manifest action | User-visible behavior |
|---|---|---|
| Required low-risk capability | List in `permissions` | May be granted silently at launch, unless previously denied or revoked |
| Required sensitive capability | List in `permissions` | May show the launch consent prompt |
| Point-of-use capability | List in `optionalPermissions` | Request only when the feature is invoked |
| Settings-only special access | Do not call a runtime prompt | The user enables/revokes it in App Manager; `fs:access` is the documented example |
| Dual-gate opt-in | Add the permission and the named manifest opt-in | Both the manifest opt-in and live grant must be present |
| Browser-origin consent | Hold the app-level `device:*` grant | A separate trusted host Allow/Block modal controls the HTTP(S) origin; app grant does not persist the site decision |
| Root access | Required `permissions`, packaged `unrestrictedEntry`, device settings, and user acknowledgement | Critical host-tier execution; never use as a normal app permission |

Already-granted runtime calls are not prompt attempts and are not held back by
the permission-prompt burst limiter. Excess ungranted attempts can be silently
denied after the burst, so call `checkRateLimited(permission)` and surface a
useful waiting/retry state instead of repeatedly requesting consent.

### Denial and revocation fallback

Denial does not block launch. A protected call rejects with
`PERMISSION_DENIED`; for a feature with extra gates it may also reject for an
opt-in, state, or account prerequisite listed in the API row.

Fallback behavior:

- disable only the affected feature and explain why;
- retain unrelated app features;
- re-check before retrying rather than caching a one-time `true` as permanent;
- remove or stop sensitive event subscriptions after revocation;
- re-register nested-view, popup, network, media, or filesystem authorization
  after the app or sandbox is recreated;
- use `false` from a runtime permission request as a normal state, not as an
  exception or launch failure.

### Where users manage grants

Open **App Manager → Apps**, select the app, and choose **Permissions**. Use
the app's permission toggles there. Developer-only permission tools are for
local testing and are not part of an app's consent flow.

---

## 2. What the user sees

A permission prompt identifies the permission, your app, the reason supplied
by the app, and the risk level. The user can allow or deny it. If you omit a
reason, the UI uses a generic fallback; provide a meaningful reason for every
permission instead.

Low-risk permissions can be granted silently during launch. `fs:access` is
managed through App Manager rather than an app prompt. `system:root` is
exceptionally privileged: the app runs outside the normal sandbox and the
prompt includes an explicit warning and acknowledgement.

Do not treat consent as guaranteed. Users can deny or later revoke a grant;
show a useful explanation and leave unrelated app features available.

### Browser and webview site-origin prompts

The Browser app and selected webview guests have a second, browser-style
permission layer for **location** and **camera/microphone**. It is separate
from an app's `device:*` permission grant:

1. The host checks any required app-level device grants.
2. When those grants are present, the host displays its own Allow/Block modal
   naming the requesting HTTP(S) origin.
3. Only an explicit Allow resolves the Chromium webview request as allowed.
   Block, dismissal, an invalid origin, a missing host modal, or a prompt
   failure denies the request.

The modal is created by the trusted NovaByte host; site content cannot draw
or answer it itself. A site's Allow does **not** create or persist an app
permission grant, and an app-level grant alone does not mean that a site has
been allowed.

The scope differs by surface:

| Surface | Site prompt behavior |
|---|---|
| Browser app | Prompts for geolocation and media when the corresponding Browser setting is enabled. Decisions are per origin and permission for the Browser session; changing a setting clears that permission's remembered decisions. |
| Built-in Web App Manager shortcut (`webapp_*` / `wa_*`) | Its trusted host guest prompts by origin for location/media. These legacy shortcuts have no `.novaapp` manifest or per-app `device:*` grant layer. |
| App Manager-launched `.novaapp` with `type: "webapp"` | Prompts only after the app has the relevant app-level device grant. |
| Nested view made with `nova.browser.createView()` | Prompts through the host after the containing app has the relevant device grant. The `sandbox:nested-webview` grant and manifest opt-in remain separate requirements for creating the view. |
| Ordinary sandboxed app page | Does not receive this site prompt. Direct page geolocation remains denied; use `novaOS.geolocation.getCurrentPosition()`. A generic media request is allowed for exactly the device(s) the app was just authorized for through the facade (`novaOS.media.getUserMedia`, `nova.getUserMedia`); a request that did not come through the facade needs both camera and microphone grants. |

For app-managed guests, the host requires `device:geolocation` before
prompting for location. The site must use HTTPS; HTTP geolocation is denied
without a prompt. The native media permission event does not identify whether
the site requested a camera, microphone, or both. The host therefore uses the
device authorization the facade has just recorded (a short-lived lease from
`nova:device:camera` / `nova:device:microphone`): an app holding only
`device:microphone` can capture audio, and one holding only `device:camera`
can capture video, before the site prompt is shown. A generic media request
with no such authorization still needs **both** grants. Chromium's own secure-context restrictions still apply
to media capture. Browser and the built-in Web App Manager are trusted host
surfaces rather than `.novaapp` guests; their origin prompts do not depend on
an app manifest's `device:*` grants.

Decisions are held for the lifetime of the relevant Browser session or
webview guest, not stored as permanent site settings. Concurrent prompts for
the same origin and permission share one modal; later requests reuse that
guest's decision. Destroying and recreating a guest starts a fresh decision
scope. If the event URL is blank or `about:blank`, the host can use the
current guest URL; if it still cannot identify a valid HTTP(S) origin, it
denies the request.

See [`examples.md`](../examples/nested-webview.md#16-nested-webview--an-in-app-browser-view)
for the nested-view app-grant and navigation flow.

---

## 3. Grant lifetime

Permission grants are associated with an app identity and its signing owner.
A normal update signed by the same owner can retain grants; a different or
unverified signer does not inherit the previous owner's grants. Uninstalling
an app removes its grants. Users may revoke permissions at any time, so check
and handle `PERMISSION_DENIED` when using a protected API rather than relying
on an earlier prompt — and re-read the current state with
`novaOS.permissions.query(name)` instead of caching a one-time `true`; it
answers `'denied'` after a revocation and `'granted'` after a runtime grant,
while `ready.get()`'s snapshot stays frozen at launch.

Special permissions may have different grant rules. In particular,
`fs:access` is controlled in App Manager, and Root Access is an explicit user
choice with additional device requirements. See the relevant entries below.

---

## 4. The reference — all 64 permissions

Grouped by the 11 catalog categories: filesystem 9, network 4, email 4,
calendar 3, contacts 3, device 9, data 3, apps 1, system 21, admin 4, and
sandbox 3 — **64 entries** total. The risk distribution is low 11, medium 20,
high 18, and critical 15.

Each entry describes what the permission enables and any additional limits
or consent requirements. See [`api-reference.md`](../../reference/index.md) for the
method signatures and API-specific errors.

### Catalog categories

- [filesystem (6)](catalog-filesystem.md)
- [network (4)](catalog-network.md)
- [email (4)](catalog-email.md)
- [calendar (3)](catalog-calendar.md)
- [contacts (3)](catalog-contacts.md)
- [device (6)](catalog-device.md)
- [data (3)](catalog-data.md)
- [apps (1)](catalog-apps.md)
- [system (16)](catalog-system.md)
- [admin (4)](catalog-admin.md)
- [sandbox (3)](catalog-sandbox.md)
