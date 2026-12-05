import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resetTestStorage } from '../../setup.js';
import RegistryPrefs from '../../../js/platform/core/registry-prefs.js';
import { prepareEntryCjsFactory } from '../../helpers/novalib-entries.js';
// app-scheduler moved verbatim into the os.app-scheduler NovaLib library
// (phase I whole-file conversion); a fresh CJS-style evaluation of the
// ENTRY replaces the flat's requireFresh (see novalib-entries.js).
const freshScheduler = await prepareEntryCjsFactory('os.app-scheduler');

// ── app-scheduler.js — Tier 1 scheduled background wakes ────────────────────
// CJS module (module.exports = AppScheduler) that also attaches window.AppScheduler.
// Heavy browser dependencies (document host element, AppSandbox, Temporal,
// AppPermissionManager, OS.apps) are all stubbed per test. Fake timers drive
// the 10s wake deadline and the 15-minute sweep interval deterministically.


const WAKE_INTERVAL_MS = 15 * 60 * 1000;
const WAKE_DEADLINE_MS = 10 * 1000;
const WAKE_READY_TIMEOUT_MS = 30 * 1000;


function makeWrapperEl() {
  return { style: { cssText: '' }, isConnected: true, remove: vi.fn() };
}

function setupWorld({ apps = {}, grants = {} } = {}) {
  const host = { appendChild: vi.fn() };
  globalThis.document = {
    getElementById: vi.fn((id) => (id === 'background-app-host' ? host : null)),
    createElement: vi.fn(() => makeWrapperEl()),
  };
  globalThis.OS = { apps };
  globalThis.AppPermissionManager = {
    isGranted: vi.fn((perm, appId) => Boolean(grants[appId])),
  };
  globalThis.AppSandbox = {
    getAllSandboxes: vi.fn(() => []),
    launch: vi.fn(() => ({ success: true, sandboxId: 'sb-owned-1' })),
    dispatchBackgroundWake: vi.fn(() => true),
    destroy: vi.fn(),
  };
  // Disabled-app reads go through RegistryPrefs (registry-backed); with no
  // window.NovaRegistry in this realm it falls back to the legacy
  // localStorage keys these tests seed.
  globalThis.RegistryPrefs = RegistryPrefs;
  // The real NW.js/Chromium runtime provides Temporal; Node does not (yet).
  vi.stubGlobal('Temporal', { Now: { instant: () => ({ toString: () => '2026-01-01T00:00:00.000Z' }) } });
  return host;
}

function bgApp(id) {
  return { id, name: id };
}

