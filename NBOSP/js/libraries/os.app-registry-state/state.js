'use strict';

// os.app-registry-state — registry initialization, persistence and tables.
//
// Extracted verbatim from js/platform/core/app-registry.js.
// the STORAGE_KEY, the
// installedApps/systemServices maps, the KNOWN_PERMISSIONS /
// LEGACY_PERMISSION_ALIASES / RESERVED_APP_IDS tables with
// translateLegacyPermissions, _saveToStorage, and initialize() (registry-
// first hydration through RegistrySystemState with the localStorage
// fallback, owner-binding adoption and the OS.apps rebuild).
//
// This entry creates the window.AppRegistry facade (the other libraries of
// this group attach their functions onto the same object) and exposes the
// shared state through window.AppRegistryKit. initialize()'s error path now
// clears the installedApps Map in place instead of rebinding the closure
// `let` (observably identical; kit consumers stay live).

const AppRegistry = {};

const { ownerBindings, loadOwnerBindings, saveOwnerBindings, rememberOwnerBinding, ownerIdFor, isSafeStoredName, normalizeOwnerMap, ownership } = (typeof window !== 'undefined' ? window : globalThis).AppRegistryOwnershipKit;
const { onInstall, onUninstall } = (typeof window !== 'undefined' ? window : globalThis).AppRegistryEventsKit;


  const STORAGE_KEY = 'nova_registry_meta';
  let installedApps    = new Map();
  const systemServices = new Map();

  const KNOWN_PERMISSIONS = new Set([
    'fs:access', 'fs:metadata', 'fs:watch', 'fs:read:images', 'fs:read:video', 'fs:read:audio',
    'fs:persist-handles', 'fs:write:media', 'fs:trash',
    'apps:communicate',
    'clipboard:read', 'clipboard:write',
    'data:export', 'data:backup', 'secrets:store',
    'net:internal', 'net:external', 'net:websocket',
    'vpn:provider',
    'mail:read', 'mail:write', 'mail:send', 'mail:delete',
    'calendar:read', 'calendar:write', 'calendar:delete',
    'contacts:read', 'contacts:write', 'contacts:delete',
    'device:notifications', 'device:geolocation', 'device:camera', 'device:microphone',
    'device:screen-capture', 'device:audio-loopback', 'device:geolocation:background',
    'system:info', 'system:settings', 'system:apps', 'system:app-launch', 'system:events', 'system:root',
    'system:badge', 'system:schedule', 'system:share-target',
    'system:background', 'system:background:live', 'system:autostart',
    'system:tray', 'system:shortcuts:global', 'system:widgets',
    'system:background:task', 'system:autofill',
    'push:receive',
    'registry.read', 'registry.write', 'registry.system',
    'sandbox:iframe', 'sandbox:nested-webview', 'sandbox:same-origin', 'sandbox:escape-popups',
    'admin:apps', 'admin:users', 'admin:system', 'admin:audit',
  ]);

  // Legacy permission names from the pre-fs ("vfs") era. Old .novaapp
  // manifests still declare these, and the unknown-permission strip below
  // used to silently remove them — leaving old apps permanently
  // under-granted with no diagnostic beyond a console warning. Known legacy
  // names are translated to their fs-era equivalents BEFORE that strip, so
  // an old manifest registers with exactly the grants a modern manifest
  // would carry. Mapping rationale:
  //   vfs:metadata → fs:metadata   exact successor (same label, same risk).
  //   vfs:access / vfs:read / vfs:write / vfs:delete → fs:access
  //     The scoped-storage model collapsed the old broad filesystem verbs
  //     into the single special-access grant: there is no generic fs:read /
  //     fs:write / fs:delete permission anymore. fs:access is critical-risk
  //     AND specialAccess — requestPermission() refuses to prompt for it and
  //     the prompt queue skips it — so translating into it can never widen
  //     an old app's access silently; the user must explicitly enable
  //     "Manage all files" for that app in Settings (the toggle lives in the
  //     per-app permissions panel), the same user-mediated grant path a
  //     modern app declaring fs:access gets. Shared-tree calls old apps make
  //     without that toggle keep the modern handler behavior: app-owned
  //     paths need no grant at all, shared paths ask via picker/confirmation
  //     flows exactly as they do for a modern app.
  // The companion half of this compat layer (legacy nova:vfs:* / vfs:* IPC
  // channel aliases) lives in app-sandbox.js (LEGACY_VFS_CHANNEL_ALIASES).
  const LEGACY_PERMISSION_ALIASES = Object.freeze({
    'vfs:access': 'fs:access',
    'vfs:read': 'fs:access',
    'vfs:write': 'fs:access',
    'vfs:delete': 'fs:access',
    'vfs:metadata': 'fs:metadata',
  });

  // Translate a permission list's legacy vfs:* names to their fs:*
  // equivalents. Lists without any legacy name are returned untouched (same
  // array reference), so modern manifests are not deduped or reordered as a
  // side effect; legacy lists are deduped, since e.g. vfs:read + vfs:write
  // both collapse onto fs:access.
  function translateLegacyPermissions(perms) {
    if (!Array.isArray(perms)) return perms;
    if (!perms.some(p => Object.prototype.hasOwnProperty.call(LEGACY_PERMISSION_ALIASES, p))) return perms;
    return [...new Set(perms.map(p =>
      Object.prototype.hasOwnProperty.call(LEGACY_PERMISSION_ALIASES, p)
        ? LEGACY_PERMISSION_ALIASES[p]
        : p))];
  }

  const RESERVED_APP_IDS = new Set([
    'app-manager', 'browser', 'calculator', 'calendar-app', 'files', 'quill', 'shell', 'terminal', 'textedit', 'vault',
    'nbosp-contacts', 'nbosp-downloads', 'nbosp-gallery', 'nbosp-music', 'nbosp-search',
    'com.nbosp.appmanager', 'com.nbosp.browser', 'com.nbosp.calculator', 'com.nbosp.calendar',
    'com.nbosp.clock', 'com.nbosp.contacts', 'com.nbosp.downloads', 'com.nbosp.email',
    'com.nbosp.files', 'com.nbosp.gallery', 'com.nbosp.music', 'com.nbosp.quill', 'com.nbosp.search',
    'com.nbosp.settings', 'com.nbosp.shell', 'com.nbosp.terminal', 'com.nbosp.textedit', 'com.nbosp.vault',
    'com.nbosp.devconsole',
    'com.nbosp.events',
    'com.nbosp.inspector',
    'com.nbosp.modules',
    'com.nbosp.novareg',
    'com.nbosp.packages',
    'com.nbosp.perf',
    'com.nbosp.permissions',
    'com.nbosp.sysaccess',
    'com.nbosp.service.background-apps',
    'com.nbosp.service.calendar-notifier',
    'com.nbosp.service.default-apps',
    'com.nbosp.service.event-log',
    'com.nbosp.service.notifications',
    'com.nbosp.service.registry',
    'com.nbosp.service.scanner',
    'com.nbosp.service.server-events-bridge',
    'com.nbosp.service.system-dialogs',
    'com.nbosp.service.vpn',
    'com.nbosp.service.system-events',
  ]);

  // ── Storage ────────────────────────────────────────────────────────────────

  function _saveToStorage() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      // Registry-first (HKNS/apps/builtin via RegistrySystemState); the
      // localStorage key is the adoption source and the fail-soft fallback.
      if (typeof window !== 'undefined' && window.NovaRegistry && typeof RegistrySystemState !== 'undefined') {
        try { if (RegistrySystemState.setBuiltinMeta([...installedApps.values()])) return; }
        catch (e) { console.warn('[AppRegistry] registry save failed; using localStorage:', e); }
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...installedApps.values()]));
    } catch (e) {
      if (e.name !== 'SecurityError') {
        console.error('[AppRegistry] save failed:', e);
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'error', message: `Registry save failed: ${e?.message || e}` });
        }
      }
    }
  }


  // ── Lifecycle ──────────────────────────────────────────────────────────────

  function initialize() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) {
        console.warn('[AppRegistry] localStorage unavailable — in-memory only');
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'warn', message: 'localStorage unavailable — running in-memory only' });
        }
        return;
      }
      loadOwnerBindings();
      // Registry-first hydration (HKNS/apps/builtin); the legacy key is the
      // adoption source and the fail-soft fallback.
      let raw = null;
      if (typeof window !== 'undefined' && window.NovaRegistry && typeof RegistrySystemState !== 'undefined') {
        try {
          const list = RegistrySystemState.builtinMeta();
          if (list) raw = JSON.stringify(list);
        } catch (e) { /* fall through to localStorage */ }
      }
      if (raw === null) raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const apps = JSON.parse(raw);
      let ownershipMetadataChanged = false;
      for (const app of apps) {
        const previousBinding = ownerBindings.get(app.id) || null;
        const ownerId = ownerIdFor(app);
        if (app.ownerId !== ownerId) {
          app.ownerId = ownerId;
          ownershipMetadataChanged = true;
        }
        if (!Object.prototype.hasOwnProperty.call(app, 'legacyDataOwnerId')) {
          app.legacyDataOwnerId = previousBinding
            ? previousBinding.legacyDataOwnerId
            : ownerId;
          ownershipMetadataChanged = true;
        }
        if (!Object.prototype.hasOwnProperty.call(app, 'legacyPartitionOwnerId')) {
          app.legacyPartitionOwnerId = previousBinding
            ? previousBinding.legacyPartitionOwnerId || previousBinding.ownerId
            : ownerId;
          ownershipMetadataChanged = true;
        }
        const normalizedPartitions = normalizeOwnerMap(app.partitionByOwner);
        const bindingPartition = previousBinding?.partitionByOwner?.[ownerId];
        if (!isSafeStoredName(app.partitionId)) {
          app.partitionId = normalizedPartitions[ownerId]
            || (isSafeStoredName(bindingPartition) ? bindingPartition : null)
            || (isSafeStoredName(previousBinding?.partitionId) ? previousBinding.partitionId : null)
            || `app_${app.id}`;
          ownershipMetadataChanged = true;
        }
        app.partitionByOwner = { ...(previousBinding?.partitionByOwner || {}), ...normalizedPartitions };
        if (app.partitionByOwner[app.ownerId] !== app.partitionId) {
          app.partitionByOwner[app.ownerId] = app.partitionId;
          ownershipMetadataChanged = true;
        }
        const normalizedDataSegments = normalizeOwnerMap(app.dataSegmentByOwner);
        app.dataSegmentByOwner = { ...(previousBinding?.dataSegmentByOwner || {}), ...normalizedDataSegments };
        if (!app.dataSegmentByOwner[app.ownerId]) {
          app.dataSegmentByOwner[app.ownerId] = app.legacyDataOwnerId === app.ownerId
            ? ownership()?.legacyDataSegment(app.id)
            : ownership()?.dataSegment(app.id, app.ownerId);
          ownershipMetadataChanged = true;
        }
        rememberOwnerBinding(app);
        // SECURITY (2026-11-12 audit, finding M1): the persisted MANIFEST is
        // package-controlled data, so re-asserting its root-class permission
        // at restore is only legitimate for records that satisfy the System
        // signer triple below. For anything else the permission is dropped
        // — an unverified package that legitimately needs root (dev-mode
        // workflow) re-requests it through the consent dialog at next
        // launch, where the UNVERIFIED PUBLISHER banner is shown.
        const restoredSystemForRoot = app.verified === true &&
          app.signer === 'NovaByte System' &&
          app.manifest?.system === true;
        if (restoredSystemForRoot
          && app.manifest?.permissions?.includes('system:root')
          && !app.permissions?.includes('system:root')) {
          app.permissions = [...(Array.isArray(app.permissions) ? app.permissions : []), 'system:root'];
        }
        // Re-sanitize on restore too — closes the gap for records persisted
        // by a pre-patch version of this file, where a .novaapp install
        // could have had autoGrant: true written to storage before this
        // source-based check existed. See registerApp() for the full
        // rationale; kept in sync with the same rule (source === 'local').
        if ((app.source || 'local') !== 'local' && app.autoGrant) {
          app.autoGrant = false;
        }
        const restoredSystem = app.verified === true &&
          app.signer === 'NovaByte System' &&
          app.manifest?.system === true;
        app.system = restoredSystem;
        installedApps.set(app.id, app);
        if (typeof OS !== 'undefined' && OS?.apps) {
          // Always rebuild from the persisted record, even if a static
          // OS.apps[app.id] already exists — otherwise a restored install
          // that shares an id with a pre-registered app can never win here,
          // and (see below) never reaches APP_REGISTRY either.
          OS.apps[app.id] = {
            id: app.id, name: app.name, icon: app.icon, description: app.description,
            defaultSize: app.defaultSize || [800, 600], minSize: app.minSize || [400, 300],
            maxSize: app.maxSize ?? null,
            resizable: app.resizable !== false, frame: app.frame !== false,
            alwaysOnTop: app.alwaysOnTop || false, fullscreenable: app.fullscreenable !== false,
            startMinimized: app.startMinimized || false, transparent: app.transparent || false,
            devOnly: app.devOnly || false,
            autoGrant: app.autoGrant || false,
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
            system: app.system === true,
            signature: app.signature || null,
            signing: app.signing || null,
            integrity: app.integrity || null,
            novabyte_app: app.novabyte_app,
            compiled_at: app.compiled_at,
            manifest: app.manifest || undefined,
            // See the matching comment in registerApp() below — same field,
            // same reason, needed here too since this is a second, separate
            // rebuild of OS.apps[app.id] (this one runs on every boot/reload
            // for restored installs, registerApp() only runs once at install
            // time), and it was dropping handles the exact same way.
            handles: app.handles ?? app.manifest?.handles ?? undefined,
            init: (content, state, options) => AppRegistry.launchApp(app.id, content, state, options),
            onDrop: app.onDrop ?? undefined,
            onClose: app.onClose ?? undefined,
          };
          // registerApp() (js/apps/registry/service.js) is the only thing
          // that writes into APP_REGISTRY, which is what the launchpad and
          // taskbar actually iterate — see the comment in registerApp() in
          // this file. initialize() rebuilt OS.apps by hand above and never
          // called it, so every restored app vanished from APP_REGISTRY on
          // reload even though OS.apps (and thus direct launches) was fine.
          // This is almost certainly the "old UI comes back after refresh"
          // bug: the render layer was reading a registry that boot never
          // repopulated.
          if (typeof window !== 'undefined' && typeof window.registerApp === 'function') {
            window.registerApp(OS.apps[app.id]);
          }
        }
      }
      if (ownershipMetadataChanged) _saveToStorage();
      saveOwnerBindings();
      if (typeof renderLaunchpad === 'function') renderLaunchpad();
      console.log(`[AppRegistry] Loaded ${installedApps.size} app(s)`);
      if (typeof EventLog !== 'undefined') {
        EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'info', message: `Loaded ${installedApps.size} app(s) from storage`, data: { count: installedApps.size } });
      }
    } catch (e) {
      if (e.name === 'SecurityError') {
        console.warn('[AppRegistry] localStorage denied (sandboxed) — in-memory only');
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'warn', message: 'localStorage denied (sandboxed) — running in-memory only' });
        }
      } else {
        console.error('[AppRegistry] initialize failed:', e);
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'AppRegistry', category: 'apps', severity: 'error', message: `Initialize failed: ${e?.message || e}` });
        }
      }
      installedApps.clear(); // in-place: kit consumers keep the live Map
    }
  }

const g = (typeof window !== 'undefined' ? window : globalThis);
g.AppRegistry = AppRegistry;
g.AppRegistryKit = {
  AppRegistry, STORAGE_KEY, installedApps, systemServices,
  KNOWN_PERMISSIONS, LEGACY_PERMISSION_ALIASES, translateLegacyPermissions,
  RESERVED_APP_IDS, _saveToStorage,
};

// --- Facade attachment ------------------------------------------------------
AppRegistry.initialize = initialize;
AppRegistry.onInstall = onInstall;
AppRegistry.onUninstall = onUninstall;

export { AppRegistry, STORAGE_KEY, initialize, _saveToStorage, translateLegacyPermissions, KNOWN_PERMISSIONS, LEGACY_PERMISSION_ALIASES, RESERVED_APP_IDS };
