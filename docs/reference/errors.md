# 8. Error codes

Common errors include `PERMISSION_DENIED`, `INVALID_ARGS`, `NOT_FOUND`, `TIMEOUT`, and `UNAVAILABLE`. The tables below list additional feature-specific errors.

## 8.1 General errors

| Code | Meaning |
|---|---|
| `PERMISSION_DENIED` | The required permission is missing or the feature is not available to the app. |
| `INVALID_ARGS` | A required value is missing or invalid. |
| `NOT_FOUND` | The requested file, app, or resource does not exist or is not accessible. |
| `TIMEOUT` | The operation did not complete before its deadline. |
| `UNAVAILABLE` | The feature or required OS service is unavailable. |
| `INTERNAL_ERROR` | An unexpected exception occurred while handling an app API request. |
| `TRANSPORT_ERROR` | The isolated-process bridge could not deliver or return an API message. |
| `UNKNOWN_API` | The requested raw IPC channel is not registered. |

## 8.2 Validation & arguments

| Code | API area | Trigger (representative message) |
|---|---|---|
| `INVALID_ARGS` | Various APIs | A required value is missing or invalid; see §5 rows |
| `INVALID_PAYLOAD` | iframe-runtime transport | `Payload must be JSON-serializable`; the request payload did not survive a JSON round trip |
| `INVALID_VALUE` | Registry API | value doesn't fit declared type |
| `INVALID_OPERATION` | `nova:fs:list`, `nova:fs:write` | `Path is not a folder` / `Cannot write to a folder` |
| `INVALID_STATE` | `nova:net:ws:send`; registry batches | socket not OPEN (`WebSocket is not open`); nested batch |
| `INVALID_ID` | calendar/contacts delete | `id must be a non-empty string` |
| `INVALID_EVENT` | `nova:calendar:write` | `Event must have a title and a YYYY-MM-DD date` |
| `INVALID_CONTACT` | `nova:contacts:write` | `Contact must have at least a name` |
| `UNSUPPORTED_TYPE` | `nova:files:open` | `Selected file is not available as text` |

## 8.3 Filesystem & files

| Code | Thrown by | Trigger |
|---|---|---|
| `NOT_FOUND` | fs family, ws:send, app launch/uninstall, reg:list, open-with, ipc invoke/reply | target missing (file, folder, socket, app, key, endpoint, pending call) |
| `PROTECTED_LOCATION` | `nova:fs:delete` | `System filesystem roots cannot be deleted` |
| `FILE_TOO_LARGE` | `nova:files:open` | picked file > 10 MB |
| `PICKER_ERROR` | `nova:files:open/save` | picker failure |
| `DIALOG_ERROR` | system dialogs and `nova:sysdialog:open` | host dialog failed to open or complete |
| `WRITE_ERROR` | `nova:sysdialog:save`, `nova:dialog:save` | write failure (`Failed to write file`) |
| `IO_ERROR` | `nova:download` | disk write / dialog failure |
| `LIMIT_REACHED` | `nova:sysdialog:open`, `nova:notifications:createChannel` | > 25 picked files / > 32 channels |
| `SANITIZE_FAILED` | `nova:overlay:show` | DOMPurify rejected the overlay |
| `RENDER_FAILED` | `nova:overlay:show` | render timeout (15 s) or load failure |
| `CANCELLED` | `nova:overlay:show`, context menu (as `{cancelled:true}` result) | `Overlay was closed before rendering completed` / user dismissed |

## 8.4 Storage & quotas

| Code | Thrown by | Trigger |
|---|---|---|
| `STORAGE_FULL` | `nova:storage:set` | value > 5 MiB; app quota (256 MiB); user ceiling (2 GiB) |
| `STORAGE_READ_FAILED` | `nova:storage:get` | app storage could not be read; distinct from an absent key |
| `STORAGE_QUOTA_UNAVAILABLE` | `nova:storage:set` | active account quota is missing or invalid; this is not an over-quota result |
| `QUOTA_EXCEEDED` | Registry API | value > 256 KB |
| `PAYLOAD_TOO_LARGE` | app-to-app IPC; `nova:net:fetch` | payload > 256 KB; base64 body > 16 MiB |
| `WIPE_ERROR` | `nova:system:data:clear` (host-only; see §5 Unavailable host APIs) | host-side app data clear failed; apps cannot invoke this channel |

## 8.5 Apps & packages

