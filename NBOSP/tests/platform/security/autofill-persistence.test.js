// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Autofill providers outlive their app (os.nova-host-services).
//
// An app registers as an autofill provider once. That registration is the
// app's, not its sandbox's: after the app closes the broker still knows
// about it, opens the app headlessly when a field asks for something only it
// can fill, and closes it again once it has been idle.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;

const requester = { id: 'com.example.shop', name: 'Shop' };
const vault = { id: 'com.example.vault', name: 'Vault' };
const SUGGESTIONS = [{ title: 'ada@example.mail', fields: { username: 'ada', password: 'correct-horse-battery' } }];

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
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const popup = () => document.querySelector('.nova-autofill-popup');
const options = () => [...document.querySelectorAll('.nova-autofill-option')];

let shopCtx;
let vaultCtx;
// The headless launches the broker performs, with the sandboxes they create.
let launched;
let appSandbox;

beforeEach(() => {
  HostServices?._resetState?.();
  vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
  vi.stubGlobal('AppSecrets', { get: () => null, set: () => ({ ok: true, persisted: true }) });
  vi.stubGlobal('OS', { apps: { [vault.id]: { id: vault.id, name: 'Vault', entry: 'index.html' } } });
  vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(Date.now()), 4));
  vi.stubGlobal('cancelAnimationFrame', (handle) => clearTimeout(handle));
  document.body.innerHTML = '<div id="desktop"></div><div id="background-app-host"></div>';
  launched = [];
  appSandbox = {
    launch: vi.fn(async (app, wrapperEl) => {
      const sandboxId = `sandbox_wake_${launched.length}`;
      const ctx = openSandbox(sandboxId, app);
      launched.push({ sandboxId, wrapperEl, ctx });
      return { success: true, sandboxId };
    }),
    destroy: vi.fn((sandboxId) => { activeSandboxes.delete(sandboxId); }),
  };
  vi.stubGlobal('SandboxLifecycleKit', { AppSandbox: appSandbox });
  vaultCtx = openSandbox('sandbox_vault', vault);
  shopCtx = openSandbox('sandbox_shop', requester);
});

afterEach(() => {
  HostServices?.closeAutofill?.('test');
  vi.useRealTimers();
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
  activeSandboxes.clear();
  document.body.innerHTML = '';
});

