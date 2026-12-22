# NovaByte OS `.novaapp` API Reference

Complete reference for the app-facing IPC surface of NovaByte OS (NBOSP): every `nova:*` channel, the `window.nova` (v1) facade, the `window.novaOS` (v2) facade, pushed events, rate limits, quotas, error codes, and legacy compatibility.

**Audience:** `.novaapp` developers. Sibling documents: [`guide.md`](../app/guide.md) (app flow and manifest), [`build.md`](../app/build.md) (packaging/signing), [`permissions.md`](../app/permissions/index.md) (permission catalog, prompts, runtime requests), [`examples.md`](../app/examples/index.md) (recipes).

For the complete list of shared libraries available to apps, see the
[system library catalog](./system-libraries.md).

---

## 1. How to use this reference

Prefer `window.novaOS` (v2) when it offers the method you need. `window.nova`
(v1) remains supported and includes some v1-only features, such as appearance,
files, overlays, wallpaper, Home, and browser views. Use `nova.ipc(type,
payload)` only for documented channels without a facade method. All three
routes use the same permission checks and limits.

`novaOS.capabilities.has(name)` checks whether an API is available in the
runtime; it does not check the user's permission grant. See
[`permissions.md`](../app/permissions/index.md) for permissions and consent behavior.

## Contents

- [2. Calling conventions](calling-conventions.md)
- [3. `window.nova` v1 facade — method reference](v1-facade.md)
- [4. `window.novaOS` v2 facade — namespace reference](v2-facade.md)
- [5. Raw channel reference](raw-channels.md)
- [6. Pushed events](events.md)
- [7. Rate limits & quotas — consolidated](limits.md)
- [8. Error codes](errors.md)
- [9. Legacy compatibility](legacy.md)
- [10. NovaUI kit — components and helpers](../ui/nova-ui/index.md)
- [Appendix A. Task → API quick map](task-map.md)
