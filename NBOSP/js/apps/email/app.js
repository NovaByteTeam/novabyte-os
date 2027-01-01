(function () {
'use strict';
(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.email',
  name: 'Email',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  version: '3.0.2',
  description: 'IMAP · POP3 · Exchange',
  defaultSize: [860, 580],
  minSize: [600, 420],

  init(content, state, options) {
    // NovaByte runtime guard — refuse to launch without AppDirs.
    if (!window.AppDirs?.getAppDataPath('com.nbosp.email', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.email',
        hint: _t('apps.email.guard.appDataMissing') + ' ' + _t('apps.email.guard.requiresOs'),
      }));
      content.appendChild(warn);
      return;
    }

    // Constants
    const SK = 'nbosp_email_accts_v2';
    const SK_DRAFT = 'nbosp_email_drafts_v1';
    const COLORS = Object.freeze([
      '#6366f1', '#ec4899', '#14b8a6', '#f59e0b',
      '#8b5cf6', '#10b981', '#ef4444', '#3b82f6',
    ]);
    const FICONS = Object.freeze({
      inbox: 'mail', sent: 'corner-up-right', drafts: 'edit-pencil', trash: 'trash',
      spam: 'alert-triangle', junk: 'alert-triangle', archive: 'archive', starred: 'star',
      all: 'download',
    });
    const PAGE_SIZE = 20;
    const COMBINED_LIMIT = 60;
    const SEARCH_DEBOUNCE_MS = 420;
    const ROW_ANIM_MS = 200;
    const ONE_WEEK_MS = 7 * 86_400_000;
    // Fallback folder list (used until the server returns the real tree).
    // Keys, not baked names: buildSidebar translates at render time, so a
    // live language switch re-labels the fallback folders too.
    const DEFAULT_FOLDERS = Object.freeze([
      { path: 'INBOX', key: 'apps.email.folders.inbox' },
      { path: 'SENT', key: 'apps.email.folders.sent' },
      { path: 'DRAFTS', key: 'apps.email.folders.drafts' },
      { path: 'TRASH', key: 'apps.email.folders.trash' },
      { path: 'SPAM', key: 'apps.email.folders.spam' },
    ]);
    const PROTO_DEFAULTS = Object.freeze({ imap: '993', pop3: '995', exchange: '443' });

    // Hoisted utilities — defined once, referenced throughout. Defining them
    // here (rather than inline at call sites) avoids recreating function
    // objects on every render or interval tick.

    // Minimal HTML-entity decoder used only for Notification bodies (plain
    // text). Not a full entity decoder; covers the few entities mail servers
    // commonly inject into Subject headers.
    function decodeEntities(str) {
      if (!str) return str;
      return str
        .replace(/&#x27;/gi, "'").replace(/&#39;/gi, "'")
        .replace(/&quot;/gi, '"').replace(/&#x22;/gi, '"')
        .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&');
    }

    function parseMailto(url) {
      try {
        const u = new URL(url);
        if (u.protocol !== 'mailto:') return {};
        const params = u.searchParams;
        return {
          to: decodeURIComponent(u.pathname),
          subject: params.get('subject') || '',
          body: params.get('body') || '',
          cc: params.get('cc') || '',
          bcc: params.get('bcc') || '',
        };
      } catch {
        return {};
      }
    }

    // Math.imul performs correct 32-bit integer multiplication; plain
    // `h * 31` would lose precision on large floats before the bitwise mask,
    // biasing the colour distribution.
    function avatarColor(s) {
      let h = 0;
      for (let i = 0; i < (s || '').length; i++) {
        h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
      }
      return COLORS[Math.abs(h) % COLORS.length];
    }

    function fmtDate(iso) {
      if (!iso) return '';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '';
      const now = new Date();
      if (d.toDateString() === now.toDateString()) {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
      if (now - d < ONE_WEEK_MS) {
        return d.toLocaleDateString([], { weekday: 'short' });
      }
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }

    function fmtSize(bytes) {
      if (!bytes || bytes <= 0) return '';
      if (bytes < 1024) return bytes + 'B';
      if (bytes < 1_048_576) return Math.round(bytes / 1024) + 'KB';
      return (bytes / 1_048_576).toFixed(1) + 'MB';
    }

    function uidKey(acctId, folder) {
      return acctId + '|' + folder;
    }

    // svgIcon returns markup, not an element: wrap it so kit buttons, list
    // rows and chips can hold an icon next to their text.
    function iconEl(name) {
      return createEl('span', { className: 'em-icon', innerHTML: svgIcon(name, 14), 'aria-hidden': 'true' });
    }

    // A kit button is icon markup plus a label; textContent alone cannot
    // carry both.
    function iconButton(name, text, variant) {
      const button = createEl('nova-button', variant ? { variant } : {});
      button.append(iconEl(name), document.createTextNode(' ' + text));
      return button;
    }

    function notify(body, type = 'info', title = 'Email') {
      Notify.show({ title, body, type, appName: 'Email' });
    }

    function logError(context, err) {
      // AbortError is expected when a stale load is cancelled — never surface
      // it to the user or treat it as a real failure.
      if (err?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Email] ' + context + ':', msg);
    }

    // Build a labelled input row used by the setup wizard. Hoisted out of
    // buildSetup so it isn't recreated on every open.
    function makeFieldRow(label, type, placeholder, value) {
      const wrapper = createEl('nova-field', { label });
      const inp = createEl('nova-text-field', { type });
      if (placeholder) inp.setAttribute('placeholder', placeholder);
      inp.value = value || '';
      wrapper.appendChild(inp);
      return { wrapper, inp };
    }

    // Build a compose field row (To / Cc / Bcc / Subject).
    function makeComposeField(label, type, placeholder) {
      const row = createEl('nova-hstack', { className: 'em-cfield', wrap: 'nowrap' });
      row.appendChild(createEl('span', { className: 'em-cfield-lbl', textContent: label }));
      const inp = createEl('nova-text-field', { className: 'em-cinput', type });
      inp.setAttribute('placeholder', placeholder);
      // The kit field keeps its <input> inside and does not forward a name
      // to it; label the inner control once the row is in the document.
      inp.setAttribute('aria-label', label);
      queueMicrotask(() => inp.querySelector('input')?.setAttribute('aria-label', label));
      row.appendChild(inp);
      return { row, inp };
    }

    function makeRecipientField(label, placeholder) {
      const row = createEl('nova-hstack', { className: 'em-cfield', wrap: 'nowrap' });
      row.appendChild(createEl('span', { className: 'em-cfield-lbl', textContent: label }));
      const tags = createEl('nova-tag-input', { className: 'em-cinput', placeholder, 'aria-label': label });
      row.appendChild(tags);
      const pending = () => tags.querySelector('.nova-tag-field');
      return {
        row,
        inp: {
          // Includes an address still being typed, which is not a chip yet.
          get value() {
            return [...(tags.values ?? []), pending()?.value.trim()].filter(Boolean).join(', ');
          },
          set value(text) { tags.values = String(text).split(/[,;]/); },
          focus() { pending()?.focus(); },
        },
      };
    }

    // State
    let accounts = [];
    let activeAcctId = 'all';
    let activeFolder = 'INBOX';
    let messages = [];
    let page = 1;
    let pages = 1;
    let activeMsgKey = null;
    // Reader re-render context for live re-localisation: the last render
    // mode plus the fetched message, so a language switch re-renders the
    // open message in place without refetching it from the server.
    let readerMode = null;    // null | 'loading' | 'message' | 'empty' | 'error'
    let readerMsgCtx = null;  // { full, msg, acct } while a message is shown
    let loading = false;
    let searchQ = '';
    const selectedMessages = new Map();
    let selectedMsgKey = null;
    const unreadMap = Object.create(null); // "acctId|folder" → count
    const syncTimers = Object.create(null); // acctId → interval id
    const emailBg = window.__NBOSP_BG?.email || null;
    const composeOverlays = new Set();

    // In-memory credential cache. Passwords live here and in the server-side
    // session only — never written to localStorage in plaintext.
    const credCache = Object.create(null);

    // Lifecycle — one AbortController for the whole app instance. Every
    // addEventListener and every fetch uses its signal, so a single abort()
    // in __nbospEmailCleanup tears down all listeners and in-flight requests
    // at once. This is the cleanest teardown pattern for long-lived UIs.
    window.__nbospEmailCleanup?.();
    const previousOpenMailto = OS.openMailto;
    const lifecycle = new AbortController();
    const { signal: appSignal } = lifecycle;

    // Per-call controller for loadMessages. Aborting the previous call before
    // starting a new one cancels stale fetches and discards their results.
    let loadController = null;
    appSignal.addEventListener('abort', () => loadController?.abort(), { once: true });

    let searchTimer = 0;
    appSignal.addEventListener('abort', () => clearTimeout(searchTimer), { once: true });

    // Intercept OS.openMailto while the app is running so mailto: links open
    // the inline composer instead of relaunching the app. Restored on cleanup
    // only if no other app has since replaced our handler.
    const ourMailto = (url) => openCompose(parseMailto(url));
    OS.openMailto = ourMailto;

    const cleanupEmailApp = () => {
      lifecycle.abort();
      // Stop every account's background sync interval — the aborted signal
      // guards the callback body, but the interval itself would otherwise
      // keep firing forever.
      for (const id of Object.keys(syncTimers)) {
        clearInterval(syncTimers[id]);
        delete syncTimers[id];
      }
      if (OS.openMailto === ourMailto && typeof previousOpenMailto === 'function') {
        OS.openMailto = previousOpenMailto;
      }
      // Drop the background-sync callback so it can't fire into a dead
      // closure after the app closes.
      if (emailBg) emailBg.onChange = null;
      for (const overlay of composeOverlays) overlay.remove();
      composeOverlays.clear();
      accountsModal?.remove();
      accountsModal = null;
      if (window.__nbospEmailCleanup === cleanupEmailApp) {
        window.__nbospEmailCleanup = null;
      }
    };
    window.__nbospEmailCleanup = cleanupEmailApp;

    // Storage
    function loadAccts() {
      // Accounts live in the NovaByte Registry (HKNA/com.nbosp.email/accounts);
      // the localStorage key is adopted once + kept as the fail-soft fallback.
      // Passwords are never persisted — credCache holds them in-memory only.
      try {
        if (typeof window !== 'undefined' && window.NovaAppConfig) {
          const fromRegistry = window.NovaAppConfig.get('com.nbosp.email', 'accounts', { legacyKey: SK, fallback: null });
          return Array.isArray(fromRegistry) ? fromRegistry : [];
        }
        const raw = localStorage.getItem(SK);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    function saveAccts() {
      try {
        // Strip pass before persisting; credCache holds it in-memory only.
        const safe = accounts.map(({ pass: _omit, ...rest }) => rest);
        if (typeof window !== 'undefined' && window.NovaAppConfig) {
          window.NovaAppConfig.set('com.nbosp.email', 'accounts', safe, { legacyKey: SK });
        } else {
          localStorage.setItem(SK, JSON.stringify(safe));
        }
        emailBg?.setAccounts?.(accounts);
      } catch (e) {
        // QuotaExceededError, SecurityError, etc. — don't let a storage
        // failure crash the app, but warn so the user knows persistence
        // didn't happen.
        logError('saveAccts', e);
      }
    }

    function loadDrafts() {
      try {
        const raw = localStorage.getItem(SK_DRAFT);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    function saveDraft(draft) {
      try {
        const drafts = loadDrafts();
        drafts.unshift(draft);
        localStorage.setItem(SK_DRAFT, JSON.stringify(drafts.slice(0, 50)));
        return true;
      } catch (e) {
        logError('saveDraft', e);
        return false;
      }
    }

    // CSRF token — read once from the server-injected meta tag. If absent,
    // fetch from the API endpoint. csrfReady resolves once the token is
    // available (or the fetch failed); every non-GET request awaits it so
    // we never send an empty X-CSRF-Token header on a race with the token
    // fetch.
    let csrfToken =
      document.querySelector('meta[name="csrf-token"]')?.content ||
      window.__csrfToken ||
      '';
    let csrfReady;
    if (csrfToken) {
      csrfReady = Promise.resolve();
    } else {
      csrfReady = fetch('/api/email/csrf-token', { credentials: 'include' })
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          if (d?.csrfToken) {
            csrfToken = d.csrfToken;
            window.__csrfToken = d.csrfToken;
          }
        })
        .catch(() => {});
    }

    // API helper — supports JSON and FormData bodies, optional query params,
    // and an AbortSignal for cancellation. GETs skip the CSRF await so they
    // fire immediately even before the token has resolved.
    async function api(method, path, body, params, signal) {
      let url = '/api/email' + path;
      if (params) {
        const qs = new URLSearchParams(params).toString();
        if (qs) url += '?' + qs;
      }
      const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
      if (isWrite) await csrfReady;
      const headers = {};
      if (isWrite) headers['X-CSRF-Token'] = csrfToken;
      if (body != null && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
      }
      const opts = { method, credentials: 'include', headers };
      if (signal) opts.signal = signal;
      if (body instanceof FormData) {
        opts.body = body;
      } else if (body != null) {
        opts.body = JSON.stringify(body);
      }
      const r = await fetch(url, opts);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || r.statusText || 'HTTP ' + r.status);
      return d;
    }

    async function ensureConnected(acct, signal) {
      // Use credCache if available (fresh login). If not (e.g. after page
      // refresh), skip re-connecting — the server session is already warm
      // from /restore. If the session has actually expired, the subsequent
      // API call will 401 and the error surfaces naturally.
      const pass = credCache[acct.id]?.pass;
      if (!pass) return;
      await api('POST', '/connect', {
        type: acct.type, host: acct.host, port: acct.port,
        ssl: acct.ssl, user: acct.user, pass,
      }, null, signal);
    }

    function getActiveAcct() {
      if (activeAcctId === 'all') return accounts[0] || null;
      return accounts.find(a => a.id === activeAcctId) || null;
    }

    // Root
    const root = createEl('nova-vstack', { className: 'nova-app em-root', height: '100%' });
    content.appendChild(root);

    // TOOLBAR
    const toolbar = createEl('nova-toolbar', { className: 'em-toolbar' });
    const menuBtn = createEl('nova-button', {
      title: _t('apps.email.toolbar.toggleSidebar'),
      'aria-label': _t('apps.email.toolbar.toggleSidebar'),
    });
    menuBtn.appendChild(iconEl('layout'));
    const acctLabel = createEl('span', { className: 'em-acct-label' });
    const refreshBtn = createEl('nova-button', {
      title: _t('common.refresh'),
      'aria-label': _t('common.refresh'),
    });
    refreshBtn.appendChild(iconEl('refresh'));
    const composeBtn = iconButton('edit-pencil', _t('apps.email.toolbar.compose'), 'primary');
    toolbar.append(menuBtn, acctLabel, createEl('nova-spacer'), refreshBtn, composeBtn);
    root.appendChild(toolbar);

    // MAIN
    const mainEl = createEl('nova-hstack', { className: 'em-main', wrap: 'nowrap', align: 'stretch', gap: '0', expand: true });
    root.appendChild(mainEl);

    // Sidebar
    const sidebar = createEl('nova-sidebar', {
      className: 'em-sidebar',
      role: 'listbox',
      'aria-label': _t('apps.email.sidebar.accounts'),
    });
    mainEl.appendChild(sidebar);
    let sidebarHidden = false;
    menuBtn.addEventListener('click', () => {
      sidebarHidden = !sidebarHidden;
      sidebar.hidden = sidebarHidden;
    }, { signal: appSignal });

    // Shows one pane at a time when the window is too narrow for both.
    const panes = createEl('nova-list-detail', { className: 'em-panes', breakpoint: '560' });
    mainEl.appendChild(panes);

    // List column
    const listCol = createEl('nova-vstack', { className: 'em-list-col', wrap: 'nowrap', width: '20rem' });
    panes.appendChild(listCol);

    const listTb = createEl('nova-hstack', { className: 'em-list-tb', wrap: 'nowrap', gap: 'normal' });
    const selectAllChk = createEl('nova-checkbox', {
      className: 'em-select-all',
      title: _t('apps.email.list.selectAll'),
      'aria-label': _t('apps.email.list.selectAll'),
    });
    const searchInp = createEl('nova-text-field', { className: 'em-search', type: 'search' });
    searchInp.setAttribute('placeholder', _t('apps.email.list.searchPlaceholder'));
    searchInp.setAttribute('aria-label', _t('apps.email.list.searchPlaceholder'));
    listTb.append(selectAllChk, searchInp);
    listCol.appendChild(listTb);

    const batchBar = createEl('nova-hstack', { className: 'em-batch-bar', wrap: 'nowrap', hidden: true });
    const batchLbl = createEl('span', { className: 'em-batch-label' });
    // Icon-only: the bar shares the list column's width with the label.
    const batchReadBtn = createEl('nova-button', {
      title: _t('apps.email.batch.markRead'),
      'aria-label': _t('apps.email.batch.markRead'),
    });
    batchReadBtn.appendChild(iconEl('check'));
    const batchTrashBtn = createEl('nova-button', {
      variant: 'danger',
      title: _t('apps.email.batch.delete'),
      'aria-label': _t('apps.email.batch.delete'),
    });
    batchTrashBtn.appendChild(iconEl('trash'));
    batchBar.append(batchLbl, createEl('nova-spacer'), batchReadBtn, batchTrashBtn);
    listCol.appendChild(batchBar);

    const msgListEl = createEl('nova-scroll', {
      className: 'em-msg-list',
      axis: 'vertical',
      expand: true,
    });
    listCol.appendChild(msgListEl);

    const paginationEl = createEl('nova-hstack', {
      className: 'em-pagination',
      wrap: 'nowrap',
      justify: 'center',
      hidden: true,
    });
    const prevBtn = createEl('nova-button', { textContent: _t('apps.email.list.prev') });
    const pageLbl = createEl('span', { className: 'nova-caption' });
    const nextBtn = createEl('nova-button', { textContent: _t('apps.email.list.next') });
    paginationEl.append(prevBtn, pageLbl, nextBtn);
    listCol.appendChild(paginationEl);

    // Reader pane
    const readerEl = createEl('nova-vstack', { className: 'em-reader', wrap: 'nowrap', expand: true });
    panes.appendChild(readerEl);

    // Setup screen (overlays main)
    const setupScreen = createEl('nova-scroll', {
      className: 'em-setup',
      axis: 'vertical',
      expand: true,
      hidden: true,
    });
    root.appendChild(setupScreen);

    // SIDEBAR RENDER
    function buildSidebar() {
      sidebar.replaceChildren();

      if (accounts.length > 1) {
        sidebar.appendChild(createEl('div', {
          className: 'em-sb-section nova-caption',
          role: 'presentation',
          textContent: _t('apps.email.sidebar.accounts'),
        }));
        const row = createEl('nova-list-item', {
          className: 'em-sb-row',
          value: 'all|INBOX',
          selected: activeAcctId === 'all',
        });
        row.append(iconEl('download'), document.createTextNode(_t('apps.email.sidebar.combinedInbox')));
        row.addEventListener('click', () => {
          activeAcctId = 'all';
          activeFolder = 'INBOX';
          page = 1;
          searchQ = '';
          searchInp.value = '';
          buildSidebar();
          loadMessages();
        }, { signal: appSignal });
        sidebar.appendChild(row);
      }

      accounts.forEach(acct => {
        const hdr = createEl('div', {
          className: 'em-sb-section nova-caption em-sb-acct',
          role: 'presentation',
        });
        hdr.style.setProperty('--em-accent', acct.color);
        hdr.textContent = acct.name || acct.email;
        sidebar.appendChild(hdr);

        const folders = acct.folders && acct.folders.length
          ? acct.folders
          : DEFAULT_FOLDERS;
        folders.forEach(f => {
          const iconName = FICONS[(f.name || f.path).toLowerCase()] || 'folder';
          const folderLabel = f.key ? _t(f.key) : f.name;
          const active = activeAcctId === acct.id && activeFolder === f.path;
          const row = createEl('nova-list-item', {
            className: 'em-sb-row',
            value: acct.id + '|' + f.path,
            selected: active,
          });
          row.append(iconEl(iconName), document.createTextNode(folderLabel));
          const key = uidKey(acct.id, f.path);
          if (unreadMap[key]) {
            row.appendChild(createEl('nova-badge', {
              className: 'em-sb-badge',
              'aria-label': _t('apps.email.sidebar.unreadCount', { count: unreadMap[key] }),
              textContent: String(unreadMap[key]),
            }));
          }
          row.addEventListener('click', () => {
            activeAcctId = acct.id;
            activeFolder = f.path;
            page = 1;
            searchQ = '';
            searchInp.value = '';
            buildSidebar();
            loadMessages();
          }, { signal: appSignal });
          sidebar.appendChild(row);
        });
      });

      if (accounts.length) {
        const settRow = createEl('nova-list-item', { className: 'em-sb-row em-sb-manage' });
        settRow.append(iconEl('settings'), document.createTextNode(_t('apps.email.sidebar.manageAccounts')));
        settRow.addEventListener('click', () => openAccountManager(), { signal: appSignal });
        sidebar.appendChild(settRow);
      }

      acctLabel.textContent = activeAcctId === 'all'
        ? _t('apps.email.combinedInbox')
        : (accounts.find(a => a.id === activeAcctId)?.name || 'Email');
    }

    // The accounts manager is a kit modal. It lives in the app's own root
    // (the top layer places it regardless) and is rebuilt on every open.
    let accountsModal = null;

    function openAccountManager() {
      accountsModal?.remove();
      const modal = createEl('nova-modal', {
        className: 'em-accounts',
        heading: _t('apps.email.accounts.title'),
      });
      accountsModal = modal;
      const close = () => {
        modal.open = false;
        modal.removeEventListener('close', onClose);
      };
      const onClose = () => close();
      modal.addEventListener('close', onClose);

      const list = createEl('nova-group', { className: 'em-accounts-body' });
      if (!accounts.length) {
        const empty = createEl('nova-row');
        empty.appendChild(createEl('nova-empty-state', {
          heading: _t('apps.email.accounts.empty'),
        }));
        list.appendChild(empty);
      }
      accounts.forEach(acct => {
        const accountName = acct.name || acct.email || acct.user;
        const editButton = createEl('nova-button', {
          textContent: _t('apps.email.accounts.edit'),
          'aria-label': _t('apps.email.accounts.editAria', { name: accountName }),
        });
        editButton.addEventListener('click', () => {
          close();
          buildSetup(acct);
        }, { signal: appSignal });
        // The kit row draws the account name over its address and type.
        const row = createEl('nova-row', {
          className: 'em-account-card',
          label: accountName,
          description: `${acct.email || acct.user} · ${(acct.type || 'imap').toUpperCase()}`,
        }, editButton);
        list.appendChild(row);
      });

      const footer = createEl('nova-hstack', { className: 'em-accounts-foot', wrap: 'nowrap' });
      footer.append(createEl('nova-spacer'));
      const closeButton = createEl('nova-button', { textContent: _t('common.close') });
      closeButton.addEventListener('click', close, { signal: appSignal });
      const addButton = createEl('nova-button', {
        variant: 'primary',
        textContent: _t('apps.email.accounts.addAccount'),
      });
      addButton.addEventListener('click', () => {
        close();
        buildSetup(null);
      }, { signal: appSignal });
      footer.append(closeButton, addButton);

      modal.append(list, footer);
      root.appendChild(modal);
      modal.open = true;
    }

    // SETUP WIZARD
    function buildSetup(existing) {
      setupScreen.replaceChildren();
      mainEl.hidden = true;
      setupScreen.hidden = false;

      const card = createEl('nova-vstack', { className: 'em-setup-card', gap: 'normal' });
      card.appendChild(createEl('div', {
        className: 'nova-title em-setup-title',
        textContent: existing ? _t('apps.email.setup.editTitle') : _t('apps.email.setup.title'),
      }));

      // Protocol selector
      const protoField = createEl('nova-field', { label: _t('apps.email.setup.protocol') });
      const protoRow = createEl('nova-segmented', {
        className: 'em-proto-row',
        role: 'radiogroup',
        'aria-label': _t('apps.email.setup.protocol'),
      });
      let proto = existing?.type || 'imap';
      ['imap', 'pop3', 'exchange'].forEach(p => {
        const b = createEl('nova-segment', {
          value: p,
          selected: proto === p,
          textContent: p === 'exchange' ? 'Exchange' : p.toUpperCase(),
        });
        protoRow.appendChild(b);
      });
      protoRow.addEventListener('change', () => {
        proto = protoRow.value;
        portInp.value = PROTO_DEFAULTS[proto];
        sslChk.checked = true;
      }, { signal: appSignal });
      protoField.appendChild(protoRow);
      card.appendChild(protoField);

      const { wrapper: nameW, inp: nameInp } = makeFieldRow(_t('apps.email.setup.displayName'), 'text', _t('apps.email.setup.displayNamePlaceholder'), existing?.name || '');
      const { wrapper: hostW, inp: hostInp } = makeFieldRow(_t('apps.email.setup.host'), 'text', 'mail.example.com', existing?.host || '');
      const { wrapper: userW, inp: userInp } = makeFieldRow(_t('apps.email.setup.user'), 'email', 'user@example.com', existing?.user || '');
      const { wrapper: passW, inp: passInp } = makeFieldRow(_t('apps.email.setup.password'), 'password', '••••••••', (existing && credCache[existing.id]?.pass) || '');

      const row2 = createEl('nova-grid', { className: 'em-row2', columns: '2' });
      const { wrapper: portW, inp: portInp } = makeFieldRow(_t('apps.email.setup.port'), 'number', '993', existing?.port || '993');
      const sslW = createEl('nova-field', { label: _t('apps.email.setup.ssl') });
      const sslChk = createEl('nova-checkbox', {
        'aria-label': _t('apps.email.setup.ssl'),
        checked: existing?.ssl !== false,
      });
      const sslR = createEl('nova-hstack', { className: 'em-ssl-row', wrap: 'nowrap', gap: 'normal' });
      sslR.append(sslChk, createEl('span', { textContent: _t('apps.email.setup.enabled') }));
      sslW.appendChild(sslR);
      row2.append(portW, sslW);

      // SMTP section (optional — used for sending via IMAP/POP3 accounts)
      const smtpSection = createEl('nova-disclosure', {
        className: 'em-smtp',
        heading: _t('apps.email.setup.smtpSection'),
        open: true,
      });
      const smtpRow = createEl('nova-grid', { className: 'em-row2', columns: '2' });
      const { wrapper: smtpHostW, inp: smtpHostInp } = makeFieldRow(_t('apps.email.setup.smtpHost'), 'text', 'smtp.example.com', existing?.smtpHost || '');
      const { wrapper: smtpPortW, inp: smtpPortInp } = makeFieldRow(_t('apps.email.setup.smtpPort'), 'number', '587', existing?.smtpPort || '587');
      smtpRow.append(smtpHostW, smtpPortW);
      smtpSection.appendChild(smtpRow);

      const { wrapper: syncW, inp: syncInp } = makeFieldRow(_t('apps.email.setup.syncInterval'), 'number', '15', String(existing?.syncInterval ?? 15));
      const sigW = createEl('nova-field', { label: _t('apps.email.setup.signature') });
      const sigTa = createEl('textarea', {
        className: 'nova-textarea',
        id: 'email-signature-input',
        name: 'email-signature',
        style: '--nova-textarea-min-height: 3.5rem;',
      });
      sigTa.setAttribute('placeholder', _t('apps.email.setup.signaturePlaceholder'));
      sigTa.value = existing?.signature || '';
      sigW.appendChild(sigTa);

      const errEl = createEl('nova-banner', {
        className: 'em-setup-error',
        variant: 'danger',
        role: 'alert',
        hidden: true,
      });
      const footRow = createEl('nova-hstack', { className: 'em-setup-foot', wrap: 'nowrap', gap: 'normal' });
      const cancelBtn = createEl('nova-button', {
        textContent: _t('common.cancel'),
        fixed: true,
      });
      const saveBtn = createEl('nova-button', {
        className: 'em-setup-save',
        variant: 'primary',
        textContent: existing ? _t('common.save') : _t('apps.email.setup.addAccount'),
      });

      if (existing) {
        const delBtn = createEl('nova-button', {
          variant: 'danger',
          textContent: _t('common.remove'),
          fixed: true,
        });
        delBtn.addEventListener('click', async () => {
          delete credCache[existing.id];
          accounts = accounts.filter(a => a.id !== existing.id);
          for (const [key, selected] of selectedMessages) {
            if (selected.message._acctId === existing.id) selectedMessages.delete(key);
          }
          saveAccts();
          // Clear session credentials for the removed account so the server
          // doesn't retain them in req.session.emailCreds after removal.
          api('POST', '/disconnect').catch(e => logError('disconnect', e));
          if (!accounts.length) {
            setupScreen.hidden = true;
            mainEl.hidden = false;
            showEmpty();
            buildSetup(null);
          } else {
            activeAcctId = accounts[0].id;
            showMain();
          }
        }, { signal: appSignal });
        footRow.appendChild(delBtn);
      }

      cancelBtn.addEventListener('click', () => {
        if (accounts.length) showMain();
        else {
          setupScreen.hidden = true;
          mainEl.hidden = false;
        }
      }, { signal: appSignal });

      saveBtn.addEventListener('click', async () => {
        const host = hostInp.value.trim();
        const user = userInp.value.trim();
        const pass = passInp.value;
        const setSetupError = message => {
          errEl.textContent = message;
          errEl.hidden = !message;
        };
        if (!host || !user || !pass) {
          setSetupError(_t('apps.email.setup.requiredFields'));
          return;
        }
        setSetupError('');
        saveBtn.textContent = _t('apps.email.setup.connecting');
        saveBtn.toggleAttribute('busy', true);
        saveBtn.disabled = true;
        try {
          await api('POST', '/connect', {
            type: proto, host, port: portInp.value, ssl: sslChk.checked, user, pass,
          });
          const acctId = existing?.id || Date.now().toString(36);
          // Store pass only in credCache (in-memory), never on the acct object.
          credCache[acctId] = { user, pass };
          const acct = {
            id: acctId,
            name: nameInp.value.trim() || user,
            email: user,
            type: proto,
            host,
            port: portInp.value,
            ssl: sslChk.checked,
            user,
            smtpHost: smtpHostInp.value.trim(),
            smtpPort: smtpPortInp.value,
            signature: sigTa.value.trim(),
            syncInterval: parseInt(syncInp.value, 10) || 0,
            color: existing?.color || COLORS[accounts.length % COLORS.length],
            folders: null,
          };
          if (existing) {
            accounts = accounts.map(a => a.id === acct.id ? acct : a);
          } else {
            accounts.push(acct);
          }
          saveAccts();
          // Fetch the real folder list (best-effort; non-fatal if it fails).
          try {
            const fd = await api('GET', '/folders');
            acct.folders = fd.folders;
            saveAccts();
          } catch (e) {
            logError('fetch folders after connect', e);
          }
          activeAcctId = acct.id;
          activeFolder = 'INBOX';
          showMain();
          scheduleSyncAll();
          notify(_t('apps.email.notify.connected', { name: acct.name }), 'success');
        } catch (e) {
          setSetupError(e.message);
        } finally {
          saveBtn.textContent = existing ? _t('common.save') : _t('apps.email.setup.addAccount');
          saveBtn.removeAttribute('busy');
          saveBtn.disabled = false;
        }
      }, { signal: appSignal });

      footRow.append(cancelBtn, saveBtn);
      card.append(nameW, hostW, userW, passW, row2, smtpSection, syncW, sigW, errEl, footRow);
      setupScreen.appendChild(card);
    }

    // LOAD MESSAGES
    // Each call cancels the previous in-flight load via loadController so a
    // slow response can't overwrite a newer one (race condition fix).
    async function loadMessages() {
      loadController?.abort();
      loadController = new AbortController();
      const { signal } = loadController;
      selectedMsgKey = null;

      if (!accounts.length) return;

      loading = true;
      messages = [];
      renderMsgList();

      try {
        if (activeAcctId === 'all') {
          const results = await Promise.allSettled(accounts.map(async acct => {
            await ensureConnected(acct, signal);
            const d = await api('GET', '/messages', null, {
              folder: 'INBOX', page: 1, limit: PAGE_SIZE,
            }, signal);
            return (d.messages || []).map(m => ({
              ...m,
              _acctId: acct.id,
              _folder: 'INBOX',
              _acctName: acct.name || acct.email,
            }));
          }));
          if (signal.aborted) return;
          const all = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
          all.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
          messages = all.slice(0, COMBINED_LIMIT);
          pages = 1;
        } else {
          const acct = getActiveAcct();
          if (!acct) return;
          await ensureConnected(acct, signal);
          const params = { folder: activeFolder, page, limit: PAGE_SIZE };
          if (searchQ) params.q = searchQ;
          const d = await api('GET', searchQ ? '/search' : '/messages', null, params, signal);
          if (signal.aborted) return;
          messages = (d.messages || []).map(msg => ({
            ...msg,
            _acctId: acct.id,
            _folder: activeFolder,
          }));
          pages = d.pages || 1;
          unreadMap[uidKey(acct.id, activeFolder)] = messages.filter(m => !m.seen).length;
          // Fetch the folder list once if missing (best-effort, non-fatal).
          if (!acct.folders) {
            api('GET', '/folders', null, null, signal)
              .then(fd => {
                acct.folders = fd.folders;
                saveAccts();
                buildSidebar();
              })
              .catch(e => logError('fetch folders', e));
          }
          buildSidebar();
        }
      } catch (e) {
        if (e?.name === 'AbortError') return;
        messages = [];
        notify(e.message, 'error');
      } finally {
        if (!signal.aborted) {
          loading = false;
          renderMsgList();
        }
      }
    }

    // RENDER MESSAGE LIST
    function selectionKey(msg) {
      return JSON.stringify([
        msg._acctId || activeAcctId,
        msg._folder || activeFolder,
        String(msg.uid),
      ]);
    }

    function renderMsgList() {
      msgListEl.replaceChildren();
      updateBatchBar();
      if (!messages.some(msg => selectionKey(msg) === selectedMsgKey)) selectedMsgKey = null;

      if (loading) {
        const w = createEl('nova-center', { fill: true, className: 'em-loading' });
        const label = createEl('nova-hstack', { wrap: 'nowrap', gap: 'normal' });
        label.append(
          createEl('nova-spinner'),
          createEl('span', { className: 'nova-caption', textContent: _t('apps.email.list.loading') }),
        );
        w.appendChild(label);
        msgListEl.appendChild(w);
        paginationEl.hidden = true;
        return;
      }

      if (!messages.length) {
        const w = createEl('nova-center', { fill: true });
        w.appendChild(createEl('nova-empty-state', {
          heading: searchQ ? _t('apps.email.list.noResults') : _t('apps.email.list.noMessages'),
        }));
        msgListEl.appendChild(w);
        paginationEl.hidden = true;
        return;
      }

      const fragment = document.createDocumentFragment();
      messages.forEach(msg => {
        const isSelected = selectionKey(msg) === selectedMsgKey;
        const fromText = msg.from || _t('apps.email.message.unknownSender');
        const subjectText = msg.subject || _t('apps.email.message.noSubject');
        const row = createEl('nova-hstack', {
          className: 'em-msg-row' + (!msg.seen ? ' unread' : '') + (isSelected ? ' selected' : ''),
          wrap: 'nowrap',
          gap: 'normal',
          role: 'button',
          tabindex: '0',
          title: _t('apps.email.list.openMessageTitle'),
          'aria-label': `${fromText}: ${subjectText}`,
        });
        row.dataset.uid = String(msg.uid);
        row.dataset.key = selectionKey(msg);

        const cb = createEl('nova-checkbox', {
          className: 'em-msg-check',
          'aria-label': _t('apps.email.list.selectMessage', { subject: subjectText }),
        });
        const key = selectionKey(msg);
        cb.checked = selectedMessages.has(key);
        cb.addEventListener('click', event => event.stopPropagation(), { signal: appSignal });
        cb.addEventListener('change', e => {
          e.stopPropagation();
          if (cb.checked) selectedMessages.set(key, { key, message: msg });
          else selectedMessages.delete(key);
          updateBatchBar();
        });

        const av = createEl('nova-avatar', {
          className: 'em-avatar',
          size: 'small',
          label: fromText,
          textContent: fromText[0].toUpperCase(),
        });
        av.style.setProperty('--em-avatar-fill', avatarColor(msg.from || ''));

        const meta = createEl('nova-vstack', { className: 'em-msg-meta', gap: 'tight', expand: true });
        meta.appendChild(createEl('div', { className: 'em-msg-from', textContent: fromText }));
        meta.appendChild(createEl('div', { className: 'em-msg-subj', textContent: subjectText }));
        if (msg._acctName) {
          meta.appendChild(createEl('div', { className: 'em-msg-acct nova-caption', textContent: msg._acctName }));
        }

        const date = createEl('div', { className: 'em-msg-date nova-caption', textContent: fmtDate(msg.date) });
        row.append(cb, av, meta, date);

        // Swipe gestures — passive listeners never call preventDefault, so
        // they don't block scrolling. Listeners die with the row when it's
        // removed, so no manual teardown needed.
        let touchStartX = 0;
        row.addEventListener('touchstart', e => {
          touchStartX = e.touches[0].clientX;
        }, { passive: true, signal: appSignal });
        row.addEventListener('touchend', e => {
          const dx = e.changedTouches[0].clientX - touchStartX;
          if (dx < -70) doDeleteMsg(msg, row);
          else if (dx > 70) doArchiveMsg(msg, row);
        }, { passive: true, signal: appSignal });

        row.addEventListener('click', event => {
          if (event.target.closest('.em-msg-check')) return;
          openMsg(msg);
        }, { signal: appSignal });
        row.addEventListener('keydown', event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            openMsg(msg);
          }
        }, { signal: appSignal });
        fragment.appendChild(row);
      });
      msgListEl.appendChild(fragment);

      paginationEl.hidden = pages <= 1;
      if (pages > 1) {
        pageLbl.textContent = page + ' / ' + pages;
        prevBtn.disabled = page <= 1;
        nextBtn.disabled = page >= pages;
      }
    }

    function updateBatchBar() {
      const n = selectedMessages.size;
      batchBar.hidden = !n;
      if (n) {
        batchLbl.textContent = _t('apps.email.batch.selected', { count: n });
        const selectedOnPage = messages.reduce(
          (count, msg) => count + Number(selectedMessages.has(selectionKey(msg))),
          0
        );
        selectAllChk.checked = messages.length > 0 && selectedOnPage === messages.length;
      } else {
        selectAllChk.checked = false;
      }
    }

    selectAllChk.addEventListener('change', () => {
      if (selectAllChk.checked) {
        messages.forEach(message => {
          const key = selectionKey(message);
          selectedMessages.set(key, { key, message });
        });
      } else {
        messages.forEach(message => selectedMessages.delete(selectionKey(message)));
      }
      updateBatchBar();
      msgListEl.querySelectorAll('.em-msg-check').forEach(cb => {
        cb.checked = selectAllChk.checked;
      });
    }, { signal: appSignal });

    async function applyBatchToSelection(op) {
      if (!selectedMessages.size) return;
      const groups = new Map();
      for (const selected of selectedMessages.values()) {
        const message = selected.message;
        const accountId = message._acctId || activeAcctId;
        const folder = message._folder || activeFolder;
        const key = JSON.stringify([accountId, folder]);
        let group = groups.get(key);
        if (!group) {
          group = { accountId, folder, uids: new Set(), keys: [], unreadCount: 0 };
          groups.set(key, group);
        }
        group.uids.add(message.uid);
        group.keys.push(selected.key);
        if (!message.seen) group.unreadCount++;
      }

      const groupedOperations = [...groups.values()];
      const unsupported = groupedOperations.find(group => {
        const acct = accounts.find(account => account.id === group.accountId);
        return !acct || (op === 'read'
          ? !['imap', 'exchange'].includes(acct.type)
          : acct.type !== 'imap');
      });
      if (unsupported) {
        notify(op === 'read'
          ? _t('apps.email.notify.markReadUnsupported')
          : _t('apps.email.notify.bulkDeleteUnsupported'), 'error');
        return;
      }

      try {
        for (const group of groupedOperations) {
          const acct = accounts.find(account => account.id === group.accountId);
          if (!acct) throw new Error('An account for a selected message is no longer available.');
          await ensureConnected(acct);
          await api('POST', '/batch', {
            op,
            uids: [...group.uids],
            folder: group.folder,
          });
        }

        const completedKeys = new Set(groupedOperations.flatMap(group => group.keys));
        if (op === 'read') {
          for (const selected of selectedMessages.values()) {
            if (completedKeys.has(selected.key)) selected.message.seen = true;
          }
          messages = messages.map(message => {
            const selected = selectedMessages.get(selectionKey(message));
            return selected ? { ...message, seen: true } : message;
          });
        } else if (op === 'delete') {
          messages = messages.filter(message => !completedKeys.has(selectionKey(message)));
        }
        if (op === 'read') {
          for (const group of groupedOperations) {
            const unreadKey = uidKey(group.accountId, group.folder);
            unreadMap[unreadKey] = Math.max(0, (unreadMap[unreadKey] || 0) - group.unreadCount);
          }
          buildSidebar();
        }
        for (const key of completedKeys) selectedMessages.delete(key);
        renderMsgList();
        if (op === 'read') notify(_t('apps.email.notify.markedRead', { count: completedKeys.size }), 'success');
        else if (op === 'delete') notify(_t('apps.email.notify.bulkDeleted', { count: completedKeys.size }), 'success');
      } catch (error) {
        notify(error.message, 'error');
      }
    }

    batchTrashBtn.addEventListener('click', () => applyBatchToSelection('delete'), { signal: appSignal });
    batchReadBtn.addEventListener('click', () => applyBatchToSelection('read'), { signal: appSignal });

    // MESSAGE READER
    function showEmpty() {
      readerMode = 'empty';
      readerMsgCtx = null;
      readerEl.replaceChildren();
      panes.removeAttribute('show-detail');
      const w = createEl('nova-center', { fill: true });
      w.appendChild(createEl('nova-empty-state', {
        heading: _t('apps.email.reader.selectPrompt'),
      }));
      readerEl.appendChild(w);
    }

    function selectMsg(msg) {
      selectedMsgKey = selectionKey(msg);
      msgListEl.querySelectorAll('.em-msg-row').forEach(row => {
        row.classList.toggle('selected', row.dataset.key === selectionKey(msg));
      });
    }

    async function openMsg(msg) {
      activeMsgKey = selectionKey(msg);
      selectMsg(msg);
      readerMode = 'loading';
      readerMsgCtx = null;
      readerEl.replaceChildren();
      panes.setAttribute('show-detail', '');
      const sp = createEl('nova-center', { fill: true, className: 'em-loading' });
      const label = createEl('nova-hstack', { wrap: 'nowrap', gap: 'normal' });
      label.append(
        createEl('nova-spinner'),
        createEl('span', { className: 'nova-caption', textContent: _t('apps.email.reader.loading') }),
      );
      sp.appendChild(label);
      readerEl.appendChild(sp);

      try {
        const acct = msg._acctId
          ? accounts.find(a => a.id === msg._acctId)
          : getActiveAcct();
        if (!acct) throw new Error('Account not found');
        await ensureConnected(acct);
        const full = await api('GET', '/message', null, { folder: activeFolder, uid: msg.uid });
        msg.seen = true;
        // CSS.escape prevents a malformed UID from breaking the attribute
        // selector or enabling selector injection.
        msgListEl.querySelector('.em-msg-row[data-key="' + CSS.escape(selectionKey(msg)) + '"]')
          ?.classList.remove('unread');
        renderReader(full, msg, acct);
      } catch (e) {
        readerMode = 'error';
        readerMsgCtx = null;
        readerEl.replaceChildren();
        const w = createEl('nova-center', { fill: true, className: 'em-loading' });
        w.appendChild(createEl('nova-banner', {
          variant: 'danger',
          role: 'alert',
          textContent: e.message,
        }));
        readerEl.appendChild(w);
      }
    }

    async function renderReader(full, msg, acct) {
      readerMode = 'message';
      readerMsgCtx = { full, msg, acct };
      readerEl.replaceChildren();

      const hdr = createEl('nova-vstack', { className: 'em-reader-hdr', gap: 'normal' });
      hdr.appendChild(createEl('div', {
        className: 'nova-title em-reader-subj',
        textContent: full.subject || _t('apps.email.message.noSubject'),
      }));
      const meta = createEl('nova-vstack', { className: 'nova-caption em-reader-meta', gap: 'tight' });
      if (full.from) meta.appendChild(createEl('span', { textContent: _t('apps.email.reader.from', { from: full.from }) }));
      if (full.to) meta.appendChild(createEl('span', { textContent: _t('apps.email.reader.to', { to: full.to }) }));
      if (full.cc) meta.appendChild(createEl('span', { textContent: _t('apps.email.reader.cc', { cc: full.cc }) }));
      if (full.date) {
        meta.appendChild(createEl('span', { textContent: new Date(full.date).toLocaleString() }));
      }
      hdr.appendChild(meta);

      const acts = createEl('nova-hstack', { className: 'em-reader-actions', wrap: 'nowrap', gap: 'normal', fixed: true });
      const replyBtn = iconButton('corner-up-left', _t('apps.email.reader.reply'));
      const fwdBtn = iconButton('corner-up-right', _t('apps.email.reader.forward'));
      const delBtn = iconButton('x', _t('apps.email.reader.delete'), 'danger');
      acts.append(replyBtn, fwdBtn, delBtn);
      hdr.appendChild(acts);
      readerEl.appendChild(hdr);

      const replyPrefill = {
        to: full.from,
        subject: 'Re: ' + (full.subject || ''),
        body: '\n\n----\nOn ' + new Date(full.date).toLocaleString() + ', ' + full.from + ' wrote:\n' + (full.text || ''),
      };
      replyBtn.addEventListener('click', () => openCompose(replyPrefill, acct), { signal: appSignal });

      const fwdPrefill = {
        subject: 'Fwd: ' + (full.subject || ''),
        body: '\n\n----\nFrom: ' + full.from + '\nDate: ' + new Date(full.date).toLocaleString() + '\nSubject: ' + full.subject + '\n\n' + (full.text || ''),
      };
      fwdBtn.addEventListener('click', () => openCompose(fwdPrefill, acct), { signal: appSignal });

      const rowEl = msgListEl.querySelector('.em-msg-row[data-key="' + CSS.escape(selectionKey(msg)) + '"]');
      delBtn.addEventListener('click', () => doDeleteMsg(msg, rowEl), { signal: appSignal });

      // Body — render HTML inside a sandboxed iframe (no scripts, no
      // same-origin), or plain text in a div.
      const bodyEl = createEl('nova-vstack', { className: 'em-reader-body', expand: true });
      if (full.html) {
        // The server sanitises full.html in GET /message before returning it.
        // We run DOMPurify again client-side as defence-in-depth, and add a
        // hook to force all links to open in a new tab with noopener.
        const sanitized = sanitizeEmailHtml(full.html);
        const hasDoc = /^<!doctype/i.test(sanitized.trimStart()) || /^<html[\s>]/i.test(sanitized.trimStart());
        const iframe = createEl('iframe', {
          sandbox: 'allow-popups allow-popups-to-escape-sandbox',
          title: _t('apps.email.reader.bodyTitle'),
          referrerpolicy: 'no-referrer',
        });
        iframe.srcdoc = hasDoc
          ? sanitized
          : '<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;padding:16px;font:14px/1.5 system-ui,sans-serif;overflow-wrap:break-word}</style></head><body>' + sanitized + '</body></html>';
        bodyEl.appendChild(iframe);
        readerEl.appendChild(bodyEl);
      } else {
        bodyEl.appendChild(createEl('div', {
          className: 'em-text-body',
          tabindex: '0',
          textContent: full.text || _t('apps.email.reader.emptyBody'),
        }));
        readerEl.appendChild(bodyEl);
      }

      // Attachments
      if (full.attachments?.length) {
        const row = createEl('nova-hstack', { className: 'em-attachments', gap: 'normal' });
        full.attachments.forEach(a => {
          const chip = createEl('nova-hstack', {
            className: 'nova-badge em-attach-chip',
            variant: 'neutral',
            wrap: 'nowrap',
            gap: 'tight',
          });
          chip.append(iconEl('file'), document.createTextNode(a.filename || _t('apps.email.reader.attachmentFallback')));
          if (a.size) {
            chip.appendChild(createEl('span', { className: 'em-attach-size', textContent: fmtSize(a.size) }));
          }
          row.appendChild(chip);
        });
        readerEl.appendChild(row);
      }
    }

    // Sanitise email HTML with DOMPurify, forcing links to open safely.
    // The afterSanitizeAttributes hook is always removed via finally —
    // previously a throw inside sanitize() would leak the hook permanently
    // onto DOMPurify's global registry.
    function sanitizeEmailHtml(html) {
      if (typeof DOMPurify === 'undefined') return html;
      DOMPurify.addHook('afterSanitizeAttributes', forceSafeLinks);
      try {
        return DOMPurify.sanitize(html);
      } finally {
        DOMPurify.removeHook('afterSanitizeAttributes');
      }
    }

    function forceSafeLinks(node) {
      if (node.tagName === 'A') {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }

    // DELETE / ARCHIVE
    async function doDeleteMsg(msg, rowEl) {
      try {
        const acct = msg._acctId ? accounts.find(a => a.id === msg._acctId) : getActiveAcct();
        if (!acct) return;
        await ensureConnected(acct);
        await api('POST', '/batch', { op: 'delete', uids: [msg.uid], folder: activeFolder });
        animateRowRemoval(rowEl, 40);
        messages = messages.filter(m => selectionKey(m) !== selectionKey(msg));
        if (activeMsgKey === selectionKey(msg)) {
          activeMsgKey = null;
          showEmpty();
        }
        notify(_t('apps.email.notify.deleted'));
      } catch (e) {
        notify(e.message, 'error');
      }
    }

    async function doArchiveMsg(msg, rowEl) {
      try {
        const acct = msg._acctId ? accounts.find(a => a.id === msg._acctId) : getActiveAcct();
        if (!acct) return;
        await ensureConnected(acct);
        await api('POST', '/batch', { op: 'move', uids: [msg.uid], folder: activeFolder, dest: 'Archive' });
        animateRowRemoval(rowEl, -40);
        messages = messages.filter(m => selectionKey(m) !== selectionKey(msg));
        notify(_t('apps.email.notify.archived'));
      } catch (e) {
        notify(e.message, 'error');
      }
    }

    // Slide the row out, then remove it from the DOM after the transition
    // finishes. Using transform/opacity only — never animate layout-triggering
    // properties like width/left.
    function animateRowRemoval(rowEl, translateX) {
      if (!rowEl) return;
      rowEl.style.setProperty('--em-shift', translateX + 'px');
      rowEl.classList.add('em-row-leaving');
      setTimeout(() => rowEl.remove(), ROW_ANIM_MS);
    }

    // COMPOSE
    function openCompose(prefill = {}, fromAcct = null) {
      for (const existingOverlay of composeOverlays) existingOverlay.remove();
      composeOverlays.clear();
      // A manual popover puts the composer in the top layer: it floats over
      // the whole desktop while staying inside the app's own tree, where
      // the app's scoped styles and cleanup reach it. The window shell
      // itself is a containing block for fixed children, so a plain
      // fixed-position child would be clipped to the window.
      const overlay = createEl('div', {
        className: 'em-compose-overlay',
        role: 'presentation',
        popover: 'manual',
      });
      // The composer is a free-floating, draggable and minimisable window —
      // a frame the kit does not have — so the frame stays the app's own and
      // every control inside it is a kit element.
      const win = createEl('nova-vstack', {
        className: 'em-compose-win',
        wrap: 'nowrap',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': _t('apps.email.compose.newMessage'),
      });

      // Header
      const hdr = createEl('nova-hstack', {
        className: 'em-compose-hdr',
        wrap: 'nowrap',
        title: _t('apps.email.compose.dragToMove'),
      });
      hdr.append(
        createEl('span', { className: 'em-compose-title', textContent: _t('apps.email.compose.newMessage') }),
        createEl('nova-spacer'),
      );
      const minBtn = createEl('nova-button', { title: _t('apps.email.compose.minimize'), 'aria-label': _t('apps.email.compose.minimize') });
      minBtn.appendChild(iconEl('minus'));
      const closeXB = createEl('nova-button', { title: _t('common.close'), 'aria-label': _t('common.close') });
      closeXB.appendChild(iconEl('x'));
      hdr.append(minBtn, closeXB);

      let minimized = false;
      minBtn.addEventListener('click', () => {
        minimized = !minimized;
        win.classList.toggle('em-compose-min', minimized);
        for (const part of [fieldsEl, attachListEl, foot]) part.hidden = minimized;
        bodyTa.hidden = minimized;
      }, { signal: appSignal });

      hdr.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || event.target.closest('nova-button')) return;
        const overlayRect = overlay.getBoundingClientRect();
        const winRect = win.getBoundingClientRect();
        const startX = event.clientX;
        const startY = event.clientY;
        const startLeft = winRect.left - overlayRect.left;
        const startTop = winRect.top - overlayRect.top;
        win.style.left = `${startLeft}px`;
        win.style.top = `${startTop}px`;
        win.style.transform = 'none';
        hdr.setPointerCapture(event.pointerId);
        event.preventDefault();

        const move = (moveEvent) => {
          const maxLeft = Math.max(0, overlay.clientWidth - win.offsetWidth);
          const maxTop = Math.max(0, overlay.clientHeight - win.offsetHeight);
          const left = Math.min(maxLeft, Math.max(0, startLeft + moveEvent.clientX - startX));
          const top = Math.min(maxTop, Math.max(0, startTop + moveEvent.clientY - startY));
          win.style.left = `${left}px`;
          win.style.top = `${top}px`;
        };
        const stop = () => {
          hdr.removeEventListener('pointermove', move);
          hdr.removeEventListener('pointerup', stop);
          hdr.removeEventListener('pointercancel', stop);
        };
        hdr.addEventListener('pointermove', move, { signal: appSignal });
        hdr.addEventListener('pointerup', stop, { once: true, signal: appSignal });
        hdr.addEventListener('pointercancel', stop, { once: true, signal: appSignal });
      }, { signal: appSignal });

      const closeOverlay = () => {
        const body = bodyTa.value.trim();
        if (body || toInp.value.trim()) {
          const saved = saveDraft({
            id: Date.now().toString(36),
            to: toInp.value,
            cc: ccInp.value,
            bcc: bccInp.value,
            subject: subjInp.value,
            body,
            savedAt: new Date().toISOString(),
          });
          if (saved) notify(_t('apps.email.notify.draftSaved'));
        }
        composeOverlays.delete(overlay);
        overlay.remove();
      };
      closeXB.addEventListener('click', closeOverlay, { signal: appSignal });

      // Fields
      const fieldsEl = createEl('nova-vstack', { className: 'em-compose-fields' });
      const { row: toRow, inp: toInp } = makeRecipientField(_t('apps.email.compose.to'), 'recipient@example.com');
      const { row: ccRow, inp: ccInp } = makeRecipientField(_t('apps.email.compose.cc'), '');
      const { row: bccRow, inp: bccInp } = makeRecipientField(_t('apps.email.compose.bcc'), '');
      const { row: subjRow, inp: subjInp } = makeComposeField(_t('apps.email.compose.subject'), 'text', _t('apps.email.compose.subjectPlaceholder'));

      if (prefill.to) toInp.value = prefill.to;
      if (prefill.subject) subjInp.value = prefill.subject;

      // Cc/Bcc toggle — hidden until the user clicks the toggle.
      ccRow.hidden = true;
      bccRow.hidden = true;
      const ccToggle = createEl('nova-button', {
        className: 'em-cc-toggle',
        textContent: _t('apps.email.compose.ccBccToggle'),
      });
      toRow.appendChild(ccToggle);
      ccToggle.addEventListener('click', () => {
        const show = ccRow.hidden;
        ccRow.hidden = !show;
        bccRow.hidden = !show;
      }, { signal: appSignal });

      fieldsEl.append(toRow, ccRow, bccRow, subjRow);

      const acct = fromAcct || getActiveAcct();
      const sig = acct?.signature ? '\n\n--\n' + acct.signature : '';
      const bodyTa = createEl('textarea', {
        className: 'nova-textarea em-cbody',
        id: 'email-body-input',
        name: 'email-body',
        'aria-label': _t('apps.email.compose.bodyPlaceholder'),
      });
      bodyTa.setAttribute('placeholder', _t('apps.email.compose.bodyPlaceholder'));
      bodyTa.value = (prefill.body || '') + sig;

      // Attachments — collected client-side and sent as multipart form data
      // so the server receives the actual file bytes alongside the message.
      const attachListEl = createEl('nova-hstack', { className: 'em-compose-attachments', gap: 'tight' });
      let attachedFiles = [];
      // Picked through SystemDialogs; wrapped as File objects so the
      // FormData upload below works the same as before.
      async function pickAttachments() {
        const picked = await SystemDialogs.open({ title: _t('apps.email.compose.attachFilesTitle'), multiple: true });
        if (!picked?.length) return;
        attachedFiles = picked.map(f => new File([f.content], f.name, { type: f.mimeType }));
        attachListEl.replaceChildren();
        attachedFiles.forEach(f => {
          const chip = createEl('nova-hstack', {
            className: 'nova-badge em-attach-chip',
            variant: 'neutral',
            wrap: 'nowrap',
            gap: 'tight',
          });
          chip.append(iconEl('clipboard'), document.createTextNode(f.name + ' (' + fmtSize(f.size) + ')'));
          attachListEl.appendChild(chip);
        });
      }

      // Footer
      const foot = createEl('nova-hstack', { className: 'em-compose-foot', wrap: 'nowrap', gap: 'normal' });
      const sendBtn = createEl('nova-button', {
        variant: 'primary',
        textContent: _t('apps.email.compose.send'),
      });
      const attachBtn = createEl('nova-button', {
        title: _t('apps.email.compose.attachFileTitle'),
        'aria-label': _t('apps.email.compose.attachFileTitle'),
      });
      attachBtn.appendChild(iconEl('clipboard'));
      const errSpan = createEl('span', { className: 'nova-caption em-compose-error', role: 'alert' });
      errSpan.hidden = true;
      attachBtn.addEventListener('click', pickAttachments, { signal: appSignal });

      sendBtn.addEventListener('click', async () => {
        const to = toInp.value.trim();
        const setComposeError = message => {
          errSpan.textContent = message;
          errSpan.hidden = !message;
        };
        if (!to) { setComposeError(_t('apps.email.compose.recipientRequired')); return; }
        if (!acct) { setComposeError(_t('apps.email.compose.noAccount')); return; }
        setComposeError('');
        sendBtn.textContent = _t('apps.email.compose.sending');
        sendBtn.toggleAttribute('busy', true);
        sendBtn.disabled = true;
        try {
          const smtpPort = parseInt(acct.smtpPort, 10) || (acct.ssl ? 465 : 587);
          // Don't send pass in the request body — server pulls it from the
          // session (req.session.emailCreds.pass) set by /connect or /restore.
          const baseFields = {
            host: acct.smtpHost || acct.host,
            port: String(smtpPort),
            ssl: String(smtpPort === 465),
            user: acct.user,
            to,
            cc: ccInp.value,
            bcc: bccInp.value,
            subject: subjInp.value,
            text: bodyTa.value,
          };

          if (attachedFiles.length) {
            // Multipart form when there are attachments — server reads files
            // from req.files / multer.
            const fd = new FormData();
            for (const [k, v] of Object.entries(baseFields)) fd.append(k, v);
            for (const f of attachedFiles) fd.append('attachments', f, f.name);
            await api('POST', '/send', fd);
          } else {
            await api('POST', '/send', baseFields);
          }
          notify(_t('apps.email.notify.sent'), 'success');
          composeOverlays.delete(overlay);
          overlay.remove();
        } catch (e) {
          setComposeError(e.message);
          sendBtn.textContent = _t('apps.email.compose.send');
          sendBtn.removeAttribute('busy');
          sendBtn.disabled = false;
        }
      }, { signal: appSignal });

      foot.append(sendBtn, attachBtn, errSpan);
      win.append(hdr, fieldsEl, attachListEl, bodyTa, foot);
      overlay.appendChild(win);
      composeOverlays.add(overlay);
      root.appendChild(overlay);
      overlay.showPopover();
      toInp.focus();
    }

    composeBtn.addEventListener('click', () => openCompose(), { signal: appSignal });

    // Support WM.createWindow('com.nbosp.email', { compose: { to, subject, … } })
    if (options?.compose) openCompose(options.compose);

    // SEARCH / PAGINATION
    searchInp.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        searchQ = searchInp.value.trim();
        page = 1;
        loadMessages();
      }, SEARCH_DEBOUNCE_MS);
    }, { signal: appSignal });
    prevBtn.addEventListener('click', () => {
      if (page > 1) { page--; loadMessages(); }
    }, { signal: appSignal });
    nextBtn.addEventListener('click', () => {
      if (page < pages) { page++; loadMessages(); }
    }, { signal: appSignal });
    refreshBtn.addEventListener('click', () => loadMessages(), { signal: appSignal });

    // LIVE RE-LOCALISATION
    // Targeted re-label pass for the toolbar/list-column chrome that is
    // built once, outside every render function. Pure text and attribute
    // writes — no DOM rebuild — so the search input value and the select-all
    // checkbox state survive untouched.
    function relabelToolbar() {
      menuBtn.title = _t('apps.email.toolbar.toggleSidebar');
      menuBtn.setAttribute('aria-label', _t('apps.email.toolbar.toggleSidebar'));
      refreshBtn.title = _t('common.refresh');
      refreshBtn.setAttribute('aria-label', _t('common.refresh'));
      composeBtn.lastChild.textContent = ' ' + _t('apps.email.toolbar.compose');
      selectAllChk.title = _t('apps.email.list.selectAll');
      selectAllChk.setAttribute('aria-label', _t('apps.email.list.selectAll'));
      searchInp.setAttribute('placeholder', _t('apps.email.list.searchPlaceholder'));
      prevBtn.textContent = _t('apps.email.list.prev');
      nextBtn.textContent = _t('apps.email.list.next');
      batchReadBtn.title = _t('apps.email.batch.markRead');
      batchReadBtn.setAttribute('aria-label', _t('apps.email.batch.markRead'));
      batchTrashBtn.title = _t('apps.email.batch.delete');
      batchTrashBtn.setAttribute('aria-label', _t('apps.email.batch.delete'));
    }

    // Live language switching — rebuild this window's visible surfaces when
    // the OS language changes, so an already-open Email window follows the
    // switch in real time. buildSidebar()/renderMsgList() re-derive their
    // DOM from app state (rows are recreated fresh, so their appSignal
    // listeners never stack), relabelToolbar() covers the chrome those
    // renders don't, and the open message re-renders from the cached reader
    // context — no network refetch. The compose overlay and setup wizard
    // are deliberately left untouched: rebuilding either would discard the
    // user's in-progress draft or account fields, so they keep their
    // current language until they are next opened.
    const localeHandler = () => {
      try {
        window.NovaI18n?.applyStaticDom?.(content);
        relabelToolbar();
        buildSidebar();
        // Keep the list's scroll position across the re-render.
        const listScroll = msgListEl.scrollTop;
        renderMsgList();
        msgListEl.scrollTop = listScroll;
        if (readerMode === 'message' && readerMsgCtx) {
          // Keep a plain-text body's scroll position too; HTML bodies live
          // in a sandboxed (cross-origin) iframe whose scroll cannot be
          // preserved across the rebuild.
          const bodyScroll = readerEl.querySelector('.em-text-body')?.scrollTop ?? 0;
          renderReader(readerMsgCtx.full, readerMsgCtx.msg, readerMsgCtx.acct);
          const bodyEl = readerEl.querySelector('.em-text-body');
          if (bodyEl) bodyEl.scrollTop = bodyScroll;
        } else if (readerMode === 'empty') {
          showEmpty();
        }
        // 'loading'/'error' panes keep their verbatim text — nothing to
        // re-localise, and the pending load overwrites the pane on settle.
      } catch (error) {
        console.warn('[Email] Language change re-render failed:', error);
      }
    };
    typeof OS !== 'undefined' && OS.events?.on?.('languageChanged', localeHandler);
    // Un-register when the window closes (the WM runs state.cleanups) and
    // when this instance's lifecycle aborts — a second Email window re-runs
    // init(), whose __nbospEmailCleanup() aborts the previous instance, and
    // without the abort hook that dead instance's handler would keep
    // firing into its detached DOM.
    if (!Array.isArray(state.cleanups)) state.cleanups = [];
    state.cleanups.push(cleanupEmailApp);
    state.cleanups.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));
    appSignal.addEventListener('abort', () => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler), { once: true });

    // SYNC ENGINE + NOTIFICATIONS
    function scheduleSyncAll() {
      emailBg?.ensureBooted?.();
      if (emailBg?.setAccounts) {
        // Replace the previous onChange (if any) — never accumulate callbacks.
        emailBg.onChange = () => {
          if (lifecycle.signal.aborted) return;
          if (activeAcctId === 'all' || activeFolder === 'INBOX') {
            try { buildSidebar(); } catch (e) { logError('bg onChange', e); }
          }
        };
        emailBg.setAccounts(accounts);
      }
      // Clear any timers from a previous scheduleSyncAll call so we don't
      // double-fire after a re-save.
      for (const id of Object.keys(syncTimers)) {
        clearInterval(syncTimers[id]);
        delete syncTimers[id];
      }
      accounts.forEach(acct => {
        const mins = parseInt(acct.syncInterval, 10) || 0;
        if (!mins) return;
        syncTimers[acct.id] = setInterval(() => {
          // Skip the tick if the app has been torn down.
          if (lifecycle.signal.aborted) return;
          syncAccount(acct).catch(e => logError('sync ' + acct.id, e));
        }, mins * 60_000);
      });
    }

    async function syncAccount(acct) {
      await ensureConnected(acct);
      const d = await api('GET', '/messages', null, {
        folder: 'INBOX', page: 1, limit: 10,
      });
      const newUnread = (d.messages || []).filter(m => !m.seen);
      if (!newUnread.length) return;
      if (Notification.permission === 'granted') {
        new Notification(acct.name || _t('apps.email.notify.newMailTitle', { email: acct.email, count: newUnread.length }), {
          body: decodeEntities(newUnread[0].subject),
          icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
        });
      }
      notify(_t('apps.email.notify.newIn', { count: newUnread.length, account: acct.name || acct.email }));
      if (typeof OS !== 'undefined' && OS?.events?.emit) {
        OS.events.emit('mail:new', {
          accountId: acct.id,
          count: newUnread.length,
          subject: decodeEntities(newUnread[0].subject),
        });
        OS.events.emit('mail:updated', { accountId: acct.id, unreadCount: newUnread.length });
      }
      if (activeAcctId === acct.id && activeFolder === 'INBOX') loadMessages();
    }

    // requestPermission returns undefined in older Safari; wrap in
    // Promise.resolve so .catch is always safe.
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Promise.resolve(Notification.requestPermission()).catch(() => {});
    }

    // BOOTSTRAP
    function showMain() {
      setupScreen.hidden = true;
      mainEl.hidden = false;
      buildSidebar();
      loadMessages();
      showEmpty();
    }

    // Expose the resolved token for any other code on the page that needs it.
    window.__csrfToken = csrfToken;

    accounts = loadAccts();
    emailBg?.ensureBooted?.();

    if (!accounts.length) {
      // First run — show the setup wizard immediately.
      mainEl.hidden = false;
      buildSetup(null);
    } else {
      activeAcctId = accounts.length > 1 ? 'all' : accounts[0].id;
      // Show sidebar and structure without loading messages yet — credentials
      // are restored in the background below, then loadMessages fires.
      setupScreen.hidden = true;
      mainEl.hidden = false;
      buildSidebar();
      showEmpty();

      // Restore credentials in the background, then schedule syncs and load.
      // If restore fails we still attempt to load — ensureConnected will
      // handle a missing session by surfacing the 401 to the user.
      api('GET', '/restore')
        .then(restore => {
          if (restore?.restored) {
            console.log('[Email] Credentials auto-restored');
          }
          if (lifecycle.signal.aborted) return;
          scheduleSyncAll();
          loadMessages();
        })
        .catch(e => {
          if (e?.name === 'AbortError') return;
          console.warn('[Email] Auto-restore failed, messages may not load:', e?.message || e);
          if (lifecycle.signal.aborted) return;
          loadMessages();
        });
    }
  },
});

})();
