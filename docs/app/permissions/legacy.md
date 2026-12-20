# 5. Legacy `vfs:*` aliases

Older apps may use `vfs:*` permission names. They remain supported for
compatibility and map to the corresponding filesystem permissions. New apps
should use the `fs:*` names documented in §4.

| Legacy name | Current permission |
|---|---|
| `vfs:access`, `vfs:read`, `vfs:write`, `vfs:delete` | `fs:access` |
| `vfs:metadata` | `fs:metadata` |
