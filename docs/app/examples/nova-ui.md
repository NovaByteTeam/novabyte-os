# 41. NovaUI kit — components in practice

The kit (`os.nova-ui`) gives your app one set of custom elements and design
tokens that follow the user's theme. Declare the dependency, import the
named export, and build from primitives; the full component inventory,
token table and troubleshooting live in [`nova-ui.md`](../../ui/nova-ui/index.md),
and §10 of [`api-reference.md`](../../reference/index.md) is the quick
attribute/event reference.

Declare the system-library shape in the manifest (no signer or hash for
`os.` libraries — that pinning is for third-party packages):

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 }
  ]
}
```

Import and destructure the export, keeping a hand-built fallback for
bare-HTML contexts:

```js
const kit = await NovaLibraries.import('os.nova-ui');
const NovaUI = kit?.NovaUI;
if (typeof NovaUI?.createNovaToggle === 'function') {
  document.querySelector('#status').textContent = 'kit ready';
} else {
  document.querySelector('#status').textContent = 'fallback controls';
}
```

The action and input primitives cover every interactive control an app
page needs; attributes drive state, and `change`/`input`/`select` events
carry the meaning:

```html
<div class="prefs">
  <nova-button variant="primary">Save</nova-button>
  <nova-button disabled>Archive</nova-button>
  <nova-toggle checked aria-label="Wi-Fi">Wi-Fi</nova-toggle>
  <nova-checkbox>Skip signature verification</nova-checkbox>
  <nova-text-field type="search" placeholder="Filter devices"></nova-text-field>
  <nova-select value="24h">
    <option value="12h">12-hour</option>
    <option value="24h">24-hour</option>
  </nova-select>
  <nova-stepper value="10" min="1" max="60" step="5"></nova-stepper>
  <nova-field label="Volume">
    <nova-slider value="40" min="0" max="100"></nova-slider>
  </nova-field>
  <nova-segmented>
    <nova-segment selected>Compact</nova-segment>
    <nova-segment>Cozy</nova-segment>
    <nova-segment disabled>Spacious</nova-segment>
  </nova-segmented>
  <nova-segmented multiple aria-label="Repeat on">
    <nova-segment value="mon" selected>Mon</nova-segment>
    <nova-segment value="tue">Tue</nova-segment>
    <nova-segment value="wed" selected>Wed</nova-segment>
  </nova-segmented>
  <nova-radio-group aria-label="Sync speed">
    <nova-radio value="slow">Hourly</nova-radio>
    <nova-radio value="medium" checked>Every 15 minutes</nova-radio>
    <nova-radio value="fast">Continuous</nova-radio>
  </nova-radio-group>
  <nova-text-field type="password" value="hunter2" reveal
    reveal-label="Show password" hide-label="Hide password" aria-label="Password"></nova-text-field>
  <nova-swatch-picker aria-label="Accent colour">
    <nova-swatch value="#58a6ff" label="Blue"></nova-swatch>
    <nova-swatch value="#3fb950" label="Green" checked></nova-swatch>
    <nova-swatch value="#d29922" label="Yellow"></nova-swatch>
  </nova-swatch-picker>
  <nova-menu label="Actions" aria-label="Actions for this device">
    <nova-menu-item value="pair">Pair</nova-menu-item>
    <nova-menu-item value="rename">Rename…</nova-menu-item>
    <nova-menu-item value="forget" disabled>Forget</nova-menu-item>
  </nova-menu>
  <nova-file-drop accept=".png,.jpg" multiple label="Drop screenshots here" aria-label="Upload screenshots"></nova-file-drop>
</div>
```

A settings page is a `nova-group` of rows. Give a row its `label` and
`description` and put the control inside: the row draws the text, names the
control for assistive technology and moves a control that is too wide below
the text. A row with `action` is itself the button.

```html
<nova-group aria-label="Preferences">
  <nova-row label="Wi-Fi" description="Connect to wireless networks">
    <nova-toggle checked></nova-toggle>
  </nova-row>
  <nova-row id="homepage-row" label="Homepage">
    <nova-text-field value="https://example.test"></nova-text-field>
  </nova-row>
  <nova-row label="Manage accounts" description="Add or remove users" action>
    <span>3 users</span>
  </nova-row>
</nova-group>
```

Status surfaces and navigation come from the same token set, so themes
and appearance changes restyle them together:

```html
<div class="panel">
  <nova-banner variant="warning" dismissible dismiss-label="Hide hint">
    Quota reaches 80% tomorrow night.
  </nova-banner>
  <nova-progress value="72" max="100"></nova-progress>
  <nova-empty-state heading="No devices" hint="Pair a device to see it here."></nova-empty-state>
  <nova-avatar>NB</nova-avatar>
  <nova-avatar size="small" label="Guest avatar">G</nova-avatar>
  <nova-list>
    <nova-list-item selected>Inbox</nova-list-item>
    <nova-list-item>Archive</nova-list-item>
    <nova-list-item disabled>Trash</nova-list-item>
  </nova-list>
  <nova-tabs>
    <nova-tab selected>General</nova-tab>
    <nova-tab>Advanced</nova-tab>
  </nova-tabs>
  <nova-breadcrumb>
    <nova-crumb>Storage</nova-crumb>
    <nova-crumb>Backups</nova-crumb>
    <nova-crumb current>2026-12</nova-crumb>
  </nova-breadcrumb>
</div>
```

Overlays follow one contract — set `open`, listen for `close`, and decide
what closing means. Escape, a backdrop click, and the header close button
all dispatch `close`:

```html
<nova-sheet heading="Delete file?" open>
  <p>This cannot be undone.</p>
  <div class="actions">
    <nova-button>Cancel</nova-button>
    <nova-button variant="danger">Delete</nova-button>
  </div>
</nova-sheet>
<nova-modal heading="Sign in" hidden></nova-modal>
<nova-disclosure heading="Advanced options" open>
  <p>Revealed settings live here.</p>
</nova-disclosure>
```

The disclosure is the exception: it is not modal, has no backdrop, and
fires `toggle` rather than `close`.

App-level navigation reuses the list contract, and anchored popovers are
created through the helper so positioning and outside-click dismissal are
wired for you:

```html
<div class="shell">
  <nova-sidebar>
    <nova-list-item selected>Library</nova-list-item>
    <nova-list-item>Devices</nova-list-item>
  </nova-sidebar>
  <nova-nav>
    <nova-nav-item selected>Home</nova-nav-item>
    <nova-nav-item>Reports</nova-nav-item>
    <nova-nav-item disabled>Admin</nova-nav-item>
  </nova-nav>
  <nova-button id="helpBtn" aria-haspopup="true">Help</nova-button>
  <nova-popover for="helpBtn" placement="bottom">Keyboard shortcuts live here.</nova-popover>
</div>
```

---

## Filters, tags and a wizard

Chips toggle, the tag input takes free text, and the wizard shows one step at
a time.

```html
<nova-chip-group aria-label="Show">
  <nova-chip value="open" selected>Open</nova-chip>
  <nova-chip value="done">Done</nova-chip>
</nova-chip-group>
<nova-wizard>
  <nova-wizard-step heading="Labels">
    <nova-tag-input aria-label="Labels" placeholder="Add a label"></nova-tag-input>
  </nova-wizard-step>
  <nova-wizard-step heading="Confirm">Create the project?</nova-wizard-step>
</nova-wizard>
```
