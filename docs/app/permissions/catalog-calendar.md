# calendar (3)

## `calendar:read` — Risk: medium — Category: calendar
- **User-visible label:** "Read calendar"
- **What it unlocks:** `nova:calendar:read` — facades `nova.calendar.list` / `novaOS.calendar.list`. Returns **all** events from the shared host store (`calendar_events_v2`) — there is no per-app scoping (Android-style shared provider).
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const events = await nova.calendar.list();
  ```
- **What the user sees:** standard dialog — "Read calendar" · reason · Risk · MEDIUM · calendar.
- **On denial:** app runs; `nova:calendar:read` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** read-only view of the shared calendar; write/delete are separate grants.

## `calendar:write` — Risk: high — Category: calendar
- **User-visible label:** "Edit calendar"
- **What it unlocks:** `nova:calendar:write` — facades `nova.calendar.save(event)` / `novaOS.calendar.save(event)`; upsert by id; saves emit `calendar:updated`.
- **Extra gates:** sanitizer requires a non-empty `title` and a `date` matching `/^\d{4}-\d{2}-\d{2}$/`; `color` must be one of 8 frozen colors; else `INVALID_EVENT` 'Event must have a title and a YYYY-MM-DD date'.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await nova.calendar.save({
    id: 'evt_1', title: 'Ship 1.2.0', date: '2026-12-01'
  });
  ```
- **What the user sees:** standard dialog — "Edit calendar" · reason · Risk · HIGH · calendar.
- **On denial:** app runs; `nova:calendar:write` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** upsert only — removal needs `calendar:delete`.

## `calendar:delete` — Risk: high — Category: calendar
- **User-visible label:** "Delete calendar events"
- **What it unlocks:** `nova:calendar:delete` — facades `nova.calendar.remove(id)` / `novaOS.calendar.remove(id)` (returns a boolean `removed`).
- **Extra gates:** id must be a non-empty string, else `INVALID_ID` 'id must be a non-empty string'.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const removed = await nova.calendar.remove('evt_1');
  ```
- **What the user sees:** standard dialog — "Delete calendar events" · reason · Risk · HIGH · calendar.
- **On denial:** app runs; `nova:calendar:delete` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** the destructive member of the calendar trio; request it only if your UI actually deletes events.
