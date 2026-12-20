# 9. Legacy compatibility

## 9.1 Legacy filesystem aliases

Older apps may use the aliases below. They resolve to the modern handlers
before permission and path checks; payload and response behavior is the same.
New apps should use the `nova:fs:*` APIs documented in §4.3 and §5.2.

| Legacy channel | Resolved channel |
|---|---|
| `nova:vfs:read`, `vfs:read` | `nova:fs:read` |
| `nova:vfs:write`, `vfs:write` | `nova:fs:write` |
| `nova:vfs:delete`, `vfs:delete` | `nova:fs:delete` |
| `nova:vfs:list`, `vfs:list` | `nova:fs:list` |
| `nova:vfs:mkdir`, `vfs:mkdir` | `nova:fs:mkdir` |
| `nova:vfs:stat`, `vfs:stat` | `nova:fs:stat` |
| `nova:vfs:rename`, `vfs:rename` | `nova:fs:rename` |
| `nova:vfs:move`, `vfs:move` | `nova:fs:move` |
| `nova:vfs:metadata`, `vfs:metadata`, `nova:vfs:metedata`, `vfs:metedata` | `nova:fs:stat` |

## 9.2 Legacy permission names

Older manifests may use `vfs:access`, `vfs:read`, `vfs:write`,
`vfs:delete`, or `vfs:metadata`. These names map to `fs:access` or
`fs:metadata`. New apps should declare the current permission names in
[`permissions.md`](../app/permissions/index.md).

## 9.3 Legacy external web-app shortcuts

`webapp_*` / `wa_*` entries are a legacy URL-shortcut format retained for the
built-in Web App Manager, not a third-party development target or app-facing
API. Its trusted guest uses the host's origin-based location/media prompts;
those legacy shortcuts do not have a `.novaapp` app-level `device:*` grant
layer. For third-party apps that embed web content, use the supported
`nova.browser.createView()` API (§3.23), which enforces the app-level device
grants before showing the site prompt, along with its documented navigation
and lifecycle methods. `window.__novaPrivateStore` is not a supported API.

---

---
