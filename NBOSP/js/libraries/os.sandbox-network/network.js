'use strict';

// os.sandbox-network — URL classification + net handlers + authed fetch.
//
// Extracted verbatim from js/platform/security/app-sandbox.js.
// the host/IP
// classification tables (INTERNAL_HOSTS, private-range checks,
// resolveAndClassifyUrl/resolveAndClassifyWebSocketUrl), the app proxy
// header builder, csrfToken, authedJsonFetch, the fetch/websocket
// handlers with their rate/framing limits and webSocketSendTimesByApp.

const g = (typeof window !== 'undefined' ? window : globalThis);
const { grantedFor, t } = g.SandboxPermissionsKit;
const { activeSandboxes } = g.SandboxStateKit;
const { encodeBase64Bytes, generateRequestId, handleEventsSubscribe, log, respond, respondError, sharedTextEncoder, systemAppRateLimitHeaders } = g.SandboxIpcKit;

  function appNetworkProxyHeaders(app) {
    if (!app?.id || typeof require !== 'function' || typeof process === 'undefined') return {};
    const secret = process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET;
    if (!secret) return {};
    const timestamp = String(Date.now());
    const signature = require('crypto')
      .createHmac('sha256', secret)
      .update(`${timestamp}\n${app.id}\napp-proxy`)
      .digest('hex');
    return {
      'X-Nova-App-ID': app.id,
      'X-Nova-App-Time': timestamp,
      'X-Nova-App-Signature': signature,
    };
  }
  const ALLOWED_HTTP_METHODS = new Set([
    'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS',
  ]);

  const INTERNAL_HOSTS = new Set(['localhost', 'api.novabyte.internal']);
  const BLOCKED_METADATA_HOSTS = new Set(['169.254.169.254', 'fd00:ec2::254']);
  const ALLOWED_WEB_PROTOCOLS = new Set(['http:', 'https:']);

  // Cloud metadata endpoints — checked ahead of, and independent of, the
  // internal/external classification below. isInternalHost correctly
  // classifies these as internal (they're link-local), which means any app
  // holding an ordinary net:internal grant (intended for talking to
  // api.novabyte.internal) could also reach them directly and pull
  // instance credentials. There's no legitimate reason a third-party
  // sandboxed app should ever reach these regardless of what network
  // permission it holds, so they get a hard deny here rather than being
  // bundled into the same grant as first-party internal services.
  // 169.254.169.254 covers AWS/GCP/Azure/DigitalOcean's IMDS; fd00:ec2::254
  // is AWS's IPv6 equivalent.
  // Resolve a URL string against the current origin and classify it as
  // internal or external. Handles protocol-relative URLs (//host/path) safely
  // by always resolving through new URL(rawUrl, window.location.origin).
  //
  // Without this, an app could pass "//evil.com/foo" to net:fetch and have it
  // treated as internal because the original check only looked at the leading
  // "/" character.
  function resolveAndClassifyUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || rawUrl === '') {
      return { valid: false, error: 'Invalid URL' };
    }
    let resolved;
    try {
      resolved = new URL(rawUrl, window.location.origin);
    } catch {
      return { valid: false, error: 'Invalid URL' };
    }
    if (!ALLOWED_WEB_PROTOCOLS.has(resolved.protocol)) {
      return { valid: false, error: 'Only http and https URLs are allowed' };
    }
    if (BLOCKED_METADATA_HOSTS.has(resolved.hostname.toLowerCase())) {
      return { valid: false, error: 'Cloud metadata endpoints are not reachable from apps' };
    }
    // SECURITY (2026-12-21 audit, finding M2): the WebSocket classifier
    // already treats single-label and .local/.lan/… names as internal —
    // fetch must too, or an app holding only net:external could reach
    // router.lan / intranet hosts through the server-side proxy.
    const fetchHostname = resolved.hostname.toLowerCase();
    const internalDnsSuffixes = ['.localhost', '.local', '.lan', '.internal', '.home.arpa', '.test'];
    const localDnsName = !fetchHostname.includes('.') || internalDnsSuffixes.some(suffix => fetchHostname.endsWith(suffix));
    const isInternal = isInternalHost(fetchHostname) || localDnsName;
    if (!isInternal && resolved.protocol !== 'https:') {
      return { valid: false, error: 'HTTPS is required for external network requests' };
    }
    return { valid: true, url: resolved.href, isInternal };
  }

  // WebSocket destinations use their own protocols, but must enforce the
  // same public-vs-internal boundary as fetch(). Literal private/loopback,
  // link-local, first-party internal, and metadata hosts never qualify as
  // public just because the caller has the low-risk net:websocket grant.
  function resolveAndClassifyWebSocketUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || rawUrl.trim() === '') {
      return { valid: false, error: 'Invalid WebSocket URL' };
    }
    let resolved;
    try {
      resolved = new URL(rawUrl);
    } catch {
      return { valid: false, error: 'Invalid WebSocket URL' };
    }
    if (!['ws:', 'wss:'].includes(resolved.protocol)) {
      return { valid: false, error: 'Only ws and wss URLs are allowed' };
    }
    if (resolved.username || resolved.password) {
      return { valid: false, error: 'Credentials in WebSocket URLs are not allowed' };
    }
    const hostname = resolved.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (BLOCKED_METADATA_HOSTS.has(hostname)) {
      return { valid: false, error: 'Cloud metadata endpoints are not reachable from apps' };
    }
    // Local-only DNS namespaces and single-label intranet names are internal
    // too, even though they are not literal private IP addresses. This blocks
    // common aliases such as router.local and printer.lan from using the
    // low-risk public-WebSocket grant alone.
    const internalDnsSuffixes = ['.localhost', '.local', '.lan', '.internal', '.home.arpa', '.test'];
    const localDnsName = !hostname.includes('.') || internalDnsSuffixes.some(suffix => hostname.endsWith(suffix));
    const isInternal = isInternalHost(hostname) || localDnsName;
    if (!isInternal && resolved.protocol !== 'wss:') {
      return { valid: false, error: 'WSS is required for external WebSocket connections' };
    }
    return { valid: true, url: resolved.href, isInternal };
  }

  // Parse a dotted-decimal IPv4 string into 4 octets, or null if it isn't
  // one. `URL` already normalizes alternate encodings (hex, octal, decimal-
  // integer, short forms like "127.1") into plain dotted-decimal before this
  // ever sees the hostname, so a strict dotted-decimal parse here is safe —
  // it's not re-opening the encodings URL already collapsed.
  function parseIPv4(hostname) {
    const parts = hostname.split('.');
    if (parts.length !== 4) return null;
    const octets = [];
    for (const p of parts) {
      if (!/^\d{1,3}$/.test(p)) return null;
      const n = Number(p);
      if (n > 255) return null;
      octets.push(n);
    }
    return octets;
  }

  // True if the given IPv4 octets fall in a loopback/private/link-local
  // range — i.e. anything that isn't routable "external" address space.
  // Covers: 127.0.0.0/8 (all loopback, not just .1), 10.0.0.0/8,
  // 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16 (link-local, which
  // includes the 169.254.169.254 cloud metadata endpoint), 0.0.0.0/8, and
  // 100.64.0.0/10 (RFC 6598 shared address space — used internally by some
  // cloud providers, so it isn't public/routable either even though it
  // isn't classic RFC1918).
  //
  // The 0.0.0.0 check used to only match the literal all-zero address
  // (0.0.0.0), not the wider /8. That mattered because Linux resolves any
  // 0.x.x.x address to loopback — http://0.1.2.3/ reaches the same place
  // as 127.0.0.1 on a Linux host, so treating only 0.0.0.0 as internal left
  // the rest of that /8 misclassified as external and routable via a plain
  // net:external grant.
  function isPrivateIPv4(octets) {
    const [a, b] = octets;
    if (a === 127) return true;
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 0) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  // True if a normalized IPv6 literal (no brackets, lowercase — which is
  // what URL.hostname already gives us) is loopback/private/link-local, or
  // wraps an internal IPv4 address (IPv4-mapped ::ffff:a.b.c.d or the
  // legacy IPv4-compatible ::a.b.c.d form).
  function isPrivateIPv6(hostname) {
    if (hostname === '::1' || hostname === '::') return true;
    // Unique local (fc00::/7) and link-local (fe80::/10).
    if (/^f[cd][0-9a-f]{2}:/.test(hostname)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(hostname)) return true;
    // IPv4-mapped (::ffff:a.b.c.d) or IPv4-compatible (::a.b.c.d) — the
    // embedded IPv4 address is what actually gets routed to, so classify
    // by that.
    const mapped = /^::(?:ffff:)?(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(hostname);
    if (mapped) {
      const octets = parseIPv4(mapped[1]);
      return octets ? isPrivateIPv4(octets) : false;
    }
    return false;
  }

  function isInternalHost(hostname) {
    const h = String(hostname || '').toLowerCase();
    if (INTERNAL_HOSTS.has(h)) return true;

    const v4 = parseIPv4(h);
    if (v4) return isPrivateIPv4(v4);

    // URL.hostname strips brackets from IPv6 literals, but check both
    // forms defensively in case this is ever called with a raw value.
    const v6 = h.startsWith('[') && h.endsWith(']') ? h.slice(1, -1) : h;
    if (v6.includes(':')) return isPrivateIPv6(v6);

    return false;
  }

  // Admin: audit / system / apps / users
  //
  // admin:* is the only permission category gated by something below the
  // app-permission layer — /api/security/* checks req.user.role === 'admin'
  // server-side, which reflects a real local admin-state flag (see
  // server/security/admin-state.js) instead of being permanently false.
  // Two gates have to agree: AppPermissionManager (per-app grant, same as
  // every other permission) AND the local admin flag (per-machine, off by
  // default, toggled in Settings). An app can be granted admin:audit and
  // still get nothing back if the machine itself isn't in admin mode —
  // that's intentional, not a bug: granting an app the permission means
  // "if this machine is ever in admin mode, this app may use it," not
  // "make this machine an admin machine."
  //
  // There's no user-account CRUD anywhere in this codebase (no
  // create/delete/edit-user route exists), so admin:users maps to session
  // management (list/revoke active sessions) rather than invented account
  // operations. admin:apps has no dedicated route of its own in
  // security/routes.js; it's folded into admin:system's settings surface
  // for now since nothing else under /api/security exists for it.

  function csrfToken() {
    // Multi-user: the CSRF token belongs to the SESSION, and the active
    // account's session is the one this host fetches with (X-Nova-Session
    // below). The boot-injected meta tag belongs to the anonymous page
    // session — using it for an authed request would fail the CSRF check.
    if (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.() &&
        typeof window !== 'undefined' && window.SessionManager?.csrf) {
      const active = window.SessionManager.csrf();
      if (active) return active;
    }
    return document.querySelector('meta[name="csrf-token"]')?.content || '';
  }

  // Shared helper for admin and mail proxies — both need the same
  // JSON-in/JSON-out shape with a CSRF header. Previously duplicated as
  // adminFetch and mailFetch with identical bodies.
  async function authedJsonFetch(path, options = {}) {
    // Multi-user: present the active session's bearer token so admin/mail
    // proxies authenticate as the signed-in account. The token lives in host
    // memory only — this is host-realm code, never handed to webviews.
    const sessionHeaders = {};
    if (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.() && window.SessionManager?.token) {
      const token = window.SessionManager.token();
      if (token) sessionHeaders['X-Nova-Session'] = token;
    }
    const res = await fetch(path, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken(),
        ...sessionHeaders,
        ...(options.headers || {}),
        ...systemAppRateLimitHeaders(options.app),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
    let json = null;
    try { json = await res.json(); } catch { /* non-JSON error page, fall through */ }
    return { status: res.status, ok: res.ok, json };
  }

  // Network: fetch

  const APP_FETCH_TIMEOUT_MS = 15_000;
  const APP_FETCH_RESPONSE_MAX_BYTES = 8 * 1024 * 1024;
  const APP_WEBSOCKET_MAX_PER_APP = 4;
  const APP_WEBSOCKET_MAX_FRAME_BYTES = 1024 * 1024;
  const APP_WEBSOCKET_MAX_SENDS_PER_SECOND = 30;
  const APP_WEBSOCKET_OPEN_TIMEOUT_MS = 10_000;
  const webSocketSendTimesByApp = new Map();

  function appWebSocketCount(appId, currentSandbox) {
    const sandboxes = [...activeSandboxes.values()].filter(sandbox => sandbox.appId === appId);
    if (currentSandbox && !sandboxes.includes(currentSandbox)) sandboxes.push(currentSandbox);
    return sandboxes.reduce((count, sandbox) => count + (sandbox.wsConnections?.size || 0), 0);
  }

  async function readAppResponseBody(response, maxBytes) {
    const declaredLength = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      try { await response.body?.cancel?.(); } catch (_) { /* response is rejected */ }
      throw Object.assign(new Error(`Response exceeds the ${maxBytes} byte limit`), { code: 'PAYLOAD_TOO_LARGE' });
    }
    if (!response.body?.getReader) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > maxBytes) {
        throw Object.assign(new Error(`Response exceeds the ${maxBytes} byte limit`), { code: 'PAYLOAD_TOO_LARGE' });
      }
      return bytes;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw Object.assign(new Error(`Response exceeds the ${maxBytes} byte limit`), { code: 'PAYLOAD_TOO_LARGE' });
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  }

  async function handleNetFetch({ payload, requestId, app, webview }) {
    const { url: rawUrl, method, headers, body, bodyEncoding } = payload ?? {};
    if (!rawUrl) {
      return respondError(webview, 'nova:net:fetch', requestId, 'INVALID_ARGS', 'url is required');
    }
    const safeMethod = (method || 'GET').toUpperCase();
    if (!ALLOWED_HTTP_METHODS.has(safeMethod)) {
      return respondError(webview, 'nova:net:fetch', requestId, 'INVALID_ARGS', `Method not allowed: ${safeMethod}`);
    }
    // Resolve and classify the URL in one pass. This catches protocol-relative
    // URLs (//evil.com) that the old leading-slash check missed.
    const classified = resolveAndClassifyUrl(rawUrl);
    if (!classified.valid) {
      return respondError(webview, 'nova:net:fetch', requestId, 'INVALID_ARGS', classified.error);
    }
    const netPerm = classified.isInternal ? 'net:internal' : 'net:external';
    if (!grantedFor(app, netPerm)) {
      return respondError(webview, 'nova:net:fetch', requestId, 'PERMISSION_DENIED', `${netPerm} permission required`);
    }
    const vpnActive = window.NovaVPNService?.isActiveForSync?.(app.id) === true;
    if (vpnActive && classified.isInternal) {
      return respondError(webview, 'nova:net:fetch', requestId, 'VPN_ROUTE_DENIED', 'Internal destinations are unavailable while this app VPN is active');
    }
    // SECURITY (2026-11-15 audit, finding H3): the internal branch below
    // executes this fetch in the HOST page. Same-origin /api/ URLs would
    // therefore ride the host's express-session cookie (the entire
    // authenticated server surface — /api/email/*, /api/auth/*, the admin
    // family), and the window.fetch wrapper installed by system-fetch.js
    // signs EVERY same-origin /api fetch made in this document, so the
    // server's isTrustedSystemAppRequest() would exempt these calls from the
    // API rate limiters too. An app holding only net:internal could
    // otherwise read the user's mailbox, send mail as them, and drive every
    // cookie-authenticated route at unlimited rate — bypassing the mail:* /
    // admin:* permission model the IPC bridge otherwise enforces (its own
    // header comment says sandboxed apps' direct server calls stay
    // rate-limited "by design").
    //
    // The one sanctioned same-origin /api surface is the app's own served
    // bundle content (/api/apps/serve/<sandbox>/...) — public, per-sandbox,
    // no authenticated server state — which keeps relative bundle fetches
    // (fetch('manifest.json') inside a sandboxed app) working. Every other
    // /api path must go through the permission-checked IPC handlers.
    if (classified.isInternal) {
      let sameOriginApiPath = null;
      try {
        const u = new URL(classified.url);
        if (u.origin === window.location.origin && u.pathname.startsWith('/api/')) {
          sameOriginApiPath = u.pathname;
        }
      } catch (_) { /* resolveAndClassifyUrl already validated the URL */ }
      if (sameOriginApiPath && !sameOriginApiPath.startsWith('/api/apps/serve/')) {
        return respondError(webview, 'nova:net:fetch', requestId, 'PERMISSION_DENIED',
          'Direct access to host API routes is not available to apps — use the nova IPC bridge instead');
      }
      // Apps register files for their own previews through this relay (App
      // Manager). Those documents get the same opaque origin as every other
      // webview-runtime page: the server applies its default sandbox tokens
      // when a registration names none, and honours `sandbox: ''` only from
      // the host, so an app's own value never travels with the relayed body.
      if (sameOriginApiPath === '/api/apps/serve/register' && safeMethod === 'POST' && typeof requestBody === 'string') {
        try {
          const parsed = JSON.parse(requestBody);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'sandbox' in parsed) {
            delete parsed.sandbox;
            requestBody = JSON.stringify(parsed);
          }
        } catch { /* not a JSON body: the server rejects it as-is */ }
      }
    }
    g.SandboxStorageKit.StorageLedger.noteRequest(app.id);
    // Normalize headers to a plain object — apps can pass a Headers instance,
    // an array of pairs, or a plain object. Same conversion the shim does
    // client-side; redo here so the proxy path doesn't choke on a non-plain
    // value getting JSON.stringify'd.
    const headerObj = {};
    if (headers && typeof headers === 'object') {
      if (typeof Headers !== 'undefined' && headers instanceof Headers) {
        headers.forEach((v, k) => { headerObj[k] = v; });
      } else if (Array.isArray(headers)) {
        for (const pair of headers) {
          if (Array.isArray(pair) && pair.length >= 2) {
            headerObj[String(pair[0])] = String(pair[1]);
          }
        }
      } else {
        for (const k of Object.keys(headers)) {
          headerObj[k] = String(headers[k]);
        }
      }
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), APP_FETCH_TIMEOUT_MS);
    try {
      let requestBody = body ?? null;
      if (bodyEncoding === 'base64' && typeof body === 'string') {
        try {
          const binary = atob(body);
          const maxBodyBytes = g.SandboxStorageKit.StorageLedger.getBudget(app.id, 'httpBodyBytes');
          if (binary.length > maxBodyBytes) {
            return respondError(webview, 'nova:net:fetch', requestId, 'PAYLOAD_TOO_LARGE', `Binary request body exceeds the ${Math.round(maxBodyBytes / (1024 * 1024))} MiB limit`);
          }
          g.SandboxStorageKit.StorageLedger.noteBytes(app.id, { written: binary.length });
          requestBody = Uint8Array.from(binary, character => character.charCodeAt(0));
        } catch (error) {
          return respondError(webview, 'nova:net:fetch', requestId, 'INVALID_ARGS', 'Invalid base64 request body');
        }
      } else if (bodyEncoding && bodyEncoding !== 'utf8') {
        return respondError(webview, 'nova:net:fetch', requestId, 'INVALID_ARGS', 'Unsupported request body encoding');
      } else if (typeof requestBody === 'string' && requestBody.length > 0) {
        g.SandboxStorageKit.StorageLedger.noteBytes(app.id, { written: sharedTextEncoder.encode(requestBody).length });
      }
      let resStatus, resStatusText, resHeaders, resBody, resBodyEncoding = 'utf8';

      if (classified.isInternal) {
        // Same-origin requests don't hit CORS, so go direct.
        Object.assign(headerObj, systemAppRateLimitHeaders(app));
        // SECURITY (2026-11-15 audit, finding H3, cont.): credentials stay
        // off this fetch so an app-directed request can never ambiently
        // attach the host's session cookie. Cookie scoping ignores the port,
        // so without this a request to any OTHER localhost service would
        // also have transmitted the host's connect.sid — a cookie the app's
        // JS can't read but the receiving process could capture and replay
        // against the OS server as a fully authenticated session. The
        // sanctioned internal targets (the app's own served bundle) need
        // no cookies, so nothing legitimate loses anything.
        const res = await fetch(classified.url, {
          method: safeMethod,
          headers: headerObj,
          body: requestBody,
          credentials: 'omit',
          signal: controller.signal,
        });
        resStatus = res.status;
        resStatusText = res.statusText;
        resHeaders = Object.fromEntries(res.headers.entries());
        const contentType = (res.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
        const isTextual = contentType.startsWith('text/')
          || contentType === 'application/json'
          || contentType === 'application/javascript'
          || contentType === 'application/xml'
          || contentType === 'application/x-www-form-urlencoded'
          || contentType.endsWith('+json')
          || contentType.endsWith('+xml');
        const responseBytes = await readAppResponseBody(res, APP_FETCH_RESPONSE_MAX_BYTES);
        g.SandboxStorageKit.StorageLedger.noteBytes(app.id, { read: responseBytes.byteLength });
        if (isTextual) {
          resBody = new TextDecoder().decode(responseBytes);
        } else {
          resBody = encodeBase64Bytes(responseBytes);
          resBodyEncoding = 'base64';
        }
      } else {
        // External requests go through the server-side proxy. A direct fetch()
        // from this document would be subject to the target server's CORS
        // policy (most external APIs don't allow browser-origin requests),
        // so we hand the request to /api/proxy, which makes it server-to-server.
        const proxyHeaders = appNetworkProxyHeaders(app);
        if (vpnActive && !proxyHeaders['X-Nova-App-ID']) {
          return respondError(webview, 'nova:net:fetch', requestId, 'VPN_ROUTE_UNAVAILABLE', 'Cannot authenticate this app to the VPN network proxy');
        }
        const { status: proxyStatus, ok, json: proxyJson } = await authedJsonFetch('/api/proxy', {
          method: 'POST',
          app,
          headers: proxyHeaders,
          signal: controller.signal,
          body: { url: classified.url, method: safeMethod, headers: headerObj, body: body ?? null, bodyEncoding: bodyEncoding || 'utf8' },
        });
        if (!ok) {
          return respondError(webview, 'nova:net:fetch', requestId, 'NETWORK_ERROR', proxyJson?.error || `Proxy request failed (${proxyStatus})`);
        }
        resStatus = proxyJson.status;
        resStatusText = proxyJson.statusText;
        resHeaders = proxyJson.headers || {};
        resBody = proxyJson.body || '';
        resBodyEncoding = proxyJson.bodyEncoding || 'utf8';
        const responseBytes = resBodyEncoding === 'base64'
          ? atob(resBody).length
          : sharedTextEncoder.encode(resBody).length;
        if (responseBytes > APP_FETCH_RESPONSE_MAX_BYTES) {
          return respondError(webview, 'nova:net:fetch', requestId, 'PAYLOAD_TOO_LARGE',
            `Response exceeds the ${APP_FETCH_RESPONSE_MAX_BYTES} byte limit`);
        }
        g.SandboxStorageKit.StorageLedger.noteBytes(app.id, { read: responseBytes });
      }

      return respond(webview, 'nova:net:fetch', requestId, {
        success: true,
        status: resStatus,
        statusText: resStatusText,
        headers: resHeaders,
        body: resBody,
        bodyEncoding: resBodyEncoding,
      });
    } catch (e) {
      const timedOut = controller.signal.aborted;
      return respondError(webview, 'nova:net:fetch', requestId,
        e?.code || (timedOut ? 'TIMEOUT' : 'NETWORK_ERROR'),
        timedOut ? `Request timed out after ${APP_FETCH_TIMEOUT_MS} ms` : e?.message || String(e));
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // Network: WebSocket

  function hasWebSocketPermission(app, isInternal) {
    return grantedFor(app, 'net:websocket')
      && (!isInternal || grantedFor(app, 'net:internal'));
  }

  function disposeWebSocket(wsState) {
    if (!wsState || wsState.disposed) return;
    wsState.disposed = true;
    try { wsState.dispose?.(); } catch (error) { log('warn', 'VPN WebSocket cleanup failed', error); }
  }

  function closeWebSocketsForRevokedPermission(sandbox, permission) {
    if (!sandbox?.wsConnections) return 0;
    let closed = 0;
    for (const [wsId, wsState] of [...sandbox.wsConnections]) {
      if (permission === 'net:internal' && !wsState.isInternal) continue;
      if (permission !== 'net:websocket' && permission !== 'net:internal') continue;
      sandbox.wsConnections.delete(wsId);
      try { wsState.ws.close(1000, 'WebSocket permission revoked'); } catch { /* already closed */ }
      disposeWebSocket(wsState);
      closed++;
    }
    return closed;
  }

  // One incoming frame as it crosses the JSON transport: { data, bytes }
  // for text, { data: base64, encoding: 'base64', bytes } for binary, a
  // Promise of either for Blob frames, null for anything unrecognized.
  function wsFrameTransport(data) {
    if (typeof data === 'string') return { data, bytes: sharedTextEncoder.encode(data).length };
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      return data.arrayBuffer().then(wsFrameTransport);
    }
    let bytes = null;
    if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
    else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    else if (typeof Buffer !== 'undefined' && Buffer.isBuffer(data)) bytes = new Uint8Array(data);
    if (!bytes) return null;
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { data: g.btoa(binary), encoding: 'base64', bytes: bytes.length };
  }

  async function handleNetWebsocket({ payload, requestId, app, webview, sandbox }) {
    const { url, protocols } = payload ?? {};
    if (!url) {
      return respondError(webview, 'nova:net:websocket', requestId, 'INVALID_ARGS', 'url is required');
    }
    if (typeof WebSocket === 'undefined') {
      return respondError(webview, 'nova:net:websocket', requestId, 'UNAVAILABLE', 'WebSocket not supported');
    }
    if (!grantedFor(app, 'net:websocket')) {
      return respondError(webview, 'nova:net:websocket', requestId, 'PERMISSION_DENIED', 'net:websocket permission required');
    }
    if (appWebSocketCount(app.id, sandbox) >= APP_WEBSOCKET_MAX_PER_APP) {
      return respondError(webview, 'nova:net:websocket', requestId, 'RESOURCE_LIMIT',
        `An app may have at most ${APP_WEBSOCKET_MAX_PER_APP} open WebSockets`);
    }
    const classified = resolveAndClassifyWebSocketUrl(url);
    if (!classified.valid) {
      return respondError(webview, 'nova:net:websocket', requestId, 'INVALID_ARGS', classified.error);
    }
    if (classified.isInternal && !grantedFor(app, 'net:internal')) {
      return respondError(webview, 'nova:net:websocket', requestId, 'PERMISSION_DENIED', 'net:internal permission required for private or first-party WebSocket destinations');
    }
    let ws;
    let disposeVpnSocket = null;
    try {
      if (window.NovaVPNService?.isActiveForSync?.(app.id)) {
        if (classified.isInternal) {
          return respondError(webview, 'nova:net:websocket', requestId, 'VPN_ROUTE_DENIED', 'Internal destinations are unavailable while this app VPN is active');
        }
        const connection = await window.NovaVPNService.openWebSocket(app.id, classified.url, protocols);
        if (!connection?.socket) {
          return respondError(webview, 'nova:net:websocket', requestId, 'VPN_ROUTE_UNAVAILABLE', 'Could not establish this WebSocket through the active VPN');
        }
        ws = connection.socket;
        disposeVpnSocket = connection.dispose;
      } else {
        ws = protocols?.length
          ? new WebSocket(classified.url, protocols)
          : new WebSocket(classified.url);
      }
    } catch (e) {
      try { disposeVpnSocket?.(); } catch (error) { log('warn', 'VPN WebSocket cleanup failed', error); }
      return respondError(webview, 'nova:net:websocket', requestId, 'INVALID_ARGS', e?.message || 'Unknown error');
    }
    // Binary frames as ArrayBuffer: they are carried to the guest as base64
    // (see wsFrameTransport) instead of a Blob the JSON transport drops.
    try { ws.binaryType = 'arraybuffer'; } catch (_) { /* provider socket without a settable binaryType */ }
    if (!hasWebSocketPermission(app, classified.isInternal)) {
      try { ws.close(1000, 'WebSocket permission revoked'); } catch { /* already closed */ }
      disposeWebSocket({ dispose: disposeVpnSocket });
      return respondError(webview, 'nova:net:websocket', requestId, 'PERMISSION_DENIED', 'Required WebSocket permission was revoked');
    }
    const wsId = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const wsState = {
      ws,
      appId: app.id,
      isInternal: classified.isInternal,
      dispose: disposeVpnSocket,
      disposed: false,
      open: false,
    };
    // Track the WebSocket so destroy() can close it when the sandbox is torn
    // down. Without this, sockets would outlive their app and leak.
    if (sandbox) {
      if (!sandbox.wsConnections) sandbox.wsConnections = new Map();
      sandbox.wsConnections.set(wsId, wsState);
    }
    let openSettled = false;
    const openTimer = setTimeout(() => {
      if (openSettled) return;
      openSettled = true;
      try { ws.close(); } catch (_) { /* timed out socket */ }
      disposeWebSocket(wsState);
      sandbox?.wsConnections?.delete(wsId);
      respondError(webview, 'nova:net:websocket', requestId, 'TIMEOUT',
        `WebSocket did not open within ${APP_WEBSOCKET_OPEN_TIMEOUT_MS} ms`);
    }, APP_WEBSOCKET_OPEN_TIMEOUT_MS);
    ws.onopen = () => {
      if (openSettled) return;
      openSettled = true;
      clearTimeout(openTimer);
      if (!hasWebSocketPermission(app, classified.isInternal)) {
        try { ws.close(1000, 'WebSocket permission revoked'); } catch { /* already closed */ }
        disposeWebSocket(wsState);
        sandbox?.wsConnections?.delete(wsId);
        respondError(webview, 'nova:net:websocket', requestId, 'PERMISSION_DENIED', 'Required WebSocket permission was revoked');
        return;
      }
      wsState.open = true;
      respond(webview, 'nova:net:websocket', requestId, { success: true, wsId, readyState: ws.readyState });
    };
    ws.onmessage = (e) => {
      if (!hasWebSocketPermission(app, classified.isInternal)) {
        try { ws.close(1000, 'WebSocket permission revoked'); } catch { /* already closed */ }
        disposeWebSocket(wsState);
        sandbox?.wsConnections?.delete(wsId);
        return;
      }
      // Blob frames (a provider socket, or a runtime ignoring binaryType)
      // only yield their bytes asynchronously.
      const frame = wsFrameTransport(e.data);
      if (frame && typeof frame.then === 'function') {
        frame.then(deliverFrame);
        return;
      }
      deliverFrame(frame);
    };
    const deliverFrame = (frame) => {
      if (!frame) return;
      if (frame.bytes > APP_WEBSOCKET_MAX_FRAME_BYTES) {
        try { ws.close(1009, 'Frame exceeds OS limit'); } catch (_) { /* socket will be removed on close */ }
        respond(webview, 'nova:net:ws:error', generateRequestId(), {
          wsId, error: `WebSocket frame exceeds ${APP_WEBSOCKET_MAX_FRAME_BYTES} bytes`,
        });
        return;
      }
      // Text frames ride as strings; binary frames as base64 — a Blob or
      // ArrayBuffer stringifies to {} on this JSON transport and the app
      // received an empty object where its bytes should be. The shim turns
      // an `encoding: 'base64'` frame back into the documented Blob.
      const push = frame.encoding ? { wsId, data: frame.data, encoding: frame.encoding } : { wsId, data: frame.data };
      respond(webview, 'nova:net:ws:message', generateRequestId(), push);
      // Mirror the push onto the OS event bus so apps subscribed via
      // nova:events:subscribe (window.nova.onEvent / novaOS.events.on) —
      // including apps that opened this socket through the raw channels —
      // receive it too. The per-webview respond above only ever reaches
      // wrapper/facade listeners registered per wsId. The appId in the
      // payload is what handleEventsSubscribe filters on; without it every
      // subscriber to the bus name would hear every app's socket traffic.
      OS?.events?.emit?.('nova:net:ws:message', { appId: app.id, ...push });
    };
    ws.onerror = () => {
      if (!hasWebSocketPermission(app, classified.isInternal)) {
        if (!openSettled) {
          openSettled = true;
          clearTimeout(openTimer);
        }
        try { ws.close(1000, 'WebSocket permission revoked'); } catch { /* already closed */ }
        disposeWebSocket(wsState);
        sandbox?.wsConnections?.delete(wsId);
        return;
      }
      if (!openSettled) {
        openSettled = true;
        clearTimeout(openTimer);
        disposeWebSocket(wsState);
        sandbox?.wsConnections?.delete(wsId);
        respondError(webview, 'nova:net:websocket', requestId, 'CONNECT_FAILED', 'WebSocket connection failed before opening');
      }
      respond(webview, 'nova:net:ws:error', generateRequestId(), { wsId, error: 'WebSocket error' });
      OS?.events?.emit?.('nova:net:ws:error', { appId: app.id, wsId, error: 'WebSocket error' });
    };
    ws.onclose = (e) => {
      if (!openSettled) {
        openSettled = true;
        clearTimeout(openTimer);
        respondError(webview, 'nova:net:websocket', requestId, 'CONNECT_FAILED',
          'WebSocket closed before opening');
      }
      respond(webview, 'nova:net:ws:close', generateRequestId(), {
        wsId, code: e.code, reason: e.reason, clean: e.wasClean,
      });
      OS?.events?.emit?.('nova:net:ws:close', {
        appId: app.id, wsId, code: e.code, reason: e.reason, clean: e.wasClean,
      });
      disposeWebSocket(wsState);
      sandbox?.wsConnections?.delete(wsId);
    };
    // Response is sent asynchronously via onopen; nothing to return here.
  }

  async function handleNetWsSend({ payload, requestId, app, sandbox, webview }) {
    const { wsId, data } = payload ?? {};
    if (typeof WebSocket === 'undefined') {
      return respondError(webview, 'nova:net:ws:send', requestId, 'UNAVAILABLE', 'WebSocket not supported');
    }
    if (!wsId || typeof wsId !== 'string') {
      return respondError(webview, 'nova:net:ws:send', requestId, 'INVALID_ARGS', 'wsId is required');
    }
    const wsState = sandbox?.wsConnections?.get(wsId);
    if (!wsState) {
      return respondError(webview, 'nova:net:ws:send', requestId, 'NOT_FOUND', 'WebSocket connection not found');
    }
    if (!hasWebSocketPermission(app, wsState.isInternal)) {
      return respondError(webview, 'nova:net:ws:send', requestId, 'PERMISSION_DENIED', 'Required WebSocket permission was revoked');
    }
    if (wsState.ws.readyState !== WebSocket.OPEN) {
      return respondError(webview, 'nova:net:ws:send', requestId, 'INVALID_STATE', 'WebSocket is not open');
    }
    // Coerce data to a string — ws.send accepts strings, ArrayBuffers,
    // and Blobs, but IPC values come through JSON.parse so anything
    // non-string here is probably an object the app meant to JSON-encode.
    let payload2send = data;
    if (payload2send == null) payload2send = '';
    else if (typeof payload2send === 'object') payload2send = JSON.stringify(payload2send);
    else payload2send = String(payload2send);
    const frameBytes = sharedTextEncoder.encode(payload2send).length;
    if (frameBytes > APP_WEBSOCKET_MAX_FRAME_BYTES) {
      return respondError(webview, 'nova:net:ws:send', requestId, 'PAYLOAD_TOO_LARGE',
        `WebSocket frame exceeds ${APP_WEBSOCKET_MAX_FRAME_BYTES} bytes`);
    }
    const now = Date.now();
    for (const [appId, timestamps] of webSocketSendTimesByApp) {
      const recentTimestamps = timestamps.filter(time => time > now - 1000);
      if (recentTimestamps.length) webSocketSendTimesByApp.set(appId, recentTimestamps);
      else webSocketSendTimesByApp.delete(appId);
    }
    const sendTimes = webSocketSendTimesByApp.get(app.id) || [];
    if (sendTimes.length >= APP_WEBSOCKET_MAX_SENDS_PER_SECOND) {
      webSocketSendTimesByApp.set(app.id, sendTimes);
      return respondError(webview, 'nova:net:ws:send', requestId, 'RATE_LIMITED',
        `An app may send at most ${APP_WEBSOCKET_MAX_SENDS_PER_SECOND} WebSocket frames per second`);
    }
    sendTimes.push(now);
    webSocketSendTimesByApp.set(app.id, sendTimes);
    try {
      wsState.ws.send(payload2send);
    } catch (e) {
      return respondError(webview, 'nova:net:ws:send', requestId, 'INVALID_STATE', e?.message || 'Failed to send');
    }
    return respond(webview, 'nova:net:ws:send', requestId, { success: true });
  }

  async function handleNetWsClose({ payload, requestId, sandbox, webview }) {
    const { wsId, code, reason } = payload ?? {};
    const wsState = sandbox?.wsConnections?.get(wsId);
    if (wsState) {
      try { wsState.ws.close(code ?? 1000, reason); } catch { /* already closed */ }
      disposeWebSocket(wsState);
      sandbox?.wsConnections?.delete(wsId);
    }
    return respond(webview, 'nova:net:ws:close', requestId, { success: true });
  }

function _resetNetworkState() {
  webSocketSendTimesByApp.clear();
}

const SandboxNetworkKit = {
  ALLOWED_HTTP_METHODS, ALLOWED_WEB_PROTOCOLS, APP_FETCH_RESPONSE_MAX_BYTES, APP_FETCH_TIMEOUT_MS, APP_WEBSOCKET_MAX_FRAME_BYTES, APP_WEBSOCKET_MAX_PER_APP, APP_WEBSOCKET_MAX_SENDS_PER_SECOND, APP_WEBSOCKET_OPEN_TIMEOUT_MS, BLOCKED_METADATA_HOSTS, INTERNAL_HOSTS, appNetworkProxyHeaders, appWebSocketCount, authedJsonFetch, closeWebSocketsForRevokedPermission, csrfToken, handleNetFetch, handleNetWebsocket, handleNetWsClose, handleNetWsSend, isInternalHost, isPrivateIPv4, isPrivateIPv6, parseIPv4, readAppResponseBody, resolveAndClassifyUrl, resolveAndClassifyWebSocketUrl, webSocketSendTimesByApp,
  _resetState: _resetNetworkState,
};
g.SandboxNetworkKit = SandboxNetworkKit;

export { SandboxNetworkKit };

