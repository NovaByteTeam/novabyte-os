'use strict';

// os.fs-user-ownership — user roots, owner stamping, the shared drop-box access rule, and ownership transfer across /Shared
//
// Extracted verbatim from js/core/services/fs.js. The FS facade stays the single
// public object: state and the virtual-backend tree methods are created by
// os.fs-memory-tree; every other library attaches its methods to that same
// object (FS.x = function), so `this` semantics for FS.x() callers are
// identical to the flat object literal. Cross-library method calls
// (this.assertStorageQuota, this._stampSharedEntry, ...) resolve through
// the facade at call time and are declared in the manifest `uses`.
const FS = (typeof window !== 'undefined' ? window : globalThis).FS;

/**
 * Multi-user: re-root the service onto one account's tree.
 * SessionManager-only surface — the FS service never discovers the
 * active account on its own. Single-user machines (multi-user mode
 * off) keep the byte-identical 3.0.2 behaviour: this is a no-op.
 */
async function setUserRoot(uid, options = {}) {
  const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
  if (!scope || !scope.enabled()) return false;
  const guest = !!options.guest;
  const wasGuestMounted = this._guestMounted;
  this._mountedOwnerUid = undefined;
  // Drop the previous mount before changing the worker's owner. If the
  // worker call fails, keeping the old cache would expose the departed
  // account's tree to the newly active session.
  this.files.clear();
  this._childrenByParent.clear();
  this.rootId = null;
  this.specialFolders = {};
  this.updateSearchIndex();
  if (this.backend !== 'linux-native') {
    if (guest || wasGuestMounted) {
      try {
        await OS.workers.fs.call('purgeGuestOwners');
      } catch (err) {
        console.warn('[FS] Guest tree cleanup failed:', err);
      }
    }
    const ownerUid = guest
      ? 'guest_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
      : uid == null || uid === '' ? null : String(uid);
    await OS.workers.fs.call('setOwner', ownerUid);
    this._mountedOwnerUid = ownerUid;
  }
  this._guestMounted = guest;
  if (guest) {
    await this.init();
    this._hideSharedForGuest();
  } else if (uid === null || uid === undefined || uid === '') {
    // Explicit teardown (logout / user switch): back to the MACHINE tree —
    // unscoped rows only. Previously a falsy uid fell back to the legacy
    // owner uid, so after logout the FS cache kept serving the departed
    // account's tree (and a guest desktop rode straight onto it) — the
    // "filesystem shared as one" leak. Nothing personal is mounted while
    // the picker is up; the next login re-roots onto the right account.
    await this.init();
  } else {
    await this.init();
  }
  return true;
}

/**
 * Guests get no /Shared access (the native backend's jail-root rule): the
 * worker already excludes '__shared__' rows from guest mounts, so drop the
 * folder from this mount's cache too — createDefaultFS builds it before
 * the owner id exists to know better.
 */
function _hideSharedForGuest() {
  const sharedId = this.specialFolders.shared;
  if (!sharedId) return;
  const node = this.files.get(sharedId);
  if (node) {
    this._unindexFile(sharedId);
    this.files.delete(sharedId);
  }
  delete this.specialFolders.shared;
}

/** Creator of a /Shared entry, for the write-own-entries-only rule. */
function creatorOf(node) {
  return node && node.creator ? node.creator : null;
}

/**
 * Entries created under /Shared carry the '__shared__' owner (so every
 * account's mount sees them) and a creator stamp (so only the creator
 * account — or an admin — may modify or delete them).
 */
function _stampSharedEntry(node, parentId) {
  const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
  if (!scope || !scope.enabled() || !node) return node;
  if (!this._isSharedParent(parentId)) return node;
  // Guests never write into the cross-account drop box: without this a
  // guest-created entry would ride the '__shared__' owner into every
  // account's tree (the native backend already excludes /Shared from a
  // guest's jail roots — setUserRoot hides the folder from guest mounts).
  if (scope.uid() === 'guest') {
    throw new Error('Guest sessions cannot write to the shared drop box');
  }
  node.ownerUid = '__shared__';
  node.creator = scope.uid() || '__anonymous__';
  return node;
}

function _isSharedParent(parentId) {
  const parent = this.files.get(parentId);
  // SECURITY (2026-12-21 audit, finding H1): the name-based fallback meant
  // ANY root-level folder renamed to "Shared" silently became the
  // cross-account drop box — re-stamping moved files '__shared__' so every
  // account could read them. Only the real shared folder id (or an entry
  // already stamped '__shared__') qualifies.
  return (this.specialFolders.shared !== undefined && parentId === this.specialFolders.shared) ||
    Boolean(parent && parent.ownerUid === '__shared__');
}

async function _prepareOwnershipTransfer(nodes, destinationId) {
  const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
  if (!scope || !scope.enabled() || !nodes.length) return false;

  const sourceIsShared = nodes[0].ownerUid === '__shared__';
  const destinationIsShared = this._isSharedParent(destinationId);
  if (sourceIsShared === destinationIsShared) return false;

  if (sourceIsShared) {
    for (const node of nodes) this.assertSharedWriteAllowed(node);
    const size = nodes.reduce((total, node) =>
      total + (node.type === 'file' && Number.isFinite(node.size) ? node.size : 0), 0);
    await this.assertStorageQuota(size);
    for (const node of nodes) {
      node.ownerUid = scope.uid() || '__anonymous__';
      delete node.creator;
    }
    return true;
  }

  this._stampSharedEntry(nodes[0], destinationId);
  if (nodes[0].ownerUid !== '__shared__') return false;
  for (const node of nodes.slice(1)) {
    node.ownerUid = '__shared__';
    node.creator = nodes[0].creator;
  }
  return true;
}

/**
 * /Shared rule: every account reads it; each account writes and
 * deletes only its own entries; admins administer it outright. Files
 * land there through an explicit share action, not ambient access.
 */
function assertSharedWriteAllowed(node) {
  if (!node) return;
  const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
  if (!scope || !scope.enabled()) return;
  if (scope.uid() === 'guest') {
    throw new Error('Guest sessions cannot write to the shared drop box');
  }
  const isSharedEntry = node.ownerUid === '__shared__';
  if (!isSharedEntry) return;
  const creator = this.creatorOf(node);
  if (creator === null || creator === '__system__') return; // folder itself
  if (creator === scope.uid() || scope.isActiveAdmin()) return;
  throw new Error('This /Shared entry belongs to another account');
}
// --- Facade attachment (implementation moved from js/core/services/fs.js) ---
FS.setUserRoot = setUserRoot;
FS._hideSharedForGuest = _hideSharedForGuest;
FS.creatorOf = creatorOf;
FS._stampSharedEntry = _stampSharedEntry;
FS._isSharedParent = _isSharedParent;
FS._prepareOwnershipTransfer = _prepareOwnershipTransfer;
FS.assertSharedWriteAllowed = assertSharedWriteAllowed;
// --- Classic-script global surface (the shared FS facade, preserved) ---------
if (typeof window !== 'undefined') {
  // FS was created and installed by os.fs-memory-tree; this library only
  // attaches methods to the same object, exactly like the flat file did.
  window.FS = FS;
}

export { setUserRoot, _hideSharedForGuest, creatorOf, _stampSharedEntry, _isSharedParent, _prepareOwnershipTransfer, assertSharedWriteAllowed };
