;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.permissions',
  name: 'Permissions',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Review, grant, and revoke permissions across registered apps',
  category: 'developer',
  devOnly: true,
  defaultSize: [720, 600],
  minSize: [480, 400],
  init(content, state, options) {
    if (!window.AppDirs?.getAppDataPath('com.nbosp.permissions', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.permissions',
        hint: _t('apps.permissions.guard.appDataMissing') + ' ' + _t('apps.permissions.guard.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }

    if (!OS.settings.get('devMode')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', { heading: _t('apps.permissions.guard.devModeRequired') }));
      content.appendChild(warn);
      return;
    }

    // grantPermission/revokePermission/resetPermission/getAppPermissions/
    // getConsentLog/getStats/PERMISSION_CATEGORIES are all confirmed
    // present on the exported window.AppPermissionManager object (checked
    // against app-permission-manager.js's own return statement — not
    // guessed from naming convention). RISK_COLORS is defined in that
    // file too but never exported, so this app keeps its own copy rather
    // than reaching into the module's closure.
    const managerAvailable = typeof AppPermissionManager !== 'undefined';
    const RISK_COLORS = { low: 'var(--nova-success)', medium: 'var(--nova-warning)', high: 'var(--nova-warning)', critical: 'var(--nova-danger)' };

    const root = createEl('nova-vstack', { className: 'nova-app', height: '100%', gap: '0' });
    content.appendChild(root);

    const ac = new AbortController();
    state.cleanups.push(() => ac.abort());

    // ── View state ───────────────────────────────────────────────────────
    // 'list' = all apps with granted/denied/pending counts (the original
    // view). 'detail' = one app's permissions, one row per permission with
    // grant/revoke/reset actions. 'log' = the consent log, newest first.
    let view = 'list';
    let detailAppId = null;
    let listSearch = '';
    let logSearch = '';

    // AppPermissionManager has no clearConsentLog/exportConsentLog — the
    // manager module doesn't expose one (confirmed against its return
    // statement, only getConsentLog exists). "Clear" therefore can't
    // delete server-side history; it's a client-side cutoff timestamp
    // that hides everything before it. Persisted so it survives closing
    // and reopening the app, same storage pattern as modules.js.
    const LOG_CUTOFF_KEY = 'nbosp_permissions_log_cutoff';
    const LOG_CUTOFF_REG_PATH = 'HKND/com.nbosp.permissions/logCutoff'; // live path; the LS key is the seed + fallback
    function permsReg() {
      return (typeof window !== 'undefined' && window.NovaRegistry && typeof window.NovaRegistry.get === 'function')
        ? window.NovaRegistry : null;
    }
    let logCutoff = 0;
    try {
      const r = permsReg();
      let stored = null;
      if (r) { try { stored = r.get(LOG_CUTOFF_REG_PATH); } catch { stored = null; } }
      if (stored === null || stored === undefined) stored = Number(localStorage.getItem(LOG_CUTOFF_KEY)) || 0;
      logCutoff = Number(stored) || 0;
    } catch { /* best-effort */ }
    function saveLogCutoff() {
      try {
        const r = permsReg();
        if (r) {
          try { r.set(LOG_CUTOFF_REG_PATH, logCutoff, { type: 'REG_QWORD', source: 'permissions-app' }); return; }
          catch { /* fall through to legacy */ }
        }
        if (typeof lsSave === 'function') lsSave(LOG_CUTOFF_KEY, logCutoff);
        else localStorage.setItem(LOG_CUTOFF_KEY, String(logCutoff));
      } catch { /* best-effort, same degrade-silently pattern as elsewhere */ }
    }

    const tabBar = createEl('nova-toolbar');
    const tabs = createEl('nova-tabs');
    const listTabBtn = createEl('nova-tab', { value: 'list', textContent: _t('apps.permissions.tabs.apps') });
    const logTabBtn = createEl('nova-tab', { value: 'log', textContent: _t('apps.permissions.tabs.consentLog') });
    // click, not the kit's select event: the Apps tab stays selected in the
    // detail view, and clicking it there must still go back to the list.
    listTabBtn.addEventListener('click', () => { view = 'list'; detailAppId = null; syncTabs(); render(); }, { signal: ac.signal });
    logTabBtn.addEventListener('click', () => { view = 'log'; syncTabs(); render(); }, { signal: ac.signal });
    tabs.append(listTabBtn, logTabBtn);
    tabBar.appendChild(tabs);
    root.appendChild(tabBar);

    function syncTabs() {
      const active = view === 'log' ? logTabBtn : listTabBtn;
      [listTabBtn, logTabBtn].forEach(b => b.toggleAttribute('selected', b === active));
    }

    const scroll = createEl('nova-scroll', { axis: 'vertical', padding: '16', expand: true });
    root.appendChild(scroll);

    // A view re-renders its results after every keystroke in its filter.
    // The filter stays in the page for that: taking it out, even to put it
    // straight back, blurs it.
    function keepOnly(parent, keep) {
      for (const child of [...parent.children]) {
        if (child !== keep) child.remove();
      }
    }

    function riskBadge(permission) {
      const cat = managerAvailable ? AppPermissionManager.PERMISSION_CATEGORIES[permission] : null;
      const risk = cat?.risk ?? 'low';
      const label = managerAvailable && AppPermissionManager.permissionLabel
        ? AppPermissionManager.permissionLabel(permission)
        : (cat?.label ?? permission);
      return { risk, label, color: RISK_COLORS[risk] || RISK_COLORS.low };
    }

    // window.AppPermissionsMap (from app-permissions-bootstrap.js) is the
    // real source of permissions for the 14 built-in apps that never
    // declare a `permissions` array on their own registerApp() call —
    // Clock, Calculator, Browser, Calendar, Contacts, etc. That map is
    // keyed by each app's *internal* id (confirmed against each app file:
    // Settings -> 'com.nbosp.settings', TextEdit -> 'textedit', Terminal -> 'terminal',
    // Files -> 'files', not the display name), split into `normal`
    // (auto-granted, never prompts) and `dangerous` (prompts via
    // requestAll, user-revocable) tiers.
    //
    // A handful of dev-tier apps (sysaccess, perf) declare their own
    // `permissions` array AND have a bootstrap-map entry. perf's two
    // sources agree exactly; sysaccess's don't (its own declared list is
    // missing 'fs:access', which the bootstrap map's dangerous tier
    // includes and the wrapper actually enforces on launch) — so rather
    // than silently pick one source, this unions both and tags entries
    // that came only from the declared array as tier 'declared' so a
    // mismatch like that stays visible instead of getting papered over.
    function getEffectivePermissions(app) {
      const declared = new Set(app.permissions || []);
      const bootstrap = window.AppPermissionsMap?.[app.id];
      const normal = new Set(bootstrap?.normal || []);
      const dangerous = new Set(bootstrap?.dangerous || []);

      const all = new Set([...declared, ...normal, ...dangerous]);
      return [...all].map(permission => ({
        permission,
        tier: dangerous.has(permission) ? 'dangerous' : normal.has(permission) ? 'normal' : 'declared',
      }));
    }

    function renderList() {
      let searchInput = scroll.querySelector('.perm-list-filter');
      if (!searchInput) {
        searchInput = createEl('nova-text-field', {
          className: 'perm-filter perm-list-filter',
          placeholder: _t('apps.permissions.list.filterPlaceholder'),
          value: listSearch,
        });
        searchInput.addEventListener('input', () => { listSearch = searchInput.value; renderList(); }, { signal: ac.signal });
        scroll.replaceChildren(searchInput);
      }
      keepOnly(scroll, searchInput);

      const allApps = Array.isArray(window.APP_REGISTRY) ? window.APP_REGISTRY : [];

      if (!allApps.length) {
        scroll.appendChild(createEl('nova-empty-state', { heading: _t('apps.permissions.list.noAppsRegistered') }));
        return;
      }

      const q = listSearch.trim().toLowerCase();
      const apps = q ? allApps.filter(a => (a.name || '').toLowerCase().includes(q) || a.id.toLowerCase().includes(q)) : allApps;

      if (!managerAvailable) {
        scroll.appendChild(createEl('nova-banner', { className: 'perm-banner', variant: 'warning', textContent: _t('apps.permissions.list.managerUnavailableListOnly') }));
      }

      if (q && !apps.length) {
        scroll.appendChild(createEl('nova-empty-state', { heading: _t('apps.permissions.list.noAppsMatch', { query: listSearch }) }));
        return;
      }

      const table = createEl('nova-group', { className: 'perm-table', role: 'table' });
      const header = createEl('nova-row', { className: 'perm-table-head', role: 'row' });
      for (const label of [_t('apps.permissions.list.colApp'), _t('apps.permissions.list.colGranted'), _t('apps.permissions.list.colDenied'), _t('apps.permissions.list.colPending'), '']) {
        header.appendChild(createEl('div', { role: 'columnheader', className: 'nova-caption', textContent: label }));
      }
      table.appendChild(header);

      apps.forEach(app => {
        const perms = getEffectivePermissions(app).map(p => p.permission);
        const granted = managerAvailable ? perms.filter(p => AppPermissionManager.isGranted(p, app.id)).length : 0;
        const denied = managerAvailable ? perms.filter(p => AppPermissionManager.isDenied(p, app.id)).length : 0;
        const pending = managerAvailable ? (perms.length - granted - denied) : 0;
        const unknown = managerAvailable ? 0 : perms.length;

        const row = createEl('nova-row', { className: 'perm-row', role: 'row' });
        row.addEventListener('click', () => {
          view = 'detail';
          detailAppId = app.id;
          render();
        }, { signal: ac.signal });
        row.appendChild(createEl('div', { role: 'cell', className: 'perm-cell-name', textContent: app.name || app.id }));
        row.appendChild(createEl('nova-badge', { role: 'cell', className: 'perm-count perm-badge-success', textContent: String(granted) }));
        row.appendChild(createEl('nova-badge', { role: 'cell', className: 'perm-count', variant: 'danger', textContent: String(denied) }));
        const pendingBadge = createEl('nova-badge', { role: 'cell', className: 'perm-count perm-badge-warning', textContent: unknown ? '—' : String(pending) });
        if (unknown) pendingBadge.title = _t('apps.permissions.list.managerUnavailableTitle');
        row.appendChild(pendingBadge);

        const actionsCell = createEl('div', { role: 'cell', className: 'perm-cell-actions' });
        if (managerAvailable && granted > 0) {
          const revokeAllBtn = createEl('nova-button', {
            variant: 'danger',
            textContent: _t('apps.permissions.list.revokeAll'),
            title: _t('apps.permissions.list.revokeAllTitle', { app: app.name || app.id }),
          });
          revokeAllBtn.addEventListener('click', (e) => {
            e.stopPropagation(); // don't also trigger the row's drill-into-detail click
            AppPermissionManager.revokeAllPermissions(app.id);
            render();
          }, { signal: ac.signal });
          actionsCell.appendChild(revokeAllBtn);
        }
        // svgIcon is OS-controlled; innerHTML is safe here.
        const chevron = createEl('span', { className: 'perm-chevron', 'aria-hidden': 'true' });
        chevron.innerHTML = svgIcon('chevron-right', 14);
        actionsCell.appendChild(chevron);
        row.appendChild(actionsCell);
        table.appendChild(row);
      });
      scroll.appendChild(table);

      // Permission type reference — unchanged from before, still useful as
      // a glossary, now sourced from the same PERMISSION_CATEGORIES used
      // for risk badges above instead of the flat PERMISSION_TYPES map, so
      // it shows risk/category context instead of just the raw string.
      const ref = createEl('div', { className: 'perm-types' });
      ref.appendChild(createEl('h4', { className: 'perm-types-title', textContent: _t('apps.permissions.list.typesTitle') }));
      const cats = managerAvailable ? AppPermissionManager.PERMISSION_CATEGORIES : {};
      const list = createEl('nova-grid', { className: 'perm-type-grid', gap: '4', 'min-item-size': '220px' });
      for (const [key, val] of Object.entries(cats)) {
        // --perm-risk is the tile's risk stripe (style.css); RISK_COLORS stays the single source of the mapping.
        const row = createEl('div', { className: 'perm-type', style: `--perm-risk: ${RISK_COLORS[val.risk] || RISK_COLORS.low};` });
        row.appendChild(createEl('div', { className: 'perm-type-key', textContent: key }));
        const glossLabel = managerAvailable && AppPermissionManager.permissionLabel
          ? AppPermissionManager.permissionLabel(key) : (val.label ?? key);
        const glossRisk = managerAvailable && AppPermissionManager.riskLabel
          ? AppPermissionManager.riskLabel(val.risk) : val.risk;
        row.appendChild(createEl('div', { className: 'nova-caption', textContent: `${glossLabel} · ${glossRisk}` }));
        list.appendChild(row);
      }
      ref.appendChild(list);
      scroll.appendChild(ref);
    }

    function renderDetail() {
      scroll.innerHTML = '';
      const apps = Array.isArray(window.APP_REGISTRY) ? window.APP_REGISTRY : [];
      const app = apps.find(a => a.id === detailAppId);
      if (!app) {
        view = 'list';
        renderList();
        return;
      }

      const back = createEl('nova-button', { className: 'perm-back', textContent: _t('apps.permissions.detail.backToApps') });
      back.addEventListener('click', () => { view = 'list'; detailAppId = null; render(); }, { signal: ac.signal });
      scroll.appendChild(back);

      scroll.appendChild(createEl('h3', { className: 'nova-title perm-app-name', textContent: app.name || app.id }));
      scroll.appendChild(createEl('div', { className: 'nova-caption perm-app-id', textContent: app.id }));

      const effectivePerms = getEffectivePermissions(app);
      // getAppPermissions(appId) returns only grants that have a recorded
      // state (granted or denied) — a permission the app declares but that
      // was never granted/denied yet won't have an entry, so it's looked
      // up separately here rather than assumed present for every declared
      // permission.
      const grantMap = managerAvailable
        ? new Map(AppPermissionManager.getAppPermissions(app.id).map(g => [g.permission, g]))
        : new Map();

      if (!effectivePerms.length) {
        scroll.appendChild(createEl('nova-empty-state', { heading: _t('apps.permissions.detail.noPermissions') }));
        return;
      }

      if (!managerAvailable) {
        scroll.appendChild(createEl('nova-banner', { className: 'perm-banner', variant: 'warning', textContent: _t('apps.permissions.detail.managerUnavailable') }));
      } else {
        // Bulk actions scoped to this one app, backed by real manager
        // calls — grantPermission looped per-pending permission (no bulk
        // grant exists on the manager) and revokeAllPermissions(appId)
        // (which does exist, confirmed in the manager's return statement).
        // Not offering a cross-app bulk button: the manager has no
        // "revoke this permission everywhere" call, and faking one by
        // looping every app client-side would be a much bigger, riskier
        // action to hide behind an innocuous-looking button.
        const pendingPerms = effectivePerms.filter(({ permission }) => {
          const g = grantMap.get(permission);
          return !g; // no recorded grant/deny state = pending
        });
        const grantedCount = effectivePerms.filter(({ permission }) => grantMap.get(permission)?.granted).length;

        if (pendingPerms.length || grantedCount) {
          const bulkBar = createEl('nova-hstack', { className: 'perm-bulk', gap: '8' });
          if (pendingPerms.length) {
            const grantAllBtn = createEl('nova-button', {
              variant: 'primary',
              textContent: _t('apps.permissions.detail.grantAllPending', { count: pendingPerms.length }),
            });
            grantAllBtn.addEventListener('click', async () => {
              grantAllBtn.disabled = true;
              for (const { permission } of pendingPerms) {
                await AppPermissionManager.grantPermission(permission, app.id, { reason: 'Bulk-granted via Permissions dev tool' });
              }
              render();
            }, { signal: ac.signal });
            bulkBar.appendChild(grantAllBtn);
          }
          if (grantedCount) {
            const revokeAllBtn = createEl('nova-button', {
              variant: 'danger',
              textContent: _t('apps.permissions.detail.revokeAllGranted', { count: grantedCount }),
            });
            revokeAllBtn.addEventListener('click', () => {
              AppPermissionManager.revokeAllPermissions(app.id);
              render();
            }, { signal: ac.signal });
            bulkBar.appendChild(revokeAllBtn);
          }
          scroll.appendChild(bulkBar);
        }
      }

      const group = createEl('nova-group', { className: 'perm-perms' });
      effectivePerms.forEach(({ permission, tier }) => {
        const grant = grantMap.get(permission);
        const status = grant ? (grant.granted ? 'granted' : 'denied') : 'pending';
        const statusText = _t(status === 'granted' ? 'apps.permissions.detail.statusGranted'
          : status === 'denied' ? 'apps.permissions.detail.statusDenied'
          : 'apps.permissions.detail.statusPending');
        const { risk, label, color } = riskBadge(permission);

        // --perm-risk is the row's risk stripe (style.css); RISK_COLORS stays the single source of the mapping.
        const row = createEl('nova-row', { className: 'perm-perm', style: `--perm-risk: ${color};` });

        const text = createEl('div', { className: 'perm-perm-text' });
        text.appendChild(createEl('div', { className: 'perm-perm-key', textContent: permission }));
        const riskText = managerAvailable && AppPermissionManager.riskLabel
          ? AppPermissionManager.riskLabel(risk) : risk;
        const tierText = _t(tier === 'dangerous' ? 'apps.permissions.detail.tierDangerous'
          : tier === 'normal' ? 'apps.permissions.detail.tierNormal'
          : 'apps.permissions.detail.tierDeclared');
        text.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.permissions.detail.permMeta', { label, risk: riskText, tier: tierText }) }));
        const statusBadge = createEl('nova-badge', {
          textContent: statusText,
          variant: status === 'denied' ? 'danger' : null,
          className: status === 'granted' ? 'perm-badge-success' : status === 'pending' ? 'perm-badge-warning' : null,
        });

        if (managerAvailable) {
          const actions = createEl('nova-hstack', { className: 'perm-perm-actions', gap: '6' });

          // grantPermission() persists a grant with no user-facing dialog
          // (confirmed: it calls _persistGrant directly, not the
          // _showPermissionDialog path requestPermission() uses). That's
          // appropriate for a devOnly tool but is a real bypass of the
          // normal consent flow, so the button says so rather than reading
          // like an ordinary toggle.
          if (status !== 'granted') {
            const grantBtn = createEl('nova-button', { variant: 'primary', textContent: _t('apps.permissions.detail.grantNoPrompt') });
            grantBtn.addEventListener('click', async () => {
              grantBtn.disabled = true;
              await AppPermissionManager.grantPermission(permission, app.id, { reason: 'Granted via Permissions dev tool' });
              renderDetail();
            }, { signal: ac.signal });
            actions.appendChild(grantBtn);
          }

          if (status !== 'pending') {
            const resetBtn = createEl('nova-button', { textContent: _t('apps.permissions.detail.resetToPending') });
            resetBtn.addEventListener('click', () => {
              AppPermissionManager.resetPermission(permission, app.id);
              renderDetail();
            }, { signal: ac.signal });
            actions.appendChild(resetBtn);
          }

          if (status === 'granted') {
            const revokeBtn = createEl('nova-button', { variant: 'danger', textContent: _t('apps.permissions.detail.revoke') });
            revokeBtn.addEventListener('click', () => {
              AppPermissionManager.revokePermission(permission, app.id);
              renderDetail();
            }, { signal: ac.signal });
            actions.appendChild(revokeBtn);
          }

          text.appendChild(actions);
        }

        row.append(text, statusBadge);
        group.appendChild(row);
      });
      scroll.appendChild(group);
    }

    function renderLog() {
      if (!managerAvailable) {
        scroll.replaceChildren(createEl('nova-empty-state', { heading: _t('apps.permissions.log.managerUnavailable') }));
        return;
      }

      // The toolbar holds the filter, so it survives re-renders too; only
      // the buttons after the field are rebuilt.
      let toolbar = scroll.querySelector('.perm-log-toolbar');
      if (!toolbar) {
        toolbar = createEl('nova-hstack', { className: 'perm-log-toolbar', gap: '8' });
        const searchInput = createEl('nova-text-field', {
          className: 'perm-filter',
          placeholder: _t('apps.permissions.log.filterPlaceholder'),
          value: logSearch,
        });
        searchInput.addEventListener('input', () => { logSearch = searchInput.value; renderLog(); }, { signal: ac.signal });
        toolbar.appendChild(searchInput);
        scroll.replaceChildren(toolbar);
      }
      keepOnly(toolbar, toolbar.firstElementChild);
      keepOnly(scroll, toolbar);

      const clearBtn = createEl('nova-button', {
        textContent: _t('apps.permissions.log.clearView'),
        title: _t('apps.permissions.log.clearViewTitle'),
      });
      clearBtn.addEventListener('click', () => {
        logCutoff = Date.now();
        saveLogCutoff();
        render();
      }, { signal: ac.signal });
      toolbar.appendChild(clearBtn);

      if (logCutoff) {
        const resetBtn = createEl('nova-button', {
          textContent: _t('apps.permissions.log.showAll'),
          title: _t('apps.permissions.log.showAllTitle'),
        });
        resetBtn.addEventListener('click', () => {
          logCutoff = 0;
          saveLogCutoff();
          render();
        }, { signal: ac.signal });
        toolbar.appendChild(resetBtn);
      }

      // getConsentLog() appends chronologically (oldest pushed last in
      // time), so reverse a copy for a newest-first display without
      // mutating the manager's internal array.
      let entries = AppPermissionManager.getConsentLog().slice().reverse();
      // The manager stamps entries with ISO strings; the cutoff is epoch
      // milliseconds, so compare both in milliseconds.
      if (logCutoff) {
        entries = entries.filter(e => {
          const time = typeof e.timestamp === 'number' ? e.timestamp : Date.parse(e.timestamp);
          return time >= logCutoff;
        });
      }

      const q = logSearch.trim().toLowerCase();
      if (q) entries = entries.filter(e => (e.appId || '').toLowerCase().includes(q) || (e.permission || '').toLowerCase().includes(q));

      if (!entries.length) {
        scroll.appendChild(createEl('nova-empty-state', { heading: q ? _t('apps.permissions.log.noEntriesMatch', { query: logSearch }) : _t('apps.permissions.log.noEvents') }));
        return;
      }
      const group = createEl('nova-group', { className: 'perm-log', role: 'list' });
      entries.forEach(e => {
        const row = createEl('nova-row', { className: 'perm-log-entry', role: 'listitem' });
        const text = createEl('div', { className: 'perm-log-text' });
        text.appendChild(createEl('div', { className: `perm-log-line ${e.granted ? 'perm-log-grant' : 'perm-log-deny'}`, textContent: `${e.granted ? 'GRANT' : 'DENY'} · ${e.permission} → ${e.appId}` }));
        text.appendChild(createEl('div', { className: 'nova-caption', textContent: e.timestamp ? new Date(e.timestamp).toLocaleString() : '' }));
        if (e.reason) text.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.permissions.log.reason', { reason: e.reason }) }));
        row.appendChild(text);
        group.appendChild(row);
      });
      scroll.appendChild(group);
    }

    function render() {
      if (view === 'detail') renderDetail();
      else if (view === 'log') renderLog();
      else renderList();
    }

    // The 5s poll exists so externally-changed permission state (granted
    // elsewhere while this window is open) shows up without manual
    // refresh — but blindly calling render() while a search box has
    // focus rebuilds the input via innerHTML and drops both the value
    // binding and cursor position mid-keystroke. document.activeElement
    // check is cheap and avoids that without needing a debounce.
    function pollRender() {
      if (scroll.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
      render();
    }

    const timeoutId = setTimeout(render, 100);
    const intervalId = setInterval(pollRender, 5000);
    state.cleanups.push(() => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
    });

    // Live re-localisation — the 5s poll keeps permission state fresh but
    // never fires on a language switch; this hook re-renders immediately so
    // catalogue labels, risk names and chrome follow the OS language in
    // real time. Same focus guard as pollRender so a keystroke in flight
    // is never destroyed; the next poll picks the change up after blur.
    const localeHandler = () => { pollRender(); };
    OS.events?.on?.('languageChanged', localeHandler);
    state.cleanups.push(() => OS.events?.off?.('languageChanged', localeHandler));
  }
});