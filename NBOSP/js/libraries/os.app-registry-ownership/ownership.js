'use strict';

// os.app-registry-ownership — app ownership bindings and owner lookup.
//
// Extracted verbatim from js/platform/core/app-registry.js (shared-
// JavaScript-to-NovaLib refactor, split map item 6, with the documented id
// correction from the split map: the registry's ownership BINDINGS live here
// as os.app-registry-ownership; js/platform/core/app-ownership.js — a
// different file — keeps the id os.app-ownership in the remaining-files
// phase). Owns the owner-binding store (nova_app_owner_bindings): the lazy
// AppOwnership resolution, ownerIdFor, the safe-name/owner-map normalizers,
// load/save/rememberOwnerBinding and the getOwnerBinding read accessor.
//
// The kit (window.AppRegistryOwnershipKit) exposes the shared Map and
// helpers so the state/registration/launch libraries const-bind them at
// their load time exactly like the flat IIFE's closure scope did.
// loadOwnerBindings() refills the Map in place (the flat file reassigned
// the closure `let`; in-place mutation is observably identical and keeps
// every const-bound consumer live).

  const OWNER_BINDINGS_KEY = 'nova_app_owner_bindings';

  let _ownership = null;
  function ownership() {
    if (_ownership) return _ownership;
    if (typeof AppOwnership !== 'undefined') return (_ownership = AppOwnership);
        const resolvedOwnership = _entryRequire('../../platform/core/app-ownership.js');
    _ownership = resolvedOwnership && resolvedOwnership.AppOwnership
      ? resolvedOwnership.AppOwnership : resolvedOwnership;
      if (!_ownership) return null;
    return _ownership;
  }

  function ownerIdFor(app) {
    return ownership()?.ownerIdForRecord(app) || 'unverified';
  }

  function isSafeStoredName(value) {
    return typeof value === 'string'
      && value.length <= 512
      && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)
      && value !== '.'
      && value !== '..';
  }

  function normalizeOwnerMap(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([ownerId, name]) =>
      typeof ownerId === 'string' && ownerId.length > 0 && ownerId.length <= 512
      && isSafeStoredName(name)
    ));
  }

  let ownerBindings = new Map();

  function loadOwnerBindings() {
    try {
      const raw = localStorage.getItem(OWNER_BINDINGS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Owner binding store must be an object');
      }
      const restored = new Map(Object.entries(parsed).filter(([, binding]) =>
        binding && typeof binding === 'object'
        && typeof binding.ownerId === 'string'
        && binding.ownerId.length <= 512
      ).map(([appId, binding]) => [appId, {
        ...binding,
        partitionId: isSafeStoredName(binding.partitionId) ? binding.partitionId : null,
        partitionByOwner: normalizeOwnerMap(binding.partitionByOwner),
        dataSegmentByOwner: normalizeOwnerMap(binding.dataSegmentByOwner),
      }]));
    } catch (error) {
      console.error('[AppRegistry] Owner binding load failed:', error);
      ownerBindings = new Map();
    }
  }

  function saveOwnerBindings() {
    try {
      localStorage.setItem(OWNER_BINDINGS_KEY, JSON.stringify(Object.fromEntries(ownerBindings)));
    } catch (error) {
      console.error('[AppRegistry] Owner binding save failed:', error);
    }
  }

  function rememberOwnerBinding(app) {
    if (!app?.id || !app.ownerId) return;
    ownerBindings.set(app.id, {
      ownerBinding: true,
      ownerId: app.ownerId,
      legacyDataOwnerId: Object.prototype.hasOwnProperty.call(app, 'legacyDataOwnerId')
        ? app.legacyDataOwnerId
        : app.ownerId,
      legacyPartitionOwnerId: app.legacyPartitionOwnerId || app.ownerId,
      partitionId: app.partitionId || `app_${app.id}`,
      partitionByOwner: { ...(app.partitionByOwner || {}) },
      dataSegmentByOwner: { ...(app.dataSegmentByOwner || {}) },
    });
  }

function getOwnerBinding(appId)     {
  const binding = ownerBindings.get(appId);
  return binding ? { ...binding, ownerBinding: true } : null;
}


// Sync module resolution across load realms (vite pipeline `require`,
// NW.js window.require, Node-native process.getBuiltinModule
// ('module').createRequire(import.meta.url)); a plain browser realm keeps
// the documented null fallback exactly like the flat file's failed require.
function _entryRequire(id) {
  if (typeof require === 'function') {
    try { return require(id); } catch (_) { return null; }
  }
  if (typeof globalThis.require === 'function') {
    try { return globalThis.require(id); } catch (_) { return null; }
  }
  const nodeModule = globalThis.process?.getBuiltinModule?.('module');
  if (nodeModule) {
    try { return nodeModule.createRequire(import.meta.url)(id); } catch (_) { return null; }
  }
  return null;
}

const g = (typeof window !== 'undefined' ? window : globalThis);
g.AppRegistryOwnershipKit = {
  OWNER_BINDINGS_KEY, ownerBindings, ownership, ownerIdFor,
  isSafeStoredName, normalizeOwnerMap,
  loadOwnerBindings, saveOwnerBindings, rememberOwnerBinding, getOwnerBinding,
};

export { OWNER_BINDINGS_KEY, ownership, ownerIdFor, isSafeStoredName, normalizeOwnerMap, loadOwnerBindings, saveOwnerBindings, rememberOwnerBinding, getOwnerBinding };
