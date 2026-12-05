import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { readStrippedEntrySource } from '../../helpers/novalib-entries.js';

// init.js moved verbatim into the os.init NovaLib library (phase I
// whole-file conversion); the VM-context harness evaluates the ENTRY
// (classic script, export statement stripped) — byte-identical to the
// flat source it used to readFileSync.
const initSource = await readStrippedEntrySource('os.init');
// registry-prefs moved verbatim into the os.registry-prefs NovaLib library
// (phase I whole-file conversion); its flat path is now a composed ESM
// module, so the classic script comes from the library ENTRY with the
// trailing export statement stripped — byte-identical evaluation.
const prefsSource = await readStrippedEntrySource('os.registry-prefs');
const recoverySource = readFileSync(new URL('../../../os/board/nbosp/nbosp-recovery', import.meta.url), 'utf8');
const bootServiceSource = readFileSync(new URL('../../../os/board/nbosp/S99nbosp', import.meta.url), 'utf8');

const REQUEST_FILE = '/home/nbosp/.config/novabyte/recovery-request';

function load({ platform = 'linux', home = '/home/nbosp', store = {}, hasPower = true } = {}) {
  const writes = [];
  const execs = [];
  const fs = {
    existsSync: (p) => (p === '/usr/bin/nbosp-power' ? hasPower : false),
    mkdirSync: vi.fn(),
    writeFileSync: (p, data) => writes.push([p, data]),
  };
  const modules = {
    fs,
    os: { homedir: () => home },
    path: { dirname: (p) => p.slice(0, p.lastIndexOf('/')) },
    child_process: { execFile: (file, args, cb) => { execs.push([file, args]); cb(null); } },
  };
  const bootScreen = { style: {}, replaceChildren: vi.fn() };
  const listeners = {};
  const context = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    process: { platform },
    require: (name) => modules[name],
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    document: {
      addEventListener() {},
      getElementById: (id) => (id === 'boot-screen' ? bootScreen : null),
      createElement: () => ({ style: {} }),
      body: { classList: { contains: () => false } },
    },
    setInterval: () => 1,
    clearInterval() {},
    Date,
    Object,
    JSON,
  };
  context.window = context;
  context.window.addEventListener = (type, fn) => { listeners[type] = fn; };
  // os.registry-prefs entry first — init.js reads/writes disabled apps
  // through it (with no window in this context it takes the legacy
  // localStorage path).
  runInNewContext(prefsSource, context);
  runInNewContext(initSource, context);
  return { context, store, writes, execs, bootScreen, listeners };
}

describe('Linux recovery request', () => {
  it('restarts the kiosk after the recovery shell releases its VT', () => {
    expect(recoverySource).toContain('NBOSP_RECOVERY_DONE=1 "$KIOSK_INIT" start');
    expect(recoverySource).toContain(') </dev/null >/dev/null 2>&1 &');
    expect(recoverySource).not.toContain('start-stop-daemon --start --background --exec /bin/sh');
  });

  it('consumes the desktop request file before normal kiosk startup', () => {
    expect(bootServiceSource).toContain(`RECOVERY_REQUEST=${REQUEST_FILE}`);
    expect(bootServiceSource).toContain('if nbosp_recovery_requested; then');
    expect(bootServiceSource).toContain('/usr/sbin/nbosp-recovery');
  });

  it('writes the one-shot request file and restarts through nbosp-power', () => {
    const { context, writes, execs } = load();
    expect(context.NovaRecovery.request('manual')).toBe(true);
    expect(writes).toEqual([[REQUEST_FILE, 'manual\n']]);
    expect(execs).toEqual([['/usr/bin/nbosp-power', ['restart']]]);
  });

  it('only restarts once however many failures fire', () => {
    const { context, execs } = load();
    context.NovaRecovery.request('syntax_error');
    context.NovaRecovery.request('boot_timeout');
    expect(execs).toHaveLength(1);
  });

  it('acts on the Settings "Boot to Recovery" flag at startup and clears boot flags', () => {
    const { store, writes, execs } = load({
      store: { nova_manual_recovery: '1', nova_boot_attempts: '[{}]', nova_safe_mode: '1' },
    });
    expect(writes).toEqual([[REQUEST_FILE, 'manual\n']]);
    expect(execs).toHaveLength(1);
    expect(store.nova_manual_recovery).toBeUndefined();
    expect(store.nova_boot_attempts).toBeUndefined();
    expect(store.nova_safe_mode).toBeUndefined();
  });

  it('acts on a forced-recovery flag left by a failed boot', () => {
    const { writes } = load({ store: { nova_force_recovery: '1' } });
    expect(writes).toEqual([[REQUEST_FILE, 'boot_failure\n']]);
  });

  it('treats a syntax error in a core script as a recovery trigger', () => {
    const { listeners, writes } = load();
    listeners.error({ message: 'SyntaxError: Unexpected token', filename: '/js/core/core/boot.js' });
    expect(writes).toEqual([[REQUEST_FILE, 'syntax_error\n']]);
  });

  it('only disables the app, not the OS, when an app script has a syntax error', () => {
    const { listeners, writes, store } = load();
    listeners.error({ message: 'SyntaxError: x', filename: '/js/apps/foo.js' });
    expect(writes).toHaveLength(0);
    expect(JSON.parse(store.nova_disabled_apps)[0].id).toBe('foo');
  });
});

describe('recovery off NBOSP Linux', () => {
  it('shows the failure instead of restarting or looping', () => {
    const { context, writes, execs, bootScreen } = load({ platform: 'darwin' });
    expect(context.NovaRecovery.request('boot_timeout')).toBe(false);
    expect(writes).toHaveLength(0);
    expect(execs).toHaveLength(0);
    expect(bootScreen.replaceChildren).toHaveBeenCalledTimes(1);
  });

  it('is unavailable when the power helper is missing', () => {
    const { context } = load({ hasPower: false });
    expect(context.NovaRecovery.isAvailable()).toBe(false);
  });
});
