'use strict';

// The NovaUI gallery: a fixture, not a built-in app. It renders only the
// public kit surface (the <nova-*> elements, the .nova-* classes, the
// --nova-* tokens), so what it shows is exactly what any app can get, and it
// is the surface theme, flag and style changes are tuned on —
// tools/novaui-screenshots.mjs loads it with --gallery. It registers itself
// in OS.apps at run time and opens through WM.createWindow like any app;
// nothing in the shell knows about it.
//
// States the kit does not have yet are still shown, with a caption saying
// so, so that the gap is visible instead of silently missing.
(function () {
  const GALLERY_ID = 'dev.novaui.gallery';

  const THEMES = ['nova-dark', 'nova-light', 'nord', 'dracula', 'catppuccin', 'tokyo-night', 'gruvbox'];
  const STYLE_IDS = ['default', 'flat'];
  const FLAGS = [
    ['highContrast', 'High contrast'],
    ['reduceMotion', 'Reduce motion'],
    ['removeTransparency', 'Remove transparency'],
  ];

  // The gallery's own CSS is structural: every value that could vary with a
  // restyle comes from a --nova-* token. The glass surface is a token-coloured
  // backdrop behind the translucent elevated groups, which is what
  // removeTransparency has to make readable.
  const STYLESHEET = `
.nova-gallery { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.nova-gallery > nova-toolbar { flex: none; flex-wrap: wrap; }
.nova-gallery > nova-split { flex: 1; min-height: 0; }
.nova-gallery nova-pane { padding: 14px 16px 28px; }
.nova-gallery nova-sidebar { width: 176px; }
.nova-gallery .ng-controls { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.nova-gallery .ng-controls > label { display: inline-flex; align-items: center; gap: 6px; font-size: 0.86em; color: var(--nova-text-2); }
.nova-gallery .ng-controls .nova-input { width: auto; min-height: 26px; padding: 3px 8px; }
.nova-gallery .ng-controls input[type="color"].nova-input { padding: 1px 2px; width: 32px; }
/* The sheet demo box scopes the overlay to itself; an app gets the fixed,
   window-covering default. */
.nova-gallery .ng-sheet-demo { position: relative; min-height: 240px; overflow: hidden; border-radius: var(--nova-r-sm); }
/* The scoped backdrop is inset inside a rounded card; rounding it keeps the
   card's corner language instead of drawing square sheet corners. */
.nova-gallery .ng-sheet-demo nova-sheet { position: absolute; border-radius: var(--nova-r-sm); }
/* Form rows that must share a top edge: nova-row centres its children,
   which staggers labels of different heights. */
.nova-gallery .ng-fill { display: flex; align-items: flex-start; gap: var(--nova-space-7); flex-wrap: wrap; }
.nova-gallery .ng-fill > nova-field { flex: 1 1 160px; }
.nova-gallery .ng-fill nova-select select { min-width: 120px; }
.nova-gallery .ng-state { display: flex; align-items: flex-start; gap: 20px; flex-wrap: wrap; }
.nova-gallery .ng-cell { display: flex; flex-direction: column; align-items: flex-start; gap: 5px; }
.nova-gallery .ng-cell nova-progress { width: 120px; }
.nova-gallery .ng-cell .nova-textarea { width: 160px; }
.nova-gallery .ng-fill { flex: 1; }
.nova-gallery[data-nova-surface="glass"] nova-pane {
  background:
    radial-gradient(120% 90% at 15% 10%, var(--nova-accent-muted), transparent 55%),
    radial-gradient(110% 90% at 85% 85%, var(--nova-accent-muted), transparent 55%),
    var(--nova-bg);
}
`;

  function el(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
      if (value === undefined || value === null) continue;
      if (name === 'text') node.textContent = value;
      else if (name === 'class') node.className = value;
      else node.setAttribute(name, value);
    }
    node.append(...children);
    return node;
  }

  // Captions name the state and the API that produces it, so the picture and
  // the documentation cannot drift apart.
  const cell = (label, ...nodes) =>
    el('div', { class: 'ng-cell' }, ...nodes, el('span', { class: 'nova-caption', text: label }));

  const state = (...cells) => el('nova-row', {}, el('div', { class: 'ng-state' }, ...cells));

  function group(id, title, note, ...rows) {
    const head = el('nova-row', {},
      el('span', { class: 'nova-title', text: title }),
      note ? el('span', { class: 'nova-caption', text: note }) : el('nova-spacer', {}));
    return el('div', { id: `ng-${id}` }, el('nova-group', {}, head, ...rows));
  }

  function buttonsSection() {
    return group('buttons', 'Buttons', 'variant, disabled and forced states',
      state(
        cell('default', el('nova-button', { text: 'Button' })),
        cell('variant=primary', el('nova-button', { variant: 'primary', text: 'Button' })),
        cell('variant=danger', el('nova-button', { variant: 'danger', text: 'Button' })),
        cell('disabled', el('nova-button', { disabled: '', text: 'Button' })),
        cell('.nova-hover', el('nova-button', { class: 'nova-hover', text: 'Button' })),
      ),
      state(
        cell('.nova-focus', el('nova-button', { class: 'nova-focus', text: 'Button' })),
        cell('.nova-pressed', el('nova-button', { class: 'nova-pressed', text: 'Button' })),
        cell('loading, invalid — not in the kit yet', el('nova-button', { disabled: '', text: 'Button' }))));
  }

  function togglesSection() {
    return group('toggles', 'Toggles', 'click or Space flips; the change event bubbles',
      state(
        cell('off', el('nova-toggle', { 'aria-label': 'Gallery toggle off' })),
        cell('on', el('nova-toggle', { checked: '', 'aria-label': 'Gallery toggle on' })),
        cell('disabled', el('nova-toggle', { disabled: '', 'aria-label': 'Gallery toggle disabled' })),
        cell('on and disabled', el('nova-toggle', { checked: '', disabled: '', 'aria-label': 'Gallery toggle on and disabled' })),
        cell('.nova-focus', el('nova-toggle', { class: 'nova-focus', 'aria-label': 'Gallery toggle forced focus' }))));
  }

  function checkboxesSection() {
    return group('checkboxes', 'Checkboxes', 'click or Space flips; the change event bubbles',
      state(
        cell('unchecked', el('nova-checkbox', { text: 'Skip verify' })),
        cell('checked', el('nova-checkbox', { checked: '', text: 'Skip verify' })),
        cell('disabled', el('nova-checkbox', { disabled: '', text: 'Skip verify' })),
        cell('checked and disabled', el('nova-checkbox', { checked: '', disabled: '', text: 'Skip verify' })),
        cell('.nova-focus', el('nova-checkbox', { class: 'nova-focus', text: 'Skip verify' }))),
      state(cell('forced hover', el('nova-checkbox', { class: 'nova-hover', text: 'Skip verify' }))));
  }

  function badgesSection() {
    return group('badges', 'Badges', 'counts and states next to list rows',
      state(
        cell('accent', el('nova-badge', { text: '3' })),
        cell('variant=danger', el('nova-badge', { variant: 'danger', text: '12' })),
        cell('variant=neutral', el('nova-badge', { variant: 'neutral', text: 'new' })),
        cell('dot', el('nova-badge', { dot: '', text: 'x' }))));
  }

  function textFieldsSection() {
    return group('text-fields', 'Text fields', 'input events bubble from the host, never twice',
      state(
        cell('empty', el('nova-text-field', { placeholder: 'Display name', 'aria-label': 'Display name' })),
        cell('with value', el('nova-text-field', { value: 'Zoe', 'aria-label': 'Named field' })),
        cell('type=search', el('nova-text-field', { type: 'search', placeholder: 'Search shortcuts...', 'aria-label': 'Search shortcuts' })),
        cell('type=password', el('nova-text-field', { type: 'password', value: '1234', 'aria-label': 'PIN field' }))),
      state(
        cell('disabled', el('nova-text-field', { disabled: '', placeholder: 'Disabled', 'aria-label': 'Disabled name' })),
        cell('invalid', el('nova-text-field', { invalid: '', value: 'not an email', 'aria-label': 'Invalid name' })),
        cell('.nova-focus', el('nova-text-field', { class: 'nova-focus', 'aria-label': 'Focused name' })),
        cell('forced hover', el('nova-text-field', { class: 'nova-hover', 'aria-label': 'Hovered name' }))));
  }

  function selectsSection() {
    return group('selects', 'Select', 'options are adopted into a native select; change bubbles',
      state(
        cell('default', el('nova-select', { 'aria-label': 'Store check interval' },
          el('option', { value: '15', text: '15 minutes' }),
          el('option', { value: '60', text: '1 hour' }),
          el('option', { value: '1440', text: '24 hours' }))),
        cell('value preselected', el('nova-select', { value: '60', 'aria-label': 'Preselected interval' },
          el('option', { value: '15', text: '15 minutes' }),
          el('option', { value: '60', text: '1 hour' }),
          el('option', { value: '1440', text: '24 hours' }))),
        cell('disabled', el('nova-select', { disabled: '', 'aria-label': 'Disabled interval' },
          el('option', { value: '60', text: '1 hour' }))),
        cell('.nova-focus', el('nova-select', { class: 'nova-focus', 'aria-label': 'Focused interval' },
          el('option', { value: '60', text: '1 hour' })))));
  }

  function steppersSection() {
    return group('steppers', 'Stepper', 'the field’s own arrow keys step too; change bubbles',
      state(
        cell('default', el('nova-stepper', { value: '2', min: '1', max: '32', step: '0.5', 'aria-label': 'Quota' })),
        cell('empty, min=1', el('nova-stepper', { min: '1', max: '32', step: '0.5', 'aria-label': 'Empty quota' })),
        cell('invalid', el('nova-stepper', { invalid: '', value: '40', min: '1', max: '32', 'aria-label': 'Over quota' })),
        cell('disabled', el('nova-stepper', { disabled: '', value: '2', 'aria-label': 'Disabled quota' })),
        cell('.nova-focus', el('nova-stepper', { class: 'nova-focus', value: '2', 'aria-label': 'Focused quota' }))));
  }

  function fieldsSection() {
    return group('fields', 'Fields', 'the label wraps the control, so clicks focus it',
      el('div', { class: 'ng-fill' },
        el('nova-field', { label: 'Display name' },
          el('nova-text-field', { placeholder: 'Zoe', 'aria-label': 'Field display name' })),
        el('nova-field', { label: 'Default quota' },
          el('nova-stepper', { min: '1', max: '32', step: '0.5', 'aria-label': 'Field quota' })),
        el('nova-field', { label: 'Role' },
          el('nova-select', { 'aria-label': 'Field role' },
            el('option', { value: 'standard', text: 'Standard' }),
            el('option', { value: 'admin', text: 'Admin' }))),
        el('nova-field', { label: 'Disabled field' },
          el('nova-text-field', { disabled: '', 'aria-label': 'Field disabled' }))));
  }

  function slidersSection() {
    return group('sliders', 'Slider', 'native range inside; input fires while dragging',
      state(
        cell('default', el('nova-slider', { value: '60', min: '0', max: '100', 'aria-label': 'Zoom level' })),
        cell('stepped', el('nova-slider', { value: '0.5', min: '0', max: '1', step: '0.02', 'aria-label': 'Volume' })),
        cell('at minimum', el('nova-slider', { value: '0', min: '0', max: '100', 'aria-label': 'Minimum zoom' })),
        cell('at maximum', el('nova-slider', { value: '100', min: '0', max: '100', 'aria-label': 'Maximum zoom' }))),
      state(
        cell('disabled', el('nova-slider', { disabled: '', value: '40', min: '0', max: '100', 'aria-label': 'Disabled zoom' })),
        cell('.nova-focus', el('nova-slider', { class: 'nova-focus', value: '60', min: '0', max: '100', 'aria-label': 'Focused zoom' }))));
  }

  function spinnersSection() {
    return group('spinners', 'Spinner', 'decorative; the loading text carries the meaning',
      state(
        cell('default', el('nova-spinner', { 'aria-label': 'Loading' })),
        cell('size="large"', el('nova-spinner', { size: 'large', 'aria-label': 'Loading' })),
        cell('with loading text', el('div', { style: 'display:inline-flex;align-items:center;gap:var(--nova-space-4);' },
          el('nova-spinner', { 'aria-label': 'Loading' }),
          el('span', { class: 'nova-caption', text: 'Loading the catalog…' })))));
  }

  function emptyStatesSection() {
    return group('empty-states', 'Empty state', 'heading and hint are attributes; children are actions',
      el('div', { class: 'ng-fill' },
        el('nova-empty-state', { heading: 'No results', hint: 'Try a different search term.' },
          el('nova-button', { text: 'Clear search' })),
        el('nova-empty-state', { heading: 'Nothing installed yet', hint: 'Packages you install appear here.' })));
  }

  function bannersSection() {
    return group('banners', 'Banner', 'variants from the token palette; dismiss bubbles',
      state(
        cell('info (default)', el('nova-banner', { text: 'A new version is available.' })),
        cell('variant="success"', el('nova-banner', { variant: 'success', text: 'Account created.' })),
        cell('variant="warning"', el('nova-banner', { variant: 'warning', dismissible: '', text: 'Storage is almost full.' })),
        cell('variant="danger"', el('nova-banner', { variant: 'danger', text: 'Sign-in failed.' }))));
  }

  function avatarsSection() {
    return group('avatars', 'Avatar', 'initials as text; sizes are presets',
      state(
        cell('default', el('nova-avatar', { 'aria-label': 'Zoe Kass', text: 'ZK' })),
        cell('size="small"', el('nova-avatar', { size: 'small', 'aria-label': 'Sam', text: 'S' })),
        cell('size="large"', el('nova-avatar', { size: 'large', 'aria-label': 'Ada Lovelace', text: 'AL' })),
        cell('long initials', el('nova-avatar', { 'aria-label': 'Kim', text: 'KIM' }))));
  }

  function breadcrumbsSection() {
    return group('breadcrumbs', 'Breadcrumb', 'separators are CSS; current is plain text',
      state(
        cell('current path', el('nova-breadcrumb', { 'aria-label': 'Current folder' },
          el('nova-crumb', { value: '/home', text: 'Home' }),
          el('nova-crumb', { value: '/home/z', text: 'z' }),
          el('nova-crumb', { value: '/home/z/Documents', text: 'Documents', current: '' }))),
        cell('disabled mid-segment', el('nova-breadcrumb', { 'aria-label': 'All segments muted' },
          el('nova-crumb', { value: 'alpha', text: 'Alpha' }),
          el('nova-crumb', { value: 'bravo', text: 'Bravo', disabled: '' }),
          el('nova-crumb', { value: 'charlie', text: 'Charlie', current: '' })))));
  }

  function cardsSection() {
    return group('cards', 'Card', 'a static elevated panel; apps fill it',
      el('nova-row', {},
        el('nova-card', {},
          el('div', { class: 'nova-title', text: 'Calc Vertex' }),
          el('div', { class: 'nova-caption', text: 'The calculator fixture app, packaged for the store.' }),
          el('div', { style: 'display:flex;gap:var(--nova-space-4);margin-top:var(--nova-space-6);' },
            el('nova-button', { text: 'Install' }),
            el('nova-button', { variant: 'danger', text: 'Remove' }))),
        el('nova-card', {},
          el('div', { class: 'nova-title', text: 'Plain card' }),
          el('div', { class: 'nova-caption', text: 'No actions, no hover — just the panel.' }))));
  }

  function sheetsSection() {
    return group('sheets', 'Sheet', 'Escape, backdrop and the close button all dispatch close',
      el('div', { class: 'ng-sheet-demo' },
        el('nova-sheet', { open: '', heading: 'Open file' },
          el('div', { class: 'nova-caption', text: 'The grid, the type row and the actions go here.' }),
          el('div', { style: 'display:flex;gap:var(--nova-space-4);justify-content:flex-end;' },
            el('nova-button', { text: 'Cancel' }),
            el('nova-button', { text: 'Open' }))),
        el('nova-sheet', { heading: 'Closed by default' },
          el('div', { class: 'nova-caption', text: 'Nothing renders until open is set.' }))),
      state(cell('Shown scoped here; in an app it covers its window.')));
  }

  function navsSection() {
    return group('navs', 'Nav', 'experimental: a horizontal navigation landmark',
      state(
        cell('default', el('nova-nav', { 'aria-label': 'Primary' },
          el('nova-nav-item', { value: 'home', text: 'Home' }),
          el('nova-nav-item', { value: 'library', text: 'Library', selected: '' }),
          el('nova-nav-item', { value: 'store', text: 'Store' }),
          el('nova-nav-item', { value: 'admin', text: 'Admin', disabled: '' }))),
        cell('.nova-focus', el('nova-nav', { 'aria-label': 'Focused' },
          el('nova-nav-item', { value: 'one', text: 'One', selected: '' }),
          el('nova-nav-item', { value: 'two', text: 'Two', class: 'nova-focus' }))),
        cell('.nova-hover', el('nova-nav', { 'aria-label': 'Hovered' },
          el('nova-nav-item', { value: 'one', text: 'One', selected: '' }),
          el('nova-nav-item', { value: 'two', text: 'Two', class: 'nova-hover' })))));
  }

  function modalsSection() {
    // The demo: the trigger opens a real modal — showModal puts the panel
    // in the top layer, traps focus and restores it on close; the app-side
    // contract (clear `open` on `close`) is wired exactly as documented.
    const trigger = el('nova-button', { text: 'Open modal' });
    const modal = el('nova-modal', { heading: 'Confirm' },
      el('div', { class: 'nova-caption', text: 'A native dialog under the hood: focus is trapped and restored.' }),
      el('div', { style: 'display:flex;gap:var(--nova-space-4);justify-content:flex-end;' },
        el('nova-button', { text: 'Cancel' }),
        el('nova-button', { text: 'Confirm' })));
    trigger.addEventListener('click', () => modal.setAttribute('open', ''));
    modal.addEventListener('close', () => modal.removeAttribute('open'));
    return group('modals', 'Modal', 'experimental: native dialog under the sheet contract',
      state(cell('interactive', trigger, modal)),
      state(el('div', { class: 'nova-caption', text: 'Opening puts the panel in the top layer with a backdrop; Escape and the backdrop dispatch close.' })));
  }

  function popoversSection() {
    // Pure markup: the element self-wires — `for` names the anchor, which
    // gets the anchor-name; the panel gets the matching position-anchor and
    // placement. The trigger toggles through the element's API.
    const anchor = el('nova-button', { id: 'ng-popover-anchor', text: 'Anchor button' });
    const panel = el('div', {},
      el('div', { class: 'nova-title', text: 'Anchored popover' }),
      el('div', { class: 'nova-caption', text: 'Light dismiss: Escape or an outside click closes it.' }));
    const popover = el('nova-popover', { for: 'ng-popover-anchor', placement: 'bottom' }, panel);
    anchor.addEventListener('click', () => popover.toggle());
    return group('popovers', 'Popover', 'experimental: native popover with anchor positioning',
      state(cell('anchor + panel', anchor, popover)),
      state(el('div', { class: 'nova-caption', text: 'The panel opens in the top layer, anchored below the button.' })));
  }

  function tabsSection() {
    return group('tabs', 'Tabs', 'roving tabindex, arrow keys; the app renders the panels',
      state(
        cell('default', el('nova-tabs', { 'aria-label': 'Views' },
          el('nova-tab', { value: 'open', text: 'Open tabs' }),
          el('nova-tab', { value: 'saved', text: 'Saved', selected: '' }),
          el('nova-tab', { value: 'history', text: 'History' }),
          el('nova-tab', { value: 'synced', text: 'Synced', disabled: '' }))),
        cell('.nova-focus', el('nova-tabs', { 'aria-label': 'Focused views' },
          el('nova-tab', { value: 'one', text: 'One', selected: '' }),
          el('nova-tab', { value: 'two', text: 'Two', class: 'nova-focus' }))),
        cell('.nova-hover', el('nova-tabs', { 'aria-label': 'Hovered views' },
          el('nova-tab', { value: 'one', text: 'One', selected: '' }),
          el('nova-tab', { value: 'two', text: 'Two', class: 'nova-hover' })))));
  }

  function disclosuresSection() {
    return group('disclosures', 'Disclosure', 'the header row toggles the body; aria-expanded follows',
      state(
        cell('open', el('nova-disclosure', { heading: 'App permissions', open: '' },
          el('div', { class: 'nova-caption', text: 'Camera, microphone and storage rows go here.' }),
          el('nova-toggle', { checked: '', 'aria-label': 'Camera' }))),
        cell('collapsed', el('nova-disclosure', { heading: 'Collapsed by default' },
          el('div', { class: 'nova-caption', text: 'Hidden until the header is activated.' })))));
  }

  function listsSection() {
    return group('lists', 'Lists and sidebar', 'single select, roving tabindex, arrow keys',
      state(
        cell('nova-list', el('nova-list', {},
          el('nova-list-item', { text: 'Inbox' }),
          el('nova-list-item', { selected: '', text: 'Today' }),
          el('nova-list-item', { text: 'Snoozed' }),
          el('nova-list-item', { disabled: '', text: 'Archive' }),
          el('nova-list-item', { class: 'nova-hover', text: 'Forced hover' }),
          el('nova-list-item', { class: 'nova-focus', text: 'Forced focus' }))),
        cell('nova-sidebar', el('nova-sidebar', {},
          el('nova-list-item', { text: 'Library' }),
          el('nova-list-item', { selected: '', text: 'Media' }),
          el('nova-list-item', { text: 'Devices' })))));
  }

  function segmentedSection() {
    return group('segmented', 'Segmented control', 'radiogroup; value follows the selected segment',
      state(
        cell('selected and disabled', el('nova-segmented', {},
          el('nova-segment', { value: 'day', text: 'Day' }),
          el('nova-segment', { value: 'week', selected: '', text: 'Week' }),
          el('nova-segment', { value: 'month', text: 'Month' }),
          el('nova-segment', { value: 'year', disabled: '', text: 'Year' }))),
        cell('forced states', el('nova-segmented', {},
          el('nova-segment', { value: 'hover', class: 'nova-hover', text: 'Hover' }),
          el('nova-segment', { value: 'focus', class: 'nova-focus', text: 'Focus' }),
          el('nova-segment', { value: 'pressed', class: 'nova-pressed', text: 'Pressed' })))));
  }

  function progressSection() {
    return group('progress', 'Progress', 'indeterminate doubles as loading; values clamp to 0-100%',
      state(
        cell('value=40', el('nova-progress', { value: '40' })),
        cell('value=80', el('nova-progress', { value: '80' })),
        cell('no value (loading)', el('nova-progress', {})),
        cell('value=120 clamps', el('nova-progress', { value: '120' }))));
  }

  function inputsSection() {
    return group('inputs', 'Text inputs', 'invalid styling comes with the text-field component',
      state(
        cell('empty', el('input', { class: 'nova-input', type: 'text', placeholder: 'Text field', 'aria-label': 'Gallery empty input' })),
        cell('disabled', el('input', { class: 'nova-input', type: 'text', value: 'Disabled', disabled: '', 'aria-label': 'Gallery disabled input' })),
        cell('.nova-focus', el('input', { class: 'nova-input nova-focus', type: 'text', placeholder: 'Forced focus', 'aria-label': 'Gallery forced focus input' })),
        cell('aria-invalid', el('input', { class: 'nova-input', type: 'text', value: 'not an email', 'aria-invalid': 'true', 'aria-label': 'Gallery invalid input' }))),
      state(
        cell('nova-textarea', el('textarea', { class: 'nova-textarea', placeholder: 'Longer text', 'aria-label': 'Gallery textarea' }))));
  }

  function layoutSection() {
    return group('layout', 'Layout pieces', 'the gallery window itself is nova-split + nova-toolbar',
      el('nova-row', {},
        el('nova-toolbar', { style: 'flex:1' },
          el('nova-button', { text: 'Back' }),
          el('nova-spacer', {}),
          el('nova-button', { variant: 'primary', text: 'Done' }))),
      state(cell('nova-row + nova-spacer above')),
      state(
        cell('nova-stack', el('nova-stack', { style: 'width: 150px' },
          el('nova-button', { text: 'One' }),
          el('nova-button', { text: 'Two' }),
          el('nova-button', { text: 'Three' }))),
        cell('gap="tight"', el('nova-stack', { gap: 'tight', style: 'width: 150px' },
          el('nova-button', { text: 'One' }),
          el('nova-button', { text: 'Two' }),
          el('nova-button', { text: 'Three' }))),
        cell('gap="loose"', el('nova-stack', { gap: 'loose', style: 'width: 150px' },
          el('nova-button', { text: 'One' }),
          el('nova-button', { text: 'Two' }),
          el('nova-button', { text: 'Three' })))),
      state(
        cell('nova-grid auto-fit', el('nova-grid', { style: 'width: 168px' },
          el('nova-card', { text: 'A1' }), el('nova-card', { text: 'A2' }), el('nova-card', { text: 'A3' }))),
        cell('columns="3"', el('nova-grid', { columns: '3', style: 'width: 330px' },
          el('nova-card', { text: 'B1' }), el('nova-card', { text: 'B2' }), el('nova-card', { text: 'B3' }),
          el('nova-card', { text: 'B4' }), el('nova-card', { text: 'B5' }), el('nova-card', { text: 'B6' }))),
        cell('columns="4" gap="tight"', el('nova-grid', { columns: '4', gap: 'tight', style: 'width: 330px' },
          el('nova-button', { text: '7' }), el('nova-button', { text: '8' }),
          el('nova-button', { text: '9' }), el('nova-button', { text: '÷' })))));
  }
  // The appearance controls write through the OS settings service, the same
  // path the shell's own preferences UI takes, so a gallery switch exercises
  // applyTheme and the appearance bridge for real. A failed write reverts the
  // control instead of leaving it claiming a state the shell did not take.
  function wireSetting(control, apply, previous) {
    control.addEventListener('change', () => {
      try {
        apply(control);
        previous.value = control.value;
      } catch {
        if (control.type === 'checkbox' || control.tagName === 'NOVA-TOGGLE') control.checked = previous.value;
        else control.value = previous.value;
      }
    });
  }

  function controlState(value) { return { value }; }

  function buildToolbar() {
    const settings = window.OS?.settings;
    const read = key => (settings && typeof settings.get === 'function' ? settings.get(key) : undefined);

    const themeSelect = el('select', { class: 'nova-input', 'aria-label': 'Theme' },
      ...THEMES.map(theme => el('option', { value: theme, text: theme })));
    themeSelect.value = THEMES.includes(read('theme')) ? read('theme') : 'nova-dark';
    wireSetting(themeSelect, control => settings.set('theme', control.value), controlState(themeSelect.value));

    const styleSelect = el('select', { class: 'nova-input', 'aria-label': 'data-nova-style' },
      ...STYLE_IDS.map(style => el('option', { value: style, text: style })));
    styleSelect.value = read('novaStyle') === 'flat' ? 'flat' : 'default';
    if (styleSelect.value === 'flat') document.documentElement.dataset.novaStyle = 'flat';
    wireSetting(styleSelect, control => {
      // The setting is the real path — the shell and guests see it through
      // the appearance bridge — and the fixture mirrors it on the host root
      // until the shell consumes the style itself.
      settings.set('novaStyle', control.value);
      if (control.value === 'flat') document.documentElement.dataset.novaStyle = 'flat';
      else delete document.documentElement.dataset.novaStyle;
    }, controlState(styleSelect.value));

    const accentInput = el('input', { class: 'nova-input', type: 'color', 'aria-label': 'Accent colour' });
    accentInput.value = typeof read('accentColor') === 'string' && read('accentColor').startsWith('#') ? read('accentColor') : '#58a6ff';
    wireSetting(accentInput, control => settings.set('accentColor', control.value), controlState(accentInput.value));

    const surface = el('nova-segmented', { 'aria-label': 'Surface' },
      el('nova-segment', { value: 'solid', selected: '', text: 'Solid' }),
      el('nova-segment', { value: 'glass', text: 'Glass' }));
    surface.dataset.role = 'surface';

    // Follow changes made outside the gallery (the render tool, the shell):
    // the selects show the live setting instead of the build-time value.
    const followExternal = change => {
      if (!change?.key || typeof settings?.get !== 'function') return;
      if (change.key === 'theme') {
        const theme = settings.get('theme');
        if (THEMES.includes(theme)) themeSelect.value = theme;
      }
      if (change.key === 'novaStyle') {
        const style = settings.get('novaStyle') === 'flat' ? 'flat' : 'default';
        styleSelect.value = style;
        if (style === 'flat') document.documentElement.dataset.novaStyle = 'flat';
        else delete document.documentElement.dataset.novaStyle;
      }
    };
    if (typeof window.OS?.events?.on === 'function') window.OS.events.on('settings:changed', followExternal);

    const node = el('nova-toolbar', {},
      el('span', { class: 'nova-title', text: 'NovaUI gallery' }),
      el('nova-spacer', {}),
      el('div', { class: 'ng-controls' },
        el('label', {}, 'Theme', themeSelect),
        el('label', {}, 'Style', styleSelect),
        el('label', {}, 'Accent', accentInput),
        surface));
    return {
      node,
      dispose: () => window.OS?.events?.off?.('settings:changed', followExternal),
    };
  }

  function init(content, windowState) {
    let styleNode = document.head.querySelector('style[data-novaui-gallery]');
    if (!styleNode) {
      styleNode = el('style', {});
      styleNode.dataset.novauiGallery = '';
      styleNode.textContent = STYLESHEET;
      document.head.append(styleNode);
    }
    // The parameter is windowState, not state: the sections builder above is
    // also called state, and the shadow broke every init call.
    windowState?.cleanups?.push(() => styleNode.remove());

    const pane = el('nova-pane', {});
    const sections = [];
    const flagGroup = group('flags', 'Appearance flags', 'written to the OS settings service');
    const flagState = el('div', { class: 'ng-state' });
    for (const [key, label] of FLAGS) {
      const toggle = el('nova-toggle', { 'aria-label': label });
      const settings = window.OS?.settings;
      toggle.checked = Boolean(settings?.get?.(key));
      const before = controlState(toggle.checked);
      toggle.addEventListener('change', () => {
        try {
          settings?.set?.(key, toggle.checked);
          before.value = toggle.checked;
        } catch {
          toggle.checked = before.value;
        }
      });
      flagState.append(cell(label, toggle));
    }
    flagGroup.querySelector('nova-group').append(state(flagState));

    const toolbar = buildToolbar();
    const surface = toolbar.node.querySelector('[data-role="surface"]');
    surface.addEventListener('change', () => {
      pane.dataset.novaSurface = surface.value === 'glass' ? 'glass' : 'solid';
    });

    for (const section of [flagGroup, buttonsSection(), togglesSection(), checkboxesSection(),
      textFieldsSection(), selectsSection(), steppersSection(), slidersSection(), fieldsSection(),
      listsSection(), segmentedSection(), progressSection(), spinnersSection(), badgesSection(),
      avatarsSection(), bannersSection(), emptyStatesSection(), sheetsSection(), tabsSection(),
      disclosuresSection(), navsSection(), modalsSection(), popoversSection(), breadcrumbsSection(),
      cardsSection(), inputsSection(), layoutSection()]) {
      pane.append(section);
      sections.push(section);
    }

    const sidebar = el('nova-sidebar', {}, ...sections.map(section => {
      const item = el('nova-list-item', { text: section.querySelector('.nova-title').textContent });
      item.addEventListener('click', () => {
        sidebar.querySelectorAll('nova-list-item[selected]').forEach(node => node.removeAttribute('selected'));
        item.setAttribute('selected', '');
        section.scrollIntoView({ block: 'start' });
      });
      return item;
    }));
    // The section nav is a real navigation list: it starts on the first
    // section and follows the clicks, so the selected treatment is visible
    // instead of only documented.
    sidebar.querySelector('nova-list-item')?.setAttribute('selected', '');

    content.classList.add('nova-app', 'nova-gallery');
    content.append(toolbar.node, el('nova-split', {}, sidebar, pane));
    windowState?.cleanups?.push(toolbar.dispose);
  }

  function entry() {
    return {
      id: GALLERY_ID,
      name: 'NovaUI Gallery',
      // 'sliders' resolves to assets/adjust.svg, which does not exist in the
      // tree; 'layers' maps to an asset that does.
      icon: 'layers',
      description: 'Fixture showing every NovaUI component and state on the public kit surface.',
      defaultSize: [880, 620],
      minSize: [540, 400],
      __novauiGallery: true,
      init,
    };
  }

  function open() {
    if (!window.OS?.apps) throw new Error('OS.apps is unavailable; the gallery needs the shell');
    const registered = window.OS.apps[GALLERY_ID];
    if (!registered || registered.__novauiGallery !== true) window.OS.apps[GALLERY_ID] = entry();
    return window.WM.createWindow(GALLERY_ID);
  }

  window.NovaUIGallery = { id: GALLERY_ID, open, entry };
})();
