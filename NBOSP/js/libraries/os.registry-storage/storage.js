'use strict';

// os.registry-storage — engine state, storage adapters and hive decode.
//
// Extracted verbatim from js/platform/core/nova-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 7): the engine state
// holder (the flat closure `let state`), freshState, logWarn,
// createDefaultStorage (the localStorage-backed per-hive doc store with
// quotas, versioning and quarantine), decodeHive, storageDocFor, and
// ensureReady. init() lives in os.registry-transactions (the snapshot core
// init's boot-backup drives); ensureReady calls it through this kit at call
// time — the flat closure order was circular there.
//
// This entry creates the window.NovaRegistry facade; the group's other
// libraries attach their functions to the same object.

const NovaRegistry = {};
const { HIVES, HIVE_SET, HIVE_ALIASES, USER_HIVES, USER_DOC_RE, VALUE_TYPES, DEFAULT_VALUE_NAME, LIMITS, regError, parsePath } = (typeof window !== 'undefined' ? window : globalThis).RegistryPathsKit;

  // Engine state holder: every library const-binds THIS object (stable
  // identity); the payload lives in .value exactly like the flat `let state`.
  const state = { value: null }; // { hives, storage, events, logger, mirrorAttached, audit, batchDepth, batchLog }

  function freshState() {
    return { hives: {}, storage: null, events: null, logger: null, mirrorAttached: false, audit: [], batchDepth: 0, batchLog: null, userUid: null, userVolatile: false, userSealed: false };
  }

  function logWarn(...args) {
    try {
      if (state && state.logger && typeof state.logger.warn === 'function') state.logger.warn(...args);
      else if (typeof console !== 'undefined') console.warn('[NovaRegistry]', ...args);
    } catch (_) { /* logging must never throw */ }
  }

  // ── Storage ────────────────────────────────────────────────────────────

  // NW.js/Linux runtime: one JSON file per hive under the OS profile
  // directory (~/.config/novabyte/registry/<HIVE>.json), written atomically
  // (tmp + rename) exactly like kernel.js persists settings.json. Everywhere
  // else (plain web / test runs): localStorage under nova_registry_hive_<HIVE>.
  // Two auxiliary documents ride the same adapter under pseudo-hive names:
  // AUDIT (the write ring) and SNAPSHOTS (per-hive restore points).
  function createDefaultStorage() {
    let native = null;
    try {
      if (typeof process !== 'undefined' && process.versions && process.versions.node &&
          typeof require === 'function') {
        const fs = require('fs');
        const path = require('path');
        const os = require('os');
        const dir = path.join(os.homedir(), '.config', 'novabyte', 'registry');
        // user:<segment>:<HIVE> documents resolve to the account's own registry
        // directory — the mounted-hive file layout. The segment is the
        // username when one is known, else the uid (legacy layouts).
        // Everything else keeps the machine location.
        const fileFor = (name) => {
          const m = USER_DOC_RE.exec(name);
          if (m) return path.join(os.homedir(), '.config', 'novabyte', 'users', m[1], 'registry', `${m[2]}.json`);
          return path.join(dir, `${name}.json`);
        };
        native = {
          file: fileFor,
          read: (name) => fs.readFileSync(fileFor(name), 'utf8'),
          write: (name, json) => {
            fs.mkdirSync(path.dirname(fileFor(name)), { recursive: true, mode: 0o700 });
            const tmp = `${fileFor(name)}.${process.pid}.tmp`;
            fs.writeFileSync(tmp, json, { mode: 0o600 });
            fs.renameSync(tmp, fileFor(name));
          },
          quarantine: (name, raw) => {
            try { fs.writeFileSync(`${fileFor(name)}.corrupt`, String(raw), { mode: 0o600 }); } catch (_) {}
          },
        };
      }
    } catch (_) { native = null; }

    const lsKey = (name) => {
      const m = USER_DOC_RE.exec(name);
      return m ? `nova_registry_hive_u_${m[1]}_${m[2]}` : `nova_registry_hive_${name}`;
    };

    return {
      // Single-document read — mountUserHives loads one account's hive
      // without disturbing the machine documents.
      read(name) {
        if (native) {
          try { return native.read(name); } catch (_) { /* fall through to localStorage */ }
        }
        try {
          if (typeof localStorage !== 'undefined' && localStorage) {
            return localStorage.getItem(lsKey(name));
          }
        } catch (_) { }
        return null;
      },
      loadAll() {
        const out = {};
        // The four hives decode through decodeHive (quarantine on corruption);
        // the two auxiliary documents (audit ring, snapshot ring) are plain
        // JSON objects — a corrupt one is simply dropped.
        const names = [...HIVES, 'AUDIT', 'SNAPSHOTS'];
        for (const name of names) {
          let raw = null;
          if (native) {
            try { raw = native.read(name); } catch (_) { raw = null; }
          }
          if (raw === null && typeof localStorage !== 'undefined' && localStorage) {
            try { raw = localStorage.getItem(lsKey(name)); } catch (_) { raw = null; }
          }
          if (name === 'AUDIT' || name === 'SNAPSHOTS') {
            if (raw !== null) {
              try {
                const doc = JSON.parse(raw);
                out[name] = (doc && typeof doc === 'object' && !Array.isArray(doc)) ? doc : null;
              } catch (_) { out[name] = null; }
            }
            continue;
          }
          out[name] = decodeHive(name, raw, (r) => {
            if (native) native.quarantine(name, r);
            else {
              try { localStorage.setItem(`${lsKey(name)}.corrupt`, String(r)); } catch (_) {}
            }
          });
        }
        return out;
      },
      save(name, data) {
        const json = JSON.stringify(data);
        if (native) {
          try { native.write(name, json); return true; } catch (err) { logWarn('native save failed', name, err); }
        }
        try {
          if (typeof localStorage !== 'undefined' && localStorage) {
            localStorage.setItem(lsKey(name), json);
            return true;
          }
        } catch (err) { logWarn('localStorage save failed', name, err); }
        return false;
      },
    };
  }

  function decodeHive(hive, raw, quarantine) {
    if (raw === null || raw === undefined) return null;
    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
      if (typeof data.keys !== 'object' || data.keys === null || Array.isArray(data.keys)) return null;
      if (typeof data.values !== 'object' || data.values === null || Array.isArray(data.values)) return null;
      if (typeof data.hive === 'string' && data.hive !== hive) return null;
      return data;
    } catch (_) {
      try { quarantine(raw); } catch (_) {}
      logWarn(`corrupt ${hive} hive quarantined; starting fresh`);
      return null;
    }
  }

function storageDocFor(hive) {
  return (state.value.userUid && USER_HIVES.includes(hive)) ? `user:${state.value.userUid}:${hive}` : hive;
}


function ensureReady() {
  if (!state.value) (typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit.init(); // os.registry-transactions owns init (kit call-time)
  return state.value;
}


const g = (typeof window !== 'undefined' ? window : globalThis);
g.NovaRegistry = NovaRegistry;
g.RegistryEngineKit = {
  NovaRegistry, state, freshState, logWarn,
  createDefaultStorage, decodeHive, storageDocFor, ensureReady,
  init: null, // assigned by os.registry-transactions at its load
};

export { NovaRegistry, state, freshState, logWarn, createDefaultStorage, decodeHive, storageDocFor, ensureReady };
