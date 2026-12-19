# NovaUI progress

Status log for the NovaUI kit (`js/libraries/os.nova-ui/`) and the conversion of the built-in apps to it. Read it at the start of a session and continue at "Next action". Update it and commit it with every step.

## Resuming a session

1. In the repository root run `git status` and `git log --oneline -20`.
2. Read this file.
3. If `NBOSP/node_modules` is missing, run `npm ci --ignore-scripts` in `NBOSP/`.
3a. A sandbox recycle can rewrite every file's permission bits. If `git status` shows hundreds of files with no content diff, run `git config core.filemode false`.
4. Push after every commit, pulling with a rebase first. The GitHub token lives only in the process environment as `GH_TOKEN`. It must never be written to the remote URL, `.git/config`, any file, any commit message or any printed output.

       git -c credential.helper='!f() { echo username=x-access-token; echo password=$GH_TOKEN; }; f' pull --rebase origin main
       git -c credential.helper='!f() { echo username=x-access-token; echo password=$GH_TOKEN; }; f' push origin main

5. A rebase conflict means stop and report. Never force-push, rewrite history or amend a pushed commit.
6. Two stop points remain and need the user's reply before work continues past them: the versioning check (A3) and the vendoring choice (C5).

## Rules for every step

- One logical step per commit, and a commit before any slow operation. The commit message says what changed and what was verified, nothing more.
- `main` must stay healthy. After a library change run `node build-apps.mjs --libraries-only` in `NBOSP/` and commit the regenerated `js/libraries/novalib-manifest.json`. Run the tests that cover what was touched, never the whole suite.
- A full build (without `--libraries-only`) rewrites the `cacheKey` values in the tracked `js/apps/novaapp-manifest.json`. Restore that file instead of committing the churn.
- Screenshots are written outside the repository and are never committed.
- Documentation lives in `docs/` at the repository root. `NBOSP/tests/docs.test.js` requires every file there to be listed in its `DOC_FILES` array, which is why this log is not in `docs/`.

## Steps

| Step | State | Commit |
| --- | --- | --- |
| 0a Read the loader path, fix the host loader rejecting `os.nova-ui` | done | 465b874 |
| 0b Render the OS in plain Chromium, screenshot tool and its tests | done | 5cda67d |
| 0c Kit behaviour tests in jsdom | done | 40c19e8 |
| 0d Plan written into this file | done | this commit |
| 1a Forced-state classes in the kit stylesheet | done | a5efe37 |
| 1b Gallery skeleton and `--gallery` in the screenshot tool | done | 9f6455c |
| A1 Tokens a restyle needs | done | a50f708 |
| A2 Appearance whitelist and its ipc test | done | cd189cf |
| A3 Versioning check (stop after it) | done | cbbf143 |
| A4 `data-nova-style` switch with a flat example | done | 92d94a1 |
| A5 Known gaps | done | 0cca733 |
| B `nova-stack` and `nova-grid` | done | 909b1fb |
| C1 to C4 Components, properties, lit-html bundle, signals-core bundle | in progress | f2c2aab |
| C5 Vendoring location (stop after it) | not started | |
| C6 and C7 jsdom tests, calculator and third-party fixture proofs | not started | |
| D Experimental extras | not started | |
| 2 Shell surfaces, then Settings (short summary here, no pause) | in progress | this commit |
| 2 Small apps, large apps, conformance script, superseded classes | not started | |
| 3 Third-party fixture, docs, guide, skill notes | not started | |

## Phase 0 findings

### How the kit reaches apps

- Sandboxed (third-party) apps declare `"uses": [{"id": "os.nova-ui", "api": 1}]`. `buildLibraryBootstrap()` in `js/libraries/os.sandbox-webview/webview.js` injects the library's styles as a `<style>` element and loads the entry as a blob module before the app's own code. The guest awaits `window.NovaLibraries.ready`.
- Built-in apps are trusted system apps (`unrestrictedEntry`) started by `launchUnrestrictedHostApp()` in `js/libraries/os.sandbox-lifecycle/lifecycle.js`. It injects the app's `style.css` as a `<style data-novaapp-style>` element and its entry as a `<script>` element in the host document. When the app's manifest has `uses`, it also builds `window.__novaUnrestrictedLibraries` (`import`, `ready`, `dispose`) through `buildUnrestrictedLibraryApi()` in `webview.js`. The `libraryOptions` argument only supplies the trust store, revocation check, system library catalog, fetch implementation and module importer for that resolution. Five built-ins declare `uses`, none of them for `os.nova-ui`: appmanager, launcher and store use `os.app-management`, gallery and music use `os.media`, and store also uses `os.version`.
- `os.nova-ui` reaches host-DOM apps through `js/novalib-loader.js` and the placeholder tag in `NBOSP/index.html`. Built-ins get its elements and tokens from the host document without declaring `uses`.
- Fixed in 465b874. The host loader required `systemOnly: true` for every library listed in `index.html`. `os.nova-ui` is `systemOnly: false` so that sandboxed apps may request it, so the loader threw and, because it verifies every library before installing any, no system library loaded in the host. The loader now relies on the `index.html` list and the signature check it already performs. This loosens a check in the host loader and needs the user's confirmation.

### Rendering without NW.js

Run `node tools/novaui-screenshots.mjs` in `NBOSP/`. The tool starts the OS server on loopback port 3117 with scratch data outside the repository, boots the host page in plain Chromium, creates or signs in to a throwaway account, and captures the desktop, built-in apps (opened through `WM.createWindow` at their default size) or the gallery. The flags are listed at the top of the tool. Every run writes `report.json` next to the images with the browser version, the stand-ins, console and network errors, and the computed tokens behind each capture. `--styles` is validated against the kit's real values (`default`, `flat`) and rejects anything else before the browser starts: the kit deletes unknown `data-nova-style` values on appearance sync, so a bogus value used to be captured as a default render wearing the wrong file name.

| | Version |
| --- | --- |
| Rendering browser | Chrome for Testing 143.0.7499.4 (Playwright browser build 1200) |
| playwright-core | 1.66.1 |
| Target runtime | NW.js 0.122.0 with Chromium 159 (`docs/guide.md`) |
| Node | 24.23.0 |
| vitest, jsdom | 5.1.2, 31.3.0 |

The rendering browser is 16 Chromium versions behind the target. Every native feature the kit wants must be confirmed in Chromium 159 before it is used, and it can only be rendered if Chromium 143 has it. A feature that Chromium 143 lacks is polyfilled by the tool, never by the OS. One gap is confirmed so far: `Map.prototype.getOrInsert` and `Map.prototype.getOrInsertComputed`, which OS code calls and which caniuse lists from Chrome 145, are polyfilled by the tool.

What stands in for NW.js:

- `window.nw` is an inert object with the members the shell reads at boot.
- `window.require` is a stand-in. `fs` sees an empty filesystem, `os` returns fixed values and `path` offers only `isAbsolute`, `sep` and `delimiter`. Any other module or function throws `<module>.(<function>) is not available in the plain-Chromium renderer`. `process` is not defined.
- `<webview>` does not exist in plain Chromium, so sandboxed apps do not open in it and the third-party guest path has not been rendered. The iframe runtime (`docs/internal/iframe-runtime.md`) has not been tried for that.

