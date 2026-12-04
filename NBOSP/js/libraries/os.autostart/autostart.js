'use strict';

// os.autostart — configured app autostart.
//
// Extracted from js/core/core/boot.js (shared-JavaScript-to-NovaLib
// refactor, split map item 4): launchAutostartApps — every app on the
// registry boot list (HKNU/apps/boot via RegistryPrefs) that also holds
// the system:autostart grant, deferring to the unlock pass when a lock
// screen is up. The pending flag and the resume pass used to live in
// boot()'s closure; they moved here with identical semantics (only the
// resume closure read that flag). The orchestrator's boot() assigns
// Boot.launchAutostartApps / Boot.resumeAutostartAfterUnlock onto these
// globals at the exact point the flat file assigned its closure.

let autostartPendingUntilUnlock = false;

/**
 * Launch every app the user has opted into "start at boot" (the registry
 * boot list, HKNU/apps/boot via RegistryPrefs — App Manager's boot toggle
 * writes it) AND that separately holds the system:autostart grant.
 *
 * Both conditions matter and neither substitutes for the other:
 *  - the boot list (HKNU/apps/boot via RegistryPrefs) is the user's own
 *    preference ("open this for me"), stored per-app, not a security
 *    boundary — a malicious app can't get itself into this list, only the
 *    user's own App Manager toggle does.
 *  - system:autostart is the permission grant. An app the user asked to
 *    autostart still needs to actually hold the grant, same as any other
 *    permission — a boot-list entry is not itself authorization. This
 *    also protects against the boot list having been populated by some
 *    older/different mechanism before this permission existed; a stale
 *    boot-list entry alone is never enough to launch something.
 *
 * If boot reaches the lock screen, defer this pass until that same
 * session is unlocked rather than dropping the user's autostart choice.
 */
function launchAutostartApps(afterUnlock = false) {
  if (!afterUnlock && (OS.lockPin || OS.isLocked)) {
    autostartPendingUntilUnlock = true;
    return;
  }

  // Both lists are registry-backed (HKNU/apps/boot, HKNU/apps/disabled)
  // via RegistryPrefs — the legacy localStorage keys are adopted once.
  let bootAppIds;
  try {
    bootAppIds = (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.bootApps) ? RegistryPrefs.bootApps() : [];
  } catch {
    bootAppIds = [];
  }
  if (!Array.isArray(bootAppIds) || bootAppIds.length === 0) return;

  let disabled;
  try {
    disabled = (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.disabledApps) ? RegistryPrefs.disabledApps() : [];
  } catch {
    disabled = [];
  }

  let staleEntryRemoved = false;
  for (const appId of bootAppIds) {
    if (typeof appId !== 'string' || !appId) continue;
    if (disabled.includes(appId)) continue;
    if (!OS.apps[appId]) continue; // not installed (or not yet registered)

    const hasGrant = typeof AppPermissionManager !== 'undefined' &&
      AppPermissionManager.isGranted('system:autostart', appId);
    if (!hasGrant) {
      // The grant was revoked (Permissions section) or expired (30-day
      // unused-app sweep) since this app was added to the boot list.
      // Don't just skip silently forever — drop the stale entry so App
      // Manager's toggle reflects reality next time it's opened, instead
      // of showing "Starts at Boot" for something that will never
      // actually launch again without the user re-granting it.
      bootAppIds = bootAppIds.filter(id => id !== appId);
      staleEntryRemoved = true;
      continue;
    }

    try {
      WM.createWindow(appId);
      if (typeof EventLog !== 'undefined') {
        EventLog.log({ app: 'Boot', category: 'apps', severity: 'info', message: `Autostarted ${appId}`, data: { appId } });
      }
    } catch (err) {
      console.warn('[BOOT] Autostart failed for', appId, err);
    }
  }

  if (staleEntryRemoved) {
    try { if (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.setBootApps) RegistryPrefs.setBootApps(bootAppIds); } catch { /* quota */ }
  }
}

function resumeAutostartAfterUnlock() {
  if (!autostartPendingUntilUnlock) return;
  autostartPendingUntilUnlock = false;
  launchAutostartApps(true);
}

const g = (typeof window !== 'undefined' ? window : globalThis);
g.launchAutostartApps = launchAutostartApps;
g.resumeAutostartAfterUnlock = resumeAutostartAfterUnlock;

export { launchAutostartApps, resumeAutostartAfterUnlock };
