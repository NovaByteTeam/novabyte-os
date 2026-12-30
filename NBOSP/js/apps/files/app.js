// Files app for NovaByte OS. A browser-style file manager: icon/list views,
// navigation history, context menus, drag-and-drop and keyboard shortcuts.
// Registered as the "files" app.

(() => {
  const FILES_DATA_DIR = 'files';
  const MAX_NAV_HISTORY = 100;
  const SEARCH_DEBOUNCE_MS = 150;
  const PATH_ERROR_FLASH_MS = 800;

  // Tag colour token used for the small status dot on file icons. Anything
  // outside this map falls back to the warning colour.
  const TAG_COLOR_TOKEN = {
    red: 'text-danger',
    green: 'text-success',
    blue: 'accent',
    yellow: 'text-warning',
  };

  // Characters we refuse in file names. Slashes are path separators; the
  // rest confuse shells or file systems on at least one major platform.
  const ILLEGAL_NAME_RE = /[\\/:*?"<>|]/;

  // Extension → MIME fallback for dropped files whose type the browser could
  // not detect. Exposed as `_extMap` on the app descriptor for back-compat
  // with external callers that read it directly. Kept mutable so callers
  // that historically patched it still work.
  const EXT_TO_MIME = {
    // Images
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', apng: 'image/apng',
    gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
    avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff',
    ico: 'image/vnd.microsoft.icon', heic: 'image/heic', heif: 'image/heif',
    jxl: 'image/jxl', psd: 'image/vnd.adobe.photoshop',

    // Audio and video
    mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', wav: 'audio/wav',
    flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac',
    opus: 'audio/ogg; codecs=opus', aiff: 'audio/aiff', aif: 'audio/aiff',
    weba: 'audio/webm', mid: 'audio/midi', midi: 'audio/midi', amr: 'audio/amr',
    caf: 'audio/x-caf', wma: 'audio/x-ms-wma',
    mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime',
    webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
    mpg: 'video/mpeg', mpeg: 'video/mpeg', ogv: 'video/ogg',
    '3gp': 'video/3gpp', '3g2': 'video/3gpp2', flv: 'video/x-flv',
    wmv: 'video/x-ms-wmv', ts: 'video/mp2t', mts: 'video/mp2t',
    m2ts: 'video/mp2t', vtt: 'text/vtt', srt: 'application/x-subrip',

    // Documents and ebooks
    pdf: 'application/pdf', txt: 'text/plain', text: 'text/plain',
    log: 'text/plain', md: 'text/markdown', markdown: 'text/markdown',
    rtf: 'application/rtf', csv: 'text/csv', tsv: 'text/tab-separated-values',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    docm: 'application/vnd.ms-word.document.macroEnabled.12',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
    xlsb: 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    pptm: 'application/vnd.ms-powerpoint.presentation.macroEnabled.12',
    odt: 'application/vnd.oasis.opendocument.text',
    ods: 'application/vnd.oasis.opendocument.spreadsheet',
    odp: 'application/vnd.oasis.opendocument.presentation',
    epub: 'application/epub+zip', mobi: 'application/x-mobipocket-ebook',

    // Web, source, and structured data
    html: 'text/html', htm: 'text/html', xhtml: 'application/xhtml+xml',
    css: 'text/css', js: 'text/javascript', mjs: 'text/javascript',
    cjs: 'text/javascript', ts: 'text/typescript', tsx: 'text/typescript',
    jsx: 'text/jsx', json: 'application/json', jsonld: 'application/ld+json',
    ndjson: 'application/x-ndjson', xml: 'application/xml',
    yaml: 'application/yaml', yml: 'application/yaml', toml: 'application/toml',
    sql: 'application/sql', py: 'text/x-python', ipynb: 'application/x-ipynb+json',
    c: 'text/x-c', h: 'text/x-c', cc: 'text/x-c++', cpp: 'text/x-c++',
    cxx: 'text/x-c++', hpp: 'text/x-c++', cs: 'text/x-csharp',
    java: 'text/x-java-source', kt: 'text/x-kotlin', kts: 'text/x-kotlin',
    go: 'text/x-go', rs: 'text/x-rust', rb: 'text/x-ruby',
    php: 'application/x-httpd-php', swift: 'text/x-swift', scala: 'text/x-scala',
    vue: 'text/x-vue', graphql: 'text/graphql', gql: 'text/graphql',
    wasm: 'application/wasm', map: 'application/json',
    scss: 'text/x-scss', sass: 'text/x-sass', less: 'text/less',
    diff: 'text/x-diff', patch: 'text/x-diff', tex: 'application/x-tex',
    eml: 'message/rfc822', ics: 'text/calendar', vcf: 'text/vcard',
    sh: 'text/x-shellscript', bash: 'text/x-shellscript',
    zsh: 'text/x-shellscript', fish: 'text/x-shellscript',
    ksh: 'text/x-shellscript', csh: 'text/x-shellscript',
    ini: 'text/plain', cfg: 'text/plain', conf: 'text/plain',
    env: 'text/plain', properties: 'text/plain',

    // Executables and installable packages
    appimage: 'application/vnd.appimage', elf: 'application/x-elf',
    run: 'application/x-executable', out: 'application/x-executable',
    bin: 'application/octet-stream',
    so: 'application/x-sharedlib', exe: 'application/vnd.microsoft.portable-executable',
    dll: 'application/vnd.microsoft.portable-executable', msi: 'application/x-msi',
    bat: 'application/x-msdos-program', cmd: 'application/x-msdos-program',
    desktop: 'application/x-desktop',
    deb: 'application/vnd.debian.binary-package', rpm: 'application/x-rpm',
    flatpak: 'application/vnd.flatpak', jar: 'application/java-archive',
    apk: 'application/vnd.android.package-archive',

    // Archives and disk images
    zip: 'application/zip', '7z': 'application/x-7z-compressed',
    rar: 'application/vnd.rar', tar: 'application/x-tar',
    gz: 'application/gzip', tgz: 'application/gzip',
    bz2: 'application/x-bzip2', tbz2: 'application/x-bzip2',
    xz: 'application/x-xz', txz: 'application/x-xz',
    zst: 'application/zstd', lz: 'application/x-lzip',
    lzma: 'application/x-lzma', cab: 'application/vnd.ms-cab-compressed',
    iso: 'application/x-iso9660-image', dmg: 'application/x-apple-diskimage',
    // Fonts
    ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2',
  };

  const DEFAULT_SYSTEM_FOLDERS = ['Downloads', 'Documents', 'Pictures', 'Music', 'Videos', 'System'];
  const LIST_HEADER_LABELS = ['Name', 'Size', 'Type', 'Modified'];
  const LIST_HEADER_SORT_KEYS = ['name', 'size', 'mime', 'modified'];
  // i18n keys for the list-view column headers (labels + sort aria-labels).
  const LIST_HEADER_I18N = [
    'apps.files.list.name',
    'apps.files.list.size',
    'apps.files.list.type',
    'apps.files.list.modified',
  ];
  const LIST_HEADER_SORT_I18N = [
    'apps.files.list.sortByName',
    'apps.files.list.sortBySize',
    'apps.files.list.sortByType',
    'apps.files.list.sortByModified',
  ];

  function isViewOnly() {
    return Boolean(OS?.settings?.get?.('filesViewOnly'));
  }
  function isCopyDisabled() {
    return Boolean(OS?.settings?.get?.('disableClipboardCopy'));
  }
  function isPasteDisabled() {
    return Boolean(OS?.settings?.get?.('disableClipboardPaste'));
  }

  // A name is valid if it is a non-empty trimmed string, not "." or "..",
  // and contains none of the illegal characters.
  function isValidFileName(name) {
    if (typeof name !== 'string') return false;
    const trimmed = name.trim();
    if (!trimmed || trimmed !== name) return false;
    if (trimmed === '.' || trimmed === '..') return false;
    return !ILLEGAL_NAME_RE.test(trimmed);
  }

  function isPathWithin(pathApi, root, target) {
    if (typeof root !== 'string' || typeof target !== 'string') return false;
    const relative = pathApi.relative(pathApi.resolve(root), pathApi.resolve(target));
    return relative === '' ||
      (relative !== '..' && !relative.startsWith('..' + pathApi.sep) && !pathApi.isAbsolute(relative));
  }

  // Thin wrapper kept for call-site readability; the actual logic lives on
  // FS (js/core/services/fs.js) so it can be shared with non-Files-app
  // callers like the desktop's empty-area "New File"/"New Folder" menu.
  function uniqueNameFor(destParentId, name, excludeId) {
    return FS.uniqueName(destParentId, name, excludeId);
  }

  // Host-disk counterpart to FS.uniqueName, for exportToHost's bulk path.
  // Same " (1)", " (2)"... convention, but driven by a plain Set of names
  // already seen (populated from fs.readdir, then grown in-place as the
  // batch claims names) instead of a Files listing.
  function uniqueHostName(existingNames, name) {
    if (!existingNames.has(name)) return name;

    const dot = name.lastIndexOf('.');
    const hasExt = dot > 0;
    const base = hasExt ? name.slice(0, dot) : name;
    const ext = hasExt ? name.slice(dot) : '';

    let i = 1;
    let candidate;
    do {
      candidate = `${base} (${i})${ext}`;
      i++;
    } while (existingNames.has(candidate));
    return candidate;
  }

  function mimeToTypeLabel(mimeType) {
    if (!mimeType) return 'FILE';
    const sub = mimeType.split('/')[1];
    return sub ? sub.toUpperCase() : 'FILE';
  }

  function linuxFileTypeLabel(entry) {
    if (entry.isDirectory) return _t('apps.files.list.folder');
    if (isNovaPackage(entry.name)) return _t('apps.files.linux.typePackage');

    const extension = entry.name.split('.').pop()?.toLowerCase();
    const knownLabels = {
      appimage: 'AppImage application',
      elf: 'ELF executable',
      run: 'Linux executable',
      out: 'Linux executable',
      desktop: 'Desktop launcher',
      apk: 'Android package',
      deb: 'Debian package',
      rpm: 'RPM package',
      flatpak: 'Flatpak package',
      pdf: 'PDF document',
      txt: 'Text document',
      md: 'Markdown document',
      doc: 'Word document',
      docx: 'Word document',
      docm: 'Word document',
      xls: 'Excel spreadsheet',
      xlsx: 'Excel spreadsheet',
      xlsm: 'Excel spreadsheet',
      xlsb: 'Excel spreadsheet',
      ppt: 'PowerPoint presentation',
      pptx: 'PowerPoint presentation',
      pptm: 'PowerPoint presentation',
      odt: 'OpenDocument text',
      ods: 'OpenDocument spreadsheet',
      odp: 'OpenDocument presentation',
      html: 'HTML document',
      htm: 'HTML document',
      xhtml: 'XHTML document',
      json: 'JSON file',
      xml: 'XML file',
      csv: 'CSV file',
      sh: 'Shell script',
      bash: 'Shell script',
      zsh: 'Shell script',
      fish: 'Shell script',
      ksh: 'Shell script',
      csh: 'Shell script',
      zip: 'ZIP archive',
      '7z': '7-Zip archive',
      rar: 'RAR archive',
      tar: 'TAR archive',
      gz: 'Gzip archive',
      tgz: 'Gzip archive',
      bz2: 'Bzip2 archive',
      xz: 'XZ archive',
      iso: 'ISO disk image',
      bin: 'Binary file',
    };
    const hasSpecificExecutableLabel = entry.executable &&
      ['appimage', 'elf', 'run', 'out', 'desktop', 'sh', 'bash', 'zsh', 'fish', 'ksh', 'csh'].includes(extension);
    if (knownLabels[extension] && (!entry.executable || hasSpecificExecutableLabel)) {
      return knownLabels[extension];
    }
    if (entry.executable) return _t('apps.files.linux.typeExecutable');
    if (!extension || !Object.hasOwn(EXT_TO_MIME, extension)) {
      return _t('apps.files.linux.typeData');
    }
    if (knownLabels[extension]) return knownLabels[extension];

    const mimeType = EXT_TO_MIME[extension];
    const type = mimeType.split('/')[0];
    if (type === 'image' || type === 'audio' || type === 'video' || type === 'font') {
      return `${extension.toUpperCase()} ${type}`;
    }
    if (mimeType.startsWith('text/')) return `${extension.toUpperCase()} text file`;
    return `${extension.toUpperCase()} file`;
  }

  // Show "—" for missing or non-numeric timestamps instead of today's date,
  // which is what `new Date(undefined).toLocaleDateString()` would produce.
  function formatModifiedDate(ts) {
    if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return '—';
    return new Date(ts).toLocaleDateString();
  }

  function detectMimeFromName(name) {
    const dot = typeof name === 'string' ? name.lastIndexOf('.') : -1;
    if (dot <= 0 || dot === name.length - 1) return 'application/octet-stream';
    const ext = name.slice(dot + 1).toLowerCase();
    return EXT_TO_MIME[ext] || 'application/octet-stream';
  }

  function openFile(f) {
    if (!f) return;
    if (/\.nvreg$/i.test(f.name || '')) {
      const appId = 'com.nbosp.novareg';
      if (!OS.apps?.[appId] || typeof WM === 'undefined' || typeof WM.createWindow !== 'function') {
        notifyError('NovaReg is unavailable', new Error('Enable Developer Mode and try again.'));
        return;
      }
      const opened = WM.createWindow(appId, {
        importFile: { name: f.name, content: f.content },
      });
      if (!opened) {
        notifyError('NovaReg could not be opened', new Error('Enable Developer Mode and try again.'));
      }
      return;
    }
    const detectedMimeType = detectMimeFromName(f.name);
    const detectedMediaType = detectedMimeType.startsWith('image/') || detectedMimeType.startsWith('audio/');
    const htmlMimeType = f.mimeType === 'application/xhtml+xml' || /\.xhtml$/i.test(f.name || '')
      ? 'application/xhtml+xml'
      : 'text/html';
    const shouldInferMimeType = !f.mimeType || f.mimeType === 'application/octet-stream' ||
      (detectedMediaType && !f.mimeType.startsWith(detectedMimeType.split('/')[0] + '/'));
    const mimeType = isHtmlFile(f) ? htmlMimeType
      : shouldInferMimeType ? detectedMimeType : f.mimeType;
    openFileWithDefaultApp(mimeType === f.mimeType ? f : { ...f, mimeType });
  }

  function isNovaPackage(name) {
    return typeof name === 'string' && name.toLowerCase().endsWith('.novaapp');
  }

  // HTML detection is case-insensitive and includes XHTML documents.
  function isHtmlFile(node) {
    if (node?.type === 'folder') return false;
    const lower = (node?.name || '').toLowerCase();
    return /\.(?:html?|xhtml)$/.test(lower) || node?.mimeType === 'text/html' || node?.mimeType === 'application/xhtml+xml';
  }

  function notifyBlocked(body) {
    Notify.show({ title: _t('apps.files.notifications.blocked'), body, type: 'warning', appName: 'Files' });
  }

  // Node/NW.js filesystem errors read like
  //   "EACCES: permission denied, unlink '/home/user/some/path'"
  // Those must not reach a notification: they leak host paths and syscall
  // names. Map the errno to plain language; the raw error goes to the console.
  // Messages the app wrote itself (no errno) pass through unchanged.
  const FS_ERRNO_KEY = {
    EACCES: 'permissionDenied', EPERM: 'permissionDenied', EROFS: 'readOnly',
    ENOENT: 'notFound', EEXIST: 'alreadyExists', ENOTEMPTY: 'notEmpty',
    EBUSY: 'busy', ETXTBSY: 'busy', ENOSPC: 'noSpace', EDQUOT: 'noSpace',
    EISDIR: 'isFolder', ENOTDIR: 'notFolder', ENAMETOOLONG: 'nameTooLong',
    EMFILE: 'tooManyOpen', ENFILE: 'tooManyOpen', EXDEV: 'crossDevice',
    EIO: 'io', EINVAL: 'invalid',
  };
  const FS_ERROR_FALLBACK = {
    permissionDenied: "You don't have permission to do that here.",
    readOnly: 'This location is read-only.',
    notFound: 'That file or folder no longer exists.',
    alreadyExists: 'An item with that name already exists.',
    notEmpty: "That folder isn't empty.",
    busy: 'That item is in use by another program.',
    noSpace: "There isn't enough free space.",
    isFolder: 'That is a folder, not a file.',
    notFolder: 'That is a file, not a folder.',
    nameTooLong: 'That name is too long.',
    tooManyOpen: 'Too many files are open. Close some and try again.',
    crossDevice: "That can't be moved between these locations.",
    io: 'The drive reported a read/write problem.',
    invalid: "That operation isn't valid for this item.",
    generic: 'Something went wrong with that file operation.',
  };

  function fsErrorMessage(err) {
    const raw = String(err?.message ?? err ?? '');
    const known = Object.keys(FS_ERRNO_KEY).join('|');
    const code = (typeof err?.code === 'string' && /^E[A-Z0-9]{2,}$/.test(err.code))
      ? err.code
      : (raw.match(/^(E[A-Z0-9]{2,}):\s/) || raw.match(new RegExp('\\b(' + known + ')\\b')) || [])[1];
    if (!code) return raw || FS_ERROR_FALLBACK.generic;
    try { console.warn('[Files] filesystem error', code, raw); } catch { /* ignore */ }
    const key = FS_ERRNO_KEY[code] || 'generic';
    const text = _t('apps.files.errors.' + key);
    return text && text !== 'apps.files.errors.' + key ? text : FS_ERROR_FALLBACK[key];
  }

  function notifyError(title, err) {
    Notify.show({ title, body: fsErrorMessage(err), type: 'error', appName: 'Files' });
  }

  class FilesApp {
    // ── Shell Bags (HKNU/shell/bags/files) ──────────────────────────
    // View mode + sort remembered across sessions, the way Explorer
    // remembers a folder's view. New persistence — no legacy channel: when
    // the registry engine is down readViewBag() returns null and the
    // defaults apply, so this degrades silently.
    static FILES_BAG_PATH = 'HKNU/shell/bags/files';

    static readViewBag() {
      try {
        const r = window.NovaRegistry;
        if (!r || typeof r.get !== 'function') return null;
        const bag = r.get(FilesApp.FILES_BAG_PATH);
        if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return null;
        return bag;
      } catch { return null; }
    }

    static writeViewBag(bag) {
      try {
        const r = window.NovaRegistry;
        if (!r || typeof r.set !== 'function') return false;
        return r.set(FilesApp.FILES_BAG_PATH, bag, { type: 'REG_JSON', source: 'shell-bags' }) !== false;
      } catch { return false; }
    }

    persistViewState() {
      const bag = FilesApp.readViewBag() || {};
      const next = { ...bag, viewMode: this.viewMode, sortBy: this.sortBy, sortAsc: this.sortAsc };
      if (this.quickAccessEdited || Array.isArray(bag.pinnedFolderIds)) {
        next.pinnedFolderIds = [...this.pinnedFolderIds];
      }
      if (this.hostQuickAccessEdited || Array.isArray(bag.pinnedHostPaths)) {
        next.pinnedHostPaths = [...this.pinnedHostPaths];
      }
      return FilesApp.writeViewBag(next);
    }

    constructor(content, state, options = {}) {
      this.content = content;
      this.state = state;
      this.options = options;

      // The OS calls every function in state.cleanups when the window
      // closes. We push a single dispose() so all teardown paths go through
      // one place.
      if (!Array.isArray(state.cleanups)) state.cleanups = [];
      state.cleanups.push(() => this.dispose());

      // One AbortController governs every listener we attach. dispose() is
      // just `ac.abort()` — no per-listener bookkeeping.
      this.ac = new AbortController();
      this.signal = this.ac.signal;

      // Pending setTimeout handles. Cleared on dispose so we never fire a
      // callback into a detached DOM tree.
      this.timers = new Set();
      this.searchTimer = null;

      // UI state — view mode + sort are Shell Bags (HKNU/shell/bags/files):
      // Explorer-"Bags" persistence so the Files app reopens the way the
      // user left it. Validated against the allowed values; when the
      // registry engine is down the defaults below simply apply.
      this.viewMode = 'icon';
      this.sortBy = 'name';
      this.sortAsc = true;
      const filesBag = FilesApp.readViewBag();
      this.pinnedFolderIds = Array.isArray(filesBag?.pinnedFolderIds)
        ? [...new Set(filesBag.pinnedFolderIds.filter(id => typeof id === 'string'))]
        : [];
      this.pinnedHostPaths = Array.isArray(filesBag?.pinnedHostPaths)
        ? [...new Set(filesBag.pinnedHostPaths.filter(target => typeof target === 'string'))]
        : [];
      this.quickAccessEdited = false;
      this.hostQuickAccessEdited = false;
      if (filesBag) {
        if (filesBag.viewMode === 'icon' || filesBag.viewMode === 'list') this.viewMode = filesBag.viewMode;
        if (['name', 'size', 'mime', 'modified'].includes(filesBag.sortBy)) this.sortBy = filesBag.sortBy;
        if (typeof filesBag.sortAsc === 'boolean') this.sortAsc = filesBag.sortAsc;
      }
      this.selectedIds = new Set();
      this.clipboardOp = null;
      this.isRenaming = false;
      this.currentFilesCache = [];
      this._disposed = false;

      // Navigation history, capped to avoid unbounded growth in long
      // browsing sessions.
      const startFolder = options.folderId || FS.rootId;
      this.nav = { cwd: startFolder, history: [startFolder], historyIdx: 0 };
      // Exposed for the onDrop handler so it knows which folder to drop into.
      state._nav = this.nav;
      // Exposed for tests and host tooling — the descriptor's init() creates
      // the instance internally, so this is the only handle to it.
      state.filesApp = this;
    }

    // setTimeout that auto-cancels on dispose.
    later(fn, ms) {
      const id = setTimeout(() => {
        this.timers.delete(id);
        fn();
      }, ms);
      this.timers.add(id);
      return id;
    }

    cancelTimer(id) {
      clearTimeout(id);
      this.timers.delete(id);
    }

    dispose() {
      if (this._disposed) return;
      this._disposed = true;
      this.ac.abort();
      for (const id of this.timers) clearTimeout(id);
      this.timers.clear();
      this.searchTimer = null;
      if (this.state) this.state._nav = null;
    }

    mount() {
      // NovaByte runtime guard — refuse to launch without AppDirs.
      if (!window.AppDirs?.getAppDataPath?.('com.nbosp.files', FILES_DATA_DIR)) {
        this.renderMissingRuntimeNotice();
        return;
      }
      this.buildUI();
      this.wireToolbar();
      this.wireFileArea();
      this.wireGlobalShortcuts();
      this.wireFsChangeListeners();
      this.wireLocaleListener();
      // Default folders are best-effort: failures are logged but do not
      // block the initial paint.
      this.ensureDefaultSystemFolders()
        .catch(err => console.error('[Files] ensureDefaultSystemFolders failed:', err))
        .finally(() => {
          try { this.renderFiles(); }
          catch (err) { console.error('[Files] initial renderFiles failed:', err); }
        });
    }

    // Hard-fail screen shown when the NovaByte runtime isn't present.
    // Built with DOM APIs rather than innerHTML so there's no string-built
    // markup to leak into the page.
    renderMissingRuntimeNotice() {
      const c = this.content;
      c.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;flex-direction:column;gap:12px;font-family:var(--font-ui,sans-serif);color:var(--text-muted,#888);';
      c.replaceChildren();
      const icon = createEl('div', { style: 'font-size:32px', textContent: '⚠️' });
      const text = createEl('div', { style: 'font-size:14px;text-align:center' });
      text.append(
        createEl('b', { textContent: 'com.nbosp.files' }),
        createEl('br'),
        document.createTextNode(_t('apps.files.runtime.appDataMissing')),
        createEl('br'),
        document.createTextNode(_t('apps.files.runtime.requiresNovaByte'))
      );
      c.append(icon, text);
    }

    buildUI() {
      const root = createEl('div', { className: 'vault-app-root', style: 'display:flex;flex-direction:column;height:100%;overflow:hidden;' });
      this.content.appendChild(root);
      this.root = root;

      // Toolbar: back · up · path bar · search
      const toolbar = createEl('div', { className: 'browser-toolbar' });
      this.toolbar = toolbar;

      this.backBtn = createEl('button', { className: 'browser-nav-btn', title: _t('common.back'), 'aria-label': _t('common.back') });
      this.backBtn.innerHTML = svgIcon('chevron-left', 16);
      this.upBtn = createEl('button', { className: 'browser-nav-btn', title: _t('shell.files.up'), 'aria-label': _t('shell.files.parentFolder') });
      this.upBtn.innerHTML = svgIcon('chevron-up', 16);

      const pathBarWrap = createEl('div', { className: 'browser-url-bar-wrap' });
      this.pathBar = createEl('input', {
        className: 'browser-url-bar',
        id: 'file-browser-path-input',
        name: 'file-browser-path',
        'aria-label': _t('apps.files.toolbar.pathAria'),
        spellcheck: 'false',
        placeholder: '/',
      });
      const pathIcon = createEl('span', { className: 'browser-url-icon' });
      pathIcon.innerHTML = svgIcon('folder', 14);
      pathBarWrap.append(this.pathBar, pathIcon);

      this.searchInput = createEl('input', {
        className: 'browser-url-bar',
        id: 'file-browser-search-input',
        name: 'file-browser-search',
        style: 'max-width:140px;',
        placeholder: _t('apps.files.toolbar.searchPlaceholder'),
        'aria-label': _t('apps.files.toolbar.searchAria'),
      });

      // Empty Trash: only shown while browsing the Trash folder itself.
      this.emptyTrashBtn = createEl('button', {
        className: 'browser-nav-btn',
        title: _t('apps.files.toolbar.emptyTrash'),
        'aria-label': _t('apps.files.toolbar.emptyTrash'),
        style: 'display:none;',
      });
      this.emptyTrashBtn.innerHTML = svgIcon('trash', 16);

      // Account chip: whose tree is mounted. Multi-user machines show the
      // signed-in account's username beside the navigation, so the app makes
      // it visible which account's filesystem (~/users/<username>/) you are
      // browsing; single-user and guest sessions show nothing.
      this.accountChip = createEl('span', {
        className: 'browser-account-chip',
        title: _t('apps.files.toolbar.accountChip'),
        style: 'display:none;align-self:center;margin:0 6px 0 2px;padding:3px 10px;' +
          'border-radius:999px;background:var(--bg-sunken,#e8e8ee);color:var(--text-muted,#666);' +
          'font-size:12px;font-weight:600;white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis;',
      });
      this.updateAccountChip();

      toolbar.append(this.accountChip, this.backBtn, this.upBtn, pathBarWrap, this.searchInput, this.emptyTrashBtn);
      root.appendChild(toolbar);

      // Files area: icon view + list view (only one visible at a time)
      const filesWrap = createEl('div', { style: 'flex:1;overflow:hidden;display:flex;flex-direction:column;min-height:0;' });

      this.filesGrid = createEl('div', {
        className: 'vault-files',
        role: 'grid',
        'aria-label': _t('shell.files.filesAria'),
        style: 'display:grid;',
        tabindex: '0',
      });

      this.listView = createEl('div', { style: 'display:none;flex:1;overflow:auto;flex-direction:column;' });
      const listHeader = createEl('div', {
        style: 'display:grid;grid-template-columns:1fr 80px 120px 110px;background:var(--bg-sunken);border-bottom:1px solid var(--border-subtle);flex-shrink:0;position:sticky;top:0;z-index:1;',
        role: 'row',
      });
      LIST_HEADER_LABELS.forEach((label, i) => {
        const key = LIST_HEADER_SORT_KEYS[i];
        const th = createEl('button', {
          style: 'padding:6px 12px;text-align:start;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-muted);background:none;border:none;cursor:pointer;',
          textContent: _t(LIST_HEADER_I18N[i]),
          'aria-label': _t(LIST_HEADER_SORT_I18N[i]),
        });
        th.addEventListener('click', () => {
          if (this.sortBy === key) this.sortAsc = !this.sortAsc;
          else { this.sortBy = key; this.sortAsc = true; }
          this.persistViewState();
          this.renderFiles();
        }, { signal: this.signal });
        listHeader.appendChild(th);
      });
      this.listBody = createEl('div', { style: 'flex:1;overflow-y:auto;' });
      this.listView.append(listHeader, this.listBody);

      filesWrap.append(this.filesGrid, this.listView);

      // Windows-Explorer body row: quick-access sidebar (same design as the
      // system file dialog) + the file area. The sidebar is host-global
      // chrome — the dialog's class set is reused verbatim so both surfaces
      // stay visually identical.
      this.sidebar = createEl('nav', {
        className: 'system-file-dialog-sidebar',
        'aria-label': _t('apps.sysdialog.quickAccess'),
        style: 'flex:0 0 auto;min-height:0;',
      });
      const bodyRow = createEl('div', { style: 'flex:1;min-height:0;display:flex;align-items:stretch;overflow:hidden;' });
      bodyRow.append(this.sidebar, filesWrap);
      root.appendChild(bodyRow);

      // Status bar — implicit aria-live polite via role="status".
      this.statusBar = createEl('div', { className: 'vault-statusbar', role: 'status' });
      root.appendChild(this.statusBar);

      this.buildQuickAccess();
    }

    // Quick-access sidebar (Windows Explorer / sysdialog design): Home plus
    // the account's special folders in Windows order, with the active
    // location highlighted. Labels are the folders' real VFS names so the
    // sidebar never disagrees with what the grid shows.
    buildQuickAccess() {
      this.sidebar.replaceChildren();
      this.sideTargets = [];
      const header = createEl('div', { className: 'system-file-dialog-side-header', textContent: _t('apps.sysdialog.quickAccess') });
      this.sidebar.appendChild(header);
      const push = (label, folderId, icon, pinned = false) => {
        if (!folderId) return;
        const btn = createEl('button', {
          type: 'button',
          className: 'system-file-dialog-side-item',
          'aria-label': label,
          'aria-current': 'false',
        });
        const iconWrap = createEl('span', { className: 'system-file-dialog-side-icon' });
        iconWrap.innerHTML = svgIcon(icon, 16);
        const nameEl = createEl('span', { className: 'system-file-dialog-side-name', textContent: label });
        btn.append(iconWrap, nameEl);
        btn.addEventListener('click', () => {
          if (this.nav.cwd !== folderId) this.navigateTo(folderId);
        }, { signal: this.signal });
        if (pinned) {
          btn.addEventListener('contextmenu', event => {
            event.preventDefault();
            event.stopPropagation();
            ContextMenu.show(event.clientX, event.clientY, [{
              label: _t('apps.files.contextMenu.unpinFromQuickAccess'),
              action: () => this.setPinnedFolder(folderId, false),
            }]);
          }, { signal: this.signal });
        }
        this.sidebar.appendChild(btn);
        this.sideTargets.push({ el: btn, id: folderId });
      };
      const SPECIAL_ICONS = {
        desktop: 'monitor', documents: 'file-text', downloads: 'download',
        pictures: 'image', music: 'music', videos: 'play',
      };
      push(_t('apps.sysdialog.home'), FS.rootId, 'folder-open');
      const namesById = new Map((FS.listDir(FS.rootId) || []).map(n => [n.id, n.name]));
      for (const key of ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos']) {
        const folderId = FS.specialFolders?.[key];
        if (!folderId) continue;
        push(namesById.get(folderId) || key, folderId, SPECIAL_ICONS[key] || 'folder');
      }
      const pinnedFolderIds = this.pinnedFolderIds.filter(id => {
        const node = FS.files.get(id);
        return node?.type === 'folder' && !this.sideTargets.some(target => target.id === id);
      });
      if (pinnedFolderIds.length) {
        this.sidebar.appendChild(createEl('div', {
          className: 'system-file-dialog-side-header',
          textContent: _t('apps.sysdialog.pinned'),
        }));
        for (const id of pinnedFolderIds) {
          const node = FS.files.get(id);
          push(node.name, id, 'folder', true);
        }
      }
      this.updateSidebarActive();
    }

    setPinnedFolder(folderId, pinned) {
      if (pinned && FS.files.get(folderId)?.type !== 'folder') {
        Notify.show({
          title: _t('apps.files.notifications.quickAccessFailed'),
          body: _t('apps.files.notifications.quickAccessNotFolder'),
          type: 'error',
          appName: 'Files',
        });
        return;
      }
      const next = pinned
        ? [...new Set([...this.pinnedFolderIds, folderId])]
        : this.pinnedFolderIds.filter(id => id !== folderId);
      const previous = this.pinnedFolderIds;
      this.pinnedFolderIds = next;
      this.quickAccessEdited = true;
      if (!this.persistViewState()) {
        this.pinnedFolderIds = previous;
        Notify.show({
          title: _t('apps.files.notifications.quickAccessFailed'),
          body: _t('apps.files.notifications.quickAccessNotSaved'),
          type: 'error',
          appName: 'Files',
        });
        return;
      }
      this.buildQuickAccess();
    }

    updateSidebarActive() {
      for (const { el, id } of this.sideTargets || []) {
        const on = id === this.nav.cwd;
        el.classList.toggle('active', on);
        el.setAttribute('aria-current', on ? 'true' : 'false');
      }
    }

    // Targeted re-label pass for the toolbar/list-header chrome that
    // buildUI() bakes once in the active language. Pure text and attribute
    // writes — no listeners, no DOM rebuild — so the pass is idempotent and
    // never disturbs user input. renderFiles() covers every other surface.
    relabelChrome() {
      this.backBtn.title = _t('common.back');
      this.backBtn.setAttribute('aria-label', _t('common.back'));
      this.upBtn.title = _t('shell.files.up');
      this.upBtn.setAttribute('aria-label', _t('shell.files.parentFolder'));
      this.pathBar.setAttribute('aria-label', _t('apps.files.toolbar.pathAria'));
      this.searchInput.placeholder = _t('apps.files.toolbar.searchPlaceholder');
      this.searchInput.setAttribute('aria-label', _t('apps.files.toolbar.searchAria'));
      this.emptyTrashBtn.title = _t('apps.files.toolbar.emptyTrash');
      this.emptyTrashBtn.setAttribute('aria-label', _t('apps.files.toolbar.emptyTrash'));
      this.filesGrid.setAttribute('aria-label', _t('shell.files.filesAria'));
      // The sidebar carries localized chrome (Quick access header, Home) —
      // a full rebuild re-reads them through the live catalogue.
      try { if (this.sidebar) this.buildQuickAccess(); } catch (_) { /* cosmetic */ }
      const listHeader = this.listView.firstElementChild;
      if (listHeader) {
        [...listHeader.children].forEach((th, i) => {
          th.textContent = _t(LIST_HEADER_I18N[i]);
          th.setAttribute('aria-label', _t(LIST_HEADER_SORT_I18N[i]));
        });
      }
      this.updateAccountChip();
    }

    wireToolbar() {
      this.backBtn.addEventListener('click', () => this.goBack(), { signal: this.signal });
      this.upBtn.addEventListener('click', () => this.goUp(), { signal: this.signal });
      this.emptyTrashBtn.addEventListener('click', () => this.emptyTrash(), { signal: this.signal });

      this.pathBar.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const trimmed = this.pathBar.value.trim();
          const node = FS.getByPath(trimmed);
          if (node) {
            this.navigateTo(node.id);
          } else {
            this.pathBar.style.color = 'var(--text-danger)';
            this.later(() => { this.pathBar.style.color = ''; }, PATH_ERROR_FLASH_MS);
          }
          this.filesGrid.focus();
        } else if (e.key === 'Escape') {
          this.updatePathBar();
          this.filesGrid.focus();
        }
      }, { signal: this.signal });

      // Debounced search input — avoids re-rendering on every keystroke.
      this.searchInput.addEventListener('input', () => {
        if (this.searchTimer) this.cancelTimer(this.searchTimer);
        this.searchTimer = this.later(() => {
          this.searchTimer = null;
          this.renderFiles(this.searchInput.value.trim());
        }, SEARCH_DEBOUNCE_MS);
      }, { signal: this.signal });
    }

    // Navigation
    navigateTo(folderId) {
      if (!folderId || folderId === this.nav.cwd) {
        // Even a no-op navigation refreshes selection state for safety.
        this.selectedIds.clear();
        this.renderFiles();
        return;
      }
      this.nav.cwd = folderId;
      // Reaching the account root is also the sidebar refresh point: the
      // special folders live there, and ensureDefaultSystemFolders() may
      // have created missing ones since the sidebar was last built.
      if (folderId === FS.rootId) {
        try { this.buildQuickAccess(); } catch (_) { /* sidebar is cosmetic */ }
      }
      // Drop any forward history when navigating to a new location.
      if (this.nav.historyIdx < this.nav.history.length - 1) {
        this.nav.history = this.nav.history.slice(0, this.nav.historyIdx + 1);
      }
      this.nav.history.push(folderId);
      // Cap history to keep memory bounded over a long browsing session.
      while (this.nav.history.length > MAX_NAV_HISTORY) {
        this.nav.history.shift();
        this.nav.historyIdx = Math.max(0, this.nav.historyIdx - 1);
      }
      this.nav.historyIdx = this.nav.history.length - 1;
      this.selectedIds.clear();
      this.renderFiles();
    }

    goBack() {
      if (this.nav.historyIdx <= 0) return;
      this.nav.historyIdx--;
      this.nav.cwd = this.nav.history[this.nav.historyIdx];
      this.selectedIds.clear();
      this.renderFiles();
    }

    goUp() {
      const node = FS.files.get(this.nav.cwd);
      if (node?.parentId) this.navigateTo(node.parentId);
    }

    updatePathBar() {
      // Don't clobber the user's in-progress input.
      if (document.activeElement !== this.pathBar) {
        this.pathBar.value = FS.getPath(this.nav.cwd);
      }
    }

    // Refresh the account chip from the trusted scope module. The username
    // is what the per-user filesystem root is keyed by (users/<username>),
    // so the chip IS the detection of "which account's files am I in".
    updateAccountChip() {
      if (!this.accountChip) return;
      const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
      const uname = scope && typeof scope.activeUsername === 'function'
        ? String(scope.activeUsername() || '') : '';
      if (!uname) {
        this.accountChip.style.display = 'none';
        return;
      }
      this.accountChip.textContent = uname;
      this.accountChip.title = _t('apps.files.toolbar.accountChipTitle', { username: uname });
      this.accountChip.style.display = 'inline-block';
    }

    // Ensure the canonical system folders exist at the root. Best-effort:
    // a failure on one folder does not abort the rest.
    async ensureDefaultSystemFolders() {
      if (this.nav.cwd !== FS.rootId) return;
      const existing = FS.listDir(FS.rootId);
      for (const name of DEFAULT_SYSTEM_FOLDERS) {
        const exists = existing.some(item => item.name === name && item.type === 'folder');
        if (exists) continue;
        try {
          await FS.createFolder(FS.rootId, name);
        } catch (err) {
          console.error(`[Files] Could not create default folder "${name}":`, err);
        }
      }
    }

    // Sort folders above files, then by the active key in the active
    // direction.
    sortFiles(files) {
      return [...files].sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        let cmp = 0;
        switch (this.sortBy) {
          case 'name': cmp = a.name.localeCompare(b.name); break;
          case 'size': cmp = (a.size || 0) - (b.size || 0); break;
          case 'mime': cmp = (a.mimeType || '').localeCompare(b.mimeType || ''); break;
          case 'modified': cmp = (a.modified || 0) - (b.modified || 0); break;
        }
        return this.sortAsc ? cmp : -cmp;
      });
    }

    // Inline rename. Commit is idempotent: Enter and blur can both fire and
    // would otherwise double-apply the rename.
    async inlineRename(fileNode, nameEl) {
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.renameDisabled'));
        return;
      }
      if (this.isRenaming || !nameEl) return;
      this.isRenaming = true;

      const oldName = fileNode.name;
      const input = createEl('input', {
        id: 'file-rename-input',
        name: 'file-rename',
        value: oldName,
        style: 'width:100%;background:var(--bg-base);border:1px solid var(--accent);border-radius:4px;padding:1px 4px;font-size:11px;color:var(--text-primary);outline:none;',
        'aria-label': _t('apps.files.list.renameAria'),
      });

      nameEl.replaceChildren(input);
      input.focus();
      input.select();

      let committed = false;
      const commit = async () => {
        if (committed) return;
        committed = true;
        const newName = input.value.trim();
        this.isRenaming = false;
        if (!newName || newName === oldName) {
          this.renderFiles();
          return;
        }
        if (!isValidFileName(newName)) {
          Notify.show({
            title: _t('apps.files.notifications.invalidName'),
            body: _t('apps.files.notifications.nameNotAllowed'),
            type: 'warning', appName: 'Files',
          });
          this.renderFiles();
          return;
        }
        try {
          await FS.rename(fileNode.id, newName);
          if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
        } catch (err) {
          console.error('[Files] rename failed:', err);
          notifyError(_t('apps.files.notifications.renameFailed'), err);
        }
        this.renderFiles();
      };

      input.addEventListener('blur', commit, { signal: this.signal });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          committed = true;
          this.isRenaming = false;
          this.renderFiles();
        }
      }, { signal: this.signal });
    }

    updateSelectionVisuals() {
      if (this.viewMode === 'icon') {
        for (const item of this.filesGrid.children) {
          const node = item._fileNode;
          if (node) item.classList.toggle('selected', this.selectedIds.has(node.id));
        }
      } else {
        for (const row of this.listBody.children) {
          const node = row._fileNode;
          if (!node) continue;
          const isSel = this.selectedIds.has(node.id);
          // Toggle a class for state queries (e.g. ".vault-list-row.selected")
          // AND set the inline background so the visual is byte-identical.
          row.classList.toggle('selected', isSel);
          row.style.background = isSel ? 'var(--accent-muted)' : '';
        }
      }

      const selCount = this.selectedIds.size;
      const total = this.currentFilesCache.length;
      if (selCount > 0) {
        let totalSize = 0;
        for (const f of this.currentFilesCache) {
          if (this.selectedIds.has(f.id)) totalSize += (f.size || 0);
        }
        this.statusBar.textContent = _t('apps.files.status.selected', { count: selCount, total }) + (totalSize > 0 ? ' — ' + formatBytes(totalSize) : '');
      } else {
        this.statusBar.textContent = total === 1
          ? _t('apps.files.status.itemOne', { count: total })
          : _t('apps.files.status.items', { count: total });
      }
    }

    // Single-click toggles selection (with modifier) or selects only the
    // clicked file (without modifier). Clicking an already-selected file
    // without a modifier preserves the current selection.
    toggleSelection(fileId, additive) {
      if (additive) {
        if (this.selectedIds.has(fileId)) this.selectedIds.delete(fileId);
        else this.selectedIds.add(fileId);
      } else if (!this.selectedIds.has(fileId)) {
        this.selectedIds.clear();
        this.selectedIds.add(fileId);
      }
      this.updateSelectionVisuals();
    }

    // Resolve the icon to show for a file. App-shortcut .lnk files store the
    // pinned app's icon in their JSON content (see desktop.js), so use that
    // instead of FS.getMimeIcon(), which has no case for
    // 'application/x-app-shortcut' and would otherwise fall back to the
    // generic file icon for every shortcut.
    resolveFileIcon(f) {
      if (/\.nvreg$/i.test(f.name || '')) {
        const icon = OS.apps?.['com.nbosp.novareg']?.icon;
        const match = typeof icon === 'string'
          ? icon.match(/^data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)$/)
          : null;
        if (match) {
          try {
            const svg = window.atob(match[1]);
            const mark = svg.replace(
              /<!-- background -->[\s\S]*?<!-- registry database cylinder -->/,
              '<!-- registry database cylinder -->',
            );
            if (mark !== svg) {
              return `data:image/svg+xml;base64,${window.btoa(mark)}`;
            }
          } catch (error) {
            console.warn('[Files] Could not derive the NovaReg file icon:', error);
          }
        }
        return 'registry';
      }
      if (f.name?.endsWith('.lnk') && f.mimeType === 'application/x-app-shortcut') {
        try {
          const data = JSON.parse(f.content);
          if (data?.type === 'app-shortcut' && data.icon) return data.icon;
        } catch { /* not a valid shortcut, fall through to mime icon */ }
      }
      return FS.getMimeIcon(f.mimeType, f.name);
    }

    // Icon view
    renderFileList(files) {
      this.filesGrid.replaceChildren();
      if (!files.length) {
        const empty = createEl('div', {
          style: 'grid-column:1/-1;text-align:center;color:var(--text-muted);padding:40px;font-size:13px;',
          textContent: _t('apps.files.status.folderEmpty'),
        });
        this.filesGrid.appendChild(empty);
        this.statusBar.textContent = _t('apps.files.status.empty');
        return;
      }

      const fragment = document.createDocumentFragment();
      for (const f of files) {
        const item = createEl('div', {
          className: 'vault-file' + (this.selectedIds.has(f.id) ? ' selected' : ''),
          role: 'gridcell',
          tabindex: '0',
        });
        item._fileNode = f;

        const iconDiv = createEl('div', { className: 'vault-file-icon', style: 'position:relative;' });
        iconDiv.innerHTML = svgIcon(f.type === 'folder' ? 'folder' : this.resolveFileIcon(f), 36);
        const tag = f.tags?.[0];
        if (tag) {
          const token = TAG_COLOR_TOKEN[tag] || 'text-warning';
          const dot = createEl('div', { style: `position:absolute;bottom:2px;right:2px;width:8px;height:8px;border-radius:50%;background:var(--${token});` });
          iconDiv.appendChild(dot);
        }

        const nameDiv = createEl('div', { className: 'vault-file-name', textContent: f.name });
        item.append(iconDiv, nameDiv);
        fragment.appendChild(item);
      }
      this.filesGrid.appendChild(fragment);
      this.updateSelectionVisuals();
    }

    // List view
    renderListView(files) {
      this.listBody.replaceChildren();
      const fragment = document.createDocumentFragment();
      for (const f of files) {
        const row = createEl('div', {
          // vault-list-row is a stable hook for delegation/hover; the inline
          // styles still own the visuals so the rendered look is unchanged.
          className: 'vault-list-row',
          style: 'display:grid;grid-template-columns:1fr 80px 120px 110px;align-items:center;border-bottom:1px solid var(--border-subtle);cursor:pointer;transition:background var(--t-fast);',
          role: 'row',
        });
        row._fileNode = f;

        const nameCell = createEl('div', { style: 'display:flex;align-items:center;gap:8px;padding:6px 12px;min-width:0;' });
        const ic = createEl('span', { style: 'flex-shrink:0;color:var(--text-muted);' });
        ic.innerHTML = svgIcon(f.type === 'folder' ? 'folder' : this.resolveFileIcon(f), 16);
        const nm = createEl('span', {
          className: 'vault-list-row-name',
          style: 'font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
          textContent: f.name,
        });
        nameCell.append(ic, nm);

        const sizeCell = createEl('div', {
          style: 'padding:6px 12px;font-size:12px;color:var(--text-secondary);',
          textContent: f.type === 'folder' ? '—' : formatBytes(f.size || 0),
        });
        const typeCell = createEl('div', {
          style: 'padding:6px 12px;font-size:12px;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
          textContent: f.type === 'folder' ? _t('apps.files.list.folder') : mimeToTypeLabel(f.mimeType),
        });
        const dateCell = createEl('div', {
          style: 'padding:6px 12px;font-size:12px;color:var(--text-secondary);',
          textContent: formatModifiedDate(f.modified),
        });

        row.append(nameCell, sizeCell, typeCell, dateCell);
        fragment.appendChild(row);
      }
      this.listBody.appendChild(fragment);
      this.updateSelectionVisuals();
    }

    wireFileArea() {
      // Single delegated handler set per parent, torn down via AbortController.
      this.attachDelegatedHandlers(this.filesGrid);
      this.attachDelegatedHandlers(this.listBody);

      // Hover highlight in list view. CSS would be cleaner but the original
      // used inline styles, so we keep the same visual path.
      this.listBody.addEventListener('mouseenter', (e) => {
        const row = e.target.closest?.('.vault-list-row');
        if (row?._fileNode && !this.selectedIds.has(row._fileNode.id)) {
          row.style.background = 'var(--bg-hover)';
        }
      }, { capture: true, signal: this.signal });
      this.listBody.addEventListener('mouseleave', (e) => {
        const row = e.target.closest?.('.vault-list-row');
        if (row?._fileNode && !this.selectedIds.has(row._fileNode.id)) {
          row.style.background = '';
        }
      }, { capture: true, signal: this.signal });

      // Empty-area (background) context menu — only when the click lands on
      // the grid itself, not on a file item.
      this.filesGrid.addEventListener('contextmenu', (e) => {
        if (e.target !== this.filesGrid) return;
        e.preventDefault();
        this.showEmptyAreaContextMenu(e.clientX, e.clientY);
      }, { signal: this.signal });

      // Forward list-view empty-area context menu to the same handler.
      this.listBody.addEventListener('contextmenu', (e) => {
        if (e.target !== this.listBody) return;
        e.preventDefault();
        this.showEmptyAreaContextMenu(e.clientX, e.clientY);
      }, { signal: this.signal });
    }

    attachDelegatedHandlers(parent) {
      parent.addEventListener('click', (e) => {
        const item = e.target.closest?.('.vault-file, .vault-list-row');
        if (!item?._fileNode) return;
        this.toggleSelection(item._fileNode.id, e.shiftKey || e.ctrlKey || e.metaKey);
      }, { signal: this.signal });

      parent.addEventListener('dblclick', (e) => {
        const item = e.target.closest?.('.vault-file, .vault-list-row');
        if (!item?._fileNode) return;
        const f = item._fileNode;
        if (f.type === 'folder') this.navigateTo(f.id);
        else openFile(f);
      }, { signal: this.signal });

      parent.addEventListener('contextmenu', (e) => {
        const item = e.target.closest?.('.vault-file, .vault-list-row');
        if (!item?._fileNode) return;
        e.preventDefault();
        e.stopPropagation();
        const f = item._fileNode;
        // Right-click selects only the clicked file if it isn't already
        // part of the selection (Windows-like behaviour). If it is already
        // selected, leave the multi-selection intact so bulk actions still
        // work.
        if (!this.selectedIds.has(f.id)) {
          this.selectedIds.clear();
          this.selectedIds.add(f.id);
          this.updateSelectionVisuals();
        }
        this.showFileContextMenu(e.clientX, e.clientY, f, [...this.selectedIds]);
      }, { signal: this.signal });
    }

    // Main render. Called whenever the cwd, sort, view mode, selection, or
    // search query changes.
    renderFiles(searchQuery) {
      this.updatePathBar();
      this.updateSidebarActive();
      let files = FS.listDir(this.nav.cwd);
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        files = files.filter(f => f.name.toLowerCase().includes(q));
      }
      this.currentFilesCache = this.sortFiles(files);

      const inTrash = this.nav.cwd === FS.specialFolders.trash;
      this.emptyTrashBtn.style.display = inTrash ? '' : 'none';
      if (inTrash) this.emptyTrashBtn.disabled = FS.listDir(this.nav.cwd).length === 0;

      this.filesGrid.style.display = this.viewMode === 'icon' ? 'grid' : 'none';
      this.listView.style.display = this.viewMode === 'list' ? 'flex' : 'none';

      if (this.viewMode === 'icon') this.renderFileList(this.currentFilesCache);
      else this.renderListView(this.currentFilesCache);
    }

    // Per-file context menu
    showFileContextMenu(x, y, f, selectedIds = [...this.selectedIds]) {
      const inTrash = this.nav.cwd === FS.specialFolders.trash;
      const items = [
        {
          label: _t('common.open'), icon: 'eye',
          action: () => {
            if (f.type === 'folder') this.navigateTo(f.id);
            else openFile(f);
          },
        },
      ];
      if (f.type === 'file') {
        items.push({
          label: _t('apps.files.contextMenu.editInTextEditor'), icon: 'pen',
          action: () => WM.createWindow('com.nbosp.textedit', { fileId: f.id }),
        });
        items.push({
          label: _t('apps.files.contextMenu.openWith'), icon: 'external-link',
          action: () => window.showOpenWithDialog(f),
        });
        const selectedFileIds = new Set(
          [...this.selectedIds].filter(id => {
            const n = FS.files.get(id);
            return n && n.type === 'file';
          })
        );
        selectedFileIds.add(f.id);
        const count = selectedFileIds.size;
        items.push({
          label: count > 1 ? _t('apps.files.contextMenu.exportMany', { count }) : _t('apps.files.contextMenu.exportOne'),
          icon: 'download',
          action: () => this.exportToHost([...selectedFileIds]),
        });
      }
      if (f.type === 'folder' && !inTrash) {
        const pinned = this.pinnedFolderIds.includes(f.id);
        items.push({
          label: _t(pinned ? 'apps.files.contextMenu.unpinFromQuickAccess' : 'apps.files.contextMenu.pinToQuickAccess'),
          action: () => this.setPinnedFolder(f.id, !pinned),
        });
      }
      items.push({ separator: true });
      items.push({
         label: _t('common.rename'), icon: 'rename', shortcut: 'F2',
        action: () => this.startRename(f),
      });
      items.push({
        label: _t('apps.files.contextMenu.copy'), icon: 'copy', shortcut: 'Ctrl+C',
        action: () => this.copyFile(f),
      });
      items.push({
        label: _t('apps.files.contextMenu.move'), icon: 'move', shortcut: 'Ctrl+X',
        action: () => this.cutFile(f),
      });
      items.push({ separator: true });
      if (inTrash) {
        items.push(
          { label: _t('apps.files.contextMenu.restore'), icon: 'refresh', action: () => this.restoreFromTrash(f) },
          {
            label: _t('apps.files.contextMenu.deletePermanently'), icon: 'trash', danger: true,
            action: () => this.permanentlyDelete(f),
          }
        );
      } else {
        items.push({
          label: _t('apps.files.contextMenu.moveToTrash'), icon: 'trash', danger: true, shortcut: 'Del',
          action: () => this.trashSelected(f, selectedIds),
        });
      }
      ContextMenu.show(x, y, items);
    }

    // Find the inline name element for a given file node across whichever
    // view is active. Returns null if the node isn't currently rendered.
    findRenameTargetForNode(node) {
      if (!node) return null;
      if (this.viewMode === 'icon') {
        for (const item of this.filesGrid.children) {
          if (item._fileNode?.id === node.id) return item.querySelector('.vault-file-name');
        }
        return null;
      }
      for (const row of this.listBody.children) {
        if (row._fileNode?.id === node.id) return row.querySelector('.vault-list-row-name');
      }
      return null;
    }

    // Find the inline name element for the first selected file. Used by the
    // F2 keyboard shortcut.
    findRenameTargetForSelection() {
      if (this.viewMode === 'icon') {
        const item = this.filesGrid.querySelector('.vault-file.selected');
        if (!item?._fileNode) return null;
        const nameEl = item.querySelector('.vault-file-name');
        return nameEl ? { node: item._fileNode, nameEl } : null;
      }
      const row = this.listBody.querySelector('.vault-list-row.selected');
      if (!row?._fileNode) return null;
      const nameEl = row.querySelector('.vault-list-row-name');
      return nameEl ? { node: row._fileNode, nameEl } : null;
    }

    startRename(f) {
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.renameDisabledShort'));
        return;
      }
      const nameEl = this.findRenameTargetForNode(f);
      if (nameEl) {
        this.inlineRename(f, nameEl);
        return;
      }
      // Fall back to a prompt if the file's DOM node can't be found (e.g.
      // it was scrolled out of view in list mode and the query missed).
      showPrompt(_t('common.rename'), f.name)
        .then(async (name) => {
          if (!name || name === f.name) return;
          if (!isValidFileName(name)) {
            notifyBlocked(_t('apps.files.notifications.thatNameInvalid'));
            return;
          }
          try {
            await FS.rename(f.id, name);
            this.renderFiles();
            if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
          } catch (err) {
            console.error('[Files] rename failed:', err);
            notifyError(_t('apps.files.notifications.renameFailed'), err);
          }
        })
        .catch(err => console.error('[Files] rename prompt failed:', err));
    }

    copyFile(f) {
      if (isCopyDisabled()) {
        notifyBlocked(_t('apps.files.notifications.copyDisabled'));
        return;
      }
      this.clipboardOp = { type: 'copy', fileId: f.id };
      OS.clipboard = this.clipboardOp;
      Notify.show({ title: _t('apps.files.notifications.copied'), body: _t('apps.files.notifications.copiedBody', { name: f.name }), type: 'info', appName: 'Files' });
    }

    cutFile(f) {
      this.clipboardOp = { type: 'cut', fileId: f.id };
      OS.clipboard = this.clipboardOp;
      Notify.show({ title: _t('apps.files.notifications.cut'), body: _t('apps.files.notifications.cutBody', { name: f.name }), type: 'info', appName: 'Files' });
    }

    // Writes one or more files' bytes out to the real host filesystem.
    // This runs in the Files app's own top-level shell window (a real Node
    // frame — unlike a .novaapp's sandboxed <webview>), so it can drive
    // NW.js's native dialogs + Node's fs module directly instead of going
    // through the nova:download IPC bridge that sandboxed apps need.
    //
    // Single file: SystemDialogs' Save As — lets the user
    // rename on the way out; we confirm before overwriting.
    // Multiple files: a single SystemDialogs folder chooser picks one destination
    // folder, then every file is written into it. Before writing, the
    // destination folder is listed once (fs.readdir) so a name that
    // already exists there — or that collides with another file in this
    // same batch — gets suffixed " (1)", " (2)", etc., the same convention
    // FS.uniqueName uses for its storage backend. Nothing at the destination is ever
    // silently overwritten.
    async exportToHost(target) {
      const ids = Array.isArray(target) ? target : [target.id];
      const nodes = ids
        .map(id => (typeof id === 'string' ? FS.files.get(id) : id))
        .filter(n => n && n.type === 'file');
      if (!nodes.length) return;

      if (nodes.length === 1) {
        const ok = await this.exportOneToHost(nodes[0]);
        if (ok) {
          Notify.show({ title: _t('apps.files.notifications.exported'), body: _t('apps.files.notifications.exportedBody', { name: nodes[0].name }), type: 'success', appName: 'Files' });
        }
        return;
      }

      const destDir = await this.pickHostDirectory();
      if (!destDir) return; // user cancelled the folder picker

      const path = require('path');
      const fs = require('fs');

      // One directory listing up front, rather than a stat-per-file — also
      // lets us dedupe against names claimed earlier in this same loop.
      let existingNames;
      try {
        existingNames = new Set(await new Promise((resolve, reject) => {
          fs.readdir(destDir, (err, entries) => (err ? reject(err) : resolve(entries)));
        }));
      } catch (err) {
        console.error('[Files] could not list destination directory:', err);
        notifyError(_t('apps.files.notifications.exportFailed'), err);
        return;
      }

      let saved = 0;
      let failed = 0;
      for (const node of nodes) {
        let buffer;
        try {
          buffer = Buffer.from(node.content ?? '');
        } catch {
          failed++;
          continue;
        }
        const finalName = uniqueHostName(existingNames, node.name);
        existingNames.add(finalName); // claimed for the rest of this batch too
        const destPath = path.join(destDir, finalName);
        try {
          // eslint-disable-next-line no-await-in-loop -- writes must not race each other under the same directory handle
          await new Promise((resolve, reject) => {
            fs.writeFile(destPath, buffer, (err) => (err ? reject(err) : resolve()));
          });
          saved++;
        } catch (err) {
          console.error('[Files] export failed for', node.name, err);
          failed++;
        }
      }

      const parts = [_t('apps.files.notifications.savedCount', { count: saved })];
      if (failed) parts.push(_t('apps.files.notifications.failedCount', { count: failed }));
      Notify.show({
        title: _t('apps.files.notifications.exportComplete'), body: parts.join(', '),
        type: failed && !saved ? 'error' : (failed ? 'warning' : 'success'),
        appName: 'Files',
      });
    }

    // Folder chooser via the in-shell SystemDialogs (no native OS dialog).
    // Resolves the chosen absolute path, or null if the user cancelled.
    async pickHostDirectory() {
      const picked = await SystemDialogs.open({ title: _t('apps.files.dialogs.chooseDestinationFolder'), directory: true });
      return picked ? picked.path : null;
    }

    // Exports a single file node through SystemDialogs' Save As, resolving
    // true on success, false on cancel/error. node.content is either a
    // string (text files) or a Uint8Array (binary files dropped in from
    // the host) — Buffer.from handles both. SystemDialogs doesn't prompt on
    // overwrite, so the check lives here.
    async exportOneToHost(node) {
      let buffer;
      try {
        buffer = Buffer.from(node.content ?? '');
      } catch (err) {
        notifyError(_t('apps.files.notifications.exportFailed'), err);
        return false;
      }

      const dest = await SystemDialogs.save({
        title: _t('apps.files.dialogs.exportFile'),
        suggestedName: node.name || 'export',
      });
      if (!dest) return false;

      const fs = require('fs');
      if (fs.existsSync(dest.path)) {
        const ok = await showModal(_t('apps.files.dialogs.replaceTitle'), _t('apps.files.dialogs.replaceBody', { name: dest.name }), [
          { label: _t('common.cancel'), value: false },
          { label: _t('apps.files.dialogs.replace'), value: true, primary: true },
        ]);
        if (!ok) return false;
      }
      try {
        await fs.promises.writeFile(dest.path, buffer);
        return true;
      } catch (err) {
        notifyError(_t('apps.files.notifications.exportFailed'), err);
        return false;
      }
    }

    // Restore from trash: persist first, then update the UI. If persistence
    // fails, roll back the in-memory mutation so the UI stays consistent
    // with storage.
    async restoreFromTrash(f) {
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.writeDisabled'));
        return;
      }
      const desktop = FS.specialFolders.desktop;
      if (!desktop) {
        Notify.show({ title: _t('apps.files.notifications.cannotRestore'), body: _t('apps.files.notifications.desktopUnavailable'), type: 'error', appName: 'Files' });
        return;
      }
      const originalParentId = f.parentId;
      f.parentId = desktop;
      try {
        FS.files.set(f.id, f);
        await OS.workers.fs.call('putFiles', [f]);
        this.renderFiles();
        if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
        Notify.show({ title: _t('apps.files.notifications.restored'), body: _t('apps.files.notifications.restoredBody', { name: f.name }), type: 'success', appName: 'Files' });
      } catch (err) {
        f.parentId = originalParentId;
        FS.files.set(f.id, f);
        console.error('[Files] restore failed:', err);
        notifyError(_t('apps.files.notifications.restoreFailed'), err);
      }
    }

    async permanentlyDelete(f) {
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.deleteDisabled'));
        return;
      }
      const ok = await showModal(
        _t('apps.files.contextMenu.deletePermanently'),
        _t('apps.files.dialogs.deletePermanentlyBody'),
        [{ label: _t('common.cancel') }, { label: _t('apps.files.contextMenu.delete'), style: 'danger' }]
      );
      if (ok !== _t('apps.files.contextMenu.delete')) return;
      try {
        await FS.permanentDelete(f.id);
        this.renderFiles();
        if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
      } catch (err) {
        console.error('[Files] permanent delete failed:', err);
        notifyError(_t('apps.files.notifications.deleteFailed'), err);
      }
    }

    // Empty Trash: permanently deletes everything currently in the Trash
    // folder. Only reachable via the toolbar button, which is only shown
    // while the Trash folder itself is open.
    async emptyTrash() {
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.deleteDisabled'));
        return;
      }
      const ok = await showModal(
        _t('apps.files.toolbar.emptyTrash'),
        _t('apps.files.dialogs.emptyTrashBody'),
        [{ label: _t('common.cancel') }, { label: _t('apps.files.toolbar.emptyTrash'), style: 'danger' }]
      );
      if (ok !== _t('apps.files.toolbar.emptyTrash')) return;
      try {
        await FS.emptyTrash();
        this.selectedIds.clear();
        this.renderFiles();
        if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
      } catch (err) {
        console.error('[Files] empty trash failed:', err);
        notifyError(_t('apps.files.notifications.emptyTrashFailed'), err);
      }
    }

    // Move the current selection (plus the optional context-clicked file) to
    // trash. Sequential await avoids races against the trash worker; if any
    // item fails we abort and surface the error.
    async trashSelected(contextFile, selectedIds = this.selectedIds) {
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.deleteDisabled'));
        return;
      }
      const ids = new Set(selectedIds);
      if (contextFile) ids.add(contextFile.id);
      if (!ids.size) return;
      try {
        for (const id of ids) {
          await FS.deleteToTrash(id);
        }
        this.selectedIds.clear();
        this.renderFiles();
        if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
      } catch (err) {
        console.error('[Files] move to trash failed:', err);
        notifyError(_t('apps.files.notifications.deleteFailed'), err);
        this.renderFiles();
      }
    }

    showEmptyAreaContextMenu(x, y) {
      const items = [
        {
          label: _t('apps.files.contextMenu.newFile'), icon: 'file', shortcut: 'Ctrl+N',
          action: () => this.promptCreate('untitled.txt', true),
        },
        {
          label: _t('apps.files.contextMenu.newFolder'), icon: 'folder', shortcut: 'Ctrl+Shift+N',
          action: () => this.promptCreate('New Folder', false),
        },
        { separator: true },
      ];
      if (OS.clipboard?.fileId) {
        items.push({ label: _t('apps.files.contextMenu.paste'), icon: 'paste', shortcut: 'Ctrl+V', action: () => this.pasteFromClipboard() });
        items.push({ separator: true });
      }
      items.push(
        { label: _t('apps.files.list.sortByName'), action: () => { this.sortBy = 'name'; this.sortAsc = !this.sortAsc; this.persistViewState(); this.renderFiles(); } },
        { label: _t('apps.files.list.sortBySize'), action: () => { this.sortBy = 'size'; this.sortAsc = !this.sortAsc; this.persistViewState(); this.renderFiles(); } },
        { label: _t('apps.files.list.sortByType'), action: () => { this.sortBy = 'mime'; this.sortAsc = !this.sortAsc; this.persistViewState(); this.renderFiles(); } },
        { label: _t('apps.files.contextMenu.sortByDate'), action: () => { this.sortBy = 'modified'; this.sortAsc = !this.sortAsc; this.persistViewState(); this.renderFiles(); } },
        { separator: true },
        { label: _t('apps.files.contextMenu.viewIcons'), action: () => { this.viewMode = 'icon'; this.persistViewState(); this.renderFiles(); } },
        { label: _t('apps.files.contextMenu.viewList'), action: () => { this.viewMode = 'list'; this.persistViewState(); this.renderFiles(); } },
        { separator: true },
        { label: _t('apps.files.contextMenu.selectAll'), action: () => this.selectAll() }
      );
      ContextMenu.show(x, y, items);
    }

    async promptCreate(defaultName, isFile) {
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.writeDisabled'));
        return;
      }
      const name = await showPrompt(isFile ? _t('apps.files.dialogs.newFileName') : _t('apps.files.contextMenu.newFolder'), defaultName);
      if (!name) return;
      if (!isValidFileName(name)) {
        notifyBlocked(_t('apps.files.notifications.thatNameInvalid'));
        return;
      }
      try {
        const finalName = uniqueNameFor(this.nav.cwd, name);
        if (isFile) await FS.createFile(this.nav.cwd, finalName, '', 'text/plain');
        else await FS.createFolder(this.nav.cwd, finalName);
        this.renderFiles();
        if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
      } catch (err) {
        console.error('[Files] create failed:', err);
        notifyError(_t('apps.files.notifications.createFailed'), err);
      }
    }

    async pasteFromClipboard() {
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.writeDisabled'));
        return;
      }
      if (isPasteDisabled()) {
        notifyBlocked(_t('apps.files.notifications.pasteDisabled'));
        return;
      }
      const clip = OS.clipboard;
      if (!clip?.fileId) return;
      try {
        await FS.pasteInto(clip, this.nav.cwd);
        OS.clipboard = null;
        this.clipboardOp = null;
        this.renderFiles();
        if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
      } catch (err) {
        console.error('[Files] paste failed:', err);
        notifyError(_t('apps.files.notifications.pasteFailed'), err);
      }
    }

    selectAll() {
      for (const f of FS.listDir(this.nav.cwd)) this.selectedIds.add(f.id);
      this.updateSelectionVisuals();
    }

    // Global keyboard shortcuts. Filtered to only fire when this app's
    // window is focused, so two open vault windows don't both react to the
    // same keypress.
    wireGlobalShortcuts() {
      document.addEventListener('keydown', (e) => {
        const win = this.content.closest('.app-window');
        if (win?.dataset.appId !== 'com.nbosp.files') return;
        // Only handle if focus is inside this Files window's content.
        if (!this.content.contains(document.activeElement)) return;
        const ae = document.activeElement;
        if (ae === this.pathBar || ae === this.searchInput) return;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;

        if ((e.key === 'Backspace' && !e.altKey) || (e.key === 'ArrowLeft' && e.altKey)) {
          e.preventDefault();
          this.goBack();
        } else if (e.key === 'ArrowUp' && e.altKey) {
          e.preventDefault();
          this.goUp();
        } else if (e.key === 'F2') {
          const target = this.findRenameTargetForSelection();
          if (target) this.inlineRename(target.node, target.nameEl);
        } else if (e.key === 'Delete') {
          e.preventDefault();
          this.trashSelected();
        } else if (e.ctrlKey && (e.key === 'a' || e.key === 'A')) {
          e.preventDefault();
          this.selectAll();
        } else if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) {
          e.preventDefault();
          this.pathBar.focus();
          this.pathBar.select();
        } else if (e.ctrlKey && (e.key === 'f' || e.key === 'F')) {
          e.preventDefault();
          this.searchInput.focus();
        }
      }, { signal: this.signal });
    }

    // Live re-localisation — rebuild this window's UI when the OS language
    // changes, so an already-open Files window follows the switch in real
    // time. renderFiles() re-derives the grid/list from app state without
    // attaching listeners (delegation lives on the permanent parents), so
    // the call is idempotent; the search filter is replayed from the input
    // so an active search survives.
    wireLocaleListener() {
      const localeHandler = () => {
        try {
          if (this._disposed) return;
          window.NovaI18n?.applyStaticDom?.(this.content);
          this.relabelChrome();
          // Same suppression the FS change listeners use: re-rendering
          // mid-rename would destroy the inline rename input and strand
          // this.isRenaming. The rename's own re-render picks up the new
          // language once it commits.
          if (!this.isRenaming) this.renderFiles(this.searchInput.value.trim());
        } catch (error) {
          console.warn('[Files] Language change re-render failed:', error);
        }
      };
      typeof OS !== 'undefined' && OS.events?.on?.('languageChanged', localeHandler);
      this.state.cleanups.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));
    }

    // FS change listeners — refresh the view when another app or worker
    // mutates the file system. Suppressed during inline rename so we don't
    // blow away the user's in-progress input.
    wireFsChangeListeners() {
      const onFsChange = () => {
        if (!this.isRenaming && !this._disposed) this.renderFiles();
      };
      OS.events.on('fs:created', onFsChange);
      OS.events.on('fs:updated', onFsChange);
      OS.events.on('fs:deleted', onFsChange);
      this.state.cleanups.push(
        () => OS.events.off('fs:created', onFsChange),
        () => OS.events.off('fs:updated', onFsChange),
        () => OS.events.off('fs:deleted', onFsChange)
      );
    }
  }

  class LinuxFilesApp {
    constructor(content, state, options = {}) {
      this.content = content;
      this.state = state;
      this.options = options;
      this.fs = require('fs').promises;
      this.fsSync = require('fs');
      this.fsConstants = this.fsSync.constants;
      this.path = require('path');
      this.os = require('os');
      this.childProcess = require('child_process');
      const filesBag = FilesApp.readViewBag();
      this.pinnedHostPaths = Array.isArray(filesBag?.pinnedHostPaths)
        ? [...new Set(filesBag.pinnedHostPaths.filter(target => {
          if (typeof target !== 'string' || !this.path.isAbsolute(target)) return false;
          try { return this.fsSync.statSync(target).isDirectory(); } catch { return false; }
        }).map(target => this.path.resolve(target)))]
        : [];
      this.hostQuickAccessEdited = false;
      this.homePath = typeof FS !== 'undefined' && typeof FS.rootId === 'string'
        ? FS.rootId
        : this.os.homedir();
      // Bugfix: opening a desktop folder ignored the requested folder. On Linux
      // the desktop/launcher passes folderId, and the FS node id there IS the
      // absolute path — treat it as the start path. (Browser-mode FilesApp
      // already honors folderId; this mirrors that for the Linux backend.)
      const requestedPath = this.path.resolve(
        options.path
        || (typeof options.folderId === 'string' && options.folderId.startsWith('/') ? options.folderId : null)
        || this.homePath
      );
      this.currentPath = this.isOtherAccountPath(requestedPath) ? this.homePath : requestedPath;
      this.state._linuxPath = this.currentPath;
      this.selectedPath = null;
      this.selectedPaths = new Set();
      this.clipboard = null;
      this.renderVersion = 0;
      this.controller = new AbortController();
      // Toolbar buttons, recorded as { el, labelKey, titleKey } when mount()
      // builds them, so the live re-localisation pass can re-label the
      // chrome without rebuilding the toolbar (and re-attaching its
      // listeners).
      this.chromeButtons = [];
      if (!Array.isArray(state.cleanups)) state.cleanups = [];
      state.cleanups.push(() => {
        this.controller.abort();
        this.state._linuxPath = null;
      });
    }

    isUserPath(target) {
      return isPathWithin(this.path, this.homePath, target);
    }

    isSharedPath(target) {
      return isPathWithin(this.path, FS?.specialFolders?.shared, target);
    }

    canonicalPath(target) {
      const resolved = this.path.resolve(target);
      if (typeof this.fsSync.existsSync !== 'function' ||
          typeof this.fsSync.realpathSync !== 'function') return resolved;
      let existing = resolved;
      while (!this.fsSync.existsSync(existing)) {
        const parent = this.path.dirname(existing);
        if (parent === existing) return resolved;
        existing = parent;
      }
      return this.path.resolve(
        this.fsSync.realpathSync(existing),
        this.path.relative(existing, resolved),
      );
    }

    accountHomePath(usersRoot) {
      const mountedHome = this.path.resolve(this.homePath);
      if (isPathWithin(this.path, usersRoot, mountedHome) && mountedHome !== usersRoot) {
        return mountedHome;
      }
      const scope = typeof NovaUserScope !== 'undefined' ? NovaUserScope : null;
      const username = typeof scope?.activeUsername === 'function'
        ? String(scope.activeUsername() || '')
        : '';
      if (!username || username === '.' || username === '..' || /[\\/]/.test(username)) return null;
      return this.path.join(usersRoot, username);
    }

    isOtherAccountPath(target) {
      const usersRoot = this.path.resolve(this.os.homedir(), 'users');
      const canonicalUsersRoot = this.canonicalPath(usersRoot);
      const ownHome = this.accountHomePath(usersRoot);
      const ownHomes = ownHome
        ? [this.path.resolve(ownHome), this.canonicalPath(ownHome)]
        : [];
      const candidates = [this.path.resolve(target), this.canonicalPath(target)];
      return candidates.some(candidate =>
        [usersRoot, canonicalUsersRoot].some(root =>
          candidate !== root && isPathWithin(this.path, root, candidate) &&
          !ownHomes.some(home => isPathWithin(this.path, home, candidate))
        )
      );
    }

    assertBrowsablePath(target) {
      const resolved = this.path.resolve(target);
      if (this.isOtherAccountPath(resolved)) {
        throw new Error('Files cannot access another account’s home folder.');
      }
      return resolved;
    }

    assertWritablePath(target) {
      const resolved = this.assertBrowsablePath(target);
      const scope = typeof NovaUserScope !== 'undefined' ? NovaUserScope : null;
      const usersRoot = this.path.resolve(this.os.homedir(), 'users');
      const scopedHome = this.accountHomePath(usersRoot);
      const userHome = scopedHome && scope?.enabled?.()
        ? scopedHome
        : this.homePath;
      const inUserHome = isPathWithin(this.path, userHome, resolved);
      const inShared = this.isSharedPath(resolved);
      if (!inUserHome && !inShared) {
        throw new Error('Files can browse outside this account, but can only change files in its home or Shared.');
      }
      const root = inUserHome ? userHome : FS.specialFolders.shared;
      if (typeof this.fsSync.existsSync === 'function' &&
          typeof this.fsSync.realpathSync === 'function' &&
          this.fsSync.existsSync(root) &&
          !isPathWithin(this.path, this.canonicalPath(root), this.canonicalPath(resolved))) {
        throw new Error('Files cannot change files outside this account’s home folder.');
      }
      return resolved;
    }

    assertNoOtherAccountDescendants(target) {
      const usersRoot = this.path.resolve(this.os.homedir(), 'users');
      const candidate = this.canonicalPath(target);
      const canonicalUsersRoot = this.canonicalPath(usersRoot);
      if (candidate === canonicalUsersRoot ||
          isPathWithin(this.path, candidate, canonicalUsersRoot)) {
        throw new Error('Files cannot copy or archive a folder containing other accounts’ home folders.');
      }
    }

    isManagedPath(target) {
      return this.isUserPath(target) || this.isSharedPath(target);
    }

    isProtectedSystemPath(target) {
      return this.path.resolve(target) === this.path.join(this.path.resolve(this.homePath), '.browser-state.json');
    }

    async assertQuotaForPath(target, incomingBytes = 0, existingBytes = 0) {
      if (this.isUserPath(target) && typeof FS?.assertStorageQuota === 'function') {
        await FS.assertStorageQuota(incomingBytes, existingBytes);
      }
    }

    async pathSizeBytes(target) {
      this.assertBrowsablePath(target);
      this.assertNoOtherAccountDescendants(target);
      const stack = [target];
      let total = 0;
      while (stack.length) {
        const current = stack.pop();
        const stat = await this.fs.lstat(current);
        if (!stat.isDirectory()) {
          total += stat.size;
          continue;
        }
        const entries = await this.fs.readdir(current, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory() && !entry.isSymbolicLink()) {
            const child = this.path.join(current, entry.name);
            this.assertBrowsablePath(child);
            stack.push(child);
          } else {
            const childPath = this.path.join(current, entry.name);
            this.assertBrowsablePath(childPath);
            const child = await this.fs.stat(childPath);
            total += child.size;
          }
        }
      }
      return total;
    }

    guardWrite() {
      if (!isViewOnly()) return false;
      notifyBlocked(_t('apps.files.notifications.writeDisabled'));
      return true;
    }

    mount() {
      this.content.replaceChildren();
      this.content.style.cssText = 'padding:0;height:100%;overflow:hidden;';
      const root = createEl('div', {
        style: 'height:100%;display:flex;flex-direction:column;min-height:0;color:var(--text-primary);'
      });
      this.root = root;
      const toolbar = createEl('div', {
        style: 'display:flex;gap:6px;align-items:center;padding:8px;border-bottom:1px solid var(--border-subtle);'
      });
      const button = (labelKey, titleKey, action) => {
        const el = createEl('button', {
          className: 'btn btn-sm',
          textContent: _t(labelKey),
          title: _t(titleKey),
          'aria-label': _t(titleKey)
        });
        el.addEventListener('click', action, { signal: this.controller.signal });
        // Recorded so the live re-localisation pass can re-label these
        // buttons without rebuilding the toolbar (which would re-attach
        // its listeners).
        this.chromeButtons.push({ el, labelKey, titleKey });
        return el;
      };
      toolbar.append(
        button('shell.files.up', 'apps.files.linux.openParentFolder', () => this.goUp()),
        button('apps.files.linux.home', 'apps.files.linux.openHomeFolder', () => this.navigate(this.homePath)),
        button('apps.files.linux.newFolder', 'apps.files.linux.createFolder', () => this.createEntry(true)),
        button('apps.files.linux.newFile', 'apps.files.linux.createFile', () => this.createEntry(false)),
        button('common.refresh', 'apps.files.linux.refreshFolder', () => this.render())
      );
      this.pathInput = createEl('input', {
        className: 'input',
        value: this.currentPath,
        'aria-label': _t('apps.files.linux.pathAria'),
        style: 'flex:1;min-width:80px;'
      });
      this.pathInput.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        this.navigate(this.pathInput.value);
      }, { signal: this.controller.signal });
      this.searchInput = createEl('input', {
        className: 'input',
        placeholder: _t('apps.files.linux.searchThisFolder'),
        'aria-label': _t('apps.files.toolbar.searchAria'),
        style: 'width:180px;'
      });
      this.searchInput.addEventListener('input', () => this.render(), { signal: this.controller.signal });
      toolbar.append(this.pathInput, this.searchInput);

      this.list = createEl('div', {
        role: 'listbox',
        'aria-label': _t('apps.files.linux.listAria'),
        tabIndex: 0,
        style: 'flex:1;min-height:0;overflow:auto;padding:8px;'
      });
      this.status = createEl('div', {
        role: 'status',
        style: 'padding:5px 10px;border-top:1px solid var(--border-subtle);color:var(--text-muted);font-size:11px;'
      });
      // Windows-Explorer body row: quick-access sidebar (the system file
      // dialog's class set, reused verbatim) + the file listing.
      this.sidebar = createEl('nav', {
        className: 'system-file-dialog-sidebar',
        'aria-label': _t('apps.sysdialog.quickAccess'),
        style: 'flex:0 0 auto;min-height:0;',
      });
      const bodyRow = createEl('div', { style: 'flex:1;min-height:0;display:flex;align-items:stretch;overflow:hidden;' });
      bodyRow.append(this.sidebar, this.list);
      root.append(toolbar, bodyRow, this.status);
      this.content.appendChild(root);
      this.buildQuickAccess();

      this.list.addEventListener('contextmenu', event => {
        const row = event.target.closest('[data-path]');
        event.preventDefault();
        if (!row || !this.list.contains(row)) {
          ContextMenu.show(event.clientX, event.clientY, [
            { label: _t('apps.files.linux.newFolder'), action: () => this.createEntry(true) },
            { label: _t('apps.files.linux.newFile'), action: () => this.createEntry(false) },
            { label: _t('apps.files.contextMenu.paste'), disabled: !this.clipboard, action: () => this.pasteClipboard() },
            { label: _t('common.refresh'), action: () => this.render() }
          ]);
          return;
        }
        if (!this.selectedPaths.has(row.dataset.path)) {
          this.selectedPaths = new Set([row.dataset.path]);
          this.updateSelection();
        }
        this.selectedPath = row.dataset.path;
        this.showContextMenu(event, row._entry);
      }, { signal: this.controller.signal });
      this.list.addEventListener('dblclick', event => {
        const row = event.target.closest('[data-path]');
        if (row?._entry) void this.openEntry(row._entry);
      }, { signal: this.controller.signal });
      this.list.addEventListener('click', event => {
        const row = event.target.closest('[data-path]');
        if (!row || !this.list.contains(row)) return;
        const path = row.dataset.path;
        if (event.ctrlKey || event.metaKey) {
          if (this.selectedPaths.has(path)) this.selectedPaths.delete(path);
          else this.selectedPaths.add(path);
        } else {
          this.selectedPaths = new Set([path]);
        }
        this.selectedPath = this.selectedPaths.has(path) ? path : null;
        this.updateSelection();
      }, { signal: this.controller.signal });
      this.list.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey) {
          const key = event.key.toLowerCase();
          if (key === 'c' || key === 'x') {
            event.preventDefault();
            this.copyOrMoveSelection(key === 'x' ? 'cut' : 'copy');
          } else if (key === 'v') {
            event.preventDefault();
            this.pasteClipboard();
          }
        }
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a') return;
        event.preventDefault();
        this.selectedPaths = new Set(
          [...this.list.querySelectorAll('[data-path]')].map(row => row.dataset.path)
        );
        this.selectedPath = null;
        this.updateSelection();
      }, { signal: this.controller.signal });
      this.wireLocaleListener();
      this.render();
    }

    updateSelection() {
      for (const row of this.list.querySelectorAll('[data-path]')) {
        const selected = this.selectedPaths.has(row.dataset.path);
        row.setAttribute('aria-selected', String(selected));
        row.style.background = selected ? 'var(--accent-muted)' : 'transparent';
        row.style.userSelect = 'none';
      }
    }

    async navigate(target) {
      try {
        const nextPath = this.assertBrowsablePath(this.path.resolve(this.currentPath, target || '.'));
        const stat = await this.fs.stat(nextPath);
        if (!stat.isDirectory()) throw new Error(_t('apps.files.linux.notAFolder'));
        this.currentPath = nextPath;
        this.state._linuxPath = nextPath;
        this.pathInput.value = nextPath;
        this.searchInput.value = '';
        this.selectedPath = null;
        this.selectedPaths.clear();
        await this.render();
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.cannotOpenFolder'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    goUp() {
      const parent = this.path.dirname(this.currentPath);
      if (parent !== this.currentPath) this.navigate(parent);
    }

    async render() {
      const version = ++this.renderVersion;
      this.pathInput.value = this.currentPath;
      this.updateSidebarActive();
      this.list.replaceChildren(createEl('div', {
        textContent: _t('apps.files.linux.loading'),
        style: 'padding:12px;color:var(--text-muted);'
      }));
      try {
        this.assertBrowsablePath(this.currentPath);
        const entries = await this.fs.readdir(this.currentPath, { withFileTypes: true });
        if (version !== this.renderVersion) return;
        const query = this.searchInput.value.trim().toLocaleLowerCase();
        const rows = await Promise.all(entries
          .filter(entry => !query || entry.name.toLocaleLowerCase().includes(query))
          .filter(entry => !this.isOtherAccountPath(this.path.join(this.currentPath, entry.name)))
          .map(async entry => {
            if (entry.isSymbolicLink?.()) return null;
            const fullPath = this.path.join(this.currentPath, entry.name);
            this.assertBrowsablePath(fullPath);
            // A dead FUSE mount (/mnt/hgfs with shared folders off) lists fine
            // but lstat()s with EIO. Keep the row instead of failing the folder.
            let stat = null;
            try {
              stat = await this.fs.lstat(fullPath);
            } catch (error) {
              if (error.code !== 'EIO' && error.code !== 'ENOTCONN') throw error;
            }
            return {
              name: entry.name,
              path: fullPath,
              isDirectory: entry.isDirectory(),
              isFile: entry.isFile(),
              isSymlink: entry.isSymbolicLink(),
              unavailable: stat === null,
              executable: stat !== null && entry.isFile() && (stat.mode & 0o111) !== 0
                && !/\.(?:mp3|mp4|m4a|ogg|wav|flac|aac|opus|weba|webm|jpg|jpeg|png|gif|webp|bmp|svg|avif|tif|tiff)$/i.test(entry.name),
              size: stat?.size ?? 0,
              modified: stat ? stat.mtime.toLocaleString() : _t('apps.files.linux.unavailable')
            };
          }))
          .then(items => items.filter(Boolean));
        if (version !== this.renderVersion) return;
        rows.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
        const fragment = document.createDocumentFragment();
        for (const entry of rows) {
          const row = createEl('button', {
            type: 'button',
            role: 'option',
            'data-path': entry.path,
            'aria-selected': String(this.selectedPaths.has(entry.path)),
            style: `width:100%;display:grid;grid-template-columns:minmax(0,1fr) 100px 170px;gap:10px;text-align:start;padding:8px;border:0;border-radius:6px;background:${this.selectedPaths.has(entry.path) ? 'var(--accent-muted)' : 'transparent'};color:inherit;cursor:pointer;user-select:none;`
          });
          row._entry = entry;
          row.append(
            createEl('span', { textContent: `${entry.isDirectory ? '📁' : isNovaPackage(entry.name) ? '📦' : entry.executable ? '⚙' : '📄'}  ${entry.name}` }),
            createEl('span', { textContent: linuxFileTypeLabel(entry), style: 'color:var(--text-secondary);' }),
            createEl('span', { textContent: entry.modified, style: 'color:var(--text-muted);font-size:11px;' })
          );
          fragment.appendChild(row);
        }
        this.list.replaceChildren(fragment);
        if (!rows.length) this.list.appendChild(createEl('div', {
          textContent: _t('apps.files.linux.folderEmpty'),
          style: 'padding:16px;color:var(--text-muted);'
        }));
        this.status.textContent = rows.length === 1
          ? _t('apps.files.status.linuxItemOne', { count: rows.length, path: this.currentPath })
          : _t('apps.files.status.linuxItems', { count: rows.length, path: this.currentPath });
      } catch (error) {
        if (version !== this.renderVersion) return;
        this.list.replaceChildren(createEl('div', {
          textContent: _t('apps.files.linux.cannotReadFolder', { message: fsErrorMessage(error) }),
          style: 'padding:16px;color:var(--text-danger);'
        }));
        this.status.textContent = this.currentPath;
      }
    }

    // Targeted re-label pass for the toolbar chrome mount() bakes once in
    // the active language. Pure text/attribute writes — no listeners, no
    // DOM rebuild — so the pass is idempotent and never disturbs the path
    // bar or search input. render() covers the list and status bar.
    relabelChrome() {
      for (const { el, labelKey, titleKey } of this.chromeButtons) {
        el.textContent = _t(labelKey);
        el.title = _t(titleKey);
        el.setAttribute('aria-label', _t(titleKey));
      }
      this.pathInput.setAttribute('aria-label', _t('apps.files.linux.pathAria'));
      this.searchInput.placeholder = _t('apps.files.linux.searchThisFolder');
      this.searchInput.setAttribute('aria-label', _t('apps.files.toolbar.searchAria'));
      this.list.setAttribute('aria-label', _t('apps.files.linux.listAria'));
      // The sidebar carries localized chrome (Quick access header, Home) —
      // a rebuild re-reads them through the live catalogue.
      try { if (this.sidebar) this.buildQuickAccess(); } catch (_) { /* cosmetic */ }
    }

    // Quick-access sidebar (Windows Explorer / sysdialog design): Home plus
    // the common folders that exist under the account root, with the active
    // location highlighted. Folder names stay literal — they are the on-disk
    // artifact names, matching the system dialog's convention.
    buildQuickAccess() {
      const fsSync = require('fs');
      this.sidebar.replaceChildren();
      this.sideTargets = [];
      const header = createEl('div', { className: 'system-file-dialog-side-header', textContent: _t('apps.sysdialog.quickAccess') });
      this.sidebar.appendChild(header);
      const push = (label, target, icon, pinned = false) => {
        const btn = createEl('button', {
          type: 'button',
          className: 'system-file-dialog-side-item',
          'aria-label': label,
          'aria-current': 'false',
        });
        const iconWrap = createEl('span', { className: 'system-file-dialog-side-icon' });
        iconWrap.innerHTML = svgIcon(icon, 16);
        const nameEl = createEl('span', { className: 'system-file-dialog-side-name', textContent: label });
        btn.append(iconWrap, nameEl);
        btn.addEventListener('click', () => {
          if (this.path.resolve(target) === this.path.resolve(this.currentPath)) return;
          this.navigate(target);
        }, { signal: this.controller.signal });
        if (pinned) {
          btn.addEventListener('contextmenu', event => {
            event.preventDefault();
            event.stopPropagation();
            ContextMenu.show(event.clientX, event.clientY, [{
              label: _t('apps.files.contextMenu.unpinFromQuickAccess'),
              action: () => this.setPinnedHostPath(target, false),
            }]);
          }, { signal: this.controller.signal });
        }
        this.sidebar.appendChild(btn);
        this.sideTargets.push({ el: btn, target: this.path.resolve(target) });
      };
      push(_t('apps.sysdialog.home'), this.homePath, 'folder-open');
      const QUICK = [['Desktop', 'monitor'], ['Documents', 'file-text'], ['Downloads', 'download'], ['Pictures', 'image'], ['Music', 'music']];
      for (const [folder, icon] of QUICK) {
        const target = this.path.join(this.homePath, folder);
        try {
          if (!fsSync.statSync(target).isDirectory()) continue;
        } catch (_) { continue; }
        push(folder, target, icon);
      }
      const quickPaths = new Set(this.sideTargets.map(item => item.target));
      const pinnedPaths = this.pinnedHostPaths.filter(target => {
        try {
          return this.path.isAbsolute(target) &&
            (this.isUserPath(target) || this.isSharedPath(target)) &&
            this.fsSync.statSync(target).isDirectory()
            && !quickPaths.has(this.path.resolve(target));
        } catch { return false; }
      });
      if (pinnedPaths.length) {
        this.sidebar.appendChild(createEl('div', {
          className: 'system-file-dialog-side-header',
          textContent: _t('apps.sysdialog.pinned'),
        }));
        for (const target of pinnedPaths) {
          push(this.path.basename(target) || target, target, 'folder', true);
        }
      }
      let mountedVolumes = [];
      try {
        mountedVolumes = window.SystemDialogs?.getMountedVolumes?.() || [];
      } catch (error) {
        console.error('[Files] Could not enumerate mounted volumes:', error);
      }
      const mountedPaths = new Set();
      const uniqueMounts = mountedVolumes.filter(volume => {
        const target = this.path.resolve(volume.path);
        if (this.isOtherAccountPath(target)) return false;
        if (quickPaths.has(target) || pinnedPaths.some(pin => this.path.resolve(pin) === target) || mountedPaths.has(target)) return false;
        mountedPaths.add(target);
        return true;
      });
      this.sidebar.appendChild(createEl('div', {
        className: 'system-file-dialog-side-header',
        textContent: _t('apps.sysdialog.mounts'),
      }));
      for (const volume of uniqueMounts) push(volume.label, volume.path, 'hard-drive');
      this.updateSidebarActive();
    }

    persistQuickAccess() {
      const bag = FilesApp.readViewBag() || {};
      return FilesApp.writeViewBag({ ...bag, pinnedHostPaths: [...this.pinnedHostPaths] });
    }

    setPinnedHostPath(target, pinned) {
      const normalized = this.path.resolve(target);
      if (pinned) {
        try {
          this.assertBrowsablePath(normalized);
          if (!this.fsSync.statSync(normalized).isDirectory()) throw new Error(_t('apps.files.notifications.quickAccessNotFolder'));
        } catch (error) {
          Notify.show({
            title: _t('apps.files.notifications.quickAccessFailed'),
            body: fsErrorMessage(error),
            type: 'error',
            appName: 'Files',
          });
          return;
        }
      }
      const next = pinned
        ? [...new Set([...this.pinnedHostPaths.map(path => this.path.resolve(path)), normalized])]
        : this.pinnedHostPaths.filter(path => this.path.resolve(path) !== normalized);
      const previous = this.pinnedHostPaths;
      this.pinnedHostPaths = next;
      this.hostQuickAccessEdited = true;
      if (!this.persistQuickAccess()) {
        this.pinnedHostPaths = previous;
        this.hostQuickAccessEdited = false;
        Notify.show({
          title: _t('apps.files.notifications.quickAccessFailed'),
          body: _t('apps.files.notifications.quickAccessNotSaved'),
          type: 'error',
          appName: 'Files',
        });
        return;
      }
      this.buildQuickAccess();
    }

    updateSidebarActive() {
      const current = this.path.resolve(this.currentPath);
      for (const { el, target } of this.sideTargets || []) {
        const on = target === current;
        el.classList.toggle('active', on);
        el.setAttribute('aria-current', on ? 'true' : 'false');
      }
    }

    // Live re-localisation — rebuild this window's UI when the OS language
    // changes, so an already-open Files window follows the switch in real
    // time. render() re-reads the directory from disk (its renderVersion
    // guard makes overlapping calls safe) and attaches no listeners — rows
    // are rebuilt under the delegated parents — so the call is idempotent.
    wireLocaleListener() {
      const localeHandler = () => {
        try {
          window.NovaI18n?.applyStaticDom?.(this.content);
          this.relabelChrome();
          // render() resets the path bar to the current directory; snapshot
          // any in-progress edit first so user input survives the switch.
          const pathEdit = this.pathInput.value;
          this.render();
          this.pathInput.value = pathEdit;
        } catch (error) {
          console.warn('[Files] Language change re-render failed:', error);
        }
      };
      typeof OS !== 'undefined' && OS.events?.on?.('languageChanged', localeHandler);
      this.state.cleanups.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));
    }

    hostFileNode(entry) {
      const fileId = entry.path;
      const existing = FS?.files?.get?.(fileId);
      if (existing) return existing;

      const file = {
        id: fileId,
        name: entry.name,
        type: 'file',
        parentId: this.path.dirname(fileId),
        content: null,
        mimeType: detectMimeFromName(entry.name),
        modified: Date.now(),
      };
      FS?.files?.set?.(fileId, file);
      FS?._indexFile?.(file);
      return file;
    }

    async openEntry(entry) {
      if (entry.isDirectory) {
        await this.navigate(entry.path);
      } else if (isNovaPackage(entry.name)) {
        // Checked before the executable branch: these files often carry the
        // exec bit, and double-clicking one must never spawn it as a program.
        this.installPackage(entry.path);
      } else if (isHtmlFile(entry)) {
        try {
          const { pathToFileURL } = require('url');
          const opened = WM.createWindow('com.nbosp.browser', {
            url: pathToFileURL(entry.path).href,
          });
          if (!opened) throw new Error('Browser could not be opened.');
        } catch (error) {
          Notify.show({ title: _t('apps.files.notifications.cannotOpenFile'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
        }
      } else if (entry.name.toLowerCase().endsWith('.iso')) {
        await this.browseIso(entry.path);
      } else if (entry.executable) {
        await this.runExecutable(entry.path);
      } else if (/\.(?:txt|md|json|js|mjs|c|h|css|log|conf|ini|sh)$/i.test(entry.name)) {
        try {
          const text = await this.fs.readFile(entry.path, 'utf8');
          const win = WM.createWindow('com.nbosp.textedit', {
            path: entry.path,
            initialContent: text,
          });
          if (!win) throw new Error(_t('apps.files.linux.textEditFailed'));
        } catch (error) {
          console.error('[Files] text file open failed:', error);
          Notify.show({ title: _t('apps.files.notifications.cannotOpenFile'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
        }
      } else if (/\.(?:mp3|mp4|m4a|ogg|wav|flac|aac|opus|weba|webm|jpg|jpeg|png|gif|webp|bmp|svg|avif|tif|tiff)$/i.test(entry.name)) {
        let file = FS.files.get(entry.path);
        if (!file) {
          file = {
            id: entry.path,
            name: entry.name,
            type: 'file',
            parentId: this.path.dirname(entry.path),
            content: null,
            mimeType: detectMimeFromName(entry.name),
            modified: Date.now(),
          };
          FS.files.set(file.id, file);
          FS._indexFile?.(file);
        } else if (!file.mimeType || file.mimeType === 'application/octet-stream' ||
            /\.(?:mp3|mp4|m4a|ogg|wav|flac|aac|opus|weba|webm|jpg|jpeg|png|gif|webp|bmp|svg|avif|tif|tiff)$/i.test(entry.name)) {
          file.mimeType = detectMimeFromName(entry.name);
        }
        openFile(file);
      } else {
        await this.previewFile(entry.path);
      }
    }

    showContextMenu(event, entry) {
      const items = [];
      if (entry.isDirectory) {
        items.push(
          { label: _t('apps.files.linux.openFolder'), action: () => this.navigate(entry.path) },
          { label: _t('apps.files.linux.pasteIntoFolder'), disabled: !this.clipboard, action: () => this.pasteClipboard(entry.path) }
        );
        items.push({
          label: _t(this.pinnedHostPaths.some(path => this.path.resolve(path) === this.path.resolve(entry.path))
            ? 'apps.files.contextMenu.unpinFromQuickAccess'
            : 'apps.files.contextMenu.pinToQuickAccess'),
          action: () => this.setPinnedHostPath(entry.path, !this.pinnedHostPaths.some(path => this.path.resolve(path) === this.path.resolve(entry.path))),
        });
      } else {
        items.push({ label: _t('common.open'), action: () => this.openEntry(entry) });
        if (isNovaPackage(entry.name)) {
          items.push({ label: _t('apps.files.linux.install'), disabled: entry.unavailable, action: () => this.installPackage(entry.path) });
        }
        if (entry.name.toLowerCase().endsWith('.iso')) {
          items.push({ label: _t('apps.files.linux.browseIso'), action: () => this.browseIso(entry.path) });
        }
        if (entry.executable) {
          items.push({
            label: _t('apps.files.linux.runLinuxExecutable'),
            action: () => this.runExecutable(entry.path)
          });
        }
        if (/\.sh$/i.test(entry.name)) {
          items.push({
            label: _t('apps.files.linux.runInTerminal'),
            disabled: entry.unavailable,
            action: () => WM.createWindow('com.nbosp.terminal', { runScriptPath: entry.path }),
          });
        }
        items.push(
          {
            label: _t('apps.files.contextMenu.editInTextEditor'),
            action: () => WM.createWindow('com.nbosp.textedit', { path: entry.path }),
          },
          {
            label: _t('apps.files.contextMenu.openWith'),
            disabled: entry.unavailable,
            action: () => window.showOpenWithDialog(this.hostFileNode(entry)),
          }
        );
      }
      if (!entry.isDirectory && /\.zip$/i.test(entry.name)) {
        items.push({ label: _t('apps.files.linux.extract'), disabled: entry.unavailable, action: () => this.extractZip(entry.path) });
      }
      items.push({ separator: true });
      if (!entry.unavailable) {
        items.push(
          { label: _t('apps.files.contextMenu.copy'), shortcut: 'Ctrl+C', action: () => this.copyOrMove(entry, 'copy') },
          { label: _t('apps.files.contextMenu.move'), shortcut: 'Ctrl+X', action: () => this.copyOrMove(entry, 'cut') }
        );
        items.push({ separator: true });
      }
      items.push(
        { label: _t('apps.files.linux.copyAsPath'), action: () => this.copyAsPath(entry) },
        { label: _t('apps.files.linux.compressToZip'), disabled: entry.unavailable, action: () => this.compressToZip(entry) }
      );
      items.push({ separator: true });
      items.push(
        { label: _t('common.rename'), action: () => this.renameEntry(entry) },
        { label: _t('apps.files.contextMenu.delete'), danger: true, action: () => this.deleteEntry(entry) }
      );
      ContextMenu.show(event.clientX, event.clientY, items);
    }

    async createEntry(isDirectory) {
      if (this.guardWrite()) return;
      try { this.assertWritablePath(this.currentPath); } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.createFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
        return;
      }
      const name = await showPrompt(isDirectory ? _t('apps.files.linux.newFolder') : _t('apps.files.linux.newFile'), isDirectory ? 'New folder' : 'untitled.txt');
      if (!name || !isValidFileName(name)) return;
      const target = this.path.join(this.currentPath, name);
      try {
        this.assertWritablePath(target);
        if (this.isManagedPath(this.currentPath) &&
            (isDirectory ? typeof FS?.createFolder === 'function' : typeof FS?.createFile === 'function')) {
          if (isDirectory) {
            try {
              await this.fs.lstat(target);
              const error = new Error(_t('apps.files.linux.nameExists'));
              error.code = 'EEXIST';
              throw error;
            } catch (error) {
              if (error.code !== 'ENOENT') throw error;
            }
          }
          if (isDirectory) await FS.createFolder(this.currentPath, name);
          else await FS.createFile(this.currentPath, name, '');
        } else {
          await this.assertQuotaForPath(target);
          if (isDirectory) await this.fs.mkdir(target);
          else await this.fs.writeFile(target, '', { flag: 'wx' });
          if (this.isSharedPath(target)) FS?._noteSharedCreator?.(target);
        }
        await this.render();
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.createFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    async previewFile(filePath) {
      try {
        this.assertBrowsablePath(filePath);
        const stat = await this.fs.stat(filePath);
        if (stat.size > 256 * 1024) throw new Error(_t('apps.files.linux.previewTooLarge'));
        const data = await this.fs.readFile(filePath);
        if (data.includes(0)) throw new Error(_t('apps.files.linux.binaryPreview'));
        await showModal(this.path.basename(filePath), data.toString('utf8'), [{ label: _t('common.close'), primary: true }]);
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.cannotPreview'), body: fsErrorMessage(error), type: 'warning', appName: 'Files' });
      }
    }

    async installPackage(filePath) {
      const MAX_PACKAGE_BYTES = 32 * 1024 * 1024;
      const appManagerId = 'com.nbosp.appmanager';
      try {
        this.assertBrowsablePath(filePath);
        const stat = await this.fs.stat(filePath);
        if (!stat.isFile()) throw new Error(_t('apps.files.linux.onlyRegularFilesInstall'));
        if (stat.size > MAX_PACKAGE_BYTES) throw new Error(_t('apps.files.linux.packageTooLarge'));
        const data = await this.fs.readFile(filePath);
        // App Manager only accepts a lowercase ".novaapp" suffix.
        const name = this.path.basename(filePath).replace(/\.novaapp$/i, '.novaapp');
        const file = new File([data], name, { type: 'application/octet-stream' });
        // Bugfix: right-click Install on a .novaapp failed with
        // "ENOENT: open ''" — files built via `new File(...)` get path ''.
        // Re-attaching the absolute path used to be a plain assignment, but
        // NW.js ≥0.120 makes File#path a getter-only accessor, so that throws
        // ("Cannot set property path of #<File> which has only a getter") and
        // the whole install dies. Shadow the accessor with an own data
        // property instead; if shadowing is ever refused, the synthetic File
        // still carries the bytes and App Manager falls back to file.text().
        try {
          Object.defineProperty(file, 'path', { value: filePath, configurable: true });
        } catch (_) { /* rely on the file.text() fallback in processFile */ }

        // Same gate the window manager applies to a dropped file.
        if (window.Scanner) {
          const verdict = await window.Scanner.scan(file);
          if (!verdict.safe) {
            Notify.show({ title: _t('apps.files.notifications.fileBlocked'), body: verdict.reason, type: 'error', appName: 'Security' });
            return;
          }
        }

        // Hand off to App Manager so scanning, integrity and trust checks run
        // exactly as they do for a drop. Reuse its window if one is open.
        let managerWindow = [...(window.OS?.windows?.values() ?? [])].find(w => w.appId === appManagerId);
        managerWindow ??= WM.createWindow(appManagerId);
        if (!managerWindow) throw new Error(_t('apps.files.linux.managerUnavailable'));

        // App Manager's init() is async and only then exposes its install hook.
        const deadline = Date.now() + 8000;
        while (typeof managerWindow.content._novaAppProcessFile !== 'function') {
          if (Date.now() > deadline) throw new Error(_t('apps.files.linux.managerTimeout'));
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        await managerWindow.content._novaAppProcessFile(file);
      } catch (error) {
        console.error('[Files] package install failed:', error);
        Notify.show({ title: _t('apps.files.notifications.cannotInstallPackage'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    // Right-clicking inside a multi-selection acts on the whole selection.
    actionTargets(entry) {
      const paths = this.selectedPaths.has(entry.path) && this.selectedPaths.size > 1
        ? [...this.selectedPaths]
        : [entry.path];
      return paths.map(path => this.assertBrowsablePath(path));
    }

    copyOrMove(entry, type) {
      this.clipboard = { type, paths: this.actionTargets(entry) };
      Notify.show({
        title: type === 'copy' ? _t('apps.files.notifications.copied') : _t('apps.files.notifications.readyToMove'),
        body: this.clipboard.paths.length === 1
          ? this.path.basename(this.clipboard.paths[0])
          : _t('apps.files.notifications.itemsCount', { count: this.clipboard.paths.length }),
        type: 'info',
        appName: 'Files'
      });
    }

    copyOrMoveSelection(type) {
      const paths = [...this.selectedPaths];
      if (!paths.length && this.selectedPath) paths.push(this.selectedPath);
      if (!paths.length) return;
      this.clipboard = { type, paths };
      Notify.show({
        title: type === 'copy' ? _t('apps.files.notifications.copied') : _t('apps.files.notifications.readyToMove'),
        body: paths.length === 1 ? this.path.basename(paths[0]) : _t('apps.files.notifications.itemsCount', { count: paths.length }),
        type: 'info',
        appName: 'Files'
      });
    }

    async pasteClipboard(destinationPath = this.currentPath) {
      if (this.guardWrite()) return;
      if (isPasteDisabled()) {
        notifyBlocked(_t('apps.files.notifications.pasteDisabled'));
        return;
      }
      const clip = this.clipboard;
      if (!clip?.paths?.length) return;
      try {
        this.assertBrowsablePath(destinationPath);
        this.assertWritablePath(destinationPath);
        for (const source of clip.paths) {
          this.assertBrowsablePath(source);
          const stat = await this.fs.lstat(source);
          if (stat.isDirectory()) {
            this.assertNoOtherAccountDescendants(source);
            const relative = this.path.relative(source, destinationPath);
            if (relative && !relative.startsWith('..' + this.path.sep) &&
                relative !== '..' && !this.path.isAbsolute(relative)) {
              throw new Error(_t('apps.files.linux.folderIntoItself'));
            }
          }
          if (clip.type === 'cut') this.assertWritablePath(source);
          if (clip.type === 'cut' && this.path.dirname(source) === destinationPath) continue;

          if (this.isManagedPath(source)) FS?.assertSharedWriteAllowed?.(source);
          const name = this.path.basename(source);
          const dot = name.lastIndexOf('.');
          const hasExtension = !stat.isDirectory() && dot > 0;
          const destination = await this.uniquePath(
            destinationPath,
            hasExtension ? name.slice(0, dot) : name,
            hasExtension ? name.slice(dot) : ''
          );
          let handledByFs = false;
          if (this.isManagedPath(source) && this.isManagedPath(destinationPath) &&
              typeof FS?.pasteInto === 'function') {
            const sourceNode = FS.files?.get?.(source) || FS.getByPath?.(source);
            const destinationNode = FS.files?.get?.(destinationPath) || FS.getByPath?.(destinationPath);
            if (sourceNode && destinationNode) {
              const result = await FS.pasteInto({ fileId: source, type: clip.type }, destinationPath);
              if (!result) throw new Error(_t('apps.files.notifications.pasteFailed'));
              handledByFs = true;
            }
          }
          if (!handledByFs && clip.type === 'cut') {
            if (this.isUserPath(destinationPath) && !this.isUserPath(source)) {
              await this.assertQuotaForPath(destinationPath, await this.pathSizeBytes(source));
            }
            await this.fs.rename(source, destination);
            if (this.isSharedPath(source) && !this.isSharedPath(destination)) {
              FS?._forgetSharedCreator?.(source);
            }
            if (this.isSharedPath(destination)) FS?._noteSharedCreator?.(destination);
          } else if (!handledByFs) {
            if (this.isUserPath(destinationPath)) {
              await this.assertQuotaForPath(destinationPath, await this.pathSizeBytes(source));
            }
            await this.fs.cp(source, destination, { recursive: true, errorOnExist: true });
            if (this.isSharedPath(destination)) FS?._noteSharedCreator?.(destination);
          }
        }
        if (clip.type === 'cut') this.clipboard = null;
        if (destinationPath === this.currentPath) await this.render();
      } catch (error) {
        console.error('[Files] paste failed:', error);
        Notify.show({ title: _t('apps.files.notifications.pasteFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    async copyAsPath(entry) {
      const paths = this.actionTargets(entry);
      try {
        await navigator.clipboard.writeText(paths.join('\n'));
        Notify.show({
          title: _t('apps.files.notifications.copiedAsPath'),
          body: paths.length === 1 ? paths[0] : _t('apps.files.notifications.pathsCount', { count: paths.length }),
          type: 'info',
          appName: 'Files'
        });
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.couldNotCopyPath'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    // First free name next to the originals: "a.zip", "a (2).zip", ...
    async uniquePath(dir, stem, ext) {
      const original = this.path.join(dir, `${stem}${ext}`);
      try {
        await this.fs.lstat(original);
      } catch (error) {
        if (error.code === 'ENOENT') return original;
        throw error;
      }
      for (let n = 1; n < 1000; n++) {
        const candidate = this.path.join(dir, `${stem} (${n})${ext}`);
        try {
          await this.fs.lstat(candidate);
        } catch (error) {
          if (error.code === 'ENOENT') return candidate;
          throw error;
        }
      }
      throw new Error(_t('apps.files.linux.tooManyNamed', { name: stem }));
    }

    runBsdtar(args) {
      return new Promise((resolve, reject) => {
        this.childProcess.execFile('/usr/bin/bsdtar', args, {
          timeout: 10 * 60 * 1000,
          maxBuffer: 2 * 1024 * 1024
        }, (error, stdout, stderr) => {
          if (error) reject(new Error(String(stderr || '').trim() || fsErrorMessage(error)));
          else resolve();
        });
      });
    }

    async compressToZip(entry) {
      if (this.guardWrite()) return;
      const paths = this.actionTargets(entry);
      const dir = this.path.dirname(paths[0]);
      const names = paths.map(p => this.path.basename(p));
      let target = null;
      try {
        for (const source of paths) {
          if ((await this.fs.lstat(source)).isDirectory()) this.assertNoOtherAccountDescendants(source);
        }
        target = await this.uniquePath(dir, names.length === 1 ? names[0] : 'Archive', '.zip');
        this.assertWritablePath(target);
        // "./" keeps a name that starts with "-" from being read as an option.
        await this.runBsdtar(['--format', 'zip', '-cf', target, '-C', dir, ...names.map(name => `./${name}`)]);
        await this.assertQuotaForPath(target);
        if (this.isSharedPath(target)) FS?._noteSharedCreator?.(target);
        await this.render();
        Notify.show({ title: _t('apps.files.notifications.compressed'), body: this.path.basename(target), type: 'success', appName: 'Files' });
      } catch (error) {
        if (target) await this.fs.rm(target, { force: true }).catch(() => {});
        console.error('[Files] compress failed:', error);
        Notify.show({ title: _t('apps.files.notifications.compressFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    async extractZip(zipPath) {
      if (this.guardWrite()) return;
      this.assertBrowsablePath(zipPath);
      const dir = this.path.dirname(zipPath);
      let dest = null;
      try {
        // Always into a new folder, never straight into the current one.
        dest = await this.uniquePath(dir, this.path.basename(zipPath).replace(/\.zip$/i, ''), '');
        this.assertWritablePath(dest);
        await this.fs.mkdir(dest);
        await this.runBsdtar(['-xf', zipPath, '-C', dest]);
        await this.assertQuotaForPath(dest);
        if (this.isSharedPath(dest)) FS?._noteSharedCreator?.(dest);
        await this.render();
        Notify.show({ title: _t('apps.files.notifications.extracted'), body: this.path.basename(dest), type: 'success', appName: 'Files' });
      } catch (error) {
        // dest was created by this call, so it only ever holds a partial extract.
        if (dest) await this.fs.rm(dest, { recursive: true, force: true }).catch(() => {});
        console.error('[Files] extract failed:', error);
        Notify.show({ title: _t('apps.files.notifications.extractFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    async browseIso(filePath) {
      try {
        this.assertBrowsablePath(filePath);
        const output = await new Promise((resolve, reject) => {
          this.childProcess.execFile('/usr/bin/bsdtar', ['-tf', '--', filePath], {
            timeout: 15000,
            maxBuffer: 2 * 1024 * 1024
          }, (error, stdout) => error ? reject(error) : resolve(stdout));
        });
        const listing = output.split('\n').filter(Boolean).slice(0, 2000);
        if (output.split('\n').filter(Boolean).length > listing.length) listing.push(_t('apps.files.linux.listingTruncated'));
        await showModal(_t('apps.files.linux.isoContentsTitle', { name: this.path.basename(filePath) }), listing.join('\n') || _t('apps.files.linux.emptyImage'), [
          { label: _t('common.close'), primary: true }
        ]);
      } catch (error) {
        console.error('[Files] ISO listing failed:', error);
        Notify.show({ title: _t('apps.files.notifications.couldNotReadIso'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    async runExecutable(filePath) {
      try {
        this.assertBrowsablePath(filePath);
        const stat = await this.fs.stat(filePath);
        if (!stat.isFile()) throw new Error(_t('apps.files.linux.onlyRegularFilesRun'));
        await this.fs.access(filePath, this.fsConstants.X_OK);
        const confirmed = await showModal(
          _t('apps.files.linux.runLinuxExecutableConfirm'),
          _t('apps.files.linux.runExecutableBody', { path: filePath }),
          [{ label: _t('common.cancel') }, { label: _t('apps.files.linux.run'), primary: true, value: 'run' }]
        );
        if (confirmed !== 'run') return;
        const child = this.childProcess.spawn(filePath, [], {
          cwd: this.path.dirname(filePath),
          env: process.env,
          detached: true,
          stdio: 'ignore'
        });
        child.once('error', error => {
          console.error('[Files] executable launch failed:', error);
          Notify.show({ title: _t('apps.files.notifications.couldNotRunProgram'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
        });
        child.unref();
        Notify.show({ title: _t('apps.files.notifications.programStarted'), body: this.path.basename(filePath), type: 'success', appName: 'Files' });
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.cannotRunProgram'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    async renameEntry(entry) {
      if (this.guardWrite()) return;
      try {
        this.assertWritablePath(entry.path);
        if (this.isProtectedSystemPath(entry.path)) throw new Error('This NovaByte system file is protected from filesystem changes.');
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.renameFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
        return;
      }
      const name = await showPrompt(_t('common.rename'), entry.name);
      if (!name || name === entry.name || name === '.' || name === '..' || /[\\/]/.test(name)) return;
      try {
        const target = this.path.join(this.currentPath, name);
        this.assertWritablePath(target);
        if (this.isProtectedSystemPath(target)) throw new Error('This NovaByte system file is protected from filesystem changes.');
        try {
          await this.fs.lstat(target);
          throw new Error(_t('apps.files.linux.nameExists'));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        if (this.isManagedPath(entry.path) && this.isManagedPath(target) &&
            typeof FS?.rename === 'function') {
          await FS.rename(entry.path, name);
        } else {
          if (this.isManagedPath(entry.path)) FS?.assertSharedWriteAllowed?.(entry.path);
          await this.fs.rename(entry.path, target);
          if (this.isSharedPath(entry.path)) FS?._forgetSharedCreator?.(entry.path);
          if (this.isSharedPath(target)) FS?._noteSharedCreator?.(target);
        }
        await this.render();
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.renameFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }

    async deleteEntry(entry) {
      if (this.guardWrite()) return;
      let targets;
      try {
        targets = this.actionTargets(entry).map(target => this.assertWritablePath(target));
        if (targets.some(target => this.isProtectedSystemPath(target))) {
          throw new Error('This NovaByte system file is protected from filesystem changes.');
        }
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.deleteFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
        return;
      }
      const confirmed = await showModal(
        _t('apps.files.dialogs.deleteItemTitle'),
        targets.length === 1
          ? _t('apps.files.dialogs.deleteItemBody', { name: entry.name })
          : _t('apps.files.notifications.itemsCount', { count: targets.length }),
        [{ label: _t('common.cancel') }, { label: _t('apps.files.contextMenu.delete'), danger: true, value: 'delete' }]
      );
      if (confirmed !== 'delete') return;
      try {
        for (const target of targets) {
          if (this.isManagedPath(target) && typeof FS?.permanentDelete === 'function') {
            await FS.permanentDelete(target);
          } else {
            if (this.isManagedPath(target)) FS?.assertSharedWriteAllowed?.(target);
            await this.fs.rm(target, { recursive: true });
            if (this.isSharedPath(target)) FS?._forgetSharedCreator?.(target);
          }
          this.selectedPaths.delete(target);
        }
        this.selectedPath = null;
        await this.render();
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.deleteFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
      }
    }
  }

  (window.__novaLink?.registerApp ?? registerApp)({
    id: 'com.nbosp.files',
    name: 'Files',
    version: '3.0.2',
    icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
    description: 'File Manager',
    defaultSize: [780, 520],
    minSize: [480, 340],
    async init(content, state, options = {}) {
      if (typeof process !== 'undefined' && process.platform === 'linux') {
        const app = new LinuxFilesApp(content, state, options);
        // Test/hook affordance for the Linux backend (mirrors App Manager's
        // content._novaAppProcessFile hook) — no other consumer.
        content._linuxFilesApp = app;
        app.mount();
        return;
      }
      const app = new FilesApp(content, state, options);
      app.mount();
    },
    _extMap: EXT_TO_MIME,
    async onDrop(file, state) {
      if (!file || typeof file.name !== 'string') {
        Notify.show({ title: _t('common.error'), body: _t('apps.files.notifications.invalidDrop'), type: 'error', appName: 'Files' });
        return;
      }
      if (isViewOnly()) {
        notifyBlocked(_t('apps.files.notifications.writeDisabled'));
        return;
      }
      if (window.Scanner) {
        let verdict;
        try {
          verdict = await window.Scanner.scan(file);
        } catch (err) {
          console.warn('[Files] Scanner error:', err);
          verdict = { safe: false, reason: _t('apps.files.notifications.couldNotVerify', { file: file.name }) };
        }
        if (!verdict.safe) {
          Notify.show({ title: _t('apps.files.notifications.fileBlocked'), body: verdict.reason, type: 'error', appName: 'Security' });
          return;
        }
      }
      if (typeof process !== 'undefined' && process.platform === 'linux') {
        try {
          if (!isValidFileName(file.name)) throw new Error(_t('apps.files.linux.invalidDropName'));
          const fs = require('fs').promises;
          const path = require('path');
          const home = typeof FS !== 'undefined' && typeof FS.rootId === 'string'
            ? FS.rootId
            : require('os').homedir();
          const parent = path.resolve(state?._linuxPath || home);
          const destination = path.resolve(parent, file.name);
          const bytes = Buffer.from(await file.arrayBuffer());
          const mime = file.type || this._extMap[file.name.split('.').pop()?.toLowerCase()] || 'application/octet-stream';
          const managed = isPathWithin(path, home, parent) ||
            isPathWithin(path, FS?.specialFolders?.shared, parent);
          if (managed && typeof FS?.createFile === 'function') {
            await FS.createFile(parent, file.name, bytes, mime);
          } else {
            if (isPathWithin(path, home, parent)) {
              await FS?.assertStorageQuota?.(bytes.length);
            }
            await fs.writeFile(destination, bytes, { flag: 'wx' });
            if (isPathWithin(path, FS?.specialFolders?.shared, parent)) {
              FS?._noteSharedCreator?.(destination);
            }
          }
          Notify.show({ title: _t('apps.files.notifications.fileAdded'), body: file.name, type: 'success', appName: 'Files' });
        } catch (err) {
          console.error('[Files] Linux file drop failed:', err);
          Notify.show({ title: _t('common.error'), body: fsErrorMessage(err) || _t('apps.files.notifications.failedToAdd'), type: 'error', appName: 'Files' });
        }
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let mime = file.type;
        if (!mime) {
          const ext = file.name.split('.').pop()?.toLowerCase();
          mime = (ext && this._extMap[ext]) || 'application/octet-stream';
        }
        const parentId = state?._nav?.cwd || FS.specialFolders?.desktop || FS.rootId;
        if (!isValidFileName(file.name)) throw new Error(_t('apps.files.notifications.thatNameInvalid'));
        const name = uniqueNameFor(parentId, file.name);
        await FS.createFile(parentId, name, bytes, mime);
        if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
        Notify.show({ title: _t('apps.files.notifications.fileAdded'), body: file.name, type: 'success', appName: 'Files' });
      } catch (err) {
        console.error('[Files] onDrop failed:', err);
        Notify.show({ title: _t('common.error'), body: _t('apps.files.notifications.failedToAdd'), type: 'error', appName: 'Files' });
      }
    },
  });
})();