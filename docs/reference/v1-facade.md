# 3. `window.nova` v1 facade — method reference

`window.nova` is the supported v1 facade. `window.novaOS` is the newer v2
facade; use v2 when it provides the feature you need. Both expose documented
methods that return promises unless a method is specifically described
otherwise. The return-value and error details below apply to the documented
facades and channels.
Features without a v1 equivalent are marked in their sections.

## 3.0 Quick index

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

`nova.vpn.registerProvider(config)` stores a restricted WireGuard profile for the calling app; only the user can activate it from Settings → VPN. See [`permissions.md`](../app/permissions/catalog-network.md#vpnprovider--risk-critical--category-network) for the `vpn:provider` consent and limits.

## 3.1 Core / raw bridge

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.ipc(type, payload)` | Raw channel call; timeout 60 s (10 min for interactive channels) | `UNKNOWN_API` for unregistered types; TypeError on timeout |
| `nova.ipc.provide(endpoint, handler)` | Register a `service:`/`provider:` endpoint; resolves `off` | Rejects TypeError (handler not fn / already registered); `PERMISSION_DENIED` (no `apps:communicate` or undeclared endpoint), `ALREADY_REGISTERED`; endpoint must be declared in `manifest.ipc.exports` |
| `nova.ipc.call(targetAppId, endpoint, data)` | Call another app's endpoint; resolves with the provider's object fields at the response top level and the original provider value in `response.result` (never nested as `response.result.result`); primitive and `null` values are in `response.result` | `RATE_LIMITED` 20/min; `PAYLOAD_TOO_LARGE` > 256 KB; `NOT_FOUND`, `UNAVAILABLE`, `REMOTE_ERROR`/timeout (§5) |
| `nova.ipc.broadcast(action, data)` | Fire-and-deliver to subscribed apps; resolves `{delivered}` | `RATE_LIMITED` `Max 20 app broadcasts per minute`; action must match `^[a-z0-9][a-z0-9._:-]{0,127}$` |
| `nova.ipc.onBroadcast(action, callback)` | Register broadcast listener; resolves `off`; last `off` unsubscribes | Rejects TypeError (callback not fn); action must be declared in `manifest.ipc.receives` else `PERMISSION_DENIED` |

## 3.2 App info / lifecycle

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.app.getInfo` | Raw `nova:ready` response: `{success:boolean,appId:string|null,permissions:string[],optionalPermissions:string[],osVersion:string|null,securityPatch:string|null,username:string|null}` (username is null unless system app) | none |
| `nova.app.launch(appId, options)` | Cross-app launch; resolves `{success:boolean,windowId:string|null}` | `system:app-launch` OR `system:apps`; **30/min**; `fileIntent`/`fileId`/`folderId` stripped from options (§5) |
| `nova.app.getLaunchOptions` | Deep JSON clone of `window.__NOVA_APP_OPTIONS__` | never rejects except JSON clone errors |
| `nova.app.onLaunch(cb)` | Registers launch listener; fires `cb({options, reason:'launch'})` on next microtask; returns `off` | **throws** TypeError if cb not fn |
| `nova.app.onStateChange(cb)` | `{visible:boolean,focused:boolean}` immediately + on `visibilitychange`/`focus`/`blur`; returns `off` | **throws** TypeError if cb not fn |
| `nova.app.onProtocol(cb)` | Custom-URL-protocol delivery: a launch carrying a `protocolIntent` (from `manifest.handles.protocols`) replays it to the first listener on a microtask, and live protocol opens arrive as `nova:app:protocol` pushes; returns `off`; callback receives `{scheme:string,url:string}` | **throws** TypeError if cb not fn; no permission (protocol routing is a selection declaration, not a grant) |

## 3.3 Storage / key-value

**No v1 surface.** Use `novaOS.storage.*` (§4.2).

## 3.4 Filesystem

**No general v1 filesystem surface:** v1 exposes only the file open/save pickers. It has no filesystem read, write, list, stat, watch, rename, move, mkdir, or media-query methods.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.files.open(options)` | Open a user-selected file (VFS or host path); resolves `{cancelled:false, file:{id,name,content,mimeType,size,path,encoding?}}`; cancel resolves `{cancelled:true}`; picked id gets scoped access | **Interactive (10-min timeout)**; `accept` ≤ 20 entries or ≤ 512-char string; content ≤ **10 MB**; VFS picks must be text; host-path binary content is base64 with `encoding:'base64'`; errors `INVALID_ARGS`, `UNSUPPORTED_TYPE`, `FILE_TOO_LARGE`, `PICKER_ERROR` (§5) |
| `nova.files.save(options)` | Save content to a user-chosen destination; resolves `{cancelled:false, file}` or `{cancelled:true}`; updates an existing file or creates one | **Interactive**; `content` must be a string ≤ 10 MB; errors `INVALID_ARGS`, `PICKER_ERROR`, `UNAVAILABLE` (§5) |

Scoped media reads, watch, rename, move, mkdir, and media queries are v2/raw only (§4.3, §4.4, §5).

## 3.5 Dialogs

**No standalone v1 dialog methods** — use `novaOS.dialog.pickOpen/pickSave` (§4.9). Omit `style` to use the current `nova:sysdialog:*` handlers; `style:'system'` and its underlying `nova:dialog:*` file-picker routes are deprecated for new apps but remain available for compatibility. v1 `nova.files.*` uses its separate scoped-picker routes. Raw channels are documented in §5.

## 3.6 Networking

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

## 3.7 Notifications

**No v1 surface.** Use `novaOS.notifications.*` (§4.6) or the documented channels in §5.17.

## 3.8 Clipboard

**No v1 surface.** Use `novaOS.clipboard.readText/writeText` (§4.5).

## 3.9 Window controls

**No v1 surface.** Use `novaOS.window.*` (§4.8). (`nova.app.launch` is the only window-adjacent v1 call.)

## 3.10 Permissions

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.requestPermission(permission, reason?)` | Shows the OS permission dialog; resolves raw `{granted:boolean}` | Prompt rate limit: **3 per 60 s burst**, cooldown 5 s → 15 min backoff (§7); permanent by default (`permanent !== false`) |

## 3.11 Events (OS → app)

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.onEvent(eventName, callback)` | Stacks listeners per name over **one** host subscription; the returned Promise resolves `{success, subscribed}` for 2nd+ listeners (no host call) | Returns a **Promise that can reject unhandled** if the host refuses (`PERMISSION_DENIED`, `INVALID_ARGS` not-in-allowlist, `UNAVAILABLE`); the refused listener is dropped, so a later `onEvent` for the same name subscribes again. `ALREADY_SUBSCRIBED` (another surface holds the sandbox's subscription) resolves `{success:true,subscribed}` — the pushes arrive all the same. No `off` — use `novaOS.events.on` if you need teardown |

Subscribable names and their gates: see §6.2 and §5 (events row).

## 3.12 Background wake / stay-alive

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.onBackgroundWake(callback)` | Registers a Tier-1 wake handler; receives `{wokeAt, deadlineMs}`; **returns `undefined`** (no Promise, no `off`, no callback validation) | fires only in scheduler-started sandboxes; 10 s deadline then teardown |
| `nova.backgroundWakeDone` | Signal early wake completion; resolves raw `{success:boolean}` | no permission (scheduler pre-verified `system:background`) |
| `nova.stayAliveInBackground(enabled?)` | Tier-2 opt-in for this session (`enabled !== false`, default true); resolves raw `{success:boolean,enabled:boolean}` | `system:background:live`; session-only, never persisted — re-opt-in every launch |

## 3.13 getUserMedia (camera / microphone)

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.getUserMedia(constraints)` | App-level grant check first, then the **real** `navigator.mediaDevices.getUserMedia(constraints)` in the guest document; resolves a `MediaStream` | Rejects `TypeError` with message `getUserMedia requires at least one of video/audio in constraints` if neither video nor audio is requested; rejects `PERMISSION_DENIED` if the needed device grant is missing; after the app-level grant, Chromium `DOMException` name/message from the real media request are forwarded unchanged; the browser-level `permissionrequest` gate runs separately (media branch = camera OR microphone, ANY-of) |

The permission check is separate from the media stream, which is returned directly to the app.

The native `navigator.mediaDevices.getUserMedia` rejects empty constraints with `{name:"TypeError",message:"Failed to execute 'getUserMedia' on 'MediaDevices': At least one of audio and video must be requested",code:null}`. When no camera device is available, `{video:true}` rejects with `{name:"NotFoundError",message:"Requested device not found",code:8}`. These native messages are distinct from the facade's synchronous input validation above; device availability can change the camera-request result.

## 3.14 Data portability

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.data.export(options)` | Raw `{success:boolean,envelope:DataEnvelope}` — checksummed export envelope for `{keys:string[]}` (≤ 1000) or `{prefix:string}` | `data:export`; `INVALID_ARGS` if no selector |
| `nova.data.import(envelope)` | Raw `{success:boolean,importedKeys:number,failedKeys:{key:string,reason:string}[]}` — merges keys and never deletes absent keys | `data:export`; `POLICY_BLOCKED` for another app's envelope; `INVALID_ARGS` on checksum/kind mismatch |
| `nova.data.backup` | `{success, envelope}` — full own-namespace snapshot | `data:backup` |
| `nova.data.restore(envelope, options?)` | Raw `{success:boolean,restoredKeys:number,cleared:boolean,failedKeys:{key:string,reason:string}[]}`; `options.clearFirst === true` wipes own namespace first | `data:backup`; per-key over-cap failures are listed in `failedKeys` |

Envelope shape: `DataEnvelope` as defined in §2.8. `counts.bytes` is the UTF-8 byte count of the serialized keys and values; `checksum` is a SHA-256 hex digest over the key-sorted serialized storage entries. Envelopes can only be imported by the app that created them.

## 3.15 Appearance

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.appearance.get` | `{theme:string,accentColor:string|null,highContrast:boolean,reduceMotion:boolean,transparentSurfaces:boolean,novaStyle:string}` | no permission |
| `nova.appearance.set(appearance)` | Set allowlisted fields | **10/min**; `INVALID_ARGS` (bad field/value); `POLICY_BLOCKED` |
| `nova.appearance.onChange(cb)` | Registers change listener; fires immediately with current appearance; resolves `off`; last `off` → `nova:appearance:unsubscribe` | Rejects TypeError (not fn / already subscribed); one subscription per sandbox (`ALREADY_SUBSCRIBED` at host) |

## 3.16 Context menu / overlay (host-rendered UI)

Both require the nested-webview manifest opt-in and a live `sandbox:nested-webview` grant.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.contextMenu.show(x, y, items)` | Host-rendered menu at host-screen coords (unclamped); resolves `{cancelled, index}` | **Interactive**; 1–100 items; label ≤ 120, icon ≤ 64, shortcut ≤ 32; `INVALID_ARGS`, `UNAVAILABLE` |
| `nova.contextMenu.hide` | Close any open menu | `{success, wasOpen}` |
| `nova.overlay.show(options)` | Host-rendered overlay iframe (`allow-same-origin` only, scripts blocked, DOMPurify-sanitized); resolves `{success, overlayId}` | html ≤ 100 000 chars, css ≤ 50 000; render timeout 15 s; `INVALID_ARGS`, `SANITIZE_FAILED`, `RENDER_FAILED`, `CANCELLED` |
| `nova.overlay.hide` | Close overlay | `{success, wasOpen}` |
| `nova.overlay.onEvent(cb)` | Register overlay interaction listener; returns `off` | **throws** TypeError if cb not fn; events only for `click/input/change/submit/keydown` on `[data-nova-action]`/`[data-nova-field]` (action/field ≤ 100, value ≤ 4096, key ≤ 64) |

## 3.17 Home surface (default Home app only)

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.home.openDefaultAppsSettings` | Open Settings → Default Apps (highlights `home`) | caller must be the currently selected Home app; **12/min** |
| `nova.home.apps.list` | Raw `{success:boolean,apps:{id:string,name:string,version:string,iconUrl:string|null,description:string,categories:string[],system:boolean}[],fullAccess:boolean}` — without `system:apps` only Settings and App Manager are listed | Home-caller check |
| `nova.home.apps.launch(appId)` | Launch from Home (no options passed) | Home-caller; Settings/AppManager always launchable, other targets need `system:app-launch`; **30/min** |

## 3.18 Wallpaper

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.wallpaper.set(key, value)` | `key` must be `wallpaperId` (preset id, or null/'' to clear) or `customWallpaper` (image URL/data URL string, or null/'' to clear) | No permission (documented exemption); `INVALID_ARGS`; `POLICY_BLOCKED` if `prohibitWallpaperChange` |

## 3.19 Calendar / contacts (shared OS stores)

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.calendar.list` | Raw `{success:boolean,events:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]}` in the **shared** store | `calendar:read` |
| `nova.calendar.save(event)` | Raw `{success:boolean,event:{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}}`; upsert by id, assigned host-side on create | `calendar:write`; `INVALID_EVENT` |
| `nova.calendar.remove(id)` | Raw `{success:boolean,removed:boolean}` | `calendar:delete`; `INVALID_ID` |
| `nova.contacts.list` | Raw `{success:boolean,contacts:{id:string,name:string,email:string,phone:string,notes:string}[]}` in the shared store | `contacts:read` |
| `nova.contacts.save(contact)` | Raw `{success:boolean,contact:{id:string,name:string,email:string,phone:string,notes:string}}`; upsert by id | `contacts:write`; `INVALID_CONTACT` |
| `nova.contacts.remove(id)` | Raw `{success:boolean,removed:boolean}` | `contacts:delete`; `INVALID_ID` |

## 3.20 App management

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.apps.list` | Raw `{success:boolean,apps:{id:string,name:string,version:string,icon:string|null,iconUrl:string|null,description:string,categories:string[],verified:boolean,system:boolean,signer:string|null,manifest?:{system:boolean},source:string,builtin:boolean,devOnly:boolean}[]}`; app manifest is reduced to `{system:boolean}` | `system:apps` |
| `nova.apps.launch(appId, options)` | Duplicate of `nova.app.launch` | see §3.2 |
| `nova.apps.install(pkg)` | Install a **parsed package object** `{manifest, files, signature, integrity}`; unattended path fails closed | `system:apps`; `INVALID_PACKAGE`, `MALICIOUS_PACKAGE`, `SCANNER_UNAVAILABLE`, `SCAN_FAILED`, `UNVERIFIED`, `TAMPERED`, `UNTRUSTED`, `ALREADY_INSTALLED` (§5) |
| `nova.apps.uninstall(appId)` | Uninstall with full state cleanup | `system:apps`; cannot self-uninstall; `NOT_UNINSTALLABLE` for built-ins |
| `nova.apps.requestDefault(category)` | Ask the user to make this app the default for one supported category | No permission; OS confirmation; **12/min** |
| `nova.apps.openDefaultAppsSettings(category?)` | Deep-link Settings → Default Apps; `category` is a UI highlight hint only | `system:apps`; **12/min** |

