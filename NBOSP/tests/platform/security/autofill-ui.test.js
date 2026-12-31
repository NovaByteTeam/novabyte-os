// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Autofill host UI — the OS-drawn suggestion popup over an app's field.
//
// Flow under test: the guest shim of the REQUESTING app reports focus
// (nova:autofill:focus) → the host asks every provider for that field kind →
// the popup lists the answers with the provider's name and masked secrets →
// the user clicks or presses Enter → exactly one value goes back to exactly
// the field that asked (nova:autofill:fill). The requesting app's page never
// receives the list.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;

const requester = { id: 'com.example.shop', name: 'Shop' };
const vault = { id: 'com.example.vault', name: 'Vault' };

function openSandbox(sandboxId, app) {
  const pushes = [];
  const webview = {
    __directResponder: (message) => pushes.push(message),
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 800, height: 600 }),
  };
  const sandbox = { sandboxId, appId: app.id, unit: null, webview, manifest: { name: app.name } };
  activeSandboxes.set(sandboxId, sandbox);
  return { sandbox, webview, pushes };
}

async function call(channel, payload, app, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(
    channel, payload, `${channel}:${Math.random().toString(36).slice(2, 8)}`, app, webview, sandbox,
  );
}

const focusPayload = (focusId, extra = {}) => ({
  focusId, kind: 'password', name: 'password', type: 'password', autocomplete: 'current-password',
  rect: { x: 20, y: 80, width: 260, height: 32 }, viewport: { width: 800, height: 600 }, ...extra,
});

async function focusField(ctx, focusId = 'shim_1', extra) {
  await call('nova:autofill:focus', focusPayload(focusId, extra), requester, ctx.webview, ctx.sandbox);
}

// Answers one query with a suggestion list, then lets the host render.
async function providerAnswers(query, suggestions) {
  await call('nova:autofill:reply', { callId: query.callId, suggestions }, vault, vaultCtx.webview, vaultCtx.sandbox);
  await flush();
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

let vaultCtx;
let shopCtx;
const SUGGESTIONS = [
  { title: 'ada@example.mail', fields: { username: 'ada@example.mail', password: 'correct-horse-battery' } },
  { fields: { username: 'grace@example.mail', password: 'staple-battery-horse' } },
];

// The vault key lives in the encrypted secrets store; this host does not load
// it, so stand in with the same get/set contract (null when absent).
const secretStore = new Map();

beforeEach(() => {
  HostServices?._resetState?.();
  vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
  vi.stubGlobal('AppSecrets', {
    get: (namespace, key) => secretStore.get(`${namespace}:${key}`) ?? null,
    set: (namespace, key, value) => { secretStore.set(`${namespace}:${key}`, value); return { ok: true, persisted: true }; },
  });
  // jsdom has no frame clock: drive the popup's anchor watch with timers.
  vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(Date.now()), 4));
  vi.stubGlobal('cancelAnimationFrame', (handle) => clearTimeout(handle));
  document.body.innerHTML = '<div id="desktop"></div>';
  vaultCtx = openSandbox('sandbox_vault', vault);
  shopCtx = openSandbox('sandbox_shop', requester);
});

afterEach(() => {
  HostServices?.closeAutofill?.('test');
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
  activeSandboxes.clear();
  document.body.innerHTML = '';
});

const popup = () => document.querySelector('.nova-autofill-popup');
const options = () => [...document.querySelectorAll('.nova-autofill-option')];
const pushesOfType = (ctx, type) => ctx.pushes.filter(message => (typeof type === 'string' ? message.type === type : type.test(message.type)));

