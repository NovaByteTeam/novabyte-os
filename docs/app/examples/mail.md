# 23. Mail workflows — connect, read, search, move, send, and delete

**Goal.** Operate the one connected account in the host Email app and send a message.

**Permissions.** `mail:read`, `mail:write`, `mail:send`, and `mail:delete` for the corresponding operations.

## Manifest

```json
{
  "permissions": ["mail:read", "mail:write", "mail:send", "mail:delete"],
  "permissionReasons": {
    "mail:read": "List and read your connected mail account.",
    "mail:write": "Preview and update message read state.",
    "mail:send": "Send a message with your chosen SMTP server.",
    "mail:delete": "Move messages to Trash when you confirm."
  }
}
```

## Code

```js
const mail = window.novaOS.mail;

const restored = await mail.restore();
if (restored?.data?.restored !== true) {
  await mail.connect({
    type: 'imap',
    host: 'mail.example.com',
    user: 'name@example.com',
    pass: 'app-password',
    port: 993,
    ssl: true
  });
}
const account = await mail.account();
const folders = await mail.folders();
const page = await mail.messages({ folder: 'INBOX', page: 1, limit: 20 });

const matches = await mail.search('invoice', 'INBOX');
const firstMessage = page.data?.messages?.[0];
const archive = folders.data?.folders?.find((folder) => folder.name === 'Archive');
if (firstMessage) {
  const uid = firstMessage.uid;
  const message = await mail.message(uid, 'INBOX');

  await mail.markRead([uid], 'INBOX');
  const preview = await mail.preview('<h1>Preview</h1>');
  console.log(message.data.subject, preview.data.token, matches.data.messages.length);

  if (archive) {
    await mail.move([uid], archive.path, 'INBOX');
    if (typeof window.confirm === 'function'
      && window.confirm('Delete this message from Archive?')) {
      await mail.remove([uid], archive.path);
    }
  }
}

await mail.send({
  to: 'someone@example.com',
  cc: '',
  bcc: '',
  subject: 'Hello',
  text: 'Hi there',
  html: '<p>Hi there</p>',
  smtpHost: 'smtp.example.com',
  smtpPort: 587
});
console.log(account.data, folders.data?.folders);
if (typeof window.confirm === 'function'
  && window.confirm('Disconnect the shared Email-app account?')) {
  await mail.disconnect();
}
```

`folder` defaults to `INBOX`; `limit` is server-clamped to 5–50 and defaults to 20. `smtpHost` is mandatory because an IMAP/POP3/EWS account does not determine a sending host.

## What the user sees

The Email app owns the account configuration and its normal account UI. A missing account does not open a setup dialog automatically; the app gets an unavailable result and should direct the user to Email.

## Failure modes

| Cause | Error |
|---|---|
| No connected account | `UNAVAILABLE: No email account connected — open the Email app and connect an account first` |
| Missing read/write/send/delete grant | matching `PERMISSION_DENIED: mail:... permission required` |
| Missing uid/query/uids | `INVALID_ARGS` for the affected action |
| Plaintext SMTP/IMAP connection requested | `INVALID_ARGS: Plaintext connections are not supported` |
| Sending without recipient or SMTP host | `INVALID_ARGS: to is required` / `INVALID_ARGS: smtpHost is required — ...` |

---
