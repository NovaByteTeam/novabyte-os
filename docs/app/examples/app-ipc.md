# 9. App-to-app IPC — providers, callers, broadcasts

**Goal.** Two of your apps (or cooperating third-party apps) exchange data through host-brokered endpoints and broadcasts.

**Permissions.** `apps:communicate` (High) on **both** sides. Declare endpoints and broadcast actions in the manifest before use.

## Provider — `com.example.contacts`

```json
{
  "id": "com.example.contacts",
  "permissions": ["apps:communicate"],
  "ipc": {
    "exports": ["provider:com.example.contacts.lookup"],
    "receives": ["com.example.notes.changed"]
  }
}
```

```js
const stop = await window.nova.ipc.provide(
  'provider:com.example.contacts.lookup',
  async ({ endpoint, sourceAppId, data }) => {
    if (data?.query !== 'Ada') return null;
    return { id: 'contact-1', name: 'Ada' };
  }
);
// stop unregisters.
```

## Caller — any other app holding `apps:communicate`

```js
const response = await window.nova.ipc.call(
  'com.example.contacts',
  'provider:com.example.contacts.lookup',
  { query: 'Ada' }
);
console.log(response.result);   // provider's return value, spread onto the response
```

## Broadcast

```js
const off = await window.nova.ipc.onBroadcast(
  'com.example.notes.changed',
  ({ sourceAppId, data }) => refreshNote(data.noteId)
);
await window.nova.ipc.broadcast('com.example.notes.changed', { noteId: 'note-1' });
// → { delivered: <count of matching live subscribers> }
```

## Rules

- Endpoint names use `service:` or `provider:` followed by lowercase letters, digits, dots, underscores, or hyphens; actions use lowercase letters, digits, dots, underscores, colons, or hyphens.
- Requests time out after **25 seconds**.
- Payloads are limited to the configured IPC payload budget (256 KB by default).
- Rate limit: **20 calls per minute** per app for invokes and broadcasts separately.
- The provider app must be running and have registered the endpoint.
- Sandbox closure cancels in-flight calls: `'An app sandbox closed before the IPC request completed'`.

## What the user sees

Nothing — this is app-to-app plumbing. Treat request and response data as untrusted on both sides; providers return only the minimum needed.

## Failure modes

| Cause | Error |
|---|---|
| Either side lacks the grant | `PERMISSION_DENIED: apps:communicate permission required` |
| Endpoint not in provider's `manifest.ipc.exports` | `NOT_FOUND: Target app does not export this endpoint`  |
| Provider installed but not running | `UNAVAILABLE: Target endpoint is not running`  |
| 21st call in a minute | `RATE_LIMITED: Max 20 app IPC calls per minute` |
| 21st broadcast in a minute | `RATE_LIMITED: Max 20 app broadcasts per minute`  |
| Payload over budget | `PAYLOAD_TOO_LARGE: IPC payload exceeds the 256 KB limit` |
| Provider never replies | `REMOTE_ERROR: Target app did not respond before the IPC timeout` |
| Registering an undeclared endpoint | `PERMISSION_DENIED: Endpoint is not declared in manifest.ipc.exports` |

---
