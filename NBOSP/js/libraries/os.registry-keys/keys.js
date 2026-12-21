'use strict';

// os.registry-keys — tree model and key/tree operations.
//
// Extracted verbatim from js/platform/core/nova-registry.js.
// emptyNode, ensureHive,
// walk, resolveNode, assertSameHiveTarget, countNodes, and the key ops
// remove/rename/setLink/list. validateSubtreeNode and exportTree/
// importTree live here too (documented correction: the map listed neither;
// they are tree operations and consume the same primitives).

const { state, ensureReady } = (typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit;
const { HIVES, HIVE_SET, HIVE_ALIASES, USER_HIVES, USER_DOC_RE, DEFAULT_VALUE_NAME, DEFAULT_VALUE_NAME_QUOTA_NOTE, TYPE_SET, LIMITS, regError, parsePath } = (typeof window !== 'undefined' ? window : globalThis).RegistryPathsKit;
const { emitChanged, auditAppend } = (typeof window !== 'undefined' ? window : globalThis).RegistryEventsKit;
const { commitMutation } = (typeof window !== 'undefined' ? window : globalThis).RegistryOpsKit;

  // ── Tree model ─────────────────────────────────────────────────────────
  // A node is { keys: {name: node}, values: {name: {type, data, lastModified}},
  // link?: 'target path' }. Both maps are sparse; the hive root doubles as
  // the top node. A node with `link` is a symbolic link KEY: it must stay
  // empty (no keys/values of its own) and is followed transparently.

  function emptyNode() {
    return { keys: {}, values: {} };
  }

  function ensureHive(hives, hive) {
    if (!hives[hive]) hives[hive] = { version: LIMITS.HIVE_SCHEMA_VERSION, hive, keys: {}, values: {} };
    return hives[hive];
  }

  // Plain walker (no link following) — kept for direct subtree work on one
  // node map. Live reads and writes go through resolveNode() instead.
  function walk(hives, hive, segments, create) {
    let node = ensureHive(hives, hive);
    for (const seg of segments) {
      // Object.hasOwn guard (2026-11-15 fix, M2): a plain {} inherits
      // __proto__/constructor from Object.prototype, so the old truthiness
      // probe treated them as existing child keys.
      if (!Object.hasOwn(node.keys, seg)) {
        if (!create) return undefined;
        node.keys[seg] = emptyNode();
      }
      node = node.keys[seg];
    }
    return node;
  }

  // Link-aware resolver. Walks hive/segments, transparently jumping across
  // REG_LINK nodes. `hives` is the node map to operate on (state.value.hives for
  // live resolution; a single-hive clone map inside commitMutation — which
  // is why cross-hive writes are rejected up front, a clone cannot reach
  // another hive). When `boundedTo` is set, following a link OUT of that
  // hive throws LINK_CROSS_HIVE instead of silently resolving (or worse,
  // creating a phantom hive in a single-hive clone map). Returns
  // { hive, node, link } or null when a segment is missing and create is
  // false. Throws LINK_LOOP / INVALID_LINK on broken chains.
  function resolveNode(hives, hive, segments, options = {}) {
    const { followLinks = true, create = false, boundedTo = null } = options;
    let curHive = hive;
    let segs = segments.slice();
    let node = ensureHive(hives, curHive);
    let hops = 0;
    let lastLink = null;
    const visited = new Set([curHive]);
    for (let i = 0; i < segs.length; i++) {
      if (!Object.hasOwn(node.keys, segs[i])) {
        if (!create) return null;
        node.keys[segs[i]] = emptyNode();
      }
      node = node.keys[segs[i]];
      if (followLinks && node.link) {
        const target = parsePath(node.link);
        if (target.error) throw regError('INVALID_LINK', `link target '${node.link}' is not a valid registry path`);
        const canonical = target.hive + '/' + target.segments.join('/');
        hops += 1;
        if (visited.has(canonical) || hops > LIMITS.MAX_LINK_HOPS) {
          throw regError('LINK_LOOP', `link chain exceeds ${LIMITS.MAX_LINK_HOPS} hops or loops`);
        }
        visited.add(canonical);
        lastLink = node.link;
        curHive = target.hive;
        if (boundedTo && curHive !== boundedTo) {
          throw regError('LINK_CROSS_HIVE', 'writes through a cross-hive link are not supported; write to the target path instead');
        }
        if (!hives[curHive] && !create) return null;
        node = ensureHive(hives, curHive);
        segs = target.segments.concat(segs.slice(i + 1));
        i = -1; // restart the loop over the re-based segment list
      }
    }
    return { hive: curHive, node, link: lastLink };
  }

  // Resolves where a WRITE to parsed.path would land, following links on the
  // live tree. Writes are same-hive only: a single-hive clone cannot reach
  // another hive's document. boundedTo makes any link crossing throw.
  function assertSameHiveTarget(parsed, verb) {
    const resolved = resolveNode(state.value.hives, parsed.hive, parsed.segments, { followLinks: true, boundedTo: parsed.hive });
    const targetHive = resolved ? resolved.hive : parsed.hive;
    if (targetHive !== parsed.hive) {
      throw regError('LINK_CROSS_HIVE', `${verb} through a cross-hive link is not supported; write to the target path instead`);
    }
  }

  function countNodes(node) {
    let count = Object.keys(node.values).length;
    for (const child of Object.values(node.keys)) count += 1 + countNodes(child);
    return count;
  }


  function remove(path, options = {}) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    if (parsed.segments.length === 0) throw regError('INVALID_ARGS', 'cannot delete a hive root');
    // The PARENT chain must stay in-hive (deletes resolve through links);
    // the final segment deliberately does not follow links, so removing a
    // link path removes the link itself — even when its target is another
    // hive.
    assertSameHiveTarget({ ...parsed, segments: parsed.segments.slice(0, -1) }, 'deletes');
    const before = ((typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit).stat(parsed.path); // os.registry-values owns stat (kit call-time)
    const committed = commitMutation(parsed.hive, (root) => {
      // Parent chain follows links; the FINAL segment resolves without
      // following, so removing a link path removes the link, not the target.
      const parentSegments = parsed.segments.slice(0, -1);
      const name = parsed.segments[parsed.segments.length - 1];
      // resolveNode returns null for a missing parent key — treat that like
      // any other absent target (NOT_FOUND) instead of dereferencing null.
      const resolvedParent = parentSegments.length
        ? resolveNode({ [parsed.hive]: root }, parsed.hive, parentSegments, { followLinks: true })
        : { node: root };
      const parent = resolvedParent ? resolvedParent.node : null;
      if (!parent) throw regError('NOT_FOUND', `no such key: ${parsed.path}`);
      if (Object.prototype.hasOwnProperty.call(parent.values, name)) {
        delete parent.values[name];
        return { removed: 'value' };
      }
      // SECURITY (2026-12-21 audit, finding M5): a segment named toString/
      // valueOf hits inherited builtins under a plain truthiness probe —
      // dereferencing Object.prototype.toString threw or mis-reported.
      // Probe own properties only.
      if (Object.prototype.hasOwnProperty.call(parent.keys, name)) {
        const child = parent.keys[name];
        const hasContent = Object.keys(child.values).length > 0 || Object.keys(child.keys).length > 0;
        if (hasContent && options.recursive !== true) {
          throw regError('SUBTREE_NOT_EMPTY', 'key has content; pass recursive: true to delete it');
        }
        delete parent.keys[name];
        return { removed: child.link ? 'link' : 'key' };
      }
      throw regError('NOT_FOUND', `no such value or key: ${parsed.path}`);
    });
    auditAppend(options, 'remove', parsed.path, before ? before.data : null, null);
    emitChanged(parsed.hive, parsed.path, { type: null, value: null, appId: options.appId, source: options.source });
    return { path: parsed.path, ...committed };
  }

  // Renames a VALUE or KEY within its parent, in one atomic commit. A value
  // renamed to '(default)' becomes the key's default value.
  function rename(path, newName, options = {}) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    if (parsed.segments.length === 0) throw regError('INVALID_ARGS', 'cannot rename a hive root');
    if (typeof newName !== 'string' || !newName.trim()) throw regError('INVALID_ARGS', 'newName is required');
    const name = newName.trim();
    if (name === '.' || name === '..' || /[\\/]/.test(name) || name.length > LIMITS.MAX_SEG_LENGTH) {
      throw regError('INVALID_ARGS', `invalid new name '${newName}'`);
    }
    // Parent chain stays in-hive; the final segment may be the link itself
    // (renaming a link renames the link, never the target).
    assertSameHiveTarget({ ...parsed, segments: parsed.segments.slice(0, -1) }, 'renames');
    const before = ((typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit).stat(parsed.path); // os.registry-values owns stat (kit call-time)
    const newPath = parsed.hive + '/' + parsed.segments.slice(0, -1).concat(name).join('/');
    let renamed = null;
    commitMutation(parsed.hive, (root) => {
      const parentSegments = parsed.segments.slice(0, -1);
      const oldName = parsed.segments[parsed.segments.length - 1];
      // Same null-guard as remove(): a missing parent is NOT_FOUND.
      const resolvedParent = parentSegments.length
        ? resolveNode({ [parsed.hive]: root }, parsed.hive, parentSegments, { followLinks: true })
        : { node: root };
      const parent = resolvedParent ? resolvedParent.node : null;
      if (!parent) throw regError('NOT_FOUND', `no such key: ${parsed.path}`);
      if (Object.prototype.hasOwnProperty.call(parent.values, oldName)) {
        if (parent.values[name] || parent.keys[name]) throw regError('NAME_CONFLICT', `'${name}' already exists under this key`);
        parent.values[name] = parent.values[oldName];
        delete parent.values[oldName];
        renamed = 'value';
        return;
      }
      // SECURITY (2026-12-21 audit, finding M5): own-property probe — see
      // remove() above.
      if (Object.prototype.hasOwnProperty.call(parent.keys, oldName)) {
        if (name === DEFAULT_VALUE_NAME) throw regError('INVALID_ARGS', `'${DEFAULT_VALUE_NAME}' is reserved for a key's default value`);
        if (parent.keys[name] || parent.values[name]) throw regError('NAME_CONFLICT', `'${name}' already exists under this key`);
        parent.keys[name] = parent.keys[oldName];
        delete parent.keys[oldName];
        renamed = 'key';
        return;
      }
      throw regError('NOT_FOUND', `no such value or key: ${parsed.path}`);
    });
    auditAppend(options, 'rename', `${parsed.path} → ${newPath}`, before ? before.data : null, null);
    emitChanged(parsed.hive, newPath, { type: null, value: null, appId: options.appId, source: options.source || 'rename' });
    return { path: newPath, renamed, from: parsed.path };
  }

  // Creates or replaces a symbolic-link KEY. The link node must be empty;
  // the target must be a valid registry path that is not the link itself or
  // inside it.
  function setLink(linkPath, targetPath, options = {}) {
    ensureReady();
    const parsed = parsePath(linkPath);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    if (parsed.segments.length === 0) throw regError('INVALID_ARGS', 'cannot link a hive root');
    const target = parsePath(targetPath);
    if (target.error) throw regError('INVALID_ARGS', target.message);
    if (target.hive === parsed.hive && (target.path === parsed.path || target.path.startsWith(parsed.path + '/'))) {
      throw regError('INVALID_LINK', 'a link may not point at itself or into its own subtree');
    }
    // The link NODE is written at the parent (same-hive only); the target
    // may absolutely live in another hive — cross-hive links are readable,
    // only write-through is refused.
    assertSameHiveTarget({ ...parsed, segments: parsed.segments.slice(0, -1) }, 'link writes');
    commitMutation(parsed.hive, (root) => {
      const parentSegments = parsed.segments.slice(0, -1);
      const name = parsed.segments[parsed.segments.length - 1];
      const parent = parentSegments.length
        ? resolveNode({ [parsed.hive]: root }, parsed.hive, parentSegments, { followLinks: true, create: true }).node
        : root;
      const existing = parent.keys[name];
      if (existing && (Object.keys(existing.keys).length > 0 || Object.keys(existing.values).length > 0)) {
        throw regError('SUBTREE_NOT_EMPTY', 'refusing to replace a non-empty key with a link');
      }
      parent.keys[name] = { keys: {}, values: {}, link: target.path };
    });
    auditAppend(options, 'link', parsed.path, null, target.path);
    emitChanged(parsed.hive, parsed.path, { type: 'REG_LINK', value: target.path, appId: options.appId, source: options.source || 'link' });
    return { path: parsed.path, link: target.path };
  }

  // Lists a KEY path (zero segments lists the hive root). Returns sorted key
  // names and a shallow copy of the values map. Link keys are followed: the
  // listing shows the target's content plus a `link` field naming it.
  // get/set/stat also address the VALUE named by a path's last segment, so
  // listing such a path must succeed too: it comes back as a leaf listing
  // (no child keys, a values map holding just that entry) — the `reg query
  // <path> /v <name>` behavior — instead of a spurious "no such key".
  // Value wins when a key and a value share the last segment, matching
  // resolveValueTarget so list() mirrors what get() on the path returns.
  function list(path) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    const name = parsed.segments[parsed.segments.length - 1];
    const parent = parsed.segments.length >= 1
      ? resolveNode(state.value.hives, parsed.hive, parsed.segments.slice(0, -1), { followLinks: true })
      : null;
    if (parent && parent.node.values[name] !== undefined) {
      const out = {
        path: parsed.path,
        keys: [],
        values: JSON.parse(JSON.stringify({ [name]: parent.node.values[name] })),
      };
      if (parent.link) out.link = parent.link;
      return out;
    }
    const resolved = resolveNode(state.value.hives, parsed.hive, parsed.segments, { followLinks: true });
    if (!resolved) return null;
    const out = {
      path: parsed.path,
      keys: Object.keys(resolved.node.keys).sort(),
      values: JSON.parse(JSON.stringify(resolved.node.values)),
    };
    if (resolved.link) out.link = resolved.link;
    return out;
  }


  // Validates an import/export subtree node (used by importTree).
  function validateSubtreeNode(node, depth) {
    if (depth > LIMITS.MAX_DEPTH) throw regError('INVALID_VALUE', 'subtree is too deep');
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      throw regError('INVALID_VALUE', 'subtree nodes must be objects');
    }
    if (node.link !== undefined) {
      if (typeof node.link !== 'string' || parsePath(node.link).error) {
        throw regError('INVALID_VALUE', `invalid link target: ${JSON.stringify(node.link)}`);
      }
      if ((node.keys && Object.keys(node.keys).length) || (node.values && Object.keys(node.values).length)) {
        throw regError('INVALID_VALUE', 'a link node must be empty');
      }
    }
    // SECURITY (2026-11-15 audit, finding M2): names arriving from imported
    // JSON are own-property keys (JSON.parse uses CreateDataProperty, so an
    // own '__proto__' survives) — applying them through plain assignment
    // invokes the __proto__ setter and swaps the target node's prototype,
    // with the entry then silently dropped on persist. Reject the dangerous
    // names for both values and child keys.
    const UNSAFE_NAMES = new Set(['__proto__', 'constructor', 'prototype']);
    const values = node.values && typeof node.values === 'object' ? node.values : {};
    const keys = node.keys && typeof node.keys === 'object' ? node.keys : {};
    for (const name of Object.keys(values)) {
      if (UNSAFE_NAMES.has(name)) throw regError('INVALID_VALUE', `value name '${name}' is reserved`);
      const entry = values[name];
      if (name.length > LIMITS.MAX_NAME_LENGTH) throw regError('INVALID_VALUE', `value name too long: ${name}`);
      if (!entry || typeof entry !== 'object') throw regError('INVALID_VALUE', `value '${name}' is malformed`);
      const type = entry.type && TYPE_SET.has(entry.type) ? entry.type : ((typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit).detectType(entry.data);
      ((typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit).coerceValue(type, entry.data);
    }
    for (const name of Object.keys(keys)) {
      if (UNSAFE_NAMES.has(name)) throw regError('INVALID_VALUE', `key name '${name}' is reserved`);
    }
    for (const child of Object.values(keys)) validateSubtreeNode(child, depth + 1);
  }

  // Deep-clones the subtree under a KEY path (zero segments = whole hive).
  function exportTree(path) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    const resolved = resolveNode(state.value.hives, parsed.hive, parsed.segments, { followLinks: true });
    if (!resolved) throw regError('NOT_FOUND', `no such key: ${parsed.path}`);
    return JSON.parse(JSON.stringify({ keys: resolved.node.keys, values: resolved.node.values }));
  }

  // Merges an exportTree-shaped subtree under a KEY path, creating keys as
  // needed. Existing values keep their data unless the imported subtree has
  // a value of the same name (imported wins). Link nodes are recreated as
  // links (their target is validated, content is rejected). Returns the
  // merged value count.
  function importTree(path, data, options = {}) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw regError('INVALID_ARGS', 'import data must be an object ({ keys, values })');
    }
    let merged = 0;
    const validateNode = (node, depth) => {
      validateSubtreeNode(node, depth);
      const values = node.values && typeof node.values === 'object' ? node.values : {};
      const keys = node.keys && typeof node.keys === 'object' ? node.keys : {};
      for (const entry of Object.values(values)) {
        merged += 1;
        if (merged > LIMITS.MAX_IMPORT_VALUES) throw regError('QUOTA_EXCEEDED', 'imported subtree has too many values');
      }
      for (const child of Object.values(keys)) validateNode(child, depth + 1);
    };
    validateNode(data, parsed.segments.length);

    assertSameHiveTarget(parsed, 'imports');
    commitMutation(parsed.hive, (root) => {
      const node = resolveNode({ [parsed.hive]: root }, parsed.hive, parsed.segments, { followLinks: true, create: true }).node;
      const applyNode = (target, importNode) => {
        const values = importNode.values && typeof importNode.values === 'object' ? importNode.values : {};
        for (const [name, entry] of Object.entries(values)) {
          const type = entry.type && TYPE_SET.has(entry.type) ? entry.type : ((typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit).detectType(entry.data);
          const valueData = ((typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit).coerceValue(type, entry.data);
          if (((typeof window !== 'undefined' ? window : globalThis).RegistryValuesKit).byteLength(type, valueData) > LIMITS.MAX_VALUE_BYTES) {
            throw regError('QUOTA_EXCEEDED', `${DEFAULT_VALUE_NAME_QUOTA_NOTE}: ${name}`);
          }
          target.values[name] = { type, data: valueData, lastModified: Date.now() };
        }
        const keys = importNode.keys && typeof importNode.keys === 'object' ? importNode.keys : {};
        for (const [name, child] of Object.entries(keys)) {
          // SECURITY (2026-12-21 audit, finding M5): without the own-property
          // probe a subtree named toString attached onto the inherited
          // builtin and its values silently vanished on persist.
          if (!Object.prototype.hasOwnProperty.call(target.keys, name)) target.keys[name] = emptyNode();
          if (child && child.link !== undefined) {
            target.keys[name] = { keys: {}, values: {}, link: child.link };
            continue;
          }
          applyNode(target.keys[name], child || {});
        }
      };
      applyNode(node, data);
      return { merged };
    });
    auditAppend(options, 'import', parsed.path, null, `${merged} value(s)`);
    emitChanged(parsed.hive, parsed.path, { type: null, value: null, appId: options.appId, source: options.source });
    return { path: parsed.path, merged };
  }


const g = (typeof window !== 'undefined' ? window : globalThis);
g.RegistryTreeKit = { emptyNode, ensureHive, walk, resolveNode, assertSameHiveTarget, countNodes, remove, rename, setLink, list, exportTree, importTree };

export { emptyNode, ensureHive, walk, resolveNode, assertSameHiveTarget, countNodes, remove, rename, setLink, list, exportTree, importTree };
