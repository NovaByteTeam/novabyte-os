// Settings: a settings store with a theme, wallpaper and region chosen,
// a handful of bundled and third-party apps with notification channels and
// permissions, a storage ledger, a MAC policy snapshot, and an admin
// session. Scenarios open each sidebar section, the default-app picker and
// one app's permissions.
const BUILTIN = [
  ['com.nbosp.files', 'Files', 'folder', false],
  ['com.nbosp.email', 'Email', 'mail', false],
  ['com.nbosp.browser', 'Browser', 'globe', false],
  ['com.nbosp.settings', 'Settings', 'gear', false],
  ['com.nbosp.store', 'App Store', 'shop', false],
  ['com.nbosp.calculator', 'Calculator', 'calculator', false],
  ['com.nbosp.launcher', 'Launcher', 'layout', false],
  ['com.nbosp.devconsole', 'Dev Console', 'terminal', true],
];
const THIRD_PARTY = [
  ['com.example.notes', 'Notes', '📝', ['notifications', 'fs:access'], ['device:geolocation', 'system:autostart']],
  ['com.example.weather', 'Weather', '🌤️', ['net:external'], ['device:geolocation']],
  ['com.example.radio', 'Radio', '📻', [], ['net:external', 'device:microphone']],
];
const CATEGORIES = {
  'notifications': { label: 'Notifications', risk: 'normal' },
  'fs:access': { label: 'Files', risk: 'high' },
  'fs:metadata': { label: 'File details', risk: 'low' },
  'net:external': { label: 'Public internet', risk: 'medium' },
  'device:geolocation': { label: 'Location', risk: 'critical' },
  'device:microphone': { label: 'Microphone', risk: 'critical' },
  'system:autostart': { label: 'Start at launch', risk: 'medium' },
  'admin:system': { label: 'Administration', risk: 'critical' },
};
const WALLPAPERS = [
  { id: 'aurora', name: 'Aurora', gradient: 'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)' },
  { id: 'dune', name: 'Dune', gradient: 'linear-gradient(120deg, #c33764 0%, #1d2671 100%)' },
  { id: 'meadow', name: 'Meadow', gradient: 'linear-gradient(160deg, #134e5e 0%, #71b280 100%)' },
  { id: 'graphite', name: 'Graphite', gradient: 'linear-gradient(180deg, #232526 0%, #414345 100%)' },
];

