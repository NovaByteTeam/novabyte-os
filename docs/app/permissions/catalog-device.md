# device (6)

## `device:notifications` — Risk: low — Category: device
- **User-visible label:** "Send notifications"
- **What it unlocks:** every `nova:notifications:*` channel — `show`, `clear`, `post`, `createChannel`, `cancel`, `cancelAll`, `consumeActions`. Facade: `novaOS.notifications.{show, post, createChannel, cancel, cancelAll, clear, consumeActions}`. Notification **actions are pull-only** — there is no action-click push; consume via `consumeActions`.
- **Extra gates:** none. Background permissions do not imply notification permission.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  await novaOS.notifications.post({
    title: 'Backup complete', body: 'All notes saved.', type: 'success'
  });
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Send notifications" with the standard anatomy.
- **On denial:** app runs; all notification channels reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** **10 new posts per 60 s** and a separate **60 tagged updates per 60 s** per app; title ≤ 120 chars (default 'Notification'), body ≤ 500; type ∈ {info, success, warning, error}; icon ∈ 22 allowlisted ids; ≤ 3 actions (labels ≤ 40 chars) with action string ∈ {settings, open-settings, openSettings, open-store} else dropped; 32 channels per app; channelId ≤ 64; tag ≤ 64; progress max 100000.
- **Overlap guidance:** the default companion for messaging/sync apps; harmless to combine with any other grant.

## `device:geolocation` — Risk: high — Category: device
- **User-visible label:** "Access location"
- **What it unlocks:** `novaOS.geolocation.getCurrentPosition(options)` for one location fix. The supported NovaByte Linux runtime uses native GeoClue/BeaconDB and accepts city-level IP fixes when precise hardware is unavailable. `timeout` is milliseconds, defaults to 30000, must be finite and non-negative, is rounded up and capped at 30000, and `0` returns `TIMEOUT`. `enableHighAccuracy` must be boolean. `maximumAge` is accepted but not applied on Linux; unrecognized options are ignored. Direct geolocation from an ordinary sandboxed app page is denied. Browser and nested-view surfaces use separate host-origin prompts in addition to this app grant. Continuous `watchPosition` is not available. Non-Linux browser-provider behavior is a development fallback, not a supported app contract.
- **Location-service privacy:** GeoClue may send nearby Wi-Fi identifiers and signal levels, and the device's public IP address, to BeaconDB to estimate location. Automatic location-data submission is disabled.
- **Extra gates:** none.
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  const pos = await novaOS.geolocation.getCurrentPosition();
  console.log(pos.coords.latitude, pos.coords.longitude);
  ```
- **What the user sees:** standard dialog — "Access location" · reason · Risk · HIGH · device.
- **On denial:** app runs; `nova:device:geolocation` rejects with `PERMISSION_DENIED`; ordinary sandboxed pages and app-managed guests without the app grant remain unable to use direct browser geolocation. App-managed site prompts also deny HTTP origins or a site's request when the user blocks/dismisses the prompt. Position failures give `GEOLOCATION_ERROR`, or `TIMEOUT` when the configured wait expires.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** none — standalone.

## `device:camera` — Risk: critical — Category: device
- **User-visible label:** "Access camera"
- **What it unlocks:** camera authorization through `novaOS.media.checkCamera` and `getUserMedia({ video: true })`. The native webview media request is generic and does not identify the requested device, so App Manager-launched `.novaapp` and nested guests are checked against the device authorization the facade just granted (camera-only is enough for video) before their separate site-origin prompt; a media request that bypasses the facade needs both grants. Browser and the built-in Web App Manager use host site prompts without a `.novaapp` device-grant layer.
- **Extra gates:** `media.getUserMedia({})` with no constraints rejects with `TypeError` before any IPC.
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  if (await novaOS.media.checkCamera()) {
    const stream = await novaOS.media.getUserMedia({ video: true });
  }
  ```
