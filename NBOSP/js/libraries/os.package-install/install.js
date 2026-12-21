'use strict';

// os.package-install — installation and uninstall coordination.
//
// Extracted verbatim from js/platform/core/app-package.js.
// installPackage
// (verification, integrity-only rescue, validation, content scan, downgrade
// and build-counter checks, close-first replacement, registry + package
// store persistence), closeRunningAppInstances, assertBuildCounter,
// compareVersions, assertVersionNotDowngrade and uninstallPackage.

const { AppPackage, _getNxf, _signingPayload, NOVAAPP_FORMAT_VERSION, DEFAULT_SIGNING_METHOD } = (typeof window !== 'undefined' ? window : globalThis).AppPackageKit;
const verifyAgainstTrustStore = AppPackage.verifyAgainstTrustStore;
const fingerprintPublicKey = AppPackage.fingerprintPublicKey;
const verifyIntegrity = AppPackage.verifyIntegrity;
const resolveLibraries = AppPackage.resolveLibraries;
const validateManifest = AppPackage.validateManifest;
const validatePackageFiles = AppPackage.validatePackageFiles;
const scanPackageContent = AppPackage.scanPackageContent;

  // ─── Install / uninstall ─────────────────────────────────────────────────────

  /**
   * Shut every running instance of one app down BEFORE its install is
   * replaced: open windows (forceKill — a system:background:live grant must
   * not turn this into an orphaned webview running the old code against a
   * half-replaced install) and backgrounded sandboxes. Same shape as
   * AppRegistry.unregisterApp()'s shutdown block and App Manager's
   * replace-flow helper; kept here so every force-replace funnelled through
   * installPackage() (Packages tool "Force overwrite", MyAppsManager
   * forced installs, the boot reconciler and the system-bundle watcher —
   * both no-ops at their call time) gets the ordering for free. Defensive
   * typeof guards throughout: this module also runs in bare test VMs where
   * WM/AppSandbox/Notify/OS don't exist, and on hosts where nothing is
   * running yet (boot) — in both cases it silently does nothing.
   * Returns whether any window was open (callers may relaunch after swap).
   */
  async function closeRunningAppInstances(appId) {
    let hadWindows = false;
    if (typeof WM !== 'undefined' && WM.closeWindow && typeof OS !== 'undefined' && OS.windows) {
      const openWindowIds = [];
      for (const [wid, wstate] of OS.windows) {
        if (wstate && wstate.appId === appId) openWindowIds.push(wid);
      }
      hadWindows = openWindowIds.length > 0;
      await Promise.all(openWindowIds.map(wid => WM.closeWindow(wid, { forceKill: true })));
    }
    if (typeof AppSandbox !== 'undefined' && AppSandbox.getAllSandboxes) {
      for (const sandbox of AppSandbox.getAllSandboxes()) {
        if (sandbox && sandbox.appId === appId && sandbox.backgrounded) {
          await AppSandbox.terminateBackground(sandbox.sandboxId);
          if (typeof Notify !== 'undefined' && Notify.unpin) Notify.unpin(`pin_bg_${appId}`);
        }
      }
    }
    return hadWindows;
  }

  async function installPackage(pkg, options = {}) {
    let verified = false;
    let signer = null;
    let signerIdentity = null;
    if (pkg?.manifest?.kind === 'library') {
      throw new Error('Library packages must be installed through an app library reference');
    }

    if (!options.skipVerify) {
      // Settings is shipped as a first-party built-in system bundle. This
      // package is rebuilt together with the OS, so its runtime content is
      // authoritative when boot is reconciling the bundled copy. Keep this
      // exception narrow to the Settings id + system-bundle source; normal
      // user-installed packages still require cryptographic verification.
      if (options.source === 'system-bundle' && pkg?.manifest?.system === true && pkg?.manifest?.id) {
        // Bundled system packages are trusted by immutable build provenance,
        // not by a copied signature field. Integrity is still mandatory below,
        // and the boot reconciler only feeds packages named by the generated
        // first-party manifest into this path.
        verified = true;
        signer = 'NovaByte System';
        // SECURITY (2026-12-21 audit, finding C2): the comment above said
        // integrity is mandatory below, but nothing actually checked it on
        // this branch. A bundled package that carries integrity hashes must
        // still pass them — otherwise a tampered bundle file served over
        // plain HTTP installs as System-verified with no check at all.
        if (pkg.integrity && !await verifyIntegrity(pkg)) {
          throw new Error('Bundled system package failed its integrity check');
        }
        const systemKey = (options.trustStore
          || (typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function' ? TrustStore.list() : []))
          .find(entry => entry.name === signer)?.publicKey;
        if (systemKey) signerIdentity = await fingerprintPublicKey(systemKey);
      } else {
      const trustStore = options.trustStore || [];
      const result = await verifyAgainstTrustStore(pkg, trustStore, options.revocationCheck);
      verified = result.trusted;
      signer = result.signer;
      signerIdentity = result.signerIdentity || null;
      // Integrity-only rescue: when the caller enabled the fallback and the
      // package carries genuine recorded hashes that still match, the
      // install is marked verified with signer 'integrity-only' — the
      // contents provably match what was built, even though the signer is
      // unknown. This runs before the allowUnverified bypass so a caller
      // passing both flags gets the more truthful status, and
      // verifyIntegrity()'s fail-closed 'none'/missing-digest handling keeps
      // packages that never recorded hashes off this path.
      if (!verified && options.allowIntegrityFallback && await verifyIntegrity(pkg)) {
        verified = true;
        signer = signer || 'integrity-only';
      }
      if (!verified && !options.allowUnverified) {
        const msg = 'Package signature did not match any trusted signer and integrity check failed';
        if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'Packages', category: 'packages', severity: 'error', message: `Install failed for ${pkg?.manifest?.id || '(unknown)'}: ${msg}`, data: { appId: pkg?.manifest?.id, reason: 'signature' } });
        }
        throw new Error(msg);
      }
      }
    }

    const resolvedLibraries = await resolveLibraries(pkg, {
      trustStore: options.trustStore,
      revocationCheck: options.revocationCheck,
      systemLibraryCatalog: options.systemLibraryCatalog,
      fetchImpl: options.fetchImpl,
    });

    const validation = validateManifest(pkg.manifest);
    const packageFileErrors = validatePackageFiles(pkg.manifest, pkg.files);
    if (packageFileErrors.length > 0) {
      validation.errors.push(...packageFileErrors);
      validation.valid = false;
    }
    const unitFileErrors = _getNxf()?.validatePackageFiles(pkg.manifest, pkg.files) || [];
    if (unitFileErrors.length > 0) {
      validation.errors.push(...unitFileErrors);
      validation.valid = false;
    }
    if (!validation.valid) {
      const msg = `Invalid manifest: ${validation.errors.join(', ')}`;
      if (typeof EventLog !== 'undefined') {
            EventLog.log({ app: 'Packages', category: 'packages', severity: 'error', message: `Install failed for ${pkg?.manifest?.id || '(unknown)'}: ${msg}`, data: { appId: pkg?.manifest?.id, reason: 'manifest' } });
      }
      throw new Error(msg);
    }
    // The heuristic scanner is for app packages from external sources.
    // System packages are trusted only after OS-signature verification or
    // through the boot-only system-bundle provenance path above.
    const system = verified && signer === 'NovaByte System' && pkg.manifest?.system === true;
    if (!system) await scanPackageContent(pkg);
    // SECURITY (2026-11-15 audit, finding L5): every pkg.files key must pass
    // the same shape gate as entry/guestEntry. NovaAppPackageStore.installApp
    // already rejects bad keys (normalizePackagePath) — but its throw was
    // caught right below and downgraded to a console.warn, so the app
    // registered in-memory WITH its files while never persisting them: after
    // a reload the install was silently broken (registry row, no bundle).
    // Validating here turns a bad key into a rejected install up front, and
    // the store write can no longer fail for a shape this gate passed.
    if (pkg.files && typeof pkg.files === 'object') {
      const UNSAFE_FILE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
      for (const fileKey of Object.keys(pkg.files)) {
        if (UNSAFE_FILE_KEYS.has(fileKey)
          || fileKey.includes('\\') || fileKey.includes(':') || /[\x00-\x1f\x7f]/.test(fileKey)
          || fileKey.startsWith('/') || fileKey.split('/').some(seg => seg === '.' || seg === '..' || seg === '')) {
          const msg = `Invalid package file key: ${JSON.stringify(fileKey)}`;
          if (typeof EventLog !== 'undefined') {
            EventLog.log({ app: 'Packages', category: 'packages', severity: 'error', message: `Install failed for ${pkg.manifest.id}: ${msg}`, data: { appId: pkg.manifest.id, reason: 'file-key' } });
          }
          throw new Error(msg);
        }
      }
    }
    if (pkg.manifest.permissions?.includes('system:root')
      && typeof pkg.files?.[pkg.manifest.unrestrictedEntry] !== 'string') {
      const msg = `Root package is missing unrestrictedEntry file "${pkg.manifest.unrestrictedEntry}"`;
      if (typeof EventLog !== 'undefined') {
        EventLog.log({
          app: 'Packages',
          category: 'security',
          severity: 'error',
          message: `Install failed for ${pkg.manifest.id}: ${msg}`,
          data: { appId: pkg.manifest.id, permission: 'system:root', action: 'root-package-invalid' },
        });
      }
      throw new Error(msg);
    }

    const existing = (typeof AppRegistry !== 'undefined') && AppRegistry?.getApp(pkg.manifest.id);
    if (existing && options.source !== 'system-bundle') {
      assertVersionNotDowngrade(pkg, existing, options);
    }
    await assertBuildCounter(pkg, existing, {
      verified,
      signerIdentity,
      trustStore: options.trustStore
        || (typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function' ? TrustStore.list() : []),
      revocationCheck: options.revocationCheck
        || (typeof TrustStore !== 'undefined' && typeof TrustStore.isRevoked === 'function' ? TrustStore.isRevoked : undefined),
    });
    const previousOwnerId = existing
      ? (typeof AppOwnership !== 'undefined' ? AppOwnership.ownerIdForRecord(existing) : null)
      : null;
    let legacyDataOwnerId = null;
    if (existing && verified && signerIdentity && existing.verified === true) {
      const trustStore = options.trustStore
        || (typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function' ? TrustStore.list() : []);
      const previousTrust = await verifyAgainstTrustStore(existing, trustStore, options.revocationCheck);
      if (previousTrust.trusted && previousTrust.signerIdentity === signerIdentity) {
        legacyDataOwnerId = `signer:${signerIdentity}`;
      }
    }
    if (existing && !options.force) {
      const msg = `App ${pkg.manifest.id} is already installed. Use force option to overwrite.`;
      if (typeof EventLog !== 'undefined') {
          EventLog.log({ app: 'Packages', category: 'packages', severity: 'error', message: msg, data: { appId: pkg.manifest.id, reason: 'duplicate' } });
      }
      throw new Error(msg);
    }

    // Close-first (2026-11-16): reaching here with an `existing` install
    // means this install REPLACES it. Every running instance of the old
    // app — open windows and backgrounded sandboxes — must be shut down
    // BEFORE the registry entry below and the package-store record are
    // swapped underneath it; otherwise the live window keeps executing the
    // old code against a half-replaced install. App Manager's dialog flow
    // closes on its own before calling its store writes; this covers every
    // other force-replace surface (Packages tool, MyAppsManager, future
    // callers). At boot-reconcile time nothing is running, and the
    // system-bundle watcher closes before it gets here, so both are no-ops.
    if (existing) {
      await closeRunningAppInstances(pkg.manifest.id);
    }

    // A package may declare itself as a system app, but that declaration
    // only has authority when the package has been cryptographically
    // verified against the dedicated System signing key — a separate,
    // more tightly held key from the general trusted-signing one (see
    // trust-store.js's 'NovaByte System' entry). Checking against the
    // general trusted-signing entry here would let any reviewed
    // third-party app claim system: true, which defeats the point of
    // having a separate system key at all. The manifest flag is part of
    // the signed payload, so it cannot be changed after signing.
    const appConfig = {
      ...pkg.manifest,
      manifest:      pkg.manifest,
      files:         pkg.files,
      signature:     pkg.signature,
      signing:       pkg.signing,
      integrity:     pkg.integrity,
      libraryHashes: resolvedLibraries.hashes,
      novabyte_app:  pkg.novabyte_app,
      compiled_at:   pkg.compiled_at,
      verified,
      signer,
      signerIdentity,
      legacyDataOwnerId,
      system,
      source:        options.source || 'file',
      installedDate: new Date().toISOString()
    };

    const registered = (typeof AppRegistry !== 'undefined') &&
      AppRegistry?.registerApp(appConfig, { force: !!options.force });

    if (!registered) {
      throw new Error(`AppRegistry could not register ${appConfig.id}`);
    }

    const packageStore = window.NovaAppPackageStore;
    if (!packageStore || typeof packageStore.installApp !== 'function') {
      AppRegistry.unregisterApp(appConfig.id);
      throw new Error('NovaAppPackageStore is unavailable; the app was not persisted');
    }

    try {
      await packageStore.installApp({
        novabyte_app: pkg.novabyte_app,
        compiled_at: pkg.compiled_at,
        id: appConfig.id,
        name: appConfig.name,
        version: appConfig.version,
        entry: appConfig.entry,
        icon: appConfig.icon,
        description: appConfig.description || '',
        category: appConfig.category || 'other',
        permissions: appConfig.permissions || [],
        optionalPermissions: appConfig.optionalPermissions || [],
        files: appConfig.files || {},
        signature: appConfig.signature,
        verified,
        signer,
        signerIdentity,
        ownerId: registered.ownerId,
        legacyDataOwnerId: registered.legacyDataOwnerId,
        legacyPartitionOwnerId: registered.legacyPartitionOwnerId,
        partitionId: registered.partitionId,
        partitionByOwner: registered.partitionByOwner,
        dataSegmentByOwner: registered.dataSegmentByOwner,
        system: appConfig.system,
        source: appConfig.source,
        installedDate: appConfig.installedDate,
        manifest: pkg.manifest,
        signing: pkg.signing,
        integrity: pkg.integrity,
        libraryPackages: resolvedLibraries.packages,
        libraryHashes: resolvedLibraries.hashes,
      });
      if (legacyDataOwnerId && previousOwnerId && previousOwnerId !== registered.ownerId
        && typeof AppPermissionManager !== 'undefined'
        && typeof AppPermissionManager.migrateOwner === 'function') {
        await AppPermissionManager.migrateOwner(appConfig.id, previousOwnerId, registered.ownerId);
      }
      if (legacyDataOwnerId && previousOwnerId && previousOwnerId !== registered.ownerId
        && typeof AppSandbox !== 'undefined'
        && typeof AppSandbox.migrateOwnerData === 'function') {
        await AppSandbox.migrateOwnerData(appConfig.id, previousOwnerId, registered.ownerId);
      }
    } catch (error) {
      console.error('[AppPackage] Failed to persist installed app to NovaAppPackageStore:', error);
      let rollbackError = null;
      if (existing) {
        try {
          if (!existing.files || typeof existing.files !== 'object') {
            throw new Error('The previous package contents are unavailable for rollback');
          }
          await packageStore.installApp(existing);
          if (!AppRegistry.registerApp(existing, { force: true })) {
            throw new Error('The previous app registration could not be restored');
          }
        } catch (rollbackFailure) {
          rollbackError = rollbackFailure;
          AppRegistry.unregisterApp(appConfig.id);
        }
      } else {
        AppRegistry.unregisterApp(appConfig.id);
        try {
          await packageStore.removeApp(appConfig.id, { updateRegistry: false });
        } catch (cleanupError) {
          rollbackError = cleanupError;
        }
      }

      const message = rollbackError
        ? `Failed to persist ${appConfig.id}; rollback also failed: ${rollbackError.message}`
        : `Failed to persist ${appConfig.id}`;
      throw new Error(message, { cause: error });
    }

    if (typeof EventLog !== 'undefined') {
      EventLog.log({
        app: 'Packages',
        category: 'packages',
        severity: validation.warnings.length ? 'warn' : 'info',
        message: `Installed ${pkg.manifest.id}${verified ? '' : ' (unverified)'}`,
        data: { appId: pkg.manifest.id, verified, signer, source: appConfig.source, warnings: validation.warnings },
      });
    }
    return { success: true, app: registered, verified, signer, signerIdentity, warnings: validation.warnings };
  }

  async function assertBuildCounter(pkg, existing, options = {}) {
    const incomingBuild = pkg?.manifest?.buildNumber;
    if (incomingBuild !== undefined
      && (!Number.isSafeInteger(incomingBuild) || incomingBuild < 1)) {
      throw new Error('Package manifest buildNumber must be a positive safe integer');
    }

    const incomingIdentity = options.verified === true
      && typeof options.signerIdentity === 'string'
      && /^sha256:[a-f0-9]{64}$/i.test(options.signerIdentity)
      ? options.signerIdentity.toLowerCase()
      : null;
    if (incomingBuild !== undefined && !incomingIdentity) {
      throw new Error('Package buildNumber requires a trusted signature');
    }

    const installedManifest = existing?.manifest && typeof existing.manifest === 'object'
      ? existing.manifest
      : existing;
    const installedBuild = installedManifest?.buildNumber;
    if (!existing || installedBuild === undefined) return true;
    if (incomingBuild === undefined) {
      throw new Error(`Package buildNumber is required to replace installed build ${installedBuild} for ${pkg.manifest.id}`);
    }

    const trustStore = Array.isArray(options.trustStore) ? options.trustStore : [];
    let installedIdentity = existing.verified === true
      && existing.revoked !== true
      && existing.tampered !== true
      && typeof existing.signerIdentity === 'string'
      && /^sha256:[a-f0-9]{64}$/i.test(existing.signerIdentity)
      ? existing.signerIdentity.toLowerCase()
      : null;
    if (!installedIdentity && existing.signature && trustStore.length > 0) {
      const previousTrust = await verifyAgainstTrustStore(existing, trustStore, options.revocationCheck);
      if (previousTrust.trusted) installedIdentity = previousTrust.signerIdentity;
    }
    if (!incomingIdentity || installedIdentity !== incomingIdentity) return true;

    if (!Number.isSafeInteger(installedBuild) || installedBuild < 1) {
      throw new Error(`Installed buildNumber for ${pkg.manifest.id} is invalid; refusing replacement`);
    }
    if (incomingBuild < installedBuild) {
      throw new Error(`Package buildNumber ${incomingBuild} is lower than installed build ${installedBuild} for ${pkg.manifest.id}`);
    }
    if (incomingBuild === installedBuild
      && _signingPayload(pkg) !== _signingPayload(existing)) {
      throw new Error(`Package buildNumber ${incomingBuild} has different signed contents than the installed package for ${pkg.manifest.id}`);
    }
    return true;
  }

  function compareVersions(left, right) {
    const parse = value => typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value)
      ? value.split('.').map(part => part.replace(/^0+(?=\d)/, ''))
      : null;
    const a = parse(left);
    const b = parse(right);
    if (!a || !b) return null;
    for (let index = 0; index < 3; index++) {
      if (a[index].length !== b[index].length) return a[index].length > b[index].length ? 1 : -1;
      if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
    }
    return 0;
  }

  function assertVersionNotDowngrade(pkg, existing, options = {}) {
    const incoming = pkg?.manifest?.version;
    const installed = existing?.manifest?.version || existing?.version;
    if (compareVersions(incoming, installed) === -1 && options.allowDowngrade !== true) {
      throw new Error(`Package version ${incoming} is lower than installed version ${installed}; explicit downgrade confirmation is required`);
    }
  }

  async function uninstallPackage(appId) {
    if (typeof AppSandbox === 'undefined'
        || typeof AppSandbox.uninstallThroughAppManagement !== 'function') {
      throw new Error('App Manager uninstall service is unavailable');
    }
    const outcome = await AppSandbox.uninstallThroughAppManagement(appId);
    const result = outcome?.app?.id === appId;
    if (outcome?.cleanupErrors?.length) {
      console.warn(`[AppPackage] Uninstall cleanup failed for ${appId}:`, outcome.cleanupErrors);
    }
    if (typeof EventLog !== 'undefined') {
      EventLog.log({
        app: 'Packages',
        category: 'packages',
        severity: result ? 'info' : 'warn',
        message: result ? `Uninstalled ${appId}` : `Uninstall failed for ${appId} (not found)`,
        data: { appId, action: 'uninstall' },
      });
    }
    return result;
  }


// --- Facade attachment -------------------------------------------------------
AppPackage.installPackage = installPackage;
AppPackage.assertBuildCounter = assertBuildCounter;
AppPackage.compareVersions = compareVersions;
AppPackage.assertVersionNotDowngrade = assertVersionNotDowngrade;
AppPackage.uninstallPackage = uninstallPackage;
AppPackage.closeRunningAppInstances = closeRunningAppInstances;

export { installPackage, assertBuildCounter, compareVersions, assertVersionNotDowngrade, uninstallPackage, closeRunningAppInstances };