async function registerAndClose() {
  await call('nova:autofill:registerProvider', { types: ['password', 'card'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
  HostServices.teardownSandbox(vaultCtx.sandbox);
  activeSandboxes.delete('sandbox_vault');
}

describe('autofill providers outlive their app', () => {
  it('remembers the registration after the app closes and opens the app headlessly for the next query', async () => {
    vi.useFakeTimers();
    const tick = (ms = 1) => vi.advanceTimersByTimeAsync(ms);
    await registerAndClose();
    expect(HostServices.NovaAutofillBroker.providers('password'))
      .toEqual([{ appId: vault.id, sandboxId: null, persisted: true }]);
    expect(HostServices.NovaAutofillBroker.providers('address')).toEqual([]);

    await call('nova:autofill:focus', focusPayload('shim_1'), requester, shopCtx.webview, shopCtx.sandbox);
    await tick();
    // One headless launch into the hidden background host, nothing visible.
    expect(appSandbox.launch).toHaveBeenCalledTimes(1);
    expect(launched[0].wrapperEl.parentElement.id).toBe('background-app-host');
    expect(popup()?.textContent).toContain('Searching…');

    // The app registers from the sandbox that was opened for it; the query
    // that was waiting is pushed there.
    const woken = launched[0];
    await call('nova:autofill:registerProvider', { types: ['password', 'card'] }, vault, woken.ctx.webview, woken.ctx.sandbox);
    const query = woken.ctx.pushes.find(message => message.type === 'nova:autofill:query:response')?.result;
    expect(query).toMatchObject({ type: 'password', requester: { appId: requester.id } });
    await call('nova:autofill:reply', { callId: query.callId, suggestions: SUGGESTIONS }, vault, woken.ctx.webview, woken.ctx.sandbox);
    await tick();
    expect(document.querySelector('.nova-autofill-provider')?.textContent).toBe('Vault');
    expect(options()).toHaveLength(1);

    // The broker owns the headless copy: it stays for a while, then goes.
    expect(HostServices.autofillProviderLaunches.has(woken.sandboxId)).toBe(true);
    await tick(60_000);
    expect(appSandbox.destroy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    expect(appSandbox.destroy).toHaveBeenCalledWith(woken.sandboxId);
    expect(launched[0].wrapperEl.isConnected).toBe(false);
    // And the registration is still there for the field after that.
    expect(HostServices.NovaAutofillBroker.providers('password')[0]).toMatchObject({ appId: vault.id, persisted: true });
  });

  it('reuses the headless copy for the next field instead of opening the app again', async () => {
    await registerAndClose();
    await call('nova:autofill:focus', focusPayload('shim_1'), requester, shopCtx.webview, shopCtx.sandbox);
    await flush();
    const woken = launched[0];
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, woken.ctx.webview, woken.ctx.sandbox);
    await call('nova:autofill:reply', { callId: woken.ctx.pushes.find(m => m.type === 'nova:autofill:query:response').result.callId, cancelled: true }, vault, woken.ctx.webview, woken.ctx.sandbox);
    await flush();
    HostServices.closeAutofill('test');

    await call('nova:autofill:focus', focusPayload('shim_2', { name: 'username', type: 'text', autocomplete: 'username' }), requester, shopCtx.webview, shopCtx.sandbox);
    await flush();
    expect(appSandbox.launch).toHaveBeenCalledTimes(1);
    expect(woken.ctx.pushes.filter(message => message.type === 'nova:autofill:query:response')).toHaveLength(2);
  });

  it('gives up on a provider that never registers and says so in the popup', async () => {
    vi.useFakeTimers();
    await registerAndClose();
    await call('nova:autofill:focus', focusPayload('shim_1'), requester, shopCtx.webview, shopCtx.sandbox);
    await vi.advanceTimersByTimeAsync(8_001);
    await vi.advanceTimersByTimeAsync(1);
    expect(appSandbox.launch).toHaveBeenCalledTimes(1);
    expect(appSandbox.destroy).toHaveBeenCalledWith('sandbox_wake_0');
    expect(popup()?.textContent).toContain('The autofill provider did not answer');
  });

  it('never opens a provider the user switched off in Settings', async () => {
    await registerAndClose();
    HostServices.AutofillVault.setProviderEnabled(vault.id, false);
    expect(HostServices.AutofillVault.providers()).toEqual([{ appId: vault.id, types: ['password', 'card'], enabled: false }]);
    expect(HostServices.NovaAutofillBroker.providers('password')).toEqual([]);

    await call('nova:autofill:focus', focusPayload('shim_1'), requester, shopCtx.webview, shopCtx.sandbox);
    await flush();
    expect(appSandbox.launch).not.toHaveBeenCalled();
    expect(popup()?.textContent).toContain('No autofill provider is available');

    // Re-registering from a running window does not override the user's choice.
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    expect(HostServices.AutofillVault.providers()[0].enabled).toBe(false);
    expect(HostServices.NovaAutofillBroker.providers('password')).toEqual([]);
    HostServices.AutofillVault.setProviderEnabled(vault.id, true);
    expect(HostServices.NovaAutofillBroker.providers('password')).toHaveLength(1);
  });

  it('forgets the provider when its grant is revoked or the app is uninstalled', async () => {
    await registerAndClose();
    HostServices.revokeSandboxSurfaces(vault.id, 'system:autofill');
    expect(HostServices.NovaAutofillBroker.providers('password')).toEqual([]);
    expect(HostServices.AutofillVault.providers()).toEqual([]);

    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, vaultCtx.webview, vaultCtx.sandbox);
    HostServices.forgetHostServicesForApp(vault.id);
    expect(HostServices.AutofillVault.providers()).toEqual([]);
  });

  it('hands a headless copy over to a window of the app the user opens', async () => {
    await registerAndClose();
    await call('nova:autofill:focus', focusPayload('shim_1'), requester, shopCtx.webview, shopCtx.sandbox);
    await flush();
    const woken = launched[0];
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, woken.ctx.webview, woken.ctx.sandbox);
    const callId = woken.ctx.pushes.find(m => m.type === 'nova:autofill:query:response').result.callId;
    await call('nova:autofill:reply', { callId, cancelled: true }, vault, woken.ctx.webview, woken.ctx.sandbox);
    await flush();

    // The user opens the app: its window registers, the headless copy is closed.
    const windowCtx = openSandbox('sandbox_window', vault);
    await call('nova:autofill:registerProvider', { types: ['password'] }, vault, windowCtx.webview, windowCtx.sandbox);
    expect(appSandbox.destroy).toHaveBeenCalledWith(woken.sandboxId);
    expect(HostServices.NovaAutofillBroker.providers('password')).toEqual([{ appId: vault.id, sandboxId: 'sandbox_window' }]);
  });
});
