# filesystem (6)

## `fs:access` — Risk: critical — Category: filesystem
- **User-visible label:** "Manage all files"
- **What it unlocks:** broad access to shared files and folders through the filesystem and media APIs. It does not grant access to another app's private data.
- **Extra gates:** none — but see the request flow below.
- **How to request:** this permission cannot be requested from app code. Listing it in the manifest does not trigger a prompt. The user enables or revokes it in App Manager → Apps → your app → Permissions.
- **Working example:**
  ```js
  // Only after the user turned on "Manage all files" in
  // App Manager → Apps → your app → Permissions:
  const files = await novaOS.fs.list('shared:/Documents');
  await novaOS.fs.write('shared:/Documents/notes.txt', 'hello');
  ```
- **What the user sees:** no dialog, ever. Only the **Manage all files**
  toggle in App Manager → Apps → your app → Permissions; users can enable or
  revoke it there.
- **On denial:** the app retains its private files and picker-granted access;
  operations on other shared files require this special access or an
  applicable media permission.
- **Limits tied to this permission:** none specific to the grant; filesystem roots stay protected (`PROTECTED_LOCATION` on delete of roots); picker-mediated host files remain capped at 10 MB per read/write.
- **Overlap guidance:** request this only for real file managers. For showing media use `fs:read:images`/`fs:read:video`/`fs:read:audio`; for names and sizes only, `fs:metadata`.

## `fs:metadata` — Risk: medium — Category: filesystem
- **User-visible label:** "Read shared file metadata"
- **What it unlocks:** metadata (name/size/mime/modified) of shared-tree nodes through `nova:fs:stat`, `nova:fs:list`, and `nova:media:query` — `canReadMetadata` adds this grant on top of owned/picked/fs:access paths. Also satisfies the `fs:watch` folder-access parity check.
- **Extra gates:** none.
- **How to request:** manifest (`permissions` prompts at launch) and/or runtime `nova.requestPermission('fs:metadata', reason)`.
- **Working example:**
  ```js
  const st = await novaOS.fs.stat('shared:/Photos');
  ```
- **What the user sees:** standard dialog — "Read shared file metadata" — Requested by **{appName}** · reason block · Risk · MEDIUM · filesystem · Deny / Allow (Enter = Allow).
- **On denial:** app runs; `nova:fs:stat`/`list` on shared (non-owned) paths reject with `PERMISSION_DENIED`. Own `/data/<appId>/` metadata needs no grant.
- **Limits tied to this permission:** none documented for metadata reads.
- **Overlap guidance:** prefer this over `fs:access` when you only list/inspect files; prefer the media grants when you need actual bytes.

## `fs:watch` — Risk: low — Category: filesystem
- **User-visible label:** "Get notified when your files change"
- **What it unlocks:** `nova:fs:watch` — the permission required for file watching. Facade `novaOS.fs.watch(path, callback)` returns `{watcherId, path, unwatch}`; change pushes arrive as `nova:fs:changed` with `{watcherId, path, kind: 'created'|'changed'|'deleted', timestamp}`. Use the returned `unwatch` method to stop watching; revoking `fs:watch` or the target's read access stops an existing watcher.
- **Extra gates:** per-path read rules in the handler ("watching is reading"): folders need owned OR `fs:access` OR `fs:metadata` OR any of `fs:read:images`/`fs:read:video`/`fs:read:audio`; files need `canReadFileContents`.
- **How to request:** manifest declaration is auto-granted at launch with no dialog (low risk, unless previously revoked); runtime request shows the standard dialog.
- **Working example:**
  ```js
  const w = await novaOS.fs.watch('shared:/Documents', (e) => {
    console.log(e.kind, e.path);       // created | changed | deleted
  });
  // later: await w.unwatch;
  ```
- **What the user sees:** no dialog at launch (silent auto-grant); runtime request shows "Get notified when your files change" with the standard anatomy.
- **On denial:** app runs; `nova:fs:watch` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** max **8 watchers per app** (`RATE_LIMITED` 'Max 8 watchers per app'); poll every 2000 ms, debounce 300 ms; max **60 pushes per minute** per app (rate-limited events are coalesced, not queued); watcherId pattern `^w_[a-z0-9_]{4,64}$`.
- **Overlap guidance:** purely reactive — it grants no new read access. Pair it with whichever read grant already covers the watched path; don't reach for `fs:access` just to watch.

