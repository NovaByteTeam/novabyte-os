'use strict';

// os.shell-clock — the taskbar clock update interval.
//
// Extracted from js/core/core/boot.js (shared-JavaScript-to-NovaLib
// refactor, split map item 4): the updateClock closure startServices used
// to install — one immediate update plus the 1s interval, formatting
// through the os.date-time-format globals (formatTime/formatDate). The
// orchestrator's startServices() calls startShellClock() at exactly the
// point the inline block used to run, so listener installation timing is
// unchanged.
//
// Boot._dom is resolved at CALL time (the orchestrator creates Boot after
// this entry loads; the flat file had both in one scope).

function startShellClock() {
  const { timeEl, dateEl } = (typeof window !== 'undefined' ? window : globalThis).Boot._dom;
  function updateClock() {
    const now = new Date();
    if (timeEl) timeEl.textContent = formatTime(now);
    if (dateEl) dateEl.textContent = formatDate(now);
  }
  updateClock();
  setInterval(updateClock, 1000);
}

const g = (typeof window !== 'undefined' ? window : globalThis);
g.startShellClock = startShellClock;

export { startShellClock };