## 3.21 Admin

All `admin:*` channels carry a **dual gate**: the per-app permission AND the machine's local admin mode flag (set in Settings). Granting the permission does not itself enable admin mode.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.admin.auditQuery(filters)` | Raw audit response with typed logs, pagination, and statistics; exact shape in §5.28 | `admin:audit` + administrative eligibility |
| `nova.admin.systemGet` | Raw `{success:boolean,settings:{passwordMinLength:number,passwordRequireUppercase:boolean,passwordRequireLowercase:boolean,passwordRequireNumbers:boolean,passwordRequireSpecial:boolean,maxLoginAttempts:number,lockoutDuration:number,sessionTimeout:number,maxConcurrentSessions:number,requireReauthForSensitive:boolean,enableIPBlocking:boolean,enableIPWhitelist:boolean,trustedProxies:string[],rateLimitEnabled:boolean,rateLimitWindow:number,rateLimitMax:number,auditRetentionDays:number,auditLogApiCalls:boolean,auditLogDataAccess:boolean,enableSuspiciousDetection:boolean,csrfEnabled:boolean,tfaRequired:boolean,tfaMethods:string[],_meta?:{editable:string[]}}}` | `admin:system` + admin mode |
| `nova.admin.systemSet(settings)` | Raw `{success:boolean,updated:string[]}` | `INVALID_ARGS` if settings object missing |
| `nova.admin.usersList` | Raw legacy sessions list; account action records and full nested shapes are in §5.28 | `admin:users` + admin **role** session |
| `nova.admin.usersRevoke(sessionId)` | Raw `{success:true,revoked:true}` | `INVALID_ARGS` without sessionId |
| `nova.admin.appsList` | Raw app permission audit; exact app fields in §5.28 | `admin:apps` + admin mode |

