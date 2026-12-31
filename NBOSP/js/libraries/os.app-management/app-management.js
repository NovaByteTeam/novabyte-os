function cleanupTask(errors, appId, label, action) {
  return Promise.resolve()
    .then(action)
    .catch(error => {
      errors.push({ step: label, message: error?.message || String(error) });
      console.warn(`[AppManagement] ${label} failed for ${appId}:`, error);
    });
}

function uninstallStorePolicies(app) {
  const stores = app.manifest?.stores;
  if (stores === undefined) return {};
  if (!stores || typeof stores !== 'object' || Array.isArray(stores)) {
    throw new Error('Installed app has an invalid stores declaration');
  }
  const supported = new Set(['files', 'secrets', 'alarms', 'config']);
  for (const [name, policy] of Object.entries(stores)) {
    if (!supported.has(name)) throw new Error(`Installed app declares unsupported store "${name}"`);
    if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
      throw new Error(`Installed app has an invalid stores.${name} declaration`);
    }
    if (Object.keys(policy).some(key => key !== 'onUninstall')) {
      throw new Error(`Installed app has unsupported stores.${name} policy fields`);
    }
    if (policy.onUninstall !== undefined && !['delete', 'keep'].includes(policy.onUninstall)) {
      throw new Error(`Installed app has an invalid stores.${name}.onUninstall policy`);
    }
  }
  return stores;
}

