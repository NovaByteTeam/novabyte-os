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
- **Alarms never wake a closed app.** Periodic alarms skip missed cycles while
  closed; one-shot alarms can be queued and delivered after the next
  `nova:ready`. Alarms schedule *moments*; the background scheduler runs
  *code* — if you need work while closed, see Example 7.

## What the user sees

Nothing — alarm delivery is an in-app push (`nova:background:alarm`), not a notification. Post via Example 4 if the user should see something.

---
