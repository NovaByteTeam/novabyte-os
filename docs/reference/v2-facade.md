# 4. `window.novaOS` v2 facade — namespace reference

`window.novaOS` exposes the documented v2 namespaces. Use the method-specific return shapes below; methods reject with documented errors when a request fails.
The top-level facade is frozen and exposes `apiVersion: 2`; its capability
names report runtime surface availability, not permission grants.

Notable deliberate design points:

- `storage.get(missing)` resolves `null`; `settings.get(unset)` resolves `undefined`.
- Each method's return shape is listed in its namespace table; methods documented as resolving `undefined` do so on success, and host errors still reject.
- `novaOS` has **no** `appearance`, `fs.shared.write`, `dialog list`, `permissions list`, or `net.fetch` members — appearance and the raw fetch override stay v1/global (§3.15, §3.6).

## 4.0 Namespace quick index

| Namespace | Section | Namespace | Section |
|---|---|---|---|
| `capabilities` | §4.1 | `share` | §4.11 |
| `storage` | §4.2 | `alarms` | §4.11 |
| `fs` | §4.3 | `push` | §4.11 |
| `media` | §4.4 | `settings` | §4.12 |
| `clipboard` | §4.5 | `ready` | §4.12 |
| `notifications` | §4.6 | `events` | §4.12 |
| `locale`, `badge`, `secrets` | §4.7 | `geolocation` | §4.12 |
| `window` | §4.8 | `calendar` | §4.13 |
| `dialog` | §4.9 | `contacts` | §4.13 |
| `app`, `data` | §4.10 | `mail`, `admin` | §4.14 |
| `background`, `permissions` | §4.15 | `net` | §4.16 |
| `display`, `auth`, `tray`, `shortcuts`, `widgets`, `autofill` | §4.19 | | |
| `registry` | §4.17 | `vpn` | §4.18 |

The sandbox permission names are `sandbox:nested-webview`,
`sandbox:same-origin`, `sandbox:escape-popups`, and `sandbox:iframe`.
Each remains governed by the manifest opt-in and live-grant rules in
[`permissions.md`](../app/permissions/index.md). `sandbox:escape-popups` and
`sandbox:iframe` add no channel of their own: they only change which popups
and frames the app's own page may create.

## 4.1 `capabilities`

| Method | Channel | Returns |
|---|---|---|
| `capabilities.has(name)` | — | `boolean` — true iff the runtime ships the surface (`hasOwnProperty` and `=== true`). **Not** a permission check. |

Available capability names: `storage.v2`, `fs.v2`, `clipboard.v2`, `notifications.v2`, `window.v2`, `dialogs.v2`, `app.v2`, `data.v2`, `locale.v1`, `badge.v1`, `fsWatch.v1`, `alarms.v1`, `secrets.v1`, `shareTarget.v1`, `push.v1`, `settings.v2`, `ready.v2`, `events.v2`, `geolocation.v2`, `media.v2`, `calendar.v2`, `contacts.v2`, `mail.v2`, `admin.v2`, `background.v2`, `permissions.v2`, `net.v2`, `registry.v1`, `vpn.v1`, plus the NBOSP 3.1 host-service surfaces: `window.multi.v1`, `display.v1`, `auth.v1`, `protocolIntent.v1`, `tray.v1`, `shortcuts.v1`, `widgets.v1`, `screenCapture.v1`, `systemAudio.v1`, `persistHandles.v1`, `trash.v1`, `geofence.v1`, `bgTask.v1`, `autofill.v1`.

## 4.2 `storage` — per-app key-value store

Storage is isolated to the calling app; apps cannot address another app’s namespace.

| Method | Returns | Errors / limits |
|---|---|---|
| `storage.get(key)` | stored value, or `null` when absent; a storage-service failure rejects, so it is distinguishable from a missing key | `INVALID_ARGS` `Invalid storage key`; `STORAGE_READ_FAILED` `Could not read app storage: <reason>` |
| `storage.set(key, value)` | `undefined` | `INVALID_ARGS` (bad key / not JSON-serializable); `STORAGE_FULL` (value > **5 MiB**, quota **256 MiB/app**, **2 GiB/user**); `STORAGE_QUOTA_UNAVAILABLE` (active account quota cannot be verified) |
| `storage.remove(key)` | `undefined` | `INVALID_ARGS`, `ERROR` |
| `storage.clear` | `undefined` (clears this app's stored values) | `ERROR` |
| `storage.keys` | `string[]` (default `[]`); raw channel response is `{success:boolean,keys:string[]}` | `ERROR` |
| `storage.usage` | `{usage, budget}` — own app only | `ERROR` |

Key rules: `/^[\w\-. ]+$/` (letters, digits, underscore, dash, dot, and space; slashes and colons are not allowed).

## 4.3 `fs` — scoped filesystem

Filesystem roots are scoped to the calling app: `appdata:<path>` always resolves into **this app's** `/data/<appId>/` subtree (no syntax names another app's subtree); `shared:` and `media:` address the shared tree under the same permission rules; raw absolute paths beginning `/data/` are rewritten to the caller's own `/data/<appId>/` segment. App-owned paths need **no grant**; shared-tree access needs `fs:access`, a user-picked file, or a matching media grant.

Matching shared-media permissions are `fs:read:images`, `fs:read:video`,
and `fs:read:audio`. `fs:metadata` provides file metadata, while `fs:access`
is the broad shared-file grant.

