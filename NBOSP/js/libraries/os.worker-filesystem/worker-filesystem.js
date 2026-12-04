'use strict';

// os.worker-filesystem — filesystem worker payload (inline blob).
//
// Extracted verbatim from js/core/services/workers.js (shared-JavaScript-to-
// NovaLib refactor). Owns exactly one job: the FS worker source string — the
// IndexedDB layer with multi-user owner scoping (the '__shared__' drop box,
// guest mounts, the one-time stampOwner migration) that js/core/services/
// fs.js builds OS.workers.fs from. The entry keeps the classic-script
// contract: the payload is installed on window at load time exactly like the
// flat script it replaces, and the same binding is exported for ES-module
// consumers (NovaLibraries loader, vitest).

// WEB WORKERS (INLINE BLOB)

const FS_WORKER_CODE = `
'use strict';
// ─────────────────────────────────────────────────────────────────────────────
const DB_NAME = 'NovaByte_FS';
const DB_VERSION = 2;
const STORE_FILES = 'files';
const STORE_SETTINGS = 'settings';
const STORE_NOTIFICATIONS = 'notifications';

// ── Multi-user owner scoping (schema v2) ─────────────────────────────
// Every file record gains an ownerUid field. The active account's mounts
// filter by it (getAllFiles); writes stamp it (putFiles). The '__shared__'
// pseudo-owner marks the cross-account /Shared drop box — visible to every
// owner, ownership-tracked by the FS service layer. The settings and
// notifications stores stay machine-level.
const SHARED_OWNER = '__shared__';
let currentOwner = null;

let db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (db) { resolve(db); return; }
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch(e) {
      // IDB blocked (sandboxed VM context) — build an in-memory fallback DB
      const _stores = {};
      function _ms(n) {
        if (!_stores[n]) _stores[n] = {};
        const s = _stores[n];
        return {
          put(i) { const k = i.id !== undefined ? i.id : i.key !== undefined ? i.key : JSON.stringify(i); s[k] = i; return {}; },
          get(k) { const r = {result: s[k]}; setTimeout(() => r.onsuccess?.({target:r}), 0); return r; },
          getAll() { const r = {result: Object.values(s)}; setTimeout(() => r.onsuccess?.({target:r}), 0); return r; },
          delete(k) { delete s[k]; return {}; },
          createIndex() { return { getAll() { const r={result:[]}; setTimeout(() => r.onsuccess?.({target:r}), 0); return r; } }; }
        };
      }
      db = {
        objectStoreNames: { contains: n => !!_stores[n] },
        createObjectStore: n => { _stores[n] = {}; return _ms(n); },
        transaction(storeName, mode) {
          const tx = { objectStore: n => _ms(n), oncomplete: null, onerror: null };
          setTimeout(() => tx.oncomplete?.({target:tx}), 0);
          return tx;
        }
      };
      // Pre-create the expected stores
      [STORE_FILES, STORE_SETTINGS, STORE_NOTIFICATIONS].forEach(n => { _stores[n] = {}; });
      resolve(db);
      return;
    }
    req.onupgradeneeded = (e) => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains(STORE_FILES)) {
        d.createObjectStore(STORE_FILES, { keyPath: 'id' });
      }
      if (!d.objectStoreNames.contains(STORE_SETTINGS)) {
        d.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
      if (!d.objectStoreNames.contains(STORE_NOTIFICATIONS)) {
        const ns = d.createObjectStore(STORE_NOTIFICATIONS, { keyPath: 'id' });
        ns.createIndex('timestamp', 'timestamp');
      }
      // v2: ownerUid index on file records (multi-user mounts filter on it).
      try {
        const files = e.target.transaction.objectStore(STORE_FILES);
        if (files && !files.indexNames.contains('ownerUid')) files.createIndex('ownerUid', 'ownerUid');
      } catch (_) { /* index is an optimization — JS-side filtering still applies */ }
    };
    req.onsuccess = (e) => { db = e.target.result; resolve(db); };
    req.onerror = (e) => reject(e.target.error);
  });
}

async function getAllFiles() {
  const d = await openDB();
  const rows = await new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_FILES, 'readonly');
    const req = tx.objectStore(STORE_FILES).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  // Owner filter: the active account's tree, plus the shared drop box.
  // Machines with multi-user disabled have currentOwner === null and match
  // exactly the rows that carry no ownerUid — byte-identical legacy mounts.
  // Guest trees are volatile single-session mounts: a guest never sees the
  // cross-account /Shared drop box either (the native backend's rule —
  // guests get no /Shared access).
  const isGuest = typeof currentOwner === 'string' && currentOwner.startsWith('guest_');
  return rows.filter((f) => {
    if (f && f.ownerUid === SHARED_OWNER) return !isGuest;
    if (!currentOwner) return !(f && f.ownerUid);
    return f && f.ownerUid === currentOwner;
  });
}

async function putFiles(files) {
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_FILES, 'readwrite');
    const store = tx.objectStore(STORE_FILES);
    for (const f of files) {
      // Stamp the active owner on every write unless the record carries an
      // explicit owner (shared drop-box entries keep SHARED_OWNER).
      if (currentOwner && f && !f.ownerUid) f.ownerUid = currentOwner;
      store.put(f);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// One-time migration stamp: every unscoped record becomes the owner's —
// the 3.0.2 single-user data keeps its owner after upgrade. Guarded by a
// settings-store marker so it is idempotent.
async function stampOwner(ownerUid) {
  const d = await openDB();
  const marked = await getSetting('nova_fs_owner_stamped');
  if (marked) return { stamped: 0, alreadyDone: true };
  const rows = await new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_FILES, 'readonly');
    const req = tx.objectStore(STORE_FILES).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const unscoped = rows.filter((f) => f && !f.ownerUid);
  await new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_FILES, 'readwrite');
    const store = tx.objectStore(STORE_FILES);
    for (const f of unscoped) { f.ownerUid = ownerUid; store.put(f); }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  await putSetting('nova_fs_owner_stamped', ownerUid);
  return { stamped: unscoped.length };
}

async function deleteFile(id) {
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_FILES, 'readwrite');
    tx.objectStore(STORE_FILES).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Guest trees are volatile: every row stamped to a 'guest_*' owner belongs
// to a session that has ended and can never come back (each guest mount
// mints a fresh unique owner id). Wiping them keeps the store from growing
// forever with dead ephemeral trees; called by the FS service before every
// new guest mount and at guest teardown.
async function purgeGuestOwners() {
  const d = await openDB();
  const rows = await new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_FILES, 'readonly');
    const req = tx.objectStore(STORE_FILES).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  const guestIds = rows
    .filter((f) => f && typeof f.ownerUid === 'string' && f.ownerUid.startsWith('guest_'))
    .map((f) => f.id);
  if (!guestIds.length) return 0;
  await new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_FILES, 'readwrite');
    const store = tx.objectStore(STORE_FILES);
    for (const id of guestIds) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return guestIds.length;
}

async function getSetting(key) {
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_SETTINGS, 'readonly');
    const req = tx.objectStore(STORE_SETTINGS).get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : undefined);
    req.onerror = () => reject(req.error);
  });
}

async function putSetting(key, value) {
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllSettings() {
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE_SETTINGS, 'readonly');
    const req = tx.objectStore(STORE_SETTINGS).getAll();
    req.onsuccess = () => {
      const map = {};
      for (const item of req.result) map[item.key] = item.value;
      resolve(map);
    };
    req.onerror = () => reject(req.error);
  });
}

self.onmessage = async (e) => {
  const { id, method, args } = e.data;
  try {
    let result;
    switch (method) {
      case 'init': await openDB(); result = true; break;
      case 'setOwner': currentOwner = (args[0] && String(args[0])) || null; result = currentOwner; break;
      case 'stampOwner': result = await stampOwner(String(args[0] || '')); break;
      case 'purgeGuestOwners': result = await purgeGuestOwners(); break;
      case 'getAllFiles': result = await getAllFiles(); break;
      case 'putFiles': await putFiles(args[0]); result = true; break;
      case 'deleteFile': await deleteFile(args[0]); result = true; break;
      case 'getSetting': result = await getSetting(args[0]); break;
      case 'putSetting': await putSetting(args[0], args[1]); result = true; break;
      case 'getAllSettings': result = await getAllSettings(); break;
      default: throw new Error('Unknown method: ' + method);
    }
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: err.message || String(err) });
  }
};
`;

// --- Classic-script global surface (preserved from workers.js) -------------
if (typeof window !== 'undefined') {
  window.FS_WORKER_CODE = FS_WORKER_CODE;
} else if (typeof globalThis !== 'undefined') {
  globalThis.FS_WORKER_CODE = FS_WORKER_CODE;
}

export { FS_WORKER_CODE };
