# 4. Helpers

The `NovaUI` export contains functions that build larger pieces of interface
from the kit's own components. Each helper returns the element it created,
together with a few methods, so you can append it to the page and control it
from code.

| Helper | Returns | Purpose |
|---|---|---|
| `createNovaPrompt(options)` | `Promise` of a string or `null` | Ask the user for one value. |
| `createNovaCommandPalette(options)` | `{ element, open, close, toggle, destroy }` | A searchable list of commands. |
| `createNovaRubberBand(container, options)` | `{ selected, clear, destroy }` | Drag a box to select. |
| `createNovaQuickLook(container, render, options)` | `{ isOpen, close, destroy }` | Space previews the focused item. |
| `createNovaInspector(describe, options)` | `{ element, update, destroy }` | A side panel for the selection. |
| `createNovaJumpList(target, options)` | `{ close, destroy }` | Recent items and tasks on right-click. |
| `createNovaHoverCard(target, render, options)` | `{ hide, destroy }` | A card on hover or focus. |
| `createNovaContextMenu(target, items)` | `{ element, hide, destroy }` | A menu that opens on a right-click. |
| `createNovaPopover(target, options)` | `{ element, show, hide, toggle, destroy }` | A popover anchored to an element. |
| `createNovaToggle(options)` | An element | A labelled switch in one call. |
| `createNovaDragReorder(container)` | `{ destroy }` | Lets the user reorder the children of a container. |
| `createNovaToast(options)` | The `nova-toast` element | Show a toast. |
| `applyAppearance(appearance, root?)` | nothing | Apply a theme to a page or a part of it. |
| `applyNativeControls(root)` | A cleanup function | Give native controls the kit look. |

The examples in this page get `NovaUI` like any other import:

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
```

## createNovaPrompt

Opens a dialog with one text field and waits for the user's answer.

| Option | Default | Purpose |
|---|---|---|
| `heading` | `Enter a value` | The title of the dialog. |
| `label` | `Value` | The label of the field. |
| `initialValue` | empty | Text that is in the field when the dialog opens. |
| `confirmLabel` | `OK` | The text of the confirm button. |
| `cancelLabel` | `Cancel` | The text of the cancel button. |

The promise resolves to the text the user confirmed. It resolves to `null`
when the user cancels or closes the dialog, and to an empty string when the
user confirms an empty field.

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

const link = await NovaUI.createNovaPrompt({
  heading: 'Add a link',
  label: 'Web address',
  initialValue: 'https://',
  confirmLabel: 'Add',
});

if (link === null) {
  document.querySelector('#status').textContent = 'Cancelled';
} else {
  document.querySelector('#status').textContent = `Link: ${link}`;
}
```

The dialog is a `nova-modal` with a `nova-text-field` and two buttons,
Cancel first and then the confirm button. The prompt appends it to the page
and removes it when it closes.

## createNovaCommandPalette

A window that opens over the page and lets the user search a list of
commands by name. It is the usual way to offer many actions in a large app.

| Option | Default | Purpose |
|---|---|---|
| `commands` | required | Array of `{ label, action, hint }`. `label` is the text the user searches for, `action` is the function to run and `hint` is a short note shown as the item's title. |
| `placeholder` | `Type a command…` | Text of the search field. |
| `heading` | `Commands` | The title shown while the list is empty. |
| `shortcut` | `true` | Whether Ctrl+K (Cmd+K on macOS) opens and closes the palette. |
| `signal` | none | An `AbortSignal`; the palette is destroyed when it aborts. |

Passing anything but an array as `commands` throws a `TypeError`.

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

