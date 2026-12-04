'use strict';

// os.boot-state — boot flags, storage helpers, and safe-mode/recovery state.
//
// Extracted verbatim from js/core/core/boot.js (shared-JavaScript-to-
// NovaLib refactor, split map item 4): KEYS, the localStorage Storage
// helpers, LEGACY_FLAG_KEYS and the BootState façade (delegating to
// RegistryBootState when the platform script loaded; the inline stand-in
// only matters when that script failed to load entirely). BOOT_TIMEOUT_MS
// and BOOT_THRESHOLD stay with the orchestrator that consumes them.
//
// The flat file kept these script-scoped consts private; the split installs
// them as globals (BootState / BootStorage / BootKeys) so the other boot
// libraries (installed-app-loading, revocation-recovery, home-launch,
// system-recovery, the orchestrator) can resolve them at their own load
// time exactly like the flat file's shared scope did.

const KEYS = Object.freeze({
  INSTALLED_APPS: 'nova_installed_apps',
  OS_VERSION    : 'novabyte_os_version',
});

// ── Storage Helpers ────────────────────────────────────────────────
const Storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  },
  set(key, value)        { localStorage.setItem(key, JSON.stringify(value)); },
  remove(key)            { localStorage.removeItem(key); },
  checkFlag(key)         { return localStorage.getItem(key) === '1'; },
  removeAll(...keys)     { for (let i = 0; i < keys.length; i++) localStorage.removeItem(keys[i]); },
};

// ── Boot-State Helper ──────────────────────────────────────────────
// Boot and recovery flags live in the NovaByte Registry
// (HKNS/system/boot/*) via RegistryBootState — loaded just above this
// file. localStorage remains the fail-soft fallback and the handoff
// channel init.js reads before boot() runs; the module keeps both
// strata in step. The inline stand-in only matters if the platform
// script failed to load entirely.
const LEGACY_FLAG_KEYS = {
  safeMode: 'nova_safe_mode',          forceRecovery: 'nova_force_recovery',
  manualRecovery: 'nova_manual_recovery', showRecovery: 'nova_show_recovery',
  attempts: 'nova_boot_attempts',      timeoutFlag: 'nova_boot_timeout_flag',
  homeLaunchPending: 'nova_home_launch_pending',
};
const BootState = (typeof RegistryBootState !== 'undefined') ? RegistryBootState : {
  flag(n)              { try { return localStorage.getItem(LEGACY_FLAG_KEYS[n]) === '1'; } catch { return false; } },
  setFlag(n, on)       { try { if (on) localStorage.setItem(LEGACY_FLAG_KEYS[n], '1'); else localStorage.removeItem(LEGACY_FLAG_KEYS[n]); } catch {} return false; },
  clearFlag(n)         { try { localStorage.removeItem(LEGACY_FLAG_KEYS[n]); } catch {} return false; },
  clearFlags(...n)     { for (const k of n) { try { localStorage.removeItem(LEGACY_FLAG_KEYS[k]); } catch {} } return false; },
  attempts()           { try { return JSON.parse(localStorage.getItem(LEGACY_FLAG_KEYS.attempts) || '[]'); } catch { return []; } },
  setAttempts(v)       { try { localStorage.setItem(LEGACY_FLAG_KEYS.attempts, JSON.stringify(v)); } catch {} return false; },
  timeoutFlag()        { try { return JSON.parse(localStorage.getItem(LEGACY_FLAG_KEYS.timeoutFlag) || 'null'); } catch { return null; } },
  setTimeoutFlag(v)    { try { localStorage.setItem(LEGACY_FLAG_KEYS.timeoutFlag, JSON.stringify(v)); } catch {} return false; },
  homeLaunchPending()  { try { return localStorage.getItem(LEGACY_FLAG_KEYS.homeLaunchPending); } catch { return null; } },
  setHomeLaunchPending(v) { try { localStorage.setItem(LEGACY_FLAG_KEYS.homeLaunchPending, v); } catch {} return false; },
  clearHomeLaunchPending() { try { localStorage.removeItem(LEGACY_FLAG_KEYS.homeLaunchPending); } catch {} return false; },
};

const g = (typeof window !== 'undefined' ? window : globalThis);
g.BootState = BootState;
g.BootStorage = Storage;
g.BootKeys = KEYS;

export { KEYS, Storage, LEGACY_FLAG_KEYS, BootState };
