# 15. Calendar, contacts, mail — shared provider snippets

**Goal.** One working call per surface. All three read/write the **same shared data** the built-in apps use; this is shared data, not a per-app store.

```js
// Calendar — calendar:read / calendar:write / calendar:delete
const events = await window.novaOS.calendar.list();
await window.novaOS.calendar.save({
  id: 'standup-1', title: 'Standup', date: '2026-07-20',
  color: '#3fb950',   // optional; must be one of the 8 preset colors
});
const removed = await window.novaOS.calendar.remove('standup-1');  // boolean

// Contacts — contacts:read / contacts:write / contacts:delete
const contacts = await window.novaOS.contacts.list();
await window.novaOS.contacts.save({ id: 'c1', name: 'Jane Doe', email: 'jane@example.com' });
await window.novaOS.contacts.remove('c1');   // false when absent

// Mail — mail:read / mail:write / mail:send / mail:delete
// Acts on the host Email app's ONE connected session (account-global).
const acct = await window.nova.mail.account();
// raw response: { success, action:'account', data:{ ok:true, restored, type, host, user } }
const { data } = await window.nova.mail.messages({ folder: 'INBOX', page: 1, limit: 20 });
await window.nova.mail.send({
  to: 'someone@example.com', subject: 'Hello', text: 'Hi there',
  smtpHost: 'smtp.example.com', smtpPort: 587,   // smtpHost is MANDATORY
});
```

Calendar `color` presets (frozen): `#58a6ff #3fb950 #d29922 #f85149 #bc8cff #ff7b72 #79c0ff #56d364` — any other value silently falls back to `#58a6ff`.

Failure modes: calendar event without title or `YYYY-MM-DD` date → `INVALID_EVENT: Event must have a title and a YYYY-MM-DD date`; contact without a name → `INVALID_CONTACT: Contact must have at least a name`; mail with nothing connected → `UNAVAILABLE: No email account connected — open the Email app and connect an account first`; missing `smtpHost` → `INVALID_ARGS: smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)`; `mail.connect({ssl:false})` → `INVALID_ARGS: Plaintext connections are not supported`.

---
