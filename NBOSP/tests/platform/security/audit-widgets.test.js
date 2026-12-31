// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// App-facing API audit — widgets (system:widgets) across two windows of one app.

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

const app = { id: 'com.example.widgets2', name: 'Widgets Two' };
const HTML = '<button type="button" data-nova-action="play">Play</button>'
  + '<label>Name <input data-nova-field="name"></label>';

function widgetHosts() {
  return [...document.querySelectorAll('.nova-app-widget')];
}

// Works both for light-DOM widgets and widgets rendered in a shadow root.
function inner(widget, selector) {
  return widget.shadowRoot?.querySelector(selector) ?? widget.querySelector(selector);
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

describe('nova:widgets:event — delivered to the window that owns the widget', () => {
  it('sends a click on the second window\'s widget to that window, not the first window of the app', async () => {
    const first = openWindow('sandbox_w_a', app.id);
    const second = openWindow('sandbox_w_b', app.id);
    await call('nova:widgets:update', { html: HTML }, app, first.webview, first.sandbox);
    await call('nova:widgets:update', { html: HTML }, app, second.webview, second.sandbox);
    expect(first.responses[0].result.success).toBe(true);
    expect(second.responses[0].result.success).toBe(true);

    const [firstWidget, secondWidget] = widgetHosts();
    expect(firstWidget.dataset.appId).toBe(app.id);
    inner(secondWidget, '[data-nova-action="play"]').click();

    expect(second.responses[1].type).toBe('nova:widgets:event:response');
    expect(second.responses[1].result).toMatchObject({
      widgetId: second.responses[0].result.widgetId, type: 'click', action: 'play', field: null,
    });
    expect(first.responses).toHaveLength(1);

    // Typing into the first window's widget reports input to the first window.
    const nameInput = inner(firstWidget, '[data-nova-field="name"]');
    nameInput.value = 'Ada';
    nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(first.responses[1].type).toBe('nova:widgets:event:response');
    expect(first.responses[1].result).toMatchObject({
      widgetId: first.responses[0].result.widgetId, type: 'input', action: null, field: 'name', value: 'Ada',
    });
    expect(second.responses).toHaveLength(2);
  });

  it('does nothing once the owning window is gone (no fallback to a sibling window)', async () => {
    const first = openWindow('sandbox_w_a', app.id);
    const second = openWindow('sandbox_w_b', app.id);
    await call('nova:widgets:update', { html: HTML }, app, first.webview, first.sandbox);
    await call('nova:widgets:update', { html: HTML }, app, second.webview, second.sandbox);

    const [, secondWidget] = widgetHosts();
    HostServices.teardownSandbox(second.sandbox);
    expect(widgetHosts()).toHaveLength(1);

    // A stale reference to the removed widget must not reach the other window.
    inner(secondWidget, '[data-nova-action="play"]').click();
    expect(first.responses).toHaveLength(1);
  });
});
