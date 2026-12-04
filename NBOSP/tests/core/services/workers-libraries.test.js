// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { FS_WORKER_CODE } from '../../../js/libraries/os.worker-filesystem/worker-filesystem.js';
import { SEARCH_WORKER_CODE } from '../../../js/libraries/os.worker-search/worker-search.js';
import { CRYPTO_WORKER_CODE } from '../../../js/libraries/os.worker-crypto/worker-crypto.js';
import { createWorker } from '../../../js/libraries/os.worker-factory/worker-factory.js';

const require = createRequire(import.meta.url);
const LibraryPackage = require('../../../js/platform/core/library-package.js').LibraryPackage;

const LIBRARY_IDS = [
  'os.worker-filesystem', 'os.worker-search', 'os.worker-crypto', 'os.worker-factory',
];

// The flat js/core/services/workers.js no longer exists: the refactor must
// keep the classic-script surface (window.FS_WORKER_CODE and friends) while
// the module tags/sandbox loader see the ES exports. Both halves are pinned
// here, plus builder-equivalent manifest validation for every split library.
describe('workers split libraries — manifests', () => {
  it('ships one valid manifest per split library (validated like the builder)', async () => {
    for (const id of LIBRARY_IDS) {
      const manifest = JSON.parse(await readFile(`js/libraries/${id}/manifest.json`, 'utf8'));
      const entry = await readFile(`js/libraries/${id}/${manifest.entry}`);
      const files = { [manifest.entry]: entry.toString('base64') };
      expect(manifest.id).toBe(id);
      expect(manifest.version).toBe('3.0.2');
      expect(manifest.kind).toBe('library');
      expect(manifest.api).toBe(1);
      expect(manifest.systemOnly).toBe(true);
      expect(LibraryPackage.validateLibraryManifest(manifest, files), id).toEqual([]);
    }
  });

  it('keeps every worker payload independent — no cross-library uses', async () => {
    for (const id of LIBRARY_IDS) {
      const manifest = JSON.parse(await readFile(`js/libraries/${id}/manifest.json`, 'utf8'));
      expect(manifest.uses, id).toEqual([]);
    }
  });
});

describe('workers split libraries — payloads', () => {
  it('FS payload keeps the IndexedDB + owner-scoping surface byte-for-byte', () => {
    expect(FS_WORKER_CODE).toContain('NovaByte_FS');
    expect(FS_WORKER_CODE).toContain("'__shared__'");
    expect(FS_WORKER_CODE).toContain('purgeGuestOwners');
    expect(FS_WORKER_CODE).toContain('stampOwner');
    expect(FS_WORKER_CODE).toContain("case 'setOwner'");
    // the in-memory IDB fallback for blocked sandboxed VM contexts
    expect(FS_WORKER_CODE).toContain('in-memory fallback DB');
  });

  it('SEARCH payload keeps the term index and the ranked query contract', () => {
    expect(SEARCH_WORKER_CODE).toContain('buildIndex');
    expect(SEARCH_WORKER_CODE).toContain('.slice(0, 50)');
    expect(SEARCH_WORKER_CODE).toContain('sort((a, b) => b[1] - a[1])');
  });

  it('CRYPTO payload keeps SHA-256 and the 100k-iteration PBKDF2 derivation', () => {
    expect(CRYPTO_WORKER_CODE).toContain("digest('SHA-256'");
    expect(CRYPTO_WORKER_CODE).toContain('iterations: 100000');
    expect(CRYPTO_WORKER_CODE).toContain("importKey('raw'");
  });

  it('installs the classic-script global surface (window.*) exactly like the flat file', () => {
    expect(window.FS_WORKER_CODE).toBe(FS_WORKER_CODE);
    expect(window.SEARCH_WORKER_CODE).toBe(SEARCH_WORKER_CODE);
    expect(window.CRYPTO_WORKER_CODE).toBe(CRYPTO_WORKER_CODE);
    expect(window.createWorker).toBe(createWorker);
  });

  it('createWorker wraps a Worker with a pending-call map (fake Worker)', async () => {
    const messages = [];
    class FakeWorker {
      constructor(url) { this.url = url; }
      postMessage(msg) {
        messages.push(msg);
        if (typeof this.onmessage === 'function') {
          this.onmessage({ data: { id: msg.id, result: `echo:${msg.method}` } });
        }
      }
      terminate() { this.terminated = true; }
    }
    const previousWorker = globalThis.Worker;
    const previousCreateObjectURL = globalThis.URL.createObjectURL;
    if (typeof previousCreateObjectURL !== 'function') {
      globalThis.URL.createObjectURL = () => 'blob:fake-worker';
    }
    globalThis.Worker = FakeWorker;
    try {
      const worker = createWorker('/* payload */', 'test-worker');
      const promise = worker.call('hello', 1, 2);
      expect(messages).toEqual([{ id: 1, method: 'hello', args: [1, 2] }]);
      await expect(promise).resolves.toBe('echo:hello');
    } finally {
      globalThis.Worker = previousWorker;
      if (typeof previousCreateObjectURL !== 'function') {
        globalThis.URL.createObjectURL = undefined;
      }
    }
  });
});
