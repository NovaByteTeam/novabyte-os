'use strict';

// os.fs-trash — virtual-backend trash lifecycle: trash moves, permanent deletion, empty trash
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

async function deleteToTrash(id) {
  const node = this.files.get(id);
  if (!node) return;
  if (this._isProtectedRoot(id)) {
    const error = new Error('Cannot move a filesystem root to Trash');
    error.code = 'EBUSY';
    throw error;
  }
  this._assertNotProtectedSystemFile(node);
  this.assertSharedWriteAllowed(node);
  const nodes = this._subtreeNodes(node);
  const ownershipChanged = await this._prepareOwnershipTransfer(nodes, this.specialFolders.trash);
  this._unindexFile(id);
  node._originalParent = node.parentId;
  node.parentId = this.specialFolders.trash;
  node.modified = Date.now();
  this._indexFile(node);
  await OS.workers.fs.call('putFiles', ownershipChanged ? nodes : [node]);
  OS.events.emit('fs:deleted', node);
  if (typeof EventLog !== 'undefined') {
    EventLog.log({ app: 'FS', category: 'filesystem', severity: 'warn', message: `Moved ${node.name} to Trash`, data: { id } });
  }
}

async function permanentDelete(id) {
  const node = this.files.get(id);
  if (!node) return;
  if (this._isProtectedRoot(id)) {
    const error = new Error('Cannot permanently delete a filesystem root');
    error.code = 'EBUSY';
    throw error;
  }
  this._assertNotProtectedSystemFile(node);
  this.assertSharedWriteAllowed(node);
  if (node.type === 'folder') {
    const parentMap = this._childrenByParent.get(id);
    if (parentMap) {
      const childIds = Array.from(parentMap.keys());
      for (let i = 0; i < childIds.length; i++) {
        await this.permanentDelete(childIds[i]);
      }
    }
  }
  this._unindexFile(id);
  this.files.delete(id);
  await OS.workers.fs.call('deleteFile', id);
  OS.events.emit('fs:deleted', { id });
  if (typeof EventLog !== 'undefined') {
    EventLog.log({ app: 'FS', category: 'filesystem', severity: 'warn', message: `Permanently deleted ${node.name}`, data: { id, type: node.type } });
  }
}

async function emptyTrash() {
  const parentMap = this._childrenByParent.get(this.specialFolders.trash);
  if (!parentMap) return;
  const childIds = Array.from(parentMap.keys());
  for (let i = 0; i < childIds.length; i++) {
    await this.permanentDelete(childIds[i]);
  }
}
// --- Facade attachment (implementation moved from js/core/services/fs.js) ---
FS.deleteToTrash = deleteToTrash;
FS.permanentDelete = permanentDelete;
FS.emptyTrash = emptyTrash;
// --- Classic-script global surface (the shared FS facade, preserved) ---------
if (typeof window !== 'undefined') {
  // FS was created and installed by os.fs-memory-tree; this library only
  // attaches methods to the same object, exactly like the flat file did.
  window.FS = FS;
}

export { deleteToTrash, permanentDelete, emptyTrash };