Not reproduced: Node integration (real built-in modules, `process`, `child_process`), native window chrome, menus, tray, clipboard and file dialogs, and the NW.js keyboard shortcuts (F5, F12).

Console errors in the last capture (calculator, 2026-12-19), all caused by the missing Node runtime: `[TrustStore] ... process is not defined`, `[VPNService] Initial status check failed: child_process.(module) is not available`, and `403 /api/events/stream`, because that route requires a request signature computed with Node crypto and an environment secret. Any other error in `report.json` is new and has to be explained before a capture is accepted.

### Looking at screenshots

The agent that made the screenshots so far could not view images. The pictures were checked two ways instead: the share of pixels that differ between two captures, and descriptions from the `z-ai vision` command (model `glm-5.3-flash`), which answers questions about an image. Asked about clipping and overlap, it answers reliably enough to catch a broken layout. Fine alignment, exact colours and subtle contrast are not confirmed by it. Computed styles and token values read from the page are the dependable check. An agent that can view images should look at them directly.

### Baseline captures

The calculator in `nova-dark` and `nova-light` (default flags, default style), stored outside the repository. The app uses no kit element and no kit class yet, so these are its "before" pictures. Root tokens followed the theme: `--nova-bg` changed from `#07090f` to `#ffffff`, `--nova-text` from `#e6edf3` to `#24292f` and `--nova-accent` from `#58a6ff` to `#0966d3`. Compared with the plain `nova-dark` capture, 99.4% of the pixels differ under `nova-light`, 0.3% with `highContrast`, 0% with `reduceMotion` (a still frame shows no motion) and 37% with `removeTransparency`.

## The gallery fixture (step 1b)

`tools/novaui-gallery/gallery.js` registers `dev.novaui.gallery` in `OS.apps` at run time and opens through `WM.createWindow`; nothing in the shell knows about it. Its controls write through the OS settings service (`theme`, `accentColor` and the three flags), the same path the shell's own preferences take, and it sets `data-nova-style` on the root directly, like the screenshot tool does. The solid/glass switch recolours the pane backdrop from tokens; the elevated groups stay translucent either way, which is what `removeTransparency` has to keep readable.

The tool captures the gallery window's top; sections below the fold are reached by scrolling the pane (`nova-pane` is `overflow: auto`). The seven-theme capture has 87 kit elements per window and the root tokens follow every theme (`report.json`). `nova-dark` and `nova-light` were described by the vision tool (no clipping, no overlap); the other five themes are covered by the token evidence only. Tests: `tests/tools/novaui-gallery.test.js`.

## Starting token values (A1)

Every literal in `nova-ui.css` is now one of these; component rules carry no literals. Host-backed tokens fall back to the host variable, the rest are literals that a restyle edits directly. Hover strength is `--nova-bg-hover`, selection strength is `--nova-accent-muted`.

- Surfaces: `--nova-bg #07090f`, `--nova-bg-elevated rgba(14,18,28,0.22)`, `--nova-bg-sunken rgba(3,5,8,0.35)`, `--nova-bg-hover rgba(230,237,243,0.08)`
- Text: `--nova-text #e6edf3`, `--nova-text-2 #8b949e`, `--nova-text-muted #484f58`, `--nova-danger #f85149`, `--nova-success #3fb950`, `--nova-warning #d29922`
- Accent: `--nova-accent #58a6ff`, `--nova-accent-hover #79b8ff`, `--nova-accent-muted rgba(88,166,255,0.15)`, `--nova-on-accent #07090f`
- Borders: `--nova-border-subtle rgba(255,255,255,0.06)`, `--nova-border rgba(255,255,255,0.12)`, `--nova-border-strong rgba(255,255,255,0.25)`, `--nova-border-width 1px`
- Radii: `--nova-r-sm 10px`, `--nova-r-md 14px`, `--nova-r-lg 20px`, `--nova-r-control 6px` (host `--r-xs`)
- Elevation: `--nova-elevation-0 none`, `-1 var(--shadow-sm) 0 1px 3px rgba(0,0,0,0.4)`, `-2 var(--shadow-md) 0 4px 12px rgba(0,0,0,0.5)`, `-3 var(--shadow-lg) 0 8px 32px rgba(0,0,0,0.6)`
- Spacing: `--nova-space-1..8` = 2, 4, 6, 8, 10, 12, 14, 16 px
- Type: `--nova-font-size 14px`, `--nova-font-size-caption 0.86em`, `--nova-font-size-title 1.15em`, `--nova-font-weight-selected 500`, `--nova-font-weight-title 600`, `--nova-line-height 1.4`
- Geometry: `--nova-control-height 28px`, `--nova-toolbar-height 44px`, `--nova-sidebar-width 200px`, `--nova-switch-width 38px`, `--nova-switch-height 22px`, `--nova-switch-inset 1px`, `--nova-switch-thumb #fff`, `--nova-progress-height 6px`, `--nova-progress-indeterminate 35%`, `--nova-progress-cycle 1.2s`, `--nova-progress-idle-opacity 0.5`, `--nova-textarea-min-height 64px`
- States: `--nova-disabled-opacity 0.45`, `--nova-focus-ring-width 2px`, `--nova-focus-ring-offset 2px`, `--nova-focus-ring-offset-field 1px`, `--nova-focus-ring-inset -2px`, `--nova-focus-ring-color` (host accent)
- Motion: `--nova-t-fast 120ms ease-out`, `--nova-t 240ms ease-out`

Deliberate visual changes from the tokenisation, checked in captures: controls use the 6px control radius (was 10px, `--nova-r-sm`), `.nova-app` sets line-height 1.4 (was unset), list items get a 28px min-height. Against the pre-A1 gallery captures, 21.4% of pixels differ in `nova-dark` and 18.7% in `nova-light` (text moved with the line height); the vision check reports the layout intact, with only content below the fold out of view. `nova-ui.js` maps the new host-backed tokens (`--r-xs`, `--shadow-sm/md/lg`) so guests can receive them; the host whitelist side is A2.

## Decisions

| Decision | Reason |
| --- | --- |
| The screenshot tool is a repository file, `NBOSP/tools/novaui-screenshots.mjs`, with tests in `NBOSP/tests/tools/novaui-screenshots.test.js`. Images stay outside the repository. | The brief asks for the script to be committed and the images not. |
| The stand-ins for NW.js are inert and loud: what is not reproduced throws or is recorded in `report.json`. | A stand-in that imitated NW.js would let a screenshot claim behaviour that was never rendered. |
| The kit behaviour tests are `NBOSP/tests/platform/core/nova-ui.test.js` in jsdom. | jsdom applies no CSS, so appearance is checked by rendering. |
| Commits carry the sandbox identity `Z User <z@container>`. | No other identity is configured in the sandbox. |

## Versioning check (A3)

