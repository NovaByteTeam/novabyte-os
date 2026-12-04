'use strict';

// os.async — debounce/throttle timing utilities.
//
// Extracted verbatim from js/core/utils/base-utils.js.

const hasRAF = (typeof requestAnimationFrame === 'function');
const hasCAF = (typeof cancelAnimationFrame === 'function');

// Debounce fn by ms milliseconds. The returned function exposes .cancel()
// (drop pending call) and .flush() (fire pending call immediately) so
// callers can clean up on unmount or before navigation. Preserves `this`
// and arguments of the most recent invocation.
function debounce(fn, ms) {
  let timer = null;
  let pendingArgs = null;
  let pendingThis = null;

  function fire() {
    timer = null;
    const args = pendingArgs;
    const thisArg = pendingThis;
    pendingArgs = null;
    pendingThis = null;
    fn.apply(thisArg, args);
  }

  function debounced(...args) {
    pendingArgs = args;
    pendingThis = this;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(fire, ms);
  }

  debounced.cancel = function cancel() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pendingArgs = null;
    pendingThis = null;
  };

  debounced.flush = function flush() {
    if (timer !== null) {
      clearTimeout(timer);
      fire();
    }
  };

  return debounced;
}

// Throttle fn to one invocation per animation frame. Uses the latest
// arguments and `this` (the original used the first call's arguments,
// which gave stale scroll positions for scroll handlers). Exposes .cancel()
// to drop a pending frame. Falls back to setTimeout(16ms) when RAF is
// unavailable (SSR, jsdom).
function throttleRAF(fn) {
  const scheduleFrame = hasRAF ? requestAnimationFrame : (cb) => setTimeout(cb, 16);
  const cancelFrame = hasCAF ? cancelAnimationFrame : clearTimeout;

  let scheduledId = null;
  let pendingArgs = null;
  let pendingThis = null;

  function run() {
    scheduledId = null;
    const args = pendingArgs;
    const thisArg = pendingThis;
    pendingArgs = null;
    pendingThis = null;
    fn.apply(thisArg, args);
  }

  function throttled(...args) {
    pendingArgs = args;
    pendingThis = this;
    if (scheduledId !== null) return;
    scheduledId = scheduleFrame(run);
  }

  throttled.cancel = function cancel() {
    if (scheduledId !== null) {
      cancelFrame(scheduledId);
      scheduledId = null;
    }
    pendingArgs = null;
    pendingThis = null;
  };

  return throttled;
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.debounce = debounce;
  window.throttleRAF = throttleRAF;
} else if (typeof globalThis !== 'undefined') {
  globalThis.debounce = debounce;
  globalThis.throttleRAF = throttleRAF;
}

export { debounce, throttleRAF };
