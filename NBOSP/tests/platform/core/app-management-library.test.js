// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { uninstallApp } from '../../../js/libraries/os.app-management/app-management.js';

const app = {
  id: 'com.example.notes',
  name: 'Notes',
  version: '1.0.0',
  system: false,
};

describe('os.app-management', () => {
  beforeEach(() => {
    const settings = {
      pinnedApps: [app.id, 'com.example.other'],
      desktopIconPositions: {
        [`app:${app.id}`]: { x: 1, y: 1 },
        'file:shortcut-1': { x: 2, y: 2 },
      },
    };
    window.NovaAppPackageStore = { loadRegistry: vi.fn(() => [app]) };
    window.AppRegistry = { uninstallApp: vi.fn(async () => true) };
    window.AppSandbox = {
      clearAppPartition: vi.fn(),
      clearAppAlarms: vi.fn(),
      pauseAppAlarms: vi.fn(),
      storageClear: vi.fn(),
      storageLedger: { removeApp: vi.fn() },
    };
    window.AppDirs = { removeAppData: vi.fn() };
    window.AppSecrets = { removeApp: vi.fn(() => ({ removed: true, persisted: true })) };
    window.AppPermissionManager = { revokeAllPermissions: vi.fn() };
    window.Notify = { removeAllAppState: vi.fn() };
    window.OS = {
      settings: {
        get: vi.fn(key => settings[key]),
        set: vi.fn((key, value) => { settings[key] = value; }),
      },
    };
    window.RegistryPrefs = {
      disabledApps: vi.fn(() => [app.id, 'com.example.other']),
      setDisabledApps: vi.fn(),
      bootApps: vi.fn(() => [app.id, 'com.example.other']),
      setBootApps: vi.fn(),
    };
    window.FS = {
      specialFolders: { desktop: '/desktop' },
      listDir: vi.fn(async () => [{
        id: 'shortcut-1',
        name: 'Notes.lnk',
        mimeType: 'application/x-app-shortcut',
        content: JSON.stringify({ type: 'app-shortcut', target: app.id }),
      }]),
      permanentDelete: vi.fn(),
    };
    window.WM = { updateTaskbar: vi.fn() };
    window.renderDesktopIcons = vi.fn();
    window.renderLaunchpad = vi.fn();
  });

  it('uses the core uninstall primitive and performs shared cleanup', async () => {
    const result = await uninstallApp(app.id);

    expect(window.AppRegistry.uninstallApp).toHaveBeenCalledWith(app.id);
    expect(window.AppSandbox.clearAppPartition).toHaveBeenCalledWith(app.id);
    expect(window.AppSandbox.storageClear).toHaveBeenCalledWith(app.id);
    expect(window.AppSandbox.clearAppAlarms).toHaveBeenCalledWith(app.id);
    expect(window.AppDirs.removeAppData).toHaveBeenCalledWith(app.id);
    expect(window.AppSecrets.removeApp).toHaveBeenCalledWith(app.id);
    expect(window.AppPermissionManager.revokeAllPermissions).toHaveBeenCalledWith(app.id);
    expect(window.FS.permanentDelete).toHaveBeenCalledWith('shortcut-1');
    expect(window.OS.settings.set).toHaveBeenCalledWith('pinnedApps', ['com.example.other']);
    expect(window.RegistryPrefs.setDisabledApps).toHaveBeenCalledWith(['com.example.other']);
    expect(window.RegistryPrefs.setBootApps).toHaveBeenCalledWith(['com.example.other']);
    expect(window.OS.settings.set).toHaveBeenCalledWith('desktopIconPositions', {});
    expect(result).toEqual({ app, cleanupErrors: [] });
  });

  it('refuses system apps before calling the uninstall primitive', async () => {
    window.NovaAppPackageStore.loadRegistry.mockReturnValue([{ ...app, system: true }]);

    await expect(uninstallApp(app.id)).rejects.toThrow('System app');
    expect(window.AppRegistry.uninstallApp).not.toHaveBeenCalled();
  });

  it('refuses missing installs and a registry refusal', async () => {
    window.NovaAppPackageStore.loadRegistry.mockReturnValue([]);
    await expect(uninstallApp(app.id)).rejects.toThrow('was not found');
    expect(window.AppRegistry.uninstallApp).not.toHaveBeenCalled();

    window.NovaAppPackageStore.loadRegistry.mockReturnValue([app]);
    window.AppRegistry.uninstallApp.mockResolvedValue(false);
    await expect(uninstallApp(app.id)).rejects.toThrow('refused to uninstall');
    expect(window.AppSandbox.clearAppPartition).not.toHaveBeenCalled();
  });

  it('reports cleanup failures while continuing remaining cleanup', async () => {
    window.AppDirs.removeAppData.mockRejectedValue(new Error('data store unavailable'));

    const result = await uninstallApp(app.id);

    expect(result.cleanupErrors).toEqual([
      { step: 'app data', message: 'data store unavailable' },
    ]);
    expect(window.AppPermissionManager.revokeAllPermissions).toHaveBeenCalledWith(app.id);
  });

  it('applies declared keep policies only to their named stores', async () => {
    window.NovaAppPackageStore.loadRegistry.mockReturnValue([{
      ...app,
      manifest: {
        stores: {
          files: { onUninstall: 'keep' },
          config: { onUninstall: 'delete' },
          secrets: { onUninstall: 'keep' },
          alarms: { onUninstall: 'keep' },
        },
      },
    }]);
    window.AppDirs.removeAppDataStores = vi.fn();

    await uninstallApp(app.id);

    expect(window.AppDirs.removeAppDataStores).toHaveBeenCalledWith(app.id, {
      keepFiles: true,
      keepConfig: false,
      removeMappedFiles: false,
      removeMappedConfig: true,
    });
    expect(window.AppSecrets.removeApp).not.toHaveBeenCalled();
    expect(window.AppSandbox.clearAppAlarms).not.toHaveBeenCalled();
  });

  it('refuses malformed store policies before uninstalling the registry entry', async () => {
    window.NovaAppPackageStore.loadRegistry.mockReturnValue([{
      ...app,
      manifest: { stores: { files: { onUninstall: 'purge' } } },
    }]);

    await expect(uninstallApp(app.id)).rejects.toThrow('invalid stores.files.onUninstall');
    expect(window.AppRegistry.uninstallApp).not.toHaveBeenCalled();
  });

  it('does not fall back to deleting app data when selective keep cleanup is unavailable', async () => {
    window.NovaAppPackageStore.loadRegistry.mockReturnValue([{
      ...app,
      manifest: { stores: { files: { onUninstall: 'keep' } } },
    }]);

    const result = await uninstallApp(app.id);

    expect(window.AppDirs.removeAppData).not.toHaveBeenCalled();
    expect(result.cleanupErrors).toContainEqual({
      step: 'app data',
      message: 'Selective app data cleanup is unavailable',
    });
  });

  it('reports secrets that could not be removed persistently', async () => {
    window.AppSecrets.removeApp.mockReturnValue({ removed: true, persisted: false });

    const result = await uninstallApp(app.id);

    expect(result.cleanupErrors).toContainEqual({
      step: 'app secrets',
      message: 'App secrets could not be removed from persistent storage',
    });
  });
});
