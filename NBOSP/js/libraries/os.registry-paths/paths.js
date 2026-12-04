'use strict';

// os.registry-paths — registry path parsing, settings-path mapping, tables.
//
// Extracted verbatim from js/platform/core/nova-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 7): HIVES/HIVE_SET/
// HIVE_ALIASES/USER_HIVES/USER_DOC_RE, VALUE_TYPES/TYPE_SET/
// DEFAULT_VALUE_NAME, LIMITS, the settings key↔path tables and
// settingsPathFor/pathToSettingsKey, BOOT_DEFAULTS, regError, and parsePath
// (hive resolution incl. the HKCU alias and validation). ACL_RIGHTS lives
// with os.registry-acl; this entry exposes the tables through
// window.RegistryPathsKit for the rest of the engine.

  const HIVES = Object.freeze(['HKNS', 'HKNU', 'HKNA', 'HKND']);
  const HIVE_SET = new Set(HIVES);

  // Hive alias — HKCU is to HKNU what HKEY_CURRENT_USER is to a user hive.
  const HIVE_ALIASES = Object.freeze({ HKCU: 'HKNU' });

  // The three per-account hives. HKNS is and stays the machine hive, loaded
  // at boot exactly as today; HKNU/HKNA/HKND become MOUNTED hives — the
  // SessionManager mounts them from a per-account directory at login and
  // flushes them at logout or switch. Mounted documents carry the owner in
  // their storage name (user:<segment>:<HIVE>) and the storage adapter resolves
  // that to the per-account file layout, so every other storage surface of
  // the engine is untouched. Because HKCU was always an alias of HKNU and
  // every existing path string keeps its shape, no app-visible API changes.
  // The segment is the account's USERNAME (usernames allow dots); machines
  // that predate that layout keep their uid-keyed documents byte-for-byte —
  // the login-time layout upgrade moves the directories, not the engine.
  const USER_HIVES = Object.freeze(['HKNU', 'HKNA', 'HKND']);
  const USER_DOC_RE = /^user:([A-Za-z0-9][A-Za-z0-9._-]{0,127}):(HKNU|HKNA|HKND)$/;

  const VALUE_TYPES = Object.freeze([
    'REG_SZ', 'REG_EXPAND_SZ', 'REG_MULTI_SZ', 'REG_BOOL', 'REG_DWORD', 'REG_QWORD', 'REG_JSON', 'REG_BINARY',
  ]);
  const TYPE_SET = new Set(VALUE_TYPES);

  // Reserved value name every key implicitly owns (Windows "(Default)").
  const DEFAULT_VALUE_NAME = '(default)';
  const LIMITS = Object.freeze({
    MAX_DEPTH: 16,
    MAX_SEG_LENGTH: 64,
    MAX_NAME_LENGTH: 64,
    MAX_VALUE_BYTES: 256 * 1024,
    MAX_HIVE_BYTES: 2 * 1024 * 1024,
    MAX_NODES_PER_HIVE: 4096,
    HIVE_SCHEMA_VERSION: 1,
    MAX_IMPORT_VALUES: 2048,
    MAX_LINK_HOPS: 4,
    MAX_ACL_ENTRIES: 32,
    MAX_AUDIT_ENTRIES: 500,
    MAX_SNAPSHOTS_PER_HIVE: 3,
  });

  // OS.settings keys that live in the registry. Since the registry became
  // the source of truth for OS configuration (the settings shim in
  // platform/core/settings-shim.js writes OS.settings straight through to
  // these paths and hydrates its cache from them at boot), this table is the
  // canonical key ↔ path schema:
  //
  //   HKNS/shell/*    — machine look & feel seeded at boot (theme, accent,
  //                     wallpaper) — system writers only
  //   HKNS/system/*   — machine state (osVersion, devMode)
  //   HKNS/security/* — credentials and policy (lockPin, pinSalt, dev policy)
  //   HKNU/desktop/*  — per-user shell layout (dock pins)
  //   HKNU/shell/*    — per-user shell prefs (default apps)
  //   HKNU/settings/* — every other per-user preference (settingsPathFor
  //                     files unmapped keys here automatically)
  //
  // Custom wallpapers are deliberately absent (SETTINGS_EXCLUDED_KEYS): a
  // multi-megabyte data URL would blow the per-value size quota, so it keeps
  // riding the account-scoped legacy persistence channel.
  const SETTINGS_KEY_TO_PATH = Object.freeze({
    // mapped shell & desktop keys. 2026-11-15 redesign: theme, accent and
    // wallpaper are personal preferences — they ride the mounted HKNU hive
    // so each account configures its own look (legacy HKNS values are
    // migrated once by the settings shim on load).
    theme: 'HKNU/shell/theme',
    accentColor: 'HKNU/shell/accentColor',
    wallpaperId: 'HKNU/shell/wallpaper',
    lockWallpaperId: 'HKNU/shell/lockWallpaper',
    lockCustomWallpaperName: 'HKNU/shell/lockCustomWallpaperName',
    pinnedApps: 'HKNU/desktop/pins',
    defaultApps: 'HKNU/shell/defaultApps',
    // system (machine-scoped) keys
    osVersion: 'HKNS/system/osVersion',
    // 2026-11-15 redesign: Developer Mode is a per-user opt-in — each
    // account enables its own developer surface; the legacy machine-wide
    // HKNS/system location is migrated away by the settings shim.
    devMode: 'HKNU/settings/devMode',
    // security keys — the multi-user account redesign removed the client-side
    // credential keys from the settings map: lockPin, pinSalt and
    // biometricCredentialId now live in the server's users.db (scrypt rows
    // and WebAuthn descriptors), and the account record owns identity, so
    // `username` is gone too. The registry paths themselves are not migrated
    // away — the 3.0.2 → accounts migration deletes the legacy key values at
    // import time, and machines that never enable multi-user keep the
    // single-user behaviour byte-for-byte through the generic-area scan.
    bootPassword: 'HKNS/security/bootPassword',
    // 2026-11-15 redesign: root access is enabled per account (the root
    // broker still requires an admin session for actual privileged
    // operations, so this stays safe). Migrated from HKNS once.
    rootAccessEnabled: 'HKNU/security/rootAccessEnabled',
    prohibitWallpaperChange: 'HKNS/security/policy/prohibitWallpaperChange',
    // per-user preferences
    clockFormat: 'HKNU/settings/clockFormat',
    dateFormat: 'HKNU/settings/dateFormat',
    fontSize: 'HKNU/settings/fontSize',
    taskbarStyle: 'HKNU/settings/taskbarStyle',
    wallpaper: 'HKNU/settings/wallpaper',
    windowRadius: 'HKNU/settings/windowRadius',
    animSpeed: 'HKNU/settings/animSpeed',
    iconSize: 'HKNU/settings/iconSize',
    autoLock: 'HKNU/settings/autoLock',
    searchEngine: 'HKNU/settings/searchEngine',
    proxyUrl: 'HKNU/settings/proxyUrl',
    region: 'HKNU/settings/region',
    language: 'HKNU/settings/language',
    keyboardLayout: 'HKNU/settings/keyboardLayout',
    // 2026-11-15 redesign: the timezone is deliberately MACHINE-scoped —
    // one wall-clock for the whole machine (per-user legacy values are
    // adopted into the system key once, by the first account to log in
    // after the upgrade, then removed from the user hive).
    timezone: 'HKNS/system/timezone',
    // 2026-11-15: system-wide audio volume is a per-user preference.
    volume: 'HKNU/settings/volume',
    highContrast: 'HKNU/settings/highContrast',
    removeTransparency: 'HKNU/settings/removeTransparency',
    reduceMotion: 'HKNU/settings/reduceMotion',
    cursorSize: 'HKNU/settings/cursorSize',
    showTaskbarClock: 'HKNU/settings/showTaskbarClock',
    taskbarSize: 'HKNU/settings/taskbarSize',
    doNotDisturb: 'HKNU/settings/doNotDisturb',
    debugOverlayVisible: 'HKNU/settings/debugOverlayVisible',
    customWallpaperName: 'HKNU/settings/customWallpaperName',
  });
  const SETTINGS_PATH_TO_KEY = Object.freeze(
    Object.fromEntries(Object.entries(SETTINGS_KEY_TO_PATH).map(([key, path]) => [path, key]))
  );

  // Settings keys that never enter the registry (oversized payloads).
  const SETTINGS_EXCLUDED_KEYS = Object.freeze(new Set(['customWallpaper', 'lockCustomWallpaper']));

  // Path prefixes that map back to a settings key for the generic
  // HKNU/settings/* / HKNS/{settings,system,security[\/policy]}/* areas.
  // Longest prefixes first: 'HKNS/security/policy/' must win over
  // 'HKNS/security/'.
  const SETTINGS_PATH_PREFIXES = Object.freeze([
    'HKNU/settings/',
    'HKNS/settings/',
    'HKNS/system/',
    'HKNS/security/policy/',
    'HKNS/security/',
  ]);

  // Resolves a settings key to its registry path. Explicitly mapped keys
  // win; excluded keys return null (never stored in the registry); anything
  // else is treated as a per-user preference under HKNU/settings/. Path
  // separators inside the key are flattened so arbitrary runtime keys can
  // never escape the settings area.
  function settingsPathFor(key) {
    if (Object.prototype.hasOwnProperty.call(SETTINGS_KEY_TO_PATH, key)) {
      return SETTINGS_KEY_TO_PATH[key];
    }
    if (SETTINGS_EXCLUDED_KEYS.has(key)) return null;
    return 'HKNU/settings/' + String(key).replace(/[\\/]/g, '_');
  }

  // Inverse of settingsPathFor: maps a registry path back to the settings
  // key it drives, or null when the path is not settings-backed. Used by the
  // settings shim to sync external registry writes (NovaReg, reg CLI, app
  // IPC) into OS.settings and re-emit 'settings:changed'.
  function pathToSettingsKey(path) {
    if (Object.prototype.hasOwnProperty.call(SETTINGS_PATH_TO_KEY, path)) {
      return SETTINGS_PATH_TO_KEY[path];
    }
    if (typeof path !== 'string') return null;
    for (const prefix of SETTINGS_PATH_PREFIXES) {
      if (path.startsWith(prefix) && path.length > prefix.length) {
        return path.slice(prefix.length);
      }
    }
    return null;
  }

  // Seed-once defaults (merge-only: an existing value is never clobbered).
  const BOOT_DEFAULTS = Object.freeze({
    'HKNS/shell/theme': ['REG_SZ', 'nova-dark'],
    'HKNS/shell/accentColor': ['REG_SZ', '#58a6ff'],
    'HKNS/shell/wallpaper': ['REG_SZ', 'stock-blue'],
    'HKNS/security/policy/prohibitWallpaperChange': ['REG_BOOL', false],
    'HKNS/env/novaRoot': ['REG_SZ', '~/.config/novabyte'],
    'HKNU/desktop/pins': ['REG_JSON', []],
    'HKNU/shell/defaultApps': ['REG_JSON', {}],
  });

  const DEFAULT_VALUE_NAME_QUOTA_NOTE = 'value data exceeds the per-value size limit';
  // ── Errors ─────────────────────────────────────────────────────────────

  function regError(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  // ── Path handling ──────────────────────────────────────────────────────

  // Accepts '/' or '\' separators. The hive is case-insensitive (HKCU is an
  // alias for HKNU); segments are case-sensitive, trimmed, non-empty, may
  // not be '.'/'..', are capped at MAX_SEG_LENGTH, and a path is capped at
  // MAX_DEPTH segments.
  function parsePath(path) {
    if (typeof path !== 'string' || !path.trim()) {
      return { error: 'INVALID_ARGS', message: 'path is required' };
    }
    const parts = path.trim().split(/[/\\]+/);
    let hive = parts[0].toUpperCase();
    if (!HIVE_SET.has(hive)) {
      if (HIVE_ALIASES[hive]) hive = HIVE_ALIASES[hive];
      else return { error: 'INVALID_ARGS', message: `unknown hive '${parts[0]}' (expected one of ${HIVES.join(', ')}${Object.keys(HIVE_ALIASES).map((a) => `, ${a}`).join('')})` };
    }
    const segments = [];
    for (let i = 1; i < parts.length; i++) {
      const seg = parts[i].trim();
      if (!seg) return { error: 'INVALID_ARGS', message: 'path contains an empty segment' };
      if (seg === '.' || seg === '..') return { error: 'INVALID_ARGS', message: "path segments may not be '.' or '..'" };
      // SECURITY (2026-11-15 audit, finding M2): '__proto__' as a segment
      // resolves node.keys['__proto__'] to Object.prototype (truthy), landing
      // the walker on Object.prototype and crashing every later access with
      // a TypeError; as a VALUE name it invokes the __proto__ setter on
      // node.values and silently drops the entry (own-props-only JSON
      // persistence never sees it). 'constructor'/'prototype' similarly
      // collide with inherited properties or pollute builtins. All three
      // are rejected as segments — which covers key names AND value names,
      // since get/set/stat/delete/rename derive the value name from the
      // final path segment.
      if (seg === '__proto__' || seg === 'constructor' || seg === 'prototype') {
        return { error: 'INVALID_ARGS', message: `path segment '${seg}' is reserved` };
      }
      if (seg.length > LIMITS.MAX_SEG_LENGTH) {
        return { error: 'INVALID_ARGS', message: `path segment exceeds ${LIMITS.MAX_SEG_LENGTH} characters` };
      }
      segments.push(seg);
    }
    if (segments.length > LIMITS.MAX_DEPTH) {
      return { error: 'INVALID_ARGS', message: `path exceeds ${LIMITS.MAX_DEPTH} segments` };
    }
    return { hive, segments, path: hive + (segments.length ? '/' + segments.join('/') : '') };
  }


const g = (typeof window !== 'undefined' ? window : globalThis);
g.RegistryPathsKit = {
  HIVES, HIVE_SET, HIVE_ALIASES, USER_HIVES, USER_DOC_RE,
  VALUE_TYPES, TYPE_SET, DEFAULT_VALUE_NAME, DEFAULT_VALUE_NAME_QUOTA_NOTE, LIMITS,
  SETTINGS_KEY_TO_PATH, SETTINGS_PATH_TO_KEY, SETTINGS_EXCLUDED_KEYS, SETTINGS_PATH_PREFIXES,
  settingsPathFor, pathToSettingsKey, BOOT_DEFAULTS, regError, parsePath,
};

export { HIVES, HIVE_SET, HIVE_ALIASES, USER_HIVES, USER_DOC_RE, VALUE_TYPES, TYPE_SET, DEFAULT_VALUE_NAME, DEFAULT_VALUE_NAME_QUOTA_NOTE, LIMITS, SETTINGS_KEY_TO_PATH, SETTINGS_PATH_TO_KEY, SETTINGS_EXCLUDED_KEYS, SETTINGS_PATH_PREFIXES, settingsPathFor, pathToSettingsKey, BOOT_DEFAULTS, regError, parsePath };
