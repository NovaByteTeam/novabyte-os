;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.events',
  name: 'Events',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Unified timeline of console output, permission events, and package events',
  category: 'developer',
  devOnly: true,
  defaultSize: [700, 520],
  minSize: [420, 320],
  init(content, state, options) {
    if (!window.AppDirs?.getAppDataPath('com.nbosp.events', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.events',
        hint: _t('apps.events.gate.appDataMissing') + ' ' + _t('apps.events.gate.requiresOs'),
      }));
      content.appendChild(warn);
      return;
    }

    if (!OS.settings.get('devMode')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', { heading: _t('apps.events.gate.devModeRequired') }));
      content.appendChild(warn);
      return;
    }

    if (typeof EventLog === 'undefined') {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', { heading: _t('apps.events.gate.serviceUnavailable') }));
      content.appendChild(warn);
      return;
    }

    const root = createEl('nova-vstack', { className: 'events-root', height: '100%', gap: '8', padding: '16' });
    content.appendChild(root);

    const ac = new AbortController();
    state.cleanups.push(() => ac.abort());

    // Dev-tool config lives in the dev hive (HKND/events/* — same home as
    // the debug overlay position); localStorage is the pre-registry seed
    // and the fail-soft fallback. Session history is bookkeeping, not bulk
    // data, so it rides the same hive path (HKND/events/sessions).
    const VIEWS_STORAGE_KEY = 'nova_events_views';
    const ALERTS_STORAGE_KEY = 'nova_events_alerts';
    const SESSION_STORAGE_KEY = 'nova_events_sessions';
    const VIEWS_REG_PATH = 'HKND/events/views';
    const ALERTS_REG_PATH = 'HKND/events/alerts';
    const SESSION_REG_PATH = 'HKND/events/sessions';

    let savedViews = [];
    let alertRules = [];

    function devReg() {
      return (typeof window !== 'undefined' && window.NovaRegistry && typeof window.NovaRegistry.get === 'function')
        ? window.NovaRegistry : null;
    }
    function readDevJson(path, legacyKey, fallback) {
      const r = devReg();
      if (r) {
        try {
          const value = r.get(path);
          if (value !== undefined) return value;
        } catch (_) { /* fall through to legacy */ }
      }
      try { return JSON.parse(localStorage.getItem(legacyKey) || JSON.stringify(fallback)); }
      catch { return fallback; }
    }
    function writeDevJson(path, legacyKey, value) {
      const r = devReg();
      if (r) {
        try { r.set(path, value, { type: 'REG_JSON', source: 'events-app' }); return; }
        catch (_) { /* fall through to legacy */ }
      }
      try { localStorage.setItem(legacyKey, JSON.stringify(value)); } catch {}
    }
    let currentSessionId = null;
    let currentSessionStartedAt = NaN;

    loadViews();
    loadAlerts();

    // ── Toolbar ────────────────────────────────────────────────────────
    const toolbar = createEl('nova-hstack', { className: 'events-toolbar', gap: '8', align: 'center', wrap: 'wrap' });

    const searchInput = createEl('nova-text-field', {
      className: 'events-search',
      placeholder: _t('apps.events.filter.placeholder'),
    });

    // The selects stay native: the host gives them the kit look and popup, and
    // refreshAppOptions()/refreshViewOptions() rebuild their options with
    // innerHTML, which would remove the <select> nova-select keeps inside.
    const appSelect = createEl('select', { className: 'events-select' });
    appSelect.appendChild(createEl('option', { value: '', textContent: _t('apps.events.filter.allApps') }));

    const categorySelect = createEl('select', { className: 'events-select' });
    categorySelect.appendChild(createEl('option', { value: '', textContent: _t('apps.events.filter.allCategories') }));
    const categoryList = (typeof EventLog.getCategories === 'function') ? EventLog.getCategories() : [];
    for (const c of categoryList) {
      categorySelect.appendChild(createEl('option', { value: c, textContent: c }));
    }

    const severitySelect = createEl('select', { className: 'events-select' });
    for (const [value, label] of [['', _t('apps.events.filter.allSeverities')], ['info', _t('apps.events.severity.info')], ['warn', _t('apps.events.severity.warn')], ['error', _t('common.error')]]) {
      severitySelect.appendChild(createEl('option', { value, textContent: label }));
    }

    const timeRangeSelect = createEl('select', { className: 'events-select' });
    for (const [value, label] of [
      ['all', _t('apps.events.time.all')],
      ['5m', _t('apps.events.time.last5m')],
      ['15m', _t('apps.events.time.last15m')],
      ['1h', _t('apps.events.time.last1h')],
      ['session', _t('apps.events.time.thisSession')],
    ]) {
      timeRangeSelect.appendChild(createEl('option', { value, textContent: label }));
    }

    const sortSelect = createEl('select', { className: 'events-select' });
    for (const [value, label] of [
      ['newest', _t('apps.events.sort.newest')],
      ['oldest', _t('apps.events.sort.oldest')],
      ['severity', _t('apps.events.sort.severity')],
      ['app', _t('apps.events.sort.az')],
    ]) {
      sortSelect.appendChild(createEl('option', { value, textContent: label }));
    }

    const savedViewSelect = createEl('select', { className: 'events-select' });
    refreshViewOptions();

    const saveViewBtn = { value: 'saveView', label: _t('apps.events.toolbar.saveView'), hint: _t('apps.events.toolbar.saveViewTitle') };
    const manageViewsBtn = { value: 'manage', label: _t('apps.events.toolbar.manage'), hint: _t('apps.events.toolbar.manageTitle') };

    const pauseBtn = createEl('nova-button', { textContent: _t('apps.events.toolbar.pause'), title: _t('apps.events.toolbar.pauseTitle') });
    const clearBtn = createEl('nova-button', { textContent: _t('apps.events.toolbar.clear'), title: _t('apps.events.toolbar.clearTitle') });
    const exportBtn = { value: 'export', label: _t('apps.events.toolbar.export'), hint: _t('apps.events.toolbar.exportTitle') };

    // Occasional actions live in a menu so the toolbar leaves room for the
    // log at the minimum window size.
    const moreMenu = createEl('nova-menu', { className: 'events-more', label: '⋯' });
    const filters = createEl('div', { className: 'events-filters' });
    filters.append(appSelect, categorySelect, severitySelect, timeRangeSelect, sortSelect, savedViewSelect);
    toolbar.append(searchInput, pauseBtn, clearBtn, moreMenu, filters);
    root.appendChild(toolbar);

    const countLine = createEl('nova-hstack', { className: 'nova-caption', justify: 'space-between' });
    const countText = createEl('span', {});
    const rateText = createEl('span', {});
    countLine.append(countText, rateText);
    root.appendChild(countLine);

    const detailPanel = createEl('nova-card', { className: 'events-detail' });
    detailPanel.hidden = true;
    const detailHeader = createEl('nova-hstack', { justify: 'space-between', align: 'center' });
    const detailTitle = createEl('span', { className: 'events-detail-title' });
    const detailClose = createEl('nova-button', { textContent: '✕', title: _t('apps.events.detail.closeTitle'), 'aria-label': _t('apps.events.detail.closeTitle') });
    detailClose.addEventListener('click', () => { selectedEventId = null; detailPanel.hidden = true; render(); });
    detailHeader.append(detailTitle, detailClose);
    detailPanel.appendChild(detailHeader);
    const detailBody = createEl('nova-vstack', { className: 'events-detail-body', gap: '8' });
    detailPanel.appendChild(detailBody);
    root.appendChild(detailPanel);

    const list = createEl('nova-scroll', { className: 'events-list', axis: 'vertical', expand: true });
    const rows = createEl('nova-list', { className: 'events-rows' });
    const emptyState = createEl('nova-center', { fill: true });
    list.append(rows, emptyState);
    root.appendChild(list);

    // ── State ──────────────────────────────────────────────────────────
    const FILTER_STORAGE_KEY = 'nova_events_app_filters';

    let paused = false;
    let searchQuery = '';
    let appFilter = '';
    let categoryFilter = '';
    let severityFilter = '';
    let timeRange = 'all';
    let sortOrder = 'newest';
    let knownApps = new Set();
    let selectedEventId = null;
    let eventDetailEl = null;

    // Restore previously used filters so reopening the app doesn't reset them.
    try {
      const saved = readDevJson('HKND/events/filters', FILTER_STORAGE_KEY, {});
      searchQuery = saved.searchQuery || '';
      appFilter = saved.appFilter || '';
      categoryFilter = saved.categoryFilter || '';
      severityFilter = saved.severityFilter || '';
      timeRange = saved.timeRange || 'all';
      sortOrder = saved.sortOrder || 'newest';
      searchInput.value = searchQuery;
      appSelect.value = appFilter;
      categorySelect.value = categoryFilter;
      severitySelect.value = severityFilter;
      timeRangeSelect.value = timeRange;
      sortSelect.value = sortOrder;
    } catch { /* corrupt/missing — just start with defaults */ }

    function saveFilters() {
      writeDevJson('HKND/events/filters', FILTER_STORAGE_KEY, { searchQuery, appFilter, categoryFilter, severityFilter, timeRange, sortOrder });
    }

    function loadViews() {
      try {
        savedViews = readDevJson(VIEWS_REG_PATH, VIEWS_STORAGE_KEY, []);
        if (!Array.isArray(savedViews)) savedViews = [];
      } catch { savedViews = []; }
    }

    function saveViews() {
      writeDevJson(VIEWS_REG_PATH, VIEWS_STORAGE_KEY, savedViews);
    }

    function loadAlerts() {
      try {
        alertRules = readDevJson(ALERTS_REG_PATH, ALERTS_STORAGE_KEY, []);
        if (!Array.isArray(alertRules)) alertRules = [];
      } catch { alertRules = []; }
    }

    function saveAlerts() {
      writeDevJson(ALERTS_REG_PATH, ALERTS_STORAGE_KEY, alertRules);
    }

    function refreshViewOptions() {
      savedViewSelect.innerHTML = '';
      savedViewSelect.appendChild(createEl('option', { value: '', textContent: _t('apps.events.views.savedViews') }));
      for (const v of savedViews) {
        savedViewSelect.appendChild(createEl('option', { value: v.id, textContent: v.name }));
      }
    }

    // Session ids read session_YYYY-MM-DD_HHMM. They are not a format
    // Date parses, so take the time the session was recorded at and only
    // fall back to reading the id itself.
    function sessionStartFromId(id) {
      const parts = /^session_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$/.exec(id || '');
      return parts ? new Date(+parts[1], +parts[2] - 1, +parts[3], +parts[4], +parts[5]).getTime() : NaN;
    }

    function getCurrentSessionId() {
      if (!currentSessionId) {
        const today = new Date();
        const key = `session_${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}_${String(today.getHours()).padStart(2,'0')}${String(today.getMinutes()).padStart(2,'0')}`;
        return key;
      }
      return currentSessionId;
    }

    // Rolling events/sec: timestamps of events seen in the last 5s window.
    const RATE_WINDOW_MS = 5000;
    let recentTimestamps = [];
    function recordRate(entries) {
      const now = Date.now();
      for (const e of entries) recentTimestamps.push(e.timestamp);
      recentTimestamps = recentTimestamps.filter(t => now - t <= RATE_WINDOW_MS);
      const perSec = recentTimestamps.length / (RATE_WINDOW_MS / 1000);
      rateText.textContent = perSec > 0 ? `${perSec.toFixed(1)}/s` : '';
    }
    let lastSeenCount = 0;

    const SEVERITY_CLASS = { info: 'events-severity-info', warn: 'events-severity-warn', error: 'events-severity-error' };
    const severityClass = severity => SEVERITY_CLASS[severity] || SEVERITY_CLASS.info;
    const SEVERITY_LABEL = { info: 'INFO', warn: 'WARN', error: 'ERROR' };

    function evaluateAlerts(entries) {
      for (const rule of alertRules) {
        if (!rule.enabled) continue;
        let matched = false;
        let matchedEntry = null;
        for (const e of entries) {
          let ok = true;
          if (rule.app && e.app !== rule.app) ok = false;
          if (rule.category && e.category !== rule.category) ok = false;
          if (rule.severity && e.severity !== rule.severity) ok = false;
          if (rule.contains && !e.message.toLowerCase().includes(rule.contains.toLowerCase())) ok = false;
          if (ok) { matched = true; matchedEntry = e; break; }
        }
        if (matched && rule.lastFiredAt && (Date.now() - rule.lastFiredAt < 60_000)) continue;
        if (matched) {
          rule.lastFiredAt = Date.now();
          saveAlerts();
          if (typeof Notify !== 'undefined') {
            Notify.show({
              title: _t('apps.events.alerts.notificationTitle', { name: rule.name }),
              body: matchedEntry ? matchedEntry.message.slice(0, 120) : _t('apps.events.alerts.matchingEvent'),
              type: rule.severity === 'error' ? 'error' : 'warn',
              appName: 'Events',
              icon: 'alert',
            });
          }
        }
      }
    }

    function refreshAppOptions(entries) {
      let changed = false;
      for (const e of entries) {
        if (!knownApps.has(e.app)) { knownApps.add(e.app); changed = true; }
      }
      if (!changed) return;
      const current = appSelect.value;
      appSelect.innerHTML = '';
      appSelect.appendChild(createEl('option', { value: '', textContent: _t('apps.events.filter.allApps') }));
      for (const app of [...knownApps].sort((a, b) => a.localeCompare(b))) {
        appSelect.appendChild(createEl('option', { value: app, textContent: app }));
      }
      appSelect.value = current;
    }

    function formatTime(ts) {
      const d = new Date(ts);
      return d.toLocaleTimeString(undefined, { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
    }

    function matches(e) {
      if (severityFilter && e.severity !== severityFilter) return false;
      if (appFilter && e.app !== appFilter) return false;
      if (categoryFilter && e.category !== categoryFilter) return false;
      if (timeRange && timeRange !== 'all') {
        const now = Date.now();
        const ts = e.timestamp;
        let cutoff;
        if (timeRange === '5m') cutoff = now - 5 * 60 * 1000;
        else if (timeRange === '15m') cutoff = now - 15 * 60 * 1000;
        else if (timeRange === '1h') cutoff = now - 60 * 60 * 1000;
        else if (timeRange === 'session') cutoff = currentSessionStartedAt;
        if (cutoff && ts < cutoff) return false;
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const messageMatch = e.message.toLowerCase().includes(q);
        const appMatch = e.app.toLowerCase().includes(q);
        const appIdMatch = e.data && e.data.appId && String(e.data.appId).toLowerCase().includes(q);
        if (!messageMatch && !appMatch && !appIdMatch) return false;
      }
      return true;
    }

    const SEVERITY_RANK = { error: 0, warn: 1, info: 2 };

    function sortEntries(entries) {
      const sorted = entries.slice();
      switch (sortOrder) {
        case 'oldest':
          sorted.sort((a, b) => a.timestamp - b.timestamp);
          break;
        case 'severity':
          sorted.sort((a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) || b.timestamp - a.timestamp);
          break;
        case 'app':
          sorted.sort((a, b) => (a.app || '').localeCompare(b.app || '') || b.timestamp - a.timestamp);
          break;
        case 'newest':
        default:
          sorted.sort((a, b) => b.timestamp - a.timestamp);
          break;
      }
      return sorted;
    }

    // Two entries are considered "correlated" if they share the same
    // data.appId and land within this many ms of each other. This groups
    // e.g. a launch → permission-check → window-opened burst from one
    // action into a single collapsible cluster instead of separate rows.
    const CORRELATION_WINDOW_MS = 1500;

    function buildGroups(filtered) {
      // Walk filtered entries and cluster adjacent ones that share an appId
      // and are close in time. Sort order is preserved within each cluster.
      const groups = [];
      let current = null;
      for (const e of filtered) {
        const appId = e.data && e.data.appId;
        if (
          appId &&
          current &&
          current.appId === appId &&
          (current.entries[current.entries.length - 1].timestamp - e.timestamp) <= CORRELATION_WINDOW_MS
        ) {
          current.entries.push(e);
        } else {
          current = { appId: appId || null, entries: [e] };
          groups.push(current);
        }
      }
      return groups;
    }

    function renderRow(e) {
      const isSelected = selectedEventId === e.id;
      const row = createEl('nova-list-item', { value: e.id, selected: isSelected, className: 'events-row' });
      row.appendChild(createEl('span', { className: 'events-time', textContent: formatTime(e.timestamp) }));
      row.appendChild(createEl('span', {
        className: 'events-severity ' + severityClass(e.severity),
        textContent: SEVERITY_LABEL[e.severity] || 'INFO'
      }));
      row.appendChild(createEl('span', { className: 'events-app', textContent: `[${e.app}]` }));
      if (e.category) {
        row.appendChild(createEl('nova-badge', { variant: 'neutral', textContent: e.category }));
      }
      row.appendChild(createEl('span', { className: 'events-message', textContent: e.message }));
      if (e.data != null) {
        row.appendChild(createEl('span', { className: 'events-data', title: _t('apps.events.row.dataPayloadTitle'), textContent: '●' }));
      }
      row.addEventListener('click', () => {
        selectedEventId = e.id;
        renderDetail(e);
        render();
      });
      return row;
    }

    function renderDetail(e) {
      if (!e) { detailPanel.hidden = true; return; }
      detailPanel.hidden = false;
      detailTitle.textContent = `${new Date(e.timestamp).toLocaleTimeString()} — [${e.app}] ${e.message}`;
      detailBody.innerHTML = '';

      const meta = createEl('div', { className: 'nova-caption' });
      meta.textContent = _t('apps.events.detail.meta', { id: e.id, severity: e.severity, category: e.category || _t('apps.events.detail.none') });
      detailBody.appendChild(meta);

      // Correlated breadcrumbs — show related events with same appId in ±3s window
      const all = EventLog.getAll();
      const related = all.filter(r => r.id !== e.id && r.data && e.data && r.data.appId && r.data.appId === e.data.appId && Math.abs(r.timestamp - e.timestamp) <= 3000).slice(0, 8);
      if (related.length) {
        const crumbLabel = createEl('div', { className: 'nova-caption events-label' });
        crumbLabel.textContent = _t('apps.events.detail.relatedEvents', { appId: e.data.appId });
        detailBody.appendChild(crumbLabel);
        const crumbBox = createEl('nova-list', { className: 'events-related' });
        for (const r of related) {
          const crumb = createEl('nova-list-item', { value: r.id, textContent: `${formatTime(r.timestamp)} [${r.severity.toUpperCase()}] ${r.message.slice(0, 90)}` });
          crumb.addEventListener('click', () => { selectedEventId = r.id; renderDetail(r); render(); });
          crumbBox.appendChild(crumb);
        }
        detailBody.appendChild(crumbBox);
      }

      if (e.data != null) {
        const dataLabel = createEl('div', { className: 'nova-caption events-label' });
        dataLabel.textContent = _t('apps.events.detail.dataPayload');
        detailBody.appendChild(dataLabel);
        const pre = document.createElement('pre');
        pre.className = 'events-payload';
        try { pre.textContent = JSON.stringify(e.data, null, 2); } catch { pre.textContent = String(e.data); }
        detailBody.appendChild(pre);
      }
    }

    let lastFiltered = [];

    function render() {
      const all = EventLog.getAll();
      refreshAppOptions(all);
      const filtered = sortEntries(all.filter(matches));
      lastFiltered = filtered;

      // Rate indicator only tracks genuinely new entries since the last
      // render, not the whole filtered set, so it reflects live throughput.
      if (all.length !== lastSeenCount) {
        const newCount = Math.max(0, all.length - lastSeenCount);
        recordRate(all.slice(0, newCount));
        lastSeenCount = all.length;
        evaluateAlerts(all.slice(0, newCount));
      }

      countText.textContent = filtered.length === all.length
        ? (all.length === 1 ? _t('apps.events.count.one', { count: all.length }) : _t('apps.events.count.many', { count: all.length }))
        : _t('apps.events.count.filtered', { filtered: filtered.length, total: all.length });

      // The list is rebuilt on every log change; remember the focused row so
      // keyboard users keep their place after the rebuild.
      const focusedId = rows.contains(document.activeElement) ? document.activeElement.getAttribute('value') : null;
      rows.innerHTML = '';
      rows.hidden = !filtered.length;
      emptyState.hidden = !!filtered.length;
      if (!filtered.length) {
        emptyState.innerHTML = '';
        emptyState.appendChild(createEl('nova-empty-state', {
          heading: all.length ? _t('apps.events.empty.noMatch') : _t('apps.events.empty.none')
        }));
        return;
      }

      // Newest first — matches EventLog.log's unshift order already, so no
      // extra sort needed here.
      const groups = buildGroups(filtered.slice(0, 500));
      for (const g of groups) {
        if (g.entries.length === 1) {
          rows.appendChild(renderRow(g.entries[0]));
          continue;
        }

        // Correlated cluster: show the newest entry as the summary row with
        // a count badge; the rest render underneath, indented, always visible
        // (no separate collapse state needed — the cluster itself is the
        // grouping, not another layer of hide/show).
        const head = g.entries[0];
        const headRow = renderRow(head);
        headRow.appendChild(createEl('nova-badge', {
          variant: 'neutral',
          textContent: _t('apps.events.cluster.relatedCount', { count: g.entries.length - 1 })
        }));
        rows.appendChild(headRow);

        const clusterBox = createEl('div', { className: 'events-cluster', role: 'group' });
        for (const e of g.entries.slice(1)) {
          clusterBox.appendChild(renderRow(e));
        }
        rows.appendChild(clusterBox);
      }
      if (focusedId !== null) {
        [...rows.querySelectorAll('nova-list-item')].find(r => r.getAttribute('value') === focusedId)?.focus();
      }
    }

    // ── Live updates ───────────────────────────────────────────────────
    const unsubscribe = EventLog.subscribe(() => {
      if (paused) return;
      render();
    });
    state.cleanups.push(unsubscribe);

    // ── Wiring ─────────────────────────────────────────────────────────
    searchInput.addEventListener('input', () => { searchQuery = searchInput.value; saveFilters(); render(); }, { signal: ac.signal });
    appSelect.addEventListener('change', () => { appFilter = appSelect.value; saveFilters(); render(); }, { signal: ac.signal });
    categorySelect.addEventListener('change', () => { categoryFilter = categorySelect.value; saveFilters(); render(); }, { signal: ac.signal });
    severitySelect.addEventListener('change', () => { severityFilter = severitySelect.value; saveFilters(); render(); }, { signal: ac.signal });
    timeRangeSelect.addEventListener('change', () => { timeRange = timeRangeSelect.value; saveFilters(); render(); }, { signal: ac.signal });
    sortSelect.addEventListener('change', () => { sortOrder = sortSelect.value; saveFilters(); render(); }, { signal: ac.signal });

    pauseBtn.addEventListener('click', () => {
      paused = !paused;
      pauseBtn.textContent = paused ? _t('apps.events.toolbar.resume') : _t('apps.events.toolbar.pause');
      pauseBtn.setAttribute('aria-pressed', String(paused));
      if (!paused) render();
    }, { signal: ac.signal });

    clearBtn.addEventListener('click', () => {
      EventLog.clear();
      recentTimestamps = [];
      lastSeenCount = 0;
      rateText.textContent = '';
      render();
    }, { signal: ac.signal });

    const exportEvents = async () => {
      if (!lastFiltered.length) return;
      const lines = lastFiltered.map(e => `${new Date(e.timestamp).toISOString()} [${SEVERITY_LABEL[e.severity] || 'INFO'}] [${e.app}] ${e.message}`);
      try {
        await SystemDialogs.saveContent({
          title: _t('apps.events.toolbar.exportTitle'),
          suggestedName: 'nbosp-events-' + new Date().toISOString().replace(/[:.]/g, '-') + '.txt',
          accept: '.txt',
        }, lines.join('\n'));
      } catch (error) {
        console.error('[Events] Export failed:', error);
        Notify.show({ title: _t('apps.sysdialog.saveFailed'), body: error.message, type: 'error', appName: 'Events' });
      }
    };

    // ── Saved views ─────────────────────────────────────────────────────
    async function promptViewName(existing) {
      const name = await showPrompt(existing ? _t('apps.events.views.renamePrompt') : _t('apps.events.views.namePrompt'), existing ? existing.name : '');
      if (name === null) return null;
      const trimmed = name.trim();
      if (!trimmed) return null;
      return trimmed;
    }

    const saveView = async () => {
      const name = await promptViewName(null);
      if (!name) return;
      const view = {
        id: 'view_' + Date.now(),
        name,
        searchQuery, appFilter, categoryFilter, severityFilter, timeRange, sortOrder,
        createdAt: Date.now(),
      };
      savedViews.push(view);
      saveViews();
      refreshViewOptions();
      savedViewSelect.value = view.id;
    };

    savedViewSelect.addEventListener('change', () => {
      const id = savedViewSelect.value;
      if (!id) return;
      const view = savedViews.find(v => v.id === id);
      if (!view) return;
      searchQuery = view.searchQuery || '';
      appFilter = view.appFilter || '';
      categoryFilter = view.categoryFilter || '';
      severityFilter = view.severityFilter || '';
      timeRange = view.timeRange || 'all';
      sortOrder = view.sortOrder || 'newest';
      searchInput.value = searchQuery;
      appSelect.value = appFilter;
      categorySelect.value = categoryFilter;
      severitySelect.value = severityFilter;
      timeRangeSelect.value = timeRange;
      sortSelect.value = sortOrder;
      saveFilters();
      render();
    }, { signal: ac.signal });

    async function openManageViewsModal() {
      if (!savedViews.length) { await showModal(_t('apps.events.views.manageTitle'), _t('apps.events.views.empty')); return; }

      const body = createEl('nova-vstack', { className: 'events-dialog', gap: '8' });
      for (const v of savedViews) {
        const row = createEl('nova-row');
        row.appendChild(createEl('span', { className: 'events-grow', textContent: v.name }));
        const renameBtn = createEl('nova-button', { textContent: _t('common.rename') });
        const deleteBtn = createEl('nova-button', { variant: 'danger', textContent: _t('apps.events.views.delete') });
        renameBtn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          const newName = await promptViewName(v);
          if (newName) { v.name = newName; saveViews(); refreshViewOptions(); row.firstChild.textContent = newName; }
        });
        deleteBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          savedViews = savedViews.filter(sv => sv.id !== v.id);
          saveViews();
          refreshViewOptions();
          if (savedViewSelect.value === v.id) savedViewSelect.value = '';
          row.remove();
        });
        const actions = createEl('nova-hstack', { gap: '6' });
        actions.append(renameBtn, deleteBtn);
        row.appendChild(actions);
        body.appendChild(row);
      }

      await showModal(_t('apps.events.views.manageTitle'), body, [{ label: _t('common.close'), primary: true }]);
    }

    // ── Alert rules (quick inline) ──────────────────────────────────────
    const alertsBtn = { value: 'alerts', label: _t('apps.events.toolbar.alerts'), hint: _t('apps.events.toolbar.alertsTitle') };

    async function openAlertsModal() {
      const body = createEl('nova-vstack', { className: 'events-dialog', gap: '10' });

      const list = createEl('nova-scroll', { axis: 'vertical', 'max-height': '180' });
      function renderRuleList() {
        list.innerHTML = '';
        if (!alertRules.length) {
          list.appendChild(createEl('nova-empty-state', { heading: _t('apps.events.alerts.empty') }));
          return;
        }
        const group = createEl('nova-group', { className: 'events-rules' });
        for (const r of alertRules) {
          const row = createEl('nova-row');
          row.appendChild(createEl('span', {
            className: 'events-rule' + (r.enabled ? '' : ' nova-caption'),
            textContent: `[${r.severity || 'any'}] ${r.app || '*'}/${r.category || '*'} "${r.contains || ''}"`
          }));
          const toggleBtn = createEl('nova-button', { textContent: r.enabled ? _t('apps.events.alerts.enabled') : _t('apps.events.alerts.disabled') });
          const removeBtn = createEl('nova-button', { variant: 'danger', textContent: _t('common.remove') });
          toggleBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            r.enabled = !r.enabled;
            saveAlerts();
            renderRuleList();
          });
          removeBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            alertRules = alertRules.filter(ar => ar.id !== r.id);
            saveAlerts();
            renderRuleList();
          });
          const actions = createEl('nova-hstack', { gap: '6' });
          actions.append(toggleBtn, removeBtn);
          row.appendChild(actions);
          group.appendChild(row);
        }
        list.appendChild(group);
      }
      renderRuleList();
      body.appendChild(list);

      body.appendChild(createEl('div', { className: 'nova-caption events-label events-section', textContent: _t('apps.events.alerts.addRule') }));

      const form = createEl('nova-vstack', { gap: '6' });
      const nameInput = createEl('nova-text-field', { placeholder: _t('apps.events.alerts.ruleNamePlaceholder') });
      const fieldsRow = createEl('nova-vstack', { gap: '6' });
      const sevInput = createEl('nova-select');
      for (const [value, label] of [['', _t('apps.events.filter.anySeverity')], ['info', _t('apps.events.severity.info')], ['warn', _t('apps.events.severity.warn')], ['error', _t('common.error')]]) {
        sevInput.appendChild(createEl('option', { value, textContent: label }));
      }
      const appInput = createEl('nova-text-field', { placeholder: _t('apps.events.alerts.appPlaceholder') });
      const categoryInput = createEl('nova-text-field', { placeholder: _t('apps.events.alerts.categoryPlaceholder') });
      fieldsRow.append(sevInput, appInput, categoryInput);
      const containsInput = createEl('nova-text-field', { placeholder: _t('apps.events.alerts.containsPlaceholder') });
      const addBtn = createEl('nova-button', { variant: 'primary', textContent: _t('apps.events.alerts.addRuleButton') });

      addBtn.addEventListener('click', () => {
        const rule = {
          id: 'alert_' + Date.now(),
          name: nameInput.value.trim() || _t('apps.events.alerts.unnamed'),
          severity: sevInput.value || null,
          app: appInput.value.trim() || null,
          category: categoryInput.value.trim() || null,
          contains: containsInput.value.trim() || null,
          enabled: true,
          lastFiredAt: null,
        };
        alertRules.push(rule);
        saveAlerts();
        renderRuleList();
        nameInput.value = ''; sevInput.value = ''; appInput.value = ''; categoryInput.value = ''; containsInput.value = '';
      });

      form.appendChild(nameInput);
      form.appendChild(fieldsRow);
      form.appendChild(containsInput);
      const addRow = createEl('nova-hstack'); // keeps the button at its own width in the stretching column
      addRow.appendChild(addBtn);
      form.appendChild(addRow);
      body.appendChild(form);

      await showModal(_t('apps.events.alerts.title'), body, [{ label: _t('common.close'), primary: true }]);
    }

    // ── Session tracking ────────────────────────────────────────────────
    function recordSessionStart() {
      const sid = getCurrentSessionId();
      currentSessionId = sid;
      currentSessionStartedAt = sessionStartFromId(sid);
      try {
        const sessions = readDevJson(SESSION_REG_PATH, SESSION_STORAGE_KEY, []);
        const existing = sessions.find(s => s.id === sid);
        if (existing) {
          currentSessionStartedAt = existing.startedAt;
        } else {
          currentSessionStartedAt = Date.now();
          sessions.push({ id: sid, startedAt: currentSessionStartedAt, eventCount: 0 });
          writeDevJson(SESSION_REG_PATH, SESSION_STORAGE_KEY, sessions.slice(-20));
        }
      } catch {}
    }
    recordSessionStart();

    const compareBtn = { value: 'compare', label: _t('apps.events.toolbar.compare'), hint: _t('apps.events.toolbar.compareTitle') };

    function renderDiffColumn(label, entries) {
      const col = createEl('nova-vstack', { className: 'events-diff-col', gap: '4' });
      col.appendChild(createEl('div', { className: 'nova-caption events-label', textContent: _t('apps.events.compare.columnTitle', { label, count: entries.length }) }));
      const box = createEl('nova-scroll', { className: 'events-diff-box', axis: 'vertical', 'max-height': '200', padding: '6' });
      if (!entries.length) {
        box.appendChild(createEl('div', { className: 'events-muted', textContent: _t('apps.events.detail.none') }));
      } else {
        for (const e of entries.slice(0, 20)) {
          box.appendChild(createEl('div', {
            className: 'events-diff-entry ' + severityClass(e.severity),
            title: `${formatTime(e.timestamp)} [${e.severity.toUpperCase()}] [${e.app}] ${e.message}`,
            textContent: `${formatTime(e.timestamp)} [${e.app}] ${e.message}`
          }));
        }
      }
      col.appendChild(box);
      return col;
    }

    async function openCompareModal() {
      let sessions = [];
      try { sessions = readDevJson(SESSION_REG_PATH, SESSION_STORAGE_KEY, []); } catch {}
      if (sessions.length < 2) { await showModal(_t('apps.events.compare.title'), _t('apps.events.compare.needTwo')); return; }

      const picker = createEl('nova-list');
      const otherSessions = sessions.filter(s => s.id !== currentSessionId);
      for (const s of otherSessions) {
        const row = createEl('nova-list-item', {
          value: s.id,
          textContent: `${s.id}  (${new Date(s.startedAt).toLocaleString()})`
        });
        row.addEventListener('click', () => showDiff(s));
        picker.appendChild(row);
      }

      async function showDiff(other) {
        const withinSession = (e, startedAt) => e.timestamp >= startedAt && e.timestamp < startedAt + 24 * 60 * 60 * 1000;
        const otherEvents = EventLog.getAll().filter(e => withinSession(e, other.startedAt ?? sessionStartFromId(other.id)));
        const currentEvents = EventLog.getAll().filter(e => withinSession(e, currentSessionStartedAt));
        const onlyInOther = otherEvents.filter(e => !currentEvents.some(c => c.id === e.id));
        const onlyInCurrent = currentEvents.filter(e => !otherEvents.some(o => o.id === e.id));

        const diffBody = createEl('nova-vstack', { className: 'events-dialog', gap: '8' });
        diffBody.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.events.compare.currentVsOther', { current: currentSessionId, other: other.id }) }));
        const cols = createEl('nova-hstack', { gap: '10', align: 'stretch' });
        cols.appendChild(renderDiffColumn(_t('apps.events.compare.newInCurrent'), onlyInCurrent));
        cols.appendChild(renderDiffColumn(_t('apps.events.compare.newInOther'), onlyInOther));
        diffBody.appendChild(cols);

        await showModal(_t('apps.events.compare.diffTitle'), diffBody, [{ label: _t('common.close'), primary: true }]);
      }

      await showModal(_t('apps.events.compare.title'), picker, [{ label: _t('common.cancel') }]);
    }

    moreMenu.items = [saveViewBtn, manageViewsBtn, exportBtn, alertsBtn, compareBtn];
    const menuActions = {
      saveView,
      manage: openManageViewsModal,
      export: exportEvents,
      alerts: openAlertsModal,
      compare: openCompareModal,
    };
    moreMenu.addEventListener('select', (event) => { menuActions[event.detail.value]?.(); }, { signal: ac.signal });

    // Live language switch — render() is the app's pure re-render entry point
    // (the same path EventLog.subscribe drives on every log change), so a
    // languageChanged event can safely relabel the list surface in place.
    if (!window.__eventsLocaleWired) {
      window.__eventsLocaleWired = true;
      OS.events?.on?.('languageChanged', () => {
        try { window.NovaI18n?.applyStaticDom?.(document); render(); } catch (e) { console.warn('[Events] Language change re-render failed:', e); }
      });
    }

    render();
  }
});