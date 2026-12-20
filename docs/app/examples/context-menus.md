# 27. Host-rendered context menus and overlays

**Goal.** Show a host menu at screen coordinates and render a sanitized, host-controlled overlay.

**Permissions.** Both APIs require manifest `allowNestedWebview: true` and a live `sandbox:nested-webview` grant.

## Manifest

```json
{
  "allowNestedWebview": true,
  "permissions": ["sandbox:nested-webview"],
  "permissionReasons": {
    "sandbox:nested-webview": "Show host menus and overlays from this app."
  }
}
```

## Code

```js
try {
  const choice = await window.nova.contextMenu.show(200, 160, [
    { label: 'Open', icon: 'folder', shortcut: 'Enter', disabled: false },
    { separator: true },
    { label: 'Delete', icon: 'x', danger: true }
  ]);
  console.log(choice.cancelled, choice.index);
} catch (error) {
  console.error(error.code, error.message);
}

const overlay = await window.nova.overlay.show({
  html: '<button data-nova-action="save">Save</button>',
  css: 'button { min-width: 120px; }',
  bounds: { left: 100, top: 100, width: 320, height: 180 }
});

const off = window.nova.overlay.onEvent((event) => {
  if (event.action === 'save') console.log('Save selected');
});

await window.nova.overlay.hide();
if (typeof off === 'function') off();
```

## What the user sees

The menu or overlay is drawn by the trusted host, not by guest page HTML. The overlay interaction buttons remain separate from your regular app DOM.

## Failure modes

| Cause | Error |
|---|---|
| Missing opt-in/grant | `PERMISSION_DENIED: sandbox:nested-webview permission required` |
| Context menu item count/length invalid | `INVALID_ARGS` with the context-menu validation message |
| Overlay HTML/CSS over limits | `INVALID_ARGS: Overlay HTML and CSS must be strings within the size limits` |
| Invalid overlay bounds | `INVALID_ARGS: Overlay bounds require finite coordinates and positive dimensions` |
| Render cannot complete in 15 s | `RENDER_FAILED: Timed out while loading the host overlay` |
| Overlay closed too early | `CANCELLED: Overlay was closed before rendering completed` |

---
