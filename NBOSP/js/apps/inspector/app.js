;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.inspector',
  name: 'Inspector',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Inspect registered apps and open windows on NovaByte OS',
  category: 'developer',
  devOnly: true,
  defaultSize: [700, 550],
  minSize: [420, 350],
  init(content, state, options) {
    if (!window.AppDirs?.getAppDataPath('com.nbosp.inspector', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.inspector',
        hint: _t('apps.inspector.appDataMissing') + ' ' + _t('apps.inspector.requiresNovaByteOS'),
      }));
      content.appendChild(warn);
      return;
    }

    if (!OS.settings.get('devMode')) {
      const locked = createEl('nova-center', { fill: true });
      locked.appendChild(createEl('nova-empty-state', { heading: _t('apps.inspector.devModeRequired') }));
      content.appendChild(locked);
      return;
    }

    // AbortController covers the filter input and every per-row
    // focus/close button rebound on each render(). state.cleanups.push is
    // the real teardown hook (confirmed against wm.js, same as every other
    // dev app here) — init()'s return value is discarded.
    const ac = new AbortController();
    state.cleanups.push(() => ac.abort());

    const root = createEl('nova-vstack', { height: '100%', padding: '16', gap: '12' });
    const filterRow = createEl('nova-hstack', { gap: '8', align: 'center', wrap: 'nowrap' });
    const filterInput = createEl('nova-text-field', {
      className: 'inspector-filter',
      placeholder: _t('apps.inspector.filterPlaceholder'),
      'aria-label': _t('apps.inspector.filterPlaceholder'),
    });
    const exportBtn = createEl('nova-button', { textContent: _t('apps.inspector.export'), title: _t('apps.inspector.exportTitle') });
    filterRow.append(filterInput, exportBtn);
    const scroll = createEl('nova-scroll', { axis: 'vertical', expand: true });
    root.append(filterRow, scroll);
    content.appendChild(root);

    const expandedApps = new Set(); // app ids currently showing detail panel
    const expandedWins = new Set(); // window ids currently showing detail panel

    // Everything the list shows, as one string. The poll below uses it to
    // leave the DOM alone (focus, text selection) when nothing changed.
    let lastSnapshot = '';
    function snapshot(apps, wins, q) {
      const plain = (key, value) => (typeof Node !== 'undefined' && value instanceof Node ? undefined : value);
      const encode = (value) => {
        try { return JSON.stringify(value, plain); } catch { return String(value?.id); }
      };
      return [
        q, OS.focusedWindowId, _t('apps.inspector.focus'), [...expandedApps].join(), [...expandedWins].join(),
        encode(apps), ...wins.map(encode),
      ].join('\n');
    }

    // Row titles toggle their detail panel from the keyboard too; the click
    // bubbles to the row header's listener.
    function makeToggle(el, key, expanded) {
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-expanded', String(expanded));
      el.dataset.key = key;
      el.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        el.click();
      }, { signal: ac.signal });
    }

    function render() {
      const apps = Array.isArray(window.APP_REGISTRY) ? window.APP_REGISTRY : [];
      const wins = typeof OS !== 'undefined' && OS.windows ? [...OS.windows.values()] : [];
      const q = filterInput.value.trim().toLowerCase();

      // Look up each window's friendly display name (matching what
      // Registered Apps shows) instead of the raw appId string — 'Clock'
      // vs 'com.nbosp.clock' was the same app shown two different ways.
      const appNameById = new Map(apps.map(a => [a.id, a.name || a.id]));

      const filteredApps = q ? apps.filter(a => (a.id || '').toLowerCase().includes(q) || (a.name || '').toLowerCase().includes(q)) : apps;
      const filteredWins = q ? wins.filter(w => (w.appId || '').toLowerCase().includes(q) || (w.id || '').toLowerCase().includes(q)) : wins;

      const next = snapshot(apps, wins, q);
      if (next === lastSnapshot) return;
      lastSnapshot = next;

      const sections = createEl('nova-vstack', { gap: '24' });

      const appsSection = createEl('nova-vstack', { gap: '8' });
      appsSection.appendChild(createEl('h3', { className: 'nova-title inspector-heading', textContent: _t('apps.inspector.registeredApps', { count: filteredApps.length }) }));
      const appsList = createEl('nova-vstack', { gap: '6' });

      filteredApps.forEach(app => {
        const row = createEl('nova-card', { className: 'inspector-card' });
        const header = createEl('nova-hstack', { className: 'inspector-row-header', gap: '8', justify: 'space-between', wrap: 'nowrap' });
        const titleWrap = createEl('nova-hstack', { gap: '6', wrap: 'nowrap' });
        titleWrap.append(
          createEl('span', { className: 'inspector-chevron', textContent: expandedApps.has(app.id) ? '▾' : '▸' }),
          createEl('strong', { textContent: app.name || app.id }),
        );
        makeToggle(titleWrap, `app:${app.id}`, expandedApps.has(app.id));
        header.appendChild(titleWrap);
        const badges = createEl('nova-hstack', { gap: '6', wrap: 'nowrap' });
        if (app.verified) badges.appendChild(createEl('nova-badge', { textContent: _t('apps.inspector.verifiedBadge') }));
        if (app.permissions?.length) badges.appendChild(createEl('nova-badge', { variant: 'neutral', textContent: _t('apps.inspector.permsCount', { count: app.permissions.length }) }));
        header.appendChild(badges);
        header.addEventListener('click', () => {
          if (expandedApps.has(app.id)) expandedApps.delete(app.id); else expandedApps.add(app.id);
          render();
        }, { signal: ac.signal });
        row.appendChild(header);

        const meta = createEl('div', { className: 'nova-caption inspector-mono' });
        meta.textContent = _t('apps.inspector.appMeta', { id: app.id, version: app.version || '?', launchCount: app.launchCount || 0 });
        row.appendChild(meta);

        if (app.permissions?.length) {
          const permStr = app.permissions.map(p => typeof p === 'string' ? p : p.permission || p).join(', ');
          row.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.inspector.permissionsLine', { permissions: permStr }) }));
        }

        // Close All — uses the same window.WM.closeWindow(id) call the
        // per-window Close button already uses (see Open Windows section
        // below), just looped over every open window matching this app id.
        // `wins` is the full unfiltered window list from the top of
        // render(), not filteredWins, so this counts/closes all of this
        // app's windows regardless of what the filter box currently shows.
        const appWinIds = wins.filter(w => w.appId === app.id).map(w => w.id);
        if (appWinIds.length) {
          const closeAllBtn = createEl('nova-button', {
            variant: 'danger',
            textContent: _t('apps.inspector.closeAll', { count: appWinIds.length }),
          });
          closeAllBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            appWinIds.forEach(id => window.WM?.closeWindow?.(id));
          }, { signal: ac.signal });
          row.appendChild(closeAllBtn);
        }

        // Detail panel — fields that exist on every registerApp() call in
        // this codebase (confirmed against console.js/perf.js/etc: id,
        // name, description, category, devOnly, autoGrant, defaultSize,
        // minSize are all real declared fields) but weren't surfaced here
        // before, only id/name/permissions/verified/launchCount were.
        if (expandedApps.has(app.id)) {
          const detail = createEl('nova-group', { className: 'inspector-detail' });
          const rows = [
            ['description', app.description || _t('apps.inspector.noneValue')],
            ['category', app.category || _t('apps.inspector.noneValue')],
            ['devOnly', String(!!app.devOnly)],
            ['autoGrant', String(!!app.autoGrant)],
            ['defaultSize', app.defaultSize ? app.defaultSize.join(' x ') : _t('apps.inspector.noneValue')],
            ['minSize', app.minSize ? app.minSize.join(' x ') : _t('apps.inspector.noneValue')],
          ];
          rows.forEach(([label, val]) => {
            const r = createEl('nova-row', { className: 'inspector-detail-row' });
            r.append(
              createEl('span', { className: 'nova-caption inspector-detail-label', textContent: label }),
              createEl('span', { className: 'inspector-detail-value', textContent: String(val) }),
            );
            detail.appendChild(r);
          });
          if (app.permissions?.length) {
            const raw = createEl('nova-row', { className: 'inspector-detail-row' });
            const rawText = createEl('nova-vstack', { gap: '4' });
            rawText.append(
              createEl('span', { className: 'nova-caption', textContent: _t('apps.inspector.rawPermissions') }),
              createEl('span', { className: 'nova-caption inspector-mono inspector-raw', textContent: JSON.stringify(app.permissions, null, 2) }),
            );
            raw.appendChild(rawText);
            detail.appendChild(raw);
          }
          row.appendChild(detail);
        }

        appsList.appendChild(row);
      });

      if (!filteredApps.length) {
        appsList.appendChild(createEl('nova-empty-state', { heading: apps.length ? _t('apps.inspector.noAppsMatch') : _t('apps.inspector.noAppsRegistered') }));
      }
      appsSection.appendChild(appsList);
      sections.appendChild(appsSection);

      // Windows section
      const winsSection = createEl('nova-vstack', { gap: '8' });
      winsSection.appendChild(createEl('h3', { className: 'nova-title inspector-heading', textContent: _t('apps.inspector.openWindows', { count: filteredWins.length }) }));
      const winsList = createEl('nova-vstack', { gap: '6' });

      filteredWins.forEach(win => {
        const row = createEl('nova-card', { className: 'inspector-card' });
        const header = createEl('nova-hstack', { className: 'inspector-row-header', gap: '8', justify: 'space-between', wrap: 'nowrap' });
        const titleWrap = createEl('nova-hstack', { className: 'inspector-title', gap: '8', wrap: 'nowrap' });
        titleWrap.append(
          createEl('span', { className: 'inspector-chevron', textContent: expandedWins.has(win.id) ? '▾' : '▸' }),
          createEl('strong', { textContent: appNameById.get(win.appId) || win.appId || _t('apps.inspector.unknownApp') }),
        );
        if (OS.focusedWindowId === win.id) {
          titleWrap.appendChild(createEl('nova-badge', { textContent: _t('apps.inspector.focusedBadge') }));
        }
        makeToggle(titleWrap, `win:${win.id}`, expandedWins.has(win.id));
        header.appendChild(titleWrap);
        // Clicking the row toggles detail, but the Focus/Close buttons
        // below need to not also trigger that — handled via stopPropagation
        // on the button clicks rather than here, since the buttons are
        // nested inside this same header element.
        header.addEventListener('click', () => {
          if (expandedWins.has(win.id)) expandedWins.delete(win.id); else expandedWins.add(win.id);
          render();
        }, { signal: ac.signal });

        // Click-to-act: WM.focusWindow/closeWindow are real public methods
        // on the window-manager singleton (confirmed as window.WM in
        // wm.js — every internal call site uses the same two functions).
        // No app in this codebase called them before; this is genuinely
        // new capability, not a rename of something that existed.
        //
        // id is read from a data attribute via event.currentTarget inside
        // the handler, not captured via closure over `win` — this makes it
        // impossible for the id to go stale regardless of how often/when
        // render() re-runs relative to when the click actually fires.
        const btns = createEl('nova-hstack', { gap: '6', wrap: 'nowrap', fixed: true });
        const focusBtn = createEl('nova-button', { variant: 'primary', textContent: _t('apps.inspector.focus') });
        focusBtn.dataset.windowId = win.id;
        focusBtn.addEventListener('click', (e) => {
          e.stopPropagation(); // don't also toggle the detail panel
          window.WM?.focusWindow?.(e.currentTarget.dataset.windowId);
        }, { signal: ac.signal });
        const closeBtn = createEl('nova-button', { variant: 'danger', textContent: _t('common.close') });
        closeBtn.dataset.windowId = win.id;
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.WM?.closeWindow?.(e.currentTarget.dataset.windowId);
        }, { signal: ac.signal });
        btns.append(focusBtn, closeBtn);
        header.appendChild(btns);
        row.appendChild(header);

        // Confirmed against wm.js: x/y/width/height/minimized/maximized are
        // flat on the state object itself (OS.windows.set(id, state)), not
        // nested under a .state property.
        row.appendChild(createEl('div', { className: 'nova-caption inspector-mono', textContent: `${win.appId} · ${win.id} · ${win.x || 0},${win.y || 0} ${win.width || '?'}x${win.height || '?'}${win.minimized ? ' [min]' : ''}${win.maximized ? ' [max]' : ''}` }));

        // Detail panel — the confirmed-real fields above plus a generic
        // dump of any other own-enumerable keys on the state object. Not
        // hand-listing more fields here since inspector.js/perf.js/
        // sysaccess.js only actually reference appId/id/x/y/width/height/
        // minimized/maximized/content anywhere in this codebase; anything
        // beyond that is real but unconfirmed shape, so it's shown
        // generically rather than guessed at by name. `content` (a DOM
        // node) is excluded since it isn't meaningfully displayable as text.
        if (expandedWins.has(win.id)) {
          const detail = createEl('nova-group', { className: 'inspector-detail' });
          const known = new Set(['appId', 'id', 'x', 'y', 'width', 'height', 'minimized', 'maximized', 'content', 'element', 'cleanups']);
          const otherKeys = Object.keys(win).filter(k => !known.has(k));
          if (otherKeys.length) {
            otherKeys.forEach(k => {
              let val;
              try {
                val = typeof win[k] === 'object' ? JSON.stringify(win[k]) : String(win[k]);
              } catch {
                val = _t('apps.inspector.unserializable');
              }
              const r = createEl('nova-row', { className: 'inspector-detail-row' });
              r.append(
                createEl('span', { className: 'nova-caption inspector-detail-label inspector-mono', textContent: k }),
                createEl('span', { className: 'inspector-detail-value', textContent: val }),
              );
              detail.appendChild(r);
            });
          } else {
            detail.appendChild(createEl('nova-row', { className: 'nova-caption', textContent: _t('apps.inspector.noAdditionalFields') }));
          }
          if (Array.isArray(win.cleanups)) {
            detail.appendChild(createEl('nova-row', { className: 'nova-caption', textContent: _t('apps.inspector.cleanupsRegistered', { count: win.cleanups.length }) }));
          }
          row.appendChild(detail);
        }

        winsList.appendChild(row);
      });

      if (!filteredWins.length) {
        winsList.appendChild(createEl('nova-empty-state', { heading: wins.length ? _t('apps.inspector.noWindowsMatch') : _t('apps.inspector.noWindowsOpen') }));
      }
      winsSection.appendChild(winsList);
      sections.appendChild(winsSection);

      const focusedKey = scroll.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      scroll.replaceChildren(sections);
      if (focusedKey) {
        [...scroll.querySelectorAll('[data-key]')].find(el => el.dataset.key === focusedKey)?.focus({ preventScroll: true });
      }
    }

    filterInput.addEventListener('input', render, { signal: ac.signal });

    // Recomputes the filter fresh at click time rather than depending on
    // filteredApps/filteredWins from the last render() call — those are
    // local to render() and would otherwise require hoisting state out or
    // risking a stale closure if render() ran again (e.g. via a live
    // event) between the last paint and the click actually firing.
    exportBtn.addEventListener('click', async () => {
      const apps = Array.isArray(window.APP_REGISTRY) ? window.APP_REGISTRY : [];
      const wins = typeof OS !== 'undefined' && OS.windows ? [...OS.windows.values()] : [];
      const q = filterInput.value.trim().toLowerCase();
      const filteredApps = q ? apps.filter(a => (a.id || '').toLowerCase().includes(q) || (a.name || '').toLowerCase().includes(q)) : apps;
      const filteredWins = q ? wins.filter(w => (w.appId || '').toLowerCase().includes(q) || (w.id || '').toLowerCase().includes(q)) : wins;

      const payload = {
        exportedAt: new Date().toISOString(),
        filter: filterInput.value.trim() || null,
        apps: filteredApps.map(a => ({
          id: a.id, name: a.name, version: a.version, launchCount: a.launchCount,
          verified: !!a.verified, category: a.category, devOnly: !!a.devOnly, autoGrant: !!a.autoGrant,
          defaultSize: a.defaultSize, minSize: a.minSize, permissions: a.permissions,
        })),
        windows: filteredWins.map(w => ({
          id: w.id, appId: w.appId, x: w.x, y: w.y, width: w.width, height: w.height,
          minimized: !!w.minimized, maximized: !!w.maximized, focused: OS.focusedWindowId === w.id,
        })),
      };
      try {
        await SystemDialogs.saveContent({
          title: _t('apps.inspector.export'),
          suggestedName: 'nbosp-inspector-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json',
          accept: '.json',
        }, JSON.stringify(payload, null, 2));
      } catch (error) {
        console.error('[Inspector] Export failed:', error);
        Notify.show({ title: _t('apps.sysdialog.saveFailed'), body: error.message, type: 'error', appName: 'Inspector' });
      }
    }, { signal: ac.signal });

    // Live updates: OS.events fires 'app:opened' / 'app:closed' / 'app:focused'
    // (confirmed as the complete set of window-lifecycle events emitted
    // anywhere in wm.js — there's no resize/move/minimize event, so those
    // still rely on the polling fallback below rather than being instant).
    //
    // Root cause found live: wm.js's focusWindow() previously re-emitted
    // 'app:focused' on every single pointerdown inside a window's own
    // content, even when that window was already focused — so clicking
    // ANY button inside Inspector re-triggered a full render() (measured:
    // 63 DOM mutations in 3s just from normal interaction), destroying and
    // recreating the very button being clicked before its own click event
    // could fire. Fixed at the source in wm.js (focusWindow now no-ops
    // when already focused and not minimized). This local guard is a
    // second, cheap layer of defense: even if some other future emitter
    // fires 'app:focused' redundantly, Inspector won't re-render unless
    // the focused window id actually changed.
    let lastFocusedId = OS.focusedWindowId;
    const deferredRender = () => queueMicrotask(render);
    const onOpened  = deferredRender;
    const onClosed  = deferredRender;
    const onFocused = () => {
      if (OS.focusedWindowId === lastFocusedId) return;
      lastFocusedId = OS.focusedWindowId;
      deferredRender();
    };
    OS.events.on('app:opened', onOpened);
    OS.events.on('app:closed', onClosed);
    OS.events.on('app:focused', onFocused);

    const timeoutId = setTimeout(render, 100);
    // Reduced from the original 5s: this is now a fallback for state the
    // event system doesn't cover (minimize/maximize/drag/resize), not the
    // primary refresh mechanism, so a shorter interval doesn't cost much.
    const intervalId = setInterval(render, 2000);

    state.cleanups.push(() => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
      OS.events.off('app:opened', onOpened);
      OS.events.off('app:closed', onClosed);
      OS.events.off('app:focused', onFocused);
    });
  }
});
