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

describe('nova:widgets:update — the widget is mounted where the user can see it', () => {
  it('styles the widget layer in the desktop layer: above the wallpaper/desktop icons, below windows, logical (RTL-safe) edge', () => {
    const shell = readFileSync(join(process.cwd(), 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const container = shell.match(/#nova-app-widgets\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(container).toMatch(/position:\s*fixed/);
    expect(container).toMatch(/z-index:\s*2\b/);
    expect(container).toMatch(/inset-inline-end:/);
    expect(container).not.toMatch(/(^|[^-])right:/);
    const card = shell.match(/\.nova-app-widget\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(card).toMatch(/pointer-events:\s*auto/);
    expect(card).toMatch(/font-size:/);
  });

  it('renders the sanitized app markup in a styled card inside the widget layer container', async () => {
    const { sandbox, webview, responses } = openWindow('sandbox_w_a', app.id);
    await call('nova:widgets:update', { html: HTML, css: 'button { color: red; }' }, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);

    const widget = widgetHosts()[0];
    expect(widget.parentElement.id).toBe('nova-app-widgets');
    expect(inner(widget, '[data-nova-action="play"]').textContent).toBe('Play');
    expect(widget.querySelector('script')).toBeNull();
  });

  it('keeps app-supplied css out of the shell document (it can only style the widget\'s own content)', async () => {
    const { sandbox, webview } = openWindow('sandbox_w_a', app.id);
    const hostile = 'body { display: none; } .taskbar { visibility: hidden; } button { color: red; }';
    await call('nova:widgets:update', { html: HTML, css: hostile }, app, webview, sandbox);

    // No app stylesheet in the shell's own tree.
    for (const style of document.querySelectorAll('body style, head style')) {
      expect(style.textContent).not.toContain('.taskbar');
    }
    const widget = widgetHosts()[0];
    expect(widget.children.length).toBe(0);
    expect(widget.shadowRoot).not.toBeNull();
    expect(widget.shadowRoot.querySelector('style').textContent).toBe(hostile);
    // The app markup is not in the light DOM either.
    expect(widget.innerHTML).toBe('');
  });

  it('still delivers widget events from inside the widget content after isolation', async () => {
    const { sandbox, webview, responses } = openWindow('sandbox_w_a', app.id);
    await call('nova:widgets:update', { html: HTML }, app, webview, sandbox);
    inner(widgetHosts()[0], '[data-nova-action="play"]').click();
    expect(responses[1].type).toBe('nova:widgets:event:response');
    expect(responses[1].result).toMatchObject({ type: 'click', action: 'play' });
  });
});
