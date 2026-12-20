# 21. Settings, system events, and geolocation — read OS facts and live changes

**Goal.** Read public settings, subscribe to allowed OS events, and obtain a one-shot location.

**Permissions.** `system:info` for readable settings; `system:settings` for writable settings. `system:events` is needed for sensitive event names, plus the relevant domain permission. `device:geolocation` is required for location.

## Manifest

```json
{
  "permissions": ["system:info", "device:geolocation"],
  "optionalPermissions": ["system:settings", "system:events", "registry.read"],
  "permissionReasons": {
    "system:info": "Format the app using public OS preferences.",
    "device:geolocation": "Use your location only when you start the location action.",
    "system:settings": "Save this app's clock formatting preference.",
    "system:events": "React to selected OS-wide events.",
    "registry.read": "Observe public NovaByte Registry changes."
  }
}
```

## Code

```js
const region = await window.novaOS.settings.get('region');
const timezone = await window.novaOS.settings.get('timezone');
await window.novaOS.settings.set('clockFormat', '24h'); // needs system:settings

const offTheme = await window.novaOS.events.on('system:themeChanged', (data) => {
  renderTheme(data?.theme);
});

const position = await window.novaOS.geolocation.getCurrentPosition({
  timeout: 10000,
  enableHighAccuracy: true,
  maximumAge: 60000
});

console.log(position.coords.latitude, position.coords.longitude);
// stop subscription on teardown:
await offTheme();
```

For benign events such as `system:volumeChanged` or `system:themeChanged`, no `system:events` grant is needed. Sensitive event names require `system:events` plus domain grants for `mail:*`, `calendar:*`, `contacts:*`, `nova:net:ws:*`, or `nova:reg:changed`. A list of the 29 readable settings keys is in `api-reference.md` §4.12.

## What the user sees

The settings read is silent. Writing settings or subscribing to sensitive events may show a standard permission prompt at runtime; location may show the OS location consent UI.

## Failure modes

| Cause | Error |
|---|---|
| Setting key outside the readable allowlist | `PERMISSION_DENIED: Settings key '<key>' is not readable by apps` |
| Missing writable-settings grant | `PERMISSION_DENIED` |
| Unsubscribable event name | `INVALID_ARGS: Event 'X' is not in the subscribable allowlist` |
| Missing sensitive/domain event grant | `PERMISSION_DENIED` |
| Location denied or unavailable | `PERMISSION_DENIED`, `UNAVAILABLE`, or `GEOLOCATION_ERROR` |
| Linux timeout exhausted/zero | `TIMEOUT: Geolocation request timed out` |

---