| Method | Returns (raw handler shape) | Errors |
|---|---|---|
| `fs.read(path)` | file `{success:boolean,data:string,encoding?:'base64',mimeType:string,name:string,size:number,id:string,path:string,modified:number,created:number}`; folder `{success:boolean,isFolder:true,name:string,id:string,path:string,children:{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,modified:number,created:number}[]}` | `NOT_FOUND`, `PERMISSION_DENIED` |
| `fs.write(path, content)` | `{success:true,id:string,path:string}` (create); `{success:true,id:string}` (picked-id or path update) | `INVALID_ARGS`, `PERMISSION_DENIED`, `INVALID_OPERATION` (folder), `NOT_FOUND`, `UNAVAILABLE` |
| `fs.list(path)` | `{success:boolean,path:string,files:{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,modified:number,created:number}[]}` | `NOT_FOUND`, `INVALID_OPERATION`, `PERMISSION_DENIED` |
| `fs.stat(path)` | `{success:boolean,stat:{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,path:string,parentId:string|null,created:number,modified:number,accessed:number,permissions:{read:boolean,write:boolean,execute:boolean},sha256:string|null,tags:string[]}}` | `NOT_FOUND`, `PERMISSION_DENIED` |
| `fs.mkdir(path, name)` | `{success:boolean,id:string,path:string}` (own-subtree ancestors auto-created) | `INVALID_ARGS`, `PERMISSION_DENIED`, `NOT_FOUND` |
| `fs.rename(path, name)` | `{success:boolean,name:string}`; confirm-cancel resolves `{cancelled:true}` | `NOT_FOUND`, `PERMISSION_DENIED`, `UNAVAILABLE`, `INVALID_ARGS` |
| `fs.move(path, destPath)` | `{success:boolean,path:string}` (dest parent must be app-owned or granted); confirm-cancel resolves `{cancelled:true}` | `NOT_FOUND`, `PERMISSION_DENIED` |
| `fs.remove(path)` | `{success:true}` | `NOT_FOUND`, `PROTECTED_LOCATION`, `PERMISSION_DENIED`, `UNAVAILABLE` (confirm unavailable); confirm-cancel resolves `{cancelled:true}` |
| `fs.watch(path, callback)` | `{watcherId:string,path:string,unwatch:()=>Promise<void>}`; callback gets `{watcherId:string,path:string,kind:'changed'\|'created'\|'deleted',timestamp:string}` | `fs:watch` grant plus read access to the path; TypeError if callback is not a function; `RATE_LIMITED` at 8 watchers/app; events coalesced/debounced, 60 pushes/min |
| `fs.unwatch(watcherId)` | `undefined` (idempotent; foreign/unknown ids resolve `cleared:false`) | No permission required |
| `fs.retainHandle(id, purpose?)` | Raw `{success:boolean,handleId:string,retainedAt:string}` — persists a user-picked file id per `(uid, appId, signer)` across restarts | `fs:persist-handles`; only an id in this session's `pickedFileIds` is retainable (`INVALID_ARGS` `Only files picked by the user in this session can be retained`); **32 handles/app** (`RATE_LIMITED` `Max 32 retained file handles per app`); `purpose` ≤ 200 chars |
| `fs.listHandles()` | `{handleId:string,id:string,purpose:string|null,retainedAt:string}[]` (raw response unwrapped) | `fs:persist-handles` |
| `fs.releaseHandle(handleId)` | Raw `{success:boolean,released:boolean}` | `fs:persist-handles`; `INVALID_ARGS` `handleId is required` |
| `fs.trash.list()` | Trash item array `{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,parentId:string|null}[]` (raw `{success:boolean,items:...[]}` is unwrapped) | `fs:trash`; `UNAVAILABLE` `Trash is unavailable` |
| `fs.trash.restore(id)` | Raw `{success:boolean,restored:boolean,parentId:string}` — restores toward the original parent (Desktop fallback) | `fs:trash`; `NOT_FOUND` `File is not in Trash`; `INVALID_ARGS` `id is required` |
| `fs.trash.empty()` | Raw `{success:boolean,emptied:number}` or `{cancelled:true}` when the user declines the host confirm | `fs:trash`; `UNAVAILABLE` `User confirmation is required to empty Trash` when confirm is unavailable |
| `fs.appdata.list(path)` | as `fs.list` | as `fs.list` |
| `fs.appdata.read(path)` | as `fs.read` | as `fs.read` |
| `fs.appdata.write(path, content)` | as `fs.write` | as `fs.write` |
| `fs.appdata.remove(path)` | as `fs.remove` | as `fs.remove` |
| `fs.shared.list(path)` | as `fs.list` (shared tree) | as `fs.list`; paths resolving into `/data` are refused |
| `fs.shared.read(path)` | as `fs.read` | as `fs.read` |

Non-string `content` is JSON-serialized; values that cannot be serialized reject with `INVALID_ARGS`. File-watch delivery is best-effort, so poll when missed updates would matter.

`fs.appdata.*(path)` methods take a path relative to this app's data root
(for example, `'notes/todo.txt'`); the helper adds the `appdata:/` prefix.
The general `fs.*` methods instead take a full path string. To address a
user-picked file by id, use the raw `nova:fs:read` or `nova:fs:write` channel
with `{id:string}` because the facade methods accept paths and send
`{path:string}`.

`fs.read` decodes Buffer-backed text (including clean UTF-8 with an unknown MIME type) as UTF-8. Buffer-backed binary files return base64 in `data` and set `encoding: "base64"`.

## 4.4 `media`

