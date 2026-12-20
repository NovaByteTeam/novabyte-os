# 31. Autostart and cold-launch state

**Goal.** Declare boot participation and inspect whether the app was started at boot or launched normally.

**Permissions.** `system:autostart` (High) gates boot/login registration. The OS must also place the app in the boot list. No app-callable API enrolls or removes it.

## Manifest

```json
{
  "permissions": ["system:autostart"],
  "permissionReasons": {
    "system:autostart": "Start this app only when NovaByte starts."
  }
}
```

## Code

```js
const launchOptions = window.nova.app.getLaunchOptions();

// Autostart has no separate app-callable status field. Treat missing or
// application-defined launch data as a normal startup and initialize safely.
console.log('launch options', launchOptions);

await window.novaOS.ready.get();
```

The user enables or removes this app from the OS boot list in App Manager/Settings. The app should expose normal startup behavior even when the permission is denied and it is launched manually.

## What the user sees

A standard high-risk permission prompt may be shown. When enabled, the app may launch at OS boot/login; there is no silent enrollment API.

## Failure modes

| Cause | Error |
|---|---|
| Missing grant | App launches only manually; it is not started at boot |
| App not in boot list | No automatic launch even if permission is declared |
| Launch options unavailable | Read `ready.get()` and keep a normal-manual-start fallback |

---
