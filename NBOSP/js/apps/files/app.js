// Files app for NovaByte OS. A file manager on the host filesystem: icon/list views,
// navigation history, context menus, drag-and-drop and keyboard shortcuts.
// Registered as the "files" app.

(() => {
  const MAX_NAV_HISTORY = 100;
  const SEARCH_DEBOUNCE_MS = 150;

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

  const LIST_HEADER_SORT_KEYS = ['name', 'size', 'type', 'modified'];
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

  // svgIcon returns markup, not an element: wrap it so a kit row, button
  // or chip can hold an icon next to its text.
  function iconEl(name, size = 14) {
    return createEl('span', { className: 'vault-icon', innerHTML: svgIcon(name, size), 'aria-hidden': 'true' });
  }

  // An icon-only kit button, named for assistive technology.
  function iconButton(name, label) {
    const button = createEl('nova-button', { title: label, 'aria-label': label });
    button.appendChild(iconEl(name));
    return button;
  }

  // A kit text field keeps its <input> inside and forwards only a fixed set
  // of attributes to it; a name or spellcheck reaches the input once the
  // field is in the document.
  function fieldAttr(field, name, value) {
    field.setAttribute(name, value);
    queueMicrotask(() => field.querySelector('input')?.setAttribute(name, value));
  }

  // Section caption and row of the quick-access sidebar.
  function sideHeader(text) {
    return createEl('div', { className: 'vault-side-header nova-caption', role: 'presentation', textContent: text });
  }

  function sideItem(label, icon) {
    const item = createEl('nova-list-item', { className: 'vault-side-item', 'aria-label': label, 'aria-current': 'false' });
    item.append(iconEl(icon), createEl('span', { className: 'vault-side-name', textContent: label }));
    return item;
  }

  // A centred message inside a scroll area.
  function emptyState(heading) {
    const center = createEl('nova-center', { fill: true });
    center.appendChild(createEl('nova-empty-state', { heading }));
    return center;
  }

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
      return FilesApp.writeViewBag({ ...bag, viewMode: this.viewMode, sortBy: this.sortBy, sortAsc: this.sortAsc });
    }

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
      this.viewMode = filesBag?.viewMode === 'list' ? 'list' : 'icon';
      this.sortBy = ['name', 'size', 'type', 'modified'].includes(filesBag?.sortBy) ? filesBag.sortBy : 'name';
      this.sortAsc = filesBag?.sortAsc !== false;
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
      this.history = [this.currentPath];
      this.historyIndex = 0;
      this.selectedPaths = new Set();
      this.entries = [];
      this.isRenaming = false;
      this.searchTimer = null;
      this.clipboard = null;
      this.renderVersion = 0;
      this.controller = new AbortController();
      this.chromeButtons = [];
      if (!Array.isArray(state.cleanups)) state.cleanups = [];
      state.cleanups.push(() => {
        this.controller.abort();
        clearTimeout(this.searchTimer);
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
      this.buildUI();
      this.wireFileArea();
      this.wireShortcuts();
      this.wireFsChangeListeners();
      this.wireLocaleListener();
      this.render();
    }

    buildUI() {
      const { signal } = this.controller;
      const root = createEl('nova-vstack', { className: 'nova-app vault-app-root', height: '100%', gap: '0' });
      this.root = root;

      const toolbar = createEl('nova-toolbar', { className: 'vault-toolbar' });
      const button = (icon, labelKey, action) => {
        const el = iconButton(icon, _t(labelKey));
        el.addEventListener('click', action, { signal });
        this.chromeButtons.push({ el, labelKey });
        return el;
      };
      this.accountChip = createEl('nova-badge', {
        className: 'vault-account',
        variant: 'neutral',
        title: _t('apps.files.toolbar.accountChip'),
      });
      this.updateAccountChip();

      this.backBtn = button('chevron-left', 'common.back', () => this.goBack());
      this.upBtn = button('chevron-up', 'apps.files.linux.openParentFolder', () => this.goUp());
      this.pathInput = createEl('nova-text-field', { className: 'vault-path', value: this.currentPath });
      fieldAttr(this.pathInput, 'aria-label', _t('apps.files.linux.pathAria'));
      fieldAttr(this.pathInput, 'spellcheck', 'false');
      this.pathInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') this.navigate(this.pathInput.value);
        else if (event.key === 'Escape') this.pathInput.value = this.currentPath;
      }, { signal });
      this.searchInput = createEl('nova-text-field', { className: 'vault-search', type: 'search' });
      fieldAttr(this.searchInput, 'aria-label', _t('apps.files.toolbar.searchAria'));
      fieldAttr(this.searchInput, 'placeholder', _t('apps.files.linux.searchThisFolder'));
      this.searchInput.addEventListener('input', () => {
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => this.render(), SEARCH_DEBOUNCE_MS);
      }, { signal });
      toolbar.append(
        this.accountChip, this.backBtn, this.upBtn, this.pathInput, this.searchInput,
        button('folder', 'apps.files.linux.createFolder', () => this.createEntry(true)),
        button('file', 'apps.files.linux.createFile', () => this.createEntry(false))
      );

      const filesWrap = createEl('nova-vstack', { className: 'vault-main', expand: true, gap: '0' });
      this.filesScroll = createEl('nova-scroll', { className: 'vault-files-scroll', axis: 'vertical', expand: true });
      this.filesGrid = createEl('div', {
        className: 'vault-files',
        role: 'grid',
        'aria-label': _t('apps.files.linux.listAria'),
        tabindex: '0',
      });
      this.filesScroll.appendChild(this.filesGrid);

      this.listView = createEl('nova-vstack', { className: 'vault-list', expand: true, hidden: true, gap: '0' });
      const listHeader = createEl('nova-hstack', { className: 'vault-list-header', role: 'row', wrap: 'nowrap' });
      this.headerButtons = LIST_HEADER_SORT_KEYS.map((key, i) => {
        const th = createEl('nova-button', {
          className: 'vault-col-' + key,
          textContent: _t(LIST_HEADER_I18N[i]),
          'aria-label': _t(LIST_HEADER_SORT_I18N[i]),
        });
        th.addEventListener('click', () => this.sortEntries(key), { signal });
        listHeader.appendChild(th);
        return th;
      });
      this.listBody = createEl('nova-scroll', {
        className: 'vault-list-body',
        axis: 'vertical',
        expand: true,
        role: 'listbox',
        'aria-label': _t('apps.files.linux.listAria'),
        tabIndex: 0,
      });
      this.listView.append(listHeader, this.listBody);
      filesWrap.append(this.filesScroll, this.listView);

      this.sidebar = createEl('nova-sidebar', {
        className: 'vault-sidebar',
        'aria-label': _t('apps.sysdialog.quickAccess'),
      });
      const bodyRow = createEl('nova-hstack', {
        className: 'vault-body',
        wrap: 'nowrap',
        align: 'stretch',
        gap: '0',
        expand: true,
      });
      bodyRow.append(this.sidebar, filesWrap);

      const statusBar = createEl('nova-hstack', { className: 'vault-statusbar', wrap: 'nowrap' });
      this.status = createEl('span', { className: 'nova-caption', role: 'status' });
      statusBar.appendChild(this.status);
      root.append(toolbar, bodyRow, statusBar);
      this.content.appendChild(root);
      this.buildQuickAccess();
    }


    updateAccountChip() {
      if (!this.accountChip) return;
      const scope = (typeof NovaUserScope !== 'undefined' && NovaUserScope) || null;
      const uname = scope && typeof scope.activeUsername === 'function'
        ? String(scope.activeUsername() || '') : '';
      if (!uname) {
        this.accountChip.hidden = true;
        return;
      }
      this.accountChip.textContent = uname;
      this.accountChip.title = _t('apps.files.toolbar.accountChipTitle', { username: uname });
      this.accountChip.hidden = false;
    }

    // Ensure the canonical system folders exist at the root. Best-effort:
    // a failure on one folder does not abort the rest.

    wireFileArea() {
      const { signal } = this.controller;
      const entryAt = target => target.closest?.('[data-path]');
      for (const area of [this.filesScroll, this.listBody]) {
        area.addEventListener('click', event => {
          const item = entryAt(event.target);
          if (!item || this.isRenaming) return;
          const path = item.dataset.path;
          if (event.ctrlKey || event.metaKey || event.shiftKey) {
            if (this.selectedPaths.has(path)) this.selectedPaths.delete(path);
            else this.selectedPaths.add(path);
          } else {
            this.selectedPaths = new Set([path]);
          }
          this.updateSelection();
        }, { signal });
        area.addEventListener('dblclick', event => {
          const item = entryAt(event.target);
          if (item && !this.isRenaming) void this.openEntry(item._entry);
        }, { signal });
        area.addEventListener('contextmenu', event => {
          event.preventDefault();
          const item = entryAt(event.target);
          if (!item) {
            this.showFolderMenu(event.clientX, event.clientY);
            return;
          }
          if (!this.selectedPaths.has(item.dataset.path)) {
            this.selectedPaths = new Set([item.dataset.path]);
            this.updateSelection();
          }
          this.showContextMenu(event, item._entry);
        }, { signal });
      }
      this.wireSelectionKit().catch(error => console.error('[Files] Kit helpers unavailable:', error));
    }

    async wireSelectionKit() {
      const { signal } = this.controller;
      const kit = await this.options.novaLibraries?.import('os.nova-ui');
      if (!kit || signal.aborted) return;
      const onChange = items => {
        this.selectedPaths = new Set(items.map(item => item.dataset.path));
        this.updateSelection();
      };
      for (const [area, selector] of [[this.filesScroll, '.vault-file'], [this.listBody, '.vault-list-row']]) {
        const helpers = [
          kit.NovaUI.createNovaRubberBand(area, { selector, onChange }),
          kit.NovaUI.createNovaQuickLook(area, item => this.renderPreview(item._entry), { selector }),
        ];
        signal.addEventListener('abort', () => helpers.forEach(helper => helper.destroy()), { once: true });
      }
    }

    renderPreview(entry) {
      const preview = createEl('nova-vstack', { gap: 'normal' });
      preview.append(
        iconEl(this.entryIcon(entry), 48),
        createEl('strong', { textContent: entry.name }),
        createEl('span', {
          className: 'nova-caption',
          textContent: entry.isDirectory
            ? linuxFileTypeLabel(entry)
            : `${linuxFileTypeLabel(entry)} · ${formatBytes(entry.size)}`,
        }),
      );
      return preview;
    }

    wireShortcuts() {
      this.content.addEventListener('keydown', event => {
        // Text fields keep their own Backspace, Delete and clipboard keys.
        if (this.isRenaming || event.target.closest?.('nova-text-field, input, textarea')) return;
        const key = event.key.toLowerCase();
        const command = event.ctrlKey || event.metaKey;
        if ((event.key === 'Backspace' && !event.altKey) || (event.key === 'ArrowLeft' && event.altKey)) {
          this.goBack();
        } else if (event.key === 'ArrowUp' && event.altKey) {
          this.goUp();
        } else if (event.key === 'F2') {
          const [entry] = this.selectedEntries();
          if (entry) this.renameEntry(entry);
        } else if (event.key === 'Delete') {
          const [entry] = this.selectedEntries();
          if (entry) void this.deleteEntry(entry);
        } else if (command && (key === 'c' || key === 'x')) {
          this.copyOrMoveSelection(key === 'x' ? 'cut' : 'copy');
        } else if (command && key === 'v') {
          void this.pasteClipboard();
        } else if (command && key === 'a') {
          this.selectAll();
        } else if (command && key === 'l') {
          this.pathInput.focus();
          this.pathInput.select?.();
        } else if (command && key === 'f') {
          this.searchInput.focus();
        } else {
          return;
        }
        event.preventDefault();
      }, { signal: this.controller.signal });
    }

    showFolderMenu(x, y) {
      const sortItem = (labelKey, key) => ({ label: _t(labelKey), action: () => this.sortEntries(key) });
      const viewItem = (labelKey, mode) => ({
        label: _t(labelKey),
        action: () => {
          this.viewMode = mode;
          this.persistViewState();
          this.render();
        },
      });
      ContextMenu.show(x, y, [
        { label: _t('apps.files.linux.newFolder'), action: () => this.createEntry(true) },
        { label: _t('apps.files.linux.newFile'), action: () => this.createEntry(false) },
        { label: _t('apps.files.contextMenu.paste'), disabled: !this.clipboard, action: () => this.pasteClipboard() },
        { label: _t('common.refresh'), action: () => this.render() },
        { separator: true },
        sortItem('apps.files.list.sortByName', 'name'),
        sortItem('apps.files.list.sortBySize', 'size'),
        sortItem('apps.files.list.sortByType', 'type'),
        sortItem('apps.files.contextMenu.sortByDate', 'modified'),
        { separator: true },
        viewItem('apps.files.contextMenu.viewIcons', 'icon'),
        viewItem('apps.files.contextMenu.viewList', 'list'),
        { separator: true },
        { label: _t('apps.files.contextMenu.selectAll'), action: () => this.selectAll() },
      ]);
    }

    sortEntries(key) {
      if (this.sortBy === key) this.sortAsc = !this.sortAsc;
      else { this.sortBy = key; this.sortAsc = true; }
      this.persistViewState();
      this.render();
    }

    compareEntries(a, b) {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      let order = 0;
      if (this.sortBy === 'size') order = a.size - b.size;
      else if (this.sortBy === 'modified') order = a.mtime - b.mtime;
      else if (this.sortBy === 'type') order = linuxFileTypeLabel(a).localeCompare(linuxFileTypeLabel(b));
      order ||= a.name.localeCompare(b.name);
      return this.sortAsc ? order : -order;
    }

    selectedEntries() {
      return this.entries.filter(entry => this.selectedPaths.has(entry.path));
    }

    selectAll() {
      this.selectedPaths = new Set(this.entries.map(entry => entry.path));
      this.updateSelection();
    }

    updateSelection() {
      for (const item of this.filesGrid.querySelectorAll('[data-path]')) {
        const selected = this.selectedPaths.has(item.dataset.path);
        item.classList.toggle('selected', selected);
        // The kit's rubber band reads this to extend an existing selection.
        item.setAttribute('aria-selected', String(selected));
      }
      for (const row of this.listBody.querySelectorAll('[data-path]')) {
        row.toggleAttribute('selected', this.selectedPaths.has(row.dataset.path));
      }
      this.updateStatus();
    }

    updateStatus() {
      const total = this.entries.length;
      const selected = this.selectedEntries();
      if (selected.length) {
        const bytes = selected.reduce((sum, entry) => sum + (entry.isDirectory ? 0 : entry.size), 0);
        this.status.textContent = _t('apps.files.status.selected', { count: selected.length, total })
          + (bytes > 0 ? ' — ' + formatBytes(bytes) : '');
      } else {
        this.status.textContent = total === 1
          ? _t('apps.files.status.linuxItemOne', { count: total, path: this.currentPath })
          : _t('apps.files.status.linuxItems', { count: total, path: this.currentPath });
      }
    }

    async navigate(target, { record = true } = {}) {
      try {
        const nextPath = this.assertBrowsablePath(this.path.resolve(this.currentPath, target || '.'));
        const stat = await this.fs.stat(nextPath);
        if (!stat.isDirectory()) throw new Error(_t('apps.files.linux.notAFolder'));
        if (record && nextPath !== this.currentPath) {
          this.history = [...this.history.slice(0, this.historyIndex + 1), nextPath].slice(-MAX_NAV_HISTORY);
          this.historyIndex = this.history.length - 1;
        }
        this.currentPath = nextPath;
        this.state._linuxPath = nextPath;
        this.pathInput.value = nextPath;
        this.searchInput.value = '';
        this.selectedPaths.clear();
        await this.render();
        return true;
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.cannotOpenFolder'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
        return false;
      }
    }

    async goBack() {
      if (this.historyIndex <= 0) return;
      // A folder deleted since the visit leaves the index where it was.
      if (await this.navigate(this.history[this.historyIndex - 1], { record: false })) this.historyIndex--;
    }

    goUp() {
      const parent = this.path.dirname(this.currentPath);
      if (parent !== this.currentPath) this.navigate(parent);
    }

    async render() {
      const version = ++this.renderVersion;
      this.pathInput.value = this.currentPath;
      this.updateSidebarActive();
      this.backBtn.disabled = this.historyIndex <= 0;
      const container = this.viewMode === 'icon' ? this.filesGrid : this.listBody;
      this.filesScroll.hidden = this.viewMode !== 'icon';
      this.listView.hidden = this.viewMode !== 'list';
      if (this.renderedPath !== this.currentPath) {
        this.entries = [];
        container.replaceChildren(emptyState(_t('apps.files.linux.loading')));
      }
      try {
        this.assertBrowsablePath(this.currentPath);
        const entries = await this.fs.readdir(this.currentPath, { withFileTypes: true });
        if (version !== this.renderVersion) return;
        const query = (this.searchInput.value ?? '').trim().toLocaleLowerCase();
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
                && await this.looksRunnable(fullPath),
              size: stat?.size ?? 0,
              mtime: stat?.mtime?.getTime() ?? 0,
              modified: stat ? stat.mtime.toLocaleString() : _t('apps.files.linux.unavailable')
            };
          }))
          .then(items => items.filter(Boolean));
        if (version !== this.renderVersion) return;
        rows.sort((x, y) => this.compareEntries(x, y));
        this.entries = rows;
        this.renderedPath = this.currentPath;
        const present = new Set(rows.map(entry => entry.path));
        this.selectedPaths = new Set([...this.selectedPaths].filter(path => present.has(path)));

        const fragment = document.createDocumentFragment();
        for (const entry of rows) {
          fragment.appendChild(this.viewMode === 'icon' ? this.gridItem(entry) : this.listRow(entry));
        }
        this.filesGrid.replaceChildren();
        this.listBody.replaceChildren();
        container.appendChild(fragment);
        if (!rows.length) {
          const empty = emptyState(_t('apps.files.linux.folderEmpty'));
          empty.classList.add('vault-empty');
          container.appendChild(empty);
        }
        this.updateSelection();
      } catch (error) {
        if (version !== this.renderVersion) return;
        const banner = createEl('nova-banner', {
          variant: 'danger',
          role: 'alert',
          textContent: _t('apps.files.linux.cannotReadFolder', { message: fsErrorMessage(error) }),
        });
        const center = createEl('nova-center', { fill: true });
        center.appendChild(banner);
        this.entries = [];
        this.renderedPath = null;
        container.replaceChildren(center);
        this.status.textContent = this.currentPath;
      }
    }

    // VM shares and FAT/NTFS mounts mark every file +x, so the mode bit alone
    // says nothing. Reads are queued so a big folder cannot exhaust descriptors.
    looksRunnable(filePath) {
      const check = async () => {
        let handle;
        try {
          handle = await this.fs.open(filePath, 'r');
          const head = new Uint8Array(4);
          await handle.read(head, 0, 4, 0);
          const text = String.fromCharCode(...head);
          return text === '\x7fELF' || text.startsWith('#!');
        } catch (error) {
          // The kernel can run a binary that has no read permission.
          return error.code === 'EACCES';
        } finally {
          await handle?.close();
        }
      };
      this.headerQueue = (this.headerQueue ?? Promise.resolve()).then(check, check);
      return this.headerQueue;
    }

    entryIcon(entry) {
      if (entry.isDirectory) return 'folder';
      if (isNovaPackage(entry.name)) return 'archive';
      if (entry.executable) return 'settings';
      if (/\.nvreg$/i.test(entry.name)) return this.registryIcon();
      return FS?.getMimeIcon?.(detectMimeFromName(entry.name), entry.name) || 'file';
    }

    registryIcon() {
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

    gridItem(entry) {
      const item = createEl('div', { className: 'vault-file', role: 'gridcell', tabindex: '0', 'data-path': entry.path });
      item._entry = entry;
      const icon = createEl('div', { className: 'vault-file-icon' });
      icon.appendChild(iconEl(this.entryIcon(entry), 36));
      item.append(icon, createEl('div', { className: 'vault-file-name', textContent: entry.name }));
      return item;
    }

    // The kit's data table sorts its own way, which does not fit folders-first
    // sorting or the inline rename, so rows are plain kit list items.
    listRow(entry) {
      const row = createEl('nova-list-item', { className: 'vault-list-row', 'data-path': entry.path });
      row._entry = entry;
      const nameCell = createEl('nova-hstack', { className: 'vault-col-name vault-list-name', wrap: 'nowrap', gap: 'normal' });
      nameCell.append(
        iconEl(this.entryIcon(entry)),
        createEl('span', { className: 'vault-list-row-name', textContent: entry.name })
      );
      const cell = (column, text) => createEl('span', { className: `nova-caption vault-col-${column}`, textContent: text });
      row.append(
        nameCell,
        cell('size', entry.isDirectory ? '—' : formatBytes(entry.size)),
        cell('type', linuxFileTypeLabel(entry)),
        cell('modified', entry.modified)
      );
      return row;
    }

    relabelChrome() {
      for (const { el, labelKey } of this.chromeButtons) {
        el.title = _t(labelKey);
        el.setAttribute('aria-label', _t(labelKey));
      }
      this.headerButtons.forEach((th, i) => {
        th.textContent = _t(LIST_HEADER_I18N[i]);
        th.setAttribute('aria-label', _t(LIST_HEADER_SORT_I18N[i]));
      });
      this.accountChip.title = _t('apps.files.toolbar.accountChip');
      fieldAttr(this.pathInput, 'aria-label', _t('apps.files.linux.pathAria'));
      fieldAttr(this.searchInput, 'placeholder', _t('apps.files.linux.searchThisFolder'));
      fieldAttr(this.searchInput, 'aria-label', _t('apps.files.toolbar.searchAria'));
      this.filesGrid.setAttribute('aria-label', _t('apps.files.linux.listAria'));
      this.listBody.setAttribute('aria-label', _t('apps.files.linux.listAria'));
      try { this.buildQuickAccess(); } catch (error) { console.warn('[Files] Sidebar re-label failed:', error); }
    }

    buildQuickAccess() {
      const fsSync = require('fs');
      this.sidebar.replaceChildren();
      this.sideTargets = [];
      this.sidebar.appendChild(sideHeader(_t('apps.sysdialog.quickAccess')));
      const push = (label, target, icon, pinned = false) => {
        const btn = sideItem(label, icon);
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
        this.sidebar.appendChild(sideHeader(_t('apps.sysdialog.pinned')));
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
      this.sidebar.appendChild(sideHeader(_t('apps.sysdialog.mounts')));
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
        el.toggleAttribute('selected', on);
        el.setAttribute('aria-current', on ? 'true' : 'false');
      }
    }

    wireLocaleListener() {
      const localeHandler = () => {
        try {
          window.NovaI18n?.applyStaticDom?.(this.content);
          this.relabelChrome();
          // render() resets the path bar to the current directory; snapshot
          // any in-progress edit first so user input survives the switch.
          const pathEdit = this.pathInput.value;
          // The open rename field would be destroyed by a re-render.
          if (!this.isRenaming) this.render();
          this.pathInput.value = pathEdit;
        } catch (error) {
          console.warn('[Files] Language change re-render failed:', error);
        }
      };
      typeof OS !== 'undefined' && OS.events?.on?.('languageChanged', localeHandler);
      this.state.cleanups.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));
    }
    wireFsChangeListeners() {
      const onChange = () => { if (!this.isRenaming) this.render(); };
      for (const name of ['fs:created', 'fs:updated', 'fs:deleted']) {
        OS?.events?.on?.(name, onChange);
        this.state.cleanups.push(() => OS?.events?.off?.(name, onChange));
      }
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
      if (isCopyDisabled()) {
        notifyBlocked(_t('apps.files.notifications.copyDisabled'));
        return;
      }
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
      if (isCopyDisabled()) {
        notifyBlocked(_t('apps.files.notifications.copyDisabled'));
        return;
      }
      const paths = [...this.selectedPaths];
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
    renameEntry(entry) {
      if (this.guardWrite()) return;
      try {
        this.assertWritablePath(entry.path);
        if (this.isProtectedSystemPath(entry.path)) throw new Error('This NovaByte system file is protected from filesystem changes.');
      } catch (error) {
        Notify.show({ title: _t('apps.files.notifications.renameFailed'), body: fsErrorMessage(error), type: 'error', appName: 'Files' });
        return;
      }

      const container = this.viewMode === 'icon' ? this.filesGrid : this.listBody;
      const item = [...container.querySelectorAll('[data-path]')].find(el => el.dataset.path === entry.path);
      const nameEl = item?.querySelector('.vault-file-name, .vault-list-row-name');
      if (this.isRenaming || !nameEl) return;
      this.isRenaming = true;
      const input = createEl('nova-text-field', { className: 'vault-rename', 'aria-label': _t('apps.files.list.renameAria') });
      input.value = entry.name;
      nameEl.replaceChildren(input);
      input.focus();
      input.select?.();

      // Enter and blur can both fire; only the first one counts.
      let finished = false;
      const finish = async save => {
        if (finished) return;
        finished = true;
        this.isRenaming = false;
        const name = input.value.trim();
        if (save && name && name !== entry.name) {
          if (isValidFileName(name)) await this.applyRename(entry, name);
          else {
            Notify.show({
              title: _t('apps.files.notifications.invalidName'),
              body: _t('apps.files.notifications.nameNotAllowed'),
              type: 'warning', appName: 'Files',
            });
          }
        }
        await this.render();
      };
      const { signal } = this.controller;
      input.addEventListener('blur', () => finish(true), { signal });
      input.addEventListener('keydown', event => {
        // Stops Enter, Escape and editing keys reaching the file area.
        event.stopPropagation();
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        event.preventDefault();
        finish(event.key === 'Enter');
      }, { signal });
      input.addEventListener('click', event => event.stopPropagation(), { signal });
    }

    async applyRename(entry, name) {
      try {
        const target = this.path.join(this.path.dirname(entry.path), name);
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
      if (typeof require !== 'function') {
        const warn = createEl('nova-center', { fill: true });
        warn.appendChild(createEl('nova-empty-state', {
          heading: 'com.nbosp.files',
          hint: _t('apps.files.runtime.requiresNovaByte'),
        }));
        content.replaceChildren(warn);
        return;
      }
      const app = new FilesApp(content, state, options);
      // The descriptor creates the instance internally, so tests reach it here.
      content._filesApp = app;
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
          await FS.createFile(parent, uniqueNameFor(parent, file.name), bytes, mime);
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
    },
  });
})();
