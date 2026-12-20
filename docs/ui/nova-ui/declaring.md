# 1. Declaring and importing

Dependencies go in the manifest's `uses` array. System libraries (every id
that starts with `os.`) are pinned by API version and must not carry a
signer or hash. Third-party libraries are the opposite: pinned by signer
and the SHA-256 of the exact `.novalib` bytes, with no `api`.

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 }
  ]
}
```

Once your manifest declares `uses`, the runtime defines
`window.NovaLibraries` in your app's page. The import resolves to the
library's module namespace, so destructure the named export. Calling
helpers on the namespace itself throws.

```js
// The manifest declared: uses: [{ id: 'os.nova-ui', api: 1 }]
const kit = await NovaLibraries.import('os.nova-ui');
const NovaUI = kit?.NovaUI;
if (typeof NovaUI?.createNovaToggle === 'function') {
  document.querySelector('#panel').appendChild(
    NovaUI.createNovaToggle({ label: 'Wi-Fi', checked: true, onChange() {} }),
  );
} else {
  // Bare HTML without the loader, or a test harness: render a plain control.
  document.querySelector('#status').textContent = 'NovaUI unavailable; using fallback controls';
}
```

Keep a plain fallback for contexts where the loader never arrives, such as
a test harness that loads your HTML on its own. The kit changes how a
control looks and announces itself, not what it means, so both paths should
behave the same.

An app that declares third-party libraries in `uses` must be signed by a
trusted signer. Apps that use only `os.*` libraries do not need a third-party
signature. Libraries are resolved when the package is installed; see
[`build.md`](../../app/build.md) for signing and [section 7](./troubleshooting.md#7-troubleshooting) for
related errors.
