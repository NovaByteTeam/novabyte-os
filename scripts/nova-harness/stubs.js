// Host stand-ins for the harness page. A scenario's setup() may install a
// more specific object on window first; installHostLinks() only fills the
// names an app's manifest declares in hostLink that are still missing.

export function createMemoryFs(seed = {}) {
  // seed: { rootId, specialFolders, nodes: { [id]: { parentId, name, type, content, mimeType, modified } } }
  const files = new Map();
  const fs = {
    files,
    rootId: seed.rootId ?? 'root',
    specialFolders: { ...(seed.specialFolders ?? {}) },
    backend: 'memory',
    trashId: seed.trashId ?? 'trash',
    calls: [],

    getNode(id) { return files.get(id) ?? null; },
    async init() {},
    async ensureDefaultFolders() {},

    listDir(folderId) {
      const folder = files.get(folderId);
      if (!folder) return [];
      return [...files.values()].filter(node => node.parentId === folderId && !node.deleted);
    },
    getPath(id) {
      const parts = [];
      let node = files.get(id);
      while (node) {
        if (node.parentId === null || node.parentId === undefined) break;
        parts.unshift(node.name);
        node = files.get(node.parentId);
      }
      return '/' + parts.join('/');
    },
    getByPath(path) {
      const segments = String(path).split('/').filter(Boolean);
      let nodeId = fs.rootId;
      for (const segment of segments) {
        const next = [...files.values()].find(node => node.parentId === nodeId && node.name === segment);
        if (!next) return null;
        nodeId = next.id;
      }
      return files.get(nodeId) ?? null;
    },
    uniqueName(parentId, name, excludeId) {
      const base = name.replace(/(\.[^.]+)$/, '');
      const extension = name.match(/(\.[^.]+)$/)?.[1] ?? '';
      const taken = new Set(fs.listDir(parentId).filter(node => node.id !== excludeId).map(node => node.name));
      if (!taken.has(name)) return name;
      for (let index = 2; ; index += 1) {
        const candidate = `${base} (${index})${extension}`;
        if (!taken.has(candidate)) return candidate;
      }
    },
    async createFile(parentId, name, content = '', mimeType = 'text/plain') {
      const node = {
        id: `node-${files.size + 1}-${Math.random().toString(36).slice(2, 7)}`,
        parentId, name: fs.uniqueName(parentId, name), type: 'file',
        content: content instanceof Uint8Array ? content : new TextEncoder().encode(String(content ?? '')),
        mimeType, modified: Date.now(), created: Date.now(),
      };
      files.set(node.id, node);
      fs.calls.push(['createFile', parentId, node.name]);
      return node;
    },
    async createFolder(parentId, name) {
      const node = {
        id: `node-${files.size + 1}-${Math.random().toString(36).slice(2, 7)}`,
        parentId, name: fs.uniqueName(parentId, name), type: 'folder',
        modified: Date.now(), created: Date.now(),
      };
      files.set(node.id, node);
      fs.calls.push(['createFolder', parentId, node.name]);
      return node;
    },
    async writeFile(id, content, mimeType) {
      const node = files.get(id);
      if (!node) throw new Error('No such file');
      node.content = content instanceof Uint8Array ? content : new TextEncoder().encode(String(content ?? ''));
      if (mimeType) node.mimeType = mimeType;
      node.modified = Date.now();
      fs.calls.push(['writeFile', id]);
      return node;
    },
    async readFile(id) {
      const node = files.get(id);
      return node?.content ?? null;
    },
    async readText(id) {
      const node = files.get(id);
      return node ? new TextDecoder().decode(node.content ?? new Uint8Array()) : null;
    },
    async rename(id, newName) {
      const node = files.get(id);
      if (!node) throw new Error('No such node');
      node.name = fs.uniqueName(node.parentId, newName, id);
      node.modified = Date.now();
      fs.calls.push(['rename', id, node.name]);
      return node;
    },
    async move(id, newParentId, nameOverride) {
      const node = files.get(id);
      if (!node) throw new Error('No such node');
      node.parentId = newParentId;
      if (nameOverride) node.name = fs.uniqueName(newParentId, nameOverride, id);
      fs.calls.push(['move', id, newParentId]);
      return node;
    },
    async deleteToTrash(id) {
      const node = files.get(id);
      if (!node) return false;
      node.parentId = fs.trashId;
      node.deletedAt = Date.now();
      fs.calls.push(['deleteToTrash', id]);
      return true;
    },
    async permanentDelete(id) {
      const gone = (nodeId) => {
        for (const child of fs.listDir(nodeId)) gone(child.id);
        files.delete(nodeId);
      };
      gone(id);
      fs.calls.push(['permanentDelete', id]);
      return true;
    },
    async emptyTrash() {
      for (const node of fs.listDir(fs.trashId)) await fs.permanentDelete(node.id);
    },
    async pasteInto(clip, destParentId) {
      fs.calls.push(['pasteInto', destParentId]);
      return null;
    },
    async importNodes() { fs.calls.push(['importNodes']); return []; },
    async exportNodes() { fs.calls.push(['exportNodes']); return null; },
    async assertStorageQuota() { return true; },
    getMimeIcon() { return 'file'; },
    _indexFile(node) { files.set(node.id, node); },
  };

  for (const [id, node] of Object.entries(seed.nodes ?? {})) {
    files.set(id, {
      id, parentId: fs.rootId, name: id, type: 'folder', modified: Date.now(), created: Date.now(),
      ...node,
      content: node.content == null ? new Uint8Array()
        : node.content instanceof Uint8Array ? node.content : new TextEncoder().encode(String(node.content)),
    });
  }
  if (!files.has(fs.rootId)) {
    files.set(fs.rootId, { id: fs.rootId, parentId: null, name: '', type: 'folder', modified: Date.now() });
  }
  return fs;
}

