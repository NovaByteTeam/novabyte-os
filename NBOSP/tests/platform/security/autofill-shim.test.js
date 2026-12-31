// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';

// Autofill bridge inside the guest shim (os.sandbox-webview): the requesting
// app's side of the autofill popup. It reports which of the page's own fields
// has focus and writes back the one value the user picked — and nothing else.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const BRIDGE_MARKER = '__NOVA_BRIDGE__';

// The shim installs its shims (fetch, XHR, …) once per window; reuse it.
let sent = [];
const port = { postMessage: (message) => sent.push(message), start: () => {}, onmessage: null };
beforeAll(() => {
  const shim = AppSandbox._internal.buildCapabilityShim(true);
  const script = shim.slice(shim.indexOf('<script>') + 8, shim.lastIndexOf('</script>'));
  new Function(script)();
  // The isolated transport's half of the handshake: hand the shim its port.
  window.dispatchEvent(new window.MessageEvent('message', {
    data: { __novaBridge: BRIDGE_MARKER, kind: 'claim-port-ack' }, source: window, ports: [port],
  }));
});
const bridge = {
  get sent() { return sent; },
  push: (type, result) => port.onmessage({ data: { type, requestId: 'push', result } }),
};

function buildForm() {
  document.body.innerHTML = `
    <form id="login" autocomplete="on">
      <input id="user" name="username" autocomplete="username">
      <input id="pass" name="password" type="password" autocomplete="current-password">
      <input id="search" name="q" type="search">
    </form>
    <input id="cc" name="cc-number" autocomplete="cc-number">
    <input id="note" name="note" autocomplete="off">`;
  return Object.fromEntries(['user', 'pass', 'search', 'cc', 'note'].map(id => [id, document.getElementById(id)]));
}

const requestsOfType = (type) => sent.filter(message => message.kind === 'request' && message.type === type);

