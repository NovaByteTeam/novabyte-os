'use strict';

// os.boot-orchestrator — the ordered boot procedure and boot-success handling.
//
// Extracted verbatim from js/core/core/boot.js (shared-JavaScript-to-
// NovaLib refactor, split map item 4): BOOT_TIMEOUT_MS, BOOT_THRESHOLD,
// setCSSVars, the Boot object (hooks, DOM caching, watchdog, registry
// bootstrap, subsystem init, settings/theme/version stages, services
// start), and boot() — the ordered procedure with attempt tracking,
// markBootSuccess, and the freeze of hooks at the end.
//
// Documented edits (behavior-preserving):
//  - startServices' inline clock block now calls startShellClock() from
//    os.shell-clock at the same point.
//  - boot()'s autostartPendingUntilUnlock flag and resume closure moved to
//    os.autostart; boot() assigns the globals onto Boot exactly where the
//    flat file assigned its closure.
//  - The load-time placeholders Boot.launchAutostartApps/resumeAutostart
//    and the Object.defineProperty getters ('startConfiguredHomeApp' from
//    os.home-launch, 'reloadUserNovaApps' from os.installed-app-loading)
//    run at THIS entry's load time — the flat file ran them after
//    creating Boot in the same script, i.e. after Boot existed.
//
// Cross-library calls resolve through the installed globals (const-bound
// here at load time; every provider entry loads earlier in tag order).

const BootState = (typeof window !== 'undefined' ? window : globalThis).BootState;
const startShellClock = (typeof window !== 'undefined' ? window : globalThis).startShellClock;
const triggerRecovery = (typeof window !== 'undefined' ? window : globalThis).triggerRecovery;
const requestSystemRecovery = (typeof window !== 'undefined' ? window : globalThis).requestSystemRecovery;
const consumeSafeModeFile = (typeof window !== 'undefined' ? window : globalThis).consumeSafeModeFile;
const reconcileBundledNovaApps = (typeof window !== 'undefined' ? window : globalThis).reconcileBundledNovaApps;
const loadInstalledNovaApps = (typeof window !== 'undefined' ? window : globalThis).loadInstalledNovaApps;
const reloadUserNovaApps = (typeof window !== 'undefined' ? window : globalThis).reloadUserNovaApps;
const startConfiguredHomeApp = (typeof window !== 'undefined' ? window : globalThis).startConfiguredHomeApp;
const launchAutostartApps = (typeof window !== 'undefined' ? window : globalThis).launchAutostartApps;
const resumeAutostartAfterUnlock = (typeof window !== 'undefined' ? window : globalThis).resumeAutostartAfterUnlock;

const BOOT_TIMEOUT_MS = 15000;
const BOOT_THRESHOLD  = 5;

// ── CSS Custom Property Batch Helper ──────────────────────────────
function setCSSVars(style, pairs) {
  for (let i = 0; i < pairs.length; i++) style.setProperty(pairs[i][0], pairs[i][1]);
}

// ── Boot Namespace ─────────────────────────────────────────────────
/**
 * Boot lifecycle manager. Works out of the box with zero configuration.
 * Extend via Boot.hooks without touching core code.
 *
 * Each public stage method is independently overridable:
 * @example
 * // Override wallpaper logic for a custom fork
 * Boot.applyWallpaper = (sGet) => { myDesktop.setWallpaper(sGet('wallpaperId')); };
 *
 * // Hook into the lifecycle
 * Boot.hooks.before.push(() => analytics.track('boot_start'));
 * Boot.hooks.after.push(() => myPlugin.init());
 * Boot.hooks.onError.push((err, stage) => Sentry.captureException(err, { stage }));
 */
