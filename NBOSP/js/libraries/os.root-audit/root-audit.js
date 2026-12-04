'use strict';

// os.root-audit — root-execution audit trail + revocation reload.
//
// Extracted verbatim from js/platform/security/app-sandbox.js (shared-
// JavaScript-to-NovaLib refactor, split map item H): the root audit store
// (getRootAuditEntries/recordRootAudit/persistRootAudit/flushRootAudit),
// identifyRootCaller, isRootExecutionApp/rootExecutionApps, the installRootApiAudit
// instrumentation and reloadAfterRootRevocation. rootRevocationReloadScheduled
// stays a closure let here; hasRootExecutionGrant (os.sandbox-permissions)
// reads it through the kit accessor at call time.

const g = (typeof window !== 'undefined' ? window : globalThis);

  const rootExecutionApps = new Map();
  const ROOT_AUDIT_STORAGE_KEY = 'novaOS_root_audit';
  const ROOT_AUDIT_MAX_ENTRIES = 1000;
  const rootAuditSetTimeout = window.setTimeout.bind(window);
  const rootAuditClearTimeout = window.clearTimeout.bind(window);
  const rootRevocationSetTimeout = window.setTimeout.bind(window);
  const rootAuditWrappedFunctions = new WeakSet();
  const rootAuditRestorers = [];
  const rootAuditSubscribers = new Set();
  let rootRevocationReloadScheduled = false;
  let rootAuditEntries = null;
  let rootAuditPersistTimer = null;

  function getRootAuditEntries() {
    if (rootAuditEntries) return rootAuditEntries.slice();
    try {
      const saved = JSON.parse(localStorage.getItem(ROOT_AUDIT_STORAGE_KEY) || '[]');
      rootAuditEntries = Array.isArray(saved) ? saved.filter(entry =>
        entry && typeof entry === 'object' && typeof entry.timestamp === 'number'
      ) : [];
      return rootAuditEntries.slice();
    } catch (error) {
      console.error('[RootAccess] Could not read the root audit log:', error);
      rootAuditEntries = [];
      return [];
    }
  }

  function recordRootAudit(app, api, severity = 'info') {
    const entry = {
      timestamp: Date.now(),
      appId: app.id,
      appName: app.name || app.id,
      api,
      severity,
    };
    if (!rootAuditEntries) rootAuditEntries = getRootAuditEntries();
    rootAuditEntries.unshift(entry);
    if (rootAuditEntries.length > ROOT_AUDIT_MAX_ENTRIES) rootAuditEntries.length = ROOT_AUDIT_MAX_ENTRIES;
    if (!rootAuditPersistTimer) {
      rootAuditPersistTimer = rootAuditSetTimeout(() => {
        rootAuditPersistTimer = null;
        persistRootAudit();
      }, 250);
    }
    for (const subscriber of rootAuditSubscribers) {
      try {
        subscriber(entry);
      } catch (error) {
        console.error('[RootAccess] Root audit subscriber failed:', error);
      }
    }
  }

  function persistRootAudit() {
    try {
      localStorage.setItem(ROOT_AUDIT_STORAGE_KEY, JSON.stringify(rootAuditEntries || []));
    } catch (error) {
      console.error('[RootAccess] Could not persist the root audit log:', error);
    }
  }

  function flushRootAudit() {
    if (rootAuditPersistTimer) {
      rootAuditClearTimeout(rootAuditPersistTimer);
      rootAuditPersistTimer = null;
    }
    persistRootAudit();
  }

  function identifyRootCaller(stack) {
    for (const app of rootExecutionApps.values()) {
      const marker = `novaapp:${String(app.id).replace(/[^a-zA-Z0-9_.-]/g, '_')}/`;
      if (stack.includes(marker)) return app;
    }
    return null;
  }

  function isRootExecutionApp(appId) {
    return typeof appId === 'string' && rootExecutionApps.has(appId);
  }

  function installRootApiAudit(app) {
    const existing = rootExecutionApps.get(app.id);
    rootExecutionApps.set(app.id, {
      id: app.id,
      name: app.name || app.id,
      entryLoaded: existing?.entryLoaded === true,
    });
    const seenObjects = new WeakSet();
    const excludedMethods = new Set(['log']);

    function replaceFunction(owner, key, apiPath, constructor = false) {
      let original;
      try {
        original = owner?.[key];
      } catch (error) {
        console.error(`[RootAccess] Could not inspect API ${apiPath}:`, error);
        return;
      }
      if (typeof original !== 'function' || rootAuditWrappedFunctions.has(original)) return;
      const descriptor = Object.getOwnPropertyDescriptor(owner, key);
      const noteCall = () => {
        const caller = identifyRootCaller(new Error().stack || '');
        if (caller) recordRootAudit(caller, apiPath);
      };
      let wrapped;
      if (constructor) {
        wrapped = new Proxy(original, {
          apply(target, thisArg, args) {
            noteCall();
            return Reflect.apply(target, thisArg, args);
          },
          construct(target, args, newTarget) {
            noteCall();
            return Reflect.construct(target, args, newTarget === wrapped ? target : newTarget);
          },
        });
      } else {
        wrapped = function(...args) {
          noteCall();
          return Reflect.apply(original, this, args);
        };
      }
      try {
        owner[key] = wrapped;
        if (owner[key] !== wrapped) return;
        rootAuditWrappedFunctions.add(wrapped);
        rootAuditRestorers.push(() => {
          if (owner[key] !== wrapped) return;
          if (descriptor) Object.defineProperty(owner, key, descriptor);
          else delete owner[key];
        });
      } catch (error) {
        console.error(`[RootAccess] Could not instrument API ${apiPath}:`, error);
      }
    }

    function instrument(value, path, depth) {
      if (!value || typeof value !== 'object' || seenObjects.has(value) || depth > 2) return;
      let prototype;
      try {
        prototype = Object.getPrototypeOf(value);
      } catch (error) {
        console.error(`[RootAccess] Could not inspect API namespace ${path}:`, error);
        return;
      }
      if (prototype !== Object.prototype && prototype !== null) return;
      seenObjects.add(value);

      for (const key of Object.keys(value)) {
        let descriptor;
        let current;
        try {
          descriptor = Object.getOwnPropertyDescriptor(value, key);
          if (!descriptor || !Object.hasOwn(descriptor, 'value')) continue;
          current = descriptor.value;
        } catch (error) {
          console.error(`[RootAccess] Could not inspect API ${path}.${key}:`, error);
          continue;
        }
        const apiPath = `${path}.${key}`;
        if (typeof current === 'function' && !excludedMethods.has(key) && !rootAuditWrappedFunctions.has(current)) {
          replaceFunction(value, key, apiPath);
        } else if (current && typeof current === 'object') {
          instrument(current, apiPath, depth + 1);
        }
      }
    }

    for (const name of [
      'OS', 'FS', 'WM', 'AppRegistry', 'AppPermissionManager', 'Notify',
      'DefaultApps', 'Boot', 'Kernel', 'NovaRegistry', 'NovaSystemWebview',
      'NovaVPNService', 'RegistryPrefs', 'ContextMenu', 'Overlay', 'EventLog',
    ]) {
      const api = window[name];
      if (api && typeof api === 'object') {
        try {
          instrument(api, name, 0);
        } catch (error) {
          console.error(`[RootAccess] Could not instrument API namespace ${name}:`, error);
        }
      }
    }

    for (const [target, apiName, methods] of [
      [window, 'window', ['fetch', 'open']],
      [window.Document?.prototype, 'Document', ['write', 'writeln', 'open', 'close', 'execCommand']],
      [window.Node?.prototype, 'Node', ['appendChild', 'insertBefore', 'removeChild', 'replaceChild']],
      [window.Element?.prototype, 'Element', ['setAttribute', 'removeAttribute', 'insertAdjacentHTML', 'insertAdjacentElement', 'attachShadow']],
      [window.Storage?.prototype, 'Storage', ['setItem', 'removeItem', 'clear']],
      [window.XMLHttpRequest?.prototype, 'XMLHttpRequest', ['open', 'send', 'setRequestHeader', 'abort']],
      [window.WebSocket?.prototype, 'WebSocket', ['send', 'close']],
      [window.History?.prototype, 'History', ['pushState', 'replaceState', 'go', 'back', 'forward']],
      [window.Location?.prototype, 'Location', ['assign', 'replace', 'reload']],
      [window.Navigator?.prototype, 'Navigator', ['sendBeacon']],
    ]) {
      if (!target) continue;
      for (const method of methods) replaceFunction(target, method, `${apiName}.${method}`);
    }
    for (const name of ['XMLHttpRequest', 'WebSocket', 'Worker', 'SharedWorker', 'EventSource']) {
      replaceFunction(window, name, `window.${name}`, true);
    }

    function instrumentNodeLoader(owner, key, label) {
      let original;
      try {
        original = owner?.[key];
      } catch (error) {
        console.error(`[RootAccess] Could not inspect ${label}:`, error);
        return;
      }
      if (typeof original !== 'function' || rootAuditWrappedFunctions.has(original)) return;
      const descriptor = Object.getOwnPropertyDescriptor(owner, key);
      const wrapped = new Proxy(original, {
        apply(target, thisArg, args) {
          const caller = identifyRootCaller(new Error().stack || '');
          const moduleName = typeof args[0] === 'string' ? args[0].slice(0, 128) : '<non-string>';
          if (caller) recordRootAudit(caller, `${label}(${moduleName})`);
          const exports = Reflect.apply(target, thisArg, args);
          if (caller && exports && typeof exports === 'object') {
            instrument(exports, `Node.${moduleName}`, 0);
          }
          return exports;
        },
      });
      try {
        owner[key] = wrapped;
        if (owner[key] !== wrapped) return;
        rootAuditWrappedFunctions.add(wrapped);
        rootAuditRestorers.push(() => {
          if (owner[key] !== wrapped) return;
          if (descriptor) Object.defineProperty(owner, key, descriptor);
          else delete owner[key];
        });
      } catch (error) {
        console.error(`[RootAccess] Could not instrument ${label}:`, error);
      }
    }

    instrumentNodeLoader(window, 'require', 'Node.require');
    instrumentNodeLoader(window.nw, 'require', 'nw.require');
    const processApi = window.process;
    instrumentNodeLoader(processApi?.mainModule, 'require', 'Node.mainModule.require');
    for (const method of ['abort', 'binding', 'chdir', 'dlopen', 'exit', 'kill', 'setgid', 'setuid', 'umask']) {
      replaceFunction(processApi, method, `Node.process.${method}`);
    }
    return existing?.entryLoaded === true;
  }

  function reloadAfterRootRevocation(reason) {
    if (!rootExecutionApps.size || rootRevocationReloadScheduled) return false;
    rootRevocationReloadScheduled = true;
    for (const app of rootExecutionApps.values()) {
      recordRootAudit(app, `Root execution revoked: ${reason}`, 'warn');
    }
    flushRootAudit();
    try {
      if (typeof OS !== 'undefined' && typeof WM !== 'undefined') {
        for (const [windowId, state] of OS.windows || []) {
          if (rootExecutionApps.has(state.appId)) WM.closeWindow(windowId);
        }
      }
    } catch (error) {
      console.error('[RootAccess] Could not close every root app window before reload:', error);
    } finally {
      rootRevocationSetTimeout(() => window.location.reload(), 100);
    }
    return true;
  }

