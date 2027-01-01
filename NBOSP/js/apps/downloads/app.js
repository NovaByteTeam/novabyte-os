;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.downloads', name: 'Downloads', icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  version: '3.0.2',
  description: 'Download Manager',
  defaultSize: [580, 460], minSize: [400, 300],

  init(content, state) {
    // ── NovaByte runtime guard ─────────────────────────────────────────────────
    if (!window.AppDirs?.getAppDataPath('com.nbosp.downloads', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.downloads',
        hint: _t('apps.downloads.appDataMissing') + ' ' + _t('apps.downloads.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }

    if (typeof window.Downloads?.getAll !== 'function') {
      throw new Error('Downloads History system service is unavailable');
    }

    // ── Formatters ─────────────────────────────────────────────────────────────
    // FIX #3: typeof guard so 0-byte files show "0 B" rather than "—".
    const fmtSize = (b) => {
      if (typeof b !== 'number' || b < 0) return '—';
      if (b < 1_024)       return `${b} B`;
      if (b < 1_048_576)   return `${(b / 1_024).toFixed(1)} KB`;
      return `${(b / 1_048_576).toFixed(1)} MB`;
    };

    // FIX #13: create DateTimeFormat instance once per locale/timezone; reused on every call.
    let _dtfCache = null;
    let _dtfCacheKey = null;
    const getFmtDate = () => {
      const locale = (typeof OS !== 'undefined' && OS.settings && typeof OS.settings.get === 'function')
        ? OS.settings.get('region') || navigator.language
        : navigator.language;
      const tz = (typeof OS !== 'undefined' && OS.settings && typeof OS.settings.get === 'function')
        ? OS.settings.get('timezone')
        : undefined;
      const cacheKey = locale + '|' + (tz || '');
      if (_dtfCacheKey === cacheKey && _dtfCache) return _dtfCache;
      try {
        const opts = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' };
        if (tz) opts.timeZone = tz;
        _dtfCache = new Intl.DateTimeFormat(locale, opts);
      } catch {
        _dtfCache = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      }
      _dtfCacheKey = cacheKey;
      return _dtfCache;
    };
    const fmtDate = (ts) => {
      /* v8 ignore start */
      // Defensive: the only caller (buildRow) already guards `item.ts` for
      // truthiness, so a falsy ts can never reach this early return.
      if (!ts) return '';
      /* v8 ignore stop */
      try { return getFmtDate().format(new Date(+ts)); } catch { return ''; }
    };

    // FIX #9 #14: unknown statuses take the 'done' look, so external strings never pick a style.
    const statusVariant = (s) => {
      if (s === 'downloading') return null; // no variant is the accent badge
      return s === 'failed' ? 'danger' : 'neutral';
    };

    const statusLabel = (s) => {
      if (s === 'done') return _t('apps.downloads.statusDone');
      if (s === 'downloading') return _t('apps.downloads.statusDownloading');
      return s === 'failed' ? _t('apps.downloads.statusFailed') : s;
    };

    // ── Root layout ────────────────────────────────────────────────────────────
    const root = createEl('nova-vstack', { height: '100%', gap: '0' });
    content.appendChild(root);

    // ── Toolbar ────────────────────────────────────────────────────────────────
    const toolbar = createEl('nova-toolbar');
    const titleEl = createEl('strong', { textContent: _t('apps.downloads.title') });
    const clearBtn = createEl('nova-button', { textContent: _t('apps.downloads.clearCompleted') });
    toolbar.append(titleEl, createEl('nova-spacer'), clearBtn);
    root.appendChild(toolbar);

    // ── Download list container ────────────────────────────────────────────────
    const list = createEl('nova-scroll', { axis: 'vertical', padding: '12', expand: true });
    root.appendChild(list);

    // ── Row builder ────────────────────────────────────────────────────────────
    function buildRow(item) {
      const row = createEl('nova-row', { role: 'listitem' });
      // FIX #7: cap URL length to prevent tooltip reflow abuse.
      if (item.url) row.title = String(item.url).slice(0, 2048);

      // File icon — svgIcon is OS-controlled; innerHTML is safe here.
      const ico = createEl('span', { className: 'dl-icon', 'aria-hidden': 'true' });
      ico.innerHTML = svgIcon('file', 18);

      // All user-sourced strings go through textContent — never innerHTML.
      const info = createEl('span', { className: 'dl-info' });
      info.append(
        createEl('span', { className: 'dl-name', textContent: item.name ?? _t('apps.downloads.unnamed') }),
        createEl('span', {
          className: 'nova-caption',
          textContent: item.ts ? `${fmtSize(item.size)}  ·  ${fmtDate(item.ts)}` : fmtSize(item.size),
        }),
      );

      const badge = createEl('nova-badge', {
        variant: statusVariant(item.status),
        textContent: statusLabel(item.status ?? 'done'),
      });

      const delBtn = createEl('nova-button', {
        'data-del': String(item.id),
        title: _t('common.remove'),
        'aria-label': _t('apps.downloads.removeAria', { name: String(item.name ?? 'download').slice(0, 200) }),
      });
      delBtn.innerHTML = svgIcon('x', 14); // OS-controlled — safe

      row.append(ico, info, badge, delBtn);
      return row;
    }

    // ── Empty state ────────────────────────────────────────────────────────────
    function buildEmpty() {
      const center = createEl('nova-center', { fill: true });
      center.appendChild(createEl('nova-empty-state', {
        heading: _t('apps.downloads.noDownloads'),
        hint: _t('apps.downloads.emptyHint'),
      }));
      return center;
    }

    // ── Event delegation: delete ───────────────────────────────────────────────
    // FIX #10: single handler on the container instead of one closure per button.
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-del]');
      if (!btn) return;
      window.Downloads.remove(btn.dataset.del);
    });

    // ── Render ─────────────────────────────────────────────────────────────────
    function render() {
      const items = window.Downloads.getAll();
      if (items.length === 0) {
        list.replaceChildren(buildEmpty());
        return;
      }
      const group = createEl('nova-group', { role: 'list', 'aria-label': _t('apps.downloads.title') });
      group.append(...items.map(buildRow));
      list.replaceChildren(group);
    }

    // ── Clear completed ────────────────────────────────────────────────────────
    clearBtn.addEventListener('click', () => {
      window.Downloads.clearCompleted();
    });

    state.cleanups = state.cleanups || [];
    state.cleanups.push(window.Downloads.subscribe(render));

    // ── Live re-localisation ──────────────────────────────────────────────────
    // Rebuild this window's UI when the OS language changes, so an
    // already-open app follows the switch in real time. render() re-derives
    // the list from window.Downloads.getAll() and re-attaches nothing (row
    // deletion is delegated on `list`, registered once above), so in-flight
    // downloads and their rows survive; the toolbar chrome is relabelled by
    // hand because render() never rebuilds it.
    const localeHandler = () => {
      try {
        window.NovaI18n?.applyStaticDom?.(content);
        titleEl.textContent = _t('apps.downloads.title');
        clearBtn.textContent = _t('apps.downloads.clearCompleted');
        render();
      } catch (error) {
        console.warn('[Downloads] Language change re-render failed:', error);
      }
    };
    typeof OS !== 'undefined' && OS.events?.on?.('languageChanged', localeHandler);
    state.cleanups.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));

    render();
  },
});