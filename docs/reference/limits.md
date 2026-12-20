# 7. Rate limits & quotas — consolidated

Rate limits and default budgets are listed below. Some limits may vary by app configuration.

## 7.1 Storage & data

| Area | Limit | Value | Notes |
|---|---|---|---|
| App storage quota | per (owner, app) | **256 MiB** (clamp 1 MiB – 2 GiB) | `STORAGE_FULL` `Storage quota exceeded` |
| Per-user ceiling | per user | **2 GiB** | `Account storage quota exceeded`, also `STORAGE_FULL` |
| Per-value cap | `nova:storage:set`, data restore/import | **5 MiB** (5,242,880 bytes) | `Value exceeds 5242880 byte limit`; per-key failures in data restore reported via `failedKeys` |
| Storage key format | `nova:storage:*` | `/^[\w\-. ]+$/` (no length cap) | slashes/colons rejected |
| Data export selector | `nova:data:export` | `keys` ≤ **1000** entries (or one `prefix`) | `keys is limited to 1000 entries per export` |
| Secrets | per app / value / key | **64 secrets**, **8 KB** per value (UTF-8), **128-character** keys | A new secret beyond the limit is rejected; replacing an existing key is allowed. |

## 7.2 IPC & networking

| Area | Limit | Value | Notes |
|---|---|---|---|
| IPC payload | app-ipc invoke/broadcast/reply data | **256 KB** (configurable from 1 KB to 8 MB) | `PAYLOAD_TOO_LARGE` `IPC payload exceeds the N KB limit` |
| App-IPC rate | per `(appId:type)` | **20/min** (invoke and broadcast tracked separately) | `Max 20 app IPC calls per minute` / `Max 20 app broadcasts per minute` |
| App-IPC invoke timeout | per request | **25 s** | `REMOTE_ERROR` `Target app did not respond before the IPC timeout` |
| IPC reply error strings | truncation | **500 chars** | |
| HTTP request body | `nova:net:fetch` | **16 MiB** (clamp 64 KB – 64 MiB) | base64 bodies decoded then measured; `PAYLOAD_TOO_LARGE` |
| XHR body cap | per request | **16 MiB** by default | Oversized requests reject rather than being truncated. |
| HTTP response body | bridged fetch | **8 MiB** max (stream-checked) | |
| App fetch timeout | `nova:net:fetch` | **15 s** | |
| Interactive timeout | Interactive operations | **10 min** | |
| WebSocket resources | per app | **4 open sockets**, 1 MiB frame, 30 sends/s, 10 s open timeout | |

## 7.3 Notifications

| Area | Limit | Value |
|---|---|---|
| New posts | per app | **10/min** (`Max 10 notifications per minute` / `Max 10 notification posts per minute`) |
| Tagged updates | per app | **60/min** (`Max 60 notification updates per minute`) — split so progress bars don't trip the spam limit |
| Channels | per app | **32** (`Max 32 channels per app`); channel id ≤ 64 (`^[a-zA-Z0-9_-]+$`), name ≤ 60; importance locked at creation |
| Title / body / actionLabel | per notification | **120 / 500 / 40** chars |
| Actions | per notification | **3** (id slug ≤ 40, label ≤ 40); function-typed actions dropped |
| Progress | per notification | Value from 0 to `max`; `max` is capped at **100000**. |
| Tag | per notification | ≤ 64 |
| Pending action clicks | per app | **20** |
| Stored / rendered | global | **100 stored / 50 rendered** |
| Icons | allowlist | 22 ids (§5.17) |
| Toast dwell | by importance | low = silent panel-only, default = 4 s, high = 8 s; actions force ≥ 8 s |

## 7.4 UI surfaces

| Area | Limit | Value |
|---|---|---|
| Taskbar badge | per app | **30/min** (`Max 30 badge updates per minute`); count **0–999** (0 = clear), text **1–4 chars** |
| Share sheets | per app | **5/min** (`Max 5 share sheets per minute`); text ≤ **4000** chars, title ≤ 120 |
| Share targets in sheet | per sheet | **6** (`SHARE_TARGET_SHEET_MAX`); inbound queue **8** (`SHARE_TARGET_QUEUE_MAX`) |
| Context menu | per call | **1–100** items; label ≤ 120, icon ≤ 64, shortcut ≤ 32 |
| Overlay | per call | html ≤ **100 000** chars, css ≤ **50 000**; render timeout **15 s**; event fields: action/field ≤ 100, value ≤ 4096, key ≤ 64 |
| Window title | per call | **200 chars** (sliced) |
| Window resize | per call | integers, minimum **100**, fallback **800×600** |
| Appearance updates | per app | **10/min** (`Max 10 appearance updates per minute`); 6 writable fields (`theme`, `accentColor`, `highContrast`, `reduceMotion`, `transparentSurfaces`, `novaStyle`); 7 themes; accentColor `#rrggbb` or null |
| Tray | per app | **1 icon**, **≤ 32 menu items** (id slug ≤ 64, label ≤ 100), tooltip ≤ 100; icon from the 22-id allowlist |
| Global shortcuts | per app | **16 accelerators**; reserved OS keys (Super/Meta/Cmd family, Escape) rejected; accelerator ≤ 64 chars |
| Widgets | per app | **4 widgets**; **30 updates/min**; html ≤ **100 000** chars, css ≤ **50 000**; event fields: action/field ≤ 100, value ≤ 4096 |
| App windows | per app | **8 open windows** (multi-window surface); setPosition requires finite coords and an own-window id |

## 7.5 Launches & prompts