- **What the user sees:** standard dialog — "Access camera" · reason · Risk · CRITICAL · device.
- **On denial:** app runs; `nova:device:camera` rejects with `PERMISSION_DENIED`. App-managed media requests are denied if the device they were authorized for is not granted (or, without facade authorization, if either grant is missing); app-managed webapp/nested guests are also denied if the user blocks or dismisses the site prompt. Browser and built-in Web App Manager media requests are denied when their site prompt is blocked or dismissed.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** with `device:microphone` — the app-level probes and facade checks are per-device; the native browser media gate relies on the facade's just-recorded per-device authorization because NW.js does not expose the requested device type, and falls back to requiring both grants when there is none.

## `device:microphone` — Risk: critical — Category: device
- **User-visible label:** "Access microphone"
- **What it unlocks:** `nova:device:microphone` — authorization-only probe; facades `novaOS.media.checkMicrophone`, `nova.getUserMedia({audio:true})`, `novaOS.media.getUserMedia`. App-managed browser-level capture needs only this grant when it goes through the facade; NW.js exposes only a generic media request, so a call that bypasses the facade still needs `device:camera` too. App Manager-launched webapp and nested guests additionally require a site-origin Allow; Browser and built-in Web App Manager handle access through their host site prompts.
- **Extra gates:** same TypeError on empty constraints.
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  const stream = await nova.getUserMedia({ audio: true });
  ```
- **What the user sees:** standard dialog — "Access microphone" · reason · Risk · CRITICAL · device.
- **On denial:** app runs; `nova:device:microphone` rejects with `PERMISSION_DENIED`; app-managed media access is denied if this grant is missing (a call that bypasses the facade also needs the camera grant), and app-managed webapp/nested guests are also denied when the user blocks/dismisses the site prompt. Browser and built-in Web App Manager media requests are denied when their site prompt is blocked or dismissed.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** see `device:camera`.

## `clipboard:read` — Risk: high — Category: device
- **User-visible label:** "Read clipboard"
- **What it unlocks:** `nova:clipboard:read` — facade `novaOS.clipboard.readText` → text or `null`.
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const text = await novaOS.clipboard.readText(); // string | null
  ```
- **What the user sees:** standard dialog — "Read clipboard" · reason · Risk · HIGH · device.
- **On denial:** the app runs; clipboard reads reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** no per-app read rate limit is documented.
- **Overlap guidance:** independent of `clipboard:write`; rated high because the clipboard is a shared, ambient, cross-app channel.

## `clipboard:write` — Risk: low — Category: device
- **User-visible label:** "Write clipboard"
- **What it unlocks:** `nova:clipboard:write` — facade `novaOS.clipboard.writeText(text)`.
- **Extra gates:** none.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  await novaOS.clipboard.writeText('copied from MyApp');
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Write clipboard" with the standard anatomy.
- **On denial:** app runs; `nova:clipboard:write` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** the safe sibling of `clipboard:read`; request it alone for copy buttons.

