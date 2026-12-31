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
    window.SandboxIpcKit = { clearPushStateForApp: vi.fn(), clearShareQueueForApp: vi.fn() };
    window.SandboxHostServicesKit = { clearPersistedHandles: vi.fn(() => true), forgetHostServicesForApp: vi.fn(() => true) };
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
    expect(window.SandboxIpcKit.clearPushStateForApp).toHaveBeenCalledWith(app.id);
    expect(window.SandboxIpcKit.clearShareQueueForApp).toHaveBeenCalledWith(app.id);
    expect(window.SandboxHostServicesKit.clearPersistedHandles).toHaveBeenCalledWith(app.id, undefined);
    // The tray icon and autofill provider registration outlive sandboxes; uninstall drops them.
    expect(window.SandboxHostServicesKit.forgetHostServicesForApp).toHaveBeenCalledWith(app.id);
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

  it('clears only the uninstalled app\'s push state, share queue and retained handles', async () => {
    await import('../../../js/platform/security/app-sandbox.js');
    const Ipc = globalThis.SandboxIpcKit;
    const Host = globalThis.SandboxHostServicesKit;
    const crypto = await import('node:crypto');
    const tag = signer => crypto.createHash('sha256').update(signer).digest('hex').slice(0, 16);
    localStorage.setItem(Ipc.PUSH_STORAGE_KEY, JSON.stringify({
      version: 1, tokens: { 'com.example.notes': 'nps_a', 'com.example.other': 'nps_b' },
      queue: { 'com.example.notes': [{ id: 'm1' }], 'com.example.other': [{ id: 'm2' }] },
    }));
    localStorage.setItem(Ipc.SHARE_TARGET_QUEUE_KEY, JSON.stringify({ version: 1, apps: { 'com.example.notes': [{ id: 's1' }], 'com.example.other': [{ id: 's2' }] } }));
    localStorage.setItem(`novabyte:persist-handles::com.example.notes:${tag('unsigned')}`, JSON.stringify([{ id: 'h1' }]));
    localStorage.setItem(`novabyte:persist-handles::com.example.other:${tag('unsigned')}`, JSON.stringify([{ id: 'h2' }]));

    expect(Ipc.clearPushStateForApp('com.example.notes')).toEqual({ token: true, queue: true });
    expect(Ipc.clearShareQueueForApp('com.example.notes')).toBe(true);
    expect(Host.clearPersistedHandles('com.example.notes', 'unsigned')).toBe(true);

    const push = JSON.parse(localStorage.getItem(Ipc.PUSH_STORAGE_KEY));
    expect(push.tokens).toEqual({ 'com.example.other': 'nps_b' });
    expect(push.queue).toEqual({ 'com.example.other': [{ id: 'm2' }] });
    expect(JSON.parse(localStorage.getItem(Ipc.SHARE_TARGET_QUEUE_KEY)).apps).toEqual({ 'com.example.other': [{ id: 's2' }] });
    expect(localStorage.getItem(`novabyte:persist-handles::com.example.notes:${tag('unsigned')}`)).toBeNull();
    expect(localStorage.getItem(`novabyte:persist-handles::com.example.other:${tag('unsigned')}`)).toBe('[{"id":"h2"}]');
    // Idempotent for an app with nothing stored.
    expect(Ipc.clearPushStateForApp('com.example.none')).toEqual({ token: false, queue: false });
    expect(Ipc.clearShareQueueForApp('com.example.none')).toBe(false);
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
