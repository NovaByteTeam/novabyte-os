'use strict';
// Out-of-process hang watchdog. Spawned by client.js; the host writes a byte
// to our stdin every second. If the beats stop (renderer frozen, e.g. by an
// iframe app spinning in the main context), we kill NW.js and relaunch it.
// Timers inside NW.js freeze with the window, so this has to be a separate process.
const { spawn, execFileSync } = require('child_process');

const cfg = JSON.parse(process.env.NB_WD_CONFIG || '{}');
const TIMEOUT_MS = cfg.timeoutMs || 8000;
const MAX_RESTARTS = 3;
const restarts = Number(cfg.restarts || 0);
let tripped = false; // once true, a closing pipe is expected (we killed the host ourselves)
let lastBeat = 0; // not armed until the first beat, so slow boots don't trigger it

process.stdin.on('data', () => { lastBeat = Date.now(); });
// Host exited normally (or crashed outright): stdin closes, nothing to watch.
process.stdin.on('end', () => { if (!tripped) process.exit(0); });
process.stdin.on('error', () => { if (!tripped) process.exit(0); });

function killPid(pid) {
  // No /T on purpose: the watchdog is a child of NW.js, so a tree kill would take the
  // watchdog down before it can relaunch. Chromium helper processes exit once the browser dies.
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(pid), '/F'], { stdio: 'ignore' });
    } else {
      process.kill(pid, 'SIGKILL');
    }
  } catch { /* already gone */ }
}

function relaunch() {
  // client.js sets NWJS_RUN_AS_NODE when it runs this script with NW.js as the Node binary.
  // Passing it on would make the relaunched NW.js start as plain Node.
  const { NWJS_RUN_AS_NODE, ...env } = process.env;
  const child = spawn(cfg.execPath, cfg.argv || [], {
    cwd: cfg.cwd,
    detached: true,
    stdio: 'ignore',
    env: { ...env, NB_WD_RESTARTS: String(restarts + 1), NB_WD_CONFIG: '' },
  });
  child.unref();
  process.exit(0);
}

setInterval(() => {
  if (tripped || !lastBeat || Date.now() - lastBeat < TIMEOUT_MS) return;
  tripped = true;
  console.error(`[watchdog] no heartbeat for ${Date.now() - lastBeat} ms, killing NW.js`);
  // browserPid is the NW.js browser process; its helpers die with it.
  console.error('[watchdog] killing browser pid ' + cfg.browserPid);
  killPid(cfg.browserPid);
  console.error('[watchdog] killing renderer pid ' + cfg.pid);
  killPid(cfg.pid);
  console.error('[watchdog] kills done');
  if (restarts >= MAX_RESTARTS) {
    console.error('[watchdog] restart limit reached, not relaunching');
    process.exit(1);
  }
  console.error('[watchdog] relaunching in 1.5s (restart ' + (restarts + 1) + ')');
  setTimeout(relaunch, 1500); // give the profile lock time to release
}, 1000);
