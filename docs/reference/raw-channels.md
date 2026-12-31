# 5. Raw channel reference

The following tables document the raw `nova:*` channel contracts, including channels that also have facade methods. Prefer a facade when one is available; use the raw channel when you need its documented payload or response behavior.

- **Facade** — the v1/v2 method(s) that wrap the channel.
- **Permission** — permission required by the app-facing API. Additional feature requirements are listed under errors and notes.
- **Rate limit** — per-app sliding 60 s window unless noted.
- **Payload** / **Response** — request/response field shapes (defaults and clamps stated).
- **Errors** — error codes the handler can emit (messages in §8 where listed).

Calls can reject with `PERMISSION_DENIED`, `INVALID_ARGS`, `NOT_FOUND`, or other errors listed in each row.
Payload shapes in this section describe the raw IPC envelope. Facade method
arguments may be a subset or a transformed value; use the facade signature
when calling a facade. For example, `novaOS.geolocation.getCurrentPosition({
timeout:5000})` sends the raw payload `{options:{timeout:5000}}`. An
unlisted top-level payload key is ignored by the handler unless §2's
extra-key table states a different behavior. Nested object fields are handled
according to the channel-specific rule; do not infer that an unlisted nested
field is validated, forwarded, or preserved.

## 5.0 Channel index

| Family | Permission area | Section |
|---|---|---|
| Lifecycle and app info | None | §5.1 |
| Filesystem and media | `fs:access`, media permissions, or user selection | §5.2 |
| File and system dialogs | User-mediated | §5.3 |
| Storage | Own app namespace | §5.4 |
| Data portability | `data:export` / `data:backup` | §5.5 |
| Appearance | None | §5.6 |
| Context menu and overlay | `sandbox:nested-webview` opt-in and grant | §5.7 |
| Share, URL, email, download | Varies by feature | §5.8 |
| Apps and Home | `system:apps` / `system:app-launch` | §5.9 |
| Window controls | None | §5.10 |
| Clipboard | `clipboard:read` / `clipboard:write` | §5.11 |
| Permission requests | Prompt limits | §5.12 |
| Events | `system:events` and domain permissions | §5.13 |
| App-to-app IPC | `apps:communicate` | §5.14 |
| Background work | `system:background` / `system:background:live` | §5.15 |
| Networking | Network permissions | §5.16 |
| Notifications | `device:notifications` | §5.17 |
| Settings and wallpaper | `system:info` / `system:settings` | §5.18 |
| Registry | `registry.read` / `registry.write` | §5.19 |
| Alarms | `system:schedule` | §5.20 |
| Secrets | `secrets:store` | §5.21 |
| Push | `push:receive` | §5.22 |
| Badge | `system:badge` | §5.23 |
| Devices | Device-specific permissions | §5.24 |
| Calendar and contacts | Domain permissions | §5.25 |
| System information and locale | `system:info` or none | §5.26 |
| Mail | Mail permissions | §5.27 |
| Admin | Admin permissions and account eligibility | §5.28 |
| Nested webview | `sandbox:nested-webview` | §5.29 |
| NBOSP 3.1 host services | Ungated or per-service permissions | §5.30 |

## 5.1 Lifecycle & meta

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:ready` | `nova.app.getInfo()`, `novaOS.ready.get()` | None | none | `{}` | `{success:true,appId:string|null,permissions:string[],optionalPermissions:string[],osVersion:string|null,securityPatch:string|null}`; `username` is present only for a verified system-signed system app and is omitted otherwise (the facade normalizes an absent value to `null`). After the response it flushes queued background wakes, alarms, inbound shares, and push messages. | `UNAVAILABLE` `No app context for ready handshake` |
| `nova:app:info` | `novaOS.app.info` | None | none | `{}` | `{success:true,id:string,name:string,version:string,icon:string|null,type:string,permissions:string[],optionalPermissions:string[]}` | `UNAVAILABLE` `No app context` |

## 5.2 Filesystem

App-private files are available to the owning app. Shared files require the relevant permission or a user selection; media access may require a matching media permission.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:fs:read` | `novaOS.fs.read/appdata.read/shared.read` | Varies by path or user selection | none | `{path:string}` or `{id:string}` | file `{success:boolean,data:string,encoding?:'base64',mimeType:string,name:string,size:number,id:string,path:string,modified:number,created:number}`; folder `{success:boolean,isFolder:true,name:string,id:string,path:string,children:{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,modified:number,created:number}[]}` | `NOT_FOUND` `File or folder not found`; `PERMISSION_DENIED` (folder listing / file contents variants); ledger `noteBytes(read)` |
| `nova:fs:write` | `novaOS.fs.write/appdata.write` | Varies by path or user selection | none | picked: `{id:string,content:string}`; path: `{path:string,content:string,mimeType?:string}` (`mimeType` for create, default `text/plain`) | create `{success:true,id:string,path:string}`; update (picked id or path) `{success:true,id:string}` | `INVALID_ARGS` (`content is required`, `path and content are required`, `Content is not JSON-serializable: ${e.message}`); `INVALID_OPERATION` `Cannot write to a folder`; `PERMISSION_DENIED` (`shared:/media: roots cannot address app data`, write-grant variants); `NOT_FOUND` (`Selected file no longer exists`, `Parent folder not found`); `UNAVAILABLE` (confirmation unavailable) |
| `nova:fs:delete` | `novaOS.fs.remove/appdata.remove` | Varies by path or user selection | none | `{path?:string,id?:string,permanent?:boolean}` (`permanent:true` bypasses trash) | `{success:true}`; confirm-cancel resolves `{cancelled:true}` | `NOT_FOUND`; `PROTECTED_LOCATION` `System filesystem roots cannot be deleted` (root, trash, `/data`); `PERMISSION_DENIED`; `UNAVAILABLE` `User confirmation is required to delete a shared file` |
| `nova:fs:list` | `novaOS.fs.list/appdata.list/shared.list` | Varies by path | none | `{path:string}` (folder only) | `{success:boolean,path:string,files:{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,modified:number,created:number}[]}` | `NOT_FOUND` `Folder not found`; `INVALID_OPERATION` `Path is not a folder`; `PERMISSION_DENIED` |
| `nova:fs:mkdir` | `novaOS.fs.mkdir` | App-owned paths; shared paths need `fs:access` | none | `{path (parent), name}`; own-subtree ancestors auto-created | `{success, id, path}` | `INVALID_ARGS` `name is required`; `PERMISSION_DENIED` (`shared:/media: roots cannot address app data`, `Folders can only be created in app-owned storage unless fs:access is enabled`); `NOT_FOUND` `Parent folder not found` |
| `nova:fs:stat` | `novaOS.fs.stat` | Varies by path | none | `{path?:string,id?:string}` | `{success:boolean,stat:{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,path:string,parentId:string|null,created:number,modified:number,accessed:number,permissions:{read:boolean,write:boolean,execute:boolean},sha256:string|null,tags:string[]}}` | `NOT_FOUND` `File not found`; `PERMISSION_DENIED` `Shared file metadata requires fs:metadata or the matching media read grant` |
| `nova:fs:rename` | `novaOS.fs.rename` | Varies by path or user selection | none | `{path\|id, name}` | `{success, name}` | `NOT_FOUND`; `PERMISSION_DENIED`; `UNAVAILABLE` `User confirmation is required to rename a shared file`; `INVALID_ARGS` `name is required` |
| `nova:fs:move` | `novaOS.fs.move` | Varies by path or user selection | none | `{path\|id, destPath}` (destination parent) | `{success, path}` | `NOT_FOUND` (`File not found`, `Destination folder not found`); `PERMISSION_DENIED` (move grant / `shared:/media:` roots / `Destination folder is outside this app's data directory`) |
| `nova:media:query` | `novaOS.media.query` | Matching media permission | none | `{type:'all'\|'image'\|'audio'\|'video',offset?:number,limit?:number}` | `{files:{id:string,name:string,type:'image'\|'audio'\|'video',mimeType:string,size:number,created:number,modified:number,path:string}[]}` (no `success` field; filtered by readability) | `INVALID_ARGS` `type must be all, image, audio, or video`; `PERMISSION_DENIED` `Media queries require a matching media-read grant, fs:metadata, or fs:access`; `UNAVAILABLE` `NovaByte MediaStore is unavailable`; `INTERNAL_ERROR` with `Media query offset must be a non-negative integer`, `Media query limit must be a positive integer`, `Media query options must be an object`, or `Media type must be all, image, audio, or video` |
| `nova:fs:watch` | `novaOS.fs.watch` | **`fs:watch`** (grant row) | 8 watchers/app; pushes 60/min | `{path:string,watcherId?:string}` (id honored only if unused or own; pattern `^w_[a-z0-9_]{4,64}$`) | `{success:boolean,watcherId:string,path:string}` | `NOT_FOUND`; `PERMISSION_DENIED` (read-parity: watching is reading); `RATE_LIMITED` `Max 8 watchers per app`. Push: `nova:fs:changed {watcherId:string,path:string,kind:'created'\|'changed'\|'deleted',timestamp:string}`, polled every 2000 ms, debounced 300 ms; rate-limited events are dropped (snapshot advanced) |
| `nova:fs:unwatch` | `novaOS.fs.unwatch`, `watch.unwatch` | None | none | `{watcherId:string}` | `{success:boolean,cleared:boolean}` (idempotent; foreign id = `cleared:false`) | — |

## 5.3 File and system dialogs — user-mediated

All are **interactive** (10-min shim timeout). Picking grants scoped access: VFS node ids join `sandbox.pickedFileIds`; host paths must round-trip the trusted picker (absolute path, basename match, regular file, no symlinks on write).

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:files:open` | `nova.files.open(options)` | None | none | `{title?:string,startPath?:string,accept?:string|string[]}`; title is truncated to 100 chars; `startPath` is used only when a string ≤4096 chars | `{cancelled:false,file:{id:string,name:string,content:string,mimeType:string,size:number,path:string,encoding?:'base64'}}` (+ scoped access granted); cancel `{cancelled:true}` | `INVALID_ARGS` (invalid accept array); `UNSUPPORTED_TYPE` `Selected file is not available as text`; `FILE_TOO_LARGE` (> **10 MB**, VFS pick); `PICKER_ERROR` (host-path pick > **10 MB** → `Selected files are limited to 10 MB`); `PERMISSION_DENIED` (VFS resolve) |
| `nova:files:save` | `nova.files.save(options)` | None | none | `{content:string,mimeType?:string,filename?:string,title?:string,startPath?:string}` (`content` ≤ 10 MB UTF-8; filename truncated to 255 chars, title to 100; `startPath` used only when a string ≤4096 chars) | `{cancelled:false,file:{name:string,mimeType:string,size:number,path:string}}`; cancel `{cancelled:true}` | `INVALID_ARGS` `content must be a string up to 10 MB`; `PICKER_ERROR`; `UNAVAILABLE` `User confirmation is required to overwrite a shared file`; `PERMISSION_DENIED` |
| `nova:dialog:open` | Deprecated legacy route; `novaOS.dialog.pickOpen({style:'system'})` | None | none | `{title?:string,accept?:string|string[]}`; title is dialog subtitle; `accept` filters selectable files; browses the app-accessible sandbox VFS only — no per-file size cap on read | `{success:true,file:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}}`; cancel `{cancelled:true}` | `INVALID_ARGS` (invalid accept array); `PERMISSION_DENIED` `Selected file is outside this app's accessible files` |
| `nova:dialog:save` | Deprecated legacy route; `novaOS.dialog.pickSave({style:'system'})` | None | none | `{title?:string,suggestedName?:string,content?:string\|JSON-serializable,mimeType?:string}`; `title` is subtitle, `suggestedName` preselects a matching existing file; raw `accept`/`filter` are display hints only in save mode; unrecognized MIME values fall back to filename inference or `text/plain` | `{success:true,file:{id:string,name:string,path:string}}`; cancel `{cancelled:true}` | `WRITE_ERROR` `Failed to write file`; `PERMISSION_DENIED` `Selected folder is outside the accessible files`; `UNAVAILABLE` (confirmation unavailable when overwriting a shared file) |
| `nova:sysdialog:open` | `novaOS.dialog.pickOpen` (default style) | None | none | `{title?:string,startPath?:string,accept?:string|string[],multiple?:boolean}`; title truncated to 100 chars, startPath used only when a string ≤4096 chars; only literal `multiple:true` enables multi-select | `{success:true,file:FileDescriptor,files:FileDescriptor[]}` (both returned; `file` is the first result and `files` is always an array; descriptor: `{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}`); cancel `{cancelled:true}` | `UNAVAILABLE` `SystemDialogs not loaded`; `INVALID_ARGS`; `PERMISSION_DENIED` `Selected file is outside this app's accessible files`; `LIMIT_REACHED` (multi > **25**); `DIALOG_ERROR` (incl. the per-file read cap: > **10 MB** → `Selected files are limited to 10 MB`) |
| `nova:sysdialog:save` | `novaOS.dialog.pickSave` (default) | None | none | `{title?:string,startPath?:string,suggestedName?:string,accept?:string|string[],content?:string\|JSON-serializable,mimeType?:string}`; title truncated to 100 chars, suggestedName to 255; startPath used only when a string ≤4096 chars; accept is a file-type hint, not content validation; host-path output is limited to 10,000,000 bytes (`WRITE_ERROR` above that), while a VFS save writes the supplied content without a separate size check here; unrecognized MIME values fall back to filename inference or `text/plain` | `{success:true,file:{id:string,name:string,path:string}}` for VFS save or `{success:true,file:{name:string,path:string,size:number,mimeType:string}}` for host-path save (`O_NOFOLLOW`/`O_EXCL`, mode 0600, truncate+write+sync); cancel `{cancelled:true}` | `INVALID_ARGS` (invalid accept array); `PERMISSION_DENIED` `Selected folder is outside the accessible files`; `UNAVAILABLE` (confirm unavailable); `WRITE_ERROR` (including content >10,000,000 bytes) |

