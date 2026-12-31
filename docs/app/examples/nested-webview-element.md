# 29. Nested `<nova-nested-webview>` element and sandbox popup opt-ins

**Goal.** Embed a live webview with the custom element and use the separate same-origin/popup escape opt-ins where needed.

**Permissions.** `sandbox:nested-webview` plus `allowNestedWebview: true`; navigation additionally needs `net:external` or `net:internal`. `sandbox:same-origin` plus `sandbox.allowSameOrigin: true` enables a real origin. `sandbox:escape-popups` plus `allowPopupsToEscapeSandbox: true` enables escaped popup cards. `runtime: "iframe"` in the manifest is unrelated to embedding: it runs the app itself in an iframe, and an app that needs any of the three features above stays on a webview instead. To embed an `https:` page in a plain `<iframe>` of the app's own page instead of a nested webview, declare the `sandbox:iframe` permission; it unlocks no channel of its own.

## Manifest

```json
{
  "allowNestedWebview": true,
  "allowPopupsToEscapeSandbox": true,
  "sandbox": {
    "allowSameOrigin": true
  },
  "permissions": [
    "sandbox:nested-webview",
    "sandbox:same-origin",
    "sandbox:escape-popups",
    "net:external"
  ]
}
```

## Code

```html
<nova-nested-webview
  id="help"
  src="https://example.com/help">
</nova-nested-webview>
```

```js
const webview = document.getElementById('help');
if (typeof webview.navigate === 'function') {
  webview.addEventListener('loadstop', (event) => {
    console.log(event.proxyId, event.eventName, event.url);
  });
  webview.addEventListener('navigation-blocked', (event) => {
    console.log(event.reason, event.url);
  });

  await webview.navigate('https://example.org/docs');
  await webview.executeScript('document.title');
  await webview.insertCSS('body { font-size: 16px }');
  await webview.back();

  // Removing the element destroys the view:
  webview.remove();
} else {
  console.warn('Nested webview support is unavailable in this runtime.');
}

// Escape the sandbox for a popup only when both manifest opt-in and grant exist:
const link = document.createElement('a');
link.href = 'https://accounts.example.com/oauth';
link.target = '_blank';
link.click();
```

The element dispatches plain `Event` objects, not `CustomEvent`; read `event.url`, `event.reason`, and similar forwarded properties directly. The partition option is copied but ignored by the host. Removing the element destroys the view.

## What the user sees

The nested view appears inside the element's host layout. Escaped OAuth popups appear as OS-owned overlay cards. Same-origin mode can expose app cookies/storage to the app itself, but it is volatile and does not expose another app or the host partition.

## Failure modes

| Cause | Error |
|---|---|
| Nested view missing opt-in/grant | `PERMISSION_DENIED: sandbox:nested-webview permission required` |
| Navigation lacks network permission | `PERMISSION_DENIED: The app needs the matching network permission to navigate this webview` |
| Missing popup opt-in/grant | Popup is discarded |
| Invalid/unsupported element operation | `INVALID_ARGS` or `UNAVAILABLE` message from §5.29 |
| Same-origin mode not granted | The view stays sandboxed with an opaque origin and DOM storage throws `SecurityError`; grant `sandbox:same-origin` together with the manifest opt-in to give the page its real origin |

---
