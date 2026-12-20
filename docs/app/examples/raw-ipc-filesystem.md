# 33. Raw IPC catalog — filesystem, media, and pickers

**Goal.** Demonstrate raw filesystem operations and user-selected file dialogs.

**Permissions.** App-private paths need no grant. Shared files need `fs:access` or the matching media grant; watching uses `fs:watch`; read/write pickers are user-mediated and need no manifest permission.

```js
async function raw(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await raw('nova:fs:write', { path: '/data/notes.txt', content: 'hello' });
await raw('nova:fs:read', { path: '/data/notes.txt' });
await raw('nova:fs:list', { path: '/data/' });
await raw('nova:fs:stat', { path: '/data/notes.txt' });
await raw('nova:fs:mkdir', { path: '/data/', name: 'archive' });
await raw('nova:fs:rename', { path: '/data/notes.txt', name: 'draft.txt' });
await raw('nova:fs:move', { path: '/data/draft.txt', destPath: '/data/archive/' });
await raw('nova:fs:delete', { path: '/data/archive/draft.txt', permanent: false });

const watcher = await raw('nova:fs:watch', { path: '/data/' });
if (watcher?.watcherId) {
  await raw('nova:fs:unwatch', { watcherId: watcher.watcherId });
}

await raw('nova:media:query', { type: 'all', offset: 0, limit: 100 });

await raw('nova:files:open', { accept: ['.txt', 'text/plain'] });
await raw('nova:files:save', {
  title: 'Save notes',
  filename: 'notes.txt',
  mimeType: 'text/plain',
  content: 'Exported notes'
});
await raw('nova:sysdialog:open', {
  title: 'Open a document',
  accept: ['.txt', 'text/plain'],
  multiple: false
});
await raw('nova:sysdialog:save', {
  title: 'Save document',
  suggestedName: 'notes.txt',
  accept: ['text/plain', '.txt'],
  content: 'Notes'
});

// Raw channel inventory covered: nova:fs:read, nova:fs:write,
// nova:fs:delete, nova:fs:list, nova:fs:mkdir, nova:fs:stat,
// nova:fs:rename, nova:fs:move, nova:fs:watch, nova:fs:unwatch,
// nova:media:query, nova:files:open, nova:files:save,
// nova:sysdialog:open, nova:sysdialog:save.
// Host pushed update: nova:fs:changed.
```

The legacy `nova:dialog:*` and `nova:vfs:*` channels are intentionally omitted for new apps. Use `nova:sysdialog:*` and `nova:fs:*`.

## Failure modes

| Cause | Error |
|---|---|
| Missing/invalid path or name | `NOT_FOUND`, `INVALID_ARGS`, `INVALID_OPERATION` |
| Shared access denied | `PERMISSION_DENIED` |
| Shared-file destructive confirmation unavailable | `UNAVAILABLE` |
| Files picker limit | `FILE_TOO_LARGE`, `PICKER_ERROR`, `LIMIT_REACHED`, `DIALOG_ERROR` |
| Too many watchers | `RATE_LIMITED: Max 8 watchers per app` |

---
