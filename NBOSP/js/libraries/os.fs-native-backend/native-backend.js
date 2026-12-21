'use strict';

// os.fs-native-backend — the real-disk (linux-native) filesystem backend.
//
// Extracted from js/core/services/fs.js: everything behind the original
// `if (typeof process !== 'undefined' && process.platform === 'linux')`
// block — the per-user root jail (~/users/<name>, machine dot-state, the
// /Shared drop box, volatile guest homes), the path assertions, the
// node-for-path/refresh-visible-tree cache, and the Object.assign that
// overrides the FS facade's methods for real-disk operation.
//
// Corrections documented against the split map (behavior preserved, only
// ownership moved):
//   • the legacy-VFS migration closure (migrateLegacyVfs) and the
//     export/import surface (exportNodes/importNodes) were closures inside
//     this block, not standalone functions. They now live in
//     os.fs-migration / os.fs-import-export and consume this library's
//     FSNativeInternals bridge (installed on window under the same
//     conditions the closures used to exist), so no observable surface or
//     call order changes.
//   • on any non-Linux host (or when no native require is available, e.g.
//     a plain browser) the else branch runs verbatim and FS.backend stays
//     'virtual' exactly like the flat file.
//
// require resolution: NW.js exposes `require` on the page's global object
// (module scripts see it); vitest's ESM realm does not, so the entry also
// accepts globalThis.require (installed by the test harness through
// createRequire). A plain browser has neither and keeps the virtual
// backend, matching the original typeof-process guard.

const FS = (typeof window !== 'undefined' ? window : globalThis).FS;

const nativeRequire =
  (typeof require === 'function' && require) ||
  (typeof globalThis.require === 'function' && globalThis.require) ||
  null;

let FSNativeInternals = null;