const Boot = {

  /**
   * Lifecycle hooks. Push functions onto these arrays before boot() runs.
   *
   * - `before`  : fires before subsystem init, after recovery check
   * - `after`   : fires after the desktop or lock screen is shown
   * - `onError` : fires if a boot stage throws — receives (error, stageName)
   */
  hooks: {
    before : [],
    after  : [],
    onError: [],
  },

  /**
   * Cached DOM references. Available after boot() begins.
   * Access via Boot._dom inside hooks if needed.
   * @type {{ bootScreen, desktop, taskbar, timeEl, dateEl, vPill, rootStyle, rootClasses }|null}
   */
  _dom: null,

  /** @private Fire all hooks registered under `name`. Never throws — errors are logged. */
  _runHooks(name, ...args) {
    for (const fn of Boot.hooks[name]) {
      try { fn(...args); }
      catch (e) { console.error(`[Boot] Hook "${name}" threw:`, e); }
    }
  },

  /** @private Cache all boot-relevant DOM references once at boot start. */
  _cacheDom() {
    Boot._dom = {
      bootScreen : document.getElementById('boot-screen'),
      desktop    : document.getElementById('desktop'),
      taskbar    : document.getElementById('taskbar'),
      timeEl     : document.getElementById('tray-time'),
      dateEl     : document.getElementById('tray-date'),
      vPill      : document.getElementById('boot-version-pill'),
      rootStyle  : document.documentElement.style,
      rootClasses: document.documentElement.classList,
    };
  },

  _markRuntimeReady() {
    window.__NB_RUNTIME ||= { os: 'NovaByte', layer: 'nbosp' };
    window.__NB_RUNTIME.ready = true;
  },

  async ensureLiveInstallerShortcut() {
    if (typeof process === 'undefined' || process.platform !== 'linux') return false;
    const commandLine = require('fs').readFileSync('/proc/cmdline', 'utf8');
    if (/(?:^|\s)root=/.test(commandLine)) return false;
    const desktop = FS.specialFolders?.desktop;
    if (!desktop) return false;
    const shortcuts = FS.listDir(desktop).filter(file => {
      if (!file.name.endsWith('.lnk')) return false;
      try {
        return JSON.parse(file.content?.toString?.() || file.content || '{}')?.target === 'com.nbosp.install';
      } catch {
        return false;
      }
    });
    if (window.__novaInstallCompleted) {
      for (const file of shortcuts) await FS.permanentDelete(file.id);
      return false;
    }
    const alreadyPinned = shortcuts.length > 0;
    if (!alreadyPinned) {
      await FS.createFile(desktop, 'Install NovaByte.lnk', JSON.stringify({
        target: 'com.nbosp.install',
        type: 'app-shortcut',
        icon: 'hard-drive'
      }), 'application/x-app-shortcut');
    }
    return true;
  },

  /**
   * @private
   * Set up the stuck-boot watchdog timer. //TODO: I might remove watchdog entirely or at least improve it; it doesn't work reliably, such as not even syntax error refreshes 2 times.
   * @returns {{ complete: Function }} Call complete() when boot finishes normally.
   */
  _setupWatchdog(bootStartTime, uaShort) {
    BootState.setTimeoutFlag({ start: bootStartTime, completed: false });

    const id = setTimeout(() => {
      const td = BootState.timeoutFlag() || {};
      if (!td.completed) {
        console.error('[BOOT] Stuck — timeout detected');
        BootState.setTimeoutFlag({ start: bootStartTime, completed: false, stuck: true });
        BootState.setFlag('forceRecovery', true);
        BootState.setAttempts([
          { ts: bootStartTime + BOOT_TIMEOUT_MS - 2000, reason: 'boot_timeout_1', ua: uaShort },
          { ts: bootStartTime + BOOT_TIMEOUT_MS,        reason: 'boot_timeout_2', ua: uaShort },
        ]);
        location.reload();
      }
    }, BOOT_TIMEOUT_MS);

    return {
      complete() {
        clearTimeout(id);
        const td = BootState.timeoutFlag() || {};
        td.completed = true;
        BootState.setTimeoutFlag(td);
        BootState.clearFlag('forceRecovery');
      },
    };
  },

  /**
   * @private
   * The engine instance opened for this session, or null. boot() opens it
   * at step 0 — before the watchdog and recovery routing consume the
   * HKNS/system/boot flags — and initSubsystems reuses it, because the
   * engine's init() is not idempotent (it resets the audit ring and
   * re-snapshots the hives).
   * @type {Object|null}
   */
  _registry: null,

  /**
   * @private
   * Initialize the NovaByte Registry exactly once per session.
   * @returns {Object|null} the engine, or null when unavailable
   */
  ensureRegistry() {
    if (Boot._registry) return Boot._registry;
    Boot._registry = Boot.initNovaRegistry();
    return Boot._registry;
  },

  // (The web-build prefs.json mirror was removed: OS.settings persists
  // through the NovaByte Registry now — see settings-shim.js — so a second
  // copy of every setting in the app's shared_prefs would just be a stale
  // shadow of the truth.)

  // ── Public Stage Methods ───────────────────────────────────────
  // Override any of these on the Boot object before boot() is called.
  // Each receives a bound settings getter (sGet) where settings are needed.

  /**
   * Initialize OS workers and all filesystem subsystems in parallel.
   * Throws on failure — caller routes to recovery.
   *
   * @param {boolean} isSafeMode
   */
   async initSubsystems(isSafeMode) {
     const linuxNative = typeof process !== 'undefined' && process.platform === 'linux';
     let migrateLegacyStorage = false;
    if (linuxNative) {
      const path = require('path');
      const home = require('os').homedir();
      migrateLegacyStorage =
        !require('fs').existsSync(path.join(home, '.local', 'share', 'novabyte', 'migration', 'vfs-imported')) ||
        !require('fs').existsSync(path.join(home, '.config', 'novabyte', 'settings.json'));
    }
    if (!linuxNative || migrateLegacyStorage) {
      OS.workers.fs = createWorker(FS_WORKER_CODE, 'fs');
      await OS.workers.fs.call('init');
      const userScope = window.NovaUserScope;
      const legacyOwnerUid = userScope?.enabled?.() ? userScope.legacyOwnerUid?.() : '';
      if (legacyOwnerUid) {
        const stamped = await OS.workers.fs.call('stampOwner', legacyOwnerUid);
        if (!stamped || typeof stamped.stamped !== 'number') {
          throw new Error('Legacy filesystem ownership migration returned an invalid result');
        }
        if (stamped.stamped > 0) {
          console.info(`[BOOT] Stamped ${stamped.stamped} legacy filesystem rows to the owner`);
        }
      }
    }
    OS.workers.search = createWorker(SEARCH_WORKER_CODE, 'search');
    OS.workers.crypto = createWorker(CRYPTO_WORKER_CODE, 'crypto');

    // The NovaByte Registry is the configuration source of truth: open the
    // hives and attach the settings shim BEFORE OS.settings.load(), so the
    // settings cache hydrates from the registry and the legacy settings
    // store is adopted exactly once. Fail-soft — when the registry is
    // unavailable the shim never attaches and OS.settings keeps its
    // original behaviour; when Safe Mode asks for a throwaway session the
    // shim's volatile flag keeps every change out of persistence.
    const reg = Boot.ensureRegistry();
    if (reg && window.NovaSettingsShim) window.NovaSettingsShim.attach(OS, reg);
    OS.settings.volatile = isSafeMode === true;

    await OS.settings.load().then(() => {
      if (isSafeMode && typeof OS.settings.applySafeModeDefaults === 'function') {
        OS.settings.applySafeModeDefaults();
      }
    });

    // NovaI18n: the com.nbosp.localisation service registered its language
    // catalogues before boot() started — activate the persisted language
    // now, BEFORE any shell surface (taskbar, lock screen, OOBE wizard)
    // renders, so the whole shell comes up already localised. Fail-soft: a
    // broken localisation stack degrades to English, never blocks boot.
    try {
      await window.NovaI18n?.init?.();
    } catch (i18nError) {
      console.error('[BOOT] Localisation init failed:', i18nError);
    }

    await window.OPFS?.init?.();
    await FS.init();
    await window.AppDirs?.bootstrap?.();
    if (linuxNative && !window.NovaUserScope?.enabled?.()) {
      try { await Boot.ensureLiveInstallerShortcut(); }
      catch (error) { console.warn('[BOOT] Could not pin Install NovaByte to the live desktop:', error); }
    }
    if (linuxNative && OS.workers.fs) {
      OS.workers.fs.terminate?.();
      OS.workers.fs = null;
    }

    Boot._markRuntimeReady();
  },

  migrateLegacyAppIds() {
    const aliases = window.NovaAppIdAliases;
    if (typeof aliases?.migratePersistentReferences !== 'function') return false;
    const changed = aliases.migratePersistentReferences(OS.settings, localStorage);
    if (changed) console.info('[BOOT] Migrated legacy built-in app IDs');
    return changed;
  },

  /**
   * Apply core OS variables from settings.
   * @returns {Function} sGet — bound OS.settings.get, reused by subsequent stages.
   */
  applyOSVars() {
    const sGet     = OS.settings.get.bind(OS.settings);
    OS.username    = sGet('username')  || 'user';
    OS.idleTimeout = (parseInt(sGet('autoLock')) || 10) * 60000;
    OS.lockPin     = sGet('lockPin')   || null;
    // Do Not Disturb (Settings > Notifications). Only suppresses toasts —
    // panel entries and unread badges still land, matching the runtime
    // semantics in notifications/service.js.
    OS.dnd         = sGet('doNotDisturb') === true;
    return sGet;
  },

  /**
   * Apply theme, accent colour, and all CSS custom properties in one pass.
   * @param {Function} sGet
   */
  applyThemeAndVars(sGet) {
    const { rootStyle } = Boot._dom;

    applyTheme(sGet('theme') || 'nova-dark');

    const accent = sGet('accentColor');
    if (accent) {
      setCSSVars(rootStyle, [
        ['--accent',       accent],
        ['--accent-hover', accent + 'dd'],
        ['--accent-muted', accent + '22'],
      ]);
    }

    const cssBatch   = [];
    if (sGet('reduceMotion')) cssBatch.push(['--anim-speed', '0.001']);
    if (cssBatch.length) setCSSVars(rootStyle, cssBatch);
  },

  /**
   * Apply desktop wallpaper — custom image or a named preset.
   * @param {Function} sGet
   */
  applyWallpaper(sGet) {
    return window.WallpaperService?.apply(sGet) ?? false;
  },

  /**
   * Load the NovaByte Registry before anything reads or writes config:
   * open the hives and seed-once the boot defaults. Called from
   * initSubsystems ahead of OS.settings.load() — the settings shim (when
   * present) attaches right after and turns OS.settings into a registry
   * client that also adopts the legacy settings store exactly once. Every
   * step is fail-soft — a missing or broken registry must never block
   * boot; the shell simply keeps the legacy settings behaviour.
   * @returns {Object|null} the engine, or null when unavailable
   */
  initNovaRegistry() {
    const reg = window.NovaRegistry;
    if (!reg || typeof reg.init !== 'function') return null;
    try {
      reg.init({ settings: OS.settings, events: OS.events, logger: OS.logger });
      const seeded = reg.ensureDefaults(reg.BOOT_DEFAULTS);
      if (seeded > 0) console.info(`[BOOT] NovaByte Registry seeded ${seeded} default value(s)`);
      return reg;
    } catch (err) {
      console.warn('[BOOT] NovaByte Registry unavailable:', err);
      return null;
    }
  },

  /**
   * Apply accessibility settings: high contrast and reduce motion.
   * @param {Function} sGet
   */
  applyAccessibility(sGet) {
    const { rootClasses } = Boot._dom;
    const highContrast = !!sGet('highContrast');
    const removeTransparency = !!sGet('removeTransparency');
    const reduceMotion = !!sGet('reduceMotion');

    // This function is called both at boot and from settings:changed. It must
    // be symmetric: the previous version only ever added accessibility
    // classes, so turning a setting back off had no effect until a full reload.
    rootClasses.toggle('no-glass', highContrast);
    rootClasses.toggle('no-transparency', removeTransparency);
    rootClasses.toggle('reduce-motion', reduceMotion);

    const wpEl = document.getElementById('wallpaper');
    if (wpEl) wpEl.style.animation = reduceMotion ? 'none' : '';
  },

  /**
   * Apply cursor size scaling to desktop icons via an injected style tag.
   * @param {Function} sGet
   */
  applyCursorSize(sGet) {
    return window.configureLauncherCursorSize?.(sGet);
  },


  /**
   * Sync OS version between the registry value, runtime identity, and localStorage.
   * @param {Function} sGet
   */
  syncVersion(sGet) {
    const { vPill } = Boot._dom;
    const codeVersion = Boot._codeVersion ?? (Boot._codeVersion = OS.version);
    const storedVersion = sGet('osVersion');
    const version = typeof storedVersion === 'string' && storedVersion.trim()
      ? storedVersion.trim()
      : codeVersion;
    OS.version = version;
    if (storedVersion !== version) OS.settings.set('osVersion', version);
    try { localStorage.setItem(KEYS.OS_VERSION, version); } catch (_) {}
    if (vPill) vPill.textContent = 'VERSION ' + version;

    if (!Boot._versionListenerWired && OS.events?.on) {
      Boot._versionListenerWired = true;
      OS.events.on('nova:reg:changed', (event) => {
        if (event?.path !== 'HKNS/system/osVersion') return;
        const nextVersion = event.type === null
          ? codeVersion
          : typeof event.value === 'string' ? event.value.trim() : null;
        if (nextVersion && nextVersion.length <= 64 && nextVersion !== OS.version) {
          OS.version = nextVersion;
          try { localStorage.setItem(KEYS.OS_VERSION, nextVersion); } catch (_) {}
          if (Boot._dom?.vPill) Boot._dom.vPill.textContent = 'VERSION ' + nextVersion;
          document.querySelectorAll('[data-os-version]').forEach((el) => {
            el.textContent = `${el.dataset.osVersionPrefix || ''}${nextVersion}`;
          });
          OS.events.emit?.('os:version:changed', nextVersion);
        }
      });
    }
  },

  /**
   * Configure taskbar position, orientation, size, and auto-hide proximity detection.
   * @param {Function} sGet
   */
  configureTaskbar(sGet) {
    return window.configureLauncherTaskbar?.(sGet);
  },


  /**
   * Initialize the global screen reader announcement helper (window.SR).
   */
  initScreenReader() {
    window.SR = {
      announce(msg) {
        let el = document.getElementById('sr-announcer');
        if (!el) {
          el = document.createElement('div');
          el.id = 'sr-announcer';
          el.setAttribute('aria-live',   'polite');
          el.setAttribute('aria-atomic', 'true');
          el.style.cssText = 'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';
          document.body.appendChild(el);
        }
        el.textContent = '';
        requestAnimationFrame(() => { el.textContent = msg; });
      },
    };
  },

  /**
   * Start the window manager, notification badge, and taskbar clock.
   */
  startServices() {
    WM.init();
    if (typeof updateNotificationBadge === 'function') updateNotificationBadge();

  startShellClock(); // os.shell-clock owns the clock interval
  },
};

