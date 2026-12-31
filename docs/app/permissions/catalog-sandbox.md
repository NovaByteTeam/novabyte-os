# sandbox (4)

## `sandbox:iframe` — Risk: high — Category: sandbox
- **User-visible label:** "Embed web pages (can send data to them)"
- **What it unlocks:** `<iframe>` elements that load `https:` pages. No `nova.browser` API and no `http:` frames.
- **How to request:** list `sandbox:iframe` in `permissions`. The frame policy is fixed at launch, so revoking the grant closes the app.
- **Data exposure:** an app can put data in a frame URL without holding any `net:*` permission.
- **Static markup:** the install scanner requires a `sandbox` attribute. `allow-scripts allow-same-origin` together is accepted only for a remote `https:` URL.
- **Limits:** sites that refuse framing still refuse. VPN provider apps get no frames.
- **Working example:**
  ```json
  { "permissions": ["sandbox:iframe"] }
  ```
  ```html
  <iframe sandbox="allow-scripts allow-same-origin allow-presentation"
          allow="picture-in-picture; fullscreen; encrypted-media"
          src="https://www.youtube.com/embed/VIDEO_ID"></iframe>
  ```
  Replace `VIDEO_ID`. Without the grant the frame stays blank.

## `sandbox:nested-webview` — Risk: critical — Category: sandbox
- **User-visible label:** "Embed live web content (nested browser view)"
- **What it unlocks:** `nova:nested-webview` actions `create`, `bounds`, `attribute`, `command`, `destroy`, `freeze`, `unfreeze`, `annotation`, `attach-popup`, and `discard-popup` — a **second renderer process** your app controls: facades `nova.browser.createView(options)` (returns a `NovaBrowserView`) and the `<nova-nested-webview>` custom element (created via `document.createElement('webview')`, which is re-routed). Permitted nested views get a separate stable partition (`persist:app_<id>_webcontent`) and never inherit the app sandbox.
- **Extra gates:** requires both the manifest opt-in (`allowNestedWebview: true`) and the live permission grant. Each navigation must also use a valid credential-free HTTP(S) URL and have the matching network permission. Location/media permission requests from the nested guest are handled by a host-owned site prompt only after the containing app already has the corresponding device grant (`device:geolocation` for location; both `device:camera` and `device:microphone` for generic media). Location requires HTTPS. The nested-view permission itself grants neither device permission nor site consent.
- **How to request:** new manifests should declare `"allowNestedWebview": true` and include `sandbox:nested-webview` in `permissions` or `optionalPermissions`. The runtime must then grant `sandbox:nested-webview`; a manifest declaration alone is not a live grant.
- **Working example:**
  ```js
  // manifest: "allowNestedWebview": true
  const view = await nova.browser.createView({
    container: document.getElementById('browserPane')
  });
  view.navigate('https://example.com');
  ```
- **What the user sees:** standard dialog — "Embed live web content (nested browser view)" · reason · Risk · CRITICAL · sandbox.
- **On denial:** the app runs; nested-webview calls reject with `PERMISSION_DENIED`. A site request is denied when the app lacks a required device grant, the origin is invalid/insecure for location, or the user blocks/dismisses the host prompt. Revoking the nested-view grant closes the app's nested views.
- **Limits tied to this permission:** `pollingInterval` 0 or 250–10000 ms; bounds clamped to the viewport; annotation exports capped at 2,000,000 chars.
- **Overlap guidance:** vs the other `sandbox:*` grants — this one embeds content (new renderer); `sandbox:same-origin` widens storage reach; `sandbox:escape-popups` unsandboxes popups. Independent double-gates; request each only for the specific feature.

## `sandbox:same-origin` — Risk: high — Category: sandbox
- **User-visible label:** "Access shared cookies & storage"
- **What it unlocks:** no channel — it adds the `allow-same-origin` token to the page's sandbox token set, giving the page a real (non-opaque) origin, that of its app-serving URL. Without it the page has an opaque origin in both runtimes. NW.js does not apply the `sandbox` attribute to `<webview>` guests, so in the webview runtime the host also sends the token set with the app's serve registration and the server returns it as a CSP `sandbox` directive on every page it serves for the app. Browser cookies and DOM storage stay in the app/account's dedicated Chromium partition; this does not expose the host's session cookies or another app's partition.
- **Extra gates:** double gate — manifest `sandbox: { allowSameOrigin: true }` **AND** this grant. Default token set otherwise: `allow-scripts allow-forms allow-popups allow-modals allow-downloads`.
- **How to request:** manifest flag + grant (manifest prompt or runtime request). The sandbox attribute is set when the webview is created, so a runtime grant does not change an already-running page; close and relaunch the app after consent.
- **Working example:**
  ```js
  // Only meaningful with "sandbox": { "allowSameOrigin": true } in the
  // manifest AND the grant:
  localStorage.setItem('session', 'abc');
  console.log(document.cookie);
  ```
- **What the user sees:** standard dialog — "Access shared cookies & storage" · reason · Risk · HIGH · sandbox.
- **On denial:** the app remains sandboxed with an opaque origin in both runtimes, where DOM storage throws `SecurityError`. The host schedules the app's browser-storage partition for cleanup after its final sandbox closes, so do not rely on browser storage surviving a relaunch. Guest sessions use a volatile partition even when the permission is granted. Revocation closes live app windows and schedules the partition for cleanup.
- **Limits tied to this permission:** none specific. This permission does not change `novaOS.storage`, which remains the persistent structured app store isolated by account, app id, and signer. Use it—not cookies or browser storage—for durable app data.
- **Overlap guidance:** see `sandbox:nested-webview`; this grant only widens what an existing XSS in the guest can reach (rated high, not critical).

## `sandbox:escape-popups` — Risk: high — Category: sandbox
- **User-visible label:** "Open unrestricted popup windows"
- **What it unlocks:** no channel — it allows popups opened by the app to **escape the sandbox attribute** (`allow-popups-to-escape-sandbox` token; `allow-popups` is implied when escape is permitted). Popups render in an OS-owned overlay card sharing the app's persistent partition (the OAuth use case); consent is re-checked per popup at `newwindow` time, so a grant obtained after launch takes effect without relaunch.
- **Extra gates:** double gate — top-level manifest `allowPopupsToEscapeSandbox: true` (or the same flag nested under `manifest.allowPopupsToEscapeSandbox`); **listing `sandbox:escape-popups` in `permissions` explicitly does NOT count as the opt-in**  — plus the live grant, checked fail-closed at popup time. An escape-capable popup without the live grant is **discarded**.
- **How to request:** manifest flag + grant (manifest prompt or runtime request).
- **Working example:**
  ```js
  // manifest: "allowPopupsToEscapeSandbox": true
  const a = document.createElement('a');
  a.href = 'https://accounts.example.com/oauth';
  a.target = '_blank';
  a.click();        // opens in the OS-owned overlay card
  ```
- **What the user sees:** standard dialog — "Open unrestricted popup windows" · reason · Risk · HIGH · sandbox.
- **On denial:** app runs; popups stay sandboxed (or are discarded if the attribute requested escape but the grant is missing); `about:blank`/`javascript:` targets are always discarded.
- **Limits tied to this permission:** popup width clamped to 360–75% of host, height 300–85%; popup console output shares the app's 40-lines/5 s serial budget.
- **Overlap guidance:** see `sandbox:nested-webview` — use this for OAuth/relay popups, nested-webview for embedded browsing.

---
