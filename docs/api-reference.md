# NovaByte OS `.novaapp` API Reference

Complete reference for the app-facing IPC surface of NovaByte OS (NBOSP): every `nova:*` channel, the `window.nova` (v1) facade, the `window.novaOS` (v2) facade, pushed events, rate limits, quotas, error codes, and legacy compatibility.

**Audience:** `.novaapp` developers. Sibling documents: [`guide.md`](guide.md) (app flow and manifest), [`build.md`](build.md) (packaging/signing), [`permissions.md`](permissions.md) (permission catalog, prompts, runtime requests), [`examples.md`](examples.md) (recipes).

---

## 1. How to use this reference

Prefer `window.novaOS` (v2) when it offers the method you need. `window.nova`
(v1) remains supported and includes some v1-only features, such as appearance,
files, overlays, wallpaper, Home, and browser views. Use `nova.ipc(type,
payload)` only for documented channels without a facade method. All three
routes use the same permission checks and limits.

`novaOS.capabilities.has(name)` checks whether an API is available in the
runtime; it does not check the user's permission grant. See
[`permissions.md`](permissions.md) for permissions and consent behavior.

## 2. Calling conventions

Facade methods return promises unless a method's table says otherwise. A
successful call resolves with the method's documented value. On failure, the
promise rejects with an `Error` that has a `code` and `message`. Some
user-mediated APIs resolve with a cancellation result instead of rejecting.

### 2.1 Calling an API

```js
try {
 const value = await window.novaOS.storage.get('greeting');
 console.log(value);
} catch (error) {
 console.error(error.code, error.message);
}
```

Use the facade method documented in §§3–4. A channel call has the form
`nova.ipc('nova:<family>:<action>', payload)`; its payload and result are
listed in §5.

### 2.2 Errors

Common error codes include `PERMISSION_DENIED`, `INVALID_ARGS`, `NOT_FOUND`,
`UNAVAILABLE`, `RATE_LIMITED`, `LIMIT_REACHED`, and `TIMEOUT`. Exact errors are
listed with the relevant API in §§3–5 and summarized in §8.

### 2.3 Ready state

The OS initializes the app bridge before the entry page's scripts run. Read
the launch snapshot with `novaOS.ready.get()` (v2) or `nova.app.getInfo()` (v1):

```js
const info = await window.novaOS.ready.get();
console.log(info.appId, info.permissions, info.osVersion);
```

The snapshot is not a promise that every declared permission is currently
granted. Check the result of a runtime permission request before using a
protected feature. Queued alarm, share, and push events may be delivered
after the ready state is available.

### 2.4 Timeouts

Ordinary requests have a default timeout of 60 seconds (the app's configured
request budget may set it anywhere from 5 seconds to 10 minutes). Interactive
operations use a 10-minute bridge timeout while the user responds; that
interactive set is `nova:context-menu:show`, `nova:download`, `nova:share`,
`nova:files:open`, `nova:files:save`, `nova:dialog:open`, `nova:dialog:save`,
`nova:sysdialog:open`, `nova:sysdialog:save`, `nova:open-with`, and
`nova:app:requestDefault`. The
`nova:download` save dialog additionally stops waiting after 5 minutes and
rejects with `TIMEOUT` `Save dialog timed out`. Network requests time out after
15 seconds; WebSocket connections have a 10-second open timeout; and app-to-app
calls wait up to 25 seconds for a response. Handle timeouts as normal failures
and let the user retry where appropriate.

### 2.5 Payload limits

App-to-app IPC payloads are limited to 256 KiB by default. Network request
bodies and app storage have separate limits; see §7 and the relevant API
entries. Over-limit requests reject with an error such as `PAYLOAD_TOO_LARGE`
or `STORAGE_FULL`.

### 2.6 Permission denials

A call that needs a missing or revoked permission rejects with
`PERMISSION_DENIED`. Other checks may also reject the call—for example, a
file may be outside the app's allowed scope or a network destination may
require a different permission. Check the permission description and the
specific API entry for additional gates.

### 2.7 App globals

| Global | Purpose |
|---|---|
| `window.novaOS` | Current v2 facade. |
| `window.nova` | Supported v1 facade and v1-only APIs. |
| `window.NovaLibraries` | Shared-library loader for app declarations in `manifest.uses`; exposes `ready` and `import(id)`. Available only after the app library bootstrap completes. |
| `fetch`, `XMLHttpRequest`, `WebSocket` | Network APIs mediated by the OS and subject to network permissions. |

Use documented APIs; private bridge globals and implementation details are
not app contracts.

`NovaLibraries.ready` is a Promise that resolves after the app's initial
`manifest.uses` libraries finish loading. `NovaLibraries.import(id)` loads a
declared library or rejects with `LIBRARY_LOAD_FAILED`. It exposes only the
library's declared named exports. There is no public `list()` or `has()` method.
Third-party library packages are located by scanning packaged `.novalib` JSON
files and selecting the exact pinned SHA-256 digest in `manifest.uses`;
publishers should normally place them in a stable package path such as
`vendor/com.example.format.novalib`, but the loader does not require a fixed
directory when the digest and manifest ID match.

### 2.8 Facade values versus raw IPC responses

Facade methods that call an IPC channel without projecting its result resolve
with that channel's complete response object, including `success`, exactly as
listed in §5. The methods below are the exceptions: their facade result is
transformed or locally produced. This distinction applies to both v1 and v2;
the raw channel contract remains unchanged.

For the shorthand below, `JsonValue` means `string | number | boolean | null |
JsonValue[] | {[key:string]:JsonValue}`, `JsonObject` means
`{[key:string]:JsonValue}`, and `DataEnvelope` means
`{novaDataEnvelope:1,format:1,kind:'backup'|'export',appId:string,capturedAt:string,storage:{[key:string]:JsonValue},counts:{keys:number,bytes:number},checksum:string}`.

| Facade method | Facade result (raw channel result is still in §5) |
|---|---|
| `novaOS.capabilities.has(name)` | Local `boolean`; no IPC response. |
| `nova.ipc.provide(endpoint,handler)` | Promise resolving to `off: () => Promise<{success:true,endpoint:string}>` (the raw unregister response); calling it unregisters the endpoint. |
| `nova.ipc.onBroadcast(action,cb)` | Promise resolving to `off: () => Promise<{success:boolean,action:string}>`; calling it unsubscribes when the last listener is removed. |
| `nova.app.getLaunchOptions()` | `JsonObject`, a deep JSON clone of the launch-options object; local, no IPC response. |
| `nova.app.onLaunch(cb)`, `nova.app.onStateChange(cb)`, `nova.overlay.onEvent(cb)` | `off: () => void`; callbacks receive respectively `{options:JsonObject,reason:'launch'}`, `{visible:boolean,focused:boolean}`, and `{overlayId:string,type:'click'\|'input'\|'change'\|'submit'\|'keydown',action:string|null,field:string|null,value?:string,checked?:boolean,key?:string}`. |
| `nova.appearance.onChange(cb)` | Promise resolving to `off: () => void`; callback receives the raw response's `appearance` value. |
| `nova.onEvent(name, cb)` | First listener resolves the raw `{success:boolean,subscribed:string}` subscription response; subsequent listeners resolve `{success:true,subscribed:string}` without an IPC call. It does not return an `off` function. |
| `nova.onBackgroundWake(cb)` | `undefined`; callback receives `{wokeAt:string,deadlineMs:number}`. |
| `nova.websocket(url, protocols?)`, `novaOS.net.websocket(url, protocols?)` | Socket handle `{wsId:string,readyState:number,onMessage:(cb)=>void,onError:(cb)=>void,onClose:(cb)=>void,send:(data:JsonValue)=>Promise<{success:true}>,close:(code?:number,reason?:string)=>Promise<{success:true}>}`. |
| `nova.getUserMedia(constraints)`, `novaOS.media.getUserMedia(constraints)` | Browser `MediaStream`, not an IPC response. |
| `nova.browser.createView(options)` | `NovaBrowserView` instance; `nova.browser.download(options)` returns `{success:true}` or `{success:false,cancelled:true}`. |
| `novaOS.storage.get(key)` | `JsonValue` directly, or `null` if absent. |
| `novaOS.storage.set(key,value)`, `novaOS.storage.remove(key)`, `novaOS.storage.clear()` | `undefined`; the raw `{success:boolean}` is not returned. |
| `novaOS.storage.keys()` | `string[]`, from raw `keys`; malformed/missing values normalize to `[]`. |
| `novaOS.storage.usage()` | `{usage:number,budget:number}`; each non-finite or missing host value normalizes to `0`. |
| `novaOS.fs.watch(path,cb)` | `{watcherId:string,path:string,unwatch:()=>Promise<void>}`; `fs.unwatch` resolves `undefined`. Other `fs` methods return the complete raw channel result. |
| `novaOS.media.checkCamera()`, `novaOS.media.checkMicrophone()` | `true` after the corresponding permission check succeeds. `media.query()` retains the raw response. |
| `novaOS.clipboard.readText()` | Text string or `null`, extracted from raw `text`; `writeText()` resolves `undefined`. |
| `novaOS.notifications.cancelAll()`, `novaOS.notifications.clear()` | `undefined`; other notification methods retain raw responses. |
| `novaOS.window.close/minimize/maximize/setTitle/resize/setFullscreen/setAlwaysOnTop/focus/setPointerLock()` | `undefined`; `window.getState()` returns `{id:string,x:number,y:number,width:number,height:number,maximized:boolean,minimized:boolean,fullscreen:boolean,alwaysOnTop:boolean}`. `window.onChange(cb)` registers a change listener and resolves `off: () => void`. |
| `novaOS.locale.get()` | `{locale:string,region:string|null,timeZone:string|null,firstDayOfWeek:'monday'\|'sunday'}` with normalized defaults. |
| `novaOS.badge.set/clear()` | `undefined`. |
| `novaOS.secrets.set/delete()` | `undefined`; `get()` returns `string|null`; `keys()` returns `string[]` (malformed/missing values normalize to `[]`). |
| `novaOS.share.onInbound(cb)`, `novaOS.alarms.onAlarm(cb)`, `novaOS.push.onMessage(cb)`, `novaOS.background.onWake(cb)` | `off: () => void`. |
| `novaOS.alarms.getAll()` | Alarm record array `{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}[]`; malformed or missing host arrays normalize to `[]`. `alarms.clear()` resolves `undefined`. |
| `novaOS.push.register()` | Raw registration result object (or `{}` only if the IPC result is falsy); `unregister()` resolves `undefined`. |
| `novaOS.settings.get(key)` | `JsonValue` directly, or `undefined` if absent; `set()` resolves `undefined`. |
| `novaOS.ready.get()` | `{appId:string|null,permissions:string[],optionalPermissions:string[],osVersion:string|null,securityPatch:string|null,username:string|null}`. |
| `novaOS.events.on(name,cb)`, `novaOS.registry.watch(path,cb)` | Promise resolving to `off: () => Promise<void>`. `events.subscribe()` retains the raw response; `events.unsubscribe()` resolves `undefined`. |
| `novaOS.geolocation.getCurrentPosition(options?)` | `{coords:{latitude:number,longitude:number,altitude:number|null,accuracy:number,altitudeAccuracy:number|null,heading:number|null,speed:number|null},timestamp:number}`. |
| `novaOS.calendar.list()`, `novaOS.contacts.list()` | Event array `{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]` and contact array `{id:string,name:string,email:string,phone:string,notes:string}[]`; malformed or missing host arrays normalize to `[]`. |
| `novaOS.calendar.save(event)`, `novaOS.contacts.save(contact)` | The saved event/contact record directly, extracted from raw `event`/`contact`. |
| `novaOS.calendar.remove(id)`, `novaOS.contacts.remove(id)` | Boolean `removed`, extracted from the raw response. |
| `novaOS.background.stayAlive(enabled?)` | `{enabled:boolean}`. `wakeDone()` resolves `undefined`. |
| `novaOS.permissions.request(permission, reason?)` | Boolean `granted`; `checkRateLimited()` retains the raw response; `query(permission)` resolves `'granted'|'denied'|'prompt'` (the raw `state` string, `'prompt'` when the host answer is missing). |
| `novaOS.registry.get(path)` | `JsonValue` directly, or `undefined` if absent; `stat/list/set/remove/export/import` retain the raw response. |
| `novaOS.auth.verify(reason?)` | Boolean `verified`; a dismissed dialog resolves `false` (the raw channel reports `{cancelled:true}`). |
| `novaOS.display.getAll()` | Display record array `{id:string,index:number,x:number,y:number,width:number,height:number,scaleFactor:number,isPrimary:boolean,workArea:{x:number,y:number,width:number,height:number}}[]`; malformed or missing host arrays normalize to `[]`. |
| `novaOS.media.getDisplayMedia()`, `novaOS.media.getSystemAudio()` | Browser `MediaStream` for the user-picked source, or `{cancelled:true}`; not an IPC response. |
| `novaOS.geolocation.watchPosition(cb, options?)` | `{watchId:string,intervalMs:number,clearWatch:()=>Promise<void>}`; the callback receives every `{watchId,position:{coords,timestamp}}` push. |
| `novaOS.fs.listHandles()` | `{handleId:string,id:string,purpose:string|null,retainedAt:string}[]`; malformed or missing host arrays normalize to `[]`. |
| `novaOS.fs.trash.list()` | Trash item array `{id:string,name:string,type:'file'\|'folder',mimeType:string,size:number,parentId:string|null}[]`; malformed or missing host arrays normalize to `[]`. |
| `nova.app.onProtocol(cb)`, `novaOS.app.onProtocol(cb)` | `off: () => void`; callbacks receive `{scheme:string,url:string}`. |
| `novaOS.tray.onAction(cb)`, `novaOS.shortcuts.onTriggered(cb)`, `novaOS.widgets.onAction(cb)`, `novaOS.geolocation.onGeofence(cb)`, `novaOS.background.onTaskStopped(cb)`, `novaOS.autofill.onQuery(cb)` | `off: () => void`; callback payloads are documented in §6. |

Methods not listed in this table are raw-response passthroughs. A method that
returns a callback handle or local value without calling IPC is explicitly
identified above; raw response schemas and callback payloads are documented in
the relevant facade entry or §5–§6.

Every successful response that passes through the guest bridge is merged as
`{...result, result, type}`: the handler's result fields are spread onto the
top level, `result` holds the unmodified result object, and `type` is the
response channel name (`'<channel>:response'`). The §5 shapes list the
handler's result fields; the bridge-added `result` and `type` keys are present
on every raw `nova.ipc` resolution and on facade methods that return the raw
response. The facade projections listed above strip them. When a provider
returns a primitive, the primitive appears under `result` (and, for strings,
also as indexed top-level properties from the object spread); when it returns
an object, its fields are also spread onto the top level.

### 2.9 Payload keys and extra-key behavior

The payload shown for a `nova.ipc(channel, payload)` call is the complete
top-level payload object. Paths such as `payload.options.timeout` identify
nested fields explicitly; a facade argument name does not imply a same-named
wrapper in the raw payload. The `Payload` column in §5 lists the keys the
handler reads. For all channels and facade methods in §§3–5, unlisted
top-level keys are ignored by the handler and are not forwarded, unless a
specific exception below says otherwise. Unknown keys are not automatically
rejected with `INVALID_ARGS`; that error is emitted only under the validation
conditions stated for the method/channel. Nested objects can have stricter
rules than their containing payload.

An optional property omitted by the caller is `undefined` at the handler;
the stated default or fallback applies only where the contract names one.
Numbers are JavaScript `number` values, strings are UTF-16 JavaScript strings
unless a limit explicitly says UTF-8 bytes, and time values use the unit
explicitly named (epoch milliseconds where stated). A clamp, coercion,
ignored value, or validation error is listed per field in §5; there is no
implicit range or unit conversion.

| Method/channel | Exact payload mapping and key behavior |
|---|---|
| `novaOS.geolocation.getCurrentPosition(options)` / `nova:device:geolocation` | The facade sends `{options: options || {}}`; the raw handler reads only top-level `payload.options`, then reads `timeout`, `enableHighAccuracy`, and `maximumAge` inside it. Top-level `{timeout: ...}` is not an alias and is ignored. `options` must be a non-array object; `timeout` if present must be a finite non-negative JavaScript `number` in milliseconds (omitted defaults to 30000 ms, fractions round up, maximum 30000 ms, zero returns `TIMEOUT` with `Geolocation request timed out`), and `enableHighAccuracy` if present must be a boolean. `maximumAge` is an optional number in milliseconds, but it is accepted without validation and not applied; unknown option keys are ignored. |
| `nova.appearance.set(appearance)` / `nova:appearance:set` | The facade sends an object with nested `appearance`; the raw handler reads `payload.appearance` only. `appearance` must be a non-empty object. Its optional fields are `theme:string` (one of the seven documented theme ids), `accentColor:string|null` (`#rrggbb` or null), and `highContrast`, `reduceMotion`, `transparentSurfaces:boolean`, plus `novaStyle:string` (`default` or `flat`); omitted fields are unchanged. Unknown keys inside `appearance` return `INVALID_ARGS`; extra keys beside `appearance` are ignored. |
| `nova.calendar.save(event)` / `nova:calendar:write` | The facade sends top-level `{event: object}`; only `payload.event` is read. Required `title:string` must remain non-empty after trimming; required `date:string` must match `YYYY-MM-DD` (the handler checks this shape, not calendar validity). Optional `id:string` is used only when non-empty, otherwise an id is generated; `timeStart`, `timeEnd`, and `desc` accept strings and otherwise default to `''`; `color:string` is retained only from the documented color list, otherwise defaults to `#58a6ff`. No field is length-clamped. Unknown event keys are stripped; extra keys beside `event` are ignored. |
| `nova.contacts.save(contact)` / `nova:contacts:write` | The facade sends top-level `{contact: object}`; only `payload.contact` is read. Required `name:string` must remain non-empty after trimming. Optional `id:string` is used only when non-empty, otherwise an id is generated; `email`, `phone`, and `notes` accept strings and otherwise default to `''`. No field is length-clamped. Unknown contact keys are stripped; extra keys beside `contact` are ignored. |
| `nova.admin.auditQuery(filters)` / `nova:admin:audit` | The facade sends the filter object itself as the raw payload; there is no `filters` wrapper. The handler forwards only `userId`, `action`, `resource`, `ipAddress`, `success`, `startDate`, `endDate`, `level`, `limit`, and `offset` as query parameters, stringifying non-null values. Other keys are ignored. |
| `nova.admin.systemSet(settings)` / `novaOS.admin.systemSet(settings)` / `nova:admin:system` | The set facade sends `{action:'set',settings}`; the handler reads `payload.settings` and forwards that nested object as the backend request body. The get facade sends `{action:'get'}`. Other top-level keys are ignored. The backend, not this IPC handler, validates setting names and values. |
| `nova.apps.install(pkg)` / `nova:app:install` | The facade sends `{package: object}`; the raw handler reads `payload.package`. Extra keys beside `package` are ignored. The package itself must be a non-null object. `manifest.id`, `manifest.name`, and `manifest.version` must be truthy (the IPC handler does not require specific JS types); `manifest.entry` and `files[manifest.entry]` must be strings. Every own `files` value is scanned and must be a string. `integrity` must be truthy and pass verification; trust/signature validation is also required. Extra package-level keys are ignored; extra manifest keys are spread into the registered app record; all file-map entries are retained subject to scanning and verification. See §5.9 for errors. |
| `nova.apps.openDefaultAppsSettings(category)` / `nova:app:openDefaultAppsSettings` | The facade sends `{category: category || null}`; the handler reads top-level `payload.category` only when it is a string. There is no `options` wrapper. An unrecognized category is passed only as a Settings UI highlight hint and ignored there, not rejected; other keys are ignored. |
| `nova.apps.requestDefault(category)` / `nova:app:requestDefault` | The facade sends `{category}` unchanged; the handler accepts only a known category supported by the calling app. The OS asks the user to confirm; apps cannot set another app as the default. |
| `nova.mail.connect(account)` / `nova:mail:session` | The facade sends `{action:'connect',account: account || {}}`; account fields are nested under `payload.account`. The handler consumes `type`, `host`, `user`, `pass`, `port`, and `ssl`; other account and top-level keys are ignored. Required credentials must be truthy and are stringified before forwarding; `port` is forwarded unchanged; omitted `ssl` defaults to `true`, and a falsy supplied `ssl` returns `INVALID_ARGS`. |
| `nova.mail.send(msg)` / `nova:mail:send` | The facade sends `msg || {}` directly as the raw payload; `to`, `cc`, `bcc`, `subject`, `text`, `html`, `smtpHost`, and `smtpPort` are top-level, not nested under `msg`. The handler forwards only those fields (mapping `smtpHost` to backend `host` and `smtpPort` to `port`); other keys are ignored. |
| `nova.share(data)` / `novaOS.app.share(data)` / `nova:share` | The facade sends the data object itself as the payload; `text`, `url`, `fileId`, and `title` are top-level, not nested under `data`. `text` defaults to `''`; `title` defaults to the app name (or `Share`) and is truncated to 120 characters. The handler retains only these share fields; extra keys are dropped. |
| `novaOS.media.query(options)` / `nova:media:query` | The facade passes `options || {}` as the raw payload; `type`, `offset`, and `limit` are top-level, not nested under `options`. Other keys are ignored. |
| `novaOS.dialog.pickOpen(options)` / `novaOS.dialog.pickSave(options)` | The facade shallow-copies the options object, removes only `style`, and sends the remaining keys at the payload top level. Deprecated `style:'system'` selects the legacy `nova:dialog:*` file picker; omit `style` to use `nova:sysdialog:*`. The selected handler consumes its documented fields; unknown keys are ignored. The `partition` option has no effect. |
| `nova.data.restore(envelope, options)` / `novaOS.data.restore(envelope, options)` / `nova:data:restore` | The facade sends top-level `{envelope, ...options}` (the options copy can override the `envelope` key); `clearFirst` is top-level. There is no nested `options` property. Other keys are ignored. |
| `nova:nested-webview` | The request is a flat action payload; only action-specific fields listed in §5.29 are read. The `partition` element attribute is copied into the create request but the host does not apply or forward it. Attempts to set/remove `partition` after creation return `PERMISSION_DENIED`. Unknown action-specific keys are ignored unless that action validates an allowlist (for example, unsupported appearance keys return `INVALID_ARGS`; nested-view command names are allowlisted). |
| `nova.ipc.call` / `nova:ipc:invoke`, `nova.ipc.broadcast` / `nova:ipc:broadcast` | `data` is a top-level payload field whose JSON value is delivered to the provider/subscribers after the documented serialization and byte-budget checks. Object keys inside `data` are user data and are preserved; other top-level payload keys are ignored. |
| `novaOS.settings.set(key,value)` / `nova:settings:set`, `nova.wallpaper.set(key,value)` / `nova:wallpaper:set` | `key` and `value` are top-level payload fields; `value` is passed to the settings service as the setting value. The handler does not forward unrelated payload keys. Wallpaper values have the per-key type checks and policy behavior in §5.18. |
| `novaOS.registry.set(path,value,type)` / `nova:reg:set`, `novaOS.registry.import(path,data)` / `nova:reg:import` | `value` and `data` are top-level JSON values, not wrapper objects; their nested JSON keys are registry data and are preserved subject to the registry schema/depth/size/ACL checks. Other payload keys are ignored. |
| `novaOS.push.register()` / `nova:push:register` | The facade sends `{}`. The raw handler does not read any payload fields; caller-supplied keys, including `token`, are ignored. A valid existing token is reused from host-owned state; otherwise the host generates one. |
| `novaOS.geolocation.watchPosition(cb, options?)` / `nova:device:geolocation:watch` | The facade sends `{options: options || {}}`; the raw handler reads only top-level `payload.options`, then reads `intervalMs` and `enableHighAccuracy` inside it. Top-level `intervalMs` is not an alias and is ignored. `intervalMs` must be a finite number (clamped to 1000–60000 ms, default 5000); `enableHighAccuracy` must be a boolean. Unknown option keys are ignored. |
| `novaOS.tray.create(options)` / `nova:tray:create` | The facade passes the options object itself as the raw payload; `tooltip`, `icon`, and `menu` are top-level, not nested. The menu is an array of at most 32 `{id, label}` objects; unknown keys inside menu items are ignored. |
| `novaOS.shortcuts.registerGlobal(accelerator)` / `nova:shortcuts:register` | The facade sends `{accelerator: accelerator}`; the raw handler reads only `payload.accelerator` (a string like `'Ctrl+Alt+P'`). Modifier-only combos and reserved OS keys are rejected with `INVALID_ARGS` before normalization; the normalized form (sorted modifiers + exactly one key) is what `onTriggered` delivers back. |
| `novaOS.window.create(options)` / `nova:window:create` | The facade sends `{options: options || {}}`; the raw handler reads only `payload.options` and keeps solely the finite `width`, `height`, `x`, `y` numbers, boolean `fullscreen`, and `title` (≤ 200 chars) from it. Other keys — including `url`, `fileIntent`, or `protocolIntent` — are ignored: a secondary window runs the app's own entry, never a script-supplied target. |
| `novaOS.autofill.registerProvider(types)` / `nova:autofill:registerProvider` | The facade sends `{types: types}`; the raw handler reads only `payload.types` — a non-empty array whose entries must each be one of `password`, `passkey`, `card`, `address`. Unknown top-level keys are ignored. |

These mappings do not change the field-level validation in §5. In particular,
`maximumAge` is known to browsers but unapplied by the Linux geolocation
provider; `category` is a non-validating Settings UI hint; nested webview
`partition` is ignored; and the `appearance` object rejects unsupported
properties rather than silently dropping them.

### 2.10 Choosing between overlapping APIs

| Need | Prefer | Choose the alternative when |
|---|---|---|
| Structured app values | `novaOS.storage` | Use `novaOS.fs.appdata` for files, directories, or binary content; `novaOS.registry` when you specifically need typed hierarchical values under Registry scope/ACL rules; `novaOS.secrets` for small sensitive strings. Secrets are encrypted at rest when persisted, excluded from export/backup, and limited to 64 keys and 8 KiB per value. The raw `nova:secrets:set` response can report `persisted:false` (session-only); the v2 facade resolves `undefined`, so use the raw channel if the persistence result matters. |
| Let the user choose a file | `novaOS.dialog.pickOpen/pickSave` | `nova.files.open/save` are the v1 scoped-picker APIs and retain their legacy return shapes. `nova:download` is for bytes the app already has: it decodes `base64Data` and writes it through a save dialog; it is not a file picker. |
| Show a notification | `novaOS.notifications.show` for a simple one-off | Use `notifications.post` when the app needs a declared channel, tag-based in-place updates, actions, or progress. A post needs an existing channel: declare it in the manifest or await `createChannel` first. Recreating a channel returns `created:false`; its name/description can update, but its importance stays as originally created. |
| Change appearance | `nova.appearance.set` for the public appearance subset | `novaOS.settings.set` is for its writable settings allowlist and normally requires `system:settings`. Wallpaper-only `nova.wallpaper.set` is a v1 alias; it has no permission gate, but system policy can still reject it. |
| Run work later or after close | `novaOS.alarms` for scheduled moments delivered to a live app | Alarms do not start a closed app. Use `novaOS.background.onWake` / `wakeDone()` or an NXF background unit for scheduler-started work; `stayAlive()` only keeps the current live session after close and needs `system:background:live`; `system:autostart` is user-controlled in App Manager. NXF `units` declare entry points and per-unit permission ceilings; they do not themselves schedule or keep a process alive. |
| List OS accounts | Raw `nova:admin:users` with `action:'accounts.list'` | `nova.admin.usersList()` is the legacy active-session list, not an account list. The account action requires `admin:users`, machine admin mode, and an admin-role session, and returns account records under `data.users`. |

