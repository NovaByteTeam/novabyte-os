# 13. Registry — typed app configuration

**Goal.** Store typed, user-inspectable configuration in the OS registry and react to changes.

**Permissions.** `registry.read` (Low) for get/stat/list/export/watch; `registry.write` (Medium) for set/remove/import.

## Code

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

## Hive rules and quotas

- Writable with plain `registry.write`: your `HKNA/<appId>/**` subtree and your default `HKNU/software/<appId>/` slice. `HKNU` elsewhere needs `registry.system` (Critical); `HKNS` is system-apps-only; `HKNS/security` needs `registry.system` even to read; `HKND` needs Developer Mode.
- A manifest `registryScopes: { write: ['HKNU/software/com.example.notes'] }` unlocks the selected HKNU prefix; declaring the field **replaces** the default scope (even an empty object opts out). No prefix-count cap is documented.
- `HKCU` is an alias for `HKNU`; a bare key path addresses the key's `(default)` value.
- Engine quotas: path depth 16, name length 64, **value size 256 KB**  → `QUOTA_EXCEEDED`.
- Writes are audited with your app id as actor.

## What the user sees

Nothing directly; NovaReg (Developer Mode) shows your `HKNA`/`HKNU/software` subtrees with friendly names.

## Failure modes

`PERMISSION_DENIED` for a missing permission or out-of-scope path; `INVALID_ARGS` (malformed path, e.g. `BOGUS/x` or trailing slash); `SUBTREE_NOT_EMPTY` (deleting a non-empty key without `recursive: true`); `QUOTA_EXCEEDED` (oversized value); `NOT_FOUND`; per-key ACL denials surface as `PERMISSION_DENIED: key ACL denies read|write`.

---
