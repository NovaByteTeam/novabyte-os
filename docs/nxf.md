# NXF units

NXF lets an app define separate window, background, and push units, each with
its own permission allowlist.

Add `nxf: 1` and a `units` list to the app manifest:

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
  in the package. The window unit uses the manifest's `entry` file.
- Unit names are unique lowercase letters, digits, or hyphens, up to 32
  characters. `main` is reserved for the window unit.
- `can` may list only permissions declared in `permissions` or
  `optionalPermissions`. Each operation requires both the active unit's
  allowance and the app's user grant. A declared unit without `can` has no
  permissions; an unknown unit is denied.
- An app can declare at most 16 units and one window unit. If no window unit
  is declared, the runtime supplies an implicit window unit for normal app
  launches.

Apps without `nxf` keep their existing behavior. Background and push units
run only when the corresponding OS execution path starts them. A runtime that
does not understand `nxf: 1` treats the app as a regular app, so unit
permissions are not enforced there.

For the full manifest reference, see [`guide.md`](guide.md) §4. For the
permission and grant behavior, see [`permissions.md`](permissions.md).
