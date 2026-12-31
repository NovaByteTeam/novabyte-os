# 40. NBOSP 3.1 host services — windows, displays, auth, protocols, tray, shortcuts, widgets, capture, handles, trash, tracking, tasks, autofill

The NBOSP 3.1 expansion: multi-window/display/auth/protocol surfaces are ungated; the rest need their own permissions (see [`permissions.md`](../permissions/index.md)). Raw channel contracts: [`api-reference.md`](../../reference/index.md) §5.30; pushed events: §6.

The raw channels behind this section's facades: `nova:window:create`, `nova:window:setPosition`, `nova:display:getAll`, `nova:auth:verify`, `nova:tray:create`, `nova:tray:update`, `nova:tray:remove`, `nova:shortcuts:register`, `nova:shortcuts:unregister`, `nova:widgets:update`, `nova:widgets:remove`, `nova:media:getDisplayMedia`, `nova:media:getSystemAudio`, `nova:fs:retainHandle`, `nova:fs:listHandles`, `nova:fs:releaseHandle`, `nova:fs:trash:list`, `nova:fs:trash:restore`, `nova:fs:trash:empty`, `nova:device:geolocation:watch`, `nova:device:geolocation:unwatch`, `nova:device:geolocation:addGeofence`, `nova:device:geolocation:removeGeofence`, `nova:background:startTask`, `nova:background:stopTask`, `nova:autofill:registerProvider`, `nova:autofill:reply`; the OS page shim itself sends `nova:autofill:focus`, `nova:autofill:blur`, `nova:autofill:scroll` and `nova:autofill:key` — apps never call those.

## 40.1 Multi-window and displays (window.multi.v1 / display.v1 — no permission)

```js
// Spawn a secondary window of THIS app (the entry runs again; the new
// launch options mark it secondary, so route your UI on getLaunchOptions()).
const { windowId } = await novaOS.window.create({ title: 'Editor', width: 480 });
// Move it onto the left display:
const displays = await novaOS.display.getAll();
// displays: { id, index, x, y, width, height, scaleFactor, isPrimary, workArea }[]
if (displays[0]) {
  await novaOS.window.setPosition(displays[0].x + 40, displays[0].y + 40, windowId);
}
```

8 open windows per app (`RESOURCE_LIMIT`); `setPosition` needs finite coordinates and accepts only the app's own `windowId`.

## 40.2 In-app OS auth verification (auth.v1 — no permission, 5/min)

```js
const ok = await novaOS.auth.verify('Open the encrypted vault');
// raw twin: nova.ipc('nova:auth:verify', { reason: 'Open the encrypted vault' })
if (ok) {
  // the user re-entered their PIN/passphrase/WebAuthn — unlock
}
```

The trusted host dialog feeds `SessionManager` directly — credentials never cross into the app sandbox, which only sees the boolean. 5 verifications per minute (`RATE_LIMITED` `Max 5 authentication verifications per minute`); a dismissed dialog resolves `false`, not a rejection.

## 40.3 System power & lock events (benign, no grant)

```js
await novaOS.events.on('system:sleep', () => { /* stop timers */ });
await novaOS.events.on('system:wake', () => { /* resync */ });
await novaOS.events.on('system:lock', () => { /* clear sensitive UI */ });
```

