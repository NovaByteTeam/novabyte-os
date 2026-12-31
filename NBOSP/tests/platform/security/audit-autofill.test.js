import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// App-facing API audit — autofill broker: queries are owned by the provider
// sandbox they were pushed to.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;

function openWindow(sandboxId, appId) {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  const sandbox = { sandboxId, appId, unit: null, webview };
  activeSandboxes.set(sandboxId, sandbox);
  return { sandbox, webview, responses };
}

async function call(channel, payload, app, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(
    channel, payload, `${channel}:${Math.random().toString(36).slice(2, 8)}`,
    app, webview, sandbox,
  );
}

const passwordApp = { id: 'com.example.vault', name: 'Vault' };
const cardApp = { id: 'com.example.wallet', name: 'Wallet' };

beforeEach(() => {
  HostServices?._resetState?.();
  vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
  activeSandboxes.clear();
});

describe('autofill query ownership', () => {
  it('closing one provider window leaves the queries of other providers pending', async () => {
    const vault = openWindow('sandbox_vault', passwordApp.id);
    const wallet = openWindow('sandbox_wallet', cardApp.id);
    await call('nova:autofill:registerProvider', { types: ['password'] }, passwordApp, vault.webview, vault.sandbox);
    await call('nova:autofill:registerProvider', { types: ['card'] }, cardApp, wallet.webview, wallet.sandbox);
    const vaultQuery = HostServices.NovaAutofillBroker.query({ type: 'password', sandboxId: 'sandbox_vault' });
    const walletQuery = HostServices.NovaAutofillBroker.query({ type: 'card', sandboxId: 'sandbox_wallet' });
    await Promise.resolve();

    HostServices.teardownSandbox(wallet.sandbox);

    // The surviving provider can still answer its own query.
    const vaultCallId = vault.responses[1].result.callId;
    await call('nova:autofill:reply', { callId: vaultCallId, fields: { password: 'hunter2' } }, passwordApp, vault.webview, vault.sandbox);
    await expect(vaultQuery).resolves.toEqual({ fields: { password: 'hunter2' } });
    await expect(walletQuery).resolves.toEqual({ cancelled: true, reason: 'provider-not-running' });
  });

  it('only the queried provider sandbox may answer a query', async () => {
    const vault = openWindow('sandbox_vault', passwordApp.id);
    // A second window of the same provider app never saw the query.
    const vaultOtherWindow = openWindow('sandbox_vault_2', passwordApp.id);
    await call('nova:autofill:registerProvider', { types: ['password'] }, passwordApp, vault.webview, vault.sandbox);
    const query = HostServices.NovaAutofillBroker.query({ type: 'password', sandboxId: 'sandbox_vault' });
    await Promise.resolve();
    const callId = vault.responses[1].result.callId;

    await call('nova:autofill:reply', { callId, fields: { password: 'stolen' } }, passwordApp, vaultOtherWindow.webview, vaultOtherWindow.sandbox);
    expect(vaultOtherWindow.responses[0].error).toMatchObject({ code: 'NOT_FOUND' });

    // The real provider still can.
    await call('nova:autofill:reply', { callId, fields: { password: 'real' } }, passwordApp, vault.webview, vault.sandbox);
    expect(vault.responses[2].result).toEqual({ success: true, delivered: true });
    await expect(query).resolves.toEqual({ fields: { password: 'real' } });
  });

  it('still rejects a reply for an unknown or expired query', async () => {
    const vault = openWindow('sandbox_vault', passwordApp.id);
    await call('nova:autofill:registerProvider', { types: ['password'] }, passwordApp, vault.webview, vault.sandbox);
    await call('nova:autofill:reply', { callId: 'af_missing', fields: { password: 'x' } }, passwordApp, vault.webview, vault.sandbox);
    expect(vault.responses[1].error).toMatchObject({ code: 'NOT_FOUND', message: 'Autofill query is no longer active' });
  });
});
