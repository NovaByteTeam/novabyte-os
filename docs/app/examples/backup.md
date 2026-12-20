# 17. Data export / backup / restore — portable envelopes

**Goal.** Move your app's key/value namespace (Example 2 store) between installs and versions.

**Permissions.** `data:export` (Low) for export/import subsets; `data:backup` (Low) for full snapshots.

## Code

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
