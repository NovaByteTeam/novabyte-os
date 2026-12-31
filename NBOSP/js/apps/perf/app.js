;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.perf',
  name: 'Perf Monitor',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Live FPS, memory, DOM node count, long task, and network tracking',
  category: 'developer',
  devOnly: true,
  defaultSize: [600, 500],
  minSize: [400, 350],
  init(content, state, options) {
    if (!window.AppDirs?.getAppDataPath('com.nbosp.settings', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.settings',
        hint: _t('apps.perf.appDataMissing') + ' ' + _t('apps.perf.requiresNovaByteOS'),
      }));
      content.appendChild(warn);
      return;
    }

    if (!OS.settings.get('devMode')) {
      const locked = createEl('nova-center', { fill: true });
      locked.appendChild(createEl('nova-empty-state', { heading: _t('apps.perf.devModeRequired') }));
      content.appendChild(locked);
      return;
    }

    const root = createEl('nova-vstack', { height: '100%', gap: '0' });
    const body = createEl('nova-scroll', { axis: 'vertical', padding: '16', expand: true });
    root.appendChild(body);
    content.appendChild(root);

    const ac = new AbortController();
    state.cleanups.push(() => ac.abort());

    const toolbar = createEl('nova-hstack', { className: 'perf-toolbar', gap: '8', wrap: 'nowrap' });
    const pauseBtn = createEl('nova-button', { textContent: _t('apps.perf.pause') });
    const resetBtn = createEl('nova-button', { textContent: _t('apps.perf.reset') });
    const exportBtn = createEl('nova-button', { textContent: _t('apps.perf.export') });
    toolbar.append(pauseBtn, resetBtn, exportBtn);
    body.appendChild(toolbar);

    let paused = false;

    const canvas = document.createElement('canvas');
    canvas.id = 'perf-chart-fps';
    canvas.className = 'perf-chart perf-chart-fps';
    body.appendChild(canvas);
    body.appendChild(createEl('div', { className: 'nova-caption perf-caption', textContent: _t('apps.perf.fps') }));

    const memCanvas = document.createElement('canvas');
    memCanvas.id = 'perf-chart-mem';
    memCanvas.className = 'perf-chart perf-chart-small';
    body.appendChild(memCanvas);
    body.appendChild(createEl('div', { className: 'nova-caption perf-caption', textContent: _t('apps.perf.memoryMb') }));

    const domCanvas = document.createElement('canvas');
    domCanvas.id = 'perf-chart-dom';
    domCanvas.className = 'perf-chart perf-chart-small';
    body.appendChild(domCanvas);
    body.appendChild(createEl('div', { className: 'nova-caption perf-caption', textContent: _t('apps.perf.domNodes') }));

    // Threshold alerts. FPS uses a *sustained* check (N consecutive
    // sub-threshold samples, not one dip) since a single low reading during
    // e.g. a window open animation is normal and not worth flagging. DOM
    // node count uses a delta-from-baseline check since "high" is relative
    // to what's normal for this session, not a fixed number.
    const FPS_ALERT_THRESHOLD = 30;
    const FPS_ALERT_SUSTAIN = 4; // consecutive 500ms samples ≈ 2s sustained
    const DOM_SPIKE_DELTA = 500; // nodes added since baseline to flag
    let fpsBelowThresholdStreak = 0;
    let domBaseline = null;

    const stats = createEl('nova-grid', { className: 'perf-stats', gap: '8', 'min-item-size': '180px' });
    const addStat = (label, valueEl) => {
      const card = createEl('nova-card', { className: 'perf-stat' });
      card.appendChild(createEl('div', { className: 'nova-caption', textContent: label }));
      card.appendChild(valueEl);
      stats.appendChild(card);
    };

    const fpsEl = createEl('div', { className: 'perf-value perf-mono perf-fps', textContent: '--' });
    addStat(_t('apps.perf.fps'), fpsEl);

    const memEl = createEl('div', { className: 'perf-value perf-mono', textContent: '--' });
    addStat(_t('apps.perf.memory'), memEl);

    const domEl = createEl('div', { className: 'perf-value perf-mono', textContent: '--' });
    addStat(_t('apps.perf.domNodes'), domEl);

    const longEl = createEl('div', { className: 'perf-value perf-mono', textContent: '--' });
    addStat(_t('apps.perf.longTasks'), longEl);

    body.appendChild(stats);

    // Per-window DOM node breakdown. state.content (each window's own
    // .window-content div) is stored directly on the OS.windows Map entry
    // — confirmed against wm.js's createWindow, where `content` is set on
    // the state object at creation (not just held in closure), so this is
    // reading real, current data rather than reconstructing it. Scoping
    // querySelectorAll to each window's content div instead of the whole
    // document tells you *which* window is heavy, which the single global
    // count never could.
    const perWindowSection = createEl('nova-vstack', { className: 'perf-section', gap: '8' });
    perWindowSection.appendChild(createEl('h4', { className: 'nova-title perf-section-title', textContent: _t('apps.perf.domNodesByWindow') }));
    const perWindowList = createEl('nova-group', { className: 'perf-list perf-mono' });
    perWindowSection.appendChild(perWindowList);
    body.appendChild(perWindowSection);

    function renderPerWindow() {
      perWindowList.replaceChildren();
      const wins = typeof OS !== 'undefined' && OS.windows ? [...OS.windows.values()] : [];
      if (!wins.length) {
        perWindowList.appendChild(createEl('nova-row', { className: 'nova-caption', textContent: _t('apps.perf.noWindowsOpen') }));
        return;
      }
      const rows = wins.map(w => ({
        appId: w.appId,
        id: w.id,
        // w.content may be missing on a malformed/legacy state object —
        // guard rather than assume every entry in the Map matches the
        // exact shape createWindow produces.
        count: w.content ? w.content.querySelectorAll('*').length : null,
      })).sort((a, b) => (b.count ?? -1) - (a.count ?? -1));

      rows.forEach(r => {
        const row = createEl('nova-row', { className: 'perf-row' });
        row.appendChild(createEl('span', { textContent: r.appId || r.id }));
        row.appendChild(createEl('span', { className: 'nova-caption', textContent: r.count === null ? _t('apps.perf.notAvailableShort') : String(r.count) }));
        perWindowList.appendChild(row);
      });
    }

    // Long task detail log — the count in the stat card tells you *that*
    // something blocked the main thread; this tells you *what*. Newest
    // first, capped ring buffer (see LONGTASK_LOG_CAP above).
    const longTaskSection = createEl('nova-vstack', { className: 'perf-section', gap: '8' });
    longTaskSection.appendChild(createEl('h4', { className: 'nova-title perf-section-title', textContent: _t('apps.perf.longTaskLog') }));
    const longTaskList = createEl('nova-group', { className: 'perf-list perf-list-tall perf-mono' });
    longTaskSection.appendChild(longTaskList);
    body.appendChild(longTaskSection);

    function renderLongTaskLog() {
      longTaskList.replaceChildren();
      if (!longTaskSupported) {
        longTaskList.appendChild(createEl('nova-row', { className: 'nova-caption', textContent: _t('apps.perf.longTaskUnsupported') }));
        return;
      }
      if (!longTaskLog.length) {
        longTaskList.appendChild(createEl('nova-row', { className: 'nova-caption', textContent: _t('apps.perf.noLongTasks') }));
        return;
      }
      longTaskLog.forEach(entry => {
        const row = createEl('nova-row', { className: 'perf-row' });
        const lines = createEl('nova-vstack', { className: 'perf-row-lines', gap: '1' });
        const topLine = createEl('nova-hstack', { justify: 'space-between', align: 'center', gap: '8', wrap: 'nowrap' });
        const left = createEl('span', { className: 'perf-ellipsis ' + (entry.detail ? '' : 'nova-caption'), textContent: entry.detail ? entry.detail.source : _t('apps.perf.noAttribution') });
        const right = createEl('span', { className: entry.duration > 200 ? 'perf-bad' : 'perf-warn', textContent: _t('apps.perf.durationMs', { value: entry.duration }) });
        topLine.append(left, right);
        lines.appendChild(topLine);
        if (entry.focusedWindow) {
          // Correlation, not causation — labeled "likely" since we can only
          // know which window had focus, not which one actually ran the task.
          lines.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.perf.longTaskLikely', { window: entry.focusedWindow }) }));
        }
        row.appendChild(lines);
        longTaskList.appendChild(row);
      });
    }

    // Network log. Two feeds land in the same list:
    //  - 'os'      : window.fetch / XMLHttpRequest calls from same-document
    //                apps (Email, Search, App Manager, etc), patched below.
    //                These have real durations, since we time them ourselves.
    //  - 'browser' : Browser app's <webview> tabs, which run in a separate
    //                NW.js/Chromium process this document can't patch into.
    //                browser.js pushes these via window.NetworkLog (see
    //                browser.js's onCompleted/onErrorOccurred listeners) —
    //                no duration, since NW.js's webRequest API doesn't
    //                expose a per-request start time, and no response
    //                bodies, which needs CDP Network.getResponseBody and
    //                isn't wired up anywhere in this codebase. Rows are
    //                tagged by source so this limitation is visible in the
    //                UI rather than silently missing data.
    const NETLOG_CAP = 300;
    const netLog = []; // newest first: { source, method, url, status, duration, error, label, time }
    let netFilterSource = 'all'; // 'all' | 'os' | 'browser'
    let netSearch = '';

    const networkSection = createEl('nova-vstack', { className: 'perf-section', gap: '8' });
    const netHeader = createEl('nova-hstack', { align: 'center', gap: '8', wrap: 'nowrap' });
    netHeader.appendChild(createEl('h4', { className: 'nova-title perf-section-title', textContent: _t('apps.perf.network') }));
    const netSourceSelect = createEl('nova-select', { className: 'perf-source', 'aria-label': _t('apps.perf.sourceAll') });
    [['all', _t('apps.perf.sourceAll')], ['os', _t('apps.perf.sourceOsApps')], ['browser', _t('apps.perf.sourceBrowserTabs')]].forEach(([val, label]) => {
      netSourceSelect.appendChild(createEl('option', { value: val, textContent: label }));
    });
    const netSearchInput = createEl('nova-text-field', { className: 'perf-search perf-mono', placeholder: _t('apps.perf.filterByUrl'), 'aria-label': _t('apps.perf.filterByUrl') });
    const netClearBtn = createEl('nova-button', { textContent: _t('apps.perf.clear') });
    netHeader.append(netSourceSelect, netSearchInput, netClearBtn);
    networkSection.appendChild(netHeader);

    const netList = createEl('nova-group', { className: 'perf-list perf-list-net perf-mono' });
    networkSection.appendChild(netList);
    body.appendChild(networkSection);

    function renderNetworkLog() {
      netList.replaceChildren();
      const q = netSearch.trim().toLowerCase();
      const visible = netLog.filter(e =>
        (netFilterSource === 'all' || e.source === netFilterSource) &&
        (!q || e.url.toLowerCase().includes(q))
      );
      if (!visible.length) {
        netList.appendChild(createEl('nova-row', { className: 'nova-caption', textContent: netLog.length ? _t('apps.perf.noRequestsMatch') : _t('apps.perf.noRequestsRecorded') }));
        return;
      }
      visible.forEach(entry => {
        const row = createEl('nova-row', { className: 'perf-row' });
        const lines = createEl('nova-vstack', { className: 'perf-row-lines', gap: '1' });
        const topLine = createEl('nova-hstack', { justify: 'space-between', align: 'center', gap: '8', wrap: 'nowrap' });
        const methodBadge = createEl('span', { className: 'nova-caption perf-method', textContent: entry.method || '?' });
        const urlEl = createEl('span', { className: 'perf-url', textContent: entry.url });
        const statusClass = entry.error || entry.status >= 400 ? 'perf-bad' : (entry.status >= 300 ? 'perf-warn' : 'perf-ok');
        const statusEl = createEl('span', { className: 'perf-status ' + statusClass, textContent: entry.error ? _t('apps.perf.statusError') : (entry.status ?? '—') });
        topLine.append(methodBadge, urlEl, statusEl);
        lines.appendChild(topLine);

        const metaLine = createEl('nova-hstack', { className: 'nova-caption', gap: '8', wrap: 'nowrap' });
        metaLine.appendChild(createEl('span', { textContent: entry.source === 'browser' ? _t('apps.perf.sourceBrowser', { label: entry.label }) : _t('apps.perf.sourceOs', { label: entry.label }) }));
        // Duration is only meaningful for OS-level entries (see comment
        // above the netLog declaration) — omit it entirely for browser
        // entries rather than showing a fabricated or misleading number.
        if (entry.duration != null) metaLine.appendChild(createEl('span', { textContent: _t('apps.perf.durationMs', { value: entry.duration }) }));
        if (entry.error) metaLine.appendChild(createEl('span', { className: 'perf-bad', textContent: entry.error }));

        // Only OS-level entries can ever have a body — Browser-tab entries
        // always have body === undefined/null and bodySkipped left unset,
        // so they simply never render this affordance rather than showing
        // a "no body" state that would look like a bug for every row.
        if (entry.body != null) {
          const bodyToggle = createEl('span', { className: 'perf-link', role: 'button', textContent: _t('apps.perf.showBody') });
          metaLine.appendChild(bodyToggle);
          lines.appendChild(metaLine);

          let bodyPre = null;
          bodyToggle.addEventListener('click', () => {
            if (bodyPre) {
              bodyPre.remove();
              bodyPre = null;
              bodyToggle.textContent = _t('apps.perf.showBody');
              return;
            }
            bodyPre = createEl('pre', { className: 'perf-body' });
            bodyPre.textContent = entry.body;
            lines.appendChild(bodyPre);
            bodyToggle.textContent = _t('apps.perf.hideBody');
          }, { signal: ac.signal });
        } else {
          if (entry.bodySkipped && entry.source === 'os') {
            metaLine.appendChild(createEl('span', { textContent: _t('apps.perf.bodyNotCaptured', { type: entry.contentType ? ' (' + entry.contentType.split(';')[0] + ')' : '' }) }));
          }
          lines.appendChild(metaLine);
        }
        row.appendChild(lines);
        netList.appendChild(row);
      });
    }

    function pushNetEntry(entry) {
      netLog.unshift(entry);
      if (netLog.length > NETLOG_CAP) netLog.length = NETLOG_CAP;
      renderNetworkLog();
    }

    netSourceSelect.addEventListener('change', () => {
      netFilterSource = netSourceSelect.value;
      renderNetworkLog();
    }, { signal: ac.signal });

    netSearchInput.addEventListener('input', () => {
      netSearch = netSearchInput.value;
      renderNetworkLog();
    }, { signal: ac.signal });

    netClearBtn.addEventListener('click', () => {
      netLog.length = 0;
      window.NetworkLog?.clear();
      renderNetworkLog();
    }, { signal: ac.signal });

    // Pull in whatever Browser tabs already logged before this window
    // opened (window.NetworkLog.entries persists independent of this
    // window's lifetime), then subscribe to future pushes.
    (window.NetworkLog?.getAll() || []).forEach(e => {
      netLog.push({
        source: 'browser',
        method: e.method,
        url: e.url,
        status: e.statusCode,
        duration: null,
        error: e.error,
        label: e.tabTitle,
        time: e.time,
      });
    });
    netLog.sort((a, b) => (b.time || 0) - (a.time || 0));

    const _prevNetworkLogRenderFn = window.NetworkLog?._renderFn;
    if (window.NetworkLog) {
      window.NetworkLog._renderFn = () => {
        // Only mirror the newest browser entry in — window.NetworkLog is
        // the source of truth for browser-side data, this app's netLog is
        // just a merged view for display. Re-reading getAll() each push
        // would re-render everything; instead take just the newest entry.
        const latest = window.NetworkLog.entries[0];
        if (latest) {
          pushNetEntry({
            source: 'browser',
            method: latest.method,
            url: latest.url,
            status: latest.statusCode,
            duration: null,
            error: latest.error,
            label: latest.tabTitle,
            time: latest.time,
          });
        }
      };
    }

    // OS-level fetch/XHR patch. Scoped to this window's lifetime — restored
    // in the cleanup below — since patching globals for the life of the OS
    // session (rather than just while Perf Monitor is open) would add
    // overhead to every app's network calls even when nobody's watching.
    const _origFetch = window.fetch;
    const _origXHROpen = XMLHttpRequest.prototype.open;
    const _origXHRSend = XMLHttpRequest.prototype.send;

    // Response bodies are captured for OS-level requests only (Browser-tab
    // traffic can't offer this at all — see the netLog comment above).
    // Capped hard: some app could fetch a multi-MB file or an image, and
    // storing that in memory for every request this session would be its
    // own performance problem in a tool meant to diagnose performance
    // problems. Binary/non-text content types are skipped entirely rather
    // than stored as a garbled string — a body field of `null` with
    // bodySkipped:true tells the UI why, instead of showing mojibake.
    const BODY_CAPTURE_MAX_BYTES = 20000;
    const BODY_CAPTURE_TEXT_TYPES = /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded))/i;

    function labelForFetch() {
      const w = (typeof OS !== 'undefined' && OS.windows && OS.focusedWindowId)
        ? OS.windows.get(OS.focusedWindowId)
        : null;
      return w?.appId || _t('apps.perf.unknownApp');
    }

    if (typeof _origFetch === 'function') {
      window.fetch = function (...args) {
        const start = performance.now();
        const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || String(args[0]));
        const method = (args[1]?.method || 'GET').toUpperCase();
        const label = labelForFetch();
        return _origFetch.apply(this, args).then(res => {
          const contentType = res.headers.get('content-type') || '';
          const isTextish = BODY_CAPTURE_TEXT_TYPES.test(contentType);
          const finish = (body, bodySkipped) => pushNetEntry({
            source: 'os', method, url, status: res.status,
            duration: Math.round(performance.now() - start),
            error: null, label, time: Date.now(),
            body, bodySkipped, contentType,
          });
          if (!isTextish) {
            // clone() isn't even needed here since we're not reading this
            // branch's body at all, but calling clone() unconditionally
            // before the type check would make every response (including
            // huge binary ones) briefly double-buffer for no reason.
            finish(null, true);
            return res;
          }
          // clone() so reading the body here doesn't consume the stream
          // the calling app still needs to read itself — .text() on the
          // original response would leave nothing for the app's own
          // .then(res => res.json()) etc.
          res.clone().text().then(text => {
            const truncated = text.length > BODY_CAPTURE_MAX_BYTES;
            finish(truncated ? _t('apps.perf.bodyTruncated', { text: text.slice(0, BODY_CAPTURE_MAX_BYTES) }) : text, false);
          }).catch(() => finish(null, true));
          return res;
        }).catch(err => {
          pushNetEntry({ source: 'os', method, url, status: null, duration: Math.round(performance.now() - start), error: err?.message || _t('apps.perf.networkError'), label, time: Date.now(), body: null, bodySkipped: true });
          throw err;
        });
      };
    }

    // XHR needs open+send patched together since the method/URL are only
    // known at open() time but the timing/result only resolves at send()'s
    // eventual load/error — stash what open() learned on the instance and
    // read it back in send()'s listeners.
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      this._nbPerfMethod = (method || 'GET').toUpperCase();
      this._nbPerfUrl = url;
      return _origXHROpen.call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.send = function (...args) {
      const start = performance.now();
      const label = labelForFetch();
      this.addEventListener('loadend', () => {
        const contentType = this.getResponseHeader('content-type') || '';
        const isTextish = BODY_CAPTURE_TEXT_TYPES.test(contentType);
        // responseText throws if responseType is e.g. 'blob' or
        // 'arraybuffer' — those are exactly the cases isTextish should
        // already exclude via content-type, but an app could still set a
        // binary responseType against a server that mislabels its
        // content-type, so this stays defensive rather than trusting the
        // header alone.
        let body = null, bodySkipped = true;
        if (isTextish) {
          try {
            const text = this.responseText;
            bodySkipped = false;
            body = text.length > BODY_CAPTURE_MAX_BYTES ? _t('apps.perf.bodyTruncated', { text: text.slice(0, BODY_CAPTURE_MAX_BYTES) }) : text;
          } catch { /* non-text responseType — leave bodySkipped true */ }
        }
        pushNetEntry({
          source: 'os',
          method: this._nbPerfMethod,
          url: this._nbPerfUrl,
          status: this.status || null,
          duration: Math.round(performance.now() - start),
          error: this.status === 0 ? _t('apps.perf.networkError') : null,
          label,
          time: Date.now(),
          body,
          bodySkipped,
          contentType,
        });
      });
      return _origXHRSend.apply(this, args);
    };

    // Sparkline history for each tracked metric. Fixed-length ring buffers,
    // same push/shift pattern the original FPS array used.
    const HISTORY_LEN = 120;
    const fpsHistory = new Array(HISTORY_LEN).fill(0);
    const memHistory = new Array(HISTORY_LEN).fill(0);
    const domHistory = new Array(HISTORY_LEN).fill(0);
    let lastFrameTime = performance.now();
    let frameCount = 0;
    let rafId = null;

    // Long task tracking via PerformanceObserver.
    // 'longtask' is deprecated in Chrome in favor of 'long-animation-frame'
    // (Long Animation Frames API). We observe whichever is supported and
    // count entries over the 500ms measurement window. The original code
    // polled performance.getEntriesByType('longtask') on a timer while only
    // checking `typeof PerformanceObserver !== 'undefined'` as a guard —
    // that check never actually used the observer, so it silently kept
    // working (for now) on the deprecated API. This version subscribes
    // properly and prefers the replacement entry type when available.
    //
    // Attribution shape differs by entry type and is NOT normalized into a
    // fake common format here — LoAF's `scripts[]` (sourceURL/functionName/
    // invoker per culprit script) is materially richer than legacy
    // `longtask`'s `attribution[]` (containerType/Name/Src only, and Chrome
    // has largely stopped populating it usefully). Storing whichever shape
    // the browser actually gave us, tagged with which type it is, means the
    // detail log can honestly show "no attribution available" instead of
    // fabricating a culprit name from thin data.
    const LONGTASK_LOG_CAP = 50; // ring buffer — a runaway page could emit hundreds/sec
    let longTaskCount = 0;
    let longTaskSupported = false;
    let longTaskObserver = null;
    let longTaskEntryType = null;
    const longTaskLog = []; // newest first: { time, duration, type, detail }

    // NOTE on window attribution: every app window here is a <div> in one
    // shared document (confirmed — no iframes anywhere in this codebase),
    // so the browser's own long-task attribution (LoAF's `invoker`, legacy
    // `attribution[].containerType`) has no frame boundary to attribute
    // *to* and will just say "self" or be empty. True per-window
    // attribution isn't something this API can give us here. What we
    // record instead is which window was focused at the moment the task
    // fired — a correlation, not a proof of causation, and labeled as such
    // in the UI rather than presented like a real culprit.
    function pushLongTaskEntry(e) {
      const entry = {
        time: e.startTime,
        duration: Math.round(e.duration),
        type: longTaskEntryType,
        detail: null,
        focusedWindow: (typeof OS !== 'undefined' && OS.windows && OS.focusedWindowId)
          ? (OS.windows.get(OS.focusedWindowId)?.appId || null)
          : null,
      };
      if (longTaskEntryType === 'long-animation-frame' && Array.isArray(e.scripts) && e.scripts.length) {
        // Attribute to the single longest-running script in the frame —
        // usually the actual culprit rather than an innocent bystander
        // swept up in the same frame.
        const top = [...e.scripts].sort((a, b) => (b.duration || 0) - (a.duration || 0))[0];
        entry.detail = {
          source: top.sourceFunctionName || top.sourceURL || _t('apps.perf.unknownScript'),
          invoker: top.invoker || null,
          scriptDuration: Math.round(top.duration || 0),
          scriptCount: e.scripts.length,
        };
      } else if (longTaskEntryType === 'longtask' && Array.isArray(e.attribution) && e.attribution.length) {
        const a = e.attribution[0];
        entry.detail = {
          source: a.containerName || a.containerSrc || a.containerType || _t('apps.perf.unknownContainer'),
          invoker: null,
          scriptDuration: null,
          scriptCount: e.attribution.length,
        };
      }
      longTaskLog.unshift(entry);
      if (longTaskLog.length > LONGTASK_LOG_CAP) longTaskLog.length = LONGTASK_LOG_CAP;
    }

    if (typeof PerformanceObserver !== 'undefined') {
      const supportedTypes = PerformanceObserver.supportedEntryTypes || [];
      const entryType = supportedTypes.includes('long-animation-frame')
        ? 'long-animation-frame'
        : (supportedTypes.includes('longtask') ? 'longtask' : null);

      if (entryType) {
        longTaskSupported = true;
        longTaskEntryType = entryType;
        try {
          longTaskObserver = new PerformanceObserver((list) => {
            const entries = list.getEntries().filter(e => e.duration > 50);
            longTaskCount += entries.length;
            entries.forEach(pushLongTaskEntry);
            if (entries.length) renderLongTaskLog();
          });
          longTaskObserver.observe({ type: entryType, buffered: true });
        } catch {
          longTaskSupported = false;
        }
      }
    }

    function measureFrame() {
      const now = performance.now();
      if (paused) {
        // Freeze the counters instead of letting frameCount and elapsed
        // time drift unbounded while paused — otherwise the first tick
        // after Resume would compute FPS from a multi-second (or
        // multi-minute) window instead of the intended ~500ms one,
        // producing a garbage spike on the chart.
        lastFrameTime = now;
        frameCount = 0;
        rafId = requestAnimationFrame(measureFrame);
        return;
      }
      frameCount++;
      if (now - lastFrameTime >= 500) {
        const fps = Math.round((frameCount * 1000) / (now - lastFrameTime));
        fpsHistory.push(fps);
        fpsHistory.shift();

        const mb = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0;
        memHistory.push(mb);
        memHistory.shift();

        const domCount = document.querySelectorAll('*').length;
        domHistory.push(domCount);
        domHistory.shift();

        frameCount = 0;
        lastFrameTime = now;
        drawChart(canvas, fpsHistory, themeColor('--nova-success', '#00ff00'), 60);
        drawChart(memCanvas, memHistory, themeColor('--nova-accent', '#67e8f9'), null);
        drawChart(domCanvas, domHistory, themeColor('--nova-warning', '#fbbf24'), null);
        updateStats(domCount);
        renderPerWindow();
      }
      rafId = requestAnimationFrame(measureFrame);
    }

    // Generalized from the original single-purpose FPS drawChart(): same
    // scale/clear/line/fill logic, parameterized by which canvas, which
    // history array, the line color, and an optional reference line value
    // (only FPS has a meaningful fixed reference at 60; memory and DOM
    // count scale against their own observed max instead).
    function themeColor(token, fallback) {
      return getComputedStyle(content).getPropertyValue(token).trim() || fallback;
    }

    function drawChart(cv, history, color, referenceY) {
      const ctx = cv.getContext('2d');
      const w = cv.width = cv.offsetWidth * 2;
      const h = cv.height = cv.offsetHeight * 2;
      ctx.scale(2, 2);
      const cw = w / 2, ch = h / 2;
      ctx.clearRect(0, 0, cw, ch);

      const max = Math.max(referenceY || 0, 1, ...history);
      const stepX = cw / (history.length - 1);

      if (referenceY) {
        const yRef = ch - (referenceY / max) * ch;
        ctx.globalAlpha = 0.2;
        ctx.strokeStyle = themeColor('--nova-success', '#00ff00');
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, yRef);
        ctx.lineTo(cw, yRef);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      history.forEach((v, i) => {
        const x = i * stepX;
        const y = ch - (v / max) * ch;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.lineTo(cw, ch);
      ctx.lineTo(0, ch);
      ctx.closePath();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    function updateStats(domCount) {
      const latest = fpsHistory[fpsHistory.length - 1] || 0;
      fpsEl.textContent = _t('apps.perf.fpsValue', { value: latest });

      // Sustained-low-FPS alert: require several consecutive sub-threshold
      // samples before flagging, so one dip during a window-open animation
      // doesn't falsely trip it. Resets the streak on any healthy sample.
      if (latest > 0 && latest < FPS_ALERT_THRESHOLD) {
        fpsBelowThresholdStreak++;
      } else {
        fpsBelowThresholdStreak = 0;
      }
      const fpsAlert = fpsBelowThresholdStreak >= FPS_ALERT_SUSTAIN;
      fpsEl.classList.toggle('perf-bad', fpsAlert);

      if (performance.memory) {
        const mb = memHistory[memHistory.length - 1] || 0;
        memEl.textContent = _t('apps.perf.memoryValue', { value: mb.toFixed(1) });
      } else {
        memEl.textContent = _t('apps.perf.notAvailable');
      }

      // DOM spike alert: relative to a baseline captured on first sample,
      // not a fixed absolute count — "high" depends on how many
      // windows/apps are legitimately open in this session.
      if (domBaseline === null) domBaseline = domCount;
      const domSpike = domCount - domBaseline >= DOM_SPIKE_DELTA;
      domEl.textContent = String(domCount);
      domEl.classList.toggle('perf-bad', domSpike);

      if (longTaskSupported) {
        longEl.textContent = longTaskCount > 0 ? _t('apps.perf.longTasksValue', { count: longTaskCount }) : _t('apps.perf.none');
        longEl.classList.toggle('perf-warn', longTaskCount > 0);
        longTaskCount = 0; // reset for next window; the observer accumulates continuously
      } else {
        longEl.textContent = _t('apps.perf.notAvailable');
      }
    }

    pauseBtn.addEventListener('click', () => {
      paused = !paused;
      pauseBtn.textContent = paused ? _t('apps.perf.resume') : _t('apps.perf.pause');
      pauseBtn.variant = paused ? 'primary' : null;
    }, { signal: ac.signal });

    resetBtn.addEventListener('click', () => {
      fpsHistory.fill(0);
      memHistory.fill(0);
      domHistory.fill(0);
      longTaskCount = 0;
      longTaskLog.length = 0;
      fpsBelowThresholdStreak = 0;
      domBaseline = null;
      fpsEl.classList.remove('perf-bad');
      domEl.classList.remove('perf-bad');
      longEl.classList.remove('perf-warn');
      drawChart(canvas, fpsHistory, themeColor('--nova-success', '#00ff00'), 60);
      drawChart(memCanvas, memHistory, themeColor('--nova-accent', '#67e8f9'), null);
      drawChart(domCanvas, domHistory, themeColor('--nova-warning', '#fbbf24'), null);
      renderLongTaskLog();
    }, { signal: ac.signal });

    exportBtn.addEventListener('click', async () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        current: {
          fps: fpsEl.textContent,
          memory: memEl.textContent,
          domNodes: domEl.textContent,
          longTasks: longEl.textContent,
        },
        history: {
          fps: fpsHistory,
          memoryMB: memHistory,
          domNodes: domHistory,
        },
        longTaskLog,
        networkLog: netLog,
        perWindowDomNodes: (typeof OS !== 'undefined' && OS.windows ? [...OS.windows.values()] : [])
          .map(w => ({ appId: w.appId, id: w.id, domNodes: w.content ? w.content.querySelectorAll('*').length : null })),
      };
      try {
        await SystemDialogs.saveContent({
          title: _t('apps.perf.export'),
          suggestedName: 'nbosp-perf-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json',
          accept: '.json',
        }, JSON.stringify(payload, null, 2));
      } catch (error) {
        console.error('[Perf] Export failed:', error);
        Notify.show({ title: _t('apps.sysdialog.saveFailed'), body: error.message, type: 'error', appName: 'Performance Monitor' });
      }
    }, { signal: ac.signal });

    renderPerWindow();
    renderLongTaskLog();
    renderNetworkLog();
    rafId = requestAnimationFrame(measureFrame);

    // state.cleanups.push(fn) is the teardown hook the window manager
    // actually calls on close (confirmed against wm.js) — init()'s return
    // value is discarded and content never dispatches a 'close' event
    // anywhere in this codebase, so that listener would never have run and
    // both the rAF loop and the PerformanceObserver would leak for the life
    // of the OS session every time this window was closed. AbortController
    // (ac) added for the two new button listeners, same pattern as the
    // other dev apps in this codebase.
    //
    // window.fetch / XMLHttpRequest.prototype.open+send are restored to
    // their originals here too — they were patched globally when this
    // window opened (see above), so every app's network calls would stay
    // wrapped forever, including after Perf Monitor closes, if this
    // didn't run. window.NetworkLog._renderFn is restored to whatever it
    // was before (normally null) rather than just set to null, in case a
    // second Perf Monitor window is ever opened concurrently and its
    // cleanup would otherwise stomp on this one's hook order.
    state.cleanups.push(() => {
      if (rafId) cancelAnimationFrame(rafId);
      if (longTaskObserver) longTaskObserver.disconnect();
      window.fetch = _origFetch;
      XMLHttpRequest.prototype.open = _origXHROpen;
      XMLHttpRequest.prototype.send = _origXHRSend;
      if (window.NetworkLog) window.NetworkLog._renderFn = _prevNetworkLogRenderFn;
    });
  }
});