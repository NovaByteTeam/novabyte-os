function cleanupTask(errors, appId, label, action) {
  return Promise.resolve()
    .then(action)
    .catch(error => {
      errors.push({ step: label, message: error?.message || String(error) });
      console.warn(`[AppManagement] ${label} failed for ${appId}:`, error);
    });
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

  const registry = window.AppRegistry;
  if (typeof registry?.uninstallApp !== 'function') {
    throw new Error('App registry uninstall service is unavailable');
  }
  if (!await registry.uninstallApp(appId)) {
    throw new Error(`App registry refused to uninstall "${appId}"`);
  }

  const errors = [];
  const sandbox = window.AppSandbox;
  await cleanupTask(errors, appId, 'storage partition', () => sandbox?.clearAppPartition?.(appId));
  await cleanupTask(errors, appId, 'app storage', () => sandbox?.storageClear?.(appId));
  await cleanupTask(errors, appId, 'storage ledger', () => sandbox?.storageLedger?.removeApp?.(appId));
  await cleanupTask(errors, appId, 'app data', () => window.AppDirs?.removeAppData?.(appId));
  await cleanupTask(errors, appId, 'permissions', () => window.AppPermissionManager?.revokeAllPermissions?.(appId));
  await cleanupTask(errors, appId, 'notifications', () => window.Notify?.removeAllAppState?.(appId));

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
