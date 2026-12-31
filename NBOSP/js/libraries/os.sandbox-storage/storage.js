'use strict';

// os.sandbox-storage — sandbox FS access + app storage + ledger.
//
// Extracted verbatim from js/platform/security/app-sandbox.js.
// the StorageLedger,
// the sandbox filesystem surface (path resolution/permissions, file
// dialogs, picker, fs watch), the nova:storage IndexedDB store with owner
// scoping/quotas/migration, and the data envelope backup/restore/export/
// import handlers. storageDbPromise stays a closure let here; the test
// reset comes in through the kit.

const g = (typeof window !== 'undefined' ? window : globalThis);
const { grantedFor, t } = g.SandboxPermissionsKit;
const { activeSandboxes } = g.SandboxStateKit;
const { appDataSegment, generateRequestId, handleAPICall, log, openDialogs, respond, respondError, sharedTextEncoder } = g.SandboxIpcKit;

  // Allow word chars, dash, dot, space. Anything else (slashes, colons) is
  // rejected to prevent key injection across app namespaces.
  const STORAGE_KEY_REGEX = /^[\w\-. ]+$/;
  const STORAGE_VALUE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB per single value
  const DIALOG_FOCUS_DELAY_MS = 50;

  // ── Storage ledger: per-app accounting, budgets, and access audit ────────
  // The "logical UID" layer. Kernel per-app UIDs don't fit this architecture
  // (single browser process, single-user OS, webview renderers can't carry
  // distinct kernel identities), so per-app isolation is enforced where every
  // app call already funnels through: this bridge. File ownership itself
  // stays path-derived (ownerAppIdForPath — always accurate, no index to
  // drift); what the ledger adds on top is what a UID layer would otherwise
  // give us and path checks can't:
  //   1. per-app resource budgets (storage quota, IPC payload cap, HTTP body
  //      cap, request timeout) — the OS-wide caps become per-app values;
  //   2. per-app accounting (bytes written/read, request count) for the
  //      Settings storage dashboard and future usageStats;
  //   3. an access audit of shared-tree file reads/writes ("who touched
  //      what outside its own sandbox") for the privacy dashboard.
  // Persistence follows the root-audit precedent: debounced localStorage,
  // mirrored to disk on Linux-native installs by the browser-state writer.
  // Accounting counters are best-effort telemetry, NOT security boundaries —
  // every real boundary (ownership, permissions, caps) is enforced at the
  // call site even if this module were deleted.
  const StorageLedger = (() => {
    'use strict';

    const LEDGER_STORAGE_KEY = 'novaOS_storage_ledger';
    const LEDGER_SCHEMA_VERSION = 1;
    const LEDGER_ACCESS_LOG_MAX = 500;
    const LEDGER_SAVE_DEBOUNCE_MS = 400;

    // OS-wide defaults; an app record may override any subset. Values are
    // clamped by BUDGET_LIMITS so a misconfigured override can neither
    // disable a cap entirely nor set an unusably tiny one.
    const DEFAULT_BUDGETS = Object.freeze({
      storageQuotaBytes: 256 * 1024 * 1024, // 256 MB (legacy cap: 25 MB)
      ipcPayloadBytes: 256 * 1024,          // 256 KB (legacy cap: 64 KB)
      httpBodyBytes: 16 * 1024 * 1024,      // 16 MiB (legacy cap: 6 MiB)
      requestTimeoutMs: 60_000,             // 60 s   (legacy cap: 30 s)
    });
    const BUDGET_LIMITS = Object.freeze({
      storageQuotaBytes: { min: 1024 * 1024, max: 2 * 1024 * 1024 * 1024 }, // 1 MB – 2 GB
      ipcPayloadBytes: { min: 1024, max: 8 * 1024 * 1024 },                 // 1 KB – 8 MB
      httpBodyBytes: { min: 64 * 1024, max: 64 * 1024 * 1024 },             // 64 KB – 64 MiB
      requestTimeoutMs: { min: 5000, max: 10 * 60 * 1000 },                 // 5 s – 10 min
    });
    const BUDGET_KEYS = new Set(Object.keys(DEFAULT_BUDGETS));

    let state = null;
    let persistTimer = null;

    function defaultState() {
      return { version: LEDGER_SCHEMA_VERSION, apps: {}, accessLog: [] };
    }

    function load() {
      if (state) return state;
      try {
        const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        state = parsed && typeof parsed === 'object' && parsed.apps && typeof parsed.apps === 'object'
          ? {
              version: LEDGER_SCHEMA_VERSION,
              apps: parsed.apps,
              accessLog: Array.isArray(parsed.accessLog) ? parsed.accessLog.filter(e => e && typeof e === 'object' && typeof e.t === 'number') : [],
            }
          : defaultState();
      } catch (e) {
        console.error('[StorageLedger] Could not read the storage ledger — starting empty:', e);
        state = defaultState();
      }
      for (const [id, rec] of Object.entries(state.apps)) {
        if (!rec || typeof rec !== 'object') delete state.apps[id];
      }
      return state;
    }

    function persist() {
      if (persistTimer) return;
      persistTimer = setTimeout(() => {
        persistTimer = null;
        try {
          localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(load()));
        } catch (e) {
          console.error('[StorageLedger] Could not persist the storage ledger:', e);
        }
      }, LEDGER_SAVE_DEBOUNCE_MS);
    }

    function ensureApp(appId) {
      const key = String(appId || '');
      if (!key) return null;
      const s = load();
      let rec = s.apps[key];
      if (!rec) {
        rec = s.apps[key] = {
          created: Date.now(),
          lastActive: Date.now(),
          bytesWritten: 0,
          bytesRead: 0,
          requestCount: 0,
          budgets: {},
        };
        persist();
      }
      return rec;
    }

    function clampBudget(key, value) {
      const limits = BUDGET_LIMITS[key];
      const n = Math.floor(Number(value));
      if (!limits || !Number.isFinite(n)) return null;
      return Math.min(limits.max, Math.max(limits.min, n));
    }

    return {
      DEFAULT_BUDGETS,
      BUDGET_KEYS,

      getBudget(appId, key) {
        if (!BUDGET_KEYS.has(key)) return null;
        const rec = load().apps[String(appId || '')];
        const override = rec ? rec.budgets[key] : undefined;
        return Number.isFinite(override) ? override : DEFAULT_BUDGETS[key];
      },

      setBudget(appId, key, value) {
        if (!BUDGET_KEYS.has(key)) throw new Error(`Unknown budget '${key}'`);
        const clamped = clampBudget(key, value);
        if (clamped === null) throw new Error(`Invalid budget value for '${key}'`);
        const rec = ensureApp(appId);
        if (!rec) throw new Error('appId is required');
        rec.budgets[key] = clamped;
        persist();
        return clamped;
      },

      touch(appId) { ensureApp(appId); },

      noteRequest(appId) {
        const rec = ensureApp(appId);
        if (!rec) return;
        rec.requestCount = (rec.requestCount || 0) + 1;
        rec.lastActive = Date.now();
        persist();
      },

      noteBytes(appId, delta) {
        const rec = ensureApp(appId);
        if (!rec) return;
        const written = Math.max(0, Math.floor(Number(delta?.written) || 0));
        const read = Math.max(0, Math.floor(Number(delta?.read) || 0));
        if (!written && !read) return;
        rec.bytesWritten = Math.max(0, (rec.bytesWritten || 0) + written);
        rec.bytesRead = Math.max(0, (rec.bytesRead || 0) + read);
        rec.lastActive = Date.now();
        persist();
      },

      // Records one shared-tree access ("this app read/wrote a file outside
      // its own /data/<appId>/ sandbox") for the Settings privacy panel.
      recordAccess(entry) {
        if (!entry || typeof entry !== 'object') return false;
        const appId = String(entry.appId || '');
        const kind = String(entry.kind || '');
        if (!appId || !kind) return false;
        const s = load();
        s.accessLog.unshift({
          t: Date.now(),
          appId,
          kind,
          detail: typeof entry.detail === 'string' ? entry.detail.slice(0, 300) : '',
        });
        if (s.accessLog.length > LEDGER_ACCESS_LOG_MAX) s.accessLog.length = LEDGER_ACCESS_LOG_MAX;
        persist();
        return true;
      },

      getAppStats(appId) {
        const key = String(appId || '');
        const rec = load().apps[key];
        if (!rec) return null;
        return {
          appId: key,
          created: rec.created,
          lastActive: rec.lastActive,
          bytesWritten: rec.bytesWritten || 0,
          bytesRead: rec.bytesRead || 0,
          requestCount: rec.requestCount || 0,
          budgets: { ...DEFAULT_BUDGETS, ...(rec.budgets || {}) },
        };
      },

      getAllStats() {
        const s = load();
        return Object.keys(s.apps).sort().map(id => this.getAppStats(id)).filter(Boolean);
      },

      listAccess(appId, limit) {
        const s = load();
        const cap = Math.max(1, Math.min(LEDGER_ACCESS_LOG_MAX, Math.floor(Number(limit) || 100)));
        const items = appId == null
          ? s.accessLog
          : s.accessLog.filter(e => e.appId === String(appId));
        return items.slice(0, cap);
      },

      // Uninstall: the app's accounting, budget overrides, and access-log
      // entries all die with the install (Android clears app state on
      // uninstall too).
      removeApp(appId) {
        const key = String(appId || '');
        if (!key) return false;
        const s = load();
        if (!s.apps[key]) return false;
        delete s.apps[key];
        s.accessLog = s.accessLog.filter(e => e.appId !== key);
        persist();
        return true;
      },

      // "Clear app data" (app stays installed): counters reset, budget
      // overrides survive — they are configuration, not data.
      resetForApp(appId) {
        const rec = load().apps[String(appId || '')];
        if (!rec) return false;
        rec.bytesWritten = 0;
        rec.bytesRead = 0;
        rec.requestCount = 0;
        rec.lastActive = Date.now();
        persist();
        return true;
      },

      resetAll() {
        state = defaultState();
        persist();
      },
    };
  })();

  // Filesystem helpers

  // Resolve a payload (with either `path` or `id`) to a file node.
  // Any /data/<segment>/... path belongs to whichever app's id that
  // segment is — this is the convention every fs:write/mkdir path-rewrite
  // already relies on. Re-derived from the node's own canonical path
  // (FS.getPath), never from whatever the caller claims, since an app
  // could otherwise resolve by raw id and bypass a path-based check
  // entirely.
  function filesystemRelativePath(canonicalPath) {
    const path = String(canonicalPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
    /* Linux keeps app data at ~/.local/share/novabyte/data (the tree AppDirs
       bootstraps), so the app-data root's NATIVE path is not a first-level
       child of home. Map it back to the logical /data form the ownership
       checks and picker rules are written against — before the generic
       root-relative fallback, which would otherwise expose it as a plain
       shared folder under /.local/... */
    const dataRoot = String(FS.specialFolders?.data || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (dataRoot) {
      if (path === dataRoot) return '/data';
      if (path.startsWith(`${dataRoot}/`)) return `/data${path.slice(dataRoot.length)}`;
    }
    const root = String(FS.getPath(FS.rootId) || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (path === root) return '/';
    if (root && path.startsWith(`${root}/`)) return path.slice(root.length);
    return path;
  }

  function ownerAppIdForPath(canonicalPath) {
    const m = /^\/data\/([^/]+)(?:\/|$)/.exec(filesystemRelativePath(canonicalPath));
    return m ? m[1] : null;
  }

  function ownerAppIdForNode(node, canonicalPath) {
    const canonicalOwner = ownerAppIdForPath(canonicalPath);
    if (canonicalOwner !== null) return canonicalOwner;

    const trashId = FS.specialFolders?.trash;
    const trashPath = trashId ? filesystemRelativePath(FS.getPath(trashId)) : null;
    const relativePath = filesystemRelativePath(canonicalPath);
    if (!trashId || !trashPath || !relativePath.startsWith(`${trashPath}/`)) return null;

    let current = node;
    while (current && current.id !== trashId) {
      if (current._originalParent) {
        const originalParentPath = filesystemRelativePath(FS.getPath(current._originalParent));
        return ownerAppIdForPath(`${originalParentPath}/${current.name}`);
      }
      current = FS.files.get(current.parentId);
    }
    return '\0'; // Legacy trash entries without ownership metadata fail closed.
  }

  // requireOwnAppData: true for mutations unless fs:access grants access to
  // shared user files. No grant can reach another app's private data subtree.
  // false for read — apps can see the shared/general tree (anything not
  // under any app's /data/ prefix) plus their own /data/<appId>/, but
  // never another app's /data/<otherAppId>/. This mirrors how mobile
  // scoped storage splits "your own sandboxed folder" from "the general
  // shared area" without handing out unrestricted access to other apps'
  // private data either way.
  //
  // Resolving by raw `id` used to skip this check entirely — any granted
  // filesystem grants could reach any file's node directly as long as
  // it knew (or guessed/enumerated) an id, regardless of which app's
  // /data/ folder it actually lived in. That's the bug this closes.
  // Logical fs roots (see NOVAAPP.md "Scoped filesystem roots"):
  //   appdata:<path> — the CALLING app's own /data/<appId>/<path>; there is
  //     no way to name another app's subtree with this scheme.
  //   shared:<path> / media:<path> — the shared tree (Documents, Downloads,
  //     Pictures, …) under the same permission rules as raw paths; media:
  //     is a read-intent alias. A shared:/media: root is refused if it
  //     resolves into /data — the shared roots address the shared tree, and
  //     app data stays reachable only through appdata:/raw paths where the
  //     regular ownership checks apply.
  function expandLogicalFsPath(rawPath, appId) {
    if (rawPath.startsWith('appdata:')) {
      const rest = rawPath.slice('appdata:'.length).replace(/^\/+/, '');
      // Returns the CALLER-RELATIVE /data form: rewriteDataPath/resolveFile
      // remain the single point that injects the caller's own id segment, so
      // even 'appdata:/someOtherApp/…' lands in the caller's own subtree.
      return '/data/' + rest;
    }
    if (rawPath.startsWith('shared:') || rawPath.startsWith('media:')) {
      const rest = rawPath.slice(rawPath.indexOf(':') + 1).replace(/^\/+/, '');
      const resolved = '/' + rest;
      if (resolved === '/data' || resolved.startsWith('/data/')) return null;
      return resolved;
    }
    return rawPath;
  }

  function resolveFile(payload, appId, requireOwnAppData, allowSharedMutation = false) {
    const { path, id } = payload ?? {};
    let node = null;
    if (id) {
      node = FS.files.get(id) || null;
    } else if (path) {
      const expanded = expandLogicalFsPath(String(path), appId);
      // null from expandLogicalFsPath is a refused shared:/media: mapping.
      if (expanded === null) return null;
      const rewritten = expanded.startsWith('/data/')
        ? '/data/' + appDataSegment(appId) + expanded.slice('/data'.length)
        : expanded;
      node = FS.getByPath(rewritten);
    } else {
      return null;
    }
    if (!node) return null;

    const canonicalPath = FS.getPath(node.id);
    const ownerAppId = ownerAppIdForNode(node, canonicalPath);
    const safeAppId = appDataSegment(appId);

    // Enforce filesystem ownership for every sandboxed caller. Broad access includes
    // shared user files, never another app's private data.
    if (ownerAppId !== null) {
      if (ownerAppId !== safeAppId) return null;
    } else if (requireOwnAppData && !allowSharedMutation) {
      return null;
    }
    return node;
  }

  function hasFsAccess(app) {
    return grantedFor(app, 'fs:access');
  }

  // ── fs:write:media (NBOSP 3.1) ──────────────────────────────────────────
  // The shared media folders (shared:/Pictures, shared:/Music, shared:/Videos)
  // accept direct nova:fs:write/nova:fs:mkdir from an app holding
  // fs:write:media when the written file's MIME type matches the folder's media
  // family (image/* into Pictures, audio/* into Music, video/* into Videos).
  // No fs:access, no save dialog, no per-write confirm — the grant is the
  // consent. Everything OUTSIDE those three folders keeps the ordinary
  // shared-tree rules untouched.
  const SHARED_MEDIA_WRITABLE_FOLDERS = Object.freeze({
    '/Pictures': 'image/',
    '/Music': 'audio/',
    '/Videos': 'video/',
  });

  function sharedMediaFolderForPath(canonicalPath) {
    if (typeof canonicalPath !== 'string') return null;
    for (const [folder, prefix] of Object.entries(SHARED_MEDIA_WRITABLE_FOLDERS)) {
      if (canonicalPath === folder || canonicalPath.startsWith(folder + '/')) return { folder, prefix };
    }
    return null;
  }

  function hasMediaWriteGrant(app) {
    return grantedFor(app, 'fs:write:media');
  }

  // Direct write/create of a media file in the writable folders. For a NEW
  // file the caller-supplied mimeType decides the match; for an update the
  // node's own mimeType decides (an image editor holding fs:write:media may
  // overwrite shared:/Pictures/cat.jpg but not shared:/Pictures/notes.txt).
  function mediaWriteAllowed(app, canonicalPath, mimeType) {
    if (!hasMediaWriteGrant(app)) return false;
    const folder = sharedMediaFolderForPath(canonicalPath);
    if (!folder) return false;
    const type = typeof mimeType === 'string' ? mimeType.toLowerCase() : '';
    return type.startsWith(folder.prefix);
  }

  // Best-effort MIME inference for a create whose caller sent no mimeType:
  // the extension decides the media family (the fallback of text/plain does
  // not match any of the three folders, which is correct — a grant for saving
  // photos must not become a grant to drop arbitrary text in /Pictures).
  function inferMediaTypeFromName(name) {
    const extension = typeof name === 'string' && name.includes('.')
      ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
    const imageTypes = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'heic', 'avif'];
    const audioTypes = ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'opus'];
    const videoTypes = ['mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v'];
    if (imageTypes.includes(extension)) return `image/${extension === 'jpg' ? 'jpeg' : extension}`;
    if (audioTypes.includes(extension)) return `audio/${extension}`;
    if (videoTypes.includes(extension)) return `video/${extension}`;
    return 'text/plain';
  }

  function hasPickedFileAccess(sandbox, node) {
    return !!node && (
      (sandbox?.pickedFileIds instanceof Set && sandbox.pickedFileIds.has(node.id))
      || (sandbox?.openFile?.id === node.id && sandbox.openFile.node === node)
    );
  }

  function mediaReadPermission(node) {
    if (node?.type !== 'file') return null;
    const mimeType = String(node.mimeType || '').toLowerCase();
    if (mimeType.startsWith('image/')) return 'fs:read:images';
    if (mimeType.startsWith('video/')) return 'fs:read:video';
    if (mimeType.startsWith('audio/')) return 'fs:read:audio';
    return null;
  }

  function isOwnedByApp(node, appId) {
    return ownerAppIdForNode(node, FS.getPath(node.id)) === appDataSegment(appId);
  }

  function canReadFileContents(node, app, sandbox) {
    if (!node) return false;
    if (isOwnedByApp(node, app.id) || hasFsAccess(app) || hasPickedFileAccess(sandbox, node)) return true;
    const permission = mediaReadPermission(node);
    return permission !== null && grantedFor(app, permission);
  }

  function canReadMetadata(node, app, sandbox) {
    if (!node) return false;
    if (isOwnedByApp(node, app.id) || hasFsAccess(app) || hasPickedFileAccess(sandbox, node)) return true;
    return grantedFor(app, 'fs:metadata')
      || canReadFileContents(node, app, sandbox);
  }

  function canMutateFile(node, app, sandbox) {
    if (!node) return false;
    if (isOwnedByApp(node, app.id) || hasFsAccess(app) || hasPickedFileAccess(sandbox, node)) return true;
    return false;
  }

  function confirmSharedFileChange(app, node, action, sandbox) {
    // SECURITY (2026-11-15 audit, finding H2): a READ pick used to silently
    // grant write/rename/move on the picked shared file — only 'delete' and
    // 'overwrite' asked for confirmation, so an app holding zero fs grants
    // could, at any later point in the sandbox's lifetime, modify/rename/
    // move any file the user had once opened for READING in a picker
    // (picker IDs land in sandbox.pickedFileIds and canMutateFile honors
    // them). Every mutating action on a non-owned shared file now asks.
    // The one exemption is content saves (action 'modify') of the
    // ACTIVELY-handed document (sandbox.openFile) — that is the editor flow
    // the user started by opening the file into the app, and a modal on
    // every save would break it; the native-path twin (writePickedHostFile)
    // and handleScopedFileSave ('overwrite') keep their own confirms.
    if (isOwnedByApp(node, app.id) || hasFsAccess(app)) return true;
    const MUTATING_ACTIONS = new Set(['delete', 'overwrite', 'modify', 'rename', 'move']);
    if (!MUTATING_ACTIONS.has(action)) return true;
    const isActiveDocument = !!sandbox
      && sandbox.openFile?.id === node.id && sandbox.openFile.node === node;
    if (action === 'modify' && isActiveDocument) return true;
    if (typeof window?.confirm !== 'function') return null;
    return window.confirm(`Allow ${app.name || app.id} to ${action} "${node.name}"?`);
  }

  function isAppDataContainer(node) {
    return node?.type === 'folder' && filesystemRelativePath(FS.getPath(node.id)) === '/data';
  }

  function canPickerAccess(node, appId, {
    writable = false, sharedWrite = false, allowContainerNavigation = true,
  } = {}) {
    if (!node) return false;
    if (allowContainerNavigation && (node.id === FS.rootId || isAppDataContainer(node))) return true;
    return !!resolveFile({ id: node.id }, appId, writable, sharedWrite);
  }

  // Convert a file node to a safe serializable object.
  function fileToJSON(node) {
    return {
      id: node.id,
      name: node.name,
      type: node.type,
      mimeType: node.mimeType,
      size: node.size,
      path: FS.getPath(node.id),
      parentId: node.parentId,
      created: node.created,
      modified: node.modified,
      accessed: node.accessed,
      permissions: node.permissions,
      sha256: node.sha256,
      tags: node.tags || [],
    };
  }

  // Rewrite a /data/-prefixed path so the segment immediately after /data/
  // is the calling app's own id. Returns the original path unchanged if it
  // doesn't start with /data/. Used by the write/mkdir/move handlers to
  // normalize before FS.getByPath.
  function rewriteDataPath(rawPath, appId) {
    const p = String(rawPath || '');
    if (!p.startsWith('/data/')) return p;
    return '/data/' + appDataSegment(appId) + p.slice('/data'.length);
  }

  // Lazily create the caller's OWN /data/<appId>/… ancestor folders
  // (mkdir -p semantics), so a write like nova:fs:write('/data/notes/todo.txt')
  // — or the documented appdata.write('notes/todo.txt', …) example — works
  // without the app pre-creating every folder. The app's own subtree is
  // private to it: auto-creating missing folders there has no security
  // impact and removes a whole class of first-run NOT_FOUND failures for
  // apps installed through paths that don't run the AppDirs bootstrap
  // (e.g. programmatic nova:app:install, fresh profiles).
  //
  // ONLY the caller-relative own subtree is touched: the path must already
  // have been through rewriteDataPath/expandLogicalFsPath so its /data/
  // segment is the caller's own id. A missing parent anywhere else (shared
  // tree) returns null and the caller keeps its NOT_FOUND behavior.
  //
  // Returns the folder node for the deepest existing-or-created ancestor,
  // or null when the path is outside the caller's own subtree or a
  // same-named non-folder node blocks the way.
  async function ensureOwnAppDataAncestors(resolvedPath, appId) {
    const ownRoot = '/data/' + appDataSegment(appId);
    if (resolvedPath !== ownRoot && !resolvedPath.startsWith(ownRoot + '/')) return null;
    let cursor = FS.getByPath('/data');
    if (!cursor || cursor.type !== 'folder') {
      try { cursor = await FS.createFolder(FS.rootId, 'data'); } catch { return null; }
    }
    // Walk from the app segment down to the full path, creating missing
    // folders. Bail out (null) if a same-named non-folder node exists —
    // that's a genuinely invalid parent path, not a missing one.
    const segments = resolvedPath.slice('/data/'.length).split('/').filter(Boolean);
    for (const seg of segments) {
      const next = FS.listDir(cursor.id).find((n) => n.name === seg);
      if (next) {
        if (next.type !== 'folder') return null;
        cursor = next;
      } else {
        try { cursor = await FS.createFolder(cursor.id, seg); } catch { return null; }
      }
    }
    return cursor && cursor.type === 'folder' ? cursor : null;
  }

  // File dialog

  // Show a file open/save dialog. The dialog is a custom overlay so it matches
  // the NovaByte visual style. The visuals are kept identical to the original
  // implementation — only internal cleanup wiring has changed.
  function showFileDialog(mode, webview, type, requestId, app, payload, sandbox) {
    // Host-level surface: mount into the same portal ModalService uses
    // (modals.js) rather than document.body directly. #launchpad and
    // .app-window elements carry transform/backdrop-filter, which forms
    // its own stacking context — a plain z-index on a document.body child
    // doesn't reliably win against that. This root uses isolation:isolate
    // and the max-safe z-index specifically to sit above every other
    // layer regardless of what those layers set their own z-index to.
    let modalRoot = document.getElementById('system-modal-root');
    if (!modalRoot) {
      modalRoot = document.createElement('div');
      modalRoot.id = 'system-modal-root';
      Object.assign(modalRoot.style, {
        position: 'fixed',
        inset: '0',
        width: '100vw',
        height: '100vh',
        zIndex: '2147483000',
        pointerEvents: 'none',
        isolation: 'isolate',
      });
      document.body.appendChild(modalRoot);
    }

    const overlay = document.createElement('div');
    overlay.className = 'nsec-overlay';
    overlay.style.cssText = `
      position: fixed; inset: 0;
      display: flex; align-items: center; justify-content: center;
      background: rgba(0,0,0,0.55);
      pointer-events: auto;
    `;

    const dialog = document.createElement('div');
    dialog.style.cssText = `
      background: #0e121c; border: 1px solid rgba(255,255,255,0.1);
      border-radius: 12px; padding: 24px; max-width: 620px; width: 92%;
      max-height: 80vh; display: flex; flex-direction: column;
      box-shadow: 0 32px 80px rgba(0,0,0,0.6);
      font-family: var(--font-ui, system-ui, sans-serif);
    `;

    const title = document.createElement('h3');
    title.style.cssText = 'color: #e6edf3; margin: 0 0 4px; font-size: 16px; font-weight: 700;';
    title.textContent = (mode === 'open'
      ? t('shell.filePicker.titleOpen') || '📂 Open File'
      : t('shell.filePicker.titleSave') || '💾 Save File');
    dialog.appendChild(title);

    const subtitle = document.createElement('p');
    subtitle.style.cssText = 'color: #8b949e; margin: 0 0 12px; font-size: 12px;';
    subtitle.textContent = payload.title
      || (mode === 'open'
        ? t('shell.filePicker.subtitleOpen') || 'Select a file to open'
        : t('shell.filePicker.subtitleSave') || 'Select a location to save');
    dialog.appendChild(subtitle);

    const filter = payload.filter || payload.accept || null;
    if (filter) {
      const filterEl = document.createElement('p');
      filterEl.style.cssText = 'color: #d29922; margin: 0 0 12px; font-size: 11px;';
      filterEl.textContent = t('shell.filePicker.filterLabel',
        { filter: Array.isArray(filter) ? filter.join(', ') : filter })
        || `Filter: ${Array.isArray(filter) ? filter.join(', ') : filter}`;
      dialog.appendChild(filterEl);
    }

    const pathBar = document.createElement('div');
    pathBar.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 12px; flex-wrap: wrap;';
    dialog.appendChild(pathBar);

    const fileList = document.createElement('div');
    fileList.style.cssText = 'flex: 1; overflow-y: auto; margin-bottom: 12px; border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; background: rgba(255,255,255,0.02);';

    let currentFolderId = FS.rootId;
    let selectedFile = null;

    // Open mode: enforce the documented accept filter on file rows (folders
    // always stay visible for navigation). accept used to be display-only —
    // a "Filter:" label while every file stayed clickable.
    const acceptMatch = mode === 'open' ? pickerAcceptMatcher(payload.accept) : null;

    function renderFileList() {
      fileList.innerHTML = '';
      const children = FS.listDir(currentFolderId).filter(item =>
        (mode === 'open'
          ? resolveFile({ id: item.id }, app.id)
          : canPickerAccess(item, app.id, { writable: true, sharedWrite: true })
        ) && (!acceptMatch || item.type === 'folder' || acceptMatch(item.name, item.mimeType))
      );

      children.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

      if (children.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'padding: 24px; text-align: center; color: #8b949e; font-size: 13px;';
        empty.textContent = t('shell.filePicker.emptyFolder') || '(empty folder)';
        fileList.appendChild(empty);
      }

      for (const item of children) {
        const row = document.createElement('div');
        row.style.cssText = 'display: flex; align-items: center; gap: 10px; padding: 8px 12px; cursor: pointer; border-radius: 4px; transition: background 0.1s;';
        row.addEventListener('mouseenter', () => { row.style.background = 'rgba(88,166,255,0.08)'; });
        row.addEventListener('mouseleave', () => { row.style.background = 'transparent'; });

        const icon = document.createElement('span');
        icon.textContent = item.type === 'folder' ? '📁' : '📄';
        icon.style.fontSize = '16px';

        const name = document.createElement('span');
        name.style.cssText = 'flex: 1; color: #e6edf3; font-size: 13px;';
        name.textContent = item.name;

        const meta = document.createElement('span');
        meta.style.cssText = 'color: #8b949e; font-size: 11px; font-family: monospace;';
        if (item.type === 'file') {
          const size = item.size || 0;
          meta.textContent = size > 1024 ? (size / 1024).toFixed(1) + ' KB' : size + ' B';
        }

        row.appendChild(icon);
        row.appendChild(name);
        row.appendChild(meta);

        if (item.type === 'folder') {
          row.addEventListener('click', () => {
            currentFolderId = item.id;
            renderBreadcrumb();
            renderFileList();
            selectedFile = null;
            updateConfirmState();
          });
        } else {
          row.addEventListener('click', () => {
            if (selectedFile === item.id) {
              selectedFile = null;
              row.style.background = 'transparent';
            } else {
              selectedFile = item.id;
              fileList.querySelectorAll('[data-selected]').forEach(el => {
                el.style.background = 'transparent';
                el.removeAttribute('data-selected');
              });
              row.style.background = 'rgba(88,166,255,0.15)';
              row.setAttribute('data-selected', 'true');
            }
            updateConfirmState();
          });

          if (mode === 'save' && item.name === (payload.suggestedName || '')) {
            selectedFile = item.id;
            row.style.background = 'rgba(88,166,255,0.15)';
            row.setAttribute('data-selected', 'true');
          }
        }

        fileList.appendChild(row);
      }
    }

    function renderBreadcrumb() {
      pathBar.innerHTML = '';
      const parts = [];
      let node = FS.files.get(currentFolderId);
      while (node) {
        parts.unshift(node);
        node = FS.files.get(node.parentId);
      }

      parts.forEach((part, i) => {
        if (i > 0) {
          const sep = document.createElement('span');
          sep.style.cssText = 'color: #8b949e;';
          sep.textContent = '/';
          pathBar.appendChild(sep);
        }
        const btn = document.createElement('button');
        btn.style.cssText = 'background: none; border: none; color: #58a6ff; cursor: pointer; font-size: 12px; padding: 2px 4px; border-radius: 3px;';
        btn.textContent = part.name;
        btn.addEventListener('click', () => {
          currentFolderId = part.id;
          renderBreadcrumb();
          renderFileList();
        });
        if (i === parts.length - 1) {
          btn.style.color = '#e6edf3';
          btn.style.fontWeight = '600';
          btn.style.cursor = 'default';
        }
        pathBar.appendChild(btn);
      });
    }

    let filenameInput = null;
    if (mode === 'save') {
      const inputRow = document.createElement('div');
      inputRow.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 12px;';

      const label = document.createElement('label');
      label.style.cssText = 'color: #8b949e; font-size: 12px; white-space: nowrap;';
      label.textContent = t('shell.filePicker.filenameLabel') || 'Filename:';

      filenameInput = document.createElement('input');
      filenameInput.type = 'text';
      filenameInput.value = payload.suggestedName || '';
      filenameInput.placeholder = t('shell.filePicker.filenamePlaceholder') || 'Enter filename...';
      filenameInput.style.cssText = 'flex: 1; padding: 6px 10px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; color: #e6edf3; font-size: 13px;';
      filenameInput.addEventListener('input', () => {
        selectedFile = null;
        updateConfirmState();
      });

      inputRow.appendChild(label);
      inputRow.appendChild(filenameInput);
      // Insert the filename row before the file list so the visual order is
      // breadcrumb → filename input → file list → buttons.
      dialog.appendChild(inputRow);
    }

    dialog.appendChild(fileList);

    const btnContainer = document.createElement('div');
    btnContainer.style.cssText = 'display: flex; gap: 10px; justify-content: flex-end;';

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = t('common.cancel') || 'Cancel';
    cancelBtn.style.cssText = 'padding: 8px 18px; border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; background: transparent; color: #8b949e; cursor: pointer; font-size: 13px; transition: all 0.15s;';
    cancelBtn.addEventListener('mouseenter', () => { cancelBtn.style.background = 'rgba(255,255,255,0.05)'; });
    cancelBtn.addEventListener('mouseleave', () => { cancelBtn.style.background = 'transparent'; });
    cancelBtn.addEventListener('click', () => {
      closeDialog();
      respond(webview, type, requestId, { cancelled: true });
    });

    const confirmBtn = document.createElement('button');
    confirmBtn.textContent = mode === 'open'
      ? (t('common.open') || 'Open')
      : (t('common.save') || 'Save');
    confirmBtn.style.cssText = 'padding: 8px 18px; border: none; border-radius: 6px; background: #58a6ff; color: white; cursor: pointer; font-size: 13px; font-weight: 600; transition: all 0.15s;';
    confirmBtn.addEventListener('mouseenter', () => { confirmBtn.style.background = '#3a8be6'; });
    confirmBtn.addEventListener('mouseleave', () => { confirmBtn.style.background = '#58a6ff'; });
    confirmBtn.disabled = mode === 'open';

    function updateConfirmState() {
      if (mode === 'open') {
        confirmBtn.disabled = !selectedFile;
      } else {
        confirmBtn.disabled = !(filenameInput && filenameInput.value.trim());
      }
    }

    confirmBtn.addEventListener('click', async () => {
      if (mode === 'open') {
        if (!selectedFile) return;
        const node = FS.files.get(selectedFile);
        if (!node || node.type === 'folder' || !resolveFile({ id: node.id }, app.id)) return;
        if (!(sandbox.pickedFileIds instanceof Set)) sandbox.pickedFileIds = new Set();
        sandbox.pickedFileIds.add(node.id);
        closeDialog();
        const readContent = normalizeFsReadContent(node.content, node.mimeType);
        respond(webview, type, requestId, {
          success: true,
          file: {
            id: node.id,
            name: node.name,
            content: readContent.content || '',
            ...(readContent.encoding ? { encoding: readContent.encoding } : {}),
            mimeType: node.mimeType || 'text/plain',
            size: node.size || 0,
            path: FS.getPath(node.id),
          },
        });
      } else {
        const name = filenameInput.value.trim();
        if (!name) return;
        if (!resolveFile({ id: currentFolderId }, app.id, true, true)) {
          closeDialog();
          return respondError(webview, type, requestId, 'PERMISSION_DENIED', 'Selected folder is outside the accessible files');
        }
        let saveData;
        try {
          saveData = normalizeFsSavePayload(payload, name);
          const existing = FS.listDir(currentFolderId).find(item =>
            item.type === 'file' && item.name === name
          );
          if (existing) {
            const confirmed = confirmSharedFileChange(app, existing, 'overwrite', sandbox);
            if (confirmed === null) {
              closeDialog();
              return respondError(webview, type, requestId, 'UNAVAILABLE',
                'User confirmation is required to overwrite a shared file');
            }
            if (!confirmed) {
              closeDialog();
              return respond(webview, type, requestId, { cancelled: true });
            }
          }
          const saved = existing
            ? await FS.writeFile(existing.id, saveData.content, saveData.mimeType)
            : await FS.createFile(currentFolderId, name, saveData.content, saveData.mimeType);
          if (!saved) throw new Error('Could not save the selected file');
          closeDialog();
          respond(webview, type, requestId, {
            success: true,
            file: {
              id: saved.id,
              name: saved.name,
              path: FS.getPath(saved.id),
            },
          });
        } catch (e) {
          closeDialog();
          respondError(webview, type, requestId, 'WRITE_ERROR', e?.message || 'Failed to write file');
        }
      }
    });

    // <webview> elements are composited by NW.js as a separate, out-of-
    // process surface — they render above ordinary same-window DOM content
    // regardless of z-index or stacking context, so #system-modal-root's
    // isolation:isolate + max z-index (which correctly beats other host
    // DOM layers like #launchpad) still loses to any running app's
    // webview. The only thing that reliably wins against a webview is
    // toggling its own visibility. Hide every active one for the
    // duration of this dialog and restore exactly the ones we hid.
    const hiddenWebviews = [];
    for (const sandbox of activeSandboxes.values()) {
      const wv = sandbox?.webview;
      if (wv && wv.style.visibility !== 'hidden') {
        hiddenWebviews.push(wv);
        wv.style.visibility = 'hidden';
      }
    }
    function restoreWebviews() {
      for (const wv of hiddenWebviews) wv.style.visibility = '';
    }

    // Closes the dialog overlay and unregisters it from the openDialogs map
    // so destroy() knows it's no longer pending.
    function closeDialog() {
      overlay.remove();
      restoreWebviews();
      const sid = webview.dataset.sandboxId;
      if (sid && openDialogs.get(sid)?.overlay === overlay) {
        openDialogs.delete(sid);
      }
    }

    btnContainer.appendChild(cancelBtn);
    btnContainer.appendChild(confirmBtn);
    dialog.appendChild(btnContainer);
    overlay.appendChild(dialog);
    modalRoot.appendChild(overlay);

    // Track the open dialog (plus its webview-restore callback) so destroy()
    // can clean it up fully if the sandbox is torn down while the user is
    // still picking a file — not just removing the overlay, but also
    // un-hiding whatever other apps' webviews this dialog hid.
    const sandboxId = webview.dataset.sandboxId;
    if (sandboxId) openDialogs.set(sandboxId, { overlay, restore: restoreWebviews });

    renderBreadcrumb();
    renderFileList();

    if (mode === 'save' && filenameInput) {
      setTimeout(() => filenameInput.focus(), DIALOG_FOCUS_DELAY_MS);
    }
  }

  // IPC handlers
  //
  // Each handler is a named async function that receives a context object
  // with { payload, requestId, app, webview, sandbox }. Handlers that respond
  // synchronously call respond/respondError before returning; async handlers
  // (geolocation, websocket, file dialog) return without responding and send
  // the response later from a callback.

  // Filesystem

  function getOpenFileForSandbox(sandbox, payload) {
    const grantedId = sandbox?.openFile?.id;
    if (!grantedId || payload?.id !== grantedId) return null;
    const node = FS.files.get(grantedId);
    return node?.type === 'file' && sandbox.openFile.node === node ? node : null;
  }

  async function handleFsRead({ payload, requestId, app, webview, sandbox }) {
    const selectedFile = getOpenFileForSandbox(sandbox, payload);
    const node = selectedFile || resolveFile(payload, app.id);
    if (!node) return respondError(webview, 'nova:fs:read', requestId, 'NOT_FOUND', 'File or folder not found');
    if (node.type === 'folder') {
      const hasMetadataPermission = grantedFor(app, 'fs:metadata');
      const hasMediaPermission = ['fs:read:images', 'fs:read:video', 'fs:read:audio']
        .some(permission => grantedFor(app, permission));
      if (!isOwnedByApp(node, app.id) && !hasFsAccess(app)
        && !hasMetadataPermission && !hasMediaPermission) {
        return respondError(webview, 'nova:fs:read', requestId, 'PERMISSION_DENIED', 'List app-owned files directly; shared files are available through the file picker or scoped media grants');
      }
      const children = FS.listDir(node.id).filter(child =>
        resolveFile({ id: child.id }, app.id)
        && (child.type === 'folder' || canReadMetadata(child, app, sandbox))
      );
      return respond(webview, 'nova:fs:read', requestId, {
        success: true,
        isFolder: true,
        name: node.name,
        id: node.id,
        path: FS.getPath(node.id),
        children: children.map(c => ({
          id: c.id, name: c.name, type: c.type, mimeType: c.mimeType,
          size: c.size, modified: c.modified, created: c.created,
        })),
      });
    }
    if (!selectedFile && !canReadFileContents(node, app, sandbox)) {
      return respondError(webview, 'nova:fs:read', requestId, 'PERMISSION_DENIED', 'App-owned files need no grant; shared files require a media read grant, a user-picked file, or fs:access');
    }
    // Accounting + audit. Owner reads only tick the byte counters; anything
    // outside the app's own subtree is audited for the privacy dashboard.
    StorageLedger.noteRequest(app.id);
    StorageLedger.noteBytes(app.id, { read: node.size || 0 });
    if (!isOwnedByApp(node, app.id)) {
      StorageLedger.recordAccess({
        appId: app.id,
        kind: selectedFile ? 'picked-file-read' : 'shared-file-read',
        detail: FS.getPath(node.id),
      });
    }
    const readContent = normalizeFsReadContent(node.content, node.mimeType);
    return respond(webview, 'nova:fs:read', requestId, {
      success: true,
      data: readContent.content,
      ...(readContent.encoding ? { encoding: readContent.encoding } : {}),
      mimeType: node.mimeType,
      name: node.name,
      size: node.size,
      id: node.id,
      path: FS.getPath(node.id),
      modified: node.modified,
      created: node.created,
    });
  }

  // Best-effort byte size of a write payload for ledger accounting.
  // Accounting is telemetry — a failure here must never fail the write.
  function ledgerWriteBytes(content) {
    try {
      const s = typeof content === 'string'
        ? content
        : (content == null ? '' : JSON.stringify(content));
      return s ? sharedTextEncoder.encode(s).length : 0;
    } catch (e) {
      return 0;
    }
  }

  // Coerce an app-supplied write payload into the string the VFS stores.
  // Strings (and null/undefined, which callers reject) pass through;
  // everything else is JSON-stringified so structured data round-trips
  // cleanly rather than becoming "[object Object]" somewhere downstream —
  // the same contract the create-file branch and nova:storage:set already
  // use. Throws on values the structured-clone bridge can carry but JSON
  // cannot (cycles, BigInt) so handlers can answer INVALID_ARGS precisely.
  function coerceFsWriteContent(content) {
    if (content == null || typeof content === 'string') return content;
    return JSON.stringify(content);
  }

  // Normalize legacy VFS values into text or marked base64 without exposing
  // Buffer's JSON object shape to apps.
  function normalizeFsReadContent(content, mimeType) {
    const mime = typeof mimeType === 'string' ? mimeType.split(';', 1)[0].toLowerCase() : '';
    const bytes = Buffer.isBuffer(content)
      ? content
      : (content?.type === 'Buffer' && Array.isArray(content.data) ? Buffer.from(content.data) : null);
    const declaredText = mime.startsWith('text/')
      || mime === 'application/json'
      || mime.endsWith('+json')
      || mime === 'application/xml'
      || mime.endsWith('+xml')
      || mime === 'application/javascript'
      || mime === 'application/x-javascript'
      || mime === 'image/svg+xml';
    const sniffedText = bytes && (!mime || mime === 'application/octet-stream') && looksLikeUtf8Text(bytes);
    if (bytes && (declaredText || sniffedText)) return { content: bytes.toString('utf8') };
    if (bytes) return { content: bytes.toString('base64'), encoding: 'base64' };
    return { content: coerceFsWriteContent(content) };
  }

  async function handleFsWrite({ payload, requestId, app, webview, sandbox }) {
    const broadAccess = hasFsAccess(app);
    const selectedFile = getOpenFileForSandbox(sandbox, payload)
      || (payload?.id && hasPickedFileAccess(sandbox, FS.files.get(payload.id)) ? FS.files.get(payload.id) : null);
    const { path, content, mimeType } = payload ?? {};
    let fileContent;
    try {
      fileContent = coerceFsWriteContent(content);
    } catch (e) {
      return respondError(webview, 'nova:fs:write', requestId, 'INVALID_ARGS',
        `Content is not JSON-serializable: ${e?.message || e}`);
    }
    if (selectedFile) {
      if (content === undefined || content === null) {
        return respondError(webview, 'nova:fs:write', requestId, 'INVALID_ARGS', 'content is required');
      }
      const confirmed = confirmSharedFileChange(app, selectedFile, 'modify', sandbox);
      if (confirmed === null) {
        return respondError(webview, 'nova:fs:write', requestId, 'UNAVAILABLE', 'User confirmation is required to modify a shared file');
      }
      if (!confirmed) return respond(webview, 'nova:fs:write', requestId, { cancelled: true });
      const saved = await FS.writeFile(selectedFile.id, fileContent);
      if (!saved) return respondError(webview, 'nova:fs:write', requestId, 'NOT_FOUND', 'Selected file no longer exists');
      StorageLedger.noteRequest(app.id);
      StorageLedger.noteBytes(app.id, { written: ledgerWriteBytes(fileContent) });
      if (!isOwnedByApp(selectedFile, app.id)) {
        StorageLedger.recordAccess({ appId: app.id, kind: 'picked-file-write', detail: FS.getPath(selectedFile.id) });
      }
      return respond(webview, 'nova:fs:write', requestId, { success: true, id: selectedFile.id });
    }
    if (!path || content === undefined || content === null) {
      return respondError(webview, 'nova:fs:write', requestId, 'INVALID_ARGS', 'path and content are required');
    }
    const expandedWritePath = expandLogicalFsPath(String(path), app.id);
    if (expandedWritePath === null) {
      return respondError(webview, 'nova:fs:write', requestId, 'PERMISSION_DENIED', 'shared:/media: roots cannot address app data');
    }
    const resolvedPath = rewriteDataPath(expandedWritePath, app.id);
    let node = FS.getByPath(resolvedPath);
    if (node) {
      if (node.type === 'folder') {
        return respondError(webview, 'nova:fs:write', requestId, 'INVALID_OPERATION', 'Cannot write to a folder');
      }
      const mediaWrite = mediaWriteAllowed(app, filesystemRelativePath(FS.getPath(node.id)), node.mimeType);
      if (!canMutateFile(node, app, sandbox) && !mediaWrite) {
        return respondError(webview, 'nova:fs:write', requestId, 'PERMISSION_DENIED', 'Write app-owned files directly; shared files must be selected by the user or require fs:access');
      }
      const confirmed = mediaWrite || confirmSharedFileChange(app, node, 'modify', sandbox);
      if (confirmed === null) {
        return respondError(webview, 'nova:fs:write', requestId, 'UNAVAILABLE', 'User confirmation is required to modify a shared file');
      }
      if (!confirmed) return respond(webview, 'nova:fs:write', requestId, { cancelled: true });
      await FS.writeFile(node.id, fileContent);
      StorageLedger.noteRequest(app.id);
      StorageLedger.noteBytes(app.id, { written: ledgerWriteBytes(fileContent) });
      if (!isOwnedByApp(node, app.id)) {
        StorageLedger.recordAccess({ appId: app.id, kind: 'shared-file-write', detail: FS.getPath(node.id) });
      }
      return respond(webview, 'nova:fs:write', requestId, { success: true, id: node.id });
    }
    const parts = resolvedPath.split('/').filter(Boolean);
    const fileName = parts.pop();
    const parentPath = '/' + parts.join('/');
    let parent = parts.length > 0 ? FS.getByPath(parentPath) : FS.files.get(FS.rootId);
    if (!parent && parts.length > 0) {
      // Missing parents inside the caller's OWN /data/<appId>/ subtree are
      // auto-created (see ensureOwnAppDataAncestors) so the documented
      // first-write flows work without a prior mkdir. Shared-tree paths
      // keep the NOT_FOUND below — the host must not silently grow folders
      // outside an app's private subtree.
      parent = await ensureOwnAppDataAncestors(parentPath, app.id);
    }
    if (!parent || parent.type !== 'folder') {
      return respondError(webview, 'nova:fs:write', requestId, 'NOT_FOUND', 'Parent folder not found');
    }
    const createMediaType = typeof mimeType === 'string' && mimeType ? mimeType : inferMediaTypeFromName(fileName);
    if (!resolveFile({ id: parent.id }, app.id, true, broadAccess)
      && !mediaWriteAllowed(app, filesystemRelativePath(FS.getPath(parent.id)) + '/' + fileName, createMediaType)) {
      return respondError(webview, 'nova:fs:write', requestId, 'PERMISSION_DENIED', 'New files can only be created in app-owned storage unless fs:access is enabled');
    }
    // fileContent was coerced by coerceFsWriteContent above (strings pass
    // through; objects/arrays/numbers are JSON-stringified), so the same
    // round-trip guarantee holds on the create branch as on every other
    // write branch — no "[object Object]" ever reaches the VFS.
    const newNode = await FS.createFile(parent.id, fileName, fileContent, mimeType || 'text/plain');
    StorageLedger.noteRequest(app.id);
    StorageLedger.noteBytes(app.id, { written: ledgerWriteBytes(fileContent) });
    return respond(webview, 'nova:fs:write', requestId, {
      success: true,
      id: newNode.id,
      path: FS.getPath(newNode.id),
    });
  }

  async function handleFsDelete({ payload, requestId, app, webview, sandbox }) {
    const node = resolveFile(payload, app.id);
    if (!node) return respondError(webview, 'nova:fs:delete', requestId, 'NOT_FOUND', 'File not found');
    if (node.id === FS.rootId || node.id === FS.specialFolders?.trash
      || filesystemRelativePath(FS.getPath(node.id)) === '/data') {
      return respondError(webview, 'nova:fs:delete', requestId, 'PROTECTED_LOCATION', 'System filesystem roots cannot be deleted');
    }
    if (!canMutateFile(node, app, sandbox)) {
      return respondError(webview, 'nova:fs:delete', requestId, 'PERMISSION_DENIED', 'Delete app-owned files directly; shared files must be selected by the user or require fs:access');
    }
    const confirmed = confirmSharedFileChange(app, node, 'delete', sandbox);
    if (confirmed === null) {
      return respondError(webview, 'nova:fs:delete', requestId, 'UNAVAILABLE', 'User confirmation is required to delete a shared file');
    }
    if (!confirmed) return respond(webview, 'nova:fs:delete', requestId, { cancelled: true });
    if (payload?.permanent) {
      await FS.permanentDelete(node.id);
    } else {
      await FS.deleteToTrash(node.id);
    }
    return respond(webview, 'nova:fs:delete', requestId, { success: true });
  }

  async function handleFsList({ payload, requestId, app, webview, sandbox }) {
    const node = resolveFile(payload, app.id);
    if (!node) return respondError(webview, 'nova:fs:list', requestId, 'NOT_FOUND', 'Folder not found');
    if (node.type !== 'folder') {
      return respondError(webview, 'nova:fs:list', requestId, 'INVALID_OPERATION', 'Path is not a folder');
    }
    const hasMetadataPermission = grantedFor(app, 'fs:metadata');
    const hasMediaPermission = ['fs:read:images', 'fs:read:video', 'fs:read:audio']
      .some(permission => grantedFor(app, permission));
    if (!isOwnedByApp(node, app.id) && !hasFsAccess(app)
      && !hasMetadataPermission && !hasMediaPermission) {
      return respondError(webview, 'nova:fs:list', requestId, 'PERMISSION_DENIED', 'List app-owned files directly; shared files are available through the file picker or scoped media grants');
    }
    const children = FS.listDir(node.id).filter(child =>
      resolveFile({ id: child.id }, app.id)
      && (child.type === 'folder' || canReadMetadata(child, app, sandbox))
    );
    return respond(webview, 'nova:fs:list', requestId, {
      success: true,
      path: FS.getPath(node.id),
      files: children.map(c => ({
        id: c.id, name: c.name, type: c.type, mimeType: c.mimeType,
        size: c.size, modified: c.modified, created: c.created,
      })),
    });
  }

  async function handleMediaQuery({ payload, requestId, app, webview, sandbox }) {
    const type = payload?.type || 'all';
    const permissionForType = {
      image: 'fs:read:images',
      audio: 'fs:read:audio',
      video: 'fs:read:video',
    };
    if (!['all', 'image', 'audio', 'video'].includes(type)) {
      return respondError(webview, 'nova:media:query', requestId, 'INVALID_ARGS', 'type must be all, image, audio, or video');
    }

    const hasMetadata = grantedFor(app, 'fs:metadata');
    const readableTypes = type === 'all' ? Object.values(permissionForType) : [permissionForType[type]];
    if (!hasMetadata && !hasFsAccess(app) &&
        !readableTypes.some(permission => grantedFor(app, permission))) {
      return respondError(webview, 'nova:media:query', requestId, 'PERMISSION_DENIED', 'Media queries require a matching media-read grant, fs:metadata, or fs:access');
    }

    const mediaStore = window.NovaByteMediaStore;
    if (!mediaStore || typeof mediaStore.query !== 'function') {
      return respondError(webview, 'nova:media:query', requestId, 'UNAVAILABLE', 'NovaByte MediaStore is unavailable');
    }
    const indexed = mediaStore.query({
      type,
      offset: payload?.offset,
      limit: payload?.limit,
    });
    const files = indexed.filter(file => {
      const node = FS.files.get(file.id);
      return node?.type === 'file'
        && resolveFile({ id: file.id }, app.id)
        && canReadMetadata(node, app, sandbox);
    });
    return respond(webview, 'nova:media:query', requestId, { files });
  }

  async function handleFsMkdir({ payload, requestId, app, webview }) {
    const broadAccess = hasFsAccess(app);
    const { path, name } = payload ?? {};
    if (!name || typeof name !== 'string') {
      return respondError(webview, 'nova:fs:mkdir', requestId, 'INVALID_ARGS', 'name is required');
    }
    // rewriteDataPath returns '' for null/undefined path; treat that as
    // "root" so a caller can mkdir directly under the app's /data/<appId>/.
    const expandedMkdirPath = expandLogicalFsPath(String(path ?? ''), app.id);
    if (expandedMkdirPath === null) {
      return respondError(webview, 'nova:fs:mkdir', requestId, 'PERMISSION_DENIED', 'shared:/media: roots cannot address app data');
    }
    const resolvedPath = rewriteDataPath(expandedMkdirPath, app.id);
    let parent;
    if (resolvedPath) {
      parent = FS.getByPath(resolvedPath);
      if (!parent) {
        // mkdir '/data/' on a fresh install: the app's own root may not
        // exist yet (AppDirs only bootstraps system packages). Create the
        // caller-relative ancestors rather than failing NOT_FOUND on the
        // app's very first mkdir.
        parent = await ensureOwnAppDataAncestors(resolvedPath, app.id);
      }
    } else {
      parent = FS.files.get(FS.rootId);
    }
    if (!parent || parent.type !== 'folder') {
      return respondError(webview, 'nova:fs:mkdir', requestId, 'NOT_FOUND', 'Parent folder not found');
    }
    // fs:write:media also admits mkdir: the writable folders accept media
    // project subfolders (shared:/Pictures/Trip2026) without fs:access.
    const mkdirInMediaFolder = hasMediaWriteGrant(app)
      && !!sharedMediaFolderForPath(filesystemRelativePath(FS.getPath(parent.id)));
    if (!resolveFile({ id: parent.id }, app.id, true, broadAccess) && !mkdirInMediaFolder) {
      return respondError(webview, 'nova:fs:mkdir', requestId, 'PERMISSION_DENIED', 'Folders can only be created in app-owned storage unless fs:access is enabled');
    }
    const newFolder = await FS.createFolder(parent.id, name);
    return respond(webview, 'nova:fs:mkdir', requestId, {
      success: true,
      id: newFolder.id,
      path: FS.getPath(newFolder.id),
    });
  }

  async function handleFsStat({ payload, requestId, app, webview, sandbox }) {
    const node = resolveFile(payload, app.id);
    if (!node) return respondError(webview, 'nova:fs:stat', requestId, 'NOT_FOUND', 'File not found');
    if (!canReadMetadata(node, app, sandbox)) {
      return respondError(webview, 'nova:fs:stat', requestId, 'PERMISSION_DENIED', 'Shared file metadata requires fs:metadata or the matching media read grant');
    }
    return respond(webview, 'nova:fs:stat', requestId, { success: true, stat: fileToJSON(node) });
  }

  async function handleFsRename({ payload, requestId, app, webview, sandbox }) {
    const node = resolveFile(payload, app.id);
    if (!node) return respondError(webview, 'nova:fs:rename', requestId, 'NOT_FOUND', 'File not found');
    if (!canMutateFile(node, app, sandbox)) {
      return respondError(webview, 'nova:fs:rename', requestId, 'PERMISSION_DENIED', 'Rename app-owned files directly; shared files must be selected by the user or require fs:access');
    }
    // Validate the arguments before asking the user: an invalid name used to
    // trigger the shared-file confirmation and only then fail.
    if (typeof payload.name !== 'string' || !payload.name.trim()) {
      return respondError(webview, 'nova:fs:rename', requestId, 'INVALID_ARGS', 'name is required');
    }
    const confirmed = confirmSharedFileChange(app, node, 'rename', sandbox);
    if (confirmed === null) {
      return respondError(webview, 'nova:fs:rename', requestId, 'UNAVAILABLE', 'User confirmation is required to rename a shared file');
    }
    if (!confirmed) return respond(webview, 'nova:fs:rename', requestId, { cancelled: true });
    await FS.rename(node.id, payload.name);
    return respond(webview, 'nova:fs:rename', requestId, { success: true, name: payload.name });
  }

  async function handleFsMove({ payload, requestId, app, webview, sandbox }) {
    const broadAccess = hasFsAccess(app);
    const node = resolveFile(payload, app.id);
    if (!node) return respondError(webview, 'nova:fs:move', requestId, 'NOT_FOUND', 'File not found');
    if (!canMutateFile(node, app, sandbox)) {
      return respondError(webview, 'nova:fs:move', requestId, 'PERMISSION_DENIED', 'Move app-owned files directly; shared files must be selected by the user or require fs:access');
    }
    // Resolve and vet the destination before asking the user to confirm the
    // move: a bad destination used to trigger the shared-file confirmation
    // first and only then fail.
    const expandedDestPath = expandLogicalFsPath(String(payload.destPath ?? ''), app.id);
    if (expandedDestPath === null) {
      return respondError(webview, 'nova:fs:move', requestId, 'PERMISSION_DENIED', 'shared:/media: roots cannot address app data');
    }
    const destPath = rewriteDataPath(expandedDestPath, app.id);
    const destParent = destPath ? FS.getByPath(destPath) : null;
    if (!destParent || destParent.type !== 'folder') {
      return respondError(webview, 'nova:fs:move', requestId, 'NOT_FOUND', 'Destination folder not found');
    }
    // Same requireOwnAppData=true rule applies to the destination: a move
    // is still a mutation even though it only touches the target folder's
    // listing, not the target's own content — an app moving its own file
    // into another app's /data/<otherAppId>/ would otherwise be able to
    // plant files there despite never having write access to that folder
    // directly.
    if (!resolveFile({ id: destParent.id }, app.id, true, broadAccess)) {
      return respondError(webview, 'nova:fs:move', requestId, 'PERMISSION_DENIED', 'Destination folder is outside this app\'s data directory');
    }
    const confirmed = confirmSharedFileChange(app, node, 'move', sandbox);
    if (confirmed === null) {
      return respondError(webview, 'nova:fs:move', requestId, 'UNAVAILABLE', 'User confirmation is required to move a shared file');
    }
    if (!confirmed) return respond(webview, 'nova:fs:move', requestId, { cancelled: true });
    await FS.move(node.id, destParent.id);
    return respond(webview, 'nova:fs:move', requestId, { success: true, path: FS.getPath(node.id) });
  }

  /** Owner uid stamped onto storage by the trusted host (never app-supplied). */
  function storageOwnerUid() {
    return (typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.())
      ? String(NovaUserScope.ownerUid() || '')
      : '';
  }

  // Storage
  //
  // Backed by a single host-side IndexedDB database (NovaByte_AppStorage),
  // NOT localStorage. localStorage lives on the shared shell origin and is
  // readable by anything with same-origin access — a string key prefix
  // isn't real isolation, it just stops accidental collisions. IndexedDB
  // here still lives in the host's origin, but every record is keyed by
  // account, app id, signer owner and key, so one app's IPC calls can never read,
  // enumerate, or clear another app's rows even if it somehow forged a
  // request. Key characters are also restricted to prevent path-like
  // injection confusing downstream consumers of the raw key string.

  const STORAGE_DB_NAME = 'NovaByte_AppStorage';
  // Schema v3 adds the signing owner alongside the account owner. Apps still
  // address rows by app id and key; the host stamps both owner dimensions.
  const STORAGE_DB_VERSION = 3;
  const STORAGE_STORE = 'kv3';
  let storageDbPromise = null;

  function openStorageDB() {
    if (storageDbPromise) return storageDbPromise;
    storageDbPromise = new Promise((resolve, reject) => {
      let req;
      try {
        req = indexedDB.open(STORAGE_DB_NAME, STORAGE_DB_VERSION);
      } catch (e) {
        reject(e);
        return;
      }
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains(STORAGE_STORE)) {
          const store = d.createObjectStore(STORAGE_STORE, { keyPath: ['ownerUid', 'appId', 'appOwnerId', 'key'] });
          store.createIndex('by_owner_app', ['ownerUid', 'appId', 'appOwnerId']);
          store.createIndex('by_appId', 'appId');
          const legacyStoreName = d.objectStoreNames.contains('kv2')
            ? 'kv2'
            : d.objectStoreNames.contains('kv') ? 'kv' : null;
          if (legacyStoreName) {
            try {
              const fallbackOwner = storageOwnerUid() ||
                (typeof NovaUserScope !== 'undefined' && NovaUserScope ? String(NovaUserScope.legacyOwnerUid() || '') : '');
              const oldStore = e.target.transaction.objectStore(legacyStoreName);
              const copy = oldStore.getAll();
              copy.onsuccess = () => {
                for (const row of copy.result || []) {
                  if (row && typeof row === 'object') {
                    store.put({
                      ...row,
                      ownerUid: row.ownerUid || fallbackOwner,
                      appOwnerId: legacyOwnerIdForStorage(row.appId),
                    });
                  }
                }
              };
              copy.onerror = () => console.error('[AppSandbox] Failed migrating legacy app storage:', copy.error);
            } catch (error) {
              console.error('[AppSandbox] Failed migrating legacy app storage:', error);
            }
          }
        }
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = () => reject(req.error || new Error('Failed to open storage database'));
    });
    // If opening fails, drop the cached promise so the next caller can retry
    // rather than permanently rejecting forever.
    storageDbPromise.catch(() => { storageDbPromise = null; });
    return storageDbPromise;
  }

  function storageOwnerId(appId) {
    return window.AppOwnership?.ownerIdForAppId?.(appId) || 'unverified';
  }

  function legacyOwnerIdForStorage(appId) {
    return window.AppOwnership?.legacyOwnerIdForAppId?.(appId) || storageOwnerId(appId);
  }

  function storageOwnerKey(owner, appId, appOwnerId, key) {
    return [owner, appId, appOwnerId, key];
  }

  function storageAppRange(appId) {
    const owner = storageOwnerUid();
    return IDBKeyRange.bound([owner, appId, storageOwnerId(appId), ''], [owner, appId, storageOwnerId(appId), '\uffff'], false, false);
  }

  async function storageGet(appId, key) {
    const db = await openStorageDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readonly');
      const req = tx.objectStore(STORAGE_STORE).get(storageOwnerKey(storageOwnerUid(), appId, storageOwnerId(appId), key));
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => reject(req.error);
    });
  }

  // Look up the existing byteSize for a key in a single read, used by
  // storageSet's quota check. Returns 0 if the key doesn't exist yet.
  function storageExistingByteSize(db, appId, key) {
    return new Promise((resolve) => {
      const tx = db.transaction(STORAGE_STORE, 'readonly');
      const req = tx.objectStore(STORAGE_STORE).get(storageOwnerKey(storageOwnerUid(), appId, storageOwnerId(appId), key));
      req.onsuccess = () => resolve(req.result ? (req.result.byteSize || 0) : 0);
      req.onerror = () => resolve(0);
    });
  }

  async function storageAppUsageBytes(appId, db) {
    const owner = storageOwnerUid();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readonly');
      const idx = tx.objectStore(STORAGE_STORE).index('by_owner_app');
      const req = idx.openCursor(IDBKeyRange.only([owner, appId, storageOwnerId(appId)]));
      let total = 0;
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          total += cursor.value.byteSize || 0;
          cursor.continue();
        } else {
          resolve(total);
        }
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function storageSet(appId, key, value, valueBytes) {
    const db = await openStorageDB();
    const owner = storageOwnerUid();
    // Check quota against existing usage for this app minus whatever this
    // key already costs (so overwriting an existing key isn't double-counted).
    // Previously this made two redundant storageGet round-trips — one
    // discarded, one that only read byteSize. Now it's a single read.
    const [usage, existing] = await Promise.all([
      storageAppUsageBytes(appId, db),
      storageExistingByteSize(db, appId, key),
    ]);
    // Budgets are per (owner, app): one account filling its quota cannot
    // starve another account's headroom, because the ceiling is charged to
    // the account+app pair, not the machine.
    const appOwnerId = storageOwnerId(appId);
    const ledgerAppKey = owner ? `${owner}~${appId}~${appOwnerId}` : `${appId}~${appOwnerId}`;
    const quotaBytes = StorageLedger.getBudget(ledgerAppKey, 'storageQuotaBytes');
    if (usage - existing + valueBytes > quotaBytes) {
      const err = new Error('Storage quota exceeded');
      err.code = 'STORAGE_FULL';
      throw err;
    }
    // Per-USER total ceiling (default 2 GB, admin-adjustable per account):
    // the whole account's AppStorage footprint, not just this app's.
    if (owner) {
      const userUsage = await storageOwnerUsageBytes(owner, db);
      const userQuota = await storageUserQuotaBytes(owner);
      if (userQuota !== null && userUsage - existing + valueBytes > userQuota) {
        const err = new Error('Account storage quota exceeded');
        err.code = 'STORAGE_FULL';
        throw err;
      }
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readwrite');
      tx.objectStore(STORAGE_STORE).put({ ownerUid: owner, appId, appOwnerId, key, value, byteSize: valueBytes });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function storageUserQuotaBytes(owner) {
    const scope = typeof NovaUserScope !== 'undefined' ? NovaUserScope : null;
    if (!scope?.enabled?.()) return null;
    const uid = String(scope.uid?.() || '');
    if (!uid || /^guest(?:_|$)/.test(uid)) return null;
    if (uid !== owner || typeof scope.storageQuotaBytes !== 'function') {
      const error = new Error('The active account storage quota is unavailable.');
      error.code = 'STORAGE_QUOTA_UNAVAILABLE';
      throw error;
    }
    const quotaBytes = await scope.storageQuotaBytes();
    if (quotaBytes === null) return null;
    if (!Number.isSafeInteger(quotaBytes) || quotaBytes < 1024 * 1024 * 1024) {
      const error = new Error('The active account storage quota is invalid.');
      error.code = 'STORAGE_QUOTA_UNAVAILABLE';
      throw error;
    }
    return quotaBytes;
  }

  /** The active account's total AppStorage footprint (one index pass). */
  function storageOwnerUsageBytes(owner, db) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readonly');
      const idx = tx.objectStore(STORAGE_STORE).index('by_owner_app');
      const req = idx.openCursor(IDBKeyRange.bound([owner, ''], [owner, '\uffff'], false, false));
      let total = 0;
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          total += cursor.value.byteSize || 0;
          cursor.continue();
        } else {
          resolve(total);
        }
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function storageDelete(appId, key) {
    const db = await openStorageDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readwrite');
      tx.objectStore(STORAGE_STORE).delete(storageOwnerKey(storageOwnerUid(), appId, storageOwnerId(appId), key));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function storageClear(appId) {
    const db = await openStorageDB();
    const owner = storageOwnerUid();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readwrite');
      // Clear only THIS owner's rows for the app — another account's data
      // for the same app is not "clear app data"'s to take.
      tx.objectStore(STORAGE_STORE).index('by_owner_app').openCursor(IDBKeyRange.only([owner, appId, storageOwnerId(appId)])).onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function migrateStorageOwner(appId, fromOwnerId, toOwnerId) {
    if (!appId || !fromOwnerId || !toOwnerId || fromOwnerId === toOwnerId) return 0;
    const db = await openStorageDB();
    const owner = storageOwnerUid();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readwrite');
      const store = tx.objectStore(STORAGE_STORE);
      const req = store.index('by_owner_app').openCursor(IDBKeyRange.only([owner, appId, fromOwnerId]));
      let migrated = 0;
      req.onsuccess = event => {
        const cursor = event.target.result;
        if (!cursor) return;
        store.put({ ...cursor.value, appOwnerId: toOwnerId });
        migrated++;
        cursor.continue();
      };
      req.onerror = () => reject(req.error || new Error('Failed to migrate app storage owner'));
      tx.oncomplete = () => resolve(migrated);
      tx.onerror = () => reject(tx.error || new Error('Failed to migrate app storage owner'));
    });
  }

  // Wipe every row in the nova:storage store, regardless of appId. For
  // factory-reset / "Wipe All Data" — unlike storageClear(appId), this
  // isn't scoped to one app because a factory reset needs to clear
  // everything, including any rows left behind by an app that's since
  // been uninstalled (an already-cleaned entry wouldn't appear in
  // OS.apps for a per-appId sweep to find). Goes through the same
  // cached connection as every other storage* function rather than
  // indexedDB.deleteDatabase(STORAGE_DB_NAME) directly, since a raw
  // delete call would block on this module's own open connection
  // (storageDbPromise) for the lifetime of the session.
  async function clearAllStorage() {
    const db = await openStorageDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readwrite');
      tx.objectStore(STORAGE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function storageKeys(appId) {
    const db = await openStorageDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORAGE_STORE, 'readonly');
      const req = tx.objectStore(STORAGE_STORE).index('by_owner_app').openCursor(IDBKeyRange.only([storageOwnerUid(), appId, storageOwnerId(appId)]));
      const keys = [];
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          keys.push(cursor.value.key);
          cursor.continue();
        } else {
          resolve(keys);
        }
      };
      req.onerror = () => reject(req.error);
    });
  }

  function validateStorageKey(rawKey) {
    const key = String(rawKey ?? '');
    if (!key || !STORAGE_KEY_REGEX.test(key)) return null;
    return key;
  }

  async function handleStorageGet({ payload, requestId, app, webview }) {
    const rawKey = validateStorageKey(payload?.key);
    if (!rawKey) {
      return respondError(webview, 'nova:storage:get', requestId, 'INVALID_ARGS', 'Invalid storage key');
    }
    try {
      const value = await storageGet(app.id, rawKey);
      return respond(webview, 'nova:storage:get', requestId, { success: true, value });
    } catch (e) {
      log('warn', 'storageGet failed', e);
      return respondError(webview, 'nova:storage:get', requestId, 'STORAGE_READ_FAILED',
        `Could not read app storage: ${e?.message || e}`);
    }
  }

  async function handleStorageSet({ payload, requestId, app, webview }) {
    const rawKey = validateStorageKey(payload?.key);
    if (!rawKey) {
      return respondError(webview, 'nova:storage:set', requestId, 'INVALID_ARGS', 'Invalid storage key');
    }
    // Enforce a per-value size cap, and storageSet enforces the per-app quota
    // against real existing usage in the DB (not just a per-call check).
    // IndexedDB stores structured values directly, so an object value's real
    // on-disk size is its JSON representation — measure that, not the
    // '[object Object]' that String(value) would give, otherwise the quota
    // check is silently too lenient for any non-string value.
    const value = payload?.value ?? '';
    // JSON.stringify can throw on a value the guest bridge would never carry
    // anyway (cyclic structures, BigInt) — but handleAPICall's catch-all
    // surfaces that as an opaque INTERNAL_ERROR. Validate it explicitly so
    // the guest gets a precise INVALID_ARGS instead.
    let valueJson;
    try {
      valueJson = typeof value === 'string' ? value : JSON.stringify(value);
    } catch (e) {
      return respondError(webview, 'nova:storage:set', requestId, 'INVALID_ARGS',
        `Value is not JSON-serializable: ${e?.message || e}`);
    }
    const valueBytes = sharedTextEncoder.encode(valueJson).length;
    if (valueBytes > STORAGE_VALUE_MAX_BYTES) {
      return respondError(webview, 'nova:storage:set', requestId, 'STORAGE_FULL', `Value exceeds ${STORAGE_VALUE_MAX_BYTES} byte limit`);
    }
    try {
      await storageSet(app.id, rawKey, value, valueBytes);
      const ledgerOwner = storageOwnerUid();
      const ledgerKey = ledgerOwner ? `${ledgerOwner}~${app.id}` : app.id;
      StorageLedger.noteRequest(ledgerKey);
      StorageLedger.noteBytes(ledgerKey, { written: valueBytes });
      return respond(webview, 'nova:storage:set', requestId, { success: true });
    } catch (e) {
      if (e && e.code === 'STORAGE_FULL') {
        return respondError(webview, 'nova:storage:set', requestId, 'STORAGE_FULL', e.message || 'Storage quota exceeded');
      }
      if (e && e.code === 'STORAGE_QUOTA_UNAVAILABLE') {
        return respondError(webview, 'nova:storage:set', requestId, e.code, e.message);
      }
      return respondError(webview, 'nova:storage:set', requestId, 'STORAGE_FULL', 'Failed to write to storage');
    }
  }

  async function handleStorageDelete({ payload, requestId, app, webview }) {
    const rawKey = validateStorageKey(payload?.key);
    if (!rawKey) {
      return respondError(webview, 'nova:storage:delete', requestId, 'INVALID_ARGS', 'Invalid storage key');
    }
    try {
      await storageDelete(app.id, rawKey);
      StorageLedger.noteRequest(app.id);
      return respond(webview, 'nova:storage:delete', requestId, { success: true });
    } catch (e) {
      return respondError(webview, 'nova:storage:delete', requestId, 'ERROR', e?.message || 'Unknown error');
    }
  }

  async function handleStorageClear({ requestId, app, webview }) {
    try {
      await storageClear(app.id);
      return respond(webview, 'nova:storage:clear', requestId, { success: true });
    } catch (e) {
      return respondError(webview, 'nova:storage:clear', requestId, 'ERROR', e?.message || 'Unknown error');
    }
  }

  async function handleStorageKeys({ requestId, app, webview }) {
    try {
      const keys = await storageKeys(app.id);
      return respond(webview, 'nova:storage:keys', requestId, { success: true, keys });
    } catch (e) {
      return respondError(webview, 'nova:storage:keys', requestId, 'ERROR', e?.message || 'Unknown error');
    }
  }

  // An app asking about its own usage — the storage equivalent of Android's
  // StorageManager. Returns the authoritative IndexedDB usage plus the
  // ledger budget, so an app can stay under its own quota without guessing.
  async function handleStorageUsage({ requestId, app, webview }) {
    try {
      const db = await openStorageDB();
      const usage = await storageAppUsageBytes(app.id, db);
      return respond(webview, 'nova:storage:usage', requestId, {
        success: true,
        usage,
        budget: StorageLedger.getBudget(app.id, 'storageQuotaBytes'),
      });
    } catch (e) {
      return respondError(webview, 'nova:storage:usage', requestId, 'ERROR', e?.message || 'Unknown error');
    }
  }

  /* ---------------- data portability — data:export / data:backup ----------
     Listed in the early permission docs, never implemented, and eventually
     removed as dead metadata — this is the real thing.

     Scope: strictly the CALLING app's own key/value namespace (the same
     IndexedDB store nova:storage:* uses). Both permissions are 'low' risk
     because there is no cross-app path: export/backup serialize the
     caller's own namespace, and restore/import refuse any envelope whose
     appId does not match the caller, so one app cannot use another app's
     backup as a data-transfer channel. Restores verify the envelope's
     checksum before writing anything, so a corrupted or hand-edited
     envelope fails cleanly instead of half-writing.

     Envelope: { novaDataEnvelope: 1, format, kind: 'backup'|'export',
     appId, capturedAt, storage: {key: value}, counts: {keys, bytes},
     checksum } — checksum is sha256 over a key-sorted serialization of
     storage. Values round-trip through the same storageSet path as
     nova:storage:set, so per-value caps and the per-app quota apply. */

  const DATA_ENVELOPE_FORMAT = 1;

  /* sha256 hex — Node crypto when running inside the NW host (the common
     case for the sandbox bridge), WebCrypto everywhere else. Checksums
     are async throughout so both paths work. */
  async function sha256Hex(text) {
    if (typeof require === 'function') {
      try {
        return require('crypto').createHash('sha256').update(text).digest('hex');
      } catch (_) { /* fall through to WebCrypto */ }
    }
    if (typeof crypto !== 'undefined' && typeof crypto?.subtle?.digest === 'function') {
      const digest = await crypto.subtle.digest('SHA-256', sharedTextEncoder.encode(text));
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    }
    throw new Error('No SHA-256 implementation available for data envelope checksums');
  }

  async function dataChecksum(storageMap) {
    /* Key-sorted pair list — stable across insertion order so the
       checksum a backup produced is the checksum a restore verifies. */
    const canonical = JSON.stringify(
      Object.keys(storageMap).sort().map(k => [k, storageMap[k]])
    );
    return sha256Hex(canonical);
  }

  async function readOwnNamespace(appId) {
    const keys = await storageKeys(appId);
    const entries = await Promise.all(keys.map(async k => [k, await storageGet(appId, k)]));
    return Object.fromEntries(entries);
  }

  async function makeDataEnvelope(kind, appId, storageMap) {
    let bytes = 0;
    for (const [k, v] of Object.entries(storageMap)) {
      let json;
      try { json = typeof v === 'string' ? v : JSON.stringify(v); } catch (_) { json = String(v); }
      bytes += sharedTextEncoder.encode(k).length + sharedTextEncoder.encode(json).length;
    }
    return {
      novaDataEnvelope: 1,
      format: DATA_ENVELOPE_FORMAT,
      kind,
      appId,
      capturedAt: new Date().toISOString(),
      storage: storageMap,
      counts: { keys: Object.keys(storageMap).length, bytes },
      checksum: await dataChecksum(storageMap),
    };
  }

  /* Returns { env } on success or { error, message } for respondError. */
  async function validateDataEnvelope(payload, callerAppId, kind) {
    const env = payload?.envelope;
    if (!env || typeof env !== 'object' || env.novaDataEnvelope !== 1 || env.format !== DATA_ENVELOPE_FORMAT) {
      return { error: 'INVALID_ARGS', message: 'envelope must be a data envelope produced by nova.data.export or nova.data.backup' };
    }
    if (env.kind !== kind) {
      return { error: 'INVALID_ARGS', message: `envelope kind mismatch: expected '${kind}', got '${env.kind}'` };
    }
    if (env.appId !== callerAppId) {
      /* Not INVALID_ARGS — this is a policy boundary: envelopes are pinned
         to their appId and cross-app restore is refused outright. */
      return { error: 'POLICY_BLOCKED', message: 'envelope belongs to a different app — envelopes only restore into their own app' };
    }
    if (!env.storage || typeof env.storage !== 'object' || Array.isArray(env.storage)) {
      return { error: 'INVALID_ARGS', message: 'envelope.storage must be an object of key/value pairs' };
    }
    if (typeof env.checksum !== 'string' || (await dataChecksum(env.storage)) !== env.checksum) {
      return { error: 'INVALID_ARGS', message: 'envelope checksum mismatch — the data is corrupt or was modified' };
    }
    return { env };
  }

  /* Writes one namespace entry through the same path as nova:storage:set
     (per-value cap + quota + ledger accounting). Returns {ok, bytes} or
     {ok:false, reason}. */
  async function writeOwnNamespaceEntry(appId, key, value) {
    let valueJson;
    try { valueJson = typeof value === 'string' ? value : JSON.stringify(value); } catch (e) {
      return { ok: false, reason: `not JSON-serializable: ${e?.message || e}` };
    }
    const valueBytes = sharedTextEncoder.encode(valueJson).length;
    if (valueBytes > STORAGE_VALUE_MAX_BYTES) {
      return { ok: false, reason: `value exceeds ${STORAGE_VALUE_MAX_BYTES} byte limit` };
    }
    try {
      await storageSet(appId, key, value, valueBytes);
      StorageLedger.noteRequest(appId);
      StorageLedger.noteBytes(appId, { written: valueBytes });
      return { ok: true, bytes: valueBytes };
    } catch (e) {
      return { ok: false, reason: e && e.code === 'STORAGE_FULL' ? 'per-app storage quota exceeded' : 'write failed' };
    }
  }

  async function handleDataBackup({ requestId, app, webview }) {
    try {
      const storage = await readOwnNamespace(app.id);
      StorageLedger.noteRequest(app.id);
      return respond(webview, 'nova:data:backup', requestId, {
        success: true,
        envelope: await makeDataEnvelope('backup', app.id, storage),
      });
    } catch (e) {
      return respondError(webview, 'nova:data:backup', requestId, 'ERROR', e?.message || 'Failed to back up app data');
    }
  }

  async function handleDataRestore({ payload, requestId, app, webview }) {
    const check = await validateDataEnvelope(payload, app.id, 'backup');
    if (check.error) {
      return respondError(webview, 'nova:data:restore', requestId, check.error, check.message);
    }
    const { clearFirst } = payload || {};
    try {
      if (clearFirst === true) {
        await storageClear(app.id);
      }
      let restoredKeys = 0;
      const failedKeys = [];
      for (const [key, value] of Object.entries(check.env.storage)) {
        const result = await writeOwnNamespaceEntry(app.id, key, value);
        if (result.ok) restoredKeys++;
        else failedKeys.push({ key, reason: result.reason });
      }
      return respond(webview, 'nova:data:restore', requestId, {
        success: true, restoredKeys, cleared: clearFirst === true, failedKeys,
      });
    } catch (e) {
      return respondError(webview, 'nova:data:restore', requestId, 'ERROR', e?.message || 'Failed to restore app data');
    }
  }

  async function handleDataExport({ payload, requestId, app, webview }) {
    const keys = Array.isArray(payload?.keys) ? payload.keys : null;
    const prefix = typeof payload?.prefix === 'string' && payload.prefix.length ? payload.prefix : null;
    if (!keys && !prefix) {
      return respondError(webview, 'nova:data:export', requestId, 'INVALID_ARGS',
        'provide keys (array of storage keys) or prefix (key prefix) — for everything, use nova:data:backup');
    }
    if (keys && keys.length > 1000) {
      return respondError(webview, 'nova:data:export', requestId, 'INVALID_ARGS', 'keys is limited to 1000 entries per export');
    }
    try {
      const namespace = await readOwnNamespace(app.id);
      let selected;
      if (keys) {
        const wanted = new Set(keys.map(k => String(k)));
        selected = Object.fromEntries(Object.entries(namespace).filter(([k]) => wanted.has(k)));
      } else {
        selected = Object.fromEntries(Object.entries(namespace).filter(([k]) => k.startsWith(prefix)));
      }
      StorageLedger.noteRequest(app.id);
      return respond(webview, 'nova:data:export', requestId, {
        success: true,
        envelope: await makeDataEnvelope('export', app.id, selected),
      });
    } catch (e) {
      return respondError(webview, 'nova:data:export', requestId, 'ERROR', e?.message || 'Failed to export app data');
    }
  }

  async function handleDataImport({ payload, requestId, app, webview }) {
    const check = await validateDataEnvelope(payload, app.id, 'export');
    if (check.error) {
      return respondError(webview, 'nova:data:import', requestId, check.error, check.message);
    }
    try {
      /* Merge semantics only: import writes the envelope's keys over the
         live namespace and never deletes keys it doesn't contain. The
         destructive path (wiping before writing) is backup/restore with
         clearFirst, which is a different permission with full-snapshot
         semantics. */
      let importedKeys = 0;
      const failedKeys = [];
      for (const [key, value] of Object.entries(check.env.storage)) {
        const result = await writeOwnNamespaceEntry(app.id, key, value);
        if (result.ok) importedKeys++;
        else failedKeys.push({ key, reason: result.reason });
      }
      return respond(webview, 'nova:data:import', requestId, { success: true, importedKeys, failedKeys });
    } catch (e) {
      return respondError(webview, 'nova:data:import', requestId, 'ERROR', e?.message || 'Failed to import app data');
    }
  }

  // Host-side snapshot of the storage ledger for the Settings storage and
  // privacy dashboard. Settings runs in the trusted host tier and calls
  // AppSandbox.storageLedgerSnapshot() directly — this is deliberately NOT
  // reachable over the sandbox IPC bridge, so apps can never enumerate each
  // other's accounting or the access audit.
  async function storageLedgerSnapshot() {
    let db = null;
    try { db = await openStorageDB(); } catch (e) { db = null; }
    const apps = [];
    for (const stats of StorageLedger.getAllStats()) {
      let kvUsage = 0;
      if (db) {
        try { kvUsage = await storageAppUsageBytes(stats.appId, db); } catch (e) { kvUsage = 0; }
      }
      apps.push({ ...stats, kvUsage });
    }
    return { apps, accessLog: StorageLedger.listAccess(null, 100) };
  }

  // ── fs:watch (fs:watch permission) ─────────────────────────────────────
  // Change notifications for paths the app could already read. Watching is
  // reading: the watcher is only created for a path that passes the exact
  // same access checks as nova:fs:read (app-owned paths need no grant,
  // shared paths need the same grants a read would), and the fs:watch
  // grant is required on top. Delivery is abstract-FS polling (works
  // across every backend, including the in-memory one) with a debounce so
  // a burst of writes is one event, a per-app push cap so a hot tree can't
  // flood the guest, and a hard per-app watcher budget. Events are
  // best-effort: a missed tick self-heals on the next poll because the
  // snapshot is only advanced after the decision.
  const fsWatchers = new Map();      // watcherId -> record
  const fsWatchPushLog = new Map();  // appId -> [timestamps]
  const fsWatchConfig = { pollMs: 2000, debounceMs: 300, pushesPerMinute: 60 };
  const FS_WATCH_MAX_PER_APP = 8;

  function snapshotFsTarget(node) {
    if (node.type === 'folder') {
      const kids = FS.listDir(node.id)
        .map((c) => `${c.id}~${c.name}~${c.type}~${c.modified ?? ''}`)
        .sort()
        .join('|');
      return 'dir:' + kids;
    }
    return `file:${node.modified ?? 0}:${node.size ?? 0}`;
  }

  // Polling re-resolves by path, and resolveFile rewrites every /data/...
  // path into the CALLER's own subtree — a canonical /data/<appId>/...
  // path would double-nest (/data/<appId>/<appId>/...). App-owned targets
  // therefore poll on the caller-relative form ('/data/' + rest); shared
  // paths resolve as-is.
  function watchablePathFor(node, appId) {
    const canonical = FS.getPath(node.id);
    const prefix = '/data/' + appDataSegment(appId) + '/';
    if (canonical.startsWith(prefix)) {
      return '/data/' + canonical.slice(prefix.length);
    }
    return canonical;
  }

  function stopFsWatcher(watcherId) {
    const w = fsWatchers.get(watcherId);
    if (!w) return false;
    clearInterval(w.timer);
    clearTimeout(w.debounceTimer);
    fsWatchers.delete(watcherId);
    return true;
  }

  function stopFsWatchersForApp(appId) {
    let stopped = 0;
    for (const [id, w] of [...fsWatchers.entries()]) {
      if (w.appId === appId) { stopFsWatcher(id); stopped++; }
    }
    return stopped;
  }

  function fsWatchPushAllowed(appId) {
    const now = Date.now();
    const recent = (fsWatchPushLog.get(appId) || []).filter((t) => t > now - 60_000);
    if (recent.length >= fsWatchConfig.pushesPerMinute) {
      fsWatchPushLog.set(appId, recent);
      return false;
    }
    recent.push(now);
    fsWatchPushLog.set(appId, recent);
    return true;
  }

  function canWatchFsTarget(node, app, sandbox) {
    if (!node) return false;
    if (node.type !== 'folder') return canReadFileContents(node, app, sandbox);
    const hasMediaPermission = ['fs:read:images', 'fs:read:video', 'fs:read:audio']
      .some(permission => grantedFor(app, permission));
    return isOwnedByApp(node, app.id)
      || hasFsAccess(app)
      || grantedFor(app, 'fs:metadata')
      || hasMediaPermission;
  }

  function revokeUnauthorizedFsWatchersForApp(appId) {
    let stopped = 0;
    for (const [id, watcher] of [...fsWatchers.entries()]) {
      if (watcher.appId !== appId) continue;
      if (grantedFor(watcher.app, 'fs:watch')
        && canWatchFsTarget(watcher.lastNode, watcher.app, watcher.sandbox)) continue;
      if (stopFsWatcher(id)) stopped++;
    }
    return stopped;
  }

  function pollFsWatcher(watcherId) {
    const w = fsWatchers.get(watcherId);
    if (!w) return;
    if (!grantedFor(w.app, 'fs:watch')) {
      stopFsWatcher(watcherId);
      return;
    }
    // Re-resolve by canonical path each tick: the node may have been
    // renamed, rewritten, or deleted since the watcher was created.
    let node = null;
    try { node = resolveFile({ path: w.watchPath }, w.appId) || null; } catch (_) { node = null; }
    if (!canWatchFsTarget(node || w.lastNode, w.app, w.sandbox)) {
      stopFsWatcher(watcherId);
      return;
    }
    if (node) w.lastNode = node;
    let snap = null;
    if (node) { try { snap = snapshotFsTarget(node); } catch (_) { snap = null; } }
    if (snap === w.snapshot) return;

    // State changed since the last tick — debounce, then push one event.
    clearTimeout(w.debounceTimer);
    w.debounceTimer = setTimeout(() => {
      const live = fsWatchers.get(watcherId);
      if (!live) return;
      if (!grantedFor(live.app, 'fs:watch')) {
        stopFsWatcher(watcherId);
        return;
      }
      let node2 = null;
      try { node2 = resolveFile({ path: live.watchPath }, live.appId) || null; } catch (_) { node2 = null; }
      if (!canWatchFsTarget(node2 || live.lastNode, live.app, live.sandbox)) {
        stopFsWatcher(watcherId);
        return;
      }
      if (node2) live.lastNode = node2;
      let snap2 = null;
      if (node2) { try { snap2 = snapshotFsTarget(node2); } catch (_) { snap2 = null; } }
      const prev = live.snapshot;
      live.snapshot = snap2;
      if (!fsWatchPushAllowed(live.appId)) return; // coalesced; snapshot already advanced
      const kind = snap2 === null ? 'deleted' : (prev === null ? 'created' : 'changed');
      try {
        respond(live.webview, 'nova:fs:changed', generateRequestId(), {
          watcherId: watcherId,
          path: live.canonicalPath,
          kind: kind,
          timestamp: new Date().toISOString(),
        });
      } catch (_) { /* best-effort delivery */ }
    }, Math.max(0, Number(fsWatchConfig.debounceMs) || 0));
    w.snapshot = snap;
  }

  async function handleFsWatch({ payload, requestId, app, webview, sandbox }) {
    if (!grantedFor(app, 'fs:watch')) {
      return respondError(webview, 'nova:fs:watch', requestId, 'PERMISSION_DENIED', 'fs:watch permission required');
    }
    const rawPath = payload?.path;
    if (typeof rawPath !== 'string' || !rawPath) {
      return respondError(webview, 'nova:fs:watch', requestId, 'INVALID_ARGS', 'path is required');
    }
    const node = resolveFile({ path: rawPath }, app.id);
    if (!node) {
      return respondError(webview, 'nova:fs:watch', requestId, 'NOT_FOUND', 'File or folder not found');
    }
    // Watching is reading: require the same path access as a read, and
    // re-check it for every notification as permissions can be revoked.
    if (!canWatchFsTarget(node, app, sandbox)) {
      return respondError(webview, 'nova:fs:watch', requestId, 'PERMISSION_DENIED',
        'watching requires the same access as reading: app-owned paths need no grant, shared paths need the nova:fs:read grants');
    }
    // The caller supplies the watcher id it registered its listener under
    // (the facade generates one per watch() call) — honor it so pushed
    // events carry an id the guest can actually dispatch, including on
    // FIRST registration. Re-registering an existing watcher of this app
    // replaces its target instead of consuming a second budget slot; a
    // foreign id falls through to a fresh host-side id, never hijacked.
    // EVERY new registration counts against the budget — only a true
    // re-registration of the app's own watcher skips it.
    let watcherId = null;
    let reRegister = false;
    if (typeof payload?.watcherId === 'string' && /^w_[a-z0-9_]{4,64}$/.test(payload.watcherId)) {
      const existing = fsWatchers.get(payload.watcherId);
      if (existing && existing.appId === app.id) {
        watcherId = payload.watcherId;
        reRegister = true;
      } else if (!existing) {
        watcherId = payload.watcherId;
      }
    }
    if (!reRegister) {
      const mine = [...fsWatchers.values()].filter((w) => w.appId === app.id).length;
      if (mine >= FS_WATCH_MAX_PER_APP) {
        return respondError(webview, 'nova:fs:watch', requestId, 'RATE_LIMITED', `Max ${FS_WATCH_MAX_PER_APP} watchers per app`);
      }
      if (!watcherId) {
        watcherId = 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      }
    } else {
      stopFsWatcher(watcherId);
    }
    const record = {
      appId: app.id,
      canonicalPath: FS.getPath(node.id),
      watchPath: watchablePathFor(node, app.id),
      snapshot: snapshotFsTarget(node),
      lastNode: node,
      app,
      sandbox,
      webview,
      timer: null,
      debounceTimer: null,
    };
    fsWatchers.set(watcherId, record);
    record.timer = setInterval(() => pollFsWatcher(watcherId), Math.max(10, Number(fsWatchConfig.pollMs) || 2000));
    return respond(webview, 'nova:fs:watch', requestId, {
      success: true,
      watcherId: watcherId,
      path: record.canonicalPath,
    });
  }

  async function handleFsUnwatch({ payload, requestId, app, webview }) {
    const watcherId = payload?.watcherId;
    const w = typeof watcherId === 'string' ? fsWatchers.get(watcherId) : null;
    // Idempotent and silent about other apps' watcher ids — an unknown id
    // and a foreign id are the same "cleared: false".
    const cleared = !!(w && w.appId === app.id && stopFsWatcher(watcherId));
    return respond(webview, 'nova:fs:unwatch', requestId, { success: true, cleared: cleared });
  }

  // File dialogs

  async function handleDialogOpen({ payload, requestId, app, webview, sandbox }) {
    // Same accept contract as the other two pickers (nova:files:open,
    // nova:sysdialog:open): MIME types and/or .ext entries, array or comma
    // string. An invalid list is rejected loudly instead of silently opening
    // an unfiltered dialog.
    if (payload?.accept !== undefined && normalizePickerAcceptList(payload?.accept) === null) {
      return respondError(webview, 'nova:dialog:open', requestId, 'INVALID_ARGS',
        'accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")');
    }
    showFileDialog('open', webview, 'nova:dialog:open', requestId, app, payload, sandbox);
    // Response is sent from the dialog's confirm/cancel handler.
  }

  async function handleDialogSave({ payload, requestId, app, webview, sandbox }) {
    showFileDialog('save', webview, 'nova:dialog:save', requestId, app, payload, sandbox);
  }

  // The trusted picker returns host paths; sandbox filesystem APIs use a
  // separate virtual filesystem and cannot resolve those paths as nodes.

  // Picker accept-list contract (shared by nova:files:open and
  // nova:sysdialog:open): an app may pass MIME types ('text/plain'),
  // file extensions ('.json'), or both, matching <input accept> semantics —
  // SystemDialogs.acceptFilter() has always understood both forms. The
  // files:open handler used to validate entries as MIME-only, so an app
  // sending ['.json', 'text/plain'] was rejected with INVALID_ARGS before
  // the picker ever opened. Both handlers now share this validator.
  const PICKER_ACCEPT_MAX_ENTRIES = 20;
  const PICKER_ACCEPT_ENTRY_MAX_LEN = 64;
  const PICKER_ACCEPT_MIME_RE = /^[\w.+*-]+\/[\w.+*-]+$/;
  const PICKER_ACCEPT_EXT_RE = /^\.[\w+-]+$/i;

  function isValidPickerAcceptEntry(entry) {
    return typeof entry === 'string' && entry.length <= PICKER_ACCEPT_ENTRY_MAX_LEN
      && (PICKER_ACCEPT_MIME_RE.test(entry) || PICKER_ACCEPT_EXT_RE.test(entry));
  }

  // Validates an accept list (array or, for sysdialog, a comma-separated
  // string) and returns it in the single form SystemDialogs consumes:
  // one comma-joined string. Returns undefined for "no filter".
  function normalizePickerAcceptList(raw) {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw === 'string') return raw.length <= 512 ? raw : undefined;
    if (!Array.isArray(raw) || raw.length > PICKER_ACCEPT_MAX_ENTRIES
      || raw.some(entry => !isValidPickerAcceptEntry(entry))) {
      return null; // invalid — caller responds INVALID_ARGS
    }
    return raw.join(',');
  }

  // Multi-select ceiling for a single picker call. Each picked file is read
  // into memory and base64-framed across the guest bridge (up to 10 MB per
  // file), so an uncapped multi-pick lets an app memory-bomb its own sandbox
  // through the bridge. 25 covers real photo/batch-import workflows.
  const PICKER_MULTI_MAX_FILES = 25;

  // Builds a (name, mimeType) => boolean matcher from an accept list in any
  // form the pickers accept (comma string or array of MIME types and/or .ext
  // rules). Mirrors SystemDialogs.acceptFilter semantics: extension rules
  // match by filename suffix; MIME rules match the node's type exactly (or
  // by type/* prefix) and let unidentified (application/octet-stream) files
  // through, since the mime table cannot rule them out. Returns null when
  // the list yields no usable rule. Used by the nova:dialog:open overlay,
  // whose accept field used to be display-only (a "Filter:" label) while the
  // documented example passed ['.txt', '.md'].
  function pickerAcceptMatcher(rawAccept) {
    const joined = normalizePickerAcceptList(rawAccept);
    if (!joined) return null;
    const rules = String(joined).split(',').map(r => r.trim().toLowerCase())
      .filter(r => PICKER_ACCEPT_EXT_RE.test(r) || PICKER_ACCEPT_MIME_RE.test(r));
    if (!rules.length) return null;
    return (name, mimeType) => {
      const lowerName = String(name || '').toLowerCase();
      const type = String(mimeType || '').toLowerCase() || 'application/octet-stream';
      return rules.some(rule => {
        if (PICKER_ACCEPT_EXT_RE.test(rule)) return lowerName.endsWith(rule);
        if (type === 'application/octet-stream') return true;
        if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1));
        return type === rule;
      });
    };
  }

  // True when the bytes are clean UTF-8 text (no NUL bytes, decodes under a
  // strict decoder). Used for files the mime table can't type — a
  // '.recipe'-style custom text format looks like application/octet-stream
  // but is plain text an app must be able to read as text. Genuinely binary
  // content virtually always contains NULs or invalid UTF-8 sequences and
  // still comes back base64 with encoding:'base64'.
  function looksLikeUtf8Text(bytes) {
    if (!bytes || !bytes.length) return true;
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0) return false;
    }
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function readPickedHostFile(picked) {
    const path = require('path');
    const filePath = typeof picked?.path === 'string' ? picked.path : '';
    const name = typeof picked?.name === 'string' ? picked.name : '';
    const resolvedPath = path.resolve(filePath);
    if (!filePath || !path.isAbsolute(filePath) || !name ||
        name !== path.basename(resolvedPath)) {
      throw new Error('The system picker returned an invalid file');
    }

    const fileHandle = await require('fs').promises.open(resolvedPath, 'r');
    try {
      const stats = await fileHandle.stat();
      if (!stats.isFile()) throw new Error('Select a regular file');
      if (stats.size > 10_000_000) throw new Error('Selected files are limited to 10 MB');
      const data = await fileHandle.readFile();
      if (data.length > 10_000_000) throw new Error('Selected files are limited to 10 MB');

      const mimeType = typeof picked.mimeType === 'string' ? picked.mimeType : 'application/octet-stream';
      const isText = mimeType.startsWith('text/') ||
        ['application/json', 'application/x-sh', 'application/xml'].includes(mimeType) ||
        // Unknown-typed files: sniff. Returning clean UTF-8 as text keeps
        // custom text formats ('.recipe', '.yaml', …) readable; real binary
        // fails the sniff and stays base64. See looksLikeUtf8Text.
        (mimeType === 'application/octet-stream' && looksLikeUtf8Text(data));
      return {
        name,
        path: resolvedPath,
        mimeType,
        size: data.length,
        content: isText ? data.toString('utf8') : data.toString('base64'),
        ...(isText ? {} : { encoding: 'base64' }),
      };
    } finally {
      await fileHandle.close();
    }
  }

  // New dialog pair remains separate from the virtual-filesystem picker API.
  async function handleSysDialogOpen({ payload, requestId, app, webview, sandbox }) {
    if (typeof window.SystemDialogs === 'undefined') {
      return respondError(webview, 'nova:sysdialog:open', requestId, 'UNAVAILABLE', 'SystemDialogs not loaded');
    }
    // accept: a comma-separated string OR an array of MIME types and/or file
    // extensions — same contract as nova:files:open (normalizePickerAcceptList).
    // Previously only the string form was read, so an app's array accept list
    // was silently dropped and the picker showed every file unfiltered.
    const accept = normalizePickerAcceptList(payload?.accept);
    if (accept === null) {
      return respondError(webview, 'nova:sysdialog:open', requestId, 'INVALID_ARGS',
        'accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")');
    }
    // multiple: true — SystemDialogs has always supported click-to-toggle
    // multi-select (open mode only), but this bridge never forwarded the
    // flag, so every multi-file picker silently degraded to single-file.
    const multiple = payload?.multiple === true;
    try {
      const picked = await window.SystemDialogs.open({
        title: typeof payload?.title === 'string' ? payload.title.slice(0, 100) : undefined,
        startPath: typeof payload?.startPath === 'string' && payload.startPath.length <= 4096
          ? payload.startPath
          : undefined,
        accept: accept || undefined,
        multiple,
        pathOnly: true,
      });
      if (!picked) return respond(webview, 'nova:sysdialog:open', requestId, { cancelled: true });
      // Single picks resolve one descriptor; multi picks resolve an array.
      // Normalize to an array of entries either way and answer with both
      // shapes: `files` (always an array) and `file` (the first entry), so
      // single-select apps keep their existing result.file reads while
      // multi-select apps get a stable list.
      const entries = Array.isArray(picked) ? picked : [picked];
      if (entries.length > PICKER_MULTI_MAX_FILES) {
        return respondError(webview, 'nova:sysdialog:open', requestId, 'LIMIT_REACHED',
          `Multi-select is limited to ${PICKER_MULTI_MAX_FILES} files per pick`);
      }
      const files = [];
      for (const entry of entries) {
        if (typeof entry?.path === 'string') {
          files.push(await readPickedHostFile(entry));
        } else {
          if (!resolveFile({ id: entry.id }, app.id)) {
            return respondError(webview, 'nova:sysdialog:open', requestId, 'PERMISSION_DENIED', 'Selected file is outside this app\'s accessible files');
          }
          if (!(sandbox.pickedFileIds instanceof Set)) sandbox.pickedFileIds = new Set();
          sandbox.pickedFileIds.add(entry.id);
          const readContent = normalizeFsReadContent(entry.content, entry.mimeType);
          files.push({
            id: entry.id,
            name: entry.name,
            content: readContent.content || '',
            ...(readContent.encoding ? { encoding: readContent.encoding } : {}),
            mimeType: entry.mimeType || 'text/plain',
            size: entry.size || 0,
            path: FS.getPath(entry.id),
          });
        }
      }
      respond(webview, 'nova:sysdialog:open', requestId, {
        success: true,
        file: files[0],
        files,
      });
    } catch (e) {
      respondError(webview, 'nova:sysdialog:open', requestId, 'DIALOG_ERROR', e?.message || 'Dialog failed');
    }
  }

  function normalizeFsSavePayload(payload, filename) {
    // Serialize non-string payloads instead of silently dropping them:
    // an app saving { a: 1 } must get '{"a":1}' on disk, not an empty
    // file. null/undefined keeps the historical '' (callers treat a
    // missing content as an empty save); non-JSON values (cycles, BigInt)
    // throw and surface as the caller's own error path.
    let rawContent = payload?.content;
    let content = typeof rawContent === 'string'
      ? rawContent
      : (rawContent == null ? '' : JSON.stringify(rawContent));
    let mimeType = typeof payload?.mimeType === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(payload.mimeType)
      ? payload.mimeType
      : '';
    const dataUrl = content.match(/^data:([^,]*),(.*)$/is);
    let base64Data = false;

    if (dataUrl) {
      const [mediaType = '', ...parameters] = dataUrl[1].split(';');
      const isBase64 = parameters.some(parameter => parameter.toLowerCase() === 'base64');
      mimeType = /^[\w.+-]+\/[\w.+-]+$/.test(mediaType) ? mediaType : mimeType;
      base64Data = isBase64;
      if (!isBase64) {
        if (mimeType.startsWith('image/') && mimeType !== 'image/svg+xml') {
          throw new Error('Image data must be provided as Base64 or a Base64 data URL.');
        }
        try {
          content = decodeURIComponent(dataUrl[2]);
        } catch {
          throw new Error('The selected data URL is malformed.');
        }
      } else {
        content = dataUrl[2].replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
      }
    }

    const extension = String(filename || '').match(/\.([^.]+)$/)?.[1]?.toLowerCase();
    const imageMimeTypes = {
      gif: 'image/gif',
      jpeg: 'image/jpeg',
      jpg: 'image/jpeg',
      png: 'image/png',
      svg: 'image/svg+xml',
      webp: 'image/webp',
    };
    if ((!mimeType || mimeType === 'text/plain' || mimeType === 'application/octet-stream') && imageMimeTypes[extension]) {
      mimeType = imageMimeTypes[extension];
    }
    mimeType ||= 'text/plain';

    if (mimeType.startsWith('image/') && (mimeType !== 'image/svg+xml' || base64Data)) {
      const base64 = content.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
      const paddedBase64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
      if (!paddedBase64 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(paddedBase64)) {
        throw new Error('Image content must be valid Base64 data.');
      }
      content = paddedBase64;
    }

    const binary = base64Data || (mimeType.startsWith('image/') && mimeType !== 'image/svg+xml');
    return { content, mimeType, binary };
  }

  async function writePickedHostFile(picked, payload, app, broadAccess) {
    const path = require('path');
    const fs = require('fs');
    const filePath = typeof picked?.path === 'string' ? picked.path : '';
    const name = typeof picked?.name === 'string' ? picked.name : '';
    const resolvedPath = path.resolve(filePath);
    if (!filePath || !path.isAbsolute(filePath) || !name ||
        name !== path.basename(resolvedPath)) {
      throw new Error('The system picker returned an invalid save location');
    }

    const { content, mimeType, binary } = normalizeFsSavePayload(payload, name);
    const output = binary ? Buffer.from(content, 'base64') : content;
    const byteLength = Buffer.isBuffer(output) ? output.length : Buffer.byteLength(output, 'utf8');
    if (byteLength > 10_000_000) throw new Error('Saved files are limited to 10 MB');

    let existing = false;
    try {
      const stats = await fs.promises.lstat(resolvedPath);
      if (stats.isSymbolicLink() || !stats.isFile()) {
        throw new Error('The selected save target must be a regular file');
      }
      existing = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (existing && !broadAccess) {
      if (typeof window?.confirm !== 'function') {
        throw new Error('User confirmation is required to overwrite this file');
      }
      if (!window.confirm(`Allow ${app.name || app.id} to overwrite "${name}"?`)) return null;
    }

    const noFollow = fs.constants.O_NOFOLLOW || 0;
    const flags = noFollow
      ? (existing
        ? fs.constants.O_WRONLY | noFollow
        : fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | noFollow)
      : existing ? 'r+' : 'wx';
    const fileHandle = await fs.promises.open(resolvedPath, flags, 0o600);
    try {
      const stats = await fileHandle.stat();
      if (!stats.isFile()) throw new Error('The selected save target must be a regular file');
      await fileHandle.truncate(0);
      await fileHandle.writeFile(output);
      await fileHandle.sync();
    } finally {
      await fileHandle.close();
    }
    return { name, path: resolvedPath, size: byteLength, mimeType };
  }

  async function handleSysDialogSave({ payload, requestId, app, webview }) {
    const broadAccess = hasFsAccess(app);
    if (typeof window.SystemDialogs === 'undefined') {
      return respondError(webview, 'nova:sysdialog:save', requestId, 'UNAVAILABLE', 'SystemDialogs not loaded');
    }
    // accept: same contract as nova:sysdialog:open (normalizePickerAcceptList).
    // Forwarded so a sandboxed export flow can pre-select its file type in
    // the dialog's new type dropdown (extension rules only drive the UI).
    const accept = normalizePickerAcceptList(payload?.accept);
    if (accept === null) {
      return respondError(webview, 'nova:sysdialog:save', requestId, 'INVALID_ARGS',
        'accept must be a string or an array of at most 20 MIME types and/or file extensions (e.g. ".json")');
    }
    try {
      const picked = await window.SystemDialogs.save({
        title: typeof payload?.title === 'string' ? payload.title.slice(0, 100) : undefined,
        suggestedName: typeof payload?.suggestedName === 'string'
          ? payload.suggestedName.slice(0, 255)
          : '',
        startPath: typeof payload?.startPath === 'string' && payload.startPath.length <= 4096
          ? payload.startPath
          : undefined,
        accept: accept || undefined,
      });
      if (!picked) return respond(webview, 'nova:sysdialog:save', requestId, { cancelled: true });
      if (typeof picked.path !== 'string') {
        if (!resolveFile({ id: picked.folderId }, app.id, true, true)) {
          return respondError(webview, 'nova:sysdialog:save', requestId, 'PERMISSION_DENIED', 'Selected folder is outside the accessible files');
        }
        const { content, mimeType } = normalizeFsSavePayload(payload, picked.name);
        const existing = FS.listDir(picked.folderId).find(node =>
          node.type === 'file' && node.name === picked.name
        );
        if (existing && !resolveFile({ id: existing.id }, app.id, true, true)) {
          return respondError(webview, 'nova:sysdialog:save', requestId, 'PERMISSION_DENIED', 'Selected file is outside the accessible files');
        }
        if (existing && !isOwnedByApp(existing, app.id) && !broadAccess) {
          if (typeof window?.confirm !== 'function') {
            return respondError(webview, 'nova:sysdialog:save', requestId, 'UNAVAILABLE', 'User confirmation is required to overwrite a shared file');
          }
          if (!window.confirm(`Allow ${app.name || app.id} to overwrite "${existing.name}"?`)) {
            return respond(webview, 'nova:sysdialog:save', requestId, { cancelled: true });
          }
        }
        const newNode = existing
          ? await FS.writeFile(existing.id, content, mimeType)
          : await FS.createFile(picked.folderId, picked.name, content, mimeType);
        if (!newNode) throw new Error('Unable to write the selected file');
        return respond(webview, 'nova:sysdialog:save', requestId, {
          success: true,
          file: { id: newNode.id, name: newNode.name, path: FS.getPath(newNode.id) },
        });
      }
      const file = await writePickedHostFile(picked, payload, app, broadAccess);
      if (!file) return respond(webview, 'nova:sysdialog:save', requestId, { cancelled: true });
      respond(webview, 'nova:sysdialog:save', requestId, {
        success: true,
        file,
      });
    } catch (e) {
      respondError(webview, 'nova:sysdialog:save', requestId, 'WRITE_ERROR', e?.message || 'Failed to write file');
    }
  }

  async function handleScopedFileOpen({ payload, requestId, app, webview, sandbox }) {
    if (typeof window.SystemDialogs?.open !== 'function') {
      return respondError(webview, 'nova:files:open', requestId, 'UNAVAILABLE', 'File picker is not available');
    }
    // Accept entries may be MIME types ('text/plain') and/or file extensions
    // ('.json') — same contract as nova:sysdialog:open; see
    // normalizePickerAcceptList. (Previously MIME-only, which rejected the
    // mixed lists real importers send and killed the feature with
    // INVALID_ARGS before the picker even opened.)
    const accept = normalizePickerAcceptList(payload?.accept);
    if (accept === null) {
      return respondError(webview, 'nova:files:open', requestId, 'INVALID_ARGS',
        'accept must be an array of at most 20 MIME types and/or file extensions (e.g. ".json")');
    }
    try {
      const node = await window.SystemDialogs.open({
        title: typeof payload?.title === 'string' ? payload.title.slice(0, 100) : 'Choose a file',
        startPath: typeof payload?.startPath === 'string' && payload.startPath.length <= 4096
          ? payload.startPath
          : undefined,
        accept: accept || undefined,
        pathOnly: true,
      });
      if (!node) return respond(webview, 'nova:files:open', requestId, { cancelled: true });
      if (typeof node.path === 'string') {
        const file = await readPickedHostFile(node);
        return respond(webview, 'nova:files:open', requestId, { cancelled: false, file });
      }
      if (!resolveFile({ id: node.id }, app.id)) {
        return respondError(webview, 'nova:files:open', requestId, 'PERMISSION_DENIED', 'Selected file is outside this app\'s accessible files');
      }
      const content = node.content;
      if (typeof content !== 'string') {
        return respondError(webview, 'nova:files:open', requestId, 'UNSUPPORTED_TYPE', 'Selected file is not available as text');
      }
      const size = new TextEncoder().encode(content).byteLength;
      if (size > 10_000_000) {
        return respondError(webview, 'nova:files:open', requestId, 'FILE_TOO_LARGE', 'Selected files are limited to 10 MB');
      }
      if (!(sandbox.pickedFileIds instanceof Set)) sandbox.pickedFileIds = new Set();
      sandbox.pickedFileIds.add(node.id);
      return respond(webview, 'nova:files:open', requestId, {
        cancelled: false,
        file: {
          id: node.id,
          name: node.name,
          path: FS.getPath(node.id),
          mimeType: node.mimeType || 'text/plain',
          size,
          content,
        },
      });
    } catch (error) {
      return respondError(webview, 'nova:files:open', requestId, 'PICKER_ERROR', error?.message || 'Could not open the selected file');
    }
  }

  async function handleScopedFileSave({ payload, requestId, app, webview }) {
    if (typeof window.SystemDialogs?.save !== 'function' || typeof FS?.createFile !== 'function') {
      return respondError(webview, 'nova:files:save', requestId, 'UNAVAILABLE', 'File picker is not available');
    }
    if (typeof payload?.content !== 'string') {
      return respondError(webview, 'nova:files:save', requestId, 'INVALID_ARGS', 'content must be a string up to 10 MB');
    }
    let saveData;
    try {
      saveData = normalizeFsSavePayload(payload, payload.filename);
    } catch (error) {
      return respondError(webview, 'nova:files:save', requestId, 'INVALID_ARGS', error?.message || 'Invalid file content');
    }
    const size = new TextEncoder().encode(saveData.content).byteLength;
    if (size > 10_000_000) {
      return respondError(webview, 'nova:files:save', requestId, 'INVALID_ARGS', 'content must be a string up to 10 MB');
    }
    const suggestedName = typeof payload.filename === 'string' ? payload.filename.slice(0, 255) : '';
    try {
      const picked = await window.SystemDialogs.save({
        title: typeof payload.title === 'string' ? payload.title.slice(0, 100) : 'Save file',
        suggestedName,
        startPath: typeof payload.startPath === 'string' && payload.startPath.length <= 4096
          ? payload.startPath
          : undefined,
      });
      if (!picked) return respond(webview, 'nova:files:save', requestId, { cancelled: true });
      if (typeof picked.path === 'string') {
        const file = await writePickedHostFile(picked, payload, app, hasFsAccess(app));
        if (!file) return respond(webview, 'nova:files:save', requestId, { cancelled: true });
        return respond(webview, 'nova:files:save', requestId, { cancelled: false, file });
      }
      if (!canPickerAccess(FS.files.get(picked.folderId), app.id, {
        writable: true, sharedWrite: true, allowContainerNavigation: false,
      })) {
        return respondError(webview, 'nova:files:save', requestId, 'PERMISSION_DENIED', 'Selected folder is outside the accessible files');
      }
      const existing = FS.listDir(picked.folderId).find(node =>
        node.type === 'file' && node.name === picked.name
      );
      if (existing && !canPickerAccess(existing, app.id, { writable: true, sharedWrite: true })) {
        return respondError(webview, 'nova:files:save', requestId, 'PERMISSION_DENIED', 'Selected file is outside the accessible files');
      }
      if (existing) {
        const confirmed = confirmSharedFileChange(app, existing, 'overwrite');
        if (confirmed === null) {
          return respondError(webview, 'nova:files:save', requestId, 'UNAVAILABLE', 'User confirmation is required to overwrite a shared file');
        }
        if (!confirmed) return respond(webview, 'nova:files:save', requestId, { cancelled: true });
      }
      const finalSaveData = normalizeFsSavePayload(payload, picked.name);
      const finalSize = new TextEncoder().encode(finalSaveData.content).byteLength;
      if (finalSize > 10_000_000) {
        return respondError(webview, 'nova:files:save', requestId, 'INVALID_ARGS', 'content must be a string up to 10 MB');
      }
      const saved = existing
        ? await FS.writeFile(existing.id, finalSaveData.content, finalSaveData.mimeType)
        : await FS.createFile(picked.folderId, picked.name, finalSaveData.content, finalSaveData.mimeType);
      if (!saved) throw new Error('Could not save the selected file');
      return respond(webview, 'nova:files:save', requestId, {
        cancelled: false,
        file: { name: saved.name, path: FS.getPath(saved.id), mimeType: saved.mimeType || finalSaveData.mimeType, size: finalSize },
      });
    } catch (error) {
      return respondError(webview, 'nova:files:save', requestId, 'PICKER_ERROR', error?.message || 'Could not save the selected file');
    }
  }

function _resetStorageState() {
  storageDbPromise = null;
  StorageLedger.resetAll();
}

const SandboxStorageKit = {
  DATA_ENVELOPE_FORMAT, DIALOG_FOCUS_DELAY_MS, FS_WATCH_MAX_PER_APP, PICKER_ACCEPT_ENTRY_MAX_LEN, PICKER_ACCEPT_EXT_RE, PICKER_ACCEPT_MAX_ENTRIES, PICKER_ACCEPT_MIME_RE, PICKER_MULTI_MAX_FILES, STORAGE_DB_NAME, STORAGE_DB_VERSION, STORAGE_KEY_REGEX, STORAGE_STORE, STORAGE_VALUE_MAX_BYTES, StorageLedger, canMutateFile, canPickerAccess, canReadFileContents, canReadMetadata, clearAllStorage, coerceFsWriteContent, confirmSharedFileChange, dataChecksum, ensureOwnAppDataAncestors, expandLogicalFsPath, fileToJSON, filesystemRelativePath, fsWatchConfig, fsWatchPushAllowed, fsWatchPushLog, fsWatchers, getOpenFileForSandbox, handleDataBackup, handleDataExport, handleDataImport, handleDataRestore, handleDialogOpen, handleDialogSave, handleFsDelete, handleFsList, handleFsMkdir, handleFsMove, handleFsRead, handleFsRename, handleFsStat, handleFsUnwatch, handleFsWatch, handleFsWrite, handleMediaQuery, handleScopedFileOpen, handleScopedFileSave, handleStorageClear, handleStorageDelete, handleStorageGet, handleStorageKeys, handleStorageSet, handleStorageUsage, handleSysDialogOpen, handleSysDialogSave, hasFsAccess, hasPickedFileAccess, isAppDataContainer, isOwnedByApp, isValidPickerAcceptEntry, ledgerWriteBytes, legacyOwnerIdForStorage, looksLikeUtf8Text, makeDataEnvelope, mediaReadPermission, migrateStorageOwner, normalizeFsReadContent, normalizeFsSavePayload, normalizePickerAcceptList, openStorageDB, ownerAppIdForNode, ownerAppIdForPath, pickerAcceptMatcher, pollFsWatcher, readOwnNamespace, readPickedHostFile, resolveFile, rewriteDataPath, sha256Hex, showFileDialog, snapshotFsTarget, stopFsWatcher, stopFsWatchersForApp, storageAppRange, storageAppUsageBytes, storageClear, storageDelete, storageExistingByteSize, storageGet, storageKeys, storageLedgerSnapshot, storageOwnerId, storageOwnerKey, storageOwnerUid, storageOwnerUsageBytes, storageSet, storageUserQuotaBytes, validateDataEnvelope, validateStorageKey, watchablePathFor, writeOwnNamespaceEntry, writePickedHostFile,
  _resetState: _resetStorageState,
};
SandboxStorageKit.revokeUnauthorizedFsWatchersForApp = revokeUnauthorizedFsWatchersForApp;
g.SandboxStorageKit = SandboxStorageKit;

export { SandboxStorageKit };