## `fs:read:images` — Risk: medium — Category: filesystem
- **User-visible label:** "Read shared images"
- **What it unlocks:** reading image-MIME files from the shared tree via `nova:fs:read` (facades `novaOS.fs.read(path)`, `novaOS.fs.shared.read(path)`) and `nova:media:query` — the per-media branch of `canReadFileContents`. Also counts for the `fs:watch` folder parity check.
- **Extra gates:** per-MIME match enforced by the API; file and media access depends on the selected path and file type.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const photo = await novaOS.fs.read('shared:/Photos/cat.jpg');
  ```
- **What the user sees:** standard dialog — "Read shared images" · reason · Risk · MEDIUM · filesystem.
- **On denial:** the app runs; shared-image reads reject with
  `PERMISSION_DENIED`. Own files and user-picked files remain available.
- **Limits tied to this permission:** none documented for media reads (the 10 MB cap applies to the separate host-picker flow).
- **Overlap guidance:** vs `fs:access` — this is scoped to one media type on the shared tree; request the narrowest grant that covers your feature.

## `fs:read:video` — Risk: medium — Category: filesystem
- **User-visible label:** "Read shared videos"
- **What it unlocks:** same surface as `fs:read:images` but for video MIME types: `nova:fs:read` / `novaOS.fs.read` / `novaOS.fs.shared.read` and `nova:media:query`; counts for `fs:watch` folder parity.
- **Extra gates:** per-MIME match by the API.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const clip = await novaOS.fs.read('shared:/Movies/clip.mp4');
  ```
- **What the user sees:** standard dialog — "Read shared videos" · reason · Risk · MEDIUM · filesystem.
- **On denial:** app runs; shared-video reads reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** pick per media type; declare all three media grants only if you genuinely index the whole shared library.

## `fs:read:audio` — Risk: medium — Category: filesystem
- **User-visible label:** "Read shared audio"
- **What it unlocks:** same surface as `fs:read:images` but for audio MIME types: `nova:fs:read` / `novaOS.fs.read` / `novaOS.fs.shared.read` and `nova:media:query`; counts for `fs:watch` folder parity.
- **Extra gates:** per-MIME match by the API.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const track = await novaOS.fs.read('shared:/Music/track.mp3');
  ```
- **What the user sees:** standard dialog — "Read shared audio" · reason · Risk · MEDIUM · filesystem.
- **On denial:** app runs; shared-audio reads reject with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented.
- **Overlap guidance:** see `fs:read:images`.

## `fs:persist-handles` — Risk: medium — Category: filesystem
- **User-visible label:** "Remember files you picked"
- **What it unlocks:** `nova:fs:retainHandle`, `nova:fs:listHandles`, `nova:fs:releaseHandle` — facades `novaOS.fs.retainHandle(id, purpose?)`, `listHandles()`, `releaseHandle(handleId)`. Retaining persists a user-picked file id per `(uid, appId, signer)` across restarts: on the next launch the retained ids rehydrate into the sandbox's `pickedFileIds`, so `nova:fs:read` and `nova:fs:write` honor them exactly like a fresh pick. `listHandles()` returns `{handleId, id, purpose, retainedAt}[]`.
- **Extra gates:** only an id that is in this session's `pickedFileIds` — a file the user actually picked — can be retained (`INVALID_ARGS` otherwise); the store is keyed per `(uid, appId, signer)` so a re-signed or renamed build inherits nothing.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const pick = await novaOS.dialog.pickOpen({ accept: '.json' });
  // pick: { file: { id, name, mimeType, size, path } }
  await novaOS.fs.retainHandle(pick.file ? pick.file.id : 'file-1', 'Project file');
  // next launch, before first read:
  const handles = await novaOS.fs.listHandles();
  // handles: { handleId, id, purpose, retainedAt }[]
  if (handles[0]) {
    const file = await novaOS.fs.read({ id: handles[0].id }); // file.data
    await novaOS.fs.releaseHandle(handles[0].handleId);
  }
  ```
