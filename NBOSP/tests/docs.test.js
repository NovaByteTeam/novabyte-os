// @vitest-environment happy-dom

import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, URL as NodeURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { HtmlValidate } from 'html-validate';
import { JSDOM } from 'jsdom';
import AppSandbox from '../js/platform/security/app-sandbox.js';

const REPO_ROOT = path.resolve(fileURLToPath(new NodeURL('../..', import.meta.url)));
const DOCS_DIR = path.join(REPO_ROOT, 'docs');
const DOC_FILES = [
  // Every markdown document in docs/, including the internal users-and-sessions.md
  // implementation reference: it is not an app API contract, but its fences
  // are linted like every other doc (JSON fences must parse, languages must
  // be declared and supported).
  'api-reference.md',
  'examples.md',
  'build.md',
  'linking.md',
  'guide.md',
  'nova-ui.md',
  'nova-rich-text.md',
  'nova-charts.md',
  'README.md',
  'index.md',
  'nxf.md',
  'permissions.md',
  'legacy-and-removed.md',
  'internal/users-and-sessions.md',
  'internal/iframe-runtime.md',
];

const DOC_ALIASES = {
  'guide.md': 'app/guide.md',
  'build.md': 'app/build.md',
  'nxf.md': 'app/nxf.md',
  'linking.md': 'app/linking.md',
  'legacy-and-removed.md': 'app/legacy-and-removed.md',
  'nova-charts.md': 'ui/nova-charts.md',
  'nova-rich-text.md': 'ui/nova-rich-text.md',
};

const DOC_CONCATENATIONS = {
  'examples.md': [
    { file: 'app/examples/index.md' },
    { file: 'app/examples/startup.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/hello-world.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/storage.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/files.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/notifications.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/networking.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/alarms.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/background.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/push.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/app-ipc.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/share-target.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/secrets.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/surfaces.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/registry.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/intents.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/providers.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/nested-webview.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/backup.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/dev-workflow.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/speech.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/lifecycle.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/settings-geolocation.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/media.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/mail.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/admin.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/vpn.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/app-management.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/context-menus.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/nxf.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/nested-webview-element.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/root.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/autostart.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/raw-ipc-lifecycle.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/raw-ipc-filesystem.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/raw-ipc-storage.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/raw-ipc-notifications.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/raw-ipc-registry.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/raw-ipc-networking.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/raw-ipc-events.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/compatibility.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/host-services.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/nova-ui.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/nova-ui-layout.md', normalize: 'h1-to-h2' },
    { file: 'app/examples/cross-reference.md', normalize: 'h1-to-h2' },
  ],
  'api-reference.md': [
    { file: 'reference/index.md' },
    { file: 'reference/calling-conventions.md', normalize: 'h1-to-h2' },
    { file: 'reference/v1-facade.md', normalize: 'h1-to-h2' },
    { file: 'reference/v2-facade.md', normalize: 'h1-to-h2' },
    { file: 'reference/raw-channels.md', normalize: 'h1-to-h2' },
    { file: 'reference/events.md', normalize: 'h1-to-h2' },
    { file: 'reference/limits.md', normalize: 'h1-to-h2' },
    { file: 'reference/errors.md', normalize: 'h1-to-h2' },
    { file: 'reference/legacy.md', normalize: 'h1-to-h2' },
    { file: 'reference/nova-ui.md', normalize: 'h1-to-h2' },
    { file: 'reference/system-libraries.md', normalize: 'h1-to-h2' },
    { file: 'reference/task-map.md', normalize: 'h1-to-h2' },
  ],
  'permissions.md': [
    { file: 'app/permissions/index.md' },
    { file: 'app/permissions/catalog-filesystem.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-network.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-email.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-calendar.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-contacts.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-device.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-data.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-apps.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-system.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-admin.md', normalize: 'permissions-category' },
    { file: 'app/permissions/catalog-sandbox.md', normalize: 'permissions-category' },
    { file: 'app/permissions/legacy.md', normalize: 'h1-to-h2' },
    { file: 'app/permissions/quick-reference.md', normalize: 'h1-to-h2' },
  ],
  'nova-ui.md': [
    { file: 'ui/nova-ui/index.md' },
    { file: 'ui/nova-ui/declaring.md', normalize: 'h1-to-h2' },
    { file: 'ui/nova-ui/tokens.md', normalize: 'h1-to-h2' },
    { file: 'ui/nova-ui/components.md', normalize: 'h1-to-h2' },
    { file: 'ui/nova-ui/helpers.md', normalize: 'h1-to-h2' },
    { file: 'ui/nova-ui/styling.md', normalize: 'h1-to-h2' },
    { file: 'ui/nova-ui/things.md', normalize: 'h1-to-h2' },
    { file: 'ui/nova-ui/troubleshooting.md', normalize: 'h1-to-h2' },
    { file: 'ui/nova-ui/companions.md', normalize: 'h1-to-h2' },
  ],
};
const SUPPORTED_FENCES = new Set([
  'js', 'json', 'html', 'text', 'bash', 'sh', 'powershell',
]);
const HTML_VALIDATOR = new HtmlValidate({
  rules: {
    'no-dup-attr': 'error',
    'no-dup-id': 'error',
    'element-permitted-parent': 'error',
    'element-required-content': 'error',
  },
});

function normalizeHeadingLevels(source, mode) {
  let fenced = false;
  return source.split('\n').map(line => {
    if (line.startsWith('```')) {
      fenced = !fenced;
      return line;
    }
    if (fenced) return line;
    const match = line.match(/^(#{1,6}) /);
    if (!match) return line;
    const level = match[1].length;
    if (mode === 'permissions-category') {
      if (level === 1) return `### ${line.slice(2)}`;
      if (level === 2) return `### ${line.slice(3)}`;
      if (level === 3) return `#### ${line.slice(4)}`;
      return line;
    }
    if (mode === 'h1-to-h2') {
      return `${'#'.repeat(Math.min(level + 1, 6))} ${line.slice(level + 1)}`;
    }
    return line;
  }).join('\n');
}

function readDoc(name) {
  const concatenation = DOC_CONCATENATIONS[name];
  if (concatenation) {
    return concatenation.map(({ file, normalize }) => {
      let source = readDoc(file);
      if (normalize) source = normalizeHeadingLevels(source, normalize);
      return source;
    }).join('\n\n').replace(/\r\n/g, '\n');
  }
  const file = DOC_ALIASES[name] ?? name;
  return readFileSync(path.join(DOCS_DIR, file), 'utf8').replace(/\r\n/g, '\n');
}

function readFences(source) {
  const fences = [];
  const pattern = /^[ \t]{0,3}```([^\r\n`]*)\r?\n([\s\S]*?)^[ \t]{0,3}```[ \t]*$/gm;
  for (const match of source.matchAll(pattern)) {
    fences.push({
      language: match[1].trim().toLowerCase(),
      source: match[2].trim(),
    });
  }
  return fences;
}

function findJavaScriptExample(file, marker) {
  const example = readFences(readDoc(file))
    .find(fence => fence.language === 'js' && fence.source.includes(marker));
  if (!example) throw new Error(`JavaScript example not found in ${file}: ${marker}`);
  return example.source;
}

function normalizeJavaScript(source) {
  return source.replace(
    /^\s*export\s+(?=(?:async\s+)?function|const|let|class)\s*/gm,
    '',
  );
}

function extractPermissionNames(source) {
  return [...source.matchAll(/^\s*[A-Z][A-Z0-9_]+\s*:\s*'([^']+)'/gm)]
    .map(match => match[1])
    .filter((value, index, values) => values.indexOf(value) === index)
    .sort();
}

function extractPublicIpcChannels(ipcSource) {
  const forbiddenMatch = ipcSource.match(
    /const GUEST_FORBIDDEN_IPC_APIS = new Set\(\[([\s\S]*?)\n  \]\);/,
  );
  const forbidden = new Set(
    [...(forbiddenMatch?.[1].matchAll(/'([^']+)'/g) || [])]
      .map(match => match[1]),
  );
  const handlersMatch = ipcSource.match(
    /const API_HANDLERS = \{([\s\S]*?)\n  \};/,
  );
  const channels = new Set();
  if (handlersMatch) {
    for (const match of handlersMatch[1].matchAll(/['"]([^'"]*nova:[^'"]+)['"]\s*:/g)) {
      channels.add(match[1]);
    }
    for (const match of handlersMatch[1].matchAll(/get\s+['"]([^'"]*nova:[^'"]+)['"]/g)) {
      channels.add(match[1]);
    }
  }
  for (const match of ipcSource.matchAll(/'?(nova:vfs:[a-z0-9:-]+)'?\s*:/g)) {
    channels.add(match[1]);
  }
  for (const channel of [...channels]) {
    if (forbidden.has(channel) || channel === 'nova:audit:eval') channels.delete(channel);
  }
  return [...channels].sort();
}

function sorted(values) {
  return [...values].sort();
}

function getPublicMemberPaths(value, prefix = '', paths = [], seen = new WeakSet()) {
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null || seen.has(value)) {
    return paths;
  }
  seen.add(value);
  for (const key of Object.keys(value)) {
    const memberPath = prefix ? `${prefix}.${key}` : key;
    paths.push(memberPath);
    getPublicMemberPaths(value[key], memberPath, paths, seen);
  }
  return paths;
}

function evaluateCapabilityShim(nestedWebviewOptedIn = true) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://app.local/index.html',
    runScripts: 'outside-only',
  });
  const script = AppSandbox._internal.buildCapabilityShim(nestedWebviewOptedIn)
    .replace(/^<script>/, '')
    .replace(/<\/script>\s*$/, '');
  vm.runInContext(script, dom.getInternalVMContext());
  return dom;
}

function evaluateCapabilityShimWithIpc(responder, nestedWebviewOptedIn = true) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://app.local/index.html',
    runScripts: 'outside-only',
  });
  dom.window.__docsIpcCalls = [];
  dom.window.__docsIpcResponder = responder;
  const source = AppSandbox._internal.buildCapabilityShim(nestedWebviewOptedIn)
    .replace(/^<script>/, '')
    .replace(/<\/script>\s*$/, '');
  const ipcStub = `  function ipc(type, payload) {
    window.__docsIpcCalls.push({ type: type, payload: payload });
    return Promise.resolve(window.__docsIpcResponder(type, payload));
  }

  // Responses`;
  const script = source.replace(
    /  function ipc\(type, payload\) \{[\s\S]*?\n  \}\n\n  \/\/ Responses/,
    ipcStub,
  );
  if (script === source) throw new Error('Could not install the capability-shim IPC test stub');
  vm.runInContext(script, dom.getInternalVMContext());
  return dom;
}

