// App Manager: built-in apps from OS.apps plus a few installed packages
// (verified, unverified, revoked, disabled, tampered) in the legacy store,
// two web apps, and a permission manager with one granted and one denied
// permission. Scenarios open the detail, its two dialogs, the Web Apps tab
// and the install gates.
const INSTALLED = [
  {
    id: 'com.example.notes', name: 'Notes', version: '2.1.0', author: 'Example Labs', description: 'A small notebook with tags, pinned notes and a weekly review.',
    entry: 'index.html', icon: '📝', source: 'file', verified: true, signer: 'NovaByte Team', installedAt: Date.UTC(2026, 10, 3),
    permissions: ['notifications', 'fs:access'], optionalPermissions: ['device:geolocation', 'system:autostart'],
    files: { 'index.html': 'PGh0bWw+PC9odG1sPg==' },
  },
  {
    id: 'com.example.weather', name: 'Weather', version: '1.4.2', author: 'Harbour Software', description: 'Seven-day forecast with hourly wind and rain.',
    entry: 'index.html', icon: '🌤️', source: 'file', verified: false, signer: null, installedAt: Date.UTC(2026, 9, 20),
    permissions: ['network:access'], optionalPermissions: [], files: { 'index.html': 'PGh0bWw+PC9odG1sPg==' },
  },
  {
    id: 'com.example.revoked', name: 'Radio', version: '0.9.0', author: 'Wavelet', description: 'Internet radio player.',
    entry: 'index.html', icon: '📻', source: 'file', verified: true, signer: 'Wavelet', revoked: true, installedAt: Date.UTC(2026, 8, 1),
    permissions: [], optionalPermissions: ['audio:output'], files: { 'index.html': 'PGh0bWw+PC9odG1sPg==' },
  },
  {
    id: 'com.example.disabled', name: 'Timetable', version: '3.0.0', author: 'Example Labs', description: 'Class and shift schedules.',
    entry: 'index.html', icon: '🗓️', source: 'file', verified: true, signer: 'Example Labs', installedAt: Date.UTC(2026, 7, 14),
    permissions: [], optionalPermissions: [], files: { 'index.html': 'PGh0bWw+PC9odG1sPg==' },
  },
  {
    id: 'com.example.tampered', name: 'Paint', version: '1.0.3', author: 'Studio Nine', description: 'Sketch with layers.',
    entry: 'index.html', icon: '🎨', source: 'file', verified: true, signer: 'Studio Nine', tampered: true, installedAt: Date.UTC(2026, 6, 2),
    permissions: ['fs:access'], optionalPermissions: ['admin:system'], files: { 'index.html': 'PGh0bWw+PC9odG1sPg==' },
  },
];

const BUILTIN = [
  ['com.nbosp.files', 'Files', 'Browse, organize, and manage files in NovaByte OS.', 'folder'],
  ['com.nbosp.email', 'Email', 'Connect supported IMAP, POP3, and Exchange accounts to read and send email.', 'mail'],
  ['com.nbosp.settings', 'Settings', 'Configure NovaByte OS preferences, features, and system behavior.', 'gear'],
  ['com.nbosp.browser', 'Browser', 'Browse websites and manage your web browsing experience in NovaByte OS.', 'globe'],
  ['com.nbosp.store', 'App Store', 'Discover and install apps.', 'shop'],
  ['com.nbosp.calculator', 'Calculator', 'A calculator with unit conversions.', 'calculator'],
  ['com.nbosp.music', 'Music', 'Play your music library.', 'music'],
  ['com.nbosp.launcher', 'Launcher', 'The application launcher.', 'layout'],
];

const WEB_APPS = [
  { id: 'wa_1', name: 'NovaByte Docs', url: 'https://docs.novabyte.test/home', icon: null },
  { id: 'wa_2', name: 'Radio Garden', url: 'http://radio.garden/visit/cape-town', icon: '🌐' },
];

