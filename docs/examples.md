# `.novaapp` Examples — Working Code Cookbook

Runnable recipes for NovaByte OS (NBOSP) `.novaapp` apps. Each example gives
the relevant manifest fields, code, and common failure behavior. Exact
signatures and current limits are in [`api-reference.md`](api-reference.md).

**Audience:** `.novaapp` developers. Sibling documents: [`guide.md`](guide.md) (app journey and manifest format), [`build.md`](build.md) (packaging, signing, and distribution), [`permissions.md`](permissions.md) (permission catalog and prompt behavior), and [`api-reference.md`](api-reference.md) (every channel, facade method, and rate limit). This file is a cookbook — it links out instead of duplicating reference tables.

**Two rules that hold everywhere:**

1. Facade choice: prefer `window.novaOS.*` (v2, frozen, normalized results); use `window.nova.*` for v1-only surfaces (`files`, `appearance`, `overlay`, `contextMenu`, `wallpaper`, `home`, `browser`, `ipc`); use `nova.ipc(type, payload)` only for channels with no facade method. Full mapping in [`api-reference.md` §1](api-reference.md).
2. There is no `window.nova.ready` callback. The `nova:ready` handshake fires automatically before your scripts run; read the launch snapshot with `await novaOS.ready.get()` → `{ appId, permissions, optionalPermissions, osVersion, securityPatch, username }`.

---

## Startup ordering — register queued-event handlers first

Alarms, inbound shares, and push messages can be queued while the app is
closed. The host flushes queued events immediately after the `nova:ready`
response, so install listeners synchronously before awaiting unrelated setup:

```js
const stopAlarm = window.novaOS.alarms.onAlarm(handleAlarm);
const stopShare = window.novaOS.share.onInbound(handleShare);
const stopPush = window.novaOS.push.onMessage(handlePush);

function handleAlarm(event) { console.log('alarm', event.name); }
function handleShare(share) { console.log('share', share.sourceAppId); }
function handlePush(message) { console.log('push', message.id); }
async function loadAppState(info) { console.log('starting', info.appId); }

async function start() {
  const info = await window.novaOS.ready.get();
  await loadAppState(info);
}

void start();
```

Likewise, await `nova.ipc.provide(endpoint, handler)` before advertising the
provider as ready to other apps. A caller made before the provider registers
is not held for later delivery.

## 1. Hello world — from folder to running app

**Goal.** Build, install, and launch a minimal app.

**Permissions.** `device:notifications` (low risk — auto-granted, no dialog), `clipboard:read` (high risk, optional — never prompted at launch).

### Project layout

Use this folder layout as the source project:

```text
my-apps/
└── hello/
    ├── manifest.json
    ├── index.html
    └── app.js
```

Example manifest:

```json
{
  "id": "com.example.hello",
  "name": "Hello",
  "version": "1.0.0",
  "entry": "index.html",
  "description": "Smallest verified NovaByte app",
  "author": "Example Co",
  "permissions": ["device:notifications"],
  "optionalPermissions": ["clipboard:read"],
  "permissionReasons": {
    "device:notifications": "Tell you when a saved note is ready.",
    "clipboard:read": "Read text when you choose Paste."
  }
}
```

Required fields are `id`, `name`, `version`, and `entry`; use a reverse-domain
app id such as `com.example.hello`.

### `com.example.hello/index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <script type="module" src="app.js"></script>
    <title>Hello</title>
  </head>
  <body><p id="greeting">Starting</p></body>
</html>
```

### `com.example.hello/app.js`

```js
// window.nova / window.novaOS are injected before this file runs — no
// import, no handshake needed. Re-read the launch snapshot if you want it:
const info = await window.novaOS.ready.get();
// Returns the launch snapshot documented in api-reference.md §4.12.

await window.novaOS.storage.set('greeting', 'hello');
const value = await window.novaOS.storage.get('greeting'); // 'hello'
document.getElementById('greeting').textContent = value;
```

### Build and install

Export the project as a `.novaapp` using the workflow in
[`build.md`](build.md). Install the exported package by dropping it onto
**App Manager**, choosing **Install** in App Manager, or using the Files app.

### What the user sees

- **First launch:** `device:notifications` is low risk and may be silently granted. `clipboard:read` is optional, so request it when the user chooses Paste (Example 12).
- A window titled "Hello" showing "hello".
- The app appears in the launcher. Its trust status depends on the signing key
  and whether that key is trusted by this OS installation.

### Failure modes

| Symptom | Typical message |
|---|---|
| Missing manifest field | `Missing required field: id` (or another required field) |
| Invalid app id | `Invalid app ID "<id>". Must be reverse domain format.` |
| Non-semver version | Warning; use `x.y.z` for releases |
| Wrong file selected | `Please select a valid .novaapp package.` |
| Invalid package JSON | `Package is not valid JSON.` |
| Package content flagged | Review the generated files, especially active markup and development-time bundles; do not try to bypass the scanner |
| Programmatic install returns `SCANNER_UNAVAILABLE` or `SCAN_FAILED` | The scanner could not complete, so the unattended install fails closed; resolve the runtime issue before retrying |

### Shared-library manifest and import

Declare a third-party library in the app manifest, using its publisher's
signer name and the SHA-256 hash of the `.novalib` package. Replace the
example id, signer, hash, and export with the values from the library package:

```json
{
  "uses": [
    {
      "id": "com.example.format",
      "signer": "Example Publisher",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    }
  ]
}
```

After launch, wait for the loader and import only names listed in the library's
`exports`:

```js
await NovaLibraries.ready;
const { formatDate } = await NovaLibraries.import('com.example.format');
```

Importing code does not add permissions to the app. The library must match the
declared signer and package hash; see [`build.md`](build.md#embed-and-pin-a-library-in-an-app).

---

## 2. Storing data — key-value storage with quotas

**Goal.** Persist small structured state per app, watch the quota, and handle the two `STORAGE_FULL` cases.

**Permissions.** None. Storage is always scoped to your app.

### Code

```js
const s = window.novaOS.storage;

await s.set('greeting', 'hello');            // mutation → undefined
await s.set('prefs', { theme: 'dark' });     // any JSON value
const v = await s.get('greeting');           // 'hello' (or null when absent)
const keys = await s.keys();               // ['greeting', 'prefs'] (ordered)
const { usage, budget } = await s.usage(); // bytes; budget = your 256 MiB default
await s.remove('greeting');
await s.clear();                           // wipes ONLY this app's namespace
```

Raw-channel equivalents (identical store, unnormalized results):

```js
await nova.ipc('nova:storage:set', { key: 'greeting', value: 'hello' });
const { value } = await nova.ipc('nova:storage:get', { key: 'greeting' });
```

### Quota behavior

- **Storage budget: 256 MiB per app by default.** The OS may configure it.
- **Per-value cap: 5 MiB (5,242,880 bytes)** — a larger value rejects with `STORAGE_FULL`.
- Storage quota failures reject with `STORAGE_FULL`; handle the error rather
  than assuming a write succeeded.

### What the user sees

Storage is silent. Users can review app storage usage in Settings.

### Failure modes

| Cause | Error |
|---|---|
| Key outside `/^[\w\-. ]+$/` (e.g. `'a/b'`) | `INVALID_ARGS: Invalid storage key`  |
| Value with cycles / non-JSON | `INVALID_ARGS: Value is not JSON-serializable: ${e.message}` |
| Single value > 5 MiB | `STORAGE_FULL: Value exceeds 5242880 byte limit` |
| Namespace > 256 MiB (or user > 2 GiB) | `STORAGE_FULL: Storage quota exceeded` / `Account storage quota exceeded` |

A storage service failure makes `get` reject with `STORAGE_READ_FAILED`, so catch it separately from the `null` you get for a missing key. Don't treat a rejected read as "empty" and write defaults over the top of data that may still be there.

For anything bigger than key/value or for file-shaped data, use Example 3 or Example 17.

---

## 3. Reading and writing files — app-private data vs user-picked files

**Goal.** Save app state as files, and import/export real user documents through the picker.

**Permissions.** None for your own `/data/` tree. User-picked files are granted by the pick itself. Shared media needs `fs:read:images`, `fs:read:video`, or `fs:read:audio`; broad shared access needs `fs:access` (manual, Settings-only).

### App-private paths — the `appdata:/` root

```js
const fs = window.novaOS.fs;

// appdata:/ maps to /data/<your-app-id>/ — pass paths relative to that root.
await fs.appdata.write('notes/todo.txt', 'hello');
const rec = await fs.appdata.read('notes/todo.txt');
const dir = await fs.appdata.list('notes');
await fs.appdata.remove('notes/todo.txt');
```

### Directory and file management

**Permissions.** Own `/data/` paths need no permission. Watching a path additionally requires `fs:watch` and read access to that path.

```json
{
  "permissions": ["fs:watch"],
  "permissionReasons": {
    "fs:watch": "Keep the file list current while this app is open."
  }
}
```

```js
const fs = window.novaOS.fs;
await fs.mkdir('/data/', 'work');
await fs.mkdir('/data/', 'archive');
await fs.write('/data/work/draft.txt', 'Draft');

const stopWatching = await fs.watch('/data/work', (change) => {
  console.log(change.kind, change.path);
});

const beforeRename = await fs.stat('/data/work/draft.txt');
console.log(beforeRename);
await fs.rename('/data/work/draft.txt', 'final.txt');
await fs.move('/data/work/final.txt', '/data/archive/');

if (typeof stopWatching?.unwatch === 'function') {
  await stopWatching.unwatch();
}
```

`stat` returns a raw `{ success, stat }` response; `rename` and `move` return their raw result objects. Watch delivery is best-effort: at most 8 watchers per app, 60 pushed events/minute, and missed changes should be handled by polling.

Raw `nova:fs:*` paths start at `/data/` and are scoped to your app: `/data/notes.txt` becomes `/data/<your-app-id>/notes.txt`. Two rules:

- Always write `/data/` **with the trailing slash**; never embed your own app id — your app can access only its own private subtree.
- Your app root is pre-populated with `files/ cache/ databases/ shared_prefs/` subfolders — organizational only.

### User-picked files — picker returns a scoped token

```js
// OPEN: user-mediated, no permission. accept ≤ 20 MIME and/or '.ext' entries.
const opened = await window.nova.files.open();
if (!opened.cancelled) {
  const f = opened.file;               // { id, name, path, mimeType, size, content }
  // Host-path binary files come back as base64 with f.encoding === 'base64';
  // VFS picks must be text or the open call rejects with UNSUPPORTED_TYPE.
  // f.id is a picked-file token: usable with nova:fs:* for THIS sandbox's
  // lifetime — read/write only that file using raw payloads { id } and
  // { id, content }; novaOS.fs.read/write take path strings instead.
}

// SAVE: the user chooses the destination; you supply the bytes.
const saved = await window.nova.files.save({
  title: 'Export notes',
  filename: 'notes.txt',
  mimeType: 'text/plain',
  content: 'Exported content',
});
if (!saved.cancelled) console.log('Saved to', saved.file.path);
```

The v2 facade covers both families: `novaOS.dialog.pickOpen({ accept, multiple: true })` (multi-select ≤ 25 files → `files:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}[]` plus the first/legacy `file:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}`) and `novaOS.dialog.pickSave({ suggestedName: 'out.txt' })`.

Use `novaOS.dialog.pickSave({ suggestedName: 'out.txt' })`. The underlying styled and system dialog channels accept `suggestedName`; `defaultName` is passed through but is not the save-dialog field read by the implementation.

### The modify / rename / move caveat on shared files

A picked **shared** file (one you don't own) is usable, but every destructive mutation — overwrite, rename, move, or delete — requires user confirmation each time. If confirmation is unavailable, the call fails with `UNAVAILABLE: User confirmation is required to overwrite a shared file`. Your own `/data/` files never prompt. `fs:access` holders skip the prompts but still never see another app's private tree.

```js
// Write back to a user-opened file using the picked id:
await nova.ipc('nova:fs:write', { id: opened.file.id, content: 'Updated' });
```

### What the user sees

- Own-data reads/writes: silent.
- Pickers: a real system dialog; the app only ever receives what the user picked.
- Shared-file mutations: a confirm dialog naming the operation.

### Failure modes

| Cause | Error |
|---|---|
| `accept` malformed (`nova:files:open`) | `INVALID_ARGS: accept must be an array of at most 20 MIME types and/or file extensions (e.g. ".json")`  |
| `accept` malformed (`nova:dialog:open` / `nova:sysdialog:open`) | `INVALID_ARGS: accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")`  |
| Picked file > 10 MB (`nova:files:open`) | `FILE_TOO_LARGE: Selected files are limited to 10 MB` (VFS pick) or `PICKER_ERROR: Selected files are limited to 10 MB` (host-path pick)  |
| Picked file > 10 MB (`novaOS.dialog.pickOpen` default / `nova:sysdialog:open`) | `DIALOG_ERROR: Selected files are limited to 10 MB`  |
| `novaOS.dialog.pickOpen({style:'system'})` / `nova:dialog:open` | no size cap — it reads the app-accessible sandbox VFS only  |
| Non-text file through `nova:files:open` | `UNSUPPORTED_TYPE: Selected file is not available as text`  |
| Multi-select > 25 | `LIMIT_REACHED`  |
| Reading another app's `/data` | `NOT_FOUND` (ownership enforced) |
| Deleting a filesystem root | `PROTECTED_LOCATION: System filesystem roots cannot be deleted`  |
| Reading shared image without `fs:read:images` | `PERMISSION_DENIED` (per-media gate) |

---

## 4. Notifications — channels, tags, actions, rate limits

**Goal.** Post user-visible notifications through declared channels, update them in place, and receive action-button taps.

**Permissions.** `device:notifications` (low risk, auto-granted) — covers every notifications channel.

### Manifest — declare channels up front

```json
{
  "id": "com.example.chat",
  "name": "Chat",
  "version": "1.0.0",
  "entry": "index.html",
  "permissions": ["device:notifications"],
  "notifications": {
    "channels": [
      { "id": "messages", "name": "New messages", "importance": "high",
        "description": "One-to-one and group chats" },
      { "id": "sync", "name": "Sync status", "importance": "low" }
    ]
  }
}
```

Manifest channels are created before the first post. Or create one at runtime:
`await novaOS.notifications.createChannel('messages', 'New messages', 'high')`
→ `{ success, created, channel: { id, name, importance } }`. Importance is
one of `none | low | default | high`; `none` is accepted but maps to
`default`, and importance is locked at creation. Only the user can mute a
channel.

### Posting, tag updates, progress

```js
const n = window.novaOS.notifications;

const r1 = await n.post({
  title: 'Ada', body: 'Lunch at 1?', channelId: 'messages',
  tag: 'conv-42',
  actions: [{ id: 'reply', label: 'Reply' }, { id: 'mute', label: 'Mute' }],
});
// → { success: true, posted: true, updated: false, id: string, importance: string }

// Same tag updates IN PLACE (keeps position; omitted actions/progress are
// inherited — only explicit actions:[] or progress:null clears them):
await n.post({
  channelId: 'messages', tag: 'conv-42',
  title: 'Ada', body: '3 new messages',
  progress: { value: 25, max: 200 },   // or { indeterminate: true }
});

const done = await n.consumeActions();
// → { success: true, actions: [ { appId, notifId, tag, actionId, label,
//                                title, clickedAt } ] }   (drains exactly once)
```

Notification actions are pull-only: tapping a button opens your app and queues the tap. Call `consumeActions` on launch and when the app regains focus.

### Rate limits

- **10 new posts per minute** per app → `RATE_LIMITED: Max 10 notifications per minute`.
- **60 tag updates per minute** (a separate limit for tagged updates) → `RATE_LIMITED: Max 60 notification updates per minute`.

### What the user sees

- `high` importance displays a longer toast; `default` displays a shorter toast; `low` is panel-only. The notification panel retains recent entries.
- Muting your channel in the panel means posts resolve `{ success: true, posted: false, reason: 'CHANNEL_MUTED', importance }` — not an error.

### Failure modes

| Cause | Error |
|---|---|
| Post to undeclared/unknown channel | `INVALID_ARGS: Unknown notification channel 'x' — create it first (nova:notifications:createChannel) or declare notifications.channels in the manifest`  |
| 11th new post in a minute | `RATE_LIMITED: Max 10 notifications per minute` |
| Bad channel id at creation | `INVALID_ARGS: channel id must match ^[a-zA-Z0-9_-]+$ and be <= 64 chars` |
| > 32 channels | `LIMIT_REACHED: Max 32 channels per app` |
| Channel name missing | `INVALID_ARGS: channel requires a non-empty name (<= 60 chars)` |
| No grant | `PERMISSION_DENIED: device:notifications permission required` |

