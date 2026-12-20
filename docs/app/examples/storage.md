# 2. Storing data — key-value storage with quotas

**Goal.** Persist small structured state per app, watch the quota, and handle the two `STORAGE_FULL` cases.

**Permissions.** None. Storage is always scoped to your app.

## Code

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

## Quota behavior

- **Storage budget: 256 MiB per app by default.** The OS may configure it.
- **Per-value cap: 5 MiB (5,242,880 bytes)** — a larger value rejects with `STORAGE_FULL`.
- Storage quota failures reject with `STORAGE_FULL`; handle the error rather
  than assuming a write succeeded.

## What the user sees

Storage is silent. Users can review app storage usage in Settings.

## Failure modes

| Cause | Error |
|---|---|
| Key outside `/^[\w\-. ]+$/` (e.g. `'a/b'`) | `INVALID_ARGS: Invalid storage key`  |
| Value with cycles / non-JSON | `INVALID_ARGS: Value is not JSON-serializable: ${e.message}` |
| Single value > 5 MiB | `STORAGE_FULL: Value exceeds 5242880 byte limit` |
| Namespace > 256 MiB (or user > 2 GiB) | `STORAGE_FULL: Storage quota exceeded` / `Account storage quota exceeded` |

A storage service failure makes `get` reject with `STORAGE_READ_FAILED`, so catch it separately from the `null` you get for a missing key. Don't treat a rejected read as "empty" and write defaults over the top of data that may still be there.

For anything bigger than key/value or for file-shaped data, use Example 3 or Example 17.

---
