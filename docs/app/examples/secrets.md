# 11. Secrets — small encrypted credentials

**Goal.** Store API tokens/passwords encrypted at rest, isolated per app.

**Permissions.** `secrets:store` (Data / Medium).

## Code

```js
const sec = window.novaOS.secrets;

await sec.set('api-token', 'dN0tARealToken');        // → undefined
const token = await sec.get('api-token');             // plaintext | null
const labels = await sec.keys();                    // your key names, sorted
await sec.delete('api-token');
```

Secrets are encrypted at rest and isolated per app.

## Rules

- Budgets: **64 secrets per app, 8 KB (8192 bytes) per value, and 128-character keys**.
- **Secrets are excluded from data export/backup envelopes** — a backup can never carry credentials (Example 17). Encrypt it yourself if you truly need it portable.
- Secrets cannot be read by other apps. Invalid stored data is handled as a missing value.
- If the master key can't persist (locked-down FS), `set` still works for the session: the raw `nova:secrets:set` response reports `{ success: true, persisted: false }`. The v2 facade resolves `undefined`, so use the raw channel if the persistence result matters.

## Failure modes

| Cause | Error |
|---|---|
| 65th secret | `RATE_LIMITED` — message contains `Max 64`  |
| Value > 8192 UTF-8 bytes | `INVALID_ARGS` — message contains `8192 bytes`  |
| Key empty / 129 chars / untrimmed / control chars | `INVALID_ARGS`  |
| No grant | `PERMISSION_DENIED: secrets:store permission required`  |

By default, secrets are deleted on uninstall. An app may retain them by
declaring `stores.secrets.onUninstall: "keep"`; retained secrets remain scoped
to the signing owner and are not inherited by a differently signed install.
See [`guide.md`](../guide.md) §10.

---
