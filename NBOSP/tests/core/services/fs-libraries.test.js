// @vitest-environment happy-dom
import { describe, expect, it, beforeEach, afterAll } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

// Pin the platform to a virtual-backend host for this suite (the same
// pinning fs.test.js does): the entry picks the backend at load time from
// process.platform and a usable native require, and vitest's realm has
// both on a Linux box — without the pin this suite would exercise the real
// disk backend instead of the composed virtual facade it names.
const platformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');
Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });

import { FS as MemoryTreeFS } from '../../../js/libraries/os.fs-memory-tree/memory-tree.js';

const require = createRequire(import.meta.url);
const LibraryPackage = require('../../../js/platform/core/library-package.js').LibraryPackage;

const FS_LIBRARY_IDS = [
  'os.fs-memory-tree', 'os.fs-quota', 'os.fs-user-ownership',
  'os.fs-protection', 'os.fs-file-operations', 'os.fs-trash',
  'os.fs-search', 'os.fs-native-backend', 'os.fs-migration',
  'os.fs-import-export',
];

// The FS facade is the ONLY public surface: os.fs-memory-tree creates it and
// installs window.FS; every other library attaches its methods to that same
// object, so FS.x() callers see identical `this` semantics. js/core/
// services/fs.js no longer exists.
describe('fs split libraries — manifests', () => {
  it('ships one valid manifest per split library (validated like the builder)', async () => {
    for (const id of FS_LIBRARY_IDS) {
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

  it('declares the facade dependencies explicitly in uses', async () => {
    const usesOf = async id => (JSON.parse(await readFile(`js/libraries/${id}/manifest.json`, 'utf8'))).uses.map(u => u.id);
    expect(await usesOf('os.fs-memory-tree')).toEqual(expect.arrayContaining(['os.worker-filesystem', 'os.worker-search']));
    expect(await usesOf('os.fs-file-operations')).toEqual(expect.arrayContaining(['os.fs-memory-tree', 'os.fs-quota']));
    expect(await usesOf('os.fs-trash')).toEqual(expect.arrayContaining(['os.fs-memory-tree', 'os.fs-protection']));
    expect(await usesOf('os.fs-migration')).toEqual(['os.fs-native-backend']);
    expect(await usesOf('os.fs-import-export')).toEqual(['os.fs-native-backend']);
    expect(await usesOf('os.fs-native-backend')).toEqual(['os.fs-memory-tree']);
  });
});

describe('fs split libraries — facade composition', () => {
  // Compose the whole facade the way index.html's module tags do (virtual
  // backend: no native require on a plain page realm, so native-backend
  // takes its else branch and pins FS.backend 'virtual').
  beforeEach(async () => {
    await import('../../../js/libraries/os.fs-memory-tree/memory-tree.js');
    await import('../../../js/libraries/os.fs-quota/quota.js');
    await import('../../../js/libraries/os.fs-user-ownership/user-ownership.js');
    await import('../../../js/libraries/os.fs-protection/protection.js');
    await import('../../../js/libraries/os.fs-file-operations/file-operations.js');
    await import('../../../js/libraries/os.fs-trash/trash.js');
    await import('../../../js/libraries/os.fs-search/search.js');
    await import('../../../js/libraries/os.fs-native-backend/native-backend.js');
    await import('../../../js/libraries/os.fs-migration/migration.js');
    await import('../../../js/libraries/os.fs-import-export/import-export.js');
  });

  it('composes the complete FS surface on window.FS (virtual host)', async () => {
    const FS = window.FS;
    for (const name of [
      '_indexFile', '_unindexFile', 'init', '_ensureSharedFolder', 'findSpecialFolders',
      'createDefaultFS', 'listDir', 'uniqueName', 'getPath', 'getByPath', 'getMimeIcon',
      'assertStorageQuota', 'accountStorageUsageBytes',
      'setUserRoot', '_hideSharedForGuest', 'creatorOf', '_stampSharedEntry',
      '_isSharedParent', '_prepareOwnershipTransfer', 'assertSharedWriteAllowed',
      '_isProtectedRoot', '_isProtectedSystemFile', '_assertNotProtectedSystemFile',
      '_subtreeNodes',
      'createFile', 'createFolder', 'writeFile', 'rename', 'move', 'copyNodeInto', 'pasteInto',
      'deleteToTrash', 'permanentDelete', 'emptyTrash',
      'updateSearchIndex', 'search',
    ]) {
      expect(typeof FS[name], name).toBe('function');
    }
    // Virtual host: no export/import surface, exactly like the flat file's
    // non-Linux branch, and the backend marker stays observable.
    expect(FS.backend).toBe('virtual');
    expect(FS.exportNodes).toBeUndefined();
    expect(FS.importNodes).toBeUndefined();
    expect(FS).toBe(MemoryTreeFS);
  });

  it('keeps the state fields the flat object literal carried', () => {
    const FS = window.FS;
    expect(FS.files).toBeInstanceOf(Map);
    expect(FS._childrenByParent).toBeInstanceOf(Map);
    expect(FS.rootId).toBeNull();
    expect(FS.specialFolders).toEqual({});
    expect(FS._searchTimeout).toBeNull();
    expect(FS._guestMounted).toBe(false);
    expect(FS._mountedOwnerUid).toBeUndefined();
  });

  it('file-operations methods share the facade `this` across libraries', async () => {
    const FS = window.FS;
    // createFolder is owned by os.fs-file-operations but reaches quota and
    // ownership methods owned by other libraries through the facade.
    globalThis.generateId = () => 'id-' + Math.random().toString(36).slice(2);
    globalThis.OS = { events: { emit: () => {} }, workers: { fs: { call: async () => {} }, crypto: { call: async () => {} }, search: { call: async () => {} } } };
    await FS.createDefaultFS();
    const folder = await FS.createFolder(FS.rootId, 'Notes');
    expect(folder.name).toBe('Notes');
    expect(FS.files.get(folder.id)).toBe(folder);
    // listDir is owned by os.fs-memory-tree but sees the node the
    // file-operations library indexed.
    expect(FS.listDir(FS.rootId).map(n => n.name)).toContain('Notes');
    // getPath is memory-tree's; writeFile is file-operations' — the composed
    // facade behaves as one object exactly like the flat fs.js.
    const written = await FS.writeFile(folder.id, 'hello');
    expect(written.content).toBe('hello');
    expect(FS.getPath(written.id)).toBe('/Notes');
  });

  afterAll(() => {
    Object.defineProperty(process, 'platform', platformDescriptor);
  });
});
