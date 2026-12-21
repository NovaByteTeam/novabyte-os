'use strict';

// os.installed-app-loading — installed-package trust refresh and app loading.
//
// Extracted verbatim from js/core/core/boot.js: registerWithFiles,
// refreshInstalledAppTrust (the every-boot signature/integrity re-check),
// loadInstalledNovaApps (user/system app loading + the post-install
// revocation scan), and reloadUserNovaApps (the account-switch pass).
//
// Storage / KEYS resolve through the installed globals from os.boot-state;
// scanForRevokedApps through the global os.revocation-recovery installs.

const Storage = (typeof window !== 'undefined' ? window : globalThis).BootStorage;
const KEYS = (typeof window !== 'undefined' ? window : globalThis).BootKeys;
const scanForRevokedApps = (typeof window !== 'undefined' ? window : globalThis).scanForRevokedApps;

function registerWithFiles(appData) {
  if (!appData?.id || !appData.files) return;

  try {
    if (typeof window.buildNovaAppConfig !== 'function') {
      // nova-app-launcher.js loads before boot.js in index.html, so this should
      // never actually happen — but if script order ever changes, fail
      // loudly instead of silently falling back to the old incomplete
      // registration path (which is exactly how this bug shipped once).
      console.error('[BOOT] window.buildNovaAppConfig unavailable — cannot register', appData.id, 'with full launch config. Check that nova-app-launcher.js loads before boot.js.');
      return;
    }

    const cfg = window.buildNovaAppConfig(appData);
    OS.apps[appData.id] = cfg;
    const ri = APP_REGISTRY.findIndex(a => a.id === appData.id);
    if (ri > -1) APP_REGISTRY[ri] = cfg;
    else APP_REGISTRY.push(cfg);

    // Deliberately NOT calling AppRegistry.registerApp() here — it
    // unconditionally rebuilds and overwrites OS.apps[id] with its own
    // config (no files/entry), which would immediately clobber the
    // correct cfg set above. PackageStore's registry (nova_installed_apps)
    // is already the real persisted source of truth for installed apps;
    // AppRegistry's separate cache isn't load-bearing for this path.

    if (window.AppDirs && typeof window.AppDirs.ensureAppDataFolder === 'function') {
      window.AppDirs.ensureAppDataFolder(appData.id).catch(() => {});
    }
  } catch (e) {
    console.warn('[BOOT] Failed to register installed app', appData.id, e);
  }
}

