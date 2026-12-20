# NXF units

NXF (Nova Execution Format) lets an app define separate window, background,
and push entry points. Each declared unit can use only the subset of app
permissions listed for that unit.

Add `nxf: 1` and `units?:{name:string,run:'window'|'background'|'push',file:string,can?:string[]}[]`
to the app manifest. The window unit must use the app's `entry` file;
background and push units use their own packaged files:

```json
{
  "id": "com.example.notes",
  "name": "Notes",
  "version": "1.2.0",
  "entry": "index.html",
  "permissions": ["fs:read:images", "push:receive"],
  "nxf": 1,
  "units": [
    { "name": "ui", "run": "window", "file": "index.html", "can": ["fs:read:images"] },
    { "name": "push", "run": "push", "file": "push.js", "can": ["push:receive"] }
  ]
}
```

## Rules

- `run` is `window`, `background`, or `push`. A unit's file must be included
  in the package. A window unit must use the manifest's `entry` file.
- Unit names are unique lowercase letters, digits, or hyphens, up to 32
  characters and start with a lowercase letter. `main` is reserved for the
  window unit.
- `can` may list only permissions declared in `permissions` or
  `optionalPermissions`. Each operation requires both the active unit's
  allowance and the app's user grant. A declared unit without `can` has no
  permissions; an unknown unit is denied.
- An app can declare at most 16 units and one window unit. If `nxf: 1` is
  present but no window unit is declared, the runtime supplies an implicit
  `main` window unit using the manifest's `entry`. If `units` is omitted, the
  app keeps the normal single-window behavior.

## Execution-mode boundaries

NXF selects a packaged entry point; it does not add scheduling or keep-alive
behavior on its own.

| Unit kind | When it starts | Permission behavior | Execution boundary |
|---|---|---|---|
| `window` | Ordinary app window launch | Uses app grant plus the window unit's `can` allowlist | Normal app window lifecycle; close normally destroys the sandbox |
| `background` | Scheduler-selected wake | Requires `system:background`; unit must also allow the permission in `can` | Tier-1 wake has a fixed 10-second deadline; call `wakeDone` early |
| `push` | Successful push-unit launch | Unit must allow `push:receive` in `can` and the app grant must be present | Sandbox is destroyed after 10 seconds regardless of work left |

An alarm may deliver work to a live app but does not self-launch a closed app.
Tier-2 `system:background:live` keeps the current live session after close only
after a per-session `stayAlive(true)` opt-in; it is separate from scheduled
wakes and NXF units. `system:autostart` controls boot/login launch and is
also separate.

Inside an isolated unit, an operation requires both:

1. the app's user grant, and
2. the active unit's `can` entry.

A declared unit with no `can` list has no unit permissions. A permission
declared for the app but omitted from `can` is denied inside that unit. NXF
does not bypass the normal permission prompt or grant lifetime.

## State, concurrency, and inter-unit calls

NXF units are separate sandboxes, but they share the app identity and app-owned
state namespace. The runtime does not provide cross-unit transactions or locks:

- `novaOS.storage` calls from concurrent units read/write the same app storage
  namespace. Simultaneous writes are not an atomic ordered transaction; apps
  should use idempotent writes and tolerate last-writer behavior.
- `/data/` and app-private files are also shared by app identity. Concurrent
  units can access the same paths; there is no cross-sandbox file lock or
  merge protocol.
- A unit can call `nova.ipc.call(appId, endpoint, data)` for the same app ID
  only when an exported endpoint is currently registered by a running unit
  and the target unit has `apps:communicate`. The caller and target still
  share the app grant and target-unit permission rules.
- A window, background, or push unit must not assume another unit is running.
  `NOT_FOUND` or `UNAVAILABLE` can mean the target endpoint has not registered
  or its sandbox closed.

## Validation and failures

The package validator returns manifest errors and warnings before install.
With `nxf: 1`, `units` must either be omitted or be a non-empty array of at
most 16 `{name:string,run:'window'|'background'|'push',file:string,can?:string[]}`
records. Each unit must have a unique valid name, a `run` value of `window`,
`background`, or `push`, and a safe relative `file` path included in the
package. A window unit must point to the manifest `entry`; only one window
unit is allowed. `can?:string[]` may contain only permissions declared in the
app's `permissions` or `optionalPermissions`.

Typical validation errors include:

- `Unsupported nxf version ${JSON.stringify(manifest.nxf)}; this runtime understands 1` for any value other than `1`.
- `units must be a non-empty array`, `units has more than 16 entries`, or
  `units[i] must be an object`.
- Invalid or duplicate unit names, an unknown `run` kind, or use of `main`
  for a non-window unit.
- An unsafe or missing packaged unit file, a window file different from
  `entry`, or more than one window unit.
- A `can` list that is not an array of permission names or contains an
  undeclared permission.

If `units` is present without `nxf: 1`, the package receives a warning that
the field is ignored. During execution, a runtime may also fail to start a
unit if its declaration or packaged file is unavailable. Apps without NXF
metadata continue to use the ordinary app entry point.

Apps without `nxf` keep their existing behavior. Background and push units
run only when the OS starts the corresponding execution path. Older runtimes
may ignore NXF metadata and run only the ordinary app entry point; they do not
enforce per-unit permission limits. Do not rely on NXF as a security boundary
unless the target runtime supports it.

After a push unit launches successfully, its sandbox is destroyed after
**10 seconds**. This is a fixed execution deadline; a push unit cannot extend
it. Tier-1 background wake units have their separate `system:background`
deadline, documented in [`api-reference.md`](../reference/index.md) §7.9.

For the full manifest reference, see [`guide.md`](./guide.md) §4. For the
permission and grant behavior, see [`permissions.md`](./permissions/index.md).
