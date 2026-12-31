'use strict';

// os.sandbox-webview — webview setup + injected script builders.
//
// Extracted verbatim from js/platform/security/app-sandbox.js.
// the nested-webview and
// popup opt-in gates, the isolated-transport script builder, the
// buildNovaOSFacadeSource guest facade, the capability shim, the CSP meta
// builders, deferPackagedScripts, the NovaLib library bootstrap
// (libraryLoaderScript/buildLibraryBootstrap/importLibraryModule/
// buildUnrestrictedLibraryApi — the single library loader implementation
// for both the sandboxed page bootstrap and the unrestricted host),
// injectCapabilityShim, loadAppContent, the default app shell and error
// page, sanitizeSandboxAttr and the sandbox popup handler.

const g = (typeof window !== 'undefined' ? window : globalThis);
const { grantedFor, liveMediaLeaseKinds, t } = g.SandboxPermissionsKit;
const { StorageLedger } = g.SandboxStorageKit;
const { ALLOWED_EVENT_NAMES, IPC_MARKER, decodeBase64Utf8, encodeBase64Utf8, escapeHtml, generateRequestId, generateSandboxId, handleAppInstall, log, respond, respondError, setupAPIBridge } = g.SandboxIpcKit;
const { resolveAndClassifyUrl } = g.SandboxNetworkKit;
const { buildVpnBoundaryPolicy, isExternalFramesPermitted, isVpnBoundaryRequired, isVpnProviderGranted } = g.SandboxVpnKit;

  // Stable per-app serving alias. Besides the per-session path (see
  // generateSandboxId), the server also publishes this app's bundled files
  // under `sandbox_<appId>` with NO unique suffix — a URL that survives
  // relaunches, which is what makes pre-registered OAuth/redirect callback
  // URLs possible (register
  // `https://localhost:3003/api/apps/serve/sandbox_<appId>/callback.html`
  // with the provider once; it resolves to the most recent launch). Only ids
  // matching the platform's app-id shapes are eligible — reverse-domain
  // package ids (app-package.js install validation) and webapp_ shortcut ids.
  // Anything else degrades to session-only serving, exactly as before the
  // alias existed, so an unexpected id can never break a launch.
  const APP_SERVE_APP_ID_PATTERN = /^(?:webapp_[a-z0-9._-]{1,112}|[a-z][a-z0-9]*(?:\.[a-z0-9]+)+)$/;

  // Per-sandbox liveness heartbeat cadence for the server-side app-serve
  // registry (server prunes entries idle for 30 minutes — six missed beats,
  // so plenty of margin for a dropped request).
  const APP_SERVE_HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;

  function stableServeAppId(appId) {
    return (typeof appId === 'string' && appId.length <= 128 && APP_SERVE_APP_ID_PATTERN.test(appId))
      ? appId
      : null;
  }

  async function handleNestedWebview({ payload, requestId, app, webview, sandbox }) {
    if (isVpnProviderGranted(app)
      || !sandbox?.nestedWebviewOptedIn
      || typeof AppPermissionManager === 'undefined'
      || !grantedFor(app, 'sandbox:nested-webview')) {
      return respondError(webview, 'nova:nested-webview', requestId, 'PERMISSION_DENIED', 'sandbox:nested-webview permission required');
    }
    const service = window.NovaSystemWebview;
    if (typeof service?.handleRequest !== 'function') {
      return respondError(webview, 'nova:nested-webview', requestId, 'UNAVAILABLE', 'NovaByte System Webview service is unavailable');
    }
    return service.handleRequest({
      payload,
      requestId,
      app,
      webview,
      sandbox,
      callbacks: {
        respond,
        respondError,
        generateRequestId,
        log,
        canNavigate: url => canNestedWebviewNavigate(app, url),
        setupPermissionRequestGate: child => setupPermissionRequestGate(child, app, { promptForSite: true }),
      },
    });
  }

  // Error handling

  function setupErrorHandling(webview, app) {
    const teardown = [];

    // loadabort fires when webview navigation is cancelled (network error,
    // blocked URL, etc.). Surface it so we can see why apps fail to load.
    const loadAbortHandler = (event) => {
      log('error', `Load aborted in ${app.name}:`, event.reason);
      if (typeof EventLog !== 'undefined') {
        EventLog.log({ app: 'AppSandbox', category: 'apps', severity: 'error', message: `Load aborted in ${app.name}: ${event.reason}`, data: { appId: app.id } });
      }
    };
    webview.addEventListener('loadabort', loadAbortHandler);
    teardown.push(() => webview.removeEventListener('loadabort', loadAbortHandler));

    // consolemessage proxies console output from the webview's separate
    // renderer process. We can't attach to contentWindow directly due to
    // process isolation, so this is the only surface for runtime visibility.
    // Chromium's event is {message, level, line, sourceId} with level
    // -1 (verbose) .. 0 (info) .. 1 (warning) .. 2 (error): describeGuestConsole
    // maps it. Debug stays console-only; every other level reaches the mirror.
    const consoleHandler = (event) => {
      const entry = describeGuestConsole(event);
      if (entry && entry.level !== 'debug') {
        log(entry.level, `guest console app=${app?.id || app?.name || 'unknown'}${entry.text}`);
      }
    };
    webview.addEventListener('consolemessage', consoleHandler);
    teardown.push(() => webview.removeEventListener('consolemessage', consoleHandler));

    return () => {
      for (const fn of teardown) {
        try { fn(); } catch (e) { log('debug', 'error-handling teardown step threw', e); }
      }
    };
  }

  // Chromium's <webview> 'consolemessage' event is {message, level, line,
  // sourceId} with level -1 (verbose) .. 0 (info) .. 2 (error). Returns null
  // for a line that carries nothing worth mirroring.
  function describeGuestConsole(event) {
    if (!event || typeof event.message !== 'string' || !event.message) return null;
    const chromiumLevels = { '-1': 'debug', 0: 'info', 1: 'warn', 2: 'error' };
    let level = Number.isInteger(event.level)
      ? (chromiumLevels[event.level] ?? (event.level >= 2 ? 'error' : 'debug'))
      : (typeof event.level === 'string' ? event.level : 'info');
    if (level !== 'debug' && level !== 'info' && level !== 'warn' && level !== 'error') level = 'info';
    let srcLine = '';
    if (typeof event.sourceId === 'string' && event.sourceId) {
      const base = event.sourceId.split('/').pop();
      const line = Number.isInteger(event.line) ? event.line : (Number.isFinite(event.lineNumber) ? event.lineNumber : null);
      srcLine = ` [${base}${line !== null && line !== undefined ? ':' + line : ''}]`;
    }
    return { level, text: `${srcLine} ${event.message}` };
  }

  // Permission request gate (webview-level device permissions)
  //
  // Gate webview-level permission requests (geolocation, media) against
  // AppPermissionManager. The sandboxed webview's permissionrequest event is
  // the only enforcement surface for these device features at the
  // renderer-process boundary. Unrecognised permissions are denied by
  // default — fail-closed is the safe choice.
  function sitePermissionOrigin(event, webview) {
    const candidates = [
      event?.request?.url,
      event?.url,
      typeof webview?.getURL === 'function' ? webview.getURL() : '',
      webview?.src,
    ];
    for (const candidate of candidates) {
      if (typeof candidate !== 'string') continue;
      try {
        const url = new URL(candidate);
        if (url.protocol === 'https:' || url.protocol === 'http:') return url;
      } catch {
        continue;
      }
    }
    return null;
  }

  async function requestHostSitePermission(app, permission, event, webview, decisions, pendingPrompts) {
    const url = sitePermissionOrigin(event, webview);
    if (!url) {
      log('warn', `Denied ${permission} request for ${app?.id || 'unknown app'} without an HTTP(S) origin`);
      return false;
    }
    if (permission === 'geolocation' && url.protocol !== 'https:') {
      log('warn', `Denied insecure geolocation request for ${app?.id || 'unknown app'} at ${url.origin}`);
      return false;
    }

    const key = `${app?.id || 'unknown'}:${permission}:${url.origin}`;
    if (decisions.has(key)) return decisions.get(key);
    if (pendingPrompts.has(key)) return pendingPrompts.get(key);

    const pending = (async () => {
      try {
        if (typeof g.showModal !== 'function') {
          log('warn', `Could not prompt for ${permission} at ${url.origin}: host modal is unavailable`);
          return false;
        }
        const titleKey = permission === 'geolocation'
          ? 'apps.browser.permissions.locationTitle'
          : 'apps.browser.permissions.cameraTitle';
        const bodyKey = permission === 'geolocation'
          ? 'apps.browser.permissions.siteLocationPrompt'
          : 'apps.browser.permissions.siteMediaPrompt';
        const title = t(titleKey) || (permission === 'geolocation' ? 'Location access' : 'Camera or microphone access');
        const body = t(bodyKey, { origin: url.origin })
          || `Allow ${url.origin} to access ${permission === 'geolocation' ? 'your location' : 'your camera or microphone'}?`;
        const allowed = await g.showModal(
          title,
          body,
          [
            { label: t('apps.browser.permissions.block') || 'Block', value: false },
            { label: t('apps.browser.permissions.allow') || 'Allow', value: true, primary: true },
          ]
        );
        const decision = allowed === true;
        decisions.set(key, decision);
        return decision;
      } catch (error) {
        log('error', `Could not show the ${permission} site permission prompt for ${url.origin}`, error);
        return false;
      } finally {
        pendingPrompts.delete(key);
      }
    })();
    pendingPrompts.set(key, pending);
    return pending;
  }

  function setupPermissionRequestGate(webview, app, options = {}) {
    // Sandboxed app guests keep the native-API/default-deny policy. Only
    // webapp guests and host-created nested guests can use the site prompt.
    const promptForSite = options.promptForSite === true || app?.type === 'webapp';
    const sitePermissionDecisions = new Map();
    const pendingSitePermissionPrompts = new Map();
    // NW.js/Chromium can surface the same underlying permission request more
    // than once. Calling allow()/deny() twice on that request throws
    // `Permission has already been decided`. WeakSet keeps this one-shot
    // without retaining request objects after Chromium releases them.
    const decidedRequests = new WeakSet();

    const decide = (e, allowed) => {
      const request = e?.request;
      if (!request || (typeof request.allow !== 'function' && typeof request.deny !== 'function')) return;
      if (decidedRequests.has(request)) return;
      decidedRequests.add(request);
      try {
        if (allowed && typeof request.allow === 'function') request.allow();
        else if (!allowed && typeof request.deny === 'function') request.deny();
      } catch (err) {
        // Chromium may auto-resolve a request between the guard and the call.
        // That is harmless; don't turn it into an uncaught app error.
        log('debug', `Permission request for ${app?.id || 'unknown app'} was already decided`, err?.message || err);
      }
    };

    const handler = (e) => {
      if (!e?.request || decidedRequests.has(e.request)) return;
      // Without this, <webview> denies as soon as the listener returns, so an
      // allow() after the host prompt throws "already decided".
      e.preventDefault?.();
      if (e.permission === 'fullscreen') {
        // Fullscreen is not granted automatically to sandboxed apps — the
        // OS-level replacement (nova:window:setFullscreen) covers the taskbar
        // and owns window bounds, which the browser API cannot.
        decide(e, false);
        return;
      }
      if (e.permission === 'pointerLock') {
        // The browser pointer lock IS allowed for the app's own content: it
        // is confined to this webview's own viewport, needs no OS-level
        // grant, and is what nova:window:setPointerLock drives underneath
        // (real trapping + movementX/movementY, not a cursor-hide mock).
        decide(e, true);
        return;
      }
      if (e.permission === 'geolocation') {
        if (!promptForSite || !grantedFor(app, 'device:geolocation')) {
          decide(e, false);
          return;
        }
        requestHostSitePermission(app, 'geolocation', e, webview, sitePermissionDecisions, pendingSitePermissionPrompts)
          .then(allowed => decide(e, allowed))
          .catch(error => {
            log('error', `Geolocation permission prompt failed for ${app?.id || 'unknown app'}`, error);
            decide(e, false);
          });
        return;
      }
      if (e.permission === 'media') {
        // NW.js exposes one generic media request. Work out which devices it is
        // for, then require consent for exactly those (not always both):
        //  1. explicit media types on the event, if this runtime provides them;
        //  2. else the facade's lease (nova:device:camera|microphone just
        //     authorised these kinds for this app);
        //  3. else unknown, so fail closed unless BOTH devices are granted.
        const req = e.request || {};
        const hinted = e.mediaTypes || req.mediaTypes;
        let kinds = [];
        if (Array.isArray(hinted) && hinted.length) {
          kinds = hinted.map(k => (k === 'audio' ? 'microphone' : k === 'video' ? 'camera' : null)).filter(Boolean);
        } else if (typeof req.audio === 'boolean' || typeof req.video === 'boolean') {
          if (req.audio) kinds.push('microphone');
          if (req.video) kinds.push('camera');
        }
        if (!kinds.length) kinds = liveMediaLeaseKinds(app?.id);
        if (!kinds.length) kinds = ['camera', 'microphone'];
        // 'screen' / 'system-audio' leases come from nova:media:getDisplayMedia
        // and getSystemAudio, whose streams are desktop captures gated by
        // their own permissions.
        const MEDIA_KIND_PERMISSIONS = {
          camera: 'device:camera', microphone: 'device:microphone',
          screen: 'device:screen-capture', 'system-audio': 'device:audio-loopback',
        };
        const mediaOk = kinds.every(k => grantedFor(app, MEDIA_KIND_PERMISSIONS[k]));
        if (!mediaOk) {
          decide(e, false);
          return;
        }
        if (!promptForSite) {
          decide(e, true);
          return;
        }
        requestHostSitePermission(app, 'media', e, webview, sitePermissionDecisions, pendingSitePermissionPrompts)
          .then(allowed => decide(e, allowed))
          .catch(error => {
            log('error', `Media permission prompt failed for ${app?.id || 'unknown app'}`, error);
            decide(e, false);
          });
        return;
      }
      // Default-deny any permission we don't explicitly handle. The previous
      // implementation left these to the webview's default, which is
      // non-portable and can silently allow access.
      decide(e, false);
    };
    webview.addEventListener('permissionrequest', handler);
    return () => {
      webview.removeEventListener('permissionrequest', handler);
      sitePermissionDecisions.clear();
      pendingSitePermissionPrompts.clear();
    };
  }

  // Capability shim
  //
  // Injected as the first <script> in every packaged app's HTML. Overrides
  // fetch / XHR / eval / sendBeacon so apps that use standard web APIs work
  // transparently — all network goes through the IPC bridge where
  // permissions are enforced. connect-src 'none' in the served CSP ensures
  // nothing bypasses this at the browser level.
  //
  // The shim also exposes window.nova for apps that want to call the IPC
  // bridge directly (e.g. to request permissions or subscribe to events).

  // A package may opt in to mediated nested webviews with allowNestedWebview
  // or by declaring sandbox:nested-webview. The API can then be exposed
  // before consent so apps can request the grant at runtime; every host
  // operation still checks the active user-controlled grant.
  function isNestedWebviewOptedIn(app) {
    if (!app) return false;
    const declaredPermissions = [
      ...(Array.isArray(app.permissions) ? app.permissions : []),
      ...(Array.isArray(app.manifest?.permissions) ? app.manifest.permissions : []),
    ];
    return app.allowNestedWebview === true
      || app.manifest?.allowNestedWebview === true
      || declaredPermissions.includes('sandbox:nested-webview');
  }

  // Sandbox popups that escape the app sandbox use the same double gate as
  // allowSameOrigin (manifest opt-in AND a separate user grant), but the
  // manifest opt-in is a TOP-LEVEL allowPopupsToEscapeSandbox field — the
  // same location as allowNestedWebview, which is how NOVAAPP.md and the
  // studio permission picker both document it. Unlike nested-webview,
  // listing sandbox:escape-popups in `permissions` does NOT count as the
  // opt-in: the docs are explicit that the permission alone does nothing,
  // the boolean is the publisher's declaration that this app's popups are
  // meant to run unsandboxed.
  function isEscapePopupsOptedIn(app) {
    if (!app) return false;
    return app.allowPopupsToEscapeSandbox === true
      || app.manifest?.allowPopupsToEscapeSandbox === true;
  }

  // runtime: "iframe" in the manifest asks to run in a sandboxed <iframe> instead of
  // a <webview>. The manifest is the whole opt-in; resolveRuntime still sends the app
  // back to a webview if any compatibility gate fails.
  function isIframeRuntimeOptedIn(app) {
    if (!app) return false;
    return app.runtime === 'iframe' || app.manifest?.runtime === 'iframe';
  }

  // Runs first in an iframe app's document. The host posts a MessagePort on frame
  // load; this proves the per-launch token on it, then hands the port to the
  // capability shim through the same claim-port-ack message the webview transport
  // uses, so the shim and every IPC handler stay unchanged. A second port, if the host
  // sent one, just echoes: the host uses the echo to tell a hung app from a busy one.
  function buildIframeBootstrap(token) {
    return '<script>(function(){var T=' + JSON.stringify(token) + ',M=' + JSON.stringify(BRIDGE_MARKER) + ';' +
      'addEventListener("message",function f(e){var d=e.data;if(!d||d.nova!=="port"||!e.ports[0])return;' +
      'removeEventListener("message",f);var p=e.ports[0],h=e.ports[1];if(h)h.onmessage=function(){h.postMessage(1)};p.postMessage({kind:"hello",token:T});' +
      'window.postMessage({__novaBridge:M,kind:"claim-port-ack"},"*",[p]);});})()<\/script>\n';
  }

  function isNestedWebviewPermitted(app) {
    if (!isNestedWebviewOptedIn(app)) return false;
    try {
      return grantedFor(app, 'sandbox:nested-webview');
    } catch (_) {
      return false;
    }
  }

  // Sends a video's picture to the shell's floating player over a local peer connection;
  // audio keeps playing here. Stringified into the app shim and the frame script, so it
  // must stay self-contained.
  async function openPipStream(video, exchange, onEnd) {
    if (!video.videoWidth) throw new DOMException('The video has no picture yet', 'InvalidStateError');
    // Throws for DRM media and for cross-origin media served without CORS.
    const source = video.captureStream();
    const [track] = source.getVideoTracks();
    const peer = new RTCPeerConnection();
    const channel = peer.createDataChannel('nova-pip');
    const sender = peer.addTrack(track, source);
    const listeners = new AbortController();
    const { signal } = listeners;
    let ended = false;
    function stop() {
      if (ended) return;
      ended = true;
      listeners.abort();
      watcher.disconnect();
      peer.close();
      onEnd();
    }
    const watcher = new MutationObserver(() => {
      if (!video.isConnected) stop();
    });
    function report() {
      if (channel.readyState === 'open') channel.send(JSON.stringify({ paused: video.paused }));
    }
    channel.addEventListener('open', report);
    channel.addEventListener('close', stop);
    channel.addEventListener('message', ({ data }) => {
      const command = JSON.parse(data);
      if (command.pause) video.pause();
      else if (Number.isFinite(command.skip)) video.currentTime += command.skip;
      else if (!command.toggle) return;
      else if (video.paused) video.play().catch(report);
      else video.pause();
    });
    video.addEventListener('play', report, { signal });
    video.addEventListener('pause', report, { signal });
    // A new src ends the captured track and adds another.
    source.addEventListener('addtrack', (event) => {
      if (event.track.kind === 'video') sender.replaceTrack(event.track).catch(stop);
    }, { signal });
    window.addEventListener('pagehide', stop, { signal });
    watcher.observe(document, { childList: true, subtree: true });
    try {
      await peer.setLocalDescription();
      // One offer and one answer, so every ICE candidate has to be in the SDP.
      if (peer.iceGatheringState !== 'complete') {
        await new Promise((resolve) => peer.addEventListener('icegatheringstatechange', () => {
          if (peer.iceGatheringState === 'complete') resolve();
        }));
      }
      const answer = await exchange(peer.localDescription.sdp);
      await peer.setRemoteDescription({ type: 'answer', sdp: answer });
    } catch (error) {
      stop();
      throw error;
    }
    return stop;
  }

  // Injected into embedded frames. The page's own picture-in-picture API can't be
  // overridden from a content script, so frames get a button over the hovered video.
  // It must stay self-contained: its source is stringified.
  function pipFrameGuest(openStream) {
    if (window === window.top) return;
    let video = null;
    let stopStream = null;
    let hideTimer = null;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '\u29C9';
    button.title = 'Picture in picture';
    button.setAttribute('aria-label', button.title);
    button.style.cssText = 'position:fixed;z-index:2147483647;width:40px;height:32px;margin:0;padding:0;border:0;border-radius:6px;background:rgba(0,0,0,.75);color:#fff;font:20px/32px sans-serif;cursor:pointer';

    // Only the app document can reach the OS, so the offer is handed straight to it.
    function exchange(offer) {
      return new Promise((resolve, reject) => {
        const { port1, port2 } = new MessageChannel();
        const timer = setTimeout(() => reject(new Error('The app did not answer')), 10000);
        port1.onmessage = ({ data }) => {
          clearTimeout(timer);
          if (data.answer) resolve(data.answer);
          else reject(new Error(data.error));
        };
        window.top.postMessage({ novaPipOffer: offer }, '*', [port2]);
      });
    }
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted || !video) return;
      stopStream?.();
      openStream(video, exchange, () => { stopStream = null; })
        .then((stop) => { stopStream = stop; })
        .catch((error) => {
          button.textContent = '\u2715';
          button.title = error.message;
          console.warn('[NovaByte] Picture-in-picture failed:', error);
        });
    });
    document.addEventListener('pointermove', (event) => {
      if (event.target === button) {
        clearTimeout(hideTimer);
        return;
      }
      // Players stack their controls over the video, so look through every layer.
      const hovered = document.elementsFromPoint(event.clientX, event.clientY)
        .find((node) => node.tagName === 'VIDEO' && !node.disablePictureInPicture);
      if (!hovered) return;
      video = hovered;
      const box = video.getBoundingClientRect();
      button.textContent = '\u29C9';
      button.title = 'Picture in picture';
      button.style.left = `${box.left + box.width / 2 - 20}px`;
      button.style.top = `${Math.max(box.top, 0) + 8}px`;
      if (!button.isConnected) document.documentElement.append(button);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => button.remove(), 3000);
    }, { capture: true, passive: true });
  }

  function buildPipFrameScript() {
    return `(${pipFrameGuest})(${openPipStream});`;
  }

  function isIframePermitted(app) {
    const declared = [...(app?.permissions || []), ...(app?.manifest?.permissions || [])];
    if (!declared.includes('sandbox:iframe')) return false;
    try {
      return grantedFor(app, 'sandbox:iframe');
    } catch (_) {
      return false;
    }
  }

  function canNestedWebviewNavigate(app, rawUrl) {
    const classified = resolveAndClassifyUrl(rawUrl);
    if (!classified.valid) return false;
    let url;
    try {
      url = new URL(classified.url);
    } catch {
      return false;
    }
    if (url.username || url.password) return false;
    const permission = classified.isInternal ? 'net:internal' : 'net:external';
    return grantedFor(app, permission);
  }

  const BRIDGE_MARKER = '__NOVA_BRIDGE__';
  let _isolatedTransportScriptCache = null;
  function buildIsolatedTransportScript() {
    // Cached: the transport script is identical for every sandbox, so build
    // it once. The original code regenerated a multi-KB string template on
    // every launch — measurable on cold boot when several apps launch back
    // to back.
    if (_isolatedTransportScriptCache) return _isolatedTransportScriptCache;
    _isolatedTransportScriptCache = `(function() {
  'use strict';
  const IPC_MARKER = ${JSON.stringify(IPC_MARKER)};
  const BRIDGE_MARKER = ${JSON.stringify(BRIDGE_MARKER)};

  // The MessagePort this isolated script keeps for itself once the
  // handshake completes. port2 (the other end) is handed to the
  // main-world shim exactly once, below. Until the handshake fires,
  // outbound messages queue in pendingOutbound rather than being lost.
  let mainWorldPort = null;
  let pendingOutbound = [];

  function sendToMainWorld(msg) {
    if (mainWorldPort) {
      try { mainWorldPort.postMessage(msg); } catch (e) { /* torn-down guest window */ }
    } else {
      pendingOutbound.push(msg);
    }
  }

  // Host->guest responses land here, pushed to by respond() in
  // app-sandbox.js via executeScript targeting this isolated world
  // specifically (not mainWorld: true — see respond()'s comments).
  window.__novaInbox = window.__novaInbox || [];
  // Guest->host request payloads (may contain secrets) live here,
  // pulled by the host via a host-initiated executeScript read — never
  // broadcast, so never visible in the console stream. Same shape as
  // the pre-split design; only WHERE it lives has changed (isolated
  // world instead of the guest's own main-world window object).
  window.__novaOutboxPull = window.__novaOutboxPull || {};
  const pendingPayloads = window.__novaOutboxPull;

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return 'xport_' + window.crypto.randomUUID();
    }
    return 'xport_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
  }

  // Relay a request from the main-world shim out to the host. Only the
  // {type, requestId} pair ever appears in the visible console stream —
  // matches the guarantee the original single-realm shim made.
  function sendToHost(type, payload, requestId) {
    try {
      pendingPayloads[requestId] = payload;
      console.log(IPC_MARKER + JSON.stringify({ type: type, requestId: requestId }));
    } catch (e) {
      // Deliver a synthetic error back to the main world so its pending
      // promise doesn't hang forever if console.log itself throws.
      deliverToMainWorld({ kind: 'response', requestId: requestId,
        type: type + ':response', result: null, error: { code: 'TRANSPORT_ERROR', message: String((e && e.message) || e) } });
    }
  }

  // Forward a host response (or pushed event) to the main-world shim, over
  // the dedicated port rather than tagged window.postMessage — see the
  // module-level comment above buildIsolatedTransportScript for why.
  function deliverToMainWorld(msg) {
    sendToMainWorld(msg);
  }

  // Same idle-backoff poller design as the original shim, just relocated:
  // drains window.__novaInbox (host responses / pushed events) and
  // forwards each message to the main world over postMessage instead of
  // resolving a same-realm Promise map directly.
  const POLL_BASELINE_MS = 50;
  const POLL_IDLE_MS = 250;
  const POLL_IDLE_THRESHOLD = 20;
  let pollInterval = POLL_BASELINE_MS;
  let emptyPolls = 0;

  function drainInbox() {
    const inbox = window.__novaInbox;
    if (!inbox || !inbox.length) {
      emptyPolls++;
      if (emptyPolls > POLL_IDLE_THRESHOLD && pollInterval < POLL_IDLE_MS) pollInterval = POLL_IDLE_MS;
      return;
    }
    emptyPolls = 0;
    if (pollInterval !== POLL_BASELINE_MS) pollInterval = POLL_BASELINE_MS;

    const drained = inbox.splice(0, inbox.length);
    for (let i = 0; i < drained.length; i++) {
      const msg = drained[i];
      if (!msg || typeof msg.type !== 'string') continue;
      deliverToMainWorld(Object.assign({ kind: 'response' }, msg));
    }
  }

  function scheduleNextPoll() {
    setTimeout(function() { drainInbox(); scheduleNextPoll(); }, pollInterval);
  }
  scheduleNextPoll();

  // Requests arrive from the main-world shim over the dedicated port once
  // the handshake below completes.
  function handlePortMessage(event) {
    const data = event.data;
    if (!data || data.kind !== 'request') return;
    if (typeof data.type !== 'string' || typeof data.requestId !== 'string') return;
    sendToHost(data.type, data.payload, data.requestId);
  }

  // One-shot handshake: create a MessageChannel and hand port2 to the
  // main-world shim. This is the ONLY message this script ever sends via
  // window.postMessage — everything after this point goes over the port.
  //
  // handshakeClaimed makes the handoff strictly one-time: the instant a
  // valid claim request is processed, the listener stops accepting further
  // claims (even a same-tick duplicate call), so no later script — however
  // it got main-world execution — can obtain a second reference to port2.
  // A legitimate shim always wins this because buildCapabilityShim is
  // guaranteed to run as the very first script in the guest's document
  // (see injectCapabilityShim's unconditional prepend), before any guest
  // HTML/script has had a chance to execute at all; run_at: 'document_start'
  // on this content script additionally guarantees this listener exists
  // before that first script tag runs. So the race this is closing is not
  // "can a guest script beat the shim to the handshake" (it can't — the shim
  // runs first, full stop) but "can a guest script REPLAY or FORGE the claim
  // message after the fact" — handshakeClaimed defeats that by making the
  // claim single-use regardless of timing.
  let handshakeClaimed = false;
  window.addEventListener('message', function(event) {
    if (handshakeClaimed) return;
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.__novaBridge !== BRIDGE_MARKER || data.kind !== 'claim-port') return;
    handshakeClaimed = true;

    const channel = new MessageChannel();
    mainWorldPort = channel.port1;
    mainWorldPort.onmessage = handlePortMessage;
    mainWorldPort.start();

    // Flush anything queued before the shim claimed its port (there
    // shouldn't be much — host pushes are rare this early — but this
    // avoids silently dropping a pushed event that raced the handshake).
    const queued = pendingOutbound;
    pendingOutbound = [];
    for (let i = 0; i < queued.length; i++) mainWorldPort.postMessage(queued[i]);

    // Transfer port2 to the shim. This is a structured-clone transfer, not
    // a copy — after this call, this script no longer holds any reference
    // to port2, and neither does anything else that isn't the recipient.
    // A webview-runtime page has an opaque origin (CSP sandbox on the serve
    // route), which serialises as the string "null" — not a valid target
    // origin, so postMessage would throw and no IPC would ever flow. The
    // message carries no data and event.source is already this same window
    // (checked above), so "*" loses nothing here.
    event.source.postMessage({ __novaBridge: BRIDGE_MARKER, kind: 'claim-port-ack' }, event.origin === 'null' ? '*' : event.origin, [channel.port2]);
  });
})();`;
    return _isolatedTransportScriptCache;
  }

  // Source for the additive, modern app-facing API. Keep the facade thin: all
  // operations still go through the existing IPC bridge and host-side handlers,
  // which preserve per-app isolation, validation, quotas, and permission checks.
  //
  // Facade completion policy (documented in NOVAAPP.md under "API versions
  // and backward compatibility"): every facade here is pure sugar over an
  // existing channel — the v1 channel, its payload, its response object,
  // its error codes, and its permission gate are all UNCHANGED. The v1
  // surface is frozen; anything genuinely new ships as a new channel with
  // its own facade method, never as a behavior change to an old one.
  // This is source text because the code runs inside each sandboxed app document.
  function buildNovaOSFacadeSource(maxHttpBodyBytes) {
    const bodyCap = Number(maxHttpBodyBytes) >= 64 * 1024 ? Math.floor(Number(maxHttpBodyBytes)) : 6 * 1024 * 1024;
    return `
  // NovaByte platform API v2. The legacy window.nova surface above remains
  // available with its original return shapes and error behavior.
  // __NOVA_MAX_BODY_BYTES__ is baked in from the calling app's ledger budget
  // (httpBodyBytes); the host re-checks the same budget authoritatively on
  // every request, so these guest-side checks are just early failures.
  const __NOVA_MAX_BODY_BYTES__ = ${bodyCap};
  const NOVAOS_SUPPORTED_CAPABILITIES = Object.freeze({
    // One capability per v2 facade surface. These mean "this runtime ships
    // this facade" — feature detection, NOT permission state (an app must
    // still hold the underlying grant for gated surfaces; the capability
    // tells it whether to bother probing the API at all). New facades add
    // names here; existing names are never removed.
    'storage.v2': true,
    'fs.v2': true,
    'clipboard.v2': true,
    'notifications.v2': true,
    'window.v2': true,
    'dialogs.v2': true,
    'app.v2': true,
    'data.v2': true,
    // New host-side capabilities (each with its own permission — a
    // capability name says the runtime ships the surface, not that the
    // app may use it).
    'locale.v1': true,
    'badge.v1': true,
    'fsWatch.v1': true,
    'alarms.v1': true,
    'secrets.v1': true,
    'shareTarget.v1': true,
    'push.v1': true,
    // v2 sugar over frozen v1 channels (nova:settings:*, nova:ready) —
    // same gates, same payloads, nothing new host-side.
    'settings.v2': true,
    'ready.v2': true,
    // Full-coverage v2 sugar over the remaining frozen v1 channel families
    // (events, device, calendar/contacts, mail, admin, background,
    // permissions, websocket) and VPN provider APIs — still permission-gated
    // by the host.
    'events.v2': true,
    'geolocation.v2': true,
    'media.v2': true,
    'calendar.v2': true,
    'contacts.v2': true,
    'mail.v2': true,
    'admin.v2': true,
    'background.v2': true,
    'permissions.v2': true,
    'net.v2': true,
    'vpn.v1': true,
    // NovaByte Registry — nova:reg:* channels + the nova:reg:changed event.
    'registry.v1': true,
    // ── NBOSP 3.1 host services ────────────────────────────────────
    // Ungated surfaces.
    'window.multi.v1': true,
    'display.v1': true,
    'auth.v1': true,
    'protocolIntent.v1': true,
    // Permission-gated surfaces (capability = "the runtime ships it",
    // never "the app may use it" — see each permission in permissions.md).
    'tray.v1': true,
    'shortcuts.v1': true,
    'widgets.v1': true,
    'screenCapture.v1': true,
    'systemAudio.v1': true,
    'persistHandles.v1': true,
    'trash.v1': true,
    'geofence.v1': true,
    'bgTask.v1': true,
    'autofill.v1': true,
  });
  // Listener state for the v2 event-bus, background-wake, and net facades.
  // Deliberately separate from the v1 bridge's own collections
  // (eventListeners / backgroundWakeListeners — frozen window.nova surface):
  // the push dispatch fans out to both independently, and each side manages
  // only its own callbacks. __v1EventListeners lets the events facade
  // coordinate with v1 listeners when this source is embedded in the full
  // capability shim (always, in a real sandbox): the host holds ONE
  // subscription per sandbox per event name, so while v1 listeners exist
  // for a name we neither re-subscribe (the host would answer
  // ALREADY_SUBSCRIBED) nor host-unsubscribe out from under them. It is
  // null when this source is evaluated standalone (the test harness).
  const novaOSEventListeners = {}; // eventName -> [callback, ...]
  const novaOSWakeListeners = [];
  // The host pushes the wake right after the ready handshake, which can land
  // before the app has called onWake(). Hold it and replay on registration.
  // Capped: one sandbox only ever gets one wake per cycle.
  const pendingWakePayloads = [];
  function replayPendingWakes(callback) {
    if (!pendingWakePayloads.length) return;
    const queued = pendingWakePayloads.splice(0);
    setTimeout(function() {
      for (let q = 0; q < queued.length; q++) {
        try { callback(queued[q]); } catch (_) {}
      }
    }, 0);
  }
  // Per-socket listeners for the v2 net facade (novaOS.net.websocket) —
  // wsId -> { message: [...], error: [...], close: [...] }. Separate from
  // the v1 wrapper's wsEventListeners for the same reason as above: the
  // push dispatch fans out to both, and each surface manages only its own
  // entries (a wsId's entry goes when its close push arrives).
  const novaOSWsListeners = {};
  // ── NBOSP 3.1 push listener registries (novaOS surface) ────────────
  // Each fan-out below mirrors the alarm/share/push pattern: plain arrays
  // keyed by nothing (the host targets this sandbox's pushes precisely),
  // dispatched by the outer inbox poller on the corresponding push type.
  const novaOSProtocolListeners = [];      // nova:app:protocol
  // The launch protocolIntent replays once, to the first listener (documented).
  let novaOSLaunchProtocolDelivered = false;
  const novaOSTrayListeners = [];         // nova:tray:action
  const novaOSShortcutListeners = [];    // nova:shortcuts:triggered
  const novaOSWidgetListeners = [];        // nova:widgets:event
  const novaOSGeofenceListeners = [];     // nova:device:geolocation:geofence
  const novaOSTaskStoppedListeners = [];  // nova:background:taskStopped
  const novaOSAutofillListeners = [];      // nova:autofill:query
  // NBOSP 3.2 — nova:window:changed pushes (user drags/resizes/close and
  // app-driven move/resize/fullscreen), delivered to novaOS.window.onChange.
  const novaOSWindowChangeListeners = [];
  const openPipStream = ${openPipStream};
  let pipVideo = null;
  let stopPipStream = null;
  function exchangePipOffer(offer) {
    return ipc('nova:window:setPictureInPicture', { enabled: true, offer: offer }).then(function(result) {
      return result.answer;
    });
  }
  function openVideoPip(video) {
    if (video.disablePictureInPicture) {
      return Promise.reject(new DOMException('Picture-in-Picture is disabled for this video', 'InvalidStateError'));
    }
    if (stopPipStream) stopPipStream();
    return openPipStream(video, exchangePipOffer, function() {
      if (pipVideo !== video) return;
      pipVideo = null;
      stopPipStream = null;
      video.dispatchEvent(new Event('leavepictureinpicture'));
    }).then(function(stop) {
      pipVideo = video;
      stopPipStream = stop;
      video.dispatchEvent(new Event('enterpictureinpicture'));
    });
  }
  // With a video, opens the floating player; without one, shrinks the app window to a corner.
  function setPictureInPicture(enabled, video) {
    if (enabled && video) return openVideoPip(video);
    if (!enabled && stopPipStream) stopPipStream();
    return ipc('nova:window:setPictureInPicture', { enabled: enabled }).then(function() {});
  }
  // Offers from the buttons in embedded frames. A click in a frame activates this document too.
  window.addEventListener('message', function(event) {
    const offer = event.data && event.data.novaPipOffer;
    const port = event.ports[0];
    if (typeof offer !== 'string' || !port || !navigator.userActivation.isActive) return;
    exchangePipOffer(offer).then(
      function(answer) { port.postMessage({ answer: answer }); },
      function(error) { port.postMessage({ error: error.message }); }
    );
  });
  // Resolves with no PictureInPictureWindow: there is no separate browser window.
  HTMLVideoElement.prototype.requestPictureInPicture = function() { return openVideoPip(this); };
  Document.prototype.exitPictureInPicture = function() { return setPictureInPicture(false); };
  // RTCPeerConnection is removed for apps behind the VPN boundary.
  Object.defineProperty(Document.prototype, 'pictureInPictureEnabled', { configurable: true, get: function() { return typeof RTCPeerConnection === 'function'; } });
  Object.defineProperty(Document.prototype, 'pictureInPictureElement', { configurable: true, get: function() { return pipVideo; } });
  // watchId -> [callback, ...] — populated by novaOS.geolocation
  // .watchPosition(); the pushed nova:device:geolocation:update events fan
  // out to the matching watch's callbacks (same lifecycle as fsWatchListeners).
  const novaOSGeoWatchListeners = {};
  const __v1EventListeners = (typeof eventListeners === 'object' && eventListeners !== null) ? eventListeners : null;
  // Shared subscription machinery for the events facade AND registry.watch()
  // (which is v2 sugar over the 'nova:reg:changed' event with a guest-side
  // prefix filter). Stacks any number of listeners per event name over ONE
  // host subscription, tolerates an existing subscription, and returns an
  // off() function that also unsubscribes host-side once the last listener
  // for the name goes. (Body moved verbatim out of the events facade so
  // both surfaces share it.)
  function novaOSEventOn(eventName, callback) {
    if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
    if (!novaOSEventListeners[eventName]) novaOSEventListeners[eventName] = [];
    novaOSEventListeners[eventName].push(callback);
    const v1HasListeners = !!(__v1EventListeners && __v1EventListeners[eventName] && __v1EventListeners[eventName].length);
    const needsSubscribe = novaOSEventListeners[eventName].length === 1 && !v1HasListeners;
    const sub = needsSubscribe
      ? ipc('nova:events:subscribe', { event: eventName }).then(null, function(error) {
          if (error && error.code === 'ALREADY_SUBSCRIBED') {
            return { success: true, subscribed: eventName };
          }
          // The host refused the subscription (allowlist miss,
          // PERMISSION_DENIED, bus unavailable) — don't leave a
          // listener registered for a subscription that will never fire.
          const list = novaOSEventListeners[eventName] || [];
          const index = list.indexOf(callback);
          if (index >= 0) list.splice(index, 1);
          if (list.length === 0) delete novaOSEventListeners[eventName];
          throw error;
        })
      : Promise.resolve({ success: true, subscribed: eventName });
    return sub.then(function() {
      return function() {
        const list = novaOSEventListeners[eventName] || [];
        const index = list.indexOf(callback);
        if (index >= 0) list.splice(index, 1);
        if (list.length === 0 && !(__v1EventListeners && __v1EventListeners[eventName] && __v1EventListeners[eventName].length)) {
          delete novaOSEventListeners[eventName];
          return ipc('nova:events:unsubscribe', { event: eventName }).then(function() {});
        }
        return undefined;
      };
    });
  }
  window.novaOS = Object.freeze({
    apiVersion: 2,
    capabilities: Object.freeze({
      has: function(name) {
        return typeof name === 'string'
          && Object.prototype.hasOwnProperty.call(NOVAOS_SUPPORTED_CAPABILITIES, name)
          && NOVAOS_SUPPORTED_CAPABILITIES[name] === true;
      },
    }),
    storage: Object.freeze({
      // get() returns the stored value directly, or null when the key is absent.
      get: function(key) {
        return ipc('nova:storage:get', { key: key }).then(function(result) {
          return result && Object.prototype.hasOwnProperty.call(result, 'value')
            ? result.value
            : null;
        });
      },
      // Mutations resolve with undefined; host-side errors still reject the promise.
      set: function(key, value) {
        return ipc('nova:storage:set', { key: key, value: value }).then(function() {});
      },
      remove: function(key) {
        return ipc('nova:storage:delete', { key: key }).then(function() {});
      },
      clear: function() {
        return ipc('nova:storage:clear', {}).then(function() {});
      },
      keys: function() {
        return ipc('nova:storage:keys', {}).then(function(result) {
          return result && Array.isArray(result.keys) ? result.keys : [];
        });
      },
      // This app's own usage against its own budget — the storage twin of
      // Android's StorageManager.getAllocatedBytes(). No other app's numbers
      // are reachable, ever.
      usage: function() {
        return ipc('nova:storage:usage', {}).then(function(result) {
          return {
            usage: result && Number.isFinite(result.usage) ? result.usage : 0,
            budget: result && Number.isFinite(result.budget) ? result.budget : 0,
          };
        });
      },
    }),
    // Scoped filesystem roots (host-side expansion — see NOVAAPP.md).
    // appdata: always resolves to THIS app's /data/<appId>/ subtree; there
    // is no syntax to name another app's subtree. shared:/media: address
    // the shared tree under the same permission rules as raw paths —
    // ownership and grant checks happen on every call host-side.
    fs: Object.freeze({
      // Full facade over the raw nova:fs:* channels — same caller-relative
      // paths (appdata:/shared:/media: roots accepted), same permission
      // rules, same file records and error codes. Pure sugar: nothing here
      // bypasses or re-implements the host-side path rewriting, MAC checks,
      // or quotas — the host handler is still the only boundary.
      read: function(path) {
        return ipc('nova:fs:read', { path: path });
      },
      write: function(path, content) {
        return ipc('nova:fs:write', { path: path, content: content });
      },
      list: function(path) {
        return ipc('nova:fs:list', { path: path });
      },
      stat: function(path) {
        return ipc('nova:fs:stat', { path: path });
      },
      mkdir: function(path, name) {
        return ipc('nova:fs:mkdir', { path: path, name: name });
      },
      rename: function(path, name) {
        return ipc('nova:fs:rename', { path: path, name: name });
      },
      move: function(path, destPath) {
        return ipc('nova:fs:move', { path: path, destPath: destPath });
      },
      remove: function(path) {
        return ipc('nova:fs:delete', { path: path });
      },
      // Change watch (fs:watch + the per-path read rules of nova:fs:read —
      // watching is reading). watch() resolves with a handle whose unwatch()
      // stops the events; changes arrive on the callback as
      // { watcherId, path, kind: 'changed'|'created'|'deleted', timestamp }.
      // Delivery is debounced and budgeted host-side (max 8 watchers, 60
      // events/min) and is best-effort — poll if you need guarantees.
      watch: function(path, callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        const watcherId = 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        fsWatchListeners[watcherId] = [callback];
        return ipc('nova:fs:watch', { path: path, watcherId: watcherId }).then(function(result) {
          return {
            watcherId: watcherId,
            path: result && result.path ? result.path : path,
            unwatch: function() {
              delete fsWatchListeners[watcherId];
              return ipc('nova:fs:unwatch', { watcherId: watcherId }).then(function() {});
            },
          };
        }, function(error) {
          delete fsWatchListeners[watcherId];
          throw error;
        });
      },
      // Raw unwatch by watcher id (fs.watch().unwatch() is the usual path).
      unwatch: function(watcherId) {
        return ipc('nova:fs:unwatch', { watcherId: watcherId }).then(function() {});
      },
      // persistHandles.v1 (fs:persist-handles) — retain a user-picked file
      // or folder id across restarts (only ids the user picked THIS session;
      // max 32/app; rehydrated into pickedFileIds on the next launch).
      retainHandle: function(id, purpose) {
        return ipc('nova:fs:retainHandle', { id: id, purpose: purpose });
      },
      listHandles: function() {
        return ipc('nova:fs:listHandles', {}).then(function(result) {
          return result && Array.isArray(result.handles) ? result.handles : [];
        });
      },
      releaseHandle: function(handleId) {
        return ipc('nova:fs:releaseHandle', { handleId: handleId });
      },
      // trash.v1 (fs:trash) — the OS Trash: list trashed items, restore one
      // back to its original parent, or empty it (empty asks the user to
      // confirm host-side).
      trash: Object.freeze({
        list: function() {
          return ipc('nova:fs:trash:list', {}).then(function(result) {
            return result && Array.isArray(result.items) ? result.items : [];
          });
        },
        restore: function(id) {
          return ipc('nova:fs:trash:restore', { id: id });
        },
        empty: function() {
          return ipc('nova:fs:trash:empty', {});
        },
      }),
      appdata: Object.freeze({
        list: function(path) {
          return ipc('nova:fs:list', { path: 'appdata:/' + String(path || '').replace(/^\\/+$|^\\/+/, '') });
        },
        read: function(path) {
          return ipc('nova:fs:read', { path: 'appdata:/' + String(path || '').replace(/^\\/+$|^\\/+/, '') });
        },
        write: function(path, content) {
          return ipc('nova:fs:write', { path: 'appdata:/' + String(path || '').replace(/^\\/+$|^\\/+/, ''), content: content });
        },
        remove: function(path) {
          return ipc('nova:fs:delete', { path: 'appdata:/' + String(path || '').replace(/^\\/+$|^\\/+/, '') });
        },
      }),
      shared: Object.freeze({
        list: function(path) {
          return ipc('nova:fs:list', { path: 'shared:/' + String(path || '').replace(/^\\/+$|^\\/+/, '') });
        },
        read: function(path) {
          return ipc('nova:fs:read', { path: 'shared:/' + String(path || '').replace(/^\\/+$|^\\/+/, '') });
        },
      }),
    }),
    // WireGuard provider management is separate from network access itself:
    // an app can register a tunnel only with vpn:provider, while activation is
    // always a user-controlled Settings action.
    vpn: Object.freeze({
      registerProvider: function(config) {
        return ipc('nova:vpn:register', { config: config });
      },
      removeProvider: function() {
        return ipc('nova:vpn:remove', {});
      },
      getStatus: function() {
        return ipc('nova:vpn:status', {});
      },
    }),
    // Indexed shared media metadata (nova:media:query). File bytes must
    // still be read through fs.read(), which applies the usual per-file
    // media permission checks. The device media-authorization checks live
    // on this surface too (device:camera / device:microphone) — the raw
    // channels are authorization-only (a MediaStream can't cross the IPC
    // bridge), so checkCamera()/checkMicrophone() resolve true when the
    // app-level grant is held and reject PERMISSION_DENIED when it isn't.
    // getUserMedia(constraints) mirrors window.nova.getUserMedia:
    // app-level checks first, then the real getUserMedia() in THIS
    // document — the browser's own permission gate still runs separately
    // when it is invoked (the permissionrequest 'media' branch). One
    // merged media surface: an earlier draft shipped these as two
    // media keys, where the later one silently clobbered query().
    media: Object.freeze({
      query: function(options) {
        return ipc('nova:media:query', options || {});
      },
      checkCamera: function() { return ipc('nova:device:camera', {}).then(function() { return true; }); },
      checkMicrophone: function() { return ipc('nova:device:microphone', {}).then(function() { return true; }); },
      getUserMedia: function(constraints) {
        constraints = constraints || {};
        const needsCamera = !!constraints.video;
        const needsMic = !!constraints.audio;
        const checks = [];
        if (needsCamera) checks.push(ipc('nova:device:camera', {}));
        if (needsMic) checks.push(ipc('nova:device:microphone', {}));
        if (checks.length === 0) {
          return Promise.reject(new TypeError('getUserMedia requires at least one of video/audio in constraints'));
        }
        return Promise.all(checks).then(function() {
          if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
            return Promise.reject(new TypeError('getUserMedia not available in this environment'));
          }
          return navigator.mediaDevices.getUserMedia(constraints);
        });
      },
      // screenCapture.v1 (device:screen-capture) — the trusted host picker
      // (chrome.desktopCapture.chooseDesktopMedia) resolves a Chromium
      // desktop stream id for the screen/window the user chose; this turns
      // that id into a real MediaStream in the app document. Cancellation
      // resolves {cancelled:true} instead of rejecting.
      getDisplayMedia: function() {
        return ipc('nova:media:getDisplayMedia', {}).then(function(result) {
          if (!result || result.cancelled || !result.streamId) return result || { cancelled: true };
          if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
            return Promise.reject(new TypeError('getUserMedia not available in this environment'));
          }
          return navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: result.streamId } },
          });
        });
      },
      // systemAudio.v1 (device:audio-loopback) — the host probes the Linux
      // sound server (PulseAudio/PipeWire monitor) and the trusted picker
      // resolves the desktop stream id; the facade turns it into an
      // audio-only MediaStream capturing the system audio loopback.
      getSystemAudio: function() {
        return ipc('nova:media:getSystemAudio', {}).then(function(result) {
          if (!result || result.cancelled || !result.streamId) return result || { cancelled: true };
          if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
            return Promise.reject(new TypeError('getUserMedia not available in this environment'));
          }
          return navigator.mediaDevices.getUserMedia({
            audio: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: result.streamId } },
            video: false,
          });
        });
      },
    }),
    // Clipboard facade. readText() normalizes to the text itself (null when
    // nothing is readable — matches nova:clipboard:read's null text field);
    // writeText() resolves undefined. Permission behavior is identical to
    // the raw channels (clipboard:read / clipboard:write, host-checked).
    clipboard: Object.freeze({
      readText: function() {
        return ipc('nova:clipboard:read', {}).then(function(result) {
          return result && Object.prototype.hasOwnProperty.call(result, 'text') ? result.text : null;
        });
      },
      writeText: function(text) {
        return ipc('nova:clipboard:write', { text: text }).then(function() {});
      },
    }),
    // Notifications facade — 1:1 with the v1 channels, same permission gate
    // (device:notifications), same rate limits, same payloads. Mutations
    // resolve undefined; show/post return the raw response (which may be an
    // UNAVAILABLE/RATE_LIMITED error rejection exactly like v1).
    notifications: Object.freeze({
      show: function(options) {
        return ipc('nova:notifications:show', options || {});
      },
      post: function(options) {
        return ipc('nova:notifications:post', options || {});
      },
      createChannel: function(id, name, importance) {
        return ipc('nova:notifications:createChannel', { id: id, name: name, importance: importance });
      },
      cancel: function(id) {
        return ipc('nova:notifications:cancel', { id: id });
      },
      cancelAll: function() {
        return ipc('nova:notifications:cancelAll', {}).then(function() {});
      },
      clear: function() {
        return ipc('nova:notifications:clear', {}).then(function() {});
      },
      consumeActions: function() {
        return ipc('nova:notifications:consumeActions', {});
      },
    }),
    // Window facade — the same controls nova:window:* offers. Mutations
    // resolve undefined; getState() returns the normalized state record
    // (the raw response minus its success flag). Host-side clamps are
    // unchanged: the host still caps titles and dimensions.
    window: Object.freeze({
      close: function() { return ipc('nova:window:close', {}).then(function() {}); },
      minimize: function() { return ipc('nova:window:minimize', {}).then(function() {}); },
      maximize: function() { return ipc('nova:window:maximize', {}).then(function() {}); },
      setTitle: function(title) { return ipc('nova:window:setTitle', { title: title }).then(function() {}); },
      resize: function(width, height) {
        return ipc('nova:window:resize', { width: width, height: height }).then(function() {});
      },
      getState: function() {
        return ipc('nova:window:getState', {}).then(function(result) {
          return {
            id: result.id, x: result.x, y: result.y,
            width: result.width, height: result.height,
            maximized: !!result.maximized, minimized: !!result.minimized,
            fullscreen: !!result.fullscreen, alwaysOnTop: !!result.alwaysOnTop,
          };
        });
      },
      // window.multi.v1 — spawn a secondary OS window for this app (the
      // entry runs again; launch options mark it secondary so the app can
      // route its UI). setPosition moves one of the app's OWN windows
      // (windowId optional — the current window by default).
      create: function(options) {
        return ipc('nova:window:create', { options: options || {} });
      },
      setPosition: function(x, y, windowId) {
        return ipc('nova:window:setPosition', { x: x, y: y, windowId: windowId });
      },
      // NBOSP 3.2 window controls. setFullscreen(fullscreen?) toggles true
      // edge-to-edge fullscreen (covering the OS taskbar/top bar) and
      // restores prior bounds on false — the OS-level API; the browser
      // Fullscreen API is denied for sandboxed app pages. setAlwaysOnTop
      // pins/unpins. focus raises one of the app's own windows.
      // setPointerLock is the OS-level cursor lock for 3D games and remote
      // desktop apps — the browser pointerLock API is denied in sandboxes;
      // the host releases it on Escape, blur, or window close.
      setFullscreen: function(fullscreen, windowId) {
        return ipc('nova:window:setFullscreen', { fullscreen: fullscreen, windowId: windowId }).then(function() {});
      },
      setAlwaysOnTop: function(alwaysOnTop, windowId) {
        return ipc('nova:window:setAlwaysOnTop', { alwaysOnTop: alwaysOnTop, windowId: windowId }).then(function() {});
      },
      setPictureInPicture: function(enabled, video) {
        return setPictureInPicture(enabled !== false, video);
      },
      focus: function(windowId) {
        return ipc('nova:window:focus', { windowId: windowId }).then(function() {});
      },
      setPointerLock: function(locked, windowId) {
        return ipc('nova:window:setPointerLock', { locked: locked, windowId: windowId }).then(function() {});
      },
      // Window-change pushes: { windowId, event: 'moved'|'resized'|
      // 'fullscreen'|'closed', bounds } for every window of THIS app — both
      // user-driven (drag/resize/close) and app-driven changes.
      onChange: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSWindowChangeListeners.push(callback);
        return function() {
          const index = novaOSWindowChangeListeners.indexOf(callback);
          if (index >= 0) novaOSWindowChangeListeners.splice(index, 1);
        };
      },
    }),
    // display.v1 — Chromium display geometry as the window manager sees it.
    // No permission: geometry facts, the same tier as nova:locale:get.
    display: Object.freeze({
      getAll: function() {
        return ipc('nova:display:getAll', {}).then(function(result) {
          return result && Array.isArray(result.displays) ? result.displays : [];
        });
      },
    }),
    // auth.v1 — in-app OS auth verification: nova:auth:verify shows the
    // trusted host PIN/passphrase/WebAuthn dialog and resolves the boolean.
    // Credentials never cross the sandbox boundary (the host dialog feeds
    // SessionManager directly); 5/min per app.
    auth: Object.freeze({
      verify: function(reason) {
        return ipc('nova:auth:verify', { reason: reason }).then(function(result) {
          return !!(result && result.verified);
        });
      },
    }),
    // tray.v1 (system:tray) — host tray icon. create() takes
    // {tooltip, icon, menu}; menu item clicks arrive via onAction pushes
    // carrying {trayId, actionId}.
    tray: Object.freeze({
      create: function(options) { return ipc('nova:tray:create', options || {}); },
      update: function(options) { return ipc('nova:tray:update', options || {}); },
      remove: function() { return ipc('nova:tray:remove', {}); },
      onAction: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSTrayListeners.push(callback);
        return function() {
          const index = novaOSTrayListeners.indexOf(callback);
          if (index >= 0) novaOSTrayListeners.splice(index, 1);
        };
      },
    }),
    // shortcuts.v1 (system:shortcuts:global) — registerGlobal accepts a
    // 'Ctrl+Alt+P'-style accelerator; triggers arrive via onTriggered as
    // {shortcutId, accelerator}.
    shortcuts: Object.freeze({
      registerGlobal: function(accelerator) {
        return ipc('nova:shortcuts:register', { accelerator: accelerator });
      },
      unregisterGlobal: function(shortcutId) {
        return ipc('nova:shortcuts:unregister', { shortcutId: shortcutId });
      },
      onTriggered: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSShortcutListeners.push(callback);
        return function() {
          const index = novaOSShortcutListeners.indexOf(callback);
          if (index >= 0) novaOSShortcutListeners.splice(index, 1);
        };
      },
    }),
    // widgets.v1 (system:widgets) — DOMPurify-sanitized, script-free
    // desktop/taskbar widgets. update({widgetId?, html, css?}) creates or
    // updates (max 4 per app, 30 updates/min); [data-nova-action]/
    // [data-nova-field] interactions arrive via onAction as
    // {widgetId, type, action, field, value?}.
    widgets: Object.freeze({
      update: function(options) { return ipc('nova:widgets:update', options || {}); },
      remove: function(widgetId) { return ipc('nova:widgets:remove', { widgetId: widgetId }); },
      onAction: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSWidgetListeners.push(callback);
        return function() {
          const index = novaOSWidgetListeners.indexOf(callback);
          if (index >= 0) novaOSWidgetListeners.splice(index, 1);
        };
      },
    }),
    // autofill.v1 (system:autofill) — register as a credential/passkey
    // provider; queries arrive via onQuery as {callId, type, origin,
    // formFields}. reply() answers with one set of fields, or cancels the
    // query when called with null; suggest() answers with a list the OS
    // shows the user, who picks one — only that one is ever filled.
    autofill: Object.freeze({
      registerProvider: function(types) {
        return ipc('nova:autofill:registerProvider', { types: types });
      },
      reply: function(callId, fields) {
        if (fields === null || fields === undefined) {
          return ipc('nova:autofill:reply', { callId: callId, cancelled: true });
        }
        return ipc('nova:autofill:reply', { callId: callId, fields: fields });
      },
      suggest: function(callId, suggestions) {
        return ipc('nova:autofill:reply', { callId: callId, suggestions: suggestions });
      },
      onQuery: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSAutofillListeners.push(callback);
        return function() {
          const index = novaOSAutofillListeners.indexOf(callback);
          if (index >= 0) novaOSAutofillListeners.splice(index, 1);
        };
      },
    }),
    // Dialog facade — unifies the two historical pickers behind one pair of
    // methods. style: 'styled' (default) uses the OS-styled picker
    // (nova:sysdialog:*); style: 'system' uses the plain picker
    // (nova:dialog:*). Both are user-mediated: the app only ever gets what
    // the user actively picked, so no permission gates either path.
    // Extra options (accept, multiple, defaultName, …) pass through
    // unchanged; the style key itself is stripped before sending.
    dialog: Object.freeze({
      pickOpen: function(options) {
        const opts = options || {};
        const payload = Object.assign({}, opts);
        delete payload.style;
        if (opts.style === 'system') return ipc('nova:dialog:open', payload);
        return ipc('nova:sysdialog:open', payload);
      },
      pickSave: function(options) {
        const opts = options || {};
        const payload = Object.assign({}, opts);
        delete payload.style;
        if (opts.style === 'system') return ipc('nova:dialog:save', payload);
        return ipc('nova:sysdialog:save', payload);
      },
    }),
    // App facade — info/list/launch plus the user-mediated intents. Same
    // permission gates as the raw channels (list/install need system:apps,
    // launch needs system:app-launch or system:apps; share/openUrl/openWith
    // and requestDefault are user-mediated and ungated).
    app: Object.freeze({
      info: function() { return ipc('nova:app:info', {}); },
      list: function() { return ipc('nova:app:list', {}); },
      launch: function(appId, options) {
        return ipc('nova:app:launch', { appId: appId, options: options || {} });
      },
      openUrl: function(url) { return ipc('nova:open-url', { url: url }); },
      share: function(data) { return ipc('nova:share', data || {}); },
      openWith: function(fileId) { return ipc('nova:open-with', { fileId: fileId }); },
      // protocolIntent.v1 — custom URL protocols (manifest.handles.protocols).
      // The launch that carried a protocolIntent replays it here (the same
      // queue-first semantics as alarms/shares), and later opens of one of
      // the app's schemes arrive live as onProtocol callbacks with
      // {scheme, url}. Returns an off function.
      onProtocol: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSProtocolListeners.push(callback);
        const options = (typeof window !== 'undefined' && window.__NOVA_APP_OPTIONS__) || {};
        if (options.protocolIntent && options.protocolIntent.scheme) {
          queueMicrotask(function() {
            if (novaOSLaunchProtocolDelivered || novaOSProtocolListeners.indexOf(callback) < 0) return;
            novaOSLaunchProtocolDelivered = true;
            try { callback({ scheme: options.protocolIntent.scheme, url: options.protocolIntent.url }); }
            catch (error) { console.error('App protocol listener failed:', error); }
          });
        }
        return function() {
          const index = novaOSProtocolListeners.indexOf(callback);
          if (index >= 0) novaOSProtocolListeners.splice(index, 1);
        };
      },
    }),
    // Data portability facade — thin sugar over nova:data:* (see the
    // Data portability chapter; envelopes are checksummed and pinned to
    // the calling appId host-side).
    data: Object.freeze({
      export: function(options) { return ipc('nova:data:export', options || {}); },
      import: function(envelope) { return ipc('nova:data:import', { envelope: envelope }); },
      backup: function() { return ipc('nova:data:backup', {}); },
      restore: function(envelope, options) {
        return ipc('nova:data:restore', Object.assign({ envelope: envelope }, options || {}));
      },
    }),
    // Locale facade — no permission, coarse formatting facts only (see the
    // host handler). get() returns the normalized record.
    locale: Object.freeze({
      get: function() {
        return ipc('nova:locale:get', {}).then(function(result) {
          return {
            locale: result && typeof result.locale === 'string' ? result.locale : 'en-US',
            region: result && typeof result.region === 'string' ? result.region : null,
            timeZone: result && typeof result.timeZone === 'string' ? result.timeZone : null,
            firstDayOfWeek: result && result.firstDayOfWeek === 'sunday' ? 'sunday' : 'monday',
          };
        });
      },
    }),
    // Taskbar badge (system:badge). set takes a number 0-999 or an object
    // { text } (1-4 chars); set(0) clears, exactly like clear(). Mutations
    // resolve undefined; the host clamps and rate-limits authoritatively.
    badge: Object.freeze({
      set: function(value) {
        const payload = typeof value === 'number' ? { count: value } : (value || {});
        return ipc('nova:badge:set', payload).then(function() {});
      },
      clear: function() { return ipc('nova:badge:clear', {}).then(function() {}); },
    }),
    // Secrets (secrets:store) — encrypted per-app credential store. get()
    // returns the plaintext string or null (absent or unauthenticated);
    // mutations resolve undefined; keys() lists only this app's own labels.
    // Secrets never appear in data export/backup envelopes — they are not
    // part of the portable namespace, by design.
    secrets: Object.freeze({
      set: function(key, value) { return ipc('nova:secrets:set', { key: key, value: value }).then(function() {}); },
      get: function(key) {
        return ipc('nova:secrets:get', { key: key }).then(function(result) {
          return result && Object.prototype.hasOwnProperty.call(result, 'value') ? result.value : null;
        });
      },
      delete: function(key) { return ipc('nova:secrets:delete', { key: key }).then(function() {}); },
      keys: function() {
        return ipc('nova:secrets:keys', {}).then(function(result) {
          return result && Array.isArray(result.keys) ? result.keys : [];
        });
      },
    }),
    // Inbound share (system:share-target) — receive content other apps
    // shared after the user picked THIS app in the share sheet. The push
    // payload: { title, text, url, sourceAppId, firedAt, queued? }.
    share: Object.freeze({
      onInbound: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        shareInboundListeners.push(callback);
        return function() {
          const index = shareInboundListeners.indexOf(callback);
          if (index >= 0) shareInboundListeners.splice(index, 1);
        };
      },
    }),
    // Named alarms (system:schedule). create takes exactly one of
    // when (future epoch ms, one-shot) or periodMinutes (>= 15, periodic);
    // re-creating a name replaces it. Fires arrive via onAlarm as
    // { name, alarm: { scheduledTime, ... }, firedAt, queued? }. Alarms
    // fire while the app is running or keep-alive; one-shots missed while
    // fully closed are delivered right after the next launch.
    alarms: Object.freeze({
      create: function(options) { return ipc('nova:alarms:create', options || {}); },
      clear: function(name) { return ipc('nova:alarms:clear', { name: name }).then(function() {}); },
      getAll: function() {
        return ipc('nova:alarms:getAll', {}).then(function(result) {
          return result && Array.isArray(result.alarms) ? result.alarms : [];
        });
      },
      onAlarm: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        alarmListeners.push(callback);
        return function() {
          const index = alarmListeners.indexOf(callback);
          if (index >= 0) alarmListeners.splice(index, 1);
        };
      },
    }),
    // Push delivery (push:receive) — messages from the app's own backend
    // via the OS push service. register() resolves
    // { success, token, endpoint, queued?, replaced?, subscribed } — hand
    // the stable token to YOUR backend, which publishes to the endpoint
    // documented in NOVAAPP.md. register() is idempotent: the same install
    // keeps the same token. Messages arrive via onMessage as
    // { appId, id, title?, body?, data?, sentAt, queued? }.
    push: Object.freeze({
      register: function() { return ipc('nova:push:register', {}).then(function(result) { return result || {}; }); },
      unregister: function() { return ipc('nova:push:unregister', {}).then(function() {}); },
      onMessage: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        pushListeners.push(callback);
        return function() {
          const index = pushListeners.indexOf(callback);
          if (index >= 0) pushListeners.splice(index, 1);
        };
      },
    }),
    // Settings access — v2 sugar over nova:settings:get/set. The gates are
    // the ones those channels always had, unchanged: reading requires
    // system:info, writing requires system:settings (the wallpaper keys
    // keep their write-grant exemption, still subject to the
    // prohibitWallpaperChange policy toggle host-side), and both directions
    // stay bound to the OS-owned key allowlists — credentials, osVersion,
    // and devMode are unreachable no matter how this is called. get()
    // resolves the raw stored value (undefined when the key is unset);
    // set() resolves undefined. There is deliberately no list/subscribe
    // surface here: the allowlist is deny-by-default, and settings-change
    // events stay host-internal (use the appearance facade for the public
    // appearance subset).
    settings: Object.freeze({
      get: function(key) {
        return ipc('nova:settings:get', { key: key }).then(function(result) {
          return result && Object.prototype.hasOwnProperty.call(result, 'value')
            ? result.value
            : undefined;
        });
      },
      set: function(key, value) {
        return ipc('nova:settings:set', { key: key, value: value }).then(function() {});
      },
    }),
    // Ready-handshake snapshot — v2 sugar over nova:ready (ungated, same as
    // the automatic handshake and the v1 app.getInfo()). Resolves this
    // app's authenticated launch payload: its id, the permission grants
    // actually in effect right now, and OS identity (username only for
    // system-bundled apps — null otherwise). The automatic handshake on
    // load keeps the delivery side effects (queued alarms, shares, and
    // pushes flush right after it); this snapshot never delivers anything,
    // and repeat calls are safe because those queues drain once.
    ready: Object.freeze({
      get: function() {
        return ipc('nova:ready', {}).then(function(result) {
          return {
            appId: result && typeof result.appId === 'string' ? result.appId : null,
            permissions: result && Array.isArray(result.permissions) ? result.permissions : [],
            optionalPermissions: result && Array.isArray(result.optionalPermissions) ? result.optionalPermissions : [],
            osVersion: result && result.osVersion != null ? result.osVersion : null,
            securityPatch: result && result.securityPatch != null ? result.securityPatch : null,
            username: result && typeof result.username === 'string' ? result.username : null,
          };
        });
      },
    }),
    // Event bus (nova:events:*) — OS-to-app push events; there is no
    // app-to-app publish path (that's nova.ipc.broadcast, unchanged). on()
    // stacks any number of listeners per event name over ONE host
    // subscription (the host holds a single subscription per sandbox and
    // the push dispatch fans out here), tolerates a subscription another
    // surface already made (ALREADY_SUBSCRIBED), and returns an off()
    // function that also unsubscribes host-side once the last listener
    // for that name goes. subscribe()/unsubscribe() are the raw channels
    // for manual control — subscribe rejects ALREADY_SUBSCRIBED when on()
    // or a v1 onEvent listener already subscribed the name. The fixed
    // event allowlist and its permission gates (system:events plus the
    // domain read permission for the sensitive families) are unchanged.
    events: Object.freeze({
      on: function(eventName, callback) { return novaOSEventOn(eventName, callback); },
      subscribe: function(eventName) { return ipc('nova:events:subscribe', { event: eventName }); },
      unsubscribe: function(eventName) { return ipc('nova:events:unsubscribe', { event: eventName }).then(function() {}); },
    }),
    // Geolocation (device:geolocation) — one-shot position fix. Same
    // PositionOptions payload as the raw channel (timeout, maximumAge,
    // enableHighAccuracy — passed through as options), normalized to
    // { coords, timestamp } (the raw response minus its success flag). The
    // one-shot surface stays one-shot; continuous tracking lives here too,
    // but ONLY under device:geolocation:background (watchPosition), which
    // is a separate critical-tier grant from the spot fix.
    geolocation: Object.freeze({
      getCurrentPosition: function(options) {
        return ipc('nova:device:geolocation', { options: options || {} }).then(function(result) {
          return { coords: result.coords, timestamp: result.timestamp };
        });
      },
      // geofence.v1 (device:geolocation:background) — continuous tracking
      // plus geofences. watchPosition resolves a {watchId} handle whose
      // clearWatch() stops it (max 1 watch per app; fixes arrive on the
      // callback as {watchId, position:{coords,timestamp}}). Geofences are
      // per-app (max 16, radius >= 50 m) and fire enter/exit transitions on
      // onGeofence as {geofenceId, name, type, latitude, longitude, at}.
      watchPosition: function(callback, options) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        const registration = ipc('nova:device:geolocation:watch', { options: options || {} }).then(function(result) {
          if (!result || !result.watchId) return result;
          novaOSGeoWatchListeners[result.watchId] = [callback];
          return {
            watchId: result.watchId,
            intervalMs: result.intervalMs,
            clearWatch: function() {
              delete novaOSGeoWatchListeners[result.watchId];
              return ipc('nova:device:geolocation:unwatch', { watchId: result.watchId }).then(function() {});
            },
          };
        }, function(error) {
          throw error;
        });
        return registration;
      },
      clearWatch: function(watchId) {
        if (watchId && novaOSGeoWatchListeners[watchId]) delete novaOSGeoWatchListeners[watchId];
        return ipc('nova:device:geolocation:unwatch', { watchId: watchId });
      },
      addGeofence: function(fence) {
        return ipc('nova:device:geolocation:addGeofence', fence || {});
      },
      removeGeofence: function(geofenceId) {
        return ipc('nova:device:geolocation:removeGeofence', { geofenceId: geofenceId });
      },
      onGeofence: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSGeofenceListeners.push(callback);
        return function() {
          const index = novaOSGeofenceListeners.indexOf(callback);
          if (index >= 0) novaOSGeofenceListeners.splice(index, 1);
        };
      },
    }),
    // Calendar/Contacts — the SAME shared stores the host Calendar and
    // Contacts apps use (not per-app isolated data), so writes are visible
    // to those apps and their change events fire exactly as before. list()
    // returns the records array; save() returns the host-normalized record
    // (ids are assigned host-side on create); remove() resolves whether
    // anything was actually deleted. Error codes (INVALID_EVENT,
    // INVALID_CONTACT, INVALID_ID, PERMISSION_DENIED) are unchanged.
    calendar: Object.freeze({
      list: function() {
        return ipc('nova:calendar:read', {}).then(function(result) {
          return result && Array.isArray(result.events) ? result.events : [];
        });
      },
      save: function(event) {
        return ipc('nova:calendar:write', { event: event }).then(function(result) {
          return result && result.event ? result.event : result;
        });
      },
      remove: function(id) {
        return ipc('nova:calendar:delete', { id: id }).then(function(result) {
          return !!(result && result.removed);
        });
      },
    }),
    contacts: Object.freeze({
      list: function() {
        return ipc('nova:contacts:read', {}).then(function(result) {
          return result && Array.isArray(result.contacts) ? result.contacts : [];
        });
      },
      save: function(contact) {
        return ipc('nova:contacts:write', { contact: contact }).then(function(result) {
          return result && result.contact ? result.contact : result;
        });
      },
      remove: function(id) {
        return ipc('nova:contacts:delete', { id: id }).then(function(result) {
          return !!(result && result.removed);
        });
      },
    }),
    // Mail (nova:mail:* + nova:email:open-link) — reuses whatever account
    // is connected in the host shell's Email app (session-scoped; fails
    // UNAVAILABLE when nothing is connected). 1:1 with the v1 wrapper:
    // same actions, same permission gate per action (mail:read/write/send/
    // delete), and unnormalized records — mail responses are action-shaped
    // (folders lists, message pages, preview tokens), so there is no
    // single value to project out.
    mail: Object.freeze({
      connect: function(account) { return ipc('nova:mail:session', { action: 'connect', account: account || {} }); },
      disconnect: function() { return ipc('nova:mail:session', { action: 'disconnect' }); },
      restore: function() { return ipc('nova:mail:session', { action: 'restore' }); },
      account: function() { return ipc('nova:mail:read', { action: 'account' }); },
      folders: function() { return ipc('nova:mail:read', { action: 'folders' }); },
      messages: function(options) { return ipc('nova:mail:read', Object.assign({ action: 'messages' }, options || {})); },
      message: function(uid, folder) { return ipc('nova:mail:read', { action: 'message', uid: uid, folder: folder }); },
      search: function(query, folder) { return ipc('nova:mail:read', { action: 'search', query: query, folder: folder }); },
      preview: function(html) { return ipc('nova:mail:write', { action: 'preview', html: html }); },
      markRead: function(uids, folder) { return ipc('nova:mail:write', { action: 'batch', op: 'read', uids: uids, folder: folder }); },
      move: function(uids, dest, folder) { return ipc('nova:mail:write', { action: 'batch', op: 'move', uids: uids, dest: dest, folder: folder }); },
      send: function(msg) { return ipc('nova:mail:send', msg || {}); }, // msg: { to, cc, bcc, subject, text, html, smtpHost, smtpPort }
      remove: function(uids, folder) { return ipc('nova:mail:delete', { uids: uids, folder: folder }); },
      openLink: function(url) { return ipc('nova:email:open-link', { url: url }); },
    }),
    // Admin (nova:admin:*) — the dual gate is unchanged: the per-app
    // permission grant AND the machine's local admin flag set in Settings;
    // granting an app admin:* never puts the machine in admin mode by
    // itself. Records pass through unnormalized (audit responses carry
    // pagination/statistics; system/users/apps shapes are action-specific).
    admin: Object.freeze({
      auditQuery: function(filters) { return ipc('nova:admin:audit', filters || {}); },
      systemGet: function() { return ipc('nova:admin:system', { action: 'get' }); },
      systemSet: function(settings) { return ipc('nova:admin:system', { action: 'set', settings: settings }); },
      usersList: function() { return ipc('nova:admin:users', { action: 'list' }); },
      usersRevoke: function(sessionId) { return ipc('nova:admin:users', { action: 'revoke', sessionId: sessionId }); },
      appsList: function() { return ipc('nova:admin:apps', {}); },
    }),
    // Background execution — the three tiers are unchanged (system:background
    // scheduled wakes, system:background:live stay-alive, system:autostart).
    // stayAlive() keeps THIS session alive after window close by default
    // when the grant is present; call stayAlive(false) to opt out before
    // closing. It resolves the resulting enabled state. wakeDone()
    // ends a scheduled wake early so the host doesn't wait out the deadline
    // (resolves undefined). onWake() registers a wake handler and returns an
    // off() function — it fires only in sandboxes the host started FOR a
    // wake cycle; the wake happening at all IS the system:background check
    // having passed host-side.
    background: Object.freeze({
      stayAlive: function(enabled) {
        return ipc('nova:background:stay-alive', { enabled: enabled !== false }).then(function(result) {
          return { enabled: !!(result && result.enabled) };
        });
      },
      wakeDone: function() { return ipc('nova:background:wake-done', {}).then(function() {}); },
      onWake: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSWakeListeners.push(callback);
        replayPendingWakes(callback);
        return function() {
          const index = novaOSWakeListeners.indexOf(callback);
          if (index >= 0) novaOSWakeListeners.splice(index, 1);
        };
      },
      // bgTask.v1 (system:background:task) — long-running foreground tasks
      // that bypass the 10 s wake cutoff. Each task pins a taskbar/
      // notification Stop badge; stopTask (or the badge, or teardown) stops
      // it and a taskStopped push reports the reason.
      startTask: function(name) {
        return ipc('nova:background:startTask', { name: name });
      },
      stopTask: function(taskId) {
        return ipc('nova:background:stopTask', { taskId: taskId });
      },
      onTaskStopped: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        novaOSTaskStoppedListeners.push(callback);
        return function() {
          const index = novaOSTaskStoppedListeners.indexOf(callback);
          if (index >= 0) novaOSTaskStoppedListeners.splice(index, 1);
        };
      },
    }),
    // Permission requests — the runtime counterpart to the static manifest
    // grants. request() surfaces the OS permission dialog (permanent by
    // default, exactly like the raw channel) and resolves the granted
    // boolean; the host silently denies re-asks while a denial cooldown is
    // active. checkRateLimited() peeks at that cooldown WITHOUT triggering
    // a prompt and returns the raw status record (the Permissions app uses
    // the same shape for its "try again in Ns" display).
    permissions: Object.freeze({
      request: function(permission, reason) {
        return ipc('nova:request-permission', { permission: permission, reason: reason }).then(function(result) {
          return !!(result && result.granted);
        });
      },
      checkRateLimited: function(permission) {
        return ipc('nova:permission-rate-limited', { permission: permission });
      },
      // NBOSP 3.2 — live permission state: 'granted' | 'denied' | 'prompt'.
      // Distinct from ready.get()'s LAUNCH-TIME snapshot: this is the grant
      // state right now, and it never prompts (safe in render paths).
      // 'prompt' means a runtime request would show the consent dialog.
      query: function(permission) {
        return ipc('nova:permissions:query', { permission: permission }).then(function(result) {
          if (result && (result.state === 'granted' || result.state === 'denied' || result.state === 'prompt')) {
            return result.state;
          }
          return 'prompt';
        });
      },
    }),
    // WebSocket (nova:net:websocket + ws:send/ws:close) — 1:1 with the v1
    // window.nova.websocket() wrapper: open resolves only once the host's
    // socket is OPEN (the host answers nova:net:websocket from its onopen
    // handler, so a connection that never opens surfaces as the shim's
    // generic IPC timeout rather than a specific failure reason — same as
    // v1), and the handle registers message/error/close callbacks per
    // wsId. Push delivery fans out to this facade's own registry
    // (novaOSWsListeners above) independently of the v1 wrapper's, so each
    // surface only sees callbacks registered through itself. Same gates,
    // same URL rules (ws:/wss: only, no embedded credentials, no
    // cloud-metadata literals; net:internal additionally required for
    // private and first-party destinations), same error codes.
    net: Object.freeze({
      websocket: function(url, protocols) {
        return ipc('nova:net:websocket', { url: url, protocols: protocols }).then(function(res) {
          const wsId = res && res.wsId;
          if (!wsId) throw new Error('nova:net:websocket resolved without a wsId');
          novaOSWsListeners[wsId] = { message: [], error: [], close: [] };
          return {
            wsId: wsId,
            readyState: res.readyState,
            onMessage: function(cb) {
              if (typeof cb !== 'function') throw new TypeError('callback must be a function');
              novaOSWsListeners[wsId].message.push(cb);
            },
            onError: function(cb) {
              if (typeof cb !== 'function') throw new TypeError('callback must be a function');
              novaOSWsListeners[wsId].error.push(cb);
            },
            onClose: function(cb) {
              if (typeof cb !== 'function') throw new TypeError('callback must be a function');
              novaOSWsListeners[wsId].close.push(cb);
            },
            send: function(data) { return ipc('nova:net:ws:send', { wsId: wsId, data: data }); },
            close: function(code, reason) { return ipc('nova:net:ws:close', { wsId: wsId, code: code, reason: reason }); },
          };
        });
      },
    }),
    // NovaByte Registry (nova:reg:* + nova:reg:changed) — the typed OS
    // config store. get() resolves the stored value directly, or undefined
    // when the path is absent (stat() returns the full { found, type, data
    // } record). set()/remove()/import() enforce the per-hive rules
    // host-side: apps write only their own HKNA/<app.id>/ subtree, HKNS
    // writes need a system app, HKNU needs registry.system, HKND needs
    // Developer Mode, and most HKNS/security paths need registry.system.
    // Permission and per-app policy paths remain blocked through the bridge.
    // watch() is sugar over nova:events:subscribe('nova:reg:changed') with
    // a guest-side prefix filter, so it holds the same grants subscribing
    // to that event needs (registry.read) — watching is reading. The off()
    // function it resolves stops the listener AND the host subscription
    // once the last one for the event goes.
    registry: Object.freeze({
      get: function(path) {
        return ipc('nova:reg:get', { path: path }).then(function(result) {
          return result && result.found ? result.data : undefined;
        });
      },
      stat: function(path) { return ipc('nova:reg:get', { path: path }); },
      set: function(path, value, type) {
        return ipc('nova:reg:set', { path: path, value: value, type: type });
      },
      remove: function(path, options) {
        return ipc('nova:reg:delete', { path: path, recursive: !!(options && options.recursive) });
      },
      list: function(path) { return ipc('nova:reg:list', { path: path }); },
      export: function(path) { return ipc('nova:reg:export', { path: path }); },
      import: function(path, data) { return ipc('nova:reg:import', { path: path, data: data }); },
      watch: function(path, callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        const prefix = String(path || '');
        return novaOSEventOn('nova:reg:changed', function(data) {
          const changed = String((data && data.path) || '').split('\\\\').join('/');
          if (!prefix || changed === prefix || changed.indexOf(prefix + '/') === 0) callback(data);
        });
      },
    }),
  });`;
  }

  // Builds the capability shim string for a given app. Whether the package
  // opted in is baked in at injection time; user permission is checked on
  // each host operation so a runtime grant can enable the API without reload.
  // budgets: { requestTimeoutMs, httpBodyBytes } from the app's ledger record
  // (StorageLedger.getBudget) — the guest-side constants match the caps the
  // host actually enforces, so an app with a raised budget doesn't fail
  // client-side at the old lower cap.
  // A WebSocket frame as it reaches the guest: text stays a string, a
  // base64-transported binary frame (see wsFrameTransport in
  // os.sandbox-network) comes back as the documented Blob. Embedded verbatim
  // in the capability shim — hence the ES5-style body and the bare
  // atob/Blob globals — so this same function is what runs in the guest.
  function decodeWsFrame(result) {
    if (!result || typeof result !== 'object' || result.encoding !== 'base64' || typeof result.data !== 'string') return result;
    try {
      var binary = atob(result.data);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      var decoded = {};
      for (var key in result) {
        if (key === 'encoding' || key === 'data' || !Object.prototype.hasOwnProperty.call(result, key)) continue;
        decoded[key] = result[key];
      }
      decoded.data = new Blob([bytes]);
      return decoded;
    } catch (_) {
      return result;
    }
  }

  function buildCapabilityShim(nestedWebviewOptedIn, initialUrl = null, budgets = {}, restrictDirectNetwork = false) {
  return `<script>
(function() {
  'use strict';
  const REQUEST_TIMEOUT_MS = ${Number(budgets.requestTimeoutMs) >= 5000 ? Math.floor(Number(budgets.requestTimeoutMs)) : 30000};
  // Baked in from the package manifest. Actual permission is checked by the
  // host for every nested-webview IPC request.
  const __NOVA_NESTED_WEBVIEW_OPTED_IN__ = ${nestedWebviewOptedIn ? 'true' : 'false'};
  if (${restrictDirectNetwork ? 'true' : 'false'}) {
    for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) {
      try {
        Object.defineProperty(globalThis, name, { value: undefined, configurable: false, writable: false });
      } catch (error) {
        console.error('[NovaVPN] Could not disable direct peer connections:', error);
      }
    }
  }
  let __NOVA_PENDING_INITIAL_URL__ = ${JSON.stringify(initialUrl)};

  // A handful of channels block on a human making a decision in a native
  // OS dialog (choosing where to save, which file to open) rather than on
  // a normal async operation — 30s is fine for everything else, but too
  // short here: someone can take well over 30 seconds browsing folders
  // and typing a filename, and hitting the generic timeout mid-decision
  // produced a real bug (a stale "IPC request timed out" rejection while
  // the dialog was still legitimately open, unrelated to the user
  // actually cancelling). These get a much longer timeout instead of
  // none at all, so a truly stuck/never-resolving call still eventually
  // surfaces as an error rather than hanging the caller forever.
  const INTERACTIVE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
  const INTERACTIVE_CHANNELS = {
    'nova:context-menu:show': true,
    'nova:download': true,
    'nova:share': true,
    'nova:files:open': true,
    'nova:files:save': true,
    'nova:dialog:open': true,
    'nova:dialog:save': true,
    'nova:sysdialog:open': true,
    'nova:sysdialog:save': true,
    'nova:open-with': true,
    'nova:app:requestDefault': true,
    'nova:clock:alarm:dialog': true,
  };
  const pendingRequests = new Map();
  // Must exactly match BRIDGE_MARKER in app-sandbox.js's
  // buildIsolatedTransportScript(). This shim never touches IPC_MARKER or
  // console.log directly anymore — that channel now lives entirely inside
  // the isolated-world transport script (injected separately via
  // addContentScripts). BRIDGE_MARKER is used ONLY to claim this shim's
  // MessagePort at startup (see the handshake below) — once claimed, all
  // request/response traffic goes over the port itself, which needs no tag
  // because possession of the port is what proves a message is legitimate.
  // A tagged window.postMessage is forgeable by any main-world script; a
  // port reference isn't, since nothing outside this handshake ever gets one.
  const BRIDGE_MARKER = '__NOVA_BRIDGE__';

  // Set once the one-shot handshake below completes. Requests made before
  // this resolves are queued and flushed the instant the port arrives —
  // in practice this window is essentially zero since this script is
  // guaranteed to run before any other guest code (see
  // injectCapabilityShim's unconditional prepend) and the isolated
  // transport script's claim listener is armed by run_at: 'document_start'
  // before that.
  let hostPort = null;
  let pendingPortMessages = [];
  function sendOverPort(msg) {
    if (hostPort) {
      hostPort.postMessage(msg);
    } else {
      pendingPortMessages.push(msg);
    }
  }
  window.addEventListener('message', function claimHandshake(event) {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.__novaBridge !== BRIDGE_MARKER || data.kind !== 'claim-port-ack') return;
    window.removeEventListener('message', claimHandshake);
    const port = event.ports && event.ports[0];
    if (!port) return;
    hostPort = port;
    hostPort.onmessage = function(portEvent) { handleInboxMessage(portEvent.data); };
    hostPort.start();
    const queued = pendingPortMessages;
    pendingPortMessages = [];
    for (let i = 0; i < queued.length; i++) hostPort.postMessage(queued[i]);
  });
  // Ask the isolated transport script for a port. Sent exactly once; the
  // isolated script's handshake listener is single-use on its end too, so
  // a duplicate/replayed claim from anywhere else is a no-op.
  // An iframe-runtime app has an opaque origin (window.origin is "null"), so naming
  // location.origin as the target throws and kills the rest of this shim. That runtime's
  // bootstrap hands over the port itself, and this message carries no data, so "*" is safe.
  window.postMessage({ __novaBridge: BRIDGE_MARKER, kind: 'claim-port' }, window.origin === 'null' ? '*' : window.location.origin);

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return 'shim_' + window.crypto.randomUUID();
    }
    return 'shim_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
  }

  // Send a nova: IPC message and resolve on response. Rejects on timeout or
  // when the host returns an error.
  //
  // This posts the request to the isolated-world transport script rather
  // than touching console.log or window.__novaOutboxPull itself. Those now
  // live in a separate JS realm this main-world code cannot reach — which
  // is deliberate: it means nothing running in this document (including a
  // malicious app that has otherwise fully compromised this realm, e.g. by
  // patching Object.prototype or console.log) can forge, read, or tamper
  // with the actual privileged channel. The public contract of ipc() is
  // unchanged: same Promise, same resolve/reject shape, same timeouts —
  // only the transport underneath moved.
  //
  // Requests go out over hostPort (see the claim-port handshake above),
  // not window.postMessage — the port itself is what authenticates this
  // as a legitimate call; see the BRIDGE_MARKER comment above for why a
  // tagged window.postMessage wasn't sufficient on its own.
  function ipc(type, payload) {
    return new Promise(function(resolve, reject) {
      const id = generateId();
      const timeoutMs = INTERACTIVE_CHANNELS[type] ? INTERACTIVE_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
      const timer = setTimeout(function() {
        if (pendingRequests.has(id)) {
          pendingRequests.delete(id);
          reject(new TypeError('IPC request timed out: ' + type));
        }
      }, timeoutMs);
      pendingRequests.set(id, { resolve: resolve, reject: reject, timer: timer });
      try {
        sendOverPort({ kind: 'request', type: type, payload: payload, requestId: id });
      } catch (e) {
        clearTimeout(timer);
        pendingRequests.delete(id);
        reject(e);
      }
    });
  }

  // Responses (and pushed events) arrive via hostPort.onmessage — see the
  // claim-port handshake above. The isolated transport script drains
  // window.__novaInbox on its own poll loop and forwards each message over
  // the port. This shim no longer touches window.__novaInbox itself (it
  // lives in a different JS realm now), so there's nothing left to poll on
  // this side — just a listener, and one that trusts its input by
  // construction: only the isolated script ever held a reference to the
  // other end of this port, so nothing else could be the source.
  ${decodeWsFrame}
  function handleInboxMessage(msg) {
    if (!msg || typeof msg.type !== 'string') return;
    if (novaAutofillApplyPush && novaAutofillApplyPush(msg)) return;

    if (msg.type === 'nova:appearance:changed:event:response' && msg.result) {
      for (const callback of appearanceListeners.slice()) {
        try { callback(msg.result); } catch (error) { console.error('Appearance listener failed:', error); }
      }
      return;
    }

    if (msg.type === 'nova:nested-webview:event:response' && msg.result?.proxyId && msg.result?.eventName) {
      const proxy = window.__novaNestedWebviewProxies?.get(msg.result.proxyId);
      if (proxy) {
        const event = new Event(msg.result.eventName);
        for (const [key, value] of Object.entries(msg.result)) {
          if (key === 'proxyId' || key === 'eventName') continue;
          try { Object.defineProperty(event, key, { value: value, configurable: true }); } catch (_) {}
        }
        if (msg.result.eventName === 'newwindow' && msg.result.popupId) {
          const popupId = msg.result.popupId;
          const popup = {
            attach: nestedProxy => nestedProxy?.__attachPopup?.(popupId),
            discard: () => ipc('nova:nested-webview', { action: 'discard-popup', id: proxy.__nestedId, popupId })
          };
          try { Object.defineProperty(event, 'window', { value: popup, configurable: true }); } catch (_) {}
        }
        if (msg.result.eventName === 'permissionrequest') {
          const request = {
            url: msg.result.request?.url,
            allow: function() {},
            deny: function() {}
          };
          try { Object.defineProperty(event, 'request', { value: request, configurable: true }); } catch (_) {}
        }
        proxy.dispatchEvent(event);
      }
      return;
    }

    if (msg.type === 'nova:ipc:request:response' && msg.result && typeof msg.requestId === 'string') {
      const handler = ipcRequestHandlers.get(msg.result.endpoint);
      Promise.resolve()
        .then(function() {
          if (!handler) throw new Error('IPC endpoint is no longer registered');
          return handler({
            endpoint: msg.result.endpoint,
            sourceAppId: msg.result.sourceAppId,
            data: msg.result.data,
          });
        })
        .then(function(result) {
          return ipc('nova:ipc:reply', { callId: msg.requestId, result: result });
        })
        .catch(function(error) {
          return ipc('nova:ipc:reply', {
            callId: msg.requestId,
            error: error && error.message ? error.message : String(error),
          });
        })
        .catch(function(error) { console.error('App IPC reply failed:', error); });
      return;
    }

    if (msg.type === 'nova:ipc:broadcast:response' && msg.result && msg.result.action) {
      const listeners = ipcBroadcastListeners.get(msg.result.action);
      if (listeners) {
        for (const callback of Array.from(listeners)) {
          try { callback({ sourceAppId: msg.result.sourceAppId, data: msg.result.data }); }
          catch (error) { console.error('App IPC broadcast listener failed:', error); }
        }
      }
      return;
    }

    // Pushed events (unprompted, no requestId round-trip) — dispatched
    // to onEvent listeners registered for this event name.
    if (msg.type === 'nova:events:event:response' && msg.result && msg.result.event) {
      // A binary frame mirrored onto the bus arrives base64-encoded like
      // the per-socket push; listeners get the Blob (data: string|Blob).
      const eventData = msg.result.event === 'nova:net:ws:message' ? decodeWsFrame(msg.result.data) : msg.result.data;
      const listeners = eventListeners[msg.result.event] || [];
      for (let j = 0; j < listeners.length; j++) {
        try { listeners[j](eventData); } catch (_) {}
      }
      // The v2 events facade (novaOS.events.on) keeps its own listener map
      // (declared by the embedded facade source below) — fan out to it too,
      // so v1 and v2 subscribers both receive every push independently.
      const v2EventListeners = novaOSEventListeners[msg.result.event] || [];
      for (let j = 0; j < v2EventListeners.length; j++) {
        try { v2EventListeners[j](eventData); } catch (_) {}
      }
      return;
    }

    if (msg.type === 'nova:speech:event:response' && msg.result) {
      const recognition = speechSessions.get(msg.result.sessionId);
      if (recognition) recognition._receive(msg.result);
      return;
    }

    if (msg.type === 'nova:tts:event:response' && msg.result) {
      const utterance = ttsUtterances.get(msg.result.utteranceId);
      if (utterance) utterance._receive(msg.result);
      return;
    }

    if (msg.type === 'nova:overlay:event:response' && msg.result) {
      for (let i = 0; i < overlayListeners.length; i++) {
        try { overlayListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    // Pushed WebSocket events (message/error/close) — also unprompted,
    // sent with a fresh requestId that was never registered in
    // pendingRequests, so without this branch they'd hit the
    // "!entry -> return" fallthrough below and silently vanish.
    // Dispatched to listeners registered per-wsId via window.nova.websocket()
    // and, independently, via the v2 net facade (novaOS.net.websocket) —
    // each surface only ever sees callbacks registered through itself.
    // Raw nova.ipc apps have no per-wsId registry entry; the host mirrors
    // their sockets' pushes onto the OS event bus under the same names
    // (net:websocket-gated, same-app filtered — see ALLOWED_EVENT_NAMES),
    // so they arrive here as ordinary nova:events:event pushes instead.
    if ((msg.type === 'nova:net:ws:message:response' || msg.type === 'nova:net:ws:error:response' || msg.type === 'nova:net:ws:close:response')
        && msg.result && msg.result.wsId) {
      const kind = msg.type === 'nova:net:ws:message:response' ? 'message'
        : msg.type === 'nova:net:ws:error:response' ? 'error' : 'close';
      // Binary frames arrive base64-encoded; callbacks receive the Blob.
      const wsPush = kind === 'message' ? decodeWsFrame(msg.result) : msg.result;
      const wsListeners = wsEventListeners[msg.result.wsId];
      if (wsListeners) {
        const cbs = wsListeners[kind] || [];
        for (let k = 0; k < cbs.length; k++) {
          try { cbs[k](wsPush); } catch (_) {}
        }
        if (kind === 'close') delete wsEventListeners[msg.result.wsId];
      }
      // v2 net facade listeners — same push, its own registry, so a socket
      // opened through novaOS.net.websocket delivers to facade callbacks
      // even when no v1 handle was ever created for that wsId.
      const v2WsListeners = novaOSWsListeners[msg.result.wsId];
      if (v2WsListeners) {
        const v2Cbs = v2WsListeners[kind] || [];
        for (let k = 0; k < v2Cbs.length; k++) {
          try { v2Cbs[k](wsPush); } catch (_) {}
        }
        if (kind === 'close') delete novaOSWsListeners[msg.result.wsId];
      }
      return;
    }

    // Pushed background wake calls (system:background scheduled wake) —
    // also unprompted, same shape as the events branch above. Dispatched
    // to listeners registered via window.nova.onBackgroundWake(). The
    // host only ever sends this to a sandbox it started specifically for
    // a wake cycle (see AppScheduler.wake in app-sandbox.js) — there's no
    // separate permission check needed here on the guest side, since the
    // host already gated the wake itself on system:background before
    // this sandbox was even created.
    if (msg.type === 'nova:background:wake:response') {
      for (let w = 0; w < backgroundWakeListeners.length; w++) {
        try { backgroundWakeListeners[w](msg.result || {}); } catch (_) {}
      }
      // v2 wake handlers (novaOS.background.onWake) — same push, fanned out
      // to the facade's own listener array (declared by the embedded facade
      // source below) independently of the v1 registrations.
      for (let w = 0; w < novaOSWakeListeners.length; w++) {
        try { novaOSWakeListeners[w](msg.result || {}); } catch (_) {}
      }
      if (!backgroundWakeListeners.length && !novaOSWakeListeners.length
        && pendingWakePayloads.length < 4) {
        pendingWakePayloads.push(msg.result || {});
      }
      return;
    }

    // Pushed fs watch events (novaOS.fs.watch) — dispatched to listeners
    // registered per-watcherId via the facade's callback.
    if (msg.type === 'nova:fs:changed:response' && msg.result && msg.result.watcherId) {
      const cbs = fsWatchListeners[msg.result.watcherId] || [];
      for (let k = 0; k < cbs.length; k++) {
        try { cbs[k](msg.result); } catch (error) { console.error('fs watch listener failed:', error); }
      }
      return;
    }

    // Pushed alarm fires (novaOS.alarms) — fanned out to every onAlarm
    // listener, like background wakes.
    if (msg.type === 'nova:background:alarm:response' && msg.result) {
      for (let w = 0; w < alarmListeners.length; w++) {
        try { alarmListeners[w](msg.result); } catch (error) { console.error('Alarm listener failed:', error); }
      }
      return;
    }

    // Pushed inbound shares (novaOS.share.onInbound) — delivered only to
    // apps the user explicitly picked in the share sheet.
    if (msg.type === 'nova:share:inbound:response' && msg.result) {
      for (let w = 0; w < shareInboundListeners.length; w++) {
        try { shareInboundListeners[w](msg.result); } catch (error) { console.error('Share inbound listener failed:', error); }
      }
      return;
    }

    // Pushed server messages (novaOS.push.onMessage) — the delivery ladder
    // already re-checked push:receive host-side before this push existed.
    if (msg.type === 'nova:push:message:response' && msg.result) {
      for (let w = 0; w < pushListeners.length; w++) {
        try { pushListeners[w](msg.result); } catch (error) { console.error('Push message listener failed:', error); }
      }
      return;
    }

    // ── NBOSP 3.1 host-service pushes ────────────────────────────────
    // Custom URL protocol delivery (protocolIntent.v1). Live opens arrive
    // here as nova:app:protocol pushes; the launch-time intent replays from
    // __NOVA_APP_OPTIONS__ inside onProtocol itself (same queue-first split
    // as alarms: launch delivery is a replay, later deliveries are pushes).
    if (msg.type === 'nova:app:protocol:response' && msg.result) {
      for (let i = 0; i < protocolListeners.length; i++) {
        try { protocolListeners[i](msg.result); } catch (_) {}
      }
      for (let i = 0; i < novaOSProtocolListeners.length; i++) {
        try { novaOSProtocolListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    // Tray menu item clicks (tray.v1).
    if (msg.type === 'nova:tray:action:response' && msg.result) {
      for (let i = 0; i < novaOSTrayListeners.length; i++) {
        try { novaOSTrayListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    // Global shortcut triggers (shortcuts.v1).
    if (msg.type === 'nova:shortcuts:triggered:response' && msg.result) {
      for (let i = 0; i < novaOSShortcutListeners.length; i++) {
        try { novaOSShortcutListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    // Widget interactions (widgets.v1).
    if (msg.type === 'nova:widgets:event:response' && msg.result) {
      for (let i = 0; i < novaOSWidgetListeners.length; i++) {
        try { novaOSWidgetListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    // Continuous geolocation fixes (geofence.v1) — dispatched per watchId,
    // exactly like fs watch events.
    if (msg.type === 'nova:device:geolocation:update:response' && msg.result && msg.result.watchId) {
      const cbs = novaOSGeoWatchListeners[msg.result.watchId] || [];
      for (let k = 0; k < cbs.length; k++) {
        try { cbs[k](msg.result); } catch (error) { console.error('Geolocation watch listener failed:', error); }
      }
      return;
    }

    // Geofence enter/exit transitions + watch teardown notices (geofence.v1).
    if ((msg.type === 'nova:device:geolocation:geofence:response' || msg.type === 'nova:device:geolocation:unwatched:response') && msg.result) {
      if (msg.type === 'nova:device:geolocation:unwatched:response') {
        if (novaOSGeoWatchListeners[msg.result.watchId]) delete novaOSGeoWatchListeners[msg.result.watchId];
        return;
      }
      for (let i = 0; i < novaOSGeofenceListeners.length; i++) {
        try { novaOSGeofenceListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    // Background task stop notices (bgTask.v1).
    if (msg.type === 'nova:background:taskStopped:response' && msg.result) {
      for (let i = 0; i < novaOSTaskStoppedListeners.length; i++) {
        try { novaOSTaskStoppedListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    // Autofill queries (autofill.v1) — the trusted host broker asking this
    // provider to fill a form.
    if (msg.type === 'nova:autofill:query:response' && msg.result) {
      for (let i = 0; i < novaOSAutofillListeners.length; i++) {
        try { novaOSAutofillListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    // Window-change pushes (NBOSP 3.2) — { windowId, event, bounds } for
    // user-driven drags/resizes/close and app-driven move/resize/fullscreen
    // of any of the app's windows.
    if (msg.type === 'nova:window:changed:response' && msg.result) {
      for (let i = 0; i < novaOSWindowChangeListeners.length; i++) {
        try { novaOSWindowChangeListeners[i](msg.result); } catch (_) {}
      }
      return;
    }

    if (typeof msg.requestId !== 'string') return;
    const entry = pendingRequests.get(msg.requestId);
    if (!entry) return;
    pendingRequests.delete(msg.requestId);
    clearTimeout(entry.timer);
    if (msg.error) {
      entry.reject(Object.assign(new Error(msg.error.message || 'IPC error'), msg.error));
      return;
    }

    // Merge result fields onto the top level too, since some app code
    // (see createDefaultAppShell) reads handshake fields directly off
    // the response rather than through a result wrapper.
    const out = Object.assign({}, msg.result, { result: msg.result, type: msg.type });
    entry.resolve(out);

    // Ready-handshake fix: surface permissions on window for
    // late-loading scripts, and re-render the calendar once DOM is
    // ready, same as the old dedicated 'nova:ready:response' handler
    // used to do before nova:ready went through the normal ipc() path.
    if (msg.type === 'nova:ready:response' && msg.result) {
      try {
        window.__novaPermResponse = {
          permissions: msg.result.permissions || [],
          optionalPermissions: msg.result.optionalPermissions || [],
        };
      } catch (_) {}
      let renderFn = null;
      try { renderFn = (typeof renderCalendar === 'function') ? renderCalendar : null; } catch (_) {}
      if (renderFn) {
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', function _rr() {
            document.removeEventListener('DOMContentLoaded', _rr);
            try { renderFn(); } catch (_) {}
          });
        } else {
          try { renderFn(); } catch (_) {}
        }
      }
    }
  }

  // Responses (and pushed events) arrive on hostPort.onmessage, wired up
  // in the claim-port-ack handshake above the moment the port is received —
  // no separate listener needed here. Replaces the old setInterval-based
  // drainInbox() poller (push-based now, via the isolated script's own
  // poll of window.__novaInbox forwarding over the port) and the tagged
  // window.postMessage listener this shim used before the MessageChannel
  // handoff (forgeable by any main-world script — see the BRIDGE_MARKER
  // comment above for why that mattered).

  // Download interceptor
  // <webview> tags can't hand a blob: URL to the host — blob URLs are
  // memory-backed and scoped to the browsing context that created them,
  // so window.parent has no way to dereference one even if it has the
  // string. What CAN cross the boundary is the blob's actual bytes.
  //
  // We override the native click() on <a download> elements pointing at
  // blob: URLs: read the blob back out with fetch() (same-context, so
  // this works), base64-encode it, and ship the bytes to the host over
  // the existing IPC bridge. The host does the real save-as. Apps using
  // the standard createObjectURL + <a download> + click() pattern need
  // no changes — this is transparent.
  const nativeAnchorClick = HTMLAnchorElement.prototype.click;
  // Captured here, before the network-permission override further down
  // replaces window.fetch with a version that routes everything through
  // nova:net:fetch. blob: URLs aren't network requests — routing them
  // through that bridge sends the literal string "blob:..." to the host
  // as if it were a fetchable resource, which always fails. This
  // interceptor needs the real, unpatched fetch to read blob bytes
  // in-context, so grab it now while it's still native.
  // Guarded: this shim's IIFE has no outer try/catch, and this line runs
  // unconditionally near the very top of the guest's first script — if
  // window.fetch isn't available yet at this exact point (confirmed
  // reproducible: a TypeError here throws with nothing to catch it,
  // which aborts the rest of this script, including the IPC bridge setup
  // that runs after it), the whole shim silently fails to initialize.
  // Falling back to a no-op means blob: downloads via <a download> won't
  // work until fetch exists, but everything else in the shim still loads.
  const nativeFetchForDownloads = (typeof window.fetch === 'function')
    ? window.fetch.bind(window)
    : function() { return Promise.reject(new TypeError('fetch unavailable at shim init time')); };
  HTMLAnchorElement.prototype.click = function() {
    const href = this.href || '';
    const filename = this.download;
    if (filename && href.indexOf('blob:') === 0) {
      nativeFetchForDownloads(href)
        .then(function(res) { return res.blob(); })
        .then(function(blob) {
          const reader = new FileReader();
          reader.onload = function() {
            // reader.result is a data URL: "data:<mime>;base64,<data>"
            const result = String(reader.result || '');
            const commaIdx = result.indexOf(',');
            const base64Data = commaIdx >= 0 ? result.slice(commaIdx + 1) : '';
            ipc('nova:download', {
              filename: filename,
              mimeType: blob.type || 'application/octet-stream',
              base64Data: base64Data
            }).catch(function(err) {
              console.error('Download interceptor: download failed', err);
            });
          };
          reader.onerror = function() {
            console.error('Download interceptor: failed to read blob for download');
          };
          reader.readAsDataURL(blob);
        })
        .catch(function(err) {
          console.error('Download interceptor: failed to fetch blob for download', err);
        });
      return; // suppress the native click — it would just navigate/no-op
    }
    return nativeAnchorClick.call(this);
  };

  // Registered onEvent callbacks, checked by the inbox poller whenever a
  // pushed 'nova:events:event' notification arrives (the host pushes
  // these unprompted, not in response to a specific ipc() call, so they
  // need their own dispatch rather than the requestId-keyed one above).
  const eventListeners = {}; // eventName -> [callback, ...]
  const overlayListeners = [];
  const appearanceListeners = [];
  const ipcRequestHandlers = new Map();
  const ipcBroadcastListeners = new Map();
  let appearanceSubscriptionPromise = null;
  const launchListeners = [];
  // Callbacks registered via nova.app.onProtocol() / novaOS.app.onProtocol()
  // — protocolIntent delivery for custom URL schemes (manifest.handles.protocols).
  const protocolListeners = [];
  // Same once-to-the-first-listener rule for the v1 facade.
  let protocolLaunchDelivered = false;

  // Callbacks registered via window.nova.onBackgroundWake(). Plain array,
  // not keyed by name — there's exactly one wake channel per sandbox
  // instance (this whole sandbox exists only for the duration of one wake
  // cycle; see AppScheduler.wake), unlike eventListeners above which fans
  // out across many different named OS events in a long-lived window.
  const backgroundWakeListeners = [];

  // wsId -> { message: [cb,...], error: [cb,...], close: [cb,...] }
  // Populated by window.nova.websocket(); read by the inbox poller above.
  const wsEventListeners = {};

  // watcherId -> [callback, ...] — populated by novaOS.fs.watch(); the
  // pushed nova:fs:changed events fan out to the matching watcher's
  // callbacks. Same lifecycle as wsEventListeners above.
  const fsWatchListeners = {};

  // Callbacks registered via novaOS.alarms.onAlarm() — the host pushes
  // nova:background:alarm events (fire + queued-after-launch delivery).
  const alarmListeners = [];

  // Callbacks registered via novaOS.share.onInbound() — pushed
  // nova:share:inbound events (user-mediated share-target delivery).
  const shareInboundListeners = [];

  // Callbacks registered via novaOS.push.onMessage() — pushed
  // nova:push:message events (delivery-ladder output from the OS push
  // service: live, woken, and queued-after-launch deliveries all land
  // here as the same shape).
  const pushListeners = [];

  ipc.provide = function(endpoint, handler) {
    if (typeof handler !== 'function') return Promise.reject(new TypeError('handler must be a function'));
    if (ipcRequestHandlers.has(endpoint)) return Promise.reject(new TypeError('endpoint is already registered'));
    ipcRequestHandlers.set(endpoint, handler);
    return ipc('nova:ipc:register', { endpoint: endpoint }).then(function() {
      return function() {
        ipcRequestHandlers.delete(endpoint);
        return ipc('nova:ipc:unregister', { endpoint: endpoint });
      };
    }, function(error) {
      ipcRequestHandlers.delete(endpoint);
      throw error;
    });
  };
  ipc.call = function(targetAppId, endpoint, data) {
    return ipc('nova:ipc:invoke', { targetAppId: targetAppId, endpoint: endpoint, data: data });
  };
  ipc.broadcast = function(action, data) {
    return ipc('nova:ipc:broadcast', { action: action, data: data });
  };
  ipc.onBroadcast = function(action, callback) {
    if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
    let listeners = ipcBroadcastListeners.get(action);
    if (!listeners) {
      listeners = new Set();
      ipcBroadcastListeners.set(action, listeners);
    }
    listeners.add(callback);
    return ipc('nova:ipc:broadcast:subscribe', { action: action }).then(function() {
      return function() {
        listeners.delete(callback);
        if (listeners.size === 0) {
          ipcBroadcastListeners.delete(action);
          return ipc('nova:ipc:broadcast:unsubscribe', { action: action });
        }
      };
    }, function(error) {
      listeners.delete(callback);
      if (listeners.size === 0) ipcBroadcastListeners.delete(action);
      throw error;
    });
  };

  // Public API for apps that want to use the bridge directly.
  // NW.js has no working recognizer of its own (Chrome's needs Google's
  // service), so the standard names are backed by the OS one.
  const speechSessions = new Map();
  const SPEECH_ERROR_CODES = {
    PERMISSION_DENIED: 'not-allowed',
    LANGUAGE_UNSUPPORTED: 'language-not-supported',
    RESOURCE_LIMIT: 'audio-capture',
  };

  class NovaSpeechRecognition extends EventTarget {
    constructor() {
      super();
      this.lang = '';
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.onstart = this.onaudiostart = this.onspeechstart = null;
      this.onresult = this.onnomatch = this.onerror = null;
      this.onspeechend = this.onaudioend = this.onend = null;
      this._sessionId = null;
      this._results = [];
      this._heardSpeech = false;
    }

    start() {
      if (this._sessionId) throw new DOMException('Recognition has already started', 'InvalidStateError');
      const sessionId = generateId();
      this._sessionId = sessionId;
      this._results = [];
      this._heardSpeech = false;
      speechSessions.set(sessionId, this);
      ipc('nova:speech:start', {
        sessionId: sessionId,
        lang: this.lang,
        continuous: !!this.continuous,
        interimResults: !!this.interimResults,
      }).catch((error) => {
        this._receive({ kind: 'error', error: SPEECH_ERROR_CODES[error.code] || 'service-not-allowed' });
        this._receive({ kind: 'end' });
      });
    }

    stop() {
      this._stop(false);
    }

    abort() {
      this._stop(true);
    }

    _stop(discard) {
      if (!this._sessionId) return;
      ipc('nova:speech:stop', { sessionId: this._sessionId, discard: discard })
        .catch(function(error) { console.error('Speech recognition did not stop:', error); });
    }

    _emit(type, properties) {
      const event = new Event(type);
      for (const name in properties) {
        Object.defineProperty(event, name, { value: properties[name], enumerable: true });
      }
      this.dispatchEvent(event);
      const handler = this['on' + type];
      if (typeof handler !== 'function') return;
      try { handler.call(this, event); } catch (error) { console.error('Speech handler failed:', error); }
    }

    _receive(message) {
      if (message.kind === 'start') {
        this._emit('start');
        this._emit('audiostart');
      } else if (message.kind === 'result') {
        if (!this._heardSpeech) {
          this._heardSpeech = true;
          this._emit('speechstart');
        }
        // The engine reports no confidence, so final results claim 1.
        const result = [{ transcript: message.transcript, confidence: message.isFinal ? 1 : 0 }];
        result.isFinal = message.isFinal;
        result.item = function(index) { return this[index]; };
        this._results[message.index] = result;
        const results = this._results.slice();
        results.item = function(index) { return this[index]; };
        this._emit('result', { resultIndex: message.index, results: results });
      } else if (message.kind === 'error') {
        this._emit('error', { error: message.error, message: '' });
      } else if (message.kind === 'end') {
        speechSessions.delete(this._sessionId);
        this._sessionId = null;
        if (this._heardSpeech) this._emit('speechend');
        this._emit('audioend');
        this._emit('end');
      }
    }
  }

  window.SpeechRecognition = NovaSpeechRecognition;
  window.webkitSpeechRecognition = NovaSpeechRecognition;

  // Speech synthesis (text-to-speech). No permission needed: it only plays
  // sound. Chromium's own speechSynthesis depends on speech-dispatcher voices
  // and ends in "synthesis-failed" where there are none, so the standard names
  // are backed by the OS's eSpeak through nova:tts:*. If the host has no
  // engine, every call is handed to the native implementation unchanged.
  const nativeSynth = window.speechSynthesis || null;
  const NativeUtterance = window.SpeechSynthesisUtterance || null;
  const ttsUtterances = new Map();

  class NovaSpeechSynthesisUtterance extends EventTarget {
    constructor(text) {
      super();
      this.text = text === undefined ? '' : String(text);
      this.lang = '';
      this.voice = null;
      this.volume = 1;
      this.rate = 1;
      this.pitch = 1;
      this.onstart = this.onend = this.onerror = null;
      this.onpause = this.onresume = this.onmark = this.onboundary = null;
      this._id = null;
      this._startedAt = 0;
    }

    _emit(type, properties) {
      const event = new Event(type);
      const details = Object.assign({
        utterance: this,
        charIndex: 0,
        charLength: 0,
        elapsedTime: this._startedAt ? (Date.now() - this._startedAt) : 0,
        name: '',
      }, properties || {});
      for (const name in details) {
        Object.defineProperty(event, name, { value: details[name], enumerable: true });
      }
      this.dispatchEvent(event);
      const handler = this['on' + type];
      if (typeof handler !== 'function') return;
      try { handler.call(this, event); } catch (error) { console.error('Speech handler failed:', error); }
    }

    _receive(message) {
      if (message.kind === 'start') {
        this._startedAt = Date.now();
        this._emit('start');
      } else if (message.kind === 'pause' || message.kind === 'resume') {
        this._emit(message.kind);
      } else if (message.kind === 'end') {
        this._emit('end');
        this._done();
      } else if (message.kind === 'error') {
        this._emit('error', { error: message.error || 'synthesis-failed' });
        this._done();
      }
    }

    _done() {
      if (this._id) ttsUtterances.delete(this._id);
      this._id = null;
      if (window.speechSynthesis && window.speechSynthesis._settle) window.speechSynthesis._settle();
    }
  }

  class NovaSpeechSynthesis extends EventTarget {
    constructor() {
      super();
      this.onvoiceschanged = null;
      this._voices = [];
      this._mode = 'pending';
      this._paused = false;
      this._init = null;
    }

    get speaking() {
      return this._mode === 'native' && nativeSynth ? nativeSynth.speaking : ttsUtterances.size > 0;
    }
    get pending() {
      return this._mode === 'native' && nativeSynth ? nativeSynth.pending : ttsUtterances.size > 1;
    }
    get paused() {
      return this._mode === 'native' && nativeSynth ? nativeSynth.paused : this._paused;
    }

    _settle() {
      if (!ttsUtterances.size) this._paused = false;
    }

    _fireVoicesChanged() {
      const event = new Event('voiceschanged');
      this.dispatchEvent(event);
      if (typeof this.onvoiceschanged === 'function') {
        try { this.onvoiceschanged.call(this, event); } catch (error) { console.error('Speech handler failed:', error); }
      }
    }

    _ensureInit() {
      if (this._init) return this._init;
      this._init = ipc('nova:tts:voices', {}).then((res) => {
        if (res && res.available) {
          this._mode = 'host';
          this._voices = (res.voices || []).map((v, i, all) => Object.freeze({
            voiceURI: v.voiceURI,
            name: v.name,
            lang: v.lang,
            localService: true,
            default: v.voiceURI === (all.find(x => x.voiceURI === 'en-us') || all.find(x => x.voiceURI === 'en') || all[0]).voiceURI,
          }));
        } else {
          this._mode = 'native';
        }
      }, () => { this._mode = 'native'; }).then(() => {
        if (this._mode === 'native' && nativeSynth) {
          nativeSynth.addEventListener('voiceschanged', () => this._fireVoicesChanged());
        }
        this._fireVoicesChanged();
      });
      return this._init;
    }

    getVoices() {
      this._ensureInit();
      if (this._mode === 'native') return nativeSynth ? nativeSynth.getVoices() : [];
      return this._voices.slice();
    }

    speak(utterance) {
      if (!(utterance instanceof NovaSpeechSynthesisUtterance)) {
        throw new TypeError('speak() requires a SpeechSynthesisUtterance');
      }
      this._ensureInit().then(() => {
        if (this._mode === 'native') this._speakNative(utterance);
        else this._speakHost(utterance);
      });
    }

    _speakHost(utterance) {
      const id = generateId();
      utterance._id = id;
      ttsUtterances.set(id, utterance);
      ipc('nova:tts:speak', {
        utteranceId: id,
        text: utterance.text,
        lang: utterance.lang || (utterance.voice && utterance.voice.lang) || '',
        voice: utterance.voice ? utterance.voice.voiceURI : '',
        rate: utterance.rate,
        pitch: utterance.pitch,
        volume: utterance.volume,
      }).catch((error) => {
        utterance._receive({ kind: 'error', error: error && error.code === 'RESOURCE_LIMIT' ? 'audio-busy' : 'synthesis-failed' });
      });
    }

    _speakNative(utterance) {
      if (!nativeSynth || !NativeUtterance) {
        utterance._receive({ kind: 'error', error: 'synthesis-unavailable' });
        return;
      }
      const native = new NativeUtterance(utterance.text);
      native.lang = utterance.lang;
      native.rate = utterance.rate;
      native.pitch = utterance.pitch;
      native.volume = utterance.volume;
      if (utterance.voice) {
        const match = nativeSynth.getVoices().find(v => v.voiceURI === utterance.voice.voiceURI || v.name === utterance.voice.name);
        if (match) native.voice = match;
      }
      const relay = (kind) => (event) => utterance._receive(Object.assign({ kind: kind }, kind === 'error' ? { error: event.error } : {}));
      native.onstart = relay('start');
      native.onend = relay('end');
      native.onerror = relay('error');
      native.onpause = relay('pause');
      native.onresume = relay('resume');
      nativeSynth.speak(native);
    }

    cancel() {
      if (this._mode === 'native' && nativeSynth) { nativeSynth.cancel(); return; }
      if (!ttsUtterances.size) return;
      ipc('nova:tts:cancel', {}).catch(function(error) { console.error('Speech did not cancel:', error); });
    }

    pause() {
      if (this._mode === 'native' && nativeSynth) { nativeSynth.pause(); return; }
      this._paused = true;
      ipc('nova:tts:pause', { paused: true }).catch(function(error) { console.error('Speech did not pause:', error); });
    }

    resume() {
      if (this._mode === 'native' && nativeSynth) { nativeSynth.resume(); return; }
      this._paused = false;
      ipc('nova:tts:pause', { paused: false }).catch(function(error) { console.error('Speech did not resume:', error); });
    }
  }

  window.SpeechSynthesisUtterance = NovaSpeechSynthesisUtterance;
  try {
    Object.defineProperty(window, 'speechSynthesis', {
      value: new NovaSpeechSynthesis(), configurable: true, writable: true,
    });
  } catch (error) {
    console.error('Could not install speechSynthesis:', error);
  }

  window.nova = {
    ipc: ipc,
    files: {
      open: function(options) { return ipc('nova:files:open', options || {}); },
      save: function(options) { return ipc('nova:files:save', options || {}); },
    },
    share: function(data) { return ipc('nova:share', data || {}); },
    data: {
      /* Data portability over this app's OWN namespace. export/import move
         targeted subsets (data:export); backup/restore move the whole
         namespace (data:backup). Envelopes are checksummed and pinned to
         the calling appId — restore/import refuse another app's envelope. */
      export: function(options) { return ipc('nova:data:export', options || {}); },
      import: function(envelope) { return ipc('nova:data:import', { envelope: envelope }); },
      backup: function() { return ipc('nova:data:backup', {}); },
      restore: function(envelope, options) {
        return ipc('nova:data:restore', Object.assign({ envelope: envelope }, options || {}));
      },
    },
    appearance: {
      get: function() { return ipc('nova:appearance:get', {}); },
      set: function(appearance) { return ipc('nova:appearance:set', { appearance: appearance || {} }); },
      onChange: function(callback) {
        if (typeof callback !== 'function') return Promise.reject(new TypeError('callback must be a function'));
        if (appearanceListeners.includes(callback)) return Promise.reject(new TypeError('callback is already subscribed'));
        appearanceListeners.push(callback);
        if (!appearanceSubscriptionPromise) {
          appearanceSubscriptionPromise = ipc('nova:appearance:subscribe', {}).catch(error => {
            appearanceSubscriptionPromise = null;
            throw error;
          });
        }
        return appearanceSubscriptionPromise.then(function(result) {
          try { callback(result.appearance); }
          catch (error) { console.error('Appearance listener failed:', error); }
          return function() {
            const index = appearanceListeners.indexOf(callback);
            if (index >= 0) appearanceListeners.splice(index, 1);
            if (appearanceListeners.length === 0) {
              appearanceSubscriptionPromise = null;
              ipc('nova:appearance:unsubscribe', {}).catch(error => console.error(error));
            }
          };
        }, function(error) {
          const index = appearanceListeners.indexOf(callback);
          if (index >= 0) appearanceListeners.splice(index, 1);
          throw error;
        });
      },
    },
    // Top-level app-facing surfaces, documented in NOVAAPP.md as
    // window.nova.overlay.* and window.nova.contextMenu.*. They must stay
    // siblings of the appearance object — a misplaced brace used to nest
    // them inside it, so both were undefined for every app (overlay.show
    // and onEvent threw "Cannot read properties of undefined").
    contextMenu: {
      show: function(x, y, items) {
        return ipc('nova:context-menu:show', { x: x, y: y, items: items });
      },
      hide: function() {
        return ipc('nova:context-menu:hide', {});
      },
    },
    overlay: {
      show: function(options) {
        return ipc('nova:overlay:show', options || {});
      },
      hide: function() {
        return ipc('nova:overlay:hide', {});
      },
      onEvent: function(callback) {
        if (typeof callback !== 'function') throw new TypeError('callback must be a function');
        overlayListeners.push(callback);
        return function() {
          const index = overlayListeners.indexOf(callback);
          if (index >= 0) overlayListeners.splice(index, 1);
        };
      },
    },
    app: {
      getInfo: function() { return ipc('nova:ready', {}); },
      launch: function(appId, options) {
        return ipc('nova:app:launch', { appId: appId, options: options || {} });
      },
      getLaunchOptions: function() {
        try { return Promise.resolve(JSON.parse(JSON.stringify(window.__NOVA_APP_OPTIONS__ || {}))); }
        catch (error) { return Promise.reject(error); }
      },
      onLaunch: function(callback) {
        if (typeof callback !== 'function') throw new TypeError('callback must be a function');
        launchListeners.push(callback);
        const options = window.__NOVA_APP_OPTIONS__ || {};
        queueMicrotask(() => {
          if (launchListeners.includes(callback)) {
            try { callback({ options: JSON.parse(JSON.stringify(options)), reason: 'launch' }); }
            catch (error) { console.error('App launch listener failed:', error); }
          }
        });
        return function() {
          const index = launchListeners.indexOf(callback);
          if (index >= 0) launchListeners.splice(index, 1);
        };
      },
      onStateChange: function(callback) {
        if (typeof callback !== 'function') throw new TypeError('callback must be a function');
        const sendState = () => {
          try {
            callback({
              visible: document.visibilityState === 'visible',
              focused: typeof document.hasFocus === 'function' && document.hasFocus(),
            });
          } catch (error) {
            console.error('App state listener failed:', error);
          }
        };
        const listener = () => sendState();
        document.addEventListener('visibilitychange', listener);
        window.addEventListener('focus', listener);
        window.addEventListener('blur', listener);
        sendState();
        return function() {
          document.removeEventListener('visibilitychange', listener);
          window.removeEventListener('focus', listener);
          window.removeEventListener('blur', listener);
        };
      },
      // protocolIntent.v1 — custom URL protocols (manifest.handles.protocols).
      // A launch carrying a protocolIntent replays it to the first listener
      // (queued via microtask, exactly like onLaunch), and later opens of
      // one of the app's schemes arrive live as pushes. Returns an off function.
      onProtocol: function(callback) {
        if (typeof callback !== 'function') throw new TypeError('callback must be a function');
        protocolListeners.push(callback);
        const options = window.__NOVA_APP_OPTIONS__ || {};
        if (options.protocolIntent && options.protocolIntent.scheme) {
          queueMicrotask(() => {
            if (protocolLaunchDelivered || !protocolListeners.includes(callback)) return;
            protocolLaunchDelivered = true;
            try { callback({ scheme: options.protocolIntent.scheme, url: options.protocolIntent.url }); }
            catch (error) { console.error('App protocol listener failed:', error); }
          });
        }
        return function() {
          const index = protocolListeners.indexOf(callback);
          if (index >= 0) protocolListeners.splice(index, 1);
        };
      },
    },
    home: {
      openDefaultAppsSettings: function() {
        return ipc('nova:home:openDefaultAppsSettings', {});
      },
      apps: {
        list: function() {
          return ipc('nova:home:apps:list', {});
        },
        launch: function(appId) {
          return ipc('nova:home:apps:launch', { appId: appId });
        },
      },
    },
    wallpaper: {
      set: function(key, value) {
        return ipc('nova:wallpaper:set', { key: key, value: value });
      }
    },
    vpn: {
      registerProvider: function(config) {
        return ipc('nova:vpn:register', { config: config });
      },
      removeProvider: function() {
        return ipc('nova:vpn:remove', {});
      },
      getStatus: function() {
        return ipc('nova:vpn:status', {});
      },
    },
    requestPermission: function(permission, reason) {
      return ipc('nova:request-permission', { permission: permission, reason: reason });
    },
    openUrl: function(url) {
      return ipc('nova:open-url', { url: url });
    },
    openWith: function(fileId) {
      return ipc('nova:open-with', { fileId: fileId });
    },
    onEvent: function(eventName, callback) {
      if (!eventListeners[eventName]) eventListeners[eventName] = [];
      eventListeners[eventName].push(callback);
      // Subscribe ONCE per event name. The host holds a single
      // subscription per sandbox and pushes each occurrence to this
      // document, where the shim fans it out to every registered callback
      // (the eventListeners array above). Re-sending nova:events:subscribe
      // for each added listener made the host reject every call after the
      // first with ALREADY_SUBSCRIBED — the new listener never fired and
      // the returned promise rejected (an unhandled rejection in any app
      // that didn't .catch() it, since onEvent is addEventListener-shaped
      // and callers expect stacking listeners to work).
      if (eventListeners[eventName].length === 1) {
        return ipc('nova:events:subscribe', { event: eventName }).catch(function(error) {
          if (error && error.code === 'ALREADY_SUBSCRIBED') {
            // Another surface already holds this sandbox's subscription; the
            // pushes arrive all the same.
            return { success: true, subscribed: eventName };
          }
          // The host refused the subscription (allowlist miss,
          // PERMISSION_DENIED, bus unavailable): a listener left registered
          // here never fires and, worse, made the next onEvent for the same
          // name skip the host call — one refusal poisoned the event for
          // the rest of the session.
          const list = eventListeners[eventName] || [];
          const index = list.indexOf(callback);
          if (index >= 0) list.splice(index, 1);
          if (list.length === 0) delete eventListeners[eventName];
          throw error;
        });
      }
      return Promise.resolve({ success: true, subscribed: eventName });
    },
    // system:background scheduled-wake support. The host only ever spins
    // up a sandbox for a wake cycle if the app holds system:background —
    // there's no separate permission call needed here, unlike most of the
    // rest of this API, since the wake happening at all IS the permission
    // check having already passed (see AppScheduler.wake). The callback
    // gets a bounded window (see wakeInfo.deadlineMs, matching the same
    // clock the host is timing the wake against) to do its work before the
    // host tears this sandbox down regardless — this is a brief scheduled
    // wake, not a way to stay alive; apps wanting to persist need
    // system:background:live instead, which is a different, bigger grant.
    onBackgroundWake: function(callback) {
      backgroundWakeListeners.push(callback);
      replayPendingWakes(callback);
    },
    // Lets a wake handler tell the host it finished early, so the host
    // doesn't have to sit through the full deadline before tearing the
    // sandbox down. Optional — if never called, the host just waits out
    // the deadline and tears down anyway.
    backgroundWakeDone: function() {
      return ipc('nova:background:wake-done', {});
    },
    // Keep this session alive after window close (requires
    // system:background:live). Keep-alive is enabled by the grant by
    // default; pass false to opt out for this session.
    stayAliveInBackground: function(enabled) {
      return ipc('nova:background:stay-alive', { enabled: enabled !== false });
    },
    // Convenience wrapper around nova:net:websocket + ws:send/ws:close so
    // apps don't have to hand-roll requestId bookkeeping. Returns a promise
    // that resolves once the socket is open (mirrors host's onopen-only
    // response — see NOTE below) with a small handle object.
    //
    // NOTE: the host only ever resolves this ipc() call from the socket's
    // onopen handler. If the connection never opens (bad host, connection
    // refused, TLS failure before handshake), there is no host-side
    // reject path — the call will sit until the shim's own IPC timeout
    // fires and rejects with a generic "IPC request timed out" error
    // rather than a specific connection-failure reason. Callers should
    // treat that timeout as a real (if under-specific) connection failure,
    // not assume something is hung on the guest side.
    websocket: function(url, protocols) {
      return ipc('nova:net:websocket', { url: url, protocols: protocols }).then(function(res) {
        const wsId = res.wsId || (res.result && res.result.wsId);
        if (!wsId) throw new Error('nova:net:websocket resolved without a wsId');
        wsEventListeners[wsId] = { message: [], error: [], close: [] };
        return {
          wsId: wsId,
          readyState: res.readyState,
          onMessage: function(cb) { wsEventListeners[wsId].message.push(cb); },
          onError: function(cb) { wsEventListeners[wsId].error.push(cb); },
          onClose: function(cb) { wsEventListeners[wsId].close.push(cb); },
          send: function(data) { return ipc('nova:net:ws:send', { wsId: wsId, data: data }); },
          close: function(code, reason) { return ipc('nova:net:ws:close', { wsId: wsId, code: code, reason: reason }); },
        };
      });
    },
    // Camera/microphone can't be proxied through the IPC bridge like
    // geolocation coordinates — a MediaStream isn't serializable, and
    // nova:device:camera/microphone only check AppPermissionManager, they
    // don't (and can't) hand back a stream. So this wrapper does the
    // app-level check first, and only calls the real getUserMedia() here
    // in the guest's own document if that check passes. The browser-level
    // decision still happens separately, via this document's own
    // permissionrequest gate (see setupPermissionRequestGate's 'media'
    // branch in app-sandbox.js) when getUserMedia() itself is called.
    getUserMedia: function(constraints) {
      constraints = constraints || {};
      const needsCamera = !!constraints.video;
      const needsMic = !!constraints.audio;
      const checks = [];
      if (needsCamera) checks.push(ipc('nova:device:camera', {}));
      if (needsMic) checks.push(ipc('nova:device:microphone', {}));
      if (checks.length === 0) {
        return Promise.reject(new TypeError('getUserMedia requires at least one of video/audio in constraints'));
      }
      return Promise.all(checks).then(function() {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          return Promise.reject(new TypeError('getUserMedia not available in this environment'));
        }
        return navigator.mediaDevices.getUserMedia(constraints);
      });
      // Any PERMISSION_DENIED from the ipc() calls above rejects here
      // naturally (ipc() rejects on error responses), so callers see the
      // same app-level denial they'd get from any other nova:* call,
      // before ever reaching the browser's own permission prompt.
    },
    // Calendar/contacts read/write the SAME shared data the host
    // Calendar/Contacts apps use (not a per-app isolated store) — see the
    // handleCalendar*/handleContacts* comments in app-sandbox.js for why.
    calendar: {
      list: function() { return ipc('nova:calendar:read', {}); },
      save: function(event) { return ipc('nova:calendar:write', { event: event }); },
      remove: function(id) { return ipc('nova:calendar:delete', { id: id }); }
    },
    contacts: {
      list: function() { return ipc('nova:contacts:read', {}); },
      save: function(contact) { return ipc('nova:contacts:write', { contact: contact }); },
      remove: function(id) { return ipc('nova:contacts:delete', { id: id }); }
    },
    // list/uninstall are plain reads/writes on the app registry.
    // install fails closed on anything a human would normally need to
    // click through (untrusted signer, tampered contents, already
    // installed) — see the handleAppInstall comment in app-sandbox.js.
    apps: {
      list: function() { return ipc('nova:app:list', {}); },
      launch: function(appId, options) { return ipc('nova:app:launch', { appId: appId, options: options || {} }); },
      install: function(pkg) { return ipc('nova:app:install', { package: pkg }); },
      uninstall: function(appId) { return ipc('nova:app:uninstall', { appId: appId }); },
      requestDefault: function(category) { return ipc('nova:app:requestDefault', { category: category }); },
      // Sends the user to Settings -> Default Apps. category is an
      // optional hint (e.g. 'browser', 'texteditor') telling nook which
      // row to highlight. It requires system:apps; requestDefault instead
      // presents a confirmation to make this app the default.
      openDefaultAppsSettings: function(category) { return ipc('nova:app:openDefaultAppsSettings', { category: category || null }); }
    },
    // admin:* — requires both the per-app permission grant AND the
    // machine's local admin flag to be on (set in Settings). Granting an
    // app one of these permissions doesn't put the machine in admin mode
    // by itself.
    admin: {
      auditQuery: function(filters) { return ipc('nova:admin:audit', filters || {}); },
      systemGet: function() { return ipc('nova:admin:system', { action: 'get' }); },
      systemSet: function(settings) { return ipc('nova:admin:system', { action: 'set', settings: settings }); },
      usersList: function() { return ipc('nova:admin:users', { action: 'list' }); },
      usersRevoke: function(sessionId) { return ipc('nova:admin:users', { action: 'revoke', sessionId: sessionId }); },
      appsList: function() { return ipc('nova:admin:apps', {}); }
    },
    // mail:* reuses whatever account is connected in the host shell's
    // Email app (session-scoped) — there's no separate per-app mail
    // identity. Fails with UNAVAILABLE if nothing is connected.
    mail: {
      connect: function(account) { return ipc('nova:mail:session', { action: 'connect', account: account || {} }); },
      disconnect: function() { return ipc('nova:mail:session', { action: 'disconnect' }); },
      restore: function() { return ipc('nova:mail:session', { action: 'restore' }); },
      account: function() { return ipc('nova:mail:read', { action: 'account' }); },
      folders: function() { return ipc('nova:mail:read', { action: 'folders' }); },
      messages: function(opts) { return ipc('nova:mail:read', Object.assign({ action: 'messages' }, opts || {})); },
      message: function(uid, folder) { return ipc('nova:mail:read', { action: 'message', uid: uid, folder: folder }); },
      search: function(query, folder) { return ipc('nova:mail:read', { action: 'search', query: query, folder: folder }); },
      preview: function(html) { return ipc('nova:mail:write', { action: 'preview', html: html }); },
      markRead: function(uids, folder) { return ipc('nova:mail:write', { action: 'batch', op: 'read', uids: uids, folder: folder }); },
      move: function(uids, dest, folder) { return ipc('nova:mail:write', { action: 'batch', op: 'move', uids: uids, dest: dest, folder: folder }); },
      send: function(msg) { return ipc('nova:mail:send', msg || {}); }, // msg: { to, cc, bcc, subject, text, html, smtpHost, smtpPort }
      remove: function(uids, folder) { return ipc('nova:mail:delete', { uids: uids, folder: folder }); },
      openLink: function(url) { return ipc('nova:email:open-link', { url: url }); }
    }
  };

  // Native pointer-lock state sync: wm.setPointerLock drives the browser's
  // own pointer lock inside this guest via an injected isolated-world
  // script. When the lock exits natively (Escape, browser focus policy), that
  // script dispatches the 'novaos:pointer-lock-lost' DOM event so the host
  // can clear its window lock state — otherwise the OS would still report
  // locked while the browser already released the cursor.
  document.addEventListener('novaos:pointer-lock-lost', function() {
    try { void ipc('nova:window:setPointerLock', { locked: false }); } catch (e) { /* never throw from a DOM listener */ }
  });

  // Add a v2 facade without replacing or mutating the established v1 object.
  // Both API surfaces use the same secure IPC bridge and host-side services.
  ${buildNovaOSFacadeSource(budgets.httpBodyBytes)}

  // Self-triggered handshake — every app gets this automatically on load,
  // rather than needing to remember to call it. Runs the same
  // ready-handshake side effects (permissions surfaced on window,
  // calendar re-render) via the __novaInbox poller above once the
  // response arrives.
  ipc('nova:ready', {}).catch(function(e) {
    console.error('nova:ready handshake failed:', e);
  });

  // This guest page was loaded from window.location.origin + baseUrl + '/' +
  // app.entry (see loadAppContent below), where baseUrl is
  // '/api/apps/serve/<sandboxId>'. That means window.location.pathname
  // already starts with this sandbox's own serve prefix — capture it once,
  // here, before anything can reassign window.location, so novaFetchImpl
  // can recognize "this app fetching one of its own bundled files" (e.g.
  // Emscripten's glue code fetching its sibling module.wasm) as distinct
  // from a genuine outbound network request, without needing any IPC
  // round-trip or host-side lookup to tell the two apart.
  const ownSandboxPrefixMatch = /^(\\/api\\/apps\\/serve\\/[^/]+\\/)/.exec(window.location.pathname);
  const ownSandboxPrefix = ownSandboxPrefixMatch ? ownSandboxPrefixMatch[1] : null;
  // The origin of the page's URL, from the URL itself. With an opaque origin
  // (CSP sandbox) window.location.origin is the string "null" while the
  // page's files are still served from the URL's origin, so the self-fetch
  // check below must compare against this value.
  const ownDocumentOrigin = (() => { try { return new URL(window.location.href).origin; } catch { return null; } })();

  // Override fetch — route through the IPC bridge.
  const novaFetchImpl = function(input, init) {
    init = init || {};
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);

    // Self-fetch exemption: a request the app is making for one of its own
    // registered files (e.g. Emscripten's glue code loading module.wasm via
    // plain fetch()) is not a network request — it's the same category of
    // same-origin asset load a <script src> or <img src> tag already makes
    // without any permission check. Without this, every app bundling
    // Emscripten/WASM output fails silently: the fetch gets routed through
    // nova:net:fetch, which requires a net:* permission grant for what is
    // actually just reading a file already inside this sandbox's own
    // package. Route those straight to the real fetch instead.
    if (ownSandboxPrefix) {
      let resolvedForSelfCheck;
      // window.location.href (full current URL, including path), not
      // window.location.origin (bare scheme+host) -- resolving a relative
      // URL like 'module.wasm' against just the origin drops the page's own
      // directory and produces '/module.wasm' at the server root instead of
      // '<ownSandboxPrefix>module.wasm', which silently failed this check
      // for every relative fetch (exactly the case Emscripten's glue makes).
      try { resolvedForSelfCheck = new URL(url, window.location.href); } catch { resolvedForSelfCheck = null; }
      if (
        resolvedForSelfCheck &&
        resolvedForSelfCheck.origin === ownDocumentOrigin &&
        resolvedForSelfCheck.pathname.indexOf(ownSandboxPrefix) === 0
      ) {
        return nativeFetchForDownloads(input, init);
      }
    }

    const method = (init.method || (input && input.method) || 'GET').toUpperCase();
    const headers = init.headers || (input && input.headers) || {};
    const headerObj = {};
    if (typeof Headers !== 'undefined' && headers instanceof Headers) {
      headers.forEach(function(v, k) { headerObj[k] = v; });
    } else if (Array.isArray(headers)) {
      headers.forEach(function(pair) { headerObj[pair[0]] = pair[1]; });
    } else if (headers && typeof headers === 'object') {
      for (const k in headers) if (Object.prototype.hasOwnProperty.call(headers, k)) headerObj[k] = headers[k];
    }
    const body = init.body != null ? init.body : null;
    let bodyStr = null;
    if (typeof body === 'string') bodyStr = body;
    else if (body instanceof ArrayBuffer) bodyStr = new TextDecoder().decode(body);
    else if (body instanceof Uint8Array) bodyStr = new TextDecoder().decode(body);
    else if (body == null) bodyStr = null;
    else bodyStr = String(body);

    const bodyEncoding = init.bodyEncoding === 'base64' ? 'base64' : 'utf8';
    return ipc('nova:net:fetch', { url: url, method: method, headers: headerObj, body: bodyStr, bodyEncoding: bodyEncoding })
      .then(function(res) {
        if (!res || !res.success) throw new TypeError('Fetch failed');
        const responseInit = { status: res.status, statusText: res.statusText, headers: new Headers(res.headers || {}) };
        let responseBody = res.body || '';
        if (res.bodyEncoding === 'base64') {
          const binary = atob(responseBody);
          responseBody = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) responseBody[i] = binary.charCodeAt(i);
        }
        return new Response(responseBody, responseInit);
      });
  };

  // fetch/XMLHttpRequest/WebSocket are locked down with defineProperty
  // (writable: false, configurable: false) after both are defined below,
  // rather than plain 'window.fetch = ...' assignment. A plain assignment
  // is trivially reversible with 'delete window.fetch', since fetch isn't
  // a native own-property of window (it lives on Window.prototype) — the
  // delete just unshadows the real implementation underneath. Locking
  // these down doesn't change behavior for any app going through the
  // override normally; it only stops an app from un-shadowing the native
  // fetch/XHR/WebSocket to bypass nova:net:* permission checks entirely.

  // XMLHttpRequest-compatible bridge for common async requests. Callbacks set
  // through onload/onerror/onreadystatechange and addEventListener share the
  // same dispatch path. Binary/FormData bodies are encoded explicitly because
  // IPC payloads are JSON and cannot carry raw ArrayBuffers or Blobs.
  function NovaXHR() {
    const xhr = this;
    let method = 'GET', url = '', headers = {}, sent = false;
    let state = 0, aborted = false, timedOut = false, timer = null;
    let status = 0, statusText = '', responseText = '', responseBytes = null;
    let responseHeaders = {}, responseHeadersText = '';
    const listeners = Object.create(null);
    ['readystatechange', 'loadstart', 'load', 'error', 'timeout', 'abort', 'loadend', 'progress'].forEach(function(type) {
      listeners[type] = [];
    });

    function fire(type, event) {
      const ev = event || { type: type, target: xhr, currentTarget: xhr, lengthComputable: false, loaded: 0, total: 0 };
      const propertyHandler = xhr['on' + type];
      if (typeof propertyHandler === 'function') {
        try { propertyHandler.call(xhr, ev); } catch (e) { setTimeout(function() { throw e; }, 0); }
      }
      (listeners[type] || []).slice().forEach(function(handler) {
        try { handler.call(xhr, ev); } catch (e) { setTimeout(function() { throw e; }, 0); }
      });
    }

    function changeState(next) {
      state = next;
      fire('readystatechange');
    }

    function finishTimer() {
      if (timer !== null) { clearTimeout(timer); timer = null; }
    }

    function bytesToBase64(bytes) {
      // Keep browser-to-host IPC and the matching server proxy within one
      // bounded binary-request size. Fail explicitly rather than truncating.
      if (bytes.length > __NOVA_MAX_BODY_BYTES__) throw new RangeError('XHR request body exceeds the ' + Math.round(__NOVA_MAX_BODY_BYTES__ / (1024 * 1024)) + ' MiB limit');
      let binary = '';
      // Chunking avoids argument-count and call-stack limits for large bodies.
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        const chunk = bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length));
        for (let i = 0; i < chunk.length; i++) binary += String.fromCharCode(chunk[i]);
      }
      return btoa(binary);
    }

    function safeHeaderValue(value) {
      return String(value).replace(/[\\r\\n]/g, '');
    }

    function setHeaderIfMissing(name, value) {
      const lower = name.toLowerCase();
      if (!Object.keys(headers).some(function(key) { return key.toLowerCase() === lower; })) headers[name] = value;
    }

    async function normalizeBody(value) {
      if (value == null) return { body: null, bodyEncoding: 'utf8' };
      if (typeof value === 'string') return { body: value, bodyEncoding: 'utf8' };
      if (typeof URLSearchParams !== 'undefined' && value instanceof URLSearchParams) {
        setHeaderIfMissing('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8');
        return { body: value.toString(), bodyEncoding: 'utf8' };
      }
      if (typeof FormData !== 'undefined' && value instanceof FormData) {
        const boundary = '----NovaXHR' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        const parts = [];
        for (const [rawName, entryValue] of value.entries()) {
          const name = safeHeaderValue(rawName).replace(/"/g, '%22');
          if (typeof Blob !== 'undefined' && entryValue instanceof Blob) {
            const filename = safeHeaderValue(entryValue.name || 'blob').replace(/"/g, '%22');
            parts.push('--' + boundary + '\\r\\nContent-Disposition: form-data; name="' + name + '"; filename="' + filename + '"\\r\\n');
            parts.push('Content-Type: ' + (entryValue.type || 'application/octet-stream') + '\\r\\n\\r\\n');
            parts.push(entryValue);
            parts.push('\\r\\n');
          } else {
            parts.push('--' + boundary + '\\r\\nContent-Disposition: form-data; name="' + name + '"\\r\\n\\r\\n' + String(entryValue) + '\\r\\n');
          }
        }
        parts.push('--' + boundary + '--\\r\\n');
        const multipart = new Blob(parts, { type: 'multipart/form-data; boundary=' + boundary });
        if (multipart.size > __NOVA_MAX_BODY_BYTES__) throw new RangeError('XHR request body exceeds the ' + Math.round(__NOVA_MAX_BODY_BYTES__ / (1024 * 1024)) + ' MiB limit');
        const multipartBytes = new Uint8Array(await multipart.arrayBuffer());
        setHeaderIfMissing('Content-Type', 'multipart/form-data; boundary=' + boundary);
        return { body: bytesToBase64(multipartBytes), bodyEncoding: 'base64' };
      }
      if (typeof Blob !== 'undefined' && value instanceof Blob) {
        if (value.size > __NOVA_MAX_BODY_BYTES__) throw new RangeError('XHR request body exceeds the ' + Math.round(__NOVA_MAX_BODY_BYTES__ / (1024 * 1024)) + ' MiB limit');
        if (value.type) setHeaderIfMissing('Content-Type', value.type);
        return { body: bytesToBase64(new Uint8Array(await value.arrayBuffer())), bodyEncoding: 'base64' };
      }
      if (value instanceof ArrayBuffer) {
        return { body: bytesToBase64(new Uint8Array(value)), bodyEncoding: 'base64' };
      }
      if (ArrayBuffer.isView(value)) {
        return { body: bytesToBase64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)), bodyEncoding: 'base64' };
      }
      throw new TypeError('Unsupported XMLHttpRequest body type');
    }

    Object.defineProperty(this, 'readyState', { get: function() { return state; }, configurable: true });
    Object.defineProperty(this, 'status', { get: function() { return status; }, configurable: true });
    Object.defineProperty(this, 'statusText', { get: function() { return statusText; }, configurable: true });
    Object.defineProperty(this, 'responseText', {
      get: function() {
        if (xhr.responseType !== '' && xhr.responseType !== 'text') throw new Error('responseText is unavailable when responseType is not text');
        return responseText;
      }, configurable: true
    });
    Object.defineProperty(this, 'response', {
      get: function() {
        if (state < 3) return null;
        if (xhr.responseType === 'json') {
          if (!responseText) return null;
          try { return JSON.parse(responseText); } catch { return null; }
        }
        if (xhr.responseType === 'arraybuffer') return responseBytes ? responseBytes.slice(0) : new ArrayBuffer(0);
        if (xhr.responseType === 'blob') return new Blob([responseBytes || new ArrayBuffer(0)], { type: responseHeaders['content-type'] || '' });
        return responseText;
      }, configurable: true
    });
    Object.defineProperty(this, 'responseURL', { get: function() { return url; }, configurable: true });
    Object.defineProperty(this, 'responseXML', { get: function() { return null; }, configurable: true });
    this.responseType = '';
    this.timeout = 0;
    this.withCredentials = false;
    this.upload = { addEventListener: function() {}, removeEventListener: function() {} };

    this.open = function(m, u, async) {
      if (async === false) throw new Error('Synchronous XMLHttpRequest is not supported by the Nova bridge');
      method = (m || 'GET').toUpperCase();
      if (!ALLOWED_XHR_METHODS.has(method)) throw new TypeError('Unsupported XMLHttpRequest method');
      url = String(u || '');
      headers = {};
      status = 0;
      statusText = '';
      responseText = '';
      responseBytes = null;
      responseHeaders = {};
      responseHeadersText = '';
      aborted = false;
      timedOut = false;
      sent = false;
      finishTimer();
      changeState(1);
    };

    this.setRequestHeader = function(name, value) {
      if (state !== 1 || sent) throw new Error('XMLHttpRequest is not in the OPENED state');
      const key = String(name);
      const existing = Object.keys(headers).find(function(item) { return item.toLowerCase() === key.toLowerCase(); });
      if (existing) headers[existing] += ', ' + safeHeaderValue(value);
      else headers[key] = safeHeaderValue(value);
    };

    this.getAllResponseHeaders = function() { return state < 2 ? '' : responseHeadersText; };
    this.getResponseHeader = function(name) {
      if (state < 2 || !name) return null;
      return responseHeaders[String(name).toLowerCase()] || null;
    };
    this.overrideMimeType = function(mime) { xhr._overrideMimeType = String(mime || ''); };
    this.addEventListener = function(type, handler) {
      if (typeof handler === 'function' && listeners[type]) listeners[type].push(handler);
    };
    this.removeEventListener = function(type, handler) {
      if (listeners[type]) listeners[type] = listeners[type].filter(function(h) { return h !== handler; });
    };
    this.dispatchEvent = function(event) {
      if (!event || typeof event.type !== 'string') return true;
      fire(event.type, event);
      return !event.defaultPrevented;
    };

    this.abort = function() {
      if (state === 0 || state === 4) { aborted = true; finishTimer(); return; }
      aborted = true;
      finishTimer();
      changeState(0);
      fire('abort');
      fire('loadend');
    };

    this.send = function(value) {
      if (state !== 1 || sent) throw new Error('XMLHttpRequest must be opened before send and sent only once');
      sent = true;
      aborted = false;
      timedOut = false;
      fire('loadstart');
      if (Number(xhr.timeout) > 0) {
        timer = setTimeout(function() {
          if (state === 4 || aborted) return;
          timedOut = true;
          aborted = true;
          state = 4;
          fire('readystatechange');
          fire('timeout');
          fire('loadend');
        }, Number(xhr.timeout));
      }
      (async function() {
        try {
          const encodedBody = (method === 'GET' || method === 'HEAD')
            ? { body: null, bodyEncoding: 'utf8' }
            : await normalizeBody(value);
          if (aborted) return;
          const res = await novaFetchImpl(url, {
            method: method,
            headers: headers,
            body: encodedBody.body,
            bodyEncoding: encodedBody.bodyEncoding,
          });
          if (aborted) return;
          status = res.status;
          statusText = res.statusText;
          responseHeaders = {};
          const headerLines = [];
          res.headers.forEach(function(v, k) {
            const lower = k.toLowerCase();
            responseHeaders[lower] = v;
            headerLines.push(k + ': ' + v);
          });
          responseHeadersText = headerLines.join('\\r\\n');
          if (responseHeadersText) responseHeadersText += '\\r\\n';
          changeState(2);
          const data = await res.arrayBuffer();
          if (aborted) return;
          responseBytes = data;
          try { responseText = new TextDecoder().decode(data); } catch { responseText = ''; }
          changeState(3);
          changeState(4);
          finishTimer();
          fire('load');
          fire('loadend');
        } catch (err) {
          if (aborted || timedOut) return;
          finishTimer();
          status = 0;
          statusText = '';
          responseText = '';
          responseBytes = null;
          changeState(4);
          fire('error', { type: 'error', target: xhr, currentTarget: xhr, error: err });
          fire('loadend');
        }
      })();
    };
  }
  const ALLOWED_XHR_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
  // Override WebSocket — route through the IPC bridge instead of letting
  // the guest open a raw socket unmediated. This closes the gap where
  // 'new WebSocket(...)' bypassed nova:net:websocket's permission check
  // entirely: the fetch/XHR overrides below only ever covered fetch()/XHR,
  // never the native WebSocket constructor, so an app with zero granted
  // permissions could still open a live socket to any host RELAXED_CSP_META's
  // connect-src allows. Reuses the same wsId/wsEventListeners plumbing the
  // nova.websocket() convenience wrapper already uses (see setupAPIBridge),
  // so host-side event delivery (nova:net:ws:message/error/close) needs no
  // changes — this just gives the *native* constructor the same routing the
  // wrapper already had.
  function NovaWebSocket(url, protocols) {
    const self = this;
    let wsId = null;
    let readyState = 0; // CONNECTING
    const listeners = { open: [], message: [], error: [], close: [] };
    const bufferedBeforeOpen = []; // sends attempted before the IPC round-trip resolves

    Object.defineProperty(this, 'readyState', { get: function() { return readyState; }, configurable: true });
    Object.defineProperty(this, 'url', { value: typeof url === 'string' ? url : String(url), configurable: true });

    this.addEventListener = function(type, handler) { if (listeners[type]) listeners[type].push(handler); };
    this.removeEventListener = function(type, handler) {
      if (listeners[type]) listeners[type] = listeners[type].filter(function(h) { return h !== handler; });
    };
    // onopen/onmessage/onerror/onclose property-style handlers, mirrored
    // into the same listener arrays as addEventListener for consistency.
    ['open', 'message', 'error', 'close'].forEach(function(evt) {
      let handler = null;
      Object.defineProperty(self, 'on' + evt, {
        get: function() { return handler; },
        set: function(fn) {
          if (handler) listeners[evt] = listeners[evt].filter(function(h) { return h !== handler; });
          handler = fn;
          if (typeof fn === 'function') listeners[evt].push(fn);
        },
        configurable: true
      });
    });

    this.send = function(data) {
      if (readyState !== 1) { bufferedBeforeOpen.push(data); return; }
      ipc('nova:net:ws:send', { wsId: wsId, data: data }).catch(function() { /* best-effort, matches native fire-and-forget semantics */ });
    };
    this.close = function(code, reason) {
      if (readyState === 2 || readyState === 3) return;
      readyState = 2; // CLOSING
      ipc('nova:net:ws:close', { wsId: wsId, code: code, reason: reason }).catch(function() { /* best-effort */ });
    };

    ipc('nova:net:websocket', { url: this.url, protocols: protocols })
      .then(function(res) {
        wsId = res.wsId || (res.result && res.result.wsId);
        if (!wsId) throw new Error('nova:net:websocket resolved without a wsId');
        readyState = 1; // OPEN
        wsEventListeners[wsId] = {
          // Native MessageEvent shape: event.data is the frame itself (a
          // string, or a Blob for binary frames), never the host push
          // envelope {wsId,data} that the handle-style APIs hand out.
          message: [function(info) { listeners.message.forEach(function(h) { h.call(self, { data: info && info.data }); }); }],
          error: [function() { listeners.error.forEach(function(h) { h.call(self, {}); }); }],
          close: [function(info) {
            readyState = 3; // CLOSED
            // Native CloseEvent: code/reason plus wasClean (from the push clean flag).
            listeners.close.forEach(function(h) { h.call(self, {
              code: info && info.code, reason: info && info.reason, wasClean: !!(info && info.clean),
            }); });
            delete wsEventListeners[wsId];
          }]
        };
        bufferedBeforeOpen.splice(0).forEach(function(data) { self.send(data); });
        listeners.open.forEach(function(h) { h.call(self, {}); });
      })
      .catch(function() {
        readyState = 3; // CLOSED — connection never opened; host has no reject
        // path for this (see nova.websocket()'s NOTE above), so this only
        // fires once the shim's own IPC timeout elapses.
        listeners.error.forEach(function(h) { h.call(self, {}); });
        listeners.close.forEach(function(h) { h.call(self, {}); });
      });
  }
  NovaWebSocket.CONNECTING = 0;
  NovaWebSocket.OPEN = 1;
  NovaWebSocket.CLOSING = 2;
  NovaWebSocket.CLOSED = 3;

  // Lock down fetch/XHR/WebSocket so 'delete window.fetch' etc. can't
  // unshadow the native implementations underneath (fix #2). Plain
  // assignment (the old 'window.fetch = ...' / 'window.XMLHttpRequest = ...'
  // pattern) left these reversible with one line from guest code.
  [
    ['fetch', novaFetchImpl],
    ['XMLHttpRequest', NovaXHR],
    ['WebSocket', NovaWebSocket]
  ].forEach(function(pair) {
    Object.defineProperty(window, pair[0], { value: pair[1], writable: false, configurable: false });
  });

  // Fire-and-forget send: same port bridge as ipc(), but with no
  // pendingRequests entry since nothing here waits on a reply.
  function ipcFireAndForget(type, payload) {
    try {
      const id = generateId();
      sendOverPort({ kind: 'request', type: type, payload: payload, requestId: id });
    } catch { /* best-effort */ }
  }

  // Audit eval calls. This wrapper is now effectively dead code for direct
  // eval() — the CSP no longer includes 'unsafe-eval', so the browser
  // itself throws a CSP violation before this function body ever runs.
  // Left in place (harmless) in case CSP is ever relaxed again; if you're
  // reading this because eval() calls aren't being logged, check whether
  // 'unsafe-eval' is back in RELAXED_CSP_META first.
  // NOTE: this only ever wrapped window.eval — new Function(...) is a
  // separate code-execution path that was never audited here, and is now
  // blocked by the same CSP change rather than logged.
  const originalEval = window.eval;
  window.eval = function(code) {
    const preview = String(code).slice(0, 200);
    ipcFireAndForget('nova:audit:eval', { preview: preview });
    // Wrapping eval in a function makes this indirect eval regardless of
    // how it's called — direct eval's special-case only applies to a
    // bare eval(...) call, not to a function wrapper. Indirect eval
    // runs in global scope, which is what we want here since the audit
    // hook shouldn't capture the calling function's local scope.
    return (0, originalEval)(code);
  };

  // Override sendBeacon — fire-and-forget POST through the IPC bridge.
  // Returns true synchronously to match the native API contract; the actual
  // permission check happens host-side and the result is dropped.
  if (navigator.sendBeacon) {
    navigator.sendBeacon = function(url, data) {
      try {
        const body = typeof data === 'string' ? data : (data && data.toString ? data.toString() : '');
        ipcFireAndForget('nova:net:fetch', { url: url, method: 'POST', headers: {}, body: body });
        return true;
      } catch {
        return false;
      }
    };
  }

  // Autofill bridge (host-drawn popup; no permission needed on this side)
  //
  // When the user focuses a field that an autofill provider could fill, the
  // OS draws its own suggestion popup over this page. This side only reports
  // which field has focus (its kind, name and on-screen rectangle) and, when
  // the user picks a suggestion, writes THAT value into THAT field. The
  // suggestions themselves never enter this page: they travel provider →
  // host → popup, and only the one value the user picked comes back here.
  // Keyboard traffic while the popup is open is forwarded so the OS can
  // move its highlight; the keystrokes themselves are not interpreted here.
  //
  // Set by installAutofillBridge below; handleInboxMessage consults it
  // first so a fill or state push is applied before any other dispatch.
  let novaAutofillApplyPush = null;
  (function installAutofillBridge() {
    if (typeof document === 'undefined' || !document.addEventListener) return;
    const PASSWORD_HINT = /(^|\\s)(current-password|new-password)(\\s|$)/i;
    const CARD_HINT = /(^|\\s)cc-[a-z-]+/i;
    const ADDRESS_HINT = /(^|\\s)(username|email|name|given-name|family-name|street-address|address-line\\d|address-level\\d|postal-code|country|country-name|tel|tel-national|organization)(\\s|$)/i;
    const TEXT_TYPES = new Set(['text', 'email', 'password', 'tel', 'search', 'url', 'number']);
    let active = null;      // { focusId, element, kind, name, focusedAt, focusLeft }
    let popupOpen = false;  // options are showing: arrows/Enter/Escape are forwarded
    // The OS popup is on screen for the active field at all (loading or
    // showing options). Clicking it moves keyboard focus out of this page,
    // which must not be mistaken for the user leaving the field.
    let hostPopup = false;

    function kindOf(element) {
      const type = (element.getAttribute('type') || 'text').toLowerCase();
      const hint = element.getAttribute('autocomplete') || '';
      if (type === 'password' || PASSWORD_HINT.test(hint)) return 'password';
      if (/webauthn/i.test(hint)) return 'passkey';
      if (CARD_HINT.test(hint)) return 'card';
      // The other half of a login: a named username/login/email field in a
      // form that also has a password box. Anything else in that form (a
      // search box, a checkbox caption) is not something to fill.
      const form = element.form;
      const name = String(element.getAttribute('name') || element.getAttribute('id') || '').toLowerCase();
      const loginName = /(^|\\s)(username|email)(\\s|$)/i.test(hint) || /^(user(name)?|login|logon|email|e-mail|account|acct)$/i.test(name);
      if (form && loginName && form.querySelector && form.querySelector('input[type="password"]')) return 'password';
      if (type === 'email' || type === 'tel' || ADDRESS_HINT.test(hint)) return 'address';
      return null;
    }

    function describe(element) {
      const rect = element.getBoundingClientRect();
      return {
        focusId: generateId(),
        kind: kindOf(element),
        name: String(element.getAttribute('name') || element.getAttribute('id') || element.getAttribute('autocomplete') || '').slice(0, 100),
        type: String(element.getAttribute('type') || 'text').toLowerCase().slice(0, 32),
        autocomplete: String(element.getAttribute('autocomplete') || '').slice(0, 100),
        rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    }

    function release() {
      active = null;
      popupOpen = false;
      hostPopup = false;
    }

    document.addEventListener('focusin', (event) => {
      const element = event.target;
      if (!element || element === active?.element) {
        if (active) active.focusLeft = false;
        return;
      }
      if (typeof element.getAttribute !== 'function') return release();
      const tag = element.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') return release();
      if (element.disabled || element.readOnly) return release();
      if (!TEXT_TYPES.has((element.getAttribute('type') || 'text').toLowerCase())) return release();
      const info = describe(element);
      if (!info.kind) return release();
      active = { element, focusId: info.focusId, kind: info.kind, name: info.name, focusedAt: Date.now(), focusLeft: false };
      ipcFireAndForget('nova:autofill:focus', info);
    }, true);

    document.addEventListener('focusout', (event) => {
      if (!active || event.target !== active.element) return;
      // Focus left this page for the OS popup (the user is picking a
      // suggestion): the field stays the one to fill, and the fill that
      // follows the click must still land in it.
      if (hostPopup) {
        active.focusLeft = true;
        return;
      }
      // focusout fires before the next focusin; a tick later the new focus
      // is known, and a move to another field is simply a new query.
      const previous = active;
      setTimeout(() => {
        if (active !== previous) return;
        ipcFireAndForget('nova:autofill:blur', { focusId: previous.focusId });
        release();
      }, 0);
    }, true);

    // Scroll and resize move the field under the popup: the OS closes it.
    // The browser's own scroll-into-view right after focus is not user
    // scrolling, so the first moments after a focus are ignored.
    function dismiss(reason) {
      if (!active) return;
      if (Date.now() - active.focusedAt < 300) return;
      ipcFireAndForget('nova:autofill:' + reason, { focusId: active.focusId });
      release();
    }
    window.addEventListener('scroll', () => dismiss('scroll'), true);
    window.addEventListener('resize', () => dismiss('scroll'), true);

    document.addEventListener('keydown', (event) => {
      if (!popupOpen || !active || event.target !== active.element || event.defaultPrevented || event.isComposing) return;
      const key = event.key;
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        ipcFireAndForget('nova:autofill:key', { focusId: active.focusId, key });
      } else if (key === 'Enter') {
        // Keep the form from submitting a half-filled record; the OS either
        // fills the highlighted suggestion or closes the popup.
        event.preventDefault();
        ipcFireAndForget('nova:autofill:key', { focusId: active.focusId, key });
      } else if (key === 'Escape') {
        event.preventDefault();
        popupOpen = false;
        ipcFireAndForget('nova:autofill:key', { focusId: active.focusId, key });
      }
    }, true);

    // Pushes from the OS. Both carry the focusId of the field that asked,
    // so a stale push for a field the user already left is ignored.
    const autofillInbox = (msg) => {
      if (!msg || typeof msg.type !== 'string') return false;
      if (msg.type === 'nova:autofill:state:response' && msg.result) {
        if (active && msg.result.focusId === active.focusId) {
          hostPopup = msg.result.open === true;
          popupOpen = msg.result.open === true && msg.result.loading !== true;
          // The popup went without a fill: focus is not coming back to the
          // field on its own, so the field is no longer the one to fill.
          if (!hostPopup && active.focusLeft) release();
        }
        return true;
      }
      if (msg.type === 'nova:autofill:fill:response' && msg.result) {
        const result = msg.result;
        if (!active || result.focusId !== active.focusId) return true;
        popupOpen = false;
        hostPopup = false;
        const element = active.element;
        if (typeof result.value !== 'string' || !element.isConnected) return true;
        // The field must still be the focused one — or be the field the
        // user just picked a suggestion for: that click moved keyboard focus
        // to the OS popup, which is not the user leaving the field.
        const focused = document.activeElement === element;
        if (!focused && !active.focusLeft) return true;
        element.value = result.value;
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
        if (!focused) {
          // Hand keyboard focus back so the user can carry on (Tab to the
          // next field); a host that keeps focus elsewhere simply ignores this.
          try { element.focus({ preventScroll: true }); } catch (_) { try { element.focus(); } catch (_) { /* not focusable */ } }
        }
        active.focusLeft = false;
        return true;
      }
      return false;
    };
    novaAutofillApplyPush = autofillInbox;
  })();

  // Nested <webview> lockdown
  //
  // A <webview> tag the guest's OWN content creates is a second, independent
  // renderer process this guest would control directly — a much bigger
  // capability than anything else this shim gates, since none of the outer
  // sandbox's own webview attributes (nodeintegration, partition, sandbox
  // tokens) apply to a tag the guest instantiates itself. Blocked by
  // default; only mediated when the host baked in
  // __NOVA_NESTED_WEBVIEW_OPTED_IN__ = true for this package. Every operation
  // is still checked against the current sandbox:nested-webview grant.
  //
  // Three insertion paths are covered, since blocking only one leaves the
  // others wide open:
  //   1. document.createElement('webview') — the normal, scriptable path.
  //   2. innerHTML / outerHTML / insertAdjacentHTML — the HTML parser can
  //      create a <webview> without ever calling createElement.
  //   3. A MutationObserver backstop — catches anything that slips past
  //      1/2 (e.g. a future API, or a parser edge case), by removing any
  //      <webview> element the instant it's actually attached to the DOM.
  //
  // Historical nested-webview crash report; the delay mitigation is removed.
  // The implementation below routes permitted webviews through host siblings,
  // so the guest renderer never instantiates a second native webview.
  //
  // The old navigation delay was only a timing workaround and still created
  // a native guest inside the app's guest. The proxy below instead creates
  // permitted native webviews as siblings of the outer app webview.
  if (__NOVA_NESTED_WEBVIEW_OPTED_IN__) {
    const originalCreateElementForNav = Document.prototype.createElement;
    Document.prototype.createElement = function(tagName, options) {
      const el = originalCreateElementForNav.call(this, tagName, options);
      if (typeof tagName === 'string' && tagName.toLowerCase() === 'webview') {
        const srcDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'src')
          || Object.getOwnPropertyDescriptor(Element.prototype, 'src');
        // Fall back to plain attribute get/set if this build's <webview>
        // doesn't expose src as an accessor property (still functionally
        // correct, just without the descriptor's own get/set semantics).
        const nativeGetSrc = srcDesc && srcDesc.get
          ? function() { return srcDesc.get.call(el); }
          : function() { return el.getAttribute('src'); };
        const nativeSetSrc = srcDesc && srcDesc.set
          ? function(v) { srcDesc.set.call(el, v); }
          : function(v) { el.setAttribute('src', v); };

        try {
          Object.defineProperty(el, 'src', {
            get: nativeGetSrc,
            set: function(value) { nativeSetSrc(value); },
            configurable: true,
          });
        } catch (e) {
          // If defineProperty fails for any reason (unexpected element
          // shape, frozen prototype, etc.), fail open to the original,
          // undelayed behavior rather than leaving .src unusable. Uses
          // console.warn directly (not the host-side log() helper — this
          // code runs inside the guest's own injected shim, a different
          // scope, where that helper doesn't exist).
          console.warn('Could not wrap nested webview src for nav delay:', e);
        }
      }
      return el;
    };
  }

  if (__NOVA_NESTED_WEBVIEW_OPTED_IN__) {
    const nativeCreateElement = Document.prototype.createElement;
    const nestedProxies = new Map();
    window.__novaNestedWebviewProxies = nestedProxies;
    let nestedSequence = 0;

    function scheduleNestedBounds(proxy) {
      if (proxy.__boundsScheduled) return;
      proxy.__boundsScheduled = true;
      requestAnimationFrame(function() {
        proxy.__boundsScheduled = false;
        if (!proxy.isConnected || !proxy.__hostReady) return;
        const rect = proxy.getBoundingClientRect();
        const style = getComputedStyle(proxy);
        const bounds = {
          left: Math.max(0, rect.left),
          top: Math.max(0, rect.top),
          width: Math.max(0, Math.min(window.innerWidth, rect.right) - Math.max(0, rect.left)),
          height: Math.max(0, Math.min(window.innerHeight, rect.bottom) - Math.max(0, rect.top)),
          visible: !proxy.hidden && style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
          visibility: style.visibility,
          pointerEvents: style.pointerEvents,
          zIndex: style.zIndex === 'auto' ? 1 : Number(style.zIndex)
        };
        if (proxy.__lastBounds && Object.keys(bounds).every(key => proxy.__lastBounds[key] === bounds[key])) return;
        proxy.__lastBounds = bounds;
        ipc('nova:nested-webview', { action: 'bounds', id: proxy.__nestedId, bounds })
          .catch(error => console.error('Nested webview bounds update failed:', error));
      });
    }

    class NovaNestedWebview extends HTMLElement {
      constructor() {
        super();
        this.__nestedId = 'nvw_' + Date.now().toString(36) + '_' + (++nestedSequence).toString(36);
      }
      connectedCallback() {
        if (this.__created) return;
        if (!this.style.display) this.style.display = 'block';
        this.__created = true;
        nestedProxies.set(this.__nestedId, this);
        const attributes = {};
        for (const name of ['allowfullscreen', 'allowpopups', 'src', 'partition']) {
          const value = this.getAttribute(name);
          if (value !== null) attributes[name] = value;
        }
        if (attributes.src && __NOVA_PENDING_INITIAL_URL__) {
          attributes.src = __NOVA_PENDING_INITIAL_URL__;
          __NOVA_PENDING_INITIAL_URL__ = null;
        }
        this.__createPromise = ipc('nova:nested-webview', { action: 'create', id: this.__nestedId, attributes })
          .then(() => { this.__hostReady = true; scheduleNestedBounds(this); });
        this.__createPromise.catch(error => console.error('Nested webview creation failed:', error));
        this.__resizeObserver = new ResizeObserver(() => scheduleNestedBounds(this));
        this.__resizeObserver.observe(this);
        this.__mutationObserver = new MutationObserver(() => scheduleNestedBounds(this));
        this.__mutationObserver.observe(this, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      }
      disconnectedCallback() {
        this.__resizeObserver?.disconnect();
        this.__mutationObserver?.disconnect();
        if (!this.__created) return;
        this.__created = false;
        this.__hostReady = false;
        nestedProxies.delete(this.__nestedId);
        ipc('nova:nested-webview', { action: 'destroy', id: this.__nestedId }).catch(() => {});
      }
      setAttribute(name, value) {
        const key = String(name).toLowerCase();
        if (key === 'src' && __NOVA_PENDING_INITIAL_URL__) {
          value = __NOVA_PENDING_INITIAL_URL__;
          __NOVA_PENDING_INITIAL_URL__ = null;
        }
        super.setAttribute(name, value);
        if (this.__created && ['allowfullscreen', 'allowpopups', 'src', 'partition'].includes(key)) {
          ipc('nova:nested-webview', { action: 'attribute', id: this.__nestedId, name: key, value: String(value) })
            .catch(error => console.error('Nested webview attribute update failed:', error));
        }
        scheduleNestedBounds(this);
      }
      removeAttribute(name) {
        super.removeAttribute(name);
        const key = String(name).toLowerCase();
        if (this.__created && ['allowfullscreen', 'allowpopups', 'src', 'partition'].includes(key)) {
          ipc('nova:nested-webview', { action: 'attribute', id: this.__nestedId, name: key, remove: true })
            .catch(error => console.error('Nested webview attribute update failed:', error));
        }
        scheduleNestedBounds(this);
      }
      get src() { return this.getAttribute('src') || ''; }
      set src(value) { this.setAttribute('src', value); }
      getURL() { return this.src; }
      navigate(url) {
        super.setAttribute('src', String(url));
        return ipc('nova:nested-webview', {
          action: 'attribute', id: this.__nestedId, name: 'src', value: String(url)
        });
      }
      executeScript(details, callback) {
        const result = ipc('nova:nested-webview', { action: 'command', id: this.__nestedId, command: 'executeScript', details: details || {} });
        if (typeof callback === 'function') result.then(callback, error => console.error(error));
        return result;
      }
      insertCSS(details, callback) {
        const result = ipc('nova:nested-webview', { action: 'command', id: this.__nestedId, command: 'insertCSS', details: details || {} });
        if (typeof callback === 'function') result.then(callback, error => console.error(error));
        return result;
      }
      reload() { return this.__command('reload'); }
      back() { return this.__command('back'); }
      forward() { return this.__command('forward'); }
      stop() { return this.__command('stop'); }
      canGoBack() { return this.__queryCommand('canGoBack'); }
      canGoForward() { return this.__queryCommand('canGoForward'); }
      find(query, options) {
        return ipc('nova:nested-webview', {
          action: 'command', id: this.__nestedId, command: 'find',
          query, options: options || {}
        });
      }
      stopFinding(action) { return this.__valueCommand('stopFinding', action || 'clear'); }
      setUserAgentOverride(userAgent) { return this.__valueCommand('setUserAgentOverride', userAgent); }
      setZoom(value) { return this.__valueCommand('setZoom', value); }
      setZoomMode(value) { return this.__valueCommand('setZoomMode', value); }
      clearData(options, types, callback) {
        const result = ipc('nova:nested-webview', {
          action: 'command', id: this.__nestedId, command: 'clearData', types: types || []
        });
        if (typeof callback === 'function') result.then(callback, error => console.error(error));
        return result;
      }
      __command(command) {
        return ipc('nova:nested-webview', { action: 'command', id: this.__nestedId, command });
      }
      __queryCommand(command) {
        return this.__command(command).then(result => result?.value === true);
      }
      __attachPopup(popupId) {
        return Promise.resolve(this.__createPromise).then(() => ipc('nova:nested-webview', {
          action: 'attach-popup', id: this.__nestedId, popupId
        }));
      }
      __valueCommand(command, value) {
        return ipc('nova:nested-webview', { action: 'command', id: this.__nestedId, command, value });
      }
      /* Freeze the guest into a still frame (captured via capturePage) and
         hide the live surface, so the app's own DOM can composite above the
         frozen page. Guests always render above host DOM regardless of
         z-index, so this is the only way to layer under host pixels while
         keeping the page visible. */
      setOverlayActive(active) {
        return ipc('nova:nested-webview', { action: active === true ? 'freeze' : 'unfreeze', id: this.__nestedId });
      }
      /* Interactive annotation layer — a canvas the host injects INTO the
         guest document, because host DOM can never render above a guest. */
      setAnnotationLayer(options) {
        return ipc('nova:nested-webview', { action: 'annotation', id: this.__nestedId, command: 'enable', options: options || {} });
      }
      updateAnnotationLayer(patch) {
        return ipc('nova:nested-webview', { action: 'annotation', id: this.__nestedId, command: 'style', options: patch || {} });
      }
      setAnnotationActive(active) {
        return ipc('nova:nested-webview', { action: 'annotation', id: this.__nestedId, command: 'active', active: active === true });
      }
      clearAnnotationLayer() {
        return ipc('nova:nested-webview', { action: 'annotation', id: this.__nestedId, command: 'clear' });
      }
      undoAnnotationLayer() {
        return ipc('nova:nested-webview', { action: 'annotation', id: this.__nestedId, command: 'undo' });
      }
      exportAnnotationLayer() {
        return ipc('nova:nested-webview', { action: 'annotation', id: this.__nestedId, command: 'export' });
      }
    }

    customElements.define('nova-nested-webview', NovaNestedWebview);
    const proxyStyle = nativeCreateElement.call(document, 'style');
    proxyStyle.textContent = 'nova-nested-webview{display:block;width:100%;height:100%;}nova-nested-webview[hidden]{display:none!important;}';
    document.documentElement.appendChild(proxyStyle);
    Document.prototype.createElement = function(tagName, options) {
      if (typeof tagName === 'string' && tagName.toLowerCase() === 'webview') {
        return nativeCreateElement.call(this, 'nova-nested-webview', options);
      }
      return nativeCreateElement.call(this, tagName, options);
    };
    window.addEventListener('resize', () => nestedProxies.forEach(scheduleNestedBounds));
    window.addEventListener('scroll', () => nestedProxies.forEach(scheduleNestedBounds), true);
    const boundsObserver = new MutationObserver(() => nestedProxies.forEach(scheduleNestedBounds));
    boundsObserver.observe(document.documentElement, { childList: true, subtree: true });

    const innerHTMLDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (innerHTMLDesc?.set) {
      Object.defineProperty(Element.prototype, 'innerHTML', {
        get: innerHTMLDesc.get,
        set: function(value) {
          if (typeof value === 'string' && /<webview[\\s>]/i.test(value)) {
            value = value.replace(/<webview(?=[\\s>])/gi, '<nova-nested-webview')
              .replace(/<\\/webview\\s*>/gi, '</nova-nested-webview>');
          }
          return innerHTMLDesc.set.call(this, value);
        },
        configurable: true
      });
    }
    const originalInsertAdjacentHTML = Element.prototype.insertAdjacentHTML;
    function rewriteNestedWebviewMarkup(value) {
      return value.replace(/<webview(?=[\\s>])/gi, '<nova-nested-webview')
        .replace(/<\\/webview\\s*>/gi, '</nova-nested-webview>');
    }
    Element.prototype.insertAdjacentHTML = function(position, text) {
      if (typeof text === 'string' && /<webview[\\s>]/i.test(text)) {
        text = rewriteNestedWebviewMarkup(text);
      }
      return originalInsertAdjacentHTML.call(this, position, text);
    };
    const outerHTMLDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'outerHTML');
    if (outerHTMLDesc?.set) {
      Object.defineProperty(Element.prototype, 'outerHTML', {
        get: outerHTMLDesc.get,
        set: function(value) {
          if (typeof value === 'string' && /<webview[\\s>]/i.test(value)) {
            value = rewriteNestedWebviewMarkup(value);
          }
          return outerHTMLDesc.set.call(this, value);
        },
        configurable: true
      });
    }
    function replaceNativeWebview(node) {
      const proxy = nativeCreateElement.call(document, 'nova-nested-webview');
      const attrs = Array.from(node.attributes || []);
      const src = node.getAttribute('src');
      node.removeAttribute('src');
      for (const attr of attrs) proxy.setAttribute(attr.name, attr.value);
      if (src) proxy.setAttribute('src', src);
      node.replaceWith(proxy);
    }
    const nativeWebviewObserver = new MutationObserver(function(mutations) {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'WEBVIEW') {
            replaceNativeWebview(node);
          } else if (typeof node.querySelectorAll === 'function') {
            node.querySelectorAll('webview').forEach(replaceNativeWebview);
          }
        }
      }
    });
    nativeWebviewObserver.observe(document.documentElement, { childList: true, subtree: true });

    class NovaBrowserView extends EventTarget {
      constructor(element, pollingInterval) {
        super();
        this.element = element;
        this.url = '';
        this.title = '';
        this.loading = false;
        this.canGoBack = null;
        this.canGoForward = null;
        this._history = [];
        this._historyIndex = -1;
        this._historyMove = 0;
        this.destroyed = false;
        this._refreshing = false;
        this._pollingInterval = pollingInterval;
        this._lastStateError = null;
        this._onLoadStart = event => {
          this.loading = true;
          this._emit('navigation-start', this._navigationDetail(event));
        };
        this._onLoadRedirect = event => this._emit('navigation-redirect', this._navigationDetail(event));
        this._onLoadCommit = event => {
          if (event.isTopLevel === false) return;
          this._setUrl(event.url || '');
          this._emit('navigation-commit', this._navigationDetail(event));
        };
        this._onLoadStop = () => {
          this.loading = false;
          this._emit('navigation-complete', this._state());
          this.refreshState().catch(error => this._reportStateError(error));
        };
        this._onLoadError = event => {
          if (event.isTopLevel === false) return;
          this.loading = false;
          this._emit('navigation-error', this._navigationDetail(event));
        };
        this._onClose = event => this._emit('close', this._navigationDetail(event));
        // Chromium reports a dead guest with 'exit' and its reason ('crash',
        // 'abnormal', 'kill', 'normal'); <webview> has no 'crashed' event.
        this._onExit = event => {
          if (event?.reason !== 'crash' && event?.reason !== 'abnormal') return;
          this.loading = false;
          this._emit('crash', this._navigationDetail(event));
        };
        this._onNewWindow = event => {
          const popup = event.window;
          this._emit('new-window', {
            url: event.targetUrl || '',
            disposition: event.windowOpenDisposition || '',
            width: event.initialWidth || null,
            height: event.initialHeight || null,
            window: popup ? {
              attach: browserView => {
                if (!browserView?.element) throw new TypeError('attach requires a Nova browser view');
                return popup.attach(browserView.element);
              },
              discard: () => popup.discard(),
            } : null,
          });
        };
        this._onPermissionRequest = event => {
          if (event.permission === 'download') {
            this._emit('download-request', {
              url: event.request?.url || event.url || '',
            });
          }
        };
        this._onAnnotationExport = event => {
          if (typeof event?.dataUrl === 'string' && event.dataUrl.startsWith('data:image/')) {
            this._emit('annotation-export', { dataUrl: event.dataUrl });
          }
        };
        this._onContextMenu = event => {
          const rect = element.getBoundingClientRect();
          const viewportWidth = Number(event.viewportWidth) || rect.width || 1;
          const viewportHeight = Number(event.viewportHeight) || rect.height || 1;
          const scaleX = rect.width / viewportWidth;
          const scaleY = rect.height / viewportHeight;
          this._emit('contextmenu', {
            clientX: rect.left + Number(event.clientX) * scaleX,
            clientY: rect.top + Number(event.clientY) * scaleY,
            linkUrl: event.linkUrl || '',
            linkText: event.linkText || '',
            imageUrl: event.imageUrl || '',
            imageAlt: event.imageAlt || '',
            selectedText: event.selectedText || '',
            pageUrl: event.pageUrl || '',
            pageTitle: event.pageTitle || '',
          });
        };
        element.addEventListener('loadstart', this._onLoadStart);
        element.addEventListener('loadredirect', this._onLoadRedirect);
        element.addEventListener('loadcommit', this._onLoadCommit);
        element.addEventListener('loadstop', this._onLoadStop);
        element.addEventListener('loadabort', this._onLoadError);
        element.addEventListener('close', this._onClose);
        element.addEventListener('exit', this._onExit);
        element.addEventListener('newwindow', this._onNewWindow);
        element.addEventListener('permissionrequest', this._onPermissionRequest);
        element.addEventListener('contextmenu', this._onContextMenu);
        element.addEventListener('annotation-export', this._onAnnotationExport);
        if (pollingInterval > 0) {
          this._pollTimer = setInterval(() => {
            this.refreshState().catch(error => this._reportStateError(error));
          }, pollingInterval);
        }
      }
      _emit(type, detail) {
        this.dispatchEvent(new CustomEvent(type, { detail }));
      }
      _navigationDetail(event) {
        return {
          url: event.url || event.targetUrl || event.validatedURL || this.url,
          isTopLevel: event.isTopLevel !== false,
          reason: event.reason || '',
          errorCode: Number.isInteger(event.errorCode) ? event.errorCode : null,
          errorDescription: event.errorDescription || '',
        };
      }
      _state() {
        return {
          url: this.url,
          title: this.title,
          loading: this.loading,
          canGoBack: this.canGoBack,
          canGoForward: this.canGoForward,
        };
      }
      _setUrl(url) {
        if (typeof url !== 'string' || !url || url === 'about:blank') return;
        if (this._historyMove !== 0) {
          this._historyIndex = Math.max(0, Math.min(this._history.length - 1, this._historyIndex + this._historyMove));
          this._historyMove = 0;
          this._updateHistoryState();
        } else if (url !== this.url) {
          this._history.splice(this._historyIndex + 1);
          this._history.push(url);
          this._historyIndex = this._history.length - 1;
          this._updateHistoryState();
        }
        if (url === this.url) return;
        const previousUrl = this.url;
        this.url = url;
        this._emit('url-change', { url, previousUrl });
      }
      _updateHistoryState() {
        this.canGoBack = this._historyIndex > 0;
        this.canGoForward = this._historyIndex >= 0 && this._historyIndex < this._history.length - 1;
      }
      _reportStateError(error) {
        if (this.destroyed) return;
        const message = error?.message || String(error);
        if (message === this._lastStateError) return;
        this._lastStateError = message;
        this._emit('state-error', { error });
      }
      async refreshState() {
        if (this.destroyed || this._refreshing) return this._state();
        this._refreshing = true;
        try {
          const results = await this.element.executeScript({ code: '[location.href, document.title]' });
          const value = Array.isArray(results) && Array.isArray(results[0]) ? results[0] : results;
          if (Array.isArray(value)) {
            this._setUrl(typeof value[0] === 'string' ? value[0] : '');
            const title = typeof value[1] === 'string' ? value[1] : '';
            if (title !== this.title) {
              const previousTitle = this.title;
              this.title = title;
              this._emit('title-change', { title, previousTitle });
            }
          }
          this._lastStateError = null;
          this._emit('state-change', this._state());
          return this._state();
        } finally {
          this._refreshing = false;
        }
      }
      getState() { return this.refreshState(); }
      navigate(url) {
        if (this.destroyed) return Promise.reject(new Error('Browser view has been destroyed'));
        if (typeof url !== 'string' || !url.trim()) return Promise.reject(new TypeError('A URL is required'));
        if (__NOVA_PENDING_INITIAL_URL__) {
          url = __NOVA_PENDING_INITIAL_URL__;
          __NOVA_PENDING_INITIAL_URL__ = null;
        }
        return this.element.navigate(url);
      }
      back() {
        if (this.canGoBack) this._historyMove = -1;
        return this.element.back().catch(error => {
          this._historyMove = 0;
          throw error;
        });
      }
      forward() {
        if (this.canGoForward) this._historyMove = 1;
        return this.element.forward().catch(error => {
          this._historyMove = 0;
          throw error;
        });
      }
      reload() { return this.element.reload(); }
      stop() { return this.element.stop(); }
      find(query, options) { return this.element.find(query, options); }
      stopFinding(action) { return this.element.stopFinding(action); }
      clearData(types) { return this.element.clearData({}, types); }
      setZoom(zoom) { return this.element.setZoom(zoom); }
      setZoomMode(mode) { return this.element.setZoomMode(mode); }
      setUserAgent(userAgent) { return this.element.setUserAgentOverride(userAgent); }
      setOverlayActive(active) { return this.element.setOverlayActive(active === true); }
      setAnnotationLayer(options) { return this.element.setAnnotationLayer(options); }
      updateAnnotationLayer(patch) { return this.element.updateAnnotationLayer(patch); }
      setAnnotationActive(active) { return this.element.setAnnotationActive(active === true); }
      clearAnnotationLayer() { return this.element.clearAnnotationLayer(); }
      undoAnnotationLayer() { return this.element.undoAnnotationLayer(); }
      exportAnnotationLayer() { return this.element.exportAnnotationLayer(); }
      executeScript(code) {
        if (typeof code !== 'string' || !code.trim()) return Promise.reject(new TypeError('Script code is required'));
        return this.element.executeScript({ code });
      }
      on(type, listener) {
        this.addEventListener(type, listener);
        return () => this.removeEventListener(type, listener);
      }
      destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        clearInterval(this._pollTimer);
        this.element.removeEventListener('loadstart', this._onLoadStart);
        this.element.removeEventListener('loadredirect', this._onLoadRedirect);
        this.element.removeEventListener('loadcommit', this._onLoadCommit);
        this.element.removeEventListener('loadstop', this._onLoadStop);
        this.element.removeEventListener('loadabort', this._onLoadError);
        this.element.removeEventListener('close', this._onClose);
        this.element.removeEventListener('exit', this._onExit);
        this.element.removeEventListener('newwindow', this._onNewWindow);
        this.element.removeEventListener('permissionrequest', this._onPermissionRequest);
        this.element.removeEventListener('contextmenu', this._onContextMenu);
        this.element.removeEventListener('annotation-export', this._onAnnotationExport);
        this.element.remove();
        this._emit('destroy', {});
      }
    }

    window.nova.browser = Object.freeze({
      createView: async function(options) {
        if (!options || !(options.container instanceof Element)) {
          throw new TypeError('createView requires a container Element');
        }
        const pollingInterval = options.pollingInterval === undefined ? 1000 : Number(options.pollingInterval);
        if (!Number.isInteger(pollingInterval) || pollingInterval < 0 || pollingInterval > 10000
          || (pollingInterval > 0 && pollingInterval < 250)) {
          throw new RangeError('pollingInterval must be 0 or between 250 and 10000 milliseconds');
        }
        const element = document.createElement('webview');
        element.style.cssText = 'display:block;width:100%;height:100%;border:0;';
        options.container.appendChild(element);
        let browserView = null;
        try {
          await element.__createPromise;
          browserView = new NovaBrowserView(element, pollingInterval);
          if (typeof options.url === 'string' && options.url) await browserView.navigate(options.url);
          else if (__NOVA_PENDING_INITIAL_URL__) await browserView.navigate(__NOVA_PENDING_INITIAL_URL__);
          return browserView;
        } catch (error) {
          if (browserView) browserView.destroy();
          else element.remove();
          throw error;
        }
      },
      download: async function(options) {
        if (!options || typeof options.url !== 'string' || !options.url.trim()) {
          throw new TypeError('download requires a URL');
        }
        const response = await fetch(options.url);
        if (!response.ok) throw new Error('Download request failed with HTTP ' + response.status);
        const blob = await response.blob();
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error || new Error('Could not read downloaded data'));
          reader.readAsDataURL(blob);
        });
        if (typeof dataUrl !== 'string') throw new Error('Could not encode downloaded data');
        const separator = dataUrl.indexOf(',');
        if (separator < 0) throw new Error('Could not encode downloaded data');
        return window.nova.ipc('nova:download', {
          filename: options.filename || 'download',
          mimeType: blob.type || 'application/octet-stream',
          base64Data: dataUrl.slice(separator + 1),
        });
      },
    });
  }

  if (!__NOVA_NESTED_WEBVIEW_OPTED_IN__) {
    const originalCreateElement = Document.prototype.createElement;
    Document.prototype.createElement = function(tagName, options) {
      if (typeof tagName === 'string' && tagName.toLowerCase() === 'webview') {
        ipcFireAndForget('nova:audit:blocked-nested-webview', { via: 'createElement' });
        // Return an inert, disconnected <span> rather than throwing — a
        // throw here would crash whatever app code called createElement
        // (often inside a try/catch-less render path), turning a security
        // block into an unrelated-looking app crash. An inert element that
        // silently does nothing when appended is a much smaller surprise.
        return originalCreateElement.call(this, 'span');
      }
      return originalCreateElement.call(this, tagName, options);
    };

    // Covers innerHTML/outerHTML — both funnel through the same setter,
    // which is what we patch here rather than trying to catch every
    // possible property name.
    const innerHTMLDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (innerHTMLDesc && innerHTMLDesc.set) {
      Object.defineProperty(Element.prototype, 'innerHTML', {
        get: innerHTMLDesc.get,
        set: function(value) {
          if (typeof value === 'string' && /<webview[\\s>]/i.test(value)) {
            ipcFireAndForget('nova:audit:blocked-nested-webview', { via: 'innerHTML' });
            value = value.replace(/<webview[\\s\\S]*?<\\/webview>/gi, '').replace(/<webview[^>]*\\/?>/gi, '');
          }
          return innerHTMLDesc.set.call(this, value);
        },
        configurable: true,
      });
    }

    const originalInsertAdjacentHTML = Element.prototype.insertAdjacentHTML;
    Element.prototype.insertAdjacentHTML = function(position, text) {
      if (typeof text === 'string' && /<webview[\\s>]/i.test(text)) {
        ipcFireAndForget('nova:audit:blocked-nested-webview', { via: 'insertAdjacentHTML' });
        text = text.replace(/<webview[\\s\\S]*?<\\/webview>/gi, '').replace(/<webview[^>]*\\/?>/gi, '');
      }
      return originalInsertAdjacentHTML.call(this, position, text);
    };

    // Backstop: if a <webview> still makes it into the live DOM through
    // some path the above didn't anticipate, rip it out immediately rather
    // than letting it sit there and load. Runs for the lifetime of the
    // document — cheap, since <webview> insertion is not a hot path.
    const nestedWebviewObserver = new MutationObserver(function(mutations) {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'WEBVIEW') {
            ipcFireAndForget('nova:audit:blocked-nested-webview', { via: 'mutation-observer' });
            node.remove();
            continue;
          }
          if (typeof node.querySelectorAll === 'function') {
            const nested = node.querySelectorAll('webview');
            if (nested.length) {
              ipcFireAndForget('nova:audit:blocked-nested-webview', { via: 'mutation-observer-descendant' });
              nested.forEach((n) => n.remove());
            }
          }
        }
      }
    });
    // documentElement always exists by the time this inline script runs
    // (it's injected right after <head>), so no readiness check needed.
    nestedWebviewObserver.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
\x3C/script>`;
  }

  // CSP meta tag injected into app HTML. Allows inline scripts/styles (apps
  // need this) and eval (the audit hook catches abuse), but blocks all direct
  // network access via connect-src 'none' — forcing network through the IPC
  // bridge where permissions are enforced.
  // connect-src no longer carves out http(s)://localhost:* (fix #3). The
  // IPC bridge itself doesn't need it — it's console.log + executeScript,
  // not fetch/XHR/WebSocket — so this carve-out existed only as an
  // (unintentional) escape hatch. With fix #1/#2 closing the WebSocket
  // bypass and locking fetch/XHR/WebSocket against `delete window.fetch`-
  // style unshadowing, this line was the only thing that made either
  // bypass reach anything once triggered. Removing it doesn't change
  // behavior for any app going through nova.fetch()/nova.websocket() as
  // intended, since those never touch native connect-src at all (they're
  // IPC calls, not network requests initiated by this document).
  // CAVEAT: if any first-party app bundle currently does a direct
  // `fetch('http://localhost:...')` or `new WebSocket('ws://localhost:...')`
  // instead of going through nova.fetch()/nova.websocket(), it will break
  // silently (CSP violation, not a JS error) once this ships. That
  // couldn't be verified from this file alone — grep first-party app
  // source for direct localhost fetch/WebSocket calls before deploying,
  // and migrate any hits to the nova.* wrappers first.
  // 'wasm-unsafe-eval' added to script-src to allow WebAssembly.instantiate()/
  // .compile() for apps bundling compiled C/C++ (Emscripten) output. This is
  // deliberately NOT the same grant as 'unsafe-eval' (which stays removed,
  // see the eval-removal history below) — it permits WASM module
  // instantiation only, not eval()/new Function() on arbitrary strings. Must
  // be changed together with the identical server-sent header in
  // server/core/index.js (the /api/apps/serve/:sandboxId route) — that
  // header is authoritative for anything served through it and overrides
  // whatever's in this meta tag, so updating only one of the two leaves the
  // other still blocking (or, if done in the wrong direction, still
  // granting) WASM instantiation regardless of this change.
  // unsafe-eval was previously granted here on the theory that the runtime
  // audit hook (nova:audit:eval) was enough of a check. It wasn't — logging
  // after the fact doesn't stop the call. eval/new Function are blocked
  // outright now, and 'wasm-unsafe-eval' does not reopen that hole.
  const RELAXED_CSP_META = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\' blob: data: \'unsafe-inline\'; script-src \'self\' blob: \'unsafe-inline\' \'wasm-unsafe-eval\'; style-src \'self\' \'unsafe-inline\' blob: data:; img-src \'self\' blob: data: https:; font-src \'self\' blob: data:; connect-src \'self\' blob:">';

  function buildRelaxedCspMeta(allowExternalFrames = false, restrictDirectNetwork = false) {
    if (restrictDirectNetwork) {
      return '<meta http-equiv="Content-Security-Policy" content="' + buildVpnBoundaryPolicy() + '">';
    }
    const frameSrc = allowExternalFrames ? '; frame-src ' + allowExternalFrames : '';
    return '<meta http-equiv="Content-Security-Policy" content="default-src \'self\' blob: data: \'unsafe-inline\'; script-src \'self\' blob: \'unsafe-inline\' \'wasm-unsafe-eval\'; style-src \'self\' \'unsafe-inline\' blob: data:; img-src \'self\' blob: data: https:; font-src \'self\' blob: data:; connect-src \'self\' blob:' + frameSrc + '">';
  }

  // Prepend the capability shim as the very first bytes of the app's HTML,
  // unconditionally — not after a regex-matched <head> tag.
  //
  // The old version replaced the first /<head(\s[^>]*)?>/i match, which
  // means the insertion point depended on how the app's own (untrusted)
  // HTML happened to be written: a document with no <head> tag, a
  // malformed one the regex didn't match, or one wrapped in something
  // that shifted where the match landed, could all change where the shim
  // ended up relative to the app's own inline scripts — and script tags
  // execute in document order, so losing the "first" guarantee here would
  // let an app's own script run before the shim's, which is exactly the
  // race this rewrite is closing. Unconditional prepend removes that
  // dependency on the input entirely: whatever the app's HTML contains,
  // the shim is textually first, full stop. Browsers parse and execute a
  // leading <script> correctly even before a <head>/<html> tag appears
  // (they're implied), so this doesn't require well-formed input either.
  //
  // `app` is required to decide the nested-<webview> grant for THIS app —
  // see isNestedWebviewPermitted(). Passing no app is treated as no app
  // (fails closed to "not permitted"), it does not fall back to some
  // shared/cached shim from a previous call.
  //
  // One exception to "unconditional": a leading <!DOCTYPE ...>. Per the
  // HTML spec a doctype is only recognized when it's the very first thing
  // in the document — it's not executable and doesn't run any guest code,
  // so it doesn't reopen the script-ordering race this rewrite closed, but
  // splicing a <script> block before it does knock the parser out of
  // no-quirks mode (or worse, depending on how the host serves the file),
  // which is exactly the "whole app fails to load" failure this is fixing.
  // Matched narrowly (must be at offset 0, case-insensitive) rather than
  // searched for anywhere in the string, so this can't be tricked by an
  // app embedding a fake "<!DOCTYPE" later in the body.
  const LEADING_DOCTYPE_RE = /^\s*<!DOCTYPE\s+html\s*>/i;

  function deferPackagedScripts(html) {
    return html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>/gi, tag => {
      if (tag.startsWith('<!--')) return tag;
      const attributes = tag.slice('<script'.length, -1);
      if (!/(?:^|\s)src\s*=/i.test(attributes)) return tag;

      // Packaged external scripts run only after HTML parsing, in document
      // order. Normalize async scripts too: they otherwise race their DOM
      // and sibling scripts, making startup timing dependent on download speed.
      const normalizedAttributes = attributes
        .replace(/(?:^|\s+)async(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=\s|$)/gi, '')
        .replace(/(?:^|\s+)defer(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=\s|$)/gi, '');
      return `<script${normalizedAttributes} defer>`;
    });
  }

  function safeScriptJson(value) {
    return JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }

  function libraryLoaderScript(data) {
    return `<script>
      (function (definition) {
        const modules = new Map();
        const pending = new Map();
        const load = async (id) => {
          if (modules.has(id)) return modules.get(id);
          if (pending.has(id)) return pending.get(id);
          const library = definition.libraries.find(item => item.id === id);
          if (!library) throw new Error('Library is not available to this app: ' + id);
          const task = (async () => {
            await Promise.all(library.uses.map(use => load(use.id)));
            for (const css of library.styles) {
              const style = document.createElement('style');
              style.textContent = css;
              (document.head || document.documentElement).appendChild(style);
            }
            const url = URL.createObjectURL(new Blob([library.entry], { type: 'text/javascript' }));
            let module;
            try {
              module = await import(url);
            } finally {
              URL.revokeObjectURL(url);
            }
            for (const name of library.exports) {
              if (!Object.prototype.hasOwnProperty.call(module, name)) {
                throw new Error('Library ' + id + ' is missing export ' + name);
              }
            }
            modules.set(id, module);
            return module;
          })();
          pending.set(id, task);
          try { return await task; }
          finally { pending.delete(id); }
        };
        const api = Object.freeze({
          import: load,
          ready: Promise.all(definition.initial.map(use => load(use.id))),
        });
        api.ready.catch(error => console.error('[NovaLibraries]', error));
        Object.defineProperty(window, 'NovaLibraries', {
          value: api,
          configurable: false,
          writable: false,
        });
      })(${safeScriptJson(data)});
    </script>`;
  }

  async function buildLibraryBootstrap(app) {
    if (!Array.isArray(app?.manifest?.uses) || app.manifest.uses.length === 0) return '';
    try {
      const store = window.NovaAppPackageStore;
      if (typeof store?.getLibraries !== 'function') throw new Error('Shared library store is unavailable');
      if (typeof AppPackage?.resolveLibraries !== 'function') throw new Error('Library verifier is unavailable');
      const stored = await store.getLibraries(app);
      const systemLibraryCatalog = stored
        .filter(record => record.package?.manifest?.id?.startsWith('os.'))
        .map(record => ({
          id: record.package.manifest.id,
          file: `js/libraries/${record.package.manifest.id}.novalib`,
          package: record.package,
          raw: record.raw,
        }));
      const resolved = await AppPackage.resolveLibraries({
        manifest: app.manifest,
        files: app.files,
        signature: app.signature,
        signing: app.signing,
        novabyte_app: app.novabyte_app,
        compiled_at: app.compiled_at,
      }, {
        trustStore: TrustStore.list(),
        revocationCheck: TrustStore.isRevoked,
        systemLibraryCatalog,
      });
      const availableHashes = new Set(stored.map(record => record.hash));
      for (const record of resolved.packages) {
        if (!availableHashes.has(record.hash)) {
          throw new Error(`Resolved library "${record.id}" is missing from shared storage`);
        }
      }

      const libraries = resolved.packages.map(record => {
        const manifest = record.package.manifest;
        const styles = (manifest.styles || []).map(file => decodeBase64Utf8(record.package.files[file]));
        return {
          id: manifest.id,
          exports: manifest.exports,
          entry: decodeBase64Utf8(record.package.files[manifest.entry]),
          styles,
          uses: manifest.uses || [],
        };
      });
      return libraryLoaderScript({ libraries, initial: app.manifest.uses });
    } catch (error) {
      const failure = new Error(`Library loading failed: ${error?.message || error}`, { cause: error });
      failure.code = 'LIBRARY_LOAD_FAILED';
      throw failure;
    }
  }

  async function importLibraryModule(source) {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    try {
      return await import(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function buildUnrestrictedLibraryApi(app, options = {}) {
    const uses = app?.manifest?.uses;
    if (!Array.isArray(uses) || uses.length === 0) return null;
    if (typeof AppPackage === 'undefined' || typeof AppPackage.resolveLibraries !== 'function') {
      throw new Error('Library verifier is unavailable');
    }
    if (typeof TrustStore === 'undefined'
        || typeof TrustStore.list !== 'function'
        || typeof TrustStore.isRevoked !== 'function') {
      throw new Error('Package trust store is unavailable');
    }

    const resolved = await AppPackage.resolveLibraries(app, {
      trustStore: options.trustStore || TrustStore.list(),
      revocationCheck: options.revocationCheck || TrustStore.isRevoked,
      systemLibraryCatalog: options.systemLibraryCatalog,
      fetchImpl: options.fetchImpl,
    });
    const packagesByHash = new Map(resolved.packages.map(record => [record.hash, record]));
    const packagesById = new Map(resolved.packages.map(record => [record.id, record]));
    const modules = new Map();
    const pending = new Map();
    const styles = [];
    const moduleImporter = options.moduleImporter || importLibraryModule;

    async function load(id) {
      if (modules.has(id)) return modules.get(id);
      if (pending.has(id)) return pending.get(id);
      const record = packagesById.get(id);
      if (!record) throw new Error(`Resolved library "${id}" is unavailable`);

      const task = (async () => {
        for (const hash of record.dependencies) {
          const dependency = packagesByHash.get(hash);
          if (!dependency) throw new Error(`Resolved dependency ${hash} for "${id}" is unavailable`);
          await load(dependency.id);
        }
        const manifest = record.package.manifest;
        for (const file of manifest.styles || []) {
          const style = document.createElement('style');
          style.dataset.novaLibrary = `${app.id}:${manifest.id}`;
          style.textContent = decodeBase64Utf8(record.package.files[file]);
          document.head.appendChild(style);
          styles.push(style);
        }

        const entry = decodeBase64Utf8(record.package.files[manifest.entry]);
        const module = await moduleImporter(entry);
        for (const name of manifest.exports) {
          if (!Object.prototype.hasOwnProperty.call(module, name)) {
            throw new Error(`Library "${id}" is missing export "${name}"`);
          }
        }
        modules.set(id, module);
        return module;
      })();
      pending.set(id, task);
      try {
        return await task;
      } finally {
        pending.delete(id);
      }
    }

    const api = Object.freeze({
      import: load,
      ready: Promise.all(uses.map(use => load(use.id))),
      dispose() {
        for (const style of styles) style.remove();
        styles.length = 0;
      },
    });
    try {
      await api.ready;
      return api;
    } catch (error) {
      api.dispose();
      throw error;
    }
  }

  function injectCapabilityShim(html, app, launchOptions = {}, libraryBootstrap = '') {
    if (typeof html !== 'string') return html;
    html = deferPackagedScripts(html);
    const restrictDirectNetwork = isVpnProviderGranted(app);
    const nestedWebviewOptedIn = !restrictDirectNetwork && isNestedWebviewOptedIn(app);
    const allowExternalFrames = !restrictDirectNetwork && isExternalFramesPermitted(app);
    const initialUrl = !restrictDirectNetwork && isNestedWebviewPermitted(app)
      && typeof launchOptions.url === 'string'
      && canNestedWebviewNavigate(app, launchOptions.url)
      ? resolveAndClassifyUrl(launchOptions.url).url
      : null;
    const ledgerBudgets = {
      requestTimeoutMs: StorageLedger.getBudget(app?.id, 'requestTimeoutMs'),
      httpBodyBytes: StorageLedger.getBudget(app?.id, 'httpBodyBytes'),
    };
    const shim = buildCapabilityShim(nestedWebviewOptedIn, initialUrl, ledgerBudgets, restrictDirectNetwork);
    const cspMeta = buildRelaxedCspMeta(allowExternalFrames, restrictDirectNetwork);
    // Add transparent document-root styling through the same unconditional
    // prefix path as the capability shim. This works for fragments or HTML
    // that omit/mangle <head>, because the HTML parser creates implied roots.
    const transparentStyle = app?.transparent
      ? '<style id="novaapp-transparent-root">html,body{background:transparent;}</style>\n'
      : '';
    // This string is embedded in an executable HTML <script>. Replacement
    // strings must produce literal backslash-u sequences in the output; using
    // '\u003c' at runtime would merely replace '<' with itself and leave
    // a caller-controlled </script> able to terminate the script element.
    const safeOptions = safeScriptJson(launchOptions || {});
    const launchOptionsShim = '<script>window.__NOVA_APP_OPTIONS__=' + safeOptions + ';<\/script>';
    const doctypeMatch = html.match(LEADING_DOCTYPE_RE);
    if (doctypeMatch) {
      const doctype = doctypeMatch[0];
      const rest = html.slice(doctype.length);
      return doctype + '\n' + transparentStyle + launchOptionsShim + '\n' + shim + '\n' + libraryBootstrap + '\n' + cspMeta + '\n' + rest;
    }
    return transparentStyle + launchOptionsShim + '\n' + shim + '\n' + libraryBootstrap + '\n' + cspMeta + '\n' + html;
  }

  // Adds one module per linkable namespace to the served files and returns the
  // import map pointing "nova:<name>" at them. Namespaces the manifest does not
  // link get a module that throws, so the app sees why its import failed.
  function buildImportMap(app, files) {
    if (typeof AppPackage === 'undefined' || typeof AppPackage.resolveLinks !== 'function') {
      if (app.manifest?.link === undefined) return '';
      throw new Error('Linker is unavailable');
    }
    const { names, errors } = AppPackage.resolveLinks(app.manifest?.link);
    if (errors.length) throw new Error(errors.join('; '));
    // Map addresses resolve against the entry document, which may be nested.
    const root = '../'.repeat(app.entry.split('/').length - 1) || './';
    const imports = {};
    for (const name of Object.keys(AppPackage.LINKABLE)) {
      const linked = names.includes(name);
      const path = `__nova/${name}.js`;
      if (Object.hasOwn(files, path)) {
        if (linked) throw new Error(`${path} is reserved for linking`);
        continue;
      }
      // The default export has to exist even when throwing, or Chromium reports
      // a missing export before this module ever runs.
      const global = name === 'os' ? 'window.novaOS' : `window.nova.${name}`;
      const source = linked
        // Some members, such as browser, exist only for apps that opted in.
        ? `const api = ${global};\nif (api === undefined) throw new Error('nova:${name} is not available to this app');\nexport default api;\n`
        : `export default null;\nthrow new Error('nova:${name} is not linked: add "${name}" to "link" in manifest.json');\n`;
      files[path] = encodeBase64Utf8(source);
      imports[`nova:${name}`] = root + path;
    }
    return `<script type="importmap">${safeScriptJson({ imports })}<\/script>\n`;
  }

  // App loading

  function navigateInitialWebview(webview, url) {
    if (webview.tagName === 'IFRAME') {
      webview.src = url;
      return;
    }
    const systemWebview = window.NovaSystemWebview;
    if (typeof systemWebview?.navigateInitial === 'function') {
      systemWebview.navigateInitial(webview, url);
      return;
    }
    webview.src = url;
  }

  // Load app content into a sandbox. For webapps (external URLs), validates
  // the protocol before assigning to webview.src — without this, a malicious
  // manifest could specify javascript: or file: URLs.
  // Sandbox tokens for the documents served to this guest. The lifecycle
  // stores the webview's token set on the element when it creates the
  // webview; the server turns it into a CSP `sandbox` directive, which —
  // unlike the attribute on NW.js — gives the page an opaque origin unless
  // the app holds the sandbox:same-origin opt-in. A webview created without
  // it sends nothing and the server applies its default (sandboxed) set.
  function servingSandboxPolicy(webview) {
    return typeof webview.__novaSandboxPolicy === 'string' ? { sandbox: webview.__novaSandboxPolicy } : {};
  }

  async function loadAppContent(webview, app, state, launchOptions = {}) {
    if (app.type === 'webapp' && app.url) {
      const rejectWebapp = (message, logMessage) => {
        log('error', `Rejected webapp URL for ${app.name}: ${logMessage || message}`);
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'AppSandbox', category: 'security', severity: 'error', message: `Rejected webapp URL for ${app.name}: ${logMessage || message}`, data: { appId: app.id, url: app.url } });
        }
        showErrorPage(webview, app, message);
      };

      // Web apps must name an absolute remote target. A relative URL would
      // resolve against the OS's own origin, and credentials in the URL are
      // never legitimate for a launcher.
      let target;
      try {
        target = new URL(app.url);
      } catch {
        rejectWebapp('Invalid URL: a web app needs an absolute http(s) URL');
        return;
      }
      if (target.username || target.password) {
        rejectWebapp('Invalid URL: credentials are not allowed');
        return;
      }
      if (target.origin === window.location.origin) {
        rejectWebapp('Invalid URL: a web app cannot open the OS itself');
        return;
      }

      const classified = resolveAndClassifyUrl(app.url);
      if (!classified.valid) {
        rejectWebapp(`Invalid URL: ${classified.error}`, classified.error);
        return;
      }

      // Same network gates a nested webview navigation has to pass.
      // net:external is low risk, so policy grants it on first launch (a
      // user revocation still sticks). Local/private targets are never
      // auto-granted: the user is asked once, with the host spelled out.
      let allowed = false;
      try {
        if (classified.isInternal) {
          allowed = grantedFor(app, 'net:internal');
          if (!allowed && typeof AppPermissionManager !== 'undefined') {
            allowed = await AppPermissionManager.requestPermission('net:internal', app.id, {
              reason: `${app.name} wants to open ${target.host}, a device or service on your local network.`,
              permanent: true,
            }) === true;
          }
        } else {
          await AppPermissionManager?.autoGrantLowRisk?.('net:external', app.id);
          allowed = grantedFor(app, 'net:external');
        }
      } catch (error) {
        log('warn', `Webapp permission check failed for ${app.name}:`, error?.message || error);
        allowed = false;
      }
      if (!allowed) {
        rejectWebapp(
          classified.isInternal ? 'Local network access was not granted for this app' : 'Internet access is turned off for this app',
          `${classified.isInternal ? 'net:internal' : 'net:external'} not granted`,
        );
        return;
      }

      navigateInitialWebview(webview, classified.url);
      return;
    }

    if (app.entry && app.files && app.files[app.entry]) {
      try {
        const sandboxId = webview.dataset.sandboxId;
        const libraryBootstrap = await buildLibraryBootstrap(app);
        // Inject the capability shim into the entry HTML before registering.
        // Use UTF-8-safe base64 so non-ASCII content survives the round-trip.
        const shimmedFiles = Object.assign({}, app.files);
        const rawHtml = decodeBase64Utf8(shimmedFiles[app.entry]);
        const allowExternalFrames = isExternalFramesPermitted(app);
        const isFrame = webview.tagName === 'IFRAME';
        const frameBootstrap = isFrame ? buildIframeBootstrap(webview.__novaIframeToken) : '';
        const importMap = buildImportMap(app, shimmedFiles);
        shimmedFiles[app.entry] = encodeBase64Utf8(injectCapabilityShim(rawHtml, app, launchOptions, importMap + libraryBootstrap + frameBootstrap));

        const regRes = await fetch('/api/apps/serve/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // appId requests the stable per-app serving alias (sandbox_<appId>,
          // no unique suffix) alongside this launch's own session path. Dropped
          // from the JSON entirely when the id isn't alias-eligible.
          body: JSON.stringify(isFrame
            ? { sandboxId, files: shimmedFiles, allowExternalFrames, runtime: 'iframe' }
            : { sandboxId, files: shimmedFiles, allowExternalFrames, appId: stableServeAppId(app.id) || undefined, ...servingSandboxPolicy(webview) }),
        });
        if (!regRes.ok) throw new Error(`File registration failed: ${regRes.status}`);
        const { baseUrl, frameBaseUrl } = await regRes.json();
        if (isFrame) {
          if (!frameBaseUrl) throw new Error('App origin unavailable');
          webview.src = frameBaseUrl + '/' + app.entry;
          return;
        }
        navigateInitialWebview(webview, window.location.origin + baseUrl + '/' + app.entry);
      } catch (error) {
        log('error', `Failed to load app content for ${app.name}:`, error);
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'AppSandbox', category: 'apps', severity: 'error', message: `Failed to load content for ${app.name}: ${error?.message || error}`, data: { appId: app.id } });
        }
        const failure = error?.code === 'LIBRARY_LOAD_FAILED' ? error.message : 'Failed to load app content';
        if (webview.tagName === 'IFRAME') {
          const safe = String(failure).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
          webview.srcdoc = '<!doctype html><meta charset="utf-8"><body style="font:14px sans-serif;padding:24px">' + safe + '</body>';
          return;
        }
        showErrorPage(webview, app, failure);
      }
    } else {
      createDefaultAppShell(webview, app, state);
    }
  }

  // Build the default app shell for apps without content. Uses
  // JSON.stringify for the app.id interpolation into the inline script —
  // escapeHtml is wrong for JS string context (it would insert HTML entities
  // literally inside a JS string).
  async function createDefaultAppShell(webview, app, state) {
    const safeAppId = JSON.stringify(app.id || '');
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        ${RELAXED_CSP_META}
        <title>${escapeHtml(app.name)}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 20px;
          }
          .app-container { text-align: center; max-width: 600px; }
          .app-icon { font-size: 64px; margin-bottom: 20px; }
          h1 { font-size: 32px; margin-bottom: 10px; }
          p { font-size: 16px; opacity: 0.9; margin-bottom: 30px; }
          .status {
            background: rgba(255,255,255,0.1);
            padding: 15px 25px;
            border-radius: 8px;
            font-size: 14px;
          }
          .api-status {
            margin-top: 20px;
            padding: 10px;
            background: rgba(0,0,0,0.2);
            border-radius: 4px;
            font-family: monospace;
            font-size: 12px;
          }
        </style>
      </head>
      <body>
        <div class="app-container">
          <div class="app-icon">${escapeHtml(app.icon || '📱')}</div>
          <h1>${escapeHtml(app.name)}</h1>
          <p>${escapeHtml(app.description || 'A NovaByte Application')}</p>
          <div class="status">
            <strong>Version:</strong> ${escapeHtml(app.version)}<br>
            <strong>Author:</strong> ${escapeHtml(app.author)}<br>
            <strong>Type:</strong> ${escapeHtml(app.type)}<br>
            <strong>Status:</strong> Running in Sandbox
          </div>
          <div class="api-status" id="apiStatus">
            Initializing API bridge...
          </div>
        </div>
        <script>
          // The capability shim (injected into <head> above) fires
          // nova:ready automatically on load. This script just listens
          // for the resulting bridge-ready signal and updates the status
          // indicator — it does NOT fire a second nova:ready (the old
          // version did, which raced the shim's own ready call and
          // produced a duplicate handshake on every launch).
          (function() {
            function markReady(ok) {
              var el = document.getElementById('apiStatus');
              if (el) el.textContent = ok ? 'API Bridge: Connected ✓' : 'API Bridge: Connection failed';
            }
            if (window.nova && window.nova.ipc) {
              // The shim already fired nova:ready; just listen for its
              // resolution via the shared __novaPermResponse surface the
              // shim populates when the ready response arrives.
              var checkReady = function() {
                if (window.__novaPermResponse) {
                  markReady(true);
                } else {
                  setTimeout(checkReady, 100);
                }
              };
              setTimeout(checkReady, 100);
            } else {
              markReady(false);
            }
          })();
        </script>
      </body>
      </html>
    `;

    try {
      const sandboxId = webview.dataset.sandboxId;
      const regRes = await fetch('/api/apps/serve/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sandboxId, files: { 'index.html': encodeBase64Utf8(html) }, ...servingSandboxPolicy(webview) }),
      });
      if (!regRes.ok) throw new Error(`Registration failed: ${regRes.status}`);
      const { baseUrl } = await regRes.json();
      navigateInitialWebview(webview, window.location.origin + baseUrl + '/index.html');
    } catch (error) {
      log('error', `Failed to create default shell for ${app.name}:`, error);
    }
  }

  // Show an error page in the sandbox when app content fails to load.
  async function showErrorPage(webview, app, message) {
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        ${RELAXED_CSP_META}
        <title>Error - ${escapeHtml(app.name)}</title>
        <style>
          body { font-family: sans-serif; padding: 40px; text-align: center; }
          .error { color: #e74c3c; font-size: 48px; margin-bottom: 20px; }
          h1 { color: #2c3e50; }
          p { color: #7f8c8d; }
        </style>
      </head>
      <body>
        <div class="error">⚠</div>
        <h1>Failed to Load Application</h1>
        <p><strong>${escapeHtml(app.name)}</strong></p>
        <p>${escapeHtml(message)}</p>
        <p><small>App ID: ${escapeHtml(app.id)}</small></p>
      </body>
      </html>
    `;
    try {
      const sandboxId = webview.dataset.sandboxId;
      const regRes = await fetch('/api/apps/serve/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sandboxId, files: { 'error.html': encodeBase64Utf8(html) }, ...servingSandboxPolicy(webview) }),
      });
      if (!regRes.ok) throw new Error(`Registration failed: ${regRes.status}`);
      const { baseUrl } = await regRes.json();
      navigateInitialWebview(webview, window.location.origin + baseUrl + '/error.html');
    } catch (e) {
      log('error', `Could not show error page for ${app.name}:`, e);
    }
  }

  // Sandbox attribute sanitisation

  // Build a safe sandbox attribute string from an app's sandbox config.
  //
  // allow-same-origin is NOT included by default for third-party apps. Including
  // it lets the guest access its own cookies, localStorage, and sessionStorage
  // on the shared origin — increasing the blast radius of any XSS inside the
  // sandbox. The same-document <iframe> sandbox-escape also applies when
  // combined with allow-scripts.
  //
  // In a <webview>, the real isolation boundary is the separate renderer
  // process, so the DOM-level escape risk is lower than for a same-document
  // iframe. However, the IPC bridge depends on `window.location.origin` matching
  // between the parent and the webview. Without allow-same-origin the origin
  // becomes opaque and postMessage silently drops.
  //
  // Sandboxed apps must explicitly opt in via allowSameOrigin and hold the
  // separate sandbox:same-origin grant. Packages approved for unrestricted
  // host execution return before this function is needed.
  //
  // Runtime fact (2026-12 audit, verified on NW.js 0.123.0): NW.js does not
  // apply `sandbox` to a <webview> at all — it reads only allowtransparency,
  // allowscaling, autosize (+ width/height), name, partition, src and
  // allownw. The attribute alone therefore decides nothing. The same string
  // is sent with the serve registration (see servingSandboxPolicy below) and
  // returned as a CSP `sandbox` directive on every HTML document the guest
  // loads (APP_SERVE_SANDBOX_TOKENS in server/core/index.js), which NW.js
  // does honour: without allow-same-origin the page has an opaque origin and
  // DOM storage throws; with it the page runs at its app-serving origin with
  // working DOM storage in the app's Chromium partition.
  function sanitizeSandboxAttr(sandboxConfig, appId, fullyUnrestricted = false, app = null) {
    if (fullyUnrestricted) return '';
    const isExplicitOptIn = sandboxConfig && typeof sandboxConfig === 'object' && sandboxConfig.allowSameOrigin === true;
    const sameOriginPermitted = isExplicitOptIn
      && (app ? grantedFor(app, 'sandbox:same-origin') : AppPermissionManager?.isGranted('sandbox:same-origin', appId));

    const tokens = new Set();
    if (sameOriginPermitted) {
      tokens.add('allow-same-origin');
    }

    // Parse the manifest's sandbox config into a token set so we can
    // match exact tokens rather than substring-contains (which would
    // wrongly accept e.g. "allow-scripts-foo" as "allow-scripts").
    //
    // allow-popups-to-escape-sandbox used to be granted purely from the
    // manifest's own self-declaration, with no permission check — a popup
    // that escapes the sandbox is a fully unrestricted browsing context,
    // so user consent is mandatory. But pinning the token to the grant
    // state AT SANDBOX CREATION was its own bug: an app that asked for
    // sandbox:escape-popups after launch — the documented
    // requestPermission-at-first-use pattern — got a webview whose sandbox
    // attribute was missing the token, so its popups silently STAYED
    // SANDBOXED (opaque 'null' origin). The window.opener.postMessage relay
    // from a provider callback page still ran — attach() preserves the
    // opener — but every message arrived with event.origin 'null', and
    // OAuth flows died with "popup closed before sign-in completed" and
    // nothing in any log. Consent now lives where the decision is actually
    // made: setupSandboxPopupHandler checks sandbox:escape-popups per popup
    // at newwindow time. The token here therefore only follows the
    // publisher's INTENT — a grant obtained mid-session applies to the very
    // next window.open(), and a revoked one stops applying immediately,
    // without ever rewriting this attribute.
    //
    // The manifest opt-in is the TOP-LEVEL allowPopupsToEscapeSandbox field
    // (see isEscapePopupsOptedIn above). Reading it from the sandbox object
    // instead is what originally broke the whole feature: NOVAAPP.md and
    // the studio both document the top-level location, so a compliant
    // manifest never satisfied that gate and the token was never added.
    // Direct callers that pass no `app` object keep the legacy opt-in
    // locations for compatibility: the in-sandbox-object flag, or the token
    // itself in a string-form config.
    const popupsOptedIn = app
      ? isEscapePopupsOptedIn(app)
      : (sandboxConfig && typeof sandboxConfig === 'object' && sandboxConfig.allowPopupsToEscapeSandbox === true)
        || (typeof sandboxConfig === 'string' && sandboxConfig.split(/\s+/).includes('allow-popups-to-escape-sandbox'));

    const requestedTokens = new Set();
    if (sandboxConfig && typeof sandboxConfig === 'object') {
      if (sandboxConfig.allowScripts === true) requestedTokens.add('allow-scripts');
      if (sandboxConfig.allowForms === true) requestedTokens.add('allow-forms');
      // allow-popups-to-escape-sandbox only decides whether an OPENED popup
      // inherits the sandbox; it cannot conjure popups that allow-popups
      // never unlocked. Opting in therefore implies allow-popups. The escape
      // token itself is NOT added here — it is added once at the final token
      // level below, so every config shape gets identical treatment.
      if (sandboxConfig.allowPopups === true || popupsOptedIn) requestedTokens.add('allow-popups');
      if (sandboxConfig.allowModals === true) requestedTokens.add('allow-modals');
    } else if (typeof sandboxConfig === 'string') {
      for (const tok of sandboxConfig.split(/\s+/)) {
        // The escape token is never forwarded as a plain token here — a
        // string mentioning it is treated as the opt-in instead (see
        // popupsOptedIn above) and the token itself is added once at the
        // final token level below. Consent for the escaped popups it
        // produces is enforced per popup in setupSandboxPopupHandler.
        if (tok && tok !== 'allow-popups-to-escape-sandbox') requestedTokens.add(tok);
      }
    }

    // Only forward tokens we explicitly recognize — a manifest that asks
    // for "allow-top-navigation" or other exotic tokens gets them dropped
    // rather than passed through uninspected.
    const KNOWN_TOKENS = ['allow-scripts', 'allow-forms', 'allow-popups', 'allow-popups-to-escape-sandbox', 'allow-modals'];
    for (const tok of KNOWN_TOKENS) {
      if (requestedTokens.has(tok)) tokens.add(tok);
    }

    // allow-downloads: without this token, Chromium silently drops any
    // download triggered inside the webview (blob URL + <a download>,
    // navigation to a Content-Disposition: attachment response, etc).
    // It's a per-click, user-gesture-gated action — the OS-native save
    // dialog is the actual security boundary, not this token — so it's
    // safe to include in the default set alongside the other baseline
    // interaction tokens rather than gating it behind a manifest
    // permission the user has to grant separately.
    if (tokens.size === 0) {
      tokens.add('allow-scripts');
      tokens.add('allow-forms');
      tokens.add('allow-popups');
      tokens.add('allow-modals');
      tokens.add('allow-downloads');
    } else if (!tokens.has('allow-downloads')) {
      tokens.add('allow-downloads');
    }

    // The escape opt-in is applied once, at the final token level, so it
    // covers every config shape — object, string, or NO sandbox config at
    // all. That last case is the common one for a compliant manifest:
    // allowPopupsToEscapeSandbox is a top-level field, so the publisher may
    // never declare a sandbox object and the default set above is what
    // runs. Without this block the object-branch-only handling would still
    // leave every config-less app unable to open escape popups.
    //
    // This deliberately does NOT consult the sandbox:escape-popups grant:
    // the attribute is the publisher's intent, not the consent decision —
    // consent is enforced per popup in setupSandboxPopupHandler, which sees
    // the LIVE grant state every time a popup is opened, including grants
    // that arrived after this webview was created.
    if (popupsOptedIn) {
      tokens.add('allow-popups');
      tokens.add('allow-popups-to-escape-sandbox');
    }

    const attr = Array.from(tokens).join(' ');
    log('debug', `sandbox attrs for ${appId || 'unknown'}: ${attr}`);
    return attr;
  }

  // Popup display path for sandboxed apps.
  //
  // The sandbox attribute alone never shows a popup. Chromium only spawns
  // the popup when the sandbox tokens permit it (allow-popups, plus
  // allow-popups-to-escape-sandbox for popups that leave the sandbox
  // behind), but the embedder is then responsible for giving the spawned
  // window a surface — attach() it into a webview we own, or discard() it.
  // With no newwindow handler on sandbox webviews, every spawned popup was
  // silently discarded, so even an app with the full sandbox:escape-popups
  // double gate (top-level allowPopupsToEscapeSandbox + user grant) got
  // literally nothing when it called window.open().
  //
  // The handler mirrors the Nova Browser's popup policy: permitted popups
  // attach into an OS-owned overlay card (title bar with the target URL and
  // a close button) over the app's own content, so window.close() inside
  // the popup keeps working via the preserved opener relationship. Whether
  // the popup content is sandboxed or escaped is Chromium's decision from
  // the opener's sandbox tokens — attach() is only the display surface, so
  // this single handler serves both the plain allow-popups case and the
  // sandbox:escape-popups case.
  function setupSandboxPopupHandler(webview, app, options = {}) {
    const { sandboxAttr = '', partitionId = '', state = null } = options;
    const sandboxTokens = new Set(
      typeof sandboxAttr === 'string' && sandboxAttr
        ? sandboxAttr.split(/\s+/).filter(Boolean)
        : []
    );
    // An unsandboxed guest (no sandbox attribute at all — the deliberate
    // fully-unrestricted hand-off) has no token restrictions, so popups are
    // permitted exactly as they would be for any unsandboxed page.
    const popupsPermitted = sandboxAttr === '' ? true : sandboxTokens.has('allow-popups');

    // Operator-facing one-liners. The popup path used to log nothing at info
    // level (decisions were debug-gated or silent), so a serial capture of a
    // failing OAuth flow showed pages loading but could not say WHY the relay
    // died — sandboxed spawn, missing grant, or popup closed mid-flow were
    // indistinguishable. Every decision below now leaves one line.
    const appId = app?.id || app?.name || 'unknown';
    const shortUrl = u => (typeof u === 'string' && u.length > 120 ? `${u.slice(0, 117)}...` : u);
    const logPopup = message => log('info', `popup: app=${appId} ${message}`);

    const openPopupOverlays = new Set();
    const popupCloseActions = new Map();
    const closeOverlay = backdrop => {
      openPopupOverlays.delete(backdrop);
      const closeAction = popupCloseActions.get(backdrop);
      popupCloseActions.delete(backdrop);
      try { closeAction?.(); } catch (error) { log('warn', 'popup cleanup failed', error); }
      try { backdrop.remove(); } catch (e) { log('debug', 'popup overlay removal failed', e); }
    };

    const onNewWindow = event => {
      const popupWindow = event?.window;
      let popupDiscarded = false;
      const discard = () => {
        if (popupDiscarded) return;
        popupDiscarded = true;
        try { popupWindow?.discard?.(); } catch (e) { log('debug', 'popup discard failed', e); }
      };

      if (isVpnBoundaryRequired(app)) {
        logPopup(`blocked: VPN provider apps cannot open unmanaged network windows url=${shortUrl(event?.targetUrl)}`);
        discard();
        return;
      }

      if (!popupsPermitted) {
        // The sandbox tokens already told the guest popups are blocked —
        // discard explicitly so no embedder default leaks a surface through.
        logPopup('blocked: sandbox attribute forbids popups');
        discard();
        return;
      }

      // Escape-capable popups are unsandboxed browsing contexts, so the
      // sandbox:escape-popups consent is checked HERE, per popup, instead of
      // only being baked into the sandbox attribute at creation time. The
      // old creation-time snapshot silently stranded apps that requested the
      // permission after launch: the attribute lacked the escape token, the
      // popup spawned sandboxed (opaque origin), and every postMessage relay
      // from a provider callback page arrived with event.origin 'null' and
      // was dropped — OAuth flows died as "popup closed before sign-in
      // completed". Checking at use time means a grant that arrives
      // mid-session applies to the very next window.open(), and a revoked
      // one stops applying immediately.
      //
      // Fail-closed: a missing manager or unexpected throw counts as
      // ungranted, same rule as isNestedWebviewPermitted.
      const escapeTokenInAttr = sandboxTokens.has('allow-popups-to-escape-sandbox');
      let escapeGranted = false;
      try {
        escapeGranted = escapeTokenInAttr
          && grantedFor(app, 'sandbox:escape-popups');
      } catch (e) {
        log('debug', 'escape-popups grant check failed', e);
      }
      if (!escapeGranted && escapeTokenInAttr) {
        // The attribute let Chromium spawn this popup UNSANDBOXED already —
        // displaying it would hand out exactly what the consent gate exists
        // to guard, so the only safe outcome is a discard (the guest sees
        // the popup fail to open, which is what an ungranted popup means).
        logPopup(`discarded: escape token in attribute but sandbox:escape-popups not granted (fail-closed) url=${shortUrl(event?.targetUrl)}`);
        discard();
        return;
      }

      const url = typeof event.targetUrl === 'string' ? event.targetUrl : '';
      if (!url || url === 'about:blank' || url.startsWith('javascript:')) {
        // Nothing safe to display — same policy as the browser's newwindow
        // handler for un-navigable popup targets.
        logPopup(`discarded: un-navigable popup target url=${shortUrl(url)}`);
        discard();
        return;
      }

      const contentEl = state?.content;
      if (!contentEl || typeof contentEl.appendChild !== 'function') {
        logPopup('discarded: no app content element available to host the overlay');
        discard();
        return;
      }

      logPopup(escapeGranted
        ? `displayed unsandboxed (sandbox:escape-popups granted) url=${shortUrl(url)}`
        : `displayed SANDBOXED: attribute lacks allow-popups-to-escape-sandbox (app did not opt in) — this popup runs at an opaque origin, so provider relays arrive with event.origin 'null' and a receiving-side origin check will drop them url=${shortUrl(url)}`);

      let backdrop = null;
      let popupAttached = false;
      try {
        const hostWidth = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1024;
        const hostHeight = (typeof window !== 'undefined' && Number(window.innerHeight)) || 768;
        const popupWidth = Math.min(Math.max(Number(event.initialWidth) || 520, 360), Math.round(hostWidth * 0.75));
        const popupHeight = Math.min(Math.max(Number(event.initialHeight) || 620, 300), Math.round(hostHeight * 0.85));

        backdrop = document.createElement('div');
        backdrop.style.cssText = 'position:absolute;inset:0;z-index:9999;background:rgba(0,0,0,0.45);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;';

        const card = document.createElement('div');
        card.style.cssText = `width:${popupWidth}px;height:${popupHeight}px;background:var(--bg,#1e1e2e);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 24px 64px rgba(0,0,0,0.6);border:1px solid rgba(255,255,255,0.08);`;

        const bar = document.createElement('div');
        bar.style.cssText = 'height:36px;min-height:36px;background:var(--bg2,#181825);display:flex;align-items:center;padding:0 10px;gap:8px;border-bottom:1px solid rgba(255,255,255,0.06);user-select:none;';
        const barTitle = document.createElement('span');
        barTitle.style.cssText = 'flex:1;font-size:12px;opacity:0.6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        barTitle.textContent = url;
        const barClose = document.createElement('button');
        barClose.type = 'button';
        barClose.textContent = '✕';
        barClose.setAttribute('aria-label', 'Close popup');
        barClose.style.cssText = 'background:none;border:none;color:inherit;opacity:0.5;cursor:pointer;font-size:13px;padding:2px 6px;border-radius:4px;';
        bar.append(barTitle, barClose);

        const popupWebview = document.createElement('webview');
        popupWebview.style.cssText = 'flex:1;width:100%;border:none;';
        // The popup shares the app's own storage partition (OAuth sessions,
        // external checkouts) but nothing else: no node integration, no
        // remote module. No sandbox attribute is set here on purpose — the
        // popup's security context is already fixed by Chromium from the
        // opener's sandbox tokens, and attach() only supplies the surface.
        popupWebview.setAttribute('nodeintegration', 'false');
        popupWebview.setAttribute('enableremotemodule', 'false');
        popupWebview.setAttribute('partition', `persist:${partitionId}`);

        // Popups are separate webviews, so the opener's permission gate does
        // not cover them. Without this, geolocation/camera/mic requests from a
        // popup fall through to the runtime's own prompt even for apps that
        // never declared those permissions.
        const detachPopupPermissionGate = setupPermissionRequestGate(popupWebview, app);

        card.append(bar, popupWebview);
        backdrop.appendChild(card);

        // Track the last committed URL so the close line says WHERE the
        // popup died: still on a provider page (closed early — watchdog or
        // user) vs already back on the app callback (relay path reached).
        // `loadcommit` is the only navigation event NW.js emits for a guest
        // (`did-navigate`/`did-navigate-in-page` are Electron's), so in-page
        // URL changes are not tracked.
        let lastPopupUrl = url;
        const trackPopupUrl = e => { if (typeof e?.url === 'string' && e.url) lastPopupUrl = e.url; };
        popupWebview.addEventListener('loadcommit', trackPopupUrl);

        const closePopup = source => () => {
          logPopup(`overlay closed (${source}) lastUrl=${shortUrl(lastPopupUrl)}`);
          try { detachPopupPermissionGate(); } catch (_) { /* popup already torn down */ }
          closeOverlay(backdrop);
        };
        barClose.addEventListener('click', closePopup('titlebar'));
        popupWebview.addEventListener('close', closePopup('popup window.close'));

        // Same guest console mirror as createSandbox, scoped to this popup.
        // The relay half of an OAuth flow runs HERE — the provider's pages
        // and the app's callback.html are the popup's documents, so the
        // decisive probe lines ("callback fired, opener present/absent,
        // relay posted") surface only if this webview's console reaches
        // serial. Prefix distinguishes popup lines from app-window lines;
        // share the same throttle budget (see createSandbox).
        // Chromium names this event 'consolemessage' (no hyphen).
        popupWebview.addEventListener('consolemessage', e => {
          const entry = describeGuestConsole(e);
          if (entry) log(entry.level, `popup console app=${appId}${entry.text}`);
        });

        openPopupOverlays.add(backdrop);
        popupCloseActions.set(backdrop, () => {
          if (!popupAttached) discard();
        });
        contentEl.appendChild(backdrop);
        // attach() is what actually binds the spawned window into our
        // popupWebview — it can throw if the popup was already consumed, in
        // which case we tear the overlay back down and discard.
        const attachPopup = () => {
          try {
            popupWindow.attach(popupWebview);
            popupAttached = true;
          } catch (error) {
            discard();
            throw error;
          }
        };
        attachPopup();
      } catch (e) {
        log('warn', `Could not display popup for ${app?.name || app?.id || 'unknown app'}`, e);
        if (backdrop) closeOverlay(backdrop);
        discard();
      }
    };

    webview.addEventListener('newwindow', onNewWindow);
    return () => {
      webview.removeEventListener('newwindow', onNewWindow);
      for (const backdrop of [...openPopupOverlays]) closeOverlay(backdrop);
    };
  }