function makeMockNovaBridge({ denyNotification = false, runtimeWindow = null } = {}) {
  const calls = [];
  const violations = [];
  const callbackCalls = [];
  const handlerResults = [];
  const errors = [];
  let permissionErrorCodeRead = false;
  const storage = new Map();
  const off = () => {};
  const textElement = {
    textContent: '',
    value: '',
    disabled: false,
    addEventListener() {},
    focus() {},
    setAttribute() {},
  };
  const eventDetail = {
    'url-change': { url: 'https://example.test/', previousUrl: '' },
    'title-change': { title: 'Example', previousTitle: '' },
    'state-change': {
      url: 'https://example.test/',
      title: 'Example',
      loading: false,
      canGoBack: false,
      canGoForward: false,
    },
    'navigation-error': {
      url: 'https://example.test/',
      isTopLevel: true,
      reason: '',
      errorCode: null,
      errorDescription: '',
    },
  };

  function invokeCallback(name, callback, payload) {
    if (typeof callback !== 'function') {
      violations.push(`${name} requires a callback function`);
      return undefined;
    }
    callbackCalls.push({ name, payload });
    return callback(payload);
  }

  function record(path, args) {
    const name = path.join('.');
    calls.push({ name, args });
    if (name === 'nova.ipc') {
      if (typeof args[0] !== 'string' || !args[0].startsWith('nova:')) {
        violations.push(`nova.ipc requires a nova:* channel string: ${String(args[0])}`);
      }
      if (args[1] !== undefined && (!args[1] || typeof args[1] !== 'object' || Array.isArray(args[1]))) {
        violations.push('nova.ipc payload must be a plain object');
      }
    }
    if (name.endsWith('.permissions.request')
      && (typeof args[0] !== 'string' || typeof args[1] !== 'string')) {
      violations.push(`${name} requires permission and reason strings`);
    }
    if (name.endsWith('.alarms.create') && (!args[0] || Number(Boolean(args[0].when)) === Number(Boolean(args[0].periodMinutes)))) {
      violations.push('alarms.create requires exactly one of when or periodMinutes');
    }
    if (name.endsWith('.storage.set')
      && (typeof args[0] !== 'string' || typeof args[1] === 'function')) {
      violations.push('storage.set requires a string key and JSON value');
    }
    if (name.endsWith('.notifications.post')
      && (!args[0] || typeof args[0] !== 'object'
        || typeof args[0].title !== 'string' || typeof args[0].body !== 'string')) {
      violations.push('notifications.post requires an object with string title and body');
    }
    if (name.endsWith('.net.websocket')
      && (typeof args[0] !== 'string' || !/^wss?:\/\//.test(args[0]))) {
      violations.push('net.websocket requires a ws: or wss: URL string');
    }
    if (name.endsWith('.ipc.provide')
      && (typeof args[0] !== 'string' || typeof args[1] !== 'function')) {
      violations.push('ipc.provide requires an endpoint string and handler function');
    }
    if (name.endsWith('.ipc.call')
      && (typeof args[0] !== 'string' || typeof args[1] !== 'string')) {
      violations.push('ipc.call requires target app id and endpoint strings');
    }
    if (name.endsWith('.browser.createView')
      && (!args[0] || !args[0].container || typeof args[0].container !== 'object')) {
      violations.push('browser.createView requires a container element');
    }
  }

  function makeView() {
    return {
      addEventListener(type, callback) {
        const detail = eventDetail[type];
        if (detail) {
          callbackCalls.push({ name: `NovaBrowserView.${type}`, payload: detail });
          callback({ type, detail });
        }
      },
      navigate: async () => {},
      back: async () => {},
      reload: async () => {},
      destroy: async () => {},
    };
  }

  function resultFor(path, args) {
    const name = path.join('.');
    const method = path[path.length - 1];
    if (name === 'nova.ipc') {
      const [channel, payload = {}] = args;
      if (channel === 'nova:storage:set') {
        storage.set(payload.key, payload.value);
        return Promise.resolve({ success: true });
      }
      if (channel === 'nova:storage:get') return Promise.resolve({ value: storage.get(payload.key) ?? null });
      if (channel === 'nova:fs:read') {
        return Promise.resolve({
          success: true,
          id: payload.id || 'file-1',
          name: 'notes.txt',
          path: '/notes.txt',
          data: 'sample',
          encoding: 'utf8',
        });
      }
      if (channel === 'nova:fs:write') return Promise.resolve({ success: true });
      if (channel === 'nova:mail:read') {
        return Promise.resolve({
          success: true,
          action: payload.action || 'messages',
          data: { messages: [], page: 1, limit: 20, total: 0 },
        });
      }
      if (channel === 'nova:mail:delete') {
        return Promise.resolve({ success: true, deleted: payload.uids?.length || 0 });
      }
      if (channel === 'nova:system:info') {
        return Promise.resolve({ success: true, os: { version: '1.0.0' } });
      }
      const error = new Error(`Unmocked Nova IPC channel: ${String(channel)}`);
      error.code = 'UNMOCKED_CHANNEL';
      return Promise.reject(error);
    }
    if (name === 'nova.ipc.provide') {
      const handler = args[1];
      if (typeof handler === 'function') {
        Promise.resolve(invokeCallback(name, handler, {
          endpoint: args[0],
          sourceAppId: 'com.example.caller',
          data: { query: 'Ada' },
        })).then(result => handlerResults.push(result))
          .catch(error => violations.push(`provider callback failed: ${error.message}`));
      }
      return Promise.resolve(off);
    }
    if (name === 'nova.ipc.call') return Promise.resolve({ result: { id: 'contact-1', name: 'Ada' } });
    if (name === 'nova.ipc.onBroadcast') {
      if (typeof args[1] === 'function') {
        invokeCallback(name, args[1], { sourceAppId: 'com.example.sender', data: { noteId: 'note-1' } });
      }
      return Promise.resolve(off);
    }
    if (name === 'nova.ipc.broadcast') return Promise.resolve({ delivered: 1 });
    if (name === 'nova.onEvent' || name === 'novaOS.events.on') {
      const eventName = args[0];
      const data = eventName === 'app:launched'
        ? { appId: 'com.example.hello', name: 'Hello', launchCount: 1 }
        : { volume: 35 };
      invokeCallback(name, args[1], data);
      return Promise.resolve(name === 'nova.onEvent'
        ? { success: true, subscribed: eventName }
        : off);
    }
    if (name === 'NovaLibraries.import') return Promise.resolve({ formatDate: () => 'Jan 1, 2026' });
    if (name === 'novaOS.ready.get') return Promise.resolve({
      appId: 'com.example.hello',
      permissions: ['device:notifications'],
      optionalPermissions: ['clipboard:read'],
      osVersion: '1.0.0',
      securityPatch: '2026-01-01',
      username: null,
    });
    if (name.endsWith('.storage.set')) {
      storage.set(args[0], args[1]);
      return Promise.resolve(undefined);
    }
    if (name.endsWith('.storage.get')) return Promise.resolve(storage.get(args[0]) ?? null);
    if (name.endsWith('.storage.keys')) return Promise.resolve([...storage.keys()].sort());
    if (name.endsWith('.storage.usage')) return Promise.resolve({ usage: 16, budget: 268435456 });
    if (name.endsWith('.appdata.read')) return Promise.resolve({
      data: 'sample', size: 6, modified: '2026-01-01T00:00:00.000Z',
      mimeType: 'text/plain', name: 'todo.txt', id: 'file-1', path: '/data/app/todo.txt',
      created: '2026-01-01T00:00:00.000Z',
    });
    if (name.endsWith('.appdata.list')) return Promise.resolve({ files: [] });
    if (name.endsWith('.files.open')) return Promise.resolve({
      cancelled: false,
      file: { id: 'picked-1', name: 'notes.txt', path: '/notes.txt', mimeType: 'text/plain', size: 4, content: 'note' },
    });
    if (name.endsWith('.files.save')) return Promise.resolve({ cancelled: false, file: { path: '/notes.txt' } });
    if (name.endsWith('.notifications.post')) {
      if (denyNotification) {
        const error = new Error('device:notifications permission required');
        error.code = 'PERMISSION_DENIED';
        errors.push({ name, code: error.code, message: error.message });
        Object.defineProperty(error, 'code', {
          get() {
            permissionErrorCodeRead = true;
            return 'PERMISSION_DENIED';
          },
        });
        return Promise.reject(error);
      }
      return Promise.resolve({
        success: true, posted: true, updated: false, id: 'notif-1', importance: 'high',
      });
    }
    if (name.endsWith('.notifications.consumeActions')) return Promise.resolve({ success: true, actions: [] });
    if (name.endsWith('.net.websocket')) {
      return Promise.resolve({
        wsId: 'ws_mock',
        readyState: 1,
        onMessage(callback) {
          record(['novaOS', 'net', 'websocket', 'onMessage'], [callback]);
          invokeCallback('novaOS.net.websocket.onMessage', callback, { wsId: 'ws_mock', data: 'frame' });
          return off;
        },
        onError(callback) {
          record(['novaOS', 'net', 'websocket', 'onError'], [callback]);
          invokeCallback('novaOS.net.websocket.onError', callback, { wsId: 'ws_mock', error: 'WebSocket error' });
          return off;
        },
        onClose(callback) {
          record(['novaOS', 'net', 'websocket', 'onClose'], [callback]);
          invokeCallback('novaOS.net.websocket.onClose', callback, { wsId: 'ws_mock', code: 1000, reason: 'done', clean: true });
          return off;
        },
        send: async data => { record(['novaOS', 'net', 'websocket', 'send'], [data]); },
        close: async (code, reason) => { record(['novaOS', 'net', 'websocket', 'close'], [code, reason]); },
      });
    }
    if (name === 'nova.websocket') {
      return Promise.resolve({
        onMessage(callback) {
          record(['nova', 'websocket', 'onMessage'], [callback]);
          invokeCallback('nova.websocket.onMessage', callback, 'frame');
          return off;
        },
        send: async data => { record(['nova', 'websocket', 'send'], [data]); },
        close: async () => {},
      });
    }
    if (name.endsWith('.alarms.create')) {
      return Promise.resolve({ success: true, replaced: false, alarm: { name: args[0].name, when: args[0].when ?? null, periodMinutes: args[0].periodMinutes ?? null, scheduledTime: 1767225660000 } });
    }
    if (name.endsWith('.alarms.getAll')) return Promise.resolve([]);
    if (name.endsWith('.alarms.onAlarm')) {
      invokeCallback(name, args[0], { name: 'sync', alarm: { name: 'sync', when: null, periodMinutes: 30, scheduledTime: 1767225660000 }, firedAt: '2026-01-01T00:00:00.000Z' });
      return off;
    }
    if (name.endsWith('.background.onWake')) {
      return Promise.resolve(invokeCallback(name, args[0], { wokeAt: '2026-01-01T00:00:00.000Z', deadlineMs: 10000 }));
    }
    if (name.endsWith('.background.stayAlive')) return Promise.resolve({ enabled: true });
    if (name.endsWith('.push.register')) return Promise.resolve({ token: 'nps_0123456789abcdef0123456789abcdef', endpoint: '/api/push/publish', subscribed: true });
    if (name.endsWith('.push.onMessage')) {
      invokeCallback(name, args[0], { appId: 'com.example.hello', id: 'message-1', title: '', body: '', data: null, sentAt: '2026-01-01T00:00:00.000Z' });
      return off;
    }
    if (name.endsWith('.ipc.provide')) return Promise.resolve(off);
    if (name.endsWith('.share.onInbound')) {
      return invokeCallback(name, args[0], { title: '', text: 'sample', url: '', sourceAppId: null, firedAt: '2026-01-01T00:00:00.000Z' });
    }
    if (name.endsWith('.secrets.get')) return Promise.resolve('secret');
    if (name.endsWith('.secrets.keys')) return Promise.resolve(['api-token']);
    if (name.endsWith('.permissions.request')) return Promise.resolve(true);
    if (name.endsWith('.clipboard.readText')) return Promise.resolve('copied');
    if (name.endsWith('.capabilities.has')) return true;
    if (name.endsWith('.registry.get')) return Promise.resolve(80);
    if (name.endsWith('.registry.stat')) return Promise.resolve({ found: true, type: 'REG_DWORD', data: 80 });
    if (name.endsWith('.registry.list')) return Promise.resolve({ path: args[0], keys: [], values: [] });
    if (name.endsWith('.registry.watch')) {
      invokeCallback(name, args[1], { path: args[0], type: 'REG_DWORD', value: 80, appId: 'com.example.hello', source: 'app' });
      return Promise.resolve(off);
    }
    if (name.endsWith('.app.getLaunchOptions')) return Promise.resolve({ fileIntent: null });
    if (name.endsWith('.calendar.list') || name.endsWith('.contacts.list')) return Promise.resolve([]);
    if (name.endsWith('.mail.account')) return Promise.resolve({ restored: true, type: 'smtp', host: 'smtp.example.com', user: 'user' });
    if (name.endsWith('.mail.messages')) return Promise.resolve({ data: [] });
    if (name.endsWith('.locale.get')) return Promise.resolve({
      locale: 'en-US', region: 'US', timeZone: 'UTC', firstDayOfWeek: 'sunday',
    });
    if (name.endsWith('.geolocation.getCurrentPosition')) return Promise.resolve({
      coords: { latitude: 0, longitude: 0 },
    });
    if (name.endsWith('.media.getCurrentPosition')) return Promise.resolve({
      coords: { latitude: 0, longitude: 0 },
    });
    if (name.endsWith('.browser.createView')) return Promise.resolve(makeView());
    if (name.endsWith('.data.export') || name.endsWith('.data.backup')) return Promise.resolve({ envelope: {} });
    if (name.endsWith('.data.restore')) return Promise.resolve({ success: true, restoredKeys: 2, cleared: true, failedKeys: [] });
    if (method === 'onChange' && name.endsWith('.appearance.onChange')) {
      invokeCallback(name, args[0], {
        theme: 'nord', accentColor: '#5e81ac', highContrast: false,
        reduceMotion: true, transparentSurfaces: true,
      });
      return off;
    }
    if (method === 'onChange' || method === 'onInbound') return off;
    if (method === 'getElementById' || method === 'querySelector') return textElement;
    if (method === 'remove' || method === 'clear' || method === 'delete' || method === 'set'
      || method === 'writeText' || method === 'setTitle' || method === 'resize'
      || method === 'maximize' || method === 'minimize' || method === 'close'
      || method === 'unregister' || method === 'wakeDone' || method === 'clear'
      || method === 'import') return Promise.resolve(undefined);
    if (method === 'readText') return Promise.resolve('copied');
    if (method === 'getState') return Promise.resolve({ id: 'window-1', x: 0, y: 0, width: 1200, height: 800, maximized: true, minimized: false });
    if (method === 'get') return Promise.resolve(null);
    if (method === 'set') return Promise.resolve(undefined);
    return Promise.resolve({ success: true });
  }

  function proxy(path) {
    const callable = (...args) => resultFor(path, args);
    return new Proxy(callable, {
      apply(_target, _thisArg, args) {
        record(path, args);
        return resultFor(path, args);
      },
      get(_target, property) {
        if (property === 'then') return undefined;
        if (property === 'ready' && path[0] === 'NovaLibraries') return Promise.resolve();
        if (property === Symbol.toStringTag) return 'MockNovaAPI';
        return proxy([...path, String(property)]);
      },
    });
  }

  const novaOS = proxy(['novaOS']);
  const nova = proxy(['nova']);
  const document = runtimeWindow?.document || {
    getElementById: () => textElement,
    querySelector: () => textElement,
    body: { append() {} },
    createElement: tagName => {
      const attributes = new Map();
      return {
        tagName: String(tagName).toUpperCase(),
        href: '',
        target: '',
        style: {},
        textContent: '',
        setAttribute(name, value) { attributes.set(name, String(value)); },
        getAttribute(name) { return attributes.get(name) ?? null; },
        addEventListener() {},
        append() {},
        appendChild() {},
        querySelector: () => document.createElement('div'),
        click() {},
      };
    },
    // DOM event registration appears in examples (e.g. the pointer-lock
    // mousemove steering sample); without a no-op addEventListener the
    // executed example throws ReferenceError in this bare context.
    addEventListener: () => {},
  };
  // The picture-in-picture example ends a session with the standard
  // document.exitPictureInPicture(); neither the bare mock nor JSDOM has it.
  if (typeof document.exitPictureInPicture !== 'function') {
    document.exitPictureInPicture = async () => {};
  }
  if (runtimeWindow) {
    const fallbackElements = new Map();
    const getFallbackElement = selector => {
      if (!fallbackElements.has(selector)) {
        fallbackElements.set(selector, document.createElement('div'));
      }
      return fallbackElements.get(selector);
    };
    const nativeGetElementById = document.getElementById.bind(document);
    const nativeQuerySelector = document.querySelector.bind(document);
    document.getElementById = id => nativeGetElementById(id) || getFallbackElement(id);
    document.querySelector = selector => nativeQuerySelector(selector) || getFallbackElement(selector);
  }
  const localStorageData = new Map();
  const localStorage = {
    getItem: key => localStorageData.get(String(key)) ?? null,
    setItem: (key, value) => localStorageData.set(String(key), String(value)),
    removeItem: key => localStorageData.delete(String(key)),
    clear: () => localStorageData.clear(),
  };
  const window = runtimeWindow || {};
  if (!runtimeWindow) {
    // Bare mock window has no event target; DOM-listener examples (e.g. the
    // pointer-lock mousemove steering sample) call window.addEventListener.
    window.addEventListener = () => {};
    window.removeEventListener = () => {};
  }
  Object.assign(window, {
    novaOS,
    nova,
    NovaRoot: proxy(['NovaRoot']),
  });
  const signal = initialValue => {
    let value = initialValue;
    return Object.defineProperty({}, 'value', {
      get: () => value,
      set: next => { value = next; },
    });
  };
  const signalsModule = {
    signal,
    computed: read => Object.defineProperty({}, 'value', { get: read }),
    effect: callback => { callback(); return () => {}; },
  };
  const libraryModules = {
    'os.signals-core': signalsModule,
    'os.nova-store': {
      createScope: () => ({
        bindText: (element, source) => { element.textContent = source.value; },
        listen: (target, type, handler) => target.addEventListener(type, handler),
        effect: callback => { callback(); return () => {}; },
        dispose() {},
      }),
    },
    'os.lit-html': {
      html: (strings, ...values) => ({ strings, values }),
      render() {},
      repeat: (items, _key, renderItem) => items.map(renderItem),
    },
    'os.nova-vlist': {
      createVariableList: (_host, { label = 'List' } = {}) => {
        const element = document.createElement('div');
        element.setAttribute('aria-label', label);
        return { element, setItems() {}, scrollToIndex() {}, destroy() {} };
      },
    },
    'os.temporal-fmt': {
      format: () => 'August 4, 2026',
      parse: () => ({}),
    },
    'os.zod': {
      z: {
        string: () => ({}),
        object: () => ({ safeParse: () => ({ success: true }) }),
      },
    },
    'os.nitpicky-md': {
      analyze: () => ({ diagnostics: [] }),
      renderSafeMarkdown: () => '',
      sanitizeHtml: html => html,
    },
    'os.papaparse': {
      parse: () => ({ data: [] }),
      unparse: () => '',
    },
    'os.nova-ui': {
      NovaUI: {
        createNovaPrompt: async () => null,
      },
    },
  };
  const context = {
    window,
    novaOS,
    nova,
    // The os.temporal-fmt example uses the runtime's native Temporal types,
    // which Node does not ship yet; a stand-in keeps the example executable.
    Temporal: globalThis.Temporal ?? { PlainDate: { from: isoString => ({ toString: () => isoString }) } },
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
      text: async () => '',
    }),
    localStorage,
    wireGuardConfig: {},
    syncNow() {},
    render() {},
    refresh() {},
    importNote() {},
    NovaLibraries: {
      ready: Promise.resolve(),
      import: id => {
        record(['NovaLibraries', 'import'], [id]);
        return Promise.resolve(libraryModules[id] ?? { formatDate: () => 'Jan 1, 2026' });
      },
    },
    document,
    console: { log() {}, error() {}, warn() {} },
    Date,
    Intl,
    JSON,
    URL,
    URLSearchParams,
    Element: runtimeWindow?.Element || function Element() {},
    address: textElement,
    backBtn: textElement,
    status: textElement,
    opened: { cancelled: false, file: { id: 'picked-1' } },
    dataUrl: 'data:image/png;base64,AA==',
    drainAfterRelaunch() {},
    importFile() {},
    importSnippet() {},
    refreshNote() {},
    renderTheme() {},
    SpeechRecognition: undefined,
    webkitSpeechRecognition: undefined,
    setTimeout,
    clearTimeout,
  };
  if (runtimeWindow) {
    for (const name of [
      'fetch', 'localStorage', 'wireGuardConfig', 'syncNow', 'render', 'refresh',
      'importNote', 'NovaLibraries', 'address', 'backBtn', 'status', 'opened',
      'dataUrl', 'drainAfterRelaunch', 'importFile', 'importSnippet',
      'refreshNote', 'renderTheme', 'SpeechRecognition', 'webkitSpeechRecognition',
    ]) {
      Object.defineProperty(runtimeWindow, name, {
        configurable: true,
        writable: true,
        value: context[name],
      });
    }
    // The NW.js harness passes the real iframe window. A native alert(),
    // confirm() or prompt() there is a synchronous modal that nobody can
    // dismiss under xvfb, and it freezes the renderer so no timer can fire.
    for (const [name, value] of Object.entries({
      alert() {},
      confirm: () => false,
      prompt: () => null,
    })) {
      Object.defineProperty(runtimeWindow, name, {
        configurable: true,
        writable: true,
        value,
      });
    }
  }
  return {
    context,
    calls,
    violations,
    callbackCalls,
    handlerResults,
    errors,
    get permissionErrorCodeRead() { return permissionErrorCodeRead; },
    record,
  };
}

