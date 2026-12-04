'use strict';

// os.app-launch — app launch, permission checks and read accessors.
//
// Extracted verbatim from js/platform/core/app-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 6): launchApp (permission
// checks, background/windowed launch), checkPermissions, and the read
// accessors getApp/isRegistered/isInstalled/getAllApps/getAppsByCategory/
// getStats. getOwnerBinding lives in os.app-registry-ownership with the
// bindings it reads.

const { AppRegistry, installedApps, systemServices, _saveToStorage } = (typeof window !== 'undefined' ? window : globalThis).AppRegistryKit;
const { getOwnerBinding } = (typeof window !== 'undefined' ? window : globalThis).AppRegistryOwnershipKit;

  // ── Launch ─────────────────────────────────────────────────────────────────

  /**
   * Launch an app.
   * FIX [R2]: missing required permissions now trigger the sequential
   * permission-request queue rather than throwing immediately.
   */
  async function launchApp(appId, content, state, options) {
    try {
      // Registry-backed (HKNU/apps/disabled) via RegistryPrefs.
      const disabled = (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.disabledApps) ? RegistryPrefs.disabledApps() : [];
      if (disabled.some(x => (typeof x === 'string' ? x : x?.id) === appId)) {
        console.warn('[AppRegistry] Launch blocked — disabled app:', appId);
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'warn', message: `Launch blocked — ${appId} is disabled`, data: { appId } });
        }
        try {
          const name = OS?.apps?.[appId]?.name || appId;
          if (typeof Notify !== 'undefined' && Notify.show) {
            Notify.show({ title: 'App disabled', body: name + ' has a broken install and was disabled.', type: 'warn', appName: 'System' });
          }
        } catch { }
        return null;
      }
    } catch { }

    const app = installedApps.get(appId);
    if (!app) throw new Error(`[AppRegistry] App not found: ${appId}`);

    if (!OS.settings.get('devMode') && app.devOnly) return null;

    // Low-risk capabilities are granted by system policy; optional sensitive
    // capabilities remain point-of-use requests, while required sensitive
    // capabilities use the launch consent queue.
    const mgr = typeof AppPermissionManager !== 'undefined' ? AppPermissionManager : null;
    const requiredPermissions = app.permissions || [];
    const optionalPermissions = app.optionalPermissions || [];
    const declaredPermissions = [...new Set([...requiredPermissions, ...optionalPermissions])];
    const requestsRoot = requiredPermissions.includes('system:root');
    const rootModeAvailable = requestsRoot
      && OS.settings.get('devMode') === true
      && OS.settings.get('rootAccessEnabled') === true;
    if (mgr && declaredPermissions.length > 0) {
      if (app.autoGrant) {
        const missing = requiredPermissions.filter(p =>
          p !== 'system:root'
          && !mgr.PERMISSION_CATEGORIES?.[p]?.specialAccess
          && !mgr.isGranted(p, appId)
        );
        for (const p of missing) {
          await mgr.grantPermission(p, appId, { permanent: true, reason: 'Auto-granted for developer tool', grantedBy: 'system' });
        }
        if (requestsRoot && rootModeAvailable && !mgr.isGranted('system:root', appId)) {
          await mgr.requestPermission('system:root', appId, { appName: app.name });
        }
      } else {
        for (const permission of declaredPermissions) {
          await mgr.autoGrantLowRisk?.(permission, appId);
        }

        const requiredSensitive = requiredPermissions.filter(permission =>
          mgr.PERMISSION_CATEGORIES?.[permission]?.risk !== 'low'
          && !mgr.PERMISSION_CATEGORIES?.[permission]?.specialAccess
          && (permission !== 'system:root' || rootModeAvailable)
        );
        const missing = requiredSensitive.filter(permission =>
          !mgr.isGranted(permission, appId)
          && !(mgr.isDenied && mgr.isDenied(permission, appId))
        );
        if (missing.length > 0) {
          await mgr.requestAll(missing, appId, app.name);
        }

        // Denials disable the corresponding capability, not the whole app.
        // Keep the missing required permissions available for diagnostics.
        app.__deniedPermissionsAtLaunch = requiredPermissions.filter(
          permission => !mgr.isGranted(permission, appId)
        );
        if (requestsRoot && !rootModeAvailable && typeof EventLog !== 'undefined') {
          EventLog.log({
            app: 'AppRegistry',
            category: 'security',
            severity: 'warn',
            message: `Root execution blocked for ${appId}: Developer Mode and Root Access must both be enabled`,
            data: { appId, permission: 'system:root', action: 'root-blocked' },
          });
        }
        if (app.__deniedPermissionsAtLaunch.length > 0) {
          console.warn(`[AppRegistry] Launch continuing in restricted mode — permissions denied for ${appId}: ${app.__deniedPermissionsAtLaunch.join(', ')}`);
          if (typeof EventLog !== 'undefined') {
            EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'warn', message: `Launch continuing in restricted mode — permissions denied for ${appId}`, data: { appId, missing: app.__deniedPermissionsAtLaunch } });
          }
        }
      }
    }

    // FIX [R3]: update usage timestamps so 30-day expiry sweep has data
    app.launchCount  = (app.launchCount || 0) + 1;
    app.lastLaunched = new Date().toISOString();
    _saveToStorage();

    // Also tell the permission manager this app was just used
    if (mgr?.recordAppUse) mgr.recordAppUse(appId);

    console.log(`[AppRegistry] Launching: ${app.name} (${appId})`);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'info', message: `Launching ${app.name} (${appId})`, data: { appId, launchCount: app.launchCount } });
    }
    if (typeof OS !== 'undefined' && OS?.events?.emit) {
      OS.events.emit('app:launched', { appId, name: app.name, launchCount: app.launchCount });
    }

    if (typeof AppSandbox !== 'undefined') {
      return AppSandbox.launch(app, content, state, options);
    }
    // Fallback if sandbox not loaded
    if (typeof app.init === 'function') return app.init(content, state, options);
    return null;
  }

  // ── Permissions ────────────────────────────────────────────────────────────

  /**
   * FIX [R5]: guard against AppPermissionManager not yet being loaded.
   */
  function checkPermissions(app) {
    if (typeof AppPermissionManager === 'undefined') return true; // defer to launchApp
    return app.permissions.every(p => AppPermissionManager.isGranted(p, app.id));
  }


  // ── Queries ────────────────────────────────────────────────────────────────

  function getApp(appId)              { return installedApps.get(appId) ?? systemServices.get(appId) ?? null; }
  function isRegistered(appId)        { return installedApps.has(appId) || systemServices.has(appId); }
  function isInstalled(appId)         { return isRegistered(appId); }
  function getAllApps()               { return [...installedApps.values(), ...systemServices.values()]; }
  function getAppsByCategory(cat)    {
    return getAllApps().filter(app => (app.categories || []).includes(cat));
  }

  function getStats() {
    const apps = getAllApps();
    return {
      totalApps   : apps.length,
      totalLaunches: apps.reduce((s, a) => s + (a.launchCount || 0), 0),
      byCategory  : apps.reduce((acc, a) => {
        for (const c of a.categories) acc[c] = (acc[c] || 0) + 1;
        return acc;
      }, {}),
      verifiedApps: apps.filter(a => a.verified).length,
    };
  }

// --- Facade attachment ------------------------------------------------------
AppRegistry.launchApp = launchApp;
AppRegistry.checkPermissions = checkPermissions;
AppRegistry.getApp = getApp;
AppRegistry.isRegistered = isRegistered;
AppRegistry.isInstalled = isInstalled;
AppRegistry.getAllApps = getAllApps;
AppRegistry.getAppsByCategory = getAppsByCategory;
AppRegistry.getStats = getStats;
AppRegistry.getOwnerBinding = getOwnerBinding;

// Auto-initialize (the flat file's tail): runs at THIS entry's load — the
// last of the group — so every method is attached; DOMContentLoaded
// deferred when the document is still loading, exactly like before.
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => AppRegistry.initialize());
  } else {
    AppRegistry.initialize();
  }
}

export { launchApp, checkPermissions, getApp, isRegistered, isInstalled, getAllApps, getAppsByCategory, getStats };
