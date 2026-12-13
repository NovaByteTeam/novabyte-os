# iframe runtime

This is an implementation reference for the opt-in `runtime: "iframe"` app
path, based on the current client, server and watchdog source. It is not a
third-party app API contract. App developers only need the `runtime` manifest
row in [`guide.md`](../guide.md) §4; everything else here is host behavior that
can change.

## 1. Why it exists, and what it costs

Every app normally runs in an NW.js `<webview>`: its own renderer process, its
own storage partition, and a hard boundary from the OS page. That isolation is
also why a webview is slow to start.

The iframe runtime is the faster alternative. The app runs in a sandboxed
`<iframe>` inside the OS window and talks to the same IPC handlers through a
`MessagePort`. The price is a weaker boundary:

- no storage partition (the sandboxed document has an opaque origin, so
  `localStorage` throws `SecurityError`, and other origin-bound storage should
  too)
- no transparency, camera, microphone, geolocation, nested webviews, popups or
  VPN boundary
- a hung app can stall whatever process it shares with the OS page (§7)

An app only gets it when every gate in §2 passes. Any failed gate drops the app
back to the webview without telling the user.

## 2. Gates, in the order `resolveRuntime` checks them

[`lifecycle.js`](../../NBOSP/js/libraries/os.sandbox-lifecycle/lifecycle.js)
`resolveRuntime(app)` returns `'iframe'` only if all of these hold. The first
failure returns `'webview'` and writes a `debug` log line
`iframe runtime not used for <appId>: <reason>`.

| # | Gate | Log reason on failure |
|---|---|---|
| 1 | Manifest has `runtime: "iframe"` | none, this is the normal path |
| 2 | Publisher is signed: `verified === true`, a non-empty `signer` other than `integrity-only`, and the app is neither `revoked` nor `tampered` | `iframe runtime is limited to signed apps` |
| 3 | The OS page is served from the `localhost` hostname | `host page is not on localhost` |
| 4 | App is not `transparent` | `transparent apps need a webview` |
| 5 | App has a packaged `entry` present in `files` | `no packaged entry` |
| 6 | App declares none of the incompatible permissions below | `declares a webview-only permission` |
| 7 | App has not opted into nested webviews or escape popups, and needs no VPN boundary | `requires webview features` |
| 8 | `GET /api/apps/iframe-origin` reports `available: true` | `app origin server unavailable` |
| 9 | The user has granted `sandbox:iframe-runtime` (prompted once if undecided) | `user declined` or `permission not granted` |

Apps with NXF units skip all of this and always use the webview.

Incompatible permissions (gate 6): `device:camera`, `device:microphone`,
`device:geolocation`, `system:background:live`, `vpn:provider`,
`sandbox:nested-webview`, `sandbox:escape-popups`, `sandbox:same-origin`.

Gate 2 is the one that keeps unknown code out. It uses the same definition of
"verified" as the `system:root` prompt. Its original reason was the freeze in
§7, which §7 now mostly addresses; see §10.

The grant prompt reads "wants to run in the main OS process", is permanent once
accepted, and has risk `high`. Gate 9 runs last, so users are only asked about a
runtime the app could actually use.

## 3. Layout

```text
OS window (new_instance: true)
  host page   https://localhost:3003      Node-capable, runs the OS UI
    <iframe sandbox="allow-scripts allow-forms allow-modals" nwdisable nwfaketop>
      app     https://127.0.0.1:3004      opaque origin, no Node, no host DOM
```

The two origins are different sites. `127.0.0.1` and `localhost` look
interchangeable, but Chromium treats them as separate sites, and NW.js's
`node-remote` pattern (`https://localhost:*`) matches only one of them. That
is why gate 3 exists: if the OS page itself were on `127.0.0.1` the app would
be same-site with it.

### Launch sequence

1. `createIframeSandbox` builds the frame, generates a per-launch token
   (`crypto.randomUUID()`), starts the serve heartbeat and wires the bridge.
2. `loadAppContent` injects the capability shim and a small bootstrap script
   into the entry HTML, then `POST`s all files to `/api/apps/serve/register`
   with `runtime: "iframe"`.
3. The server stores the entry under the per-launch `sandboxId` only (never the
   stable per-app alias) and replies with `frameBaseUrl`, which is
   `https://127.0.0.1:<port>/<sandboxId>`.