async function executeJavaScriptExample(source, options) {
  const bridge = makeMockNovaBridge(options);
  const code = `(async () => {\n${normalizeJavaScript(source)}\n})()`;
  const promise = vm.runInNewContext(code, bridge.context, { timeout: 1000 });
  bridge.outcome = await Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Example execution timed out')), 1500)),
  ]);
  return bridge;
}

describe('developer documentation examples', () => {
  const documents = new Map(DOC_FILES.map(name => [name, readDoc(name)]));

  it('includes the repository docs index', () => {
    expect(documents.has('index.md')).toBe(true);
    expect(documents.has('README.md')).toBe(true);
    expect(documents.get('README.md')).toContain('[`index.md`](index.md)');
    expect(readDoc('guide.md').replace(/\s+/g, ' ')).toContain(
      'supported app runtime is the NovaByte OS Linux ISO running [NW.js 0.123.0]',
    );
  });

  it('keeps the shared library catalog synchronized with library manifests', () => {
    const result = spawnSync(process.execPath, [
      path.join(REPO_ROOT, 'NBOSP', 'tools', 'generate-library-docs.mjs'),
      '--check',
    ], {
      cwd: path.join(REPO_ROOT, 'NBOSP'),
      encoding: 'utf8',
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('System library docs are up to date.');
  });

  it('uses the requested Linux x64 runtime target in CI', () => {
    if (process.env.NBOSP_DOCS_TARGET !== 'linux-x64') return;
    expect(process.platform).toBe('linux');
    expect(process.arch).toBe('x64');
    expect(readDoc('guide.md')).toContain(
      'with Chromium 160.',
    );
  });

  it('pins the documented Chromium runtime to the NBOSP lockfile', () => {
    const lock = JSON.parse(readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'package-lock.json'),
      'utf8',
    ));
    expect(lock.packages['node_modules/nw']?.version).toBe('0.123.0');
    expect(readDoc('guide.md')).toMatch(
      /NW\.js 0\.123\.0\]\(https:\/\/nwjs\.io\/blog\/v0\.123\.0\/\) with Chromium 160\./,
    );
    const apiReference = readDoc('api-reference.md');
    expect(apiReference).toContain(
      `Failed to execute 'getUserMedia' on 'MediaDevices': At least one of audio and video must be requested`,
    );
    expect(apiReference).toContain('Requested device not found');
    expect(apiReference).toContain('message:"Failed to fetch"');
    expect(apiReference).toContain('{code:1006,reason:"",wasClean:false,readyState:3}');
    expect(apiReference).toContain('reason:"ERR_CONNECTION_REFUSED"');
    expect(apiReference).toContain('code:-102');
    expect(apiReference).toContain('`loadabort.code` is not forwarded');
    expect(readDoc('api-reference.md')).toContain(
      '`getUserMedia requires at least one of video/audio in constraints`',
    );
    const webviewSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-webview', 'webview.js'),
      'utf8',
    );
    expect(webviewSource).toContain(
      "'getUserMedia requires at least one of video/audio in constraints'",
    );
  });

  it('forces and publishes Chromium-native runtime failure observations in CI', () => {
    const probe = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'os', 'package', 'nbosp-kiosk', 'test-nw-chromium-errors.mjs'),
      'utf8',
    );
    for (const scenario of [
      'media-empty-constraints',
      'media-camera-request',
      'fetch-connection-refused',
      'websocket-connection-refused',
      'webview-connection-refused',
      'webview-find-result',
    ]) expect(probe).toContain(scenario);
    expect(probe).toContain('"ERR_CONNECTION_REFUSED"');
    expect(probe).toContain('failedNavigationFields.code, -102');
    expect(probe).toContain('findResult.result.numberOfMatches, 1');
    expect(probe).toContain('findResult.result.selectionRect');
    const workflow = readFileSync(
      path.join(REPO_ROOT, '.github', 'workflows', 'ci-novaapp.yml'),
      'utf8',
    );
    expect(workflow).toContain('test-nw-chromium-errors.mjs');
    expect(workflow).toContain('chromium-runtime-contracts-linux-x64');
  });

  it('runs JavaScript documentation examples in the built NW.js runtime', () => {
    const workflow = readFileSync(
      path.join(REPO_ROOT, '.github', 'workflows', 'ci-novaapp.yml'),
      'utf8',
    );
    const harness = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'os', 'package', 'nbosp-kiosk', 'test-nw-doc-examples.mjs'),
      'utf8',
    );
    expect(workflow).toContain('node-version: "26"');
    expect(workflow).toContain('test-nw-doc-examples.mjs');
    expect(workflow).toContain('nw-doc-examples-linux-x64');
    expect(harness).toContain('const concurrency = 8;');
    expect(harness).toContain('status: "running"');
    expect(harness).toContain('status: "failed"');
    expect(harness).toContain('timeout: 180_000');
    expect(harness).toContain('assert.equal(childResult.error, undefined, diagnostics);');
    expect(harness).toContain('report status: ${report.status ?? "unknown"}');
    expect(harness).toContain('inFlight: [...inFlight.entries()]');
    expect(readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'tests', 'docs.test.js'),
      'utf8',
    )).toContain('SpeechRecognition: undefined');
  });

  it('stubs blocking dialogs on the iframe window used by the NW.js harness', () => {
    const blocked = () => { throw new Error('native dialog opened'); };
    const runtimeWindow = { alert: blocked, confirm: blocked, prompt: blocked };
    makeMockNovaBridge({ runtimeWindow });
    expect(() => runtimeWindow.alert('x')).not.toThrow();
    expect(runtimeWindow.confirm('x')).toBe(false);
    expect(runtimeWindow.prompt('x')).toBeNull();
  });

  it('closes screenshot dialogs through their explicit cancel controls', () => {
    const capture = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'os', 'package', 'nbosp-kiosk', 'capture-doc-screenshots.mjs'),
      'utf8',
    );
    expect(capture).toMatch(
      /page\.locator\("\.system-file-dialog"\)\s*\.getByRole\("button", \{ name: "Cancel" \}\)\s*\.click\(\)/,
    );
    expect(capture).toMatch(
      /page\.locator\("\.nova-open-with-dialog"\)\s*\.getByRole\("button", \{ name: "Cancel" \}\)\s*\.click\(\)/,
    );
    expect(capture.indexOf('let exited = await waitForExit(5_000)'))
      .toBeLessThan(capture.indexOf('await closeBrowser(5_000)'));
    expect(capture).toContain('child.kill("SIGKILL")');
    expect(capture).toContain('Playwright CDP connection did not close within');
  });

  it('documents window-size defaults and validation limits from the runtime', () => {
    const registration = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.app-registration', 'registration.js'),
      'utf8',
    );
    expect(registration).toMatch(/defaultSize: \[800, 600\], minSize: \[400, 300\], maxSize: null/);
    expect(readDoc('guide.md')).toContain(
      'Defaults are `defaultSize: [800, 600]`, `minSize: [400, 300]`, and `maxSize: null`',
    );
    const validation = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.package-validation', 'validation.js'),
      'utf8',
    );
    expect(validation).toContain('manifest.defaultSize.length !== 2');
    expect(validation).toContain('manifest.minSize.length !== 2');
    expect(validation).toContain('manifest.maxSize.length !== 2');
    expect(validation).toContain('manifest.icon.length > MAX_ICON_DATA_URI_BYTES');
    expect(readDoc('guide.md')).toContain(
      '`manifest.icon.length <= 524,288` JavaScript UTF-16 code units',
    );
  });

  it('documents all standalone builder flags and accepted enum values', () => {
    const build = readDoc('build.md');
    for (const option of [
      '`--project <dir>`',
      '`--target <name>`',
      '`--all`',
      '`--out <dir>`',
      '`--integrity <method>`',
      '`--signing-key <file>`',
      '`--signing-method <name>`',
      '`--signer <name>`',
      '`--list`',
      '`--help`, `-h`',
    ]) expect(build).toContain(option);
    for (const value of [
      'blake3', 'sha256', 'sha512', 'none',
      'ed25519', 'ml-dsa-65', 'ed448', 'ecdsa-p256', 'ecdsa-p384', 'rsa-pss-4096',
    ]) expect(build).toContain(value);
  });

  it('documents the NXF push-unit deadline and push mailbox bounds', () => {
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    expect(ipc).toContain('const PUSH_UNIT_DEADLINE_MS = 10 * 1000;');
    expect(ipc).toContain('const PUSH_QUEUE_MAX = 8;');
    expect(ipc).toContain('sharedTextEncoder.encode(encoded).byteLength <= PUSH_DATA_MAX_BYTES');
    expect(readDoc('api-reference.md')).toContain('serialized `data` ≤ **4096 UTF-8 bytes**');
    expect(readDoc('nxf.md')).toMatch(/destroyed after\s+\*\*10 seconds\*\*/);
    expect(readDoc('api-reference.md')).toContain(
      '`PUSH_UNIT_DEADLINE_MS`), then the sandbox is destroyed',
    );
    expect(readDoc('permissions.md')).toContain('server pending mailbox 64/token for seven days');

    const pushBus = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'server', 'core', 'push-bus.js'),
      'utf8',
    );
    expect(pushBus).toContain('const BACKLOG_MAX = 64;');
    expect(pushBus).toContain('const BACKLOG_TTL_MS = 7 * 24 * 60 * 60 * 1000;');
    expect(readDoc('examples.md')).toContain('100 requests per 15 minutes by default');
    const middleware = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'server', 'middleware.js'),
      'utf8',
    );
    expect(middleware).toContain('process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000');
    expect(middleware).toContain('process.env.RATE_LIMIT_MAX_REQUESTS) || 100');
  });

  for (const [file, markdown] of documents) {
    const fences = readFences(markdown);
    describe(file, () => {
      it('contains at least one fenced example where applicable', () => {
        if (file === 'README.md' || file === 'index.md') {
          expect(fences).toHaveLength(0);
        } else {
          expect(fences.length).toBeGreaterThan(0);
        }
      });

      fences.forEach(({ language, source }, index) => {
        it(`validates example ${index + 1} (${language || 'unlabeled'})`, async () => {
          expect(language, 'every example fence must declare a language').not.toBe('');
          expect(SUPPORTED_FENCES.has(language), `unsupported fence language: ${language}`).toBe(true);
          expect(source, 'example must not be empty').not.toBe('');

          if (language === 'js') {
            expect(() => new vm.Script(`(async () => {\n${normalizeJavaScript(source)}\n});`))
              .not.toThrow();
            const bridge = await executeJavaScriptExample(source);
            expect(bridge.violations, bridge.violations.join('\n')).toEqual([]);
          } else if (language === 'json') {
            expect(() => JSON.parse(source)).not.toThrow();
          } else if (language === 'html') {
            const report = await HTML_VALIDATOR.validateString(source);
            const errors = report.results.flatMap(result => result.messages)
              .filter(message => message.severity === 2);
            expect(errors, errors.map(error => error.message).join('\n')).toEqual([]);
          }
        });
      });
    });
  }
});

describe('zero opaque response schema contracts', () => {
  it('documents launch and fetch response fields with the runtime primitive types', () => {
    const api = readDoc('api-reference.md');
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const network = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-network', 'network.js'),
      'utf8',
    );

    for (const shape of [
      '{success:boolean,windowId:string|null}',
      '{success:true,windowId:string}',
      "{success:true,status:number,statusText:string,headers:{[name:string]:string},body:string,bodyEncoding:'utf8'\\|'base64'}",
    ]) expect(api).toContain(shape);
    expect(api).not.toMatch(/\{success,\s*windowId\}|\{success,\s*status,\s*statusText,\s*headers,\s*body,\s*bodyEncoding\}/);
    expect(ipc).toContain('windowId: win ? win.id : null');
    expect(ipc).toContain('Max 30 browser windows per minute');
    for (const field of [
      'status: resStatus',
      'statusText: resStatusText',
      'headers: resHeaders',
      'body: resBody',
      'bodyEncoding: resBodyEncoding',
    ]) expect(network).toContain(field);
  });

  it('documents every required nested admin, audit, mail, media, and provider shape', () => {
    const api = readDoc('api-reference.md');

    expect(api).not.toMatch(/:unknown\b|:object\b|data:unknown\b|sessions:unknown\b/);
    expect(api).not.toMatch(/\b(children|files|events|contacts|actions|alarms|logs)\[\]/);

    for (const field of [
      'trackedSessions:number',
      'credentialKdf:',
      'revokedSessions:number',
      'temporaryPin:string',
      'credentials:{cred_id:string',
      'lockoutThresholds:{warn:number,short:number,lock:number}',
      'actorUid:string|null',
      'pagination:{limit:number,offset:number,total:number}',
      'statistics:{total:number',
      'expiresAt:string',
      'ipAddress:string|null',
      'userAgent:string|null',
    ]) expect(api).toContain(field);

    for (const shape of [
      'id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string',
      'id:string,name:string,email:string,phone:string,notes:string',
      'name:string,when:number|null,periodMinutes:number|null,scheduledTime:number',
      'appId:string,notifId:string,tag:string|null,actionId:string,label:string,title:string,clickedAt:number',
      'id:string,name:string,type:\'image\'\\|\'audio\'\\|\'video\',mimeType:string',
      'subject:string,from:string,to:string,cc:string,date:string|null,text:string,html:string|null',
    ]) expect(api).toContain(shape);
  });

  it('keeps the documented shapes aligned with their real route normalizers', () => {
    const usersDb = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'server', 'security', 'users-db.js'),
      'utf8',
    );
    const authRoutes = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'server', 'security', 'auth-routes.js'),
      'utf8',
    );
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const storage = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-storage', 'storage.js'),
      'utf8',
    );
    const mediaStore = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'apps', 'media-store', 'service.js'),
      'utf8',
    );
    const notificationService = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'apps', 'notifications', 'service.js'),
      'utf8',
    );

    expect(usersDb).toContain('trackedSessions: suspendedSessions');
    expect(usersDb).toContain('temporaryPin: tempPin');
    expect(usersDb).toContain('expiresAt: expires');
    expect(usersDb).toContain('SELECT cred_id, alg, label, sign_count, created_at, last_used_at');
    expect(usersDb).toContain('seq: row.seq');
    expect(authRoutes).toContain("res.json({ success: true, data: { users:");
    expect(authRoutes).toContain("res.json({ success: true, data: usersDb.queryEvents");
    expect(ipc).toContain("for (const k of ['userId', 'action', 'resource', 'ipAddress', 'success', 'startDate', 'endDate', 'level', 'limit', 'offset'])");
    expect(ipc).toContain('pagination: json.pagination');
    expect(ipc).toContain('statistics: json.statistics');
    expect(storage).toContain('id: c.id, name: c.name, type: c.type');
    expect(storage).toContain('id: node.id,');
    expect(mediaStore).toContain('type,');
    expect(mediaStore).toContain('mimeType: node.mimeType ||');
    expect(notificationService).toContain('clickedAt: Date.now()');
  });
});

