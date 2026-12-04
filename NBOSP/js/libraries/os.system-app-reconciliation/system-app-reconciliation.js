'use strict';

// os.system-app-reconciliation — bundled NovaApp reconciliation.
//
// Extracted verbatim from js/core/core/boot.js (shared-JavaScript-to-
// NovaLib refactor, split map item 4): reconcileBundledNovaApps —
// re-register every bundled .novaapp package against the package store,
// remove stale bundled system apps, and stamp trusted runtime metadata.
//
// Boundary correction (documented): the split map said "inside
// startServices"; in the source the pass runs from boot() step 8 (after
// settings/UI) — the orchestrator calls this global at that exact point.
// registerWithFiles lives in os.installed-app-loading (the loading pass
// uses it; reconciliation does not).

/**
 * Re-register any .novaapp packages the user has previously installed.
 * Called at idle time after boot — safe to call manually if needed.
 */
async function reconcileBundledNovaApps() {
  let bundles = [];
  try {
    const response = await fetch('js/apps/novaapp-manifest.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`manifest ${response.status}`);
    const parsed = await response.json();
    bundles = Array.isArray(parsed) ? parsed.filter(x => x && x.id && x.file) : [];
  } catch (e) {
    console.warn('[BOOT] Bundled NovaApp manifest unavailable:', e);
    return;
  }

  const store = window.NovaAppPackageStore;
  if (!store?.loadRegistry || !store?.saveRegistry) return;
  const trustStore = typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function' ? TrustStore.list() : [];
  const revocationCheck = typeof TrustStore !== 'undefined' && typeof TrustStore.isRevoked === 'function' ? TrustStore.isRevoked : undefined;
  let registry = store.loadRegistry();
  const bundleIds = new Set(bundles.map(b => b.id));

  const removeBundledSystem = async (id, reason) => {
    const stored = registry.find(a => a.id === id);
    if (!stored) return;
    const isBundledSystem = stored.system === true && (stored.signer === 'NovaByte System' || stored.source === 'system-bundle' || stored.manifest?.system === true);
    if (!isBundledSystem) return;
    console.warn(`[BOOT] Removing stale bundled system app (${reason}):`, id);
    try {
      if (typeof AppRegistry !== 'undefined' && AppRegistry.uninstallApp) {
        await AppRegistry.uninstallApp(id, { force: true });
      } else if (store.removeApp) {
        await store.removeApp(id, { force: true });
      }
    } catch (e) {
      console.warn('[BOOT] Failed removing stored package', id, e);
    }
    registry = registry.filter(a => a.id !== id);
    store.saveRegistry(registry);
  };

  // Anything previously installed as a bundled system package but no longer
  // present in the current build manifest must disappear from the package
  // registry. This is what makes deleting/moving a .novaapp actually matter.
  for (const stored of registry.slice()) {
    if (stored?.system === true && (stored.signer === 'NovaByte System' || stored.source === 'system-bundle' || stored.manifest?.system === true) && !bundleIds.has(stored.id)) {
      await removeBundledSystem(stored.id, 'not present in bundled manifest');
    }
  }

  for (const bundle of bundles) {
    if (bundle.systemService === true) continue;

    let pkg;
    try {
      if (typeof window.AppLoaderOptimizer?.getPackage === 'function') {
        pkg = await window.AppLoaderOptimizer.getPackage(bundle.file, bundle.cacheKey);
      } else {
        const response = await fetch(bundle.file, { cache: 'no-cache' });
        if (response.status === 404) {
          await removeBundledSystem(bundle.id, 'source file missing');
          continue;
        }
        if (!response.ok) throw new Error(`package ${response.status}`);
        pkg = await response.json();
      }
    } catch (e) {
      if (e?.status === 404) {
        await removeBundledSystem(bundle.id, 'source file missing');
        continue;
      }
      console.warn('[BOOT] Failed to read bundled NovaApp', bundle.id, e);
      continue;
    }

    if (!pkg?.manifest?.id || pkg.manifest.id !== bundle.id || pkg.manifest.system !== true) {
      console.warn('[BOOT] Ignoring invalid bundled NovaApp manifest:', bundle.file);
      continue;
    }

    const stored = registry.find(a => a.id === bundle.id);
    const systemTrustMetadataCurrent = pkg.manifest.system !== true || (
      typeof pkg.integrity?.payloadHash === 'string' &&
      pkg.integrity.payloadHash.length > 0 &&
      stored?.system === true &&
      stored?.verified === true &&
      stored?.signer === 'NovaByte System' &&
      stored?.source === 'system-bundle' &&
      stored?.manifest?.system === true &&
      stored?.integrity?.payloadHash === pkg.integrity?.payloadHash
    );
    const samePackage = stored &&
      stored.signature === pkg.signature &&
      stored.version === pkg.manifest.version &&
      stored.compiled_at === pkg.compiled_at &&
      (!pkg.integrity?.payloadHash || stored.integrity?.payloadHash === pkg.integrity.payloadHash) &&
      systemTrustMetadataCurrent;
    if (samePackage) continue;

    try {
      console.log('[BOOT] Reconciling bundled NovaApp:', bundle.id, pkg.manifest.version);
      await AppPackage.installPackage(pkg, { force: true, source: 'system-bundle', trustStore, revocationCheck });

      const runtimeApp = typeof AppRegistry !== 'undefined' && AppRegistry.getApp
        ? AppRegistry.getApp(bundle.id)
        : null;
      const metadata = store.toMetadata(runtimeApp || { ...pkg.manifest, files: pkg.files, signature: pkg.signature, verified: true, signer: 'NovaByte System', system: true, source: 'system-bundle', manifest: pkg.manifest, novabyte_app: pkg.novabyte_app, compiled_at: pkg.compiled_at });
      registry = registry.filter(a => a.id !== bundle.id);
      registry.push(metadata);
      store.saveRegistry(registry);
    } catch (e) {
      console.error('[BOOT] Failed to reconcile bundled NovaApp', bundle.id, e);
    }
  }

  window.AppLoaderOptimizer?.clear?.();
}

const g = (typeof window !== 'undefined' ? window : globalThis);
g.reconcileBundledNovaApps = reconcileBundledNovaApps;

export { reconcileBundledNovaApps };
