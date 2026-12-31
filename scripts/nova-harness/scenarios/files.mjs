// Files: a populated home (special folders, documents with tags, a full
// Trash and an empty folder), seen in the icon view, the list view, with a
// multi-selection, inside the Trash and inside the empty folder.
const NODES = {
  desktop: { name: 'Desktop', type: 'folder' },
  documents: { name: 'Documents', type: 'folder' },
  downloads: { name: 'Downloads', type: 'folder' },
  pictures: { name: 'Pictures', type: 'folder' },
  music: { name: 'Music', type: 'folder' },
  videos: { name: 'Videos', type: 'folder' },
  empty: { name: 'Empty Folder', type: 'folder' },
  trash: { name: 'Trash', type: 'folder' },
  'doc-report': { parentId: 'documents', name: 'Quarterly Report.pdf', type: 'file', mimeType: 'application/pdf', size: 182_000, tags: ['red'] },
  'doc-notes': { parentId: 'documents', name: 'Meeting notes.md', type: 'file', mimeType: 'text/markdown', size: 4200, tags: ['blue'] },
  'doc-budget': { parentId: 'documents', name: 'Budget 2027.xlsx', type: 'file', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 96_000, tags: ['green'] },
  'doc-photo': { parentId: 'documents', name: 'team-offsite.png', type: 'file', mimeType: 'image/png', size: 2_400_000, tags: ['yellow'] },
  'doc-readme': { parentId: 'documents', name: 'README', type: 'file', mimeType: 'text/plain', size: 318 },
  'pic-harbour': { parentId: 'pictures', name: 'harbour.jpg', type: 'file', mimeType: 'image/jpeg', size: 1_900_000 },
  'dl-iso': { parentId: 'downloads', name: 'NovaByte-3.0.2-linux-x64.iso', type: 'file', mimeType: 'application/x-iso9660-image', size: 842_132_100 },
  'music-track': { parentId: 'music', name: 'sample-track.mp3', type: 'file', mimeType: 'audio/mpeg', size: 5_300_000 },
  'trash-old': { parentId: 'trash', name: 'old-resume.docx', type: 'file', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 54_000 },
  'trash-log': { parentId: 'trash', name: 'debug.log', type: 'file', mimeType: 'text/plain', size: 12_000 },
};

const MIME_ICONS = {
  'inode/directory': 'folder',
  'application/pdf': 'file-text',
  'text/markdown': 'file-text',
};

// setup() travels to the page as source, so the seed is inlined into the
// function rather than read from this module's scope.
function seed(viewMode) {
  return new Function(`
    return async function setup(window) {
      window.__novaHarnessSetup = async (window, harness) => {
        const { createMemoryFs } = await import('/harness/stubs.js');
        window.FS = createMemoryFs({
          specialFolders: { desktop: 'desktop', documents: 'documents', downloads: 'downloads', pictures: 'pictures', music: 'music', videos: 'videos', trash: 'trash', shared: 'shared' },
          trashId: 'trash',
          nodes: ${JSON.stringify(NODES)},
        });
        const mimeIcons = ${JSON.stringify(MIME_ICONS)};
        window.FS.getMimeIcon = (mimeType, name) => {
          if (!mimeType) return 'file';
          if (mimeType.startsWith('image/')) return 'image';
          if (mimeType.startsWith('audio/')) return 'music';
          if (mimeType.startsWith('video/')) return 'play';
          return mimeIcons[mimeType] || (name && name.endsWith('.md') ? 'file-text' : 'file');
        };
        const bag = ${JSON.stringify(viewMode ? { viewMode, sortBy: 'name', sortAsc: true } : {})};
        window.NovaRegistry = {
          get: path => (path === 'HKNU/shell/bags/files' ? bag : null),
          set: (path, value) => { if (path === 'HKNU/shell/bags/files') Object.assign(bag, value); return true; },
        };
      };
    };
  `)();
}