describe('mocked Nova bridge example contracts', () => {
  it('checks exact ready and storage requests and the resulting UI value', async () => {
    const source = findJavaScriptExample('examples.md', 'Re-read the launch snapshot');
    const bridge = await executeJavaScriptExample(source);
    expect(bridge.calls.map(({ name, args }) => ({ name, args }))).toEqual([
      { name: 'novaOS.ready.get', args: [] },
      { name: 'novaOS.storage.set', args: ['greeting', 'hello'] },
      { name: 'novaOS.storage.get', args: ['greeting'] },
    ]);
    expect(bridge.context.document.getElementById('greeting').textContent).toBe('hello');
    expect(bridge.violations).toEqual([]);
  });

  it('checks WebSocket input, send/close arguments, and callback payload shape', async () => {
    const source = findJavaScriptExample('examples.md', 'Requires net:websocket');
    const bridge = await executeJavaScriptExample(source);
    expect(bridge.calls.map(({ name, args }) => ({
      name,
      args: args.map(arg => typeof arg === 'function' ? '<callback>' : arg),
    }))).toEqual([
      { name: 'novaOS.net.websocket', args: ['wss://socket.example.com/feed'] },
      { name: 'novaOS.net.websocket.onMessage', args: ['<callback>'] },
      { name: 'novaOS.net.websocket.send', args: [{ op: 'subscribe', channel: 'prices' }] },
      { name: 'novaOS.net.websocket.close', args: [1000, 'done'] },
    ]);
    expect(bridge.callbackCalls).toContainEqual({
      name: 'novaOS.net.websocket.onMessage',
      payload: { wsId: 'ws_mock', data: 'frame' },
    });
    expect(bridge.violations).toEqual([]);
  });

  it('checks app IPC handler arguments and its exact returned value', async () => {
    const source = findJavaScriptExample('examples.md', 'const stop = await window.nova.ipc.provide');
    const bridge = await executeJavaScriptExample(source);
    expect(bridge.callbackCalls).toContainEqual({
      name: 'nova.ipc.provide',
      payload: {
        endpoint: 'provider:com.example.contacts.lookup',
        sourceAppId: 'com.example.caller',
        data: { query: 'Ada' },
      },
    });
    expect(bridge.handlerResults).toEqual([{ id: 'contact-1', name: 'Ada' }]);
    expect(bridge.violations).toEqual([]);
  });

  it('checks permission callback, background, alarm, push, share, registry, and BrowserView callback shapes', async () => {
    const examples = [
      ['examples.md', "const a = window.novaOS.alarms;", 'novaOS.alarms.onAlarm'],
      ['examples.md', 'const stopListening = window.novaOS.background.onWake', 'novaOS.background.onWake'],
      ['examples.md', 'const off = p.onMessage', 'novaOS.push.onMessage'],
      ['examples.md', 'const off = window.novaOS.share.onInbound', 'novaOS.share.onInbound'],
      ['examples.md', 'const off = await reg.watch', 'novaOS.registry.watch'],
      ['examples.md', "const view = await window.nova.browser.createView", 'NovaBrowserView.navigation-error'],
      ['permissions.md', "console.log('launched:'", 'nova.onEvent'],
    ];
    for (const [file, marker, callbackName] of examples) {
      const source = findJavaScriptExample(file, marker);
      const bridge = await executeJavaScriptExample(source);
      expect(bridge.callbackCalls.some(entry => entry.name === callbackName), `${file}: ${marker}`)
        .toBe(true);
      expect(bridge.violations, bridge.violations.join('\n')).toEqual([]);
    }

    const view = await executeJavaScriptExample(findJavaScriptExample(
      'examples.md',
      "const view = await window.nova.browser.createView",
    ));
    expect(view.calls).toContainEqual({
      name: 'novaOS.window.setTitle',
      args: ['Example'],
    });
    expect(view.callbackCalls.find(entry => entry.name === 'NovaBrowserView.navigation-error')?.payload)
      .toEqual({
        url: 'https://example.test/',
        isTopLevel: true,
        reason: '',
        errorCode: null,
        errorDescription: '',
      });

    const wake = await executeJavaScriptExample(findJavaScriptExample(
      'examples.md',
      'const stopListening = window.novaOS.background.onWake',
    ));
    expect(wake.callbackCalls.find(entry => entry.name === 'novaOS.background.onWake')?.payload)
      .toEqual({ wokeAt: '2026-01-01T00:00:00.000Z', deadlineMs: 10000 });

    const osEvent = await executeJavaScriptExample(findJavaScriptExample(
      'permissions.md',
      "console.log('launched:'",
    ));
    expect(osEvent.callbackCalls.find(entry => entry.name === 'nova.onEvent')?.payload)
      .toEqual({ appId: 'com.example.hello', name: 'Hello', launchCount: 1 });
  });

  it('executes the documented permission-denial branch and observes its error code', async () => {
    const source = findJavaScriptExample('guide.md', "error.code === 'PERMISSION_DENIED'");
    const bridge = await executeJavaScriptExample(source, { denyNotification: true });
    expect(bridge.permissionErrorCodeRead).toBe(true);
    expect(bridge.errors).toEqual([{
      name: 'novaOS.notifications.post',
      code: 'PERMISSION_DENIED',
      message: 'device:notifications permission required',
    }]);
    expect(bridge.violations).toEqual([]);
  });

  it('checks permission-request arguments and allowed result', async () => {
    const source = findJavaScriptExample('guide.md', "const allowed = await window.novaOS.permissions.request");
    const bridge = await executeJavaScriptExample(source);
    expect(bridge.calls.find(call => call.name === 'novaOS.permissions.request')?.args)
      .toEqual(['clipboard:read', 'Read text when you choose Paste']);
    expect(bridge.violations).toEqual([]);
  });
});

