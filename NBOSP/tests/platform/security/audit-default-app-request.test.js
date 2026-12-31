import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — nova:app:requestDefault must be reachable through
// the handleAPICall front door (MAC policy) for an ordinary sandboxed app.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

afterEach(() => {
  vi.unstubAllGlobals();
  AppSandbox.macPolicy.clearAudit?.();
});

async function call(channel, payload, app, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(
    channel, payload, `${channel}:${Math.random().toString(36).slice(2, 8)}`,
    app, webview, sandbox,
  );
}

describe('nova:app:requestDefault front-door coverage (app-facing API audit)', () => {
  it('every registered handler is covered by MAC policy (no default-deny endpoint)', () => {
    const coverage = AppSandbox.macPolicy.verifyCoverage(Object.keys(AppSandbox._internal.API_HANDLERS));
    expect(coverage.uncovered ?? []).toEqual([]);
    expect(coverage.ok).toBe(true);
  });

  it('reaches the handler for an ordinary app without any permission', async () => {
    const responses = [];
    const webview = { __directResponder: message => responses.push(message) };
    const DefaultApps = {
      CATEGORIES: { browser: { name: 'Web Browser' } },
      getAppsForCategory: () => [{ id: 'com.test.browser', name: 'Example Browser' }],
      getDefault: () => 'com.other.browser',
      setDefault: vi.fn(() => true),
    };
    const show = vi.fn(async (_title, _body, actions) => actions[1].value);
    vi.stubGlobal('DefaultApps', DefaultApps);
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    globalThis.window.ModalService = { show };
    const app = { id: 'com.test.browser', name: 'Example Browser' };

    try {
      await call('nova:app:requestDefault', { category: 'browser' }, app, webview, { sandboxId: 'sandbox_default_1' });
      expect(show).toHaveBeenCalledOnce();
      expect(responses[0].result).toEqual({
        success: true, categoryId: 'browser', appId: 'com.test.browser', alreadyDefault: false,
      });
      expect(DefaultApps.setDefault).toHaveBeenCalledWith('browser', 'com.test.browser');
    } finally {
      delete globalThis.window.ModalService;
    }
  });

  it('still lets the handler reject an unsupported category for the calling app', async () => {
    const responses = [];
    const webview = { __directResponder: message => responses.push(message) };
    vi.stubGlobal('DefaultApps', {
      CATEGORIES: { browser: { name: 'Web Browser' } },
      getAppsForCategory: () => [{ id: 'com.test.other', name: 'Other' }],
    });
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });

    await call('nova:app:requestDefault', { category: 'browser' }, { id: 'com.test.browser' }, webview, { sandboxId: 'sandbox_default_2' });

    expect(responses[0].error.code).toBe('INVALID_ARGS');
  });
});
