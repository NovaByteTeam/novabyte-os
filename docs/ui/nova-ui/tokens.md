# 2. Design tokens

The kit styles itself with `--nova-*` custom properties, bridged from the
OS theme variables. Style your own UI with the kit tokens and it follows
the user's theme and appearance settings without any code on your side.
The host variables are only one part of the token set: the kit also defines
spacing, typography, control sizing, focus, motion, and component-size tokens.
Those are CSS tokens, not entries in `NovaUI.tokens`; that object contains
only the host-to-kit appearance mappings.

| OS theme variable | Kit token |
|---|---|
| `--bg-base` | `--nova-bg` |
| `--bg-elevated` | `--nova-bg-elevated` |
| `--bg-sunken` | `--nova-bg-sunken` |
| `--bg-hover` | `--nova-bg-hover` |
| `--text-primary` | `--nova-text` |
| `--text-secondary` | `--nova-text-2` |
| `--text-muted` | `--nova-text-muted` |
| `--text-danger` | `--nova-danger` |
| `--text-success` | `--nova-success` |
| `--text-warning` | `--nova-warning` |
| `--accent` | `--nova-accent` |
| `--accent-hover` | `--nova-accent-hover` |
| `--accent-muted` | `--nova-accent-muted` |
| `--text-on-accent` | `--nova-on-accent` |
| `--border-subtle` | `--nova-border-subtle` |
| `--border-default` | `--nova-border` |
| `--border-strong` | `--nova-border-strong` |
| `--r-xs` | `--nova-r-control` |
| `--r-sm` | `--nova-r-sm` |
| `--r-md` | `--nova-r-md` |
| `--r-lg` | `--nova-r-lg` |
| `--shadow-sm` | `--nova-elevation-1` |
| `--shadow-md` | `--nova-elevation-2` |
| `--shadow-lg` | `--nova-elevation-3` |
| `--font-ui` | `--nova-font` |
| `--font-mono` | `--nova-font-mono` |
| `--font-size` | `--nova-font-size` |
| `--t-fast` | `--nova-t-fast` |
| `--t-normal` | `--nova-t` |

The rest of the stylesheet tokens have built-in defaults and can be
overridden in app CSS when a component needs a deliberate size adjustment:

| Purpose | Tokens |
|---|---|
| Borders and elevation | `--nova-border-width`, `--nova-elevation-0` through `--nova-elevation-3` |
| Spacing and responsive sizing | `--nova-space-1` through `--nova-space-8`, `--nova-grid-min` |
| Type | `--nova-font-size-caption`, `--nova-font-size-title`, `--nova-font-weight-selected`, `--nova-font-weight-title`, `--nova-line-height` |
| Controls | `--nova-control-height`, `--nova-checkbox-size`, `--nova-switch-width`, `--nova-switch-height`, `--nova-switch-inset`, `--nova-switch-thumb`, `--nova-slider-track`, `--nova-slider-thumb`, `--nova-stepper-width`, `--nova-textarea-min-height` |
| Status and data visuals | `--nova-badge-size`, `--nova-spinner-size`, `--nova-spinner-cycle`, `--nova-spinner-track`, `--nova-progress-height`, `--nova-progress-indeterminate`, `--nova-progress-cycle`, `--nova-progress-idle-opacity`, `--nova-avatar-size`, `--nova-swatch-size`, `--nova-swatch-size-small`, `--nova-swatch-size-large`, `--nova-swatch-edge` |
| Layout and overlays | `--nova-toolbar-height`, `--nova-sidebar-width`, `--nova-row-text-min`, `--nova-overlay`, `--nova-blur` |
| Focus, motion and disabled state | `--nova-disabled-opacity`, `--nova-focus-ring-width`, `--nova-focus-ring-offset`, `--nova-focus-ring-offset-field`, `--nova-focus-ring-inset`, `--nova-focus-ring-color`, `--nova-t-slow` |

Use `--nova-font-mono` for code, paths, logs and other fixed-width text, rather
than writing a monospace stack. It follows the theme's `--font-mono` and needs
`os.nova-ui` in the app's `uses`. In app CSS, write
`font-family: var(--nova-font-mono)`.

`NovaUI.tokens` lists the kit side of that map, and
`NovaUI.applyAppearance(overrides, root?)` writes appearance overrides as
inline custom properties on a root element. Sandboxed apps get the theme
through the appearance bridge, which exposes a whitelisted subset of these
tokens (never the glass or blur variables) and applies them to your page's
root. The bridge follows theme and accent changes, and applies reduced-motion
and reduced-transparency settings to NovaUI components.

For app-specific styling, set a documented `--nova-*` token on your page or
component ancestor. Use the OS-mapped tokens for colors and typography; the
kit's other tokens (for example `--nova-space-6`,
`--nova-control-height`, and `--nova-focus-ring-width`) are useful for
matching its spacing and sizing. Avoid redefining a mapped token globally
unless the whole app should intentionally diverge from the active OS theme.

`NovaUI.applyNativeControls(root)` opts an app root into NovaUI styling for
its existing native buttons, text fields, selects, textareas and choice
controls. It returns a cleanup function that restores the root's previous
opt-in attribute. NovaByte's trusted built-in apps that declare `os.nova-ui`
in `uses` receive this automatically at launch; the native nodes are kept in
place so existing event handlers and app-specific layout styles continue to
work.

Apps using `os.nova-ui` also get NovaByte's custom popup for native
`<select>` elements by default. Add `data-nova-native-select` to a select or
an ancestor to keep the browser's native popup for that control or subtree.
Native `date`, `time`, `datetime-local`, `month` and `week` inputs also use kit-styled
pickers by default. Add `data-nova-native-picker` to an input or ancestor to
keep the browser's native picker. The custom time editor follows the locale's
`clockFormat` setting (defaulting to 12-hour time), using scrollable value
columns and showing AM/PM when set to 12-hour time.

Three page-appearance data attributes change how the kit renders. Their selectors are
`:root` rules, so set these attributes on `document.documentElement` to
affect the page. `applyAppearance` writes them to its `root` argument;
passing a subtree scopes token overrides there, but does not activate the
root-only motion, contrast, transparency or style rules.

- `data-nova-motion="full|reduced"` selects normal motion or zero-duration
  transitions and animations. `applyAppearance` writes `reduced` when
  `reduceMotion` is true and `full` otherwise.
- `data-nova-contrast="normal|high"` reflects the system's contrast setting.
  `applyAppearance` writes `high` when `highContrast` is true and `normal`
  otherwise. The colors come from the theme tokens; high contrast itself
  turns off NovaUI panel blur and, like reduced transparency below, makes
  the panels opaque.
- `data-nova-transparency="full|reduced"` controls NovaUI's frosted panels.
  The appearance bridge writes `reduced` when `transparentSurfaces` is false
  or high contrast is enabled. Under `reduced` the panels lose their blur and
  `--nova-bg-elevated` resolves to the opaque base surface `--nova-bg`, so
  nothing behind a menu, popover, tooltip, toast or dialog shows through.
  The hover and selection tints and the dialog's dimming scrim stay
  translucent; they sit on an opaque surface.
- `data-nova-style="flat"` selects the flat style: no elevation, stronger
  borders, tighter radii.
