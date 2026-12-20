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
  const TOKEN_COLORS = [
    ['--nova-bg', 'surface'], ['--nova-bg-elevated', 'surface'],
    ['--nova-bg-sunken', 'surface'], ['--nova-bg-hover', 'surface'],
    ['--nova-accent', 'accent'], ['--nova-accent-hover', 'accent'],
    ['--nova-accent-muted', 'surface'], ['--nova-on-accent', 'on-accent'],
    ['--nova-text', 'text'], ['--nova-text-2', 'text'],
    ['--nova-text-muted', 'text'], ['--nova-danger', 'accent'],
    ['--nova-success', 'accent'], ['--nova-warning', 'accent'],
    ['--nova-border-subtle', 'border'], ['--nova-border', 'border'],
    ['--nova-border-strong', 'border'],
  ];
  const ICON_NAMES = [
    'Activity', 'Check', 'ChevronDown', 'FileText', 'Folder',
    'Heart', 'Home', 'Search', 'Settings', 'Wifi',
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
.nova-gallery .ng-box { border: 1px solid var(--nova-border-subtle); border-radius: var(--nova-r-sm); padding: var(--nova-space-4); }
.nova-gallery .ng-native-controls { display: flex; align-items: center; flex-wrap: wrap; gap: var(--nova-space-3); }
.nova-gallery .ng-token-box { display: flex; flex-direction: column; align-items: flex-start; gap: var(--nova-space-4); }
.nova-gallery .ng-token-sample {
  display: grid;
  width: 100%;
  min-height: 42px;
  place-items: center;
  border: 1px solid var(--nova-border-subtle);
  border-radius: var(--nova-r-control);
}
.nova-gallery .ng-token-sample[data-kind="surface"],
.nova-gallery .ng-token-sample[data-kind="accent"] { background: var(--ng-token-color); color: var(--nova-text); }
.nova-gallery .ng-token-sample[data-kind="accent"] { color: var(--nova-on-accent); }
.nova-gallery .ng-token-sample[data-kind="on-accent"] { background: var(--nova-accent); color: var(--ng-token-color); }
.nova-gallery .ng-token-sample[data-kind="text"] { background: var(--nova-bg-elevated); color: var(--ng-token-color); }
.nova-gallery .ng-token-sample[data-kind="border"] { background: var(--nova-bg-elevated); border-color: var(--ng-token-color); }
.nova-gallery .ng-token-state .ng-state,
.nova-gallery .ng-icon-state .ng-state { width: 100%; }
.nova-gallery .ng-token-grid { width: 100%; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); }
.nova-gallery .ng-token-geometry { display: flex; align-items: center; gap: var(--nova-space-4); flex-wrap: wrap; }
.nova-gallery .ng-space-sample { display: flex; flex-direction: column; align-items: flex-start; gap: var(--nova-space-2); }
.nova-gallery .ng-space-track { display: flex; align-items: center; width: 40px; height: 18px; }
.nova-gallery .ng-space-bar { height: 100%; background: var(--nova-accent); border-radius: var(--nova-r-control); }
.nova-gallery .ng-token-shape { width: 58px; height: 38px; background: var(--nova-bg-elevated); border: 1px solid var(--nova-border); }
.nova-gallery .ng-token-type { display: flex; flex-direction: column; gap: var(--nova-space-3); }
.nova-gallery .ng-icon-grid { width: 100%; grid-template-columns: repeat(auto-fit, minmax(min(112px, 100%), 1fr)); }
.nova-gallery .ng-icon-swatch { display: flex; align-items: center; gap: var(--nova-space-3); padding: var(--nova-space-3); color: var(--nova-text); }
.nova-gallery .ng-icon-swatch svg { flex: none; color: var(--nova-accent); }
.nova-gallery .ng-variable-list-host { width: 320px; max-width: 100%; height: 220px; overflow: hidden; border: 1px solid var(--nova-border-subtle); border-radius: var(--nova-r-sm); }
.nova-gallery .ng-variable-row { display: flex; flex-direction: column; align-items: flex-start; gap: var(--nova-space-2); padding: var(--nova-space-4) var(--nova-space-5); border-bottom: 1px solid var(--nova-border-subtle); white-space: normal; }
.nova-gallery .ng-variable-message { color: var(--nova-text-2); line-height: var(--nova-line-height); white-space: normal; }
.nova-gallery .ng-tile { background: var(--nova-bg-sunken); border: 1px solid var(--nova-border-subtle); border-radius: var(--nova-r-control); padding: 4px 10px; font-size: 0.86em; color: var(--nova-text); }
.nova-gallery .ng-drag { display: flex; flex-direction: column; gap: var(--nova-space-3); width: 180px; }
.nova-gallery .ng-drag > .ng-tile {
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  transition: transform var(--nova-t-fast), opacity var(--nova-t-fast), box-shadow var(--nova-t-fast);
}
.nova-gallery .ng-drag > .ng-tile:focus-visible {
  outline: var(--nova-focus-ring-width) solid var(--nova-focus-ring-color);
  outline-offset: var(--nova-focus-ring-offset);
}
.nova-gallery .ng-drag > .ng-tile.nova-dragging {
  position: relative;
  z-index: 1;
  cursor: grabbing;
  opacity: 0.7;
  transition: none;
  transform-origin: top center;
  transform: translateY(var(--nova-drag-offset-y, 0px)) scale(1.03);
  box-shadow: var(--nova-elevation-2);
}
.nova-gallery nova-virtual-list { height: 168px; width: 220px; }
.nova-gallery nova-data-table { height: 200px; width: 340px; }
.nova-gallery nova-data-table nova-virtual-list { width: 100%; }
.nova-gallery nova-tree { width: 220px; }
.nova-gallery nova-radio-group { width: 260px; }
.nova-gallery nova-file-drop { width: 280px; }
.nova-gallery #ng-filedrop .ng-cell { align-items: stretch; }
.nova-gallery .ng-tall { height: 120px; width: 160px; }
/* Interactive demos: comboboxes keep their popup width honest, the split
   demo bounds the drag area, and the palette opens from its own trigger. */
