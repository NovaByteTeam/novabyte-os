# 20. Runtime discovery and app lifecycle — ready state, capabilities, and launches

**Goal.** Feature-detect the runtime, read the launch snapshot, react to lifecycle changes, and launch or deep-link another app.

**Permissions.** None for `capabilities`, `ready`, app info, launch options, or state listeners. Cross-app launch needs either `system:app-launch` or `system:apps` (30/min shared launch budget).

## Manifest and code

```json
{
  "permissions": ["system:app-launch"]
}
```

```js
const runtime = window.novaOS;

for (const name of [
  'storage.v2', 'fs.v2', 'clipboard.v2', 'notifications.v2', 'window.v2',
  'dialogs.v2', 'app.v2', 'data.v2', 'locale.v1', 'badge.v1',
  'fsWatch.v1', 'alarms.v1', 'secrets.v1', 'shareTarget.v1', 'push.v1',
  'settings.v2', 'ready.v2', 'events.v2', 'geolocation.v2', 'media.v2',
  'calendar.v2', 'contacts.v2', 'mail.v2', 'admin.v2', 'background.v2',
  'permissions.v2', 'net.v2', 'registry.v1', 'vpn.v1'
]) {
  console.log(name, runtime.capabilities.has(name));
}

const launch = await runtime.ready.get();
// { appId, permissions, optionalPermissions, osVersion, securityPatch, username }

const ownInfo = await runtime.app.info();
console.log(ownInfo.id, ownInfo.permissions);

const stopLaunch = window.nova.app.onLaunch(({ options, reason }) => {
  console.log('Launch reason:', reason, options);
});

const stopState = window.nova.app.onStateChange(({ visible, focused }) => {
  console.log({ visible, focused });
});

const options = window.nova.app.getLaunchOptions();
if (runtime.capabilities.has('app.v2')) {
  await runtime.app.launch('com.example.viewer', { source: launch.appId });
}

await runtime.app.openUrl('https://example.com/docs');
// stopLaunch() / stopState() tear down v1 lifecycle listeners
```

The capability check is a runtime-feature check, not a permission check. `onLaunch` and `onStateChange` are v1-only lifecycle listeners; use their returned `off` functions on teardown.

## What the user sees

No UI for ready/capability/state calls. Launching an app opens it in a NovaByte window; `openUrl` opens the OS default browser after validating a credential-free HTTP(S) URL.

## Failure modes

| Cause | Error |
|---|---|
| Missing launch permission | `PERMISSION_DENIED: Developer Mode must be enabled to launch this app` for dev-only targets, or the general launch denial |
| Invalid/missing app id | `INVALID_ARGS: appId is required` |
| 31st launch/window URL in a minute | `RATE_LIMITED: Max 30 cross-app launches per minute` |
| No app context at ready/info | `UNAVAILABLE: No app context for ready handshake` / `No app context` |
| Credentialed or non-http(s) URL | `INVALID_ARGS: Only credential-free HTTP(S) links can be opened` |

---
