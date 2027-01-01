;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.gallery', name: 'Gallery', icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  version: '3.0.2',
  description: 'Image Viewer',
  defaultSize: [840, 580], minSize: [500, 360],
  // WM passes launch options as the third init() argument; the app tests
  // inject the opened-file id directly into `state`. Prefer options (the
  // real launch path) and keep state as the fallback so both callers work.
  async init(content, state, options = {}) {
    // Bugfix: opened-from-Files images never showed — this read only
    // state.fileId, but WM.createWindow hands launch options to init()
    // via the `options` argument.
    const openedFileId = (options && options.fileId) || state.fileId;

    // ── NovaByte runtime guard ──────────────────────────────────────────────
    if (!window.AppDirs?.getAppDataPath('com.nbosp.gallery', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.gallery',
        hint: _t('apps.gallery.appDataMissing') + ' ' + _t('apps.gallery.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }
    const mediaLibrary = await options.novaLibraries?.import('os.media');
    if (typeof mediaLibrary?.queryAllFiles !== 'function') {
      throw new Error('OS library os.media is unavailable');
    }

    const linuxNative = typeof process !== 'undefined' && process.platform === 'linux'
      && FS?.backend === 'linux-native';
    const nativeFs = linuxNative ? require('fs').promises : null;

    // ── Root ────────────────────────────────────────────────────────────────
    const root = createEl('nova-vstack', { className: 'gallery-root', height: '100%', gap: '0' });
    content.appendChild(root);

    // ── Toolbar ─────────────────────────────────────────────────────────────
    const toolbar = createEl('nova-toolbar');
    const titleEl = createEl('strong', { textContent: _t('apps.gallery.title') });
    const countEl = createEl('nova-badge', { variant: 'neutral' });
    const refreshBtn = createEl('nova-button', { title: _t('common.refresh'), 'aria-label': _t('common.refresh') });
    refreshBtn.innerHTML = svgIcon('refresh', 15);
    toolbar.append(titleEl, createEl('nova-spacer'), countEl, refreshBtn);
    root.appendChild(toolbar);

    // ── Grid ────────────────────────────────────────────────────────────────
    const gridWrap = createEl('nova-scroll', { axis: 'vertical', padding: '12', expand: true });
    const grid = createEl('div', { className: 'gallery-grid' });
    gridWrap.appendChild(grid);
    root.appendChild(gridWrap);

    // ── Lightbox ────────────────────────────────────────────────────────────
    const lb = createEl('div', {
      className: 'gallery-lightbox',
      style: 'display:none',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': _t('apps.gallery.viewerAria'),
    });
    const lbImg = createEl('img', {
      className: 'gallery-lightbox-img',
      draggable: 'false',
      alt: '',
    });
    const lbClose = createEl('nova-button', {
      className: 'gallery-lightbox-close',
      'aria-label': _t('common.close'),
    });
    lbClose.innerHTML = svgIcon('x', 14);
    const lbPrev = createEl('nova-button', {
      className: 'gallery-lightbox-prev',
      'aria-label': _t('apps.gallery.previousImageAria'),
    });
    lbPrev.innerHTML = svgIcon('chevron-left', 18);
    const lbNext = createEl('nova-button', {
      className: 'gallery-lightbox-next',
      'aria-label': _t('apps.gallery.nextImageAria'),
    });
    lbNext.innerHTML = svgIcon('chevron-right', 18);
    const lbCaption = createEl('div', {
      className: 'gallery-lightbox-caption',
      'aria-live': 'polite',
    });
    lb.append(lbImg, lbClose, lbPrev, lbNext, lbCaption);
    content.style.position = 'relative';
    content.appendChild(lb);

    // ── State ────────────────────────────────────────────────────────────────
    let images = [];
    let lbIdx = 0;
    let renderVersion = 0;
    let imageLoadVersion = 0;

    // blobCache: fileId → object-URL
    // Separate revoke-pending set tracks URLs orphaned after re-render so they
    // are revoked lazily on the next render pass rather than immediately
    // (avoids revoking a URL that is still being painted).
    const blobCache = new Map();
    const revokeQueue = new Set();

    // Recognised image extensions — defined once, never re-allocated.
    const IMG_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif', 'tiff']);
    const IMG_MIME = Object.freeze({
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
      webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif',
      tiff: 'image/tiff',
    });

    // ── toBufferData ─────────────────────────────────────────────────────────
    // Normalises whatever the FS layer hands back into something Blob() accepts.
    // ArrayBuffer or TypedArray: pass straight through.
    // String: try native Uint8Array.fromBase64 (ES2026), fall back to atob,
    //         fall back to TextEncoder for plain text.
    // Plain object (IndexedDB round-trip mangling): reconstruct Uint8Array by
    //   reading numeric keys in order. Use a pre-existing keys array so we
    //   don't allocate twice.
    function toBufferData(raw) {
      if (!raw) return null;
      if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) return raw;

      if (typeof raw === 'string') {
        // Native path (ES2026 baseline)
        if (typeof Uint8Array.fromBase64 === 'function') {
          try { return Uint8Array.fromBase64(raw); } catch { /* not base64 */ }
        }
        // atob fallback
        try {
          const bin = atob(raw);
          const u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          return u8;
        } catch { /* not base64 */ }
        return new TextEncoder().encode(raw);
      }

      if (typeof raw === 'object') {
        // Plain-object mangling: keys are '0', '1', … but may be sparse or
        // non-contiguous. Sort numerically for correctness.
        const keys = Object.keys(raw);
        const len = keys.length;
        if (len === 0) return null;
        const u8 = new Uint8Array(len);
        // Sort once, then iterate — avoids repeated property lookup in hot path.
        keys.sort((a, b) => a - b);
        for (let i = 0; i < len; i++) u8[i] = raw[keys[i]] ?? 0;
        return u8;
      }

      return null;
    }

    // ── getUrl ───────────────────────────────────────────────────────────────
    // Returns a cached object-URL for a file, creating one if needed.
    // Null results are NOT cached so transient failures can recover on refresh.
    async function getUrl(f) {
      const cached = blobCache.get(f.id);
      if (cached !== undefined) return cached;

      let raw = f.content;
      try {
        if (!raw && nativeFs && typeof f.id === 'string') raw = await nativeFs.readFile(f.id);
      } catch (error) {
        console.error('[Gallery] Could not read image:', f.name, error);
        return null;
      }
      const data = toBufferData(raw);
      if (!data) return null;

      try {
        const ext = (f.name || '').split('.').pop().toLowerCase();
        const mime = f.mimeType?.startsWith('image/') ? f.mimeType : IMG_MIME[ext] || 'image/png';
        const blob = new Blob([data], { type: mime });
        const url = URL.createObjectURL(blob);
        blobCache.set(f.id, url);
        return url;
      } catch (error) {
        console.error('[Gallery] Could not create image URL:', f.name, error);
        return null;
      }
    }

    // ── Lightbox helpers ─────────────────────────────────────────────────────
    function setLbNavState() {
      lbPrev.disabled = lbIdx <= 0;
      lbNext.disabled = lbIdx >= images.length - 1;
    }

    // The stylesheet only caps the picture. Size it here so a small one is
    // scaled up to fill the viewer as well, and its frame keeps the picture's
    // own shape instead of the whole viewer area.
    function fitLbImage() {
      const { naturalWidth: w, naturalHeight: h } = lbImg;
      const box = lb.getBoundingClientRect();
      if (!w || !h || !box.width || !box.height) {
        lbImg.style.width = lbImg.style.height = '';
        return;
      }
      // Keep the picture clear of the arrows at its sides and the close button
      // above it, with the same margin below for the caption.
      const side = lbPrev.offsetLeft + lbPrev.offsetWidth + 8;
      const top = lbClose.offsetTop + lbClose.offsetHeight + 8;
      const scale = Math.min(
        Math.min(box.width * 0.88, box.width - side * 2) / w,
        Math.min(box.height * 0.82, box.height - top * 2) / h,
      );
      lbImg.style.width = `${Math.round(w * scale)}px`;
      lbImg.style.height = `${Math.round(h * scale)}px`;
    }
    lbImg.addEventListener('load', fitLbImage);
    const lbResize = new ResizeObserver(fitLbImage);
    lbResize.observe(lb);

    function setLbCaption() {
      lbCaption.textContent = _t('apps.gallery.imagePosition', { name: images[lbIdx].name, index: lbIdx + 1, count: images.length });
    }

    async function openLb(idx, { focus = true } = {}) {
      if (!images.length) return;
      lbIdx = Math.max(0, Math.min(idx, images.length - 1));
      const f = images[lbIdx];
      const loadVersion = ++imageLoadVersion;
      lbImg.alt = f.name;
      lbImg.src = '';
      setLbCaption();
      setLbNavState();
      lb.style.display = 'flex';
      if (focus) lbClose.focus();
      const url = await getUrl(f);
      if (loadVersion !== imageLoadVersion || lb.style.display === 'none') return;
      if (!url) {
        Notify.show({ title: _t('apps.gallery.title'), body: _t('apps.gallery.couldNotLoad', { name: f.name }), type: 'error', appName: 'Gallery' });
        return;
      }
      lbImg.src = url;
    }

    function closeLb() {
      imageLoadVersion++;
      lb.style.display = 'none';
      lbImg.src = '';        // free the decoded image from GPU/RAM immediately
    }

    lbClose.addEventListener('click', closeLb);
    lb.addEventListener('click', e => { if (e.target === lb) closeLb(); });
    lbPrev.addEventListener('click', () => { if (lbIdx > 0) openLb(lbIdx - 1); });
    lbNext.addEventListener('click', () => { if (lbIdx < images.length - 1) openLb(lbIdx + 1); });

    // Keyboard navigation — scoped to `content`, not `document`, so it doesn't
    // bleed into other apps running in the same global scope.
    const onKey = e => {
      if (lb.style.display === 'none') return;
      if (e.key === 'ArrowLeft')  { e.preventDefault(); if (lbIdx > 0) openLb(lbIdx - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); if (lbIdx < images.length - 1) openLb(lbIdx + 1); }
      if (e.key === 'Escape')     closeLb();
    };
    content.addEventListener('keydown', onKey);

    // The library can change under an open viewer. Follow the shown picture to
    // its new position, or move to its neighbour if it is gone.
    function syncLb(shownId) {
      if (lb.style.display === 'none') return;
      if (!images.length) { closeLb(); return; }
      const idx = images.findIndex(f => f.id === shownId);
      // Not a user action, so leave focus wherever it is.
      if (idx === -1) { void openLb(Math.min(lbIdx, images.length - 1), { focus: false }); return; }
      lbIdx = idx;
      setLbCaption();
      setLbNavState();
    }

    // ── render ───────────────────────────────────────────────────────────────
    function queryAllMedia() {
      return mediaLibrary.queryAllFiles('image', window.NovaByteMediaStore, FS?.files);
    }

    async function render() {
      const version = ++renderVersion;
      const next = [];
      try {
        next.push(...queryAllMedia());
        const openedFile = openedFileId ? FS?.files?.get(openedFileId) : null;
        if (openedFile?.type === 'file' && (
          openedFile.mimeType?.startsWith('image/') ||
          IMG_EXTS.has((openedFile.name || '').split('.').pop().toLowerCase())
        ) && !next.some(file => file.id === openedFile.id)) next.push(openedFile);
      } catch (error) {
        console.error('[Gallery] Image scan failed:', error);
        Notify.show({ title: _t('apps.gallery.title'), body: _t('apps.gallery.couldNotReadPictures', { message: error.message }), type: 'error', appName: 'Gallery' });
      }
      if (version !== renderVersion) return;

      // Flush any blob URLs orphaned by the previous render pass.
      for (const url of revokeQueue) URL.revokeObjectURL(url);
      revokeQueue.clear();

      const trashId = FS.specialFolders?.trash;
      const filtered = next.filter(file => file.type === 'file' && file.parentId !== trashId);
      filtered.sort((a, b) => (b.modified || 0) - (a.modified || 0));

      // Queue blob URLs for files that are no longer present.
      const nextIds = new Set(filtered.map(f => f.id));
      for (const [id, url] of blobCache) {
        if (!nextIds.has(id)) {
          revokeQueue.add(url);
          blobCache.delete(id);
        }
      }

      const shownId = images[lbIdx]?.id;
      images = filtered;
      syncLb(shownId);

      // Rebuild grid using a DocumentFragment to avoid repeated reflows.
      const frag = document.createDocumentFragment();

      // An emptied badge still draws its pill, so hide it instead of blanking it.
      countEl.hidden = !images.length;
      countEl.textContent = images.length
        ? _t(images.length > 1 ? 'apps.gallery.imageCountPlural' : 'apps.gallery.imageCount', { count: images.length })
        : '';

      if (!images.length) {
        frag.appendChild(createEl('nova-empty-state', {
          className: 'gallery-empty',
          heading: _t('apps.gallery.noImagesFound'),
          hint: _t('apps.gallery.emptyHint'),
        }));
        grid.textContent = '';  // fast clear
        grid.appendChild(frag);
        return;
      }

      for (let idx = 0; idx < images.length; idx++) {
        const f = images[idx];
        const card = createEl('div', {
          className: 'gallery-card',
          title: f.name,
          role: 'button',
          tabindex: '0',
          'aria-label': f.name,
        });

        // Use event delegation via `idx` closure capture — one listener per card.
        const openThisCard = () => openLb(idx);
        card.addEventListener('click', openThisCard);
        card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openThisCard(); } });

        const showImage = url => {
          if (!url || !card.isConnected) return;
          const img = createEl('img', {
            style: 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;',
            alt: f.name,
            draggable: 'false',
            loading: 'lazy',
          });
          img.addEventListener('error', () => {
            img.remove();
            const icon = createEl('div', { className: 'gallery-card-icon' });
            icon.innerHTML = svgIcon('image', 24);
            card.insertBefore(icon, card.firstChild);
          });
          img.src = url;
          card.querySelector('[data-image-placeholder]')?.remove();
          card.insertBefore(img, card.firstChild);
        };
        const icon = createEl('div', {
          className: 'gallery-card-icon',
          'data-image-placeholder': '',
        });
        icon.innerHTML = svgIcon('image', 24);
        card.appendChild(icon);
        void getUrl(f).then(showImage);

        const label = createEl('div', { className: 'gallery-card-label' });
        label.textContent = f.name;  // textContent — never innerHTML for user data
        card.appendChild(label);
        frag.appendChild(card);
      }

      grid.textContent = '';  // fast clear (no innerHTML parser overhead)
      grid.appendChild(frag);
    }

    refreshBtn.addEventListener('click', () => { void render(); });

    // ── Cleanup ──────────────────────────────────────────────────────────────
    state.cleanups = state.cleanups || [];
    if (typeof OS !== 'undefined' && OS.events?.on) {
      const refreshLibrary = () => { void render(); };
      for (const event of ['fs:created', 'fs:updated', 'fs:moved', 'fs:deleted']) {
        OS.events.on(event, refreshLibrary);
      }
      state.cleanups.push(() => {
        for (const event of ['fs:created', 'fs:updated', 'fs:moved', 'fs:deleted']) {
          OS.events.off?.(event, refreshLibrary);
        }
      });
    }
    state.cleanups.push(() => {
      lbResize.disconnect();
      content.removeEventListener('keydown', onKey);
      for (const url of blobCache.values()) URL.revokeObjectURL(url);
      blobCache.clear();
      for (const url of revokeQueue) URL.revokeObjectURL(url);
      revokeQueue.clear();
    });

    // ── Live re-localisation ──────────────────────────────────────────────
    // render() re-scans and rebuilds the grid from the media store — the
    // same call the refresh button and the fs events make (idempotent; the
    // per-card listeners die with the replaced nodes, nothing global is
    // re-attached). The lightbox's ARIA labels get a targeted re-label pass;
    // render() re-labels its caption and keeps the open image.
    if (typeof OS !== 'undefined' && OS.events?.on) {
      const localeHandler = () => {
        try {
          window.NovaI18n?.applyStaticDom?.(content);
          titleEl.textContent = _t('apps.gallery.title');
          refreshBtn.title = _t('common.refresh');
          refreshBtn.setAttribute('aria-label', _t('common.refresh'));
          lb.setAttribute('aria-label', _t('apps.gallery.viewerAria'));
          lbClose.setAttribute('aria-label', _t('common.close'));
          lbPrev.setAttribute('aria-label', _t('apps.gallery.previousImageAria'));
          lbNext.setAttribute('aria-label', _t('apps.gallery.nextImageAria'));
          void render();
        } catch (error) {
          console.warn('[Gallery] Language change re-render failed:', error);
        }
      };
      typeof OS !== 'undefined' && OS.events.on('languageChanged', localeHandler);
      state.cleanups.push(() => OS.events.off?.('languageChanged', localeHandler));
    }

    // ── Initial render ───────────────────────────────────────────────────────
    // Single render call regardless of whether an opened-file id is set.
    void render().then(() => {
      if (!openedFileId) return;
      const startIdx = images.findIndex(f => f.id === openedFileId);
      if (startIdx !== -1) void openLb(startIdx);
    });
  }
});