### 2.11 Ordering, teardown, and visible UI effects

Respect these ordering and lifecycle boundaries:

- Register `alarms.onAlarm`, `share.onInbound`, and `push.onMessage`
  synchronously during startup, before awaiting unrelated initialization.
  The host sends the `nova:ready` response and then flushes queued events;
  listeners installed after an `await` can miss that flush.
- A provider must finish `nova.ipc.provide(endpoint, handler)` registration
  before another app calls that endpoint. Do not treat IPC requests as a
  durable queue for a provider that is not running.
- Create a notification channel before posting to it, unless the channel is
  already declared in the manifest. Await channel creation before the first
  post.
- Repeated `push.register()` calls reuse the install's stable token. Push
  delivery is at-least-once; deduplicate messages by their `id`.
- If either the source or target sandbox closes before an app-to-app IPC call
  completes, it rejects with `REMOTE_ERROR` (`An app sandbox closed before
  the IPC request completed`). Teardown also closes the sandbox's sockets and
  discards its picked-file grants. A picked-file `id` is not a durable token:
  reopen or re-pick after relaunch. Do not assume a fetch result will be
  delivered after teardown or that a request already sent to a server was
  rolled back.

OS-facing methods are best-effort: a missing window-manager/window state can
leave the host UI unchanged even when a window-control call resolves
successfully. `window.setTitle()` changes the OS title bar, not
`document.title`; a frameless window has no title bar to show it. `resize()`
changes the host window and unmaximizes it. `minimize()`, `maximize()`, and
`close()` operate on the OS window; close normally destroys the sandbox, but
the current session remains alive only after both a `system:background:live`
grant and a prior `stayAlive()` opt-in. `badge.set()` updates the taskbar
badge for a live app and is cleared when its sandbox is destroyed.
`wallpaper.set()` can be blocked by the `prohibitWallpaperChange` system
policy. `app.share()` explicitly opens the OS share sheet and resolves with
the user's selected action or a cancellation result. None of these methods
changes a browser page's own title or geometry.

### 2.12 Validation, clamping, and native-failure boundaries

The facade and raw IPC contracts distinguish host validation from browser
native behavior:

| Behavior | Contract |
|---|---|
| Strict `INVALID_ARGS` | A named required field or allowlisted value is missing or invalid; the API lists the exact condition in its §5 row |
| Clamped or floored | The API names the unit and range and does not silently imply a larger range; for example window/title lengths, progress values, badge counts, and alarm periods |
| Silent fallback or normalization | Only where a table names the fallback, such as missing locale fields, absent alarm arrays, or a missing notification channel default |
| Native Chromium/NW.js failure | DOM exceptions and browser WebSocket/fetch events are forwarded by the relevant native surface, not translated into NovaByte error codes unless §3 or §5 says they are |
| NovaByte host error | Rejects with an `Error` carrying `code` and `message` for a documented host failure; handle `PERMISSION_DENIED`, `INVALID_ARGS`, `NOT_FOUND`, `UNAVAILABLE`, `RATE_LIMITED`, and feature-specific codes separately |

Units are not interchangeable: use epoch milliseconds only where a field says
milliseconds, seconds/minutes where a rate or period explicitly says them,
UTF-8 bytes where the contract names bytes, and JavaScript characters where it
names characters. Base64 is transport encoding for binary IPC payloads or data
URLs; it is not an implicit text encoding for ordinary string fields.

Incidental development-host behavior must not become an app requirement.
Browser-native errors are marked separately from NovaByte host errors;
the NovaByte Linux/NW.js runtime is the supported app contract.

---

## 3. `window.nova` v1 facade — method reference

`window.nova` is the supported v1 facade. `window.novaOS` is the newer v2
facade; use v2 when it provides the feature you need. Both expose documented
methods that return promises unless a method is specifically described
otherwise. The return-value and error details below apply to the documented
facades and channels.
Features without a v1 equivalent are marked in their sections.

### 3.0 Quick index

| Key | Members | Section |
|---|---|---|
| `ipc` | `ipc`, `provide`, `call`, `broadcast`, `onBroadcast` | §3.1 |
| `files` | `open`, `save` | §3.4 |
| `share` | `share(data)` | §5.8 |
| `data` | `export`, `import`, `backup`, `restore` | §3.14 |
| `appearance` | `get`, `set`, `onChange` | §3.15 |
| `contextMenu` | `show`, `hide` | §3.16 |
| `overlay` | `show`, `hide`, `onEvent` | §3.16 |
| `app` | `getInfo`, `launch`, `getLaunchOptions`, `onLaunch`, `onStateChange`, `onProtocol` | §3.2 |
| `home` | `openDefaultAppsSettings`, `apps.list`, `apps.launch` | §3.17 |
| `wallpaper` | `set` | §3.18 |
| `vpn` | `registerProvider`, `removeProvider`, `getStatus` | §3.6 |
| `calendar` | `list`, `save`, `remove` | §3.19 |
| `contacts` | `list`, `save`, `remove` | §3.19 |
| `apps` | `list`, `launch`, `install`, `uninstall`, `requestDefault`, `openDefaultAppsSettings` | §3.20 |
| `admin` | `auditQuery`, `systemGet`, `systemSet`, `usersList`, `usersRevoke`, `appsList` | §3.21 |
| `mail` | 14 methods (§3.22) | §3.22 |
| `browser` | `createView`, `download` | §3.23 |
| `requestPermission` | function | §3.10 |
| `openUrl` | function | §3.6 |
| `openWith` | function | §5.8 |
| `onEvent` | function | §3.11 |
| `onBackgroundWake` | function | §3.12 |
| `backgroundWakeDone` | function | §3.12 |
| `stayAliveInBackground` | function | §3.12 |
| `websocket` | function | §3.6 |
| `getUserMedia` | function | §3.13 |

