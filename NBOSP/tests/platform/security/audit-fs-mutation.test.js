import { describe, it, expect, vi, afterEach } from 'vitest';

// App-facing API audit — nova:fs:rename / nova:fs:move must validate their
// arguments before asking the user to confirm a shared-file change.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const Storage = globalThis.SandboxStorageKit;
const app = { id: 'com.example.renamer', name: 'Renamer' };

function setup() {
  const shared = { id: 'shared-1', name: 'note.txt', type: 'file', parentId: 'root' };
  const own = { id: 'own-1', name: 'own.txt', type: 'file', parentId: 'root' };
  const dest = { id: 'dest', name: 'out', type: 'folder', parentId: 'root' };
  const files = new Map([['shared-1', shared], ['own-1', own], ['dest', dest]]);
  const seg = globalThis.SandboxIpcKit.appDataSegment(app.id);
  // An app without fs:access may only move into its own data directory.
  const destPath = `/data/${seg}/out`;
  const paths = {
    root: '/', trash: '/Trash', 'shared-1': '/Documents/note.txt',
    'own-1': `/data/${seg}/own.txt`, dest: destPath,
  };
  const rename = vi.fn(async (id, name) => { files.get(id).name = name; return files.get(id); });
  const move = vi.fn(async (id) => { paths[id] = destPath; paths.dest = destPath; });
  vi.stubGlobal('FS', {
    rootId: 'root', specialFolders: { trash: 'trash' }, files,
    getPath: id => paths[id] ?? `/x/${id}`,
    getByPath: path => (/\/out$/.test(path) ? dest : null),
    rename, move,
  });
  vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
  const confirm = vi.fn(() => true);
  vi.stubGlobal('confirm', confirm);
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  // The user handed the shared file to the app earlier (picked read-only).
  const sandbox = { sandboxId: 'sandbox_fs', appId: app.id, unit: null, webview, pickedFileIds: new Set(['shared-1']) };
  return { responses, webview, sandbox, confirm, rename, move, destPath };
}

async function call(channel, payload, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(channel, payload, `${channel}:1`, app, webview, sandbox);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('nova:fs:rename', () => {
  it.each([[''], ['   '], [123], [null], [undefined]])('rejects name %j before any confirmation prompt', async (name) => {
    const { responses, webview, sandbox, confirm, rename } = setup();
    await call('nova:fs:rename', { id: 'shared-1', name }, webview, sandbox);
    expect(responses[0].error).toMatchObject({ code: 'INVALID_ARGS', message: 'name is required' });
    expect(confirm).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
  });

  it('confirms once for a valid rename of a shared file and applies it', async () => {
    const { responses, webview, sandbox, confirm, rename } = setup();
    await call('nova:fs:rename', { id: 'shared-1', name: 'renamed.txt' }, webview, sandbox);
    expect(confirm).toHaveBeenCalledOnce();
    expect(responses[0].result).toEqual({ success: true, name: 'renamed.txt' });
    expect(rename).toHaveBeenCalledWith('shared-1', 'renamed.txt');
  });

  it('honours a declined confirmation with cancelled:true and no rename', async () => {
    const { responses, webview, sandbox, rename } = setup();
    vi.stubGlobal('confirm', vi.fn(() => false));
    await call('nova:fs:rename', { id: 'shared-1', name: 'renamed.txt' }, webview, sandbox);
    expect(responses[0].result).toEqual({ cancelled: true });
    expect(rename).not.toHaveBeenCalled();
  });
});

describe('nova:fs:move', () => {
  it('reports a missing destination before any confirmation prompt', async () => {
    const { responses, webview, sandbox, confirm, move } = setup();
    await call('nova:fs:move', { id: 'shared-1', destPath: `/data/${globalThis.SandboxIpcKit.appDataSegment(app.id)}/missing` }, webview, sandbox);
    expect(responses[0].error).toMatchObject({ code: 'NOT_FOUND', message: 'Destination folder not found' });
    expect(confirm).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
  });

  it('refuses a destination outside the app\'s data directory before any confirmation prompt', async () => {
    const { responses, webview, sandbox, confirm } = setup();
    // Another app's private folder is not a legal destination for a mover.
    const foreign = { id: 'foreign', name: 'private', type: 'folder', parentId: 'root' };
    const files = globalThis.FS.files;
    files.set('foreign', foreign);
    const getPath = globalThis.FS.getPath;
    globalThis.FS.getPath = id => (id === 'foreign' ? '/data/com_example_other/private' : getPath(id));
    globalThis.FS.getByPath = () => foreign;
    await call('nova:fs:move', { id: 'shared-1', destPath: '/data/com_example_other/private' }, webview, sandbox);
    expect(responses[0].error).toMatchObject({ code: 'PERMISSION_DENIED', message: "Destination folder is outside this app's data directory" });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('confirms once for a valid move of a shared file', async () => {
    const { responses, webview, sandbox, confirm, move, destPath } = setup();
    await call('nova:fs:move', { id: 'shared-1', destPath }, webview, sandbox);
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm.mock.calls[0][0]).toContain('to move "note.txt"');
    expect(responses[0].result).toEqual({ success: true, path: destPath });
    expect(move).toHaveBeenCalledWith('shared-1', 'dest');
  });
});