4. The host sets `frame.src = frameBaseUrl + '/' + app.entry`.
5. On `load`, the host opens a `MessageChannel` and hands one end to the
   frame (§5).

If registration fails the frame gets a `srcdoc` error page instead.

### Registry rules

Iframe entries and webview entries share one registry but are kept apart:

- the host route `/api/apps/serve/:sandboxId/*` returns 404 for iframe entries
- the app origin returns 404 for non-iframe entries, and for any key that is
  not the entry's own `registeredBy` session key, so the stable alias is not
  reachable there
- entries expire after 30 idle minutes; the host heartbeat
  (`POST /api/apps/serve/heartbeat` every 5 minutes) pins live launches

## 4. The frame

[`createIframeSandbox`](../../NBOSP/js/libraries/os.sandbox-lifecycle/lifecycle.js)
sets:

| Attribute | Why |
|---|---|
| `sandbox="allow-scripts allow-forms allow-modals"` | No `allow-same-origin`: the document gets an opaque origin, so it cannot read `parent` or `top`. No `allow-popups`: `window.open` is blocked. |
| `nwdisable` | Stops NW.js from treating the frame as a Node frame. Without it, anything running in the frame could `require`. |
| `nwfaketop` | Makes the frame believe it is the top window. |
| `referrerpolicy="no-referrer"` | Nothing about the host leaks in requests. |

The same `sandbox` value is also sent by the app origin as a CSP `sandbox`
directive, so loading the URL outside the frame gets the same restrictions.

## 5. The app origin server

[`app-origin.js`](../../NBOSP/server/core/app-origin.js) is a second HTTPS
server on `127.0.0.1`, default port 3004 (`NOVA_APP_ORIGIN_PORT` overrides it).
It has no access to any OS API and serves only registered iframe entries.

- Methods: `GET` and `HEAD` only (405 otherwise).
- Response headers: `Cache-Control: no-store`, `X-Content-Type-Options:
  nosniff`, `Referrer-Policy: no-referrer`, and
  `Access-Control-Allow-Origin: *`. The wildcard CORS header is needed
  because an opaque-origin document counts every request, including its own
  module scripts, as cross-origin.
- CSP on every response:

```text
sandbox allow-scripts allow-forms allow-modals
default-src 'none'
script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'
style-src 'self' 'unsafe-inline'
img-src 'self' data: blob:
font-src 'self' data:
media-src 'self' data: blob:
connect-src 'self'
form-action 'none'
base-uri 'none'
frame-src 'none'
frame-ancestors <host origin>
```

`connect-src 'self'` means app code can fetch its own packaged files and
nothing else directly. Anything that reaches the network goes through the IPC
bridge and its permission checks.

If the port cannot be bound, the server logs `[AppOrigin] iframe runtime
unavailable: <error>` and carries on without it. Gate 8 then fails, register
calls with `runtime: "iframe"` return 409, and every iframe app runs in a
webview.

## 6. IPC transport

[`setupIframeBridge`](../../NBOSP/js/libraries/os.sandbox-ipc/ipc.js) replaces
the webview's console-message transport. Everything behind it, including
`handleAPICall` and every handler, is unchanged, so permission checks are the
same as for a webview app.

1. On each frame `load`, the host closes any old port, creates a
   `MessageChannel` and posts `{ nova: 'port' }` with `port2` to
   `frame.contentWindow`. The target origin is `'*'` because the sandboxed
   document's origin is opaque.
2. The bootstrap script, which runs first in the document, answers on the port
   with `{ kind: 'hello', token }`, then forwards the port to the capability
   shim over the same `claim-port-ack` message the webview transport uses.
3. The host dispatches nothing until `hello` carries the per-launch token. The
   token lives on the frame element as `__novaIframeToken`, which the guest
   cannot see.
4. After that, each message must be `{ kind: 'request', type, requestId,
   payload }`. Unknown types get `UNKNOWN_API`; a payload that does not survive
   a JSON round trip gets `INVALID_PAYLOAD`.
5. Replies and pushed events go out through `frame.__directResponder`, which
   the shared `respond()` already honored.

A reload or navigation fires `load` again, so the new document gets a new port
and has to authenticate again. A page the app navigates its own frame to cannot
know the token, so it cannot claim the port.

