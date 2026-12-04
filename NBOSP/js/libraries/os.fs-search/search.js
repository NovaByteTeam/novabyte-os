'use strict';

// os.fs-search — virtual-backend search index (debounced term build through the search worker) and queries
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

function updateSearchIndex() {
  if (this._searchTimeout) clearTimeout(this._searchTimeout);

  this._searchTimeout = setTimeout(() => {
    const MAX_CONTENT = 50_000;
    const files = [];

    for (const f of this.files.values()) {
      files.push({
        id: f.id,
        name: f.name || '',
        content: typeof f.content === 'string' ? f.content.slice(0, MAX_CONTENT) : ''
      });
    }
    OS.workers.search.call('buildIndex', files).catch(() => { });
  }, 150);
}

async function search(query) {
  try {
    const files = [];
    for (const f of this.files.values()) files.push(f);
    return await OS.workers.search.call('search', query, files);
  } catch (e) { return []; }
}
// --- Facade attachment (implementation moved from js/core/services/fs.js) ---
FS.updateSearchIndex = updateSearchIndex;
FS.search = search;
// --- Classic-script global surface (the shared FS facade, preserved) ---------
if (typeof window !== 'undefined') {
  // FS was created and installed by os.fs-memory-tree; this library only
  // attaches methods to the same object, exactly like the flat file did.
  window.FS = FS;
}

export { updateSearchIndex, search };