Confirmed by tests (`tests/platform/core/app-package.libraries.test.js`, the "system library versioning" describe). A guest that declares `{"id": "os.nova-ui", "api": 1}` receives the OS's current package for that id at resolve time, both from the inline-package catalog and over the file path the real `novalib-manifest.json` uses. A system-library use carries no version: `validateUses` rejects `signer` and `sha256` for `os.*` ids, and the resolver identifies such a library as `system:<id>:<api>`, so nothing can hold a guest on a stale kit — a restyle reaches every api-matching guest at its next launch with no change on the app's side. The gates: the package's `api` must equal the requested `api` ("API mismatch"), the catalog entry's `api` must agree with the package it serves ("API does not match the OS catalog"), `systemOnly` libraries are refused to apps that are not system apps, and system libraries must be signed by NovaByte System. The only deliberate hold is the api number itself: bumping the kit's api to 2 refuses api-1 guests until they declare it, which makes a breaking kit change opt-in.

## Vendoring choice (C5)

Not decided. To settle with the user at that point: whether the bundled lit-html and @preact/signals-core files live inside `os.nova-ui` or in a sibling library such as `os.nova-render`. A library package may contain only `manifest.json`, `.js` and `.css` files.

## Package status

29 apps and 28 services, from `js/apps/novaapp-manifest.json`. A service is an entry in `js/apps/system-service-manifest.json`. Whether a service draws UI of its own has not been checked by reading its code. Sizes come from the built packages: script size excludes vendored files. Status values: `not started`, `in progress`, `converted` (rendered before and after in at least `nova-dark` and `nova-light` and checked), `no UI`.

| Package | Name | Kind | Script size | CSS size | Status |
| --- | --- | --- | --- | --- | --- |
| appmanager | App Manager | app | 192 KB | 11 KB | not started |
| browser | Browser | app | 267 KB | 15 KB | not started |
| calculator | Calculator | app | 11 KB | 0 KB | not started (baseline screenshots taken) |
| calendar | Calendar | app | 39 KB | 2 KB | not started |
| clock | Clock | app | 35 KB | 6 KB | not started |
| contacts | Contacts | app | 25 KB | 0 KB | not started |
| devconsole | Console | app | 24 KB | 0 KB | not started |
| downloads | Downloads | app | 12 KB | 0 KB | not started |
| email | Email | app | 80 KB | 0 KB | not started |
| events | Events | app | 42 KB | 0 KB | not started |
| gallery | Gallery | app | 21 KB | 1 KB | not started |
| inspector | Inspector | app | 21 KB | 0 KB | not started |
| install | Install NovaByte | app | 17 KB | 0 KB | not started |
| modules | Modules | app | 49 KB | 0 KB | not started |
| music | Music | app | 38 KB | 1 KB | not started |
| packages | Packages | app | 48 KB | 0 KB | not started |
| perf | Perf Monitor | app | 38 KB | 0 KB | not started |
| permissions | Permissions | app | 29 KB | 0 KB | not started |
| textedit | TextEdit | app | 27 KB | 4 KB | not started |
| search | Search | app | 27 KB | 0 KB | not started |
| settings | Settings | app | 224 KB | 16 KB | not started |
| terminal | Terminal | app | 67 KB | 3 KB | not started |
| sysaccess | System Access | app | 29 KB | 0 KB | not started |
| files | Files | app | 132 KB | 13 KB | not started |
| store | Store | app | 50 KB | 19 KB | not started |
| launcher | Launcher | app | 93 KB | 20 KB | not started |
| novareg | NovaReg | app | 71 KB | 0 KB | not started |
| users | Users | app | 49 KB | 0 KB | not started |
| setup | NovaByte Setup | app | 37 KB | 1 KB | not started |
| service.app-loader-optimiser | App Loader Optimiser | service | 6 KB | 0 KB | not started |
| service.background-apps | Background Apps | service | 18 KB | 0 KB | not started |
| service.calendar-notifier | Calendar Notifier Service | service | 6 KB | 0 KB | not started |
| service.debug-overlay | Debug Overlay | service | 19 KB | 0 KB | not started |
| service.default-apps | Default Apps | service | 23 KB | 0 KB | not started |
| service.downloads-history | Download History | service | 6 KB | 0 KB | not started |
| service.event-log | Event Log | service | 7 KB | 0 KB | not started |
| service.lock-screen | Lock Screen | service | 54 KB | 0 KB | not started |
| service.network-activity-log | Network Activity Log Service | service | 0 KB | 0 KB | not started |
| service.notifications | Notifications | service | 43 KB | 0 KB | not started |
| service.registry | Web App Registry Service | service | 12 KB | 0 KB | not started |
| service.scanner | File Scanner Service | service | 21 KB | 0 KB | not started |
| service.screenshots | Screenshots | service | 9 KB | 0 KB | not started |
| service.search-index | Search Index Service | service | 4 KB | 0 KB | not started |
| service.server-events-bridge | Server Events Bridge | service | 4 KB | 0 KB | not started |
| shell-ui | NovaByte Shell UI | service | 174 KB | 0 KB | not started |
| service.store-updates | Store Update Service | service | 9 KB | 0 KB | not started |
| service.system-dialogs | System Dialogs Service | service | 55 KB | 0 KB | not started |
| service.system-events | System Events Service | service | 6 KB | 0 KB | not started |
| service.tray | System Tray | service | 29 KB | 0 KB | not started |
| service.wallpaper | Wallpaper | service | 3 KB | 0 KB | not started |
| service.system-webview | NovaByte System Webview | service | 59 KB | 0 KB | not started |
| service.novabyte-system | NovaByte System | service | 17 KB | 0 KB | not started |
| service.easteregg | NovaByte Easter Egg | service | 13 KB | 0 KB | not started |
| service.media-store | NovaByte MediaStore | service | 4 KB | 0 KB | not started |
| service.session | Session Manager | service | 36 KB | 0 KB | not started |
| localisation | NovaByte Localisation | service | 5 KB | 0 KB | not started |
| service.vpn | VPN Service | service | 11 KB | 0 KB | not started |

Two services are marked `headless` in their manifest: `service.easteregg` and `service.vpn`. `service.network-activity-log` has no script in its package.

## Components added during conversion

None yet. For each component added, record its name, the app that needed it, and whether third-party apps receive it (this follows from the result of A3).

## Not verified

- Everything specific to NW.js, listed under "Not reproduced" above.
- The order in which the shell applies a theme and the kit's appearance listener reads the tokens (the one-tick deferral). This is task A5.
- That tokens reach a sandboxed guest live. No sandboxed guest has been rendered.
- The OS running in its real target, NW.js 0.122.0 with Chromium 159. The sandbox has Xvfb. The `nw` package (0.122.0) is installed without its browser binary because dependencies were installed with `--ignore-scripts`. Installing the binary and running the OS under Xvfb was not attempted.
- Whether each service in the package table draws UI.

## Style switch and flat example (A4)

