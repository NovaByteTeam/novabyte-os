# email (4)

## `mail:read` — Risk: high — Category: email
- **User-visible label:** "Read emails"
- **What it unlocks:** `nova:mail:read` with actions `folders | message (uid) | search (query) | account | messages (folder/page/limit)` — proxied to `/api/email/*` with the app identity attached. The v1 `nova.mail.*` read methods and the mirrored `novaOS.mail.*` methods wrap this channel.
- **Extra gates:** an email account must already be connected in the Email app, else every call fails `UNAVAILABLE` 'No email account connected — open the Email app and connect an account first'.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const hits = await nova.ipc('nova:mail:read', {
    action: 'search', query: 'invoice'
  });
  ```
- **What the user sees:** standard dialog — "Read emails" · reason · Risk · HIGH · email.
- **On denial:** app runs; `nova:mail:read` rejects with `PERMISSION_DENIED`. Invalid payloads give `INVALID_ARGS` (`uid is required for action "message"`, `query is required for action "search"`).
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** vs `mail:write`/`send`/`delete` — read is the only non-destructive mail grant; request the others only for compose/send/destruction features.

## `mail:write` — Risk: critical — Category: email
- **User-visible label:** "Compose emails"
- **What it unlocks:** `nova:mail:write` (actions `preview` — HTML render preview — and `batch` with op `read` or `move`; a delete op is deliberately impossible via this channel) **and** `nova:mail:session` (actions `connect | disconnect | restore`; `connect` requires `type, host, user, pass`, plaintext refused with 'Plaintext connections are not supported'). Credential-bearing operations stay by design.
- **Extra gates:** same connected-account requirement as `mail:read`.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await nova.mail.connect({
    type: 'imap', host: 'imap.example.com',
    user: 'a@example.com', pass: '•••'
  });
  ```
- **What the user sees:** standard dialog — "Compose emails" · reason · Risk · CRITICAL · email.
- **On denial:** app runs; `nova:mail:write` / `nova:mail:session` reject with `PERMISSION_DENIED`; `INVALID_ARGS` for missing `uids`/`dest`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** this is compose/session, not sending — sending needs `mail:send`, destruction needs `mail:delete`.

## `mail:send` — Risk: critical — Category: email
- **User-visible label:** "Send emails"
- **What it unlocks:** `nova:mail:send` (facade `nova.mail.send` / `novaOS.mail.send`) — forwards `to` (required), `to/cc/bcc/subject/text/html`, and `smtpHost` (**required**: 'smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)'. to `/api/email/send`.
- **Extra gates:** same connected-account requirement.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await nova.mail.send({
    to: 'team@example.com', smtpHost: 'smtp.example.com',
    subject: 'Weekly report', text: 'All charts attached.'
  });
  ```
- **What the user sees:** standard dialog — "Send emails" · reason · Risk · CRITICAL · email.
- **On denial:** app runs; `nova:mail:send` rejects with `PERMISSION_DENIED`; missing `to`/`smtpHost` give `INVALID_ARGS`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** keep separate from `mail:write` — a draft composer that never sends should not hold `mail:send`.

## `mail:delete` — Risk: critical — Category: email
- **User-visible label:** "Delete emails"
- **What it unlocks:** `nova:mail:delete` — `uids:string[]` must be non-empty; posts `{op:'delete',uids:string[],folder:string}` to `/api/email/batch`; responds `{success:boolean,deleted:number}`.
- **Extra gates:** same connected-account requirement.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const res = await nova.ipc('nova:mail:delete', { uids: [42, 43] });
  // { success: true, deleted: 2 }
  ```
- **What the user sees:** standard dialog — "Delete emails" · reason · Risk · CRITICAL · email.
- **On denial:** app runs; `nova:mail:delete` rejects with `PERMISSION_DENIED`; empty/missing `uids` gives `INVALID_ARGS` 'uids array is required'.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** the destructive sibling of `mail:read`; deleting is not possible through `mail:write`'s batch channel by design.