function _resetRootAuditState() {
  for (const restore of rootAuditRestorers.splice(0).reverse()) {
    try { restore(); } catch (error) {
      console.error('[RootAccess] Could not restore test audit instrumentation:', error);
    }
  }
  rootExecutionApps.clear();
  rootAuditSubscribers.clear();
  rootRevocationReloadScheduled = false;
  rootAuditEntries = null;
  if (rootAuditPersistTimer) rootAuditClearTimeout(rootAuditPersistTimer);
  rootAuditPersistTimer = null;
}

const SandboxRootAuditKit = {
  ROOT_AUDIT_MAX_ENTRIES, ROOT_AUDIT_STORAGE_KEY, flushRootAudit, getRootAuditEntries, identifyRootCaller, installRootApiAudit, isRootExecutionApp, persistRootAudit, recordRootAudit, reloadAfterRootRevocation, rootAuditClearTimeout, rootAuditRestorers, rootAuditSetTimeout, rootAuditSubscribers, rootAuditWrappedFunctions, rootExecutionApps, rootRevocationSetTimeout,
  _resetState: _resetRootAuditState,
  get rootRevocationReloadScheduled() { return rootRevocationReloadScheduled; },
};
g.SandboxRootAuditKit = SandboxRootAuditKit;

export { SandboxRootAuditKit };

