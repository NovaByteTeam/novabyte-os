;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.search',
  name: 'Search',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'System Search',
  defaultSize: [640, 500],
  minSize: [420, 300],

  init(content, state) {

    // ── Guard: require app data directory ─────────────────────────────────────
    if (!window.AppDirs?.getAppDataPath('com.nbosp.search', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.search',
        hint: _t('apps.search.appDataMissing') + ' ' + _t('apps.search.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }
    if (!window.SearchIndex || typeof window.Downloads?.getAll !== 'function') {
      throw new Error('Search Index or Downloads History system service is unavailable');
    }

    // ════════════════════════════════════════════════════════════════════════
    // FILE INDEX — refreshed on search and filesystem mutation events
    // ════════════════════════════════════════════════════════════════════════

    let fileIndex = SearchIndex.build([], f => f.name || '');
    let fileItems = [];
    let filePathCache = new Map();

    function buildFileIndex() {
      try {
        if (!window.FS?.files) return;
        fileItems = SearchIndex.collectFiles(FS);
        fileIndex = SearchIndex.build(fileItems, f => f.name || '');
        filePathCache = new Map();
        for (const f of fileItems) {
          filePathCache.set(f.id, FS.getPath ? FS.getPath(f.id) : (f.name || ''));
        }
      } catch (err) {
        console.warn('[nbosp-search] File index build failed:', err);
      }
    }

    buildFileIndex();

    let fsChangeTimer = null;
    const onFsChange = () => {
      clearTimeout(fsChangeTimer);
      fsChangeTimer = setTimeout(buildFileIndex, 200);
    };
    for (const eventName of ['fs:created', 'fs:updated', 'fs:moved', 'fs:deleted']) {
      OS.events.on(eventName, onFsChange);
    }
    state.cleanups = state.cleanups || [];
    state.cleanups.push(() => {
      clearTimeout(fsChangeTimer);
      for (const eventName of ['fs:created', 'fs:updated', 'fs:moved', 'fs:deleted']) {
        OS.events.off(eventName, onFsChange);
      }
    });

    function searchFiles(lq) {
      if (!lq) return [];
      return SearchIndex.search(fileIndex, lq, (f, q) =>
        (f.name || '').toLowerCase().includes(q),
      );
    }

    // ════════════════════════════════════════════════════════════════════════
    // LOCAL DATA CACHE — contacts & downloads
    // Parsed once, re-indexed into trigrams, invalidated only on storage events
    // ════════════════════════════════════════════════════════════════════════

    const localCache = {
      contacts:      null,
      downloads:     null,
      contactIndex:  SearchIndex.build([], c => [c.name || '', c.email || '', c.phone || '']),
      downloadIndex: SearchIndex.build([], d => d.name || ''),

      _loadContacts() {
        try { this.contacts = JSON.parse(localStorage.getItem('nova_contacts') || '[]'); }
        catch { this.contacts = []; }
        this.contactIndex = SearchIndex.build(
          this.contacts,
          c => [c.name || '', c.email || '', c.phone || '']
        );
      },

      _loadDownloads() {
        this.downloads = window.Downloads.getAll();
        this.downloadIndex = SearchIndex.build(this.downloads, d => d.name || '');
      },

      searchContacts(lq) {
        if (this.contacts === null) this._loadContacts();
        return SearchIndex.search(this.contactIndex, lq, (c, q) =>
          (c.name  || '').toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q)
        );
      },

      searchDownloads(lq) {
        if (this.downloads === null) this._loadDownloads();
        return SearchIndex.search(this.downloadIndex, lq, (d, q) =>
          (d.name || '').toLowerCase().includes(q)
        );
      },

      invalidateContacts()  { this.contacts  = null; this.contactIndex  = SearchIndex.build([], c => [c.name || '', c.email || '', c.phone || '']); },
      invalidateDownloads() { this.downloads = null; this.downloadIndex = SearchIndex.build([], d => d.name || ''); },
    };

    state.cleanups = state.cleanups || [];
    state.cleanups.push(
      SearchIndex.watchStorage(['nova_contacts'], () => localCache.invalidateContacts()),
      window.Downloads.subscribe(() => localCache.invalidateDownloads())
    );

    // ════════════════════════════════════════════════════════════════════════
    // WEB CACHE — DDG responses, 2-minute TTL
    // ════════════════════════════════════════════════════════════════════════

    const WEB_CACHE_MAX = 50;
    const WEB_CACHE_TTL_MS = 2 * 60 * 1000;
    const webCache = new Map();

    function getCachedWeb(q) {
      const entry = webCache.get(q);
      if (!entry) return null;
      if (Date.now() - entry.ts > WEB_CACHE_TTL_MS) { webCache.delete(q); return null; }
      return entry.hits;
    }

    function setCachedWeb(q, hits) {
      if (webCache.size >= WEB_CACHE_MAX) {
        const oldest = webCache.keys().next().value;
        webCache.delete(oldest);
      }
      webCache.set(q, { hits, ts: Date.now() });
    }

    // ════════════════════════════════════════════════════════════════════════
    // DDG FETCH + PARSE — extracted once, shared by prefetch and doSearch
    // ════════════════════════════════════════════════════════════════════════

    function parseDDGResponse(data) {
      const hits = [];
      if (data.AbstractText) {
        hits.push({
          title: data.Heading || 'Answer',
          href:  data.AbstractURL || 'https://duckduckgo.com',
          desc:  data.AbstractText.slice(0, 120),
        });
      }
      for (const t of (data.RelatedTopics || [])) {
        if (t.Text && t.FirstURL && !t.Name && hits.length < 12) {
          hits.push({
            title: t.Text.split(' - ')[0].slice(0, 80),
            href:  t.FirstURL,
            desc:  t.Text.slice(0, 120),
          });
        }
      }
      return hits;
    }

    function ddgUrl(q) {
      return 'https://api.duckduckgo.com/?' +
        new URLSearchParams({ q, format: 'json', no_html: '1', skip_disambig: '1' });
    }

    // ── /api/proxy relay (server/proxies.js setupAppNetworkProxy) ──────────
    // Direct egress to api.duckduckgo.com is blocked at this deployment's
    // network layer (ERR_CONNECTION_RESET), so the web phase rides the same
    // server-side CORS relay sandboxed apps use for net:external fetches.
    // Contract: POST /api/proxy with JSON { url, method, headers, body,
    // bodyEncoding } → JSON envelope { status, statusText, headers, body,
    // bodyEncoding } (body is a UTF-8 string for textual targets, base64
    // otherwise). The route is session + CSRF protected and rate limited
    // (300/min; the host page's system-fetch.js HMAC signature exempts us).

    function proxyCsrfToken() {
      try {
        // Multi-user: the CSRF token belongs to the active session, which is
        // the one this host fetches with (X-Nova-Session below) — the
        // boot-injected meta tag belongs to the anonymous page session.
        if (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.() &&
            typeof window !== 'undefined' && window.SessionManager?.csrf) {
          const active = window.SessionManager.csrf();
          if (active) return active;
        }
        return document.querySelector('meta[name="csrf-token"]')?.content || '';
      } catch { return ''; }
    }

    function proxyFetch(url, signal) {
      const headers = { 'Content-Type': 'application/json' };
      const csrf = proxyCsrfToken();
      if (csrf) headers['X-CSRF-Token'] = csrf;
      try {
        if (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.() &&
            typeof window !== 'undefined' && window.SessionManager?.token) {
          const token = window.SessionManager.token();
          if (token) headers['X-Nova-Session'] = token;
        }
      } catch { /* bearer is best-effort */ }
      return fetch('/api/proxy', {
        method: 'POST',
        credentials: 'same-origin',
        signal,
        headers,
        body: JSON.stringify({
          url,
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          body: null,
          bodyEncoding: 'utf8',
        }),
      });
    }

    function proxyBodyText(envelope) {
      if (!envelope || typeof envelope.body !== 'string') return null;
      if (envelope.bodyEncoding === 'base64') {
        try {
          const bytes = Uint8Array.from(atob(envelope.body), ch => ch.charCodeAt(0));
          return new TextDecoder().decode(bytes);
        } catch { return null; }
      }
      return envelope.body;
    }

    async function fetchDDG(q, signal) {
      const res = await proxyFetch(ddgUrl(q), signal);
      if (!res.ok) throw new Error(`DDG proxy ${res.status}`);
      const envelope = await res.json();
      if (!envelope || typeof envelope.status !== 'number') {
        throw new Error('DDG proxy returned a malformed envelope');
      }
      if (envelope.status < 200 || envelope.status >= 300) {
        throw new Error(`DDG ${envelope.status}`);
      }
      const text = proxyBodyText(envelope);
      if (text === null) throw new Error('DDG proxy returned an unreadable body');
      return parseDDGResponse(JSON.parse(text));
    }

    const root = createEl('nova-vstack', { height: '100%', gap: '0' });
    const bar = createEl('nova-vstack', { role: 'search', padding: '12' });
    const inp = createEl('nova-text-field', {
      type: 'search',
      placeholder: _t('apps.search.placeholder'),
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const results = createEl('nova-scroll', {
      id: 'nbosp-search-results',
      role: 'region',
      'aria-label': _t('apps.search.resultsAria'),
      'aria-live': 'polite',
      axis: 'vertical',
      padding: '8',
      expand: true,
    });
    bar.appendChild(inp);
    root.append(bar, results);
    content.appendChild(root);

    // nova-text-field has no API for naming its inner input or translating the
    // clear button, so reach into its children rather than change the shared kit.
    function labelSearchField() {
      inp.querySelector('input')?.setAttribute('aria-label', _t('apps.search.searchLabel'));
      inp.querySelector('.nova-search-clear')?.setAttribute('aria-label', _t('apps.search.clearSearchAria'));
    }
    labelSearchField();

    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        results.querySelector('nova-list-item')?.focus();
      }
    });

    function iconForMime(mime) {
      if (!mime) return 'file';
      if (mime.startsWith('image/')) return 'image';
      if (mime.startsWith('audio/')) return 'music';
      if (mime.startsWith('video/')) return 'video';
      return 'file';
    }

    function fileMime(f) {
      const extension = (f.name || '').split('.').pop().toLowerCase();
      if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'].includes(extension)) return 'image/*';
      if (['mp3', 'mp4', 'm4a', 'ogg', 'wav', 'flac', 'aac', 'opus', 'weba', 'webm'].includes(extension)) return 'audio/*';
      return f.mimeType || '';
    }

    function buildRow(icon, primary, secondary, onActivate) {
      const row = createEl('nova-list-item');
      // Not the list's `select` event: it stays silent on an already-selected row.
      row.addEventListener('click', onActivate);

      const ico = createEl('span', { className: 'search-row-icon', 'aria-hidden': 'true' });
      ico.innerHTML = svgIcon(icon, 16);

      const text = createEl('span', { className: 'search-row-text' });
      text.append(
        createEl('span', { textContent: primary }),
        createEl('span', { className: 'nova-caption', textContent: secondary }),
      );

      row.append(ico, text);
      return row;
    }

    function buildSection(title, items, renderFn) {
      if (!items.length) return null;
      const section = createEl('div', { role: 'group', 'aria-label': title });
      section.appendChild(createEl('div', {
        className: 'search-section-title nova-caption',
        textContent: title,
        'aria-hidden': 'true',
      }));
      for (const item of items.slice(0, 12)) section.appendChild(renderFn(item));
      return section;
    }

    function showHint() {
      results.textContent = '';
      const center = createEl('nova-center', { fill: true });
      center.appendChild(createEl('nova-empty-state', { heading: _t('apps.search.typeToSearch') }));
      results.appendChild(center);
    }

    function showEmpty(q) {
      results.appendChild(createEl('nova-empty-state', { heading: _t('apps.search.noResults', { query: q }) }));
    }

    // ════════════════════════════════════════════════════════════════════════
    // CORE SEARCH
    // ════════════════════════════════════════════════════════════════════════

    let fetchController = null;

    async function doSearch(rawQuery) {
      fetchController?.abort();
      fetchController = new AbortController();
      const { signal } = fetchController;

      const q  = rawQuery;
      const lq = q.trim().toLowerCase();

      results.textContent = '';

      if (!q.trim()) { showHint(); return; }

      // ── Local results — trigram index lookups (effectively O(1)) ────────────
      // One list for every section, so arrow keys move across them.
      const list = createEl('nova-list', { 'aria-label': _t('apps.search.resultsAria') });
      results.appendChild(list);

      buildFileIndex();
      const fileHits = searchFiles(lq);
      const filesSec = buildSection(_t('apps.search.filesSection'), fileHits.slice(0, 12), (f) => {
        const path = filePathCache.get(f.id) || (f.name || '');
        const mime = fileMime(f);
        return buildRow(iconForMime(mime), f.name || _t('apps.search.unnamed'), path, () => {
          if (mime.startsWith('image/')) WM.createWindow('com.nbosp.gallery', { fileId: f.id });
          else if (mime.startsWith('audio/')) WM.createWindow('com.nbosp.music', { fileId: f.id });
          else if (typeof process !== 'undefined' && process.platform === 'linux'
              && FS.backend === 'linux-native') {
            WM.createWindow('com.nbosp.textedit', { path });
          } else {
            WM.createWindow('com.nbosp.textedit', { fileId: f.id });
          }
        });
      });
      if (filesSec) list.appendChild(filesSec);

      const contactHits = localCache.searchContacts(lq);
      const contactsSec = buildSection(_t('apps.search.contactsSection'), contactHits, (c) =>
        buildRow('users', c.name || _t('apps.search.noName'), c.email || c.phone || '', () =>
          WM.createWindow('com.nbosp.contacts', { contactId: c.id })
        )
      );
      if (contactsSec) list.appendChild(contactsSec);

      const dlHits = localCache.searchDownloads(lq);
      const dlSec = buildSection(_t('apps.search.downloadsSection'), dlHits, (d) =>
        buildRow('download', d.name || _t('apps.search.unnamed'), d.url || '', () =>
          WM.createWindow('com.nbosp.downloads', { itemId: d.id })
        )
      );
      if (dlSec) list.appendChild(dlSec);

      const hasAnyLocal = list.childElementCount > 0;

      // ── Web results — cache-first, then fetch ────────────────────────────────
      let webHits = getCachedWeb(q);

      if (webHits === null) {
        const loadingEl = createEl('nova-hstack', { gap: '8', align: 'center', padding: '8' });
        loadingEl.append(
          createEl('nova-spinner'),
          createEl('span', { className: 'nova-caption', textContent: _t('apps.search.fetchingWeb') }),
        );
        results.appendChild(loadingEl);

        webHits = [];
        try {
          webHits = await fetchDDG(q, signal);
          setCachedWeb(q, webHits);
        } catch (err) {
          if (err.name !== 'AbortError') console.warn('[nbosp-search] Web fetch failed:', err);
        }

        if (signal.aborted) return;
        loadingEl.remove();
      }

      if (webHits.length) {
        const webSec = buildSection(_t('apps.search.webSection'), webHits, (r) =>
          buildRow('globe', r.title, r.desc || r.href, () =>
            WM.createWindow('com.nbosp.browser', { url: r.href })
          )
        );
        if (webSec) list.appendChild(webSec);
      } else {
        const fallback = buildRow(
          'globe',
          _t('apps.search.searchWebFor', { query: q }),
          _t('apps.search.openInBrowser'),
          () => WM.createWindow('com.nbosp.browser', {
            url: 'https://search.brave.com/search?' + new URLSearchParams({ q }),
          })
        );
        list.appendChild(fallback);
      }

      if (!hasAnyLocal && !webHits.length) showEmpty(q);
    }

    // ════════════════════════════════════════════════════════════════════════
    // INPUT HANDLING — debounce 80ms + independent prefetch
    // ════════════════════════════════════════════════════════════════════════

    let debounceId     = null;
    let lastPrefetchQ  = null;

    inp.addEventListener('input', () => {
      const val = inp.value;
      clearTimeout(debounceId);

      if (val.trim().length >= 3 && val !== lastPrefetchQ && !getCachedWeb(val)) {
        lastPrefetchQ = val;
        fetchDDG(val)
          .then(hits => { if (!getCachedWeb(val)) setCachedWeb(val, hits); })
          .catch(() => {});
      }

      debounceId = setTimeout(() => doSearch(val), 80);
    });

    // ════════════════════════════════════════════════════════════════════════
    // LIVE RE-LOCALISATION
    // doSearch(inp.value) re-derives the whole results surface (sections,
    // empty state, web fallback) from the current query. The
    // query text lives in inp.value and is passed straight back in, so
    // nothing the user typed is lost — only the labels change language.
    // ════════════════════════════════════════════════════════════════════════
    const localeHandler = () => {
      try {
        window.NovaI18n?.applyStaticDom?.(content);
        inp.setAttribute('placeholder', _t('apps.search.placeholder'));
        labelSearchField();
        results.setAttribute('aria-label', _t('apps.search.resultsAria'));
        doSearch(inp.value);
      } catch (error) {
        console.warn('[Search] Language change re-render failed:', error);
      }
    };
    typeof OS !== 'undefined' && OS.events?.on?.('languageChanged', localeHandler);
    state.cleanups.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));

    doSearch('');
    inp.focus();
  },
});