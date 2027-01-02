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
  const DEMO_APP_ID = 'dev.novaui.sample-app';
  const MAIL_APP_ID = 'dev.novaui.mail-app';
  const SETTINGS_APP_ID = 'dev.novaui.settings-app';
  const CALENDAR_APP_ID = 'dev.novaui.calendar-app';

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
.nova-gallery[data-nova-surface="glass"] nova-group .nova-caption { color: color-mix(in srgb, var(--nova-text) 80%, transparent); }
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
.nova-gallery .ng-edge-cases { display: flex; flex-direction: column; gap: var(--nova-space-5); padding: var(--nova-space-5) var(--nova-space-7); }
.nova-gallery .ng-edge-cases > * { min-width: 0; }
.nova-gallery .ng-edge-row { display: flex; align-items: flex-start; gap: var(--nova-space-5); flex-wrap: wrap; }
.nova-gallery .ng-edge-row > .ng-cell { flex: 1 1 180px; min-width: min(180px, 100%); overflow-wrap: anywhere; }
.nova-gallery .ng-edge-row nova-button { max-width: 100%; white-space: normal; }
.nova-gallery .ng-edge-row nova-data-table { width: min(100%, 420px); height: 170px; }
.nova-gallery .ng-edge-row nova-tree { width: min(100%, 240px); }
.nova-gallery .ng-edge-row nova-tree .nova-tree-row { align-items: flex-start; padding-block: var(--nova-space-2); }
.nova-gallery .ng-edge-row nova-tree .nova-tree-label { white-space: normal; overflow-wrap: anywhere; text-overflow: clip; }
.nova-gallery .ng-edge-row nova-card { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; }
.nova-gallery .ng-edge-row nova-card p { margin: 0; overflow-wrap: anywhere; }
/* Form rows that must share a top edge: nova-row centres its children,
   which staggers labels of different heights. */
