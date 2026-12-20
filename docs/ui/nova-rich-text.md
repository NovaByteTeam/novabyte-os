# NovaUI rich text (`os.nova-rich-text`)

`os.nova-rich-text` provides a ready-to-use editor for notes, descriptions
and other formatted text. Its toolbar covers common formatting and its
`value` property lets an app load and save the document as HTML. Use it when
plain text is not enough; use a regular text field when formatting is not
needed.

| | |
|---|---|
| Library id | `os.nova-rich-text` |
| API version | `1` |
| Files | `nova-rich-text.js`, `nova-rich-text.css` |
| Export | `NovaRichText` |
| Dependencies | None required; `os.nova-ui` is recommended for the shared theme and toolbar buttons |
| Runs in | webview and iframe app pages |

## Contents

- [1. Add an editor](#1-add-an-editor)
- [2. Read and update content](#2-read-and-update-content)
- [3. Toolbar and accessibility](#3-toolbar-and-accessibility)
- [4. Styling](#4-styling)
- [5. Behavior and safety](#5-behavior-and-safety)

## 1. Add an editor

Declare both libraries if the editor should use NovaUI's theme and buttons:

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 },
    { "id": "os.nova-rich-text", "api": 1 }
  ]
}
```

Import NovaUI before the editor so its button element is available when the
toolbar is created:

```js
await NovaLibraries.import('os.nova-ui');
await NovaLibraries.import('os.nova-rich-text');
```

Add authored content as children to provide the initial document:

```html
<nova-rich-text id="notes" aria-label="Release notes">
  <p>Shipped today:</p>
  <ul><li>Fixed the tray icon</li></ul>
</nova-rich-text>
```

The `value` attribute can provide initial HTML instead of child content:

```html
<nova-rich-text id="release-notes" value="<p>Saved release notes</p>"
  aria-label="Release notes"></nova-rich-text>
```

The `disabled` attribute prevents editing and disables the toolbar:

```html
<nova-rich-text id="archived-notes" disabled
  aria-label="Archived notes" value="<p>Read only</p>"></nova-rich-text>
```

Without `os.nova-ui`, the editor still works and uses native toolbar buttons.
Its shared theme styling is available when `os.nova-ui` is loaded.

## 2. Read and update content

Use the `value` property for saved content and listen for `input` to detect
user edits:

```js
const editor = document.querySelector('#notes');
editor.value = '<p>Previously saved notes</p>';
let draft = editor.value;

if (typeof editor.addEventListener === 'function') {
  editor.addEventListener('input', () => {
    draft = editor.value;
  });
}
```

The editor can be focused programmatically and can be disabled as an
attribute or boolean property:

```js
const editor = document.querySelector('#notes');
editor.disabled = false;
editor.focus();

// The same state can be written as an attribute:
editor.setAttribute('disabled', '');
editor.disabled = true;
```

| Attribute, property or event | Behavior |
|---|---|
| `value` attribute | Optional initial HTML, read when the element is first connected. If omitted, authored child content is used. |
| `value` property | Gets or replaces the serialized HTML document. Set this property to update an editor that is already connected. Programmatic writes do not fire `input`. |
| `disabled` | Prevents editing and disables the toolbar. It is available as an attribute and a boolean property. |
| `toolbar` property / attribute | The command list the toolbar shows: an array (property) or JSON array (attribute) of command names and `'separator'` entries. Defaults to every built-in in the order shown above. |
| `input` | Bubbles after a user edit, including edits made with the toolbar. Read the updated document from `event.target.value`; there is no separate `change` event. |
| `focus()` | Moves focus into the editing area. |
| `setLink({ href })` | Links the current selection (`href: ''` unlinks) without the prompt. Returns whether it ran. |
| `insertImage({ src, alt?, title? })` | Inserts an inline image at the cursor without the prompt. Returns whether it ran. |

The `toolbar` attribute accepts JSON, while the property accepts an array:

```html
<nova-rich-text id="minimal" aria-label="Minimal editor"
  toolbar='["bold","separator","link","undo","redo"]'></nova-rich-text>
```

```js
const minimal = document.querySelector('#minimal');
minimal.toolbar = ['italic', 'separator', 'image', 'undo', 'redo'];
```

## 3. Toolbar and accessibility

The default toolbar provides:

| Action | Result |
|---|---|
| Bold, italic, strikethrough, inline code | Applies or removes inline formatting |
| Heading 1, heading 2 | Changes the current block to a heading |
| Bulleted list, numbered list | Starts or changes a list |
| Blockquote, code block | Changes the current block style |
| Link | Prompts for a URL and links the selection; an empty answer removes the link |
| Image | Prompts for an image URL and inserts it inline at the cursor |
| Undo, redo | Reverses or reapplies an edit |

The toolbar has the accessible name `Formatting`. Each button has an
accessible label, and formatting buttons expose their current state through
`aria-pressed` (undo, redo, image and an unlinked selection carry no
state, so they always report `aria-pressed="false"`; the link button
reports `true` while the selection is a link). Give every editor an
`aria-label` that describes its purpose, such as `Release notes` or
`Message`.

### Custom toolbars

The `toolbar` property chooses which commands the toolbar shows. It is an
array of command names and `'separator'` entries; command names are the
built-ins above (`bold`, `italic`, `strike`, `code`, `h1`, `h2`,
`bulletList`, `orderedList`, `blockquote`, `codeBlock`, `link`, `image`,
`undo`, `redo`). Unknown names are ignored, so a future rename never
breaks a page. Set it as a property or as a JSON `toolbar` attribute,
before or after connection:

```js
const editor = document.querySelector('#notes');
// A minimal notes toolbar: text formatting, links, undo.
editor.toolbar = ['bold', 'italic', 'separator', 'link', 'separator', 'undo', 'redo'];
```

The link and image buttons prompt for a URL. For a custom UI (a paste
field, a file picker), call the methods instead and keep the buttons out
of your toolbar list:

```js
const editor = document.querySelector('#notes');
if (typeof editor.setLink === 'function' && typeof editor.insertImage === 'function') {
  editor.setLink({ href: 'https://example.test/release-notes' });
  editor.insertImage({ src: 'logo.png', alt: 'The NovaByte logo', title: 'NovaByte' });
  editor.setLink({ href: '' }); // removes the link from the selection
} else {
  // Not a connected editor (or a test harness): nothing to drive.
  document.querySelector('#status').textContent = 'editor unavailable';
}
```

When `os.nova-ui` is loaded, link and image prompts use
`NovaUI.createNovaPrompt`, so they stay inside NovaUI's modal and focus
system. Without NovaUI, the editor falls back to the browser's native
`prompt()` function.

`setLink({ href })` applies a link to the current selection (an empty or
missing `href` removes it) and returns whether it ran; `insertImage` puts
an inline image at the cursor and returns whether it ran. Images are part
of the document: `<img src alt title>` in the initial `value` round-trips
through `value`, and inserted images serialize back out with their
attributes. Links are also autolinked: a URL typed or pasted into the
editor becomes a link automatically.

Formatting the toolbar does not offer — underline, horizontal rules,
headings 3 to 6 and hard breaks — is kept when it is already in the
document.

## 4. Styling

The editor stylesheet uses NovaUI tokens for its colors, spacing and text.
Declare `os.nova-ui` alongside `os.nova-rich-text` for the matching theme.
Size the component through its host element and use tokens for shared
appearance:

```text
.release-notes {
  max-inline-size: 48rem;
  --nova-textarea-min-height: 12rem;
}
```

The `--nova-textarea-min-height` token controls the minimum editing area
height. The editor grows to the width of its container unless your app sets
a narrower width.

## 5. Behavior and safety

- The editor reads its initial content when it connects to the page. Append
  it before reading its value or interacting with its toolbar in tests.
- Removing the element from the page and re-appending it re-initializes the
  editor from the `value` attribute, so unsaved edits from the previous
  connection are lost. Persist the document into `value` before disconnecting
  if the app must survive a move.
- Use the `value` property, not a later change to the `value` attribute, to
  replace content after connection.
- Programmatic `value` writes are silent; only user edits fire `input`.
- Treat `value` as document content, not as an HTML sanitizer. Validate or
  sanitize untrusted content before storing it or displaying it elsewhere.