For picker `accept`: array form must have ≤20 string entries, each a MIME (`a/b` pattern) or extension (`.ext`) of ≤64 chars; malformed arrays return `INVALID_ARGS`. String form is passed through without validation when ≤512 chars; longer strings are silently treated as no filter. On the deprecated custom `nova:dialog:open` picker, MIME rules match MIME type (including `type/*`) and extension rules match filename suffix; unknown MIME files remain selectable. In `nova:sysdialog:save`, `accept` only supplies a file-type hint and does not validate saved content. The custom save dialog's `accept` and `filter` fields are display-only; use `nova:files:save` or `nova:sysdialog:save` when selecting a save format. Overwriting an existing host file requires `window.confirm` unless the app holds `fs:access`.

## 5.4 Storage — per-app key-value

Storage is private to the calling app; apps cannot access another app’s data.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:storage:get` | `novaOS.storage.get` | None | none | `{key:string}` (coerced to string; non-empty, only letters, digits, `_`, `-`, `.`, and spaces) | `{success:boolean,value:any|null}` — `value` is `null` only when the key is absent | `INVALID_ARGS` `Invalid storage key`; `STORAGE_READ_FAILED` (storage service failure) |
| `nova:storage:set` | `novaOS.storage.set` | None | none | `{key:string,value:any}`; key follows get rules; `null`/missing value is stored as `''`; other values must be JSON-serializable and are stored as structured values; max **5 MiB UTF-8 bytes** (string values are measured as-is; other values by JSON serialization) | `{success:true}` | `INVALID_ARGS` (`Invalid storage key`, `Value is not JSON-serializable: ${e.message}`); `STORAGE_FULL` (`Value exceeds 5242880 byte limit`, per-(owner,app) quota `Storage quota exceeded`, per-user `Account storage quota exceeded`) |
| `nova:storage:delete` | `novaOS.storage.remove` | None | none | `{key:string}` (same key validation as get) | `{success:true}` | `INVALID_ARGS` `Invalid storage key`; `ERROR` |
| `nova:storage:clear` | `novaOS.storage.clear` | None | none | `{}` | `{success}` (own owner+app rows only) | `ERROR` |
| `nova:storage:keys` | `novaOS.storage.keys` | None | none | `{}` | `{success:boolean,keys:string[]}` | `ERROR` |
| `nova:storage:usage` | `novaOS.storage.usage` | None | none | `{}` | `{success:true,usage:number,budget:number}` (app storage usage and quota) | `ERROR` |

## 5.5 Data portability — own namespace only

Export and backup envelopes are checksummed and restricted to the app that created them. Secrets are never included.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:data:export` | `nova.data.export`, `novaOS.data.export` | **`data:export`** | none | `{keys?:string[],prefix?:string}` (selector required; `keys` ≤ 1000 entries) | `{success:boolean,envelope:DataEnvelope}` (`kind:'export'`) | `INVALID_ARGS` (`keys is limited to 1000 entries per export`, no selector) |
| `nova:data:import` | `nova.data.import`, `novaOS.data.import` | **`data:export`** | none | `{envelope:DataEnvelope}` (`kind:'export'`) | `{success:boolean,importedKeys:number,failedKeys:{key:string,reason:string}[]}` — merge-only, never deletes absent keys | `POLICY_BLOCKED` (foreign envelope); `INVALID_ARGS` (kind mismatch, bad storage object, `envelope checksum mismatch — the data is corrupt or was modified`) |
| `nova:data:backup` | `nova.data.backup`, `novaOS.data.backup` | **`data:backup`** | none | `{}` | `{success:boolean,envelope:DataEnvelope}` (`kind:'backup'`, full namespace) | `ERROR` |
| `nova:data:restore` | `nova.data.restore`, `novaOS.data.restore` | **`data:backup`** | none | `{envelope:DataEnvelope,clearFirst?:boolean}` | `{success:boolean,restoredKeys:number,cleared:boolean,failedKeys:{key:string,reason:string}[]}` (per-key over-cap failures don't fail the call) | `POLICY_BLOCKED`; `INVALID_ARGS` (kind/checksum) |

## 5.6 Appearance

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:appearance:get` | `nova.appearance.get` | None | none | `{}` | `{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}`; defaults are `nova-dark`, `null`, `false`, `false`, `true`, and `default` | — |
| `nova:appearance:set` | `nova.appearance.set` | None | **10/min** `Max 10 appearance updates per minute` | `{appearance:{theme?:string,accentColor?:string|null,highContrast?:boolean,reduceMotion?:boolean,transparentSurfaces?:boolean,novaStyle?:string}}`; `appearance` is nested under the top-level payload key; object must contain at least one key. `theme` must be one of `nova-dark`, `nova-light`, `nord`, `dracula`, `catppuccin`, `tokyo-night`, `gruvbox`; `accentColor` must be `#rrggbb` or `null`; other fields must be booleans, except `novaStyle`, which must be `default` or `flat`. Any unlisted nested key returns `INVALID_ARGS`; extra top-level keys are ignored. | `{success:true,appearance:{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}}` | `INVALID_ARGS` (`appearance must be an object of supported appearance preferences`; `Only theme, accentColor, highContrast, reduceMotion, transparentSurfaces, and novaStyle can be changed`; invalid values use `Invalid value for appearance setting '<key>'`); `POLICY_BLOCKED` `Appearance setting '<key>' is blocked by system policy` |
| `nova:appearance:subscribe` | `nova.appearance.onChange` (first) | None | 1 subscription/sandbox | `{}` | `{success:true,appearance:{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}}` | `ALREADY_SUBSCRIBED` `Already subscribed to appearance changes`; pushes `nova:appearance:changed:event` with the same six-field object |
| `nova:appearance:unsubscribe` | auto (last `off`) | None | none | `{}` | `{success}` | — |

Appearance changes do not require `system:settings`.

## 5.7 Context menu & overlay — require nested-webview grant

All four APIs require the nested-webview manifest opt-in and live `sandbox:nested-webview` grant.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:context-menu:show` | `nova.contextMenu.show(x,y,items)` | `sandbox:nested-webview` plus the manifest opt-in | none | `{x:number, y:number, items[1-100]: {label:string (non-empty, ≤120), icon?:string (≤64), shortcut?:string (≤32), disabled?:boolean, danger?:boolean, separator?:true}}`; coordinates are Number-converted and must be finite; ≥ 1 selectable item | `{cancelled:boolean, index:number|null}` (menu at host-screen coords, unclamped) | `INVALID_ARGS` (4 message variants); `UNAVAILABLE` `Host context menus are unavailable` |
| `nova:context-menu:hide` | `nova.contextMenu.hide` | `sandbox:nested-webview` plus the manifest opt-in | none | `{}` | `{success, wasOpen}` | — |
| `nova:overlay:show` | `nova.overlay.show(options)` | `sandbox:nested-webview` plus the manifest opt-in | none | Top-level `{html:string,css?:string,bounds?:{left?:number,top?:number,width?:number,height?:number}}`; `html` is required (≤100,000 UTF-16 code units); omitted `css` defaults to `''` (≤50,000 code units). `bounds` defaults to `{}`; omitted `left`/`top` default to 0 and omitted dimensions default to the app window dimensions. Each bound is coerced with `Number()`; coordinates must be finite and width/height positive, with no clamp. Other `bounds` keys and unknown top-level keys are ignored. | `{success:boolean,overlayId:string}`; forwards `nova:overlay:event` for click/input/change/submit/keydown on `[data-nova-action]`/`[data-nova-field]` (action/field ≤100, value ≤4096, key ≤64) | `INVALID_ARGS` `Overlay HTML and CSS must be strings within the size limits`; `INVALID_ARGS` `Overlay bounds require finite coordinates and positive dimensions`; `SANITIZE_FAILED`; `RENDER_FAILED` (`Timed out while loading the host overlay` after 15 s, render failure); `CANCELLED` `Overlay was closed before rendering completed` |
| `nova:overlay:hide` | `nova.overlay.hide` | `sandbox:nested-webview` plus the manifest opt-in | none | `{}` | `{success, wasOpen}` | — |

Overlay content is sanitized with DOMPurify (including removal of the
explicitly forbidden `script`, `iframe`, `object`, `embed`, `base`, `meta`,
and `link` tags and `srcdoc` attributes), then rendered in a sandboxed iframe.
Its CSP blocks scripts, connections, frames, forms, objects, and non-data/blob
images. Sanitization is silent removal, not a way to include active content.

## 5.8 Share / URL / email / download

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:share` | `nova.share(data)`, `novaOS.app.share(data)` | None (the sheet is the consent; file access is checked separately) | **5/min** `Max 5 share sheets per minute` | Top-level `{text?:string,url?:string,fileId?:string,title?:string}`; `text` defaults to `''` and is limited to 4000 characters; `title` defaults to the caller app name (or `Share`) and is truncated to 120 characters; `url` must be credential-free HTTP(S); `fileId` is at most 200 characters; a shared file is at most 25 MiB | action result: Cancel/backdrop/Escape → `{cancelled:true}`; Copy / Open link / Email → `{cancelled:false,action:'Copy'|'Open link in browser'|'Email'}`; Send-to-target → `{cancelled:false,action:'Send to <target>',sharedWith,queued}` | `INVALID_ARGS`; `NOT_FOUND` / `PERMISSION_DENIED` for inaccessible files; `PAYLOAD_TOO_LARGE` above 25 MiB; `UNAVAILABLE` `Share sheet is not available`; `SHARE_FAILED` (action error). Sheet lists ≤ 6 `system:share-target` holders matching the content MIME |
| `nova:open-url` | `nova.openUrl`, `novaOS.app.openUrl` | None | **30/min** `Max 30 browser windows per minute` | `{url:string}` (parses, http/https, no credentials) | `{success:true,windowId:string}` | `INVALID_ARGS` (`A valid HTTP(S) URL is required`, `Only credential-free HTTP(S) links can be opened`); `RATE_LIMITED`; `UNAVAILABLE` (`OS URL service not available`, `No default browser app could be opened`) |
| `nova:open-with` | `nova.openWith`, `novaOS.app.openWith` | None (file must be granted/resolvable) | none | `{fileId:string}` (non-empty, at most 200 characters) | Success: `{success:true,appId:string,windowId:string|null,defaultSaved:boolean}`. Cancellation: `{cancelled:true}`; no compatible app result: `{cancelled:true,reason:'no-compatible-apps'}` | `INVALID_ARGS` `A fileId is required`; `NOT_FOUND` `File is unavailable to this app`; `UNAVAILABLE` `Open with chooser is unavailable`; `ERROR` `Could not open the file chooser` |
| `nova:email:open-link` | `nova.mail.openLink`, `novaOS.mail.openLink` | hard caller pin (not a permission string): caller must be `com.nbosp.email`, verified, `NovaByte System`-signed, `manifest.system` | none | `{url:string}` (must parse as credential-free HTTP(S)) | open result | `PERMISSION_DENIED` for every other app |
| `nova:download` | `nova.browser.download(options)` (opt-in); anchor `download` interceptor | None ("the native save dialog itself is the control"; **no size cap**) | none | Top-level `{filename?:string,mimeType?:string,base64Data:string}`; `base64Data` is required, non-empty, and decoded by Node's base64 decoder (invalid characters may be ignored by that decoder). `filename` defaults to `download` when absent, non-string, or empty, and is sanitized to ≤255 UTF-16 code units. `mimeType` is read but does not affect the save operation. Unknown keys are ignored. | `{success:true}` after the save to the user-chosen path; cancel → `{success:false,cancelled:true}` | `INVALID_ARGS` `base64Data is required` (the separate `base64Data is not valid base64` branch is defensive: Node's base64 decoder ignores invalid characters rather than throwing); `UNAVAILABLE` (`SystemDialogs not loaded`, `Node fs module not available in this context`, `Could not load fs module: <error>`); `TIMEOUT` `Save dialog timed out` (5 min); `IO_ERROR` (write/dialog failure) |