function _resetWebviewState() {
  _isolatedTransportScriptCache = null;
}

const SandboxWebviewKit = {
  APP_SERVE_APP_ID_PATTERN, APP_SERVE_HEARTBEAT_INTERVAL_MS, BRIDGE_MARKER, describeGuestConsole, LEADING_DOCTYPE_RE, RELAXED_CSP_META, buildCapabilityShim, decodeWsFrame, buildIframeBootstrap, buildIsolatedTransportScript, buildLibraryBootstrap, buildNovaOSFacadeSource, buildPipFrameScript, buildRelaxedCspMeta, buildUnrestrictedLibraryApi, canNestedWebviewNavigate, createDefaultAppShell, deferPackagedScripts, handleNestedWebview, importLibraryModule, injectCapabilityShim, isEscapePopupsOptedIn, isIframeRuntimeOptedIn, isNestedWebviewOptedIn, isIframePermitted, isNestedWebviewPermitted, libraryLoaderScript, loadAppContent, safeScriptJson, sanitizeSandboxAttr, setupErrorHandling, setupPermissionRequestGate, setupSandboxPopupHandler, showErrorPage, stableServeAppId,
  _resetState: _resetWebviewState,
};
g.SandboxWebviewKit = SandboxWebviewKit;

export { SandboxWebviewKit };