async function refreshInstalledAppTrust(appData) {
  if (!appData?.id) return { changed: false, app: appData };
  if (appData.system === true && appData.manifest?.system === true && appData.source === 'system-bundle') {
    // Bundled system packages are re-trusted by provenance, but integrity
    // still has to match the package before the trusted runtime metadata is
    // restored. A modified bundle therefore cannot become unrestricted.
    // SECURITY (2026-11-15 audit, finding M1): a record with NO integrity
    // block used to be unconditionally re-trusted (`!appData.integrity ||`
    // short-circuit) — and this path deliberately bypasses
    // AppRegistry.registerApp(), so the F2 system-bundle downgrade never
    // saw these records either. Combined with a fabricated registry entry
    // (HKNS/apps/installed write) that meant "system:true + no integrity"
    // re-materialized as verified/NovaByte System on every boot. A
    // first-party system package always carries an integrity record
    // (build-apps.mjs stamps one) — its absence is proof the record did
    // not come from the build, so refuse to restore trust and let the
    // record stand as the unverified row it effectively is.
    if (!appData.integrity) {
      console.warn('[BOOT] Bundled system record for', appData.id, 'has no integrity block — refusing to restore NovaByte System trust.');
    } else {
      try {
        const ok = await AppPackage.verifyIntegrity({
          novabyte_app: appData.novabyte_app,
          manifest: appData.manifest,
          files: appData.files || {},
          compiled_at: appData.compiled_at,
          integrity: appData.integrity,
        });
        if (ok) {
          appData.verified = true;
          appData.signer = 'NovaByte System';
          appData.revoked = false;
          appData.tampered = false;
          appData.system = true;
          return { changed: true, app: appData };
        }
      } catch (e) {
        console.warn('[BOOT] Bundled system integrity refresh failed for', appData.id, e);
      }
    }
  }
  if (!appData?.signature) return { changed: false, app: appData };

  // Older App Manager installs persisted only the manifest/files/signature and
  // dropped the two top-level fields that are part of the canonical signed
  // payload (`novabyte_app` and `compiled_at`). Reconstructing a signature
  // without those exact values can never succeed. For NBOSP-bundled first-
  // party packages, recover the missing envelope fields from the bundled
  // signed package, but only when its signature is byte-for-byte identical
  // to the installed record. This is a migration aid, not a trust bypass.
  if (appData.novabyte_app == null || appData.compiled_at == null || !appData.manifest) {
    try {
      const safeId = String(appData.id).replace(/[^a-zA-Z0-9._-]/g, '_');
      const response = await fetch(`js/apps/${safeId}.novaapp`, { cache: 'no-store' });
      if (response.ok) {
        const bundled = await response.json();
        if (bundled?.signature && bundled.signature === appData.signature) {
          if (appData.novabyte_app == null && bundled.novabyte_app != null) appData.novabyte_app = bundled.novabyte_app;
          if (appData.compiled_at == null && bundled.compiled_at != null) appData.compiled_at = bundled.compiled_at;
          if (!appData.manifest && bundled.manifest) appData.manifest = bundled.manifest;
        }
      }
    } catch (e) {
      console.warn('[BOOT] Could not recover legacy package envelope for', appData.id, e);
    }
  }
  if (typeof AppPackage === 'undefined' || typeof AppPackage.verifyAgainstTrustStore !== 'function' || typeof TrustStore === 'undefined' || typeof TrustStore.list !== 'function') {
    return { changed: false, app: appData };
  }

  // Envelope guard: the signature covers novabyte_app, manifest, files AND
  // compiled_at, byte-exact. A record that lost any of those (files-stripped
  // registry rows, pre-envelope IPC installs) reconstructs a DIFFERENT
  // payload, so verification is mathematically guaranteed to fail — and the
  // flip below would mark a perfectly intact app trusted:false. Skip the
  // re-check entirely for such records and keep their stored trust state.
  if (appData.files == null
      || appData.compiled_at == null
      || appData.novabyte_app == null) {
    // SECURITY (2026-12-21 audit, finding H2): a record that claims the
    // System tier but lost its verification envelope can never be
    // re-verified. Keep the stored flags only for records the boot
    // reconciler will legitimately re-feed (system-bundle); anything else
    // claiming system:true fails closed instead of staying trusted
    // forever.
    if (appData.system === true && appData.source !== 'system-bundle') {
      return { changed: true, app: Object.assign({}, appData, { verified: false, system: false }) };
    }
    return { changed: false, app: appData };
  }

  try {
    const pkg = {
      novabyte_app: appData.novabyte_app || 1,
      manifest: appData.manifest || {
        id: appData.id, name: appData.name, version: appData.version, entry: appData.entry,
        description: appData.description, author: appData.author, icon: appData.icon,
        type: appData.type, permissions: appData.permissions || [],
        optionalPermissions: appData.optionalPermissions || [],
        defaultSize: appData.defaultSize, minSize: appData.minSize, maxSize: appData.maxSize,
        resizable: appData.resizable, frame: appData.frame, categories: appData.categories,
        handles: appData.handles
      },
      files: appData.files || {},
      signature: appData.signature,
      compiled_at: appData.compiled_at,
      signing: appData.signing || undefined,
      integrity: appData.integrity || null,
    };
    const revocationCheck = typeof TrustStore.isRevoked === 'function' ? TrustStore.isRevoked : undefined;
    const result = await AppPackage.verifyAgainstTrustStore(pkg, TrustStore.list(), revocationCheck);
    const verified = !!result.trusted && !result.revoked;
    const signer = verified ? (result.signer || null) : null;
    const system = verified && signer === 'NovaByte System' && appData?.manifest?.system === true;
    const changed = appData.verified !== verified ||
      (appData.signer || null) !== signer ||
      (!!appData.revoked) !== !!result.revoked ||
      appData.system !== system;
    if (changed) {
      appData.verified = verified;
      appData.signer = signer;
      appData.revoked = !!result.revoked;
      appData.system = system;
      if (verified) appData.tampered = false;
    }
    return { changed, app: appData };
  } catch (e) {
    console.warn('[BOOT] Trust refresh failed for', appData.id, e);
    return { changed: false, app: appData };
  }
}

