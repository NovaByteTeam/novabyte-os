# 6. Things that trip people up

- **Timing.** An element made with `createElement` upgrades immediately,
  but its roles, tab management and activation are set up when it's
  connected to the document. Add it to the page before you assert on its
  role or dispatch a click in a test.
- **Confirm before applying.** A `nova-toggle` or `nova-checkbox` fires a
  cancelable `beforechange` with the proposed state before it flips, so
  "confirm before applying" no longer needs a hand-built control — veto
  the event (or return `false` from `createNovaToggle`'s
  `onBeforeChange`) and the switch stays put.
- **Destructure the export.** `NovaLibraries.import('os.nova-ui')` returns
  the module namespace. `const { NovaUI } = await ...` works; calling
  `createNovaToggle` on the namespace throws in the middle of rendering.
- **Dynamic elements are fine.** Elements you build in script work the
  same as ones in your markup.
- **Data widgets take properties, not markup.** `nova-virtual-list`,
  `nova-data-table` and `nova-tree` read their rows from the `items`
  property — set it after creating the element (or re-set it when the data
  changes) and the element re-renders itself.
