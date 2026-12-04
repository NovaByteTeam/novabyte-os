'use strict';

// os.registry-values — value typing, reads and writes.
//
// Extracted verbatim from js/platform/core/nova-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 7): byteLength,
// detectType, coerceValue, expandString (REG_EXPAND_SZ against HKNS/env/*),
// resolveValueTarget, stat, get and set (with quota enforcement).

const { state, ensureReady } = (typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit;
const { VALUE_TYPES, TYPE_SET, DEFAULT_VALUE_NAME, LIMITS, regError, parsePath, DEFAULT_VALUE_NAME_QUOTA_NOTE } = (typeof window !== 'undefined' ? window : globalThis).RegistryPathsKit;
const { emitChanged, auditAppend } = (typeof window !== 'undefined' ? window : globalThis).RegistryEventsKit;
const { commitMutation } = (typeof window !== 'undefined' ? window : globalThis).RegistryOpsKit;
const { ensureHive, walk, resolveNode, assertSameHiveTarget, countNodes } = (typeof window !== 'undefined' ? window : globalThis).RegistryTreeKit;

  // ── Value typing ───────────────────────────────────────────────────────

  function byteLength(type, data) {
    if (type === 'REG_JSON' || type === 'REG_MULTI_SZ') return JSON.stringify(data).length;
    return String(data).length;
  }

  function detectType(value) {
    switch (typeof value) {
      case 'boolean': return 'REG_BOOL';
      case 'number':
        if (Number.isInteger(value) && value >= 0 && value <= 0xFFFFFFFF) return 'REG_DWORD';
        if (Number.isInteger(value) && value >= 0 && Number.isSafeInteger(value)) return 'REG_QWORD';
        throw regError('INVALID_VALUE', 'numbers must be non-negative integers (REG_DWORD/REG_QWORD)');
      case 'string': return 'REG_SZ';
      case 'object':
        return 'REG_JSON';
      default:
        throw regError('INVALID_VALUE', `cannot store a ${typeof value} value in the registry`);
    }
  }

  function coerceValue(type, value) {
    if (!TYPE_SET.has(type)) throw regError('INVALID_VALUE', `unknown value type '${type}'`);
    switch (type) {
      case 'REG_SZ':
      case 'REG_EXPAND_SZ':
        if (typeof value !== 'string') {
          throw regError('INVALID_VALUE', `${type} requires a string`);
        }
        return value;
      case 'REG_MULTI_SZ':
        if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
          throw regError('INVALID_VALUE', 'REG_MULTI_SZ requires an array of strings');
        }
        return value.slice();
      case 'REG_BOOL':
        if (typeof value !== 'boolean') throw regError('INVALID_VALUE', 'REG_BOOL requires true or false');
        return value;
      case 'REG_DWORD':
        if (!Number.isInteger(value) || value < 0 || value > 0xFFFFFFFF) {
          throw regError('INVALID_VALUE', 'REG_DWORD requires an integer between 0 and 4294967295');
        }
        return value;
      case 'REG_QWORD':
        if (!Number.isInteger(value) || value < 0 || !Number.isSafeInteger(value)) {
          throw regError('INVALID_VALUE', 'REG_QWORD requires a non-negative safe integer');
        }
        return value;
      case 'REG_JSON': {
        try { return JSON.parse(JSON.stringify(value ?? null)); } catch (_) {
          throw regError('INVALID_VALUE', 'REG_JSON requires JSON-serializable data');
        }
      }
      case 'REG_BINARY':
        if (typeof value !== 'string' || !/^[A-Za-z0-9+/=]*$/.test(value)) {
          throw regError('INVALID_VALUE', 'REG_BINARY requires a base64 string');
        }
        return value;
      default:
        throw regError('INVALID_VALUE', `unknown value type '${type}'`);
    }
  }

  // ── REG_EXPAND_SZ expansion ────────────────────────────────────────────
  // The variable table lives in the registry itself: every value under
  // HKNS/env/* names a variable (%<name>% → String(data)). Expansion is a
  // single pass — the replacement text is never re-expanded — and unknown
  // variables are left verbatim, both matching Windows behavior.

  function expandString(raw) {
    if (typeof raw !== 'string' || raw.indexOf('%') === -1) return raw;
    let env = {};
    try {
      const envNode = walk(state.value.hives, 'HKNS', ['env'], false);
      if (envNode) {
        for (const [name, entry] of Object.entries(envNode.values)) env[name] = entry.data;
      }
    } catch (_) { env = {}; }
    return raw.replace(/%([^%]+)%/g, (whole, name) => {
      if (Object.prototype.hasOwnProperty.call(env, name)) {
        const value = env[name];
        return value === undefined || value === null ? '' : String(value);
      }
      return whole;
    });
  }


  // ── Value resolution ───────────────────────────────────────────────────

  // Resolves a parsed path to { node, name } where node is the KEY holding
  // value `name`. get/set/stat address the VALUE named by the last segment —
  // EXCEPT when that segment names an existing KEY (bare key path or an
  // explicit '(default)' segment), which addresses that key's default value,
  // Windows-style. Value wins when both exist (pre-v2 behavior). `hives` is
  // the node map to resolve against (state.value.hives live; a single-hive clone
  // inside commitMutation). Links are followed on both probes; writes are
  // same-hive only, enforced separately via assertSameHiveTarget().
  function resolveValueTarget(hives, hive, segments, create, resolveOptions = {}) {
    if (segments.length === 0 || segments[segments.length - 1] === DEFAULT_VALUE_NAME) {
      const parentSegments = segments.length === 0 ? [] : segments.slice(0, -1);
      const parent = resolveNode(hives, hive, parentSegments, { followLinks: true, create, ...resolveOptions });
      return { node: parent ? parent.node : null, name: DEFAULT_VALUE_NAME };
    }
    const name = segments[segments.length - 1];
    const parentSegments = segments.slice(0, -1);
    const parent = resolveNode(hives, hive, parentSegments, { followLinks: true, create, ...resolveOptions });
    if (parent && parent.node.values[name] !== undefined) return { node: parent.node, name };
    // The last segment may name an existing KEY — a bare key path reads and
    // writes that key's default value. Probed without create: a set() to a
    // brand-new path must keep creating a plain VALUE, not a key.
    const asKey = resolveNode(hives, hive, segments, { followLinks: true, ...resolveOptions });
    if (asKey && asKey.node) return { node: asKey.node, name: DEFAULT_VALUE_NAME, keyPath: true };
    return { node: parent ? parent.node : null, name };
  }

  function stat(path) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    const { node, name } = resolveValueTarget(state.value.hives, parsed.hive, parsed.segments, false);
    const entry = node ? node.values[name] : undefined;
    if (!entry) return null;
    const out = { path: parsed.path, type: entry.type, data: entry.data, lastModified: entry.lastModified };
    if (entry.type === 'REG_EXPAND_SZ') out.expanded = expandString(entry.data);
    return out;
  }

  function get(path) {
    const entry = stat(path);
    if (!entry) return undefined;
    return entry.type === 'REG_EXPAND_SZ' ? entry.expanded : entry.data;
  }

  function set(path, value, options = {}) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    const type = options.type ? String(options.type) : detectType(value);
    const data = coerceValue(type, value);
    if (byteLength(type, data) > LIMITS.MAX_VALUE_BYTES) {
      throw regError('QUOTA_EXCEEDED', DEFAULT_VALUE_NAME_QUOTA_NOTE);
    }
    assertSameHiveTarget(parsed, 'writes');
    const before = stat(parsed.path);
    const committed = commitMutation(parsed.hive, (root) => {
      const cloneMap = { [parsed.hive]: root };
      // boundedTo: a link crossing inside the clone must throw, never
      // silently create a phantom target hive that would be discarded.
      const { node, name } = resolveValueTarget(cloneMap, parsed.hive, parsed.segments, true, { boundedTo: parsed.hive });
      if (!node) throw regError('NOT_FOUND', `no such key: ${parsed.path}`);
      const existing = node.values[name];
      if (existing && existing.type === type && JSON.stringify(existing.data) === JSON.stringify(data)) {
        return { changed: false, path: parsed.path, type, data };
      }
      node.values[name] = { type, data, lastModified: Date.now() };
      return { changed: true, path: parsed.path, type, data };
    });
    if (committed.changed) {
      auditAppend(options, 'set', parsed.path, before ? before.data : null, data);
      emitChanged(parsed.hive, parsed.path, { type, value: data, appId: options.appId, source: options.source });
    }
    return { path: parsed.path, type, data, changed: committed.changed };
  }


const g = (typeof window !== 'undefined' ? window : globalThis);
g.RegistryValuesKit = { byteLength, detectType, coerceValue, expandString, resolveValueTarget, stat, get, set };

export { byteLength, detectType, coerceValue, expandString, resolveValueTarget, stat, get, set };
