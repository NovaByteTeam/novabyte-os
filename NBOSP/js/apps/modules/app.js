;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.modules',
  name: 'Modules',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Hot-reload OS JS modules without restarting NovaByte OS',
  category: 'developer',
  devOnly: true,
  defaultSize: [600, 600],
  minSize: [420, 380],
  // Fetches arbitrary internal module paths and dynamically imports the
  // response — functionally equivalent to remote code execution against
  // the OS's own module tree. Treat this as high-trust, same tier as
  // net:internal + system:settings, not just system:info.
  init(content, state, options) {
    if (!window.AppDirs?.getAppDataPath('com.nbosp.modules', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.modules',
        hint: _t('apps.modules.guard.appDataMissing') + ' ' + _t('apps.modules.guard.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }

    if (!OS.settings.get('devMode')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', { heading: _t('apps.modules.guard.devModeRequired') }));
      content.appendChild(warn);
      return;
    }

    const root = createEl('nova-vstack', { className: 'nova-app', height: '100%', gap: 'normal', padding: '16' });
    content.appendChild(root);

    const desc = createEl('p', { className: 'nova-caption', textContent: _t('apps.modules.desc') });
    root.appendChild(desc);

    // Defaults kept as a starting point, but the list is now editable and
    // persisted — the original hardcoded array meant any module outside
    // this exact set of 8 paths couldn't be hot-reloaded from this app at
    // all. Scoped storage key, same pattern as devconsole's history (see
    // console.js) since there is no filesystem helper for small app
    // state — lsSave/localStorage is what calendar.js, contacts.js, etc.
    // actually use.
    // Config surfaces (module list + safety overrides) live in this app's
    // registry slice (HKNA/com.nbosp.modules/{list,safety} via NovaAppConfig);
    // the scoped localStorage keys are the pre-registry seeds and the
    // fail-soft fallbacks. The reload HISTORY stays on localStorage
    // deliberately — it stores whole file contents (bulk data, not config;
    // Windows keeps documents out of the registry too).
    const STORAGE_KEY = 'nbosp_modules_list';
    const SAFETY_KEY = 'nbosp_modules_safety';   // { [path]: 'safe' | 'unsafe' } manual overrides
    const HISTORY_KEY = 'nbosp_modules_history'; // { [path]: { prevCode, newCode, ts } } last reload only
    const MODULES_REG_SLICE = 'com.nbosp.modules';
    // base-utils.js was split into NovaLib libraries during the
    // The single flat-module row
    // becomes one row per library entry (reload uses dynamic import(), so
    // the ES-module entries re-execute and re-install their globals).
    const DEFAULT_MODULES = [
      { id: 'os.boot-state', path: 'js/libraries/os.boot-state/boot-state.js' },
      { id: 'os.shell-clock', path: 'js/libraries/os.shell-clock/shell-clock.js' },
      { id: 'os.system-recovery', path: 'js/libraries/os.system-recovery/system-recovery.js' },
      { id: 'os.autostart', path: 'js/libraries/os.autostart/autostart.js' },
      { id: 'os.home-launch', path: 'js/libraries/os.home-launch/home-launch.js' },
      { id: 'os.revocation-recovery', path: 'js/libraries/os.revocation-recovery/revocation-recovery.js' },
      { id: 'os.system-app-reconciliation', path: 'js/libraries/os.system-app-reconciliation/system-app-reconciliation.js' },
      { id: 'os.installed-app-loading', path: 'js/libraries/os.installed-app-loading/installed-app-loading.js' },
      { id: 'os.boot-orchestrator', path: 'js/libraries/os.boot-orchestrator/boot-orchestrator.js' },
      { id: 'wm', path: 'js/apps/shell-ui/wm.js' },
      { id: 'os.fs-memory-tree', path: 'js/libraries/os.fs-memory-tree/memory-tree.js' },
      { id: 'os.fs-quota', path: 'js/libraries/os.fs-quota/quota.js' },
      { id: 'os.fs-user-ownership', path: 'js/libraries/os.fs-user-ownership/user-ownership.js' },
      { id: 'os.fs-protection', path: 'js/libraries/os.fs-protection/protection.js' },
      { id: 'os.fs-file-operations', path: 'js/libraries/os.fs-file-operations/file-operations.js' },
      { id: 'os.fs-trash', path: 'js/libraries/os.fs-trash/trash.js' },
      { id: 'os.fs-search', path: 'js/libraries/os.fs-search/search.js' },
      { id: 'os.fs-native-backend', path: 'js/libraries/os.fs-native-backend/native-backend.js' },
      { id: 'os.fs-migration', path: 'js/libraries/os.fs-migration/migration.js' },
      { id: 'os.fs-import-export', path: 'js/libraries/os.fs-import-export/import-export.js' },
      { id: 'os.package-key-operations', path: 'js/libraries/os.package-key-operations/key-operations.js' },
      { id: 'os.package-integrity', path: 'js/libraries/os.package-integrity/integrity.js' },
      { id: 'os.package-validation', path: 'js/libraries/os.package-validation/validation.js' },
      { id: 'os.package-inspection', path: 'js/libraries/os.package-inspection/inspection.js' },
      { id: 'os.package-trust', path: 'js/libraries/os.package-trust/trust.js' },
      { id: 'os.package-content-scan', path: 'js/libraries/os.package-content-scan/content-scan.js' },
      { id: 'os.package-creation', path: 'js/libraries/os.package-creation/creation.js' },
      { id: 'os.library-resolution', path: 'js/libraries/os.library-resolution/library-resolution.js' },
      { id: 'os.package-install', path: 'js/libraries/os.package-install/install.js' },
      { id: 'os.app-registry-ownership', path: 'js/libraries/os.app-registry-ownership/ownership.js' },
      { id: 'os.app-registry-events', path: 'js/libraries/os.app-registry-events/events.js' },
      { id: 'os.app-registry-state', path: 'js/libraries/os.app-registry-state/state.js' },
      { id: 'os.app-registration', path: 'js/libraries/os.app-registration/registration.js' },
      { id: 'os.app-launch', path: 'js/libraries/os.app-launch/launch.js' },
      { id: 'os.registry-paths', path: 'js/libraries/os.registry-paths/paths.js' },
      { id: 'os.registry-storage', path: 'js/libraries/os.registry-storage/storage.js' },
      { id: 'os.registry-events', path: 'js/libraries/os.registry-events/events.js' },
      { id: 'os.registry-transactions', path: 'js/libraries/os.registry-transactions/transactions.js' },
      { id: 'os.registry-keys', path: 'js/libraries/os.registry-keys/keys.js' },
      { id: 'os.registry-values', path: 'js/libraries/os.registry-values/values.js' },
      { id: 'os.registry-acl', path: 'js/libraries/os.registry-acl/acl.js' },
      { id: 'os.registry-settings-bridge', path: 'js/libraries/os.registry-settings-bridge/settings-bridge.js' },
      { id: 'os.registry-user-hives', path: 'js/libraries/os.registry-user-hives/user-hives.js' },
      { id: 'os.app-permission-manager', path: 'js/libraries/os.app-permission-manager/app-permission-manager.js' },
      { id: 'os.root-broker', path: 'js/libraries/os.root-broker/root-broker.js' },
      { id: 'os.system-fetch', path: 'js/libraries/os.system-fetch/system-fetch.js' },
      { id: 'os.init', path: 'js/libraries/os.init/init.js' },
      { id: 'os.trust-store', path: 'js/libraries/os.trust-store/trust-store.js' },
      { id: 'os.unrestricted-gate', path: 'js/libraries/os.unrestricted-gate/unrestricted-gate.js' },
      { id: 'os.nova-app-launcher', path: 'js/libraries/os.nova-app-launcher/nova-app-launcher.js' },
      { id: 'os.app-permissions-bootstrap', path: 'js/libraries/os.app-permissions-bootstrap/app-permissions-bootstrap.js' },
      { id: 'os.app-scheduler', path: 'js/libraries/os.app-scheduler/app-scheduler.js' },
      { id: 'os.system-service-loader', path: 'js/libraries/os.system-service-loader/system-service-loader.js' },
      { id: 'system-events', path: 'js/apps/system-events/service.js' },
      { id: 'debug-overlay', path: 'js/apps/debug-overlay/service.js' },
      { id: 'os.text-safety', path: 'js/libraries/os.text-safety/text-safety.js' },
      { id: 'os.arithmetic', path: 'js/libraries/os.arithmetic/arithmetic.js' },
      { id: 'os.browser-detection', path: 'js/libraries/os.browser-detection/browser-detection.js' },
      { id: 'os.byte-format', path: 'js/libraries/os.byte-format/byte-format.js' },
      { id: 'os.date-time-format', path: 'js/libraries/os.date-time-format/date-time-format.js' },
      { id: 'os.async', path: 'js/libraries/os.async/async.js' },
      { id: 'os.storage-compat', path: 'js/libraries/os.storage-compat/storage-compat.js' },
      { id: 'os.dom-elements', path: 'js/libraries/os.dom-elements/dom-elements.js' },
      { id: 'os.image-error-ui', path: 'js/libraries/os.image-error-ui/image-error-ui.js' },
      { id: 'os.icons', path: 'js/libraries/os.icons/icons.js' },
      { id: 'os.select-popup', path: 'js/libraries/os.select-popup/select-popup.js' },
      { id: 'os.element-contrast', path: 'js/libraries/os.element-contrast/element-contrast.js' },
      { id: 'os.ids', path: 'js/libraries/os.ids/ids.js' },
      { id: 'os.worker-filesystem', path: 'js/libraries/os.worker-filesystem/worker-filesystem.js' },
      { id: 'os.worker-search', path: 'js/libraries/os.worker-search/worker-search.js' },
      { id: 'os.worker-crypto', path: 'js/libraries/os.worker-crypto/worker-crypto.js' },
      { id: 'os.worker-factory', path: 'js/libraries/os.worker-factory/worker-factory.js' },
      { id: 'os.sandbox-permissions', path: 'js/libraries/os.sandbox-permissions/permissions.js' },
      { id: 'os.root-audit', path: 'js/libraries/os.root-audit/root-audit.js' },
      { id: 'os.sandbox-ipc', path: 'js/libraries/os.sandbox-ipc/ipc.js' },
      { id: 'os.sandbox-network', path: 'js/libraries/os.sandbox-network/network.js' },
      { id: 'os.sandbox-vpn', path: 'js/libraries/os.sandbox-vpn/vpn.js' },
      { id: 'os.sandbox-storage', path: 'js/libraries/os.sandbox-storage/storage.js' },
      { id: 'os.sandbox-webview', path: 'js/libraries/os.sandbox-webview/webview.js' },
      { id: 'os.sandbox-lifecycle', path: 'js/libraries/os.sandbox-lifecycle/lifecycle.js' },
      { id: 'os.popup-coordinator', path: 'js/libraries/os.popup-coordinator/popup-coordinator.js' },
      { id: 'os.connectivity', path: 'js/libraries/os.connectivity/connectivity.js' },
      { id: 'os.factory-reset', path: 'js/libraries/os.factory-reset/factory-reset.js' },
      { id: 'os.multiuser-migration', path: 'js/libraries/os.multiuser-migration/multiuser-migration.js' },
      { id: 'os.nova-reg-file', path: 'js/libraries/os.nova-reg-file/nova-reg-file.js' },
      { id: 'os.nova-reg-cli', path: 'js/libraries/os.nova-reg-cli/nova-reg-cli.js' },
      { id: 'os.settings-shim', path: 'js/libraries/os.settings-shim/settings-shim.js' },
      { id: 'os.registry-prefs', path: 'js/libraries/os.registry-prefs/registry-prefs.js' },
      { id: 'os.registry-system-state', path: 'js/libraries/os.registry-system-state/registry-system-state.js' },
      { id: 'os.registry-boot-state', path: 'js/libraries/os.registry-boot-state/registry-boot-state.js' },
      { id: 'os.app-config', path: 'js/libraries/os.app-config/app-config.js' },
      { id: 'os.frame-security', path: 'js/libraries/os.frame-security/frame-security.js' },
      { id: 'os.user-scope', path: 'js/libraries/os.user-scope/user-scope.js' },
      { id: 'os.app-ownership', path: 'js/libraries/os.app-ownership/app-ownership.js' },
      { id: 'os.kernel', path: 'js/libraries/os.kernel/kernel.js' },
      { id: 'os.i18n', path: 'js/libraries/os.i18n/i18n.js' },
      { id: 'os.nxf', path: 'js/libraries/os.nxf/nxf.js' },
      { id: 'os.package-signing', path: 'js/libraries/os.package-signing/package-signing.js' },
      { id: 'os.library-package', path: 'js/libraries/os.library-package/library-package.js' },
      { id: 'os.nova-app-package-store', path: 'js/libraries/os.nova-app-package-store/nova-app-package-store.js' },
      { id: 'os.app-id-aliases', path: 'js/libraries/os.app-id-aliases/app-id-aliases.js' },
      { id: 'os.app-secrets', path: 'js/libraries/os.app-secrets/app-secrets.js' },
      { id: 'os.nova-package-watcher', path: 'js/libraries/os.nova-package-watcher/nova-package-watcher.js' },
    ];
    const LEGACY_DEBUG_OVERLAY_PATH = 'js/core/utils/debug-overlay.js';
    const DEBUG_OVERLAY_PATH = 'js/apps/debug-overlay/service.js';

    function loadJSON(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        const val = raw ? JSON.parse(raw) : null;
        return val ?? fallback;
      } catch {
        return fallback;
      }
    }
    function saveJSON(key, val) {
      try {
        if (typeof lsSave === 'function') lsSave(key, val);
        else localStorage.setItem(key, JSON.stringify(val));
      } catch {
        // Best-effort — same degrade-silently pattern used elsewhere for
        // storage failures (quota, private mode, etc).
      }
    }

    let modules = loadJSON(STORAGE_KEY, null);
    if (typeof window !== 'undefined' && window.NovaAppConfig) {
      try {
        const stored = window.NovaAppConfig.get(MODULES_REG_SLICE, 'list', { legacyKey: STORAGE_KEY, fallback: null });
        if (Array.isArray(stored) && stored.length) modules = stored;
      } catch { /* fall back to the localStorage read above */ }
    }
    if (!Array.isArray(modules) || !modules.length) modules = DEFAULT_MODULES.slice();
    let modulesPathMigrated = false;
    modules = modules.map(module => {
      if (module?.path !== LEGACY_DEBUG_OVERLAY_PATH) return module;
      modulesPathMigrated = true;
      return { ...module, path: DEBUG_OVERLAY_PATH };
    });

    // Manual safe/unsafe overrides, keyed by path. Auto-detection (see
    // isDangerous below) is a heuristic and can be wrong in both
    // directions — a module might assign window.X without being a
    // singleton other code depends on, or might be dangerous via some
    // other pattern the heuristic doesn't catch. This lets the user
    // correct it per-module instead of being stuck with the guess.
    let safety = loadJSON(SAFETY_KEY, {});
    if (typeof window !== 'undefined' && window.NovaAppConfig) {
      try {
        const stored = window.NovaAppConfig.get(MODULES_REG_SLICE, 'safety', { legacyKey: SAFETY_KEY, fallback: null });
        if (stored && typeof stored === 'object' && !Array.isArray(stored)) safety = stored;
      } catch { /* fall back to the localStorage read above */ }
    }

    // Last reload only, keyed by path — { prevCode, newCode, ts }.
    // Backs both the diff view and undo. Deliberately not a full history
    // stack: unbounded growth of full file contents in localStorage would
    // risk hitting quota fast, and "undo the last reload" covers the
    // actual use case (a reload just made something worse).
    let reloadHistory = loadJSON(HISTORY_KEY, {});

    function saveModules() {
      saveJSON(STORAGE_KEY, modules); // seed + fallback
      if (typeof window !== 'undefined' && window.NovaAppConfig) {
        try { window.NovaAppConfig.set(MODULES_REG_SLICE, 'list', modules, { legacyKey: STORAGE_KEY }); } catch { /* best-effort */ }
      }
    }
    function saveSafety() {
      saveJSON(SAFETY_KEY, safety); // seed + fallback
      if (typeof window !== 'undefined' && window.NovaAppConfig) {
        try { window.NovaAppConfig.set(MODULES_REG_SLICE, 'safety', safety, { legacyKey: SAFETY_KEY }); } catch { /* best-effort */ }
      }
    }
    function saveHistory() { saveJSON(HISTORY_KEY, reloadHistory); }
    function migratePathKey(record) {
      if (!record || typeof record !== 'object' ||
          !Object.prototype.hasOwnProperty.call(record, LEGACY_DEBUG_OVERLAY_PATH)) {
        return false;
      }
      if (!Object.prototype.hasOwnProperty.call(record, DEBUG_OVERLAY_PATH)) {
        record[DEBUG_OVERLAY_PATH] = record[LEGACY_DEBUG_OVERLAY_PATH];
      }
      delete record[LEGACY_DEBUG_OVERLAY_PATH];
      return true;
    }

    if (modulesPathMigrated) saveModules();
    if (migratePathKey(safety)) saveSafety();
    if (migratePathKey(reloadHistory)) saveHistory();

    // Heuristic for "this module owns state other live code depends on
    // and reloading it can desync the UI" — e.g. wm.js's
    // `const WM = window.WM = (() => {...})()`. Re-running that
    // reassigns window.WM to a fresh object with no memory of currently
    // open windows, which is what caused the blank-content bug earlier.
    // Deliberately conservative (regex, not a parser) — false positives
    // (flagging something harmless) just cost one extra confirm click;
    // false negatives (missing a real singleton) are the worse failure
    // mode, so the manual override exists specifically to patch those.
    function autoDetectDangerous(code) {
      return /^\s*(?:const|let|var)\s+\w+\s*=\s*window\.\w+\s*=\s*\(\s*\(\s*\)\s*=>\s*\{/m.test(code)
          || /^\s*window\.\w+\s*=\s*\(\s*\(\s*\)\s*=>\s*\{/m.test(code)
          || /^\s*window\.\w+\s*=\s*\{/m.test(code);
    }
    function isDangerous(mod, code) {
      const override = safety[mod.path];
      if (override === 'safe') return false;
      if (override === 'unsafe') return true;
      return autoDetectDangerous(code);
    }


    // AbortController for the per-row click listeners below plus the
    // add-module form and reload-all button — same pattern as console.js
    // and inspector.js. state.cleanups.push is the real teardown hook the
    // window manager honors (confirmed against wm.js).
    const ac = new AbortController();
    state.cleanups.push(() => ac.abort());

    const toolbar = createEl('nova-hstack', { wrap: 'nowrap', className: 'modules-toolbar', gap: '8' });
    const reloadAllBtn = createEl('nova-button', { textContent: _t('apps.modules.toolbar.reloadAll') });
    const filterInput = createEl('nova-text-field', {
      placeholder: _t('apps.modules.toolbar.filterPlaceholder'),
      'aria-label': _t('apps.modules.toolbar.filterPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false',
    });
    // A stack grows where a control alone cannot; the field fills it.
    const filterWrap = createEl('nova-vstack', { expand: true });
    filterWrap.appendChild(filterInput);
    toolbar.append(reloadAllBtn, filterWrap);
    root.appendChild(toolbar);

    const reloadSummaryEl = createEl('div', { className: 'nova-caption modules-status modules-summary', role: 'status' });
    function setTone(element, tone) {
      if (tone) element.dataset.tone = tone;
      else delete element.dataset.tone;
    }

    const list = createEl('nova-scroll', { className: 'modules-list', axis: 'vertical', expand: true });
    root.appendChild(list);

    const addRow = createEl('nova-hstack', { wrap: 'nowrap', className: 'modules-add', gap: '8' });
    const idInput = createEl('nova-text-field', {
      placeholder: _t('apps.modules.form.idPlaceholder'),
      'aria-label': _t('apps.modules.form.idPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const idWrap = createEl('nova-vstack', { width: '12rem' });
    idWrap.appendChild(idInput);
    const pathInput = createEl('nova-text-field', {
      placeholder: _t('apps.modules.form.pathPlaceholder'),
      'aria-label': _t('apps.modules.form.pathPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const pathWrap = createEl('nova-vstack', { expand: true });
    pathWrap.appendChild(pathInput);
    const addBtn = createEl('nova-button', { variant: 'primary', textContent: _t('apps.modules.form.add') });
    addRow.append(idWrap, pathWrap, addBtn);
    root.appendChild(addRow);

    // Export/import only the module list ({id, path}[]) — not safety
    // overrides or reload history, which are per-installation debugging
    // state. Both directions use the in-OS file dialogs.
    const ioRow = createEl('nova-hstack', { wrap: 'nowrap', className: 'modules-io', gap: '8' });
    const exportBtn = createEl('nova-button', { textContent: _t('apps.modules.io.exportList') });
    const importBtn = createEl('nova-button', { textContent: _t('apps.modules.io.importList') });
    ioRow.append(exportBtn, importBtn, reloadSummaryEl);
    root.appendChild(ioRow);

    exportBtn.addEventListener('click', async () => {
      try {
        const destination = await SystemDialogs.saveContent({
          title: _t('apps.modules.io.exportList'),
          suggestedName: 'nbosp-modules-list-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json',
          accept: '.json',
        }, JSON.stringify(modules, null, 2));
        if (destination) {
          reloadSummaryEl.textContent = destination.path;
          setTone(reloadSummaryEl, null);
        }
      } catch (error) {
        console.error('[Modules] Export failed:', error);
        reloadSummaryEl.textContent = error.message;
        setTone(reloadSummaryEl, 'danger');
      }
    }, { signal: ac.signal });

    importBtn.addEventListener('click', async () => {
      const file = await SystemDialogs.open({
        title: _t('apps.modules.io.importDialogTitle'),
        accept: '.json',
        filter: (name, isDir) => isDir || name.toLowerCase().endsWith('.json'),
      });
      if (!file) return;
      try {
        const text = typeof file.content === 'string' ? file.content : file.content.toString('utf8');
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed)) throw new Error(_t('apps.modules.io.importNotArray'));
        // Validate shape before trusting it — a malformed import (missing
        // id/path, wrong types) would otherwise silently corrupt the list
        // and only surface as confusing errors much later when rendering
        // or reloading a broken entry.
        const valid = parsed.every(m => m && typeof m.id === 'string' && typeof m.path === 'string');
        if (!valid) throw new Error(_t('apps.modules.io.importInvalidEntries'));

        // Merge by path (dedupe), imported entries win on conflict — matches
        // "import" intent (bring in a list) rather than silently discarding
        // anything that collides with what's already there.
        const byPath = new Map(modules.map(m => [m.path, m]));
        parsed.forEach(m => byPath.set(m.path, { id: m.id, path: m.path }));
        modules = [...byPath.values()];
        saveModules();
        render();
      } catch (e) {
        // Inline error next to the buttons rather than a blocking alert —
        // consistent with the rest of this app's no-modal-dialogs approach.
        reloadSummaryEl.textContent = _t('apps.modules.io.importFailed', { message: e.message });
        setTone(reloadSummaryEl, 'danger');
      }
    }, { signal: ac.signal });

    // ── Live code editor (2026-11-16) ────────────────────────────────
    // The module list was reload-only: you could re-import whatever the dev
    // server currently served, but editing meant leaving the OS for an
    // external editor and coming back. The editor makes the loop entirely
    // in-app: load the current source into a textarea, write it back to the
    // physical file (trusted host + dev-mode gated), then hot-reload it with
    // the same reloadOne() pipeline the Reload button uses — the new code is
    // running AND persisted before the editor even closes.
    function hostCanEditModuleFiles() {
      try {
        return typeof require === 'function' && typeof process !== 'undefined' && typeof process.cwd === 'function';
      } catch (_) { return false; }
    }

    // The install under /opt is read-only for the user, so edits are written
    // to an override folder that the server serves ahead of the shipped files
    // (server/core/module-overrides.js builds the same path).
    function moduleOverrideRoot() {
      const pathMod = require('path');
      return process.env.NOVABYTE_MODULE_OVERRIDES_DIR
        ? pathMod.resolve(process.env.NOVABYTE_MODULE_OVERRIDES_DIR)
        : pathMod.join(require('os').homedir(), '.local', 'share', 'novabyte', 'module-overrides');
    }

    function resolveModuleFile(modulePath) {
      const pathMod = require('path');
      const root = moduleOverrideRoot();
      // Module paths are served-rooted ("js/core/..."): strip the leading
      // slash and refuse anything the server wouldn't serve from the overlay.
      const rel = String(modulePath).replace(/^\/+/, '');
      if (!/^js\/.+\.m?js$/.test(rel)) {
        throw new Error('Only .js modules under js/ can be edited');
      }
      const target = pathMod.resolve(root, rel);
      if (!target.startsWith(root + pathMod.sep)) {
        throw new Error('Module path escapes the override folder');
      }
      return target;
    }

    function writeModuleFile(mod, code) {
      const fs = require('fs');
      const target = resolveModuleFile(mod.path);
      fs.mkdirSync(require('path').dirname(target), { recursive: true });
      fs.writeFileSync(target, code, 'utf8');
    }

    let editorEl = null;
    let editorState = null; // { mod, textarea, status, loadedCode }

    function closeEditor() {
      editorEl?.remove();
      editorEl = null;
      editorState = null;
      desc.hidden = false;
      toolbar.hidden = false;
      list.hidden = false;
      addRow.hidden = false;
      ioRow.hidden = false;
      render();
    }

    async function openEditor(mod) {
      editorEl?.remove();
      let code;
      try {
        const res = await fetch('/' + mod.path + '?t=' + Date.now());
        if (!res.ok) throw new Error(_t('apps.modules.editor.fetchFailed', { path: mod.path, status: res.status }));
        code = await res.text();
      } catch (e) {
        reloadSummaryEl.textContent = e.message;
        setTone(reloadSummaryEl, 'danger');
        return;
      }

      desc.hidden = true;
      toolbar.hidden = true;
      list.hidden = true;
      addRow.hidden = true;
      ioRow.hidden = true;

      editorEl = createEl('nova-vstack', { className: 'modules-editor', expand: true, gap: '8' });
      editorEl.dataset.moduleEditor = mod.path;

      const head = createEl('nova-hstack', { wrap: 'nowrap', gap: '8' });
      const titleWrap = createEl('nova-vstack', { gap: '2', 'min-width': '0' });
      titleWrap.appendChild(createEl('strong', { textContent: _t('apps.modules.editor.title', { id: mod.id }) }));
      titleWrap.appendChild(createEl('div', { className: 'nova-caption modules-path', textContent: mod.path }));
      const metaEl = createEl('span', { className: 'nova-caption' });
      const backBtn = createEl('nova-button', { textContent: _t('apps.modules.editor.back') });
      backBtn.addEventListener('click', closeEditor, { signal: ac.signal });
      head.append(titleWrap, createEl('nova-spacer'), metaEl, backBtn);
      editorEl.appendChild(head);

      const textarea = createEl('textarea', {
        spellcheck: 'false',
        'aria-label': _t('apps.modules.editor.title', { id: mod.id }),
      });
      // The code is the editor's own content; only the frame around it is the kit's.
      textarea.classList.add('nova-textarea', 'modules-editor-code');
      textarea.value = code;
      // Tab inserts two spaces instead of leaving the editor — editing with
      // a keyboard shouldn't cost you focus.
      textarea.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') return;
        event.preventDefault();
        const { selectionStart: s, selectionEnd: e } = textarea;
        textarea.setRangeText('  ', s, e, 'end');
      }, { signal: ac.signal });
      editorEl.appendChild(textarea);

      const statusEl = createEl('div', { className: 'nova-caption modules-status', role: 'status' });
      const refreshMeta = () => {
        const lines = textarea.value.split('\n').length;
        const dirty = textarea.value !== editorState.loadedCode;
        metaEl.textContent = dirty ? _t('apps.modules.editor.unsaved') : '';
        statusEl.textContent = _t('apps.modules.editor.lines', { count: lines });
        setTone(statusEl, null);
      };
      textarea.addEventListener('input', refreshMeta, { signal: ac.signal });

      const btnRow = createEl('nova-hstack', { wrap: 'nowrap', gap: '8' });
      const saveBtn = createEl('nova-button', {
        variant: 'primary',
        textContent: _t('apps.modules.editor.save'),
        'aria-label': _t('apps.modules.editor.save'),
      });
      saveBtn.dataset.role = 'save';
      saveBtn.addEventListener('click', async () => {
        const editedCode = textarea.value;
        if (!editedCode.trim()) {
          statusEl.textContent = _t('apps.modules.editor.emptyRefused');
          setTone(statusEl, 'danger');
          return;
        }
        try {
          writeModuleFile(mod, editedCode);
        } catch (e) {
          statusEl.textContent = _t('apps.modules.editor.saveFailed', { message: e.message });
          setTone(statusEl, 'danger');
          return;
        }
        // Re-fetch + re-import through the standard reload pipeline: the
        // file on disk now holds the edit, so reloadOne() reads exactly what
        // was saved, the danger check still applies, and the diff/undo row
        // gets honest prev/new codes.
        const result = await reloadOne(mod, saveBtn);
        if (result.ok) {
          editorState.loadedCode = editedCode;
          refreshMeta();
          statusEl.textContent = _t('apps.modules.editor.saved');
          setTone(statusEl, 'success');
        } else if (!result.cancelled) {
          statusEl.textContent = _t('apps.modules.editor.saveFailed', { message: result.error || '' });
          setTone(statusEl, 'danger');
        }
      }, { signal: ac.signal });
      btnRow.appendChild(saveBtn);
      editorEl.appendChild(btnRow);
      editorEl.appendChild(statusEl);

      // Insert where the list sat so the editor owns the main column.
      root.insertBefore(editorEl, addRow);
      editorState = { mod, textarea, status: statusEl, loadedCode: code };
      refreshMeta();
      textarea.focus();
    }

    // The kit dialog asks the question; closing it any other way than
    // "Reload anyway" counts as cancelling.
    function confirmDanger(mod) {
      return new Promise((resolve) => {
        const modal = createEl('nova-modal', { heading: _t('apps.modules.confirm.title', { id: mod.id }) });
        const finish = (proceed) => {
          modal.open = false;
          modal.remove();
          resolve(proceed);
        };
        const btnRow = createEl('nova-hstack', { wrap: 'nowrap', gap: '8', justify: 'end' });
        const cancelBtn = createEl('nova-button', { textContent: _t('common.cancel') });
        const proceedBtn = createEl('nova-button', { variant: 'danger', textContent: _t('apps.modules.confirm.reloadAnyway') });
        cancelBtn.addEventListener('click', () => finish(false), { signal: ac.signal });
        proceedBtn.addEventListener('click', () => finish(true), { signal: ac.signal });
        modal.addEventListener('close', () => finish(false), { signal: ac.signal });
        btnRow.append(cancelBtn, proceedBtn);
        modal.append(createEl('p', { textContent: _t('apps.modules.confirm.body') }), btnRow);
        content.appendChild(modal);
        modal.open = true;
      });
    }

    // skipDangerCheck: used by undo's "re-import previous version" path —
    // re-importing code the user already had running isn't a new risk
    // decision, it's reverting one they already made.
    async function reloadOne(mod, btn, { skipDangerCheck = false, codeOverride = null } = {}) {
      const prevText = btn.textContent === '✓' ? _t('apps.modules.row.reload') : btn.textContent;
      btn.setAttribute('busy', '');
      try {
        let code;
        if (codeOverride !== null) {
          code = codeOverride;
        } else {
          const url = '/' + mod.path + '?t=' + Date.now();
          const res = await fetch(url);
          if (!res.ok) throw new Error(_t('apps.modules.reload.httpError', { status: res.status, path: mod.path }));
          code = await res.text();
        }

        if (!skipDangerCheck && isDangerous(mod, code)) {
          const proceed = await confirmDanger(mod);
          if (!proceed) {
            btn.removeAttribute('busy');
            return { ok: false, cancelled: true };
          }
        }

        const prevEntry = reloadHistory[mod.path];
        const prevCode = codeOverride !== null ? (prevEntry?.prevCode ?? null) : (prevEntry?.newCode ?? null);

        // Real root cause (confirmed via browser console, not guessed):
        // this was never a blob-vs-data URL scheme-support issue. The
        // server's CSP (server/middleware.js, helmet's scriptSrcElem
        // directive) simply never included blob: or data: — even though
        // workerSrc and frameSrc both already allowed blob: for their
        // respective content types, scriptSrcElem was never extended to
        // match. Fixed at the source by adding blob: to scriptSrcElem;
        // reverted here to blob: (no base64/percent-encoding overhead)
        // now that the policy actually permits it.
        const blob = new Blob([code], { type: 'application/javascript' });
        const blobUrl = URL.createObjectURL(blob);
        // __novaModulesImport is a documented test/host seam: environments
        // without a native dynamic import (JSDOM test realms) can observe
        // the re-import without a module loader. Everything else uses the
        // real import().
        const dynamicImport = typeof window.__novaModulesImport === 'function'
          ? window.__novaModulesImport
          : (url) => import(url);
        try {
          await dynamicImport(blobUrl);
        } finally {
          // Safe to revoke right after import() resolves/rejects — by then
          // the module's been fetched and its top-level code has already
          // run (or thrown), so the blob URL has nothing left to serve.
          URL.revokeObjectURL(blobUrl);
        }

        reloadHistory[mod.path] = { prevCode, newCode: code, ts: Date.now() };
        saveHistory();

        // reloadOne re-executes registerApp() for app modules, which
        // updates APP_REGISTRY/OS.apps immediately — but the launchpad and
        // taskbar are memoized views that only rebuild when explicitly
        // asked to (renderLaunchpad diffs a signature string; it won't
        // pick up the change until toggled). Without this, a reloaded
        // app's new name/icon silently doesn't show until the user closes
        // and reopens the launchpad, which looks exactly like "reload had
        // no effect" even though the registry itself updated correctly.
        try {
          if (typeof renderLaunchpad === 'function') renderLaunchpad();
        } catch { /* best-effort refresh, not a reload failure */ }
        try {
          if (typeof WM !== 'undefined' && WM.updateTaskbar) WM.updateTaskbar();
        } catch { /* best-effort refresh, not a reload failure */ }

        btn.removeAttribute('busy');
        btn.textContent = '✓';
        btn.title = '';
        // render() replaces the row, so the tick has to be part of what it draws.
        justReloaded.add(mod.path);
        render();
        setTimeout(() => {
          justReloaded.delete(mod.path);
          const current = list.querySelector(`[data-mod-path="${CSS.escape(mod.path)}"] [data-role="reload"]`);
          if (current) current.textContent = _t('apps.modules.row.reload');
        }, 1500);
        return { ok: true };
      } catch (e) {
        btn.removeAttribute('busy');
        btn.textContent = '✗';
        btn.invalid = true;
        // Surface the actual error instead of just a red X — hovering
        // shows what broke (bad path, syntax error, import failure, etc),
        // which the original silently discarded.
        btn.title = e.message;
        return { ok: false, error: e.message };
      } finally {
        setTimeout(() => {
          // render() may have replaced this row already; putting a detached
          // button back is harmless.
          btn.textContent = prevText;
          btn.invalid = false;
        }, 1500);
      }
    }

    // Line-count diff summary — not a real diff algorithm (no LCS/Myers),
    // deliberately: this is a quick "did anything actually change, and
    // roughly how much" indicator for a small UI row, not a code review
    // tool. Counting differing lines by position is O(n) and good enough
    // for that; a real diff view would be a much bigger feature on its own.
    function diffSummary(prevCode, newCode) {
      if (prevCode === null || prevCode === undefined) return null;
      if (prevCode === newCode) return _t('apps.modules.diff.noChanges');
      const a = prevCode.split('\n');
      const b = newCode.split('\n');
      const max = Math.max(a.length, b.length);
      let changed = 0;
      for (let i = 0; i < max; i++) if (a[i] !== b[i]) changed++;
      const delta = b.length - a.length;
      const deltaStr = delta === 0 ? '' : (delta > 0 ? _t('apps.modules.diff.linesAdded', { count: delta }) : _t('apps.modules.diff.linesRemoved', { count: delta }));
      return _t('apps.modules.diff.linesChanged', { count: changed, s: changed === 1 ? '' : 's' }) + deltaStr;
    }

    let filterValue = '';
    const justReloaded = new Set();

    function render() {
      list.replaceChildren();
      const q = filterValue.trim().toLowerCase();
      // Filter by real index (not filtered position) so removeBtn's
      // modules.splice(idx, 1) below still targets the correct underlying
      // entry regardless of what's currently hidden by the filter.
      const visible = modules
        .map((mod, idx) => ({ mod, idx }))
        .filter(({ mod }) => !q || mod.id.toLowerCase().includes(q) || mod.path.toLowerCase().includes(q));

      const group = createEl('nova-group', { className: 'modules-rows' });
      visible.forEach(({ mod, idx }) => {
        const row = createEl('nova-row', { className: 'modules-row' });
        row.dataset.modPath = mod.path;
        // One column per row: the identity and actions on top, the reload
        // history underneath across the whole row.
        const body = createEl('nova-vstack', { className: 'modules-body', expand: true, gap: '4' });
        const topLine = createEl('nova-hstack', { wrap: 'nowrap', gap: '8' });
        const info = createEl('nova-vstack', { className: 'modules-info', gap: '2', expand: true });
        const idLine = createEl('nova-hstack', { wrap: 'wrap', gap: '6' });
        idLine.appendChild(createEl('strong', { textContent: mod.id }));

        // Safety badge — reflects the manual override if set, otherwise
        // the auto-detected guess against whatever content we last saw
        // for this path (falls back to "unknown" until first fetched,
        // since we don't have code to inspect before that).
        const knownCode = reloadHistory[mod.path]?.newCode ?? null;
        const override = safety[mod.path];
        const dangerGuess = override ? override === 'unsafe' : (knownCode !== null ? autoDetectDangerous(knownCode) : null);
        // The badge has three looks and the kit colours only danger and
        // neutral; the safe tint is the app's, from the success token.
        const badge = createEl('nova-badge', {
          className: dangerGuess === false ? 'modules-badge-safe' : null,
          variant: dangerGuess === null ? 'neutral' : dangerGuess ? 'danger' : null,
          role: 'button',
          tabindex: '0',
          textContent: dangerGuess === null ? _t('apps.modules.badge.unknown') : (dangerGuess ? _t('apps.modules.badge.stateful') : _t('apps.modules.badge.safe')),
          title: override
            ? _t('apps.modules.badge.manuallyMarked', { state: override })
            : (dangerGuess === null ? _t('apps.modules.badge.notYetFetched') : _t('apps.modules.badge.autoDetected')),
        });
        const cycleSafety = () => {
          // Cycle: auto -> forced-safe -> forced-unsafe -> auto
          if (!override) safety[mod.path] = 'safe';
          else if (override === 'safe') safety[mod.path] = 'unsafe';
          else delete safety[mod.path];
          saveSafety();
          render();
        };
        badge.addEventListener('click', cycleSafety, { signal: ac.signal });
        badge.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            cycleSafety();
          }
        }, { signal: ac.signal });
        idLine.appendChild(badge);
        info.appendChild(idLine);
        info.appendChild(createEl('div', { className: 'nova-caption modules-path', textContent: mod.path, title: mod.path }));

        const btns = createEl('nova-hstack', { className: 'modules-actions', fixed: true, gap: '6' });
        const btn = createEl('nova-button', { variant: 'primary', textContent: justReloaded.has(mod.path) ? '✓' : _t('apps.modules.row.reload') });
        btn.dataset.role = 'reload';
        btn.addEventListener('click', () => reloadOne(mod, btn), { signal: ac.signal });
        btns.appendChild(btn);

        // Live editing — only offered on hosts that can write the source
        // tree (NW.js trusted host); the web build keeps the reload-only UI.
        if (hostCanEditModuleFiles()) {
          const editBtn = createEl('nova-button', {
            textContent: _t('apps.modules.editor.open'),
            title: _t('apps.modules.editor.openTitle'),
          });
          editBtn.dataset.role = 'edit';
          editBtn.addEventListener('click', () => openEditor(mod), { signal: ac.signal });
          btns.appendChild(editBtn);
        }

        const removeBtn = createEl('nova-button', { 'aria-label': _t('apps.modules.row.removeTitle'), title: _t('apps.modules.row.removeTitle') });
        removeBtn.innerHTML = svgIcon('x', 14);
        removeBtn.addEventListener('click', () => {
          modules.splice(idx, 1);
          saveModules();
          render();
        }, { signal: ac.signal });
        btns.appendChild(removeBtn);

        topLine.append(info, btns);
        body.appendChild(topLine);

        // Diff + undo row — only shown once we have a reload on record
        // for this path.
        const hist = reloadHistory[mod.path];
        if (hist) {
          const metaLine = createEl('nova-hstack', { wrap: 'wrap', className: 'modules-history', gap: '6' });
          const summary = diffSummary(hist.prevCode, hist.newCode);
          metaLine.appendChild(createEl('span', {
            className: 'nova-caption',
            textContent: summary ? _t('apps.modules.row.lastReload', { summary, time: new Date(hist.ts).toLocaleTimeString() }) : _t('apps.modules.row.reloaded', { time: new Date(hist.ts).toLocaleTimeString() }),
          }));

          if (hist.prevCode !== null && hist.prevCode !== undefined && hist.prevCode !== hist.newCode) {
            const undoRow = createEl('nova-hstack', { wrap: 'wrap', gap: '6' });
            const undoBtn = createEl('nova-button', {
              textContent: _t('apps.modules.row.undo'),
              title: _t('apps.modules.row.undoTitle'),
            });
            undoBtn.addEventListener('click', () => {
              reloadOne(mod, btn, { skipDangerCheck: true, codeOverride: hist.prevCode });
            }, { signal: ac.signal });
            undoRow.appendChild(undoBtn);

            const fullReloadBtn = createEl('nova-button', {
              textContent: _t('apps.modules.row.fullReload'),
              title: _t('apps.modules.row.fullReloadTitle'),
            });
            fullReloadBtn.addEventListener('click', () => location.reload(), { signal: ac.signal });
            undoRow.appendChild(fullReloadBtn);

            metaLine.appendChild(undoRow);
          }
          body.appendChild(metaLine);
        }

        row.appendChild(body);
        group.appendChild(row);
      });

      if (!visible.length) {
        list.appendChild(createEl('nova-empty-state', { heading: modules.length ? _t('apps.modules.list.noMatch') : _t('apps.modules.list.empty') }));
      } else {
        list.appendChild(group);
      }
    }

    filterInput.addEventListener('input', () => {
      filterValue = filterInput.value;
      render();
    }, { signal: ac.signal });

    addBtn.addEventListener('click', () => {
      const id = idInput.value.trim();
      const path = pathInput.value.trim();
      if (!id || !path) return;
      modules.push({ id, path });
      saveModules();
      idInput.value = '';
      pathInput.value = '';
      render();
    }, { signal: ac.signal });

    pathInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) addBtn.click();
    }, { signal: ac.signal });

    reloadAllBtn.addEventListener('click', async () => {
      reloadAllBtn.setAttribute('busy', '');
      const origText = reloadAllBtn.textContent;
      reloadAllBtn.textContent = _t('apps.modules.toolbar.reloading');

      // Operates on currently visible (filtered) modules only — if the
      // list is filtered down, "Reload All" reloading hidden entries too
      // would be a surprising mismatch between what's on screen and what
      // actually happened. Looked up by data-mod-path rather than
      // positional index, since list.children[i] no longer lines up 1:1
      // with modules[i] once a filter can hide arbitrary rows.
      const q = filterValue.trim().toLowerCase();
      const targets = modules.filter(mod => !q || mod.id.toLowerCase().includes(q) || mod.path.toLowerCase().includes(q));

      const results = await Promise.all(targets.map(mod => {
        const row = list.querySelector(`[data-mod-path="${CSS.escape(mod.path)}"]`);
        const btn = row?.querySelector('[data-role="reload"]');
        return btn ? reloadOne(mod, btn) : Promise.resolve({ ok: false, error: 'row not found' });
      }));

      const okCount = results.filter(r => r.ok).length;
      const cancelledCount = results.filter(r => r.cancelled).length;
      const failCount = results.length - okCount - cancelledCount;
      reloadAllBtn.textContent = origText;
      reloadAllBtn.removeAttribute('busy');

      // Brief inline summary next to the button rather than a modal —
      // consistent with the rest of this app avoiding blocking dialogs.
      reloadSummaryEl.textContent = _t('apps.modules.summary.lastRun', { ok: okCount }) +
        (cancelledCount ? _t('apps.modules.summary.cancelled', { count: cancelledCount }) : '') +
        (failCount ? _t('apps.modules.summary.failed', { count: failCount }) : '') +
        _t('apps.modules.summary.total', { count: results.length });
      setTone(reloadSummaryEl, failCount ? 'danger' : cancelledCount ? 'warning' : 'success');
    }, { signal: ac.signal });

    render();
  }
});