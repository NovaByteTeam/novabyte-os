# 32. Raw IPC catalog — lifecycle, app management, window, and download

**Goal.** Use the raw lifecycle and app/window channels directly when a facade response or channel-specific payload is required.

**Permissions.** None for `ready`, `app:info`, window controls, open-url, open-with, download, or the user-confirmed default-app request. `system:apps` is required for app list/install/uninstall and opening Default Apps settings; cross-app launch needs `system:app-launch` or `system:apps`.

```js
async function tryIpc(type, payload = {}) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
    return null;
  }
}

await tryIpc('nova:ready', {});
await tryIpc('nova:app:info', {});
await tryIpc('nova:app:list', {});
await tryIpc('nova:app:launch', {
  appId: 'com.example.viewer',
  options: {}
});
// For installs, use the exact parsed package object produced by the builder/import
// flow. Do not hand-build a sample package with placeholder signature or integrity:
// it will fail closed.
await tryIpc('nova:app:uninstall', { appId: 'com.example.obsolete' });
await tryIpc('nova:app:requestDefault', { category: 'browser' });
await tryIpc('nova:app:openDefaultAppsSettings', { category: 'browser' });
await tryIpc('nova:open-url', { url: 'https://example.com/docs' });
await tryIpc('nova:open-with', { fileId: 'picked-file-id' });
await tryIpc('nova:email:open-link', { url: 'https://example.com' });

await tryIpc('nova:window:close', {});
await tryIpc('nova:window:minimize', {});
await tryIpc('nova:window:maximize', {});
await tryIpc('nova:window:setTitle', { title: 'Raw IPC notes' });
await tryIpc('nova:window:resize', { width: 1200, height: 800 });
await tryIpc('nova:window:getState', {});

await tryIpc('nova:download', {
  base64Data: 'aGVsbG8=',
  mimeType: 'text/plain',
  filename: 'hello.txt'
});

// Raw channel inventory covered: nova:ready, nova:app:info,
// nova:app:list, nova:app:launch, nova:app:install,
// nova:app:uninstall, nova:app:requestDefault,
// nova:app:openDefaultAppsSettings,
// nova:open-url, nova:open-with, nova:email:open-link,
// nova:window:close, nova:window:minimize, nova:window:maximize,
// nova:window:setTitle, nova:window:resize, nova:window:getState,
// nova:download.
```

`nova:email:open-link` is only callable by the verified `com.nbosp.email` system app. Download is user-mediated and has no byte cap, but the save dialog times out after 5 minutes.

## Failure modes

| Channel group | Typical errors |
|---|---|
| App management | `PERMISSION_DENIED`, `INVALID_ARGS`, `INVALID_PACKAGE`, `MALICIOUS_PACKAGE`, `SCANNER_UNAVAILABLE`, `SCAN_FAILED`, `UNVERIFIED`, `TAMPERED`, `UNTRUSTED`, `ALREADY_INSTALLED` |
| Launch/open URL | `INVALID_ARGS`, `PERMISSION_DENIED`, `RATE_LIMITED`, `UNAVAILABLE` |
| Download | `INVALID_ARGS: base64Data is required`, `TIMEOUT: Save dialog timed out`, `IO_ERROR` |

---
