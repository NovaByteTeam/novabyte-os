# NXF units

An app used to be one lump. Whatever the user granted it, every line of its
code could use. If the push handler had an injection bug, the attacker got the
file access and the network along with it.

NXF lets an app split into units and give each one only the permissions it
needs. A push handler that only holds `push:receive` can't read files, even if
someone takes it over.

## The manifest

Add `nxf: 1` and a `units` list:

```json
{
  "id": "com.example.notes",
  "name": "Notes",
  "version": "1.2.0",
  "entry": "index.html",
  "permissions": ["fs:read:images", "push:receive"],
  "nxf": 1,
  "units": [
    { "name": "ui",   "run": "window", "file": "index.html", "can": ["fs:read:images"] },
    { "name": "push", "run": "push",   "file": "push.js",    "can": ["push:receive"] }
  ]
}
```

Units sit inside the manifest, so the existing package signature covers them.
Nothing else about packaging, signing or installing changed.

## Rules

- `name` is lowercase letters, digits and hyphens, up to 32 characters, and
  unique within the app. `main` is reserved for the window unit.
- `run` is `window`, `background` or `push`.
- `file` is a path inside the package, and the file has to be in it.
- `can` lists permissions, and every one must also be in the app's
  `permissions` or `optionalPermissions`. A unit can't claim something the app
  never declared. Leave `can` out and the unit gets nothing.
- At most 16 units, and at most one `window` unit, whose `file` must equal
  `entry`.
- A unit never gets more than the user granted the app. The check is the
  unit's `can` list and the app's grant, both.

## Older apps

An app without `nxf` gets one implicit window unit, `main`, with no extra
limit. It behaves exactly as before. So does an NXF app that declares no
window unit.

A runtime that predates NXF ignores `nxf` and `units` and runs the app as a
normal one. That keeps the app working, but it also means units give no
protection there.

`units` without `nxf: 1` is ignored with a warning, not an error. An `nxf`
value other than 1 is refused, because guessing at a newer format could
quietly hand out more access than the author meant.

## Checking a permission

```js
AppPermissionManager.isGrantedForUnit('push:receive', appId, 'push');
```

With no unit name this is the same as `isGranted`. A unit name that doesn't
exist, or an app the registry doesn't know, is denied.

## What isn't done yet

Two parts are still missing, and units don't protect anything until they're in.

1. Nothing starts `background` or `push` units as their own thing yet. Only the
   window unit runs, through the existing launch path.
2. The roughly 99 existing `isGranted(permission, app.id)` calls in
   `app-sandbox.js` don't know about units, so they treat every caller as the
   whole app. `isGrantedForUnit` only restricts code whose caller passes a unit
   name. Switching those calls over is mechanical but touches a lot of a
   15,000-line file, so it should be its own change with its own review.

The install-time check that each unit's file is in the package is covered by
`NXF.validatePackageFiles` tests, but not by an end-to-end install test: the
install tests in this repo already fail in the test environment, which has no
`NovaAppPackageStore`.
