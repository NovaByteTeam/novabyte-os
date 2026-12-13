// tests/scripts/watchdog.test.js — scripts/watchdog.js against real processes: it must
// leave a healthy host alone, and when the beats stop it must kill the host and relaunch
// it with NB_WD_RESTARTS set and without NWJS_RUN_AS_NODE.
import { describe, it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const WATCHDOG = path.resolve(__dirname, '../../scripts/watchdog.js');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function startWatchdog({ dir, restarts = 0 }) {
  const marker = path.join(dir, 'relaunched.json');
  const relaunchScript = path.join(dir, 'relaunch.js');
  fs.writeFileSync(relaunchScript, `require('fs').writeFileSync(${JSON.stringify(marker)}, JSON.stringify({
    restarts: process.env.NB_WD_RESTARTS, runAsNode: process.env.NWJS_RUN_AS_NODE ?? null }));`);
  const victim = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const wd = spawn(process.execPath, [WATCHDOG], {
    stdio: ['pipe', 'ignore', 'ignore'],
    env: {
      ...process.env,
      NWJS_RUN_AS_NODE: '1',
      NB_WD_CONFIG: JSON.stringify({
        pid: victim.pid, browserPid: victim.pid, execPath: process.execPath,
        argv: [relaunchScript], cwd: dir, restarts, timeoutMs: 1500,
      }),
    },
  });
  return { marker, victim, wd };
}

describe('watchdog', () => {
  it('kills a host that stops beating and relaunches it', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-wd-'));
    const { marker, victim, wd } = startWatchdog({ dir });
    wd.stdin.write('.'); // arm it, then go silent like a hung main context
    for (let i = 0; i < 40 && !fs.existsSync(marker); i++) await sleep(500);
    expect(fs.existsSync(marker)).toBe(true);
    expect(JSON.parse(fs.readFileSync(marker, 'utf8'))).toEqual({ restarts: '1', runAsNode: null });
    expect(alive(victim.pid)).toBe(false);
    wd.kill();
  }, 30000);

  it('leaves a host alone while the beats keep coming', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-wd-'));
    const { marker, victim, wd } = startWatchdog({ dir });
    const beat = setInterval(() => wd.stdin.write('.'), 300);
    await sleep(4000);
    clearInterval(beat);
    expect(alive(victim.pid)).toBe(true);
    expect(fs.existsSync(marker)).toBe(false);
    victim.kill();
    wd.kill();
  }, 15000);
});