describe('documented runtime inventories', () => {
  it('pins facade payload nesting and documents unknown-key handling', async () => {
    const apiReference = readDoc('api-reference.md');
    const ipcSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const dom = evaluateCapabilityShimWithIpc(type => ({
      'nova:calendar:write': { success: true, event: { id: 'event-1' } },
      'nova:contacts:write': { success: true, contact: { id: 'contact-1' } },
      'nova:device:geolocation': { success: true, coords: {}, timestamp: 0 },
      [type]: {},
    }));
    try {
      const { nova, novaOS } = dom.window;
      const envelope = { novaDataEnvelope: 1, format: 1 };
      await Promise.all([
        nova.appearance.set({ theme: 'nova-dark', unsupported: true }),
        nova.calendar.save({ title: 'Meeting', date: '2026-12-06', extra: true }),
        nova.contacts.save({ name: 'Ada', extra: true }),
        nova.admin.auditQuery({ limit: 5, extra: true }),
        nova.admin.systemSet({ maxLoginAttempts: 4, extra: true }),
        novaOS.admin.systemSet({ maxLoginAttempts: 4, extra: true }),
        nova.apps.install({ manifest: {}, files: {}, extra: true }),
        nova.apps.openDefaultAppsSettings('unknown-category'),
        nova.mail.connect({ type: 'imap', host: 'mail.example', user: 'ada', pass: 'secret', extra: true }),
        nova.mail.send({ to: 'ada@example.test', smtpHost: 'smtp.example', extra: true }),
        nova.share({ text: 'hello', extra: true }),
        nova.data.restore(envelope, { clearFirst: true, extra: true }),
        novaOS.geolocation.getCurrentPosition({ timeout: 5000, maximumAge: 1000 }),
        novaOS.dialog.pickOpen({ style: 'system', title: 'Pick', extra: true }),
        novaOS.badge.set({ count: 4, extra: true }),
        novaOS.registry.remove('HKNA/apps/example/value', { recursive: true, extra: true }),
        novaOS.notifications.cancel('notification-1'),
        novaOS.push.register(),
      ]);

      const calls = dom.window.__docsIpcCalls
        .filter(call => call.type !== 'nova:ready')
        .map(({ type, payload }) => [type, payload]);
      expect(calls).toEqual([
        ['nova:appearance:set', { appearance: { theme: 'nova-dark', unsupported: true } }],
        ['nova:calendar:write', { event: { title: 'Meeting', date: '2026-12-06', extra: true } }],
        ['nova:contacts:write', { contact: { name: 'Ada', extra: true } }],
        ['nova:admin:audit', { limit: 5, extra: true }],
        ['nova:admin:system', { action: 'set', settings: { maxLoginAttempts: 4, extra: true } }],
        ['nova:admin:system', { action: 'set', settings: { maxLoginAttempts: 4, extra: true } }],
        ['nova:app:install', { package: { manifest: {}, files: {}, extra: true } }],
        ['nova:app:openDefaultAppsSettings', { category: 'unknown-category' }],
        ['nova:mail:session', { action: 'connect', account: { type: 'imap', host: 'mail.example', user: 'ada', pass: 'secret', extra: true } }],
        ['nova:mail:send', { to: 'ada@example.test', smtpHost: 'smtp.example', extra: true }],
        ['nova:share', { text: 'hello', extra: true }],
        ['nova:data:restore', { envelope, clearFirst: true, extra: true }],
        ['nova:device:geolocation', { options: { timeout: 5000, maximumAge: 1000 } }],
        ['nova:dialog:open', { title: 'Pick', extra: true }],
        ['nova:badge:set', { count: 4, extra: true }],
        ['nova:reg:delete', { path: 'HKNA/apps/example/value', recursive: true }],
        ['nova:notifications:cancel', { id: 'notification-1' }],
        ['nova:push:register', {}],
      ]);

      const payloadContracts = apiReference
        .split('### 2.9 Payload keys and extra-key behavior', 2)[1]
        ?.split('\n### 2.10', 1)[0] || '';
      for (const statement of [
        'Top-level `{timeout: ...}` is not an alias and is ignored',
        'Unknown keys inside `appearance` return `INVALID_ARGS`',
        'Unknown event keys are stripped',
        'Unknown contact keys are stripped',
        'there is no `filters` wrapper',
        'An unrecognized category is passed only as a Settings UI highlight hint and ignored there',
        'caller-supplied keys, including `token`, are ignored',
        'The `partition` element attribute is copied into the create request but the host does not apply or forward it',
      ]) expect(payloadContracts).toContain(statement);
      expect(apiReference).toContain(
        'top-level keys are ignored by the handler and are not forwarded',
      );
      for (const runtimeRule of [
        'payload?.options ?? {}',
        'const patch = payload?.appearance',
        'payload && payload.event',
        'const incoming = payload && payload.contact',
        "for (const k of ['userId', 'action', 'resource', 'ipAddress', 'success', 'startDate', 'endDate', 'level', 'limit', 'offset'])",
        "const updates = payload?.settings",
        'const { package: pkg } = payload ?? {}',
        "const category = (payload && typeof payload.category === 'string') ? payload.category : null",
        "const q = payload?.account || {}",
        "const hasCount = payload && Object.prototype.hasOwnProperty.call(payload, 'count')",
        "const name = payload?.name",
        "const { tag, id } = payload ?? {}",
      ]) expect(ipcSource).toContain(runtimeRule);
      expect(ipcSource).toContain('entries.some(([key]) => !PUBLIC_APPEARANCE_FIELDS.has(key))');
    } finally {
      dom.window.close();
    }
  });

  it('executes the v2 facade projections and verifies their documented normalized values', async () => {
    const docs = readDoc('api-reference.md');
    const dom = evaluateCapabilityShimWithIpc((type) => ({
      'nova:media:query': {
        files: [{ id: 'media-1', name: 'photo.png', type: 'image', mimeType: 'image/png', size: 12, created: 1, modified: 2, path: '/media/photo.png' }],
      },
      'nova:storage:usage': { success: true, usage: 12, budget: Number.NaN },
      'nova:alarms:getAll': { success: true, alarms: null },
      'nova:calendar:read': { success: true, events: null },
      'nova:contacts:read': { success: true, contacts: 'invalid' },
      'nova:window:getState': { success: true, id: 'window-1', x: 1, y: 2, width: 800, height: 600, maximized: 1, minimized: 0, fullscreen: 1, alwaysOnTop: 0 },
      // NBOSP 3.2 — live permission state peek (never prompts).
      'nova:permissions:query': { success: true, state: 'denied' },
      'nova:locale:get': { success: true, locale: 42, region: null, timeZone: 5, firstDayOfWeek: 'invalid' },
    }[type] || {}));
    try {
      const { novaOS } = dom.window;
      await expect(novaOS.media.query())
        .resolves.toEqual({
          files: [{ id: 'media-1', name: 'photo.png', type: 'image', mimeType: 'image/png', size: 12, created: 1, modified: 2, path: '/media/photo.png' }],
        });
      await expect(novaOS.storage.usage()).resolves.toEqual({ usage: 12, budget: 0 });
      await expect(novaOS.alarms.getAll()).resolves.toEqual([]);
      await expect(novaOS.calendar.list()).resolves.toEqual([]);
      await expect(novaOS.contacts.list()).resolves.toEqual([]);
      await expect(novaOS.window.getState()).resolves.toEqual({
        id: 'window-1', x: 1, y: 2, width: 800, height: 600, maximized: true, minimized: false,
        fullscreen: true, alwaysOnTop: false,
      });
      await expect(novaOS.permissions.query('clipboard:read')).resolves.toBe('denied');
      await expect(novaOS.locale.get()).resolves.toEqual({
        locale: 'en-US', region: null, timeZone: null, firstDayOfWeek: 'monday',
      });

      expect(dom.window.__docsIpcCalls.map(({ type }) => type).filter(type => type !== 'nova:ready')).toEqual([
        'nova:media:query',
        'nova:storage:usage',
        'nova:alarms:getAll',
        'nova:calendar:read',
        'nova:contacts:read',
        'nova:window:getState',
        'nova:permissions:query',
        'nova:locale:get',
      ]);
      for (const shape of [
        '`{usage:number,budget:number}`; each non-finite or missing host value normalizes to `0`',
        '`{files:{id:string,name:string,type:\'image\'\\|\'audio\'\\|\'video\',mimeType:string,size:number,created:number,modified:number,path:string}[]}`',
        '`{id:string,x:number,y:number,width:number,height:number,maximized:boolean,minimized:boolean,fullscreen:boolean,alwaysOnTop:boolean}`',
        '`{locale:string,region:string|null,timeZone:string|null,firstDayOfWeek:\'monday\'\\|\'sunday\'}`',
      ]) expect(docs).toContain(shape);
      // NBOSP 3.2: the getState record gains the two window-mode flags, and
      // permissions.query resolves the bare state string.
      expect(docs).toContain('`{id:string,x:number,y:number,width:number,height:number,maximized:boolean,minimized:boolean,fullscreen:boolean,alwaysOnTop:boolean}`');
      expect(docs).toContain("`'granted'|'denied'|'prompt'`");
    } finally {
      dom.window.close();
    }
  });

  it('rejects opaque API schemas and inventories every documented facade projection', () => {
    const apiReference = readDoc('api-reference.md');
    const contractSections = apiReference
      .split('## 3. `window.nova` v1 facade', 2)[1]
      ?.split('## 7.', 1)[0] || '';
    const schemaSections = contractSections;
    const opaqueSchemaPatterns = [
      /:\s*unknown\b/i,
      /:\s*object\b/i,
      /:\s*array\b(?=\s*[,}|])/i,
      /(?:^|[,{]\s*)[A-Za-z_]\w*\[\](?=\s*[,}])/m,
      /(?:^|[,{]\s*)[A-Za-z_]\w*\{\}(?=\s*[,}])/m,
    ];
    for (const pattern of opaqueSchemaPatterns) {
      expect(schemaSections, `Opaque API schema matched ${pattern}`)
        .not.toMatch(pattern);
    }
    for (const docName of [
      'api-reference.md', 'examples.md', 'guide.md',
      'permissions.md', 'build.md', 'nxf.md',
    ]) {
      const doc = readDoc(docName);
      expect(doc, `${docName} contains an opaque unknown type`)
        .not.toMatch(/:unknown\b/i);
      expect(doc, `${docName} contains an opaque object type`)
        .not.toMatch(/:object\b/i);
      expect(doc, `${docName} contains an untyped array field`)
        .not.toMatch(/(?:^|[,{]\s*)[A-Za-z_]\w*\[\](?=\s*[,}])/m);
    }

    const projectionSection = apiReference
      .split('### 2.8 Facade values versus raw IPC responses', 2)[1]
      ?.split('\n---', 1)[0] || '';
    const projections = [
      ['nova.ipc', ['provide', 'onBroadcast']],
      ['nova.app', ['getLaunchOptions', 'onLaunch', 'onStateChange']],
      ['nova.appearance', ['onChange']],
      ['nova.onEvent', []],
      ['nova', ['onBackgroundWake', 'websocket', 'getUserMedia']],
      ['nova.overlay', ['onEvent']],
      ['nova.browser', ['createView', 'download']],
      ['novaOS.storage', ['get', 'set', 'remove', 'clear', 'keys', 'usage']],
      ['novaOS.capabilities', ['has']],
      ['novaOS.fs', ['watch', 'unwatch']],
      ['novaOS.media', ['checkCamera', 'checkMicrophone', 'getUserMedia']],
      ['novaOS.clipboard', ['readText', 'writeText']],
      ['novaOS.notifications', ['cancelAll', 'clear']],
      ['novaOS.window', ['close', 'minimize', 'maximize', 'setTitle', 'resize', 'getState']],
      ['novaOS.locale', ['get']],
      ['novaOS.badge', ['set', 'clear']],
      ['novaOS.secrets', ['set', 'delete', 'get', 'keys']],
      ['novaOS.share', ['onInbound']],
      ['novaOS.alarms', ['getAll', 'clear', 'onAlarm']],
      ['novaOS.push', ['register', 'unregister', 'onMessage']],
      ['novaOS.settings', ['get', 'set']],
      ['novaOS.ready', ['get']],
      ['novaOS.events', ['on', 'subscribe', 'unsubscribe']],
      ['novaOS.registry', ['watch', 'get']],
      ['novaOS.geolocation', ['getCurrentPosition']],
      ['novaOS.calendar', ['list', 'save', 'remove']],
      ['novaOS.contacts', ['list', 'save', 'remove']],
      ['novaOS.background', ['stayAlive', 'wakeDone', 'onWake']],
      ['novaOS.permissions', ['request', 'checkRateLimited']],
      ['novaOS.net', ['websocket']],
    ];
    const documentedProjectionMethods = projections.flatMap(([namespace, members]) =>
      members.length ? members.map(member => `${namespace}.${member}`) : [namespace]);
    for (const method of documentedProjectionMethods) {
      const methodName = method.split('.').at(-1);
      expect(projectionSection, `Missing facade projection contract for ${method}`)
        .toMatch(new RegExp(`\\b${methodName}\\b`));
    }
    for (const [method, resultShape] of [
      ['novaOS.storage.get', '`JsonValue` directly, or `null`'],
      ['novaOS.storage.usage', '`{usage:number,budget:number}`'],
      ['novaOS.clipboard.readText', 'Text string or `null`'],
      ['novaOS.window.getState', '`{id:string,x:number,y:number,width:number,height:number,maximized:boolean,minimized:boolean,fullscreen:boolean,alwaysOnTop:boolean}`'],
      ['novaOS.locale.get', '`{locale:string,region:string|null,timeZone:string|null,firstDayOfWeek:'],
      ['novaOS.secrets.get', '`string|null`'],
      ['novaOS.alarms.getAll', 'Alarm record array `{name:string,when:number|null,periodMinutes:number|null,scheduledTime:number}[]`'],
      ['novaOS.ready.get', '`{appId:string|null,permissions:string[],optionalPermissions:string[],osVersion:string|null,securityPatch:string|null,username:string|null}`'],
      ['novaOS.geolocation.getCurrentPosition', '`{coords:{latitude:number,longitude:number,altitude:number|null,accuracy:number,altitudeAccuracy:number|null,heading:number|null,speed:number|null},timestamp:number}`'],
      ['novaOS.calendar.list', '`{id:string,title:string,date:string,timeStart:string,timeEnd:string,desc:string,color:string}[]`'],
      ['novaOS.calendar.remove', 'Boolean `removed`, extracted from the raw response.'],
      ['novaOS.contacts.list', '`{id:string,name:string,email:string,phone:string,notes:string}[]`'],
      ['novaOS.background.stayAlive', '`{enabled:boolean}`'],
      ['novaOS.permissions.request', 'Boolean `granted`'],
    ]) {
      expect(projectionSection, `Facade result shape for ${method} no longer matches its contract`)
        .toContain(resultShape);
    }

    const dom = evaluateCapabilityShim(true);
    try {
      const livePaths = [
        ...getPublicMemberPaths(dom.window.nova).map(path => `nova.${path}`),
        ...getPublicMemberPaths(dom.window.novaOS).map(path => `novaOS.${path}`),
      ];
      for (const method of documentedProjectionMethods) {
        expect(livePaths, `Documented projection is not a live facade method: ${method}`)
          .toContain(method);
      }

      const wrapperMarkers = [
        ['nova.ipc.provide', 'ipcRequestHandlers.set'],
        ['nova.ipc.onBroadcast', 'ipcBroadcastListeners.get'],
        ['nova.app.getLaunchOptions', 'JSON.parse(JSON.stringify'],
        ['nova.app.onLaunch', 'launchListeners.push'],
        ['nova.app.onStateChange', 'document.visibilityState'],
        ['nova.appearance.onChange', 'result.appearance'],
        ['nova.onEvent', 'subscribed: eventName'],
        ['nova.onBackgroundWake', 'backgroundWakeListeners.push'],
        ['nova.websocket', 'res.wsId'],
        ['nova.getUserMedia', 'navigator.mediaDevices.getUserMedia'],
        ['nova.overlay.onEvent', 'overlayListeners.push'],
        ['nova.browser.createView', 'new NovaBrowserView'],
        ['nova.browser.download', 'nova:download'],
        ['novaOS.capabilities.has', 'NOVAOS_SUPPORTED_CAPABILITIES'],
        ['novaOS.storage.get', 'result.value'],
        ['novaOS.storage.set', '.then(function() {})'],
        ['novaOS.storage.keys', 'result.keys'],
        ['novaOS.storage.usage', 'result.usage'],
        ['novaOS.fs.watch', 'watcherId: watcherId'],
        ['novaOS.fs.unwatch', '.then(function() {})'],
        ['novaOS.media.checkCamera', 'return true'],
        ['novaOS.media.checkMicrophone', 'return true'],
        ['novaOS.media.getUserMedia', 'navigator.mediaDevices.getUserMedia'],
        ['novaOS.clipboard.readText', 'result.text'],
        ['novaOS.clipboard.writeText', '.then(function() {})'],
        ['novaOS.notifications.cancelAll', '.then(function() {})'],
        ['novaOS.notifications.clear', '.then(function() {})'],
        ['novaOS.window.getState', 'maximized: !!result.maximized'],
        ['novaOS.locale.get', 'result.locale'],
        ['novaOS.badge.set', '.then(function() {})'],
        ['novaOS.badge.clear', '.then(function() {})'],
        ['novaOS.secrets.get', 'result.value'],
        ['novaOS.secrets.keys', 'result.keys'],
        ['novaOS.alarms.getAll', 'result.alarms'],
        ['novaOS.alarms.clear', '.then(function() {})'],
        ['novaOS.push.register', 'result || {}'],
        ['novaOS.push.unregister', '.then(function() {})'],
        ['novaOS.settings.get', 'result.value'],
        ['novaOS.settings.set', '.then(function() {})'],
        ['novaOS.ready.get', 'result.permissions'],
        ['novaOS.events.on', 'novaOSEventOn'],
        ['novaOS.events.subscribe', 'nova:events:subscribe'],
        ['novaOS.events.unsubscribe', '.then(function() {})'],
        ['novaOS.registry.watch', 'novaOSEventOn'],
        ['novaOS.registry.get', 'result.found'],
        ['novaOS.geolocation.getCurrentPosition', 'coords: result.coords'],
        ['novaOS.calendar.list', 'result.events'],
        ['novaOS.calendar.save', 'result.event'],
        ['novaOS.calendar.remove', 'result.removed'],
        ['novaOS.contacts.list', 'result.contacts'],
        ['novaOS.contacts.save', 'result.contact'],
        ['novaOS.contacts.remove', 'result.removed'],
        ['novaOS.background.stayAlive', 'enabled: !!(result && result.enabled)'],
        ['novaOS.background.wakeDone', '.then(function() {})'],
        ['novaOS.permissions.request', 'result.granted'],
        ['novaOS.net.websocket', 'wsId: wsId'],
      ];
      for (const [memberPath, marker] of wrapperMarkers) {
        const [surface, ...segments] = memberPath.split('.');
        const method = segments.reduce((value, segment) => value?.[segment], dom.window[surface]);
        expect(typeof method, `Wrapper is missing for ${memberPath}`).toBe('function');
        expect(method.toString(), `Wrapper implementation changed for ${memberPath}`)
          .toContain(marker);
      }
    } finally {
      dom.window.close();
    }
  });

  it('makes every window.nova member linkable', () => {
    const validationSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.package-validation', 'validation.js'),
      'utf8',
    );
    const table = validationSource.split('const LINKABLE = Object.freeze({')[1].split('});')[0];
    const linkable = [...table.matchAll(/(\w+): \d+/g)].map(match => match[1]);
    const dom = evaluateCapabilityShim(true);
    try {
      expect(linkable.sort()).toEqual([...Object.keys(dom.window.nova), 'os'].sort());
      expect(typeof dom.window.novaOS).toBe('object');
    } finally {
      dom.window.close();
    }
  });

  it('documents every live v1 and v2 facade member from the generated capability shim', () => {
    const dom = evaluateCapabilityShim(true);
    try {
      const apiReference = readDoc('api-reference.md');
      const v1Section = apiReference
        .split('## 3. `window.nova` v1 facade', 2)[1]
        ?.split('## 4. `window.novaOS` v2 facade', 1)[0] || '';
      const v2Section = apiReference
        .split('## 4. `window.novaOS` v2 facade', 2)[1]
        ?.split('## 5. Raw channel reference', 1)[0] || '';
      const v1Members = getPublicMemberPaths(dom.window.nova);
      const v2Members = getPublicMemberPaths(dom.window.novaOS);
      const undocumentedV1 = v1Members.filter(member => !v1Section.includes(member));
      const undocumentedV2 = v2Members.filter(member => !v2Section.includes(member));

      expect(undocumentedV1, `Undocumented window.nova members: ${undocumentedV1.join(', ')}`)
        .toEqual([]);
      expect(undocumentedV2, `Undocumented window.novaOS members: ${undocumentedV2.join(', ')}`)
        .toEqual([]);
    } finally {
      dom.window.close();
    }
  });

  it('forces complete permission, capability, and raw IPC inventory coverage', () => {
    const permissionSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.app-permission-manager', 'app-permission-manager.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const permissionNames = extractPermissionNames(permissionSource);
    const permissions = readDoc('permissions.md');
    const apiReference = readDoc('api-reference.md');
    const examples = readDoc('examples.md');

    for (const permission of permissionNames) {
      expect(permissions, `Permission missing from permissions.md: ${permission}`)
        .toContain(permission);
      expect(apiReference, `Permission missing from api-reference.md: ${permission}`)
        .toContain(permission);
      expect(examples, `Permission missing from examples.md: ${permission}`)
        .toContain(permission);
    }

    const capabilitySource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-webview', 'webview.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const capabilityNames = [...capabilitySource.matchAll(/'([a-zA-Z0-9]+(?:\.[a-zA-Z0-9]+)+)'\s*:\s*true/g)]
      .map(match => match[1])
      .filter((value, index, values) => values.indexOf(value) === index)
      .sort();
    for (const capability of capabilityNames) {
      expect(apiReference, `Capability missing from api-reference.md: ${capability}`)
        .toContain(capability);
      expect(examples, `Capability missing from examples.md: ${capability}`)
        .toContain(capability);
    }

    const ipcSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const publicChannels = extractPublicIpcChannels(ipcSource);
    for (const channel of publicChannels) {
      expect(apiReference, `Public IPC channel missing from api-reference.md: ${channel}`)
        .toContain(channel);
      expect(examples, `Public IPC channel missing from examples.md: ${channel}`)
        .toContain(channel);
    }

    const novaUiSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.nova-ui', 'nova-ui.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const novaUiElements = [...novaUiSource.matchAll(
      /customElements\.define\(['"]([^'"]+)['"]|'(nova-[a-z-]+)':\s*Nova[A-Za-z]+\b/g,
    )].map(match => match[1] || match[2])
      .filter((value, index, values) => values.indexOf(value) === index)
      .sort();
    const customElements = [...ipcSource.matchAll(/customElements\.define\(['"]([^'"]+)['"]/g)]
      .map(match => match[1])
      .concat([...readFileSync(
        path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-webview', 'webview.js'),
        'utf8',
      ).replace(/\r\n/g, '\n').matchAll(/customElements\.define\(['"]([^'"]+)['"]/g)]
        .map(match => match[1]))
      .concat(novaUiElements)
      .filter((value, index, values) => values.indexOf(value) === index)
      .sort();
    const novaUiGuide = readDoc('nova-ui.md');
    for (const element of novaUiElements) {
      expect(novaUiGuide, `Custom element missing from nova-ui.md: ${element}`)
        .toContain(element);
    }
    for (const element of customElements) {
      expect(apiReference, `Custom element missing from api-reference.md: ${element}`)
        .toContain(element);
      expect(examples, `Custom element missing from examples.md: ${element}`)
        .toContain(element);
    }
  });

  it('documents every NovaUI namespace export', () => {
    const novaUiSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.nova-ui', 'nova-ui.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const block = novaUiSource.match(/const NovaUI = Object\.freeze\(\{([\s\S]*?)\n  \}\);/)?.[1] ?? '';
    const exports = [...block.matchAll(/^\s{4}([A-Za-z][A-Za-z0-9]*),$/gm)]
      .map(match => match[1])
      .filter((value, index, values) => values.indexOf(value) === index)
      .sort();
    expect(exports.length).toBeGreaterThan(5);

    const guide = readDoc('nova-ui.md');
    const apiReference = readDoc('api-reference.md');
    for (const name of exports) {
      expect(guide, `NovaUI export missing from nova-ui.md: ${name}`).toContain(name);
      expect(apiReference, `NovaUI export missing from api-reference.md: ${name}`).toContain(name);
    }
  });

  it('keeps chart and rich-text public examples complete', () => {
    const chartDoc = readDoc('nova-charts.md');
    const richTextDoc = readDoc('nova-rich-text.md');
    const apiReference = readDoc('api-reference.md');
    const chartFences = readFences(chartDoc);
    const richTextFences = readFences(richTextDoc);
    const chartJs = chartFences.filter(fence => fence.language === 'js').map(fence => fence.source).join('\n');
    const chartHtml = chartFences.filter(fence => fence.language === 'html').map(fence => fence.source).join('\n');
    const richTextJs = richTextFences.filter(fence => fence.language === 'js').map(fence => fence.source).join('\n');
    const richTextHtml = richTextFences.filter(fence => fence.language === 'html').map(fence => fence.source).join('\n');

    for (const marker of [
      'chart.type', 'chart.height', 'traffic.barGrouping', 'chart.labels',
      'chart.series', 'storage.slices', "chart.addEventListener('charthover'",
      "chart.addEventListener('chartclick'",
    ]) {
      expect(chartJs, `Chart example missing: ${marker}`).toContain(marker);
    }
    for (const marker of ['stroke:', 'color:']) {
      expect(chartJs, `Chart series/slice option example missing: ${marker}`).toContain(marker);
    }
    for (const marker of [
      'type="line"', 'type="bar"', 'type="pie"', 'type="donut"',
      'type="sparkline"', 'bar-grouping="side"', 'aria-label',
    ]) {
      expect(chartHtml, `Chart HTML example missing: ${marker}`).toContain(marker);
    }
    for (const marker of [
      'editor.value', 'editor.disabled', 'editor.focus()', 'editor.toolbar',
      "editor.addEventListener('input'", 'editor.setLink', 'editor.insertImage',
    ]) {
      expect(richTextJs, `Rich-text example missing: ${marker}`).toContain(marker);
    }
    for (const marker of [
      'value=', 'disabled', 'toolbar=', 'aria-label',
    ]) {
      expect(richTextHtml, `Rich-text HTML example missing: ${marker}`).toContain(marker);
    }
    for (const command of [
      'bold', 'italic', 'strike', 'code', 'h1', 'h2', 'bulletList',
      'orderedList', 'blockquote', 'codeBlock', 'link', 'image', 'undo', 'redo',
    ]) {
      expect(richTextDoc, `Rich-text command missing: ${command}`).toContain(command);
    }
    for (const marker of [
      'type', 'height', 'bar-grouping', 'barGrouping', 'labels', 'series',
      'slices', 'charthover', 'chartclick',
    ]) {
      expect(apiReference, `Chart API-reference entry missing: ${marker}`).toContain(marker);
    }
    for (const marker of [
      'value', 'disabled', 'toolbar', 'input', 'focus()', 'setLink()', 'insertImage()',
    ]) {
      expect(apiReference, `Rich-text API-reference entry missing: ${marker}`).toContain(marker);
    }
  });

  it('forces manifest field and document index completeness', () => {
    const validationSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.package-validation', 'validation.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const manifestFields = [...validationSource.matchAll(/\bmanifest\.([A-Z_a-z][A-Z_a-z0-9]*)/g)]
      .map(match => match[1])
      .filter((value, index, values) => values.indexOf(value) === index)
      .sort();
    const guide = readDoc('guide.md');
    for (const field of manifestFields) {
      // hostLink is internal to first-party apps, so it is left out on purpose.
      if (!['entry', 'hostLink'].includes(field)) {
        expect(guide, `Manifest field missing from guide.md: ${field}`)
          .toContain(field);
      }
    }

    const index = readDoc('index.md');
    for (const name of [
      'guide.md',
      'build.md',
      'examples.md',
      'api-reference.md',
      'nova-ui.md',
      'permissions.md',
      'legacy-and-removed.md',
      'nxf.md',
      'internal/users-and-sessions.md',
    ]) {
      expect(index, `Documentation index missing ${name}`)
        .toContain(name);
    }

    const examples = readDoc('examples.md');
    const numbered = [...examples.matchAll(/^## (\d+)\./gm)].map(match => Number(match[1]));
    for (let index = 1; index <= numbered.length; index++) {
      expect(numbered, `examples.md numbered sections must be sequential`)
        .toContain(index);
    }
  });

  it('keeps both nested-webview DOM event catalogs aligned with their runtime producers', () => {
    const apiReference = readDoc('api-reference.md');
    const service = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'apps', 'system-webview', 'service.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const facade = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-webview', 'webview.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const hostEventsBlock = service.match(/const WEBVIEW_EVENTS = \[([\s\S]*?)\n  \];/)?.[1];
    expect(hostEventsBlock).toBeTruthy();
    const hostEvents = [...hostEventsBlock.matchAll(/'([^']+)'/g)].map(([, event]) => event);
    const nestedElementSection = apiReference
      .split('The `<nova-nested-webview>` element dispatches plain `Event` objects.', 2)[1]
      ?.split('\n\nThe host event forwarder', 1)[0] || '';
    const nestedDocumentedEvents = nestedElementSection.split(/\r?\n/)
      .filter(line => line.startsWith('| `'))
      .flatMap(line => [...line.split('|')[1].matchAll(/`([^`]+)`/g)]
        .flatMap(([, names]) => names.split(', ')));
    expect(nestedDocumentedEvents).toEqual(expect.arrayContaining([
      ...hostEvents, 'contextmenu', 'annotation-export', 'navigation-blocked', 'newwindow',
    ]));

    // NovaSpeechRecognition and the speechSynthesis shim classes share this file
    // and have their own _emit(); their events are documented with the speech
    // channels, not as NovaBrowserView events.
    const browserViewFacade = facade
      .replace(/\n  class NovaSpeechRecognition [\s\S]*?\n  }\n/, '\n')
      .replace(/\n  class NovaSpeechSynthesisUtterance [\s\S]*?\n  }\n/, '\n')
      .replace(/\n  class NovaSpeechSynthesis [\s\S]*?\n  }\n/, '\n');
    const browserViewEvents = [...browserViewFacade.matchAll(/this\._emit\('([^']+)'/g)]
      .map(([, event]) => event);
    const browserViewSection = apiReference
      .split('#### NovaBrowserView', 2)[1]
      ?.split('#### NovaNestedWebview', 1)[0] || '';
    const documentedBrowserViewEvents = browserViewSection.split(/\r?\n/)
      .filter(line => line.startsWith('| `'))
      .flatMap(line => [...line.split('|')[1].matchAll(/`([^`]+)`/g)]
        .flatMap(([, names]) => names.split(', ')));
    expect(documentedBrowserViewEvents).toEqual(expect.arrayContaining(browserViewEvents));
  });

  it('executes the real NovaRoot broker and checks its documented public members', async () => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', {
      url: 'https://app.local/index.html',
      runScripts: 'outside-only',
    });
    const rootSource = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.root-broker', 'root-broker.js'),
      'utf8',
    ).replace(/\nconst NovaRoot = \(typeof window !== 'undefined' \? window : globalThis\)\.NovaRoot;\s*export \{ NovaRoot \};\s*$/, '');
    dom.window.Buffer = Buffer;
    dom.window.OS = { settings: { get: () => false }, windows: { get: () => null } };
    dom.window.require = name => {
      if (name === 'child_process') return { execFileSync: () => 'sudo 1.0' };
      if (name === 'fs') return {};
      if (name === 'path') return path;
      if (name === 'os') return { tmpdir: () => 'C:\\Temp' };
      throw new Error(`Unexpected NovaRoot module request: ${name}`);
    };

    try {
      vm.runInContext(rootSource, dom.getInternalVMContext());
      const publicMembers = Object.keys(dom.window.NovaRoot).sort();
      const documented = readDoc('permissions.md');
      expect(publicMembers).toEqual([
        'cp', 'endSession', 'mkdirp', 'readFile', 'requestSession', 'rm', 'run', 'status', 'writeFile',
      ]);
      for (const member of publicMembers) {
        expect(documented).toMatch(new RegExp(`\\b${member}\\s*\\(`));
      }
      expect(dom.window.NovaRoot.status()).toMatchObject({
        available: true,
        rootMode: false,
        appId: null,
        sessionActive: false,
        sessionUntil: null,
      });
    } finally {
      dom.window.close();
    }
  });

  it('executes the real NovaLibraries loader and checks import and ready behavior', async () => {
    const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
      url: 'https://app.local/index.html',
      runScripts: 'outside-only',
    });
    const importedUrls = [];
    const packageId = 'com.example.format';
    const packageRecord = {
      hash: 'fixture-hash',
      package: {
        manifest: {
          id: packageId,
          entry: 'index.js',
          exports: ['formatDate'],
          styles: ['format.css'],
          uses: [],
        },
        files: {
          'index.js': Buffer.from('export const formatDate = () => "Dec 6, 2026";').toString('base64'),
          'format.css': Buffer.from('.format { color: red; }').toString('base64'),
        },
      },
      raw: '{}',
    };
    const previousStore = window.NovaAppPackageStore;
    window.NovaAppPackageStore = { getLibraries: async () => [packageRecord] };
    vi.stubGlobal('AppPackage', {
      resolveLibraries: async () => ({
        packages: [{ id: packageId, hash: packageRecord.hash, package: packageRecord.package }],
      }),
    });
    vi.stubGlobal('TrustStore', { list: () => [], isRevoked: () => false });
    dom.window.Blob = class TestBlob {
      constructor(parts) { this.parts = parts; }
    };
    Object.defineProperty(dom.window.URL, 'createObjectURL', { value: () => 'fixture:novalib' });
    Object.defineProperty(dom.window.URL, 'revokeObjectURL', { value: () => {} });
    dom.window.__docsImport = async url => {
      importedUrls.push(url);
      return { formatDate: () => 'Dec 6, 2026' };
    };

    try {
      const loader = (await AppSandbox._internal.buildLibraryBootstrap({
        manifest: { uses: [{ id: packageId }] },
        files: {},
        signature: '',
        signing: {},
        novabyte_app: true,
        compiled_at: 0,
      })).replace(/^<script>/, '').replace(/<\/script>\s*$/, '')
        .replace('await import(url)', 'await globalThis.__docsImport(url)');
      vm.runInContext(loader, dom.getInternalVMContext());
      await dom.window.NovaLibraries.ready;
      const library = await dom.window.NovaLibraries.import(packageId);

      expect(Object.keys(dom.window.NovaLibraries).sort()).toEqual(['import', 'ready']);
      expect(library.formatDate()).toBe('Dec 6, 2026');
      expect(importedUrls).toEqual(['fixture:novalib']);
      expect(dom.window.document.head.textContent).toContain('.format { color: red; }');
      await expect(dom.window.NovaLibraries.import('missing.library'))
        .rejects.toThrow('Library is not available to this app: missing.library');
      expect(readDoc('build.md')).toContain('NovaLibraries.ready');
      expect(readDoc('build.md')).toContain("NovaLibraries.import('com.example.format')");
    } finally {
      if (previousStore === undefined) delete window.NovaAppPackageStore;
      else window.NovaAppPackageStore = previousStore;
      vi.unstubAllGlobals();
      dom.window.close();
    }
  });

  it('documents every registered raw IPC channel or explicitly marks it internal', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const handlerBlock = runtime.match(
      /const API_HANDLERS = \{([\s\S]*?)\n  \};/,
    )?.[1];
    expect(handlerBlock).toBeTruthy();

    const runtimeChannels = new Set([...handlerBlock.matchAll(
      /^\s*(?:get\s+)?'([^']+)'\s*[:(]/gm,
    )].map(([, channel]) => channel));
    const section = readDoc('api-reference.md')
      .split('## 5. Raw channel reference', 2)[1]
      .split('## 6. Pushed events', 1)[0];
    const tableChannels = new Set();
    for (const line of section.split(/\r?\n/)) {
      if (!line.startsWith('| `nova:')) continue;
      for (const [, channel] of line.split('|')[1].matchAll(/`(nova:[^`]+)`/g)) {
        tableChannels.add(channel);
      }
    }

    const internalOnly = new Set(['nova:audit:eval']);
    expect([...runtimeChannels].filter(channel => !tableChannels.has(channel)).sort())
      .toEqual([...internalOnly]);
    expect(section).toContain('`nova:audit:eval`');
    expect(section).toContain('internal');
  });

  it('lists every literal IPC runtime error code in §8', () => {
    const librariesDir = path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries');
    const runtimeFiles = [];
    const visit = directory => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) visit(entryPath);
        else if (entry.isFile() && entry.name.endsWith('.js')) runtimeFiles.push(entryPath);
      }
    };
    visit(librariesDir);

    const runtimeCodes = new Set();
    for (const file of runtimeFiles) {
      const source = readFileSync(file, 'utf8');
      for (const [, code] of source.matchAll(
        /respondError\([^,\n]+,\s*(?:[^,\n]+),\s*requestId,\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
      )) runtimeCodes.add(code);
      for (const [, code] of source.matchAll(
        /failure\.code\s*=\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
      )) runtimeCodes.add(code);
    }

    const apiReference = readDoc('api-reference.md');
    const errorStart = apiReference.indexOf('## 8. Error codes');
    const nextSection = apiReference.indexOf('\n## 9.', errorStart);
    const errorSection = apiReference.slice(
      errorStart,
      nextSection === -1 ? undefined : nextSection,
    );
    const documentedCodes = new Set([...errorSection.matchAll(
      /^\| `([A-Z][A-Z0-9_]+)` \|/gm,
    )].map(([, code]) => code));

    expect([...runtimeCodes].filter(code => !documentedCodes.has(code)).sort()).toEqual([]);
  });

  it('documents exact secrets, mail, admin-users, and nested-webview response and error contracts', () => {
    const apiReference = readDoc('api-reference.md');
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const secrets = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.app-secrets', 'app-secrets.js'),
      'utf8',
    );
    const webviewService = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'apps', 'system-webview', 'service.js'),
      'utf8',
    );

    for (const response of [
      '{ success: true, persisted: result.persisted !== false }',
      '{ success: true, value: value }',
      '{ success: true, deleted: deleted }',
    ]) expect(ipc).toContain(response);
    for (const keyRule of [
      "key === key.trim()",
      "key !== '__proto__'",
      "key !== 'constructor'",
      "key !== 'prototype'",
    ]) expect(secrets).toContain(keyRule);
    for (const schema of [
      '{success:true, persisted:boolean}',
      '{success:true, value:string|null}',
      '{success:true, deleted:boolean}',
      'invalid keys resolve `{success:true, value:null}`',
      'invalid keys resolve `{success:true, deleted:false}`',
      "{success:true,action:'connect'",
      '{success:true, action:\'preview\', token:string}',
      '{success:true, action:\'batch\', op:\'read\'|\'move\'}',
      '{success:true, messageId:string}',
      '{success:true,data:{users:',
      '{success:true,sessions:{id:string',
      '{success:true,revoked:true}',
    ]) expect(apiReference).toContain(schema);
    for (const message of [
      'type, host, user and pass are required',
      'Plaintext connections are not supported',
      'Unknown session action',
      'uid is required for action "message"',
      'query is required for action "search"',
      'html string is required for action "preview"',
      'uids array is required',
      'dest is required for op "move"',
      'No email account connected — open the Email app and connect an account first',
      'device:notifications permission required',
      'An administrator account is required for account management',
      'Not permitted to revoke this session',
      'Invalid page-find query or options',
    ]) {
      expect(ipc + webviewService).toContain(message);
      expect(apiReference).toContain(message);
    }
  });

  it('documents the host-only data-clear channel outside the public channel table', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const forbiddenBlock = runtime.match(
      /const GUEST_FORBIDDEN_IPC_APIS = new Set\(\[([\s\S]*?)\n  \]\);/,
    )?.[1];
    expect(forbiddenBlock).toContain("'nova:system:data:clear'");

    const apiReference = readDoc('api-reference.md');
    const unavailable = apiReference.split('### Unavailable host APIs', 2)[1]
      ?.split('\n---', 1)[0];
    expect(unavailable).toContain('`nova:system:data:clear`');
    expect(unavailable).toContain('`WIPE_ERROR`');
    expect(apiReference).toContain(
      '`nova:system:data:clear` (host-only; see §5 Unavailable host APIs)',
    );
  });

  it('lists every readable settings key from the runtime allowlist', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const sourceBlock = runtime.match(
      /const SETTINGS_READABLE_KEYS = new Set\(\[([\s\S]*?)\n  \]\);/,
    )?.[1];
    expect(sourceBlock).toBeTruthy();
    const runtimeKeys = [...sourceBlock.matchAll(/'([^']+)'/g)]
      .map(([, key]) => key);
    const settingsSection = readDoc('api-reference.md').match(
      /### 4\.12 `settings`[\s\S]*?(?=\n### 4\.13)/,
    )?.[0];
    expect(settingsSection).toBeTruthy();
    const keyList = settingsSection
      .split('Readable settings keys (29, case-sensitive):', 2)[1]
      ?.split('\n\n', 1)[0];
    expect(keyList).toBeTruthy();
    const documentedKeys = [...keyList.matchAll(/`([^`]+)`/g)]
      .map(([, key]) => key);

    expect(runtimeKeys).toHaveLength(29);
    expect(sorted(documentedKeys)).toEqual(sorted(runtimeKeys));
  });

  it('matches the 65 permission names and risk levels in the runtime catalog', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.app-permission-manager', 'app-permission-manager.js'),
      'utf8',
    );
    const sourceBlock = runtime.match(
      /const PERMISSION_CATEGORIES = Object\.freeze\(\{([\s\S]*?)\n  \}\);/,
    )?.[1];
    expect(sourceBlock).toBeTruthy();

    const runtimePermissions = [...sourceBlock.matchAll(
      /'([^']+)'\s*:\s*\{\s*category:\s*'[^']+'\s*,\s*risk:\s*'([^']+)'/g,
    )].map(([, name, risk]) => `${name}:${risk}`);
    const docPermissions = [...readDoc('permissions.md').matchAll(
      /^### `([^`]+)` — Risk: (low|medium|high|critical) — Category:/gm,
    )].map(([, name, risk]) => `${name}:${risk}`);

    // NBOSP 3.1 expanded the catalog 53 → 64 (11 new permissions across the
    // system/device/filesystem categories — see permissions.md §4); the
    // iframe-runtime work added sandbox:iframe as the 65th.
    expect(runtimePermissions).toHaveLength(65);
    expect(sorted(docPermissions)).toEqual(sorted(runtimePermissions));
  });

  it('matches the OS-bus event names in the runtime allowlist', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const sourceBlock = runtime.match(
      /const ALLOWED_EVENT_NAMES = new Set\(\[([\s\S]*?)\n  \]\);/,
    )?.[1];
    expect(sourceBlock).toBeTruthy();

    const uncommentedSource = sourceBlock
      .split(/\r?\n/)
      .map(line => line.replace(/\/\/.*$/, ''))
      .join('\n');
    const runtimeEvents = [...uncommentedSource.matchAll(/'([^']+)'/g)]
      .map(([, name]) => name);
    const apiReference = readDoc('api-reference.md');
    const section = apiReference.match(
      /### 6\.2 Subscribable OS-bus events[\s\S]*?(?=\n## |\s*$)/,
    )?.[0];
    expect(section).toBeTruthy();

    const docEvents = section.split(/\r?\n/)
      .filter(line => line.startsWith('| `'))
      .flatMap(line => [...line.split('|')[1].matchAll(/`([^`]+)`/g)].map(([, name]) => name));

    expect(runtimeEvents).toHaveLength(21);
    expect(sorted(docEvents)).toEqual(sorted(runtimeEvents));

    const inactiveEvents = [
      'system:notification',
      'system:workspaceChanged',
      'system:power',
      'system:network',
      'calendar:reminder',
    ];
    const runtimeFiles = [];
    const visit = directory => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) visit(entryPath);
        else if (entry.isFile() && entry.name.endsWith('.js')) runtimeFiles.push(entryPath);
      }
    };
    visit(path.join(REPO_ROOT, 'NBOSP', 'js'));
    const runtimeSource = runtimeFiles.map(file => readFileSync(file, 'utf8')).join('\n');
    for (const eventName of inactiveEvents) {
      expect(section).toContain(`\`${eventName}\``);
      expect(section).toContain('no active `OS.events.emit` producer exists');
      const literalEmit = new RegExp(
        `\\.events(?:\\?\\.)?\\.emit(?:\\?\\.)?\\(\\s*['"]${eventName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`,
      );
      expect(runtimeSource).not.toMatch(literalEmit);
    }
  });
});