Done. `novaStyle` (default|flat) is a setting and an appearance field: it rides `nova:appearance:get/set/changed` with its own validation, and `applyAppearance` mirrors it onto the root as `data-nova-style` (flat sets the attribute, anything else clears it), so guests get the style the way they get motion. The gallery writes the setting through the settings service and follows `settings:changed`, so its selects show live values; the screenshot tool writes both the setting and the attribute, because apps have no style consumer of their own yet. The flat block restyles through kit tokens only: elevation zeroed, radii 6/8/10px with 4px controls, and `--nova-border` mapped onto `--nova-border-strong`. Rendered with `--styles flat` in `nova-dark` and `nova-light` (`novaui-shots/report.json` records `novaStyle: 'flat'`; pixel diffs confirm the border and radius changes land on the component rows in both themes). Docs and the docs contract now say six appearance fields. Open: the shell does not consume `novaStyle` itself (Phase 2), so on the host only a fixture like the gallery applies it.

## Known gaps (A5)

Each checked against the tree; none is a guess.

- Font size reaching guests: closed for the kit by A1/A2. `--font-size` is on the token whitelist (now asserted by the appearance test), the kit maps it to `--nova-font-size`, and every kit component takes its size from that token, so a guest's kit text follows the host's font-size setting on the next appearance push. Not yet provable live: the guest render path does not run in plain Chromium, and text a guest styles outside the kit is that app's own CSS, not the kit's.
- High contrast affecting the kit: real gap, total on the kit side. `data-nova-contrast` is set on the root (`nova-ui.js`) but no CSS anywhere styles it — the shell's high contrast works through the `no-glass` class on the host root (`applyAccessibility`), which changes host chrome only, and the glass variables stay host-only. A guest's kit rendering does not change under high contrast today. Closing it means adding `[data-nova-contrast="high"]` rules to the kit; deliberately left out so Part A stays documentation-only.
- Reduce motion zeroing transitions: closed in the kit. All 16 transition consumers use `--nova-t`/`--nova-t-fast`, both zeroed under `[data-nova-motion="reduced"]`, and the indeterminate progress bar is disabled under both the attribute and the `prefers-reduced-motion` media query. The kit's one deliberate exception since C1 batch 5 is the loading spinner, whose rotation is functional rather than decorative — a frozen spinner reads as broken, and the loading text beside it carries the meaning. The host zeroes `--anim-speed` and the wallpaper animation. Motion in a guest's own CSS is that app's job.
- The one-tick deferral: kept. The guest appearance push reads tokens in a `setTimeout(0)` because the shell's own `settings:changed` listener applies the theme to the host root, and listener order across modules is not guaranteed; reading a tick late is the only ordering-independent correct read. Removing it needs a guaranteed order (the settings service applying host visual settings before emitting, or a documented registration order). The practical cost of keeping it is one macrotask of latency per appearance push. The shell's listener handles theme, accent, accessibility and wallpaper keys — `novaStyle` is not among them (the A4 open item, Phase 2).

## Components (C1)