Clamps: title ≤ 120, body ≤ 500, action label ≤ 40 chars, 3 actions per notification.

---

## 5. Networking — fetch, WebSocket, and the internal/external split

**Goal.** Call HTTP APIs and hold WebSocket connections, with the right `net:*` grants.

**Permissions.** `net:external` (public HTTPS/WSS — auto-granted), `net:internal` (localhost, private ranges, `api.novabyte.internal`, `.local`-style names — prompted; internal HTTP/WS may be used), `net:websocket` (public WSS — auto-granted).

### Plain `fetch` is intercepted

The OS mediates `fetch` and XHR requests; you do not need to call `nova:net:fetch` directly.

Classification is by hostname: `localhost`, `api.novabyte.internal`, RFC1918/loopback/link-local IPv4 and IPv6 → internal; everything else → external. One exception: fetching **your own bundled files** (same-origin under `/api/apps/serve/<sandboxId>/`) bypasses the bridge entirely and needs no `net:*` grant. Bridged responses are capped at **8 MiB while streaming** and each request times out after **15 s**; request bodies use the `httpBodyBytes` budget (16 MiB default). Bundled files are served locally.

### WebSocket

```js
// Requires net:websocket (+ net:internal for private/first-party hosts)
const ws = await window.novaOS.net.websocket('wss://socket.example.com/feed');
// Handle: { wsId, readyState, onMessage(cb), onError(cb), onClose(cb),
//           send(data), close(code, reason) }

ws.onMessage((msg) => console.log('frame', msg.data));   // push: { wsId, data }
await ws.send({ op: 'subscribe', channel: 'prices' });
await ws.close(1000, 'done');          // defaults {code:1000, reason:'done'}
```

External WebSocket connections require `wss://`; `ws://` is allowed only for internal destinations with `net:internal`. URLs with embedded credentials are rejected outright; cloud-metadata literals (`169.254.169.254`, `fd00:ec2::254`) are invalid destinations on both surfaces.

### What the user sees

Nothing for auto-granted `net:external`/`net:websocket`. `net:internal` produces a standard permission dialog when first needed.

### Failure modes

| Cause | Error |
|---|---|
| Missing `net:internal` on private host | `PERMISSION_DENIED: net:internal permission required for private or first-party WebSocket destinations`  |
| Missing `net:websocket` grant | `PERMISSION_DENIED` |
| Non-HTTP(S) URL | `INVALID_ARGS: Only http and https URLs are allowed` |
| Plain HTTP to a public destination | `INVALID_ARGS: HTTPS is required for external network requests` |
| Plain WS to a public destination | `INVALID_ARGS: WSS is required for external WebSocket connections` |
| Metadata host | `INVALID_ARGS: Cloud metadata endpoints are not reachable from apps` |
| Bad method | `INVALID_ARGS: Method not allowed: TRACE` |
| Request body > 16 MiB | `PAYLOAD_TOO_LARGE: Binary request body exceeds the 16 MiB limit`  |
| Response body > 8 MiB | `PAYLOAD_TOO_LARGE` |
| Fetch exceeds 15 s | `TIMEOUT` |
| WebSocket does not open within 10 s | `TIMEOUT` |
| More than 4 app sockets or 30 sends/s | `RESOURCE_LIMIT` / `RATE_LIMITED` |
| Frame exceeds 1 MiB | `PAYLOAD_TOO_LARGE` for outbound sends; oversized inbound frames close the socket |
| Proxy failure (external branch) | `NETWORK_ERROR`  |
| send on closed/unknown socket | `INVALID_STATE` / `NOT_FOUND: WebSocket connection not found`  |

Incoming WebSocket frame checks happen after Chromium delivers the frame, so the 1 MiB cap does not bound native socket buffering.

---

## 6. Named alarms — scheduled moments

**Goal.** Schedule one future moment or a recurring period for delivery while the app is live.

**Permissions.** `system:schedule` (System / Medium).

### Code

```js
const a = window.novaOS.alarms;

async function syncData() {
  // Keep the task short; alarms are delivered to a live app.
}

await a.create({ name: 'reminder', when: Date.now() + 60_000 }); // one-shot
await a.create({ name: 'sync', periodMinutes: 30 });               // periodic
const all = await a.getAll(); // [{ name, when, periodMinutes, scheduledTime }]

const off = a.onAlarm((fire) => {
  if (fire.name === 'sync') {
    void syncData();
  }
});

await a.clear('reminder');      // → undefined; raw channel returns `{success:true,cleared}`
```

### Rules that bite

- **15-minute floor** on `periodMinutes`.
- Exactly one of `when` (future epoch ms, ≤ 1 year out) or `periodMinutes` — `INVALID_ARGS` quoting the violated constraint.
- Names: 1–64 chars, `/^[\w.:\-]+$/`; re-creating a name replaces it (no budget burn); **max 32 alarms** → `RATE_LIMITED: Max 32 alarms per app`.
- **Alarms never wake a closed app.** Periodic alarms skip missed cycles while
  closed; one-shot alarms can be queued and delivered after the next
  `nova:ready`. Alarms schedule *moments*; the background scheduler runs
  *code* — if you need work while closed, see Example 7.

### What the user sees

Nothing — alarm delivery is an in-app push (`nova:background:alarm`), not a notification. Post via Example 4 if the user should see something.

---

## 7. Background execution — Tier 1 wakes and Tier 2 stay-alive

**Goal.** Do periodic work while closed (Tier 1), or keep a live process after the window closes (Tier 2).

**Permissions.** Tier 1 `system:background` (Medium). Tier 2 `system:background:live` (High). Tier 3 `system:autostart` (High, boot-list + grant, no runtime API).

### Tier 1 — scheduled wake

The OS periodically wakes eligible apps for short background work. Keep each
task brief and call `wakeDone` when it finishes:

```js
async function doQuickSync(wokeAt) {
  // Perform a short sync; respect the supplied deadline.
}

const stopListening = window.novaOS.background.onWake(async ({ wokeAt }) => {
  try {
    await doQuickSync(wokeAt);
  } finally {
    await window.novaOS.background.wakeDone();
  }
});
```

The wake does not grant other permissions. For example, posting a notification
still requires `device:notifications`.

### Tier 2 — stay alive after close

Holding the grant is not enough; the app opts in **per session**:

```js
// Requires system:background:live
const { enabled } = await window.novaOS.background.stayAlive();   // → {enabled:true}
await window.novaOS.background.stayAlive(false);                    // opt back out
// v1: window.nova.stayAliveInBackground / (false)
```

Once opted in, closing the window reparents the webview into a hidden host container with all live state (sockets, subscriptions) intact, for the OS-page lifetime — no time limit.

### What the user sees

- Tier 1: no visible window while the background task runs.
- Tier 2: a one-time toast, then a **pinned, non-dismissible notification with a Terminate button** — and a Terminate action so the user can stop it. Reopening from the launcher reattaches the same process and clears the pin; closing again re-backgrounds without a second `stayAlive` call.

### Failure modes

| Cause | Error |
|---|---|
| `stayAlive` without `system:background:live` | `PERMISSION_DENIED`  |
| Ineligible wake (disabled app, revoked grant, unknown id) | honest `false` from the scheduler — nothing reaches your app  |

---

## 8. Push delivery — server-to-app messages

**Goal.** Let your backend wake your app with messages, including while it is closed.

**Permissions.** `push:receive` (System / Medium).

### App side

```js
const p = window.novaOS.push;

const { token, endpoint, subscribed } = await p.register();
// token: 'nps_<32 hex>' (idempotent per install)
// endpoint: absolute URL ending in '/api/push/publish'
// Hand `token` to YOUR backend. If subscribed === false (offline), retry.

const off = p.onMessage((message) => {
  // message: { appId, id, title?, body?, data?, sentAt, queued? }
  if (message.queued) drainAfterRelaunch(message.data);
});

await p.unregister(); // revokes the token and drops the queue
```

### Backend side

```bash
curl -X POST https://<os-host>/api/push/publish \
  -H 'content-type: application/json' \
  -d "{\"token\":\"$PUSH_TOKEN\",\"title\":\"New message\",\"body\":\"Ada says hi\",\"data\":{\"conversationId\":\"c-42\"},\"id\":\"msg-7\"}"
```

The endpoint is untrusted by design; possession of the token is the capability.
Its global per-IP rate limit is **100 requests per 15 minutes by default**
(configurable with `RATE_LIMIT_MAX_REQUESTS` and `RATE_LIMIT_WINDOW_MS`); excess
requests receive HTTP `429`. Success is `200 {delivered:true}`; offline is
`202 {delivered:false, reason:'device-offline'}`; an unknown token is
`404 {delivered:false, reason:'unknown-token'}`; malformed fields return `400`
with reasons `invalid-token|invalid-title|invalid-body|invalid-id|invalid-data|data-too-large`.

### Delivery ladder (re-checked on every message)

| App state | What happens |
|---|---|
| Running (window or Tier-2 keep-alive) | `nova:push:message` push — immediate |
| Closed, holds `system:background` | Queued (≤ 8) + Tier-1 wake requested; flushes right after the woken ready handshake |
| Closed, message has title/body | OS displays a notification **attributed to your app** (same sanitizer + your 10/min notification budget) and queues the data |
| Closed, data-only | Queued (≤ 8), delivered after next `nova:ready` with `queued: true` |
| Revoked / disabled / uninstalled | Dropped at the door |

Message caps at the publish endpoint: `title` ≤ 200, `body` ≤ 2000, `data` a
JSON object whose serialized UTF-8 encoding is ≤ 4096 bytes, and `id` ≤ 64 chars.

The server stores up to 64 pending messages per token for seven days in SQLite. The OS acknowledges a message after accepting it into its delivery ladder; until then the server retries it on reconnect and periodically on a live stream. This is at-least-once delivery: a message can be repeated if the acknowledgement is lost. Apps should use their own `id` for deduplication. No per-day publish-volume budget is implemented. The enforced limits are the payload field caps above and the server's global `/api/*` rate limiter.

### What the user sees

Nothing until a message with `title`/`body` lands while the app is closed — then an OS notification in your app's name. The server mailbox is bounded to 64 pending messages per token and seven days; entries beyond those limits expire or are dropped. It is not an unlimited or permanent archive. For must-not-lose data, push a pointer and fetch over your own channel.

---

## 9. App-to-app IPC — providers, callers, broadcasts

**Goal.** Two of your apps (or cooperating third-party apps) exchange data through host-brokered endpoints and broadcasts.

**Permissions.** `apps:communicate` (High) on **both** sides. Declare endpoints and broadcast actions in the manifest before use.

### Provider — `com.example.contacts`

```json
{
  "id": "com.example.contacts",
  "permissions": ["apps:communicate"],
  "ipc": {
    "exports": ["provider:com.example.contacts.lookup"],
    "receives": ["com.example.notes.changed"]
  }
}
```

```js
const stop = await window.nova.ipc.provide(
  'provider:com.example.contacts.lookup',
  async ({ endpoint, sourceAppId, data }) => {
    if (data?.query !== 'Ada') return null;
    return { id: 'contact-1', name: 'Ada' };
  }
);
// stop unregisters.
```

### Caller — any other app holding `apps:communicate`

```js
const response = await window.nova.ipc.call(
  'com.example.contacts',
  'provider:com.example.contacts.lookup',
  { query: 'Ada' }
);
console.log(response.result);   // provider's return value, spread onto the response
```

### Broadcast

```js
const off = await window.nova.ipc.onBroadcast(
  'com.example.notes.changed',
  ({ sourceAppId, data }) => refreshNote(data.noteId)
);
await window.nova.ipc.broadcast('com.example.notes.changed', { noteId: 'note-1' });
// → { delivered: <count of matching live subscribers> }
```

### Rules

- Endpoint names use `service:` or `provider:` followed by lowercase letters, digits, dots, underscores, or hyphens; actions use lowercase letters, digits, dots, underscores, colons, or hyphens.
- Requests time out after **25 seconds**.
- Payloads are limited to the configured IPC payload budget (256 KB by default).
- Rate limit: **20 calls per minute** per app for invokes and broadcasts separately.
- The provider app must be running and have registered the endpoint.
- Sandbox closure cancels in-flight calls: `'An app sandbox closed before the IPC request completed'`.

### What the user sees

Nothing — this is app-to-app plumbing. Treat request and response data as untrusted on both sides; providers return only the minimum needed.

### Failure modes

| Cause | Error |
|---|---|
| Either side lacks the grant | `PERMISSION_DENIED: apps:communicate permission required` |
| Endpoint not in provider's `manifest.ipc.exports` | `NOT_FOUND: Target app does not export this endpoint`  |
| Provider installed but not running | `UNAVAILABLE: Target endpoint is not running`  |
| 21st call in a minute | `RATE_LIMITED: Max 20 app IPC calls per minute` |
| 21st broadcast in a minute | `RATE_LIMITED: Max 20 app broadcasts per minute`  |
| Payload over budget | `PAYLOAD_TOO_LARGE: IPC payload exceeds the 256 KB limit` |
| Provider never replies | `REMOTE_ERROR: Target app did not respond before the IPC timeout` |
| Registering an undeclared endpoint | `PERMISSION_DENIED: Endpoint is not declared in manifest.ipc.exports` |

---

## 10. Share target — receiving shares from other apps

**Goal.** Appear in the OS share sheet and receive shared text, URLs, or files, even while closed.

**Permissions.** `system:share-target` (System / Medium).

### Manifest + code

```json
{
  "shareTarget": { "mimeTypes": ["text/plain", "text/uri-list"] }
}
```

```js
const off = window.novaOS.share.onInbound(async (share) => {
  // share.file contains {id, name, mimeType, size}; use the raw channel to read by id.
  if (share.file) {
    const file = await window.nova.ipc('nova:fs:read', { id: share.file.id });
    importFile(file.data, file.encoding);
  } else {
    importSnippet(share.text ?? share.url);
  }
});
```

MIME patterns accept `type/*` and `*/*` wildcards; ≤ 20 patterns, no duplicates. Outbound side needs no permission: `await nova.share({ title, text, url, fileId })` opens the sheet (≤ 5 sheets/min; provide text, a URL, or a readable `fileId`; `url` must be credential-free HTTP(S)).

### Delivery semantics

- Delivery is **user-mediated**: the other app opens the sheet, the OS lists at most **6 matching targets**, and the user's pick is the consent.
- A live sandbox gets the `nova:share:inbound` push immediately; a closed target has the entry **queued (max 8)** and delivered right after its next launch with `queued: true`. The pick may open your window; the push never starts an app by itself.
- `title` is truncated to 120 characters; `text` is limited to 4000 characters (a longer value rejects with `INVALID_ARGS` rather than being truncated). Files are limited to 25 MiB and offered only to MIME-matching targets. The OS copies a selected file into the recipient app's private storage and sends its `{id, name, mimeType, size}` descriptor. Read the file by id through the raw `nova:fs:read` channel; the recipient app controls how long it keeps the copy.

### What the user sees

Your app's name (and icon) in the share sheet, listed as "Send to \<Your App\>". After picking, your app opens with the shared content.

---

## 11. Secrets — small encrypted credentials

**Goal.** Store API tokens/passwords encrypted at rest, isolated per app.

**Permissions.** `secrets:store` (Data / Medium).

### Code

```js
const sec = window.novaOS.secrets;

await sec.set('api-token', 'dN0tARealToken');        // → undefined
const token = await sec.get('api-token');             // plaintext | null
const labels = await sec.keys();                    // your key names, sorted
await sec.delete('api-token');
```

Secrets are encrypted at rest and isolated per app.

### Rules

- Budgets: **64 secrets per app, 8 KB (8192 bytes) per value, and 128-character keys**.
- **Secrets are excluded from data export/backup envelopes** — a backup can never carry credentials (Example 17). Encrypt it yourself if you truly need it portable.
- Secrets cannot be read by other apps. Invalid stored data is handled as a missing value.
- If the master key can't persist (locked-down FS), `set` still works for the session: the raw `nova:secrets:set` response reports `{ success: true, persisted: false }`. The v2 facade resolves `undefined`, so use the raw channel if the persistence result matters.

