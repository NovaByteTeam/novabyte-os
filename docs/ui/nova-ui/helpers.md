# 4. Helpers

The frozen `NovaUI` object exposes the elements plus the patterns that need
more than markup:

| Helper | Purpose |
|---|---|
| `applyAppearance(overrides, root?)` | Write appearance overrides as inline custom properties on a root element. |
| `applyNativeControls(root)` | Apply NovaUI tokens and control states to native form controls below an app root. Returns a cleanup function. |
| `createNovaPopover(target, options)` | Build an anchored popover with outside-click dismissal. Returns a handle with `destroy()`. |
| `createNovaContextMenu(target, items)` | Attach a right-click and keyboard context menu of actions. Returns a handle with `destroy()`. |
| `createNovaToggle(options)` | Build a label and switch row. `label` is the text and also the switch's `aria-label` unless `ariaLabel` overrides it. Also takes `checked`, `disabled`, `busy`, `rowClass` and `labelClass` for your own row styling, an optional `signal` for lifecycle cleanup, `onChange(next)`, which receives the new state, and an optional `onBeforeChange(next)` — return `false` there (or cancel the element's `beforechange` event) to veto the flip. The kit never stores anything; what a flip means is up to your app. |
| `createNovaDragReorder(container, options)` | Keyboard and pointer list reordering. Returns a handle with `destroy()`. |
| `createNovaToast(options)` | Show a floating toast. Takes `message` (required), `variant` (`info`, the default, `success`, `warning`, `danger`), `duration` in milliseconds (default 5000, `0` pins it), `dismissLabel` and an optional `onDismiss` callback; returns the `nova-toast` element, which is already shown and stacked. Prefer this over hand-rolled overlays or the OS notification centre for small in-app confirmations. |
| `createNovaPrompt(options)` | Open a NovaUI modal prompt and return a promise. `heading` sets the dialog title (default `Enter a value`), `label` names the field (default `Value`), `initialValue` supplies the starting text, and `confirmLabel`/`cancelLabel` set the action text. The promise resolves to the entered string when confirmed, or `null` when cancelled or dismissed. |
| `createNovaCommandPalette(options)` | Build a Ctrl+K / Cmd+K quick switcher from the kit's own pieces (a `nova-modal` with a search field and a filtered `nova-list`). `commands` is an array of `{ label, hint?, keywords?, action }`; the filter matches label, hint and keywords, falls back to ordered-subsequence matching, and Enter runs the highlighted command. `placeholder`, `heading` and `shortcut` (set it `false` to bind your own keys) round out the options, and an optional `signal` cleans the palette up with your page. Returns `{ element, open, close, toggle, destroy }`. |
| `ready` | A promise that resolves `true` when the OS appearance bridge is connected, or `false` when that bridge is unavailable. The elements register when the module is imported; they do not depend on this promise. |

Helpers that build UI validate required targets and callbacks, and throw
`TypeError` for invalid arguments. `applyAppearance` ignores a missing or
invalid appearance object; `ready` resolves to a boolean.

`createNovaPrompt` is useful for a short, one-field decision that should
stay inside NovaUI's visual and focus-management system:

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

const href = await NovaUI.createNovaPrompt({
  heading: 'Link URL',
  label: 'Link URL',
  initialValue: '',
  confirmLabel: 'Apply',
  cancelLabel: 'Cancel',
});

if (href !== null) {
  applyLink(href);
}
```

The prompt is a promise, not a synchronous browser dialog. A confirmed
empty string is still a valid result; `null` means the user cancelled or
closed the modal. The helper removes its modal after settling.

A command palette in one call — the fuzzy-searchable Ctrl+K switcher
modern desktop apps rely on:

```js
const kit = await NovaLibraries.import('os.nova-ui');
const NovaUI = kit?.NovaUI;
if (typeof NovaUI?.createNovaCommandPalette === 'function') {
  NovaUI.createNovaCommandPalette({
    commands: [
      { label: 'Go to inbox', keywords: ['mail'], action: () => show('inbox') },
      { label: 'New message', hint: 'Compose', action: compose },
      { label: 'Toggle high contrast', action: () => toggleContrast() },
    ],
  });
  // Ctrl+K (or Cmd+K) now opens and closes it; Enter runs the pick.
} else {
  // Without the loader (or in a test harness) the app binds its own keys.
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') openSwitcher();
  });
}
```
