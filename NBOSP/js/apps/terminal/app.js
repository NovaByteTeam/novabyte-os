(function () {
'use strict';

// xterm.js on a real PTY, running the system shell.
async function clipboardRead() {
  if (typeof window.nova?.ipc === 'function') {
    try {
      const result = await window.nova.ipc('nova:clipboard:read', {});
      if (result?.success) return result.text || '';
      const code = result?.error?.code || result?.errorCode || result?.code;
      if (code && code !== 'PERMISSION_DENIED' && !navigator.clipboard?.readText) {
        throw new Error(result?.error?.message || String(code));
      }
    } catch (err) {
      if (err?.code !== 'PERMISSION_DENIED' && !navigator.clipboard?.readText) throw err;
    }
  }
  if (navigator.clipboard?.readText) return navigator.clipboard.readText();
  throw new Error(_t('apps.terminal.clipboardReadUnavailable'));
}

async function clipboardWrite(text) {
  if (typeof window.nova?.ipc === 'function') {
    try {
      const result = await window.nova.ipc('nova:clipboard:write', { text: String(text) });
      if (result?.success) return true;
      const code = result?.error?.code || result?.errorCode || result?.code;
      if (code && code !== 'PERMISSION_DENIED' && !navigator.clipboard?.writeText) {
        throw new Error(result?.error?.message || String(code));
      }
    } catch (err) {
      if (err?.code !== 'PERMISSION_DENIED' && !navigator.clipboard?.writeText) throw err;
    }
  }
  if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(String(text)); return true; }
  throw new Error(_t('apps.terminal.clipboardWriteUnavailable'));
}


function quoteShellArgument(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function mountTerminal(content, state, options = {}) {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const home = typeof FS !== 'undefined' && typeof FS.rootId === 'string'
    ? path.resolve(FS.rootId)
    : path.resolve(os.homedir());
  const scope = window.NovaUserScope;
  const isolated = typeof scope?.enabled === 'function' && scope.enabled();
  const usersRoot = path.join(path.resolve(os.homedir()), 'users');
  const sharedRoot = FS?.specialFolders?.shared;
  const controller = new AbortController();
  const root = createEl('nova-vstack', { className: 'shell-container', height: '100%', gap: '0' });
  const output = createEl('div', { className: 'shell-output', role: 'log', 'aria-label': _t('apps.terminal.outputAria') });
  content.replaceChildren(root);
  root.append(output);

  let pty, Terminal, FitAddon, xtermCss;
  try {
    // node-pty is a native module, so a bad build must not stop the app from opening.
    pty = require('node-pty');
    ({ Terminal } = require('@xterm/xterm'));
    ({ FitAddon } = require('@xterm/addon-fit'));
    xtermCss = fs.readFileSync(require.resolve('@xterm/xterm/css/xterm.css'), 'utf8');
  } catch (error) {
    console.error('[Terminal] Could not load the terminal modules:', error);
    output.textContent = _t('apps.terminal.terminalError', { message: error.message });
    return;
  }
  root.append(createEl('style', { textContent: xtermCss }));

  const style = getComputedStyle(output);
  const term = new Terminal({
    cursorBlink: true,
    scrollback: 5000,
    fontFamily: style.fontFamily || 'monospace',
    fontSize: 13,
    theme: { background: style.backgroundColor, foreground: style.color, cursor: style.color },
  });
  const fitAddon = new FitAddon();
  term.loadAddon(fitAddon);
  term.open(output);
  fitAddon.fit();
  term.writeln(`\x1b[1;34m${_t('apps.terminal.name')}\x1b[0m  \x1b[2m${_t('apps.terminal.welcomeSub', { version: OS?.version, user: os.userInfo().username })}\x1b[0m`);

  const shellBin = fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
  const sandboxArgs = () => {
    const args = [
      '--ro-bind', '/', '/',
      '--dev', '/dev',
      '--proc', '/proc',
      '--tmpfs', '/tmp',
      '--die-with-parent',
      // Before the masks, so a home that contains other accounts cannot re-expose them.
      '--bind', home, home,
    ];
    for (const entry of fs.readdirSync(usersRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const accountHome = path.join(usersRoot, entry.name);
      const relativeHome = path.relative(accountHome, home);
      const containsHome = relativeHome === '' ||
        (!relativeHome.startsWith('..' + path.sep) &&
          relativeHome !== '..' && !path.isAbsolute(relativeHome));
      if (!containsHome) args.push('--tmpfs', accountHome);
    }
    if (typeof sharedRoot === 'string' && path.isAbsolute(sharedRoot)) {
      args.push('--bind', sharedRoot, sharedRoot);
    }
    args.push(
      '--chdir', home,
      '--setenv', 'HOME', home,
      '--setenv', 'TMPDIR', '/tmp',
      '--', shellBin
    );
    return args;
  };

  let shell = null;
  const startShell = () => {
    try {
      // Isolated accounts only ever get the sandboxed shell; there is no fallback.
      const child = pty.spawn(isolated ? 'bwrap' : shellBin, isolated ? sandboxArgs() : [], {
        name: 'xterm-256color',
        cols: term.cols,
        rows: term.rows,
        cwd: home,
        env: { ...process.env, HOME: home, TERM: 'xterm-256color' },
      });
      child.onData(data => { if (!controller.signal.aborted) term.write(data); });
      child.onExit(({ exitCode }) => {
        if (shell !== child || controller.signal.aborted) return;
        shell = null;
        term.writeln(`\r\n${_t('apps.terminal.shellExited', { status: exitCode ?? _t('apps.terminal.unknownStatus') })}`);
        term.writeln('Press Enter to start a new session.');
      });
      shell = child;
    } catch (error) {
      term.writeln(`\r\n${_t('apps.terminal.terminalError', { message: error.message })}`);
    }
  };

  startShell();
  if (typeof options.runScriptPath === 'string' && options.runScriptPath) {
    shell?.write(`/bin/bash -- ${quoteShellArgument(path.resolve(options.runScriptPath))}\r`);
  }
  term.onData(data => {
    if (shell) shell.write(data);
    else if (data === '\r') startShell();
  });

  const copy = text => clipboardWrite(text).catch(error => notifyError('apps.terminal.copyFailedTitle', error));
  // term.paste applies bracketed paste, so multi-line text is not run line by line.
  const paste = () => clipboardRead()
    .then(text => { if (!controller.signal.aborted) { term.paste(text); term.focus(); } })
    .catch(error => notifyError('apps.terminal.pasteFailedTitle', error));
  term.attachCustomKeyEventHandler(event => {
    // Keeps Ctrl+L and friends from also triggering OS shortcuts.
    event.stopPropagation();
    const key = event.key.toLowerCase();
    if (!event.ctrlKey || !event.shiftKey || (key !== 'c' && key !== 'v')) return true;
    // preventDefault stops the browser's own paste from pasting a second time.
    event.preventDefault();
    if (event.type === 'keydown') {
      if (key === 'v') paste();
      else if (term.hasSelection()) copy(term.getSelection());
    }
    return false;
  });

  const resizeObserver = new ResizeObserver(() => {
    if (!output.clientWidth || !output.clientHeight) return;
    fitAddon.fit();
    shell?.resize(term.cols, term.rows);
  });
  resizeObserver.observe(output);

  state.cleanups = Array.isArray(state.cleanups) ? state.cleanups : [];
  state.cleanups.push(() => {
    controller.abort();
    resizeObserver.disconnect();
    shell?.kill();
    term.dispose();
  });

  const menuIcon = name => createEl('span', { innerHTML: svgIcon(name, 14) });
  const notifyError = (title, error) => Notify.show({ title: _t(title), body: error.message, type: 'error', appName: 'Terminal' });
  function menuEntries() {
    const selected = term.getSelection();
    return [
      ...(selected ? [{ label: _t('apps.terminal.contextCopy'), icon: menuIcon('copy'), action: () => copy(selected) }, 'separator'] : []),
      { label: _t('apps.terminal.contextPaste'), icon: menuIcon('document'), action: paste },
      { label: _t('apps.terminal.contextClear'), icon: menuIcon('trash'), shortcut: 'Ctrl+L', action: () => term.clear() },
      'separator',
      { label: _t('apps.terminal.contextSelectAll'), icon: menuIcon('maximize'), action: () => term.selectAll() },
    ];
  }
  options.novaLibraries?.import('os.nova-ui').then(kit => {
    if (controller.signal.aborted) return;
    const menu = kit.NovaUI.createNovaContextMenu(root, menuEntries);
    controller.signal.addEventListener('abort', menu.destroy, { once: true });
  }).catch(error => console.error('[Terminal] Context menu unavailable:', error));

  const relabelUI = () => {
    output.setAttribute('aria-label', _t('apps.terminal.outputAria'));
  };
  const localeHandler = () => {
    try {
      window.NovaI18n?.applyStaticDom?.(content);
      relabelUI();
    } catch (error) {
      console.warn('[Terminal] Language change re-render failed:', error);
    }
  };
  typeof OS !== 'undefined' && OS.events?.on?.('languageChanged', localeHandler);
  state.cleanups.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));

  requestAnimationFrame(() => term.focus());
}

// --- App registration ---------------------------------------------------------

(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.terminal',
  name: 'Terminal',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Terminal',
  defaultSize: [700, 460],
  minSize: [420, 260],

  init(content, state, options = {}) {
    mountTerminal(content, state, options);
  }
});
})();
