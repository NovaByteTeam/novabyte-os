# 7. Background execution — Tier 1 wakes and Tier 2 stay-alive

**Goal.** Do periodic work while closed (Tier 1), or keep a live process after the window closes (Tier 2).

**Permissions.** Tier 1 `system:background` (Medium). Tier 2 `system:background:live` (High). Tier 3 `system:autostart` (High, boot-list + grant, no runtime API).

## Tier 1 — scheduled wake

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

## Tier 2 — stay alive after close

Holding the grant is not enough; the app opts in **per session**:

```js
// Requires system:background:live
const { enabled } = await window.novaOS.background.stayAlive();   // → {enabled:true}
await window.novaOS.background.stayAlive(false);                    // opt back out
// v1: window.nova.stayAliveInBackground / (false)
```

Once opted in, closing the window reparents the webview into a hidden host container with all live state (sockets, subscriptions) intact, for the OS-page lifetime — no time limit.

## What the user sees

- Tier 1: no visible window while the background task runs.
- Tier 2: a one-time toast, then a **pinned, non-dismissible notification with a Terminate button** — and a Terminate action so the user can stop it. Reopening from the launcher reattaches the same process and clears the pin; closing again re-backgrounds without a second `stayAlive` call.

## Failure modes

| Cause | Error |
|---|---|
| `stayAlive` without `system:background:live` | `PERMISSION_DENIED`  |
| Ineligible wake (disabled app, revoked grant, unknown id) | honest `false` from the scheduler — nothing reaches your app  |

---
