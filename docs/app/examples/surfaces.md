# 12. Small surfaces — clipboard, badge, wallpaper, appearance, locale, window

**Goal.** One verified snippet per utility surface. All are complete; none needs a manifest beyond the named permission.

```js
// Clipboard — write auto-granted (clipboard:write), read needs clipboard:read (high)
await window.novaOS.clipboard.writeText('copied');
const text = await window.novaOS.clipboard.readText(); // string | null
// Write with no system clipboard → CLIPBOARD_UNAVAILABLE; a failed read
// falls back to the last value this OS instance wrote. Raw: nova:clipboard:read/write

// Taskbar badge — system:badge; 0–999 or {text} 1–4 chars; 30/min; session-only
await window.novaOS.badge.set(3);
await window.novaOS.badge.set({ text: 'new' });
await window.novaOS.badge.clear();

// Wallpaper — NO permission; two allowlisted settings keys (system:settings exempt)
await window.novaOS.settings.set('wallpaperId', 'stock-teal');        // preset id only
await window.novaOS.settings.set('customWallpaper', dataUrl);         // image URL/data:
await window.nova.wallpaper.set('wallpaperId', 'stock-purple');       // legacy bridge
// Presets: stock-blue|stock-dark|stock-light|stock-green|stock-purple|
// stock-red|stock-gray|stock-teal. Kiosk policy prohibitWallpaperChange →
// POLICY_BLOCKED. wallpaperId must be a preset id or null/''; customWallpaper
// must be a string (an image URL or data URL) or null/'' — it is not decoded
// or validated as an image here.

// Appearance — get/onChange need no permission; set is allowlisted, 10/min
const look = await window.nova.appearance.get();
const off = await window.nova.appearance.onChange((a) => renderTheme(a.theme));
await window.nova.appearance.set({ theme: 'nord', accentColor: '#5e81ac',
                                   reduceMotion: true });
// Themes: nova-dark|nova-light|nord|dracula|catppuccin|tokyo-night|gruvbox.
// theme is an OS id, NOT a light/dark token — map it, don't assign it raw.

// Locale — no permission by design (same facts a web page gets)
const { locale, region, timeZone, firstDayOfWeek } = await window.novaOS.locale.get();

// Window controls — no permission
await window.novaOS.window.setTitle('My App — Editing');
await window.novaOS.window.resize(1200, 800);
await window.novaOS.window.maximize();    // also close, minimize
const ws = await window.novaOS.window.getState();
// → { id, x, y, width, height, maximized, minimized }
```

Failure modes worth catching: badge over 30/min → `RATE_LIMITED: Max 30 badge updates per minute`; appearance 11th change/min → `RATE_LIMITED: Max 10 appearance updates per minute`; unknown appearance field or theme → `INVALID_ARGS`; wallpaper under `prohibitWallpaperChange` → `POLICY_BLOCKED`.

---

## 12a. Window controls — fullscreen, always-on-top, focus, pointer lock, changes (no permission)

All of these address the app's OWN windows (the calling sandbox's window by
default; `windowId` targets a secondary window created with
`novaOS.window.create`). Raw channels: `nova:window:setFullscreen`,
`nova:window:setAlwaysOnTop`, `nova:window:focus`, `nova:window:setPointerLock`
plus the `nova:window:changed` push (`nova:window:getState` reports
`fullscreen` and `alwaysOnTop`).

```js
// True edge-to-edge fullscreen (covers the OS taskbar/top bar); prior
// bounds are restored on false. Omitting the argument means true.
await novaOS.window.setFullscreen();
// ...later:
await novaOS.window.setFullscreen(false);

// State read-back (also gains fullscreen / alwaysOnTop):
const state = await novaOS.window.getState();
// state: { id, x, y, width, height, maximized, minimized,
//          fullscreen, alwaysOnTop }

// Pin a small helper window above everything (windowId from create()):
// const { windowId: helperWindowId } = await novaOS.window.create({});
await novaOS.window.setAlwaysOnTop(true, 'win-helper');

// Raise a specific window of this app (restores it if minimized):
await novaOS.window.focus('win-helper');

// OS-level pointer lock for 3D games / remote desktop — drives the
// browser's REAL Pointer Lock API inside the app's content: the cursor is
// hidden and trapped, `mousemove` reports relative `movementX`/
// `movementY`, and Escape releases it (the host also releases it when focus
// moves to another window or on window close). Calling
// `requestPointerLock()` directly is equally permitted for the app's own
// content; the OS-level form additionally re-engages the lock after
// in-app navigations. The native lock needs user activation — calling it
// outside a user gesture hides the cursor immediately and engages the true
// lock on the next pointerdown/keydown.
await novaOS.window.setPointerLock(true);
window.addEventListener('mousemove', (e) => steer(e.movementX, e.movementY));
// ...on exiting the 3D view:
await novaOS.window.setPointerLock(false);

// React to window changes (user drags/resizes/close AND app-driven changes):
const off = novaOS.window.onChange((event) => {
  // event: { windowId, event: 'moved'|'resized'|'fullscreen'|'closed'|'pip-exit',
  //          bounds: { x, y, width, height } }
  // 'pip-exit' is also sent when the window leaves picture-in-picture.
  if (event.event === 'resized') relayout(event.bounds);
});
```

## Picture-in-picture (no permission)

Shows the video in a floating player above the OS windows, so the app stays
usable. The player has play/pause, 10-second skips, return-to-app and close
(which also pauses). Audio keeps playing from the app. Raw channel:
`nova:window:setPictureInPicture`.

The request is rejected for DRM media, for cross-origin media served without
CORS, before the video has metadata, and for apps behind the VPN boundary.

```js
const video = document.querySelector('video');
const popOutButton = document.querySelector('#pop-out');

// The standard call works. No PictureInPictureWindow object is returned.
popOutButton.addEventListener('click', () => video.requestPictureInPicture());
video.addEventListener('enterpictureinpicture', () => popOutButton.disabled = true);
video.addEventListener('leavepictureinpicture', () => popOutButton.disabled = false);
await document.exitPictureInPicture();

// The same thing through novaOS:
await novaOS.window.setPictureInPicture(true, video);
await novaOS.window.setPictureInPicture(false);

// Without a video, the app window itself shrinks to a pinned corner.
await novaOS.window.setPictureInPicture(true);
```

In an embedded `https:` frame, hovering a video shows a picture-in-picture
button. The page's own picture-in-picture button does not reach the player.

## 12b. Live permission state — `permissions.query` (no permission, never prompts)

`ready.get()`'s `permissions` array is a launch-time snapshot; `query` reads
the LIVE state — after revocations and runtime grants alike.

```js
const state = await novaOS.permissions.query('clipboard:read');
// raw channel: nova.ipc('nova:permissions:query',
//                        { permission: 'clipboard:read' })
if (state === 'granted') {
  enablePaste(await novaOS.clipboard.readText());
} else if (state === 'prompt') {
  // A runtime request would show the consent dialog now.
  const allowed = await novaOS.permissions.request(
    'clipboard:read', 'Read text when you choose Paste'
  );
  enablePaste(allowed);
}
// 'denied': leave the feature disabled without prompting again.
```

---
