// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// App-facing API audit — nova:widgets:update reports whether it created a
// widget. An unknown widgetId still creates (documented behaviour); the
// caller tells that apart from an in-place update only through `created`.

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

const app = { id: 'com.example.widgets.created', name: 'Widgets Created' };
const HTML = '<b>widget</b>';

async function update(payload, ctx) {
  const before = ctx.responses.length;
  await AppSandbox._internal.handleAPICall(
    'nova:widgets:update', payload, `nova:widgets:update:${Math.random().toString(36).slice(2, 8)}`,
    app, ctx.webview, ctx.sandbox,
  );
  return ctx.responses.slice(before).at(-1).result;
}

beforeEach(() => {
  HostServices?._resetState?.();
  vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
  vi.stubGlobal('DOMPurify', { sanitize: html => html });
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
  activeSandboxes.clear();
  document.body.innerHTML = '';
});

describe('nova:widgets:update — created flag', () => {
  it('is true when no widgetId is given and a widget is made', async () => {
    const ctx = openWindow('sandbox_wc_1', app.id);
    const result = await update({ html: HTML }, ctx);
    expect(result.success).toBe(true);
    expect(result.created).toBe(true);
    expect(typeof result.widgetId).toBe('string');
    expect(result.widgetId).toMatch(/^wdg_/);
  });

  it('is true for an unknown widgetId, which still creates a widget under a new id', async () => {
    const ctx = openWindow('sandbox_wc_2', app.id);
    const result = await update({ widgetId: 'wdg_does-not-exist', html: HTML }, ctx);
    expect(result.success).toBe(true);
    expect(result.created).toBe(true);
    expect(result.widgetId).not.toBe('wdg_does-not-exist');
    expect(document.querySelectorAll('.nova-app-widget')).toHaveLength(1);
  });

  it('is false when the named widget is updated in place', async () => {
    const ctx = openWindow('sandbox_wc_3', app.id);
    const created = await update({ html: HTML }, ctx);
    const updated = await update({ widgetId: created.widgetId, html: '<b>changed</b>' }, ctx);
    expect(updated).toEqual({ success: true, widgetId: created.widgetId, created: false });
    expect(document.querySelectorAll('.nova-app-widget')).toHaveLength(1);
  });
});
