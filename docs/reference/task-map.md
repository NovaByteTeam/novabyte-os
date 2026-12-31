# Appendix A. Task → API quick map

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
| Schedule work later (app running) | `novaOS.alarms.create({ name, periodMinutes: 15 })` + `onAlarm(cb)` | `system:schedule`; 32 alarms, ≥ 15 min; a closed app gets the fire after its next `nova:ready` (one-shots also post an OS notification) |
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