Grounded in the built apps' code, not the brief's list order: packages and users build `label > input[type=checkbox] + span` rows by hand (three checkboxes in packages' install options), email renders `span.em-sb-badge` unread counts, store and system-dialogs build raw `<select>`s, and no app consumes the `.nova-input` classes yet. C2 folds into C1: every component is property- and attribute-driven from birth.

- **nova-checkbox** (packages, users): mirrors nova-toggle's contract — role=checkbox, click and Space/Enter flip, `checked` property mirrors the attribute, `change` bubbles, disabled blocks activation — with the label as the element's own content; the box is a ::before and the check a rotated ::after, so no child DOM is managed. Gallery shows all five states plus forced hover; rendered in `nova-dark` and `nova-light`.
- **nova-badge** (email, store): CSS-only, `variant` accent (default) | danger | neutral and a `dot` mode; the danger background derives from `--nova-danger` through color-mix, keeping literal colours out of the kit. Tokens: `--nova-checkbox-size`, `--nova-badge-size`.
- **nova-text-field** (users, settings, browser): a native input inside does the editing; the host carries border, invalid state and events. The apps' attribute set (type, value, placeholder, maxlength, min, max, step) passes through and stays mirrored; `invalid` becomes aria-invalid plus a danger border; input and change are re-dispatched from the host with the inner journey swallowed, so apps hear one event per edit with the host as target.
- **nova-select** (store, system-dialogs): adopts `<option>` children into a native select before or after connection, so the dropdown stays native; value and disabled mirror, change re-dispatches like the text field. Focus rings on both wrappers use `:focus-within` plus a class-only `.nova-focus` rule — the forced-class convention (class sits where the pseudo sits) applies to pseudo classes, and `:focus-within` is not one. Rendered in both themes; 63 kit/gallery tests green.
- **nova-stepper** (users): flanks a native number input with −/+ buttons; the input's arrow keys step natively so the buttons carry `tabindex="-1"` and `aria-hidden`. Bumps start an empty field at min, clamp to min/max, and round to the step's decimals, so fractional steps never produce float garbage. Single-event contract as the text field. Token: `--nova-stepper-width`.
- **nova-field** (users): wraps the slotted control in a real `<label>` — clicks on the label focus the control — with the text from the `label` attribute in a dedicated text node so relabelling never touches the control, and the control stretches to the row width, which is the users form's shape.
- **nova-slider** (browser, music): wraps one native range input; the filled portion of the track is `--nova-slider-progress`, kept in sync with value, min and max (cleared when the numbers stop being meaningful), so the accent fill, token track and elevation-shadow thumb stay theme-driven. Single-event contract as the other wrappers; `:focus-within` plus the class-only `.nova-focus` rule. Tokens: `--nova-slider-track`, `--nova-slider-thumb`.

- **nova-spinner** (store, devconsole, email): CSS-only accent ring over an accent-muted track with a `size="large"` preset. It keeps turning under reduced motion — a loading indicator whose rotation stops reads as broken, and the text beside it carries the meaning — recorded as the kit's deliberate second animation alongside the progress bar. Tokens: `--nova-spinner-size`, `--nova-spinner-cycle`.
- **nova-empty-state** (browser, packages): heading and hint as attribute-driven text nodes ahead of the slotted actions, in the kit's title and caption styles.
- **nova-banner** (users, settings): four variant palettes derived from the token colours through color-mix; `dismissible` adds a close button dispatching `dismiss` (the app decides removal) and `dismiss-label` sets its aria-label.

- **nova-avatar** (contacts, users): CSS-only initials circle, accent-muted on accent; the apps compute the initials, the kit sizes and colours them (24/34/44px presets, font scales with the circle). Token: `--nova-avatar-size`.
- **nova-breadcrumb / nova-crumb** (system-dialogs): role=navigation container; crumbs mirror nova-list-item's contract — makeActivatable with role=link, click and Enter dispatch a `select` CustomEvent with `detail.value` (text-content fallback) — while a `current` crumb is inert with `aria-current="page"` and plain-text styling. Separators are CSS-generated between adjacent crumbs; `current`/`disabled` read at connection, matching the dialogs' rebuild-on-navigate pattern.
- **nova-card** (store): the static elevated panel the store composes its detail views from; buttons stay nova-buttons.

- **nova-sheet** (system-dialogs): the element is the overlay; its panel carries role=dialog, aria-modal and the heading as aria-label. Escape, the backdrop and the built-in close button all dispatch `close` — the app owns the `open` attribute, which also focuses the panel so Tab lands inside (the container suppresses its focus ring). The gallery scopes the demo overlay with a class override; apps get the fixed, window-covering default. Token: `--nova-overlay`.
- **nova-tabs / nova-tab** (browser): roving tabindex horizontally; a tab mirrors nova-list-item's contract — click selects exclusively within the tablist, `select` bubbles with `detail.value`, a selected or disabled tab ignores clicks, and arrows move the tab stop without selecting, consistent with the lists. The app renders and switches the panels.
- **nova-disclosure** (settings): header button toggles a body wrapper; `open` mirrors through `aria-expanded` and the chevron transform exactly as settings' permission rows do, `toggle` bubbles with `detail.open`, and late children are adopted like the select's options.

Toolbar groups are not built: nova-toolbar plus nova-button composition already covers the cluster shapes. Radio and tables stay settled/deferred as recorded above; native `title=` tooltips are the apps' pattern and not a kit need on their own.

C1 lesson worth keeping: wrapper blocks whose names are class names on plain divs (`.nova-sheet-panel`, `.nova-disclosure-header`) must be class selectors — a bare `nova-sheet-panel` type selector matches `<nova-sheet-panel>` elements, which never exist, and the browser silently renders UA styling. The first probe caught it (transparent sheet panel, unstyled disclosure rows); the fix is in the css and both themes render correctly.

C3 and C4 are done, with C5's location decision recorded: both primitives are vendored as committed ES-module bundles built by `tools/vendor-bundles.mjs` from pinned devDependencies (lit-html 3.3.3, @preact/signals-core 1.15.0, esbuild 0.28.2) into separate system libraries `os.lit-html` (core plus the stable directive set, 47 exports) and `os.signals-core`. Not inside os.nova-ui: the kit stays dependency-free, apps import one primitive without the other, each keeps its own pinned version. Both are declared to the loader in `index.html`, both carry `systemOnly: false` so sandboxed apps can request them through "uses", and the libraries-catalog test's third-party allowlist lists them — the contract os.nova-ui already had. The loader validates every manifest export against the bundle's actual exports, which caught `unsafeMathml` versus lit's real `unsafeMathML` before it could ship; the section probe confirms the shell boots with both libraries and zero console errors. jsdom tests (`tests/platform/core/vendor-bundles.test.js`) cover lit's render/re-render, repeat reconciliation, event binding and `nothing`, and signals' tracking, computed, effect disposal and batching.

C7's calculator half is done (`ab6c332`). The manifest declares `uses`: os.nova-ui, os.lit-html and os.signals-core, and the app consumes the vendored bundles through the platform's own surface — the frozen `window.NovaLibraries` the runtime defines for apps with `uses`, identical for the trusted host and the guest bootstrap, so no loader changes were needed. One engine, two mounts: the parser and key-action switch are shared; `mountNova` is the fixture (a `nova-text-field` display — the kit gained `readonly` as a passthrough attribute for it — expression and evaluation state on signals with the display and result line as an effect of them, and the twenty-one-button grid rendered by lit-html from one template with per-button `@click` bindings); `mountClassic` is the previous plain-DOM implementation kept verbatim, running synchronously wherever `NovaLibraries` is absent so the guest HTML path and test harnesses work unchanged. The nova mount is proven end to end in jsdom (`tests/apps/calculator.nova.test.js`): the harness evals the real kit with its trailing export stripped — the contract `novalib-entries.js` already relies on — stands in for the platform with the real vendored bundles, and asserts the element tree, signal-driven display and result lines, the keyboard mapping and evaluation through the buttons. Harness note: `import.meta.url` is not dependable as a file URL once the bundles are in a test's import chain, so the fixture test anchors on the process cwd. All three calculator suites plus kit and gallery pass: 108 tests.

C7's second half is done (`3e43770`): `tests/fixtures/packages/com.example.nova-fixture` is the guest-side consumer, following the com.example.* fixture conventions. Its classic app.js reads `window.NovaLibraries` from the manifest `uses`, imports the vendored bundles and renders one lit template whose effect re-renders from signal state; without the libraries it degrades to a danger banner naming the `uses` mechanism. The suite ties it to the real system — the three uses must exist in the catalog with api 1 and `systemOnly: false`, the degraded boot shows the banner, and the libraries boot proves signals drive lit (two clicks: count 0→2, list 2→4 items).

**Part C is complete end to end**: components (C1), property/attribute driving (C2), the vendored bundles (C3/C4), the vendoring decision (C5), jsdom tests (C6), and both adoption fixtures (C7). The fixture's webview and iframe runtime checks stay with Phase 3, where the built runtime is exercised.

Part D so far: `c61ed83` adds the motion scale's slow tier (`--nova-t-slow`, zeroed by both reduced-motion blocks) and the experimental `nova-nav`/`nova-nav-item` — the tab contract with link styling, renamed to the kit-wide `selected` attribute after `exclusiveSelect` turned out to hardcode it. `9552bfc` adds `nova-modal`, the native `<dialog>` under the sheet contract: showModal/top-layer/backdrop, Escape prevented and translated to `close`, the app owning `open`; the gallery demo is the honest interactive one after a live diagnosis showed the "fallback view" cell getting upgraded to a top-layer modal in Chromium. `44277fb` adds the self-wiring `nova-popover` element — `for` and `placement` attributes drive the CSS anchor-positioning pair, show/hide/toggle fall back to the open attribute in jsdom, disconnect releases the anchor — with `NovaUI.createNovaPopover` delegating to it; the helper-only first cut broke eleven gallery tests because the gallery source runs without a NovaUI global, and the element-as-API rewrite is the better contract. `7f2f213` completes the brief's list: `NovaUI.createNovaContextMenu` (right-click menu of list primitives at the pointer, action-then-close, destroy-safe) and `NovaUI.createNovaDragReorder` (pointer plus Alt+Arrow reordering of live DOM nodes, `reorder` events with from/to/order, destroy-safe).

**Part D is complete**: dialog sheet, popovers with anchor positioning, nova-nav, context helper, drag-reorder helper, transition tokens. Gallery now has 27 sections; kit and gallery suites stand at 99 tests.

## Field bugs in the C7 plumbing (2026-12-19)

Two bugs found by exercising the screenshot tool against the C7 fixture:

- `--styles glass` was accepted and did nothing (41292686): the tool validated themes and flags but not styles, wrote any value to `data-nova-style` and recorded it in report.json, while the kit deletes every style it does not know — "glass" captured the default render under a wrong file name (69 differing pixels, channel noise, where the real flat switch moves 6,553). The tool now validates `--styles` against `ALL_STYLES` (`default`, `flat`) and exits with an error before the browser starts; `parseArgs` is exported for the tests.
- `window.NovaLibraries` was never defined on the trusted-host path. The C7 note above claimed the host and guest paths are identical — that was not true when written: `libraryLoaderScript()` defines `NovaLibraries` only inside the `<webview>` guest, so the host calculator read nothing and ran `mountClassic` silently, with both `.catch(() => mountCalculator(root))` fallbacks hiding the import failure (repro: report.json said kitElements 0; an init-script shim made it 21). Fixed in two layers: `launchUnrestrictedHostApp()` now defines `window.NovaLibraries` from the same `buildUnrestrictedLibraryApi()` result it already builds — the guest's frozen surface (`writable: false`), kept visible for the entry script and `init()` and restored afterwards, because the host document outlives the launch and must not keep one app's library api (async continuations hold the captured object); and both calculator fallback paths `console.warn` now, so a silent fallback can not masquerade as success again. Verified: the app-sandbox.libraries test pins entry+init seeing `NovaLibraries === options.novaLibraries` with the window clean afterwards; the four calculator and lifecycle suites pass (31 tests); the rendered calculator capture shows kitElements 21 with only the three documented console errors. The calculator's classic-mount suites pass unchanged with the warns added. The screenshot tool closes the loop from its side: a capture whose app declares `uses` but renders zero kit elements now fails the run instead of being recorded (`assertKitEvidence`, fed each target's `manifest.uses` read from the live registry), so a silent fallback can never produce a green report again.

