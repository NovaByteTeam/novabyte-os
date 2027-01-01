(function () {
'use strict';

// The kit-styled terminal, running the system shell.
const MAX_HISTORY = 500;
const LINUX_HELP_FUNCTION = [
  'help() {',
  '  printf "%s\\n" "NovaByte Terminal runs the system shell."',
  '  printf "%s\\n" "Common commands: ls cd pwd mkdir rm cp mv cat grep find echo printf"',
  '  printf "%s\\n" "clear (or cls, Ctrl+L) clears the screen."',
  '  if [ -n "$1" ]; then',
  '    command -v "$1" 2>/dev/null || printf "No command found: %s\\n" "$1"',
  '  else',
  '    printf "%s\\n" "Use help NAME or command -v NAME to look up a command."',
  '  fi',
  '}',
  'commands() { help "$@"; }',
  ''
].join('\n');

// Typed `clear` would only print escape codes, which append() strips, so the
// Linux terminal handles these itself instead of sending them to the shell.
const CLEAR_COMMANDS = new Set(['clear', 'cls']);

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


function selectAllInOutput(tab) {
  if (!tab?.output) return;
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(tab.output);
  selection.removeAllRanges();
  selection.addRange(range);
}

function quoteShellArgument(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function mountTerminal(content, state, options = {}) {
  const { spawn } = require('child_process');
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
  const pane = createEl('nova-vstack', { className: 'shell-pane', expand: true, gap: '0' });
  const output = createEl('div', { className: 'shell-output', role: 'log', 'aria-label': _t('apps.terminal.outputAria') });
  const inputRow = createEl('nova-hstack', { className: 'shell-input-line', wrap: 'nowrap', gap: '6', padding: '4 12 8' });
  const prompt = createEl('span', { className: 'shell-prompt', textContent: `${os.userInfo().username}@novabyte:$` });
  const input = createEl('input', {
    className: 'shell-input',
    'aria-label': _t('apps.terminal.shellCommandAria'),
    autocomplete: 'off',
    spellcheck: 'false',
  });
  inputRow.append(prompt, input);
  pane.append(output, inputRow);
  root.append(pane);
  content.replaceChildren(root);
  pane.addEventListener('click', () => {
    if (!window.getSelection?.().toString()) input.focus();
  }, { signal: controller.signal });

  const MAX_LOG_CHARS = 200000;
  const prefix = `${os.userInfo().username}@novabyte:$`;
  const logNode = document.createTextNode('');
  const banner = createEl('div', { className: 'shell-banner' });
  banner.append(
    createEl('span', { className: 'shell-bold shell-blue', textContent: _t('apps.terminal.name') }),
    createEl('span', { className: 'shell-dim', textContent: `  ${_t('apps.terminal.welcomeSub', { version: OS?.version, user: os.userInfo().username })}` }),
  );
  output.replaceChildren(banner, logNode);

  let pending = '';
  let flushQueued = false;
  const flush = () => {
    flushQueued = false;
    logNode.appendData(pending);
    pending = '';
    const excess = logNode.length - MAX_LOG_CHARS;
    if (excess > 0) logNode.deleteData(0, excess);
    output.scrollTop = output.scrollHeight;
  };
  const append = chunk => {
    pending += chunk.toString()
      .replace(/\x1B(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1B\\))/g, '')
      .replace(/\r\n?/g, '\n');
    if (!flushQueued) {
      flushQueued = true;
      requestAnimationFrame(flush);
    }
  };

  const sandboxArgs = () => {
    const args = [
      '--bind', '/', '/',
      '--dev', '/dev',
      '--proc', '/proc',
      '--tmpfs', '/tmp',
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
      '--', '/bin/sh'
    );
    return args;
  };

  let shell = null;
  const startShell = () => {
    const child = isolated
      ? spawn('bwrap', sandboxArgs(), {
        cwd: home,
        env: { ...process.env, HOME: home, TERM: process.env.TERM || 'xterm-256color', PS1: '' },
        stdio: ['pipe', 'pipe', 'pipe'],
        detached: true
      })
      : spawn('/bin/sh', [], {
        cwd: home,
        env: { ...process.env, HOME: home, TERM: process.env.TERM || 'xterm-256color', PS1: '' },
        stdio: ['pipe', 'pipe', 'pipe'],
        detached: true
      });
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    child.stdin.on('error', () => {});
    child.on('error', error => append(_t('apps.terminal.terminalError', { message: error.message })));
    child.on('close', code => {
      if (shell === child) shell = null;
      append(_t('apps.terminal.shellExited', { status: code ?? _t('apps.terminal.unknownStatus') }));
    });
    shell = child;
    child.stdin.write(LINUX_HELP_FUNCTION);
  };
  const clearLog = () => {
    banner.remove();
    logNode.data = '';
    pending = '';
  };
  const signalGroup = signal => {
    if (!shell || !shell.pid) return;
    try {
      process.kill(-shell.pid, signal);
    } catch {
      // group already gone
    }
  };

  startShell();
  if (typeof options.runScriptPath === 'string' && options.runScriptPath) {
    const command = `/bin/bash -- ${quoteShellArgument(path.resolve(options.runScriptPath))}`;
    append(`${prefix} ${command}\n`);
    shell.stdin.write(`${command}\n`);
  }
  const history = [];
  let historyIdx = -1;
  input.addEventListener('keydown', event => {
    // Keeps Ctrl+L and friends from also triggering OS shortcuts.
    event.stopPropagation();
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const step = event.key === 'ArrowUp' ? 1 : -1;
      historyIdx = Math.max(-1, Math.min(historyIdx + step, history.length - 1));
      input.value = history[historyIdx] ?? '';
    } else if (event.key === 'Enter') {
      const command = input.value;
      if (!shell) {
        startShell();
        input.value = '';
        if (!command.trim()) return;
      } else if (!command.trim()) {
        return;
      }
      if (CLEAR_COMMANDS.has(command.trim())) {
        clearLog();
        input.value = '';
        return;
      }
      history.unshift(command);
      history.length = Math.min(history.length, MAX_HISTORY);
      historyIdx = -1;
      append(`\n${prefix} ${command}\n`);
      shell.stdin.write(`${command}\n`);
      input.value = '';
    } else if (event.key === 'c' && event.ctrlKey) {
      event.preventDefault();
      signalGroup('SIGINT');
      append('^C\n');
    } else if (event.ctrlKey && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      clearLog();
    }
  }, { signal: controller.signal });
  state.cleanups = Array.isArray(state.cleanups) ? state.cleanups : [];
  state.cleanups.push(() => {
    controller.abort();
    signalGroup('SIGKILL');
  });

  const menuIcon = name => createEl('span', { innerHTML: svgIcon(name, 14) });
  const notifyError = (title, error) => Notify.show({ title: _t(title), body: error.message, type: 'error', appName: 'Terminal' });
  function menuEntries() {
    const selected = window.getSelection().toString();
    return [
      ...(selected ? [{ label: _t('apps.terminal.contextCopy'), icon: menuIcon('copy'), action: () => clipboardWrite(selected).catch(error => notifyError('apps.terminal.copyFailedTitle', error)) }, 'separator'] : []),
      { label: _t('apps.terminal.contextPaste'), icon: menuIcon('document'), action: () => clipboardRead().then(text => { input.value += text; input.focus(); }).catch(error => notifyError('apps.terminal.pasteFailedTitle', error)) },
      { label: _t('apps.terminal.contextClear'), icon: menuIcon('trash'), shortcut: 'Ctrl+L', action: clearLog },
      'separator',
      { label: _t('apps.terminal.contextSelectAll'), icon: menuIcon('maximize'), action: () => selectAllInOutput({ output }) },
    ];
  }
  options.novaLibraries?.import('os.nova-ui').then(kit => {
    if (controller.signal.aborted) return;
    const menu = kit.NovaUI.createNovaContextMenu(root, menuEntries);
    controller.signal.addEventListener('abort', menu.destroy, { once: true });
  }).catch(error => console.error('[Terminal] Context menu unavailable:', error));

  const relabelUI = () => {
    output.setAttribute('aria-label', _t('apps.terminal.outputAria'));
    input.setAttribute('aria-label', _t('apps.terminal.shellCommandAria'));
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

  requestAnimationFrame(() => input.focus());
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
