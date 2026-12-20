# network (4)

## `net:internal` — Risk: high — Category: network
- **User-visible label:** "Internal network"
- **What it unlocks:** network requests to internal destinations such as
  localhost or private-network services, as well as internal WebSocket
  destinations when used with `net:websocket`. Embedded browser views also
  need this grant to navigate to internal destinations. Public and internal
  destinations are checked separately; request only the access your app uses.
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  // The patched window.fetch rides nova:net:fetch transparently:
  const res = await fetch('https://api.novabyte.internal/v1/state');
  ```
- **What the user sees:** standard dialog — "Internal network" · reason · Risk · HIGH · network.
- **On denial:** the app runs; requests to internal destinations reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** request bodies are limited to **16 MiB** by default; responses are limited to **8 MiB**; each request times out after **15 s**; methods limited to GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS; http/https only; cloud-metadata hosts (169.254.169.254, fd00:ec2::254) hard-denied.
- **Overlap guidance:** vs `net:external` — the OS checks the destination and requires the matching permission. An app that only talks to LAN/localhost services needs only `net:internal`; a public-internet app needs only `net:external`; a hybrid needs both.

## `net:external` — Risk: low — Category: network
- **User-visible label:** "Public internet access"
- **What it unlocks:** `nova:net:fetch` to **public** destinations (external branch routes through the server proxy `/api/proxy`); also satisfies the nested-webview navigation gate for external URLs. The app page's patched `window.fetch`, `XMLHttpRequest`, and `navigator.sendBeacon` all ride this channel. **Auto-granted to web apps at boot**.
- **Extra gates:** none.
- **How to request:** manifest declaration is auto-granted at launch with no dialog; runtime request shows the standard dialog.
- **Working example:** `const response = await fetch('https://api.example.com/data');`
- **What the user sees:** no dialog at launch (silent auto-grant, low risk); runtime request shows "Public internet access" with the standard anatomy.
- **On denial:** app runs; external fetches reject with `PERMISSION_DENIED`; proxy failures surface as `NETWORK_ERROR`.
- **Limits tied to this permission:** request body ≤ **16 MiB** by default (ledger `httpBodyBytes`); response body ≤ **8 MiB**; fetch timeout **15 s**; method/protocol allowlists; metadata hosts blocked; public HTTP requests and HTTPS-to-HTTP redirects are refused by both the app bridge and server proxy; private/internal destinations retain their separate permission rules.
- **Overlap guidance:** see `net:internal`.

## `net:websocket` — Risk: low — Category: network
- **User-visible label:** "Public WebSocket connections"
- **What it unlocks:** `nova:net:websocket` — facades `nova.websocket(url, protocols)` and `novaOS.net.websocket(url, protocols)` return a handle `{wsId, readyState, onMessage, onError, onClose, send(data), close(code, reason)}`. The raw `nova:net:ws:send` and `nova:net:ws:close` channels operate only on sockets owned by the calling app. Subscribing to the mirrored OS-bus events `nova:net:ws:message|error|close` requires this grant; these names are not sensitive events, so `system:events` is not additionally required. Revoking this grant closes existing sockets; revoking `net:internal` closes existing internal-destination sockets. **Auto-granted to web apps at boot**.
- **Extra gates:** `ws:`/`wss:` URLs only; credentials embedded in the URL rejected; **internal destinations additionally require `net:internal`**.
- **How to request:** manifest declaration is auto-granted at launch; runtime request shows the standard dialog.
- **Working example:**
  ```js
  const ws = await nova.websocket('wss://socket.example.com/feed');
  ws.onMessage((frame) => render(frame));
  await ws.send({ subscribe: 'prices' });
  ```
- **What the user sees:** no dialog at launch; runtime request shows "Public WebSocket connections" with the standard anatomy.
- **On denial:** app runs; `nova:net:websocket` rejects with `PERMISSION_DENIED`; ws event subscription fails with `PERMISSION_DENIED` and no subscription is created.
- **Limits tied to this permission:** at most **4 concurrent sockets per app**, outbound frames ≤ **1 MiB**, and **30 sends/s per app**; a socket must open within **10 s**. Incoming frames larger than the limit close the socket.
- **Overlap guidance:** independent of `net:external` (an HTTPS fetch grant does not cover sockets). External WebSockets require WSS; request `net:internal` too if your socket endpoints are private/first-party and use WS.

## `vpn:provider` — Risk: critical — Category: network
- **User-visible label:** "Set up a device VPN"
- **What it unlocks:** `nova.vpn.registerProvider(config)`, `nova.vpn.removeProvider`, and `nova.vpn.getStatus` (also available under `novaOS.vpn`). Registration accepts a restricted WireGuard profile (up to 16 KiB). The app cannot activate its tunnel: the user selects an installed provider and connects it from Settings → VPN → Device VPN.
- **Extra gates:** only installed sandboxed apps can register a provider. The profile is restricted, and only the user can activate it in Settings. App-mediated HTTP and WebSocket traffic uses the active tunnel; requests fail if the required route is unavailable.
- **How to request:** declare in `permissions` or request at runtime with `nova.requestPermission('vpn:provider', reason)`.
- **Working example:**
  ```js
  await nova.vpn.registerProvider(wireGuardConfig);
  const state = await nova.vpn.getStatus(); // { registered, active }
  ```
- **What the user sees:** a critical-risk permission prompt. Connecting and disconnecting are separate user-controlled actions in Settings.
- **On denial or revocation:** registration rejects with `PERMISSION_DENIED`; revocation removes the provider profile and disconnects its tunnel.
- **Limits tied to this permission:** one active provider at a time; current routing supports IPv4 destinations and app-mediated HTTP/WebSocket traffic only. Private destinations are denied by the network broker.
- **Overlap guidance:** `vpn:provider` is separate from `net:external` and `net:websocket`; providers still need the corresponding network grants for their own network requests.