export async function uninstallApp(appId) {
  if (typeof appId !== 'string' || !appId) {
    throw new TypeError('An installed app id is required');
  }

  const packageStore = window.NovaAppPackageStore;
  if (typeof packageStore?.loadRegistry !== 'function') {
    throw new Error('Installed app registry is unavailable');
  }
  const app = packageStore.loadRegistry().find(record => record?.id === appId);
  if (!app) throw new Error(`Installed app "${appId}" was not found`);
  if (app.system === true || app.manifest?.system === true) {
    throw new Error(`System app "${appId}" cannot be uninstalled`);
  }
  const stores = uninstallStorePolicies(app);
  const policyFor = name => stores[name]?.onUninstall || 'delete';

  const registry = window.AppRegistry;
  if (typeof registry?.uninstallApp !== 'function') {
    throw new Error('App registry uninstall service is unavailable');
  }
  if (!await registry.uninstallApp(appId)) {
    throw new Error(`App registry refused to uninstall "${appId}"`);
  }

  const errors = [];
  const sandbox = window.AppSandbox;
  await cleanupTask(errors, appId, 'alarm timers', () => {
    if (typeof sandbox?.pauseAppAlarms !== 'function') throw new Error('App alarm timer control is unavailable');
    return sandbox.pauseAppAlarms(appId);
  });
  await cleanupTask(errors, appId, 'storage partition', () => sandbox?.clearAppPartition?.(appId));
  await cleanupTask(errors, appId, 'app storage', () => sandbox?.storageClear?.(appId));
  await cleanupTask(errors, appId, 'storage ledger', () => sandbox?.storageLedger?.removeApp?.(appId));
  await cleanupTask(errors, appId, 'app data', async () => {
    const dirs = window.AppDirs;
    if (typeof dirs?.removeAppDataStores === 'function') {
      return dirs.removeAppDataStores(appId, {
        keepFiles: policyFor('files') === 'keep',
        keepConfig: policyFor('config') === 'keep',
        removeMappedFiles: stores.files?.onUninstall === 'delete',
        removeMappedConfig: stores.config?.onUninstall === 'delete',
      });
    }
    if (policyFor('files') === 'keep' || policyFor('config') === 'keep') {
      throw new Error('Selective app data cleanup is unavailable');
    }
    if (typeof dirs?.removeAppData !== 'function') throw new Error('App data cleanup is unavailable');
    return dirs.removeAppData(appId);
  });
  if (policyFor('secrets') !== 'keep') {
    await cleanupTask(errors, appId, 'app secrets', () => {
      if (typeof window.AppSecrets?.removeApp !== 'function') throw new Error('App secrets cleanup is unavailable');
      const result = window.AppSecrets.removeApp(appId);
      if (result?.persisted === false) throw new Error('App secrets could not be removed from persistent storage');
      return result;
    });
  }
  if (policyFor('alarms') !== 'keep') {
    await cleanupTask(errors, appId, 'app alarms', () => {
      if (typeof sandbox?.clearAppAlarms !== 'function') throw new Error('App alarm cleanup is unavailable');
      return sandbox.clearAppAlarms(appId);
    });
  }
  await cleanupTask(errors, appId, 'permissions', () => window.AppPermissionManager?.revokeAllPermissions?.(appId));
  await cleanupTask(errors, appId, 'notifications', () => window.Notify?.removeAllAppState?.(appId));
  // Sandbox-side per-app state that outlives the registry entry: the push
  // registration and queued messages, the inbound share queue, and the
  // retained file handles (otherwise inherited by a reinstall).
  await cleanupTask(errors, appId, 'push registration', () => {
    if (typeof window.SandboxIpcKit?.clearPushStateForApp !== 'function') throw new Error('Push state cleanup is unavailable');
    return window.SandboxIpcKit.clearPushStateForApp(appId);
  });
  await cleanupTask(errors, appId, 'inbound share queue', () => {
    if (typeof window.SandboxIpcKit?.clearShareQueueForApp !== 'function') throw new Error('Share queue cleanup is unavailable');
    return window.SandboxIpcKit.clearShareQueueForApp(appId);
  });
  await cleanupTask(errors, appId, 'retained file handles', () => {
    if (typeof window.SandboxHostServicesKit?.clearPersistedHandles !== 'function') throw new Error('Retained handle cleanup is unavailable');
    return window.SandboxHostServicesKit.clearPersistedHandles(appId, app.signer);
  });
  // The tray icon and the autofill provider registration outlive the app's
  // sandboxes by design; an uninstalled app must leave neither behind.
  await cleanupTask(errors, appId, 'tray icon and autofill provider', () => {
    if (typeof window.SandboxHostServicesKit?.forgetHostServicesForApp !== 'function') throw new Error('Host-service cleanup is unavailable');
    return window.SandboxHostServicesKit.forgetHostServicesForApp(appId);
  });

  await cleanupTask(errors, appId, 'pinned app settings', () => {
    const settings = window.OS?.settings;
    if (!settings?.get || !settings?.set) return;
    settings.set('pinnedApps', (settings.get('pinnedApps') || []).filter(id => id !== appId));
  });
  await cleanupTask(errors, appId, 'disabled app settings', () => {
    const prefs = window.RegistryPrefs;
    if (prefs?.disabledApps && prefs?.setDisabledApps) {
      const current = prefs.disabledApps();
      prefs.setDisabledApps(current.filter(item => (typeof item === 'string' ? item : item?.id) !== appId));
    }
  });
  await cleanupTask(errors, appId, 'boot app settings', () => {
    const prefs = window.RegistryPrefs;
    if (prefs?.bootApps && prefs?.setBootApps) {
      prefs.setBootApps(prefs.bootApps().filter(id => id !== appId));
    }
  });
  await cleanupTask(errors, appId, 'desktop shortcuts', async () => {
    const desktop = window.FS?.specialFolders?.desktop;
    const entries = desktop && typeof window.FS?.listDir === 'function'
      ? await window.FS.listDir(desktop)
      : [];
    const iconPositions = window.OS?.settings?.get?.('desktopIconPositions') || {};
    for (const entry of entries || []) {
      if (!entry?.name?.endsWith('.lnk') || entry.mimeType !== 'application/x-app-shortcut') continue;
      let shortcut;
      try {
        shortcut = JSON.parse(entry.content || '{}');
      } catch {
        continue;
      }
      if (shortcut?.type !== 'app-shortcut' || shortcut?.target !== appId) continue;
      await window.FS.permanentDelete(entry.id);
      delete iconPositions[`file:${entry.id}`];
    }
    delete iconPositions[`app:${appId}`];
    if (window.OS?.settings?.set) {
      window.OS.settings.set('desktopIconPositions', iconPositions);
    }
  });
  await cleanupTask(errors, appId, 'taskbar refresh', () => window.WM?.updateTaskbar?.());
  await cleanupTask(errors, appId, 'desktop refresh', () => window.renderDesktopIcons?.());
  await cleanupTask(errors, appId, 'launchpad refresh', () => window.renderLaunchpad?.());

  return { app, cleanupErrors: errors };
}