`nova.vpn.registerProvider(config)` stores a restricted WireGuard profile for the calling app; only the user can activate it from Settings → VPN. See [`permissions.md`](permissions.md#vpnprovider--risk-critical--category-network) for the `vpn:provider` consent and limits.

### 3.1 Core / raw bridge

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.ipc(type, payload)` | Raw channel call; timeout 60 s (10 min for interactive channels) | `UNKNOWN_API` for unregistered types; TypeError on timeout |
| `nova.ipc.provide(endpoint, handler)` | Register a `service:`/`provider:` endpoint; resolves `off` | Rejects TypeError (handler not fn / already registered); `PERMISSION_DENIED` (no `apps:communicate` or undeclared endpoint), `ALREADY_REGISTERED`; endpoint must be declared in `manifest.ipc.exports` |
| `nova.ipc.call(targetAppId, endpoint, data)` | Call another app's endpoint; resolves with the provider's object fields at the response top level and the original provider value in `response.result` (never nested as `response.result.result`); primitive and `null` values are in `response.result` | `RATE_LIMITED` 20/min; `PAYLOAD_TOO_LARGE` > 256 KB; `NOT_FOUND`, `UNAVAILABLE`, `REMOTE_ERROR`/timeout (§5) |
| `nova.ipc.broadcast(action, data)` | Fire-and-deliver to subscribed apps; resolves `{delivered}` | `RATE_LIMITED` `Max 20 app broadcasts per minute`; action must match `^[a-z0-9][a-z0-9._:-]{0,127}$` |
| `nova.ipc.onBroadcast(action, callback)` | Register broadcast listener; resolves `off`; last `off` unsubscribes | Rejects TypeError (callback not fn); action must be declared in `manifest.ipc.receives` else `PERMISSION_DENIED` |

### 3.2 App info / lifecycle

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.app.getInfo` | Raw `nova:ready` response: `{success:boolean,appId:string|null,permissions:string[],optionalPermissions:string[],osVersion:string|null,securityPatch:string|null,username:string|null}` (username is null unless system app) | none |
| `nova.app.launch(appId, options)` | Cross-app launch; resolves `{success:boolean,windowId:string|null}` | `system:app-launch` OR `system:apps`; **30/min**; `fileIntent`/`fileId`/`folderId` stripped from options (§5) |
| `nova.app.getLaunchOptions` | Deep JSON clone of `window.__NOVA_APP_OPTIONS__` | never rejects except JSON clone errors |
| `nova.app.onLaunch(cb)` | Registers launch listener; fires `cb({options, reason:'launch'})` on next microtask; returns `off` | **throws** TypeError if cb not fn |
| `nova.app.onStateChange(cb)` | `{visible:boolean,focused:boolean}` immediately + on `visibilitychange`/`focus`/`blur`; returns `off` | **throws** TypeError if cb not fn |
| `nova.app.onProtocol(cb)` | Custom-URL-protocol delivery: a launch carrying a `protocolIntent` (from `manifest.handles.protocols`) replays it to the first listener on a microtask, and live protocol opens arrive as `nova:app:protocol` pushes; returns `off`; callback receives `{scheme:string,url:string}` | **throws** TypeError if cb not fn; no permission (protocol routing is a selection declaration, not a grant) |

### 3.3 Storage / key-value

**No v1 surface.** Use `novaOS.storage.*` (§4.2).

### 3.4 Filesystem

**No general v1 filesystem surface:** v1 exposes only the file open/save pickers. It has no filesystem read, write, list, stat, watch, rename, move, mkdir, or media-query methods.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.files.open(options)` | Open a user-selected file (VFS or host path); resolves `{cancelled:false, file:{id,name,content,mimeType,size,path,encoding?}}`; cancel resolves `{cancelled:true}`; picked id gets scoped access | **Interactive (10-min timeout)**; `accept` ≤ 20 entries or ≤ 512-char string; content ≤ **10 MB**; VFS picks must be text; host-path binary content is base64 with `encoding:'base64'`; errors `INVALID_ARGS`, `UNSUPPORTED_TYPE`, `FILE_TOO_LARGE`, `PICKER_ERROR` (§5) |
| `nova.files.save(options)` | Save content to a user-chosen destination; resolves `{cancelled:false, file}` or `{cancelled:true}`; updates an existing file or creates one | **Interactive**; `content` must be a string ≤ 10 MB; errors `INVALID_ARGS`, `PICKER_ERROR`, `UNAVAILABLE` (§5) |

Scoped media reads, watch, rename, move, mkdir, and media queries are v2/raw only (§4.3, §4.4, §5).

### 3.5 Dialogs

**No standalone v1 dialog methods** — use `novaOS.dialog.pickOpen/pickSave` (§4.9). Omit `style` to use the current `nova:sysdialog:*` handlers; `style:'system'` and its underlying `nova:dialog:*` file-picker routes are deprecated for new apps but remain available for compatibility. v1 `nova.files.*` uses its separate scoped-picker routes. Raw channels are documented in §5.

### 3.6 Networking

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.openUrl(url)` | Open a credential-free HTTP(S) URL in the OS default browser; resolves `{success:true,windowId:string}` | No permission (consent = browser window); `INVALID_ARGS` for non-http(s) or credentialed URLs; `UNAVAILABLE` (§5) |
| `nova.websocket(url, protocols)` | Open a host-owned socket; resolves a handle `{wsId, readyState, onMessage(cb), onError(cb), onClose(cb), send(data), close(code, reason)}` | `net:websocket` (+ `net:internal` for private/first-party hosts); ws/wss only, no embedded credentials (`INVALID_ARGS` for invalid URL/protocol); 4 sockets/app, 1 MiB frames, 30 sends/s/app, 10 s open timeout. Incoming frame checks occur after Chromium delivers the frame. |
| `nova.vpn.registerProvider(config)` | Register this app's restricted WireGuard profile. | `vpn:provider`; config ≤16 KiB; only one active provider; IPv4 app-proxy traffic |
| `nova.vpn.removeProvider()` | Remove this app's registered profile. | `vpn:provider` |
| `nova.vpn.getStatus()` | `{registered:boolean, active:boolean}` for this app's profile. | `vpn:provider` |
| `fetch` / `XMLHttpRequest` / `WebSocket` / `navigator.sendBeacon` | Network APIs are mediated by OS permissions and checked per destination. Requests to the app's own hosted content may use native fetch. | `net:internal` or `net:external` as appropriate; 15-second fetch timeout; 8 MiB response limit; 16 MiB default request-body limit; synchronous XHR is unsupported |

Network requests support GET, POST, PUT, PATCH, DELETE, HEAD, and OPTIONS. Synchronous XHR is rejected. `sendBeacon` reports whether the request was queued, not whether the server received it.

For a connection-refused request, Chromium `fetch` rejects with `{name:"TypeError",message:"Failed to fetch"}`. A refused `WebSocket` emits an `error` event whose constructor is `Event`, with `message:null` and `readyState:3`, then a `close` event `{code:1006,reason:"",wasClean:false,readyState:3}`. These are Chromium-native outcomes, not NovaByte error codes.

### 3.7 Notifications

**No v1 surface.** Use `novaOS.notifications.*` (§4.6) or the documented channels in §5.17.

### 3.8 Clipboard

**No v1 surface.** Use `novaOS.clipboard.readText/writeText` (§4.5).

### 3.9 Window controls

**No v1 surface.** Use `novaOS.window.*` (§4.8). (`nova.app.launch` is the only window-adjacent v1 call.)

### 3.10 Permissions

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.requestPermission(permission, reason?)` | Shows the OS permission dialog; resolves raw `{granted:boolean}` | Prompt rate limit: **3 per 60 s burst**, cooldown 5 s → 15 min backoff (§7); permanent by default (`permanent !== false`) |

### 3.11 Events (OS → app)

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.onEvent(eventName, callback)` | Stacks listeners per name over **one** host subscription; the returned Promise resolves `{success, subscribed}` for 2nd+ listeners (no host call) | Returns a **Promise that can reject unhandled** if the host refuses (`PERMISSION_DENIED`, `INVALID_ARGS` not-in-allowlist, `ALREADY_SUBSCRIBED` from another surface); no `off` — use `novaOS.events.on` if you need teardown |

Subscribable names and their gates: see §6.2 and §5 (events row).

### 3.12 Background wake / stay-alive

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.onBackgroundWake(callback)` | Registers a Tier-1 wake handler; receives `{wokeAt, deadlineMs}`; **returns `undefined`** (no Promise, no `off`, no callback validation) | fires only in scheduler-started sandboxes; 10 s deadline then teardown |
| `nova.backgroundWakeDone` | Signal early wake completion; resolves raw `{success:boolean}` | no permission (scheduler pre-verified `system:background`) |
| `nova.stayAliveInBackground(enabled?)` | Tier-2 opt-in for this session (`enabled !== false`, default true); resolves raw `{success:boolean,enabled:boolean}` | `system:background:live`; session-only, never persisted — re-opt-in every launch |

### 3.13 getUserMedia (camera / microphone)

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.getUserMedia(constraints)` | App-level grant check first, then the **real** `navigator.mediaDevices.getUserMedia(constraints)` in the guest document; resolves a `MediaStream` | Rejects `TypeError` with message `getUserMedia requires at least one of video/audio in constraints` if neither video nor audio is requested; rejects `PERMISSION_DENIED` if the needed device grant is missing; after the app-level grant, Chromium `DOMException` name/message from the real media request are forwarded unchanged; the browser-level `permissionrequest` gate runs separately (media branch = camera OR microphone, ANY-of) |

The permission check is separate from the media stream, which is returned directly to the app.

The native `navigator.mediaDevices.getUserMedia` rejects empty constraints with `{name:"TypeError",message:"Failed to execute 'getUserMedia' on 'MediaDevices': At least one of audio and video must be requested",code:null}`. When no camera device is available, `{video:true}` rejects with `{name:"NotFoundError",message:"Requested device not found",code:8}`. These native messages are distinct from the facade's synchronous input validation above; device availability can change the camera-request result.

### 3.14 Data portability

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.data.export(options)` | Raw `{success:boolean,envelope:DataEnvelope}` — checksummed export envelope for `{keys:string[]}` (≤ 1000) or `{prefix:string}` | `data:export`; `INVALID_ARGS` if no selector |
| `nova.data.import(envelope)` | Raw `{success:boolean,importedKeys:number,failedKeys:{key:string,reason:string}[]}` — merges keys and never deletes absent keys | `data:export`; `POLICY_BLOCKED` for another app's envelope; `INVALID_ARGS` on checksum/kind mismatch |
| `nova.data.backup` | `{success, envelope}` — full own-namespace snapshot | `data:backup` |
| `nova.data.restore(envelope, options?)` | Raw `{success:boolean,restoredKeys:number,cleared:boolean,failedKeys:{key:string,reason:string}[]}`; `options.clearFirst === true` wipes own namespace first | `data:backup`; per-key over-cap failures are listed in `failedKeys` |

Envelope shape: `DataEnvelope` as defined in §2.8. `counts.bytes` is the UTF-8 byte count of the serialized keys and values; `checksum` is a SHA-256 hex digest over the key-sorted serialized storage entries. Envelopes can only be imported by the app that created them.

### 3.15 Appearance

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.appearance.get` | `{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}` | no permission |
| `nova.appearance.set(appearance)` | Set allowlisted fields | **10/min**; `INVALID_ARGS` (bad field/value); `POLICY_BLOCKED` |
| `nova.appearance.onChange(cb)` | Registers change listener; fires immediately with current appearance; resolves `off`; last `off` → `nova:appearance:unsubscribe` | Rejects TypeError (not fn / already subscribed); one subscription per sandbox (`ALREADY_SUBSCRIBED` at host) |

### 3.16 Context menu / overlay (host-rendered UI)

Both require the nested-webview manifest opt-in and a live `sandbox:nested-webview` grant.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.contextMenu.show(x, y, items)` | Host-rendered menu at host-screen coords (unclamped); resolves `{cancelled, index}` | **Interactive**; 1–100 items; label ≤ 120, icon ≤ 64, shortcut ≤ 32; `INVALID_ARGS`, `UNAVAILABLE` |
| `nova.contextMenu.hide` | Close any open menu | `{success, wasOpen}` |
| `nova.overlay.show(options)` | Host-rendered overlay iframe (`allow-same-origin` only, scripts blocked, DOMPurify-sanitized); resolves `{success, overlayId}` | html ≤ 100 000 chars, css ≤ 50 000; render timeout 15 s; `INVALID_ARGS`, `SANITIZE_FAILED`, `RENDER_FAILED`, `CANCELLED` |
| `nova.overlay.hide` | Close overlay | `{success, wasOpen}` |
| `nova.overlay.onEvent(cb)` | Register overlay interaction listener; returns `off` | **throws** TypeError if cb not fn; events only for `click/input/change/submit/keydown` on `[data-nova-action]`/`[data-nova-field]` (action/field ≤ 100, value ≤ 4096, key ≤ 64) |

### 3.17 Home surface (default Home app only)

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.home.openDefaultAppsSettings` | Open Settings → Default Apps (highlights `home`) | caller must be the currently selected Home app; **12/min** |
| `nova.home.apps.list` | Raw `{success:boolean,apps:{id:string,name:string,version:string,iconUrl:string|null,description:string,categories:string[],system:boolean}[],fullAccess:boolean}` — without `system:apps` only Settings and App Manager are listed | Home-caller check |
| `nova.home.apps.launch(appId)` | Launch from Home (no options passed) | Home-caller; Settings/AppManager always launchable, other targets need `system:app-launch`; **30/min** |

### 3.18 Wallpaper

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.wallpaper.set(key, value)` | `key` must be `wallpaperId` (preset id, or null/'' to clear) or `customWallpaper` (image URL/data URL string, or null/'' to clear) | No permission (documented exemption); `INVALID_ARGS`; `POLICY_BLOCKED` if `prohibitWallpaperChange` |

### 3.19 Calendar / contacts (shared OS stores)

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.calendar.list` | Raw `{success:boolean,events:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]}` in the **shared** store | `calendar:read` |
| `nova.calendar.save(event)` | Raw `{success:boolean,event:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}}`; upsert by id, assigned host-side on create | `calendar:write`; `INVALID_EVENT` |
| `nova.calendar.remove(id)` | Raw `{success:boolean,removed:boolean}` | `calendar:delete`; `INVALID_ID` |
| `nova.contacts.list` | Raw `{success:boolean,contacts:{id:string,name:string,email:string,phone:string,notes:string}[]}` in the shared store | `contacts:read` |
| `nova.contacts.save(contact)` | Raw `{success:boolean,contact:{id:string,name:string,email:string,phone:string,notes:string}}`; upsert by id | `contacts:write`; `INVALID_CONTACT` |
| `nova.contacts.remove(id)` | Raw `{success:boolean,removed:boolean}` | `contacts:delete`; `INVALID_ID` |

### 3.20 App management

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.apps.list` | Raw `{success:boolean,apps:{id:string,name:string,version:string,icon:string|null,iconUrl:string|null,description:string,categories:string[],verified:boolean,system:boolean,signer:string|null,manifest?:{system:boolean},source:string,builtin:boolean,devOnly:boolean}[]}`; app manifest is reduced to `{system:boolean}` | `system:apps` |
| `nova.apps.launch(appId, options)` | Duplicate of `nova.app.launch` | see §3.2 |
| `nova.apps.install(pkg)` | Install a **parsed package object** `{manifest, files, signature, integrity}`; unattended path fails closed | `system:apps`; `INVALID_PACKAGE`, `MALICIOUS_PACKAGE`, `SCANNER_UNAVAILABLE`, `SCAN_FAILED`, `UNVERIFIED`, `TAMPERED`, `UNTRUSTED`, `ALREADY_INSTALLED` (§5) |
| `nova.apps.uninstall(appId)` | Uninstall with full state cleanup | `system:apps`; cannot self-uninstall; `NOT_UNINSTALLABLE` for built-ins |
| `nova.apps.requestDefault(category)` | Ask the user to make this app the default for one supported category | No permission; OS confirmation; **12/min** |
| `nova.apps.openDefaultAppsSettings(category?)` | Deep-link Settings → Default Apps; `category` is a UI highlight hint only | `system:apps`; **12/min** |

### 3.21 Admin

All `admin:*` channels carry a **dual gate**: the per-app permission AND the machine's local admin mode flag (set in Settings). Granting the permission does not itself enable admin mode.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.admin.auditQuery(filters)` | Raw audit response with typed logs, pagination, and statistics; exact shape in §5.28 | `admin:audit` + administrative eligibility |
| `nova.admin.systemGet` | Raw `{success:boolean,settings:{passwordMinLength:number,passwordRequireUppercase:boolean,passwordRequireLowercase:boolean,passwordRequireNumbers:boolean,passwordRequireSpecial:boolean,maxLoginAttempts:number,lockoutDuration:number,sessionTimeout:number,maxConcurrentSessions:number,requireReauthForSensitive:boolean,enableIPBlocking:boolean,enableIPWhitelist:boolean,trustedProxies:string[],rateLimitEnabled:boolean,rateLimitWindow:number,rateLimitMax:number,auditRetentionDays:number,auditLogApiCalls:boolean,auditLogDataAccess:boolean,enableSuspiciousDetection:boolean,csrfEnabled:boolean,tfaRequired:boolean,tfaMethods:string[],_meta?:{editable:string[]}}}` | `admin:system` + admin mode |
| `nova.admin.systemSet(settings)` | Raw `{success:boolean,updated:string[]}` | `INVALID_ARGS` if settings object missing |
| `nova.admin.usersList` | Raw legacy sessions list; account action records and full nested shapes are in §5.28 | `admin:users` + admin **role** session |
| `nova.admin.usersRevoke(sessionId)` | Raw `{success:true,revoked:true}` | `INVALID_ARGS` without sessionId |
| `nova.admin.appsList` | Raw app permission audit; exact app fields in §5.28 | `admin:apps` + admin mode |

### 3.22 Mail (reuses the host Email app session)

Mail APIs require an account connected in the Email app; otherwise calls fail with `UNAVAILABLE`.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.mail.connect(account)` | `{success:true,action:'connect',data:{ok:true,type:string,user:string,host:string,folders:{path:string,name:string}[]}}`; input `{type:string,host:string,user:string,pass:string,port?:number|string,ssl?:boolean}`; `ssl` forced true | `mail:write`; `INVALID_ARGS` |
| `nova.mail.disconnect` | `{success:true,action:'disconnect',data:{ok:true}}` | `mail:write` |
| `nova.mail.restore` | `{success:true,action:'restore',data:{ok:true,restored:true,type:string,host:string,user:string}|{ok:true,restored:false}}` | `mail:write` |
| `nova.mail.account` | Raw account response in §5.27 | `mail:read` |
| `nova.mail.folders` | Raw `{success:true,action:'folders',data:{folders:{path:string,name:string}[]}}` | `mail:read` |
| `nova.mail.messages(opts)` | Raw paged-message response in §5.27 (`folder` defaults to `INBOX`) | `mail:read` |
| `nova.mail.message(uid, folder?)` | Raw single-message response in §5.27 | `INVALID_ARGS` without uid |
| `nova.mail.search(query, folder?)` | Raw search response in §5.27 | `INVALID_ARGS` without query |
| `nova.mail.preview(html)` | Raw `{success:true,action:'preview',token:string}` | `mail:write`; `INVALID_ARGS` without html |
| `nova.mail.markRead(uids, folder?)` | Raw `{success:true,action:'batch',op:'read'}` | `INVALID_ARGS` without `uids:string[]` |
| `nova.mail.move(uids, dest, folder?)` | Raw `{success:true,action:'batch',op:'move'}` | `INVALID_ARGS` without dest |
| `nova.mail.send(msg)` | Raw `{success:true,messageId:string}`; input `{to:string,cc?:string,bcc?:string,subject?:string,text?:string,html?:string,smtpHost:string,smtpPort?:number}` | `mail:send`; `INVALID_ARGS` |
| `nova.mail.remove(uids, folder?)` | Raw `{success:true,deleted:number}` (delete is only reachable through `mail:delete`) | `mail:delete`; `INVALID_ARGS` |
| `nova.mail.openLink(url)` | Raw open result in §5.8 | hard-pinned to `com.nbosp.email` (system-signed) — other apps get `PERMISSION_DENIED` |

### 3.23 Browser view — `nova.browser.*` (nested-webview opt-in only)

The browser view API is enabled by the manifest opt-in
(`allowNestedWebview: true`, or the runtime's compatibility recognition of a
declared `sandbox:nested-webview` permission) and is usable only while the
app holds the live `sandbox:nested-webview` grant. Listing the permission
alone does not replace the live grant. New manifests should use
`allowNestedWebview: true` plus the permission declaration.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.browser.createView(options)` | Create a browser view in `options.container` and optionally open `options.url`; resolves a `NovaBrowserView`. Location/media requests from the guest are answered by the trusted host's site-origin modal after the app-level device grants described in [`permissions.md`](permissions.md#browser-and-webview-site-origin-prompts). | **throws** TypeError (no container Element); `pollingInterval` default 1000, must be 0 or 250–10000 ms else RangeError; requires the live `sandbox:nested-webview` grant |
| `nova.browser.download(options)` | Fetch `options.url`, convert blob → data URL, hand to the OS save dialog; filename defaults `download` | **throws** TypeError (no URL); non-2xx → Error `Download request failed with HTTP <status>`; then `nova:download` rules (§5) |

#### NovaBrowserView

`NovaBrowserView` extends `EventTarget`, so standard `addEventListener` and
`removeEventListener` are supported. `on(type, listener)` is a convenience
wrapper that registers through `addEventListener` and returns an unsubscribe
function. Use the standard methods for DOM-style code, or `on` when you want
the returned `off` function. Both receive `CustomEvent`s; read payloads from
`event.detail`.

| Event | `event.detail` |
|---|---|
| `navigation-start`, `navigation-redirect`, `navigation-commit`, `navigation-error`, `close`, `crash` | `{url:string,isTopLevel:boolean,reason:string,errorCode:number|null,errorDescription:string}` |
| `navigation-complete`, `state-change` | `{url:string,title:string,loading:boolean,canGoBack:boolean|null,canGoForward:boolean|null}` |
| `url-change` | `{url:string,previousUrl:string}` |
| `title-change` | `{title:string,previousTitle:string}` |
| `new-window` | `{url:string,disposition:number|'',width:number|null,height:number|null,window:{attach:(view:NovaBrowserView)=>void,discard:()=>void}|null}`; a host disposition of `0` normalizes to `''` |
| `download-request` | `{url:string}` |
| `annotation-export` | `{dataUrl:string}`; only image data URLs no longer than 2,000,000 characters are emitted |
| `contextmenu` | `{clientX:number,clientY:number,linkUrl:string,linkText:string,imageUrl:string,imageAlt:string,selectedText:string,pageUrl:string,pageTitle:string}` |
| `state-error` | `{error:Error}` |
| `destroy` | `{}` |

Methods:

| Method | Behavior |
|---|---|
| `refreshState` / `getState` | refresh the view state |
| `navigate(url)` | navigate to a URL |
| `back` / `forward` | move through the page history |
| `reload` / `stop` | reload / stop loading |
| `find(text, options)` / `stopFinding(action)` | find text on the page; `find` resolves to Chromium's callback result forwarded unchanged by the host, without normalizing its property names |
| `clearData` | clear the view's stored data |
| `setZoom(factor)` / `setZoomMode(mode)` | zoom controls |
| `setUserAgent(ua)` | user-agent override |
| `setOverlayActive(bool)` | show or hide the view overlay |
| `setAnnotationLayer(opts)` / `updateAnnotationLayer(opts)` / `setAnnotationActive(bool)` / `clearAnnotationLayer` / `undoAnnotationLayer` / `exportAnnotationLayer` | annotation layer family; export payloads validated to `data:image/` and ≤ 2 000 000 chars |
| `executeScript(code)` | run script in the nested guest |
| `on(type, listener)` | subscribe to the CustomEvents listed above |
| `destroy` | tear the view down (`destroy` event emitted) |

Navigation requires the matching `net:internal` or `net:external` permission for its destination and rejects URLs containing credentials.
`navigate(url)` rejects with `TypeError` for a missing or blank URL and with
`Error` if called after the view is destroyed. `executeScript(code)` rejects
with `TypeError` for a missing, blank, or non-string script. Errors from the
initial navigation are rethrown by `createView`; later navigation failures
are reported through `navigation-error`. Its `errorCode` and
`errorDescription` fields are Chromium-native values, not NovaByte error codes;
the raw `<webview>` reports a refused connection as `loadabort` with
`reason:"ERR_CONNECTION_REFUSED"` and `code:-102`. This is the raw Chromium
event, not the facade payload. The `NovaBrowserView` adapter copies `reason`
but reads `errorCode` (not raw `code`) and `errorDescription`; for this failure
its `navigation-error` detail has `errorCode:null` and
`errorDescription:""`.

The host handles browser permission requests for location and media outside
the guest renderer. The app must already hold `device:geolocation` for a
location prompt, or the matching device grant for the generic media prompt (`device:microphone` for audio, `device:camera` for video, both when the request did not come through the facade). Location is permitted only for HTTPS origins. The
user's site decision is cached for that guest and origin until the view is
destroyed; it does not grant app permissions or network access. Other
Chromium permission requests are denied. See
[`permissions.md`](permissions.md#browser-and-webview-site-origin-prompts)
and [`examples.md`](examples.md#site-permissions-inside-the-nested-view).

#### NovaNestedWebview — custom element `<nova-nested-webview>`

Use the documented `<nova-nested-webview>` element or `nova.browser.createView()` to create a nested view. Options and navigation are subject to the nested-webview and network permissions.

Element methods include: `getURL`, `navigate`, `executeScript`, `insertCSS`, `reload`, `back`, `forward`, `stop`, `canGoBack`, `canGoForward`, `find`, `stopFinding`, `setUserAgentOverride`, `setZoom`, `setZoomMode`, `clearData`, `setOverlayActive`, and the annotation command family. Removing the element destroys the view.

Apps without the nested-webview opt-in cannot create active nested views. Use the documented API and handle permission errors.
`NovaBrowserView` has no `setTitle` method; its `title` property is read from
the guest page. Setting `document.title` in the host app changes only that
document's title; it does not update the NovaByte app window's title bar. To
reflect a guest title in the title bar, call
`window.novaOS.window.setTitle(event.detail.title)` from a `title-change`
listener. The window title is capped at 200 characters; this is separate from
the view's `title` property.

The `<nova-nested-webview>` element dispatches plain `Event` objects. Read forwarded properties directly from the event; these events are not `CustomEvent`s and do not use `event.detail`. Every host event includes `proxyId:string` and `eventName:string`; other listed properties are copied only when present:

| `eventName` | Additional event properties |
|---|---|
| `loadstart`, `loadredirect`, `loadcommit`, `loadstop`, `contentload`, `loadabort`, `loaderror`, `close`, `crashed`, `exit`, `did-fail-load`, `enter-html-full-screen`, `leave-html-full-screen`, `unresponsive`, `responsive` | optional `url:string`, `isTopLevel:boolean`, `reason:string`, `errorCode:number`, `errorDescription:string`, `validatedURL:string`, `targetUrl:string`, `disposition:number`, `windowOpenDisposition:number`, `initialWidth:number`, `initialHeight:number`, `message:string`, `permission:string`, `request:{url:string}`, `popupId:string`; each event carries only the fields supplied by Chromium |
| `permissionrequest` | optional `permission:string`, `request:{url?:string,allow:function,deny:function}`; the element shim reconstructs `allow` and `deny` as no-op functions |
| `newwindow` | optional `targetUrl:string`, `windowOpenDisposition:number`, `initialWidth:number`, `initialHeight:number`, `popupId:string`; the element shim adds `window:{attach:function,discard:function}` |
| `navigation-blocked` | `url:string`, `reason:"Network permission required"` |
| `contextmenu` | `clientX:number`, `clientY:number`, `viewportWidth:number`, `viewportHeight:number`, `linkUrl:string`, `linkText:string`, `imageUrl:string`, `imageAlt:string`, `selectedText:string`, `pageUrl:string`, `pageTitle:string`; string values are at most 2,000 characters, while source `linkText` is at most 120 and source `selectedText` at most 500 |
| `annotation-export` | `dataUrl:string`, beginning `data:image/` and at most 2,000,000 characters |
| `consolemessage` | optional `message:string`; internal annotation-export and browser-context-menu marker messages are consumed and not dispatched |

The host event forwarder copies only the properties listed above; it does not
forward arbitrary Chromium event properties. In particular, Chromium's raw
`loadabort.code` is not forwarded by `<nova-nested-webview>`; use
`reason:string` for the network failure description.

`partition` is copied from element attributes into the create request but ignored by the host; attempts to set or remove it after creation are rejected with `PERMISSION_DENIED`. No nested-view event or method sets the app window title.

---

## 4. `window.novaOS` v2 facade — namespace reference

`window.novaOS` exposes the documented v2 namespaces. Use the method-specific return shapes below; methods reject with documented errors when a request fails.
The top-level facade is frozen and exposes `apiVersion: 2`; its capability
names report runtime surface availability, not permission grants.

Notable deliberate design points:

- `storage.get(missing)` resolves `null`; `settings.get(unset)` resolves `undefined`.
- Each method's return shape is listed in its namespace table; methods documented as resolving `undefined` do so on success, and host errors still reject.
- `novaOS` has **no** `appearance`, `fs.shared.write`, `dialog list`, `permissions list`, or `net.fetch` members — appearance and the raw fetch override stay v1/global (§3.15, §3.6).

### 4.0 Namespace quick index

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
`sandbox:same-origin`, and `sandbox:escape-popups`.
Each remains governed by the manifest opt-in and live-grant rules in
[`permissions.md`](permissions.md). The last one adds no API: it only changes
whether the app runs in an iframe or a webview.

### 4.1 `capabilities`

| Method | Channel | Returns |
|---|---|---|
| `capabilities.has(name)` | — | `boolean` — true iff the runtime ships the surface (`hasOwnProperty` and `=== true`). **Not** a permission check. |

Available capability names: `storage.v2`, `fs.v2`, `clipboard.v2`, `notifications.v2`, `window.v2`, `dialogs.v2`, `app.v2`, `data.v2`, `locale.v1`, `badge.v1`, `fsWatch.v1`, `alarms.v1`, `secrets.v1`, `shareTarget.v1`, `push.v1`, `settings.v2`, `ready.v2`, `events.v2`, `geolocation.v2`, `media.v2`, `calendar.v2`, `contacts.v2`, `mail.v2`, `admin.v2`, `background.v2`, `permissions.v2`, `net.v2`, `registry.v1`, `vpn.v1`, plus the NBOSP 3.1 host-service surfaces: `window.multi.v1`, `display.v1`, `auth.v1`, `protocolIntent.v1`, `tray.v1`, `shortcuts.v1`, `widgets.v1`, `screenCapture.v1`, `systemAudio.v1`, `persistHandles.v1`, `trash.v1`, `geofence.v1`, `bgTask.v1`, `autofill.v1`.

### 4.2 `storage` — per-app key-value store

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

### 4.3 `fs` — scoped filesystem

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

### 4.4 `media`

| Method | Returns | Errors / limits |
|---|---|---|
| `media.query(options)` | Raw `{files:{id:string,name:string,type:'image'\|'audio'\|'video',mimeType:string,size:number,created:number,modified:number,path:string}[]}` (the handler returns no `success` field) — indexed shared media metadata (read bytes with `fs.read` under per-file media grants) | `type` defaults to `'all'` and must be `all\|image\|audio\|video`; `offset` must be a non-negative safe integer and `limit` a positive safe integer capped at 500 (default 100) — invalid values are thrown by the media store and surface as `INTERNAL_ERROR` with the media-store message; needs `fs:metadata`, `fs:access`, or a matching media grant; `INVALID_ARGS`, `PERMISSION_DENIED`, `UNAVAILABLE` |
| `media.checkCamera` | `true` | rejects `PERMISSION_DENIED` without `device:camera` |
| `media.checkMicrophone` | `true` | rejects `PERMISSION_DENIED` without `device:microphone` |
| `media.getUserMedia(constraints)` | `MediaStream` | rejects TypeError (no video/audio); `PERMISSION_DENIED`; browser gate runs separately (ANY-of camera/mic) |
| `media.getDisplayMedia()` | `MediaStream` for the screen/window the user picked in the trusted host picker, or `{cancelled:true}` | `device:screen-capture`; `UNAVAILABLE` `Screen capture picker is unavailable` when `chrome.desktopCapture` is absent |
| `media.getSystemAudio()` | Audio-only `MediaStream` capturing the PulseAudio/PipeWire system loopback, or `{cancelled:true}` | `device:audio-loopback`; `UNAVAILABLE` `System audio loopback is unavailable` when no sound server responds |

The media facade exposes a single `query` method for enumerating supported shared media.

### 4.5 `clipboard`

| Method | Returns | Errors / limits |
|---|---|---|
| `clipboard.readText` | text, or `null` when nothing readable | `clipboard:read`; falls back to the host's last written value when the browser clipboard fails |
| `clipboard.writeText(text)` | `undefined` | `clipboard:write`; `text ?? ''` (0/false preserved); falls back to the host clipboard if Chromium denies clipboard access, then to `execCommand`; `CLIPBOARD_UNAVAILABLE` if all write paths fail; history capped at 30 |

### 4.6 `notifications`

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

### 4.7 `locale` / `badge` / `secrets`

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

### 4.8 `window`

| Method | Returns | Errors / limits |
|---|---|---|
| `window.close()` | `undefined` (best-effort, always success) | none |
| `window.minimize()` | `undefined` (best-effort, always success) | none |
| `window.maximize()` | `undefined` (best-effort, always success) | none |
| `window.setTitle(title)` | `undefined` | title stringified and capped at **200 chars** |
| `window.resize(width, height)` | `undefined` (unmaximizes) | Each dimension is parsed with base-10 `parseInt`; invalid or below 100 falls back to 800/600, with no upper bound |
| `window.getState` | `{id:string,x:number,y:number,width:number,height:number,maximized:boolean,minimized:boolean,fullscreen:boolean,alwaysOnTop:boolean}` | `NOT_FOUND` `Window not found` |
| `window.setFullscreen(fullscreen?, windowId?)` | `undefined` — toggles true edge-to-edge fullscreen (covering the OS taskbar/top bar); `false` restores the prior bounds; omitted `fullscreen` defaults to `true`; `windowId` defaults to the sandbox's own window | `INVALID_OPERATION` is never returned here (an unmaximized precondition applies only to `setPosition`); foreign `windowId` → `PERMISSION_DENIED` `That window belongs to another app`; `NOT_FOUND` `Window not found`; `UNAVAILABLE` `Window manager not available` |
| `window.setAlwaysOnTop(alwaysOnTop, windowId?)` | `undefined` — pins the window above the normal stacking range or returns it to it | `INVALID_ARGS` `alwaysOnTop must be a boolean`; foreign `windowId` → `PERMISSION_DENIED`; `NOT_FOUND`; `UNAVAILABLE` |
| `window.focus(windowId?)` | `undefined` — raises and focuses one of the app's OWN windows (restores a minimized one) | `NOT_FOUND` `Window not found`; foreign `windowId` → `PERMISSION_DENIED`; `UNAVAILABLE` `Window manager not available` |
| `window.setPointerLock(locked, windowId?)` | `undefined` — OS-level pointer lock: drives the browser's REAL Pointer Lock API inside the window's content (guest), so the cursor is genuinely hidden and trapped, `mousemove` delivers relative `movementX`/`movementY` (absolute `clientX`/`clientY` stop updating while locked), and the browser's own `pointerlockchange`/`pointerlockerror` events fire — the semantics 3D games and remote-desktop apps need. Calling `requestPointerLock()` directly in the app's own content is equally permitted; the OS-level form additionally covers host-managed release (Escape, focus moving to another window, window close) and re-engages the lock after guest navigations. The native lock needs transient user activation — called outside a user gesture, the cursor hides immediately and the true lock engages on the next pointerdown/keydown in the window | `INVALID_ARGS` `locked must be a boolean`; foreign `windowId` → `PERMISSION_DENIED`; `NOT_FOUND`; `UNAVAILABLE` |
| `window.onChange(cb)` | `off: () => void`; callback receives `{windowId:string,event:'moved'\|'resized'\|'fullscreen'\|'closed',bounds:{x:number,y:number,width:number,height:number}}` for every window of THIS app — user-driven drags/resizes/close and app-driven move/resize/fullscreen alike | rejects TypeError if cb not fn |
| `window.create(options?)` | Raw `{success:boolean,windowId:string}` — spawns a secondary OS window running the app's entry again (the launch options mark it secondary) | no permission; `options` may carry finite `width`, `height`, `x`, `y`, booleans `fullscreen`, `frame`, and `alwaysOnTop` (`frame:false` creates a frameless window; an `alwaysOnTop:true` create is applied to the created window), and `title` (≤ 200 chars); **max 8 open windows/app** (`RESOURCE_LIMIT` `An app may have at most 8 open windows`); `UNAVAILABLE` `Window manager not available` |
| `window.setPosition(x, y, windowId?)` | Raw `{success:true,x:number,y:number}` (work-area-clamped); `windowId` defaults to the sandbox's own window | no permission; `x`/`y` must be finite (`INVALID_ARGS` `x and y must be finite numbers`); another app's `windowId` rejects `PERMISSION_DENIED` `That window belongs to another app`; `NOT_FOUND` `Window not found`; `INVALID_OPERATION` `Unmaximize the window before setting its position` |

### 4.9 `dialog` — unified pickers

| Method | Returns | Errors / limits |
|---|---|---|
| `dialog.pickOpen(options)` | Raw single `{success:boolean,file:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}}` or multi `{success:boolean,files:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}[]}`; cancel resolves `{cancelled:true}` | **user-mediated, no permission gate**; interactive 10-min timeout; accept ≤ 20 entries (≤ 64 chars each) or one ≤ 512-char string; multi ≤ 25 files (`LIMIT_REACHED`); read cap **10 MB** per file on the default styled picker (`DIALOG_ERROR` `Selected files are limited to 10 MB`; `FILE_TOO_LARGE` is the `nova:files:open` code) while `style:'system'` picks from the app-accessible sandbox VFS with **no** per-file read cap; `INVALID_ARGS`, `PERMISSION_DENIED`, `DIALOG_ERROR`, `PICKER_ERROR` |
| `dialog.pickSave(options)` | Raw `{success:boolean,file:{id:string,name:string,mimeType:string,size:number,path:string}}`; cancel resolves `{cancelled:true}` | same shape; `suggestedName` ≤ 255; content ≤ 10 MB; overwriting a non-owned VFS file needs user confirm (`UNAVAILABLE` when confirm is unavailable); `WRITE_ERROR` |

Both styles only ever hand the app what the user actively chose — that is the boundary, hence no permission.

### 4.10 `app` / `data`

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

### 4.11 `share` / `alarms` / `push`

| Method | Returns | Errors / limits |
|---|---|---|
| `share.onInbound(cb)` | `off`; callback receives `{title:string,text:string,url:string,file?:{id:string,name:string,mimeType:string,size:number},sourceAppId:string|null,firedAt:string,queued?:true}` | rejects TypeError; requires `system:share-target` grant + manifest `shareTarget` to receive; host re-checks on delivery |
| `alarms.create(options)` | `{success:boolean,replaced:boolean,alarm:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}}` | `system:schedule`; name 1–64 chars `^[\w.:\-]+$`; **exactly one** of `when` (future epoch-ms, ≤ 1 year out) or `periodMinutes` (≥ **15**); 32/app (`RATE_LIMITED` `Max 32 alarms per app`); same-name create replaces |
| `alarms.clear(name)` | `undefined` (raw `{success, cleared}`) | `system:schedule` |
| `alarms.getAll` | `{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}[]` (own app only; raw `{success:boolean,alarms:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}[]}` is unwrapped; malformed or missing host arrays normalize to `[]`) | `system:schedule` |
| `alarms.onAlarm(cb)` | `off`; callback receives `{name:string,alarm:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number},firedAt:string,queued?:true}`; timestamps are epoch milliseconds in `alarm`, ISO 8601 in `firedAt` | rejects TypeError; fires in live sandboxes; one-shots missed while closed are queued (≤ 8, newest kept) and delivered after the next `nova:ready` |
| `push.register` | `{success, token, endpoint, queued?, replaced?, subscribed}` — `endpoint` is an absolute URL ending in `/api/push/publish` (origin plus path); token is stable per install (`nps_` + 32 hex); repeated registration reuses it | `push:receive`; token generation fails closed without CSPRNG |
| `push.unregister` | `undefined` (drops token AND queue) | `push:receive` |
| `push.onMessage(cb)` | `off`; callback receives `{appId:string,id:string,title:string,body:string,data:string|number|boolean|null|{[key:string]:string|number|boolean|null|{[nestedKey:string]:string|number|boolean|null}|(string|number|boolean|null)[]}|(string|number|boolean|null)[],sentAt:string,queued?:true}`; absent title/body/data normalize to `''`, `''`, and `null`; `sentAt` is ISO 8601 | rejects TypeError; inbound budgets: title ≤ 200, body ≤ 2000, serialized data ≤ 4096 UTF-8 bytes, id ≤ 64, host queue ≤ 8 |

### 4.12 `settings` / `ready` / `events` / `geolocation`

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

### 4.13 `calendar` / `contacts`

| Method | Returns | Errors |
|---|---|---|
| `calendar.list` | `{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]` — raw response `{success:boolean,events:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]}` is unwrapped (shared store); malformed or missing host arrays normalize to `[]` | `calendar:read` |
| `calendar.save(event)` | Saved event `{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}` — extracted from raw `{success:boolean,event:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}}` | `calendar:write`; `INVALID_EVENT` `Event must have a title and a YYYY-MM-DD date` |
| `calendar.remove(id)` | `boolean` — extracted from raw `{success:boolean,removed:boolean}` | `calendar:delete`; `INVALID_ID` |
| `contacts.list` | `{id:string,name:string,email:string,phone:string,notes:string}[]` — raw response `{success:boolean,contacts:{id:string,name:string,email:string,phone:string,notes:string}[]}` is unwrapped (shared store); malformed or missing host arrays normalize to `[]` | `contacts:read` |
| `contacts.save(contact)` | Saved contact `{id:string,name:string,email:string,phone:string,notes:string}` — extracted from raw `{success:boolean,contact:{id:string,name:string,email:string,phone:string,notes:string}}` | `contacts:write`; `INVALID_CONTACT` `Contact must have at least a name` |
| `contacts.remove(id)` | `boolean` — extracted from raw `{success:boolean,removed:boolean}` | `contacts:delete`; `INVALID_ID` |

### 4.14 `mail` / `admin`

These namespaces follow the same behavior as their v1 counterparts (§3.21 and §3.22).

| Method | Contract |
|---|---|
| `mail.connect`, `mail.disconnect`, `mail.restore`, `mail.account`, `mail.folders`, `mail.messages`, `mail.message`, `mail.search`, `mail.preview`, `mail.markRead`, `mail.move`, `mail.send`, `mail.remove`, `mail.openLink` | Same payloads, results, errors, and permission gates as the corresponding `nova.mail.*` methods in §3.22. |
| `admin.auditQuery`, `admin.systemGet`, `admin.systemSet`, `admin.usersList`, `admin.usersRevoke`, `admin.appsList` | Same payloads, results, errors, and gates as the corresponding `nova.admin.*` methods in §3.21. |

### 4.15 `background` / `permissions`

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

### 4.16 `net`

| Method | Returns | Errors / limits |
|---|---|---|
| `net.websocket(url, protocols?)` | handle `{wsId, readyState, onMessage(cb), onError(cb), onClose(cb), send(data), close(code, reason)}` — callbacks validated (throw TypeError), own listener registry independent of v1's | `net:websocket`; internal destinations additionally need `net:internal`; ws/wss only (`INVALID_ARGS` for invalid URL/protocol); credentials in URL rejected; 4 sockets/app, frames ≤1 MiB, 30 sends/s/app; open timeout 10 s |

### 4.17 `registry` — NovaByte Registry

Registry access is limited by hive and permission. Apps may write to their own `HKNA/<appId>/` subtree; broader system-wide or user-wide access requires additional permissions. See [`permissions.md`](permissions.md) before using the registry API.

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

### 4.18 `vpn` — user-controlled WireGuard provider

| Method | Returns | Errors / limits |
|---|---|---|
| `vpn.registerProvider(config)` | `{registered:true, providerId}` | `vpn:provider`; restricted WireGuard profile, ≤16 KiB; profile is stored but not activated |
| `vpn.removeProvider` | `{removed, providerId?}` | `vpn:provider`; removes this app's profile and disconnects it if active |
| `vpn.getStatus` | `{registered, active}` for the calling app | `vpn:provider` |

### 4.19 `display` / `auth` / `tray` / `shortcuts` / `widgets` / `autofill` — NBOSP 3.1 host services

The NBOSP 3.1 host-service expansion. `display`, `auth`, `window.create/setPosition`, and protocol delivery are ungated surfaces; `tray`, `shortcuts`, `widgets`, the media pickers (§4.4), persist handles and trash (§4.3), background watches and tasks (§4.12/§4.15), and autofill sit behind their own permissions (see [`permissions.md`](permissions.md)). Raw channel rows live in §5.30.

| Namespace | Member contract |
|---|---|
| `display.getAll()` | Display record array `{id:string,index:number,x:number,y:number,width:number,height:number,scaleFactor:number,isPrimary:boolean,workArea:{x:number,y:number,width:number,height:number}}[]`; Chromium display geometry as the window manager sees it (NW `Screen` when available, else the single virtual screen). No permission — geometry facts. |
| `auth.verify(reason?)` | `true` after the user passes the trusted host PIN/passphrase/WebAuthn verification dialog, `false` otherwise (a dismissed dialog resolves `false`, not a rejection). `reason` ≤ 200 characters is shown in the dialog. The secret only travels dialog → `SessionManager.unlock` (the `/api/auth/reverify` round trip); the app sandbox receives the boolean and never the credential. **5/min per app** (`RATE_LIMITED` `Max 5 authentication verifications per minute`); `UNAVAILABLE` when the dialog or session re-verification is unavailable. |
| `tray.create({tooltip?, icon?, menu?})` | Raw `{success:true,trayId:string}`; `tooltip` ≤ 100 chars (defaults to the app name), `icon` from the 22-id allowlist, `menu` up to 32 `{id:string,label:string}` items (id slug ≤ 64). **1 icon/app** (`RESOURCE_LIMIT` `An app may have at most 1 tray icon`). |
| `tray.update({tooltip?, icon?, menu?})` | Raw `{success:true,trayId:string}`; `NOT_FOUND` `No tray icon is registered for this app` before a create. |
| `tray.remove()` | Raw `{success:true,removed:boolean}` (idempotent). |
| `tray.onAction(cb)` | `off`; callback receives `{trayId:string,actionId:string}` when a menu item is clicked. |
| `shortcuts.registerGlobal(accelerator)` | Raw `{success:true,shortcutId:string,accelerator:string}` (re-registering an accelerator returns `replaced:true`); accelerators are `Ctrl+Alt+P`-style strings ≤ 64 chars, normalized to sorted modifiers plus exactly one key. Reserved OS keys — the Super/Meta/Cmd family and Escape — are rejected (`INVALID_ARGS` `Reserved OS keys cannot be used in global shortcuts`), as are modifier-only combos (`INVALID_ARGS` `A global shortcut needs a valid accelerator like Ctrl+Alt+P with at least one non-modifier key`). **16 shortcuts/app** (`RESOURCE_LIMIT` `An app may register at most 16 global shortcuts`). |
| `shortcuts.unregisterGlobal(shortcutId?)` | Raw `{success:true,removed:boolean}`; omitting `shortcutId` clears every registered shortcut. |
| `shortcuts.onTriggered(cb)` | `off`; callback receives `{shortcutId:string,accelerator:string}` when the combo fires machine-wide. |
| `widgets.update({widgetId?, html, css?})` | Raw `{success:true,widgetId:string}` — creates the first widget or updates the addressed/first existing one. `html` is required (≤ 100,000 chars) and must survive DOMPurify sanitization with `script`/`iframe`/`object`/`embed`/`base`/`meta`/`link` and `srcdoc` stripped (`INVALID_ARGS` `Widget HTML is required, limited to 100000 characters, and must survive sanitization`); `css` ≤ 50,000 chars; every `on*` attribute of the rendered subtree is stripped — the script-free CSP posture. **4 widgets/app** (`RESOURCE_LIMIT` `An app may have at most 4 widgets`); **30 updates/min** (`RATE_LIMITED` `Max 30 widget updates per minute`). |
| `widgets.remove(widgetId?)` | Raw `{success:true,removed:boolean}`; omitting `widgetId` removes every widget. |
| `widgets.onAction(cb)` | `off`; callback receives `{widgetId:string,type:'click'\|'input'\|'change',action:string|null,field:string|null,value?:string,checked?:boolean}` — only `[data-nova-action]`/`[data-nova-field]` interactions push back (action/field ≤ 100, value ≤ 4096). |
| `autofill.registerProvider(types)` | Raw `{success:true,types:string[]}`; `types` is a non-empty subset of `password`, `passkey`, `card`, `address` (`INVALID_ARGS` `types must be a non-empty subset of password, passkey, card, address`). The most recently registered provider serves a type. |
| `autofill.reply(callId, fields)` | Raw `{success:true,delivered:boolean}` — answers a query with `{[name:string]:string}` fields (**≤ 32 fields of ≤ 4096 chars**, `INVALID_ARGS` otherwise) or `null`/`{cancelled:true}`; `NOT_FOUND` `Autofill query is no longer active` after the 60 s expiry. |
| `autofill.onQuery(cb)` | `off`; callback receives `{callId:string,type:string,origin:string|null,formFields:{name:string,type:string}[]}` — the trusted host broker asking this provider to fill. |

---

## 5. Raw channel reference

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

### 5.0 Channel index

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

### 5.1 Lifecycle & meta

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:ready` | `nova.app.getInfo()`, `novaOS.ready.get()` | None | none | `{}` | `{success:true,appId:string|null,permissions:string[],optionalPermissions:string[],osVersion:string|null,securityPatch:string|null}`; `username` is present only for a verified system-signed system app and is omitted otherwise (the facade normalizes an absent value to `null`). After the response it flushes queued background wakes, alarms, inbound shares, and push messages. | `UNAVAILABLE` `No app context for ready handshake` |
| `nova:app:info` | `novaOS.app.info` | None | none | `{}` | `{success:true,id:string,name:string,version:string,icon:string|null,type:string,permissions:string[],optionalPermissions:string[]}` | `UNAVAILABLE` `No app context` |

### 5.2 Filesystem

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

### 5.3 File and system dialogs — user-mediated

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

### 5.4 Storage — per-app key-value

Storage is private to the calling app; apps cannot access another app’s data.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:storage:get` | `novaOS.storage.get` | None | none | `{key:string}` (coerced to string; non-empty, only letters, digits, `_`, `-`, `.`, and spaces) | `{success:boolean,value:any|null}` — `value` is `null` only when the key is absent | `INVALID_ARGS` `Invalid storage key`; `STORAGE_READ_FAILED` (storage service failure) |
| `nova:storage:set` | `novaOS.storage.set` | None | none | `{key:string,value:any}`; key follows get rules; `null`/missing value is stored as `''`; other values must be JSON-serializable and are stored as structured values; max **5 MiB UTF-8 bytes** (string values are measured as-is; other values by JSON serialization) | `{success:true}` | `INVALID_ARGS` (`Invalid storage key`, `Value is not JSON-serializable: ${e.message}`); `STORAGE_FULL` (`Value exceeds 5242880 byte limit`, per-(owner,app) quota `Storage quota exceeded`, per-user `Account storage quota exceeded`) |
| `nova:storage:delete` | `novaOS.storage.remove` | None | none | `{key:string}` (same key validation as get) | `{success:true}` | `INVALID_ARGS` `Invalid storage key`; `ERROR` |
| `nova:storage:clear` | `novaOS.storage.clear` | None | none | `{}` | `{success}` (own owner+app rows only) | `ERROR` |
| `nova:storage:keys` | `novaOS.storage.keys` | None | none | `{}` | `{success:boolean,keys:string[]}` | `ERROR` |
| `nova:storage:usage` | `novaOS.storage.usage` | None | none | `{}` | `{success:true,usage:number,budget:number}` (app storage usage and quota) | `ERROR` |

### 5.5 Data portability — own namespace only

Export and backup envelopes are checksummed and restricted to the app that created them. Secrets are never included.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:data:export` | `nova.data.export`, `novaOS.data.export` | **`data:export`** | none | `{keys?:string[],prefix?:string}` (selector required; `keys` ≤ 1000 entries) | `{success:boolean,envelope:DataEnvelope}` (`kind:'export'`) | `INVALID_ARGS` (`keys is limited to 1000 entries per export`, no selector) |
| `nova:data:import` | `nova.data.import`, `novaOS.data.import` | **`data:export`** | none | `{envelope:DataEnvelope}` (`kind:'export'`) | `{success:boolean,importedKeys:number,failedKeys:{key:string,reason:string}[]}` — merge-only, never deletes absent keys | `POLICY_BLOCKED` (foreign envelope); `INVALID_ARGS` (kind mismatch, bad storage object, `envelope checksum mismatch — the data is corrupt or was modified`) |
| `nova:data:backup` | `nova.data.backup`, `novaOS.data.backup` | **`data:backup`** | none | `{}` | `{success:boolean,envelope:DataEnvelope}` (`kind:'backup'`, full namespace) | `ERROR` |
| `nova:data:restore` | `nova.data.restore`, `novaOS.data.restore` | **`data:backup`** | none | `{envelope:DataEnvelope,clearFirst?:boolean}` | `{success:boolean,restoredKeys:number,cleared:boolean,failedKeys:{key:string,reason:string}[]}` (per-key over-cap failures don't fail the call) | `POLICY_BLOCKED`; `INVALID_ARGS` (kind/checksum) |

### 5.6 Appearance

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:appearance:get` | `nova.appearance.get` | None | none | `{}` | `{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}`; defaults are `nova-dark`, `null`, `false`, `false`, `true`, and `default` | — |
| `nova:appearance:set` | `nova.appearance.set` | None | **10/min** `Max 10 appearance updates per minute` | `{appearance:{theme?:string,accentColor?:string|null,highContrast?:boolean,reduceMotion?:boolean,transparentSurfaces?:boolean,novaStyle?:string}}`; `appearance` is nested under the top-level payload key; object must contain at least one key. `theme` must be one of `nova-dark`, `nova-light`, `nord`, `dracula`, `catppuccin`, `tokyo-night`, `gruvbox`; `accentColor` must be `#rrggbb` or `null`; other fields must be booleans, except `novaStyle`, which must be `default` or `flat`. Any unlisted nested key returns `INVALID_ARGS`; extra top-level keys are ignored. | `{success:true,appearance:{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}}` | `INVALID_ARGS` (`appearance must be an object of supported appearance preferences`; `Only theme, accentColor, highContrast, reduceMotion, transparentSurfaces, and novaStyle can be changed`; invalid values use `Invalid value for appearance setting '<key>'`); `POLICY_BLOCKED` `Appearance setting '<key>' is blocked by system policy` |
| `nova:appearance:subscribe` | `nova.appearance.onChange` (first) | None | 1 subscription/sandbox | `{}` | `{success:true,appearance:{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}}` | `ALREADY_SUBSCRIBED` `Already subscribed to appearance changes`; pushes `nova:appearance:changed:event` with the same six-field object |
| `nova:appearance:unsubscribe` | auto (last `off`) | None | none | `{}` | `{success}` | — |

Appearance changes do not require `system:settings`.

### 5.7 Context menu & overlay — require nested-webview grant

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

### 5.8 Share / URL / email / download

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:share` | `nova.share(data)`, `novaOS.app.share(data)` | None (the sheet is the consent; file access is checked separately) | **5/min** `Max 5 share sheets per minute` | Top-level `{text?:string,url?:string,fileId?:string,title?:string}`; `text` defaults to `''` and is limited to 4000 characters; `title` defaults to the caller app name (or `Share`) and is truncated to 120 characters; `url` must be credential-free HTTP(S); `fileId` is at most 200 characters; a shared file is at most 25 MiB | action result: Cancel/backdrop/Escape → `{cancelled:true}`; Copy / Open link / Email → `{cancelled:false,action:'Copy'|'Open link in browser'|'Email'}`; Send-to-target → `{cancelled:false,action:'Send to <target>',sharedWith,queued}` | `INVALID_ARGS`; `NOT_FOUND` / `PERMISSION_DENIED` for inaccessible files; `PAYLOAD_TOO_LARGE` above 25 MiB; `UNAVAILABLE` `Share sheet is not available`; `SHARE_FAILED` (action error). Sheet lists ≤ 6 `system:share-target` holders matching the content MIME |
| `nova:open-url` | `nova.openUrl`, `novaOS.app.openUrl` | None | **30/min** `Max 30 browser windows per minute` | `{url:string}` (parses, http/https, no credentials) | `{success:true,windowId:string}` | `INVALID_ARGS` (`A valid HTTP(S) URL is required`, `Only credential-free HTTP(S) links can be opened`); `RATE_LIMITED`; `UNAVAILABLE` (`OS URL service not available`, `No default browser app could be opened`) |
| `nova:open-with` | `nova.openWith`, `novaOS.app.openWith` | None (file must be granted/resolvable) | none | `{fileId:string}` (non-empty, at most 200 characters) | Success: `{success:true,appId:string,windowId:string|null,defaultSaved:boolean}`. Cancellation: `{cancelled:true}`; no compatible app result: `{cancelled:true,reason:'no-compatible-apps'}` | `INVALID_ARGS` `A fileId is required`; `NOT_FOUND` `File is unavailable to this app`; `UNAVAILABLE` `Open with chooser is unavailable`; `ERROR` `Could not open the file chooser` |
| `nova:email:open-link` | `nova.mail.openLink`, `novaOS.mail.openLink` | hard caller pin (not a permission string): caller must be `com.nbosp.email`, verified, `NovaByte System`-signed, `manifest.system` | none | `{url:string}` (must parse as credential-free HTTP(S)) | open result | `PERMISSION_DENIED` for every other app |
| `nova:download` | `nova.browser.download(options)` (opt-in); anchor `download` interceptor | None ("the native save dialog itself is the control"; **no size cap**) | none | Top-level `{filename?:string,mimeType?:string,base64Data:string}`; `base64Data` is required, non-empty, and decoded by Node's base64 decoder (invalid characters may be ignored by that decoder). `filename` defaults to `download` when absent, non-string, or empty, and is sanitized to ≤255 UTF-16 code units. `mimeType` is read but does not affect the save operation. Unknown keys are ignored. | `{success:true}` after the save to the user-chosen path; cancel → `{success:false,cancelled:true}` | `INVALID_ARGS` `base64Data is required` (the separate `base64Data is not valid base64` branch is defensive: Node's base64 decoder ignores invalid characters rather than throwing); `UNAVAILABLE` (`SystemDialogs not loaded`, `Node fs module not available in this context`, `Could not load fs module: <error>`); `TIMEOUT` `Save dialog timed out` (5 min); `IO_ERROR` (write/dialog failure) |

### 5.9 App management & Home surface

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

### 5.10 Window controls

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:window:close` / `nova:window:minimize` / `nova:window:maximize` | `novaOS.window.close/minimize/maximize` | None | none | `{}` | `{success:true}` (best-effort, always success) | — |
| `nova:window:setTitle` | `novaOS.window.setTitle(title)` | None | none | `{title:string}` expected; handler applies `String(title ?? '')` to any supplied JavaScript value and truncates to 200 UTF-16 code units | `{success:boolean}` | — |
| `nova:window:resize` | `novaOS.window.resize(width,height)` | None | none | `{width:number,height:number}` expected; handler applies base-10 `parseInt` to each supplied value; invalid or below 100 independently defaults to 800 (width) or 600 (height); no upper bound; unmaximizes | `{success:boolean}` | — |
| `nova:window:getState` | `novaOS.window.getState` | None | none | `{}` | `{success, id, x, y, width, height, maximized, minimized, fullscreen, alwaysOnTop}` | `NOT_FOUND` `Window not found` |
| `nova:window:setFullscreen` | `novaOS.window.setFullscreen(fullscreen?, windowId?)` | None | none | `{fullscreen?:boolean, windowId?:string}` — `fullscreen` defaults to `true`; `windowId` defaults to the calling sandbox's own window; only the app's OWN windows are addressable | `{success:true, fullscreen:boolean}` (the applied state); the prior bounds are saved on enter and restored on exit | `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |
| `nova:window:setAlwaysOnTop` | `novaOS.window.setAlwaysOnTop(alwaysOnTop, windowId?)` | None | none | `{alwaysOnTop:boolean, windowId?:string}` — `alwaysOnTop` is required; `windowId` defaults to the calling sandbox's own window | `{success:true, alwaysOnTop:boolean}` (the applied state) | `INVALID_ARGS` `alwaysOnTop must be a boolean`; `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |
| `nova:window:focus` | `novaOS.window.focus(windowId?)` | None | none | `{windowId?:string}` — defaults to the calling sandbox's own window; a minimized window is restored and raised | `{success:true}` | `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |
| `nova:window:setPointerLock` | `novaOS.window.setPointerLock(locked, windowId?)` | None | none | `{locked:boolean, windowId?:string}` — `windowId` defaults to the calling sandbox's own window; locking drives the guest's native Pointer Lock (cursor hidden and trapped, relative `movementX`/`movementY` on `mousemove`) | `{success:true, locked:boolean}` (the applied state); automatic release on Escape, focus moving to another window, or window close | `INVALID_ARGS` `locked must be a boolean`; `NOT_FOUND` `Window not found`; `PERMISSION_DENIED` `That window belongs to another app`; `UNAVAILABLE` `Window manager not available` |

The window-control family (including the §5.30 multi-window channels) emits `nova:window:changed` pushes — `{windowId, event:'moved'|'resized'|'fullscreen'|'closed', bounds:{x,y,width,height}}` — for the app's own windows on user drags, user resizes, app-driven `setPosition`/`resize`/`setFullscreen`, and closes (bounds snapshotted at emit time). Register with `novaOS.window.onChange(cb)`.

### 5.11 Clipboard

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:clipboard:read` | `novaOS.clipboard.readText` | **`clipboard:read`** | none | `{}` | `{success, text}` — falls back to the host's last written value (`OS.clipboard`) when `navigator.clipboard` fails | `PERMISSION_DENIED` `clipboard:read permission required for clipboard access` |
| `nova:clipboard:write` | `novaOS.clipboard.writeText(text)` | **`clipboard:write`** | none | `{text:string}` expected; the handler does not type-check or stringify it. Missing or `null` becomes `''`; `0` and `false` are preserved and passed to the clipboard API. Unknown payload keys are ignored. | `{success:boolean}`; side effect: `OS.clipboard` + history (max 30) | `CLIPBOARD_UNAVAILABLE` `Could not write to the system clipboard: <err>` |

### 5.12 Permission requests

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:request-permission` | `nova.requestPermission(permission, reason?)`, `novaOS.permissions.request(permission, reason?)` | None (self-service prompt) | prompt engine: **3 per 60 s burst**, then cooldown 5 s base doubling to 15 min cap (denial streak capped at 20) — excess asks are silently auto-denied, no dialog | `{permission:string,reason?:string,permanent?:boolean}`; `permission` is required and must be truthy (the handler does not validate it against a permission-name allowlist); `reason` defaults to `<app.name> wants to access this permission.` when falsy and is otherwise passed through; `permanent` defaults to `true` and only literal `false` disables permanence. Unknown top-level keys are ignored. | `{granted:boolean}` | `INVALID_ARGS` `permission is required`; `ERROR` on throw |
| `nova:permission-rate-limited` | `novaOS.permissions.checkRateLimited` | None | none | `{permission:string}` | `{limited:false}` or `{limited:true,retryAfterMs:number}` | — |
| `nova:permissions:query` | `novaOS.permissions.query(permission)` | None (only ever answers about the caller's own grants; the peek itself can never prompt) | none | `{permission:string}` — required | `{success:true, state:'granted'\|'denied'\|'prompt'}` — the LIVE grant state; `'prompt'` means neither granted nor explicitly denied, so a runtime request would show the consent dialog | `INVALID_ARGS` `permission is required`; `UNAVAILABLE` `Permission manager not available`; `ERROR` `Permission query failed` |

### 5.13 Events bus

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:events:subscribe` | `nova.onEvent` (first listener), `novaOS.events.on/subscribe` | None for benign names; sensitive names require `system:events` plus the domain grant | 1 subscription per sandbox per name | `{event:string}` — must be in the 18-name allowlist (§6.2); unknown top-level keys are ignored | `{success:boolean, subscribed:string}`; pushes arrive as `nova:events:event {event, data}` | `PERMISSION_DENIED` (sensitive name without `system:events`; missing domain grant — sensitive domain events require both grants, while non-sensitive domain events such as `nova:reg:changed` and `nova:net:ws:*` require only the domain grant); `INVALID_ARGS` `Event 'X' is not in the subscribable allowlist`; `ALREADY_SUBSCRIBED`; `UNAVAILABLE` `Event bus not available` |
| `nova:events:unsubscribe` | `novaOS.events.unsubscribe` | None (own sandbox only) | none | `{event:string}`; unknown top-level keys are ignored | `{success:boolean, unsubscribed:string}` (always) | — |

### 5.14 App-to-app IPC — `apps:communicate`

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

### 5.15 Background

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:background:wake-done` | `nova.backgroundWakeDone`, `novaOS.background.wakeDone` | None (scheduler pre-verified `system:background`) | none | `{}` | `{success:true}` (flips the wake-done flag) | — |
| `nova:background:stay-alive` | `nova.stayAliveInBackground(enabled?)`, `novaOS.background.stayAlive(enabled?)` | **`system:background:live`** | none | Raw `{enabled?:boolean}`; the v1 facade sends `enabled !== false` (default `true`), and the v2 facade passes `{enabled:enabled !== false}`. The raw handler also treats every value except literal `false` as enabled. Session-only, never persisted; unknown top-level keys are ignored. | `{success:boolean,enabled:boolean}` | `PERMISSION_DENIED` `system:background:live permission required`; `UNAVAILABLE` `Sandbox not found` |

### 5.16 Networking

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

### 5.17 Notifications — `device:notifications` on every channel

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

### 5.18 Settings & wallpaper

Apps can read supported public settings such as theme, region, timezone, and username. Only a subset of settings can be changed through the app API; credentials and security-sensitive settings are not exposed.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:settings:get` | `novaOS.settings.get(key)` | **`system:info`** | none | `{key:string}` (non-empty and in the case-sensitive readable allowlist) | `{success:boolean,value:JsonValue}` (value may be `undefined` when unset) | `INVALID_ARGS` `key is required`; `PERMISSION_DENIED` `system:info permission required` / `Settings key '<key>' is not readable by apps` |
| `nova:settings:set` | `novaOS.settings.set(key,value)` | **`system:settings`** — wallpaper keys (`wallpaperId`, `customWallpaper`) are exempt from the grant but still allowlist-bound | none | `{key:string,value:JsonValue}`; key must be writable; wallpaper values follow the named preset/string-or-null rules in §5.18 | `{success:boolean}` | `PERMISSION_DENIED` (grant / non-writable key); `POLICY_BLOCKED` `Wallpaper changes are disabled by system policy`; `INVALID_ARGS` (wallpaper value validation when WallpaperService is available) |
| `nova:wallpaper:set` | `nova.wallpaper.set` | None (documented exemption; `prohibitWallpaperChange` policy still applies) | none | `{key: 'wallpaperId'\|'customWallpaper', value}` — `wallpaperId` preset ids: `stock-blue/dark/light/green/purple/red/gray/teal`, or null/'' to clear; `customWallpaper` any string (data URL in practice), null/'' to clear | `{success}` | `INVALID_ARGS` `key must be 'wallpaperId' or 'customWallpaper'` (+ preset-id/type validation); `POLICY_BLOCKED` |

### 5.19 Registry

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:reg:get` | `novaOS.registry.get/stat` | **`registry.read`** | engine quotas (below) | `{path:string}` (bare key path = key default; `(default)` segment addressing; `\` and `/` both accepted) | `{found:boolean,path:string,type?:string,data?:JsonValue,lastModified?:number,expanded?:string}` | `UNAVAILABLE` `Registry service not available`; engine parse or missing-key codes such as `INVALID_ARGS` and `NOT_FOUND`; `HKNS/security` read needs `registry.system` |
| `nova:reg:set` | `novaOS.registry.set` | **`registry.write`** | path depth ≤ 16; name ≤ 64; value ≤ 256 KB | `{path:string,value:JsonValue,type?:string}` | `{success:boolean,path:string,type:string}` | `INVALID_ARGS` `value is required (null is only valid for REG_JSON)`; `PERMISSION_DENIED` (hive rules: own HKNA only, HKNS needs system app, HKNU needs `registry.system` or manifest `registryScopes.write` prefix, HKND needs Developer Mode, HKNS/security needs `registry.system`); per-key ACL `key ACL denies write: <reason>`; `INVALID_VALUE`; `QUOTA_EXCEEDED` |
| `nova:reg:delete` | `novaOS.registry.remove` | **`registry.write`** | none | `{path:string,recursive?:boolean}` | `{success:boolean,path:string,removed:string}` | `INVALID_ARGS` `path must name a value or key`; `SUBTREE_NOT_EMPTY` (keys without `recursive`) |
| `nova:reg:list` | `novaOS.registry.list` | **`registry.read`** | none | `{path:string}` | Raw `{path:string,keys:string[],values:{[name:string]:{type:string,data:JsonValue,lastModified:number,expanded?:string}},link?:string}` (value paths list as leaves) | `NOT_FOUND` `no such key: <path>` |
| `nova:reg:export` | `novaOS.registry.export` | **`registry.read`** | none | `{path:string}` | `{path:string,data:JsonValue}` | engine codes |
| `nova:reg:import` | `novaOS.registry.import` | **`registry.write`** | none | `{path:string,data:JsonValue}` | `{success:boolean,path:string,merged:number}` | `INVALID_ARGS` `import needs a target key path`; engine codes |

Registry changes can be observed through `novaOS.registry.watch` when the app has `registry.read`.

### 5.20 Alarms — `system:schedule`

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:alarms:create` | `novaOS.alarms.create(options)` | **`system:schedule`** | 32 alarms/app | `{name:string,when?:number,periodMinutes?:number}`; `name` must match `^[\w.:\-]{1,64}$`; exactly one non-null value of `when` or `periodMinutes` is required. `when` is a finite future epoch-millisecond number no more than one year ahead and is floored. `periodMinutes` is a finite number ≥15 and is floored (no upper bound). Omitted counterpart has no default; extra top-level keys are ignored. Same-name create replaces an existing alarm. | `{success:boolean,replaced:boolean,alarm:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}}` (same-name create replaces, no cap burn) | `INVALID_ARGS` (constraint messages quote the limits); `RATE_LIMITED` `Max 32 alarms per app` |
| `nova:alarms:clear` | `novaOS.alarms.clear(name)` | **`system:schedule`** | none | `{name:string}` matching `^[\w.:\-]{1,64}$`; no default; other keys are ignored | `{success:boolean, cleared:boolean}` | `INVALID_ARGS` `a valid alarm name is required` |
| `nova:alarms:getAll` | `novaOS.alarms.getAll` | **`system:schedule`** | none | `{}` | `{success:boolean,alarms:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}[]}` (own app only) | — |

Alarms fire into **live** sandboxes only (running window or Tier-2 keep-alive); while fully closed, periodic alarms skip to the next occurrence and missed one-shots queue (≤ 8, newest kept) for delivery right after the next `nova:ready`. Timer delays clamped to 2^31−1 ms; persistence is registry-first (`HKNS/apps/alarms`) with localStorage fallback; alarms do **not** post notifications by themselves.

### 5.21 Secrets — `secrets:store`

Secrets are encrypted at rest when persistence is available and isolated per app. Limits: **64 secrets per app, 8 KB per value, and 128-character keys**. A key must be a string of 1–128 characters, contain no U+0000–U+001F or U+007F control characters, have no leading or trailing whitespace, and not equal `__proto__`, `constructor`, or `prototype`.

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:secrets:set` | `novaOS.secrets.set` | **`secrets:store`** | 64/app | `{key:string, value:string}` | `{success:true, persisted:boolean}` (`persisted:false` means the value remains available in memory for this session but was not saved to disk) | `PERMISSION_DENIED` `secrets:store permission required`; `INVALID_ARGS` with exact messages `secret key must be 1-128 characters with no control characters`, `secret value must be a string`, `secret value is limited to 8192 bytes`, or `invalid appId`; `RATE_LIMITED` `Max 64 secrets per app` (65th new secret; replacement at cap is allowed) |
| `nova:secrets:get` | `novaOS.secrets.get` | **`secrets:store`** | none | `{key:string}` | `{success:true, value:string|null}` (plaintext; absent, invalid key, or unauthenticated/tampered ciphertext returns `null`) | `PERMISSION_DENIED` `secrets:store permission required`; invalid keys resolve `{success:true, value:null}` and do not reject |
| `nova:secrets:delete` | `novaOS.secrets.delete` | **`secrets:store`** | none | `{key:string}` | `{success:true, deleted:boolean}` | `PERMISSION_DENIED` `secrets:store permission required`; invalid keys resolve `{success:true, deleted:false}` and do not reject |
| `nova:secrets:keys` | `novaOS.secrets.keys` | **`secrets:store`** | none | `{}` | `{success:boolean,keys:string[]}` (sorted, own app) | — |

### 5.22 Push — `push:receive`

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:push:register` | `novaOS.push.register` | **`push:receive`** | none | `{}`; raw handler ignores all payload fields; the facade sends no token. The host reuses its own valid stored token or generates a new one. | `{success:true,token:string,endpoint:string,queued:number,replaced:boolean,subscribed:boolean}` — `endpoint` is an absolute URL ending in `/api/push/publish` — the token + publish endpoint are handed to the app; delivery ladder re-checks the grant on every message (live push → Tier-1 wake → OS notification → data queue ≤ 8) | CSPRNG-unavailable failure (token generation fails closed) |
| `nova:push:unregister` | `novaOS.push.unregister` | **`push:receive`** | none | `{}` | `{success:true,removed:boolean}` (drops token AND queue) | `PERMISSION_DENIED` `push:receive permission required` |

Inbound budgets (enforced by the delivery ladder, not the register call): title ≤ 200, body ≤ 2000, data ≤ 4096 bytes, id ≤ 64, host queue ≤ 8, reconnect backoff 1/2/5/15 s; server retains at most 64 pending messages per token for seven days and retries until host acknowledgement; delivery is at-least-once, so apps should deduplicate by `id`. OS-attributed notification rung shares the 10/min notification rate limit.

### 5.23 Badge — `system:badge`

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:badge:set` | `novaOS.badge.set(value)` | **`system:badge`** | **30/min** `Max 30 badge updates per minute` | Raw payload has top-level `{count?:number}` or `{text:string}`. `count` must be finite and in 0–999; it is floored (not clamped), and 0 clears. `text` is trimmed and must then be 1–4 characters. The facade sends a numeric argument as top-level `{count:number}`; otherwise it passes the supplied value through as the raw payload (which must be an object with a supported key). If both raw keys are present, `count` takes precedence. Wrong types/ranges and missing keys return `INVALID_ARGS`; other keys are ignored. | `{success:boolean,badge:{count:number}|{text:string}|null}` (session-only taskbar badge; `nova-badge-changed` + taskbar refresh) | `PERMISSION_DENIED`; `RATE_LIMITED`; `INVALID_ARGS` |
| `nova:badge:clear` | `novaOS.badge.clear` | **`system:badge`** | none | `{}` | `{success, cleared}` | `PERMISSION_DENIED` |

### 5.24 Devices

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

### 5.25 Calendar & contacts — shared OS stores

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:calendar:read` | `nova.calendar.list`, `novaOS.calendar.list` | **`calendar:read`** | none | `{}` | `{success:boolean,events:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]}` — **all** events in the shared store (no per-app scoping) | `PERMISSION_DENIED` |
| `nova:calendar:write` | `nova.calendar.save(event)`, `novaOS.calendar.save(event)` | **`calendar:write`** | none | Payload is `{event:{id?:string,title:string,date:string,timeStart?:string,timeEnd?:string,desc?:string,color?:string}}`; all event fields are nested under `payload.event`, not at payload top level. `title` must be a non-empty string and is trimmed; `date` must match `YYYY-MM-DD`; omitted/non-string `timeStart`, `timeEnd`, and `desc` default to `''`; an invalid or omitted `id` is replaced by a random id; unknown nested fields are stripped; unsupported colors default to `#58a6ff` (first of 8 frozen colors). | `{success:boolean,event:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}}` (emits `calendar:updated`) | `INVALID_EVENT` `Event must have a title and a YYYY-MM-DD date` |
| `nova:calendar:delete` | `nova.calendar.remove(id)`, `novaOS.calendar.remove(id)` | **`calendar:delete`** | none | `{id:string}` (non-empty; ids are compared as strings, with no trimming or length clamp) | `{success:boolean, removed:boolean}` | `INVALID_ID` `id must be a non-empty string` |
| `nova:contacts:read` | `nova.contacts.list`, `novaOS.contacts.list` | **`contacts:read`** | none | `{}` | `{success:boolean,contacts:{id:string,name:string,email:string,phone:string,notes:string}[]}` — all contacts | `PERMISSION_DENIED` |
| `nova:contacts:write` | `nova.contacts.save(contact)`, `novaOS.contacts.save(contact)` | **`contacts:write`** | none | Payload is `{contact:{id?:string,name:string,email?:string,phone?:string,notes?:string}}`; all fields are nested under `payload.contact`. `name` must be a non-empty string and is trimmed; omitted/invalid `id` becomes a random id; omitted/non-string `email`, `phone`, and `notes` become `''`; unknown nested fields are stripped. | `{success:boolean,contact:{id:string,name:string,email:string,phone:string,notes:string}}` (emits `contacts:updated`) | `INVALID_CONTACT` `Contact must have at least a name` |
| `nova:contacts:delete` | `nova.contacts.remove(id)`, `novaOS.contacts.remove(id)` | **`contacts:delete`** | none | `{id:string}` (non-empty; no trimming or length clamp) | `{success:boolean, removed:boolean}` | `INVALID_ID` |

### 5.26 System info & locale

| Channel | Facade | Permission | Rate limit | Payload | Response | Errors |
|---|---|---|---|---|---|---|
| `nova:system:info` | — (raw only; deprecated for new apps) | **`system:info`** | none | `{}` | `{success, os:{version, securityPatch, username, uptime}}` — retained for existing apps; `novaOS.ready.get()` is a separate partial snapshot, not a full replacement. | `PERMISSION_DENIED` |
| `nova:locale:get` | `novaOS.locale.get()` | None | none | `{}` | `{success, locale, region, timeZone, firstDayOfWeek}` | — |

### 5.27 Mail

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

### 5.28 Admin — dual gate: permission AND machine admin mode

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

### 5.29 Nested webview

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

### Unavailable host APIs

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

### 5.30 NBOSP 3.1 host services

Multi-window/display/auth/protocol surfaces are ungated; every other family is gated by its own permission (see [`permissions.md`](permissions.md)). Pushes for these families are listed in §6.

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

## 6. Pushed events

Raw pushed messages carry the payloads shown below. Callback values are not always the raw envelope: the facade-specific values are stated in the registration column. `NovaBrowserView` listeners receive `CustomEvent`s with payloads in `event.detail`; the nested-element bridge dispatches plain `Event`s with forwarded properties.

| Event | Payload | Register with | When it fires |
|---|---|---|---|
| `nova:appearance:changed:event` | `{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}` | `nova.appearance.onChange(cb)` receives that object | An allowed appearance setting changes |
| `nova:nested-webview:event` | `{proxyId:string,eventName:string}` plus event-specific fields listed in §3.23 | `<nova-nested-webview>` receives a plain `Event` with forwarded properties; not `NovaBrowserView.on` | A nested element receives a host webview event |
| `nova:ipc:request` | `{endpoint:string,sourceAppId:string,data:string|number|boolean|null|{[key:string]:string|number|boolean|null|(string|number|boolean|null)[]}|(string|number|boolean|null)[]}` | `nova.ipc.provide(endpoint,handler)` handler receives that object | Another app invokes an exported endpoint |
| `nova:ipc:broadcast` | `{action:string,sourceAppId:string,data:string|number|boolean|null|{[key:string]:string|number|boolean|null|(string|number|boolean|null)[]}|(string|number|boolean|null)[]}` | `nova.ipc.onBroadcast(action,cb)` receives `{sourceAppId:string,data:string|number|boolean|null|{[key:string]:string|number|boolean|null|(string|number|boolean|null)[]}|(string|number|boolean|null)[]}` | Another app broadcasts a declared action |
| `nova:events:event` | `{event:string,data:string|number|boolean|null|{[key:string]:string|number|boolean|null|(string|number|boolean|null)[]}|(string|number|boolean|null)[]}` | `nova.onEvent(name,cb)` and `novaOS.events.on(name,cb)` receive `data` only | A published, subscribed OS event occurs (§6.2) |
| `nova:overlay:event` | `{overlayId:string,type:'click'|'input'|'change'|'submit'|'keydown',action:string|null,field:string|null,value?:string,checked?:boolean,key?:string}` | `nova.overlay.onEvent(cb)` receives the object | Overlay interaction; `value` is capped at 4096 characters and `key` at 64 |
| `nova:speech:event` | `{sessionId:string,kind:'start'\|'result'\|'error'\|'end',index?:number,transcript?:string,isFinal?:boolean,error?:string}`; `index`, `transcript` and `isFinal` accompany `result`, `error` accompanies `error` | `SpeechRecognition` events (`onstart`, `onresult`, `onerror`, `onend`, …); the facade routes each push to the session's `sessionId` | `start` once the microphone is ready; `result` as text is recognized (interim only when `interimResults`); `error` before `end` when recognition fails; `end` always closes the session |
| `nova:tts:event` | `{utteranceId:string,kind:'start'\|'end'\|'pause'\|'resume'\|'error',error?:string}`; `error` accompanies `error` | `SpeechSynthesisUtterance` events (`onstart`, `onend`, `onpause`, `onresume`, `onerror`); the facade routes each push to the utterance's `utteranceId` | `start` when audio begins; `end` when it finishes; `error` replaces `end` on cancel or failure |
| `nova:net:ws:message` | Raw/v2 `{wsId:string,data:string|Blob}`; OS bus adds `appId:string` | v1 and v2 message callbacks both receive the raw `{wsId:string,data:string|Blob}` object | A message arrives on an app socket |
| `nova:net:ws:error` | Raw/v2 `{wsId:string,error:string}`; OS bus adds `appId:string` | v1 and v2 error callbacks both receive `{wsId:string,error:string}` | A socket errors or its frame exceeds the OS limit |
| `nova:net:ws:close` | Raw/v2 `{wsId:string,code:number,reason:string,clean:boolean}`; OS bus adds `appId:string` | v1 and v2 close callbacks receive the close object | An app socket closes |
| `nova:background:wake` | `{wokeAt:string,deadlineMs:number}`; `wokeAt` is ISO 8601 and `deadlineMs` is 10000 | `nova.onBackgroundWake(cb)` or `novaOS.background.onWake(cb)` receives the object | The scheduler starts a background wake |
| `nova:fs:changed` | `{watcherId:string,path:string,kind:'created'|'changed'|'deleted',timestamp:string}`; `timestamp` is ISO 8601 | `novaOS.fs.watch(path,cb)` receives the object | A watched path changes |
| `nova:background:alarm` | `{name:string,alarm:{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number},firedAt:string,queued?:true}` | `novaOS.alarms.onAlarm(cb)` receives the object | An alarm fires; missed one-shots have null `when` and `periodMinutes` and `queued:true` |
| `nova:share:inbound` | `{title:string,text:string,url:string,file?:{id:string,name:string,mimeType:string,size:number},sourceAppId:string|null,firedAt:string,queued?:true}` | `novaOS.share.onInbound(cb)` receives the object | The user chooses this app in the share sheet |
| `nova:push:message` | `{appId:string,id:string,title:string,body:string,data:string|number|boolean|null|{[key:string]:string|number|boolean|null|(string|number|boolean|null)[]}|(string|number|boolean|null)[],sentAt:string,queued?:true}`; absent title/body/data normalize to `''`, `''`, and `null` | `novaOS.push.onMessage(cb)` receives the object | A push message is delivered |
| `nova:app:protocol` | `{scheme:string,url:string}` | `nova.app.onProtocol(cb)` and `novaOS.app.onProtocol(cb)` receive the object | The protocol router opens one of the app's `manifest.handles.protocols` schemes while the app is running; the launch that carried the intent replays it to the first listener on registration |
| `nova:window:changed` | `{windowId:string,event:'moved'\|'resized'\|'fullscreen'\|'closed',bounds:{x:number,y:number,width:number,height:number}}` | `novaOS.window.onChange(cb)` receives the object | A window of the app moved, resized, entered/left fullscreen, or closed — user-driven (drag, resize, close) or app-driven (`setPosition`, `resize`, `setFullscreen`); bounds are snapshotted at emit time |
| `nova:tray:action` | `{trayId:string,actionId:string}` | `novaOS.tray.onAction(cb)` receives the object | A tray menu item is clicked |
| `nova:shortcuts:triggered` | `{shortcutId:string,accelerator:string}` | `novaOS.shortcuts.onTriggered(cb)` receives the object | A registered global shortcut fires machine-wide |
| `nova:widgets:event` | `{widgetId:string,type:'click'\|'input'\|'change',action:string|null,field:string|null,value?:string,checked?:boolean}` | `novaOS.widgets.onAction(cb)` receives the object | A `[data-nova-action]`/`[data-nova-field]` interaction in a widget |
| `nova:device:geolocation:update` | `{watchId:string,position:{coords:{latitude:number,longitude:number,altitude:number|null,accuracy:number,altitudeAccuracy:number|null,heading:number|null,speed:number|null},timestamp:number}}` | `novaOS.geolocation.watchPosition(cb, options?)` receives the object | A watch poll produces a position fix |
| `nova:device:geolocation:geofence` | `{geofenceId:string,name:string|null,type:'enter'\|'exit',latitude:number,longitude:number,at:string}`; `at` is ISO 8601 | `novaOS.geolocation.onGeofence(cb)` receives the object | A tracked geofence transitions enter/exit (re-armed after the position clears the boundary) |
| `nova:device:geolocation:unwatched` | `{watchId:string,reason:'revoked'}` | `novaOS.geolocation` watch callbacks are cleared; the notice is informational | The watch's grant was revoked mid-watch; delivery stops at the next poll |
| `nova:background:taskStopped` | `{taskId:string,name:string|null,reason:string,at:string}`; `at` is ISO 8601 | `novaOS.background.onTaskStopped(cb)` receives the object | A background task stops (app `stopTask`, the pinned Stop badge) |
| `nova:autofill:query` | `{callId:string,type:string,origin:string|null,formFields:{name:string,type:string}[]}` | `novaOS.autofill.onQuery(cb)` receives the object | The trusted host autofill broker asks this provider to fill a form |

Remove listeners when no longer needed. APIs that provide an `off` callback
can use it to stop receiving events.

### 6.2 Subscribable OS-bus events (`nova:events:subscribe` allowlist)

Only documented event names can be subscribed to. Sensitive events require `system:events`; domain events may also require their associated permission.

| Event | Extra gate beyond `system:events` | Notes |
|---|---|---|
| `system:notification` | none (sensitive: `system:events`) | Allowlisted; no active `OS.events.emit` producer exists |
| `system:volumeChanged` | none | Active payload `{volume:number}` |
| `system:themeChanged` | none | Active payload `{theme:string|undefined}`; the `theme` property is emitted with value `undefined` when the setting is unset |
| `system:workspaceChanged`, `system:power`, `system:network` | none | Allowlisted; no active `OS.events.emit` producer exists |
| `system:sleep` | none (benign) | Active event with empty payload `{}` — emitted by the host power bridge when SessionManager suspends the session (and by NW.js's page-lifecycle `freeze` when the runtime delivers it) |
| `system:wake` | none (benign) | Active event with empty payload `{}` — the suspend counterpart, bridged from `session:resumed` (and NW.js `resume`) |
| `system:lock` | none (benign) | Active event with empty payload `{}` — bridged from `session:locked` when the session locks |
| `app:installed`, `app:uninstalled` | none (sensitive: `system:events`) | Active payload `{appId:string,name:string,version:string}` |
| `app:launched` | none (sensitive: `system:events`) | Active payload `{appId:string,name:string,launchCount:number}` |
| `mail:new` | `mail:read` | Active payload `{accountId:string,count:number,subject:string}` |
| `mail:updated` | `mail:read` | Active payload `{accountId:string,unreadCount:number}` |
| `calendar:reminder` | `calendar:read` | Allowlisted; no active `OS.events.emit` producer exists |
| `calendar:updated` | `calendar:read` | Active event with `data:undefined`; emitted after each calendar write |
| `contacts:updated` | `contacts:read` | Active event with `data:undefined`; emitted after each contacts write |
| `nova:net:ws:message` | `net:websocket` | Active payload `{appId:string,wsId:string,data:string|Blob}`; own-app sockets only |
| `nova:net:ws:error` | `net:websocket` | Active payload `{appId:string,wsId:string,error:string}`; own-app sockets only |
| `nova:net:ws:close` | `net:websocket` | Active payload `{appId:string,wsId:string,code:number,reason:string,clean:boolean}`; own-app sockets only |
| `nova:reg:changed` | `registry.read` | Active payload `{path:string,type:string|null,value:string|number|boolean|null|{[key:string]:string|number|boolean|null|(string|number|boolean|null)[]}|(string|number|boolean|null)[],appId?:string,source?:string}`; protected paths are suppressed |

App-to-app messages use `nova.ipc.broadcast`. Notification action clicks are retrieved with `consumeActions`.

---

## 7. Rate limits & quotas — consolidated

Rate limits and default budgets are listed below. Some limits may vary by app configuration.

### 7.1 Storage & data

| Area | Limit | Value | Notes |
|---|---|---|---|
| App storage quota | per (owner, app) | **256 MiB** (clamp 1 MiB – 2 GiB) | `STORAGE_FULL` `Storage quota exceeded` |
| Per-user ceiling | per user | **2 GiB** | `Account storage quota exceeded`, also `STORAGE_FULL` |
| Per-value cap | `nova:storage:set`, data restore/import | **5 MiB** (5,242,880 bytes) | `Value exceeds 5242880 byte limit`; per-key failures in data restore reported via `failedKeys` |
| Storage key format | `nova:storage:*` | `/^[\w\-. ]+$/` (no length cap) | slashes/colons rejected |
| Data export selector | `nova:data:export` | `keys` ≤ **1000** entries (or one `prefix`) | `keys is limited to 1000 entries per export` |
| Secrets | per app / value / key | **64 secrets**, **8 KB** per value (UTF-8), **128-character** keys | A new secret beyond the limit is rejected; replacing an existing key is allowed. |

### 7.2 IPC & networking

| Area | Limit | Value | Notes |
|---|---|---|---|
| IPC payload | app-ipc invoke/broadcast/reply data | **256 KB** (configurable from 1 KB to 8 MB) | `PAYLOAD_TOO_LARGE` `IPC payload exceeds the N KB limit` |
| App-IPC rate | per `(appId:type)` | **20/min** (invoke and broadcast tracked separately) | `Max 20 app IPC calls per minute` / `Max 20 app broadcasts per minute` |
| App-IPC invoke timeout | per request | **25 s** | `REMOTE_ERROR` `Target app did not respond before the IPC timeout` |
| IPC reply error strings | truncation | **500 chars** | |
| HTTP request body | `nova:net:fetch` | **16 MiB** (clamp 64 KB – 64 MiB) | base64 bodies decoded then measured; `PAYLOAD_TOO_LARGE` |
| XHR body cap | per request | **16 MiB** by default | Oversized requests reject rather than being truncated. |
| HTTP response body | bridged fetch | **8 MiB** max (stream-checked) | |
| App fetch timeout | `nova:net:fetch` | **15 s** | |
| Interactive timeout | Interactive operations | **10 min** | |
| WebSocket resources | per app | **4 open sockets**, 1 MiB frame, 30 sends/s, 10 s open timeout | |

### 7.3 Notifications

| Area | Limit | Value |
|---|---|---|
| New posts | per app | **10/min** (`Max 10 notifications per minute` / `Max 10 notification posts per minute`) |
| Tagged updates | per app | **60/min** (`Max 60 notification updates per minute`) — split so progress bars don't trip the spam limit |
| Channels | per app | **32** (`Max 32 channels per app`); channel id ≤ 64 (`^[a-zA-Z0-9_-]+$`), name ≤ 60; importance locked at creation |
| Title / body / actionLabel | per notification | **120 / 500 / 40** chars |
| Actions | per notification | **3** (id slug ≤ 40, label ≤ 40); function-typed actions dropped |
| Progress | per notification | Value from 0 to `max`; `max` is capped at **100000**. |
| Tag | per notification | ≤ 64 |
| Pending action clicks | per app | **20** |
| Stored / rendered | global | **100 stored / 50 rendered** |
| Icons | allowlist | 22 ids (§5.17) |
| Toast dwell | by importance | low = silent panel-only, default = 4 s, high = 8 s; actions force ≥ 8 s |

### 7.4 UI surfaces

| Area | Limit | Value |
|---|---|---|
| Taskbar badge | per app | **30/min** (`Max 30 badge updates per minute`); count **0–999** (0 = clear), text **1–4 chars** |
| Share sheets | per app | **5/min** (`Max 5 share sheets per minute`); text ≤ **4000** chars, title ≤ 120 |
| Share targets in sheet | per sheet | **6** (`SHARE_TARGET_SHEET_MAX`); inbound queue **8** (`SHARE_TARGET_QUEUE_MAX`) |
| Context menu | per call | **1–100** items; label ≤ 120, icon ≤ 64, shortcut ≤ 32 |
| Overlay | per call | html ≤ **100 000** chars, css ≤ **50 000**; render timeout **15 s**; event fields: action/field ≤ 100, value ≤ 4096, key ≤ 64 |
| Window title | per call | **200 chars** (sliced) |
| Window resize | per call | integers, minimum **100**, fallback **800×600** |
| Appearance updates | per app | **10/min** (`Max 10 appearance updates per minute`); 6 writable fields (`theme`, `accentColor`, `highContrast`, `reduceMotion`, `transparentSurfaces`, `novaStyle`); 7 themes; accentColor `#rrggbb` or null |
| Tray | per app | **1 icon**, **≤ 32 menu items** (id slug ≤ 64, label ≤ 100), tooltip ≤ 100; icon from the 22-id allowlist |
| Global shortcuts | per app | **16 accelerators**; reserved OS keys (Super/Meta/Cmd family, Escape) rejected; accelerator ≤ 64 chars |
| Widgets | per app | **4 widgets**; **30 updates/min**; html ≤ **100 000** chars, css ≤ **50 000**; event fields: action/field ≤ 100, value ≤ 4096 |
| App windows | per app | **8 open windows** (multi-window surface); setPosition requires finite coords and an own-window id |

### 7.5 Launches & prompts

| Area | Limit | Value |
|---|---|---|
| Cross-app launches, Home launches, and browser windows | per app | **30/min total, shared** across `nova:app:launch`, `nova:home:apps:launch`, and `nova:open-url` (`Max 30 cross-app launches per minute` / `Max 30 Home app launches per minute` / `Max 30 browser windows per minute`) |
| Default-app requests and deep links | per app | **12/min total, shared** (`Max 12 per minute`) across `nova:app:requestDefault`, `nova:app:openDefaultAppsSettings`, and `nova:home:openDefaultAppsSettings` |
| Permission prompts | per app+permission | **3 per 60 s** burst; cooldown **5 s base → 15 min cap** (denial streak capped at 20); excess requests auto-denied without a dialog; already-granted calls are never rate-limited; `retryAfterMs` example 30000 |
| Auth verification | per app | **5/min** (`Max 5 authentication verifications per minute`); the trusted PIN/passphrase/WebAuthn dialog; credentials never reach the app sandbox |

### 7.6 Filesystem & pickers

| Area | Limit | Value |
|---|---|---|
| fs watchers | per app | **8** (`Max 8 watchers per app`); poll **2000 ms**, debounce **300 ms**, push budget **60/min** (rate-limited events dropped, snapshot still advances); watcherId `^w_[a-z0-9_]{4,64}$` |
| Picker multi-select | per dialog | **25 files** (`PICKER_MULTI_MAX_FILES`, `LIMIT_REACHED`) |
| Picked file read/write | per file | **10 MB (10,000,000 bytes)** — read: `nova:files:open` `FILE_TOO_LARGE` (VFS pick) / `PICKER_ERROR` (host-path pick), `nova:sysdialog:open` `DIALOG_ERROR` (`Selected files are limited to 10 MB`; `nova:dialog:open` reads the sandbox VFS with no cap); write: `content must be a string up to 10 MB` (`nova:files:save` `INVALID_ARGS`) and `Saved files are limited to 10 MB` (`nova:files:save` `PICKER_ERROR` host-path write / `nova:sysdialog:save` `WRITE_ERROR`) |
| Picker `accept` | per dialog | array ≤ **20** entries × **64** chars (MIME or `.ext`), or one string ≤ **512** chars (unvalidated pass-through) |
| sysdialog fields | per call | title ≤ 100, `suggestedName` ≤ 255, `startPath` ≤ 4096 |
| Download | per call | **no byte cap** (the native save dialog is the control); dialog cap **5 min** |
| Retained file handles | per app | **32** (`Max 32 retained file handles per app`); only ids the user picked this session are retainable; rehydrated into `pickedFileIds` at the next launch |
| Geofences | per app | **16** (`Max 16 geofences per app`); minimum radius **50 m**; 1 active geolocation watch (poll 1000–60000 ms, default 5000) |
| Background tasks | per app | **4** (`An app may run at most 4 background tasks`); max wake extension **30 min** per wake cycle; task name 1–64 chars |

### 7.7 Alarms, push, events

| Area | Limit | Value |
|---|---|---|
| Alarms | per app | **32** (`Max 32 alarms per app`); `periodMinutes` ≥ **15**; `when` ≤ **1 year** ahead; name 1–**64** chars `^[\w.:\-]+$`; missed one-shot queue **8** (newest kept); timer delay clamp 2^31−1 ms |
| Push messages | inbound | title ≤ **200**, body ≤ **2000**, serialized `data` ≤ **4096 UTF-8 bytes**, id ≤ **64**, host queue **8**; server mailbox **64/token**, **7 days**, at-least-once retries; reconnect backoff 1/2/5/15 s |
| Push token | format | `nps_` + 16 CSPRNG bytes hex (`^nps_[0-9a-f]{32}$`); generation fails closed without CSPRNG |
| Event subscriptions | per sandbox | **1 per event name** (`ALREADY_SUBSCRIBED` on doubles); 18-name allowlist |
| fs:watch events | per app | 60/min (see §7.6) |

### 7.8 Registry quotas

| Area | Limit | Value |
|---|---|---|
| Path depth | per path | **16** (`MAX_DEPTH`) — deeper → `INVALID_ARGS` |
| Name length | per segment | **64** (`MAX_NAME_LENGTH`) |
| Value size | per value | **256 KB** (`MAX_VALUE_BYTES`) — `QUOTA_EXCEEDED` |

### 7.9 Background & scheduler

| Area | Limit | Value |
|---|---|---|
| Tier-1 wake sweep | global | every **15 min** (`WAKE_INTERVAL_MS`), no jitter |
| Tier-1 wake deadline | per wake | **10 s** (`WAKE_DEADLINE_MS`), then teardown (early finish via `wakeDone`) |
| NXF push-unit deadline | per successful launch | **10 s** (`PUSH_UNIT_DEADLINE_MS`), then the sandbox is destroyed; it cannot be extended |
| Tier-2 stay-alive | per session | unbounded for OS-page lifetime (pinned Terminate notification is the kill switch); `stayAlive` opt-in is session-only |

### 7.10 Text-to-speech

| Area | Limit | Value |
|---|---|---|
| Utterance text | per `nova:tts:speak` | **20,000** characters (`INVALID_ARGS` `text is limited to 20000 characters`) |
| Utterance queue | per app | **16** queued (`RESOURCE_LIMIT` `Too many utterances are queued`; the facade reports `audio-busy`) |
| Concurrent synthesis | host-wide | **4** speaking at once; further queued utterances wait their turn |
| Voice list | per `nova:tts:voices` | at most **500** voices; voice ids match `^[a-z0-9][a-z0-9+_-]{0,39}$` |
| `utteranceId` | per call | **1–64** characters |
| Prosody | per call | `rate` **0.1–10**, `pitch` **0–2**, `volume` **0–1** (clamped, not rejected) |
| Permission | — | none; not rate-limited per minute. Speech stops when the app's window closes |

---

## 8. Error codes

Common errors include `PERMISSION_DENIED`, `INVALID_ARGS`, `NOT_FOUND`, `TIMEOUT`, and `UNAVAILABLE`. The tables below list additional feature-specific errors.

### 8.1 General errors

| Code | Meaning |
|---|---|
| `PERMISSION_DENIED` | The required permission is missing or the feature is not available to the app. |
| `INVALID_ARGS` | A required value is missing or invalid. |
| `NOT_FOUND` | The requested file, app, or resource does not exist or is not accessible. |
| `TIMEOUT` | The operation did not complete before its deadline. |
| `UNAVAILABLE` | The feature or required OS service is unavailable. |
| `INTERNAL_ERROR` | An unexpected exception occurred while handling an app API request. |
| `TRANSPORT_ERROR` | The isolated-process bridge could not deliver or return an API message. |
| `UNKNOWN_API` | The requested raw IPC channel is not registered. |

### 8.2 Validation & arguments

| Code | API area | Trigger (representative message) |
|---|---|---|
| `INVALID_ARGS` | Various APIs | A required value is missing or invalid; see §5 rows |
| `INVALID_PAYLOAD` | iframe-runtime transport | `Payload must be JSON-serializable`; the request payload did not survive a JSON round trip |
| `INVALID_VALUE` | Registry API | value doesn't fit declared type |
| `INVALID_OPERATION` | `nova:fs:list`, `nova:fs:write` | `Path is not a folder` / `Cannot write to a folder` |
| `INVALID_STATE` | `nova:net:ws:send`; registry batches | socket not OPEN (`WebSocket is not open`); nested batch |
| `INVALID_ID` | calendar/contacts delete | `id must be a non-empty string` |
| `INVALID_EVENT` | `nova:calendar:write` | `Event must have a title and a YYYY-MM-DD date` |
| `INVALID_CONTACT` | `nova:contacts:write` | `Contact must have at least a name` |
| `UNSUPPORTED_TYPE` | `nova:files:open` | `Selected file is not available as text` |

### 8.3 Filesystem & files

| Code | Thrown by | Trigger |
|---|---|---|
| `NOT_FOUND` | fs family, ws:send, app launch/uninstall, reg:list, open-with, ipc invoke/reply | target missing (file, folder, socket, app, key, endpoint, pending call) |
| `PROTECTED_LOCATION` | `nova:fs:delete` | `System filesystem roots cannot be deleted` |
| `FILE_TOO_LARGE` | `nova:files:open` | picked file > 10 MB |
| `PICKER_ERROR` | `nova:files:open/save` | picker failure |
| `DIALOG_ERROR` | system dialogs and `nova:sysdialog:open` | host dialog failed to open or complete |
| `WRITE_ERROR` | `nova:sysdialog:save`, `nova:dialog:save` | write failure (`Failed to write file`) |
| `IO_ERROR` | `nova:download` | disk write / dialog failure |
| `LIMIT_REACHED` | `nova:sysdialog:open`, `nova:notifications:createChannel` | > 25 picked files / > 32 channels |
| `SANITIZE_FAILED` | `nova:overlay:show` | DOMPurify rejected the overlay |
| `RENDER_FAILED` | `nova:overlay:show` | render timeout (15 s) or load failure |
| `CANCELLED` | `nova:overlay:show`, context menu (as `{cancelled:true}` result) | `Overlay was closed before rendering completed` / user dismissed |

### 8.4 Storage & quotas

| Code | Thrown by | Trigger |
|---|---|---|
| `STORAGE_FULL` | `nova:storage:set` | value > 5 MiB; app quota (256 MiB); user ceiling (2 GiB) |
| `STORAGE_READ_FAILED` | `nova:storage:get` | app storage could not be read; distinct from an absent key |
| `STORAGE_QUOTA_UNAVAILABLE` | `nova:storage:set` | active account quota is missing or invalid; this is not an over-quota result |
| `QUOTA_EXCEEDED` | Registry API | value > 256 KB |
| `PAYLOAD_TOO_LARGE` | app-to-app IPC; `nova:net:fetch` | payload > 256 KB; base64 body > 16 MiB |
| `WIPE_ERROR` | `nova:system:data:clear` (host-only; see §5 Unavailable host APIs) | host-side app data clear failed; apps cannot invoke this channel |

### 8.5 Apps & packages

| Code | Thrown by | Trigger |
|---|---|---|
| `INVALID_PACKAGE` | `nova:app:install` | manifest missing id/name/version |
| `MALICIOUS_PACKAGE` | `nova:app:install` | a packaged file received an unsafe content-scanner verdict; all package files are checked, not only the entry point. `error.message` is `File "<relPath>" was flagged by scanner rule "<rule>" and installation was blocked: <reason>`; `<rule>` is a stable, locale-independent scanner rule id (for example `high-entropy`), and `<reason>` is the scanner-provided reason, or `matched a pattern associated with malicious files` when no reason is supplied. |
| `SCANNER_UNAVAILABLE` | `nova:app:install` | scanner service is missing; installation is refused (fail closed) with generic message `Package content scanner is unavailable; installation was refused` |
| `SCAN_FAILED` | `nova:app:install` | scanner threw while checking a file; installation is refused (fail closed). `error.message` is `Could not scan "<relPath>": <err.message || err>`, so it includes the relative filename and thrown error detail. |
| `UNVERIFIED` | `nova:app:install` | `Package has no integrity record — install manually via App Manager` |
| `TAMPERED` | `nova:app:install` | integrity verification failed — the recomputed `payloadHash`/`fileHashes` do not match the recorded block; the exact hashed bytes are specified in [`build.md`](build.md#the-integrity-block-and-payloaddhash) |
| `UNTRUSTED` | `nova:app:install` | signer not in trust store / revoked |
| `ALREADY_INSTALLED` | `nova:app:install` | existing install |
| `NOT_UNINSTALLABLE` | `nova:app:uninstall` | built-in / system-signed app |
| `UNINSTALL_FAILED` | `nova:app:uninstall` | registry uninstall failed |
| `LIBRARY_LOAD_FAILED` | `NovaLibraries.import` | library package, trust, dependency, or export verification failed |
| `APP_UNAVAILABLE` | NXF/isolated-process APIs | installed app is missing, revoked, or unavailable |
| `ERROR` | `nova:app:install`, storage, misc | generic handler failure |

### 8.6 Policy, rate & state

| Code | Thrown by | Trigger |
|---|---|---|
| `RATE_LIMITED` | launches, app-ipc, notifications, badge, appearance, share, alarms, secrets, fs:watch | see §7 for every budget and message |
| `POLICY_BLOCKED` | wallpaper/appearance settings, data restore | `Wallpaper changes are disabled by system policy`; `Appearance setting 'X' is blocked by system policy`; foreign data envelope |
| `ALREADY_SUBSCRIBED` | events/appearance subscribe | second subscription for the same name in one sandbox |
| `ALREADY_REGISTERED` | `nova:ipc:register` | endpoint already registered in this sandbox |
| `REMOTE_ERROR` | `nova:ipc:invoke` | provider replied with an error (string truncated 500 chars) |
| `NETWORK_ERROR` | `nova:net:fetch` | external proxy failure |
| `CONNECT_FAILED` | `nova:net:websocket` | socket errors or closes before opening |
| `RESOURCE_LIMIT` | `nova:net:websocket` | app already has the maximum number of concurrent sockets |
| `GEOLOCATION_ERROR` | `nova:device:geolocation` | position fix failed |
| `TIMEOUT` | `nova:device:geolocation` | location fix was not obtained before the timeout |
| `CLIPBOARD_UNAVAILABLE` | `nova:clipboard:write` | `Could not write to the system clipboard: <err>` |
| `SHARE_FAILED` | `nova:share` | chosen share action threw |
| `VPN_ROUTE_DENIED` | `nova:net:fetch`, `nova:net:websocket` | active app VPN policy blocks the requested destination |
| `VPN_ROUTE_UNAVAILABLE` | `nova:net:fetch`, `nova:net:websocket` | active app VPN route or proxy could not be established |
| `VPN_ENFORCEMENT_UNAVAILABLE` | `nova:vpn:register` | the host cannot enforce the app's VPN network boundary |
| `VPN_PROVIDER_ERROR` | `nova:vpn:register/remove/status` | VPN provider operation failed |
| `NOVA_ROOT_DENIED` | `window.NovaRoot.run()` / `requestSession()` | root authorization was denied (root mode off, missing `system:root` grant, or user cancelled) |
| `NOVA_SUDO_SETUP` | `window.NovaRoot.run()` | passwordless sudo is not configured for the OS account (password required or account not in sudoers) |
| `NOVA_SUDO_UNAVAILABLE` | `window.NovaRoot.run()` / `requestSession()` | no `sudo` executable is available on the device |

### 8.7 Registry engine codes (pass through `nova:reg:*`)

| Code | Trigger |
|---|---|
| `SUBTREE_NOT_EMPTY` | key delete without `recursive:true` |
| `INVALID_LINK`, `LINK_LOOP`, `LINK_CROSS_HIVE` | REG_LINK misuse (self-links, loops, cross-hive write-through) |
| `NAME_CONFLICT` | rename onto an existing name |
| `INVALID_STATE` | nested batch transactions |

### 8.8 Verbatim error messages by channel

The table below is the complete app-reachable `respondError` message set, grouped by channel. `<...>` marks a runtime value (an app id, path, key, error text, and so on); everything else is literal. Where a message is built from a template, the literal text and the placeholder are shown exactly. Messages produced by a lower-level service and forwarded verbatim (for example a provider's error string) are represented by their documented fallback text.

| Channel | Code | Exact message |
|---|---|---|
| `nova:admin:apps` | `PERMISSION_DENIED` | `This machine is not in admin mode — enable it in Settings first` |
| `nova:admin:apps` | `PERMISSION_DENIED` | `admin:apps permission required` |
| `nova:admin:apps` | `UNAVAILABLE` | `App registry not available` |
| `nova:admin:audit` | `PERMISSION_DENIED` | `This machine is not in admin mode — enable it in Settings first` |
| `nova:admin:audit` | `PERMISSION_DENIED` | `admin:audit permission required` |
| `nova:admin:audit` | `UNAVAILABLE` | `Audit request failed` |
| `nova:admin:audit` | `UNAVAILABLE` | `Failed to query audit log` |
| `nova:admin:system` | `INVALID_ARGS` | `settings object is required for action "set"` |
| `nova:admin:system` | `PERMISSION_DENIED` | `This machine is not in admin mode — enable it in Settings first` |
| `nova:admin:system` | `PERMISSION_DENIED` | `admin:system permission required` |
| `nova:admin:system` | `UNAVAILABLE` | `Admin system request failed` |
| `nova:admin:system` | `UNAVAILABLE` | `Failed to read security settings` |
| `nova:admin:system` | `UNAVAILABLE` | `Failed to update security settings` |
| `nova:admin:users` | `INVALID_ARGS` | `sessionId is required for action "revoke"` |
| `nova:admin:users` | `NOT_FOUND` | `Session not found` |
| `nova:admin:users` | `PERMISSION_DENIED` | `An administrator account is required for account management` |
| `nova:admin:users` | `PERMISSION_DENIED` | `Not permitted to revoke this session` |
| `nova:admin:users` | `PERMISSION_DENIED` | `This machine is not in admin mode — enable it in Settings first` |
| `nova:admin:users` | `PERMISSION_DENIED` | `admin:users permission required` |
| `nova:admin:users` | `PERMISSION_DENIED / NOT_FOUND / UNAVAILABLE` | `Account management request failed (<status>)` |
| `nova:admin:users` | `UNAVAILABLE` | `Account management request failed` |
| `nova:admin:users` | `UNAVAILABLE` | `Admin users request failed` |
| `nova:admin:users` | `UNAVAILABLE` | `Failed to list sessions` |
| `nova:admin:users` | `UNAVAILABLE` | `Failed to revoke session` |
| `nova:admin:users` | `UNAVAILABLE` | `No active session` |
| `nova:alarms:clear` | `INVALID_ARGS` | `a valid alarm name is required` |
| `nova:alarms:clear` | `PERMISSION_DENIED` | `system:schedule permission required` |
| `nova:alarms:create` | `INVALID_ARGS` | `name must be 1-64 characters of letters, digits, or . : _ -` |
| `nova:alarms:create` | `INVALID_ARGS` | `periodMinutes must be a number >= 15` |
| `nova:alarms:create` | `INVALID_ARGS` | `provide exactly one of when (future epoch ms) or periodMinutes (>= 15)` |
| `nova:alarms:create` | `INVALID_ARGS` | `when must be a future epoch-ms timestamp no more than a year out` |
| `nova:alarms:create` | `PERMISSION_DENIED` | `system:schedule permission required` |
| `nova:alarms:create` | `RATE_LIMITED` | `Max 32 alarms per app` |
| `nova:alarms:getAll` | `PERMISSION_DENIED` | `system:schedule permission required` |
| `nova:app:info` | `UNAVAILABLE` | `No app context` |
| `nova:app:install` | `ALREADY_INSTALLED` | `"<appName>" (<appId>) is already installed — install manually via App Manager to replace it` |
| `nova:app:install` | `ERROR` | `Unknown error` |
| `nova:app:install` | `INVALID_ARGS` | `package (a parsed .novaapp object) is required` |
| `nova:app:install` | `INVALID_PACKAGE` | `Missing required manifest fields (id, name, version)` |
| `nova:app:install` | `INVALID_PACKAGE` | `Package entry "<entry>" is missing from files` |
| `nova:app:install` | `INVALID_PACKAGE` | `Package file "<relPath>" is not encoded text` |
| `nova:app:install` | `MALICIOUS_PACKAGE` | `File "<relPath>" was flagged by scanner rule "<rule>" and installation was blocked: <reason>` |
| `nova:app:install` | `PERMISSION_DENIED` | `system:apps permission required` |
| `nova:app:install` | `SCANNER_UNAVAILABLE` | `Package content scanner is unavailable; installation was refused` |
| `nova:app:install` | `SCAN_FAILED` | `Could not scan "<relPath>": <error>` |
| `nova:app:install` | `TAMPERED` | `Package contents do not match their recorded integrity hashes — install manually via App Manager to review` |
| `nova:app:install` | `UNAVAILABLE` | `App registry not available` |
| `nova:app:install` | `UNAVAILABLE` | `Trust store not available` |
| `nova:app:install` | `UNTRUSTED` | `Install blocked — <reason>. Install manually via App Manager to review and confirm.` |
| `nova:app:install` | `UNVERIFIED` | `Package has no integrity record — install manually via App Manager` |
| `nova:app:launch` | `ERROR` | `Launch failed` |
| `nova:app:launch` | `INVALID_ARGS` | `appId is required` |
| `nova:app:launch` | `PERMISSION_DENIED` | `Developer Mode must be enabled to launch this app` |
| `nova:app:launch` | `PERMISSION_DENIED` | `system:app-launch permission required` |
| `nova:app:launch` | `RATE_LIMITED` | `Max 30 cross-app launches per minute` |
| `nova:app:launch` | `UNAVAILABLE` | `Window manager not available` |
| `nova:app:list` | `PERMISSION_DENIED` | `system:apps permission required` |
| `nova:app:list` | `UNAVAILABLE` | `App registry not available` |
| `nova:app:openDefaultAppsSettings` | `ERROR` | `Failed to open Settings` |
| `nova:app:openDefaultAppsSettings` | `PERMISSION_DENIED` | `system:apps permission required` |
| `nova:app:openDefaultAppsSettings` | `RATE_LIMITED` | `Max 12 per minute` |
| `nova:app:openDefaultAppsSettings` | `UNAVAILABLE` | `Window manager not available` |
| `nova:app:uninstall` | `INVALID_ARGS` | `An app cannot uninstall itself` |
| `nova:app:uninstall` | `INVALID_ARGS` | `appId is required` |
| `nova:app:uninstall` | `NOT_FOUND` | `No installed app with id <appId>` |
| `nova:app:uninstall` | `NOT_UNINSTALLABLE` | `"<appName>" is a built-in system app and cannot be uninstalled` |
| `nova:app:uninstall` | `NOT_UNINSTALLABLE` | `"<appName>" is a system app and cannot be uninstalled` |
| `nova:app:uninstall` | `PERMISSION_DENIED` | `system:apps permission required` |
| `nova:app:uninstall` | `UNAVAILABLE` | `App registry not available` |
| `nova:app:uninstall` | `UNINSTALL_FAILED` | `The app could not be fully uninstalled` |
| `nova:appearance:get` | `UNAVAILABLE` | `Appearance settings are not available` |
| `nova:appearance:set` | `INVALID_ARGS` | `Invalid value for appearance setting '<key>'` |
| `nova:appearance:set` | `INVALID_ARGS` | `Only theme, accentColor, highContrast, reduceMotion, transparentSurfaces, and novaStyle can be changed` |
| `nova:appearance:set` | `INVALID_ARGS` | `appearance must be an object of supported appearance preferences` |
| `nova:appearance:set` | `POLICY_BLOCKED` | `Appearance setting '<key>' is blocked by system policy` |
| `nova:appearance:set` | `RATE_LIMITED` | `Max 10 appearance updates per minute` |
| `nova:appearance:set` | `UNAVAILABLE` | `Appearance settings are not available` |
| `nova:appearance:subscribe` | `ALREADY_SUBSCRIBED` | `Already subscribed to appearance changes` |
| `nova:appearance:subscribe` | `UNAVAILABLE` | `Appearance change events are not available` |
| `nova:background:stay-alive` | `PERMISSION_DENIED` | `system:background:live permission required` |
| `nova:background:stay-alive` | `UNAVAILABLE` | `Sandbox not found` |
| `nova:badge:clear` | `PERMISSION_DENIED` | `system:badge permission required` |
| `nova:badge:set` | `INVALID_ARGS` | `count must be a number between 0 and 999` |
| `nova:badge:set` | `INVALID_ARGS` | `provide count (number 0-999) or text (1-4 characters)` |
| `nova:badge:set` | `INVALID_ARGS` | `text must be 1-4 characters after trimming` |
| `nova:badge:set` | `PERMISSION_DENIED` | `system:badge permission required` |
| `nova:badge:set` | `RATE_LIMITED` | `Max 30 badge updates per minute` |
| `nova:calendar:delete` | `INVALID_ID` | `id must be a non-empty string` |
| `nova:calendar:delete` | `PERMISSION_DENIED` | `calendar:delete permission required` |
| `nova:calendar:read` | `PERMISSION_DENIED` | `calendar:read permission required` |
| `nova:calendar:write` | `INVALID_EVENT` | `Event must have a title and a YYYY-MM-DD date` |
| `nova:calendar:write` | `PERMISSION_DENIED` | `calendar:write permission required` |
| `nova:clipboard:read` | `PERMISSION_DENIED` | `clipboard:read permission required for clipboard access` |
| `nova:clipboard:write` | `PERMISSION_DENIED` | `clipboard:write permission required for clipboard access` |
| `nova:contacts:delete` | `INVALID_ID` | `id must be a non-empty string` |
| `nova:contacts:delete` | `PERMISSION_DENIED` | `contacts:delete permission required` |
| `nova:contacts:read` | `PERMISSION_DENIED` | `contacts:read permission required` |
| `nova:contacts:write` | `INVALID_CONTACT` | `Contact must have at least a name` |
| `nova:contacts:write` | `PERMISSION_DENIED` | `contacts:write permission required` |
| `nova:context-menu:show` | `INVALID_ARGS` | `A context menu must contain a selectable item` |
| `nova:context-menu:show` | `INVALID_ARGS` | `A context menu requires finite coordinates and 1-100 items` |
| `nova:context-menu:show` | `INVALID_ARGS` | `Each context menu item must be an object` |
| `nova:context-menu:show` | `INVALID_ARGS` | `Invalid context menu item` |
| `nova:context-menu:show` | `PERMISSION_DENIED` | `sandbox:nested-webview permission required` |
| `nova:context-menu:show` | `UNAVAILABLE` | `Host context menus are unavailable` |
| `nova:data:backup` | `ERROR` | `Failed to back up app data` |
| `nova:data:export` | `ERROR` | `Failed to export app data` |
| `nova:data:export` | `INVALID_ARGS` | `keys is limited to 1000 entries per export` |
| `nova:data:export` | `INVALID_ARGS` | `provide keys (array of storage keys) or prefix (key prefix) — for everything, use nova:data:backup` |
| `nova:data:import` | `ERROR` | `Failed to import app data` |
| `nova:data:import` | `INVALID_ARGS` | `envelope kind mismatch: expected 'export', got '<kind>'` |
| `nova:data:import` | `INVALID_ARGS` | `envelope must be a data envelope produced by nova.data.export or nova.data.backup` |
| `nova:data:import` | `INVALID_ARGS` | `envelope.storage must be an object of key/value pairs` |
| `nova:data:import` | `POLICY_BLOCKED` | `envelope belongs to a different app — envelopes only restore into their own app` |
| `nova:data:restore` | `ERROR` | `Failed to restore app data` |
| `nova:data:restore` | `INVALID_ARGS` | `envelope kind mismatch: expected 'backup', got '<kind>'` |
| `nova:data:restore` | `INVALID_ARGS` | `envelope must be a data envelope produced by nova.data.export or nova.data.backup` |
| `nova:data:restore` | `INVALID_ARGS` | `envelope.storage must be an object of key/value pairs` |
| `nova:data:restore` | `POLICY_BLOCKED` | `envelope belongs to a different app — envelopes only restore into their own app` |
| `nova:device:camera` | `PERMISSION_DENIED` | `device:camera permission required` |
| `nova:device:geolocation` | `GEOLOCATION_ERROR` | `Geolocation error` |
| `nova:device:geolocation` | `GEOLOCATION_ERROR` | `Native location helper returned invalid JSON` |
| `nova:device:geolocation` | `GEOLOCATION_ERROR` | `Native location helper returned invalid coordinates` |
| `nova:device:geolocation` | `INVALID_ARGS` | `Geolocation options must be an object` |
| `nova:device:geolocation` | `INVALID_ARGS` | `Geolocation timeout must be a non-negative number` |
| `nova:device:geolocation` | `INVALID_ARGS` | `enableHighAccuracy must be a boolean` |
| `nova:device:geolocation` | `PERMISSION_DENIED` | `device:geolocation permission required` |
| `nova:device:geolocation` | `TIMEOUT` | `Geolocation request timed out` |
| `nova:device:geolocation` | `TIMEOUT` | `No native location fix was available within <ms> ms` |
| `nova:device:geolocation` | `UNAVAILABLE` | `Geolocation not available` |
| `nova:device:geolocation` | `UNAVAILABLE` | `Native location request failed` |
| `nova:device:microphone` | `PERMISSION_DENIED` | `device:microphone permission required` |
| `nova:dialog:open` | `INVALID_ARGS` | `accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")` |
| `nova:download` | `INVALID_ARGS` | `base64Data is not valid base64` |
| `nova:download` | `INVALID_ARGS` | `base64Data is required` |
| `nova:download` | `IO_ERROR` | `Failed to write file` |
| `nova:download` | `IO_ERROR` | `Save dialog failed` |
| `nova:download` | `TIMEOUT` | `Save dialog timed out` |
| `nova:download` | `UNAVAILABLE` | `Could not load fs module: <error>` |
| `nova:download` | `UNAVAILABLE` | `Node fs module not available in this context` |
| `nova:download` | `UNAVAILABLE` | `SystemDialogs not loaded` |
| `nova:email:open-link` | `ERROR` | `Could not open Browser` |
| `nova:email:open-link` | `INVALID_ARGS` | `A valid HTTP(S) URL is required` |
| `nova:email:open-link` | `INVALID_ARGS` | `Only credential-free HTTP(S) links can be opened` |
| `nova:email:open-link` | `PERMISSION_DENIED` | `Email link bridge denied` |
| `nova:email:open-link` | `UNAVAILABLE` | `Browser could not be opened` |
| `nova:events:subscribe` | `ALREADY_SUBSCRIBED` | `Already subscribed to '<event>'` |
| `nova:events:subscribe` | `INVALID_ARGS` | `Event '<event>' is not in the subscribable allowlist` |
| `nova:events:subscribe` | `INVALID_ARGS` | `event name is required` |
| `nova:events:subscribe` | `PERMISSION_DENIED` | `<permission> permission required to subscribe to '<event>'` |
| `nova:events:subscribe` | `PERMISSION_DENIED` | `system:events permission required` |
| `nova:events:subscribe` | `UNAVAILABLE` | `Event bus not available` |
| `nova:files:open` | `FILE_TOO_LARGE` | `Selected files are limited to 10 MB` |
| `nova:files:open` | `INVALID_ARGS` | `accept must be an array of at most 20 MIME types and/or file extensions (e.g. ".json")` |
| `nova:files:open` | `PERMISSION_DENIED` | `Selected file is outside this app\'s accessible files` |
| `nova:files:open` | `PICKER_ERROR` | `Could not open the selected file` |
| `nova:files:open` | `PICKER_ERROR` | `Selected files are limited to 10 MB` |
| `nova:files:open` | `UNAVAILABLE` | `File picker is not available` |
| `nova:files:open` | `UNSUPPORTED_TYPE` | `Selected file is not available as text` |
| `nova:files:save` | `INVALID_ARGS` | `Invalid file content` |
| `nova:files:save` | `INVALID_ARGS` | `content must be a string up to 10 MB` |
| `nova:files:save` | `PERMISSION_DENIED` | `Selected file is outside the accessible files` |
| `nova:files:save` | `PERMISSION_DENIED` | `Selected folder is outside the accessible files` |
| `nova:files:save` | `PICKER_ERROR` | `Could not save the selected file` |
| `nova:files:save` | `PICKER_ERROR` | `Saved files are limited to 10 MB` |
| `nova:files:save` | `UNAVAILABLE` | `File picker is not available` |
| `nova:files:save` | `UNAVAILABLE` | `User confirmation is required to overwrite a shared file` |
| `nova:fs:delete` | `NOT_FOUND` | `File not found` |
| `nova:fs:delete` | `PERMISSION_DENIED` | `Delete app-owned files directly; shared files must be selected by the user or require fs:access` |
| `nova:fs:delete` | `PROTECTED_LOCATION` | `System filesystem roots cannot be deleted` |
| `nova:fs:delete` | `UNAVAILABLE` | `User confirmation is required to delete a shared file` |
| `nova:fs:list` | `INVALID_OPERATION` | `Path is not a folder` |
| `nova:fs:list` | `NOT_FOUND` | `Folder not found` |
| `nova:fs:list` | `PERMISSION_DENIED` | `List app-owned files directly; shared files are available through the file picker or scoped media grants` |
| `nova:fs:mkdir` | `INVALID_ARGS` | `name is required` |
| `nova:fs:mkdir` | `NOT_FOUND` | `Parent folder not found` |
| `nova:fs:mkdir` | `PERMISSION_DENIED` | `Folders can only be created in app-owned storage unless fs:access is enabled` |
| `nova:fs:mkdir` | `PERMISSION_DENIED` | `shared:/media: roots cannot address app data` |
| `nova:fs:move` | `NOT_FOUND` | `Destination folder not found` |
| `nova:fs:move` | `NOT_FOUND` | `File not found` |
| `nova:fs:move` | `PERMISSION_DENIED` | `Destination folder is outside this app\'s data directory` |
| `nova:fs:move` | `PERMISSION_DENIED` | `Move app-owned files directly; shared files must be selected by the user or require fs:access` |
| `nova:fs:move` | `PERMISSION_DENIED` | `shared:/media: roots cannot address app data` |
| `nova:fs:move` | `UNAVAILABLE` | `User confirmation is required to move a shared file` |
| `nova:fs:read` | `NOT_FOUND` | `File or folder not found` |
| `nova:fs:read` | `PERMISSION_DENIED` | `App-owned files need no grant; shared files require a media read grant, a user-picked file, or fs:access` |
| `nova:fs:read` | `PERMISSION_DENIED` | `List app-owned files directly; shared files are available through the file picker or scoped media grants` |
| `nova:fs:rename` | `INVALID_ARGS` | `name is required` |
| `nova:fs:rename` | `NOT_FOUND` | `File not found` |
| `nova:fs:rename` | `PERMISSION_DENIED` | `Rename app-owned files directly; shared files must be selected by the user or require fs:access` |
| `nova:fs:rename` | `UNAVAILABLE` | `User confirmation is required to rename a shared file` |
| `nova:fs:stat` | `NOT_FOUND` | `File not found` |
| `nova:fs:stat` | `PERMISSION_DENIED` | `Shared file metadata requires fs:metadata or the matching media read grant` |
| `nova:fs:watch` | `INVALID_ARGS` | `path is required` |
| `nova:fs:watch` | `NOT_FOUND` | `File or folder not found` |
| `nova:fs:watch` | `PERMISSION_DENIED` | `fs:watch permission required` |
| `nova:fs:watch` | `PERMISSION_DENIED` | `watching requires the same access as reading: app-owned paths need no grant, shared paths need the nova:fs:read grants` |
| `nova:fs:watch` | `RATE_LIMITED` | `Max 8 watchers per app` |
| `nova:fs:write` | `INVALID_ARGS` | `Content is not JSON-serializable: <error>` |
| `nova:fs:write` | `INVALID_ARGS` | `content is required` |
| `nova:fs:write` | `INVALID_ARGS` | `path and content are required` |
| `nova:fs:write` | `INVALID_OPERATION` | `Cannot write to a folder` |
| `nova:fs:write` | `NOT_FOUND` | `Parent folder not found` |
| `nova:fs:write` | `NOT_FOUND` | `Selected file no longer exists` |
| `nova:fs:write` | `PERMISSION_DENIED` | `New files can only be created in app-owned storage unless fs:access is enabled` |
| `nova:fs:write` | `PERMISSION_DENIED` | `Write app-owned files directly; shared files must be selected by the user or require fs:access` |
| `nova:fs:write` | `PERMISSION_DENIED` | `shared:/media: roots cannot address app data` |
| `nova:fs:write` | `UNAVAILABLE` | `User confirmation is required to modify a shared file` |
| `nova:home:apps:launch` | `ERROR` | `Launch failed` |
| `nova:home:apps:launch` | `INVALID_ARGS` | `appId is required` |
| `nova:home:apps:launch` | `NOT_FOUND` | `App is not registered` |
| `nova:home:apps:launch` | `PERMISSION_DENIED` | `Developer Mode must be enabled to launch this app` |
| `nova:home:apps:launch` | `PERMISSION_DENIED` | `Only the currently selected Home app can launch apps` |
| `nova:home:apps:launch` | `PERMISSION_DENIED` | `system:app-launch permission required for this app` |
| `nova:home:apps:launch` | `RATE_LIMITED` | `Max 30 Home app launches per minute` |
| `nova:home:apps:launch` | `UNAVAILABLE` | `Window manager not available` |
| `nova:home:apps:list` | `PERMISSION_DENIED` | `Only the currently selected Home app can list apps` |
| `nova:home:apps:list` | `UNAVAILABLE` | `App registry not available` |
| `nova:home:openDefaultAppsSettings` | `ERROR` | `Failed to open Home settings` |
| `nova:home:openDefaultAppsSettings` | `PERMISSION_DENIED` | `Only the currently selected Home app can open Home settings` |
| `nova:home:openDefaultAppsSettings` | `RATE_LIMITED` | `Max 12 per minute` |
| `nova:home:openDefaultAppsSettings` | `UNAVAILABLE` | `Window manager not available` |
| `nova:ipc:broadcast` | `INVALID_ARGS` | `A valid broadcast action is required` |
| `nova:ipc:broadcast` | `INVALID_ARGS` | `IPC payload exceeds the 256 KB limit` |
| `nova:ipc:broadcast` | `INVALID_ARGS` | `IPC payload is not JSON-serializable: <error>` |
| `nova:ipc:broadcast` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:broadcast` | `RATE_LIMITED` | `Max 20 app broadcasts per minute` |
| `nova:ipc:broadcast:subscribe` | `PERMISSION_DENIED` | `Broadcast action must be declared in manifest.ipc.receives` |
| `nova:ipc:broadcast:subscribe` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:broadcast:subscribe` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:ipc:invoke` | `INVALID_ARGS` | `IPC payload exceeds the 256 KB limit` |
| `nova:ipc:invoke` | `INVALID_ARGS` | `IPC payload is not JSON-serializable: <error>` |
| `nova:ipc:invoke` | `INVALID_ARGS` | `targetAppId and a valid endpoint are required` |
| `nova:ipc:invoke` | `NOT_FOUND` | `Target app does not export this endpoint` |
| `nova:ipc:invoke` | `PERMISSION_DENIED` | `Target app has not enabled apps:communicate` |
| `nova:ipc:invoke` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:invoke` | `RATE_LIMITED` | `Max 20 app IPC calls per minute` |
| `nova:ipc:invoke` | `REMOTE_ERROR` | `An app sandbox closed before the IPC request completed` |
| `nova:ipc:invoke` | `REMOTE_ERROR` | `Target app did not respond before the IPC timeout` |
| `nova:ipc:invoke` | `UNAVAILABLE` | `Target endpoint is not running` |
| `nova:ipc:register` | `ALREADY_REGISTERED` | `Endpoint is already registered` |
| `nova:ipc:register` | `INVALID_ARGS` | `endpoint must be a valid service: or provider: name` |
| `nova:ipc:register` | `PERMISSION_DENIED` | `Endpoint is not declared in manifest.ipc.exports` |
| `nova:ipc:register` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:register` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:ipc:reply` | `NOT_FOUND` | `IPC request is no longer active` |
| `nova:ipc:reply` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:unregister` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:mail:delete` | `INVALID_ARGS` | `uids array is required` |
| `nova:mail:delete` | `PERMISSION_DENIED` | `mail:delete permission required` |
| `nova:mail:delete` | `UNAVAILABLE` | `Mail delete request failed` |
| `nova:mail:read` | `INVALID_ARGS` | `query is required for action "search"` |
| `nova:mail:read` | `INVALID_ARGS` | `uid is required for action "message"` |
| `nova:mail:read` | `PERMISSION_DENIED` | `mail:read permission required` |
| `nova:mail:read` | `UNAVAILABLE` | `Mail read request failed` |
| `nova:mail:send` | `INVALID_ARGS` | `smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)` |
| `nova:mail:send` | `INVALID_ARGS` | `to is required` |
| `nova:mail:send` | `PERMISSION_DENIED` | `mail:send permission required` |
| `nova:mail:send` | `UNAVAILABLE` | `Send failed` |
| `nova:mail:send` | `UNAVAILABLE` | `Send request failed` |
| `nova:mail:session` | `INVALID_ARGS` | `Plaintext connections are not supported` |
| `nova:mail:session` | `INVALID_ARGS` | `Unknown session action` |
| `nova:mail:session` | `INVALID_ARGS` | `type, host, user and pass are required` |
| `nova:mail:session` | `PERMISSION_DENIED` | `mail:write permission required` |
| `nova:mail:session` | `UNAVAILABLE` | `Connect failed (<status>)` |
| `nova:mail:session` | `UNAVAILABLE` | `Disconnect failed (<status>)` |
| `nova:mail:session` | `UNAVAILABLE` | `Mail session request failed` |
| `nova:mail:session` | `UNAVAILABLE` | `Restore failed (<status>)` |
| `nova:mail:write` | `INVALID_ARGS` | `dest is required for op "move"` |
| `nova:mail:write` | `INVALID_ARGS` | `html string is required for action "preview"` |
| `nova:mail:write` | `INVALID_ARGS` | `uids array is required` |
| `nova:mail:write` | `PERMISSION_DENIED` | `mail:write permission required` |
| `nova:mail:write` | `UNAVAILABLE` | `Mail batch request failed` |
| `nova:mail:write` | `UNAVAILABLE` | `Mail write request failed` |
| `nova:mail:write` | `UNAVAILABLE` | `Preview request failed` |
| `nova:media:query` | `INTERNAL_ERROR` | `Media query limit must be a positive integer` |
| `nova:media:query` | `INTERNAL_ERROR` | `Media query offset must be a non-negative integer` |
| `nova:media:query` | `INTERNAL_ERROR` | `Media query options must be an object` |
| `nova:media:query` | `INTERNAL_ERROR` | `Media type must be all, image, audio, or video` |
| `nova:media:query` | `INVALID_ARGS` | `type must be all, image, audio, or video` |
| `nova:media:query` | `PERMISSION_DENIED` | `Media queries require a matching media-read grant, fs:metadata, or fs:access` |
| `nova:media:query` | `UNAVAILABLE` | `NovaByte MediaStore is unavailable` |
| `nova:nested-webview` | `INTERNAL_ERROR` | `Webview operation failed` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid nested webview bounds` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid nested webview id` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid page-find query or options` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid stop-finding action` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid user-agent string` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid webview script` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid zoom factor` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid zoom mode` |
| `nova:nested-webview` | `INVALID_ARGS` | `Unsupported nested webview operation` |
| `nova:nested-webview` | `NOT_FOUND` | `Nested webview does not exist` |
| `nova:nested-webview` | `NOT_FOUND` | `Popup request has expired` |
| `nova:nested-webview` | `NOT_FOUND` | `Popup request or nested webview does not exist` |
| `nova:nested-webview` | `PERMISSION_DENIED` | `Attribute is not available on nested webviews` |
| `nova:nested-webview` | `PERMISSION_DENIED` | `The app needs the matching network permission to navigate this webview` |
| `nova:nested-webview` | `PERMISSION_DENIED` | `sandbox:nested-webview permission required` |
| `nova:nested-webview` | `UNAVAILABLE` | `<command> is not supported by this webview` |
| `nova:nested-webview` | `UNAVAILABLE` | `App window is unavailable` |
| `nova:nested-webview` | `UNAVAILABLE` | `NovaByte System Webview service is unavailable` |
| `nova:nested-webview` | `UNAVAILABLE` | `Page find is not supported by this webview` |
| `nova:nested-webview` | `UNAVAILABLE` | `User-agent overrides are not supported by this webview` |
| `nova:net:fetch` | `INVALID_ARGS` | `Cloud metadata endpoints are not reachable from apps` |
| `nova:net:fetch` | `INVALID_ARGS` | `HTTPS is required for external network requests` |
| `nova:net:fetch` | `INVALID_ARGS` | `Invalid URL` |
| `nova:net:fetch` | `INVALID_ARGS` | `Invalid base64 request body` |
| `nova:net:fetch` | `INVALID_ARGS` | `Method not allowed: <method>` |
| `nova:net:fetch` | `INVALID_ARGS` | `Only http and https URLs are allowed` |
| `nova:net:fetch` | `INVALID_ARGS` | `Unsupported request body encoding` |
| `nova:net:fetch` | `INVALID_ARGS` | `url is required` |
| `nova:net:fetch` | `NETWORK_ERROR` | `Proxy request failed (<status>)` |
| `nova:net:fetch` | `PAYLOAD_TOO_LARGE` | `Binary request body exceeds the 16 MiB limit` |
| `nova:net:fetch` | `PAYLOAD_TOO_LARGE` | `Response exceeds the 8388608 byte limit` |
| `nova:net:fetch` | `PERMISSION_DENIED` | `<permission> permission required` |
| `nova:net:fetch` | `PERMISSION_DENIED` | `Direct access to host API routes is not available to apps — use the nova IPC bridge instead` |
| `nova:net:fetch` | `TIMEOUT` | `Request timed out after 15000 ms` |
| `nova:net:fetch` | `TIMEOUT / NETWORK_ERROR` | `Request timed out after 15000 ms` |
| `nova:net:fetch` | `VPN_ROUTE_DENIED` | `Internal destinations are unavailable while this app VPN is active` |
| `nova:net:fetch` | `VPN_ROUTE_UNAVAILABLE` | `Cannot authenticate this app to the VPN network proxy` |
| `nova:net:websocket` | `CONNECT_FAILED` | `WebSocket closed before opening` |
| `nova:net:websocket` | `CONNECT_FAILED` | `WebSocket connection failed before opening` |
| `nova:net:websocket` | `INVALID_ARGS` | `Cloud metadata endpoints are not reachable from apps` |
| `nova:net:websocket` | `INVALID_ARGS` | `Credentials in WebSocket URLs are not allowed` |
| `nova:net:websocket` | `INVALID_ARGS` | `Invalid WebSocket URL` |
| `nova:net:websocket` | `INVALID_ARGS` | `Only ws and wss URLs are allowed` |
| `nova:net:websocket` | `INVALID_ARGS` | `Unknown error` |
| `nova:net:websocket` | `INVALID_ARGS` | `WSS is required for external WebSocket connections` |
| `nova:net:websocket` | `INVALID_ARGS` | `url is required` |
| `nova:net:websocket` | `PERMISSION_DENIED` | `net:internal permission required for private or first-party WebSocket destinations` |
| `nova:net:websocket` | `PERMISSION_DENIED` | `net:websocket permission required` |
| `nova:net:websocket` | `RESOURCE_LIMIT` | `An app may have at most 4 open WebSockets` |
| `nova:net:websocket` | `TIMEOUT` | `WebSocket did not open within 10000 ms` |
| `nova:net:websocket` | `UNAVAILABLE` | `WebSocket not supported` |
| `nova:net:websocket` | `VPN_ROUTE_DENIED` | `Internal destinations are unavailable while this app VPN is active` |
| `nova:net:websocket` | `VPN_ROUTE_UNAVAILABLE` | `Could not establish this WebSocket through the active VPN` |
| `nova:net:ws:send` | `INVALID_ARGS` | `wsId is required` |
| `nova:net:ws:send` | `INVALID_STATE` | `Failed to send` |
| `nova:net:ws:send` | `INVALID_STATE` | `WebSocket is not open` |
| `nova:net:ws:send` | `NOT_FOUND` | `WebSocket connection not found` |
| `nova:net:ws:send` | `PAYLOAD_TOO_LARGE` | `WebSocket frame exceeds 1048576 bytes` |
| `nova:net:ws:send` | `RATE_LIMITED` | `An app may send at most 30 WebSocket frames per second` |
| `nova:net:ws:send` | `UNAVAILABLE` | `WebSocket not supported` |
| `nova:notifications:cancel` | `INVALID_ARGS` | `either tag or id is required` |
| `nova:notifications:cancel` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:cancel` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:cancelAll` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:cancelAll` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:clear` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:clear` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:consumeActions` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:consumeActions` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:createChannel` | `INVALID_ARGS` | `channel id must match /^[a-zA-Z0-9_-]+$/ and be <= 64 chars` |
| `nova:notifications:createChannel` | `INVALID_ARGS` | `channel requires a non-empty name (<= 60 chars)` |
| `nova:notifications:createChannel` | `LIMIT_REACHED` | `Max 32 channels per app` |
| `nova:notifications:createChannel` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:createChannel` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:post` | `INVALID_ARGS` | `Unknown notification channel '<channelId>' — create it first (nova:notifications:createChannel) or declare notifications.channels in the manifest` |
| `nova:notifications:post` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:post` | `RATE_LIMITED` | `Max 10 notification posts per minute` |
| `nova:notifications:post` | `RATE_LIMITED` | `Max 60 notification updates per minute` |
| `nova:notifications:post` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:show` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:show` | `RATE_LIMITED` | `Max 10 notifications per minute` |
| `nova:notifications:show` | `UNAVAILABLE` | `Notification service not available` |
| `nova:open-url` | `ERROR` | `Could not open the OS default browser app` |
| `nova:open-url` | `INVALID_ARGS` | `A valid HTTP(S) URL is required` |
| `nova:open-url` | `INVALID_ARGS` | `Only credential-free HTTP(S) links can be opened` |
| `nova:open-url` | `RATE_LIMITED` | `Max 30 browser windows per minute` |
| `nova:open-url` | `UNAVAILABLE` | `No default browser app could be opened` |
| `nova:open-url` | `UNAVAILABLE` | `OS URL service not available` |
| `nova:open-with` | `ERROR` | `Could not open the file chooser` |
| `nova:open-with` | `INVALID_ARGS` | `A fileId is required` |
| `nova:open-with` | `NOT_FOUND` | `File is unavailable to this app` |
| `nova:open-with` | `UNAVAILABLE` | `Open with chooser is unavailable` |
| `nova:overlay:show` | `CANCELLED` | `Overlay was closed before rendering completed` |
| `nova:overlay:show` | `INVALID_ARGS` | `Overlay HTML and CSS must be strings within the size limits` |
| `nova:overlay:show` | `INVALID_ARGS` | `Overlay bounds require finite coordinates and positive dimensions` |
| `nova:overlay:show` | `PERMISSION_DENIED` | `sandbox:nested-webview permission required` |
| `nova:overlay:show` | `RENDER_FAILED` | `Could not load the host overlay document` |
| `nova:overlay:show` | `RENDER_FAILED` | `Could not render app overlay` |
| `nova:overlay:show` | `RENDER_FAILED` | `Timed out while loading the host overlay` |
| `nova:overlay:show` | `SANITIZE_FAILED` | `Could not sanitize overlay HTML` |
| `nova:overlay:show` | `UNAVAILABLE` | `Host app overlays are unavailable` |
| `nova:permission-rate-limited` | `ERROR` | `Rate limit check failed` |
| `nova:permission-rate-limited` | `INVALID_ARGS` | `permission is required` |
| `nova:push:register` | `PERMISSION_DENIED` | `push:receive permission required` |
| `nova:push:unregister` | `PERMISSION_DENIED` | `push:receive permission required` |
| `nova:ready` | `UNAVAILABLE` | `No app context for ready handshake` |
| `nova:reg:delete` | `PERMISSION_DENIED` | `key ACL denies write: <reason>` |
| `nova:reg:export` | `PERMISSION_DENIED` | `key ACL denies read: <reason>` |
| `nova:reg:get` | `PERMISSION_DENIED` | `HKNS/security is only readable with registry.system` |
| `nova:reg:get` | `PERMISSION_DENIED` | `key ACL denies read: <reason>` |
| `nova:reg:import` | `PERMISSION_DENIED` | `key ACL denies write: <reason>` |
| `nova:reg:list` | `PERMISSION_DENIED` | `key ACL denies read: <reason>` |
| `nova:reg:set` | `PERMISSION_DENIED` | `HKND requires Developer Mode` |
| `nova:reg:set` | `PERMISSION_DENIED` | `HKNS/security is only writable with registry.system` |
| `nova:reg:set` | `PERMISSION_DENIED` | `key ACL denies write: <reason>` |
| `nova:reg:set` | `PERMISSION_DENIED` | `unsupported hive` |
| `nova:reg:set` | `PERMISSION_DENIED` | `writing HKNU requires registry.system` |
| `nova:request-permission` | `ERROR` | `Permission request failed` |
| `nova:request-permission` | `INVALID_ARGS` | `permission is required` |
| `nova:secrets:delete` | `PERMISSION_DENIED` | `secrets:store permission required` |
| `nova:secrets:get` | `PERMISSION_DENIED` | `secrets:store permission required` |
| `nova:secrets:keys` | `PERMISSION_DENIED` | `secrets:store permission required` |
| `nova:secrets:set` | `INVALID_ARGS` | `invalid appId` |
| `nova:secrets:set` | `INVALID_ARGS` | `secret key must be 1-128 characters with no control characters` |
| `nova:secrets:set` | `INVALID_ARGS` | `secret value is limited to 8192 bytes` |
| `nova:secrets:set` | `INVALID_ARGS` | `secret value must be a string` |
| `nova:secrets:set` | `PERMISSION_DENIED` | `secrets:store permission required` |
| `nova:secrets:set` | `RATE_LIMITED` | `Max 64 secrets per app` |
| `nova:settings:get` | `INVALID_ARGS` | `key is required` |
| `nova:settings:get` | `PERMISSION_DENIED` | `Settings key '<key>' is not readable by apps` |
| `nova:settings:get` | `PERMISSION_DENIED` | `system:info permission required` |
| `nova:settings:set` | `INVALID_ARGS` | `Unknown wallpaperId '<value>' — use a preset id (see WallpaperService.getPresets()) or null to clear` |
| `nova:settings:set` | `INVALID_ARGS` | `customWallpaper must be a string image URL (data: URL) or null to clear` |
| `nova:settings:set` | `INVALID_ARGS` | `wallpaperId must be a preset id string (stock-blue, stock-dark, …) or null` |
| `nova:share` | `INVALID_ARGS` | `Share requires text, a URL, or a readable file; text is limited to 4000 characters` |
| `nova:share` | `INVALID_ARGS` | `fileId must be a string up to 200 characters` |
| `nova:share` | `INVALID_ARGS` | `url must be a credential-free HTTP(S) URL` |
| `nova:share` | `NOT_FOUND` | `File is unavailable to this app` |
| `nova:share` | `PAYLOAD_TOO_LARGE` | `Shared files are limited to 25 MiB` |
| `nova:share` | `PERMISSION_DENIED` | `The app cannot read this file` |
| `nova:share` | `RATE_LIMITED` | `Max 5 share sheets per minute` |
| `nova:share` | `UNAVAILABLE` | `Share sheet is not available` |
| `nova:speech:start` | `INVALID_ARGS` | `sessionId is required` |
| `nova:speech:start` | `LANGUAGE_UNSUPPORTED` | `Only English speech recognition is installed` |
| `nova:speech:start` | `PERMISSION_DENIED` | `device:microphone permission required` |
| `nova:speech:start` | `RESOURCE_LIMIT` | `Speech recognition is already in use` |
| `nova:speech:start` | `UNAVAILABLE` | `<spawn error message, else Speech recognizer could not start>` |
| `nova:tts:speak` | `INVALID_ARGS` | `utteranceId is required`, `text is required`, or `text is limited to 20000 characters` |
| `nova:tts:speak` | `RESOURCE_LIMIT` | `Too many utterances are queued` |
| `nova:tts:speak` | `UNAVAILABLE` | `No speech engine is installed` |
| `nova:storage:clear` | `ERROR` | `Unknown error` |
| `nova:storage:delete` | `ERROR` | `Unknown error` |
| `nova:storage:delete` | `INVALID_ARGS` | `Invalid storage key` |
| `nova:storage:get` | `INVALID_ARGS` | `Invalid storage key` |
| `nova:storage:get` | `STORAGE_READ_FAILED` | `Could not read app storage: <error>` |
| `nova:storage:keys` | `ERROR` | `Unknown error` |
| `nova:storage:set` | `INVALID_ARGS` | `Invalid storage key` |
| `nova:storage:set` | `INVALID_ARGS` | `Value is not JSON-serializable: <error>` |
| `nova:storage:set` | `STORAGE_FULL` | `Account storage quota exceeded` |
| `nova:storage:set` | `STORAGE_FULL` | `Failed to write to storage` |
| `nova:storage:set` | `STORAGE_FULL` | `Storage quota exceeded` |
| `nova:storage:set` | `STORAGE_FULL` | `Value exceeds 5242880 byte limit` |
| `nova:storage:set` | `STORAGE_QUOTA_UNAVAILABLE` | `The active account storage quota is invalid.` |
| `nova:storage:set` | `STORAGE_QUOTA_UNAVAILABLE` | `The active account storage quota is unavailable.` |
| `nova:storage:usage` | `ERROR` | `Unknown error` |
| `nova:sysdialog:open` | `DIALOG_ERROR` | `Dialog failed` |
| `nova:sysdialog:open` | `DIALOG_ERROR` | `Selected files are limited to 10 MB` |
| `nova:sysdialog:open` | `INVALID_ARGS` | `accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")` |
| `nova:sysdialog:open` | `LIMIT_REACHED` | `Multi-select is limited to 25 files per pick` |
| `nova:sysdialog:open` | `PERMISSION_DENIED` | `Selected file is outside this app\'s accessible files` |
| `nova:sysdialog:open` | `UNAVAILABLE` | `SystemDialogs not loaded` |
| `nova:sysdialog:save` | `INVALID_ARGS` | `accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")` |
| `nova:sysdialog:save` | `PERMISSION_DENIED` | `Selected file is outside the accessible files` |
| `nova:sysdialog:save` | `PERMISSION_DENIED` | `Selected folder is outside the accessible files` |
| `nova:sysdialog:save` | `UNAVAILABLE` | `SystemDialogs not loaded` |
| `nova:sysdialog:save` | `UNAVAILABLE` | `User confirmation is required to overwrite a shared file` |
| `nova:sysdialog:save` | `WRITE_ERROR` | `Failed to write file` |
| `nova:sysdialog:save` | `WRITE_ERROR` | `Saved files are limited to 10 MB` |
| `nova:system:info` | `PERMISSION_DENIED` | `system:info permission required` |
| `nova:vpn:register` | `INVALID_ARGS` | `config must be a WireGuard profile string` |
| `nova:vpn:register` | `PERMISSION_DENIED` | `vpn:provider permission required` |
| `nova:vpn:register` | `VPN_ENFORCEMENT_UNAVAILABLE` | `Could not enforce the VPN network boundary for this app` |
| `nova:vpn:register` | `VPN_PROVIDER_ERROR` | `Only installed sandboxed NovaApps can provide a device VPN.` |
| `nova:vpn:register` | `VPN_PROVIDER_ERROR` | `Provide a WireGuard configuration under 16 KiB.` |
| `nova:vpn:register` | `VPN_PROVIDER_ERROR` | `The app must be granted vpn:provider before registering a VPN.` |
| `nova:vpn:remove` | `PERMISSION_DENIED` | `vpn:provider permission required` |
| `nova:vpn:status` | `PERMISSION_DENIED` | `vpn:provider permission required` |
| `nova:wallpaper:set` | `INVALID_ARGS` | `Unknown wallpaperId '<value>' — use a preset id (see WallpaperService.getPresets()) or null to clear` |
| `nova:wallpaper:set` | `INVALID_ARGS` | `customWallpaper must be a string image URL (data: URL) or null to clear` |
| `nova:wallpaper:set` | `INVALID_ARGS` | `key must be 'wallpaperId' or 'customWallpaper'` |
| `nova:wallpaper:set` | `INVALID_ARGS` | `wallpaperId must be a preset id string (stock-blue, stock-dark, …) or null` |
| `nova:window:getState` | `NOT_FOUND` | `Window not found` |
| `nova:mail:read` | `UNAVAILABLE` | `No email account connected — open the Email app and connect an account first` |
| `nova:mail:write` | `UNAVAILABLE` | `No email account connected — open the Email app and connect an account first` |
| `nova:mail:send` | `UNAVAILABLE` | `No email account connected — open the Email app and connect an account first` |
| `nova:mail:delete` | `UNAVAILABLE` | `No email account connected — open the Email app and connect an account first` |

| `nova:app:install` | `MALICIOUS_PACKAGE` | `File "<relPath>" was flagged by scanner rule "<rule>" and installation was blocked: matched a pattern associated with malicious files` |
| `nova:clipboard:write` | `CLIPBOARD_UNAVAILABLE` | `Could not write to the system clipboard: <error>` |
| `nova:reg:get` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:set` | `INVALID_ARGS` | `value is required (null is only valid for REG_JSON)` |
| `nova:reg:set` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:delete` | `INVALID_ARGS` | `path must name a value or key` |
| `nova:reg:delete` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:list` | `NOT_FOUND` | `no such key: <path>` |
| `nova:reg:list` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:export` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:import` | `INVALID_ARGS` | `import needs a target key path` |
| `nova:reg:import` | `UNAVAILABLE` | `Registry service not available` |
| `nova:settings:set` | `INVALID_ARGS` | `key is required` |
| `nova:settings:set` | `PERMISSION_DENIED` | `system:settings permission required` |
| `nova:settings:set` | `PERMISSION_DENIED` | `Settings key '<key>' is not writable by apps` |
| `nova:settings:set` | `UNAVAILABLE` | `Settings service not available` |
| `nova:settings:set` | `POLICY_BLOCKED` | `Wallpaper changes are disabled by system policy` |
| `nova:wallpaper:set` | `UNAVAILABLE` | `Settings service not available` |
| `nova:wallpaper:set` | `POLICY_BLOCKED` | `Wallpaper changes are disabled by system policy` |

| `nova:data:import` | `INVALID_ARGS` | `envelope checksum mismatch — the data is corrupt or was modified` |
| `nova:data:restore` | `INVALID_ARGS` | `envelope checksum mismatch — the data is corrupt or was modified` |

| `nova:app:protocol` | — | push channel only (no `respondError` call sites); see §6 |
| `nova:auth:verify` | `RATE_LIMITED` | `Max 5 authentication verifications per minute` |
| `nova:auth:verify` | `UNAVAILABLE` | `Auth verification dialog is unavailable` |
| `nova:auth:verify` | `UNAVAILABLE` | `Session re-verification is unavailable` |
| `nova:background:startTask` | `PERMISSION_DENIED` | `system:background:task permission required` |
| `nova:background:startTask` | `RESOURCE_LIMIT` | `An app may run at most 4 background tasks` |
| `nova:background:startTask` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:background:stopTask` | `PERMISSION_DENIED` | `system:background:task permission required` |
| `nova:background:stopTask` | `INVALID_ARGS` | `taskId is required` |
| `nova:device:geolocation:watch` | `PERMISSION_DENIED` | `device:geolocation:background permission required` |
| `nova:device:geolocation:watch` | `RESOURCE_LIMIT` | `An app may have at most 1 active geolocation watch` |
| `nova:device:geolocation:watch` | `INVALID_ARGS` | `intervalMs must be a number of milliseconds` |
| `nova:device:geolocation:watch` | `INVALID_ARGS` | `enableHighAccuracy must be a boolean` |
| `nova:device:geolocation:watch` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:device:geolocation:unwatch` | `PERMISSION_DENIED` | `device:geolocation:background permission required` |
| `nova:device:geolocation:addGeofence` | `PERMISSION_DENIED` | `device:geolocation:background permission required` |
| `nova:device:geolocation:addGeofence` | `INVALID_ARGS` | `latitude (-90..90) and longitude (-180..180) are required numbers` |
| `nova:device:geolocation:addGeofence` | `INVALID_ARGS` | `geofence radius must be at least 50 meters` |
| `nova:device:geolocation:addGeofence` | `RESOURCE_LIMIT` | `Max 16 geofences per app` |
| `nova:device:geolocation:addGeofence` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:device:geolocation:removeGeofence` | `PERMISSION_DENIED` | `device:geolocation:background permission required` |
| `nova:device:geolocation:removeGeofence` | `INVALID_ARGS` | `geofenceId is required` |
| `nova:display:getAll` | — | no error branch (geometry facts only) |
| `nova:fs:retainHandle` | `PERMISSION_DENIED` | `fs:persist-handles permission required` |
| `nova:fs:retainHandle` | `INVALID_ARGS` | `id is required` |
| `nova:fs:retainHandle` | `INVALID_ARGS` | `Only files picked by the user in this session can be retained` |
| `nova:fs:retainHandle` | `RATE_LIMITED` | `Max 32 retained file handles per app` |
| `nova:fs:listHandles` | `PERMISSION_DENIED` | `fs:persist-handles permission required` |
| `nova:fs:releaseHandle` | `PERMISSION_DENIED` | `fs:persist-handles permission required` |
| `nova:fs:releaseHandle` | `INVALID_ARGS` | `handleId is required` |
| `nova:fs:trash:list` | `PERMISSION_DENIED` | `fs:trash permission required` |
| `nova:fs:trash:list` | `UNAVAILABLE` | `Trash is unavailable` |
| `nova:fs:trash:restore` | `PERMISSION_DENIED` | `fs:trash permission required` |
| `nova:fs:trash:restore` | `INVALID_ARGS` | `id is required` |
| `nova:fs:trash:restore` | `NOT_FOUND` | `File is not in Trash` |
| `nova:fs:trash:restore` | `UNAVAILABLE` | `Trash is unavailable` |
| `nova:fs:trash:restore` | `ERROR` | `Restore failed` |
| `nova:fs:trash:empty` | `PERMISSION_DENIED` | `fs:trash permission required` |
| `nova:fs:trash:empty` | `UNAVAILABLE` | `Trash is unavailable` |
| `nova:fs:trash:empty` | `UNAVAILABLE` | `User confirmation is required to empty Trash` |
| `nova:fs:trash:empty` | `ERROR` | `Emptying Trash failed` |
| `nova:media:getDisplayMedia` | `PERMISSION_DENIED` | `device:screen-capture permission required` |
| `nova:media:getDisplayMedia` | `UNAVAILABLE` | `Screen capture picker is unavailable` |
| `nova:media:getDisplayMedia` | `ERROR` | `Screen capture picker failed` |
| `nova:media:getSystemAudio` | `PERMISSION_DENIED` | `device:audio-loopback permission required` |
| `nova:media:getSystemAudio` | `UNAVAILABLE` | `System audio loopback is unavailable` |
| `nova:media:getSystemAudio` | `UNAVAILABLE` | `Screen capture picker is unavailable` |
| `nova:media:getSystemAudio` | `ERROR` | `System audio capture failed` |
| `nova:shortcuts:register` | `PERMISSION_DENIED` | `system:shortcuts:global permission required` |
| `nova:shortcuts:register` | `INVALID_ARGS` | `A global shortcut needs a valid accelerator like Ctrl+Alt+P with at least one non-modifier key` |
| `nova:shortcuts:register` | `INVALID_ARGS` | `Reserved OS keys cannot be used in global shortcuts` |
| `nova:shortcuts:register` | `RESOURCE_LIMIT` | `An app may register at most 16 global shortcuts` |
| `nova:shortcuts:register` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:shortcuts:unregister` | `PERMISSION_DENIED` | `system:shortcuts:global permission required` |
| `nova:tray:create` | `PERMISSION_DENIED` | `system:tray permission required` |
| `nova:tray:create` | `RESOURCE_LIMIT` | `An app may have at most 1 tray icon` |
| `nova:tray:create` | `INVALID_ARGS` | `Tray menus are limited to 32 items with unique id/label entries` |
| `nova:tray:update` | `PERMISSION_DENIED` | `system:tray permission required` |
| `nova:tray:update` | `NOT_FOUND` | `No tray icon is registered for this app` |
| `nova:tray:update` | `INVALID_ARGS` | `Tray menus are limited to 32 items with unique id/label entries` |
| `nova:tray:remove` | `PERMISSION_DENIED` | `system:tray permission required` |
| `nova:widgets:update` | `PERMISSION_DENIED` | `system:widgets permission required` |
| `nova:widgets:update` | `RATE_LIMITED` | `Max 30 widget updates per minute` |
| `nova:widgets:update` | `INVALID_ARGS` | `Widget HTML is required, limited to 100000 characters, and must survive sanitization` |
| `nova:widgets:update` | `RESOURCE_LIMIT` | `An app may have at most 4 widgets` |
| `nova:widgets:update` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:widgets:remove` | `PERMISSION_DENIED` | `system:widgets permission required` |
| `nova:window:create` | `RESOURCE_LIMIT` | `An app may have at most 8 open windows` |
| `nova:window:create` | `UNAVAILABLE` | `Window manager not available` |
| `nova:window:create` | `UNAVAILABLE` | `Window could not be created` |
| `nova:window:create` | `ERROR` | `Window creation failed` |
| `nova:window:setPosition` | `INVALID_ARGS` | `x and y must be finite numbers` |
| `nova:window:setPosition` | `NOT_FOUND` | `Window not found` |
| `nova:window:setPosition` | `PERMISSION_DENIED` | `That window belongs to another app` |
| `nova:window:setPosition` | `INVALID_OPERATION` | `Unmaximize the window before setting its position` |
| `nova:window:setPosition` | `UNAVAILABLE` | `Window manager not available` |
| `nova:autofill:registerProvider` | `PERMISSION_DENIED` | `system:autofill permission required` |
| `nova:autofill:registerProvider` | `INVALID_ARGS` | `types must be a non-empty subset of password, passkey, card, address` |
| `nova:autofill:registerProvider` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:autofill:reply` | `PERMISSION_DENIED` | `system:autofill permission required` |
| `nova:autofill:reply` | `INVALID_ARGS` | `callId is required` |
| `nova:autofill:reply` | `INVALID_ARGS` | `fields must be an object of at most 32 string values of at most 4096 characters` |
| `nova:autofill:reply` | `NOT_FOUND` | `Autofill query is no longer active` |
| `nova:window:setAlwaysOnTop` | `INVALID_ARGS` | `alwaysOnTop must be a boolean` |
| `nova:window:setPointerLock` | `INVALID_ARGS` | `locked must be a boolean` |
| `nova:permissions:query` | `INVALID_ARGS` | `permission is required` |
| `nova:permissions:query` | `UNAVAILABLE` | `Permission manager not available` |
| `nova:permissions:query` | `ERROR` | `Permission query failed` |

---
## 9. Legacy compatibility

### 9.1 Legacy filesystem aliases

Older apps may use the aliases below. They resolve to the modern handlers
before permission and path checks; payload and response behavior is the same.
New apps should use the `nova:fs:*` APIs documented in §4.3 and §5.2.

| Legacy channel | Resolved channel |
|---|---|
| `nova:vfs:read`, `vfs:read` | `nova:fs:read` |
| `nova:vfs:write`, `vfs:write` | `nova:fs:write` |
| `nova:vfs:delete`, `vfs:delete` | `nova:fs:delete` |
| `nova:vfs:list`, `vfs:list` | `nova:fs:list` |
| `nova:vfs:mkdir`, `vfs:mkdir` | `nova:fs:mkdir` |
| `nova:vfs:stat`, `vfs:stat` | `nova:fs:stat` |
| `nova:vfs:rename`, `vfs:rename` | `nova:fs:rename` |
| `nova:vfs:move`, `vfs:move` | `nova:fs:move` |
| `nova:vfs:metadata`, `vfs:metadata`, `nova:vfs:metedata`, `vfs:metedata` | `nova:fs:stat` |

### 9.2 Legacy permission names

Older manifests may use `vfs:access`, `vfs:read`, `vfs:write`,
`vfs:delete`, or `vfs:metadata`. These names map to `fs:access` or
`fs:metadata`. New apps should declare the current permission names in
[`permissions.md`](permissions.md).

### 9.3 Legacy external web-app shortcuts

`webapp_*` / `wa_*` entries are a legacy URL-shortcut format retained for the
built-in Web App Manager, not a third-party development target or app-facing
API. Its trusted guest uses the host's origin-based location/media prompts;
those legacy shortcuts do not have a `.novaapp` app-level `device:*` grant
layer. For third-party apps that embed web content, use the supported
`nova.browser.createView()` API (§3.23), which enforces the app-level device
grants before showing the site prompt, along with its documented navigation
and lifecycle methods. `window.__novaPrivateStore` is not a supported API.

---

---

## 10. NovaUI kit — components and helpers

The shared UI kit is the system library `os.nova-ui` (API version 1,
exports `NovaUI`, no app-level dependencies). An app declares
`uses: [{ "id": "os.nova-ui", "api": 1 }]`, the runtime defines
`window.NovaLibraries`, and the import resolves to the module namespace —
destructure the export (`const { NovaUI } = await
NovaLibraries.import('os.nova-ui')`). Full tokens, helper signatures,
styling rules and troubleshooting live in [`nova-ui.md`](nova-ui.md);
this section is the component inventory.

Every element below registers from `nova-ui.js` and styles itself with
the `--nova-*` token set, which is bridged from the host theme
(§2 of [`nova-ui.md`](nova-ui.md)). There is no shadow DOM: apps can add
layout classes. Attributes are the common configuration surface; only
documented properties are supported property APIs.

| Element | Kind | Attributes | Events | Purpose |
|---|---|---|---|---|
| `nova-button` | action | `disabled`, `busy`, `invalid`, `variant` | click | Push button; Enter and Space activate it. `busy` blocks activation and shows a spinner before the label. `invalid` adds a danger border and reflects `aria-invalid="true"` without disabling activation. `variant="primary"` fills the button with the accent, `variant="danger"` colors the label with the danger token. |
| `nova-toggle` | input | `checked`, `disabled`, `busy` | `beforechange`, `change` | Switch with `role="switch"` and synced `aria-checked`. Cancelable `beforechange` (detail `checked` = proposed state) fires before every interactive flip; `busy` blocks activation, sets `aria-busy` and shows a spinner. |
| `nova-checkbox` | input | `checked`, `disabled`, `busy` | `beforechange`, `change` | Checkbox with `role="checkbox"`; the label is its text. Same `beforechange`/`busy` contract as `nova-toggle`. |
| `nova-text-field` | input | `type`, `value`, `placeholder`, `maxlength`, `min`, `max`, `step`, `readonly`, `invalid`, `disabled` | `input`, `change` | Text input wrapper; `focus()` and `select()` forward to the inner input. `type="date"`, `"time"`, `"datetime-local"` and `"month"` retain native values with NovaUI pickers by default; `data-nova-native-picker` opts out. |
| `nova-select` | input | `value`, `disabled` | `change` | Select wrapper. Native `<select>` elements in apps using `os.nova-ui` use NovaByte's popup by default; `data-nova-native-select` opts out for a select or subtree. |
| `nova-combobox` | input | `value`, `placeholder`, `disabled`, `multiple` | `change` | Searchable listbox: `<option>` children or an `items` array of `{ value, label }`; typing filters, arrows navigate, `multiple` renders removable pills. |
| `nova-stepper` | input | `value`, `min`, `max`, `step`, `disabled`, `invalid`, `placeholder` | `input`, `change` | Number field with increment and decrement buttons. |
| `nova-field` | input | `label` | — | Labelled field shell for a slotted control. |
| `nova-slider` | input | `value`, `min`, `max`, `step`, `disabled` | `input`, `change` | Slider built on an inner native range input that provides the slider role; `input` while dragging, `change` on commit; fill follows `--nova-slider-progress`. |
| `nova-progress` | status | `value`, `max` | — | Determinate bar with `aria-value*` reflection and a `--nova-progress` fill. |
| `nova-empty-state` | status | `heading`, `hint` | — | Empty panel with room for actions. |
| `nova-banner` | status | `variant`, `dismissible`, `dismiss-label` | `dismiss` | Inline notice; `dismissible` renders a button that fires `dismiss`; the app decides whether to remove the banner. |
| `nova-toast` | feedback | `variant`, `duration`, `dismiss-label`, `open` | `dismiss` | Floating transient notice stacked bottom-right; `duration` auto-dismisses (`0` pins). Usually shown through `NovaUI.createNovaToast`. |
| `nova-tooltip` | feedback | `for`, `placement`, `delay` | — | Hover/focus hint anchored to the `for` element; `placement` picks the side, `delay` delays the show. |
| `nova-avatar` | status | `size`, `label` | — | Initials in a circle (`role="img"`, named from `label` or the initials). |
| `nova-list` | navigation | — | — | Selectable list shell for `nova-list-item` children. |
| `nova-list-item` | navigation | `selected`, `disabled` | `select` | Selectable row with exclusive selection inside its list. |
| `nova-sidebar` | navigation | — | — | Vertical listbox shell for single-choice rows in windowed apps. |
| `nova-tabs` | navigation | — | — | Tab row with roving tabindex for `nova-tab` children. |
| `nova-tab` | navigation | `selected`, `disabled` | `select` | Arrow keys move focus; click, Enter or Space activates and selects exclusively. |
| `nova-breadcrumb` | navigation | — | — | Address-bar shell for `nova-crumb` children with CSS separators. |
| `nova-crumb` | navigation | `current`, `disabled` | `select` | One path segment; `current` renders as plain text. |
| `nova-nav` | navigation | — | — | App-level navigation shell for `nova-nav-item` children. |
| `nova-nav-item` | navigation | `selected`, `disabled` | `select` | Navigation entry with the list selection contract. |
| `nova-sheet` | overlay | `open`, `heading` | `close` | Modal surface: the element is the backdrop, the panel is `role="dialog"` with `aria-modal` and focus; Escape, backdrop and the header close button dispatch `close`. |
| `nova-modal` | overlay | `open`, `heading` | `close` | Focus-trapping dialog variant of the sheet contract. |
| `nova-disclosure` | overlay | `open`, `heading` | `toggle` | Collapsible section with a summary control. |
| `nova-popover` | overlay | `for`, `placement` | — | Anchored popover; usually created via `createNovaPopover`. |
| `nova-segmented` | input | — | `change` | Radio-style group of `nova-segment` children; the `value` property reads or sets the selected segment. |
| `nova-segment` | input | `selected`, `disabled` | — | One mutually exclusive button inside `nova-segmented`. |
| `nova-vstack` | layout | `gap`, `align`, `justify`, `min-item-size`, `expand`, `fixed`, `layout-priority`, `container` | — | Vertical flex stack; configurable properties map onto `--nova-*` custom properties. |
| `nova-hstack` | layout | `gap`, `align`, `justify`, `wrap`, `min-item-size`, `collapse`, `expand`, `fixed`, `layout-priority`, `container` | — | Horizontal flex stack; `min-item-size` wraps children and `collapse` stacks them when its query container is narrow. |
| `nova-zstack` | layout | `align`, `justify`, `expand`, `layout-priority`, `container` | — | Children layered in one grid cell. |
| `nova-spacer` | layout | `expand` | — | Flexible gap (`flex: 1`) that pushes siblings apart. |
| `nova-grid` | layout | `gap`, `align`, `justify`, `min-item-size`, `columns`, `expand`, `layout-priority`, `container` | — | Responsive grid: fixed column presets (`columns="2"`…"6") or intrinsic `repeat(auto-fit, minmax(min-item-size, 1fr))` columns. |
| `nova-center` | layout | `align`, `justify`, `fill`, `expand`, `layout-priority`, `container` | — | Centers its content on both axes; `fill` stretches to full height. |
| `nova-layout` | layout | `type`, `gap` | — | Optional CSS Layout API upgrade (`flow`, `circular`, `equal-width`); `flow`/`circular` fall back to a vertical stack and `equal-width` to an equal-column grid if the worklet cannot load. |
| `nova-virtual-list` | data | `row-height`, `overscan` | — | Fixed-row-height windowing over the `items` property with a `renderItem` callback; only the visible window plus overscan exists in the DOM. |
| `nova-data-table` | data | `row-height`, `selectable`, `editable`, `resizable-columns`, `reorderable-columns` | `sortchange`, `cellactivate`, `selectionchange`, `cellchange`, `columnresize`, `columnreorder` | Sortable `role="grid"` on top of the virtual list: `columns`/`items` properties, sticky header, `aria-sort` announcements, keyboard cursor via `aria-activedescendant`. `selectable` adds a checkbox column, `editable` (per column) inline cell editing, and the column attributes add resize handles and header drag reordering. |
| `nova-tree` | data | `draggable-tree` | `select`, `expand`, `nodemove` | `role="tree"` from nested `items` objects; arrows move, expand and collapse, Enter/Space select; `selectedId` property plus `expand(id)`/`collapse(id)`/`toggle(id)`. `draggable-tree` adds drag-and-drop reparenting with a cancelable `nodemove`. |
| `nova-split` | layout | `resizable`, `vertical`, `step`, `min`, `max` | `resize` | Fill-height split with `nova-pane` children; `resizable` grows a keyboard-accessible drag divider that fires `resize` with `detail.pixels`. |

The `NovaUI` namespace additionally exposes the composition helpers —
`applyAppearance`, `applyNativeControls`, `createNovaPopover`, `createNovaContextMenu`,
`createNovaToggle`, `createNovaDragReorder`, `createNovaToast`,
`createNovaCommandPalette`, `ready`, and the `tokens`
map — whose signatures are documented in §4 of
[`nova-ui.md`](nova-ui.md). UI-building helpers validate required targets
and throw `TypeError` for invalid arguments. `applyAppearance` ignores a
missing or invalid appearance object, and `ready` resolves to a boolean.

Setting a supported property or attribute updates a kit element by itself;
data-widget writes are batched into one render per microtask. Apps set
documented properties or attributes and listen to events. For app state,
templates, icons and variable-height lists, see `os.signals-core`,
`os.nova-store`, `os.lit-html`, `os.lucide` and `os.nova-vlist` in
[`nova-ui.md`](nova-ui.md) §8.

Companion libraries provide rich text editing and charting alongside the
core NovaUI elements:

| Library | Element | Public surface | Purpose |
|---|---|---|---|
| `os.nova-rich-text` (API 1, shared) | `<nova-rich-text>` | `value` (HTML), `disabled`, `input`, `focus()` | Rich text editor with a formatting toolbar. See [`nova-rich-text.md`](nova-rich-text.md). |
| `os.nova-charts` (API 1, shared) | `<nova-chart>` | `type`, `height`, `labels`, `series`, `slices` | Line, area, bar, pie, donut and sparkline charts. See [`nova-charts.md`](nova-charts.md). |

---

## Appendix A. Task → API quick map

| Task | Recommended call(s) | Gate / limit to know |
|---|---|---|
| Read my launch options / permission snapshot | `await novaOS.ready.get()` (or `nova.app.getInfo()`); options: `nova.app.getLaunchOptions()` | automatic handshake already ran; re-reads are safe |
| Persist a setting | `novaOS.storage.set(key, value)` | 5 MiB/value, 256 MiB/app; key `/^[\w\-. ]+$/` |
| Save a file the user chooses | `novaOS.dialog.pickSave({ content, suggestedName })` | 10 MB (10,000,000 bytes) content cap; interactive 10-min timeout |
| Open a file the user chooses | `novaOS.dialog.pickOpen` or `nova.files.open` | picked id gains scoped read/write, no fs grant needed |
| Read/write my own app data tree | `novaOS.fs.appdata.read/write/list/remove(path)` | no permission (own subtree) |
| Watch my files | `novaOS.fs.watch(path, cb)` → `handle.unwatch` | `fs:watch`; 8 watchers, 60 events/min, best-effort |
| Show a notification with actions | `novaOS.notifications.createChannel` once, then `post({channelId, tag, actions, progress})` | `device:notifications`; 10 new/min, 60 update/min; drain clicks with `consumeActions` |
| Update a progress notification | `post({channelId, tag, progress})` with the same `tag` | counts against the 60/min update budget, not the 10/min |
| Set the taskbar badge | `novaOS.badge.set(3)` / `set({text:'NEW'})` / `clear` | `system:badge`; 30/min; 0–999 / 1–4 chars |
| Speak text aloud | standard `speechSynthesis.speak(new SpeechSynthesisUtterance(text))`; wait for `voiceschanged` before `getVoices()` | no permission; text ≤ 20,000 chars, 16 queued/app, 4 speaking host-wide; needs a host speech engine (§7.10) |
| Request a permission at runtime | `await novaOS.permissions.request('net:external', 'why')` → boolean | 3 prompts/60 s, 5 s→15 min cooldown; peek with `checkRateLimited` |
| Fetch a remote API | `await fetch(url, opts)` (patched global) | ANY-of `net:internal`/`net:external`; public destinations require HTTPS; 16 MiB request body |
| Open a WebSocket | `const ws = await novaOS.net.websocket(url)` | `net:websocket` (+ `net:internal` for LAN hosts); external destinations require WSS; open failure returns `TIMEOUT` after 10 s |
| Share content out | `novaOS.app.share({ title, text, url, fileId })` | no permission; 5 sheets/min; text ≤ 4000; readable file ≤25 MiB |
| Receive shares | manifest `shareTarget` + `system:share-target`, then `novaOS.share.onInbound(cb)` | queue ≤ 8 while closed, flushed after ready; files copied into private app data |
| Talk to another app | provider: `nova.ipc.provide('service:x', handler)`; caller: `nova.ipc.call(appId, 'service:x', data)` | both apps: `apps:communicate` + `manifest.ipc.exports`/`.receives`; 20/min; 256 KB |
| Broadcast to apps | `nova.ipc.broadcast('action', data)` | same gates; `{delivered}` count |
| Schedule work later (app running) | `novaOS.alarms.create({ name, periodMinutes: 15 })` + `onAlarm(cb)` | `system:schedule`; 32 alarms, ≥ 15 min; does **not** wake a closed app |
| Survive window close | `novaOS.background.stayAlive` (each session) | `system:background:live`; user sees a pinned Terminate notification |
| Handle a scheduled wake | `nova.onBackgroundWake(cb)` / `novaOS.background.onWake(cb)`; finish early with `wakeDone` | `system:background` (checked by the scheduler, not you); 10 s deadline |
| Receive push from your backend | `const {token, endpoint} = await novaOS.push.register()`; `novaOS.push.onMessage(cb)` | `push:receive`; hand the token to your server, publish to `/api/push/publish` |
| Store a credential | `novaOS.secrets.set(key, value)` | `secrets:store`; 64 secrets, 8 KB each; never in backups |
| React to theme changes | `nova.appearance.onChange(cb)` | no permission; immediate first callback |
| Set the window title | `novaOS.window.setTitle('Notes — draft')` | 200-char cap |
| Open a URL in the browser | `novaOS.app.openUrl(url)` | no permission; credential-free http(s) only |
| Download bytes to disk | `nova.browser.download({ url, filename })` (nested-webview opt-in) or `nova.ipc('nova:download', { base64Data, mimeType, filename })` | no permission, no size cap; the save dialog is the consent |
| Embed a web view | manifest `allowNestedWebview: true` + `sandbox:nested-webview`; `nova.browser.createView({ container })` | every navigation re-checked against `net:*` grants |
| React to registry changes | `novaOS.registry.watch('HKNU/software/myapp', cb)` | `registry.read`; prefix-filtered `nova:reg:changed` |
| Export/import my data | `novaOS.data.backup` / `restore(env)`; subsets via `export({keys})` / `import(env)` | `data:backup` / `data:export`; envelopes are checksummed + appId-pinned |
| Open a secondary window | `await novaOS.window.create({ title: 'Editor', width: 480 })` | no permission; 8 windows/app; entry runs again with a secondary marker in launch options |
| Move my window to a display | `novaOS.display.getAll()` then `novaOS.window.setPosition(x, y)` | no permission; finite coords; own windows only |
| Re-verify the user in-app | `if (await novaOS.auth.verify('Open the vault')) openVault()` | no permission; 5/min; the secret stays host-side |
| React to system sleep/wake/lock | `novaOS.events.on('system:sleep', cb)` (also `system:wake`, `system:lock`) | benign allowlist names; no grant needed |
| Register a custom protocol | declare `handles.protocols` (`"myapp"`) and `nova.app.onProtocol(cb)` | no permission — selection declaration; router prefers the saved default |
| Install a tray icon | `novaOS.tray.create({ icon: 'refresh', menu: [{ id, label }] })` + `onAction(cb)` | `system:tray`; 1 icon; 32 menu items |
| Bind a global hotkey | `novaOS.shortcuts.registerGlobal('Ctrl+Alt+P')` + `onTriggered(cb)` | `system:shortcuts:global`; 16/app; reserved OS keys rejected |
| Show a desktop widget | `novaOS.widgets.update({ html, css })` + `onAction(cb)` | `system:widgets`; 4 widgets; 30 updates/min; DOMPurify + script-free CSP |
| Capture the screen | `const stream = await novaOS.media.getDisplayMedia()` | `device:screen-capture`; trusted picker; `{cancelled:true}` on dismiss |
| Record system audio | `const stream = await novaOS.media.getSystemAudio()` | `device:audio-loopback`; PulseAudio/PipeWire monitor; `UNAVAILABLE` without a sound server |
| Remember a picked file | `novaOS.fs.retainHandle(id, 'project')` after a pick; `listHandles()` next launch | `fs:persist-handles`; 32 handles; only this session's picked ids |
| Save media without a dialog | `novaOS.fs.write('shared:/Pictures/cover.png', bytes)` | `fs:write:media`; MIME-family match (image/`Pictures`, audio/`Music`, video/`Videos`) |
| Restore from Trash | `novaOS.fs.trash.list()` → `restore(id)`; `empty()` to clear | `fs:trash`; empty asks the user first |
| Track location continuously | `novaOS.geolocation.watchPosition(cb, options?)` + `addGeofence({...})` / `onGeofence(cb)` | `device:geolocation:background`; 1 watch; 16 fences ≥ 50 m |
| Run a long background task | `novaOS.background.startTask('encode')` + `onTaskStopped(cb)` | `system:background:task`; 4 tasks; pinned Stop badge; 30-min ceiling |
| Provide autofill | `novaOS.autofill.registerProvider(['password'])` + `onQuery(cb)` / `reply(callId, fields)` | `system:autofill`; the broker only routes trusted-host queries |