| Method | Returns | Errors / limits |
|---|---|---|
| `media.query(options)` | Raw `{files:{id:string,name:string,type:'image'\|'audio'\|'video',mimeType:string,size:number,created:number,modified:number,path:string}[]}` (the handler returns no `success` field) — indexed shared media metadata (read bytes with `fs.read` under per-file media grants) | `type` defaults to `'all'` and must be `all\|image\|audio\|video`; `offset` must be a non-negative safe integer and `limit` a positive safe integer capped at 500 (default 100) — invalid values are thrown by the media store and surface as `INTERNAL_ERROR` with the media-store message; needs `fs:metadata`, `fs:access`, or a matching media grant; `INVALID_ARGS`, `PERMISSION_DENIED`, `UNAVAILABLE` |
| `media.checkCamera` | `true` | rejects `PERMISSION_DENIED` without `device:camera` |
| `media.checkMicrophone` | `true` | rejects `PERMISSION_DENIED` without `device:microphone` |
| `media.getUserMedia(constraints)` | `MediaStream` | rejects TypeError (no video/audio); `PERMISSION_DENIED`; browser gate runs separately (ANY-of camera/mic) |
| `media.getDisplayMedia()` | `MediaStream` for the screen/window the user picked in the trusted host picker, or `{cancelled:true}` | `device:screen-capture`; `UNAVAILABLE` `Screen capture picker is unavailable` when `chrome.desktopCapture` is absent |
| `media.getSystemAudio()` | Audio-only `MediaStream` capturing the PulseAudio/PipeWire system loopback, or `{cancelled:true}` (also when the picked screen was not shared with audio) | `device:audio-loopback`; `UNAVAILABLE` `System audio loopback is unavailable` when no sound server responds |

The media facade exposes a single `query` method for enumerating supported shared media.

## 4.5 `clipboard`

| Method | Returns | Errors / limits |
|---|---|---|
| `clipboard.readText` | text, or `null` when nothing readable | `clipboard:read`; falls back to the host's last written value when the browser clipboard fails |
| `clipboard.writeText(text)` | `undefined` | `clipboard:write`; `text ?? ''` (0/false preserved); falls back to the host clipboard if Chromium denies clipboard access, then to `execCommand`; `CLIPBOARD_UNAVAILABLE` if all write paths fail; history capped at 30 |

## 4.6 `notifications`

Same gates/limits as the channels: `device:notifications`; **10 new/min, 60 tagged-update/min**; 32 channels/app.

