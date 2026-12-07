// tests/apps/appmanager.test.js — window app: package panel, install flow with
// the untrusted-package dialog, disable/enable, search, onDrop routing, web apps.
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { resetTestStorage } from '../setup.js';
import { loadWindowApp, initApp, settle } from '../helpers/app-harness.js';

const APPS_KEY = 'nova_installed_apps';
const LOG_KEY = 'nova_appmanager_log';

function makeOS() {
  return {
    apps: {},
    windows: new Map(),
    settings: { get: () => undefined, set: vi.fn() },
  };
}

// Full host environment appmanager's init expects (registry, Notify, WM, …).
// setInterval is stubbed because init() installs a 2s registry-poll timer.
async function loadAppManager({
  seedApps = [],
  systemDialogs = { open: vi.fn(async () => null) },
  modalResult,
  novaLibraries,
  extra = {},
} = {}) {
  const showModal = vi.fn(() => Promise.resolve(modalResult));
  const loaded = await loadWindowApp('appmanager', {
    stubs: {
      extra: {
        OS: makeOS(),
        APP_REGISTRY: [],
        Notify: { show: vi.fn() },
        SystemDialogs: systemDialogs,
        WM: { createWindow: vi.fn(), closeWindow: vi.fn(), updateTaskbar: vi.fn() },
        showModal,
        setInterval: () => 0,
        ...extra,
      },
    },
  });
  const { app, window } = loaded;
  if (seedApps.length) window.localStorage.setItem(APPS_KEY, JSON.stringify(seedApps));
  const content = initApp(app, { window, options: { novaLibraries } });
  await settle(); // init() is async: the UI is built after `await getStoredApps()`
  return { ...loaded, Notify: window.Notify, WM: window.WM, showModal, content, os: window.OS };
}

function listRows(content) {
  return [...content.querySelectorAll('.app-manager-package-item')];
}