## 3.22 Mail (reuses the host Email app session)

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

## 3.23 Browser view — `nova.browser.*` (nested-webview opt-in only)

The browser view API is enabled by the manifest opt-in
(`allowNestedWebview: true`, or the runtime's compatibility recognition of a
declared `sandbox:nested-webview` permission) and is usable only while the
app holds the live `sandbox:nested-webview` grant. Listing the permission
alone does not replace the live grant. New manifests should use
`allowNestedWebview: true` plus the permission declaration.

| Method | Behavior / returns | Limits / errors |
|---|---|---|
| `nova.browser.createView(options)` | Create a browser view in `options.container` and optionally open `options.url`; resolves a `NovaBrowserView`. Location/media requests from the guest are answered by the trusted host's site-origin modal after the app-level device grants described in [`permissions.md`](../app/permissions/index.md#browser-and-webview-site-origin-prompts). | **throws** TypeError (no container Element); `pollingInterval` default 1000, must be 0 or 250–10000 ms else RangeError; requires the live `sandbox:nested-webview` grant |
| `nova.browser.download(options)` | Fetch `options.url`, convert blob → data URL, hand to the OS save dialog; filename defaults `download` | **throws** TypeError (no URL); non-2xx → Error `Download request failed with HTTP <status>`; then `nova:download` rules (§5) |