`system:sleep`, `system:wake`, and `system:lock` are benign allowlist names (like `system:themeChanged`): no `system:events` grant, no domain gate, empty payloads. They fire when SessionManager suspends/resumes/locks the session. (Do not duplicate Chromium 159's native `MediaSession`, wake lock, battery, `onLine`, or page-lifecycle APIs — subscribe to the OS events instead.)

## 40.4 Custom URL protocols (protocolIntent.v1 — manifest.handles.protocols, no permission)

```json
{
  "handles": {
    "protocols": ["myapp"]
  }
}
```

```js
// The launch that carried the intent replays it to the first listener:
const off = nova.app.onProtocol((intent) => {
  // intent: { scheme: 'myapp', url: 'myapp://open/notes/42' }
  openNote(intent.url.split('/').pop());
});
// Later opens of myapp://... arrive live as the same callbacks.
```

The host protocol router prefers the saved per-scheme default, launches the handler with a `protocolIntent`, and pushes to an already-running sandbox instead of opening a second window. Custom-scheme URLs reach it whenever the shell opens a URL — a link clicked in an OS page, the host's global URL opener, or a popup the shell intercepts — and a scheme no app declares opens nothing. (For `http(s)` links keep `novaOS.app.openUrl`; protocols are a selection declaration, not a permission.)

## 40.5 Tray icon (system:tray — tray.v1)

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
  // event: { trayId, actionId }
  if (event.actionId === 'sync') syncNow();
});
// later: await novaOS.tray.remove();
```

One icon per app, at most 32 menu items (`RESOURCE_LIMIT` / `INVALID_ARGS`).
The limit is enforced against *open* windows: a second window of the same app
is refused, while an app that has been closed and opened again simply takes
its existing icon over.

The icon belongs to the app, not to the window that created it. It stays in
the tray after the app closes and comes back after a reboot, so a typical app
calls `tray.create()` once on every launch and never has to recreate
anything. A menu item chosen while the app is closed opens the app and is
delivered to it right after its `nova:ready` handshake (`onAction` fires with
`{trayId, actionId}` as usual). `tray.remove()` deletes it for good.

The icon shows the app's own icon inside a small tile, so an app can never be
mistaken for one of the system's status buttons (the notification bell in
particular). `icon` picks one of the allowlisted glyphs instead, drawn inside
the same tile.

## 40.6 Global shortcuts (system:shortcuts:global — shortcuts.v1)

```js
let shortcutId;
try {
  shortcutId = (await novaOS.shortcuts.registerGlobal('Ctrl+Alt+P')).shortcutId;
} catch (error) {
  // error.code === 'HOTKEY_UNAVAILABLE': the OS already has this combination.
  // Nothing is registered for the app; offer another accelerator instead.
}
const off = novaOS.shortcuts.onTriggered(() => {
  // { shortcutId, accelerator }
  togglePalette();
});
// later: await novaOS.shortcuts.unregisterGlobal(shortcutId);
```

16 shortcuts per app; the reserved OS keys (Super/Meta/Cmd family, Escape) are rejected with `INVALID_ARGS`. If the OS will not grant the combination (another application usually owns it), `registerGlobal` rejects with `HOTKEY_UNAVAILABLE` and no shortcut is registered — pick another accelerator. In-page hotkeys need no grant — this is the works-while-unfocused tier.

## 40.7 Desktop widgets (system:widgets — widgets.v1)

```js
const { widgetId } = await novaOS.widgets.update({
  html: '<div>Now playing: <span data-nova-field="track">—</span></div>',
});
const off = novaOS.widgets.onAction((event) => {
  // event: { widgetId, type: 'click'|'input'|'change', action, field, value? }
  if (event.field === 'track') marquee(event.value);
});
// later: await novaOS.widgets.remove(widgetId);
```

HTML is DOMPurify-sanitized and rendered script-free (4 widgets/app, 30 updates/min). The result also carries `created`: `true` when this call made a new widget (an unknown `widgetId` creates one too) and `false` when it updated the widget you named. Only `[data-nova-action]`/`[data-nova-field]` interactions are pushed back — never raw DOM events.

## 40.8 Screen capture (device:screen-capture — screenCapture.v1)

```js
const stream = await novaOS.media.getDisplayMedia();
// stream: MediaStream of the user-picked screen/window, or {cancelled:true}
if (!stream.cancelled) {
  // attach it: videoEl.srcObject = stream;
}
```

The trusted host picker (`chrome.desktopCapture.chooseDesktopMedia`) lists screens and windows; the app only receives the chosen source's stream id and name. Cancellation resolves `{cancelled:true}`.

## 40.9 System audio loopback (device:audio-loopback — systemAudio.v1)

```js
const stream = await novaOS.media.getSystemAudio();
// stream: audio-only MediaStream of the PulseAudio/PipeWire monitor
if (!stream.cancelled) {
  // feed stream into your recorder / Web Audio graph
}
```

No sound server → `UNAVAILABLE` `System audio loopback is unavailable`.

## 40.10 Persisted file handles (fs:persist-handles — persistHandles.v1)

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

Only ids the user picked this session are retainable (32/app); retention is keyed per `(uid, appId, signer)` so a re-signed build inherits nothing.

## 40.11 Save media into the shared folders (fs:write:media)

```js
// Facade: the filename extension infers the media family.
await novaOS.fs.write('shared:/Pictures/cover.png', '<PNG bytes>');
await novaOS.fs.write('shared:/Music/track.wav', '<WAV bytes>');
// Folders for a project:
await novaOS.fs.mkdir('shared:/Pictures', 'Trip2026');
```

`image/*` into `shared:/Pictures`, `audio/*` into `shared:/Music`, `video/*` into `shared:/Videos` — no `fs:access`, no save dialog. On the raw `nova:fs:write` channel an explicit `mimeType` decides the family instead of the extension; a non-matching MIME rejects with `PERMISSION_DENIED`, and everything outside the three folders keeps the ordinary rules.

## 40.12 Trash management (fs:trash — trash.v1)

```js
const items = await novaOS.fs.trash.list();
// items: { id, name, type, mimeType, size, parentId }[]
if (items[0]) await novaOS.fs.trash.restore(items[0].id);
// else: await novaOS.fs.trash.empty(); // asks the user first
```

`restore` returns the item toward its original parent (Desktop fallback); `empty` permanently deletes after a host confirm — declining resolves `{cancelled:true}`.

## 40.13 Background geolocation and geofences (device:geolocation:background — geofence.v1)

```js
const watch = await novaOS.geolocation.watchPosition((fix) => {
  // fix: { watchId, position: { coords, timestamp } }
  map.moveTo(fix.position.coords); // your map object
});
await novaOS.geolocation.addGeofence({
  name: 'home', latitude: 51.5, longitude: -0.12, radius: 100,
});
const off = novaOS.geolocation.onGeofence((event) => {
  // event: { geofenceId, name, type: 'enter'|'exit', latitude, longitude, at }
  if (event.type === 'enter') startHomeMode(event.name);
});
// later: await watch.clearWatch();
```

One watch per app (poll 1000–60000 ms), 16 geofences with a 50 m minimum radius; enter/exit transitions re-arm only after the position clears the boundary. The grant is re-checked every poll — revocation stops delivery mid-watch.

## 40.14 Long-running background tasks (system:background:task — bgTask.v1)

```js
const { taskId } = await novaOS.background.startTask('Encoding trip.mp4');
const off = novaOS.background.onTaskStopped((event) => {
  // event: { taskId, name, reason: 'stopped', at }
  if (event.taskId === taskId) showResumableUi();
});
// when the encode finishes: await novaOS.background.stopTask(taskId);
```

While a task runs, the scheduler re-arms the 10 s wake deadline (30-minute hard ceiling) and a pinned Stop-badge notification is the user's kill switch. 4 tasks per app; tasks die with the sandbox.

## 40.15 Autofill provider (system:autofill — autofill.v1)

When the user focuses a password, passkey, card or address field in any app,
the OS asks every registered provider for that kind of field and shows the
answers in a popup of its own, drawn over the app. The user picks one with a
click or the arrow keys and Enter; the OS then writes **only the matching
value** of that one record into **only the field that had focus**. The
requesting app never sees the list — it receives a single field value, as if
the user had typed it.

```js
await novaOS.autofill.registerProvider(['password', 'passkey']);
const off = novaOS.autofill.onQuery(async (query) => {
  // query: { callId, type, origin, formFields: [{ name, type }], requester: { appId, name } }
  const entries = await vaultLookup(query.requester?.appId ?? query.origin);
  if (!entries.length) return novaOS.autofill.reply(query.callId, null); // cancel
  await novaOS.autofill.suggest(query.callId, entries.map((entry) => ({
    title: entry.user,                 // shown as the main line
    fields: { username: entry.user, password: entry.secret },
  })));
});
```

Prefer `suggest()` with a list; `reply(callId, fields)` is the single-record form and shows as one suggestion. Each suggestion carries at most 32 fields of 4096 characters, and a query expires after 60 s or as soon as the user leaves the field. A reply that arrives after its query ended resolves to `{success:true, delivered:false, reason:'inactive'}` — nothing is filled and nothing throws; `NOT_FOUND` is reserved for a reply from an app that is not the provider the query was pushed to. Secrets are masked in the popup; the provider's registered app name is shown next to every suggestion so the user can see where it comes from.

Registration persists. `registerProvider()` is something an app does on each
launch, but the OS remembers the registration after the app closes: when a
field asks for a kind only a closed provider can fill, the OS opens that
provider headlessly (no window) for the query and closes it again once it has
been idle for a couple of minutes. The user never has to keep a vault window
open. A headless copy is handed over as soon as the user opens the app
normally. Users can switch a provider off or forget it in **Settings →
Autofill**, and a revoked `system:autofill` grant removes the registration
altogether.

The OS also has a built-in provider, the **Autofill vault** (Settings →
Autofill): logins, cards and addresses the user saves themselves, encrypted
at rest and offered alongside app providers. Nothing needs to be installed
or kept open for it.

Only the trusted host broker starts queries; credentials flow provider → broker → the OS popup → the picked field, never through a requesting app's page. The requesting app does report that one of *its own* fields has focus (`nova:autofill:focus`), so it can ask for the popup at a field of its choosing — the user still has to pick, exactly as in any browser's autofill.

---
