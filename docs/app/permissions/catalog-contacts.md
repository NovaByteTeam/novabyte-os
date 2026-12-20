# contacts (3)

## `contacts:read` — Risk: medium — Category: contacts
- **User-visible label:** "Read contacts"
- **What it unlocks:** `nova:contacts:read` — facades `nova.contacts.list` / `novaOS.contacts.list`. Returns **all** contacts from the shared store `nova_contacts` (no per-app scoping).
- **Extra gates:** none.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const all = await nova.contacts.list();
  ```
- **What the user sees:** standard dialog — "Read contacts" · reason · Risk · MEDIUM · contacts.
- **On denial:** app runs; `nova:contacts:read` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** read-only; write/delete are separate grants.

## `contacts:write` — Risk: high — Category: contacts
- **User-visible label:** "Edit contacts"
- **What it unlocks:** `nova:contacts:write` — facades `nova.contacts.save(contact)` / `novaOS.contacts.save(contact)`; upsert by id; saves emit `contacts:updated`.
- **Extra gates:** write requires at least a trimmed name, else `INVALID_CONTACT` 'Contact must have at least a name'; valid contacts need id/name/email/phone/notes as strings.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  await nova.contacts.save({
    id: 'c_1', name: 'Ada', email: 'ada@example.com',
    phone: '555-0100', notes: ''
  });
  ```
- **What the user sees:** standard dialog — "Edit contacts" · reason · Risk · HIGH · contacts.
- **On denial:** app runs; `nova:contacts:write` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** upsert only — removal needs `contacts:delete`.

## `contacts:delete` — Risk: high — Category: contacts
- **User-visible label:** "Delete contacts"
- **What it unlocks:** `nova:contacts:delete` — facades `nova.contacts.remove(id)` / `novaOS.contacts.remove(id)` (boolean result).
- **Extra gates:** id must be a non-empty string, else `INVALID_ID`.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const removed = await nova.contacts.remove('c_1');
  ```
- **What the user sees:** standard dialog — "Delete contacts" · reason · Risk · HIGH · contacts.
- **On denial:** app runs; `nova:contacts:delete` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** destructive member of the contacts trio.
