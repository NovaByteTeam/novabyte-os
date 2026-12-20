# 1. Hello world — from folder to running app

**Goal.** Build, install, and launch a minimal app.

**Permissions.** `device:notifications` (low risk — auto-granted, no dialog), `clipboard:read` (high risk, optional — never prompted at launch).

## Project layout

Use this folder layout as the source project:

```text
my-apps/
└── hello/
    ├── manifest.json
    ├── index.html
    └── app.js
```

Example manifest:

```json
{
  "id": "com.example.hello",
  "name": "Hello",
  "version": "1.0.0",
  "entry": "index.html",
  "description": "Smallest verified NovaByte app",
  "author": "Example Co",
  "permissions": ["device:notifications"],
  "optionalPermissions": ["clipboard:read"],
  "permissionReasons": {
    "device:notifications": "Tell you when a saved note is ready.",
    "clipboard:read": "Read text when you choose Paste."
  }
}
```

Required fields are `id`, `name`, `version`, and `entry`; use a reverse-domain
app id such as `com.example.hello`.

## `com.example.hello/index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <script type="module" src="app.js"></script>
    <title>Hello</title>
  </head>
  <body><p id="greeting">Starting</p></body>
</html>
```

## `com.example.hello/app.js`

```js
// window.nova / window.novaOS are injected before this file runs — no
// import, no handshake needed. Re-read the launch snapshot if you want it:
const info = await window.novaOS.ready.get();
// Returns the launch snapshot documented in api-reference.md §4.12.

await window.novaOS.storage.set('greeting', 'hello');
const value = await window.novaOS.storage.get('greeting'); // 'hello'
document.getElementById('greeting').textContent = value;
```

## Build and install

Export the project as a `.novaapp` using the workflow in
[`build.md`](../build.md). Install the exported package by dropping it onto
**App Manager**, choosing **Install** in App Manager, or using the Files app.

## What the user sees

- **First launch:** `device:notifications` is low risk and may be silently granted. `clipboard:read` is optional, so request it when the user chooses Paste (Example 12).
- A window titled "Hello" showing "hello".
- The app appears in the launcher. Its trust status depends on the signing key
  and whether that key is trusted by this OS installation.

## Failure modes

| Symptom | Typical message |
|---|---|
| Missing manifest field | `Missing required field: id` (or another required field) |
| Invalid app id | `Invalid app ID "<id>". Must be reverse domain format.` |
| Non-semver version | Warning; use `x.y.z` for releases |
| Wrong file selected | `Please select a valid .novaapp package.` |
| Invalid package JSON | `Package is not valid JSON.` |
| Package content flagged | Review the generated files, especially active markup and development-time bundles; do not try to bypass the scanner |
| Programmatic install returns `SCANNER_UNAVAILABLE` or `SCAN_FAILED` | The scanner could not complete, so the unattended install fails closed; resolve the runtime issue before retrying |

## Shared-library manifest and import

Declare a third-party library in the app manifest, using its publisher's
signer name and the SHA-256 hash of the `.novalib` package. Replace the
example id, signer, hash, and export with the values from the library package:

```json
{
  "uses": [
    {
      "id": "com.example.format",
      "signer": "Example Publisher",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    }
  ]
}
```

After launch, wait for the loader and import only names listed in the library's
`exports`:

```js
await NovaLibraries.ready;
const { formatDate } = await NovaLibraries.import('com.example.format');
```

Importing code does not add permissions to the app. The library must match the
declared signer and package hash; see [`build.md`](../build.md#embed-and-pin-a-library-in-an-app).

---