## Phase 2: shell surfaces

system-dialogs first (this commit). The file dialog's modal is now
nova-sheet: the element is the overlay, the panel picks up the host's
`.modal-dialog` + `.system-file-dialog` classes after connection so the
dialog's own layout, sizing and entry animation still apply, and the title
moved into the sheet header (host CSS pads it; the toolbar's top border
stays the divider). Escape, backdrop clicks and the header close button come
from the sheet contract and all cancel through one `close` listener; the
dialog's own keydown now handles only Enter-in-nameInput. The address bar is
nova-breadcrumb/nova-crumb: one crumb per segment with `value` carrying the
target path, the last crumb `current`, separators CSS-generated (the
chevron-right separator span and its helper are gone), and navigation
through one `select` listener on the bar. The bar keeps its host class for
its own chrome and the edit-mode toggle.

Verified: 28 jsdom tests (the kit is eval'd into the window with its
trailing export stripped, the calculator nova test's treatment; the cancel
test dispatches Escape on the sheet panel and click/Enter on the sheet
element). Repaired a stale test found failing on pristine main: save-mode
"New file" expected an immediate empty file on disk while `createNewFile`
deliberately defers the write to confirm — the test now pins the deferred
contract instead. Boot probe: 29 apps, only the five documented console
errors. No capture of the dialog itself: it is a service with no WM window,
so the tool's `--app` path cannot open it; the jsdom suite is the render
check until the conformance script reaches services.

Superseded but kept until the conformance pass: `.modal-overlay` (other
host modals still use it), `.system-file-dialog-crumb`, `-sep`, `-current`
and `.system-file-dialog-title`.

notifications second (this commit). The toast is nova-banner on the host's
glass card: the banner owns the variant palette (toast type -> variant:
info->default, success/warning/error->success/warning/danger) and the
dismiss contract — its built-in close button dispatches `dismiss`, with the
aria-label riding `dismiss-label` — while the kept `.toast` class overrides
the surface to the glass card and keeps the geometry and the in/out
animations; the kit's variant border tint and the host's inline-start
accent edge compose (the class wins the surface, the kit wins the border
colour). Action buttons in the toast and the panel rows are nova-button
primary now — the hand-styled `ACTION_BUTTON_STYLE` and its hover-wiring
helper are gone — and the row dismiss is a nova-button carrying the old
class so its quiet styling survives. The panel's hand-built progress bar is
nova-progress (determinate via value/max; the indeterminate sliver is its
no-value state), and the empty state is nova-empty-state. The rows stayed
structural divs: nova-list-item is a listbox option (single-choice
selection), the wrong semantics for a feed with per-row controls.

Verified: 19 jsdom tests (kit eval'd into the harness; the toast close test
clicks the banner's `button[data-nova-dismiss]`; the progress test asserts
aria-valuenow/aria-valuemax and the `--nova-progress` percentage instead of
inline fill widths). Boot probe with the rebuilt service: only the five
documented console errors. No capture: the toast and panel have no `--app`
path through the tool; the jsdom suite is the render check until the
conformance script reaches services.

Superseded but kept until the conformance pass: `.toast-close`,
`.empty-state`, `.text-muted` (still used elsewhere).