if (nativeRequire && typeof process !== 'undefined' && process.platform === 'linux') {
  const nativeFs = nativeRequire('fs');
  const nativePath = nativeRequire('path');
  const nativeOs = nativeRequire('os');

  // ── Per-user scoping (multi-user mode) ─────────────────────────────
  // Default roots match 3.0.2 byte-for-byte: single-user machines (and
  // any pre-login phase) keep exactly today's layout, because
  // setUserRoot() is only ever called by the SessionManager, and only
  // after a successful account login. When it IS called, the active
  // account's filesystem IS <machine home>/users/<username>/ — a real,
  // separately-rooted tree beside the other accounts (users/sam/,
  // users/ada/…), not a "home inside the machine home" buried under
  // ~/.local/share. Its Trash and per-app data (.apps) live inside it,
  // and the machine-wide /Shared drop box joins the jail as a second
  // legal root.
  const machineHome = nativePath.resolve(nativeOs.homedir());
  const usersRoot = nativePath.join(machineHome, 'users');
  const sharedRoot = nativePath.join(machineHome, '.local', 'share', 'novabyte', 'shared');
  const defaultTrashPath = nativePath.join(machineHome, '.local', 'share', 'Trash', 'files');
  const defaultAppDataRoot = nativePath.join(machineHome, '.local', 'share', 'novabyte', 'data');
  let home = machineHome;
  let homePrefix = home.endsWith(nativePath.sep) ? home : home + nativePath.sep;
  let trashPath = defaultTrashPath;
  let appDataRoot = defaultAppDataRoot;
  let allowedRoots = [home];
  let scopedUser = '';
  let guestRoots = false;
  let guestHome = null;

  /* The on-disk segment for an account: the USERNAME (users/sam/),
   * matching what a person sees when they open /home/<linux-user>/users.
   * Usernames are immutable in the account database, so the segment is
   * stable; accounts created under earlier layouts (users/<uid>, or the
   * nested users/<name>/home tree) are renamed/lifted onto this layout by
   * the SessionManager's login-time upgrade before any root is applied. */
  const safeUsername = (uname) =>
    /^[a-z0-9][a-z0-9._-]{2,31}$/.test(String(uname || '').toLowerCase())
      ? String(uname || '').toLowerCase() : '';

  /* Per-account roots. Accounts live at ~/users/<username>/ with the
   * standard folders directly inside it. Guest sessions are volatile and
   * never real accounts, so they stay under the hidden machine state tree
   * (~/.local/share/novabyte/guest/<g-id>) where they never pollute users/. */
  const userRootsFor = (segment, guest) => {
    const base = guest
      ? nativePath.join(machineHome, '.local', 'share', 'novabyte', 'guest', `g-${Date.now().toString(36)}`)
      : nativePath.join(usersRoot, safeUsername(segment) || String(segment || ''));
    return { home: base, apps: nativePath.join(base, '.apps') };
  };

  const applyRoots = (newHome, uid, { scoped = false, guest = false } = {}) => {
    home = nativePath.resolve(newHome);
    homePrefix = home.endsWith(nativePath.sep) ? home : home + nativePath.sep;
    scopedUser = scoped ? String(uid) : '';
    guestRoots = guest;
    guestHome = guest ? home : null;
    if (scoped || guest) {
      // The account tree owns its Trash and its app data directly: both
      // are first-class children of ~/users/<name>/ (.apps is dot-hidden
      // from listings, exactly like ~/.local on a real Linux home).
      trashPath = nativePath.join(home, 'Trash');
      appDataRoot = nativePath.join(home, '.apps');
      allowedRoots = scoped ? [home, appDataRoot, sharedRoot] : [home, appDataRoot]; // guests get no /Shared access
    } else {
      trashPath = defaultTrashPath;
      appDataRoot = defaultAppDataRoot;
      allowedRoots = [home];
    }
  };
  // The per-app data root — ~/users/<name>/.apps on multi-user machines
  // (the tree AppDirs bootstraps as .apps/<appId>/…), or the legacy
  // ~/.local/share/novabyte/data/<appId>/… on single-user machines.
  // The VFS exposes it as /data so sandboxed apps' appdata:/ and /data/
  // paths land in the account's own tree, hidden from listings.
  const oldVfsMigrated = nativePath.join(machineHome, '.local', 'share', 'novabyte', 'migration', 'vfs-imported');

  const assertUserPath = path => {
    const resolved = nativePath.resolve(path);
    const insideRoot = (root, target) =>
      target === root || target.startsWith(root.endsWith(nativePath.sep) ? root : root + nativePath.sep);
    if (!allowedRoots.some(root => insideRoot(root, resolved))) {
      throw new Error(`Filesystem operation is outside the user home directory: ${resolved}`);
    }
    let existingPath = resolved;
    while (!nativeFs.existsSync(existingPath) &&
           !allowedRoots.some(root => existingPath === nativePath.dirname(root))) {
      existingPath = nativePath.dirname(existingPath);
    }
    const realPath = nativeFs.realpathSync(existingPath);
    const realRoots = allowedRoots.map(root => {
      try { return nativeFs.existsSync(root) ? nativeFs.realpathSync(root) : root; } catch (_) { return root; }
    });
    if (!realRoots.some(root => insideRoot(root, realPath))) {
      throw new Error(`Filesystem operation traverses a path outside the user home directory: ${resolved}`);
    }
    return resolved;
  };
  const protectedSystemPath = () => nativePath.join(home, '.browser-state.json');
  const assertNotProtectedSystemPath = path => {
    const resolved = nativePath.resolve(path);
    if (resolved === protectedSystemPath()) {
      throw new Error('This NovaByte system file is protected from filesystem changes.');
    }
    return resolved;
  };
  const assertHomePath = assertUserPath;
  const mimeForPath = path => {
    const extension = nativePath.extname(path).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css',
      '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
      '.lnk': 'application/x-app-shortcut',
      '.txt': 'text/plain', '.md': 'text/markdown', '.pdf': 'application/pdf',
      '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
      '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
      '.svg': 'image/svg+xml', '.avif': 'image/avif', '.tif': 'image/tiff',
      '.tiff': 'image/tiff',
      '.mp3': 'audio/mpeg', '.mp4': 'audio/mp4', '.m4a': 'audio/mp4',
      '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac',
      '.aac': 'audio/aac', '.opus': 'audio/ogg; codecs=opus',
      '.weba': 'audio/webm', '.webm': 'video/webm',
    };
    return mimeTypes[extension] || 'application/octet-stream';
  };
  const contentToBuffer = content => {
    if (content == null) return Buffer.alloc(0);
    if (typeof content === 'string') return Buffer.from(content);
    if (Buffer.isBuffer(content)) return content;
    if (ArrayBuffer.isView(content)) {
      return Buffer.from(content.buffer, content.byteOffset, content.byteLength);
    }
    if (content instanceof ArrayBuffer) return Buffer.from(content);
    if (Array.isArray(content)) return Buffer.from(content);
    if (content.type === 'Buffer' && Array.isArray(content.data)) return Buffer.from(content.data);
    const numericKeys = Object.keys(content);
    if (numericKeys.length && numericKeys.every(key => /^\d+$/.test(key))) {
      return Buffer.from(numericKeys.sort((a, b) => Number(a) - Number(b)).map(key => content[key]));
    }
    return Buffer.from(JSON.stringify(content));
  };
  const fileContent = async content => {
    if (typeof Blob !== 'undefined' && content instanceof Blob) {
      return Buffer.from(await content.arrayBuffer());
    }
    if (content == null || typeof content === 'string') return content ?? '';
    return contentToBuffer(content);
  };
  const directorySizeBytes = root => {
    const rootStat = nativeFs.statSync(root);
    if (!rootStat.isDirectory()) return rootStat.size;
    let total = 0;
    const stack = [root];
    while (stack.length) {
      const directory = stack.pop();
      for (const entry of nativeFs.readdirSync(directory, { withFileTypes: true })) {
        const fullPath = nativePath.join(directory, entry.name);
        if (entry.isDirectory() && !entry.isSymbolicLink()) stack.push(fullPath);
        else total += nativeFs.statSync(fullPath).size;
      }
    }
    return total;
  };
  const isSharedPath = path => {
    const resolved = nativePath.resolve(path);
    return resolved === sharedRoot || resolved.startsWith(sharedRoot + nativePath.sep);
  };
  const nodeForPath = path => {
    const resolved = assertHomePath(path);
    const stat = nativeFs.lstatSync(resolved);
    const isDirectory = stat.isDirectory();
    const content = !isDirectory && stat.isFile() && stat.size <= 4 * 1024 * 1024
      ? nativeFs.readFileSync(resolved)
      : null;
    const parentPath = resolved === home ? null : nativePath.dirname(resolved);
    const node = {
      id: resolved,
      name: resolved === home ? '/' : nativePath.basename(resolved),
      type: isDirectory ? 'folder' : 'file',
      parentId: parentPath,
      content,
      blobKey: null,
      size: stat.size,
      mimeType: isDirectory ? 'inode/directory' : mimeForPath(resolved),
      created: stat.birthtimeMs || stat.ctimeMs,
      modified: stat.mtimeMs,
      accessed: stat.atimeMs,
      permissions: {
        read: true,
        write: !!(stat.mode & 0o200),
        execute: !!(stat.mode & 0o100),
      },
      tags: [],
      sha256: null,
      icon: null,
      isSymbolicLink: stat.isSymbolicLink(),
    };
    FS.files.set(resolved, node);
    FS._indexFile(node);
    return node;
  };
  const safeChild = (parentId, name) => {
    if (typeof name !== 'string' || !name || name === '.' || name === '..' ||
        name.includes('/') || name.includes('\\') || name.includes('\0')) {
      throw new Error('Invalid file or directory name');
    }
    return assertHomePath(nativePath.join(assertHomePath(parentId), name));
  };
  const refreshChildren = folderId => {
    const folder = assertHomePath(folderId);
    try {
      const entries = nativeFs.readdirSync(folder, { withFileTypes: true })
        // Dot entries are machine plumbing (.apps, .browser-state.json):
        // hidden from every listing exactly like a real OS file manager,
        // and consistent with the virtual backend whose tree only ever
        // contains the folders the user (or the OS shell) created.
        .filter(entry => !entry.isSymbolicLink() && !entry.name.startsWith('.'))
        .map(entry => nodeForPath(nativePath.join(folder, entry.name)))
        .sort((a, b) => a.type !== b.type
          ? (a.type === 'folder' ? -1 : 1)
          : a.name.localeCompare(b.name));
      const childIds = new Set(entries.map(entry => entry.id));
      for (const [id, cached] of FS.files) {
        if (cached.parentId === folder && !childIds.has(id)) FS.files.delete(id);
      }
      const children = new Map(entries.map(entry => [entry.id, entry]));
      if (children.size) FS._childrenByParent.set(folder, children);
      else FS._childrenByParent.delete(folder);
      return entries;
    } catch (error) {
      if (error.code === 'ENOENT') {
        for (const [id, cached] of FS.files) {
          if (cached.parentId === folder) FS.files.delete(id);
        }
        FS._childrenByParent.delete(folder);
        return [];
      }
      throw error;
    }
  };
  const refreshVisibleTree = () => {
    FS.files.clear();
    FS._childrenByParent.clear();
    nodeForPath(home);
    const visit = folder => {
      for (const node of refreshChildren(folder)) {
        if (node.type === 'folder' && !node.name.startsWith('.')) visit(node.id);
      }
    };
    visit(home);
  };
  const createFolderAt = path => {
    nativeFs.mkdirSync(path, { recursive: true });
    return nodeForPath(path);
  };

  // ── Bridge for the split-out native responsibilities ───────────────────
  // os.fs-migration (migrateLegacyVfs) and os.fs-import-export
  // (exportNodes/importNodes) were closures in this block; they now live as
  // their own libraries and consume this object. Getters keep the mutable
  // root state (home/trashPath/appDataRoot/allowedRoots/...) live for them.
  FSNativeInternals = {
    nativeFs, nativePath, nativeOs,
    machineHome, usersRoot, sharedRoot, defaultTrashPath, defaultAppDataRoot,
    oldVfsMigrated, safeUsername, userRootsFor, applyRoots,
    assertUserPath, assertHomePath, protectedSystemPath, assertNotProtectedSystemPath,
    mimeForPath, contentToBuffer, fileContent, directorySizeBytes, isSharedPath,
    nodeForPath, safeChild, refreshChildren, refreshVisibleTree, createFolderAt,
    migrateLegacyVfs: null,
    get home() { return home; },
    get trashPath() { return trashPath; },
    get appDataRoot() { return appDataRoot; },
    get allowedRoots() { return allowedRoots; },
    get scopedUser() { return scopedUser; },
    get guestRoots() { return guestRoots; },
    get guestHome() { return guestHome; },
  };
  (typeof window !== 'undefined' ? window : globalThis).FSNativeInternals = FSNativeInternals;


  Object.assign(FS, {
    async init() {
      nativeFs.mkdirSync(home, { recursive: true });
      // On a multi-user machine the machine home is the SYSTEM area — the
      // ~/users/<username>/ account trees plus hidden dot-state — never a
      // user's home. Boot (picker phase) must NOT create the standard user
      // folders or the machine Trash at its root: they belong inside each
      // account's tree, and the login-time sweep
      // (MultiUserMigration.upgradeUserLayout) adopts any legacy leftovers
      // into the signing-in account. Single-user machines (multi-user off)
      // keep the exact 3.0.2 layout: the machine home IS the user home with
      // the standard folders directly inside it.
      const mountedScope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
      const machinePhase = !!(mountedScope && mountedScope.enabled && mountedScope.enabled() && !scopedUser && !guestRoots);
      if (!machinePhase) {
        for (const folder of ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos', trashPath]) {
          createFolderAt(nativePath.isAbsolute(folder) ? folder : nativePath.join(home, folder));
        }
        createFolderAt(nativePath.join(home, 'Pictures', 'Screenshots'));
      }
      nativeFs.mkdirSync(appDataRoot, { recursive: true });
      this.rootId = home;
      this.files = new Map();
      this._childrenByParent = new Map();
      this.specialFolders = {
        desktop: nativePath.join(home, 'Desktop'),
        documents: nativePath.join(home, 'Documents'),
        downloads: nativePath.join(home, 'Downloads'),
        music: nativePath.join(home, 'Music'),
        pictures: nativePath.join(home, 'Pictures'),
        videos: nativePath.join(home, 'Videos'),
        trash: trashPath,
        data: appDataRoot,
      };
      const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
      if (scope && scope.enabled() && allowedRoots.includes(sharedRoot)) {
        // The cross-account drop box: visible to every account, owned by
        // the system, administered by admins, written per-account.
        createFolderAt(sharedRoot);
        this.specialFolders.shared = sharedRoot;
      }
      nodeForPath(home);
      // Machine-phase special folders may not exist on disk (nothing
      // created them); only index the ones that are really there.
      for (const folder of Object.values(this.specialFolders)) {
        if (nativeFs.existsSync(folder)) nodeForPath(folder);
      }
      await (FSNativeInternals.migrateLegacyVfs
        ? FSNativeInternals.migrateLegacyVfs()
        : Promise.resolve());

      refreshVisibleTree();
      console.info(`[LinuxFS] Using the native filesystem under ${home}`);
    },
    listDir(folderId) {
      return refreshChildren(folderId);
    },
    uniqueName(parentId, name, excludeId) {
      const siblings = new Set(refreshChildren(parentId)
        .filter(node => node.id !== excludeId)
        .map(node => node.name));
      if (!siblings.has(name)) return name;
      const extensionIndex = name.lastIndexOf('.');
      const hasExtension = extensionIndex > 0;
      const base = hasExtension ? name.slice(0, extensionIndex) : name;
      const extension = hasExtension ? name.slice(extensionIndex) : '';
      let suffix = 1;
      while (siblings.has(`${base} (${suffix})${extension}`)) suffix++;
      return `${base} (${suffix})${extension}`;
    },
    getPath(id) {
      return assertHomePath(id);
    },
    getByPath(path) {
      let resolved;
      if (path === '/') resolved = home;
      else if (path === '/data' || path.startsWith('/data/')) resolved = nativePath.join(appDataRoot, path.slice('/data/'.length));
      else if (path === '/Shared' || path.startsWith('/Shared/')) resolved = nativePath.join(sharedRoot, path.slice('/Shared/'.length));
      else if (path.startsWith('/')) resolved = nativePath.join(home, path.slice(1));
      else resolved = nativePath.resolve(home, path);
      try {
        return nodeForPath(resolved);
      } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
        throw error;
      }
    },
    async setUserRoot(uid, options = {}) {
      const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
      if (!scope || !scope.enabled()) return false;
      const previousGuestHome = guestHome;
      const guest = !!(options && options.guest);
      // Prefer the explicit username from the SessionManager; fall back to
      // the scope module (set at mount), then the uid (legacy layout).
      const username = safeUsername(options && options.username) ||
        (typeof scope.activeUsername === 'function' ? scope.activeUsername() : '') ||
        String(uid || '');
      if (guest) {
        applyRoots(userRootsFor('', true).home, '', { guest: true });
      } else if (uid) {
        applyRoots(userRootsFor(username, false).home, username, { scoped: true });
      } else {
        // No account mounted (picker phase): back to the machine roots.
        applyRoots(machineHome, '', {});
      }
      await this.init();
      if (previousGuestHome && previousGuestHome !== home) {
        try {
          nativeFs.rmSync(previousGuestHome, { recursive: true, force: true });
        } catch (error) {
          console.warn('[LinuxFS] Could not remove the departing guest home:', error);
        }
      }
      return true;
    },

    /** Creator bookkeeping for /Shared entries (sidecar index). */
    _sharedIndex() {
      try {
        const raw = nativeFs.readFileSync(nativePath.join(sharedRoot, '.nova-owners.json'), 'utf8');
        const doc = JSON.parse(raw);
        return doc && typeof doc === 'object' && doc.entries ? doc.entries : {};
      } catch (_) { return {}; }
    },
    _sharedIndexWrite(entries) {
      try {
        nativeFs.mkdirSync(sharedRoot, { recursive: true });
        const tmp = nativePath.join(sharedRoot, `.nova-owners.json.${process.pid}.tmp`);
        nativeFs.writeFileSync(tmp, JSON.stringify({ version: 1, entries }), { mode: 0o600 });
        nativeFs.renameSync(tmp, nativePath.join(sharedRoot, '.nova-owners.json'));
      } catch (_) { /* best-effort bookkeeping */ }
    },
    _forgetSharedCreator(resolved) {
      const rel = this._sharedRelative(resolved);
      if (rel === null) return;
      const entries = this._sharedIndex();
      const prefix = rel + nativePath.sep;
      let changed = false;
      for (const key of Object.keys(entries)) {
        if (key === rel || key.startsWith(prefix)) {
          delete entries[key];
          changed = true;
        }
      }
      if (changed) this._sharedIndexWrite(entries);
    },
    accountStorageUsageBytes() {
      return directorySizeBytes(home);
    },
    _sharedRelative(resolved) {
      if (resolved === sharedRoot || !resolved.startsWith(sharedRoot + nativePath.sep)) return null;
      return resolved.slice(sharedRoot.length + 1);
    },
    _noteSharedCreator(resolved) {
      const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
      const rel = this._sharedRelative(resolved);
      if (rel === null || !scope || !scope.enabled()) return;
      const entries = this._sharedIndex();
      const creator = scope.uid() || '__anonymous__';
      const stack = [resolved];
      while (stack.length) {
        const current = stack.pop();
        const currentRel = this._sharedRelative(current);
        if (currentRel === null) continue;
        entries[currentRel] = creator;
        const stat = nativeFs.lstatSync(current);
        if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
        for (const entry of nativeFs.readdirSync(current, { withFileTypes: true })) {
          if (!entry.isSymbolicLink()) stack.push(nativePath.join(current, entry.name));
        }
      }
      this._sharedIndexWrite(entries);
    },
    /** /Shared rule: write/delete only your own entries; admins all. */
    assertSharedWriteAllowed(resolved) {
      const rel = this._sharedRelative(resolved);
      if (rel === null) return;
      const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
      if (!scope || !scope.enabled()) return;
      if (scope.isActiveAdmin()) return;
      const entries = this._sharedIndex();
      const creator = entries[rel];
      if (creator === undefined) return; // pre-scoping entry: writable by admins only? keep permissive for compat
      if (creator === scope.uid()) return;
      throw new Error(`This /Shared entry belongs to another account: ${rel}`);
    },

    async createFile(parentId, name, content, mimeType) {
      const path = assertNotProtectedSystemPath(safeChild(parentId, name));
      const bytes = await fileContent(content);
      const size = typeof bytes === 'string' ? Buffer.byteLength(bytes) : bytes.length;
      await this.assertStorageQuota(size, 0, isSharedPath(path));
      nativeFs.writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 });
      this._noteSharedCreator(path);
      const node = nodeForPath(path);
      if (mimeType) node.mimeType = mimeType;
      OS.events.emit('fs:created', node);
      return node;
    },
    async createFolder(parentId, name) {
      const path = assertNotProtectedSystemPath(safeChild(parentId, name));
      const node = createFolderAt(path);
      this._noteSharedCreator(path);
      OS.events.emit('fs:created', node);
      return node;
    },
    async writeFile(id, content, mimeType) {
      const path = assertNotProtectedSystemPath(assertHomePath(id));
      this.assertSharedWriteAllowed(path);
      const previous = nodeForPath(path);
      if (previous.type !== 'file') throw new Error(`Not a regular file: ${path}`);
      const bytes = await fileContent(content);
      const size = typeof bytes === 'string' ? Buffer.byteLength(bytes) : bytes.length;
      await this.assertStorageQuota(size, previous.size, isSharedPath(path));
      nativeFs.writeFileSync(path, bytes, { mode: 0o600 });
      const node = nodeForPath(path);
      if (mimeType) node.mimeType = mimeType;
      OS.events.emit('fs:updated', node);
      return node;
    },
    async rename(id, newName) {
      const source = assertNotProtectedSystemPath(assertHomePath(id));
      this.assertSharedWriteAllowed(source);
      if (source === trashPath || source === appDataRoot || allowedRoots.includes(source)) {
        const error = new Error('Cannot rename a filesystem root');
        error.code = 'EBUSY';
        throw error;
      }
      const destination = assertNotProtectedSystemPath(safeChild(nativePath.dirname(source), newName));
      if (nativeFs.existsSync(destination)) {
        const error = new Error(`A file or folder named "${newName}" already exists in this location.`);
        error.code = 'EEXIST';
        throw error;
      }
      nativeFs.renameSync(source, destination);
      this._forgetSharedCreator(source);
      this._noteSharedCreator(destination);
      refreshVisibleTree();
      const node = nodeForPath(destination);
      OS.events.emit('fs:updated', node);
      return node;
    },
    async move(id, newParentId, nameOverride) {
      const source = assertNotProtectedSystemPath(assertHomePath(id));
      this.assertSharedWriteAllowed(source);
      if (source === trashPath || source === appDataRoot || allowedRoots.includes(source)) {
        const error = new Error('Cannot move a filesystem root');
        error.code = 'EBUSY';
        throw error;
      }
      const destination = assertNotProtectedSystemPath(safeChild(newParentId, nameOverride || nativePath.basename(source)));
      if (destination === source) {
        // Cut-pasted into the folder it already sits in, with the same name:
        // a no-op paste, not a collision with itself.
        return nodeForPath(source);
      }
      if (nativeFs.existsSync(destination)) {
        const error = new Error(`A file or folder named "${nativePath.basename(destination)}" already exists in this location.`);
        error.code = 'EEXIST';
        throw error;
      }
      if (isSharedPath(source) && !isSharedPath(destination)) {
        await this.assertStorageQuota(directorySizeBytes(source));
      }
      try {
        nativeFs.renameSync(source, destination);
      } catch (error) {
        if (error.code !== 'EXDEV') throw error;
        nativeFs.cpSync(source, destination, { recursive: true, errorOnExist: true });
        nativeFs.rmSync(source, { recursive: true });
      }
      if (isSharedPath(source) && !isSharedPath(destination)) this._forgetSharedCreator(source);
      this._noteSharedCreator(destination);
      refreshVisibleTree();
      const node = nodeForPath(destination);
      OS.events.emit('fs:moved', node);
      return node;
    },
    async copyNodeInto(node, destParentId, name) {
      const source = assertHomePath(node.id);
      const destination = assertNotProtectedSystemPath(safeChild(destParentId, name ?? node.name));
      await this.assertStorageQuota(directorySizeBytes(source), 0, isSharedPath(destination));
      nativeFs.cpSync(source, destination, { recursive: true, errorOnExist: true });
      this._noteSharedCreator(destination);
      refreshVisibleTree();
      return nodeForPath(destination);
    },
    async pasteInto(clip, destParentId) {
      if (!clip?.fileId) return null;
      const source = this.files.get(clip.fileId) || this.getByPath(clip.fileId);
      if (!source) return null;
      const name = this.uniqueName(destParentId, source.name, clip.type === 'cut' ? source.id : undefined);
      if (clip.type === 'cut') {
        // Compute the deduped name BEFORE moving so the file lands exactly
        // once: moving under the original name first would collide with the
        // same-named sibling the dedup was computed against.
        return this.move(source.id, destParentId, name === source.name ? undefined : name);
      }
      return this.copyNodeInto(source, destParentId, name);
    },
    async deleteToTrash(id) {
      const source = assertNotProtectedSystemPath(assertHomePath(id));
      this.assertSharedWriteAllowed(source);
      if (source === trashPath || source === appDataRoot || allowedRoots.includes(source)) {
        const error = new Error('Cannot move a filesystem root to Trash');
        error.code = 'EBUSY';
        throw error;
      }
      const wasShared = isSharedPath(source);
      if (wasShared) await this.assertStorageQuota(directorySizeBytes(source));
      const uniqueDestination = this.uniqueName(trashPath, nativePath.basename(source));
      const finalPath = safeChild(trashPath, uniqueDestination);
      nativeFs.renameSync(source, finalPath);
      if (wasShared) this._forgetSharedCreator(source);
      refreshVisibleTree();
      const node = nodeForPath(finalPath);
      OS.events.emit('fs:deleted', node);
      return node;
    },
    async permanentDelete(id) {
      const path = assertNotProtectedSystemPath(assertHomePath(id));
      this.assertSharedWriteAllowed(path);
      if (path === home) throw new Error('Refusing to delete the user home directory');
      if (path === trashPath || path === appDataRoot || allowedRoots.includes(path)) {
        throw new Error('Refusing to delete a storage root directory');
      }
      nativeFs.rmSync(path, { recursive: true, force: false });
      this._forgetSharedCreator(path);
      refreshVisibleTree();
      OS.events.emit('fs:deleted', { id: path });
    },
    async emptyTrash() {
      // BUG (2026-12-21 audit, finding L9): a missing Trash directory
      // (fresh boot, manual removal) crashed the whole call with ENOENT
      // instead of being an empty trash — guard like the virtual backend.
      if (!nativeFs.existsSync(trashPath)) return;
      for (const entry of nativeFs.readdirSync(trashPath)) {
        nativeFs.rmSync(nativePath.join(trashPath, entry), { recursive: true, force: false });
      }
    },
    updateSearchIndex() {},
    async search(query) {
      const needle = String(query || '').toLocaleLowerCase();
      if (!needle) return [];
      const results = [];
      const contentText = node => {
        if (typeof node.content === 'string') return node.content;
        // The native backend reads file bytes as a Buffer — decode it so
        // content search works there exactly as it does on the virtual one.
        if (Buffer.isBuffer(node.content)) return node.content.toString('utf8');
        return '';
      };
      const visit = folder => {
        for (const node of refreshChildren(folder)) {
          if (node.name.startsWith('.')) continue;
          if (node.name.toLocaleLowerCase().includes(needle) ||
              contentText(node).toLocaleLowerCase().includes(needle)) {
            results.push(node);
          }
          if (node.type === 'folder') visit(node.id);
        }
      };
      visit(home);
      if (allowedRoots.includes(sharedRoot)) visit(sharedRoot);
      return results;
    },
  });
  FS.backend = 'linux-native';
} else {
  // Dev machines (and any non-Linux host) run the in-memory virtual FS.
  // The marker keeps the active backend observable (devconsole/tests) the
  // same way 'linux-native' is on the real kiosk.
  FS.backend = 'virtual';
}

export { FSNativeInternals };
