# 6. Named alarms — scheduled moments

**Goal.** Schedule one future moment or a recurring period for delivery while the app is live.

**Permissions.** `system:schedule` (System / Medium).

## Code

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

## Rules that bite

- **15-minute floor** on `periodMinutes`.
- Exactly one of `when` (future epoch ms, ≤ 1 year out) or `periodMinutes` — `INVALID_ARGS` quoting the violated constraint.
- Names: 1–64 chars, `/^[\w.:\-]+$/`; re-creating a name replaces it (no budget burn); **max 32 alarms** → `RATE_LIMITED: Max 32 alarms per app`.
- **A closed app is woken, not kept alive.** When an alarm fires and no window
  of the app can take it, the OS asks the background scheduler to wake the app
  (this needs `system:background`, see Example 7) so `onAlarm` runs on the way
  up; the fire is also queued and delivered after the next `nova:ready`
  either way. Periodic alarms skip missed cycles while closed and deliver at
  most one fire on the way up. Alarms schedule *moments*; they do not keep
  your app running.

## What the user sees

While your app is open, nothing beyond your own UI — alarm delivery is an
in-app push (`nova:background:alarm`), and you post via Example 4 if the user
should see something. When a **one-shot** alarm fires and your app is closed,
the OS itself posts a notification (`Alarm: <name>`, attributed to your app,
clicking it opens the app) so a reminder is never silently lost; periodic
alarms never produce one. The text is the OS's own plus the alarm's name.

---
