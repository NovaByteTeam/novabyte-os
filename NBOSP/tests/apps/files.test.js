// tests/apps/files.test.js — window app: file manager grid/list views, folder
// navigation, search, selection, context menus, rename, trash, and file drop.
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { posix as linuxPath } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resetTestStorage } from '../setup.js';
import { loadWindowApp, initApp, settle } from '../helpers/app-harness.js';
import { createFakeFS } from '../helpers/fake-fs.js';

// Wraps the shared fake FS with the handful of Files-specific members
// (getMimeIcon/uniqueName/emptyTrash, desktop special folder).
function makeFS() {
  const fs = createFakeFS();
  fs.specialFolders.desktop = fs.ensureAppDir('desktop-seed').id;
  fs.getMimeIcon = (mime, name) => (mime && mime.startsWith('image/') ? 'image' : 'file');
  fs.uniqueName = (parentId, name) => name;
  fs.emptyTrash = async () => {};
  return fs;
}

async function loadFiles({ fs, registry = null, settings = {}, linuxModules = null } = {}) {
  const showPromptValue = { current: null };
  const mocks = {
    Notify: { show: vi.fn() },
    ContextMenu: { show: vi.fn() },
    showModal: vi.fn(() => Promise.resolve(undefined)),
    showPrompt: vi.fn(() => Promise.resolve(showPromptValue.current)),
    openFileWithDefaultApp: vi.fn(),
    renderDesktopIcons: vi.fn(),
    workerCall: vi.fn(async () => {}),
    eventsOn: vi.fn(),
    eventsOff: vi.fn(),
  };
  const OS = {
    settings: { get: key => settings[key] },
    apps: {
      'com.nbosp.novareg': {
        icon: `data:image/svg+xml;base64,${Buffer.from(
          '<svg><!-- background --><rect rx="112"/><!-- faint N --><text>N</text><!-- registry database cylinder --><path d="M1"/></svg>',
        ).toString('base64')}`,
      },
    },
    clipboard: null,
    events: { on: mocks.eventsOn, off: mocks.eventsOff },
    workers: { fs: { call: mocks.workerCall } },
  };
  const WM = { createWindow: vi.fn(() => ({})) };
  const loaded = await loadWindowApp('files', {
    stubs: {
      extra: {
        OS,
        Notify: mocks.Notify,
        ContextMenu: mocks.ContextMenu,
        showModal: mocks.showModal,
        showPrompt: mocks.showPrompt,
        WM,
        openFileWithDefaultApp: mocks.openFileWithDefaultApp,
        renderDesktopIcons: mocks.renderDesktopIcons,
        ...(registry ? { NovaRegistry: registry } : {}),
        ...(linuxModules ? {
          process: { platform: 'linux' },
          Buffer,
          require: name => {
            if (name === 'fs') return linuxModules.fs;
            if (name === 'path') return linuxModules.path || linuxPath;
            if (name === 'os') return linuxModules.os || { homedir: () => '/home/nbosp' };
            if (name === 'child_process') return linuxModules.childProcess || {};
            if (name === 'url') return { pathToFileURL };
            throw new Error(`Unexpected module: ${name}`);
          },
        } : {}),
      },
    },
  });
  const { app, window } = loaded;
  const FS = fs ?? makeFS();
  window.FS = FS;
  const state = { cleanups: [] };
  const content = initApp(app, { window, state });
  await settle(); // ensureDefaultSystemFolders() → initial renderFiles()
  return { ...loaded, FS, OS, WM, state, content, showPromptValue, ...mocks };
}

function fileItems(content) {
  return [...content.querySelectorAll('.vault-file')];
}