## 5.9 App management & Home surface

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:app:launch` | `nova.app.launch`/`nova.apps.launch`, `novaOS.app.launch` | **ANY-of `system:app-launch`, `system:apps`** | **30/min** `Max 30 cross-app launches per minute` | `{appId:string,options?:JsonObject}` — `fileIntent`/`fileId`/`folderId` deleted from app-supplied options | `{success:boolean,windowId:string|null}` | `INVALID_ARGS` `appId is required`; `PERMISSION_DENIED` `Developer Mode must be enabled to launch this app` (devOnly target); `UNAVAILABLE` `Window manager not available` |
| `nova:app:list` | `nova.apps.list`, `novaOS.app.list` | **`system:apps`** | none | `{}` | `{success, apps[{id,name,version,icon,iconUrl,description,categories,verified,system,signer,manifest:{system},source,builtin,devOnly}]}` (icon data-URI ≤ 700 000 chars). `system`/`builtin` are the registry's AUTHORITATIVE classification (an install recorded through `nova:app:install` is `source:'file'`, `system:false`, `builtin:false` — uninstallable) — `manifest:{system}` only echoes the package's signed manifest claim and must not be used as the classification | `UNAVAILABLE` `App registry not available` |
| `nova:app:install` | `nova.apps.install(pkg)` | **`system:apps`** | none | Top-level `package` contains a non-null JavaScript object; the raw handler reads only `payload.package`. Its `manifest` must expose truthy `id`, `name`, and `version` values (the IPC handler does not type-check these three); `manifest.entry` must be a string and `files[manifest.entry]` must be a string. Every own `files` value must be a string; the scanner receives each file path and base64-text value. `integrity` must be truthy and pass integrity verification; signature/trust verification must also pass. No IPC byte-size clamp/default is applied. Unknown payload keys beside `package` and unknown package-level keys are ignored; unknown manifest properties are spread into the registered app record; all files are retained subject to scanning and verification. Installs are persisted through the package store exactly like manual App Manager installs — they appear in App Manager and survive reboot. | `{success:true,id:string,name:string,version:string}` (installed package details) | `PERMISSION_DENIED` `system:apps permission required`; `INVALID_ARGS` `package (a parsed .novaapp object) is required`; `INVALID_PACKAGE` `Missing required manifest fields (id, name, version)` / `Package entry "<entry>" is missing from files` / `Package file "<relPath>" is not encoded text` / the build-counter message; `MALICIOUS_PACKAGE` (scanner verdict); `SCANNER_UNAVAILABLE` (scanner service missing; fail closed); `SCAN_FAILED` (scanner throws for a file; fail closed); `UNVERIFIED` (use App Manager for unsigned local packages); `TAMPERED`; `UNTRUSTED` (trust store / revocation list); `ALREADY_INSTALLED`; `UNAVAILABLE` `Trust store not available` / `App registry not available`; `ERROR` (registration failure) |
| `nova:app:uninstall` | `nova.apps.uninstall(appId)` | **`system:apps`** | none | `{appId:string}` (non-empty; handler does not normalize other values) | `{success:true,removed:true,cleanupErrors:{path:string,message:string}[]}` (full cleanup: windows, registry, partition, storage, ledger, permissions, notification state, defaults, pins) | `INVALID_ARGS` `appId is required` / `An app cannot uninstall itself`; `PERMISSION_DENIED` `system:apps permission required`; `UNAVAILABLE` `App registry not available`; `NOT_UNINSTALLABLE` (built-in / system-signed); `NOT_FOUND` `No installed app with id <appId>`; `UNINSTALL_FAILED` |
| `nova:app:requestDefault` | `nova.apps.requestDefault(category)` | OS confirmation (no permission) | **12/min**, shared with default-app settings/deep-link requests | `{category:string}` — one of the known default-app categories, and the calling app must be a candidate for it | Accepted: `{success:true,categoryId:string,appId:string,alreadyDefault:boolean}`; declined: `{cancelled:true}` | `INVALID_ARGS` for unknown/unsupported category; `RATE_LIMITED`; `UNAVAILABLE` if default-app service or dialog is unavailable; `DIALOG_ERROR`; `ERROR` if saving the approved choice fails |
| `nova:app:openDefaultAppsSettings` | `nova.apps.openDefaultAppsSettings(category?)` | **`system:apps`** | **12/min** `Max 12 per minute` (shared with `nova:app:requestDefault` and `nova:home:openDefaultAppsSettings`) | `{category:string|null}`; optional facade argument becomes `null` when falsy; handler accepts only a string and otherwise uses `null`. The category is a UI highlight hint only; unknown string values are passed to Settings and ignored there. | `{success:boolean,windowId:string|null}` (opens `com.nbosp.settings` default-apps section) | `RATE_LIMITED` |
| `nova:home:openDefaultAppsSettings` | `nova.home.openDefaultAppsSettings` | None (Home-caller check is the boundary) | **12/min** (shared with `nova:app:openDefaultAppsSettings`) | `{}` | `{success:boolean,windowId:string|null}` (highlights `home` category) | `PERMISSION_DENIED` `Only the currently selected Home app can open Home settings`; `RATE_LIMITED` `Max 12 per minute`; `UNAVAILABLE` `Window manager not available`; `ERROR` `Failed to open Home settings` |
| `nova:home:apps:list` | `nova.home.apps.list` | None | none | `{}` | `{success:boolean,apps:{id:string,name:string,version:string,iconUrl:string|null,description:string,categories:string[],system:boolean}[],fullAccess:boolean}` — without `system:apps` only Settings and App Manager are listed; devOnly hidden unless devMode | `PERMISSION_DENIED` `Only the currently selected Home app can list apps`; `UNAVAILABLE` `App registry not available` |
| `nova:home:apps:launch` | `nova.home.apps.launch(appId)` | None (Home-caller; Settings/AppManager always launchable, others need launch grant) | **30/min** `Max 30 Home app launches per minute` | `{appId:string}` (no options passed) | `{success:boolean,windowId:string|null}` | `INVALID_ARGS`; `NOT_FOUND` `App is not registered`; `PERMISSION_DENIED` (devMode, launch grant) |

## 5.10 Window controls

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:window:close` / `nova:window:minimize` / `nova:window:maximize` | `novaOS.window.close/minimize/maximize` | None | none | `{}` | `{success:true}` (best-effort, always success); `maximize` toggles the window (a maximized window returns to its pre-maximize bounds, a picture-in-picture window comes back) | — |
| `nova:window:setTitle` | `novaOS.window.setTitle(title)` | None | none | `{title:string}` expected; handler applies `String(title ?? '')` to any supplied JavaScript value and truncates to 200 UTF-16 code units | `{success:boolean}` | — |
| `nova:window:resize` | `novaOS.window.resize(width,height)` | None | none | `{width:number,height:number}` expected; handler applies base-10 `parseInt` to each supplied value; invalid or below 100 independently defaults to 800 (width) or 600 (height); no upper bound; unmaximizes | `{success:boolean}` | — |
| `nova:window:getState` | `novaOS.window.getState` | None | none | `{}` | `{success, id, x, y, width, height, maximized, minimized, fullscreen, alwaysOnTop}` | `NOT_FOUND` `Window not found` |
| `nova:window:setFullscreen` | `novaOS.window.setFullscreen(fullscreen?, windowId?)` | None | none | `{fullscreen?:boolean, windowId?:string}` — `fullscreen` defaults to `true`; `windowId` defaults to the calling sandbox's own window; only the app's OWN windows are addressable | `{success:true, fullscreen:boolean}` (the applied state); the prior bounds are saved on enter and restored on exit | `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |
| `nova:window:setAlwaysOnTop` | `novaOS.window.setAlwaysOnTop(alwaysOnTop, windowId?)` | None | none | `{alwaysOnTop:boolean, windowId?:string}` — `alwaysOnTop` is required; `windowId` defaults to the calling sandbox's own window | `{success:true, alwaysOnTop:boolean}` (the applied state) | `INVALID_ARGS` `alwaysOnTop must be a boolean`; `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |
| `nova:window:setPictureInPicture` | `novaOS.window.setPictureInPicture(enabled, video?)` | None | none | `{enabled:boolean, offer?:string, windowId?:string}` — `offer` is a WebRTC SDP offer for the floating player; `windowId` defaults to the calling sandbox's own window | `{success:true, enabled:boolean, windowId:string, answer?:string}`; leaving corner mode sends a `nova:window:changed` push with event `pip-exit` | `INVALID_ARGS` `enabled must be a boolean`, or a bad `offer`; `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |
| `nova:window:focus` | `novaOS.window.focus(windowId?)` | None | none | `{windowId?:string}` — defaults to the calling sandbox's own window; a minimized window is restored and raised | `{success:true}` | `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |
| `nova:window:setPointerLock` | `novaOS.window.setPointerLock(locked, windowId?)` | None | none | `{locked:boolean, windowId?:string}` — `windowId` defaults to the calling sandbox's own window; locking drives the guest's native Pointer Lock (cursor hidden and trapped, relative `movementX`/`movementY` on `mousemove`) | `{success:true, locked:boolean}` (the applied state); automatic release on Escape, focus moving to another window, or window close | `INVALID_ARGS` `locked must be a boolean`; `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |

The window-control family (including the §5.30 multi-window channels) emits `nova:window:changed` pushes — `{windowId, event:'moved'|'resized'|'fullscreen'|'closed', bounds:{x,y,width,height}}` — for the app's own windows on user drags, user resizes, app-driven `setPosition`/`resize`/`setFullscreen`, and closes (bounds snapshotted at emit time). Register with `novaOS.window.onChange(cb)`.

## 5.11 Clipboard

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:clipboard:read` | `novaOS.clipboard.readText` | **`clipboard:read`** | none | `{}` | `{success, text}` — falls back to the host's last written value (`OS.clipboard`) when `navigator.clipboard` fails | `PERMISSION_DENIED` `clipboard:read permission required for clipboard access` |
| `nova:clipboard:write` | `novaOS.clipboard.writeText(text)` | **`clipboard:write`** | none | `{text:string}` expected; the handler does not type-check or stringify it. Missing or `null` becomes `''`; `0` and `false` are preserved and passed to the clipboard API. Unknown payload keys are ignored. | `{success:boolean}`; side effect: `OS.clipboard` + history (max 30) | `CLIPBOARD_UNAVAILABLE` `Could not write to the system clipboard: <err>` |

## 5.12 Permission requests

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:request-permission` | `nova.requestPermission(permission, reason?)`, `novaOS.permissions.request(permission, reason?)` | None (self-service prompt) | prompt engine: **3 per 60 s burst**, then cooldown 5 s base doubling to 15 min cap (denial streak capped at 20) — excess asks are silently auto-denied, no dialog | `{permission:string,reason?:string,permanent?:boolean}`; `permission` is required and must be truthy (the handler does not validate it against a permission-name allowlist); `reason` defaults to `<app.name> wants to access this permission.` when falsy and is otherwise passed through; `permanent` defaults to `true` and only literal `false` disables permanence. Unknown top-level keys are ignored. | `{granted:boolean}` | `INVALID_ARGS` `permission is required`; `ERROR` on throw |
| `nova:permission-rate-limited` | `novaOS.permissions.checkRateLimited` | None | none | `{permission:string}` | `{limited:false}` or `{limited:true,retryAfterMs:number}` | — |
| `nova:permissions:query` | `novaOS.permissions.query(permission)` | None (only ever answers about the caller's own grants; the peek itself can never prompt) | none | `{permission:string}` — required | `{success:true, state:'granted'\|'denied'\|'prompt'}` — the LIVE grant state; `'prompt'` means neither granted nor explicitly denied, so a runtime request would show the consent dialog | `INVALID_ARGS` `permission is required`; `UNAVAILABLE` `Permission manager not available`; `ERROR` `Permission query failed` |

## 5.13 Events bus

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:events:subscribe` | `nova.onEvent` (first listener), `novaOS.events.on/subscribe` | None for benign names; sensitive names require `system:events` plus the domain grant | 1 subscription per sandbox per name | `{event:string}` — must be in the 18-name allowlist (§6.2); unknown top-level keys are ignored | `{success:boolean, subscribed:string}`; pushes arrive as `nova:events:event {event, data}` | `PERMISSION_DENIED` (sensitive name without `system:events`; missing domain grant — sensitive domain events require both grants, while non-sensitive domain events such as `nova:reg:changed` and `nova:net:ws:*` require only the domain grant); `INVALID_ARGS` `Event 'X' is not in the subscribable allowlist`; `ALREADY_SUBSCRIBED`; `UNAVAILABLE` `Event bus not available` |
| `nova:events:unsubscribe` | `novaOS.events.unsubscribe` | None (own sandbox only) | none | `{event:string}`; unknown top-level keys are ignored | `{success:boolean, unsubscribed:string}` (always) | — |

## 5.14 App-to-app IPC — `apps:communicate`

