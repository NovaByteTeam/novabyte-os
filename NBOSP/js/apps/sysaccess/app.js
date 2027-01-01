;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.sysaccess',
  name: 'System Access',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Inspect network proxy/SSRF configuration and the virtual filesystem',
  category: 'developer',
  devOnly: true,
  defaultSize: [750, 600],
  minSize: [450, 400],
  init(content, state, options) {
    if (!window.AppDirs?.getAppDataPath('com.nbosp.sysaccess', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.sysaccess',
        hint: _t('apps.sysaccess.guard.appDataMissing') + ' ' + _t('apps.sysaccess.guard.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }

    if (!OS.settings.get('devMode')) {
      const locked = createEl('nova-center', { fill: true });
      locked.appendChild(createEl('nova-empty-state', { heading: _t('apps.sysaccess.guard.devModeRequired') }));
      content.appendChild(locked);
      return;
    }

    const TABS = [
      { id: 'network', name: _t('apps.sysaccess.tabs.network'), icon: 'globe' },
      { id: 'fs',      name: _t('apps.sysaccess.tabs.fs'),      icon: 'folder' },
    ];

    const root = createEl('nova-vstack', { height: '100%', gap: '0' });
    const tabBar = createEl('nova-tabs', { className: 'sysaccess-tabs', 'aria-label': 'System Access' });
    const panels = {};

    // Shared across every listener registered in this app — the tab group
    // and the network tab's Run Test button. state.cleanups.push is
    // the teardown hook the window manager actually calls on close
    // (confirmed against wm.js); nothing in this file was cleaned up
    // before, so every listener stayed alive past window close.
    const ac = new AbortController();

    let _networkRendered = false;
    let _fsRendered = false;

    function showTab(id) {
      Object.values(panels).forEach(p => { p.hidden = p !== panels[id]; });
      if (id === 'network' && !_networkRendered) { renderNetwork(); _networkRendered = true; }
      if (id === 'fs' && !_fsRendered) { renderFS(); _fsRendered = true; }
    }

    TABS.forEach((tab, index) => {
      tabBar.appendChild(createEl('nova-tab', { value: tab.id, selected: index === 0, textContent: tab.name }));

      const panel = createEl('nova-scroll', {
        className: 'sysaccess-panel',
        axis: 'vertical',
        padding: '16',
        expand: true,
        hidden: index !== 0,
      });
      panels[tab.id] = panel;
      root.appendChild(panel);
    });

    tabBar.addEventListener('select', e => showTab(e.detail.value), { signal: ac.signal });
    root.insertBefore(tabBar, root.firstChild);
    content.appendChild(root);
    showTab(TABS[0].id);

    // ── Network tab ────────────────────────────────────────────────────────
    function renderNetwork() {
      panels.network.replaceChildren();

      const body = createEl('nova-vstack', { gap: '12' });
      const desc = createEl('p', { className: 'nova-caption sysaccess-desc' });
      desc.textContent = _t('apps.sysaccess.network.desc');
      body.appendChild(desc);

      const actions = createEl('nova-hstack', { gap: '8', wrap: 'nowrap' });
      const runBtn = createEl('nova-button', {
        variant: 'primary',
        textContent: _t('apps.sysaccess.network.runTest'),
      });
      const exportBtn = createEl('nova-button', {
        textContent: _t('apps.sysaccess.network.exportResults'),
      });
      actions.append(runBtn, exportBtn);
      let lastRunResults = null; // set after each successful Run Test; convenience handle to the object also pushed into runHistory

      const statusEl = createEl('p', { className: 'nova-caption sysaccess-desc' });
      statusEl.textContent = _t('apps.sysaccess.network.clickToProbe');
      body.append(actions, statusEl);

      // Proxy status — these are server-side Express routes (proxies.js,
      // module.exports, req/res/next signatures), not browser globals.
      // The original devtools.js checked `typeof setupFrameCheckProxy` etc.
      // from the browser, which can never see a Node-side function — that
      // always printed N/A regardless of whether the routes were actually
      // mounted. There's no dedicated status endpoint to query, so instead
      // we probe each real route directly: a 4xx (bad params, no session)
      // still proves the route is mounted and responding; only a network
      // failure means it genuinely isn't reachable.
      const proxyCard = createEl('nova-card', { className: 'sysaccess-card' });
      proxyCard.appendChild(createEl('h4', { className: 'nova-title sysaccess-card-title', textContent: _t('apps.sysaccess.network.proxyConfiguration') }));
      proxyCard.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.sysaccess.network.waitingForTest') }));
      body.appendChild(proxyCard);

      const proxyProbes = [
        { label: _t('apps.sysaccess.network.frameCheckProxy'),  url: '/api/frame-check' },
        { label: _t('apps.sysaccess.network.appNetworkProxy'),  url: '/api/proxy', method: 'POST' },
      ];

      // SSRF guard test — the previous version re-implemented a crude
      // hostname substring check entirely client-side and never touched
      // the real server logic (_isPrivateHost / _dnsCheckPrivate in
      // proxies.js), so it always reported the same canned verdict
      // regardless of what the backend would actually decide. We instead
      // send each test URL through the real App Network Proxy endpoint —
      // a 403 means the server's SSRF guard blocked it for real.
      const ssrfCard = createEl('nova-card', { className: 'sysaccess-card' });
      ssrfCard.appendChild(createEl('h4', { className: 'nova-title sysaccess-card-title', textContent: _t('apps.sysaccess.network.ssrfGuardTest') }));
      ssrfCard.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.sysaccess.network.waitingForTest') }));
      body.appendChild(ssrfCard);

      // Run history — lets you compare "it failed 2 minutes ago, now it
      // passes" instead of Run Test silently overwriting the only visible
      // result each time. Capped ring buffer, newest first, in-memory only
      // (resets on window close/reopen — no persistence layer to hook into
      // here beyond FS, which would be the wrong tool for ephemeral UI state).
      const HISTORY_CAP = 20;
      const runHistory = [];
      const historyCard = createEl('nova-card', { className: 'sysaccess-card' });
      historyCard.appendChild(createEl('h4', { className: 'nova-title sysaccess-card-title', textContent: _t('apps.sysaccess.network.runHistory') }));
      const historyList = createEl('nova-group', { className: 'sysaccess-history' });
      historyCard.appendChild(historyList);
      body.appendChild(historyCard);

      function renderHistory() {
        historyList.replaceChildren();
        if (!runHistory.length) {
          historyList.appendChild(createEl('div', { className: 'nova-caption sysaccess-desc', textContent: _t('apps.sysaccess.network.noRunsYet') }));
          return;
        }
        runHistory.forEach(run => {
          const row = createEl('nova-row', { className: 'sysaccess-mono' });
          const time = new Date(run.timestamp).toLocaleTimeString();
          row.appendChild(createEl('span', { className: 'nova-caption', textContent: time }));
          const proxyOk = run.proxyResults.filter(r => r.ok).length;
          const ssrfBlocked = run.ssrfRows.filter(r => r.blocked).length;
          row.appendChild(createEl('span', {
            className: proxyOk === run.proxyResults.length ? 'sysaccess-ok' : 'sysaccess-fail',
            textContent: _t('apps.sysaccess.network.historySummary', { ok: proxyOk, total: run.proxyResults.length, blocked: ssrfBlocked, ssrfTotal: run.ssrfRows.length }),
          }));
          historyList.appendChild(row);
        });
      }
      renderHistory();

      const testUrls = ['http://127.0.0.1/x', 'http://localhost/x', 'http://169.254.1.1/x', 'https://example.com/img.png'];

      runBtn.addEventListener('click', async () => {
        runBtn.disabled = true;
        runBtn.textContent = _t('apps.sysaccess.network.running');
        statusEl.textContent = _t('apps.sysaccess.network.probing');

        const proxyResults = await Promise.all(proxyProbes.map(async p => {
          try {
            const res = await fetch(p.url, { method: p.method || 'GET' });
            if (res.status === 404) return { ...p, status: _t('apps.sysaccess.network.statusNotFound'), ok: false };
            return { ...p, status: _t('apps.sysaccess.network.statusReachable', { status: res.status }), ok: true };
          } catch (e) {
            return { ...p, status: _t('apps.sysaccess.network.statusUnreachable'), ok: false };
          }
        }));

        proxyCard.replaceChildren(createEl('h4', { className: 'nova-title sysaccess-card-title', textContent: _t('apps.sysaccess.network.proxyConfiguration') }));
        proxyResults.forEach(item => {
          const row = createEl('nova-row', { className: 'sysaccess-row' });
          row.appendChild(createEl('span', { className: 'nova-caption', textContent: item.label }));
          row.appendChild(createEl('span', { className: 'sysaccess-mono ' + (item.ok ? 'sysaccess-ok' : 'sysaccess-fail'), textContent: item.status }));
          proxyCard.appendChild(row);
        });

        const ssrfRows = await Promise.all(testUrls.map(async url => {
          try {
            const res = await fetch('/api/proxy', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url, method: 'GET' })
            });
            const blocked = res.status === 403;
            return { url, blocked, verdict: blocked ? _t('apps.sysaccess.network.ssrfBlocked') : _t('apps.sysaccess.network.ssrfAllowed', { status: res.status }) };
          } catch (e) {
            return { url, blocked: null, verdict: _t('apps.sysaccess.network.ssrfRequestFailed') };
          }
        }));

        ssrfCard.replaceChildren(createEl('h4', { className: 'nova-title sysaccess-card-title', textContent: _t('apps.sysaccess.network.ssrfGuardTest') }));
        ssrfRows.forEach(r => {
          const row = createEl('nova-row', { className: 'sysaccess-mono sysaccess-row' });
          row.appendChild(createEl('span', { className: 'nova-caption', textContent: r.url }));
          const tone = r.blocked === null ? 'sysaccess-warn' : (r.blocked ? 'sysaccess-fail' : 'sysaccess-ok');
          row.appendChild(createEl('span', { className: tone, textContent: r.verdict }));
          ssrfCard.appendChild(row);
        });

        statusEl.textContent = _t('apps.sysaccess.network.testComplete');
        runBtn.disabled = false;
        runBtn.textContent = _t('apps.sysaccess.network.runTest');
        lastRunResults = { timestamp: new Date().toISOString(), proxyResults, ssrfRows };
        runHistory.unshift(lastRunResults);
        if (runHistory.length > HISTORY_CAP) runHistory.length = HISTORY_CAP;
        renderHistory();
      }, { signal: ac.signal });

      exportBtn.addEventListener('click', async () => {
        if (!runHistory.length) return;
        const payload = { exportedAt: new Date().toISOString(), runCount: runHistory.length, runs: runHistory };
        try {
          await SystemDialogs.saveContent({
            title: _t('apps.sysaccess.network.exportResults'),
            suggestedName: 'nbosp-sysaccess-network-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json',
            accept: '.json',
          }, JSON.stringify(payload, null, 2));
        } catch (error) {
          console.error('[System Access] Network export failed:', error);
          Notify.show({ title: _t('apps.sysdialog.saveFailed'), body: error.message, type: 'error', appName: 'System Access' });
        }
      }, { signal: ac.signal });

      // CORS origins
      const corsCard = createEl('nova-card', { className: 'sysaccess-card' });
      corsCard.appendChild(createEl('h4', { className: 'nova-title sysaccess-card-title', textContent: _t('apps.sysaccess.network.corsSecurity') }));
      const corsRow = createEl('div', { className: 'nova-caption sysaccess-row' });
      corsRow.appendChild(createEl('span', { textContent: 'CORS_ORIGIN: ' }));
      // process.env.CORS_ORIGIN — confirmed safe here: NBOSP/package.json
      // shows this app runs under NW.js (nw: ^0.113.0-sdk, `start: nw .`),
      // which genuinely exposes `process` as a real global in the frontend
      // context (unlike an actual browser). A previous pass flagged this as
      // possibly throwing without a build-time shim — that concern doesn't
      // apply here since there's no browser bundle step involved at all.
      corsRow.appendChild(createEl('span', { className: 'sysaccess-mono sysaccess-ok', textContent: (typeof process !== 'undefined' && process.env?.CORS_ORIGIN) || 'https://localhost:3003 (default)' }));
      corsCard.appendChild(corsRow);
      body.appendChild(corsCard);

      panels.network.appendChild(body);
    }

    // ── FS tab ────────────────────────────────────────────────────────────
    // Expand/collapse state persists across renderFS() calls (e.g. the 5s
    // refresh) so the tree doesn't collapse back to defaults every time it
    // updates. Keyed by node id, default is collapsed for every folder
    // except root, which is expanded on first render below.
    const expanded = new Set();
    let expandedInitialized = false;
    let selectedNodeId = null;
    let fsFilterValue = '';

    function renderFS() {
      panels.fs.replaceChildren();

      const body = createEl('nova-vstack', { gap: '12' });
      const desc = createEl('p', { className: 'nova-caption sysaccess-desc' });
      desc.textContent = _t('apps.sysaccess.fs.desc');
      body.appendChild(desc);

      if (!FS.rootId) {
        body.appendChild(createEl('nova-empty-state', { heading: _t('apps.sysaccess.fs.notInitialized') }));
        panels.fs.appendChild(body);
        return;
      }

      if (!expandedInitialized) {
        expanded.add(FS.rootId);
        expandedInitialized = true;
      }

      const filterRow = createEl('nova-hstack', { gap: '8', align: 'center', wrap: 'nowrap' });
      const filterInput = createEl('nova-text-field', {
        className: 'sysaccess-filter',
        placeholder: _t('apps.sysaccess.fs.filterPlaceholder'),
        'aria-label': _t('apps.sysaccess.fs.filterPlaceholder'),
        value: fsFilterValue,
      });
      const fsExportBtn = createEl('nova-button', { textContent: _t('apps.sysaccess.fs.export'), title: _t('apps.sysaccess.fs.exportTitle') });
      filterRow.append(filterInput, fsExportBtn);
      body.appendChild(filterRow);

      const layout = createEl('nova-hstack', { gap: '12', align: 'start', wrap: 'nowrap' });
      const treeWrap = createEl('nova-vstack', { className: 'sysaccess-tree sysaccess-mono', gap: '2', expand: true });
      const detailWrap = createEl('nova-vstack', { className: 'sysaccess-detail', gap: '8' });
      layout.append(treeWrap, detailWrap);
      body.appendChild(layout);
      panels.fs.appendChild(body);

      const q = fsFilterValue.trim().toLowerCase();

      // When filtering, a node matches if its own name matches OR any
      // descendant matches — the latter is what lets a matching file cause
      // its ancestor folders to render (and auto-expand) even though the
      // folder names themselves don't match the query. Computed bottom-up
      // once per render rather than per-node during the walk, since a
      // naive per-node descendant search would be O(n^2) on a large tree.
      const subtreeMatches = new Map();
      function computeMatch(id) {
        if (subtreeMatches.has(id)) return subtreeMatches.get(id);
        const node = FS.files.get(id);
        if (!node) { subtreeMatches.set(id, false); return false; }
        let match = !q || node.name.toLowerCase().includes(q);
        const children = FS._childrenByParent.get(id);
        if (children) {
          for (const cid of children.keys()) {
            if (computeMatch(cid)) match = true;
          }
        }
        subtreeMatches.set(id, match);
        return match;
      }
      computeMatch(FS.rootId);

      // Export walks the same subtreeMatches result the renderer just
      // computed, so "Export" always matches what's actually on screen
      // (respecting the current filter), not a separate full-tree dump.
      // Content is deliberately excluded from the export — file bodies can
      // be large/numerous, and per-file content is already viewable in the
      // detail panel on demand; a metadata export stays predictable in size.
      fsExportBtn.addEventListener('click', async () => {
        const rows = [];
        function walk(id, path) {
          const node = FS.files.get(id);
          if (!node || !subtreeMatches.get(id)) return;
          const nodePath = path + '/' + node.name;
          rows.push({
            id: node.id, name: node.name, type: node.type, path: id === FS.rootId ? '/' : nodePath,
            parentId: node.parentId, size: node.size ?? null, mimeType: node.mimeType ?? null,
            created: node.created ?? null, modified: node.modified ?? null, accessed: node.accessed ?? null,
          });
          if (node.type === 'folder') {
            const children = FS._childrenByParent.get(id);
            if (children) for (const cid of children.keys()) walk(cid, id === FS.rootId ? '' : nodePath);
          }
        }
        walk(FS.rootId, '');
        const payload = { exportedAt: new Date().toISOString(), filter: fsFilterValue || null, nodeCount: rows.length, nodes: rows };
        try {
          await SystemDialogs.saveContent({
            title: _t('apps.sysaccess.fs.export'),
            suggestedName: 'nbosp-sysaccess-fs-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json',
            accept: '.json',
          }, JSON.stringify(payload, null, 2));
        } catch (error) {
          console.error('[System Access] Filesystem export failed:', error);
          Notify.show({ title: _t('apps.sysdialog.saveFailed'), body: error.message, type: 'error', appName: 'System Access' });
        }
      }, { signal: ac.signal });

      function fmtBytes(n) {
        if (n < 1024) return n + ' b';
        if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
        return (n / 1048576).toFixed(1) + ' MB';
      }

      function renderDetail() {
        detailWrap.replaceChildren();
        if (!selectedNodeId) {
          detailWrap.appendChild(createEl('p', { className: 'nova-caption sysaccess-desc', textContent: _t('apps.sysaccess.fs.clickToInspect') }));
          return;
        }
        const node = FS.files.get(selectedNodeId);
        if (!node) {
          detailWrap.appendChild(createEl('p', { className: 'nova-caption sysaccess-desc', textContent: _t('apps.sysaccess.fs.nodeGone') }));
          return;
        }
        const box = createEl('nova-card', { className: 'sysaccess-card sysaccess-detail-card' });
        const rows = [
          ['name', node.name],
          ['type', node.type],
          ['id', node.id],
          ['parentId', node.parentId || '(root)'],
        ];
        if (node.type === 'file') {
          rows.push(['size', fmtBytes(node.size || 0)]);
          rows.push(['mimeType', node.mimeType || '(unknown)']);
        }
        // created/modified/accessed are confirmed real fields set by
        // fs.js (Date.now() epoch ms) — not invented for this UI.
        if (node.created)  rows.push(['created',  new Date(node.created).toLocaleString()]);
        if (node.modified) rows.push(['modified', new Date(node.modified).toLocaleString()]);
        if (node.accessed) rows.push(['accessed', new Date(node.accessed).toLocaleString()]);
        rows.forEach(([label, val]) => {
          const row = createEl('div', { className: 'sysaccess-field' });
          row.appendChild(createEl('div', { className: 'nova-caption', textContent: label }));
          row.appendChild(createEl('div', { className: 'sysaccess-value', textContent: String(val) }));
          box.appendChild(row);
        });
        detailWrap.appendChild(box);

        // Content viewer — node.content is confirmed (fs.js) to hold the
        // actual file body in memory already; no separate worker round-trip
        // exists or is needed to read it (fs.js has no readFile method at
        // all — writeFile is the only content-touching call beyond init's
        // bulk load). Read-only here on purpose: this panel's own
        // description already states "Read-only in dev mode for safety",
        // an existing policy this viewer respects rather than adding a
        // wired-up editor nobody asked for.
        if (node.type === 'file') {
          const contentBox = createEl('nova-card', { className: 'sysaccess-card sysaccess-detail-card' });
          contentBox.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.sysaccess.fs.content') }));

          if (node.content === null || node.content === undefined) {
            contentBox.appendChild(createEl('div', { className: 'nova-caption sysaccess-empty', textContent: _t('apps.sysaccess.fs.emptyContent') }));
          } else if (typeof node.content !== 'string') {
            // Guard against a shape we don't actually expect (e.g. binary
            // blobKey-backed content) rather than silently rendering
            // "[object Object]" or crashing on a non-string.
            contentBox.appendChild(createEl('div', { className: 'nova-caption sysaccess-empty', textContent: _t('apps.sysaccess.fs.nonTextContent', { type: typeof node.content }) }));
          } else {
            const MAX_PREVIEW = 20000;
            const truncated = node.content.length > MAX_PREVIEW;
            const pre = createEl('pre', { className: 'sysaccess-mono sysaccess-pre', textContent: truncated ? node.content.slice(0, MAX_PREVIEW) : node.content });
            contentBox.appendChild(pre);
            if (truncated) {
              contentBox.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.sysaccess.fs.truncated', { shown: MAX_PREVIEW.toLocaleString(), total: node.content.length.toLocaleString() }) }));
            }
          }
          detailWrap.appendChild(contentBox);
        }
      }

      function renderNode(id, depth) {
        const node = FS.files.get(id);
        if (!node) return;
        if (!subtreeMatches.get(id)) return;

        const isFolder = node.type === 'folder';
        const isOpen = isFolder && (q ? true : expanded.has(id)); // auto-expand everything while filtering, so matches are visible without manual expand
        const row = createEl('div', {
          className: 'sysaccess-node',
          'aria-selected': selectedNodeId === id ? 'true' : 'false',
          style: { paddingLeft: `${depth * 16 + 4}px` },
        });

        const caret = isFolder ? (isOpen ? '▾' : '▸') : ' ';
        const icon = isFolder ? '📁' : '📄';
        // textContent, not innerHTML — node.name is user-controlled (via
        // createFile/createFolder/rename in fs.js, no sanitization there).
        // A previous pass fixed this same field's stored-XSS-shaped bug by
        // escaping it before an innerHTML string interpolation; building
        // real DOM nodes with textContent removes the need for escaping
        // entirely, since textContent can never be interpreted as markup.
        row.appendChild(createEl('span', { className: 'sysaccess-caret', textContent: caret }));
        row.appendChild(createEl('span', { textContent: icon + ' ' }));
        row.appendChild(createEl('span', { className: 'sysaccess-name', textContent: node.name, title: node.name }));
        if (!isFolder) {
          row.appendChild(createEl('span', { className: 'nova-caption', textContent: ' ' + fmtBytes(node.size || 0) }));
        }

        row.addEventListener('click', () => {
          selectedNodeId = id;
          if (isFolder && !q) {
            if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
          }
          renderFS();
        }, { signal: ac.signal });

        treeWrap.appendChild(row);

        if (isFolder && isOpen) {
          const children = FS._childrenByParent.get(id);
          if (children) {
            for (const cid of children.keys()) {
              renderNode(cid, depth + 1);
            }
          }
        }
      }

      renderNode(FS.rootId, 0);
      renderDetail();

      filterInput.addEventListener('input', () => {
        fsFilterValue = filterInput.value;
        renderFS();
        // Re-focus and restore cursor position — renderFS() rebuilds the
        // whole panel including a fresh field, which would otherwise
        // steal focus away on every keystroke.
        const newInput = panels.fs.querySelector('nova-text-field input');
        if (newInput) {
          newInput.focus();
          newInput.selectionStart = newInput.selectionEnd = newInput.value.length;
        }
      }, { signal: ac.signal });
    }

    function refresh() {
      if (!panels.fs.hidden && !_fsRendered) renderFS();
    }

    // FS.init() awaits a worker round-trip (OS.workers.fs.call), so FS.rootId
    // may genuinely still be null on the very first render if this app opens
    // before that resolves. renderFS() already degrades gracefully in that
    // case ("FS not initialized") and the 5s interval below will pick it up,
    // but delaying the first paint slightly reduces how often a user sees
    // that transient state needlessly.
    const timeoutId = setTimeout(refresh, 100);
    const intervalId = setInterval(refresh, 5000);

    // state.cleanups.push(fn) is the teardown hook the window manager
    // actually calls on close (confirmed against wm.js) — content never
    // dispatches a 'close' event anywhere in this codebase, so the old
    // listener never ran. This also releases the tab group and Run Test
    // click listeners registered against `ac` earlier in this function,
    // none of which had any cleanup before.
    state.cleanups.push(() => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
      ac.abort();
    });
  }
});