// setup() travels to the page as source, so the seeds are inlined into the
// function rather than read from this module's scope.
const setup = new Function(`
  return async function setup(window) {
    window.__novaHarnessSetup = async (window, harness) => {
      const os = window.OS;
      const values = {
        theme: 'nova-dark', accentColor: '#58a6ff', wallpaperId: 'aurora', lockWallpaperId: 'graphite',
        taskbarSize: 'normal', desktopIconSize: 96, showTaskbarClock: true, clockFormat: '24h',
        language: 'en', region: 'en-GB', timezone: 'Europe/London', keyboardLayout: 'gb',
        reduceMotion: false, removeTransparency: false, devMode: true, rootAccessEnabled: false,
        prohibitWallpaperChange: false,
      };
      const listeners = new Set();
      const settings = {
        get(key) { return values[key]; },
        set(key, value) { values[key] = value; return true; },
        exportSnapshot() { return { settings: { ...values } }; },
        async import(next) { Object.assign(values, next || {}); return true; },
        onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      };
      window.NovaByteSystem = {
        settings,
        developer: {
          async setMode(on) { values.devMode = !!on; },
          async setRootAccess(on) { values.rootAccessEnabled = !!on; },
        },
        hardware: {
          getInventory: () => ({
            supported: true,
            cpu: { model: 'Virtual CPU', logicalCores: 8 },
            memory: { totalBytes: 16 * 1024 ** 3 },
            graphics: [{ vendor: 'Intel', driver: 'i915' }],
            display: { resolution: { width: 2560, height: 1440 } },
            virtualization: { vendor: 'KVM' },
            vmwareTools: {},
          }),
          // The connectivity service: networking and Wi-Fi on, two networks
          // in range, Bluetooth off with one paired speaker.
          network: {
            async getStatus() {
              return { supported: true, connectivity: 'online', networkState: 'connected', networkEnabled: true, wifiEnabled: true, bluetoothEnabled: false };
            },
            async getWifiNetworks() {
              return [{ ssid: 'Home-5G', strength: 82, secure: true }, { ssid: 'Cafe Guest', strength: 47, secure: false }];
            },
            async scanBluetooth() { return [{ name: 'Kitchen Speaker', address: 'AA:BB:CC:11:22:33', connected: false, paired: true }]; },
            async setNetworkingEnabled() {}, async setWifiEnabled() {}, async setBluetoothEnabled() {},
            async connectWifi() {}, async connectBluetooth() {}, async disconnectWifi() {}, async disconnectBluetooth() {},
            async forgetBluetooth() {}, async pairBluetooth() {},
          },
        },
        security: { async setLockPin() { return true; } },
      };
      os.apps ??= {};
      for (const [id, name, icon, devOnly] of ${JSON.stringify(BUILTIN)}) {
        os.apps[id] = {
          id, name, icon, version: '3.0.2', source: 'system-bundle', system: true, devOnly: devOnly,
          verified: true, signer: 'NovaByte System', manifest: { system: true },
          permissions: [], optionalPermissions: [],
        };
      }
      const novaApps = {};
      for (const [id, name, icon, permissions, optionalPermissions] of ${JSON.stringify(THIRD_PARTY)}) {
        os.apps[id] = { id, name, icon, version: '1.0.0', source: 'file', verified: true, signer: 'Example Labs' };
        novaApps[id] = { id, name, icon, version: '1.0.0', author: 'Example Labs', verified: true, permissions, optionalPermissions };
      }
      window.localStorage.setItem('nova_installed_apps', JSON.stringify(
        Object.values(novaApps).map(app => ({ ...app, entry: 'index.html', source: 'file', installedAt: Date.UTC(2026, 10, 3), files: { 'index.html': 'PGh0bWw+PC9odG1sPg==' } })),
      ));
      window.localStorage.setItem('nova_disabled_apps', '[]');
      os.username = 'alex';
      os.version ??= '3.0.2';
      os.securityPatch = '2026-12-21';
      os.dnd = false;

      const grants = new Map();
      const key = (permission, appId) => appId + '|' + permission;
      const grant = (appId, permission, state) => grants.set(key(permission, appId), { appId, permission, ...state });
      grant('com.example.notes', 'notifications', { granted: true });
      grant('com.example.notes', 'fs:access', { granted: false, denied: true });
      grant('com.example.notes', 'system:autostart', { granted: true });
      grant('com.example.weather', 'net:external', { granted: true });
      grant('com.example.weather', 'device:geolocation', { granted: true });
      window.AppPermissionManager = {
        PERMISSION_CATEGORIES: ${JSON.stringify(CATEGORIES)},
        permissionLabel: permission => (${JSON.stringify(CATEGORIES)})[permission]?.label || permission,
        riskLabel: risk => risk.charAt(0).toUpperCase() + risk.slice(1),
        isGranted: (permission, appId) => grants.get(key(permission, appId))?.granted === true,
        isDenied: (permission, appId) => grants.get(key(permission, appId))?.denied === true,
        getAppPermissions: appId => [...grants.values()].filter(entry => entry.appId === appId),
        async grantPermission(permission, appId) { grant(appId, permission, { granted: true }); },
        async revokePermission(permission, appId) { grant(appId, permission, { granted: false, denied: true }); },
        async resetPermission(permission, appId) { grants.delete(key(permission, appId)); },
        async requestPermission() { return true; },
      };
      window.AppPermissionsMap = {};
      window.AppSecrets = { count: () => 2 };
      // The built-in vault holds three records; two apps offer their own.
      const vaultEntries = [
        { id: 'v1', kind: 'password', title: 'Example Mail', fields: { username: 'alex@example.test', password: 'correct-horse' }, createdAt: Date.UTC(2026, 5, 1) },
        { id: 'v2', kind: 'card', title: 'Personal card', fields: { 'cc-name': 'Alex Doe', 'cc-number': '4111111111111111', 'cc-exp': '09/29', 'cc-csc': '123' }, createdAt: Date.UTC(2026, 7, 12) },
        { id: 'v3', kind: 'address', title: 'Home', fields: { name: 'Alex Doe', 'street-address': '1 Harbour Road', 'address-level2': 'Bristol', 'postal-code': 'BS1 4DT', 'country-name': 'United Kingdom' }, createdAt: Date.UTC(2026, 2, 3) },
      ];
      const vaultProviders = [{ appId: 'com.example.notes', enabled: true, types: ['password'] }, { appId: 'com.example.weather', enabled: false, types: ['password', 'address'] }];
      window.SandboxHostServicesKit = {
        AutofillVault: {
          isEnabled: () => true,
          setEnabled() {},
          list: async () => vaultEntries.map(entry => ({ ...entry })),
          put: async entry => { vaultEntries.push({ ...entry, id: 'v' + (vaultEntries.length + 1), createdAt: Date.now() }); },
          remove: async id => { const index = vaultEntries.findIndex(entry => entry.id === id); if (index >= 0) vaultEntries.splice(index, 1); },
          clear: async () => { vaultEntries.length = 0; },
          providers: () => vaultProviders,
          setProviderEnabled(appId, enabled) { const provider = vaultProviders.find(entry => entry.appId === appId); if (provider) provider.enabled = enabled; },
          forgetProvider(appId) { const index = vaultProviders.findIndex(entry => entry.appId === appId); if (index >= 0) vaultProviders.splice(index, 1); },
        },
      };
      window.AppSandbox = {
        _internal: { fsWatchers: new Map(), loadPushState: () => ({}) },
        async storageLedgerSnapshot() {
          return {
            apps: ${JSON.stringify(THIRD_PARTY)}.map(([appId, , , permissions]) => ({
              appId, kvUsage: 18432 * (permissions.length + 1), budgets: { storageQuotaBytes: 5 * 1024 ** 2 },
            })),
            // Shared-tree and picked-file access, newest first.
            accessLog: [
              { appId: 'com.example.notes', kind: 'shared-file-write', detail: '/home/alex/Documents/ideas.md', t: Date.now() - 90_000 },
              { appId: 'com.example.weather', kind: 'shared-file-read', detail: '/home/alex/Pictures/harbour.jpg', t: Date.now() - 1800_000 },
              { appId: 'com.example.radio', kind: 'picked-file-read', detail: 'playlist.m3u', t: Date.now() - 7200_000 },
            ],
          };
        },
        async macPolicySnapshot() {
          return {
            info: {
              policyVersion: 3, domains: { untrusted_app: 'enforcing', platform_module: 'permissive' },
              grantCoupledEndpoints: 41, advisoryEndpoints: 3, advisoryFamilies: 2, neverallow: 5, auditDropped: 0, denialsToday: 2,
            },
            denials: [
              { appId: 'com.example.radio', perms: ['device:microphone'], enforced: true, endpoint: 'audio.capture', t: Date.now() - 3600_000 },
              { appId: 'com.example.notes', perms: ['device:geolocation'], enforced: true, endpoint: 'geo.position', t: Date.now() - 7200_000 },
            ],
          };
        },
        getRootAuditLog: () => [
          { appName: 'Terminal', appId: 'com.nbosp.terminal', api: 'fs.writeSystem', timestamp: Date.now() - 60_000 },
          { appName: 'Updater', appId: 'com.nbosp.updater', api: 'system.install', timestamp: Date.now() - 120_000 },
        ],
        subscribeRootAudit() { return () => {}; },
        reloadAfterRootRevocation() {},
      };
      const defaults = { browser: 'com.nbosp.browser', email: 'com.nbosp.email', home: 'com.nbosp.launcher' };
      window.DefaultApps = {
        CATEGORIES: { browser: { name: 'Web browser' }, email: { name: 'Email' }, home: { name: 'Home app' } },
        getDefault: categoryId => defaults[categoryId] ?? null,
        getAppsForCategory: categoryId => (categoryId === 'home'
          ? [{ id: 'com.nbosp.launcher', name: 'Launcher', icon: 'layout' }]
          : Object.values(os.apps).filter(app => !app.devOnly && app.id !== 'com.nbosp.settings')),
        setDefault(categoryId, appId) { defaults[categoryId] = appId; return true; },
      };
      window.Notify.listChannels = appId => (appId === 'com.example.notes'
        ? [{ id: 'messages', name: 'Messages', description: 'Replies and mentions', importance: 'high', declaredImportance: 'default', enabled: true }]
        : [{ id: 'updates', name: 'Updates', importance: 'default', declaredImportance: 'default', enabled: true }]);
      window.Notify.listAppsWithChannels = () => ['com.example.notes', 'com.example.weather', 'com.nbosp.email', 'com.nbosp.store'];
      window.Notify.getChannel = () => ({ importance: 'default' });
      window.Notify.setChannelOverride = () => {};
      // The signed-in account's usage and quota, and every account's for an administrator.
      const usage = { uid: 1000, username: 'alex', usageBytes: 314_572_800, quotaBytes: 10_737_418_240 };
      window.SessionManager = {
        isAdmin: () => true,
        changePin: async () => true,
        changePassphrase: async () => true,
        async authFetch(url) {
          const data = url === '/api/security/admin-mode' ? { success: true, adminEnabled: true }
            : url === '/api/auth/usage' ? { success: true, data: { usage } }
            : url === '/api/auth/admin/usage' ? { success: true, data: { usage: [usage, { uid: 1001, username: 'sam', usageBytes: 52_428_800, quotaBytes: 10_737_418_240 }] } }
            : null;
          return { ok: !!data, status: data ? 200 : 404, json: data };
        },
      };
      window.RegistryPrefs = { shortcuts: () => ({}), setShortcuts() {} };
      window.RegistryBootState = { clearFlags: () => true };
      window.TrustStore = { systemSignatureTier: () => 'system' };
      window.WallpaperService = { getPresets: () => ${JSON.stringify(WALLPAPERS)} };
      window.NovaVPNService = {
        async getStatus() { return { active: false, providerId: null }; },
        async getProviders() { return [{ id: 'wireguard', name: 'WireGuard', granted: true }, { id: 'corp', name: 'Company VPN', granted: false }]; },
      };
      window.detectBrowser = () => 'Chrome';
      window.LockScreenService = { switchUser: async () => true };
      window.NovaRoot = { endSession: async () => true };
    };
  };
`)();