| Code | Thrown by | Trigger |
|---|---|---|
| `INVALID_PACKAGE` | `nova:app:install` | manifest missing id/name/version |
| `MALICIOUS_PACKAGE` | `nova:app:install` | a packaged file received an unsafe content-scanner verdict; all package files are checked, not only the entry point. `error.message` is `File "<relPath>" was flagged by scanner rule "<rule>" and installation was blocked: <reason>`; `<rule>` is a stable, locale-independent scanner rule id (for example `high-entropy`), and `<reason>` is the scanner-provided reason, or `matched a pattern associated with malicious files` when no reason is supplied. |
| `SCANNER_UNAVAILABLE` | `nova:app:install` | scanner service is missing; installation is refused (fail closed) with generic message `Package content scanner is unavailable; installation was refused` |
| `SCAN_FAILED` | `nova:app:install` | scanner threw while checking a file; installation is refused (fail closed). `error.message` is `Could not scan "<relPath>": <err.message || err>`, so it includes the relative filename and thrown error detail. |
| `UNVERIFIED` | `nova:app:install` | `Package has no integrity record — install manually via App Manager` |
| `TAMPERED` | `nova:app:install` | integrity verification failed — the recomputed `payloadHash`/`fileHashes` do not match the recorded block; the exact hashed bytes are specified in [`build.md`](../app/build.md#the-integrity-block-and-payloadhash) |
| `UNTRUSTED` | `nova:app:install` | signer not in trust store / revoked |
| `ALREADY_INSTALLED` | `nova:app:install` | existing install |
| `NOT_UNINSTALLABLE` | `nova:app:uninstall` | built-in / system-signed app |
| `UNINSTALL_FAILED` | `nova:app:uninstall` | registry uninstall failed |
| `LIBRARY_LOAD_FAILED` | `NovaLibraries.import` | library package, trust, dependency, or export verification failed |
| `APP_UNAVAILABLE` | NXF/isolated-process APIs | installed app is missing, revoked, or unavailable |
| `ERROR` | `nova:app:install`, storage, misc | generic handler failure |

## 8.6 Policy, rate & state

| Code | Thrown by | Trigger |
|---|---|---|
| `RATE_LIMITED` | launches, app-ipc, notifications, badge, appearance, share, alarms, secrets, fs:watch | see §7 for every budget and message |
| `POLICY_BLOCKED` | wallpaper/appearance settings, data restore | `Wallpaper changes are disabled by system policy`; `Appearance setting 'X' is blocked by system policy`; foreign data envelope |
| `ALREADY_SUBSCRIBED` | events/appearance subscribe | second subscription for the same name in one sandbox |
| `ALREADY_REGISTERED` | `nova:ipc:register` | endpoint already registered in this sandbox |
| `REMOTE_ERROR` | `nova:ipc:invoke` | provider replied with an error (string truncated 500 chars) |
| `NETWORK_ERROR` | `nova:net:fetch` | external proxy failure |
| `CONNECT_FAILED` | `nova:net:websocket` | socket errors or closes before opening |
| `RESOURCE_LIMIT` | `nova:net:websocket` | app already has the maximum number of concurrent sockets |
| `GEOLOCATION_ERROR` | `nova:device:geolocation` | position fix failed |
| `TIMEOUT` | `nova:device:geolocation` | location fix was not obtained before the timeout |
| `CLIPBOARD_UNAVAILABLE` | `nova:clipboard:write` | `Could not write to the system clipboard: <err>` |
| `SHARE_FAILED` | `nova:share` | chosen share action threw |
| `VPN_ROUTE_DENIED` | `nova:net:fetch`, `nova:net:websocket` | active app VPN policy blocks the requested destination |
| `VPN_ROUTE_UNAVAILABLE` | `nova:net:fetch`, `nova:net:websocket` | active app VPN route or proxy could not be established |
| `VPN_ENFORCEMENT_UNAVAILABLE` | `nova:vpn:register` | the host cannot enforce the app's VPN network boundary |
| `VPN_PROVIDER_ERROR` | `nova:vpn:register/remove/status` | VPN provider operation failed |
| `NOVA_ROOT_DENIED` | `window.NovaRoot.run()` / `requestSession()` | root authorization was denied (root mode off, missing `system:root` grant, or user cancelled) |
| `NOVA_SUDO_SETUP` | `window.NovaRoot.run()` | passwordless sudo is not configured for the OS account (password required or account not in sudoers) |
| `NOVA_SUDO_UNAVAILABLE` | `window.NovaRoot.run()` / `requestSession()` | no `sudo` executable is available on the device |
| `HOTKEY_UNAVAILABLE` | `nova:shortcuts:register` | the OS refused to register the accelerator as a machine-wide hotkey (typically another application already owns it); nothing is registered for the app |

## 8.7 Registry engine codes (pass through `nova:reg:*`)

| Code | Trigger |
|---|---|
| `SUBTREE_NOT_EMPTY` | key delete without `recursive:true` |
| `INVALID_LINK`, `LINK_LOOP`, `LINK_CROSS_HIVE` | REG_LINK misuse (self-links, loops, cross-hive write-through) |
| `NAME_CONFLICT` | rename onto an existing name |
| `INVALID_STATE` | nested batch transactions |

## 8.8 Verbatim error messages by channel

The table below is the complete app-reachable `respondError` message set, grouped by channel. `<...>` marks a runtime value (an app id, path, key, error text, and so on); everything else is literal. Where a message is built from a template, the literal text and the placeholder are shown exactly. Messages produced by a lower-level service and forwarded verbatim (for example a provider's error string) are represented by their documented fallback text.

| Channel | Code | Exact message |
|---|---|---|
| `nova:admin:apps` | `PERMISSION_DENIED` | `This machine is not in admin mode — enable it in Settings first` |
| `nova:admin:apps` | `PERMISSION_DENIED` | `admin:apps permission required` |
| `nova:admin:apps` | `UNAVAILABLE` | `App registry not available` |
| `nova:admin:audit` | `PERMISSION_DENIED` | `This machine is not in admin mode — enable it in Settings first` |
| `nova:admin:audit` | `PERMISSION_DENIED` | `admin:audit permission required` |
| `nova:admin:audit` | `UNAVAILABLE` | `Audit request failed` |
| `nova:admin:audit` | `UNAVAILABLE` | `Failed to query audit log` |
| `nova:admin:system` | `INVALID_ARGS` | `settings object is required for action "set"` |
| `nova:admin:system` | `PERMISSION_DENIED` | `This machine is not in admin mode — enable it in Settings first` |
| `nova:admin:system` | `PERMISSION_DENIED` | `admin:system permission required` |
| `nova:admin:system` | `UNAVAILABLE` | `Admin system request failed` |
| `nova:admin:system` | `UNAVAILABLE` | `Failed to read security settings` |
| `nova:admin:system` | `UNAVAILABLE` | `Failed to update security settings` |
| `nova:admin:users` | `INVALID_ARGS` | `sessionId is required for action "revoke"` |
| `nova:admin:users` | `NOT_FOUND` | `Session not found` |
| `nova:admin:users` | `PERMISSION_DENIED` | `An administrator account is required for account management` |
| `nova:admin:users` | `PERMISSION_DENIED` | `Not permitted to revoke this session` |
| `nova:admin:users` | `PERMISSION_DENIED` | `This machine is not in admin mode — enable it in Settings first` |
| `nova:admin:users` | `PERMISSION_DENIED` | `admin:users permission required` |
| `nova:admin:users` | `PERMISSION_DENIED / NOT_FOUND / UNAVAILABLE` | `Account management request failed (<status>)` |
| `nova:admin:users` | `UNAVAILABLE` | `Account management request failed` |
| `nova:admin:users` | `UNAVAILABLE` | `Admin users request failed` |
| `nova:admin:users` | `UNAVAILABLE` | `Failed to list sessions` |
| `nova:admin:users` | `UNAVAILABLE` | `Failed to revoke session` |
| `nova:admin:users` | `UNAVAILABLE` | `No active session` |
| `nova:alarms:clear` | `INVALID_ARGS` | `a valid alarm name is required` |
| `nova:alarms:clear` | `PERMISSION_DENIED` | `system:schedule permission required` |
| `nova:alarms:create` | `INVALID_ARGS` | `name must be 1-64 characters of letters, digits, or . : _ -` |
| `nova:alarms:create` | `INVALID_ARGS` | `periodMinutes must be a number >= 15` |
| `nova:alarms:create` | `INVALID_ARGS` | `provide exactly one of when (future epoch ms) or periodMinutes (>= 15)` |
| `nova:alarms:create` | `INVALID_ARGS` | `when must be a future epoch-ms timestamp no more than a year out` |
| `nova:alarms:create` | `PERMISSION_DENIED` | `system:schedule permission required` |
| `nova:alarms:create` | `RATE_LIMITED` | `Max 32 alarms per app` |
| `nova:alarms:getAll` | `PERMISSION_DENIED` | `system:schedule permission required` |
| `nova:app:info` | `UNAVAILABLE` | `No app context` |
| `nova:app:install` | `ALREADY_INSTALLED` | `"<appName>" (<appId>) is already installed — install manually via App Manager to replace it` |
| `nova:app:install` | `ERROR` | `Unknown error` |
| `nova:app:install` | `INVALID_ARGS` | `package (a parsed .novaapp object) is required` |
| `nova:app:install` | `INVALID_PACKAGE` | `Missing required manifest fields (id, name, version)` |
| `nova:app:install` | `INVALID_PACKAGE` | `Package entry "<entry>" is missing from files` |
| `nova:app:install` | `INVALID_PACKAGE` | `Package file "<relPath>" is not encoded text` |
| `nova:app:install` | `MALICIOUS_PACKAGE` | `File "<relPath>" was flagged by scanner rule "<rule>" and installation was blocked: <reason>` |
| `nova:app:install` | `PERMISSION_DENIED` | `system:apps permission required` |
| `nova:app:install` | `SCANNER_UNAVAILABLE` | `Package content scanner is unavailable; installation was refused` |
| `nova:app:install` | `SCAN_FAILED` | `Could not scan "<relPath>": <error>` |
| `nova:app:install` | `TAMPERED` | `Package contents do not match their recorded integrity hashes — install manually via App Manager to review` |
| `nova:app:install` | `UNAVAILABLE` | `App registry not available` |
| `nova:app:install` | `UNAVAILABLE` | `Trust store not available` |
| `nova:app:install` | `UNTRUSTED` | `Install blocked — <reason>. Install manually via App Manager to review and confirm.` |
| `nova:app:install` | `UNVERIFIED` | `Package has no integrity record — install manually via App Manager` |
| `nova:app:launch` | `ERROR` | `Launch failed` |
| `nova:app:launch` | `INVALID_ARGS` | `appId is required` |
| `nova:app:launch` | `PERMISSION_DENIED` | `Developer Mode must be enabled to launch this app` |
| `nova:app:launch` | `PERMISSION_DENIED` | `system:app-launch permission required` |
| `nova:app:launch` | `RATE_LIMITED` | `Max 30 cross-app launches per minute` |
| `nova:app:launch` | `UNAVAILABLE` | `Window manager not available` |
| `nova:app:list` | `PERMISSION_DENIED` | `system:apps permission required` |
| `nova:app:list` | `UNAVAILABLE` | `App registry not available` |
| `nova:app:openDefaultAppsSettings` | `ERROR` | `Failed to open Settings` |
| `nova:app:openDefaultAppsSettings` | `PERMISSION_DENIED` | `system:apps permission required` |
| `nova:app:openDefaultAppsSettings` | `RATE_LIMITED` | `Max 12 per minute` |
| `nova:app:openDefaultAppsSettings` | `UNAVAILABLE` | `Window manager not available` |
| `nova:app:uninstall` | `INVALID_ARGS` | `An app cannot uninstall itself` |
| `nova:app:uninstall` | `INVALID_ARGS` | `appId is required` |
| `nova:app:uninstall` | `NOT_FOUND` | `No installed app with id <appId>` |
| `nova:app:uninstall` | `NOT_UNINSTALLABLE` | `"<appName>" is a built-in system app and cannot be uninstalled` |
| `nova:app:uninstall` | `NOT_UNINSTALLABLE` | `"<appName>" is a system app and cannot be uninstalled` |
| `nova:app:uninstall` | `PERMISSION_DENIED` | `system:apps permission required` |
| `nova:app:uninstall` | `UNAVAILABLE` | `App registry not available` |
| `nova:app:uninstall` | `UNINSTALL_FAILED` | `The app could not be fully uninstalled` |
| `nova:appearance:get` | `UNAVAILABLE` | `Appearance settings are not available` |
| `nova:appearance:set` | `INVALID_ARGS` | `Invalid value for appearance setting '<key>'` |
| `nova:appearance:set` | `INVALID_ARGS` | `Only theme, accentColor, highContrast, reduceMotion, transparentSurfaces, and novaStyle can be changed` |
| `nova:appearance:set` | `INVALID_ARGS` | `appearance must be an object of supported appearance preferences` |
| `nova:appearance:set` | `POLICY_BLOCKED` | `Appearance setting '<key>' is blocked by system policy` |
| `nova:appearance:set` | `RATE_LIMITED` | `Max 10 appearance updates per minute` |
| `nova:appearance:set` | `UNAVAILABLE` | `Appearance settings are not available` |
| `nova:appearance:subscribe` | `ALREADY_SUBSCRIBED` | `Already subscribed to appearance changes` |
| `nova:appearance:subscribe` | `UNAVAILABLE` | `Appearance change events are not available` |
| `nova:background:stay-alive` | `PERMISSION_DENIED` | `system:background:live permission required` |
| `nova:background:stay-alive` | `UNAVAILABLE` | `Sandbox not found` |
| `nova:badge:clear` | `PERMISSION_DENIED` | `system:badge permission required` |
| `nova:badge:set` | `INVALID_ARGS` | `count must be a number between 0 and 999` |
| `nova:badge:set` | `INVALID_ARGS` | `provide count (number 0-999) or text (1-4 characters)` |
| `nova:badge:set` | `INVALID_ARGS` | `text must be 1-4 characters after trimming` |
| `nova:badge:set` | `PERMISSION_DENIED` | `system:badge permission required` |
| `nova:badge:set` | `RATE_LIMITED` | `Max 30 badge updates per minute` |
| `nova:calendar:delete` | `INVALID_ID` | `id must be a non-empty string` |
| `nova:calendar:delete` | `PERMISSION_DENIED` | `calendar:delete permission required` |
| `nova:calendar:read` | `PERMISSION_DENIED` | `calendar:read permission required` |
| `nova:calendar:write` | `INVALID_EVENT` | `Event must have a title and a YYYY-MM-DD date` |
| `nova:calendar:write` | `PERMISSION_DENIED` | `calendar:write permission required` |
| `nova:clipboard:read` | `PERMISSION_DENIED` | `clipboard:read permission required for clipboard access` |
| `nova:clipboard:write` | `PERMISSION_DENIED` | `clipboard:write permission required for clipboard access` |
| `nova:contacts:delete` | `INVALID_ID` | `id must be a non-empty string` |
| `nova:contacts:delete` | `PERMISSION_DENIED` | `contacts:delete permission required` |
| `nova:contacts:read` | `PERMISSION_DENIED` | `contacts:read permission required` |
| `nova:contacts:write` | `INVALID_CONTACT` | `Contact must have at least a name` |
| `nova:contacts:write` | `PERMISSION_DENIED` | `contacts:write permission required` |
| `nova:context-menu:show` | `INVALID_ARGS` | `A context menu must contain a selectable item` |
| `nova:context-menu:show` | `INVALID_ARGS` | `A context menu requires finite coordinates and 1-100 items` |
| `nova:context-menu:show` | `INVALID_ARGS` | `Each context menu item must be an object` |
| `nova:context-menu:show` | `INVALID_ARGS` | `Invalid context menu item` |
| `nova:context-menu:show` | `PERMISSION_DENIED` | `sandbox:nested-webview permission required` |
| `nova:context-menu:show` | `UNAVAILABLE` | `Host context menus are unavailable` |
| `nova:data:backup` | `ERROR` | `Failed to back up app data` |
| `nova:data:export` | `ERROR` | `Failed to export app data` |
| `nova:data:export` | `INVALID_ARGS` | `keys is limited to 1000 entries per export` |
| `nova:data:export` | `INVALID_ARGS` | `provide keys (array of storage keys) or prefix (key prefix) — for everything, use nova:data:backup` |
| `nova:data:import` | `ERROR` | `Failed to import app data` |
| `nova:data:import` | `INVALID_ARGS` | `envelope kind mismatch: expected 'export', got '<kind>'` |
| `nova:data:import` | `INVALID_ARGS` | `envelope must be a data envelope produced by nova.data.export or nova.data.backup` |
| `nova:data:import` | `INVALID_ARGS` | `envelope.storage must be an object of key/value pairs` |
| `nova:data:import` | `POLICY_BLOCKED` | `envelope belongs to a different app — envelopes only restore into their own app` |
| `nova:data:restore` | `ERROR` | `Failed to restore app data` |
| `nova:data:restore` | `INVALID_ARGS` | `envelope kind mismatch: expected 'backup', got '<kind>'` |
| `nova:data:restore` | `INVALID_ARGS` | `envelope must be a data envelope produced by nova.data.export or nova.data.backup` |
| `nova:data:restore` | `INVALID_ARGS` | `envelope.storage must be an object of key/value pairs` |
| `nova:data:restore` | `POLICY_BLOCKED` | `envelope belongs to a different app — envelopes only restore into their own app` |
| `nova:device:camera` | `PERMISSION_DENIED` | `device:camera permission required` |
| `nova:device:geolocation` | `GEOLOCATION_ERROR` | `Geolocation error` |
| `nova:device:geolocation` | `GEOLOCATION_ERROR` | `Native location helper returned invalid JSON` |
| `nova:device:geolocation` | `GEOLOCATION_ERROR` | `Native location helper returned invalid coordinates` |
| `nova:device:geolocation` | `INVALID_ARGS` | `Geolocation options must be an object` |
| `nova:device:geolocation` | `INVALID_ARGS` | `Geolocation timeout must be a non-negative number` |
| `nova:device:geolocation` | `INVALID_ARGS` | `enableHighAccuracy must be a boolean` |
| `nova:device:geolocation` | `PERMISSION_DENIED` | `device:geolocation permission required` |
| `nova:device:geolocation` | `TIMEOUT` | `Geolocation request timed out` |
| `nova:device:geolocation` | `TIMEOUT` | `No native location fix was available within <ms> ms` |
| `nova:device:geolocation` | `UNAVAILABLE` | `Geolocation not available` |
| `nova:device:geolocation` | `UNAVAILABLE` | `Native location request failed` |
| `nova:device:microphone` | `PERMISSION_DENIED` | `device:microphone permission required` |
| `nova:dialog:open` | `INVALID_ARGS` | `accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")` |
| `nova:download` | `INVALID_ARGS` | `base64Data is not valid base64` |
| `nova:download` | `INVALID_ARGS` | `base64Data is required` |
| `nova:download` | `IO_ERROR` | `Failed to write file` |
| `nova:download` | `IO_ERROR` | `Save dialog failed` |
| `nova:download` | `TIMEOUT` | `Save dialog timed out` |
| `nova:download` | `UNAVAILABLE` | `Could not load fs module: <error>` |
| `nova:download` | `UNAVAILABLE` | `Node fs module not available in this context` |
| `nova:download` | `UNAVAILABLE` | `SystemDialogs not loaded` |
| `nova:email:open-link` | `ERROR` | `Could not open Browser` |
| `nova:email:open-link` | `INVALID_ARGS` | `A valid HTTP(S) URL is required` |
| `nova:email:open-link` | `INVALID_ARGS` | `Only credential-free HTTP(S) links can be opened` |
| `nova:email:open-link` | `PERMISSION_DENIED` | `Email link bridge denied` |
| `nova:email:open-link` | `UNAVAILABLE` | `Browser could not be opened` |
| `nova:events:subscribe` | `ALREADY_SUBSCRIBED` | `Already subscribed to '<event>'` |
| `nova:events:subscribe` | `INVALID_ARGS` | `Event '<event>' is not in the subscribable allowlist` |
| `nova:events:subscribe` | `INVALID_ARGS` | `event name is required` |
| `nova:events:subscribe` | `PERMISSION_DENIED` | `<permission> permission required to subscribe to '<event>'` |
| `nova:events:subscribe` | `PERMISSION_DENIED` | `system:events permission required` |
| `nova:events:subscribe` | `UNAVAILABLE` | `Event bus not available` |
| `nova:files:open` | `FILE_TOO_LARGE` | `Selected files are limited to 10 MB` |
| `nova:files:open` | `INVALID_ARGS` | `accept must be an array of at most 20 MIME types and/or file extensions (e.g. ".json")` |
| `nova:files:open` | `PERMISSION_DENIED` | `Selected file is outside this app\'s accessible files` |
| `nova:files:open` | `PICKER_ERROR` | `Could not open the selected file` |
| `nova:files:open` | `PICKER_ERROR` | `Selected files are limited to 10 MB` |
| `nova:files:open` | `UNAVAILABLE` | `File picker is not available` |
| `nova:files:open` | `UNSUPPORTED_TYPE` | `Selected file is not available as text` |
| `nova:files:save` | `INVALID_ARGS` | `Invalid file content` |
| `nova:files:save` | `INVALID_ARGS` | `content must be a string up to 10 MB` |
| `nova:files:save` | `PERMISSION_DENIED` | `Selected file is outside the accessible files` |
| `nova:files:save` | `PERMISSION_DENIED` | `Selected folder is outside the accessible files` |
| `nova:files:save` | `PICKER_ERROR` | `Could not save the selected file` |
| `nova:files:save` | `PICKER_ERROR` | `Saved files are limited to 10 MB` |
| `nova:files:save` | `UNAVAILABLE` | `File picker is not available` |
| `nova:files:save` | `UNAVAILABLE` | `User confirmation is required to overwrite a shared file` |
| `nova:fs:delete` | `NOT_FOUND` | `File not found` |
| `nova:fs:delete` | `PERMISSION_DENIED` | `Delete app-owned files directly; shared files must be selected by the user or require fs:access` |
| `nova:fs:delete` | `PROTECTED_LOCATION` | `System filesystem roots cannot be deleted` |
| `nova:fs:delete` | `UNAVAILABLE` | `User confirmation is required to delete a shared file` |
| `nova:fs:list` | `INVALID_OPERATION` | `Path is not a folder` |
| `nova:fs:list` | `NOT_FOUND` | `Folder not found` |
| `nova:fs:list` | `PERMISSION_DENIED` | `List app-owned files directly; shared files are available through the file picker or scoped media grants` |
| `nova:fs:mkdir` | `INVALID_ARGS` | `name is required` |
| `nova:fs:mkdir` | `NOT_FOUND` | `Parent folder not found` |
| `nova:fs:mkdir` | `PERMISSION_DENIED` | `Folders can only be created in app-owned storage unless fs:access is enabled` |
| `nova:fs:mkdir` | `PERMISSION_DENIED` | `shared:/media: roots cannot address app data` |
| `nova:fs:move` | `NOT_FOUND` | `Destination folder not found` |
| `nova:fs:move` | `NOT_FOUND` | `File not found` |
| `nova:fs:move` | `PERMISSION_DENIED` | `Destination folder is outside this app\'s data directory` |
| `nova:fs:move` | `PERMISSION_DENIED` | `Move app-owned files directly; shared files must be selected by the user or require fs:access` |
| `nova:fs:move` | `PERMISSION_DENIED` | `shared:/media: roots cannot address app data` |
| `nova:fs:move` | `UNAVAILABLE` | `User confirmation is required to move a shared file` |
| `nova:fs:read` | `NOT_FOUND` | `File or folder not found` |
| `nova:fs:read` | `PERMISSION_DENIED` | `App-owned files need no grant; shared files require a media read grant, a user-picked file, or fs:access` |
| `nova:fs:read` | `PERMISSION_DENIED` | `List app-owned files directly; shared files are available through the file picker or scoped media grants` |
| `nova:fs:rename` | `INVALID_ARGS` | `name is required` |
| `nova:fs:rename` | `NOT_FOUND` | `File not found` |
| `nova:fs:rename` | `PERMISSION_DENIED` | `Rename app-owned files directly; shared files must be selected by the user or require fs:access` |
| `nova:fs:rename` | `UNAVAILABLE` | `User confirmation is required to rename a shared file` |
| `nova:fs:stat` | `NOT_FOUND` | `File not found` |
| `nova:fs:stat` | `PERMISSION_DENIED` | `Shared file metadata requires fs:metadata or the matching media read grant` |
| `nova:fs:watch` | `INVALID_ARGS` | `path is required` |
| `nova:fs:watch` | `NOT_FOUND` | `File or folder not found` |
| `nova:fs:watch` | `PERMISSION_DENIED` | `fs:watch permission required` |
| `nova:fs:watch` | `PERMISSION_DENIED` | `watching requires the same access as reading: app-owned paths need no grant, shared paths need the nova:fs:read grants` |
| `nova:fs:watch` | `RATE_LIMITED` | `Max 8 watchers per app` |
| `nova:fs:write` | `INVALID_ARGS` | `Content is not JSON-serializable: <error>` |
| `nova:fs:write` | `INVALID_ARGS` | `content is required` |
| `nova:fs:write` | `INVALID_ARGS` | `path and content are required` |
| `nova:fs:write` | `INVALID_OPERATION` | `Cannot write to a folder` |
| `nova:fs:write` | `NOT_FOUND` | `Parent folder not found` |
| `nova:fs:write` | `NOT_FOUND` | `Selected file no longer exists` |
| `nova:fs:write` | `PERMISSION_DENIED` | `New files can only be created in app-owned storage unless fs:access is enabled` |
| `nova:fs:write` | `PERMISSION_DENIED` | `Write app-owned files directly; shared files must be selected by the user or require fs:access` |
| `nova:fs:write` | `PERMISSION_DENIED` | `shared:/media: roots cannot address app data` |
| `nova:fs:write` | `UNAVAILABLE` | `User confirmation is required to modify a shared file` |
| `nova:home:apps:launch` | `ERROR` | `Launch failed` |
| `nova:home:apps:launch` | `INVALID_ARGS` | `appId is required` |
| `nova:home:apps:launch` | `NOT_FOUND` | `App is not registered` |
| `nova:home:apps:launch` | `PERMISSION_DENIED` | `Developer Mode must be enabled to launch this app` |
| `nova:home:apps:launch` | `PERMISSION_DENIED` | `Only the currently selected Home app can launch apps` |
| `nova:home:apps:launch` | `PERMISSION_DENIED` | `system:app-launch permission required for this app` |
| `nova:home:apps:launch` | `RATE_LIMITED` | `Max 30 Home app launches per minute` |
| `nova:home:apps:launch` | `UNAVAILABLE` | `Window manager not available` |
| `nova:home:apps:list` | `PERMISSION_DENIED` | `Only the currently selected Home app can list apps` |
| `nova:home:apps:list` | `UNAVAILABLE` | `App registry not available` |
| `nova:home:openDefaultAppsSettings` | `ERROR` | `Failed to open Home settings` |
| `nova:home:openDefaultAppsSettings` | `PERMISSION_DENIED` | `Only the currently selected Home app can open Home settings` |
| `nova:home:openDefaultAppsSettings` | `RATE_LIMITED` | `Max 12 per minute` |
| `nova:home:openDefaultAppsSettings` | `UNAVAILABLE` | `Window manager not available` |
| `nova:ipc:broadcast` | `INVALID_ARGS` | `A valid broadcast action is required` |
| `nova:ipc:broadcast` | `INVALID_ARGS` | `IPC payload exceeds the 256 KB limit` |
| `nova:ipc:broadcast` | `INVALID_ARGS` | `IPC payload is not JSON-serializable: <error>` |
| `nova:ipc:broadcast` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:broadcast` | `RATE_LIMITED` | `Max 20 app broadcasts per minute` |
| `nova:ipc:broadcast:subscribe` | `PERMISSION_DENIED` | `Broadcast action must be declared in manifest.ipc.receives` |
| `nova:ipc:broadcast:subscribe` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:broadcast:subscribe` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:ipc:invoke` | `INVALID_ARGS` | `IPC payload exceeds the 256 KB limit` |
| `nova:ipc:invoke` | `INVALID_ARGS` | `IPC payload is not JSON-serializable: <error>` |
| `nova:ipc:invoke` | `INVALID_ARGS` | `targetAppId and a valid endpoint are required` |
| `nova:ipc:invoke` | `NOT_FOUND` | `Target app does not export this endpoint` |
| `nova:ipc:invoke` | `PERMISSION_DENIED` | `Target app has not enabled apps:communicate` |
| `nova:ipc:invoke` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:invoke` | `RATE_LIMITED` | `Max 20 app IPC calls per minute` |
| `nova:ipc:invoke` | `REMOTE_ERROR` | `An app sandbox closed before the IPC request completed` |
| `nova:ipc:invoke` | `REMOTE_ERROR` | `Target app did not respond before the IPC timeout` |
| `nova:ipc:invoke` | `UNAVAILABLE` | `Target endpoint is not running` |
| `nova:ipc:register` | `ALREADY_REGISTERED` | `Endpoint is already registered` |
| `nova:ipc:register` | `INVALID_ARGS` | `endpoint must be a valid service: or provider: name` |
| `nova:ipc:register` | `PERMISSION_DENIED` | `Endpoint is not declared in manifest.ipc.exports` |
| `nova:ipc:register` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:register` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:ipc:reply` | `NOT_FOUND` | `IPC request is no longer active` |
| `nova:ipc:reply` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:ipc:unregister` | `PERMISSION_DENIED` | `apps:communicate permission required` |
| `nova:mail:delete` | `INVALID_ARGS` | `uids array is required` |
| `nova:mail:delete` | `PERMISSION_DENIED` | `mail:delete permission required` |
| `nova:mail:delete` | `UNAVAILABLE` | `Mail delete request failed` |
| `nova:mail:read` | `INVALID_ARGS` | `query is required for action "search"` |
| `nova:mail:read` | `INVALID_ARGS` | `uid is required for action "message"` |
| `nova:mail:read` | `PERMISSION_DENIED` | `mail:read permission required` |
| `nova:mail:read` | `UNAVAILABLE` | `Mail read request failed` |
| `nova:mail:send` | `INVALID_ARGS` | `smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)` |
| `nova:mail:send` | `INVALID_ARGS` | `to is required` |
| `nova:mail:send` | `PERMISSION_DENIED` | `mail:send permission required` |
| `nova:mail:send` | `UNAVAILABLE` | `Send failed` |
| `nova:mail:send` | `UNAVAILABLE` | `Send request failed` |
| `nova:mail:session` | `INVALID_ARGS` | `Plaintext connections are not supported` |
| `nova:mail:session` | `INVALID_ARGS` | `Unknown session action` |
| `nova:mail:session` | `INVALID_ARGS` | `type, host, user and pass are required` |
| `nova:mail:session` | `PERMISSION_DENIED` | `mail:write permission required` |
| `nova:mail:session` | `UNAVAILABLE` | `Connect failed (<status>)` |
| `nova:mail:session` | `UNAVAILABLE` | `Disconnect failed (<status>)` |
| `nova:mail:session` | `UNAVAILABLE` | `Mail session request failed` |
| `nova:mail:session` | `UNAVAILABLE` | `Restore failed (<status>)` |
| `nova:mail:write` | `INVALID_ARGS` | `dest is required for op "move"` |
| `nova:mail:write` | `INVALID_ARGS` | `html string is required for action "preview"` |
| `nova:mail:write` | `INVALID_ARGS` | `uids array is required` |
| `nova:mail:write` | `PERMISSION_DENIED` | `mail:write permission required` |
| `nova:mail:write` | `UNAVAILABLE` | `Mail batch request failed` |
| `nova:mail:write` | `UNAVAILABLE` | `Mail write request failed` |
| `nova:mail:write` | `UNAVAILABLE` | `Preview request failed` |
| `nova:media:query` | `INTERNAL_ERROR` | `Media query limit must be a positive integer` |
| `nova:media:query` | `INTERNAL_ERROR` | `Media query offset must be a non-negative integer` |
| `nova:media:query` | `INTERNAL_ERROR` | `Media query options must be an object` |
| `nova:media:query` | `INTERNAL_ERROR` | `Media type must be all, image, audio, or video` |
| `nova:media:query` | `INVALID_ARGS` | `type must be all, image, audio, or video` |
| `nova:media:query` | `PERMISSION_DENIED` | `Media queries require a matching media-read grant, fs:metadata, or fs:access` |
| `nova:media:query` | `UNAVAILABLE` | `NovaByte MediaStore is unavailable` |
| `nova:nested-webview` | `INTERNAL_ERROR` | `Webview operation failed` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid nested webview bounds` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid nested webview id` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid page-find query or options` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid stop-finding action` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid user-agent string` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid webview script` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid zoom factor` |
| `nova:nested-webview` | `INVALID_ARGS` | `Invalid zoom mode` |
| `nova:nested-webview` | `INVALID_ARGS` | `Unsupported nested webview operation` |
| `nova:nested-webview` | `NOT_FOUND` | `Nested webview does not exist` |
| `nova:nested-webview` | `NOT_FOUND` | `Popup request has expired` |
| `nova:nested-webview` | `NOT_FOUND` | `Popup request or nested webview does not exist` |
| `nova:nested-webview` | `PERMISSION_DENIED` | `Attribute is not available on nested webviews` |
| `nova:nested-webview` | `PERMISSION_DENIED` | `The app needs the matching network permission to navigate this webview` |
| `nova:nested-webview` | `PERMISSION_DENIED` | `sandbox:nested-webview permission required` |
| `nova:nested-webview` | `UNAVAILABLE` | `<command> is not supported by this webview` |
| `nova:nested-webview` | `UNAVAILABLE` | `App window is unavailable` |
| `nova:nested-webview` | `UNAVAILABLE` | `NovaByte System Webview service is unavailable` |
| `nova:nested-webview` | `UNAVAILABLE` | `Page find is not supported by this webview` |
| `nova:nested-webview` | `UNAVAILABLE` | `User-agent overrides are not supported by this webview` |
| `nova:net:fetch` | `INVALID_ARGS` | `Cloud metadata endpoints are not reachable from apps` |
| `nova:net:fetch` | `INVALID_ARGS` | `HTTPS is required for external network requests` |
| `nova:net:fetch` | `INVALID_ARGS` | `Invalid URL` |
| `nova:net:fetch` | `INVALID_ARGS` | `Invalid base64 request body` |
| `nova:net:fetch` | `INVALID_ARGS` | `Method not allowed: <method>` |
| `nova:net:fetch` | `INVALID_ARGS` | `Only http and https URLs are allowed` |
| `nova:net:fetch` | `INVALID_ARGS` | `Unsupported request body encoding` |
| `nova:net:fetch` | `INVALID_ARGS` | `url is required` |
| `nova:net:fetch` | `NETWORK_ERROR` | `Proxy request failed (<status>)` |
| `nova:net:fetch` | `PAYLOAD_TOO_LARGE` | `Binary request body exceeds the 16 MiB limit` |
| `nova:net:fetch` | `PAYLOAD_TOO_LARGE` | `Response exceeds the 8388608 byte limit` |
| `nova:net:fetch` | `PERMISSION_DENIED` | `<permission> permission required` |
| `nova:net:fetch` | `PERMISSION_DENIED` | `Direct access to host API routes is not available to apps — use the nova IPC bridge instead` |
| `nova:net:fetch` | `TIMEOUT` | `Request timed out after 15000 ms` |
| `nova:net:fetch` | `TIMEOUT / NETWORK_ERROR` | `Request timed out after 15000 ms` |
| `nova:net:fetch` | `VPN_ROUTE_DENIED` | `Internal destinations are unavailable while this app VPN is active` |
| `nova:net:fetch` | `VPN_ROUTE_UNAVAILABLE` | `Cannot authenticate this app to the VPN network proxy` |
| `nova:net:websocket` | `CONNECT_FAILED` | `WebSocket closed before opening` |
| `nova:net:websocket` | `CONNECT_FAILED` | `WebSocket connection failed before opening` |
| `nova:net:websocket` | `INVALID_ARGS` | `Cloud metadata endpoints are not reachable from apps` |
| `nova:net:websocket` | `INVALID_ARGS` | `Credentials in WebSocket URLs are not allowed` |
| `nova:net:websocket` | `INVALID_ARGS` | `Invalid WebSocket URL` |
| `nova:net:websocket` | `INVALID_ARGS` | `Only ws and wss URLs are allowed` |
| `nova:net:websocket` | `INVALID_ARGS` | `Unknown error` |
| `nova:net:websocket` | `INVALID_ARGS` | `WSS is required for external WebSocket connections` |
| `nova:net:websocket` | `INVALID_ARGS` | `url is required` |
| `nova:net:websocket` | `PERMISSION_DENIED` | `net:internal permission required for private or first-party WebSocket destinations` |
| `nova:net:websocket` | `PERMISSION_DENIED` | `net:websocket permission required` |
| `nova:net:websocket` | `RESOURCE_LIMIT` | `An app may have at most 4 open WebSockets` |
| `nova:net:websocket` | `TIMEOUT` | `WebSocket did not open within 10000 ms` |
| `nova:net:websocket` | `UNAVAILABLE` | `WebSocket not supported` |
| `nova:net:websocket` | `VPN_ROUTE_DENIED` | `Internal destinations are unavailable while this app VPN is active` |
| `nova:net:websocket` | `VPN_ROUTE_UNAVAILABLE` | `Could not establish this WebSocket through the active VPN` |
| `nova:net:ws:send` | `INVALID_ARGS` | `wsId is required` |
| `nova:net:ws:send` | `INVALID_STATE` | `Failed to send` |
| `nova:net:ws:send` | `INVALID_STATE` | `WebSocket is not open` |
| `nova:net:ws:send` | `NOT_FOUND` | `WebSocket connection not found` |
| `nova:net:ws:send` | `PAYLOAD_TOO_LARGE` | `WebSocket frame exceeds 1048576 bytes` |
| `nova:net:ws:send` | `RATE_LIMITED` | `An app may send at most 30 WebSocket frames per second` |
| `nova:net:ws:send` | `UNAVAILABLE` | `WebSocket not supported` |
| `nova:notifications:cancel` | `INVALID_ARGS` | `either tag or id is required` |
| `nova:notifications:cancel` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:cancel` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:cancelAll` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:cancelAll` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:clear` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:clear` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:consumeActions` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:consumeActions` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:createChannel` | `INVALID_ARGS` | `channel id must match /^[a-zA-Z0-9_-]+$/ and be <= 64 chars` |
| `nova:notifications:createChannel` | `INVALID_ARGS` | `channel requires a non-empty name (<= 60 chars)` |
| `nova:notifications:createChannel` | `LIMIT_REACHED` | `Max 32 channels per app` |
| `nova:notifications:createChannel` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:createChannel` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:post` | `INVALID_ARGS` | `Unknown notification channel '<channelId>' — create it first (nova:notifications:createChannel) or declare notifications.channels in the manifest` |
| `nova:notifications:post` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:post` | `RATE_LIMITED` | `Max 10 notification posts per minute` |
| `nova:notifications:post` | `RATE_LIMITED` | `Max 60 notification updates per minute` |
| `nova:notifications:post` | `UNAVAILABLE` | `Notification service not available` |
| `nova:notifications:show` | `PERMISSION_DENIED` | `device:notifications permission required` |
| `nova:notifications:show` | `RATE_LIMITED` | `Max 10 notifications per minute` |
| `nova:notifications:show` | `UNAVAILABLE` | `Notification service not available` |
| `nova:open-url` | `ERROR` | `Could not open the OS default browser app` |
| `nova:open-url` | `INVALID_ARGS` | `A valid HTTP(S) URL is required` |
| `nova:open-url` | `INVALID_ARGS` | `Only credential-free HTTP(S) links can be opened` |
| `nova:open-url` | `RATE_LIMITED` | `Max 30 browser windows per minute` |
| `nova:open-url` | `UNAVAILABLE` | `No default browser app could be opened` |
| `nova:open-url` | `UNAVAILABLE` | `OS URL service not available` |
| `nova:open-with` | `ERROR` | `Could not open the file chooser` |
| `nova:open-with` | `INVALID_ARGS` | `A fileId is required` |
| `nova:open-with` | `NOT_FOUND` | `File is unavailable to this app` |
| `nova:open-with` | `UNAVAILABLE` | `Open with chooser is unavailable` |
| `nova:overlay:show` | `CANCELLED` | `Overlay was closed before rendering completed` |
| `nova:overlay:show` | `INVALID_ARGS` | `Overlay HTML and CSS must be strings within the size limits` |
| `nova:overlay:show` | `INVALID_ARGS` | `Overlay bounds require finite coordinates and positive dimensions` |
| `nova:overlay:show` | `PERMISSION_DENIED` | `sandbox:nested-webview permission required` |
| `nova:overlay:show` | `RENDER_FAILED` | `Could not load the host overlay document` |
| `nova:overlay:show` | `RENDER_FAILED` | `Could not render app overlay` |
| `nova:overlay:show` | `RENDER_FAILED` | `Timed out while loading the host overlay` |
| `nova:overlay:show` | `SANITIZE_FAILED` | `Could not sanitize overlay HTML` |
| `nova:overlay:show` | `UNAVAILABLE` | `Host app overlays are unavailable` |
| `nova:permission-rate-limited` | `ERROR` | `Rate limit check failed` |
| `nova:permission-rate-limited` | `INVALID_ARGS` | `permission is required` |
| `nova:push:register` | `PERMISSION_DENIED` | `push:receive permission required` |
| `nova:push:unregister` | `PERMISSION_DENIED` | `push:receive permission required` |
| `nova:ready` | `UNAVAILABLE` | `No app context for ready handshake` |
| `nova:reg:delete` | `PERMISSION_DENIED` | `key ACL denies write: <reason>` |
| `nova:reg:export` | `PERMISSION_DENIED` | `key ACL denies read: <reason>` |
| `nova:reg:get` | `PERMISSION_DENIED` | `HKNS/security is only readable with registry.system` |
| `nova:reg:get` | `PERMISSION_DENIED` | `key ACL denies read: <reason>` |
| `nova:reg:import` | `PERMISSION_DENIED` | `key ACL denies write: <reason>` |
| `nova:reg:list` | `PERMISSION_DENIED` | `key ACL denies read: <reason>` |
| `nova:reg:set` | `PERMISSION_DENIED` | `HKND requires Developer Mode` |
| `nova:reg:set` | `PERMISSION_DENIED` | `HKNS/security is only writable with registry.system` |
| `nova:reg:set` | `PERMISSION_DENIED` | `key ACL denies write: <reason>` |
| `nova:reg:set` | `PERMISSION_DENIED` | `unsupported hive` |
| `nova:reg:set` | `PERMISSION_DENIED` | `writing HKNU requires registry.system` |
| `nova:request-permission` | `ERROR` | `Permission request failed` |
| `nova:request-permission` | `INVALID_ARGS` | `permission is required` |
| `nova:secrets:delete` | `PERMISSION_DENIED` | `secrets:store permission required` |
| `nova:secrets:get` | `PERMISSION_DENIED` | `secrets:store permission required` |
| `nova:secrets:keys` | `PERMISSION_DENIED` | `secrets:store permission required` |
| `nova:secrets:set` | `INVALID_ARGS` | `invalid appId` |
| `nova:secrets:set` | `INVALID_ARGS` | `secret key must be 1-128 characters with no control characters` |
| `nova:secrets:set` | `INVALID_ARGS` | `secret value is limited to 8192 bytes` |
| `nova:secrets:set` | `INVALID_ARGS` | `secret value must be a string` |
| `nova:secrets:set` | `PERMISSION_DENIED` | `secrets:store permission required` |
| `nova:secrets:set` | `RATE_LIMITED` | `Max 64 secrets per app` |
| `nova:settings:get` | `INVALID_ARGS` | `key is required` |
| `nova:settings:get` | `PERMISSION_DENIED` | `Settings key '<key>' is not readable by apps` |
| `nova:settings:get` | `PERMISSION_DENIED` | `system:info permission required` |
| `nova:settings:set` | `INVALID_ARGS` | `Unknown wallpaperId '<value>' — use a preset id (see WallpaperService.getPresets()) or null to clear` |
| `nova:settings:set` | `INVALID_ARGS` | `customWallpaper must be a string image URL (data: URL) or null to clear` |
| `nova:settings:set` | `INVALID_ARGS` | `wallpaperId must be a preset id string (stock-blue, stock-dark, …) or null` |
| `nova:share` | `INVALID_ARGS` | `Share requires text, a URL, or a readable file; text is limited to 4000 characters` |
| `nova:share` | `INVALID_ARGS` | `fileId must be a string up to 200 characters` |
| `nova:share` | `INVALID_ARGS` | `url must be a credential-free HTTP(S) URL` |
| `nova:share` | `NOT_FOUND` | `File is unavailable to this app` |
| `nova:share` | `PAYLOAD_TOO_LARGE` | `Shared files are limited to 25 MiB` |
| `nova:share` | `PERMISSION_DENIED` | `The app cannot read this file` |
| `nova:share` | `RATE_LIMITED` | `Max 5 share sheets per minute` |
| `nova:share` | `UNAVAILABLE` | `Share sheet is not available` |
| `nova:speech:start` | `INVALID_ARGS` | `sessionId is required` |
| `nova:speech:start` | `LANGUAGE_UNSUPPORTED` | `Only English speech recognition is installed` |
| `nova:speech:start` | `PERMISSION_DENIED` | `device:microphone permission required` |
| `nova:speech:start` | `RESOURCE_LIMIT` | `Speech recognition is already in use` |
| `nova:speech:start` | `UNAVAILABLE` | `<spawn error message, else Speech recognizer could not start>` |
| `nova:tts:speak` | `INVALID_ARGS` | `utteranceId is required`, `text is required`, or `text is limited to 20000 characters` |
| `nova:tts:speak` | `RESOURCE_LIMIT` | `Too many utterances are queued` |
| `nova:tts:speak` | `UNAVAILABLE` | `No speech engine is installed` |
| `nova:storage:clear` | `ERROR` | `Unknown error` |
| `nova:storage:delete` | `ERROR` | `Unknown error` |
| `nova:storage:delete` | `INVALID_ARGS` | `Invalid storage key` |
| `nova:storage:get` | `INVALID_ARGS` | `Invalid storage key` |
| `nova:storage:get` | `STORAGE_READ_FAILED` | `Could not read app storage: <error>` |
| `nova:storage:keys` | `ERROR` | `Unknown error` |
| `nova:storage:set` | `INVALID_ARGS` | `Invalid storage key` |
| `nova:storage:set` | `INVALID_ARGS` | `Value is not JSON-serializable: <error>` |
| `nova:storage:set` | `STORAGE_FULL` | `Account storage quota exceeded` |
| `nova:storage:set` | `STORAGE_FULL` | `Failed to write to storage` |
| `nova:storage:set` | `STORAGE_FULL` | `Storage quota exceeded` |
| `nova:storage:set` | `STORAGE_FULL` | `Value exceeds 5242880 byte limit` |
| `nova:storage:set` | `STORAGE_QUOTA_UNAVAILABLE` | `The active account storage quota is invalid.` |
| `nova:storage:set` | `STORAGE_QUOTA_UNAVAILABLE` | `The active account storage quota is unavailable.` |
| `nova:storage:usage` | `ERROR` | `Unknown error` |
| `nova:sysdialog:open` | `DIALOG_ERROR` | `Dialog failed` |
| `nova:sysdialog:open` | `DIALOG_ERROR` | `Selected files are limited to 10 MB` |
| `nova:sysdialog:open` | `INVALID_ARGS` | `accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")` |
| `nova:sysdialog:open` | `LIMIT_REACHED` | `Multi-select is limited to 25 files per pick` |
| `nova:sysdialog:open` | `PERMISSION_DENIED` | `Selected file is outside this app\'s accessible files` |
| `nova:sysdialog:open` | `UNAVAILABLE` | `SystemDialogs not loaded` |
| `nova:sysdialog:save` | `INVALID_ARGS` | `accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")` |
| `nova:sysdialog:save` | `PERMISSION_DENIED` | `Selected file is outside the accessible files` |
| `nova:sysdialog:save` | `PERMISSION_DENIED` | `Selected folder is outside the accessible files` |
| `nova:sysdialog:save` | `UNAVAILABLE` | `SystemDialogs not loaded` |
| `nova:sysdialog:save` | `UNAVAILABLE` | `User confirmation is required to overwrite a shared file` |
| `nova:sysdialog:save` | `WRITE_ERROR` | `Failed to write file` |
| `nova:sysdialog:save` | `WRITE_ERROR` | `Saved files are limited to 10 MB` |
| `nova:system:info` | `PERMISSION_DENIED` | `system:info permission required` |
| `nova:vpn:register` | `INVALID_ARGS` | `config must be a WireGuard profile string` |
| `nova:vpn:register` | `PERMISSION_DENIED` | `vpn:provider permission required` |
| `nova:vpn:register` | `VPN_ENFORCEMENT_UNAVAILABLE` | `Could not enforce the VPN network boundary for this app` |
| `nova:vpn:register` | `VPN_PROVIDER_ERROR` | `Only installed sandboxed NovaApps can provide a device VPN.` |
| `nova:vpn:register` | `VPN_PROVIDER_ERROR` | `Provide a WireGuard configuration under 16 KiB.` |
| `nova:vpn:register` | `VPN_PROVIDER_ERROR` | `The app must be granted vpn:provider before registering a VPN.` |
| `nova:vpn:remove` | `PERMISSION_DENIED` | `vpn:provider permission required` |
| `nova:vpn:status` | `PERMISSION_DENIED` | `vpn:provider permission required` |
| `nova:wallpaper:set` | `INVALID_ARGS` | `Unknown wallpaperId '<value>' — use a preset id (see WallpaperService.getPresets()) or null to clear` |
| `nova:wallpaper:set` | `INVALID_ARGS` | `customWallpaper must be a string image URL (data: URL) or null to clear` |
| `nova:wallpaper:set` | `INVALID_ARGS` | `key must be 'wallpaperId' or 'customWallpaper'` |
| `nova:wallpaper:set` | `INVALID_ARGS` | `wallpaperId must be a preset id string (stock-blue, stock-dark, …) or null` |
| `nova:window:getState` | `NOT_FOUND` | `Window not found` |
| `nova:mail:read` | `UNAVAILABLE` | `No email account connected — open the Email app and connect an account first` |
| `nova:mail:write` | `UNAVAILABLE` | `No email account connected — open the Email app and connect an account first` |
| `nova:mail:send` | `UNAVAILABLE` | `No email account connected — open the Email app and connect an account first` |
| `nova:mail:delete` | `UNAVAILABLE` | `No email account connected — open the Email app and connect an account first` |

| `nova:app:install` | `MALICIOUS_PACKAGE` | `File "<relPath>" was flagged by scanner rule "<rule>" and installation was blocked: matched a pattern associated with malicious files` |
| `nova:clipboard:write` | `CLIPBOARD_UNAVAILABLE` | `Could not write to the system clipboard: <error>` |
| `nova:reg:get` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:set` | `INVALID_ARGS` | `value is required (null is only valid for REG_JSON)` |
| `nova:reg:set` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:delete` | `INVALID_ARGS` | `path must name a value or key` |
| `nova:reg:delete` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:list` | `NOT_FOUND` | `no such key: <path>` |
| `nova:reg:list` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:export` | `UNAVAILABLE` | `Registry service not available` |
| `nova:reg:import` | `INVALID_ARGS` | `import needs a target key path` |
| `nova:reg:import` | `UNAVAILABLE` | `Registry service not available` |
| `nova:settings:set` | `INVALID_ARGS` | `key is required` |
| `nova:settings:set` | `PERMISSION_DENIED` | `system:settings permission required` |
| `nova:settings:set` | `PERMISSION_DENIED` | `Settings key '<key>' is not writable by apps` |
| `nova:settings:set` | `UNAVAILABLE` | `Settings service not available` |
| `nova:settings:set` | `POLICY_BLOCKED` | `Wallpaper changes are disabled by system policy` |
| `nova:wallpaper:set` | `UNAVAILABLE` | `Settings service not available` |
| `nova:wallpaper:set` | `POLICY_BLOCKED` | `Wallpaper changes are disabled by system policy` |

| `nova:data:import` | `INVALID_ARGS` | `envelope checksum mismatch — the data is corrupt or was modified` |
| `nova:data:restore` | `INVALID_ARGS` | `envelope checksum mismatch — the data is corrupt or was modified` |

| `nova:app:protocol` | — | push channel only (no `respondError` call sites); see §6 |
| `nova:auth:verify` | `RATE_LIMITED` | `Max 5 authentication verifications per minute` |
| `nova:auth:verify` | `UNAVAILABLE` | `Auth verification dialog is unavailable` |
| `nova:auth:verify` | `UNAVAILABLE` | `Session re-verification is unavailable` |
| `nova:background:startTask` | `PERMISSION_DENIED` | `system:background:task permission required` |
| `nova:background:startTask` | `RESOURCE_LIMIT` | `An app may run at most 4 background tasks` |
| `nova:background:startTask` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:background:stopTask` | `PERMISSION_DENIED` | `system:background:task permission required` |
| `nova:background:stopTask` | `INVALID_ARGS` | `taskId is required` |
| `nova:device:geolocation:watch` | `PERMISSION_DENIED` | `device:geolocation:background permission required` |
| `nova:device:geolocation:watch` | `RESOURCE_LIMIT` | `An app may have at most 1 active geolocation watch` |
| `nova:device:geolocation:watch` | `INVALID_ARGS` | `intervalMs must be a number of milliseconds` |
| `nova:device:geolocation:watch` | `INVALID_ARGS` | `enableHighAccuracy must be a boolean` |
| `nova:device:geolocation:watch` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:device:geolocation:unwatch` | `PERMISSION_DENIED` | `device:geolocation:background permission required` |
| `nova:device:geolocation:addGeofence` | `PERMISSION_DENIED` | `device:geolocation:background permission required` |
| `nova:device:geolocation:addGeofence` | `INVALID_ARGS` | `latitude (-90..90) and longitude (-180..180) are required numbers` |
| `nova:device:geolocation:addGeofence` | `INVALID_ARGS` | `geofence radius must be at least 50 meters` |
| `nova:device:geolocation:addGeofence` | `RESOURCE_LIMIT` | `Max 16 geofences per app` |
| `nova:device:geolocation:addGeofence` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:device:geolocation:removeGeofence` | `PERMISSION_DENIED` | `device:geolocation:background permission required` |
| `nova:device:geolocation:removeGeofence` | `INVALID_ARGS` | `geofenceId is required` |
| `nova:display:getAll` | — | no error branch (geometry facts only) |
| `nova:fs:retainHandle` | `PERMISSION_DENIED` | `fs:persist-handles permission required` |
| `nova:fs:retainHandle` | `INVALID_ARGS` | `id is required` |
| `nova:fs:retainHandle` | `INVALID_ARGS` | `Only files picked by the user in this session can be retained` |
| `nova:fs:retainHandle` | `RATE_LIMITED` | `Max 32 retained file handles per app` |
| `nova:fs:listHandles` | `PERMISSION_DENIED` | `fs:persist-handles permission required` |
| `nova:fs:releaseHandle` | `PERMISSION_DENIED` | `fs:persist-handles permission required` |
| `nova:fs:releaseHandle` | `INVALID_ARGS` | `handleId is required` |
| `nova:fs:trash:list` | `PERMISSION_DENIED` | `fs:trash permission required` |
| `nova:fs:trash:list` | `UNAVAILABLE` | `Trash is unavailable` |
| `nova:fs:trash:restore` | `PERMISSION_DENIED` | `fs:trash permission required` |
| `nova:fs:trash:restore` | `INVALID_ARGS` | `id is required` |
| `nova:fs:trash:restore` | `NOT_FOUND` | `File is not in Trash` |
| `nova:fs:trash:restore` | `UNAVAILABLE` | `Trash is unavailable` |
| `nova:fs:trash:restore` | `ERROR` | `Restore failed` |
| `nova:fs:trash:empty` | `PERMISSION_DENIED` | `fs:trash permission required` |
| `nova:fs:trash:empty` | `UNAVAILABLE` | `Trash is unavailable` |
| `nova:fs:trash:empty` | `UNAVAILABLE` | `User confirmation is required to empty Trash` |
| `nova:fs:trash:empty` | `ERROR` | `Emptying Trash failed` |
| `nova:media:getDisplayMedia` | `PERMISSION_DENIED` | `device:screen-capture permission required` |
| `nova:media:getDisplayMedia` | `UNAVAILABLE` | `Screen capture picker is unavailable` |
| `nova:media:getDisplayMedia` | `ERROR` | `Screen capture picker failed` |
| `nova:media:getSystemAudio` | `PERMISSION_DENIED` | `device:audio-loopback permission required` |
| `nova:media:getSystemAudio` | `UNAVAILABLE` | `System audio loopback is unavailable` |
| `nova:media:getSystemAudio` | `UNAVAILABLE` | `Screen capture picker is unavailable` |
| `nova:media:getSystemAudio` | `ERROR` | `System audio capture failed` |
| `nova:shortcuts:register` | `PERMISSION_DENIED` | `system:shortcuts:global permission required` |
| `nova:shortcuts:register` | `INVALID_ARGS` | `A global shortcut needs a valid accelerator like Ctrl+Alt+P with at least one non-modifier key` |
| `nova:shortcuts:register` | `INVALID_ARGS` | `Reserved OS keys cannot be used in global shortcuts` |
| `nova:shortcuts:register` | `RESOURCE_LIMIT` | `An app may register at most 16 global shortcuts` |
| `nova:shortcuts:register` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:shortcuts:register` | `HOTKEY_UNAVAILABLE` | `The OS refused the global hotkey <accelerator>; it may already be taken by another app` |
| `nova:shortcuts:unregister` | `PERMISSION_DENIED` | `system:shortcuts:global permission required` |
| `nova:tray:create` | `PERMISSION_DENIED` | `system:tray permission required` |
| `nova:tray:create` | `RESOURCE_LIMIT` | `An app may have at most 1 tray icon` |
| `nova:tray:create` | `INVALID_ARGS` | `Tray menus are limited to 32 items with unique id/label entries` |
| `nova:tray:update` | `PERMISSION_DENIED` | `system:tray permission required` |
| `nova:tray:update` | `NOT_FOUND` | `No tray icon is registered for this app` |
| `nova:tray:update` | `INVALID_ARGS` | `Tray menus are limited to 32 items with unique id/label entries` |
| `nova:tray:remove` | `PERMISSION_DENIED` | `system:tray permission required` |
| `nova:widgets:update` | `PERMISSION_DENIED` | `system:widgets permission required` |
| `nova:widgets:update` | `RATE_LIMITED` | `Max 30 widget updates per minute` |
| `nova:widgets:update` | `INVALID_ARGS` | `Widget HTML is required, limited to 100000 characters, and must survive sanitization` |
| `nova:widgets:update` | `RESOURCE_LIMIT` | `An app may have at most 4 widgets` |
| `nova:widgets:update` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:widgets:remove` | `PERMISSION_DENIED` | `system:widgets permission required` |
| `nova:window:create` | `RESOURCE_LIMIT` | `An app may have at most 8 open windows` |
| `nova:window:create` | `UNAVAILABLE` | `Window manager not available` |
| `nova:window:create` | `UNAVAILABLE` | `Window could not be created` |
| `nova:window:create` | `ERROR` | `Window creation failed` |
| `nova:window:setPosition` | `INVALID_ARGS` | `x and y must be finite numbers` |
| `nova:window:setPosition` | `NOT_FOUND` | `Window not found` |
| `nova:window:setPosition` | `PERMISSION_DENIED` | `That window belongs to another app` |
| `nova:window:setPosition` | `INVALID_OPERATION` | `Unmaximize the window before setting its position` |
| `nova:window:setPosition` | `UNAVAILABLE` | `Window manager not available` |
| `nova:autofill:registerProvider` | `PERMISSION_DENIED` | `system:autofill permission required` |
| `nova:autofill:registerProvider` | `INVALID_ARGS` | `types must be a non-empty subset of password, passkey, card, address` |
| `nova:autofill:registerProvider` | `UNAVAILABLE` | `App sandbox is not active` |
| `nova:autofill:reply` | `PERMISSION_DENIED` | `system:autofill permission required` |
| `nova:autofill:reply` | `INVALID_ARGS` | `callId is required` |
| `nova:autofill:reply` | `INVALID_ARGS` | `fields must be an object of at most 32 string values of at most 4096 characters` |
| `nova:autofill:reply` | `INVALID_ARGS` | `suggestions must be an array of 1 to 16 items of {id?, title?, subtitle?, fields}` |
| `nova:autofill:reply` | `NOT_FOUND` | `Autofill query is no longer active` |
| `nova:window:setAlwaysOnTop` | `INVALID_ARGS` | `alwaysOnTop must be a boolean` |
| `nova:window:setPointerLock` | `INVALID_ARGS` | `locked must be a boolean` |
| `nova:permissions:query` | `INVALID_ARGS` | `permission is required` |
| `nova:permissions:query` | `UNAVAILABLE` | `Permission manager not available` |
| `nova:permissions:query` | `ERROR` | `Permission query failed` |

---