if (typeof NovaUI.createNovaCommandPalette === 'function') {
  const palette = NovaUI.createNovaCommandPalette({
    placeholder: 'Type a command',
    commands: [
      { label: 'Go to inbox', hint: 'Inbox', action: () => openFolder('inbox') },
      { label: 'New project', hint: 'Create', action: () => createProject() },
      { label: 'Open settings', action: () => openSettings() },
    ],
  });

  document.body.append(palette.element);
  document.querySelector('#open-palette').addEventListener('click', () => palette.open());
}
```

The returned object has `element` (the `nova-modal`), `open()`, `close()`,
`toggle()` and `destroy()`. Append `element` to the page once; `destroy()`
removes it and the keyboard shortcut. Arrow Up and Arrow Down move through
the commands, Enter runs the highlighted command and closes the palette.
Escape first clears the search text and closes the palette when the field
is already empty.

## createNovaContextMenu

A menu that opens where the user right-clicks an element, with its corner
just above and left of the pointer so that the pointer rests inside the
menu. Near the right or bottom edge of the window it opens leftwards or
upwards from the pointer, so that it stays on screen. A menu taller than
the window scrolls.

| Argument | Purpose |
|---|---|
| `target` | The element to attach the menu to. A `null` target throws a `TypeError`. |
| `items` | Array of entries, or a function `(event) => entries` that runs on each right-click. An entry is `{ label, action, disabled, icon, shortcut, danger }` or the string `'separator'`. `icon` is a DOM node, which is copied into the row. `shortcut` is a hint shown at the end of the row and binds no keys. `danger: true` colours a destructive entry; it does not ask for confirmation. |

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
const target = document.querySelector('#file-row');

if (typeof NovaUI.createNovaContextMenu === 'function') {
  const menu = NovaUI.createNovaContextMenu(target, [
    { label: 'Open', action: () => openFile('notes.txt') },
    { label: 'Rename', action: () => renameFile('notes.txt') },
    'separator',
    { label: 'Delete', disabled: true, action: () => deleteFile('notes.txt') },
  ]);

  document.body.append(menu.element);
}
```

The returned object has `element` (a `nova-popover` with a list of
`nova-list-item` rows), `hide()` and `destroy()`. The helper does not put
the menu on the page, so append `element` yourself, as above. A disabled
entry runs no action.

Pass a function when the entries depend on what was clicked. The helper then
puts each menu on the page itself, and `element` is `null` until the first one
opens. Return `null` or an empty array to leave the browser's menu in place.

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
const list = document.querySelector('#file-list');

if (typeof NovaUI.createNovaContextMenu === 'function') {
  NovaUI.createNovaContextMenu(list, event => {
    const row = event.target.closest('nova-list-item');
    return row && [{ label: `Open ${row.textContent}`, action: () => openFile(row.textContent) }];
  });
}
```

Give an entry its own `items` array to make a submenu. Arrow Right opens it,
and Arrow Left or Escape goes back.

## createNovaPopover

A popover with your own content, anchored to an element.

| Argument | Purpose |
|---|---|
| `target` | The anchor element. A `null` target throws a `TypeError`. |
| `options.content` | A node or a string to show. A string is shown as text. |
| `options.placement` | `top`, `bottom`, `left`, `right` or a corner such as `bottom-start`; `bottom` by default. |

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
const target = document.querySelector('#account-button');

if (typeof NovaUI.createNovaPopover === 'function') {
  const popover = NovaUI.createNovaPopover(target, {
    content: 'Signed in as ada@example.test',
    placement: 'bottom-start',
  });

  document.body.append(popover.element);
  target.addEventListener('click', () => popover.toggle());
}
```

The returned object has `element` (a `nova-popover`), `show()`, `hide()`,
`toggle()` and `destroy()`. The helper does not put the popover on the page.

## createNovaToggle

Builds a row with a label and a `nova-toggle`.

| Option | Purpose |
|---|---|
| `label` | The text beside the switch. |
| `ariaLabel` | The accessible name of the switch; `label` is used when it is left out. |
| `checked`, `disabled`, `busy` | The starting state of the switch. |
| `rowClass`, `labelClass` | Classes for the row and for the label text. |
| `signal` | An `AbortSignal`; when it aborts, the switch stops reporting changes to `onChange`. |
| `onChange(checked)` | Runs after the user flips the switch. |
| `onBeforeChange(checked)` | Runs before a flip; return `false` to refuse it. |

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

