'use strict';

// os.registry-events — change notifications and the audit ring.
//
// Extracted verbatim from js/platform/core/nova-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 7): emitChanged (the
// events bus fan-out incl. the mirror's nova:reg:changed channel), actorOf
// and the audit ring (auditPush/persistAudit/auditAppend/audit/preview)
// with the batch-log interplay.

const { state, logWarn, ensureReady } = (typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit;
const { LIMITS, regError } = (typeof window !== 'undefined' ? window : globalThis).RegistryPathsKit;

  function emitChanged(hive, path, { type, value, appId, source }) {
    const meta = { type: type || null, value: value === undefined ? null : value, appId: appId || null, source: source || 'app' };
    if (state.value.batchDepth > 0) {
      state.value.batchLog.push({ hive, path, meta });
      return;
    }
    const bus = state.value && state.value.events;
    if (!bus || typeof bus.emit !== 'function') return;
    try {
      bus.emit('nova:reg:changed', { path, ...meta });
    } catch (err) { logWarn('failed to emit nova:reg:changed', err); }
  }

  // ── Audit ring ─────────────────────────────────────────────────────────
  // Every mutation appends one entry: { ts, actor, action, path, before,
  // after }. before/after are truncated JSON previews (null = absent). The
  // ring is bounded and persisted best-effort under the AUDIT pseudo-hive.

  function actorOf(options = {}) {
    if (options.actor) return String(options.actor).slice(0, 128);
    if (options.appId) return String(options.appId).slice(0, 128);
    if (options.source === 'seed') return 'seed';
    if (options.source === 'settings-mirror') return 'shell';
    return 'system';
  }

  function preview(data, limit = 200) {
    let text;
    try { text = data === undefined || data === null ? '' : (typeof data === 'string' ? data : JSON.stringify(data)); }
    catch (_) { text = String(data); }
    if (!text) return null;
    return text.length > limit ? text.slice(0, limit) + '…' : text;
  }

  function auditPush(entry) {
    if (!state.value.audit) state.value.audit = [];
    state.value.audit.push(entry);
    if (state.value.audit.length > LIMITS.MAX_AUDIT_ENTRIES) state.value.audit.splice(0, state.value.audit.length - LIMITS.MAX_AUDIT_ENTRIES);
  }

  function persistAudit() {
    try { if (state.value.storage && state.value.storage.save) state.value.storage.save('AUDIT', { version: 1, entries: state.value.audit }); } catch (_) {}
  }

  function auditAppend(options, action, path, before, after) {
    const entry = {
      ts: Date.now(),
      actor: actorOf(options || {}),
      action,
      path,
      before: preview(before),
      after: preview(after),
    };
    // Inside batch() audit records ride the batch log so a rolled-back
    // transaction leaves no phantom entries behind.
    if (state.value.batchDepth > 0) {
      state.value.batchLog.push({ auditEntry: entry });
      return;
    }
    auditPush(entry);
    persistAudit();
  }

  function audit(limit = 100) {
    ensureReady();
    const n = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 100;
    return state.value.audit.slice(-n).reverse();
  }

const g = (typeof window !== 'undefined' ? window : globalThis);
g.RegistryEventsKit = { emitChanged, actorOf, auditPush, persistAudit, auditAppend, audit, preview };

export { emitChanged, actorOf, auditAppend, audit };