.nova-gallery .ng-fill { display: flex; align-items: flex-start; gap: var(--nova-space-7); flex-wrap: wrap; padding: var(--nova-space-5) var(--nova-space-7); }
.nova-gallery .ng-fill > nova-field { flex: 1 1 160px; }
.nova-gallery .ng-fill nova-select select { min-width: 120px; }
.nova-gallery .ng-state { display: flex; align-items: flex-start; gap: 20px; flex-wrap: wrap; }
.nova-gallery .ng-cell { display: flex; flex-direction: column; align-items: flex-start; gap: 5px; }
.nova-gallery .ng-cell nova-progress { width: 120px; }
/* A cell shrink-wraps, so without a width the disclosure jumps on open. */
.nova-gallery .ng-cell nova-disclosure { width: 300px; max-width: 100%; }
.nova-gallery .ng-cell .nova-textarea { width: 160px; }
.nova-gallery .ng-rows { width: 320px; max-width: 100%; }
.nova-gallery .ng-permission-row { display: flex; align-items: center; justify-content: space-between; gap: var(--nova-space-6); padding-top: var(--nova-space-4); color: var(--nova-text); }
.nova-gallery .ng-popover-stage { width: 100%; justify-content: center; }
.nova-gallery .ng-fill { flex: 1; }
.nova-gallery[data-nova-surface="glass"] nova-pane {
  background:
    radial-gradient(38% 32% at 12% 18%, color-mix(in srgb, var(--nova-accent) 55%, transparent), transparent 100%),
    radial-gradient(34% 36% at 88% 32%, color-mix(in srgb, var(--nova-danger) 55%, transparent), transparent 100%),
    radial-gradient(40% 34% at 28% 82%, color-mix(in srgb, var(--nova-success) 55%, transparent), transparent 100%),
    radial-gradient(36% 30% at 78% 88%, color-mix(in srgb, var(--nova-accent) 55%, transparent), transparent 100%),
    var(--nova-bg);
}
/* The cards are the glass: a thin tint and a lit top edge. No blur, which would trap popups. */
:root:not([data-nova-transparency="reduced"]):not([data-nova-contrast="high"]) .nova-gallery[data-nova-surface="glass"] nova-group {
  background: linear-gradient(135deg,
    color-mix(in srgb, var(--nova-text) 14%, transparent),
    color-mix(in srgb, var(--nova-text) 3%, transparent) 45%,
    color-mix(in srgb, var(--nova-text) 8%, transparent));
  border: 1px solid color-mix(in srgb, var(--nova-text) 18%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--nova-text) 30%, transparent), var(--nova-elevation-2);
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
          el('span', { class: 'nova-caption', style: 'font-weight:var(--nova-font-weight-selected)', text: 'Caption text - selected weight 500' }),
          el('span', { style: 'font-family:var(--nova-font-mono)', text: 'Mono text - 0O 1lI {} => --nova-font-mono' })))));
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
        cell('.nova-hover', el('nova-toggle', { class: 'nova-hover', 'aria-label': 'Gallery toggle forced hover' })),
        cell('.nova-pressed', el('nova-toggle', { class: 'nova-pressed', 'aria-label': 'Gallery toggle forced pressed' })),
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
        cell('type=password', el('nova-text-field', { type: 'password', value: '1234', 'aria-label': 'PIN field' })),
        cell('type=password reveal', el('nova-text-field', {
          type: 'password', value: 'hunter2', reveal: '', 'reveal-label': 'Show password', 'hide-label': 'Hide password', 'aria-label': 'Password field',
        })),
        cell('reveal, showing', el('nova-text-field', {
          type: 'password', value: 'hunter2', reveal: '', 'reveal-label': 'Show password', 'hide-label': 'Hide password', 'aria-label': 'Revealed password field',
          class: 'ng-revealed',
        }))),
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
        cell('type=month', el('nova-text-field', { type: 'month', 'aria-label': 'Month field' })),
        cell('type=week', el('nova-text-field', { type: 'week', value: '2026-W25', 'aria-label': 'Week field' }))));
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
          el('option', { value: '60', text: '1 hour' }))),
        cell('.nova-hover', el('nova-select', { class: 'nova-hover', 'aria-label': 'Hovered interval' },
          el('option', { value: '60', text: '1 hour' })))));
  }

  function steppersSection() {
    return group('steppers', 'Stepper', 'the field’s own arrow keys step too; change bubbles',
      state(
        cell('default', el('nova-stepper', { value: '2', min: '1', max: '32', step: '0.5', 'aria-label': 'Quota' })),
        cell('empty, min=1', el('nova-stepper', { min: '1', max: '32', step: '0.5', 'aria-label': 'Empty quota' })),
        cell('invalid', el('nova-stepper', { invalid: '', value: '40', min: '1', max: '32', 'aria-label': 'Over quota' })),
        cell('disabled', el('nova-stepper', { disabled: '', value: '2', 'aria-label': 'Disabled quota' })),
        cell('.nova-focus', el('nova-stepper', { class: 'nova-focus', value: '2', 'aria-label': 'Focused quota' })),
        cell('button .nova-hover', el('nova-stepper', {
          value: '2', 'aria-label': 'Stepper button hover sample', 'data-gallery-force-button': 'nova-hover',
        })),
        cell('button .nova-pressed', el('nova-stepper', {
          value: '2', 'aria-label': 'Stepper button pressed sample', 'data-gallery-force-button': 'nova-pressed',
        }))));
  }

  function fieldsSection() {
    const emailField = el('nova-field', { label: 'Email', error: 'Add an @ sign to the address.' },
      el('nova-text-field', { type: 'email', value: 'not-an-address', 'aria-label': 'Field email error' }));
    const email = emailField.querySelector('nova-text-field');
    email.addEventListener('input', () => {
      const value = email.value.trim();
      let error = null;
      if (value && !value.includes('@')) error = 'Add an @ sign to the address.';
      else if (value && !email.validity?.valid) error = 'Enter a complete email address, like name@example.com.';
      if (error) emailField.setAttribute('error', error);
      else emailField.removeAttribute('error');
    });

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
        emailField));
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
        cell('.nova-focus', el('nova-slider', { class: 'nova-focus', value: '60', min: '0', max: '100', 'aria-label': 'Focused zoom' })),
        cell('.nova-hover', el('nova-slider', { class: 'nova-hover', value: '60', min: '0', max: '100', 'aria-label': 'Hovered zoom' })),
        cell('.nova-pressed', el('nova-slider', { class: 'nova-pressed', value: '60', min: '0', max: '100', 'aria-label': 'Pressed zoom' }))));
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
    const hoverDismiss = el('nova-banner', {
      dismissible: '', 'data-gallery-dismiss-state': 'nova-hover', text: 'Hover the dismiss action.',
    });
    const focusDismiss = el('nova-banner', {
      dismissible: '', 'data-gallery-dismiss-state': 'nova-focus', text: 'Focus the dismiss action.',
    });
    return group('banners', 'Banner', 'variants from the token palette; dismiss bubbles',
      state(
        cell('info (default)', el('nova-banner', { text: 'A new version is available.' })),
        cell('variant="success"', el('nova-banner', { variant: 'success', text: 'Account created.' })),
        cell('variant="warning"', el('nova-banner', { variant: 'warning', dismissible: '', text: 'Storage is almost full.' })),
        cell('variant="danger"', el('nova-banner', { variant: 'danger', text: 'Sign-in failed.' }))),
      state(
        cell('dismissible + dismiss-label', el('nova-banner', { dismissible: '', 'dismiss-label': 'Close notice', text: 'Dismiss removes it and fires dismiss.' })),
        cell('dismiss button .nova-hover', hoverDismiss),
        cell('dismiss button .nova-focus', focusDismiss)));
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
          el('nova-crumb', { value: 'charlie', text: 'Charlie', current: '' })))),
      state(
        cell('.nova-hover', el('nova-breadcrumb', { 'aria-label': 'Hovered breadcrumb' },
          el('nova-crumb', { value: '/home', text: 'Home', class: 'nova-hover' }),
          el('nova-crumb', { value: '/home/documents', text: 'Documents', current: '' }))),
        cell('.nova-focus', el('nova-breadcrumb', { 'aria-label': 'Focused breadcrumb' },
          el('nova-crumb', { value: '/home', text: 'Home', class: 'nova-focus' }),
          el('nova-crumb', { value: '/home/documents', text: 'Documents', current: '' })))));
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

  // Rows with a label draw their own text column and name the control
  // inside; the slider row shows a description that follows the control.
  function rowsSection() {
    const zoom = el('nova-slider', { min: '50', max: '150', value: '100' });
    const zoomRow = el('nova-row', { label: 'Default zoom', description: '100%' }, zoom);
    zoom.addEventListener('input', () => { zoomRow.description = `${zoom.value}%`; });
    const readout = el('span', { class: 'nova-caption', 'data-rows-readout': '', text: 'Toggle the switch to hear its name.' });
    const wifi = el('nova-toggle', { checked: '' });
    wifi.addEventListener('change', () => {
      readout.textContent = `"${wifi.closest('nova-row').label}" is ${wifi.checked ? 'on' : 'off'}`;
    });
    return group('rows', 'Labelled rows', 'label and description on nova-row; the row names its control',
      state(cell('a nova-group of rows', el('nova-group', { class: 'ng-rows', 'aria-label': 'Preferences' },
        el('nova-row', { label: 'Wi-Fi', description: 'Connect to wireless networks' }, wifi),
        el('nova-row', { label: 'Homepage', description: 'Opened in every new tab' },
          el('nova-text-field', { value: 'https://example.test' })),
        el('nova-row', { label: 'Search engine', description: 'A control too wide for the row drops below the text' },
          el('nova-select', {},
            ...['DuckDuckGo', 'Startpage', 'Brave Search', 'Kagi', 'Bing', 'Google'].map(name => el('option', { value: name, text: name })))),
        zoomRow,
        el('nova-row', { label: 'Manage accounts', description: 'Add or remove users', action: '' }, el('span', { text: '3 users' }))))),
      state(cell('what the row announces', readout)));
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
    const bottomSheet = el('nova-sheet', { heading: 'Export', placement: 'bottom' },
      el('nova-button', { variant: 'primary', text: 'Save as PDF' }));
    const bottomTrigger = el('nova-button', { text: 'Open bottom sheet' });
    bottomTrigger.addEventListener('click', () => bottomSheet.setAttribute('open', ''));
    bottomSheet.addEventListener('close', () => bottomSheet.removeAttribute('open'));
    return group('sheets', 'Sheet', 'Escape, backdrop and the close button all dispatch close',
      el('div', { class: 'ng-sheet-demo' }, trigger, sheet),
      el('div', { class: 'ng-sheet-demo' }, bottomTrigger, bottomSheet),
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

  // os.find-bar is a shell library, not a kit element: it searches the whole
  // window, exactly as Ctrl+F does.
  function findBarSection() {
    const title = 'os.find-bar: one per window; Enter and Shift+Enter step, Escape closes';
    if (!window.NovaFind) {
      return group('find-bar', 'Find bar', title,
        state(cell('os.find-bar not loaded in this host — NovaFind is undefined')));
    }
    const trigger = el('nova-button', { text: 'Find in window' });
    trigger.addEventListener('click', () => window.NovaFind.open(trigger));
    return group('find-bar', 'Find bar', title, state(cell('NovaFind.open(element), or Ctrl+F', trigger)));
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
          el('nova-tab', { value: 'two', text: 'Two', class: 'nova-hover' }))),
        cell('.nova-pressed', el('nova-tabs', { 'aria-label': 'Pressed view' },
          el('nova-tab', { value: 'one', text: 'One', selected: '' }),
          el('nova-tab', { value: 'two', text: 'Two', class: 'nova-pressed' })))));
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
          el('nova-list-item', { text: 'Devices' }))),
        cell('multi-select: Ctrl/Cmd or Shift+click', el('nova-list', { 'multi-select': '', 'aria-label': 'Files' },
          el('nova-list-item', { value: 'a', selected: '', text: 'a.txt' }),
          el('nova-list-item', { value: 'b', selected: '', text: 'b.txt' }),
          el('nova-list-item', { value: 'c', text: 'c.txt' })))));
  }

  function segmentedSection() {
    const segment = (value, text, extra = {}) => el('nova-segment', { value, text, ...extra });
    const single = state(
      cell('selected and disabled', el('nova-segmented', {},
        segment('day', 'Day'), segment('week', 'Week', { selected: '' }),
        segment('month', 'Month'), segment('year', 'Year', { disabled: '' }))),
      cell('forced states', el('nova-segmented', {},
        segment('hover', 'Hover', { class: 'nova-hover' }),
        segment('focus', 'Focus', { class: 'nova-focus' }),
        segment('pressed', 'Pressed', { class: 'nova-pressed' }))));
    const chips = state(
      cell('multiple: toggle chips', el('nova-segmented', { multiple: '', 'aria-label': 'Repeat on' },
        segment('mon', 'Mon', { selected: '' }), segment('tue', 'Tue'), segment('wed', 'Wed', { selected: '' }),
        segment('thu', 'Thu'), segment('fri', 'Fri', { disabled: '' }))),
      cell('multiple: forced states', el('nova-segmented', { multiple: '', 'aria-label': 'Forced chip states' },
        segment('hover', 'Hover', { class: 'nova-hover' }),
        segment('focus', 'Focus', { class: 'nova-focus' }),
        segment('selected', 'Pressed', { selected: '', class: 'nova-pressed' }))));
    return group('segmented', 'Segmented control', 'radiogroup; value follows the selected segment. multiple: toggle chips', single, chips);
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
          el('nova-radio', { value: 'checked', checked: '', text: 'Checked' })))));
  }

  const SWATCH_COLORS = ['#58a6ff', '#3fb950', '#d29922', '#f85149', '#bc8cff'];

  // A picker over the sample colours; `onThird` marks the middle swatch.
  const swatchRow = (pickerAttributes = {}, onThird = {}) => el('nova-swatch-picker', { 'aria-label': 'Accent colour', ...pickerAttributes },
    ...SWATCH_COLORS.map((color, index) => el('nova-swatch', { value: color, label: color, ...(index === 2 ? onThird : {}) })));

  function swatchesSection() {
    return group('swatches', 'Swatch picker', 'radiogroup of colours; value follows the checked swatch',
      state(
        cell('checked and disabled', swatchRow({}, { checked: '' }), swatchRow({}, { checked: '', disabled: '' })),
        cell('sizes', swatchRow({ size: 'small', 'aria-label': 'Small swatches' }, { checked: '' }),
          swatchRow({ size: 'large', 'aria-label': 'Large swatches' }, { checked: '' }))),
      state(
        cell('forced states', el('nova-swatch-picker', { 'aria-label': 'Forced states' },
          el('nova-swatch', { value: '#58a6ff', label: 'Hover', class: 'nova-hover' }),
          el('nova-swatch', { value: '#3fb950', label: 'Focus', class: 'nova-focus' }),
          el('nova-swatch', { value: '#d29922', label: 'Checked', checked: '' }))),
        cell('disabled picker', swatchRow({ disabled: '' }, { checked: '' })),
        cell('justify=center', swatchRow({ justify: 'center', style: 'width: 220px' }, { checked: '' }))));
  }

  function menusSection() {
    return group('menus', 'Action menu', 'click to open; Escape, scrolling or an outside click closes',
      state(
        cell('markup items', el('nova-menu', { label: 'Actions', 'aria-label': 'Actions' },
          el('nova-menu-item', { value: 'rename', text: 'Rename…' }),
          el('nova-menu-item', { value: 'copy', text: 'Copy' }),
          el('nova-menu-item', { value: 'delete', disabled: '', text: 'Delete' }))),
        cell('property items; closed until triggered', (() => {
          const menu = el('nova-menu', { label: 'More actions', 'aria-label': 'More actions' });
          menu.items = [
            { label: 'Rename…', value: 'rename' },
            { label: 'Copy', value: 'copy' },
            'separator',
            { label: 'Delete', value: 'delete', disabled: true },
          ];
          return menu;
        })()),
        cell('submenu and shortcut label', el('nova-menu', { label: 'File actions', 'aria-label': 'File actions' },
          el('nova-menu-item', { value: 'save', shortcut: 'Mod+S', text: 'Save' }),
          el('nova-menu-item', { text: 'Export' },
            el('nova-menu-item', { value: 'pdf', text: 'PDF' }),
            el('nova-menu-item', { value: 'text', text: 'Plain text' }))))));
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
        })),
        cell('.nova-hover', el('nova-file-drop', {
          label: 'Forced hover', hint: 'Pointer state specimen', class: 'nova-hover',
          'aria-label': 'Forced hover file drop',
        })),
        cell('.nova-focus', el('nova-file-drop', {
          label: 'Forced focus', hint: 'Keyboard state specimen', class: 'nova-focus',
          'aria-label': 'Forced focus file drop',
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

  function chipsSection() {
    return group('chips', 'Chips and tag input', 'chips toggle; Enter or a comma adds a tag',
      state(
        cell('nova-chip-group', el('nova-chip-group', { 'aria-label': 'Filters' },
          el('nova-chip', { value: 'images', selected: '', text: 'Images' }),
          el('nova-chip', { value: 'video', text: 'Video' }),
          el('nova-chip', { value: 'audio', disabled: '', text: 'Audio' }))),
        cell('forced states', el('nova-chip-group', { 'aria-label': 'Forced chip states' },
          el('nova-chip', { value: 'hover', class: 'nova-hover', text: 'Hover' }),
          el('nova-chip', { value: 'focus', class: 'nova-focus', text: 'Focus' })))),
      state(
        cell('empty', el('nova-tag-input', { 'aria-label': 'Empty tags', placeholder: 'Add a tag' })),
        cell('with values', el('nova-tag-input', { 'aria-label': 'Tags', value: '["design","docs"]' })),
        cell('disabled', el('nova-tag-input', { 'aria-label': 'Disabled tags', value: '["locked"]', disabled: '' }))));
  }

  function wizardSection() {
    const name = el('nova-text-field', { 'aria-label': 'Project name', placeholder: 'Project name' });
    const readout = el('span', { class: 'nova-caption', 'aria-live': 'polite', text: 'Next is blocked until the name is filled in.' });
    const wizard = el('nova-wizard', { 'finish-label': 'Create', style: 'width:280px' },
      el('nova-wizard-step', { heading: 'Name' }, name),
      el('nova-wizard-step', { heading: 'Confirm', text: 'Ready to create.' }));
    wizard.addEventListener('beforenext', event => {
      if (event.detail.index !== 0 || name.value.trim()) return;
      event.preventDefault();
      readout.textContent = 'Enter a name first.';
    });
    wizard.addEventListener('stepchange', event => { readout.textContent = `stepchange: ${event.detail.index}`; });
    wizard.addEventListener('finish', () => { readout.textContent = 'finish'; });
    return group('wizard', 'Wizard', 'one step at a time; cancel beforenext to block',
      state(cell('nova-wizard', wizard), cell('last event', readout)));
  }

  function skeletonSection() {
    const shape = attributes => el('nova-skeleton', { 'aria-hidden': 'true', ...attributes });
    return group('skeleton', 'Skeleton', 'placeholder while content loads; the container carries aria-busy',
      el('div', { class: 'ng-fill', 'aria-busy': 'true' },
        cell('shape="circle"', shape({ shape: 'circle' })),
        cell('default line', shape({ style: 'width:200px' })),
        cell('shape="block"', shape({ shape: 'block', style: 'width:200px' }))));
  }

  function desktopSections() {
    const item = (value, text) => el('nova-menu-item', { value, text });
    const button = text => el('nova-button', { text });
    const grid = el('nova-grid-view', { 'multi-select': '', 'aria-label': 'Folders', style: 'width:420px' },
      ...['Photos', 'Music', 'Documents'].map(name => el('div', { value: name, text: name })));
    const anchor = el('nova-button', { id: 'ng-teach-anchor', text: 'Show tip' });
    const tip = el('nova-teaching-tip', { target: '#ng-teach-anchor', heading: 'Find anything', text: 'Type to search your files.' });
    // Closed until asked: an open tip is fixed to the window and would cover other sections.
    anchor.addEventListener('click', () => tip.setAttribute('open', ''));
    return [
      group('commands', 'Command and menu bars', 'overflow and arrow keys',
        state(cell('nova-menu-bar', el('nova-menu-bar', { 'aria-label': 'Application' },
          el('nova-menu', { label: 'File' }, item('new', 'New'), item('open', 'Open')),
          el('nova-menu', { label: 'Edit' }, item('copy', 'Copy'))))),
        state(cell('nova-command-bar, narrow', el('nova-command-bar', { 'aria-label': 'Files', style: 'width:260px' },
          button('New folder'), button('Upload'), button('Rename'), button('Delete')))),
        state(
          cell('nova-toggle-button', el('nova-toggle-button', { text: 'Bold' })),
          cell('pressed', el('nova-toggle-button', { pressed: '', text: 'Italic' })),
          cell('nova-split-button', el('nova-split-button', { label: 'Save' }, item('as', 'Save as'))))),
      group('grid-view', 'Grid view', 'click, Ctrl-click or Space to select', state(grid)),
      group('pickers', 'Calendar and color pickers', 'always visible',
        state(
          cell('nova-calendar-view', el('nova-calendar-view', { value: '2027-01-14', 'aria-label': 'Date' })),
          cell('nova-color-picker', el('nova-color-picker', { value: '#58a6ff', 'aria-label': 'Color' })))),
      group('extras', 'Ring, rating, pips and teaching tip', '',
        state(
          cell('nova-progress-ring', el('nova-progress-ring', { value: '65', 'aria-label': 'Upload' })),
          cell('nova-rating', el('nova-rating', { value: '3', 'aria-label': 'Rating' })),
          cell('nova-pips-pager', el('nova-pips-pager', { count: '5', selected: '1', 'aria-label': 'Pages' })),
          cell('nova-teaching-tip', anchor, tip))),
    ];
  }

  function layoutPanelSections() {
    const demo = (name, markup) => {
      const host = el('div', { style: 'width:100%' });
      host.innerHTML = markup;
      // These layouts react to their own width, so the row must not shrink-wrap them.
      const row = state(host);
      row.firstElementChild.style.flex = '1';
      // Showing the detail is the app's job; without it the narrow layout never leaves the list.
      const listDetail = host.querySelector('nova-list-detail');
      // Not `select`: the list stays silent when the row is already selected.
      const openDetail = event => {
        if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
        if (event.target.closest('nova-list-item')) listDetail.setAttribute('show-detail', '');
      };
      listDetail?.addEventListener('click', openDetail);
      listDetail?.addEventListener('keydown', openDetail);
      listDetail?.addEventListener('back', () => listDetail.removeAttribute('show-detail'));
      return group(name, name, '', row);
    };
    return [
      demo('tile-grid', "<nova-tile-grid columns=\"1fr 2fr 1fr\">\n  <nova-card row-span=\"2\">Tall</nova-card>\n  <nova-card col-span=\"2\">Wide</nova-card>\n  <nova-card>One</nova-card>\n  <nova-card>Two</nova-card>\n</nova-tile-grid>"),
      demo('adaptive', "<nova-adaptive breakpoint=\"500\">\n  <span show-when=\"wide\">Wide view</span>\n  <span show-when=\"narrow\">Narrow view</span>\n</nova-adaptive>"),
      demo('navigation-view', "<nova-navigation-view>\n  <nova-sidebar aria-label=\"Sections\">\n    <nova-list-item value=\"home\" icon=\"\u2302\" selected>Home</nova-list-item>\n    <nova-list-item value=\"files\" icon=\"\u25a4\">Files</nova-list-item>\n  </nova-sidebar>\n  <div>Content</div>\n</nova-navigation-view>"),
      demo('list-detail', "<nova-list-detail>\n  <nova-list aria-label=\"Mail\">\n    <nova-list-item value=\"a\" selected>Invoice</nova-list-item>\n  </nova-list>\n  <div>Message body</div>\n</nova-list-detail>"),
      demo('dock', "<nova-dock style=\"height:140px\">\n  <strong slot=\"header\">Header</strong>\n  <p>Scrolling content</p>\n  <small slot=\"footer\">Footer</small>\n</nova-dock>"),
      demo('canvas', "<nova-canvas style=\"height:100px\">\n  <nova-button x=\"10\" y=\"10\">A</nova-button>\n  <nova-button x=\"90\" y=\"50\">B</nova-button>\n  <nova-button x=\"110\" y=\"60\" z=\"1\" solid>Solid, on top</nova-button>\n</nova-canvas>"),
      demo('viewbox', "<nova-viewbox style=\"height:90px\">\n  <strong>Scale to fit</strong>\n</nova-viewbox>"),
      demo('relative-panel', "<nova-relative-panel style=\"height:110px\">\n  <nova-button id=\"rp-a\">First</nova-button>\n  <nova-button right-of=\"rp-a\">Right of first</nova-button>\n  <nova-button below=\"rp-a\">Below first</nova-button>\n  <nova-button align-right align-bottom>Corner</nova-button>\n</nova-relative-panel>"),
    ];
  }

  function edgeCasesSection() {
    const table = el('nova-data-table', { 'aria-label': 'Boundary values table', 'row-height': '32' });
    table.columns = [
      { key: 'name', label: 'Name', sortable: true },
      { key: 'value', label: 'Value', sortable: true, align: 'right' },
      { key: 'note', label: 'Notes' },
    ];
    table.items = [
      { name: 'Empty', value: '', note: 'empty string' },
      { name: 'Zero', value: 0, note: 'zero is a value' },
      { name: 'Unicode', value: 42, note: '日本語 · العربية · 🪐' },
      { name: 'Long content', value: Number.MAX_SAFE_INTEGER, note: 'A deliberately long cell value checks truncation and overflow behavior.' },
    ];
    const emptyTable = el('nova-data-table', { 'aria-label': 'Empty table', 'row-height': '32' });
    emptyTable.columns = [{ key: 'name', label: 'Name' }, { key: 'status', label: 'Status' }];
    emptyTable.items = [];
    const tree = el('nova-tree', { 'aria-label': 'Deep and empty branches' });
    tree.items = [
      { id: 'root', label: 'Long root label '.repeat(5), expanded: true, children: [
        { id: 'branch', label: 'Branch with a single child', expanded: true, children: [
          { id: 'leaf', label: 'Deep leaf' },
        ] },
        { id: 'empty-branch', label: 'Empty branch', children: [] },
      ] },
    ];
    tree.selectedIds = ['leaf', 'missing-id'];

    return group('edge-cases', 'Edge-case lab', 'boundary values, long content, empty data, narrow layouts and native validation',
      el('div', { class: 'ng-edge-cases' },
        el('div', { class: 'ng-edge-row' },
          cell('long label + busy + disabled', el('nova-button', { busy: '', disabled: '', text: 'Saving an unusually long document title…' })),
          cell('required + pattern mismatch', el('nova-text-field', {
            required: '', pattern: '[A-Z]{3}-[0-9]{4}', value: 'bad', invalid: '',
            'aria-label': 'Pattern boundary example',
          })),
          cell('maxlength does not truncate scripted values', el('nova-text-field', {
            maxlength: '4', value: 'Value longer than maxlength', 'aria-label': 'Long scripted value',
          })),
          cell('empty required option', el('nova-select', { required: '', 'aria-label': 'Required empty selection' },
            el('option', { value: '', text: 'Choose one…' }),
            el('option', { value: 'only', text: 'Only available option' })))),
        el('div', { class: 'ng-edge-row' },
          cell('numeric minimum / maximum / step', el('nova-stepper', {
            min: '0', max: '1', step: '0.1', value: '1', 'aria-label': 'Fractional upper bound',
          })),
          cell('zero-width slider range', el('nova-slider', {
            min: '50', max: '50', value: '50', 'aria-label': 'Zero-width slider range',
          })),
          cell('progress clamps below and above range', el('div', { class: 'ng-edge-cases' },
            el('nova-progress', { value: '-20', 'aria-label': 'Progress below range' }),
            el('nova-progress', { value: '140', 'aria-label': 'Progress above range' }))),
          cell('disabled drop target', el('nova-file-drop', {
            label: 'Unavailable upload', hint: 'Disabled drop target', accept: '.png', disabled: '',
            'aria-label': 'Disabled upload',
          }))),
        el('div', { class: 'ng-edge-row' },
          cell('empty result set', emptyTable),
          cell('empty selection starts unselected', el('nova-list', { 'aria-label': 'Empty list' })),
          cell('deep tree + stale selected id', tree)),
        el('div', { class: 'ng-edge-row' },
          cell('empty, zero, Unicode and extreme values', table),
          cell('long wrapping content', el('nova-card', {},
            el('div', { class: 'nova-title', text: 'Long content boundary' }),
            el('p', { text: 'A long unbroken token that should not force the gallery or its containing card wider than the viewport: ' + 'extraordinary'.repeat(12) }),
            el('p', { text: 'Mixed direction and Unicode: مرحبا بالعالم · こんにちは · 👩🏽‍🚀' }))))));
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
          el('nova-button', { text: '9' }), el('nova-button', { text: '÷' })))),
      state(
        cell('nova-page max-width centered padding', el('nova-page', {
          'max-width': '220', centered: '', padding: 'tight',
        }, el('nova-card', { text: 'Constrained page content' }))),
        cell('nova-scroll axis="vertical"', el('nova-scroll', {
          height: '88', axis: 'vertical', padding: 'tight',
        }, el('nova-vstack', { gap: 'tight' }, ...tiles('One', 'Two', 'Three', 'Four'))))));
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

    const table = el('nova-data-table', {
      'row-height': '28', 'aria-label': 'Sortable file table', 'data-gallery-force-sort': '',
    });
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
        cell('nova-data-table: sortable headers, 200 rows (forced focus style)', table),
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

    const tags = el('nova-combobox', {
      multiple: '', placeholder: 'Add recipients…', 'aria-label': 'Recipients',
      'data-gallery-force-remove': 'nova-focus',
    });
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
        cell('multiple pills (forced focus style only)', el('div', { class: 'ng-combobox-row' }, tags, tagReadout)),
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
    const undoable = el('nova-button', { text: 'Toast with action' });
    // The toast takes focus with it when it goes, so hand focus back to the trigger.
    undoable.addEventListener('click', () => toastKit()?.createNovaToast?.({
      message: 'File deleted.', actionLabel: 'Undo', onAction: () => undoable.querySelector('button')?.focus(),
    }));
    // A statically rendered toast shows the element itself (and exercises
    // createNovaToast once the kit resolves, so the coverage guard sees it).
    const spec = el('nova-toast', {
      variant: 'warning', duration: '0', 'data-gallery-force-close': 'nova-focus',
    },
      el('span', { text: 'Storage is almost full.' }));
    // Tooltips: for= anchors the hint to the button; delay is optional.
    const save = el('nova-button', { id: 'ng-tip-save', text: 'Save' });
    const saveTip = el('nova-tooltip', { for: 'ng-tip-save', text: 'Saves the draft to the journal.' });
    const undo = el('nova-button', { id: 'ng-tip-undo', text: 'Undo' });
    const undoTip = el('nova-tooltip', { for: 'ng-tip-undo', delay: '0', placement: 'bottom', text: 'Reverts the last edit (no delay).' });

    const node = group('feedback', 'Toasts and tooltips', 'floating feedback: a timed stack and hover/focus hints',
      state(
        cell('createNovaToast', el('div', { class: 'ng-feedback-row' }, info, success, pinned, undoable)),
        cell('nova-toast element (open, duration=0)', spec),
        cell('nova-tooltip on hover or focus', el('div', { class: 'ng-tip-host' }, save, saveTip, undo, undoTip))));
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

  function platformSection() {
    const readout = el('span', { class: 'nova-caption', role: 'status', text: 'events report here' });
    const report = text => { readout.textContent = text; };

    const sheet = el('nova-sheet', { placement: 'bottom', detents: '0.4 0.9', heading: 'Detents' },
      el('span', { text: 'Drag the grabber, or focus it and use the arrows.' }));
    sheet.addEventListener('close', () => sheet.removeAttribute('open'));
    sheet.addEventListener('detentchange', event => report(`detent ${event.detail.detent}`));
    const openSheet = el('nova-button', { text: 'Open detent sheet' });
    openSheet.addEventListener('click', () => sheet.setAttribute('open', ''));

    const carousel = el('nova-carousel', { 'aria-label': 'Gallery carousel', style: 'width:280px' },
      ...['One', 'Two', 'Three'].map(name => el('nova-card', { text: `Slide ${name}` })));
    carousel.addEventListener('change', event => report(`slide ${event.detail.selected + 1}`));

    const recorder = el('nova-hotkey-recorder', { value: 'ctrl+shift+k', 'aria-label': 'Quick search shortcut' });
    recorder.addEventListener('change', event => report(`shortcut ${event.detail.value || 'cleared'}`));

    const picker = el('nova-emoji-picker', {});
    picker.addEventListener('pick', event => report(`picked ${event.detail.emoji}`));

    const names = ['Ada', 'Alan', 'Barbara', 'Dennis', 'Grace', 'Ken', 'Linus', 'Margaret', 'Radia', 'Tim'];
    const list = el('div', { id: 'ng-index-list', style: 'height:300px;overflow:auto;width:160px' },
      ...names.map(name => el('div', { 'data-index-letter': name[0], style: 'padding:8px', text: name })));
    const scrubber = el('nova-index-scrubber', { for: 'ng-index-list', style: 'height:300px' });

    const fabHost = el('div', { style: 'position:relative;width:240px;height:100px' },
      el('nova-fab', { label: 'New note', extended: '' }), el('nova-fab', { label: 'Add', position: 'start' }));

    return group('platform', 'Platform pieces', 'sheet detents, carousel, hotkey recorder, emoji picker, index scrubber, FAB',
      state(cell('nova-sheet detents', openSheet, sheet), cell('nova-carousel', carousel)),
      state(cell('nova-hotkey-recorder', recorder), cell('nova-fab', fabHost)),
      state(cell('nova-emoji-picker', picker), cell('nova-index-scrubber', el('div', { style: 'display:flex;gap:8px' }, list, scrubber)), readout));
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
    const disposers = [];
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
      ...historyAndGestureDemos(kit, last, disposers),
      desktopDemos(kit, last, disposers),
      state(el('span', { class: 'nova-caption', text: 'Last helper event:' }), last));
    return () => disposers.forEach(dispose => dispose());
  }

  function desktopDemos(kit, last, disposers) {
    const keep = helper => {
      disposers.push(() => helper.destroy());
      return helper;
    };
    const names = ['Reports', 'Recipes', 'Music'];
    const files = el('nova-list', { 'multi-select': '', 'aria-label': 'Desktop demo files', style: 'width:220px' },
      ...names.map(name => el('nova-list-item', { value: name, text: name })));
    keep(kit.createNovaQuickLook(files, row => el('p', { text: `Preview of ${row.textContent}` })));
    const inspector = keep(kit.createNovaInspector(items => ({
      title: `${items.length} selected`,
      fields: [{ label: 'Names', value: items.join(', ') }],
    })));
    files.addEventListener('select', event => inspector.update(event.detail.values));

    const band = el('div', { class: 'ng-box', style: 'width:220px;height:120px;display:flex;gap:16px;padding:16px' },
      ...tiles('A', 'B', 'C'));
    keep(kit.createNovaRubberBand(band, { onChange: items => { last.textContent = `Rubber band: ${items.length} selected`; } }));

    const icon = el('nova-button', { text: 'Right-click for jump list' });
    keep(kit.createNovaJumpList(icon, {
      recent: () => names.map(name => ({ label: name, action: () => { last.textContent = `Open ${name}`; } })),
      tasks: [{ label: 'New window', action: () => { last.textContent = 'New window'; } }],
    }));
    const hover = el('nova-button', { text: 'Hover for details' });
    keep(kit.createNovaHoverCard(hover, () => el('p', { text: 'Reports, 12 items' })));

    return state(
      cell('Type a name, or Space to preview', files),
      cell('createNovaInspector', inspector.element),
      cell('createNovaRubberBand: drag from empty space', band),
      cell('createNovaJumpList', icon),
      cell('createNovaHoverCard', hover));
  }

  function historyAndGestureDemos(kit, last, disposers) {
    const report = message => { last.textContent = message; };
    const keep = helper => {
      disposers.push(() => helper.destroy());
      return helper;
    };

    let count = 0;
    const counter = el('span', { text: '0' });
    const show = () => { counter.textContent = String(count); };
    const history = kit.createNovaUndoStack();
    const add = el('nova-button', { text: 'Add one' });
    add.addEventListener('click', () => {
      count += 1;
      show();
      history.push({ label: 'Add one', undo: () => { count -= 1; show(); }, redo: () => { count += 1; show(); } });
    });
    const undo = el('nova-button', { text: 'Undo' });
    undo.addEventListener('click', () => history.undo());
    const redo = el('nova-button', { text: 'Redo' });
    redo.addEventListener('click', () => history.redo());
    // Bound to the box, not the document, so the gallery never steals Mod+Z from the shell.
    const historyBox = el('div', { class: 'ng-box ng-feedback-row', role: 'group', tabindex: '0', 'aria-label': 'Undo demo' },
      add, undo, redo, counter);
    keep(kit.createNovaShortcut('Mod+Z', event => { event.preventDefault(); history.undo(); }, { target: historyBox }));
    keep(kit.createNovaShortcut('Mod+Shift+Z', event => { event.preventDefault(); history.redo(); }, { target: historyBox }));

    const pressTarget = el('nova-button', { text: 'Hold or right-click me' });
    keep(kit.createNovaLongPress(pressTarget, () => report('createNovaLongPress fired')));

    const swipeRow = el('div', { class: 'ng-box', style: 'width:220px', text: 'Swipe or right-click me' });
    keep(kit.createNovaSwipeActions(swipeRow, [
      { label: 'Archive', action: () => report('Swipe: Archive') },
      { label: 'Delete', variant: 'danger', action: () => report('Swipe: Delete') },
    ]));

    const scroller = el('div', { class: 'ng-box', style: 'height:110px;width:220px;overflow:auto' }, ...tiles('One', 'Two', 'Three'));
    let refreshTimer = null;
    const refresh = () => new Promise(resolve => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { report('createNovaPullToRefresh: refreshed'); resolve(); }, 800);
    });
    keep(kit.createNovaPullToRefresh(scroller, refresh));
    disposers.push(() => clearTimeout(refreshTimer));

    return [
      state(cell('createNovaUndoStack + createNovaShortcut (Mod+Z, Mod+Shift+Z while focused)', historyBox)),
      state(
        cell('createNovaLongPress', pressTarget),
        cell('createNovaSwipeActions', swipeRow),
        cell('createNovaPullToRefresh (pull, F5 or Ctrl+R)', scroller)),
    ];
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
    const demoStatus = el('span', { class: 'nova-caption', 'aria-live': 'polite', 'data-demo-status': '' });
    const demoButton = el('nova-button', { text: 'Launch complete app demo' });
    demoButton.addEventListener('click', () => {
      try {
        openDemoApp();
        demoStatus.textContent = 'Demo app launched.';
      } catch (error) {
        demoStatus.textContent = `Demo app could not launch: ${error?.message || error}`;
      }
    });
    const mailButton = el('nova-button', { text: 'Launch mail app', 'data-mail-launch': '' });
    mailButton.addEventListener('click', () => {
      try {
        openMailApp();
        demoStatus.textContent = 'Mail app launched.';
      } catch (error) {
        demoStatus.textContent = `Mail app could not launch: ${error?.message || error}`;
      }
    });
    const settingsButton = el('nova-button', { text: 'Launch settings app', 'data-settings-launch': '' });
    settingsButton.addEventListener('click', () => {
      try {
        openSettingsApp();
        demoStatus.textContent = 'Settings app launched.';
      } catch (error) {
        demoStatus.textContent = `Settings app could not launch: ${error?.message || error}`;
      }
    });
    const calendarButton = el('nova-button', { text: 'Launch calendar app', 'data-calendar-launch': '' });
    calendarButton.addEventListener('click', () => {
      try {
        openCalendarApp();
        demoStatus.textContent = 'Calendar app launched.';
      } catch (error) {
        demoStatus.textContent = `Calendar app could not launch: ${error?.message || error}`;
      }
    });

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
        surface,
        demoButton,
        mailButton,
        settingsButton,
        calendarButton,
        demoStatus));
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
      if (surface.value === 'glass') content.dataset.novaSurface = 'glass';
      else delete content.dataset.novaSurface;
    });

    for (const section of [flagGroup, tokensSection(), buttonsSection(), togglesSection(), checkboxesSection(),
      textFieldsSection(), selectsSection(), comboboxSection(), steppersSection(), slidersSection(), fieldsSection(),
      listsSection(), segmentedSection(), chipsSection(), radiosSection(), swatchesSection(), menusSection(), fileDropSection(), progressSection(),
      spinnersSection(), skeletonSection(), badgesSection(),
      avatarsSection(), bannersSection(), emptyStatesSection(), sheetsSection(), findBarSection(), tabsSection(),
      disclosuresSection(), ...desktopSections(), wizardSection(), navsSection(), modalsSection(), popoversSection(), feedbackSection(),
      breadcrumbsSection(), cardsSection(), rowsSection(), inputsSection(), layoutSection(), stacksSection(),
      layoutWorkletSection(), splitSection(), platformSection(), ...layoutPanelSections(), dataSection(), interactionsSection(), formsSection(),
      edgeCasesSection(), variableListSection(), helpersSection(), paletteSection(), chartsSection(), richTextSection(), iconsSection()]) {
      pane.append(section);
      sections.push(section);
    }
    // The "showing" password specimen starts revealed; the fields exist
    // only once their sections are in the pane.
    pane.querySelectorAll('.ng-revealed').forEach(field => { field.revealed = true; });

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
      if (kit && helpers) {
        const dispose = helpers.__fillHelpers(kit);
        windowState?.cleanups?.push(dispose);
      }
      // The feedback and palette sections use the same resolved kit; the
      // toast buttons read it lazily through window.NovaUI so the demos
      // work in both the fixture host and a real app page.
      if (kit) window.NovaUI = kit;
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
    for (const host of pane.querySelectorAll('[data-gallery-force-button]')) {
      const stateName = host.getAttribute('data-gallery-force-button');
      host.querySelector('button')?.classList.add(stateName);
    }
    for (const host of pane.querySelectorAll('[data-gallery-dismiss-state]')) {
      const stateName = host.getAttribute('data-gallery-dismiss-state');
      host.querySelector('button[data-nova-dismiss]')?.classList.add(stateName);
    }
    for (const host of pane.querySelectorAll('[data-gallery-force-remove]')) {
      const stateName = host.getAttribute('data-gallery-force-remove');
      host.querySelector('.nova-combobox-pill-remove')?.classList.add(stateName);
    }
    for (const host of pane.querySelectorAll('[data-gallery-force-close]')) {
      const stateName = host.getAttribute('data-gallery-force-close');
      host.querySelector('.nova-toast-close')?.classList.add(stateName);
    }
    for (const table of pane.querySelectorAll('nova-data-table[data-gallery-force-sort]')) {
      queueMicrotask(() => table.querySelector('.nova-table-columnheader button:not(:disabled)')?.classList.add('nova-focus'));
    }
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

  function demoAppInit(content, windowState = {}) {
    const controller = new AbortController();
    const signal = controller.signal;
    const rows = [
      { title: 'Review onboarding flow', owner: 'Ada', status: 'In progress' },
      { title: 'Ship responsive dashboard', owner: 'Grace', status: 'Done' },
      { title: 'Check keyboard navigation', owner: 'Linus', status: 'Todo' },
    ];
    let activeFilter = 'all';
    const filterRows = () => {
      if (activeFilter === 'assigned') return rows.filter(row => row.owner === 'Ada');
      if (activeFilter === 'completed') return rows.filter(row => row.status === 'Done');
      if (activeFilter === 'archived') return [];
      return rows;
    };
    const root = el('nova-vstack', {
      class: 'nova-app', height: '100%', gap: '0', container: '',
    });
    const table = el('nova-data-table', {
      selectable: '', 'row-height': '36', 'aria-label': 'Demo tasks',
    });
    table.columns = [
      { key: 'title', label: 'Task', sortable: true },
      { key: 'owner', label: 'Owner', sortable: true },
      { key: 'status', label: 'Status', sortable: true },
    ];
    table.items = rows;
    const count = el('span', { class: 'nova-title', text: String(rows.length), 'data-task-count': '' });
    const status = el('span', { class: 'nova-caption', text: 'Ready. Add a task to try validation and live updates.', 'aria-live': 'polite', 'data-app-status': '' });
    const title = el('nova-text-field', {
      placeholder: 'Task title', required: '', maxlength: '80', 'aria-label': 'New task title',
    });
    const owner = el('nova-select', { 'aria-label': 'Task owner' },
      el('option', { value: 'Ada', text: 'Ada' }),
      el('option', { value: 'Grace', text: 'Grace' }),
      el('option', { value: 'Linus', text: 'Linus' }));
    const add = el('nova-button', { variant: 'primary', text: 'Add task' });
    const form = el('form', {},
      el('nova-vstack', { gap: 'normal' },
        el('nova-field', { label: 'Task title' }, title),
        el('nova-field', { label: 'Owner' }, owner),
        el('nova-hstack', { justify: 'end' }, add)));
    const addTask = () => {
      if (!title.checkValidity() || !title.value.trim()) {
        title.invalid = true;
        title.reportValidity();
        status.textContent = 'Enter a task title before adding it.';
        title.focus();
        return;
      }
      title.invalid = false;
      rows.unshift({ title: title.value.trim(), owner: owner.value, status: 'Todo' });
      table.items = [...filterRows()];
      count.textContent = String(rows.length);
      status.textContent = `Added "${rows[0].title}" for ${rows[0].owner}.`;
      title.value = '';
      title.focus();
    };
    form.addEventListener('submit', event => {
      event.preventDefault();
      addTask();
    }, { signal });
    add.addEventListener('click', event => {
      event.preventDefault();
      addTask();
    }, { signal });

    const navItems = [
      ['all', 'All tasks'],
      ['assigned', 'Assigned to me'],
      ['completed', 'Completed'],
      ['archived', 'Archived'],
    ].map(([filter, label]) => el('nova-list-item', {
      text: label,
      'data-filter': filter,
      ...(filter === 'all' ? { selected: '' } : {}),
    }));
    const emptyState = el('nova-empty-state', { heading: 'Nothing here yet', hint: 'Try another project view.' },
      el('nova-button', { text: 'Show all tasks' }));
    emptyState.hidden = true;
    const selectFilter = filter => {
      activeFilter = filter;
      navItems.forEach(item => item.toggleAttribute('selected', item.dataset.filter === filter));
      const visibleRows = filterRows();
      table.items = [...visibleRows];
      table.hidden = visibleRows.length === 0;
      emptyState.hidden = visibleRows.length !== 0;
      status.textContent = visibleRows.length
        ? `Showing ${visibleRows.length} task${visibleRows.length === 1 ? '' : 's'}.`
        : 'No tasks in this view.';
    };
    navItems.forEach(item => {
      item.addEventListener('click', () => selectFilter(item.dataset.filter), { signal });
    });
    emptyState.querySelector('nova-button').addEventListener('click', () => selectFilter('all'), { signal });

    const page = el('nova-page', { 'max-width': '72rem', centered: '' },
      el('main', { 'aria-label': 'Project overview' },
        el('nova-vstack', { gap: 'loose' },
          el('header', {},
            el('h1', { class: 'nova-title', text: 'Project overview' }),
            el('p', { class: 'nova-caption', text: 'A complete, responsive app composed without app-specific CSS.' })),
          el('nova-banner', { variant: 'info', text: 'Three tasks are ready for review.' }),
          el('nova-grid', { 'min-item-size': '11rem' },
            el('nova-card', {}, el('nova-vstack', { gap: 'tight' },
              el('span', { class: 'nova-caption', text: 'All tasks' }), count)),
            el('nova-card', {}, el('nova-vstack', { gap: 'tight' },
              el('span', { class: 'nova-caption', text: 'Project health' }), el('nova-progress', { value: '72', 'aria-label': 'Project health 72 percent' }))),
            el('nova-card', {}, el('nova-vstack', { gap: 'tight' },
              el('span', { class: 'nova-caption', text: 'Sync' }), el('nova-badge', { variant: 'success', text: 'Up to date' })))),
          el('nova-card', {}, form),
          status,
          emptyState,
          el('nova-scroll', { height: '220', axis: 'vertical' }, table))));
    root.append(
      el('nova-toolbar', {},
        el('span', { class: 'nova-title', text: 'Project desk' }),
        el('nova-spacer', {}),
        el('nova-badge', { text: 'DEMO' })),
      el('nova-hstack', { expand: '', collapse: '', align: 'stretch' },
        el('nova-sidebar', { 'aria-label': 'Project navigation' }, ...navItems),
        el('nova-scroll', { expand: '', axis: 'vertical', padding: 'normal' }, page)));
    content.append(root);
    windowState.cleanups?.push(() => controller.abort());
  }

  function demoEntry() {
    return {
      id: DEMO_APP_ID,
      name: 'NovaUI Project Desk',
      description: 'A complete responsive app built from NovaUI components without app-specific CSS.',
      defaultSize: [920, 680],
      minSize: [360, 420],
      __novauiDemoApp: true,
      init: demoAppInit,
    };
  }

  function openDemoApp() {
    if (!window.OS?.apps) throw new Error('OS.apps is unavailable; the gallery needs the shell');
    if (typeof window.WM?.createWindow !== 'function') throw new Error('Window manager is unavailable');
    const registered = window.OS.apps[DEMO_APP_ID];
    if (!registered || registered.__novauiDemoApp !== true) window.OS.apps[DEMO_APP_ID] = demoEntry();
    const openedWindow = window.WM.createWindow(DEMO_APP_ID);
    if (!openedWindow) throw new Error('Window manager did not create a demo window');
    return openedWindow;
  }

  function mailAppInit(content, windowState = {}) {
    const controller = new AbortController();
    const signal = controller.signal;
    const messages = [
      {
        id: 'mira-design-review',
        from: 'Mira Chen',
        address: 'mira@example.test',
        subject: 'Design review',
        preview: 'The updated dashboard is ready for feedback.',
        body: 'The updated dashboard is ready for feedback. I have included the revised navigation and responsive states.',
        time: '9:42 AM',
        starred: true,
        unread: true,
        archived: false,
        folder: 'inbox',
      },
      {
        id: 'jordan-invoice',
        from: 'Jordan Lee',
        address: 'jordan@example.test',
        subject: 'Invoice question',
        preview: 'Could you confirm the total for this month?',
        body: 'Could you confirm the total for this month? I want to make sure the additional support hours are included.',
        time: '8:15 AM',
        starred: false,
        unread: true,
        archived: false,
        folder: 'inbox',
      },
      {
        id: 'sam-release-notes',
        from: 'Sam Rivera',
        address: 'sam@example.test',
        subject: 'Release notes',
        preview: 'The release notes are ready to publish.',
        body: 'The release notes are ready to publish. The accessibility fixes and keyboard shortcuts are now included.',
        time: 'Yesterday',
        starred: false,
        unread: false,
        archived: false,
        folder: 'inbox',
      },
      {
        id: 'alex-weekly-plan',
        from: 'Alex Morgan',
        address: 'alex@example.test',
        subject: 'Weekly plan',
        preview: 'Here are the priorities for next week.',
        body: 'Here are the priorities for next week: finish the settings screen, review the inbox layout, and test narrow windows.',
        time: 'Monday',
        starred: false,
        unread: false,
        archived: false,
        folder: 'inbox',
      },
    ];
    let activeFolder = 'inbox';
    let selectedId = messages[0].id;
    let searchQuery = '';

    const root = el('nova-vstack', {
      class: 'nova-app', height: '100%', gap: '0', container: '',
    });
    const status = el('nova-vstack', {
      class: 'nova-caption', 'aria-live': 'polite', 'data-mail-status': '', text: 'Inbox is up to date.',
    });
    const folderHeading = el('nova-vstack', { class: 'nova-title', text: 'Inbox' });
    const messageCount = el('nova-badge', { text: String(messages.length), 'data-message-count': '' });
    const search = el('nova-text-field', {
      placeholder: 'Search mail', 'aria-label': 'Search mail',
    });
    const messageList = el('nova-list', { 'aria-label': 'Messages' });
    const listEmpty = el('nova-empty-state', {
      heading: 'No messages found', hint: 'Try another folder or search.',
    });
    const readingPane = el('nova-vstack', { gap: 'loose', 'data-reading-pane': '' });
    const readingEmpty = el('nova-empty-state', {
      heading: 'No message selected', hint: 'Choose a message to read it.',
    });
    const composeTo = el('nova-text-field', { 'aria-label': 'Recipient', placeholder: 'name@example.com' });
    const composeSubject = el('nova-text-field', { 'aria-label': 'Subject', placeholder: 'Subject' });
    const composeBody = el('nova-text-field', { 'aria-label': 'Message', placeholder: 'Write a message' });
    const composeStatus = el('nova-vstack', { class: 'nova-caption', 'aria-live': 'polite' });
    const composer = el('nova-modal', { heading: 'New message' },
      el('nova-vstack', { gap: 'normal', padding: 'normal', width: 'min(80vw, 32rem)' },
        el('nova-field', { label: 'To' }, composeTo),
        el('nova-field', { label: 'Subject' }, composeSubject),
        el('nova-field', { label: 'Message' }, composeBody),
        composeStatus,
        el('nova-hstack', { justify: 'end', gap: 'normal' },
          el('nova-button', { text: 'Cancel', 'data-compose-cancel': '' }),
          el('nova-button', { text: 'Send', variant: 'primary', 'data-compose-send': '' }))));

    const folderItems = [
      ['inbox', 'Inbox'],
      ['starred', 'Starred'],
      ['sent', 'Sent'],
      ['archive', 'Archive'],
    ].map(([folder, label]) => el('nova-list-item', {
      value: folder,
      text: label,
      'data-folder': folder,
      ...(folder === activeFolder ? { selected: '' } : {}),
    }));
    const folders = el('nova-sidebar', { 'aria-label': 'Mail folders' }, ...folderItems);

    const visibleMessages = () => {
      const query = searchQuery.trim().toLocaleLowerCase();
      return messages.filter(message => {
        const inFolder = activeFolder === 'archive'
          ? message.archived
          : activeFolder === 'starred'
            ? message.starred && !message.archived
            : activeFolder === 'sent'
              ? message.folder === 'sent' && !message.archived
              : !message.archived && message.folder === 'inbox';
        const matchesQuery = !query
          || `${message.from} ${message.subject} ${message.preview} ${message.body}`.toLocaleLowerCase().includes(query);
        return inFolder && matchesQuery;
      });
    };

    const renderReadingPane = () => {
      const message = messages.find(item => item.id === selectedId);
      if (!message) {
        readingPane.replaceChildren(readingEmpty);
        return;
      }
      const starButton = el('nova-button', {
        text: message.starred ? 'Unstar' : 'Star',
        'data-mail-action': 'star',
      });
      const archiveAction = message.archived ? 'unarchive' : 'archive';
      const archiveButton = el('nova-button', {
        text: message.archived ? 'Unarchive' : 'Archive',
        'data-mail-action': archiveAction,
      });
      readingPane.replaceChildren(
        el('nova-vstack', { class: 'nova-title', text: message.subject }),
        el('nova-hstack', { align: 'center', justify: 'space-between', gap: 'normal' },
          el('nova-vstack', { gap: 'tight', align: 'start' },
            el('nova-vstack', { text: message.from }),
            el('nova-vstack', { class: 'nova-caption', text: message.address })),
          starButton,
          archiveButton),
        el('nova-card', {},
          el('nova-vstack', { gap: 'loose' },
            el('nova-vstack', {
              class: 'nova-caption',
              text: `${message.folder === 'sent' ? `To: ${message.address}` : 'To: You'} · ${message.time}`,
            }),
            el('nova-vstack', { text: message.body }))));
    };

    const renderMessages = () => {
      const visible = visibleMessages();
      if (!visible.some(message => message.id === selectedId)) selectedId = visible[0]?.id ?? null;
      messageCount.textContent = String(visible.length);
      messageList.replaceChildren(...visible.map(message => el('nova-list-item', {
        value: message.id,
        'data-message-id': message.id,
        ...(message.id === selectedId ? { selected: '' } : {}),
        'aria-label': `${message.from}: ${message.subject}`,
      },
      el('nova-vstack', { gap: 'tight', expand: '' },
        el('nova-hstack', { align: 'center', justify: 'space-between', gap: 'tight' },
          el('nova-vstack', { align: 'start', text: message.from }),
          ...(message.unread ? [el('nova-badge', { text: 'New', 'data-unread-badge': '' })] : []),
          el('nova-vstack', { align: 'end', class: 'nova-caption', text: message.time })),
        el('nova-vstack', { class: 'nova-title', text: message.subject }),
        el('nova-vstack', { class: 'nova-caption', text: message.preview })))));
      listEmpty.hidden = visible.length > 0;
      renderReadingPane();
    };

    const updateFolder = folder => {
      activeFolder = folder;
      folderItems.forEach(item => item.toggleAttribute('selected', item.dataset.folder === folder));
      const selectedFolder = folderItems.find(item => item.dataset.folder === folder)?.textContent ?? 'Mail';
      folderHeading.textContent = selectedFolder;
      status.textContent = `${selectedFolder} selected.`;
      renderMessages();
    };

    const composeButton = el('nova-button', {
      text: 'Compose', variant: 'primary', 'data-compose-open': '',
    });
    composeButton.addEventListener('click', () => {
      composeStatus.textContent = '';
      composer.open = true;
    }, { signal });
    composer.addEventListener('close', () => { composer.open = false; }, { signal });
    composer.querySelector('[data-compose-cancel]').addEventListener('click', () => {
      composer.open = false;
    }, { signal });
    composer.querySelector('[data-compose-send]').addEventListener('click', () => {
      const to = composeTo.value.trim();
      const subject = composeSubject.value.trim();
      const body = composeBody.value.trim();
      if (!to || !subject || !body) {
        composeStatus.textContent = 'Add a recipient, subject, and message before sending.';
        return;
      }
      const message = {
        id: `sent-${Date.now()}`,
        from: 'You',
        address: to,
        subject,
        preview: body,
        body,
        time: 'Just now',
        starred: false,
        unread: false,
        archived: false,
        folder: 'sent',
      };
      messages.unshift(message);
      activeFolder = 'sent';
      searchQuery = '';
      search.value = '';
      folderItems.forEach(item => item.toggleAttribute('selected', item.dataset.folder === activeFolder));
      folderHeading.textContent = 'Sent';
      selectedId = message.id;
      composer.open = false;
      composeTo.value = '';
      composeSubject.value = '';
      composeBody.value = '';
      status.textContent = 'Message sent.';
      renderMessages();
    }, { signal });

    folders.addEventListener('select', event => updateFolder(event.detail.value), { signal });
    messageList.addEventListener('select', event => {
      selectedId = event.detail.value;
      const message = messages.find(item => item.id === selectedId);
      if (message?.unread) {
        message.unread = false;
        event.target.closest('nova-list-item')?.querySelector('[data-unread-badge]')?.remove();
      }
      renderReadingPane();
    }, { signal });
    search.addEventListener('input', () => {
      searchQuery = search.value;
      renderMessages();
    }, { signal });
    readingPane.addEventListener('click', event => {
      const action = event.target.closest('nova-button[data-mail-action]')?.dataset.mailAction;
      const message = messages.find(item => item.id === selectedId);
      if (!message) return;
      if (action === 'star') {
        message.starred = !message.starred;
        status.textContent = message.starred ? 'Message starred.' : 'Message unstarred.';
        renderMessages();
      } else if (action === 'archive' || action === 'unarchive') {
        message.archived = action === 'archive';
        status.textContent = action === 'archive' ? 'Message archived.' : 'Message unarchived.';
        renderMessages();
      }
    }, { signal });

    const messagePane = el('nova-vstack', {
      gap: 'normal', padding: 'normal', width: '16rem', 'min-width': '14rem', 'data-message-pane': '',
    },
      el('nova-hstack', { align: 'center', justify: 'space-between' },
        folderHeading,
        messageCount),
      search,
      el('nova-scroll', { expand: '', axis: 'vertical' }, messageList, listEmpty));
    const readingScroll = el('nova-scroll', { expand: '', axis: 'vertical', padding: 'normal' },
      el('nova-page', { 'max-width': '48rem', centered: '' }, readingPane));
    root.append(
      el('nova-toolbar', {},
        el('nova-vstack', { class: 'nova-title', text: 'Mail' }),
        el('nova-spacer', {}),
        composeButton),
      el('nova-hstack', { expand: '', collapse: '', align: 'stretch' },
        folders,
        el('nova-hstack', { expand: '', collapse: '', align: 'stretch' },
          messagePane,
          readingScroll)),
      status,
      composer);
    content.append(root);
    renderMessages();
    windowState.cleanups?.push(() => controller.abort());
  }

  function mailEntry() {
    return {
      id: MAIL_APP_ID,
      name: 'NovaUI Mail',
      description: 'A responsive mail app composed entirely from NovaUI elements and attributes.',
      defaultSize: [1040, 700],
      minSize: [360, 420],
      __novauiMailApp: true,
      init: mailAppInit,
    };
  }

  function openMailApp() {
    if (!window.OS?.apps) throw new Error('OS.apps is unavailable; the gallery needs the shell');
    if (typeof window.WM?.createWindow !== 'function') throw new Error('Window manager is unavailable');
    const registered = window.OS.apps[MAIL_APP_ID];
    if (!registered || registered.__novauiMailApp !== true) window.OS.apps[MAIL_APP_ID] = mailEntry();
    const openedWindow = window.WM.createWindow(MAIL_APP_ID);
    if (!openedWindow) throw new Error('Window manager did not create a mail window');
    return openedWindow;
  }

  function settingsAppInit(content, windowState = {}) {
    const controller = new AbortController();
    const signal = controller.signal;
    const settings = window.OS?.settings;
    const defaults = {
      theme: 'nova-dark',
      novaStyle: 'default',
      accentColor: '#58a6ff',
      reduceMotion: false,
      highContrast: false,
      removeTransparency: false,
      doNotDisturb: false,
    };
    const read = key => settings?.get?.(key) ?? defaults[key];
    const root = el('nova-vstack', { class: 'nova-app', height: '100%', gap: '0', container: '' });
    const status = el('nova-vstack', {
      class: 'nova-caption', 'aria-live': 'polite', 'data-settings-status': '',
    });
    const theme = el('nova-select', { 'aria-label': 'Theme' },
      ...THEMES.map(value => el('option', { value, text: value })));
    theme.value = THEMES.includes(read('theme')) ? read('theme') : defaults.theme;
    const style = el('nova-select', { 'aria-label': 'Style' },
      ...STYLE_IDS.map(value => el('option', {
        value: value === 'default' ? 'default' : value,
        text: value === 'default' ? 'Default' : 'Flat',
      })));
    style.value = read('novaStyle') === 'flat' ? 'flat' : 'default';
    const storedAccent = read('accentColor');
    const accentColours = ['#58a6ff', '#3fb950', '#f85149', '#d29922', '#bc8cff', '#ff7b72', '#79c0ff', '#56d4dd'];
    // The colour is the choice: a swatch picker over the OS accent colours.
    const accent = el('nova-swatch-picker', { 'aria-label': 'Accent color' },
      ...accentColours.map(color => el('nova-swatch', { value: color, label: color })));
    accent.value = accentColours.includes(storedAccent) ? storedAccent : defaults.accentColor;
    const doNotDisturb = el('nova-toggle', {
      ...(read('doNotDisturb') ? { checked: '' } : {}),
    });
    const reduceMotion = el('nova-toggle', {
      ...(read('reduceMotion') ? { checked: '' } : {}),
    });
    const highContrast = el('nova-toggle', {
      ...(read('highContrast') ? { checked: '' } : {}),
    });
    const removeTransparency = el('nova-toggle', {
      ...(read('removeTransparency') ? { checked: '' } : {}),
    });
    // A preference is a kit row: the row draws the label over the
    // description and names the control after them.
    const preferenceRow = (title, description, control) => el('nova-row', { label: title, description }, control);

    const sections = [
      {
        id: 'appearance',
        label: 'Appearance',
        panel: el('nova-vstack', { gap: 'loose', 'data-settings-section': 'appearance' },
          el('nova-vstack', { class: 'nova-title', text: 'Appearance' }),
          el('nova-field', { label: 'Theme' }, theme),
          el('nova-field', { label: 'Style' }, style),
          el('nova-field', { label: 'Accent color' }, accent),
          el('nova-banner', {
            variant: 'info',
            text: 'Appearance changes take effect after you save.',
          })),
      },
      {
        id: 'notifications',
        label: 'Notifications',
        panel: el('nova-vstack', { gap: 'normal', 'data-settings-section': 'notifications' },
          el('nova-vstack', { class: 'nova-title', text: 'Notifications' }),
          el('nova-group', { 'aria-label': 'Notification preferences' },
            preferenceRow('Do not disturb', 'Quiet notifications while this setting is enabled.', doNotDisturb))),
      },
      {
        id: 'accessibility',
        label: 'Accessibility',
        panel: el('nova-vstack', { gap: 'normal', 'data-settings-section': 'accessibility' },
          el('nova-vstack', { class: 'nova-title', text: 'Accessibility' }),
          el('nova-group', { 'aria-label': 'Accessibility preferences' },
            preferenceRow('Reduce motion', 'Limit interface animation.', reduceMotion),
            preferenceRow('High contrast', 'Increase contrast between controls and surfaces.', highContrast),
            preferenceRow('Reduce transparency', 'Use solid surfaces instead of transparency.', removeTransparency))),
      },
    ];
    const navigationItems = sections.map(section => el('nova-list-item', {
      value: section.id,
      text: section.label,
      ...(section.id === 'appearance' ? { selected: '' } : {}),
    }));
    const navigation = el('nova-sidebar', { 'aria-label': 'Settings sections' }, ...navigationItems);
    const saveButton = el('nova-button', {
      text: 'Save changes', variant: 'primary', 'data-settings-save': '',
    });
    const resetButton = el('nova-button', { text: 'Reset defaults', 'data-settings-reset': '' });
    // An accent the OS stored from outside the preset row stays as it is;
    // the picker only reports one of its own swatches, or null.
    const getValues = () => ({
      theme: theme.value,
      novaStyle: style.value,
      accentColor: accent.value ?? read('accentColor'),
      reduceMotion: reduceMotion.checked,
      highContrast: highContrast.checked,
      removeTransparency: removeTransparency.checked,
      doNotDisturb: doNotDisturb.checked,
    });

    const showSection = selectedId => {
      sections.forEach(section => { section.panel.hidden = section.id !== selectedId; });
      status.textContent = '';
    };
    navigation.addEventListener('select', event => showSection(event.detail.value), { signal });

    resetButton.addEventListener('click', () => {
      theme.value = defaults.theme;
      style.value = defaults.novaStyle;
      accent.value = defaults.accentColor;
      doNotDisturb.checked = defaults.doNotDisturb;
      reduceMotion.checked = defaults.reduceMotion;
      highContrast.checked = defaults.highContrast;
      removeTransparency.checked = defaults.removeTransparency;
      status.textContent = 'Defaults loaded. Save changes to apply them.';
    }, { signal });

    saveButton.addEventListener('click', () => {
      if (typeof settings?.set !== 'function') {
        status.textContent = 'Settings service is unavailable; changes were not saved.';
        return;
      }
      try {
        const values = getValues();
        for (const [key, value] of Object.entries(values)) settings.set(key, value);
        if (values.novaStyle === 'flat') document.documentElement.dataset.novaStyle = 'flat';
        else delete document.documentElement.dataset.novaStyle;
        status.textContent = 'Settings saved.';
      } catch (error) {
        status.textContent = `Could not save settings: ${error?.message || error}`;
      }
    }, { signal });

    sections.forEach(section => {
      section.panel.hidden = section.id !== 'appearance';
    });
    root.append(
      el('nova-toolbar', {},
        el('nova-vstack', { class: 'nova-title', text: 'Settings' }),
        el('nova-spacer', {}),
        resetButton,
        saveButton),
      el('nova-hstack', { expand: '', collapse: '', align: 'stretch' },
        navigation,
        el('nova-scroll', { expand: '', axis: 'vertical', padding: 'normal' },
          el('nova-page', { 'max-width': '52rem', centered: '' },
            el('nova-vstack', { gap: 'loose' }, ...sections.map(section => section.panel))))),
      el('nova-hstack', { padding: 'normal' }, status));
    content.append(root);
    windowState.cleanups?.push(() => controller.abort());
  }

  function settingsEntry() {
    return {
      id: SETTINGS_APP_ID,
      name: 'NovaUI Settings',
      description: 'A settings app composed from NovaUI controls and responsive layout elements.',
      defaultSize: [920, 680],
      minSize: [360, 420],
      __novauiSettingsApp: true,
      init: settingsAppInit,
    };
  }

  function openSettingsApp() {
    if (!window.OS?.apps) throw new Error('OS.apps is unavailable; the gallery needs the shell');
    if (typeof window.WM?.createWindow !== 'function') throw new Error('Window manager is unavailable');
    const registered = window.OS.apps[SETTINGS_APP_ID];
    if (!registered || registered.__novauiSettingsApp !== true) window.OS.apps[SETTINGS_APP_ID] = settingsEntry();
    const openedWindow = window.WM.createWindow(SETTINGS_APP_ID);
    if (!openedWindow) throw new Error('Window manager did not create a settings window');
    return openedWindow;
  }

  function calendarAppInit(content, windowState = {}) {
    const controller = new AbortController();
    const signal = controller.signal;
    const formatDate = date => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };
    const parseDate = value => {
      const [year, month, day] = value.split('-').map(Number);
      return new Date(year, month - 1, day);
    };
    const startOfWeek = date => {
      const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
      return result;
    };
    const today = new Date();
    let selectedDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    let view = 'month';
    let editingId = null;
    let nextEventId = 4;
    const events = [
      { id: 'event-1', title: 'Design review', date: formatDate(today), time: '10:00', description: 'Review the latest product updates.' },
      { id: 'event-2', title: 'Team check-in', date: formatDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)), time: '13:30', description: 'Share progress and priorities.' },
      { id: 'event-3', title: 'Project planning', date: formatDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3)), time: '09:00', description: 'Plan the next iteration.' },
    ];

    const root = el('nova-vstack', { class: 'nova-app', height: '100%', gap: '0', container: '' });
    const title = el('nova-vstack', { class: 'nova-title', text: 'Calendar' });
    const viewSelect = el('nova-select', { 'aria-label': 'Calendar view' },
      ...['month', 'week', 'agenda'].map(value => el('option', { value, text: `${value[0].toUpperCase()}${value.slice(1)}` })));
    viewSelect.value = view;
    const periodLabel = el('nova-vstack', { class: 'nova-title', 'data-calendar-period': '' });
    const dateGrid = el('nova-grid', {
      columns: '7', gap: 'tight', 'min-item-size': '2.5rem', 'data-calendar-grid': '',
    });
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const eventList = el('nova-list', { 'aria-label': 'Events', 'data-calendar-events': '' });
    const eventCount = el('nova-badge', { 'data-calendar-event-count': '' });
    const eventHeading = el('nova-vstack', { class: 'nova-title', 'data-calendar-day-heading': '' });
    const eventEmpty = el('nova-empty-state', {
      heading: 'No events', hint: 'Create an event for this day.',
    });
    const eventDetail = el('nova-vstack', { gap: 'normal', 'data-calendar-event-detail': '' });
    const status = el('nova-vstack', {
      class: 'nova-caption', 'aria-live': 'polite', 'data-calendar-status': '', text: 'Calendar is ready.',
    });
    const eventTitle = el('nova-text-field', { 'aria-label': 'Event title', placeholder: 'Event title' });
    const eventDate = el('nova-text-field', { type: 'date', 'aria-label': 'Event date' });
    const eventTime = el('nova-text-field', { type: 'time', 'aria-label': 'Event time' });
    const eventDescription = el('nova-text-field', { 'aria-label': 'Event description', placeholder: 'Add a description' });
    const formStatus = el('nova-vstack', { class: 'nova-caption', 'aria-live': 'polite' });
    const editor = el('nova-modal', { heading: 'New event', 'data-calendar-editor': '' },
      el('nova-vstack', { gap: 'normal', padding: 'normal', width: 'min(80vw, 32rem)' },
        el('nova-field', { label: 'Title' }, eventTitle),
        el('nova-field', { label: 'Date' }, eventDate),
        el('nova-field', { label: 'Time' }, eventTime),
        el('nova-field', { label: 'Description' }, eventDescription),
        formStatus,
        el('nova-hstack', { justify: 'end', gap: 'normal' },
          el('nova-button', { text: 'Cancel', 'data-calendar-cancel': '' }),
          el('nova-button', { text: 'Save event', variant: 'primary', 'data-calendar-save': '' }))));

    const selectedEvents = () => events
      .filter(event => event.date === formatDate(selectedDate))
      .sort((left, right) => left.time.localeCompare(right.time));
    const eventsOnDate = date => events.filter(event => event.date === formatDate(date));
    const renderPeriodLabel = () => {
      if (view === 'agenda') {
        periodLabel.textContent = `Agenda from ${new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric' }).format(selectedDate)}`;
      } else if (view === 'week') {
        const first = startOfWeek(selectedDate);
        const last = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 6);
        const formatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
        periodLabel.textContent = `${formatter.format(first)} – ${formatter.format(last)}, ${last.getFullYear()}`;
      } else {
        periodLabel.textContent = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
          .format(selectedDate);
      }
    };
    const renderDateGrid = () => {
      dateGrid.hidden = view === 'agenda';
      if (view === 'agenda') return;
      const monthStart = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
      const firstVisible = startOfWeek(monthStart);
      const days = view === 'week'
        ? Array.from({ length: 7 }, (_, index) => {
          const date = startOfWeek(selectedDate);
          date.setDate(date.getDate() + index);
          return date;
        })
        : Array.from({ length: 42 }, (_, index) => {
          const date = new Date(firstVisible.getFullYear(), firstVisible.getMonth(), firstVisible.getDate() + index);
          return date;
        });
      const headers = weekdays.map(day => el('nova-vstack', {
        class: 'nova-caption', align: 'center', text: day,
      }));
      const cells = days.map(date => {
        const dateValue = formatDate(date);
        const isSelected = dateValue === formatDate(selectedDate);
        const isOutsideMonth = view === 'month' && date.getMonth() !== selectedDate.getMonth();
        const dayEvents = eventsOnDate(date);
        return el('nova-vstack', { height: '3rem', 'min-height': '3rem' },
          el('nova-button', {
            'data-calendar-day': dateValue,
            'aria-label': `${new Intl.DateTimeFormat(undefined, {
              weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
            }).format(date)}${dayEvents.length ? `, ${dayEvents.length} events` : ''}`,
            ...(isSelected ? { 'aria-current': 'date', variant: 'primary' } : {}),
          },
          el('nova-vstack', { align: 'center', gap: 'tight' },
            el('nova-vstack', {
              class: isOutsideMonth ? 'nova-caption' : undefined,
              text: String(date.getDate()),
            }),
            el('nova-vstack', {
              height: '1.5rem', 'min-height': '1.5rem',
              align: 'center', justify: 'center', 'aria-hidden': 'true',
            },
            ...(dayEvents.length ? [el('nova-badge', {
              text: String(dayEvents.length),
              ...(isSelected ? { variant: 'neutral' } : {}),
            })] : [])))));
      });
      dateGrid.replaceChildren(...headers, ...cells);
    };
    const renderEvents = () => {
      const todaysEvents = selectedEvents();
      eventHeading.textContent = new Intl.DateTimeFormat(undefined, {
        weekday: 'long', month: 'long', day: 'numeric',
      }).format(selectedDate);
      eventCount.textContent = String(todaysEvents.length);
      eventEmpty.hidden = todaysEvents.length > 0;
      eventList.replaceChildren(...todaysEvents.map(event => el('nova-list-item', {
        value: event.id, 'data-calendar-event-id': event.id,
      },
      el('nova-vstack', { gap: 'tight' },
        el('nova-hstack', { align: 'center', justify: 'space-between', gap: 'tight' },
          el('nova-vstack', { class: 'nova-title', text: event.title }),
          el('nova-vstack', { class: 'nova-caption', text: event.time })),
        el('nova-vstack', { class: 'nova-caption', text: event.description || 'No description' })))));
      eventDetail.replaceChildren();
    };
    const renderAgenda = () => {
      const upcoming = events
        .filter(event => event.date >= formatDate(selectedDate))
        .sort((left, right) => left.date.localeCompare(right.date) || left.time.localeCompare(right.time));
      if (view !== 'agenda') return;
      eventList.replaceChildren(...upcoming.map(event => el('nova-list-item', {
        value: event.id, 'data-calendar-event-id': event.id,
      },
      el('nova-vstack', { gap: 'tight' },
        el('nova-hstack', { align: 'center', justify: 'space-between', gap: 'tight' },
          el('nova-vstack', { class: 'nova-title', text: event.title }),
          el('nova-vstack', { class: 'nova-caption', text: event.time })),
        el('nova-vstack', { class: 'nova-caption', text: `${event.date} · ${event.description || 'No description'}` })))));
      eventHeading.textContent = 'Upcoming events';
      eventCount.textContent = String(upcoming.length);
      eventEmpty.hidden = upcoming.length > 0;
    };
    const render = () => {
      renderPeriodLabel();
      renderDateGrid();
      renderEvents();
      renderAgenda();
      status.textContent = `${view[0].toUpperCase()}${view.slice(1)} view · ${events.length} events`;
    };
    const openEditor = event => {
      editingId = event?.id ?? null;
      editor.setAttribute('heading', editingId ? 'Edit event' : 'New event');
      eventTitle.value = event?.title ?? '';
      eventDate.value = event?.date ?? formatDate(selectedDate);
      eventTime.value = event?.time ?? '09:00';
      eventDescription.value = event?.description ?? '';
      formStatus.textContent = '';
      editor.open = true;
    };
    const shiftMonth = offset => {
      const currentDay = selectedDate.getDate();
      const targetMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + offset, 1);
      const lastDay = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate();
      targetMonth.setDate(Math.min(currentDay, lastDay));
      selectedDate = targetMonth;
      render();
    };

    const previousButton = el('nova-button', { text: 'Previous', 'aria-label': 'Previous period', 'data-calendar-previous': '' });
    const nextButton = el('nova-button', { text: 'Next', 'aria-label': 'Next period', 'data-calendar-next': '' });
    const todayButton = el('nova-button', { text: 'Today', 'data-calendar-today': '' });
    const addButton = el('nova-button', {
      text: 'New event', variant: 'primary', 'data-calendar-new': '',
    });
    previousButton.addEventListener('click', () => {
      if (view === 'month') shiftMonth(-1);
      else selectedDate.setDate(selectedDate.getDate() - (view === 'week' ? 7 : 1));
      if (view !== 'month') render();
    }, { signal });
    nextButton.addEventListener('click', () => {
      if (view === 'month') shiftMonth(1);
      else selectedDate.setDate(selectedDate.getDate() + (view === 'week' ? 7 : 1));
      if (view !== 'month') render();
    }, { signal });
    todayButton.addEventListener('click', () => {
      selectedDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      render();
    }, { signal });
    addButton.addEventListener('click', () => openEditor(), { signal });
    viewSelect.addEventListener('change', () => {
      view = viewSelect.value;
      render();
    }, { signal });
    dateGrid.addEventListener('click', event => {
      const button = event.target.closest('[data-calendar-day]');
      if (!button || button.disabled) return;
      selectedDate = parseDate(button.dataset.calendarDay);
      render();
    }, { signal });
    eventList.addEventListener('select', event => {
      const selectedEvent = events.find(item => item.id === event.detail.value);
      if (!selectedEvent) return;
      selectedDate = parseDate(selectedEvent.date);
      if (view === 'agenda') viewSelect.value = view;
      render();
      const edit = el('nova-button', { text: 'Edit', 'data-calendar-edit': selectedEvent.id });
      const remove = el('nova-button', { text: 'Delete', 'data-calendar-delete': selectedEvent.id });
      eventDetail.replaceChildren(
        el('nova-vstack', { class: 'nova-title', text: selectedEvent.title }),
        el('nova-vstack', { text: `${selectedEvent.date} · ${selectedEvent.time}` }),
        el('nova-vstack', { class: 'nova-caption', text: selectedEvent.description || 'No description' }),
        el('nova-hstack', { gap: 'normal' }, edit, remove));
    }, { signal });
    eventDetail.addEventListener('click', event => {
      const editId = event.target.closest('[data-calendar-edit]')?.dataset.calendarEdit;
      const deleteId = event.target.closest('[data-calendar-delete]')?.dataset.calendarDelete;
      if (editId) {
        const selectedEvent = events.find(item => item.id === editId);
        if (selectedEvent) openEditor(selectedEvent);
      } else if (deleteId) {
        const index = events.findIndex(item => item.id === deleteId);
        if (index >= 0) events.splice(index, 1);
        eventDetail.replaceChildren();
        render();
        status.textContent = 'Event deleted.';
      }
    }, { signal });
    editor.querySelector('[data-calendar-cancel]').addEventListener('click', () => {
      editor.open = false;
    }, { signal });
    editor.querySelector('[data-calendar-save]').addEventListener('click', () => {
      const titleText = eventTitle.value.trim();
      const dateValue = eventDate.value;
      const timeValue = eventTime.value;
      if (!titleText || !dateValue || !timeValue) {
        formStatus.textContent = 'Add a title, date, and time before saving.';
        return;
      }
      const wasEditing = Boolean(editingId);
      const existing = events.find(item => item.id === editingId);
      if (existing) {
        Object.assign(existing, {
          title: titleText, date: dateValue, time: timeValue, description: eventDescription.value.trim(),
        });
      } else {
        events.push({
          id: `event-${nextEventId++}`,
          title: titleText,
          date: dateValue,
          time: timeValue,
          description: eventDescription.value.trim(),
        });
      }
      selectedDate = parseDate(dateValue);
      editor.open = false;
      render();
      status.textContent = wasEditing ? 'Event updated.' : 'Event created.';
    }, { signal });

    root.append(
      el('nova-toolbar', {},
        title,
        el('nova-spacer', {}),
        viewSelect,
        addButton),
      el('nova-hstack', { align: 'center', justify: 'space-between', padding: 'normal', gap: 'normal' },
        el('nova-hstack', { align: 'center', gap: 'tight' }, previousButton, todayButton, nextButton),
        periodLabel),
      el('nova-hstack', { expand: '', collapse: '', align: 'stretch' },
        el('nova-scroll', { expand: '', axis: 'vertical', padding: 'normal' },
          el('nova-vstack', { gap: 'normal' }, dateGrid)),
        el('nova-scroll', {
          axis: 'vertical', padding: 'normal', width: '16rem', 'min-width': '15rem',
          'data-calendar-event-pane': '',
        },
          el('nova-vstack', { gap: 'normal' },
            el('nova-hstack', { align: 'center', justify: 'space-between' }, eventHeading, eventCount),
            eventList,
            eventEmpty,
            eventDetail))),
      status,
      editor);
    content.append(root);
    render();
    windowState.cleanups?.push(() => controller.abort());
  }

  function calendarEntry() {
    return {
      id: CALENDAR_APP_ID,
      name: 'NovaUI Calendar',
      description: 'A responsive calendar with month, week, and agenda views built from NovaUI.',
      defaultSize: [1040, 720],
      minSize: [380, 440],
      __novauiCalendarApp: true,
      init: calendarAppInit,
    };
  }

  function openCalendarApp() {
    if (!window.OS?.apps) throw new Error('OS.apps is unavailable; the gallery needs the shell');
    if (typeof window.WM?.createWindow !== 'function') throw new Error('Window manager is unavailable');
    const registered = window.OS.apps[CALENDAR_APP_ID];
    if (!registered || registered.__novauiCalendarApp !== true) window.OS.apps[CALENDAR_APP_ID] = calendarEntry();
    const openedWindow = window.WM.createWindow(CALENDAR_APP_ID);
    if (!openedWindow) throw new Error('Window manager did not create a calendar window');
    return openedWindow;
  }

  window.NovaUIGallery = {
    id: GALLERY_ID, open, entry, demoAppId: DEMO_APP_ID, demoEntry, openDemoApp,
    mailAppId: MAIL_APP_ID, mailEntry, openMailApp,
    settingsAppId: SETTINGS_APP_ID, settingsEntry, openSettingsApp,
    calendarAppId: CALENDAR_APP_ID, calendarEntry, openCalendarApp,
  };
})();