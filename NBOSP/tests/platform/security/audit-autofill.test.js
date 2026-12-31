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
const otherApp = { id: 'com.example.other', name: 'Other' };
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
    await expect(vaultQuery).resolves.toMatchObject({ fields: { password: 'hunter2' } });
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
    await expect(query).resolves.toMatchObject({ fields: { password: 'real' } });
  });

  it('acknowledges a provider\'s reply for a query that already ended, and still rejects one from a non-provider', async () => {
    const vault = openWindow('sandbox_vault', passwordApp.id);
    await call('nova:autofill:registerProvider', { types: ['password'] }, passwordApp, vault.webview, vault.sandbox);
    // Late answers are not provider errors: nothing is delivered, nothing throws.
    await call('nova:autofill:reply', { callId: 'af_missing', fields: { password: 'x' } }, passwordApp, vault.webview, vault.sandbox);
    expect(vault.responses[1].error).toBeNull();
    expect(vault.responses[1].result).toEqual({ success: true, delivered: false, reason: 'inactive' });
    await call('nova:autofill:reply', { callId: 'af_missing', cancelled: true }, passwordApp, vault.webview, vault.sandbox);
    expect(vault.responses[2].result).toEqual({ success: true, delivered: false, reason: 'inactive' });
    // An app that is not a provider at all gets the documented error.
    const stranger = openWindow('sandbox_stranger', otherApp.id);
    await call('nova:autofill:reply', { callId: 'af_missing', fields: { password: 'x' } }, otherApp, stranger.webview, stranger.sandbox);
    expect(stranger.responses[0].error).toMatchObject({ code: 'NOT_FOUND', message: 'Autofill query is no longer active' });
  });
});

describe('autofill suggestion lists (host popup)', () => {
  it('a suggestions reply resolves the query with the list, the first record as fields, and the provider identity', async () => {
    const vault = openWindow('sandbox_vault', passwordApp.id);
    activeSandboxes.get('sandbox_vault').manifest = { name: 'Vault' };
    await call('nova:autofill:registerProvider', { types: ['password'] }, passwordApp, vault.webview, vault.sandbox);
    const query = HostServices.NovaAutofillBroker.query({ type: 'password', sandboxId: 'sandbox_vault', callId: 'af_ui_mine' });
    await Promise.resolve();
    expect(vault.responses[1].result).toMatchObject({ callId: 'af_ui_mine', type: 'password', requester: null });

    await call('nova:autofill:reply', {
      callId: 'af_ui_mine',
      suggestions: [{ title: 'ada', fields: { username: 'ada', password: 'x'.repeat(10) } }, { fields: { username: 'grace', password: 'y' } }],
    }, passwordApp, vault.webview, vault.sandbox);
    expect(vault.responses[2].result).toEqual({ success: true, delivered: true });
    const result = await query;
    expect(result.provider).toEqual({ appId: 'com.example.vault', sandboxId: 'sandbox_vault', name: 'Vault' });
    expect(result.suggestions).toEqual([
      { id: '0', title: 'ada', subtitle: '', fields: { username: 'ada', password: 'x'.repeat(10) } },
      { id: '1', title: '', subtitle: '', fields: { username: 'grace', password: 'y' } },
    ]);
    // Callers that predate lists still get a fields object.
    expect(result.fields).toEqual(result.suggestions[0].fields);
  });

  it.each([
    ['an empty list', { suggestions: [] }],
    ['a list without fields', { suggestions: [{ title: 'no fields' }] }],
    ['a non-string field value', { suggestions: [{ fields: { password: 42 } }] }],
    ['more than 16 items', { suggestions: Array.from({ length: 17 }, () => ({ fields: { password: 'x' } })) }],
    ['a non-array', { suggestions: { fields: { password: 'x' } } }],
  ])('rejects %s without consuming the query', async (_label, payload) => {
    const vault = openWindow('sandbox_vault', passwordApp.id);
    await call('nova:autofill:registerProvider', { types: ['password'] }, passwordApp, vault.webview, vault.sandbox);
    const query = HostServices.NovaAutofillBroker.query({ type: 'password', sandboxId: 'sandbox_vault' });
    await Promise.resolve();
    const callId = vault.responses[1].result.callId;

    await call('nova:autofill:reply', { callId, ...payload }, passwordApp, vault.webview, vault.sandbox);
    expect(vault.responses[2].error).toEqual({
      code: 'INVALID_ARGS', message: 'suggestions must be an array of 1 to 16 items of {id?, title?, subtitle?, fields}',
    });
    // The provider can still answer properly.
    await call('nova:autofill:reply', { callId, suggestions: [{ fields: { password: 'fine' } }] }, passwordApp, vault.webview, vault.sandbox);
    await expect(query).resolves.toMatchObject({ suggestions: [{ fields: { password: 'fine' } }] });
  });

  it('cancel() ends a query the user walked away from; the provider\'s late reply is acknowledged as undelivered', async () => {
    const vault = openWindow('sandbox_vault', passwordApp.id);
    await call('nova:autofill:registerProvider', { types: ['password'] }, passwordApp, vault.webview, vault.sandbox);
    const query = HostServices.NovaAutofillBroker.query({ type: 'password', sandboxId: 'sandbox_vault', callId: 'af_ui_cancel' });
    await Promise.resolve();
    expect(HostServices.NovaAutofillBroker.cancel('af_ui_cancel')).toBe(true);
    await expect(query).resolves.toEqual({ cancelled: true, reason: 'cancelled' });
    expect(HostServices.NovaAutofillBroker.cancel('af_ui_cancel')).toBe(false);
    await call('nova:autofill:reply', { callId: 'af_ui_cancel', fields: { password: 'late' } }, passwordApp, vault.webview, vault.sandbox);
    expect(vault.responses[2].error).toBeNull();
    expect(vault.responses[2].result).toEqual({ success: true, delivered: false, reason: 'inactive' });
  });
});