describe('App Manager app (js/apps/appmanager)', () => {
  beforeEach(() => resetTestStorage());

  it('registers a full app descriptor with the host', async () => {
    const { app } = await loadWindowApp('appmanager');
    expect(app).toBeTruthy();
    expect(app.id).toBe('com.nbosp.appmanager');
    expect(app.name).toBe('App Manager');
    expect(app.version).toBe('3.0.2');
    expect(app.icon).toBe('assets/icon.svg');
    expect(app.description).toContain('.novaapp packages');
    expect(app.defaultSize).toEqual([980, 640]);
    expect(app.minSize).toEqual([720, 480]);
    expect(typeof app.onDrop).toBe('function');
    expect(typeof app.init).toBe('function');
  });

  it('shows the missing-data-directory fallback when AppDirs is absent', async () => {
    const { app, window } = await loadWindowApp('appmanager', { stubs: { AppDirs: null } });
    const content = initApp(app, { window });
    await settle();
    expect(content.textContent).toContain('App data directory missing');
    expect(content.textContent).toContain('com.nbosp.appmanager');
    expect(content.querySelector('[data-tab="packages"]')).toBeNull();
  });

  it('renders the Apps/Web Apps tab bar and the packages panel with an install drop zone', async () => {
    const { content } = await loadAppManager();
    expect(content.querySelector('.app-manager-header')).toBeNull();
    expect(content.firstElementChild.classList.contains('app-manager-tabs')).toBe(true);
    const tabs = [...content.querySelectorAll('[data-tab]')];
    expect(tabs.map((t) => t.dataset.tab)).toEqual(['packages', 'webapps']);
    expect(tabs[0].textContent).toContain('Apps');
    expect(tabs[1].textContent).toContain('Web Apps');
    // Packages panel: search + install + show-hidden + empty detail drop zone
    expect(content.querySelector('#app-installer-search-input')).toBeTruthy();
    expect(content.querySelector('#app-manager-show-hidden')).toBeTruthy();
    expect(content.classList.contains('app-manager-root')).toBe(true);
    expect(content.querySelector('.app-manager-tabs')).toBeTruthy();
    expect(content.querySelector('.app-manager-panel--packages')).toBeTruthy();
    const labels = [...content.querySelectorAll('label')].map((l) => l.textContent);
    expect(labels).toContain('Show hidden apps');
    expect(content.textContent).toContain('Install a .novaapp Package');
    expect(content.textContent).toContain('Drop a');
    // With "Show hidden apps" off and nothing installed, the list offers the hint
    expect(content.textContent).toContain('Enable');
    expect(content.textContent).toContain('Show hidden apps');
  });

  it('uses the path-only System Dialogs picker for package imports', async () => {
    const systemDialogs = { open: vi.fn(async () => null) };
    const { content } = await loadAppManager({ systemDialogs });
    const install = [...content.querySelectorAll('button')]
      .find(button => button.textContent.includes('Install'));

    install.click();
    await settle();

    expect(systemDialogs.open).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Install .novaapp',
      multiple: true,
      pathOnly: true,
    }));
  });

  it('reveals Setup and NovaReg only when Show hidden apps is enabled', async () => {
    const { content, WM } = await loadAppManager({
      seedApps: [
        { id: 'com.nbosp.setup', name: 'NovaByte Setup', system: true, version: '3.0.2' },
        { id: 'com.nbosp.novareg', name: 'NovaReg', system: true, version: '3.0.2' },
      ],
    });
    expect(listRows(content)).toHaveLength(0);

    const showHidden = content.querySelector('#app-manager-show-hidden');
    showHidden.checked = true;
    showHidden.dispatchEvent(new content.ownerDocument.defaultView.Event('change', { bubbles: true }));

    expect(listRows(content)).toHaveLength(2);
    expect(listRows(content).map(row => row.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('NovaByte Setup'), expect.stringContaining('NovaReg')]),
    );

    listRows(content).find(row => row.textContent.includes('NovaByte Setup')).click();
    const launch = [...content.querySelectorAll('button')].find(button => button.textContent.includes('First-boot only'));
    expect(launch.disabled).toBe(true);
    launch.disabled = false;
    launch.click();
    expect(WM.createWindow).not.toHaveBeenCalled();
  });

  it('uses the live bundled icon instead of stale package metadata', async () => {
    const os = makeOS();
    os.apps['com.nbosp.browser'] = {
      id: 'com.nbosp.browser',
      name: 'Browser',
      icon: 'data:image/svg+xml;base64,PHN2Zy8+',
      source: 'system-bundle',
    };
    const { content } = await loadAppManager({
      seedApps: [{
        id: 'com.nbosp.browser',
        name: 'Browser',
        icon: 'globe',
        source: 'system-bundle',
        system: true,
        version: '3.0.2',
      }],
      extra: { OS: os },
    });

    const showHidden = content.querySelector('#app-manager-show-hidden');
    showHidden.checked = true;
    showHidden.dispatchEvent(new content.ownerDocument.defaultView.Event('change', { bubbles: true }));

    const icon = content.querySelector('.app-manager-package-item .app-manager-package-icon img');
    expect(icon?.getAttribute('src')).toBe('data:image/svg+xml;base64,PHN2Zy8+');
  });

  it('lists installed packages sorted by name and shows a detail view on click', async () => {
    const { content, window } = await loadAppManager({
      seedApps: [
        { id: 'com.zeta.app', name: 'Zeta Tool', version: '2.0.0', author: 'Zed', source: 'file' },
        { id: 'com.alpha.app', name: 'Alpha App', version: '1.2.3', author: 'Ann', verified: true, source: 'file' },
      ],
    });
    const rows = listRows(content);
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Alpha App'); // alphabetical
    expect(rows[0].textContent).toContain('v1.2.3');
    expect(rows[0].textContent).toContain('✓ Verified'); // verified badge

    rows[0].click();
    // Detail header: name, version, author + action buttons
    expect(content.textContent).toContain('Alpha App');
    expect(content.textContent).toContain('v1.2.3 · Ann');
    const buttons = [...content.querySelectorAll('button')].map((b) => b.textContent.trim());
    expect(buttons.some((t) => t.includes('Launch'))).toBe(true);
    expect(buttons.some((t) => t.includes('Uninstall'))).toBe(true);
    expect(buttons.some((t) => t.includes('Permissions'))).toBe(true);
    expect(buttons.some((t) => t.includes('App Info'))).toBe(true);
    expect(buttons.some((t) => t.includes('Clear App Data'))).toBe(true);
    expect(buttons.some((t) => t.includes('Force Stop'))).toBe(true);
  });

  it('lets users grant fs:access from the selected app Permissions dialog', async () => {
    let granted = false;
    const manager = {
      PERMISSION_TYPES: { SYSTEM_ROOT: 'system:root' },
      PERMISSION_CATEGORIES: { 'fs:access': { label: 'Manage all files', risk: 'critical' } },
      permissionLabel: () => 'Manage all files',
      isGranted: () => granted,
      isDenied: () => false,
      getAppPermissions: () => [],
      grantPermission: vi.fn(async () => { granted = true; }),
      revokePermission: vi.fn(async () => { granted = false; }),
      resetPermission: vi.fn(async () => {}),
    };
    const { content } = await loadAppManager({
      seedApps: [{
        id: 'com.test.files',
        name: 'File app',
        version: '1.0.0',
        permissions: ['fs:access'],
      }],
      extra: { AppPermissionManager: manager },
    });

    listRows(content)[0].click();
    [...content.querySelectorAll('button')]
      .find(button => button.textContent.includes('Permissions'))
      .click();

    const dialog = content.querySelector('[role="dialog"]');
    expect(dialog.textContent).toContain('Manage all files');
    expect(dialog.textContent).toContain('fs:access');
    const toggle = dialog.querySelector('input[type="checkbox"]');
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    toggle.dispatchEvent(new content.ownerDocument.defaultView.Event('change', { bubbles: true }));
    await settle();

    expect(manager.grantPermission).toHaveBeenCalledWith('fs:access', 'com.test.files', expect.objectContaining({
      permanent: true,
      grantedBy: 'user',
    }));
    expect(toggle.checked).toBe(true);
  });

  it('uninstalls through the shared app-management library after confirmation', async () => {
    const uninstallApp = vi.fn(async () => ({ cleanupErrors: [] }));
    const novaLibraries = {
      import: vi.fn(async () => ({ uninstallApp })),
    };
    const { content } = await loadAppManager({
      seedApps: [{ id: 'com.example.notes', name: 'Notes', version: '1.0.0', system: false }],
      modalResult: 'confirm',
      novaLibraries,
    });

    content.querySelector('.app-manager-package-item').click();
    const uninstallButton = [...content.querySelectorAll('button')]
      .find(button => button.textContent.includes('Uninstall'));
    uninstallButton.click();
    await settle();

    expect(novaLibraries.import).toHaveBeenCalledWith('os.app-management');
    expect(uninstallApp).toHaveBeenCalledWith('com.example.notes');
    expect(JSON.parse(content.ownerDocument.defaultView.localStorage.getItem(APPS_KEY))).toEqual([]);
  });

  it('filters the package list by the debounced search box', async () => {
    const { content, window } = await loadAppManager({
      seedApps: [
        { id: 'com.a.one', name: 'Note Taker', version: '1.0.0' },
        { id: 'com.b.two', name: 'Image Tool', version: '1.0.0' },
      ],
    });
    expect(listRows(content)).toHaveLength(2);
    const search = content.querySelector('#app-installer-search-input');
    search.value = 'image';
    search.dispatchEvent(new window.Event('input', { bubbles: true }));
    await settle(200); // 150ms debounce
    const rows = listRows(content);
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Image Tool');

    search.value = 'zzz';
    search.dispatchEvent(new window.Event('input', { bubbles: true }));
    await settle(200);
    expect(content.textContent).toContain('No apps match.');
  });

  it('disables and re-enables an app, persisting to nova_disabled_apps', async () => {
    const { content, window, Notify } = await loadAppManager({
      seedApps: [{ id: 'com.test.app', name: 'Toggle Me', version: '1.0.0' }],
    });
    listRows(content)[0].click();
    let toggle = [...content.querySelectorAll('button')].find((b) => b.textContent.includes('Disable'));
    toggle.click();
    expect(JSON.parse(window.localStorage.getItem('nova_disabled_apps'))).toEqual(['com.test.app']);
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'App Disabled', type: 'success' }));
    // List row flags it and the action becomes Enable
    expect(listRows(content)[0].textContent).toContain('disabled');
    toggle = [...content.querySelectorAll('button')].find((b) => b.textContent.includes('Enable'));
    expect(toggle).toBeTruthy();
    toggle.click();
    expect(JSON.parse(window.localStorage.getItem('nova_disabled_apps'))).toEqual([]);
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'App Enabled' }));
  });

  it('blocks launching a dev-only tool while Developer Mode is off', async () => {
    const { content, WM, showModal } = await loadAppManager({
      seedApps: [{ id: 'com.nbosp.devconsole', name: 'Console', version: '3.0.2', devOnly: true }],
    });
    listRows(content)[0].click();
    const launch = [...content.querySelectorAll('button')].find((b) => b.textContent.includes('Launch'));
    launch.click();
    expect(WM.createWindow).not.toHaveBeenCalled();
    expect(showModal).toHaveBeenCalledWith(
      'Developer Mode Required',
      expect.stringContaining('Console'),
      expect.anything(),
    );
  });

  it('closing the running app happens before the update mutates the registry', async () => {
    const { content, window, document, WM, os, showModal } = await loadAppManager({
      seedApps: [{ id: 'com.test.app', name: 'Test App', version: '1.0.0', source: 'file' }],
      modalResult: 'confirm',
    });
    // the app under replacement is running: one open window
    os.windows.set('win-7', { appId: 'com.test.app' });

    const pkg = {
      novabyte_app: true,
      manifest: { id: 'com.test.app', name: 'Test App', version: '2.0.0', entry: 'index.html' },
      files: { 'index.html': Buffer.from('<h1>Test</h1>').toString('base64') },
    };
    const file = new window.File([JSON.stringify(pkg)], 'test.novaapp', { type: 'application/json' });

    const pending = content._novaAppProcessFile(file);
    await settle();
    // unsigned package → untrusted dialog; take the documented override path
    document.querySelector('#nb-untrusted-more-btn').click();
    document.querySelector('#nb-untrusted-launch-btn').click();
    const result = await pending;
    expect(result).toBe('installed');
    const updateDialog = showModal.mock.calls.find(call => call[5]?.variant === 'app-update');
    expect(updateDialog[0]).toBe('Update Test App');
    expect(updateDialog[1].querySelector('.app-manager-update-version--current').textContent).toBe('v1.0.0');
    expect(updateDialog[1].querySelector('.app-manager-update-version--next').textContent).toBe('v2.0.0');
    expect(updateDialog[2][1].label).toBe('Update');

    // the open window was closed with forceKill BEFORE the registry/store swap
    expect(WM.closeWindow).toHaveBeenCalledWith('win-7', { forceKill: true });
    // and the new install landed with the replaced version
    const stored = JSON.parse(window.localStorage.getItem(APPS_KEY));
    expect(stored.find(a => a.id === 'com.test.app')?.version).toBe('2.0.0');
  });

  it('uses the Update confirmation before replacing a trusted system bundle', async () => {
    const replaceBundle = vi.fn(async () => ({ ok: true }));
    const { content, window, showModal } = await loadAppManager({
      seedApps: [{ id: 'com.test.system', name: 'Test System App', version: '1.0.0', system: true, source: 'system-bundle' }],
      modalResult: 'confirm',
      extra: {
        AppPackage: {
          verifyIntegrity: vi.fn(async () => true),
          verifyAgainstTrustStore: vi.fn(async () => ({ trusted: true, signer: 'NovaByte System' })),
        },
        TrustStore: { list: () => [], isRevoked: () => false },
        NovaPackageWatcher: { replaceBundle },
        fetch: vi.fn(async () => ({
          ok: true,
          json: async () => [{ id: 'com.test.system' }],
        })),
      },
    });
    const pkg = {
      novabyte_app: true,
      manifest: { id: 'com.test.system', name: 'Test System App', version: '2.0.0', entry: 'index.html', system: true },
      integrity: { method: 'sha256', payloadHash: 'test', fileHashes: {} },
      files: { 'index.html': Buffer.from('<h1>Test</h1>').toString('base64') },
    };
    const file = new window.File([JSON.stringify(pkg)], 'test-system.novaapp', { type: 'application/json' });

    expect(await content._novaAppProcessFile(file)).toBe('installed');
    const updateDialog = showModal.mock.calls.find(call => call[5]?.variant === 'app-update');
    expect(updateDialog[0]).toBe('Update Test System App');
    expect(updateDialog[2][1].label).toBe('Update');
    expect(replaceBundle).toHaveBeenCalledWith('com.test.system', expect.any(String));
  });

  it('checks the build counter before replacing an installed package', async () => {
    const assertBuildCounter = vi.fn(async () => {
      throw new Error('Package buildNumber is required to replace installed build 4');
    });
    const { content, window, Notify } = await loadAppManager({
      seedApps: [{
        id: 'com.test.app',
        name: 'Test App',
        version: '1.0.0',
        buildNumber: 4,
        manifest: { buildNumber: 4 },
        source: 'file',
      }],
      extra: {
        AppPackage: {
          assertBuildCounter,
          verifyAgainstTrustStore: vi.fn(async () => ({
            trusted: true,
            signer: 'Publisher',
            signerIdentity: `sha256:${'a'.repeat(64)}`,
          })),
        },
        TrustStore: { list: () => [], isRevoked: () => false },
      },
    });
    const pkg = {
      novabyte_app: true,
      manifest: { id: 'com.test.app', name: 'Test App', version: '2.0.0', entry: 'index.html' },
      files: { 'index.html': Buffer.from('<h1>Test</h1>').toString('base64') },
    };
    const file = new window.File([JSON.stringify(pkg)], 'test.novaapp', { type: 'application/json' });

    expect(await content._novaAppProcessFile(file)).toBe('failed');
    expect(assertBuildCounter).toHaveBeenCalledWith(pkg, expect.objectContaining({
      id: 'com.test.app',
      buildNumber: 4,
    }), expect.objectContaining({ verified: true }));
    expect(JSON.parse(window.localStorage.getItem(APPS_KEY))[0].version).toBe('1.0.0');
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Install Failed',
      body: expect.stringContaining('buildNumber is required'),
    }));
  });

  it('installs an unsigned .novaapp after the untrusted-dialog override', async () => {
    const { content, window, Notify, document } = await loadAppManager();
    const pkg = {
      novabyte_app: true,
      manifest: { id: 'com.hobby.app', name: 'Hobby App', version: '0.1.0', entry: 'index.html', description: 'Just testing' },
      files: { 'index.html': Buffer.from('<h1>Test</h1>').toString('base64') },
    };
    const file = new window.File([JSON.stringify(pkg)], 'hobby.novaapp', { type: 'application/json' });

    // Exposed install hook (also used by the registerApp-level onDrop).
    // Don't await yet: the promise stays pending until the dialog is answered.
    const pending = content._novaAppProcessFile(file);
    await settle(); // FileReader runs async, then the untrusted dialog opens
    // Unsigned package (no AppPackage/TrustStore in this context) → dialog
    const moreBtn = document.querySelector('#nb-untrusted-more-btn');
    expect(moreBtn).toBeTruthy();
    expect(document.querySelector('#nb-untrusted-launch-btn').style.display).toBe('none');
    moreBtn.click();
    expect(document.querySelector('#nb-untrusted-launch-btn').style.display).toBe('inline-block');
    document.querySelector('#nb-untrusted-launch-btn').click();

    expect(await pending).toBe('installed');
    const stored = JSON.parse(window.localStorage.getItem(APPS_KEY));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ id: 'com.hobby.app', name: 'Hobby App', version: '0.1.0', verified: false });
    expect(stored[0].files).toEqual(pkg.files); // package files stored verbatim
    // Install log + notification + detail view now shows the app
    const log = JSON.parse(window.localStorage.getItem(LOG_KEY));
    expect(log[0]).toMatchObject({ action: 'install', appId: 'com.hobby.app' });
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'App Installed', type: 'success' }));
    expect(content.textContent).toContain('Hobby App');
    // The package is registered with the OS so the launcher can open it
    expect(window.OS.apps['com.hobby.app']).toBeTruthy();
    expect(window.APP_REGISTRY.some((a) => a.id === 'com.hobby.app')).toBe(true);
  });

  it('reads NW-style File objects whose .path is the empty string via the text() fallback', async () => {
    // Regression for the Files app right-click Install bug: files synthesized
    // with `new File(...)` under NW.js carry a string .path of '' — the native
    // fast-path used to be taken for it and die on fs.readFile('') (ENOENT
    // open ''). An empty path must fall through to the file.text() branch.
    const { content, window, document } = await loadAppManager();
    const pkg = {
      novabyte_app: true,
      manifest: { id: 'com.synthetic.app', name: 'Synthetic App', version: '0.2.0', entry: 'index.html', description: 'Built from bytes' },
      files: { 'index.html': Buffer.from('<h1>Test</h1>').toString('base64') },
    };
    const file = new window.File([JSON.stringify(pkg)], 'synthetic.novaapp', { type: 'application/json' });
    file.path = ''; // the NW.js constructor-built File quirk

    const pending = content._novaAppProcessFile(file);
    await settle(); // reads the bytes, then the untrusted dialog opens
    const moreBtn = document.querySelector('#nb-untrusted-more-btn');
    expect(moreBtn).toBeTruthy();
    moreBtn.click();
    document.querySelector('#nb-untrusted-launch-btn').click();

    expect(await pending).toBe('installed');
    const stored = JSON.parse(window.localStorage.getItem(APPS_KEY));
    expect(stored[0]).toMatchObject({ id: 'com.synthetic.app', name: 'Synthetic App', verified: false });
  });

  it('rejects invalid packages with an install-failed notification', async () => {
    const { content, window, Notify, document } = await loadAppManager();

    // Not .novaapp at all → invalid-file toast
    await content._novaAppProcessFile(new window.File(['{}'], 'thing.txt', { type: 'text/plain' }));
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Invalid File' }));

    // Malformed JSON → security error (eval-style packages are no longer supported)
    Notify.show.mockClear();
    const r1 = await content._novaAppProcessFile(new window.File(['not json{'], 'bad.novaapp', { type: 'application/json' }));
    expect(r1).toBe('failed');
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Install Failed',
      body: expect.stringContaining('not valid JSON'),
    }));

    // Valid JSON but missing manifest fields
    Notify.show.mockClear();
    const r2 = await content._novaAppProcessFile(new window.File([JSON.stringify({ manifest: { id: 'x' } })], 'x.novaapp', { type: 'application/json' }));
    expect(r2).toBe('failed');
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.stringContaining('Missing required manifest fields'),
    }));
    expect(document.querySelector('#nb-untrusted-more-btn')).toBeNull(); // no dialog leaked
    expect(window.localStorage.getItem(APPS_KEY)).toBeNull(); // nothing installed
  });

  it('routes drops through onDrop: rejects non-packages and uninitialized windows', async () => {
    const { app, Notify } = await loadAppManager();
    await app.onDrop({ name: 'photo.png' }, {});
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Invalid File',
      body: 'Please select a valid .novaapp package.',
    }));

    Notify.show.mockClear();
    await app.onDrop({ name: 'app.novaapp' }, {}); // no state.content._novaAppProcessFile
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Not Ready',
      body: expect.stringContaining('still loading'),
    }));
  });

  it('manages web apps on the Web Apps tab with add + launch', async () => {
    const wam = {
      getAllApps: vi.fn(() => [{ id: 'docs', name: 'Docs Site', url: 'https://docs.example.com/page', icon: null }]),
      addApp: vi.fn((data) => ({ id: 'added-' + Date.now(), ...data })),
      removeApp: vi.fn(),
    };
    const { content, window, WM } = await loadAppManager();
    window.WebAppManager = wam;

    content.querySelector('[data-tab="webapps"]').click();
    expect(content.textContent).toContain('Docs Site');
    expect(content.textContent).toContain('docs.example.com'); // extracted host

    // Click the row → detail with Open/Remove
    const rows = listRows(content);
    rows[0].click();
    const openBtn = [...content.querySelectorAll('button')].find((b) => b.textContent.includes('Open'));
    openBtn.click();
    // window.openWebApp is not defined → fallback path registers webapp_<id>
    expect(WM.createWindow).toHaveBeenCalledWith('webapp_docs');

    // "+ Add" returns to the add form with required-field validation
    const addBtn = [...content.querySelectorAll('button')].find((b) => b.textContent.includes('Add'));
    addBtn.click();
    expect(content.querySelector('#web-app-url-input')).toBeTruthy();
    expect(content.querySelector('#web-app-name-input')).toBeTruthy();
    const save = [...content.querySelectorAll('button')].find((b) => b.textContent.includes('Add Web App'));
    save.click();
    expect(content.textContent).toContain('URL is required.');
    content.querySelector('#web-app-url-input').value = 'not a url';
    content.querySelector('#web-app-name-input').value = 'X';
    save.click();
    expect(content.textContent).toContain('Please enter a valid URL.');
  });
});
