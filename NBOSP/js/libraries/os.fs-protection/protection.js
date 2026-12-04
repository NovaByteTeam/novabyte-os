'use strict';

// os.fs-protection — protected roots/files and mutation guards (the .browser-state.json rule and subtree collection)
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

function _isProtectedRoot(id) {
  return id === this.rootId ||
    id === this.specialFolders.trash ||
    id === this.specialFolders.shared ||
    id === this.specialFolders.data;
}

function _isProtectedSystemFile(node) {
  return !!node && node.name === '.browser-state.json' && node.parentId === this.rootId;
}

function _assertNotProtectedSystemFile(node) {
  if (this._isProtectedSystemFile(node)) {
    throw new Error('This NovaByte system file is protected from filesystem changes.');
  }
}

function _subtreeNodes(root) {
  const nodes = [root];
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].type === 'folder') nodes.push(...this.listDir(nodes[i].id));
  }
  return nodes;
}
// --- Facade attachment (implementation moved from js/core/services/fs.js) ---
FS._isProtectedRoot = _isProtectedRoot;
FS._isProtectedSystemFile = _isProtectedSystemFile;
FS._assertNotProtectedSystemFile = _assertNotProtectedSystemFile;
FS._subtreeNodes = _subtreeNodes;
// --- Classic-script global surface (the shared FS facade, preserved) ---------
if (typeof window !== 'undefined') {
  // FS was created and installed by os.fs-memory-tree; this library only
  // attaches methods to the same object, exactly like the flat file did.
  window.FS = FS;
}

export { _isProtectedRoot, _isProtectedSystemFile, _assertNotProtectedSystemFile, _subtreeNodes };
