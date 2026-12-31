'use strict';

// os.sandbox-lifecycle — sandbox factory + lifecycle + facade.
//
// Extracted verbatim from js/platform/security/app-sandbox.js.
// createSandbox,
// cleanupSandboxRecord, launch/launchHome/launchRootApp/launchUnrestrictedHostApp,
// background lifecycle (detach/terminate/reattach/dispatchBackgroundWake),
// destroy, permission revocation, storage partition cleanup and
// uninstallThroughAppManagement. This entry assembles the AppSandbox
// facade (the original IIFE return surface) and installs it on window
// together with window.NovaAppBadges; the test-only _resetState is split
// across the owning libraries' kit reset hooks exactly like the original
// flat surface reset (same end state).

const g = (typeof window !== 'undefined' ? window : globalThis);
const { MacPolicy, executionAppForUnit, hasNxfDeclaration, hasRootExecutionGrant, isFullyUnrestricted, macPolicySnapshot, manifestForApp, t } = g.SandboxPermissionsKit;
const { activeSandboxes } = g.SandboxStateKit;
const { getRootAuditEntries, installRootApiAudit, isRootExecutionApp, recordRootAudit, reloadAfterRootRevocation, rootAuditSubscribers, rootExecutionApps } = g.SandboxRootAuditKit;
const { API_HANDLERS, GUEST_FORBIDDEN_IPC_APIS, appBadgeState, cancelAppIpcForSandbox, clearAppAlarms, decodeBase64Utf8, deliverPushMessage, deliverShareTarget, dispatchIsolatedProcessRequest, encodeBase64Utf8, ensurePushConnection, escapeHtml, eventSubscriptions, flushPushQueue, generateRequestId, generateSandboxId, getBadge, handleAPICall, loadPushState, log, normalizedShareTargetMimes, openDialogs, parsePositiveInt, pauseAppAlarms, publishBadge, pushUnitRuns, respond, resumeAppAlarms, serialMirror, setupAPIBridge, setupIframeBridge, shareTargetMatches } = g.SandboxIpcKit;
const { StorageLedger, clearAllStorage, fsWatchConfig, fsWatchers, stopFsWatcher, handleStorageGet, looksLikeUtf8Text, migrateStorageOwner, normalizeFsSavePayload, normalizePickerAcceptList, pickerAcceptMatcher, stopFsWatchersForApp, storageClear, storageLedgerSnapshot, storageUserQuotaBytes, validateStorageKey } = g.SandboxStorageKit;
const { APP_SERVE_HEARTBEAT_INTERVAL_MS, RELAXED_CSP_META, buildCapabilityShim, buildIsolatedTransportScript, buildLibraryBootstrap, buildNovaOSFacadeSource, buildUnrestrictedLibraryApi, deferPackagedScripts, injectCapabilityShim, isEscapePopupsOptedIn, isIframeRuntimeOptedIn, isNestedWebviewOptedIn, isNestedWebviewPermitted, loadAppContent, sanitizeSandboxAttr, setupErrorHandling, setupPermissionRequestGate, setupSandboxPopupHandler, showErrorPage, stableServeAppId } = g.SandboxWebviewKit;
const { isInternalHost, resolveAndClassifyUrl, resolveAndClassifyWebSocketUrl } = g.SandboxNetworkKit;
const { enforceVpnBoundary, isVpnBoundaryRequired } = g.SandboxVpnKit;

  // App execution partitions are shared by every window of the same app id.
  // When policy requires the partition to be wiped, remember that requirement
  // until clearData() completes successfully; launches fail closed while a
  // required wipe is pending or has failed.
  const partitionCleanupPromises = new Map();
  const partitionCleanupRequired = new Set();
  const CLEAR_PARTITION_TIMEOUT_MS = 4000;

  function liveSandboxForApp(appId, unitName) {
    if (typeof AppSandbox === 'undefined' || typeof AppSandbox.getAllSandboxes !== 'function') return null;
    const all = (AppSandbox.getAllSandboxes() || []).filter(s => (!unitName || s.unit === unitName)
      && (!unitName || s.ready));
    // Prefer a visible window; a Tier-2 backgrounded process works too.
    return all.find((s) => s.appId === appId && !s.backgrounded && s.webview)
      || all.find((s) => s.appId === appId && s.webview)
      || null;
  }

  async function uninstallThroughAppManagement(appId) {
    const packageStore = window.NovaAppPackageStore;
    if (typeof packageStore?.loadRegistry !== 'function'
        || typeof packageStore?.getLibraries !== 'function') {
      throw new Error('App Manager package store is unavailable');
    }
    const record = (await packageStore.loadRegistry())
      .find(entry => entry?.id === 'com.nbosp.appmanager');
    if (!record) throw new Error('Installed App Manager package is unavailable');
    // Hydrate before resolving: the registry row is files-stripped metadata,
    // and library resolution below re-verifies the App Manager package's own
    // signature over the FULL signed payload (novabyte_app, manifest, files,
    // compiled_at). A files-less record can never verify, which made EVERY
    // programmatic nova.apps.uninstall die with "Apps using libraries must
    // have a valid trusted package signature" — for any target app.
    let appManager = record;
    if (record.files == null && typeof packageStore.hydrateApp === 'function') {
      appManager = await packageStore.hydrateApp(record);
    }
    const stored = await packageStore.getLibraries(appManager);
    const systemLibraryCatalog = stored
      .filter(record => record.package?.manifest?.id?.startsWith('os.'))
      .map(record => ({
        id: record.package.manifest.id,
        file: `js/libraries/${record.package.manifest.id}.novalib`,
        package: record.package,
        raw: record.raw,
      }));
    const libraries = await buildUnrestrictedLibraryApi(appManager, { systemLibraryCatalog });
    if (!libraries) throw new Error('App Manager uninstall library is unavailable');
    try {
      const management = await libraries.import('os.app-management');
      if (typeof management?.uninstallApp !== 'function') {
        throw new Error('App Manager uninstall function is unavailable');
      }
      return await management.uninstallApp(appId);
    } finally {
      libraries.dispose();
    }
  }

  // Sandbox creation

  // Create a sandboxed webview for app execution. The webview runs in a
  // separate renderer process — true process isolation. It cannot access
  // main page JS, DOM, or memory regardless of app content.
  function createSandbox(app, container, state, launchOptions = {}, forceSandbox = false) {
    if (app?.id) resumeAppAlarms(app.id);
    const webview = document.createElement('webview');
    const vpnNavigationGuard = (event) => {
      if (!isVpnBoundaryRequired(app)) return;
      try {
        const target = new URL(event.url);
        if (target.origin === window.location.origin) return;
      } catch (_) {
        if (event.url === 'about:blank') return;
      }
      event.preventDefault();
      log('warn', `Blocked unmanaged navigation from VPN provider app ${app.id}: ${event.url || 'invalid URL'}`);
    };
    webview.addEventListener('will-navigate', vpnNavigationGuard);

    // nodeintegration=false means the app cannot require() Node.js modules
    // even if the preload script has access — defense in depth.
    webview.setAttribute('nodeintegration', 'false');
    webview.setAttribute('nodeintegrationsubframes', 'false');

    // Sandbox tracking id — unique per launch, used only to key
    // activeSandboxes/eventSubscriptions/etc. so concurrent or repeated
    // launches of the same app don't collide with each other. Uses
    // crypto.randomUUID for collision resistance — Date.now() alone can
    // collide if two sandboxes are created in the same millisecond.
    const sandboxId = generateSandboxId(app.id);
    const nestedWebviewOptedIn = isNestedWebviewOptedIn(app);

    // Keep a stable partition for this app owner across launches.
    //
    // Multi-user: cookies and site storage are per-account — the name
    // gains the active owner (persist:u<uid>_app_<appId>), resolved from
    // the trusted host's user scope so apps never choose their own uid
    // dimension. Guests ride a volatile (non-persist) partition: an
    // ephemeral session leaves nothing behind.
    let partitionId;
    if (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.()) {
      const owner = String(NovaUserScope.uid() || '');
      if (owner === 'guest') {
        partitionId = `guest_app_${app.id}`;
        webview.setAttribute('partition', partitionId);
      } else if (owner) {
        partitionId = `u${owner}_${app.partitionId || `app_${app.id}`}`;
        webview.setAttribute('partition', `persist:${partitionId}`);
      } else {
        partitionId = app.partitionId || `app_${app.id}`;
        webview.setAttribute('partition', `persist:${partitionId}`);
      }
    } else {
      partitionId = app.partitionId || `app_${app.id}`;
      webview.setAttribute('partition', `persist:${partitionId}`);
    }

    // Guest console mirror. The serial mirror above carries every decision
    // THIS module makes, but a guest-side flow has a second half that used
    // to be invisible: the app's own console — the token exchange result,
    // a relay message arriving or never arriving, a state-mismatch branch.
    // A serial capture could show the full popup round-trip completing
    // (authorize → provider → callback → window.close) and still not say
    // whether the app accepted the code or died inside its own fetch.
    // The <webview> console-message event carries every guest console line
    // host-side, so route them through the same mirror. Levels map from
    // Chromium's numeric scheme (0=debug..3=error) when the embedder sends
    // numbers; debug stays console-only, matching this module's own rule
    // that debug never reaches serial. Guest noise shares serialMirror's
    // 40-lines/5s budget with OS-side lines by design — diagnostics must
    // never flood the channel they diagnose.
    webview.addEventListener('console-message', e => {
      if (!e || typeof e.message !== 'string' || !e.message) return;
      let level = typeof e.level === 'number'
        ? (['debug', 'info', 'warn', 'error'][e.level] || 'info')
        : (typeof e.level === 'string' ? e.level : 'info');
      if (level !== 'debug' && level !== 'info' && level !== 'warn' && level !== 'error') level = 'info';
      let srcLine = '';
      if (typeof e.sourceId === 'string' && e.sourceId) {
        const base = e.sourceId.split('/').pop();
        srcLine = ` [${base}${Number.isFinite(e.lineNumber) ? ':' + e.lineNumber : ''}]`;
      }
      log(level === 'debug' ? 'debug' : level, `guest console app=${app?.id || app?.name || 'unknown'}${srcLine} ${e.message}`);
    });

    const sandboxAttr = sanitizeSandboxAttr(app.sandbox, app.id, isFullyUnrestricted(app) && !forceSandbox, app);
    if (sandboxAttr) {
      webview.setAttribute('sandbox', sandboxAttr);
    } else if (isFullyUnrestricted(app) && !forceSandbox) {
      // Deliberately no sandbox attribute: this is the exact hand-off from
      // UnrestrictedGate. Keep nodeintegration disabled and the isolated IPC
      // transport intact, so "unsandboxed" does not mean "uncontrolled".
      webview.removeAttribute('sandbox');
    }

    // Register the isolated-world IPC transport before any navigation
    // happens on this webview (loadAppContent, called below, is what
    // first sets webview.src). addContentScripts + run_at: 'document_start'
    // guarantees this runs before the guest's own <head> content —
    // including the main-world capability shim prepended into the app's
    // HTML — ever gets a chance to execute, and it runs in a separate JS
    // realm the guest's own scripts cannot reach (see
    // buildIsolatedTransportScript for why that matters).
    //
    // Scoped to THIS sandbox's own serving path and this app's own STABLE
    // per-app serving path, not the whole origin.
    // /api/apps/serve/register (server/core/index.js) always returns
    // baseUrl = `/api/apps/serve/${sandboxId}` — deterministic from the
    // sandboxId we already generated above, no need to wait on the async
    // registration call below to know it. The stable alias
    // `/api/apps/serve/sandbox_${app.id}` is equally deterministic (same app
    // id every launch), so pages that reach the app's own bundled files
    // through it — an OAuth provider redirecting back to the app's registered
    // callback.html, for example — get the same isolated transport as pages
    // loaded through the session path. Matching the bare origin would
    // register this transport against every app's served files on this
    // host (they all live under window.location.origin), so every
    // launched app's webview would get every other app's transport
    // script injected into it — scoping to our own two paths keeps this
    // sandbox's isolated IPC transport from leaking into any other
    // sandbox's webview. (The transport stays inert on any page whose main
    // world doesn't run this app's capability shim — it only relays for the
    // shim's one-time port claim — so an app navigating to another app's
    // stable path gains nothing.)
    // webapp-type apps (external URLs) don't get this at all: they
    // navigate to classified.url directly and were never given
    // window.nova capabilities in the first place.
    if (typeof webview.addContentScripts === 'function') {
      const transportMatches = [`${window.location.origin}/api/apps/serve/${sandboxId}/*`];
      // Same eligibility rule as the registration alias in loadAppContent:
      // only platform-shaped ids get a stable path at all.
      if (stableServeAppId(app.id)) {
        transportMatches.push(`${window.location.origin}/api/apps/serve/sandbox_${app.id}/*`);
      }
      try {
        webview.addContentScripts([{
          name: `nova-ipc-transport-${sandboxId}`,
          matches: transportMatches,
          js: { code: buildIsolatedTransportScript() },
          run_at: 'document_start',
          all_frames: false,
        }]);
      } catch (e) {
        log('warn', `Failed to register isolated IPC transport for ${app?.id || 'unknown app'}:`, e);
      }
    } else {
      log('warn', `webview.addContentScripts unavailable — IPC transport will not be isolated for ${app?.id || 'unknown app'}`);
    }

    if (typeof webview.addContentScripts === 'function' && globalThis.SandboxVpnKit.isExternalFramesPermitted(app)) {
      try {
        webview.addContentScripts([{
          name: `nova-pip-frames-${sandboxId}`,
          matches: ['http://*/*', 'https://*/*'],
          js: { code: globalThis.SandboxWebviewKit.buildPipFrameScript() },
          run_at: 'document_start',
          all_frames: true,
        }]);
      } catch (e) {
        log('warn', `Picture-in-picture will not work inside frames for ${app.id}:`, e);
      }
    }

    webview.style.cssText = `
      width: 100%;
      height: 100%;
      border: none;
      background: ${app.transparent ? 'rgba(0,0,0,0)' : 'transparent'};
      display: flex;
      flex-direction: column;
    `;

    // Transparent NovaApps must not paint an opaque webview canvas over the
    // host window's glass backdrop.
    //
    // NW.js/Chromium's <webview> is a real embedder tag (not an <iframe>),
    // and unlike the top-level BrowserWindow "transparent" feature (which
    // is a documented, compositor-level NW.js feature — see
    // "Transparent Window" in the NW.js docs), there is no equivalent
    // documented guarantee that a nested <webview>'s own rendered surface
    // composites transparently against whatever sits behind it in the
    // embedder page. The `background: transparent` above only avoids the
    // webview element's own CSS box painting a color — it does not by
    // itself confirm the browser process is compositing the guest's
    // rendered surface with per-pixel alpha rather than flattening it to
    // opaque before handing it back to the embedder.
    //
    // `allowtransparency` is the older Chromium/WebKit iframe-family
    // attribute for exactly this (it predates <webview> but the tag
    // inherits from the same guest-view family) — setting it plus an
    // explicit zero-alpha rgba() (rather than the `transparent` keyword,
    // which some Chromium versions resolve differently for compositing
    // purposes than an explicit alpha channel of 0) is the standard
    // combination people reach for. Kept unconditional (not gated behind
    // `if (app.transparent)`) since the base cssText above already always
    // sets background:transparent regardless — there's no reason for this
    // to be conditional on the same flag when it isn't gating anything
    // additional.
    if (app.transparent) {
      webview.setAttribute('allowtransparency', 'true');
      webview.style.backgroundColor = 'rgba(0, 0, 0, 0)';
    }

    webview.dataset.sandboxId = sandboxId;
    webview.dataset.appId = app.id;

    // Collect per-sandbox teardown functions. Each setup function returns
    // a cleanup function; createSandbox stitches them into a single
    // sandbox.cleanup that destroy() runs. This replaces the previous
    // pattern where setupAPIBridge wrote sandbox.cleanup directly (so
    // error-handling and permission-gate listeners were never removed —
    // a real leak for backgrounded sandboxes whose webview element
    // survives in #background-app-host).
    const teardownFns = [];

    // Liveness heartbeat for the server-side app-serve registry. Its entries
    // expire after 30 minutes without access; an app that loads its bundle
    // once and then goes quiet (a long OAuth consent page in a popup, a
    // dashboard SPA that never navigates) would otherwise have its files
    // pruned mid-session and 404 on the next navigation — including the
    // OAuth redirect back to its callback URL. The heartbeat pins the entry
    // for as long as THIS sandbox exists; destroy() clears the timer via
    // cleanup and unregisters the files, so nothing outlives the sandbox.
    // Only apps with real bundled content register files with the server,
    // so only those bother beating.
    if (app.entry && app.files && app.files[app.entry]) {
      const serveHeartbeatTimer = setInterval(() => {
        fetch('/api/apps/serve/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sandboxId }),
        }).catch(() => {});
      }, APP_SERVE_HEARTBEAT_INTERVAL_MS);
      teardownFns.push(() => clearInterval(serveHeartbeatTimer));
    }

    const requestedFileIntent = launchOptions?.fileIntent;
    const requestedFileId = requestedFileIntent?.action === 'open'
      ? requestedFileIntent.file?.id
      : null;
    const requestedFile = typeof requestedFileId === 'string' ? FS.files.get(requestedFileId) : null;
    const dotIndex = typeof requestedFile?.name === 'string' ? requestedFile.name.lastIndexOf('.') : -1;
    const fileQuery = requestedFile ? {
      extension: dotIndex !== -1 ? requestedFile.name.slice(dotIndex).toLowerCase() : null,
      mimeType: typeof requestedFile.mimeType === 'string' ? requestedFile.mimeType : '',
    } : null;
    const openFile = requestedFile?.type === 'file'
      && typeof DefaultApps !== 'undefined'
      && DefaultApps.supportsFile(app.id, fileQuery)
      ? { id: requestedFile.id, node: requestedFile }
      : null;

    // Host-attached file intents carry read (and picked-id write) access for
    // the sandbox lifetime. The launch options only ever reach this point
    // with fileIntent attached by a trusted host surface — WM.createWindow
    // from Desktop/Open-with/Files — because nova:app:launch strips
    // fileIntent/fileId/folderId from app-supplied options before they get
    // here (see handleAppLaunch), so an app cannot forge this grant. The id
    // joins pickedFileIds exactly like a picker selection: nova:fs:read and
    // nova:fs:write honor it for the sandbox lifetime, and nothing else — no
    // sibling listing, no folder access, no persistent grant.
    // (DefaultApps.supportsFile still decides the richer openFile editor flow
    // above; pickedFileIds is the baseline read/write access the intent now
    // guarantees even for apps that are NOT the registered type handler —
    // the Open-with chooser case.)
    const intentPickedFileIds = new Set();
    if (requestedFile?.type === 'file' && typeof requestedFile.id === 'string') {
      intentPickedFileIds.add(requestedFile.id);
    }
    // Retained persist-handles (fs:persist-handles) rehydrate on top of the
    // intent grant, exactly like a fresh pick of each retained id.
    const sandboxRecord = {
      sandboxId,
      appId: app.id,
      unit: app.unit || null,
      manifest: manifestForApp(app),
      ready: false,
      iframe: webview,
      webview: webview,
      created: new Date().toISOString(),
      state: state,
      windowId: state?.id,
      wsConnections: new Map(),
      appIpcEndpoints: new Set(),
      ipcBroadcastActions: new Set(),
      nestedWebviewOptedIn,
      openFile,
      protocolIntent: launchOptions?.protocolIntent && typeof launchOptions.protocolIntent === 'object'
        ? { ...launchOptions.protocolIntent }
        : null,
      pickedFileIds: intentPickedFileIds,
      homeSurface: state?.homeSurface === true,
      cleanup: null, // populated below after all setup runs
    };
    activeSandboxes.set(sandboxId, sandboxRecord);
    // fs:persist-handles rehydration (no-op without the grant) — adds this
    // app's retained ids from its (uid, appId, signer) store.
    g.SandboxHostServicesKit?.rehydratePersistedHandles?.(sandboxRecord, app);
    if (state?.content && getComputedStyle(state.content).position === 'static') {
      state.content.style.position = 'relative';
    }

    // Fullscreen support — toggle window maximise when the webview enters or
    // exits fullscreen so the app fills the screen.
    if (state && state.element) {
      // Capture the maximized state at the time of fullscreen entry,
      // not at sandbox creation — the previous version captured it once
      // at creation and then compared against the current state on exit,
      // so if the user manually maximized before entering fullscreen we
      // would wrongly unmaximize on exit.
      let maximizedForFullscreen = false;
      const fullscreenHandler = () => {
        if (document.fullscreenElement === webview) {
          maximizedForFullscreen = !!state.maximized;
          if (typeof WM !== 'undefined' && WM.toggleMaximize && !state.maximized) {
            WM.toggleMaximize(state.id);
          }
        } else {
          if (typeof WM !== 'undefined' && WM.toggleMaximize && !maximizedForFullscreen && state.maximized) {
            WM.toggleMaximize(state.id);
          }
          maximizedForFullscreen = false;
        }
      };
      webview.addEventListener('fullscreenchange', fullscreenHandler, false);
      teardownFns.push(() => webview.removeEventListener('fullscreenchange', fullscreenHandler));
    }

    eventSubscriptions.set(sandboxId, new Map());

    teardownFns.push(setupAPIBridge(webview, app, sandboxId, sandboxRecord));
    teardownFns.push(setupErrorHandling(webview, app));
    teardownFns.push(setupPermissionRequestGate(webview, app));
    teardownFns.push(setupSandboxPopupHandler(webview, app, { sandboxAttr, partitionId, state }));

    // Compose all teardowns into the sandbox's cleanup function.
    sandboxRecord.cleanup = () => cleanupSandboxRecord(sandboxRecord, teardownFns);

    log('debug', `Created webview sandbox for ${app.name} (${sandboxId})`);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'AppSandbox', category: 'security', severity: 'info', message: `Created sandbox for ${app.name}`, data: { appId: app.id, sandboxId } });
    }

    return webview;
  }

  // ── iframe runtime ──────────────────────────────────────────────────────────
  // Opt-in alternative to <webview>: a sandboxed <iframe> served from a separate
  // origin (see server/core/app-origin.js) that talks over a MessagePort into the
  // same IPC dispatcher. Weaker than a webview: it has no storage partition and cannot be
  // transparent. runtime: "iframe" in the manifest is the opt-in. A hung iframe app stalls
  // the NW.js main context, so the bridge pings it, offers "Force close" and remembers
  // the app (see watchForHang), and the watchdog restarts a stuck OS.
  const IFRAME_SANDBOX = 'allow-scripts allow-forms allow-modals';
  // Features the iframe path cannot provide. Apps declaring any of them stay on <webview>.
  const IFRAME_INCOMPATIBLE_PERMISSIONS = [
    'device:camera', 'device:microphone', 'device:geolocation', 'system:background:live',
    'vpn:provider', 'sandbox:iframe', 'sandbox:nested-webview', 'sandbox:escape-popups', 'sandbox:same-origin',
  ];
  let appOriginAvailable = null;

  async function probeAppOrigin() {
    if (appOriginAvailable === true) return true;
    try {
      const res = await fetch('/api/apps/iframe-origin');
      const body = res.ok ? await res.json() : null;
      if (body?.available === true) appOriginAvailable = true;
      return body?.available === true;
    } catch {
      return false;
    }
  }

  function declaredPermissions(app) {
    const raw = app?.permissions || app?.manifest?.permissions;
    return Array.isArray(raw) ? raw.map(p => (typeof p === 'string' ? p : p?.name)).filter(Boolean) : [];
  }

  // Returns 'iframe' only when every gate passes; anything else is the normal <webview>.
  async function resolveRuntime(app) {
    reconcileAfterWatchdogRestart();
    if (!isIframeRuntimeOptedIn(app)) return 'webview';
    const fallback = (reason) => {
      log('debug', `iframe runtime not used for ${app.id}: ${reason}`);
      return 'webview';
    };
    // Revoked or tampered apps never get the iframe path (an integrity check).
    const record = (typeof AppRegistry !== 'undefined' && AppRegistry.getApp?.(app.id)) || app;
    if (record.revoked === true || record.tampered === true) return fallback('app is revoked or tampered');
    // Different sites is what keeps the app out of the OS process's origin. 127.0.0.1 would be same-site.
    if (window.location.hostname !== 'localhost') return fallback('host page is not on localhost');
    if (app.transparent) return fallback('transparent apps need a webview');
    if (!(app.entry && app.files && app.files[app.entry])) return fallback('no packaged entry');
    if (hangStore().blocked.includes(app.id)) return fallback('app hung the OS before');
    if (declaredPermissions(app).some(p => IFRAME_INCOMPATIBLE_PERMISSIONS.includes(p))) return fallback('declares a webview-only permission');
    if (isNestedWebviewOptedIn(app) || isEscapePopupsOptedIn(app) || isVpnBoundaryRequired(app)) return fallback('requires webview features');
    if (!(await probeAppOrigin())) return fallback('app origin server unavailable');

    return 'iframe';
  }

  // ── hang handling for iframe apps ───────────────────────────────────────────
  // What has to survive a watchdog restart: which apps were hung when NW.js got killed
  // (suspects), and which apps are barred from the iframe runtime (blocked). It goes in a
  // file in the NW.js profile dir, written synchronously: the watchdog can kill NW.js
  // seconds after a write, and localStorage is flushed lazily. Without Node it stays in memory.
  const stringList = (value) => (Array.isArray(value) ? value.filter(item => typeof item === 'string') : []);
  let hangState = null;

  function hangFile() {
    try {
      const dir = typeof nw !== 'undefined' ? nw.App?.dataPath : null;
      return dir && typeof require === 'function' ? require('path').join(dir, 'iframe-hangs.json') : null;
    } catch {
      return null;
    }
  }

  function hangStore() {
    if (hangState) return hangState;
    hangState = { suspects: [], blocked: [] };
    const file = hangFile();
    if (!file) return hangState;
    try {
      const saved = JSON.parse(require('fs').readFileSync(file, 'utf8'));
      hangState = { suspects: stringList(saved.suspects), blocked: stringList(saved.blocked) };
    } catch (error) {
      if (error.code !== 'ENOENT') log('warn', `Could not read ${file}: ${error.message}`);
    }
    return hangState;
  }

  function saveHangStore() {
    const file = hangFile();
    if (!file) return;
    try {
      require('fs').writeFileSync(file, JSON.stringify(hangStore()));
    } catch (error) {
      log('warn', `Could not save ${file}: ${error.message}`);
    }
  }

  function markSuspect(appId, suspected) {
    const store = hangStore();
    if (store.suspects.includes(appId) === suspected) return;
    store.suspects = suspected ? [...store.suspects, appId] : store.suspects.filter(id => id !== appId);
    saveHangStore();
  }

  function blockIframe(appId) {
    const store = hangStore();
    if (!store.blocked.includes(appId)) store.blocked.push(appId);
    store.suspects = store.suspects.filter(id => id !== appId);
    saveHangStore();
  }

  // Lets an app back into the iframe runtime, e.g. after its developer fixed the hang.
  function clearIframeBlock(appId) {
    const store = hangStore();
    store.blocked = store.blocked.filter(id => id !== appId);
    saveHangStore();
  }

  // The watchdog relaunches NW.js with NB_WD_RESTARTS set. Apps that were hung when it
  // pulled the plug are the likely cause, so they lose the iframe runtime. On any other
  // boot a leftover suspect is just a quit mid-hang and is forgotten.
  let restartReconciled = false;
  function reconcileAfterWatchdogRestart() {
    if (restartReconciled) return;
    restartReconciled = true;
    const store = hangStore();
    if (!store.suspects.length) return;
    const afterWatchdog = typeof process !== 'undefined' && Number(process.env?.NB_WD_RESTARTS) > 0;
    if (afterWatchdog) {
      for (const id of store.suspects) {
        log('warn', `${id} was hung when the watchdog restarted NovaByte; it will use a webview from now on`);
        if (!store.blocked.includes(id)) store.blocked.push(id);
      }
    }
    store.suspects = [];
    saveHangStore();
  }

  function buildNotRespondingPanel(app, { onWait, onForceClose }) {
    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'alertdialog');
    overlay.dataset.novaNotResponding = '';
    overlay.style.cssText = 'position:absolute;inset:0;z-index:10;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.55);font-family:var(--font-ui,sans-serif);';
    const box = document.createElement('div');
    box.style.cssText = 'max-width:340px;margin:12px;padding:18px 20px;border-radius:12px;background:var(--bg-elevated,#1e1e1e);border:1px solid var(--border,#333);color:var(--text-primary,#eee);box-shadow:0 8px 30px rgba(0,0,0,0.4);';
    const title = document.createElement('div');
    title.style.cssText = 'font-size:14px;font-weight:700;margin-bottom:6px;';
    title.textContent = `${app.name || app.id} is not responding`;
    const body = document.createElement('div');
    body.style.cssText = 'font-size:12.5px;line-height:1.5;color:var(--text-secondary,#bbb);margin-bottom:14px;';
    body.textContent = 'Waiting may let it recover. Closing it loses unsaved work, and the app will use the regular webview runtime from now on.';
    const buttons = document.createElement('div');
    buttons.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
    const button = (label, danger, onClick) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.textContent = label;
      el.style.cssText = `padding:6px 14px;border-radius:7px;font-size:13px;cursor:pointer;border:1px solid ${danger ? 'rgba(248,81,73,0.4)' : 'var(--border,#444)'};background:${danger ? 'rgba(248,81,73,0.15)' : 'none'};color:${danger ? '#f85149' : 'var(--text-primary,#eee)'};`;
      el.addEventListener('click', onClick);
      return el;
    };
    buttons.append(button('Wait', false, onWait), button('Close app', true, onForceClose));
    box.append(title, body, buttons);
    overlay.append(box);
    return overlay;
  }

  // Windows-style "not responding": the bridge reports when the app stops answering its
  // ping, and the host page (still running) offers Wait or Close app. Closing, by the
  // button or the title bar, bars the app from the iframe runtime. The frame leaves the
  // screen at once, but a hung app's script can only stop when its own loop ends.
  function watchForHang(frame, app, state, sandboxId) {
    let hung = false;
    let panel = null;
    const dismiss = () => { panel?.remove(); panel = null; };
    const forceClose = () => {
      blockIframe(app.id);
      hung = false;
      dismiss();
      if (state?.id && typeof WM !== 'undefined' && typeof WM.closeWindow === 'function') WM.closeWindow(state.id);
      else destroy(sandboxId);
    };
    const onUnresponsive = () => {
      hung = true;
      markSuspect(app.id, true);
      log('warn', `${app.name || app.id} is not responding`);
      if (panel || !state?.content) return;
      panel = buildNotRespondingPanel(app, { onWait: dismiss, onForceClose: forceClose });
      state.content.append(panel);
    };
    const onResponsive = () => {
      hung = false;
      markSuspect(app.id, false);
      dismiss();
    };
    frame.addEventListener('nova:unresponsive', onUnresponsive);
    frame.addEventListener('nova:responsive', onResponsive);
    return () => {
      frame.removeEventListener('nova:unresponsive', onUnresponsive);
      frame.removeEventListener('nova:responsive', onResponsive);
      if (hung) blockIframe(app.id);
      else markSuspect(app.id, false);
      dismiss();
    };
  }

  function createIframeSandbox(app, state) {
    if (app?.id) resumeAppAlarms(app.id);
    const sandboxId = generateSandboxId(app.id);
    const token = crypto.randomUUID();

    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', IFRAME_SANDBOX);
    // nwdisable stops NW.js from treating the frame as Node-capable; nwfaketop hides the real parent.
    frame.setAttribute('nwdisable', '');
    frame.setAttribute('nwfaketop', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.style.cssText = 'width:100%;height:100%;border:none;display:block;';
    frame.dataset.sandboxId = sandboxId;
    frame.dataset.appId = app.id;
    frame.dataset.runtime = 'iframe';
    frame.__novaIframeToken = token; // host-side expando; the guest cannot see it

    const teardownFns = [];
    // Registry entries expire after 30 idle minutes; the heartbeat pins this launch's files.
    const serveHeartbeatTimer = setInterval(() => {
      fetch('/api/apps/serve/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sandboxId }),
      }).catch(() => {});
    }, APP_SERVE_HEARTBEAT_INTERVAL_MS);
    teardownFns.push(() => clearInterval(serveHeartbeatTimer));

    const sandboxRecord = {
      sandboxId,
      appId: app.id,
      unit: app.unit || null,
      manifest: manifestForApp(app),
      runtime: 'iframe',
      ready: false,
      iframe: frame,
      webview: frame,
      created: new Date().toISOString(),
      state,
      windowId: state?.id,
      wsConnections: new Map(),
      appIpcEndpoints: new Set(),
      ipcBroadcastActions: new Set(),
      nestedWebviewOptedIn: false,
      openFile: null,
      homeSurface: false,
      cleanup: null,
    };
    activeSandboxes.set(sandboxId, sandboxRecord);
    // fs:persist-handles rehydration (no-op without the grant) — the iframe
    // runtime skipped it, so a retained handle listed fine but every read or
    // write through it was denied as an unpicked file.
    g.SandboxHostServicesKit?.rehydratePersistedHandles?.(sandboxRecord, app);
    if (state?.content && getComputedStyle(state.content).position === 'static') {
      state.content.style.position = 'relative';
    }
    eventSubscriptions.set(sandboxId, new Map());

    // setupAPIBridge's returned cleanup also closes websockets, dialogs and event
    // subscriptions. Its 'consolemessage' listener never fires on an iframe, so only
    // the cleanup half is used here.
    teardownFns.push(setupAPIBridge(frame, app, sandboxId, sandboxRecord));
    teardownFns.push(setupIframeBridge(frame, app, sandboxId, token));
    teardownFns.push(watchForHang(frame, app, state, sandboxId));
    sandboxRecord.cleanup = () => cleanupSandboxRecord(sandboxRecord, teardownFns);

    log('debug', `Created iframe sandbox for ${app.name} (${sandboxId})`);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'AppSandbox', category: 'security', severity: 'info', message: `Created iframe sandbox for ${app.name}`, data: { appId: app.id, sandboxId, runtime: 'iframe' } });
    }
    return frame;
  }

  function cleanupSandboxRecord(sandboxRecord, teardownFns = []) {
    if (!sandboxRecord) return;
    cancelAppIpcForSandbox(sandboxRecord.webview?.dataset?.sandboxId);
    window.NovaSystemWebview?.cancelInitialNavigation?.(sandboxRecord.webview);
    sandboxRecord.appIpcEndpoints?.clear();
    sandboxRecord.ipcBroadcastActions?.clear();
    try { sandboxRecord.contextMenuCleanup?.(); } catch (e) { log('debug', 'context menu cleanup step threw', e); }
    sandboxRecord.contextMenuCleanup = null;
    try { sandboxRecord.overlayCleanup?.(); } catch (e) { log('debug', 'app overlay cleanup step threw', e); }
    sandboxRecord.overlayCleanup = null;
    try { window.NovaSystemWebview?.destroySandbox(sandboxRecord); }
    catch (e) { log('warn', 'system webview cleanup failed', e); }
    try { sandboxRecord.appearanceSubscription?.(); } catch (e) { log('debug', 'appearance unsubscribe failed', e); }
    sandboxRecord.appearanceSubscription = null;
    // Host-service state (tray icon, global shortcuts, widgets, geolocation
    // watch + geofences, background tasks, autofill provider) is keyed by
    // sandboxId — release it with the sandbox exactly like the other surfaces
    // above.
    try { g.SandboxHostServicesKit?.teardownSandbox?.(sandboxRecord); } catch (e) { log('debug', 'host-service teardown threw', e); }
    // Host save dialogs the app opened (nova:download) close with the app.
    for (const controller of sandboxRecord.dialogAborts || []) {
      try { controller.abort(); } catch (_) { /* already settled */ }
    }
    sandboxRecord.dialogAborts = [];
    for (const fn of teardownFns) {
      try { fn(); } catch (e) { log('debug', 'sandbox cleanup step threw', e); }
    }
  }

  function startSandboxContentLoad(webview, app, state, launchOptions) {
    const load = () => {
      if (webview?.isConnected === false) return;
      loadAppContent(webview, app, state, launchOptions || {}).catch(error => {
        log('error', `Failed to load app content for ${app.name}:`, error);
      });
    };
    if (typeof window.NovaSystemWebview?.navigateInitial === 'function') load();
    else setTimeout(load, 250);
  }

  // Run a trusted first-party app directly in the host document, matching the
  // pre-NovaApp execution model used by legacy built-in apps. This is the
  // actual "fully unrestricted" tier: there is no guest webview, so the app
  // can see the same host APIs, DOM, WM, FS, Notify, ContextMenu, etc. that
  // its original .js implementation saw. Eligibility is ONLY established by
  // UnrestrictedGate immediately before this function is called.
  // Builds the object a trusted script reads as window.__novaLink. An API that
  // is not loaded is left out, so the script's own typeof guards still apply.
  function buildHostLinks(app) {
    const declared = manifestForApp(app)?.hostLink;
    if (declared === undefined) return null;
    const { names, errors } = AppPackage.resolveHostLinks(declared);
    if (errors.length) throw new Error(errors.join('; '));
    return Object.freeze(Object.fromEntries(
      names.filter(name => window[name] !== undefined).map(name => [name, window[name]]),
    ));
  }

  async function launchUnrestrictedHostApp(app, container, state, options = {}, reuseEntry = false, libraryOptions = {}) {
    const entryName = app?.unrestrictedEntry || app?.manifest?.unrestrictedEntry;
    if (!reuseEntry && (!entryName || !app?.files?.[entryName])) {
      throw new Error(`Trusted app ${app?.id || 'unknown'} has no unrestricted entry ${entryName || '(none)'}`);
    }
    const libraryApi = await buildUnrestrictedLibraryApi(app, libraryOptions);
    container.innerHTML = '';
    container.style.padding = '0';
    container.style.overflow = 'hidden';

    // The <webview> guest bootstrap defines window.NovaLibraries for apps
    // that declare "uses" (libraryLoaderScript). Host-mounted apps get the
    // same frozen surface here, built by the same loader, so an entry and
    // init can read window.NovaLibraries identically on both paths. It is
    // restored after init — the host document outlives the launch and must
    // not keep one app's library api; async continuations hold the captured
    // object, so nothing breaks when the property goes away.
    const previousNovaLibraries = Object.getOwnPropertyDescriptor(window, 'NovaLibraries');
    const restoreNovaLibraries = () => {
      if (previousNovaLibraries) Object.defineProperty(window, 'NovaLibraries', previousNovaLibraries);
      else delete window.NovaLibraries;
    };
    const usesNovaUI = manifestForApp(app)?.uses?.some(dependency => dependency?.id === 'os.nova-ui') === true;
    let restoreNativeControls = null;
    if (libraryApi) {
      Object.defineProperty(window, 'NovaLibraries', {
        value: libraryApi,
        configurable: true,
        writable: false,
      });
    } else {
      delete window.NovaLibraries;
    }

    if (usesNovaUI) {
      try {
        if (!libraryApi) throw new Error('os.nova-ui was declared but no library API was created');
        const { NovaUI } = await libraryApi.import('os.nova-ui');
        if (typeof NovaUI?.applyNativeControls !== 'function') {
          throw new Error('os.nova-ui does not provide applyNativeControls');
        }
        restoreNativeControls = NovaUI.applyNativeControls(container);
      } catch (error) {
        libraryApi?.dispose();
        restoreNovaLibraries();
        throw error;
      }
    }

    if (!reuseEntry) {
      const encoded = entryName && app?.files?.[entryName];
      const source = decodeBase64Utf8(encoded);

      // Re-use a single marker so reopening an unrestricted app never leaves
      // stale copies of its entry script in the document.
      const scriptSelector = `script[data-nova-unrestricted-app=\"${String(app.id).replace(/[^a-zA-Z0-9_.-]/g, '_')}\"]`;
      document.querySelectorAll(scriptSelector).forEach(node => node.remove());

      // Install the package-local stylesheet in the host document once.
      const styleMarker = `style[data-novaapp-style=\"${String(app.id).replace(/[^a-zA-Z0-9_.-]/g, '_')}\"]`;
      if (!document.querySelector(styleMarker)) {
        const styleEncoded = app?.files?.['style.css'];
        if (styleEncoded) {
          try {
            const styleNode = document.createElement('style');
            styleNode.dataset.novaappStyle = String(app.id).replace(/[^a-zA-Z0-9_.-]/g, '_');
            styleNode.textContent = decodeBase64Utf8(styleEncoded);
            document.head.appendChild(styleNode);
          } catch (styleErr) {
            log('debug', `Unable to install packaged stylesheet for ${app.id}`, { error: styleErr?.message });
          }
        }
      }

      const script = document.createElement('script');
      script.type = 'text/javascript';
      script.dataset.novaUnrestrictedApp = String(app.id).replace(/[^a-zA-Z0-9_.-]/g, '_');
      script.textContent = source + `\n//# sourceURL=novaapp:${String(app.id).replace(/[^a-zA-Z0-9_.-]/g, '_')}/${String(entryName)}\n`;
      const hostLinks = buildHostLinks(app);
      const previousUnrestrictedPackage = window.__novaUnrestrictedPackage;
      const previousUnrestrictedLibraries = window.__novaUnrestrictedLibraries;
      window.__novaUnrestrictedPackage = app;
      if (hostLinks) window.__novaLink = hostLinks;
      if (libraryApi) window.__novaUnrestrictedLibraries = libraryApi;
      else delete window.__novaUnrestrictedLibraries;
      try {
        (document.body || document.documentElement).appendChild(script);
      } catch (error) {
        restoreNativeControls?.();
        libraryApi?.dispose();
        restoreNovaLibraries();
        throw error;
      } finally {
        delete window.__novaLink;
        if (previousUnrestrictedPackage === undefined) {
          delete window.__novaUnrestrictedPackage;
        } else {
          window.__novaUnrestrictedPackage = previousUnrestrictedPackage;
        }
        if (previousUnrestrictedLibraries === undefined) {
          delete window.__novaUnrestrictedLibraries;
        } else {
          window.__novaUnrestrictedLibraries = previousUnrestrictedLibraries;
        }
      }
    }

    const registered = (typeof OS !== 'undefined' && OS?.apps?.[app.id]) ||
      (typeof AppRegistry !== 'undefined' && AppRegistry?.getApp?.(app.id)) || null;
    if (!registered || typeof registered.init !== 'function') {
      restoreNativeControls?.();
      libraryApi?.dispose();
      restoreNovaLibraries();
      throw new Error(`Unrestricted app ${app.id} did not register an init() function`);
    }

    // Preserve the signed package identity/lifecycle metadata on the live
    // registered object. The legacy script predates .novaapp metadata and its
    // registerApp() config does not carry these fields.
    Object.assign(registered, {
      icon: app.icon || registered.icon,
      source: app.source,
      verified: app.verified === true,
      signer: app.signer || null,
      revoked: app.revoked === true,
      tampered: app.tampered === true,
      system: app.system === true,
      signature: app.signature || null,
      signing: app.signing || null,
      integrity: app.integrity || null,
      manifest: app.manifest || null,
      novabyte_app: app.novabyte_app,
      compiled_at: app.compiled_at,
      permissions: Array.isArray(app.permissions) ? app.permissions.slice() : (registered.permissions || []),
      optionalPermissions: Array.isArray(app.optionalPermissions) ? app.optionalPermissions.slice() : (registered.optionalPermissions || []),
      unrestrictedEntry: entryName,
      transparent: app.transparent === true,
      allowNestedWebview: app.allowNestedWebview === true,
    });

    const appOptions = { ...options };
    delete appOptions.novaLibraries;
    if (libraryApi) appOptions.novaLibraries = libraryApi;
    try {
      await registered.init.call(registered, container, state, appOptions);
    } catch (error) {
      restoreNativeControls?.();
      libraryApi?.dispose();
      throw error;
    } finally {
      restoreNovaLibraries();
    }

    // Host-rendered apps have no webview or sandbox to tear down. The app's
    // own onClose()/state cleanup remains the authoritative lifecycle hook,
    // exactly as it was for the legacy .js app.
    return {
      success: true,
      unrestricted: true,
      appId: app.id,
      windowId: state?.id,
      hostRendered: true,
      iframe: null,
      webview: null,
      cleanup: () => {
        restoreNativeControls?.();
        libraryApi?.dispose();
      },
    };
  }

  async function launchRootApp(app, container, state, options) {
    const entryName = app.unrestrictedEntry || app.manifest?.unrestrictedEntry;
    if (typeof entryName !== 'string' || !app.files?.[entryName]) {
      if (typeof Notify !== 'undefined') Notify.show?.({
        title: 'Root app could not start',
        body: 'The package does not contain its declared unrestrictedEntry JavaScript file.',
        type: 'error',
        appName: app.name || 'System',
      });
      if (typeof EventLog !== 'undefined') {
        EventLog.log({
          app: 'AppSandbox',
          category: 'security',
          severity: 'error',
          message: `Root launch blocked for ${app.id}: unrestricted entry missing`,
          data: { appId: app.id, permission: 'system:root', action: 'root-launch-blocked' },
        });
      }
      return null;
    }
    const reuseEntry = installRootApiAudit(app);
    recordRootAudit(app, 'Root execution started');
    app.__rootAccessActive = true;
    try {
      const result = await launchUnrestrictedHostApp(app, container, state, options, reuseEntry);
      const rootRecord = rootExecutionApps.get(app.id);
      if (rootRecord) rootRecord.entryLoaded = true;
      return result;
    } catch (error) {
      console.error(`[RootAccess] Root app ${app.id} failed to start:`, error);
      if (typeof Notify !== 'undefined') Notify.show?.({
        title: 'Root app failed to start',
        body: error?.message || 'The OS will reload to clear partially executed root code.',
        type: 'error',
        appName: app.name || 'System',
      });
      reloadAfterRootRevocation(`Root app ${app.id} failed to start`);
      return null;
    }
  }

  async function launchHome(app, container) {
    if (!container) throw new Error('Home surface container is required');
    await ensureExecutionPartitionClean(app?.id);
    if (typeof DefaultApps === 'undefined'
      || !DefaultApps.getAppsForCategory('home').some(candidate => candidate.id === app?.id)) {
      throw new Error('App is not registered as an available Home app');
    }
    const hasNxfUnits = hasNxfDeclaration(app);
    if (hasNxfUnits) app = executionAppForUnit(app).app;
    const state = {
      appId: app.id,
      content: container,
      element: null,
      homeSurface: true,
      cleanups: [],
    };
    const launchOptions = { homeSurface: true };
    if (!hasNxfUnits && hasRootExecutionGrant(app)) {
      return launchRootApp(app, container, state, launchOptions);
    }
    if (!hasNxfUnits && typeof UnrestrictedGate !== 'undefined' &&
        typeof UnrestrictedGate.checkUnrestrictedApp === 'function') {
      try {
        const verdict = await UnrestrictedGate.checkUnrestrictedApp(app);
        if (verdict.allowed) {
          app.__unrestrictedSandbox = true;
          log('debug', `Unrestricted Home execution granted for ${app.id}`);
          return await launchUnrestrictedHostApp(app, container, state, launchOptions);
        }
        log('debug', `Sandbox retained for Home app ${app.id}: ${verdict.reason}`);
      } catch (error) {
        app.__unrestrictedSandbox = false;
        log('warn', `Unrestricted Home check failed for ${app.id}; retaining sandbox`, {
          error: error?.message,
        });
      }
    }
    if (typeof app.entry !== 'string' || typeof app.files?.[app.entry] !== 'string') {
      throw new Error(`Home app ${app.id} is missing its packaged entry "${app.entry}"`);
    }

    if (!hasNxfUnits) app = { ...app, unit: 'main' };
    container.replaceChildren();
    const webview = createSandbox(app, container, state, launchOptions, true);
    webview.style.cssText += 'position:fixed;inset:0;width:100vw;height:100vh;z-index:10;';
    webview.setAttribute('aria-label', `${app.name || app.id} Home`);
    container.appendChild(webview);

    const sandboxId = webview.dataset.sandboxId;
    const sandbox = activeSandboxes.get(sandboxId);
    if (!sandbox) {
      webview.remove();
      throw new Error(`Home app sandbox ${sandboxId} was not registered`);
    }
    sandbox.homeSurface = true;
    startSandboxContentLoad(webview, app, state, launchOptions);

    return {
      success: true,
      appId: app.id,
      sandboxId,
      webview,
      cleanup: () => {
        if (!activeSandboxes.get(sandboxId)?.backgrounded) destroy(sandboxId);
      },
    };
  }

  // Launch an app in a sandboxed environment unless root access is active.
  async function launch(app, container, state, options = {}) {
    if (!container) {
      throw new Error('Container element is required');
    }

    const hasNxfUnits = hasNxfDeclaration(app);
    if (hasNxfUnits) {
      app = executionAppForUnit(app, options.unitName).app;
      options = { ...options, unitName: app.unit };
    }

    if (!hasNxfUnits && hasRootExecutionGrant(app)) return launchRootApp(app, container, state, options);
    await ensureExecutionPartitionClean(app.id);

    // Re-run the package-level security gate at every launch. Never trust a
    // cached boolean supplied by the caller: the gate re-checks bundle
    // provenance, first-party membership, integrity, and required grants.
    app.__unrestrictedSandbox = false;
    if (!hasNxfUnits && typeof UnrestrictedGate !== 'undefined' && typeof UnrestrictedGate.checkUnrestrictedApp === 'function') {
      try {
        const verdict = await UnrestrictedGate.checkUnrestrictedApp(app);
        if (verdict.allowed) {
          app.__unrestrictedSandbox = true;
          log('debug', `Unrestricted execution granted for ${app.id}`);
          return await launchUnrestrictedHostApp(app, container, state, options);
        } else {
          log('debug', `Sandbox retained for ${app.id}: ${verdict.reason}`);
        }
      } catch (err) {
        app.__unrestrictedSandbox = false;
        log('warn', `Unrestricted sandbox check failed for ${app.id}; retaining sandbox`, { error: err?.message });
      }
    }

    // Trusted transparent system apps used to launch through a bespoke
    // sandboxed <iframe> path (launchTrustedTransparentSystemApp, removed)
    // instead of the normal <webview> flow below. That fork existed to keep
    // trusted apps isolated from the parent document, but createSandbox()
    // already isolates every app via a per-app storage partition plus the
    // `sandbox` webview attribute — a stronger boundary than an iframe's
    // same-origin restriction — so the fork bought no real isolation.
    //
    // What it did buy, by accident, was breaking transparency: Chromium
    // composites a sandboxed iframe (no allow-same-origin) as opaque
    // regardless of the guest document's own background:transparent rules,
    // while <webview> honors `allowtransparency` + an explicit zero-alpha
    // background. Signed/trusted transparent apps went through the iframe
    // path and rendered as solid white; unsigned ones went through
    // createSandbox() below and rendered correctly. Routing both through
    // the same path fixes that, and app.transparent (handled inside
    // createSandbox) still applies regardless of app.system/verified/signer.

    // Clear container — any previous webview (and its listeners) goes away.
    container.innerHTML = '';

    if (!hasNxfUnits) app = { ...app, unit: 'main' };
    const runtime = hasNxfUnits ? 'webview' : await resolveRuntime(app);
    const webview = runtime === 'iframe'
      ? createIframeSandbox(app, state)
      : createSandbox(app, container, state, options, hasNxfUnits);
    container.appendChild(webview);

    // The shared system-webview service serializes first navigation across
    // all OS guests, leaving content-script registration time to complete.
    startSandboxContentLoad(webview, app, state, options);

    log('debug', `Launched ${app.name} in sandbox`);

    const sandboxId = webview.dataset.sandboxId;
    return {
      success: true,
      sandboxId,
      appId: app.id,
      windowId: state?.id,
      iframe: webview, // backward-compat alias
      webview: webview,
      cleanup: () => {
        if (!activeSandboxes.get(sandboxId)?.backgrounded) destroy(sandboxId);
      },
    };
  }

  function queueExecutionPartitionCleanup(appId) {
    if (!appId) return Promise.resolve();
    partitionCleanupRequired.add(appId);
    const prior = partitionCleanupPromises.get(appId) || Promise.resolve();
    const cleanup = prior.catch(() => {}).then(() => clearAppExecutionPartition(appId));
    partitionCleanupPromises.set(appId, cleanup);
    cleanup.then(() => {
      if (partitionCleanupPromises.get(appId) === cleanup) {
        partitionCleanupRequired.delete(appId);
        partitionCleanupPromises.delete(appId);
      }
    }, (error) => {
      // Keep the required marker after failure so the next launch retries and
      // fails closed instead of silently reusing dirty storage.
      log('error', `Required storage cleanup failed for ${appId}; future launch is blocked until retry succeeds`, error);
      if (partitionCleanupPromises.get(appId) === cleanup) partitionCleanupPromises.delete(appId);
    });
    return cleanup;
  }

  async function ensureExecutionPartitionClean(appId) {
    const pending = partitionCleanupPromises.get(appId);
    if (pending) {
      try { await pending; } catch { /* retry below; required marker remains set */ }
    }
    if (partitionCleanupRequired.has(appId)) {
      const activeSibling = [...activeSandboxes.values()].some(sandbox => sandbox.appId === appId);
      if (activeSibling) {
        throw new Error(`App storage cleanup for ${appId} is pending; close all existing windows before relaunching`);
      }
      await queueExecutionPartitionCleanup(appId);
    }
    if (partitionCleanupRequired.has(appId)) {
      throw new Error(`App storage cleanup has not succeeded for ${appId}; refusing to launch with a potentially dirty partition`);
    }
  }

  // Called by AppPermissionManager when a live app loses a sandbox capability.
  function handlePermissionRevoked(permission, appId) {
    if (!appId) return false;
    try { g.SandboxIpcKit?.revokeEventSubscriptions?.(appId, permission); }
    catch (error) { log('warn', 'Could not remove revoked event subscriptions', error); }
    for (const sandbox of activeSandboxes.values()) {
      if (sandbox.appId !== appId) continue;
      try { g.SandboxNetworkKit?.closeWebSocketsForRevokedPermission?.(sandbox, permission); }
      catch (error) { log('warn', 'Could not close sockets after network permission revocation', error); }
    }
    try { g.SandboxStorageKit?.revokeUnauthorizedFsWatchersForApp?.(appId); }
    catch (error) { log('warn', 'Could not stop unauthorized file watchers', error); }
    // Host-service state (tray icon, hotkeys, widgets, geofence watch,
    // background tasks, autofill provider) in every window of the app.
    try { g.SandboxHostServicesKit?.revokeSandboxSurfaces?.(appId, permission); }
    catch (error) { log('warn', 'Could not release host surfaces after permission revocation', error); }
    if (permission === 'system:background:live') {
      for (const [sandboxId, sandbox] of [...activeSandboxes.entries()]) {
        if (sandbox.appId !== appId) continue;
        sandbox.wantsBackgroundLive = false;
        if (sandbox.backgrounded) terminateBackground(sandboxId);
      }
    }
    if (permission === 'sandbox:nested-webview') {
      for (const sandbox of activeSandboxes.values()) {
        if (sandbox.appId !== appId) continue;
        try { sandbox.overlayCleanup?.(); } catch (error) { log('warn', 'App overlay cleanup failed after permission revocation', error); }
      }
      try { window.NovaSystemWebview?.revokeApp(appId); }
      catch (error) { log('warn', 'System webview cleanup failed after permission revocation', error); }
      return true;
    }
    // The frame policy is fixed at launch, so revoking sandbox:iframe also closes the app.
    if (permission !== 'sandbox:same-origin' && permission !== 'sandbox:iframe') return false;
    if (permission === 'sandbox:same-origin') partitionCleanupRequired.add(appId);
    const affected = [...activeSandboxes.entries()]
      .filter(([, sandbox]) => sandbox.appId === appId)
      .map(([sandboxId, sandbox]) => ({ sandboxId, windowId: sandbox.windowId }));
    for (const { sandboxId, windowId } of affected) {
      try {
        if (windowId && typeof WM !== 'undefined' && typeof WM.closeWindow === 'function') {
          WM.closeWindow(windowId);
        } else {
          destroy(sandboxId);
        }
      } catch (error) {
        log('warn', `Could not close ${appId} after sandbox:same-origin revocation`, error);
        destroy(sandboxId);
      }
    }
    if (![...activeSandboxes.values()].some(sandbox => sandbox.appId === appId)) {
      queueExecutionPartitionCleanup(appId).catch(() => {});
    }
    return true;
  }

  // Destroy a sandbox by ID. Tears down listeners, WebSockets, event
  // subscriptions, open dialogs, and unregisters app files from the serve
  // route. Safe to call multiple times — second call is a no-op.
  function destroy(sandboxId) {
    const sandbox = activeSandboxes.get(sandboxId);
    if (!sandbox) return false;
    // Reentrancy guard: a second caller (e.g. closeWindow racing with
    // uninstall) could otherwise see the same `sandbox` between our get
    // and our delete below, run cleanup twice, and double-close
    // WebSockets / double-remove the dialog overlay. Delete first, then
    // tear down — sandbox.cleanup is still callable via the local ref.
    activeSandboxes.delete(sandboxId);
    const pushRun = pushUnitRuns.get(sandbox.appId);
    if (pushRun?.sandboxId === sandboxId) {
      clearTimeout(pushRun.timer);
      pushUnitRuns.delete(sandbox.appId);
      pushRun.wrapper?.remove();
    }
    cancelAppIpcForSandbox(sandboxId);

    // sandbox.cleanup (set up in createSandbox) does the actual teardown:
    // aborts the message listener, detaches OS event subs, closes WebSockets,
    // removes any open file dialog overlay, and detaches the error-handling
    // / permission-gate / fullscreen listeners.
    if (typeof sandbox.cleanup === 'function') {
      sandbox.cleanup();
    }

    // Remove the webview element from the DOM. Without this, a backgrounded
    // sandbox (whose webview lives in #background-app-host) would leak the
    // element and its renderer process forever, even after destroy().
    const webview = sandbox.webview;
    if (webview && webview.parentNode) {
      webview.parentNode.removeChild(webview);
    }
    sandbox.disposeParkedWindow?.();

    // Unregister app files from the Express serve route. Best-effort —
    // failures here don't affect the sandbox teardown.
    fetch(`/api/apps/serve/unregister/${encodeURIComponent(sandboxId)}`, { method: 'DELETE' })
      .catch(() => {});

    // Same-origin gating (sanitizeSandboxAttr, above) only controls whether
    // the guest's raw cookies/localStorage/sessionStorage land on a real,
    // stable origin vs an opaque one — it does NOT stop those DOM storage
    // APIs from writing to disk. The persist:app_<appId> partition is a
    // separate Chromium mechanism, set unconditionally in createSandbox(),
    // so an opaque-origin (unpermissioned) app's raw storage writes still
    // survive relaunch under that same reused partition. That's the actual
    // gap sandbox:same-origin's wording ("cookies/localStorage/sessionStorage
    // on the shared origin") implies should NOT persist for these apps.
    //
    // nova:storage:* is unaffected by this — it's a completely separate,
    // host-shell-side IndexedDB, isolated by account, app id and signer, not by this
    // partition. Wiping the partition here never touches it.
    //
    // Only wipe for apps that weren't granted allow-same-origin at
    // creation. Best-effort: a failure here shouldn't block teardown.
    const appId = sandbox.appId;
    // Do not wipe the app-id partition while another window of the same app
    // is still running; all those windows share the same persisted partition.
    const anotherWindowUsesPartition = [...activeSandboxes.values()].some(entry => entry.appId === appId);
    const webviewHasSameOrigin = !!sandbox.webview
      && typeof sandbox.webview.getAttribute === 'function'
      && (sandbox.webview.getAttribute('sandbox') || '').split(/\s+/).includes('allow-same-origin');
    // The effective sandbox attribute is authoritative here. A permission
    // grant without the manifest flag does not add allow-same-origin, so its
    // partition still needs the normal cleanup when the final window closes.
    const mustClearPartition = partitionCleanupRequired.has(appId) || !webviewHasSameOrigin;
    if (appId && mustClearPartition && !anotherWindowUsesPartition) {
      queueExecutionPartitionCleanup(appId).catch(e => {
        log('error', 'destroy() — failed to clear storage partition for', appId, e);
      });
    }

    // activeSandboxes.delete(sandboxId) already ran at the top of this
    // function — that early delete is the reentrancy guard, see the
    // comment there for why.
    // A badge is a view of live state — a closed app has no live state. The
    // badge is the app's, so it only goes away with the app's last window
    // (anotherWindowUsesPartition is "some other window of this app is
    // live", computed above).
    try {
      if (!anotherWindowUsesPartition && appBadgeState.delete(appId)) publishBadge(appId);
    } catch (_) { /* best-effort */ }
    // fs watchers push into the window (sandbox) that registered them: only
    // this sandbox's watchers have nowhere to go. Stopping the whole app's
    // here silently took the other windows' watchers away.
    try {
      for (const [watcherId, watcher] of [...fsWatchers.entries()]) {
        if (watcher?.sandbox === sandbox || watcher?.webview === webview) stopFsWatcher(watcherId);
      }
    } catch (_) { /* best-effort */ }
    log('debug', `Destroyed sandbox: ${sandboxId}`);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'AppSandbox', category: 'security', severity: 'info', message: `Destroyed sandbox ${sandboxId}`, data: { appId: sandbox.appId, sandboxId } });
    }

    return true;
  }

  // Push a background-wake event into a specific sandbox's guest page.
  // Narrow, purpose-built wrapper around the internal respond() push
  // mechanism — not a general "send anything into any sandbox" API, since
  // that would let a caller forge arbitrary IPC responses. This only ever
  // sends the one wake payload shape AppScheduler produces, to a sandbox
  // that scheduler itself just created or already knows about.
  function dispatchBackgroundWake(sandboxId, payload) {
    const sandbox = activeSandboxes.get(sandboxId);
    if (!sandbox || !sandbox.webview) return false;
    if (!sandbox.ready) {
      if (!Array.isArray(sandbox.pendingBackgroundWakes)) sandbox.pendingBackgroundWakes = [];
      if (sandbox.pendingBackgroundWakes.length) return 'queued';
      sandbox.pendingBackgroundWakes.push({ payload: payload || {} });
      return 'queued';
    }
    respond(sandbox.webview, 'nova:background:wake', generateRequestId(), payload || {});
    return true;
  }

  // Get active sandbox info by ID.
  function getSandbox(sandboxId) {
    return activeSandboxes.get(sandboxId) || null;
  }

  // Mark a sandbox as running without a window, for apps holding
  // system:background:live. The webview must stay exactly where it is in the
  // DOM: removing or reparenting a <webview> destroys its guest process, so
  // the caller hides the old window instead of removing it.
  function detachToBackground(sandboxId) {
    const sandbox = activeSandboxes.get(sandboxId);
    if (!sandbox) return false;

    sandbox.backgrounded = true;
    sandbox.backgroundedAt = new Date().toISOString();
    // Distinct from backgrounded/backgroundedAt: this never gets cleared
    // by reattachFromBackground(), so wm.js can tell "first time going to
    // background" (show the 'started running' toast) apart from "resuming
    // background mode after a reattach-then-close cycle" (skip the toast —
    // it never actually stopped).
    sandbox.everBackgrounded = true;
    // windowId no longer refers to a live window once the window is gone —
    // keep the old value around under a different key for diagnostics
    // (Inspector, EventLog) rather than silently dropping it.
    sandbox.lastWindowId = sandbox.windowId;
    sandbox.windowId = null;

    log('debug', `Detached sandbox ${sandboxId} to background host`);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'AppSandbox', category: 'security', severity: 'info', message: `${sandbox.appId} kept alive in background`, data: { appId: sandbox.appId, sandboxId } });
    }
    return true;
  }

  // Fully stop a backgrounded sandbox — the Terminate action's actual
  // effect. This is just destroy(): once a sandbox is in the background
  // host rather than a window, ending it is identical to a normal
  // teardown, since there's no window to also close.
  function terminateBackground(sandboxId) {
    return destroy(sandboxId);
  }

  // Counterpart to detachToBackground(). A parked window already contains the
  // webview, so nothing moves. A headless sandbox (scheduler or autostart, in
  // #background-app-host) has to be moved into the window, which reloads it.
  function reattachFromBackground(sandboxId, container, state) {
    const sandbox = activeSandboxes.get(sandboxId);
    if (!sandbox || !sandbox.webview) return false;
    if (!container) return false;

    if (!container.contains?.(sandbox.webview)) {
      container.innerHTML = '';
      container.appendChild(sandbox.webview);
    }

    sandbox.backgrounded = false;
    sandbox.backgroundedAt = null;
    sandbox.state = state;
    sandbox.windowId = state?.id;
    // Deliberately NOT resetting wantsBackgroundLive here. The process
    // never stopped, so a session opt-out remains in effect if the user
    // closes this window again. The permission grant still controls whether
    // keep-alive is allowed at close time.

    log('debug', `Reattached sandbox ${sandboxId} from background host to window ${state?.id}`);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'AppSandbox', category: 'security', severity: 'info', message: `${sandbox.appId} reattached from background`, data: { appId: sandbox.appId, sandboxId, windowId: state?.id } });
    }
    return true;
  }

  // Get all active sandboxes as an array.
  function getAllSandboxes() {
    // Spread the map key in as `sandboxId` on each entry — callers like
    // WM.closeWindow() need to look up a sandbox by windowId/appId and then
    // act on that specific instance (detachToBackground/terminateBackground),
    // and both of those take a sandboxId string, not the object itself.
    return Array.from(activeSandboxes.entries()).map(([sandboxId, sandbox]) => ({ sandboxId, ...sandbox }));
  }

  // Clear the on-disk storage partitions for a given app id
  // (persist:app_<appId> and persist:app_<appId>_webcontent). This is a
  // separate Chromium storage partition from the host window's
  // localStorage/IndexedDB/OPFS, and from the app's FS/OPFS data
  // folder cleaned up elsewhere — none of those touch these partitions.
  //
  // Callers that fully remove an app's data (uninstall, "wipe all
  // data", factory reset) must call this too, or the app's cookies,
  // IndexedDB, cache, and nested-site browser data survive on disk.
  //
  // Safe to call even if the app was never launched (partition simply
  // doesn't exist yet, and gets created+immediately-cleared, which is
  // harmless).
  async function clearAppPartitionsByName(appId, partitionNames) {
    if (!appId) throw new Error('appId is required to clear app storage');
    if (!partitionNames.length) return;

    // ClearData only works after a real same-origin navigation in the target
    // partition. Failure to register/navigate/clear is an error, never a
    // successful no-op: callers use the result to decide whether a new app
    // renderer may safely reuse the partition.
    const sandboxId = 'sandbox_clr_' + String(appId).replace(/[^\w.-]/g, '_') + '_' + Date.now();
    let baseUrl;
    const files = { 'index.html': encodeBase64Utf8('<!doctype html><html><body></body></html>') };
    const regRes = await fetch('/api/apps/serve/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sandboxId, files }),
    });
    if (!regRes.ok) throw new Error('Storage cleanup page registration failed: ' + regRes.status);
    ({ baseUrl } = await regRes.json());
    if (typeof baseUrl !== 'string' || !baseUrl) {
      await fetch('/api/apps/serve/unregister/' + encodeURIComponent(sandboxId), { method: 'DELETE' }).catch(() => {});
      throw new Error('Storage cleanup page registration returned no base URL');
    }

    const clearPartition = partitionName => new Promise((resolve, reject) => {
      const wv = document.createElement('webview');
      wv.setAttribute('partition', 'persist:' + partitionName);
      wv.style.cssText = 'position:absolute;width:0;height:0;opacity:0;pointer-events:none;';
      const clearTypes = { appcache: true, cache: true, cookies: true, fileSystems: true, indexedDB: true, localStorage: true, webSQL: true };
      let settled = false;
      let clearing = false;
      const finish = error => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        wv.removeEventListener('loadstop', onLoadStop);
        wv.removeEventListener('loadabort', onLoadAbort);
        window.NovaSystemWebview?.cancelInitialNavigation?.(wv);
        try { wv.remove(); } catch { /* already removed */ }
        if (error) reject(error); else resolve();
      };
      const onLoadStop = () => {
        if (settled || clearing) return;
        clearing = true;
        try {
          wv.clearData({}, clearTypes, () => finish());
        } catch (error) {
          finish(new Error('clearData failed for partition ' + partitionName + ': ' + (error?.message || error)));
        }
      };
      const onLoadAbort = event => finish(new Error('Storage cleanup navigation failed for ' + partitionName + (event?.reason ? ': ' + event.reason : '')));
      const timeoutId = setTimeout(() => finish(new Error('Storage cleanup timed out for partition ' + partitionName)), CLEAR_PARTITION_TIMEOUT_MS);
      wv.addEventListener('loadstop', onLoadStop);
      wv.addEventListener('loadabort', onLoadAbort);
      document.body.appendChild(wv);
      const url = window.location.origin + baseUrl + '/index.html';
      if (typeof window.NovaSystemWebview?.navigateInitial === 'function') {
        window.NovaSystemWebview.navigateInitial(wv, url);
      } else {
        wv.src = url;
      }
    });

    try {
      await Promise.all(partitionNames.map(clearPartition));
    } finally {
      // The temporary served page must not accumulate in the server registry.
      await fetch('/api/apps/serve/unregister/' + encodeURIComponent(sandboxId), { method: 'DELETE' }).catch(error => {
        log('warn', 'Could not unregister temporary storage-cleanup page', error);
      });
    }
  }

  /** Every partition name an app has ever ridden: legacy single-user and
   *  the active owner's scoped variants (guest partitions are volatile and
   *  need no clearing). */
  function appPartitionNames(appId) {
    const app = typeof AppRegistry !== 'undefined'
      ? AppRegistry.getApp?.(appId) || AppRegistry.getOwnerBinding?.(appId)
      : null;
    const base = app?.partitionId || `app_${appId}`;
    if (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.()) {
      const owner = String(NovaUserScope.ownerUid() || '');
      if (owner === 'guest') return [];
      const prefix = owner ? `u${owner}_` : '';
      return [`${prefix}${base}`, `${prefix}${base}_webcontent`];
    }
    return [base, `${base}_webcontent`];
  }

  async function clearAppExecutionPartition(appId) {
    return clearAppPartitionsByName(appId, appPartitionNames(appId));
  }

  async function clearAppPartition(appId) {
    return clearAppPartitionsByName(appId, appPartitionNames(appId));
  }

  // Clear storage partitions for multiple apps in parallel. Used by
  // bulk operations (wipe all data, factory reset).
  function clearAppPartitions(appIds) {
    return Promise.all((appIds || []).map(clearAppPartition)).then(() => {});
  }

