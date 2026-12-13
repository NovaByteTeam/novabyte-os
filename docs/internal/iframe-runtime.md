# iframe runtime

By default every app runs in its own `<webview>`. An app can ask for the faster
`runtime: "iframe"` path instead. This page covers what that changes for the
app and when the OS honors the request. App developers only need the `runtime`
row in [`guide.md`](../guide.md) §4.

## 1. What it is

With `"runtime": "iframe"` in the manifest, the app runs in a sandboxed
`<iframe>` inside the OS window instead of its own webview. It starts faster
and uses the same APIs and permission checks as any other app. The trade-off is
a weaker boundary:

- no storage partition: `localStorage` throws `SecurityError`, so use the
  documented storage APIs
- no transparency, camera, microphone, geolocation, nested webviews, popups or
  VPN
- no Node access, no access to the OS page, and `window.open` is blocked

```json
{ "runtime": "iframe" }
```

If any condition in §2 fails, the app silently runs in a webview as usual.
Nothing rejects, so write the app to work either way.

## 2. When the OS uses it

All of these must hold:

| # | Condition | Debug log reason when it fails |
|---|---|---|
| 1 | Manifest has `runtime: "iframe"` | none, this is the normal path |
| 2 | App is not revoked or tampered | `app is revoked or tampered` |
| 3 | The OS page is served from `localhost` | `host page is not on localhost` |
| 4 | App is not `transparent` | `transparent apps need a webview` |
| 5 | App has a packaged `entry` in its files | `no packaged entry` |
| 6 | App declares none of the incompatible permissions below | `declares a webview-only permission` |
| 7 | App does not use nested webviews, escape popups or a VPN boundary | `requires webview features` |
| 8 | The app origin server is running | `app origin server unavailable` |
| 9 | The user has granted `sandbox:iframe-runtime` | `user declined` or `permission not granted` |

Apps with NXF units always use the webview.

Incompatible permissions: `device:camera`, `device:microphone`,
`device:geolocation`, `system:background:live`, `vpn:provider`,
`sandbox:nested-webview`, `sandbox:escape-popups`, `sandbox:same-origin`.

The user is asked for `sandbox:iframe-runtime` once, at first launch, only after
every other condition passes. The grant is permanent until revoked and has risk
`high`. The app does not call anything to request it.

## 3. How the app is isolated

The app is served from a separate origin (`https://127.0.0.1:3004`) from the OS
page (`https://localhost:3003`), inside a frame with
`sandbox="allow-scripts allow-forms allow-modals"`. That gives it an opaque
origin, no Node, and no way to reach the OS page's DOM. Network requests from
app code are limited to its own packaged files; anything else goes through the
IPC bridge and its permission checks, exactly like a webview app.

If the app origin port is taken, set `NOVA_APP_ORIGIN_PORT`. Until it binds,
every iframe app runs in a webview.

## 4. Troubleshooting

| Symptom | Check |
|---|---|
| App runs in a webview though the manifest asks for `iframe` | Turn on debug logs and look for `iframe runtime not used for <appId>:`. The reason is one of the strings in §2. |
| Every iframe app falls back with `app origin server unavailable` | Look for `[AppOrigin] iframe runtime unavailable` in the server log. Usually the port is taken. |
| Falls back with `host page is not on localhost` | The OS was opened at `127.0.0.1` or another hostname. Use `https://localhost:3003`. |
| `localStorage` throws `SecurityError` | Expected in the iframe runtime. Use the storage APIs. |
| App needs camera, popups or transparency | Remove `runtime: "iframe"`; those only work in a webview. |

## 5. Source

[`lifecycle.js`](../../NBOSP/js/libraries/os.sandbox-lifecycle/lifecycle.js)
holds the checks and frame setup,
[`app-origin.js`](../../NBOSP/server/core/app-origin.js) the origin server, and
[`ipc.js`](../../NBOSP/js/libraries/os.sandbox-ipc/ipc.js) the IPC bridge.
