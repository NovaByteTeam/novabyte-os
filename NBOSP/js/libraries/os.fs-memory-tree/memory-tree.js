'use strict';

// os.fs-memory-tree — in-memory virtual-filesystem tree and
// indexing: state fields, the file/parent index, init, default filesystem
// creation, directory listing, path lookup
//
// Extracted verbatim from js/core/services/fs.js (shared-JavaScript-to-
// NovaLib refactor, split map item 3). The FS facade stays the single
// public object: state and the virtual-backend tree methods are created by
// os.fs-memory-tree; every other library attaches its methods to that same
// object (FS.x = function), so `this` semantics for FS.x() callers are
// identical to the flat object literal. Cross-library method calls
// (this.assertStorageQuota, this._stampSharedEntry, ...) resolve through
// the facade at call time and are declared in the manifest `uses`.
const FS = {
  files: new Map(),             // Kept as a pure native Map for 100% external compatibility
  rootId: null,
  specialFolders: {},
  _childrenByParent: new Map(), // O(1) Fast folder-tree index tracking
  _searchTimeout: null,         // Debounce state holder
  _guestMounted: false,
  _mountedOwnerUid: undefined,
};

// Internal high-performance helper to index items
function _indexFile(f) {
  if (!f || f.parentId === undefined) return;
  let parentMap = this._childrenByParent.get(f.parentId);
  if (!parentMap) {
    parentMap = new Map();
    this._childrenByParent.set(f.parentId, parentMap);
  }
  parentMap.set(f.id, f);
}

// Internal high-performance helper to clear items from index
function _unindexFile(id) {
  const f = this.files.get(id);
  if (!f || f.parentId === undefined) return;
  const parentMap = this._childrenByParent.get(f.parentId);
  if (parentMap) {
    parentMap.delete(id);
    if (parentMap.size === 0) this._childrenByParent.delete(f.parentId);
  }
}

async function init() {
  try {
    const files = await OS.workers.fs.call('getAllFiles');
    this.files.clear();
    this._childrenByParent.clear();
    const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
    const uid = this._mountedOwnerUid !== undefined
      ? this._mountedOwnerUid
      : scope?.enabled?.() ? String(scope.uid?.() || '') : null;
    const hasCurrentRoot = files?.some(file =>
      file?.parentId === null &&
      file.type === 'folder' &&
      (this._guestMounted
        ? typeof file.ownerUid === 'string' && file.ownerUid.startsWith('guest_')
        : uid
          ? file.ownerUid === uid
          : !file.ownerUid)
    );
    if (files?.length && hasCurrentRoot) {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        this.files.set(f.id, f);
        this._indexFile(f);
      }
      this.findSpecialFolders();
      const sharedRoot = files.find(file =>
        file?.ownerUid === '__shared__' &&
        file.name?.toLowerCase() === 'shared' &&
        file.type === 'folder'
      );
      if (sharedRoot) {
        if (sharedRoot.parentId !== this.rootId) {
          this._unindexFile(sharedRoot.id);
          sharedRoot.parentId = this.rootId;
          this._indexFile(sharedRoot);
          await OS.workers.fs.call('putFiles', [sharedRoot]);
        }
        this.specialFolders.shared = sharedRoot.id;
      }
      this._ensureSharedFolder();
    } else {
      const sharedFiles = (files || []).filter(file => file?.ownerUid === '__shared__');
      await this.createDefaultFS();
      if (sharedFiles.length) {
        const defaultShared = this.files.get(this.specialFolders.shared);
        if (defaultShared) {
          this._unindexFile(defaultShared.id);
          this.files.delete(defaultShared.id);
          await OS.workers.fs.call('deleteFile', defaultShared.id);
        }
        for (const file of sharedFiles) {
          this.files.set(file.id, file);
          this._indexFile(file);
        }
        const sharedRoot = sharedFiles.find(file =>
          file.name?.toLowerCase() === 'shared' && file.type === 'folder'
        );
        if (sharedRoot) {
          this._unindexFile(sharedRoot.id);
          sharedRoot.parentId = this.rootId;
          this._indexFile(sharedRoot);
          this.specialFolders.shared = sharedRoot.id;
          await OS.workers.fs.call('putFiles', [sharedRoot]);
        }
      }
    }
    this.updateSearchIndex();
  } catch (e) {
    console.warn('[FS] createDefaultFS failed, retrying once:', e);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'FS', category: 'filesystem', severity: 'error', message: `FS init failed, retrying: ${e?.message || e}` });
    }
    await this.createDefaultFS();
  }
}

