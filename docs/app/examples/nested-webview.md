# 16. Nested webview — an in-app browser view

**Goal.** Embed a host-managed browser view (site viewports, OAuth pages, help content).

**Permissions.** Double gate: manifest `"allowNestedWebview": true` **and** a live `sandbox:nested-webview` grant; plus `net:external` (and `net:internal` for private destinations). The opt-in alone exposes the API surface, but every host call still enforces the grant.

## Manifest

```json
{
  "id": "com.example.browser",
  "allowNestedWebview": true,
  "permissions": ["sandbox:nested-webview", "net:external"]
}
```

## Code

```html
<div id="browser-viewport" style="height: 600px"></div>
```

```js
const view = await window.nova.browser.createView({
  container: document.getElementById('browser-viewport'),  // required Element
  url: 'https://example.com',
  pollingInterval: 1000,   // 0 or 250–10000 ms
});

view.addEventListener('url-change', (e) => { address.value = e.detail.url; });
view.addEventListener('title-change', async (e) => {
  document.title = e.detail.title;  // Updates the host document, not the app title bar.
  try {
    await window.novaOS.window.setTitle(e.detail.title);
  } catch (error) {
    status.textContent = `Title update failed: ${error.message}`;
  }
});
view.addEventListener('state-change', (e) => {
  backBtn.disabled = !e.detail.canGoBack;
});
view.addEventListener('navigation-error', (e) => {
  status.textContent = e.detail.errorDescription || 'Navigation failed';
});

await view.navigate('https://example.org/docs');
await view.back();  await view.reload();
await view.destroy();
```

`window.nova.browser` is available only when the manifest opts in. Creating or using a view requires the live `sandbox:nested-webview` grant; navigation also requires the appropriate network permission. Handle `PERMISSION_DENIED` and navigation errors in your UI.

What the user sees: a live page inside your app's content area, bounded to it, with your chrome around it.

## Site permissions inside the nested view

Location and media requests from the nested page use two independent consent
layers. First, the containing app must already have the required `device:*`
grant. Only then does the trusted host show its site-origin Allow/Block modal
for the nested page. The modal is outside the guest renderer; site JavaScript
cannot create, style, or answer it.

- **Location:** the app needs `device:geolocation`, the requesting origin must
  be HTTPS, and the user must allow that origin. HTTP location requests are
  denied without a site prompt.
- **Camera or microphone:** NW.js reports one generic media permission event,
  so the app must have both `device:camera` and `device:microphone` before
  the host asks the user about the site. Chromium still applies its own
  secure-context requirements to media capture.
- **No app grant means no site prompt:** the guest request is denied. A site
  cannot use its own request to acquire a NovaByte app permission. If the
  feature is optional, request the needed app grants through
  `novaOS.permissions.request(permission, reason)` from your app UI before
  navigating to the site or asking the user to retry there.

The site decision is scoped to the nested guest and is keyed by permission
and origin. Repeated requests from that origin reuse the decision while that
guest exists; destroying and recreating the view starts a new decision scope.
The host resolves an event's origin from the request URL, event URL, or current
guest URL. If none is a valid HTTP(S) URL (for example, an unresolved
`about:blank`), the request is denied. Blocking or dismissing the modal also
denies it. These site choices do not grant `sandbox:nested-webview`, network
access, or any app-level device permission.

Ordinary sandboxed app pages do not receive this site prompt. Direct page
geolocation there remains denied in favor of `novaOS.geolocation`; the
nested guest is a separate host-managed webview and uses the two-layer flow
above. See [`permissions.md`](../permissions/index.md#browser-and-webview-site-origin-prompts)
for the full surface-by-surface policy.

---
