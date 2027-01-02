# 5. Styling rules

Style with the kit tokens, not hardcoded colors and not the OS theme
variables. A sandboxed app page does not receive the OS theme variables such
as `--bg-base` at all; only the `--nova-*` tokens are delivered to it, and
`--nova-bg` follows the theme on every page. To adjust an element, use its
documented attributes and the custom properties the kit sets
(`--nova-progress`, `--nova-slider-progress`, `--nova-avatar-size`). There
is no shadow DOM, so there are no internals to pierce with selectors.

Layout is the kit's job now. Compose screens from the elements in §3 —
`nova-vstack`, `nova-hstack`, `nova-zstack`, `nova-spacer`, `nova-grid`,
`nova-center`, `nova-page` and `nova-scroll` — and configure spacing and size
with their attributes instead of writing flex or grid CSS. `nova-scroll`
keeps long content inside a bounded region; `nova-page` constrains and
centers content. For the rare case the attributes cannot express, layout
containers can opt into container queries with the `container` attribute.
The CSS-only primitives (`nova-stack`, `nova-toolbar`, `nova-group`,
`nova-card`, `nova-badge`, `nova-spinner`) still style by tag with no
JavaScript and remain fine to use. `nova-row` and `nova-split` are no longer
among them: a row's `label`, `description` and `action` and a split's
`resizable` divider are handled by the kit's JavaScript.

Use documented attributes and properties to configure kit elements, and
listen to their events to respond to user edits. Avoid changing generated
child nodes directly; use the component's public API instead. For app state,
templates, icons and variable-height lists, see §8.

Scrollbars are styled globally by the kit, so don't write your own. To get
plain Chromium scrollbars, put `data-nova-native-scrollbar` on an element (it
covers that subtree) or on `<html>` for the whole page. Setting
`scrollbar-width` or `scrollbar-color` on an element also overrides the kit's
style there, because Chromium then ignores `::-webkit-scrollbar` rules.
`scrollbar-color` is inherited, so one set on a container also replaces the
scrollbars of everything inside it.
