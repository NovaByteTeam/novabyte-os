# 6. Consolidated quick-reference table

All 64 permissions. "Extra gates" beyond the consent dialog are abbreviated; see the full entries above.

| # | Permission | Category | Risk | User-visible label | Gated channels (short) | Extra gates |
|---|---|---|---|---|---|---|
| 1 | `fs:access` | filesystem | critical | Manage all files | `nova:fs:*` shared-tree paths, `nova:media:query`, sysdialog broadAccess | specialAccess — App Manager toggle only, never prompts |
| 2 | `fs:metadata` | filesystem | medium | Read shared file metadata | `nova:fs:stat`/`list`, `nova:media:query`; fs:watch folder parity | — |
| 3 | `fs:watch` | filesystem | low | Get notified when your files change | `nova:fs:watch` | per-path read rules in handler |
| 4 | `fs:read:images` | filesystem | medium | Read shared images | `nova:fs:read`, `nova:media:query` (image MIME) | per-MIME handler rules |
| 5 | `fs:read:video` | filesystem | medium | Read shared videos | `nova:fs:read`, `nova:media:query` (video MIME) | per-MIME handler rules |
| 6 | `fs:read:audio` | filesystem | medium | Read shared audio | `nova:fs:read`, `nova:media:query` (audio MIME) | per-MIME handler rules |
| 7 | `fs:persist-handles` | filesystem | medium | Remember files you picked | `nova:fs:retainHandle/listHandles/releaseHandle` | only this session's picked ids can be retained
| 8 | `fs:write:media` | filesystem | medium | Save media to shared folders | `nova:fs:write`, `nova:fs:mkdir` (shared:/Pictures, /Music, /Videos) | per-folder MIME-family match
| 9 | `fs:trash` | filesystem | medium | Manage the Trash | `nova:fs:trash:list/restore/empty` | empty needs host confirm
| 10 | `apps:communicate` | apps | high | Communicate with other apps | `nova:ipc:register/unregister/invoke/reply/broadcast(+subscribe)` | manifest `ipc.exports`/`ipc.receives`; target must also hold it |
| 11 | `net:internal` | network | high | Internal network | `nova:net:fetch` (internal), `nova:net:websocket` (internal), nested-webview nav | — |
| 12 | `net:external` | network | low | Public internet access | `nova:net:fetch` (external), nested-webview nav | auto-granted to web apps |
| 13 | `net:websocket` | network | low | Public WebSocket connections | `nova:net:websocket` (plus app-owned `ws:send`/`ws:close` data-plane channels); ws event bus | internal destinations also need `net:internal`; auto-granted to web apps |
| 14 | `vpn:provider` | network | critical | Set up a device VPN | `nova:vpn:register/remove/status` | restricted WireGuard profile; activation is user-controlled in Settings |
| 15 | `mail:read` | email | high | Read emails | `nova:mail:read` | connected account required |
| 16 | `mail:write` | email | critical | Compose emails | `nova:mail:write`, `nova:mail:session` | connected account required |
| 17 | `mail:send` | email | critical | Send emails | `nova:mail:send` | connected account + `smtpHost` |
| 18 | `mail:delete` | email | critical | Delete emails | `nova:mail:delete` | connected account required |
| 19 | `calendar:read` | calendar | medium | Read calendar | `nova:calendar:read` | — |
| 20 | `calendar:write` | calendar | high | Edit calendar | `nova:calendar:write` | title + YYYY-MM-DD required |
| 21 | `calendar:delete` | calendar | high | Delete calendar events | `nova:calendar:delete` | — |
| 22 | `contacts:read` | contacts | medium | Read contacts | `nova:contacts:read` | — |
| 23 | `contacts:write` | contacts | high | Edit contacts | `nova:contacts:write` | name required |
| 24 | `contacts:delete` | contacts | high | Delete contacts | `nova:contacts:delete` | — |
| 25 | `device:notifications` | device | low | Send notifications | `nova:notifications:*` (show/clear/post/createChannel/cancel/cancelAll/consumeActions) | — |
| 26 | `device:geolocation` | device | high | Access location | `nova:device:geolocation`; HTTPS site prompts on Browser/Web App Manager, app-webapp, and nested surfaces | — |
| 27 | `device:camera` | device | critical | Access camera | `nova:device:camera` + generic media gate; app webapp/nested guests also need site Allow | — |
| 28 | `device:microphone` | device | critical | Access microphone | `nova:device:microphone` + generic media gate; app webapp/nested guests also need site Allow | — |
| 29 | `device:screen-capture` | device | critical | Capture the screen or windows | `nova:media:getDisplayMedia` | trusted host picker; user picks the source
| 30 | `device:audio-loopback` | device | high | Capture system audio | `nova:media:getSystemAudio` | PulseAudio/PipeWire monitor probe; trusted picker
| 31 | `device:geolocation:background` | device | critical | Track location in the background | `nova:device:geolocation:watch/unwatch/addGeofence/removeGeofence` + update/geofence pushes | 1 watch; 16 fences; ≥ 50 m radius
| 32 | `clipboard:read` | device | high | Read clipboard | `nova:clipboard:read` | — |
| 33 | `clipboard:write` | device | low | Write clipboard | `nova:clipboard:write` | — |
| 34 | `data:export` | data | low | Export this app’s data | `nova:data:export`, `nova:data:import` | — |
| 35 | `data:backup` | data | low | Back up and restore this app’s data | `nova:data:backup`, `nova:data:restore` | — |
| 36 | `secrets:store` | data | medium | Securely store passwords and tokens | `nova:secrets:set/get/delete/keys` | — |
| 37 | `system:info` | system | medium | System information | `nova:system:info`, `nova:settings:get` | readable-key allowlist |
| 38 | `system:settings` | system | medium | System settings | `nova:settings:set` | writable-key allowlist (osVersion/devMode/rootAccessEnabled blocked) |
| 39 | `system:apps` | system | medium | Manage apps | `nova:app:list/install/uninstall/openDefaultAppsSettings`; `nova:app:launch` (ANY-of) | — |
| 40 | `system:app-launch` | system | low | Launch installed apps | `nova:app:launch` (ANY-of with `system:apps`) | — |
| 41 | `system:root` | system | critical | Unrestricted OS access (Root) | Root-tier host execution and `window.NovaRoot` | `unrestrictedEntry`, device settings, consent; use only when essential |
| 42 | `system:events` | system | medium | System events | `nova:events:subscribe` (9 sensitive names) | domain events also need the domain read grant |
| 43 | `system:background` | system | medium | Run scheduled background tasks | none (scheduler wake; push ladder rung 2) | — |
| 44 | `system:background:live` | system | high | Keep running after you close it | `nova:background:stay-alive` | per-session opt-in via stayAlive |
| 45 | `system:autostart` | system | high | Start automatically when NovaByte starts | none (boot launch) | the user must enable automatic startup in Settings |
| 46 | `system:badge` | system | low | Show a badge on the taskbar | `nova:badge:set`, `nova:badge:clear` | — |
| 47 | `system:schedule` | system | medium | Schedule named alarms | `nova:alarms:create/clear/getAll` | exactly one of `when` / `periodMinutes` ≥ 15 |
| 48 | `system:share-target` | system | medium | Receive shared content | `nova:share:inbound` push (delivery re-checks grant) | manifest `shareTarget` MIME types |
| 49 | `push:receive` | system | medium | Receive push messages from its own server | `nova:push:register/unregister`; `nova:push:message` delivery ladder | ladder re-checks grant every message; rung 2 needs `system:background` |
| 50 | `registry.read` | system | low | Read the NovaByte Registry | `nova:reg:get/list/export`; `nova:reg:changed` events | HKNS/security needs `registry.system`; ACLs apply |
| 51 | `registry.write` | system | medium | Store settings in the NovaByte Registry | `nova:reg:set/delete/import` | own `HKNA/<appId>/` subtree (or `registryScopes` prefixes) |
| 52 | `registry.system` | system | critical | Full Registry access, including system keys | extends reg read/write reach; bypasses ACLs | — |
| 53 | `system:tray` | system | medium | Show a tray icon | `nova:tray:create/update/remove` + `nova:tray:action` push | max 1 icon; ≤ 32 menu items
| 54 | `system:shortcuts:global` | system | high | Use global keyboard shortcuts | `nova:shortcuts:register/unregister` + triggered push | reserved OS keys rejected; max 16
| 55 | `system:widgets` | system | low | Show desktop widgets | `nova:widgets:update/remove` + `nova:widgets:event` push | DOMPurify + script-free CSP; 4 widgets; 30 updates/min
| 56 | `system:background:task` | system | high | Run long background tasks | `nova:background:startTask/stopTask` + taskStopped push | 4 tasks; pinned Stop badge; 30-min ceiling
| 57 | `system:autofill` | system | critical | Provide autofill credentials | `nova:autofill:registerProvider/reply` + query push | trusted host broker; 60-s query timeout
| 58 | `admin:apps` | admin | high | Manage apps (admin) | `nova:admin:apps` | admin session (multi-user) + Admin Access flag |
| 59 | `admin:users` | admin | critical | Manage users | `nova:admin:users` | admin session + Admin Access flag |
| 60 | `admin:system` | admin | critical | System administration | `nova:admin:system` | admin session + Admin Access flag |
| 61 | `admin:audit` | admin | high | Audit logs | `nova:admin:audit` | admin session + Admin Access flag |
| — | `sandbox:iframe` | sandbox | high | Embed web pages (can send data to them) | none (`frame-src https:`) | declare in `permissions` plus the live grant; HTTPS only |
| 62 | `sandbox:nested-webview` | sandbox | critical | Embed live web content (nested browser view) | `nova:nested-webview` | new manifests use `allowNestedWebview:true` plus the live grant; nav needs `net:*` |
| 63 | `sandbox:same-origin` | sandbox | high | Access shared cookies & storage | none (`allow-same-origin` token) | manifest `sandbox.allowSameOrigin:true` + grant |
| 64 | `sandbox:escape-popups` | sandbox | high | Open unrestricted popup windows | none (`allow-popups-to-escape-sandbox` token) | manifest `allowPopupsToEscapeSandbox:true` + grant (permission alone is not the opt-in) |