describe('Files app (js/apps/files)', () => {
  beforeEach(() => resetTestStorage());

  it('registers a full app descriptor with the host', async () => {
    const { app } = await loadWindowApp('files');
    expect(app).toBeTruthy();
    expect(app.id).toBe('com.nbosp.files');
    expect(app.name).toBe('Files');
    expect(app.version).toBe('3.0.2');
    expect(app.icon).toBe('assets/icon.svg');
    expect(app.defaultSize).toEqual([780, 520]);
    expect(app.minSize).toEqual([480, 340]);
    // Extension → MIME fallback map exposed for external callers
    expect(app._extMap.png).toBe('image/png');
    expect(app._extMap.txt).toBe('text/plain');
    expect(app._extMap['nope']).toBeUndefined();
    expect(typeof app.onDrop).toBe('function');
    expect(typeof app.init).toBe('function');
  });

  it('shows the missing-data-directory fallback when AppDirs is absent', async () => {
    const { app, window } = await loadWindowApp('files', {
      stubs: {
        AppDirs: null,
        // Quirk: the FilesApp constructor reads FS.rootId BEFORE mount()'s
        // AppDirs guard runs, so the guard is only reachable when the FS
        // service exists. Without FS the init would throw instead.
        extra: { FS: makeFS() },
      },
    });
    const content = initApp(app, { window });
    await settle();
    expect(content.textContent).toContain('App data directory missing');
    expect(content.textContent).toContain('com.nbosp.files');
    expect(content.querySelector('.vault-app-root')).toBeNull();
  });

  it('browses outside the home while hiding and blocking other user homes', async () => {
    const userHome = '/home/nbosp/users/sam';
    const usersRoot = '/home/nbosp/users';
    const entries = [
      { name: 'sam', isDirectory: () => true, isFile: () => false, isSymbolicLink: () => false },
      { name: 'alex', isDirectory: () => true, isFile: () => false, isSymbolicLink: () => false },
    ];
    const fsPromises = {
      readdir: vi.fn(async target => target === usersRoot ? entries : []),
      lstat: vi.fn(async () => ({ isDirectory: () => true, size: 0, mode: 0, mtime: new Date(0) })),
      stat: vi.fn(async () => ({ isDirectory: () => true })),
    };
    const loaded = await loadWindowApp('files', {
      stubs: {
        extra: {
          process: { platform: 'linux' },
          FS: { rootId: userHome },
          Notify: { show: vi.fn() },
          SystemDialogs: {
            getMountedVolumes: () => [{ label: 'Data Drive', path: '/mnt/data', icon: 'hard-drive' }],
          },
          require: (name) => {
            if (name === 'fs') return { promises: fsPromises, constants: {} };
            if (name === 'path') return linuxPath;
            if (name === 'os') return { homedir: () => '/home/nbosp' };
            if (name === 'child_process') return {};
            throw new Error(`Unexpected module: ${name}`);
          },
        },
      },
    });

    const state = { cleanups: [] };
    const content = initApp(loaded.app, { window: loaded.window, state });
    await settle();

    const pathInput = content.querySelector('[aria-label="Linux filesystem path"]');
    expect(pathInput.value).toBe(userHome);
    const sidebarItems = [...content.querySelectorAll('.system-file-dialog-side-item')];
    const mountedDrive = sidebarItems.find(item => item.getAttribute('aria-label') === 'Data Drive');
    expect(content.textContent).toContain('Mounted');
    expect(mountedDrive).toBeDefined();
    mountedDrive.click();
    await settle();
    expect(state._linuxPath).toBe('/mnt/data');

    await content._filesApp.navigate('/home/nbosp/Documents');
    await settle();
    expect(state._linuxPath).toBe('/home/nbosp/Documents');
    expect(fsPromises.stat).toHaveBeenCalledWith('/home/nbosp/Documents');

    await content._filesApp.navigate(usersRoot);
    await settle();
    expect(content.querySelectorAll('[data-path$="/sam"]')).toHaveLength(1);
    expect(content.querySelector('[data-path$="/alex"]')).toBeNull();

    await content._filesApp.navigate(`${usersRoot}/alex/Documents`);
    await settle();
    expect(state._linuxPath).toBe(usersRoot);
    expect(fsPromises.stat).not.toHaveBeenCalledWith(`${usersRoot}/alex/Documents`);
    state.cleanups.forEach(cleanup => cleanup());
  });

  it('blocks symlink paths that resolve into another user home', async () => {
    const userHome = '/home/nbosp/users/sam';
    const linkPath = '/home/nbosp/users/other-link';
    const fsPromises = {
      readdir: vi.fn(async () => []),
      stat: vi.fn(async () => ({ isDirectory: () => true })),
    };
    const loaded = await loadWindowApp('files', {
      stubs: {
        extra: {
          process: { platform: 'linux' },
          FS: { rootId: userHome },
          Notify: { show: vi.fn() },
          require: name => {
            if (name === 'fs') return {
              promises: fsPromises,
              constants: {},
              existsSync: target => target === linkPath,
              realpathSync: target => target === linkPath ? '/home/nbosp/users/alex' : target,
            };
            if (name === 'path') return linuxPath;
            if (name === 'os') return { homedir: () => '/home/nbosp' };
            if (name === 'child_process') return {};
            throw new Error(`Unexpected module: ${name}`);
          },
        },
      },
    });
    const state = { cleanups: [] };
    const content = initApp(loaded.app, { window: loaded.window, state });
    await settle();

    await content._filesApp.navigate(`${linkPath}/Documents`);
    await settle();
    expect(state._linuxPath).toBe(userHome);
    expect(fsPromises.stat).not.toHaveBeenCalledWith(`${linkPath}/Documents`);
    state.cleanups.forEach(cleanup => cleanup());
  });

  it('labels unrecognized non-executable Linux files as data', async () => {
    const root = '/home/nbosp/users/sam';
    const entries = [
      { name: 'opaque.unknown', isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false },
    ];
    const fsPromises = {
      readdir: vi.fn(async () => entries),
      lstat: vi.fn(async () => ({
        size: 12,
        mode: 0,
        mtime: new Date(0),
        isDirectory: () => false,
      })),
    };
    const { content } = await loadFiles({
      fs: { rootId: root, specialFolders: {} },
      linuxModules: { fs: { promises: fsPromises, constants: {} } },
    });
    await settle();

    expect(content.querySelector('[data-path$="opaque.unknown"] span:nth-child(2)').textContent).toBe('Data');
  });

  it('shows recognized Linux file types instead of the generic Data label', async () => {
    const root = '/home/nbosp/users/sam';
    const entries = ['photo.png', 'report.pdf', 'deploy.sh', 'archive.zip', 'opaque.unknown'].map(name => ({
      name,
      isDirectory: () => false,
      isFile: () => true,
      isSymbolicLink: () => false,
    }));
    const fsPromises = {
      readdir: vi.fn(async () => entries),
      lstat: vi.fn(async () => ({
        size: 12,
        mode: 0,
        mtime: new Date(0),
        isDirectory: () => false,
      })),
    };
    const { content } = await loadFiles({
      fs: { rootId: root, specialFolders: {} },
      linuxModules: { fs: { promises: fsPromises, constants: {} } },
    });
    await settle();

    const label = name =>
      content.querySelector(`[data-path$="${name}"] span:nth-child(2)`).textContent;
    expect(label('photo.png')).toBe('PNG image');
    expect(label('report.pdf')).toBe('PDF document');
    expect(label('deploy.sh')).toBe('Shell script');
    expect(label('archive.zip')).toBe('ZIP archive');
    expect(label('opaque.unknown')).toBe('Data');
  });

  it('offers to run executable Linux shell scripts instead of opening them as text', async () => {
    const root = '/home/nbosp/users/sam';
    const entries = [
      { name: 'deploy.sh', isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false },
    ];
    const fsPromises = {
      readdir: vi.fn(async () => entries),
      lstat: vi.fn(async () => ({
        size: 12,
        mode: 0o100755,
        mtime: new Date(0),
        isDirectory: () => false,
      })),
      stat: vi.fn(async () => ({ isFile: () => true })),
      access: vi.fn(async () => {}),
      open: vi.fn(async () => ({
        read: async head => head.set([0x23, 0x21]),
        close: async () => {},
      })),
    };
    const childProcess = { spawn: vi.fn() };
    const { content, showModal } = await loadFiles({
      fs: { rootId: root, specialFolders: {} },
      linuxModules: {
        fs: { promises: fsPromises, constants: { X_OK: 1 } },
        childProcess,
      },
    });
    await settle();

    const entry = content.querySelector('[data-path$="deploy.sh"]')._entry;
    expect(entry.executable).toBe(true);
    expect(content.querySelector('[data-path$="deploy.sh"] span:nth-child(2)').textContent).toBe('Shell script');
    await content._filesApp.openEntry(entry);

    expect(fsPromises.access).toHaveBeenCalledWith(entry.path, 1);
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(childProcess.spawn).not.toHaveBeenCalled();
  });

  it('offers TextEdit and More options for Linux files and opens HTML in Browser', async () => {
    const root = '/home/nbosp/users/sam';
    const entries = ['deploy.sh', 'report.bin', 'index.HTM'].map(name => ({
      name,
      isDirectory: () => false,
      isFile: () => true,
      isSymbolicLink: () => false,
    }));
    const fsPromises = {
      readdir: vi.fn(async () => entries),
      lstat: vi.fn(async target => ({
        size: 12,
        mode: target.endsWith('deploy.sh') ? 0o100755 : 0,
        mtime: new Date(0),
        isDirectory: () => false,
      })),
    };
    const FS = { rootId: root, specialFolders: {}, files: new Map(), _indexFile: vi.fn() };
    const { content, ContextMenu, WM, window, state } = await loadFiles({
      fs: FS,
      linuxModules: { fs: { promises: fsPromises, constants: {} } },
    });
    window.showOpenWithDialog = vi.fn();
    await settle();
    const linuxFiles = content._filesApp;
    const hostEntries = [...content.querySelectorAll('[data-path]')].map(row => row._entry);
    const script = hostEntries.find(entry => entry.name === 'deploy.sh');
    const report = hostEntries.find(entry => entry.name === 'report.bin');
    const html = hostEntries.find(entry => entry.name === 'index.HTM');

    linuxFiles.showContextMenu({ clientX: 0, clientY: 0 }, script);
    let actions = ContextMenu.show.mock.calls.at(-1)[2];
    expect(actions.map(action => action.label)).toContain('Run in Terminal');
    expect(actions.map(action => action.label)).toContain('Open in TextEdit');
    expect(actions.map(action => action.label)).toContain('Open with...');
    actions.find(action => action.label === 'Run in Terminal').action();
    expect(WM.createWindow).toHaveBeenCalledWith('com.nbosp.terminal', { runScriptPath: script.path });

    linuxFiles.showContextMenu({ clientX: 0, clientY: 0 }, report);
    actions = ContextMenu.show.mock.calls.at(-1)[2];
    actions.find(action => action.label === 'Open in TextEdit').action();
    expect(WM.createWindow).toHaveBeenCalledWith('com.nbosp.textedit', { path: report.path });
    actions.find(action => action.label === 'Open with...').action();
    expect(window.showOpenWithDialog).toHaveBeenCalledWith(expect.objectContaining({
      id: report.path,
      name: report.name,
      mimeType: 'application/octet-stream',
    }));

    await linuxFiles.openEntry(html);
    expect(WM.createWindow).toHaveBeenCalledWith('com.nbosp.browser', {
      url: pathToFileURL(html.path).href,
    });
    state.cleanups.forEach(cleanup => cleanup());
  });

  it('deletes the full Linux multi-selection, including non-empty directories', async () => {
    const root = '/home/nbosp/users/sam';
    const deleted = [];
    const entries = [
      { name: 'notes.txt', isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false },
      { name: 'Projects', isDirectory: () => true, isFile: () => false, isSymbolicLink: () => false },
    ];
    const fsPromises = {
      readdir: vi.fn(async () => entries),
      lstat: vi.fn(async path => ({
        size: path.endsWith('notes.txt') ? 5 : 4096,
        mode: 0,
        mtime: new Date(0),
        isDirectory: () => path.endsWith('Projects'),
      })),
      rm: vi.fn(async path => { deleted.push(path); }),
    };
    const { content, ContextMenu, showModal } = await loadFiles({
      fs: { rootId: root, specialFolders: {} },
      linuxModules: { fs: { promises: fsPromises, constants: {} } },
    });
    await settle();
    const list = content.querySelector('[role="listbox"]');
    list.dispatchEvent(new content.ownerDocument.defaultView.KeyboardEvent('keydown', {
      key: 'a', ctrlKey: true, bubbles: true,
    }));
    const rows = [...list.querySelectorAll('[data-path]')];
    expect(rows).toHaveLength(2);
    rows[0].dispatchEvent(new content.ownerDocument.defaultView.MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
    }));
    const menu = ContextMenu.show.mock.calls.at(-1)[2];
    showModal.mockResolvedValue('delete');
    await menu.find(item => item.label === 'Delete').action();

    expect(deleted).toEqual([
      `${root}/Projects`,
      `${root}/notes.txt`,
    ]);
    expect(fsPromises.rm).toHaveBeenCalledWith(`${root}/Projects`, { recursive: true });
  });

  it('enforces quota before Linux Files writes and blocks writes in view-only mode', async () => {
    const root = '/home/nbosp/users/sam';
    const fsPromises = {
      readdir: vi.fn(async () => []),
      lstat: vi.fn(),
      stat: vi.fn(async () => ({ isDirectory: () => true })),
      writeFile: vi.fn(),
    };
    const quotaError = Object.assign(new Error('Account storage quota exceeded.'), { code: 'STORAGE_FULL' });
    const FS = {
      rootId: root,
      specialFolders: {},
      assertStorageQuota: vi.fn().mockRejectedValue(quotaError),
    };
    const { content, showPrompt, showPromptValue } = await loadFiles({
      fs: FS,
      linuxModules: { fs: { promises: fsPromises, constants: {} } },
    });
    await settle();
    showPromptValue.current = 'too-large.txt';
    await content._filesApp.createEntry(false);
    expect(FS.assertStorageQuota).toHaveBeenCalledWith(0, 0);
    expect(fsPromises.writeFile).not.toHaveBeenCalled();

    const viewOnly = await loadFiles({
      fs: FS,
      settings: { filesViewOnly: true },
      linuxModules: { fs: { promises: fsPromises, constants: {} } },
    });
    await settle();
    await viewOnly.content._filesApp.createEntry(false);
    expect(viewOnly.showPrompt).not.toHaveBeenCalled();
    expect(viewOnly.Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Blocked' }));
  });

  it('installing a .novaapp survives getter-only File#path and hands App Manager a usable File', async () => {
    // Regression for "Cannot install package / Cannot set property path of
    // #<File> which has only a getter": NW.js ≥0.120 defines File#path as a
    // getter-only accessor, so the old plain assignment threw and the whole
    // install died before reaching App Manager.
    const notifyCalls = [];
    const handedOff = [];
    const managerWindow = {
      appId: 'com.nbosp.appmanager',
      content: { _novaAppProcessFile: async (file) => { handedOff.push(file); return { ok: true }; } },
    };
    const fsPromises = {
      readdir: vi.fn(async () => []),
      lstat: vi.fn(),
      stat: vi.fn(async () => ({ isFile: () => true, isDirectory: () => false, size: 2048 })),
      readFile: vi.fn(async () => new Uint8Array([1, 2, 3, 4])),
    };
    const loaded = await loadWindowApp('files', {
      stubs: {
        extra: {
          process: { platform: 'linux' },
          FS: { rootId: '/home/nbosp' },
          Notify: { show: (n) => notifyCalls.push(n) },
          OS: { windows: new Map() },
          WM: { createWindow: () => managerWindow },
          require: (name) => {
            if (name === 'fs') return { promises: fsPromises, constants: {} };
            if (name === 'path') return linuxPath;
            if (name === 'os') return { homedir: () => '/home/nbosp' };
            if (name === 'child_process') return {};
            throw new Error(`Unexpected module: ${name}`);
          },
        },
      },
    });
    // Emulate NW.js ≥0.120: File#path becomes a getter-only prototype accessor.
    Object.defineProperty(loaded.window.File.prototype, 'path', {
      get() { return ''; },
      configurable: true,
    });

    const content = initApp(loaded.app, { window: loaded.window, state: { cleanups: [] } });
    await settle();

    const linuxApp = content._filesApp;
    expect(linuxApp).toBeTruthy();
    await linuxApp.installPackage('/home/nbosp/Downloads/MyApp.NovaApp');

    // no failure notification — the old code died with the TypeError here
    expect(notifyCalls.filter((n) => n.title === 'Cannot install package')).toEqual([]);
    // and App Manager received a synthetic File with a usable path + name
    expect(handedOff).toHaveLength(1);
    expect(handedOff[0].name).toBe('MyApp.novaapp');
    expect(handedOff[0].path).toBe('/home/nbosp/Downloads/MyApp.NovaApp');
    expect(handedOff[0] instanceof loaded.window.File).toBe(true);
  });

  it('renders the toolbar, default system folders and seeded files in the grid', async () => {
    const fs = makeFS();
    await fs.createFile(fs.rootId, 'readme.txt', 'hello', 'text/plain');
    await fs.createFile(fs.rootId, 'photo.png', 'xyz', 'image/png');
    await fs.createFolder(fs.rootId, 'Projects');
    const { content } = await loadFiles({ fs });

    // Toolbar chrome
    expect(content.querySelector('#file-browser-path-input')).toBeTruthy();
    expect(content.querySelector('#file-browser-search-input')).toBeTruthy();
    const back = content.querySelector('[title="Back"]');
    const up = content.querySelector('[title="Up"]');
    expect(back && up).toBeTruthy();

    // 6 default system folders + the fake FS's data/.Trash + Projects + 2 files
    const items = fileItems(content);
    expect(items).toHaveLength(11);
    const names = items.map((i) => i.querySelector('.vault-file-name').textContent);
    expect(names.slice(0, 9)).toEqual(['.Trash', 'data', 'Documents', 'Downloads', 'Music', 'Pictures', 'Projects', 'System', 'Videos']);
    expect(names[9]).toBe('photo.png');
    expect(names[10]).toBe('readme.txt');
    // Status bar counts everything
    expect(content.querySelector('.vault-statusbar').textContent).toBe('11 items');
    expect(content.querySelector('#file-browser-path-input').value).toBe('/');
  });

  it('renders the sysdialog-style quick-access sidebar and navigates/highlights from it', async () => {
    const fs = makeFS();
    await fs.createFolder(fs.rootId, 'Documents');
    await fs.createFolder(fs.rootId, 'Downloads');
    const { content } = await loadFiles({ fs });
    await settle();

    const sidebar = content.querySelector('.system-file-dialog-sidebar');
    expect(sidebar).toBeTruthy();
    expect(sidebar.getAttribute('aria-label')).toBe('Quick access');
    expect(content.querySelector('.system-file-dialog-side-header').textContent).toBe('Quick access');

    const sideItems = [...content.querySelectorAll('.system-file-dialog-side-item')];
    const labels = sideItems.map((el) => el.getAttribute('aria-label'));
    // Home + every special folder the FS exposes (the fake registers only
    // desktop; plain folders are not quick-access entries).
    expect(labels).toEqual(['Home', 'desktop']);

    // Home is the active location at startup
    const homeBtn = sideItems.find((el) => el.getAttribute('aria-label') === 'Home');
    expect(homeBtn.getAttribute('aria-current')).toBe('true');
    expect(homeBtn.className).toContain('active');

    // clicking a sidebar entry navigates and moves the highlight
    const desktopPath = fs.getPath(fs.specialFolders.desktop);
    sideItems.find((el) => el.getAttribute('aria-label') === 'desktop').click();
    await settle();
    expect(content.querySelector('#file-browser-path-input').value).toBe(desktopPath);
    expect(homeBtn.getAttribute('aria-current')).toBe('false');
    const desktopBtn = [...content.querySelectorAll('.system-file-dialog-side-item')]
      .find((el) => el.getAttribute('aria-label') === 'desktop');
    expect(desktopBtn.getAttribute('aria-current')).toBe('true');
    expect(desktopBtn.className).toContain('active');
  });

  it('Linux backend renders the quick-access sidebar with Home and existing common folders', async () => {
    const userHome = '/home/nbosp/users/sam';
    const existing = new Set(['/home/nbosp/users/sam/Desktop', '/home/nbosp/users/sam/Documents']);
    const fsStub = {
      promises: {
        readdir: vi.fn(async () => []),
        lstat: vi.fn(),
        stat: vi.fn(async () => ({ isDirectory: () => true })),
      },
      constants: {},
      statSync: vi.fn((p) => {
        if (!existing.has(p)) { const e = new Error('ENOENT'); e.code = 'ENOENT'; throw e; }
        return { isDirectory: () => true };
      }),
    };
    const loaded = await loadWindowApp('files', {
      stubs: {
        extra: {
          process: { platform: 'linux' },
          FS: { rootId: userHome },
          require: (name) => {
            if (name === 'fs') return fsStub;
            if (name === 'path') return linuxPath;
            if (name === 'os') return { homedir: () => '/home/nbosp' };
            if (name === 'child_process') return {};
            throw new Error(`Unexpected module: ${name}`);
          },
        },
      },
    });
    const content = initApp(loaded.app, { window: loaded.window, state: { cleanups: [] } });
    await settle();

    const sidebar = content.querySelector('.system-file-dialog-sidebar');
    expect(sidebar).toBeTruthy();
    expect(sidebar.getAttribute('aria-label')).toBe('Quick access');
    const labels = [...content.querySelectorAll('.system-file-dialog-side-item')]
      .map((el) => el.getAttribute('aria-label'));
    // Home + the folders that exist under the account root; Downloads etc.
    // are hidden because statSync reports them missing.
    expect(labels).toEqual(['Home', 'Desktop', 'Documents']);
    const homeBtn = content.querySelector('.system-file-dialog-side-item');
    expect(homeBtn.getAttribute('aria-current')).toBe('true');
  });

  it('navigates into folders by double-click, then Back/Up return to the root', async () => {
    const fs = makeFS();
    const docs = await fs.createFolder(fs.rootId, 'Documents');
    await fs.createFile(docs.id, 'cv.pdf', 'xx', 'application/pdf');
    const { content, window } = await loadFiles({ fs });

    const docsItem = fileItems(content).find((i) => i.querySelector('.vault-file-name').textContent === 'Documents');
    docsItem.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    expect(content.querySelector('#file-browser-path-input').value).toBe('/Documents');
    const inside = fileItems(content).map((i) => i.querySelector('.vault-file-name').textContent);
    expect(inside).toEqual(['cv.pdf']);
    expect(content.querySelector('.vault-statusbar').textContent).toBe('1 item');

    // Back returns to the root. Documents already existed, so only 5 default
    // folders were created: 5 + Documents + data + .Trash = 8.
    content.querySelector('[title="Back"]').click();
    expect(content.querySelector('#file-browser-path-input').value).toBe('/');
    expect(fileItems(content)).toHaveLength(8);

    // Navigate in again, then Up goes to the parent
    fileItems(content).find((i) => i.textContent.includes('Documents'))
      .dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    content.querySelector('[title="Up"]').click();
    expect(content.querySelector('#file-browser-path-input').value).toBe('/');

    // Typing a valid path in the path bar navigates; an invalid one flashes red
    const pathBar = content.querySelector('#file-browser-path-input');
    pathBar.value = '/Documents';
    pathBar.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(pathBar.value).toBe('/Documents');
    pathBar.value = '/does-not-exist';
    pathBar.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(pathBar.style.color).toBe('var(--text-danger)');
  });

  it('filters files through the debounced search box', async () => {
    const fs = makeFS();
    await fs.createFile(fs.rootId, 'report-2024.txt', 'a', 'text/plain');
    await fs.createFile(fs.rootId, 'photo.png', 'b', 'image/png');
    const { content, window } = await loadFiles({ fs });
    const search = content.querySelector('#file-browser-search-input');
    search.value = 'report';
    search.dispatchEvent(new window.Event('input', { bubbles: true }));
    await settle(200); // 150ms debounce
    const names = fileItems(content).map((i) => i.querySelector('.vault-file-name').textContent);
    expect(names).toEqual(['report-2024.txt']);
  });

  it('selects files (single and ctrl-click) and reports the selection in the status bar', async () => {
    const fs = makeFS();
    await fs.createFile(fs.rootId, 'readme.txt', 'hello', 'text/plain'); // 5 B
    await fs.createFile(fs.rootId, 'photo.png', 'xyz', 'image/png');     // 3 B
    const { content, window } = await loadFiles({ fs });
    const items = fileItems(content);
    const status = content.querySelector('.vault-statusbar');

    items.find((i) => i.textContent.includes('readme.txt')).click();
    expect(status.textContent).toBe('1 of 10 selected — 5 B'); // 2 files + 8 system folders
    expect(items.find((i) => i.textContent.includes('readme.txt')).classList.contains('selected')).toBe(true);

    items.find((i) => i.textContent.includes('photo.png'))
      .dispatchEvent(new window.MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(status.textContent).toBe('2 of 10 selected — 8 B');
  });

  it('opens a per-file context menu: Copy sets the clipboard, Move to Trash deletes', async () => {
    const fs = makeFS();
    const file = await fs.createFile(fs.rootId, 'report.txt', 'abc', 'text/plain');
    const { content, window, ContextMenu, OS, Notify, FS, WM } = await loadFiles({ fs });
    window.showOpenWithDialog = vi.fn();
    const item = fileItems(content).find((i) => i.textContent.includes('report.txt'));
    item.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(ContextMenu.show).toHaveBeenCalledTimes(1);
    const items = ContextMenu.show.mock.calls[0][2];
    const labels = items.filter((i) => !i.separator).map((i) => i.label);
    expect(labels).toEqual(['Open', 'Open in TextEdit', 'Open with...', 'Export to Host…', 'Rename', 'Copy', 'Move', 'Move to Trash']);

    items.find(i => i.label === 'Open in TextEdit').action();
    expect(WM.createWindow).toHaveBeenCalledWith('com.nbosp.textedit', { fileId: file.id });
    items.find(i => i.label === 'Open with...').action();
    expect(window.showOpenWithDialog).toHaveBeenCalledWith(file);

    // Copy → clipboard op recorded + notification
    items.find((i) => i.label === 'Copy').action();
    expect(OS.clipboard).toMatchObject({ type: 'copy' });
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Copied', body: 'report.txt copied' }));

    // Move to Trash → file moved into the trash folder, list refreshes
    items.find((i) => i.label === 'Move to Trash').action();
    await settle();
    expect(fileItems(content).some((i) => i.textContent.includes('report.txt'))).toBe(false);
    expect(content.querySelector('.vault-statusbar').textContent).toBe('8 items'); // folders remain
    const trashed = [...fs.files.values()].find((n) => n.name === 'report.txt');
    expect(trashed.parentId).toBe(fs.specialFolders.trash);
  });

  it('moves every selected item to trash when deleting from a selected item context menu', async () => {
    const fs = makeFS();
    const first = await fs.createFile(fs.rootId, 'first.txt', '1', 'text/plain');
    const second = await fs.createFile(fs.rootId, 'second.txt', '2', 'text/plain');
    const deleteToTrash = vi.spyOn(fs, 'deleteToTrash');
    const { content, window, ContextMenu } = await loadFiles({ fs });
    const appWindow = window.document.createElement('div');
    appWindow.className = 'app-window';
    appWindow.dataset.appId = 'com.nbosp.files';
    appWindow.appendChild(content);
    window.document.body.appendChild(appWindow);

    const grid = content.querySelector('.vault-files');
    grid.focus();
    grid.dispatchEvent(new window.KeyboardEvent('keydown', {
      key: 'a', ctrlKey: true, bubbles: true, cancelable: true,
    }));
    const clicked = fileItems(content).find((item) => item._fileNode.id === first.id);
    clicked.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    ContextMenu.show.mock.calls.at(-1)[2]
      .find((item) => item.label === 'Move to Trash').action();
    await settle();

    expect(deleteToTrash).toHaveBeenCalledWith(first.id);
    expect(deleteToTrash).toHaveBeenCalledWith(second.id);
    expect(fs.files.get(first.id).parentId).toBe(fs.specialFolders.trash);
    expect(fs.files.get(second.id).parentId).toBe(fs.specialFolders.trash);
  });

  it('creates files and folders via the empty-area context menu prompt flow', async () => {
    const fs = makeFS();
    const { content, window, ContextMenu, showPromptValue, Notify } = await loadFiles({ fs });
    const grid = content.querySelector('.vault-files');
    grid.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const menu = ContextMenu.show.mock.calls[0][2];
    const labels = menu.filter((i) => !i.separator).map((i) => i.label);
    expect(labels).toEqual(expect.arrayContaining(['New File', 'New Folder', 'Sort by Name', 'View: Icons', 'View: List', 'Select All']));
    // No clipboard yet → no Paste entry
    expect(labels).not.toContain('Paste');

    // New File with a valid name
    showPromptValue.current = 'hello.txt';
    menu.find((i) => i.label === 'New File').action();
    await settle();
    expect(fileItems(content).some((i) => i.textContent.includes('hello.txt'))).toBe(true);

    // Invalid name → blocked notification, nothing created
    showPromptValue.current = 'bad|name';
    grid.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const menu2 = ContextMenu.show.mock.calls[1][2];
    menu2.find((i) => i.label === 'New File').action();
    await settle();
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Blocked', body: 'That name is not valid.' }));

    showPromptValue.current = null;
    grid.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const menu3 = ContextMenu.show.mock.calls[2][2];
    menu3.find((i) => i.label === 'New Folder').action();
    await settle();
    expect(fileItems(content).some((item) => item.textContent.includes('New Folder'))).toBe(false);
  });

  it('switches to list view from the empty-area menu with size/type/date columns', async () => {
    const fs = makeFS();
    await fs.createFile(fs.rootId, 'notes.md', 'abcdef', 'text/markdown');
    const { content, window, ContextMenu } = await loadFiles({ fs });
    const grid = content.querySelector('.vault-files');
    grid.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    ContextMenu.show.mock.calls[0][2].find((i) => i.label === 'View: List').action();

    expect(grid.style.display).toBe('none');
    const rows = [...content.querySelectorAll('.vault-list-row')];
    expect(rows.length).toBeGreaterThanOrEqual(1);
    const row = rows.find((r) => r.textContent.includes('notes.md'));
    expect(row.textContent).toContain('6 B');     // size
    expect(row.textContent).toContain('MARKDOWN'); // mimeToTypeLabel
    // Header sort buttons exist
    const headers = [...content.querySelectorAll('[aria-label^="Sort by"]')].map((b) => b.getAttribute('aria-label'));
    expect(headers).toEqual(['Sort by Name', 'Sort by Size', 'Sort by Type', 'Sort by Modified']);
  });

  it('renames inline through the context menu, rejecting illegal names', async () => {
    const fs = makeFS();
    await fs.createFile(fs.rootId, 'old-name.txt', 'x', 'text/plain');
    const { content, window, ContextMenu, Notify } = await loadFiles({ fs });

    fileItems(content).find((i) => i.textContent.includes('old-name.txt'))
      .dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    ContextMenu.show.mock.calls[0][2].find((i) => i.label === 'Rename').action();

    const renameInput = content.querySelector('#file-rename-input');
    expect(renameInput).toBeTruthy();
    expect(renameInput.value).toBe('old-name.txt');

    // Illegal characters are refused
    renameInput.value = 'bad|name.txt';
    renameInput.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Invalid name' }));

    // A valid rename commits through FS.rename and re-renders
    fileItems(content).find((i) => i.textContent.includes('old-name.txt'))
      .dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    ContextMenu.show.mock.calls[1][2].find((i) => i.label === 'Rename').action();
    const input2 = content.querySelector('#file-rename-input');
    input2.value = 'renamed.txt';
    input2.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    const names = fileItems(content).map((i) => i.querySelector('.vault-file-name').textContent);
    expect(names).toContain('renamed.txt');
    expect(names).not.toContain('old-name.txt');
    expect([...fs.files.values()].some((n) => n.name === 'renamed.txt')).toBe(true);
  });

  it('drops files into the current folder via onDrop with mime detection', async () => {
    const fs = makeFS();
    const { app, window, Notify, OS, FS, state } = await loadFiles({ fs });
    const bytes = new TextEncoder().encode('PNGDATA');
    const file = { name: 'shot.png', type: '', size: bytes.length, arrayBuffer: async () => bytes.buffer };
    await app.onDrop(file, state);
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'File Added', body: 'shot.png' }));

    const node = [...FS.files.values()].find((n) => n.name === 'shot.png');
    expect(node.type).toBe('file');
    expect(node.mimeType).toBe('image/png'); // from _extMap because file.type was empty
    expect(node.parentId).toBe(FS.rootId); // state._nav.cwd (root)
    expect(FS.listDir(node.parentId)).toContainEqual(node);
  });

  it('detects common office, video, and archive MIME types when dropped files lack them', async () => {
    const { app, FS, state, window } = await loadFiles({ fs: makeFS() });
    window.Scanner = { scan: vi.fn(async () => ({ safe: true })) };
    const bytes = new TextEncoder().encode('file');
    const cases = [
      ['proposal.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      ['clip.MP4', 'video/mp4'],
      ['bundle.tar.gz', 'application/gzip'],
      ['installer.AppImage', 'application/vnd.appimage'],
      ['deploy.sh', 'text/x-shellscript'],
    ];

    for (const [name, mimeType] of cases) {
      await app.onDrop({
        name,
        type: '',
        size: bytes.length,
        arrayBuffer: async () => bytes.buffer,
      }, state);
      expect([...FS.files.values()].find(node => node.name === name).mimeType).toBe(mimeType);
    }
  });

  it('blocks unsafe drops through the Scanner and rejects malformed drop payloads', async () => {
    const fs = makeFS();
    const { app, window, Notify, FS, state } = await loadFiles({ fs });
    window.Scanner = { scan: vi.fn(async () => ({ safe: false, reason: 'EICAR signature' })) };
    const bytes = new TextEncoder().encode('x');
    await app.onDrop({ name: 'evil.txt', type: 'text/plain', size: 1, arrayBuffer: async () => bytes.buffer }, state);
    expect(window.Scanner.scan).toHaveBeenCalledTimes(1);
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({
      title: 'File Blocked', body: 'EICAR signature', type: 'error', appName: 'Security',
    }));
    expect([...FS.files.values()].some((n) => n.name === 'evil.txt')).toBe(false);

    // Not a file object at all
    await app.onDrop(null, state);
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error', body: 'Invalid file dropped.' }));
  });

  it('uses the native FS service for Linux drops into the user tree', async () => {
    const root = '/home/nbosp/users/sam';
    const FS = {
      rootId: root,
      specialFolders: {},
      createFile: vi.fn(async () => ({ id: `${root}/drop.txt` })),
    };
    const { app, state } = await loadFiles({
      fs: FS,
      linuxModules: {
        fs: { promises: {}, constants: {} },
      },
    });
    const bytes = new TextEncoder().encode('native-drop');
    await app.onDrop({
      name: 'drop.txt',
      type: 'text/plain',
      size: bytes.length,
      arrayBuffer: async () => bytes.buffer,
    }, state);

    expect(FS.createFile).toHaveBeenCalledWith(
      root, 'drop.txt', expect.any(Buffer), 'text/plain',
    );
  });

  it('blocks virtual file creation and paste when Files is view-only', async () => {
    const fs = makeFS();
    const source = await fs.createFile(fs.rootId, 'source.txt', 'data');
    const { app, state, OS, showPrompt, Notify } = await loadFiles({
      fs,
      settings: { filesViewOnly: true },
    });
    OS.clipboard = { fileId: source.id, type: 'copy' };

    await state.filesApp.promptCreate('new.txt', true);
    await state.filesApp.pasteFromClipboard();
    const bytes = new TextEncoder().encode('drop');
    await app.onDrop({
      name: 'dropped.txt',
      type: 'text/plain',
      size: bytes.length,
      arrayBuffer: async () => bytes.buffer,
    }, state);

    expect(showPrompt).not.toHaveBeenCalled();
    const rootNames = fs.listDir(fs.rootId).map(node => node.name);
    expect(rootNames.filter(name => name === 'source.txt')).toHaveLength(1);
    expect(rootNames).not.toContain('new.txt');
    expect(rootNames).not.toContain('dropped.txt');
    expect(Notify.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Blocked' }));
  });

  it('opens double-clicked files with the default app and folders navigate', async () => {
    const fs = makeFS();
    const docs = await fs.createFolder(fs.rootId, 'Docs');
    await fs.createFile(fs.rootId, 'song.mp3', 'zz', 'audio/mpeg');
    await fs.createFile(fs.rootId, 'local.HTM', '<h1>Hi</h1>', 'text/plain');
    const { content, window, openFileWithDefaultApp } = await loadFiles({ fs });
    const items = fileItems(content);

    items.find((i) => i.textContent.includes('song.mp3'))
      .dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    expect(openFileWithDefaultApp).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'song.mp3', mimeType: 'audio/mpeg' }),
    );
    items.find(i => i.textContent.includes('local.HTM'))
      .dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    expect(openFileWithDefaultApp).toHaveBeenNthCalledWith(2,
      expect.objectContaining({ name: 'local.HTM', mimeType: 'text/html' }));

    items.find((i) => i.textContent.includes('Docs'))
      .dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    expect(content.querySelector('#file-browser-path-input').value).toBe('/Docs');
  });

  it('uses the background-free NovaReg mark and opens .nvreg files in NovaReg', async () => {
    const fs = makeFS();
    const file = await fs.createFile(fs.rootId, 'settings.NVREG', '[HKNS\\shell]', 'text/plain');
    const { content, window, WM, openFileWithDefaultApp } = await loadFiles({ fs });
    const item = fileItems(content).find((entry) => entry.textContent.includes(file.name));
    const icon = item.querySelector('.vault-file-icon img');
    const [, encodedSvg] = icon.getAttribute('src').match(/^data:image\/svg\+xml;base64,(.+)$/);
    const svg = window.atob(encodedSvg);

    expect(svg).not.toContain('rx="112"');
    expect(svg).not.toContain('<text>N</text>');
    expect(svg).toContain('<path d="M1"/>');

    item.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    expect(WM.createWindow).toHaveBeenCalledWith('com.nbosp.novareg', {
    importFile: { name: file.name, content: file.content },
    });
    expect(openFileWithDefaultApp).not.toHaveBeenCalled();
  });

  it('infers media MIME types before handing files to the existing app-open contract', async () => {
    const fs = makeFS();
    await fs.createFile(fs.rootId, 'photo.avif', 'image-bytes', 'application/octet-stream');
    await fs.createFile(fs.rootId, 'recording.aac', 'audio-bytes', 'application/octet-stream');
    const { content, window, openFileWithDefaultApp } = await loadFiles({ fs });

    for (const name of ['photo.avif', 'recording.aac']) {
      fileItems(content).find((item) => item.textContent.includes(name))
        .dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    }

    expect(openFileWithDefaultApp).toHaveBeenNthCalledWith(1,
      expect.objectContaining({ name: 'photo.avif', mimeType: 'image/avif' }));
    expect(openFileWithDefaultApp).toHaveBeenNthCalledWith(2,
      expect.objectContaining({ name: 'recording.aac', mimeType: 'audio/aac' }));
  });

  it('restores the view bag (HKNU/shell/bags/files) on open and persists changes', async () => {
    const store = new Map();
    const registry = {
      get: (p) => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p))) : undefined),
      set: (p, v) => { store.set(p, JSON.parse(JSON.stringify(v))); return true; },
    };
    store.set('HKNU/shell/bags/files', { viewMode: 'list', sortBy: 'size', sortAsc: false });

    const { state, window } = await loadFiles({ registry });
    const inst = state.filesApp;
    expect(inst.viewMode).toBe('list');
    expect(inst.sortBy).toBe('size');
    expect(inst.sortAsc).toBe(false);

    // Change the view through the context-menu action handler — persisted.
    inst.viewMode = 'icon';
    inst.sortAsc = true;
    inst.persistViewState();
    expect(store.get('HKNU/shell/bags/files')).toEqual({ viewMode: 'icon', sortBy: 'size', sortAsc: true });
    expect(window.localStorage.getItem('nova_files_view')).toBeNull(); // no legacy shadow was ever created
  });

  it('pins folders to quick access and can unpin them from the sidebar context menu', async () => {
    const fs = makeFS();
    const folder = await fs.createFolder(fs.rootId, 'Pinned Folder');
    const store = new Map();
    const registry = {
      get: (p) => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p))) : undefined),
      set: (p, v) => { store.set(p, JSON.parse(JSON.stringify(v))); return true; },
    };
    const { content, window, ContextMenu } = await loadFiles({ fs, registry });
    const folderItem = fileItems(content).find(item => item.textContent.includes('Pinned Folder'));
    folderItem.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    const pin = ContextMenu.show.mock.calls.at(-1)[2]
      .find(item => item.label === 'Pin to Quick access');
    expect(pin).toBeTruthy();
    pin.action();
    expect(store.get('HKNU/shell/bags/files').pinnedFolderIds).toEqual([folder.id]);
    expect(content.querySelector('.system-file-dialog-sidebar [aria-label="Pinned Folder"]')).toBeTruthy();

    content.querySelector('.system-file-dialog-sidebar [aria-label="Pinned Folder"]')
      .dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const unpin = ContextMenu.show.mock.calls.at(-1)[2]
      .find(item => item.label === 'Unpin from Quick access');
    expect(unpin).toBeTruthy();
    unpin.action();
    expect(store.get('HKNU/shell/bags/files').pinnedFolderIds).toEqual([]);
    expect(content.querySelector('.system-file-dialog-sidebar [aria-label="Pinned Folder"]')).toBeNull();
  });

  it('falls back to defaults when the view bag is absent or malformed', async () => {
    const store = new Map();
    const registry = {
      get: (p) => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p))) : undefined),
      set: (p, v) => { store.set(p, JSON.parse(JSON.stringify(v))); return true; },
    };
    store.set('HKNU/shell/bags/files', { viewMode: 'galaxy', sortBy: 42, sortAsc: 'yes' });

    const { state } = await loadFiles({ registry });
    // Invalid bag fields are ignored — defaults hold.
    expect(state.filesApp.viewMode).toBe('icon');
    expect(state.filesApp.sortBy).toBe('name');
    expect(state.filesApp.sortAsc).toBe(true);
  });
});
