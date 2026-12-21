'use strict';

// os.registry-acl — per-key access control.
//
// Extracted verbatim from js/platform/core/nova-registry.js.
// ACL_RIGHTS,
// validateAcl, aclNode, setAcl, getAcl, effectiveAcl (the inherited
// effective-rights walk) and checkAccess.

  const ACL_RIGHTS = Object.freeze(['read', 'write']);

const { state, ensureReady } = (typeof window !== 'undefined' ? window : globalThis).RegistryEngineKit;
const { DEFAULT_VALUE_NAME, LIMITS, regError, parsePath } = (typeof window !== 'undefined' ? window : globalThis).RegistryPathsKit;
const { emitChanged, auditAppend } = (typeof window !== 'undefined' ? window : globalThis).RegistryEventsKit;
const { commitMutation } = (typeof window !== 'undefined' ? window : globalThis).RegistryOpsKit;
const { ensureHive, walk, resolveNode, assertSameHiveTarget, emptyNode } = (typeof window !== 'undefined' ? window : globalThis).RegistryTreeKit;

  // ── ACLs ───────────────────────────────────────────────────────────────
  // A key may carry acl: { owner: string|null, entries: [{ id, rights:
  // ['read','write'], inherit }] }. Entries with inherit !== false flow down
  // to descendants; the key's own entries always apply. No ACL anywhere →
  // no engine-level restriction (per-hive policy stays the sandbox's job).
  // The engine only EVALUATES ACLs (checkAccess); enforcement still lives
  // in the sandbox handlers, which pass the calling appId as the actor.

  function validateAcl(acl) {
    if (acl === null || acl === undefined) return null;
    if (!acl || typeof acl !== 'object' || Array.isArray(acl)) {
      throw regError('INVALID_VALUE', 'acl must be an object or null');
    }
    if (acl.owner !== undefined && acl.owner !== null &&
        (typeof acl.owner !== 'string' || !acl.owner.trim() || acl.owner.length > 128)) {
      throw regError('INVALID_VALUE', 'acl.owner must be a short string or null');
    }
    const entries = acl.entries === undefined ? [] : acl.entries;
    if (!Array.isArray(entries) || entries.length > LIMITS.MAX_ACL_ENTRIES) {
      throw regError('INVALID_VALUE', `acl.entries must be an array of at most ${LIMITS.MAX_ACL_ENTRIES} entries`);
    }
    const normalized = entries.map((entry) => {
      if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id.trim() || entry.id.length > 128) {
        throw regError('INVALID_VALUE', 'each acl entry needs an id string (an app id, or * for everyone)');
      }
      const rights = Array.isArray(entry.rights) ? [...new Set(entry.rights)] : [];
      for (const right of rights) {
        if (!ACL_RIGHTS.includes(right)) throw regError('INVALID_VALUE', `unknown ACL right '${right}' (expected ${ACL_RIGHTS.join(', ')})`);
      }
      return { id: entry.id.trim(), rights, inherit: entry.inherit !== false };
    });
    return { owner: acl.owner != null ? acl.owner.trim() : null, entries: normalized };
  }

  // Resolves the key node for ACL work: parents through links, the final
  // segment as a KEY (ACLs live on keys, never on values).
  function aclNode(parsed, create) {
    assertSameHiveTarget(parsed, 'ACL operations');
    return resolveNode(state.value.hives, parsed.hive, parsed.segments, { followLinks: true, create });
  }

  function setAcl(path, acl, options = {}) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    if (parsed.segments.length === 0) throw regError('INVALID_ARGS', 'ACLs apply to keys; give a key path');
    const clean = validateAcl(acl);
    commitMutation(parsed.hive, (root) => {
      const parentSegments = parsed.segments.slice(0, -1);
      const name = parsed.segments[parsed.segments.length - 1];
      const parent = parentSegments.length
        ? resolveNode({ [parsed.hive]: root }, parsed.hive, parentSegments, { followLinks: true, create: true }).node
        : root;
      // SECURITY (2026-12-21 audit, finding M5): own-property probes — a
      // segment named toString/valueOf must not hit inherited builtins.
      if (Object.prototype.hasOwnProperty.call(parent.values, name) && !Object.prototype.hasOwnProperty.call(parent.keys, name)) {
        throw regError('INVALID_ARGS', 'ACLs apply to keys; that path names a value');
      }
      if (!parent.keys[name]) parent.keys[name] = emptyNode();
      if (clean === null) delete parent.keys[name].acl;
      else parent.keys[name].acl = JSON.parse(JSON.stringify(clean));
    });
    const applied = getAcl(parsed.path);
    auditAppend(options, 'acl', parsed.path, null, applied);
    emitChanged(parsed.hive, parsed.path, { type: 'ACL', value: applied, appId: options.appId, source: options.source || 'acl' });
    return { path: parsed.path, acl: applied };
  }

  function getAcl(path) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    if (parsed.segments.length === 0) throw regError('INVALID_ARGS', 'ACLs apply to keys; give a key path');
    const resolved = aclNode(parsed, false);
    const node = resolved && resolved.node;
    if (!node || !node.acl) return null;
    return JSON.parse(JSON.stringify(node.acl));
  }

  // Walks root → key collecting the effective entries: inherited entries
  // (inherit !== false) from every ancestor plus all entries of the key
  // itself. A deeper entry for the same id replaces a shallower one
  // (deepest definition wins — predictable and easy to explain in the UI).
  // Link nodes are followed; the chain continues inside the link target.
  function effectiveAcl(path) {
    ensureReady();
    const parsed = parsePath(path);
    if (parsed.error) throw regError(parsed.error, parsed.message);
    // Step 1: record the physical node chain (hive root → resolved key),
    // following links with the same hop discipline as resolveNode().
    const chain = [];
    let node = ensureHive(state.value.hives, parsed.hive);
    chain.push(node);
    let segs = parsed.segments.slice();
    let hops = 0;
    const visited = new Set([parsed.hive]);
    for (let i = 0; i < segs.length; i++) {
      if (!node.keys[segs[i]]) break;
      node = node.keys[segs[i]];
      chain.push(node);
      if (node.link) {
        const target = parsePath(node.link);
        const canonical = target.error ? null : target.hive + '/' + target.segments.join('/');
        if (target.error || !canonical || visited.has(canonical) || ++hops > LIMITS.MAX_LINK_HOPS) break;
        visited.add(canonical);
        segs = target.segments.concat(segs.slice(i + 1));
        node = ensureHive(state.value.hives, target.hive);
        chain.push(node);
        i = -1;
      }
    }
    // Step 2: shallow → deep merge. Entries on the final node always apply;
    // shallower nodes only contribute inherit !== false entries.
    const targetNode = chain[chain.length - 1];
    const entriesById = new Map();
    let owner = null;
    for (const chainNode of chain) {
      if (!chainNode || !chainNode.acl) continue;
      if (chainNode.acl.owner) owner = chainNode.acl.owner;
      const isTarget = chainNode === targetNode;
      for (const entry of chainNode.acl.entries || []) {
        if (!isTarget && entry.inherit === false) continue;
        entriesById.set(entry.id, entry);
      }
    }
    return { owner, entries: [...entriesById.values()].map((e) => ({ id: e.id, rights: [...e.rights], inherit: e.inherit !== false })) };
  }

  // The engine-side ACL evaluator. No entries at all → granted (engine is
  // policy-neutral; per-hive rules stay in the sandbox). Any entries → the
  // actor (or the '*' wildcard, or the literal 'system') must hold the
  // requested right.
  function checkAccess(path, actor, need) {
    ensureReady();
    if (!ACL_RIGHTS.includes(need)) throw regError('INVALID_ARGS', `need must be one of ${ACL_RIGHTS.join(', ')}`);
    const effective = effectiveAcl(path);
    if (actor === 'system' || effective.entries.length === 0) return { granted: true, reason: effective.entries.length ? 'system-actor' : 'no-acl' };
    // Grants are additive, Windows-style: the actor's own entry (deepest
    // definition wins per id) and the '*' wildcard BOTH contribute rights.
    const hasRight = (entry) => !!entry && entry.rights.includes(need);
    if (hasRight(effective.entries.find((e) => e.id === actor)) || hasRight(effective.entries.find((e) => e.id === '*'))) {
      return { granted: true, reason: 'acl-grant' };
    }
    return { granted: false, reason: `no ACL entry grants '${need}' to '${actor}'` };
  }


export { validateAcl, setAcl, getAcl, effectiveAcl, checkAccess };


const g = (typeof window !== 'undefined' ? window : globalThis);
g.RegistryAclKit = { validateAcl, setAcl, getAcl, effectiveAcl, checkAccess, ACL_RIGHTS };
