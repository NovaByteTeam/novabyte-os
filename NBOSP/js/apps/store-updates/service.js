(() => {
  'use strict';

  const CATALOG_URL = 'https://jcrptxtmieveoijdbtqa.supabase.co/rest/v1/publisher_catalog_apps';
  const CATALOG_KEY = 'sb_publishable_K_MKjtuMcwlXJyB67Bmu3A_2vFQ2PGX';
  const INSTALLED_APPS_KEY = 'nova_installed_apps';
  const SETTINGS_KEY = 'nova_store_update_interval_minutes';
  const NOTIFIED_KEY = 'nova_store_update_notified';
  const SETTINGS_EVENT = 'nova-store-update-settings-changed';
  const DEFAULT_INTERVAL_MINUTES = 60;
  const ALLOWED_INTERVALS = new Set([0, 15, 30, 60, 120, 360, 720, 1440]);
  const unrestrictedLibraries = typeof window !== 'undefined'
    ? window.__novaUnrestrictedLibraries
    : null;
  let versionLibraryPromise = null;

  function loadVersionLibrary() {
    if (!versionLibraryPromise) {
      const libraries = unrestrictedLibraries;
      if (typeof libraries?.import !== 'function') {
        throw new Error('OS library loader is unavailable for os.version');
      }
      versionLibraryPromise = libraries.import('os.version').then(library => {
        if (typeof library?.compareVersions !== 'function' ||
            typeof library?.getLatestReleaseNotes !== 'function') {
          throw new Error('OS library os.version is unavailable');
        }
        return library;
      });
    }
    return versionLibraryPromise;
  }

  function readArray(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(value) ? value : [];
    } catch (error) {
      console.warn(`[StoreUpdateService] Could not read ${key}:`, error);
      return [];
    }
  }

  // The installed-apps inventory is registry-backed (HKNS/apps/installed);
  // the localStorage key is only the pre-registry fallback.
  function readInstalledApps() {
    if (typeof window !== 'undefined') {
      if (window.RegistrySystemState?.installedApps) {
        try { return window.RegistrySystemState.installedApps() || []; } catch (_) { /* fall through */ }
      }
      if (window.NovaAppPackageStore?.loadRegistry) {
        try { return window.NovaAppPackageStore.loadRegistry() || []; } catch (_) { /* fall through */ }
      }
    }
    return readArray(INSTALLED_APPS_KEY);
  }

  function getIntervalMinutes() {
    // Registry-backed (HKNS/apps/store/updateIntervalMinutes); the legacy
    // localStorage key is the pre-registry fallback.
    if (typeof window !== 'undefined' && window.RegistrySystemState?.storeUpdateInterval) {
      try {
        const fromRegistry = window.RegistrySystemState.storeUpdateInterval();
        if (fromRegistry !== null && ALLOWED_INTERVALS.has(fromRegistry)) return fromRegistry;
      } catch (_) { /* fall through to legacy */ }
    }
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw === null) return DEFAULT_INTERVAL_MINUTES;
      const value = Number(raw);
      return ALLOWED_INTERVALS.has(value) ? value : DEFAULT_INTERVAL_MINUTES;
    } catch (error) {
      console.warn('[StoreUpdateService] Could not read update interval:', error);
      return DEFAULT_INTERVAL_MINUTES;
    }
  }

  function setIntervalMinutes(value) {
    const minutes = Number(value);
    if (!ALLOWED_INTERVALS.has(minutes)) {
      throw new RangeError('Update interval must be one of the available minute values.');
    }
    const inRegistry = typeof window !== 'undefined' && window.RegistrySystemState?.setStoreUpdateInterval;
    if (inRegistry) {
      window.RegistrySystemState.setStoreUpdateInterval(minutes);
    } else {
      localStorage.setItem(SETTINGS_KEY, String(minutes));
    }
    window.dispatchEvent(new Event(SETTINGS_EVENT));
    return minutes;
  }

  function getNotifiedVersions() {
    // Registry-first (HKNS/apps/store/lastNotifiedAt); the localStorage key
    // is the adoption source and the fail-soft fallback.
    if (typeof window !== 'undefined' && window.RegistrySystemState?.storeNotified) {
      try {
        const stored = window.RegistrySystemState.storeNotified();
        if (stored) return stored;
      } catch (_) { /* fall through */ }
    }
    try {
      const value = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (error) {
      console.warn('[StoreUpdateService] Could not read notification history:', error);
      return {};
    }
  }

  function notifyUpdate(app, installed, versionLibrary) {
    if (typeof Notify === 'undefined' || typeof Notify.show !== 'function') {
      console.warn('[StoreUpdateService] Notifications are unavailable; update notification will be retried.');
      return false;
    }
    const releaseNotes = versionLibrary.getLatestReleaseNotes(app);
    Notify.show({
      title: _t('apps.storeUpdates.needsUpdating', { app: app.name }),
      body: _t('apps.storeUpdates.updateAvailableBody', { version: app.version,
        /* v8 ignore start — defensive: notifyUpdate is only reached after
           compareVersions(app.version, installed.version) === 1, which
           requires a parseable (string) installed.version. */
        installed: installed.version || _t('apps.storeUpdates.unknownVersion') }) +
        /* v8 ignore stop */
        (releaseNotes ? _t('apps.storeUpdates.whatsNew', { version: app.version, notes: releaseNotes }) : ''),
      type: 'info',
      appName: 'Store',
      appId: 'com.nbosp.store',
      category: 'apps',
      icon: 'package',
      action: 'open-store',
      actionLabel: _t('apps.storeUpdates.openStore'),
    });
    return true;
  }

  let started = false;
  let timer = null;
  let checking = null;

  async function checkNow() {
    if (checking) return checking;
    checking = (async () => {
      const versionLibrary = await loadVersionLibrary();
      const params = new URLSearchParams({
        select: 'app_id,name,version,release_notes,version_history',
      });
      const response = await fetch(`${CATALOG_URL}?${params}`, {
        cache: 'no-store',
        headers: { apikey: CATALOG_KEY, Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`App catalog request failed (${response.status})`);
      const catalog = await response.json();
      if (!Array.isArray(catalog)) throw new Error('App catalog must contain a list.');

      const catalogById = new Map(catalog
        .filter(app => app && typeof app.app_id === 'string' && typeof app.name === 'string')
        .map(app => [app.app_id, {
          ...app,
          id: app.app_id,
          releaseNotes: app.release_notes,
          versionHistory: app.version_history,
        }]));
      const notified = getNotifiedVersions();
      const updates = [];
      let notificationHistoryChanged = false;

      for (const installed of readInstalledApps()) {
        if (!installed || typeof installed.id !== 'string' || installed.system === true) continue;
        const app = catalogById.get(installed.id);
        if (!app || versionLibrary.compareVersions(app.version, installed.version) !== 1) continue;
        updates.push({
          id: app.id,
          name: app.name,
          installedVersion: installed.version,
          version: app.version,
          releaseNotes: versionLibrary.getLatestReleaseNotes(app),
        });
        if (notified[app.id] === app.version || !notifyUpdate(app, installed, versionLibrary)) continue;
        notified[app.id] = app.version;
        notificationHistoryChanged = true;
      }

      if (notificationHistoryChanged) {
        try {
          if (typeof window !== 'undefined' && window.RegistrySystemState?.setStoreNotified) {
            window.RegistrySystemState.setStoreNotified(notified);
          } else {
            localStorage.setItem(NOTIFIED_KEY, JSON.stringify(notified));
          }
        } catch (error) {
          console.error('[StoreUpdateService] Could not save update notification history:', error);
        }
      }
      return updates;
    })();
    try {
      return await checking;
    } finally {
      checking = null;
    }
  }

  function scheduleNextCheck() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const minutes = getIntervalMinutes();
    if (!started || minutes === 0) return;
    timer = setTimeout(() => {
      timer = null;
      checkNow()
        .catch(error => console.error('[StoreUpdateService] Update check failed:', error))
        .finally(scheduleNextCheck);
    }, minutes * 60 * 1000);
  }

  function start() {
    if (started) return;
    started = true;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      scheduleNextCheck();
      return;
    }
    checkNow()
      .catch(error => {
        if (error?.name === 'TypeError') {
          console.warn('[StoreUpdateService] Startup update check deferred: the catalog is unreachable; it will retry later.');
          return;
        }
        console.error('[StoreUpdateService] Startup update check failed:', error);
      })
      .finally(scheduleNextCheck);
  }

  function reschedule() {
    scheduleNextCheck();
  }

  window.addEventListener(SETTINGS_EVENT, reschedule);
  window.addEventListener('storage', event => {
    if (event.key === SETTINGS_KEY) {
      reschedule();
    }
  });
  window.StoreUpdateService = Object.freeze({
    start,
    checkNow,
    getIntervalMinutes,
    setIntervalMinutes,
  });

  if (typeof Boot !== 'undefined' && Boot?.hooks?.after) {
    Boot.hooks.after.push(start);
  }
})();
