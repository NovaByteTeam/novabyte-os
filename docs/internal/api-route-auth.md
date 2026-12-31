# `/api/` route authentication

Implementation reference for the local server (`NBOSP/server/`). Not an app
contract.

## Why the session is not enough

NW.js does not apply the `sandbox` attribute to a `<webview>` (verified on
0.123.0), so an app page is served from the OS UI's own origin
(`https://localhost:3003`). The page's *document* is given an opaque origin
by the CSP `sandbox` directive on the serve route, which stops it from using
that origin's storage. It does not stop requests: a `fetch()` the page makes
on its own still reaches this server (as a cross-origin request with
`Origin: null`), so every gate below is still needed:

| Check | Why an app page passes it |
|---|---|
| `Origin` / `Referer` match the OS origin | The app page *is* on that origin. |
| Session cookie | Guests use their own cookie partition, so the app gets its **own** anonymous session — and `req.user` is set for every session. |
| CSRF token | `csrfTokenMiddleware` issues a token to every session; the app reads its own from `GET /` (the `<meta name="csrf-token">`) or `GET /api/email/csrf-token`. |
| `req.user.role === 'admin'` | On a machine with no accounts, an anonymous session is admin whenever admin mode is on — and `POST /api/security/admin-mode` used to let that same anonymous session turn it on. |

The one credential an app page cannot produce is the **per-launch system
signature**: `scripts/startup.js` generates `NBOSP_SYSTEM_API_RATE_LIMIT_SECRET`
in the NW.js host process, the server child inherits it, and
`os.system-fetch` stamps an HMAC over it (`X-Nova-System-App`,
`X-Nova-System-Time`, `X-Nova-System-Signature`) on every same-origin `/api/`
`fetch()` the OS UI makes. A guest never sees the secret.

`requireSystemTrust` (`server/rate-limit-auth.js`) rejects a request without
a valid signature with `403 {code:'SYSTEM_TRUST_REQUIRED'}`. Like the
app-serve routes it is enforced only when a launch secret exists; a server
started on its own (no `startup.js`) has nothing to verify against and keeps
the earlier checks. `startup.js` always creates the secret, so every real
desktop is covered.

Routes that are reached by `<img>` or `<iframe>` elements cannot carry the
signature and are protected differently, as noted per route.

## Route table

"Gate" is what the server checks before the handler runs, beyond the global
middleware (helmet, rate limits, body limits, `X-Frame-Options`).
"App" says whether a page running inside an app `<webview>` can use the
route.

### System signature required — not reachable from an app

| Method | Path | Gate | Notes |
|---|---|---|---|
| POST | `/api/apps/serve/register` | signature + same-origin | Registered by the host when an app launches. |
| POST | `/api/apps/serve/heartbeat` | signature + same-origin | Keeps a served bundle alive. |
| DELETE | `/api/apps/serve/unregister/:sandboxId` | signature + same-origin | Called on sandbox destroy. |
| GET | `/api/apps/iframe-origin` | signature + same-origin | Whether the iframe runtime is available. |
| GET | `/api/events/stream` | signature | SSE; server event timeline (the Events app). |
| POST | `/api/push/subscribe` | signature | Host push sync. |
| GET | `/api/push/stream` | signature | Device SSE stream. |
| POST | `/api/push/ack` | signature | Delivery acknowledgement. |
| GET | `/api/frame-check` | session, signature | Browser frame-embeddability probe; SSRF-hardened. |
| POST | `/api/proxy` | session, CSRF, signature | Outbound app network proxy (`nova:net:fetch` for external URLs; the IPC handler checks `net:external` first). HTTPS only, private hosts refused, per-hop DNS pinning. |

`/api/security/*` — all behind the signature, then session + CSRF (writes)
and, where noted, the admin role:

| Method | Path | Additional check |
|---|---|---|
| GET | `/api/security/admin-mode` | — |
| POST | `/api/security/admin-mode` | CSRF; admin account required once accounts exist |
| GET | `/api/security/audit` | non-admins see only their own session's entries |
| GET | `/api/security/sessions` | non-admins see only their own session |
| DELETE | `/api/security/sessions/:id` | CSRF; own session unless admin |
| POST | `/api/security/report` | CSRF; may only block non-private IPs |
| GET | `/api/security/settings` | non-admins get the reduced set |
| PUT | `/api/security/settings` | CSRF; admin |
| GET | `/api/security/blocked-ips` | admin |
| POST | `/api/security/blocked-ips` | CSRF; admin |
| DELETE | `/api/security/blocked-ips/:ip` | CSRF; admin |
| GET | `/api/security/suspicious` | admin |
| PATCH | `/api/security/suspicious/:id` | CSRF; admin |
| POST | `/api/security/export` | CSRF; admin |

`/api/auth/*` — all behind the signature, then the route's own gate:

