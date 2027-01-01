'use strict';

// os.sandbox-ipc — IPC plumbing + the host-service API surface.
//
// Extracted verbatim from js/platform/security/app-sandbox.js.
// respond/respondError,
// request-id generation, logging (log + serialMirror), the codec helpers,
// the app-ipc provider/service system, the events bus, API_HANDLERS with
// handleAPICall (the nova:* dispatch front door), dispatchIsolatedProcessRequest,
// setupAPIBridge/setupErrorHandling/setupPermissionRequestGate and every
// host-service handler that is not owned by the network/vpn/storage/webview
// libraries (settings, registry guard, notifications, window manager,
// clipboard, downloads, launch/home, email, share, clock, admin, system,
// mail, app list/install/uninstall, alarms, secrets, appearance, badges,
// calendar, contacts, device, locale, ready, dialogs, audit-eval).
// Cross-library handlers are late-bound through the owning kits (the
// API_HANDLERS getters below resolve at lookup time, so the dispatch
// table's value is always the installed handler).

const g = (typeof window !== 'undefined' ? window : globalThis);
const { recordMediaLease, MacPolicy, clipboardReadPermitted, clipboardWritePermitted, declaredUnitForRun, grantedFor, grantedForRun, grantedForSandbox, hasNxfDeclaration, pushPermissionGranted, pushUnitFor, secretsPermitted, t } = g.SandboxPermissionsKit;
const { activeSandboxes } = g.SandboxStateKit;

  // Event subscriptions keyed by sandboxId, then event name -> handler.
  // Kept in a separate map so cleanup can iterate without touching the sandbox
  // object's other fields.
  const eventSubscriptions = new Map();
  const pendingAppIpcCalls = new Map();
  const appIpcRateLimits = new Map();

  // Open file dialogs keyed by sandboxId, so we can tear them down when a
  // sandbox is destroyed mid-dialog (prevents orphaned overlays in the DOM).
  const openDialogs = new Map();
  const shareDialogs = new Map();

  // Constants

  const API_PREFIX = 'nova:';
  // The per-app total quota lives in the StorageLedger budget table below
  // (storageQuotaBytes, default raised from the legacy hardcoded 25 MB and
  // overridable per app) — see g.SandboxStorageKit.StorageLedger.DEFAULT_BUDGETS.
  const CLIPBOARD_HISTORY_MAX = 30;
  const DEFAULT_WINDOW_WIDTH = 800;
  const DEFAULT_WINDOW_HEIGHT = 600;
  const MIN_WINDOW_DIMENSION = 100;
  const DOWNLOAD_DIALOG_TIMEOUT_MS = 5 * 60 * 1000; // 5 min cap on save dialog

  // Notification gateway
  // Sandboxed apps never touch Notify.show() directly — everything funnels
  // through handleNotificationsShow, which enforces the limits below. This is
  // the actual security boundary: Notify.show() itself will happily execute a
  // function passed as `action` (trusted first-party callers rely on that),
  // so an app-facing payload must never pass anything but plain data through.
  const NOTIF_TITLE_MAX_LEN = 120;
  const NOTIF_BODY_MAX_LEN = 500;
  const NOTIF_ACTION_LABEL_MAX_LEN = 40;
  const ALLOWED_NOTIF_TYPES = new Set(['info', 'success', 'warning', 'error']);
  // Matches the icon set actually implemented by svgIcon() elsewhere in the
  // OS; anything else falls back to the default rather than being passed
  // through to markup/attribute contexts uninspected.
  const ALLOWED_NOTIF_ICONS = new Set([
    'archive', 'bell', 'bookmark', 'box', 'clock', 'file', 'folder', 'globe',
    'image', 'layout', 'lock', 'monitor', 'music', 'package', 'play', 'refresh',
    'search', 'sound', 'star', 'unlock', 'users', 'x',
  ]);
  // Built-in action strings handleable by Notify.showToast()'s action-button
  // switch statement. Anything else is dropped rather than forwarded, since
  // an unrecognized string is silently ignored downstream anyway (console.warn)
  // but there's no reason to let an app probe for future built-ins.
  const ALLOWED_NOTIF_ACTIONS = new Set(['settings', 'open-settings', 'openSettings', 'open-store']);
  // Sliding-window rate limit: N notifications per app per window.
  const NOTIF_RATE_LIMIT_MAX = 10;
  const NOTIF_RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
  // v2 update budget: posts that update an EXISTING tagged notification run
  // against their own, much larger window instead of the new-post budget.
  // Without this split, a download progress bar updating once a second would
  // hit the spam limiter within ten seconds.
  const NOTIF_UPDATE_RATE_LIMIT_MAX = 60;
  const NOTIF_UPDATE_RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
  // v2 payload bounds. Slugs match the sandbox-wide id pattern; channel ids
  // and tags end up inside storage keys, so they get the same treatment.
  const NOTIF_CHANNEL_ID_MAX = 64;
  const NOTIF_CHANNEL_LIMIT = 32;
  const NOTIF_TAG_MAX_LEN = 64;
  const NOTIF_ACTIONS_MAX = 3;
  const NOTIF_ACTION_ID_MAX_LEN = 40;
  const NOTIF_PROGRESS_MAX = 100000;
  const NOTIF_SLUG_RE = /^[a-zA-Z0-9_-]+$/;
  // appId -> array of timestamps (ms) within the current window.
  const notifRateLimitLog = new Map();
  // Same shape, separate budget for tagged update-in-place posts (v2).
  const notifUpdateRateLimitLog = new Map();

  // Shared TextEncoder for the base64 helpers — cheap to construct, but no
  // reason to allocate a new one per call when IPC traffic is high-frequency.
  const sharedTextEncoder = new TextEncoder();
  const sharedTextDecoder = new TextDecoder();

  // Utility helpers

  // Generate a unique request ID for IPC correlation. Prefers crypto.randomUUID
  // when available; falls back to timestamp + random otherwise.
  function generateRequestId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `req_${crypto.randomUUID()}`;
    }
    return `req_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
  }

  // Generate a unique sandbox ID. Uses crypto.randomUUID for collision
  // resistance — Date.now() alone can collide if two sandboxes are created
  // in the same millisecond.
  function generateSandboxId(appId) {
    const unique = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    return `sandbox_${appId}_${unique}`;
  }

  // Escape a string for safe HTML interpolation. Used whenever app-supplied
  // metadata (name, author, etc.) is embedded into the default shell or error
  // page. Without this, a malicious package could inject <script> tags.
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;');
  }

  // UTF-8 safe base64 encoding. btoa() throws on non-Latin1 characters, so app
  // HTML containing emoji or CJK content would crash the loader. We go through
  // TextEncoder so the full Unicode range survives the round-trip.
  function encodeBase64Utf8(text) {
    const bytes = sharedTextEncoder.encode(text);
    if (typeof bytes.toBase64 === 'function') {
      return bytes.toBase64();
    }
    // Legacy fallback for runtimes without Uint8Array.toBase64 (pre-ES2026).
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  // Inverse of encodeBase64Utf8.
  function decodeBase64Utf8(b64) {
    if (typeof Uint8Array.fromBase64 === 'function') {
      return sharedTextDecoder.decode(Uint8Array.fromBase64(b64));
    }
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return sharedTextDecoder.decode(bytes);
  }

  function encodeBase64Bytes(bytes) {
    if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  // Serial mirror for operator-visible log lines. Field debugging kept dying
  // on the same wall: the popup decision lines (763edcd) and every other
  // info/warn/error from this module go to this window's console, and THIS
  // window's console never reaches the serial console — two captures covered
  // a popup spawning and not one [AppSandbox] line appeared, while the
  // server's process.stdout (the channel carrying the [OS Build] marker and
  // the [Memory] heartbeat) provably does. The UI is served same-origin by
  // the server, so mirroring is a POST to /api/os/log, which the server
  // writes straight to its stdout — i.e. onto the serial console.
  // Fire-and-forget, never throws, debug stays console-only.
  const serialMirror = (() => {
    let windowStart = 0;
    let sentInWindow = 0;
    let dropped = 0;
    const MAX_PER_WINDOW = 40;
    const WINDOW_MS = 5000;
    function formatItem(item) {
      if (typeof item === 'string') return item;
      if (item instanceof Error) return item.stack || `${item.name}: ${item.message}`;
      try { return JSON.stringify(item) ?? String(item); } catch (e) { return String(item); }
    }
    return function mirror(level, message, ...rest) {
      try {
        const now = Date.now();
        if (now - windowStart > WINDOW_MS) { windowStart = now; sentInWindow = 0; }
        if (sentInWindow >= MAX_PER_WINDOW) { dropped += 1; return; }
        sentInWindow += 1;
        const dropNote = dropped > 0 ? `(${dropped} earlier lines dropped by throttle) ` : '';
        dropped = 0;
        const line = `${dropNote}[AppSandbox:${level}] ${message}${rest.length ? ' ' + rest.map(formatItem).join(' ') : ''}`;
        // The sink is a POST route, so it sits behind the server's CSRF gate
        // like every other one: without the token each POST is answered 403
        // CSRF_MISSING and the never-throw policy hides it — which is exactly
        // what happened in the field (the app guest's devtools filled with
        // 403s on :3003/api/os/log while serial never showed one [OS UI]
        // line). The UI window's own document carries the live session token
        // in the csrf-token meta tag injected by GET /, and csrfToken() is
        // the same accessor authedJsonFetch uses for its POSTs.
        fetch('/api/os/log', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'X-CSRF-Token': g.SandboxNetworkKit.csrfToken() },
          body: JSON.stringify({ lines: [line.slice(0, 2000)] }),
          keepalive: true,
        }).catch(() => {});
      } catch (e) { /* logging must never throw */ }
    };
  })();

  // Structured logger. Debug-level messages are gated on a window flag so
  // production builds stay quiet unless an operator opts in.
  function log(level, message, ...rest) {
    const prefix = '[AppSandbox]';
    if (level === 'error') console.error(prefix, message, ...rest);
    else if (level === 'warn') console.warn(prefix, message, ...rest);
    else if (level === 'debug') {
      if (typeof window !== 'undefined' && window.__NOVA_SANDBOX_DEBUG__) {
        console.debug(prefix, message, ...rest);
      }
    } else {
      console.log(prefix, message, ...rest);
    }
    if (level !== 'debug' && typeof fetch === 'function') {
      serialMirror(level, message, ...rest);
    }
  }

  // Validate that a value is a positive integer within optional bounds.
  // Returns the parsed integer or the fallback when invalid.
  function parsePositiveInt(value, fallback, min = 1) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed < min) return fallback;
    return parsed;
  }

  // Sanitize an app id for safe interpolation into a /data/ path segment.
  // Dots are PRESERVED so the segment is the app's real id — the same name
  // AppDirs bootstraps under ~/.local/share/novabyte/data/<appId>/ on Linux
  // — instead of a mangled com_example_app shadow folder that split each
  // app's data across two differently-named trees. Safety comes from the
  // shape check rather than from stripping dots: every unsafe character
  // (path separators, whitespace, unicode, ...) is replaced with '_', and
  // the result must START with an alphanumeric character, so '', '.', '..',
  // and any dot-led traversal shape can never survive (they collapse to
  // 'default' or a stripped form). A bare '..' therefore stays unreachable
  // exactly as before — handleAppInstall only admits signature-verified ids
  // today, but this remains the last line of defense for future install
  // paths that might skip that check.
  function sanitizeAppIdSegment(appId) {
    let segment = String(appId || 'default').replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(segment)) {
      segment = segment.replace(/^[._-]+/, '');
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(segment)) segment = 'default';
    }
    return segment;
  }

  // The /data/ segment the CALLING app owns: alias-canonicalized first (a
  // legacy id like com.nbosp.quill owns com.nbosp.textedit's data subtree —
  // the same folder AppDirs maintains for it), then reduced to a safe
  // segment. Every /data path construction and ownership comparison must go
  // through this so an app's data lives under exactly one folder name.
  function appDataSegment(appId) {
    try {
      if (window.AppOwnership?.dataSegmentForAppId) {
        return window.AppOwnership.dataSegmentForAppId(appId);
      }
    } catch (_) { /* use the legacy segment before ownership metadata is available */ }
    let canonical = appId;
    try {
      canonical = window.NovaAppIdAliases?.canonicalize?.(appId) || appId;
    } catch (_) { /* no host window (tests) — use the id as-is */ }
    return sanitizeAppIdSegment(canonical);
  }

  // Notification gateway helpers

  // Strictly whitelist and clamp an app-supplied notification payload before
  // it ever reaches Notify.show(). This is the actual security boundary:
  // Notify.show() itself will call `action` if it's a function (trusted
  // first-party callers rely on that), so nothing but plain, bounded data
  // may cross from a sandboxed app into that call.
  function sanitizeNotificationPayload(payload, appName, appId) {
    const raw = payload ?? {};

    const title = typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.slice(0, NOTIF_TITLE_MAX_LEN)
      : 'Notification';
    const body = typeof raw.body === 'string'
      ? raw.body.slice(0, NOTIF_BODY_MAX_LEN)
      : '';
    const type = ALLOWED_NOTIF_TYPES.has(raw.type) ? raw.type : 'info';
    const icon = ALLOWED_NOTIF_ICONS.has(raw.icon) ? raw.icon : null;

    // `action` must never be forwarded as anything but a plain, known string.
    // A function reference (or any other type) is dropped entirely rather
    // than coerced, since coercion here is exactly how a sandbox escape
    // would sneak through.
    const action = typeof raw.action === 'string' && ALLOWED_NOTIF_ACTIONS.has(raw.action)
      ? raw.action
      : null;
    const actionLabel = action && typeof raw.actionLabel === 'string'
      ? raw.actionLabel.slice(0, NOTIF_ACTION_LABEL_MAX_LEN)
      : null;

    return {
      title,
      body,
      type,
      // Clamp appName too — a malicious manifest could declare an absurdly
      // long name that would blow past Notify's layout assumptions.
      appName: typeof appName === 'string' ? appName.slice(0, NOTIF_TITLE_MAX_LEN) : 'App',
      appId,
      icon,
      action,
      actionLabel,
      category: 'app',
    };
  }

  // Sliding-window rate limit: returns true if `appId` is still under
  // NOTIF_RATE_LIMIT_MAX notifications within the last
  // NOTIF_RATE_LIMIT_WINDOW_MS, recording this attempt if so. Returns false
  // (and does not record) if the app is over the limit.
  function checkNotificationRateLimit(appId) {
    const now = Date.now();
    const windowStart = now - NOTIF_RATE_LIMIT_WINDOW_MS;
    const timestamps = (notifRateLimitLog.get(appId) ?? []).filter((ts) => ts > windowStart);

    if (timestamps.length >= NOTIF_RATE_LIMIT_MAX) {
      notifRateLimitLog.set(appId, timestamps);
      return false;
    }

    timestamps.push(now);
    notifRateLimitLog.set(appId, timestamps);
    return true;
  }

  // Drop the rate-limit entry for an app. Called on uninstall so the log
  // doesn't grow unbounded across the app's install/uninstall lifecycle.
  function clearNotificationRateLimit(appId) {
    notifRateLimitLog.delete(appId);
  }

  function checkNotificationUpdateRateLimit(appId) {
    const now = Date.now();
    const windowStart = now - NOTIF_UPDATE_RATE_LIMIT_WINDOW_MS;
    const timestamps = (notifUpdateRateLimitLog.get(appId) ?? []).filter((ts) => ts > windowStart);

    if (timestamps.length >= NOTIF_UPDATE_RATE_LIMIT_MAX) {
      notifUpdateRateLimitLog.set(appId, timestamps);
      return false;
    }

    timestamps.push(now);
    notifUpdateRateLimitLog.set(appId, timestamps);
    return true;
  }

  function clearNotificationUpdateRateLimit(appId) {
    notifUpdateRateLimitLog.delete(appId);
  }

  // Seed channels declared statically in the app manifest under
  // notifications.channels: [{ id, name, importance, description }]. Runs
  // before every post/createChannel — the host-side ensureChannel is
  // idempotent and cheap, so a manifest's channels are always registered by
  // the time a post names one.
  function seedManifestNotificationChannels(appId) {
    try {
      const manifest = OS?.apps?.[appId]?.manifest;
      if (manifest && typeof Notify !== 'undefined' && Notify.ensureChannelsFromManifest) {
        Notify.ensureChannelsFromManifest(appId, manifest);
      }
    } catch (e) {
      log('warn', 'notification channel manifest seeding failed for', appId, e);
    }
  }

  // v2 action buttons: [{id, label}] — ids are slugs so they can be routed
  // back to the app as opaque strings, never functions. The v1 rule that
  // keeps Notify.show() from executing app-controlled code still holds:
  // nothing but plain, bounded data crosses from a sandboxed app.
  function sanitizeNotifActions(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const a of raw.slice(0, NOTIF_ACTIONS_MAX)) {
      if (!a || typeof a !== 'object') continue;
      const id = typeof a.id === 'string' && a.id.length >= 1
        && a.id.length <= NOTIF_ACTION_ID_MAX_LEN && NOTIF_SLUG_RE.test(a.id)
        ? a.id
        : null;
      const label = typeof a.label === 'string' && a.label.trim()
        ? a.label.slice(0, NOTIF_ACTION_LABEL_MAX_LEN)
        : null;
      if (id && label) out.push({ id, label });
    }
    return out;
  }

  function sanitizeNotifProgress(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const max = Number.isFinite(raw.max) ? Math.max(1, Math.min(NOTIF_PROGRESS_MAX, Math.floor(raw.max))) : 100;
    if (raw.indeterminate === true) return { max, indeterminate: true, value: null };
    if (!Number.isFinite(raw.value)) return null;
    const value = Math.max(0, Math.min(max, Math.floor(raw.value)));
    return { value, max, indeterminate: false };
  }

  // v2 payload sanitizer: layers channel/tag/actions/progress on top of the
  // v1 clamps (which stay the security boundary for title/body/type/icon).
  // Channel *validation* (does it exist, is it muted) happens in the
  // handler against the host-side registry, not here — this function only
  // normalizes shapes and bounds.
  function sanitizeNotificationPayloadV2(payload, appName, appId) {
    const base = sanitizeNotificationPayload(payload, appName, appId);
    const raw = payload ?? {};
    const channelId = typeof raw.channelId === 'string' && raw.channelId.length >= 1
      && raw.channelId.length <= NOTIF_CHANNEL_ID_MAX
      ? raw.channelId
      : 'general';
    const tag = typeof raw.tag === 'string' && raw.tag.length >= 1 && raw.tag.length <= NOTIF_TAG_MAX_LEN
      ? raw.tag
      : null;
    return {
      ...base,
      channelId,
      tag,
      // Field-wise update contract (see NOVAAPP.md): a tagged post that
      // OMITS actions/progress keeps the previous values — only an explicit
      // actions: [] or progress: null clears them. Normalizing an omitted
      // field to [] / null here silently erased every tagged update's
      // buttons and progress bar, breaking progress tickers and chat
      // previews that legitimately re-post title/body only.
      actions: raw.actions === undefined ? undefined : sanitizeNotifActions(raw.actions),
      progress: raw.progress === undefined ? undefined : sanitizeNotifProgress(raw.progress),
    };
  }

  // Response helpers

  // Send a response back to the sandboxed app.
  //
  // <webview> guests have no parent/embedder window reference at all
  // (window.parent === window for a <webview> guest — confirmed empirically,
  // and matches spec: a window with no parent has parent === itself).
  // postMessage from the host to some captured "source" reference was never
  // reachable, because no such reference is ever set — the guest can't
  // postMessage to the host either, for the same reason (see setupAPIBridge,
  // which reads guest->host messages via the webview's 'consolemessage' DOM
  // event instead).
  //
  // For host->guest, webview.executeScript(...) is a real, confirmed-working
  // NW.js API already used elsewhere in this codebase (see browser.js's
  // URL/title polling and context-menu injection). This pushes the response
  // directly into a well-known array (window.__novaInbox), which the
  // isolated-world transport script's poller drains and relays on to the
  // main-world capability shim via postMessage.
  //
  // Deliberately NOT { mainWorld: true } here — window.__novaInbox now
  // lives inside the isolated-world transport script injected via
  // addContentScripts (see buildIsolatedTransportScript), not on the
  // guest's own main-world window. executeScript's default (mainWorld:
  // false / omitted) targets that same isolated world, which is exactly
  // where this needs to land. A guest page's own script — including one
  // that has redefined window.__novaInbox, Array.prototype methods, or
  // anything else in its own main-world realm — cannot see or interfere
  // with this call, because isolated and main worlds share the DOM but
  // not JS globals.
  //
  // Data is passed as base64-encoded JSON rather than interpolated directly
  // into the injected code string. JSON.stringify does not escape backticks
  // or `${...}`, so an app-supplied value living inside `result` (e.g. an
  // echoed filename) could otherwise break out of the template literal below
  // and run arbitrary code in the target context. Base64's alphabet
  // (A-Za-z0-9+/=) can't contain any of those characters, so splicing it in
  // needs no further escaping. We embed it via JSON.stringify so the JS
  // string literal is well-formed regardless of base64 padding characters.
  function respond(webview, type, requestId, result, error = null) {
    if (typeof webview?.__directResponder === 'function') {
      try {
        webview.__directResponder({ type: `${type}:response`, requestId, result, error });
      } catch (e) {
        log('error', `Failed to respond directly to ${type}:`, e);
      }
      return;
    }
    try {
      const json = JSON.stringify({ type: `${type}:response`, requestId, result, error });
      const b64 = encodeBase64Utf8(json);
      const b64Literal = JSON.stringify(b64);
      // The injected code returns true on success / false on a caught parse
      // error, so the executeScript callback's results array actually means
      // something. executeScript's callback is (results), not (err); the
      // injected push statement returns undefined either way, so we wrap it
      // in a try/catch that returns a boolean.
      const code = `(function(){try{var binary=atob(${b64Literal});var bytes=Uint8Array.from(binary,function(character){return character.charCodeAt(0);});var json=new TextDecoder('utf-8').decode(bytes);window.__novaInbox=window.__novaInbox||[];window.__novaInbox.push(JSON.parse(json));return true;}catch(e){return false;}})();`;
      if (typeof webview?.executeScript !== 'function') {
        log('warn', `Cannot respond to ${type}: webview executeScript unavailable`);
        return;
      }
      webview.executeScript({ code }, (results) => {
        const delivered = Array.isArray(results) ? results[0] : results;
        if (delivered !== true) {
          log('error', `Failed to respond to ${type} (guest-side delivery failed or webview unavailable)`);
        }
      });
    } catch (e) {
      log('error', `Failed to respond to ${type}:`, e);
    }
  }

  // Error codes worth surfacing in the Events app. NOT_FOUND / UNAVAILABLE are
  // routine and would just add noise; PERMISSION_DENIED, RATE_LIMITED, and
  // anything else (unrecognized codes lean toward "new/unexpected", so they're
  // included by default) are the ones a dev actually wants to see happen live.
  const IPC_ERROR_LOG_SKIP = new Set(['NOT_FOUND', 'UNAVAILABLE']);

  function respondError(webview, type, requestId, code, message) {
    if (typeof EventLog !== 'undefined' && !IPC_ERROR_LOG_SKIP.has(code)) {
      const appId = webview?.dataset?.appId || 'unknown';
      EventLog.log({
        app: 'AppSandbox',
        category: 'security',
        severity: code === 'PERMISSION_DENIED' || code === 'RATE_LIMITED' ? 'warn' : 'error',
        message: `${appId}: ${type} → ${code}${message ? ' — ' + message : ''}`,
        data: { appId, type, code },
      });
    }
    // Coerce message to a string so a non-Error value (e.g. an object
    // thrown by an upstream caller that didn't use Error) doesn't surface
    // as "[object Object]" in the guest-side error handler.
    respond(webview, type, requestId, null, { code, message: String(message ?? '') });
  }

  // Notifications

  async function handleNotificationsShow({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'device:notifications')) {
      return respondError(webview, 'nova:notifications:show', requestId, 'PERMISSION_DENIED', 'device:notifications permission required');
    }
    // Notify may be absent in headless test environments. Report UNAVAILABLE
    // rather than silently claiming success — apps deserve to know. Check
    // this BEFORE the rate limit counter, otherwise an environment without
    // Notify would still burn a rate-limit slot for every call, eventually
    // throttling the app for "spamming" notifications that never actually
    // rendered anywhere.
    if (typeof Notify === 'undefined' || typeof Notify.show !== 'function') {
      return respondError(webview, 'nova:notifications:show', requestId, 'UNAVAILABLE', 'Notification service not available');
    }
    if (!checkNotificationRateLimit(app.id)) {
      return respondError(webview, 'nova:notifications:show', requestId, 'RATE_LIMITED', `Max ${NOTIF_RATE_LIMIT_MAX} notifications per minute`);
    }
    Notify.show(sanitizeNotificationPayload(payload, app.name, app.id));
    return respond(webview, 'nova:notifications:show', requestId, { success: true });
  }

  async function handleNotificationsClear({ requestId, app, webview }) {
    if (!grantedFor(app, 'device:notifications')) {
      return respondError(webview, 'nova:notifications:clear', requestId, 'PERMISSION_DENIED', 'device:notifications permission required');
    }
    if (typeof Notify === 'undefined' || typeof Notify.clearForApp !== 'function') {
      return respondError(webview, 'nova:notifications:clear', requestId, 'UNAVAILABLE', 'Notification service not available');
    }
    Notify.clearForApp(app.id);
    return respond(webview, 'nova:notifications:clear', requestId, { success: true });
  }

  // ── Notifications v2 ────────────────────────────────────────────────────
  // Channels + tagged update-in-place + app-declared actions + progress.
  // The permission model is unchanged (device:notifications covers all of
  // it, still risk:'low'); the v1 show/clear channels above stay untouched
  // for compatibility and keep their 10/min new-post budget.

  async function handleNotificationsCreateChannel({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'device:notifications')) {
      return respondError(webview, 'nova:notifications:createChannel', requestId, 'PERMISSION_DENIED', 'device:notifications permission required');
    }
    if (typeof Notify === 'undefined' || typeof Notify.ensureChannel !== 'function') {
      return respondError(webview, 'nova:notifications:createChannel', requestId, 'UNAVAILABLE', 'Notification service not available');
    }
    seedManifestNotificationChannels(app.id);
    const def = payload ?? {};
    const id = typeof def.id === 'string' && def.id.length >= 1 && def.id.length <= NOTIF_CHANNEL_ID_MAX ? def.id : null;
    if (!id || !NOTIF_SLUG_RE.test(id)) {
      return respondError(webview, 'nova:notifications:createChannel', requestId, 'INVALID_ARGS',
        `channel id must match ${NOTIF_SLUG_RE} and be <= ${NOTIF_CHANNEL_ID_MAX} chars`);
    }
    const existing = Notify.listChannels(app.id);
    const alreadyDeclared = existing.some((ch) => ch.id === id);
    if (!alreadyDeclared && existing.length >= NOTIF_CHANNEL_LIMIT) {
      return respondError(webview, 'nova:notifications:createChannel', requestId, 'LIMIT_REACHED',
        `Max ${NOTIF_CHANNEL_LIMIT} channels per app`);
    }
    const res = Notify.ensureChannel(app.id, { id, name: def.name, importance: def.importance, description: def.description });
    if (!res) {
      return respondError(webview, 'nova:notifications:createChannel', requestId, 'INVALID_ARGS',
        'channel requires a non-empty name (<= 60 chars)');
    }
    // Android parity: importance is locked at creation. Report the effective
    // importance back so an app trying to change it learns it was a no-op.
    const effective = Notify.getChannel(app.id, res.channel.id);
    return respond(webview, 'nova:notifications:createChannel', requestId, {
      success: true,
      created: res.created,
      channel: { id: res.channel.id, name: res.channel.name, importance: effective ? effective.importance : res.channel.importance },
    });
  }

  async function handleNotificationsPost({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'device:notifications')) {
      return respondError(webview, 'nova:notifications:post', requestId, 'PERMISSION_DENIED', 'device:notifications permission required');
    }
    // Same UNAVAILABLE-before-rate-limit ordering as the v1 handler: an
    // environment without Notify must not burn rate-limit slots.
    if (typeof Notify === 'undefined' || typeof Notify.show !== 'function' || typeof Notify.getChannel !== 'function') {
      return respondError(webview, 'nova:notifications:post', requestId, 'UNAVAILABLE', 'Notification service not available');
    }
    seedManifestNotificationChannels(app.id);
    const payloadV2 = sanitizeNotificationPayloadV2(payload, app.name, app.id);
    const channel = Notify.getChannel(app.id, payloadV2.channelId);
    if (!channel) {
      return respondError(webview, 'nova:notifications:post', requestId, 'INVALID_ARGS',
        `Unknown notification channel '${payloadV2.channelId}' — create it first (nova:notifications:createChannel) or declare notifications.channels in the manifest`);
    }
    if (channel.blocked) {
      // A muted channel isn't an app error — the user chose this. Report
      // success with posted:false so apps can tell "muted" apart from
      // "rate limited" or "malformed" without a distinct error path.
      return respond(webview, 'nova:notifications:post', requestId, { success: true, posted: false, reason: 'CHANNEL_MUTED', importance: channel.importance });
    }
    const isUpdate = !!(payloadV2.tag && Notify.findByTag(app.id, payloadV2.tag));
    const underLimit = isUpdate
      ? checkNotificationUpdateRateLimit(app.id)
      : checkNotificationRateLimit(app.id);
    if (!underLimit) {
      const max = isUpdate ? NOTIF_UPDATE_RATE_LIMIT_MAX : NOTIF_RATE_LIMIT_MAX;
      return respondError(webview, 'nova:notifications:post', requestId, 'RATE_LIMITED',
        `Max ${max} notification ${isUpdate ? 'updates' : 'posts'} per minute`);
    }
    const notif = Notify.show(payloadV2);
    return respond(webview, 'nova:notifications:post', requestId, {
      success: true,
      posted: !!notif,
      updated: isUpdate,
      id: notif ? notif.id : null,
      importance: channel.importance,
    });
  }

  async function handleNotificationsCancel({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'device:notifications')) {
      return respondError(webview, 'nova:notifications:cancel', requestId, 'PERMISSION_DENIED', 'device:notifications permission required');
    }
    if (typeof Notify === 'undefined' || typeof Notify.cancelByTag !== 'function') {
      return respondError(webview, 'nova:notifications:cancel', requestId, 'UNAVAILABLE', 'Notification service not available');
    }
    const { tag, id } = payload ?? {};
    let removed = false;
    if (typeof tag === 'string' && tag) {
      removed = Notify.cancelByTag(app.id, tag);
    } else if (typeof id === 'string' && id) {
      removed = Notify.cancelById(app.id, id);
    } else {
      return respondError(webview, 'nova:notifications:cancel', requestId, 'INVALID_ARGS', 'either tag or id is required');
    }
    return respond(webview, 'nova:notifications:cancel', requestId, { success: true, removed });
  }

  async function handleNotificationsCancelAll({ requestId, app, webview }) {
    if (!grantedFor(app, 'device:notifications')) {
      return respondError(webview, 'nova:notifications:cancelAll', requestId, 'PERMISSION_DENIED', 'device:notifications permission required');
    }
    if (typeof Notify === 'undefined' || typeof Notify.clearForApp !== 'function') {
      return respondError(webview, 'nova:notifications:cancelAll', requestId, 'UNAVAILABLE', 'Notification service not available');
    }
    Notify.clearForApp(app.id);
    return respond(webview, 'nova:notifications:cancelAll', requestId, { success: true });
  }

  // Action delivery is a pull queue: the host opens the app when an action
  // is tapped, and the app drains whatever actions accumulated — including
  // ones clicked while it wasn't running — via this call on launch/resume.
  // Push delivery to a live sandbox is a later refinement (it needs a new
  // guest-side push handler in the injected bridge).
  async function handleNotificationsConsumeActions({ requestId, app, webview }) {
    if (!grantedFor(app, 'device:notifications')) {
      return respondError(webview, 'nova:notifications:consumeActions', requestId, 'PERMISSION_DENIED', 'device:notifications permission required');
    }
    if (typeof Notify === 'undefined' || typeof Notify.consumePendingActions !== 'function') {
      return respondError(webview, 'nova:notifications:consumeActions', requestId, 'UNAVAILABLE', 'Notification service not available');
    }
    const actions = Notify.consumePendingActions(app.id);
    return respond(webview, 'nova:notifications:consumeActions', requestId, { success: true, actions });
  }

  // Background wake (system:background)
  //
  // Lets a wake handler signal early completion — see AppScheduler.wake,
  // which is the only thing that ever creates the kind of sandbox this
  // gets called from. No permission check needed here: by the time this
  // sandbox exists at all, the scheduler has already verified
  // system:background before spinning it up, and this call does nothing
  // more than flip a flag the scheduler is already polling for.
  async function handleBackgroundWakeDone({ requestId, app, webview }) {
    const sandboxId = webview?.dataset?.sandboxId;
    if (sandboxId && typeof AppScheduler !== 'undefined' && typeof AppScheduler._markWakeDone === 'function') {
      AppScheduler._markWakeDone(sandboxId);
    }
    return respond(webview, 'nova:background:wake-done', requestId, { success: true });
  }

  // Background live (system:background:live)
  //
  // Lets an app opt out of keep-alive for this session. The explicit
  // system:background:live grant enables keep-alive by default; this
  // per-sandbox flag preserves an app-level opt-out when it needs one.
  //
  // Deliberately session-only (not persisted): an opt-out applies only to
  // the current sandbox and resets on the next launch.
  async function handleBackgroundStayAlive({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'system:background:live')) {
      return respondError(webview, 'nova:background:stay-alive', requestId, 'PERMISSION_DENIED', 'system:background:live permission required');
    }
    const sandboxId = webview.dataset.sandboxId;
    const sandbox = activeSandboxes.get(sandboxId);
    if (!sandbox) {
      return respondError(webview, 'nova:background:stay-alive', requestId, 'UNAVAILABLE', 'Sandbox not found');
    }
    // enabled defaults true — nova.stayAliveInBackground() with no args
    // means "yes, keep me alive"; passing { enabled: false } lets an app
    // change its mind before it actually closes.
    sandbox.wantsBackgroundLive = payload?.enabled !== false;
    return respond(webview, 'nova:background:stay-alive', requestId, { success: true, enabled: sandbox.wantsBackgroundLive });
  }

  // Settings keys apps holding system:info may read. This used to be a
  // denylist (block these specific sensitive keys, allow everything else by
  // default) — structurally fragile, since every new sensitive settings key
  // added later had to be remembered and added here manually, or it was
  // exposed to any app with system:info by default. Flipped to an allowlist
  // so new keys fail closed instead of open.
  //
  // This list was built by grepping every OS.settings.get()/.set() call
  // site in the codebase (including the sGet() alias used in boot.js) as of
  // this change — it's a snapshot, not derived automatically, so it will
  // drift if a new settings key is added without updating this list too.
  // A key missing from here isn't a bug in itself (it fails closed, the
  // safe direction) but will make legitimate new settings silently
  // unreadable by apps until this list is updated.
  //
  // Deliberately excluded (must stay unreadable regardless of system:info):
  // lockPin, pinSalt, biometricCredentialId, bootPassword — credentials or
  // auth material the OS itself needs to keep private. lockoutUntil and
  // wrongPinCount are also excluded, though for a different reason: they
  // live on the in-memory OS object directly (OS.lockoutUntil,
  // OS.wrongPinCount in kernel.js/system-events.js), never through
  // OS.settings at all, so they were never reachable through this handler
  // in the first place — excluded here only for defense-in-depth in case
  // that ever changes.
  // NOTE: read (system:info) and write (system:settings) are separate,
  // higher/lower-trust grants, so they don't have to share one list.
  // osVersion is the one key here that's fine to read but shouldn't be
  // app-writable: boot.js uses it purely to track the running OS build
  // (`if (sGet('osVersion') !== codeVer) OS.settings.set('osVersion',
  // codeVer)`), and an app overwriting it via nova:settings:set could
  // interfere with that version-detection logic for no legitimate benefit.
  // SETTINGS_WRITABLE_KEYS below additionally excludes devMode, which must
  // only change through the OS-owned Settings confirmation flow.
  const SETTINGS_READABLE_KEYS = new Set([
    '_hiddenDevIconPositions', 'accentColor', 'autoLock', 'browserPartitionId',
    'clockFormat', 'cursorSize', 'customWallpaper', 'debugOverlayVisible',
    'desktopGridSpacing', 'desktopIconPositions', 'desktopIconSize', 'devMode',
    'filesViewOnly', 'highContrast', 'osVersion', 'pinnedApps',
    'prohibitWallpaperChange', 'reduceMotion', 'region', 'removeTransparency',
    'showDesktopIcons', 'showTaskbarClock', 'taskbarAutoHide', 'taskbarPosition',
    'taskbarSize', 'theme', 'timezone', 'username', 'wallpaperId',
  ]);

  const SETTINGS_WRITABLE_KEYS = new Set(
    [...SETTINGS_READABLE_KEYS].filter((k) => k !== 'osVersion' && k !== 'devMode')
  );

  async function handleSettingsGet({ payload, requestId, app, webview }) {
    // system:info gates read access — otherwise any app could read credentials
    // or other sensitive settings keys.
    if (!grantedFor(app, 'system:info')) {
      return respondError(webview, 'nova:settings:get', requestId, 'PERMISSION_DENIED', 'system:info permission required');
    }
    const key = payload?.key;
    if (typeof key !== 'string' || !key) {
      return respondError(webview, 'nova:settings:get', requestId, 'INVALID_ARGS', 'key is required');
    }
    if (!SETTINGS_READABLE_KEYS.has(key)) {
      return respondError(webview, 'nova:settings:get', requestId, 'PERMISSION_DENIED', `Settings key '${key}' is not readable by apps`);
    }
    const value = OS?.settings?.get(key);
    return respond(webview, 'nova:settings:get', requestId, { success: true, value });
  }

  // The two app-writable wallpaper keys have distinct value shapes:
  //   wallpaperId     — a WALLPAPER_PRESETS id ('stock-blue', 'stock-dark', …)
  //                     or null/'' to fall back to the default preset;
  //   customWallpaper — a string image URL (the Settings app stores a data:
  //                     URL) or null/'' to clear it.
  // Validating here turns a silent no-op (applyWallpaper falls back to
  // stock-blue for an unknown id — an app could "succeed" while changing
  // nothing) into an immediate INVALID_ARGS the developer can see.
  function wallpaperPresetIds() {
    try {
      const presets = window.WallpaperService?.getPresets?.();
      if (Array.isArray(presets) && presets.length) {
        return new Set(presets.map((p) => p.id));
      }
    } catch (_) { /* service unavailable — skip id validation */ }
    return null;
  }

  function validateWallpaperSetting(key, value) {
    if (value === null || value === undefined || value === '') return null;
    if (key === 'wallpaperId') {
      if (typeof value !== 'string') {
        return 'wallpaperId must be a preset id string (stock-blue, stock-dark, …) or null';
      }
      const ids = wallpaperPresetIds();
      if (ids && !ids.has(value)) {
        return `Unknown wallpaperId '${value.slice(0, 60)}' — use a preset id (see WallpaperService.getPresets()) or null to clear`;
      }
      return null;
    }
    // customWallpaper
    if (typeof value !== 'string') {
      return 'customWallpaper must be a string image URL (data: URL) or null to clear';
    }
    return null;
  }

  async function handleSettingsSetWithType({ payload, requestId, app, webview }, type) {
    const key = payload?.key;
    if (typeof key !== 'string' || !key) {
      return respondError(webview, type, requestId, 'INVALID_ARGS', 'key is required');
    }
    // Wallpaper change is a low-risk ambient capability, not a permission
    // prompt — Android treats it the same way, any app can change the
    // wallpaper without a runtime permission. It bypasses the system:settings
    // grant but is still subject to the writable-key allowlist and the
    // prohibitWallpaperChange policy toggle (checked in OS.settings.set
    // itself, so a locked-down kiosk can still block it).
    const isWallpaperKey = key === 'wallpaperId' || key === 'customWallpaper';
    if (!isWallpaperKey && !grantedFor(app, 'system:settings')) {
      return respondError(webview, type, requestId, 'PERMISSION_DENIED', 'system:settings permission required');
    }
    if (!SETTINGS_WRITABLE_KEYS.has(key)) {
      return respondError(webview, type, requestId, 'PERMISSION_DENIED', `Settings key '${key}' is not writable by apps`);
    }
    if (isWallpaperKey) {
      const invalidReason = validateWallpaperSetting(key, payload?.value);
      if (invalidReason) {
        return respondError(webview, type, requestId, 'INVALID_ARGS', invalidReason);
      }
    }
    if (typeof OS?.settings?.set !== 'function') {
      return respondError(webview, type, requestId, 'UNAVAILABLE', 'Settings service not available');
    }
    if (OS.settings.set(key, payload?.value) === false && isWallpaperKey) {
      return respondError(webview, type, requestId, 'POLICY_BLOCKED', 'Wallpaper changes are disabled by system policy');
    }
    return respond(webview, type, requestId, { success: true });
  }

  async function handleSettingsSet(args) {
    return handleSettingsSetWithType(args, 'nova:settings:set');
  }

  async function handleWallpaperSet({ payload, requestId, app, webview }) {
    const key = payload?.key;
    if (key !== 'wallpaperId' && key !== 'customWallpaper') {
      return respondError(webview, 'nova:wallpaper:set', requestId, 'INVALID_ARGS', "key must be 'wallpaperId' or 'customWallpaper'");
    }
    return handleSettingsSetWithType({ payload, requestId, app, webview }, 'nova:wallpaper:set');
  }

  // ── NovaByte Registry (nova:reg:*) ───────────────────────────────
  //
  // The engine (window.NovaRegistry — js/platform/core/nova-registry.js)
  // owns storage, typing, quotas and the change events; these handlers own
  // the SECURITY rules on top:
  //
  //   read (registry.read)   — every hive EXCEPT HKNS/security/**, which
  //                            needs registry.system; permission records and
  //                            per-app policy paths stay blocked entirely.
  //   write (registry.write) — only the caller's own HKNA/<app.id>/**
  //                            subtree. System apps may also write HKNS
  //                            (still never HKNS/security without
  //                            registry.system, and protected paths always
  //                            remain blocked). HKNU needs registry.system
  //                            OR a matching registryScopes.write prefix —
  //                            declared in the manifest, or the built-in
  //                            HKNU/software/<appId> default for manifests
  //                            that declare no registryScopes at all.
  //                            HKND additionally requires Developer Mode.
  //   registry.system        — full access everywhere (devMode still gates
  //                            HKND: it is a dev scratch hive by
  //                            definition).
  //
  // On top of the hive rules, per-key ACLs from the engine (setAcl) are
  // evaluated for every caller without registry.system: any ACL chain that
  // covers the path must grant the actor (the calling app id, or '*') the
  // needed right. Bare key paths address the key's default value — the
  // engine resolves that, the handlers just stop rejecting them.
  //
  // The MAC front door (SEED_ENDPOINT_GRANTS) already required the flat
  // grant before we run; these checks are the context-dependent half.
  // Watching is reading: nova:reg:changed is gated on registry.read via
  // EVENT_DOMAIN_PERMISSIONS, and the v2 facade builds registry.watch() on
  // the events bus rather than a separate channel family.
  //
  // The channels are deliberately NOT in ISOLATED_PROCESS_API_TYPES: the
  // registry engine lives in the OS page, and background/isolated processes
  // have no business mutating live OS config.

  function regEngine() {
    return (typeof window !== 'undefined' && window.NovaRegistry) || null;
  }

  function isProtectedSecurityRegistryPath(parsed) {
    if (!['HKNS', 'HKNU'].includes(parsed?.hive)) return false;
    const segments = (parsed.segments || []).map(segment => String(segment).toLowerCase());
    if (segments.length === 0) return false;
    const protectedPaths = [
      ['security', 'apppermissions'],
      ['security', 'policy', 'apppolicy'],
    ];
    return protectedPaths.some(target =>
      segments.length <= target.length
      ? segments.every((segment, index) => segment === target[index])
      : target.every((segment, index) => segments[index] === segment)
    );
  }

  function regReadDeniedReason(app, parsed) {
    if (isProtectedSecurityRegistryPath(parsed)) {
      return 'Security policy and permission records are not accessible through the app registry API';
    }
    if (grantedFor(app, 'registry.system')) return null;
    if (!grantedFor(app, 'registry.read')) return 'registry.read permission required';
    if (parsed.hive === 'HKNS' && parsed.segments[0] === 'security') {
      return 'HKNS/security is only readable with registry.system';
    }
    return regAclDenied(app, parsed, 'read');
  }

  // Manifest-declared registry scopes: registryScopes.write may name
  // designated prefixes that unlock HKNU writes without registry.system
  // (and document intended HKNA usage). Scopes can never unlock HKNS
  // (including HKNS/security) or another app's HKNA subtree — those stay
  // exactly where the base rules put them. registryScopes.read is
  // advisory: reads are already broad, and HKNS/security is never
  // scope-grantable.
  //
  // Defaults for third-party manifests: an app whose manifest declares NO
  // registryScopes field still gets ONE designated write prefix — its own
  // HKNU/software/<appId> subtree, the user-scoped slice that mirrors
  // HKCU\Software\<App>. Declaring the field at all (even an empty object)
  // opts out — an explicit empty scope list means "no designated keys".
  // System apps never receive the default: they either hold registry.system
  // or declare their intents explicitly.
  function regDefaultScopes(app, mode) {
    if (mode !== 'write' || !app || app.system === true) return null;
    if (app.registryScopes !== undefined) return null; // explicit declaration wins, even when empty
    if (typeof app.id !== 'string' || !app.id) return null;
    return ['HKNU/software/' + app.id];
  }

  function regScopeAllows(app, parsed, mode) {
    let scopes = app?.registryScopes?.[mode];
    if (!Array.isArray(scopes) || !scopes.length) scopes = regDefaultScopes(app, mode);
    if (!Array.isArray(scopes) || !scopes.length) return false;
    if (parsed.hive === 'HKNS') return false; // system hive is never scope-grantable
    if (parsed.hive === 'HKND') return false; // dev scratch stays devMode-gated
    if (parsed.hive === 'HKNA' && mode === 'write' && parsed.segments[0] !== app.id) return false;
    const engine = regEngine();
    if (!engine) return false;
    return scopes.some((raw) => {
      if (typeof raw !== 'string') return false;
      const scope = engine._internal.parsePath(raw);
      if (scope.error) return false;
      return parsed.path === scope.path || parsed.path.startsWith(scope.path + '/');
    });
  }

  // Engine-side per-key ACL evaluation. No ACL chain → granted (the engine
  // stays policy-neutral); any covering chain → the actor (calling app id
  // or '*') must hold the right.
  function regAclDenied(app, parsed, need) {
    const engine = regEngine();
    if (!engine || typeof engine.checkAccess !== 'function') return null;
    const verdict = engine.checkAccess(parsed.path, app.id, need);
    return verdict.granted ? null : `key ACL denies ${need}: ${verdict.reason}`;
  }

  function regWriteDeniedReason(app, parsed) {
    if (isProtectedSecurityRegistryPath(parsed)) {
      return 'Security policy and permission records are not writable through the app registry API';
    }
    if (grantedFor(app, 'registry.system')) {
      if (parsed.hive === 'HKND' && OS?.settings?.get('devMode') !== true) {
        return 'HKND requires Developer Mode';
      }
      return null;
    }
    if (!grantedFor(app, 'registry.write')) return 'registry.write permission required';
    if (parsed.hive === 'HKNA') {
      if (parsed.segments[0] !== app.id) return 'apps may only write their own HKNA/<appId>/ subtree';
      return regAclDenied(app, parsed, 'write');
    }
    if (parsed.hive === 'HKNS') {
      // SECURITY (2026-11-15 audit, finding H4, defense in depth): the
      // caller's `app` object used to be trusted on `system` alone. The
      // launcher now derives that flag from the verified identity triple,
      // but this gate is the system hive's last line of defense, so it
      // re-asserts the same triple itself: a self-proclaimed system app
      // (unsigned manifest with system:true) can never write HKNS, whatever
      // path smuggled the flag through.
      const trustedSystemApp = app.system === true
        && app.verified === true
        && app.signer === 'NovaByte System'
        && app.manifest?.system === true;
      if (!trustedSystemApp) return 'writing HKNS requires a trusted NovaByte System app';
      if (parsed.segments[0] === 'security') return 'HKNS/security is only writable with registry.system';
      return regAclDenied(app, parsed, 'write');
    }
    if (parsed.hive === 'HKNU') {
      if (regScopeAllows(app, parsed, 'write')) return null;
      return 'writing HKNU requires registry.system';
    }
    if (parsed.hive === 'HKND') {
      if (OS?.settings?.get('devMode') !== true) return 'HKND requires Developer Mode';
      return regAclDenied(app, parsed, 'write');
    }
    return 'unsupported hive';
  }

  function regParseOrError(webview, type, requestId, rawPath) {
    const engine = regEngine();
    if (!engine) {
      respondError(webview, type, requestId, 'UNAVAILABLE', 'Registry service not available');
      return null;
    }
    const parsed = engine._internal.parsePath(rawPath);
    if (parsed.error) {
      respondError(webview, type, requestId, parsed.error, parsed.message);
      return null;
    }
    return parsed;
  }

  function regEngineError(webview, type, requestId, err) {
    const code = err && typeof err.code === 'string' ? err.code : 'INTERNAL_ERROR';
    respondError(webview, type, requestId, code, err?.message || 'Registry operation failed');
  }

  async function handleRegGet({ payload, requestId, app, webview }) {
    const TYPE = 'nova:reg:get';
    const parsed = regParseOrError(webview, TYPE, requestId, payload?.path);
    if (!parsed) return;
    // A bare key path is fine here: since engine v2 it addresses the key's
    // default value (found: false when unset), Windows-style.
    const denied = regReadDeniedReason(app, parsed);
    if (denied) return respondError(webview, TYPE, requestId, 'PERMISSION_DENIED', denied);
    try {
      const entry = regEngine().stat(parsed.path);
      if (!entry) return respond(webview, TYPE, requestId, { found: false, path: parsed.path });
      const out = { found: true, path: parsed.path, type: entry.type, data: entry.data, lastModified: entry.lastModified };
      if (entry.type === 'REG_EXPAND_SZ' && typeof entry.expanded === 'string') out.expanded = entry.expanded;
      return respond(webview, TYPE, requestId, out);
    } catch (err) { return regEngineError(webview, TYPE, requestId, err); }
  }

  async function handleRegSet({ payload, requestId, app, webview }) {
    const TYPE = 'nova:reg:set';
    const parsed = regParseOrError(webview, TYPE, requestId, payload?.path);
    if (!parsed) return;
    // A bare key path writes the key's default value (engine v2).
    const denied = regWriteDeniedReason(app, parsed);
    if (denied) return respondError(webview, TYPE, requestId, 'PERMISSION_DENIED', denied);
    if (!Object.prototype.hasOwnProperty.call(payload ?? {}, 'value')) {
      return respondError(webview, TYPE, requestId, 'INVALID_ARGS', 'value is required (null is only valid for REG_JSON)');
    }
    let committed;
    try {
      committed = regEngine().set(parsed.path, payload.value, {
        type: typeof payload.type === 'string' ? payload.type : undefined,
        appId: app.id,
        source: 'app',
      });
    } catch (err) { return regEngineError(webview, TYPE, requestId, err); }
    // Registry → settings live-apply used to be duplicated here; since the
    // settings shim (platform/core/settings-shim.js) subscribes to
    // nova:reg:changed centrally, every external write — app or system —
    // already syncs OS.settings and re-emits 'settings:changed'. Nothing
    // more to do: the registry IS the source of truth.
    return respond(webview, TYPE, requestId, { success: true, path: committed.path, type: committed.type });
  }

  async function handleRegDelete({ payload, requestId, app, webview }) {
    const TYPE = 'nova:reg:delete';
    const parsed = regParseOrError(webview, TYPE, requestId, payload?.path);
    if (!parsed) return;
    if (parsed.segments.length < 1) {
      return respondError(webview, TYPE, requestId, 'INVALID_ARGS', 'path must name a value or key');
    }
    const denied = regWriteDeniedReason(app, parsed);
    if (denied) return respondError(webview, TYPE, requestId, 'PERMISSION_DENIED', denied);
    try {
      const result = regEngine().remove(parsed.path, {
        recursive: payload?.recursive === true,
        appId: app.id,
        source: 'app',
      });
      return respond(webview, TYPE, requestId, { success: true, path: result.path, removed: result.removed });
    } catch (err) { return regEngineError(webview, TYPE, requestId, err); }
  }

  async function handleRegList({ payload, requestId, app, webview }) {
    const TYPE = 'nova:reg:list';
    const parsed = regParseOrError(webview, TYPE, requestId, payload?.path);
    if (!parsed) return;
    const denied = regReadDeniedReason(app, parsed);
    if (denied) return respondError(webview, TYPE, requestId, 'PERMISSION_DENIED', denied);
    try {
      const listing = regEngine().list(parsed.path);
      if (!listing) return respondError(webview, TYPE, requestId, 'NOT_FOUND', `no such key: ${parsed.path}`);
      return respond(webview, TYPE, requestId, listing);
    } catch (err) { return regEngineError(webview, TYPE, requestId, err); }
  }

  async function handleRegExport({ payload, requestId, app, webview }) {
    const TYPE = 'nova:reg:export';
    const parsed = regParseOrError(webview, TYPE, requestId, payload?.path);
    if (!parsed) return;
    const denied = regReadDeniedReason(app, parsed);
    if (denied) return respondError(webview, TYPE, requestId, 'PERMISSION_DENIED', denied);
    try {
      return respond(webview, TYPE, requestId, { path: parsed.path, data: regEngine().export(parsed.path) });
    } catch (err) { return regEngineError(webview, TYPE, requestId, err); }
  }

  async function handleRegImport({ payload, requestId, app, webview }) {
    const TYPE = 'nova:reg:import';
    const parsed = regParseOrError(webview, TYPE, requestId, payload?.path);
    if (!parsed) return;
    if (parsed.segments.length < 1) {
      return respondError(webview, TYPE, requestId, 'INVALID_ARGS', 'import needs a target key path');
    }
    const denied = regWriteDeniedReason(app, parsed);
    if (denied) return respondError(webview, TYPE, requestId, 'PERMISSION_DENIED', denied);
    try {
      const result = regEngine().import(parsed.path, payload?.data, { appId: app.id, source: 'app' });
      return respond(webview, TYPE, requestId, { success: true, path: result.path, merged: result.merged });
    } catch (err) { return regEngineError(webview, TYPE, requestId, err); }
  }

  async function handleContextMenuShow({ payload, requestId, app, webview, sandbox }) {
    if (!g.SandboxWebviewKit.isNestedWebviewPermitted(app)) {
      return respondError(webview, 'nova:context-menu:show', requestId, 'PERMISSION_DENIED', 'sandbox:nested-webview permission required');
    }
    const hostContextMenu = window.ContextMenu;
    if (typeof hostContextMenu?.show !== 'function'
      || typeof webview?.getBoundingClientRect !== 'function'
      || !sandbox) {
      return respondError(webview, 'nova:context-menu:show', requestId, 'UNAVAILABLE', 'Host context menus are unavailable');
    }
    const x = Number(payload?.x);
    const y = Number(payload?.y);
    const items = payload?.items;
    if (!Number.isFinite(x) || !Number.isFinite(y)
      || !Array.isArray(items) || items.length === 0 || items.length > 100) {
      return respondError(webview, 'nova:context-menu:show', requestId, 'INVALID_ARGS', 'A context menu requires finite coordinates and 1-100 items');
    }

    const menuItems = [];
    for (const item of items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return respondError(webview, 'nova:context-menu:show', requestId, 'INVALID_ARGS', 'Each context menu item must be an object');
      }
      if (item.separator === true) {
        menuItems.push({ separator: true });
        continue;
      }
      if (typeof item.label !== 'string' || !item.label.trim() || item.label.length > 120
        || (item.icon !== undefined && (typeof item.icon !== 'string' || item.icon.length > 64))
        || (item.shortcut !== undefined && (typeof item.shortcut !== 'string' || item.shortcut.length > 32))
        || (item.disabled !== undefined && typeof item.disabled !== 'boolean')
        || (item.danger !== undefined && typeof item.danger !== 'boolean')) {
        return respondError(webview, 'nova:context-menu:show', requestId, 'INVALID_ARGS', 'Invalid context menu item');
      }
      menuItems.push({
        label: item.label,
        icon: item.icon,
        shortcut: item.shortcut,
        disabled: item.disabled === true,
        danger: item.danger === true,
        _selectionIndex: menuItems.length,
      });
    }
    if (!menuItems.some(item => !item.separator)) {
      return respondError(webview, 'nova:context-menu:show', requestId, 'INVALID_ARGS', 'A context menu must contain a selectable item');
    }

    const rect = webview.getBoundingClientRect();
    let resolveSelection;
    const selection = new Promise(resolve => { resolveSelection = resolve; });
    sandbox.contextMenuCleanup?.();
    let menuElement;
    const cleanup = () => {
      if (sandbox.contextMenuCleanup === cleanup) sandbox.contextMenuCleanup = null;
      /* Unfreeze the guests this menu hid — see the freeze below. */
      window.NovaSystemWebview?.restoreSandbox?.(sandbox);
      hostContextMenu.hide(menuElement);
    };
    /* The menu MUST be shown synchronously (apps are allowed to dismiss it
       in the same tick, and a newer show must cleanly replace this one), so
       it renders before the guests are frozen: the freeze kicks off right
       after and pops the menu above the captured stills once it lands. The
       menu is body-level host DOM: it loses to every webview guest AND,
       while its window is focused, to the window itself (.context-menu sits
       at --z-popup while focused windows are raised above it) — hence both
       the freeze and the z-index raise. */
    menuElement = hostContextMenu.show(rect.left + x, rect.top + y, menuItems, resolveSelection);
    const windowZ = Number(sandbox.state?.element?.style?.zIndex);
    if (menuElement && Number.isFinite(windowZ)) menuElement.style.zIndex = String(windowZ + 1);
    sandbox.contextMenuCleanup = cleanup;
    window.NovaSystemWebview?.freezeSandbox?.(sandbox)?.catch?.(() => {});

    const selectedIndex = await selection;
    // A pick or an outside click resolves the selection without going through
    // hide(), so this is the only place that lifts the freeze. Skipped when a
    // newer menu replaced this one: whoever replaced it already ran our
    // cleanup, and running it again would unfreeze the newer menu's guests.
    if (sandbox.contextMenuCleanup === cleanup) cleanup();
    return respond(webview, 'nova:context-menu:show', requestId, {
      cancelled: selectedIndex === null,
      index: selectedIndex,
    });
  }

  async function handleContextMenuHide({ requestId, webview, sandbox }) {
    const wasOpen = typeof sandbox?.contextMenuCleanup === 'function';
    sandbox?.contextMenuCleanup?.();
    return respond(webview, 'nova:context-menu:hide', requestId, { success: true, wasOpen });
  }

  async function handleOverlayShow({ payload, requestId, app, webview, sandbox }) {
    if (!g.SandboxWebviewKit.isNestedWebviewPermitted(app)) {
      return respondError(webview, 'nova:overlay:show', requestId, 'PERMISSION_DENIED', 'sandbox:nested-webview permission required');
    }
    if (typeof document === 'undefined'
      || typeof document.createElement !== 'function'
      || typeof document.body?.appendChild !== 'function'
      || typeof DOMPurify === 'undefined'
      || typeof DOMPurify.sanitize !== 'function'
      || typeof webview?.getBoundingClientRect !== 'function'
      || !sandbox) {
      return respondError(webview, 'nova:overlay:show', requestId, 'UNAVAILABLE', 'Host app overlays are unavailable');
    }

    const html = payload?.html;
    const css = payload?.css === undefined ? '' : payload.css;
    const bounds = payload?.bounds && typeof payload.bounds === 'object' ? payload.bounds : {};
    const initialRect = webview.getBoundingClientRect();
    if (typeof html !== 'string' || html.length > 100_000
      || typeof css !== 'string' || css.length > 50_000) {
      return respondError(webview, 'nova:overlay:show', requestId, 'INVALID_ARGS', 'Overlay HTML and CSS must be strings within the size limits');
    }
    const requested = [
      bounds.left ?? 0,
      bounds.top ?? 0,
      bounds.width ?? webview.clientWidth ?? initialRect.width,
      bounds.height ?? webview.clientHeight ?? initialRect.height,
    ].map(Number);
    if (!requested.every(Number.isFinite) || requested[2] <= 0 || requested[3] <= 0) {
      return respondError(webview, 'nova:overlay:show', requestId, 'INVALID_ARGS', 'Overlay bounds require finite coordinates and positive dimensions');
    }

    let sanitizedHtml;
    try {
      sanitizedHtml = DOMPurify.sanitize(html, {
        FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
        FORBID_ATTR: ['srcdoc'],
      });
    } catch (error) {
      return respondError(webview, 'nova:overlay:show', requestId, 'SANITIZE_FAILED', error?.message || 'Could not sanitize overlay HTML');
    }

    const iframe = document.createElement('iframe');
    const hostWindow = sandbox.state?.element;
    const overlayParent = hostWindow?.isConnected && typeof hostWindow.appendChild === 'function'
      ? hostWindow
      : document.body;
    const windowScoped = overlayParent !== document.body;
    iframe.setAttribute('sandbox', 'allow-same-origin');
    iframe.setAttribute('aria-label', `${app.name || app.id} overlay`);
    iframe.style.position = windowScoped ? 'absolute' : 'fixed';
    iframe.style.border = '0';
    iframe.style.zIndex = '2147483647';
    iframe.style.background = 'transparent';
    /* An iframe whose document color-scheme differs from the embedding
       element's gets an opaque canvas (white box around the overlay card on
       a dark host). Pin both sides to the host's computed scheme. */
    let colorScheme = 'normal';
    try {
      const computed = getComputedStyle(overlayParent).colorScheme;
      if (typeof computed === 'string' && /^[a-z ]{1,40}$/.test(computed)) colorScheme = computed;
    } catch (_) { /* keep 'normal' */ }
    iframe.style.colorScheme = colorScheme;
    iframe.style.display = 'block';
    iframe.style.overflow = 'hidden';
    const csp = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src 'none'; connect-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";
    iframe.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>html{color-scheme:${colorScheme}}html,body{margin:0;min-height:100%;background:transparent}</style></head><body></body></html>`;

    const overlayId = generateRequestId();
    const cleanups = [];
    let responseSent = false;
    const updateBounds = () => {
      if (!iframe.isConnected) return;
      const rect = webview.getBoundingClientRect();
      const maxWidth = Math.max(0, webview.clientWidth || rect.width);
      const maxHeight = Math.max(0, webview.clientHeight || rect.height);
      const left = Math.max(0, Math.min(maxWidth, requested[0]));
      const top = Math.max(0, Math.min(maxHeight, requested[1]));
      let hostLeft = rect.left + left;
      let hostTop = rect.top + top;
      if (windowScoped) {
        const windowRect = hostWindow.getBoundingClientRect();
        hostLeft -= windowRect.left;
        hostTop -= windowRect.top;
      }
      iframe.style.left = `${hostLeft}px`;
      iframe.style.top = `${hostTop}px`;
      iframe.style.width = `${Math.min(requested[2], maxWidth - left)}px`;
      iframe.style.height = `${Math.min(requested[3], maxHeight - top)}px`;
    };
    const cleanup = () => {
      if (sandbox.overlayCleanup === cleanup) sandbox.overlayCleanup = null;
      /* The sandbox's webviews were frozen (hidden behind captured stills) so
         this overlay could composite above them — restore them on the way
         out, whatever path led here. */
      window.NovaSystemWebview?.restoreSandbox?.(sandbox);
      if (!responseSent) {
        responseSent = true;
        respondError(webview, 'nova:overlay:show', requestId, 'CANCELLED', 'Overlay was closed before rendering completed');
      }
      for (const remove of cleanups) remove();
      iframe.remove();
    };
    sandbox.overlayCleanup?.();
    sandbox.overlayCleanup = cleanup;
    const renderTimeout = setTimeout(() => {
      if (responseSent) return;
      responseSent = true;
      cleanup();
      respondError(webview, 'nova:overlay:show', requestId, 'RENDER_FAILED', 'Timed out while loading the host overlay');
    }, 15_000);
    cleanups.push(() => clearTimeout(renderTimeout));

    const onLoad = () => {
      if (sandbox.overlayCleanup !== cleanup) {
        cleanup();
        return;
      }
      try {
        const overlayDocument = iframe.contentDocument;
        if (!overlayDocument?.body || !overlayDocument.head) throw new Error('Overlay document is unavailable');
        const style = overlayDocument.createElement('style');
        style.textContent = css;
        overlayDocument.head.appendChild(style);
        overlayDocument.body.innerHTML = sanitizedHtml;

        const forwardEvent = event => {
          const eventTarget = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
          if (event.type === 'submit' || eventTarget?.closest?.('a')) event.preventDefault();
          const target = eventTarget?.closest?.('[data-nova-action], [data-nova-field]');
          if (!target) return;
          const result = {
            overlayId,
            type: event.type,
            action: target.getAttribute('data-nova-action')?.slice(0, 100) || null,
            field: target.getAttribute('data-nova-field')?.slice(0, 100) || null,
          };
          if (typeof target.value === 'string') result.value = target.value.slice(0, 4096);
          if (typeof target.checked === 'boolean') result.checked = target.checked;
          if (typeof event.key === 'string') result.key = event.key.slice(0, 64);
          respond(webview, 'nova:overlay:event', generateRequestId(), result);
        };
        for (const eventName of ['click', 'input', 'change', 'submit', 'keydown']) {
          overlayDocument.addEventListener(eventName, forwardEvent);
          cleanups.push(() => overlayDocument.removeEventListener(eventName, forwardEvent));
        }
        updateBounds();
        window.addEventListener('resize', updateBounds);
        window.addEventListener('scroll', updateBounds, true);
        window.addEventListener('pointermove', updateBounds, { passive: true });
        cleanups.push(() => {
          window.removeEventListener('resize', updateBounds);
          window.removeEventListener('scroll', updateBounds, true);
          window.removeEventListener('pointermove', updateBounds);
        });
        responseSent = true;
        return respond(webview, 'nova:overlay:show', requestId, { success: true, overlayId });
      } catch (error) {
        responseSent = true;
        cleanup();
        return respondError(webview, 'nova:overlay:show', requestId, 'RENDER_FAILED', error?.message || 'Could not render app overlay');
      }
    };
    iframe.addEventListener('load', onLoad, { once: true });
    iframe.addEventListener('error', () => {
      if (responseSent) return;
      responseSent = true;
      cleanup();
      respondError(webview, 'nova:overlay:show', requestId, 'RENDER_FAILED', 'Could not load the host overlay document');
    }, { once: true });
    /* Host DOM always loses to a <webview> guest surface (regardless of
       z-index), so freeze the sandbox's guests into captured stills before
       the overlay iframe is appended — otherwise this overlay renders
       behind the app's webview and the nested webview and is invisible. */
    try { await window.NovaSystemWebview?.freezeSandbox?.(sandbox); } catch (_) { /* overlay still renders, page may blank */ }
    overlayParent.appendChild(iframe);
    return undefined;
  }

  async function handleOverlayHide({ requestId, webview, sandbox }) {
    const wasOpen = typeof sandbox?.overlayCleanup === 'function';
    sandbox?.overlayCleanup?.();
    return respond(webview, 'nova:overlay:hide', requestId, { success: true, wasOpen });
  }

  // Permission requests

  async function handleRequestPermission({ payload, requestId, app, webview }) {
    const { permission } = payload ?? {};
    if (!permission) {
      return respondError(webview, 'nova:request-permission', requestId, 'INVALID_ARGS', 'permission is required');
    }
    try {
      const granted = await AppPermissionManager.requestPermission(permission, app.id, {
        reason: payload.reason || `${app.name} wants to access this permission.`,
        permanent: payload.permanent !== false,
      });
      return respond(webview, 'nova:request-permission', requestId, { granted });
    } catch (e) {
      return respondError(webview, 'nova:request-permission', requestId, 'ERROR', e?.message || 'Permission request failed');
    }
  }

  // Lets a caller check rate-limit/cooldown status for a permission without
  // triggering a new prompt — e.g. the Permissions app showing "try again in
  // Ns" instead of blindly calling requestPermission and eating a silent deny.
  async function handlePermissionRateLimited({ payload, requestId, app, webview }) {
    const { permission } = payload ?? {};
    if (!permission) {
      return respondError(webview, 'nova:permission-rate-limited', requestId, 'INVALID_ARGS', 'permission is required');
    }
    try {
      const status = AppPermissionManager.isRateLimited(permission, app.id);
      return respond(webview, 'nova:permission-rate-limited', requestId, status);
    } catch (e) {
      return respondError(webview, 'nova:permission-rate-limited', requestId, 'ERROR', e?.message || 'Rate limit check failed');
    }
  }

  // Window management
  //
  // These all no-op silently when WM or the window state is missing, then
  // return success. This matches the original behaviour — window operations
  // are best-effort from the app's perspective.

  async function handleWindowClose({ requestId, sandbox, webview }) {
    const windowId = sandbox?.windowId;
    if (windowId && typeof WM !== 'undefined' && typeof WM.closeWindow === 'function') {
      WM.closeWindow(windowId);
    }
    return respond(webview, 'nova:window:close', requestId, { success: true });
  }

  async function handleWindowMinimize({ requestId, sandbox, webview }) {
    const windowId = sandbox?.windowId;
    if (windowId && typeof WM !== 'undefined' && typeof WM.minimizeWindow === 'function') {
      WM.minimizeWindow(windowId);
    }
    return respond(webview, 'nova:window:minimize', requestId, { success: true });
  }

  async function handleWindowMaximize({ requestId, sandbox, webview }) {
    const windowId = sandbox?.windowId;
    if (windowId && typeof WM !== 'undefined' && typeof WM.toggleMaximize === 'function') {
      WM.toggleMaximize(windowId);
    }
    return respond(webview, 'nova:window:maximize', requestId, { success: true });
  }

  async function handleWindowSetTitle({ payload, requestId, sandbox, webview }) {
    const windowId = sandbox?.windowId;
    if (windowId && OS?.windows?.get) {
      const state = OS.windows.get(windowId);
      if (state && state.titleText) {
        // Cap the title so an app can't blow the title bar's layout or
        // OOM the WM's title-state tracking with a multi-megabyte string.
        const title = String(payload?.title ?? '').slice(0, 200);
        state.titleText.textContent = title;
      }
    }
    return respond(webview, 'nova:window:setTitle', requestId, { success: true });
  }

  async function handleWindowResize({ payload, requestId, sandbox, webview }) {
    const windowId = sandbox?.windowId;
    if (windowId && OS?.windows?.get) {
      const state = OS.windows.get(windowId);
      if (state && state.element) {
        // parseInt with explicit radix and a minimum bound to prevent
        // zero/negative sizes that would render the window unusable.
        const w = parsePositiveInt(payload?.width, DEFAULT_WINDOW_WIDTH, MIN_WINDOW_DIMENSION);
        const h = parsePositiveInt(payload?.height, DEFAULT_WINDOW_HEIGHT, MIN_WINDOW_DIMENSION);
        state.element.style.width = w + 'px';
        state.element.style.height = h + 'px';
        state.width = w;
        state.height = h;
        if (state.maximized) {
          state.maximized = false;
          state.element.classList.remove('maximized');
        }
      }
    }
    return respond(webview, 'nova:window:resize', requestId, { success: true });
  }

  async function handleWindowGetState({ requestId, sandbox, webview }) {
    const windowId = sandbox?.windowId;
    const state = windowId && OS?.windows?.get ? OS.windows.get(windowId) : null;
    if (!state) {
      return respondError(webview, 'nova:window:getState', requestId, 'NOT_FOUND', 'Window not found');
    }
    return respond(webview, 'nova:window:getState', requestId, {
      success: true,
      id: state.id,
      x: state.x, y: state.y,
      width: state.width, height: state.height,
      maximized: !!state.maximized,
      minimized: !!state.minimized,
      // NBOSP 3.2: the two window-mode flags apps can set themselves
      // (nova:window:setFullscreen / setAlwaysOnTop) join the state record.
      fullscreen: state.fullscreen === true,
      alwaysOnTop: state.alwaysOnTop === true,
    });
  }

  // ── nova:permissions:query (NBOSP 3.2) ────────────────────────────────────
  // Live permission state, distinct from both ready.get()'s launch-time
  // snapshot and checkRateLimited's cooldown peek: granted/denied/prompt
  // as the permission manager knows it right now. No permission is needed
  // (the app can only ever learn about ITS OWN grants — AppPermissionManager
  // is app-scoped on every call) and it NEVER prompts, so it is safe to call
  // in a render path. 'prompt' means neither granted nor explicitly denied:
  // a runtime request would show the consent dialog.
  async function handlePermissionsQuery({ payload, requestId, app, webview }) {
    const { permission } = payload ?? {};
    if (typeof permission !== 'string' || !permission) {
      return respondError(webview, 'nova:permissions:query', requestId, 'INVALID_ARGS', 'permission is required');
    }
    if (typeof AppPermissionManager === 'undefined' || typeof AppPermissionManager.isGranted !== 'function') {
      return respondError(webview, 'nova:permissions:query', requestId, 'UNAVAILABLE', 'Permission manager not available');
    }
    try {
      if (AppPermissionManager.isGranted(permission, app.id) === true) {
        return respond(webview, 'nova:permissions:query', requestId, { success: true, state: 'granted' });
      }
      const denied = typeof AppPermissionManager.isDenied === 'function'
        && AppPermissionManager.isDenied(permission, app.id) === true;
      return respond(webview, 'nova:permissions:query', requestId, {
        success: true, state: denied ? 'denied' : 'prompt',
      });
    } catch (error) {
      return respondError(webview, 'nova:permissions:query', requestId, 'ERROR', error?.message || 'Permission query failed');
    }
  }

  async function handleClipboardRead({ requestId, app, webview }) {
    if (!clipboardReadPermitted(app)) {
      return respondError(webview, 'nova:clipboard:read', requestId, 'PERMISSION_DENIED', 'clipboard:read permission required for clipboard access');
    }
    let text = null;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Chromium rejects page-level reads without document focus or a
      // permission grant, and the click that triggers a paste lands inside
      // the guest webview, so the host document usually isn't focused.
      // Read through NW.js's native clipboard first (same order as the write
      // path), then fall back to what this OS instance itself wrote.
      try {
        const native = typeof nw !== 'undefined' ? nw.Clipboard?.get?.() : null;
        const value = native && typeof native.get === 'function' ? native.get('text') : null;
        if (typeof value === 'string') text = value;
      } catch {
        // Native clipboard unavailable; continue to the in-OS fallback.
      }
      // OS.clipboard also holds Files-app copy/cut ops ({ type, fileId }),
      // which are not text and must never be returned as the clipboard text.
      if (text === null) text = typeof OS.clipboard === 'string' && OS.clipboard ? OS.clipboard : null;
    }
    return respond(webview, 'nova:clipboard:read', requestId, {
      success: true,
      text: text,
    });
  }

  async function writeClipboardText(text) {
    let browserError = null;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch (error) {
      browserError = error;
    }

    try {
      const clipboard = typeof nw !== 'undefined' ? nw.Clipboard?.get?.() : null;
      if (clipboard && typeof clipboard.set === 'function') {
        clipboard.set(text, 'text');
        return;
      }
    } catch {
      // Continue to the browser fallback when native clipboard access fails.
    }

    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    let copied = false;
    try {
      ta.focus();
      ta.select();
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      ta.remove();
    }
    if (!copied) {
      throw new Error('Could not write to the system clipboard: ' + (browserError?.message || 'clipboard access is unavailable'));
    }
  }

  function cacheClipboardText(text) {
    OS.clipboard = text;
    if (!OS.clipboardHistory) OS.clipboardHistory = [];
    if (typeof text === 'string' && text && !OS.clipboardHistory.includes(text)) {
      OS.clipboardHistory.unshift(text);
      if (OS.clipboardHistory.length > CLIPBOARD_HISTORY_MAX) OS.clipboardHistory.pop();
    }
  }

  async function handleClipboardWrite({ payload, requestId, app, webview }) {
    if (!clipboardWritePermitted(app)) {
      return respondError(webview, 'nova:clipboard:write', requestId, 'PERMISSION_DENIED', 'clipboard:write permission required for clipboard access');
    }
    // ?? not || — a payload of { text: 0 } or { text: false } should still
    // write a real value, not silently become the empty-string default.
    const text = payload?.text ?? '';
    try {
      await writeClipboardText(text);
    } catch (err) {
      return respondError(webview, 'nova:clipboard:write', requestId, 'CLIPBOARD_UNAVAILABLE', err.message);
    }
    cacheClipboardText(text);
    return respond(webview, 'nova:clipboard:write', requestId, { success: true });
  }

  // Downloads
  //
  // <webview> guests can't reach the host's real filesystem or trigger a
  // native save dialog directly (they're intentionally non-Node frames —
  // see nodeintegration=false above). The capability shim in a guest
  // intercepts <a download> clicks on blob: URLs, reads the blob bytes,
  // and ships them here as base64. This handler is what actually shows
  // the SystemDialogs "Save As" and writes the bytes to disk — it only
  // runs in the top-level shell window, which IS a Node frame, so
  // SystemDialogs and Node's fs module both work here.
  //
  // No standing permission is required for this — the native save dialog
  // itself is the control: the app can propose a filename and bytes, but
  // the user always sees and confirms the real destination before
  // anything touches disk. That mirrors how a normal browser download
  // works, and is a deliberate departure from path-based file writes
  // above, which writes into novabyte-os's own virtual FS without a
  // per-write prompt.
  //
  // No size cap: like Android's DownloadManager there is no artificial
  // byte limit on what a user-approved download may contain. The payload
  // is still buffered in memory (base64 over the bridge, then a Buffer),
  // so enormous files fail on their own footprint rather than a policy
  // number — the user's explicit save-dialog confirmation is the control.

  function sanitizeDownloadFilename(name) {
    const fallback = 'download';
    if (!name || typeof name !== 'string') return fallback;
    // Strip any path components — this is a filename, not a path. Also
    // strip null bytes and other control characters some OSes mishandle.
    let base = name.replace(/[\\/]/g, '_').replace(/[\x00-\x1f]/g, '').trim();
    base = base.replace(/^\.+/, ''); // no leading dots (hidden files / '..' games)
    if (!base) return fallback;
    return base.slice(0, 255); // filesystem-safe length cap
  }

  async function handleDownload({ payload, requestId, app, webview, sandbox }) {
    const { filename, mimeType, base64Data } = payload ?? {};
    if (typeof base64Data !== 'string' || !base64Data) {
      return respondError(webview, 'nova:download', requestId, 'INVALID_ARGS', 'base64Data is required');
    }
    // Buffer's base64 decoder is lenient: it never throws, so corrupt input
    // decoded to garbage bytes and was reported as success. Validate the
    // alphabet and padding (ASCII line wrapping is fine) and answer the
    // documented INVALID_ARGS instead.
    const normalizedBase64 = base64Data.replace(/[\t\n\f\r ]/g, '');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(normalizedBase64)) {
      return respondError(webview, 'nova:download', requestId, 'INVALID_ARGS', 'base64Data is not valid base64');
    }
    const buffer = Buffer.from(normalizedBase64, 'base64');

    const safeName = sanitizeDownloadFilename(filename);

    if (typeof window.SystemDialogs === 'undefined') {
      return respondError(webview, 'nova:download', requestId, 'UNAVAILABLE', 'SystemDialogs not loaded');
    }
    if (typeof require !== 'function') {
      return respondError(webview, 'nova:download', requestId, 'UNAVAILABLE', 'Node fs module not available in this context');
    }
    let fs;
    try { fs = require('fs'); } catch (e) {
      return respondError(webview, 'nova:download', requestId, 'UNAVAILABLE', `Could not load fs module: ${e?.message || e}`);
    }

    // The dialog belongs to this sandbox: closing the app while it is up
    // cancels it (cleanupSandboxRecord aborts the tracked controllers),
    // instead of leaving a modal save dialog on screen for an app that is gone.
    const dialogAbort = typeof AbortController === 'function' ? new AbortController() : null;
    if (dialogAbort && sandbox) {
      if (!Array.isArray(sandbox.dialogAborts)) sandbox.dialogAborts = [];
      sandbox.dialogAborts.push(dialogAbort);
    }
    // Cap how long we wait for the save dialog — if the user walks away
    // without dismissing it, the IPC call would otherwise hang forever.
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve('timeout'), DOWNLOAD_DIALOG_TIMEOUT_MS);
    });
    const picked = await Promise.race([
      window.SystemDialogs.save({ title: 'Save Download', suggestedName: safeName, ...(dialogAbort ? { signal: dialogAbort.signal } : {}) }),
      timeout,
    ]).catch((e) => ({ error: e }));
    clearTimeout(timer);
    if (dialogAbort && sandbox) {
      const tracked = sandbox.dialogAborts;
      if (Array.isArray(tracked)) {
        const index = tracked.indexOf(dialogAbort);
        if (index >= 0) tracked.splice(index, 1);
      }
    }

    if (picked === 'timeout') {
      return respondError(webview, 'nova:download', requestId, 'TIMEOUT', 'Save dialog timed out');
    }
    if (picked?.error) {
      return respondError(webview, 'nova:download', requestId, 'IO_ERROR', picked.error?.message || 'Save dialog failed');
    }
    if (!picked) {
      return respond(webview, 'nova:download', requestId, { success: false, cancelled: true });
    }

    try {
      await fs.promises.writeFile(picked.path, buffer);
    } catch (err) {
      return respondError(webview, 'nova:download', requestId, 'IO_ERROR', err?.message || 'Failed to write file');
    }
    if (typeof EventLog !== 'undefined') {
      EventLog.log({
        app: 'AppSandbox',
        category: 'downloads',
        severity: 'info',
        message: `${app?.id || 'unknown'}: saved download "${safeName}" (${buffer.length} bytes)`,
        data: { appId: app?.id, filename: safeName, size: buffer.length, mimeType: mimeType || null },
      });
    }
    return respond(webview, 'nova:download', requestId, { success: true });
  }

  // App lifecycle

  const crossAppLaunchRateLimits = new Map();
  /* Launch rate limits exist because these are programmatic calls with no
     user-gesture signal: a buggy or hostile app looping on launch would
     otherwise spam window creation with no other guard in front of
     WM.createWindow. The budgets are set far above any human flow (opening
     and closing apps repeatedly) but far below a runaway loop, so real users
     never see RATE_LIMITED from normal use. Launches from the desktop
     launcher/taskbar go through WM directly and are not limited. */
  const LAUNCH_RATE_LIMIT_MAX = 30;
  const HOME_ALWAYS_LAUNCHABLE_APP_IDS = new Set([
    'com.nbosp.settings',
    'com.nbosp.appmanager',
  ]);

  async function handleAppLaunch({ payload, requestId, app, webview }) {
    // Launching an installed app is a separate, low-risk capability from
    // enumerating, installing, or uninstalling applications.
    if (!grantedFor(app, 'system:app-launch')
      && !grantedFor(app, 'system:apps')) {
      return respondError(webview, 'nova:app:launch', requestId, 'PERMISSION_DENIED', 'system:app-launch permission required');
    }
    const now = Date.now();
    const launchTimes = (crossAppLaunchRateLimits.get(app.id) || []).filter(time => time > now - 60_000);
    if (launchTimes.length >= LAUNCH_RATE_LIMIT_MAX) {
      crossAppLaunchRateLimits.set(app.id, launchTimes);
      return respondError(webview, 'nova:app:launch', requestId, 'RATE_LIMITED', `Max ${LAUNCH_RATE_LIMIT_MAX} cross-app launches per minute`);
    }
    const { appId, options } = payload ?? {};
    if (!appId) {
      return respondError(webview, 'nova:app:launch', requestId, 'INVALID_ARGS', 'appId is required');
    }
    if (!OS?.settings?.get?.('devMode')) {
      const target = OS?.apps?.[appId];
      if (target?.devOnly) {
        return respondError(webview, 'nova:app:launch', requestId, 'PERMISSION_DENIED', 'Developer Mode must be enabled to launch this app');
      }
    }
    try {
      if (typeof WM === 'undefined' || typeof WM.createWindow !== 'function') {
        return respondError(webview, 'nova:app:launch', requestId, 'UNAVAILABLE', 'Window manager not available');
      }
      const launchOptions = options && typeof options === 'object' && !Array.isArray(options)
        ? { ...options }
        : {};
      // File access must come from a host user-selection flow, never app-supplied launch options.
      delete launchOptions.fileIntent;
      delete launchOptions.fileId;
      delete launchOptions.folderId;
      const win = WM.createWindow(appId, launchOptions);
      launchTimes.push(now);
      crossAppLaunchRateLimits.set(app.id, launchTimes);
      return respond(webview, 'nova:app:launch', requestId, {
        success: !!win,
        windowId: win ? win.id : null,
      });
    } catch (e) {
      return respondError(webview, 'nova:app:launch', requestId, 'ERROR', e?.message || 'Launch failed');
    }
  }

  function isActiveHomeCaller(app, sandbox) {
    return !!app?.id
      && sandbox?.homeSurface === true
      && typeof DefaultApps !== 'undefined'
      && DefaultApps.getDefault('home') === app.id;
  }

  function getHomeAppListEntry(app) {
    return {
      id: app.id,
      name: app.name || app.id,
      version: app.version || '1.0.0',
      iconUrl: resolveSandboxAppIcon(app.icon),
      description: app.description || '',
      categories: Array.isArray(app.categories) ? app.categories.slice() : [],
      system: app.system === true || app.manifest?.system === true,
    };
  }

  async function handleHomeAppsList({ requestId, app, sandbox, webview }) {
    if (!isActiveHomeCaller(app, sandbox)) {
      return respondError(webview, 'nova:home:apps:list', requestId, 'PERMISSION_DENIED', 'Only the currently selected Home app can list apps');
    }
    if (typeof APP_REGISTRY === 'undefined' || !Array.isArray(APP_REGISTRY)) {
      return respondError(webview, 'nova:home:apps:list', requestId, 'UNAVAILABLE', 'App registry not available');
    }

    const canListAll = grantedFor(app, 'system:apps');
    const apps = APP_REGISTRY.filter(candidate =>
      (canListAll || HOME_ALWAYS_LAUNCHABLE_APP_IDS.has(candidate.id))
      && (OS?.settings?.get?.('devMode') || candidate.devOnly !== true)
    ).map(getHomeAppListEntry);
    return respond(webview, 'nova:home:apps:list', requestId, {
      success: true,
      apps,
      fullAccess: canListAll,
    });
  }

  async function handleHomeAppsLaunch({ payload, requestId, app, sandbox, webview }) {
    if (!isActiveHomeCaller(app, sandbox)) {
      return respondError(webview, 'nova:home:apps:launch', requestId, 'PERMISSION_DENIED', 'Only the currently selected Home app can launch apps');
    }
    const appId = typeof payload?.appId === 'string' ? payload.appId : '';
    if (!appId) {
      return respondError(webview, 'nova:home:apps:launch', requestId, 'INVALID_ARGS', 'appId is required');
    }

    const registryEntry = typeof APP_REGISTRY !== 'undefined' && Array.isArray(APP_REGISTRY)
      ? APP_REGISTRY.find(candidate => candidate.id === appId)
      : null;
    const target = OS?.apps?.[appId];
    if (!registryEntry || !target) {
      return respondError(webview, 'nova:home:apps:launch', requestId, 'NOT_FOUND', 'App is not registered');
    }
    if (!OS?.settings?.get?.('devMode') && (registryEntry.devOnly === true || target.devOnly === true)) {
      return respondError(webview, 'nova:home:apps:launch', requestId, 'PERMISSION_DENIED', 'Developer Mode must be enabled to launch this app');
    }
    const hasLaunchPermission = grantedFor(app, 'system:app-launch')
      || grantedFor(app, 'system:apps');
    if (!HOME_ALWAYS_LAUNCHABLE_APP_IDS.has(appId) && !hasLaunchPermission) {
      return respondError(webview, 'nova:home:apps:launch', requestId, 'PERMISSION_DENIED', 'system:app-launch permission required for this app');
    }

    const now = Date.now();
    const launchTimes = (crossAppLaunchRateLimits.get(app.id) || []).filter(time => time > now - 60_000);
    if (launchTimes.length >= LAUNCH_RATE_LIMIT_MAX) {
      crossAppLaunchRateLimits.set(app.id, launchTimes);
      return respondError(webview, 'nova:home:apps:launch', requestId, 'RATE_LIMITED', `Max ${LAUNCH_RATE_LIMIT_MAX} Home app launches per minute`);
    }
    try {
      if (typeof WM === 'undefined' || typeof WM.createWindow !== 'function') {
        return respondError(webview, 'nova:home:apps:launch', requestId, 'UNAVAILABLE', 'Window manager not available');
      }
      const win = WM.createWindow(appId);
      if (win) {
        launchTimes.push(now);
        crossAppLaunchRateLimits.set(app.id, launchTimes);
      }
      return respond(webview, 'nova:home:apps:launch', requestId, {
        success: !!win,
        windowId: win ? win.id : null,
      });
    } catch (error) {
      return respondError(webview, 'nova:home:apps:launch', requestId, 'ERROR', error?.message || 'Launch failed');
    }
  }

  async function handleEmailOpenLink({ payload, requestId, app, webview }) {
    if (app.id !== 'com.nbosp.email' || app.verified !== true || app.signer !== 'NovaByte System' || app.manifest?.system !== true) {
      return respondError(webview, 'nova:email:open-link', requestId, 'PERMISSION_DENIED', 'Email link bridge denied');
    }

    let url;
    try {
      url = new URL(payload?.url);
    } catch {
      return respondError(webview, 'nova:email:open-link', requestId, 'INVALID_ARGS', 'A valid HTTP(S) URL is required');
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      return respondError(webview, 'nova:email:open-link', requestId, 'INVALID_ARGS', 'Only credential-free HTTP(S) links can be opened');
    }

    try {
      const win = WM.createWindow('com.nbosp.browser', { url: url.href });
      if (!win) {
        return respondError(webview, 'nova:email:open-link', requestId, 'UNAVAILABLE', 'Browser could not be opened');
      }
      return respond(webview, 'nova:email:open-link', requestId, { success: true, windowId: win.id });
    } catch (e) {
      return respondError(webview, 'nova:email:open-link', requestId, 'ERROR', e?.message || 'Could not open Browser');
    }
  }

  async function handleOpenUrl({ payload, requestId, app, webview }) {
    let url;
    try {
      url = new URL(payload?.url);
    } catch {
      return respondError(webview, 'nova:open-url', requestId, 'INVALID_ARGS', 'A valid HTTP(S) URL is required');
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      return respondError(webview, 'nova:open-url', requestId, 'INVALID_ARGS', 'Only credential-free HTTP(S) links can be opened');
    }
    // SECURITY (2026-11-15 audit, finding L2): this surface is deliberately
    // ungated (user-mediated browser window), but unlike every comparable
    // surface (app launch 30/min, share 5/min) it had NO rate limit — an
    // unprivileged app could spawn unlimited browser windows, each a
    // separate renderer process (memory-exhaustion DoS). Same 30/min
    // sliding window the app-launch handler uses, shared map.
    const now = Date.now();
    const openTimes = (crossAppLaunchRateLimits.get(app.id) || []).filter(time => time > now - 60_000);
    if (openTimes.length >= 30) {
      crossAppLaunchRateLimits.set(app.id, openTimes);
      return respondError(webview, 'nova:open-url', requestId, 'RATE_LIMITED', 'Max 30 browser windows per minute');
    }
    openTimes.push(now);
    crossAppLaunchRateLimits.set(app.id, openTimes);
    if (typeof OS?.openUrl !== 'function') {
      return respondError(webview, 'nova:open-url', requestId, 'UNAVAILABLE', 'OS URL service not available');
    }
    try {
      const win = OS.openUrl(url.href);
      if (!win) {
        return respondError(webview, 'nova:open-url', requestId, 'UNAVAILABLE', 'No default browser app could be opened');
      }
      return respond(webview, 'nova:open-url', requestId, { success: true, windowId: win.id });
    } catch (e) {
      return respondError(webview, 'nova:open-url', requestId, 'ERROR', e?.message || 'Could not open the OS default browser app');
    }
  }

  async function handleOpenWith({ payload, requestId, app, webview, sandbox }) {
    const fileId = payload?.fileId;
    if (typeof fileId !== 'string' || !fileId || fileId.length > 200) {
      return respondError(webview, 'nova:open-with', requestId, 'INVALID_ARGS', 'A fileId is required');
    }
    const node = g.SandboxStorageKit.getOpenFileForSandbox(sandbox, { id: fileId })
      || g.SandboxStorageKit.resolveFile({ id: fileId }, app.id);
    if (!node || node.type !== 'file') {
      return respondError(webview, 'nova:open-with', requestId, 'NOT_FOUND', 'File is unavailable to this app');
    }
    if (typeof window.showOpenWithDialog !== 'function') {
      return respondError(webview, 'nova:open-with', requestId, 'UNAVAILABLE', 'Open with chooser is unavailable');
    }
    try {
      const result = await window.showOpenWithDialog(node);
      return respond(webview, 'nova:open-with', requestId, result || { cancelled: true });
    } catch (error) {
      return respondError(webview, 'nova:open-with', requestId, 'ERROR', error?.message || 'Could not open the file chooser');
    }
  }

  const shareRateLimits = new Map();
  const SHARE_FILE_MAX_BYTES = 25 * 1024 * 1024;
  function shareFileByteLength(content) {
    if (Buffer.isBuffer(content)) return content.length;
    if (content?.type === 'Buffer' && Array.isArray(content.data)) return content.data.length;
    if (typeof content === 'string') return Buffer.byteLength(content);
    try { return Buffer.byteLength(JSON.stringify(content)); } catch (_) { return Infinity; }
  }

  function safeShareFileName(name) {
    const base = String(name || 'shared-file').replace(/[<>:"\/\\|?*\x00-\x1f]/g, '_').slice(0, 100);
    return base || 'shared-file';
  }

  async function storeShareTargetFile(appId, sourceNode, byteLength) {
    const targetApp = (typeof AppRegistry !== 'undefined' && AppRegistry.getApp?.(appId))
      || (typeof OS !== 'undefined' && OS.apps?.[appId]);
    if (!targetApp || !grantedForRun(targetApp, 'window', 'system:share-target')
      || !shareTargetMatches(normalizedShareTargetMimes(targetApp), {
        file: { mimeType: sourceNode.mimeType || 'application/octet-stream' },
      })) {
      throw new Error('The receiving app is no longer available for this file type');
    }
    const folder = await g.SandboxStorageKit.ensureOwnAppDataAncestors(
      '/data/' + appDataSegment(appId) + '/shared-inbox',
      appId
    );
    if (!folder) throw new Error('Could not prepare the receiving app shared-file folder');
    if (!grantedForRun(targetApp, 'window', 'system:share-target')) {
      throw new Error('The receiving app share permission is no longer granted');
    }
    const name = `${generateRequestId()}-${safeShareFileName(sourceNode.name)}`;
    const file = await FS.createFile(folder.id, name, sourceNode.content, sourceNode.mimeType || 'application/octet-stream');
    if (!file) throw new Error('Could not store the shared file for the receiving app');
    g.SandboxStorageKit.StorageLedger.noteRequest(appId);
    g.SandboxStorageKit.StorageLedger.noteBytes(appId, { written: byteLength });
    return {
      id: file.id,
      name: sourceNode.name || name,
      mimeType: sourceNode.mimeType || 'application/octet-stream',
      size: byteLength,
    };
  }

  function handleShare({ payload, requestId, app, webview }) {
    const text = typeof payload?.text === 'string' ? payload.text : '';
    const title = typeof payload?.title === 'string' ? payload.title.slice(0, 120) : app?.name || 'Share';
    let url = '';
    if (payload?.url !== undefined) {
      try {
        const parsed = new URL(payload.url);
        if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
        url = parsed.href;
      } catch {
        return respondError(webview, 'nova:share', requestId, 'INVALID_ARGS', 'url must be a credential-free HTTP(S) URL');
      }
    }
    let fileNode = null;
    let fileByteLength = 0;
    if (payload?.fileId !== undefined) {
      if (typeof payload.fileId !== 'string' || payload.fileId.length > 200) {
        return respondError(webview, 'nova:share', requestId, 'INVALID_ARGS', 'fileId must be a string up to 200 characters');
      }
      fileNode = g.SandboxStorageKit.resolveFile({ id: payload.fileId }, app.id, false);
      if (!fileNode || fileNode.type === 'folder') {
        return respondError(webview, 'nova:share', requestId, 'NOT_FOUND', 'File is unavailable to this app');
      }
      if (!g.SandboxStorageKit.canReadFileContents(fileNode, app, activeSandboxes.get(webview?.dataset?.sandboxId))) {
        return respondError(webview, 'nova:share', requestId, 'PERMISSION_DENIED', 'The app cannot read this file');
      }
      fileByteLength = shareFileByteLength(fileNode.content);
      if (fileByteLength > SHARE_FILE_MAX_BYTES) {
        return respondError(webview, 'nova:share', requestId, 'PAYLOAD_TOO_LARGE', 'Shared files are limited to 25 MiB');
      }
    }
    if ((!text && !url && !fileNode) || text.length > 4000) {
      return respondError(webview, 'nova:share', requestId, 'INVALID_ARGS', 'Share requires text, a URL, or a readable file; text is limited to 4000 characters');
    }
    const now = Date.now();
    const recent = (shareRateLimits.get(app.id) || []).filter(time => time > now - 60_000);
    if (recent.length >= 5) {
      shareRateLimits.set(app.id, recent);
      return respondError(webview, 'nova:share', requestId, 'RATE_LIMITED', 'Max 5 share sheets per minute');
    }
    recent.push(now);
    shareRateLimits.set(app.id, recent);
    if (!document?.body) {
      return respondError(webview, 'nova:share', requestId, 'UNAVAILABLE', 'Share sheet is not available');
    }

    const overlay = document.createElement('div');
    const sandboxId = webview?.dataset?.sandboxId;
    overlay.setAttribute('role', 'presentation');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:rgba(0,0,0,.55);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px;';
    const dialog = document.createElement('section');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'Share');
    dialog.style.cssText = 'width:min(420px,100%);padding:20px;border-radius:14px;background:var(--surface,#242424);color:var(--text,#fff);box-shadow:0 18px 60px #0008;font:14px system-ui,sans-serif;';
    const heading = document.createElement('h2');
    heading.textContent = title;
    heading.style.cssText = 'font-size:18px;margin:0 0 8px;';
    const preview = document.createElement('p');
    preview.textContent = text || url || (fileNode
      ? `${fileNode.name || 'Shared file'} (${fileNode.mimeType || 'application/octet-stream'}, ${fileByteLength} bytes)`
      : '');
    preview.style.cssText = 'margin:0 0 16px;overflow-wrap:anywhere;opacity:.8;max-height:100px;overflow:auto;';
    const actions = document.createElement('div');
    actions.style.cssText = 'display:grid;gap:8px;';
    dialog.append(heading, preview, actions);
    overlay.appendChild(dialog);

    return new Promise(resolve => {
      let settled = false;
      let cancelShare;
      const untrack = () => {
        const dialogs = shareDialogs.get(sandboxId);
        if (!dialogs) return;
        dialogs.delete(cancelShare);
        if (dialogs.size === 0) shareDialogs.delete(sandboxId);
      };
      const finish = result => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        untrack();
        respond(webview, 'nova:share', requestId, result);
        resolve();
      };
      const fail = error => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        untrack();
        respondError(webview, 'nova:share', requestId, 'SHARE_FAILED', error?.message || String(error));
        resolve();
      };
      const onKeyDown = event => {
        if (event.key === 'Escape') finish({ cancelled: true });
      };
      const addAction = (label, action) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.style.cssText = 'min-height:40px;padding:8px 12px;border:1px solid #ffffff22;border-radius:8px;background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit;';
        button.addEventListener('click', async () => {
          try {
            const result = await action();
            finish({ cancelled: false, action: label, ...result });
          } catch (error) {
            fail(error);
          }
        });
        actions.appendChild(button);
      };
      if (text || url) {
        addAction('Copy', async () => {
          const value = [text, url].filter(Boolean).join('\n');
          await writeClipboardText(value);
          cacheClipboardText(value);
          return {};
        });
      }
      if (url && typeof OS?.openUrl === 'function') {
        addAction('Open link in browser', () => {
          if (!OS.openUrl(url)) throw new Error('Could not open the default browser');
          return {};
        });
      }
      if (typeof OS?.openMailto === 'function') {
        addAction('Email', () => {
          const body = [text, url].filter(Boolean).join('\n');
          OS.openMailto('mailto:?subject=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body));
          return {};
        });
      }
      // Inbound share targets (system:share-target): apps that declared a
      // shareTarget in their manifest and hold the user grant. The user
      // picks one — that IS the delivery consent — and the target receives
      // a nova:share:inbound push now (live) or on its next launch (queued).
      try {
        const shareContent = {
          text: text,
          url: url,
          file: fileNode ? { mimeType: fileNode.mimeType || 'application/octet-stream' } : null,
        };
        const targets = Object.values(OS?.apps || {})
          .filter((a) => a && a.id && a.id !== app?.id
            && shareTargetMatches(normalizedShareTargetMimes(a), shareContent)
            && grantedForRun(a, 'window', 'system:share-target'))
          .slice(0, SHARE_TARGET_SHEET_MAX);
        for (const target of targets) {
          const targetId = target.id;
          const targetName = target.name || targetId;
          addAction('Send to ' + targetName, async () => {
            const sharedFile = fileNode
              ? await storeShareTargetFile(targetId, fileNode, fileByteLength)
              : null;
            const outcome = deliverShareTarget(targetId, {
              title: title,
              text: text,
              url: url,
              file: sharedFile,
              sourceAppId: app?.id || null,
            });
            if (sharedFile && !outcome.delivered && !outcome.queued) {
              const staged = FS.files.get(sharedFile.id);
              if (staged) await FS.permanentDelete(staged.id);
            }
            if (!outcome.delivered && typeof WM !== 'undefined' && typeof WM.createWindow === 'function') {
              try { WM.createWindow(targetId); } catch (_) { /* window opening is best-effort */ }
            }
            return { sharedWith: targetName, queued: outcome.queued === true };
          });
        }
      } catch (_) { /* targets are an enhancement; the sheet works without them */ }
      addAction('Cancel', async () => ({ cancelled: true }));
      overlay.addEventListener('click', event => {
        if (event.target === overlay) finish({ cancelled: true });
      });
      document.addEventListener('keydown', onKeyDown);
      document.body.appendChild(overlay);
      cancelShare = () => finish({ cancelled: true });
      if (sandboxId) {
        let dialogs = shareDialogs.get(sandboxId);
        if (!dialogs) shareDialogs.set(sandboxId, dialogs = new Set());
        dialogs.add(cancelShare);
      }
      actions.querySelector('button')?.focus();
    });
  }

  // Lets an app send the user to Settings → Default Apps — the "Set as
  // default" button pattern every OS has (Windows' "Make default" link in
  // an installer, Android apps deep-linking into
  // Settings > Apps > Default apps). The app cannot change the default
  // itself; it can only bring the user to the picker, same as the real
  // thing — the actual choice always happens through a human clicking an
  // option in nook, never through this call.
  //
  // On the *why this can't require a genuine click* point: this handler
  // runs after the request has already crossed the sandboxed webview's
  // MessageChannel port (see setupAPIBridge / claimHandshake above). A
  // browser's real click-to-postMessage user-activation state is not
  // preserved across that boundary — nothing server-side can distinguish
  // "app.apps.openDefaultAppsSettings() called from a real onclick" from
  // "called from setInterval." Treating the guest as untrusted (which the
  // whole sandbox already does) means we can't lean on the guest telling
  // us it was a click. The mitigation actually available at this layer is
  // the same one used for notifications: a sliding-window rate limit, so
  // a misbehaving app can steal window focus only a bounded number of
  // times per minute instead of in a tight loop. The budget sits well
  // above any human flow (a user reopening Settings a dozen times in a
  // minute is unusual but legitimate) while a focus-stealing loop still
  // bounces quickly.
  const DEFAULT_APPS_RATE_LIMIT_MAX = 12;
  const DEFAULT_APPS_RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
  const defaultAppsRateLimitLog = new Map();

  function checkDefaultAppsRateLimit(appId) {
    const now = Date.now();
    const windowStart = now - DEFAULT_APPS_RATE_LIMIT_WINDOW_MS;
    const timestamps = (defaultAppsRateLimitLog.get(appId) ?? []).filter((ts) => ts > windowStart);
    if (timestamps.length >= DEFAULT_APPS_RATE_LIMIT_MAX) {
      defaultAppsRateLimitLog.set(appId, timestamps);
      return false;
    }
    timestamps.push(now);
    defaultAppsRateLimitLog.set(appId, timestamps);
    return true;
  }

  function clearDefaultAppsRateLimit(appId) {
    defaultAppsRateLimitLog.delete(appId);
  }

  async function handleOpenDefaultAppsSettings({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'system:apps')) {
      return respondError(webview, 'nova:app:openDefaultAppsSettings', requestId, 'PERMISSION_DENIED', 'system:apps permission required');
    }
    if (!checkDefaultAppsRateLimit(app.id)) {
      return respondError(webview, 'nova:app:openDefaultAppsSettings', requestId, 'RATE_LIMITED', `Max ${DEFAULT_APPS_RATE_LIMIT_MAX} per minute`);
    }
    // category is optional and purely a UI hint (which row nook scrolls to
    // / highlights) — it is never used to decide anything on the app's
    // behalf, and an unrecognized value is just ignored by nook rather
    // than rejected here, since the category list can grow over time.
    const category = (payload && typeof payload.category === 'string') ? payload.category : null;
    try {
      if (typeof WM === 'undefined' || typeof WM.createWindow !== 'function') {
        return respondError(webview, 'nova:app:openDefaultAppsSettings', requestId, 'UNAVAILABLE', 'Window manager not available');
      }
      const win = WM.createWindow('com.nbosp.settings', { section: 'default-apps', highlightCategory: category, requestingAppId: app.id });
      return respond(webview, 'nova:app:openDefaultAppsSettings', requestId, {
        success: !!win,
        windowId: win ? win.id : null,
      });
    } catch (e) {
      return respondError(webview, 'nova:app:openDefaultAppsSettings', requestId, 'ERROR', e?.message || 'Failed to open Settings');
    }
  }

  async function handleAppRequestDefault({ payload, requestId, app, webview }) {
    const channel = 'nova:app:requestDefault';
    const categoryId = typeof payload?.category === 'string' ? payload.category : '';
    if (typeof DefaultApps === 'undefined' || !DefaultApps?.CATEGORIES) {
      return respondError(webview, channel, requestId, 'UNAVAILABLE', 'Default apps service not available');
    }
    const category = DefaultApps.CATEGORIES[categoryId];
    if (!category) {
      return respondError(webview, channel, requestId, 'INVALID_ARGS', 'A supported default-app category is required');
    }
    const candidate = DefaultApps.getAppsForCategory(categoryId)
      .find(entry => entry.id === app?.id);
    if (!candidate) {
      return respondError(webview, channel, requestId, 'INVALID_ARGS', 'This app does not support the requested default-app category');
    }
    if (!checkDefaultAppsRateLimit(app.id)) {
      return respondError(webview, channel, requestId, 'RATE_LIMITED', `Max ${DEFAULT_APPS_RATE_LIMIT_MAX} per minute`);
    }
    if (DefaultApps.getDefault(categoryId) === app.id) {
      return respond(webview, channel, requestId, {
        success: true,
        categoryId,
        appId: app.id,
        alreadyDefault: true,
      });
    }
    const dialogService = (typeof window.ModalService?.show === 'function')
      ? window.ModalService.show.bind(window.ModalService)
      : (typeof window.showModal === 'function' ? window.showModal : null);
    if (!dialogService) {
      return respondError(webview, channel, requestId, 'UNAVAILABLE', 'System dialog service not available');
    }
    try {
      const body = `${candidate.name || app.name || app.id} wants to become the default ${String(category.name || 'app').toLowerCase()}. This changes how matching links and files are opened.`;
      const selected = await dialogService(
        `Set default ${String(category.name || 'app')}`,
        body,
        [
          { label: t('common.cancel') || 'Cancel', value: null },
          { label: t('common.setAsDefault') || 'Set as default', value: '__SET_DEFAULT_APP__', primary: true },
        ],
      );
      if (selected !== '__SET_DEFAULT_APP__') {
        return respond(webview, channel, requestId, { cancelled: true });
      }
      if (!DefaultApps.setDefault(categoryId, app.id)) {
        return respondError(webview, channel, requestId, 'ERROR', 'Could not save the default-app preference');
      }
      return respond(webview, channel, requestId, {
        success: true,
        categoryId,
        appId: app.id,
        alreadyDefault: false,
      });
    } catch (error) {
      return respondError(webview, channel, requestId, 'DIALOG_ERROR', error?.message || 'Default-app confirmation failed');
    }
  }

  async function handleHomeOpenDefaultAppsSettings({ requestId, app, sandbox, webview }) {
    if (!sandbox?.homeSurface || typeof DefaultApps === 'undefined'
      || DefaultApps.getDefault('home') !== app?.id) {
      return respondError(webview, 'nova:home:openDefaultAppsSettings', requestId, 'PERMISSION_DENIED', 'Only the currently selected Home app can open Home settings');
    }
    if (!checkDefaultAppsRateLimit(app.id)) {
      return respondError(webview, 'nova:home:openDefaultAppsSettings', requestId, 'RATE_LIMITED', `Max ${DEFAULT_APPS_RATE_LIMIT_MAX} per minute`);
    }
    try {
      if (typeof WM === 'undefined' || typeof WM.createWindow !== 'function') {
        return respondError(webview, 'nova:home:openDefaultAppsSettings', requestId, 'UNAVAILABLE', 'Window manager not available');
      }
      const win = WM.createWindow('com.nbosp.settings', {
        section: 'default-apps',
        highlightCategory: 'home',
        requestingAppId: app.id,
      });
      return respond(webview, 'nova:home:openDefaultAppsSettings', requestId, {
        success: !!win,
        windowId: win ? win.id : null,
      });
    } catch (error) {
      return respondError(webview, 'nova:home:openDefaultAppsSettings', requestId, 'ERROR', error?.message || 'Failed to open Home settings');
    }
  }

  async function handleAppInfo({ requestId, app, webview }) {
    if (!app) {
      return respondError(webview, 'nova:app:info', requestId, 'UNAVAILABLE', 'No app context');
    }
    return respond(webview, 'nova:app:info', requestId, {
      success: true,
      id: app.id,
      name: app.name,
      version: app.version,
      icon: app.icon,
      type: app.type,
      permissions: app.permissions || [],
      optionalPermissions: app.optionalPermissions || [],
    });
  }

  async function clockService() {
    for (let i = 0; i < 20; i++) {
      const svc = window.__NBOSP_BG?.clock;
      if (svc) { svc.ensureBooted?.(); return svc; }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('Clock background service unavailable');
  }
  async function clockSnapshot() {
    const svc = await clockService();
    const st = svc.state || {};
    return {
      timer: { ...(st.timer || {}) },
      stopwatch: { ...(st.stopwatch || {}), laps: Array.isArray(st.stopwatch?.laps) ? st.stopwatch.laps.slice() : [] },
      lastAlarmMinute: typeof st.lastAlarmMinute === 'string' ? st.lastAlarmMinute : ''
    };
  }
  async function handleClockStateGet({ requestId, webview }) {
    return respond(webview, 'nova:clock:state:get', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockStatePersist({ requestId, webview }) {
    const svc = await clockService();
    svc.persist?.();
    return respond(webview, 'nova:clock:state:persist', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockAlarmsGet({ requestId, webview }) {
    const alarms = (await clockService()).loadAlarms?.() || [];
    return respond(webview, 'nova:clock:alarms:get', requestId, { success: true, alarms });
  }
  async function handleClockAlarmsSet({ payload, requestId, webview }) {
    const alarms = Array.isArray(payload?.alarms) ? payload.alarms : [];
    const svc = await clockService();
    svc.saveAlarms?.(alarms);
    return respond(webview, 'nova:clock:alarms:set', requestId, { success: true, alarms: svc.loadAlarms?.() || [] });
  }

  // The alarm dialog is host-built (it must stay reachable even while the
  // clock app itself is sandboxed in a webview), so its stylesheet ships
  // inside the clock package and is installed here into the host document
  // once — the same package-local stylesheet mechanism
  // launchUnrestrictedHostApp uses. Since 2026-11-16 these rules moved out
  // of the global style.css into the clock app's own sheet.
  function ensureClockAlarmStylesheet() {
    try {
      const marker = 'style[data-novaapp-style="com.nbosp.clock"]';
      if (document.querySelector(marker)) return;
      const app = typeof AppRegistry !== 'undefined' && AppRegistry.getApp
        ? AppRegistry.getApp('com.nbosp.clock')
        : (typeof OS !== 'undefined' ? OS.apps['com.nbosp.clock'] : null);
      const styleEncoded = app?.files?.['style.css'];
      if (typeof styleEncoded !== 'string' || !styleEncoded) return;
      const styleNode = document.createElement('style');
      styleNode.dataset.novaappStyle = 'com.nbosp.clock';
      styleNode.textContent = decodeBase64Utf8(styleEncoded);
      document.head.appendChild(styleNode);
    } catch (_) { /* the dialog falls back to the shared modal styles */ }
  }

  async function handleClockAlarmDialog({ payload, requestId, webview }) {
    try {
      ensureClockAlarmStylesheet();
      const src = payload?.alarm && typeof payload.alarm === 'object' ? payload.alarm : {};
      const body = document.createElement('div');
      body.className = 'clock-native-alarm-body';
      body.style.cssText = 'display:flex;flex-direction:column;width:320px;max-width:100%;';

      const time = document.createElement('input');
      time.type = 'time';
      time.className = 'input clock-native-alarm-time';
      time.value = /^\d{2}:\d{2}$/.test(src.time || '') ? src.time : '07:00';
      time.setAttribute('aria-label', t('shell.alarmDialog.timeAria') || 'Alarm time');

      const label = document.createElement('input');
      label.type = 'text';
      label.className = 'input';
      label.maxLength = 64;
      label.value = typeof src.label === 'string' ? src.label : '';
      label.placeholder = t('shell.alarmDialog.labelPlaceholder') || 'Label (optional)';
      label.setAttribute('aria-label', t('shell.alarmDialog.labelAria') || 'Alarm label');

      const repeat = document.createElement('div');
      repeat.className = 'clock-native-alarm-repeat-title';
      repeat.textContent = t('shell.alarmDialog.repeat') || 'Repeat';

      const daysWrap = document.createElement('div');
      daysWrap.className = 'clock-native-alarm-days';
      // Localised weekday names/abbreviations via the platform Intl engine —
      // native-quality in every shipped language with zero catalogue cost.
      // Jan 7 2024 is a Sunday; index i maps S,M,T,W,T,F,S like the old
      // hardcoded English arrays, falling back to them if Intl is missing.
      const alarmLocale = (typeof window !== 'undefined' && window.NovaI18n?.getLanguage?.()) || 'en';
      const dayNames = [], fullDays = [];
      for (let i = 0; i < 7; i++) {
        const date = new Date(2024, 0, 7 + i);
        let shortName, fullName;
        try {
          shortName = new Intl.DateTimeFormat(alarmLocale, { weekday: 'short' }).format(date);
          fullName = new Intl.DateTimeFormat(alarmLocale, { weekday: 'long' }).format(date);
        } catch (_) { shortName = fullName = null; }
        dayNames.push(shortName || ['S','M','T','W','T','F','S'][i]);
        fullDays.push(fullName || ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i]);
      }
      const selected = Array.isArray(src.days) ? src.days.map(Number) : [];
      for (let i = 0; i < 7; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'clock-native-alarm-day';
        b.title = fullDays[i];
        b.textContent = dayNames[i];
        b.dataset.clockDay = String(i);
        b.dataset.clockSelected = selected.includes(i) ? 'true' : 'false';
        const paint = () => {
          const on = b.dataset.clockSelected === 'true';
          b.style.background = on ? 'var(--accent)' : 'transparent';
          b.style.color = on ? '#fff' : 'var(--text-muted)';
          b.style.borderColor = on ? 'var(--accent)' : 'var(--border-subtle)';
        };
        paint();
        b.addEventListener('click', () => {
          b.dataset.clockSelected = b.dataset.clockSelected === 'true' ? 'false' : 'true';
          paint();
        });
        daysWrap.appendChild(b);
      }

      body.append(time, label, repeat, daysWrap);

      const actions = [];
      if (payload?.editing) actions.push({ label: t('common.remove') || 'Delete', danger: true, value: '__CLOCK_DELETE__' });
      actions.push({ label: t('common.cancel') || 'Cancel', value: '__CLOCK_CANCEL__' });
      actions.push({ label: t('common.save') || 'Save', primary: true, value: '__MODAL_SUBMIT_CUSTOM__' });

      const result = await ModalService.show(
        payload?.editing ? 'Edit Alarm' : 'Add Alarm',
        body,
        actions,
        null,
        '',
        {
          variant: 'clock-alarm',
          collect(root) {
            const chosen = [...root.querySelectorAll('[data-clock-day][data-clock-selected="true"]')]
              .map(x => Number(x.dataset.clockDay));
            return {
              time: time.value,
              label: label.value.trim().slice(0, 64),
              days: chosen,
              enabled: true,
            };
          }
        }
      );
      return respond(webview, 'nova:clock:alarm:dialog', requestId, { success: true, result });
    } catch (e) {
      return respondError(webview, 'nova:clock:alarm:dialog', requestId, 'ERROR', e?.message || 'Clock dialog unavailable');
    }
  }
  async function handleClockTimerSetPreset({ payload, requestId, webview }) {
    const svc = await clockService();
    svc.setTimerPreset?.(payload?.ms);
    return respond(webview, 'nova:clock:timer:set-preset', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockTimerStart({ payload, requestId, webview }) {
    const svc = await clockService();
    svc.startTimer?.(payload?.ms);
    return respond(webview, 'nova:clock:timer:start', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockTimerPause({ requestId, webview }) {
    const svc = await clockService();
    svc.pauseTimer?.();
    return respond(webview, 'nova:clock:timer:pause', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockTimerRestart({ requestId, webview }) {
    const svc = await clockService();
    svc.restartTimer?.();
    return respond(webview, 'nova:clock:timer:restart', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockTimerReset({ requestId, webview }) {
    const svc = await clockService();
    svc.resetTimer?.();
    return respond(webview, 'nova:clock:timer:reset', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockStopwatchStart({ requestId, webview }) {
    const svc = await clockService();
    svc.startStopwatch?.();
    return respond(webview, 'nova:clock:stopwatch:start', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockStopwatchPause({ requestId, webview }) {
    const svc = await clockService();
    svc.pauseStopwatch?.();
    return respond(webview, 'nova:clock:stopwatch:pause', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockStopwatchReset({ requestId, webview }) {
    const svc = await clockService();
    svc.resetStopwatch?.();
    return respond(webview, 'nova:clock:stopwatch:reset', requestId, { success: true, state: await clockSnapshot() });
  }
  async function handleClockStopwatchLap({ requestId, webview }) {
    const svc = await clockService();
    const lap = svc.lapStopwatch?.();
    return respond(webview, 'nova:clock:stopwatch:lap', requestId, { success: true, lap, state: await clockSnapshot() });
  }

  /** True while an admin-role account session is active (multi-user). */
  function isAdminSession() {
    if (typeof NovaUserScope === 'undefined' || !NovaUserScope?.enabled?.()) return true;
    return typeof window !== 'undefined' && !!window.SessionManager?.isAdmin?.();
  }

  function systemAppRateLimitHeaders(app) {
    if (
      app?.verified !== true ||
      app?.signer !== 'NovaByte System' ||
      app?.system !== true ||
      app?.manifest?.system !== true ||
      typeof require !== 'function' ||
      typeof process === 'undefined'
    ) return {};

    const secret = process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET;
    if (!secret) return {};
    const timestamp = String(Date.now());
    const signature = require('crypto')
      .createHmac('sha256', secret)
      .update(`${timestamp}\n${app.id}`)
      .digest('hex');
    return {
      'X-Nova-System-App': app.id,
      'X-Nova-System-Time': timestamp,
      'X-Nova-System-Signature': signature,
    };
  }

  async function handleAdminAudit({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'admin:audit')) {
      return respondError(webview, 'nova:admin:audit', requestId, 'PERMISSION_DENIED', 'admin:audit permission required');
    }
    if (!(await isAdminEnabledClient(app))) {
      return respondError(webview, 'nova:admin:audit', requestId, 'PERMISSION_DENIED', 'This machine is not in admin mode — enable it in Settings first');
    }
    const q = payload ?? {};
    const params = new URLSearchParams();
    for (const k of ['userId', 'action', 'resource', 'ipAddress', 'success', 'startDate', 'endDate', 'level', 'limit', 'offset']) {
      if (q[k] !== undefined && q[k] !== null) params.set(k, String(q[k]));
    }
    try {
      const { status, json } = await g.SandboxNetworkKit.authedJsonFetch(`/api/security/audit?${params.toString()}`, { app });
      if (status === 403) {
        return respondError(webview, 'nova:admin:audit', requestId, 'PERMISSION_DENIED', 'This machine is not in admin mode — enable it in Settings first');
      }
      if (!json || json.success !== true) {
        return respondError(webview, 'nova:admin:audit', requestId, 'UNAVAILABLE', json?.message || 'Failed to query audit log');
      }
      return respond(webview, 'nova:admin:audit', requestId, { success: true, logs: json.data, pagination: json.pagination, statistics: json.statistics });
    } catch (e) {
      return respondError(webview, 'nova:admin:audit', requestId, 'UNAVAILABLE', e?.message || 'Audit request failed');
    }
  }

  async function handleAdminSystem({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'admin:system')) {
      return respondError(webview, 'nova:admin:system', requestId, 'PERMISSION_DENIED', 'admin:system permission required');
    }
    if (!(await isAdminEnabledClient(app))) {
      return respondError(webview, 'nova:admin:system', requestId, 'PERMISSION_DENIED', 'This machine is not in admin mode — enable it in Settings first');
    }
    const action = payload?.action === 'set' ? 'set' : 'get';
    try {
      if (action === 'get') {
        const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/security/settings', { app });
        if (status === 403) {
          return respondError(webview, 'nova:admin:system', requestId, 'PERMISSION_DENIED', 'This machine is not in admin mode — enable it in Settings first');
        }
        if (!json || json.success !== true) {
          return respondError(webview, 'nova:admin:system', requestId, 'UNAVAILABLE', json?.message || 'Failed to read security settings');
        }
        return respond(webview, 'nova:admin:system', requestId, { success: true, settings: json.data });
      }
      // action === 'set'
      const updates = payload?.settings;
      if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
        return respondError(webview, 'nova:admin:system', requestId, 'INVALID_ARGS', 'settings object is required for action "set"');
      }
      const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/security/settings', { method: 'PUT', body: updates, app });
      if (status === 403) {
        return respondError(webview, 'nova:admin:system', requestId, 'PERMISSION_DENIED', 'This machine is not in admin mode — enable it in Settings first');
      }
      if (!json || json.success !== true) {
        return respondError(webview, 'nova:admin:system', requestId, 'UNAVAILABLE', json?.message || 'Failed to update security settings');
      }
      return respond(webview, 'nova:admin:system', requestId, { success: true, updated: json.updated });
    } catch (e) {
      return respondError(webview, 'nova:admin:system', requestId, 'UNAVAILABLE', e?.message || 'Admin system request failed');
    }
  }

  async function handleAdminUsers({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'admin:users')) {
      return respondError(webview, 'nova:admin:users', requestId, 'PERMISSION_DENIED', 'admin:users permission required');
    }
    if (!(await isAdminEnabledClient(app))) {
      return respondError(webview, 'nova:admin:users', requestId, 'PERMISSION_DENIED', 'This machine is not in admin mode — enable it in Settings first');
    }
    // Multi-user: the admin:* permission grants gain one additional
    // requirement — the session must belong to an admin-role account. An
    // app holding admin:users under a standard session receives nothing.
    if (!isAdminSession()) {
      return respondError(webview, 'nova:admin:users', requestId, 'PERMISSION_DENIED', 'An administrator account is required for account management');
    }
    // ── Multi-user account management (the Users app console) ──────────
    // Every account verb proxies to the role-gated /api/auth/admin family
    // through authedJsonFetch (bearer token + CSRF), so the server re-checks
    // the session role on every route — never trusting this client claim.
    const ACCOUNT_ROUTES = {
      'accounts.list':        { method: 'GET',    path: () => '/api/auth/admin/users' },
      'accounts.create':      { method: 'POST',   path: () => '/api/auth/admin/users', body: (p) => p.account },
      'accounts.update':      { method: 'PATCH',  path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}`, body: (p) => p.patch },
      'accounts.disable':     { method: 'POST',   path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/disable` },
      'accounts.enable':      { method: 'POST',   path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/enable` },
      'accounts.lock':        { method: 'POST',   path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/lock` },
      'accounts.unlock':      { method: 'POST',   path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/unlock` },
      'accounts.forceLogout': { method: 'POST',   path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/force-logout` },
      'accounts.resetCredential': { method: 'POST', path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/reset-credential` },
      'accounts.delete':      { method: 'DELETE', path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}${p.mode === 'wipe' ? '?mode=wipe' : ''}`, body: (p) => (p.mode ? { mode: p.mode } : undefined) },
      'accounts.setPin':      { method: 'POST',   path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/credentials/pin`, body: (p) => ({ pin: p.pin }) },
      'accounts.setPassphrase': { method: 'POST', path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/credentials/passphrase`, body: (p) => ({ passphrase: p.passphrase ?? null }) },
      'accounts.webauthn.list':   { method: 'GET',  path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/webauthn` },
      'accounts.webauthn.remove': { method: 'DELETE', path: (p) => `/api/auth/admin/users/${encodeURIComponent(p.uid)}/webauthn/${encodeURIComponent(p.credentialId)}` },
      'policies.get':         { method: 'GET',    path: () => '/api/auth/admin/policies' },
      'policies.set':         { method: 'PUT',    path: () => '/api/auth/admin/policies', body: (p) => p.policies },
      'events.list':          { method: 'GET',    path: (p) => { const q = new URLSearchParams(); for (const k of ['uid', 'severity', 'action', 'limit', 'offset']) if (p?.[k] !== undefined && p?.[k] !== null) q.set(k, String(p[k])); return `/api/auth/admin/events${q.toString() ? '?' + q.toString() : ''}`; } },
      'usage.get':            { method: 'GET',    path: () => '/api/auth/admin/usage' },
    };
    if (Object.prototype.hasOwnProperty.call(ACCOUNT_ROUTES, payload?.action)) {
      const route = ACCOUNT_ROUTES[payload.action];
      try {
        const { status, json } = await g.SandboxNetworkKit.authedJsonFetch(route.path(payload), {
          method: route.method,
          body: route.body ? route.body(payload) : undefined,
          app,
        });
        if (!json || json.success !== true) {
          return respondError(webview, 'nova:admin:users', requestId,
            status === 403 ? 'PERMISSION_DENIED' : (status === 404 ? 'NOT_FOUND' : 'UNAVAILABLE'),
            json?.message || `Account management request failed (${status})`);
        }
        return respond(webview, 'nova:admin:users', requestId, { success: true, data: json.data });
      } catch (e) {
        return respondError(webview, 'nova:admin:users', requestId, 'UNAVAILABLE', e?.message || 'Account management request failed');
      }
    }
    // ── Legacy session management verbs (pre-accounts surface) ─────────
    const action = payload?.action === 'revoke' ? 'revoke' : 'list';
    try {
      if (action === 'list') {
        const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/security/sessions', { app });
        if (status === 401) {
          return respondError(webview, 'nova:admin:users', requestId, 'UNAVAILABLE', 'No active session');
        }
        if (!json || json.success !== true) {
          return respondError(webview, 'nova:admin:users', requestId, 'UNAVAILABLE', json?.message || 'Failed to list sessions');
        }
        return respond(webview, 'nova:admin:users', requestId, { success: true, sessions: json.data });
      }
      // action === 'revoke'
      const sessionId = payload?.sessionId;
      if (!sessionId) {
        return respondError(webview, 'nova:admin:users', requestId, 'INVALID_ARGS', 'sessionId is required for action "revoke"');
      }
      const { status, json } = await g.SandboxNetworkKit.authedJsonFetch(`/api/security/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE', app });
      if (status === 403) {
        return respondError(webview, 'nova:admin:users', requestId, 'PERMISSION_DENIED', 'Not permitted to revoke this session');
      }
      if (status === 404) {
        return respondError(webview, 'nova:admin:users', requestId, 'NOT_FOUND', 'Session not found');
      }
      if (!json || json.success !== true) {
        return respondError(webview, 'nova:admin:users', requestId, 'UNAVAILABLE', json?.message || 'Failed to revoke session');
      }
      return respond(webview, 'nova:admin:users', requestId, { success: true, revoked: true });
    } catch (e) {
      return respondError(webview, 'nova:admin:users', requestId, 'UNAVAILABLE', e?.message || 'Admin users request failed');
    }
  }

  async function handleAdminApps({ requestId, app, webview }) {
    if (!grantedFor(app, 'admin:apps')) {
      return respondError(webview, 'nova:admin:apps', requestId, 'PERMISSION_DENIED', 'admin:apps permission required');
    }
    // There's no dedicated /api/security route for app management — the
    // real, non-sandboxed app inventory already lives behind system:apps
    // (nova:app:list/install/uninstall). What system:apps:list can't show
    // is what's actually been *granted* at runtime — a manifest can
    // declare permissions it was never given, or the user may have
    // revoked something after install. admin:apps' real, distinguishing
    // scope is that runtime grant state: "an admin-mode app can audit
    // what every installed app can actually do right now," not just what
    // it asked for. If real admin-only mutating operations (force-
    // uninstall another app, disable an app fleet-wide) get built later,
    // they belong here too.
    if (typeof APP_REGISTRY === 'undefined' || !Array.isArray(APP_REGISTRY)) {
      return respondError(webview, 'nova:admin:apps', requestId, 'UNAVAILABLE', 'App registry not available');
    }
    if (!(await isAdminEnabledClient(app))) {
      return respondError(webview, 'nova:admin:apps', requestId, 'PERMISSION_DENIED', 'This machine is not in admin mode — enable it in Settings first');
    }
    const apps = APP_REGISTRY.map(a => {
      const granted = (typeof AppPermissionManager.getAppPermissions === 'function')
        ? AppPermissionManager.getAppPermissions(a.id).map(g => g.permission)
        : [];
      // Built-in apps never declare permissions on their registerApp()
      // config — that's not a gap in this handler, it's a real second
      // source of truth: js/platform/security/app-permissions-bootstrap.js
      // provides legacy developer-tool declarations only. Trusted .novaapp
      // system apps intentionally declare no app-level permissions, while a
      // third-party package's manifest remains the source of its declarations.
      // Report whichever source applies rather than inventing a list for a
      // trusted system package.
      const bootstrapEntry = (typeof window.AppPermissionsMap === 'object' && window.AppPermissionsMap)
        ? window.AppPermissionsMap[a.id]
        : null;
      const declaredPermissions = bootstrapEntry
        ? [...(bootstrapEntry.normal || [])]
        : (a.permissions || []);
      const declaredOptionalPermissions = bootstrapEntry
        ? [...(bootstrapEntry.dangerous || [])]
        : (a.optionalPermissions || []);
      return {
        id: a.id, name: a.name, version: a.version || '1.0.0',
        source: a.source || 'local', builtin: a.source !== 'file',
        declaredPermissions, declaredOptionalPermissions,
        declaredVia: bootstrapEntry ? 'permissions-bootstrap' : 'manifest',
        grantedPermissions: granted,
      };
    });
    return respond(webview, 'nova:admin:apps', requestId, { success: true, apps });
  }

  // admin:apps has no server route to 403 against (unlike the other three,
  // which proxy to /api/security and get a real 403 from there), so it
  // needs its own client-side admin-mode check. Query the explicit machine
  // flag; admin-role sessions can still receive full security settings while
  // the separate local admin mode is disabled.
  // ── Settings-only unrestricted handlers ──────────────────────────────
  // These handlers exist in API_HANDLERS for completeness, but the IPC
  // bridge (handleAPICall) is the only dispatch path and the Settings app
  // reaches these features directly through OS.system.* rather than via
  // IPC — so nothing on a live code path calls them. They're left in place
  // as the canonical implementation so a future IPC surface can reuse them
  // without duplicating logic.

  async function handleSystemPermissionsList({ requestId, webview }) {
    if (typeof AppPermissionManager === 'undefined' || typeof AppRegistry === 'undefined') {
      return respondError(webview, 'nova:system:permissions:list', requestId, 'UNAVAILABLE', 'Permission system not available');
    }
    const apps = (typeof APP_REGISTRY !== 'undefined' && Array.isArray(APP_REGISTRY)) ? APP_REGISTRY : [];
    const result = apps.map(a => ({
      id: a.id,
      name: a.name,
      grants: typeof AppPermissionManager.getAppPermissions === 'function'
        ? AppPermissionManager.getAppPermissions(a.id)
        : [],
    }));
    return respond(webview, 'nova:system:permissions:list', requestId, { success: true, apps: result });
  }

  async function handleSystemPermissionsSet({ payload, requestId, webview }) {
    if (typeof AppPermissionManager === 'undefined') {
      return respondError(webview, 'nova:system:permissions:set', requestId, 'UNAVAILABLE', 'Permission system not available');
    }
    const { appId, permission, granted } = payload || {};
    if (!appId || !permission || typeof granted !== 'boolean') {
      return respondError(webview, 'nova:system:permissions:set', requestId, 'INVALID_ARGS', 'appId, permission, and a boolean granted are required');
    }
    try {
      if (granted) {
        await AppPermissionManager.grantPermission(permission, appId, { source: 'settings' });
      } else {
        await AppPermissionManager.revokePermission(permission, appId);
      }
    } catch (e) {
      return respondError(webview, 'nova:system:permissions:set', requestId, 'INTERNAL_ERROR', e?.message || 'Failed to update permission');
    }
    return respond(webview, 'nova:system:permissions:set', requestId, { success: true, appId, permission, granted });
  }

  async function handleSystemPermissionsReset({ payload, requestId, webview }) {
    if (typeof AppPermissionManager === 'undefined') {
      return respondError(webview, 'nova:system:permissions:reset', requestId, 'UNAVAILABLE', 'Permission system not available');
    }
    const { appId, permission } = payload || {};
    if (!appId) {
      return respondError(webview, 'nova:system:permissions:reset', requestId, 'INVALID_ARGS', 'appId is required');
    }
    try {
      if (permission) {
        await AppPermissionManager.resetPermission(permission, appId);
      } else if (typeof AppPermissionManager.revokeAllPermissions === 'function') {
        await AppPermissionManager.revokeAllPermissions(appId);
      }
    } catch (e) {
      return respondError(webview, 'nova:system:permissions:reset', requestId, 'INTERNAL_ERROR', e?.message || 'Failed to reset permission(s)');
    }
    return respond(webview, 'nova:system:permissions:reset', requestId, { success: true, appId, permission: permission || null });
  }

  // Mirrors settings.js's existing localStorage.length/key()/getItem() loop
  // exactly (see renderPrivacy's backup path) — same data, just moved
  // behind an IPC call instead of a direct host-global read.
  async function handleSystemDataBackup({ requestId, webview }) {
    if (typeof localStorage === 'undefined') {
      return respondError(webview, 'nova:system:data:backup', requestId, 'UNAVAILABLE', 'localStorage not available in this context');
    }
    const localStorageData = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      localStorageData[key] = localStorage.getItem(key);
    }
    const settingsData = (typeof OS !== 'undefined' && OS.settings?._cache) ? { ...OS.settings._cache } : {};
    return respond(webview, 'nova:system:data:backup', requestId, {
      success: true,
      localStorage: localStorageData,
      settings: settingsData,
      capturedAt: new Date().toISOString(),
    });
  }

  // Mirrors settings.js's existing restore path (setItem per key, plus a
  // clear-first option for full reset) — moved behind IPC the same way.
  async function handleSystemDataRestore({ payload, requestId, webview }) {
    if (typeof localStorage === 'undefined') {
      return respondError(webview, 'nova:system:data:restore', requestId, 'UNAVAILABLE', 'localStorage not available in this context');
    }
    const { localStorage: dataToRestore, settings: settingsToRestore, clearFirst } = payload || {};
    if (clearFirst) {
      try { localStorage.clear(); } catch (e) { log('warn', 'localStorage.clear() failed during restore:', e); }
    }
    let restoredKeys = 0;
    if (dataToRestore && typeof dataToRestore === 'object') {
      for (const [k, v] of Object.entries(dataToRestore)) {
        try { localStorage.setItem(k, v); restoredKeys++; }
        catch (e) { log('warn', `localStorage.setItem failed for ${k}:`, e); }
      }
    }
    if (settingsToRestore && typeof settingsToRestore === 'object' && typeof OS !== 'undefined' && OS.settings) {
      for (const [k, v] of Object.entries(settingsToRestore)) {
        try {
          // set() routes through the registry-backed shim (persist + change
          // fan-out); direct cache writes would bypass persistence.
          if (typeof OS.settings.set === 'function') OS.settings.set(k, v);
          else if (OS.settings._cache) OS.settings._cache[k] = v;
        } catch (e) { log('warn', `OS.settings restore failed for ${k}:`, e); }
      }
    }
    return respond(webview, 'nova:system:data:restore', requestId, { success: true, restoredKeys, cleared: !!clearFirst });
  }

  async function handleSystemDialog({ payload, requestId, webview }) {
    try {
      const dialogService = (typeof window.ModalService?.show === 'function')
        ? window.ModalService.show.bind(window.ModalService)
        : (typeof window.showModal === 'function' ? window.showModal : null);
      if (!dialogService) {
        return respondError(webview, 'nova:system:dialog', requestId, 'UNAVAILABLE', 'System dialog service not available');
      }
      const buttons = Array.isArray(payload?.buttons) && payload.buttons.length
        ? payload.buttons.map(b => ({
            label: String(b?.label || 'OK'),
            value: b?.value,
            primary: !!b?.primary,
            danger: !!b?.danger
          }))
        : [{ label: 'OK', value: true, primary: true }];
      // Runs in the host page: the overlay is outside the Settings webview.
      const value = await dialogService(
        String(payload?.title || 'Settings'),
        String(payload?.message || ''),
        buttons,
        payload?.inputType || null,
      );
      return respond(webview, 'nova:system:dialog', requestId, { success: true, value });
    } catch (e) {
      return respondError(webview, 'nova:system:dialog', requestId, 'DIALOG_ERROR', e?.message || 'Dialog failed');
    }
  }

  async function handleSystemDeveloperModeConfirm({ requestId, webview }) {
    try {
      const dialogService = (typeof window.ModalService?.show === 'function')
        ? window.ModalService.show.bind(window.ModalService)
        : (typeof window.showModal === 'function' ? window.showModal : null);
      if (!dialogService) {
        return respondError(webview, 'nova:system:developer-mode:confirm', requestId, 'UNAVAILABLE', 'System dialog service not available');
      }

      // Match the original Settings warning verbatim, but construct it in the
      // host dialog portal so it can never be trapped inside the Settings guest.
      const body = document.createElement('div');
      body.style.cssText = 'font-size:14px;color:var(--text-secondary,#aaa);line-height:1.55;';
      const header = document.createElement('div');
      header.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:16px;';
      const warningIcon = document.createElement('span');
      warningIcon.textContent = '\u26A0\uFE0F';
      warningIcon.style.cssText = 'font-size:22px;line-height:1;';
      const warningTitle = document.createElement('div');
      warningTitle.textContent = t('settings.system.devWarningTitle') || 'Developer Mode — Security Warning';
      warningTitle.style.cssText = 'font-size:17px;font-weight:700;color:var(--text-danger,#f85149);letter-spacing:0.2px;';
      header.append(warningIcon, warningTitle);
      body.appendChild(header);
      const warningText = document.createElement('div');
      warningText.style.cssText = 'white-space:pre-line;max-height:340px;overflow-y:auto;padding-right:4px;';
      body.appendChild(warningText);
      warningText.textContent = t('settings.system.devWarningBody')
        || 'WARNING: Developer Mode enables development and diagnostic tools that can expose or change sensitive system state.\n\nDeveloper Mode does not by itself disable the app sandbox or grant every app unrestricted filesystem, network, or system access. Tools and actions remain subject to their own permission checks. Use these capabilities only on a device you trust.\n\nDeveloper Mode also makes it possible to enable Root Access in Settings. Root Access is a separate device-wide switch, and each app still needs its own explicit grant. A root-approved app runs directly inside the OS page without a sandbox and can read or change system data and UI. Only grant it to apps you fully trust.\n\nDeveloper Mode is intended for development, debugging, and system maintenance. Enable it only when needed, and leave it disabled during normal use.';

      const value = await dialogService(
        '',
        body,
        [
          { label: t('common.cancel') || 'Cancel', value: null },
          { label: t('settings.system.turnOnAnyway') || 'Turn On Anyway', danger: true, primary: true, value: 'confirm' }
        ],
        null,
        '',
        { variant: 'developer-warning' }
      );
      return respond(webview, 'nova:system:developer-mode:confirm', requestId, { success: true, value });
    } catch (e) {
      console.error('[Settings] developer-mode confirmation failed:', e);
      return respondError(webview, 'nova:system:developer-mode:confirm', requestId, 'DIALOG_ERROR', e?.message || 'Developer mode confirmation failed');
    }
  }

  async function handleSystemBootRecovery({ requestId, webview }) {
    try {
      const recovery = window.NovaRecovery;
      if (typeof recovery?.request !== 'function' || recovery.request('manual') !== true) {
        return respondError(webview, 'nova:system:boot-recovery', requestId, 'UNAVAILABLE', 'Could not start the recovery handoff');
      }
      return respond(webview, 'nova:system:boot-recovery', requestId, { success: true });
    } catch (e) {
      return respondError(webview, 'nova:system:boot-recovery', requestId, 'ERROR', e?.message || 'Failed to reboot to recovery');
    }
  }

  async function handleSystemStorageEstimate({ requestId, webview }) {
    try {
      // Settings is a first-party system app, so storage is measured from the
      // host OS rather than the sandbox webview. navigator.storage.estimate()
      // is renderer/partition scoped in NW.js and can be unavailable or report
      // only the guest partition, which is why Settings previously showed an
      // error even though the OS volume was healthy.
      if (typeof require === 'function') {
        try {
          const fs = require('fs');
          const path = require('path');
          const root = path.parse(process.cwd()).root || process.cwd();
          if (typeof fs.statfsSync === 'function') {
            try {
              const st = fs.statfsSync(root);
              const blockSize = Number(st.bsize || st.frsize || 0);
              const blocks = Number(st.blocks || 0);
              const available = Number(st.bavail ?? st.bfree ?? 0);
              if (blockSize > 0 && blocks > 0) {
                const quota = blocks * blockSize;
                const usage = Math.max(0, (blocks - available) * blockSize);
                return respond(webview, 'nova:system:storage:estimate', requestId, {
                  success: true,
                  usage,
                  quota,
                  source: 'host-filesystem',
                });
              }
            } catch (statfsErr) {
              console.warn('[Settings] statfs storage estimate failed:', statfsErr);
            }
          }

          // Windows builds of Node/NW.js may not expose statfs. Use the native
          // Win32 logical-disk provider through PowerShell as a host-only
          // fallback. This reads the same volume that contains the OS runtime.
          if (process.platform === 'win32') {
            const cp = require('child_process');
            const drive = String(root).replace(/\\+$/, '');
            const ps = [
              '$d = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID=\'' + drive.replace(/'/g, "''") + '\'";',
              'if ($null -eq $d) { throw "Drive not found" };',
              '[Console]::WriteLine((@{Size=[Int64]$d.Size; FreeSpace=[Int64]$d.FreeSpace} | ConvertTo-Json -Compress))'
            ].join(' ');
            const out = cp.execFileSync('powershell.exe', [
              '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps
            ], { encoding: 'utf8', windowsHide: true, timeout: 4000 });
            const parsed = JSON.parse(String(out).trim());
            const quota = Number(parsed?.Size || 0);
            const free = Number(parsed?.FreeSpace || 0);
            if (quota > 0 && free >= 0 && free <= quota) {
              return respond(webview, 'nova:system:storage:estimate', requestId, {
                success: true,
                usage: quota - free,
                quota,
                source: 'host-windows-volume',
              });
            }
          }
        } catch (hostErr) {
          console.warn('[Settings] host storage estimate fallback failed:', hostErr);
        }
      }

      // Last fallback: if NW.js exposes a useful renderer estimate, return it.
      if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        const usage = Number.isFinite(est?.usage) ? est.usage : 0;
        const quota = Number.isFinite(est?.quota) ? est.quota : 0;
        if (quota > 0 || usage > 0) {
          return respond(webview, 'nova:system:storage:estimate', requestId, {
            success: true, usage, quota, usageDetails: est?.usageDetails || null, source: 'webview-fallback'
          });
        }
      }

      return respondError(webview, 'nova:system:storage:estimate', requestId, 'UNAVAILABLE', 'Storage information is unavailable on this device');
    } catch (e) {
      console.error('[Settings] storage estimate failed:', e);
      return respondError(webview, 'nova:system:storage:estimate', requestId, 'ERROR', e?.message || 'Failed to retrieve storage information');
    }
  }

  async function deleteHostIndexedDBs(names) {
    const results = [];
    for (const name of names) {
      const result = await new Promise(resolve => {
        try {
          const req = indexedDB.deleteDatabase(name);
          req.onsuccess = () => resolve({ name, ok: true });
          req.onerror = () => resolve({ name, ok: false, reason: 'error' });
          req.onblocked = () => resolve({ name, ok: false, reason: 'blocked' });
        } catch (e) {
          resolve({ name, ok: false, reason: e?.message || 'error' });
        }
      });
      results.push(result);
    }
    return results;
  }

  async function handleSystemDataClear({ payload, requestId, webview }) {
    try {
      const mode = payload?.mode === 'all' ? 'all' : 'cache';
      const cleared = [];

      if (mode === 'cache') {
        try {
          const cacheNames = await caches.keys();
          if (cacheNames.length) {
            await Promise.all(cacheNames.map(n => caches.delete(n)));
            cleared.push(cacheNames.length + ' SW cache' + (cacheNames.length === 1 ? '' : 's'));
          }
        } catch (e) { console.warn('[Settings] cache clear failed:', e); }
        try {
          const tempKeys = Object.keys(localStorage).filter(k =>
            k.includes('_cache') || k.includes('_temp') ||
            k === 'nova_boot_attempts' || k === 'nova_force_recovery'
          );
          if (tempKeys.length) {
            tempKeys.forEach(k => localStorage.removeItem(k));
            cleared.push(tempKeys.length + ' temp key' + (tempKeys.length === 1 ? '' : 's'));
          }
          // Registry copies of the same transient boot state (HKNS/system/boot/*).
          if (typeof RegistryBootState !== 'undefined') {
            RegistryBootState.clearFlags('attempts', 'forceRecovery', 'timeoutFlag');
          }
        } catch (e) { console.warn('[Settings] temp key clear failed:', e); }
        return respond(webview, 'nova:system:data:clear', requestId, { success: true, mode, cleared });
      }

      // Full wipe mirrors the recovery/factory-reset path and, critically,
      // runs in the HOST context so it can reach every app partition.
      // Multi-user machines: the account store is wiped server-side too —
      // an owner-role session must be live for that (the wipe verb is
      // host-only and dialog-gated); the local scope flags reset so the
      // machine returns to first-boot.
      let accountsWiped = false;
      if (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.()) {
        try {
          const manager = (typeof window !== 'undefined' && window.SessionManager) || null;
          if (manager && manager.isAdmin()) {
            const result = await g.SandboxNetworkKit.authedJsonFetch('/api/auth/admin/wipe', { method: 'POST' });
            accountsWiped = !!(result.ok && result.json?.success);
          }
        } catch (e) { console.warn('[Settings] account store wipe failed:', e); }
        try { NovaUserScope.reset(); } catch (e) { console.warn('[Settings] user scope reset failed:', e); }
      }

      try { localStorage.clear(); } catch {}
      try { sessionStorage.clear(); } catch {}
      try { if (typeof OPFS !== 'undefined' && OPFS.clear) await OPFS.clear(); } catch (e) { console.warn('[Settings] OPFS clear failed:', e); }

      const appIds = (typeof OS !== 'undefined' && OS.apps) ? Object.keys(OS.apps) : [];
      try {
        if (g.SandboxLifecycleKit.AppSandbox && g.SandboxLifecycleKit.AppSandbox.clearAppPartitions) {
          await g.SandboxLifecycleKit.AppSandbox.clearAppPartitions(appIds);
        }
      } catch (e) { console.warn('[Settings] app partition wipe failed:', e); }
      try {
        if (g.SandboxLifecycleKit.AppSandbox && g.SandboxLifecycleKit.AppSandbox.clearAllStorage) {
          await g.SandboxLifecycleKit.AppSandbox.clearAllStorage();
        }
      } catch (e) { console.warn('[Settings] app storage wipe failed:', e); }
      // The ledger is localStorage-backed and localStorage.clear() above
      // already dropped its persisted copy — reset the in-memory state too
      // so a snapshot taken before the reload can't resurrect stale rows.
      try { g.SandboxStorageKit.StorageLedger.resetAll(); } catch (e) { console.warn('[Settings] storage ledger reset failed:', e); }
      const dbResults = await deleteHostIndexedDBs(['NovaByte_FS', 'novabyte_opfs_fallback', 'NovaByte_AppStorage']);
      const blocked = dbResults.filter(r => !r.ok);

      cleared.push('host settings', 'files', 'application data');
      if (accountsWiped) cleared.push('account store');
      if (blocked.length) cleared.push(blocked.length + ' database(s) could not be deleted because they were blocked');

      setTimeout(() => {
        try { location.reload(); } catch {}
      }, 350);
      return respond(webview, 'nova:system:data:clear', requestId, { success: true, mode, cleared });
    } catch (e) {
      return respondError(webview, 'nova:system:data:clear', requestId, 'WIPE_ERROR', e?.message || 'Failed to clear data');
    }
  }

  function systemDefaultAppsState() {
    if (typeof DefaultApps === 'undefined' || !DefaultApps?.CATEGORIES) return null;
    const categories = Object.entries(DefaultApps.CATEGORIES).map(([id, c]) => {
      const apps = DefaultApps.getAppsForCategory(id);
      const currentId = DefaultApps.getDefault(id) || null;
      const chosen = apps.find(a => a.id === currentId) || apps[0] || null;
      return { id, name: c.name, currentId: chosen?.id || null, currentName: chosen?.name || null, apps };
    });
    return { categories };
  }

  async function handleSystemDefaultAppsGet({ requestId, webview }) {
    const state = systemDefaultAppsState();
    if (!state) return respondError(webview, 'nova:system:default-apps:get', requestId, 'UNAVAILABLE', 'Default apps service not available');
    return respond(webview, 'nova:system:default-apps:get', requestId, { success: true, ...state });
  }

  async function handleSystemDefaultAppsChoose({ payload, requestId, webview }) {
    try {
      if (typeof DefaultApps === 'undefined' || !DefaultApps?.CATEGORIES) {
        return respondError(webview, 'nova:system:default-apps:choose', requestId, 'UNAVAILABLE', 'Default apps service not available');
      }
      const categoryId = String(payload?.categoryId || '');
      const category = DefaultApps.CATEGORIES[categoryId];
      if (!category) {
        return respondError(webview, 'nova:system:default-apps:choose', requestId, 'INVALID_ARGS', 'Unknown default-app category');
      }
      const apps = DefaultApps.getAppsForCategory(categoryId) || [];
      const currentId = DefaultApps.getDefault(categoryId) || apps[0]?.id || null;

      const body = document.createElement('div');
      body.style.cssText = 'display:flex;flex-direction:column;gap:4px;max-height:60vh;overflow:auto;padding:2px;';

      for (const app of apps) {
        const row = document.createElement('div');
        row.setAttribute('data-modal-value', String(app.id));
        row.setAttribute('data-modal-selected', app.id === currentId ? 'true' : 'false');
        row.dataset.modalSelectedStyle = 'radio';
        row.setAttribute('role', 'radio');
        row.setAttribute('aria-checked', app.id === currentId ? 'true' : 'false');
        row.tabIndex = 0;
        row.style.cssText = 'display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:9px;cursor:pointer;user-select:none;border:1px solid ' + (app.id === currentId ? 'var(--accent)' : 'transparent') + ';background:' + (app.id === currentId ? 'var(--accent-muted)' : 'transparent') + ';';

        const icon = document.createElement('div');
        icon.style.cssText = 'width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;background:var(--accent-muted);color:var(--accent);font-size:14px;font-weight:700;';
        if (typeof app.icon === 'string' && app.icon.startsWith('data:image/')) {
          const img = document.createElement('img');
          img.src = app.icon;
          img.width = 18; img.height = 18;
          img.alt = '';
          img.draggable = false;
          icon.appendChild(img);
        } else if (typeof app.icon === 'string' && typeof svgIcon === 'function' && /^[a-z][a-z0-9-]*$/.test(app.icon)) {
          // Built-in apps normally publish an icon key (e.g. "mail",
          // "calendar", "settings"), not a data URI. The old chooser treated
          // short keys as literal text, which produced a "mail" word inside
          // the icon box instead of the actual application icon.
          icon.innerHTML = svgIcon(app.icon, 18);
        } else if (typeof app.icon === 'string' && app.icon.length <= 4) {
          icon.textContent = app.icon;
        } else {
          icon.textContent = String(app.name || '?').charAt(0).toUpperCase();
        }

        const label = document.createElement('div');
        label.textContent = String(app.name || app.id);
        label.style.cssText = 'flex:1;font-size:13px;color:var(--text-primary);';

        const radio = document.createElement('div');
        radio.style.cssText = 'width:16px;height:16px;border-radius:50%;border:2px solid ' + (app.id === currentId ? 'var(--accent)' : 'var(--border)') + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;';
        const dot = document.createElement('div');
        dot.setAttribute('data-modal-radio-dot', '');
        dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:var(--accent);opacity:' + (app.id === currentId ? '1' : '0') + ';';
        radio.appendChild(dot);
        row.append(icon, label, radio);

        const syncVisual = () => {
          const selected = row.getAttribute('data-modal-selected') === 'true';
          row.style.borderColor = selected ? 'var(--accent)' : 'transparent';
          row.style.background = selected ? 'var(--accent-muted)' : 'transparent';
          radio.style.borderColor = selected ? 'var(--accent)' : 'var(--border)';
          dot.style.opacity = selected ? '1' : '0';
        };
        row.addEventListener('click', syncVisual);
        row.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            row.click();
          }
        });
        body.appendChild(row);
      }

      if (!apps.length) {
        const empty = document.createElement('div');
        empty.textContent = t('shell.defaultApps.empty') || 'No installed apps support this category yet.';
        empty.style.cssText = 'padding:16px;text-align:center;color:var(--text-muted);font-size:12.5px;';
        body.appendChild(empty);
      }

      const dialogService = (typeof window.ModalService?.show === 'function')
        ? window.ModalService.show.bind(window.ModalService)
        : (typeof window.showModal === 'function' ? window.showModal : null);
      if (!dialogService) {
        return respondError(webview, 'nova:system:default-apps:choose', requestId, 'UNAVAILABLE', 'System dialog service not available');
      }
      const selected = await dialogService(
        t('shell.defaultApps.title', { category: String(category.name || 'App') })
          || ('Default ' + String(category.name || 'App')),
        body,
        [
          { label: t('common.cancel') || 'Cancel', value: null },
          { label: t('common.select') || 'Select', value: '__MODAL_SUBMIT_SELECTION__', primary: true }
        ]
      );
      return respond(webview, 'nova:system:default-apps:choose', requestId, { success: !!selected, appId: selected || null });
    } catch (e) {
      return respondError(webview, 'nova:system:default-apps:choose', requestId, 'DIALOG_ERROR', e?.message || 'Default app chooser failed');
    }
  }

  async function handleSystemDefaultAppsSet({ payload, requestId, webview }) {
    try {
      const categoryId = typeof payload?.categoryId === 'string' ? payload.categoryId : '';
      const appId = payload?.appId === null || payload?.appId === '' ? null : payload?.appId;
      if (typeof DefaultApps === 'undefined' || !DefaultApps.setDefault) {
        return respondError(webview, 'nova:system:default-apps:set', requestId, 'UNAVAILABLE', 'Default apps service not available');
      }
      if (appId !== null && typeof appId !== 'string') {
        return respondError(webview, 'nova:system:default-apps:set', requestId, 'INVALID_ARGS', 'App id must be a string or null');
      }
      if (!DefaultApps.setDefault(categoryId, appId)) {
        return respondError(webview, 'nova:system:default-apps:set', requestId, 'INVALID_ARGS', 'App is unavailable or does not support this category');
      }
      const apps = DefaultApps.getAppsForCategory(categoryId);
      const chosen = apps.find(a => a.id === DefaultApps.getDefault(categoryId)) || apps[0] || null;
      return respond(webview, 'nova:system:default-apps:set', requestId, { success: true, categoryId, appId: DefaultApps.getDefault(categoryId), currentName: chosen?.name || null });
    } catch (e) {
      return respondError(webview, 'nova:system:default-apps:set', requestId, 'ERROR', e?.message || 'Failed to update default app');
    }
  }

  function getAdminStateService() {
    const loaders = [];
    if (typeof require === 'function') loaders.push(require);
    if (typeof window !== 'undefined' && window.nw && typeof window.nw.require === 'function') {
      loaders.push(window.nw.require.bind(window.nw));
    }
    if (!loaders.length) throw new Error('Node host module loader unavailable');

    let pathModule = null;
    for (const load of loaders) {
      try { pathModule = load('path'); break; } catch (_) {}
    }
    if (!pathModule) throw new Error('Node path module unavailable');

    const root = (typeof process !== 'undefined' && typeof process.cwd === 'function')
      ? process.cwd() : null;
    const absolute = root
      ? pathModule.resolve(root, 'server/security/admin-state.js')
      : 'server/security/admin-state.js';

    let lastError = null;
    for (const load of loaders) {
      try { return load(absolute); } catch (e) { lastError = e; }
    }
    throw new Error(lastError?.message || 'Unable to load admin state service');
  }

  async function handleSystemAdminModeGet({ requestId, webview }) {
    try {
      const adminState = await getAdminStateService();
      return respond(webview, 'nova:system:admin-mode:get', requestId, { success: true, adminEnabled: !!adminState.isAdminEnabled() });
    } catch (e) {
      console.error('[Settings] admin-mode:get failed:', e);
      return respondError(webview, 'nova:system:admin-mode:get', requestId, 'ERROR', e?.message || 'Failed to read admin mode');
    }
  }

  async function handleSystemAdminModeSet({ payload, requestId, webview }) {
    try {
      const adminState = await getAdminStateService();
      const enabled = !!payload?.enabled;
      const state = adminState.setAdminEnabled(enabled);
      return respond(webview, 'nova:system:admin-mode:set', requestId, { success: true, adminEnabled: !!state.adminEnabled });
    } catch (e) {
      console.error('[Settings] admin-mode:set failed:', e);
      return respondError(webview, 'nova:system:admin-mode:set', requestId, 'ERROR', e?.message || 'Failed to set admin mode');
    }
  }

  async function handleSystemPreferencesGet({ payload, requestId, webview }) {
    if (typeof OS === 'undefined' || !OS.settings || typeof OS.settings.get !== 'function') {
      return respondError(webview, 'nova:system:preferences:get', requestId, 'UNAVAILABLE', 'OS.settings not available');
    }
    const key = payload?.key;
    if (key) {
      return respond(webview, 'nova:system:preferences:get', requestId, { success: true, key, value: OS.settings.get(key) });
    }
    return respond(webview, 'nova:system:preferences:get', requestId, { success: true, all: { ...(OS.settings._cache || {}) } });
  }

  async function handleSystemPreferencesSet({ payload, requestId, webview }) {
    if (typeof OS === 'undefined' || !OS.settings || typeof OS.settings.set !== 'function') {
      return respondError(webview, 'nova:system:preferences:set', requestId, 'UNAVAILABLE', 'OS.settings not available');
    }
    const { key, value } = payload || {};
    if (!key) {
      return respondError(webview, 'nova:system:preferences:set', requestId, 'INVALID_ARGS', 'key is required');
    }
    if (key === 'devMode' || key === 'rootAccessEnabled') {
      return respondError(webview, 'nova:system:preferences:set', requestId, 'PERMISSION_DENIED', `Settings key '${key}' can only be changed from the OS Settings app`);
    }
    OS.settings.set(key, value);
    // Settings runs sandboxed (no window.parent/host reference — see
    // app-sandbox.js's <webview> guest notes), so its own "window.DebugOverlay
    // && enable()/disable()" call is always a no-op: that global simply isn't
    // reachable from inside the guest. Drive the overlay from here instead,
    // where we're already running in the host context that owns it.
    if (key === 'devMode' && typeof window !== 'undefined' && window.DebugOverlay) {
      value ? window.DebugOverlay.enable() : window.DebugOverlay.disable();
    }
    return respond(webview, 'nova:system:preferences:set', requestId, { success: true, key, value });
  }

  async function isAdminEnabledClient(app) {
    try {
      const { json } = await g.SandboxNetworkKit.authedJsonFetch('/api/security/admin-mode', { app });
      return json?.success === true && json.adminEnabled === true;
    } catch {
      return false;
    }
  }

  function mailNotConnectedError(webview, channel, requestId) {
    return respondError(webview, channel, requestId, 'UNAVAILABLE', 'No email account connected — open the Email app and connect an account first');
  }

  // mail:session — connection/session lifecycle for the bundled Email app.
  // This keeps credential-bearing operations on the host side and out of the
  // guest renderer. Connecting/disconnecting is still permission-gated via
  // mail:write; only the destination server, protocol and credentials supplied
  // by the user are forwarded to the existing Email controller.
  async function handleMailSession({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'mail:write')) {
      return respondError(webview, 'nova:mail:session', requestId, 'PERMISSION_DENIED', 'mail:write permission required');
    }
    const action = payload?.action;
    try {
      if (action === 'connect') {
        const q = payload?.account || {};
        if (!q.type || !q.host || !q.user || !q.pass) {
          return respondError(webview, 'nova:mail:session', requestId, 'INVALID_ARGS', 'type, host, user and pass are required');
        }
        const ssl = q.ssl === undefined ? true : !!q.ssl;
        if (!ssl) {
          return respondError(webview, 'nova:mail:session', requestId, 'INVALID_ARGS', 'Plaintext connections are not supported');
        }
        const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/email/connect', {
          method: 'POST',
          app,
          body: {
            type: String(q.type).toLowerCase(),
            host: String(q.host),
            port: q.port,
            ssl: true,
            user: String(q.user),
            pass: String(q.pass),
          },
        });
        if (!json || json.error) {
          return respondError(webview, 'nova:mail:session', requestId, 'UNAVAILABLE', json?.error || `Connect failed (${status})`);
        }
        return respond(webview, 'nova:mail:session', requestId, { success: true, action, data: json });
      }
      if (action === 'disconnect') {
        const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/email/disconnect', { method: 'POST', body: {}, app });
        if (!json || json.error) {
          return respondError(webview, 'nova:mail:session', requestId, 'UNAVAILABLE', json?.error || `Disconnect failed (${status})`);
        }
        return respond(webview, 'nova:mail:session', requestId, { success: true, action, data: json });
      }
      if (action === 'restore') {
        const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/email/restore', { app });
        if (!json || json.error) {
          return respondError(webview, 'nova:mail:session', requestId, 'UNAVAILABLE', json?.error || `Restore failed (${status})`);
        }
        return respond(webview, 'nova:mail:session', requestId, { success: true, action, data: json });
      }
      return respondError(webview, 'nova:mail:session', requestId, 'INVALID_ARGS', 'Unknown session action');
    } catch (e) {
      return respondError(webview, 'nova:mail:session', requestId, 'UNAVAILABLE', e?.message || 'Mail session request failed');
    }
  }

  // mail:read — folders, message lists, single messages, search. All GET,
  // no mutation of mailbox state.
  async function handleMailRead({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'mail:read')) {
      return respondError(webview, 'nova:mail:read', requestId, 'PERMISSION_DENIED', 'mail:read permission required');
    }
    const q = payload ?? {};
    const action = q.action === 'folders' ? 'folders'
      : q.action === 'message' ? 'message'
      : q.action === 'search' ? 'search'
      : q.action === 'account' ? 'account'
      : 'messages';
    try {
      let url;
      if (action === 'account') {
        url = '/api/email/restore';
      } else if (action === 'folders') {
        url = '/api/email/folders';
      } else if (action === 'message') {
        if (!q.uid) return respondError(webview, 'nova:mail:read', requestId, 'INVALID_ARGS', 'uid is required for action "message"');
        const p = new URLSearchParams();
        p.set('uid', String(q.uid));
        if (q.folder) p.set('folder', String(q.folder));
        url = `/api/email/message?${p.toString()}`;
      } else if (action === 'search') {
        if (!q.query) return respondError(webview, 'nova:mail:read', requestId, 'INVALID_ARGS', 'query is required for action "search"');
        const p = new URLSearchParams();
        p.set('q', String(q.query));
        if (q.folder) p.set('folder', String(q.folder));
        url = `/api/email/search?${p.toString()}`;
      } else {
        const p = new URLSearchParams();
        if (q.folder) p.set('folder', String(q.folder));
        if (q.page) p.set('page', String(q.page));
        if (q.limit) p.set('limit', String(q.limit));
        url = `/api/email/messages?${p.toString()}`;
      }
      const { status, json } = await g.SandboxNetworkKit.authedJsonFetch(url, { app });
      if (status === 401) return mailNotConnectedError(webview, 'nova:mail:read', requestId);
      if (!json || json.error) {
        return respondError(webview, 'nova:mail:read', requestId, 'UNAVAILABLE', json?.error || 'Mail read request failed');
      }
      return respond(webview, 'nova:mail:read', requestId, { success: true, action, data: json });
    } catch (e) {
      return respondError(webview, 'nova:mail:read', requestId, 'UNAVAILABLE', e?.message || 'Mail read request failed');
    }
  }

  // mail:write — batch mutations that aren't deletion (mark-read, move)
  // plus HTML preview rendering. Deliberately excludes batch delete,
  // which is mail:delete's job even though both go through /api/email/batch.
  async function handleMailWrite({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'mail:write')) {
      return respondError(webview, 'nova:mail:write', requestId, 'PERMISSION_DENIED', 'mail:write permission required');
    }
    const q = payload ?? {};
    const action = q.action === 'preview' ? 'preview' : 'batch';
    try {
      if (action === 'preview') {
        if (typeof q.html !== 'string') return respondError(webview, 'nova:mail:write', requestId, 'INVALID_ARGS', 'html string is required for action "preview"');
        const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/email/preview', { method: 'POST', body: { html: q.html }, app });
        if (status === 401) return mailNotConnectedError(webview, 'nova:mail:write', requestId);
        if (!json || json.error) {
          return respondError(webview, 'nova:mail:write', requestId, 'UNAVAILABLE', json?.error || 'Preview request failed');
        }
        return respond(webview, 'nova:mail:write', requestId, { success: true, action, token: json.token });
      }
      // action === 'batch', op must be 'read' or 'move' — 'delete' isn't
      // allowed through this handler, that's mail:delete's surface.
      const op = q.op === 'move' ? 'move' : 'read';
      const uids = Array.isArray(q.uids) ? q.uids : [];
      if (!uids.length) return respondError(webview, 'nova:mail:write', requestId, 'INVALID_ARGS', 'uids array is required');
      if (op === 'move' && !q.dest) return respondError(webview, 'nova:mail:write', requestId, 'INVALID_ARGS', 'dest is required for op "move"');
      const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/email/batch', {
        method: 'POST',
        app,
        body: { op, uids, folder: q.folder || 'INBOX', dest: q.dest },
      });
      if (status === 401) return mailNotConnectedError(webview, 'nova:mail:write', requestId);
      if (!json || json.error) {
        return respondError(webview, 'nova:mail:write', requestId, 'UNAVAILABLE', json?.error || 'Mail batch request failed');
      }
      return respond(webview, 'nova:mail:write', requestId, { success: true, action, op });
    } catch (e) {
      return respondError(webview, 'nova:mail:write', requestId, 'UNAVAILABLE', e?.message || 'Mail write request failed');
    }
  }

  // mail:send — SMTP send via the connected account's credentials.
  // The server has no way to know the account's real SMTP host/port on its
  // own: /connect only stores the IMAP/POP3/EWS host (e.g. imap.gmail.com),
  // which is frequently a *different* host than SMTP (smtp.gmail.com) —
  // silently reusing the IMAP host caused real send failures (TLS cert
  // mismatch) before this was required explicitly. The Email app's own UI
  // has a dedicated SMTP Host/Port field for exactly this reason; a
  // sandboxed app calling mail:send needs to supply the same thing rather
  // than have this handler guess at it.
  async function handleMailSend({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'mail:send')) {
      return respondError(webview, 'nova:mail:send', requestId, 'PERMISSION_DENIED', 'mail:send permission required');
    }
    const q = payload ?? {};
    if (!q.to) return respondError(webview, 'nova:mail:send', requestId, 'INVALID_ARGS', 'to is required');
    if (!q.smtpHost) return respondError(webview, 'nova:mail:send', requestId, 'INVALID_ARGS', 'smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)');
    try {
      const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/email/send', {
        method: 'POST',
        app,
        body: { to: q.to, cc: q.cc, bcc: q.bcc, subject: q.subject, text: q.text, html: q.html, host: q.smtpHost, port: q.smtpPort },
      });
      if (status === 401) return mailNotConnectedError(webview, 'nova:mail:send', requestId);
      if (!json || json.error) {
        return respondError(webview, 'nova:mail:send', requestId, 'UNAVAILABLE', json?.error || 'Send failed');
      }
      return respond(webview, 'nova:mail:send', requestId, { success: true, messageId: json.messageId });
    } catch (e) {
      return respondError(webview, 'nova:mail:send', requestId, 'UNAVAILABLE', e?.message || 'Send request failed');
    }
  }

  // mail:delete — batch delete only.
  async function handleMailDelete({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'mail:delete')) {
      return respondError(webview, 'nova:mail:delete', requestId, 'PERMISSION_DENIED', 'mail:delete permission required');
    }
    const q = payload ?? {};
    const uids = Array.isArray(q.uids) ? q.uids : [];
    if (!uids.length) return respondError(webview, 'nova:mail:delete', requestId, 'INVALID_ARGS', 'uids array is required');
    try {
      const { status, json } = await g.SandboxNetworkKit.authedJsonFetch('/api/email/batch', {
        method: 'POST',
        app,
        body: { op: 'delete', uids, folder: q.folder || 'INBOX' },
      });
      if (status === 401) return mailNotConnectedError(webview, 'nova:mail:delete', requestId);
      if (!json || json.error) {
        return respondError(webview, 'nova:mail:delete', requestId, 'UNAVAILABLE', json?.error || 'Mail delete request failed');
      }
      return respond(webview, 'nova:mail:delete', requestId, { success: true, deleted: uids.length });
    } catch (e) {
      return respondError(webview, 'nova:mail:delete', requestId, 'UNAVAILABLE', e?.message || 'Mail delete request failed');
    }
  }

  // App list / install / uninstall
  //
  // These, together with launch (above) and info, are what 'system:apps'
  // actually gates. list/uninstall are straightforward reads/writes on
  // AppRegistry. install is the interesting one: the App Manager package's real
  // install flow (processFile in js/apps/appmanager/app.js) can require up to
  // three human confirmation dialogs — untrusted signer, tampered
  // contents, or "already installed, replace?" — none of which a
  // sandboxed app calling this over IPC can click through. Rather than
  // silently bypassing a security gate a human would otherwise have to
  // consciously approve, this handler fails closed: it only succeeds for
  // a package that is fully signed, trust-store-verified, and unmodified,
  // with no existing install of the same app id already present. Anything
  // that would need a dialog is rejected with a message telling the
  // caller to have the user install manually via App Manager instead.

  function resolveSandboxAppIcon(icon) {
    if (typeof icon !== 'string' || !icon) return null;
    if (/^data:image\/(?:png|jpe?g|gif|webp|svg\+xml|x-icon);/i.test(icon)) {
      return icon.length <= 700_000 ? icon : null;
    }
    if (/^\/assets\/[a-zA-Z0-9._/-]+$/.test(icon) && !icon.split('/').includes('..')) {
      return icon;
    }
    if (!/^[a-z][a-z0-9-]*$/.test(icon) || typeof svgIcon !== 'function') return null;

    const markup = svgIcon(icon, 64);
    const svg = markup.match(/<svg\b[\s\S]*?<\/svg>/i)?.[0];
    if (svg) {
      const withNamespace = svg.replace(/^<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withNamespace)}`;
    }

    const assetPath = markup.match(/<img\b[^>]*\bsrc="(\/assets\/[a-zA-Z0-9._/-]+)"/i)?.[1];
    return assetPath && !assetPath.split('/').includes('..') ? assetPath : null;
  }

  async function handleAppList({ requestId, app, webview }) {
    if (!grantedFor(app, 'system:apps')) {
      return respondError(webview, 'nova:app:list', requestId, 'PERMISSION_DENIED', 'system:apps permission required');
    }
    // AppRegistry.installedApps is NOT what built-in apps register into —
    // built-in apps call the global registerApp() in js/apps/registry/service.js, which writes
    // to OS.apps + the module-level APP_REGISTRY array. AppRegistry's own
    // store only ever gets entries from its initialize() localStorage
    // restore, so it's effectively empty for the running OS's actual app
    // set. APP_REGISTRY is the real, live list everything else (launchpad,
    // taskbar, App Manager) reads from.
    if (typeof APP_REGISTRY === 'undefined' || !Array.isArray(APP_REGISTRY)) {
      return respondError(webview, 'nova:app:list', requestId, 'UNAVAILABLE', 'App registry not available');
    }
    const apps = APP_REGISTRY.map(a => ({
      id: a.id,
      name: a.name,
      version: a.version || '1.0.0',
      icon: a.icon || null,
      iconUrl: resolveSandboxAppIcon(a.icon),
      description: a.description || '',
      categories: a.categories || [],
      verified: !!a.verified,
      // Authoritative classification only. Echoing manifest.system here
      // (a.system === true || a.manifest?.system === true) let any catalog
      // package whose manifest merely DECLARES "system": true hide the
      // Uninstall button of every store app — the signed manifest flag is
      // an input to AppRegistry.registerApp's isSystemSigned check, never
      // the final verdict, and the record's own `system` is the verdict.
      system: a.system === true,
      signer: a.signer || null,
      manifest: a.manifest ? { system: a.manifest.system === true } : undefined,
      source: a.source || 'local',
      builtin: a.source !== 'file',
      devOnly: a.devOnly === true,
    }));
    return respond(webview, 'nova:app:list', requestId, { success: true, apps });
  }

  async function handleAppUninstall({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'system:apps')) {
      return respondError(webview, 'nova:app:uninstall', requestId, 'PERMISSION_DENIED', 'system:apps permission required');
    }
    const { appId } = payload ?? {};
    if (!appId) {
      return respondError(webview, 'nova:app:uninstall', requestId, 'INVALID_ARGS', 'appId is required');
    }
    if (appId === app.id) {
      return respondError(webview, 'nova:app:uninstall', requestId, 'INVALID_ARGS', 'An app cannot uninstall itself');
    }
    if (typeof APP_REGISTRY === 'undefined' || !Array.isArray(APP_REGISTRY)) {
      return respondError(webview, 'nova:app:uninstall', requestId, 'UNAVAILABLE', 'App registry not available');
    }
    const target = APP_REGISTRY.find(a => a.id === appId);
    if (!target) {
      return respondError(webview, 'nova:app:uninstall', requestId, 'NOT_FOUND', `No installed app with id ${appId}`);
    }
    // Built-in apps (source !== 'file') were never installed as a
    // .novaapp package — there's no package files, storage partition, or
    // app-data directory to clean up, and the App Manager package's own uninstall
    // UI has no path for removing them either. Refuse rather than
    // half-uninstall something that isn't really an installed package.
    if (target.source !== 'file') {
      return respondError(webview, 'nova:app:uninstall', requestId, 'NOT_UNINSTALLABLE', `"${target.name}" is a built-in system app and cannot be uninstalled`);
    }
    // System-signed .novaapp packages (verified against the dedicated
    // 'NovaByte System' trust-store key, see app-package.js) are equally
    // not user- or app-removable, same reasoning as the built-in check
    // above — PackageStore.removeApp() enforces this too, but checking
    // here first gives a clearer error code/message than letting it fall
    // through to a generic UNAVAILABLE/silent-false from that call.
    if (target.system === true) {
      return respondError(webview, 'nova:app:uninstall', requestId, 'NOT_UNINSTALLABLE', `"${target.name}" is a system app and cannot be uninstalled`);
    }

    try {
      const result = await g.SandboxLifecycleKit.uninstallThroughAppManagement(appId);
      clearNotificationRateLimit(appId);
      clearNotificationUpdateRateLimit(appId);
      clearDefaultAppsRateLimit(appId);
      delete OS.apps[appId];
      const registryIndex = APP_REGISTRY.findIndex(record => record.id === appId);
      if (registryIndex !== -1) APP_REGISTRY.splice(registryIndex, 1);
      if (typeof installedApps !== 'undefined' && Array.isArray(installedApps)) {
        const installedIndex = installedApps.findIndex(record => record.id === appId);
        if (installedIndex !== -1) installedApps.splice(installedIndex, 1);
        if (typeof saveStoredApps === 'function') saveStoredApps(installedApps);
      }
      return respond(webview, 'nova:app:uninstall', requestId, {
        success: true,
        removed: true,
        cleanupErrors: result?.cleanupErrors || [],
      });
    } catch (e) {
      log('error', 'nova:app:uninstall — App Manager cleanup failed for', appId, e);
      return respondError(webview, 'nova:app:uninstall', requestId, 'UNINSTALL_FAILED',
        e?.message || 'The app could not be fully uninstalled');
    }
  }

  async function handleAppInstall({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'system:apps')) {
      return respondError(webview, 'nova:app:install', requestId, 'PERMISSION_DENIED', 'system:apps permission required');
    }
    const { package: pkg } = payload ?? {};
    if (!pkg || typeof pkg !== 'object') {
      return respondError(webview, 'nova:app:install', requestId, 'INVALID_ARGS', 'package (a parsed .novaapp object) is required');
    }
    if (!pkg.manifest?.id || !pkg.manifest?.name || !pkg.manifest?.version) {
      return respondError(webview, 'nova:app:install', requestId, 'INVALID_PACKAGE', 'Missing required manifest fields (id, name, version)');
    }
    if (typeof pkg.manifest.entry !== 'string'
      || typeof pkg.files?.[pkg.manifest.entry] !== 'string') {
      return respondError(webview, 'nova:app:install', requestId, 'INVALID_PACKAGE',
        `Package entry "${pkg.manifest.entry || ''}" is missing from files`);
    }

    // Malware/heuristic scan — same as the manual install path, and
    // equally non-negotiable: no override, no "proceed anyway".
    if (typeof window.Scanner?.scanBase64 !== 'function') {
      return respondError(webview, 'nova:app:install', requestId, 'SCANNER_UNAVAILABLE',
        'Package content scanner is unavailable; installation was refused');
    }
    if (pkg.files && typeof pkg.files === 'object') {
      for (const [relPath, rawB64] of Object.entries(pkg.files)) {
        if (typeof rawB64 !== 'string') {
          return respondError(webview, 'nova:app:install', requestId, 'INVALID_PACKAGE',
            `Package file "${relPath}" is not encoded text`);
        }
        try {
          const verdict = await window.Scanner.scanBase64(relPath, rawB64);
          if (!verdict.safe) {
            return respondError(webview, 'nova:app:install', requestId, 'MALICIOUS_PACKAGE',
              `File "${relPath}" was flagged by scanner rule "${verdict.rule || 'unknown'}" and installation was blocked: ${verdict.reason || 'matched a pattern associated with malicious files'}`);
          }
        } catch (err) {
          // Scanner error is treated as inconclusive, not a pass — the
          // manual path silently continues past scanner errors (best
          // effort, since a human is still there to react to whatever
          // comes next), but this unattended path has no human backstop,
          // so an inconclusive scan blocks install instead.
          return respondError(webview, 'nova:app:install', requestId, 'SCAN_FAILED', `Could not scan "${relPath}": ${err?.message || err}`);
        }
      }
    }

    // Integrity — must be present and must pass. No informational-only
    // path here (the manual flow can warn-and-proceed via a dialog; this
    // one can't warn anyone, so a failed or missing integrity check is a
    // hard stop).
    if (!pkg.integrity || typeof AppPackage === 'undefined' || typeof AppPackage.verifyIntegrity !== 'function') {
      return respondError(webview, 'nova:app:install', requestId, 'UNVERIFIED', 'Package has no integrity record — install manually via App Manager');
    }
    let integrityOk = false;
    try { integrityOk = await AppPackage.verifyIntegrity(pkg); } catch (e) {
      log('warn', 'nova:app:install — integrity verification threw for', pkg.manifest.id, e);
    }
    if (!integrityOk) {
      return respondError(webview, 'nova:app:install', requestId, 'TAMPERED', 'Package contents do not match their recorded integrity hashes — install manually via App Manager to review');
    }

    // Trust — must be signed and the signature must resolve to a trusted
    // entry in the trust store, not revoked. This is the check that
    // rejects unsigned packages by design, same as the manual flow would
    // show "Unverified" for one.
    if (typeof AppPackage === 'undefined' || typeof AppPackage.verifyAgainstTrustStore !== 'function' || typeof TrustStore === 'undefined') {
      return respondError(webview, 'nova:app:install', requestId, 'UNAVAILABLE', 'Trust store not available');
    }
    let trustResult;
    try {
      const revocationCheck = typeof TrustStore.isRevoked === 'function' ? TrustStore.isRevoked : undefined;
      trustResult = await AppPackage.verifyAgainstTrustStore(pkg, TrustStore.list(), revocationCheck);
    } catch (e) {
      log('warn', 'nova:app:install — trust verification threw for', pkg.manifest.id, e);
      trustResult = { trusted: false, signer: null };
    }
    if (!trustResult.trusted) {
      const reason = trustResult.revoked ? 'the signature is on the revocation list' : 'the package is unsigned or not from a trusted publisher';
      return respondError(webview, 'nova:app:install', requestId, 'UNTRUSTED', `Install blocked — ${reason}. Install manually via App Manager to review and confirm.`);
    }
    try {
      await AppPackage.assertBuildCounter(pkg, null, {
        verified: true,
        signerIdentity: trustResult.signerIdentity,
      });
    } catch (error) {
      return respondError(webview, 'nova:app:install', requestId, 'INVALID_PACKAGE', error.message);
    }

    // Already-installed — the manual flow asks "replace?"; this path has
    // no one to ask, so it refuses rather than silently overwriting an
    // existing install (which could be a downgrade, or could clobber user
    // data tied to the old version).
    if (typeof AppRegistry === 'undefined' || typeof AppRegistry.getApp !== 'function' || typeof AppRegistry.registerApp !== 'function') {
      return respondError(webview, 'nova:app:install', requestId, 'UNAVAILABLE', 'App registry not available');
    }
    const existing = AppRegistry.getApp(pkg.manifest.id);
    if (existing) {
      return respondError(webview, 'nova:app:install', requestId, 'ALREADY_INSTALLED', `"${pkg.manifest.name}" (${pkg.manifest.id}) is already installed — install manually via App Manager to replace it`);
    }

    // All gates passed: signed, trusted, unmodified, not a duplicate.
    // Register it the same way the App Manager package's manual path ultimately
    // does — via AppRegistry, not by hand-rolling a second code path.
    try {
      const resolvedLibraries = typeof AppPackage.resolveLibraries === 'function'
        ? await AppPackage.resolveLibraries(pkg, {
          trustStore: TrustStore.list(),
          revocationCheck: typeof TrustStore.isRevoked === 'function' ? TrustStore.isRevoked : undefined,
        })
        : { packages: [], hashes: [] };
      const appData = {
        ...pkg.manifest,
        manifest: pkg.manifest,
        files: pkg.files,
        signature: pkg.signature,
        integrity: pkg.integrity,
        // Preserve the FULL signed envelope. Without novabyte_app /
        // compiled_at / signing, the persisted record can never re-verify
        // against the signature at the next boot (createPayload covers all
        // four members), so refreshInstalledAppTrust flipped every store
        // install to verified:false / trusted:false.
        novabyte_app: pkg.novabyte_app,
        compiled_at: pkg.compiled_at,
        signing: pkg.signing,
        verified: true,
        signer: trustResult.signer,
        signerIdentity: trustResult.signerIdentity,
        source: 'file',
        installedDate: new Date().toISOString(),
      };
      const registered = AppRegistry.registerApp(appData);
      // Persist through the package store exactly like the manual install
      // path — otherwise the app vanished from the registry after reboot and
      // never appeared in App Manager (both read the package store, not
      // APP_REGISTRY).
      const packageStore = window.NovaAppPackageStore;
      if (packageStore && typeof packageStore.installApp === 'function') {
        await packageStore.installApp({
          novabyte_app: pkg.novabyte_app,
          compiled_at: pkg.compiled_at,
          id: registered.id,
          name: registered.name,
          version: registered.version,
          entry: registered.entry,
          icon: registered.icon,
          description: registered.description || '',
          category: registered.category || 'other',
          permissions: registered.permissions || [],
          optionalPermissions: registered.optionalPermissions || [],
          files: pkg.files || {},
          signature: pkg.signature,
          verified: true,
          signer: trustResult.signer,
          signerIdentity: trustResult.signerIdentity,
          ownerId: registered.ownerId,
          legacyDataOwnerId: registered.legacyDataOwnerId,
          legacyPartitionOwnerId: registered.legacyPartitionOwnerId,
          partitionId: registered.partitionId,
          partitionByOwner: registered.partitionByOwner,
          dataSegmentByOwner: registered.dataSegmentByOwner,
          system: registered.system === true,
          source: 'file',
          installedDate: registered.installedDate,
          manifest: pkg.manifest,
          signing: pkg.signing,
          integrity: pkg.integrity,
          libraryPackages: resolvedLibraries.packages,
          libraryHashes: resolvedLibraries.hashes,
        });
      }
      return respond(webview, 'nova:app:install', requestId, {
        success: true,
        id: registered.id,
        name: registered.name,
        version: registered.version,
      });
    } catch (e) {
      return respondError(webview, 'nova:app:install', requestId, 'ERROR', e?.message || 'Unknown error');
    }
  }

  // Events
  //
  // Basic appearance/workspace/device-state events are public; sensitive
  // app inventory and user-data events require system:events.
  // Without an allowlist, an app could subscribe to internal channels like
  // 'settings:changed' (which fires for every settings write, including
  // password/PIN updates from system code) or 'os:volumeChanged' purely for
  // reconnaissance. Limit subscriptions to the public event surface — names
  // the OS explicitly emits for app consumption — and reject anything else
  // rather than forwarding it.
  const ALLOWED_EVENT_NAMES = new Set([
    'system:notification', 'system:volumeChanged', 'system:themeChanged',
    'system:workspaceChanged', 'system:power', 'system:network',
    // Power & lock lifecycle (NBOSP 3.1): benign facts about the machine —
    // the machine slept, woke, or the session locked. No payload beyond the
    // event itself reaches apps, so they join the no-grat-required benign
    // set rather than the sensitive set. Distinct from system:power, which
    // stays a dormant allowlist entry with no active producer. Producers
    // live in os.nova-host-services (ensureSystemEventBridge).
    'system:sleep', 'system:wake', 'system:lock',
    'app:installed', 'app:uninstalled', 'app:launched',
    'mail:new', 'mail:updated',
    'calendar:reminder', 'calendar:updated',
    'contacts:updated',
    // Raw WebSocket push channels (the nova:net:websocket data plane).
    // Without these the raw channels were send-only: connect/send/close
    // answered, but the host's per-socket pushes (nova:net:ws:message etc.)
    // only ever reached wrapper/facade listeners registered per wsId — a
    // raw nova.ipc app had no receive path at all. The host mirrors every
    // socket push onto the OS event bus (see handleNetWebsocket's
    // onmessage/onerror/onclose), so subscribing here completes the raw
    // API. Two things keep this from becoming a wiretap:
    //   1. EVENT_DOMAIN_PERMISSIONS below gates the names on net:websocket
    //      — the same permission opening a socket already needs — rather
    //      than the flat system:events grant.
    //   2. The bus is global, so the emitted payload carries the owning
    //      app's id and handleEventsSubscribe drops deliveries addressed
    //      to another app (WS_PUSH_EVENT_NAMES filter). Subscribers only
    //      ever hear their own sockets.
    'nova:net:ws:message', 'nova:net:ws:error', 'nova:net:ws:close',
    // NovaByte Registry change notifications. The engine (nova-registry.js)
    // emits one event per committed write/delete/import with the value path,
    // type, value, and the writing app's id. Protected permission and per-app
    // policy paths are filtered by the subscriber handler below; other
    // registry readers may hear those changes, with subscriptions gated on
    // registry.read (the same grant reading needs).
    'nova:reg:changed',
  ]);
  // The subscribable WebSocket push names — used by the same-app delivery
  // filter in handleEventsSubscribe. Kept as its own set so adding a future
  // per-event filter can't accidentally forget these.
  const WS_PUSH_EVENT_NAMES = new Set([
    'nova:net:ws:message', 'nova:net:ws:error', 'nova:net:ws:close',
  ]);
  const SENSITIVE_EVENT_NAMES = new Set([
    'system:notification', 'app:installed', 'app:uninstalled', 'app:launched',
    'mail:new', 'mail:updated', 'calendar:reminder', 'calendar:updated', 'contacts:updated',
  ]);

  // Domain-gated events: subscribing requires system:events AND the listed
  // permission, not system:events alone. Events not listed here only need
  // system:events, same as before this split.
  const EVENT_DOMAIN_PERMISSIONS = new Map([
    ['mail:new', 'mail:read'],
    ['mail:updated', 'mail:read'],
    ['calendar:reminder', 'calendar:read'],
    ['calendar:updated', 'calendar:read'],
    ['contacts:updated', 'contacts:read'],
    // WebSocket push events gate on the same permission the raw connect
    // channel requires — an app that can open sockets gains nothing new
    // from hearing them, and an app without the grant can't subscribe.
    ['nova:net:ws:message', 'net:websocket'],
    ['nova:net:ws:error', 'net:websocket'],
    ['nova:net:ws:close', 'net:websocket'],
    // Registry change events gate on the same grant reading the registry
    // needs — watching is reading, exactly like fs:watch vs nova:fs:read.
    ['nova:reg:changed', 'registry.read'],
  ]);

  // Legacy OS-wide default; the live cap is per-app via the ledger budget
  // (ipcPayloadBytes, default 256 KB) — see g.SandboxStorageKit.StorageLedger.DEFAULT_BUDGETS.
  const APP_IPC_LEGACY_MAX_PAYLOAD_BYTES = 64 * 1024;
  const APP_IPC_TIMEOUT_MS = 25_000;
  const APP_IPC_ENDPOINT_PATTERN = /^(?:service|provider):[a-z0-9][a-z0-9._-]{0,127}$/;
  const APP_IPC_ACTION_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,127}$/;

  function getAppIpcManifest(appId) {
    const osManifest = OS?.apps?.[appId]?.manifest?.ipc;
    const registryManifest = typeof AppRegistry !== 'undefined'
      ? AppRegistry?.getApp?.(appId)?.manifest?.ipc
      : null;
    const ipcManifest = osManifest || registryManifest;
    return ipcManifest && typeof ipcManifest === 'object' && !Array.isArray(ipcManifest)
      ? ipcManifest
      : {};
  }

  function declaredIpcValues(appId, key) {
    const values = getAppIpcManifest(appId)[key];
    return Array.isArray(values) ? values.filter(value => typeof value === 'string') : [];
  }

  function normalizeAppIpcPayload(value, appId) {
    try {
      const maxBytes = g.SandboxStorageKit.StorageLedger.getBudget(appId, 'ipcPayloadBytes') || APP_IPC_LEGACY_MAX_PAYLOAD_BYTES;
      const serialized = JSON.stringify(value === undefined ? null : value);
      if (serialized === undefined || new TextEncoder().encode(serialized).byteLength > maxBytes) {
        return { error: `IPC payload exceeds the ${Math.round(maxBytes / 1024)} KB limit` };
      }
      return { value: JSON.parse(serialized) };
    } catch (error) {
      return { error: `IPC payload is not JSON-serializable: ${error?.message || error}` };
    }
  }

  function appIpcRateLimit(appId, type) {
    const key = `${appId}:${type}`;
    const now = Date.now();
    const recent = (appIpcRateLimits.get(key) || []).filter(timestamp => timestamp > now - 60_000);
    if (recent.length >= 20) {
      appIpcRateLimits.set(key, recent);
      return false;
    }
    recent.push(now);
    appIpcRateLimits.set(key, recent);
    return true;
  }

  function activeSandboxId(webview) {
    return webview?.dataset?.sandboxId || null;
  }

  function cancelAppIpcForSandbox(sandboxId) {
    if (!sandboxId) return;
    for (const [callId, pending] of pendingAppIpcCalls) {
      if (pending.sourceSandboxId !== sandboxId && pending.targetSandboxId !== sandboxId) continue;
      pendingAppIpcCalls.delete(callId);
      clearTimeout(pending.timer);
      pending.resolve({ error: 'An app sandbox closed before the IPC request completed' });
    }
  }

  function handleAppIpcRegister({ payload, requestId, app, webview, sandbox }) {
    const endpoint = payload?.endpoint;
    if (!grantedFor(app, 'apps:communicate')) {
      return respondError(webview, 'nova:ipc:register', requestId, 'PERMISSION_DENIED', 'apps:communicate permission required');
    }
    if (typeof endpoint !== 'string' || !APP_IPC_ENDPOINT_PATTERN.test(endpoint)) {
      return respondError(webview, 'nova:ipc:register', requestId, 'INVALID_ARGS', 'endpoint must be a valid service: or provider: name');
    }
    if (!declaredIpcValues(app.id, 'exports').includes(endpoint)) {
      return respondError(webview, 'nova:ipc:register', requestId, 'PERMISSION_DENIED', 'Endpoint is not declared in manifest.ipc.exports');
    }
    const sandboxId = activeSandboxId(webview);
    if (!sandboxId || !sandbox || activeSandboxes.get(sandboxId) !== sandbox || sandbox.appId !== app.id) {
      return respondError(webview, 'nova:ipc:register', requestId, 'UNAVAILABLE', 'App sandbox is not active');
    }
    if (!(sandbox.appIpcEndpoints instanceof Set)) sandbox.appIpcEndpoints = new Set();
    if (sandbox.appIpcEndpoints.has(endpoint)) {
      return respondError(webview, 'nova:ipc:register', requestId, 'ALREADY_REGISTERED', 'Endpoint is already registered');
    }
    sandbox.appIpcEndpoints.add(endpoint);
    return respond(webview, 'nova:ipc:register', requestId, { success: true, endpoint });
  }

  function handleAppIpcUnregister({ payload, requestId, app, webview, sandbox }) {
    // Gated for consistency with the rest of the nova:ipc:* family — an app
    // without apps:communicate never legitimately registered an endpoint, so
    // there is nothing it should be able to tear down over the bridge.
    if (!grantedFor(app, 'apps:communicate')) {
      return respondError(webview, 'nova:ipc:unregister', requestId, 'PERMISSION_DENIED', 'apps:communicate permission required');
    }
    const endpoint = payload?.endpoint;
    if (typeof endpoint === 'string') sandbox?.appIpcEndpoints?.delete(endpoint);
    return respond(webview, 'nova:ipc:unregister', requestId, { success: true, endpoint });
  }

  async function handleAppIpcInvoke({ payload, requestId, app, webview }) {
    const targetAppId = typeof payload?.targetAppId === 'string' ? payload.targetAppId : '';
    const endpoint = payload?.endpoint;
    if (!grantedFor(app, 'apps:communicate')) {
      return respondError(webview, 'nova:ipc:invoke', requestId, 'PERMISSION_DENIED', 'apps:communicate permission required');
    }
    if (!targetAppId || typeof endpoint !== 'string' || !APP_IPC_ENDPOINT_PATTERN.test(endpoint)) {
      return respondError(webview, 'nova:ipc:invoke', requestId, 'INVALID_ARGS', 'targetAppId and a valid endpoint are required');
    }
    if (!appIpcRateLimit(app.id, 'invoke')) {
      return respondError(webview, 'nova:ipc:invoke', requestId, 'RATE_LIMITED', 'Max 20 app IPC calls per minute');
    }
    if (!declaredIpcValues(targetAppId, 'exports').includes(endpoint)) {
      return respondError(webview, 'nova:ipc:invoke', requestId, 'NOT_FOUND', 'Target app does not export this endpoint');
    }
    const targetSandbox = [...activeSandboxes.values()].find(candidate =>
      candidate.appId === targetAppId
      && candidate.appIpcEndpoints instanceof Set
      && candidate.appIpcEndpoints.has(endpoint)
      && candidate.webview
    );
    if (!targetSandbox) {
      return respondError(webview, 'nova:ipc:invoke', requestId, 'UNAVAILABLE', 'Target endpoint is not running');
    }
    if (!grantedForSandbox(targetAppId, targetSandbox.unit, 'apps:communicate')) {
      return respondError(webview, 'nova:ipc:invoke', requestId, 'PERMISSION_DENIED', 'Target app has not enabled apps:communicate');
    }
    const safePayload = normalizeAppIpcPayload(payload.data, app.id);
    if (safePayload.error) {
      return respondError(webview, 'nova:ipc:invoke', requestId, 'INVALID_ARGS', safePayload.error);
    }
    g.SandboxStorageKit.StorageLedger.noteRequest(app.id);

    const callId = generateRequestId();
    const sourceSandboxId = activeSandboxId(webview);
    const outcome = await new Promise(resolve => {
      const timer = setTimeout(() => {
        pendingAppIpcCalls.delete(callId);
        resolve({ error: 'Target app did not respond before the IPC timeout' });
      }, APP_IPC_TIMEOUT_MS);
      pendingAppIpcCalls.set(callId, {
        sourceSandboxId,
        targetSandboxId: targetSandbox.webview.dataset.sandboxId,
        timer,
        resolve,
      });
      respond(targetSandbox.webview, 'nova:ipc:request', callId, {
        endpoint,
        sourceAppId: app.id,
        data: safePayload.value,
      });
    });
    if (outcome.error) {
      return respondError(webview, 'nova:ipc:invoke', requestId, 'REMOTE_ERROR', outcome.error);
    }
    // Respond with the provider's own return value as the result, NOT a
    // { result: … } wrapper around it. The guest-side shim merges msg.result
    // onto the response's top level AND exposes it as response.result, so a
    // wrapper here made apps read response.result.result — one level deeper
    // than the documented `const response = await nova.ipc.call(…);
    // response.result` contract (NOVAAPP.md, Inter-app communication).
    // A primitive or null provider return round-trips as response.result
    // unchanged; an object return additionally spreads its fields onto the
    // top level, same as every other handler.
    return respond(webview, 'nova:ipc:invoke', requestId, outcome.result);
  }

  function handleAppIpcReply({ payload, requestId, app, webview, sandbox }) {
    // Defense in depth: only an app holding apps:communicate may act as an
    // IPC endpoint at all, so it is also the only thing that can complete a
    // pending request. Without this gate a stripped app could still resolve
    // an in-flight call (e.g. granted, then revoked mid-call).
    if (!grantedFor(app, 'apps:communicate')) {
      return respondError(webview, 'nova:ipc:reply', requestId, 'PERMISSION_DENIED', 'apps:communicate permission required');
    }
    const callId = payload?.callId;
    const pending = typeof callId === 'string' ? pendingAppIpcCalls.get(callId) : null;
    const sandboxId = activeSandboxId(webview);
    if (!pending || !sandbox || pending.targetSandboxId !== sandboxId
      || activeSandboxes.get(sandboxId) !== sandbox || sandbox.appId !== app.id) {
      return respondError(webview, 'nova:ipc:reply', requestId, 'NOT_FOUND', 'IPC request is no longer active');
    }
    pendingAppIpcCalls.delete(callId);
    clearTimeout(pending.timer);
    if (typeof payload.error === 'string' && payload.error) {
      pending.resolve({ error: payload.error.slice(0, 500) });
    } else {
      const safeResult = normalizeAppIpcPayload(payload.result, app.id);
      pending.resolve(safeResult.error ? { error: safeResult.error } : { result: safeResult.value });
    }
    return respond(webview, 'nova:ipc:reply', requestId, { success: true });
  }

  function handleAppIpcBroadcastSubscribe({ payload, requestId, app, webview, sandbox }) {
    const action = payload?.action;
    if (!grantedFor(app, 'apps:communicate')) {
      return respondError(webview, 'nova:ipc:broadcast:subscribe', requestId, 'PERMISSION_DENIED', 'apps:communicate permission required');
    }
    if (typeof action !== 'string' || !APP_IPC_ACTION_PATTERN.test(action)
      || !declaredIpcValues(app.id, 'receives').includes(action)) {
      return respondError(webview, 'nova:ipc:broadcast:subscribe', requestId, 'PERMISSION_DENIED', 'Broadcast action must be declared in manifest.ipc.receives');
    }
    const sandboxId = activeSandboxId(webview);
    if (!sandboxId || !sandbox || activeSandboxes.get(sandboxId) !== sandbox || sandbox.appId !== app.id) {
      return respondError(webview, 'nova:ipc:broadcast:subscribe', requestId, 'UNAVAILABLE', 'App sandbox is not active');
    }
    if (!(sandbox.ipcBroadcastActions instanceof Set)) sandbox.ipcBroadcastActions = new Set();
    sandbox.ipcBroadcastActions.add(action);
    return respond(webview, 'nova:ipc:broadcast:subscribe', requestId, { success: true, action });
  }

  function handleAppIpcBroadcastUnsubscribe({ payload, requestId, webview, sandbox }) {
    const action = payload?.action;
    if (typeof action === 'string') sandbox?.ipcBroadcastActions?.delete(action);
    return respond(webview, 'nova:ipc:broadcast:unsubscribe', requestId, { success: true, action });
  }

  function handleAppIpcBroadcast({ payload, requestId, app, webview }) {
    const action = payload?.action;
    if (!grantedFor(app, 'apps:communicate')) {
      return respondError(webview, 'nova:ipc:broadcast', requestId, 'PERMISSION_DENIED', 'apps:communicate permission required');
    }
    if (typeof action !== 'string' || !APP_IPC_ACTION_PATTERN.test(action)) {
      return respondError(webview, 'nova:ipc:broadcast', requestId, 'INVALID_ARGS', 'A valid broadcast action is required');
    }
    if (!appIpcRateLimit(app.id, 'broadcast')) {
      return respondError(webview, 'nova:ipc:broadcast', requestId, 'RATE_LIMITED', 'Max 20 app broadcasts per minute');
    }
    const safePayload = normalizeAppIpcPayload(payload.data, app.id);
    if (safePayload.error) {
      return respondError(webview, 'nova:ipc:broadcast', requestId, 'INVALID_ARGS', safePayload.error);
    }
    let delivered = 0;
    for (const targetSandbox of activeSandboxes.values()) {
      if (!targetSandbox.ipcBroadcastActions?.has(action)
        || !grantedForSandbox(targetSandbox.appId, targetSandbox.unit, 'apps:communicate')) continue;
      respond(targetSandbox.webview, 'nova:ipc:broadcast', generateRequestId(), {
        action,
        sourceAppId: app.id,
        data: safePayload.value,
      });
      delivered++;
    }
    return respond(webview, 'nova:ipc:broadcast', requestId, { delivered });
  }

  async function handleEventsSubscribe({ payload, requestId, app, webview, sandbox }) {
    const { event } = payload ?? {};
    if (SENSITIVE_EVENT_NAMES.has(event) && !grantedFor(app, 'system:events')) {
      return respondError(webview, 'nova:events:subscribe', requestId, 'PERMISSION_DENIED', 'system:events permission required');
    }
    if (!event) {
      return respondError(webview, 'nova:events:subscribe', requestId, 'INVALID_ARGS', 'event name is required');
    }
    if (typeof event !== 'string' || !ALLOWED_EVENT_NAMES.has(event)) {
      return respondError(webview, 'nova:events:subscribe', requestId, 'INVALID_ARGS', `Event '${event}' is not in the subscribable allowlist`);
    }
    const domainPermission = EVENT_DOMAIN_PERMISSIONS.get(event);
    if (domainPermission && !grantedFor(app, domainPermission)) {
      return respondError(webview, 'nova:events:subscribe', requestId, 'PERMISSION_DENIED', `${domainPermission} permission required to subscribe to '${event}'`);
    }
    const sandboxId = webview.dataset.sandboxId;
    const subs = eventSubscriptions.get(sandboxId);
    if (subs && subs.has(event)) {
      return respondError(webview, 'nova:events:subscribe', requestId, 'ALREADY_SUBSCRIBED', `Already subscribed to '${event}'`);
    }
    const handler = (data) => {
      if (SENSITIVE_EVENT_NAMES.has(event) && !grantedFor(app, 'system:events')) return;
      if (domainPermission && !grantedFor(app, domainPermission)) return;
      // WebSocket socket-push events ride the global bus with the owning
      // app's id in the payload — silently drop deliveries addressed to
      // another app, so a subscriber to the name only ever hears its own
      // sockets (see ALLOWED_EVENT_NAMES / WS_PUSH_EVENT_NAMES).
      if (WS_PUSH_EVENT_NAMES.has(event) && data?.appId !== app.id) return;
      if (event === 'nova:reg:changed') {
        const changedPath = regEngine()?._internal?.parsePath(data?.path);
        if (!changedPath || changedPath.error || isProtectedSecurityRegistryPath(changedPath)) return;
      }
      respond(webview, 'nova:events:event', generateRequestId(), { event, data });
    };
    // Only register and record the subscription if OS.events actually
    // exists — otherwise we'd record a handler that never fires and
    // silently mislead the app into thinking it's subscribed.
    if (!OS?.events?.on) {
      return respondError(webview, 'nova:events:subscribe', requestId, 'UNAVAILABLE', 'Event bus not available');
    }
    OS.events.on(event, handler);
    if (subs) subs.set(event, handler);
    return respond(webview, 'nova:events:subscribe', requestId, { success: true, subscribed: event });
  }

  async function handleEventsUnsubscribe({ payload, requestId, app, webview }) {
    const { event } = payload ?? {};
    const subs = eventSubscriptions.get(webview.dataset.sandboxId);
    if (subs && subs.has(event)) {
      const handler = subs.get(event);
      OS?.events?.off(event, handler);
      subs.delete(event);
    }
    return respond(webview, 'nova:events:unsubscribe', requestId, { success: true, unsubscribed: event });
  }

  function revokeEventSubscriptions(appId, permission) {
    let removed = 0;
    for (const [sandboxId, subs] of eventSubscriptions) {
      if (activeSandboxes.get(sandboxId)?.appId !== appId) continue;
      for (const [event, handler] of subs) {
        const requiresSystemEvents = permission === 'system:events' && SENSITIVE_EVENT_NAMES.has(event);
        const requiresDomainPermission = EVENT_DOMAIN_PERMISSIONS.get(event) === permission;
        if (!requiresSystemEvents && !requiresDomainPermission) continue;
        try { OS?.events?.off?.(event, handler); } catch (error) {
          log('warn', `Could not remove revoked ${permission} event subscription`, error);
        }
        subs.delete(event);
        removed++;
      }
      if (subs.size === 0) eventSubscriptions.delete(sandboxId);
    }
    return removed;
  }

  // Device: geolocation

  function nativeGeolocationError(code, message) {
    return Object.assign(new Error(message), { code });
  }

  function getNativeGeolocation(options = {}, execFile = require('child_process').execFile) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw nativeGeolocationError('INVALID_ARGS', 'Geolocation options must be an object');
    }
    if (options.timeout !== undefined &&
        (typeof options.timeout !== 'number' || !Number.isFinite(options.timeout) || options.timeout < 0)) {
      throw nativeGeolocationError('INVALID_ARGS', 'Geolocation timeout must be a non-negative number');
    }
    if (options.enableHighAccuracy !== undefined && typeof options.enableHighAccuracy !== 'boolean') {
      throw nativeGeolocationError('INVALID_ARGS', 'enableHighAccuracy must be a boolean');
    }
    if (options.timeout === 0) {
      throw nativeGeolocationError('TIMEOUT', 'Geolocation request timed out');
    }

    const timeout = Math.min(Math.ceil(options.timeout ?? 30000), 30000);
    const highAccuracy = options.enableHighAccuracy === true;
    const run = (args, requestTimeout) => new Promise((resolve, reject) => {
      execFile(
        '/usr/bin/nbosp-geolocation',
        args,
        { encoding: 'utf8', maxBuffer: 4096, timeout: requestTimeout },
        (error, stdout, stderr) => {
          if (error) {
            const timedOut = error.killed || error.code === 'ETIMEDOUT';
            const code = error.code === 'ENOENT'
              ? 'UNAVAILABLE'
              : timedOut ? 'TIMEOUT' : 'GEOLOCATION_ERROR';
            const message = timedOut
              ? `No native location fix was available within ${requestTimeout} ms`
              : String(stderr || error.message || 'Native location request failed').trim().slice(0, 500);
            reject(nativeGeolocationError(code, message));
            return;
          }

          let position;
          try {
            position = JSON.parse(stdout);
          } catch {
            reject(nativeGeolocationError('GEOLOCATION_ERROR', 'Native location helper returned invalid JSON'));
            return;
          }
          const { latitude, longitude, accuracy, timestamp } = position ?? {};
          if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
              !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
              !Number.isFinite(accuracy) || accuracy < 0 ||
              !Number.isFinite(timestamp) || timestamp <= 0) {
            reject(nativeGeolocationError('GEOLOCATION_ERROR', 'Native location helper returned invalid coordinates'));
            return;
          }

          const nullableNumber = value => Number.isFinite(value) ? value : null;
          resolve({
            coords: {
              latitude,
              longitude,
              altitude: nullableNumber(position.altitude),
              accuracy,
              altitudeAccuracy: nullableNumber(position.altitudeAccuracy),
              heading: nullableNumber(position.heading),
              speed: nullableNumber(position.speed),
            },
            timestamp,
          });
        }
      );
    });

    if (!highAccuracy) return run([], timeout);

    // Accuracy is a preference. If GeoClue cannot satisfy an exact request
    // (common in VMs without GPS or Wi-Fi scans), spend part of the deadline
    // on a city-level IP fix before reporting a timeout.
    const exactTimeout = Math.min(5000, Math.max(1, Math.floor(timeout / 3)));
    return run(['--high-accuracy'], exactTimeout).catch(error => {
      const fallbackTimeout = timeout - exactTimeout;
      if (error?.code !== 'TIMEOUT' || fallbackTimeout <= 0) throw error;
      return run([], fallbackTimeout).catch(fallbackError => {
        if (fallbackError?.code === 'TIMEOUT') {
          fallbackError.message = `No native location fix was available within ${timeout} ms`;
        }
        throw fallbackError;
      });
    });
  }

  async function handleDeviceGeolocation({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'device:geolocation')) {
      return respondError(webview, 'nova:device:geolocation', requestId, 'PERMISSION_DENIED', 'device:geolocation permission required');
    }
    if (typeof process !== 'undefined' && process.platform === 'linux') {
      try {
        const position = await getNativeGeolocation(payload?.options ?? {});
        return respond(webview, 'nova:device:geolocation', requestId, { success: true, ...position });
      } catch (error) {
        return respondError(
          webview,
          'nova:device:geolocation',
          requestId,
          error?.code || 'GEOLOCATION_ERROR',
          error?.message || 'Native location request failed'
        );
      }
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return respondError(webview, 'nova:device:geolocation', requestId, 'UNAVAILABLE', 'Geolocation not available');
    }
    // Response is sent from one of the two callbacks below; we don't respond
    // here because getCurrentPosition returns immediately.
    navigator.geolocation.getCurrentPosition(
      (pos) => respond(webview, 'nova:device:geolocation', requestId, {
        success: true,
        coords: {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          altitude: pos.coords.altitude,
          accuracy: pos.coords.accuracy,
          altitudeAccuracy: pos.coords.altitudeAccuracy,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
        },
        timestamp: pos.timestamp,
      }),
      (err) => respondError(webview, 'nova:device:geolocation', requestId, 'GEOLOCATION_ERROR', err?.message || 'Geolocation error'),
      payload.options || {}
    );
  }

  // Device: camera / microphone
  //
  // Unlike geolocation, a getUserMedia() MediaStream can't cross the IPC
  // bridge at all — it isn't serializable, and this handler runs in the
  // host shell's own document, not inside the guest webview that would
  // actually consume the stream. So these two handlers are
  // authorization-only: they check AppPermissionManager and report
  // whether the app is allowed to use the camera/microphone. The guest is
  // expected to then call navigator.mediaDevices.getUserMedia() itself,
  // inside its own document — see window.nova.getUserMedia in the
  // capability shim below, which calls this check first and only then
  // makes the real getUserMedia() call. That real call still goes through
  // the webview's own permissionrequest gate (setupPermissionRequestGate,
  // 'media' branch) as the actual browser-level enforcement point; this
  // handler is the app-level permission gate, a separate decision the
  // browser-level gate doesn't know about on its own.

  async function handleDeviceCamera({ requestId, app, webview }) {
    if (!grantedFor(app, 'device:camera')) {
      return respondError(webview, 'nova:device:camera', requestId, 'PERMISSION_DENIED', 'device:camera permission required');
    }
    recordMediaLease(app.id, 'camera');
    return respond(webview, 'nova:device:camera', requestId, { success: true, authorized: true });
  }

  async function handleDeviceMicrophone({ requestId, app, webview }) {
    if (!grantedFor(app, 'device:microphone')) {
      return respondError(webview, 'nova:device:microphone', requestId, 'PERMISSION_DENIED', 'device:microphone permission required');
    }
    recordMediaLease(app.id, 'microphone');
    return respond(webview, 'nova:device:microphone', requestId, { success: true, authorized: true });
  }

  // Speech recognition
  //
  // The host records and recognizes, so audio never enters the app and an app
  // only needs device:microphone. Capturing in the guest would also require
  // device:camera, because NW.js reports one generic 'media' permission.

  const SPEECH_BINARY = '/usr/bin/sherpa-onnx-alsa';
  const SPEECH_MODEL_DIR = '/usr/share/nbosp-speech';
  // Longer than the engine's 1.2 s endpoint silence, so a pause this long means
  // it has already moved on to a new segment.
  const SPEECH_SILENCE_MS = 2000;
  const SPEECH_STARTUP_MS = 15000;
  const SPEECH_NO_SPEECH_MS = 8000;
  const SPEECH_MAX_MS = 60000;
  let activeSpeech = null;

  function startSpeechProcess() {
    const model = name => `${SPEECH_MODEL_DIR}/${name}`;
    return require('child_process').spawn(SPEECH_BINARY, [
      `--tokens=${model('tokens.txt')}`,
      `--encoder=${model('encoder.onnx')}`,
      `--decoder=${model('decoder.onnx')}`,
      `--joiner=${model('joiner.onnx')}`,
      '--num-threads=2',
      'default',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
  }

  async function handleSpeechStart({ payload, requestId, app, webview }) {
    const fail = (code, message) => respondError(webview, 'nova:speech:start', requestId, code, message);
    if (!grantedFor(app, 'device:microphone')) {
      return fail('PERMISSION_DENIED', 'device:microphone permission required');
    }
    const sessionId = payload?.sessionId;
    if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 64) {
      return fail('INVALID_ARGS', 'sessionId is required');
    }
    if (payload.lang && !/^en(-|$)/i.test(String(payload.lang))) {
      return fail('LANGUAGE_UNSUPPORTED', 'Only English speech recognition is installed');
    }
    if (activeSpeech) return fail('RESOURCE_LIMIT', 'Speech recognition is already in use');

    let child;
    try {
      child = startSpeechProcess();
    } catch (error) {
      return fail('UNAVAILABLE', error?.message || 'Speech recognizer could not start');
    }

    const continuous = payload.continuous === true;
    let pending = '';
    let segment = -1;
    let text = '';
    let finalized = '';
    let resultIndex = 0;
    let ready = false;
    let ended = false;
    let silenceTimer = null;
    let deadline = null;
    let maxTimer = null;

    const send = (kind, detail = {}) => {
      if (webview.isConnected === false) return;
      respond(webview, 'nova:speech:event', generateRequestId(), { sessionId, kind, ...detail });
    };
    const end = (error) => {
      if (ended) return;
      ended = true;
      clearTimeout(silenceTimer);
      clearTimeout(deadline);
      clearTimeout(maxTimer);
      clearInterval(watchdog);
      child.kill('SIGKILL');
      activeSpeech = null;
      if (error) send('error', { error });
      send('end');
    };
    const finalize = () => {
      clearTimeout(silenceTimer);
      if (!text) return;
      send('result', { index: resultIndex, transcript: text, isFinal: true });
      resultIndex += 1;
      finalized += text;
      text = '';
    };
    const stop = (discard) => {
      if (!discard) finalize();
      end();
    };
    const onSegment = (id, raw) => {
      if (id !== segment) {
        if (!continuous && text) return stop(false);
        finalize();
        segment = id;
        finalized = '';
      }
      const whole = raw.trim().toLowerCase();
      // Already reported, or a redraw that has only partly arrived.
      if (finalized.startsWith(whole)) return;
      const next = whole.startsWith(finalized) ? whole.slice(finalized.length) : whole;
      if (next === text) return;
      text = next;
      clearTimeout(deadline);
      if (payload.interimResults === true) {
        send('result', { index: resultIndex, transcript: text, isFinal: false });
      }
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => (continuous ? finalize() : stop(false)), SPEECH_SILENCE_MS);
    };

    // The recognizer redraws the whole segment as "\r<id>:TEXT" on stderr,
    // wrapping long lines with "\n\r " and clearing them with ANSI escapes.
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      if (ended) return;
      pending += chunk;
      if (!ready && pending.includes('Please speak')) {
        ready = true;
        send('start');
        clearTimeout(deadline);
        deadline = setTimeout(() => end('no-speech'), SPEECH_NO_SPEECH_MS);
        maxTimer = setTimeout(() => stop(false), SPEECH_MAX_MS);
      }
      let lastFrameAt = -1;
      for (const frame of pending.matchAll(/\r(\d+):((?:[^\r\n\x1b]|\n\r )*)/g)) {
        lastFrameAt = frame.index;
        onSegment(Number(frame[1]), frame[2].replace(/\n\r /g, ''));
        if (ended) return;
      }
      // Keep the last frame, which may still be arriving.
      pending = lastFrameAt >= 0 ? pending.slice(lastFrameAt) : pending.slice(-4096);
    });
    child.on('error', () => end('audio-capture'));
    child.on('exit', () => end('audio-capture'));

    // Covers the app closing or losing the permission while the mic is open.
    const watchdog = setInterval(() => {
      if (webview.isConnected === false) end();
      else if (!grantedFor(app, 'device:microphone')) end('not-allowed');
    }, 500);
    deadline = setTimeout(() => end('audio-capture'), SPEECH_STARTUP_MS);
    activeSpeech = { sessionId, webview, stop };

    return respond(webview, 'nova:speech:start', requestId, { success: true });
  }

  async function handleSpeechStop({ payload, requestId, webview }) {
    if (activeSpeech && activeSpeech.webview === webview && activeSpeech.sessionId === payload?.sessionId) {
      activeSpeech.stop(payload.discard === true);
    }
    return respond(webview, 'nova:speech:stop', requestId, { success: true });
  }

  // Speech synthesis (text-to-speech)
  //
  // Needs no permission: it only plays sound, captures nothing and sends
  // nothing off the device. Backed by the host's eSpeak, which is also what
  // speech-dispatcher drives on NBOSP. The guest's speechSynthesis /
  // SpeechSynthesisUtterance shim talks to these channels, so apps keep the
  // standard API even where Chromium's own synthesis has no voices and fails
  // with "synthesis-failed". Text goes to the engine on stdin (never argv).

  const TTS_ENGINES = ['espeak-ng', 'espeak'];
  const TTS_PLAYERS = ['aplay'];
  const TTS_MAX_TEXT = 20000;
  const TTS_MAX_QUEUE = 16;
  const TTS_MAX_ACTIVE = 4;
  const TTS_MAX_VOICES = 500;
  const TTS_VOICE_RE = /^[a-z0-9][a-z0-9+_-]{0,39}$/;
  const TTS_LANG_RE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
  const ttsStates = new Map(); // webview -> { queue: [], current: null }
  let ttsActive = 0;
  let ttsWatchdog = null;
  let ttsBinaries = null;
  let ttsVoiceCache = null;

  function ttsFindExecutable(name) {
    const fs = require('fs');
    const dirs = String(process.env.PATH || '').split(':').concat(['/usr/bin', '/usr/local/bin', '/bin']);
    for (const dir of dirs) {
      if (!dir) continue;
      try {
        const full = dir + '/' + name;
        fs.accessSync(full, fs.constants.X_OK);
        return full;
      } catch { /* try next */ }
    }
    return null;
  }

  function ttsResolveBinaries() {
    if (ttsBinaries) return ttsBinaries;
    let engine = null;
    for (const name of TTS_ENGINES) { engine = ttsFindExecutable(name); if (engine) break; }
    let player = null;
    for (const name of TTS_PLAYERS) { player = ttsFindExecutable(name); if (player) break; }
    ttsBinaries = { engine, player };
    return ttsBinaries;
  }

  function ttsListVoices(engine) {
    if (ttsVoiceCache) return Promise.resolve(ttsVoiceCache);
    return new Promise((resolve) => {
      require('child_process').execFile(engine, ['--voices'], { timeout: 5000, maxBuffer: 1024 * 1024 }, (error, stdout) => {
        if (error) { resolve([]); return; }
        const voices = [];
        const seen = new Set();
        // Columns: Pty Language Age/Gender VoiceName File [Other languages]
        for (const line of String(stdout).split('\n').slice(1)) {
          const m = line.match(/^\s*[0-9]+\s+(\S+)\s+\S+\s+(\S+)\s+\S+/);
          if (!m) continue;
          const id = m[1].toLowerCase();
          if (!TTS_VOICE_RE.test(id) || seen.has(id)) continue;
          seen.add(id);
          voices.push({ voiceURI: id, name: m[2].replace(/_/g, ' '), lang: id });
          if (voices.length >= TTS_MAX_VOICES) break;
        }
        ttsVoiceCache = voices;
        resolve(voices);
      });
    });
  }

  function ttsPickVoice(requested, lang) {
    const known = ttsVoiceCache || [];
    const has = id => !known.length || known.some(v => v.voiceURI === id);
    if (typeof requested === 'string' && TTS_VOICE_RE.test(requested.toLowerCase()) && has(requested.toLowerCase())) {
      return requested.toLowerCase();
    }
    if (typeof lang === 'string' && TTS_LANG_RE.test(lang)) {
      const wanted = lang.toLowerCase();
      if (has(wanted)) return wanted;
      const base = wanted.split('-')[0];
      const near = known.find(v => v.voiceURI === base || v.voiceURI.startsWith(base + '-'));
      if (near) return near.voiceURI;
    }
    return 'en';
  }

  const ttsClamp = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  function ttsSend(webview, kind, utteranceId, detail = {}) {
    if (webview.isConnected === false) return;
    respond(webview, 'nova:tts:event', generateRequestId(), { utteranceId, kind, ...detail });
  }

  function ttsStateFor(webview) {
    let state = ttsStates.get(webview);
    if (!state) { state = { queue: [], current: null }; ttsStates.set(webview, state); }
    return state;
  }

  function ttsEnsureWatchdog() {
    if (ttsWatchdog) return;
    // An app that closes mid-speech must not leave the host talking.
    ttsWatchdog = setInterval(() => {
      for (const [webview, state] of ttsStates) {
        if (webview.isConnected !== false) continue;
        state.queue.length = 0;
        state.current?.kill();
        ttsStates.delete(webview);
      }
      if (!ttsStates.size) { clearInterval(ttsWatchdog); ttsWatchdog = null; }
    }, 1000);
  }

  function ttsPumpAll() {
    for (const [webview, state] of ttsStates) {
      if (ttsActive >= TTS_MAX_ACTIVE) return;
      if (!state.current && state.queue.length) ttsStart(webview, state);
      if (!state.current && !state.queue.length) ttsStates.delete(webview);
    }
  }

  function ttsStart(webview, state) {
    const item = state.queue.shift();
    const { engine, player } = ttsResolveBinaries();
    const { spawn } = require('child_process');
    const base = ['-v', item.voice, '-s', String(item.wpm), '-p', String(item.pitch), '-a', String(item.amp), '--stdin'];
    let procs;
    try {
      if (player) {
        const synth = spawn(engine, base.concat('--stdout'), { stdio: ['pipe', 'pipe', 'ignore'] });
        const play = spawn(player, ['-q'], { stdio: ['pipe', 'ignore', 'ignore'] });
        synth.stdout.pipe(play.stdin);
        synth.stdout.on('error', () => {});
        play.stdin.on('error', () => {});
        procs = { synth, play, last: play };
      } else {
        const synth = spawn(engine, base, { stdio: ['pipe', 'ignore', 'ignore'] });
        procs = { synth, play: null, last: synth };
      }
    } catch {
      ttsSend(webview, 'error', item.utteranceId, { error: 'synthesis-failed' });
      setTimeout(ttsPumpAll, 0);
      return;
    }

    let finished = false;
    const finish = (kind, error) => {
      if (finished) return;
      finished = true;
      ttsActive = Math.max(0, ttsActive - 1);
      if (state.current === handle) state.current = null;
      ttsSend(webview, kind, item.utteranceId, error ? { error } : {});
      ttsPumpAll();
    };
    const handle = {
      utteranceId: item.utteranceId,
      paused: false,
      cancelReason: null,
      kill(reason) {
        this.cancelReason = reason || 'canceled';
        for (const p of [procs.synth, procs.play]) { try { p?.kill('SIGKILL'); } catch { /* gone */ } }
        finish('error', this.cancelReason);
      },
      setPaused(paused) {
        if (this.paused === paused) return;
        this.paused = paused;
        for (const p of [procs.synth, procs.play]) { try { p?.kill(paused ? 'SIGSTOP' : 'SIGCONT'); } catch { /* gone */ } }
        ttsSend(webview, paused ? 'pause' : 'resume', item.utteranceId);
      },
    };
    state.current = handle;
    ttsActive += 1;

    let startSent = false;
    procs.synth.on('spawn', () => { if (!startSent) { startSent = true; ttsSend(webview, 'start', item.utteranceId); } });
    procs.synth.on('error', () => finish('error', 'synthesis-failed'));
    procs.play?.on('error', () => finish('error', 'audio-busy'));
    // With a player attached, the player exits 0 on EOF even when synthesis
    // died, so the engine's own exit status has to be checked as well.
    procs.synth.on('close', (code) => {
      if (!handle.cancelReason && code !== 0 && code !== null) finish('error', 'synthesis-failed');
    });
    procs.last.on('close', (code, signal) => {
      if (handle.cancelReason) return;
      if (signal || (code !== 0 && code !== null)) finish('error', 'synthesis-failed');
      else finish('end');
    });
    procs.synth.stdin.on('error', () => {});
    procs.synth.stdin.end(item.text + '\n');
  }

  async function handleTtsVoices({ requestId, webview }) {
    const { engine } = ttsResolveBinaries();
    if (!engine) return respond(webview, 'nova:tts:voices', requestId, { success: true, available: false, voices: [] });
    const voices = await ttsListVoices(engine);
    return respond(webview, 'nova:tts:voices', requestId, { success: true, available: voices.length > 0, voices });
  }

  async function handleTtsSpeak({ payload, requestId, webview }) {
    const fail = (code, message) => respondError(webview, 'nova:tts:speak', requestId, code, message);
    const utteranceId = payload?.utteranceId;
    if (typeof utteranceId !== 'string' || !utteranceId || utteranceId.length > 64) {
      return fail('INVALID_ARGS', 'utteranceId is required');
    }
    const text = typeof payload.text === 'string' ? payload.text : '';
    if (!text.trim()) return fail('INVALID_ARGS', 'text is required');
    if (text.length > TTS_MAX_TEXT) return fail('INVALID_ARGS', 'text is limited to ' + TTS_MAX_TEXT + ' characters');
    const { engine } = ttsResolveBinaries();
    if (!engine) return fail('UNAVAILABLE', 'No speech engine is installed');
    const state = ttsStateFor(webview);
    if (state.queue.length >= TTS_MAX_QUEUE) return fail('RESOURCE_LIMIT', 'Too many utterances are queued');
    if (!ttsVoiceCache) await ttsListVoices(engine);
    state.queue.push({
      utteranceId,
      text,
      voice: ttsPickVoice(payload.voice, payload.lang),
      wpm: Math.round(ttsClamp(175 * ttsClamp(payload.rate, 0.1, 10, 1), 80, 450, 175)),
      pitch: Math.round(ttsClamp(50 * ttsClamp(payload.pitch, 0, 2, 1), 0, 99, 50)),
      amp: Math.round(ttsClamp(100 * ttsClamp(payload.volume, 0, 1, 1), 0, 200, 100)),
    });
    ttsEnsureWatchdog();
    respond(webview, 'nova:tts:speak', requestId, { success: true });
    ttsPumpAll();
  }

  async function handleTtsCancel({ payload, requestId, webview }) {
    const state = ttsStates.get(webview);
    if (state) {
      const only = typeof payload?.utteranceId === 'string' ? payload.utteranceId : null;
      const kept = [];
      for (const item of state.queue) {
        if (only && item.utteranceId !== only) kept.push(item);
        else ttsSend(webview, 'error', item.utteranceId, { error: 'canceled' });
      }
      state.queue = kept;
      if (state.current && (!only || state.current.utteranceId === only)) state.current.kill('canceled');
    }
    return respond(webview, 'nova:tts:cancel', requestId, { success: true });
  }

  async function handleTtsPause({ payload, requestId, webview }) {
    ttsStates.get(webview)?.current?.setPaused(payload?.paused !== false);
    return respond(webview, 'nova:tts:pause', requestId, { success: true });
  }

  // Calendar
  //
  // Shared calendar service for sandboxed third-party apps. The trusted host
  // Calendar app (com.nbosp.calendar) reads/writes this same store directly;
  // these IPC handlers retain per-app permission checks and input validation.
  // Sanitization prevents malformed events from reaching the Calendar UI.

  const CALENDAR_STORE_KEY = 'calendar_events_v2';
  const CALENDAR_COLORS = Object.freeze(['#58a6ff','#3fb950','#d29922','#f85149','#bc8cff','#ff7b72','#79c0ff','#56d364']);

  function sanitizeCalendarEvent(ev) {
    if (!ev || typeof ev !== 'object') return null;
    if (typeof ev.title !== 'string' || !ev.title.trim()) return null;
    if (typeof ev.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date)) return null;
    return {
      id:        typeof ev.id === 'string' && ev.id ? ev.id : cryptoRandomId(),
      title:     ev.title.trim(),
      date:      ev.date,
      timeStart: typeof ev.timeStart === 'string' ? ev.timeStart : '',
      timeEnd:   typeof ev.timeEnd   === 'string' ? ev.timeEnd   : '',
      desc:      typeof ev.desc      === 'string' ? ev.desc      : '',
      color:     CALENDAR_COLORS.includes(ev.color) ? ev.color : CALENDAR_COLORS[0],
    };
  }

  function cryptoRandomId() {
    return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID()
      : `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function loadCalendarEvents() {
    try {
      const raw = JSON.parse(localStorage.getItem(CALENDAR_STORE_KEY) ?? '[]');
      return Array.isArray(raw) ? raw.map(sanitizeCalendarEvent).filter(Boolean) : [];
    } catch { return []; }
  }

  function saveCalendarEvents(evs) {
    localStorage.setItem(CALENDAR_STORE_KEY, JSON.stringify(evs));
    if (typeof OS !== 'undefined' && OS.events?.emit) OS.events.emit('calendar:updated');
  }

  async function handleCalendarRead({ requestId, app, webview }) {
    if (!grantedFor(app, 'calendar:read')) {
      return respondError(webview, 'nova:calendar:read', requestId, 'PERMISSION_DENIED', 'calendar:read permission required');
    }
    return respond(webview, 'nova:calendar:read', requestId, { success: true, events: loadCalendarEvents() });
  }

  async function handleCalendarWrite({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'calendar:write')) {
      return respondError(webview, 'nova:calendar:write', requestId, 'PERMISSION_DENIED', 'calendar:write permission required');
    }
    const incoming = sanitizeCalendarEvent(payload && payload.event);
    if (!incoming) {
      return respondError(webview, 'nova:calendar:write', requestId, 'INVALID_EVENT', 'Event must have a title and a YYYY-MM-DD date');
    }
    const events = loadCalendarEvents();
    const idx = events.findIndex(e => e.id === incoming.id);
    if (idx >= 0) events[idx] = incoming; else events.push(incoming);
    saveCalendarEvents(events);
    return respond(webview, 'nova:calendar:write', requestId, { success: true, event: incoming });
  }

  async function handleCalendarDelete({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'calendar:delete')) {
      return respondError(webview, 'nova:calendar:delete', requestId, 'PERMISSION_DENIED', 'calendar:delete permission required');
    }
    const id = payload && payload.id;
    if (typeof id !== 'string' || !id) {
      return respondError(webview, 'nova:calendar:delete', requestId, 'INVALID_ID', 'id must be a non-empty string');
    }
    const events = loadCalendarEvents();
    const next = events.filter(e => e.id !== id);
    const removed = next.length !== events.length;
    saveCalendarEvents(next);
    return respond(webview, 'nova:calendar:delete', requestId, { success: true, removed });
  }

  // Contacts
  //
  // Same shared-host-storage model as Calendar above; mirrors
  // js/apps/contacts.js's isValidContact() sanitization exactly.

  const CONTACTS_STORE_KEY = 'nova_contacts';

  function isValidContact(c) {
    return c !== null && typeof c === 'object' &&
      typeof c.id === 'string' && c.id.length > 0 &&
      typeof c.name === 'string' &&
      typeof c.email === 'string' &&
      typeof c.phone === 'string' &&
      typeof c.notes === 'string';
  }

  function loadContacts() {
    try {
      const raw = localStorage.getItem(CONTACTS_STORE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.filter(isValidContact).map(c => ({
        id: String(c.id), name: String(c.name), email: String(c.email),
        phone: String(c.phone), notes: String(c.notes),
      }));
    } catch { return []; }
  }

  function saveContacts(arr) {
    localStorage.setItem(CONTACTS_STORE_KEY, JSON.stringify(arr));
    if (typeof OS !== 'undefined' && OS.events?.emit) OS.events.emit('contacts:updated');
  }

  async function handleContactsRead({ requestId, app, webview }) {
    if (!grantedFor(app, 'contacts:read')) {
      return respondError(webview, 'nova:contacts:read', requestId, 'PERMISSION_DENIED', 'contacts:read permission required');
    }
    return respond(webview, 'nova:contacts:read', requestId, { success: true, contacts: loadContacts() });
  }

  async function handleContactsWrite({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'contacts:write')) {
      return respondError(webview, 'nova:contacts:write', requestId, 'PERMISSION_DENIED', 'contacts:write permission required');
    }
    const incoming = payload && payload.contact;
    if (!incoming || typeof incoming !== 'object' || typeof incoming.name !== 'string' || !incoming.name.trim()) {
      return respondError(webview, 'nova:contacts:write', requestId, 'INVALID_CONTACT', 'Contact must have at least a name');
    }
    const contact = {
      id: typeof incoming.id === 'string' && incoming.id ? incoming.id : cryptoRandomId(),
      name: incoming.name.trim(),
      email: typeof incoming.email === 'string' ? incoming.email : '',
      phone: typeof incoming.phone === 'string' ? incoming.phone : '',
      notes: typeof incoming.notes === 'string' ? incoming.notes : '',
    };
    const contacts = loadContacts();
    const idx = contacts.findIndex(c => c.id === contact.id);
    if (idx >= 0) contacts[idx] = contact; else contacts.push(contact);
    saveContacts(contacts);
    return respond(webview, 'nova:contacts:write', requestId, { success: true, contact });
  }

  async function handleContactsDelete({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'contacts:delete')) {
      return respondError(webview, 'nova:contacts:delete', requestId, 'PERMISSION_DENIED', 'contacts:delete permission required');
    }
    const id = payload && payload.id;
    if (typeof id !== 'string' || !id) {
      return respondError(webview, 'nova:contacts:delete', requestId, 'INVALID_ID', 'id must be a non-empty string');
    }
    const contacts = loadContacts();
    const next = contacts.filter(c => c.id !== id);
    const removed = next.length !== contacts.length;
    saveContacts(next);
    return respond(webview, 'nova:contacts:delete', requestId, { success: true, removed });
  }

  // System info

  async function handleSystemInfo({ requestId, app, webview }) {
    if (!grantedFor(app, 'system:info')) {
      return respondError(webview, 'nova:system:info', requestId, 'PERMISSION_DENIED', 'system:info permission required');
    }
    const bootTime = OS?._bootTime || Date.now();
    return respond(webview, 'nova:system:info', requestId, {
      success: true,
      os: {
        version: OS?.version,
        securityPatch: OS?.securityPatch,
        username: OS?.username,
        uptime: Date.now() - bootTime,
      },
    });
  }

  // ── Locale ─────────────────────────────────────────────────────────────
  // Read-only, deliberately coarse locale facts for formatting: the OS
  // region/timezone settings when the user set them, else environment
  // defaults. No permission gate on purpose — these are the same values a
  // plain web page gets from navigator/Intl on the open web, they identify
  // no one, and gating date formatting behind a prompt would just push
  // apps back to user-agent sniffing. Anything sensitive (username,
  // hostname, …) stays behind system:info; this surface exposes nothing
  // but formatting facts.
  function firstDayOfWeekForRegion(region) {
    // Coarse, documented mapping (enough for calendar grids, not an i18n
    // library): regions whose calendars conventionally start on Sunday.
    const SUNDAY_REGIONS = new Set(['US', 'CA', 'JP', 'CN', 'TW', 'KR', 'SA', 'IL', 'BR', 'PH', 'MX']);
    return region && SUNDAY_REGIONS.has(region) ? 'sunday' : 'monday';
  }

  async function handleLocaleGet({ requestId, app, webview }) {
    let locale = null;
    try {
      locale = (typeof navigator !== 'undefined' && navigator.language) || null;
    } catch (_) { locale = null; }
    if (typeof locale !== 'string' || !locale) locale = 'en-US';
    // User preference wins over the environment default, when set. These
    // two keys are read through the same OS.settings service the Settings
    // app uses, but only the two formatting-innocuous keys — nothing from
    // the system:info-gated set is reachable here.
    let region = null;
    let timeZone = null;
    try {
      const setRegion = OS?.settings?.get?.('region');
      if (typeof setRegion === 'string' && setRegion) region = setRegion;
      const setTz = OS?.settings?.get?.('timezone');
      if (typeof setTz === 'string' && setTz) timeZone = setTz;
    } catch (_) { /* settings service unavailable — fall through to env defaults */ }
    if (!region) {
      const dash = locale.indexOf('-');
      region = dash > 0 ? locale.slice(dash + 1).toUpperCase() : null;
    }
    if (!timeZone) {
      try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (_) { timeZone = null; }
    }
    return respond(webview, 'nova:locale:get', requestId, {
      success: true,
      locale: locale,
      region: region,
      timeZone: timeZone,
      firstDayOfWeek: firstDayOfWeekForRegion(region),
    });
  }

  // ── Taskbar badge (system:badge) ───────────────────────────────────────
  // Per-app badge shown on the app's taskbar icon: a count (0-999) or a
  // short text label (1-4 characters). Session-only host state — nothing
  // persists across reboots, because a badge is a view of live state
  // (like the window count), not data. The taskbar reads the store via
  // window.NovaAppBadges (exported below); updates are pushed to the UI
  // with a nova-badge-changed event plus a WM.updateTaskbar() refresh.
  const appBadgeState = new Map();   // appId -> { count } | { text }
  const badgeRateLimits = new Map(); // appId -> [timestamps]
  const BADGE_RATE_MAX = 30;         // updates per minute — a badge is not a ticker
  const BADGE_TEXT_MAX = 4;
  const BADGE_COUNT_MAX = 999;

  function badgeRateLimited(appId) {
    const now = Date.now();
    const recent = (badgeRateLimits.get(appId) || []).filter((t) => t > now - 60_000);
    if (recent.length >= BADGE_RATE_MAX) {
      badgeRateLimits.set(appId, recent);
      return true;
    }
    recent.push(now);
    badgeRateLimits.set(appId, recent);
    return false;
  }

  // Copy out so callers can't mutate the live store entry.
  function getBadge(appId) {
    const badge = appBadgeState.get(appId);
    if (!badge) return null;
    return badge.count != null ? { count: badge.count } : { text: badge.text };
  }

  function publishBadge(appId) {
    const badge = appBadgeState.get(appId) || null;
    try {
      if (typeof document !== 'undefined' && typeof document.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        document.dispatchEvent(new CustomEvent('nova-badge-changed', { detail: { appId: appId, badge: badge } }));
      }
    } catch (_) { /* event dispatch is best-effort; the store is the truth */ }
    try {
      if (typeof WM !== 'undefined' && typeof WM.updateTaskbar === 'function') WM.updateTaskbar();
    } catch (_) { /* taskbar refresh is best-effort */ }
  }

  async function handleBadgeSet({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'system:badge')) {
      return respondError(webview, 'nova:badge:set', requestId, 'PERMISSION_DENIED', 'system:badge permission required');
    }
    if (badgeRateLimited(app.id)) {
      return respondError(webview, 'nova:badge:set', requestId, 'RATE_LIMITED', 'Max 30 badge updates per minute');
    }
    const hasCount = payload && Object.prototype.hasOwnProperty.call(payload, 'count');
    const hasText = payload && Object.prototype.hasOwnProperty.call(payload, 'text');
    if (!hasCount && !hasText) {
      return respondError(webview, 'nova:badge:set', requestId, 'INVALID_ARGS', 'provide count (number 0-999) or text (1-4 characters)');
    }
    let badge;
    if (hasCount) {
      const n = payload.count;
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > BADGE_COUNT_MAX) {
        return respondError(webview, 'nova:badge:set', requestId, 'INVALID_ARGS', 'count must be a number between 0 and 999');
      }
      const rounded = Math.floor(n);
      if (rounded === 0) {
        // count: 0 means "nothing to show" — identical to clear(), documented.
        appBadgeState.delete(app.id);
        publishBadge(app.id);
        return respond(webview, 'nova:badge:set', requestId, { success: true, badge: null });
      }
      badge = { count: rounded };
    } else {
      const t = typeof payload.text === 'string' ? payload.text.trim() : '';
      if (!t || t.length > BADGE_TEXT_MAX) {
        return respondError(webview, 'nova:badge:set', requestId, 'INVALID_ARGS', `text must be 1-${BADGE_TEXT_MAX} characters after trimming`);
      }
      badge = { text: t };
    }
    appBadgeState.set(app.id, badge);
    publishBadge(app.id);
    return respond(webview, 'nova:badge:set', requestId, { success: true, badge: badge });
  }

  async function handleBadgeClear({ requestId, app, webview }) {
    if (!grantedFor(app, 'system:badge')) {
      return respondError(webview, 'nova:badge:clear', requestId, 'PERMISSION_DENIED', 'system:badge permission required');
    }
    const had = appBadgeState.delete(app.id);
    publishBadge(app.id);
    return respond(webview, 'nova:badge:clear', requestId, { success: true, cleared: had });
  }

  // ── Share target (system:share-target) ─────────────────────────────────
  // The inbound half of the share surface. Outbound is user-mediated via
  // nova:share (the sheet); this makes the sheet bidirectional: apps that
  // declare a shareTarget in their manifest AND hold the system:share-target
  // grant are offered as destinations, and the user's pick delivers a
  // nova:share:inbound push to the target. Delivery to a live sandbox is
  // immediate; a closed target gets the entry queued (bounded 8) and it is
  // delivered right after its next nova:ready — the same honest semantics
  // as alarms: the user's click launches the window, the push never starts
  // an app by itself.
  const SHARE_TARGET_QUEUE_KEY = 'nova_share_inbound';
  const SHARE_TARGET_QUEUE_MAX = 8;
  const SHARE_TARGET_SHEET_MAX = 6;

  function normalizedShareTargetMimes(app) {
    const raw = app?.manifest?.shareTarget?.mimeTypes;
    if (!Array.isArray(raw)) return null;
    const mimes = raw
      .filter((v) => typeof v === 'string' && v.trim())
      .map((v) => v.split(';', 1)[0].trim().toLowerCase());
    return mimes.length ? mimes : null;
  }

  function shareTargetMatches(mimes, content) {
    if (!Array.isArray(mimes) || !mimes.length) return false;
    const contentMimes = [];
    if (content && content.text) contentMimes.push('text/plain');
    if (content && content.url) contentMimes.push('text/uri-list', 'text/plain');
    if (content?.file && typeof content.file.mimeType === 'string') {
      contentMimes.push(content.file.mimeType.split(';', 1)[0].trim().toLowerCase());
    }
    if (!contentMimes.length) return false;
    return mimes.some((declared) => declared === '*/*'
      || contentMimes.some((c) => c === declared
        || (declared.endsWith('/*') && c.startsWith(declared.slice(0, -1)))));
  }

  // Uninstall: the app's push registration and queued messages go with it,
  // as does its inbound share queue. Other apps' entries are untouched.
  function clearPushStateForApp(appId) {
    const state = loadPushState();
    const tokens = state.tokens || {};
    const queue = state.queue || {};
    const hadToken = Object.prototype.hasOwnProperty.call(tokens, appId);
    const hadQueue = Object.prototype.hasOwnProperty.call(queue, appId);
    if (hadToken) delete tokens[appId];
    if (hadQueue) delete queue[appId];
    if (hadToken || hadQueue) savePushState(state);
    return { token: hadToken, queue: hadQueue };
  }

  function clearShareQueueForApp(appId) {
    const state = loadShareQueue();
    if (!Object.prototype.hasOwnProperty.call(state.apps || {}, appId)) return false;
    delete state.apps[appId];
    saveShareQueue(state);
    return true;
  }

  function loadShareQueue() {
    // Registry-first (HKNS/apps/share/inbound via RegistrySystemState); the
    // localStorage key is the adoption source and the fail-soft fallback.
    if (typeof window !== 'undefined' && window.NovaRegistry && typeof RegistrySystemState !== 'undefined') {
      try {
        const stored = RegistrySystemState.shareInbound();
        if (stored && stored.apps && typeof stored.apps === 'object') return stored;
      } catch (_) { /* fall through to legacy */ }
    }
    try {
      const parsed = JSON.parse(localStorage.getItem(SHARE_TARGET_QUEUE_KEY) || '{}');
      if (parsed && typeof parsed === 'object' && parsed.apps && typeof parsed.apps === 'object') return parsed;
    } catch (_) { /* corrupt — start clean */ }
    return { version: 1, apps: {} };
  }

  function saveShareQueue(state) {
    if (typeof window !== 'undefined' && window.NovaRegistry && typeof RegistrySystemState !== 'undefined') {
      try { if (RegistrySystemState.setShareInbound(state)) return; } catch (_) { /* fall through */ }
    }
    try { localStorage.setItem(SHARE_TARGET_QUEUE_KEY, JSON.stringify(state)); } catch (_) { /* best-effort */ }
  }

  function queueShareInbound(appId, entry) {
    const state = loadShareQueue();
    const record = state.apps[appId] || (state.apps[appId] = []);
    if (!Array.isArray(record)) { state.apps[appId] = record = []; }
    record.push(entry);
    if (record.length > SHARE_TARGET_QUEUE_MAX) record.splice(0, record.length - SHARE_TARGET_QUEUE_MAX);
    saveShareQueue(state);
  }

  function flushShareInboundQueue(appId, webview) {
    const state = loadShareQueue();
    const record = state.apps[appId];
    if (!Array.isArray(record) || !record.length) return 0;
    const pending = record.splice(0, record.length);
    if (pending.length) saveShareQueue(state);
    for (const entry of pending) {
      try {
        respond(webview, 'nova:share:inbound', generateRequestId(), Object.assign({}, entry, { queued: true }));
      } catch (_) { /* best-effort */ }
    }
    return pending.length;
  }

  function deliverShareTarget(appId, content) {
    const app = (typeof AppRegistry !== 'undefined' && AppRegistry.getApp?.(appId))
      || (typeof OS !== 'undefined' && OS.apps?.[appId]);
    if (!app || !grantedForRun(app, 'window', 'system:share-target')) {
      return { delivered: false, queued: false, reason: 'PERMISSION_DENIED' };
    }
    const payload = {
      title: typeof content?.title === 'string' ? content.title.slice(0, 120) : '',
      text: typeof content?.text === 'string' ? content.text.slice(0, 4000) : '',
      url: typeof content?.url === 'string' ? content.url : '',
      ...(content?.file && typeof content.file.id === 'string'
        ? { file: {
            id: content.file.id,
            name: typeof content.file.name === 'string' ? content.file.name.slice(0, 180) : 'shared-file',
            mimeType: typeof content.file.mimeType === 'string' ? content.file.mimeType.slice(0, 120) : 'application/octet-stream',
            size: Number.isSafeInteger(content.file.size) && content.file.size >= 0 ? content.file.size : 0,
          } }
        : {}),
      sourceAppId: typeof content?.sourceAppId === 'string' ? content.sourceAppId : null,
      firedAt: new Date().toISOString(),
    };
    const windowUnit = declaredUnitForRun(app, 'window');
    const sandbox = g.SandboxLifecycleKit.liveSandboxForApp(appId, windowUnit?.name);
    if (sandbox) {
      try {
        respond(sandbox.webview, 'nova:share:inbound', generateRequestId(), payload);
        return { delivered: true, queued: false };
      } catch (_) { /* fall through to queue */ }
    }
    queueShareInbound(appId, payload);
    return { delivered: false, queued: true };
  }

  // ── Named alarms (system:schedule) ─────────────────────────────────────
  // App-scheduled wake prompts, Chrome-alarms style: an app creates named
  // alarms (a one-shot `when` or a periodic `periodMinutes` with a 15-minute
  // floor, matching Android WorkManager's coarse periodic floor) and gets a
  // nova:background:alarm push each time one fires.
  //
  // Delivery honesty: alarms fire into a LIVE sandbox — a running window or
  // a Tier-2 system:background:live process. While an app is fully closed,
  // periodic alarms skip to their next occurrence and one-shot alarms are
  // queued (bounded at 8, newest kept) and delivered on the next launch,
  // right after nova:ready. Apps that must run brief work while fully
  // closed already have the right tool: system:background's scheduler wakes.
  //
  // Alarm registry persists host-side in the NovaByte Registry
  // (HKNS/apps/alarms via RegistrySystemState — the same store the
  // permission manager uses) so alarms survive OS reboots; timers are
  // rebuilt from persisted state at module load. The localStorage key is
  // the pre-registry adoption source and the fail-soft fallback when no
  // engine is up.
  const ALARMS_STORAGE_KEY = 'nova_app_alarms';
  const ALARMS_MAX_PER_APP = 32;
  const ALARMS_MIN_PERIOD_MINUTES = 15;
  const ALARMS_MAX_NAME_LEN = 64;
  const ALARMS_MAX_WHEN_AHEAD_MS = 365 * 24 * 60 * 60 * 1000; // 1 year
  const ALARMS_QUEUE_MAX = 8;
  const alarmsTimers = new Map(); // `${appId}:${name}` -> timeoutId

  function sysState() {
    return typeof window !== 'undefined' && window ? window.RegistrySystemState : null;
  }

  function loadAlarmState() {
    const state = sysState();
    if (state && typeof state.alarms === 'function') {
      try {
        const fromRegistry = state.alarms();
        if (fromRegistry && typeof fromRegistry === 'object' && fromRegistry.apps && typeof fromRegistry.apps === 'object') {
          return fromRegistry;
        }
      } catch (_) { /* fall through to legacy */ }
    }
    try {
      const raw = localStorage.getItem(ALARMS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object' && parsed.apps && typeof parsed.apps === 'object') return parsed;
    } catch (_) { /* corrupt state — start clean, alarms are app conveniences */ }
    return { version: 1, apps: {} };
  }

  function saveAlarmState(state) {
    const sys = sysState();
    if (sys && typeof sys.setAlarms === 'function') {
      try { sys.setAlarms(state); return; } catch (_) { /* fall through to legacy */ }
    }
    try { localStorage.setItem(ALARMS_STORAGE_KEY, JSON.stringify(state)); } catch (_) { /* best-effort */ }
  }

  function alarmStorageKey(appId) {
    if (typeof AppOwnership === 'undefined'
        || typeof AppOwnership.ownerIdForAppId !== 'function'
        || typeof AppOwnership.ownerToken !== 'function') return appId;
    const ownerId = AppOwnership.ownerIdForAppId(appId);
    if (!ownerId) return appId;
    return `${appId}/${AppOwnership.ownerToken(ownerId)}`;
  }

  function resolveAlarmStorageKey(appId, state) {
    const key = alarmStorageKey(appId);
    if (Object.prototype.hasOwnProperty.call(state.apps, key)) return key;
    if (key !== appId
        && Object.prototype.hasOwnProperty.call(state.apps, appId)
        && AppOwnership.legacyOwnerIdForAppId(appId) === AppOwnership.ownerIdForAppId(appId)) {
      return appId;
    }
    return key;
  }

  function alarmTimerKey(storageKey, name) {
    return `${storageKey}:${name}`;
  }

  function pauseAppAlarms(appId) {
    if (typeof appId !== 'string' || !appId) throw new TypeError('A valid appId is required');
    const keys = new Set([alarmStorageKey(appId), appId]);
    for (const [key, timerId] of alarmsTimers) {
      if (![...keys].some(storageKey => key.startsWith(`${storageKey}:`))) continue;
      clearTimeout(timerId);
      alarmsTimers.delete(key);
    }
  }

  function clearAppAlarms(appId) {
    if (typeof appId !== 'string' || !appId) throw new TypeError('A valid appId is required');
    const state = loadAlarmState();
    const storageKey = resolveAlarmStorageKey(appId, state);
    const storageKeys = new Set([storageKey]);
    if (storageKey !== appId
        && AppOwnership.legacyOwnerIdForAppId(appId) === AppOwnership.ownerIdForAppId(appId)) {
      storageKeys.add(appId);
    }
    let removed = false;
    for (const key of storageKeys) {
      if (!Object.prototype.hasOwnProperty.call(state.apps, key)) continue;
      delete state.apps[key];
      removed = true;
    }
    pauseAppAlarms(appId);

    const sys = sysState();
    if (sys && typeof sys.setAlarms === 'function') {
      if (sys.setAlarms(state) === false) throw new Error('Registry refused to clear app alarms');
    } else {
      if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') {
        throw new Error('Alarm storage is unavailable');
      }
      localStorage.setItem(ALARMS_STORAGE_KEY, JSON.stringify(state));
    }
    return removed;
  }

  function resumeAppAlarms(appId) {
    if (typeof appId !== 'string' || !appId) throw new TypeError('A valid appId is required');
    const state = loadAlarmState();
    const storageKey = resolveAlarmStorageKey(appId, state);
    const record = state.apps[storageKey];
    if (!record?.alarms || typeof record.alarms !== 'object') return;
    for (const [name, alarm] of Object.entries(record.alarms)) {
      if (alarm && typeof alarm.nextFire === 'number') scheduleAlarmTimer(appId, name, alarm, storageKey);
    }
  }

  function validAlarmName(name) {
    return typeof name === 'string' && name.length >= 1 && name.length <= ALARMS_MAX_NAME_LEN && /^[\w.:\-]+$/.test(name);
  }

  function scheduleAlarmTimer(appId, name, alarm, storageKey = resolveAlarmStorageKey(appId, loadAlarmState())) {
    const key = alarmTimerKey(storageKey, name);
    const existing = alarmsTimers.get(key);
    if (existing) clearTimeout(existing);
    const delay = Math.max(0, Math.min(alarm.nextFire - Date.now(), 2 ** 31 - 1));
    const timerId = setTimeout(() => fireAlarm(appId, name, storageKey), delay);
    if (typeof timerId === 'object' && timerId !== null && typeof timerId.unref === 'function') timerId.unref();
    alarmsTimers.set(key, timerId);
  }

  function stopAlarmTimer(appId, name) {
    const storageKey = resolveAlarmStorageKey(appId, loadAlarmState());
    const key = alarmTimerKey(storageKey, name);
    const timerId = alarmsTimers.get(key);
    if (timerId) { clearTimeout(timerId); alarmsTimers.delete(key); }
  }

  function pushAlarmToSandbox(sandbox, payload) {
    try {
      respond(sandbox.webview, 'nova:background:alarm', generateRequestId(), payload);
      return true;
    } catch (_) { return false; }
  }

  // One fired alarm waiting for the app's next nova:ready. Replacing by name
  // keeps a periodic alarm that fired several times while the app was closed
  // from stacking one queue entry per occurrence.
  function queueMissedAlarm(record, name, alarm, now) {
    if (!Array.isArray(record.queue)) record.queue = [];
    const pending = { name: name, firedAt: new Date(now).toISOString(), scheduledTime: alarm.nextFire };
    const existing = record.queue.findIndex((item) => item && item.name === name);
    if (existing >= 0) record.queue[existing] = pending;
    else record.queue.push(pending);
    if (record.queue.length > ALARMS_QUEUE_MAX) record.queue.splice(0, record.queue.length - ALARMS_QUEUE_MAX);
  }

  // An alarm fired while no live sandbox of the app could take it. The app
  // is woken when it may run in the background (system:background), so its
  // onAlarm handler runs on the way up, and a one-shot — a reminder by
  // nature — is also surfaced by the OS as a notification. An alarm never
  // fires into nothing; the text is the OS's own plus the alarm's name
  // (letters, digits and . : _ - only), never free-form app content.
  function announceUndeliveredAlarm(appId, name, alarm, app) {
    try {
      if (typeof window !== 'undefined') window.AppScheduler?.requestWake?.(appId);
    } catch (_) { /* waking is best-effort */ }
    // A periodic alarm is a work cadence, not a reminder: wake the app, but
    // never post a notification for it.
    if (alarm.periodMinutes) return;
    if (typeof Notify === 'undefined' || typeof Notify.show !== 'function') return;
    if (!checkNotificationRateLimit(appId)) return;
    const appName = app?.name || appId;
    try {
      Notify.show({
        title: t('shell.alarms.firedTitle', { name }) || `Alarm: ${name}`,
        body: t('shell.alarms.firedBody', { app: appName }) || `${appName} scheduled this alarm.`,
        type: 'info',
        appName,
        appId,
      });
    } catch (_) { /* the notification center is best-effort */ }
  }

  function fireAlarm(appId, name, storageKey) {
    alarmsTimers.delete(alarmTimerKey(storageKey, name));
    const state = loadAlarmState();
    if (resolveAlarmStorageKey(appId, state) !== storageKey) return;
    const record = state.apps[storageKey];
    const alarm = record && record.alarms ? record.alarms[name] : null;
    if (!alarm) return; // cleared while the timer was pending

    const now = Date.now();
    const app = (typeof AppRegistry !== 'undefined' && AppRegistry.getApp?.(appId))
      || (typeof OS !== 'undefined' && OS.apps?.[appId]);
    // The docs promise alarms "fire in live sandboxes": every live sandbox of
    // the app that holds system:schedule hears it. Delivering to the first
    // match made it depend on window order — a second window's onAlarm
    // listener never ran.
    const sandboxes = app ? g.SandboxLifecycleKit.AppSandbox.getAllSandboxes().filter(candidate =>
      candidate.appId === appId && candidate.webview
      && grantedForSandbox(appId, candidate.unit, 'system:schedule')) : [];
    let delivered = false;
    for (const sandbox of sandboxes) {
      delivered = pushAlarmToSandbox(sandbox, {
        name: name,
        alarm: { name: name, when: alarm.when ?? null, periodMinutes: alarm.periodMinutes ?? null, scheduledTime: alarm.nextFire },
        firedAt: new Date(now).toISOString(),
      }) || delivered;
    }

    if (alarm.periodMinutes) {
      // Periodic: advance past every missed cycle so a long-sleeping OS
      // doesn't fire a burst of catch-up events; the next occurrence is
      // always in the future.
      const periodMs = Math.max(ALARMS_MIN_PERIOD_MINUTES, alarm.periodMinutes) * 60_000;
      let next = alarm.nextFire + periodMs;
      while (next <= now) next += periodMs;
      alarm.nextFire = next;
      // A periodic alarm of a closed app is delivered once, on its way up.
      if (!delivered) queueMissedAlarm(record, name, { ...alarm, nextFire: next - periodMs }, now);
      saveAlarmState(state);
      scheduleAlarmTimer(appId, name, alarm, storageKey);
      if (!delivered) announceUndeliveredAlarm(appId, name, alarm, app);
      return;
    }

    // One-shot: consume. Undelivered (app fully closed) → bounded queue
    // for next launch.
    delete record.alarms[name];
    if (!delivered) queueMissedAlarm(record, name, alarm, now);
    saveAlarmState(state);
    if (!delivered) announceUndeliveredAlarm(appId, name, alarm, app);
  }

  // Missed one-shot reminders found at boot are announced a few seconds
  // later, once the notification center and the app registry are up; at
  // module load neither is guaranteed to exist yet.
  const ALARM_BOOT_ANNOUNCE_DELAY_MS = 4000;

  function bootstrapAlarms() {
    const state = loadAlarmState();
    const now = Date.now();
    let dirty = false;
    const missed = [];
    for (const [storageKey, record] of Object.entries(state.apps)) {
      const appId = storageKey.split('/', 1)[0];
      if (resolveAlarmStorageKey(appId, state) !== storageKey) continue;
      if (!record || typeof record !== 'object' || !record.alarms) continue;
      for (const [name, alarm] of Object.entries(record.alarms)) {
        if (!alarm || typeof alarm.nextFire !== 'number') { delete record.alarms[name]; dirty = true; continue; }
        if (alarm.periodMinutes) {
          const periodMs = Math.max(ALARMS_MIN_PERIOD_MINUTES, alarm.periodMinutes) * 60_000;
          while (alarm.nextFire <= now) { alarm.nextFire += periodMs; dirty = true; }
          scheduleAlarmTimer(appId, name, alarm, storageKey);
        } else if (alarm.nextFire <= now) {
          // Missed one-shot from before shutdown — treat as undelivered.
          queueMissedAlarm(record, name, alarm, now);
          delete record.alarms[name];
          dirty = true;
          missed.push([appId, name, alarm]);
        } else {
          scheduleAlarmTimer(appId, name, alarm, storageKey);
        }
      }
    }
    if (dirty) saveAlarmState(state);
    if (missed.length && typeof setTimeout === 'function') {
      const announceTimer = setTimeout(() => {
        for (const [appId, name, alarm] of missed) {
          try { announceUndeliveredAlarm(appId, name, alarm, null); } catch (_) { /* best-effort */ }
        }
      }, ALARM_BOOT_ANNOUNCE_DELAY_MS);
      if (typeof announceTimer?.unref === 'function') announceTimer.unref();
    }
  }
  // Rebuild timers once the host module is live. Deferred so a module load
  // inside a test harness never schedules anything before state exists.
  if (typeof setTimeout === 'function') {
    const bootTimer = setTimeout(bootstrapAlarms, 0);
    if (bootTimer && typeof bootTimer.unref === 'function') bootTimer.unref();
  }

  async function handleAlarmsCreate({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'system:schedule')) {
      return respondError(webview, 'nova:alarms:create', requestId, 'PERMISSION_DENIED', 'system:schedule permission required');
    }
    const name = payload?.name;
    if (!validAlarmName(name)) {
      return respondError(webview, 'nova:alarms:create', requestId, 'INVALID_ARGS', `name must be 1-${ALARMS_MAX_NAME_LEN} characters of letters, digits, or . : _ -`);
    }
    const hasWhen = payload && Object.prototype.hasOwnProperty.call(payload, 'when') && payload.when != null;
    const hasPeriod = payload && Object.prototype.hasOwnProperty.call(payload, 'periodMinutes') && payload.periodMinutes != null;
    if (hasWhen === hasPeriod) {
      return respondError(webview, 'nova:alarms:create', requestId, 'INVALID_ARGS', 'provide exactly one of when (future epoch ms) or periodMinutes (>= 15)');
    }
    let alarm;
    if (hasWhen) {
      const when = payload.when;
      if (typeof when !== 'number' || !Number.isFinite(when) || when <= Date.now() || when > Date.now() + ALARMS_MAX_WHEN_AHEAD_MS) {
        return respondError(webview, 'nova:alarms:create', requestId, 'INVALID_ARGS', 'when must be a future epoch-ms timestamp no more than a year out');
      }
      alarm = { when: Math.floor(when), nextFire: Math.floor(when) };
    } else {
      const period = payload.periodMinutes;
      if (typeof period !== 'number' || !Number.isFinite(period) || period < ALARMS_MIN_PERIOD_MINUTES) {
        return respondError(webview, 'nova:alarms:create', requestId, 'INVALID_ARGS', `periodMinutes must be a number >= ${ALARMS_MIN_PERIOD_MINUTES}`);
      }
      alarm = { periodMinutes: Math.floor(period), nextFire: Date.now() + Math.floor(period) * 60_000 };
    }
    const state = loadAlarmState();
    const storageKey = resolveAlarmStorageKey(app.id, state);
    const record = state.apps[storageKey] || (state.apps[storageKey] = { alarms: {}, queue: [] });
    if (!record.alarms || typeof record.alarms !== 'object') record.alarms = {};
    const replacing = Object.prototype.hasOwnProperty.call(record.alarms, name);
    if (!replacing && Object.keys(record.alarms).length >= ALARMS_MAX_PER_APP) {
      return respondError(webview, 'nova:alarms:create', requestId, 'RATE_LIMITED', `Max ${ALARMS_MAX_PER_APP} alarms per app`);
    }
    record.alarms[name] = alarm;
    saveAlarmState(state);
    scheduleAlarmTimer(app.id, name, alarm, storageKey);
    return respond(webview, 'nova:alarms:create', requestId, {
      success: true,
      replaced: replacing,
      alarm: { name: name, when: alarm.when ?? null, periodMinutes: alarm.periodMinutes ?? null, scheduledTime: alarm.nextFire },
    });
  }

  async function handleAlarmsClear({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'system:schedule')) {
      return respondError(webview, 'nova:alarms:clear', requestId, 'PERMISSION_DENIED', 'system:schedule permission required');
    }
    const name = payload?.name;
    if (!validAlarmName(name)) {
      return respondError(webview, 'nova:alarms:clear', requestId, 'INVALID_ARGS', 'a valid alarm name is required');
    }
    const state = loadAlarmState();
    const record = state.apps[resolveAlarmStorageKey(app.id, state)];
    const had = !!(record && record.alarms && Object.prototype.hasOwnProperty.call(record.alarms, name));
    if (had) { delete record.alarms[name]; saveAlarmState(state); }
    stopAlarmTimer(app.id, name);
    return respond(webview, 'nova:alarms:clear', requestId, { success: true, cleared: had });
  }

  async function handleSecretsSet({ payload, requestId, app, webview }) {
    if (!secretsPermitted(app)) {
      return respondError(webview, 'nova:secrets:set', requestId, 'PERMISSION_DENIED', 'secrets:store permission required');
    }
    const result = AppSecrets.set(app.id, payload?.key, payload?.value);
    if (!result.ok) {
      return respondError(webview, 'nova:secrets:set', requestId, result.code, result.message);
    }
    return respond(webview, 'nova:secrets:set', requestId, { success: true, persisted: result.persisted !== false });
  }

  async function handleSecretsGet({ payload, requestId, app, webview }) {
    if (!secretsPermitted(app)) {
      return respondError(webview, 'nova:secrets:get', requestId, 'PERMISSION_DENIED', 'secrets:store permission required');
    }
    const value = AppSecrets.get(app.id, payload?.key);
    return respond(webview, 'nova:secrets:get', requestId, { success: true, value: value });
  }

  async function handleSecretsDelete({ payload, requestId, app, webview }) {
    if (!secretsPermitted(app)) {
      return respondError(webview, 'nova:secrets:delete', requestId, 'PERMISSION_DENIED', 'secrets:store permission required');
    }
    const deleted = AppSecrets.del(app.id, payload?.key);
    return respond(webview, 'nova:secrets:delete', requestId, { success: true, deleted: deleted });
  }

  async function handleSecretsKeys({ requestId, app, webview }) {
    if (!secretsPermitted(app)) {
      return respondError(webview, 'nova:secrets:keys', requestId, 'PERMISSION_DENIED', 'secrets:store permission required');
    }
    return respond(webview, 'nova:secrets:keys', requestId, { success: true, keys: AppSecrets.keys(app.id) });
  }

  async function handleAlarmsGetAll({ requestId, app, webview }) {
    if (!grantedFor(app, 'system:schedule')) {
      return respondError(webview, 'nova:alarms:getAll', requestId, 'PERMISSION_DENIED', 'system:schedule permission required');
    }
    const state = loadAlarmState();
    const record = state.apps[resolveAlarmStorageKey(app.id, state)];
    const alarms = [];
    if (record && record.alarms) {
      for (const [name, alarm] of Object.entries(record.alarms)) {
        alarms.push({ name: name, when: alarm.when ?? null, periodMinutes: alarm.periodMinutes ?? null, scheduledTime: alarm.nextFire });
      }
    }
    return respond(webview, 'nova:alarms:getAll', requestId, { success: true, alarms: alarms });
  }

  // ── Push delivery (push:receive) ───────────────────────────────────────
  // Server-to-app push, the FCM shape: the app's own backend publishes a
  // message to a per-app subscription token, the OS push service relays it
  // to the device over ONE connection the OS holds (never the app — apps
  // get no listen sockets), and the message goes down the delivery ladder:
  //
  //   1. app running            → nova:push:message push into the live sandbox
  //   2. closed + system:background → queue + AppScheduler.requestWake();
  //      the queue flushes right after the woken sandbox's ready handshake,
  //      inside the same bounded wake window as any scheduled wake
  //   3. closed, notification payload (title/body) → the OS displays it
  //      attributed to the app (same sanitizer + per-app notification rate
  //      limit as apps posting their own), and…
  //   4. …the data part is always queued (bounded, flushed after nova:ready
  //      on the next launch, exactly like missed one-shot alarms)
  //
  // Every rung re-checks the push:receive grant and the disabled list, so
  // a revoked or disabled app stops receiving at the door — no sandbox is
  // ever started for a message an app may no longer see. The token
  // registry and the queue persist host-side (localStorage, the same store
  // the alarms and permission manager use) so tokens and undelivered
  // messages survive OS reboots.
  //
  // The server persists up to 64 pending messages per token for seven days
  // and replays them to the host until it acknowledges acceptance. The
  // host's local delivery queue is separately bounded by PUSH_QUEUE_MAX.
  // The register/unregister channels work with the transport fully absent
  // (offline, headless test runs): the token is real and stable, and the
  // delivery ladder can be driven locally regardless.
  const PUSH_STORAGE_KEY = 'nova_app_push';
  const PUSH_DEVICE_ID_KEY = 'nova_push_device_id';
  const PUSH_QUEUE_MAX = 8;
  const PUSH_UNIT_DEADLINE_MS = 10 * 1000;
  const PUSH_TITLE_MAX = 200;
  const PUSH_BODY_MAX = 2000;
  const PUSH_DATA_MAX_BYTES = 4 * 1024;
  const PUSH_ID_MAX = 64;
  const PUSH_BACKOFF_STEPS_MS = [1000, 2000, 5000, 15000];
  const pushUnitRuns = new Map();
  const pushUnitLaunches = new Map();

  function launchPushUnit(app, unit) {
    if (pushUnitRuns.has(app.id) || pushUnitLaunches.has(app.id)) return;
    if (typeof document === 'undefined') return;
    const host = document.getElementById('background-app-host');
    if (!host) {
      log('warn', `Cannot start push unit for ${app.id}: #background-app-host is missing`);
      return;
    }
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;pointer-events:none;';
    host.appendChild(wrapper);
    const launchPromise = Promise.resolve(g.SandboxLifecycleKit.launch(app, wrapper, null, { unitName: unit.name }))
      .then(result => {
        if (!result?.success || !result.sandboxId) {
          wrapper.remove();
          log('warn', `Push unit launch failed for ${app.id}`);
          return;
        }
        const timer = setTimeout(() => {
          pushUnitRuns.delete(app.id);
          g.SandboxLifecycleKit.destroy(result.sandboxId);
          wrapper.remove();
        }, PUSH_UNIT_DEADLINE_MS);
        pushUnitRuns.set(app.id, { sandboxId: result.sandboxId, timer, wrapper });
      })
      .catch(error => {
        wrapper.remove();
        log('warn', `Push unit launch failed for ${app.id}`, { error: error?.message });
      })
      .finally(() => pushUnitLaunches.delete(app.id));
    pushUnitLaunches.set(app.id, launchPromise);
  }

  function loadPushState() {
    const state = sysState();
    if (state && typeof state.push === 'function') {
      try {
        const fromRegistry = state.push();
        if (fromRegistry && typeof fromRegistry === 'object' && fromRegistry.tokens && typeof fromRegistry.tokens === 'object') {
          return fromRegistry;
        }
      } catch (_) { /* fall through to legacy */ }
    }
    try {
      const raw = localStorage.getItem(PUSH_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object' && parsed.tokens && typeof parsed.tokens === 'object') return parsed;
    } catch (_) { /* corrupt state — start clean */ }
    return { version: 1, tokens: {}, queue: {} };
  }

  function savePushState(state) {
    const sys = sysState();
    if (sys && typeof sys.setPush === 'function') {
      try { sys.setPush(state); return; } catch (_) { /* fall through to legacy */ }
    }
    try { localStorage.setItem(PUSH_STORAGE_KEY, JSON.stringify(state)); } catch (_) { /* best-effort */ }
  }

  function pushDeviceId() {
    const sys = sysState();
    if (sys && typeof sys.pushDeviceId === 'function') {
      try {
        const existing = sys.pushDeviceId();
        if (existing && /^[\w-]{8,64}$/.test(existing)) return existing;
      } catch (_) { /* fall through to generation */ }
    }
    try {
      const existing = localStorage.getItem(PUSH_DEVICE_ID_KEY);
      if (existing && /^[\w-]{8,64}$/.test(existing)) return existing;
    } catch (_) { /* fall through to generation */ }
    const fresh = generatePushToken().slice(PUSH_TOKEN_PREFIX_LENGTH);
    let stored = false;
    if (sys && typeof sys.setPushDeviceId === 'function') {
      try { stored = sys.setPushDeviceId(fresh); } catch (_) { stored = false; }
    }
    if (!stored) {
      try { localStorage.setItem(PUSH_DEVICE_ID_KEY, fresh); } catch (_) { /* best-effort */ }
    }
    return fresh;
  }

  function generatePushToken() {
    // SECURITY (2026-11-12 audit, finding M3): push tokens/device ids are
    // bearer credentials for the push subscription surface. Math.random
    // (V8 xorshift128+) is predictable, so a fallback to it for token
    // generation is a forgery hole, not a compatibility shim — the token
    // now fails CLOSED when a CSPRNG is genuinely unavailable.
    // crypto.getRandomValues exists in every Chromium context (secure or
    // not), so this throw is unreachable in practice, and any hypothetical
    // caller that hits it must not receive a guessable token.
    if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
      throw new Error('crypto.getRandomValues unavailable: refusing to generate a predictable push token');
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return 'nps_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const PUSH_TOKEN_PREFIX_LENGTH = 4; // slice('nps_') for device ids

  function normalizePushMessage(raw, appId) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const id = typeof src.id === 'string' && src.id.length >= 1 && src.id.length <= PUSH_ID_MAX
      ? src.id
      : generatePushToken().slice(4);
    const title = typeof src.title === 'string' ? src.title.slice(0, PUSH_TITLE_MAX) : '';
    const body = typeof src.body === 'string' ? src.body.slice(0, PUSH_BODY_MAX) : '';
    let data = null;
    if (src.data != null) {
      try {
        const encoded = JSON.stringify(src.data);
        if (sharedTextEncoder.encode(encoded).byteLength <= PUSH_DATA_MAX_BYTES) data = JSON.parse(encoded);
      } catch (_) { data = null; }
    }
    return {
      appId: appId,
      id: id,
      title: title,
      body: body,
      data: data,
      sentAt: typeof src.sentAt === 'string' ? src.sentAt : new Date().toISOString(),
    };
  }

  function enqueuePushMessage(state, appId, message) {
    if (!state.queue || typeof state.queue !== 'object') state.queue = {};
    if (!Array.isArray(state.queue[appId])) state.queue[appId] = [];
    state.queue[appId].push(message);
    if (state.queue[appId].length > PUSH_QUEUE_MAX) state.queue[appId].splice(0, state.queue[appId].length - PUSH_QUEUE_MAX);
  }

  function appIsPushDisabled(appId) {
    try {
      // Registry-backed (HKNU/apps/disabled) via RegistryPrefs.
      return typeof RegistryPrefs !== 'undefined' && RegistryPrefs.isAppDisabled
        ? RegistryPrefs.isAppDisabled(appId)
        : false;
    } catch (_) { return false; }
  }

  // The OS-attributed notification rung: the same sanitizer and the same
  // per-app rate budget as an app posting its own notification — the user
  // granted push:receive, not "spawn unlimited popups while closed".
  function showPushNotification(appId, message) {
    if (typeof Notify === 'undefined' || typeof Notify.show !== 'function') return false;
    if (!message.title && !message.body) return false;
    if (!checkNotificationRateLimit(appId)) return false;
    const appRecord = (typeof OS !== 'undefined' && OS.apps && OS.apps[appId]) || {};
    try {
      Notify.show(sanitizeNotificationPayload(
        { title: message.title || 'Notification', body: message.body, type: 'info' },
        appRecord.name || appId,
        appId,
      ));
      return true;
    } catch (_) { return false; }
  }

  // The delivery ladder. Always resolves { delivered, how } — delivered is
  // true whenever the message reached the app or a durable bounded queue,
  // false only when the app may not receive at all (no grant, disabled,
  // uninstalled). Never throws.
  function deliverPushMessage(appId, rawMessage) {
    try {
      if (typeof appId !== 'string' || !appId) return { delivered: false, how: 'bad-app-id' };
      if (appIsPushDisabled(appId)) return { delivered: false, how: 'disabled' };
      const app = (typeof AppRegistry !== 'undefined' && AppRegistry.getApp?.(appId))
        || (typeof OS !== 'undefined' && OS.apps?.[appId]);
      if (!app || !pushPermissionGranted(app)) {
        return { delivered: false, how: 'no-grant' };
      }
      const message = normalizePushMessage(rawMessage, appId);

      const pushUnit = pushUnitFor(app);
      if (pushUnit) {
        const unitSandbox = g.SandboxLifecycleKit.liveSandboxForApp(appId, pushUnit.name);
        if (unitSandbox) {
          try {
            respond(unitSandbox.webview, 'nova:push:message', generateRequestId(), message);
            return { delivered: true, how: 'live-unit' };
          } catch (_) { /* queue and relaunch */ }
        }
        const state = loadPushState();
        enqueuePushMessage(state, appId, message);
        savePushState(state);
        launchPushUnit(app, pushUnit);
        return { delivered: true, how: 'unit-queued' };
      }

      // Rung 1 — live sandbox (visible window, else a Tier-2 keep-alive).
      const windowUnit = declaredUnitForRun(app, 'window');
      const sandbox = g.SandboxLifecycleKit.liveSandboxForApp(appId, windowUnit?.name);
      if (sandbox) {
        try {
          respond(sandbox.webview, 'nova:push:message', generateRequestId(), message);
          return { delivered: true, how: 'live' };
        } catch (_) { /* fall through the ladder — a dying sandbox queues */ }
      }

      // Rung 2 — closed but allowed to run brief headless work: queue and
      // request a wake. requestWake uses the same bounded window and
      // teardown as any scheduled wake; whether or not it fires right now,
      // the queue is the durable half of this rung (flushed after
      // nova:ready — next launch at the latest).
      if (grantedForRun(app, 'background', 'system:background')
        && typeof AppScheduler !== 'undefined' && typeof AppScheduler.requestWake === 'function') {
        const state = loadPushState();
        enqueuePushMessage(state, appId, message);
        savePushState(state);
        let woke = false;
        try { woke = AppScheduler.requestWake(appId); } catch (_) { woke = false; }
        return { delivered: true, how: woke ? 'wake-queued' : 'queued' };
      }

      // Rung 3+4 — closed and not wakeable: show the notification payload
      // attributed to the app (if any), and queue the data part.
      const notified = showPushNotification(appId, message);
      const state = loadPushState();
      enqueuePushMessage(state, appId, message);
      savePushState(state);
      return { delivered: true, how: notified ? 'notified-queued' : 'queued' };
    } catch (_) {
      return { delivered: false, how: 'error' };
    }
  }

  // Flush the bounded queue into a just-ready sandbox — called from the
  // post-nova:ready block below, alongside the alarm and share flushes.
  // On a mid-flush failure (sandbox dying under us) the undelivered tail
  // goes back to the FRONT of the queue, bounded again, so ordering is
  // preserved for the next attempt.
  function flushPushQueue(appId, webview, unitName) {
    const app = (typeof AppRegistry !== 'undefined' && AppRegistry.getApp?.(appId))
      || (typeof OS !== 'undefined' && OS.apps?.[appId]);
    if (!app || !pushPermissionGranted(app)) return;
    const receiverUnit = pushUnitFor(app) || declaredUnitForRun(app, 'window');
    if (receiverUnit && receiverUnit.name !== unitName) return;
    const state = loadPushState();
    const record = state.queue ? state.queue[appId] : null;
    if (!Array.isArray(record) || !record.length) return;
    const pending = record.splice(0, record.length);
    try { savePushState(state); } catch (_) { /* best-effort */ }
    let failedAt = -1;
    for (let i = 0; i < pending.length; i++) {
      try {
        respond(webview, 'nova:push:message', generateRequestId(), Object.assign({}, pending[i], { queued: true }));
      } catch (_) { failedAt = i; break; }
    }
    if (failedAt >= 0) {
      const remaining = pending.slice(failedAt);
      const state2 = loadPushState();
      if (!state2.queue || typeof state2.queue !== 'object') state2.queue = {};
      state2.queue[appId] = remaining
        .concat(Array.isArray(state2.queue[appId]) ? state2.queue[appId] : [])
        .slice(-PUSH_QUEUE_MAX);
      savePushState(state2);
    }
  }

  // ── Push transport (host-side SSE client) ─────────────────────────────
  // One connection per device, held by the OS, not by any app. Connects
  // only while at least one installed, enabled app holds push:receive,
  // re-subscribes the token set on every (re)connect, and backs off
  // geometrically on failures. Every branch is defensive: this module must
  // work with fetch, location, and Notify all absent (headless test runs,
  // offline devices) — delivery-ladder and token lifecycle come first.
  let pushStreamAbort = null;
  let pushReconnectTimer = null;
  let pushReconnectStep = 0;
  let pushSubscriptionsDirty = true;

  function pushPermissionHolders() {
    if (typeof OS === 'undefined' || !OS.apps) return [];
    if (typeof AppPermissionManager === 'undefined') return [];
    let disabled = [];
    try { disabled = (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.disabledApps) ? RegistryPrefs.disabledApps() : []; } catch (_) { disabled = []; }
    return Object.values(OS.apps).filter((app) => app && app.id
      && !(Array.isArray(disabled) && disabled.includes(app.id))
      && pushPermissionGranted(app));
  }

  function pushTransportAvailable() {
    return typeof fetch === 'function' && typeof window !== 'undefined' && !!window.location;
  }

  // Push the current token set to the server: one { token, appId } entry
  // for every app that STILL holds the grant. The trusted host supplies
  // the appId, so a backend publishing to a token can never address a
  // different app than the one that registered it. Prunes
  // revoked/uninstalled apps' tokens as a side effect — the server's
  // token→device map is rebuilt from this on every reconnect, so a
  // restart anywhere heals itself.
  async function syncPushSubscriptions(force = false) {
    if (!force && !pushSubscriptionsDirty) return true;
    try {
      const holders = pushPermissionHolders();
      const state = loadPushState();
      const subscriptions = holders
        .map((app) => (state.tokens[app.id] ? { token: state.tokens[app.id].token, appId: app.id } : null))
        .filter(Boolean);
      const response = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: pushDeviceId(), subscriptions: subscriptions }),
      });
      if (!response?.ok) throw new Error(`server returned HTTP ${response?.status ?? 'unknown'}`);
      const result = await response.json();
      if (result?.ok !== true || result.subscribed !== subscriptions.length) {
        throw new Error('server did not confirm every push subscription');
      }
      pushSubscriptionsDirty = false;
      return true;
    } catch (error) {
      pushSubscriptionsDirty = true;
      console.warn('[Push] Subscription sync failed; it will retry on the next registration or stream reconnect:', error?.message || error);
      return false;
    }
  }

  function schedulePushReconnect() {
    if (pushReconnectTimer) return;
    const delay = PUSH_BACKOFF_STEPS_MS[Math.min(pushReconnectStep, PUSH_BACKOFF_STEPS_MS.length - 1)];
    pushReconnectStep += 1;
    pushReconnectTimer = setTimeout(() => {
      pushReconnectTimer = null;
      ensurePushConnection();
    }, delay);
    if (typeof pushReconnectTimer === 'object' && pushReconnectTimer !== null && typeof pushReconnectTimer.unref === 'function') pushReconnectTimer.unref();
  }

  async function acknowledgePushDelivery(deliveryId) {
    try {
      const response = await fetch('/api/push/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: pushDeviceId(), deliveryId }),
      });
      if (!response.ok) log('warn', `Push acknowledgement failed (${response.status})`);
    } catch (error) {
      log('warn', 'Push acknowledgement failed', { error: error?.message });
    }
  }

  async function pushStreamLoop() {
    // Hold the controller this loop owns so a replaced/aborted connection
    // never clobbers a newer one's state on its way out.
    const controller = pushStreamAbort;
    while (controller && !controller.aborted) {
      let res = null;
      try {
        // system-fetch (OS UI context) signs same-origin /api/ GETs; in
        // environments without it this is a plain fetch and the server's
        // trust check will simply refuse — treated like any other failure.
        res = await fetch('/api/push/stream?deviceId=' + encodeURIComponent(pushDeviceId()), {
          signal: controller.signal,
          headers: { Accept: 'text/event-stream' },
        });
      } catch (_) { res = null; }
      if (!res || !res.ok || !res.body) {
        if (pushStreamAbort === controller) pushStreamAbort = null;
        schedulePushReconnect();
        return;
      }

      pushReconnectStep = 0;
      syncPushSubscriptions(true);
      // Drain replay happens server-side at attach; parse the event stream.
      try {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (controller && !controller.aborted) {
          let chunk = null;
          try { chunk = await reader.read(); } catch (_) { chunk = { done: true }; }
          if (chunk.done || !chunk.value) break;
          buffer += decoder.decode(chunk.value, { stream: true });
          let sep;
          while ((sep = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            for (const line of frame.split('\n')) {
              if (!line.startsWith('data: ')) continue;
              try {
                const evt = JSON.parse(line.slice(6));
                if (evt && evt.appId) {
                  const outcome = deliverPushMessage(evt.appId, evt);
                  if (typeof evt.deliveryId === 'string' && outcome.how !== 'error') {
                    acknowledgePushDelivery(evt.deliveryId);
                  }
                }
              } catch (_) { /* malformed frame — skip */ }
            }
          }
        }
        try { reader.cancel?.(); } catch (_) { /* closing anyway */ }
      } catch (_) { /* fall out to reconnect */ }
      if (pushStreamAbort === controller) pushStreamAbort = null;
      schedulePushReconnect();
      return;
    }
  }

  function ensurePushConnection() {
    if (!pushTransportAvailable()) return;
    const holders = pushPermissionHolders();
    if (!holders.length) {
      if (pushStreamAbort) { try { pushStreamAbort.abort(); } catch (_) {} pushStreamAbort = null; }
      return;
    }
    if (pushStreamAbort) {
      // Already connected — but the token set may have changed.
      if (pushSubscriptionsDirty) syncPushSubscriptions();
      return;
    }
    pushStreamAbort = new AbortController();
    pushStreamLoop();
  }

  async function handlePushRegister({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'push:receive')) {
      return respondError(webview, 'nova:push:register', requestId, 'PERMISSION_DENIED', 'push:receive permission required');
    }
    const state = loadPushState();
    if (!state.tokens || typeof state.tokens !== 'object') state.tokens = {};
    if (!state.queue || typeof state.queue !== 'object') state.queue = {};
    const existing = state.tokens[app.id];
    const record = existing && /^nps_[0-9a-f]{32}$/.test(existing.token)
      ? existing
      : { token: generatePushToken(), createdAt: new Date().toISOString() };
    const replaced = !!existing && existing !== record;
    state.tokens[app.id] = record;
    savePushState(state);
    // Connection may not exist yet (first registrant boots it); the sync
    // marks the token set dirty even when it can't run right now.
    pushSubscriptionsDirty = true;
    const subscribed = await syncPushSubscriptions(true);
    ensurePushConnection();
    let endpoint = '/api/push/publish';
    try { endpoint = new URL('/api/push/publish', window.location.href).toString(); } catch (_) { /* relative path is fine */ }
    const queued = Array.isArray(state.queue[app.id]) ? state.queue[app.id].length : 0;
    return respond(webview, 'nova:push:register', requestId, {
      success: true,
      token: record.token,
      endpoint: endpoint,
      queued: queued,
      replaced: replaced,
      subscribed: subscribed,
    });
  }

  async function handlePushUnregister({ requestId, app, webview }) {
    if (!grantedFor(app, 'push:receive')) {
      return respondError(webview, 'nova:push:unregister', requestId, 'PERMISSION_DENIED', 'push:receive permission required');
    }
    const state = loadPushState();
    const had = !!(state.tokens && Object.prototype.hasOwnProperty.call(state.tokens, app.id));
    if (had) delete state.tokens[app.id];
    // Unregistering stops the surface entirely: the queue is dropped too.
    // Messages published after this point fail the grant check at the
    // delivery ladder anyway — nothing new can queue behind this flush.
    if (state.queue && Object.prototype.hasOwnProperty.call(state.queue, app.id)) delete state.queue[app.id];
    savePushState(state);
    pushSubscriptionsDirty = true;
    await syncPushSubscriptions(true);
    ensurePushConnection();
    return respond(webview, 'nova:push:unregister', requestId, { success: true, removed: had });
  }

  // Rebuild the connection once the host module is live — deferred like
  // the alarm bootstrap so a module load inside a test harness never
  // opens anything before state exists. No-op wherever fetch is absent.
  if (typeof setTimeout === 'function') {
    const pushBootTimer = setTimeout(ensurePushConnection, 0);
    if (pushBootTimer && typeof pushBootTimer.unref === 'function') pushBootTimer.unref();
  }

  const PUBLIC_APPEARANCE_SETTING_KEYS = new Set(['theme', 'accentColor', 'highContrast', 'reduceMotion', 'removeTransparency', 'novaStyle']);
  const PUBLIC_APPEARANCE_FIELDS = new Set(['theme', 'accentColor', 'highContrast', 'reduceMotion', 'transparentSurfaces', 'novaStyle']);
  const PUBLIC_THEMES = new Set(['nova-dark', 'nova-light', 'nord', 'dracula', 'catppuccin', 'tokyo-night', 'gruvbox']);
  const appearanceSetRateLimits = new Map();

  // Theme variables guests may read (os.nova-ui maps these to --nova-*).
  // Values are read back from the host root so accent and high-contrast
  // overrides are included without duplicating the palettes in shell-ui.
  const PUBLIC_APPEARANCE_TOKEN_VARS = Object.freeze([
    '--bg-base', '--bg-elevated', '--bg-sunken', '--bg-hover',
    '--text-primary', '--text-secondary', '--text-muted',
    '--text-danger', '--text-success', '--text-warning', '--text-on-accent',
    '--accent', '--accent-hover', '--accent-muted',
    '--border-subtle', '--border-default', '--border-strong',
    '--r-sm', '--r-md', '--r-lg', '--r-xs',
    '--shadow-sm', '--shadow-md', '--shadow-lg',
    '--font-ui', '--font-mono', '--font-size', '--t-fast', '--t-normal',
  ]);

  function readAppearanceTokens() {
    if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return {};
    const computed = getComputedStyle(document.documentElement);
    const tokens = {};
    for (const name of PUBLIC_APPEARANCE_TOKEN_VARS) {
      const value = computed.getPropertyValue(name).trim();
      if (value) tokens[name] = value;
    }
    if (computed.colorScheme) tokens['color-scheme'] = computed.colorScheme;
    return tokens;
  }

  function getPublicAppearance() {
    const settings = OS?.settings;
    return {
      theme: settings?.get?.('theme') || 'nova-dark',
      accentColor: settings?.get?.('accentColor') || null,
      highContrast: settings?.get?.('highContrast') === true,
      reduceMotion: settings?.get?.('reduceMotion') === true,
      transparentSurfaces: settings?.get?.('removeTransparency') !== true,
      novaStyle: settings?.get?.('novaStyle') === 'flat' ? 'flat' : 'default',
      tokens: readAppearanceTokens(),
    };
  }

  async function handleAppearanceGet({ requestId, webview }) {
    if (!OS?.settings?.get) {
      return respondError(webview, 'nova:appearance:get', requestId, 'UNAVAILABLE', 'Appearance settings are not available');
    }
    return respond(webview, 'nova:appearance:get', requestId, getPublicAppearance());
  }

  async function handleAppearanceSet({ payload, requestId, app, webview }) {
    if (typeof OS?.settings?.set !== 'function') {
      return respondError(webview, 'nova:appearance:set', requestId, 'UNAVAILABLE', 'Appearance settings are not available');
    }
    const patch = payload?.appearance;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return respondError(webview, 'nova:appearance:set', requestId, 'INVALID_ARGS', 'appearance must be an object of supported appearance preferences');
    }
    const entries = Object.entries(patch);
    if (!entries.length || entries.some(([key]) => !PUBLIC_APPEARANCE_FIELDS.has(key))) {
      return respondError(webview, 'nova:appearance:set', requestId, 'INVALID_ARGS', 'Only theme, accentColor, highContrast, reduceMotion, transparentSurfaces, and novaStyle can be changed');
    }
    const now = Date.now();
    const recentUpdates = (appearanceSetRateLimits.get(app.id) || []).filter(time => time > now - 60_000);
    if (recentUpdates.length >= 10) {
      appearanceSetRateLimits.set(app.id, recentUpdates);
      return respondError(webview, 'nova:appearance:set', requestId, 'RATE_LIMITED', 'Max 10 appearance updates per minute');
    }
    for (const [key, value] of entries) {
      const valid = key === 'theme'
        ? PUBLIC_THEMES.has(value)
        : key === 'accentColor'
          ? value === null || (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value))
          : key === 'novaStyle'
            ? value === 'default' || value === 'flat'
            : typeof value === 'boolean';
      if (!valid) {
        return respondError(webview, 'nova:appearance:set', requestId, 'INVALID_ARGS', `Invalid value for appearance setting '${key}'`);
      }
    }
    for (const [key, value] of entries) {
      const settingKey = key === 'transparentSurfaces' ? 'removeTransparency' : key;
      const settingValue = key === 'transparentSurfaces' ? !value : value;
      if (OS.settings.set(settingKey, settingValue) === false) {
        return respondError(webview, 'nova:appearance:set', requestId, 'POLICY_BLOCKED', `Appearance setting '${key}' is blocked by system policy`);
      }
    }
    recentUpdates.push(now);
    appearanceSetRateLimits.set(app.id, recentUpdates);
    return respond(webview, 'nova:appearance:set', requestId, { success: true, appearance: getPublicAppearance() });
  }

  async function handleAppearanceSubscribe({ requestId, webview, sandbox }) {
    if (!OS?.events?.on || !sandbox) {
      return respondError(webview, 'nova:appearance:subscribe', requestId, 'UNAVAILABLE', 'Appearance change events are not available');
    }
    if (sandbox.appearanceSubscription) {
      return respondError(webview, 'nova:appearance:subscribe', requestId, 'ALREADY_SUBSCRIBED', 'Already subscribed to appearance changes');
    }
    const handler = change => {
      if (!PUBLIC_APPEARANCE_SETTING_KEYS.has(change?.key)) return;
      // Tokens come from the host root, which the shell updates in its own
      // settings:changed listener. Read after this tick so we never see the
      // previous theme regardless of listener order.
      setTimeout(() => {
        if (sandbox.appearanceSubscription) {
          respond(webview, 'nova:appearance:changed:event', generateRequestId(), getPublicAppearance());
        }
      }, 0);
    };
    OS.events.on('settings:changed', handler);
    sandbox.appearanceSubscription = () => OS.events.off?.('settings:changed', handler);
    return respond(webview, 'nova:appearance:subscribe', requestId, { success: true, appearance: getPublicAppearance() });
  }

  async function handleAppearanceUnsubscribe({ requestId, webview, sandbox }) {
    sandbox?.appearanceSubscription?.();
    if (sandbox) sandbox.appearanceSubscription = null;
    return respond(webview, 'nova:appearance:unsubscribe', requestId, { success: true });
  }

  // Ready handshake

  async function handleReady({ requestId, app, webview }) {
    if (!app) {
      return respondError(webview, 'nova:ready', requestId, 'UNAVAILABLE', 'No app context for ready handshake');
    }
    const mgr = typeof AppPermissionManager !== 'undefined' ? AppPermissionManager : null;
    const appPerms = app.permissions || [];
    const appOptional = app.optionalPermissions || [];
    const granted = mgr ? appPerms.filter(p => grantedFor(app, p)) : appPerms;
    const optionalGranted = mgr ? appOptional.filter(p => grantedFor(app, p)) : appOptional;
    let readySandbox = null;
    for (const sandbox of activeSandboxes.values()) {
      if (sandbox.webview === webview) {
        sandbox.ready = true;
        readySandbox = sandbox;
        break;
      }
    }
    const payload = {
      success: true,
      appId: app.id,
      permissions: granted,
      optionalPermissions: optionalGranted,
      osVersion: OS?.version,
      securityPatch: OS?.securityPatch,
      // System-bundled apps legitimately need the same OS identity that the
      // host UI uses (for example Terminal's `whoami`, prompt, and `$USER`).
      // A webview is a separate JS realm, so it cannot read the host `OS`
      // object directly. Expose the username through the authenticated ready
      // handshake instead of leaving the guest-side compatibility facade at
      // its fallback value of `user`. Non-system apps do not receive it.
      // SECURITY (2026-11-15 audit, finding H4, defense in depth): require
      // the full identity triple, not the bare (manifest-forgeable) system
      // flag — same posture as regWriteDeniedReason's HKNS gate.
      username: (app.system === true && app.verified === true
        && app.signer === 'NovaByte System' && app.manifest?.system === true)
        ? OS?.username : undefined,
    };
    // Some apps (see the capability shim / createDefaultAppShell) read the
    // handshake fields directly off the top-level response object rather
    // than through the generic `result` wrapper. The guest-side shim's
    // inbox poller merges `result` fields onto the top level of what it
    // hands back to app code, so a single respond() call covers both
    // shapes — no separate legacy send needed.
    respond(webview, 'nova:ready', requestId, payload);
    if (readySandbox?.pendingBackgroundWakes?.length) {
      const queuedWakes = readySandbox.pendingBackgroundWakes.splice(0);
      for (const wake of queuedWakes) {
        respond(webview, 'nova:background:wake', generateRequestId(), wake.payload);
        window.AppScheduler?._markWakeDelivered?.(readySandbox.sandboxId);
      }
    }

    // One-shot alarms that fired while the app was fully closed are
    // delivered right after the ready handshake — the app is up, its
    // listeners can register. Bounded by ALARMS_QUEUE_MAX at enqueue time.
    try {
      if (grantedFor(app, 'system:schedule')) {
        const alarmState = loadAlarmState();
        // fireAlarm queues under the owner-scoped storage key; reading the
        // bare app id never found those, so one-shot alarms that fired while
        // the app was closed stayed queued forever.
        const alarmRecord = alarmState.apps[resolveAlarmStorageKey(app.id, alarmState)];
        if (alarmRecord && Array.isArray(alarmRecord.queue) && alarmRecord.queue.length) {
          const pending = alarmRecord.queue.splice(0, alarmRecord.queue.length);
          saveAlarmState(alarmState);
          for (const queued of pending) {
            respond(webview, 'nova:background:alarm', generateRequestId(), {
              name: queued.name,
              alarm: { name: queued.name, when: null, periodMinutes: null, scheduledTime: queued.scheduledTime },
              firedAt: queued.firedAt,
              queued: true,
            });
          }
        }
      }
    } catch (_) { /* best-effort delivery */ }

    // Tray menu choices made while the app was closed (the icon outlives the
    // app; a click on it opened the app) are delivered the same way, right
    // after the app's listeners can register.
    try { g.SandboxHostServicesKit?.flushPendingTrayActions?.(app, webview, readySandbox); } catch (_) { /* best-effort delivery */ }

    // Inbound shares queued while this app was closed (share-target picks
    // with no live sandbox) — delivered right after ready, like alarms.
    const windowUnit = declaredUnitForRun(app, 'window');
    const isWindowUnit = !hasNxfDeclaration(app) || app.unit === windowUnit?.name;
    if (isWindowUnit && grantedFor(app, 'system:share-target')) {
      try { flushShareInboundQueue(app.id, webview); } catch (_) { /* best-effort */ }
    }

    // Push messages queued while this app was fully closed (delivery
    // ladder rungs 2 and 4) — delivered right after ready, same bounded
    // semantics as the missed-alarm flush above.
    try { flushPushQueue(app.id, webview, app.unit); } catch (_) { /* best-effort */ }
  }

  // Audit: eval
  //
  // Sent by the capability shim whenever an app calls eval(). Historically
  // this only logged, since the CSP allowed 'unsafe-eval' by design — but
  // 'unsafe-eval' has since been removed from RELAXED_CSP_META (see that
  // constant below), so the browser now blocks eval()/new Function() before
  // this handler would ever fire from a real call. This audit path is kept
  // for observability/back-compat only; it does not mean eval is permitted.
  // The shim uses fire-and-forget for this so it doesn't wait on a response,
  // but we send one anyway so any caller using the regular ipc() path
  // (rather than ipcFireAndForget) gets an ack instead of timing out after
  // 30 seconds.

  async function handleAuditEval({ app, payload, requestId, webview }) {
    const appName = app?.name || app?.id || 'unknown';
    const appId = app?.id || 'unknown';
    log('warn', `${appName} called eval():`, payload?.preview);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({
        app: 'AppSandbox',
        category: 'security',
        severity: 'warn',
        message: `${appName} called eval()`,
        data: { appId, preview: payload?.preview },
      });
    }
    return respond(webview, 'nova:audit:eval', requestId, { success: true });
  }

  // Handler table
  //
  // Maps API type strings to their handler functions. Using a table instead
  // of a long if/else chain makes the dispatch O(1) and lets new APIs be
  // added by appending a single entry.

  // These implementations are host-only Settings/Clock functionality, not
  // capabilities for arbitrary package code. Keep them out of the generic
  // guest handler table and explicitly reject them at dispatch time so an
  // accidental future registration cannot silently expose system-wide state.
  const GUEST_FORBIDDEN_IPC_APIS = new Set([
    'nova:system:permissions:list', 'nova:system:permissions:set', 'nova:system:permissions:reset',
    'nova:system:data:backup', 'nova:system:data:restore', 'nova:system:dialog',
    'nova:system:developer-mode:confirm', 'nova:system:boot-recovery', 'nova:system:data:clear',
    'nova:system:default-apps:get', 'nova:system:default-apps:choose', 'nova:system:default-apps:set',
    'nova:system:storage:estimate',
    'nova:system:admin-mode:get', 'nova:system:admin-mode:set',
    'nova:system:preferences:get', 'nova:system:preferences:set',
    'nova:clock:state:get', 'nova:clock:state:persist', 'nova:clock:alarms:get',
    'nova:clock:alarms:set', 'nova:clock:alarm:dialog', 'nova:clock:timer:set-preset',
    'nova:clock:timer:start', 'nova:clock:timer:pause', 'nova:clock:timer:restart',
    'nova:clock:timer:reset', 'nova:clock:stopwatch:start', 'nova:clock:stopwatch:pause',
    'nova:clock:stopwatch:reset', 'nova:clock:stopwatch:lap',
    // Session machinery is host-only, exactly like nova:admin — no app may
    // drive login/logout/switch/reverify. Host code calls the SessionManager
    // service directly (trusted OS page realm), never this IPC bridge.
    'nova:auth:login', 'nova:auth:logout', 'nova:auth:lock', 'nova:auth:unlock',
    'nova:auth:reverify', 'nova:auth:switch', 'nova:auth:suspend',
    'nova:auth:resume', 'nova:auth:setup',
  ]);

  const API_HANDLERS = {
    get 'nova:nested-webview'() { return g.SandboxWebviewKit.handleNestedWebview; },
    'nova:context-menu:show': handleContextMenuShow,
    'nova:context-menu:hide': handleContextMenuHide,
    'nova:overlay:show': handleOverlayShow,
    'nova:overlay:hide': handleOverlayHide,
    get 'nova:files:open'() { return g.SandboxStorageKit.handleScopedFileOpen; },
    get 'nova:files:save'() { return g.SandboxStorageKit.handleScopedFileSave; },
    'nova:share': handleShare,
    'nova:appearance:get': handleAppearanceGet,
    'nova:appearance:set': handleAppearanceSet,
    'nova:appearance:subscribe': handleAppearanceSubscribe,
    'nova:appearance:unsubscribe': handleAppearanceUnsubscribe,
    get 'nova:fs:read'() { return g.SandboxStorageKit.handleFsRead; },
    get 'nova:fs:write'() { return g.SandboxStorageKit.handleFsWrite; },
    get 'nova:fs:watch'() { return g.SandboxStorageKit.handleFsWatch; },
    get 'nova:fs:unwatch'() { return g.SandboxStorageKit.handleFsUnwatch; },
    'nova:alarms:create': handleAlarmsCreate,
    'nova:alarms:clear': handleAlarmsClear,
    'nova:alarms:getAll': handleAlarmsGetAll,
    'nova:push:register': handlePushRegister,
    'nova:push:unregister': handlePushUnregister,
    'nova:secrets:set': handleSecretsSet,
    'nova:secrets:get': handleSecretsGet,
    'nova:secrets:delete': handleSecretsDelete,
    'nova:secrets:keys': handleSecretsKeys,
    get 'nova:fs:delete'() { return g.SandboxStorageKit.handleFsDelete; },
    get 'nova:fs:list'() { return g.SandboxStorageKit.handleFsList; },
    get 'nova:media:query'() { return g.SandboxStorageKit.handleMediaQuery; },
    get 'nova:fs:mkdir'() { return g.SandboxStorageKit.handleFsMkdir; },
    get 'nova:fs:stat'() { return g.SandboxStorageKit.handleFsStat; },
    get 'nova:fs:rename'() { return g.SandboxStorageKit.handleFsRename; },
    get 'nova:fs:move'() { return g.SandboxStorageKit.handleFsMove; },
    'nova:notifications:show': handleNotificationsShow,
    'nova:notifications:clear': handleNotificationsClear,
    'nova:notifications:post': handleNotificationsPost,
    'nova:notifications:createChannel': handleNotificationsCreateChannel,
    'nova:notifications:cancel': handleNotificationsCancel,
    'nova:notifications:cancelAll': handleNotificationsCancelAll,
    'nova:notifications:consumeActions': handleNotificationsConsumeActions,
    'nova:settings:get': handleSettingsGet,
    'nova:settings:set': handleSettingsSet,
    'nova:wallpaper:set': handleWallpaperSet,
    'nova:reg:get': handleRegGet,
    'nova:reg:set': handleRegSet,
    'nova:reg:delete': handleRegDelete,
    'nova:reg:list': handleRegList,
    'nova:reg:export': handleRegExport,
    'nova:reg:import': handleRegImport,
    get 'nova:vpn:register'() { return g.SandboxVpnKit.handleVpnRegister; },
    get 'nova:vpn:remove'() { return g.SandboxVpnKit.handleVpnRemove; },
    get 'nova:vpn:status'() { return g.SandboxVpnKit.handleVpnStatus; },
    'nova:request-permission': handleRequestPermission,
    'nova:permission-rate-limited': handlePermissionRateLimited,
    'nova:window:close': handleWindowClose,
    'nova:window:minimize': handleWindowMinimize,
    'nova:window:maximize': handleWindowMaximize,
    'nova:window:setTitle': handleWindowSetTitle,
    'nova:window:resize': handleWindowResize,
    'nova:window:getState': handleWindowGetState,
    'nova:permissions:query': handlePermissionsQuery,
    'nova:clipboard:read': handleClipboardRead,
    'nova:clipboard:write': handleClipboardWrite,
    'nova:app:launch': handleAppLaunch,
    'nova:ipc:register': handleAppIpcRegister,
    'nova:ipc:unregister': handleAppIpcUnregister,
    'nova:ipc:invoke': handleAppIpcInvoke,
    'nova:ipc:reply': handleAppIpcReply,
    'nova:ipc:broadcast:subscribe': handleAppIpcBroadcastSubscribe,
    'nova:ipc:broadcast:unsubscribe': handleAppIpcBroadcastUnsubscribe,
    'nova:ipc:broadcast': handleAppIpcBroadcast,
    'nova:email:open-link': handleEmailOpenLink,
    'nova:open-url': handleOpenUrl,
    'nova:open-with': handleOpenWith,
    'nova:app:requestDefault': handleAppRequestDefault,
    'nova:app:openDefaultAppsSettings': handleOpenDefaultAppsSettings,
    'nova:home:openDefaultAppsSettings': handleHomeOpenDefaultAppsSettings,
    'nova:home:apps:list': handleHomeAppsList,
    'nova:home:apps:launch': handleHomeAppsLaunch,
    'nova:app:info': handleAppInfo,
    'nova:app:list': handleAppList,
    'nova:app:install': handleAppInstall,
    'nova:app:uninstall': handleAppUninstall,
    'nova:admin:audit': handleAdminAudit,
    'nova:admin:system': handleAdminSystem,
    'nova:admin:users': handleAdminUsers,
    'nova:admin:apps': handleAdminApps,
    'nova:mail:read': handleMailRead,
    'nova:mail:write': handleMailWrite,
    'nova:mail:session': handleMailSession,
    'nova:mail:send': handleMailSend,
    'nova:mail:delete': handleMailDelete,
    'nova:events:subscribe': handleEventsSubscribe,
    'nova:events:unsubscribe': handleEventsUnsubscribe,
    'nova:background:wake-done': handleBackgroundWakeDone,
    'nova:background:stay-alive': handleBackgroundStayAlive,
    get 'nova:net:fetch'() { return g.SandboxNetworkKit.handleNetFetch; },
    get 'nova:net:websocket'() { return g.SandboxNetworkKit.handleNetWebsocket; },
    get 'nova:net:ws:send'() { return g.SandboxNetworkKit.handleNetWsSend; },
    get 'nova:net:ws:close'() { return g.SandboxNetworkKit.handleNetWsClose; },
    get 'nova:storage:get'() { return g.SandboxStorageKit.handleStorageGet; },
    get 'nova:storage:set'() { return g.SandboxStorageKit.handleStorageSet; },
    get 'nova:storage:delete'() { return g.SandboxStorageKit.handleStorageDelete; },
    get 'nova:storage:clear'() { return g.SandboxStorageKit.handleStorageClear; },
    get 'nova:storage:keys'() { return g.SandboxStorageKit.handleStorageKeys; },
    get 'nova:storage:usage'() { return g.SandboxStorageKit.handleStorageUsage; },
    get 'nova:data:export'() { return g.SandboxStorageKit.handleDataExport; },
    get 'nova:data:import'() { return g.SandboxStorageKit.handleDataImport; },
    get 'nova:data:backup'() { return g.SandboxStorageKit.handleDataBackup; },
    get 'nova:data:restore'() { return g.SandboxStorageKit.handleDataRestore; },
    'nova:device:geolocation': handleDeviceGeolocation,
    'nova:device:camera': handleDeviceCamera,
    'nova:device:microphone': handleDeviceMicrophone,
    'nova:speech:start': handleSpeechStart,
    'nova:speech:stop': handleSpeechStop,
    'nova:tts:voices': handleTtsVoices,
    'nova:tts:speak': handleTtsSpeak,
    'nova:tts:cancel': handleTtsCancel,
    'nova:tts:pause': handleTtsPause,
    'nova:calendar:read': handleCalendarRead,
    'nova:calendar:write': handleCalendarWrite,
    'nova:calendar:delete': handleCalendarDelete,
    'nova:contacts:read': handleContactsRead,
    'nova:contacts:write': handleContactsWrite,
    'nova:contacts:delete': handleContactsDelete,
    'nova:system:info': handleSystemInfo,
    'nova:locale:get': handleLocaleGet,
    'nova:badge:set': handleBadgeSet,
    'nova:badge:clear': handleBadgeClear,
    'nova:ready': handleReady,
    get 'nova:dialog:open'() { return g.SandboxStorageKit.handleDialogOpen; },
    get 'nova:dialog:save'() { return g.SandboxStorageKit.handleDialogSave; },
    get 'nova:sysdialog:open'() { return g.SandboxStorageKit.handleSysDialogOpen; },
    get 'nova:sysdialog:save'() { return g.SandboxStorageKit.handleSysDialogSave; },
    'nova:audit:eval': handleAuditEval,
    'nova:download': handleDownload,
    // ── NBOSP 3.1 host services (os.nova-host-services, late-bound getters
    // exactly like the network/vpn/storage kits above) ──────────────────
    // Multi-window & displays (window.multi.v1 / display.v1 — ungated).
    get 'nova:window:create'() { return g.SandboxHostServicesKit.handleWindowCreate; },
    get 'nova:window:setPosition'() { return g.SandboxHostServicesKit.handleWindowSetPosition; },
    // NBOSP 3.2 window controls (ungated — the app's own windows only).
    get 'nova:window:setFullscreen'() { return g.SandboxHostServicesKit.handleWindowSetFullscreen; },
    get 'nova:window:setAlwaysOnTop'() { return g.SandboxHostServicesKit.handleWindowSetAlwaysOnTop; },
    get 'nova:window:setPictureInPicture'() { return g.SandboxHostServicesKit.handleWindowSetPictureInPicture; },
    get 'nova:window:focus'() { return g.SandboxHostServicesKit.handleWindowFocus; },
    get 'nova:window:setPointerLock'() { return g.SandboxHostServicesKit.handleWindowSetPointerLock; },
    get 'nova:display:getAll'() { return g.SandboxHostServicesKit.handleDisplayGetAll; },
    // In-app OS auth verification (auth.v1 — ungated, 5/min).
    get 'nova:auth:verify'() { return g.SandboxHostServicesKit.handleAuthVerify; },
    // Tray (system:tray — tray.v1).
    get 'nova:tray:create'() { return g.SandboxHostServicesKit.handleTrayCreate; },
    get 'nova:tray:update'() { return g.SandboxHostServicesKit.handleTrayUpdate; },
    get 'nova:tray:remove'() { return g.SandboxHostServicesKit.handleTrayRemove; },
    // Global shortcuts (system:shortcuts:global — shortcuts.v1).
    get 'nova:autofill:focus'() { return g.SandboxHostServicesKit.handleAutofillFocus; },
    get 'nova:autofill:blur'() { return g.SandboxHostServicesKit.handleAutofillBlur; },
    get 'nova:autofill:scroll'() { return g.SandboxHostServicesKit.handleAutofillDismiss; },
    get 'nova:autofill:key'() { return g.SandboxHostServicesKit.handleAutofillKey; },
    get 'nova:shortcuts:register'() { return g.SandboxHostServicesKit.handleShortcutsRegister; },
    get 'nova:shortcuts:unregister'() { return g.SandboxHostServicesKit.handleShortcutsUnregister; },
    // Desktop/taskbar widgets (system:widgets — widgets.v1).
    get 'nova:widgets:update'() { return g.SandboxHostServicesKit.handleWidgetsUpdate; },
    get 'nova:widgets:remove'() { return g.SandboxHostServicesKit.handleWidgetsRemove; },
    // Screen capture & system audio loopback pickers.
    get 'nova:media:getDisplayMedia'() { return g.SandboxHostServicesKit.handleMediaGetDisplayMedia; },
    get 'nova:media:getSystemAudio'() { return g.SandboxHostServicesKit.handleMediaGetSystemAudio; },
    // Persisted file handles (fs:persist-handles).
    get 'nova:fs:retainHandle'() { return g.SandboxHostServicesKit.handleFsRetainHandle; },
    get 'nova:fs:listHandles'() { return g.SandboxHostServicesKit.handleFsListHandles; },
    get 'nova:fs:releaseHandle'() { return g.SandboxHostServicesKit.handleFsReleaseHandle; },
    // Trash (fs:trash — trash.v1).
    get 'nova:fs:trash:list'() { return g.SandboxHostServicesKit.handleFsTrashList; },
    get 'nova:fs:trash:restore'() { return g.SandboxHostServicesKit.handleFsTrashRestore; },
    get 'nova:fs:trash:empty'() { return g.SandboxHostServicesKit.handleFsTrashEmpty; },
    // Continuous geolocation + geofencing (device:geolocation:background).
    get 'nova:device:geolocation:watch'() { return g.SandboxHostServicesKit.handleGeoWatch; },
    get 'nova:device:geolocation:unwatch'() { return g.SandboxHostServicesKit.handleGeoUnwatch; },
    get 'nova:device:geolocation:addGeofence'() { return g.SandboxHostServicesKit.handleGeoAddGeofence; },
    get 'nova:device:geolocation:removeGeofence'() { return g.SandboxHostServicesKit.handleGeoRemoveGeofence; },
    // Long-running background tasks (system:background:task — bgTask.v1).
    get 'nova:background:startTask'() { return g.SandboxHostServicesKit.handleBackgroundStartTask; },
    get 'nova:background:stopTask'() { return g.SandboxHostServicesKit.handleBackgroundStopTask; },
    // Autofill broker (system:autofill — autofill.v1).
    get 'nova:autofill:registerProvider'() { return g.SandboxHostServicesKit.handleAutofillRegisterProvider; },
    get 'nova:autofill:reply'() { return g.SandboxHostServicesKit.handleAutofillReply; },
  };

  const ISOLATED_PROCESS_API_TYPES = new Set([
    'nova:ready', 'nova:app:info',
    'nova:fs:read', 'nova:fs:write', 'nova:fs:delete', 'nova:fs:list',
    'nova:media:query',
    'nova:fs:mkdir', 'nova:fs:stat', 'nova:fs:rename', 'nova:fs:move',
    'nova:fs:watch', 'nova:fs:unwatch',
    'nova:alarms:create', 'nova:alarms:clear', 'nova:alarms:getAll',
    'nova:secrets:set', 'nova:secrets:get', 'nova:secrets:delete', 'nova:secrets:keys',
    'nova:storage:get', 'nova:storage:set', 'nova:storage:delete',
    'nova:storage:clear', 'nova:storage:keys', 'nova:storage:usage',
    'nova:data:export', 'nova:data:import', 'nova:data:backup', 'nova:data:restore',
    'nova:settings:get', 'nova:settings:set',
    'nova:appearance:get', 'nova:appearance:set',
    'nova:notifications:show', 'nova:notifications:clear',
    'nova:notifications:post', 'nova:notifications:createChannel',
    'nova:notifications:cancel', 'nova:notifications:cancelAll',
    'nova:notifications:consumeActions',
    'nova:request-permission',
    'nova:clipboard:read', 'nova:clipboard:write',
    'nova:net:fetch',
    'nova:mail:read', 'nova:mail:write', 'nova:mail:session',
    'nova:mail:send', 'nova:mail:delete',
    'nova:calendar:read', 'nova:calendar:write', 'nova:calendar:delete',
    'nova:contacts:read', 'nova:contacts:write', 'nova:contacts:delete',
    'nova:locale:get', 'nova:badge:set', 'nova:badge:clear',
  ]);

  // ---------------------------------------------------------------------------
  // Legacy VFS channel compat (translate-then-enforce).
  //
  // The pre-scoped-storage era exposed the filesystem as nova:vfs:* channels
  // (read/write/delete/list/mkdir/stat/rename/move) backed by vfs:* permission
  // names. Both families were renamed in the fs:* era, so old apps have been
  // failing with UNKNOWN_API (channels) or silently stripped permissions
  // (manifests) ever since. Instead of leaving those apps broken, legacy
  // channel names are translated to their modern counterparts at the IPC
  // front door — BEFORE handler lookup and the MAC policy check — so a legacy
  // call takes exactly the same enforcement path (MAC front door, per-path
  // scoped-storage rules, handler checks) as if the app had dialed the modern
  // channel. There is no alias bypass: translating first is the whole design.
  //
  // Mappings mirror the historical handler table one-for-one (the payload and
  // response shapes of nova:fs:* are backward-compatible with nova:vfs:* —
  // same path/content/stat fields; the modern handlers only ADD fields):
  //   nova:vfs:read → nova:fs:read      nova:vfs:write → nova:fs:write
  //   nova:vfs:delete → nova:fs:delete  nova:vfs:list → nova:fs:list
  //   nova:vfs:mkdir → nova:fs:mkdir    nova:vfs:stat → nova:fs:stat
  //   nova:vfs:rename → nova:fs:rename  nova:vfs:move → nova:fs:move
  // plus the bare vfs:* spellings, and the metadata variants (vfs:metadata
  // was the legacy permission NAME; as a channel intent it maps to the
  // metadata channel nova:fs:stat — the typo'd 'metedata' spelling is
  // aliased too as free insurance: it is not a verified historical channel
  // name, but aliasing it costs two map entries and a package that ever
  // shipped the typo keeps working). There is deliberately NO vfs:access channel
  // alias: vfs:access was only ever a permission, never a channel (it got
  // UNKNOWN_API in the old era as well); AppRegistry translates it to
  // fs:access on the permission side instead (see LEGACY_PERMISSION_ALIASES
  // in app-registry.js).
  //
  // Response transparency note: handlers respond with their own frozen
  // modern type strings (respond(…, 'nova:fs:read', …)), so a legacy caller's
  // response carries type "nova:fs:read", not "nova:vfs:read". That is safe
  // by construction — the guest shim matches responses to callers by
  // requestId, never by type (see buildCapabilityShim), and error envelopes
  // keep the code/message shape legacy apps already read. Documented in
  // NOVAAPP.md ("Legacy vfs compatibility").
  const LEGACY_VFS_CHANNEL_ALIASES = Object.freeze({
    // Historical channel names (nova-prefixed).
    'nova:vfs:read': 'nova:fs:read',
    'nova:vfs:write': 'nova:fs:write',
    'nova:vfs:delete': 'nova:fs:delete',
    'nova:vfs:list': 'nova:fs:list',
    'nova:vfs:mkdir': 'nova:fs:mkdir',
    'nova:vfs:stat': 'nova:fs:stat',
    'nova:vfs:rename': 'nova:fs:rename',
    'nova:vfs:move': 'nova:fs:move',
    // Bare spellings (no nova: prefix) — accepted for the same reason.
    'vfs:read': 'nova:fs:read',
    'vfs:write': 'nova:fs:write',
    'vfs:delete': 'nova:fs:delete',
    'vfs:list': 'nova:fs:list',
    'vfs:mkdir': 'nova:fs:mkdir',
    'vfs:stat': 'nova:fs:stat',
    'vfs:rename': 'nova:fs:rename',
    'vfs:move': 'nova:fs:move',
    // Metadata spellings → the metadata channel.
    'vfs:metadata': 'nova:fs:stat',
    'vfs:metedata': 'nova:fs:stat',
    'nova:vfs:metadata': 'nova:fs:stat',
    'nova:vfs:metedata': 'nova:fs:stat',
  });

  // Resolve a legacy channel name to its modern counterpart. Non-legacy
  // names (including every modern one) pass through unchanged, so the
  // resolution is idempotent and safe to apply at every entry point.
  function resolveLegacyIpcType(type) {
    return Object.prototype.hasOwnProperty.call(LEGACY_VFS_CHANNEL_ALIASES, type)
      ? LEGACY_VFS_CHANNEL_ALIASES[type]
      : type;
  }

  // Dispatch an incoming IPC message to its handler. Catches sync throws and
  // async rejections so a single misbehaving handler can't take down the
  // bridge. Unknown types get an UNKNOWN_API error response.
  async function handleAPICall(rawType, payload, requestId, app, webview, sandbox) {
    // Legacy vfs:* channels resolve to their modern nova:fs:* counterparts
    // before the forbidden-API gate, handler lookup, and the MAC front door
    // (translate-then-enforce — see LEGACY_VFS_CHANNEL_ALIASES above). All
    // enforcement below therefore sees the modern name and applies the
    // identical rules a modern call would get.
    const type = resolveLegacyIpcType(rawType);
    try {
      if (GUEST_FORBIDDEN_IPC_APIS.has(type)) {
        return respondError(webview, type, requestId, 'PERMISSION_DENIED', 'This system capability is only available through trusted OS UI');
      }
      const handler = API_HANDLERS[type];
      if (!handler) {
        return respondError(webview, type, requestId, 'UNKNOWN_API', `Unknown API: ${type}`);
      }
      // MAC front door (NB-MAC): mandatory access control before any handler
      // code runs. Denials keep the PERMISSION_DENIED code handlers would
      // produce, so app-visible behavior is unchanged for seeded rules; the
      // denial is avc-audited in MacPolicy. Permissive domains are audited
      // as would-be denials and passed through to the handler as today.
      const macVerdict = MacPolicy.checkIpc(app, type, payload);
      if (!macVerdict.allowed) {
        const required = macVerdict.rule && macVerdict.rule.length
          ? `requires ${macVerdict.rule.join(' | ')}`
          : 'no policy rule for this endpoint';
        return respondError(webview, type, requestId, 'PERMISSION_DENIED',
          `Blocked by system security policy (MAC): ${required}`);
      }
      await handler({ payload, requestId, app, webview, sandbox });
    } catch (err) {
      // Error.isError (ES2026) is the cross-realm-safe check; fall back to
      // instanceof for older runtimes. Either way, extract a real message
      // string for both the log and the guest-side error response.
      const isError = typeof Error.isError === 'function' ? Error.isError(err) : err instanceof Error;
      const msg = isError ? err.message : String(err);
      log('error', `Error handling ${type}:`, err);
      // Guard against a webview that's been destroyed between the call
      // arriving and an async handler throwing — respond would log a
      // spurious error on top of the real one.
      if (webview && typeof webview.executeScript === 'function') {
        respondError(webview, type, requestId, 'INTERNAL_ERROR', msg || 'Internal error');
      } else if (typeof webview?.__directResponder === 'function') {
        respondError(webview, type, requestId, 'INTERNAL_ERROR', msg || 'Internal error');
      }
    }
  }

  async function dispatchIsolatedProcessRequest({ appId, type, payload, requestId }) {
    if (typeof appId !== 'string' || !appId || typeof type !== 'string' ||
        typeof requestId !== 'string' || !requestId) {
      throw new TypeError('A valid app ID, API type, and request ID are required');
    }
    // Same translate-then-enforce rule as the sandboxed bridge: legacy
    // vfs:* names resolve before the isolated-process allowlist check, so
    // an old app's call gets the identical gate the modern channel gets.
    // The UNAVAILABLE envelope below still echoes the caller's original
    // type, and handleAPICall re-resolves (idempotently) on the way in.
    const resolvedType = resolveLegacyIpcType(type);
    if (!ISOLATED_PROCESS_API_TYPES.has(resolvedType)) {
      return {
        type: `${type}:response`,
        requestId,
        result: null,
        error: { code: 'UNAVAILABLE', message: 'This API is not available to isolated processes' },
      };
    }

    const app = typeof AppRegistry !== 'undefined' ? AppRegistry.getApp(appId) : null;
    if (!app || app.id !== appId || app.revoked || app.tampered) {
      return {
        type: `${type}:response`,
        requestId,
        result: null,
        error: { code: 'APP_UNAVAILABLE', message: 'The installed app is unavailable or revoked' },
      };
    }

    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({
          type: `${type}:response`,
          requestId,
          result: null,
          error: { code: 'TIMEOUT', message: 'The OS API request timed out' },
        });
      }, 30_000);
      const webview = {
        __directResponder(message) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(message);
        },
      };
      const sandbox = {
        appId: app.id,
        webview,
        iframe: webview,
        state: null,
        windowId: null,
        wsConnections: new Map(),
        appIpcEndpoints: new Set(),
        ipcBroadcastActions: new Set(),
        openFile: null,
        homeSurface: false,
      };
      void handleAPICall(type, payload, requestId, app, webview, sandbox);
    });
  }

  // API bridge setup

  // Marker prefix for guest->host IPC messages sent over console.log. Kept
  // deliberately weird/specific so an ordinary page's own console output
  // (or a malicious app trying to guess it) can't accidentally collide.
  // This is the same mechanism NB Browser already uses for its right-click
  // context menu (see browser.js's _CTX_MARKER + 'consolemessage' listener)
  // — a real, confirmed-working <webview> DOM event for guest->host data on
  // this exact NW.js build, unlike window.parent.postMessage which never
  // reaches the host at all (window.parent === window for a <webview>
  // guest; there is no cross-process parent reference to send to).
  const IPC_MARKER = '__NOVA_IPC__:';

  // Wire up the API bridge for a sandbox.
  //
  // Guest -> host: the guest's shim calls console.log(IPC_MARKER + JSON)
  // instead of window.parent.postMessage. The host listens on the
  // webview's own 'consolemessage' DOM event (fired for every console.*
  // call inside that specific guest — this is scoped per-webview-element,
  // not a global listener, so there's no cross-app source-pinning problem
  // to solve at all: only messages from *this* webview ever reach this
  // handler).
  //
  // Host -> guest: unchanged in shape, still via webview.executeScript
  // (see respond()), since that direction already works.
  //
  // Every message off the wire is treated as untrusted input from
  // app-controlled content and validated before it's allowed to reach
  // handleAPICall:
  //   - must parse as JSON matching the exact expected shape
  //   - `type` must be an exact, known key in API_HANDLERS (an allowlist,
  //     not just "starts with the right prefix" — a made-up type is
  //     rejected outright rather than silently reaching a handler)
  //   - `requestId` must be a non-empty string
  //   - payload validation is then left to each individual handler
  //
  // setupAPIBridge returns an array of teardown steps that createSandbox
  // collects alongside the other setup functions. destroy() runs them all.
  function setupAPIBridge(webview, app, sandboxId, sandboxRecord) {
    const teardown = [];
    // System power/lock event producers (system:sleep / system:wake /
    // system:lock bridge off SessionManager's session:* bus events —
    // idempotent, installs once for the whole host).
    g.SandboxHostServicesKit?.ensureSystemEventBridge?.();

    const consoleHandler = (event) => {
      const msg = event?.message;
      if (typeof msg !== 'string' || !msg.startsWith(IPC_MARKER)) return;

      let data;
      try {
        data = JSON.parse(msg.slice(IPC_MARKER.length));
      } catch {
        return; // malformed payload — drop silently, nothing to act on
      }
      if (!data || typeof data !== 'object') return;

      // Note: only {type, requestId} travel over the visible console
      // channel now. The actual payload (which may contain secrets — API
      // keys, auth headers, file bytes) never does; it's pulled back out
      // of the guest's in-memory stash via executeScript below, a
      // host-initiated read that doesn't land in the visible log stream
      // the way console.log broadcasts do.
      const { type, requestId } = data;
      // requestId must be validated BEFORE the type check can answer: an
      // unknown type is answered with UNKNOWN_API, and a response needs a
      // routable requestId to land on. A typeless or id-less message can't
      // be answered at all — dropped as before.
      if (typeof type !== 'string' || !type) return;
      if (typeof requestId !== 'string' || !requestId) return;
      // Legacy vfs:* channel names must resolve BEFORE this membership
      // check, or old apps would be answered UNKNOWN_API right here and
      // never reach handleAPICall's translate-then-enforce path. The
      // UNKNOWN_API answer below still echoes the name the app actually
      // sent, and handleAPICall re-resolves (idempotently) on the way in.
      const resolvedType = resolveLegacyIpcType(type);
      if (!Object.prototype.hasOwnProperty.call(API_HANDLERS, resolvedType) && !GUEST_FORBIDDEN_IPC_APIS.has(resolvedType)) {
        // Unknown endpoint (e.g. a typo'd channel name). Historically this
        // was dropped silently, which left the guest's pending ipc() promise
        // hanging until the bridge timeout — a 30s wait ending in a generic
        // TypeError with no error code. The documented contract (NOVAAPP.md
        // error-code table) says a typo rejects with UNKNOWN_API, so answer
        // it: the guest gets an immediate, code-carrying rejection while the
        // unknown type still never reaches a handler.
        log('warn', `Rejected IPC message with unknown type from ${app?.id || 'unknown app'}: ${type}`);
        return respondError(webview, type, requestId, 'UNKNOWN_API', `Unknown API: ${type}`);
      }

      // Deliberately NOT { mainWorld: true } — window.__novaOutboxPull now
      // lives inside the isolated-world transport script (see
      // buildIsolatedTransportScript), which is also the only realm that
      // could have produced this console.log message in the first place
      // (the guest's own main-world code never touches console.log or
      // __novaOutboxPull directly anymore). executeScript's default
      // (isolated world) is what reaches it.
      const idLiteral = JSON.stringify(requestId);
      // Bail out early if the sandbox has already been destroyed between
      // the consolemessage firing and this host-initiated read landing.
      // Without this guard, handleAPICall would run against a stale
      // webview reference and produce confusing log noise rather than
      // silently dropping the orphaned call.
      if (!activeSandboxes.has(sandboxId)) return;
      webview.executeScript({
        code: `(function(){ var m = window.__novaOutboxPull || {}; var p = m[${idLiteral}]; delete m[${idLiteral}]; return JSON.stringify(p === undefined ? null : p); })()`,
      }, (results) => {
        // Second guard: the executeScript callback is async and may fire
        // after destroy() has torn this sandbox down.
        if (!activeSandboxes.has(sandboxId)) return;
        let payload = null;
        try {
          const raw = Array.isArray(results) ? results[0] : results;
          payload = raw ? JSON.parse(raw) : null;
        } catch (e) {
          log('warn', `Failed to retrieve IPC payload for ${type} from ${app?.id || 'unknown app'}: ${e?.message || e}`);
          return;
        }
        const sandbox = activeSandboxes.get(sandboxId);
        handleAPICall(type, payload, requestId, app, webview, sandbox);
      });
    };

    webview.addEventListener('consolemessage', consoleHandler);
    teardown.push(() => webview.removeEventListener('consolemessage', consoleHandler));

    return () => {
      // Detach OS event subscriptions.
      const subs = eventSubscriptions.get(sandboxId);
      if (subs) {
        for (const [eventName, handler] of subs) {
          try { OS?.events?.off(eventName, handler); } catch { /* best-effort */ }
        }
        subs.clear();
      }
      eventSubscriptions.delete(sandboxId);

      // Close any lingering WebSockets so they don't outlive the sandbox.
      // Use the captured record: destroy() deliberately removes its registry
      // entry before calling cleanup to prevent re-entrant double teardown.
      if (sandboxRecord?.wsConnections) {
        for (const [, wsState] of sandboxRecord.wsConnections) {
          try { wsState.ws.close(1000, 'sandbox closed'); } catch { /* already closed */ }
          try { wsState.dispose?.(); } catch (error) { log('warn', 'VPN WebSocket cleanup failed', error); }
        }
        sandboxRecord.wsConnections.clear();
      }

      // Close any open file dialog so the overlay doesn't linger in the DOM,
      // and restore any other apps' webviews it had hidden to render above
      // them (see showFileDialog's restoreWebviews).
      const dialog = openDialogs.get(sandboxId);
      if (dialog) {
        dialog.overlay.remove();
        dialog.restore?.();
        openDialogs.delete(sandboxId);
      }
      for (const cancelShare of shareDialogs.get(sandboxId) || []) cancelShare();
      shareDialogs.delete(sandboxId);

      // Run the collected teardown steps (listeners removed above).
      for (const fn of teardown) {
        try { fn(); } catch (e) { log('debug', 'teardown step threw', e); }
      }
    };
  }

// Transport for runtime "iframe" apps. The frame element is its own responder:
// respond() already honors __directResponder, so every handler and every pushed
// event reaches the guest without changes. Nothing is dispatched until the
// document echoes the per-launch token, and a navigated or reloaded frame gets a
// fresh port that must authenticate again.
//
// A second port carries a once-a-second ping. The echo comes from the app's own thread,
// so a hung app stops answering. The frame then fires 'nova:unresponsive' (and
// 'nova:responsive' when it recovers) for the lifecycle code to act on.
const IFRAME_PING_INTERVAL_MS = 1000;
const IFRAME_UNRESPONSIVE_AFTER_MS = 5000;

function setupIframeBridge(frame, app, sandboxId, token) {
  let port = null;
  let authed = false;
  let heartbeat = null;
  let unresponsive = false;

  const setUnresponsive = (next) => {
    if (next === unresponsive) return;
    unresponsive = next;
    frame.dispatchEvent(new CustomEvent(next ? 'nova:unresponsive' : 'nova:responsive'));
  };

  const stopHeartbeat = () => {
    if (heartbeat) {
      clearInterval(heartbeat.timer);
      heartbeat.port.onmessage = null;
      try { heartbeat.port.close(); } catch { /* already closed */ }
    }
    heartbeat = null;
    setUnresponsive(false);
  };

  const startHeartbeat = (pingPort) => {
    let lastPong = performance.now();
    let lastTick = lastPong;
    pingPort.onmessage = () => {
      lastPong = performance.now();
      setUnresponsive(false);
    };
    const timer = setInterval(() => {
      const now = performance.now();
      // This timer ran late, so the host was stalled, not the app. Give the app a fresh window.
      if (now - lastTick > IFRAME_PING_INTERVAL_MS * 3) lastPong = now;
      lastTick = now;
      try { pingPort.postMessage(0); } catch { /* port closed */ }
      if (now - lastPong > IFRAME_UNRESPONSIVE_AFTER_MS) setUnresponsive(true);
    }, IFRAME_PING_INTERVAL_MS);
    heartbeat = { port: pingPort, timer };
  };

  const closePort = () => {
    stopHeartbeat();
    if (port) {
      port.onmessage = null;
      try { port.close(); } catch { /* already closed */ }
    }
    port = null;
    authed = false;
  };

  // Same JSON round trip the webview transport applies, so handlers see identical data.
  frame.__directResponder = (message) => {
    if (!port || !authed) return;
    try {
      port.postMessage(JSON.parse(JSON.stringify(message)));
    } catch (e) {
      log('warn', `Failed to deliver ${message?.type} to iframe app ${app?.id || 'unknown'}: ${e?.message || e}`);
    }
  };

  const onPortMessage = (source, data) => {
    if (source !== port || !data || typeof data !== 'object') return;
    if (data.kind === 'hello') {
      if (!authed) authed = typeof data.token === 'string' && data.token === token;
      return;
    }
    if (!authed || data.kind !== 'request') return;
    const { type, requestId } = data;
    if (typeof type !== 'string' || !type) return;
    if (typeof requestId !== 'string' || !requestId) return;
    const resolvedType = resolveLegacyIpcType(type);
    if (!Object.prototype.hasOwnProperty.call(API_HANDLERS, resolvedType) && !GUEST_FORBIDDEN_IPC_APIS.has(resolvedType)) {
      log('warn', `Rejected IPC message with unknown type from ${app?.id || 'unknown app'}: ${type}`);
      return respondError(frame, type, requestId, 'UNKNOWN_API', `Unknown API: ${type}`);
    }
    if (!activeSandboxes.has(sandboxId)) return;
    let payload = null;
    try {
      payload = data.payload === undefined ? null : JSON.parse(JSON.stringify(data.payload));
    } catch {
      return respondError(frame, type, requestId, 'INVALID_PAYLOAD', 'Payload must be JSON-serializable');
    }
    handleAPICall(type, payload, requestId, app, frame, activeSandboxes.get(sandboxId));
  };

  const onLoad = () => {
    closePort();
    const channel = new MessageChannel();
    const ping = new MessageChannel();
    const mine = channel.port1;
    port = mine;
    mine.onmessage = (event) => onPortMessage(mine, event.data);
    try {
      // The sandboxed document has an opaque origin, so '*' is the only usable target.
      frame.contentWindow.postMessage({ nova: 'port' }, '*', [channel.port2, ping.port2]);
      startHeartbeat(ping.port1);
    } catch (e) {
      log('warn', `Could not hand IPC port to iframe app ${app?.id || 'unknown'}: ${e?.message || e}`);
      closePort();
    }
  };
  frame.addEventListener('load', onLoad);

  return () => {
    frame.removeEventListener('load', onLoad);
    closePort();
    delete frame.__directResponder;
  };
}

function _resetIpcState() {
  for (const pending of pendingAppIpcCalls.values()) {
    clearTimeout(pending.timer);
    pending.resolve({ error: 'App IPC state was reset' });
  }
  pendingAppIpcCalls.clear();
  appIpcRateLimits.clear();
  eventSubscriptions.clear();
  openDialogs.clear();
  shareDialogs.clear();
  shareRateLimits.clear();
  notifRateLimitLog.clear();
  crossAppLaunchRateLimits.clear();
  appearanceSetRateLimits.clear();
}

const SandboxIpcKit = {
  ALARMS_MAX_NAME_LEN, ALARMS_MAX_PER_APP, ALARMS_MAX_WHEN_AHEAD_MS, ALARMS_MIN_PERIOD_MINUTES, ALARMS_QUEUE_MAX, ALARMS_STORAGE_KEY, ALLOWED_EVENT_NAMES, ALLOWED_NOTIF_ACTIONS, ALLOWED_NOTIF_ICONS, ALLOWED_NOTIF_TYPES, API_HANDLERS, API_PREFIX, APP_IPC_ACTION_PATTERN, APP_IPC_ENDPOINT_PATTERN, APP_IPC_LEGACY_MAX_PAYLOAD_BYTES, APP_IPC_TIMEOUT_MS, BADGE_COUNT_MAX, BADGE_RATE_MAX, BADGE_TEXT_MAX, CALENDAR_COLORS, CALENDAR_STORE_KEY, CLIPBOARD_HISTORY_MAX, CONTACTS_STORE_KEY, DEFAULT_APPS_RATE_LIMIT_MAX, DEFAULT_APPS_RATE_LIMIT_WINDOW_MS, DEFAULT_WINDOW_HEIGHT, DEFAULT_WINDOW_WIDTH, DOWNLOAD_DIALOG_TIMEOUT_MS, EVENT_DOMAIN_PERMISSIONS, GUEST_FORBIDDEN_IPC_APIS, HOME_ALWAYS_LAUNCHABLE_APP_IDS, IPC_ERROR_LOG_SKIP, IPC_MARKER, ISOLATED_PROCESS_API_TYPES, LAUNCH_RATE_LIMIT_MAX, LEGACY_VFS_CHANNEL_ALIASES, MIN_WINDOW_DIMENSION, NOTIF_ACTIONS_MAX, NOTIF_ACTION_ID_MAX_LEN, NOTIF_ACTION_LABEL_MAX_LEN, NOTIF_BODY_MAX_LEN, NOTIF_CHANNEL_ID_MAX, NOTIF_CHANNEL_LIMIT, NOTIF_PROGRESS_MAX, NOTIF_RATE_LIMIT_MAX, NOTIF_RATE_LIMIT_WINDOW_MS, NOTIF_SLUG_RE, NOTIF_TAG_MAX_LEN, NOTIF_TITLE_MAX_LEN, NOTIF_UPDATE_RATE_LIMIT_MAX, NOTIF_UPDATE_RATE_LIMIT_WINDOW_MS, PUBLIC_APPEARANCE_FIELDS, PUBLIC_APPEARANCE_SETTING_KEYS, PUBLIC_THEMES, PUSH_BACKOFF_STEPS_MS, PUSH_BODY_MAX, PUSH_DATA_MAX_BYTES, PUSH_DEVICE_ID_KEY, PUSH_ID_MAX, PUSH_QUEUE_MAX, PUSH_STORAGE_KEY, PUSH_TITLE_MAX, PUSH_TOKEN_PREFIX_LENGTH, PUSH_UNIT_DEADLINE_MS, SENSITIVE_EVENT_NAMES, SETTINGS_READABLE_KEYS, SETTINGS_WRITABLE_KEYS, SHARE_FILE_MAX_BYTES, SHARE_TARGET_QUEUE_KEY, SHARE_TARGET_QUEUE_MAX, SHARE_TARGET_SHEET_MAX, WS_PUSH_EVENT_NAMES, acknowledgePushDelivery, activeSandboxId, alarmStorageKey, alarmTimerKey, alarmsTimers, appBadgeState, appDataSegment, appIpcRateLimit, appIpcRateLimits, appIsPushDisabled, appearanceSetRateLimits, badgeRateLimited, badgeRateLimits, bootstrapAlarms, cancelAppIpcForSandbox, checkDefaultAppsRateLimit, checkNotificationRateLimit, checkNotificationUpdateRateLimit, clearAppAlarms, clearDefaultAppsRateLimit, clearNotificationRateLimit, clearNotificationUpdateRateLimit, clearPushStateForApp, clearShareQueueForApp, clockService, clockSnapshot, crossAppLaunchRateLimits, cryptoRandomId, declaredIpcValues, decodeBase64Utf8, defaultAppsRateLimitLog, deleteHostIndexedDBs, deliverPushMessage, deliverShareTarget, dispatchIsolatedProcessRequest, encodeBase64Bytes, encodeBase64Utf8, enqueuePushMessage, ensureClockAlarmStylesheet, ensurePushConnection, escapeHtml, eventSubscriptions, fireAlarm, firstDayOfWeekForRegion, flushPushQueue, flushShareInboundQueue, generatePushToken, generateRequestId, generateSandboxId, getAdminStateService, getAppIpcManifest, getBadge, getHomeAppListEntry, getPublicAppearance, handleAPICall, handleAdminApps, handleAdminAudit, handleAdminSystem, handleAdminUsers, handleAlarmsClear, handleAlarmsCreate, handleAlarmsGetAll, handleAppInfo, handleAppInstall, handleAppIpcBroadcast, handleAppIpcBroadcastSubscribe, handleAppIpcBroadcastUnsubscribe, handleAppIpcInvoke, handleAppIpcRegister, handleAppIpcReply, handleAppIpcUnregister, handleAppLaunch, handleAppList, handleAppUninstall, handleAppearanceGet, handleAppearanceSet, handleAppearanceSubscribe, handleAppearanceUnsubscribe, handleAuditEval, handleBackgroundStayAlive, handleBackgroundWakeDone, handleBadgeClear, handleBadgeSet, handleCalendarDelete, handleCalendarRead, handleCalendarWrite, handleClipboardRead, handleClipboardWrite, handleClockAlarmDialog, handleClockAlarmsGet, handleClockAlarmsSet, handleClockStateGet, handleClockStatePersist, handleClockStopwatchLap, handleClockStopwatchPause, handleClockStopwatchReset, handleClockStopwatchStart, handleClockTimerPause, handleClockTimerReset, handleClockTimerRestart, handleClockTimerSetPreset, handleClockTimerStart, handleContactsDelete, handleContactsRead, handleContactsWrite, handleContextMenuHide, handleContextMenuShow,   handleDeviceCamera, handleDeviceGeolocation, handleDeviceMicrophone, getNativeGeolocation, handleDownload, handleEmailOpenLink, handleEventsSubscribe, handleEventsUnsubscribe, handleHomeAppsLaunch, handleHomeAppsList, handleHomeOpenDefaultAppsSettings, handleLocaleGet, handleMailDelete, handleMailRead, handleMailSend, handleMailSession, handleMailWrite, handleNotificationsCancel, handleNotificationsCancelAll, handleNotificationsClear, handleNotificationsConsumeActions, handleNotificationsCreateChannel, handleNotificationsPost, handleNotificationsShow, handleOpenDefaultAppsSettings, handleOpenUrl, handleOpenWith, handleOverlayHide, handleOverlayShow, handlePermissionRateLimited, handlePushRegister, handlePushUnregister, handleReady, handleRegDelete, handleRegExport, handleRegGet, handleRegImport, handleRegList, handleRegSet, handleRequestPermission, handleSecretsDelete, handleSecretsGet, handleSecretsKeys, handleSecretsSet, handleSettingsGet, handleSettingsSet, handleSettingsSetWithType, handleShare, handleSystemAdminModeGet, handleSystemAdminModeSet, handleSystemBootRecovery, handleSystemDataBackup, handleSystemDataClear, handleSystemDataRestore, handleSystemDefaultAppsChoose, handleSystemDefaultAppsGet, handleSystemDefaultAppsSet, handleSystemDeveloperModeConfirm, handleSystemDialog, handleSystemInfo, handleSystemPermissionsList, handleSystemPermissionsReset, handleSystemPermissionsSet, handleSystemPreferencesGet, handleSystemPreferencesSet, handleSystemStorageEstimate, handleWallpaperSet, handleWindowClose, handleWindowGetState, handleWindowMaximize, handleWindowMinimize, handleWindowResize, handleWindowSetTitle, isActiveHomeCaller, isAdminEnabledClient, isAdminSession, isProtectedSecurityRegistryPath, isValidContact, launchPushUnit, loadAlarmState, loadCalendarEvents, loadContacts, loadPushState, loadShareQueue, log, mailNotConnectedError, normalizeAppIpcPayload, normalizePushMessage, normalizedShareTargetMimes, notifRateLimitLog, notifUpdateRateLimitLog, openDialogs, parsePositiveInt, pauseAppAlarms, pendingAppIpcCalls, publishBadge, pushAlarmToSandbox, pushDeviceId, pushPermissionHolders, pushStreamLoop, pushTransportAvailable, pushUnitLaunches, pushUnitRuns, queueShareInbound, regAclDenied, regDefaultScopes, regEngine, regEngineError, regParseOrError, regReadDeniedReason, regScopeAllows, regWriteDeniedReason, resolveAlarmStorageKey, resolveLegacyIpcType, resolveSandboxAppIcon, respond, respondError, resumeAppAlarms, safeShareFileName, sanitizeAppIdSegment, sanitizeCalendarEvent, sanitizeDownloadFilename, sanitizeNotifActions, sanitizeNotifProgress, sanitizeNotificationPayload, sanitizeNotificationPayloadV2, saveAlarmState, saveCalendarEvents, saveContacts, savePushState, saveShareQueue, scheduleAlarmTimer, schedulePushReconnect, seedManifestNotificationChannels, serialMirror, setupAPIBridge, setupIframeBridge, shareDialogs, shareFileByteLength, shareRateLimits, shareTargetMatches, sharedTextDecoder, sharedTextEncoder, showPushNotification, stopAlarmTimer, storeShareTargetFile, syncPushSubscriptions, sysState, systemAppRateLimitHeaders, systemDefaultAppsState, validAlarmName, validateWallpaperSetting, wallpaperPresetIds,
  _resetState: _resetIpcState,
};
SandboxIpcKit.revokeEventSubscriptions = revokeEventSubscriptions;
g.SandboxIpcKit = SandboxIpcKit;

export { SandboxIpcKit };