Endpoint pattern `^(?:service\|provider):[a-z0-9][a-z0-9._-]{0,127}$`; action pattern `^[a-z0-9][a-z0-9._:-]{0,127}$`. Payloads clamped to the ledger `ipcPayloadBytes` budget (**256 KB** default) on invoke, broadcast, and reply. Rate limit: **20/min per `(appId:type)`** key (invoke and broadcast tracked separately).

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:ipc:register` | `nova.ipc.provide` | **`apps:communicate`** | none | `{endpoint:string}` — must be declared in own `manifest.ipc.exports` | `{success:true,endpoint:string}` | `INVALID_ARGS` `endpoint must be a valid service: or provider: name`; `PERMISSION_DENIED` `Endpoint is not declared in manifest.ipc.exports`; `UNAVAILABLE` `App sandbox is not active`; `ALREADY_REGISTERED` |
| `nova:ipc:unregister` | `off` from `provide` | **`apps:communicate`** (consistency) | none | `{endpoint:string}` | `{success:true,endpoint:string}` | `PERMISSION_DENIED` only |
| `nova:ipc:invoke` | `nova.ipc.call` | **`apps:communicate`** (caller) | **20/min** | `{targetAppId:string,endpoint:string,data:string|number|boolean|null|{[key:string]:string|number|boolean|null|(string|number|boolean|null)[]}|(string|number|boolean|null)[]}` | The provider's return value itself: `string|number|boolean|null|{[key:string]:string|number|boolean|null|(string|number|boolean|null)[]}|(string|number|boolean|null)[]`. The guest bridge additionally merges it as `{...value,result:value,type:'nova:ipc:invoke:response'}`, so object fields appear at the top level and the original value is also available as `result`. There is no `targetAppId`/`endpoint`/`providerFields` wrapper. | `RATE_LIMITED` `Max 20 app IPC calls per minute`; `NOT_FOUND` `Target app does not export this endpoint`; `PERMISSION_DENIED` `Target app has not enabled apps:communicate`; `UNAVAILABLE` `Target endpoint is not running`; `REMOTE_ERROR` (provider error, string truncated 500 chars) / timeout `Target app did not respond before the IPC timeout` (25 s); sandbox closure cancels in-flight calls |
| `nova:ipc:reply` | internal (provider side) | **`apps:communicate`** (defense in depth) | none | `{callId:string,result?:JsonValue,error?:string}`; exactly one reply outcome is used by the active request; `result` is re-clamped to the IPC JSON-safe schema and budget. | `{success:boolean}` | `NOT_FOUND` `IPC request is no longer active` |
| `nova:ipc:broadcast:subscribe` | `nova.ipc.onBroadcast` (first) | **`apps:communicate`** | none | `{action:string}` — must be declared in own `manifest.ipc.receives` | `{success:true,action:string}` | `PERMISSION_DENIED` `Broadcast action must be declared in manifest.ipc.receives`; `UNAVAILABLE` |
| `nova:ipc:broadcast:unsubscribe` | last `off` | None (no gate) | none | `{action:string}` | `{success:boolean, action:string}` | — |
| `nova:ipc:broadcast` | `nova.ipc.broadcast(action,data)` | **`apps:communicate`** | **20/min** `Max 20 app broadcasts per minute` | `{action:string,data:JsonValue}`; `action` must match the documented action pattern; `data` is normalized to the IPC JSON-safe schema and budget. The handler forwards only `action` and normalized `data`; other keys are ignored. | `{delivered:number}` (count of live, subscribed, still-granted receiver sandboxes) | `INVALID_ARGS` `A valid broadcast action is required` (or invalid data); `RATE_LIMITED` |

Incoming requests/broadcasts reach the provider as pushes (`nova:ipc:request`, `nova:ipc:broadcast` — §6).

## 5.15 Background

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:background:wake-done` | `nova.backgroundWakeDone`, `novaOS.background.wakeDone` | None (scheduler pre-verified `system:background`) | none | `{}` | `{success:true}` (flips the wake-done flag) | — |
| `nova:background:stay-alive` | `nova.stayAliveInBackground(enabled?)`, `novaOS.background.stayAlive(enabled?)` | **`system:background:live`** | none | Raw `{enabled?:boolean}`; the v1 facade sends `enabled !== false` (default `true`), and the v2 facade passes `{enabled:enabled !== false}`. The raw handler also treats every value except literal `false` as enabled. Session-only, never persisted; unknown top-level keys are ignored. | `{success:boolean,enabled:boolean}` | `PERMISSION_DENIED` `system:background:live permission required`; `UNAVAILABLE` `Sandbox not found` |

