# NovaUI rich text (`os.nova-rich-text`)

`os.nova-rich-text` is the OS's rich text editor library. It ships one
element, `<nova-rich-text>`, with a toolbar made from the kit's
`nova-button`. The element is driven entirely by attributes, properties and
events, so there is nothing to learn beyond the attribute table below. For
the markup and state around it, use `os.lit-html` and `os.signals-core`
(see [`nova-ui.md`](nova-ui.md) §8).

| | |
|---|---|
| Library id | `os.nova-rich-text` |
| API version | `1` |
| Files | `nova-rich-text.js` (the element), `nova-rich-text.css` (toolbar and editor chrome) |
| Export | `NovaRichText` (the element class) |
| Dependencies | none (soft preference for `os.nova-ui` for the toolbar buttons) |
| Runs in | webview and iframe app pages |

## 1. Declaring and importing

Declare the library (and `os.nova-ui` for the kit-styled toolbar) in the
manifest's `uses` array, then import the module and use the element:

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 },
    { "id": "os.nova-rich-text", "api": 1 }
  ]
}
```

```js
// The manifest declared the uses above. The element is registered by the
// import; the NovaRichText export exists for custom builds.
await NovaLibraries.import('os.nova-rich-text');
if ('NovaLibraries' in window) {
  document.querySelector('#status').textContent = 'editor ready';
}
```

Without `os.nova-ui` the toolbar falls back to native buttons with the
same activation contract, so the editor still works standalone.

## 2. The element

Write `<nova-rich-text>` with authored content as its children, or set the
`value` property. The first child markup becomes the initial document:

```html
<nova-rich-text aria-label="Release notes" id="notes">
  <p>Shipped today:</p>
  <ul><li>Fixed the tray icon</li></ul>
</nova-rich-text>
```

| Attribute / property | Contract |
|---|---|
| `value` | The serialized HTML document. Reading returns the document as an HTML string; writing replaces the content and fires no `input` event, exactly like a programmatic write on a native input. |
| `disabled` | Blocks editing (`contenteditable="false"`), disables the toolbar buttons. |
| `input` event | Fires after every user edit, with the element as `target`. |
| `focus()` | Moves the selection into the editor. |

The toolbar covers bold, italic, strikethrough, inline code, headings 1
and 2, bullet and ordered lists, blockquote, code block, undo and redo.
Buttons carry `aria-label` and flip `aria-pressed` as the selection moves,
so the toolbar announces its state. Rich content enters the document only
through ProseMirror's schema parser, and the toolbar labels are text —
the element never builds HTML from strings.

## 3. Styling rules

Style with the kit tokens (`--nova-*`), not hardcoded colours. The chrome
(`.nova-rich-text-toolbar`, `.nova-rich-text-editor`) is styled by
`nova-rich-text.css` with the token set, so it follows the user's theme;
adjust with the documented custom properties instead of piercing
internals.

## 4. Things that trip people up

- **The `value` property is HTML.** Do not paste untrusted HTML through
  `value` and assume sanitization — ProseMirror keeps only what its schema
  understands, but the app decides what content it accepts in the first
  place.
- **Timing.** The editor mounts when the element connects. Append the
  element to the page before reading `value` or clicking toolbar buttons
  in a test.
- **Programmatic `value` writes are silent.** Listen for `input` for user
  edits only.
