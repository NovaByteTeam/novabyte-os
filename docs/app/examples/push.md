# 8. Push delivery — server-to-app messages

**Goal.** Let your backend wake your app with messages, including while it is closed.

**Permissions.** `push:receive` (System / Medium).

## App side

```js
const p = window.novaOS.push;

const { token, endpoint, subscribed } = await p.register();
// token: 'nps_<32 hex>' (idempotent per install)
// endpoint: absolute URL ending in '/api/push/publish'
// Hand `token` to YOUR backend. If subscribed === false (offline), retry.

const off = p.onMessage((message) => {
  // message: { appId, id, title?, body?, data?, sentAt, queued? }
  if (message.queued) drainAfterRelaunch(message.data);
});

await p.unregister(); // revokes the token and drops the queue
```

## Backend side

```bash
curl -X POST https://<os-host>/api/push/publish \
  -H 'content-type: application/json' \
  -d "{\"token\":\"$PUSH_TOKEN\",\"title\":\"New message\",\"body\":\"Ada says hi\",\"data\":{\"conversationId\":\"c-42\"},\"id\":\"msg-7\"}"
```

The endpoint is untrusted by design; possession of the token is the capability.
Its global per-IP rate limit is **100 requests per 15 minutes by default**
(configurable with `RATE_LIMIT_MAX_REQUESTS` and `RATE_LIMIT_WINDOW_MS`); excess
requests receive HTTP `429`. Success is `200 {delivered:true}`; offline is
`202 {delivered:false, reason:'device-offline'}`; an unknown token is
`404 {delivered:false, reason:'unknown-token'}`; malformed fields return `400`
with reasons `invalid-token|invalid-title|invalid-body|invalid-id|invalid-data|data-too-large`.

## Delivery ladder (re-checked on every message)

| App state | What happens |
|---|---|
| Running (window or Tier-2 keep-alive) | `nova:push:message` push — immediate |
| Closed, holds `system:background` | Queued (≤ 8) + Tier-1 wake requested; flushes right after the woken ready handshake |
| Closed, message has title/body | OS displays a notification **attributed to your app** (same sanitizer + your 10/min notification budget) and queues the data |
| Closed, data-only | Queued (≤ 8), delivered after next `nova:ready` with `queued: true` |
| Revoked / disabled / uninstalled | Dropped at the door |

Message caps at the publish endpoint: `title` ≤ 200, `body` ≤ 2000, `data` a
JSON object whose serialized UTF-8 encoding is ≤ 4096 bytes, and `id` ≤ 64 chars.

The server stores up to 64 pending messages per token for seven days in SQLite. The OS acknowledges a message after accepting it into its delivery ladder; until then the server retries it on reconnect and periodically on a live stream. This is at-least-once delivery: a message can be repeated if the acknowledgement is lost. Apps should use their own `id` for deduplication. No per-day publish-volume budget is implemented. The enforced limits are the payload field caps above and the server's global `/api/*` rate limiter.

## What the user sees

Nothing until a message with `title`/`body` lands while the app is closed — then an OS notification in your app's name. The server mailbox is bounded to 64 pending messages per token and seven days; entries beyond those limits expire or are dropped. It is not an unlimited or permanent archive. For must-not-lose data, push a pointer and fetch over your own channel.

---