if (typeof NovaUI.createNovaToggle === 'function') {
  const owner = new AbortController();

  const row = NovaUI.createNovaToggle({
    label: 'Dark background',
    ariaLabel: 'Use a dark background',
    checked: false,
    signal: owner.signal,
    onChange: checked => applyTheme(checked),
  });

  document.body.append(row);

  // Later, when the page goes away: the switch no longer reports changes.
  owner.abort();
}
```

The helper returns a `div` that holds the label text and the switch. Listen
for `change` on the `nova-toggle` inside it, or pass `onChange`; the switch
does not read a store. To show a state you keep yourself, assign the
`checked` property of the `nova-toggle` inside the row.

## createNovaDragReorder

Lets the user reorder the direct children of a container, by dragging or
with the keyboard.

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
const list = document.querySelector('#playlist');

if (typeof NovaUI.createNovaDragReorder === 'function') {
  const reorder = NovaUI.createNovaDragReorder(list);

  list.addEventListener('reorder', event => {
    const { item, from, to } = event.detail;
    moveTrack(from, to);
  });

  document.querySelector('#stop-reorder').addEventListener('click', () => reorder.destroy());
}
```

The container fires a `reorder` event after each move. `event.detail` has
`item` (the element that moved), `from` and `to` (its old and new position)
and `order` (the children in their new order). With the keyboard, hold Alt
and press Arrow Up or Arrow Down to move the focused child; the focus
stays on that child, so the keys can be repeated. Children that cannot take
focus get a tab stop. A screen reader hears the new position; pass
`announce(item, position, total)` to word it yourself. Call `destroy()` to
switch the behavior off.

## createNovaToast

Shows a toast and returns it.

| Option | Default | Purpose |
|---|---|---|
| `message` | required | The text of the toast. Leaving it out throws a `TypeError`. |
| `variant` | `info` | `success`, `warning` or `danger` for a colored toast. |
| `duration` | `5000` | Milliseconds before the toast closes itself; `0` keeps it. |
| `onDismiss` | none | A function that runs when the toast closes. |
| `actionLabel` | none | Text of an action button, for example `Undo`. |
| `onAction` | none | A function that runs when the action button is pressed. |

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

if (typeof NovaUI.createNovaToast === 'function') {
  NovaUI.createNovaToast({
    message: 'Project saved',
    variant: 'success',
    duration: 3000,
    onDismiss: () => console.log('The toast closed'),
  });
}
```

The toast is added to the notification region of the window. The returned
element has a `dismiss()` method to close it from code.

## createNovaShortcut

Binds a key combination and returns `{ destroy }`.

| Argument or option | Default | Purpose |
|---|---|---|
| `combo` | required | For example `Mod+S` or `Alt+Shift+N`. `Mod` is Cmd on Apple hardware and Ctrl elsewhere. |
| `action` | required | Runs with the `keydown` event. |
| `target` | `document` | Where to listen. |
| `allowInFields` | `false` | Also fire while the user is typing in a field. |
| `signal` | none | Aborting it removes the binding. |

While a `nova-sheet` or `nova-modal` is open, only bindings whose `target` is
inside it fire. The browser keeps some combinations such as `Mod+W` to itself.

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

if (typeof NovaUI.createNovaShortcut === 'function') {
  NovaUI.createNovaShortcut('Mod+S', () => console.log('Saved'), { allowInFields: true });
}
```

## createNovaUndoStack

Records actions your app has already carried out. Options are `limit` (100) and
`onChange`. The stack has `push({ label, undo, redo })`, `undo()`, `redo()`,
`clear()`, `canUndo`, `canRedo`, `undoLabel` and `redoLabel`. `undo` and `redo`
resolve to `false` when there is nothing to do or a step is still running. If
your function throws, the entry stays put and the error reaches the caller.

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