## 5.16 Networking

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:net:fetch` | patched `fetch`/XHR/`sendBeacon` | **ANY-of `net:internal`, `net:external`** (handler classifies per destination: internal → `net:internal`, else `net:external`) | none (server proxy limits out of scope) | `{url:string,method?:string,headers?:{[name:string]:string}\|[string,string][]\|Headers,body?:string,bodyEncoding?:'utf8'\|'base64'}` — method defaults to `GET`, is uppercased, and must be `GET\|POST\|PUT\|PATCH\|DELETE\|HEAD\|OPTIONS`; base64 bodies capped by configured request-body budget (**16 MiB** default) | `{success:true,status:number,statusText:string,headers:{[name:string]:string},body:string,bodyEncoding:'utf8'\|'base64'}` — textual content types → UTF-8 string; everything else → base64 + `bodyEncoding:'base64'`. Requests time out after **15 s** and response bodies are capped at **8 MiB** while streaming. Active provider HTTP proxy traffic uses the active VPN route. | `INVALID_ARGS`; `PERMISSION_DENIED`; `TIMEOUT`; `PAYLOAD_TOO_LARGE` on oversized body or response; `VPN_ROUTE_DENIED`; `VPN_ROUTE_UNAVAILABLE`; `NETWORK_ERROR`; URL rules: http/https only, metadata hosts hard-denied |
| `nova:net:websocket` | `nova.websocket(url,protocols?)`, `novaOS.net.websocket(url,protocols?)`, patched `WebSocket` | **`net:websocket`** (+ **`net:internal`** for private/first-party destinations) | **4 open sockets/app**, 10 s open timeout | Raw `{url:string,protocols?:string|string[]}`; `url` must be a non-empty absolute ws/wss URL without credentials. The handler does not type-check `protocols`; the WebSocket provider validates it, and invalid input returns `INVALID_ARGS`. No default protocol list. Unknown top-level keys are ignored. | `{success:boolean,wsId:string,readyState:number}`; outbound/incoming frame limit 1 MiB; sends limited to 30/s/app; frames push `nova:net:ws:message` and mirror onto the OS event bus tagged with the owning appId. Active provider sockets use a tunnel-bound agent and VPN DNS. Incoming size is checked after Chromium's native delivery/buffering. | `INVALID_ARGS` for invalid/missing URL or protocols; `RESOURCE_LIMIT`; `CONNECT_FAILED` if the connection errors/closes before opening; `TIMEOUT`; `VPN_ROUTE_DENIED`; `VPN_ROUTE_UNAVAILABLE` |
| `nova:net:ws:send` | handle `send(data)` | None | **30/s/app** | `{wsId:string,data:JsonValue}`; data is JSON-stringified when an object, `null` becomes `''`, and other values use `String(value)`. The resulting frame must be ≤1 MiB; extra keys are ignored. | `{success:true}` | `PAYLOAD_TOO_LARGE`; `RATE_LIMITED`; `UNAVAILABLE`; `INVALID_ARGS`; `NOT_FOUND`; `INVALID_STATE` |
| `nova:net:ws:close` | handle `close(code,reason)` | None | none | `{wsId:string,code?:number,reason?:string}`; `wsId` is required; omitted/null `code` defaults to 1000, `reason` is passed to the WebSocket provider without an IPC-side default. Extra keys are ignored. | `{success:true}` (even for unknown ids; map entry deleted) | Provider close validation errors are swallowed (best-effort) |
| `nova:vpn:register` | `nova.vpn.registerProvider(config)` / `novaOS.vpn.registerProvider(config)` | **`vpn:provider`** | none | `{config:string}` — the complete restricted WireGuard profile text; serialized UTF-8 size ≤16 KiB | `{registered:true, providerId:string}` | `PERMISSION_DENIED` `vpn:provider permission required`; `INVALID_ARGS` `config must be a WireGuard profile string`; `VPN_ENFORCEMENT_UNAVAILABLE` `Could not enforce the VPN network boundary for this app`; `VPN_PROVIDER_ERROR` `Provide a WireGuard configuration under 16 KiB.` (oversized profile), `Only installed sandboxed NovaApps can provide a device VPN.`, `The app must be granted vpn:provider before registering a VPN.`, or the service error |
| `nova:vpn:remove` | `nova.vpn.removeProvider` / `novaOS.vpn.removeProvider` | **`vpn:provider`** | none | `{}` (calling app identity is host-derived) | `{removed:boolean, providerId?}` | `PERMISSION_DENIED`; `VPN_PROVIDER_ERROR` |
| `nova:vpn:status` | `nova.vpn.getStatus` / `novaOS.vpn.getStatus` | **`vpn:provider`** | none | `{}` | `{registered:boolean, active:boolean}` for the calling app | `PERMISSION_DENIED`; `VPN_PROVIDER_ERROR` |

The app-facing `vpn:provider` API has no separate JavaScript allowlist of
WireGuard keys. It accepts a string profile of at most 16 KiB. The native
VPN helper owns profile parsing and key acceptance/rejection; the app-facing
contract does not enumerate required or stripped `[Interface]`/`[Peer]` keys
such as `DNS`, `MTU`, `Table`, `PostUp`, or `PreDown`. Providers are restricted
to IPv4 app-proxy traffic and only installed, sandboxed non-system NovaApps
can register.

Localhost, private-network, and local-domain destinations are treated as internal; other public destinations are external. Reserved metadata destinations are blocked. The matching network permission is checked for each request.

External `/api/proxy` requests preserve app-supplied headers except the
hop-by-hop set `Host`, `Connection`, `Keep-Alive`, `Proxy-Authenticate`,
`Proxy-Authorization`, `TE`, `Trailers`, `Transfer-Encoding`, and `Upgrade`.
The host does not document a general blocklist for `Origin`, `Cookie`,
`Set-Cookie`, or `Authorization`; app header values are otherwise forwarded
when supplied. The host adds authentication metadata separately and does not
ambiently attach the OS session cookie. Response bodies are returned with only
`Content-Type`, `Content-Language`, `Cache-Control`, `ETag`, `Last-Modified`,
and `X-Request-ID` headers. Redirect hops are revalidated and capped at five,
and public response redirect/size limits remain in effect.

## 5.17 Notifications — `device:notifications` on every channel

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:notifications:show` | `novaOS.notifications.show` | **`device:notifications`** | **10/min** `Max 10 notifications per minute` | `{title?:string (non-empty, ≤120; otherwise 'Notification'), body?:string (≤500; otherwise ''), type?:'info'\|'success'\|'warning'\|'error' (otherwise 'info'), icon?:string (22-id allowlist; otherwise null), action?:string (settings/open-settings/openSettings/open-store; otherwise null), actionLabel?:string (≤40 when action is allowed)}`; unsupported keys are dropped | `{success:true}` | `UNAVAILABLE` (service down, checked before rate-limit burn); `PERMISSION_DENIED`; `RATE_LIMITED` |
| `nova:notifications:post` | `novaOS.notifications.post(options)` | **`device:notifications`** | new **10/min** / tagged update **60/min** (`Max 10 notification posts per minute` / `Max 60 notification updates per minute`) | `{channelId?:string (1–64; default 'general'), tag?:string (1–64; invalid values become absent), title?:string, body?:string, type?:string, icon?:string, actions?:{id:string (1–40 slug),label:string (non-empty, ≤40)}[], progress?:{value?:number,max?:number,indeterminate?:boolean}}`; title/body/type/icon use the `show` defaults/clamps; at most 3 valid actions are retained; `progress.max` defaults to 100 and is floored/clamped to 1–100000; unless `indeterminate:true`, `value` must be finite and is floored/clamped to 0..max, otherwise progress is omitted; unsupported keys are dropped | `{success:boolean, posted:boolean, updated:boolean, id:string|null, importance:string}`; muted channel → `{success:true, posted:false, reason:'CHANNEL_MUTED', importance}`; omitted `actions`/`progress` on a tagged update inherit their prior values, while explicit `[]`/`null` clears them | `PERMISSION_DENIED`; `UNAVAILABLE`; `INVALID_ARGS` (unknown channel); `RATE_LIMITED` |
| `nova:notifications:createChannel` | `novaOS.notifications.createChannel(id,name,importance)` | **`device:notifications`** | 32 channels/app | `{id:string (1–64, `^[a-zA-Z0-9_-]+$`), name:string (non-empty, ≤60), importance?:'none'\|'low'\|'default'\|'high', description?:string (≤200)}`; omitted or unrecognized importance and `'none'` become `'default'`; importance is locked at creation; raw IPC supports description, but the facade does not expose it | `{success:boolean, created:boolean, channel:{id:string,name:string,importance:string}}` | `PERMISSION_DENIED`; `UNAVAILABLE`; `INVALID_ARGS`; `LIMIT_REACHED` |
| `nova:notifications:cancel` | `novaOS.notifications.cancel(id)` | **`device:notifications`** | none | Raw IPC `{id?:string,tag?:string}`; at least one must be a non-empty string; when both are valid, `tag` takes precedence. The facade accepts only `id:string` and sends top-level `{id:string}`. Unknown top-level keys are ignored. | `{success:true, removed:boolean}` | `PERMISSION_DENIED`; `UNAVAILABLE`; `INVALID_ARGS` |
| `nova:notifications:cancelAll` | `novaOS.notifications.cancelAll` | **`device:notifications`** | none | `{}` | `{success:true}` | `PERMISSION_DENIED`; `UNAVAILABLE` |
| `nova:notifications:clear` | `novaOS.notifications.clear` | **`device:notifications`** | none | `{}` | `{success:true}` (clears this app's notifications) | `PERMISSION_DENIED`; `UNAVAILABLE` |
| `nova:notifications:consumeActions` | `novaOS.notifications.consumeActions` | **`device:notifications`** | none | `{}` | `{success:true,actions:{appId:string,notifId:string,tag:string|null,actionId:string,label:string,title:string,clickedAt:number}[]}` (pull queue; ≤ 20 pending clicks/app; action clicks are **never pushed**) | `PERMISSION_DENIED`; `UNAVAILABLE` |

The 22 accepted notification icon ids are `archive`, `bell`, `bookmark`,
`box`, `clock`, `file`, `folder`, `globe`, `image`, `layout`, `lock`,
`monitor`, `music`, `package`, `play`, `refresh`, `search`, `sound`, `star`,
`unlock`, `users`, and `x`. Unknown icon values fall back to no icon in app
payloads. For v2 actions, invalid entries are dropped; the action identifiers
must be 1–40 characters matching `^[a-zA-Z0-9_-]+$`. The notification panel
retains recent notifications. Every channel rejects with
`PERMISSION_DENIED` (`device:notifications permission required`) when the
app lacks `device:notifications`.

## 5.18 Settings & wallpaper

Apps can read supported public settings such as theme, region, timezone, and username. Only a subset of settings can be changed through the app API; credentials and security-sensitive settings are not exposed.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:settings:get` | `novaOS.settings.get(key)` | **`system:info`** | none | `{key:string}` (non-empty and in the case-sensitive readable allowlist) | `{success:boolean,value:JsonValue}` (value may be `undefined` when unset) | `INVALID_ARGS` `key is required`; `PERMISSION_DENIED` `system:info permission required` / `Settings key '<key>' is not readable by apps` |
| `nova:settings:set` | `novaOS.settings.set(key,value)` | **`system:settings`** — wallpaper keys (`wallpaperId`, `customWallpaper`) are exempt from the grant but still allowlist-bound | none | `{key:string,value:JsonValue}`; key must be writable; wallpaper values follow the named preset/string-or-null rules in §5.18 | `{success:boolean}` | `PERMISSION_DENIED` (grant / non-writable key); `POLICY_BLOCKED` `Wallpaper changes are disabled by system policy`; `INVALID_ARGS` (wallpaper value validation when WallpaperService is available) |
| `nova:wallpaper:set` | `nova.wallpaper.set` | None (documented exemption; `prohibitWallpaperChange` policy still applies) | none | `{key: 'wallpaperId'\|'customWallpaper', value}` — `wallpaperId` preset ids: `stock-blue/dark/light/green/purple/red/gray/teal`, or null/'' to clear; `customWallpaper` any string (data URL in practice), null/'' to clear | `{success}` | `INVALID_ARGS` `key must be 'wallpaperId' or 'customWallpaper'` (+ preset-id/type validation); `POLICY_BLOCKED` |

## 5.19 Registry

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:reg:get` | `novaOS.registry.get/stat` | **`registry.read`** | engine quotas (below) | `{path:string}` (bare key path = key default; `(default)` segment addressing; `\` and `/` both accepted) | `{found:boolean,path:string,type?:string,data?:JsonValue,lastModified?:number,expanded?:string}` | `UNAVAILABLE` `Registry service not available`; engine parse or missing-key codes such as `INVALID_ARGS` and `NOT_FOUND`; `HKNS/security` read needs `registry.system` |
| `nova:reg:set` | `novaOS.registry.set` | **`registry.write`** | path depth ≤ 16; name ≤ 64; value ≤ 256 KB | `{path:string,value:JsonValue,type?:string}` | `{success:boolean,path:string,type:string}` | `INVALID_ARGS` `value is required (null is only valid for REG_JSON)`; `PERMISSION_DENIED` (hive rules: own HKNA only, HKNS needs system app, HKNU needs `registry.system` or manifest `registryScopes.write` prefix, HKND needs Developer Mode, HKNS/security needs `registry.system`); per-key ACL `key ACL denies write: <reason>`; `INVALID_VALUE`; `QUOTA_EXCEEDED` |
| `nova:reg:delete` | `novaOS.registry.remove` | **`registry.write`** | none | `{path:string,recursive?:boolean}` | `{success:boolean,path:string,removed:string}` | `INVALID_ARGS` `path must name a value or key`; `SUBTREE_NOT_EMPTY` (keys without `recursive`) |
| `nova:reg:list` | `novaOS.registry.list` | **`registry.read`** | none | `{path:string}` | Raw `{path:string,keys:string[],values:{[name:string]:{type:string,data:JsonValue,lastModified:number,expanded?:string}},link?:string}` (value paths list as leaves) | `NOT_FOUND` `no such key: <path>` |
| `nova:reg:export` | `novaOS.registry.export` | **`registry.read`** | none | `{path:string}` | `{path:string,data:JsonValue}` | engine codes |
| `nova:reg:import` | `novaOS.registry.import` | **`registry.write`** | none | `{path:string,data:JsonValue}` | `{success:boolean,path:string,merged:number}` | `INVALID_ARGS` `import needs a target key path`; engine codes |

Registry changes can be observed through `novaOS.registry.watch` when the app has `registry.read`.

## 5.20 Alarms — `system:schedule`

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:alarms:create` | `novaOS.alarms.create(options)` | **`system:schedule`** | 32 alarms/app | `{name:string,when?:number,periodMinutes?:number}`; `name` must match `^[\w.:\-]{1,64}$`; exactly one non-null value of `when` or `periodMinutes` is required. `when` is a finite future epoch-millisecond number no more than one year ahead and is floored. `periodMinutes` is a finite number ≥15 and is floored (no upper bound). Omitted counterpart has no default; extra top-level keys are ignored. Same-name create replaces an existing alarm. | `{success:boolean,replaced:boolean,alarm:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}}` (same-name create replaces, no cap burn) | `INVALID_ARGS` (constraint messages quote the limits); `RATE_LIMITED` `Max 32 alarms per app` |
| `nova:alarms:clear` | `novaOS.alarms.clear(name)` | **`system:schedule`** | none | `{name:string}` matching `^[\w.:\-]{1,64}$`; no default; other keys are ignored | `{success:boolean, cleared:boolean}` | `INVALID_ARGS` `a valid alarm name is required` |
| `nova:alarms:getAll` | `novaOS.alarms.getAll` | **`system:schedule`** | none | `{}` | `{success:boolean,alarms:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}[]}` (own app only) | — |

Alarms fire into **live** sandboxes only (running window or Tier-2 keep-alive); while fully closed, periodic alarms skip to the next occurrence and missed one-shots queue (≤ 8, newest kept) for delivery right after the next `nova:ready`. Timer delays clamped to 2^31−1 ms; persistence is registry-first (`HKNS/apps/alarms`) with localStorage fallback; alarms do **not** post notifications by themselves.

## 5.21 Secrets — `secrets:store`

Secrets are encrypted at rest when persistence is available and isolated per app. Limits: **64 secrets per app, 8 KB per value, and 128-character keys**. A key must be a string of 1–128 characters, contain no U+0000–U+001F or U+007F control characters, have no leading or trailing whitespace, and not equal `__proto__`, `constructor`, or `prototype`.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:secrets:set` | `novaOS.secrets.set` | **`secrets:store`** | 64/app | `{key:string, value:string}` | `{success:true, persisted:boolean}` (`persisted:false` means the value remains available in memory for this session but was not saved to disk) | `PERMISSION_DENIED` `secrets:store permission required`; `INVALID_ARGS` with exact messages `secret key must be 1-128 characters with no control characters`, `secret value must be a string`, `secret value is limited to 8192 bytes`, or `invalid appId`; `RATE_LIMITED` `Max 64 secrets per app` (65th new secret; replacement at cap is allowed) |
| `nova:secrets:get` | `novaOS.secrets.get` | **`secrets:store`** | none | `{key:string}` | `{success:true, value:string|null}` (plaintext; absent, invalid key, or unauthenticated/tampered ciphertext returns `null`) | `PERMISSION_DENIED` `secrets:store permission required`; invalid keys resolve `{success:true, value:null}` and do not reject |
| `nova:secrets:delete` | `novaOS.secrets.delete` | **`secrets:store`** | none | `{key:string}` | `{success:true, deleted:boolean}` | `PERMISSION_DENIED` `secrets:store permission required`; invalid keys resolve `{success:true, deleted:false}` and do not reject |
| `nova:secrets:keys` | `novaOS.secrets.keys` | **`secrets:store`** | none | `{}` | `{success:boolean,keys:string[]}` (sorted, own app) | — |

## 5.22 Push — `push:receive`

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:push:register` | `novaOS.push.register` | **`push:receive`** | none | `{}`; raw handler ignores all payload fields; the facade sends no token. The host reuses its own valid stored token or generates a new one. | `{success:true,token:string,endpoint:string,queued:number,replaced:boolean,subscribed:boolean}` — `endpoint` is an absolute URL ending in `/api/push/publish` — the token + publish endpoint are handed to the app; delivery ladder re-checks the grant on every message (live push → Tier-1 wake → OS notification → data queue ≤ 8) | CSPRNG-unavailable failure (token generation fails closed) |
| `nova:push:unregister` | `novaOS.push.unregister` | **`push:receive`** | none | `{}` | `{success:true,removed:boolean}` (drops token AND queue) | `PERMISSION_DENIED` `push:receive permission required` |

Inbound budgets (enforced by the delivery ladder, not the register call): title ≤ 200, body ≤ 2000, data ≤ 4096 bytes, id ≤ 64, host queue ≤ 8, reconnect backoff 1/2/5/15 s; server retains at most 64 pending messages per token for seven days and retries until host acknowledgement; delivery is at-least-once, so apps should deduplicate by `id`. OS-attributed notification rung shares the 10/min notification rate limit.

## 5.23 Badge — `system:badge`

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:badge:set` | `novaOS.badge.set(value)` | **`system:badge`** | **30/min** `Max 30 badge updates per minute` | Raw payload has top-level `{count?:number}` or `{text:string}`. `count` must be finite and in 0–999; it is floored (not clamped), and 0 clears. `text` is trimmed and must then be 1–4 characters. The facade sends a numeric argument as top-level `{count:number}`; otherwise it passes the supplied value through as the raw payload (which must be an object with a supported key). If both raw keys are present, `count` takes precedence. Wrong types/ranges and missing keys return `INVALID_ARGS`; other keys are ignored. | `{success:boolean,badge:{count:number}|{text:string}|null}` (session-only taskbar badge; `nova-badge-changed` + taskbar refresh) | `PERMISSION_DENIED`; `RATE_LIMITED`; `INVALID_ARGS` |
| `nova:badge:clear` | `novaOS.badge.clear` | **`system:badge`** | none | `{}` | `{success, cleared}` | `PERMISSION_DENIED` |

## 5.24 Devices

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:device:geolocation` | `novaOS.geolocation.getCurrentPosition(options?)` | **`device:geolocation`** | none | Raw payload `{options?:{timeout?:number,enableHighAccuracy?:boolean,maximumAge?:number}}`; this is the only supported nesting, and top-level `timeout`, `enableHighAccuracy`, or `maximumAge` fields are ignored. `timeout` and `maximumAge` are milliseconds; `timeout` defaults to 30000 ms, rounds fractions up and clamps at 30000 ms (zero returns `TIMEOUT`), while `maximumAge` is accepted but not applied. The supported runtime requires a finite non-negative `timeout` and boolean `enableHighAccuracy`. | `{success:boolean,coords:{latitude:number,longitude:number,altitude:number|null,accuracy:number,altitudeAccuracy:number|null,heading:number|null,speed:number|null},timestamp:number}`; `timestamp` is epoch milliseconds | `GEOLOCATION_ERROR`; `TIMEOUT`; `UNAVAILABLE`; `INVALID_ARGS`; `PERMISSION_DENIED` |
| `nova:device:camera` | `novaOS.media.checkCamera`, `getUserMedia` pre-check | **`device:camera`** | none | `{}` | `{success, authorized:true}` — **authorization-only**; the stream itself comes from in-document `getUserMedia` | `PERMISSION_DENIED` |
| `nova:device:microphone` | `novaOS.media.checkMicrophone`, `getUserMedia` pre-check | **`device:microphone`** | none | `{}` | `{success, authorized:true}` | `PERMISSION_DENIED` |
| `nova:speech:start` | `new SpeechRecognition().start()` (also `webkitSpeechRecognition`) | **`device:microphone`** | none; one session at a time, host-wide | `{sessionId:string,lang?:string,continuous?:boolean,interimResults?:boolean}`; `sessionId` is 1–64 chars; `lang` must be empty or `en`/`en-*` | `{success:true}`; recognition then runs on the host and reports through `nova:speech:event` pushes (§6) | `INVALID_ARGS`; `LANGUAGE_UNSUPPORTED`; `PERMISSION_DENIED`; `RESOURCE_LIMIT`; `UNAVAILABLE` |
| `nova:speech:stop` | `recognition.stop()`, `recognition.abort()` | None | none | `{sessionId:string,discard?:boolean}`; `discard:true` drops pending text instead of finalizing it | `{success:true}`; idempotent — an unknown or another app's `sessionId` is ignored | — |
| `nova:tts:voices` | `speechSynthesis.getVoices()` (first call starts the load; `voiceschanged` fires when ready) | None | none | `{}` | `{success:true,available:boolean,voices:{voiceURI:string,name:string,lang:string}[]}`; `available:false` when the host has no speech engine (calls then use the browser's own synthesis) | — |
| `nova:tts:speak` | `speechSynthesis.speak(new SpeechSynthesisUtterance(text))` | None | up to 16 queued utterances per app, 4 speaking host-wide; text up to 20,000 characters | `{utteranceId:string,text:string,lang?:string,voice?:string,rate?:number,pitch?:number,volume?:number}`; `utteranceId` is 1–64 chars; `rate` 0.1–10, `pitch` 0–2, `volume` 0–1 (clamped); `voice` is a `voiceURI` from `nova:tts:voices` | `{success:true}`; progress arrives as `nova:tts:event` pushes (§6) | `INVALID_ARGS`; `RESOURCE_LIMIT`; `UNAVAILABLE` |
| `nova:tts:cancel` | `speechSynthesis.cancel()` | None | none | `{utteranceId?:string}`; omit to cancel everything this app has queued | `{success:true}`; each cancelled utterance gets an `error` event with `canceled` | — |
| `nova:tts:pause` | `speechSynthesis.pause()`, `speechSynthesis.resume()` | None | none | `{paused?:boolean}` (default `true`) | `{success:true}`; the speaking utterance gets `pause` / `resume` | — |

For raw IPC, wrap the options object in the payload, for example:
`nova.ipc('nova:device:geolocation', {options:{timeout:5000, enableHighAccuracy:true}})`.

**Speech synthesis.** `window.speechSynthesis` and `window.SpeechSynthesisUtterance` are backed by the host's eSpeak, so text-to-speech works even where the browser's own synthesis has no voices (it would otherwise fail with `synthesis-failed`). It needs no permission: it only plays sound and captures nothing. The objects follow the standard shape (`speak()`, `cancel()`, `pause()`, `resume()`, `getVoices()`, `speaking`, `pending`, `paused`, `onvoiceschanged`; utterance `text`, `lang`, `voice`, `rate`, `pitch`, `volume`, `onstart`, `onend`, `onerror`, `onpause`, `onresume`). `getVoices()` is empty until the first call finishes loading, as in Chromium, so wait for `voiceschanged`. Word-level `boundary` and `mark` events are not produced. Error codes seen by `onerror`: `canceled`, `synthesis-failed` (the engine failed or exited non-zero), `audio-busy` (queue full, or the host's audio player could not start), and `synthesis-unavailable` (no engine, and no browser fallback). Speech stops when the app's window closes. If the host has no engine, calls pass through to the browser's own implementation unchanged.

**Speech recognition.** NW.js has no working recognizer of its own, so `window.SpeechRecognition` and `window.webkitSpeechRecognition` are backed by an on-device English recognizer in the host. Audio never enters the app; only `device:microphone` is needed. The object follows the standard shape (`lang`, `continuous`, `interimResults`, `start()`, `stop()`, `abort()`) and dispatches plain `Event` objects: `start`, `audiostart`, `speechstart`, `result`, `error`, `speechend`, `audioend`, `end` (each also reachable as an `on<name>` property). These belong to the recognizer object, not to `NovaBrowserView` or `<nova-nested-webview>`. Final results report `confidence` 1 because the engine supplies none. Error codes seen by `onerror`: `not-allowed` (permission missing or revoked mid-session), `language-not-supported`, `audio-capture` (recognizer busy, could not start, or the microphone stream ended), `no-speech` (nothing heard for 8 s), and `service-not-allowed` for any other failure. A session also ends after 2 s of silence (or finalizes the segment when `continuous`) and after 60 s in total.
The facade instead takes that inner object directly:
`novaOS.geolocation.getCurrentPosition({timeout:5000, enableHighAccuracy:true})`.
On Linux, `timeout` must be a finite, non-negative number of milliseconds;
it defaults to 30000, fractional values are rounded up, values are capped at
30000, and zero returns `TIMEOUT`. `enableHighAccuracy` must be boolean. Linux
accepts but does not validate or apply `maximumAge`, and ignores unrecognized
option keys.

Embedded-page permission requests are limited: `media` allowed iff camera **OR** microphone granted (ANY-of); browser-level `geolocation` is always denied and apps must use `novaOS.geolocation`; `fullscreen`/`pointerLock` always denied; everything else default-deny.

## 5.25 Calendar & contacts — shared OS stores

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:calendar:read` | `nova.calendar.list`, `novaOS.calendar.list` | **`calendar:read`** | none | `{}` | `{success:boolean,events:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]}` — **all** events in the shared store (no per-app scoping) | `PERMISSION_DENIED` |
| `nova:calendar:write` | `nova.calendar.save(event)`, `novaOS.calendar.save(event)` | **`calendar:write`** | none | Payload is `{event:{id?:string,title:string,date:string,timeStart?:string,timeEnd?:string,desc?:string,color?:string}}`; all event fields are nested under `payload.event`, not at payload top level. `title` must be a non-empty string and is trimmed; `date` must match `YYYY-MM-DD`; omitted/non-string `timeStart`, `timeEnd`, and `desc` default to `''`; an invalid or omitted `id` is replaced by a random id; unknown nested fields are stripped; unsupported colors default to `#58a6ff` (first of 8 frozen colors). | `{success:boolean,event:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}}` (emits `calendar:updated`) | `INVALID_EVENT` `Event must have a title and a YYYY-MM-DD date` |
| `nova:calendar:delete` | `nova.calendar.remove(id)`, `novaOS.calendar.remove(id)` | **`calendar:delete`** | none | `{id:string}` (non-empty; ids are compared as strings, with no trimming or length clamp) | `{success:boolean, removed:boolean}` | `INVALID_ID` `id must be a non-empty string` |
| `nova:contacts:read` | `nova.contacts.list`, `novaOS.contacts.list` | **`contacts:read`** | none | `{}` | `{success:boolean,contacts:{id:string,name:string,email:string,phone:string,notes:string}[]}` — all contacts | `PERMISSION_DENIED` |
| `nova:contacts:write` | `nova.contacts.save(contact)`, `novaOS.contacts.save(contact)` | **`contacts:write`** | none | Payload is `{contact:{id?:string,name:string,email?:string,phone?:string,notes?:string}}`; all fields are nested under `payload.contact`. `name` must be a non-empty string and is trimmed; omitted/invalid `id` becomes a random id; omitted/non-string `email`, `phone`, and `notes` become `''`; unknown nested fields are stripped. | `{success:boolean,contact:{id:string,name:string,email:string,phone:string,notes:string}}` (emits `contacts:updated`) | `INVALID_CONTACT` `Contact must have at least a name` |
| `nova:contacts:delete` | `nova.contacts.remove(id)`, `novaOS.contacts.remove(id)` | **`contacts:delete`** | none | `{id:string}` (non-empty; no trimming or length clamp) | `{success:boolean, removed:boolean}` | `INVALID_ID` |

## 5.26 System info & locale

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:system:info` | — (raw only; deprecated for new apps) | **`system:info`** | none | `{}` | `{success, os:{version, securityPatch, username, uptime}}` — retained for existing apps; `novaOS.ready.get()` is a separate partial snapshot, not a full replacement. | `PERMISSION_DENIED` |
| `nova:locale:get` | `novaOS.locale.get()` | None | none | `{}` | `{success, locale, region, timeZone, firstDayOfWeek}` | — |

## 5.27 Mail

Proxied to the local server `/api/email/*` with the app identity attached; shared error: 401 → `UNAVAILABLE` `No email account connected — open the Email app and connect an account first`.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:mail:session` | `nova.mail.connect/disconnect/restore`, v2 twins | **`mail:write`** | none | `{action:'connect', account:{type:string,host:string,user:string,pass:string,port?:number|string,ssl?:boolean}}`, `{action:'disconnect'}`, or `{action:'restore'}`. `account.ssl` defaults to `true`; a false value is rejected. Connect lowercases `type`, stringifies host/user/pass, and always sends `ssl:true`. | `{success:true,action:'connect'\|'disconnect'\|'restore',data:{ok:true,type:string,user:string,host:string,folders:{path:string,name:string}[]}|{ok:true}|{ok:true,restored:true,type:string,host:string,user:string}|{ok:true,restored:false}}` | `PERMISSION_DENIED` `mail:write permission required`; `INVALID_ARGS` `type, host, user and pass are required`, `Plaintext connections are not supported`, or `Unknown session action`; `UNAVAILABLE` with server `error`, `Connect failed (<status>)`, `Disconnect failed (<status>)`, `Restore failed (<status>)`, a caught error message, or `Mail session request failed` |
| `nova:mail:read` | `nova.mail.account/folders/messages/message/search`, v2 twins | **`mail:read`** | none | `{action?:'account'\|'folders'\|'messages'\|'message'\|'search',uid?:string,query?:string,folder?:string,page?:number|string,limit?:number|string}`. `uid` is required and truthy for `message`; `query` is required and truthy for `search`. Omitted or unrecognized `action` selects `messages`. Truthy query parameters are stringified; the server defaults `folder` to `INBOX`, `page` to `1`, and clamps `limit` to 5–50 (default 20). | `{success:true,action:'account'\|'folders'\|'messages'\|'message'\|'search',data:{ok:true,restored:boolean,type?:string,host?:string,user?:string}|{folders:{path:string,name:string}[]}|{messages:{uid:string\|number,seq:number,seen:boolean,subject:string,from:string,to?:string,date:string|null}[],total:number,page:number,pages:number}|{uid:string\|number,seq:number,seen:boolean,subject:string,from:string,to?:string,date:string|null}|{subject:string,from:string,to:string,cc:string,date:string|null,text:string,html:string|null,attachments:{filename:string,contentType:string,size:number}[]}|{messages:{uid:string\|number,seq?:number,seen:boolean,subject:string,from:string,date:string|null}[]}}` | `PERMISSION_DENIED` `mail:read permission required`; `INVALID_ARGS` `uid is required for action "message"` or `query is required for action "search"`; `UNAVAILABLE` `No email account connected — open the Email app and connect an account first`, server `error`, `Mail read request failed`, or a caught error message |
| `nova:mail:write` | `nova.mail.preview/markRead/move`, v2 twins | **`mail:write`** | none | Preview: `{action:'preview', html:string}`. Batch: `{action:'batch', op?:'read'|'move', uids:string[], dest?:string, folder?:string}`; `op` defaults to `read`, `folder` defaults to `INBOX`, and `uids` must be a non-empty array. Delete is not supported on this channel. | Preview `{success:true, action:'preview', token:string}`. Batch `{success:true, action:'batch', op:'read'|'move'}`. | `PERMISSION_DENIED` `mail:write permission required`; `INVALID_ARGS` `html string is required for action "preview"`, `uids array is required`, or `dest is required for op "move"`; `UNAVAILABLE` `No email account connected — open the Email app and connect an account first`, server `error`, `Preview request failed`, `Mail batch request failed`, or a caught error message |
| `nova:mail:send` | `nova.mail.send`, `novaOS.mail.send` | **`mail:send`** | none | `{to:string, cc?:string, bcc?:string, subject?:string, text?:string, html?:string, smtpHost:string, smtpPort?:number}`; `to` and `smtpHost` must be truthy | `{success:true, messageId:string}` | `PERMISSION_DENIED` `mail:send permission required`; `INVALID_ARGS` `to is required` or `smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)`; `UNAVAILABLE` `No email account connected — open the Email app and connect an account first`, server `error`, `Send failed`, or a caught error message |
| `nova:mail:delete` | `nova.mail.remove`, v2 twin | **`mail:delete`** | none | `{uids:string[], folder?:string}`; `uids` must be a non-empty array; `folder` defaults to `INBOX` | `{success:true, deleted:number}` (`deleted` is the submitted `uids.length`) | `PERMISSION_DENIED` `mail:delete permission required`; `INVALID_ARGS` `uids array is required`; `UNAVAILABLE` `No email account connected — open the Email app and connect an account first`, server `error`, `Mail delete request failed`, or a caught error message |

Email previews use a separate custom allowlist sanitizer, not DOMPurify.
Contents of `script`, `noscript`, `object`, `embed`, `applet`, `frame`,
`frameset`, and `title` elements are removed; document wrapper tags are
stripped, and forms/controls and unrenderable tags are dropped. Event-handler
attributes, `srcdoc`, `action`, and `formaction` are removed. Unsafe URL
schemes and dangerous CSS are removed; remote `<img>` sources are routed
through the image proxy, while remote SVG references are dropped. The preview
CSP disables scripts and external connections. These removals are silent.

## 5.28 Admin — dual gate: permission AND machine admin mode

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:admin:audit` | `nova.admin.auditQuery(filters)`, v2 twin | **`admin:audit`** | none | The filter object itself is top-level; the handler forwards only `userId`, `action`, `resource`, `ipAddress`, `success`, `startDate`, `endDate`, `level`, `limit`, and `offset`. Non-null values of any JS type are stringified; there is no IPC type/range clamp. Unknown keys are dropped. Backend validation/defaults apply to query values. | `{success:boolean,logs:{id:string,timestamp:number,app:string,severity:string,message:string,data:{action?:string,userId?:string,resource?:string,resourceId?:string,success?:boolean,metadata?:{changes?:string[],reportType?:string,action?:string},type?:string,host?:string,user?:string,error?:string,hostname?:string,reason?:string,code?:string,url?:string,recipientCount?:number,attachmentCount?:number,smtpHost?:string}|null}[],pagination:{limit:number,offset:number,total:number},statistics:{total:number,bySeverity:{[severity:string]:number},byApp:{[app:string]:number}}}` | `PERMISSION_DENIED` `This machine is not in admin mode — enable it in Settings first` (server 403); `UNAVAILABLE` |
| `nova:admin:system` | `nova.admin.systemGet/systemSet`, v2 twins | **`admin:system`** | none | `{action:'get'}` \| `{action:'set',settings:{passwordMinLength?:number,passwordRequireUppercase?:boolean,passwordRequireLowercase?:boolean,passwordRequireNumbers?:boolean,passwordRequireSpecial?:boolean,maxLoginAttempts?:number,lockoutDuration?:number,sessionTimeout?:number,maxConcurrentSessions?:number,enableIPBlocking?:boolean,rateLimitEnabled?:boolean,rateLimitWindow?:number,rateLimitMax?:number,auditRetentionDays?:number,auditLogApiCalls?:boolean,enableSuspiciousDetection?:boolean,csrfEnabled?:boolean,tfaRequired?:boolean}}` | get `{success:boolean,settings:{passwordMinLength:number,passwordRequireUppercase:boolean,passwordRequireLowercase:boolean,passwordRequireNumbers:boolean,passwordRequireSpecial:boolean,maxLoginAttempts:number,lockoutDuration:number,sessionTimeout:number,maxConcurrentSessions:number,requireReauthForSensitive:boolean,enableIPBlocking:boolean,enableIPWhitelist:boolean,trustedProxies:string[],rateLimitEnabled:boolean,rateLimitWindow:number,rateLimitMax:number,auditRetentionDays:number,auditLogApiCalls:boolean,auditLogDataAccess:boolean,enableSuspiciousDetection:boolean,csrfEnabled:boolean,tfaRequired:boolean,tfaMethods:string[],_meta?:{editable:string[]}}}`; set `{success:boolean,updated:string[]}` | `INVALID_ARGS` `settings object is required for action "set"` |
| `nova:admin:users` | `nova.admin.usersList/usersRevoke`, v2 twins; raw channel also accepts the action set below | **`admin:users`** + admin mode + admin-role session | none | See the action table below. | Account and policy actions return the `data` shapes listed below; legacy `list` returns `{success:true,sessions:{id:string,userId:string|null,role:'admin'\|'user'\|null,expiresAt:string,ipAddress:string|null,userAgent:string|null,current:boolean}[]}`; legacy `revoke` returns `{success:true,revoked:true}`. | `PERMISSION_DENIED` `admin:users permission required`, `This machine is not in admin mode — enable it in Settings first`, `An administrator account is required for account management`, or `Not permitted to revoke this session`; `INVALID_ARGS` `sessionId is required for action "revoke"`; `NOT_FOUND` `Session not found` or server `message`; `UNAVAILABLE` `No active session`, `Failed to list sessions`, `Failed to revoke session`, `Account management request failed (<status>)`, `Admin users request failed`, or server/caught message |
| `nova:admin:apps` | `nova.admin.appsList`, v2 twin | **`admin:apps`** | none | `{}` | `{success:boolean,apps:{id:string,name:string,version:string,source:string,builtin:boolean,declaredPermissions:string[],declaredOptionalPermissions:string[],declaredVia:'permissions-bootstrap'\|'manifest',grantedPermissions:string[]}[]}` | available only when administrative access is enabled |

For `admin:system` updates, the backend validator uses these documented ranges:

| Setting | Unit/range |
|---|---|
| `passwordMinLength` | 8–128 characters |
| `maxLoginAttempts` | 3–10 attempts |
| `lockoutDuration` | milliseconds; minimum 60000 |
| `sessionTimeout` | milliseconds; minimum 3600000 |
| `maxConcurrentSessions` | 1–10 sessions |
| `rateLimitWindow` | milliseconds; minimum 60000 |
| `rateLimitMax` | minimum 10 requests |
| `auditRetentionDays` | 7–365 days |
| `tfaMethods` | returned read-only in `systemGet`; no app-facing set field is documented |

Other fields in the set payload are booleans or backend-defined setting values
and must use their exact JSON types. Unknown setting names and invalid ranges
are backend validation failures; `nova:admin:system` only forwards the nested
`settings` object and does not implement these ranges itself.

`nova:admin:users` action payloads:

| `action` | Additional payload fields | Success response |
|---|---|---|
| `accounts.list` | none | `{success:true,data:{users:{uid:string,displayName:string,username:string,avatar:string|null,role:'owner'\|'admin'\|'standard',roleLabel:'Owner'\|'Admin'\|'Standard',status:'active'\|'disabled',locked:boolean,pinLength:number,hasPassphrase:boolean,hasBiometric:boolean,mustChangePin:boolean,createdAt:number,updatedAt:number,lastLoginAt:number|null,quotaBytes:number,credentialKdf:'scrypt'\|'pbkdf2(legacy)'|null,trackedSessions:number}[]}}` |
| `accounts.create` | `account:{displayName?:string,username:string,pin:string,passphrase?:string|null,role:'admin'\|'standard',avatar?:string|null,quotaBytes?:number}` | `{success:true,data:{user:{uid:string,displayName:string,username:string,avatar:string|null,role:'owner'\|'admin'\|'standard',roleLabel:'Owner'\|'Admin'\|'Standard',status:'active'\|'disabled',locked:boolean,pinLength:number,hasPassphrase:boolean,hasBiometric:boolean,mustChangePin:boolean,createdAt:number,updatedAt:number,lastLoginAt:number|null,quotaBytes:number,credentialKdf:'scrypt'\|'pbkdf2(legacy)'|null,trackedSessions:number}}}` |
| `accounts.update` | `uid:string,patch:{displayName?:string,username?:string,role?:'owner'\|'admin'\|'standard',avatar?:string|null,quotaBytes?:number}` | `{success:true,data:{user:{uid:string,displayName:string,username:string,avatar:string|null,role:'owner'\|'admin'\|'standard',roleLabel:'Owner'\|'Admin'\|'Standard',status:'active'\|'disabled',locked:boolean,pinLength:number,hasPassphrase:boolean,hasBiometric:boolean,mustChangePin:boolean,createdAt:number,updatedAt:number,lastLoginAt:number|null,quotaBytes:number,credentialKdf:'scrypt'\|'pbkdf2(legacy)'|null,trackedSessions:number}}}` |
| `accounts.disable`, `accounts.enable`, `accounts.lock`, `accounts.unlock`, `accounts.setPin`, `accounts.setPassphrase` | `uid:string`; setPin also `pin:string`; setPassphrase also `passphrase?:string|null` | `{success:true,data:{user:{uid:string,displayName:string,username:string,avatar:string|null,role:'owner'\|'admin'\|'standard',roleLabel:'Owner'\|'Admin'\|'Standard',status:'active'\|'disabled',locked:boolean,pinLength:number,hasPassphrase:boolean,hasBiometric:boolean,mustChangePin:boolean,createdAt:number,updatedAt:number,lastLoginAt:number|null,quotaBytes:number,credentialKdf:'scrypt'\|'pbkdf2(legacy)'|null,trackedSessions:number}}}` |
| `accounts.forceLogout` | `uid:string` | `{success:true,data:{revokedSessions:number}}` |
| `accounts.resetCredential` | `uid:string` | `{success:true,data:{uid:string,username:string,temporaryPin:string,expiresAt:number}}` |
| `accounts.delete` | `uid:string,mode?:'archive'\|'wipe'` | `{success:true,data:{uid:string,username:string,mode:'archive'\|'wipe',archivedTo?:string\|string[],cleanupErrors?:{path:string,message:string}[]}}` |
| `accounts.webauthn.list` | `uid:string` | `{success:true,data:{credentials:{cred_id:string,alg:number,label:string|null,sign_count:number,created_at:number,last_used_at:number|null}[]}}` |
| `accounts.webauthn.remove` | `uid:string,credentialId:string` | `{success:true,data:{removed:true}}` |
| `policies.get` | none | `{success:true,data:{policies:{guestAccess:boolean,showUsernamesOnPicker:boolean,closeAppsOnSwitch:boolean,maxSuspendedSessionsPerAccount:number|null,lockoutThresholds:{warn:number,short:number,lock:number},lockoutShortMs:number,lockoutExtendedMs:number,singleAccountWipe:boolean,defaultUserQuotaBytes:number,idleLockMaxMinutes:number}}}` |
| `policies.set` | `policies:{guestAccess?:boolean,showUsernamesOnPicker?:boolean,closeAppsOnSwitch?:boolean,maxSuspendedSessionsPerAccount?:number|null,lockoutThresholds?:{warn:number,short:number,lock:number},lockoutShortMs?:number,lockoutExtendedMs?:number,singleAccountWipe?:boolean,defaultUserQuotaBytes?:number,idleLockMaxMinutes?:number}` | `{success:true,data:{policies:{guestAccess:boolean,showUsernamesOnPicker:boolean,closeAppsOnSwitch:boolean,maxSuspendedSessionsPerAccount:number|null,lockoutThresholds:{warn:number,short:number,lock:number},lockoutShortMs:number,lockoutExtendedMs:number,singleAccountWipe:boolean,defaultUserQuotaBytes:number,idleLockMaxMinutes:number}}}` |
| `usage.get` | none | `{success:true,data:{usage:{uid:string,username:string,quotaBytes:number,usageBytes:number}[]}}` |
| `events.list` | `uid?:string,severity?:string,action?:string,limit?:number|string,offset?:number|string` | `{success:true,data:{events:{seq:number,ts:number,actorUid:string|null,actor:string|null,action:string,target:string|null,severity:string,detail:string\|number\|boolean\|null\|{[key:string]:string\|number\|boolean\|null},ip:string|null}[],total:number,limit:number,offset:number}}` |
| `list` or any action not in the account/policy/events/usage set | none | Legacy session listing `{success:true,sessions:{id:string,userId:string|null,role:'admin'\|'user'\|null,expiresAt:string,ipAddress:string|null,userAgent:string|null,current:boolean}[]}` |
| `revoke` | `sessionId:string` | `{success:true,revoked:true}` |

## 5.29 Nested webview

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:nested-webview` | `nova.browser.createView`, `<nova-nested-webview>` element methods, `NovaBrowserView` methods | **`sandbox:nested-webview`** (+ manifest opt-in) | none | Every request has `action:string` and `id:string` matching `^nvw_[a-zA-Z0-9_-]{1,80}$`; exact action schemas and outcomes are below | Per-action shapes below | `INVALID_ARGS`, `PERMISSION_DENIED`, `NOT_FOUND`, `UNAVAILABLE`, and `INTERNAL_ERROR` cases are listed below |

| Action | Exact additional fields | Success response |
|---|---|---|
| `create` | optional `attributes:{src?:string,allowfullscreen?:string,allowpopups?:string}`; only string `src`, `allowfullscreen`, and `allowpopups` values are used. `src` navigation requires matching network permission. | `{success:true}` |
| `bounds` | `bounds:{left:number,top:number,width:number,height:number,visible?:boolean,visibility?:string,pointerEvents?:string,zIndex?:number}`; required geometry values are converted with `Number`, must be finite, and width/height must be nonnegative. Left/top/width/height are clipped to the parent; `visible` is true only for literal `true`; visibility is `hidden` only for literal `hidden`; pointer events are `none` only for literal `none`; z-index is converted and clamped to 0–100, defaulting to 1. | `{success:true}` |
| `attribute` | `name:string` in `allowfullscreen`, `allowpopups`, `src`; optional `value:string`, `remove:boolean`. `src` requires a string accepted by the network permission check unless `remove:true`. | `{success:true}` |
| `command` | `command:string` in `reload`, `back`, `forward`, `stop`, `canGoBack`, `canGoForward`, `find`, `stopFinding`, `setUserAgentOverride`, `setZoom`, `setZoomMode`, `clearData`, `executeScript`, `insertCSS`; parameter fields listed in the following table | Command-specific response listed below |
| `destroy`, `unfreeze`, `attach-popup`, `discard-popup` | Popup actions also require `popupId:string`. | `{success:true}` |
| `freeze` | optional `capture:boolean`; omitted or any value other than literal `false` requests capture | `{success:true,captured:boolean}` |
| `annotation` | `command:string`; `enable` and `style` accept `options?:{color?:string,lineWidth?:number,active?:boolean}`; `active` accepts `active?:boolean` | `enable` `{success:boolean,installed:boolean}`; `disable`, `style`, `active`, `clear`, `undo` `{success:true}`; `export` `{success:boolean}`. Before enable, commands other than `enable`/`disable` return `{success:false,reason:'Annotation layer is not enabled'}`; unsupported command returns `{success:false,reason:'Unsupported annotation command'}` |

The `command` action accepts these exact parameters and returns:

| `command` | Parameters | Response |
|---|---|---|
| `reload`, `back`, `forward`, `stop`, `stopFinding`, `setUserAgentOverride`, `setZoom`, `setZoomMode` | `stopFinding.value` defaults to `clear` and accepts `clear`, `keep`, `activate`; `setUserAgentOverride.value:string` is at most 512 characters; `setZoom.value` is Number-converted and must be 0.25–5; `setZoomMode.value` is `per-view`, `per-origin`, or `automatic` | `{success:true}` |
| `canGoBack`, `canGoForward` | no additional fields | `{value:boolean}` |
| `find` | `query:string`, nonblank and at most 1,000 characters; `options` defaults to `{}` when not an object and permits only boolean `backward`, `matchCase`, `wordStart`, `medialCapitalAsWordStart` | `{activeMatchOrdinal:number,canceled:boolean,numberOfMatches:number,selectionRect:{left:number,top:number,width:number,height:number}}` |
| `clearData` | optional `types:string[]`; non-string array elements are discarded; missing/non-array values become `[]` | `{success:true}` |
| `executeScript`, `insertCSS` | `details.code:string`, at most 1,000,000 characters | The Chromium guest callback result, forwarded unchanged |

Annotation command values are `enable`, `disable`, `style`, `active`, `clear`, `undo`, and `export`. `enable` and `style` accept `options:{color?:string,lineWidth?:number,active?:boolean}`; `color` is used only when a string and is truncated to 64 characters; `lineWidth` is converted with `Number`, ignored when non-finite, and clamped to 1–64; `active` is used only when boolean. `active` reads `payload.active` only when boolean. `enable` returns `{success:boolean,installed:boolean}`; `disable`, `style`, `active`, `clear`, and `undo` return `{success:true}`; `export` returns `{success:boolean}`. When an annotation command other than `enable` or `disable` is used before enabling the layer, the response is `{success:false,reason:"Annotation layer is not enabled"}`. An unsupported annotation command returns `{success:false,reason:"Unsupported annotation command"}`.

Errors: `INVALID_ARGS` messages are `Invalid nested webview id`, `Unsupported nested webview operation`, `Invalid nested webview bounds`, `Invalid page-find query or options`, `Invalid stop-finding action`, `Invalid user-agent string`, `Invalid zoom factor`, `Invalid zoom mode`, and `Invalid webview script`. `PERMISSION_DENIED` messages are `sandbox:nested-webview permission required`, `Attribute is not available on nested webviews`, and `The app needs the matching network permission to navigate this webview`. `NOT_FOUND` messages are `Nested webview does not exist`, `Popup request has expired`, and `Popup request or nested webview does not exist`. `UNAVAILABLE` messages are `NovaByte System Webview service is unavailable`, `App window is unavailable`, `Page find is not supported by this webview`, `User-agent overrides are not supported by this webview`, and `<command> is not supported by this webview` where `<command>` is `canGoBack` or `canGoForward`. Uncaught handler failures are returned as `INTERNAL_ERROR` with the thrown error's `message`, or `Webview operation failed` if it is empty.

## Unavailable host APIs

Some OS-internal channels are reserved for trusted system UI and cannot be
called by third-party apps. They are not app APIs; use the documented facade
or channel equivalents in this reference. `nova:audit:eval` is an internal
audit acknowledgement emitted by the runtime when it observes a blocked
`eval()` attempt; it is not a supported app API. Host-only clock, session,
permission-administration, and system-management channels are likewise not
part of the third-party contract.
`nova:system:data:clear` is explicitly guest-forbidden and has no app facade;
it is intentionally absent from the public channel tables. Its internal
`WIPE_ERROR` handler failure is not an app-callable API error.

## 5.30 NBOSP 3.1 host services

Multi-window/display/auth/protocol surfaces are ungated; every other family is gated by its own permission (see [`permissions.md`](../app/permissions/index.md)). Pushes for these families are listed in §6.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:window:create` | `novaOS.window.create(options)` | None | **8 open windows/app total** | `{options?:{width?:number,height?:number,x?:number,y?:number,fullscreen?:boolean,title?:string}}` — only the listed finite-number/boolean/title fields are read; `title` ≤ 200 chars | `{success:true,windowId:string}` | `RESOURCE_LIMIT` `An app may have at most 8 open windows`; `UNAVAILABLE` `Window manager not available` / `Window could not be created`; `ERROR` `Window creation failed` |
| `nova:window:setPosition` | `novaOS.window.setPosition(x,y,windowId?)` | None | none | `{x:number,y:number,windowId?:string}` — `windowId` defaults to the calling sandbox's own window; only the app's OWN windows are movable | `{success:true,x:number,y:number}` (work-area-clamped) | `INVALID_ARGS` `x and y must be finite numbers`; `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `INVALID_OPERATION` `Unmaximize the window before setting its position`; `UNAVAILABLE` `Window manager not available` |
| `nova:display:getAll` | `novaOS.display.getAll()` | None | none | `{}` | `{success:true,displays:{id:string,index:number,x:number,y:number,width:number,height:number,scaleFactor:number,isPrimary:boolean,workArea:{x:number,y:number,width:number,height:number}}[]}` | — |
| `nova:auth:verify` | `novaOS.auth.verify(reason?)` | None (the trusted dialog is the consent) | **5/min** `Max 5 authentication verifications per minute` | `{reason?:string}` ≤ 200 chars | `{success:true,verified:boolean,cancelled?:true}` | `RATE_LIMITED`; `UNAVAILABLE` `Auth verification dialog is unavailable` / `Session re-verification is unavailable` |
| `nova:tray:create` | `novaOS.tray.create(options)` | **`system:tray`** | 1 icon/app | `{tooltip?:string (≤100), icon?:string (22-id allowlist), menu?:{id:string (slug ≤64),label:string (non-empty ≤100)}[] (≤32, unique ids)}` | `{success:true,trayId:string}` | `PERMISSION_DENIED` `system:tray permission required`; `RESOURCE_LIMIT` `An app may have at most 1 tray icon`; `INVALID_ARGS` `Tray menus are limited to 32 items with unique id/label entries` |
| `nova:tray:update` | `novaOS.tray.update(options)` | **`system:tray`** | none | same fields as create, all optional | `{success:true,trayId:string}` | `PERMISSION_DENIED` `system:tray permission required`; `NOT_FOUND` `No tray icon is registered for this app`; `INVALID_ARGS` (menu shape) |
| `nova:tray:remove` | `novaOS.tray.remove()` | **`system:tray`** | none | `{}` | `{success:true,removed:boolean}` (idempotent) | `PERMISSION_DENIED` `system:tray permission required` |
| `nova:shortcuts:register` | `novaOS.shortcuts.registerGlobal(accelerator)` | **`system:shortcuts:global`** | 16 shortcuts/app | `{accelerator:string}` — `Ctrl+Alt+P`-style, ≤ 64 chars, normalized to sorted modifiers + exactly one key; Super/Meta/Cmd and Escape rejected | `{success:true,shortcutId:string,accelerator:string,replaced?:boolean}` | `PERMISSION_DENIED` `system:shortcuts:global permission required`; `INVALID_ARGS` `A global shortcut needs a valid accelerator like Ctrl+Alt+P with at least one non-modifier key` / `Reserved OS keys cannot be used in global shortcuts`; `RESOURCE_LIMIT` `An app may register at most 16 global shortcuts`; `UNAVAILABLE` `App sandbox is not active` |
| `nova:shortcuts:unregister` | `novaOS.shortcuts.unregisterGlobal(shortcutId?)` | **`system:shortcuts:global`** | none | `{shortcutId?:string}` — omit to clear every registered shortcut | `{success:true,removed:boolean}` | `PERMISSION_DENIED` `system:shortcuts:global permission required` |
| `nova:widgets:update` | `novaOS.widgets.update(options)` | **`system:widgets`** | **30/min** `Max 30 widget updates per minute` | `{widgetId?:string, html:string (non-empty ≤100000), css?:string (≤50000)}` — html must survive DOMPurify sanitization | `{success:true,widgetId:string}` | `PERMISSION_DENIED` `system:widgets permission required`; `RATE_LIMITED`; `INVALID_ARGS` `Widget HTML is required, limited to 100000 characters, and must survive sanitization`; `RESOURCE_LIMIT` `An app may have at most 4 widgets`; `UNAVAILABLE` `App sandbox is not active` |
| `nova:widgets:remove` | `novaOS.widgets.remove(widgetId?)` | **`system:widgets`** | none | `{widgetId?:string}` — omit to remove every widget | `{success:true,removed:boolean}` | `PERMISSION_DENIED` `system:widgets permission required` |
| `nova:media:getDisplayMedia` | `novaOS.media.getDisplayMedia()` | **`device:screen-capture`** | none | `{}` | `{success:true,streamId:string,source:{id:string,name:string,type:'screen'\|'window'},audio?:true}` or `{cancelled:true}` | `PERMISSION_DENIED` `device:screen-capture permission required`; `UNAVAILABLE` `Screen capture picker is unavailable`; `ERROR` `Screen capture picker failed` |
| `nova:media:getSystemAudio` | `novaOS.media.getSystemAudio()` | **`device:audio-loopback`** | none | `{}` | `{success:true,streamId:string,monitor:'default'}` or `{cancelled:true}` | `PERMISSION_DENIED` `device:audio-loopback permission required`; `UNAVAILABLE` `System audio loopback is unavailable` / `Screen capture picker is unavailable`; `ERROR` `System audio capture failed` |
| `nova:fs:retainHandle` | `novaOS.fs.retainHandle(id, purpose?)` | **`fs:persist-handles`** | 32 handles/app | `{id:string, purpose?:string (≤200)}` — the id must be in this sandbox's `pickedFileIds` (a real user pick this session) | `{success:true,handleId:string,retainedAt:string,persisted?:false}` | `PERMISSION_DENIED` `fs:persist-handles permission required`; `INVALID_ARGS` `id is required` / `Only files picked by the user in this session can be retained`; `RATE_LIMITED` `Max 32 retained file handles per app` |
| `nova:fs:listHandles` | `novaOS.fs.listHandles()` | **`fs:persist-handles`** | none | `{}` | `{success:true,handles:{handleId:string,id:string,purpose:string|null,retainedAt:string}[]}` | `PERMISSION_DENIED` `fs:persist-handles permission required` |
| `nova:fs:releaseHandle` | `novaOS.fs.releaseHandle(handleId)` | **`fs:persist-handles`** | none | `{handleId:string}` | `{success:true,released:boolean}` | `PERMISSION_DENIED` `fs:persist-handles permission required`; `INVALID_ARGS` `handleId is required` |
| `nova:fs:trash:list` | `novaOS.fs.trash.list()` | **`fs:trash`** | none | `{}` | `{success:true,items:{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,parentId:string|null}[]}` | `PERMISSION_DENIED` `fs:trash permission required`; `UNAVAILABLE` `Trash is unavailable` |
| `nova:fs:trash:restore` | `novaOS.fs.trash.restore(id)` | **`fs:trash`** | none | `{id:string}` | `{success:true,restored:boolean,parentId:string}` | `PERMISSION_DENIED` `fs:trash permission required`; `INVALID_ARGS` `id is required`; `NOT_FOUND` `File is not in Trash`; `UNAVAILABLE` `Trash is unavailable`; `ERROR` `Restore failed` |
| `nova:fs:trash:empty` | `novaOS.fs.trash.empty()` | **`fs:trash`** | none | `{}` | `{success:true,emptied:number}`; declining the host confirm resolves `{cancelled:true}` | `PERMISSION_DENIED` `fs:trash permission required`; `UNAVAILABLE` `Trash is unavailable` / `User confirmation is required to empty Trash`; `ERROR` `Emptying Trash failed` |
| `nova:device:geolocation:watch` | `novaOS.geolocation.watchPosition(cb, options?)` | **`device:geolocation:background`** | 1 watch/app | `{options?:{intervalMs?:number, enableHighAccuracy?:boolean}}` — `intervalMs` is clamped to 1000–60000 ms (default 5000); `enableHighAccuracy` must be boolean | `{success:true,watchId:string,intervalMs:number}` | `PERMISSION_DENIED` `device:geolocation:background permission required`; `RESOURCE_LIMIT` `An app may have at most 1 active geolocation watch`; `INVALID_ARGS` `intervalMs must be a number of milliseconds` / `enableHighAccuracy must be a boolean`; `UNAVAILABLE` `App sandbox is not active` |
| `nova:device:geolocation:unwatch` | `novaOS.geolocation.clearWatch(watchId)` | **`device:geolocation:background`** | none | `{watchId?:string}` — omit (or a foreign id) for the idempotent `{cleared:false}` | `{success:true,cleared:boolean}` | `PERMISSION_DENIED` `device:geolocation:background permission required` |
| `nova:device:geolocation:addGeofence` | `novaOS.geolocation.addGeofence(fence)` | **`device:geolocation:background`** | 16 fences/app | `{name?:string (≤64), latitude:number (-90..90), longitude:number (-180..180), radius:number (meters, ≥50)}` | `{success:true,geofenceId:string,radius:number}` | `PERMISSION_DENIED` `device:geolocation:background permission required`; `INVALID_ARGS` `latitude (-90..90) and longitude (-180..180) are required numbers` / `geofence radius must be at least 50 meters`; `RESOURCE_LIMIT` `Max 16 geofences per app`; `UNAVAILABLE` `App sandbox is not active` |
| `nova:device:geolocation:removeGeofence` | `novaOS.geolocation.removeGeofence(geofenceId)` | **`device:geolocation:background`** | none | `{geofenceId:string}` | `{success:true,removed:boolean}` | `PERMISSION_DENIED` `device:geolocation:background permission required`; `INVALID_ARGS` `geofenceId is required` |
| `nova:background:startTask` | `novaOS.background.startTask(name?)` | **`system:background:task`** | 4 tasks/app | `{name?:string (1-64 chars)}` | `{success:true,taskId:string,name?:string}` | `PERMISSION_DENIED` `system:background:task permission required`; `RESOURCE_LIMIT` `An app may run at most 4 background tasks`; `UNAVAILABLE` `App sandbox is not active` |
| `nova:background:stopTask` | `novaOS.background.stopTask(taskId)` | **`system:background:task`** | none | `{taskId:string}` | `{success:true,stopped:boolean}` | `PERMISSION_DENIED` `system:background:task permission required`; `INVALID_ARGS` `taskId is required` |
| `nova:autofill:registerProvider` | `novaOS.autofill.registerProvider(types)` | **`system:autofill`** | none | `{types:string[]}` — non-empty subset of `password`, `passkey`, `card`, `address` | `{success:true,types:string[]}` | `PERMISSION_DENIED` `system:autofill permission required`; `INVALID_ARGS` `types must be a non-empty subset of password, passkey, card, address`; `UNAVAILABLE` `App sandbox is not active` |
| `nova:autofill:reply` | `novaOS.autofill.reply(callId, fields)` | **`system:autofill`** | none | `{callId:string, fields?:{[name:string]:string} (≤32 entries of ≤4096 chars), cancelled?:boolean}` | `{success:true,delivered:boolean}` | `PERMISSION_DENIED` `system:autofill permission required`; `INVALID_ARGS` `callId is required` / `fields must be an object of at most 32 string values of at most 4096 characters`; `NOT_FOUND` `Autofill query is no longer active` |

Retained file handles rehydrate into the launching sandbox's `pickedFileIds` exactly like fresh picks — `nova:fs:read`/`nova:fs:write` honor them from the first call. Geofence pushes re-arm only after the position clears the boundary (hysteresis), so an edge-flapping fence emits one enter, not a burst; a revoked `device:geolocation:background` stops the watch at the next poll and delivers a final `nova:device:geolocation:unwatched {watchId,reason:'revoked'}` notice. Background tasks die with their sandbox; the scheduler re-arms the wake deadline in 10 s slices while the kit reports a running task, up to the 30-minute-per-wake ceiling.

---
