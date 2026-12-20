# 4. Notifications — channels, tags, actions, rate limits

**Goal.** Post user-visible notifications through declared channels, update them in place, and receive action-button taps.

**Permissions.** `device:notifications` (low risk, auto-granted) — covers every notifications channel.

## Manifest — declare channels up front

```json
{
  "id": "com.example.chat",
  "name": "Chat",
  "version": "1.0.0",
  "entry": "index.html",
  "permissions": ["device:notifications"],
  "notifications": {
    "channels": [
      { "id": "messages", "name": "New messages", "importance": "high",
        "description": "One-to-one and group chats" },
      { "id": "sync", "name": "Sync status", "importance": "low" }
    ]
  }
}
```

Manifest channels are created before the first post. Or create one at runtime:
`await novaOS.notifications.createChannel('messages', 'New messages', 'high')`
→ `{ success, created, channel: { id, name, importance } }`. Importance is
one of `none | low | default | high`; `none` is accepted but maps to
`default`, and importance is locked at creation. Only the user can mute a
channel.

## Posting, tag updates, progress

```js
const n = window.novaOS.notifications;

const r1 = await n.post({
  title: 'Ada', body: 'Lunch at 1?', channelId: 'messages',
  tag: 'conv-42',
  actions: [{ id: 'reply', label: 'Reply' }, { id: 'mute', label: 'Mute' }],
});
// → { success: true, posted: true, updated: false, id: string, importance: string }

// Same tag updates IN PLACE (keeps position; omitted actions/progress are
// inherited — only explicit actions:[] or progress:null clears them):
await n.post({
  channelId: 'messages', tag: 'conv-42',
  title: 'Ada', body: '3 new messages',
  progress: { value: 25, max: 200 },   // or { indeterminate: true }
});

const done = await n.consumeActions();
// → { success: true, actions: [ { appId, notifId, tag, actionId, label,
//                                title, clickedAt } ] }   (drains exactly once)
```

Notification actions are pull-only: tapping a button opens your app and queues the tap. Call `consumeActions` on launch and when the app regains focus.

## Rate limits

- **10 new posts per minute** per app → `RATE_LIMITED: Max 10 notifications per minute`.
- **60 tag updates per minute** (a separate limit for tagged updates) → `RATE_LIMITED: Max 60 notification updates per minute`.

## What the user sees

- `high` importance displays a longer toast; `default` displays a shorter toast; `low` is panel-only. The notification panel retains recent entries.
- Muting your channel in the panel means posts resolve `{ success: true, posted: false, reason: 'CHANNEL_MUTED', importance }` — not an error.

## Failure modes

| Cause | Error |
|---|---|
| Post to undeclared/unknown channel | `INVALID_ARGS: Unknown notification channel 'x' — create it first (nova:notifications:createChannel) or declare notifications.channels in the manifest`  |
| 11th new post in a minute | `RATE_LIMITED: Max 10 notifications per minute` |
| Bad channel id at creation | `INVALID_ARGS: channel id must match ^[a-zA-Z0-9_-]+$ and be <= 64 chars` |
| > 32 channels | `LIMIT_REACHED: Max 32 channels per app` |
| Channel name missing | `INVALID_ARGS: channel requires a non-empty name (<= 60 chars)` |
| No grant | `PERMISSION_DENIED: device:notifications permission required` |

Clamps: title ≤ 120, body ≤ 500, action label ≤ 40 chars, 3 actions per notification.

---
