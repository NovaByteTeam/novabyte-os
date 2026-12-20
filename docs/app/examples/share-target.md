# 10. Share target — receiving shares from other apps

**Goal.** Appear in the OS share sheet and receive shared text, URLs, or files, even while closed.

**Permissions.** `system:share-target` (System / Medium).

## Manifest + code

```json
{
  "shareTarget": { "mimeTypes": ["text/plain", "text/uri-list"] }
}
```

```js
const off = window.novaOS.share.onInbound(async (share) => {
  // share.file contains {id, name, mimeType, size}; use the raw channel to read by id.
  if (share.file) {
    const file = await window.nova.ipc('nova:fs:read', { id: share.file.id });
    importFile(file.data, file.encoding);
  } else {
    importSnippet(share.text ?? share.url);
  }
});
```

MIME patterns accept `type/*` and `*/*` wildcards; ≤ 20 patterns, no duplicates. Outbound side needs no permission: `await nova.share({ title, text, url, fileId })` opens the sheet (≤ 5 sheets/min; provide text, a URL, or a readable `fileId`; `url` must be credential-free HTTP(S)).

## Delivery semantics

- Delivery is **user-mediated**: the other app opens the sheet, the OS lists at most **6 matching targets**, and the user's pick is the consent.
- A live sandbox gets the `nova:share:inbound` push immediately; a closed target has the entry **queued (max 8)** and delivered right after its next launch with `queued: true`. The pick may open your window; the push never starts an app by itself.
- `title` is truncated to 120 characters; `text` is limited to 4000 characters (a longer value rejects with `INVALID_ARGS` rather than being truncated). Files are limited to 25 MiB and offered only to MIME-matching targets. The OS copies a selected file into the recipient app's private storage and sends its `{id, name, mimeType, size}` descriptor. Read the file by id through the raw `nova:fs:read` channel; the recipient app controls how long it keeps the copy.

## What the user sees

Your app's name (and icon) in the share sheet, listed as "Send to \<Your App\>". After picking, your app opens with the shared content.

---
