'use strict';

// os.worker-search — search worker payload (inline blob).
//
// Extracted verbatim from js/core/services/workers.js (shared-JavaScript-to-
// NovaLib refactor). Owns exactly one job: the search worker source string —
// the term-set index builder and ranked query engine that js/core/services/
// fs.js builds OS.workers.search from. The entry keeps the classic-script
// contract: the payload is installed on window at load time exactly like the
// flat script it replaces, and the same binding is exported for ES-module
// consumers (NovaLibraries loader, vitest).

const SEARCH_WORKER_CODE = `
'use strict';
let index = new Map();

function buildIndex(files) {
  index.clear();
  for (const f of files) {
    // Deduplicate terms per file first — cuts index size and memory use significantly
    const termSet = new Set(
      ((f.name || '') + ' ' + (f.content || '')).toLowerCase().split(/\\W+/).filter(t => t.length >= 2)
    );
    for (const t of termSet) {
      if (!index.has(t)) index.set(t, new Set());
      index.get(t).add(f.id);
    }
  }
}

function search(query, files) {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const fileMap = new Map(files.map(f => [f.id, f]));
  const results = new Map();
  for (const [term, ids] of index) {
    if (term.includes(q)) {
      for (const id of ids) {
        results.set(id, (results.get(id) || 0) + 1);
      }
    }
  }
  return Array.from(results.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([id]) => fileMap.get(id))
    .filter(Boolean);
}

self.onmessage = (e) => {
  const { id, method, args } = e.data;
  try {
    let result;
    switch (method) {
      case 'buildIndex': buildIndex(args[0]); result = true; break;
      case 'search': result = search(args[0], args[1]); break;
      default: result = null;
    }
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
`;

// --- Classic-script global surface (preserved from workers.js) -------------
if (typeof window !== 'undefined') {
  window.SEARCH_WORKER_CODE = SEARCH_WORKER_CODE;
} else if (typeof globalThis !== 'undefined') {
  globalThis.SEARCH_WORKER_CODE = SEARCH_WORKER_CODE;
}

export { SEARCH_WORKER_CODE };
