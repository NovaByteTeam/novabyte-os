# NXF units

NXF (Nova Execution Format) lets an app define separate window, background,
and push entry points. Each declared unit can use only the subset of app
permissions listed for that unit.

Add `nxf: 1` and a `units` list to the app manifest. The window unit must use
the app's `entry` file; background and push units use their own packaged files:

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

Apps without `nxf` keep their existing behavior. Background and push units
run only when the OS starts the corresponding execution path. Older runtimes
may ignore NXF metadata and run only the ordinary app entry point; they do not
enforce per-unit permission limits. Do not rely on NXF as a security boundary
unless the target runtime supports it.

For the full manifest reference, see [`guide.md`](guide.md) §4. For the
permission and grant behavior, see [`permissions.md`](permissions.md).