// ── Main Boot Entry Point ──────────────────────────────────────────
/**
 * Main boot sequence. Called once on page load by the HTML entry point.
 * Extend via Boot.hooks — do not call this manually.
 */
async function boot() {
  Boot._cacheDom();
  const { bootScreen } = Boot._dom;
  const bootStartTime  = Date.now();
  const uaShort        = navigator.userAgent.slice(0, 80);

  // 0. Registry ───────────────────────────────────────────
  // Open the hives BEFORE the watchdog and recovery routing: the boot
  // flags both consume live in HKNS/system/boot now, so the engine has
  // to be up first. Fail-soft — when the registry is unavailable the
  // flags fall back to their legacy localStorage keys via BootState.
  Boot.ensureRegistry();

  // 0.5 Multi-user migration ───────────────────────────────────────
  // The one-time 3.0.2 → accounts migration runs BEFORE any hive is
  // mounted for a user and BEFORE the storage schemas stamp owners, so
  // every legacy byte is stamped to the owner it belongs to. Idempotent
  // behind the HKNS/system/migration/v1 marker; multi-user disabled ⇒
  // no-op, byte-identical single-user boot.
  if (typeof MultiUserMigration !== 'undefined' && MultiUserMigration?.run) {
    try {
      await MultiUserMigration.run();
    } catch (e) {
      console.error('[BOOT] Multi-user migration failed — continuing single-user:', e);
    }
  }

  // 1. Watchdog ────────────────────────────────────────────────────
  const forceRecovery = BootState.flag('forceRecovery');
  const watchdog      = Boot._setupWatchdog(bootStartTime, uaShort);

  // 2. Recovery Routing ────────────────────────────────────────────
  const isManualRecovery = BootState.flag('manualRecovery') || BootState.flag('showRecovery');
  if (isManualRecovery || forceRecovery) {
    BootState.clearFlags('manualRecovery', 'showRecovery', 'forceRecovery');
    requestSystemRecovery(forceRecovery ? 'boot_failure' : 'manual');
    watchdog.complete();
    return;
  }

  // 3. Attempt Tracking ────────────────────────────────────────────
  const priorAttempts = BootState.attempts();
  const safeModeFlag = BootState.flag('safeMode');
  const safeModeFile = consumeSafeModeFile();
  const isSafeMode = safeModeFlag || safeModeFile;

  if (priorAttempts.length >= BOOT_THRESHOLD && !isSafeMode) {
    requestSystemRecovery('repeated_boot_failure');
    watchdog.complete();
    return;
  }

  // Track this attempt — cleared immediately on subsystem success (not at end of boot)
  // so that rapid dev restarts don't accumulate toward the threshold.
  priorAttempts.push({ ts: Date.now(), ua: uaShort });
  if (priorAttempts.length > 10) priorAttempts.shift();
  BootState.setAttempts(priorAttempts);

  function markBootSuccess() {
    BootState.clearFlags('attempts', 'forceRecovery');
    watchdog.complete();
    document.body.classList.add('os-booted');
  }

  // 4. Safe Mode ───────────────────────────────────────────────────
  if (isSafeMode) {
    BootState.clearFlag('safeMode');
    document.getElementById('safe-mode-banner').style.display = 'block';
    OS._safeModeActive = true;
  }

  // 5. Pre-boot Hooks ──────────────────────────────────────────────
  Boot._runHooks('before');

  // 6. Subsystems ──────────────────────────────────────────────────
  try {
    await Boot.initSubsystems(isSafeMode);
  } catch (e) {
    console.error('[BOOT] Subsystem init failed at stage "initSubsystems":', e);
    Boot._runHooks('onError', e, 'initSubsystems');
    triggerRecovery('worker_init_failed');
    return;
  }

  Boot.migrateLegacyAppIds();

  // Subsystems initialised cleanly — this is not a crash loop. Clear attempts now
  // so a subsequent fast restart doesn't accumulate toward the threshold.
  BootState.clearFlag('attempts');

  // 7. Settings & UI ───────────────────────────────────────────────
  // OS.settings is registry-backed by now (initSubsystems opened the hives
  // and attached the settings shim before load()), so a plain read already
  // serves the live registry value — the entire desktop runs off the
  // NovaByte Registry, and NovaReg edits apply live through the shim's
  // change fan-out.
  const sGet = Boot.applyOSVars();
  Boot.applyThemeAndVars(sGet);
  Boot.applyWallpaper(sGet);
  Boot.applyAccessibility(sGet);
  Boot.applyCursorSize(sGet);
  Boot.syncVersion(sGet);
  Boot.configureTaskbar(sGet);
  Boot.initScreenReader();
  Boot.startServices();

  // 8. NovaApp Reconciliation ─────────────────────────────────────
  // Bundled system packages are source-of-truth content. Reconcile and
  // hydrate them BEFORE the desktop becomes launchable so a stale persisted
  // AppRegistry record can never win the race and launch an older package.
  try {
    await reconcileBundledNovaApps();
    await loadInstalledNovaApps();
  } catch (e) {
    console.error('[BOOT] Failed to reconcile/load Nova apps:', e);
  }

  for (const legacyId of ['com.nbosp.quill', 'com.nbosp.shell', 'com.nbosp.vault']) {
    try {
      if (typeof AppRegistry !== 'undefined' && AppRegistry.getApp?.(legacyId)) {
        await AppRegistry.uninstallApp(legacyId, { force: true });
      }
    } catch (error) {
      console.warn('[BOOT] Failed to remove stale legacy app registration', legacyId, error);
    }
  }

  // Multi-user login gate: while no account session is live, the desktop
  // is NOT brought up — the login picker (or first-boot wizard) is the
  // surface, and the SessionManager mounts the desktop per account after
  // authentication. Single-user machines skip this branch entirely.
  const multiUserGateActive = typeof NovaUserScope !== 'undefined' &&
    NovaUserScope?.enabled?.() &&
    !(typeof SessionManager !== 'undefined' && SessionManager.active?.());

  // Publish the closure-scoped autostart pass for the SessionManager's
  // per-account mount sequence.
  Boot.launchAutostartApps = launchAutostartApps;
  // os.autostart owns the pending flag and the resume pass (identical
  // semantics to the flat file's boot() closure).
  Boot.resumeAutostartAfterUnlock = resumeAutostartAfterUnlock;

  if (!multiUserGateActive) {
    try {
      await startConfiguredHomeApp();
    } catch (e) {
      console.error('[BOOT] Failed to start the trusted launcher in the OS page:', e);
    }

    if (typeof WM !== 'undefined' && typeof WM.updateTaskbar === 'function') WM.updateTaskbar();
    if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
    if (typeof renderLaunchpad === 'function') renderLaunchpad();
    // The launcher DOM is injected fresh above — re-run the static-DOM
    // localisation pass so data-i18n marked nodes (search placeholder,
    // taskbar/launchpad aria labels) pick up the active language.
    window.NovaI18n?.applyStaticDom?.();

    // Apps are now guaranteed to reflect the current bundled package contents.
    launchAutostartApps();
  } else if (typeof WM !== 'undefined' && typeof WM.updateTaskbar === 'function') {
    WM.updateTaskbar();
  }

  if (typeof AppScheduler !== 'undefined') {
    AppScheduler.start();
  }

  // 9. Finalize ────────────────────────────────────────────────────
  bootScreen.classList.add('fade-out');

  await new Promise(r => setTimeout(r, 400));
  bootScreen.style.display = 'none';
  markBootSuccess();
  WM.updateTaskbar();

  if (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.()) {
    // Multi-user: the login picker (or first-boot setup wizard when
    // users.db is empty) is the gate at every cold boot — the lock screen
    // service owns the surface, the SessionManager owns the verbs.
    try {
      await window.LockScreenService?.showLoginPicker?.();
    } catch (e) {
      console.error('[BOOT] Login picker failed to present:', e);
    }
  } else if (OS.lockPin) {
    window.LockScreenService.lockScreen();
  } else {
    renderDesktopIcons();
  }

  // 10. Post-boot Hooks ────────────────────────────────────────────
  Boot._runHooks('after');

  // 11. Developer Mode / Debug Overlay ───────────────────────────
  if (OS.settings.get('devMode')) {
    const overlayPref = OS.settings.get('debugOverlayVisible');
    if (overlayPref !== false && window.DebugOverlay) {
      window.DebugOverlay.enable();
    }
  }

  // Freeze hooks to prevent post-boot tampering. Any script that tries to push
  // onto Boot.hooks after this point will receive a TypeError.
  try {
    Object.freeze(Boot.hooks.before);
    Object.freeze(Boot.hooks.after);
    Object.freeze(Boot.hooks.onError);
    Object.freeze(Boot.hooks);
  } catch (e) { /* non-fatal */ }
}

// ── Global Exports ─────────────────────────────────────────────────
window.boot = boot;
window.Boot = Boot; // expose namespace so plugins/forks can hook in

// Per-account desktop helpers: the SessionManager re-runs these after a
// login (mount sequence) so each account gets its launcher, desktop icons
// and autostart pass under its own mounted HKNU. Assigned inside boot()
// as well (launchAutostartApps is the os.autostart global), so this stays
// valid whether or not boot() has run yet.
Object.defineProperty(Boot, 'startConfiguredHomeApp', {
  get: () => startConfiguredHomeApp,
  configurable: true,
});
Boot.launchAutostartApps = () => {}; // replaced by boot() with the global
Boot.resumeAutostartAfterUnlock = () => {};
Object.defineProperty(Boot, 'reloadUserNovaApps', {
  get: () => reloadUserNovaApps,
  configurable: true,
});

export { Boot, boot, setCSSVars, BOOT_TIMEOUT_MS, BOOT_THRESHOLD };