### NovaBrowserView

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

`crash` is emitted from Chromium's `exit` event when the guest process crashed or exited abnormally (`reason` is `crash` or `abnormal`); a normal exit or a `terminate()` (`reason` `kill`) is not a crash.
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
[`permissions.md`](../app/permissions/index.md#browser-and-webview-site-origin-prompts)
and [`examples.md`](../app/examples/nested-webview.md#site-permissions-inside-the-nested-view).

### NovaNestedWebview — custom element `<nova-nested-webview>`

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
| `loadstart`, `loadredirect`, `loadcommit`, `loadstop`, `contentload`, `loadabort`, `close`, `exit`, `enter-html-full-screen`, `leave-html-full-screen`, `unresponsive`, `responsive` | optional `url:string`, `isTopLevel:boolean`, `reason:string`, `errorCode:number`, `errorDescription:string`, `validatedURL:string`, `targetUrl:string`, `disposition:number`, `windowOpenDisposition:number`, `initialWidth:number`, `initialHeight:number`, `message:string`, `permission:string`, `request:{url:string}`, `popupId:string`; each event carries only the fields supplied by Chromium |
| `permissionrequest` | optional `permission:string`, `request:{url?:string,allow:function,deny:function}`; the element shim reconstructs `allow` and `deny` as no-op functions |
| `newwindow` | optional `targetUrl:string`, `windowOpenDisposition:number`, `initialWidth:number`, `initialHeight:number`, `popupId:string`; the element shim adds `window:{attach:function,discard:function}` |
| `navigation-blocked` | `url:string`, `reason:"Network permission required"` |
| `contextmenu` | `clientX:number`, `clientY:number`, `viewportWidth:number`, `viewportHeight:number`, `linkUrl:string`, `linkText:string`, `imageUrl:string`, `imageAlt:string`, `selectedText:string`, `pageUrl:string`, `pageTitle:string`; string values are at most 2,000 characters, while source `linkText` is at most 120 and source `selectedText` at most 500 |
| `annotation-export` | `dataUrl:string`, beginning `data:image/` and at most 2,000,000 characters |
| `consolemessage` | optional `message:string`; internal annotation-export and browser-context-menu marker messages are consumed and not dispatched |

The `<nova-nested-webview>` element forwards only NW.js `<webview>` events.
Electron's `loaderror`, `did-fail-load` and `crashed` are not among them and
never fire: listen for `loadabort` (`isTopLevel` is `true`) to learn that a
navigation failed, and for `exit` with `reason` `crash` or `abnormal` to learn
that the guest process died.

The host event forwarder copies only the properties listed above; it does not
forward arbitrary Chromium event properties. In particular, Chromium's raw
`loadabort.code` is not forwarded by `<nova-nested-webview>`; use
`reason:string` for the network failure description.

`partition` is copied from element attributes into the create request but ignored by the host; attempts to set or remove it after creation are rejected with `PERMISSION_DENIED`. No nested-view event or method sets the app window title.

---