| Method | Returns | Errors / limits |
|---|---|---|
| `notifications.show(options)` | `{success:true}` | Title ≤ 120 (default `Notification`), body ≤ 500, type ∈ `info\|success\|warning\|error`, icon from a 22-id allowlist; `RATE_LIMITED` `Max 10 notifications per minute` |
| `notifications.post(options)` | `{success, posted, updated, id, importance}` | channel must exist (create first or declare `notifications.channels` in the manifest); a repeated tag updates that app's existing notification in place; muted channel resolves `{success:true, posted:false, reason:'CHANNEL_MUTED', importance}`; tag ≤ 64; ≤ 3 actions (id slug ≤ 40, label ≤ 40); `progress` value 0..max, maximum 100000; omitted `actions`/`progress` inherit field-wise (explicit `[]`/`null` clears) |
| `notifications.createChannel(id, name, importance)` | `{success, created, channel:{id,name,importance}}` | id 1–64 chars `^[a-zA-Z0-9_-]+$`; name ≤ 60 non-empty; an existing id returns `created:false` and updates its name/description, but importance stays locked at creation (`none` maps to `default`; only user muting reaches `none`); 32-channel cap `LIMIT_REACHED` `Max 32 channels per app`; raw IPC also accepts `description?:string` (≤ 200 chars) |
| `notifications.cancel(id)` | `{success, removed}`; the facade accepts a notification id only | `INVALID_ARGS` `either tag or id is required` |
| `notifications.cancelAll` | `undefined` | — |
| `notifications.clear` | `undefined` (clears this app's notifications) | — |
| `notifications.consumeActions` | Raw `{success:boolean,actions:{appId:string,notifId:string,tag:string|null,actionId:string,label:string,title:string,clickedAt:number}[]}` — **pull-only**; action clicks are queued (≤ 20 pending/app) and drain here | — |

## 4.7 `locale` / `badge` / `secrets`

| Method | Returns | Errors / limits |
|---|---|---|
| `locale.get` | normalized `{locale:string,region:string|null,timeZone:string|null,firstDayOfWeek:'monday'\|'sunday'}`; locale defaults to `'en-US'`, nullable strings to `null`, and any value other than `'sunday'` normalizes to `'monday'` | No permission; the result contains non-sensitive locale and week-start formatting facts only |
| `badge.set(value)` | `undefined`; a number is sent as top-level `{count:number}`, otherwise the supplied object is passed through as the raw payload (for example `{text:string}`) | `system:badge`; **30/min** `Max 30 badge updates per minute`; count must be finite and 0–999 (floored, not clamped; 0 = clear); text must be a string that trims to 1–4 characters; other raw keys are ignored |
| `badge.clear` | `undefined` | `system:badge`; raw `{success:boolean,cleared:boolean}` |
| `secrets.set(key, value)` | `undefined` | `secrets:store`; key is 1–128 characters with no control characters; value is a string ≤ **8192 UTF-8 bytes** (`INVALID_ARGS` `secret value is limited to 8192 bytes`); **64 secrets/app** (`RATE_LIMITED` `Max 64 secrets per app`; replacement at cap is allowed); AES-256-GCM at rest |
| `secrets.get(key)` | plaintext, or `null` (absent/tampered — auth failure returns null, never garbage) | `secrets:store` |
| `secrets.delete(key)` | `undefined` | `secrets:store` |
| `secrets.keys` | `string[]` sorted key array (own app only); malformed or missing host arrays normalize to `[]` | `secrets:store` |

Secrets are excluded from data export and backup.

## 4.8 `window`

| Method | Returns | Errors / limits |
|---|---|---|
| `window.close()` | `undefined` (best-effort, always success) | none |
| `window.minimize()` | `undefined` (best-effort, always success) | none |
| `window.maximize()` | `undefined` (best-effort, always success) — toggles: a maximized window returns to its pre-maximize bounds, and a picture-in-picture window comes back. There is no separate restore call | none |
| `window.setTitle(title)` | `undefined` | title stringified and capped at **200 chars** |
| `window.resize(width, height)` | `undefined` (unmaximizes) | Each dimension is parsed with base-10 `parseInt`; invalid or below 100 falls back to 800/600, with no upper bound |
| `window.getState` | `{id:string,x:number,y:number,width:number,height:number,maximized:boolean,minimized:boolean,fullscreen:boolean,alwaysOnTop:boolean}` | `NOT_FOUND` `Window not found` |
| `window.setFullscreen(fullscreen?, windowId?)` | `undefined` — toggles true edge-to-edge fullscreen (covering the OS taskbar/top bar); `false` restores the prior bounds; omitted `fullscreen` defaults to `true`; `windowId` defaults to the sandbox's own window | `INVALID_OPERATION` is never returned here (an unmaximized precondition applies only to `setPosition`); foreign `windowId` → `PERMISSION_DENIED` `That window belongs to another app`; `NOT_FOUND` `Window not found`; `UNAVAILABLE` `Window manager not available` |
| `window.setAlwaysOnTop(alwaysOnTop, windowId?)` | `undefined` — pins the window above the normal stacking range or returns it to it | `INVALID_ARGS` `alwaysOnTop must be a boolean`; foreign `windowId` → `PERMISSION_DENIED`; `NOT_FOUND`; `UNAVAILABLE` |
| `window.setPictureInPicture(enabled, video?)` | `undefined` — with `video`, shows it in a floating player, same as `video.requestPictureInPicture()`; without, shrinks the app's window to a pinned corner | `UNAVAILABLE` `Window manager not available` |
| `window.focus(windowId?)` | `undefined` — raises and focuses one of the app's OWN windows (restores a minimized one) | `NOT_FOUND` `Window not found`; foreign `windowId` → `PERMISSION_DENIED`; `UNAVAILABLE` `Window manager not available` |
| `window.setPointerLock(locked, windowId?)` | `undefined` — OS-level pointer lock: drives the browser's REAL Pointer Lock API inside the window's content (guest), so the cursor is genuinely hidden and trapped, `mousemove` delivers relative `movementX`/`movementY` (absolute `clientX`/`clientY` stop updating while locked), and the browser's own `pointerlockchange`/`pointerlockerror` events fire — the semantics 3D games and remote-desktop apps need. Calling `requestPointerLock()` directly in the app's own content is equally permitted; the OS-level form additionally covers host-managed release (Escape, focus moving to another window, window close) and re-engages the lock after guest navigations. The native lock needs transient user activation — called outside a user gesture, the cursor hides immediately and the true lock engages on the next pointerdown/keydown in the window | `INVALID_ARGS` `locked must be a boolean`; foreign `windowId` → `PERMISSION_DENIED`; `NOT_FOUND`; `UNAVAILABLE` |
| `window.onChange(cb)` | `off: () => void`; callback receives `{windowId:string,event:'moved'\|'resized'\|'fullscreen'\|'closed',bounds:{x:number,y:number,width:number,height:number}}` for every window of THIS app — user-driven drags/resizes/close and app-driven move/resize/fullscreen alike | rejects TypeError if cb not fn |
| `window.create(options?)` | Raw `{success:boolean,windowId:string}` — spawns a secondary OS window running the app's entry again (the launch options mark it secondary) | no permission; `options` may carry finite `width`, `height`, `x`, `y`, booleans `fullscreen`, `frame`, and `alwaysOnTop` (`frame:false` creates a frameless window; an `alwaysOnTop:true` create is applied to the created window), and `title` (≤ 200 chars); **max 8 open windows/app** (`RESOURCE_LIMIT` `An app may have at most 8 open windows`); `UNAVAILABLE` `Window manager not available` |
| `window.setPosition(x, y, windowId?)` | Raw `{success:true,x:number,y:number}` (work-area-clamped); `windowId` defaults to the sandbox's own window | no permission; `x`/`y` must be finite (`INVALID_ARGS` `x and y must be finite numbers`); another app's `windowId` rejects `PERMISSION_DENIED` `That window belongs to another app`; `NOT_FOUND` `Window not found`; `INVALID_OPERATION` `Unmaximize the window before setting its position` |

## 4.9 `dialog` — unified pickers

| Method | Returns | Errors / limits |
|---|---|---|
| `dialog.pickOpen(options)` | Raw single `{success:boolean,file:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}}` or multi `{success:boolean,files:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}[]}`; cancel resolves `{cancelled:true}` | **user-mediated, no permission gate**; interactive 10-min timeout; accept ≤ 20 entries (≤ 64 chars each) or one ≤ 512-char string; multi ≤ 25 files (`LIMIT_REACHED`); read cap **10 MB** per file on the default styled picker (`DIALOG_ERROR` `Selected files are limited to 10 MB`; `FILE_TOO_LARGE` is the `nova:files:open` code) while `style:'system'` picks from the app-accessible sandbox VFS with **no** per-file read cap; `INVALID_ARGS`, `PERMISSION_DENIED`, `DIALOG_ERROR`, `PICKER_ERROR` |
| `dialog.pickSave(options)` | Raw `{success:boolean,file:{id:string,name:string,mimeType:string,size:number,path:string}}`; cancel resolves `{cancelled:true}` | same shape; `suggestedName` ≤ 255; content ≤ 10 MB; overwriting a non-owned VFS file needs user confirm (`UNAVAILABLE` when confirm is unavailable); `WRITE_ERROR` |

Both styles only ever hand the app what the user actively chose — that is the boundary, hence no permission.

## 4.10 `app` / `data`

| Method | Returns | Errors / limits |
|---|---|---|
| `app.info` | Raw `{success:true,id:string,name:string,version:string,icon:string|null,type:string,permissions:string[],optionalPermissions:string[]}` (own manifest facts) | `UNAVAILABLE` `No app context` |
| `app.list` | Raw `{success:boolean,apps:{id:string,name:string,version:string,icon:string|null,iconUrl:string|null,description:string,categories:string[],verified:boolean,system:boolean,signer:string|null,manifest?:{system:boolean},source:string,builtin:boolean,devOnly:boolean}[]}` | `system:apps` |
| `app.launch(appId, options?)` | Raw `{success:boolean,windowId:string|null}` | ANY-of `system:app-launch`/`system:apps`; 30/min; file intents stripped |
| `app.openUrl(url)` | Raw `{success:true,windowId:string}` | no permission; http(s), credential-free |
| `app.share(data)` | action result (§5) | no permission; **5 sheets/min**; text ≤ 4000, title ≤ 120 |
| `app.openWith(fileId)` | chooser result | fileId ≤ 200 chars; file must be granted/resolvable |
| `app.onProtocol(cb)` | `off: () => void`; callback receives `{scheme:string,url:string}` — the launch-time `protocolIntent` replays on registration, live opens arrive as pushes | no permission (`manifest.handles.protocols` selection); throws TypeError if cb not fn |
| `data.export(options)` | `{success, envelope}` | `data:export`; `keys` ≤ 1000 |
| `data.import(envelope)` | `{success:boolean,importedKeys:number,failedKeys:{key:string,reason:string}[]}` | `data:export`; merge-only; `POLICY_BLOCKED` foreign envelope |
| `data.backup` | `{success, envelope}` | `data:backup` |
| `data.restore(envelope, options?)` | `{success:boolean,restoredKeys:number,cleared:boolean,failedKeys:{key:string,reason:string}[]}` | `data:backup`; checksum mismatch → `INVALID_ARGS` |

## 4.11 `share` / `alarms` / `push`

| Method | Returns | Errors / limits |
|---|---|---|
| `share.onInbound(cb)` | `off`; callback receives `{title:string,text:string,url:string,file?:{id:string,name:string,mimeType:string,size:number},sourceAppId:string|null,firedAt:string,queued?:true}` | rejects TypeError; requires `system:share-target` grant + manifest `shareTarget` to receive; host re-checks on delivery; delivered to one live sandbox of the app (a queued share is delivered once, to the first sandbox that becomes ready) |
| `alarms.create(options)` | `{success:boolean,replaced:boolean,alarm:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}}` | `system:schedule`; name 1–64 chars `^[\w.:\-]+$`; **exactly one** of `when` (future epoch-ms, ≤ 1 year out) or `periodMinutes` (≥ **15**); 32/app (`RATE_LIMITED` `Max 32 alarms per app`); same-name create replaces |
| `alarms.clear(name)` | `undefined` (raw `{success, cleared}`) | `system:schedule` |
| `alarms.getAll` | `{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}[]` (own app only; raw `{success:boolean,alarms:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}[]}` is unwrapped; malformed or missing host arrays normalize to `[]`) | `system:schedule` |
| `alarms.onAlarm(cb)` | `off`; callback receives `{name:string,alarm:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number},firedAt:string,queued?:true}`; timestamps are epoch milliseconds in `alarm`, ISO 8601 in `firedAt` | rejects TypeError; fires in live sandboxes; one-shots missed while closed are queued (≤ 8, newest kept) and delivered after the next `nova:ready` |
| `push.register` | `{success, token, endpoint, queued?, replaced?, subscribed}` — `endpoint` is an absolute URL ending in `/api/push/publish` (origin plus path); token is stable per install (`nps_` + 32 hex); repeated registration reuses it | `push:receive`; token generation fails closed without CSPRNG |
| `push.unregister` | `undefined` (drops token AND queue) | `push:receive` |
| `push.onMessage(cb)` | `off`; callback receives `{appId:string,id:string,title:string,body:string,data:string|number|boolean|null|{[key:string]:string|number|boolean|null|{[nestedKey:string]:string|number|boolean|null}|(string|number|boolean|null)[]}|(string|number|boolean|null)[],sentAt:string,queued?:true}`; absent title/body/data normalize to `''`, `''`, and `null`; `sentAt` is ISO 8601 | rejects TypeError; delivered to one live sandbox of the app (a queued message is delivered once, to the first sandbox that becomes ready); inbound budgets: title ≤ 200, body ≤ 2000, serialized data ≤ 4096 UTF-8 bytes, id ≤ 64, host queue ≤ 8 |

## 4.12 `settings` / `ready` / `events` / `geolocation`

| Method | Returns | Errors / limits |
|---|---|---|
| `settings.get(key)` | Stored `JsonValue`, or **`undefined`** when unset | `system:info`; key must be in the 29-key readable allowlist else `PERMISSION_DENIED` `Settings key '<key>' is not readable by apps` |
| `settings.set(key, value)` | `undefined` | `system:settings` (wallpaper keys exempt); writable allowlist (readable minus `osVersion`/`devMode`); `POLICY_BLOCKED` for wallpaper policy |
| `ready.get` | `{appId:string|null,permissions:string[],optionalPermissions:string[],osVersion:string|null,securityPatch:string|null,username:string|null}` (username null unless system app); raw response also has `success:boolean` | none |
| `events.on(name, cb)` | Promise<off>; host unsubscribes when the last listener for the name goes (and no v1 listener holds it) | see §6.2 for names/gates; rejects the host error on refusal (local listener rolled back) |
| `events.subscribe(name)` | raw | rejects `ALREADY_SUBSCRIBED` if `on`/v1 already subscribed the name |
| `events.unsubscribe(name)` | `undefined` | none (own-sandbox only) |
| `geolocation.getCurrentPosition(options?)` | `{coords:{latitude:number,longitude:number,altitude:number|null,accuracy:number,altitudeAccuracy:number|null,heading:number|null,speed:number|null},timestamp:number}` | `device:geolocation`; supported Linux options and timeout behavior are in §5.24; Linux uses GeoClue/BeaconDB and accepts city-level IP fixes when precise hardware is unavailable; the one-shot surface has **no watchPosition by design** — continuous tracking is the separate critical-tier grant below |
| `geolocation.watchPosition(cb, options?)` | `{watchId:string,intervalMs:number,clearWatch:()=>Promise<void>}`; the callback receives `{watchId,position:{coords:{latitude:number,longitude:number,altitude:number|null,accuracy:number,altitudeAccuracy:number|null,heading:number|null,speed:number|null},timestamp:number}}` pushes | `device:geolocation:background`; **1 watch/app** (`RESOURCE_LIMIT` `An app may have at most 1 active geolocation watch`); poll interval 1000–60000 ms (default 5000); the grant is re-checked every poll, so revocation stops delivery mid-watch |
| `geolocation.clearWatch(watchId)` | Raw `{success:boolean,cleared:boolean}` | `device:geolocation:background` |
| `geolocation.addGeofence({name?, latitude, longitude, radius})` | Raw `{success:boolean,geofenceId:string,radius:number}` | `device:geolocation:background`; `name` ≤ 64 chars; **16 fences/app** (`RESOURCE_LIMIT` `Max 16 geofences per app`); radius ≥ 50 m (`INVALID_ARGS` `geofence radius must be at least 50 meters`); enter/exit transitions re-arm only after the position clears the boundary |
| `geolocation.removeGeofence(geofenceId)` | Raw `{success:boolean,removed:boolean}` | `device:geolocation:background`; `INVALID_ARGS` `geofenceId is required` |
| `geolocation.onGeofence(cb)` | `off: () => void`; callback receives `{geofenceId:string,name:string|null,type:'enter'\|'exit',latitude:number,longitude:number,at:string}` | `device:geolocation:background`; rejects TypeError if cb not fn |

Readable settings keys (29, case-sensitive): `_hiddenDevIconPositions`,
`accentColor`, `autoLock`, `browserPartitionId`, `clockFormat`, `cursorSize`,
`customWallpaper`, `debugOverlayVisible`, `desktopGridSpacing`,
`desktopIconPositions`, `desktopIconSize`, `devMode`, `filesViewOnly`,
`highContrast`, `osVersion`, `pinnedApps`, `prohibitWallpaperChange`,
`reduceMotion`, `region`, `removeTransparency`, `showDesktopIcons`,
`showTaskbarClock`, `taskbarAutoHide`, `taskbarPosition`, `taskbarSize`,
`theme`, `timezone`, `username`, `wallpaperId`.

## 4.13 `calendar` / `contacts`

| Method | Returns | Errors |
|---|---|---|
| `calendar.list` | `{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]` — raw response `{success:boolean,events:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]}` is unwrapped (shared store); malformed or missing host arrays normalize to `[]` | `calendar:read` |
| `calendar.save(event)` | Saved event `{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}` — extracted from raw `{success:boolean,event:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}}` | `calendar:write`; `INVALID_EVENT` `Event must have a title and a YYYY-MM-DD date` |
| `calendar.remove(id)` | `boolean` — extracted from raw `{success:boolean,removed:boolean}` | `calendar:delete`; `INVALID_ID` |
| `contacts.list` | `{id:string,name:string,email:string,phone:string,notes:string}[]` — raw response `{success:boolean,contacts:{id:string,name:string,email:string,phone:string,notes:string}[]}` is unwrapped (shared store); malformed or missing host arrays normalize to `[]` | `contacts:read` |
| `contacts.save(contact)` | Saved contact `{id:string,name:string,email:string,phone:string,notes:string}` — extracted from raw `{success:boolean,contact:{id:string,name:string,email:string,phone:string,notes:string}}` | `contacts:write`; `INVALID_CONTACT` `Contact must have at least a name` |
| `contacts.remove(id)` | `boolean` — extracted from raw `{success:boolean,removed:boolean}` | `contacts:delete`; `INVALID_ID` |

## 4.14 `mail` / `admin`

These namespaces follow the same behavior as their v1 counterparts (§3.21 and §3.22).

| Method | Contract |
|---|---|
| `mail.connect`, `mail.disconnect`, `mail.restore`, `mail.account`, `mail.folders`, `mail.messages`, `mail.message`, `mail.search`, `mail.preview`, `mail.markRead`, `mail.move`, `mail.send`, `mail.remove`, `mail.openLink` | Same payloads, results, errors, and permission gates as the corresponding `nova.mail.*` methods in §3.22. |
| `admin.auditQuery`, `admin.systemGet`, `admin.systemSet`, `admin.usersList`, `admin.usersRevoke`, `admin.appsList` | Same payloads, results, errors, and gates as the corresponding `nova.admin.*` methods in §3.21. |

## 4.15 `background` / `permissions`

| Method | Returns | Errors / limits |
|---|---|---|
| `background.stayAlive(enabled?)` | `{enabled}` | `system:background:live`; session-only |
| `background.wakeDone` | `undefined` | none (scheduler pre-verified) |
| `background.onWake(cb)` | `off`; fires only in wake-cycle sandboxes; payload `{wokeAt, deadlineMs}` | rejects TypeError |
| `background.startTask(name?)` | Raw `{success:boolean,taskId:string,name?:string}` — a long-running task that bypasses the 10 s wake cutoff; the scheduler re-arms the wake deadline while tasks run (hard ceiling 30 min per wake) and a pinned Stop-badge notification appears | `system:background:task`; `name` 1–64 chars; **4 tasks/app** (`RESOURCE_LIMIT` `An app may run at most 4 background tasks`); tasks die with the sandbox |
| `background.stopTask(taskId)` | Raw `{success:boolean,stopped:boolean}` | `system:background:task`; `INVALID_ARGS` `taskId is required` |
| `background.onTaskStopped(cb)` | `off`; callback receives `{taskId:string,name:string|null,reason:string,at:string}` | `system:background:task`; rejects TypeError if cb not fn |
| `permissions.request(permission, reason?)` | **boolean** granted | prompt rate limit 3/60 s + 5 s→15 min cooldown (§7) |
| `permissions.checkRateLimited(permission)` | Raw `{limited:false}` or `{limited:true,retryAfterMs:number}` | none (peek only; never prompts) |
| `permissions.query(permission)` | `'granted'\|'denied'\|'prompt'` — the LIVE grant state, distinct from `ready.get()`'s launch-time snapshot: it reflects revocations and runtime grants made since launch; never prompts, so it is safe to call in render paths | no permission (only ever answers about the caller's own grants); `INVALID_ARGS` `permission is required`; `UNAVAILABLE` `Permission manager not available` |