// The Linux disk backend talks to Node's fs and path through require(); a
// small in-memory stand-in lets the harness render that variant too. The
// body is self-contained because setup() travels to the page as source.
async function linuxSetup(window) {
  window.__novaHarnessSetup = async (window) => {
    const path = {
      sep: '/',
      isAbsolute: p => p.startsWith('/'),
      join: (...parts) => parts.join('/').replace(/\/+/g, '/'),
      basename: p => p.slice(p.lastIndexOf('/') + 1),
      dirname: p => p.slice(0, p.lastIndexOf('/')) || '/',
      resolve: (...parts) => {
        const out = [];
        // A later absolute part starts the path over, as Node's does.
        const start = parts.findLastIndex(part => part.startsWith('/'));
        for (const segment of parts.slice(Math.max(start, 0)).join('/').split('/')) {
          if (!segment || segment === '.') continue;
          if (segment === '..') out.pop(); else out.push(segment);
        }
        return '/' + out.join('/');
      },
      relative: (from, to) => {
        const split = p => path.resolve(p).split('/').filter(Boolean);
        const a = split(from);
        const b = split(to);
        let i = 0;
        while (i < a.length && a[i] === b[i]) i += 1;
        return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/') || '';
      },
    };
    const DISK = {
      '/home/user': {
        Desktop: 'dir', Documents: 'dir', Downloads: 'dir', Pictures: 'dir', Music: 'dir',
        'notes.md': { size: 4200 }, 'app.AppImage': { size: 88000000, mode: 0o100755 },
        'tool.novaapp': { size: 1200000 }, 'photo.jpg': { size: 2400000 }, 'archive.zip': { size: 18000 },
      },
      '/home/user/Documents': { 'report.pdf': { size: 182000 }, 'budget.xlsx': { size: 96000 }, 'draft.txt': { size: 1200 } },
    };
    const entry = (dir, name) => DISK[dir]?.[name];
    const statOf = (dir, name) => {
      const item = entry(dir, name);
      if (!item) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return item === 'dir'
        ? { isDirectory: () => true, isFile: () => false, size: 0, mode: 0o40755, mtime: new Date() }
        : { isDirectory: () => false, isFile: () => true, size: item.size, mode: item.mode ?? 0o100644, mtime: new Date(Date.now() - 3600_000) };
    };
    const promises = {
      async stat(file) { return statOf(path.dirname(file), path.basename(file)); },
      async lstat(file) { return statOf(path.dirname(file), path.basename(file)); },
      async readdir(dir) {
        return Object.keys(DISK[dir] ?? {}).map(name => {
          const stat = statOf(dir, name);
          return { name, isDirectory: stat.isDirectory, isFile: stat.isFile, isSymbolicLink: () => false };
        });
      },
    };
    const fsSync = { constants: { X_OK: 1 }, promises, statSync: p => statOf(path.dirname(p), path.basename(p)), existsSync: p => Boolean(DISK[p]) };
    window.process = { platform: 'linux', env: {} };
    window.require = id => {
      if (id === 'fs') return fsSync;
      if (id === 'path') return path;
      if (id === 'os') return { homedir: () => '/home/user' };
      if (id === 'child_process') return {};
      throw new Error('The harness does not provide ' + id);
    };
    window.FS = { rootId: '/home/user', specialFolders: { shared: '/home/user/Shared' }, files: new Map() };
  };
}

export default {
  scenarios: {
    default: { setup: seed() },
    linux: { setup: linuxSetup },
    'linux-documents': {
      setup: linuxSetup,
      async run(page) {
        await page.locator('.vault-side-item', { hasText: 'Documents' }).click();
        await page.waitForTimeout(300);
        await page.locator('.vault-row', { hasText: 'report' }).click();
        await page.locator('.vault-row', { hasText: 'budget' }).click({ modifiers: ['Control'] });
        await page.mouse.move(40, 560);
        await page.waitForTimeout(200);
      },
    },
    selected: {
      setup: seed(),
      async run(page) {
        await page.locator('.vault-file', { hasText: 'Documents' }).click();
        await page.locator('.vault-file', { hasText: 'Downloads' }).click({ modifiers: ['Control'] });
        await page.locator('.vault-file', { hasText: 'Music' }).click({ modifiers: ['Control'] });
        await page.waitForTimeout(200);
      },
    },
    list: { setup: seed('list') },
    'list-documents': {
      setup: seed('list'),
      async run(page) {
        await page.locator('.vault-side-item', { hasText: 'Documents' }).click();
        await page.waitForTimeout(300);
      },
    },
    documents: {
      setup: seed(),
      async run(page) {
        await page.locator('.vault-side-item', { hasText: 'Documents' }).click();
        await page.waitForTimeout(300);
      },
    },
    rename: {
      setup: seed(),
      async run(page) {
        await page.locator('.vault-side-item', { hasText: 'Documents' }).click();
        await page.waitForTimeout(200);
        await page.locator('.vault-file', { hasText: 'README' }).click();
        await page.keyboard.press('F2');
        await page.waitForTimeout(200);
      },
    },
    'list-selected': {
      setup: seed('list'),
      async run(page) {
        await page.locator('.vault-side-item', { hasText: 'Documents' }).click();
        await page.waitForTimeout(200);
        await page.locator('.vault-list-row', { hasText: 'README' }).click();
        await page.locator('.vault-list-row', { hasText: 'Budget' }).click({ modifiers: ['Control'] });
        await page.mouse.move(40, 560);
        await page.waitForTimeout(200);
      },
    },
    trash: {
      setup: seed(),
      async run(page) {
        await page.locator('#file-browser-path-input input').fill('/Trash');
        await page.locator('#file-browser-path-input input').press('Enter');
        await page.waitForTimeout(300);
      },
    },
    empty: {
      setup: seed(),
      async run(page) {
        await page.locator('.vault-side-item', { hasText: 'Documents' }).click();
        await page.waitForTimeout(200);
        await page.locator('.vault-side-item', { hasText: 'Home' }).click();
        await page.locator('.vault-file', { hasText: 'Empty Folder' }).dblclick();
        await page.waitForTimeout(300);
      },
    },
  },
};

export { NODES };