function memoryNotify(window) {
  const shown = [];
  const notify = {
    shown,
    show(options) { shown.push(options); return `notif-${shown.length}`; },
    showToast(options) { shown.push({ ...options, toast: true }); return `notif-${shown.length}`; },
    pinBackgroundApp() {}, unpin() {}, runAction() {}, cancelById() {}, cancelByTag() {},
    findByTag() { return []; }, listChannels() { return []; }, getChannel() { return null; },
    setChannelOverride() {}, ensureChannel() {}, markAllRead() {},
  };
  return notify;
}

const DEFAULTS = {
  WM: window => ({
    opened: [],
    createWindow(appId, options) { this.opened.push([appId, options]); return 'win-stub'; },
    closeWindow() {}, focusWindow() {}, minimizeWindow() {}, toggleMaximize() {}, restoreWindow() {},
    getWorkArea() { return { x: 0, y: 0, width: 1280, height: 800 }; },
    windowBag() { return null; }, writeWindowBag() {},
  }),
  Notify: memoryNotify,
  SystemDialogs: () => ({
    open: async () => null, save: async () => null, saveContent: async () => null, getMountedVolumes: () => [],
  }),
  AppDirs: () => ({
    getAppDataPath: (appId, kind) => `/data/${appId}/${kind ?? 'files'}`,
    ensureAppDataFolder: async () => {}, bootstrap: async () => {}, syncKey() {},
  }),
  EventLog: () => ({ log() {}, query: async () => [], getAll: () => [], clear() {} }),
  Scanner: () => ({ scan: async () => ({ safe: true }), scanBase64: async () => ({ safe: true }) }),
};

// These names are globals on the real shell page, so every app sees them
// whether or not its manifest lists them in hostLink.
export function installHostLinks(window) {
  for (const [name, factory] of Object.entries(DEFAULTS)) {
    if (window[name] === undefined) window[name] = factory(window);
  }
}
