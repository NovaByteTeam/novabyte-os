# 14. Default apps and file-open intents

**Goal.** Let the user open files of your declared types with your app, and consume the resulting open intent.

**Permissions.** None — `handles` is a discovery and selection declaration, not a permission. Launching other apps requires `system:app-launch`.

## Manifest

```json
{
  "handles": {
    "extensions": [".webp", ".heic"],
    "mimeTypes": ["image/heic", "image/webp"],
    "protocols": [],
    "roles": []
  }
}
```

All four keys are optional and independent; arrays ≤ 100 strings; `roles` supports exactly `home`. Extensions include the leading dot; matching is case-insensitive; MIME wildcards like `image/*` are supported.

## Receiving a file open intent

When the user opens a matching file through the desktop (including double-click), **Open with**, or a per-type default, the launch options carry a `fileIntent` attached by the host. The intent file's id is seeded into the new sandbox's picked-file set, so `nova:fs:read` and `nova:fs:write` honor **that one file** for the sandbox lifetime — exactly like a fresh picker selection, with no `fs:access` and no media permission needed:

```js
const launchOptions = await window.nova.app.getLaunchOptions();
const intent = launchOptions.fileIntent;
// intent: { action: 'open', file: { id, name, mimeType } }
if (intent?.action === 'open') {
  // The intent file id is read/write-authorized for this sandbox lifetime:
  const file = await nova.ipc('nova:fs:read', { id: intent.file.id }); // file.data
  await nova.ipc('nova:fs:write', { id: intent.file.id, content: 'edited' });
}
```

The grant is scoped to the intent file only: it grants no directory listing, no sibling access, and no persistent permission — the next launch needs a new intent (or a picker selection / `fs:persist-handles` retention). Cross-app launches still cannot supply a file intent: `nova:app:launch` strips `fileIntent`/`fileId`/`folderId` from app-supplied options, so only a trusted host surface (desktop double-click, **Open with**, Files) can attach one — apps cannot forge the grant.

A sandboxed file manager can show the OS chooser itself: `await nova.openWith(fileId)` → `{ success, appId, windowId, defaultSaved }`, or `{ cancelled:true, reason:'no-compatible-apps' }` when nothing matches; foreign file ids → `NOT_FOUND`.

## What the user sees

Your app appears in Settings → Default Apps and in **Open with** menus for matching files. If offered, the chooser can save a per-file-type default.

To ask the user to make your app the default for a category you support, call `nova.apps.requestDefault(category)`. The OS displays a confirmation; the app cannot change the default silently or choose another app:

```js
const result = await nova.apps.requestDefault('browser');
if (result.cancelled) {
  console.log('The user kept the current default');
} else if (result.success) {
  console.log('This app is now the default for', result.categoryId);
}
```

The category must be one supported by your app's declared handlers (for example, `browser`, `texteditor`, or `gallery`). The request is limited to 12 per minute per app; opening Default Apps settings is a separate option and requires `system:apps`.

---