| Method | Path | Additional check |
|---|---|---|
| GET | `/api/auth/users`, `/api/auth/policies`, `/api/auth/session` | none (public-safe fields only) |
| POST | `/api/auth/login`, `/api/auth/setup`, `/api/auth/reverify`, `/api/auth/webauthn/login/options`, `/api/auth/webauthn/login/finish` | CSRF-exempt (identity-establishing verbs); own limiter tier |
| POST | `/api/auth/logout`, `/api/auth/lock`, `/api/auth/suspend` | CSRF |
| GET | `/api/auth/usage` | active session |
| POST | `/api/auth/change-pin`, `/api/auth/change-passphrase`, `/api/auth/permissions/check`, `/api/auth/permissions/seal` | CSRF; active session |
| POST | `/api/auth/webauthn/register/options`, `/api/auth/webauthn/register/finish` | CSRF; active session (enrolling another account needs admin) |
| GET / DELETE | `/api/auth/webauthn/credentials[/:credId]` | active session (DELETE also CSRF) |
| GET / POST / PATCH / DELETE | `/api/auth/admin/users[/:uid]`, `…/disable`, `…/enable`, `…/lock`, `…/unlock`, `…/force-logout`, `…/reset-credential`, `…/credentials/pin`, `…/credentials/passphrase`, `…/webauthn[/:credId]` | CSRF on writes; admin role, re-checked per request |
| GET / PUT | `/api/auth/admin/policies` | CSRF on write; admin |
| GET | `/api/auth/admin/events`, `/api/auth/admin/events/export`, `/api/auth/admin/usage` | admin |
| POST | `/api/auth/admin/wipe` | CSRF; owner |

`/api/email/*` — behind the signature except the preview document:

| Method | Path | Additional check |
|---|---|---|
| GET | `/api/email/csrf-token`, `/api/email/restore`, `/api/email/startup` | — |
| POST | `/api/email/connect`, `/api/email/disconnect` | credentials in body / session |
| GET | `/api/email/folders`, `/api/email/messages`, `/api/email/message`, `/api/email/search` | `requireCreds` (credentials stored in this session only) |
| POST | `/api/email/batch`, `/api/email/send`, `/api/email/preview` | `requireCreds` |
| GET | `/api/email/preview/:token` | **no signature** — loaded as `<iframe src>`. 192-bit random token, recorded on the creating session and checked on read. |

### Signature or URL grant — not usable for a URL of the app's choosing

| Method | Path | Gate | Notes |
|---|---|---|---|
| GET | `/api/email-image` | session + **either** a system signature **or** a `grant` for exactly `url` | Source of `<img>` elements in sanitized email HTML. `sanitizeEmailHtml` (`email/helpers.js`) signs each remote image URL it rewrites with `HMAC(secret, "email-image\n" + url)`; the proxy accepts a URL only with its grant, so an app page can load the images of an email it was already given and nothing else. External hosts only, `image/*` only, per-hop SSRF checks. |

### Public by design — reachable from an app, nothing to protect

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | `{status:'ok'}` |
| GET | `/api/security/strip-tracking` | Pure URL rewrite; no network. |
| POST | `/api/os/log` | Bounded serial-console mirror (50 lines, 2000 chars each, control bytes stripped). An operator diagnostics sink, **not** a security boundary: an app can add lines to it. |
| GET | `/api/apps/serve/:sandboxId/{*file}` | The app bundle itself, under the relaxed app CSP. |
| GET | `/api/favicon` | Icon proxy; private hosts and DNS-rebinding refused. |
| GET | `/api/apps/list`, `/api/apps/registry`, `/api/apps/permissions`, `/api/security/status`, `/api/security/sandbox-check`, `/api/user/profile`, `/api/user/preferences`, `/api/user/sessions`, `/api/files/list`, `/api/files/search`, `/api/files/metadata` | Stubs for the prefetch manager; fixed empty responses. |

### Untrusted by design

| Method | Path | Gate | Notes |
|---|---|---|---|
| POST | `/api/push/publish` | a valid subscription `token` | App backends publish through it; the token proves which app's subscribers the message targets. Rate-limited with the global `/api/` budget. |

## Adding a route

- Called only by the OS UI? Mount it behind `requireSystemTrust` and call it
  with `fetch()` and a string URL from the host page, so `os.system-fetch`
  signs it. Never read the secret or build the headers yourself.
- Loaded by an `<img>`, `<iframe>`, `<script>` or `EventSource`? It cannot be
  signed: protect it with an unguessable, bound value instead (the preview
  token or the email-image grant are the two existing patterns).
- Meant for apps? It does not belong on this server: apps use the IPC bridge
  (`nova:*` channels), which checks permissions in the host.

## Tests

`NBOSP/tests/server/host-api-trust.test.js` mounts the real routers through
`mountRoutes()` and checks every family above: unsigned requests are refused
once a launch secret exists, signed ones reach the handler, the preview
document stays reachable, and the email-image grant is URL-bound.
