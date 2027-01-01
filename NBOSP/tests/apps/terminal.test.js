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

  it('keeps the Linux shell while masking other account homes in its mount namespace', async () => {
    const calls = [];
    const stdinWrites = [];
    const child = new EventEmitter();
    child.pid = 123;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = { on() {}, write: text => stdinWrites.push(text) };
    const { app, window } = await loadWindowApp('terminal', {
      stubs: terminalStubs({
        extra: {
          process: { platform: 'linux', env: {}, kill() {} },
          FS: {
            rootId: '/home/nbosp/users/sam',
            specialFolders: { shared: '/home/nbosp/.local/share/novabyte/shared' },
          },
          NovaUserScope: { enabled: () => true },
          require: name => {
            if (name === 'child_process') return { spawn: (...args) => { calls.push(args); return child; } };
            if (name === 'fs') return {
              readdirSync: () => [
                { name: 'sam', isDirectory: () => true },
                { name: 'ada', isDirectory: () => true },
              ],
            };
            if (name === 'os') return {
              homedir: () => '/home/nbosp',
              userInfo: () => ({ username: 'nbosp' }),
            };
            if (name === 'path') return linuxPath;
            throw new Error(`Unexpected module: ${name}`);
          },
        },
      }),
    });
    const state = { cleanups: [] };
    const content = initApp(app, { window, state });

    expect(content.querySelector('[role="log"]')).not.toBeNull();
    expect(content.querySelector('.shell-input')).not.toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('bwrap');
    expect(calls[0][1]).toContain('/home/nbosp/users/ada');
    expect(calls[0][1]).toContain('/home/nbosp/users/sam');
    expect(calls[0][1]).not.toContain('/tmp/.novabyte-terminal/home');
    expect(calls[0][1].some((arg, index) =>
      arg === '--tmpfs' && calls[0][1][index + 1] === '/home/nbosp/users/ada')).toBe(true);
    expect(calls[0][1].some((arg, index) =>
      arg === '--tmpfs' && calls[0][1][index + 1] === '/home/nbosp/users/sam')).toBe(false);
    expect(calls[0][1]).toContain('/home/nbosp/.local/share/novabyte/shared');
    expect(calls[0][1]).not.toContain('--unshare-user');
    expect(calls[0][1]).not.toContain('--unshare-pid');
    expect(calls[0][1].slice(-2)).toEqual(['--', '/bin/sh']);
    expect(stdinWrites[0]).toContain('Common commands: ls cd pwd mkdir rm cp mv cat grep find echo printf');
    state.cleanups.forEach(cleanup => cleanup());
  });

  async function bootLinuxShell({ isolated, runScriptPath }) {
    const stdinWrites = [];
    const child = new EventEmitter();
    child.pid = 123;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = { on() {}, write: text => stdinWrites.push(text) };
    const { app, window } = await loadWindowApp('terminal', {
      stubs: terminalStubs({
        extra: {
          process: { platform: 'linux', env: {}, kill() {} },
          FS: { rootId: '/home/nbosp', specialFolders: {} },
          NovaUserScope: { enabled: () => isolated },
          require: name => {
            if (name === 'child_process') return { spawn: () => child };
            if (name === 'fs') return { readdirSync: () => [] };
            if (name === 'os') return {
              homedir: () => '/home/nbosp',
              userInfo: () => ({ username: 'nbosp' }),
            };
            if (name === 'path') return linuxPath;
            throw new Error(`Unexpected module: ${name}`);
          },
        },
      }),
    });
    const state = { cleanups: [] };
    const content = initApp(app, { window, state, options: { runScriptPath } });
    const input = content.querySelector('.shell-input');
    const log = content.querySelector('[role="log"]');
    const press = (key, extra = {}) => input.dispatchEvent(new window.KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true, ...extra,
    }));
    const run = command => { input.value = command; press('Enter'); };
    const settle = () => new Promise(resolve => setTimeout(resolve, 50));
    return { child, stdinWrites, input, log, press, run, settle, state };
  }

  it('runs a supplied script path safely in the Linux terminal', async () => {
    const t = await bootLinuxShell({
      isolated: false,
      runScriptPath: "/home/nbosp/scripts/user's script.sh",
    });

    expect(t.stdinWrites[1]).toBe(
      "/bin/bash -- '/home/nbosp/scripts/user'\\''s script.sh'\n",
    );
    expect(t.log.classList.contains('shell-output')).toBe(true);
    expect(t.log.style.userSelect).toBe('text');
    t.state.cleanups.forEach(cleanup => cleanup());
  });

  it('clears the Linux terminal with typed clear or cls instead of sending it to the shell', async () => {
    const t = await bootLinuxShell({ isolated: false });
    t.run('echo hello');
    await t.settle();
    expect(t.log.textContent).toContain('echo hello');

    t.run('clear');
    await t.settle();
    expect(t.log.textContent).toBe('');
    expect(t.input.value).toBe('');

    t.run('echo again');
    t.run('  cls  ');
    await t.settle();
    expect(t.log.textContent).toBe('');

    const sentToShell = t.stdinWrites.slice(1).join('');
    expect(sentToShell).toContain('echo hello');
    expect(sentToShell).not.toMatch(/^(clear|cls)$/m);
    t.state.cleanups.forEach(cleanup => cleanup());
  });

  it('keeps Ctrl+L clearing the Linux terminal', async () => {
    const t = await bootLinuxShell({ isolated: false });
    t.run('echo hello');
    await t.settle();
    t.press('l', { ctrlKey: true });
    await t.settle();
    expect(t.log.textContent).toBe('');
    t.state.cleanups.forEach(cleanup => cleanup());
  });

  it('does not shadow sudo in isolated or open terminals', async () => {
    const isolated = await bootLinuxShell({ isolated: true });
    const open = await bootLinuxShell({ isolated: false });
    expect(isolated.stdinWrites[0]).not.toContain('sudo() {');
    expect(open.stdinWrites[0]).not.toContain('sudo() {');
    isolated.state.cleanups.forEach(cleanup => cleanup());
    open.state.cleanups.forEach(cleanup => cleanup());
  });
});
