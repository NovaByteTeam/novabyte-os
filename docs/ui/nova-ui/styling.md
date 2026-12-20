# 5. Styling rules

Style with the kit tokens, not hardcoded colors and not the OS theme
variables. An app that hardcodes `--bg-base` breaks the moment the theme
changes, while `--nova-bg` follows it. To adjust an element, use its
documented attributes and the custom properties the kit sets
(`--nova-progress`, `--nova-slider-progress`, `--nova-avatar-size`). There
is no shadow DOM, so there are no internals to pierce with selectors.

Layout is the kit's job now. Compose screens from the layout elements in
§3 — `nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-spacer`,
`nova-grid`, `nova-center` — and configure them with attributes instead of
writing flex or grid CSS. For the rare case the attributes cannot express,
the elements are opt-in query containers (`container` attribute), so your
own `@container` rules can respond to their size. The older CSS-only
primitives (`nova-stack`, `nova-split`, `nova-toolbar`, `nova-row`,
`nova-group`) still style by tag with no JavaScript and remain fine to
use.

Use documented attributes and properties to configure kit elements, and
listen to their events to respond to user edits. Avoid changing generated
child nodes directly; use the component's public API instead. For app state,
templates, icons and variable-height lists, see §8.
