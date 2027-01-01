// Files on a faked Linux host: grid, list, selection, rename, quick look and drag select.
// Files talks to Node's fs and path through require(); a small in-memory
// stand-in lets the harness render it. The
// body is self-contained because setup() travels to the page as source.
async function setup(window) {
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

const inDocuments = async page => {
  await page.locator('.vault-side-item', { hasText: 'Documents' }).click();
  await page.waitForTimeout(300);
};

// The view bag is the only way to open in list view.
const listSetup = new Function(`
  return async function (window) {
    await (${setup})(window);
    const host = window.__novaHarnessSetup;
    window.__novaHarnessSetup = async (window, harness) => {
      await host(window, harness);
      window.NovaRegistry = { get: () => ({ viewMode: 'list' }), set: () => true };
    };
  };
`)();

export default {
  scenarios: {
    default: { setup },
    list: { setup: listSetup },
    selected: {
      setup,
      async run(page) {
        await inDocuments(page);
        await page.locator('.vault-file', { hasText: 'report' }).click();
        await page.locator('.vault-file', { hasText: 'budget' }).click({ modifiers: ['Control'] });
      },
    },
    rename: {
      setup,
      async run(page) {
        await inDocuments(page);
        await page.locator('.vault-file', { hasText: 'draft' }).click();
        await page.keyboard.press('F2');
        await page.waitForTimeout(200);
      },
    },
    'quick-look': {
      setup,
      async run(page) {
        await page.locator('.vault-file', { hasText: 'notes' }).click();
        await page.keyboard.press('Space');
        await page.waitForTimeout(300);
      },
    },
    'drag-select': {
      setup,
      async run(page) {
        await page.mouse.move(700, 450);
        await page.mouse.down();
        await page.mouse.move(220, 100, { steps: 10 });
        await page.mouse.up();
      },
    },
  },
};
