# `.novaapp` Examples — Working Code Cookbook

Runnable recipes for NovaByte OS (NBOSP) `.novaapp` apps. Each example gives
the relevant manifest fields, code, and common failure behavior. Exact
signatures and current limits are in [`api-reference.md`](../../reference/index.md).

**Audience:** `.novaapp` developers. Sibling documents: [`guide.md`](../guide.md) (app journey and manifest format), [`build.md`](../build.md) (packaging, signing, and distribution), [`permissions.md`](../permissions/index.md) (permission catalog and prompt behavior), and [`api-reference.md`](../../reference/index.md) (every channel, facade method, and rate limit). This file is a cookbook — it links out instead of duplicating reference tables.

**Two rules that hold everywhere:**

1. Facade choice: prefer `window.novaOS.*` (v2, frozen, normalized results); use `window.nova.*` for v1-only surfaces (`files`, `appearance`, `overlay`, `contextMenu`, `wallpaper`, `home`, `browser`, `ipc`); use `nova.ipc(type, payload)` only for channels with no facade method. Full mapping in [`api-reference.md` §1](../../reference/index.md).
2. There is no `window.nova.ready` callback. The `nova:ready` handshake fires automatically before your scripts run; read the launch snapshot with `await novaOS.ready.get()` → `{ appId, permissions, optionalPermissions, osVersion, securityPatch, username }`.

---

## Contents

- [Startup ordering](startup.md)
- [1. Hello world — from folder to running app](hello-world.md)
- [2. Storing data — key-value storage with quotas](storage.md)
- [3. Reading and writing files — app-private data vs user-picked files](files.md)
- [4. Notifications — channels, tags, actions, rate limits](notifications.md)
- [5. Networking — fetch, WebSocket, and the internal/external split](networking.md)
- [6. Named alarms — scheduled moments](alarms.md)
- [7. Background execution — Tier 1 wakes and Tier 2 stay-alive](background.md)
- [8. Push delivery — server-to-app messages](push.md)
- [9. App-to-app IPC — providers, callers, broadcasts](app-ipc.md)
- [10. Share target — receiving shares from other apps](share-target.md)
- [11. Secrets — small encrypted credentials](secrets.md)
- [12. Small surfaces — clipboard, badge, wallpaper, appearance, locale, window](surfaces.md)
- [13. Registry — typed app configuration](registry.md)
- [14. Default apps and file-open intents](intents.md)
- [15. Calendar, contacts, mail — shared provider snippets](providers.md)
- [16. Nested webview — an in-app browser view](nested-webview.md)
- [17. Data export / backup / restore — portable envelopes](backup.md)
- [18. Dev workflow — build, install, inspect](dev-workflow.md)
- [19. Text-to-speech — `speechSynthesis`](speech.md)
- [20. Runtime discovery and app lifecycle — ready state, capabilities, and launches](lifecycle.md)
- [21. Settings, system events, and geolocation — read OS facts and live changes](settings-geolocation.md)
- [22. Camera, microphone, media, and speech recognition](media.md)
- [23. Mail workflows — connect, read, search, move, send, and delete](mail.md)
- [24. Admin console — audit, users, apps, and system settings](admin.md)
- [25. VPN provider — register a constrained WireGuard profile](vpn.md)
- [26. App management, open-with, and downloads](app-management.md)
- [27. Host-rendered context menus and overlays](context-menus.md)
- [28. NXF execution units — windows, background, and push](../nxf.md)
- [29. Nested `<nova-nested-webview>` element and sandbox popup opt-ins](nested-webview-element.md)
- [30. Root-tier host execution](root.md)
- [31. Autostart and cold-launch state](autostart.md)
- [32. Raw IPC catalog — lifecycle, app management, window, and download](raw-ipc-lifecycle.md)
- [33. Raw IPC catalog — filesystem, media, and pickers](raw-ipc-filesystem.md)
- [34. Raw IPC catalog — storage, data, settings, clipboard, secrets, and appearance](raw-ipc-storage.md)
- [35. Raw IPC catalog — notifications, alarms, push, share, and background](raw-ipc-notifications.md)
- [36. Raw IPC catalog — registry, calendar, contacts, mail, and admin](raw-ipc-registry.md)
- [37. Raw IPC catalog — networking, VPN, geolocation, camera, microphone, and speech](raw-ipc-networking.md)
- [38. Raw IPC catalog — events, app IPC, overlays, nested webviews, and context](raw-ipc-events.md)
- [39. Compatibility and internal IPC — legacy routes and provider replies](compatibility.md)
- [40. NBOSP 3.1 host services — windows, displays, auth, protocols, tray, shortcuts, widgets, capture, handles, trash, tracking, tasks, autofill](host-services.md)
- [41. NovaUI kit — components in practice](nova-ui.md)
- [42. NovaUI layout, data widgets, and the heavy companions](nova-ui-layout.md)
- [Cross-reference](cross-reference.md)