describe('external developer behavior contracts', () => {
  it('distinguishes browser globals from NovaByte APIs and documents storage isolation', () => {
    const guide = readDoc('guide.md');
    const permissions = readDoc('permissions.md');
    const lifecycle = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-lifecycle', 'lifecycle.js'),
      'utf8',
    );
    const network = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-network', 'network.js'),
      'utf8',
    );

    for (const phrase of [
      '`document.title`',
      '`window.close()`',
      '`resizeTo()`, `moveTo()`',
      '`localStorage`, `sessionStorage`, IndexedDB, cookies',
      '`window.open()` and `<a target="_blank">`',
      '`navigator.clipboard`',
      '`navigator.geolocation`',
      '`new Notification()`',
      '`alert()`, `confirm()`, `prompt()`',
      "Mediated `fetch` does not send the OS host's session cookies",
      'the opaque origin comes from the Content Security Policy that serves the page',
      'sandbox:escape-popups',
      '`novaOS.app.openUrl(url)`',
    ]) expect(guide).toContain(phrase);
    expect(guide).toContain("script-src  'self' blob: 'unsafe-inline' 'wasm-unsafe-eval';");
    expect(permissions).toContain('opaque origin');
    expect(permissions).toContain('close and relaunch the app after consent');
    expect(permissions).toContain('isolated by account, app id, and signer');
    expect(lifecycle).toContain('!webviewHasSameOrigin');
    expect(lifecycle).toContain('partitionCleanupRequired');
    expect(network).toContain("credentials: 'omit'");
    expect(network).toContain('resolved.username || resolved.password');
  });

  it('documents API selection, event ordering, and duplicate-operation behavior', () => {
    const api = readDoc('api-reference.md');
    const examples = readDoc('examples.md');
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );

    for (const phrase of [
      'Choosing between overlapping APIs',
      '`novaOS.fs.appdata`',
      '`novaOS.registry`',
      '`novaOS.secrets`',
      '`nova.files.open/save`',
      '`novaOS.notifications.show`',
      '`nova.appearance.set`',
      '`nova.wallpaper.set`',
      '`system:autostart`',
      "`action:'accounts.list'`",
      'Register `alarms.onAlarm`, `share.onInbound`, and `push.onMessage`',
      'A provider must finish `nova.ipc.provide(endpoint, handler)` registration',
      'either the source or target sandbox closes',
      '`REMOTE_ERROR`',
      'picked-file `id` is not a durable token',
      'deduplicate messages by their `id`',
      'existing id returns `created:false`',
      'same-name create replaces',
      '`persisted:false`',
      '`window.setTitle()` changes the OS title bar',
      'a frameless window has no title bar',
      'unmaximizes it',
      '`badge.set()` updates the taskbar',
      '`wallpaper.set()` can be blocked',
      '`app.share()` explicitly opens the OS share sheet',
    ]) expect(api).toContain(phrase);
    expect(examples).toContain('register queued-event handlers first');
    expect(examples).toContain('await `nova.ipc.provide(endpoint, handler)`');
    expect(ipc).toContain('created: res.created');
    expect(ipc).toContain('persisted: result.persisted !== false');
    expect(api).not.toContain('action-specific exact');
  });

  it('describes the separate overlay and mail-preview sanitizers', () => {
    const api = readDoc('api-reference.md');
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const email = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'email', 'helpers.js'),
      'utf8',
    );

    expect(api).toContain('sanitized with DOMPurify');
    expect(api).toContain('Email previews use a separate custom allowlist sanitizer');
    expect(api).toContain('remote `<img>` sources are routed');
    expect(api).toContain('through the image proxy');
    expect(ipc).toContain("FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'base', 'meta', 'link']");
    expect(email).toContain("const DROP_CONTENT_TAGS = new Set([");
    expect(email).toContain("const BLOCKED_ATTRS = /^on\\w+$|^srcdoc$|^formaction$|^action$/i;");
    expect(email).toContain("const proxied = '/api/email-image?url=' + encodeURIComponent(v);");
  });

  it('retains the audited packaging and runtime fallback contracts', () => {
    const guide = readDoc('guide.md');
    const build = readDoc('build.md');
    const nxf = readDoc('nxf.md');
    const api = readDoc('api-reference.md');

    expect(guide).toContain('Hide and block launch unless Developer Mode is enabled.');
    expect(api).toContain('devOnly hidden unless devMode');
    expect(build).toContain('user must explicitly choose **Install Anyway** to continue');
    expect(build).toContain('checks trust again when launching an unverified installed app');
    expect(build).toContain('modified package contents are checked separately');
    expect(build).toContain('defaults to `<project>/dist`');
    expect(build).toContain('cannot be combined with `--all`');
    expect(nxf).toContain('may ignore NXF metadata');
    expect(nxf).toContain('ordinary app entry point');
  });

  it('documents safe package-scanner usage and developer best practices', () => {
    const guide = readDoc('guide.md');
    const build = readDoc('build.md');
    const api = readDoc('api-reference.md');
    const examples = readDoc('examples.md');
    const scanner = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'apps', 'scanner', 'service.js'),
      'utf8',
    );
    const contentScan = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.package-content-scan', 'content-scan.js'),
      'utf8',
    );
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const appManager = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'apps', 'appmanager', 'app.js'),
      'utf8',
    );

    expect(guide).toContain('#### Package content scanner');
    expect(guide).toContain('checks each packaged file, not just the manifest entry point');
    expect(guide).toContain('disguised executables');
    expect(guide).toContain('active content in rendered markup');
    expect(guide).toContain('suspicious code obfuscation or dynamic');
    expect(guide).toContain('The scanner is not an antivirus engine');
    expect(guide).toContain('### Best Practices');
    expect(guide).toContain('Register push, alarm, and inbound-share listeners immediately');
    expect(guide).toMatch(/Push delivery is\s+at-least-once/);
    expect(guide).toContain('record handled message `id` values');
    expect(guide).toContain('permissions.checkRateLimited()');
    expect(guide).toContain('PERMISSION_DENIED');
    expect(guide).toMatch(/handle\s+a `false` permission result/);
    expect(guide).toContain('eval-based devtool or source-map output');
    expect(guide).toContain('update a notification using a stable tag');
    expect(guide).toMatch(/New posts are limited to 10 per minute/);
    expect(guide).toMatch(/tagged updates have a separate 60-per-minute budget/);
    expect(guide).toContain('`off`/`unwatch`');
    expect(guide).toContain('use `novaOS.secrets`');

    expect(build).toContain('each packaged file with static heuristics');
    expect(build).toContain('eval-based source-map modes');
    expect(api).toContain('MALICIOUS_PACKAGE` (scanner verdict)');
    expect(api).toContain('SCANNER_UNAVAILABLE` (scanner service missing; fail closed)');
    expect(api).toContain('SCAN_FAILED` (scanner throws for a file; fail closed)');
    expect(api).toContain('all package files are checked, not only the entry point');
    expect(api).toContain('File "<relPath>" was flagged by scanner rule "<rule>" and installation was blocked: <reason>');
    expect(api).toContain('Could not scan "<relPath>": <err.message || err>');
    expect(api).toContain('matched a pattern associated with malicious files');
    expect(build).toContain('App Manager shows the flagged package filename and');
    expect(build).toContain('Package content scan failed for "<relPath>": <err.message || err>');
    expect(examples).toContain('Programmatic install returns `SCANNER_UNAVAILABLE` or `SCAN_FAILED`');

    expect(scanner).toContain('ACTIVE_CONTENT_PATTERNS');
    expect(scanner).toContain('OBFUSCATION_PATTERNS');
    expect(contentScan).toContain('scanBase64');
    expect(ipc).toContain('SCANNER_UNAVAILABLE');
    expect(ipc).toContain('SCAN_FAILED');
    expect(ipc).toContain('MALICIOUS_PACKAGE');
    expect(ipc).toContain('File "${relPath}" was flagged by scanner rule "${verdict.rule');
    expect(ipc).toContain('Could not scan "${relPath}": ${err?.message || err}');
    expect(appManager).toContain('showMaliciousFileDialog(pkg.manifest, { fileName: relPath, reason: verdict.reason })');
    expect(appManager).toContain('Package content scan failed for "${relPath}": ${err?.message || err}');
    expect(appManager).toContain('body: String(err.message || err)');

    // Stable rule ids: every unsafe verdict carries a locale-independent rule
    // id that install errors surface next to the (localized) reason text.
    for (const rule of [
      'double-extension', 'executable-type', 'magic-mismatch',
      'html-active-content', 'rendered-active-content', 'obfuscated-content',
      'high-entropy', 'invalid-file', 'unreadable', 'invalid-base64',
    ]) {
      expect(scanner, `Scanner must emit the stable rule id '${rule}'`).toContain(`rule: '${rule}'`);
    }
    expect(ipc).toContain('"${verdict.rule || \'unknown\'}"');
    expect(contentScan).toContain('flagged by the content scanner (${verdict?.rule');
    expect(guide).toContain('A flagged file fails the install (fail closed) with no override');
    expect(guide).toContain('a stable rule id');
    expect(guide).toContain('no file can be exempted from scanning');
    expect(build).toContain('If a bundle or dependency gets blocked');
  });
});