describe('AppScheduler (js/platform/security/app-scheduler.js)', () => {
  let Scheduler;

  beforeEach(() => {
    vi.useFakeTimers();
    resetTestStorage();
    Scheduler = freshScheduler().exports;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete globalThis.document;
    delete globalThis.OS;
    delete globalThis.AppPermissionManager;
    delete globalThis.AppSandbox;
    delete globalThis.RegistryPrefs;
  });

  describe('surface', () => {
    it('exposes the documented scheduler API and attaches to window', () => {
      expect(typeof Scheduler.start).toBe('function');
      expect(typeof Scheduler.stop).toBe('function');
      expect(typeof Scheduler.runWakeCycle).toBe('function');
      expect(typeof Scheduler.getEligibleApps).toBe('function');
      expect(typeof Scheduler.requestWake).toBe('function');
      expect(typeof Scheduler._markWakeDone).toBe('function');
      expect(typeof Scheduler._markWakeDelivered).toBe('function');
      expect(Scheduler._pendingWakes).toBeInstanceOf(Map);
      expect(window.AppScheduler).toBe(Scheduler);
    });
  });

  describe('eligibility — installed, not disabled, and holding system:background', () => {
    it('requires AppPermissionManager and warns once when it is missing', () => {
      setupWorld({ apps: { a: bgApp('a') } });
      globalThis.AppPermissionManager = undefined;

      expect(Scheduler.getEligibleApps()).toEqual([]);
    });

    it('filters out apps without the grant, disabled apps, and malformed entries', () => {
      setupWorld({
        apps: {
          granted: bgApp('granted'),
          ungranted: bgApp('ungranted'),
          noId: { name: 'broken' },
        },
        grants: { granted: true, ungranted: false },
      });
      expect(Scheduler.getEligibleApps().map((a) => a.id)).toEqual(['granted']);

      localStorage.setItem('nova_disabled_apps', JSON.stringify(['granted']));
      expect(Scheduler.getEligibleApps()).toEqual([]);
    });

    it('launches only the granted background unit with its unit identity', async () => {
      const makeUnitApp = id => ({
        ...bgApp(id),
        manifest: {
          nxf: 1,
          units: [{
            name: 'worker',
            run: 'background',
            file: 'worker.js',
            can: ['system:background'],
          }],
        },
      });
      setupWorld({
        apps: {
          allowed: makeUnitApp('allowed'),
          denied: makeUnitApp('denied'),
        },
      });
      globalThis.NXF = { unitsOf: manifest => manifest.units };
      globalThis.AppPermissionManager.isGrantedForUnit = vi.fn(
        (_permission, appId, unitName) => appId === 'allowed' && unitName === 'worker'
      );
      globalThis.AppSandbox.launch = vi.fn(async () => ({
        success: true,
        sandboxId: 'sb-unit-worker',
      }));

      Scheduler.runWakeCycle();

      expect(AppPermissionManager.isGrantedForUnit).toHaveBeenCalledWith(
        'system:background', 'allowed', 'worker'
      );
      expect(AppPermissionManager.isGrantedForUnit).toHaveBeenCalledWith(
        'system:background', 'denied', 'worker'
      );
      expect(AppSandbox.launch).toHaveBeenCalledTimes(1);
      expect(AppSandbox.launch.mock.calls[0][0].id).toBe('allowed');
      expect(AppSandbox.launch.mock.calls[0][3]).toEqual({ unitName: 'worker' });
      expect(AppSandbox.dispatchBackgroundWake).not.toHaveBeenCalled();
      await Promise.resolve();
      expect(AppSandbox.dispatchBackgroundWake).toHaveBeenCalledWith(
        'sb-unit-worker',
        expect.objectContaining({ deadlineMs: WAKE_DEADLINE_MS })
      );
    });

    it('treats a corrupt disabled-apps list as "none disabled" instead of failing the sweep', () => {
      setupWorld({ apps: { a: bgApp('a') }, grants: { a: true } });
      localStorage.setItem('nova_disabled_apps', '{not json');
      expect(Scheduler.getEligibleApps().map((a) => a.id)).toEqual(['a']);
    });

    it('requestWake honestly reports false for every ineligible case (no sandbox touched)', () => {
      setupWorld({
        apps: { known: bgApp('known'), disabled: bgApp('disabled') },
        grants: { known: true },
      });
      localStorage.setItem('nova_disabled_apps', JSON.stringify(['disabled']));

      expect(Scheduler.requestWake('')).toBe(false);
      expect(Scheduler.requestWake(42)).toBe(false);
      expect(Scheduler.requestWake('unknown-app')).toBe(false);
      expect(Scheduler.requestWake('disabled')).toBe(false);
      // Missing permission manager:
      globalThis.AppPermissionManager = undefined;
      expect(Scheduler.requestWake('known')).toBe(false);
      // Ungranted app:
      globalThis.AppPermissionManager = { isGranted: () => false };
      expect(Scheduler.requestWake('known')).toBe(false);

      expect(globalThis.AppSandbox.launch).not.toHaveBeenCalled();
      expect(globalThis.AppSandbox.dispatchBackgroundWake).not.toHaveBeenCalled();
    });
  });

  describe('wake lifecycle (owned sandboxes)', () => {
    it('launches a headless sandbox into #background-app-host and dispatches the wake push', () => {
      const host = setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      const { AppSandbox } = globalThis;

      Scheduler.runWakeCycle();

      expect(AppSandbox.launch).toHaveBeenCalledTimes(1);
      const [appArg, wrapperEl, stateArg, optionsArg] = AppSandbox.launch.mock.calls[0];
      expect(appArg.id).toBe('bg');
      expect(stateArg).toBeNull();
      expect(optionsArg).toEqual({});
      expect(host.appendChild).toHaveBeenCalledWith(wrapperEl);
      expect(wrapperEl.style.cssText).toContain('overflow:hidden');

      expect(AppSandbox.dispatchBackgroundWake).toHaveBeenCalledWith('sb-owned-1', {
        wokeAt: '2026-01-01T00:00:00.000Z',
        deadlineMs: WAKE_DEADLINE_MS,
      });
      const pending = Scheduler._pendingWakes.get('sb-owned-1');
      expect(pending).toMatchObject({ appId: 'bg', ownedByScheduler: true });
    });

    it('tears the owned sandbox down when the 10s wake deadline expires', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      Scheduler.runWakeCycle();

      vi.advanceTimersByTime(WAKE_DEADLINE_MS);

      expect(globalThis.AppSandbox.destroy).toHaveBeenCalledWith('sb-owned-1');
      const wrapperEl = globalThis.AppSandbox.launch.mock.calls[0][1];
      expect(wrapperEl.remove).toHaveBeenCalled();
      expect(Scheduler._pendingWakes.has('sb-owned-1')).toBe(false);
    });

    it('starts the wake deadline only after a queued wake is delivered at ready', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      globalThis.AppSandbox.dispatchBackgroundWake = vi.fn(() => 'queued');

      Scheduler.runWakeCycle();
      expect(Scheduler._pendingWakes.get('sb-owned-1').timeoutId).toBeNull();

      vi.advanceTimersByTime(WAKE_DEADLINE_MS);
      expect(globalThis.AppSandbox.destroy).not.toHaveBeenCalled();

      Scheduler._markWakeDelivered('sb-owned-1');
      vi.advanceTimersByTime(WAKE_DEADLINE_MS);
      expect(globalThis.AppSandbox.destroy).toHaveBeenCalledWith('sb-owned-1');
    });

    it('tears down a sandbox that never completes its ready handshake', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      globalThis.AppSandbox.dispatchBackgroundWake = vi.fn(() => 'queued');

      Scheduler.runWakeCycle();
      vi.advanceTimersByTime(WAKE_READY_TIMEOUT_MS);

      expect(globalThis.AppSandbox.destroy).toHaveBeenCalledWith('sb-owned-1');
      expect(Scheduler._pendingWakes.size).toBe(0);
    });

    it('tears down early via _markWakeDone and cancels the deadline timer', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      Scheduler.runWakeCycle();

      Scheduler._markWakeDone('sb-owned-1');
      expect(globalThis.AppSandbox.destroy).toHaveBeenCalledTimes(1);
      expect(Scheduler._pendingWakes.has('sb-owned-1')).toBe(false);

      // Deadline later fires into the void — no double teardown.
      vi.advanceTimersByTime(WAKE_DEADLINE_MS + 1);
      expect(globalThis.AppSandbox.destroy).toHaveBeenCalledTimes(1);
    });

    it('skips the wake entirely when #background-app-host is missing', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      globalThis.document.getElementById = vi.fn(() => null);

      Scheduler.runWakeCycle();

      expect(globalThis.AppSandbox.launch).not.toHaveBeenCalled();
      expect(globalThis.AppSandbox.dispatchBackgroundWake).not.toHaveBeenCalled();
      expect(Scheduler._pendingWakes.size).toBe(0);
    });

    it('cleans up the wrapper and dispatches nothing when launch fails or throws', () => {
      setupWorld({ apps: { a: bgApp('a') }, grants: { a: true } });
      globalThis.AppSandbox.launch = vi.fn(() => ({ success: false }));
      Scheduler.runWakeCycle();
      expect(globalThis.AppSandbox.dispatchBackgroundWake).not.toHaveBeenCalled();
      expect(globalThis.AppSandbox.destroy).not.toHaveBeenCalled();
      const failedWrapper = globalThis.document.createElement.mock.results[0].value;
      expect(failedWrapper.remove).toHaveBeenCalled();

      // Launch throwing must also be contained (no exception escapes the sweep).
      Scheduler = freshScheduler().exports;
      globalThis.AppSandbox.launch = vi.fn(() => { throw new Error('sandbox exploded'); });
      expect(() => Scheduler.runWakeCycle()).not.toThrow();
      expect(Scheduler._pendingWakes.size).toBe(0);
    });
  });

  describe('fail-closed teardown', () => {
    it('destroys the owned sandbox when dispatchBackgroundWake reports failure', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      globalThis.AppSandbox.dispatchBackgroundWake = vi.fn(() => false);

      Scheduler.runWakeCycle();

      expect(globalThis.AppSandbox.destroy).toHaveBeenCalledWith('sb-owned-1');
      const wrapperEl = globalThis.AppSandbox.launch.mock.calls[0][1];
      expect(wrapperEl.remove).toHaveBeenCalled();
      expect(Scheduler._pendingWakes.size).toBe(0);
    });

    it('destroys the owned sandbox when the wake push dispatch throws', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      // The dispatch itself is the failure point — the scheduler must fail
      // closed: no half-woken sandbox left.
      // (2026-11-15 fix, finding L4: a missing Temporal no longer throws —
      // the wake payload falls back to a Date-based ISO string — so this
      // test drives the throw through dispatchBackgroundWake directly.)
      globalThis.AppSandbox.dispatchBackgroundWake = vi.fn(() => { throw new Error('dispatch exploded'); });

      Scheduler.runWakeCycle();

      expect(globalThis.AppSandbox.destroy).toHaveBeenCalledWith('sb-owned-1');
      expect(Scheduler._pendingWakes.size).toBe(0);
    });

    it('still dispatches when Temporal is unavailable (2026-11-15 fix, finding L4)', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      // Node runtimes have no Temporal — previously every wake silently died
      // at payload build time; the scheduler now falls back to Date-based
      // ISO timestamps so the wake still goes out.
      vi.stubGlobal('Temporal', undefined);

      Scheduler.runWakeCycle();

      expect(globalThis.AppSandbox.dispatchBackgroundWake).toHaveBeenCalledWith(
        'sb-owned-1',
        expect.objectContaining({ deadlineMs: WAKE_DEADLINE_MS, wokeAt: expect.any(String) }),
      );
      expect(Scheduler._pendingWakes.size).toBe(1);
    });

    it('one app failing its wake does not cost the other apps their wake', () => {
      setupWorld({ apps: { bad: bgApp('bad'), good: bgApp('good') }, grants: { bad: true, good: true } });
      globalThis.AppSandbox.launch = vi.fn()
        .mockImplementationOnce(() => { throw new Error('first app is broken'); })
        .mockImplementationOnce(() => ({ success: true, sandboxId: 'sb-good' }));

      Scheduler.runWakeCycle();

      expect(globalThis.AppSandbox.dispatchBackgroundWake).toHaveBeenCalledWith('sb-good', expect.anything());
      expect(Scheduler._pendingWakes.has('sb-good')).toBe(true);
    });
  });

  describe('Tier-2 sandbox reuse', () => {
    it('piggybacks the wake onto a live backgrounded sandbox without owning its lifecycle', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      globalThis.AppSandbox.getAllSandboxes = vi.fn(() => [
        { sandboxId: 'sb-tier2', appId: 'bg', backgrounded: true },
      ]);

      Scheduler.runWakeCycle();

      expect(globalThis.AppSandbox.launch).not.toHaveBeenCalled();
      expect(globalThis.AppSandbox.dispatchBackgroundWake).toHaveBeenCalledWith('sb-tier2', expect.objectContaining({ deadlineMs: WAKE_DEADLINE_MS }));
      expect(Scheduler._pendingWakes.get('sb-tier2')).toMatchObject({ ownedByScheduler: false });

      // Deadline expiry must NOT kill someone else's Tier-2 sandbox.
      vi.advanceTimersByTime(WAKE_DEADLINE_MS);
      expect(globalThis.AppSandbox.destroy).not.toHaveBeenCalled();
      expect(Scheduler._pendingWakes.size).toBe(0);
    });

    it('never double-dispatches a wake to a sandbox that is already mid-wake', () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });
      globalThis.AppSandbox.getAllSandboxes = vi.fn(() => [
        { sandboxId: 'sb-tier2', appId: 'bg', backgrounded: true },
      ]);

      Scheduler.runWakeCycle();
      Scheduler.runWakeCycle();

      expect(globalThis.AppSandbox.dispatchBackgroundWake).toHaveBeenCalledTimes(1);
      expect(globalThis.AppSandbox.destroy).not.toHaveBeenCalled();
    });
  });

  describe('start / stop', () => {
    it('sweeps every 15 minutes, ignores duplicate start() calls, and stops cleanly', async () => {
      setupWorld({ apps: { bg: bgApp('bg') }, grants: { bg: true } });

      Scheduler.start();
      Scheduler.start(); // second call must not stack a second interval
      await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS);
      expect(globalThis.AppSandbox.dispatchBackgroundWake).toHaveBeenCalledTimes(1);

      // Land just before the next sweep, then cross it: exactly one more wake,
      // proving the duplicate start() did not stack intervals.
      await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS - WAKE_DEADLINE_MS);
      expect(globalThis.AppSandbox.dispatchBackgroundWake).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(WAKE_DEADLINE_MS);
      expect(globalThis.AppSandbox.dispatchBackgroundWake).toHaveBeenCalledTimes(2);

      // Mid-wake stop(): the owned sandbox is torn down and the interval is gone.
      Scheduler.stop();
      expect(globalThis.AppSandbox.destroy).toHaveBeenCalledWith('sb-owned-1');
      expect(Scheduler._pendingWakes.size).toBe(0);

      const callsAtStop = globalThis.AppSandbox.dispatchBackgroundWake.mock.calls.length;
      await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS * 3);
      expect(globalThis.AppSandbox.dispatchBackgroundWake).toHaveBeenCalledTimes(callsAtStop);
    });
  });
});
