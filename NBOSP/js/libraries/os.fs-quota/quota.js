'use strict';

// os.fs-quota — storage quota checks and usage accounting for account-scoped trees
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

async function assertStorageQuota(incomingBytes, existingBytes = 0, shared = false) {
  if (shared) return;
  const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
  if (!scope || !scope.enabled?.()) return;
  const uid = String(scope.uid?.() || '');
  if (!uid || /^guest(?:_|$)/.test(uid)) return;
  if (typeof scope.storageQuotaBytes !== 'function') {
    const error = new Error('The active account storage quota is unavailable.');
    error.code = 'STORAGE_QUOTA_UNAVAILABLE';
    throw error;
  }

  const quotaBytes = await scope.storageQuotaBytes();
  if (quotaBytes === null) return;
  if (!Number.isSafeInteger(quotaBytes) || quotaBytes < 0) {
    const error = new Error('The active account storage quota is invalid.');
    error.code = 'STORAGE_QUOTA_UNAVAILABLE';
    throw error;
  }
  const usedBytes = await this.accountStorageUsageBytes();
  if (usedBytes - existingBytes + incomingBytes > quotaBytes) {
    const error = new Error('Account storage quota exceeded.');
    error.code = 'STORAGE_FULL';
    throw error;
  }
}

function accountStorageUsageBytes() {
  let total = 0;
  for (const node of this.files.values()) {
    if (node?.type === 'file' && node.ownerUid !== '__shared__') {
      total += Number.isFinite(node.size) ? node.size : 0;
    }
  }
  return total;
}
// --- Facade attachment (implementation moved from js/core/services/fs.js) ---
FS.assertStorageQuota = assertStorageQuota;
FS.accountStorageUsageBytes = accountStorageUsageBytes;
// --- Classic-script global surface (the shared FS facade, preserved) ---------
if (typeof window !== 'undefined') {
  // FS was created and installed by os.fs-memory-tree; this library only
  // attaches methods to the same object, exactly like the flat file did.
  window.FS = FS;
}

export { assertStorageQuota, accountStorageUsageBytes };