async function openSection(page, name) {
  await page.locator('nova-sidebar nova-list-item', { hasText: name }).first().click();
  await page.waitForTimeout(250);
}

export default {
  scenarios: {
    default: { setup },
    appearance: { setup, run: page => openSection(page, 'Appearance') },
    accessibility: { setup, run: page => openSection(page, 'Accessibility') },
    desktop: { setup, run: page => openSection(page, 'Desktop') },
    system: { setup, run: page => openSection(page, 'System') },
    region: { setup, run: page => openSection(page, 'Date') },
    connectivity: { setup, run: page => openSection(page, 'Connectivity') },
    vpn: { setup, run: page => openSection(page, 'VPN') },
    storage: { setup, run: page => openSection(page, 'Storage') },
    notifications: { setup, run: page => openSection(page, 'Notifications') },
    privacy: { setup, run: page => openSection(page, 'Privacy') },
    autofill: { setup, run: page => openSection(page, 'Autofill') },
    'default-apps': {
      setup,
      async run(page) {
        await openSection(page, 'Default Apps');
        await page.locator('nova-button', { hasText: 'Change' }).first().click();
        await page.waitForSelector('dialog.nova-modal-panel[open]');
        await page.waitForTimeout(300);
      },
    },
    root: { setup, run: page => openSection(page, 'Root') },
    about: { setup, run: page => openSection(page, 'About') },
  },
};
