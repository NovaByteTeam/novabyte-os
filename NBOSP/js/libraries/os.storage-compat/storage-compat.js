'use strict';

// os.storage-compat — localStorage compatibility wrapper.
//
// Extracted verbatim from js/core/utils/base-utils.js.

const hasWindow = (typeof window !== 'undefined');

// Best-effort localStorage write. Operational storage failures (quota,
// private mode, disabled storage) are swallowed because the app must
// continue. Programmer errors (bad key, non-serialisable value) are
// rethrown so they surface during development. If the AppDirs persistence
// helper exists, it is invoked fire-and-forget so a slow sync never blocks
// the caller.
function lsSave(key, value) {
  const stored = typeof value === 'string' ? value : JSON.stringify(value);

  try {
    localStorage.setItem(key, stored);
  } catch (err) {
    const isStorageError = err instanceof DOMException && (
      err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.name === 'SecurityError'
    );
    if (isStorageError) {
      // Best-effort: log and continue. The app degrades gracefully when
      // persistence is unavailable.
      if (hasWindow && window.console && typeof window.console.warn === 'function') {
        console.warn('lsSave: storage unavailable (' + err.name + ') for key ' + key);
      }
      return;
    }
    throw err;
  }

  if (hasWindow && window.AppDirs && typeof window.AppDirs.syncKey === 'function') {
    try {
      const maybePromise = window.AppDirs.syncKey(key, value);
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => { /* sync is best-effort */ });
      }
    } catch (_) {
      // Synchronous failure setting up the sync — ignore.
    }
  }
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.lsSave = lsSave;
} else if (typeof globalThis !== 'undefined') {
  globalThis.lsSave = lsSave;
}

export { lsSave };
