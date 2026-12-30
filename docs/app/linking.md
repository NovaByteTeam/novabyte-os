# Linking

Link every NovaByte library your app uses, if it can be linked. List it in
`link`, then import it. This is the way to write NovaByte apps.

```json
{
  "id": "com.example.linkdemo",
  "name": "Link Demo",
  "version": "1.0.0",
  "entry": "index.html",
  "link": ["files@1", "share"]
}
```

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Link Demo</title>
  </head>
  <body>
    <pre id="out">linking failed</pre>
    <script type="module" src="main.js"></script>
  </body>
</html>
```

`main.js`:

```text
import files from 'nova:files';
import share from 'nova:share';

document.getElementById('out').textContent =
  `files.open: ${typeof files.open}\nshare: ${typeof share}`;
```

## Why unlinked apps still run

For compatibility, and for no other reason. Apps written before linking call
`window.nova.files`, `window.novaOS` and friends directly, and removing the
globals would break them. If those apps did not exist, both would be removed.
Do not treat it as a second supported style, and do not use it in new code.

With linking, the manifest says what the app needs, the OS can check that list
before the app is installed, and each file names its dependencies at the top.
Reaching into the globals gives you none of that.

## Libraries you can link

Every member of `window.nova` can be linked, and so can the `window.novaOS`
facade. `nova:<name>` is the same object or function as `window.nova.<name>`,
except `nova:os`, which is `window.novaOS` itself.
[`api-reference.md`](../reference/index.md)
describes each one.

| Name | Version |
|---|---|
| `ipc` | 1 |
| `files` | 1 |
| `share` | 1 |
| `data` | 1 |
| `appearance` | 1 |
| `contextMenu` | 1 |
| `overlay` | 1 |
| `app` | 1 |
| `home` | 1 |
| `wallpaper` | 1 |
| `vpn` | 1 |
| `requestPermission` | 1 |
| `openUrl` | 1 |
| `openWith` | 1 |
| `onEvent` | 1 |
| `onBackgroundWake` | 1 |
| `backgroundWakeDone` | 1 |
| `stayAliveInBackground` | 1 |
| `websocket` | 1 |
| `getUserMedia` | 1 |
| `calendar` | 1 |
| `contacts` | 1 |
| `apps` | 1 |
| `admin` | 1 |
| `mail` | 1 |
| `browser` | 1 |
| `os` | 1 |

`browser` exists only for apps that opted into nested webviews. Linking it in
any other app makes the import fail.

`os` is linked as a whole. There are no `nova:` names for its individual
namespaces, so import the facade and reach into it. Add `"os"` to `link`,
then:

```text
import os from 'nova:os';

const theme = await os.storage.get('theme');
```

`nova:share` and `os.share` are different objects. Linking `share` does not give
you `os`, and linking `os` does not give you `nova:share`.

`link` is separate from `uses`. `uses` pulls in shared libraries such as
NovaUI (see [`guide.md`](./guide.md) §4.1). `link` connects your app to the OS
bridge.

## Rules

- `link` is an array of strings, each either `name` or `name@version`. A bare
  name means the version this OS provides.
- An unknown name, an unavailable version or a repeated name makes the manifest
  invalid, so the package does not install.
- Import from a module script (`<script type="module" src="...">`). Classic
  scripts cannot use `import`. Modules run in strict mode and do not share
  top-level variables with other scripts.
- Each library has a default export only. Write
  `import files from 'nova:files'`, not `import { open } from 'nova:files'`.
- Linking grants nothing. [Permissions](./permissions/index.md) work exactly as
  they do without it.
- The `__nova/` folder is reserved. Do not package files there.

## How it works

At launch the OS adds a small module for each linkable library to the files it
serves, plus an import map that points `nova:<name>` at it. The browser engine
binds the imports. There is no build step and nothing for you to run.

## Check an app before you package it

From the `NBOSP` directory of the OS source tree:

```sh
node tools/nova-ldd.mjs tools/link-demo
```

```text
files@1  => found
share  => found
```

The exit code is 1 if anything cannot be linked. The tool reads the manifest
only. It does not compare the list with the imports in your code.

A working copy of the app on this page is in `NBOSP/tools/link-demo`.

## Errors

| What you see | Cause and fix |
|---|---|
| `nova:share is not linked: add "share" to "link" in manifest.json` | The app imports a library it did not list. Add it to `link`. |
| `nova:browser is not available to this app` | The app links `browser` without opting into nested webviews. |
| `cannot link "usb": no such library` | `link` names something that does not exist. Check the table above. |
| `cannot link "files@2": only files@1 is available` | The app asks for a version this OS does not provide. |
| A Content Security Policy error naming a `nova:` script | The app imports a library that does not exist, or runs on an OS build without linking. |

An import that fails stops the module that made it, along with any module that
imports that one. Other scripts on the page still run.
