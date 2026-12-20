# 3. Reading and writing files — app-private data vs user-picked files

**Goal.** Save app state as files, and import/export real user documents through the picker.

**Permissions.** None for your own `/data/` tree. User-picked files are granted by the pick itself. Shared media needs `fs:read:images`, `fs:read:video`, or `fs:read:audio`; broad shared access needs `fs:access` (manual, Settings-only).

## App-private paths — the `appdata:/` root

```js
const fs = window.novaOS.fs;

// appdata:/ maps to /data/<your-app-id>/ — pass paths relative to that root.
await fs.appdata.write('notes/todo.txt', 'hello');
const rec = await fs.appdata.read('notes/todo.txt');
const dir = await fs.appdata.list('notes');
await fs.appdata.remove('notes/todo.txt');
```

## Directory and file management

**Permissions.** Own `/data/` paths need no permission. Watching a path additionally requires `fs:watch` and read access to that path.

```json
{
  "permissions": ["fs:watch"],
  "permissionReasons": {
    "fs:watch": "Keep the file list current while this app is open."
  }
}
```

```js
const fs = window.novaOS.fs;
await fs.mkdir('/data/', 'work');
await fs.mkdir('/data/', 'archive');
await fs.write('/data/work/draft.txt', 'Draft');

const stopWatching = await fs.watch('/data/work', (change) => {
  console.log(change.kind, change.path);
});

const beforeRename = await fs.stat('/data/work/draft.txt');
console.log(beforeRename);
await fs.rename('/data/work/draft.txt', 'final.txt');
await fs.move('/data/work/final.txt', '/data/archive/');

if (typeof stopWatching?.unwatch === 'function') {
  await stopWatching.unwatch();
}
```

`stat` returns a raw `{ success, stat }` response; `rename` and `move` return their raw result objects. Watch delivery is best-effort: at most 8 watchers per app, 60 pushed events/minute, and missed changes should be handled by polling.

Raw `nova:fs:*` paths start at `/data/` and are scoped to your app: `/data/notes.txt` becomes `/data/<your-app-id>/notes.txt`. Two rules:

- Always write `/data/` **with the trailing slash**; never embed your own app id — your app can access only its own private subtree.
- Your app root is pre-populated with `files/ cache/ databases/ shared_prefs/` subfolders — organizational only.

## User-picked files — picker returns a scoped token

```js
// OPEN: user-mediated, no permission. accept ≤ 20 MIME and/or '.ext' entries.
const opened = await window.nova.files.open();
if (!opened.cancelled) {
  const f = opened.file;               // { id, name, path, mimeType, size, content }
  // Host-path binary files come back as base64 with f.encoding === 'base64';
  // VFS picks must be text or the open call rejects with UNSUPPORTED_TYPE.
  // f.id is a picked-file token: usable with nova:fs:* for THIS sandbox's
  // lifetime — read/write only that file using raw payloads { id } and
  // { id, content }; novaOS.fs.read/write take path strings instead.
}

// SAVE: the user chooses the destination; you supply the bytes.
const saved = await window.nova.files.save({
  title: 'Export notes',
  filename: 'notes.txt',
  mimeType: 'text/plain',
  content: 'Exported content',
});
if (!saved.cancelled) console.log('Saved to', saved.file.path);
```

The v2 facade covers both families: `novaOS.dialog.pickOpen({ accept, multiple: true })` (multi-select ≤ 25 files → `files:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}[]` plus the first/legacy `file:{id:string,name:string,content:string,encoding?:'base64',mimeType:string,size:number,path:string}`) and `novaOS.dialog.pickSave({ suggestedName: 'out.txt' })`.

Use `novaOS.dialog.pickSave({ suggestedName: 'out.txt' })`. The underlying styled and system dialog channels accept `suggestedName`; `defaultName` is passed through but is not the save-dialog field read by the implementation.

## The modify / rename / move caveat on shared files

A picked **shared** file (one you don't own) is usable, but every destructive mutation — overwrite, rename, move, or delete — requires user confirmation each time. If confirmation is unavailable, the call fails with `UNAVAILABLE: User confirmation is required to overwrite a shared file`. Your own `/data/` files never prompt. `fs:access` holders skip the prompts but still never see another app's private tree.

```js
// Write back to a user-opened file using the picked id:
await nova.ipc('nova:fs:write', { id: opened.file.id, content: 'Updated' });
```

## What the user sees

- Own-data reads/writes: silent.
- Pickers: a real system dialog; the app only ever receives what the user picked.
- Shared-file mutations: a confirm dialog naming the operation.

## Failure modes

| Cause | Error |
|---|---|
| `accept` malformed (`nova:files:open`) | `INVALID_ARGS: accept must be an array of at most 20 MIME types and/or file extensions (e.g. ".json")`  |
| `accept` malformed (`nova:dialog:open` / `nova:sysdialog:open`) | `INVALID_ARGS: accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")`  |
| Picked file > 10 MB (`nova:files:open`) | `FILE_TOO_LARGE: Selected files are limited to 10 MB` (VFS pick) or `PICKER_ERROR: Selected files are limited to 10 MB` (host-path pick)  |
| Picked file > 10 MB (`novaOS.dialog.pickOpen` default / `nova:sysdialog:open`) | `DIALOG_ERROR: Selected files are limited to 10 MB`  |
| `novaOS.dialog.pickOpen({style:'system'})` / `nova:dialog:open` | no size cap — it reads the app-accessible sandbox VFS only  |
| Non-text file through `nova:files:open` | `UNSUPPORTED_TYPE: Selected file is not available as text`  |
| Multi-select > 25 | `LIMIT_REACHED`  |
| Reading another app's `/data` | `NOT_FOUND` (ownership enforced) |
| Deleting a filesystem root | `PROTECTED_LOCATION: System filesystem roots cannot be deleted`  |
| Reading shared image without `fs:read:images` | `PERMISSION_DENIED` (per-media gate) |

---
