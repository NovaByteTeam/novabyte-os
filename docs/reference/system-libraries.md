# System libraries available to apps

This catalog is generated from the shipped library manifests and the
`novalib-manifest.json` app-availability flags. It lists only libraries
that third-party apps may declare; system-only libraries are excluded.

Declare a library in the app manifest `uses` array with its listed API
version. The package version below is informational; app manifests pin the
API version, not the package version.

| Library id | Package | What it provides | Package version | API |
|---|---|---|---:|---:|
| `os.date-time-popup` | NovaByte Date and Time Popup | Native date and time popup helpers for app inputs. | 3.0.2 | 1 |
| `os.lit-html` | lit-html | HTML templates and rendering directives for app interfaces. | 3.3.3 | 1 |
| `os.lucide` | lucide | Lucide icon data and helpers for rendering SVG icons. | 1.95.0 | 1 |
| `os.nitpicky-md` | nitpicky-md | Markdown parsing, diagnostics, and sanitized HTML rendering. | 0.1.2 | 1 |
| `os.nova-charts` | nova-charts | The `<nova-chart>` data visualization element ([guide](../ui/nova-charts.md)). | 1.6.32 | 1 |
| `os.nova-rich-text` | nova-rich-text | The `<nova-rich-text>` editor element ([guide](../ui/nova-rich-text.md)). | 3.35.3 | 1 |
| `os.nova-store` | nova-store | Helpers for binding reactive state to element lifecycles. | 1.0.0 | 1 |
| `os.nova-ui` | NovaUI | NovaByte UI components, design tokens, and helpers ([guide](../ui/nova-ui/index.md)). | 3.0.2 | 1 |
| `os.nova-vlist` | nova-vlist | Variable-height virtual lists for large collections. | 3.22.2 | 1 |
| `os.papaparse` | papaparse | CSV parsing and generation. | 5.7.2 | 1 |
| `os.select-popup` | NovaByte Select Popup | Native select popup helpers for app controls. | 3.0.2 | 1 |
| `os.signals-core` | signals-core | Signals, computed values, and effects for reactive state. | 1.15.0 | 1 |
| `os.temporal-fmt` | temporal-fmt | Temporal-based formatting, parsing, arithmetic, and calendar utilities. | 0.9.95 | 1 |
| `os.zod` | zod | Runtime schema validation and typed parsing. | 4.6.7 | 1 |

Regenerate after changing library manifests with `npm run docs:libraries`
from `NBOSP`. Check for stale generated output with
`npm run docs:libraries:check`.
