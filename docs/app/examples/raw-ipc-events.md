# 38. Raw IPC catalog — events, app IPC, overlays, nested webviews, and context

**Goal.** Subscribe to OS/app events and use raw app IPC, overlay, context-menu, and nested-webview channels.

**Permissions.** `apps:communicate`, `system:events` and domain grants for sensitive events, `sandbox:nested-webview`, and the matching nested-webview/network/device gates.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:events:subscribe', { event: 'system:themeChanged' });
await ipc('nova:events:unsubscribe', { event: 'system:themeChanged' });

await ipc('nova:ipc:register', { endpoint: 'service:notes.status' });
await ipc('nova:ipc:invoke', {
  targetAppId: 'com.example.notes',
  endpoint: 'service:notes.status',
  data: { includeCount: true }
});
await ipc('nova:ipc:broadcast:subscribe', { action: 'com.example.notes.changed' });
await ipc('nova:ipc:broadcast', {
  action: 'com.example.notes.changed',
  data: { noteId: 'note-1' }
});
await ipc('nova:ipc:broadcast:unsubscribe', { action: 'com.example.notes.changed' });
await ipc('nova:ipc:unregister', { endpoint: 'service:notes.status' });

await ipc('nova:context-menu:show', {
  x: 200,
  y: 160,
  items: [{ label: 'Open', icon: 'folder' }, { label: 'Delete', icon: 'x', danger: true }]
});
await ipc('nova:context-menu:hide', {});

await ipc('nova:overlay:show', {
  html: '<button data-nova-action=\"save\">Save</button>',
  css: 'button { min-width: 120px; }',
  bounds: { left: 100, top: 100, width: 320, height: 180 }
});
await ipc('nova:overlay:hide', {});

await ipc('nova:nested-webview', {
  action: 'create',
  id: 'nvw_example',
  attributes: { src: 'https://example.com' }
});
await ipc('nova:nested-webview', {
  action: 'destroy',
  id: 'nvw_example'
});

// Raw channel inventory covered:
// nova:events:subscribe,unsubscribe;
// nova:ipc:register,unregister,invoke,broadcast:subscribe,
// broadcast,broadcast:unsubscribe;
// nova:context-menu:show,hide;
// nova:overlay:show,hide;
// nova:nested-webview.
// Provider/internal and pushed channels:
// nova:ipc:reply, nova:ipc:request, nova:ipc:broadcast,
// nova:events:event, nova:overlay:event,
// nova:nested-webview:event.
```

The `nova:ipc:reply` channel is used by the provider bridge rather than ordinary caller code. `nova:ipc:request` and `nova:ipc:broadcast` are host deliveries; subscribe or provide through `window.nova.ipc` rather than calling those push channels yourself.

## Failure modes

| Channel | Typical errors |
|---|---|
| Events | `PERMISSION_DENIED`, `INVALID_ARGS`, `ALREADY_SUBSCRIBED`, `UNAVAILABLE` |
| App IPC | `PERMISSION_DENIED`, `NOT_FOUND`, `UNAVAILABLE`, `REMOTE_ERROR`, `RATE_LIMITED`, `PAYLOAD_TOO_LARGE` |
| Context/overlay | `PERMISSION_DENIED`, `INVALID_ARGS`, `UNAVAILABLE`, `SANITIZE_FAILED`, `RENDER_FAILED`, `CANCELLED` |
| Nested webview | `PERMISSION_DENIED`, `INVALID_ARGS`, `NOT_FOUND`, `UNAVAILABLE`, `INTERNAL_ERROR` |

---
