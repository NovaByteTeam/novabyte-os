// tests/apps/terminal.test.js — window app: registration, shell input
// handling, real command execution (echo/pipes/chains/redirect/fs commands),
// history, completion, shortcuts, clipboard bridge and context menu.
//
// jsdom notes: `process` is undefined in the app realm, so the app always
// takes the virtual-FS path. FS is the app's environment, not the code under
// test, so a contract-faithful in-memory FS (same API as
// js/core/services/fs.js) is injected via stubs.extra.
import { describe, expect, it, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { posix as linuxPath } from 'node:path';
import { resetTestStorage } from '../setup.js';
import { loadWindowApp, initApp, settle } from '../helpers/app-harness.js';

// ── In-memory FS with the same contract as js/core/services/fs.js ──────────
function makeFakeFS() {
  const files = new Map();
  const childrenByParent = new Map();
  let idc = 0;
  const genId = () => `fsnode-${++idc}`;

  const fs = {
    files,
    _childrenByParent: childrenByParent,
    rootId: null,
    specialFolders: {},
    _index(f) {
      if (!f || f.parentId === undefined) return;
      let m = childrenByParent.get(f.parentId);
      if (!m) { m = new Map(); childrenByParent.set(f.parentId, m); }
      m.set(f.id, f);
    },
    _unindex(id) {
      const f = files.get(id);
      if (!f) return;
      const m = childrenByParent.get(f.parentId);
      if (m) { m.delete(id); if (!m.size) childrenByParent.delete(f.parentId); }
    },
    listDir(folderId) {
      const m = childrenByParent.get(folderId);
      if (!m) return [];
      return [...m.values()].sort((a, b) =>
        a.type !== b.type ? (a.type === 'folder' ? -1 : 1) : a.name.localeCompare(b.name));
    },
    getPath(id) {
      const parts = [];
      let node = files.get(id);
      while (node) {
        if (node.parentId === null) break;
        parts.push(node.name);
        node = files.get(node.parentId);
      }
      return '/' + parts.reverse().join('/');
    },
    getByPath(path) {
      if (path === '/') return files.get(this.rootId);
      let current = this.rootId;
      for (const part of path.split('/')) {
        if (!part) continue;
        const m = childrenByParent.get(current);
        const found = m && [...m.values()].find((c) => c.name === part);
        if (!found) return null;
        current = found.id;
      }
      return files.get(current);
    },
    async createFolder(parentId, name) {
      const node = { id: genId(), name, type: 'folder', parentId, content: null, size: 0, mimeType: 'inode/directory', modified: Date.now() };
      files.set(node.id, node);
      this._index(node);
      return node;
    },
    async createFile(parentId, name, content, mimeType) {
      const node = { id: genId(), name, type: 'file', parentId, content: content || '', size: (content || '').length, mimeType: mimeType || 'text/plain', modified: Date.now() };
      files.set(node.id, node);
      this._index(node);
      return node;
    },
    async writeFile(id, content) {
      const node = files.get(id);
      if (!node) return null;
      node.content = content;
      node.size = String(content ?? '').length;
      node.modified = Date.now();
      return node;
    },
    async rename(id, newName) {
      const node = files.get(id);
      if (node) node.name = newName;
      return node;
    },
    async move(id, newParentId) {
      const node = files.get(id);
      if (!node) return null;
      this._unindex(id);
      node.parentId = newParentId;
      this._index(node);
      return node;
    },
    async deleteToTrash(id) {
      const node = files.get(id);
      if (!node) return null;
      this._unindex(id);
      node.parentId = this.specialFolders.trash;
      this._index(node);
      return node;
    },
    async permanentDelete(id) {
      const node = files.get(id);
      if (!node) return;
      for (const child of this.listDir(id)) await this.permanentDelete(child.id);
      this._unindex(id);
      files.delete(id);
    },
  };

  // Default tree matching FS.createDefaultFS().
  const mk = (name, parentId) => {
    const node = { id: genId(), name, type: 'folder', parentId, content: null, size: 0, mimeType: 'inode/directory', modified: Date.now() };
    files.set(node.id, node);
    fs._index(node);
    return node;
  };
  const root = mk('/', null);
  fs.rootId = root.id;
  fs.specialFolders = {
    desktop: mk('Desktop', root.id).id,
    documents: mk('Documents', root.id).id,
    downloads: mk('Downloads', root.id).id,
    music: mk('Music', root.id).id,
    pictures: mk('Pictures', root.id).id,
    videos: mk('Videos', root.id).id,
    trash: mk('Trash', root.id).id,
  };
  return fs;
}

function makeOS() {
  return { username: 'tester', version: '3.0.2', windows: null };
}

function makeContextMenu() {
  const calls = [];
  return { calls, show: (...args) => calls.push(args), hide: () => {} };
}

function makeNotify() {
  const calls = [];
  return { calls, show: (n) => calls.push(n) };
}

function terminalStubs(overrides = {}) {
  return {
    ...overrides,
    extra: {
      FS: makeFakeFS(),
      OS: makeOS(),
      Notify: makeNotify(),
      ContextMenu: makeContextMenu(),
      ...(overrides.extra ?? {}),
    },
  };
}

async function boot(stubs) {
  const { app, window } = await loadWindowApp('terminal', { stubs });
  const content = initApp(app, { window });
  return {
    app,
    window,
    content,
    input: content.querySelector('#shell-command-input'),
    output: content.querySelector('.shell-output'),
    prompt: content.querySelector('.shell-prompt'),
  };
}

async function run(t, line) {
  t.input.value = line;
  t.input.dispatchEvent(new t.window.KeyboardEvent('keydown', {
    key: 'Enter', bubbles: true, cancelable: true,
  }));
  await settle();
}

function lines(t) {
  return [...t.output.children].map((d) => d.textContent);
}

describe('Terminal app (js/apps/terminal)', () => {
  beforeEach(() => resetTestStorage());

  it('registers the app descriptor with the host', async () => {
    const { app } = await loadWindowApp('terminal', { stubs: terminalStubs() });
    expect(app).toBeTruthy();
    expect(app.id).toBe('com.nbosp.terminal');
    expect(app.name).toBe('Terminal');
    expect(app.version).toBe('3.0.2');
    expect(app.defaultSize).toEqual([700, 460]);
    expect(app.minSize).toEqual([420, 260]);
    expect(typeof app.init).toBe('function');
  });

  async function bootPty({ isolated = false, runScriptPath } = {}) {
    const spawns = [];
    const writes = [];
    const modules = {
      fs: {
        existsSync: () => true,
        readFileSync: () => '',
        readdirSync: () => ['sam', 'ada'].map(name => ({ name, isDirectory: () => true })),
      },
      os: { homedir: () => '/home/nbosp', userInfo: () => ({ username: 'nbosp' }) },
      path: linuxPath,
      'node-pty': {
        spawn: (...args) => {
          spawns.push(args);
          return { write: d => writes.push(d), onData() {}, onExit() {}, resize() {}, kill() {} };
        },
      },
      '@xterm/xterm': {
        Terminal: class {
          loadAddon() {} open() {} writeln() {} write() {} onData() {} attachCustomKeyEventHandler() {} focus() {} dispose() {}
        },
      },
      '@xterm/addon-fit': { FitAddon: class { fit() {} } },
    };
    const require = name => modules[name];
    const { app, window } = await loadWindowApp('terminal', {
      stubs: terminalStubs({
        extra: {
          process: { env: {} },
          require,
          ResizeObserver: class { observe() {} disconnect() {} },
          FS: { rootId: '/home/nbosp/users/sam', specialFolders: {} },
          NovaUserScope: { enabled: () => isolated },
        },
      }),
    });
    // The harness binds stub functions, which drops their properties.
    window.require.resolve = name => name;
    const state = { cleanups: [] };
    initApp(app, { window, state, options: { runScriptPath } });
    state.cleanups.forEach(cleanup => cleanup());
    return { spawns, writes };
  }

  it('masks other account homes for an isolated account and keeps the controlling terminal', async () => {
    const { spawns } = await bootPty({ isolated: true });
    const [command, args] = spawns[0];
    const masked = home => args.some((arg, i) => arg === '--tmpfs' && args[i + 1] === home);
    expect(command).toBe('bwrap');
    expect(masked('/home/nbosp/users/ada')).toBe(true);
    expect(masked('/home/nbosp/users/sam')).toBe(false);
    expect(args).not.toContain('--new-session');
    expect(args.slice(0, 3)).toEqual(['--ro-bind', '/', '/']);
    const homeBind = args.indexOf('/home/nbosp/users/sam');
    expect(args[homeBind - 1]).toBe('--bind');
    expect(homeBind).toBeLessThan(args.indexOf('/home/nbosp/users/ada'));
  });

  it('runs the shell directly when accounts are not isolated', async () => {
    const { spawns } = await bootPty();
    expect(spawns[0][0]).toBe('/bin/bash');
  });

  it('quotes a supplied script path', async () => {
    const { writes } = await bootPty({ runScriptPath: "/home/nbosp/user's.sh" });
    expect(writes[0]).toBe("/bin/bash -- '/home/nbosp/user'\\''s.sh'\r");
  });
});