describe('audit regressions: exact contracts and cross-document parity', () => {
  const api = readDoc('api-reference.md');
  const guide = readDoc('guide.md');
  const permissions = readDoc('permissions.md');
  const examples = readDoc('examples.md');

  it('keeps every documented raw channel registered, legacy, or explicitly internal', () => {
    const runtime = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    const handlerBlock = runtime.match(/const API_HANDLERS = \{([\s\S]*?)\n  \};/)?.[1];
    const runtimeChannels = new Set([...handlerBlock.matchAll(
      /^\s*(?:get\s+)?'([^']+)'\s*[:(]/gm,
    )].map(([, channel]) => channel));
    const legacyBlock = runtime.match(/const LEGACY_VFS_CHANNEL_ALIASES = Object\.freeze\(\{([\s\S]*?)\n  \}\);/)?.[1];
    const legacyChannels = new Set([...legacyBlock.matchAll(/'([^']+)'\s*:/g)].map(([, channel]) => channel));

    const section = api.split('## 5. Raw channel reference', 2)[1].split('## 6. Pushed events', 1)[0];
    const documented = new Set();
    for (const line of section.split(/\r?\n/)) {
      if (!line.startsWith('| `nova:')) continue;
      for (const [, channel] of line.split('|')[1].matchAll(/`(nova:[^`]+)`/g)) documented.add(channel);
    }
    const allowedInternal = new Set(['nova:audit:eval']);
    const phantom = [...documented].filter(channel =>
      !runtimeChannels.has(channel) && !legacyChannels.has(channel) && !allowedInternal.has(channel));
    expect(phantom, `Documented channels missing from the runtime: ${phantom.join(', ')}`)
      .toEqual([]);
    for (const legacy of legacyChannels) {
      expect(api, `Legacy channel ${legacy} is not documented`).toContain(`\`${legacy}\``);
    }
  });

  it('documents the scheduler wake deadline fixture and the interactive timeout set', () => {
    const scheduler = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.app-scheduler', 'app-scheduler.js'),
      'utf8',
    );
    expect(scheduler).toContain('const WAKE_DEADLINE_MS = 10 * 1000;');
    expect(scheduler).toContain('const WAKE_INTERVAL_MS = 15 * 60 * 1000;');
    expect(api).toContain('**10 s** (`WAKE_DEADLINE_MS`)');
    expect(api).toContain('every **15 min** (`WAKE_INTERVAL_MS`)');

    const webview = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-webview', 'webview.js'),
      'utf8',
    );
    for (const channel of [
      'nova:context-menu:show', 'nova:download', 'nova:share', 'nova:files:open',
      'nova:files:save', 'nova:dialog:open', 'nova:dialog:save', 'nova:sysdialog:open',
      'nova:sysdialog:save', 'nova:open-with',
    ]) {
      expect(webview).toContain(`'${channel}': true`);
      expect(api).toContain(`\`${channel}\``);
    }
    expect(api).toContain('10-minute bridge timeout');
  });

  it('documents the bridge response envelope added to every raw resolution', () => {
    const webview = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-webview', 'webview.js'),
      'utf8',
    );
    expect(webview).toContain('Object.assign({}, msg.result, { result: msg.result, type: msg.type })');
    expect(api).toContain('`{...result, result, type}`');
    expect(api).toContain("response channel name (`'<channel>:response'`)");
  });

  it('matches the corrected raw response shapes to their runtime handlers', () => {
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const storage = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-storage', 'storage.js'),
      'utf8',
    ).replace(/\r\n/g, '\n');

    expect(ipc).toContain('success: true,\n      id: app.id,');
    expect(api).toContain('`{success:true,id:string,name:string,version:string,icon:string|null');
    expect(ipc).toContain("removed: true,\n        cleanupErrors: result?.cleanupErrors || []");
    expect(api).toContain('`{success:true,removed:true,cleanupErrors:{path:string,message:string}[]}`');
    expect(storage).toContain('success: true,\n        usage,\n        budget:');
    expect(api).toContain('`{success:true,usage:number,budget:number}`');
    expect(storage).toContain("return respond(webview, 'nova:media:query', requestId, { files });");
    expect(api).toContain('`{files:{id:string,name:string,type:');
    expect(api).not.toContain('`{success:boolean,files:{id:string,name:string,type:');
    expect(storage).toContain("return respond(webview, 'nova:fs:write', requestId, { success: true, id: node.id });");
    expect(api).toContain('update (picked id or path) `{success:true,id:string}`');
    expect(ipc).toContain("return respond(webview, 'nova:app:info', requestId, {\n      success: true,");
    expect(ipc).toContain("return respond(webview, 'nova:push:unregister', requestId, { success: true, removed: had });");
    expect(api).toContain('`{success:true,removed:boolean}` (drops token AND queue)');
    expect(ipc).toContain("return respond(webview, 'nova:ipc:register', requestId, { success: true, endpoint });");
    expect(api).toContain('`{success:true,endpoint:string}`');
    expect(ipc).toContain("return respond(webview, 'nova:ipc:broadcast:subscribe', requestId, { success: true, action });");
    expect(api).toContain('`{success:true,action:string}`');
    expect(ipc).toContain("return respond(webview, 'nova:ipc:invoke', requestId, outcome.result);");
    expect(api).toContain("The provider's return value itself");
  });

  it('documents the shared launch and default-apps rate-limit windows', () => {
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    expect(ipc).toContain("const openTimes = (crossAppLaunchRateLimits.get(app.id) || [])");
    expect(ipc).toContain("const launchTimes = (crossAppLaunchRateLimits.get(app.id) || [])");
    expect(api).toContain('**30/min total, shared**');
    expect(api).toContain('**12/min total, shared**');
  });

  it('documents v1 WebSocket callback payloads as the full push object', () => {
    const webview = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-webview', 'webview.js'),
      'utf8',
    );
    expect(webview).toContain('cbs[k](msg.result);');
    expect(api).toContain('v1 and v2 message callbacks both receive the raw `{wsId:string,data:string|Blob}` object');
    expect(api).toContain('v1 and v2 error callbacks both receive `{wsId:string,error:string}`');
  });

  it('marks system:notification as a sensitive OS-bus event', () => {
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    expect(ipc).toContain("'system:notification', 'app:installed', 'app:uninstalled', 'app:launched',");
    expect(api).toContain('| `system:notification` | none (sensitive: `system:events`) |');
  });

  it('documents the appearance fields and the root-broker error codes', () => {
    const ipc = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'libraries', 'os.sandbox-ipc', 'ipc.js'),
      'utf8',
    );
    expect(ipc).toContain("const PUBLIC_APPEARANCE_FIELDS = new Set(['theme', 'accentColor', 'highContrast', 'reduceMotion', 'transparentSurfaces', 'novaStyle']);");
    expect(api).toContain('6 writable fields (`theme`, `accentColor`, `highContrast`, `reduceMotion`, `transparentSurfaces`, `novaStyle`)');
    for (const code of ['NOVA_ROOT_DENIED', 'NOVA_SUDO_SETUP', 'NOVA_SUDO_UNAVAILABLE']) {
      expect(api).toContain(`\`${code}\``);
    }
    expect(permissions).toContain('`NOVA_SUDO_UNAVAILABLE`');
  });

  it('contains the complete verbatim error-message catalog', () => {
    expect(api).toContain('### 8.8 Verbatim error messages by channel');
    const catalog = api.split('### 8.8 Verbatim error messages by channel', 2)[1]
      .split('## 9. Legacy compatibility', 1)[0];
    const rows = catalog.split(/\r?\n/).filter(line => line.startsWith('| `nova:'));
    expect(rows.length).toBeGreaterThan(400);
    for (const message of [
      'device:notifications permission required',
      'Max 10 notifications per minute',
      'Max 60 notification updates per minute',
      'Max 10 notification posts per minute',
      'Value exceeds 5242880 byte limit',
      'secret value is limited to 8192 bytes',
      'Max 64 secrets per app',
      'The active account storage quota is unavailable.',
      'Account storage quota exceeded',
      'No email account connected — open the Email app and connect an account first',
      'Plaintext connections are not supported',
      'Unknown session action',
      'uids array is required',
      'dest is required for op "move"',
      'type, host, user and pass are required',
      'smtpHost is required — the server has no way to infer it from the connected IMAP/POP3/EWS account (they are frequently different hosts)',
      'uid is required for action "message"',
      'query is required for action "search"',
      'html string is required for action "preview"',
      'Invalid page-find query or options',
      'File "<relPath>" was flagged by scanner rule "<rule>" and installation was blocked: <reason>',
      'matched a pattern associated with malicious files',
      'Package content scanner is unavailable; installation was refused',
      'Could not scan "<relPath>": <error>',
      'This machine is not in admin mode — enable it in Settings first',
      'An administrator account is required for account management',
      'Not permitted to revoke this session',
      'system:schedule permission required',
      'Max 32 alarms per app',
      'Max 8 watchers per app',
      'Max 5 share sheets per minute',
      'Max 30 badge updates per minute',
      'Max 10 appearance updates per minute',
      'Max 30 cross-app launches per minute',
      'Max 30 Home app launches per minute',
      'Max 30 browser windows per minute',
      'Max 12 per minute',
      'Max 20 app IPC calls per minute',
      'Max 20 app broadcasts per minute',
      'Max 32 channels per app',
      'IPC payload exceeds the 256 KB limit',
      'IPC payload is not JSON-serializable: <error>',
      'Target app did not respond before the IPC timeout',
      'An app sandbox closed before the IPC request completed',
      'Target app does not export this endpoint',
      'Target endpoint is not running',
      'Endpoint is not declared in manifest.ipc.exports',
      'Broadcast action must be declared in manifest.ipc.receives',
      'Event \'<event>\' is not in the subscribable allowlist',
      'Already subscribed to \'<event>\'',
      'event name is required',
      'system:events permission required',
      'Event bus not available',
      'Appearance settings are not available',
      'Appearance change events are not available',
      'Only theme, accentColor, highContrast, reduceMotion, transparentSurfaces, and novaStyle can be changed',
      'Invalid value for appearance setting \'<key>\'',
      'Settings key \'<key>\' is not readable by apps',
      'Settings key \'<key>\' is not writable by apps',
      'system:info permission required',
      'system:settings permission required',
      'Settings service not available',
      'Wallpaper changes are disabled by system policy',
      'key must be \'wallpaperId\' or \'customWallpaper\'',
      'wallpaperId must be a preset id string (stock-blue, stock-dark, …) or null',
      'customWallpaper must be a string image URL (data: URL) or null to clear',
      'value is required (null is only valid for REG_JSON)',
      'path must name a value or key',
      'no such key: <path>',
      'import needs a target key path',
      'key ACL denies read: <reason>',
      'key ACL denies write: <reason>',
      'HKNS/security is only readable with registry.system',
      'HKNS/security is only writable with registry.system',
      'writing HKNU requires registry.system',
      'HKND requires Developer Mode',
      'shared:/media: roots cannot address app data',
      'List app-owned files directly; shared files are available through the file picker or scoped media grants',
      'App-owned files need no grant; shared files require a media read grant, a user-picked file, or fs:access',
      'watching requires the same access as reading: app-owned paths need no grant, shared paths need the nova:fs:read grants',
      'fs:watch permission required',
      'Shared file metadata requires fs:metadata or the matching media read grant',
      'Media queries require a matching media-read grant, fs:metadata, or fs:access',
      'type must be all, image, audio, or video',
      'NovaByte MediaStore is unavailable',
      'Media query offset must be a non-negative integer',
      'Media query limit must be a positive integer',
      'clipboard:read permission required for clipboard access',
      'clipboard:write permission required for clipboard access',
      'Could not write to the system clipboard: <error>',
      'device:camera permission required',
      'device:microphone permission required',
      'device:geolocation permission required',
      'Geolocation not available',
      'Geolocation request timed out',
      'No native location fix was available within <ms> ms',
      'Native location helper returned invalid JSON',
      'Native location helper returned invalid coordinates',
      'Notification service not available',
      'Unknown notification channel \'<channelId>\' — create it first (nova:notifications:createChannel) or declare notifications.channels in the manifest',
      'channel id must match /^[a-zA-Z0-9_-]+$/ and be <= 64 chars',
      'channel requires a non-empty name (<= 60 chars)',
      'either tag or id is required',
      'system:badge permission required',
      'provide count (number 0-999) or text (1-4 characters)',
      'count must be a number between 0 and 999',
      'text must be 1-4 characters after trimming',
      'system:app-launch permission required',
      'Developer Mode must be enabled to launch this app',
      'Window manager not available',
      'An app cannot uninstall itself',
      'No installed app with id <appId>',
      '"<appName>" is a built-in system app and cannot be uninstalled',
      '"<appName>" is a system app and cannot be uninstalled',
      'The app could not be fully uninstalled',
      'package (a parsed .novaapp object) is required',
      'Missing required manifest fields (id, name, version)',
      'Package entry "<entry>" is missing from files',
      'Package file "<relPath>" is not encoded text',
      'Package has no integrity record — install manually via App Manager',
      'Package contents do not match their recorded integrity hashes — install manually via App Manager to review',
      'Install blocked — <reason>. Install manually via App Manager to review and confirm.',
      'Trust store not available',
      '"<appName>" (<appId>) is already installed — install manually via App Manager to replace it',
      'Media type must be all, image, audio, or video',
      'Provide a WireGuard configuration under 16 KiB.',
      'Only installed sandboxed NovaApps can provide a device VPN.',
      'The app must be granted vpn:provider before registering a VPN.',
      'Could not enforce the VPN network boundary for this app',
      'Invalid URL',
      'Only http and https URLs are allowed',
      'Cloud metadata endpoints are not reachable from apps',
      'HTTPS is required for external network requests',
      'Request timed out after 15000 ms',
      'Invalid WebSocket URL',
      'Only ws and wss URLs are allowed',
      'Credentials in WebSocket URLs are not allowed',
      'WSS is required for external WebSocket connections',
      'Geolocation options must be an object',
      'Geolocation timeout must be a non-negative number',
      'enableHighAccuracy must be a boolean',
      'envelope must be a data envelope produced by nova.data.export or nova.data.backup',
      'envelope kind mismatch: expected \'export\', got \'<kind>\'',
      'envelope kind mismatch: expected \'backup\', got \'<kind>\'',
      'envelope.storage must be an object of key/value pairs',
      'envelope belongs to a different app — envelopes only restore into their own app',
      'envelope checksum mismatch — the data is corrupt or was modified',
      // NBOSP 3.1 host services (os.nova-host-services) — every message the
      // new respondError call sites emit, verbatim.
      'system:tray permission required',
      'Tray menus are limited to 32 items with unique id/label entries',
      'No tray icon is registered for this app',
      'system:shortcuts:global permission required',
      'A global shortcut needs a valid accelerator like Ctrl+Alt+P with at least one non-modifier key',
      'Reserved OS keys cannot be used in global shortcuts',
      'system:widgets permission required',
      'Max 30 widget updates per minute',
      'Widget HTML is required, limited to 100000 characters, and must survive sanitization',
      'device:screen-capture permission required',
      'Screen capture picker is unavailable',
      'device:audio-loopback permission required',
      'System audio loopback is unavailable',
      'fs:persist-handles permission required',
      'Only files picked by the user in this session can be retained',
      'Max 32 retained file handles per app',
      'fs:trash permission required',
      'Trash is unavailable',
      'File is not in Trash',
      'User confirmation is required to empty Trash',
      'device:geolocation:background permission required',
      'An app may have at most 1 active geolocation watch',
      'geofence radius must be at least 50 meters',
      'Max 16 geofences per app',
      'system:background:task permission required',
      'An app may run at most 4 background tasks',
      'system:autofill permission required',
      'types must be a non-empty subset of password, passkey, card, address',
      'Autofill query is no longer active',
      'fields must be an object of at most 32 string values of at most 4096 characters',
      'Max 5 authentication verifications per minute',
      'An app may have at most 8 open windows',
      'That window belongs to another app',
      'x and y must be finite numbers',
    ]) {
      expect(catalog, `Missing verbatim error message: ${message}`).toContain(message);
    }
  });

  it('documents non-rejecting nested-webview fallback results separately from error codes', () => {
    const service = readFileSync(
      path.join(REPO_ROOT, 'NBOSP', 'js', 'apps', 'system-webview', 'service.js'),
      'utf8',
    );

    // The annotation fallbacks are ordinary success-channel results the
    // handler returns, not respondError codes — and §5.29 documents them in
    // its response column/paragraph, separately from the error-code lists.
    for (const result of [
      "{success:false,reason:'Annotation layer is not enabled'}",
      "{success:false,reason:'Unsupported annotation command'}",
    ]) {
      expect(api, `Missing documented non-rejecting nested-webview result: ${result}`).toContain(result);
    }
    expect(service).toContain("return { success: false, reason: 'Annotation layer is not enabled' };");
    expect(service).toContain("return { success: false, reason: 'Unsupported annotation command' };");

    // Neither fallback message may appear in the §8.8 respondError catalog.
    const catalog = api.split('### 8.8 Verbatim error messages by channel', 2)[1]
      .split('## 9. Legacy compatibility', 1)[0];
    for (const message of ['Annotation layer is not enabled', 'Unsupported annotation command']) {
      expect(catalog, `Fallback result must not be catalogued as an error message: ${message}`).not.toContain(message);
    }
  });

  it('keeps the corrected cross-document statements in sync', () => {
    expect(api).toContain('`{success:true,id:string,name:string,version:string,icon:string|null');
    expect(api).toContain('`{success:true,usage:number,budget:number}`');
    expect(api).toContain('`{success:true,removed:true,cleanupErrors:{path:string,message:string}[]}`');
    expect(api).toContain('`{success:true,removed:boolean}` (drops token AND queue)');
    expect(api).toContain('`{success:true,endpoint:string}`');
    expect(api).toContain('`{success:true,action:string}`');
    expect(api).toContain("The provider's return value itself");
    expect(api).toContain('update (picked id or path) `{success:true,id:string}`');
    expect(api).toContain("encoding?:'base64'");
    expect(api).toContain("`{cancelled:false,action:'Copy'|'Open link in browser'|'Email'}`");
    expect(api).toContain("`{cancelled:false,action:'Send to <target>',sharedWith,queued}`");
    expect(api).toContain('`username` is present only for a verified system-signed system app and is omitted otherwise');
    expect(api).toContain('**30/min total, shared**');
    expect(api).toContain('**12/min total, shared**');
    expect(api).toContain('`endpoint` is an absolute URL ending in `/api/push/publish`');
    expect(api).toContain('`NOVA_SUDO_UNAVAILABLE`');
    expect(api).toContain('6 writable fields');
    expect(permissions).toContain('`NOVA_SUDO_UNAVAILABLE`');
    expect(permissions).toContain('`endpoint` is an absolute URL ending in `/api/push/publish`');
    expect(guide).toContain('Two documented variants exist');
    expect(guide).toMatch(/New posts are limited to 10 per minute/);
    expect(guide).toMatch(/tagged updates have a separate 60-per-minute budget/);
    expect(examples).toContain('accept must be an array of at most 20 MIME types and/or file extensions');
    expect(examples).toContain('accept must be a string or an array of at most 20 MIME types and/or file extensions');
    expect(examples).toContain('`{ success: true, persisted: false }`');
    expect(examples).toContain('No prefix-count cap is documented');
    expect(examples).toContain("// raw response: { success, action:'account', data:{ ok:true, restored, type, host, user } }");
    expect(examples).toContain('a longer value rejects with `INVALID_ARGS` rather than being truncated');
    expect(examples).toContain('customWallpaper\n// must be a string');
  });

  it('documents the 10 MB picker read cap on every picker channel with the right error code', () => {
    // §4.9 facade: the default styled picker caps reads at 10 MB per file and
    // rejects with DIALOG_ERROR; style:'system' browses the sandbox VFS with
    // no cap; FILE_TOO_LARGE is the v1 nova:files:open code only.
    expect(api).toContain('read cap **10 MB** per file on the default styled picker');
    expect(api).toContain('`FILE_TOO_LARGE` is the `nova:files:open` code');
    expect(api).toContain("with **no** per-file read cap");
    // §5 raw channel rows state the cap and the code each path produces
    expect(api).toContain('`FILE_TOO_LARGE` (> **10 MB**, VFS pick)');
    expect(api).toContain('`PICKER_ERROR` (host-path pick > **10 MB** → `Selected files are limited to 10 MB`)');
    expect(api).toContain('browses the app-accessible sandbox VFS only — no per-file size cap on read');
    expect(api).toContain('`DIALOG_ERROR` (incl. the per-file read cap: > **10 MB** → `Selected files are limited to 10 MB`)');
    // §7.6 limits table names the per-channel codes
    expect(api).toContain('`nova:sysdialog:open` `DIALOG_ERROR` (`Selected files are limited to 10 MB`; `nova:dialog:open` reads the sandbox VFS with no cap)');
    // §8.8 catalog: the oversize message under every code that can carry it
    const catalog = api.split('### 8.8 Verbatim error messages by channel', 2)[1]
      .split('## 9. Legacy compatibility', 1)[0];
    expect(catalog).toContain('| `nova:files:open` | `PICKER_ERROR` | `Selected files are limited to 10 MB` |');
    expect(catalog).toContain('| `nova:sysdialog:open` | `DIALOG_ERROR` | `Selected files are limited to 10 MB` |');
    expect(catalog).toContain('| `nova:files:save` | `PICKER_ERROR` | `Saved files are limited to 10 MB` |');
    expect(catalog).toContain('| `nova:sysdialog:save` | `WRITE_ERROR` | `Saved files are limited to 10 MB` |');
    // guide + examples carry the same contract
    expect(guide).toContain("(`style:'system'` reads the sandbox VFS with no cap)");
    expect(examples).toContain('`DIALOG_ERROR: Selected files are limited to 10 MB`');
    expect(examples).toContain('no size cap — it reads the app-accessible sandbox VFS only');
  });
});
