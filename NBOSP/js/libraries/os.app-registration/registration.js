'use strict';

// os.app-registration — app and system-service registration.
//
// Extracted verbatim from js/platform/core/app-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 6): registerApp (with the
// permission sanitization, KNOWN_PERMISSIONS strip, legacy alias
// translation, reserved-id guard, owner binding and OS.apps rebuild),
// registerSystemService, unregisterSystemService, unregisterApp (with the
// _onUninstalled fan-out), uninstallApp and updateApp.

const { ownerBindings, saveOwnerBindings, rememberOwnerBinding, ownerIdFor, ownership } = (typeof window !== 'undefined' ? window : globalThis).AppRegistryOwnershipKit;
const { _onInstalled, _onUninstalled } = (typeof window !== 'undefined' ? window : globalThis).AppRegistryEventsKit;
const { AppRegistry, installedApps, systemServices, KNOWN_PERMISSIONS, LEGACY_PERMISSION_ALIASES, translateLegacyPermissions, RESERVED_APP_IDS, _saveToStorage } = (typeof window !== 'undefined' ? window : globalThis).AppRegistryKit;

  // ── Registration ───────────────────────────────────────────────────────────

  function registerApp(appConfig, options = {}) {
    if (!appConfig?.id || !appConfig?.name) throw new Error('[AppRegistry] App must have id and name');
    if (systemServices.has(appConfig.id)) {
      throw new Error('[AppRegistry] Registration denied — id "' + appConfig.id + '" is reserved for a system service.');
    }

    if (installedApps.has(appConfig.id) && !options.force) {
      return installedApps.get(appConfig.id);
    }
    if (options.force && installedApps.get(appConfig.id)?.permissions?.includes('system:root')
      && typeof AppSandbox !== 'undefined') {
      AppSandbox.reloadAfterRootRevocation?.(`Root app ${appConfig.id} was updated`);
    }

    if (RESERVED_APP_IDS.has(appConfig.id) && !appConfig.verified) {
      throw new Error('[AppRegistry] Registration denied — id "' + appConfig.id + '" is reserved for system apps. Verify the app signature to proceed.');
    }

    // Legacy vfs-era permission names are translated to their fs-era
    // equivalents before the unknown-permission strip below, so old
    // manifests register with the same grants a modern manifest would
    // carry instead of being silently under-granted (see
    // LEGACY_PERMISSION_ALIASES above). The translation is logged so an
    // audit trail shows exactly what an old manifest was normalized to.
    const legacyPerms = [...(appConfig.permissions || []), ...(appConfig.optionalPermissions || [])]
      .filter(p => Object.prototype.hasOwnProperty.call(LEGACY_PERMISSION_ALIASES, p));
    if (legacyPerms.length > 0) {
      const mapped = [...new Set(legacyPerms.map(p => `${p} → ${LEGACY_PERMISSION_ALIASES[p]}`))];
      console.warn('[AppRegistry] Translated legacy permission(s) for', appConfig.id + ':', mapped.join(', '));
      if (typeof EventLog !== 'undefined') {
        EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'info', message: `Translated legacy permission(s) for ${appConfig.id}: ${mapped.join(', ')}`, data: { appId: appConfig.id, legacy: legacyPerms } });
      }
    }
    // Only assign back when an array was actually present — assigning
    // `permissions: undefined` onto appConfig would override the default
    // `[]` fill in the app object below via the spread.
    if (Array.isArray(appConfig.permissions)) {
      appConfig.permissions = translateLegacyPermissions(appConfig.permissions);
    }
    if (Array.isArray(appConfig.optionalPermissions)) {
      appConfig.optionalPermissions = translateLegacyPermissions(appConfig.optionalPermissions);
    }

    const allPerms = [...(appConfig.permissions || []), ...(appConfig.optionalPermissions || [])];
    const unknown = allPerms.filter(p => !KNOWN_PERMISSIONS.has(p));
    if (unknown.length > 0) {
      console.warn('[AppRegistry] Rejecting unknown permission(s) for', appConfig.id + ':', unknown.join(', '));
      if (typeof EventLog !== 'undefined') {
        EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'warn', message: `Rejected unknown permission(s) for ${appConfig.id}: ${unknown.join(', ')}`, data: { appId: appConfig.id, unknown } });
      }
      appConfig.permissions = (appConfig.permissions || []).filter(p => KNOWN_PERMISSIONS.has(p));
      appConfig.optionalPermissions = (appConfig.optionalPermissions || []).filter(p => KNOWN_PERMISSIONS.has(p));
    }

    // Manifest-declared per-permission reasons ("permissionReasons") get the
    // same treatment the permission arrays just got: legacy vfs:* keys are
    // translated (two legacy names can map onto one fs:* target — first
    // non-empty value wins), keys the OS doesn't know are stripped, and
    // values that wouldn't survive display (non-strings, whitespace-only,
    // over the dialog's length cap) are dropped. The cap is enforced by
    // truncation rather than rejection because this code also runs for
    // built-in registrations that never went through package validation —
    // for packaged installs, validateManifest already ERRORS on oversized
    // reasons, so an author sees and fixes them before shipping.
    // Reasons for known permissions the app didn't declare are KEPT (the
    // display path is gated by actual prompts, so they're inert) but logged
    // — validateManifest flags them as a non-fatal warning for the author.
    // The cleaned map lands on the app record via the appConfig spread, so
    // AppPermissionManager.resolvePermissionReason() can pick it up at
    // prompt time via AppRegistry.getApp(id).permissionReasons.
    if (appConfig.permissionReasons !== undefined) {
      const rawReasons = appConfig.permissionReasons;
      if (!rawReasons || typeof rawReasons !== 'object' || Array.isArray(rawReasons)) {
        console.warn('[AppRegistry] Ignoring invalid permissionReasons for', appConfig.id, '(must be an object)');
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'warn', message: `Ignored invalid permissionReasons for ${appConfig.id} (must be an object)`, data: { appId: appConfig.id } });
        }
        delete appConfig.permissionReasons;
      } else {
        const REASON_DISPLAY_CAP = 500;
        const translated = {};
        for (const [key, value] of Object.entries(rawReasons)) {
          const mappedKey = Object.prototype.hasOwnProperty.call(LEGACY_PERMISSION_ALIASES, key)
            ? LEGACY_PERMISSION_ALIASES[key]
            : key;
          if (translated[mappedKey] === undefined || translated[mappedKey] === null) {
            translated[mappedKey] = value;
          }
        }
        const cleanedReasons = {};
        const rejectedReasons = [];
        for (const [key, value] of Object.entries(translated)) {
          if (!KNOWN_PERMISSIONS.has(key)) {
            rejectedReasons.push(`${key} (unknown permission)`);
            continue;
          }
          if (typeof value !== 'string' || !value.trim()) {
            rejectedReasons.push(`${key} (reason is not a non-empty string)`);
            continue;
          }
          const trimmed = value.trim();
          if (trimmed.length > REASON_DISPLAY_CAP) {
            rejectedReasons.push(`${key} (reason truncated to ${REASON_DISPLAY_CAP} characters)`);
          }
          cleanedReasons[key] = trimmed.length > REASON_DISPLAY_CAP ? trimmed.slice(0, REASON_DISPLAY_CAP) : trimmed;
        }
        const undeclaredReasons = Object.keys(cleanedReasons)
          .filter(p => !(appConfig.permissions || []).includes(p) && !(appConfig.optionalPermissions || []).includes(p));
        if (rejectedReasons.length > 0 || undeclaredReasons.length > 0) {
          const detail = [...rejectedReasons, ...undeclaredReasons.map(p => `${p} (not declared in permissions)`)].join(', ');
          console.warn('[AppRegistry] Normalized permissionReasons for', appConfig.id + ':', detail);
          if (typeof EventLog !== 'undefined') {
            EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'warn', message: `Normalized permissionReasons for ${appConfig.id}: ${detail}`, data: { appId: appConfig.id, rejected: rejectedReasons, undeclared: undeclaredReasons } });
          }
        }
        if (Object.keys(cleanedReasons).length > 0) {
          appConfig.permissionReasons = cleanedReasons;
        } else {
          delete appConfig.permissionReasons;
        }
      }
    }

    // autoGrant silently skips the permission-request prompt entirely (see
    // launchApp() below) — it exists for first-party dev tools that are
    // hardcoded into the JS bundle (console, packages, permissions, etc.),
    // none of which go through a package install path. Every real .novaapp
    // install — whether via the Packages app, App Manager's manual install,
    // or the nova:app:install IPC handler in app-sandbox.js — sets `source`
    // to something other than the 'local' default used by built-ins. Any
    // manifest arriving through one of those paths is untrusted, so strip
    // autoGrant from it here regardless of what the manifest itself claims:
    // otherwise a package author could just declare autoGrant: true and
    // self-grant sandbox:same-origin (or any other permission) with zero
    // user prompt. This is enforced here, once, rather than at each of the
    // several install call sites, so it can't be missed by a new one later.
    const claimedSource = appConfig.source || 'local';
    const isBuiltinSource = claimedSource === 'local';
    if (!isBuiltinSource && appConfig.autoGrant) {
      console.warn('[AppRegistry] Ignoring autoGrant on non-builtin app', appConfig.id, '(source:', claimedSource + ')');
      if (typeof EventLog !== 'undefined') {
        EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'warn', message: `Ignored autoGrant on non-builtin app ${appConfig.id} (source: ${claimedSource})`, data: { appId: appConfig.id, source: claimedSource } });
      }
    }

    // `system` is authoritative only when it is declared in the signed
    // manifest and the package is verified by the dedicated NovaByte
    // System signing key (a separate, more tightly held key from the
    // general trusted-signing one — see trust-store.js).
    // Never trust a caller-supplied appConfig.system by itself.
    const isSystemSigned = appConfig.verified === true &&
      appConfig.signer === 'NovaByte System' &&
      appConfig.manifest?.system === true;

    // SECURITY (2026-11-12 audit, finding F2): 'system-bundle' is a
    // provenance claim reserved for boot.reconcileBundledNovaApps() and
    // the system-service loader — both of which install System-signed
    // manifest.system packages. A record claiming that source without the
    // System signer triple is lying about its provenance (the App Manager
    // replace flow used to inherit it from the install being replaced),
    // and the UnrestrictedGate's host-execution path trusts exactly this
    // value — so downgrade the claim to plain 'file' here and keep the
    // stored record honest.
    if (claimedSource === 'system-bundle' && !isSystemSigned) {
      console.warn('[AppRegistry] Downgrading unprovenanced system-bundle claim for', appConfig.id);
      if (typeof EventLog !== 'undefined') {
        EventLog.log({ app: 'AppRegistry', category: 'security', severity: 'warn', message: `Downgraded unprovenanced system-bundle source claim for ${appConfig.id}`, data: { appId: appConfig.id } });
      }
    }
    const normalizedSource = claimedSource === 'system-bundle' && !isSystemSigned
      ? 'file'
      : claimedSource;

    const previousApp = installedApps.get(appConfig.id) || null;
    const previousBinding = ownerBindings.get(appConfig.id) || null;
    const signerIdentity = appConfig.verified === true
      && typeof appConfig.signerIdentity === 'string'
      && /^sha256:[a-f0-9]{64}$/i.test(appConfig.signerIdentity)
      ? appConfig.signerIdentity.toLowerCase()
      : null;
    const ownerId = ownerIdFor({ ...appConfig, signerIdentity, source: normalizedSource });
    const previousOwnerId = previousApp
      ? ownerIdFor(previousApp)
      : previousBinding?.ownerId || null;
    const verifiedOwnerContinuity = appConfig.legacyDataOwnerId === ownerId;
    const legacyDataOwnerId = verifiedOwnerContinuity
      ? ownerId
      : previousApp
        ? Object.prototype.hasOwnProperty.call(previousApp, 'legacyDataOwnerId')
          ? previousApp.legacyDataOwnerId
          : previousOwnerId
        : previousBinding
          ? previousBinding.legacyDataOwnerId
          : normalizedSource === 'local' ? ownerId : '';
    const legacyPartitionOwnerId = verifiedOwnerContinuity
      ? ownerId
      : previousApp
        ? previousApp.legacyPartitionOwnerId || previousOwnerId
        : previousBinding?.legacyPartitionOwnerId || previousBinding?.ownerId
          || (normalizedSource === 'local' ? ownerId : null);
    const partitionByOwner = {
      ...(previousBinding?.partitionByOwner || {}),
      ...(previousApp?.partitionByOwner || {}),
    };
    const dataSegmentByOwner = {
      ...(previousBinding?.dataSegmentByOwner || {}),
      ...(previousApp?.dataSegmentByOwner || {}),
    };
    if (previousApp?.partitionId && previousOwnerId) {
      partitionByOwner[previousOwnerId] = previousApp.partitionId;
    } else if (previousBinding?.partitionId && previousOwnerId && !partitionByOwner[previousOwnerId]) {
      partitionByOwner[previousOwnerId] = previousBinding.partitionId;
    }
    if (verifiedOwnerContinuity && previousApp?.partitionId) {
      partitionByOwner[ownerId] = previousApp.partitionId;
    }
    if (verifiedOwnerContinuity && previousApp && !dataSegmentByOwner[ownerId]) {
      dataSegmentByOwner[ownerId] = ownership()?.dataSegmentForAppId(appConfig.id);
    }
    const partitionId = partitionByOwner[ownerId]
      || (legacyPartitionOwnerId === ownerId
        ? `app_${appConfig.id}`
        : (ownership()?.partitionId(appConfig.id, ownerId) || `app_${appConfig.id}`));
    partitionByOwner[ownerId] = partitionId;
    if (!dataSegmentByOwner[ownerId]) {
      dataSegmentByOwner[ownerId] = legacyDataOwnerId === ownerId
        && (previousApp || previousBinding || normalizedSource === 'local')
        ? ownership()?.legacyDataSegment(appConfig.id)
        : (ownership()?.dataSegment(appConfig.id, ownerId) || appConfig.id);
    }

    const app = {
      icon: '/assets/no_app_icon.svg', description: '', version: '1.0.0', author: 'Unknown',
      type: 'webapp', entry: 'index.html', permissions: [], optionalPermissions: [],
      defaultSize: [800, 600], minSize: [400, 300], maxSize: null,
      resizable: true, frame: true, sandbox: { allowSameOrigin: false, allowScripts: true, allowForms: true, allowPopups: false },
      categories: ['other'], installedDate: new Date().toISOString(),
      lastLaunched: null, launchCount: 0, source: 'local', signature: null, verified: false,
      ...appConfig,
      id: appConfig.id,
      name: appConfig.name,
      handles: appConfig.handles ?? appConfig.manifest?.handles ?? undefined,
      autoGrant: isBuiltinSource ? (appConfig.autoGrant || false) : false,
      system: isSystemSigned,
      source: normalizedSource,
      signerIdentity,
      ownerId,
      legacyDataOwnerId,
      legacyPartitionOwnerId: legacyPartitionOwnerId || ownerId,
      partitionId,
      partitionByOwner,
      dataSegmentByOwner,
    };

    rememberOwnerBinding(app);
    saveOwnerBindings();
    if (typeof OS !== 'undefined' && OS?.apps) {
      OS.apps[app.id] = {
        id: app.id, name: app.name, icon: app.icon, description: app.description,
        defaultSize: app.defaultSize, minSize: app.minSize, maxSize: app.maxSize ?? null,
        resizable: app.resizable !== false, frame: app.frame !== false,
        alwaysOnTop: app.alwaysOnTop || false, fullscreenable: app.fullscreenable !== false,
        startMinimized: app.startMinimized || false, transparent: app.transparent || false,
        devOnly: appConfig.devOnly || false,
        autoGrant: app.autoGrant,
        source: app.source || 'local',
        verified: app.verified === true,
        signer: app.signer || null,
        signerIdentity: app.signerIdentity || null,
        ownerId: app.ownerId,
        legacyDataOwnerId: app.legacyDataOwnerId,
        legacyPartitionOwnerId: app.legacyPartitionOwnerId,
        partitionId: app.partitionId,
        partitionByOwner: app.partitionByOwner,
        dataSegmentByOwner: app.dataSegmentByOwner,
        revoked: app.revoked === true,
        tampered: app.tampered === true,
        system: app.system === true || isSystemSigned,
        signature: app.signature || null,
        signing: app.signing || null,
        integrity: app.integrity || null,
        novabyte_app: app.novabyte_app,
        compiled_at: app.compiled_at,
        manifest: app.manifest || undefined,
        allowNestedWebview: app.allowNestedWebview === true
          || app.manifest?.allowNestedWebview === true,
        // Capability manifest (js/apps/default-apps/service.js reads this
        // to offer the app as a Default Apps candidate for any matching
        // protocol/extension). Optional — omitted rather than defaulted to
        // {} so DefaultApps' `if (!handles) continue` check works as
        // intended for apps that don't declare one.
        handles: app.handles ?? undefined,
        init: (content, state, options) => AppRegistry.launchApp(app.id, content, state, options),
        onDrop: appConfig.onDrop ?? undefined,
        onClose: appConfig.onClose ?? undefined,
      };
    }

    installedApps.set(app.id, app);
    _saveToStorage();
    console.log(`[AppRegistry] Registered: ${app.name} (${app.id}) v${app.version}`);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'info', message: `Registered ${app.name} (${app.id}) v${app.version}`, data: { appId: app.id, version: app.version, verified: app.verified } });
    }

    // AppRegistry.registerApp() only ever touched installedApps + OS.apps.
    // The launchpad (and taskbar) render from the separate APP_REGISTRY
    // array maintained by the global window.registerApp() in registry.js —
    // installs never reached it, so a package could report success and
    // still never show up anywhere in the UI. Route through the same
    // global registrar here so both registries stay in sync, same as
    // every statically-loaded app already does on boot.
    if (typeof window !== 'undefined' && typeof window.registerApp === 'function' && OS?.apps?.[app.id]) {
      window.registerApp(OS.apps[app.id]);
      if (typeof renderLaunchpad === 'function') renderLaunchpad();
    }

    if (typeof OS !== 'undefined' && OS?.events?.emit) {
      OS.events.emit('app:installed', { appId: app.id, name: app.name, version: app.version });
    }
    for (const cb of _onInstalled) { try { cb(app); } catch { /* ignore hook errors */ } }
    return app;
  }

  function registerSystemService(service) {
    if (!service?.id || !service?.name ||
        service.system !== true || service.verified !== true ||
        service.signer !== 'NovaByte System' ||
        service.manifest?.system !== true || service.manifest?.systemService !== true) {
      throw new Error('[AppRegistry] System service registration requires a verified NovaByte System package.');
    }
    if (installedApps.has(service.id)) {
      throw new Error('[AppRegistry] System service id is already registered as an app: ' + service.id);
    }

    const registered = Object.freeze({
      ...service,
      categories: ['system-service'],
      systemService: true,
      headlessSystemService: true,
    });
    systemServices.set(registered.id, registered);
    return registered;
  }

  function unregisterSystemService(serviceId) {
    return systemServices.delete(serviceId);
  }

  function unregisterApp(appId, appFallback = null) {
    const app = installedApps.get(appId) || appFallback;
    if (!app) return false;
    if (app.permissions?.includes('system:root') && typeof AppSandbox !== 'undefined') {
      AppSandbox.reloadAfterRootRevocation?.(`Root app ${appId} was uninstalled`);
    }

    // Every uninstall surface (App Manager, desktop right-click,
    // MyAppsManager) funnels through here — close any window still open
    // for this app before its registry entry, files, and permissions are
    // deleted out from under it. forceKill: true so a system:background:live
    // grant can't turn this into an orphaned webview that outlives the
    // registry entry being deleted below.
    if (typeof WM !== 'undefined' && WM.closeWindow && typeof OS !== 'undefined' && OS.windows) {
      const openWindowIds = [];
      for (const [wid, wstate] of OS.windows) {
        if (wstate.appId === appId) openWindowIds.push(wid);
      }
      for (const wid of openWindowIds) WM.closeWindow(wid, { forceKill: true });
    }

    // An app can also be alive in the background with no open window at
    // all (its window was closed in an earlier moment of this session,
    // and its sandbox has been sitting in #background-app-host ever
    // since) — the loop above wouldn't touch that, since it only looks at
    // OS.windows. Catch that case directly so uninstalling a backgrounded
    // app actually stops its process instead of leaving it running with
    // no registry entry, files, or permissions left to justify it.
    if (typeof AppSandbox !== 'undefined' && AppSandbox.getAllSandboxes) {
      for (const sandbox of AppSandbox.getAllSandboxes()) {
        if (sandbox.appId === appId && sandbox.backgrounded) {
          AppSandbox.terminateBackground(sandbox.sandboxId);
          if (typeof Notify !== 'undefined' && Notify.unpin) Notify.unpin(`pin_bg_${appId}`);
        }
      }
    }

    if (typeof OS !== 'undefined' && OS?.apps) delete OS.apps[appId];
    installedApps.delete(appId);
    _saveToStorage();
    console.log(`[AppRegistry] Unregistered: ${appId}`);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'info', message: `Unregistered ${appId}`, data: { appId } });
    }

    // Mirror the registerApp() sync above — remove the stale entry from
    // APP_REGISTRY too, or an uninstalled app keeps showing in the launchpad.
    if (typeof window !== 'undefined' && Array.isArray(window.APP_REGISTRY)) {
      const idx = window.APP_REGISTRY.findIndex(a => a.id === appId);
      if (idx !== -1) window.APP_REGISTRY.splice(idx, 1);
      if (typeof renderLaunchpad === 'function') renderLaunchpad();
    }

    if (typeof OS !== 'undefined' && OS?.events?.emit) {
      OS.events.emit('app:uninstalled', { appId, name: app.name, version: app.version });
    }
    for (const cb of _onUninstalled) { try { cb(app); } catch { /* ignore hook errors */ } }
    return true;
  }

  async function uninstallApp(appId, options = {}) {
    const packageStore = window.NovaAppPackageStore;
    const registeredApp = installedApps.get(appId);
    const storedApp = packageStore?.loadRegistry?.()
      ?.find(record => record?.id === appId);
    const app = registeredApp || storedApp;
    if (!app) return false;
    if ((registeredApp?.system === true || storedApp?.system === true) &&
        options.force !== true) {
      throw new Error(`System app ${appId} cannot be uninstalled`);
    }
    if (typeof AppPackage === 'undefined' ||
        typeof AppPackage.closeRunningAppInstances !== 'function') {
      throw new Error('Cannot safely uninstall an app while instance shutdown is unavailable');
    }
    await AppPackage.closeRunningAppInstances(appId);
    if (typeof packageStore?.removeApp === 'function') {
      const packageMetadata = storedApp
        ? { ...storedApp, system: storedApp.system === true || registeredApp?.system === true }
        : app;
      const removed = await packageStore.removeApp(packageMetadata, {
        force: options.force === true,
      });
      if (!removed) throw new Error(`Package storage refused to remove ${appId}`);
    } else if (!registeredApp) {
      throw new Error(`Package storage is unavailable for ${appId}`);
    }
    return unregisterApp(appId, app);
  }


  // ── Update ─────────────────────────────────────────────────────────────────

  /**
   * Patch fields on an existing installedApps entry.
   * Used by app-permissions-bootstrap to write permissions[] into the
   * internal map — the only object launchApp() actually reads from.
   */
  function updateApp(appId, patch) {
    const app = installedApps.get(appId);
    if (!app) return false;
    Object.assign(app, patch);
    _saveToStorage();
    return true;
  }


// --- Facade attachment ------------------------------------------------------
AppRegistry.registerApp = registerApp;
AppRegistry.registerSystemService = registerSystemService;
AppRegistry.unregisterSystemService = unregisterSystemService;
AppRegistry.unregisterApp = unregisterApp;
AppRegistry.uninstallApp = uninstallApp;
AppRegistry.updateApp = updateApp;

export { registerApp, registerSystemService, unregisterSystemService, unregisterApp, uninstallApp, updateApp };
