# NovaUI kit (`os.nova-ui`)

NovaUI is the UI kit that ships with NovaByte OS. It gives your app design
tokens that follow the user's theme, a set of custom elements for the
controls most apps need (buttons, switches, lists, dialogs, banners), and a
few helpers for patterns that markup alone can't express. You use it for
your own app's interface. Nothing requires it: plain HTML and your own CSS
work fine, and the kit only pays off when you want your app to look and
behave like the rest of the OS without rebuilding focus handling, keyboard
support and ARIA roles yourself.

`os.nova-ui` is the core of the framework. The heavier or more specialised
pieces are companion libraries that belong to NovaUI too. You add only the
ones you need to `uses`:

| Library | What it adds |
|---|---|
| `os.nova-rich-text` | The `<nova-rich-text>` editor. See [`nova-rich-text.md`](../nova-rich-text.md). |
| `os.nova-charts` | The `<nova-chart>` element for line, area, bar, pie, donut and sparkline charts. See [`nova-charts.md`](../nova-charts.md). |
| `os.nova-vlist` | A virtual list for rows of different heights (§8). |
| `os.lit-html` | Templates for your own app's DOM: lit-html's `html`, `render` and directives such as `repeat` (§8). |
| `os.lucide` | The Lucide icon set and the functions that turn icons into `<svg>` elements (§8). |
| `os.signals-core` | Signals for your own app state (§8). |
| `os.nova-store` | Binds signals to elements with one cleanup call (§8). |

## Visual gallery

The in-repo NovaUI Gallery is the visual catalog for the kit: it includes live
token specimens, core element states, layout and data widgets, the
interactive additions (combobox, toasts, tooltips, resizable splits,
editable tables, draggable trees, forms and the command palette), and the
chart, rich-text, icon and variable-height-list companions. Run
`node tools/novaui-gallery/serve-live.mjs` from `NBOSP`, then open
`http://127.0.0.1:5173/tools/novaui-gallery/live.html`. Utility companions
such as lit-html and signals are intentionally not represented as UI. The
gallery also launches four CSS-free composition examples: Project Desk, Mail,
Settings and Calendar. They exercise task management, messaging, preferences,
and month/week/agenda event flows using NovaUI elements and layout attributes.

| | |
|---|---|
| Library id | `os.nova-ui` |
| API version | `1` |
| Files | `nova-ui.js` (elements and helpers), `nova-ui.css` (tokens and element styles) |
| Export | `NovaUI` (frozen namespace object) |
| Dependencies | none at app level |
| Runs in | webview and iframe app pages |

## Contents

- [1. Declaring and importing](declaring.md)
- [2. Design tokens](tokens.md)
- [3. Components](components.md)
- [4. Helpers](helpers.md)
- [5. Styling rules](styling.md)
- [6. Things that trip people up](things.md)
- [7. Troubleshooting](troubleshooting.md)
- [8. App state, templates, icons and variable-height lists](companions.md)
- [9. Shared data utilities](companions.md#9-shared-data-utilities)
- [All shared libraries available to apps](../../reference/system-libraries.md)
