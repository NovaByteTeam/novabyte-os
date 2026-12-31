# system (16)

## `system:info` — Risk: medium — Category: system
- **User-visible label:** "System information"
- **What it unlocks:** `nova:system:info` → `{success:true,os:{version,securityPatch,username,uptime}}` (note: `username` is exposed to any holder) and `nova:settings:get` — supported user-facing settings such as region, timezone, and username. Facade: `novaOS.settings.get(key)` → stored value or `undefined`; the complete readable-key allowlist is in [`api-reference.md`](../../reference/index.md) §4.12.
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

## `system:settings` — Risk: medium — Category: system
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

## `system:apps` — Risk: medium — Category: system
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

## `system:app-launch` — Risk: low — Category: system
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

## `system:root` — Risk: critical — Category: system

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

## `system:events` — Risk: medium — Category: system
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

## `system:background` — Risk: medium — Category: system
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

## `system:background:live` — Risk: high — Category: system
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

## `system:autostart` — Risk: high — Category: system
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

## `system:badge` — Risk: low — Category: system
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

## `system:schedule` — Risk: medium — Category: system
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

## `system:share-target` — Risk: medium — Category: system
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

## `push:receive` — Risk: medium — Category: system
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

## `registry.read` — Risk: low — Category: system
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

## `registry.write` — Risk: medium — Category: system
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

## `registry.system` — Risk: critical — Category: system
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

## `system:tray` — Risk: medium — Category: system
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

## `system:shortcuts:global` — Risk: high — Category: system
- **User-visible label:** "Use global keyboard shortcuts"
- **What it unlocks:** the host global hotkey service — `nova:shortcuts:register`, `nova:shortcuts:unregister` — facades `novaOS.shortcuts.{registerGlobal(accelerator), unregisterGlobal(shortcutId)}` plus `onTriggered(cb)` receiving `{shortcutId, accelerator}`. Accelerators are `Ctrl+Alt+P`-style strings; the host registers them machine-wide (DOM capture listener plus NW's global hotkey API when available), so they fire even while the app is unfocused. When the OS refuses the machine-wide registration (typically the combination is already owned by another application), `registerGlobal` rejects with `HOTKEY_UNAVAILABLE` and the app gets no shortcut at all for that accelerator.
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

## `system:widgets` — Risk: low — Category: system
- **User-visible label:** "Show desktop widgets"
- **What it unlocks:** the host desktop/taskbar widget container — `nova:widgets:update`, `nova:widgets:remove` — facades `novaOS.widgets.{update(options), remove(widgetId)}` plus `onAction(cb)`. `update({widgetId?, html, css?})` creates or updates a widget and resolves `{widgetId, created}` (`created` is `true` when a new widget was made — including for an unknown `widgetId` — and `false` when an existing one was updated); only `[data-nova-action]`/`[data-nova-field]` interactions push back as `nova:widgets:event` with `{widgetId, type:'click'|'input'|'change', action, field, value?}`.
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

## `system:background:task` — Risk: high — Category: system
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

## `system:autofill` — Risk: critical — Category: system
- **User-visible label:** "Provide autofill credentials"
- **What it unlocks:** the host credential/passkey autofill broker — `nova:autofill:registerProvider`, `nova:autofill:reply` — facades `novaOS.autofill.{registerProvider(types), reply(callId, fields), onQuery(cb)}`. The app registers as a provider for a subset of `password`, `passkey`, `card`, `address`; when a trusted host surface asks, the broker pushes `nova:autofill:query` with `{callId, type, origin, formFields}`; the provider replies with a list of suggestions (`novaOS.autofill.suggest`) or one filled record (`reply`), or cancels. The OS shows the list in its own popup over the app that asked; only the record the user picks is filled, into the focused field only.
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
