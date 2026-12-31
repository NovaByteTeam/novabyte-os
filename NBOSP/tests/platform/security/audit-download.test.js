import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';

// App-facing API audit — nova:download must answer the documented
// INVALID_ARGS for invalid base64 instead of writing garbage bytes.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const app = { id: 'com.example.downloader', name: 'Downloader' };

async function call(payload, sandbox = { sandboxId: 'sandbox_dl', appId: app.id }) {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  sandbox.webview = webview;
  await AppSandbox._internal.handleAPICall('nova:download', payload, 'download:1', app, webview, sandbox);
  return responses[0];
}

function stubDialog(answer = { path: '/home/user/Downloads/out.bin' }) {
  vi.stubGlobal('SystemDialogs', { save: vi.fn(async () => answer) });
  return fs.promises;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('nova:download', () => {
  it.each([
    ['not base64!!'], ['a===b'], ['abc'], ['%%%%'], ['AB CD-EF'], ['a'.repeat(5)],
  ])('rejects %j with the documented INVALID_ARGS before any dialog', async (base64Data) => {
    const writeFile = stubDialog();
    const spy = vi.spyOn(writeFile, 'writeFile');
    const response = await call({ filename: 'x.bin', base64Data });
    expect(response.error).toMatchObject({ code: 'INVALID_ARGS', message: 'base64Data is not valid base64' });
    expect(SystemDialogs.save).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  it('rejects an empty payload', async () => {
    stubDialog();
    const response = await call({ filename: 'x.bin', base64Data: '' });
    expect(response.error).toMatchObject({ code: 'INVALID_ARGS', message: 'base64Data is required' });
  });

  it('writes decoded bytes to the picked path and reports success', async () => {
    const writeFile = stubDialog();
    const spy = vi.spyOn(writeFile, 'writeFile').mockResolvedValue(undefined);
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const response = await call({ filename: 'report.bin', base64Data: Buffer.from(bytes).toString('base64') });
    expect(response.result).toEqual({ success: true });
    expect(SystemDialogs.save).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: 'report.bin' }));
    expect(spy).toHaveBeenCalledWith('/home/user/Downloads/out.bin', Buffer.from(bytes));
  });

  it('accepts line-wrapped base64 and padded tails', async () => {
    const writeFile = stubDialog();
    const spy = vi.spyOn(writeFile, 'writeFile').mockResolvedValue(undefined);
    const wrapped = Buffer.from('hello world').toString('base64').replace(/(.{8})/g, '$1\n');
    const response = await call({ filename: 'a.txt', base64Data: wrapped });
    expect(response.result).toEqual({ success: true });
    expect(spy.mock.calls[0][1].toString()).toBe('hello world');
    // Two-octet and one-octet tails ("xx==" and "xxx=").
    await call({ filename: 'b.txt', base64Data: 'eA==' });
    expect(spy.mock.calls[1][1].toString()).toBe('x');
    await call({ filename: 'c.txt', base64Data: 'eHk=' });
    expect(spy.mock.calls[2][1].toString()).toBe('xy');
  });

  it('cancels the pending save dialog when the app closes, and writes nothing', async () => {
    // A dialog that honours the AbortSignal the handler passes in.
    vi.stubGlobal('SystemDialogs', {
      save: vi.fn(options => new Promise((resolve) => {
        options.signal?.addEventListener('abort', () => resolve(null), { once: true });
      })),
    });
    const spy = vi.spyOn(fs.promises, 'writeFile').mockResolvedValue(undefined);
    const sandbox = { sandboxId: 'sandbox_dl', appId: app.id };
    const pending = call({ filename: 'gone.bin', base64Data: 'aGVsbG8=' }, sandbox);
    await Promise.resolve();
    expect(sandbox.dialogAborts).toHaveLength(1);

    AppSandbox._internal.cleanupSandboxRecord(sandbox);

    expect(sandbox.dialogAborts).toEqual([]);
    expect((await pending).result).toEqual({ success: false, cancelled: true });
    expect(spy).not.toHaveBeenCalled();
  });

  it('forgets the dialog controller once the dialog settles', async () => {
    const writeFile = stubDialog();
    vi.spyOn(writeFile, 'writeFile').mockResolvedValue(undefined);
    const sandbox = { sandboxId: 'sandbox_dl', appId: app.id };
    await call({ filename: 'kept.bin', base64Data: 'aGVsbG8=' }, sandbox);
    expect(sandbox.dialogAborts).toEqual([]);
  });

  it('reports a cancelled dialog and a write failure', async () => {
    stubDialog(null);
    expect((await call({ filename: 'x.bin', base64Data: 'aGVsbG8=' })).result).toEqual({ success: false, cancelled: true });
    stubDialog();
    vi.spyOn(fs.promises, 'writeFile').mockRejectedValue(new Error('disk full'));
    expect((await call({ filename: 'x.bin', base64Data: 'aGVsbG8=' })).error).toMatchObject({ code: 'IO_ERROR', message: 'disk full' });
  });
});