// Public API — the original IIFE return surface of
// js/platform/security/app-sandbox.js. Every flat-closure reference now
// resolves through the kit const-binds above; the test-only _resetState is
// split across the owning libraries' kit reset hooks (same end state and
// same relative reset order as the original flat surface).

const AppSandbox = {
  createSandbox,
  launch,
  launchHome,
  destroy,
  handlePermissionRevoked,
  enforceVpnBoundary,
  getSandbox,
  getAllSandboxes,
  getBadge,
  uninstallThroughAppManagement,
  clearAppPartition,
  clearAppPartitions,
  clearAppAlarms,
  pauseAppAlarms,
  resumeAppAlarms,
  // storageClear/clearAllStorage clear nova:storage (a separate,
  // host-shell-side IndexedDB keyed by account, app id and signer — see storageClear
  // above) which clearAppPartition(s) never touches, since that only
  // wipes the webview's own persist:app_<appId> partition. Uninstall
  // and factory-reset callers need both: clearAppPartition(appId) for
  // the app and nested-site webview partitions, storageClear(appId) or clearAllStorage()
  // for this store.
  storageClear,
  migrateOwnerData: migrateStorageOwner,
  clearAllStorage,
  // Storage ledger — per-app budgets, accounting, and shared-access audit
  // (the "logical UID" layer). Settings (trusted host tier) reads the
  // snapshot for its storage/privacy dashboard; uninstall/clear-data flows
  // call removeApp/resetForApp. Apps never see any of this over IPC.
  storageLedger: StorageLedger,
  storageLedgerSnapshot,
  macPolicy: MacPolicy,
  macPolicySnapshot,
  detachToBackground,
  terminateBackground,
  dispatchBackgroundWake,
  reattachFromBackground,
  getRootAuditLog: getRootAuditEntries,
  isRootExecutionApp,
  subscribeRootAudit(callback) {
    if (typeof callback !== 'function') throw new TypeError('Root audit subscriber must be a function');
    rootAuditSubscribers.add(callback);
    return () => rootAuditSubscribers.delete(callback);
  },
  reloadAfterRootRevocation,
  dispatchIsolatedProcessRequest,

  // Internal exports for testing and advanced consumers. Not covered by
  // stability guarantees — do not depend on these in production code.
  _internal: {
    escapeHtml,
    sanitizeSandboxAttr,
    injectCapabilityShim,
    buildLibraryBootstrap,
    buildUnrestrictedLibraryApi,
    buildHostLinks,
    launchUnrestrictedHostApp,
    loadAppContent,
    encodeBase64Utf8,
    decodeBase64Utf8,
    generateRequestId,
    resolveAndClassifyUrl,
    resolveAndClassifyWebSocketUrl,
    isInternalHost,
    handlePermissionRevoked,
    enforceVpnBoundary,
    GUEST_FORBIDDEN_IPC_APIS,
    appBadgeState,
    fsWatchers,
    fsWatchConfig,
    stopFsWatchersForApp,
    clearAppAlarms,
    deliverShareTarget,
    normalizedShareTargetMimes,
    shareTargetMatches,
    storageUserQuotaBytes,
    deliverPushMessage,
    flushPushQueue,
    loadPushState,
    ensurePushConnection,
    cleanupSandboxRecord,
    clearAppPartitionsByName,
    ensureExecutionPartitionClean,
    partitionCleanupRequired,
    parsePositiveInt,
    validateStorageKey,
    handleStorageGet,
    handleAPICall,
    dispatchIsolatedProcessRequest,
    respond,
    normalizeFsSavePayload,
    normalizePickerAcceptList,
    pickerAcceptMatcher,
    looksLikeUtf8Text,
    setupAPIBridge,
    API_HANDLERS,
    buildCapabilityShim,
    buildNovaOSFacadeSource,
    deferPackagedScripts,
    buildIsolatedTransportScript,
    isNestedWebviewOptedIn,
    isNestedWebviewPermitted,
    isEscapePopupsOptedIn,
    setupSandboxPopupHandler,
    loadAppContent,
    stableServeAppId,
    RELAXED_CSP_META,
    ...(window.__NOVA_TEST_MODE__ === true ? {
      // Test-only reset — split across the owning libraries exactly like
      // the original flat surface reset (same end state; each owner's
      // reset preserves the original statement order inside its own
      // chunk of state).
      _resetState() {
        g.SandboxRootAuditKit._resetState();
        activeSandboxes.clear();
        g.SandboxNetworkKit._resetState();
        g.SandboxIpcKit._resetState();
        partitionCleanupPromises.clear();
        partitionCleanupRequired.clear();
        g.SandboxStorageKit._resetState();
        g.SandboxWebviewKit._resetState();
      },
      installRootApiAudit,
    } : {}),
    _activeSandboxes: activeSandboxes,
    _eventSubscriptions: eventSubscriptions,
    _openDialogs: openDialogs,
  },
};

