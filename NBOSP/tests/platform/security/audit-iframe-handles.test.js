// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHash } from 'node:crypto';

// App-facing API audit — the iframe runtime must rehydrate retained file
// handles exactly like the webview runtime (fs:persist-handles).

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const Lifecycle = globalThis.SandboxLifecycleKit;
const activeSandboxes = AppSandbox._internal._activeSandboxes;
const app = { id: 'com.example.iframeapp', name: 'Iframe App' };
const retained = { id: 'retained-doc', name: 'retained.txt', type: 'file', content: 'kept', mimeType: 'text/plain' };
const stranger = { id: 'stranger-doc', name: 'stranger.txt', type: 'file', content: 'private', mimeType: 'text/plain' };

function setup(granted) {
  globalThis.SandboxHostServicesKit?._resetState?.();
  vi.stubGlobal('AppPermissionManager', { isGranted: permission => granted.includes(permission) });
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true }));
  const files = new Map([['root', { id: 'root', type: 'folder', name: 'Root' }], [retained.id, retained], [stranger.id, stranger]]);
  vi.stubGlobal('FS', {
    rootId: 'root', specialFolders: { trash: 'trash' }, files,
    getPath: id => (id === 'root' ? '/' : `/Documents/${files.get(id)?.name ?? id}`),
  });
  // The retention store is keyed by (uid, appId, sha256-tag of the signer).
  const signerTag = createHash('sha256').update('unsigned').digest('hex').slice(0, 16);
  localStorage.setItem(`novabyte:persist-handles::${app.id}:${signerTag}`, JSON.stringify([{ id: retained.id }]));
  const content = document.createElement('div');
  document.body.appendChild(content);
  return { content, files };
}


async function call(channel, payload, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(channel, payload, `${channel}:1`, app, webview, sandbox);
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  for (const frame of document.querySelectorAll('iframe')) {
    const sandbox = activeSandboxes.get(frame.dataset.sandboxId);
    activeSandboxes.delete(frame.dataset.sandboxId);
    try { sandbox?.cleanup?.(); } catch (_) { /* jsdom teardown is partial */ }
  }
  globalThis.SandboxHostServicesKit?._resetState?.();
  document.body.innerHTML = '';
});

describe('iframe runtime — fs:persist-handles', () => {
  it('gives a launched iframe sandbox read access to its retained handles only', async () => {
    setup(['fs:persist-handles']);
    const frame = Lifecycle.createIframeSandbox(app, { id: 'win-iframe', content: null });
    const sandbox = activeSandboxes.get(frame.dataset.sandboxId);
    expect(sandbox.runtime).toBe('iframe');
    const responses = [];
    frame.__directResponder = message => responses.push(message);

    await call('nova:fs:read', { id: retained.id }, frame, sandbox);
    await call('nova:fs:read', { id: stranger.id }, frame, sandbox);

    expect(responses[0].result).toMatchObject({ success: true, data: 'kept', id: retained.id });
    expect(responses[1].error.code).toBe('PERMISSION_DENIED');
  });

  it('rehydrates nothing while the grant is not held', async () => {
    setup([]);
    const frame = Lifecycle.createIframeSandbox(app, { id: 'win-iframe', content: null });
    const sandbox = activeSandboxes.get(frame.dataset.sandboxId);
    expect(sandbox.pickedFileIds).toBeInstanceOf(Set);
    expect([...sandbox.pickedFileIds]).toEqual([]);
    const responses = [];
    frame.__directResponder = message => responses.push(message);
    await call('nova:fs:read', { id: retained.id }, frame, sandbox);
    expect(responses[0].error.code).toBe('PERMISSION_DENIED');
  });
});
