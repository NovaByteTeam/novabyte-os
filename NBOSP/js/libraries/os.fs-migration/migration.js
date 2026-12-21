'use strict';

// os.fs-migration — one-time legacy virtual-filesystem migration.
//
// Extracted verbatim from js/core/services/fs.js (the migrateLegacyVfs
// closure of the linux-native block. Imports every entry of the old IndexedDB virtual
// filesystem into the account's real home directory the first time the
// native backend boots, guarded by the on-disk marker file so it runs once.
//
// Boundary correction: in the flat file this was a closure inside the
// linux-native block (the map assumed a standalone function). It consumed
// the block's nativeFs/nativePath/oldVfsMigrated/safeChild/home/
// contentToBuffer; those are exposed by os.fs-native-backend's
// FSNativeInternals bridge, which this library consumes at load time — the
// function, its guards and its marker-file semantics are unchanged, and on
// non-native hosts it installs nothing (exactly like the closure that used
// to only exist inside the linux branch).

async function migrateLegacyVfs() {
  const internals = (typeof window !== 'undefined' ? window : globalThis).FSNativeInternals;
  if (!internals) return;
  const { nativeFs, nativePath, oldVfsMigrated, home, safeChild, contentToBuffer } = internals;

  if (nativeFs.existsSync(oldVfsMigrated)) return;
  let oldNodes;
  try {
    oldNodes = await OS.workers.fs.call('getAllFiles');
  } catch (error) {
    console.warn('[LinuxFS] Could not read the legacy virtual filesystem for migration:', error);
    return;
  }
  if (!Array.isArray(oldNodes) || !oldNodes.length) {
    nativeFs.mkdirSync(nativePath.dirname(oldVfsMigrated), { recursive: true });
    nativeFs.writeFileSync(oldVfsMigrated, JSON.stringify({ imported: 0, migratedAt: new Date().toISOString() }));
    return;
  }
  const nodes = new Map(oldNodes.map(node => [node.id, node]));
  const legacyRoot = oldNodes.find(node => node.parentId === null && node.type === 'folder');
  const resolveLegacyPath = node => {
    const parts = [];
    let current = node;
    const visited = new Set();
    while (current && current !== legacyRoot) {
      if (visited.has(current.id)) throw new Error('Cycle in legacy filesystem tree');
      visited.add(current.id);
      parts.push(current.name);
      current = nodes.get(current.parentId);
    }
    if (current !== legacyRoot) return null;
    return parts.reverse().reduce((base, part) => safeChild(base, part), home);
  };
  let imported = 0;
  for (const node of oldNodes) {
    if (node === legacyRoot) continue;
    let destination;
    try {
      destination = resolveLegacyPath(node);
      if (!destination || nativeFs.existsSync(destination)) continue;
      // SECURITY (2026-12-21 audit, finding L10): legacy VFS records are
      // untrusted input — a record named .browser-state.json used to
      // write straight through the browser-state protection because only
      // safeChild() ran. Re-validate every destination.
      destination = internals.assertNotProtectedSystemPath(destination);
      if (node.type === 'folder') {
        nativeFs.mkdirSync(destination, { recursive: true });
      } else if ((node.content !== null && node.content !== undefined) || node.blobKey) {
        nativeFs.mkdirSync(nativePath.dirname(destination), { recursive: true });
        let content = node.content;
        if ((content === null || content === undefined) && node.blobKey) {
          content = await OPFS.getBlob(node.blobKey);
          if (!content) {
            console.warn('[LinuxFS] Legacy file has a missing blob; leaving it in the old store:', node.name);
            continue;
          }
        }
        if (typeof Blob !== 'undefined' && content instanceof Blob) {
          content = Buffer.from(await content.arrayBuffer());
        }
        const bytes = contentToBuffer(content);
        nativeFs.writeFileSync(destination, bytes, { flag: 'wx', mode: 0o600 });
      }
      imported++;
    } catch (error) {
      console.warn('[LinuxFS] Could not migrate a legacy file:', node.name, error);
    }
  }
  nativeFs.mkdirSync(nativePath.dirname(oldVfsMigrated), { recursive: true });
  nativeFs.writeFileSync(oldVfsMigrated, JSON.stringify({ imported, migratedAt: new Date().toISOString() }));
  console.info(`[LinuxFS] Imported ${imported} legacy filesystem entries into ${home}`);
}

const internals = (typeof window !== 'undefined' ? window : globalThis).FSNativeInternals;
if (internals) {
  internals.migrateLegacyVfs = migrateLegacyVfs;
}

export { migrateLegacyVfs };