describe('autofill popup — a focused field starts a query and lists providers', () => {
  it('shows a loading state, then every provider\'s suggestions labelled with the provider name and masked secrets', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);

    expect(popup()).not.toBeNull();
    expect(popup()?.getAttribute('role')).toBe('listbox');
    expect(popup()?.getAttribute('aria-label')).toBe('Autofill suggestions');
    expect(popup()?.getAttribute('aria-busy')).toBe('true');
    expect(popup()?.textContent).toContain('Searching…');

    const query = pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result;
    expect(query).toMatchObject({ type: 'password', origin: null, requester: { appId: 'com.example.shop', name: 'Shop' } });
    expect(query.formFields).toEqual([{ name: 'password', type: 'password' }]);
    await providerAnswers(query, SUGGESTIONS);

    expect(popup()?.getAttribute('aria-busy')).toBe('false');
    expect(document.querySelector('.nova-autofill-provider')?.textContent).toBe('Vault');
    expect(options()).toHaveLength(2);
    const [first, second] = options();
    expect(first.querySelector('.nova-autofill-title').textContent).toBe('ada@example.mail');
    expect(first.querySelector('.nova-autofill-subtitle').textContent).toBe('••••••••');
    // Without a title the first non-secret field is shown; the secret stays masked.
    expect(second.querySelector('.nova-autofill-title').textContent).toBe('grace@example.mail');
    expect(second.querySelector('.nova-autofill-subtitle').textContent).toBe('••••••••');
    expect(popup().textContent).not.toContain('correct-horse-battery');
    expect(popup().textContent).not.toContain('staple-battery-horse');
    for (const option of options()) {
      expect(option.getAttribute('role')).toBe('option');
      expect(option.getAttribute('aria-selected')).toBe('false');
    }
  });

  it('nothing but the picked value ever reaches the requesting app', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result, SUGGESTIONS);

    const guestSaw = pushesOfType(shopCtx, /.*/).map(message => message.type);
    // Only "popup open" notices (loading, then options) — never the suggestions.
    expect(guestSaw.length).toBeGreaterThan(0);
    expect(new Set(guestSaw)).toEqual(new Set(['nova:autofill:state:response']));
    expect(shopCtx.pushes.at(-1).result).toEqual({ focusId: 'shim_1', open: true });
    expect(shopCtx.pushes[0].result).toEqual({ focusId: 'shim_1', open: true, loading: true });

    options()[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    const fill = pushesOfType(shopCtx, 'nova:autofill:fill:response');
    expect(fill).toHaveLength(1);
    // The password field asked, so it gets the secret of the first suggestion — nothing else.
    expect(fill[0].result).toEqual({ focusId: 'shim_1', value: 'correct-horse-battery' });
    expect(JSON.stringify(shopCtx.pushes)).not.toContain('grace@example.mail');
    expect(popup()).toBeNull();
  });

  it('fills the value that matches the field that asked', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    // A username field in a login form is kind "password" too.
    await focusField(shopCtx, 'shim_user', { kind: 'password', name: 'username', type: 'text', autocomplete: 'username' });
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result, SUGGESTIONS);
    await call('nova:autofill:key', { focusId: 'shim_user', key: 'ArrowDown' }, requester, shopCtx.webview, shopCtx.sandbox);
    await call('nova:autofill:key', { focusId: 'shim_user', key: 'Enter' }, requester, shopCtx.webview, shopCtx.sandbox);
    expect(pushesOfType(shopCtx, 'nova:autofill:fill:response')[0].result).toEqual({ focusId: 'shim_user', value: 'ada@example.mail' });
  });
});

