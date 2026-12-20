# 34. Raw IPC catalog — storage, data, settings, clipboard, secrets, and appearance

**Goal.** Exercise per-app storage, portable data, public settings, the clipboard, secrets, appearance, badge, and locale through raw IPC.

**Permissions.** `data:export`, `data:backup`, `system:info`, `system:settings`, clipboard permissions, `secrets:store`, `system:badge`, and no grant for appearance/locale.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:storage:set', { key: 'greeting', value: 'hello' });
await ipc('nova:storage:get', { key: 'greeting' });
await ipc('nova:storage:keys', {});
await ipc('nova:storage:usage', {});
await ipc('nova:storage:delete', { key: 'greeting' });
await ipc('nova:storage:clear', {});

const exported = await ipc('nova:data:export', { keys: ['greeting'] });
if (exported?.envelope) {
  await ipc('nova:data:import', { envelope: exported.envelope });
}
const backedUp = await ipc('nova:data:backup', {});
if (backedUp?.envelope) {
  await ipc('nova:data:restore', {
    envelope: backedUp.envelope,
    clearFirst: false
  });
}

await ipc('nova:settings:get', { key: 'timezone' });
await ipc('nova:settings:set', { key: 'clockFormat', value: '24h' });
await ipc('nova:clipboard:read', {});
await ipc('nova:clipboard:write', { text: 'copied' });

await ipc('nova:secrets:set', { key: 'api-token', value: 'demo-secret' });
await ipc('nova:secrets:get', { key: 'api-token' });
await ipc('nova:secrets:keys', {});
await ipc('nova:secrets:delete', { key: 'api-token' });

await ipc('nova:appearance:get', {});
await ipc('nova:appearance:set', {
  appearance: { theme: 'nord', accentColor: '#5e81ac', reduceMotion: true }
});
await ipc('nova:appearance:subscribe', {});
await ipc('nova:appearance:unsubscribe', {});

await ipc('nova:locale:get', {});
await ipc('nova:badge:set', { count: 3 });
await ipc('nova:badge:set', { text: 'NEW' });
await ipc('nova:badge:clear', {});
await ipc('nova:wallpaper:set', {
  key: 'wallpaperId',
  value: 'stock-teal'
});
await ipc('nova:wallpaper:set', {
  key: 'customWallpaper',
  value: dataUrl
});
await ipc('nova:request-permission', {
  permission: 'clipboard:read',
  reason: 'Read text when you choose Paste',
  permanent: true
});
await ipc('nova:permission-rate-limited', { permission: 'clipboard:read' });

// Raw channel inventory covered: nova:storage:get,set,delete,clear,keys,usage;
// nova:data:export,import,backup,restore; nova:settings:get,set;
// nova:clipboard:read,write; nova:secrets:set,get,delete,keys;
// nova:appearance:get,set,subscribe,unsubscribe;
// nova:locale:get; nova:badge:set,clear; nova:wallpaper:set;
// nova:request-permission,nova:permission-rate-limited.
// Pushed appearance update: nova:appearance:changed:event.
```

For import/restore, pass the actual checksummed `DataEnvelope` returned by export/backup; foreign envelopes and checksum mismatches fail closed.

## Failure modes

| Cause | Error |
|---|---|
| Bad storage key or JSON value | `INVALID_ARGS: Invalid storage key` / JSON serialization error |
| Storage quota | `STORAGE_FULL` |
| Settings key denied or unwritable | `PERMISSION_DENIED` |
| Clipboard write unavailable | `CLIPBOARD_UNAVAILABLE` |
| Secret value/key invalid | `INVALID_ARGS`; 65th new secret → `RATE_LIMITED: Max 64 secrets per app` |
| Badge or appearance limit | `RATE_LIMITED` |

---
