# 8. App state, templates, icons and variable-height lists

Five libraries cover state that outlives a single element, templates for
your own markup, icons, and lists whose rows aren't one fixed height.
Declare what you use:

```json
{
  "uses": [
    { "id": "os.nova-ui", "api": 1 },
    { "id": "os.lit-html", "api": 1 },
    { "id": "os.lucide", "api": 1 },
    { "id": "os.signals-core", "api": 1 },
    { "id": "os.nova-store", "api": 1 },
    { "id": "os.nova-vlist", "api": 1 }
  ]
}
```

## Signals

`os.signals-core` exports `signal`, `computed`, `effect`, `batch`,
`untracked` and `Signal`. A `signal` holds a value in `.value`; a
`computed` derives one; an `effect` re-runs whenever a signal it read
changes, and returns a function that stops it.

## Binding state to elements

`os.nova-store` exports `createScope(signals)`, which takes the
`os.signals-core` module and returns a scope that owns every effect and
listener you create through it. Calling `dispose()` stops them all, so a
screen that goes away leaves nothing behind.

```js
const signals = await NovaLibraries.import('os.signals-core');
const { createScope } = await NovaLibraries.import('os.nova-store');
const { signal, computed } = signals;

const scope = createScope(signals);
const count = signal(0);
const label = computed(() => `Clicked ${count.value} times`);

const button = document.createElement('button');
document.body.append(button);
scope.bindText(button, label);
scope.listen(button, 'click', () => { count.value += 1; });

button.click();
document.querySelector('#status').textContent = button.textContent;
scope.dispose();
```

| Scope method | Purpose |
|---|---|
| `effect(callback)` | Run `callback` now and again whenever the signals it reads change. Stopped by `dispose()`. |
| `listen(target, type, handler, options?)` | `addEventListener` that `dispose()` removes. |
| `bindProperty(element, property, source)` | Keep `element[property]` equal to a signal or a function that reads signals. |
| `bindText(element, source)` | `bindProperty` for `textContent`. |
| `bindAttribute(element, name, source)` | Keep an attribute in sync. `false` and `null` remove it; `true` sets it empty. |
| `bindModel(element, property, model, options?)` | Two-way binding between a signal and an element property. Writes back to `model` on `options.event` (default `change`), through `options.parse` if given. |
| `dispose()` | Stop every effect and remove every listener the scope made. Safe to call twice; the scope rejects new work afterwards. |

Pass a signal or a function as `source`. `bindModel` suits kit form
elements, which only fire `change` and `input` for user edits, so a write
from the signal never bounces back.

## Templates

Templates for your own markup come from `os.lit-html`, which is lit-html
3.3.3. Reach for it when `bindText` and its siblings stop being enough, which usually means a
list, a conditional, or a whole screen you'd rather describe as one
template than assemble with `createElement`.

It exports `html`, `svg`, `mathml`, `render` and `nothing`, the standard
directives (`repeat`, `map`, `keyed`, `when`, `choose`, `guard`, `cache`,
`ifDefined`, `join`, `live`, `range`, `ref`, `templateContent`, `until`,
`asyncAppend`, `asyncReplace`), and `directive` and `AsyncDirective` for
writing your own.
It also exports `unsafeHTML`, `unsafeSVG` and `unsafeMathML`; see the last
point below before you use them.

`render(template, container)` draws a template into a container. Call it
again with new values and it patches only the parts that changed, so the
existing DOM stays put. Wrap the call in `scope.effect` and any signal read
while the template is built re-renders it when that signal changes.

```js
const { html, render, repeat } = await NovaLibraries.import('os.lit-html');
const signals = await NovaLibraries.import('os.signals-core');
const { createScope } = await NovaLibraries.import('os.nova-store');
const { signal, computed } = signals;

const scope = createScope(signals);
const todos = signal([
  { id: 1, text: 'Buy milk', done: false },
  { id: 2, text: 'Write docs', done: true },
]);
const remaining = computed(() => todos.value.filter(todo => !todo.done).length);

const host = document.createElement('div');
document.body.append(host);

const toggle = id => {
  todos.value = todos.value.map(todo =>
    todo.id === id ? { ...todo, done: !todo.done } : todo);
};

scope.effect(() => render(html`
  <p>${remaining.value} left</p>
  <ul>
    ${repeat(todos.value, todo => todo.id, todo => html`
      <li>
        <label>
          <input type="checkbox" .checked=${todo.done} @change=${() => toggle(todo.id)}>
          ${todo.text}
        </label>
      </li>`)}
  </ul>`, host));

host.querySelector('input').click();
document.querySelector('#status').textContent = host.querySelector('p').textContent;
scope.dispose();
```

Inside a template, `.name=${value}` sets a property, `?name=${value}` toggles
a boolean attribute, `@event=${handler}` adds a listener, and a bare
`name=${value}` sets an attribute.

- **Keyed rows keep their DOM.** `repeat(items, getKey, render)` reuses the
  node for each key and moves it when the list is reordered, so focus and
  half-typed input in a row survive. `map(items, render)` is lighter and
  reuses nodes by position. Pick `map` when rows hold no state of their own.
- **Cleanup.** `scope.dispose()` stops the effect, so the template stops
  updating. It doesn't clear the container; remove the host yourself.
- **Kit elements work in templates.** `nova-button` and the rest go in a
  template like any other tag. The calculator app builds its keypad that
  way, with `@click` on each button.
