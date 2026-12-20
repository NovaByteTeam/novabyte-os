# NovaUI rich text (`os.nova-rich-text`)

`os.nova-rich-text` provides a ready-to-use editor for notes, descriptions
and other formatted text. Its toolbar covers common formatting, keyboard
and markdown shortcuts work inside the editing area, and the `value`
property lets an app load and save the document as HTML. Use it when
plain text is not enough; use a text field when formatting is not needed.

| | |
|---|---|
| Library id | `os.nova-rich-text` |
| API version | `1` |
| Files | `nova-rich-text.js`, `nova-rich-text.css` |
| Export | `NovaRichText` |
| Dependencies | None required; `os.nova-ui` is recommended for the shared theme, toolbar buttons and prompts |
| Runs in | webview and iframe app pages |

## Contents

- [1. Add an editor](#1-add-an-editor)
- [2. Read and update content](#2-read-and-update-content)
- [3. Toolbar](#3-toolbar)
- [4. Links and images from code](#4-links-and-images-from-code)
- [5. Keyboard and markdown shortcuts](#5-keyboard-and-markdown-shortcuts)
- [6. What `value` keeps and removes](#6-what-value-keeps-and-removes)
- [7. Styling](#7-styling)
- [8. Behavior notes](#8-behavior-notes)

## 1. Add an editor

Declare both libraries so the editor can use NovaUI's theme, buttons and
prompts:

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 },
    { "id": "os.nova-rich-text", "api": 1 }
  ]
}
```

Import NovaUI before the editor so its button element is available when
the toolbar is created:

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

The `value` attribute can provide initial HTML instead of child content.
Write the HTML with escaped angle brackets inside the attribute:

```html
<nova-rich-text id="release-notes" value="&lt;p&gt;Saved release notes&lt;/p&gt;"
  aria-label="Release notes"></nova-rich-text>
```

The `disabled` attribute prevents editing and makes the toolbar buttons
do nothing, while the content stays readable:

```html
<nova-rich-text id="archived-notes" disabled
  aria-label="Archived notes" value="&lt;p&gt;Read only&lt;/p&gt;"></nova-rich-text>
```

Without `os.nova-ui` the editor still works: the toolbar then uses plain
buttons and the link and image commands fall back to the browser's own
`prompt()` dialog.

## 2. Read and update content

Use the `value` property to read and replace the whole document, and
listen for `input` to learn that the user changed something:

```js
const editor = document.querySelector('#notes');

editor.value = '<p>Previously saved notes</p>';
let draft = editor.value;

editor.addEventListener('input', () => {
  draft = editor.value;
});
```

The same works for `disabled` and `focus()`. Setting `disabled` from code
takes effect at once, and `focus()` moves the keyboard focus into the
editing area:

```js
const editor = document.querySelector('#notes');

editor.disabled = false;
editor.focus();

// The same state can be written as an attribute:
editor.setAttribute('disabled', '');
editor.disabled = true;
```

| Attribute, property, method or event | Behavior |
|---|---|
| `value` attribute | Optional initial HTML, read when the element is added to the page. Without it, the authored children are the initial document. |
| `value` property | The document as HTML. Assign it to replace the content of an editor that is already in the page. |
| `disabled` attribute and property | `true` prevents editing; the toolbar buttons stay visible but do nothing. |
| `toolbar` attribute and property | The commands the toolbar shows (see [Toolbar](#3-toolbar)). |
| `input` event | Fires when the content changes through the user or through `setLink` and `insertImage`. It bubbles, so listen on the `<nova-rich-text>` element. |
| `focus()` | Moves the keyboard focus into the editing area. |
| `setLink({ href })` | Links the current selection (see [Links and images from code](#4-links-and-images-from-code)). |
| `insertImage({ src, alt, title })` | Inserts an image at the cursor. |

Three rules make the property predictable:

- Assigning `value` replaces the content without firing `input`. Only real
  edits fire it, so a load-then-save loop does not react to itself.
- After the editor is in the page, changing the `value` attribute has no
  effect; assign the property instead.
- There is no `change` event. Treat `input` as a change notification and
  read the document from `editor.value` when you need it.

## 3. Toolbar

The default toolbar offers fourteen commands in this order: `bold`,
`italic`, `strike`, `code`, `h1`, `h2`, `bulletList`, `orderedList`,
`blockquote`, `codeBlock`, `link`, `image`, `undo` and `redo`.

| Command | Toolbar label | Result |
|---|---|---|
| `bold` | Bold | Bold text |
| `italic` | Italic | Italic text |
| `strike` | Strikethrough | Struck-out text |
| `code` | Inline code | Monospaced inline code |
| `h1` | Heading 1 | Turns the current block into a top-level heading |
| `h2` | Heading 2 | Turns the current block into a second-level heading |
| `bulletList` | Bulleted list | Starts or ends a bulleted list |
| `orderedList` | Numbered list | Starts or ends a numbered list |
| `blockquote` | Blockquote | Marks the current block as a quotation |
| `codeBlock` | Code block | Turns the current block into a preformatted block |
| `link` | Insert link | Asks for a URL and links the selection; an empty answer removes the link |
| `image` | Insert image | Asks for an image URL and inserts the image |
| `undo` | Undo | Reverses the last edit |
| `redo` | Redo | Reapplies the last undone edit |

The toolbar is a `toolbar` region named `Formatting`. Each command is a
button with the label above, and the formatting buttons expose their
state through `aria-pressed`: it is `true` while the selection carries
that formatting. Undo, redo and image carry no state and always report
`aria-pressed="false"`. The editing area is named after the editor's
`aria-label`, or `Rich text` when there is none, so give every editor a
label that describes its purpose.

### Choosing the commands

Assign a list of command names and `'separator'` entries to `toolbar` to
show fewer commands. Unknown names are dropped. An empty list, or anything
that is not an array, brings back the default toolbar:

```js
const editor = document.querySelector('#notes');

editor.toolbar = ['bold', 'italic', 'separator', 'link', 'separator', 'undo', 'redo'];
```

The attribute takes the same list as JSON. Use it when the toolbar should
be fixed in markup:

```html
<nova-rich-text id="minimal" aria-label="Comment"
  toolbar='["bold","separator","bulletList","orderedList","separator","undo","redo"]'></nova-rich-text>
```

Reading `toolbar` returns the list that is in effect, separators
included:

```js
const minimal = document.querySelector('#minimal');

minimal.toolbar = ['italic', 'separator', 'blockquote', 'separator', 'undo', 'redo'];
console.log(minimal.toolbar.length); // 6
```

## 4. Links and images from code

The `link` and `image` toolbar commands ask for a URL. When `os.nova-ui`
is loaded the question appears in a NovaUI prompt; otherwise the browser's
`prompt()` is used. For your own interface (a paste field, a file picker),
leave those commands out of `toolbar` and call the methods instead.
`setLink` links the current selection and `insertImage` places an image
at the cursor; both return `true` when they ran and both fire `input`
once:

```js
const editor = document.querySelector('#notes');

if (typeof editor.setLink === 'function' && typeof editor.insertImage === 'function') {
  editor.setLink({ href: 'https://example.test/release-notes' });
  editor.insertImage({ src: 'logo.png', alt: 'The NovaByte logo', title: 'NovaByte' });
} else {
  // The editor is not ready: nothing to format.
  document.querySelector('#status').textContent = 'Editor unavailable';
}
```

`setLink` follows three rules. An empty or missing `href` removes the
links from the selection without firing `input`. A URL that starts with
`javascript:` or `data:` is refused and the method returns `false`. Any
other URL is applied to the selected text, and the selection keeps its
text. `insertImage` needs a non-empty `src` string; `alt` and `title` are
optional and default to an empty string.

```js
const editor = document.querySelector('#notes');

if (typeof editor.setLink === 'function') {
  editor.setLink({ href: '' });           // removes the link, returns true
  const applied = editor.setLink({ href: 'javascript:alert(1)' }); // false
  document.querySelector('#status').textContent = `unsafe link applied: ${applied}`;
}
```

## 5. Keyboard and markdown shortcuts

### Keyboard shortcuts in the editing area

| Keys | Result |
|---|---|
| Ctrl+B | Bold |
| Ctrl+U | Underline |
| Ctrl+Shift+S | Strikethrough |
| Ctrl+E | Inline code |
| Ctrl+Alt+1 … Ctrl+Alt+6 | Heading 1 … heading 6 |
| Ctrl+Alt+0 | Paragraph |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z | Redo |
| Shift+Enter | Hard break inside a paragraph |
| Enter on an empty list item | Ends the list |
| Tab in a list item | Moves the item one level deeper |

### Markdown shortcuts

Type the marker, then a space (or the closing characters), and the editor
converts the line or text:

| You type | You get |
|---|---|
| `# ` or `## ` at the start of a line | Heading 1 or heading 2 |
| `- ` or `* ` at the start of a line | Bulleted list |
| `1. ` at the start of a line | Numbered list |
| `> ` at the start of a line | Blockquote |
| Three backticks or `~~~`, then Enter (optionally a language such as ```` ```js ````) | Code block; a language name becomes a `language-…` class on the code |
| `---` on its own line | Horizontal rule |
| `**text**` or `__text__` | Bold |
| `*text*` | Italic |
| `~~text~~` | Strikethrough |
| `` `code` `` | Inline code |
| A URL followed by a space | A link |
| A URL pasted from the clipboard | A link |

Underline, horizontal rules, headings 3 to 6 and hard breaks have no
toolbar button, but the shortcuts above create them and `value` keeps
them. Image markup in the `![alt](url)` form is not converted; use the
image command or `insertImage` instead.

## 6. What `value` keeps and removes

The editor turns the document into a limited set of HTML elements, both
when it loads `value` and when it hands the document back:

| In the document | Result in `value` |
|---|---|
| Paragraphs, headings 1 to 6, bullet and numbered lists, blockquotes, code blocks, horizontal rules | Kept |
| Bold, italic, underline, strikethrough, inline code | Kept |
| Links | Kept; every link is written with `target="_blank"` and `rel="noopener noreferrer nofollow"` |
| Images | Kept with `src`, `alt` and `title`; an image always gets a paragraph of its own |
| `<script>` elements and `on…` event attributes | Removed |
| Inline `style` attributes | Removed |
| Tables | Flattened into paragraphs, one per cell line |

A document that ends with a block element gets one trailing empty
paragraph, so the cursor always has somewhere to go. Formatting that has
no toolbar button (underline, headings 3 to 6, horizontal rules, hard
breaks) survives a load-and-save round trip when it is already in the
document.

Treat `value` as document content, not as a sanitizer for untrusted
input: clean the HTML before you store it or show it somewhere else.

## 7. Styling

The editor stylesheet uses NovaUI tokens for colors, spacing and text.
Declare `os.nova-ui` alongside `os.nova-rich-text` for the matching theme.
Size the editor through its host element:

```text
.release-notes {
  max-inline-size: 48rem;
  --nova-textarea-min-height: 12rem;
}
```

`--nova-textarea-min-height` sets the minimum height of the editing area.
The editor grows to the width of its container unless your app makes it
narrower. To restyle parts of the editor, use its class names:
`.nova-rich-text-toolbar` is the toolbar, `.nova-rich-text-editor` is the
editing area, and `.nova-menu-separator` is the line between toolbar
groups.

## 8. Behavior notes

- The editor reads its initial content when it is added to the page. Add
  it to the page before you read `value`, focus it or use its toolbar.
- `input` is a notification, not a count of edits. Typing one character
  can fire it more than once, so do not count events; read `value` when
  you need the document, and debounce saving as you would for a text
  field.
- Moving the element to another place in the page creates the editor
  again from the `value` attribute. Without that attribute the content is
  rebuilt from the markup and comes out wrong. Copy the document into the
  attribute before you move the element:

```js
const editor = document.querySelector('#notes');

function moveEditor(target) {
  editor.setAttribute('value', editor.value);
  target.append(editor);
}
```

- Changing `disabled` or `toolbar` takes effect immediately, before or
  after the editor is in the page.
- The `value` attribute is only the starting content. To replace the
  document later, assign the `value` property.
