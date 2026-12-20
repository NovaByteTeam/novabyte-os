# 26. App management, open-with, and downloads

**Goal.** Inspect or launch apps, open a granted file with a chooser, and download bytes through the native save dialog.

**Permissions.** `system:apps` for inventory/install/uninstall/default-app settings; `system:app-launch` or `system:apps` for cross-app launch. A handled file must already be granted/resolvable; downloads and open-with need no permission for the chooser itself.

## Home app and default-app settings

The `nova.home.*` methods work only in the currently selected Home app. Other apps can open Settings → Default Apps with `nova.apps.openDefaultAppsSettings(category)` when they hold `system:apps`.

```js
const home = window.nova.home;

// Home-app-only APIs:
const { apps, fullAccess } = await home.apps.list();
console.log('Full app list:', fullAccess);
await home.apps.launch('com.nbosp.settings');
await home.openDefaultAppsSettings();

// Available to an app with system:apps; category is only a UI hint:
await window.nova.apps.openDefaultAppsSettings('home');

// Raw channel equivalents:
try {
  await window.nova.ipc('nova:home:openDefaultAppsSettings', {});
  await window.nova.ipc('nova:home:apps:list', {});
  await window.nova.ipc('nova:home:apps:launch', { appId: 'com.nbosp.settings' });
} catch (error) {
  console.warn(error.code, error.message);
}
```

`home.apps.list()` shows only Settings and App Manager without `system:apps`. Home can always launch those two; launching other targets needs `system:app-launch`. The default-app deep link is limited to 12 calls/minute, shared between Home and app management.

## Code

```js
const inventory = await window.novaOS.app.list();

await window.novaOS.app.launch('com.example.viewer', {});
await window.novaOS.app.openWith('picked-file-id');

const chooser = await window.nova.files.open({
  accept: ['.txt', 'text/plain'],
  title: 'Choose a text file'
});
if (!chooser.cancelled) {
  await window.novaOS.app.openWith(chooser.file.id);
}

// Browser download requires the nested-webview opt-in and live grant.
const view = await window.nova.browser.createView({
  container: document.querySelector('#browser')
});
await window.nova.browser.download({
  url: 'https://example.com/report.pdf',
  filename: 'report.pdf'
});

// Alternative raw download payload:
const base64Data = 'aGVsbG8=';
try {
  await window.nova.ipc('nova:download', {
    base64Data,
    mimeType: 'text/plain',
    filename: 'hello.txt'
  });
} catch (error) {
  console.error(error.code, error.message);
}
```

Unattended package installation uses `nova.apps.install(parsedPackage)` and fails closed unless package integrity, signature, trust, and scanner checks pass. The normal installation UI is the supported user workflow; do not use app install APIs to bypass an unverified-package decision.

## What the user sees

Cross-app launch opens a target window. Open-with and downloads show native choosers/dialogs. Package install/uninstall can alter the launcher, permissions, and state.

## Failure modes

| Cause | Error |
|---|---|
| Missing app-management grant | `PERMISSION_DENIED: system:apps permission required` |
| Home API called outside the selected Home app | `PERMISSION_DENIED: Only the currently selected Home app can list apps` |
| Missing launch grant | `PERMISSION_DENIED` |
| Launch budget exhausted | `RATE_LIMITED: Max 30 cross-app launches per minute` |
| appId/fileId invalid or missing | `INVALID_ARGS: appId is required` / `INVALID_ARGS: A fileId is required` |
| File not resolvable | `NOT_FOUND: File is unavailable to this app` |
| Download no base64 data | `INVALID_ARGS: base64Data is required` |
| Download save dialog canceled | `{ success: false, cancelled: true }` |
| Save dialog waits 5 minutes | `TIMEOUT: Save dialog timed out` |
| Install tampered/untrusted | `TAMPERED`, `UNTRUSTED`, `UNVERIFIED`, or `MALICIOUS_PACKAGE` |

---