// `userOnly` re-registers just the mounted account's own apps (see
// reloadUserNovaApps); bundled system packages are machine-wide and were
// already registered at boot.
async function loadInstalledNovaApps({ userOnly = false } = {}) {
  // The inventory is registry-backed (HKNS/apps/installed for system
  // packages, the account's HKNU/apps/installed for its own installs, both
  // through the package store); the localStorage key is only the
  // pre-registry fallback.
  const storedApps = window.NovaAppPackageStore?.loadRegistry
    ? NovaAppPackageStore.loadRegistry()
    : Storage.get(KEYS.INSTALLED_APPS, []);
  const isMachineApp = app => window.RegistrySystemState?.isMachineApp?.(app) === true;
  const listed = userOnly ? storedApps.filter(app => !isMachineApp(app)) : storedApps;
  const apps = window.NovaAppPackageStore?.hydrateApps
    ? await NovaAppPackageStore.hydrateApps(listed)
    : listed;

  let trustRegistryChanged = false;
  for (let i = 0; i < apps.length; i++) {
    const appData = apps[i];
    if (!appData.files) {
      console.warn('[BOOT] Installed package files missing for', appData.id);
      continue;
    }

    // Re-evaluate trust at startup instead of blindly trusting the cached
    // `verified` boolean from a previous install. This repairs stale
    // `verified:false` metadata after a correctly signed package is
    // reinstalled, and catches a signature that no longer matches the
    // stored package before the app is exposed as trusted.
    const trust = await refreshInstalledAppTrust(appData);
    trustRegistryChanged = trustRegistryChanged || trust.changed;

    // AppPackage.installPackage() registers a lightweight AppRegistry config
    // before this pass, but that config omits the hydrated package files.
    // Always rebuild from the hydrated package so host launchers and other
    // package consumers receive their complete files and trust metadata.
    registerWithFiles(appData);
  }

  if (trustRegistryChanged && window.NovaAppPackageStore?.saveRegistry) {
    try {
      // A user-only pass must write the whole list back: saving just the
      // account's apps would drop the system packages from the machine list.
      const toSave = userOnly ? [...storedApps.filter(isMachineApp), ...apps] : apps;
      NovaAppPackageStore.saveRegistry(toSave);
    } catch (e) {
      console.warn('[BOOT] Failed to persist refreshed package trust state:', e);
    }
  }

  // ── Post-install revocation re-check ──────────────────────────
  // verifyAgainstTrustStore only ever ran once, at install time. If
  // NovaByte revokes a signature *after* someone already installed
  // that app, nothing previously re-checked it — the app just kept
  // running as "verified" forever, silently. This scan runs on every
  // boot so a newly-revoked app gets surfaced the next time NBOSP
  // starts, regardless of whether App Manager is ever opened.
  scanForRevokedApps(apps).catch(e =>
    console.error('[BOOT] Revocation scan failed:', e));
}

/**
 * Account switch: swap the registered third-party .novaapps over to the
 * account that just mounted. Boot registers installed apps once, before
 * anyone is signed in, so without this a second user would keep seeing the
 * previous user's apps (and none of their own) until a reload.
 */
async function reloadUserNovaApps() {
  const isMachineApp = app => window.RegistrySystemState?.isMachineApp?.(app) === true;
  for (const id of Object.keys(OS.apps)) {
    const cfg = OS.apps[id];
    // Built-in JS apps carry no package files and system packages are
    // machine-wide; what's left is the previous account's installs.
    if (!cfg?.files || isMachineApp(cfg)) continue;
    delete OS.apps[id];
    const index = APP_REGISTRY.findIndex(app => app.id === id);
    if (index > -1) APP_REGISTRY.splice(index, 1);
  }
  await loadInstalledNovaApps({ userOnly: true });
}

const g = (typeof window !== 'undefined' ? window : globalThis);
g.registerWithFiles = registerWithFiles;
g.refreshInstalledAppTrust = refreshInstalledAppTrust;
g.loadInstalledNovaApps = loadInstalledNovaApps;
g.reloadUserNovaApps = reloadUserNovaApps;

export { registerWithFiles, refreshInstalledAppTrust, loadInstalledNovaApps, reloadUserNovaApps };