beforeEach(() => {
  sent = [];
  document.activeElement?.blur?.();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('guest autofill bridge — focus reports', () => {
  it('reports a focused password field with its kind, name and rectangle', () => {
    const { pass } = buildForm();
    pass.focus();
    const [report] = requestsOfType('nova:autofill:focus');
    expect(report.payload).toMatchObject({ kind: 'password', name: 'password', type: 'password', autocomplete: 'current-password' });
    expect(report.payload.focusId).toMatch(/^shim_/);
    expect(report.payload.rect).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(report.payload.viewport.width).toBeGreaterThan(0);
  });

  it('classifies username in a login form, card and address fields, and leaves plain fields alone', () => {
    const { user, search, cc, note } = buildForm();
    user.focus();
    expect(requestsOfType('nova:autofill:focus').at(-1).payload.kind).toBe('password');
    cc.focus();
    expect(requestsOfType('nova:autofill:focus').at(-1).payload.kind).toBe('card');
    search.focus();
    note.focus();
    // Neither a plain search box nor an autocomplete="off" field is fillable.
    expect(requestsOfType('nova:autofill:focus')).toHaveLength(2);
  });

  it('reports blur when the user leaves the field', () => {
    vi.useFakeTimers();
    const { pass, search, cc } = buildForm();
    pass.focus();
    const { focusId } = requestsOfType('nova:autofill:focus')[0].payload;
    pass.blur();
    vi.advanceTimersByTime(1);
    expect(requestsOfType('nova:autofill:blur')).toEqual([
      { kind: 'request', type: 'nova:autofill:blur', payload: { focusId }, requestId: expect.any(String) },
    ]);
    // Moving straight to another fillable field is one blur and one new focus.
    search.focus();
    cc.focus();
    vi.advanceTimersByTime(1);
    expect(requestsOfType('nova:autofill:focus')).toHaveLength(2);
  });

  it('reports user scrolling once the field has settled, but not the browser\'s own scroll into view', () => {
    vi.useFakeTimers();
    const { pass } = buildForm();
    pass.focus();
    const { focusId } = requestsOfType('nova:autofill:focus')[0].payload;
    window.dispatchEvent(new Event('scroll'));
    expect(requestsOfType('nova:autofill:scroll')).toHaveLength(0);
    vi.advanceTimersByTime(301);
    window.dispatchEvent(new Event('scroll'));
    expect(requestsOfType('nova:autofill:scroll')).toEqual([
      { kind: 'request', type: 'nova:autofill:scroll', payload: { focusId }, requestId: expect.any(String) },
    ]);
  });
});

describe('guest autofill bridge — filling', () => {
  function focusedPassword() {
    const fields = buildForm();
    fields.pass.focus();
    const { focusId } = requestsOfType('nova:autofill:focus')[0].payload;
    return { ...fields, focusId };
  }

  it('writes the picked value into the field that asked and fires input/change', () => {
    const { pass, user, focusId } = focusedPassword();
    const events = [];
    pass.addEventListener('input', () => events.push('input'));
    pass.addEventListener('change', () => events.push('change'));
    bridge.push('nova:autofill:fill:response', { focusId, value: 'correct-horse-battery' });
    expect(pass.value).toBe('correct-horse-battery');
    expect(user.value).toBe('');
    expect(events).toEqual(['input', 'change']);
  });

  it('ignores a fill for another field, and one that arrives after the field lost focus', () => {
    const { pass, focusId } = focusedPassword();
    bridge.push('nova:autofill:fill:response', { focusId: 'shim_other', value: 'nope' });
    expect(pass.value).toBe('');
    pass.blur();
    bridge.push('nova:autofill:fill:response', { focusId, value: 'late' });
    expect(pass.value).toBe('');
  });

  it('never receives suggestions — only a state notice and the one picked value', () => {
    const { focusId } = focusedPassword();
    bridge.push('nova:autofill:state:response', { focusId, open: true });
    bridge.push('nova:autofill:fill:response', { focusId, value: 'only-this' });
    // Nothing in the page gained a global or event that carries the list.
    expect(Object.keys(window).filter(key => /autofill/i.test(key))).toEqual([]);
  });
});

describe('guest autofill bridge — keyboard while the popup is open', () => {
  function focusedPasswordIn() {
    const fields = buildForm();
    fields.pass.focus();
    const { focusId } = requestsOfType('nova:autofill:focus')[0].payload;
    return { ...fields, focusId };
  }
  function openPopup() {
    const { pass, focusId } = focusedPasswordIn();
    bridge.push('nova:autofill:state:response', { focusId, open: true });
    return { pass, focusId };
  }
  const keydown = (target, key) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };

  it('forwards arrows, Enter and Escape with preventDefault, and leaves other keys to the app', () => {
    const { pass, focusId } = openPopup();
    expect(keydown(pass, 'ArrowDown').defaultPrevented).toBe(true);
    expect(keydown(pass, 'ArrowUp').defaultPrevented).toBe(true);
    expect(keydown(pass, 'Enter').defaultPrevented).toBe(true);
    expect(keydown(pass, 'Escape').defaultPrevented).toBe(true);
    expect(keydown(pass, 'a').defaultPrevented).toBe(false);
    expect(keydown(pass, 'Tab').defaultPrevented).toBe(false);
    expect(requestsOfType('nova:autofill:key').map(message => message.payload.key))
      .toEqual(['ArrowDown', 'ArrowUp', 'Enter', 'Escape']);
    expect(requestsOfType('nova:autofill:key')[0].payload.focusId).toBe(focusId);
  });

  it('does not intercept keys while the popup is closed or for another field', () => {
    const { pass, search } = focusedPasswordIn();
    expect(keydown(pass, 'Enter').defaultPrevented).toBe(false);
    expect(requestsOfType('nova:autofill:key')).toHaveLength(0);
    bridge.push('nova:autofill:state:response', { focusId: 'shim_other', open: true });
    expect(keydown(pass, 'ArrowDown').defaultPrevented).toBe(false);
    const { focusId } = openPopup();
    bridge.push('nova:autofill:state:response', { focusId, open: false });
    expect(keydown(search, 'Enter').defaultPrevented).toBe(false);
    expect(keydown(pass, 'ArrowDown').defaultPrevented).toBe(false);
  });

  it('a state notice for a stale field does not open anything', () => {
    const { pass } = focusedPasswordIn();
    bridge.push('nova:autofill:state:response', { focusId: 'shim_old', open: true });
    expect(keydown(pass, 'ArrowDown').defaultPrevented).toBe(false);
  });
});