- **What the user sees:** standard dialog — "Remember files you picked" · reason · Risk · MEDIUM · filesystem.
- **On denial:** app runs; `retainHandle` rejects with `PERMISSION_DENIED`; picked-file access stays session-only, so re-pick after relaunch (a picked id is not a durable token).
- **Limits tied to this permission:** **32 retained handles per app** (`RATE_LIMITED` 'Max 32 retained file handles per app'); `purpose` ≤ 200 characters.
- **Overlap guidance:** vs `fs:access` — retention re-establishes access to the *specific* files the user picked, never the whole shared tree; pair with `fs:watch` for watchers that survive restarts.

## `fs:write:media` — Risk: medium — Category: filesystem
- **User-visible label:** "Save media to shared folders"
- **What it unlocks:** direct `nova:fs:write` and `nova:fs:mkdir` inside `shared:/Pictures`, `shared:/Music`, and `shared:/Videos` (and subfolders) for **matching MIME types** — `image/*` into Pictures, `audio/*` into Music, `video/*` into Videos — without `fs:access` and without a save dialog. A create matches on the caller-supplied `mimeType` (raw channel) or the filename extension (`.png` → `image/png`); an update matches on the node's existing MIME type, so a media editor may overwrite `shared:/Pictures/cat.jpg` but not `shared:/Pictures/notes.txt`.
- **Extra gates:** MIME-family match per folder; the three shared media folders only — every other shared path keeps the ordinary rules (`fs:access`, a pick, or a save dialog).
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  // Facade: the filename extension infers the media family.
  await novaOS.fs.write('shared:/Pictures/cover.png', '<PNG bytes>');
  await novaOS.fs.write('shared:/Music/track.wav', '<WAV bytes>');
  // Folders for a project:
  await novaOS.fs.mkdir('shared:/Pictures', 'Trip2026');
  ```
- **What the user sees:** standard dialog — "Save media to shared folders" · reason · Risk · MEDIUM · filesystem.
- **On denial:** app runs; writes into those folders reject with `PERMISSION_DENIED` and fall back to the ordinary shared-tree rules (the picker/save dialog still works grant-free).
- **Limits tied to this permission:** none specific to the grant beyond the MIME-family match; write content follows the normal serialization rules.
- **Overlap guidance:** vs `fs:access` — this is the narrow camera-app shape (save my media where the user expects it); request it instead of full file management when that is the whole feature.

## `fs:trash` — Risk: medium — Category: filesystem
- **User-visible label:** "Manage the Trash"
- **What it unlocks:** the host Trash/Recycle Bin service — `nova:fs:trash:list`, `nova:fs:trash:restore`, `nova:fs:trash:empty` — facades `novaOS.fs.trash.{list, restore, empty}`. `list()` returns `{id, name, type, mimeType, size, parentId}[]`; `restore(id)` moves a trashed node back toward its original parent (Desktop fallback when that parent no longer exists); `empty()` permanently deletes everything in Trash.
- **Extra gates:** `empty` asks the user to confirm host-side (`UNAVAILABLE` 'User confirmation is required to empty Trash' when confirmation is unavailable; dismiss resolves `{cancelled:true}`).
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const items = await novaOS.fs.trash.list();
  if (items[0]) await novaOS.fs.trash.restore(items[0].id);
  // else: await novaOS.fs.trash.empty();  // asks first
  ```
- **What the user sees:** standard dialog — "Manage the Trash" · reason · Risk · MEDIUM · filesystem; plus the host confirm before an empty.
- **On denial:** app runs; all three channels reject with `PERMISSION_DENIED`. Deleting your *own* files still lands them in Trash (`deleteToTrash`) without any grant — this permission is only for *managing* the bin.
- **Limits tied to this permission:** none documented beyond the confirm.
- **Overlap guidance:** vs `fs:access` — trash management is its own narrow grant (restore/empty); full file managers want both.
