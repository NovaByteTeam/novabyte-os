# NovaUI screenshot harness

Renders one app from `NBOSP/js/apps/` in headless Chromium with the real OS
stylesheet, the real NovaUI kit and the real shell helpers (i18n, `createEl`,
`svgIcon`, modals, context menu), inside a window shell built like the one
`shell-ui/wm.js` makes. The host services the app reads (FS, registry,
settings, downloads, ...) are stubbed by the app's scenario file, so the
screenshots show populated states.

```
node scripts/nova-harness/run.mjs --list
node scripts/nova-harness/run.mjs --app com.nbosp.downloads
node scripts/nova-harness/run.mjs --app com.nbosp.files --scenario populated --theme nova-light --full
```

Screenshots land in `../nova-harness-shots` next to the repo unless `--out`
says otherwise. Every console error, page error and failed request is
printed under the screenshot it happened in. `--eval "<js>"` evaluates a page
expression after the scenario and prints its JSON, for measuring a layout.

## Scenarios

`scenarios/<app folder>.mjs` exports `{ scenarios: { <name>: { setup, run, settle } } }`.

- `setup(window)` runs in the page before the harness boots. It usually
  assigns `window.__novaHarnessSetup`, which the harness calls after the
  generic stubs in `stubs.js` are in place; that is where a scenario installs
  its own `window.FS`, services or registry data.
- `route(page)` installs Playwright request routes before the page boots,
  for an app that fetches its data (a mail or store API, say).
- `run(page)` drives the page with Playwright after the app's `init()`:
  click, type, open dialogs.
- `settle` is the wait in milliseconds before the capture (default 400).

A scenario without a file gets the generic stubs only.
