# 30. Root-tier host execution

**Goal.** Run an explicitly approved privileged command from an exceptional host-page entry.

**Permissions.** `system:root` (Critical, required, never optional) plus `unrestrictedEntry`, Developer Mode, Root Access, explicit consent, and device/supporting `sudo` setup.

## Manifest

```json
{
  "id": "com.example.admin-tool",
  "name": "Admin Tool",
  "version": "1.0.0",
  "entry": "index.html",
  "permissions": ["system:root"],
  "unrestrictedEntry": "host.js"
}
```

## Host entry code

```js
const session = await window.NovaRoot.requestSession({
  reason: 'Check system identity'
});

if (!session.granted) {
  console.warn('Root operation not approved:', session.reason);
} else {
  const result = await window.NovaRoot.run({
    argv: ['id', '-u'],
    timeoutMs: 30000,
    maxBuffer: 4 * 1024 * 1024
  });
  console.log(result.code, atob(result.stdoutB64));
}

await window.NovaRoot.endSession();
```

`NovaRoot` is host-page-only; it is not exposed in the ordinary sandbox bridge. `run()` executes separate `argv` strings with no shell parsing. Commands default to a 30-second timeout and 4 MiB output limit. Convenience methods include `rm`, `cp`, `mkdirp`, `writeFile`, and `readFile`.

## What the user sees

A critical root warning and acknowledgement. A confirmation is cached for at most 15 minutes, but authorization checks still run for each root operation.

## Failure modes

| Cause | Error |
|---|---|
| Root mode/Developer Mode/grant denied | `NOVA_ROOT_DENIED` or `{ granted:false, reason }` |
| Passwordless sudo is not configured | `NOVA_SUDO_SETUP` |
| No sudo executable | `NOVA_SUDO_UNAVAILABLE` |
| Non-zero command exit | numeric exit code; `error.stdout` and `error.stderr` contain output |
| Timeout or malformed argv | process timeout/spawn error or `INVALID_ARGS`-style process rejection |

Root-tier code is exceptional and not a sandbox; prefer ordinary APIs and narrow permissions.

---
