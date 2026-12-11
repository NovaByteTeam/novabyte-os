# Legacy and removed APIs

This page records behavior from much older NovaByte OS runtimes that is
removed or deprecated in the current app contract. Removed APIs are
unavailable; deprecated APIs remain for compatibility and should not be used
for new apps.

Some older interfaces remain supported for compatibility. Those are documented
alongside the current behavior in the relevant references; for example,
`window.nova` v1 is still supported. This page focuses on removed or
unsupported behavior and retained APIs deprecated for new apps.

## Deprecated but retained: older file-picker routes

`nova:dialog:open` and `nova:dialog:save` are older host-rendered file-picker
routes. Their backing filesystem has changed, but the dialog API remains a
legacy compatibility surface and is deprecated for new apps. The explicit
`style: 'system'` option on `novaOS.dialog.pickOpen` and `pickSave` still
selects these routes; omit `style` to use the current `nova:sysdialog:*`
handlers.

## Deprecated but retained: `nova:system:info`

The v3 app bridge exposed `nova:system:info`, and NBOSP still implements the
same channel and response fields: OS version, security patch date, username,
and uptime. NBOSP now requires the app to hold `system:info` before returning
them. The channel remains supported for existing apps, but its API has not
been modernized and is deprecated for new apps.

`novaOS.ready.get()` is a separate startup-snapshot API, not a replacement
for `nova:system:info`. It overlaps on OS version and security patch date, but
does not provide uptime and exposes `username` only to verified system apps.
There is no full replacement for the deprecated channel's complete response.

## Removed app-bridge request

`nova:security:check` is not supported in the current runtime. Do not call it.
For current app APIs, use the methods and permissions in
[`api-reference.md`](api-reference.md).

## Removed manifest field: `minSecurityPatch`

`minSecurityPatch` was a historical manifest field, not a reliable security
control. It was removed because a manifest is authored by the app developer:
declaring a newer minimum date does not prove that the app is secure or that
the OS has actually installed and verified every relevant fix. Much older
NovaByte OS runtimes interpreted it as an ISO date string (`YYYY-MM-DD`) and
compared it with the OS security patch date. For example:

```json
{
  "id": "com.example.passwordmanager",
  "name": "Password Manager",
  "version": "1.0.0",
  "entry": "index.html",
  "minSecurityPatch": "2026-03-01"
}
```

In those runtimes, the app could launch only when the OS patch date was on or
after the declared date. If it was older, the runtime blocked the app with a
security-update prompt. An explicit `minSecurityPatch` took precedence over
the automatic check.

When the field was absent, those runtimes also automatically checked apps
whose `permissions` or `optionalPermissions` included any of the following:

| Permission | Legacy patch policy |
|---|---|
| `fs:write` | Require an OS patch from within the previous 180 days. |
| `fs:delete` | Require an OS patch from within the previous 180 days. |
| `device:geolocation` | Require an OS patch from within the previous 180 days. |
| `system:settings` | Require an OS patch from within the previous 180 days. |
| `admin:system` | Require an OS patch from within the previous 180 days. |

This automatic check used a rolling 180-day threshold, rather than a date
declared by the app. It was part of the old runtime's launch behavior and is
not a current permission rule.

### Removed `postMessage` check

**Status:** Removed from the current runtime. No app-facing replacement
performs this compliance check.

Older runtimes also accepted a `nova:security:check` `postMessage` request
from sandboxed apps. The request used `minPatchDate` (required) and could
include a `reason`; the response used type `nova:security:result` and returned
`compliant`, `current` (the OS patch date), and `required` (the requested
date). This protocol and the old runtime-only `NovaSecurityAPI` helpers are
not supported app APIs in the current runtime.

### Removed host global: `NovaSecurityAPI`

The v3 host runtime exposed `NovaSecurityAPI` to trusted OS code. The current
runtime does not provide this global or its patch-management and compliance
helpers. The v3 methods were:

| Method | Former behavior |
|---|---|
| `getCurrentPatchDate()` | Return the reported patch date as a `Date`. |
| `getCurrentPatchString()` | Return the reported patch date as `YYYY-MM-DD`. |
| `recordPatch(isoDate)` | Update the host OS patch value and save a local-storage copy. |
| `meetsRequirement(requiredDate)` | Compare the reported patch date with a requested minimum date. |
| `hasSensitivePermissions(permissions)` | Check whether a permission list included a legacy sensitive permission. |
| `enforce(windowId, app, contentEl)` | Apply the old launch-time patch-date gate to an app window. |

These were host-runtime helpers, not APIs available to sandboxed apps. For an
app's own patch-date decision in the current runtime, read
`securityPatch` from `novaOS.ready.get()` as shown below.

## Current patch-date access

The current runtime does not enforce `minSecurityPatch`, does not apply the
legacy permission-based 180-day policy, and does not provide the old
`postMessage` protocol as a security check. Do not add or rely on
`minSecurityPatch` to protect app data: it is not used to gate launch.

The OS still reports its security patch date in the launch snapshot's
`securityPatch` field. An app can use that value to make its own
feature-specific decision, for example:

```js
const { securityPatch } = await window.novaOS.ready.get();
const requiredPatch = '2026-03-01';

if (typeof securityPatch !== 'string' || securityPatch < requiredPatch) {
  // Explain that this app's sensitive feature is unavailable on this patch level.
  disableSensitiveFeature();
}
```

`securityPatch` is a reported date (`string | null`), not an OS-enforced
security verdict. This check is only an app's own policy for its own feature;
it does not block launch, verify patch contents, or enforce an OS-wide update.
For current permission and secret-storage behavior, see
[`permissions.md`](permissions.md).