### Failure modes

| Cause | Error |
|---|---|
| 65th secret | `RATE_LIMITED` — message contains `Max 64`  |
| Value > 8192 UTF-8 bytes | `INVALID_ARGS` — message contains `8192 bytes`  |
| Key empty / 129 chars / untrimmed / control chars | `INVALID_ARGS`  |
| No grant | `PERMISSION_DENIED: secrets:store permission required`  |

By default, secrets are deleted on uninstall. An app may retain them by
declaring `stores.secrets.onUninstall: "keep"`; retained secrets remain scoped
to the signing owner and are not inherited by a differently signed install.
See [`guide.md`](guide.md) §10.

---

## 12. Small surfaces — clipboard, badge, wallpaper, appearance, locale, window

**Goal.** One verified snippet per utility surface. All are complete; none needs a manifest beyond the named permission.

```js
// Clipboard — write auto-granted (clipboard:write), read needs clipboard:read (high)
await window.novaOS.clipboard.writeText('copied');
const text = await window.novaOS.clipboard.readText(); // string | null
// Write with no system clipboard → CLIPBOARD_UNAVAILABLE; a failed read
// falls back to the last value this OS instance wrote. Raw: nova:clipboard:read/write

// Taskbar badge — system:badge; 0–999 or {text} 1–4 chars; 30/min; session-only
await window.novaOS.badge.set(3);
await window.novaOS.badge.set({ text: 'new' });
await window.novaOS.badge.clear();

// Wallpaper — NO permission; two allowlisted settings keys (system:settings exempt)
await window.novaOS.settings.set('wallpaperId', 'stock-teal');        // preset id only
await window.novaOS.settings.set('customWallpaper', dataUrl);         // image URL/data:
await window.nova.wallpaper.set('wallpaperId', 'stock-purple');       // legacy bridge
// Presets: stock-blue|stock-dark|stock-light|stock-green|stock-purple|
// stock-red|stock-gray|stock-teal. Kiosk policy prohibitWallpaperChange →
// POLICY_BLOCKED. wallpaperId must be a preset id or null/''; customWallpaper
// must be a string (an image URL or data URL) or null/'' — it is not decoded
// or validated as an image here.

// Appearance — get/onChange need no permission; set is allowlisted, 10/min
const look = await window.nova.appearance.get();
const off = await window.nova.appearance.onChange((a) => renderTheme(a.theme));
await window.nova.appearance.set({ theme: 'nord', accentColor: '#5e81ac',
                                   reduceMotion: true });
// Themes: nova-dark|nova-light|nord|dracula|catppuccin|tokyo-night|gruvbox.
// theme is an OS id, NOT a light/dark token — map it, don't assign it raw.

// Locale — no permission by design (same facts a web page gets)
const { locale, region, timeZone, firstDayOfWeek } = await window.novaOS.locale.get();

// Window controls — no permission
await window.novaOS.window.setTitle('My App — Editing');
await window.novaOS.window.resize(1200, 800);
await window.novaOS.window.maximize();    // also close, minimize
const ws = await window.novaOS.window.getState();
// → { id, x, y, width, height, maximized, minimized }
```

Failure modes worth catching: badge over 30/min → `RATE_LIMITED: Max 30 badge updates per minute`; appearance 11th change/min → `RATE_LIMITED: Max 10 appearance updates per minute`; unknown appearance field or theme → `INVALID_ARGS`; wallpaper under `prohibitWallpaperChange` → `POLICY_BLOCKED`.

---

### 12a. Window controls — fullscreen, always-on-top, focus, pointer lock, changes (no permission)

All of these address the app's OWN windows (the calling sandbox's window by
default; `windowId` targets a secondary window created with
`novaOS.window.create`). Raw channels: `nova:window:setFullscreen`,
`nova:window:setAlwaysOnTop`, `nova:window:focus`, `nova:window:setPointerLock`
plus the `nova:window:changed` push (`nova:window:getState` reports
`fullscreen` and `alwaysOnTop`).

```js
// True edge-to-edge fullscreen (covers the OS taskbar/top bar); prior
// bounds are restored on false. Omitting the argument means true.
await novaOS.window.setFullscreen();
// ...later:
await novaOS.window.setFullscreen(false);

// State read-back (also gains fullscreen / alwaysOnTop):
const state = await novaOS.window.getState();
// state: { id, x, y, width, height, maximized, minimized,
//          fullscreen, alwaysOnTop }

// Pin a small helper window above everything (windowId from create()):
// const { windowId: helperWindowId } = await novaOS.window.create({});
await novaOS.window.setAlwaysOnTop(true, 'win-helper');

// Raise a specific window of this app (restores it if minimized):
await novaOS.window.focus('win-helper');

// OS-level pointer lock for 3D games / remote desktop — drives the
// browser's REAL Pointer Lock API inside the app's content: the cursor is
// hidden and trapped, `mousemove` reports relative `movementX`/
// `movementY`, and Escape releases it (the host also releases it when focus
// moves to another window or on window close). Calling
// `requestPointerLock()` directly is equally permitted for the app's own
// content; the OS-level form additionally re-engages the lock after
// in-app navigations. The native lock needs user activation — calling it
// outside a user gesture hides the cursor immediately and engages the true
// lock on the next pointerdown/keydown.
await novaOS.window.setPointerLock(true);
window.addEventListener('mousemove', (e) => steer(e.movementX, e.movementY));
// ...on exiting the 3D view:
await novaOS.window.setPointerLock(false);

// React to window changes (user drags/resizes/close AND app-driven changes):
const off = novaOS.window.onChange((event) => {
  // event: { windowId, event: 'moved'|'resized'|'fullscreen'|'closed',
  //          bounds: { x, y, width, height } }
  if (event.event === 'resized') relayout(event.bounds);
});
```

### 12b. Live permission state — `permissions.query` (no permission, never prompts)

`ready.get()`'s `permissions` array is a launch-time snapshot; `query` reads
the LIVE state — after revocations and runtime grants alike.

```js
const state = await novaOS.permissions.query('clipboard:read');
// raw channel: nova.ipc('nova:permissions:query',
//                        { permission: 'clipboard:read' })
if (state === 'granted') {
  enablePaste(await novaOS.clipboard.readText());
} else if (state === 'prompt') {
  // A runtime request would show the consent dialog now.
  const allowed = await novaOS.permissions.request(
    'clipboard:read', 'Read text when you choose Paste'
  );
  enablePaste(allowed);
}
// 'denied': leave the feature disabled without prompting again.
```

---

## 13. Registry — typed app configuration

**Goal.** Store typed, user-inspectable configuration in the OS registry and react to changes.

**Permissions.** `registry.read` (Low) for get/stat/list/export/watch; `registry.write` (Medium) for set/remove/import.

### Code

```js
const reg = window.novaOS.registry;

// Your supported home: the DEFAULT write scope every scope-less manifest gets:
// Default HKNU write scope for this app:
await reg.set('HKNU/software/com.example.player/volume', 80, 'REG_DWORD');
await reg.set('HKNU/software/com.example.player/library', { paths: ['/x'] }); // auto REG_JSON
const vol = await reg.get('HKNU/software/com.example.player/volume');         // 80 | undefined

// Your machine-scoped subtree (also writable with plain registry.write):
await reg.set('HKNA/com.example.player/lastPlaylist', { tracks: [1, 7, 9] });
const stat = await reg.stat('HKNA/com.example.player/lastPlaylist'); // { found, type, data }
const listing = await reg.list('HKNA/com.example.player');           // { path, keys, values }

// Watch — prefix-filtered sugar over the nova:reg:changed event
const off = await reg.watch('HKNA/com.example.player', (change) => {
  // change: { path, type, value, appId, source }
});

await reg.remove('HKNA/com.example.player/lastPlaylist');           // non-empty key → recursive:true
```

### Hive rules and quotas

- Writable with plain `registry.write`: your `HKNA/<appId>/**` subtree and your default `HKNU/software/<appId>/` slice. `HKNU` elsewhere needs `registry.system` (Critical); `HKNS` is system-apps-only; `HKNS/security` needs `registry.system` even to read; `HKND` needs Developer Mode.
- A manifest `registryScopes: { write: ['HKNU/software/com.example.notes'] }` unlocks the selected HKNU prefix; declaring the field **replaces** the default scope (even an empty object opts out). No prefix-count cap is documented.
- `HKCU` is an alias for `HKNU`; a bare key path addresses the key's `(default)` value.
- Engine quotas: path depth 16, name length 64, **value size 256 KB**  → `QUOTA_EXCEEDED`.
- Writes are audited with your app id as actor.

### What the user sees

Nothing directly; NovaReg (Developer Mode) shows your `HKNA`/`HKNU/software` subtrees with friendly names.

### Failure modes

`PERMISSION_DENIED` for a missing permission or out-of-scope path; `INVALID_ARGS` (malformed path, e.g. `BOGUS/x` or trailing slash); `SUBTREE_NOT_EMPTY` (deleting a non-empty key without `recursive: true`); `QUOTA_EXCEEDED` (oversized value); `NOT_FOUND`; per-key ACL denials surface as `PERMISSION_DENIED: key ACL denies read|write`.

---

## 14. Default apps and file-open intents

**Goal.** Let the user open files of your declared types with your app, and consume the resulting open intent.

**Permissions.** None — `handles` is a discovery and selection declaration, not a permission. Launching other apps requires `system:app-launch`.

### Manifest

```json
{
  "handles": {
    "extensions": [".webp", ".heic"],
    "mimeTypes": ["image/heic", "image/webp"],
    "protocols": [],
    "roles": []
  }
}
```

All four keys are optional and independent; arrays ≤ 100 strings; `roles` supports exactly `home`. Extensions include the leading dot; matching is case-insensitive; MIME wildcards like `image/*` are supported.

### Receiving a file open intent

When the user opens a matching file through the desktop (including double-click), **Open with**, or a per-type default, the launch options carry a `fileIntent` attached by the host. The intent file's id is seeded into the new sandbox's picked-file set, so `nova:fs:read` and `nova:fs:write` honor **that one file** for the sandbox lifetime — exactly like a fresh picker selection, with no `fs:access` and no media permission needed:

```js
const launchOptions = await window.nova.app.getLaunchOptions();
const intent = launchOptions.fileIntent;
// intent: { action: 'open', file: { id, name, mimeType } }
if (intent?.action === 'open') {
  // The intent file id is read/write-authorized for this sandbox lifetime:
  const file = await nova.ipc('nova:fs:read', { id: intent.file.id }); // file.data
  await nova.ipc('nova:fs:write', { id: intent.file.id, content: 'edited' });
}
```

The grant is scoped to the intent file only: it grants no directory listing, no sibling access, and no persistent permission — the next launch needs a new intent (or a picker selection / `fs:persist-handles` retention). Cross-app launches still cannot supply a file intent: `nova:app:launch` strips `fileIntent`/`fileId`/`folderId` from app-supplied options, so only a trusted host surface (desktop double-click, **Open with**, Files) can attach one — apps cannot forge the grant.

A sandboxed file manager can show the OS chooser itself: `await nova.openWith(fileId)` → `{ success, appId, windowId, defaultSaved }`, or `{ cancelled:true, reason:'no-compatible-apps' }` when nothing matches; foreign file ids → `NOT_FOUND`.

### What the user sees

Your app appears in Settings → Default Apps and in **Open with** menus for matching files. If offered, the chooser can save a per-file-type default.

To ask the user to make your app the default for a category you support, call `nova.apps.requestDefault(category)`. The OS displays a confirmation; the app cannot change the default silently or choose another app:

```js
const result = await nova.apps.requestDefault('browser');
if (result.cancelled) {
  console.log('The user kept the current default');
} else if (result.success) {
  console.log('This app is now the default for', result.categoryId);
}
```

The category must be one supported by your app's declared handlers (for example, `browser`, `texteditor`, or `gallery`). The request is limited to 12 per minute per app; opening Default Apps settings is a separate option and requires `system:apps`.

---

## 15. Calendar, contacts, mail — shared provider snippets

**Goal.** One working call per surface. All three read/write the **same shared data** the built-in apps use; this is shared data, not a per-app store.

```js
// Calendar — calendar:read / calendar:write / calendar:delete
const events = await window.novaOS.calendar.list();
await window.novaOS.calendar.save({
  id: 'standup-1', title: 'Standup', date: '2026-07-20',
  color: '#3fb950',   // optional; must be one of the 8 preset colors
});
const removed = await window.novaOS.calendar.remove('standup-1');  // boolean

// Contacts — contacts:read / contacts:write / contacts:delete
const contacts = await window.novaOS.contacts.list();
await window.novaOS.contacts.save({ id: 'c1', name: 'Jane Doe', email: 'jane@example.com' });
await window.novaOS.contacts.remove('c1');   // false when absent

// Mail — mail:read / mail:write / mail:send / mail:delete
// Acts on the host Email app's ONE connected session (account-global).
const acct = await window.nova.mail.account();
// raw response: { success, action:'account', data:{ ok:true, restored, type, host, user } }
const { data } = await window.nova.mail.messages({ folder: 'INBOX', page: 1, limit: 20 });
await window.nova.mail.send({
  to: 'someone@example.com', subject: 'Hello', text: 'Hi there',
  smtpHost: 'smtp.example.com', smtpPort: 587,   // smtpHost is MANDATORY
});
```

Calendar `color` presets (frozen): `#58a6ff #3fb950 #d29922 #f85149 #bc8cff #ff7b72 #79c0ff #56d364` — any other value silently falls back to `#58a6ff`.

Failure modes: calendar event without title or `YYYY-MM-DD` date → `INVALID_EVENT: Event must have a title and a YYYY-MM-DD date`; contact without a name → `INVALID_CONTACT: Contact must have at least a name`; mail with nothing connected → `UNAVAILABLE: No email account connected — open the Email app and connect an account first`; missing `smtpHost` → `INVALID_ARGS: smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)`; `mail.connect({ssl:false})` → `INVALID_ARGS: Plaintext connections are not supported`.

---

## 16. Nested webview — an in-app browser view

**Goal.** Embed a host-managed browser view (site viewports, OAuth pages, help content).

**Permissions.** Double gate: manifest `"allowNestedWebview": true` **and** a live `sandbox:nested-webview` grant; plus `net:external` (and `net:internal` for private destinations). The opt-in alone exposes the API surface, but every host call still enforces the grant.

### Manifest

```json
{
  "id": "com.example.browser",
  "allowNestedWebview": true,
  "permissions": ["sandbox:nested-webview", "net:external"]
}
```

### Code

```html
<div id="browser-viewport" style="height: 600px"></div>
```

```js
const view = await window.nova.browser.createView({
  container: document.getElementById('browser-viewport'),  // required Element
  url: 'https://example.com',
  pollingInterval: 1000,   // 0 or 250–10000 ms
});

view.addEventListener('url-change', (e) => { address.value = e.detail.url; });
view.addEventListener('title-change', async (e) => {
  document.title = e.detail.title;  // Updates the host document, not the app title bar.
  try {
    await window.novaOS.window.setTitle(e.detail.title);
  } catch (error) {
    status.textContent = `Title update failed: ${error.message}`;
  }
});
view.addEventListener('state-change', (e) => {
  backBtn.disabled = !e.detail.canGoBack;
});
view.addEventListener('navigation-error', (e) => {
  status.textContent = e.detail.errorDescription || 'Navigation failed';
});

await view.navigate('https://example.org/docs');
await view.back();  await view.reload();
await view.destroy();
```

`window.nova.browser` is available only when the manifest opts in. Creating or using a view requires the live `sandbox:nested-webview` grant; navigation also requires the appropriate network permission. Handle `PERMISSION_DENIED` and navigation errors in your UI.

What the user sees: a live page inside your app's content area, bounded to it, with your chrome around it.

### Site permissions inside the nested view

Location and media requests from the nested page use two independent consent
layers. First, the containing app must already have the required `device:*`
grant. Only then does the trusted host show its site-origin Allow/Block modal
for the nested page. The modal is outside the guest renderer; site JavaScript
cannot create, style, or answer it.

- **Location:** the app needs `device:geolocation`, the requesting origin must
  be HTTPS, and the user must allow that origin. HTTP location requests are
  denied without a site prompt.
