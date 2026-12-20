# 39. Compatibility and internal IPC — legacy routes and provider replies

**Goal.** Maintain existing applications that still use retained legacy routes, and show the provider-side reply channel used internally by the app IPC bridge.

**Permissions.** Legacy dialog/picker channels are user-mediated. `vfs:*` aliases resolve to modern filesystem handlers and retain the corresponding filesystem/media gates. `nova:system:info` requires `system:info`. `nova:ipc:reply` is internal and requires the active app IPC request context.

```js
async function tryIpc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

// Deprecated compatibility routes; use nova:sysdialog:* for new apps.
await tryIpc('nova:dialog:open', { accept: ['.txt', 'text/plain'] });
await tryIpc('nova:dialog:save', {
  suggestedName: 'notes.txt',
  content: 'Legacy compatibility export',
  mimeType: 'text/plain'
});

// Deprecated VFS aliases; use nova:fs:* for new apps.
await tryIpc('nova:vfs:read', { path: '/data/notes.txt' });
await tryIpc('nova:vfs:write', { path: '/data/notes.txt', content: 'hello' });
await tryIpc('nova:vfs:delete', { path: '/data/notes.txt' });
await tryIpc('nova:vfs:list', { path: '/data/' });
await tryIpc('nova:vfs:mkdir', { path: '/data/', name: 'legacy' });
await tryIpc('nova:vfs:stat', { path: '/data/notes.txt' });
await tryIpc('nova:vfs:rename', { path: '/data/notes.txt', name: 'draft.txt' });
await tryIpc('nova:vfs:move', { path: '/data/draft.txt', destPath: '/data/legacy/' });
await tryIpc('nova:vfs:metadata', { path: '/data/notes.txt' });
await tryIpc('nova:vfs:metedata', { path: '/data/notes.txt' });

// Retained, but deprecated for new apps. novaOS.ready.get() is the modern
// startup snapshot; it is not a full replacement for the uptime field.
await tryIpc('nova:system:info', {});

// Internal provider bridge reply. Ordinary apps should use nova.ipc.provide:
// the bridge supplies callId and dispatches this reply itself. The shape is
// shown here only for compatibility debugging.
await tryIpc('nova:ipc:reply', {
  callId: 'host-provided-call-id',
  result: { ok: true }
});

// Raw compatibility/internal inventory covered:
// nova:dialog:open,nova:dialog:save;
// nova:vfs:read,write,delete,list,mkdir,stat,rename,move,metadata,metedata;
// nova:system:info; nova:ipc:reply.
// Other unprefixed vfs:* aliases are legacy compatibility names and are
// resolved by the host to the modern nova:fs:* handler.
```

Do not use the legacy routes in new code. `nova:dialog:*` is retained only for compatibility, `nova:vfs:*` aliases map to `nova:fs:*`, and `nova:system:info` is not the modern ready snapshot.

## Failure modes

| Channel | Typical errors |
|---|---|
| Legacy dialogs | `INVALID_ARGS`, `PERMISSION_DENIED`, `PICKER_ERROR`, `WRITE_ERROR`, `UNAVAILABLE` |
| Legacy VFS | Same modern `nova:fs:*` errors: `NOT_FOUND`, `PERMISSION_DENIED`, `INVALID_ARGS`, `PROTECTED_LOCATION` |
| System info | `PERMISSION_DENIED: system:info permission required` |
| IPC reply | `NOT_FOUND: IPC request is no longer active`; ordinary caller use is unsupported |

---