The token is not a secret from the app itself: the app can fetch its own entry
HTML and read it. That is fine, because the shim is not the security boundary.
The handlers check the app's permissions for every call regardless of who sends
it.

## 7. Process isolation and the freeze

### The problem

In a plain NW.js window, an iframe app and the OS page share a thread. A
busy loop in the app stalled the OS page for about 2.5 s in the spike, and
neither `--site-per-process` nor `Origin-Agent-Cluster` changed that.

The project's explanation is about how NW.js sets up processes. NW.js runs
every app on the Chrome Apps model internally, and it applies its own
same-process rule to the renderer the app starts in, not to renderers created
afterwards. Everything in the startup window, including the iframe app, is
pinned to that one process, so ordinary Chromium process isolation never gets
to move the frame. That matches the measurements: the stall was on the same
thread, and neither `--site-per-process` nor `Origin-Agent-Cluster` had any
effect.

What the NW.js docs do confirm is the lineage and the option: the `nw.Window`
API is defined the same way as the Chrome Apps window API, and `new_instance`
is documented as opening a window in a separate render process. NW.js's own
tracker shows the process assignment for `new_instance` has been special-cased
before (issue 5163, where it stopped creating a new renderer in 0.13). The
specific claim that the same-process rule is applied only to the startup
process is not stated in the public docs and has not been checked against the
NW.js source here.

### The fix

`getMainWindowOptions` in
[`startup.js`](../../NBOSP/scripts/startup.js) opens the main window with
`new_instance: true`. In a standalone NW.js spike on 0.121.0, with
`--disable-web-security` set as in `package.json`, the same busy loop gave a
longest host stall of 51 ms and the app frame stayed out of the host's
process.

So a window opened with `new_instance: true` is outside that rule, and the
app frame gets normal Chromium isolation: `127.0.0.1` against `localhost` is
cross-site, and a sandboxed frame has an opaque origin. Treat the explanation
as the working model and the 51 ms as the measurement. If the two ever
disagree, believe the measurement and re-run the spike on that NW.js build.

`new_instance` does not change the security model. Isolation still comes from
the sandbox, the separate origin and `nwdisable` (§4). A `new_instance` window
is also a Node window.

### The watchdog

Nothing inside NW.js can recover from a frozen renderer, because the timers
freeze with it. [`watchdog.js`](../../NBOSP/scripts/watchdog.js) is a separate
Node process that does:

1. [`client.js`](../../NBOSP/client.js) spawns it detached and writes one byte
   to its stdin every second.
2. If no byte arrives for 8 s (after the first one), the watchdog kills the
   NW.js browser process and then the renderer process.
3. It waits 1.5 s for the profile lock to release, then relaunches NW.js with
   the original arguments.
4. It gives up after 3 relaunches in a row.

It is off by default. Set `NB_WATCHDOG=1` to enable it. It needs `node` on
`PATH`; without it the spawn fails quietly and there is no watchdog.

The watchdog is `detached` because on Windows it died during the kill when it
was a plain child of NW.js: the log never reached the relaunch line. Detaching
fixed that in the spike. Why Windows took it down is unconfirmed. The kill
deliberately skips `taskkill /T` for the same reason.

## 8. What was verified

The checks ran in a standalone NW.js 0.121.0 spike on Windows, hosted the way
NovaByte hosts apps (Node-capable `localhost` page, app on `127.0.0.1`), with
`--disable-web-security` on. All of these passed:

- a deliberately unsandboxed control frame could escape, so the test can
  detect an escape
- IPC is refused before the token and works after it
- the app sees no Node globals, and cannot read `parent` or `top` DOM or reach
  Node through either (all `SecurityError`)
- `frameElement` is hidden, and nested `about:blank` and `srcdoc` frames cannot
  escape
- `window.open` is blocked; classic scripts, CSS, module scripts and fetches of
  the app's own files work
- after navigating to the Node-capable origin the frame still has no Node and
  gets no IPC
- the host server accepts nothing from the app via `fetch`, `img`, a form,
  top-level navigation or self-navigation (the self-navigation request arrives
  and the server refuses it)
- a busy loop in the app does not freeze the host (51 ms longest stall)

`localStorage` blocked is expected, not a failure.