- **Camera or microphone:** NW.js reports one generic media permission event,
  so the app must have both `device:camera` and `device:microphone` before
  the host asks the user about the site. Chromium still applies its own
  secure-context requirements to media capture.
- **No app grant means no site prompt:** the guest request is denied. A site
  cannot use its own request to acquire a NovaByte app permission. If the
  feature is optional, request the needed app grants through
  `novaOS.permissions.request(permission, reason)` from your app UI before
  navigating to the site or asking the user to retry there.

The site decision is scoped to the nested guest and is keyed by permission
and origin. Repeated requests from that origin reuse the decision while that
guest exists; destroying and recreating the view starts a new decision scope.
The host resolves an event's origin from the request URL, event URL, or current
guest URL. If none is a valid HTTP(S) URL (for example, an unresolved
`about:blank`), the request is denied. Blocking or dismissing the modal also
denies it. These site choices do not grant `sandbox:nested-webview`, network
access, or any app-level device permission.

Ordinary sandboxed app pages do not receive this site prompt. Direct page
geolocation there remains denied in favor of `novaOS.geolocation`; the
nested guest is a separate host-managed webview and uses the two-layer flow
above. See [`permissions.md`](permissions.md#browser-and-webview-site-origin-prompts)
for the full surface-by-surface policy.

---

## 17. Data export / backup / restore — portable envelopes

**Goal.** Move your app's key/value namespace (Example 2 store) between installs and versions.

**Permissions.** `data:export` (Low) for export/import subsets; `data:backup` (Low) for full snapshots.

### Code

```js
const d = window.novaOS.data;

// Subset export (requires data:export)
const { envelope } = await d.export({ prefix: 'recipes.' });
const { envelope: selectedEnvelope } = await d.export({ keys: ['recipes.pancakes'] });
await d.import(envelope);   // MERGE only — never deletes keys it doesn't contain

// Full backup (requires data:backup)
const { envelope: snapshot } = await d.backup();
const result = await d.restore(snapshot, { clearFirst: true });
// → { success: true, restoredKeys: 2, cleared: true, failedKeys: [] }
```

Envelope shape — versioned, checksummed, **pinned to your app id**:

```json
{
  "novaDataEnvelope": 1,
  "format": 1,
  "kind": "backup",
  "appId": "com.example.myapp",
  "capturedAt": "2026-11-04T12:00:00.000Z",
  "storage": { "recipes.pancakes": "1 cup flour, 2 eggs" },
  "counts": { "keys": 1, "bytes": 42 },
  "checksum": "<sha256 hex over key-sorted serialization of storage>"
}
```

Validation rules: kind must match the channel (`restore` wants `backup`, `import` wants `export`) → `INVALID_ARGS`; an envelope whose `appId` isn't you → `POLICY_BLOCKED: envelope belongs to a different app — envelopes only restore into their own app`; checksum mismatch → `INVALID_ARGS: envelope checksum mismatch — the data is corrupt or was modified` (nothing is written); values over the 5 MiB per-value cap are reported per-key in `failedKeys` instead of failing the call. Export requires a selector and caps `keys` at 1000. The OS never stores envelopes for you — persist them via `nova.files.save` or your own export flow.

What the user sees: whatever file flow you build around it. Secrets are never included (Example 11).

---

## 18. Dev workflow — build, install, inspect

Build the project as a `.novaapp` using [`build.md`](build.md). Install that
package through App Manager, launch it, and check the app console for errors.
For trust and release guidance, see [`build.md`](build.md). For
troubleshooting, see [`guide.md`](guide.md) §11.

If a feature fails, check the relevant permission and manifest opt-in, verify
the method and argument shapes in [`api-reference.md`](api-reference.md), and
handle the returned error in the app. Test granted, denied, and revoked
permission states before distributing the package.

## 19. Text-to-speech — `speechSynthesis`

**Goal.** Read text aloud with the standard Web Speech API. The OS backs it with the host's speech engine, so it works even where the browser has no voices of its own.

**Permissions.** None. Speech only plays sound and captures nothing.

### Code

```js
function loadVoices(timeoutMs = 1500) {
  const synth = window.speechSynthesis;
  const now = synth.getVoices();           // the first call starts the load
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => resolve(synth.getVoices());
    synth.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, timeoutMs);           // no engine: resolve with []
  });
}

async function speak(text) {
  const voices = await loadVoices();
  if (!voices.length) {
    showToast('No speech engine is installed on this device.');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voices.find(v => v.lang.startsWith('en')) || voices[0];
  utterance.rate = 1;
  utterance.onend = () => setSpeakingUi(false);
  utterance.onerror = (event) => {
    // 'canceled' is normal after speechSynthesis.cancel(); ignore it.
    if (event.error !== 'canceled') showToast('Speech failed: ' + event.error);
    setSpeakingUi(false);
  };
  setSpeakingUi(true);
  window.speechSynthesis.speak(utterance);
}

function stopSpeaking() {
  window.speechSynthesis.cancel();         // queued utterances get 'canceled'
}
```

### Rules

- `getVoices()` is empty until the first call finishes loading, as in Chromium. Wait for `voiceschanged`, with a timeout, before deciding that no voice exists.
- Budgets: **20,000 characters per utterance, 16 queued per app, 4 speaking host-wide** (api-reference §7.10). Split long text into sentences or paragraphs and queue them.
- `cancel()` delivers an `error` event with `canceled` to each cancelled utterance. A new `speak()` right after `cancel()` must not treat the old utterance's `canceled` as a failure of the new one; compare against the current utterance in your handlers.
- Word-level `boundary` and `mark` events are not produced.
- Speech stops when the app's window closes.

### Failure modes

| Cause | What the app sees |
|---|---|
| Host has no speech engine | `getVoices()` stays empty; calls pass through to the browser's own synthesis, which may also have no voices |
| Queue full, or the audio player could not start | `onerror` with `audio-busy` |
| Engine failed or exited non-zero | `onerror` with `synthesis-failed` |
| No engine and no browser fallback | `onerror` with `synthesis-unavailable` |
| `cancel()` | `onerror` with `canceled` |

---

## 20. Runtime discovery and app lifecycle — ready state, capabilities, and launches

**Goal.** Feature-detect the runtime, read the launch snapshot, react to lifecycle changes, and launch or deep-link another app.

**Permissions.** None for `capabilities`, `ready`, app info, launch options, or state listeners. Cross-app launch needs either `system:app-launch` or `system:apps` (30/min shared launch budget).

### Manifest and code

```json
{
  "permissions": ["system:app-launch"]
}
```

```js
const runtime = window.novaOS;

for (const name of [
  'storage.v2', 'fs.v2', 'clipboard.v2', 'notifications.v2', 'window.v2',
  'dialogs.v2', 'app.v2', 'data.v2', 'locale.v1', 'badge.v1',
  'fsWatch.v1', 'alarms.v1', 'secrets.v1', 'shareTarget.v1', 'push.v1',
  'settings.v2', 'ready.v2', 'events.v2', 'geolocation.v2', 'media.v2',
  'calendar.v2', 'contacts.v2', 'mail.v2', 'admin.v2', 'background.v2',
  'permissions.v2', 'net.v2', 'registry.v1', 'vpn.v1'
]) {
  console.log(name, runtime.capabilities.has(name));
}

const launch = await runtime.ready.get();
// { appId, permissions, optionalPermissions, osVersion, securityPatch, username }

const ownInfo = await runtime.app.info();
console.log(ownInfo.id, ownInfo.permissions);

const stopLaunch = window.nova.app.onLaunch(({ options, reason }) => {
  console.log('Launch reason:', reason, options);
});

const stopState = window.nova.app.onStateChange(({ visible, focused }) => {
  console.log({ visible, focused });
});

const options = window.nova.app.getLaunchOptions();
if (runtime.capabilities.has('app.v2')) {
  await runtime.app.launch('com.example.viewer', { source: launch.appId });
}

await runtime.app.openUrl('https://example.com/docs');
// stopLaunch() / stopState() tear down v1 lifecycle listeners
```

The capability check is a runtime-feature check, not a permission check. `onLaunch` and `onStateChange` are v1-only lifecycle listeners; use their returned `off` functions on teardown.

### What the user sees

No UI for ready/capability/state calls. Launching an app opens it in a NovaByte window; `openUrl` opens the OS default browser after validating a credential-free HTTP(S) URL.

### Failure modes

| Cause | Error |
|---|---|
| Missing launch permission | `PERMISSION_DENIED: Developer Mode must be enabled to launch this app` for dev-only targets, or the general launch denial |
| Invalid/missing app id | `INVALID_ARGS: appId is required` |
| 31st launch/window URL in a minute | `RATE_LIMITED: Max 30 cross-app launches per minute` |
| No app context at ready/info | `UNAVAILABLE: No app context for ready handshake` / `No app context` |
| Credentialed or non-http(s) URL | `INVALID_ARGS: Only credential-free HTTP(S) links can be opened` |

---

## 21. Settings, system events, and geolocation — read OS facts and live changes

**Goal.** Read public settings, subscribe to allowed OS events, and obtain a one-shot location.

**Permissions.** `system:info` for readable settings; `system:settings` for writable settings. `system:events` is needed for sensitive event names, plus the relevant domain permission. `device:geolocation` is required for location.

### Manifest

```json
{
  "permissions": ["system:info", "device:geolocation"],
  "optionalPermissions": ["system:settings", "system:events", "registry.read"],
  "permissionReasons": {
    "system:info": "Format the app using public OS preferences.",
    "device:geolocation": "Use your location only when you start the location action.",
    "system:settings": "Save this app's clock formatting preference.",
    "system:events": "React to selected OS-wide events.",
    "registry.read": "Observe public NovaByte Registry changes."
  }
}
```

### Code

```js
const region = await window.novaOS.settings.get('region');
const timezone = await window.novaOS.settings.get('timezone');
await window.novaOS.settings.set('clockFormat', '24h'); // needs system:settings

const offTheme = await window.novaOS.events.on('system:themeChanged', (data) => {
  renderTheme(data?.theme);
});

const position = await window.novaOS.geolocation.getCurrentPosition({
  timeout: 10000,
  enableHighAccuracy: true,
  maximumAge: 60000
});

console.log(position.coords.latitude, position.coords.longitude);
// stop subscription on teardown:
await offTheme();
```

For benign events such as `system:volumeChanged` or `system:themeChanged`, no `system:events` grant is needed. Sensitive event names require `system:events` plus domain grants for `mail:*`, `calendar:*`, `contacts:*`, `nova:net:ws:*`, or `nova:reg:changed`. A list of the 29 readable settings keys is in `api-reference.md` §4.12.

### What the user sees

The settings read is silent. Writing settings or subscribing to sensitive events may show a standard permission prompt at runtime; location may show the OS location consent UI.

### Failure modes

| Cause | Error |
|---|---|
| Setting key outside the readable allowlist | `PERMISSION_DENIED: Settings key '<key>' is not readable by apps` |
| Missing writable-settings grant | `PERMISSION_DENIED` |
| Unsubscribable event name | `INVALID_ARGS: Event 'X' is not in the subscribable allowlist` |
| Missing sensitive/domain event grant | `PERMISSION_DENIED` |
| Location denied or unavailable | `PERMISSION_DENIED`, `UNAVAILABLE`, or `GEOLOCATION_ERROR` |
| Linux timeout exhausted/zero | `TIMEOUT: Geolocation request timed out` |

---

## 22. Camera, microphone, media, and speech recognition

**Goal.** Enumerate shared media, request a media stream, or recognize English speech in short sessions.

**Permissions.** `fs:metadata`, `fs:access`, or a matching media read grant for media queries; `device:camera` and/or `device:microphone` for capture and recognition. Microphone recognition requires only `device:microphone`.

### Manifest

```json
{
  "permissions": ["fs:metadata", "device:camera", "device:microphone"],
  "optionalPermissions": ["fs:read:images", "fs:read:audio"],
  "permissionReasons": {
    "fs:metadata": "List shared media metadata.",
    "device:camera": "Open the camera when you choose Scan.",
    "device:microphone": "Recognize speech when you start Dictation.",
    "fs:read:images": "Open a selected image.",
    "fs:read:audio": "Play a selected audio file."
  }
}
```

### Code

```js
const media = await window.novaOS.media.query({
  type: 'image',
  offset: 0,
  limit: 100
});

await window.novaOS.media.checkCamera();
await window.novaOS.media.checkMicrophone();

const stream = await window.novaOS.media.getUserMedia({
  video: true,
  audio: false
});
// Stop tracks when leaving the feature:
if (typeof stream.getTracks === 'function') {
  stream.getTracks().forEach((track) => track.stop());
}

const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Speech) {
  const recognition = new Speech();
  recognition.lang = 'en-US';
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onresult = (event) => {
    const result = event.results[event.resultIndex];
    const text = result[0].transcript;
    if (result.isFinal) {
      console.log('Final transcript:', text);
    } else {
      console.log('Interim transcript:', text);
    }
  };
  recognition.onerror = (event) => console.warn(event.error);
  recognition.onend = () => console.log('Recognition ended');
  recognition.start();
  // recognition.stop(); or recognition.abort();
} else {
  console.warn('Speech recognition is unavailable in this runtime.');
}
```

`media.query()` returns `{ files }` with no facade `success` field. It offsets a filtered shared-media index and caps `limit` at 500. `getUserMedia` requires at least one of `video` or `audio`; generic browser media prompts remain separate.

### What the user sees

A trusted app/device prompt may appear before camera or microphone use. Recognition displays no transcript UI by itself; the app owns the UI. A nested webview has a separate origin prompt and app-grant requirement.

### Failure modes

| Cause | Error |
|---|---|
| Missing device grant | `PERMISSION_DENIED` |
| No video/audio constraint | TypeError: `getUserMedia requires at least one of video/audio in constraints` |
| No camera/microphone device | Chromium `NotFoundError: Requested device not found` or native DOMException |
| Unsupported media query type | `INVALID_ARGS: type must be all, image, audio, or video` |
| Invalid recognition language | `LANGUAGE_UNSUPPORTED: Only English speech recognition is installed` |
| Recognition already active | `RESOURCE_LIMIT: Speech recognition is already in use` |
| Recognition denied/revoked | DOM-style `onerror.error` = `not-allowed` |
| No speech for 8 s / 60 s session | `onerror.error` = `no-speech`; session then ends |

---

## 23. Mail workflows — connect, read, search, move, send, and delete

**Goal.** Operate the one connected account in the host Email app and send a message.

**Permissions.** `mail:read`, `mail:write`, `mail:send`, and `mail:delete` for the corresponding operations.

### Manifest

```json
{
  "permissions": ["mail:read", "mail:write", "mail:send", "mail:delete"],
  "permissionReasons": {
    "mail:read": "List and read your connected mail account.",
    "mail:write": "Preview and update message read state.",
    "mail:send": "Send a message with your chosen SMTP server.",
    "mail:delete": "Move messages to Trash when you confirm."
  }
}
```

### Code

```js
const mail = window.novaOS.mail;

const restored = await mail.restore();
if (restored?.data?.restored !== true) {
  await mail.connect({
    type: 'imap',
    host: 'mail.example.com',
    user: 'name@example.com',
    pass: 'app-password',
    port: 993,
    ssl: true
  });
}
const account = await mail.account();
const folders = await mail.folders();
const page = await mail.messages({ folder: 'INBOX', page: 1, limit: 20 });

const matches = await mail.search('invoice', 'INBOX');
const firstMessage = page.data?.messages?.[0];
const archive = folders.data?.folders?.find((folder) => folder.name === 'Archive');
if (firstMessage) {
  const uid = firstMessage.uid;
  const message = await mail.message(uid, 'INBOX');

  await mail.markRead([uid], 'INBOX');
  const preview = await mail.preview('<h1>Preview</h1>');
  console.log(message.data.subject, preview.data.token, matches.data.messages.length);

  if (archive) {
    await mail.move([uid], archive.path, 'INBOX');
    if (typeof window.confirm === 'function'
      && window.confirm('Delete this message from Archive?')) {
      await mail.remove([uid], archive.path);
    }
  }
}

await mail.send({
  to: 'someone@example.com',
  cc: '',
  bcc: '',
  subject: 'Hello',
  text: 'Hi there',
  html: '<p>Hi there</p>',
  smtpHost: 'smtp.example.com',
  smtpPort: 587
});
console.log(account.data, folders.data?.folders);
if (typeof window.confirm === 'function'
  && window.confirm('Disconnect the shared Email-app account?')) {
  await mail.disconnect();
}
```

`folder` defaults to `INBOX`; `limit` is server-clamped to 5–50 and defaults to 20. `smtpHost` is mandatory because an IMAP/POP3/EWS account does not determine a sending host.

### What the user sees

The Email app owns the account configuration and its normal account UI. A missing account does not open a setup dialog automatically; the app gets an unavailable result and should direct the user to Email.

### Failure modes

| Cause | Error |
|---|---|
| No connected account | `UNAVAILABLE: No email account connected — open the Email app and connect an account first` |
| Missing read/write/send/delete grant | matching `PERMISSION_DENIED: mail:... permission required` |
| Missing uid/query/uids | `INVALID_ARGS` for the affected action |
| Plaintext SMTP/IMAP connection requested | `INVALID_ARGS: Plaintext connections are not supported` |
| Sending without recipient or SMTP host | `INVALID_ARGS: to is required` / `INVALID_ARGS: smtpHost is required — ...` |

---

## 24. Admin console — audit, users, apps, and system settings

**Goal.** Build an administrative console behind the machine admin policy.

**Permissions.** `admin:audit`, `admin:users`, `admin:apps`, or `admin:system`, each also requiring the machine's **Admin Access** flag. In multi-user mode, account operations additionally require an administrator role session.

### Manifest

```json
{
  "permissions": ["admin:audit", "admin:users", "admin:apps", "admin:system"],
  "permissionReasons": {
    "admin:audit": "Read machine audit logs.",
    "admin:users": "Manage local accounts and sessions.",
    "admin:apps": "Review app permissions.",
    "admin:system": "Read and change machine security settings."
  }
}
```

### Code

```js
const admin = window.novaOS.admin;

try {
  const audit = await admin.auditQuery({
    limit: 50,
    offset: 0,
    action: 'login',
    success: true
  });

  const apps = await admin.appsList();
  const users = await admin.usersList();

  const settings = await admin.systemGet();
  // Show editable backend fields listed in the response.
  await admin.systemSet({ passwordMinLength: 12 });

  if (users.sessions?.length) {
    await admin.usersRevoke(users.sessions[0].id);
  }
} catch (error) {
  if (error.code === 'PERMISSION_DENIED') {
    showAdminGate('Enable Admin Access and sign in as an administrator.');
  }
}
```

The facade filter object is sent as the raw top-level payload; unknown filter keys are ignored and backend validation applies. Raw account/policy actions are available through `nova:admin:users`, but the legacy `usersList`/`usersRevoke` facades cover ordinary session lists and revocation.

### What the user sees

A standard prompt may appear for each admin permission. The app itself should then show a clear Admin Access/admin-session gate instead of silently retrying server calls.

### Failure modes

| Cause | Error |
|---|---|
| Machine Admin Access is off | `PERMISSION_DENIED: This machine is not in admin mode — enable it in Settings first` |
| Missing admin permission | matching `PERMISSION_DENIED: admin:* permission required` |
| No administrator account session | `PERMISSION_DENIED: An administrator account is required for account management` |
| Missing revoke session id | `INVALID_ARGS: sessionId is required for action "revoke"` |
| Missing system settings object | `INVALID_ARGS: settings object is required for action "set"` |
| Unknown session | `NOT_FOUND: Session not found` |

---

## 25. VPN provider — register a constrained WireGuard profile

**Goal.** Register a restricted WireGuard provider that the user activates in Settings.

**Permissions.** `vpn:provider` (Critical). The app only registers a profile; activation remains user-controlled.

### Manifest

```json
{
  "permissions": ["vpn:provider"],
  "permissionReasons": {
    "vpn:provider": "Register a VPN profile only when you choose to add it."
  }
}
```

### Code

```js
const vpn = window.novaOS.vpn;
const profile = `# WireGuard profile text from an approved provider
[Interface]
PrivateKey = <redacted>
Address = 10.0.0.2/32

[Peer]
PublicKey = <redacted>
Endpoint = vpn.example.com:51820
AllowedIPs = 0.0.0.0/0
`;

const status = await vpn.getStatus();
if (!status.registered) {
  await vpn.registerProvider(profile);
}
// User activates it in Settings -> VPN.
const active = await vpn.getStatus();
console.log(active);
await vpn.removeProvider();
```

The raw `config` is expected to be a WireGuard profile string serialized as JSON; the host rejects profiles larger than 16 KiB and only installed sandboxed NovaApps may act as providers.

### What the user sees

The app can show whether a profile is registered and active. Settings → VPN is the activation surface. Removing the provider disconnects it.

### Failure modes

| Cause | Error |
|---|---|
| Missing grant | `PERMISSION_DENIED: vpn:provider permission required` |
| Invalid config | `INVALID_ARGS: config must be a WireGuard profile string` |
| Config > 16 KiB | `VPN_PROVIDER_ERROR: Provide a WireGuard configuration under 16 KiB.` |
| VPN boundary unavailable | `VPN_ENFORCEMENT_UNAVAILABLE: Could not enforce the VPN network boundary for this app` |
| Provider service failure | `VPN_PROVIDER_ERROR` |

---

## 26. App management, open-with, and downloads

**Goal.** Inspect or launch apps, open a granted file with a chooser, and download bytes through the native save dialog.

**Permissions.** `system:apps` for inventory/install/uninstall/default-app settings; `system:app-launch` or `system:apps` for cross-app launch. A handled file must already be granted/resolvable; downloads and open-with need no permission for the chooser itself.

### Home app and default-app settings

The `nova.home.*` methods work only in the currently selected Home app. Other apps can open Settings → Default Apps with `nova.apps.openDefaultAppsSettings(category)` when they hold `system:apps`.

```js
const home = window.nova.home;

// Home-app-only APIs:
const { apps, fullAccess } = await home.apps.list();
console.log('Full app list:', fullAccess);
await home.apps.launch('com.nbosp.settings');
await home.openDefaultAppsSettings();

// Available to an app with system:apps; category is only a UI hint:
await window.nova.apps.openDefaultAppsSettings('home');

// Raw channel equivalents:
try {
  await window.nova.ipc('nova:home:openDefaultAppsSettings', {});
  await window.nova.ipc('nova:home:apps:list', {});
  await window.nova.ipc('nova:home:apps:launch', { appId: 'com.nbosp.settings' });
} catch (error) {
  console.warn(error.code, error.message);
}
```

`home.apps.list()` shows only Settings and App Manager without `system:apps`. Home can always launch those two; launching other targets needs `system:app-launch`. The default-app deep link is limited to 12 calls/minute, shared between Home and app management.

### Code

```js
const inventory = await window.novaOS.app.list();

await window.novaOS.app.launch('com.example.viewer', {});
await window.novaOS.app.openWith('picked-file-id');

const chooser = await window.nova.files.open({
  accept: ['.txt', 'text/plain'],
  title: 'Choose a text file'
});
if (!chooser.cancelled) {
  await window.novaOS.app.openWith(chooser.file.id);
}

// Browser download requires the nested-webview opt-in and live grant.
const view = await window.nova.browser.createView({
  container: document.querySelector('#browser')
});
await window.nova.browser.download({
  url: 'https://example.com/report.pdf',
  filename: 'report.pdf'
});

// Alternative raw download payload:
const base64Data = 'aGVsbG8=';
try {
  await window.nova.ipc('nova:download', {
    base64Data,
    mimeType: 'text/plain',
    filename: 'hello.txt'
  });
} catch (error) {
  console.error(error.code, error.message);
}
```

Unattended package installation uses `nova.apps.install(parsedPackage)` and fails closed unless package integrity, signature, trust, and scanner checks pass. The normal installation UI is the supported user workflow; do not use app install APIs to bypass an unverified-package decision.

### What the user sees

Cross-app launch opens a target window. Open-with and downloads show native choosers/dialogs. Package install/uninstall can alter the launcher, permissions, and state.

### Failure modes

| Cause | Error |
|---|---|
| Missing app-management grant | `PERMISSION_DENIED: system:apps permission required` |
| Home API called outside the selected Home app | `PERMISSION_DENIED: Only the currently selected Home app can list apps` |
| Missing launch grant | `PERMISSION_DENIED` |
| Launch budget exhausted | `RATE_LIMITED: Max 30 cross-app launches per minute` |
| appId/fileId invalid or missing | `INVALID_ARGS: appId is required` / `INVALID_ARGS: A fileId is required` |
| File not resolvable | `NOT_FOUND: File is unavailable to this app` |
| Download no base64 data | `INVALID_ARGS: base64Data is required` |
| Download save dialog canceled | `{ success: false, cancelled: true }` |
| Save dialog waits 5 minutes | `TIMEOUT: Save dialog timed out` |
| Install tampered/untrusted | `TAMPERED`, `UNTRUSTED`, `UNVERIFIED`, or `MALICIOUS_PACKAGE` |

---

## 27. Host-rendered context menus and overlays

**Goal.** Show a host menu at screen coordinates and render a sanitized, host-controlled overlay.

**Permissions.** Both APIs require manifest `allowNestedWebview: true` and a live `sandbox:nested-webview` grant.

### Manifest

```json
{
  "allowNestedWebview": true,
  "permissions": ["sandbox:nested-webview"],
  "permissionReasons": {
    "sandbox:nested-webview": "Show host menus and overlays from this app."
  }
}
```

### Code

```js
try {
  const choice = await window.nova.contextMenu.show(200, 160, [
    { label: 'Open', icon: 'folder', shortcut: 'Enter', disabled: false },
    { separator: true },
    { label: 'Delete', icon: 'x', danger: true }
  ]);
  console.log(choice.cancelled, choice.index);
} catch (error) {
  console.error(error.code, error.message);
}

const overlay = await window.nova.overlay.show({
  html: '<button data-nova-action="save">Save</button>',
  css: 'button { min-width: 120px; }',
  bounds: { left: 100, top: 100, width: 320, height: 180 }
});

const off = window.nova.overlay.onEvent((event) => {
  if (event.action === 'save') console.log('Save selected');
});

await window.nova.overlay.hide();
if (typeof off === 'function') off();
```

### What the user sees

The menu or overlay is drawn by the trusted host, not by guest page HTML. The overlay interaction buttons remain separate from your regular app DOM.

### Failure modes

| Cause | Error |
|---|---|
| Missing opt-in/grant | `PERMISSION_DENIED: sandbox:nested-webview permission required` |
| Context menu item count/length invalid | `INVALID_ARGS` with the context-menu validation message |
| Overlay HTML/CSS over limits | `INVALID_ARGS: Overlay HTML and CSS must be strings within the size limits` |
| Invalid overlay bounds | `INVALID_ARGS: Overlay bounds require finite coordinates and positive dimensions` |
| Render cannot complete in 15 s | `RENDER_FAILED: Timed out while loading the host overlay` |
| Overlay closed too early | `CANCELLED: Overlay was closed before rendering completed` |

---

## 28. NXF execution units — windows, background, and push

**Goal.** Declare isolated window, background, and push entry points with per-unit permissions.

**Permissions.** A unit's `can` entries may contain only permissions declared in `permissions` or `optionalPermissions`. It must hold both the unit allowance and the user grant.

### Manifest

```json
{
  "id": "com.example.notes",
  "name": "Notes",
  "version": "1.2.0",
  "entry": "index.html",
  "permissions": ["fs:read:images", "push:receive", "system:background"],
  "optionalPermissions": ["clipboard:read"],
  "permissionReasons": {
    "fs:read:images": "Load an image into a note.",
    "push:receive": "Receive note push messages.",
    "system:background": "Run short scheduled wake work.",
    "clipboard:read": "Import text when you choose Paste."
  },
  "nxf": 1,
  "units": [
    {
      "name": "ui",
      "run": "window",
      "file": "index.html",
      "can": ["fs:read:images", "clipboard:read"]
    },
    {
      "name": "push",
      "run": "push",
      "file": "push.js",
      "can": ["push:receive"]
    },
    {
      "name": "sync",
      "run": "background",
      "file": "background.js",
      "can": ["system:background"]
    }
  ]
}
```

### Unit code

```js
// background.js
window.novaOS.background.onWake(async ({ deadlineMs }) => {
  await window.novaOS.storage.set('lastWake', new Date().toISOString());
  await window.novaOS.background.wakeDone();
});
```

```js
// push.js
window.novaOS.push.onMessage((message) => {
  console.log(message.id, message.data);
});
```

An NXF window unit must use the manifest `entry` file. At most 16 units may be declared and only one window unit is allowed. Unit names are lowercase letters/digits/hyphen, unique, at most 32 characters, and `main` is reserved for a window unit.

### What the user sees

The window unit looks like the ordinary app window. Background and push units run in OS-owned sandboxes with no guaranteed visible UI. A push unit that launches successfully is destroyed after 10 seconds; a Tier-1 wake unit has a 10-second deadline.

### Failure modes

| Cause | Error |
|---|---|
| `nxf` is not `1` | Validation: `Unsupported nxf version ...; this runtime understands 1` |
| Unit name/file/run invalid | Manifest validation errors for the corresponding unit |
| `can` names an undeclared permission | Manifest validation: undeclared permission in unit `can` |
| Unit lacks grant or unit allowance | The operation rejects `PERMISSION_DENIED` or the unit fails to start |
| Push/background file missing | Unit execution fails/unavailable; package validation should catch missing packaged files |
| Older runtime ignores NXF | NXF metadata is ignored; do not treat this as a security boundary |

---

## 29. Nested `<nova-nested-webview>` element and sandbox popup opt-ins

**Goal.** Embed a live webview with the custom element and use the separate same-origin/popup escape opt-ins where needed.

**Permissions.** `sandbox:nested-webview` plus `allowNestedWebview: true`; navigation additionally needs `net:external` or `net:internal`. `sandbox:same-origin` plus `sandbox.allowSameOrigin: true` enables a real origin. `sandbox:escape-popups` plus `allowPopupsToEscapeSandbox: true` enables escaped popup cards. `runtime: "iframe"` in the manifest is unrelated to embedding: it runs the app itself in an iframe, and an app that needs any of the three features above stays on a webview instead.

### Manifest

```json
{
  "allowNestedWebview": true,
  "allowPopupsToEscapeSandbox": true,
  "sandbox": {
    "allowSameOrigin": true
  },
  "permissions": [
    "sandbox:nested-webview",
    "sandbox:same-origin",
    "sandbox:escape-popups",
    "net:external"
  ]
}
```

### Code

```html
<nova-nested-webview
  id="help"
  src="https://example.com/help">
</nova-nested-webview>
```

```js
const webview = document.getElementById('help');
if (typeof webview.navigate === 'function') {
  webview.addEventListener('loadstop', (event) => {
    console.log(event.proxyId, event.eventName, event.url);
  });
  webview.addEventListener('navigation-blocked', (event) => {
    console.log(event.reason, event.url);
  });

  await webview.navigate('https://example.org/docs');
  await webview.executeScript('document.title');
  await webview.insertCSS('body { font-size: 16px }');
  await webview.back();

  // Removing the element destroys the view:
  webview.remove();
} else {
  console.warn('Nested webview support is unavailable in this runtime.');
}

// Escape the sandbox for a popup only when both manifest opt-in and grant exist:
const link = document.createElement('a');
link.href = 'https://accounts.example.com/oauth';
link.target = '_blank';
link.click();
```

The element dispatches plain `Event` objects, not `CustomEvent`; read `event.url`, `event.reason`, and similar forwarded properties directly. The partition option is copied but ignored by the host. Removing the element destroys the view.

### What the user sees

The nested view appears inside the element's host layout. Escaped OAuth popups appear as OS-owned overlay cards. Same-origin mode can expose app cookies/storage to the app itself, but it is volatile and does not expose another app or the host partition.

### Failure modes

| Cause | Error |
|---|---|
| Nested view missing opt-in/grant | `PERMISSION_DENIED: sandbox:nested-webview permission required` |
| Navigation lacks network permission | `PERMISSION_DENIED: The app needs the matching network permission to navigate this webview` |
| Missing popup opt-in/grant | Popup is discarded |
| Invalid/unsupported element operation | `INVALID_ARGS` or `UNAVAILABLE` message from §5.29 |
| Same-origin mode not granted | App remains opaque-origin sandboxed; DOM storage may be unavailable |

---

## 30. Root-tier host execution

**Goal.** Run an explicitly approved privileged command from an exceptional host-page entry.

**Permissions.** `system:root` (Critical, required, never optional) plus `unrestrictedEntry`, Developer Mode, Root Access, explicit consent, and device/supporting `sudo` setup.

### Manifest

```json
{
  "id": "com.example.admin-tool",
  "name": "Admin Tool",
  "version": "1.0.0",
  "entry": "index.html",
  "permissions": ["system:root"],
  "unrestrictedEntry": "host.js"
}
```

### Host entry code

```js
const session = await window.NovaRoot.requestSession({
  reason: 'Check system identity'
});

if (!session.granted) {
  console.warn('Root operation not approved:', session.reason);
} else {
  const result = await window.NovaRoot.run({
    argv: ['id', '-u'],
    timeoutMs: 30000,
    maxBuffer: 4 * 1024 * 1024
  });
  console.log(result.code, atob(result.stdoutB64));
}

await window.NovaRoot.endSession();
```

`NovaRoot` is host-page-only; it is not exposed in the ordinary sandbox bridge. `run()` executes separate `argv` strings with no shell parsing. Commands default to a 30-second timeout and 4 MiB output limit. Convenience methods include `rm`, `cp`, `mkdirp`, `writeFile`, and `readFile`.

### What the user sees

A critical root warning and acknowledgement. A confirmation is cached for at most 15 minutes, but authorization checks still run for each root operation.

### Failure modes

| Cause | Error |
|---|---|
| Root mode/Developer Mode/grant denied | `NOVA_ROOT_DENIED` or `{ granted:false, reason }` |
| Passwordless sudo is not configured | `NOVA_SUDO_SETUP` |
| No sudo executable | `NOVA_SUDO_UNAVAILABLE` |
| Non-zero command exit | numeric exit code; `error.stdout` and `error.stderr` contain output |
| Timeout or malformed argv | process timeout/spawn error or `INVALID_ARGS`-style process rejection |

Root-tier code is exceptional and not a sandbox; prefer ordinary APIs and narrow permissions.

---

## 31. Autostart and cold-launch state

**Goal.** Declare boot participation and inspect whether the app was started at boot or launched normally.

**Permissions.** `system:autostart` (High) gates boot/login registration. The OS must also place the app in the boot list. No app-callable API enrolls or removes it.

### Manifest

```json
{
  "permissions": ["system:autostart"],
  "permissionReasons": {
    "system:autostart": "Start this app only when NovaByte starts."
  }
}
```

### Code

```js
const launchOptions = window.nova.app.getLaunchOptions();

// Autostart has no separate app-callable status field. Treat missing or
// application-defined launch data as a normal startup and initialize safely.
console.log('launch options', launchOptions);

await window.novaOS.ready.get();
```

The user enables or removes this app from the OS boot list in App Manager/Settings. The app should expose normal startup behavior even when the permission is denied and it is launched manually.

### What the user sees

A standard high-risk permission prompt may be shown. When enabled, the app may launch at OS boot/login; there is no silent enrollment API.

### Failure modes

| Cause | Error |
|---|---|
| Missing grant | App launches only manually; it is not started at boot |
| App not in boot list | No automatic launch even if permission is declared |
| Launch options unavailable | Read `ready.get()` and keep a normal-manual-start fallback |

---

## 32. Raw IPC catalog — lifecycle, app management, window, and download

**Goal.** Use the raw lifecycle and app/window channels directly when a facade response or channel-specific payload is required.

**Permissions.** None for `ready`, `app:info`, window controls, open-url, open-with, download, or the user-confirmed default-app request. `system:apps` is required for app list/install/uninstall and opening Default Apps settings; cross-app launch needs `system:app-launch` or `system:apps`.

```js
async function tryIpc(type, payload = {}) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
    return null;
  }
}

await tryIpc('nova:ready', {});
await tryIpc('nova:app:info', {});
await tryIpc('nova:app:list', {});
await tryIpc('nova:app:launch', {
  appId: 'com.example.viewer',
  options: {}
});
// For installs, use the exact parsed package object produced by the builder/import
// flow. Do not hand-build a sample package with placeholder signature or integrity:
// it will fail closed.
await tryIpc('nova:app:uninstall', { appId: 'com.example.obsolete' });
await tryIpc('nova:app:requestDefault', { category: 'browser' });
await tryIpc('nova:app:openDefaultAppsSettings', { category: 'browser' });
await tryIpc('nova:open-url', { url: 'https://example.com/docs' });
await tryIpc('nova:open-with', { fileId: 'picked-file-id' });
await tryIpc('nova:email:open-link', { url: 'https://example.com' });

await tryIpc('nova:window:close', {});
await tryIpc('nova:window:minimize', {});
await tryIpc('nova:window:maximize', {});
await tryIpc('nova:window:setTitle', { title: 'Raw IPC notes' });
await tryIpc('nova:window:resize', { width: 1200, height: 800 });
await tryIpc('nova:window:getState', {});

await tryIpc('nova:download', {
  base64Data: 'aGVsbG8=',
  mimeType: 'text/plain',
  filename: 'hello.txt'
});

// Raw channel inventory covered: nova:ready, nova:app:info,
// nova:app:list, nova:app:launch, nova:app:install,
// nova:app:uninstall, nova:app:requestDefault,
// nova:app:openDefaultAppsSettings,
// nova:open-url, nova:open-with, nova:email:open-link,
// nova:window:close, nova:window:minimize, nova:window:maximize,
// nova:window:setTitle, nova:window:resize, nova:window:getState,
// nova:download.
```

`nova:email:open-link` is only callable by the verified `com.nbosp.email` system app. Download is user-mediated and has no byte cap, but the save dialog times out after 5 minutes.

### Failure modes

| Channel group | Typical errors |
|---|---|
| App management | `PERMISSION_DENIED`, `INVALID_ARGS`, `INVALID_PACKAGE`, `MALICIOUS_PACKAGE`, `SCANNER_UNAVAILABLE`, `SCAN_FAILED`, `UNVERIFIED`, `TAMPERED`, `UNTRUSTED`, `ALREADY_INSTALLED` |
| Launch/open URL | `INVALID_ARGS`, `PERMISSION_DENIED`, `RATE_LIMITED`, `UNAVAILABLE` |
| Download | `INVALID_ARGS: base64Data is required`, `TIMEOUT: Save dialog timed out`, `IO_ERROR` |

---

## 33. Raw IPC catalog — filesystem, media, and pickers

**Goal.** Demonstrate raw filesystem operations and user-selected file dialogs.

**Permissions.** App-private paths need no grant. Shared files need `fs:access` or the matching media grant; watching uses `fs:watch`; read/write pickers are user-mediated and need no manifest permission.

```js
async function raw(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await raw('nova:fs:write', { path: '/data/notes.txt', content: 'hello' });
await raw('nova:fs:read', { path: '/data/notes.txt' });
await raw('nova:fs:list', { path: '/data/' });
await raw('nova:fs:stat', { path: '/data/notes.txt' });
await raw('nova:fs:mkdir', { path: '/data/', name: 'archive' });
await raw('nova:fs:rename', { path: '/data/notes.txt', name: 'draft.txt' });
await raw('nova:fs:move', { path: '/data/draft.txt', destPath: '/data/archive/' });
await raw('nova:fs:delete', { path: '/data/archive/draft.txt', permanent: false });

const watcher = await raw('nova:fs:watch', { path: '/data/' });
if (watcher?.watcherId) {
  await raw('nova:fs:unwatch', { watcherId: watcher.watcherId });
}

await raw('nova:media:query', { type: 'all', offset: 0, limit: 100 });

await raw('nova:files:open', { accept: ['.txt', 'text/plain'] });
await raw('nova:files:save', {
  title: 'Save notes',
  filename: 'notes.txt',
  mimeType: 'text/plain',
  content: 'Exported notes'
});
await raw('nova:sysdialog:open', {
  title: 'Open a document',
  accept: ['.txt', 'text/plain'],
  multiple: false
});
await raw('nova:sysdialog:save', {
  title: 'Save document',
  suggestedName: 'notes.txt',
  accept: ['text/plain', '.txt'],
  content: 'Notes'
});

// Raw channel inventory covered: nova:fs:read, nova:fs:write,
// nova:fs:delete, nova:fs:list, nova:fs:mkdir, nova:fs:stat,
// nova:fs:rename, nova:fs:move, nova:fs:watch, nova:fs:unwatch,
// nova:media:query, nova:files:open, nova:files:save,
// nova:sysdialog:open, nova:sysdialog:save.
// Host pushed update: nova:fs:changed.
```

The legacy `nova:dialog:*` and `nova:vfs:*` channels are intentionally omitted for new apps. Use `nova:sysdialog:*` and `nova:fs:*`.

### Failure modes

| Cause | Error |
|---|---|
| Missing/invalid path or name | `NOT_FOUND`, `INVALID_ARGS`, `INVALID_OPERATION` |
| Shared access denied | `PERMISSION_DENIED` |
| Shared-file destructive confirmation unavailable | `UNAVAILABLE` |
| Files picker limit | `FILE_TOO_LARGE`, `PICKER_ERROR`, `LIMIT_REACHED`, `DIALOG_ERROR` |
| Too many watchers | `RATE_LIMITED: Max 8 watchers per app` |

---

## 34. Raw IPC catalog — storage, data, settings, clipboard, secrets, and appearance

**Goal.** Exercise per-app storage, portable data, public settings, the clipboard, secrets, appearance, badge, and locale through raw IPC.

**Permissions.** `data:export`, `data:backup`, `system:info`, `system:settings`, clipboard permissions, `secrets:store`, `system:badge`, and no grant for appearance/locale.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:storage:set', { key: 'greeting', value: 'hello' });
await ipc('nova:storage:get', { key: 'greeting' });
await ipc('nova:storage:keys', {});
await ipc('nova:storage:usage', {});
await ipc('nova:storage:delete', { key: 'greeting' });
await ipc('nova:storage:clear', {});

const exported = await ipc('nova:data:export', { keys: ['greeting'] });
if (exported?.envelope) {
  await ipc('nova:data:import', { envelope: exported.envelope });
}
const backedUp = await ipc('nova:data:backup', {});
if (backedUp?.envelope) {
  await ipc('nova:data:restore', {
    envelope: backedUp.envelope,
    clearFirst: false
  });
}

await ipc('nova:settings:get', { key: 'timezone' });
await ipc('nova:settings:set', { key: 'clockFormat', value: '24h' });
await ipc('nova:clipboard:read', {});
await ipc('nova:clipboard:write', { text: 'copied' });

await ipc('nova:secrets:set', { key: 'api-token', value: 'demo-secret' });
await ipc('nova:secrets:get', { key: 'api-token' });
await ipc('nova:secrets:keys', {});
await ipc('nova:secrets:delete', { key: 'api-token' });

await ipc('nova:appearance:get', {});
await ipc('nova:appearance:set', {
  appearance: { theme: 'nord', accentColor: '#5e81ac', reduceMotion: true }
});
await ipc('nova:appearance:subscribe', {});
await ipc('nova:appearance:unsubscribe', {});

await ipc('nova:locale:get', {});
await ipc('nova:badge:set', { count: 3 });
await ipc('nova:badge:set', { text: 'NEW' });
await ipc('nova:badge:clear', {});
await ipc('nova:wallpaper:set', {
  key: 'wallpaperId',
  value: 'stock-teal'
});
await ipc('nova:wallpaper:set', {
  key: 'customWallpaper',
  value: dataUrl
});
await ipc('nova:request-permission', {
  permission: 'clipboard:read',
  reason: 'Read text when you choose Paste',
  permanent: true
});
await ipc('nova:permission-rate-limited', { permission: 'clipboard:read' });

// Raw channel inventory covered: nova:storage:get,set,delete,clear,keys,usage;
// nova:data:export,import,backup,restore; nova:settings:get,set;
// nova:clipboard:read,write; nova:secrets:set,get,delete,keys;
// nova:appearance:get,set,subscribe,unsubscribe;
// nova:locale:get; nova:badge:set,clear; nova:wallpaper:set;
// nova:request-permission,nova:permission-rate-limited.
// Pushed appearance update: nova:appearance:changed:event.
```

For import/restore, pass the actual checksummed `DataEnvelope` returned by export/backup; foreign envelopes and checksum mismatches fail closed.

### Failure modes

| Cause | Error |
|---|---|
| Bad storage key or JSON value | `INVALID_ARGS: Invalid storage key` / JSON serialization error |
| Storage quota | `STORAGE_FULL` |
| Settings key denied or unwritable | `PERMISSION_DENIED` |
| Clipboard write unavailable | `CLIPBOARD_UNAVAILABLE` |
| Secret value/key invalid | `INVALID_ARGS`; 65th new secret → `RATE_LIMITED: Max 64 secrets per app` |
| Badge or appearance limit | `RATE_LIMITED` |

---

## 35. Raw IPC catalog — notifications, alarms, push, share, and background

**Goal.** Cover the raw notification, alarm, push, inbound-share, and background channels.

**Permissions.** `device:notifications`, `system:schedule`, `push:receive`, `system:share-target`, `system:background`, and `system:background:live`.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:notifications:createChannel', {
  id: 'messages',
  name: 'Messages',
  importance: 'high',
  description: 'Direct messages'
});
await ipc('nova:notifications:post', {
  channelId: 'messages',
  tag: 'chat-1',
  title: 'Ada',
  body: 'Lunch at 1?',
  actions: [{ id: 'reply', label: 'Reply' }]
});
await ipc('nova:notifications:show', {
  title: 'Saved',
  body: 'Your note is ready.',
  type: 'success'
});
await ipc('nova:notifications:consumeActions', {});
await ipc('nova:notifications:cancel', { id: 'chat-1' });
await ipc('nova:notifications:cancelAll', {});
await ipc('nova:notifications:clear', {});

await ipc('nova:alarms:create', { name: 'digest', periodMinutes: 30 });
await ipc('nova:alarms:getAll', {});
await ipc('nova:alarms:clear', { name: 'digest' });

await ipc('nova:push:register', {});
await ipc('nova:push:unregister', {});

await ipc('nova:share', {
  title: 'NovaByte note',
  text: 'Shared text',
  url: 'https://example.com'
});

await ipc('nova:background:wake-done', {});
await ipc('nova:background:stay-alive', { enabled: true });

// Host-pushed/inbound channels:
// nova:notifications action taps are pulled with nova:notifications:consumeActions
// nova:alarms:... are followed by listeners receiving nova:background:alarm
// nova:push:register delivers nova:push:message
// nova:share delivers nova:share:inbound
// nova:background:stay-alive is paired with nova:background:wake
// Raw channel inventory covered: nova:notifications:show,post,
// createChannel,cancel,cancelAll,clear,consumeActions;
// nova:alarms:create,clear,getAll;
// nova:push:register,unregister;
// nova:share; nova:background:wake-done,stay-alive.
```

Register queued-event listeners synchronously before awaiting startup setup. The host flushes alarm, share, push, and wake pushes after ready.

### Failure modes

| Channel | Typical errors |
|---|---|
| Notifications | `PERMISSION_DENIED`, `INVALID_ARGS`, `LIMIT_REACHED`, `RATE_LIMITED`, `UNAVAILABLE` |
| Alarms | `PERMISSION_DENIED`, `INVALID_ARGS`, `RATE_LIMITED: Max 32 alarms per app` |
| Push/share | `PERMISSION_DENIED`, `INVALID_ARGS`, `PAYLOAD_TOO_LARGE`, `UNAVAILABLE` |
| Background | `PERMISSION_DENIED`, `UNAVAILABLE` |

---

## 36. Raw IPC catalog — registry, calendar, contacts, mail, and admin

**Goal.** Show raw IPC calls for registry, shared providers, mail, and dual-gated admin operations.

**Permissions.** `registry.read`/`registry.write`/`registry.system`, `calendar:*`, `contacts:*`, mail permissions, and the matching `admin:*` permission plus machine admin mode.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:reg:get', { path: 'HKNA/com.example.app/theme' });
await ipc('nova:reg:list', { path: 'HKNA/com.example.app' });
await ipc('nova:reg:set', {
  path: 'HKNA/com.example.app/theme',
  value: 'dark',
  type: 'REG_SZ'
});
await ipc('nova:reg:delete', { path: 'HKNA/com.example.app/theme', recursive: false });
await ipc('nova:reg:export', { path: 'HKNA/com.example.app' });
await ipc('nova:reg:import', {
  path: 'HKNA/com.example.app',
  data: { theme: 'dark' }
});

await ipc('nova:calendar:read', {});
await ipc('nova:calendar:write', {
  event: {
    title: 'Standup',
    date: '2026-07-20',
    timeStart: '09:00',
    timeEnd: '09:30',
    color: '#58a6ff'
  }
});
await ipc('nova:calendar:delete', { id: 'event-id' });

await ipc('nova:contacts:read', {});
await ipc('nova:contacts:write', {
  contact: { name: 'Jane Doe', email: 'jane@example.com' }
});
await ipc('nova:contacts:delete', { id: 'contact-id' });

await ipc('nova:mail:session', { action: 'restore' });
await ipc('nova:mail:read', { action: 'account' });
await ipc('nova:mail:read', { action: 'folders' });
await ipc('nova:mail:read', { action: 'messages', folder: 'INBOX', page: 1, limit: 20 });
await ipc('nova:mail:read', { action: 'message', uid: '123', folder: 'INBOX' });
await ipc('nova:mail:read', { action: 'search', query: 'invoice', folder: 'INBOX' });
await ipc('nova:mail:write', { action: 'preview', html: '<p>Hello</p>' });
await ipc('nova:mail:write', { action: 'batch', op: 'read', uids: ['123'], folder: 'INBOX' });
await ipc('nova:mail:send', {
  to: 'someone@example.com',
  subject: 'Hello',
  text: 'Hi',
  smtpHost: 'smtp.example.com',
  smtpPort: 587
});
await ipc('nova:mail:delete', { uids: ['123'], folder: 'INBOX' });

await ipc('nova:admin:audit', { limit: 50, offset: 0 });
await ipc('nova:admin:system', { action: 'get' });
await ipc('nova:admin:users', { action: 'list' });
await ipc('nova:admin:apps', {});

// Raw channel inventory covered:
// nova:reg:get,list,set,delete,export,import;
// nova:calendar:read,write,delete;
// nova:contacts:read,write,delete;
// nova:mail:session,read,write,send,delete;
// nova:admin:audit,system,users,apps.
// Registry/provider pushes: nova:reg:changed, calendar:updated,
// contacts:updated, and mail:new/mail:updated via nova:events:event.
```

### Failure modes

| Cause | Error |
|---|---|
| Registry scope/permission denied | `PERMISSION_DENIED`, `SUBTREE_NOT_EMPTY`, `QUOTA_EXCEEDED`, `NOT_FOUND` |
| Invalid calendar/contact | `INVALID_EVENT`, `INVALID_CONTACT`, `INVALID_ID` |
| Mail account absent | `UNAVAILABLE: No email account connected — open the Email app and connect an account first` |
| Missing mail fields | `INVALID_ARGS` |
| Admin mode/grant/session | `PERMISSION_DENIED`, `UNAVAILABLE`, `NOT_FOUND` |

---

## 37. Raw IPC catalog — networking, VPN, geolocation, camera, microphone, and speech

**Goal.** Show raw network, VPN, device, and speech channels.

**Permissions.** `net:external`, `net:internal`, `net:websocket`, `vpn:provider`, `device:geolocation`, `device:camera`, `device:microphone`. Speech synthesis needs no grant; speech recognition needs `device:microphone`.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:net:fetch', {
  url: 'https://example.com/api',
  method: 'GET',
  headers: {},
  body: null,
  bodyEncoding: 'utf8'
});

const socket = await ipc('nova:net:websocket', {
  url: 'wss://socket.example.com/feed',
  protocols: []
});
if (socket?.wsId) {
  await ipc('nova:net:ws:send', {
    wsId: socket.wsId,
    data: { op: 'subscribe', channel: 'prices' }
  });
  await ipc('nova:net:ws:close', {
    wsId: socket.wsId,
    code: 1000,
    reason: 'done'
  });
}

await ipc('nova:vpn:register', {
  config: `[Interface]
PrivateKey = <redacted>
Address = 10.0.0.2/32

[Peer]
PublicKey = <redacted>
Endpoint = vpn.example.com:51820
AllowedIPs = 0.0.0.0/0`
});
await ipc('nova:vpn:status', {});
await ipc('nova:vpn:remove', {});

await ipc('nova:device:geolocation', {
  options: { timeout: 10000, enableHighAccuracy: true, maximumAge: 60000 }
});
await ipc('nova:device:camera', {});
await ipc('nova:device:microphone', {});

await ipc('nova:speech:start', {
  sessionId: 'dictation-1',
  lang: 'en-US',
  continuous: false,
  interimResults: true
});
await ipc('nova:speech:stop', { sessionId: 'dictation-1', discard: false });

await ipc('nova:tts:voices', {});
await ipc('nova:tts:speak', {
  utteranceId: 'utterance-1',
  text: 'Hello',
  lang: 'en-US',
  voice: undefined,
  rate: 1,
  pitch: 1,
  volume: 1
});
await ipc('nova:tts:pause', { paused: true });
await ipc('nova:tts:pause', { paused: false });
await ipc('nova:tts:cancel', { utteranceId: 'utterance-1' });

// Raw channel inventory covered:
// nova:net:fetch, nova:net:websocket, nova:net:ws:send,
// nova:net:ws:close; nova:vpn:register,remove,status;
// nova:device:geolocation,camera,microphone;
// nova:speech:start,stop,nova:tts:voices,speak,pause,cancel.
// Pushed socket/speech/tts events:
// nova:net:ws:message,nova:net:ws:error,nova:net:ws:close;
// nova:speech:event,nova:tts:event.
```

Public HTTPS uses `net:external` and WSS; private/localhost/first-party destinations use `net:internal` plus `net:websocket` for sockets.

### Failure modes

| Channel | Typical errors |
|---|---|
| Fetch/WebSocket | `INVALID_ARGS`, `PERMISSION_DENIED`, `TIMEOUT`, `PAYLOAD_TOO_LARGE`, `NETWORK_ERROR`, `CONNECT_FAILED`, `RESOURCE_LIMIT` |
| VPN | `PERMISSION_DENIED`, `INVALID_ARGS`, `VPN_PROVIDER_ERROR`, `VPN_ENFORCEMENT_UNAVAILABLE` |
| Geolocation/device | `PERMISSION_DENIED`, `UNAVAILABLE`, `GEOLOCATION_ERROR`, `TIMEOUT` |
| Speech/TTS | `LANGUAGE_UNSUPPORTED`, `RESOURCE_LIMIT`, `UNAVAILABLE`, `INVALID_ARGS` |

---

## 38. Raw IPC catalog — events, app IPC, overlays, nested webviews, and context

**Goal.** Subscribe to OS/app events and use raw app IPC, overlay, context-menu, and nested-webview channels.

**Permissions.** `apps:communicate`, `system:events` and domain grants for sensitive events, `sandbox:nested-webview`, and the matching nested-webview/network/device gates.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:events:subscribe', { event: 'system:themeChanged' });
await ipc('nova:events:unsubscribe', { event: 'system:themeChanged' });

await ipc('nova:ipc:register', { endpoint: 'service:notes.status' });
await ipc('nova:ipc:invoke', {
  targetAppId: 'com.example.notes',
  endpoint: 'service:notes.status',
  data: { includeCount: true }
});
await ipc('nova:ipc:broadcast:subscribe', { action: 'com.example.notes.changed' });
await ipc('nova:ipc:broadcast', {
  action: 'com.example.notes.changed',
  data: { noteId: 'note-1' }
});
await ipc('nova:ipc:broadcast:unsubscribe', { action: 'com.example.notes.changed' });
await ipc('nova:ipc:unregister', { endpoint: 'service:notes.status' });

await ipc('nova:context-menu:show', {
  x: 200,
  y: 160,
  items: [{ label: 'Open', icon: 'folder' }, { label: 'Delete', icon: 'x', danger: true }]
});
await ipc('nova:context-menu:hide', {});

await ipc('nova:overlay:show', {
  html: '<button data-nova-action=\"save\">Save</button>',
  css: 'button { min-width: 120px; }',
  bounds: { left: 100, top: 100, width: 320, height: 180 }
});
await ipc('nova:overlay:hide', {});

await ipc('nova:nested-webview', {
  action: 'create',
  id: 'nvw_example',
  attributes: { src: 'https://example.com' }
});
await ipc('nova:nested-webview', {
  action: 'destroy',
  id: 'nvw_example'
});

// Raw channel inventory covered:
// nova:events:subscribe,unsubscribe;
// nova:ipc:register,unregister,invoke,broadcast:subscribe,
// broadcast,broadcast:unsubscribe;
// nova:context-menu:show,hide;
// nova:overlay:show,hide;
// nova:nested-webview.
// Provider/internal and pushed channels:
// nova:ipc:reply, nova:ipc:request, nova:ipc:broadcast,
// nova:events:event, nova:overlay:event,
// nova:nested-webview:event.
```

The `nova:ipc:reply` channel is used by the provider bridge rather than ordinary caller code. `nova:ipc:request` and `nova:ipc:broadcast` are host deliveries; subscribe or provide through `window.nova.ipc` rather than calling those push channels yourself.

### Failure modes

| Channel | Typical errors |
|---|---|
| Events | `PERMISSION_DENIED`, `INVALID_ARGS`, `ALREADY_SUBSCRIBED`, `UNAVAILABLE` |
| App IPC | `PERMISSION_DENIED`, `NOT_FOUND`, `UNAVAILABLE`, `REMOTE_ERROR`, `RATE_LIMITED`, `PAYLOAD_TOO_LARGE` |
| Context/overlay | `PERMISSION_DENIED`, `INVALID_ARGS`, `UNAVAILABLE`, `SANITIZE_FAILED`, `RENDER_FAILED`, `CANCELLED` |
| Nested webview | `PERMISSION_DENIED`, `INVALID_ARGS`, `NOT_FOUND`, `UNAVAILABLE`, `INTERNAL_ERROR` |

---

## 39. Compatibility and internal IPC — legacy routes and provider replies

**Goal.** Maintain existing applications that still use retained legacy routes, and show the provider-side reply channel used internally by the app IPC bridge.

**Permissions.** Legacy dialog/picker channels are user-mediated. `vfs:*` aliases resolve to modern filesystem handlers and retain the corresponding filesystem/media gates. `nova:system:info` requires `system:info`. `nova:ipc:reply` is internal and requires the active app IPC request context.

```js
async function tryIpc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

// Deprecated compatibility routes; use nova:sysdialog:* for new apps.
await tryIpc('nova:dialog:open', { accept: ['.txt', 'text/plain'] });
await tryIpc('nova:dialog:save', {
  suggestedName: 'notes.txt',
  content: 'Legacy compatibility export',
  mimeType: 'text/plain'
});

// Deprecated VFS aliases; use nova:fs:* for new apps.
await tryIpc('nova:vfs:read', { path: '/data/notes.txt' });
await tryIpc('nova:vfs:write', { path: '/data/notes.txt', content: 'hello' });
await tryIpc('nova:vfs:delete', { path: '/data/notes.txt' });
await tryIpc('nova:vfs:list', { path: '/data/' });
await tryIpc('nova:vfs:mkdir', { path: '/data/', name: 'legacy' });
await tryIpc('nova:vfs:stat', { path: '/data/notes.txt' });
await tryIpc('nova:vfs:rename', { path: '/data/notes.txt', name: 'draft.txt' });
await tryIpc('nova:vfs:move', { path: '/data/draft.txt', destPath: '/data/legacy/' });
await tryIpc('nova:vfs:metadata', { path: '/data/notes.txt' });
await tryIpc('nova:vfs:metedata', { path: '/data/notes.txt' });

// Retained, but deprecated for new apps. novaOS.ready.get() is the modern
// startup snapshot; it is not a full replacement for the uptime field.
await tryIpc('nova:system:info', {});

// Internal provider bridge reply. Ordinary apps should use nova.ipc.provide:
// the bridge supplies callId and dispatches this reply itself. The shape is
// shown here only for compatibility debugging.
await tryIpc('nova:ipc:reply', {
  callId: 'host-provided-call-id',
  result: { ok: true }
});

// Raw compatibility/internal inventory covered:
// nova:dialog:open,nova:dialog:save;
// nova:vfs:read,write,delete,list,mkdir,stat,rename,move,metadata,metedata;
// nova:system:info; nova:ipc:reply.
// Other unprefixed vfs:* aliases are legacy compatibility names and are
// resolved by the host to the modern nova:fs:* handler.
```

Do not use the legacy routes in new code. `nova:dialog:*` is retained only for compatibility, `nova:vfs:*` aliases map to `nova:fs:*`, and `nova:system:info` is not the modern ready snapshot.

### Failure modes

| Channel | Typical errors |
|---|---|
| Legacy dialogs | `INVALID_ARGS`, `PERMISSION_DENIED`, `PICKER_ERROR`, `WRITE_ERROR`, `UNAVAILABLE` |
| Legacy VFS | Same modern `nova:fs:*` errors: `NOT_FOUND`, `PERMISSION_DENIED`, `INVALID_ARGS`, `PROTECTED_LOCATION` |
| System info | `PERMISSION_DENIED: system:info permission required` |
| IPC reply | `NOT_FOUND: IPC request is no longer active`; ordinary caller use is unsupported |

---

## 40. NBOSP 3.1 host services — windows, displays, auth, protocols, tray, shortcuts, widgets, capture, handles, trash, tracking, tasks, autofill

The NBOSP 3.1 expansion: multi-window/display/auth/protocol surfaces are ungated; the rest need their own permissions (see [`permissions.md`](permissions.md)). Raw channel contracts: [`api-reference.md`](api-reference.md) §5.30; pushed events: §6.

The raw channels behind this section's facades: `nova:window:create`, `nova:window:setPosition`, `nova:display:getAll`, `nova:auth:verify`, `nova:tray:create`, `nova:tray:update`, `nova:tray:remove`, `nova:shortcuts:register`, `nova:shortcuts:unregister`, `nova:widgets:update`, `nova:widgets:remove`, `nova:media:getDisplayMedia`, `nova:media:getSystemAudio`, `nova:fs:retainHandle`, `nova:fs:listHandles`, `nova:fs:releaseHandle`, `nova:fs:trash:list`, `nova:fs:trash:restore`, `nova:fs:trash:empty`, `nova:device:geolocation:watch`, `nova:device:geolocation:unwatch`, `nova:device:geolocation:addGeofence`, `nova:device:geolocation:removeGeofence`, `nova:background:startTask`, `nova:background:stopTask`, `nova:autofill:registerProvider`, `nova:autofill:reply`.

### 40.1 Multi-window and displays (window.multi.v1 / display.v1 — no permission)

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

### 40.2 In-app OS auth verification (auth.v1 — no permission, 5/min)

```js
const ok = await novaOS.auth.verify('Open the encrypted vault');
// raw twin: nova.ipc('nova:auth:verify', { reason: 'Open the encrypted vault' })
if (ok) {
  // the user re-entered their PIN/passphrase/WebAuthn — unlock
}
```

The trusted host dialog feeds `SessionManager` directly — credentials never cross into the app sandbox, which only sees the boolean. 5 verifications per minute (`RATE_LIMITED` `Max 5 authentication verifications per minute`); a dismissed dialog resolves `false`, not a rejection.

### 40.3 System power & lock events (benign, no grant)

```js
await novaOS.events.on('system:sleep', () => { /* stop timers */ });
await novaOS.events.on('system:wake', () => { /* resync */ });
await novaOS.events.on('system:lock', () => { /* clear sensitive UI */ });
```

`system:sleep`, `system:wake`, and `system:lock` are benign allowlist names (like `system:themeChanged`): no `system:events` grant, no domain gate, empty payloads. They fire when SessionManager suspends/resumes/locks the session. (Do not duplicate Chromium 159's native `MediaSession`, wake lock, battery, `onLine`, or page-lifecycle APIs — subscribe to the OS events instead.)

### 40.4 Custom URL protocols (protocolIntent.v1 — manifest.handles.protocols, no permission)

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

The host protocol router prefers the saved per-scheme default, launches the handler with a `protocolIntent`, and pushes to an already-running sandbox instead of opening a second window. (For `http(s)` links keep `novaOS.app.openUrl`; protocols are a selection declaration, not a permission.)

### 40.5 Tray icon (system:tray — tray.v1)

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

### 40.6 Global shortcuts (system:shortcuts:global — shortcuts.v1)

```js
const { shortcutId } = await novaOS.shortcuts.registerGlobal('Ctrl+Alt+P');
const off = novaOS.shortcuts.onTriggered(() => {
  // { shortcutId, accelerator }
  togglePalette();
});
// later: await novaOS.shortcuts.unregisterGlobal(shortcutId);
```

16 shortcuts per app; the reserved OS keys (Super/Meta/Cmd family, Escape) are rejected with `INVALID_ARGS`. In-page hotkeys need no grant — this is the works-while-unfocused tier.

### 40.7 Desktop widgets (system:widgets — widgets.v1)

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

HTML is DOMPurify-sanitized and rendered script-free (4 widgets/app, 30 updates/min). Only `[data-nova-action]`/`[data-nova-field]` interactions are pushed back — never raw DOM events.

### 40.8 Screen capture (device:screen-capture — screenCapture.v1)

```js
const stream = await novaOS.media.getDisplayMedia();
// stream: MediaStream of the user-picked screen/window, or {cancelled:true}
if (!stream.cancelled) {
  // attach it: videoEl.srcObject = stream;
}
```

The trusted host picker (`chrome.desktopCapture.chooseDesktopMedia`) lists screens and windows; the app only receives the chosen source's stream id and name. Cancellation resolves `{cancelled:true}`.

### 40.9 System audio loopback (device:audio-loopback — systemAudio.v1)

```js
const stream = await novaOS.media.getSystemAudio();
// stream: audio-only MediaStream of the PulseAudio/PipeWire monitor
if (!stream.cancelled) {
  // feed stream into your recorder / Web Audio graph
}
```

No sound server → `UNAVAILABLE` `System audio loopback is unavailable`.

### 40.10 Persisted file handles (fs:persist-handles — persistHandles.v1)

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

### 40.11 Save media into the shared folders (fs:write:media)

```js
// Facade: the filename extension infers the media family.
await novaOS.fs.write('shared:/Pictures/cover.png', '<PNG bytes>');
await novaOS.fs.write('shared:/Music/track.wav', '<WAV bytes>');
// Folders for a project:
await novaOS.fs.mkdir('shared:/Pictures', 'Trip2026');
```

`image/*` into `shared:/Pictures`, `audio/*` into `shared:/Music`, `video/*` into `shared:/Videos` — no `fs:access`, no save dialog. On the raw `nova:fs:write` channel an explicit `mimeType` decides the family instead of the extension; a non-matching MIME rejects with `PERMISSION_DENIED`, and everything outside the three folders keeps the ordinary rules.

### 40.12 Trash management (fs:trash — trash.v1)

```js
const items = await novaOS.fs.trash.list();
// items: { id, name, type, mimeType, size, parentId }[]
if (items[0]) await novaOS.fs.trash.restore(items[0].id);
// else: await novaOS.fs.trash.empty(); // asks the user first
```

`restore` returns the item toward its original parent (Desktop fallback); `empty` permanently deletes after a host confirm — declining resolves `{cancelled:true}`.

### 40.13 Background geolocation and geofences (device:geolocation:background — geofence.v1)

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

### 40.14 Long-running background tasks (system:background:task — bgTask.v1)

```js
const { taskId } = await novaOS.background.startTask('Encoding trip.mp4');
const off = novaOS.background.onTaskStopped((event) => {
  // event: { taskId, name, reason: 'stopped', at }
  if (event.taskId === taskId) showResumableUi();
});
// when the encode finishes: await novaOS.background.stopTask(taskId);
```

While a task runs, the scheduler re-arms the 10 s wake deadline (30-minute hard ceiling) and a pinned Stop-badge notification is the user's kill switch. 4 tasks per app; tasks die with the sandbox.

### 40.15 Autofill provider (system:autofill — autofill.v1)

```js
await novaOS.autofill.registerProvider(['password', 'passkey']);
const off = novaOS.autofill.onQuery(async (query) => {
  // query: { callId, type, origin, formFields: [{ name, type }] }
  const entry = await vaultLookup(query.origin);
  if (!entry) return novaOS.autofill.reply(query.callId, null);
  await novaOS.autofill.reply(query.callId, {
    username: entry.user, password: entry.secret,
  });
});
```

Only the trusted host broker starts queries; credentials flow provider → broker → trusted requesting surface, never through a requesting app's sandbox. Replies carry at most 32 fields of 4096 characters and must arrive within 60 s.

---

## 41. NovaUI kit — components in practice

The kit (`os.nova-ui`) gives your app one set of custom elements and design
tokens that follow the user's theme. Declare the dependency, import the
named export, and build from primitives; the full component inventory,
token table and troubleshooting live in [`nova-ui.md`](nova-ui.md),
and §10 of [`api-reference.md`](api-reference.md) is the quick
attribute/event reference.

Declare the system-library shape in the manifest (no signer or hash for
`os.` libraries — that pinning is for third-party packages):

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 }
  ]
}
```

Import and destructure the export, keeping a hand-built fallback for
bare-HTML contexts:

```js
const kit = await NovaLibraries.import('os.nova-ui');
const NovaUI = kit?.NovaUI;
if (typeof NovaUI?.createNovaToggle === 'function') {
  document.querySelector('#status').textContent = 'kit ready';
} else {
  document.querySelector('#status').textContent = 'fallback controls';
}
```

The action and input primitives cover every interactive control an app
page needs; attributes drive state, and `change`/`input`/`select` events
carry the meaning:

```html
<div class="prefs">
  <nova-button variant="primary">Save</nova-button>
  <nova-button disabled>Archive</nova-button>
  <nova-toggle checked aria-label="Wi-Fi">Wi-Fi</nova-toggle>
  <nova-checkbox>Skip signature verification</nova-checkbox>
  <nova-text-field type="search" placeholder="Filter devices"></nova-text-field>
  <nova-select value="24h">
    <option value="12h">12-hour</option>
    <option value="24h">24-hour</option>
  </nova-select>
  <nova-stepper value="10" min="1" max="60" step="5"></nova-stepper>
  <nova-field label="Volume">
    <nova-slider value="40" min="0" max="100"></nova-slider>
  </nova-field>
  <nova-segmented>
    <nova-segment selected>Compact</nova-segment>
    <nova-segment>Cozy</nova-segment>
    <nova-segment disabled>Spacious</nova-segment>
  </nova-segmented>
</div>
```

Status surfaces and navigation come from the same token set, so themes
and appearance changes restyle them together:

```html
<div class="panel">
  <nova-banner variant="warning" dismissible dismiss-label="Hide hint">
    Quota reaches 80% tomorrow night.
  </nova-banner>
  <nova-progress value="72" max="100"></nova-progress>
  <nova-empty-state heading="No devices" hint="Pair a device to see it here."></nova-empty-state>
  <nova-avatar>NB</nova-avatar>
  <nova-avatar size="small" label="Guest avatar">G</nova-avatar>
  <nova-list>
    <nova-list-item selected>Inbox</nova-list-item>
    <nova-list-item>Archive</nova-list-item>
    <nova-list-item disabled>Trash</nova-list-item>
  </nova-list>
  <nova-tabs>
    <nova-tab selected>General</nova-tab>
    <nova-tab>Advanced</nova-tab>
  </nova-tabs>
  <nova-breadcrumb>
    <nova-crumb>Storage</nova-crumb>
    <nova-crumb>Backups</nova-crumb>
    <nova-crumb current>2026-12</nova-crumb>
  </nova-breadcrumb>
</div>
```

Overlays follow one contract — set `open`, listen for `close`, and decide
what closing means. Escape, a backdrop click, and the header close button
all dispatch `close`:

```html
<nova-sheet heading="Delete file?" open>
  <p>This cannot be undone.</p>
  <div class="actions">
    <nova-button>Cancel</nova-button>
    <nova-button variant="danger">Delete</nova-button>
  </div>
</nova-sheet>
<nova-modal heading="Sign in" hidden></nova-modal>
<nova-disclosure heading="Advanced options" open>
  <p>Revealed settings live here.</p>
</nova-disclosure>
```

App-level navigation reuses the list contract, and anchored popovers are
created through the helper so positioning and outside-click dismissal are
wired for you:

```html
<div class="shell">
  <nova-sidebar>
    <nova-list-item selected>Library</nova-list-item>
    <nova-list-item>Devices</nova-list-item>
  </nova-sidebar>
  <nova-nav>
    <nova-nav-item selected>Home</nova-nav-item>
    <nova-nav-item>Reports</nova-nav-item>
    <nova-nav-item disabled>Admin</nova-nav-item>
  </nova-nav>
  <nova-button id="helpBtn" aria-haspopup="true">Help</nova-button>
  <nova-popover for="helpBtn" placement="bottom">Keyboard shortcuts live here.</nova-popover>
</div>
```

---

## 42. NovaUI layout, data widgets, and the heavy companions

The kit now composes layout too: you configure elements with attributes
instead of writing flex or grid CSS. The full attribute maps live in
[`nova-ui.md`](nova-ui.md); the companion libraries are documented in
[`nova-rich-text.md`](nova-rich-text.md) and
[`nova-charts.md`](nova-charts.md).

Stacks, grids and the negotiation knobs — the configurable attributes in
nova-ui.md's property lists have matching camel-cased JS properties, and
values accept preset names, bare numbers or CSS lengths:

```html
<nova-vstack gap="loose">
  <nova-hstack gap="tight" align="center" min-item-size="120px" wrap>
    <nova-button>Back</nova-button>
    <nova-spacer></nova-spacer>
    <nova-button variant="primary" expand>Save</nova-button>
  </nova-hstack>
  <nova-zstack align="center">
    <nova-progress value="70" max="100"></nova-progress>
    <nova-badge dot></nova-badge>
  </nova-zstack>
  <nova-grid min-item-size="180px">
    <nova-card>Card one</nova-card>
    <nova-card>Card two</nova-card>
    <nova-card>Card three</nova-card>
  </nova-grid>
  <nova-center fill>
    <nova-empty-state heading="Nothing here yet" hint="Import a file to begin."></nova-empty-state>
  </nova-center>
</nova-vstack>
```

`nova-layout` upgrades itself to the CSS Layout API when the engine flag
and the packaged worklet are available; without it, `flow` and `circular`
stay a vertical flex stack and `equal-width` an equal-column grid — `type`
picks the shape:

```html
<nova-layout type="equal-width" gap="8">
  <nova-card>Equal</nova-card>
  <nova-card>slices</nova-card>
  <nova-card>of one row</nova-card>
</nova-layout>
```

The data widgets take their rows from properties — markup stays empty and
re-renders happen by themselves:

```html
<nova-virtual-list id="messages" row-height="36" overscan="4"></nova-virtual-list>
<nova-data-table id="files"></nova-data-table>
<nova-tree id="folders"></nova-tree>
```

```js
const list = document.querySelector('#messages');
list.items = Array.from({ length: 5000 }, (_, i) => `Message ${i + 1}`);
list.renderItem = item => item;

const table = document.querySelector('#files');
table.columns = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'size', label: 'Size', sortable: true, align: 'right', width: '90px' },
];
table.items = [
  { name: 'report.pdf', size: 48213 },
  { name: 'notes.md', size: 1042 },
];
table.sortKey = 'size';
table.sortDir = 'asc';

const tree = document.querySelector('#folders');
tree.items = [
  { id: 'docs', label: 'Documents', children: [{ id: 'tax', label: 'Tax 2026' }] },
  { id: 'media', label: 'Media' },
];
tree.selectedId = 'docs';
document.querySelector('#status').textContent = `loaded ${list.items.length} rows and ${table.columns.length} columns`;
```

Setting any property re-renders the widget on the next microtask. The
widgets report back with events — `sortchange` with `{ key, dir }` after a
header click, `cellactivate` with `{ row, col, item }` on Enter in the
table, and `select` with `{ id, item }` plus `expand` with
`{ id, expanded }` in the tree — and the app decides what those mean.

The interactive additions cover the patterns the plain widgets leave open.
A searchable combobox for long lists, floating feedback instead of OS
notifications, tooltips that keyboard users can reach, and a resizable
split:

```html
<nova-combobox id="country" placeholder="Search countries…">
  <option value="se">Sweden</option>
  <option value="no">Norway</option>
  <option value="dk">Denmark</option>
</nova-combobox>
<nova-combobox id="recipients" multiple placeholder="Add recipients…"></nova-combobox>
<nova-button id="copy">Copy link</nova-button>
<button id="save" type="button">Save</button>
<nova-tooltip for="save">Saves the draft to the journal.</nova-tooltip>
<nova-toast variant="success" duration="4000">Fallback notice for non-JS contexts.</nova-toast>
<nova-split resizable min="120" max="360">
  <nova-pane id="sidebar"></nova-pane>
  <nova-pane></nova-pane>
</nova-split>
```

```js
document.querySelector('#copy').addEventListener('click', () => {
  const kit = window.NovaUI;
  kit?.createNovaToast?.({ message: 'Link copied to the clipboard.' });
});
const recipients = document.querySelector('#recipients');
recipients.items = ['ada@nova.dev', 'grace@nova.dev'].map(value => ({ value, label: value }));
recipients.addEventListener('change', () => {
  document.querySelector('#status').textContent = recipients.selectedValues.join(', ');
});
```

The data widgets grow interaction attributes: `selectable` adds the
checkbox column, `editable` per-column inline editing, and the tree takes
`draggable-tree` for drag-and-drop reparenting:

```html
<nova-data-table id="files" selectable editable resizable-columns reorderable-columns></nova-data-table>
<nova-tree id="folders" draggable-tree></nova-tree>
```

```js
const files = document.querySelector('#files');
files.addEventListener('selectionchange', event => {
  document.querySelector('#status').textContent = `${event.detail.selectedRows.length} selected`;
});
files.addEventListener('cellchange', event => {
  document.querySelector('#status').textContent = `${event.detail.key} → ${event.detail.value}`;
});
document.querySelector('#folders').addEventListener('nodemove', event => {
  document.querySelector('#status').textContent = `${event.detail.id} → ${event.detail.to}`;
});
```

Kit controls also join a native `<form>`: `name`, `required` and
`pattern` forward to the inner inputs, so `new FormData(form)` and
`checkValidity()` work without extra wiring. And
`NovaUI.createNovaCommandPalette({ commands })` composes the kit's modal,
search field and list into a Ctrl+K quick switcher in one call.

The heavy companions stay element-only like the kit. Declare both
libraries, then use the elements with attributes and properties:

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 },
    { "id": "os.nova-rich-text", "api": 1 },
    { "id": "os.nova-charts", "api": 1 }
  ]
}
```

```html
<nova-rich-text id="notes" aria-label="Release notes">
  <p>Shipped today:</p>
  <ul><li>Fixed the tray icon</li></ul>
</nova-rich-text>
<nova-chart type="bar" height="180"></nova-chart>
<nova-chart type="donut" height="160"></nova-chart>
```

```js
const notes = document.querySelector('#notes');
notes.toolbar = ['bold', 'italic', 'separator', 'link', 'image', 'separator', 'undo', 'redo'];
document.querySelector('#status').textContent = `draft saved (${notes.value.length} chars)`;

const timeline = document.querySelector('nova-chart[type="bar"]');
timeline.barGrouping = 'side';
timeline.labels = ['Mon', 'Tue', 'Wed'];
timeline.series = [
  { label: 'Uploads', values: [12, 9, 24] },
  { label: 'Downloads', values: [40, 38, 52] },
];
timeline.addEventListener('chartclick', event => {
  document.querySelector('#status').textContent = `${event.detail.label}: ${event.detail.values.map(v => `${v.label}=${v.value}`).join(', ')}`;
});

const share = document.querySelector('nova-chart[type="donut"]');
share.slices = [
  { label: 'Images', value: 60 },
  { label: 'Text', value: 40 },
];
share.addEventListener('chartclick', event => {
  document.querySelector('#status').textContent = `drill into ${event.detail.label}`;
});
```

The editor reports user edits through `input` (read `value` for the
serialized HTML); charts re-render whenever `labels`, `series` or `slices`
change, and `chartclick` / `charthover` carry the clicked or hovered data
point back to the app.

---

## Cross-reference

Manifest fields: [`guide.md`](guide.md) · Building, package trust, and third-party libraries: [`build.md`](build.md) · every channel, facade method, and consolidated rate-limit table: [`api-reference.md`](api-reference.md) §§5–7 · permission catalog and prompt behavior: [`permissions.md`](permissions.md).
