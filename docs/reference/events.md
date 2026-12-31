# 6. Pushed events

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
| `nova:autofill:query` | `{callId:string,type:string,origin:string|null,formFields:{name:string,type:string}[],requester:{appId:string,name:string}|null}` | `novaOS.autofill.onQuery(cb)` receives the object | The trusted host autofill broker asks this provider to fill a form. Answer with `suggest()` (a list the user picks from) or `reply()` (one record), or cancel with `reply(callId, null)` |
| `nova:autofill:state` | `{focusId:string,open:boolean}` | the OS page shim; not app-visible | The OS autofill popup opened or closed over the field that asked |
| `nova:autofill:fill` | `{focusId:string,value:string}` | the OS page shim; not app-visible | The user picked a suggestion; the shim writes `value` into the focused field that asked and fires `input`/`change` |

Remove listeners when no longer needed. APIs that provide an `off` callback
can use it to stop receiving events.

## 6.2 Subscribable OS-bus events (`nova:events:subscribe` allowlist)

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
