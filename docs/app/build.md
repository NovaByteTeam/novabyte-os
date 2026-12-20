# Build, package, and sign apps

Use this guide to export third-party apps and shared libraries for NovaByte OS.
The package format and runtime behavior belong to NovaByte OS; NovaByte Studio
is a build tool, not part of an app's runtime. Studio-specific UI and CLI
instructions are identified below.
For project layout and the first-app walkthrough, see
[`guide.md`](./guide.md). For runtime APIs and permissions, see the
[`API reference`](../reference/index.md) and [`permissions guide`](./permissions/index.md).

## Build a `.novaapp`

### With NovaByte Studio

Open or create the project in NovaByte Studio, validate its manifest and
permissions, preview the package contents, choose an output directory, and
build from the **Build** view. See the [NovaByte Studio CLI instructions](#build-without-the-studio-ui)
if you want to package without opening its UI.

### Build without the Studio UI

NovaByte Studio provides standalone Node.js scripts for building `.novaapp`
and `.novalib` packages. Copy the files from Studio's [`cli/` folder](https://github.com/DirazCoder/novapack-studio/tree/main/cli)
alongside the SDK modules listed in its
[`cli/README.md`](https://github.com/DirazCoder/novapack-studio/blob/main/cli/README.md),
then install the documented runtime dependencies. The Studio UI is not
required.

```sh
node path/to/novapack-studio/cli/build-app.mjs --project ./my-app
```

This writes an unsigned package to `./my-app/dist` by default. To see the
available options, run `node path/to/novapack-studio/cli/build-app.mjs --help`.
The app project must have a valid `manifest.json` (or `novaapp.json`) and a
packaged entry file.

The standalone builder accepts these options:

| Option | Value / behavior |
|---|---|
| `--project <dir>` | Project directory; defaults to the current directory. |
| `--target <name>` | Build one target from `novapack.json`; cannot be combined with `--all`. |
| `--all` | Build every matching target in `novapack.json`; cannot be combined with `--target`. |
| `--out <dir>` | Output directory; defaults to `<project>/dist`. |
| `--integrity <method>` | `blake3` (default), `sha256`, `sha512`, or `none`. |
| `--signing-key <file>` | Private JWK JSON file; if omitted, the package is unsigned. |
| `--signing-method <name>` | `ed25519` (default), `ml-dsa-65`, `ed448`, `ecdsa-p256`, `ecdsa-p384`, or `rsa-pss-4096`. |
| `--signer <name>` | Signer name embedded in the package; requires `--signing-key`. |
| `--list` | List matching configured targets. |
| `--help`, `-h` | Show help and exit. |

The CLI rejects unknown options, missing option values, unsupported integrity
or signing methods, and `--target` combined with `--all`.

### Configure multiple build targets

By default, the CLI and Studio build one target inferred from the root
manifest. For projects that produce more than one package, add
`novapack.json` at the project root:

```json
{
  "version": 1,
  "defaultTarget": "desktop",
  "targets": [
    {
      "name": "desktop",
      "type": "app",
      "manifest": "apps/desktop/manifest.json",
      "include": ["apps/desktop/**", "shared/ui/**"],
      "exclude": ["**/*.test.js"]
    },
    {
      "name": "shared",
      "type": "library",
      "manifest": "libraries/shared/manifest.json",
      "include": ["libraries/shared/**"]
    }
  ]
}
```

Each target has a unique `name`, a `type` of `app` or `library`, and an
optional project-relative `manifest` path (default `manifest.json`). The
manifest must match the target type. Include and exclude patterns use
project-relative paths with forward slashes. If `include` is omitted, a
manifest in a subfolder includes that folder by default; a root manifest
defaults to normal project files. `exclude` patterns are applied afterward.
Hidden files/directories, `node_modules`, and files excluded by
`.studioignore` stay out of packages.

Manifest paths such as `entry` are relative to the project root, even when the
manifest itself is in a subfolder. Target manifests and `novapack.json` are
packaged as metadata rather than regular files. Targets with duplicate package
IDs of the same type are rejected. Multi-target builds write to a separate
output subdirectory for each target.

Use `node path/to/novapack-studio/cli/build.mjs --project ./project --list`
to list targets, `--target <name>` to build one target, or `--all` to build
all configured targets.

## Build a `.novalib`

A third-party library has a `manifest.json` with `kind: "library"`, `id`,
`version`, `entry`, and a non-empty `exports` list. Its entry must contain ES
module named exports. Bundle imported JavaScript into this entry file. Optional
CSS files must be named in `styles`; other file types and extra JavaScript
files are rejected.

Example `format-library/manifest.json`:

```json
{
  "kind": "library",
  "id": "com.example.format",
  "version": "1.0.0",
  "entry": "index.js",
  "exports": ["formatDate"]
}
```

Example `format-library/index.js`:

```js
export function formatDate(date) {
  return new Intl.DateTimeFormat('en-US').format(date);
}
```

Build it using NovaByte Studio's standalone CLI:

```sh
node path/to/novapack-studio/cli/build-library.mjs --project ./format-library
```

The output is `<id>.novalib` in the project's `dist/` folder by default.
Libraries can also be targets in `novapack.json`.

### Embed and pin a library in an app

Put the finished `.novalib` inside the app's source tree (for example,
`vendor/com.example.format.novalib`) so the app package includes it. Compute
SHA-256 over the exact package bytes:

```powershell
(Get-FileHash .\vendor\com.example.format.novalib -Algorithm SHA256).Hash.ToLowerInvariant()
```

On Linux or macOS:

```sh
sha256sum ./vendor/com.example.format.novalib
```

Add the digest and exact signer name to the app manifest:

```json
{
  "uses": [
    {
      "id": "com.example.format",
      "signer": "Example Publisher",
      "sha256": "<64-character lowercase SHA-256 digest>"
    }
  ]
}
```

At runtime, wait for the loader and import a declared export:

```js
await NovaLibraries.ready;
const { formatDate } = await NovaLibraries.import('com.example.format');
```

The loader verifies the app and library signatures, signer, package hash,
manifest ID, and exported names before returning code. A mismatched hash,
untrusted publisher, missing library file, or undeclared export fails loading
with `LIBRARY_LOAD_FAILED`.

`NovaLibraries` exposes only `ready` and `import(id)`; it has no public
`list()` or `has()` method. The loader resolves an embedded third-party library
by:

1. scanning package files for embedded JSON library archives;
2. matching the exact SHA-256 digest in `manifest.uses[].sha256`;
3. matching `manifest.id`, signer, signature, integrity, export names, and any
   declared dependencies.

A conventional package location is `vendor/<library-id>.novalib`, but the
runtime does not require a fixed directory. System libraries use the
separate OS library catalog and `os.*` IDs; they are not ordinary app-directory
paths.

## Package format and signing

A `.novaapp` is readable JSON containing its manifest, base64-encoded packaged
files, package metadata, an integrity record, and an optional digital
signature. A `.novalib` uses the separate library package format. Do not edit
either package after signing; a content change invalidates its integrity
and/or signature checks. Keep the original source tree as the editable project.

### `.novaapp` and `.novalib` JSON fields

The package object has this public shape:

```json
{
  "novabyte_app": 1,
  "manifest": {},
  "files": { "index.html": "<base64-text>" },
  "compiled_at": "2026-12-12T00:00:00.000Z",
  "signature": null,
  "signer": null,
  "signing": null,
  "integrity": null
}
```

- `novabyte_app` is the package-format version; the current value is `1`.
- `manifest` is the complete manifest object. A `.novalib` manifest uses
  `kind: "library"`, `entry`, `exports`, and optional `styles`/`uses`.
- `files` maps safe package-relative paths to base64-encoded file bytes.
- `compiled_at` is an ISO 8601 package-build timestamp.
- `signature` is `null` or the signature string; `signer` is the embedded
  publisher name or `null`.
- `signing` is `null` or `{ "method": "ed25519" }`. Accepted methods are
  `ed25519`, `ml-dsa-65`, `ed448`, `ecdsa-p256`, `ecdsa-p384`,
  `rsa-pss-4096`, and `custom`.
- `integrity` is `null` or:

```json
{
  "method": "sha256",
  "payloadHash": "<lowercase-hex>",
  "fileHashes": { "index.html": "<lowercase-hex>" }
}
```

Blake3 and SHA-256 integrity use lowercase hexadecimal digests. SHA-512 uses
the same object shape with 512-bit hexadecimal digests. An integrity method of
`none` without a payload digest proves no integrity and fails verification.

### The integrity block and `payloadHash`

The `integrity` block is a build-time record of exactly what the package
contained. It is recomputed and compared when the package is installed,
launched, or reconciled:

- `method` — the digest algorithm: `blake3` (default), `sha256`, `sha512`,
  or `none`.
- `payloadHash` — the digest of the package's **canonical payload string**
  (defined below) as lowercase hex without a `0x` prefix. BLAKE3 and SHA-256
  produce 256-bit digests (64 hex characters); SHA-512 produces a 512-bit
  digest (128 hex characters). BLAKE3 verification requires `@noble/hashes`
  to be available at runtime.
- `fileHashes` — one digest per packaged file, keyed by its package-relative
  path.

`payloadHash` covers the canonical payload — the exact byte sequence the
digital signature also covers:

```text
JSON.stringify({ novabyte_app, manifest, files, compiled_at })
```

- Only those four top-level fields, in that order, serialized with
  `JSON.stringify`'s default formatting (no whitespace between tokens) and
  UTF-8 encoded.
- `files` contributes its values as the base64-encoded **text** stored in the
  package — not the decoded file bytes.
- The `signature`, `signer`, `signing`, and `integrity` fields themselves are
  not part of the payload, so the record can describe the package without
  digesting itself. Adding or changing a signature never changes
  `payloadHash`.
- Any change to any covered field — a modified file, an edited manifest
  value, even a re-build of identical content that stamps a new
  `compiled_at` — produces a different `payloadHash`. Treat
  `payloadHash` equality as "same build", not "same app version".

`fileHashes` complements it per file: each value is the digest of the
**decoded** bytes of that file (base64 decoded, then hashed), not of the
encoded text. When verification fails, App Manager names the file(s) whose
`fileHashes` entries no longer match, which localizes the change;
`payloadHash` mismatches indicate a change outside the file set itself
(manifest, format version, or `compiled_at`).

Verification (`AppPackage.verifyIntegrity`) recomputes the payload and file
digests from the package as received and compares them against the recorded
block. It runs:

- **On install.** A mismatch fails unattended `nova.apps.install` with
  `TAMPERED`; a missing integrity record fails with `UNVERIFIED`. A manual
  App Manager install shows the Tamper Detected dialog listing the affected
  files, installable only through its typed confirmation.
- **At every launch.** Installed packages are re-verified against their
  stored files before running, so post-install modification of the app's
  records or files trips the same tamper dialog at launch time.
- **For system apps at boot.** System-bundle reconciliation compares each
  installed system app's stored `payloadHash` against the shipping bundle's
  to decide whether the app still matches the OS image.

A block recorded with `method: "none"`, or without a `payloadHash`, has no
hashes to compare: it proves nothing and verification fails closed. Building
with `--integrity none` (the Studio UI default; the build CLI defaults to
BLAKE3) therefore yields "no tamper evidence", not "verified"; App Manager
reports such packages as having no integrity information rather than as
tampered.

The same payload string is what an Ed25519 signature signs, so the signature
and the hashes attest exactly the same bytes: the signature proves **who**
published those bytes, the integrity block proves the contents are **still**
those bytes. A trusted signature does not bypass the tamper check.

To audit a package by hand, recompute `payloadHash` (matching the recorded
`method`):

```sh
node -e '
  const fs = require("node:fs");
  const crypto = require("node:crypto");
  const pkg = JSON.parse(fs.readFileSync("my-app.novaapp", "utf8"));
  const payload = JSON.stringify({
    novabyte_app: pkg.novabyte_app,
    manifest: pkg.manifest,
    files: pkg.files,
    compiled_at: pkg.compiled_at,
  });
  const digest = crypto.createHash("sha512").update(payload, "utf8").digest("hex");
  console.log(pkg.integrity.method, digest === pkg.integrity.payloadHash);
'
```

Swap `'sha512'` for `'sha256'` when the block records SHA-256. Node's
`crypto` does not implement BLAKE3 — verify those packages with
`@noble/hashes` (`blake3(new TextEncoder().encode(payload))`) or trust the
OS's own verification path.

Builds are unsigned unless you explicitly configure signing. The Studio CLI
accepts a private JWK JSON file:

```sh
node path/to/novapack-studio/cli/build-app.mjs \
  --project ./my-app \
  --signing-key ./publisher-private.jwk \
  --signer "Example Publisher"
```

Generate and protect an Ed25519 publisher key pair. Keep the private JWK
secret; share only the public JWK with users who need to trust your publisher:

```sh
node -e 'const fs=require("node:fs"); const {generateKeyPairSync}=require("node:crypto"); const pair=generateKeyPairSync("ed25519"); fs.writeFileSync("publisher-private.jwk", JSON.stringify(pair.privateKey.export({format:"jwk"}))); fs.writeFileSync("publisher-public.jwk", JSON.stringify(pair.publicKey.export({format:"jwk"})));'
```

For a signed library, use the same options with `build-library.mjs`. Protect
private keys and never commit them to source control.

A signature identifies the publisher and detects changes; it does not
automatically make the signer trusted on every NovaByte OS installation.
App Manager shows the package's trust status during installation. Unsigned
packages and packages signed by an untrusted publisher receive an unverified
warning; the user must explicitly choose **Install Anyway** to continue.
App Manager checks trust again when launching an unverified installed app and
asks the user before it runs.
Trusting a publisher's key verifies who signed the package, not that its code
is safe: modified package contents are checked separately, and even a trusted
signature does not bypass the tampering warning or its separate user decision.
Never represent a third-party app as NovaByte System-signed,
and never distribute a package made with NovaByte OS's default System test
key as your own release.

Third-party packages are also checked by the content scanner, which examines
each packaged file with static heuristics; a valid signature does not bypass
that check. Build production output and inspect the generated files before
packaging. In particular, avoid inline scripts, remote dependencies, and
eval-based development-tool output (including eval-based source-map modes).
The scanner is not a complete security analysis, and its rules can change.

For manual installs, App Manager shows the flagged package filename and
scanner-provided reason in its warning dialog (or a localized generic reason
when the scanner supplies none), then cancels that installation; there is no
override for a scanner finding. If scanning throws, App Manager shows an
install-failed notification whose message is
`Package content scan failed for "<relPath>": <err.message || err>`.
Programmatic `nova:app:install` failures expose diagnostics in the rejection
message: `MALICIOUS_PACKAGE` includes the relative filename, a stable scanner
rule id, and the scanner reason (or `matched a pattern associated with
malicious files` when no reason is supplied), while `SCAN_FAILED` includes
the filename and scan error detail.
The wording and scanner reason are diagnostics, not a description of the
scanner's internal rules. If a bundle or dependency gets blocked, see the
handling steps in [`guide.md`](./guide.md) §6.3.

### Validation stages and failure order

An install is not a single boolean check. The runtime validates separate
stages, and the result is fail closed at the first blocking stage:

| Stage | What is checked | Typical result |
|---|---|---|
| Manifest shape | Required fields, identity, package paths, nested field schemas, permission arrays/reasons, window fields, handlers, IPC declarations, NXF units, retention, and root entry | Manifest validation error or warning |
| Package files | Entry and NXF/unit files exist under the package, and every package file has the expected encoding | Missing entry/unit/package-file error |
| Integrity | Blake3/SHA-256/SHA-512, or an explicit no-integrity build | `TAMPERED` or `UNVERIFIED` in the programmatic install path |
| Trust/signature | Publisher key, signature method, trust store, and revocation state | `UNTRUSTED`, `UNVERIFIED`, or signature verification failure |
| Static content scan | Disguised executables, active markup, dynamic code generation, obfuscation, and anomalous text | `MALICIOUS_PACKAGE` or `SCAN_FAILED` |
| Registration | App identity/record, duplicate install, and host registry availability | `ALREADY_INSTALLED`, `UNAVAILABLE`, or `ERROR` |

Warnings do not create permissions or trust. A package must also pass the
normal signature/trust and scanner stages; a valid signature does not bypass
the content scanner.

### Bundling rules that determine whether a build runs

Third-party app code must be package-local. The normal app CSP permits:

```text
default-src 'self' blob: data: 'unsafe-inline';
script-src  'self' blob: 'unsafe-inline' 'wasm-unsafe-eval';
style-src   'self' 'unsafe-inline' blob: data:;
img-src     'self' blob: data: https:;
font-src    'self' blob: data:;
connect-src 'self' blob:;
```

Do not use remote script/style/font imports, inline executable `<script>` tags,
`eval()`, `new Function()`, or eval-based source-map/dev-tool output. Packaged
dependencies should be bundled into package-local JavaScript and CSS files;
network traffic must use the NovaByte-mediated `fetch`, XHR, or WebSocket APIs.

Nested-webview and active-VPN modes can add stricter or alternate CSP rules.
They do not make remote scripts or dynamic JavaScript evaluation valid app
code. See [`guide.md`](./guide.md) §6.3 for the two nested/frame variants and the
active-VPN boundary policy.

### Production build checklist

Before signing or distributing:

1. Use the exact `manifest.json` or `novaapp.json` accepted for the package.
2. Include every entry, NXF unit, library, script, stylesheet, image, font, and
   packaged helper file referenced by HTML or the manifest.
3. Build production assets with inline scripts disabled and source maps in a
   scanner-safe form.
4. Keep remote dependencies out of the package unless the app can load them
   only through a documented NovaByte network API.
5. Compute and pin `.novalib` SHA-256 values from the exact package bytes.
6. Sign with the intended publisher key and test the exact signed package.
7. Install on a clean test account and test denied, revoked, and grant-lifetime
   states, not only the developer's fully granted state.
8. Test updates using the same app ID and signing owner; verify signer changes
   do not inherit private state or grants.

## Distribute a package

You can distribute the `.novaapp` file directly or submit it through a
supported publisher/store workflow. Include a clear version, publisher
identity, description, screenshots where supported, and user-facing permission
reasons. Test the exact signed package that you plan to release.

Recipients install through App Manager and see the package's trust status. Keep
signing keys private, publish checksums or trusted catalog links, and provide a
way to report and replace compromised releases.
