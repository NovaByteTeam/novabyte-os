'use strict';

// os.fs-file-operations — virtual-backend file and folder operations: create, write, rename, move, copy, paste
//
// Extracted verbatim from js/core/services/fs.js (shared-JavaScript-to-
// NovaLib refactor, split map item 3). The FS facade stays the single
// public object: state and the virtual-backend tree methods are created by
// os.fs-memory-tree; every other library attaches its methods to that same
// object (FS.x = function), so `this` semantics for FS.x() callers are
// identical to the flat object literal. Cross-library method calls
// (this.assertStorageQuota, this._stampSharedEntry, ...) resolve through
// the facade at call time and are declared in the manifest `uses`.
const FS = (typeof window !== 'undefined' ? window : globalThis).FS;

async function createFile(parentId, name, content, mimeType) {
  if (parentId === this.rootId && name === '.browser-state.json') {
    throw new Error('This NovaByte system file is protected from filesystem changes.');
  }
  const node = {
    id: generateId(), name, type: 'file', parentId,
    content: content || '', blobKey: null,
    size: content ? new Blob([content]).size : 0,
    mimeType: mimeType || 'text/plain',
    created: Date.now(), modified: Date.now(), accessed: Date.now(),
    permissions: { read: true, write: true, execute: false },
    tags: [], sha256: null, icon: null
  };
  this._stampSharedEntry(node, parentId);
  await this.assertStorageQuota(node.size, 0, node.ownerUid === '__shared__');
  this.files.set(node.id, node);
  this._indexFile(node);
  await OS.workers.fs.call('putFiles', [node]);
  this.updateSearchIndex();
  OS.events.emit('fs:created', node);
  if (typeof EventLog !== 'undefined') {
    EventLog.log({ app: 'FS', category: 'filesystem', severity: 'info', message: `Created file ${name}`, data: { id: node.id, parentId, mimeType: node.mimeType } });
  }
  return node;
}

async function createFolder(parentId, name) {
  if (parentId === this.rootId && name === '.browser-state.json') {
    throw new Error('This NovaByte system file is protected from filesystem changes.');
  }
  const node = {
    id: generateId(), name, type: 'folder', parentId,
    content: null, blobKey: null, size: 0,
    mimeType: 'inode/directory',
    created: Date.now(), modified: Date.now(), accessed: Date.now(),
    permissions: { read: true, write: true, execute: true },
    tags: [], sha256: null, icon: null
  };
  this._stampSharedEntry(node, parentId);
  this.files.set(node.id, node);
  this._indexFile(node);
  await OS.workers.fs.call('putFiles', [node]);
  OS.events.emit('fs:created', node);
  if (typeof EventLog !== 'undefined') {
    EventLog.log({ app: 'FS', category: 'filesystem', severity: 'info', message: `Created folder ${name}`, data: { id: node.id, parentId } });
  }
  return node;
}

async function writeFile(id, content, mimeType) {
  const node = this.files.get(id);
  if (!node) return null;
  this._assertNotProtectedSystemFile(node);
  this.assertSharedWriteAllowed(node);
  const size = new Blob([content]).size;
  await this.assertStorageQuota(size, node.size || 0, node.ownerUid === '__shared__');
  node.content = content;
  if (typeof mimeType === 'string' && mimeType) node.mimeType = mimeType;
  node.size = size;
  node.modified = Date.now();
  try { node.sha256 = await OS.workers.crypto.call('sha256', content); } catch (e) { }
  await OS.workers.fs.call('putFiles', [node]);
  this.updateSearchIndex();
  OS.events.emit('fs:updated', node);
  if (typeof EventLog !== 'undefined') {
    EventLog.log({ app: 'FS', category: 'filesystem', severity: 'info', message: `Wrote content to ${node.name}`, data: { id, size: node.size } });
  }
  return node;
}

async function rename(id, newName) {
  const node = this.files.get(id);
  if (!node) return null;
  if (this._isProtectedRoot(id)) {
    const error = new Error('Cannot rename a filesystem root');
    error.code = 'EBUSY';
    throw error;
  }
  this._assertNotProtectedSystemFile(node);
  if (node.parentId === this.rootId && newName === '.browser-state.json') {
    throw new Error('This NovaByte system file is protected from filesystem changes.');
  }
  this.assertSharedWriteAllowed(node);
  const oldName = node.name;
  if (oldName === newName) return node;
  const siblings = this.listDir(node.parentId);
  const collision = siblings.find(f => f.name === newName && f.id !== id);
  if (collision) {
    const err = new Error(`A file or folder named "${newName}" already exists in this location.`);
    err.code = 'EEXIST';
    throw err;
  }
  node.name = newName;
  node.modified = Date.now();
  await OS.workers.fs.call('putFiles', [node]);
  OS.events.emit('fs:updated', node);
  if (typeof EventLog !== 'undefined') {
    EventLog.log({ app: 'FS', category: 'filesystem', severity: 'info', message: `Renamed ${oldName} → ${newName}`, data: { id, oldName, newName } });
  }
  return node;
}