describe('autofill popup — keyboard', () => {
  async function ready() {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result, SUGGESTIONS);
  }
  const key = (k) => call('nova:autofill:key', { focusId: 'shim_1', key: k }, requester, shopCtx.webview, shopCtx.sandbox);

  it('ArrowDown/ArrowUp move the highlight (wrapping) and Enter fills the highlighted suggestion', async () => {
    await ready();
    await key('ArrowDown');
    expect(options().map(o => o.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(popup().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    await key('ArrowUp');
    expect(options().map(o => o.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    await key('ArrowDown');
    expect(options().map(o => o.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    await key('Enter');
    expect(pushesOfType(shopCtx, 'nova:autofill:fill:response')[0].result.value).toBe('correct-horse-battery');
  });

  it('Escape closes without filling; Enter with no highlight and several options fills nothing', async () => {
    await ready();
    await key('Enter');
    expect(pushesOfType(shopCtx, 'nova:autofill:fill:response')).toHaveLength(0);
    expect(popup()).toBeNull();

    await focusField(shopCtx, 'shim_2');
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[1].result, SUGGESTIONS);
    await call('nova:autofill:key', { focusId: 'shim_2', key: 'Escape' }, requester, shopCtx.webview, shopCtx.sandbox);
    expect(pushesOfType(shopCtx, 'nova:autofill:fill:response')).toHaveLength(0);
    expect(popup()).toBeNull();
    const notices = pushesOfType(shopCtx, 'nova:autofill:state:response');
    expect(notices.at(-1).result).toEqual({ focusId: 'shim_2', open: false });
  });

  it('ignores keys for a field other than the one the popup is open for', async () => {
    await ready();
    await call('nova:autofill:key', { focusId: 'shim_old', key: 'Enter' }, requester, shopCtx.webview, shopCtx.sandbox);
    await call('nova:autofill:key', { focusId: 'shim_old', key: 'Escape' }, requester, shopCtx.webview, shopCtx.sandbox);
    expect(popup()).not.toBeNull();
    expect(pushesOfType(shopCtx, 'nova:autofill:fill:response')).toHaveLength(0);
  });
});

describe('autofill popup — states', () => {
  it('no provider: says so and never queries anyone', async () => {
    await focusField(shopCtx);
    await flush();
    expect(popup().textContent).toContain('No autofill provider is available');
    expect(pushesOfType(vaultCtx, 'nova:autofill:query:response')).toHaveLength(0);
  });

  it('no results: the provider cancels and the popup says there are no suggestions', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);
    await call('nova:autofill:reply', { callId: pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result.callId, cancelled: true }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await flush();
    expect(popup().textContent).toContain('No suggestions');
    expect(options()).toHaveLength(0);
  });

  it('provider error: an invalid reply is rejected by the broker and the query stays open for a valid one', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);
    await call('nova:autofill:reply', { callId: pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result.callId, suggestions: [] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    expect(vaultCtx.pushes.at(-1).error).toMatchObject({ code: 'INVALID_ARGS' });
    // A second, valid reply still lands: the popup recovers.
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result, SUGGESTIONS);
    expect(options()).toHaveLength(2);
  });

  it('provider timeout: the popup reports that nobody answered', async () => {
    vi.useFakeTimers();
    try {
      await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
      await focusField(shopCtx);
      // One more fake tick lets the vault probe settle under fake timers.
      await vi.advanceTimersByTimeAsync(60_001);
      await vi.advanceTimersByTimeAsync(1);
      expect(popup().textContent).toContain('The autofill provider did not answer');
    } finally {
      vi.useRealTimers();
    }
  });

  it('late replies for a field the user already left are ignored', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx, 'shim_old');
    const stale = pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result.callId;
    // The user moves on to another field before the provider answers.
    await focusField(shopCtx, 'shim_new', { name: 'username', type: 'text', autocomplete: 'username' });
    const fresh = pushesOfType(vaultCtx, 'nova:autofill:query:response')[1].result.callId;
    await call('nova:autofill:reply', { callId: stale, suggestions: [{ title: 'STALE', fields: { password: 'stale' } }] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    // The query was cancelled; the late answer is acknowledged, not delivered.
    expect(vaultCtx.pushes.at(-1).result).toMatchObject({ delivered: false });
    expect(popup().textContent).not.toContain('STALE');
    await call('nova:autofill:reply', { callId: fresh, suggestions: [{ title: 'FRESH', fields: { username: 'fresh' } }] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await flush();
    expect(popup().textContent).toContain('FRESH');
    expect(popup().textContent).not.toContain('STALE');
  });
});

describe('autofill popup — closing', () => {
  async function ready() {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result, SUGGESTIONS);
  }

  it('closes on blur, scroll and resize of the field, and tells the guest', async () => {
    await ready();
    await call('nova:autofill:blur', { focusId: 'shim_1' }, requester, shopCtx.webview, shopCtx.sandbox);
    expect(popup()).toBeNull();
    await focusField(shopCtx, 'shim_2');
    await call('nova:autofill:scroll', { focusId: 'shim_2' }, requester, shopCtx.webview, shopCtx.sandbox);
    expect(popup()).toBeNull();
    const notices = pushesOfType(shopCtx, 'nova:autofill:state:response');
    expect(notices.at(-1).result).toEqual({ focusId: 'shim_2', open: false });
  });

  it('closes when the requesting app closes and cancels the pending provider query', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);
    expect(popup()).not.toBeNull();
    HostServices.teardownSandbox(shopCtx.sandbox);
    expect(popup()).toBeNull();
    await call('nova:autofill:reply', { callId: pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result.callId, suggestions: SUGGESTIONS }, vault, vaultCtx.webview, vaultCtx.sandbox);
    expect(vaultCtx.pushes.at(-1).result).toMatchObject({ delivered: false });
  });

  it('closes when the provider\'s autofill permission is revoked', async () => {
    await ready();
    HostServices.revokeSandboxSurfaces(vault.id, 'system:autofill');
    expect(popup()).toBeNull();
  });

  it('closes when the app window moves under it', async () => {
    await ready();
    let rect = { left: 100, top: 50, width: 800, height: 600 };
    shopCtx.webview.getBoundingClientRect = () => rect;
    // One frame later the webview sits somewhere else: the popup must go.
    await new Promise(resolve => requestAnimationFrame(resolve));
    rect = { left: 140, top: 50, width: 800, height: 600 };
    await new Promise(resolve => requestAnimationFrame(resolve));
    await new Promise(resolve => requestAnimationFrame(resolve));
    expect(popup()).toBeNull();
  });

  it('a second field focus replaces the popup and cancels the first query', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx, 'shim_1');
    await focusField(shopCtx, 'shim_2');
    expect(document.querySelectorAll('.nova-autofill-popup')).toHaveLength(1);
    expect(pushesOfType(vaultCtx, 'nova:autofill:query:response')).toHaveLength(2);
    await call('nova:autofill:reply', { callId: pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result.callId, suggestions: SUGGESTIONS }, vault, vaultCtx.webview, vaultCtx.sandbox);
    expect(vaultCtx.pushes.at(-1).result).toMatchObject({ delivered: false });
    await flush();
    expect(popup().textContent).toContain('Searching…');
  });
});

