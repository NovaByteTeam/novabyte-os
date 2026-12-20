# 36. Raw IPC catalog — registry, calendar, contacts, mail, and admin

**Goal.** Show raw IPC calls for registry, shared providers, mail, and dual-gated admin operations.

**Permissions.** `registry.read`/`registry.write`/`registry.system`, `calendar:*`, `contacts:*`, mail permissions, and the matching `admin:*` permission plus machine admin mode.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:reg:get', { path: 'HKNA/com.example.app/theme' });
await ipc('nova:reg:list', { path: 'HKNA/com.example.app' });
await ipc('nova:reg:set', {
  path: 'HKNA/com.example.app/theme',
  value: 'dark',
  type: 'REG_SZ'
});
await ipc('nova:reg:delete', { path: 'HKNA/com.example.app/theme', recursive: false });
await ipc('nova:reg:export', { path: 'HKNA/com.example.app' });
await ipc('nova:reg:import', {
  path: 'HKNA/com.example.app',
  data: { theme: 'dark' }
});

await ipc('nova:calendar:read', {});
await ipc('nova:calendar:write', {
  event: {
    title: 'Standup',
    date: '2026-07-20',
    timeStart: '09:00',
    timeEnd: '09:30',
    color: '#58a6ff'
  }
});
await ipc('nova:calendar:delete', { id: 'event-id' });

await ipc('nova:contacts:read', {});
await ipc('nova:contacts:write', {
  contact: { name: 'Jane Doe', email: 'jane@example.com' }
});
await ipc('nova:contacts:delete', { id: 'contact-id' });

await ipc('nova:mail:session', { action: 'restore' });
await ipc('nova:mail:read', { action: 'account' });
await ipc('nova:mail:read', { action: 'folders' });
await ipc('nova:mail:read', { action: 'messages', folder: 'INBOX', page: 1, limit: 20 });
await ipc('nova:mail:read', { action: 'message', uid: '123', folder: 'INBOX' });
await ipc('nova:mail:read', { action: 'search', query: 'invoice', folder: 'INBOX' });
await ipc('nova:mail:write', { action: 'preview', html: '<p>Hello</p>' });
await ipc('nova:mail:write', { action: 'batch', op: 'read', uids: ['123'], folder: 'INBOX' });
await ipc('nova:mail:send', {
  to: 'someone@example.com',
  subject: 'Hello',
  text: 'Hi',
  smtpHost: 'smtp.example.com',
  smtpPort: 587
});
await ipc('nova:mail:delete', { uids: ['123'], folder: 'INBOX' });

await ipc('nova:admin:audit', { limit: 50, offset: 0 });
await ipc('nova:admin:system', { action: 'get' });
await ipc('nova:admin:users', { action: 'list' });
await ipc('nova:admin:apps', {});

// Raw channel inventory covered:
// nova:reg:get,list,set,delete,export,import;
// nova:calendar:read,write,delete;
// nova:contacts:read,write,delete;
// nova:mail:session,read,write,send,delete;
// nova:admin:audit,system,users,apps.
// Registry/provider pushes: nova:reg:changed, calendar:updated,
// contacts:updated, and mail:new/mail:updated via nova:events:event.
```

## Failure modes

| Cause | Error |
|---|---|
| Registry scope/permission denied | `PERMISSION_DENIED`, `SUBTREE_NOT_EMPTY`, `QUOTA_EXCEEDED`, `NOT_FOUND` |
| Invalid calendar/contact | `INVALID_EVENT`, `INVALID_CONTACT`, `INVALID_ID` |
| Mail account absent | `UNAVAILABLE: No email account connected — open the Email app and connect an account first` |
| Missing mail fields | `INVALID_ARGS` |
| Admin mode/grant/session | `PERMISSION_DENIED`, `UNAVAILABLE`, `NOT_FOUND` |

---
