# apps (1)

## `apps:communicate` — Risk: high — Category: apps
- **User-visible label:** "Communicate with other apps"
- **What it unlocks:** the app-to-app IPC family — `nova:ipc:register`, `nova:ipc:unregister`, `nova:ipc:invoke`, `nova:ipc:reply`, `nova:ipc:broadcast:subscribe`, `nova:ipc:broadcast`. Facades: `nova.ipc.provide(endpoint, handler)`, `nova.ipc.call(targetAppId, endpoint, data)`, `nova.ipc.broadcast(action, data)`, `nova.ipc.onBroadcast(action, cb)`.
- **Extra gates:** endpoints must match `^(?:service|provider):[a-z0-9][a-z0-9._-]{0,127}$` **and** be declared in your manifest's `ipc.exports`; broadcast receive actions must be declared in `manifest.ipc.receives`; the **target app must also hold `apps:communicate`** and have the endpoint live-registered.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  // manifest: "ipc": { "exports": ["service:notes"] }
  await nova.ipc.provide('service:notes', async (data) => {
    return { ok: true, note: data.note };
  });
  ```
- **What the user sees:** standard dialog — "Communicate with other apps" · reason · Risk · HIGH · apps.
- **On denial:** app runs; all six channels reject with `PERMISSION_DENIED` 'apps:communicate permission required'; undeclared endpoints give `PERMISSION_DENIED` 'Endpoint is not declared in manifest.ipc.exports' / 'Broadcast action must be declared in manifest.ipc.receives'.
- **Limits tied to this permission:** **20 calls per 60 s** per `(appId:type)` key for invoke and broadcast ('Max 20 app IPC calls per minute', 'Max 20 app broadcasts per minute'); payloads clamped to the ledger `ipcPayloadBytes` budget (**256 KB** default; legacy 64 KB); call timeout **25 s** ('Target app did not respond before the IPC timeout'); reply error strings truncated to 500 chars.
- **Overlap guidance:** none — this is the only cross-app channel; `nova:share` (user-mediated) needs no grant.
