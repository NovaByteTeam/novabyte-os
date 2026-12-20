# 5. Networking — fetch, WebSocket, and the internal/external split

**Goal.** Call HTTP APIs and hold WebSocket connections, with the right `net:*` grants.

**Permissions.** `net:external` (public HTTPS/WSS — auto-granted), `net:internal` (localhost, private ranges, `api.novabyte.internal`, `.local`-style names — prompted; internal HTTP/WS may be used), `net:websocket` (public WSS — auto-granted).

## Plain `fetch` is intercepted

The OS mediates `fetch` and XHR requests; you do not need to call `nova:net:fetch` directly.

Classification is by hostname: `localhost`, `api.novabyte.internal`, RFC1918/loopback/link-local IPv4 and IPv6 → internal; everything else → external. One exception: fetching **your own bundled files** (same-origin under `/api/apps/serve/<sandboxId>/`) bypasses the bridge entirely and needs no `net:*` grant. Bridged responses are capped at **8 MiB while streaming** and each request times out after **15 s**; request bodies use the `httpBodyBytes` budget (16 MiB default). Bundled files are served locally.

## WebSocket

```js
// Requires net:websocket (+ net:internal for private/first-party hosts)
const ws = await window.novaOS.net.websocket('wss://socket.example.com/feed');
// Handle: { wsId, readyState, onMessage(cb), onError(cb), onClose(cb),
//           send(data), close(code, reason) }

ws.onMessage((msg) => console.log('frame', msg.data));   // push: { wsId, data }
await ws.send({ op: 'subscribe', channel: 'prices' });
await ws.close(1000, 'done');          // defaults {code:1000, reason:'done'}
```

External WebSocket connections require `wss://`; `ws://` is allowed only for internal destinations with `net:internal`. URLs with embedded credentials are rejected outright; cloud-metadata literals (`169.254.169.254`, `fd00:ec2::254`) are invalid destinations on both surfaces.

## What the user sees

Nothing for auto-granted `net:external`/`net:websocket`. `net:internal` produces a standard permission dialog when first needed.

## Failure modes

| Cause | Error |
|---|---|
| Missing `net:internal` on private host | `PERMISSION_DENIED: net:internal permission required for private or first-party WebSocket destinations`  |
| Missing `net:websocket` grant | `PERMISSION_DENIED` |
| Non-HTTP(S) URL | `INVALID_ARGS: Only http and https URLs are allowed` |
| Plain HTTP to a public destination | `INVALID_ARGS: HTTPS is required for external network requests` |
| Plain WS to a public destination | `INVALID_ARGS: WSS is required for external WebSocket connections` |
| Metadata host | `INVALID_ARGS: Cloud metadata endpoints are not reachable from apps` |
| Bad method | `INVALID_ARGS: Method not allowed: TRACE` |
| Request body > 16 MiB | `PAYLOAD_TOO_LARGE: Binary request body exceeds the 16 MiB limit`  |
| Response body > 8 MiB | `PAYLOAD_TOO_LARGE` |
| Fetch exceeds 15 s | `TIMEOUT` |
| WebSocket does not open within 10 s | `TIMEOUT` |
| More than 4 app sockets or 30 sends/s | `RESOURCE_LIMIT` / `RATE_LIMITED` |
| Frame exceeds 1 MiB | `PAYLOAD_TOO_LARGE` for outbound sends; oversized inbound frames close the socket |
| Proxy failure (external branch) | `NETWORK_ERROR`  |
| send on closed/unknown socket | `INVALID_STATE` / `NOT_FOUND: WebSocket connection not found`  |

Incoming WebSocket frame checks happen after Chromium delivers the frame, so the 1 MiB cap does not bound native socket buffering.

---