## 4.16 `net`

| Method | Returns | Errors / limits |
|---|---|---|
| `net.websocket(url, protocols?)` | handle `{wsId, readyState, onMessage(cb), onError(cb), onClose(cb), send(data), close(code, reason)}` — callbacks validated (throw TypeError), own listener registry independent of v1's | `net:websocket`; internal destinations additionally need `net:internal`; ws/wss only (`INVALID_ARGS` for invalid URL/protocol); credentials in URL rejected; 4 sockets/app, frames ≤1 MiB, 30 sends/s/app; open timeout 10 s |

## 4.17 `registry` — NovaByte Registry

Registry access is limited by hive and permission. Apps may write to their own `HKNA/<appId>/` subtree; broader system-wide or user-wide access requires additional permissions. See [`permissions.md`](../app/permissions/index.md) before using the registry API.

| Method | Returns | Errors / limits |
|---|---|---|
| `registry.get(path)` | stored value, or `undefined` when absent (bare key path = key default) | `registry.read`; the registry feature must be available |
| `registry.stat(path)` | Raw `{found:boolean,path:string,type?:string,data?:JsonValue,lastModified?:number,expanded?:string}` | `registry.read` |
| `registry.set(path, value, type?)` | Raw `{success:boolean,path:string,type:string}` | `registry.write`; `INVALID_ARGS` (`value is required (null is only valid for REG_JSON)`); depth ≤ 16, name ≤ 64, value ≤ 256 KB (`QUOTA_EXCEEDED`); `INVALID_VALUE` |
| `registry.remove(path, options?)` | Raw `{success:boolean,path:string,removed:string}`; `options` is an optional object whose `recursive` property is boolean. The facade sends that property as top-level `{recursive:boolean}` alongside `{path:string}`. | `registry.write`; keys need `recursive:true` else `SUBTREE_NOT_EMPTY` |
| `registry.list(path)` | Raw `{path:string,keys:string[],values:{[name:string]:{type:string,data:JsonValue,lastModified:number,expanded?:string}},link?:string}`; value paths list as leaves | `registry.read`; `NOT_FOUND` `no such key: <path>` |
| `registry.export(path)` | Raw `{path:string,data:JsonValue}` | `registry.read` |
| `registry.import(path, data)` | Raw `{success:boolean,path:string,merged:number}` | `registry.write`; `INVALID_ARGS` (`import needs a target key path`) |
| `registry.watch(path, cb)` | Promise<off>; callback receives `{path:string,type:string|null,value:JsonValue,appId?:string,source?:string}` | requires `registry.read` |

