(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.textedit',
  name: 'TextEdit',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  version: '3.0.2',
  description: 'Text Editor',
  defaultSize: [680, 500],
  minSize: [360, 260],

  init(content, state, options) {
    const fs = require('fs').promises;
    const path = require('path');
    const os = require('os');
    const ctrl = new AbortController();
    const { signal } = ctrl;
    let rafId = 0;

    // Register teardown immediately so cleanup works even if the directory guard fails early
    content._destroy = () => {
      ctrl.abort();
      if (rafId) cancelAnimationFrame(rafId);
    };
    state.cleanups = Array.isArray(state.cleanups) ? state.cleanups : [];
    state.cleanups.push(content._destroy);

    const PAIRS = Object.freeze({
      '(': ')', '{': '}', '[': ']', "'": "'", '"': '"', '`': '`'
    });
    const OPENERS = new Set(Object.keys(PAIRS));
    const ASYM_CLOSERS = new Set(
      Object.values(PAIRS).filter(c => !OPENERS.has(c))
    );

    const file = { path: null, name: 'untitled.txt', modified: false };

    const container = createEl('nova-vstack', { className: 'quill-container', height: '100%', gap: '0' });
    const toolbar = createEl('nova-toolbar', { className: 'quill-toolbar' });
    const saveBtn = createEl('nova-button', {
      variant: 'primary', textContent: _t('common.save'), title: _t('apps.textedit.saveButtonTitle')
    });
    const saveAsBtn = createEl('nova-button', {
      textContent: _t('apps.textedit.saveAsButton'), title: _t('apps.textedit.saveAsButtonTitle')
    });
    const openBtn = createEl('nova-button', {
      textContent: _t('apps.textedit.openButton'), title: _t('apps.textedit.openButtonTitle')
    });
    const wrapBtn = createEl('nova-button', {
      textContent: _t('apps.textedit.wordWrap'), title: _t('apps.textedit.wordWrapTitle')
    });
    const editorWrap = createEl('div', { className: 'quill-editor-wrap' });
    const gutter = createEl('div', { className: 'quill-gutter', 'aria-hidden': 'true' });
    const textarea = createEl('textarea', {
      className: 'quill-textarea', id: 'quill-text-editor', name: 'quill-editor',
      spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off',
      'aria-label': _t('apps.textedit.editorAria'), role: 'textbox', 'aria-multiline': 'true'
    });
    const statusBar = createEl('div', {
      className: 'quill-statusbar',
      role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true'
    });
    const wrapMeasure = createEl('div', { className: 'quill-wrap-measure', 'aria-hidden': 'true' });

    toolbar.append(saveBtn, saveAsBtn, openBtn, wrapBtn);
    editorWrap.append(gutter, textarea, wrapMeasure);
    container.append(toolbar, editorWrap, statusBar);
    content.appendChild(container);

    let prevLineCount = 0;
    let prevGutterWrapped = false;
    // The word-wrap preference lives in the NovaByte Registry
    // (HKNA/com.nbosp.textedit/wordWrap); the localStorage key is adopted
    // once + kept as the fail-soft fallback.
    const wordWrapKey = 'nbosp.textedit.wordWrap';
    let wordWrapEnabled = false;
    try {
      if (typeof window !== 'undefined' && window.NovaAppConfig) {
        wordWrapEnabled = window.NovaAppConfig.get('com.nbosp.textedit', 'wordWrap', {
          type: 'REG_BOOL', legacyKey: wordWrapKey, fallback: false,
        }) === true;
      } else {
        wordWrapEnabled = localStorage.getItem(wordWrapKey) === 'true';
      }
    }
    catch (err) { console.warn('[TextEdit] Could not read the word-wrap preference:', err); }

    function updateWordWrap() {
      textarea.wrap = wordWrapEnabled ? 'soft' : 'off';
      textarea.classList.toggle('is-wrapped', wordWrapEnabled);
      wrapBtn.setAttribute('aria-pressed', String(wordWrapEnabled));
      // nova-button has no pressed state; the primary fill stands in for it.
      if (wordWrapEnabled) wrapBtn.setAttribute('variant', 'primary');
      else wrapBtn.removeAttribute('variant');
      syncGutter();
      scheduleUpdate();
    }

    wrapBtn.addEventListener('click', () => {
      wordWrapEnabled = !wordWrapEnabled;
      updateWordWrap();
      try {
        if (typeof window !== 'undefined' && window.NovaAppConfig) {
          window.NovaAppConfig.set('com.nbosp.textedit', 'wordWrap', wordWrapEnabled, {
            type: 'REG_BOOL', legacyKey: wordWrapKey, legacyRaw: String(wordWrapEnabled),
          });
        } else {
          localStorage.setItem(wordWrapKey, String(wordWrapEnabled));
        }
      }
      catch (err) { console.warn('[TextEdit] Could not save the word-wrap preference:', err); }
    }, { signal });

    function syncGutter() {
      const val = textarea.value;
      let count = 1;
      for (let i = 0; i < val.length; i++) {
        if (val.charCodeAt(i) === 10) count++;
      }
      const gutterWidth = Math.max(58, String(count).length * 8 + 16);
      editorWrap.style.setProperty('--quill-gutter-width', `${gutterWidth}px`);
      textarea.style.paddingLeft = `${gutterWidth}px`;
      if (!wordWrapEnabled && count === prevLineCount && !prevGutterWrapped) return;
      prevLineCount = count;
      prevGutterWrapped = wordWrapEnabled;

      if (!wordWrapEnabled) {
        const nums = new Array(count);
        for (let i = 0; i < count; i++) nums[i] = i + 1;
        gutter.textContent = nums.join('\n');
        gutter.scrollTop = textarea.scrollTop;
        return;
      }

      const computed = getComputedStyle(textarea);
      const lineHeight = Number.parseFloat(computed.lineHeight) || 20.8;
      const contentWidth = Math.max(
        1,
        textarea.clientWidth -
          (Number.parseFloat(computed.paddingLeft) || 0) -
          (Number.parseFloat(computed.paddingRight) || 0)
      );
      Object.assign(wrapMeasure.style, {
        width: `${contentWidth}px`,
        font: computed.font,
        lineHeight: computed.lineHeight,
        letterSpacing: computed.letterSpacing,
        tabSize: computed.tabSize,
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        wordBreak: 'normal'
      });
      const gutterRows = [];
      const lines = val.split('\n');
      const fragment = document.createDocumentFragment();
      const measuredLines = lines.map((line, index) => {
        const row = document.createElement('div');
        row.textContent = line;
        row.style.minHeight = `${lineHeight}px`;
        fragment.appendChild(row);
        return { row, index };
      });
      wrapMeasure.replaceChildren(fragment);
      for (const { row, index } of measuredLines) {
        const visualRows = Math.max(1, Math.round(row.getBoundingClientRect().height / lineHeight));
        gutterRows.push(String(index + 1), ...new Array(visualRows - 1).fill(''));
      }
      gutter.textContent = gutterRows.join('\n');
      gutter.scrollTop = textarea.scrollTop;
    }

    // Linear scan avoids allocating word arrays on every cursor movement or input event
    function countWords(str) {
      let count = 0;
      let inWord = false;
      for (let i = 0; i < str.length; i++) {
        if (str.charCodeAt(i) <= 32) {
          inWord = false;
        } else if (!inWord) {
          inWord = true;
          count++;
        }
      }
      return count;
    }

    function syncStatus() {
      const val = textarea.value;
      const pos = textarea.selectionStart;

      let line = 1;
      let lastNL = -1;
      for (let i = 0; i < pos; i++) {
        if (val.charCodeAt(i) === 10) {
          line++;
          lastNL = i;
        }
      }
      const col = pos - lastNL;
      const words = countWords(val);

      const name = file.path ? file.name : _t('apps.textedit.untitled');
      const marker = file.modified ? _t('apps.textedit.modifiedIndicator') : '';
      statusBar.textContent = `${name}${marker}  ·  ${_t('apps.textedit.statusPosition', { line, col, words })}`;
    }

    // Batch UI updates into the next animation frame to avoid layout thrashing on fast input
    function scheduleUpdate() {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncGutter();
        syncStatus();
      });
    }

    function spliceText(start, end, insert) {
      textarea.setRangeText(insert, start, end, 'end');
      file.modified = true;
      scheduleUpdate();
    }

    async function doCopy() {
      const text = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
      if (!text) return false;
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        textarea.focus();
        return document.execCommand('copy');
      }
    }

    async function doCut() {
      const { selectionStart: s, selectionEnd: e } = textarea;
      if (s === e) return;
      const copied = await doCopy();
      if (copied) {
        spliceText(s, e, '');
      }
    }

    async function doPaste() {
      textarea.focus();
      try {
        const text = await navigator.clipboard.readText();
        const { selectionStart: s, selectionEnd: e } = textarea;
        spliceText(s, e, text);
      } catch {
        document.execCommand('paste');
      }
    }

    function applyTab(shiftKey) {
      const { selectionStart: s, selectionEnd: e } = textarea;
      const val = textarea.value;

      if (s === e) {
        if (shiftKey) {
          const lineStart = val.lastIndexOf('\n', s - 1) + 1;
          const lead = val.slice(lineStart, s).match(/^( {1,2})/)?.[1].length ?? 0;
          if (!lead) return;
          textarea.setRangeText('', lineStart, lineStart + lead, 'preserve');
          textarea.selectionStart = textarea.selectionEnd = s - lead;
        } else {
          textarea.setRangeText('  ', s, s, 'end');
        }
      } else {
        const lineStart = val.lastIndexOf('\n', s - 1) + 1;
        const lines = val.slice(lineStart, e).split('\n');
        let totalDiff = 0;
        let firstDiff = 0;

        const newLines = lines.map((ln, idx) => {
          if (ln === '' && idx === lines.length - 1) return ln;

          if (shiftKey) {
            const stripped = ln.replace(/^ {1,2}/, '');
            const removed = ln.length - stripped.length;
            if (idx === 0) firstDiff = -removed;
            totalDiff -= removed;
            return stripped;
          }
          if (idx === 0) firstDiff = 2;
          totalDiff += 2;
          return '  ' + ln;
        });

        textarea.setRangeText(newLines.join('\n'), lineStart, e, 'preserve');
        textarea.selectionStart = Math.max(lineStart, s + firstDiff);
        textarea.selectionEnd = Math.max(textarea.selectionStart, e + totalDiff);
      }

      file.modified = true;
      scheduleUpdate();
    }

    function handleBracket(key) {
      const close = PAIRS[key];
      const { selectionStart: s, selectionEnd: e } = textarea;
      const val = textarea.value;

      // Skip over existing closing char only if cursor is collapsed directly in front of it
      if (s === e && key === close && val[s] === key) {
        textarea.selectionStart = textarea.selectionEnd = s + 1;
        syncStatus();
        return;
      }

      if (s !== e) {
        const selected = val.slice(s, e);
        textarea.setRangeText(key + selected + close, s, e, 'select');
        textarea.selectionStart = s + 1;
        textarea.selectionEnd = e + 1;
      } else {
        textarea.setRangeText(key + close, s, s, 'end');
        textarea.selectionStart = textarea.selectionEnd = s + 1;
      }

      file.modified = true;
      scheduleUpdate();
    }

    function onKeydown(e) {
      const { key, ctrlKey, metaKey, shiftKey } = e;

      if ((ctrlKey || metaKey) && key.toLowerCase() === 's') {
        e.preventDefault();
        if (shiftKey) saveFileAs();
        else saveFile();
        return;
      }

      if (key === 'Tab') {
        e.preventDefault();
        applyTab(shiftKey);
        return;
      }

      if (OPENERS.has(key)) {
        e.preventDefault();
        handleBracket(key);
        return;
      }

      if (
        ASYM_CLOSERS.has(key) &&
        textarea.selectionStart === textarea.selectionEnd &&
        textarea.value[textarea.selectionStart] === key
      ) {
        e.preventDefault();
        textarea.selectionStart = textarea.selectionEnd = textarea.selectionStart + 1;
        syncStatus();
      }
    }

    const failed = (title, error) => Notify.show({ title: _t(title), body: error.message, type: 'error', appName: 'TextEdit' });

    async function writeTo(target) {
      await fs.writeFile(target, textarea.value, 'utf8');
      file.path = target;
      file.name = path.basename(target);
      file.modified = false;
      syncStatus();
      Notify.show({ title: _t('apps.textedit.savedTitle'), body: file.name, type: 'success', appName: 'TextEdit' });
    }

    async function load(target) {
      textarea.value = await fs.readFile(target, 'utf8');
      file.path = target;
      file.name = path.basename(target);
      file.modified = false;
      syncGutter();
      syncStatus();
    }

    const dialogFolder = () => (file.path ? path.dirname(file.path) : os.homedir());

    async function saveFile() {
      try {
        if (file.path) await writeTo(file.path);
        else await saveFileAs();
      } catch (error) {
        failed('apps.textedit.saveFailed', error);
      }
    }

    async function saveFileAs() {
      try {
        const picked = await SystemDialogs.save({ title: _t('apps.textedit.saveAsDialogTitle'), suggestedName: file.name, startPath: dialogFolder() });
        if (picked) await writeTo(picked.path);
      } catch (error) {
        failed('apps.textedit.saveFailed', error);
      }
    }

    async function openFile() {
      try {
        const picked = await SystemDialogs.open({ title: _t('apps.textedit.openFileDialogTitle'), startPath: dialogFolder() });
        if (picked) await load(picked.path);
      } catch (error) {
        failed('apps.textedit.openFailedTitle', error);
      }
    }

    const menuIcon = name => createEl('span', { innerHTML: svgIcon(name, 14) });
    function menuEntries() {
      return [
        { label: _t('apps.textedit.context.cut'), icon: menuIcon('scissors'), shortcut: 'Ctrl+X', action: doCut },
        { label: _t('apps.textedit.context.copy'), icon: menuIcon('copy'), shortcut: 'Ctrl+C', action: doCopy },
        { label: _t('apps.textedit.context.paste'), icon: menuIcon('documents'), shortcut: 'Ctrl+V', action: doPaste },
        'separator',
        {
          label: _t('apps.textedit.context.selectAll'), icon: menuIcon('maximize'), shortcut: 'Ctrl+A',
          action: () => { textarea.focus(); textarea.select(); }
        },
        'separator',
        {
          label: _t('apps.textedit.context.wordCount'), icon: menuIcon('info'),
          action: () => {
            const n = countWords(textarea.value);
            Notify.show({
              title: _t('apps.textedit.context.wordCount'),
              body: n !== 1 ? _t('apps.textedit.wordCountMany', { count: n }) : _t('apps.textedit.wordCountOne', { count: n }),
              type: 'info', appName: 'TextEdit'
            });
          }
        }
      ];
    }

    saveBtn.addEventListener('click', saveFile, { signal });
    saveAsBtn.addEventListener('click', saveFileAs, { signal });
    openBtn.addEventListener('click', openFile, { signal });
    options?.novaLibraries?.import('os.nova-ui').then(kit => {
      if (signal.aborted) return;
      const menu = kit.NovaUI.createNovaContextMenu(editorWrap, menuEntries);
      signal.addEventListener('abort', menu.destroy, { once: true });
    }).catch(error => console.error('[TextEdit] Context menu unavailable:', error));
    editorWrap.addEventListener('click', e => {
      // v8 ignore: trailing if in a callback — v8 block coverage cannot see the
      // false path (no following statement); both paths run in the e2e suite.
      /* v8 ignore start */
      if (e.target === gutter) textarea.focus();
      /* v8 ignore stop */
    }, { signal });

    textarea.addEventListener('input', () => { file.modified = true; scheduleUpdate(); }, { signal, passive: true });
    textarea.addEventListener('scroll', () => { gutter.scrollTop = textarea.scrollTop; }, { signal, passive: true });
    textarea.addEventListener('click', syncStatus, { signal, passive: true });
    textarea.addEventListener('keyup', syncStatus, { signal, passive: true });
    textarea.addEventListener('keydown', onKeydown, { signal });

    if (typeof ResizeObserver === 'function') {
      const gutterResizeObserver = new ResizeObserver(() => {
        // v8 ignore: trailing if in a callback — the false path is invisible to
        // v8 block coverage; both paths run in the e2e suite.
        /* v8 ignore start */
        if (wordWrapEnabled) syncGutter();
        /* v8 ignore stop */
      });
      gutterResizeObserver.observe(textarea);
      signal.addEventListener('abort', () => gutterResizeObserver.disconnect(), { once: true });
    }

    // Desktop-opened files can arrive with only a fileId, which is the absolute path.
    const requested = options?.path || options?.filePath
      || (options?.fileId?.startsWith?.('/') ? options.fileId : null);
    if (options && Object.hasOwn(options, 'initialContent')) {
      textarea.value = String(options.initialContent ?? '');
    } else if (requested) {
      load(requested).catch(error => failed('apps.textedit.openFailedTitle', error));
    }

    // Live re-localisation — re-translate ONLY the toolbar buttons, the status
    // bar text and the editor's aria label. The textarea's content (the
    // user's unsaved document), its caret and the modified flag are never
    // touched; only static labels are refreshed.
    function relabelUI() {
      saveBtn.textContent = _t('common.save');
      saveBtn.title = _t('apps.textedit.saveButtonTitle');
      saveAsBtn.textContent = _t('apps.textedit.saveAsButton');
      saveAsBtn.title = _t('apps.textedit.saveAsButtonTitle');
      openBtn.textContent = _t('apps.textedit.openButton');
      openBtn.title = _t('apps.textedit.openButtonTitle');
      wrapBtn.textContent = _t('apps.textedit.wordWrap');
      wrapBtn.title = _t('apps.textedit.wordWrapTitle');
      textarea.setAttribute('aria-label', _t('apps.textedit.editorAria'));
      syncStatus();
    }
    const localeHandler = () => {
      try {
        window.NovaI18n?.applyStaticDom?.(content);
        relabelUI();
      } catch (error) {
        console.warn('[TextEdit] Language change re-render failed:', error);
      }
    };
    typeof OS !== 'undefined' && OS.events?.on?.('languageChanged', localeHandler);
    state.cleanups.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));

    syncGutter();
    syncStatus();
    updateWordWrap();
    requestAnimationFrame(() => textarea.focus());
  },

  async onDrop(droppedFile, _state) {
    try {
      const fs = require('fs').promises;
      const path = require('path');
      if (!droppedFile.name || path.basename(droppedFile.name) !== droppedFile.name) {
        throw new Error(_t('apps.textedit.invalidDropName'));
      }
      const destination = path.join(require('os').homedir(), droppedFile.name);
      await fs.writeFile(destination, await droppedFile.text(), { encoding: 'utf8', flag: 'wx' });
      WM.createWindow('com.nbosp.textedit', { path: destination });
      Notify.show({ title: _t('apps.textedit.fileOpened'), body: droppedFile.name, type: 'success', appName: 'TextEdit' });
    } catch (err) {
      Notify.show({
        title: _t('common.error'),
        body: err?.message ?? _t('apps.textedit.failedToOpen'),
        type: 'error',
        appName: 'TextEdit'
      });
    }
  }
});