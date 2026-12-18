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
or `window.nova.requestPermission(name, reason)` (v1). See [`guide.md`](guide.md)
for the project and manifest workflow, [`api-reference.md`](api-reference.md)
for API signatures and errors, and [`examples.md`](examples.md) for recipes.

**Denial does not block launch.** Calls that need a permission reject with
`PERMISSION_DENIED`. Check the result of a runtime request and provide a
useful fallback when access is not granted.

## Contents

1. [How requesting works](#1-how-requesting-works)
2. [What the user sees](#2-what-the-user-sees)
3. [Grant lifetime](#3-grant-lifetime)
4. [The reference — all 64 permissions](#4-the-reference--all-64-permissions)
5. [Legacy `vfs:*` aliases](#5-legacy-vfs-aliases)
6. [Consolidated quick-reference table](#6-consolidated-quick-reference-table)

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
active unit's allowlist. See [`nxf.md`](nxf.md).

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

See [`examples.md`](examples.md#16-nested-webview--an-in-app-browser-view)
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
or consent requirements. See [`api-reference.md`](api-reference.md) for the
method signatures and API-specific errors.

### filesystem (6)

### `fs:access` — Risk: critical — Category: filesystem
- **User-visible label:** "Manage all files"
- **What it unlocks:** broad access to shared files and folders through the filesystem and media APIs. It does not grant access to another app's private data.
- **Extra gates:** none — but see the request flow below.
- **How to request:** this permission cannot be requested from app code. Listing it in the manifest does not trigger a prompt. The user enables or revokes it in App Manager → Apps → your app → Permissions.
- **Working example:**
  ```js
  // Only after the user turned on "Manage all files" in
  // App Manager → Apps → your app → Permissions:
  const files = await novaOS.fs.list('shared:/Documents');
  await novaOS.fs.write('shared:/Documents/notes.txt', 'hello');
  ```
- **What the user sees:** no dialog, ever. Only the **Manage all files**
  toggle in App Manager → Apps → your app → Permissions; users can enable or
  revoke it there.
- **On denial:** the app retains its private files and picker-granted access;
  operations on other shared files require this special access or an
  applicable media permission.
- **Limits tied to this permission:** none specific to the grant; filesystem roots stay protected (`PROTECTED_LOCATION` on delete of roots); picker-mediated host files remain capped at 10 MB per read/write.
- **Overlap guidance:** request this only for real file managers. For showing media use `fs:read:images`/`fs:read:video`/`fs:read:audio`; for names and sizes only, `fs:metadata`.

### `fs:metadata` — Risk: medium — Category: filesystem
- **User-visible label:** "Read shared file metadata"
- **What it unlocks:** metadata (name/size/mime/modified) of shared-tree nodes through `nova:fs:stat`, `nova:fs:list`, and `nova:media:query` — `canReadMetadata` adds this grant on top of owned/picked/fs:access paths. Also satisfies the `fs:watch` folder-access parity check.
- **Extra gates:** none.
- **How to request:** manifest (`permissions` prompts at launch) and/or runtime `nova.requestPermission('fs:metadata', reason)`.
- **Working example:**
  ```js
  const st = await novaOS.fs.stat('shared:/Photos');
  ```
- **What the user sees:** standard dialog — "Read shared file metadata" — Requested by **{appName}** · reason block · Risk · MEDIUM · filesystem · Deny / Allow (Enter = Allow).
- **On denial:** app runs; `nova:fs:stat`/`list` on shared (non-owned) paths reject with `PERMISSION_DENIED`. Own `/data/<appId>/` metadata needs no grant.
- **Limits tied to this permission:** none documented for metadata reads.
- **Overlap guidance:** prefer this over `fs:access` when you only list/inspect files; prefer the media grants when you need actual bytes.

### `fs:watch` — Risk: low — Category: filesystem
- **User-visible label:** "Get notified when your files change"
- **What it unlocks:** `nova:fs:watch` — the permission required for file watching. Facade `novaOS.fs.watch(path, callback)` returns `{watcherId, path, unwatch}`; change pushes arrive as `nova:fs:changed` with `{watcherId, path, kind: 'created'|'changed'|'deleted', timestamp}`. Use the returned `unwatch` method to stop watching; revoking `fs:watch` or the target's read access stops an existing watcher.
- **Extra gates:** per-path read rules in the handler ("watching is reading"): folders need owned OR `fs:access` OR `fs:metadata` OR any of `fs:read:images`/`fs:read:video`/`fs:read:audio`; files need `canReadFileContents`.
- **How to request:** manifest declaration is auto-granted at launch with no dialog (low risk, unless previously revoked); runtime request shows the standard dialog.
- **Working example:**
  ```js
  const w = await novaOS.fs.watch('shared:/Documents', (e) => {
    console.log(e.kind, e.path);       // created | changed | deleted
  });
  // later: await w.unwatch;
  ```
- **What the user sees:** no dialog at launch (silent auto-grant); runtime request shows "Get notified when your files change" with the standard anatomy.
- **On denial:** app runs; `nova:fs:watch` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** max **8 watchers per app** (`RATE_LIMITED` 'Max 8 watchers per app'); poll every 2000 ms, debounce 300 ms; max **60 pushes per minute** per app (rate-limited events are coalesced, not queued); watcherId pattern `^w_[a-z0-9_]{4,64}$`.
- **Overlap guidance:** purely reactive — it grants no new read access. Pair it with whichever read grant already covers the watched path; don't reach for `fs:access` just to watch.

### `fs:read:images` — Risk: medium — Category: filesystem
- **User-visible label:** "Read shared images"
- **What it unlocks:** reading image-MIME files from the shared tree via `nova:fs:read` (facades `novaOS.fs.read(path)`, `novaOS.fs.shared.read(path)`) and `nova:media:query` — the per-media branch of `canReadFileContents`. Also counts for the `fs:watch` folder parity check.
- **Extra gates:** per-MIME match enforced by the API; file and media access depends on the selected path and file type.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const photo = await novaOS.fs.read('shared:/Photos/cat.jpg');
  ```
- **What the user sees:** standard dialog — "Read shared images" · reason · Risk · MEDIUM · filesystem.
- **On denial:** the app runs; shared-image reads reject with
  `PERMISSION_DENIED`. Own files and user-picked files remain available.
- **Limits tied to this permission:** none documented for media reads (the 10 MB cap applies to the separate host-picker flow).
- **Overlap guidance:** vs `fs:access` — this is scoped to one media type on the shared tree; request the narrowest grant that covers your feature.

### `fs:read:video` — Risk: medium — Category: filesystem
- **User-visible label:** "Read shared videos"
- **What it unlocks:** same surface as `fs:read:images` but for video MIME types: `nova:fs:read` / `novaOS.fs.read` / `novaOS.fs.shared.read` and `nova:media:query`; counts for `fs:watch` folder parity.
- **Extra gates:** per-MIME match by the API.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const clip = await novaOS.fs.read('shared:/Movies/clip.mp4');
  ```
- **What the user sees:** standard dialog — "Read shared videos" · reason · Risk · MEDIUM · filesystem.
- **On denial:** app runs; shared-video reads reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** pick per media type; declare all three media grants only if you genuinely index the whole shared library.

### `fs:read:audio` — Risk: medium — Category: filesystem
- **User-visible label:** "Read shared audio"
- **What it unlocks:** same surface as `fs:read:images` but for audio MIME types: `nova:fs:read` / `novaOS.fs.read` / `novaOS.fs.shared.read` and `nova:media:query`; counts for `fs:watch` folder parity.
- **Extra gates:** per-MIME match by the API.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const track = await novaOS.fs.read('shared:/Music/track.mp3');
  ```
- **What the user sees:** standard dialog — "Read shared audio" · reason · Risk · MEDIUM · filesystem.
- **On denial:** app runs; shared-audio reads reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** see `fs:read:images`.

### `fs:persist-handles` — Risk: medium — Category: filesystem
- **User-visible label:** "Remember files you picked"
- **What it unlocks:** `nova:fs:retainHandle`, `nova:fs:listHandles`, `nova:fs:releaseHandle` — facades `novaOS.fs.retainHandle(id, purpose?)`, `listHandles()`, `releaseHandle(handleId)`. Retaining persists a user-picked file id per `(uid, appId, signer)` across restarts: on the next launch the retained ids rehydrate into the sandbox's `pickedFileIds`, so `nova:fs:read` and `nova:fs:write` honor them exactly like a fresh pick. `listHandles()` returns `{handleId, id, purpose, retainedAt}[]`.
- **Extra gates:** only an id that is in this session's `pickedFileIds` — a file the user actually picked — can be retained (`INVALID_ARGS` otherwise); the store is keyed per `(uid, appId, signer)` so a re-signed or renamed build inherits nothing.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const pick = await novaOS.dialog.pickOpen({ accept: '.json' });
  // pick: { file: { id, name, mimeType, size, path } }
  await novaOS.fs.retainHandle(pick.file ? pick.file.id : 'file-1', 'Project file');
  // next launch, before first read:
  const handles = await novaOS.fs.listHandles();
  // handles: { handleId, id, purpose, retainedAt }[]
  if (handles[0]) {
    const file = await novaOS.fs.read({ id: handles[0].id }); // file.data
    await novaOS.fs.releaseHandle(handles[0].handleId);
  }
  ```
- **What the user sees:** standard dialog — "Remember files you picked" · reason · Risk · MEDIUM · filesystem.
- **On denial:** app runs; `retainHandle` rejects with `PERMISSION_DENIED`; picked-file access stays session-only, so re-pick after relaunch (a picked id is not a durable token).
- **Limits tied to this permission:** **32 retained handles per app** (`RATE_LIMITED` 'Max 32 retained file handles per app'); `purpose` ≤ 200 characters.
- **Overlap guidance:** vs `fs:access` — retention re-establishes access to the *specific* files the user picked, never the whole shared tree; pair with `fs:watch` for watchers that survive restarts.

### `fs:write:media` — Risk: medium — Category: filesystem
- **User-visible label:** "Save media to shared folders"
- **What it unlocks:** direct `nova:fs:write` and `nova:fs:mkdir` inside `shared:/Pictures`, `shared:/Music`, and `shared:/Videos` (and subfolders) for **matching MIME types** — `image/*` into Pictures, `audio/*` into Music, `video/*` into Videos — without `fs:access` and without a save dialog. A create matches on the caller-supplied `mimeType` (raw channel) or the filename extension (`.png` → `image/png`); an update matches on the node's existing MIME type, so a media editor may overwrite `shared:/Pictures/cat.jpg` but not `shared:/Pictures/notes.txt`.
- **Extra gates:** MIME-family match per folder; the three shared media folders only — every other shared path keeps the ordinary rules (`fs:access`, a pick, or a save dialog).
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  // Facade: the filename extension infers the media family.
  await novaOS.fs.write('shared:/Pictures/cover.png', '<PNG bytes>');
  await novaOS.fs.write('shared:/Music/track.wav', '<WAV bytes>');
  // Folders for a project:
  await novaOS.fs.mkdir('shared:/Pictures', 'Trip2026');
  ```
- **What the user sees:** standard dialog — "Save media to shared folders" · reason · Risk · MEDIUM · filesystem.
- **On denial:** app runs; writes into those folders reject with `PERMISSION_DENIED` and fall back to the ordinary shared-tree rules (the picker/save dialog still works grant-free).
- **Limits tied to this permission:** none specific to the grant beyond the MIME-family match; write content follows the normal serialization rules.
- **Overlap guidance:** vs `fs:access` — this is the narrow camera-app shape (save my media where the user expects it); request it instead of full file management when that is the whole feature.

### `fs:trash` — Risk: medium — Category: filesystem
- **User-visible label:** "Manage the Trash"
- **What it unlocks:** the host Trash/Recycle Bin service — `nova:fs:trash:list`, `nova:fs:trash:restore`, `nova:fs:trash:empty` — facades `novaOS.fs.trash.{list, restore, empty}`. `list()` returns `{id, name, type, mimeType, size, parentId}[]`; `restore(id)` moves a trashed node back toward its original parent (Desktop fallback when that parent no longer exists); `empty()` permanently deletes everything in Trash.
- **Extra gates:** `empty` asks the user to confirm host-side (`UNAVAILABLE` 'User confirmation is required to empty Trash' when confirmation is unavailable; dismiss resolves `{cancelled:true}`).
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const items = await novaOS.fs.trash.list();
  if (items[0]) await novaOS.fs.trash.restore(items[0].id);
  // else: await novaOS.fs.trash.empty();  // asks first
  ```
- **What the user sees:** standard dialog — "Manage the Trash" · reason · Risk · MEDIUM · filesystem; plus the host confirm before an empty.
- **On denial:** app runs; all three channels reject with `PERMISSION_DENIED`. Deleting your *own* files still lands them in Trash (`deleteToTrash`) without any grant — this permission is only for *managing* the bin.
- **Limits tied to this permission:** none documented beyond the confirm.
- **Overlap guidance:** vs `fs:access` — trash management is its own narrow grant (restore/empty); full file managers want both.

### network (4)

### `net:internal` — Risk: high — Category: network
- **User-visible label:** "Internal network"
- **What it unlocks:** network requests to internal destinations such as
  localhost or private-network services, as well as internal WebSocket
  destinations when used with `net:websocket`. Embedded browser views also
  need this grant to navigate to internal destinations. Public and internal
  destinations are checked separately; request only the access your app uses.
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  // The patched window.fetch rides nova:net:fetch transparently:
  const res = await fetch('https://api.novabyte.internal/v1/state');
  ```
- **What the user sees:** standard dialog — "Internal network" · reason · Risk · HIGH · network.
- **On denial:** the app runs; requests to internal destinations reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** request bodies are limited to **16 MiB** by default; responses are limited to **8 MiB**; each request times out after **15 s**; methods limited to GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS; http/https only; cloud-metadata hosts (169.254.169.254, fd00:ec2::254) hard-denied.
- **Overlap guidance:** vs `net:external` — the OS checks the destination and requires the matching permission. An app that only talks to LAN/localhost services needs only `net:internal`; a public-internet app needs only `net:external`; a hybrid needs both.

### `net:external` — Risk: low — Category: network
- **User-visible label:** "Public internet access"
- **What it unlocks:** `nova:net:fetch` to **public** destinations (external branch routes through the server proxy `/api/proxy`); also satisfies the nested-webview navigation gate for external URLs. The app page's patched `window.fetch`, `XMLHttpRequest`, and `navigator.sendBeacon` all ride this channel. **Auto-granted to web apps at boot**.
- **Extra gates:** none.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:** `const response = await fetch('https://api.example.com/data');`
- **What the user sees:** no dialog at launch (silent auto-grant, low risk); runtime request shows "Public internet access" with the standard anatomy.
- **On denial:** app runs; external fetches reject with `PERMISSION_DENIED`; proxy failures surface as `NETWORK_ERROR`.
- **Limits tied to this permission:** request body ≤ **16 MiB** by default (ledger `httpBodyBytes`); response body ≤ **8 MiB**; fetch timeout **15 s**; method/protocol allowlists; metadata hosts blocked; public HTTP requests and HTTPS-to-HTTP redirects are refused by both the app bridge and server proxy; private/internal destinations retain their separate permission rules.
- **Overlap guidance:** see `net:internal`.

### `net:websocket` — Risk: low — Category: network
- **User-visible label:** "Public WebSocket connections"
- **What it unlocks:** `nova:net:websocket` — facades `nova.websocket(url, protocols)` and `novaOS.net.websocket(url, protocols)` return a handle `{wsId, readyState, onMessage, onError, onClose, send(data), close(code, reason)}`. The raw `nova:net:ws:send` and `nova:net:ws:close` channels operate only on sockets owned by the calling app. Subscribing to the mirrored OS-bus events `nova:net:ws:message|error|close` requires this grant; these names are not sensitive events, so `system:events` is not additionally required. Revoking this grant closes existing sockets; revoking `net:internal` closes existing internal-destination sockets. **Auto-granted to web apps at boot**.
- **Extra gates:** `ws:`/`wss:` URLs only; credentials embedded in the URL rejected; **internal destinations additionally require `net:internal`**.
- **How to request:** manifest declaration is auto-granted at launch; runtime request shows the standard dialog.
- **Working example:**
  ```js
  const ws = await nova.websocket('wss://socket.example.com/feed');
  ws.onMessage((frame) => render(frame));
  await ws.send({ subscribe: 'prices' });
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Public WebSocket connections" with the standard anatomy.
- **On denial:** app runs; `nova:net:websocket` rejects with `PERMISSION_DENIED`; ws event subscription fails with `PERMISSION_DENIED` and no subscription is created.
- **Limits tied to this permission:** at most **4 concurrent sockets per app**, outbound frames ≤ **1 MiB**, and **30 sends/s per app**; a socket must open within **10 s**. Incoming frames larger than the limit close the socket.
- **Overlap guidance:** independent of `net:external` (an HTTPS fetch grant does not cover sockets). External WebSockets require WSS; request `net:internal` too if your socket endpoints are private/first-party and use WS.

### `vpn:provider` — Risk: critical — Category: network
- **User-visible label:** "Set up a device VPN"
- **What it unlocks:** `nova.vpn.registerProvider(config)`, `nova.vpn.removeProvider`, and `nova.vpn.getStatus` (also available under `novaOS.vpn`). Registration accepts a restricted WireGuard profile (up to 16 KiB). The app cannot activate its tunnel: the user selects an installed provider and connects it from Settings → VPN → Device VPN.
- **Extra gates:** only installed sandboxed apps can register a provider. The profile is restricted, and only the user can activate it in Settings. App-mediated HTTP and WebSocket traffic uses the active tunnel; requests fail if the required route is unavailable.
- **How to request:** declare in `permissions` or request at runtime with `nova.requestPermission('vpn:provider', reason)`.
- **Working example:**
  ```js
  await nova.vpn.registerProvider(wireGuardConfig);
  const state = await nova.vpn.getStatus(); // { registered, active }
  ```
- **What the user sees:** a critical-risk permission prompt. Connecting and disconnecting are separate user-controlled actions in Settings.
- **On denial or revocation:** registration rejects with `PERMISSION_DENIED`; revocation removes the provider profile and disconnects its tunnel.
- **Limits tied to this permission:** one active provider at a time; current routing supports IPv4 destinations and app-mediated HTTP/WebSocket traffic only. Private destinations are denied by the network broker.
- **Overlap guidance:** `vpn:provider` is separate from `net:external` and `net:websocket`; providers still need the corresponding network grants for their own network requests.

### email (4)

### `mail:read` — Risk: high — Category: email
- **User-visible label:** "Read emails"
- **What it unlocks:** `nova:mail:read` with actions `folders | message (uid) | search (query) | account | messages (folder/page/limit)` — proxied to `/api/email/*` with the app identity attached. The v1 `nova.mail.*` read methods and the mirrored `novaOS.mail.*` methods wrap this channel.
- **Extra gates:** an email account must already be connected in the Email app, else every call fails `UNAVAILABLE` 'No email account connected — open the Email app and connect an account first'.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const hits = await nova.ipc('nova:mail:read', {
    action: 'search', query: 'invoice'
  });
  ```
- **What the user sees:** standard dialog — "Read emails" · reason · Risk · HIGH · email.
- **On denial:** app runs; `nova:mail:read` rejects with `PERMISSION_DENIED`. Invalid payloads give `INVALID_ARGS` (`uid is required for action "message"`, `query is required for action "search"`).
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** vs `mail:write`/`send`/`delete` — read is the only non-destructive mail grant; request the others only for compose/send/destruction features.

### `mail:write` — Risk: critical — Category: email
- **User-visible label:** "Compose emails"
- **What it unlocks:** `nova:mail:write` (actions `preview` — HTML render preview — and `batch` with op `read` or `move`; a delete op is deliberately impossible via this channel) **and** `nova:mail:session` (actions `connect | disconnect | restore`; `connect` requires `type, host, user, pass`, plaintext refused with 'Plaintext connections are not supported'). Credential-bearing operations stay by design.
- **Extra gates:** same connected-account requirement as `mail:read`.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await nova.mail.connect({
    type: 'imap', host: 'imap.example.com',
    user: 'a@example.com', pass: '•••'
  });
  ```
- **What the user sees:** standard dialog — "Compose emails" · reason · Risk · CRITICAL · email.
- **On denial:** app runs; `nova:mail:write` / `nova:mail:session` reject with `PERMISSION_DENIED`; `INVALID_ARGS` for missing `uids`/`dest`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** this is compose/session, not sending — sending needs `mail:send`, destruction needs `mail:delete`.

### `mail:send` — Risk: critical — Category: email
- **User-visible label:** "Send emails"
- **What it unlocks:** `nova:mail:send` (facade `nova.mail.send` / `novaOS.mail.send`) — forwards `to` (required), `to/cc/bcc/subject/text/html`, and `smtpHost` (**required**: 'smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)'. to `/api/email/send`.
- **Extra gates:** same connected-account requirement.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await nova.mail.send({
    to: 'team@example.com', smtpHost: 'smtp.example.com',
    subject: 'Weekly report', text: 'All charts attached.'
  });
  ```
- **What the user sees:** standard dialog — "Send emails" · reason · Risk · CRITICAL · email.
- **On denial:** app runs; `nova:mail:send` rejects with `PERMISSION_DENIED`; missing `to`/`smtpHost` give `INVALID_ARGS`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** keep separate from `mail:write` — a draft composer that never sends should not hold `mail:send`.

### `mail:delete` — Risk: critical — Category: email
- **User-visible label:** "Delete emails"
- **What it unlocks:** `nova:mail:delete` — `uids:string[]` must be non-empty; posts `{op:'delete',uids:string[],folder:string}` to `/api/email/batch`; responds `{success:boolean,deleted:number}`.
- **Extra gates:** same connected-account requirement.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const res = await nova.ipc('nova:mail:delete', { uids: [42, 43] });
  // { success: true, deleted: 2 }
  ```
- **What the user sees:** standard dialog — "Delete emails" · reason · Risk · CRITICAL · email.
- **On denial:** app runs; `nova:mail:delete` rejects with `PERMISSION_DENIED`; empty/missing `uids` gives `INVALID_ARGS` 'uids array is required'.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** the destructive sibling of `mail:read`; deleting is not possible through `mail:write`'s batch channel by design.

### calendar (3)

### `calendar:read` — Risk: medium — Category: calendar
- **User-visible label:** "Read calendar"
- **What it unlocks:** `nova:calendar:read` — facades `nova.calendar.list` / `novaOS.calendar.list`. Returns **all** events from the shared host store (`calendar_events_v2`) — there is no per-app scoping (Android-style shared provider).
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const events = await nova.calendar.list();
  ```
- **What the user sees:** standard dialog — "Read calendar" · reason · Risk · MEDIUM · calendar.
- **On denial:** app runs; `nova:calendar:read` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** read-only view of the shared calendar; write/delete are separate grants.

### `calendar:write` — Risk: high — Category: calendar
- **User-visible label:** "Edit calendar"
- **What it unlocks:** `nova:calendar:write` — facades `nova.calendar.save(event)` / `novaOS.calendar.save(event)`; upsert by id; saves emit `calendar:updated`.
- **Extra gates:** sanitizer requires a non-empty `title` and a `date` matching `/^\d{4}-\d{2}-\d{2}$/`; `color` must be one of 8 frozen colors; else `INVALID_EVENT` 'Event must have a title and a YYYY-MM-DD date'.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await nova.calendar.save({
    id: 'evt_1', title: 'Ship 1.2.0', date: '2026-12-01'
  });
  ```
- **What the user sees:** standard dialog — "Edit calendar" · reason · Risk · HIGH · calendar.
- **On denial:** app runs; `nova:calendar:write` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** upsert only — removal needs `calendar:delete`.

### `calendar:delete` — Risk: high — Category: calendar
- **User-visible label:** "Delete calendar events"
- **What it unlocks:** `nova:calendar:delete` — facades `nova.calendar.remove(id)` / `novaOS.calendar.remove(id)` (returns a boolean `removed`).
- **Extra gates:** id must be a non-empty string, else `INVALID_ID` 'id must be a non-empty string'.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const removed = await nova.calendar.remove('evt_1');
  ```
- **What the user sees:** standard dialog — "Delete calendar events" · reason · Risk · HIGH · calendar.
- **On denial:** app runs; `nova:calendar:delete` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** the destructive member of the calendar trio; request it only if your UI actually deletes events.

### contacts (3)

### `contacts:read` — Risk: medium — Category: contacts
- **User-visible label:** "Read contacts"
- **What it unlocks:** `nova:contacts:read` — facades `nova.contacts.list` / `novaOS.contacts.list`. Returns **all** contacts from the shared store `nova_contacts` (no per-app scoping).
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const all = await nova.contacts.list();
  ```
- **What the user sees:** standard dialog — "Read contacts" · reason · Risk · MEDIUM · contacts.
- **On denial:** app runs; `nova:contacts:read` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** read-only; write/delete are separate grants.

### `contacts:write` — Risk: high — Category: contacts
- **User-visible label:** "Edit contacts"
- **What it unlocks:** `nova:contacts:write` — facades `nova.contacts.save(contact)` / `novaOS.contacts.save(contact)`; upsert by id; saves emit `contacts:updated`.
- **Extra gates:** write requires at least a trimmed name, else `INVALID_CONTACT` 'Contact must have at least a name'; valid contacts need id/name/email/phone/notes as strings.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await nova.contacts.save({
    id: 'c_1', name: 'Ada', email: 'ada@example.com',
    phone: '555-0100', notes: ''
  });
  ```
- **What the user sees:** standard dialog — "Edit contacts" · reason · Risk · HIGH · contacts.
- **On denial:** app runs; `nova:contacts:write` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** upsert only — removal needs `contacts:delete`.

### `contacts:delete` — Risk: high — Category: contacts
- **User-visible label:** "Delete contacts"
- **What it unlocks:** `nova:contacts:delete` — facades `nova.contacts.remove(id)` / `novaOS.contacts.remove(id)` (boolean result).
- **Extra gates:** id must be a non-empty string, else `INVALID_ID`.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const removed = await nova.contacts.remove('c_1');
  ```
- **What the user sees:** standard dialog — "Delete contacts" · reason · Risk · HIGH · contacts.
- **On denial:** app runs; `nova:contacts:delete` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** destructive member of the contacts trio.

### device (6)

### `device:notifications` — Risk: low — Category: device
- **User-visible label:** "Send notifications"
- **What it unlocks:** every `nova:notifications:*` channel — `show`, `clear`, `post`, `createChannel`, `cancel`, `cancelAll`, `consumeActions`. Facade: `novaOS.notifications.{show, post, createChannel, cancel, cancelAll, clear, consumeActions}`. Notification **actions are pull-only** — there is no action-click push; consume via `consumeActions`.
- **Extra gates:** none. Background permissions do not imply notification permission.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  await novaOS.notifications.post({
    title: 'Backup complete', body: 'All notes saved.', type: 'success'
  });
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Send notifications" with the standard anatomy.
- **On denial:** app runs; all notification channels reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** **10 new posts per 60 s** and a separate **60 tagged updates per 60 s** per app; title ≤ 120 chars (default 'Notification'), body ≤ 500; type ∈ {info, success, warning, error}; icon ∈ 22 allowlisted ids; ≤ 3 actions (labels ≤ 40 chars) with action string ∈ {settings, open-settings, openSettings, open-store} else dropped; 32 channels per app; channelId ≤ 64; tag ≤ 64; progress max 100000.
- **Overlap guidance:** the default companion for messaging/sync apps; harmless to combine with any other grant.

### `device:geolocation` — Risk: high — Category: device
- **User-visible label:** "Access location"
- **What it unlocks:** `novaOS.geolocation.getCurrentPosition(options)` for one location fix. The supported NovaByte Linux runtime uses native GeoClue/BeaconDB and accepts city-level IP fixes when precise hardware is unavailable. `timeout` is milliseconds, defaults to 30000, must be finite and non-negative, is rounded up and capped at 30000, and `0` returns `TIMEOUT`. `enableHighAccuracy` must be boolean. `maximumAge` is accepted but not applied on Linux; unrecognized options are ignored. Direct geolocation from an ordinary sandboxed app page is denied. Browser and nested-view surfaces use separate host-origin prompts in addition to this app grant. Continuous `watchPosition` is not available. Non-Linux browser-provider behavior is a development fallback, not a supported app contract.
- **Location-service privacy:** GeoClue may send nearby Wi-Fi identifiers and signal levels, and the device's public IP address, to BeaconDB to estimate location. Automatic location-data submission is disabled.
- **Extra gates:** none.
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  const pos = await novaOS.geolocation.getCurrentPosition();
  console.log(pos.coords.latitude, pos.coords.longitude);
  ```
- **What the user sees:** standard dialog — "Access location" · reason · Risk · HIGH · device.
- **On denial:** app runs; `nova:device:geolocation` rejects with `PERMISSION_DENIED`; ordinary sandboxed pages and app-managed guests without the app grant remain unable to use direct browser geolocation. App-managed site prompts also deny HTTP origins or a site's request when the user blocks/dismisses the prompt. Position failures give `GEOLOCATION_ERROR`, or `TIMEOUT` when the configured wait expires.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** none — standalone.

### `device:camera` — Risk: critical — Category: device
- **User-visible label:** "Access camera"
- **What it unlocks:** camera authorization through `novaOS.media.checkCamera` and `getUserMedia({ video: true })`. The native webview media request is generic and does not identify the requested device, so App Manager-launched `.novaapp` and nested guests are checked against the device authorization the facade just granted (camera-only is enough for video) before their separate site-origin prompt; a media request that bypasses the facade needs both grants. Browser and the built-in Web App Manager use host site prompts without a `.novaapp` device-grant layer.
- **Extra gates:** `media.getUserMedia({})` with no constraints rejects with `TypeError` before any IPC.
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  if (await novaOS.media.checkCamera()) {
    const stream = await novaOS.media.getUserMedia({ video: true });
  }
  ```
- **What the user sees:** standard dialog — "Access camera" · reason · Risk · CRITICAL · device.
- **On denial:** app runs; `nova:device:camera` rejects with `PERMISSION_DENIED`. App-managed media requests are denied if the device they were authorized for is not granted (or, without facade authorization, if either grant is missing); app-managed webapp/nested guests are also denied if the user blocks or dismisses the site prompt. Browser and built-in Web App Manager media requests are denied when their site prompt is blocked or dismissed.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** with `device:microphone` — the app-level probes and facade checks are per-device; the native browser media gate relies on the facade's just-recorded per-device authorization because NW.js does not expose the requested device type, and falls back to requiring both grants when there is none.

### `device:microphone` — Risk: critical — Category: device
- **User-visible label:** "Access microphone"
- **What it unlocks:** `nova:device:microphone` — authorization-only probe; facades `novaOS.media.checkMicrophone`, `nova.getUserMedia({audio:true})`, `novaOS.media.getUserMedia`. App-managed browser-level capture needs only this grant when it goes through the facade; NW.js exposes only a generic media request, so a call that bypasses the facade still needs `device:camera` too. App Manager-launched webapp and nested guests additionally require a site-origin Allow; Browser and built-in Web App Manager handle access through their host site prompts.
- **Extra gates:** same TypeError on empty constraints.
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  const stream = await nova.getUserMedia({ audio: true });
  ```
- **What the user sees:** standard dialog — "Access microphone" · reason · Risk · CRITICAL · device.
- **On denial:** app runs; `nova:device:microphone` rejects with `PERMISSION_DENIED`; app-managed media access is denied if this grant is missing (a call that bypasses the facade also needs the camera grant), and app-managed webapp/nested guests are also denied when the user blocks/dismisses the site prompt. Browser and built-in Web App Manager media requests are denied when their site prompt is blocked or dismissed.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** see `device:camera`.

### `clipboard:read` — Risk: high — Category: device
- **User-visible label:** "Read clipboard"
- **What it unlocks:** `nova:clipboard:read` — facade `novaOS.clipboard.readText` → text or `null`.
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const text = await novaOS.clipboard.readText(); // string | null
  ```
- **What the user sees:** standard dialog — "Read clipboard" · reason · Risk · HIGH · device.
- **On denial:** the app runs; clipboard reads reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** no per-app read rate limit is documented.
- **Overlap guidance:** independent of `clipboard:write`; rated high because the clipboard is a shared, ambient, cross-app channel.

### `clipboard:write` — Risk: low — Category: device
- **User-visible label:** "Write clipboard"
- **What it unlocks:** `nova:clipboard:write` — facade `novaOS.clipboard.writeText(text)`.
- **Extra gates:** none.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  await novaOS.clipboard.writeText('copied from MyApp');
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Write clipboard" with the standard anatomy.
- **On denial:** app runs; `nova:clipboard:write` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** the safe sibling of `clipboard:read`; request it alone for copy buttons.

### `device:screen-capture` — Risk: critical — Category: device
- **User-visible label:** "Capture the screen or windows"
- **What it unlocks:** `nova:media:getDisplayMedia` — facade `novaOS.media.getDisplayMedia()`. The trusted host picker (`chrome.desktopCapture.chooseDesktopMedia`) lists screens and windows; the user's choice resolves a Chromium desktop stream id, and the facade turns that id into a real `MediaStream` (`chromeMediaSource: 'desktop'`) inside the app document. The app only ever receives the id and display name of the source the user picked.
- **Extra gates:** the picker is user-mediated — Cancel dismisses to `{cancelled:true}` rather than rejecting; the host picker needs the OS package's `desktopCapture` capability (present in NBOSP 3.1).
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  const stream = await novaOS.media.getDisplayMedia();
  // stream: MediaStream of the picked screen/window (or {cancelled:true})
  if (!stream.cancelled) {
    // attach it: videoEl.srcObject = stream;
  }
  ```
- **What the user sees:** the trusted picker modal listing screens and windows, naming the requesting app.
- **On denial:** app runs; `nova:media:getDisplayMedia` rejects with `PERMISSION_DENIED` and no picker opens.
- **Limits tied to this permission:** none beyond the user's source choice; a missing picker surfaces `UNAVAILABLE` 'Screen capture picker is unavailable'.
- **Overlap guidance:** vs `device:camera` — the camera is one device; this is the whole screen or any window, hence the critical tier.

### `device:audio-loopback` — Risk: high — Category: device
- **User-visible label:** "Capture system audio"
- **What it unlocks:** `nova:media:getSystemAudio` — facade `novaOS.media.getSystemAudio()`. The host first probes the Linux sound server (PulseAudio `pactl` / PipeWire monitor routing); when a monitor exists, the trusted picker resolves a desktop stream id and the facade builds an audio-only `MediaStream` capturing the system loopback.
- **Extra gates:** no sound server, no loopback — the probe fails closed with `UNAVAILABLE` 'System audio loopback is unavailable'.
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  const stream = await novaOS.media.getSystemAudio();
  // stream: MediaStream of the system loopback (or {cancelled:true})
  if (!stream.cancelled) {
    // feed stream into your recorder / Web Audio graph
  }
  ```
- **What the user sees:** the trusted picker for the audio-capable source, naming the requesting app.
- **On denial:** app runs; `nova:media:getSystemAudio` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** captures *all* system audio — ambient, not app-scoped.
- **Overlap guidance:** vs `device:microphone` — the microphone is the input device; this is every sound the machine plays.

### `device:geolocation:background` — Risk: critical — Category: device
- **User-visible label:** "Track location in the background"
- **What it unlocks:** continuous GeoClue polling and geofencing — `nova:device:geolocation:watch`, `nova:device:geolocation:unwatch`, `nova:device:geolocation:addGeofence`, `nova:device:geolocation:removeGeofence` plus `nova:device:geolocation:update` and `nova:device:geolocation:geofence` pushes. Facades: `novaOS.geolocation.watchPosition(cb)` (fixes arrive as `{watchId, position:{coords, timestamp}}`), `clearWatch(watchId)`, `addGeofence({name?, latitude, longitude, radius})`, `removeGeofence(geofenceId)`, and `onGeofence(cb)` receiving `{geofenceId, name, type:'enter'|'exit', latitude, longitude, at}`.
- **Extra gates:** the grant is re-checked on every poll — revoking mid-watch stops delivery at the next fix. Geofence transitions re-arm only after the position clears the boundary (hysteresis), so a fence flapping on the edge emits one enter, not a burst.
- **How to request:** declare the permission or request it at runtime (critical tier).
- **Working example:**
  ```js
  const watch = await novaOS.geolocation.watchPosition((fix) => {
    map.center(fix.position.coords);
  });
  await novaOS.geolocation.addGeofence({
    name: 'home', latitude: 51.5, longitude: -0.12, radius: 100
  });
  novaOS.geolocation.onGeofence((event) => {
    if (event.type === 'enter') startHomeMode(event.name);
  });
  // later: await watch.clearWatch();
  ```
- **What the user sees:** standard dialog — "Track location in the background" · reason · Risk · CRITICAL · device.
- **On denial:** app runs; all four channels reject with `PERMISSION_DENIED`. One-shot fixes still need only `device:geolocation`.
- **Limits tied to this permission:** **1 active watch per app** (`RESOURCE_LIMIT` 'An app may have at most 1 active geolocation watch'); poll interval 1000–60000 ms (default 5000); **16 geofences per app**; **minimum radius 50 m**.
- **Overlap guidance:** vs `device:geolocation` — the spot fix vs continuous tracking, the same split Android draws between foreground and background location; this grant does not imply the one-shot grant for manifest purposes, though the handler serves fixes from the same GeoClue source.

### data (3)

### `data:export` — Risk: low — Category: data
- **User-visible label:** "Export this app’s data"
- **What it unlocks:** `nova:data:export` and `nova:data:import` — facades `nova.data.export(options)` / `nova.data.import(envelope)` and `novaOS.data.export/import`. Envelope `{novaDataEnvelope:1, format:1, kind:'export', appId, capturedAt, storage, counts, checksum}` with a sha256 checksum over key-sorted storage. Strictly **caller-scoped**: restore/import refuse any envelope whose `appId` is not the caller's (`POLICY_BLOCKED` 'envelope belongs to a different app — envelopes only restore into their own app').
- **Extra gates:** export requires `keys:string[]` or `prefix:string` (else `INVALID_ARGS`); import is **merge-only** — it never deletes keys it doesn't contain.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  const { envelope } = await nova.data.export({ keys: ['settings', 'notes'] });
  // later, possibly on a new install of the SAME app:
  await nova.data.import(envelope);
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Export this app’s data" with the standard anatomy.
- **On denial:** the app runs; export and import reject with `PERMISSION_DENIED`. Invalid or tampered envelopes reject with `INVALID_ARGS`.
- **Limits tied to this permission:** `keys` limited to **1000 entries per export** ('keys is limited to 1000 entries per export').
- **Overlap guidance:** vs `data:backup` — export/import is partial and merge-only; backup/restore is the full-namespace snapshot with optional wipe. Same blast radius (own data only).

### `data:backup` — Risk: low — Category: data
- **User-visible label:** "Back up and restore this app’s data"
- **What it unlocks:** `nova:data:backup` and `nova:data:restore` — facades `nova.data.backup` / `nova.data.restore(envelope, options)` and `novaOS.data.backup/restore`. Full snapshot into a `kind:'backup'` checksummed envelope; `clearFirst: true` wipes the app's own namespace before restoring; per-key failures are reported in `failedKeys` instead of failing the call.
- **Extra gates:** envelope kind must be `backup`; same appId pinning and checksum validation as export.
- **How to request:** manifest declaration is auto-granted at launch; runtime request shows the standard dialog.
- **Working example:**
  ```js
  const { envelope: snapshot } = await nova.data.backup();
  await nova.data.restore(snapshot, { clearFirst: true });
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Back up and restore this app’s data" with the standard anatomy.
- **On denial:** app runs; both channels reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** restored values are subject to the per-value **5 MiB (5,242,880 bytes)** cap (`failedKeys` entries carry the byte-limit reason).
- **Overlap guidance:** see `data:export`.

### `secrets:store` — Risk: medium — Category: data
- **User-visible label:** "Securely store passwords and tokens"
- **What it unlocks:** the encrypted per-app credential store — `nova:secrets:set`, `nova:secrets:get` (returns plaintext), `nova:secrets:delete`, `nova:secrets:keys` (key names only). Facade `novaOS.secrets.{set, get, delete, keys}`. AES-256-GCM at rest with a 32-byte master key; **never** included in backup/export envelopes; Settings shows counts only, never values.
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await novaOS.secrets.set('api_key', 's3cr3t-token');
  const key  = await novaOS.secrets.get('api_key');   // plaintext | null
  const keys = await novaOS.secrets.keys();         // sorted names
  ```
- **What the user sees:** standard dialog — "Securely store passwords and tokens" · reason · Risk · MEDIUM · data.
- **On denial:** app runs; all four channels reject with `PERMISSION_DENIED`. Budget violations give `INVALID_ARGS` (key/value shape) or `RATE_LIMITED` 'Max 64'.
- **Limits tied to this permission:** **64 secrets per app** (65th → `RATE_LIMITED` 'Max 64'; replacement at cap allowed); **8 KB per value** (UTF-8 bytes); **128-char keys**; invalid keys (empty, untrimmed, control chars) rejected with `INVALID_ARGS`.
- **Overlap guidance:** none — this is the only sanctioned secret storage; don't roll your own in `nova:storage`.

### apps (1)

### `apps:communicate` — Risk: high — Category: apps
- **User-visible label:** "Communicate with other apps"
- **What it unlocks:** the app-to-app IPC family — `nova:ipc:register`, `nova:ipc:unregister`, `nova:ipc:invoke`, `nova:ipc:reply`, `nova:ipc:broadcast:subscribe`, `nova:ipc:broadcast`. Facades: `nova.ipc.provide(endpoint, handler)`, `nova.ipc.call(targetAppId, endpoint, data)`, `nova.ipc.broadcast(action, data)`, `nova.ipc.onBroadcast(action, cb)`.
- **Extra gates:** endpoints must match `^(?:service|provider):[a-z0-9][a-z0-9._-]{0,127}$` **and** be declared in your manifest's `ipc.exports`; broadcast receive actions must be declared in `manifest.ipc.receives`; the **target app must also hold `apps:communicate`** and have the endpoint live-registered.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  // manifest: "ipc": { "exports": ["service:notes"] }
  await nova.ipc.provide('service:notes', async (data) => {
    return { ok: true, note: data.note };
  });
  ```
- **What the user sees:** standard dialog — "Communicate with other apps" · reason · Risk · HIGH · apps.
- **On denial:** app runs; all six channels reject with `PERMISSION_DENIED` 'apps:communicate permission required'; undeclared endpoints give `PERMISSION_DENIED` 'Endpoint is not declared in manifest.ipc.exports' / 'Broadcast action must be declared in manifest.ipc.receives'.
- **Limits tied to this permission:** **20 calls per 60 s** per `(appId:type)` key for invoke and broadcast ('Max 20 app IPC calls per minute', 'Max 20 app broadcasts per minute'); payloads clamped to the ledger `ipcPayloadBytes` budget (**256 KB** default; legacy 64 KB); call timeout **25 s** ('Target app did not respond before the IPC timeout'); reply error strings truncated to 500 chars.
- **Overlap guidance:** none — this is the only cross-app channel; `nova:share` (user-mediated) needs no grant.

### system (16)

### `system:info` — Risk: medium — Category: system
- **User-visible label:** "System information"
- **What it unlocks:** `nova:system:info` → `{success:true,os:{version,securityPatch,username,uptime}}` (note: `username` is exposed to any holder) and `nova:settings:get` — supported user-facing settings such as region, timezone, and username. Facade: `novaOS.settings.get(key)` → stored value or `undefined`; the complete readable-key allowlist is in [`api-reference.md`](api-reference.md) §4.12.
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const info = await nova.ipc('nova:system:info', {});
  const tz = await novaOS.settings.get('timezone');
  ```
- **What the user sees:** standard dialog — "System information" · reason · Risk · MEDIUM · system.
- **On denial:** the app runs; settings reads reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** read-only; changing settings needs `system:settings`. `nova:locale:get` needs no permission at all.

### `system:settings` — Risk: medium — Category: system
- **User-visible label:** "System settings"
- **What it unlocks:** `nova:settings:set` — facade `novaOS.settings.set(key, value)`.
- **Extra gates:** Only documented writable settings can be changed; credentials and protected security settings are not available through the app API. The wallpaper keys enjoy a documented exemption — `customWallpaper`/`wallpaperId` are settable through `nova:settings:set` **without** this grant, and `nova:wallpaper:set` is ungated entirely (subject to `POLICY_BLOCKED` when `prohibitWallpaperChange` is set).
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await novaOS.settings.set('clockFormat', '24h');
  ```
- **What the user sees:** standard dialog — "System settings" · reason · Risk · MEDIUM · system.
- **On denial:** app runs; `nova:settings:set` rejects with `PERMISSION_DENIED` for non-exempt keys.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** for appearance changes prefer the ungated `nova:appearance:set` (allowlisted public keys, 10/min) — no grant needed.

### `system:apps` — Risk: medium — Category: system
- **User-visible label:** "Manage apps"
- **What it unlocks:** `nova:app:list` (full inventory: id, name, version, icon, categories, verified, signer, devOnly, source; manifest reduced to `{system}`), `nova:app:install` (takes a parsed package `{manifest, files, signature, integrity}`; fails closed with `PERMISSION_DENIED` / `INVALID_PACKAGE` / `MALICIOUS_PACKAGE` / `SCANNER_UNAVAILABLE` / `SCAN_FAILED` / `UNVERIFIED` / `TAMPERED` / `UNTRUSTED` / `ALREADY_INSTALLED` / `UNAVAILABLE`), `nova:app:uninstall` (self-uninstall refused; built-ins `NOT_UNINSTALLABLE`; runs the full cleanup chain including `revokeAllPermissions`), and `nova:app:openDefaultAppsSettings`. It is also an **acceptable alternative** to `system:app-launch` for `nova:app:launch` (ANY-of row). Facades: `nova.apps.{list, install, uninstall, openDefaultAppsSettings}`, `novaOS.app.list`.
- **Extra gates:** none beyond the grant.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const apps = await nova.apps.list();
  ```
- **What the user sees:** standard dialog — "Manage apps" · reason · Risk · MEDIUM · system.
- **On denial:** app runs; all four channels reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** `nova:app:openDefaultAppsSettings` is rate-limited to **12 per 60 s** (`DEFAULT_APPS_RATE_LIMIT_MAX`), a budget shared with `nova:home:openDefaultAppsSettings`; no rate limit on `app:list`; app icons capped at 700,000 data-URI chars.
- **Overlap guidance:** vs `system:app-launch` — `system:apps` is the manager grant (inventory + install/uninstall) and also satisfies the launch channel; if you only open other apps, request the low-risk `system:app-launch` instead.

### `system:app-launch` — Risk: low — Category: system
- **User-visible label:** "Launch installed apps"
- **What it unlocks:** `nova:app:launch` — facades `nova.app.launch(appId, options)`, `nova.apps.launch`, `novaOS.app.launch`. Either `system:app-launch` or `system:apps` is sufficient to launch another app. File intents are stripped from app-requested cross-app launches (only the user/WM can attach them). The Home surface has separate, grant-free flows (`nova:home:apps:launch` is restricted to the active Home app, which may always open Settings and App Manager).
- **Extra gates:** none.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  await nova.app.launch('com.example.viewer', {});
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Launch installed apps" with the standard anatomy.
- **On denial:** app runs; `nova:app:launch` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** **30 launches per 60 s**, shared with `nova:home:apps:launch` and `nova:open-url`; the 31st → `RATE_LIMITED`.
- **Overlap guidance:** see `system:apps` — prefer this narrow grant unless you actually manage installs.

### `system:root` — Risk: critical — Category: system

- **User-visible label:** "Unrestricted OS access (Root)"
- **What it unlocks:** a third-party app may declare a packaged
  `unrestrictedEntry` and, after explicit user consent, execute that entry in
  the OS host page rather than the ordinary app sandbox. This is a highly
  privileged execution mode; do not request it unless it is essential to the
  app's purpose.
- **Extra gates:** `system:root` must be a required manifest permission (not
  optional), and `unrestrictedEntry` must name a packaged JavaScript file.
  Developer Mode and Root Access must both be enabled on the device. Root
  requests show a critical-risk warning and acknowledgement; unverified
  publishers also receive a prominent warning. Signing by a trusted
  publisher is not explicitly required for the third-party package to reach
  the consent prompt: an unsigned/unverified package can request root in a
  development or explicitly allowed install flow and must show an
  `UNVERIFIED PUBLISHER` warning. It may execute only after the user grants
  the permission and enables the device gates. In multi-user mode, RootBroker
  operations require an admin session.
- **RootBroker API:** available to the app's `unrestrictedEntry` as
  `window.NovaRoot`; it is not exposed through the sandbox `nova` bridge.
  The broker uses passwordless `sudo -n --`; the NovaByte app process does
  not itself become Unix root. The `sudo` executable and a `NOPASSWD` rule
  must be present on the device.
- **Caller and device checks:** the broker identifies the calling root app
  from its packaged entry marker. Do not pass `appId` in normal use; if
  supplied, it must match the identified caller. Each session request checks
  the app's `system:root` grant, Developer Mode, Root Access, and (in
  multi-user mode) administrator status. A cached confirmation is not a
  substitute for those checks.
- **Methods:**
  - `status()` returns `{ available, rootMode, appId, sessionActive,
    sessionUntil }`. `available` means a `sudo` executable was found;
    `rootMode` reports the device-setting/admin gate. Neither alone proves
    the caller is authorized.
  - `requestSession({ appId?, reason? })` asks the user to confirm when no
    active broker session exists. It resolves to `{ granted: true }` or
    `{ granted: false, reason }` and does not run a command.
  - `run({ appId?, argv, inputB64?, inputText?, timeoutMs?, maxBuffer? })`
    requests a session automatically, then runs the `argv` strings as
    separate arguments with no shell parsing. `inputB64` supplies base64
    stdin and takes precedence over `inputText`; stdin is otherwise left
    closed. The default timeout is **30 seconds** and the default output
    limit is **4 MiB**. Success resolves to
    `{ code: 0, stdoutB64, stderrB64 }`.
  - Convenience methods are `rm(path)` (non-recursive), `cp(src, dst)`,
    `mkdirp(path)`, `writeFile(path, content)`, and `readFile(path)`.
    `readFile` returns UTF-8 text. `writeFile` accepts UTF-8 text when
    `content` is a string; non-string content is stringified and decoded
    from base64 before writing. `endSession()` clears the broker cache and
    asks `sudo` to invalidate its timestamp.
- **Errors and session behavior:** `run()` rejects authorization failures
  with `NOVA_ROOT_DENIED`, passwordless-sudo setup failures with
  `NOVA_SUDO_SETUP`, a missing `sudo` executable with
  `NOVA_SUDO_UNAVAILABLE`, and non-zero command exits with the numeric exit
  code plus `error.stdout` and `error.stderr`. Malformed `argv` and process
  timeout/spawn errors also reject. `requestSession()` reports authorization
  failures as `{ granted: false, reason }`. Confirmation is cached for up to
  **15 minutes**; `sudo` has its own timestamp, so `status().sessionUntil`
  is only an indication for the UI.
- **Example:**
  ```js
  const session = await window.NovaRoot.requestSession({
    reason: 'Check the system identity'
  });
  if (!session.granted) {
    console.warn('Root operation not approved:', session.reason);
  } else {
    const result = await window.NovaRoot.run({ argv: ['id', '-u'] });
    console.log(result.code, result.stdoutB64);
  }
  ```
- **How to request:** declare `system:root` in `permissions` and provide an
  `unrestrictedEntry`. The user must enable the device settings and approve
  the request. This permission is never auto-granted and cannot be granted by
  calling `grantPermission()` from app code.
- **On denial:** the app remains in its ordinary sandbox; root-tier execution
  and RootBroker access are unavailable.
- **Guidance:** root-tier code runs with access to host-page APIs; RootBroker
  is not a sandbox and only governs Unix-root commands routed through it.
  Prefer the ordinary app APIs and narrower permissions whenever possible.

### `system:events` — Risk: medium — Category: system
- **User-visible label:** "System events"
- **What it unlocks:** `nova:events:subscribe` for sensitive event names including: `system:notification`, `app:installed`, `app:uninstalled`, `app:launched`, `mail:new`, `mail:updated`, `calendar:reminder`, `calendar:updated`, `contacts:updated`. Facades: `nova.onEvent(name, cb)`, `novaOS.events.on(name, cb)` / `subscribe(name)`. Revoking a required grant removes the active subscription and stops delivery. Benign names (`system:themeChanged`, `system:volumeChanged`, `system:workspaceChanged`, `system:power`, `system:network`) are subscribable with no grant; `app:launched` without the grant rejects with `PERMISSION_DENIED`.
- **Extra gates:** domain events also require the relevant read permission: `mail:*` → `mail:read`; `calendar:*` → `calendar:read`; `contacts:updated` → `contacts:read`; `nova:net:ws:*` → `net:websocket`; `nova:reg:changed` → `registry.read`.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const off = await nova.onEvent('app:launched', (evt) => {
    console.log('launched:', evt.appId, evt.name, evt.launchCount);
  });
  ```
- **What the user sees:** standard dialog — "System events" · reason · Risk · MEDIUM · system.
- **On denial:** app runs; subscribing to a sensitive name rejects with `PERMISSION_DENIED`; unsupported names give `INVALID_ARGS` 'Event 'X' is not in the subscribable allowlist'.
- **Limits tied to this permission:** one subscription per event per sandbox (`ALREADY_SUBSCRIBED`); WS push events are filtered so subscribers only hear their own sockets.
- **Overlap guidance:** pair with the domain grant you actually need (e.g. `mail:read` for `mail:new`); theme-only apps need no grant at all.

### `system:background` — Risk: medium — Category: system
- **User-visible label:** "Run scheduled background tasks"
- **What it unlocks:** scheduled background wake-ups for eligible apps and background delivery for push messages. Receive a wake with `nova.onBackgroundWake(cb)` or `novaOS.background.onWake(cb)`; finish early with `wakeDone`.
- **Extra gates:** the app must be enabled and hold the permission.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  nova.onBackgroundWake(async (wake) => {
    await syncNow(wake);           // you have ~10 s (deadlineMs)
    await nova.backgroundWakeDone();
  });
  ```
- **What the user sees:** standard dialog — "Run scheduled background tasks" · reason · Risk · MEDIUM · system.
- **On denial:** the app runs normally but is not woken for scheduled background work.
- **Limits tied to this permission:** wake sweep every 15 min; wake deadline **10 s** (the scheduler tears down its owned sandbox when it expires); one wake at a time per sandbox.
- **Overlap guidance:** vs `system:background:live` and `system:autostart` — three independent grants: brief scheduled wake-ups vs staying alive after close vs launching at boot. Request the smallest that matches the feature.

### `system:background:live` — Risk: high — Category: system
- **User-visible label:** "Keep running after you close it"
- **What it unlocks:** `nova:background:stay-alive` — facades `nova.stayAliveInBackground(enabled)` and `novaOS.background.stayAlive(enabled)` → `{enabled}`. Lets the sandbox keep running after the user closes its window (detached background process).
- **Extra gates:** the grant alone is not enough — it is a **per-session opt-in**: the app must call `stayAlive(true)` each launch (the flag is session-only, `wantsBackgroundLive`).
- **How to request:** grant via manifest/runtime, then assert at runtime with `stayAlive(true)`.
- **Working example:**
  ```js
  const res = await novaOS.background.stayAlive(true);   // { enabled: true }
  ```
- **What the user sees:** standard dialog — "Keep running after you close it" · reason · Risk · HIGH · system.
- **On denial:** app runs; `stayAlive` rejects with `PERMISSION_DENIED` and the sandbox is destroyed when its window closes.
- **Limits tied to this permission:** session-scoped (no persistence of the opt-in); wake-cycle deadlines from `system:background` do not apply to live sandboxes.
- **Overlap guidance:** see `system:background` — a live process consumes resources indefinitely; prefer scheduled wake-ups when brief work suffices.

### `system:autostart` — Risk: high — Category: system
- **User-visible label:** "Start automatically when NovaByte starts"
- **What it unlocks:** no IPC channel — it gates being **launched automatically at OS boot/login** (boot list persisted at `HKNU/apps/boot`, legacy `nova_boot_apps`). The catalog calls it "a bigger trust ask than either background tier".
- **Extra gates:** the app must also be on the boot list (Settings/App Manager).
- **How to request:** manifest and/or runtime; there is no app-callable API — the OS acts on it.
- **Working example:**
  ```js
  // No gated API exists. Declare in the manifest and handle a cold
  // launch: check how you were started via nova.app.getLaunchOptions.
  const opts = await nova.app.getLaunchOptions();
  ```
- **What the user sees:** standard dialog — "Start automatically when NovaByte starts" · reason · Risk · HIGH · system.
- **On denial:** app runs normally when launched manually; it is simply not started at boot.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** see `system:background` — autostart is unconditional boot launch, distinct from wake-ups and stay-alive.

### `system:badge` — Risk: low — Category: system
- **User-visible label:** "Show a badge on the taskbar"
- **What it unlocks:** `nova:badge:set` and `nova:badge:clear` — facade `novaOS.badge.set(value)` accepts a number (sent as `{count:number}`) or `{text:string}`, and `novaOS.badge.clear()`. Purely presentational, scoped to the app's own taskbar icon; badge state is session-only.
- **Extra gates:** none.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  await novaOS.badge.set(7);              // numeric count
  await novaOS.badge.set({ text: 'NEW' }); // 1–4 char label
  await novaOS.badge.clear();
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Show a badge on the taskbar" with the standard anatomy.
- **On denial:** app runs; badge channels reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** **30 badge updates per minute** (`RATE_LIMITED` 'Max 30 badge updates per minute'); count 0–999 (0 clears); text 1–4 chars after trim.
- **Overlap guidance:** none — safe to add alongside `device:notifications` for unread counters.

### `system:schedule` — Risk: medium — Category: system
- **User-visible label:** "Schedule named alarms"
- **What it unlocks:** `nova:alarms:create`, `nova:alarms:clear`, `nova:alarms:getAll` — facades `novaOS.alarms.{create, clear, getAll}` plus the `onAlarm(cb)` push (`nova:background:alarm`, delivered live or queued-after-launch). Alarms persist (registry-first, `HKNS/apps/alarms`) and **never self-launch**: a fire while fully closed only queues a bounded push for the next launch.
- **Extra gates:** name 1–64 chars matching `/^[\w.:\-]+$/`; exactly one of `when` (future epoch-ms, at most 1 year out) or `periodMinutes` (≥ 15).
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await novaOS.alarms.create({ name: 'digest', periodMinutes: 30 });
  novaOS.alarms.onAlarm(({ name }) => refresh(name));
  ```
- **What the user sees:** standard dialog — "Schedule named alarms" · reason · Risk · MEDIUM · system.
- **On denial:** app runs; all three channels reject with `PERMISSION_DENIED`; `INVALID_ARGS` messages quote the name/when/period constraints.
- **Limits tied to this permission:** **32 alarms per app** (`RATE_LIMITED` 'Max 32 alarms per app'); missed one-shot queue bounded at 8; periodic alarms skip missed cycles.
- **Overlap guidance:** vs `system:background` — alarms fire pushes into the app (timers, no process between fires); `system:background` is for scheduler-owned wake work. They compose but do not imply each other.

### `system:share-target` — Risk: medium — Category: system
- **User-visible label:** "Receive shared content"
- **What it unlocks:** inbound share delivery — the host pushes `nova:share:inbound` with `{title, text, url, file?, sourceAppId, firedAt, queued?}` when the user picks your app in the share sheet. A file descriptor is `{id, name, mimeType, size}` and is read through the receiving app's own filesystem scope. Facade: `novaOS.share.onInbound(callback)`. `deliverShareTarget` re-checks this grant on **every** share; without it delivery returns `{delivered:false, reason:'PERMISSION_DENIED'}`.
- **Extra gates:** the manifest must declare a `shareTarget` with the accepted MIME types (matching supports `*/*` and `type/*`); the user's pick in the sheet **is** the consent.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  novaOS.share.onInbound((share) => {
    importNote(share.title, share.text);   // from sourceAppId
  });
  ```
- **What the user sees:** standard dialog — "Receive shared content" · reason · Risk · MEDIUM · system.
- **On denial:** app runs; it is not offered in the share sheet and deliveries bounce with `PERMISSION_DENIED`.
- **Limits tied to this permission:** inbound queue bounded at 8 (flushed after the next `nova:ready`); inbound `title` clamped to 120 chars, `text` to 4000; shared files ≤ 25 MiB and MIME-matched, copied into the receiving app's private shared-inbox.
- **Overlap guidance:** outbound sharing (`nova.share(data)`, `nova:share`) needs **no** permission — only receiving does.

### `push:receive` — Risk: medium — Category: system
- **User-visible label:** "Receive push messages from its own server"
- **What it unlocks:** the request channels `nova:push:register` / `nova:push:unregister` — facade `novaOS.push.register` → `{success, token, endpoint, queued, replaced, subscribed}` (token `nps_` + 32 hex chars, idempotent; `endpoint` is an absolute URL ending in `/api/push/publish`) and `unregister`. The **inbound** direction (`nova:push:message`) is a host→guest push, not a request channel: the OS owns the single SSE connection (`/api/push/stream`) and the delivery ladder re-checks this grant and the disabled list on **every** message before the app sees one. The server stores up to 64 unacknowledged messages per token for seven days and retries them until the OS acknowledges acceptance; delivery is at-least-once, so apps should deduplicate by message `id`. Facade: `novaOS.push.onMessage(cb)`.
- **Extra gates:** delivery ladder: rung 1 live sandbox push; rung 2 needs `system:background` (scheduler wake); rung 3 OS-attributed notification (same sanitizer and 10/min budget as app-posted); rung 4 data always queued (bounded 8). The server must confirm every subscription.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const { token, endpoint } = await novaOS.push.register();
  // hand token + endpoint to YOUR backend; it POSTs to /api/push/publish
  novaOS.push.onMessage((msg) => render(msg));
  ```
- **What the user sees:** standard dialog — "Receive push messages from its own server" · reason · Risk · MEDIUM · system.
- **On denial:** app runs; `register`/`unregister` reject with `PERMISSION_DENIED` and no message is ever delivered or queued.
- **Limits tied to this permission:** host message queue 8; server pending mailbox 64/token for seven days; successful NXF push-unit launches run for at most 10 s before sandbox teardown; title ≤ 200; body ≤ 2000; serialized `data` ≤ 4096 UTF-8 bytes; id ≤ 64; reconnect backoff 1/2/5/15 s; notification-rung display bounded by the 10/min notification budget. Backend publishes also share the global per-IP limit (100 requests/15 min by default; excess requests return HTTP 429).
- **Overlap guidance:** for notifications while open, `device:notifications` alone is enough; `push:receive` is specifically for server-initiated delivery (including while closed, via rungs 2–4).

### `registry.read` — Risk: low — Category: system
- **User-visible label:** "Read the NovaByte Registry"
- **What it unlocks:** `nova:reg:get`, `nova:reg:list`, `nova:reg:export` — facades `novaOS.registry.get(path)` (value or `undefined`), `stat(path)` (`{found, type, data}`), `list(path)`, `export(path)`, and `watch(path, cb)` (sugar over the `nova:reg:changed` event with a guest-side prefix filter). Absent keys read as `{found:false, path}`; a value path lists as a leaf. Subscribing to `nova:reg:changed` events requires this grant; the name is not in the sensitive set, so `system:events` is not additionally required.
- **Extra gates:** the `HKNS/security` subtree is blocked without `registry.system`; per-key ACLs apply ('ACL denies read'; `*` wildcard grants exist).
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  const v = await novaOS.registry.get('HKNU/settings/fontSize');
  const hit = await novaOS.registry.stat('HKNS/shell/theme');
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Read the NovaByte Registry" with the standard anatomy.
- **On denial:** the app runs; registry reads reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** engine quotas: path depth ≤ 16, names ≤ 64 chars, values ≤ 256 KB (`QUOTA_EXCEEDED`).
- **Overlap guidance:** vs `registry.write`/`registry.system` — request read alone for config-consuming apps; read never implies write.

### `registry.write` — Risk: medium — Category: system
- **User-visible label:** "Store settings in the NovaByte Registry"
- **What it unlocks:** `nova:reg:set`, `nova:reg:delete`, `nova:reg:import` — facades `novaOS.registry.set(path, value, type)`, `remove(path, {recursive})`, `import(path, data)`. Committed writes emit `nova:reg:changed` and record the calling app id as the audit actor.
- **Extra gates:** apps write **only their own `HKNA/<appId>/` subtree** (foreign `HKNA` and the `HKNA` root reject `PERMISSION_DENIED`); `HKNS` writes need a system app; `HKNU` needs `registry.system`; `HKND` needs Developer Mode. A scope-less manifest gets one built-in extra write scope `HKNU/software/<appId>`; explicit `registryScopes.write` prefixes (HKNU only) replace the default.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await novaOS.registry.set('HKNA/com.example.notes/theme', 'dark');
  ```
- **What the user sees:** standard dialog — "Store settings in the NovaByte Registry" · reason · Risk · MEDIUM · system.
- **On denial:** the app runs; registry writes reject with `PERMISSION_DENIED`. Read access does not imply write access.
- **Limits tied to this permission:** same engine quotas as reads (depth 16 / name 64 / value 256 KB); subtree deletes need `recursive:true` else `SUBTREE_NOT_EMPTY`.
- **Overlap guidance:** see `registry.read` and `registry.system` — this is the quota'd own-namespace tier; system-wide configuration is `registry.system`.

### `registry.system` — Risk: critical — Category: system
- **User-visible label:** "Full Registry access, including system keys"
- **What it unlocks:** no separate channel — it **extends the reach** of the `registry.read` and `registry.write` grants: most of `HKNS/security` becomes readable/writable, `HKNU` (other users' hives) becomes writable, and per-key ACLs are bypassed. Permission-grant records and per-app security-policy records, including their change-event values, remain inaccessible through app registry APIs.
- **Extra gates:** none beyond the consent; protected permission and app-policy records remain unavailable even with this grant.
- **How to request:** manifest and/or runtime (dialog consent; critical tier).
- **Working example:**
  ```js
  await novaOS.registry.set(
    'HKNS/security/policy/prohibitWallpaperChange', 1, 'REG_DWORD');
  ```
- **What the user sees:** standard dialog — "Full Registry access, including system keys" · reason · Risk · CRITICAL · system.
- **On denial:** app runs; reads/writes stay confined to the `registry.read`/`registry.write` rules. With this grant, other `HKNS/security` settings are accessible, but permission-grant and per-app security-policy records remain blocked.
- **Limits tied to this permission:** path depth, name length, and value-size limits apply to all registry operations.
- **Overlap guidance:** the widest registry tier — request only for administration tooling; everything else is covered by read/write.

### `system:tray` — Risk: medium — Category: system
- **User-visible label:** "Show a tray icon"
- **What it unlocks:** the host tray icon service — `nova:tray:create`, `nova:tray:update`, `nova:tray:remove` — facades `novaOS.tray.{create(options), update(options), remove()}` plus `onAction(cb)` for menu clicks. `create({tooltip?, icon?, menu?})` installs the app's tray icon (icon from the 22-id notification allowlist); menu items are `{id, label}` and clicks push `nova:tray:action` with `{trayId, actionId}`.
- **Extra gates:** **one tray icon per app** (`RESOURCE_LIMIT` 'An app may have at most 1 tray icon'); the icon renders through the host tray surface.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await novaOS.tray.create({
    tooltip: 'Sync running',
    icon: 'refresh',
    menu: [
      { id: 'open', label: 'Open Notes' },
      { id: 'sync', label: 'Sync now' },
    ],
  });
  const off = novaOS.tray.onAction((event) => {
    if (event.actionId === 'sync') syncNow();
  });
  // later: await novaOS.tray.remove();
  ```
- **What the user sees:** standard dialog — "Show a tray icon" · reason · Risk · MEDIUM · system; then the icon itself in the tray surface.
- **On denial:** app runs; all tray channels reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** 1 icon per app; **≤ 32 menu items** with unique `id`/`label` entries (`INVALID_ARGS` otherwise); tooltip ≤ 100 characters.
- **Overlap guidance:** vs `device:notifications` — notifications are transient events; the tray is persistent chrome. Combine both for a sync indicator with alerts.

### `system:shortcuts:global` — Risk: high — Category: system
- **User-visible label:** "Use global keyboard shortcuts"
- **What it unlocks:** the host global hotkey service — `nova:shortcuts:register`, `nova:shortcuts:unregister` — facades `novaOS.shortcuts.{registerGlobal(accelerator), unregisterGlobal(shortcutId)}` plus `onTriggered(cb)` receiving `{shortcutId, accelerator}`. Accelerators are `Ctrl+Alt+P`-style strings; the host registers them machine-wide (DOM capture listener plus NW's global hotkey API when available), so they fire even while the app is unfocused.
- **Extra gates:** **reserved OS keys are rejected** — the Super/Meta/Cmd family and Escape (`INVALID_ARGS` 'Reserved OS keys cannot be used in global shortcuts'), as are modifier-only combos; the host observes the keystroke and forwards only the app's own registered combo, never raw key events.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const { shortcutId } = await novaOS.shortcuts.registerGlobal('Ctrl+Alt+P');
  const off = novaOS.shortcuts.onTriggered(() => togglePalette());
  // later: await novaOS.shortcuts.unregisterGlobal(shortcutId);
  ```
- **What the user sees:** standard dialog — "Use global keyboard shortcuts" · reason · Risk · HIGH · system.
- **On denial:** app runs; register/unregister reject with `PERMISSION_DENIED`; in-page hotkeys (while the app is focused) never needed the grant.
- **Limits tied to this permission:** **16 global shortcuts per app** (`RESOURCE_LIMIT` 'An app may register at most 16 global shortcuts'); accelerators ≤ 64 characters and normalized (sorted modifiers + exactly one key).
- **Overlap guidance:** none — this is the only keyboard-surface grant; ordinary in-app `keydown` handling is not gated.

### `system:widgets` — Risk: low — Category: system
- **User-visible label:** "Show desktop widgets"
- **What it unlocks:** the host desktop/taskbar widget container — `nova:widgets:update`, `nova:widgets:remove` — facades `novaOS.widgets.{update(options), remove(widgetId)}` plus `onAction(cb)`. `update({widgetId?, html, css?})` creates or updates a widget; only `[data-nova-action]`/`[data-nova-field]` interactions push back as `nova:widgets:event` with `{widgetId, type:'click'|'input'|'change', action, field, value?}`.
- **Extra gates:** widget HTML is sanitized with DOMPurify (script/iframe/object/embed/base/meta/link tags and `srcdoc` stripped, exactly like app overlays) and rendered under the script-free CSP posture — `on*` attributes are stripped from the live subtree too, so a sanitized bypass still cannot run scripts.
- **How to request:** manifest declaration is auto-granted at launch with no dialog (low risk); runtime request shows the standard dialog.
- **Working example:**
  ```js
  const { widgetId } = await novaOS.widgets.update({
    html: '<div>Now playing: <span data-nova-field="track">—</span></div>'
  });
  const off = novaOS.widgets.onAction((event) => {
    if (event.field === 'track') marquee(event.value);
  });
  // later: await novaOS.widgets.remove(widgetId);
  ```
- **What the user sees:** no dialog at launch (silent auto-grant); runtime request shows "Show desktop widgets" with the standard anatomy.
- **On denial:** app runs; widget channels reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** **4 widgets per app**; **30 widget updates per minute** (`RATE_LIMITED` 'Max 30 widget updates per minute'); html ≤ 100,000 characters, css ≤ 50,000; action/field ≤ 100, value ≤ 4096.
- **Overlap guidance:** vs app overlays (`sandbox:nested-webview`) — widgets are sanitized static chrome needing no nested-webview opt-in; overlays can carry richer content but sit behind the critical-tier grant.

### `system:background:task` — Risk: high — Category: system
- **User-visible label:** "Run long background tasks"
- **What it unlocks:** long-running foreground tasks that **bypass the 10 s wake cutoff** — `nova:background:startTask`, `nova:background:stopTask` — facades `novaOS.background.{startTask(name?), stopTask(taskId)}` plus `onTaskStopped(cb)` receiving `{taskId, name, reason, at}`. While a task is running the scheduler re-arms the wake deadline (in 10 s slices, hard ceiling **30 min per wake**) instead of tearing the sandbox down; each task pins a taskbar/notification **Stop badge** whose Terminate stops it.
- **Extra gates:** tasks live and die with their sandbox — closing the window stops them silently; the Stop badge is the user's kill switch.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const { taskId } = await novaOS.background.startTask('Encoding trip.mp4');
  novaOS.background.onTaskStopped((event) => {
    if (event.taskId === taskId) showResumableUI();
  });
  // on completion: await novaOS.background.stopTask(taskId);
  ```
- **What the user sees:** standard dialog — "Run long background tasks" · reason · Risk · HIGH · system; then the pinned Stop notification while a task runs.
- **On denial:** app runs; both channels reject with `PERMISSION_DENIED`, and wake cycles keep their 10 s deadline.
- **Limits tied to this permission:** **4 tasks per app** (`RESOURCE_LIMIT` 'An app may run at most 4 background tasks'); task name 1–64 characters; max extension 30 min per wake.
- **Overlap guidance:** vs `system:background:live` — stay-alive keeps a process alive after window close (unbounded, user-visible via pinned Terminate); tasks extend wake deadlines for bounded work with a Stop control. They compose but do not imply each other.

### `system:autofill` — Risk: critical — Category: system
- **User-visible label:** "Provide autofill credentials"
- **What it unlocks:** the host credential/passkey autofill broker — `nova:autofill:registerProvider`, `nova:autofill:reply` — facades `novaOS.autofill.{registerProvider(types), reply(callId, fields), onQuery(cb)}`. The app registers as a provider for a subset of `password`, `passkey`, `card`, `address`; when a trusted host surface asks, the broker pushes `nova:autofill:query` with `{callId, type, origin, formFields}`; the provider replies with the filled fields (or cancels).
- **Extra gates:** credentials only flow provider → the trusted host broker → the requesting host surface — the requesting app's sandbox never sees them. A query expires after **60 s**; the trusted host popup is the only thing that can start a query.
- **How to request:** manifest and/or runtime (critical tier).
- **Working example:**
  ```js
  await novaOS.autofill.registerProvider(['password', 'passkey']);
  const off = novaOS.autofill.onQuery(async (query) => {
    const entry = await vaultLookup(query.origin);
    if (!entry) return novaOS.autofill.reply(query.callId, null);
    await novaOS.autofill.reply(query.callId, {
      username: entry.user, password: entry.secret,
    });
  });
  ```
- **What the user sees:** standard dialog — "Provide autofill credentials" · reason · Risk · CRITICAL · system.
- **On denial:** app runs; both channels reject with `PERMISSION_DENIED` and the broker never routes queries to it.
- **Limits tied to this permission:** replies carry **≤ 32 fields of ≤ 4096 characters**; queries time out after 60 s (`NOT_FOUND` 'Autofill query is no longer active' on a late reply).
- **Overlap guidance:** vs `secrets:store` — secrets *store* credentials; this grant *serves* them on request. A password manager typically holds both.

### admin (4)

All four `admin:*` permissions share one extra gate layer: the grant itself requires an **admin-role session** when multi-user is on, and server-mediated `/api` calls additionally need the machine **Admin Access** flag in Settings → Privacy. This is checked against the explicit machine flag on every request; an admin-role session or an app grant alone does not enable it. Some operations also require administrator eligibility. On single-user machines the client-side session check passes for everyone, so the grant and server flag are the effective gates.

### `admin:apps` — Risk: high — Category: admin
- **User-visible label:** "Manage apps (admin)"
- **What it unlocks:** `nova:admin:apps` — facades `nova.admin.appsList` / `novaOS.admin.appsList`.
- **Extra gates:** admin session + Admin Access flag (see above).
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const managed = await nova.admin.appsList();
  ```
- **What the user sees:** standard dialog — "Manage apps (admin)" · reason · Risk · HIGH · admin.
- **On denial:** app runs; `nova:admin:apps` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** vs `system:apps` — `admin:apps` is the administrative surface (admin-session gated), `system:apps` the per-user manager; don't request both unless you build an admin console.

### `admin:users` — Risk: critical — Category: admin
- **User-visible label:** "Manage users"
- **What it unlocks:** `nova:admin:users` with actions `list` and `revoke` (session revocation) — facades `nova.admin.usersList` / `nova.admin.usersRevoke(sessionId)` and the `novaOS.admin` mirrors.
- **Extra gates:** admin session + Admin Access flag.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const users = await nova.admin.usersList();
  await nova.admin.usersRevoke('sess_123');
  ```
- **What the user sees:** standard dialog — "Manage users" · reason · Risk · CRITICAL · admin.
- **On denial:** app runs; `nova:admin:users` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** the most destructive admin grant; request only for user-management tooling.

### `admin:system` — Risk: critical — Category: admin
- **User-visible label:** "System administration"
- **What it unlocks:** `nova:admin:system` with actions `get` and `set` — facades `nova.admin.systemGet` / `nova.admin.systemSet(settings)` and the `novaOS.admin` mirrors.
- **Extra gates:** admin session + Admin Access flag.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const state = await nova.admin.systemGet();
  await nova.admin.systemSet({ maintenance: true });
  ```
- **What the user sees:** standard dialog — "System administration" · reason · Risk · CRITICAL · admin.
- **On denial:** app runs; `nova:admin:system` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** see `admin:apps`; system-wide administration is the broadest of the four.

### `admin:audit` — Risk: high — Category: admin
- **User-visible label:** "Audit logs"
- **What it unlocks:** `nova:admin:audit` — facade `nova.admin.auditQuery(filters)` / `novaOS.admin.auditQuery(filters)`.
- **Extra gates:** admin session + Admin Access flag.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const entries = await nova.admin.auditQuery({ limit: 50 });
  ```
- **What the user sees:** standard dialog — "Audit logs" · reason · Risk · HIGH · admin.
- **On denial:** app runs; `nova:admin:audit` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** read-only observation; the least destructive admin grant.

### sandbox (3)

### `sandbox:nested-webview` — Risk: critical — Category: sandbox
- **User-visible label:** "Embed live web content (nested browser view)"
- **What it unlocks:** `nova:nested-webview` actions `create`, `bounds`, `attribute`, `command`, `destroy`, `freeze`, `unfreeze`, `annotation`, `attach-popup`, and `discard-popup` — a **second renderer process** your app controls: facades `nova.browser.createView(options)` (returns a `NovaBrowserView`) and the `<nova-nested-webview>` custom element (created via `document.createElement('webview')`, which is re-routed). Permitted nested views get a separate stable partition (`persist:app_<id>_webcontent`) and never inherit the app sandbox.
- **Extra gates:** requires both the manifest opt-in (`allowNestedWebview: true`) and the live permission grant. Each navigation must also use a valid credential-free HTTP(S) URL and have the matching network permission. Location/media permission requests from the nested guest are handled by a host-owned site prompt only after the containing app already has the corresponding device grant (`device:geolocation` for location; both `device:camera` and `device:microphone` for generic media). Location requires HTTPS. The nested-view permission itself grants neither device permission nor site consent.
- **How to request:** new manifests should declare `"allowNestedWebview": true` and include `sandbox:nested-webview` in `permissions` or `optionalPermissions`. The runtime must then grant `sandbox:nested-webview`; a manifest declaration alone is not a live grant.
- **Working example:**
  ```js
  // manifest: "allowNestedWebview": true
  const view = await nova.browser.createView({
    container: document.getElementById('browserPane')
  });
  view.navigate('https://example.com');
  ```
- **What the user sees:** standard dialog — "Embed live web content (nested browser view)" · reason · Risk · CRITICAL · sandbox.
- **On denial:** the app runs; nested-webview calls reject with `PERMISSION_DENIED`. A site request is denied when the app lacks a required device grant, the origin is invalid/insecure for location, or the user blocks/dismisses the host prompt. Revoking the nested-view grant closes the app's nested views.
- **Limits tied to this permission:** `pollingInterval` 0 or 250–10000 ms; bounds clamped to the viewport; annotation exports capped at 2,000,000 chars.
- **Overlap guidance:** vs the other `sandbox:*` grants — this one embeds content (new renderer); `sandbox:same-origin` widens storage reach; `sandbox:escape-popups` unsandboxes popups. Independent double-gates; request each only for the specific feature.

### `sandbox:same-origin` — Risk: high — Category: sandbox
- **User-visible label:** "Access shared cookies & storage"
- **What it unlocks:** no channel — it adds the `allow-same-origin` token to the sandbox attribute, giving the guest a real (non-opaque) origin for its app-serving URL. Browser cookies and DOM storage stay in the app/account's dedicated Chromium partition; this does not expose the host's session cookies or another app's partition.
- **Extra gates:** double gate — manifest `sandbox: { allowSameOrigin: true }` **AND** this grant. Default token set otherwise: `allow-scripts allow-forms allow-popups allow-modals allow-downloads`.
- **How to request:** manifest flag + grant (manifest prompt or runtime request). The sandbox attribute is set when the webview is created, so a runtime grant does not change an already-running page; close and relaunch the app after consent.
- **Working example:**
  ```js
  // Only meaningful with "sandbox": { "allowSameOrigin": true } in the
  // manifest AND the grant:
  localStorage.setItem('session', 'abc');
  console.log(document.cookie);
  ```
- **What the user sees:** standard dialog — "Access shared cookies & storage" · reason · Risk · HIGH · sandbox.
- **On denial:** the app remains sandboxed with an opaque origin, where DOM storage may be unavailable. The host schedules the app's browser-storage partition for cleanup after its final sandbox closes, so do not rely on browser storage surviving a relaunch. Guest sessions use a volatile partition even when the permission is granted. Revocation closes live app windows and schedules the partition for cleanup.
- **Limits tied to this permission:** none specific. This permission does not change `novaOS.storage`, which remains the persistent structured app store isolated by account, app id, and signer. Use it—not cookies or browser storage—for durable app data.
- **Overlap guidance:** see `sandbox:nested-webview`; this grant only widens what an existing XSS in the guest can reach (rated high, not critical).

### `sandbox:escape-popups` — Risk: high — Category: sandbox
- **User-visible label:** "Open unrestricted popup windows"
- **What it unlocks:** no channel — it allows popups opened by the app to **escape the sandbox attribute** (`allow-popups-to-escape-sandbox` token; `allow-popups` is implied when escape is permitted). Popups render in an OS-owned overlay card sharing the app's persistent partition (the OAuth use case); consent is re-checked per popup at `newwindow` time, so a grant obtained after launch takes effect without relaunch.
- **Extra gates:** double gate — top-level manifest `allowPopupsToEscapeSandbox: true` (or the same flag nested under `manifest.allowPopupsToEscapeSandbox`); **listing `sandbox:escape-popups` in `permissions` explicitly does NOT count as the opt-in**  — plus the live grant, checked fail-closed at popup time. An escape-capable popup without the live grant is **discarded**.
- **How to request:** manifest flag + grant (manifest prompt or runtime request).
- **Working example:**
  ```js
  // manifest: "allowPopupsToEscapeSandbox": true
  const a = document.createElement('a');
  a.href = 'https://accounts.example.com/oauth';
  a.target = '_blank';
  a.click();        // opens in the OS-owned overlay card
  ```
- **What the user sees:** standard dialog — "Open unrestricted popup windows" · reason · Risk · HIGH · sandbox.
- **On denial:** app runs; popups stay sandboxed (or are discarded if the attribute requested escape but the grant is missing); `about:blank`/`javascript:` targets are always discarded.
- **Limits tied to this permission:** popup width clamped to 360–75% of host, height 300–85%; popup console output shares the app's 40-lines/5 s serial budget.
- **Overlap guidance:** see `sandbox:nested-webview` — use this for OAuth/relay popups, nested-webview for embedded browsing.

---

## 5. Legacy `vfs:*` aliases

Older apps may use `vfs:*` permission names. They remain supported for
compatibility and map to the corresponding filesystem permissions. New apps
should use the `fs:*` names documented in §4.

| Legacy name | Current permission |
|---|---|
| `vfs:access`, `vfs:read`, `vfs:write`, `vfs:delete` | `fs:access` |
| `vfs:metadata` | `fs:metadata` |

## 6. Consolidated quick-reference table

All 64 permissions. "Extra gates" beyond the consent dialog are abbreviated; see the full entries above.

| # | Permission | Category | Risk | User-visible label | Gated channels (short) | Extra gates |
|---|---|---|---|---|---|---|
| 1 | `fs:access` | filesystem | critical | Manage all files | `nova:fs:*` shared-tree paths, `nova:media:query`, sysdialog broadAccess | specialAccess — App Manager toggle only, never prompts |
| 2 | `fs:metadata` | filesystem | medium | Read shared file metadata | `nova:fs:stat`/`list`, `nova:media:query`; fs:watch folder parity | — |
| 3 | `fs:watch` | filesystem | low | Get notified when your files change | `nova:fs:watch` | per-path read rules in handler |
| 4 | `fs:read:images` | filesystem | medium | Read shared images | `nova:fs:read`, `nova:media:query` (image MIME) | per-MIME handler rules |
| 5 | `fs:read:video` | filesystem | medium | Read shared videos | `nova:fs:read`, `nova:media:query` (video MIME) | per-MIME handler rules |
| 6 | `fs:read:audio` | filesystem | medium | Read shared audio | `nova:fs:read`, `nova:media:query` (audio MIME) | per-MIME handler rules |
| 7 | `fs:persist-handles` | filesystem | medium | Remember files you picked | `nova:fs:retainHandle/listHandles/releaseHandle` | only this session's picked ids can be retained
| 8 | `fs:write:media` | filesystem | medium | Save media to shared folders | `nova:fs:write`, `nova:fs:mkdir` (shared:/Pictures, /Music, /Videos) | per-folder MIME-family match
| 9 | `fs:trash` | filesystem | medium | Manage the Trash | `nova:fs:trash:list/restore/empty` | empty needs host confirm
| 10 | `apps:communicate` | apps | high | Communicate with other apps | `nova:ipc:register/unregister/invoke/reply/broadcast(+subscribe)` | manifest `ipc.exports`/`ipc.receives`; target must also hold it |
| 11 | `net:internal` | network | high | Internal network | `nova:net:fetch` (internal), `nova:net:websocket` (internal), nested-webview nav | — |
| 12 | `net:external` | network | low | Public internet access | `nova:net:fetch` (external), nested-webview nav | auto-granted to web apps |
| 13 | `net:websocket` | network | low | Public WebSocket connections | `nova:net:websocket` (plus app-owned `ws:send`/`ws:close` data-plane channels); ws event bus | internal destinations also need `net:internal`; auto-granted to web apps |
| 14 | `vpn:provider` | network | critical | Set up a device VPN | `nova:vpn:register/remove/status` | restricted WireGuard profile; activation is user-controlled in Settings |
| 15 | `mail:read` | email | high | Read emails | `nova:mail:read` | connected account required |
| 16 | `mail:write` | email | critical | Compose emails | `nova:mail:write`, `nova:mail:session` | connected account required |
| 17 | `mail:send` | email | critical | Send emails | `nova:mail:send` | connected account + `smtpHost` |
| 18 | `mail:delete` | email | critical | Delete emails | `nova:mail:delete` | connected account required |
| 19 | `calendar:read` | calendar | medium | Read calendar | `nova:calendar:read` | — |
| 20 | `calendar:write` | calendar | high | Edit calendar | `nova:calendar:write` | title + YYYY-MM-DD required |
| 21 | `calendar:delete` | calendar | high | Delete calendar events | `nova:calendar:delete` | — |
| 22 | `contacts:read` | contacts | medium | Read contacts | `nova:contacts:read` | — |
| 23 | `contacts:write` | contacts | high | Edit contacts | `nova:contacts:write` | name required |
| 24 | `contacts:delete` | contacts | high | Delete contacts | `nova:contacts:delete` | — |
| 25 | `device:notifications` | device | low | Send notifications | `nova:notifications:*` (show/clear/post/createChannel/cancel/cancelAll/consumeActions) | — |
| 26 | `device:geolocation` | device | high | Access location | `nova:device:geolocation`; HTTPS site prompts on Browser/Web App Manager, app-webapp, and nested surfaces | — |
| 27 | `device:camera` | device | critical | Access camera | `nova:device:camera` + generic media gate; app webapp/nested guests also need site Allow | — |
| 28 | `device:microphone` | device | critical | Access microphone | `nova:device:microphone` + generic media gate; app webapp/nested guests also need site Allow | — |
| 29 | `device:screen-capture` | device | critical | Capture the screen or windows | `nova:media:getDisplayMedia` | trusted host picker; user picks the source
| 30 | `device:audio-loopback` | device | high | Capture system audio | `nova:media:getSystemAudio` | PulseAudio/PipeWire monitor probe; trusted picker
| 31 | `device:geolocation:background` | device | critical | Track location in the background | `nova:device:geolocation:watch/unwatch/addGeofence/removeGeofence` + update/geofence pushes | 1 watch; 16 fences; ≥ 50 m radius
| 32 | `clipboard:read` | device | high | Read clipboard | `nova:clipboard:read` | — |
| 33 | `clipboard:write` | device | low | Write clipboard | `nova:clipboard:write` | — |
| 34 | `data:export` | data | low | Export this app’s data | `nova:data:export`, `nova:data:import` | — |
| 35 | `data:backup` | data | low | Back up and restore this app’s data | `nova:data:backup`, `nova:data:restore` | — |
| 36 | `secrets:store` | data | medium | Securely store passwords and tokens | `nova:secrets:set/get/delete/keys` | — |
| 37 | `system:info` | system | medium | System information | `nova:system:info`, `nova:settings:get` | readable-key allowlist |
| 38 | `system:settings` | system | medium | System settings | `nova:settings:set` | writable-key allowlist (osVersion/devMode/rootAccessEnabled blocked) |
| 39 | `system:apps` | system | medium | Manage apps | `nova:app:list/install/uninstall/openDefaultAppsSettings`; `nova:app:launch` (ANY-of) | — |
| 40 | `system:app-launch` | system | low | Launch installed apps | `nova:app:launch` (ANY-of with `system:apps`) | — |
| 41 | `system:root` | system | critical | Unrestricted OS access (Root) | Root-tier host execution and `window.NovaRoot` | `unrestrictedEntry`, device settings, consent; use only when essential |
| 42 | `system:events` | system | medium | System events | `nova:events:subscribe` (9 sensitive names) | domain events also need the domain read grant |
| 43 | `system:background` | system | medium | Run scheduled background tasks | none (scheduler wake; push ladder rung 2) | — |
| 44 | `system:background:live` | system | high | Keep running after you close it | `nova:background:stay-alive` | per-session opt-in via stayAlive |
| 45 | `system:autostart` | system | high | Start automatically when NovaByte starts | none (boot launch) | the user must enable automatic startup in Settings |
| 46 | `system:badge` | system | low | Show a badge on the taskbar | `nova:badge:set`, `nova:badge:clear` | — |
| 47 | `system:schedule` | system | medium | Schedule named alarms | `nova:alarms:create/clear/getAll` | exactly one of `when` / `periodMinutes` ≥ 15 |
| 48 | `system:share-target` | system | medium | Receive shared content | `nova:share:inbound` push (delivery re-checks grant) | manifest `shareTarget` MIME types |
| 49 | `push:receive` | system | medium | Receive push messages from its own server | `nova:push:register/unregister`; `nova:push:message` delivery ladder | ladder re-checks grant every message; rung 2 needs `system:background` |
| 50 | `registry.read` | system | low | Read the NovaByte Registry | `nova:reg:get/list/export`; `nova:reg:changed` events | HKNS/security needs `registry.system`; ACLs apply |
| 51 | `registry.write` | system | medium | Store settings in the NovaByte Registry | `nova:reg:set/delete/import` | own `HKNA/<appId>/` subtree (or `registryScopes` prefixes) |
| 52 | `registry.system` | system | critical | Full Registry access, including system keys | extends reg read/write reach; bypasses ACLs | — |
| 53 | `system:tray` | system | medium | Show a tray icon | `nova:tray:create/update/remove` + `nova:tray:action` push | max 1 icon; ≤ 32 menu items
| 54 | `system:shortcuts:global` | system | high | Use global keyboard shortcuts | `nova:shortcuts:register/unregister` + triggered push | reserved OS keys rejected; max 16
| 55 | `system:widgets` | system | low | Show desktop widgets | `nova:widgets:update/remove` + `nova:widgets:event` push | DOMPurify + script-free CSP; 4 widgets; 30 updates/min
| 56 | `system:background:task` | system | high | Run long background tasks | `nova:background:startTask/stopTask` + taskStopped push | 4 tasks; pinned Stop badge; 30-min ceiling
| 57 | `system:autofill` | system | critical | Provide autofill credentials | `nova:autofill:registerProvider/reply` + query push | trusted host broker; 60-s query timeout
| 58 | `admin:apps` | admin | high | Manage apps (admin) | `nova:admin:apps` | admin session (multi-user) + Admin Access flag |
| 59 | `admin:users` | admin | critical | Manage users | `nova:admin:users` | admin session + Admin Access flag |
| 60 | `admin:system` | admin | critical | System administration | `nova:admin:system` | admin session + Admin Access flag |
| 61 | `admin:audit` | admin | high | Audit logs | `nova:admin:audit` | admin session + Admin Access flag |
| 62 | `sandbox:nested-webview` | sandbox | critical | Embed live web content (nested browser view) | `nova:nested-webview` | new manifests use `allowNestedWebview:true` plus the live grant; nav needs `net:*` |
| 63 | `sandbox:same-origin` | sandbox | high | Access shared cookies & storage | none (`allow-same-origin` token) | manifest `sandbox.allowSameOrigin:true` + grant |
| 64 | `sandbox:escape-popups` | sandbox | high | Open unrestricted popup windows | none (`allow-popups-to-escape-sandbox` token) | manifest `allowPopupsToEscapeSandbox:true` + grant (permission alone is not the opt-in) |