.nova-gallery .ng-combobox-row { display: flex; align-items: flex-start; gap: var(--nova-space-6); flex-wrap: wrap; }
.nova-gallery .ng-combobox-row nova-combobox { min-width: 220px; }
.nova-gallery .ng-split-demo { display: flex; gap: 0; height: 120px; width: 320px; border: 1px solid var(--nova-border-subtle); border-radius: var(--nova-r-sm); overflow: hidden; }
.nova-gallery .ng-split-demo nova-pane { padding: var(--nova-space-3); }
.nova-gallery .ng-split-demo .ng-split-side { background: var(--nova-bg-sunken); font-size: 0.86em; color: var(--nova-text-2); }
.nova-gallery .ng-feedback-row { display: flex; align-items: center; gap: var(--nova-space-6); flex-wrap: wrap; }
.nova-gallery .ng-tip-host { display: inline-flex; align-items: center; gap: var(--nova-space-4); position: relative; }
.nova-gallery .ng-form-demo { display: flex; flex-direction: column; gap: var(--nova-space-5); width: 320px; max-width: 100%; padding: var(--nova-space-5); border: 1px solid var(--nova-border-subtle); border-radius: var(--nova-r-sm); }
.nova-gallery .ng-form-demo nova-text-field, .nova-gallery .ng-form-demo nova-select { width: 100%; }
.nova-gallery .ng-form-readout { font-size: 0.86em; color: var(--nova-text-2); min-height: 1.2em; }
.nova-gallery .ng-table-events { min-height: 1.2em; font-size: 0.86em; color: var(--nova-text-2); max-width: 340px; }
.nova-gallery .ng-interactive-table { height: 200px; width: 340px; }
.nova-gallery .ng-interactive-table nova-virtual-list { width: 100%; }
/* Form rows that must share a top edge: nova-row centres its children,
   which staggers labels of different heights. */