tray third (this commit). The volume slider in the shell markup is
nova-slider now: the kit owns the track, thumb and focus ring
(`--nova-slider-progress` replaces the host's `--volume-level` appearance
variable, and the service's appearance-sync helper is deleted), the host
`.value` getter/setter still drives it, and the input event reaches the
service re-dispatched from the host exactly as browser and music already
receive it. The wifi flyout's quick-setting toggles are nova-toggle
switches — state read from NetworkManager, unavailable backends render as
a disabled switch, and the apply-then-refresh flow keeps the old
disable-during-apply behaviour; the On/Off text labels are gone (the
switch carries the state). The calendar, battery and power-menu surfaces
stayed host-owned: they are shell chrome, not kit primitives.

Two kit fixes fell out of the conversion, both kit-tested: NovaSlider's
programmatic `value` setter now re-syncs the filled track (the per-user
volume restore writes `.value` directly and the fill stayed at the stale
percent), and the wrapper elements' inner-journey swallow is
`stopImmediatePropagation` instead of `stopPropagation` — a listener on
the wrapper host itself (the tray's volume section) heard the original
inner event on top of the re-dispatch and applied every volume change
twice. All seven swallow sites (text field, select, stepper, slider) got
the fix, which is what the "apps hear one event per edit" contract always
meant.

Verified: tray suite 16, kit suite 102, calculator nova and gallery suites
green (123 with the consumers); browser tests 41 for the slider path;
`--libraries-only` rebuilt with no novalib-manifest change (the manifest
carries no hashes); boot probe clean (only the five documented console
errors).

Superseded but kept until the conformance pass: `.volume-popup
input.volume-slider` and its thumb/track rules (the inner input has no
class now), `.volume-slider` width stays for the host.

launcher fourth (this commit). The launchpad search field is
nova-text-field — the kit's wrapper with the native input inside — driven
through the host's `.value`, re-dispatched input events and the new
`focus()`/`select()` forwarding (the launcher focuses and selects the
search on every open; the kit test pins the forwarding). The pill styling
stays host-owned: `.launchpad-search` is a class rule and wins over the
kit's host rules, and its `:focus` selector became `:focus-within`
because focus now lands on the inner input. The no-results row is
nova-empty-state (heading attribute, same id and display toggling). The
launchpad tiles, desktop icons and taskbar stayed host chrome — an icon
grid and stateful taskbar buttons are not kit primitives.

The screenshot tool's evidence changed with this step: `kitElements` now
counts every `nova-*` element in the capture instead of a hardcoded tag
list that went stale the moment C1 added components beyond the Phase 0
primitives; `kitClasses` is unchanged.

Verified: launcher and kit suites green (100 tests combined, including
the forwarding test), tool tests 25. A boot probe is clean; a capture of
the launcher itself is not reachable through `--app` — it is the home
surface, not a windowed app, so `WM.createWindow` never produces an
`.app-window` for it; the jsdom suite is the render check.

Superseded but kept until the conformance pass: `.launchpad-search`
padding/background/border rules that restate what the kit now owns (the
class also carries the pill shape and the width, which stay).

lock-screen fifth (this commit). The account tiles' and the guest tile's
initials circles are nova-avatar — the app computes the initials (custom
short avatars pass through, otherwise first letter of the display name),
the kit owns the circle's token colours, and the kept `.lp-avatar` class
holds the picker's 64px size over the kit's default. The numpad,
biometric and account-tile buttons stay native `<button>`s on purpose:
the kit's nova-button keyboard activation is a no-op `activate()`, so the
wrapper would be a strict downgrade for a security keypad that must keep
native Space/Enter semantics; the document-level keydown path does the
typing either way.

Verified: lock-screen suite 25 tests (kit eval'd into the harness for
the avatar upgrade), boot probe clean.

Superseded but kept until the conformance pass: `#lock-screen .lp-avatar`
dimension rules that restate the kit's circle (the class keeps the 64px
size the picker needs).

shell-ui sixth (this commit) — the last surface of Phase 2's first list.
ModalService.show is nova-sheet now: the element is the overlay, the
panel picks up the host's `.modal-dialog` class and the `modal-variant`
dataset (developer-warning inline styling included) after connection,
the title moved into the sheet header, and Escape, backdrop clicks and
the header close button all resolve null through the sheet's `close`
event — the delegated click handler keeps handling the action buttons
and the explicit backdrop branch (a double terminate is guarded by the
promise semantics and removes twice harmlessly). The focus rule changed
from "first button anywhere" to the first `.modal-actions` button,
because the sheet header's close button would otherwise win, and opening
the sheet focuses the panel so Tab lands inside. The prompt input,
`[data-modal-value]` selection tracking, submit-selection and
submit-custom flows are untouched.

Repaired two cover tests found failing on pristine main: they pinned a
never-implemented input-open contract ("any button returns the input
value, even explicit-null Cancel"). The handler's real contract —
explicit-null buttons still cancel, everything else resolves the input
value — is what the code and showPrompt's own comment always said; the
tests now pin that.

Verified: shell-ui suite and cover suite green (139 tests, kit eval'd
into both harnesses), boot probe clean. No capture: the modal opens only
through app flows; the jsdom suites are the render check.

Superseded but kept until the conformance pass: `.modal-overlay` and
`.modal-title` remain for the plain-overlay modals that still use them
(appmanager, easter-egg); shell-ui's sheet modals no longer do.

Conformance script (this commit): `tools/novaui-conformance.mjs` is the
ratchet for superseded usage. It counts the eight superseded host
patterns (modal-overlay, modal-title, the file-dialog title and crumb
trio, toast-close, empty-state) in every shipped js/html/css file under
js/apps plus the host index.html and style.css, and compares the counts
against `tools/novaui-conformance-allowlist.json` per file: a count above
its allowance, or a superseded class appearing in a file with no entry,
fails with a nonzero exit. Matching is boundary-aware so the kit's own
elements never count (nova-empty-state is not "empty-state") and longer
host names never false-match (modal-titlebar is not modal-title).
`--update` rewrites the allowlist from the tree — the deliberate move
that accompanies every conversion, shrinking entries as surfaces
convert; the baseline records the current leftovers (appmanager's
plain-overlay modal and empty states, settings' empty states, and the
superseded CSS rules still in style.css). The vitest suite pins the
matcher boundaries, the violation logic, and keeps the allowlist in
lockstep with the tree: no regressions, no slack, no stale entries.

Settings (this commit) through the new `NovaUI.createNovaToggle` helper:
a label + nova-toggle row with the app's `onChange` deciding what a flip
means, `rowClass`/`labelClass` carrying the host's row styling, and an
AbortSignal for the page lifecycle (kit-tested, five tests). Settings'
manifest declares os.nova-ui in "uses"; its init awaits the library
import and five plain toggles (24-hour clock, taskbar clock, reduce
motion, transparency, do-not-disturb) go through a local `buildToggleRow`
that uses the kit when the library resolves and falls back to the
hand-built role=switch button otherwise — the calculator's two-mount
pattern, so bare guest HTML and test harnesses keep working. The
developer-mode toggle stays hand-built on purpose: its confirm dialog has
to be able to leave the switch unflipped, which a self-flipping kit
switch can not express.

Two things the conversion surfaced:

- The screenshot tool's kit-evidence guard caught a real failure on the
  first Settings capture: the app rendered its own runtime-guard page in
  plain Chromium ("App data directory missing" — the app needs the real
  NovaByte system context), which a uses-declaring manifest must never be
  allowed to pass off as kit content. The guard's error now carries the
  window's child count and a content snippet (also recorded in
  report.json), so a silent fallback, an error page and a timing race are
  distinguishable. Settings is not --app-capturable in this environment;
  the jsdom suites are the render check.
- The capture also caught a real Settings bug: the library import
  resolves to the module namespace, and calling NovaUI.createNovaToggle
  on the namespace threw mid-render. The fix destructures the export
  (`({ NovaUI } = await ...import('os.nova-ui'))`).

Verified: settings suite 20 (one new test boots the app with a
NovaLibraries shim mirroring the helper's DOM contract and drives the
clock toggle through a real nova-toggle; the other 19 exercise the
fallback path), kit suite 105, tool and conformance suites green — 153
tests across the six touched suites; conformance clean.

nova-avatar (the commit before the docs): the kit shipped the avatar's
CSS — the initials circle, `--nova-avatar-size`, the small and large
variants — and two shell surfaces render `<nova-avatar>`, but no
component was ever defined; the element never upgraded and the
lock-screen test comment claiming it did was describing nothing. The
component now matches the CSS contract: apps compute the initials, the
kit adds role=img and an accessible name from `label` or the initials,
decorative avatars stay unnamed. Three kit tests; the element count is
26.

Phase 3 docs (this commit) — the kit is fully documented:

- `docs/nova-ui.md` is new and registered in `DOC_FILES`: the library
  card, the `uses`/import contract with the two-mount fallback, the
  29-token host↔kit bridge table, all 26 components with their
  attributes and events, the five composition helpers, styling rules,
  the testing and tooling conventions (kit tests, screenshot tool with
  the kit-evidence guard, conformance ratchet), the migration playbook
  with the superseded-pattern table, and §8 is the change list for the
  novaapp-builder skill (manifest scaffolding, import pattern, element
  vocabulary, token-only styling, conformance and kit-evidence checks).
- The docs test's custom-element inventory now scans `nova-ui.js`
  (ELEMENTS table keys plus direct defines), so every kit element must
  appear in api-reference.md AND examples.md — structural, not
  narrative. api-reference.md gains §10 (the 26-element
  attribute/event inventory plus the helpers), examples.md gains §41
  (manifest, import, actions/inputs, status/navigation, overlays,
  sidebar/nav/popover fences — html fences pass html-validate, the js
  fences run clean against the mocked bridge).
- guide.md: the `uses` rows now document both shapes — system libraries
  `{ id, api }` with pinning rejected, third-party `{ id, signer,
  sha256 }` with `api` rejected — which is what
  `os.library-package.validateUses` actually enforces; the old text
  documented only the third-party shape. New §4.1 covers
  window.NovaLibraries on host and guest with the destructure pattern
  (the former §4.1–4.5 renumbered to §4.2–4.6; no cross-references
  existed). index.md links the new doc.
- Found and fixed while documenting: guide.md's manifest-table edit
  briefly glued two lines together (caught in the self-check, repaired).

Verified: docs suite 280/280 — every fence declared and validated, the
executed examples clean against the mocked bridge, the element inventory
complete in both reference docs, guide section numbering sequential.

Visual review fixes (this commit) — a full pass over the gallery in
nova-dark found real bugs, contrast failures and layout drift, all fixed
and re-verified in fresh captures:

- The checked checkbox drew a diamond: the ::after mark was a 4.5×8 box
  wearing 5px borders. The mark is now proportional to the box
  (border-box, max(2px, size/8) strokes, 43°), so it is a check at every
  --nova-checkbox-size, disabled included.
- Contrast on dark surfaces: slider unfilled tracks (was sunken-on-
  sunken, invisible) now use the border colour; spinner rings moved to a
  --nova-spinner-track token derived from the text colour; the neutral
  badge gets a text-coloured fill, the dot is solid accent; banner
  dismiss × and empty-state headings carry full text colour; selected
  list items add accent text so the highlight actually reads.
- Consistency: nova-select, nova-stepper and nova-slider containers have
  the control radius, so their focus rings are rounded like buttons';
  raw .nova-input/.nova-textarea use the elevated fill (matching
  nova-text-field) and grow a danger border on aria-invalid; a field
  with a disabled control inside dims whole.
- Breadcrumb separators get an inner margin matching the flex gap, so
  "/" sits evenly between segments.
- Gallery: fields and empty states share top edges (.ng-fill rows) and
  the role select stops touching its neighbour; modal, popover,
  disclosure and breadcrumb demos moved into padded rows (no more
  edge-to-edge card-in-card borders); the sheet demo box and its scoped
  backdrop are rounded; grid demo cells are nova-cards (nova-pane cells
  were invisible); .nova-pressed no longer orphans onto its own line.
- Gallery sidebar: the section nav now tracks the active item
  (selected moves on click, first item starts selected) — the kit had
  the highlight, the fixture never used it.
- Render tool: the gallery capture pins the pane to the top (it used to
  screenshot wherever the scroll happened to be), grew --gallery-slices
  (clamped, overlapping walk of the pane) and logs the pane's group
  count and scroll metrics so a truncated capture is diagnosable.

Verified: kit, tool, gallery and lock-screen suites 169/169; probe boot
clean (no new console errors); the gallery re-captured in 12 slices and
every fix confirmed in the renders — checkmark, tracks, spinner, badge
dot, banner ×, headings, highlights, rings, fields row, sheet corners,
padded demos, grid cells.

## Next action

Phase 2, apps — one app per commit:

1. Phase 3's documentation is done: `docs/nova-ui.md` in `DOC_FILES`,
   the element inventory enforced for api-reference and examples, the
   guide's `uses` section corrected for both library shapes, and the
   novaapp-builder change list written (§8 of nova-ui.md). Remaining
   Phase 3: the sandboxed fixture checked in the webview and iframe
   runtimes (needs the built runtime, like integration R9).
2. Phase 2's first list is complete: system-dialogs, notifications, tray,
   launcher, lock-screen and shell-ui — done (see Phase 2 above), the
   conformance script with its baseline allowlist is in, and Settings runs
   on the createNovaToggle helper. Next: superseded classes shrink as the
   remaining surfaces (appmanager, small and large apps) convert; then the
   allowlist empties.

Note on A2: the brief's "existing ipc appearance test" is the integration R9 section of `tests/integration/real-use.suite.js`, which needs the built webview runtime and has not been run. The new `tests/platform/core/sandbox-ipc-appearance.test.js` unit-tests `getPublicAppearance` in jsdom instead (the whitelist region is sliced out of ipc.js, as iframe-heartbeat.test.js does for the bridge).

## Plan after step 1

Part A, restyle reach:

- A1: add the tokens a restyle needs (radii, border width, elevation levels, a spacing scale, a type scale, control and row heights, focus ring, selection and hover strengths), each with a fallback to the host variable where one exists. Replace the literal values in `nova-ui.css` and list the starting values.
- A2: add every themeable token to `PUBLIC_APPEARANCE_TOKEN_VARS` in `js/libraries/os.sandbox-ipc/ipc.js`, never the glass variables, and extend the existing ipc appearance test.
- A3: versioning check. Confirm it with a test, document it, stop.
- A4: `data-nova-style="default|flat"`, the plumbing for host apps and guests, and one flat example (no elevation, stronger borders, smaller radii), rendered and tuned.
- A5: known gaps. Font-size changes reaching guests, highContrast affecting CSS, reduceMotion zeroing transitions, and the one-tick deferral.

Part B, layout: `nova-stack` and `nova-grid`, CSS only, with gaps taken from the spacing tokens.

Part C, components and declarative UI: C1 the components (text field, search field, select and menus, checkbox and radio, slider, stepper, tabs, disclosure, tooltip, badge, avatar, table, card, empty state, banner, spinner, breadcrumb, split view, sheet and modal, toolbar button groups, form helpers), each confirmed against a real app need first. C2 makes every component property- and attribute-driven. C3 and C4 vendor lit-html and @preact/signals-core as one bundled file each. C5 is the vendoring location (stop). C6 adds jsdom tests. C7 proves opt-in adoption with the calculator and the third-party fixture.

Part D, experimental extras, each about 100 lines: a sheet and modal on `<dialog>`, popovers on the `popover` attribute with anchor positioning, `nova-nav`, a context helper, a drag-reorder helper and transition tokens.

Phase 2, apps: the shell surfaces (system-dialogs, notifications, tray, launcher, lock-screen, shell-ui), then Settings through a `createNovaToggle` helper, then a short summary in this file without pausing, then the small apps (calculator, clock, textedit, downloads) and the large ones. One app per commit. After all apps: a conformance script with an allowlist, and removal of `.btn` and `.toggle` only where no usage remains.

Phase 3, third party and docs: a sandboxed fixture app (templates and signals) checked in the webview and iframe runtimes, `docs/nova-ui.md` registered in `DOC_FILES`, the `uses` section of `docs/guide.md`, and a list of changes for the novaapp-builder skill, which lives outside this repository.
