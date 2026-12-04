'use strict';

// os.registry-user-hives — mounted per-account hives.
//
// Extracted verbatim from js/platform/core/nova-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 7): mountedUserUid,
// flushUserHives, mountUserHives (per-uid segment swap with seal/volatile
// semantics), unmountUserHives and peekUserValue — the SessionManager-only
// surface.
//
// This entry loads LAST and assembles the flat file's api surface onto the
// NovaRegistry facade (identical member list).

const { NovaRegistry, state, ensureReady, freshState, logWarn, createDefaultStorage, decodeHive, storageDocFor } = (typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit;
const { HIVES, HIVE_SET, HIVE_ALIASES, USER_HIVES, USER_DOC_RE, VALUE_TYPES, DEFAULT_VALUE_NAME, LIMITS, regError, parsePath, SETTINGS_KEY_TO_PATH, SETTINGS_PATH_TO_KEY, SETTINGS_EXCLUDED_KEYS, settingsPathFor, pathToSettingsKey, BOOT_DEFAULTS } = (typeof window !== 'undefined' ? window : globalThis).RegistryPathsKit;
const { emitChanged, audit } = (typeof window !== 'undefined' ? window : globalThis).RegistryEventsKit;
const { commitMutation, batch, init, saveSnapshot, snapshots, restoreSnapshot, deleteSnapshot, hiveSnapshot } = (typeof window !== 'undefined' ? window : globalThis).RegistryOpsKit;
const { ensureHive, walk, resolveNode, remove, rename, setLink, list, exportTree, importTree } = (typeof window !== 'undefined' ? window : globalThis).RegistryTreeKit;
const { get, stat, set, expandString, coerceValue, detectType, byteLength, resolveValueTarget } = (typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit;
const { validateAcl, setAcl, getAcl, effectiveAcl, checkAccess, ACL_RIGHTS } = (typeof window !== 'undefined' ? window : globalThis).RegistryAclKit;
const { ensureDefaults, migrateLegacySettings, adoptLegacySettings, attachSettingsMirror } = (typeof window !== 'undefined' ? window : globalThis).RegistryBridgeKit;

  // ── Mounted per-user hives ───────────────────────────────────────────

  /** Storage document name for a hive, honouring the mounted account. */
  function mountedUserUid() {
    return state.value ? state.value.userUid : null;
  }

  /**
   * Flushes the currently mounted user hives to their per-account documents.
   * Volatile mounts (guest sessions) are never written — they are discarded
   * by design. Machine documents (HKNS/AUDIT/SNAPSHOTS) are unaffected.
   */
  function flushUserHives() {
    ensureReady();
    if (!state.value.userUid) return false;
    if (state.value.userVolatile) return true; // volatile: nothing to flush
    for (const hive of USER_HIVES) {
      const doc = storageDocFor(hive);
      const data = state.value.hives[hive];
      if (!data) continue;
      try {
        if (state.value.storage && typeof state.value.storage.save === 'function') {
          state.value.storage.save(doc, data);
        }
      } catch (err) { logWarn('user hive flush failed', hive, err); }
    }
    return true;
  }

  /**
   * Mounts HKNU/HKNA/HKND for one account: flushes any previous mount, then
   * loads the account's hive documents (a missing document starts a fresh
   * hive — first login for a new account). Called ONLY by the SessionManager
   * at login: it is the one component permitted to swap registry mounts, so
   * the number of places scoping can be wrong stays at one. The segment is
   * the account's username (user:<username>:<HIVE> on disk under
   * users/<username>/registry/); callers without a username keep the legacy
   * uid-keyed addressing byte-for-byte.
   */
  function mountUserHives(segment, options = {}) {
    ensureReady();
    if (typeof segment !== 'string' || !USER_DOC_RE.exec(`user:${segment}:HKNU`)) {
      throw regError('INVALID_ARGS', `invalid account segment for hive mounting: '${segment}'`);
    }
    flushUserHives();
    state.value.userUid = segment;
    state.value.userVolatile = options.volatile === true;
    state.value.userSealed = false;
    for (const hive of USER_HIVES) {
      const doc = storageDocFor(hive);
      let raw = null;
      if (!state.value.userVolatile && state.value.storage && typeof state.value.storage.read === 'function') {
        try { raw = state.value.storage.read(doc); } catch (_) { raw = null; }
      }
      const decoded = decodeHive(hive, raw, (r) => {
        if (state.value.storage && typeof state.value.storage.quarantine === 'function') {
          try { state.value.storage.quarantine(doc, r); } catch (_) { }
        }
      });
      state.value.hives[hive] = decoded || { version: LIMITS.HIVE_SCHEMA_VERSION, hive, keys: {}, values: {} };
    }
    return api;
  }

  /**
   * Unmounts the account hives (flush first). After this the user hives stay
   * in memory but every further mutation is refused, so a picker-phase write
   * can never land in the machine documents. The next mountUserHives()
   * replaces the in-memory trees entirely.
   */
  function unmountUserHives() {
    ensureReady();
    flushUserHives();
    state.value.userUid = null;
    state.value.userVolatile = false;
    state.value.userSealed = true;
    return api;
  }

  /**
   * Read one value out of ANOTHER account's stored hive without mounting it.
   * The login picker uses this to show an account's wallpaper before anyone
   * has authenticated; nothing in the live state.value is touched, and only the
   * per-account hives are readable this way. Resolves to undefined when the
   * account, hive or value does not exist.
   */
  function peekUserValue(segment, path) {
    ensureReady();
    try {
      if (typeof segment !== 'string' || !USER_DOC_RE.exec(`user:${segment}:HKNU`)) return undefined;
      const parsed = parsePath(path);
      if (parsed.error || !USER_HIVES.includes(parsed.hive)) return undefined;
      let hive;
      if (state.value.userUid === segment) {
        hive = state.value.hives[parsed.hive];
      } else {
        if (!state.value.storage || typeof state.value.storage.read !== 'function') return undefined;
        const raw = state.value.storage.read(`user:${segment}:${parsed.hive}`);
        if (raw === null || raw === undefined) return undefined;
        hive = decodeHive(parsed.hive, raw, () => { /* a read-only peek never quarantines */ });
      }
      if (!hive) return undefined;
      const { node, name } = resolveValueTarget({ [parsed.hive]: hive }, parsed.hive, parsed.segments, false, { boundedTo: parsed.hive });
      return node && node.values[name] ? node.values[name].data : undefined;
    } catch (_) {
      return undefined;
    }
  }


// --- Facade assembly (the flat IIFE's return surface) -----------------------
const api = NovaRegistry;
api.HIVES = HIVES;
api.HIVE_ALIASES = HIVE_ALIASES;
api.VALUE_TYPES = VALUE_TYPES;
api.ACL_RIGHTS = ACL_RIGHTS;
api.DEFAULT_VALUE_NAME = DEFAULT_VALUE_NAME;
api.LIMITS = LIMITS;
api.SETTINGS_KEY_TO_PATH = SETTINGS_KEY_TO_PATH;
api.SETTINGS_PATH_TO_KEY = SETTINGS_PATH_TO_KEY;
api.SETTINGS_EXCLUDED_KEYS = SETTINGS_EXCLUDED_KEYS;
api.settingsPathFor = settingsPathFor;
api.pathToSettingsKey = pathToSettingsKey;
api.BOOT_DEFAULTS = BOOT_DEFAULTS;
api.init = init;
api.get = get;
api.stat = stat;
api.set = set;
api.remove = remove;
api.delete = remove;
api.rename = rename;
api.list = list;
api.export = exportTree;
api.import = importTree;
api.setLink = setLink;
api.getAcl = getAcl;
api.setAcl = setAcl;
api.checkAccess = checkAccess;
api.effectiveAcl = effectiveAcl;
api.batch = batch;
api.audit = audit;
api.saveSnapshot = saveSnapshot;
api.snapshots = snapshots;
api.restoreSnapshot = restoreSnapshot;
api.deleteSnapshot = deleteSnapshot;
api.ensureDefaults = ensureDefaults;
api.migrateLegacySettings = migrateLegacySettings;
api.adoptLegacySettings = adoptLegacySettings;
api.expand = expandString;
api.attachSettingsMirror = attachSettingsMirror;
api.hiveSnapshot = hiveSnapshot;
api.mountUserHives = mountUserHives;
api.peekUserValue = peekUserValue;
api.unmountUserHives = unmountUserHives;
api.flushUserHives = flushUserHives;
api.mountedUserUid = mountedUserUid;
api._internal = {
  parsePath,
  coerceValue,
  detectType,
  validateAcl,
  walk,
  resolveNode,
  expandString,
  resetState() { state.value = null; },
  currentState() { return state.value; },
};

export { mountUserHives, unmountUserHives, flushUserHives, peekUserValue, mountedUserUid };