.nova-gallery .ng-fill { display: flex; align-items: flex-start; gap: var(--nova-space-7); flex-wrap: wrap; padding: var(--nova-space-5) var(--nova-space-7); }
.nova-gallery .ng-fill > nova-field { flex: 1 1 160px; }
.nova-gallery .ng-fill nova-select select { min-width: 120px; }
.nova-gallery .ng-state { display: flex; align-items: flex-start; gap: 20px; flex-wrap: wrap; }
.nova-gallery .ng-cell { display: flex; flex-direction: column; align-items: flex-start; gap: 5px; }
.nova-gallery .ng-cell nova-progress { width: 120px; }
.nova-gallery .ng-cell .nova-textarea { width: 160px; }
.nova-gallery .ng-permission-row { display: flex; align-items: center; justify-content: space-between; gap: var(--nova-space-6); padding-top: var(--nova-space-4); color: var(--nova-text); }
.nova-gallery .ng-popover-stage { width: 100%; justify-content: center; }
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

  const tile = text => el('div', { class: 'ng-tile', text });
  const tiles = (...labels) => labels.map(tile);

  const state = (...cells) => el('nova-row', {}, el('div', { class: 'ng-state' }, ...cells));

  function group(id, title, note, ...rows) {
    const head = el('nova-row', {},
      el('span', { class: 'nova-title', text: title }),
      note ? el('span', { class: 'nova-caption', text: note }) : el('nova-spacer', {}));
    return el('div', { id: `ng-${id}` }, el('nova-group', {}, head, ...rows));
  }

  function tokensSection() {
    const swatches = TOKEN_COLORS.map(([token, kind]) => {
      const sample = el('div', {
        class: 'ng-token-sample',
        'data-kind': kind,
        style: `--ng-token-color:var(${token})`,
        text: kind === 'text' || kind === 'on-accent' ? 'Aa' : '',
      });
      return el('div', { class: 'ng-cell' },
        sample,
        el('span', { class: 'nova-caption', text: token }));
    });
    const spaces = Array.from({ length: 8 }, (_, index) => {
      const size = index + 1;
      return el('div', { class: 'ng-space-sample' },
        el('span', { class: 'nova-caption', text: `space-${size}` }),
        el('div', { class: 'ng-space-track' },
          el('div', { class: 'ng-space-bar', style: `width:var(--nova-space-${size})` })),
        el('span', { class: 'nova-caption', text: `${size * 2}px` }));
    });
    const radii = [
      ['control', '--nova-r-control'], ['small', '--nova-r-sm'],
      ['medium', '--nova-r-md'], ['large', '--nova-r-lg'],
    ].map(([label, token]) => el('div', { class: 'ng-cell' },
      el('div', { class: 'ng-token-shape', style: `border-radius:var(${token})` }),
      el('span', { class: 'nova-caption', text: `${label} - ${token}` })));
    const elevations = [0, 1, 2, 3].map(level => el('div', { class: 'ng-cell' },
      el('div', { class: 'ng-token-shape', style: `box-shadow:var(--nova-elevation-${level})` }),
      el('span', { class: 'nova-caption', text: `elevation-${level}` })));

    const colorState = state(el('nova-grid', { class: 'ng-token-grid' }, ...swatches));
    colorState.classList.add('ng-token-state');
    return group('tokens', 'Design tokens', 'live color, spacing, radius, elevation and type specimens',
      colorState,
      state(
        cell('Spacing scale', el('div', { class: 'ng-token-geometry' }, ...spaces)),
        cell('Radii', el('div', { class: 'ng-token-geometry' }, ...radii)),
        cell('Elevation', el('div', { class: 'ng-token-geometry' }, ...elevations))),
      state(cell('Type scale',
        el('div', { class: 'ng-token-type' },
          el('span', { class: 'nova-title', text: 'Title text' }),
          el('span', { text: 'Body text follows the current theme font and size.' }),
          el('span', { class: 'nova-caption', style: 'font-weight:var(--nova-font-weight-selected)', text: 'Caption text - selected weight 500' })))));
  }

  function buttonsSection() {
    return group('buttons', 'Buttons', 'variant, disabled and forced states',
      state(
        cell('hover me (:hover)', el('nova-button', { text: 'Button' })),
        cell('variant=primary', el('nova-button', { variant: 'primary', text: 'Button' })),
        cell('variant=danger', el('nova-button', { variant: 'danger', text: 'Button' })),
        cell('disabled', el('nova-button', { disabled: '', text: 'Button' })),
        cell('forced .nova-hover', el('nova-button', { class: 'nova-hover', text: 'Button' })),
      ),
      state(
        cell('.nova-focus', el('nova-button', { class: 'nova-focus', text: 'Button' })),
        cell('.nova-pressed', el('nova-button', { class: 'nova-pressed', text: 'Button' })),
        cell('busy', el('nova-button', { busy: '', text: 'Button' })),
        cell('invalid', el('nova-button', { invalid: '', text: 'Button' }))));
  }

  // A cancelable beforechange is the documented way to say "confirm before
  // applying": preventDefault leaves the control where it was.
  function vetoed(control) {
    control.addEventListener('beforechange', event => event.preventDefault());
    return control;
  }

  function togglesSection() {
    return group('toggles', 'Toggles', 'click or Space flips; the change event bubbles',
      state(
        cell('off', el('nova-toggle', { 'aria-label': 'Gallery toggle off' })),
        cell('on', el('nova-toggle', { checked: '', 'aria-label': 'Gallery toggle on' })),
        cell('disabled', el('nova-toggle', { disabled: '', 'aria-label': 'Gallery toggle disabled' })),
        cell('on and disabled', el('nova-toggle', { checked: '', disabled: '', 'aria-label': 'Gallery toggle on and disabled' })),
        cell('.nova-focus', el('nova-toggle', { class: 'nova-focus', 'aria-label': 'Gallery toggle forced focus' }))),
      state(
        cell('busy', el('nova-toggle', { busy: '', 'aria-label': 'Gallery toggle busy' })),
        cell('on and busy', el('nova-toggle', { checked: '', busy: '', 'aria-label': 'Gallery toggle on and busy' })),
        cell('beforechange vetoed: never flips', vetoed(el('nova-toggle', { 'aria-label': 'Gallery toggle vetoed' })))));
  }

  function checkboxesSection() {
    return group('checkboxes', 'Checkboxes', 'click or Space flips; the change event bubbles',
      state(
        cell('unchecked', el('nova-checkbox', { text: 'Skip verify' })),
        cell('checked', el('nova-checkbox', { checked: '', text: 'Skip verify' })),
        cell('disabled', el('nova-checkbox', { disabled: '', text: 'Skip verify' })),
        cell('checked and disabled', el('nova-checkbox', { checked: '', disabled: '', text: 'Skip verify' })),
        cell('.nova-focus', el('nova-checkbox', { class: 'nova-focus', text: 'Skip verify' }))),
      state(
        cell('forced hover', el('nova-checkbox', { class: 'nova-hover', text: 'Skip verify' })),
        cell('busy', el('nova-checkbox', { busy: '', text: 'Skip verify' })),
        cell('checked and busy', el('nova-checkbox', { checked: '', busy: '', text: 'Skip verify' })),
        cell('beforechange vetoed: never flips', vetoed(el('nova-checkbox', { text: 'Skip verify' })))));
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
        cell('forced hover', el('nova-text-field', { class: 'nova-hover', 'aria-label': 'Hovered name' }))),
      state(
        cell('readonly', el('nova-text-field', { readonly: '', value: 'Read only', 'aria-label': 'Readonly name' })),
        cell('maxlength=8', el('nova-text-field', { maxlength: '8', value: 'Eight ch', 'aria-label': 'Short name' })),
        cell('type=date', el('nova-text-field', { type: 'date', 'aria-label': 'Date field' })),
        cell('type=time', el('nova-text-field', { type: 'time', 'aria-label': 'Time field' })),
        cell('type=datetime-local', el('nova-text-field', { type: 'datetime-local', 'aria-label': 'Date and time field' })),
        cell('type=month', el('nova-text-field', { type: 'month', 'aria-label': 'Month field' }))));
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
    return group('fields', 'Fields', 'the label wraps the control; hint and error describe it',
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
          el('nova-text-field', { disabled: '', 'aria-label': 'Field disabled' })),
        el('nova-field', { label: 'Email', hint: 'We never share your address.' },
          el('nova-text-field', { type: 'email', placeholder: 'you@example.test', 'aria-label': 'Field email hint' })),
        el('nova-field', { label: 'Email', error: 'That address has no @ sign.' },
          el('nova-text-field', { type: 'email', value: 'not-an-address', 'aria-label': 'Field email error' }))));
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
        cell('variant="danger"', el('nova-banner', { variant: 'danger', text: 'Sign-in failed.' }))),
      state(
        cell('dismissible + dismiss-label', el('nova-banner', { dismissible: '', 'dismiss-label': 'Close notice', text: 'Dismiss removes it and fires dismiss.' }))));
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
    const sheet = el('nova-sheet', { heading: 'Open file' },
      el('div', { class: 'nova-caption', text: 'The grid, the type row and the actions go here.' }),
      el('div', { style: 'display:flex;gap:var(--nova-space-4);justify-content:flex-end;' },
        el('nova-button', { text: 'Cancel' }),
        el('nova-button', { text: 'Open' })));
    const trigger = el('nova-button', { text: 'Open sheet' });
    trigger.addEventListener('click', () => sheet.setAttribute('open', ''));
    sheet.addEventListener('close', () => sheet.removeAttribute('open'));
    return group('sheets', 'Sheet', 'Escape, backdrop and the close button all dispatch close',
      el('div', { class: 'ng-sheet-demo' }, trigger, sheet),
      state(cell('Closed on gallery load to preserve the starting scroll position.')));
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
    const cancel = el('nova-button', { text: 'Cancel' });
    const confirm = el('nova-button', { text: 'Confirm' });
    const modal = el('nova-modal', { heading: 'Confirm' },
      el('div', { class: 'nova-caption', text: 'A native dialog under the hood: focus is trapped and restored.' }),
      el('div', { style: 'display:flex;gap:var(--nova-space-4);justify-content:flex-end;' },
        cancel, confirm));
    trigger.addEventListener('click', () => modal.setAttribute('open', ''));
    modal.addEventListener('close', () => modal.removeAttribute('open'));
    const closeModal = () => modal.removeAttribute('open');
    cancel.addEventListener('click', closeModal);
    confirm.addEventListener('click', closeModal);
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
      el('nova-row', {}, el('div', { class: 'ng-state ng-popover-stage' }, cell('anchor + panel', anchor, popover))),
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
        cell('open by default', el('nova-disclosure', { heading: 'App permissions', open: '' },
          el('div', { class: 'nova-caption', text: 'Choose which permissions this app can use.' }),
          el('div', { class: 'ng-permission-row' },
            el('span', { text: 'Camera' }),
            el('nova-toggle', { checked: '', 'aria-label': 'Allow camera access' })))),
        cell('collapsed by default', el('nova-disclosure', { heading: 'More settings' },
          el('div', { class: 'nova-caption', text: 'Additional controls appear when expanded.' })))));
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

  function radiosSection() {
    return group('radios', 'Radio group', 'vertical radiogroup; arrows move and select together',
      state(
        cell('checked and disabled', el('nova-radio-group', { 'aria-label': 'Sync speed' },
          el('nova-radio', { value: 'slow', text: 'Slow — hourly' }),
          el('nova-radio', { value: 'medium', checked: '', text: 'Medium — every 15 min' }),
          el('nova-radio', { value: 'fast', text: 'Fast — continuous' }),
          el('nova-radio', { value: 'off', disabled: '', text: 'Off (disabled)' }))),
        cell('forced states', el('nova-radio-group', { 'aria-label': 'Forced states' },
          el('nova-radio', { value: 'hover', class: 'nova-hover', text: 'Hover' }),
          el('nova-radio', { value: 'focus', class: 'nova-focus', text: 'Focus' }),
          el('nova-radio', { value: 'checked', checked: '', class: 'nova-focus', text: 'Checked' })))));
  }

  function menusSection() {
    return group('menus', 'Action menu', 'button-triggered dropdown; focus returns to the trigger',
      state(
        cell('markup items', el('nova-menu', { label: 'Actions', 'aria-label': 'Actions' },
          el('nova-menu-item', { value: 'rename', text: 'Rename…' }),
          el('nova-menu-item', { value: 'copy', text: 'Copy' }),
          el('nova-menu-item', { value: 'delete', disabled: '', text: 'Delete' }))),
        cell('opened', (() => {
          const menu = el('nova-menu', { label: 'Actions', 'aria-label': 'Actions', open: '' });
          menu.items = [
            { label: 'Rename…', value: 'rename' },
            { label: 'Copy', value: 'copy' },
            'separator',
            { label: 'Delete', value: 'delete', disabled: true },
          ];
          return menu;
        })())));
  }

  function fileDropSection() {
    return group('filedrop', 'File drop', 'click opens the picker; drops highlight the zone',
      state(
        cell('accept and multiple', el('nova-file-drop', {
          label: 'Drop images here', hint: 'PNG or JPG', accept: '.png,.jpg', multiple: '',
          'aria-label': 'Upload images',
        })),
        cell('dragging state', el('nova-file-drop', {
          label: 'Drop a file', hint: 'single file only', 'data-dragging': '', 'aria-label': 'Upload a file',
        }))));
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
        el('div', { class: 'ng-cell ng-layout-toolbar', style: 'flex:1;min-width:0' },
          el('nova-toolbar', { style: 'width:100%' },
          el('nova-button', { text: 'Back' }),
          el('nova-spacer', {}),
          el('nova-button', { variant: 'primary', text: 'Done' })),
          el('span', { class: 'nova-caption', text: 'nova-toolbar + nova-spacer' }))),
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

  function stacksSection() {
    return group('stacks', 'Stacks and layout elements', 'attributes map onto --nova-* properties; each also has a JS property',
      state(
        cell('vstack gap="tight"', el('nova-vstack', { gap: 'tight' }, ...tiles('One', 'Two', 'Three'))),
        cell('gap="normal"', el('nova-vstack', { gap: 'normal' }, ...tiles('One', 'Two', 'Three'))),
        cell('gap="loose"', el('nova-vstack', { gap: 'loose' }, ...tiles('One', 'Two', 'Three'))),
        cell('gap="20" (bare number is px)', el('nova-vstack', { gap: '20' }, ...tiles('One', 'Two', 'Three'))),
        cell('gap="1.5rem" (any CSS length)', el('nova-vstack', { gap: '1.5rem' }, ...tiles('One', 'Two', 'Three'))),
        cell('align="center"', el('nova-vstack', { align: 'center', style: 'width: 120px' }, tile('A'), tile('Longer'), tile('B')))),
      state(
        cell('hstack', el('nova-hstack', {}, ...tiles('One', 'Two', 'Three'))),
        cell('justify="space-between"', el('nova-hstack', { justify: 'space-between', style: 'width: 260px' }, ...tiles('One', 'Two', 'Three'))),
        cell('wrap + min-item-size="90"', el('nova-hstack', { wrap: '', 'min-item-size': '90', gap: 'tight', style: 'width: 230px' },
          ...tiles('One', 'Two', 'Three', 'Four', 'Five', 'Six'))),
        cell('wrap="reverse"', el('nova-hstack', { wrap: 'reverse', gap: 'tight', style: 'width: 150px' }, ...tiles('One', 'Two', 'Three', 'Four')))),
      state(
        cell('spacer pushes apart', el('nova-hstack', { style: 'width: 260px' }, tile('Left'), el('nova-spacer', {}), tile('Right'))),
        cell('zstack layers in one cell', el('nova-zstack', { align: 'center', justify: 'center', style: 'width: 160px; height: 80px' },
          el('div', { class: 'ng-tile', style: 'width: 150px; height: 70px', text: 'Back' }),
          tile('Front'))),
        cell('center fill', el('div', { class: 'ng-box ng-tall' }, el('nova-center', { fill: '' }, tile('Centered')))),
        cell('center align + justify', el('nova-center', { align: 'start', justify: 'end', style: 'width: 160px; height: 80px' }, tile('Corner')))),
      state(
        cell('grid min-item-size="96"', el('nova-grid', { 'min-item-size': '96', style: 'width: 330px' },
          el('nova-card', { text: 'C1' }), el('nova-card', { text: 'C2' }), el('nova-card', { text: 'C3' }), el('nova-card', { text: 'C4' }))),
        cell('expand grows, fixed holds, layout-priority shrinks last', el('nova-hstack', { style: 'width: 300px' },
          el('div', { class: 'ng-tile', fixed: '', style: 'width: 90px', text: 'fixed' }),
          el('nova-hstack', { expand: '' }, el('div', { class: 'ng-tile', style: 'flex: 1', text: 'expand' })),
          el('nova-hstack', { 'layout-priority': '2' }, el('div', { class: 'ng-tile', text: 'priority 2' }))))),
      state(
        cell('container + collapse, narrow (column)', el('nova-vstack', { container: '', style: 'width: 180px' },
          el('nova-hstack', { collapse: '', gap: 'tight' }, ...tiles('One', 'Two', 'Three')))),
        cell('container + collapse, wide (row)', el('nova-vstack', { container: '', style: 'width: 520px' },
          el('nova-hstack', { collapse: '', gap: 'tight' }, ...tiles('One', 'Two', 'Three'))))));
  }

  function layoutWorkletSection() {
    return group('layout-worklet', 'nova-layout', 'Experimental CSS Layout API; CSS fallbacks when unavailable',
      state(
        cell('default', el('nova-layout', { gap: 'tight' }, ...tiles('One', 'Two', 'Three'))),
        cell('type="flow"', el('nova-layout', { type: 'flow', gap: 'tight', style: 'width: 200px' }, ...tiles('One', 'Two', 'Three', 'Four', 'Five'))),
        cell('type="circular"', el('nova-layout', { type: 'circular', style: 'width: 160px; min-height: 160px' }, ...tiles('1', '2', '3', '4', '5', '6'))),
        cell('type="equal-width"', el('nova-layout', { type: 'equal-width', gap: 'tight', style: 'width: 240px' }, tile('A'), tile('Longer one'), tile('B')))));
  }

  const DATA_ROWS = Array.from({ length: 200 }, (_, index) => ({
    name: `File ${String(index + 1).padStart(3, '0')}`,
    kind: ['Document', 'Image', 'Archive'][index % 3],
    size: ((index * 37) % 900) + 12,
  }));

  function dataSection() {
    const list = el('nova-virtual-list', { 'row-height': '28', overscan: '4', 'aria-label': 'Virtual list of 1000 rows' });
    list.items = Array.from({ length: 1000 }, (_, index) => `Row ${index + 1}`);
    list.renderItem = item => item;

    const table = el('nova-data-table', { 'row-height': '28', 'aria-label': 'Sortable file table' });
    table.columns = [
      { key: 'name', label: 'Name', sortable: true },
      { key: 'kind', label: 'Kind', sortable: true },
      { key: 'size', label: 'KB', sortable: true, align: 'right' },
    ];
    table.items = DATA_ROWS;

    const tree = el('nova-tree', { 'aria-label': 'Folder tree' });
    tree.items = [
      { id: 'home', label: 'Home', expanded: true, children: [
        { id: 'docs', label: 'Documents', expanded: true, children: [
          { id: 'report', label: 'Report.txt' }, { id: 'notes', label: 'Notes.md' }] },
        { id: 'pics', label: 'Pictures', children: [{ id: 'cat', label: 'Cat.png' }] }] },
      { id: 'trash', label: 'Trash' },
    ];
    tree.selectedId = 'report';

    return group('data', 'Data widgets', 'windowed lists, a sortable grid and a tree; all take properties, not markup',
      state(
        cell('nova-virtual-list: 1000 rows, ~20 in the DOM', list),
        cell('nova-data-table: sortable headers, 200 rows', table),
        cell('nova-tree: selectedId and expanded', tree)));
  }

  // ── The interaction additions ─────────────────────────────────────────────
  // Each demo shows the new surface the way an app would use it: attributes
  // in markup, data as properties, events wired to visible readouts.

  function comboboxSection() {
    const country = el('nova-combobox', { placeholder: 'Search countries…', 'aria-label': 'Country' },
      el('option', { value: 'se', text: 'Sweden' }),
      el('option', { value: 'no', text: 'Norway' }),
      el('option', { value: 'dk', text: 'Denmark' }),
      el('option', { value: 'fi', text: 'Finland' }),
      el('option', { value: 'is', text: 'Iceland' }));
    const singleReadout = el('span', { class: 'nova-caption', text: 'no selection yet' });
    country.addEventListener('change', () => {
      singleReadout.textContent = `change → ${country.value}`;
    });

    const tags = el('nova-combobox', { multiple: '', placeholder: 'Add recipients…', 'aria-label': 'Recipients' });
    tags.items = ['ada@nova.dev', 'grace@nova.dev', 'linus@nova.dev', 'margaret@nova.dev', 'alan@nova.dev']
      .map(entry => ({ value: entry, label: entry }));
    tags.selectedValues = ['ada@nova.dev'];
    const tagReadout = el('span', { class: 'nova-caption', text: 'ada@nova.dev' });
    tags.addEventListener('change', () => {
      tagReadout.textContent = tags.selectedValues.join(', ') || 'none';
    });

    const disabled = el('nova-combobox', { disabled: '', placeholder: 'Disabled', 'aria-label': 'Disabled combobox' },
      el('option', { text: 'One' }));

    return group('combobox', 'Combobox', 'typeahead filter, keyboard listbox and multi-select pills',
      state(
        cell('single select', el('div', { class: 'ng-combobox-row' }, country, singleReadout)),
        cell('multiple pills', el('div', { class: 'ng-combobox-row' }, tags, tagReadout)),
        cell('disabled', disabled)));
  }

  function feedbackSection() {
    // Toasts: the region stacks itself bottom-right of the window. The kit
    // is resolved lazily at click time (window.NovaUI), so the buttons work
    // whether or not the helper is reachable from this host.
    const toastKit = () => window.NovaUI ?? null;
    const info = el('nova-button', { text: 'Copied to clipboard' });
    info.addEventListener('click', () => toastKit()?.createNovaToast?.({ message: 'Copied to clipboard.' }));
    const success = el('nova-button', { variant: 'primary', text: 'Archived (success)' });
    success.addEventListener('click', () => toastKit()?.createNovaToast?.({ message: 'Item archived.', variant: 'success' }));
    const pinned = el('nova-button', { text: 'Pinned (no timeout)' });
    pinned.addEventListener('click', () => toastKit()?.createNovaToast?.({ message: 'Dismiss me with the ×.', duration: 0 }));
    // A statically rendered toast shows the element itself (and exercises
    // createNovaToast once the kit resolves, so the coverage guard sees it).
    const spec = el('nova-toast', { variant: 'warning', duration: '0' },
      el('span', { text: 'Storage is almost full.' }));
    const fillToasts = kit => { kit.createNovaToast({ message: 'Welcome to the gallery.', duration: 0 }); };

    // Tooltips: for= anchors the hint to the button; delay is optional.
    const save = el('nova-button', { id: 'ng-tip-save', text: 'Save' });
    const saveTip = el('nova-tooltip', { for: 'ng-tip-save', text: 'Saves the draft to the journal.' });
    const undo = el('nova-button', { id: 'ng-tip-undo', text: 'Undo' });
    const undoTip = el('nova-tooltip', { for: 'ng-tip-undo', delay: '0', placement: 'bottom', text: 'Reverts the last edit (no delay).' });

    const node = group('feedback', 'Toasts and tooltips', 'floating feedback: a timed stack and hover/focus hints',
      state(
        cell('createNovaToast', el('div', { class: 'ng-feedback-row' }, info, success, pinned)),
        cell('nova-toast element (open, duration=0)', spec),
        cell('nova-tooltip on hover or focus', el('div', { class: 'ng-tip-host' }, save, saveTip, undo, undoTip))));
    node.__fillToasts = fillToasts;
    return node;
  }

  function splitSection() {
    const split = el('nova-split', { resizable: '', min: '60', class: 'ng-split-demo' },
      el('nova-pane', { class: 'ng-split-side' }, el('span', { text: 'Drag the divider or focus it and use the arrow keys.' })),
      el('nova-pane', {}, el('span', { text: 'The first pane\'s size drives the resize event.' })));
    const readout = el('span', { class: 'nova-caption', text: 'drag to resize' });
    split.addEventListener('resize', () => {
      readout.textContent = `resize → ${Math.round(split.__novaLastResize ?? 0)}px (detail.pixels)`;
      split.__novaLastResize = split.__novaLastResize ?? 0;
    });
    // Capture the raw detail too, since the readout above rounds it.
    split.addEventListener('resize', event => { split.__novaLastResize = event.detail.pixels; });
    return group('split', 'Resizable split', 'the resizable attribute adds a keyboard-accessible divider',
      state(cell('nova-split resizable', split, readout)));
  }

  function interactionsSection() {
    // The editable, selectable, resizable, reorderable table.
    const events = el('div', { class: 'ng-table-events', text: 'Interact with the table and tree; events report here.' });
    const table = el('nova-data-table', {
      'row-height': '28', selectable: '', editable: '', 'resizable-columns': '', 'reorderable-columns': '',
      'aria-label': 'Editable file table', class: 'ng-interactive-table',
    });
    table.columns = [
      { key: 'name', label: 'Name', sortable: true, editable: true },
      { key: 'kind', label: 'Kind', sortable: true },
      { key: 'size', label: 'KB', sortable: true, align: 'right' },
    ];
    table.items = DATA_ROWS.slice(0, 12);
    for (const [type, format] of [
      ['cellchange', detail => `cellchange: ${detail.key} → "${detail.value}"`],
      ['selectionchange', detail => `selectionchange: ${detail.selectedRows.length} rows`],
      ['columnresize', detail => `columnresize: ${detail.key} → ${Math.round(detail.width)}px`],
      ['columnreorder', detail => `columnreorder: ${detail.order.join(' > ')}`],
    ]) {
      table.addEventListener(type, event => { events.textContent = format(event.detail); });
    }

    // The drag-and-drop tree.
    const tree = el('nova-tree', { 'draggable-tree': '', 'aria-label': 'Draggable folder tree' });
    tree.items = [
      { id: 'home', label: 'Home', expanded: true, children: [
        { id: 'docs', label: 'Documents', children: [{ id: 'report', label: 'Report.txt' }] },
        { id: 'pics', label: 'Pictures', children: [{ id: 'cat', label: 'Cat.png' }] }] },
      { id: 'trash', label: 'Trash' },
    ];
    tree.addEventListener('nodemove', event => {
      events.textContent = `nodemove: ${event.detail.id} → ${event.detail.to}`;
    });

    return group('interactions', 'Table and tree interactions', 'inline editing, selection, column handles, drag reparenting',
      state(
        cell('editable + selectable + column handles', table, events),
        cell('draggable-tree: drag a folder onto another', tree)));
  }

  function formsSection() {
    const form = el('form', { class: 'ng-form-demo' });
    const name = el('nova-text-field', { name: 'title', required: '', placeholder: 'Document title', 'aria-label': 'Document title' });
    const role = el('nova-select', { name: 'role', 'aria-label': 'Role' },
      el('option', { value: 'standard', text: 'Standard' }),
      el('option', { value: 'admin', text: 'Admin' }));
    const agree = el('nova-checkbox', { name: 'agree', value: 'yes', text: 'Publish immediately' });
    const zoom = el('nova-slider', { name: 'zoom', value: '60', min: '0', max: '100', 'aria-label': 'Default zoom' });
    const readout = el('div', { class: 'ng-form-readout', text: 'FormData reads every field natively.' });
    const submit = el('nova-button', { variant: 'primary', text: 'Read FormData' });
    submit.addEventListener('click', event => {
      event.preventDefault();
      const data = new FormData(form);
      readout.textContent = [...data.entries()].map(([key, value]) => `${key}=${value}`).join(' · ') || '(empty)';
    });
    form.append(
      el('nova-field', { label: 'Title (required)' }, name),
      el('nova-field', { label: 'Role' }, role),
      agree, zoom, submit, readout);
    return group('forms', 'Form participation', 'name/required/pattern forward to the inner controls; FormData and checkValidity just work',
      state(cell('a native <form> of kit controls', form)));
  }

  function paletteSection() {
    const host = el('div', { 'data-gallery-palette': '' },
      state(cell('createNovaCommandPalette unavailable in this host')));
    const trigger = el('nova-button', { text: 'Open palette (Ctrl+K)' });
    const readout = el('span', { class: 'nova-caption', text: 'no command yet' });
    const node = group('palette', 'Command palette', 'a modal + search field + list composition; Ctrl+K toggles',
      state(cell('the quick switcher', el('div', { class: 'ng-feedback-row' }, trigger, readout))));
    node.__fillPalette = kit => {
      const palette = kit.createNovaCommandPalette({
        commands: [
          { label: 'Go to tokens', action: () => { readout.textContent = 'ran: Go to tokens'; } },
          { label: 'Open a toast', action: () => { kit.createNovaToast({ message: 'From the palette.' }); readout.textContent = 'ran: Open a toast'; } },
          { label: 'Toggle high contrast', keywords: ['a11y'], action: () => { readout.textContent = 'ran: Toggle high contrast'; } },
        ],
      });
      trigger.addEventListener('click', () => palette.open());
      node.__disposePalette = () => palette.destroy();
    };
    return node;
  }


  function variableListSection() {
    const body = el('div', { 'data-gallery-variable-list': '' },
      state(cell('os.nova-vlist not loaded: no variable-height list to show')));
    const node = group('variable-list', 'Variable-height list', 'os.nova-vlist companion; rows are measured as their content wraps', body);
    node.__fillVariableList = module => {
      body.replaceChildren();
      const entries = Array.from({ length: 18 }, (_, index) => ({
        id: index + 1,
        title: `Message ${String(index + 1).padStart(2, '0')}`,
        message: [
          'Short update: the sync completed.',
          'The review is ready. I added a longer note here so this row wraps to multiple lines and takes more vertical space than its neighbors.',
          'A medium-length update with enough detail to show a different measured row height.',
        ][index % 3],
      }));
      const host = el('div', { class: 'ng-variable-list-host' });
      const list = module.createVariableList(host, {
        items: entries,
        label: 'Variable-height message list',
        emptyText: 'No messages',
        overscan: 3,
        estimateSize: item => item.message.length > 100 ? 88 : item.message.length > 60 ? 68 : 48,
        renderRow: item => el('div', { class: 'ng-variable-row' },
          el('strong', { text: item.title }),
          el('span', { class: 'ng-variable-message', text: item.message })),
      });
      const jump = el('nova-button', { text: 'Jump to long row' });
      jump.addEventListener('click', () => list.scrollToIndex(4, { align: 'center' }));
      const clear = el('nova-button', { text: 'Show empty state' });
      clear.addEventListener('click', () => list.setItems([]));
      const restore = el('nova-button', { text: 'Restore rows' });
      restore.addEventListener('click', () => list.setItems(entries));
      body.append(state(cell('Interactive variable-height sample',
        el('nova-hstack', { gap: 'tight', wrap: '' }, jump, clear, restore),
        host)));
      return () => list.destroy();
    };
    return node;
  }

  function iconsSection() {
    const body = el('div', { 'data-gallery-icons': '' },
      state(cell('os.lucide not loaded: no icon specimens to show')));
    const node = group('icons', 'Icons', 'Lucide companion set rendered with the live NovaUI accent',
      body);
    node.__fillIcons = module => {
      body.replaceChildren();
      const icons = ICON_NAMES.map(name => {
        const svg = module.createElement(module.icons[name], {
          width: 22,
          height: 22,
          'aria-hidden': 'true',
        });
        return el('div', { class: 'ng-icon-swatch' }, svg, el('span', { text: name }));
      });
      const iconCell = cell('Icon specimens', el('nova-grid', { class: 'ng-icon-grid' }, ...icons));
      iconCell.style.width = '100%';
      const iconState = state(iconCell);
      iconState.classList.add('ng-icon-state');
      body.append(iconState);
    };
    return node;
  }

  // The helpers live on the NovaUI namespace, which the shell does not
  // hand a plain-script fixture. The gallery tries the places an app would
  // get it from; when none has it, the section says so instead of vanishing.
  function helpersSection() {
    const body = el('div', { 'data-gallery-helpers': '' },
      state(cell('NovaUI helpers unavailable in this host — nothing here exercises them yet')));
    const node = group('helpers', 'NovaUI helpers', 'createNova* and apply* from the NovaUI namespace', body);
    node.__fillHelpers = kit => fillHelpers(body, kit);
    return node;
  }

  function fillHelpers(body, kit) {
    body.replaceChildren();
    const last = el('span', { class: 'nova-caption', text: 'No change yet' });

    const toggleRow = kit.createNovaToggle({
      label: 'Wi-Fi', checked: true, onChange: next => { last.textContent = `createNovaToggle onChange(${next})`; },
    });
    const vetoRow = kit.createNovaToggle({
      label: 'Locked', checked: false, onChange() {}, onBeforeChange: () => false,
    });
    const busyRow = kit.createNovaToggle({ label: 'Syncing', checked: true, busy: true, onChange() {} });

    const anchor = el('nova-button', { text: 'Popover anchor' });
    const popoverPanel = el('div', {}, el('div', { class: 'nova-title', text: 'createNovaPopover' }),
      el('div', { class: 'nova-caption', text: 'Escape or an outside click closes it.' }));
    const popover = kit.createNovaPopover(anchor, { content: popoverPanel, placement: 'bottom' });
    anchor.addEventListener('click', () => popover.toggle());

    const promptButton = el('nova-button', { text: 'Prompt' });
    promptButton.addEventListener('click', async () => {
      const value = await kit.createNovaPrompt({
        heading: 'Link URL',
        label: 'Link URL',
        initialValue: '',
        confirmLabel: 'Apply',
      });
      last.textContent = value === null ? 'createNovaPrompt: cancelled' : `createNovaPrompt: ${value}`;
    });

    const menuTarget = el('div', { class: 'ng-box', tabindex: '0', text: 'Right-click this box' });
    // The helper builds the menu but leaves attaching it to the caller.
    const contextMenu = kit.createNovaContextMenu(menuTarget, [
      { label: 'Open', action: () => { last.textContent = 'Context menu: Open'; } },
      { label: 'Rename', action: () => { last.textContent = 'Context menu: Rename'; } },
      'separator',
      { label: 'Delete (disabled)', disabled: true },
    ]);

    const dragItems = tiles('Alpha', 'Bravo', 'Charlie', 'Delta');
    dragItems.forEach(item => {
      item.setAttribute('role', 'listitem');
      item.setAttribute('tabindex', '0');
      item.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown');
    });
    const drag = el('div', { class: 'ng-drag', role: 'list', 'aria-label': 'Reorderable list' }, ...dragItems);
    kit.createNovaDragReorder(drag);
    drag.addEventListener('reorder', () => {
      last.textContent = `createNovaDragReorder: ${[...drag.children].map(child => child.textContent).join(' > ')}`;
    });

    const nativeControls = () => [
      el('button', { type: 'button', text: 'Native button' }),
      el('input', { type: 'text', placeholder: 'Native input', 'aria-label': 'Native text input' }),
      el('select', { 'aria-label': 'Native select' }, el('option', { text: 'One' }), el('option', { text: 'Two' })),
      el('textarea', { placeholder: 'Native textarea', 'aria-label': 'Native textarea' }),
      el('input', { type: 'checkbox', 'aria-label': 'Native checkbox' }),
      el('input', { type: 'range', 'aria-label': 'Native range' }),
    ];
    const plainBox = el('div', {
      class: 'ng-box ng-native-controls',
      'data-nova-native-select': '',
    }, ...nativeControls());
    const nativeBox = el('div', { class: 'ng-box ng-native-controls' }, ...nativeControls());
    kit.applyNativeControls(nativeBox);

    // The override is scoped to this box: the kit writes custom properties
    // on the root it is given, so the rest of the gallery keeps its accent.
    const tokenBox = el('div', { class: 'ng-box ng-token-box' },
      el('nova-button', { variant: 'primary', text: 'Primary' }),
      el('nova-progress', { value: '60' }));
    kit.applyAppearance({ tokens: { '--accent': '#d6409f', '--accent-hover': '#e060b4', '--accent-muted': 'rgba(214, 64, 159, 0.25)', '--text-on-accent': '#ffffff' } }, tokenBox);

    body.append(
      state(
        cell('createNovaToggle', toggleRow),
        cell('onBeforeChange returns false', vetoRow),
        cell('busy: true', busyRow),
        cell('createNovaPopover', anchor, popover.element),
        cell('createNovaPrompt', promptButton)),
      state(
        cell('createNovaContextMenu', menuTarget, contextMenu.element),
        cell('createNovaDragReorder (also Alt+Arrow)', drag)),
      state(
        cell('native controls, plain', plainBox),
        cell('applyNativeControls(root)', nativeBox),
        cell('applyAppearance(tokens, root): scoped accent', tokenBox)),
      state(el('span', { class: 'nova-caption', text: 'Last helper event:' }), last));
  }

  // Companion libraries add elements the shell only defines when an app
  // declares them. When the element is missing the section says so.
  function chartsSection() {
    const defined = Boolean(window.customElements?.get('nova-chart'));
    const labels = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
    const chartReadout = text => el('span', { class: 'nova-caption ng-chart-readout', text });
    const formatChartClick = detail => detail.kind === 'slice'
      ? `chartclick: slice "${detail.label}" (${detail.value})`
      : `chartclick: index ${detail.index}, ${detail.values.map(entry => `${entry.label}=${entry.value}`).join(', ')}`;
    const timeSeries = type => {
      const chart = el('nova-chart', { type, height: '140', style: 'width: 280px' });
      chart.labels = labels;
      chart.series = [{ label: 'Uploads', values: [12, 9, 24, 18, 30] }, { label: 'Downloads', values: [40, 38, 52, 47, 61] }];
      const readout = chartReadout('click a point or bar');
      chart.addEventListener('chartclick', event => { readout.textContent = formatChartClick(event.detail); });
      return el('div', {}, chart, readout);
    };
    // Side-by-side grouped bars plus a click readout: the drill-down story.
    const groupedReadout = el('span', { class: 'nova-caption', text: 'click a bar or a slice' });
    const grouped = el('nova-chart', { type: 'bar', 'bar-grouping': 'side', height: '140', style: 'width: 280px' });
    grouped.labels = labels;
    grouped.series = [{ label: 'Uploads', values: [12, 9, 24, 18, 30] }, { label: 'Downloads', values: [40, 38, 52, 47, 61] }];
    grouped.addEventListener('chartclick', event => {
      groupedReadout.textContent = formatChartClick(event.detail);
    });
    const slices = type => {
      const chart = el('nova-chart', { type, height: '140', style: 'width: 200px' });
      chart.slices = [{ label: 'Docs', value: 45 }, { label: 'Media', value: 35 }, { label: 'Other', value: 20 }];
      const readout = chartReadout('click a slice');
      chart.addEventListener('chartclick', event => { readout.textContent = formatChartClick(event.detail); });
      return el('div', {}, chart, readout);
    };
    const spark = el('nova-chart', { type: 'sparkline', height: '40', style: 'width: 160px' });
    spark.series = [{ label: 'CPU', values: [3, 5, 4, 8, 6, 9, 7] }];
    if (!defined) {
      return group('charts', 'Charts', 'os.nova-charts companion library',
        state(cell('os.nova-charts not loaded in this host — nova-chart is undefined')));
    }
    return group('charts', 'Charts', 'os.nova-charts: line, area, bar on canvas; pie, donut, sparkline as SVG; chartclick drills down',
      state(cell('type="line"', timeSeries('line')), cell('type="area"', timeSeries('area')), cell('type="bar"', timeSeries('bar'))),
      state(cell('type="bar" bar-grouping="side" + chartclick', el('div', {}, grouped, groupedReadout)),
        cell('type="pie" (slices are clickable)', slices('pie')), cell('type="donut"', slices('donut'))),
      state(cell('type="sparkline"', spark)));
  }

  function richTextSection() {
    if (!window.customElements?.get('nova-rich-text')) {
      return group('rich-text', 'Rich text', 'os.nova-rich-text companion library',
        state(cell('os.nova-rich-text not loaded in this host — nova-rich-text is undefined')));
    }
    const editor = disabled => {
      const node = el('nova-rich-text', { 'aria-label': disabled ? 'Disabled editor' : 'Release notes', ...(disabled ? { disabled: '' } : {}) });
      node.innerHTML = '<p>Shipped today:</p><ul><li>Fixed the tray icon</li></ul>';
      return node;
    };
    // The custom toolbar: a subset with the image button, set through the
    // toolbar property (a JSON array of command names and separators).
    const custom = el('nova-rich-text', { 'aria-label': 'Notes with images' });
    custom.innerHTML = '<p>Drag me around:</p>';
    custom.toolbar = ['bold', 'italic', 'separator', 'link', 'image', 'separator', 'undo', 'redo'];
    return group('rich-text', 'Rich text', 'os.nova-rich-text: toolbar, input event, disabled, custom toolbar with links and images',
      state(cell('editable', editor(false)), cell('disabled', editor(true))),
      state(cell('toolbar=["bold","italic","link","image","undo","redo"]', custom)));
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

  // Where an app would get NovaUI: an explicit hook first, then the
  // library loader the host exposes while an app that declares uses runs.
  function resolveKit() {
    if (window.NovaUI && typeof window.NovaUI.createNovaToggle === 'function') return Promise.resolve(window.NovaUI);
    const loader = window.NovaLibraries;
    if (loader && typeof loader.import === 'function') {
      return Promise.resolve(loader.import('os.nova-ui')).then(module => module?.NovaUI ?? null).catch(() => null);
    }
    return Promise.resolve(null);
  }

  function resolveCompanion(id, globalName, exportName) {
    const direct = window[globalName];
    if (direct && typeof direct[exportName] === 'function') return Promise.resolve(direct);
    const loader = window.NovaLibraries;
    if (!loader || typeof loader.import !== 'function') return Promise.resolve(null);
    try {
      return Promise.resolve(loader.import(id))
        .then(module => typeof module?.[exportName] === 'function' ? module : null)
        .catch(() => null);
    } catch {
      return Promise.resolve(null);
    }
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

    for (const section of [flagGroup, tokensSection(), buttonsSection(), togglesSection(), checkboxesSection(),
      textFieldsSection(), selectsSection(), comboboxSection(), steppersSection(), slidersSection(), fieldsSection(),
      listsSection(), segmentedSection(), radiosSection(), menusSection(), fileDropSection(), progressSection(),
      spinnersSection(), badgesSection(),
      avatarsSection(), bannersSection(), emptyStatesSection(), sheetsSection(), tabsSection(),
      disclosuresSection(), navsSection(), modalsSection(), popoversSection(), feedbackSection(),
      breadcrumbsSection(), cardsSection(), inputsSection(), layoutSection(), stacksSection(),
      layoutWorkletSection(), splitSection(), dataSection(), interactionsSection(), formsSection(),
      variableListSection(), helpersSection(), paletteSection(), chartsSection(), richTextSection(), iconsSection()]) {
      pane.append(section);
      sections.push(section);
    }

    const navItems = sections.map(section => {
      const item = el('nova-list-item', { text: section.querySelector('.nova-title').textContent });
      item.addEventListener('click', () => {
        navigationTarget = section;
        clearTimeout(navigationTimer);
        navigationTimer = setTimeout(() => { navigationTarget = null; }, 250);
        setSelectedSection(section);
        const paneTop = pane.getBoundingClientRect().top;
        const sectionTop = section.getBoundingClientRect().top;
        const paddingTop = Number.parseFloat(getComputedStyle(pane).paddingTop) || 0;
        pane.scrollTo({
          top: Math.max(0, pane.scrollTop + sectionTop - paneTop - paddingTop),
          behavior: 'auto',
        });
      });
      return item;
    });
    const sidebar = el('nova-sidebar', {}, ...navItems);
    let navigationTarget = null;
    let navigationTimer = null;
    function setSelectedSection(section) {
      const selectedIndex = sections.indexOf(section);
      navItems.forEach((item, index) => {
        if (index === selectedIndex) item.setAttribute('selected', '');
        else item.removeAttribute('selected');
      });
    }
    const syncSelectedSection = () => {
      if (navigationTarget) {
        setSelectedSection(navigationTarget);
        return;
      }
      const threshold = pane.getBoundingClientRect().top + Math.min(220, pane.clientHeight / 3);
      let current = sections[0];
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= threshold) current = section;
        else break;
      }
      setSelectedSection(current);
    };
    setSelectedSection(sections[0]);
    pane.addEventListener('scroll', syncSelectedSection, { passive: true });
    pane.addEventListener('scrollend', () => {
      clearTimeout(navigationTimer);
      navigationTarget = null;
    }, { passive: true });
    windowState?.cleanups?.push(() => pane.removeEventListener('scroll', syncSelectedSection));

    const helpers = sections.find(section => section.__fillHelpers);
    resolveKit().then(kit => {
      if (kit && helpers) helpers.__fillHelpers(kit);
      // The feedback and palette sections use the same resolved kit; the
      // toast buttons read it lazily through window.NovaUI so the demos
      // work in both the fixture host and a real app page.
      if (kit) window.NovaUI = kit;
      const feedback = sections.find(section => section.__fillToasts);
      if (kit && feedback) feedback.__fillToasts(kit);
      const palette = sections.find(section => section.__fillPalette);
      if (kit && palette) palette.__fillPalette(kit);
    });
    const variableList = sections.find(section => section.__fillVariableList);
    resolveCompanion('os.nova-vlist', 'NovaVariableList', 'createVariableList').then(module => {
      if (!module || !variableList) return;
      const cleanup = variableList.__fillVariableList(module);
      if (typeof cleanup === 'function') windowState?.cleanups?.push(cleanup);
    });
    const icons = sections.find(section => section.__fillIcons);
    resolveCompanion('os.lucide', 'NovaLucide', 'createElement').then(module => {
      if (module && icons) icons.__fillIcons(module);
    });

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