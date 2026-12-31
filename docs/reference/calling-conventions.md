# 2. Calling conventions

Facade methods return promises unless a method's table says otherwise. A
successful call resolves with the method's documented value. On failure, the
promise rejects with an `Error` that has a `code` and `message`. Some
user-mediated APIs resolve with a cancellation result instead of rejecting.

## 2.1 Calling an API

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

## 2.2 Errors

Common error codes include `PERMISSION_DENIED`, `INVALID_ARGS`, `NOT_FOUND`,
`UNAVAILABLE`, `RATE_LIMITED`, `LIMIT_REACHED`, and `TIMEOUT`. Exact errors are
listed with the relevant API in §§3–5 and summarized in §8.

## 2.3 Ready state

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

## 2.4 Timeouts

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

## 2.5 Payload limits

App-to-app IPC payloads are limited to 256 KiB by default. Network request
bodies and app storage have separate limits; see §7 and the relevant API
entries. Over-limit requests reject with an error such as `PAYLOAD_TOO_LARGE`
or `STORAGE_FULL`.

## 2.6 Permission denials

A call that needs a missing or revoked permission rejects with
`PERMISSION_DENIED`. Other checks may also reject the call—for example, a
file may be outside the app's allowed scope or a network destination may
require a different permission. Check the permission description and the
specific API entry for additional gates.

## 2.7 App globals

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

## 2.8 Facade values versus raw IPC responses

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

## 2.9 Payload keys and extra-key behavior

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

## 2.10 Choosing between overlapping APIs

| Need | Prefer | Choose the alternative when |
|---|---|---|
| Structured app values | `novaOS.storage` | Use `novaOS.fs.appdata` for files, directories, or binary content; `novaOS.registry` when you specifically need typed hierarchical values under Registry scope/ACL rules; `novaOS.secrets` for small sensitive strings. Secrets are encrypted at rest when persisted, excluded from export/backup, and limited to 64 keys and 8 KiB per value. The raw `nova:secrets:set` response can report `persisted:false` (session-only); the v2 facade resolves `undefined`, so use the raw channel if the persistence result matters. |
| Let the user choose a file | `novaOS.dialog.pickOpen/pickSave` | `nova.files.open/save` are the v1 scoped-picker APIs and retain their legacy return shapes. `nova:download` is for bytes the app already has: it decodes `base64Data` and writes it through a save dialog; it is not a file picker. |
| Show a notification | `novaOS.notifications.show` for a simple one-off | Use `notifications.post` when the app needs a declared channel, tag-based in-place updates, actions, or progress. A post needs an existing channel: declare it in the manifest or await `createChannel` first. Recreating a channel returns `created:false`; its name/description can update, but its importance stays as originally created. |
| Change appearance | `nova.appearance.set` for the public appearance subset | `novaOS.settings.set` is for its writable settings allowlist and normally requires `system:settings`. Wallpaper-only `nova.wallpaper.set` is a v1 alias; it has no permission gate, but system policy can still reject it. |
| Run work later or after close | `novaOS.alarms` for scheduled moments delivered to a live app | An alarm that fires while the app is closed is queued for its next `nova:ready` (one-shots are also shown as an OS notification; the app is woken only if it holds `system:background`). Use `novaOS.background.onWake` / `wakeDone()` or an NXF background unit for scheduler-started work; `stayAlive()` only keeps the current live session after close and needs `system:background:live`; `system:autostart` is user-controlled in App Manager. NXF `units` declare entry points and per-unit permission ceilings; they do not themselves schedule or keep a process alive. |
| List OS accounts | Raw `nova:admin:users` with `action:'accounts.list'` | `nova.admin.usersList()` is the legacy active-session list, not an account list. The account action requires `admin:users`, machine admin mode, and an admin-role session, and returns account records under `data.users`. |

## 2.11 Ordering, teardown, and visible UI effects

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
`close()` operate on the OS window (`maximize()` toggles — it also un-maximizes
a maximized window and returns a picture-in-picture window); close normally destroys the sandbox, but
the current session remains alive only after both a `system:background:live`
grant and a prior `stayAlive()` opt-in. `badge.set()` updates the taskbar
badge for a live app and is cleared when its sandbox is destroyed.
`wallpaper.set()` can be blocked by the `prohibitWallpaperChange` system
policy. `app.share()` explicitly opens the OS share sheet and resolves with
the user's selected action or a cancellation result. None of these methods
changes a browser page's own title or geometry.

## 2.12 Validation, clamping, and native-failure boundaries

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