async function move(id, newParentId) {
  const node = this.files.get(id);
  if (!node) return null;
  if (this._isProtectedRoot(id)) {
    const error = new Error('Cannot move a filesystem root');
    error.code = 'EBUSY';
    throw error;
  }
  this._assertNotProtectedSystemFile(node);
  if (newParentId === this.rootId && node.name === '.browser-state.json') {
    throw new Error('This NovaByte system file is protected from filesystem changes.');
  }
  const nodes = this._subtreeNodes(node);
  if (node.type === 'folder' && nodes.some(item => item.id === newParentId)) {
    const error = new Error('Cannot move a folder into itself');
    error.code = 'EINVAL';
    throw error;
  }
  this.assertSharedWriteAllowed(node);
  const ownershipChanged = await this._prepareOwnershipTransfer(nodes, newParentId);
  this._unindexFile(id);
  node.parentId = newParentId;
  node.modified = Date.now();
  this._indexFile(node);
  await OS.workers.fs.call('putFiles', ownershipChanged ? nodes : [node]);
  OS.events.emit('fs:moved', node);
  if (typeof EventLog !== 'undefined') {
    EventLog.log({ app: 'FS', category: 'filesystem', severity: 'info', message: `Moved ${node.name}`, data: { id, newParentId } });
  }
  return node;
}

// Recursively copies a file or folder node (and, for folders, every
// descendant) into destParentId. Shared by any paste implementation
// (Files app, desktop context menu) so copying a folder always produces
// a real folder with its contents, not a flattened file.
//
// name collisions: only the top-level copy needs a name override —
// pass one in via `name` if the caller already deduped it with
// uniqueName(). Recursive calls always target a folder just created
// fresh, so its children can never already have a same-named sibling.
async function copyNodeInto(node, destParentId, name) {
  const finalName = name ?? node.name;
  if (node.type === 'folder') {
    const newFolder = await this.createFolder(destParentId, finalName);
    for (const child of this.listDir(node.id)) {
      await this.copyNodeInto(child, newFolder.id);
    }
    return newFolder;
  }
  return this.createFile(destParentId, finalName, node.content, node.mimeType);
}

// Performs a full cut/copy paste of `clip` ({ type: 'cut'|'copy', fileId })
// into destParentId, deduping names against existing siblings. Shared by
// the Files app and the desktop's empty-area context menu so "Paste"
// behaves identically everywhere instead of each caller reimplementing
// move/copy semantics. Returns the pasted/moved node, or null if there
// was nothing valid to paste.
async function pasteInto(clip, destParentId) {
  if (!clip?.fileId) return null;
  const src = this.files.get(clip.fileId);
  if (!src) return null;

  if (clip.type === 'cut') {
    // Dedupe against the destination's existing children (excluding src
    // itself, in case it's a same-folder move-in-place) and rename BEFORE
    // moving, so the node never transiently shares a name with a sibling
    // and lands exactly once — the same contract the linux-native backend
    // enforces by moving straight to the deduped name.
    const finalName = this.uniqueName(destParentId, src.name, src.id);
    if (finalName !== src.name) await this.rename(src.id, finalName);
    await this.move(src.id, destParentId);
    return src;
  }

  const finalName = this.uniqueName(destParentId, src.name);
  return this.copyNodeInto(src, destParentId, finalName);
}
// --- Facade attachment (implementation moved from js/core/services/fs.js) ---
FS.createFile = createFile;
FS.createFolder = createFolder;
FS.writeFile = writeFile;
FS.rename = rename;
FS.move = move;
FS.copyNodeInto = copyNodeInto;
FS.pasteInto = pasteInto;
// --- Classic-script global surface (the shared FS facade, preserved) ---------
if (typeof window !== 'undefined') {
  // FS was created and installed by os.fs-memory-tree; this library only
  // attaches methods to the same object, exactly like the flat file did.
  window.FS = FS;
}

export { createFile, createFolder, writeFile, rename, move, copyNodeInto, pasteInto };
