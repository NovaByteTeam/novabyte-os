'use strict';

// os.system-recovery — recovery triggers and safe-mode file handling.
//
// Extracted verbatim from js/core/core/boot.js (shared-JavaScript-to-
// NovaLib refactor, split map item 4): triggerRecovery (attempt tracking +
// the 2-failure escalation), the boot-time window 'error' listener that
// routes syntax errors into recovery (still installed at LOAD time, exactly
// like the flat file did), requestSystemRecovery (the NovaRecovery handoff
// init.js owns), and consumeSafeModeFile (recovery's "Start in safe mode"
// marker file, folded into the normal safe-mode flag).
//
// BootState resolves through the installed global from os.boot-state.

const BootState = (typeof window !== 'undefined' ? window : globalThis).BootState;

// RECOVERY MODE

function triggerRecovery(reason) {
  if (document.body.classList.contains('os-booted')) return false;

  const attempts = BootState.attempts();
  attempts.push({ ts: Date.now(), reason: reason || 'unknown', ua: navigator.userAgent.slice(0, 80) });
  if (attempts.length > 10) attempts.shift();
  BootState.setAttempts(attempts);

  window.EventLog?.log?.({
    app: 'System', category: 'system', severity: 'error',
    message: `Boot failure detected: ${reason || 'unknown'} (attempt ${attempts.length})`,
    data: { reason, attemptCount: attempts.length }
  });

  if (attempts.length >= 2) {
    requestSystemRecovery(reason);
    return true;
  }
  return false;
}

// Listen for syntax errors during boot and route to recovery. Errors from
// scripts under /js/apps/ are skipped — those are loaded lazily and a single
// broken app shouldn't put the whole OS into recovery.
window.addEventListener('error', (e) => {
  if (document.body.classList.contains('os-booted')) return;
  const msg = e.message || '';
  if (!msg.includes('SyntaxError') && !msg.includes('Unexpected token')) return;

  const target = e.target;
  const src = target?.src || e.filename || '';
  if (src.includes('/js/apps/') || src.includes('\\js\\apps\\')) {
    console.warn('[Boot] App syntax error skipped from recovery:', src, msg);
    return;
  }
  console.error('[BOOT] Syntax error detected:', msg);
  triggerRecovery('syntax_error: ' + msg.slice(0, 100));
});

// Recovery is the Linux environment (/usr/sbin/nbosp-recovery). init.js owns
// the handoff (NovaRecovery.request) because it has to work even when this
// file is the one that failed to parse; boot() only decides when to call it.
const SAFE_MODE_FILE = '/home/nbosp/.config/novabyte/safe-mode';

function requestSystemRecovery(reason) {
  BootState.clearFlags('manualRecovery', 'showRecovery', 'forceRecovery', 'attempts');
  if (!window.NovaRecovery) {
    console.error('[BOOT] NovaRecovery missing; init.js did not load');
    return;
  }
  window.NovaRecovery.request(reason);
}

// recovery's "Start in safe mode" runs before the desktop exists, so all it
// can do is leave a file behind. Fold it into the normal safe-mode flag here.
function consumeSafeModeFile() {
  if (!window.NovaRecovery?.isAvailable()) return false;
  const fs = require('fs');
  if (!fs.existsSync(SAFE_MODE_FILE)) return false;
  try { fs.unlinkSync(SAFE_MODE_FILE); } catch { /* read-only profile: still honour it this boot */ }
  return true;
}

const g = (typeof window !== 'undefined' ? window : globalThis);
g.triggerRecovery = triggerRecovery;
g.requestSystemRecovery = requestSystemRecovery;
g.consumeSafeModeFile = consumeSafeModeFile;

export { triggerRecovery, requestSystemRecovery, consumeSafeModeFile, SAFE_MODE_FILE };
