/* NovaByte System Webview host */
(() => {
  'use strict';

  const sandboxStates = new Map();
  const CAPTURE_TIMEOUT_MS = 1500;
  const INITIAL_WEBVIEW_START_DELAY_MS = 250;
  const MAX_ANNOTATION_EXPORT_LENGTH = 2_000_000;
  const pendingInitialNavigations = [];
  const pendingInitialNavigationsByView = new WeakMap();
  const startedInitialNavigations = new WeakSet();
  let initialNavigationTimer = null;
  let lastInitialNavigationAt = 0;
  // Every name here is an NW.js <webview> event. `loaderror`, `crashed` and
  // `did-fail-load` are Electron's; NW.js never emits them, so forwarding them
  // only added listeners that could not run. A failed top-level load arrives
  // as `loadabort` ({url, isTopLevel, reason}); a guest that crashed or exited
  // abnormally arrives as `exit` with `reason` `crash` or `abnormal` — the
  // same mapping NovaBrowserView applies for `navigation-error` and `crash`.
  const WEBVIEW_EVENTS = [
    'loadstart', 'loadredirect', 'loadcommit', 'loadstop', 'contentload',
    'loadabort', 'close', 'exit',
    'enter-html-full-screen', 'leave-html-full-screen', 'unresponsive',
    'responsive', 'permissionrequest', 'consolemessage',
  ];
  const colorSchemeDebugger = window.chrome?.debugger || null;
  const colorSchemeGuests = new Map();
  const colorSchemeSessions = new Map();
  const colorSchemeTargetOwners = new Map();
  const colorSchemeTargetRequests = new Map();
  let colorSchemeDebuggerUnavailableWarned = false;

  function callColorSchemeDebugger(method, ...args) {
    return new Promise((resolve, reject) => {
      try {
        colorSchemeDebugger[method](...args, (...results) => {
          const error = window.chrome?.runtime?.lastError;
          if (error) reject(new Error(error.message));
          else resolve(results[0]);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  function normalizeColorSchemeUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl) return '';
    try {
      const url = new URL(rawUrl);
      url.hash = '';
      return url.href;
    } catch {
      return rawUrl;
    }
  }

  function selectedColorScheme() {
    const rootScheme = document.documentElement?.style?.colorScheme;
    return rootScheme === 'light' ||
      (!rootScheme && window.OS?.settings?.get?.('theme') === 'nova-light')
      ? 'light'
      : 'dark';
  }

  function colorSchemeDebuggeeKey(debuggee) {
    return `${debuggee.targetId}:${debuggee.sessionId || ''}`;
  }

  async function applyColorSchemeToTarget(debuggee) {
    await callColorSchemeDebugger(
      'sendCommand',
      debuggee,
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'prefers-color-scheme', value: selectedColorScheme() }] }
    );
  }

  async function configureColorSchemeTarget(target, debuggee) {
    if (target.type !== 'other') {
      try {
        await callColorSchemeDebugger(
          'sendCommand',
          debuggee,
          'Target.setAutoAttach',
          {
            autoAttach: true,
            waitForDebuggerOnStart: false,
            flatten: true,
            filter: [
              { type: 'page', exclude: false },
              { type: 'iframe', exclude: false },
              { type: 'other', exclude: false },
            ],
          }
        );
      } catch (error) {
        console.warn('[SystemWebview] Could not auto-attach nested targets for color scheme:', error.message);
      }
    }
    await applyColorSchemeToTarget(debuggee);
  }

  async function applyColorSchemeTargetOnce(target) {
    const targetId = target.id;
    const existing = [...colorSchemeSessions.values()].find(
      session => session.targetId === targetId && !session.sessionId
    );
    if (existing) {
      await applyColorSchemeToTarget(existing);
      return;
    }

    const pending = colorSchemeTargetRequests.get(targetId);
    if (pending) {
      await pending;
      const debuggee = colorSchemeSessions.get(`${targetId}:`);
      if (debuggee) await applyColorSchemeToTarget(debuggee);
      return;
    }

    const request = (async () => {
      const debuggee = { targetId };
      await callColorSchemeDebugger('attach', debuggee, '1.3');
      if (!colorSchemeTargetOwners.get(targetId)?.size) {
        await callColorSchemeDebugger('detach', debuggee);
        return;
      }
      colorSchemeSessions.set(colorSchemeDebuggeeKey(debuggee), debuggee);
      await configureColorSchemeTarget(target, debuggee);
    })();
    colorSchemeTargetRequests.set(targetId, request);
    try {
      await request;
    } catch (error) {
      console.warn('[SystemWebview] Could not apply color scheme to webview target:', target.url, error.message);
    } finally {
      if (colorSchemeTargetRequests.get(targetId) === request) {
        colorSchemeTargetRequests.delete(targetId);
      }
    }
  }

  async function syncColorSchemeGuest(view) {
    const record = colorSchemeGuests.get(view);
    if (!record) return;

    const candidates = new Set(record.urls);
    const currentSrc = normalizeColorSchemeUrl(view.src);
    if (currentSrc) candidates.add(currentSrc);
    if (!candidates.size) return;
    if (!colorSchemeDebugger?.getTargets || !colorSchemeDebugger?.attach ||
        !colorSchemeDebugger?.sendCommand) {
      if (!colorSchemeDebuggerUnavailableWarned) {
        console.warn('[SystemWebview] Chromium debugger API is unavailable; webview color-scheme synchronization is disabled.');
        colorSchemeDebuggerUnavailableWarned = true;
      }
      return;
    }

    try {
      const targets = await callColorSchemeDebugger('getTargets');
      const matches = (targets || []).filter(target =>
        ['page', 'other'].includes(target.type) &&
        candidates.has(normalizeColorSchemeUrl(target.url))
      );
      for (const target of matches) {
        record.targetIds.add(target.id);
        const owners = colorSchemeTargetOwners.get(target.id) || new Set();
        owners.add(view);
        colorSchemeTargetOwners.set(target.id, owners);
        await applyColorSchemeTargetOnce(target);
      }
    } catch (error) {
      console.warn('[SystemWebview] Could not discover webview targets for color scheme:', error.message);
    }
  }

  function registerColorSchemeGuest(view) {
    if (!view || typeof view.addEventListener !== 'function') {
      throw new TypeError('A webview element is required');
    }
    const existing = colorSchemeGuests.get(view);
    if (existing) return existing.unregister;

    const record = { urls: new Set(), targetIds: new Set(), unregister: null };
    const rememberUrl = rawUrl => {
      const url = normalizeColorSchemeUrl(rawUrl);
      if (url) record.urls.add(url);
      if (record.urls.size > 4) record.urls.delete(record.urls.values().next().value);
    };
    const onLoadCommit = event => {
      if (event?.isTopLevel === false) return;
      record.urls.clear();
      rememberUrl(event?.url);
      rememberUrl(view.src);
      void syncColorSchemeGuest(view);
    };
    const onLoadStop = () => {
      rememberUrl(view.src);
      void syncColorSchemeGuest(view);
      try {
        view.executeScript({ code: 'location.href' }, results => {
          if (window.chrome?.runtime?.lastError) return;
          const url = Array.isArray(results) ? results[0] : null;
          if (!url) return;
          rememberUrl(url);
          void syncColorSchemeGuest(view);
        });
      } catch (error) {
        console.warn('[SystemWebview] Could not read webview URL for color scheme:', error.message);
      }
    };
    const unregister = () => {
      if (colorSchemeGuests.get(view) !== record) return;
      colorSchemeGuests.delete(view);
      view.removeEventListener('loadcommit', onLoadCommit);
      view.removeEventListener('loadstop', onLoadStop);
      for (const targetId of record.targetIds) {
        const owners = colorSchemeTargetOwners.get(targetId);
        owners?.delete(view);
        if (owners?.size) continue;
        colorSchemeTargetOwners.delete(targetId);
        const debuggee = colorSchemeSessions.get(`${targetId}:`);
        if (!debuggee) continue;
        colorSchemeSessions.delete(`${targetId}:`);
        callColorSchemeDebugger('detach', debuggee).catch(error => {
          console.warn('[SystemWebview] Could not detach webview color-scheme debugger:', error.message);
        });
      }
    };
    record.unregister = unregister;
    colorSchemeGuests.set(view, record);
    view.addEventListener('loadcommit', onLoadCommit);
    view.addEventListener('loadstop', onLoadStop);
    view.style.colorScheme = selectedColorScheme();
    rememberUrl(view.src);
    void syncColorSchemeGuest(view);
    return unregister;
  }

  function onColorSchemeDebuggerEvent(source, method, params) {
    if (method === 'Target.detachedFromTarget') {
      colorSchemeSessions.delete(
        colorSchemeDebuggeeKey({ ...source, sessionId: params.sessionId })
      );
      return;
    }
    if (method !== 'Target.attachedToTarget') return;

    const debuggee = { ...source, sessionId: params.sessionId };
    const target = params.targetInfo || {};
    if (!['page', 'iframe', 'other'].includes(target.type)) return;
    colorSchemeSessions.set(colorSchemeDebuggeeKey(debuggee), debuggee);
    configureColorSchemeTarget(target, debuggee).catch(error => {
      console.warn('[SystemWebview] Could not configure nested webview color scheme:', error.message);
    });
  }

  function onColorSchemeDebuggerDetached(source) {
    if (!source.targetId) return;
    for (const [key, debuggee] of colorSchemeSessions) {
      if (debuggee.targetId === source.targetId) colorSchemeSessions.delete(key);
    }
    colorSchemeTargetOwners.delete(source.targetId);
    for (const record of colorSchemeGuests.values()) record.targetIds.delete(source.targetId);
  }

  if (colorSchemeDebugger?.onEvent?.addListener) {
    colorSchemeDebugger.onEvent.addListener(onColorSchemeDebuggerEvent);
  }
  if (colorSchemeDebugger?.onDetach?.addListener) {
    colorSchemeDebugger.onDetach.addListener(onColorSchemeDebuggerDetached);
  }
  window.addEventListener?.('theme:changed', () => {
    for (const session of colorSchemeSessions.values()) {
      applyColorSchemeToTarget(session).catch(error => {
        console.warn('[SystemWebview] Could not update webview color scheme:', error.message);
      });
    }
    for (const view of colorSchemeGuests.keys()) void syncColorSchemeGuest(view);
  });

  function scheduleInitialNavigation() {
    if (initialNavigationTimer !== null || !pendingInitialNavigations.length) return;
    const pending = pendingInitialNavigations[0];
    const dueAt = Math.max(
      pending.earliestAt,
      lastInitialNavigationAt + INITIAL_WEBVIEW_START_DELAY_MS
    );
    initialNavigationTimer = setTimeout(() => {
      initialNavigationTimer = null;
      pendingInitialNavigations.shift();
      if (pendingInitialNavigationsByView.get(pending.view) === pending) {
        pendingInitialNavigationsByView.delete(pending.view);
        if (pending.view.isConnected !== false) {
          startedInitialNavigations.add(pending.view);
          lastInitialNavigationAt = Date.now();
          try {
            pending.start();
          } catch (error) {
            console.error('[SystemWebview] Deferred guest start failed:', error);
          } finally {
            scheduleInitialNavigation();
          }
        } else {
          scheduleInitialNavigation();
        }
      } else {
        scheduleInitialNavigation();
      }
    }, Math.max(0, dueAt - Date.now()));
  }

  function deferInitialNavigation(view, start) {
    if (!view || typeof start !== 'function') {
      throw new TypeError('A webview and navigation callback are required');
    }
    if (startedInitialNavigations.has(view)) {
      start();
      return;
    }

    const existing = pendingInitialNavigationsByView.get(view);
    if (existing) {
      existing.start = start;
      return;
    }

    const pending = {
      view,
      start,
      earliestAt: Date.now() + INITIAL_WEBVIEW_START_DELAY_MS,
    };
    pendingInitialNavigationsByView.set(view, pending);
    pendingInitialNavigations.push(pending);
    scheduleInitialNavigation();
  }

  function navigateInitial(view, url) {
    if (typeof url !== 'string') {
      throw new TypeError('A webview URL must be a string');
    }
    deferInitialNavigation(view, () => { view.src = url; });
  }

  function cancelInitialNavigation(view) {
    const pending = pendingInitialNavigationsByView.get(view);
    if (!pending) return false;
    pendingInitialNavigationsByView.delete(view);
    const index = pendingInitialNavigations.indexOf(pending);
    if (index !== -1) pendingInitialNavigations.splice(index, 1);
    if (index === 0 && initialNavigationTimer !== null) {
      clearTimeout(initialNavigationTimer);
      initialNavigationTimer = null;
    }
    scheduleInitialNavigation();
    return true;
  }

  function getSandboxState(sandbox, appId) {
    let state = sandboxStates.get(sandbox);
    if (!state) {
      state = {
        appId,
        views: new Map(),
        pendingPopups: new Map(),
        guests: new Map(),
        freezeSeq: 0,
      };
      sandboxStates.set(sandbox, state);
    }
    return state;
  }

  function reportFailure(callbacks, webview, requestId, error) {
    console.error('[SystemWebview] Webview operation failed:', error);
    return callbacks.respondError(
      webview,
      'nova:nested-webview',
      requestId,
      'INTERNAL_ERROR',
      error?.message || 'Webview operation failed'
    );
  }

  /*
   * <webview> guests are composited by NW.js as separate out-of-process
   * surfaces that render above ordinary same-window DOM content regardless
   * of z-index or stacking context (the same fact showFileDialog in
   * app-sandbox.js works around). The only thing that reliably wins against
   * a guest is toggling its own visibility. These helpers hide a guest while
   * host pixels (overlays, context menus, dialogs) must appear above it,
   * optionally leaving a captured still of the guest so the page does not
   * blank out behind the overlay.
   */

  function captureGuest(child) {
    return new Promise(resolve => {
      // Chrome-app style <webview> guests expose captureVisibleRegion;
      // capturePage is the older/NW.js-window name. Try whichever exists.
      const capture = typeof child?.capturePage === 'function' ? 'capturePage'
        : typeof child?.captureVisibleRegion === 'function' ? 'captureVisibleRegion'
        : null;
      if (!capture) return resolve(null);
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), CAPTURE_TIMEOUT_MS);
      const onResult = result => {
        let dataUrl = result;
        if (dataUrl && typeof dataUrl === 'object' && typeof dataUrl.toDataURL === 'function') {
          try { dataUrl = dataUrl.toDataURL(); } catch (_) { dataUrl = null; }
        }
        finish(typeof dataUrl === 'string' && dataUrl.startsWith('data:image') ? dataUrl : null);
      };
      try {
        const maybe = capture === 'capturePage'
          ? child.capturePage(onResult)
          : child.captureVisibleRegion({ format: 'png' }, onResult);
        if (maybe && typeof maybe.then === 'function') maybe.then(onResult, () => finish(null));
      } catch (_) {
        finish(null);
      }
    });
  }

  async function freezeGuest(state, guest, { capture = true } = {}) {
    if (!guest || !guest.isConnected) return { captured: false };
    let record = state.guests.get(guest);
    if (!record) {
      record = { img: null, baseVisibility: guest.style.visibility || 'visible', refs: 0 };
      state.guests.set(guest, record);
    }
    record.refs += 1;
    if (record.img) return { captured: true };
    if (record.pending) {
      await record.pending;
      return { captured: Boolean(record.img) };
    }
    record.pending = (async () => {
      const dataUrl = capture ? await captureGuest(guest) : null;
      /* The guest may have been restored or destroyed while the capture was
         in flight — in that case drop our ref instead of hiding it. */
      if (state.guests.get(guest) !== record || !guest.isConnected) return;
      if (dataUrl) {
        const img = guest.ownerDocument.createElement('img');
        img.src = dataUrl;
        img.alt = '';
        img.setAttribute('aria-hidden', 'true');
        img.style.cssText = 'position:absolute;border:0;margin:0;padding:0;pointer-events:none;object-fit:fill;'
          + `left:${guest.style.left || '0px'};top:${guest.style.top || '0px'};`
          + `width:${guest.style.width || '100%'};height:${guest.style.height || '100%'};`;
        if (guest.style.zIndex) img.style.zIndex = guest.style.zIndex;
        guest.parentNode?.insertBefore(img, guest.nextSibling);
        record.img = img;
      }
      guest.style.visibility = 'hidden';
    })();
    try { await record.pending; } finally { record.pending = null; }
    return { captured: Boolean(record.img) };
  }

  function unfreezeGuest(state, guest) {
    const record = guest && state.guests.get(guest);
    if (!record) return;
    record.refs -= 1;
    if (record.refs > 0) return;
    if (record.img) {
      record.img.remove();
      record.img = null;
    }
    if (guest.isConnected) guest.style.visibility = record.baseVisibility;
    state.guests.delete(guest);
  }

  function syncGuestTwin(state, guest) {
    const record = guest && state.guests.get(guest);
    if (!record?.img) return;
    const img = record.img;
    img.style.left = guest.style.left;
    img.style.top = guest.style.top;
    img.style.width = guest.style.width;
    img.style.height = guest.style.height;
    img.style.display = guest.style.display === 'none' ? 'none' : 'block';
  }

  async function freezeSandbox(sandbox, { capture = true } = {}) {
    // Register the state ON DEMAND. It used to early-return when the sandbox
    // had no state entry — but states were only ever created by nested-webview
    // requests, so any app that had NOT created a nested webview made this a
    // silent no-op: overlay and context-menu host DOM then rendered BEHIND
    // the app's live webview guest (host DOM always loses to a guest surface
    // unless the guest is frozen behind a captured still) — nova.overlay.show
    // was invisible and every context menu click "did nothing" because the
    // menu was rendered underneath the app the whole time.
    const state = getSandboxState(sandbox, sandbox?.appId);
    /* Generation guard: restoreSandbox (or a newer freeze) while captures
       are in flight must not leave half-frozen guests behind. */
    const generation = ++state.freezeSeq;
    const guests = [];
    if (sandbox?.webview?.isConnected) guests.push(sandbox.webview);
    for (const entry of state.views.values()) {
      if (entry.view?.isConnected && !guests.includes(entry.view)) guests.push(entry.view);
    }
    let captured = false;
    for (const guest of guests) {
      if (generation !== state.freezeSeq) break;
      const result = await freezeGuest(state, guest, { capture });
      captured = captured || result.captured;
    }
    if (generation !== state.freezeSeq) {
      for (const guest of guests) unfreezeGuest(state, guest);
      return { captured: false, superseded: true };
    }
    return { captured };
  }

  function restoreSandbox(sandbox) {
    const state = sandboxStates.get(sandbox);
    if (!state) return;
    state.freezeSeq += 1;
    if (sandbox?.webview) unfreezeGuest(state, sandbox.webview);
    for (const entry of state.views.values()) unfreezeGuest(state, entry.view);
  }

  function dropGuestRecord(state, guest) {
    const record = guest && state.guests.get(guest);
    if (!record) return;
    if (record.img) record.img.remove();
    state.guests.delete(guest);
  }

  const runGuestScript = (child, code) => new Promise(resolve => {
    try { child.executeScript({ code }, () => resolve(true)); } catch (_) { resolve(false); }
  });

  async function handleAnnotation(state, child, entry, payload) {
    const command = payload?.command;
    if (command === 'enable') {
      entry.annotationEnabled = true;
      entry.annotationOptions = payload.options && typeof payload.options === 'object' ? payload.options : {};
      const installed = await runGuestScript(child, annotationLayerScript(entry.annotationMarker));
      if (installed) await applyAnnotationOptions(child, entry.annotationOptions);
      return { success: installed, installed };
    }
    if (command === 'disable') {
      entry.annotationEnabled = false;
      await runGuestScript(child,
        'try { window.__novaAnnotationLayer && window.__novaAnnotationLayer.setActive(false); '
        + 'document.querySelector("[data-nova-annotation-layer]")?.remove(); '
        + 'delete window.__novaAnnotationLayer; } catch (_) {} true;');
      return { success: true };
    }
    if (!entry.annotationEnabled) {
      return { success: false, reason: 'Annotation layer is not enabled' };
    }
    if (command === 'style' || command === 'active') {
      const options = command === 'style' ? payload.options : { active: payload.active };
      entry.annotationOptions = { ...entry.annotationOptions, ...options };
      await applyAnnotationOptions(child, options);
      return { success: true };
    }
    if (command === 'clear' || command === 'undo') {
      await runGuestScript(child,
        `window.__novaAnnotationLayer && window.__novaAnnotationLayer.${command === 'clear' ? 'clear' : 'undo'}()`);
      return { success: true };
    }
    if (command === 'export') {
      const sent = await runGuestScript(child,
        'window.__novaAnnotationLayer && window.__novaAnnotationLayer.export()');
      return { success: sent };
    }
    return { success: false, reason: 'Unsupported annotation command' };
  }

  async function applyAnnotationOptions(child, options = {}) {
    const style = {};
    if (typeof options.color === 'string') style.color = options.color.slice(0, 64);
    if (Number.isFinite(Number(options.lineWidth))) style.lineWidth = Math.max(1, Math.min(64, Number(options.lineWidth)));
    const active = typeof options.active === 'boolean' ? options.active : undefined;
    await runGuestScript(child,
      `window.__novaAnnotationLayer && window.__novaAnnotationLayer.configure(${JSON.stringify({ ...style, active })})`);
  }

  /* The annotation layer lives INSIDE the guest: host-side DOM can never
     composite above a webview guest, so interactive pixels that must appear
     over the page have to be part of the guest's own document. The layer is
     a fixed-position canvas that captures pointer input while active and
     exports its content through the console bridge (captured in the
     consolemessage listener below). */
  function annotationLayerScript(marker) {
    return '(() => {'
      + 'if (window.__novaAnnotationLayer) return true;'
      + 'const state = { active: false, color: "#ff4d6d", lineWidth: 3, strokes: [], redo: [], drawing: false, points: null };'
      + 'const canvas = document.createElement("canvas");'
      + 'canvas.setAttribute("data-nova-annotation-layer", "");'
      + 'canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;display:none;touch-action:none;cursor:crosshair;";'
      + '(document.body || document.documentElement).appendChild(canvas);'
      + 'const ctx = canvas.getContext("2d");'
      + 'const ratio = () => window.devicePixelRatio || 1;'
      + 'function drawStroke(s) {'
      + '  if (!s || s.points.length === 0) return;'
      + '  ctx.strokeStyle = s.color; ctx.lineWidth = s.lineWidth; ctx.lineCap = "round"; ctx.lineJoin = "round";'
      + '  ctx.beginPath();'
      + '  if (s.points.length === 1) { ctx.arc(s.points[0].x, s.points[0].y, s.lineWidth / 2, 0, Math.PI * 2); ctx.fillStyle = s.color; ctx.fill(); return; }'
      + '  ctx.moveTo(s.points[0].x, s.points[0].y);'
      + '  for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);'
      + '  ctx.stroke();'
      + '}'
      + 'function redraw() {'
      + '  const r = ratio(); ctx.setTransform(r, 0, 0, r, 0, 0);'
      + '  ctx.clearRect(0, 0, canvas.width / r, canvas.height / r);'
      + '  for (const s of state.strokes) drawStroke(s);'
      + '  if (state.drawing && state.points) drawStroke({ color: state.color, lineWidth: state.lineWidth, points: state.points });'
      + '}'
      + 'function resize() {'
      + '  const r = ratio();'
      + '  canvas.width = Math.max(1, Math.round(window.innerWidth * r));'
      + '  canvas.height = Math.max(1, Math.round(window.innerHeight * r));'
      + '  redraw();'
      + '}'
      + 'function pointOf(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }'
      + 'canvas.addEventListener("pointerdown", e => {'
      + '  if (!state.active) return;'
      + '  e.preventDefault(); canvas.setPointerCapture(e.pointerId);'
      + '  state.drawing = true; state.points = [pointOf(e)]; redraw();'
      + '});'
      + 'canvas.addEventListener("pointermove", e => {'
      + '  if (!state.active || !state.drawing) return;'
      + '  e.preventDefault(); state.points.push(pointOf(e)); redraw();'
      + '});'
      + 'const finishStroke = e => {'
      + '  if (!state.drawing) return;'
      + '  state.drawing = false; state.strokes.push({ color: state.color, lineWidth: state.lineWidth, points: state.points });'
      + '  state.points = null; redraw();'
      + '};'
      + 'canvas.addEventListener("pointerup", finishStroke);'
      + 'canvas.addEventListener("pointercancel", finishStroke);'
      + 'window.addEventListener("resize", resize);'
      + 'window.__novaAnnotationLayer = {'
      + '  configure(o) { if (!o) return; if (typeof o.color === "string") state.color = o.color; if (Number.isFinite(+o.lineWidth)) state.lineWidth = Math.max(1, Math.min(64, +o.lineWidth)); if (typeof o.active === "boolean") state.active = o.active; canvas.style.display = state.active ? "block" : "none"; if (state.active) resize(); redraw(); },'
      + '  setActive(v) { state.active = !!v; canvas.style.display = state.active ? "block" : "none"; if (state.active) resize(); },'
      + '  clear() { state.strokes = []; state.redo = []; state.points = null; redraw(); },'
      + '  undo() { state.redo.push(state.strokes.pop()); redraw(); },'
      + '  export() { try { console.log(\'' + marker + '\' + canvas.toDataURL("image/png")); } catch (_) {} },'
      + '};'
      + 'resize();'
      + 'return true;'
      + '})()';
  }

  async function handleRequest(context) {
    const {
      payload, requestId, app, webview, sandbox,
      callbacks,
    } = context;
    const { respond, respondError, generateRequestId, log, canNavigate, setupPermissionRequestGate } = callbacks;
    if (!sandbox || typeof sandbox !== 'object') {
      return respondError(webview, 'nova:nested-webview', requestId, 'UNAVAILABLE', 'App window is unavailable');
    }
    const id = payload?.id;
    if (typeof id !== 'string' || !/^nvw_[a-zA-Z0-9_-]{1,80}$/.test(id)) {
      return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Invalid nested webview id');
    }

    const state = getSandboxState(sandbox, app.id);
    const action = payload?.action;
    let entry = state.views.get(id);

    if (action === 'discard-popup') {
      const pending = state.pendingPopups.get(payload.popupId);
      if (!pending) return respondError(webview, 'nova:nested-webview', requestId, 'NOT_FOUND', 'Popup request has expired');
      state.pendingPopups.delete(payload.popupId);
      pending.discard();
      return respond(webview, 'nova:nested-webview', requestId, { success: true });
    }
    if (action === 'attach-popup') {
      const pending = state.pendingPopups.get(payload.popupId);
      if (!pending || !entry) return respondError(webview, 'nova:nested-webview', requestId, 'NOT_FOUND', 'Popup request or nested webview does not exist');
      let popupPending = true;
      const discardPendingPopup = () => {
        if (!popupPending) return;
        popupPending = false;
        try { pending.discard(); } catch (error) {
          log('warn', 'Nested popup discard failed during teardown', error);
        }
      };
      entry.cleanups.push(discardPendingPopup);
      state.pendingPopups.delete(payload.popupId);
      deferInitialNavigation(entry.view, () => {
        try {
          pending.attach(entry.view);
          popupPending = false;
        } catch (error) {
          discardPendingPopup();
          throw error;
        } finally {
          const cleanupIndex = entry.cleanups.indexOf(discardPendingPopup);
          if (cleanupIndex !== -1) entry.cleanups.splice(cleanupIndex, 1);
        }
      });
      return respond(webview, 'nova:nested-webview', requestId, { success: true });
    }

    if (action === 'create') {
      if (entry) return respond(webview, 'nova:nested-webview', requestId, { success: true });
      const parent = sandbox.state?.content;
      if (!parent?.isConnected) {
        return respondError(webview, 'nova:nested-webview', requestId, 'UNAVAILABLE', 'App window is unavailable');
      }

      const attrs = payload.attributes && typeof payload.attributes === 'object' ? payload.attributes : {};
      if (typeof attrs.src === 'string' && attrs.src && !canNavigate(attrs.src)) {
        return respondError(webview, 'nova:nested-webview', requestId, 'PERMISSION_DENIED', 'The app needs the matching network permission to navigate this webview');
      }
      const child = document.createElement('webview');
      child.setAttribute('nodeintegration', 'false');
      child.setAttribute('nodeintegrationsubframes', 'false');
      child.setAttribute('enableremotemodule', 'false');
      child.setAttribute('partition', `persist:${app.partitionId || `app_${app.id}`}_webcontent`);
      child.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;border:0;display:none;z-index:1;';
      // Every nested-webview app gets the bridge, not just the built-in
      // browser. The guest's native menu (Copy / Reload app / Inspect...) is
      // useless to apps, and without this the 'contextmenu' event on a
      // BrowserView never fires for third-party apps.
      const contextMenuMarker = `__NOVA_BROWSER_CONTEXT_MENU__:${generateRequestId()}:`;
      const contextMenuScript = `(() => {
        if (window.__novaContextMenuBridgeInstalled) return;
        window.__novaContextMenuBridgeInstalled = true;
        const marker = ${JSON.stringify(contextMenuMarker)};
        document.addEventListener('contextmenu', event => {
          event.preventDefault();
          const element = event.target;
          const link = element?.closest?.('a');
          const image = element?.tagName === 'IMG' ? element : element?.closest?.('img');
          const selection = window.getSelection?.().toString().trim() || '';
          const payload = {
            clientX: event.clientX,
            clientY: event.clientY,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            linkUrl: link?.href || '',
            linkText: (link?.textContent || '').trim().slice(0, 120),
            imageUrl: image?.src || '',
            imageAlt: image?.alt || '',
            selectedText: selection.slice(0, 500),
            pageUrl: location.href,
            pageTitle: document.title,
          };
          try { console.log(marker + JSON.stringify(payload)); } catch (_) {}
        }, true);
      })();`;
      const annotationMarker = `__NOVA_ANNOTATION_EXPORT__:${id}:`;

      if (app.id === 'com.nbosp.browser' && typeof child.addContentScripts === 'function') {
        try {
          child.addContentScripts([{
            name: `nova-browser-scrollbar-guard-${id}`,
            matches: ['<all_urls>'],
            js: { code: `(() => {
              const css = 'html,body,*{scrollbar-width:none!important;-ms-overflow-style:none!important}' +
                '*::-webkit-scrollbar,*::-webkit-scrollbar-thumb,*::-webkit-scrollbar-track,*::-webkit-scrollbar-corner{' +
                'display:none!important;width:0!important;height:0!important;min-width:0!important;min-height:0!important}';
              const install = () => {
                const root = document.documentElement;
                if (!root) return false;
                let style = root.querySelector('style[data-nbosp-scrollbar-guard]');
                if (!style) {
                  style = document.createElement('style');
                  style.setAttribute('data-nbosp-scrollbar-guard', '');
                  style.textContent = css;
                  (root.head || root).appendChild(style);
                }
                return true;
              };
              if (!install()) {
                const observer = new MutationObserver(() => {
                  if (install()) observer.disconnect();
                });
                observer.observe(document, { childList: true, subtree: true });
              }
            })();` },
            run_at: 'document_start',
            all_frames: false,
          }]);
        } catch (error) {
          log('warn', 'Browser early scrollbar guard registration failed:', error);
        }
      }

      const cleanups = [];
      const sendEvent = (name, event) => {
        const result = { proxyId: id, eventName: name };
        for (const key of ['url', 'isTopLevel', 'reason', 'errorCode', 'errorDescription', 'validatedURL', 'targetUrl', 'disposition', 'windowOpenDisposition', 'initialWidth', 'initialHeight', 'message', 'permission']) {
          if (event?.[key] !== undefined) result[key] = event[key];
        }
        if (event?.request?.url) result.request = { url: event.request.url };
        if (event?.__novaPopupId) result.popupId = event.__novaPopupId;
        respond(webview, 'nova:nested-webview:event', id, result);
      };
      for (const name of WEBVIEW_EVENTS) {
        const listener = event => {
          if (name === 'loadstop' && state.views.get(id)?.annotationEnabled) {
            runGuestScript(child, annotationLayerScript(annotationMarker)).then(installed => {
              if (installed) applyAnnotationOptions(child, state.views.get(id)?.annotationOptions || {});
            });
          }
          if (name === 'loadstop' && contextMenuMarker) {
            try {
              child.executeScript({ code: contextMenuScript }, results => {
                if (Array.isArray(results) && results[0] === false) {
                  log('warn', `Could not install nested browser context menu bridge for ${app?.id || 'app'}`);
                }
              });
            } catch (error) {
              log('warn', 'Could not install nested browser context menu bridge', error);
            }
          }
          if (name === 'consolemessage' && typeof event?.message === 'string' && event.message.startsWith(annotationMarker)) {
            const dataUrl = event.message.slice(annotationMarker.length);
            if (dataUrl.startsWith('data:image/') && dataUrl.length <= MAX_ANNOTATION_EXPORT_LENGTH) {
              respond(webview, 'nova:nested-webview:event', id, { proxyId: id, eventName: 'annotation-export', dataUrl });
            }
            return;
          }
          if (name === 'consolemessage' && typeof event?.message === 'string' && event.message.startsWith(contextMenuMarker)) {
            let contextData;
            try { contextData = JSON.parse(event.message.slice(contextMenuMarker.length)); }
            catch (error) {
              log('warn', 'Ignored malformed nested browser context menu event', error);
              return;
            }
            if (!Number.isFinite(contextData?.clientX) || !Number.isFinite(contextData?.clientY)
              || !Number.isFinite(contextData?.viewportWidth) || !Number.isFinite(contextData?.viewportHeight)) return;
            const bounded = value => typeof value === 'string' ? value.slice(0, 2000) : '';
            // sendEvent() only forwards a fixed allowlist of keys (url, reason,
            // ...), which silently dropped every context field. Respond directly.
            respond(webview, 'nova:nested-webview:event', id, {
              proxyId: id,
              eventName: 'contextmenu',
              clientX: contextData.clientX,
              clientY: contextData.clientY,
              viewportWidth: contextData.viewportWidth,
              viewportHeight: contextData.viewportHeight,
              linkUrl: bounded(contextData.linkUrl),
              linkText: bounded(contextData.linkText),
              imageUrl: bounded(contextData.imageUrl),
              imageAlt: bounded(contextData.imageAlt),
              selectedText: bounded(contextData.selectedText),
              pageUrl: bounded(contextData.pageUrl),
              pageTitle: bounded(contextData.pageTitle),
            });
            return;
          }
          sendEvent(name, event);
        };
        child.addEventListener(name, listener);
        cleanups.push(() => child.removeEventListener(name, listener));
      }
      const newWindowListener = event => {
        event.preventDefault();
        const popupId = generateRequestId();
        state.pendingPopups.set(popupId, event.window);
        event.__novaPopupId = popupId;
        setTimeout(() => {
          const pending = state.pendingPopups.get(popupId);
          if (!pending) return;
          state.pendingPopups.delete(popupId);
          try { pending.discard(); } catch (error) { log('warn', 'Pending popup cleanup failed', error); }
        }, 30000);
        sendEvent('newwindow', event);
      };
      child.addEventListener('newwindow', newWindowListener);
      cleanups.push(() => child.removeEventListener('newwindow', newWindowListener));
      // Every top-level navigation of the view — link clicks, location changes
      // and redirects, not only the src the app sets — needs the app's matching
      // network permission. NW.js gives a <webview> no `will-navigate` event
      // (that is Electron's), so the check runs on the guest's main-frame
      // requests: webview.request.onBeforeRequest is blocking, and registered
      // before the first navigation it covers that navigation too (verified on
      // NW.js 0.123.0).
      const navigationListener = details => {
        if (details?.type !== 'main_frame' || canNavigate(details.url)) return {};
        sendEvent('navigation-blocked', { url: details.url, reason: 'Network permission required' });
        return { cancel: true };
      };
      child.request?.onBeforeRequest?.addListener(
        navigationListener, { urls: ['<all_urls>'] }, ['blocking']
      );
      cleanups.push(() => child.request?.onBeforeRequest?.removeListener?.(navigationListener));
      cleanups.push(setupPermissionRequestGate(child));
      parent.style.position ||= 'relative';
      entry = { view: child, cleanups, annotationEnabled: false, annotationOptions: {}, annotationMarker };
      state.views.set(id, entry);
      parent.appendChild(child);

      for (const name of ['allowfullscreen', 'allowpopups']) {
        if (typeof attrs[name] === 'string') child.setAttribute(name, attrs[name]);
      }
      if (typeof attrs.src === 'string' && attrs.src) navigateInitial(child, attrs.src);
      return respond(webview, 'nova:nested-webview', requestId, { success: true });
    }

    if (!entry) {
      return respondError(webview, 'nova:nested-webview', requestId, 'NOT_FOUND', 'Nested webview does not exist');
    }
    const child = entry.view;

    if (action === 'destroy') {
      destroyView(state, id, entry, log);
      return respond(webview, 'nova:nested-webview', requestId, { success: true });
    }

    if (action === 'freeze') {
      const result = await freezeGuest(state, child, { capture: payload.capture !== false });
      return respond(webview, 'nova:nested-webview', requestId, { success: true, ...result });
    }

    if (action === 'unfreeze') {
      unfreezeGuest(state, child);
      return respond(webview, 'nova:nested-webview', requestId, { success: true });
    }

    if (action === 'annotation') {
      return respond(webview, 'nova:nested-webview', requestId, await handleAnnotation(state, child, entry, payload));
    }

    if (action === 'bounds') {
      const bounds = payload.bounds || {};
      const requested = [bounds.left, bounds.top, bounds.width, bounds.height].map(Number);
      if (!requested.every(Number.isFinite) || requested[2] < 0 || requested[3] < 0) {
        return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Invalid nested webview bounds');
      }
      const [requestedLeft, requestedTop, requestedWidth, requestedHeight] = requested;
      const parent = sandbox.state?.content;
      const maxWidth = Math.max(0, parent?.clientWidth || 0);
      const maxHeight = Math.max(0, parent?.clientHeight || 0);
      const left = Math.max(0, Math.min(maxWidth, requestedLeft));
      const top = Math.max(0, Math.min(maxHeight, requestedTop));
      const width = Math.min(requestedWidth, maxWidth - left);
      const height = Math.min(requestedHeight, maxHeight - top);
      const visible = bounds.visible === true && width > 0 && height > 0;
      child.style.left = `${left}px`;
      child.style.top = `${top}px`;
      child.style.width = `${width}px`;
      child.style.height = `${height}px`;
      child.style.display = visible ? 'flex' : 'none';
      /* While the guest is frozen (hidden behind a captured still), the
         bounds sync must not unhide it — the facade reports the proxy's
         visibility, which says nothing about the freeze. */
      const frozen = state.guests.has(child);
      child.style.visibility = bounds.visibility === 'hidden' || frozen ? 'hidden' : 'visible';
      child.style.pointerEvents = bounds.pointerEvents === 'none' ? 'none' : 'auto';
      child.style.zIndex = String(Math.max(0, Math.min(100, Number(bounds.zIndex) || 1)));
      syncGuestTwin(state, child);
      return respond(webview, 'nova:nested-webview', requestId, { success: true });
    }

    if (action === 'attribute') {
      const name = payload.name;
      if (!['allowfullscreen', 'allowpopups', 'src'].includes(name)) {
        return respondError(webview, 'nova:nested-webview', requestId, 'PERMISSION_DENIED', 'Attribute is not available on nested webviews');
      }
      if (name === 'src' && payload.remove !== true
        && (typeof payload.value !== 'string' || !canNavigate(payload.value))) {
        return respondError(webview, 'nova:nested-webview', requestId, 'PERMISSION_DENIED', 'The app needs the matching network permission to navigate this webview');
      }
      if (name === 'src') {
        if (payload.remove === true) {
          child.removeAttribute(name);
          cancelInitialNavigation(child);
        } else if (typeof payload.value === 'string') {
          child.removeAttribute(name);
          navigateInitial(child, payload.value);
        }
      } else if (payload.remove === true) child.removeAttribute(name);
      else if (typeof payload.value === 'string') child.setAttribute(name, payload.value);
      return respond(webview, 'nova:nested-webview', requestId, { success: true });
    }

    if (action !== 'command') {
      return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Unsupported nested webview operation');
    }
    const command = payload.command;
    if (command === 'reload') child.reload();
    else if (command === 'back') child.back();
    else if (command === 'forward') child.forward();
    else if (command === 'stop') child.stop();
    else if (command === 'canGoBack' || command === 'canGoForward') {
      const method = child[command];
      if (typeof method !== 'function') {
        return respondError(webview, 'nova:nested-webview', requestId, 'UNAVAILABLE', `${command} is not supported by this webview`);
      }
      return respond(webview, 'nova:nested-webview', requestId, { value: Boolean(method.call(child)) });
    } else if (command === 'find') {
      const query = payload.query;
      const options = payload.options && typeof payload.options === 'object' ? payload.options : {};
      if (typeof query !== 'string' || !query.trim() || query.length > 1000
        || Object.keys(options).some(key => !['backward', 'matchCase', 'wordStart', 'medialCapitalAsWordStart'].includes(key))
        || Object.values(options).some(value => typeof value !== 'boolean')) {
        return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Invalid page-find query or options');
      }
      if (typeof child.find !== 'function') {
        return respondError(webview, 'nova:nested-webview', requestId, 'UNAVAILABLE', 'Page find is not supported by this webview');
      }
      const result = await new Promise((resolve, reject) => {
        try { child.find(query, options, resolve); } catch (error) { reject(error); }
      });
      return respond(webview, 'nova:nested-webview', requestId, result);
    } else if (command === 'stopFinding') {
      const value = payload.value || 'clear';
      if (!['clear', 'keep', 'activate'].includes(value)) {
        return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Invalid stop-finding action');
      }
      if (typeof child.stopFinding !== 'function') {
        return respondError(webview, 'nova:nested-webview', requestId, 'UNAVAILABLE', 'Page find is not supported by this webview');
      }
      child.stopFinding(value);
    } else if (command === 'setUserAgentOverride') {
      const userAgent = payload.value;
      if (typeof userAgent !== 'string' || userAgent.length > 512) {
        return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Invalid user-agent string');
      }
      if (typeof child.setUserAgentOverride !== 'function') {
        return respondError(webview, 'nova:nested-webview', requestId, 'UNAVAILABLE', 'User-agent overrides are not supported by this webview');
      }
      child.setUserAgentOverride(userAgent);
    } else if (command === 'setZoom') {
      const zoom = Number(payload.value);
      if (!Number.isFinite(zoom) || zoom < 0.25 || zoom > 5) {
        return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Invalid zoom factor');
      }
      child.setZoom(zoom);
    } else if (command === 'setZoomMode') {
      if (!['per-view', 'per-origin', 'automatic'].includes(payload.value)) {
        return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Invalid zoom mode');
      }
      child.setZoomMode(payload.value);
    } else if (command === 'clearData') {
      const types = Array.isArray(payload.types) ? payload.types.filter(type => typeof type === 'string') : [];
      await new Promise((resolve, reject) => {
        try { child.clearData({}, types, resolve); } catch (error) { reject(error); }
      });
      return respond(webview, 'nova:nested-webview', requestId, { success: true });
    } else if (command === 'executeScript' || command === 'insertCSS') {
      const code = payload.details?.code;
      if (typeof code !== 'string' || code.length > 1_000_000) {
        return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Invalid webview script');
      }
      const method = command === 'executeScript' ? child.executeScript : child.insertCSS;
      const result = await new Promise((resolve, reject) => {
        try {
          method.call(child, { code }, results => resolve(results));
        } catch (error) { reject(error); }
      });
      return respond(webview, 'nova:nested-webview', requestId, result);
    } else {
      return respondError(webview, 'nova:nested-webview', requestId, 'INVALID_ARGS', 'Unsupported nested webview operation');
    }
    return respond(webview, 'nova:nested-webview', requestId, { success: true });
  }

  function destroyView(state, id, entry, log = (...args) => console.warn(...args.slice(1))) {
    state.views.delete(id);
    cancelInitialNavigation(entry.view);
    for (const cleanup of entry.cleanups) {
      try { cleanup(); } catch (error) { log('warn', 'Nested webview cleanup failed', error); }
    }
    dropGuestRecord(state, entry.view);
    try { entry.view.remove(); }
    catch (error) { log('warn', 'Nested webview removal failed', error); }
  }

  function disposeState(state, log = (...args) => console.warn(...args.slice(1))) {
    for (const [id, entry] of state.views) destroyView(state, id, entry, log);
    for (const pending of state.pendingPopups.values()) {
      try { pending.discard(); } catch (error) { log('warn', 'Pending popup cleanup failed', error); }
    }
    state.pendingPopups.clear();
    for (const record of state.guests.values()) {
      if (record.img) record.img.remove();
    }
    state.guests.clear();
  }

  function destroySandbox(sandbox) {
    const state = sandboxStates.get(sandbox);
    if (!state) return false;
    disposeState(state);
    sandboxStates.delete(sandbox);
    return true;
  }

  function revokeApp(appId) {
    let removed = destroyTrustedGuests(appId);
    for (const [sandbox, state] of sandboxStates) {
      if (state.appId !== appId) continue;
      disposeState(state);
      sandboxStates.delete(sandbox);
      removed = true;
    }
    return removed;
  }

  // ---------------------------------------------------------------------------
  // Trusted (first-party) guests
  //
  // The IPC route above is for sandboxed third-party apps and always forces an
  // app-scoped partition and a permission-gated navigation. The Browser and web
  // apps run in the trusted host runtime and need full control of the guest
  // (per-tab or incognito partitions, executeScript, zoom, UA, content scripts,
  // their own event handling). This path gives them that, but only to system
  // callers; third-party apps never get a handle.
  // ---------------------------------------------------------------------------
  const trustedGuests = new Map(); // appId -> Set<handle>
  const TRUSTED_ID_PATTERN = /^com\.nbosp\.[a-z0-9._-]+$/;
  // SECURITY (2026-11-15 audit, finding M12): data: and file: join the
  // blocklist. Web-app launch URLs flow straight into guest.navigate() —
  // the App Manager form and WebAppManager.addApp now reject non-http(s)
  // schemes at add time, but this is the last line of defense for whatever
  // a stale/legacy localStorage record (or any future caller) still holds.
  // A data: URL as a webview src executes its payload in the guest; file:
  // exposes local disk to the guest document.
  const BLOCKED_NAV_SCHEMES = /^\s*(javascript|vbscript|data|file):/i;

  function isFirstParty(app) {
    if (!app || typeof app.id !== 'string') return false;
    if (!TRUSTED_ID_PATTERN.test(app.id)) return false;
    // Synthetic host-side descriptors (the Browser tab factory and the
    // registry service's web-app windows) declare system: true directly
    // and carry no package record — those stay first-party by definition:
    // they are OS code running in the trusted host realm, not package data.
    const isPackageRecord = app.manifest !== undefined || app.verified !== undefined;
    if (!isPackageRecord) return app.system === true;
    // SECURITY (2026-11-12 audit, finding F5): for actual package records,
    // the raw manifest `system` flag is attacker-controlled .novaapp data.
    // The rest of the platform (app-package install, AppRegistry, the
    // UnrestrictedGate) only honours it together with the System signer
    // triple — mirror exactly that rule here so an unverified record with a
    // com.nbosp.*-shaped id can never obtain an unsandboxed,
    // executeScript-capable trusted webview.
    return app.system === true &&
      app.verified === true &&
      app.signer === 'NovaByte System';
  }

  function resolveTrustedPartition(app, options) {
    const key = String(options.guestId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    // No "persist:" prefix means in-memory, which is what incognito needs.
    if (options.incognito) return `incognito_${app.id}_${key || Date.now()}`;
    if (options.partition !== undefined && options.partition !== null) {
      if (typeof options.partition !== 'string' || !/^(persist:)?[a-zA-Z0-9_.-]{1,160}$/.test(options.partition)) {
        throw Object.assign(new Error('Invalid partition name'), { code: 'INVALID_ARGS' });
      }
      return options.partition;
    }
    return `persist:${app.partitionId || `app_${app.id}`}_trusted`;
  }

  function trustedSitePermissionOrigin(event, view) {
    const candidates = [
      event?.request?.url,
      event?.url,
      typeof view?.getURL === 'function' ? view.getURL() : '',
      view?.src,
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

  function setupTrustedSitePermissionGate(view) {
    const decisions = new Map();
    const pendingPrompts = new Map();
    const decidedRequests = new WeakSet();

    const decide = (event, allowed) => {
      const request = event?.request;
      if (!request || (typeof request.allow !== 'function' && typeof request.deny !== 'function')
        || decidedRequests.has(request)) return;
      decidedRequests.add(request);
      try {
        if (allowed && typeof request.allow === 'function') request.allow();
        else if (!allowed && typeof request.deny === 'function') request.deny();
      } catch (error) {
        console.warn('[SystemWebview] Permission request was already resolved:', error?.message || error);
      }
    };

    const requestSitePermission = (permission, event) => {
      const originUrl = trustedSitePermissionOrigin(event, view);
      if (!originUrl || (permission === 'geolocation' && originUrl.protocol !== 'https:')) {
        console.warn(`[SystemWebview] Denied ${permission} request without a permitted HTTP(S) origin`);
        return Promise.resolve(false);
      }

      const origin = originUrl.origin;
      const key = `${permission}:${origin}`;
      if (decisions.has(key)) return Promise.resolve(decisions.get(key));
      if (pendingPrompts.has(key)) return pendingPrompts.get(key);

      const pending = (async () => {
        try {
          if (typeof window.showModal !== 'function') {
            console.error('[SystemWebview] Host site-permission modal is unavailable');
            return false;
          }
          const location = permission === 'geolocation';
          const titleKey = location
            ? 'apps.browser.permissions.locationTitle'
            : 'apps.browser.permissions.cameraTitle';
          const bodyKey = location
            ? 'apps.browser.permissions.siteLocationPrompt'
            : 'apps.browser.permissions.siteMediaPrompt';
          const title = window._t?.(titleKey)
            || (location ? 'Location access' : 'Camera or microphone access');
          const body = window._t?.(bodyKey, { origin })
            || `Allow ${origin} to access ${location ? 'your location' : 'your camera or microphone'}?`;
          const allowed = await window.showModal(title, body, [
            { label: window._t?.('apps.browser.permissions.block') || 'Block', value: false },
            { label: window._t?.('apps.browser.permissions.allow') || 'Allow', value: true, primary: true },
          ]);
          const decision = allowed === true;
          decisions.set(key, decision);
          return decision;
        } catch (error) {
          console.error(`[SystemWebview] Could not show ${permission} prompt for ${origin}:`, error);
          return false;
        } finally {
          pendingPrompts.delete(key);
        }
      })();
      pendingPrompts.set(key, pending);
      return pending;
    };

    const handler = event => {
      // Defers the decision; otherwise <webview> denies before the user answers.
      event?.preventDefault?.();
      if (event?.permission !== 'geolocation' && event?.permission !== 'media') {
        decide(event, false);
        return;
      }
      requestSitePermission(event.permission, event)
        .then(allowed => decide(event, allowed))
        .catch(error => {
          console.error('[SystemWebview] Site-permission request failed:', error);
          decide(event, false);
        });
    };

    view.addEventListener('permissionrequest', handler);
    return () => {
      view.removeEventListener('permissionrequest', handler);
      decisions.clear();
      pendingPrompts.clear();
    };
  }

  function createTrustedGuest(app, options = {}) {
    if (!isFirstParty(app)) {
      throw Object.assign(new Error('Trusted webviews are limited to system apps'), { code: 'PERMISSION_DENIED' });
    }
    const parent = options.parent;
    if (!parent || typeof parent.appendChild !== 'function') {
      throw Object.assign(new Error('A parent element is required'), { code: 'INVALID_ARGS' });
    }

    const view = document.createElement('webview');
    // Partition has to be on the element before src or NW.js won't honour it.
    view.setAttribute('partition', resolveTrustedPartition(app, options));
    view.setAttribute('nodeintegration', 'false');
    view.setAttribute('nodeintegrationsubframes', 'false');
    view.setAttribute('enableremotemodule', 'false');
    if (options.allowFullscreen !== false) view.setAttribute('allowfullscreen', 'true');
    // sandbox: null leaves the attribute off entirely (web apps rely on that).
    if (options.sandbox !== null) {
      view.setAttribute('sandbox', options.sandbox || 'allow-scripts allow-same-origin allow-forms allow-popups');
    }
    if (typeof options.style === 'string') view.style.cssText = options.style;
    const unregisterColorScheme = registerColorSchemeGuest(view);

    const listeners = [];
    const removeSitePermissionGate = options.sitePermissionPrompts === true
      ? setupTrustedSitePermissionGate(view)
      : null;
    let destroyed = false;
    const guard = () => { if (destroyed) throw new Error('Webview guest was destroyed'); };

    const handle = {
      element: view,
      on(type, fn) {
        guard();
        view.addEventListener(type, fn);
        listeners.push([type, fn]);
        return () => view.removeEventListener(type, fn);
      },
      navigate(url) {
        guard();
        if (typeof url !== 'string' || !url || BLOCKED_NAV_SCHEMES.test(url)) {
          throw Object.assign(new Error('Blocked navigation target'), { code: 'INVALID_ARGS' });
        }
        navigateInitial(view, url);
      },
      executeScript(code) {
        guard();
        return new Promise(resolve => {
          try {
            view.executeScript({ code }, result => {
              if (globalThis.chrome?.runtime?.lastError) return resolve(null);
              resolve(Array.isArray(result) ? result[0] : null);
            });
          } catch (_) { resolve(null); }
        });
      },
      getUrl: () => handle.executeScript('location.href'),
      setZoom(factor) { guard(); try { view.setZoom(factor); } catch (_) { /* not ready yet */ } },
      setUserAgent(ua) { guard(); try { view.setUserAgentOverride(ua); } catch (_) { /* not ready yet */ } },
      addContentScripts(scripts) {
        guard();
        if (typeof view.addContentScripts !== 'function') return false;
        view.addContentScripts(scripts);
        return true;
      },
      capture: () => captureGuest(view),
      destroy() {
        if (destroyed) return;
        destroyed = true;
        cancelInitialNavigation(view);
        unregisterColorScheme();
        removeSitePermissionGate?.();
        for (const [type, fn] of listeners) view.removeEventListener(type, fn);
        listeners.length = 0;
        try { view.remove(); } catch (_) { /* already detached */ }
        trustedGuests.get(app.id)?.delete(handle);
      },
    };

    parent.appendChild(view);
    if (!trustedGuests.has(app.id)) trustedGuests.set(app.id, new Set());
    trustedGuests.get(app.id).add(handle);
    if (typeof options.src === 'string' && options.src) handle.navigate(options.src);
    return handle;
  }

  function destroyTrustedGuests(appId) {
    const set = trustedGuests.get(appId);
    if (!set) return false;
    for (const handle of [...set]) handle.destroy();
    trustedGuests.delete(appId);
    return true;
  }

  window.NovaSystemWebview = Object.freeze({
    handleRequest(context) {
      return handleRequest(context).catch(error => reportFailure(
        context.callbacks,
        context.webview,
        context.requestId,
        error
      ));
    },
    destroySandbox,
    revokeApp,
    freezeSandbox,
    restoreSandbox,
    deferInitialNavigation,
    navigateInitial,
    cancelInitialNavigation,
    registerGuest: registerColorSchemeGuest,
    createTrustedGuest,
    destroyTrustedGuests,
  });
})();