Types: `REG_SZ`, `REG_DWORD`, `REG_QWORD`, `REG_BOOL`, `REG_JSON`, `REG_BINARY`, `REG_MULTI_SZ` (explicit-only), `REG_EXPAND_SZ`, `REG_LINK`; auto-detection for untyped values; The `HKCU` alias refers to the current user hive.

## 4.18 `vpn` — user-controlled WireGuard provider

| Method | Returns | Errors / limits |
|---|---|---|
| `vpn.registerProvider(config)` | `{registered:true, providerId}` | `vpn:provider`; restricted WireGuard profile, ≤16 KiB; profile is stored but not activated |
| `vpn.removeProvider` | `{removed, providerId?}` | `vpn:provider`; removes this app's profile and disconnects it if active |
| `vpn.getStatus` | `{registered, active}` for the calling app | `vpn:provider` |

## 4.19 `display` / `auth` / `tray` / `shortcuts` / `widgets` / `autofill` — NBOSP 3.1 host services

The NBOSP 3.1 host-service expansion. `display`, `auth`, `window.create/setPosition`, and protocol delivery are ungated surfaces; `tray`, `shortcuts`, `widgets`, the media pickers (§4.4), persist handles and trash (§4.3), background watches and tasks (§4.12/§4.15), and autofill sit behind their own permissions (see [`permissions.md`](../app/permissions/index.md)). Raw channel rows live in §5.30.