## `device:screen-capture` — Risk: critical — Category: device
- **User-visible label:** "Capture the screen or windows"
- **What it unlocks:** `nova:media:getDisplayMedia` — facade `novaOS.media.getDisplayMedia()`. The trusted host picker (`chrome.desktopCapture.chooseDesktopMedia`) lists screens and windows; the user's choice resolves a Chromium desktop stream id, and the facade turns that id into a real `MediaStream` (`chromeMediaSource: 'desktop'`) inside the app document. The app only ever receives the id and display name of the source the user picked.
- **Extra gates:** the picker is user-mediated — Cancel dismisses to `{cancelled:true}` rather than rejecting; the host picker needs the OS package's `desktopCapture` capability (present in NBOSP 3.1).
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  const stream = await novaOS.media.getDisplayMedia();
  // stream: MediaStream of the picked screen/window (or {cancelled:true})
  if (!stream.cancelled) {
    // attach it: videoEl.srcObject = stream;
  }
  ```
- **What the user sees:** the trusted picker modal listing screens and windows, naming the requesting app.
- **On denial:** app runs; `nova:media:getDisplayMedia` rejects with `PERMISSION_DENIED` and no picker opens.
- **Limits tied to this permission:** none beyond the user's source choice; a missing picker surfaces `UNAVAILABLE` 'Screen capture picker is unavailable'.
- **Overlap guidance:** vs `device:camera` — the camera is one device; this is the whole screen or any window, hence the critical tier.

## `device:audio-loopback` — Risk: high — Category: device
- **User-visible label:** "Capture system audio"
- **What it unlocks:** `nova:media:getSystemAudio` — facade `novaOS.media.getSystemAudio()`. The host first probes the Linux sound server (PulseAudio `pactl` / PipeWire monitor routing); when a monitor exists, the trusted picker resolves a desktop stream id and the facade builds an audio-only `MediaStream` capturing the system loopback.
- **Extra gates:** no sound server, no loopback — the probe fails closed with `UNAVAILABLE` 'System audio loopback is unavailable'.
- **How to request:** declare the permission or request it at runtime.
- **Working example:**
  ```js
  const stream = await novaOS.media.getSystemAudio();
  // stream: MediaStream of the system loopback (or {cancelled:true})
  if (!stream.cancelled) {
    // feed stream into your recorder / Web Audio graph
  }
  ```
- **What the user sees:** the trusted picker for the audio-capable source, naming the requesting app.
- **On denial:** app runs; `nova:media:getSystemAudio` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** captures *all* system audio — ambient, not app-scoped.
- **Overlap guidance:** vs `device:microphone` — the microphone is the input device; this is every sound the machine plays.

## `device:geolocation:background` — Risk: critical — Category: device
- **User-visible label:** "Track location in the background"
- **What it unlocks:** continuous GeoClue polling and geofencing — `nova:device:geolocation:watch`, `nova:device:geolocation:unwatch`, `nova:device:geolocation:addGeofence`, `nova:device:geolocation:removeGeofence` plus `nova:device:geolocation:update` and `nova:device:geolocation:geofence` pushes. Facades: `novaOS.geolocation.watchPosition(cb)` (fixes arrive as `{watchId, position:{coords, timestamp}}`), `clearWatch(watchId)`, `addGeofence({name?, latitude, longitude, radius})`, `removeGeofence(geofenceId)`, and `onGeofence(cb)` receiving `{geofenceId, name, type:'enter'|'exit', latitude, longitude, at}`.
- **Extra gates:** the grant is re-checked on every poll — revoking mid-watch stops delivery at the next fix. Geofence transitions re-arm only after the position clears the boundary (hysteresis), so a fence flapping on the edge emits one enter, not a burst.
- **How to request:** declare the permission or request it at runtime (critical tier).
- **Working example:**
  ```js
  const watch = await novaOS.geolocation.watchPosition((fix) => {
    map.center(fix.position.coords);
  });
  await novaOS.geolocation.addGeofence({
    name: 'home', latitude: 51.5, longitude: -0.12, radius: 100
  });
  novaOS.geolocation.onGeofence((event) => {
    if (event.type === 'enter') startHomeMode(event.name);
  });
  // later: await watch.clearWatch();
  ```
- **What the user sees:** standard dialog — "Track location in the background" · reason · Risk · CRITICAL · device.
- **On denial:** app runs; all four channels reject with `PERMISSION_DENIED`. One-shot fixes still need only `device:geolocation`.
- **Limits tied to this permission:** **1 active watch per app** (`RESOURCE_LIMIT` 'An app may have at most 1 active geolocation watch'); poll interval 1000–60000 ms (default 5000); **16 geofences per app**; **minimum radius 50 m**.
- **Overlap guidance:** vs `device:geolocation` — the spot fix vs continuous tracking, the same split Android draws between foreground and background location; this grant does not imply the one-shot grant for manifest purposes, though the handler serves fixes from the same GeoClue source.