// setup() travels to the page as source, so the seeds are inlined into the
// function rather than read from this module's scope.
const setup = new Function(`
  return async function setup(window) {
    window.__novaHarnessSetup = async (window, harness) => {
      const os = window.OS;
      // The shell's app registry array, a page global the app edits directly.
      window.APP_REGISTRY = [];
      // Bundled apps are signed by the system key, which is what earns the
      // System badge (never the manifest's own "system" flag).
      for (const [id, name, description, icon] of ${JSON.stringify(BUILTIN)}) {
        os.apps[id] = {
          id, name, description, icon, version: '3.0.2', source: 'system-bundle', system: true,
          verified: true, signer: 'NovaByte System', manifest: { system: true }, permissions: [], optionalPermissions: [],
        };
      }
      window.localStorage.setItem('nova_installed_apps', ${JSON.stringify(JSON.stringify(INSTALLED))});
      window.localStorage.setItem('nova_disabled_apps', JSON.stringify(['com.example.disabled']));
      window.localStorage.setItem('nova_show_hidden_apps', '0');

      const grants = new Map([
        ['com.example.notes|notifications', { permission: 'notifications', granted: true, permanent: true }],
        ['com.example.notes|fs:access', { permission: 'fs:access', granted: false, denied: true }],
        ['com.example.notes|system:autostart', { permission: 'system:autostart', granted: true, permanent: true }],
      ]);
      const key = (permission, appId) => appId + '|' + permission;
      const categories = {
        'notifications': { label: 'Notifications', risk: 'normal' },
        'fs:access': { label: 'Files', risk: 'dangerous' },
        'device:geolocation': { label: 'Location', risk: 'dangerous' },
        'system:autostart': { label: 'Start automatically', risk: 'dangerous' },
        'network:access': { label: 'Network', risk: 'normal' },
        'audio:output': { label: 'Audio output', risk: 'normal' },
        'admin:system': { label: 'Administration', risk: 'dangerous' },
      };
      window.AppPermissionManager = {
        PERMISSION_CATEGORIES: categories,
        PERMISSION_TYPES: { SYSTEM_ROOT: 'system:root' },
        permissionLabel: permission => categories[permission]?.label || permission,
        getAppPermissions: appId => [...grants.values()].filter(grant => grant.appId === appId),
        isGranted: (permission, appId) => grants.get(key(permission, appId))?.granted === true,
        isDenied: (permission, appId) => grants.get(key(permission, appId))?.denied === true,
        async grantPermission(permission, appId) { grants.set(key(permission, appId), { appId, permission, granted: true, permanent: true }); },
        async revokePermission(permission, appId) { grants.set(key(permission, appId), { appId, permission, granted: false, denied: true }); },
        async resetPermission(permission, appId) { grants.delete(key(permission, appId)); },
        async requestPermission(permission, appId) { grants.set(key(permission, appId), { appId, permission, granted: true }); return true; },
        async requestAll() { return true; },
      };
      window.AppPermissionsMap = {};
      window.AppSandbox = { getAllSandboxes: () => [], terminateBackground() {} };
      window.DefaultApps = { clearDefaultsForApp: () => true };
      let webApps = ${JSON.stringify(WEB_APPS)};
      window.WebAppManager = {
        getAllApps: () => webApps.map(app => ({ ...app })),
        addApp({ name, url, icon }) { const app = { id: 'wa_' + (webApps.length + 1), name, url, icon: icon || null }; webApps.push(app); return app; },
        removeApp(id) { webApps = webApps.filter(app => app.id !== id); },
      };
      window.NovaSystemWebview = undefined;
    };
  };
`)();

async function openGate(page, appData) {
  await page.evaluate(async app => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    void window.buildNovaAppConfig(app).init(host, {}, {});
  }, appData);
  await page.waitForSelector('dialog.nova-modal-panel[open]');
  await page.waitForTimeout(300);
}

const ROGUE = {
  id: 'com.example.rogue', name: 'Rogue App', version: '1.2.0', verified: false, signer: null,
  entry: 'index.html', files: { 'index.html': 'PGh0bWw+PC9odG1sPg==' },
};

export default {
  scenarios: {
    default: { setup },
    selected: {
      setup,
      async run(page) {
        await page.locator('nova-list-item', { hasText: 'Notes' }).first().click();
        await page.waitForTimeout(200);
      },
    },
    permissions: {
      setup,
      async run(page) {
        await page.locator('nova-list-item', { hasText: 'Notes' }).first().click();
        await page.locator('nova-button', { hasText: 'Permissions' }).first().click();
        await page.waitForSelector('dialog.nova-modal-panel[open]');
        await page.waitForTimeout(300);
      },
    },
    info: {
      setup,
      async run(page) {
        await page.locator('nova-list-item', { hasText: 'Files' }).first().click();
        await page.locator('nova-button', { hasText: 'App Info' }).first().click();
        await page.waitForSelector('dialog.nova-modal-panel[open]');
        await page.waitForTimeout(300);
      },
    },
    webapps: {
      setup,
      async run(page) {
        await page.locator('nova-tab', { hasText: 'Web Apps' }).click();
        await page.waitForTimeout(200);
      },
    },
    'webapp-selected': {
      setup,
      async run(page) {
        await page.locator('nova-tab', { hasText: 'Web Apps' }).click();
        await page.locator('nova-list-item', { hasText: 'Radio Garden' }).first().click();
        await page.waitForTimeout(200);
      },
    },
    hidden: {
      setup,
      async run(page) {
        await page.locator('nova-checkbox').click();
        await page.waitForTimeout(200);
      },
    },
    untrusted: {
      setup,
      async run(page) {
        await openGate(page, ROGUE);
        await page.locator('dialog.nova-modal-panel nova-button', { hasText: 'More Info' }).click();
        await page.waitForTimeout(200);
      },
    },
    tamper: {
      setup,
      async run(page) {
        // A trusted signer whose files no longer match their recorded hash.
        await page.evaluate(() => {
          window.AppPackage = { verifyIntegrity: async () => false, computeIntegrity: async () => ({ fileHashes: {} }) };
        });
        await openGate(page, {
          ...ROGUE, verified: true, integrity: { method: 'sha256', payloadHash: 'abc', fileHashes: { 'index.html': 'old' } },
        });
        await page.locator('dialog.nova-modal-panel nova-text-field input').fill('install tampered');
        await page.waitForTimeout(200);
      },
    },
  },
};
