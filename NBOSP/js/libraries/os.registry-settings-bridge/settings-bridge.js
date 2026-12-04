'use strict';

// os.registry-settings-bridge — legacy settings adoption and mirroring.
//
// Extracted verbatim from js/platform/core/nova-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 7): ensureDefaults
// (seed-once), migrateLegacySettings, adoptLegacySettings and
// attachSettingsMirror (OS.settings as a registry client with the
// settings:changed → registry write-back).

const { state, ensureReady, logWarn } = (typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit;
const { SETTINGS_KEY_TO_PATH, SETTINGS_PATH_TO_KEY, SETTINGS_EXCLUDED_KEYS, settingsPathFor, pathToSettingsKey, BOOT_DEFAULTS, LIMITS, regError, parsePath } = (typeof window !== 'undefined' ? window : globalThis).RegistryPathsKit;
const { emitChanged } = (typeof window !== 'undefined' ? window : globalThis).RegistryEventsKit;
const { commitMutation, batch } = (typeof window !== 'undefined' ? window : globalThis).RegistryOpsKit;
const { walk, resolveNode } = (typeof window !== 'undefined' ? window : globalThis).RegistryTreeKit;
const { get, set, stat, coerceValue, detectType } = (typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit;

  // ── Seed-once defaults & legacy import ──────────────────────────────────

  // Seed-once defaults: only writes paths that have no value yet. Returns
  // how many defaults were newly seeded.
  function ensureDefaults(defaults) {
    ensureReady();
    const map = defaults || BOOT_DEFAULTS;
    let seeded = 0;
    for (const [path, [type, value]] of Object.entries(map)) {
      if (stat(path) === null) {
        set(path, value, { type, source: 'seed' });
        seeded += 1;
      }
    }
    return seeded;
  }

  // One-time import of legacy (unmapped) settings into HKNU/legacy/<key>.
  // The registry gains a per-user snapshot of pre-registry prefs; the
  // settings store stays the live source of truth for those keys. Guarded
  // by HKND/_migration/legacySettingsDone so it runs exactly once.
  function migrateLegacySettings(getSetting, keys, options = {}) {
    ensureReady();
    if (typeof getSetting !== 'function' || !Array.isArray(keys)) return 0;
    if (stat('HKND/_migration/legacySettingsDone') !== null) return 0;
    let migrated = 0;
    batch(() => {
      for (const key of keys) {
        if (typeof key !== 'string' || !key.trim()) continue;
        let value;
        try { value = getSetting(key); } catch (_) { continue; }
        if (value === undefined) continue;
        set('HKNU/legacy/' + key.replace(/[\\/]/g, '_'), value, { type: 'REG_JSON', source: 'legacy-import' });
        migrated += 1;
      }
      set('HKND/_migration/legacySettingsDone', Date.now(), { type: 'REG_QWORD', source: 'legacy-import' });
    });
    return migrated;
  }

  // One-time ADOPTION of legacy settings into their LIVE registry paths —
  // this is the migration that makes the registry the source of truth.
  // Where migrateLegacySettings only snapshots pre-registry prefs into
  // HKNU/legacy for reference, adoptLegacySettings writes every provided key
  // through settingsPathFor() so OS.settings hydrates from real values on
  // the next boot. Adopted values intentionally override boot seeds (the
  // user's chosen theme beats the seeded default). Guarded by
  // HKND/_migration/registrySourceDone so it runs exactly once. Values that
  // fail validation are skipped with a warning — one bad key never aborts
  // the adoption.
  function adoptLegacySettings(getSetting, keys, options = {}) {
    ensureReady();
    if (typeof getSetting !== 'function' || !Array.isArray(keys)) return 0;
    if (stat('HKND/_migration/registrySourceDone') !== null) return 0;
    let adopted = 0;
    batch(() => {
      for (const key of keys) {
        if (typeof key !== 'string' || !key.trim()) continue;
        const path = settingsPathFor(key);
        if (!path) continue; // excluded (oversized) keys keep their legacy channel
        let value;
        try { value = getSetting(key); } catch (_) { continue; }
        if (value === undefined) continue;
        try {
          set(path, value, { source: 'legacy-adopt' });
          adopted += 1;
        } catch (err) {
          logWarn(`failed to adopt legacy setting '${key}' into ${path}`, err);
        }
      }
      set('HKND/_migration/registrySourceDone', Date.now(), { type: 'REG_QWORD', source: 'legacy-adopt' });
    });
    return adopted;
  }

  // settings → registry mirror. Idempotent; the engine dedupes writes whose
  // value did not change, so the mirror can never loop against the
  // settings shim's nova:reg:changed fan-out. KEPT for compatibility only —
  // since the registry became the source of truth, boot no longer attaches
  // it (the settings shim covers both directions); recovery tooling may
  // still use it.
  function attachSettingsMirror(settings, events) {
    ensureReady();
    if (state.value.mirrorAttached) return true;
    const bus = events || state.value.events;
    if (!settings || typeof settings.get !== 'function' || !bus || typeof bus.on !== 'function') return false;
    state.value.mirrorAttached = true;
    bus.on('settings:changed', (payload) => {
      const key = payload && payload.key;
      const path = SETTINGS_KEY_TO_PATH[key];
      if (!path || payload.value === undefined) return;
      try {
        set(path, payload.value, { source: 'settings-mirror' });
      } catch (err) {
        logWarn(`failed to mirror setting '${key}' into ${path}`, err);
      }
    });
    return true;
  }


const g = (typeof window !== 'undefined' ? window : globalThis);
g.RegistryBridgeKit = { ensureDefaults, migrateLegacySettings, adoptLegacySettings, attachSettingsMirror };

export { ensureDefaults, migrateLegacySettings, adoptLegacySettings, attachSettingsMirror };
