# 3. Components

Every component is a custom element named `nova-*`. It renders into the page
like ordinary markup and composes with semantic HTML. It styles itself with
the `--nova-*` tokens described in
[2. Design tokens](./tokens.md). Set attributes or properties to configure
and update a component, and listen for its events to learn what the user did.

Attributes are the initial configuration. Most attributes also exist as a
property of the same name (`field.disabled = true`), and writing the property
updates the component at once. Data that cannot be written in markup, such as
the rows of a table, is set as a property from script.

| Section | Components |
|---|---|
| [Actions and input](#actions-and-input) | `nova-button`, `nova-text-field`, `nova-select`, `nova-combobox`, `nova-stepper`, `nova-slider`, `nova-checkbox`, `nova-toggle`, `nova-segmented`, `nova-segment`, `nova-radio-group`, `nova-radio`, `nova-swatch-picker`, `nova-swatch`, `nova-menu`, `nova-field`, `nova-file-drop` |
| [Forms](#forms) | names, required fields and validation for the controls above |
| [Feedback and status](#feedback-and-status) | `nova-banner`, `nova-toast`, `nova-progress`, `nova-avatar`, `nova-empty-state` |
| [Navigation](#navigation) | `nova-tabs`, `nova-tab`, `nova-breadcrumb`, `nova-crumb`, `nova-nav`, `nova-nav-item`, `nova-list`, `nova-sidebar`, `nova-list-item`, `nova-disclosure` |
| [Overlays](#overlays) | `nova-sheet`, `nova-modal`, `nova-popover`, `nova-tooltip` |
| [Layout](#layout) | `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-spacer`, `nova-grid`, `nova-center`, `nova-page`, `nova-scroll`, `nova-layout`, `nova-split`, `nova-pane` |
| [Data](#data) | `nova-virtual-list`, `nova-data-table`, `nova-tree` |
| [Desktop controls](#desktop-controls) | `nova-command-bar`, `nova-menu-bar`, `nova-grid-view`, `nova-toggle-button`, `nova-split-button`, `nova-calendar-view`, `nova-color-picker`, `nova-progress-ring`, `nova-rating`, `nova-pips-pager`, `nova-teaching-tip`, `nova-carousel`, `nova-hotkey-recorder`, `nova-emoji-picker`, `nova-index-scrubber`, `nova-fab` |
| [Adaptive and panel layouts](#adaptive-and-panel-layouts) | `nova-tile-grid`, `nova-adaptive`, `nova-navigation-view`, `nova-list-detail`, `nova-dock`, `nova-canvas`, `nova-viewbox`, `nova-relative-panel` |
| [CSS-only primitives](#css-only-primitives) | `nova-spinner`, `nova-badge`, `nova-card`, `nova-stack`, `nova-toolbar`, `nova-group`, `nova-row` |
| [Lifecycle and contracts](#lifecycle-and-contracts) | how the elements behave when moved, given odd data, or thrown errors |

## Actions and input

### nova-button

A push button. It has the `button` role, sits in the Tab order and
activates on click, Enter or Space.

| Attribute or property | Values | Behavior |
|---|---|---|
| `disabled` | Boolean | Blocks activation, including a scripted `click()`, and removes the button from the Tab order. |
| `busy` | Boolean | Blocks activation, sets `aria-busy="true"` and shows a spinner before the label. |
| `invalid` | Boolean | Adds a danger border and sets `aria-invalid="true"`. The button stays clickable. |
| `variant` | `primary`, `danger` | `primary` fills the button with the accent color and the on-accent text color; `danger` colors the label with the danger color. Without `variant` the button is neutral. |

```html
<nova-button id="save" variant="primary">Save</nova-button>
<nova-button id="delete" variant="danger">Delete</nova-button>
<nova-button id="retry" invalid>Retry</nova-button>
<nova-button id="busy-demo" busy>Saving</nova-button>
```

The button fires the ordinary `click` event. Use `busy` while a request is
running so the user cannot start it twice:

```js
const save = document.querySelector('#save');

save.addEventListener('click', async () => {
  save.busy = true;
  await saveDocument();
  save.busy = false;
});
```

### nova-text-field

A single-line text input. `value`, `placeholder` and the other input
attributes behave as they do on a native `<input>`.

| Attribute or property | Behavior |
|---|---|
| `type` | Any native input type; `text` when left out. `search` adds a clear button. Date and time types open the NovaByte picker (see below). |
| `value` | The text, including what the user typed. |
| `placeholder`, `maxlength`, `min`, `max`, `step` | Passed to the input unchanged. `maxlength` limits typing; it does not cut a value set from script. |
| `disabled`, `readonly`, `invalid` | Disable the field, make it read-only, or mark it invalid with `aria-invalid="true"`. |
| `name`, `required`, `pattern` | Form participation, see [Forms](#forms). |
| `reveal`, `reveal-label`, `hide-label` | With `type="password"`, `reveal` adds a button inside the field that shows or hides the text. The other two name that button in each state; see below. |
| `revealed` | Property. Whether a password field's text is showing. Assign it to show or hide the text from script. |
| `focus()`, `select()` | Move the keyboard focus to the field and select its text. |
| `checkValidity()`, `reportValidity()`, `validity`, `validationMessage`, `form` | The browser's own validation for the field. |

```html
<nova-text-field id="title" placeholder="Project title" maxlength="60"
  aria-label="Project title"></nova-text-field>
<nova-text-field id="search" type="search" placeholder="Search"
  aria-label="Search"></nova-text-field>
<nova-text-field id="start" type="date" value="2026-12-20"
  aria-label="Start date"></nova-text-field>
```

The field fires `input` while the user types and `change` when the edit is
complete. Both events have the `<nova-text-field>` element as their target,
so one listener on the element hears every edit:

```js
const title = document.querySelector('#title');

title.addEventListener('input', () => {
  document.querySelector('#status').textContent = `${title.value.length} of 60 characters`;
});

title.addEventListener('change', () => {
  saveDraft(title.value);
});
```

With `type="search"` the field shows a clear button while it has text. The
button is labelled `Clear search`; activating it empties the field and fires
`input` and `change` in the same way as typing.

A password field can show its text. With `reveal`, the field carries an
eye button inside it; activating the button shows the text and turns the
icon into a crossed-out eye, and activating it again hides the text. The
button is named after what it is about to do, so give it both labels in the
user's language; it also shows the label as a tooltip. The field keeps its
own `type="password"`, and only the text inside is shown, so a form still
submits the field as a password. Nothing fires when the text is shown or
hidden: it is not an edit.

```html
<nova-text-field id="wifi-passphrase" type="password" reveal
  reveal-label="Show passphrase" hide-label="Hide passphrase"
  autocomplete="off" aria-label="Wi-Fi passphrase"></nova-text-field>
```

```js
const passphrase = document.querySelector('#wifi-passphrase');

// Show the text from script, as the button does.
passphrase.revealed = true;
```

Without labels the button is called `Show password` and `Hide password`.
The button is disabled while the field is disabled or read-only.

`type="date"`, `time`, `datetime-local`, `month` and `week` keep the native value
format. Clicking the field opens NovaByte's calendar and clock instead of
the browser's picker. To keep the browser's picker, put
`data-nova-native-picker` on the field or on any ancestor:

Week fields use the native `YYYY-Www` format and ISO Monday-starting weeks;
`min`, `max` and `step` constrain which weeks can be selected.

```html
<nova-text-field id="birthday" type="date" data-nova-native-picker
  aria-label="Birthday"></nova-text-field>
```

### nova-select

A single-choice menu. Put `<option>` elements inside it, as for a native
`<select>`; they are shown in the NovaByte popup list.

| Attribute or property | Behavior |
|---|---|
| `value` | The `value` of the chosen option. Writing it selects that option. A value written before its option exists is applied when that option arrives, and a choice made in the popup is written back to the `value` attribute. |
| `disabled` | Disables the select. The chosen option is kept. |
| `name`, `required` | Form participation, see [Forms](#forms). |
| `checkValidity()`, `reportValidity()`, `validity`, `validationMessage`, `form` | The browser's own validation. |

```html
<nova-select id="color" aria-label="Color">
  <option value="red">Red</option>
  <option value="green" selected>Green</option>
  <option value="blue">Blue</option>
</nova-select>
```

```js
const color = document.querySelector('#color');

color.addEventListener('change', () => {
  document.querySelector('#status').textContent = `Color: ${color.value}`;
});
```

A native `<select>` on the same page also uses the NovaByte popup. To keep
the browser's own dropdown for one select or for a part of the page, add
`data-nova-native-select` to it or to an ancestor:

```html
<label data-nova-native-select>
  Country
  <select id="country"><option>Sweden</option><option>Japan</option></select>
</label>
```

### nova-combobox

A text field with a filtered list of choices. Fill it with `<option>`
children or with the `items` property.

| Attribute or property | Behavior |
|---|---|
| `items` | Array of `{ value, label }`. Replace it to change the choices. |
| `value` | The chosen value, or an empty string before a choice. |
| `selectedValues` | Array of the chosen values: one entry, or several with `multiple`. |
| `multiple` | Boolean. Several choices are shown as pills, each with a remove button. |
| `placeholder`, `disabled` | As on a text field. `open` tells whether the list is showing. |
| `name` | Submits the chosen value with a surrounding form; in `multiple` mode the values are joined with commas. |
| `input` | Fires while the user types, with `event.detail.query` holding the typed text. |
| `change` | Fires when the user chooses or removes an option. It carries no detail, so read `value` or `selectedValues`. |

```html
<nova-combobox id="assignee" placeholder="Assign to" aria-label="Assignee"></nova-combobox>
<nova-combobox id="labels" multiple placeholder="Labels" aria-label="Labels"></nova-combobox>
```

```js
const assignee = document.querySelector('#assignee');

assignee.items = [
  { value: 'ada', label: 'Ada Lovelace' },
  { value: 'grace', label: 'Grace Hopper' },
];
assignee.addEventListener('change', () => {
  document.querySelector('#status').textContent = `Assigned to ${assignee.value}`;
});

document.querySelector('#labels').items = [
  { value: 'bug', label: 'Bug' },
  { value: 'docs', label: 'Docs' },
];
```

The list opens when the field gets focus or a click. Typing filters the
options, Arrow Up and Arrow Down move through them, Enter chooses the
highlighted option and Escape closes the list. Scrolling the page closes
it. With `multiple`, the list stays open after each choice, so several can
be picked in a row; the arrow at the end of the field closes and reopens it.
With `multiple`, Backspace in an empty field removes the last pill.

The `input` event is the hook for remote option lists: fetch matches while
the user types and put them in `items`. The list stays open across the
fetch:

```js
const userBox = document.querySelector('#user-search');

userBox.addEventListener('input', async event => {
  const { query } = event.detail;
  if (!query) return;
  const response = await fetch(`https://example.test/users?q=${encodeURIComponent(query)}`);
  const users = await response.json();
  userBox.items = users.map(user => ({ value: user.id, label: user.name }));
});
```

```js
const labels = document.querySelector('#labels');

labels.addEventListener('change', () => {
  document.querySelector('#status').textContent = labels.selectedValues.join(', ');
});
```

Give the combobox a `name` and its value submits with the form. Pressing
Enter in the text field fires `change` as well, so compare `value` with
your saved value before you react.

### nova-stepper

A number field with a minus button and a plus button on either side.

| Attribute or property | Behavior |
|---|---|
| `value` | The current number, as a string. |
| `min`, `max`, `step` | Limits and increment, as on a native number input. The value is rounded to the number of decimals in `step`. |
| `disabled`, `invalid`, `placeholder` | As on a text field. |
| `name`, `required` | Form participation, see [Forms](#forms). |
| `checkValidity()`, `reportValidity()`, `validity`, `validationMessage`, `form` | The browser's own validation. |

```html
<nova-stepper id="quantity" value="1" min="1" max="20" step="1"
  aria-label="Quantity"></nova-stepper>
```

Each button press fires `input` and then `change`, also when the value
stays at `min` or `max`:

```js
const quantity = document.querySelector('#quantity');

quantity.addEventListener('change', () => {
  document.querySelector('#status').textContent = `${quantity.value} selected`;
});
```

### nova-slider

A range slider. It fills the part of the track to the left of the thumb with
the accent color.

| Attribute or property | Behavior |
|---|---|
| `value` | A number between `min` and `max`, as a string. |
| `min`, `max`, `step` | Limits and increment of the range, as on a native range input; without `min` and `max` the range is 0 to 100. |
| `disabled` | Disables the slider. |
| `name` | Form participation, see [Forms](#forms). |

```html
<nova-slider id="volume" min="0" max="100" step="1" value="40"
  aria-label="Volume"></nova-slider>
```

`input` fires while the user drags the thumb and `change` when the drag
ends. Assigning `value` from script moves the thumb and the fill:

```js
const volume = document.querySelector('#volume');

volume.addEventListener('input', () => {
  document.querySelector('#status').textContent = `Volume ${volume.value}%`;
});
```

### nova-checkbox and nova-toggle

A checkbox and an on-off switch with the same contract. The label is the
text of the element: the checkbox draws its box before the text, and the
switch draws itself before the text, so `<nova-toggle checked>Wi-Fi</nova-toggle>`
is a switch labelled `Wi-Fi`. A switch with an `aria-label` and no text is
just the switch, as `createNovaToggle` and `nova-row` build it.

A `<label>` around the control (the app's own or a `nova-field`'s) behaves
as it does for a native checkbox: a click on the label text flips the
control once and leaves the focus on it, and a click on the control itself
flips it once as well.

| Attribute or property | Behavior |
|---|---|
| `checked` | Boolean. Whether the control is on. Set it from script to show a state; this does not fire `change`. |
| `disabled`, `busy` | Block the user from flipping the control. `busy` also sets `aria-busy="true"` and shows a spinner. |
| `name`, `value`, `required` | Form participation, see [Forms](#forms). `value` is what the form submits for a checked control (`on` by default). |
| `beforechange` | Cancelable. Fires before the user's flip. `event.detail.checked` is the state the user asked for; call `event.preventDefault()` to refuse. |
| `change` | Fires after the user's flip. `event.detail.checked` is the new state. |

```html
<nova-checkbox id="agree" name="agree">I accept the terms</nova-checkbox>
<nova-toggle id="wifi" checked>Wi-Fi</nova-toggle>
```

```js
const wifi = document.querySelector('#wifi');

wifi.addEventListener('beforechange', event => {
  if (event.detail.checked && !isNetworkAvailable()) {
    event.preventDefault();
    document.querySelector('#status').textContent = 'No network available';
  }
});

wifi.addEventListener('change', () => {
  document.querySelector('#status').textContent = `Wi-Fi is ${wifi.checked ? 'on' : 'off'}`;
});
```

### nova-segmented and nova-segment

A row of mutually exclusive choices, such as a view switcher. Each
`nova-segment` is one choice; its text is the label and its `value`
attribute is what the group reports.

| Element | Attribute or property | Behavior |
|---|---|---|
| `nova-segmented` | `value` | The `value` of the selected segment, or `null` when none is selected. Assign it to select a segment; a value that matches no segment clears the selection. |
| `nova-segmented` | `change` | Fires when the selection changes. It carries no detail. |
| `nova-segment` | `selected` | Boolean. Selects this segment at start. |
| `nova-segment` | `disabled` | Boolean. Skips this segment in the keyboard order and ignores clicks. |
| `nova-segmented` | `multiple` | Boolean. Turns the row into a set of toggle chips: several segments stay selected, as described below. |

```html
<nova-segmented id="view" aria-label="View">
  <nova-segment value="list" selected>List</nova-segment>
  <nova-segment value="grid">Grid</nova-segment>
  <nova-segment value="table">Table</nova-segment>
</nova-segmented>
```

```js
const view = document.querySelector('#view');

view.addEventListener('change', () => {
  document.querySelector('#status').textContent = `Showing ${view.value} view`;
});
```

The group has the `radiogroup` role and each segment has the `radio` role.
Arrow Left and Arrow Right move through the segments and select the one
that gets focus; disabled segments are skipped and the ends wrap around.
Tab lands on the selected segment; its focus ring is drawn in the
on-accent color so that it stays visible on the accent fill.

The control is as wide as its labels. When they are together wider than
the space the control is given, it stays within that space: the widest
labels fold onto more lines until the row fits, and the other segments
keep their width. Labels of about the same length share the control
equally. A row of short labels in a very narrow space therefore folds
them in the middle of a word; where that can happen, give the control
more room or use fewer, shorter labels.

With `multiple` the row is a set of toggle chips, for choices that are not
mutually exclusive such as the weekdays of a repeating alarm. The group then
has the `group` role and each segment has the `checkbox` role, with
`aria-checked` following its `selected` attribute.

| Attribute or property | Behavior |
|---|---|
| `nova-segmented` | `multiple` | Boolean. Several segments can be selected at once, or none. |
| `nova-segmented` | `selectedValues` | Array of the `value` of every selected segment, in the order of the segments. Assign it to select exactly those segments; this does not fire `change`. |
| `nova-segmented` | `value` | With `multiple`, the selected values as a JSON array, as on `nova-combobox`. Prefer `selectedValues`. |
| `nova-segmented` | `change` | Fires each time the set of selected segments changes. |

```html
<nova-segmented id="repeat" multiple aria-label="Repeat on">
  <nova-segment value="mon" selected>Mon</nova-segment>
  <nova-segment value="tue" selected>Tue</nova-segment>
  <nova-segment value="wed">Wed</nova-segment>
  <nova-segment value="thu">Thu</nova-segment>
  <nova-segment value="fri">Fri</nova-segment>
</nova-segmented>
```

```js
const repeat = document.querySelector('#repeat');

repeat.addEventListener('change', () => {
  document.querySelector('#status').textContent = `Repeats on ${repeat.selectedValues.length} days`;
});
```

In this form a click, Enter or Space toggles the focused chip, and the arrow
keys only move the focus, so the user can move past a chip without changing
the selection. Disabled segments are skipped and the ends wrap around.

### nova-radio-group and nova-radio

A vertical list of mutually exclusive choices, for option lists too long
for a segmented row. Each `nova-radio` is one choice; its text is the
label and its `value` attribute is what the group reports. The contract
is the same as the segmented control turned upright.

| Element | Attribute or property | Behavior |
|---|---|---|
| `nova-radio-group` | `value` | The `value` of the checked radio, or `null` when none is checked. Assign it to check a radio; a value that matches no radio clears the choice. |
| `nova-radio-group` | `change` | Fires when the choice changes. It carries no detail. |
| `nova-radio` | `checked` | Boolean. Checks this radio at start. One radio is checked at a time. |
| `nova-radio` | `disabled` | Boolean. Skips this radio in the keyboard order and ignores clicks. |

```html
<nova-radio-group id="speed" aria-label="Sync speed">
  <nova-radio value="slow">Slow — hourly sync</nova-radio>
  <nova-radio value="medium" checked>Medium — every 15 minutes</nova-radio>
  <nova-radio value="fast">Fast — continuous sync</nova-radio>
</nova-radio-group>
```

```js
const speed = document.querySelector('#speed');

speed.addEventListener('change', () => {
  document.querySelector('#status').textContent = `Syncing ${speed.value}`;
});
```

The group has the `radiogroup` role and each radio has the `radio` role.
Arrow Down and Arrow Up move through the radios and check the one that
gets focus; Home and End jump to the first and last radio; disabled
radios are skipped and the ends wrap around.

### nova-swatch-picker and nova-swatch

A row of colour swatches with one choice, for accent colours and event
colours. The contract is the radio group's: each `nova-swatch` is one
choice, its `value` attribute is the colour itself and also what the
picker reports. The colour is all a sighted user sees, so give every
swatch a `label` for assistive technology.

| Element | Attribute or property | Behavior |
|---|---|---|
| `nova-swatch-picker` | `value` | The `value` of the checked swatch, or `null` when none is checked. Assign it to check a swatch; a value that matches no swatch clears the choice. |
| `nova-swatch-picker` | `change` | Fires when the choice changes. It carries no detail. |
| `nova-swatch-picker` | `size` | `small` is a 22 pixel swatch and `large` is 34 pixels. Without `size` a swatch is 28 pixels. |
| `nova-swatch-picker` | `justify` | A `justify-content` value such as `center`, for a row that should not start at the left edge. |
| `nova-swatch-picker` | `disabled` | Boolean. Every swatch is dimmed, leaves the Tab order and refuses clicks. Each swatch keeps its own state for when the picker is enabled again. |
| `nova-swatch` | `checked` | Boolean. Checks this swatch at start. One swatch is checked at a time. |
| `nova-swatch` | `label` | The swatch's accessible name and tooltip. Without it the colour value is the name. |
| `nova-swatch` | `disabled` | Boolean. Skips this swatch in the keyboard order and ignores clicks. |

```html
<nova-swatch-picker id="accent" aria-label="Accent colour">
  <nova-swatch value="#58a6ff" label="Blue"></nova-swatch>
  <nova-swatch value="#3fb950" label="Green" checked></nova-swatch>
  <nova-swatch value="#d29922" label="Yellow"></nova-swatch>
  <nova-swatch value="#f85149" label="Red" disabled></nova-swatch>
</nova-swatch-picker>
```

```js
const accent = document.querySelector('#accent');

accent.addEventListener('change', () => {
  document.querySelector('#status').textContent = `Accent colour: ${accent.value}`;
});
```

A checked swatch wears a ring in the text colour around its disc, so the
choice reads on any surface. The picker has the `radiogroup` role and each
swatch has the `radio` role with `aria-checked`. Because swatches wrap onto
several rows in a narrow window, all four arrow keys move through them and
check the swatch that gets focus; Home and End jump to the first and last
swatch; disabled swatches are skipped and the ends wrap around.

### nova-menu

A button that opens a list of actions, the click-triggered counterpart of
the right-click menu built by `createNovaContextMenu` (see
[4. Helpers](./helpers.md)). Items come from `nova-menu-item` children,
or from the `items` property.

| Attribute, property or method | Behavior |
|---|---|
| `label` | The text on the trigger button. |
| `disabled` | Boolean. The trigger does not open the menu. |
| `open` | Boolean. Writing the attribute opens the menu, removing it closes it. `show()`, `hide()` and `toggle()` do the same from code. |
| `items` | Array of `{ label, value, disabled, hint }` entries, or the string `'separator'` for a dividing line. |
| `select` event | Fires when the user chooses an item. `event.detail.value` is the item's `value`, `event.detail.label` its text. |

```html
<nova-menu id="row-menu" label="Actions" aria-label="Actions for this row">
  <nova-menu-item value="open">Open</nova-menu-item>
  <nova-menu-item value="rename">Rename…</nova-menu-item>
  <nova-menu-item value="delete" disabled>Delete</nova-menu-item>
</nova-menu>
```

```js
document.querySelector('#row-menu').addEventListener('select', event => {
  const { value } = event.detail;
  if (value === 'open') openRecord();
  else if (value === 'rename') renameRecord();
});
```

The trigger button announces the menu with `aria-haspopup`, the popup
list has the `menu` role and each item in it has the `menuitem` role. A
click or Enter opens the menu and puts the focus on the first enabled
item; Arrow Down and Arrow Up move through the items, skipping disabled
ones and wrapping at the ends; Home and End jump to the first and last
item. Choosing an item, pressing Escape or scrolling closes the menu, and
the focus returns to the trigger button. Clicking outside closes it and
leaves the focus where the click landed.

Items written as `nova-menu-item` elements may change after the menu is on
the page: an item added later appears in the menu, and setting or removing
its `disabled` attribute enables or disables the entry.

The same menu can be built entirely from code:

```js
const menu = document.querySelector('#row-menu');

menu.items = [
  { label: 'Open', value: 'open', hint: 'Open the record' },
  'separator',
  { label: 'Delete', value: 'delete', disabled: true },
];
```

Nest `nova-menu-item` elements to make a submenu, or give an entry of `items`
its own `items` array. Arrow Right opens it; Arrow Left and Escape go back one
level. `shortcut` shows a key combination but does not bind it: use
[`createNovaShortcut`](./helpers.md#createnovashortcut) for that. Later changes
to the markup, nested or not, rebuild the menu.

```html
<nova-menu label="File" aria-label="File">
  <nova-menu-item value="save" shortcut="Mod+S">Save</nova-menu-item>
  <nova-menu-item>Export
    <nova-menu-item value="pdf">PDF</nova-menu-item>
    <nova-menu-item value="text">Plain text</nova-menu-item>
  </nova-menu-item>
</nova-menu>
```

### nova-file-drop

A surface for choosing files: clicking it opens the NovaByte OS file picker
when available, and dropping files onto it takes them directly. Outside the
NovaByte OS, it falls back to the browser's native file picker. Picker
descriptors are converted to `File` objects for the existing API; the element
does not inspect file contents.

| Attribute, property or event | Behavior |
|---|---|
| `accept` | Passed to the file picker, as on a native `<input type="file">`: for example `.png,.jpg` or `image/*`. |
| `multiple` | Boolean. Without it a drop keeps only the first file. |
| `label`, `hint` | The main text of the zone and the smaller line under it. Both wrap when longer than the zone. |
| `disabled` | Boolean. Clicks, Enter, Space and drops are ignored. |
| `files` | Array of the chosen `File` objects. Read-only. |
| `filechoose` event | Fires after a pick or a drop. `event.detail.files` is the array of `File` objects. |
| `fileerror` event | Bubbles when the NovaByte picker fails; `event.detail.error` is the error. The element does not silently switch to the native picker after a NovaByte picker failure. |

```html
<nova-file-drop id="upload" accept=".png,.jpg" multiple
  label="Drop images here" hint="PNG or JPG, up to 5 MB each"
  aria-label="Upload images"></nova-file-drop>
```

```js
const upload = document.querySelector('#upload');

upload.addEventListener('filechoose', event => {
  for (const file of event.detail.files) {
    uploadFile(file);
  }
});
```

The zone has the `button` role and is a Tab stop; Enter and Space open the
picker, and the zone is highlighted while a drag hovers over it.

### nova-chip-group and nova-chip

Filter chips that toggle. `change` reports `detail.values`; the group also has
`selectedValues`. A label without spaces wraps inside the chip.

```html
<nova-chip-group aria-label="Filters">
  <nova-chip value="images" selected>Images</nova-chip>
  <nova-chip value="video">Video</nova-chip>
</nova-chip-group>
```

### nova-tag-input

Free-text tags. Enter or a comma adds one, and Backspace in an empty field
removes the last. Read or assign `values`; `change` reports `detail.values`.
A tag without spaces wraps inside the field.
In a form, `name` submits the tags as a JSON array, `required` needs at least
one, and reset restores the `value` attribute.

```html
<nova-tag-input aria-label="Tags" placeholder="Add a tag"></nova-tag-input>
```

### nova-wizard and nova-wizard-step

One step at a time with Back and Next. Cancel `beforenext` to block on invalid
input. `stepchange` reports `detail.index` and `finish` fires on the last step.
`back-label`, `next-label` and `finish-label` rename the buttons.

```html
<nova-wizard>
  <nova-wizard-step heading="Name">
    <nova-text-field aria-label="Name"></nova-text-field>
  </nova-wizard-step>
  <nova-wizard-step heading="Done">Ready to create.</nova-wizard-step>
</nova-wizard>
```

### nova-field

A labelled container for one control. Give the label in the `label`
attribute and put the control inside:

```html
<nova-field label="Display name">
  <nova-text-field id="display-name" placeholder="Name"></nova-text-field>
</nova-field>
```

Clicking the label text focuses the control inside. Two more attributes
describe the control:

| Attribute | Behavior |
|---|---|
| `hint` | A line of helper text under the control. The control gets `aria-describedby` pointing at it. |
| `error` | Replaces the hint, shows the message in the danger color with the `alert` role, and marks an inner `nova-text-field` invalid. |

```html
<nova-field id="email-field" label="Email" hint="We never share your address.">
  <nova-text-field id="contact-email" type="email"></nova-text-field>
</nova-field>
```

```js
const field = document.querySelector('#email-field');

document.querySelector('#contact-email').addEventListener('change', event => {
  if (!event.target.value.includes('@')) {
    field.setAttribute('error', 'That address has no @ sign.');
  } else {
    field.removeAttribute('error');
  }
});
```

Removing `error` brings the hint back. The message element keeps an
`id` derived from the field's `id`, or its own serial when the field has
none, so screen readers read it with the control without any wiring from
the app.

A switch, a checkbox or a choice group (`nova-segmented`,
`nova-radio-group`, `nova-swatch-picker`) carries its role on the element
itself, so the field names and describes that element: it gets
`aria-labelledby` pointing at the label and `aria-describedby` pointing at
the message, unless the app gave it an `aria-label` or `aria-labelledby` of
its own. A click on the label text flips a `nova-toggle` or `nova-checkbox`
once and leaves the focus on it.

```html
<nova-field id="wifi-field" label="Wi-Fi" hint="Turn on to see networks">
  <nova-toggle id="wifi" name="wifi"></nova-toggle>
</nova-field>
```

## Forms

The input controls work inside a native `<form>`. Each control carries a
real form control, so a form that contains them can be submitted and read
with `FormData` like any other form.

| Control | Submitted as | Validation |
|---|---|---|
| `nova-text-field` | `name=value` | `required`, `pattern`, `min`, `max`, `step`, `maxlength` |
| `nova-select` | `name=value` | `required` |
| `nova-stepper` | `name=value` | `required` |
| `nova-slider` | `name=value` | none |
| `nova-combobox` | `name=value`; with `multiple` the values are joined with commas | none |
| `nova-checkbox`, `nova-toggle` | `name=value` when checked, nothing when unchecked | `required` on an unchecked control blocks the submit |

Rules to keep in mind:

- Give a control a `name` or the form skips it.
- `required`, `pattern`, `min`, `max` and `step` use the browser's
  constraint validation, so a form with an invalid control does not fire
  `submit`. `nova-text-field`, `nova-select` and `nova-stepper` also expose
  `checkValidity()` and `validationMessage`.
- A checkbox or toggle that is checked from script, not by the user, is
  submitted as well; the submitted state always follows the `checked`
  property.

```html
<form id="signup">
  <nova-field label="Email">
    <nova-text-field id="email" type="email" name="email" required></nova-text-field>
  </nova-field>
  <nova-field label="Plan">
    <nova-select id="plan" name="plan" required>
      <option value="">Choose a plan</option>
      <option value="free">Free</option>
      <option value="pro">Pro</option>
    </nova-select>
  </nova-field>
  <nova-checkbox id="terms" name="terms" required>I accept the terms</nova-checkbox>
  <nova-button id="signup-submit" variant="primary">Sign up</nova-button>
</form>
```

`requestSubmit()` runs the validation and fires `submit` only when the form
is valid:

```js
const form = document.querySelector('#signup');

document.querySelector('#signup-submit').addEventListener('click', () => {
  form.requestSubmit();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(form);
  document.querySelector('#status').textContent = `Plan: ${data.get('plan')}`;
});
```

## Feedback and status

### nova-banner

An inline notice that stays until the app removes it.

| Attribute | Behavior |
|---|---|
| `variant` | `success`, `warning` or `danger`. Without it the banner is neutral. |
| `dismissible` | Boolean. Shows a close button. |
| `dismiss-label` | Accessible name of the close button; `Dismiss` by default. |

```html
<nova-banner id="disk-warning" variant="warning" dismissible dismiss-label="Hide warning">
  The disk is almost full.
</nova-banner>
```

The close button fires `dismiss` and does nothing else. Hide or remove the
banner yourself:

```js
const banner = document.querySelector('#disk-warning');

banner.addEventListener('dismiss', () => {
  banner.hidden = true;
});
```

### nova-toast

A short message that appears in the corner of the window and disappears by
itself. Toasts stack in a region labelled `Notifications`.

| Attribute, property or method | Behavior |
|---|---|
| `variant` | `success`, `warning` or `danger`. Without it the toast is neutral. |
| `duration` | Milliseconds before the toast dismisses itself, `5000` by default. `0` keeps it until the user closes it. |
| `dismiss-label` | Accessible name of the close button; `Dismiss` by default. |
| `action-label` | Adds a button such as Undo. The timer pauses while the toast is hovered or focused. |
| `action` event | Fires when that button is pressed; the toast then closes. |
| `show()` | Shows the toast and starts its timer. A toast that is not in the page yet is added to the notification region. |
| `dismiss()` | Closes the toast, fires `dismiss` and removes it from the page. |
| `dismiss` event | Fires when the toast closes, by timer or by the user. |

The usual way to show a toast is `NovaUI.createNovaToast`, described in
[4. Helpers](./helpers.md). To place one in markup instead, call `show()`:

```html
<nova-toast id="saved" variant="success" duration="3000">Saved</nova-toast>
```

```js
const saved = document.querySelector('#saved');

document.querySelector('#save').addEventListener('click', () => {
  saved.show();
});
```

The toast has the `status` role, so assistive technology announces its text.
Escape closes it while the keyboard focus is inside it.

A toast with `action-label` offers one follow-up, such as undoing a delete.
Pressing the button removes the toast and the focus that was on it, so move
the focus somewhere useful in your `action` handler.

```html
<nova-toast id="deleted" action-label="Undo">File deleted</nova-toast>
<nova-button id="delete-file">Delete file</nova-button>
```

```js
const deleted = document.querySelector('#deleted');

deleted.addEventListener('action', () => {
  document.querySelector('#delete-file').focus();
});

document.querySelector('#delete-file').addEventListener('click', () => {
  deleted.show();
});
```

### nova-progress

A progress bar with the `progressbar` role.

| Attribute | Behavior |
|---|---|
| `value` | The current amount, from `0` to `max`. Also sets `aria-valuenow`. |
| `max` | The full amount, `100` by default. Also sets `aria-valuemax`. |

```html
<nova-progress id="copy-progress" value="45" max="100"
  aria-label="Copying files"></nova-progress>
<nova-progress id="loading" aria-label="Loading settings"></nova-progress>
```

Without a `value` the bar animates to show that work is going on with an
unknown duration. Change the attribute while the page runs:

```js
const progress = document.querySelector('#copy-progress');

progress.setAttribute('value', '80');
```

### nova-avatar

A circle with initials or another short text. Text that does not fit is
cut at the edge of the circle, so give the avatar initials, not a name.

| Attribute | Behavior |
|---|---|
| `label` | Accessible name of the avatar. Without it the text of the element is used. |
| `size` | `small` is 24 pixels and `large` is 44 pixels. Without `size` the avatar is 34 pixels. |

```html
<nova-avatar label="Ada Lovelace">AL</nova-avatar>
<nova-avatar size="small">GR</nova-avatar>
<nova-avatar size="large" label="Grace Hopper">GH</nova-avatar>
```

The avatar has the `img` role and names itself from `label` or its text,
so a screen reader reads the full name. A name taken from the text follows
a later change of the text.

### nova-empty-state

A message for a list or a panel that has nothing in it yet.

| Attribute | Behavior |
|---|---|
| `heading` | The title, for example `No projects yet`. |
| `hint` | A sentence that tells the user what to do next. |

Anything placed inside the element appears as actions under the text:

```html
<nova-empty-state id="no-projects" heading="No projects yet"
  hint="Create a project to start organizing your work.">
  <nova-button id="create-project" variant="primary">New project</nova-button>
</nova-empty-state>
```

```js
document.querySelector('#create-project').addEventListener('click', () => {
  document.querySelector('#status').textContent = 'Create dialog would open here';
});
```

## Navigation

### nova-tabs and nova-tab

A tab row. Each `nova-tab` is one tab; its text is the label and its `value`
attribute is reported when it is selected.

| Element | Attribute | Behavior |
|---|---|---|
| `nova-tab` | `selected` | Boolean. Selects the tab at start. One tab is selected at a time. |
| `nova-tab` | `disabled` | Boolean. The tab cannot be selected and is skipped by the arrow keys. |
| `nova-tabs` | `select` event | Fires on the tab the user chose. `event.detail.value` is the tab's `value`. |

```html
<nova-tabs id="settings-tabs" aria-label="Settings sections">
  <nova-tab id="tab-general" value="general" selected>General</nova-tab>
  <nova-tab id="tab-privacy" value="privacy">Privacy</nova-tab>
  <nova-tab id="tab-update" value="update" disabled>Updates</nova-tab>
</nova-tabs>
```

```js
document.querySelector('#settings-tabs').addEventListener('select', event => {
  document.querySelector('#status').textContent = `Section: ${event.detail.value}`;
});
```

The row has the `tablist` role and each tab has the `tab` role. Arrow Left
and Arrow Right move the keyboard focus, Home and End jump to the first and
last tab, and Enter or Space selects the focused tab. Only one tab is a
Tab stop at a time.

### nova-breadcrumb and nova-crumb

A path such as `Home / Settings / Updates`. Each `nova-crumb` is one segment;
its text is the label and its `value` attribute is reported when it is
chosen.

| Element | Attribute | Behavior |
|---|---|---|
| `nova-crumb` | `current` | Boolean. Marks the page the user is on. It is not clickable and leaves the Tab order. It can be set or removed after the element connects. |
| `nova-crumb` | `disabled` | Boolean. The segment cannot be chosen. |
| `nova-breadcrumb` | `select` event | Fires when the user picks a segment. `event.detail.value` is the segment's `value`. |

```html
<nova-breadcrumb id="path" aria-label="Location">
  <nova-crumb value="home">Home</nova-crumb>
  <nova-crumb value="settings">Settings</nova-crumb>
  <nova-crumb current>Updates</nova-crumb>
</nova-breadcrumb>
```

```js
document.querySelector('#path').addEventListener('select', event => {
  document.querySelector('#status').textContent = `Open ${event.detail.value}`;
});
```

The path wraps when it is wider than its container, and a segment with a
long name wraps inside the row.

### nova-nav and nova-nav-item

The main navigation of a window. Each `nova-nav-item` is one destination.

| Element | Attribute | Behavior |
|---|---|---|
| `nova-nav-item` | `selected` | Boolean. Marks the current destination. |
| `nova-nav-item` | `disabled` | Boolean. The destination cannot be chosen. |
| `nova-nav` | `select` event | Fires when the user picks an item. `event.detail.value` is the item's `value` attribute. |

```html
<nova-nav id="menu" aria-label="Main">
  <nova-nav-item value="inbox" selected>Inbox</nova-nav-item>
  <nova-nav-item value="sent">Sent</nova-nav-item>
  <nova-nav-item value="archive">Archive</nova-nav-item>
</nova-nav>
```

```js
document.querySelector('#menu').addEventListener('select', event => {
  openFolder(event.detail.value);
});
```

### nova-list, nova-sidebar and nova-list-item

A list of rows with one selected row. `nova-list` and `nova-sidebar` are
both list boxes; `nova-sidebar` is meant for the narrow column of a windowed
app. Both take `nova-list-item` children.

| Element | Attribute or event | Behavior |
|---|---|---|
| `nova-list-item` | `value` | The value reported by `select`. Set it in markup; there is no `value` property. |
| `nova-list-item` | `selected` | Boolean. Selects the row at start. |
| `nova-list-item` | `disabled` | Boolean. The row cannot be selected and is skipped by the arrow keys. |
| `nova-list`, `nova-sidebar` | `select` event | Fires when the selection changes. `event.detail.value` is the `value` of the chosen row. |

```html
<nova-sidebar id="folders" aria-label="Folders">
  <nova-list-item value="inbox" selected>Inbox</nova-list-item>
  <nova-list-item value="drafts">Drafts</nova-list-item>
  <nova-list-item value="trash" disabled>Trash</nova-list-item>
</nova-sidebar>
```

```js
document.querySelector('#folders').addEventListener('select', event => {
  document.querySelector('#status').textContent = `Folder: ${event.detail.value}`;
});
```

The list has the `listbox` role and each row has the `option` role. Arrow
Down and Arrow Up move the keyboard focus from row to row, wrapping at the
ends; Home and End go to the first and last row; Enter or Space selects the
focused row. Choosing the row that is already selected fires no event.

Add `multi-select` to a `nova-list` or `nova-sidebar` for Ctrl or Cmd+click,
Shift+click, Shift+arrows and Ctrl or Cmd+A. Enter and Space toggle a row.
`selectedValues` holds the choice, and `select` reports it as `detail.values`.

```html
<nova-list multi-select aria-label="Files">
  <nova-list-item value="a">a.txt</nova-list-item>
  <nova-list-item value="b">b.txt</nova-list-item>
</nova-list>
```

### nova-disclosure

A section with a heading that expands and collapses.

| Attribute or event | Behavior |
|---|---|
| `heading` | The text of the toggle button. |
| `open` | Boolean. The section starts expanded. |
| `toggle` event | Fires after the user expands or collapses the section. `event.detail.open` is the new state. |

```html
<nova-disclosure id="details" heading="Advanced settings">
  <nova-field label="Port">
    <nova-text-field id="port" value="8080"></nova-text-field>
  </nova-field>
</nova-disclosure>
```

```js
const details = document.querySelector('#details');

details.addEventListener('toggle', event => {
  document.querySelector('#status').textContent = event.detail.open ? 'Expanded' : 'Collapsed';
});
```

## Overlays

### nova-sheet

A panel that opens over the page and holds the user's attention until it is
closed.

| Attribute or event | Behavior |
|---|---|
| `heading` | The title shown at the top of the panel. |
| `open` | Boolean. Shows the sheet. Set `open = false` to hide it. |
| `close` event | Fires when the user asks to close the sheet: the close button, a click on the backdrop or the Escape key. |
| `placement` | `bottom` docks the panel to the bottom edge. Centred otherwise. There is no drag-to-dismiss, except with `detents`. |
| `detents` | Space- or comma-separated heights as fractions of the sheet's height, for `placement="bottom"` only, as in `0.4 0.9`. Adds a grabber above the heading. Entries outside `0` to `1` are dropped and the rest are sorted. |
| `detent` | Which detent the sheet rests at, counting from the smallest (`0` by default). Set it to open the sheet at another height. |
| `detentchange` event | Fires when the rest height changes, by the grabber's arrow keys or a drag. `event.detail.detent` is the index and `event.detail.fraction` the height. |

```html
<nova-sheet id="share" heading="Share project" aria-label="Share project">
  <nova-text-field id="share-email" placeholder="Email address"
    aria-label="Email address"></nova-text-field>
  <nova-button id="share-send" variant="primary">Send</nova-button>
</nova-sheet>
```

```js
const sheet = document.querySelector('#share');

document.querySelector('#share-send').addEventListener('click', () => {
  sheet.open = false;
});

sheet.addEventListener('close', () => {
  sheet.open = false;
});
```

The sheet does not close itself. Handle `close` and set `open` to `false`,
as above, after saving any pending work. The panel takes the focus when it
opens, and Tab and Shift+Tab stay inside it while it is open, skipping
controls that are hidden. When the sheet closes, or is taken out of the page
while it is open, the focus returns to the element that had it before the
sheet opened. If your code has already moved the focus somewhere else, it
stays there.

Use `placement="bottom"` for a short set of choices that belongs at the bottom
edge. Opening, closing and focus work as in the centred sheet.

```html
<nova-sheet placement="bottom" heading="Export" aria-label="Export">
  <nova-button variant="primary">Save as PDF</nova-button>
</nova-sheet>
```

### nova-modal

A dialog in the center of the window. While it is open, the rest of the page
cannot be clicked or focused.

| Attribute, property or event | Behavior |
|---|---|
| `heading` | The title shown at the top of the dialog. |
| `open` | Boolean attribute and property. Shows the dialog. |
| `close` event | Fires when the user asks to close the dialog: the close button, a click on the backdrop or the Escape key. |

```html
<nova-modal id="confirm-delete" heading="Delete project?">
  <p>This cannot be undone.</p>
  <nova-button id="delete-yes" variant="danger">Delete</nova-button>
  <nova-button id="delete-no">Cancel</nova-button>
</nova-modal>
```

```js
const dialog = document.querySelector('#confirm-delete');

document.querySelector('#delete').addEventListener('click', () => {
  dialog.open = true;
});

dialog.addEventListener('close', () => {
  dialog.open = false;
});

document.querySelector('#delete-yes').addEventListener('click', () => {
  deleteProject();
  dialog.open = false;
});
```

### nova-popover

A small floating panel anchored to another element.

| Attribute or method | Behavior |
|---|---|
| `for` | The `id` of the anchor element. |
| `placement` | Where the popover appears: `top`, `bottom`, `left`, `right`, or a corner such as `bottom-start`. `bottom` by default. |
| `show()`, `hide()`, `toggle()` | Show, hide or switch the popover. |

```html
<nova-button id="help-button">Help</nova-button>
<nova-popover id="help-popover" for="help-button" placement="bottom-start">
  Press Ctrl+S to save at any time.
</nova-popover>
```

```js
const popover = document.querySelector('#help-popover');

document.querySelector('#help-button').addEventListener('click', () => {
  popover.toggle();
});
```

A click outside the popover, the Escape key or a scroll anywhere on the page
closes it. When the anchor is near an edge of the window and the popover
would not fit on its side, it opens on the opposite side.

### nova-tooltip

A short hint that appears when the pointer rests on, or the keyboard focus
reaches, another element. The text of the tooltip is its own content.

| Attribute or method | Behavior |
|---|---|
| `for` | The `id` of the element the tooltip describes. Without `for`, the tooltip describes the element right before it. |
| `placement` | `top` by default; `bottom`, `left` and `right` are also accepted. A tooltip that would not fit above or below the anchor flips to the other side. |
| `delay` | Milliseconds to wait before the tooltip appears. `0` by default. |
| `show()`, `hide()`, `toggle()` | Show, hide or switch the tooltip. |

```html
<nova-button id="save-button">Save</nova-button>
<nova-tooltip id="save-tip" for="save-button" placement="bottom" delay="300">
  Saves the project to the server
</nova-tooltip>
```

```js
const tip = document.querySelector('#save-tip');
const anchor = document.querySelector('#save-button');

anchor.addEventListener('click', () => {
  tip.hide();
});
```

The tooltip has the `tooltip` role. It closes when the pointer leaves the
anchor, the anchor loses focus or the user presses Escape. A tooltip
taken out of the page while it is shown is closed.

## Layout

Layout elements arrange their children. They have no events. Each attribute
below also exists as a property with the same name, except where a camel-case
name is given.

| Attribute | Elements | Values | Effect |
|---|---|---|---|
| `gap` | `nova-vstack`, `nova-hstack`, `nova-grid`, `nova-stack`, `nova-layout` | `tight`, `normal`, `loose`, a number of pixels or any CSS length | Space between children. |
| `padding`, `padding-inline`, `padding-block` | `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-grid`, `nova-center`, `nova-layout`, `nova-page`, `nova-scroll` | One to four values for `padding`, one or two for axis attributes; `tight`, `normal`, `loose`, a number of pixels or any CSS length | Insets around the element or along one axis. |
| `width`, `height`, `min-width`, `max-width`, `min-height`, `max-height` | `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-grid`, `nova-center`, `nova-layout`, `nova-page`, `nova-scroll` | A CSS length or supported CSS sizing keyword | Size constraints. Bare numbers are pixels. |
| `align`, `justify` | `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-grid`, `nova-center` | Any value of `align-items` and `justify-content`, such as `center`, `start`, `end` or `stretch` | Alignment of the children. |
| `min-item-size` (`minItemSize`) | `nova-vstack`, `nova-hstack`, `nova-grid` | A number of pixels or any CSS length | Smallest width of a child before the row wraps. |
| `wrap` | `nova-hstack` | `nowrap`, `reverse` or absent for `wrap` | Whether children wrap onto several rows. |
| `collapse` | `nova-hstack` | Boolean | Stacks the children vertically while the nearest layout container is 480 pixels wide or less: an ancestor with `container`, or the row itself when it also has `container`. |
| `axis` | `nova-scroll` | `vertical`, `horizontal` or absent for both axes | Limits which direction the region scrolls. |
| `centered` | `nova-page` | Boolean | Centers the page within its available width. |
| `columns` | `nova-grid` | `2` to `7` | A fixed number of equal columns. Without it the grid adds columns to fill the width. |
| `fill` | `nova-center` | Boolean | The element takes the full height of its parent. |
| `type` | `nova-layout` | `flow`, `circular` or `equal-width` | Arrangement of the children. |
| `expand` | `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-grid`, `nova-center`, `nova-layout`, `nova-page`, `nova-scroll`, `nova-spacer` | Boolean | The element grows to fill free space when it is a flex child. |
| `fixed` | `nova-vstack`, `nova-hstack` | Boolean | The element keeps the width of its content and does not shrink. |
| `container` | `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-grid`, `nova-center`, `nova-layout`, `nova-page`, `nova-scroll` | Boolean | Makes the element a size container, so `collapse` on it or on its children can react to its width. |
| `layout-priority` | Layout containers and `nova-spacer` | A positive number | Lower numbers shrink first when space is missing. |

Layout attributes apply to the element that carries them; nested layout
elements use their own attributes and defaults.

`nova-page` is a content-width wrapper; combine `max-width`, `centered` and
padding attributes to get a readable page without custom CSS. `nova-scroll`
creates a bounded scroll region. Give it a constrained parent (for example
an expanding stack) so content scrolls inside the app rather than making the
whole page taller.

### nova-vstack, nova-hstack, nova-zstack and nova-spacer

`nova-vstack` arranges its children in a column and `nova-hstack` in a row.
`nova-zstack` layers its children in one cell. `nova-spacer` is an empty
flexible element that pushes its neighbors apart.

```html
<nova-hstack id="toolbar-row" gap="normal" align="center">
  <strong>Projects</strong>
  <nova-spacer></nova-spacer>
  <nova-button id="new-project">New project</nova-button>
</nova-hstack>
<nova-vstack id="form-rows" gap="tight">
  <nova-text-field id="first-name" placeholder="First name" aria-label="First name"></nova-text-field>
  <nova-text-field id="last-name" placeholder="Last name" aria-label="Last name"></nova-text-field>
</nova-vstack>
```

```js
const row = document.querySelector('#toolbar-row');

row.gap = 'loose';
row.align = 'end';
```

### nova-grid

A responsive grid of equal cells. The number of columns follows the width
of the grid until `min-item-size` is reached; `columns` fixes the number.

```html
<nova-grid id="tiles" gap="normal" min-item-size="180px">
  <nova-card>Documents</nova-card>
  <nova-card>Pictures</nova-card>
  <nova-card>Music</nova-card>
</nova-grid>
<nova-grid id="stats" columns="3">
  <span>12 uploads</span><span>40 downloads</span><span>3 shared</span>
</nova-grid>
```

### nova-center

Centers its content on both axes.

```html
<nova-center id="start-screen" fill>
  <nova-empty-state id="welcome" heading="Welcome"
    hint="Open a project to begin."></nova-empty-state>
</nova-center>
```

### nova-page and nova-scroll

Use `nova-page` to constrain and center page content. Use `nova-scroll` for
content that scrolls independently from the rest of the screen.

```html
<body class="nova-app">
  <nova-vstack min-height="100dvh" container>
    <nova-toolbar>
      <strong>Tasks</strong>
      <nova-spacer></nova-spacer>
      <nova-button>Add task</nova-button>
    </nova-toolbar>
    <nova-hstack expand collapse>
      <nova-sidebar aria-label="Task views">
        <nova-list-item value="inbox" selected>Inbox</nova-list-item>
        <nova-list-item value="today">Today</nova-list-item>
      </nova-sidebar>
      <nova-scroll expand axis="vertical" padding="normal">
        <nova-page max-width="72rem" centered>
          <main aria-label="Tasks">
            <nova-vstack gap="loose">
              <h1 class="nova-title">Inbox</h1>
              <nova-grid min-item-size="16rem">
                <nova-card>Plan the week</nova-card>
                <nova-card>Review the design</nova-card>
              </nova-grid>
            </nova-vstack>
          </main>
        </nova-page>
      </nova-scroll>
    </nova-hstack>
  </nova-vstack>
</body>
```

This composes a complete responsive screen from kit elements and attributes;
the application does not need its own layout stylesheet. The `collapse`
attribute switches the navigation and content to a vertical arrangement
when their container is narrow.

### nova-layout

A layout with a named arrangement. `flow` places children one after another,
`circular` around a circle and `equal-width` in equal columns. The
arrangement needs the CSS Layout API; where the browser does not provide it,
`flow` and `circular` fall back to a column and `equal-width` to an
equal-column grid.

```html
<nova-layout id="dock" type="circular" gap="loose">
  <nova-button id="dock-a">A</nova-button>
  <nova-button id="dock-b">B</nova-button>
  <nova-button id="dock-c">C</nova-button>
</nova-layout>
```

```js
const dock = document.querySelector('#dock');

dock.addEventListener('click', event => {
  const button = event.target.closest('nova-button');
  if (button) document.querySelector('#status').textContent = `${button.textContent} chosen`;
});
```

### nova-split and nova-pane

A split view with two areas separated by a divider that the user can drag.

| Attribute or event | Behavior |
|---|---|
| `resizable` | Boolean. Adds a draggable divider. |
| `vertical` | Boolean. Stacks the panes instead of placing them side by side. |
| `step` | Pixels the divider moves with the arrow keys, `10` by default. |
| `min`, `max` | Smallest and largest size of the first pane. `min` is `80` by default; `max` is unbounded. |
| `resize` event | Fires after every change. `event.detail.pixels` is the new size of the first pane. |

```html
<nova-vstack height="320">
  <nova-split id="mail-split" resizable min="120" max="480">
    <nova-pane id="mail-folders">
      <nova-list id="mail-list" aria-label="Mailboxes">
        <nova-list-item value="inbox" selected>Inbox</nova-list-item>
        <nova-list-item value="sent">Sent</nova-list-item>
      </nova-list>
    </nova-pane>
    <nova-pane id="mail-message">Select a message.</nova-pane>
  </nova-split>
</nova-vstack>
```

```js
const split = document.querySelector('#mail-split');

split.addEventListener('resize', event => {
  saveSetting('sidebarWidth', event.detail.pixels);
});
```

The divider has the `separator` role and is a Tab stop. Arrow keys move it
by `step` pixels, Home makes the first pane as small as `min` allows and End
as large as `max` allows. `nova-pane` is a plain container for one area.

### nova-group and nova-row

A `nova-group` is a bordered list whose `nova-row` children are separated by
lines. A row is a flex line: whatever you put inside is laid out from left
to right. With `label` and `description` the row draws its own text column,
a label over a line of secondary text, and everything else inside it becomes
the control on the right.

| Attribute or property | Behavior |
|---|---|
| `label` | The text of the label. Setting it makes the row draw the text column; removing it takes the column away again. |
| `description` | A line of secondary text under the label. Optional; assign it at any time, for example to show a value that changes. |
| `action` | Boolean. The whole row is a button: it reacts to click, Enter and Space, and its name is the label and its description the description. Put no other controls inside an action row. |

```html
<nova-group aria-label="Network settings">
  <nova-row label="Wi-Fi" description="Connect to wireless networks">
    <nova-toggle checked></nova-toggle>
  </nova-row>
  <nova-row id="homepage-row" label="Homepage">
    <nova-text-field id="homepage" value="https://example.test"></nova-text-field>
  </nova-row>
  <nova-row label="Manage accounts" description="Add or remove users" action>
    <span>3 users</span>
  </nova-row>
</nova-group>
```

```js
const homepageRow = document.querySelector('#homepage-row');
const homepage = document.querySelector('#homepage');

homepage.addEventListener('change', () => {
  homepageRow.description = `Opens ${homepage.value}`;
});
```

The row names its control for assistive technology: a switch, a checkbox, a
segmented control or a text field inside the row is announced with the label
as its name and the description as its description, so the control needs no
`aria-label` of its own. A control that already has an `aria-label`, or
`aria-labelledby`, keeps it, and a name you give a control later wins as
well. Controls added after the row is built are named too.

The text column takes the free space of the row and never grows narrower
than the `--nova-row-text-min` token, 12rem by default. A control that would
leave it less room than that drops below the text and aligns with the end
of the row, so a label is never crushed by a wide select or field. The
column's parts carry the classes `nova-row-text`, `nova-row-label` and
`nova-row-desc`; the description also has the `nova-caption` class. Style
them when a row needs a different look, for example to show a slider's value
in the accent colour.

A row without `label` keeps only the CSS: build its content yourself, as the
group above would for a row that starts with an icon.

## Data

The data widgets show many rows without putting all of them in the page.
Give the widget a height, in a style or through a layout element, so it can
scroll.

### nova-virtual-list

A scrollable list in which every row has the same height.

| Attribute, property or method | Behavior |
|---|---|
| `row-height` | Height of a row in pixels, `36` by default. |
| `overscan` | Extra rows kept above and below the visible area, `3` by default. |
| `items` | The array of rows. |
| `renderItem` | A function that gets `(item, index)` and returns the element for that row. |
| `visibleRange` | `{ first, last }`: the indexes of the rows currently in the page. |
| `scrollToIndex(index, options)` | Scrolls so the row at `index` is visible. `options.align` is `start`, `center` or `end`. |
| `searchText` | Optional function `searchText(item, index)` returning the text the find bar matches. Set it when `renderItem` is slow or has side effects. |
| `novaFindSource` | Read-only. What the [find bar](#find-bar) searches: `count()`, `texts(index)` and `reveal(index)`. |

```html
<nova-virtual-list id="contacts" row-height="40" overscan="4"
  aria-label="Contacts" style="height: 240px"></nova-virtual-list>
```

```js
const list = document.querySelector('#contacts');

list.items = Array.from({ length: 5000 }, (_, index) => `Contact ${index + 1}`);
list.renderItem = name => {
  const row = document.createElement('div');
  row.textContent = name;
  return row;
};

document.querySelector('#jump').addEventListener('click', () => {
  list.scrollToIndex(120, { align: 'center' });
});
```

The list has the `list` role and each row has the `listitem` role. The list
is a Tab stop; Arrow Down moves down three rows, Page Down moves a full
viewport, and Home and End go to the first and last row. Rows are created
again when the data or the scroll position changes, so keep the state of a
row in your data and not in the row element.

### nova-data-table

A sortable table of rows and columns.

The [find bar](#find-bar) searches every cell value, including rows that are
not in the page, and column headers as ordinary text.

| Attribute | Behavior |
|---|---|
| `row-height` | Height of a row in pixels, `36` by default. |
| `selectable` | Boolean. Adds a checkbox column and a select-all box in the header. |
| `editable` | Boolean. Lets the user edit the cells of columns marked `editable`. |
| `resizable-columns` | Boolean. Adds a drag handle to each column header. |
| `reorderable-columns` | Boolean. Lets the user drag a column header to a new place. |

| Property or method | Behavior |
|---|---|
| `columns` | Array of `{ key, label, sortable, align, width, editable }`. `label` is required; `align` is `start`, `center` or `end` (`left` and `right` are accepted as well); `width` is a width in pixels. |
| `items` | Array of row objects; each object has one value per column `key`. |
| `sortKey`, `sortDir` | The column the table is sorted by and the direction, `asc` or `desc`. |
| `selectedRows` | Array of the indexes of the selected rows, counted in the order the table shows them. Assign it to select rows. |
| `selectable`, `editable` | The same switches as the attributes. |
| `renderCell` | Optional function `renderCell(value, { item, column, index, col })`. Return a node to show it as-is in the cell, or any other value to show it as text. Unset means plain text cells. |

| Event | `event.detail` |
|---|---|
| `sortchange` | `{ key, dir }` after the user sorts by a column. |
| `selectionchange` | `{ selectedRows, selectedItems, item }` after the selection changes. |
| `cellactivate` | `{ row, col, item }` when the user activates a cell. |
| `cellchange` | `{ index, key, value, item, previous }` after a committed edit. `item` is the row object as it was before the edit. |
| `cellcancel` | `{ index, key, item }` after the user cancels an edit with Escape. |
| `columnresize` | `{ key, width, column }` after a column is resized. |
| `columnreorder` | `{ order, from, to }` after a column is moved. |

```html
<nova-data-table id="parts" selectable editable resizable-columns
  aria-label="Parts" style="height: 280px"></nova-data-table>
```

```js
const table = document.querySelector('#parts');

table.columns = [
  { key: 'name', label: 'Part', sortable: true, editable: true },
  { key: 'stock', label: 'In stock', sortable: true, align: 'end', editable: true },
  { key: 'price', label: 'Price', align: 'end' },
];
table.items = [
  { name: 'Bolt', stock: 24, price: '0.20' },
  { name: 'Nut', stock: 50, price: '0.15' },
  { name: 'Washer', stock: 80, price: '0.10' },
];

table.addEventListener('sortchange', event => {
  document.querySelector('#status').textContent = `Sorted by ${event.detail.key} (${event.detail.dir})`;
});

table.addEventListener('cellchange', event => {
  const { key, value, item, previous } = event.detail;
  console.log(`${item.name}: ${key} changed from ${previous} to ${value}`);
});

table.addEventListener('selectionchange', event => {
  document.querySelector('#status').textContent = `${event.detail.selectedItems.length} rows selected`;
});
```

The table sorts the rows it shows by `sortKey` and `sortDir` itself;
`sortchange` reports which column the user chose. You do not need to
reassign `items` for the order to change, and assigning `items` clears the
selection. Edits are not written into your `items`; apply
`event.detail.value` to your data yourself.

`renderCell` is the hook for rich cells: badges, buttons, icons, formatted
values. The function runs for every visible cell, so keep it quick and
create a fresh node each time:

```js
const table = document.querySelector('#parts');

table.renderCell = (value, { column }) => {
  if (column.key !== 'stock') return value;
  const badge = document.createElement('nova-badge');
  badge.setAttribute('variant', Number(value) > 30 ? 'success' : 'danger');
  badge.textContent = `${value} left`;
  return badge;
};
```

The table has the `grid` role and is a Tab stop. Arrow keys move the cell
cursor, and the header of a sortable column is a button labelled
`<column label>, activate to sort`.

A cell of an `editable` column opens an editor on F2, a double-click or
a second Enter: the first Enter activates the cell and fires
`cellactivate`. Enter saves the edit and fires `cellchange` once; leaving
the editor saves it as well. Escape closes the editor without changing
the cell and fires `cellcancel` instead. In both cases the keyboard focus
returns to the table, so the arrow keys keep working.

### nova-tree

A tree of expandable nodes, such as a file list.

| Attribute, property or method | Behavior |
|---|---|
| `items` | Array of `{ id, label, children, expanded, icon }`. `children` is an array of the same shape; `expanded: false` starts a node collapsed; `icon` is a short text shown before the label, such as an emoji or a character. |
| `selectedId` | The `id` of the selected node. Assign it to select a node. |
| `selectedIds` | Array of the ids of all selected nodes. Assign it to select several at once. |
| `multi-select` | Boolean. Adds a checkbox to every row; clicking or Ctrl-clicking selects several nodes. |
| `expand(id)`, `collapse(id)`, `toggle(id)` | Change one node, including a node that started collapsed. They do not fire `expand`. |
| `draggable-tree` | Boolean. Lets the user drag a node onto another node. |

| Event | `event.detail` |
|---|---|
| `select` | `{ id, item, ids, items }` after the user selects. `id`/`item` name the primary choice; `ids`/`items` list every selected node, so one shape serves single and multi-select. |
| `expand` | `{ id, expanded }` after the user expands or collapses a node with the keyboard. |
| `nodemove` | `{ id, from, to }` before a dragged node is moved. Cancelable. Unless you cancel it, the tree then moves the node inside the array you passed as `items`. |

```html
<nova-tree id="files" multi-select draggable-tree aria-label="Files"
  style="height: 280px"></nova-tree>
```

```js
const tree = document.querySelector('#files');

tree.items = [
  { id: 'documents', label: 'Documents', icon: '📁', children: [{ id: 'notes', label: 'Notes.txt', icon: '📄' }] },
  { id: 'pictures', label: 'Pictures', expanded: false, children: [{ id: 'logo', label: 'logo.png' }] },
];

tree.addEventListener('select', event => {
  const { items } = event.detail;
  document.querySelector('#status').textContent = `Selected ${items.map(item => item.label).join(', ')}`;
});

tree.addEventListener('nodemove', event => {
  const { id, to } = event.detail;
  moveNode(id, to);
});
```

The tree has the `tree` role and each row has the `treeitem` role. Arrow
Down and Arrow Up move the keyboard focus, Arrow Right expands a node or
moves into it, Arrow Left collapses the node or moves to its parent, and
Enter or Space selects a node. Nodes are expanded when the tree first
draws, unless the item says `expanded: false`; `expand(id)` opens such a
node as well. With `multi-select`, the checkbox selects without moving
the focus and Ctrl-clicking adds to the selection.

## Desktop controls

### nova-command-bar

A toolbar that moves the commands that do not fit into a "⋯" menu, starting
from the end. Put `nova-button` children in it. Choosing a command in the menu
clicks the original button. Left and right arrows move between commands.
Where `ResizeObserver` is missing, overflow is measured only once.

```html
<nova-command-bar aria-label="Files">
  <nova-button>New folder</nova-button>
  <nova-button>Rename</nova-button>
</nova-command-bar>
```

### nova-menu-bar

A row of `nova-menu` children. Left and right arrows move between menus, and
if a menu is open the next one opens. Listen for `select` as on `nova-menu`.

```html
<nova-menu-bar aria-label="Application">
  <nova-menu label="File"><nova-menu-item value="new">New</nova-menu-item></nova-menu>
  <nova-menu label="Edit"><nova-menu-item value="copy">Copy</nova-menu-item></nova-menu>
</nova-menu-bar>
```

### nova-grid-view

A selectable grid of tiles. Each child is a tile and needs a `value`. The
tiles are read when the grid first connects; later additions are not set up.

| Attribute, property or event | Behavior |
|---|---|
| `multi-select` | Boolean. Ctrl-click, Cmd-click or Space adds or removes a tile. |
| `selectedValues` | Read-only array of the selected values. |
| `selectionchange` event | `event.detail.values`. |
| `activate` event | Double-click or Enter. `event.detail.value`. |

```html
<nova-grid-view multi-select aria-label="Folders">
  <div value="photos">Photos</div>
  <div value="music">Music</div>
</nova-grid-view>
```

### nova-toggle-button and nova-split-button

`nova-toggle-button` stays pressed until activated again. It has `pressed` and
`disabled` attributes and fires `change` with `event.detail.pressed`.

`nova-split-button` is a main button, named by `label`, beside a menu of its
`nova-menu-item` children. The main button fires `primary`; the menu fires
`select`. The attributes and items are read once.

```html
<nova-toggle-button>Bold</nova-toggle-button>
<nova-split-button label="Save">
  <nova-menu-item value="save-as">Save as</nova-menu-item>
</nova-split-button>
```

### nova-calendar-view and nova-color-picker

Both have a `value` attribute and property and fire `change` with
`event.detail.value`. The calendar takes `YYYY-MM-DD`, starts weeks on Monday
and moves between days with the arrow keys. The color picker takes `#rrggbb`.
Neither takes part in form submission.

```html
<nova-calendar-view value="2027-01-14" aria-label="Date"></nova-calendar-view>
<nova-color-picker value="#58a6ff" aria-label="Color"></nova-color-picker>
```

### Carousel, hotkey recorder, emoji picker, index scrubber, FAB and sheet detents

```html
<nova-carousel aria-label="Photos"><nova-card>One</nova-card><nova-card>Two</nova-card></nova-carousel>
<nova-hotkey-recorder value="ctrl+shift+k" aria-label="Quick search"></nova-hotkey-recorder>
<nova-emoji-picker></nova-emoji-picker>
<div id="people"><div data-index-letter="A">Ada</div></div>
<nova-index-scrubber for="people" style="height:300px"></nova-index-scrubber>
<nova-fab label="New note" extended></nova-fab>
<nova-sheet placement="bottom" detents="0.4 0.9" heading="Details"></nova-sheet>
```

- Carousel: `change` carries `detail.selected`. Swipe with touch or a trackpad, or drag with a mouse; dragging from a control on a slide does not page. Off-screen slides are inert.
- Hotkey recorder: `change` carries `detail.value`, empty when cleared. Escape cancels, Backspace clears. `+` and Space are refused, and combos the OS or browser reserves never reach the page.
- Emoji picker: `pick` carries `detail.emoji` and `detail.name`. It lists every emoji in `unicode-emoji-json` (without skin-tone variants) plus common text symbols; search matches names and shows up to 200. Very new emoji need a system font that has them. Put it in a `nova-popover` and open it with `createNovaShortcut` if you want a global key.
- Index scrubber: give it a height. Mark list items with `data-index-letter`; a letter with no item jumps to the next one. `pick` carries `detail.letter`.
- FAB: sits in the corner of its nearest positioned ancestor; `position="start"` moves it and `fixed` pins it to the viewport.
- Detents: see the `nova-sheet` table above. Drag the grabber to move between heights; it rests at the nearest detent. ArrowUp and ArrowDown on the grabber step between them, and ArrowDown below the lowest detent, or a drag that ends below half of it, dispatches `close`.

### nova-progress-ring, nova-rating and nova-pips-pager

| Element | Attributes | Event |
|---|---|---|
| `nova-progress-ring` | `value`, `max` (default `100`) | none |
| `nova-rating` | `value`, `max` (default `5`); arrow keys change it | `change`, `detail.value` |
| `nova-pips-pager` | `count`, `selected` (counted from 0) | `change`, `detail.selected` |

```html
<nova-progress-ring value="65" aria-label="Upload"></nova-progress-ring>
<nova-rating value="3" aria-label="Rating"></nova-rating>
<nova-pips-pager count="5" selected="1" aria-label="Pages"></nova-pips-pager>
```

The pips pager draws one button per page, named `Page 1`, `Page 2` and so
on, with the selected one in the tab order. The arrow keys move and
select a page and a click selects one; when `count` shrinks below the
selected page, the selection drops to the last pip.

The rating is a slider: the arrow keys step by one star and a click
picks the star under the pointer. Its `change` fires only when the value
changes, so a step past the first or the last star does nothing.

### nova-teaching-tip

A tip placed below the element that `target` (a CSS selector) names. `heading`
is its title and its content is the body. `open` shows it. The close button or
Escape inside the tip removes `open` and fires `close`.

The heading is also the tip's accessible name, unless you give the tip an
`aria-label` of its own. `heading` and `target` can change while the page
runs; the tip follows them. It also follows the target when the page or a
scrolling area moves; scrolling does not close it. While the target is
scrolled out of sight the tip is hidden, unless focus is inside the tip.

```html
<nova-button id="search">Search</nova-button>
<nova-teaching-tip target="#search" heading="Find anything" open>
  Type to search your files.
</nova-teaching-tip>
```

### Closable tabs

Add `closable` to a `nova-tab` to show a close mark; Delete on the focused tab
does the same. A cancelable `close` event fires with `event.detail.value`.
Unless you cancel it, the tab is removed. Removing your tab's content is up to
your app.

```html
<nova-tabs>
  <nova-tab value="notes" selected closable>Notes.txt</nova-tab>
  <nova-tab value="todo" closable>Todo.txt</nova-tab>
</nova-tabs>
```

## Adaptive and panel layouts

Resize-driven behavior needs `ResizeObserver`.

### nova-tile-grid

Uneven columns and rows; children take `col`, `row` (counted from 1), `col-span` and `row-span`, and changes apply at once. Attributes: `columns`, `rows` (a count or a CSS track list), `row-height`. Events: —.

```html
<nova-tile-grid columns="1fr 2fr 1fr">
  <nova-card row-span="2">Tall</nova-card>
  <nova-card col-span="2">Wide</nova-card>
  <nova-card>One</nova-card>
  <nova-card>Two</nova-card>
</nova-tile-grid>
```

### nova-adaptive

Shows children marked `show-when="wide"` or `"narrow"` by its own width. Attributes: `breakpoint` (default 640). Events: `breakpointchange`.

```html
<nova-adaptive breakpoint="500">
  <span show-when="wide">Wide view</span>
  <span show-when="narrow">Narrow view</span>
</nova-adaptive>
```

### nova-navigation-view

`nova-sidebar` plus content: full sidebar, then icon rail (`icon` on items), then slide-out drawer. Attributes: `rail-below` (860), `drawer-below` (520), `open`. Events: —.

```html
<nova-navigation-view>
  <nova-sidebar aria-label="Sections">
    <nova-list-item value="home" icon="⌂" selected>Home</nova-list-item>
    <nova-list-item value="files" icon="▤">Files</nova-list-item>
  </nova-sidebar>
  <div>Content</div>
</nova-navigation-view>
```

### nova-list-detail

List then detail. When narrow, one shows at a time; your app sets `show-detail` on selection. Attributes: `breakpoint` (640), `show-detail`. Events: `back`.

```html
<nova-list-detail>
  <nova-list aria-label="Mail">
    <nova-list-item value="a" selected>Invoice</nova-list-item>
  </nova-list>
  <div>Message body</div>
</nova-list-detail>
```

### nova-dock

Fixed header and footer with scrolling content. Give it a height. Attributes: `slot="header"` / `"footer"` on children. Events: —.

```html
<nova-dock style="height:140px">
  <strong slot="header">Header</strong>
  <p>Scrolling content</p>
  <small slot="footer">Footer</small>
</nova-dock>
```

### nova-canvas

Free positioning in pixels; `z` sets stacking order, and changes apply at once. Attributes: `x`, `y`, `z` on children. Add `solid` to a child that overlaps others to give it an opaque background. Events: —.

```html
<nova-canvas style="height:100px">
  <nova-button x="10" y="10">A</nova-button>
  <nova-button x="90" y="50">B</nova-button>
</nova-canvas>
```

### nova-viewbox

Scales its first child to fit. Attributes: —. Events: —.

```html
<nova-viewbox style="height:90px">
  <strong>Scale to fit</strong>
</nova-viewbox>
```

### nova-relative-panel

Places children by rules. `right-of`, `left-of`, `below` and `above` name a sibling `id`. `align-left`, `align-top`, `align-right`, `align-bottom`, `center-x` and `center-y` name a sibling, or mean the panel when empty. Opposite rules stretch a child; a loop of rules falls back to the panel edge. `gap` (default 8) is the space between siblings. Give the panel a height for bottom and vertical center rules. Events: —.

```html
<nova-relative-panel style="height:110px">
  <nova-button id="rp-a">First</nova-button>
  <nova-button right-of="rp-a">Right of first</nova-button>
  <nova-button below="rp-a">Below first</nova-button>
  <nova-button align-right align-bottom>Corner</nova-button>
</nova-relative-panel>
```

## CSS-only primitives

These elements are styled by the kit stylesheet and have no behavior of
their own, apart from `nova-row`, whose `label`, `description` and `action`
attributes are described under [Layout](#nova-group-and-nova-row). They
have no events and no properties.

| Element | Use |
|---|---|
| `nova-spinner` | A loading indicator. It has no text, so describe what is loading in a nearby paragraph. `size="large"` makes it bigger. |
| `nova-skeleton` | A placeholder for content that is loading. `shape="circle"` or `shape="block"`; size it with CSS. Give it `aria-hidden="true"` and set `aria-busy="true"` on the container. |
| `nova-badge` | A small count or status label. `variant="danger"` and `variant="neutral"` change its colors; `dot` shows a dot without text. |
| `nova-card` | A surface with a border and a shadow for a group of content. |
| `nova-stack` | A column of content; `gap="tight"` or `gap="loose"` sets the spacing. |
| `nova-toolbar` | A bar for a row of buttons and fields. |
| `nova-group`, `nova-row` | A group of rows separated by lines, for settings and detail lists. `<nova-row action>` is clickable across its width and with Enter or Space; listen for `click`, and put no other controls inside. `label` and `description` on a row let it draw its own text column; see [nova-group and nova-row](#nova-group-and-nova-row). |
| `nova-pane` | One area of a `nova-split`. |

```html
<nova-card>
  <nova-toolbar>
    <strong>Sync</strong>
    <nova-spacer></nova-spacer>
    <nova-badge variant="danger">3</nova-badge>
    <nova-spinner size="large"></nova-spinner>
  </nova-toolbar>
  <nova-group>
    <nova-row>Documents: synced</nova-row>
    <nova-row>Pictures: 2 pending</nova-row>
  </nova-group>
</nova-card>
```

A skeleton only draws the shape of missing content. Remove it and clear
`aria-busy` once the content arrives:

```html
<div aria-busy="true">
  <nova-skeleton shape="circle" aria-hidden="true"></nova-skeleton>
  <nova-skeleton aria-hidden="true"></nova-skeleton>
  <nova-skeleton shape="block" aria-hidden="true"></nova-skeleton>
</div>
```

Add the class `nova-app` to the root element of your page to apply the
page-wide text and spacing defaults. The classes `nova-title` and
`nova-caption` style a heading and a line of secondary text, and
`nova-input` and `nova-textarea` give a native `<input>` or `<textarea>`
the look of the kit controls:

```html
<main class="nova-app">
  <h1 class="nova-title">Settings</h1>
  <p class="nova-caption">Changes are saved immediately.</p>
  <label>Server
    <input class="nova-input" type="text" value="https://example.test">
  </label>
  <label>Notes
    <textarea class="nova-textarea">Nothing to report</textarea>
  </label>
</main>
```

Set `aria-invalid="true"` on such a native control to show it as invalid.
To give existing native buttons and inputs the kit look without changing
their markup, call `NovaUI.applyNativeControls` on their container, see
[4. Helpers](./helpers.md).

## Lifecycle and contracts

The rules every element in this page follows. They hold for the kit's own
pages, so an app can rely on them.

### Lifecycle and moving elements

- An element sets itself up once, when it is first connected to the
  page. Attributes and properties work before that; the visible parts
  (the inner input, the popup) are built at connection.
- Assigning a property or attribute takes effect on the next drawing
  step; several writes in the same turn are drawn once. There is no
  update method to call and no draw to wait for.
- Moving an element to another place in the same page is safe: the
  element tears down, keeps what it needs (a text field keeps its text,
  a rich-text editor keeps its document) and rebuilds in the new
  position. Removal from the page does the same teardown, so a discarded
  element leaves no listeners behind on `document` or `window` beyond a
  close-on-outside-click guard that checks `isConnected`.
- Child content written as markup (`<option>`s inside `nova-select`,
  `nova-menu-item`s inside `nova-menu`) is adopted when the element
  connects and stays the source of truth: children are not removed by
  elements that mirror them into their own parts.

### Data contracts

- Data that cannot be written in markup — `items`, `series`, `columns`,
  `slices` — is property-only. The element never reflects it back to an
  attribute.
- An array property that receives a non-array (`null`, a string, a
  number) is treated as an empty array, never throws.
- Your objects are never mutated. The table does not write edits into
  `items`, the tree does not write expansion back into its `items`, and
  the chart copies the numbers it is given. Event details carry the old
  value (`previous`, `item`) so your code can apply the change itself.
- A row or option renderer (`renderItem`, `renderCell`) must return an
  element; other return values are shown as text. The renderer runs for
  every visible row, so create a fresh node each time and keep the
  row's state in your data.

### Events, focus and accessibility

- Every element names its own value and state for assistive technology
  (`aria-checked`, `aria-selected`, `aria-expanded`, `aria-invalid`,
  `role`) and gives its interactive parts an accessible name, from the
  `label`, `aria-label` or text content you provide.
- Menus, listboxes and radio groups keep a roving Tab stop: one item is
  tabbable, arrows move within the group, and disabled items are
  skipped. Overlays return the focus to the element that opened them
  (`nova-menu` to its trigger; `nova-modal` and `nova-sheet` hold the
  focus while they are open and give it back when they close).
- Events bubble, so one listener on a container can serve many
  elements. Re-dispatched events (`input`, `change` on the input
  controls) have the element itself as target — you hear exactly one
  event per edit.
- A `before…` event that is cancelable (`beforechange`, `nodemove`)
  lets the app veto the change; the matching past-tense event
  (`change`, a done `nodemove`) reports what happened.

### Errors, defaults and stacking

- The elements never throw on odd input from markup or properties:
  unknown values fall back to a documented default (an unknown chart
  `type` draws a line, an unknown toolbar name is skipped, a
  non-numeric `height` is `200`). Helpers that take required arguments
  do throw a `TypeError` (`createNovaToast` without a message,
  `applyNativeControls` on `null`), as constructors would.
- Every color, radius, spacing, font, shadow and duration comes from a
  `--nova-*` token with a built-in fallback, listed in
  [2. Design tokens](./tokens.md). Override a token to restyle a part of
  the page; no value is hardcoded in an element.
- Overlays stack by how they are placed, ascending: menu popups sit in the
  page with `z-index: var(--nova-elevation-z, 40)`; `nova-fab` is at `10`;
  a sheet is a fixed overlay at `z-index: 100`, so it covers both; the
  dropdown lists of the select, date-time and combobox, tooltips and the
  toast region are fixed overlays at the browser's maximum; and popovers
  and modals use the platform's top layer
  (the `popover` attribute and the native `<dialog>`), which is above
  every z-index. An element that opens upward when there is no room below
  (menu, popover) flips without extra code.
- Animations respond to the user's preference: with
  `data-nova-motion="reduced"` on the page root, transitions and
  spinners stop, as documented in
  [2. Design tokens](./tokens.md).
