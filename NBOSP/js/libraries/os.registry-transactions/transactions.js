'use strict';

// os.registry-transactions — commit core, batch, snapshots and init.
//
// Extracted verbatim from js/platform/core/nova-registry.js.
// commitMutation (the
// clone → mutate → swap → persist core with user-seal and volatile rules),
// batch (all-or-nothing cross-hive transactions), the snapshot store
// (save/restore/delete/list), hiveSnapshot, and init/ensureDefaults wiring
// — init() itself and its boot auto-backup live here (documented correction:
// the map listed neither; init drives the snapshot core and calls
// saveSnapshot). ensureHive resolves through the tree kit at call time and
// init returns the NovaRegistry facade the storage entry creates.

const { NovaRegistry, state, freshState, logWarn, createDefaultStorage, decodeHive, storageDocFor, ensureReady } = (typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit;
const { HIVES, HIVE_SET, USER_HIVES, USER_DOC_RE, LIMITS, regError, parsePath } = (typeof window !== 'undefined' ? window : globalThis).RegistryPathsKit;
const { emitChanged, auditAppend, auditPush, persistAudit, audit } = (typeof window !== 'undefined' ? window : globalThis).RegistryEventsKit;

  // ── Mutation core (clone → validate → swap → persist) ──────────────────

  function commitMutation(hive, mutator) {
    // Sealed phase: the account hives were unmounted (logout / switch) and
    // no account is mounted — a user-hive write here would land in the
    // MACHINE documents with the departed account's data, so it is refused.
    // Machines with multi-user disabled never seal (userUid stays null and
    // userSealed stays false → behaviour byte-identical to 3.0.2).
    if (state.value.userSealed && USER_HIVES.includes(hive)) {
      throw regError('NOT_READY', `hive ${hive} belongs to an account — no account hives are mounted`);
    }
    const current = (typeof window !== 'undefined' ? window : globalThis).RegistryTreeKit.ensureHive(state.value.hives, hive); // os.registry-keys owns ensureHive (kit call-time)
    const clone = JSON.parse(JSON.stringify(current));
    const result = mutator(clone); // throws regError on any validation failure
    const serialized = JSON.stringify(clone);
    if (serialized.length > LIMITS.MAX_HIVE_BYTES) {
      throw regError('QUOTA_EXCEEDED', `hive ${hive} exceeds ${LIMITS.MAX_HIVE_BYTES} bytes`);
    }
    if ((typeof window !== 'undefined' ? window : globalThis).RegistryTreeKit.countNodes(clone) > LIMITS.MAX_NODES_PER_HIVE) { // os.registry-keys owns countNodes (kit call-time)
      throw regError('QUOTA_EXCEEDED', `hive ${hive} exceeds ${LIMITS.MAX_NODES_PER_HIVE} nodes`);
    }
    state.value.hives[hive] = clone;
    // Inside batch() persistence and events are deferred to commit time.
    // Volatile mounts (guest sessions) persist nothing — discarded by design.
    if (!state.value.batchDepth && !state.value.userVolatile && state.value.storage && typeof state.value.storage.save === 'function') {
      state.value.storage.save(storageDocFor(hive), clone);
    }
    return result;
  }


  // Runs mutator(api) with persistence and change events deferred: every
  // api.set/remove/import/rename/setAcl/setLink call inside mutator applies
  // to the live in-memory tree but is NOT persisted or announced. If the
  // mutator throws, every hive is rolled back to the pre-batch snapshot and
  // nothing is persisted or emitted. On success, touched hives are saved
  // once each and the recorded change events are emitted in order.

  function batch(mutator) {
    ensureReady();
    if (typeof mutator !== 'function') throw regError('INVALID_ARGS', 'batch needs a function');
    if (state.value.batchDepth > 0) throw regError('INVALID_STATE', 'nested batches are not supported');
    const snapshot = JSON.parse(JSON.stringify(state.value.hives));
    state.value.batchDepth = 1;
    state.value.batchLog = [];
    try {
      mutator(NovaRegistry); // the assembled facade (flat file: `api`)
    } catch (err) {
      state.value.hives = snapshot;
      state.value.batchDepth = 0;
      state.value.batchLog = null;
      persistAudit();
      throw err;
    }
    state.value.batchDepth = 0;
    const log = state.value.batchLog;
    state.value.batchLog = null;
    const touchedHives = new Set(log.filter((e) => e.hive).map((e) => e.hive));
    for (const hive of touchedHives) {
      if (state.value.storage && state.value.storage.save) state.value.storage.save(storageDocFor(hive), state.value.hives[hive]);
    }
    let events = 0;
    for (const entry of log) {
      if (entry.auditEntry) { auditPush(entry.auditEntry); continue; }
      events += 1;
      const bus = state.value.events;
      if (!bus || typeof bus.emit !== 'function') continue;
      try { bus.emit('nova:reg:changed', { path: entry.path, ...entry.meta }); } catch (err) { logWarn('failed to emit nova:reg:changed', err); }
    }
    persistAudit();
    return { committed: events };
  }

  // ── Snapshots — per-hive restore points ────────────────────────────────
  // A small ring (MAX_SNAPSHOTS_PER_HIVE) of full hive copies kept under the
  // SNAPSHOTS pseudo-hive. init() takes one 'boot' snapshot per non-empty
  // hive before anything else runs, so the last session's state.value is always
  // one restore away.

  function loadSnapshotsDoc() {
    let doc = null;
    try {
      if (state.value.storage && state.value.storage.loadAll) {
        const all = state.value.storage.loadAll();
        doc = all && all.SNAPSHOTS ? all.SNAPSHOTS : null;
      }
    } catch (_) { doc = null; }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return {};
    return doc;
  }

  function saveSnapshotsDoc(doc) {
    try { if (state.value.storage && state.value.storage.save) state.value.storage.save('SNAPSHOTS', doc); } catch (_) {}
  }

  function saveSnapshot(hive, label, options = {}) {
    ensureReady();
    if (!HIVE_SET.has(hive)) throw regError('INVALID_ARGS', `unknown hive '${hive}'`);
    const doc = loadSnapshotsDoc();
    const ring = doc[hive] = Array.isArray(doc[hive]) ? doc[hive] : [];
    const entry = {
      id: 'snap_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8),
      ts: Date.now(),
      label: String(label || 'manual').slice(0, 64),
      data: JSON.parse(JSON.stringify(((typeof window !== 'undefined' ? window : globalThis).RegistryTreeKit).ensureHive(state.value.hives, hive))),
    };
    ring.push(entry);
    while (ring.length > LIMITS.MAX_SNAPSHOTS_PER_HIVE) ring.shift();
    saveSnapshotsDoc(doc);
    auditAppend(options, 'snapshot', hive, null, entry.id);
    return { id: entry.id, ts: entry.ts, hive, label: entry.label };
  }

  function snapshots(hive) {
    ensureReady();
    if (!HIVE_SET.has(hive)) throw regError('INVALID_ARGS', `unknown hive '${hive}'`);
    const ring = loadSnapshotsDoc()[hive] || [];
    return ring.map((entry) => ({
      id: entry.id, ts: entry.ts, label: entry.label, bytes: JSON.stringify(entry.data || {}).length,
    }));
  }

  function restoreSnapshot(hive, id, options = {}) {
    ensureReady();
    if (!HIVE_SET.has(hive)) throw regError('INVALID_ARGS', `unknown hive '${hive}'`);
    const ring = loadSnapshotsDoc()[hive] || [];
    const entry = ring.find((candidate) => candidate.id === id);
    if (!entry) throw regError('NOT_FOUND', `no snapshot '${id}' for hive ${hive}`);
    const data = entry.data;
    if (!data || typeof data !== 'object' || !data.keys || !data.values) {
      throw regError('INVALID_VALUE', 'snapshot data is corrupt');
    }
    const restored = JSON.parse(JSON.stringify(data));
    restored.version = LIMITS.HIVE_SCHEMA_VERSION;
    restored.hive = hive;
    state.value.hives[hive] = restored;
    // SECURITY (2026-12-21 audit, finding L6): guests persist nothing —
    // mirror commitMutation's userVolatile guard so restoring a snapshot
    // in a volatile (guest) scope never writes the hive to disk.
    if (!state.value.userVolatile && state.value.storage && state.value.storage.save) state.value.storage.save(storageDocFor(hive), restored);
    auditAppend(options, 'restore', hive, null, id);
    emitChanged(hive, hive, { type: null, value: null, appId: options.appId, source: options.source || 'snapshot' });
    return { path: hive, restored: id, ts: entry.ts };
  }

  function deleteSnapshot(hive, id) {
    ensureReady();
    if (!HIVE_SET.has(hive)) throw regError('INVALID_ARGS', `unknown hive '${hive}'`);
    const doc = loadSnapshotsDoc();
    const ring = doc[hive] || [];
    const next = ring.filter((entry) => entry.id !== id);
    if (next.length === ring.length) throw regError('NOT_FOUND', `no snapshot '${id}' for hive ${hive}`);
    doc[hive] = next;
    saveSnapshotsDoc(doc);
    return { hive, deleted: id };
  }


function hiveSnapshot(hive) {
  ensureReady();
  if (!HIVE_SET.has(hive)) throw regError('INVALID_ARGS', `unknown hive '${hive}'`);
  return JSON.parse(JSON.stringify(ensureHive(state.value.hives, hive)));
}


function init(options = {}) {
  state.value = freshState();
  state.value.storage = options.storage || createDefaultStorage();
  state.value.events = options.events !== undefined ? options.events
    : (typeof OS !== 'undefined' && OS && OS.events ? OS.events : null);
  state.value.logger = options.logger !== undefined ? options.logger
    : (typeof OS !== 'undefined' && OS && OS.logger ? OS.logger : null);
  const loaded = (state.value.storage && typeof state.value.storage.loadAll === 'function')
    ? (state.value.storage.loadAll() || {}) : {};
  for (const hive of HIVES) {
    const raw = loaded[hive];
    state.value.hives[hive] = (raw && typeof raw === 'object' && !Array.isArray(raw) &&
      raw.keys && typeof raw.keys === 'object' && !Array.isArray(raw.keys) &&
      raw.values && typeof raw.values === 'object' && !Array.isArray(raw.values))
      ? raw
      : { version: LIMITS.HIVE_SCHEMA_VERSION, hive, keys: {}, values: {} };
  }
  // Restore the audit ring (best-effort — a corrupt AUDIT doc is dropped).
  const auditDoc = loaded.AUDIT;
  if (auditDoc && Array.isArray(auditDoc.entries)) {
    state.value.audit = auditDoc.entries
      .filter((entry) => entry && typeof entry === 'object' && typeof entry.path === 'string')
      .slice(-LIMITS.MAX_AUDIT_ENTRIES);
  }
  // Boot auto-backup: one 'boot' snapshot per non-empty hive BEFORE this
  // session's first mutation, so the previous session is always restorable.
  if (options.autoBackup !== false) {
    try {
      for (const hive of HIVES) {
        const node = state.value.hives[hive];
        if (node && (Object.keys(node.keys).length > 0 || Object.keys(node.values).length > 0)) {
          saveSnapshot(hive, 'boot');
        }
      }
    } catch (err) { logWarn('boot snapshot failed', err); }
  }
  return NovaRegistry; // the facade object (flat file: `return api`)
}


const g = (typeof window !== 'undefined' ? window : globalThis);
g.RegistryOpsKit = { commitMutation, batch, saveSnapshot, snapshots, restoreSnapshot, deleteSnapshot, hiveSnapshot, init };
(typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit.init = init; // for storage's ensureReady (call-time circular break)

export { commitMutation, batch, saveSnapshot, snapshots, restoreSnapshot, deleteSnapshot, hiveSnapshot, init };
