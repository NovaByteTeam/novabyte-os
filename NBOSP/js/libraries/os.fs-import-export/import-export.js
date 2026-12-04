'use strict';

// os.fs-import-export — native-backend filesystem import/export surface.
//
// Extracted verbatim from js/core/services/fs.js (exportNodes/importNodes
// inside the linux-native Object.assign; shared-JavaScript-to-NovaLib
// refactor, split map item 3): the tree exporter (base64 file contents) and
// the importer (validated relative paths, 'Imported Data <timestamp>'
// destination under Documents).
//
// Boundary correction: in the flat file both were methods of the
// linux-native Object.assign — they only existed on the Linux backend. They
// now live here and attach onto the FS facade only when
// os.fs-native-backend's FSNativeInternals bridge is installed (native
// host), so the observable FS surface on virtual hosts is unchanged: no
// exportNodes/importNodes there, exactly like before.

async function exportNodes() {
  const internals = (typeof window !== 'undefined' ? window : globalThis).FSNativeInternals;
  if (!internals) return;
  const { nativeFs, home, refreshChildren } = internals;

    const exported = [];
    const visit = directory => {
      for (const node of refreshChildren(directory)) {
        if (node.name === '.cache' || node.name === '.config') continue;
        const item = { ...node };
        if (node.type === 'file') {
          item.content = node.content === null
            ? nativeFs.readFileSync(node.id).toString('base64')
            : Buffer.from(node.content).toString('base64');
          item.contentEncoding = 'base64';
        }
        exported.push(item);
        if (node.type === 'folder') visit(node.id);
      }
    };
    visit(home);
    return [{ id: home, name: '/', type: 'folder', parentId: null }, ...exported];
}

async function importNodes(nodes) {
  const internals = (typeof window !== 'undefined' ? window : globalThis).FSNativeInternals;
  if (!internals) return;
  const { nativePath, nativeFs, home, assertHomePath, contentToBuffer, refreshVisibleTree } = internals;

    if (!Array.isArray(nodes)) throw new TypeError('Imported filesystem data must be an array');
    const sourceNodes = new Map(nodes.filter(node => node?.id).map(node => [node.id, node]));
    const root = nodes.find(node => node?.parentId === null && node.type === 'folder');
    if (!root) throw new Error('Imported filesystem data has no root directory');
    const destinationRoot = nativePath.join(home, 'Documents', `Imported Data ${new Date().toISOString().replace(/[:.]/g, '-')}`);
    nativeFs.mkdirSync(destinationRoot, { recursive: true, mode: 0o700 });
    const resolveRelativeParts = node => {
      const parts = [];
      let current = node;
      const visited = new Set();
      while (current && current !== root) {
        if (visited.has(current.id)) throw new Error('Cycle in imported filesystem data');
        visited.add(current.id);
        parts.push(current.name);
        current = sourceNodes.get(current.parentId);
      }
      if (current !== root) throw new Error(`Invalid parent reference for imported item: ${node.name}`);
      return parts.reverse();
    };
    for (const node of nodes) {
      if (node === root) continue;
      const parts = resolveRelativeParts(node);
      if (!parts.length || parts.some(part => typeof part !== 'string' || !part || part === '.' || part === '..' || part.includes('/') || part.includes('\\'))) {
        throw new Error(`Invalid imported path for item: ${node.name}`);
      }
      const target = nativePath.join(destinationRoot, ...parts);
      assertHomePath(target);
      if (node.type === 'folder') {
        nativeFs.mkdirSync(target, { recursive: true, mode: 0o700 });
      } else {
        nativeFs.mkdirSync(nativePath.dirname(target), { recursive: true, mode: 0o700 });
        if (nativeFs.existsSync(target)) continue;
        const bytes = node.contentEncoding === 'base64'
          ? Buffer.from(String(node.content || ''), 'base64')
          : contentToBuffer(node.content);
        nativeFs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
      }
    }
    refreshVisibleTree();
    return destinationRoot;
}

const FS = (typeof window !== 'undefined' ? window : globalThis).FS;
const internals = (typeof window !== 'undefined' ? window : globalThis).FSNativeInternals;
if (internals && FS) {
  FS.exportNodes = exportNodes;
  FS.importNodes = importNodes;
}

export { exportNodes, importNodes };
