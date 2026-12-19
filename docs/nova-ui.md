# NovaUI kit (`os.nova-ui`)

NovaUI is NovaByte OS's shared UI kit: one system library that ships the
design tokens, a set of custom elements, and a small helper API for the
patterns that elements alone cannot express. Every surface that renders
inside the OS window — the trusted host shell, host-window system apps,
and sandboxed webview/iframe guests — draws its buttons, toggles, lists,
dialogs, and feedback from this kit, so a theme or appearance change
restyles all of them at once.

| | |
|---|---|
| Library id | `os.nova-ui` |
| API version | `1` |
| Entry | `nova-ui.js` (elements + helpers), `nova-ui.css` (tokens + element styles) |
| Exports | `NovaUI` (frozen namespace object) |
| Dependencies | none (`uses: []` — everything is vendored or vanilla) |
| Runs in | trusted host DOM, webview guests, sandboxed iframe guests |

The library is versioned: an app that declares `api: 1` keeps working
while the 1.x line exists, and a breaking kit change ships as a new API
version that apps must opt into by raising the number. The `api` check is
part of `uses` validation, so a manifest requesting a shape the runtime
cannot honour fails package resolution instead of breaking at render
time.

## 1. Declaring and importing

Both dependency shapes live in the manifest's `uses` array. System
libraries — every id starting with `os.` — are pinned by API version and
must not carry a signer or hash; third-party libraries are pinned by
signer and the SHA-256 of the exact `.novalib` bytes and must not declare
an `api`:

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 }
  ]
}
```

The runtime defines `window.NovaLibraries` for a qualifying app — the
trusted host page for system apps with an `unrestrictedEntry`, the
sandboxed webview or iframe page for guests — and the import resolves to
the library's module namespace. The export you want is a named export:
destructure it, and keep a hand-built fallback for the environments where
the library never arrives (bare guest HTML without a loader, test
harnesses):

```js
// The manifest declared: uses: [{ id: 'os.nova-ui', api: 1 }]
const kit = await NovaLibraries.import('os.nova-ui');
const NovaUI = kit?.NovaUI;
if (typeof NovaUI?.createNovaToggle === 'function') {
  document.querySelector('#panel').appendChild(
    NovaUI.createNovaToggle({ label: 'Wi-Fi', checked: true, onChange() {} }),
  );
} else {
  // Bare guest HTML or a test harness: render the hand-built control.
  document.querySelector('#status').textContent = 'NovaUI unavailable; using fallback controls';
}
```

This is the two-mount pattern the built-in apps use: the synchronous
mount renders with plain markup, and a kit-capable mount renders with the
primitives. Both mounts must behave the same; the kit changes how a
control looks and announces itself, not what it means.

## 2. Design tokens

The kit speaks its own custom properties and bridges them from the host's
theme variables, so an app can be restyled by setting host variables alone.
Every host token maps to a `--nova-*` token with a kit fallback, in both
directions:

| Host variable | Kit token |
|---|---|
| `--bg-base` | `--nova-bg` |
| `--bg-elevated` | `--nova-bg-elevated` |
| `--bg-sunken` | `--nova-bg-sunken` |
| `--bg-hover` | `--nova-bg-hover` |
| `--text-primary` | `--nova-text` |
| `--text-secondary` | `--nova-text-2` |
| `--text-muted` | `--nova-text-muted` |
| `--text-danger` | `--nova-danger` |
| `--text-success` | `--nova-success` |
| `--text-warning` | `--nova-warning` |
| `--accent` | `--nova-accent` |
| `--accent-hover` | `--nova-accent-hover` |
| `--accent-muted` | `--nova-accent-muted` |
| `--text-on-accent` | `--nova-on-accent` |
| `--border-subtle` | `--nova-border-subtle` |
| `--border-default` | `--nova-border` |
| `--border-strong` | `--nova-border-strong` |
| `--r-xs` | `--nova-r-control` |
| `--r-sm` | `--nova-r-sm` |
| `--r-md` | `--nova-r-md` |
| `--r-lg` | `--nova-r-lg` |
| `--shadow-sm` | `--nova-elevation-1` |
| `--shadow-md` | `--nova-elevation-2` |
| `--shadow-lg` | `--nova-elevation-3` |
| `--font-ui` | `--nova-font` |
| `--font-size` | `--nova-font-size` |
| `--t-fast` | `--nova-t-fast` |
| `--t-normal` | `--nova-t` |

`NovaUI.tokens` lists the kit side of that map, and
`NovaUI.applyAppearance(overrides, root?)` writes appearance overrides as
inline custom properties on a root element. Sandboxed guests receive the
theme through the appearance bridge: `getPublicAppearance` exposes a
whitelisted subset of these tokens (never the glass/blur variables) and
the runtime applies them to the guest root. The kit also honours three
root-level data attributes: `data-nova-motion="off"` zeroes transitions,
`data-nova-contrast="high"` switches to the high-contrast token set, and
`data-nova-style="flat"` selects the flat style — no elevation, stronger
borders, tighter radii — which hosts and guests can set per subtree.

## 3. Components

Twenty-six elements register from `nova-ui.js`. They are plain custom
elements: no shadow DOM, so the token variables cascade and apps can add
their own classes for layout. Attributes drive behaviour, and state is
readable both as attributes and as properties where noted.

### Actions and input

- `nova-button` — a push button. `disabled` greys it out and blocks
  activation; click, Enter and Space all work via the shared activation
  helper.
- `nova-toggle` — a switch: `role="switch"`, `checked` as attribute and
  property, `aria-checked` kept in sync, fires `change` after every flip.
  `disabled` blocks flips.
- `nova-checkbox` — `role="checkbox"` with the same `checked`/`disabled`/
  `change` contract as `nova-toggle`; the label is the element's text.
- `nova-text-field` — a text input wrapper; attributes map onto the inner
  input (`type`, `value`, `placeholder`, `maxlength`, `min`, `max`,
  `step`, `readonly`, `invalid`, `disabled`) and `input`/`change` events
  pass through. `focus()` and `select()` forward to the inner input.
- `nova-select` — a select wrapper: `value`, `disabled`, `change`.
- `nova-stepper` — a number field with increment/decrement buttons:
  `value`, `min`, `max`, `step`, `disabled`, `invalid`, `placeholder`,
  and `input`/`change` events.
- `nova-field` — a labelled field shell: the `label` attribute renders
  the caption above whatever control is slotted inside.
- `nova-slider` — `role="slider"` with `value`, `min`, `max`, `step`,
  `disabled`; fires `input` while dragging and `change` on commit, and
  keeps its visual fill in sync through `--nova-slider-progress`.

### Feedback and status

- `nova-progress` — a determinate bar: `value` and `max` (clamped),
  announced as `aria-valuenow`/`aria-valuemin`/`aria-valuemax`, visual
  fill driven by `--nova-progress`.
- `nova-empty-state` — an empty panel: `heading` and `hint` attributes,
  with room for actions in the content.
- `nova-banner` — an inline notice; `variant` styles it (`info`,
  `success`, `warning`, `danger`), and `dismissible` renders a dismiss
  button (labelled by `dismiss-label`) that removes the banner and fires
  `dismiss`.
- `nova-avatar` — initials in a circle. The app computes the initials
  into the text content; the element adds `role="img"` and an accessible
  name from the `label` attribute or the initials. `size` picks the CSS
  size variant (`small`, default, `large`); a decorative avatar with no
  name stays unnamed and honours an explicit `aria-hidden`.

### Navigation

- `nova-list` with `nova-list-item` children — a selectable list; items
  manage `selected`/`disabled` and exclusive selection within their list,
  and a selected item fires `select`.
- `nova-sidebar` — a vertical navigation shell (an extension of the list
  contract) for windowed apps.
- `nova-tabs` with `nova-tab` children — a tab row with roving tabindex;
  tabs are activated with click or arrow keys and fire `select`.
- `nova-breadcrumb` with `nova-crumb` children — the address-bar
  pattern: crumbs render CSS-generated separators, `current` marks the
  present segment (plain text, not a button), and the others fire
  `select` on click.
- `nova-nav` with `nova-nav-item` children — app-level navigation; same
  selection contract as lists.

### Containers and overlays

- `nova-sheet` — the modal surface: the element is the backdrop, the
  built-in panel carries `role="dialog"`, `aria-modal="true"` and focus,
  and the `heading` attribute renders the header row with a close button.
  Open it by setting `open` (attribute or property). Escape, a backdrop
  click, and the header close button all dispatch `close`; apps decide
  what closing means.
- `nova-modal` — the focus-trapping dialog variant of the same contract:
  `open`, `heading`, `close`.
- `nova-disclosure` — a collapsible section: `heading` renders the
  summary control, `open` reflects the state, and flipping it dispatches
  `toggle`.
- `nova-popover` — an anchored popover (`for` names the anchor element
  id, `placement` picks the side); usually created through
  `NovaUI.createNovaPopover` so positioning and dismissal are wired.
- `nova-segmented` with `nova-segment` children — a radio-style group of
  mutually exclusive buttons; the group fires `change` after selection
  moves.

## 4. Composition helpers

`NovaUI` (frozen) exposes the elements plus the patterns that need more
than markup:

| Helper | Purpose |
|---|---|
| `applyAppearance(overrides, root?)` | Write appearance overrides as inline custom properties on a root element. |
| `createNovaPopover(target, options)` | Build an anchored popover with outside-click dismissal; returns a handle with `destroy()`. |
| `createNovaContextMenu(target, items)` | Attach a right-click/keyboard context menu of actions; returns a handle with `destroy()`. |
| `createNovaToggle(options)` | Build a label + switch row: `label` (text, also the switch's `aria-label` unless `ariaLabel` overrides it), `checked`, `disabled`, `rowClass`/`labelClass` for the host's row styling, an optional `signal` for lifecycle cleanup, and `onChange(next)` which receives the new state — the kit never writes settings, the app decides what a flip means. |
| `createNovaDragReorder(container, options)` | Keyboard- and pointer-driven list reordering; returns a handle with `destroy()`. |
| `ready` | A promise that resolves once the stylesheet and elements are in place. |

Helpers throw `TypeError` on contract violations (missing elements, empty
labels, non-function callbacks) before touching the DOM.

## 5. Styling rules

Apps style with kit tokens, never with hardcoded colours or host theme
variables: a guest that hardcodes `--bg-base` breaks the moment the theme
changes, while `--nova-bg` follows it. Element internals are addressed
through the documented attributes and the CSS custom properties the kit
sets (`--nova-progress`, `--nova-slider-progress`, `--nova-avatar-size`),
not through shadow-DOM selectors — there is no shadow DOM to pierce.
Layout classes stay app-local; the kit deliberately does not ship a grid
or utility system.

## 6. Testing and tooling

- `NBOSP/tests/platform/core/nova-ui.test.js` — behaviour of every
  element and helper in jsdom: roles, keyboard handling, event contracts,
  and token bridging. Appearance and layout are checked in a real browser
  by the screenshot tool instead.
- `NBOSP/tools/novaui-screenshots.mjs` — captures the boot shell, themes,
  style variants, and `--app <id>` windows. An app whose manifest declares
  `uses` must show kit elements in its capture (`assertKitEvidence`), and
  the failure message includes what the window actually held so a silent
  fallback, an error page, and a timing race are distinguishable.
- `NBOSP/tools/novaui-conformance.mjs` — the superseded-usage ratchet.
  Each host pattern the kit replaces is listed in `SUPERSEDED`; the
  allowlist records how many uses remain per file, counts may only
  shrink, and `--update` rewrites the baseline in the same commit as the
  conversion that shrinks it.
- Conformance suite: `tests/tools/novaui-conformance.test.js` pins the
  matcher boundaries and keeps the allowlist in lockstep with the tree.

## 7. Migrating a host surface to the kit

The conversions follow one playbook. Replace the hand-built control with
the primitive, keep the data flow (who reads state, who writes it, what
the events mean) identical, keep or repair the tests, and shrink the
ratchet allowlist in the same commit. The superseded patterns so far:

| Superseded pattern | Kit replacement |
|---|---|
| `.modal-overlay` / `.modal-dialog` chrome | `nova-sheet` (panel keeps the host class for styling) |
| `.modal-title` | `nova-sheet` header (`.nova-title`) |
| `.system-file-dialog-title` | `nova-sheet` header |
| `.system-file-dialog-crumb(-sep, -current)` | `nova-breadcrumb` + `nova-crumb` |
| `.toast-close` | `nova-banner` dismissible |
| `.empty-state` | `nova-empty-state` |
| hand-built toggle rows | `NovaUI.createNovaToggle` |

Conventions that keep conversions honest:

- The import resolves to the module namespace — destructure the named
  export (`({ NovaUI } = await NovaLibraries.import('os.nova-ui'))`);
  calling helpers on the namespace throws mid-render.
- `connectedCallback` timing: a kit element created with
  `createElement` upgrades immediately, but roles, tab management and
  activation land on connection — assert and click after the element is
  in the document.
- A self-flipping kit switch cannot express "confirm before applying";
  controls whose new state must be cancellable stay hand-built
  (settings' developer-mode toggle) until the kit has a guarded pattern.
- Elements the app builds dynamically still work: the tray's sliders and
  the notifications' banners are created with `createElement`, not
  markup.

## 8. Notes for the novaapp-builder skill

The skill lives outside this repository; when it is next revised, pick up
these changes:

1. Scaffolding: for apps that use the kit, add
   `uses: [{ id: 'os.nova-ui', api: 1 }]` to the generated manifest — the
   system-library shape, no signer or hash.
2. Entry code: resolve the kit through `NovaLibraries.import('os.nova-ui')`
   and destructure `NovaUI`; generate the fallback branch so the app
   renders in bare-HTML contexts.
3. Element vocabulary: the 26 components above replace hand-built
   buttons, switches, selects, dialogs, breadcrumbs, banners, progress
   bars, and empty states; scaffolds should emit primitives, not styled
   divs.
4. Styling: emit token-based styles (`--nova-*`) only; never glass
   variables, never hardcoded colours.
5. Validation: `novaapp-builder` should run
   `node tools/novaui-conformance.mjs` as part of packaging an in-tree
   app, and treat a failing conformance exit as a build error.
6. Screenshots: for kit apps, run `tools/novaui-screenshots.mjs --app
   <id>` and expect the kit-evidence guard to pass; a capture with zero
   kit elements is a bug, not a flavour choice.
