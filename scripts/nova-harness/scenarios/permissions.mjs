// Permissions: the app list, one app's detail view and the consent log.
// The manager stub stamps entries with ISO strings, like the real one does.
export default {
  scenarios: {
    default: {
      async setup(window) {
        window.__novaHarnessSetup = async (window, harness) => {
          window.OS.settings.set('devMode', true);
          const now = Date.now();
          const iso = ms => new Date(now - ms).toISOString();
          const registry = [
            { id: 'com.nbosp.files', name: 'Files', permissions: [] },
            { id: 'com.nbosp.browser', name: 'Browser', permissions: [] },
            { id: 'com.nbosp.email', name: 'Email', permissions: ['net:external'] },
            { id: 'com.nbosp.terminal', name: 'Terminal', permissions: ['fs:read', 'fs:write'] },
            { id: 'com.nbosp.music', name: 'Music', permissions: [] },
            { id: 'com.nbosp.sysaccess', name: 'System Access', permissions: ['system:info'] },
          ];
          window.APP_REGISTRY = registry;
          window.AppPermissionsMap = {
            'com.nbosp.files': { normal: ['fs:read'], dangerous: ['fs:write', 'fs:access'] },
            'com.nbosp.browser': { normal: [], dangerous: ['net:external'] },
            'com.nbosp.email': { normal: [], dangerous: ['net:external', 'notifications'] },
            'com.nbosp.terminal': { normal: [], dangerous: ['fs:read', 'fs:write'] },
            'com.nbosp.music': { normal: ['audio:playback'], dangerous: [] },
            'com.nbosp.sysaccess': { normal: [], dangerous: ['system:info', 'fs:access'] },
          };
          const grants = new Map([
            ['com.nbosp.files:fs:read', { appId: 'com.nbosp.files', permission: 'fs:read', granted: true, grantedAt: iso(9e6) }],
            ['com.nbosp.files:fs:write', { appId: 'com.nbosp.files', permission: 'fs:write', granted: true, grantedAt: iso(8e6) }],
            ['com.nbosp.files:fs:access', { appId: 'com.nbosp.files', permission: 'fs:access', granted: false, grantedAt: iso(7e6), reason: 'User denied' }],
            ['com.nbosp.browser:net:external', { appId: 'com.nbosp.browser', permission: 'net:external', granted: true, grantedAt: iso(6e6) }],
            ['com.nbosp.music:audio:playback', { appId: 'com.nbosp.music', permission: 'audio:playback', granted: true, grantedAt: iso(5e6), grantedBy: 'system-policy' }],
          ]);
          const log = [
            { appId: 'com.nbosp.music', permission: 'audio:playback', granted: true, timestamp: iso(5e6), reason: 'Low-risk permission auto-granted by system policy' },
            { appId: 'com.nbosp.browser', permission: 'net:external', granted: true, timestamp: iso(6e6), reason: 'User approved the prompt' },
            { appId: 'com.nbosp.files', permission: 'fs:access', granted: false, timestamp: iso(7e6), reason: 'User denied' },
            { appId: 'com.nbosp.files', permission: 'fs:write', granted: true, timestamp: iso(8e6), reason: 'User approved the prompt' },
          ];
          const manager = {
            PERMISSION_CATEGORIES: {
              'fs:read': { label: 'Read files', risk: 'low', category: 'Files' },
              'fs:write': { label: 'Write files', risk: 'medium', category: 'Files' },
              'fs:access': { label: 'Full file system access', risk: 'critical', category: 'Files' },
              'net:external': { label: 'Internet access', risk: 'medium', category: 'Network' },
              notifications: { label: 'Show notifications', risk: 'low', category: 'System' },
              'audio:playback': { label: 'Play audio', risk: 'low', category: 'Media' },
              'system:info': { label: 'Read system information', risk: 'high', category: 'System' },
            },
            permissionLabel: permission => manager.PERMISSION_CATEGORIES[permission]?.label ?? permission,
            riskLabel: risk => ({ low: 'Low risk', medium: 'Medium risk', high: 'High risk', critical: 'Critical risk' })[risk] ?? risk,
            isGranted: (permission, appId) => grants.get(`${appId}:${permission}`)?.granted === true,
            isDenied: (permission, appId) => grants.get(`${appId}:${permission}`)?.granted === false,
            getAppPermissions: appId => [...grants.values()].filter(grant => grant.appId === appId),
            getConsentLog: () => log.slice(),
            revokeAllPermissions: appId => { for (const key of [...grants.keys()]) if (key.startsWith(`${appId}:`)) grants.delete(key); },
            resetPermission: (permission, appId) => { grants.delete(`${appId}:${permission}`); },
            revokePermission: (permission, appId) => { grants.set(`${appId}:${permission}`, { appId, permission, granted: false }); },
            grantPermission: async (permission, appId, options) => {
              grants.set(`${appId}:${permission}`, { appId, permission, granted: true, grantedAt: new Date().toISOString(), reason: options?.reason });
            },
          };
          window.AppPermissionManager = manager;
          harness.manager = manager;
        };
      },
      async run(page) {
        // Type into the Apps filter with real keystrokes; focus and the caret must survive.
        const field = page.locator('.perm-list-filter input');
        await field.click();
        await page.keyboard.type('fil', { delay: 40 });
        await page.evaluate(() => { window.__novaHarness.focusKept = document.activeElement === document.querySelector('.perm-list-filter input'); });
        const kept = await page.evaluate(() => window.__novaHarness.focusKept);
        if (!kept) throw new Error('The Apps filter lost focus while typing');
      },
    },
    detail: {
      async setup(window) {
        window.__novaHarnessSetup = async (window, harness) => {
          await (await import('/harness/scenarios/permissions.mjs')).default.scenarios.default.setup(window);
          await window.__novaHarnessSetup(window, harness);
        };
      },
      async run(page) {
        await page.locator('.perm-row', { hasText: 'Files' }).click();
      },
    },
    log: {
      async setup(window) {
        window.__novaHarnessSetup = async (window, harness) => {
          await (await import('/harness/scenarios/permissions.mjs')).default.scenarios.default.setup(window);
          await window.__novaHarnessSetup(window, harness);
        };
      },
      async run(page) {
        await page.locator('nova-tab', { hasText: 'Consent Log' }).click();
      },
    },
    'log-cleared': {
      async setup(window) {
        window.__novaHarnessSetup = async (window, harness) => {
          await (await import('/harness/scenarios/permissions.mjs')).default.scenarios.default.setup(window);
          await window.__novaHarnessSetup(window, harness);
        };
      },
      async run(page) {
        await page.locator('nova-tab', { hasText: 'Consent Log' }).click();
        await page.locator('nova-button', { hasText: 'Clear view' }).click();
        // A new event after the cutoff must still show up.
        await page.evaluate(() => {
          const manager = window.__novaHarness.manager;
          const copy = manager.getConsentLog();
          copy.push({ appId: 'com.nbosp.terminal', permission: 'fs:write', granted: false, timestamp: new Date().toISOString(), reason: 'User denied' });
          manager.getConsentLog = () => copy.slice();
          window.OS.events.emit('languageChanged');
        });
      },
    },
  },
};