- **Interpolated strings are text.** `${value}` never becomes markup, so a
  string containing `<b>` shows up as the characters. `unsafeHTML`,
  `unsafeSVG` and `unsafeMathML` are the exception: they parse a string as
  markup, which is the thing the kit's elements deliberately never do. Don't
  pass them anything a user or a remote server supplied.

## Icons

`os.lucide` is the Lucide icon set, around 2,500 icons. (`os.icons` is
reserved for system apps.) It exports three things: `icons`, a map keyed by
PascalCase name (`icons.Search`, `icons.ChevronDown`); `createElement(icon,
attributes?)`, which returns an `<svg>` element for one icon; and
`createIcons({ icons })`, which replaces every `<i data-lucide="name">`
placeholder in the page with its icon. Placeholder names are the kebab-case
form of the key, so `icons.ChevronDown` is `data-lucide="chevron-down"`.

```html
<button aria-label="Search"><i data-lucide="search"></i></button>
```

Call `createIcons({ icons })` once the placeholders are in the page. When
you build elements in script, `createElement(icons.Search, { width: 16,
height: 16 })` gives you the `<svg>` to append. Icons are 24 by 24 by
default and stroked with `currentColor`, so they follow the text colour of
the element they sit in and need no theming code.

Importing `os.lucide` no longer constructs every icon. Accessing
`icons.Search` decodes that icon on demand, and `createIcons` decodes only
the icons used by matching placeholders. Explicitly enumerating all icon
values still materializes the full set.

An icon has no accessible name. Give an icon-only button an `aria-label`, as
above, and set `aria-hidden="true"` on an icon that sits beside visible text.

The whole set is one library of roughly 520 KB, so declare `os.lucide` only
in apps that show icons. It works in templates too: put a `createElement`
result in a `${}` slot, or render the placeholder markup and call
`createIcons` afterwards.

## Variable-height lists

`os.nova-vlist` exports `createVariableList(host, options)`. It measures
each rendered row, so rows can be any height, and only the visible rows
plus the overscan exist in the DOM. Give `host` a height; the list fills it.

```js
const { createVariableList } = await NovaLibraries.import('os.nova-vlist');

const host = document.createElement('div');
host.style.blockSize = '240px';
document.body.append(host);

const messages = Array.from({ length: 500 }, (_, index) => ({
  id: index,
  text: 'Message '.repeat(1 + (index % 6)),
}));

const list = createVariableList(host, {
  items: messages,
  label: 'Messages',
  getKey: item => item.id,
  estimateSize: () => 48,
  renderRow: item => {
    const row = document.createElement('div');
    row.textContent = item.text;
    return row;
  },
});

list.scrollToIndex(250);
document.querySelector('#status').textContent = list.element.getAttribute('aria-label');
list.destroy();
```

| Option | Contract |
|---|---|
| `renderRow(item, index)` | Required. Returns a new element for the row. |
| `items` | The array to show (default empty). |
| `getKey(item, index)` | Stable key per item (default the index). Use an id so rows survive inserts and removals above them. |
| `estimateSize(item, index)` | Row height in pixels before it is measured (default 64). A close guess keeps the scrollbar steady. |
| `overscan` | Extra rows rendered beyond the viewport (default 6). |
| `label` | Accessible name of the list (default `List`). |
| `emptyText` | Text shown when there are no items. |

The returned handle has `element` (the scrolling list), `setItems(next)`,
`scrollToIndex(index, options?)` and `destroy()`. Rows are
`role="listitem"` with `aria-setsize` and `aria-posinset`, and the list is
focusable, so arrow keys, Page Up/Down, Home and End scroll it.

Two rules for rows: don't give them margins (use padding inside the row,
because the measured height can't see a margin), and treat items as
immutable. A row is reused while its item object is the same, so replace
the item in a new array and call `setItems` to change what it shows.

Rows can use `os.lit-html` as well. Make the row element yourself and
`render` into it. Because items are immutable, a row only needs rendering
once.

```js
const { html, render } = await NovaLibraries.import('os.lit-html');

const renderRow = item => {
  const row = document.createElement('div');
  render(html`<strong>${item.author}</strong> ${item.text}`, row);
  return row;
};
```

## 9. Shared data utilities

These optional system libraries give apps common validation, date/time,
Markdown, and CSV tools. Declare only the libraries an app uses:

See the [system library catalog](../../reference/system-libraries.md) for the
complete app-available list and API versions.

`os.temporal-fmt` works with the runtime's native `Temporal` types and
exports the package's formatting, parsing, date arithmetic, interval,
recurrence, and diagnostic APIs. For example:

```js
const { format, parse } = await NovaLibraries.import('os.temporal-fmt');
const date = Temporal.PlainDate.from('2026-08-04');
format(date, 'MMMM d, yyyy');
parse('yyyy-MM-dd', '2026-08-04');
```

`os.zod` exports `z` and `ZodError` for runtime data validation:

```js
const { z } = await NovaLibraries.import('os.zod');
const input = { name: 'Nova' };
const result = z.object({ name: z.string() }).safeParse(input);
```

`os.nitpicky-md` exports its AST parser and near-miss diagnostics, plus
`renderSafeMarkdown` and `sanitizeHtml`. Use the sanitized renderer before
inserting Markdown output into the DOM; the raw renderer is intentionally not
exported by the shared bundle.

`os.papaparse` exports `parse` and `unparse` for CSV import and export.