if (typeof NovaUI.createNovaUndoStack === 'function') {
  const files = ['notes.txt'];
  const history = NovaUI.createNovaUndoStack();
  files.pop();
  history.push({ label: 'Delete', undo: () => files.push('notes.txt'), redo: () => files.pop() });
  NovaUI.createNovaShortcut('Mod+Z', () => history.undo());
}
```

## createNovaRubberBand

Drag from empty space to draw a selection box. Ctrl or Cmd toggles what the box
touches, Shift adds to the selection, and Escape restores it. The container
scrolls when the pointer nears an edge.

From the keyboard, with focus on an item, Space toggles it, Shift with the
arrows, Home or End extends the selection, Ctrl or Cmd+A selects all and
Escape clears. Left and Right move in document order; Up and Down go to the
nearest item in the next row, when there is more than one row. Items that cannot take focus share one tab stop. A container and
items that are all plain `div` or `span` elements become a multi-select
listbox; give that container an `aria-label`.

Options are `selector` (default `:scope > *`), `onChange(selected)` and
`announce(count)`, which words what a screen reader hears.
`nova-list-item` rows get `selected`; other items get `aria-selected` and the
`nova-band-selected` class.

It does not start on an item, a form control or a link, and it ignores touch.
A container with no empty space has nowhere to start a drag, and rows that a
virtualized list has not rendered cannot be selected.

## createNovaQuickLook

`render(item)` returns the preview, or `null` for none. Space opens and closes
it, Escape closes it, and it follows focus while open. Items must be focusable.
Options are `selector` (default `nova-list-item`) and `label`.

## createNovaInspector

`describe(items)` returns `{ title, fields: [{ label, value }] }`. A value is
shown as text unless it is a DOM node. Call `update(selection)` with an item, an
array, or `null`. Place `element` yourself. Options are `label` and `empty`.

## createNovaJumpList

Right-click or the Menu key on `target` opens the entries from `recent()`,
then `tasks`. Each entry is `{ label, action }`. `recent()` runs on every open,
and `limit` (default 10) caps it. With nothing to show, the event is left alone.
The helper does not record recent items; the app supplies them.

## createNovaHoverCard

`render(element)` returns the card content, or `null` for none. The card opens
after `delay` ms on mouse hover or focus, stays while the pointer is on it, and
closes on Escape, scroll or a press on the target. Pass `selector` to share one
card between many elements. It does not open for touch, so do not put anything
in it that is available nowhere else.

`nova-data-table` uses one to show cells cut off by their column. The table keeps
focus on itself, so this is a pointer feature.

## Type-to-jump

`nova-list`, `nova-sidebar`, `nova-tree` and `nova-data-table` need no setup:
typing moves to the next name that starts with what you typed. The buffer clears
after a short pause, and tapping one letter repeatedly cycles through matches.
A table matches on its first column.

## Touch gestures

Each helper returns an object with `destroy()`. Gestures are invisible, so keep
a button or menu that does the same thing.

| Helper | Behavior |
|---|---|
| `createNovaLongPress(target, action, { delay, slop })` | Runs `action` after a held touch or pen press, a right-click or the Menu key. |
| `createNovaSwipeActions(row, actions)` | Swiping or dragging left, or right-clicking, reveals buttons built from `{ label, action, variant }`. Also has `open()` and `close()`. Use it on a `nova-row` or your own element, not a list option. |
| `createNovaPullToRefresh(scroller, onRefresh, { threshold, label })` | Pulling down at the top runs `onRefresh` and shows a spinner until its promise settles. With a mouse, F5 or Ctrl/Cmd+R does the same while focus is in the list. |

## applyAppearance

Applies a theme: colors, radii, fonts and the user's motion, contrast and
transparency preferences.

| Property of `appearance` | Purpose |
|---|---|
| `tokens` | A map from the OS variable names of [2. Design tokens](./tokens.md) to values. Only the names in that table are applied. |
| `reduceMotion` | `true` switches animations off. |
| `highContrast` | `true` marks the page as high contrast: panels lose their blur and become opaque. The colors themselves come from the theme tokens. |
| `transparentSurfaces` | `false` removes panel blur and transparency: panels take the opaque base background instead of a see-through one. |
| `novaStyle` | `'flat'` selects the flat style; any other value selects the default style. |

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

if (typeof NovaUI.applyAppearance === 'function') {
  NovaUI.applyAppearance({
    tokens: { '--accent': '#7c3aed', '--r-md': '10px' },
    reduceMotion: true,
    highContrast: false,
    transparentSurfaces: true,
  });
}
```

Without a second argument the theme applies to the whole page. Pass an
element to theme only that part of the page:

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
const preview = document.querySelector('#theme-preview');