/**
 * Self-heal for trees created before /Shared was persisted (createDefaultFS
 * used to build the node and then drop it from allFiles): on a multi-user
 * machine whose mounted tree has no Shared root child, create + persist
 * it now. Single-user machines (scope disabled) keep the exact 3.0.2 tree.
 */
async function _ensureSharedFolder() {
  const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
  if (!scope || !scope.enabled()) return;
  if (this.rootId === null || this.specialFolders.shared) return;
  const now = Date.now();
  const shared = {
    id: generateId(), name: 'Shared', type: 'folder', parentId: this.rootId,
    content: null, blobKey: null, size: 0, mimeType: 'inode/directory',
    created: now, modified: now, accessed: now,
    permissions: { read: true, write: true, execute: true },
    tags: [], sha256: null, icon: null,
    ownerUid: '__shared__', creator: '__system__',
  };
  this.files.set(shared.id, shared);
  this._indexFile(shared);
  this.specialFolders.shared = shared.id;
  await OS.workers.fs.call('putFiles', [shared]);
}

function findSpecialFolders() {
  for (const [id, f] of this.files) {
    if (f.parentId === null && f.type === 'folder') {
      this.rootId = id;
      break;
    }
  }
  if (this.rootId === null) return;

  const rootChildren = this._childrenByParent.get(this.rootId);
  if (rootChildren) {
    for (const f of rootChildren.values()) {
      const name = f.name.toLowerCase();
      switch (name) {
        case 'desktop': this.specialFolders.desktop = f.id; break;
        case 'documents': this.specialFolders.documents = f.id; break;
        case 'downloads': this.specialFolders.downloads = f.id; break;
        case 'music': this.specialFolders.music = f.id; break;
        case 'pictures': this.specialFolders.pictures = f.id; break;
        case 'videos': this.specialFolders.videos = f.id; break;
        case 'trash': this.specialFolders.trash = f.id; break;
        case 'shared': this.specialFolders.shared = f.id; break;
      }
    }
  }
}

async function createDefaultFS() {
  const now = Date.now();
  const mkNode = (name, type, parentId, content, mime) => ({
    id: generateId(), name, type, parentId,
    content: content || null, blobKey: null,
    size: content ? new Blob([content]).size : 0,
    mimeType: mime || (type === 'folder' ? 'inode/directory' : 'text/plain'),
    created: now, modified: now, accessed: now,
    permissions: { read: true, write: true, execute: false },
    tags: [], sha256: null, icon: null
  });

  const root = mkNode('/', 'folder', null);
  this.rootId = root.id;

  const desktop = mkNode('Desktop', 'folder', root.id);
  const documents = mkNode('Documents', 'folder', root.id);
  const downloads = mkNode('Downloads', 'folder', root.id);
  const music = mkNode('Music', 'folder', root.id);
  const pictures = mkNode('Pictures', 'folder', root.id);
  const videos = mkNode('Videos', 'folder', root.id);
  const trash = mkNode('Trash', 'folder', root.id);
  const screenshots = mkNode('Screenshots', 'folder', pictures.id);
  // The cross-account drop box rides the owner-scoped store under the
  // '__shared__' pseudo-owner: visible to every account, ownership-
  // tracked by the FS service layer (see assertSharedWriteAllowed).
  // PERSISTED here too — the node used to be built and then dropped from
  // allFiles, so no account's tree ever contained a /Shared folder and
  // the feature was unreachable on the virtual backend.
  const shared = mkNode('Shared', 'folder', root.id);
  shared.ownerUid = '__shared__';
  shared.creator = '__system__';

  const allFiles = [root, desktop, documents, downloads, music, pictures, videos, trash, screenshots, shared];

  this.files.clear();
  this._childrenByParent.clear();
  for (let i = 0; i < allFiles.length; i++) {
    const f = allFiles[i];
    this.files.set(f.id, f);
    this._indexFile(f);
  }

  this.specialFolders = {
    desktop: desktop.id, documents: documents.id, downloads: downloads.id,
    music: music.id, pictures: pictures.id, videos: videos.id, trash: trash.id,
    shared: shared.id
  };

  await OS.workers.fs.call('putFiles', allFiles);
}