describe('autofill popup — positioning', () => {
  it('sits under the field, inside the window, and flips above near the bottom edge', async () => {
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx, 'shim_1');
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result, SUGGESTIONS);
    // webview at (100,50), field at guest (20,80) → anchor (120,130), bottom 162.
    expect(popup().style.top).toBe('166px');
    expect(popup().style.left).toBe('120px');
    expect(popup().style.bottom).toBe('auto');

    // Near the bottom edge of a short window: open above the field.
    await focusField(shopCtx, 'shim_low', { rect: { x: 20, y: 560, width: 260, height: 32 } });
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[1].result, SUGGESTIONS);
    const innerHeight = window.innerHeight;
    expect(popup().style.top).toBe('auto');
    expect(popup().style.bottom).toBe(`${innerHeight - (50 + 560) + 4}px`);

    // Near the right edge: clamped so the whole popup stays on screen.
    await focusField(shopCtx, 'shim_right', { rect: { x: 700, y: 80, width: 100, height: 32 } });
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[2].result, SUGGESTIONS);
    const el = popup();
    // jsdom lays nothing out, so check the clamped coordinates the host computed.
    expect(parseFloat(el.style.left) + parseFloat(el.style.width)).toBeLessThanOrEqual(window.innerWidth - 8 + 0.5);
    expect(parseFloat(el.style.left)).toBeGreaterThanOrEqual(8);
  });

  it('is styled with the OS theme tokens and logical (RTL-safe) properties', async () => {
    const css = (await import('node:fs')).readFileSync((await import('node:path')).join(process.cwd(), 'style.css'), 'utf8');
    const popupRule = css.match(/\.nova-autofill-popup\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(popupRule).toMatch(/min-width/);
    const optionRule = css.match(/\.nova-autofill-option\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(optionRule).toMatch(/overflow-wrap/);
    expect(css).toMatch(/\.nova-autofill-option\[aria-selected="true"\]\s*\{[^}]*inset-inline-start/);
    for (const rule of [popupRule, optionRule]) expect(rule).not.toMatch(/(^|[^-])(left|right):/);
    // The popup reuses the shell menu look, which is token-driven (light and dark).
    const menuRule = css.match(/\.nova-select-popup\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(menuRule).toMatch(/var\(--bg-elevated/);
    expect(menuRule).toMatch(/var\(--text-primary/);
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result, SUGGESTIONS);
    expect(popup().classList.contains('nova-select-popup')).toBe(true);
    for (const title of document.querySelectorAll('.nova-autofill-title, .nova-autofill-subtitle')) {
      expect(title.getAttribute('dir')).toBe('auto');
    }
  });
});

describe('autofill popup — untrusted focus reports', () => {
  it('rate-limits focus reports per app and ignores malformed ones', async () => {
    for (let i = 0; i < 30; i++) await focusField(shopCtx, `shim_${i}`);
    expect(popup()).not.toBeNull();
    await focusField(shopCtx, 'shim_over');
    // The 31st report in the minute is dropped: the previous popup stays.
    expect(HostServices.autofillSession?.focusId).toBe('shim_29');
    HostServices.closeAutofill('test');
    await call('nova:autofill:focus', focusPayload('bad', { kind: 'root' }), requester, shopCtx.webview, shopCtx.sandbox);
    await call('nova:autofill:focus', focusPayload('bad2', { rect: null }), requester, shopCtx.webview, shopCtx.sandbox);
    expect(popup()).toBeNull();
  });
});

describe('autofill popup — the OS vault', () => {
  const Vault = HostServices.AutofillVault;
  const LOGIN = { kind: 'password', title: 'Example Mail', fields: { username: 'ada@example.mail', password: 'correct-horse-battery' } };

  it('offers vault entries with no provider app open, labelled as the vault, and fills the picked one', async () => {
    await Vault.put(LOGIN);
    await Vault.put({ kind: 'card', title: 'Demo Card', fields: { 'cc-number': '4242424242424242', 'cc-exp': '12/30', 'cc-csc': '123' } });
    await focusField(shopCtx);
    await flush();

    // No app provider is involved: nothing is queried, the vault answers itself.
    expect(pushesOfType(vaultCtx, 'nova:autofill:query:response')).toHaveLength(0);
    expect(document.querySelector('.nova-autofill-provider')?.textContent).toBe('Autofill vault');
    expect(options()).toHaveLength(1);
    expect(options()[0].textContent).toContain('Example Mail');
    expect(popup().textContent).not.toContain('correct-horse-battery');

    options()[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(pushesOfType(shopCtx, 'nova:autofill:fill:response')[0].result).toEqual({ focusId: 'shim_1', value: 'correct-horse-battery' });
  });

  it('lists app providers and the vault side by side', async () => {
    await Vault.put(LOGIN);
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    await focusField(shopCtx);
    await providerAnswers(pushesOfType(vaultCtx, 'nova:autofill:query:response')[0].result, SUGGESTIONS);
    await flush();
    expect([...document.querySelectorAll('.nova-autofill-provider')].map(node => node.textContent))
      .toEqual(['Vault', 'Autofill vault']);
    expect(options()).toHaveLength(3);
  });

  it('keeps the vault encrypted at rest and round-trips entries', async () => {
    await Vault.put(LOGIN);
    const stored = JSON.parse(localStorage.getItem('nova_autofill_state'));
    expect(stored.vault).toMatchObject({ enc: 'v1' });
    expect(JSON.stringify(stored)).not.toContain('correct-horse-battery');
    expect(JSON.stringify(stored)).not.toContain('ada@example.mail');

    const list = await Vault.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'password', title: 'Example Mail', fields: LOGIN.fields });
    expect(list[0].id).toMatch(/^vlt_/);
    expect(await Vault.remove(list[0].id)).toBe(true);
    expect(await Vault.list()).toEqual([]);
    // The focused field now has nobody to fill it.
    await focusField(shopCtx, 'shim_empty');
    await flush();
    expect(popup().textContent).toContain('No autofill provider is available');
  });

  it('puts the entry that carries the focused field\'s name first', async () => {
    await Vault.put({ kind: 'password', title: 'No username', fields: { password: 'only-a-secret' } });
    await Vault.put(LOGIN);
    await focusField(shopCtx, 'shim_user', { kind: 'password', name: 'username', type: 'text', autocomplete: 'username' });
    await flush();
    expect(options()[0].textContent).toContain('Example Mail');
    options()[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(pushesOfType(shopCtx, 'nova:autofill:fill:response')[0].result).toEqual({ focusId: 'shim_user', value: 'ada@example.mail' });
  });

  it('stays out of the popup once switched off in Settings', async () => {
    await Vault.put(LOGIN);
    Vault.setEnabled(false);
    expect(Vault.isEnabled()).toBe(false);
    await focusField(shopCtx);
    await flush();
    expect(popup().textContent).toContain('No autofill provider is available');
    Vault.setEnabled(true);
  });

  it('refuses an entry without fields or with an unknown kind', async () => {
    await expect(Vault.put({ kind: 'password', fields: {} })).rejects.toBeInstanceOf(TypeError);
    await expect(Vault.put({ kind: 'passkey', fields: { passkey: 'x' } })).rejects.toBeInstanceOf(TypeError);
    expect(await Vault.list()).toEqual([]);
  });
});
