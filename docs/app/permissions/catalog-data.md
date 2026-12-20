# data (3)

## `data:export` — Risk: low — Category: data
- **User-visible label:** "Export this app’s data"
- **What it unlocks:** `nova:data:export` and `nova:data:import` — facades `nova.data.export(options)` / `nova.data.import(envelope)` and `novaOS.data.export/import`. Envelope `{novaDataEnvelope:1, format:1, kind:'export', appId, capturedAt, storage, counts, checksum}` with a sha256 checksum over key-sorted storage. Strictly **caller-scoped**: restore/import refuse any envelope whose `appId` is not the caller's (`POLICY_BLOCKED` 'envelope belongs to a different app — envelopes only restore into their own app').
- **Extra gates:** export requires `keys:string[]` or `prefix:string` (else `INVALID_ARGS`); import is **merge-only** — it never deletes keys it doesn't contain.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:**
  ```js
  const { envelope } = await nova.data.export({ keys: ['settings', 'notes'] });
  // later, possibly on a new install of the SAME app:
  await nova.data.import(envelope);
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Export this app’s data" with the standard anatomy.
- **On denial:** the app runs; export and import reject with `PERMISSION_DENIED`. Invalid or tampered envelopes reject with `INVALID_ARGS`.
- **Limits tied to this permission:** `keys` limited to **1000 entries per export** ('keys is limited to 1000 entries per export').
- **Overlap guidance:** vs `data:backup` — export/import is partial and merge-only; backup/restore is the full-namespace snapshot with optional wipe. Same blast radius (own data only).

## `data:backup` — Risk: low — Category: data
- **User-visible label:** "Back up and restore this app’s data"
- **What it unlocks:** `nova:data:backup` and `nova:data:restore` — facades `nova.data.backup` / `nova.data.restore(envelope, options)` and `novaOS.data.backup/restore`. Full snapshot into a `kind:'backup'` checksummed envelope; `clearFirst: true` wipes the app's own namespace before restoring; per-key failures are reported in `failedKeys` instead of failing the call.
- **Extra gates:** envelope kind must be `backup`; same appId pinning and checksum validation as export.
- **How to request:** manifest declaration is auto-granted at launch; runtime request shows the standard dialog.
- **Working example:**
  ```js
  const { envelope: snapshot } = await nova.data.backup();
  await nova.data.restore(snapshot, { clearFirst: true });
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Back up and restore this app’s data" with the standard anatomy.
- **On denial:** app runs; both channels reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** restored values are subject to the per-value **5 MiB (5,242,880 bytes)** cap (`failedKeys` entries carry the byte-limit reason).
- **Overlap guidance:** see `data:export`.

## `secrets:store` — Risk: medium — Category: data
- **User-visible label:** "Securely store passwords and tokens"
- **What it unlocks:** the encrypted per-app credential store — `nova:secrets:set`, `nova:secrets:get` (returns plaintext), `nova:secrets:delete`, `nova:secrets:keys` (key names only). Facade `novaOS.secrets.{set, get, delete, keys}`. AES-256-GCM at rest with a 32-byte master key; **never** included in backup/export envelopes; Settings shows counts only, never values.
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await novaOS.secrets.set('api_key', 's3cr3t-token');
  const key  = await novaOS.secrets.get('api_key');   // plaintext | null
  const keys = await novaOS.secrets.keys();         // sorted names
  ```
- **What the user sees:** standard dialog — "Securely store passwords and tokens" · reason · Risk · MEDIUM · data.
- **On denial:** app runs; all four channels reject with `PERMISSION_DENIED`. Budget violations give `INVALID_ARGS` (key/value shape) or `RATE_LIMITED` 'Max 64'.
- **Limits tied to this permission:** **64 secrets per app** (65th → `RATE_LIMITED` 'Max 64'; replacement at cap allowed); **8 KB per value** (UTF-8 bytes); **128-char keys**; invalid keys (empty, untrimmed, control chars) rejected with `INVALID_ARGS`.
- **Overlap guidance:** none — this is the only sanctioned secret storage; don't roll your own in `nova:storage`.