| Area | Limit | Value |
|---|---|---|
| Cross-app launches, Home launches, and browser windows | per app | **30/min total, shared** across `nova:app:launch`, `nova:home:apps:launch`, and `nova:open-url` (`Max 30 cross-app launches per minute` / `Max 30 Home app launches per minute` / `Max 30 browser windows per minute`) |
| Default-app requests and deep links | per app | **12/min total, shared** (`Max 12 per minute`) across `nova:app:requestDefault`, `nova:app:openDefaultAppsSettings`, and `nova:home:openDefaultAppsSettings` |
| Permission prompts | per app+permission | **3 per 60 s** burst; cooldown **5 s base → 15 min cap** (denial streak capped at 20); excess requests auto-denied without a dialog; already-granted calls are never rate-limited; `retryAfterMs` example 30000 |
| Auth verification | per app | **5/min** (`Max 5 authentication verifications per minute`); the trusted PIN/passphrase/WebAuthn dialog; credentials never reach the app sandbox |

## 7.6 Filesystem & pickers

| Area | Limit | Value |
|---|---|---|
| fs watchers | per app | **8** (`Max 8 watchers per app`); poll **2000 ms**, debounce **300 ms**, push budget **60/min** (rate-limited events dropped, snapshot still advances); watcherId `^w_[a-z0-9_]{4,64}$` |
| Picker multi-select | per dialog | **25 files** (`PICKER_MULTI_MAX_FILES`, `LIMIT_REACHED`) |
| Picked file read/write | per file | **10 MB (10,000,000 bytes)** — read: `nova:files:open` `FILE_TOO_LARGE` (VFS pick) / `PICKER_ERROR` (host-path pick), `nova:sysdialog:open` `DIALOG_ERROR` (`Selected files are limited to 10 MB`; `nova:dialog:open` reads the sandbox VFS with no cap); write: `content must be a string up to 10 MB` (`nova:files:save` `INVALID_ARGS`) and `Saved files are limited to 10 MB` (`nova:files:save` `PICKER_ERROR` host-path write / `nova:sysdialog:save` `WRITE_ERROR`) |
| Picker `accept` | per dialog | array ≤ **20** entries × **64** chars (MIME or `.ext`), or one string ≤ **512** chars (unvalidated pass-through) |
| sysdialog fields | per call | title ≤ 100, `suggestedName` ≤ 255, `startPath` ≤ 4096 |
| Download | per call | **no byte cap** (the native save dialog is the control); dialog cap **5 min** |
| Retained file handles | per app | **32** (`Max 32 retained file handles per app`); only ids the user picked this session are retainable; rehydrated into `pickedFileIds` at the next launch |
| Geofences | per app | **16** (`Max 16 geofences per app`); minimum radius **50 m**; 1 active geolocation watch (poll 1000–60000 ms, default 5000) |
| Background tasks | per app | **4** (`An app may run at most 4 background tasks`); max wake extension **30 min** per wake cycle; task name 1–64 chars |

## 7.7 Alarms, push, events

| Area | Limit | Value |
|---|---|---|
| Alarms | per app | **32** (`Max 32 alarms per app`); `periodMinutes` ≥ **15**; `when` ≤ **1 year** ahead; name 1–**64** chars `^[\w.:\-]+$`; missed one-shot queue **8** (newest kept); timer delay clamp 2^31−1 ms |
| Push messages | inbound | title ≤ **200**, body ≤ **2000**, serialized `data` ≤ **4096 UTF-8 bytes**, id ≤ **64**, host queue **8**; server mailbox **64/token**, **7 days**, at-least-once retries; reconnect backoff 1/2/5/15 s |
| Push token | format | `nps_` + 16 CSPRNG bytes hex (`^nps_[0-9a-f]{32}$`); generation fails closed without CSPRNG |
| Event subscriptions | per sandbox | **1 per event name** (`ALREADY_SUBSCRIBED` on doubles); 18-name allowlist |
| fs:watch events | per app | 60/min (see §7.6) |

## 7.8 Registry quotas

| Area | Limit | Value |
|---|---|---|
| Path depth | per path | **16** (`MAX_DEPTH`) — deeper → `INVALID_ARGS` |
| Name length | per segment | **64** (`MAX_NAME_LENGTH`) |
| Value size | per value | **256 KB** (`MAX_VALUE_BYTES`) — `QUOTA_EXCEEDED` |

## 7.9 Background & scheduler

| Area | Limit | Value |
|---|---|---|
| Tier-1 wake sweep | global | every **15 min** (`WAKE_INTERVAL_MS`), no jitter |
| Tier-1 wake deadline | per wake | **10 s** (`WAKE_DEADLINE_MS`), then teardown (early finish via `wakeDone`) |
| NXF push-unit deadline | per successful launch | **10 s** (`PUSH_UNIT_DEADLINE_MS`), then the sandbox is destroyed; it cannot be extended |
| Tier-2 stay-alive | per session | unbounded for OS-page lifetime (pinned Terminate notification is the kill switch); `stayAlive` opt-in is session-only |

## 7.10 Text-to-speech

| Area | Limit | Value |
|---|---|---|
| Utterance text | per `nova:tts:speak` | **20,000** characters (`INVALID_ARGS` `text is limited to 20000 characters`) |
| Utterance queue | per app | **16** queued (`RESOURCE_LIMIT` `Too many utterances are queued`; the facade reports `audio-busy`) |
| Concurrent synthesis | host-wide | **4** speaking at once; further queued utterances wait their turn |
| Voice list | per `nova:tts:voices` | at most **500** voices; voice ids match `^[a-z0-9][a-z0-9+_-]{0,39}$` |
| `utteranceId` | per call | **1–64** characters |
| Prosody | per call | `rate` **0.1–10**, `pitch` **0–2**, `volume` **0–1** (clamped, not rejected) |
| Permission | — | none; not rate-limited per minute. Speech stops when the app's window closes |

---