if (typeof window !== 'undefined') {
  window.AppSandbox = AppSandbox;
  // Taskbar badge store (session-only, written by the nova:badge:*
  // handlers, read by the taskbar renderer in the launcher). Read-only
  // view on purpose — the only writers are the permission-gated handlers.
  // appBadgeState lives inside the AppSandbox closure, so go through its
  // public getter. Referencing the Map from here threw a ReferenceError
  // on every taskbar refresh.
  window.NovaAppBadges = Object.freeze({
    get: function(appId) {
      return AppSandbox.getBadge(appId);
    },
  });
}

const SandboxLifecycleKit = {
  CLEAR_PARTITION_TIMEOUT_MS, appPartitionNames, cleanupSandboxRecord, clearIframeBlock, clearAppExecutionPartition, clearAppPartition, clearAppPartitions, clearAppPartitionsByName, createIframeSandbox, createSandbox, destroy, detachToBackground, dispatchBackgroundWake, ensureExecutionPartitionClean, getAllSandboxes, getSandbox, handlePermissionRevoked, launch, launchHome, launchRootApp, launchUnrestrictedHostApp, liveSandboxForApp, partitionCleanupPromises, partitionCleanupRequired, queueExecutionPartitionCleanup, reattachFromBackground, terminateBackground, uninstallThroughAppManagement,
  AppSandbox,
};
g.SandboxLifecycleKit = SandboxLifecycleKit;

export { AppSandbox, SandboxLifecycleKit };