| Namespace | Member contract |
|---|---|
| `display.getAll()` | Display record array `{id:string,index:number,x:number,y:number,width:number,height:number,scaleFactor:number,isPrimary:boolean,workArea:{x:number,y:number,width:number,height:number}}[]`; Chromium display geometry as the window manager sees it (NW `Screen` when available, else the single virtual screen). `isPrimary` marks the display at the arrangement origin (`x`/`y` = 0), not necessarily the first entry. `workArea` is where the window manager keeps windows: on the single screen it is the area minus the taskbar; with several screens it is NW's `work_area`, and without either it equals the bounds. No permission — geometry facts. |
| `auth.verify(reason?)` | `true` after the user passes the trusted host PIN/passphrase/WebAuthn verification dialog, `false` otherwise (a dismissed dialog resolves `false`, not a rejection). `reason` ≤ 200 characters is shown in the dialog. The secret only travels dialog → `SessionManager.unlock` (the `/api/auth/reverify` round trip); the app sandbox receives the boolean and never the credential. **5/min per app** (`RATE_LIMITED` `Max 5 authentication verifications per minute`); `UNAVAILABLE` when the dialog or session re-verification is unavailable. |
| `tray.create({tooltip?, icon?, menu?})` | Raw `{success:true,trayId:string}`; `tooltip` ≤ 100 chars (defaults to the app name), `icon` from the 22-id allowlist, `menu` up to 32 `{id:string,label:string}` items (id slug ≤ 64). **1 icon/app** (`RESOURCE_LIMIT` `An app may have at most 1 tray icon`). |
| `tray.update({tooltip?, icon?, menu?})` | Raw `{success:true,trayId:string}`; `NOT_FOUND` `No tray icon is registered for this app` before a create. |
| `tray.remove()` | Raw `{success:true,removed:boolean}` (idempotent). |
| `tray.onAction(cb)` | `off`; callback receives `{trayId:string,actionId:string}` when a menu item is clicked. |
| `shortcuts.registerGlobal(accelerator)` | Raw `{success:true,shortcutId:string,accelerator:string}` (re-registering an accelerator returns `replaced:true`); accelerators are `Ctrl+Alt+P`-style strings ≤ 64 chars, normalized to sorted modifiers plus exactly one key. Reserved OS keys — the Super/Meta/Cmd family and Escape — are rejected (`INVALID_ARGS` `Reserved OS keys cannot be used in global shortcuts`), as are modifier-only combos (`INVALID_ARGS` `A global shortcut needs a valid accelerator like Ctrl+Alt+P with at least one non-modifier key`). **16 shortcuts/app** (`RESOURCE_LIMIT` `An app may register at most 16 global shortcuts`). If the OS refuses the machine-wide registration (usually the combination is already taken by another application), the call rejects with `HOTKEY_UNAVAILABLE` and nothing is registered for the app — catch it and fall back to another accelerator or an in-page hotkey. |
| `shortcuts.unregisterGlobal(shortcutId?)` | Raw `{success:true,removed:boolean}`; omitting `shortcutId` clears every registered shortcut. |
| `shortcuts.onTriggered(cb)` | `off`; callback receives `{shortcutId:string,accelerator:string}` when the combo fires machine-wide. |
| `widgets.update({widgetId?, html, css?})` | Raw `{success:true,widgetId:string,created:boolean}` — with a `widgetId` this window created, updates that widget (`created:false`); with `widgetId` omitted or not one of this window's widgets, creates a new widget (up to the 4/app cap) under a generated id (`created:true`). `html` is required (≤ 100,000 chars) and must survive DOMPurify sanitization with `script`/`iframe`/`object`/`embed`/`base`/`meta`/`link` and `srcdoc` stripped (`INVALID_ARGS` `Widget HTML is required, limited to 100000 characters, and must survive sanitization`); `css` ≤ 50,000 chars; every `on*` attribute of the rendered subtree is stripped — the script-free CSP posture. **4 widgets/app** (`RESOURCE_LIMIT` `An app may have at most 4 widgets`); **30 updates/min** (`RATE_LIMITED` `Max 30 widget updates per minute`). |
| `widgets.remove(widgetId?)` | Raw `{success:true,removed:boolean}`; omitting `widgetId` removes every widget. |
| `widgets.onAction(cb)` | `off`; callback receives `{widgetId:string,type:'click'\|'input'\|'change',action:string|null,field:string|null,value?:string,checked?:boolean}` — only `[data-nova-action]`/`[data-nova-field]` interactions push back (action/field ≤ 100, value ≤ 4096). |
| `autofill.registerProvider(types)` | Raw `{success:true,types:string[]}`; `types` is a non-empty subset of `password`, `passkey`, `card`, `address` (`INVALID_ARGS` `types must be a non-empty subset of password, passkey, card, address`). The most recently registered provider serves a type. |
| `autofill.reply(callId, fields)` | Raw `{success:true,delivered:boolean}` — answers a query with `{[name:string]:string}` fields (**≤ 32 fields of ≤ 4096 chars**, `INVALID_ARGS` otherwise) or cancels it with `null`; a reply after the 60 s expiry or once the user closed the popup resolves to `{success:true,delivered:false,reason:'inactive'}` (nothing is filled). |
| `autofill.suggest(callId, suggestions)` | Raw `{success:true,delivered:boolean}` — answers a query with 1–16 `{id?, title?, subtitle?, fields}` suggestions the OS lists in its own popup. The user picks one; only that record's matching value is filled, into the focused field only. Titles/subtitles are ≤ 120 chars (`INVALID_ARGS` `suggestions must be an array of 1 to 16 items of {id?, title?, subtitle?, fields}`). |
| `autofill.onQuery(cb)` | `off`; callback receives `{callId:string,type:string,origin:string|null,formFields:{name:string,type:string}[],requester:{appId,name}|null}` — the trusted host broker asking this provider to fill. `requester` names the app whose field has focus; for a page inside an app `origin` is `null`. |

---
