# 35. Raw IPC catalog — notifications, alarms, push, share, and background

**Goal.** Cover the raw notification, alarm, push, inbound-share, and background channels.

**Permissions.** `device:notifications`, `system:schedule`, `push:receive`, `system:share-target`, `system:background`, and `system:background:live`.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:notifications:createChannel', {
  id: 'messages',
  name: 'Messages',
  importance: 'high',
  description: 'Direct messages'
});
await ipc('nova:notifications:post', {
  channelId: 'messages',
  tag: 'chat-1',
  title: 'Ada',
  body: 'Lunch at 1?',
  actions: [{ id: 'reply', label: 'Reply' }]
});
await ipc('nova:notifications:show', {
  title: 'Saved',
  body: 'Your note is ready.',
  type: 'success'
});
await ipc('nova:notifications:consumeActions', {});
await ipc('nova:notifications:cancel', { id: 'chat-1' });
await ipc('nova:notifications:cancelAll', {});
await ipc('nova:notifications:clear', {});

await ipc('nova:alarms:create', { name: 'digest', periodMinutes: 30 });
await ipc('nova:alarms:getAll', {});
await ipc('nova:alarms:clear', { name: 'digest' });

await ipc('nova:push:register', {});
await ipc('nova:push:unregister', {});

await ipc('nova:share', {
  title: 'NovaByte note',
  text: 'Shared text',
  url: 'https://example.com'
});

await ipc('nova:background:wake-done', {});
await ipc('nova:background:stay-alive', { enabled: true });

// Host-pushed/inbound channels:
// nova:notifications action taps are pulled with nova:notifications:consumeActions
// nova:alarms:... are followed by listeners receiving nova:background:alarm
// nova:push:register delivers nova:push:message
// nova:share delivers nova:share:inbound
// nova:background:stay-alive is paired with nova:background:wake
// Raw channel inventory covered: nova:notifications:show,post,
// createChannel,cancel,cancelAll,clear,consumeActions;
// nova:alarms:create,clear,getAll;
// nova:push:register,unregister;
// nova:share; nova:background:wake-done,stay-alive.
```

Register queued-event listeners synchronously before awaiting startup setup. The host flushes alarm, share, push, and wake pushes after ready.

## Failure modes

| Channel | Typical errors |
|---|---|
| Notifications | `PERMISSION_DENIED`, `INVALID_ARGS`, `LIMIT_REACHED`, `RATE_LIMITED`, `UNAVAILABLE` |
| Alarms | `PERMISSION_DENIED`, `INVALID_ARGS`, `RATE_LIMITED: Max 32 alarms per app` |
| Push/share | `PERMISSION_DENIED`, `INVALID_ARGS`, `PAYLOAD_TOO_LARGE`, `UNAVAILABLE` |
| Background | `PERMISSION_DENIED`, `UNAVAILABLE` |

---
