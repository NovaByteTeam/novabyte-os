# 28. NXF execution units — windows, background, and push

**Goal.** Declare isolated window, background, and push entry points with per-unit permissions.

**Permissions.** A unit's `can` entries may contain only permissions declared in `permissions` or `optionalPermissions`. It must hold both the unit allowance and the user grant.

## Manifest

```json
{
  "id": "com.example.notes",
  "name": "Notes",
  "version": "1.2.0",
  "entry": "index.html",
  "permissions": ["fs:read:images", "push:receive", "system:background"],
  "optionalPermissions": ["clipboard:read"],
  "permissionReasons": {
    "fs:read:images": "Load an image into a note.",
    "push:receive": "Receive note push messages.",
    "system:background": "Run short scheduled wake work.",
    "clipboard:read": "Import text when you choose Paste."
  },
  "nxf": 1,
  "units": [
    {
      "name": "ui",
      "run": "window",
      "file": "index.html",
      "can": ["fs:read:images", "clipboard:read"]
    },
    {
      "name": "push",
      "run": "push",
      "file": "push.js",
      "can": ["push:receive"]
    },
    {
      "name": "sync",
      "run": "background",
      "file": "background.js",
      "can": ["system:background"]
    }
  ]
}
```

## Unit code

```js
// background.js
window.novaOS.background.onWake(async ({ deadlineMs }) => {
  await window.novaOS.storage.set('lastWake', new Date().toISOString());
  await window.novaOS.background.wakeDone();
});
```

```js
// push.js
window.novaOS.push.onMessage((message) => {
  console.log(message.id, message.data);
});
```

An NXF window unit must use the manifest `entry` file. At most 16 units may be declared and only one window unit is allowed. Unit names are lowercase letters/digits/hyphen, unique, at most 32 characters, and `main` is reserved for a window unit.

## What the user sees

The window unit looks like the ordinary app window. Background and push units run in OS-owned sandboxes with no guaranteed visible UI. A push unit that launches successfully is destroyed after 10 seconds; a Tier-1 wake unit has a 10-second deadline.

## Failure modes

| Cause | Error |
|---|---|
| `nxf` is not `1` | Validation: `Unsupported nxf version ...; this runtime understands 1` |
| Unit name/file/run invalid | Manifest validation errors for the corresponding unit |
| `can` names an undeclared permission | Manifest validation: undeclared permission in unit `can` |
| Unit lacks grant or unit allowance | The operation rejects `PERMISSION_DENIED` or the unit fails to start |
| Push/background file missing | Unit execution fails/unavailable; package validation should catch missing packaged files |
| Older runtime ignores NXF | NXF metadata is ignored; do not treat this as a security boundary |

---