function listDir(folderId) {
  const parentMap = this._childrenByParent.get(folderId);
  if (!parentMap) return [];

  const children = Array.from(parentMap.values());
  return children.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

// Given a desired name for a new/moved child of parentId, returns a name
// that doesn't collide with an existing sibling — appending " (1)",
// " (2)", etc. before the last extension until one is free. Shared by
// any caller that creates, copies, or moves files/folders (the Files
// app and the desktop's empty-area "New File"/"New Folder" menu), so
// none of them silently produce two siblings with the same name.
// Pass excludeId when checking a node that may already be a sibling of
// parentId (e.g. moving it within the same folder), so it isn't
// compared against itself.
function uniqueName(parentId, name, excludeId) {
  const siblings = new Set(
    this.listDir(parentId)
      .filter(f => f.id !== excludeId)
      .map(f => f.name)
  );
  if (!siblings.has(name)) return name;

  const dot = name.lastIndexOf('.');
  // No extension, or a leading dot (e.g. ".gitignore") — treat as no extension.
  const hasExt = dot > 0;
  const base = hasExt ? name.slice(0, dot) : name;
  const ext  = hasExt ? name.slice(dot) : '';

  let i = 1;
  let candidate;
  do {
    candidate = `${base} (${i})${ext}`;
    i++;
  } while (siblings.has(candidate));
  return candidate;
}

function getPath(id) {
  const parts = [];
  let node = this.files.get(id);
  while (node) {
    if (node.parentId === null) break;
    parts.push(node.name);
    node = this.files.get(node.parentId);
  }
  return '/' + parts.reverse().join('/');
}

function getByPath(path) {
  if (path === '/') return this.files.get(this.rootId);
  const parts = path.split('/');
  let current = this.rootId;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;

    const parentMap = this._childrenByParent.get(current);
    if (!parentMap) return null;

    let found = null;
    for (const c of parentMap.values()) {
      if (c.name === part) {
        found = c;
        break;
      }
    }
    if (!found) return null;
    current = found.id;
  }
  return this.files.get(current);
}

function getMimeIcon(mimeType, name) {
  if (!mimeType) return 'file';
  if (mimeType === 'inode/directory') return 'folder';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'music';
  if (mimeType.startsWith('video/')) return 'file';
  if (mimeType === 'application/pdf') return 'file-text';
  return (name && name.endsWith('.md')) ? 'file-text' : 'file-text';
}
// --- Facade attachment (implementation moved from js/core/services/fs.js) ---
FS._indexFile = _indexFile;
FS._unindexFile = _unindexFile;
FS.init = init;
FS._ensureSharedFolder = _ensureSharedFolder;
FS.findSpecialFolders = findSpecialFolders;
FS.createDefaultFS = createDefaultFS;
FS.listDir = listDir;
FS.uniqueName = uniqueName;
FS.getPath = getPath;
FS.getByPath = getByPath;
FS.getMimeIcon = getMimeIcon;
// --- Classic-script global surface (preserved from fs.js) -------------------
if (typeof window !== 'undefined') {
  window.FS = FS;
} else if (typeof globalThis !== 'undefined') {
  globalThis.FS = FS;
}

export { FS, _indexFile, _unindexFile, init, _ensureSharedFolder, findSpecialFolders, createDefaultFS, listDir, uniqueName, getPath, getByPath, getMimeIcon };
