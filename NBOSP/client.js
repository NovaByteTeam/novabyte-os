'use strict';

const path = require('path');
const { bootstrap } = require('./scripts/startup');

// Capture early synchronous crashes before bootstrap runs
process.on('uncaughtException', (err) => {
  const detail = Error.isError(err) ? (err.stack || err.message) : String(err);
  console.error('[NovaByte] Uncaught exception during startup:', detail);
  process.exit(1);
});

// Capture early asynchronous promise rejections before bootstrap completes
process.on('unhandledRejection', (reason) => {
  const detail = Error.isError(reason) ? (reason.stack || reason.message) : String(reason);
  console.error('[NovaByte] Unhandled rejection during startup:', detail);
  process.exit(1);
});

// Out-of-process hang watchdog (EXPERIMENTAL, opt-in: set NB_WATCHDOG=1): same-process iframe apps can freeze the whole UI,
// and nothing inside NW.js can recover from that. See scripts/watchdog.js.
if (process.env.NB_WATCHDOG === '1') try {
  const { spawn } = require('child_process');
  const wd = spawn('node', [path.join(__dirname, 'scripts', 'watchdog.js')], {
    detached: true, // break away so killing NW.js doesn't take the watchdog down with it
    stdio: ['pipe', 'ignore', 'inherit'],
    env: {
      ...process.env,
      NB_WD_CONFIG: JSON.stringify({
        pid: process.pid,
        browserPid: process.ppid,
        execPath: process.execPath,
        argv: nw.App.fullArgv,
        cwd: process.cwd(),
        restarts: Number(process.env.NB_WD_RESTARTS || 0),
      }),
    },
  });
  wd.unref();
  wd.on('error', () => {}); // no Node on PATH: run without a watchdog
  wd.stdin.on('error', () => {});
  setInterval(() => { try { wd.stdin.write('.'); } catch { /* watchdog gone */ } }, 1000);
} catch (err) {
  console.error('[NovaByte] watchdog not started:', err && err.message);
}

// Run main application startup sequence
(async () => {
  try {
    await bootstrap(path.resolve(__dirname));
  } catch (err) {
    // Preserve full stack trace and error causes instead of truncating to err.message
    const detail = Error.isError(err) ? (err.stack || err.message) : String(err);
    console.error('[NovaByte] Fatal startup error:', detail);
    process.exit(1);
  }
})();