if (typeof NovaUI.applyAppearance === 'function') {
  NovaUI.applyAppearance({ tokens: { '--bg-base': '#111827', '--text-primary': '#f9fafb' } }, preview);
}
```

The preferences are written to the page as data attributes that the
stylesheet reacts to: `data-nova-motion="reduced"`, `data-nova-contrast="high"`,
`data-nova-transparency="reduced"` and `data-nova-style="flat"`. The stylesheet
reads them from the document root only, so pass `reduceMotion`, `highContrast`,
`transparentSurfaces` and `novaStyle` without a second argument; an element
passed as `root` receives the token overrides alone. An empty or
missing appearance object changes nothing.

## applyNativeControls

Gives native buttons, inputs, selects and textareas inside a container the
look of the kit, without replacing them.

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
const settings = document.querySelector('#settings-form');

if (typeof NovaUI.applyNativeControls === 'function') {
  const restore = NovaUI.applyNativeControls(settings);

  document.querySelector('#reset-styles').addEventListener('click', () => restore());
}
```

The helper marks the container with `data-nova-ui-controls` and returns a
function that removes the mark again. Anything that is not an element, such
as `null`, throws a `TypeError`. You can also write the attribute yourself:

```html
<form data-nova-ui-controls>
  <button type="button">Save</button>
  <input type="text" value="Setting value" aria-label="Setting value">
</form>
```

## api, tokens and ready

Three more members belong to the export.

`NovaUI.api` is the API version of the library, `1`. Check it when your app
needs to be sure which version it is talking to:

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');

document.querySelector('#status').textContent = `NovaUI API ${NovaUI.api}`;
```

`NovaUI.tokens` is a frozen array of the `--nova-*` token names the library
keeps in sync with the OS theme:

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
const names = NovaUI.tokens ?? [];

document.querySelector('#status').textContent = `${names.length} theme tokens`;
```

`NovaUI.ready` is a promise. It resolves to `true` when the library has
connected to the theme of the running system and to `false` when the page
runs outside NovaByte and the built-in default theme is used:

```js
const { NovaUI } = await NovaLibraries.import('os.nova-ui');
const themed = await NovaUI.ready;

document.querySelector('#status').textContent = themed ? 'System theme' : 'Default theme';
```

## Find bar

Ctrl+F (Command+F) in a window opens the shell's find bar. Enter and Ctrl+G
go to the next match, Shift reverses, and Escape closes the bar. An app that
handles Ctrl+F itself and calls `preventDefault()` keeps the key. Terminals
always keep it.

What gets searched depends on where your app runs:

- In a host-page app, visible text, field values, open shadow roots, and every
  item of a `nova-virtual-list` or `nova-data-table`.
- In a sandboxed app, the shell uses the webview's own find. It only sees what
  the app has drawn, so rows a virtual list has not rendered are missed. The
  bar says so under the input.

The bar never searches password fields, closed disclosures or inactive tabs.
It cannot read canvases, images or embedded frames, and says so when a window
has them. Closed shadow roots cannot be detected at all, so they are skipped
without a notice. Results stop at 1000 and show as `1000+`.

Case is ignored, and so are accents on Latin and Greek letters. Marks that
change the letter, such as kana voicing, still count.

Host-page apps with paged or drawn content can supply their own provider. It
has four methods and a `current` index that is `-1` when no match is selected:

```js
const pages = ['first page', 'second page'];
let matches = [];
let current = -1;

const step = delta => {
  const next = current < 0 ? (delta > 0 ? 0 : matches.length - 1) : current + delta;
  current = next >= 0 && next < matches.length ? next : -1;
  return current >= 0;
};

window.NovaFind?.registerProvider(document.querySelector('#report'), {
  get current() { return current; },
  async search(query) {
    matches = pages.filter(page => page.includes(query));
    current = -1;
    return { total: matches.length, capped: false, notes: [] };
  },
  next: () => step(1),
  previous: () => step(-1),
  clear: () => { matches = []; current = -1; },
});
```

`search` also receives `{ signal }`, which aborts when the user types again.
`registerProvider` returns a function that removes the provider.
