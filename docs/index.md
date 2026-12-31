# NovaByte OS app documentation

This documentation is for developers building third-party `.novaapp` apps.
It covers the package format and developer-facing OS APIs; it is not a guide
to implementing or auditing NovaByte OS itself.

## Document map

| File | Use it for |
|---|---|
| [`guide.md`](./app/guide.md) | First app, project layout, manifest, install, runtime and troubleshooting |
| [`linking.md`](./app/linking.md) | Link OS libraries with `link` and `import`, the recommended way to use them |
| [`build.md`](./app/build.md) | Build and package `.novaapp`/`.novalib`, configure targets, sign and distribute |
| [`examples.md`](./app/examples/index.md) | Working recipes for app services and common workflows |
| [`api-reference.md`](./reference/index.md) | `window.nova` and `window.novaOS` methods, events, channel payloads, limits and errors |
| [`system-libraries.md`](./reference/system-libraries.md) | Shared system libraries available to third-party apps |
| [`nova-ui.md`](./ui/nova-ui/index.md) | The NovaUI kit: design tokens, custom elements, helpers, styling rules and troubleshooting |
| [`nova-rich-text.md`](./ui/nova-rich-text.md) | The `<nova-rich-text>` editor library (`os.nova-rich-text`) |
| [`nova-charts.md`](./ui/nova-charts.md) | The `<nova-chart>` charting library (`os.nova-charts`) |
| [`permissions.md`](./app/permissions/index.md) | Permission requests, user consent, grant lifetime and the full permission catalog |
| [`legacy-and-removed.md`](./app/legacy-and-removed.md) | Removed APIs and retained compatibility APIs deprecated for new apps |
| [`nxf.md`](./app/nxf.md) | NXF window, background and push units with per-unit permission limits |
| [`users-and-sessions.md`](./internal/users-and-sessions.md) | Host-side account and session records, state transitions and per-user storage (implementation reference) |
| [`iframe-runtime.md`](./internal/iframe-runtime.md) | The opt-in `runtime: "iframe"` path: when the OS uses it, what changes for the app, and troubleshooting |
| [`api-route-auth.md`](./internal/api-route-auth.md) | Every local `/api/` route and what guards it, and why the session and CSRF token do not separate an app page from the OS UI (implementation reference) |

## Where to start

- Build a first app: [`guide.md`](./app/guide.md) §3, then [`examples.md`](./app/examples/index.md).
- Use OS libraries the recommended way: [`linking.md`](./app/linking.md).
- Build, package, or sign an app or library: [`build.md`](./app/build.md).
- Find a permission and its consent behavior: [`permissions.md`](./app/permissions/index.md).
- Look up a facade method, payload, limit or error: [`api-reference.md`](./reference/index.md).
- Browse shared libraries available to apps: [`system-libraries.md`](./reference/system-libraries.md).
- Build UI from the shared kit: [`nova-ui.md`](./ui/nova-ui/index.md).
- Add a rich text editor: [`nova-rich-text.md`](./ui/nova-rich-text.md). Add charts: [`nova-charts.md`](./ui/nova-charts.md).
- Split an app into permission-limited units: [`nxf.md`](./app/nxf.md).
- Understand the host's account/session implementation: [`users-and-sessions.md`](./internal/users-and-sessions.md).
- Understand how iframe-runtime apps are isolated and why one can fall back to a webview: [`iframe-runtime.md`](./internal/iframe-runtime.md).
- Check what guards a local server route and whether an app page can reach it: [`api-route-auth.md`](./internal/api-route-auth.md).

## Documentation policy

The package format and runtime behavior described here are NovaByte OS app
contracts. NovaByte Studio is a build tool, not part of an app's runtime.
Prefer the public facade APIs and documented manifest fields; internal OS
modules and implementation details are not app contracts. The
[`users-and-sessions.md`](./internal/users-and-sessions.md),
[`iframe-runtime.md`](./internal/iframe-runtime.md) and
[`api-route-auth.md`](./internal/api-route-auth.md) pages are explicitly
implementation references, not third-party app contracts.
