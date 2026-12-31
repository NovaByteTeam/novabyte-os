import { describe, it, expect, vi } from 'vitest';

// App-facing API audit — a refused nova.onEvent subscription must not leave
// a listener that never fires nor block the next listener for that name.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

// Pull the v1 onEvent implementation out of the real shim source.
function loadOnEvent(ipc) {
  const shim = AppSandbox._internal.buildCapabilityShim(false);
  const marker = '    onEvent: function(eventName, callback) {';
  const start = shim.indexOf(marker);
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  let end = -1;
  for (let i = shim.indexOf('{', start); i < shim.length; i++) {
    if (shim[i] === '{') depth++;
    else if (shim[i] === '}' && --depth === 0) { end = i + 1; break; }
  }
  const eventListeners = {};
  const bound = new Function('ipc', 'eventListeners', `return ${shim.slice(start + '    onEvent: '.length, end)};`)(ipc, eventListeners);
  return { bound, eventListeners };
}

describe('nova.onEvent (v1)', () => {
  it('drops the listener and lets the next onEvent subscribe again after a refusal', async () => {
    const ipc = vi.fn()
      .mockImplementationOnce(() => Promise.reject({ code: 'PERMISSION_DENIED', message: 'fs:watch required' }))
      .mockImplementation(() => Promise.resolve({ success: true, subscribed: 'nova:fs:changed' }));
    const { bound, eventListeners } = loadOnEvent(ipc);

    const refused = vi.fn();
    await expect(bound('nova:fs:changed', refused)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(eventListeners['nova:fs:changed']).toBeUndefined();

    const accepted = vi.fn();
    await expect(bound('nova:fs:changed', accepted)).resolves.toEqual({ success: true, subscribed: 'nova:fs:changed' });
    expect(ipc).toHaveBeenCalledTimes(2);
    expect(eventListeners['nova:fs:changed']).toEqual([accepted]);

    // A third listener stacks over the live subscription without a host call.
    const stacked = vi.fn();
    await expect(bound('nova:fs:changed', stacked)).resolves.toEqual({ success: true, subscribed: 'nova:fs:changed' });
    expect(ipc).toHaveBeenCalledTimes(2);
    expect(eventListeners['nova:fs:changed']).toEqual([accepted, stacked]);
  });

  it('resolves on ALREADY_SUBSCRIBED from another surface and keeps the listener', async () => {
    const ipc = vi.fn(() => Promise.reject({ code: 'ALREADY_SUBSCRIBED', message: "Already subscribed to 'nova:reg:changed'" }));
    const { bound, eventListeners } = loadOnEvent(ipc);
    const listener = vi.fn();
    await expect(bound('nova:reg:changed', listener)).resolves.toEqual({ success: true, subscribed: 'nova:reg:changed' });
    expect(eventListeners['nova:reg:changed']).toEqual([listener]);
  });

  it('still passes other refusals through as rejections', async () => {
    const ipc = vi.fn(() => Promise.reject({ code: 'INVALID_ARGS', message: "Event 'nope' is not in the subscribable allowlist" }));
    const { bound, eventListeners } = loadOnEvent(ipc);
    await expect(bound('nope', vi.fn())).rejects.toMatchObject({ code: 'INVALID_ARGS' });
    expect(eventListeners.nope).toBeUndefined();
  });
});