The host server refuses cross-origin framed loads itself (middleware: a
`Sec-Fetch-Dest` of `iframe`, `frame`, `embed` or `object` with a
`Sec-Fetch-Site` other than `same-origin` gets a 403, except under
`/api/apps/serve/`), because a sandboxed app can navigate its own frame to any
URL the host's `frame-src` allows and its CSP cannot stop that.

### Not verified

- **Inside the full desktop.** The spike is not NovaByte. Whether the desktop
  boots and behaves with `new_instance: true`, including the Alt+F4 guard and
  DevTools, has to be checked on a real `npm start`.
- **Linux.** The supported runtime is the NovaByte Linux ISO. The spike ran on
  Windows only, so the stall numbers and the `new_instance` behavior are
  unconfirmed there.
- **The watchdog inside NovaByte.** It has only run in the spike.
- **Other NW.js versions.** All measurements are 0.121.0.

## 9. Known gaps

- The watchdog restarts the OS but does not know which app froze it, so the
  same app can freeze it again on the next launch. The intended fix is to
  record running iframe apps when the watchdog trips and force them back to the
  webview on the next boot. Not built.
- The watchdog is opt-in and experimental. A hang with it off means the user
  has to kill the process by hand.
- An app that hangs its own process still hangs. `new_instance` protects the
  OS page from the app; it does not make the app itself recoverable. Web
  Workers would, but they have no DOM and would need a different app model.

## 10. Open questions

- **Is the signed-only gate still needed?** Gate 2 was added when a hung iframe
  app froze everything. With `new_instance` that is no longer the measured
  behavior, so the gate may be stricter than the risk. Loosening it is a
  security decision, not a cleanup. Do it on purpose, after the desktop check
  in §8.
- **The grant prompt wording.** It still warns that a hung app "can freeze the
  whole system" (see `sandbox:iframe-runtime` in
  [`app-permission-manager.js`](../../NBOSP/js/libraries/os.app-permission-manager/app-permission-manager.js)).
  Update it if the freeze stops being true.
- **The comment in `resolveRuntime`.** It says a same-thread iframe can freeze
  the whole OS and that flags do not help. True for a plain window; out of date
  for the main window now.

## 11. Troubleshooting

| Symptom | Check |
|---|---|
| App runs in a webview though the manifest asks for `iframe` | Turn on debug logs and look for `iframe runtime not used for <appId>:`. The reason is one of the strings in §2. |
| Every iframe app falls back with `app origin server unavailable` | Look for `[AppOrigin] iframe runtime unavailable` in the server log. Usually the port is taken; set `NOVA_APP_ORIGIN_PORT`. |
| Falls back with `host page is not on localhost` | The OS was opened at `127.0.0.1` or another hostname. Use `https://localhost:3003`. |
| App loads but every API call hangs | The frame never authenticated. Check that the entry HTML still contains the bootstrap script and that nothing replaced it. |
| `localStorage` throws `SecurityError` | Expected: the document has an opaque origin. Use the storage APIs documented in [`api-reference.md`](../api-reference.md). |
| The OS froze and did not recover | `NB_WATCHDOG` is off by default. Start with `NB_WATCHDOG=1`. |

## 12. Source map

| File | Role |
|---|---|
| [`lifecycle.js`](../../NBOSP/js/libraries/os.sandbox-lifecycle/lifecycle.js) | `resolveRuntime`, `createIframeSandbox`, incompatible-permission list |
| [`webview.js`](../../NBOSP/js/libraries/os.sandbox-webview/webview.js) | Opt-in helpers, `buildIframeBootstrap`, the iframe branch of `loadAppContent` |
| [`ipc.js`](../../NBOSP/js/libraries/os.sandbox-ipc/ipc.js) | `setupIframeBridge` (port handshake, token, dispatch) |
| [`app-origin.js`](../../NBOSP/server/core/app-origin.js) | Second origin server and its CSP |
| [`server/core/index.js`](../../NBOSP/server/core/index.js) | Register and serve routes, `/api/apps/iframe-origin`, origin startup |
| [`middleware.js`](../../NBOSP/server/middleware.js) | Cross-origin framed-load guard, `Origin-Agent-Cluster` |
| [`startup.js`](../../NBOSP/scripts/startup.js) | `new_instance: true` on the main window |
| [`client.js`](../../NBOSP/client.js), [`watchdog.js`](../../NBOSP/scripts/watchdog.js) | Heartbeat sender and the out-of-process watchdog |
