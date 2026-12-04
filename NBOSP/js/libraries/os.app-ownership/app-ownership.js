'use strict';

const AppOwnership = (() => {
  const UNVERIFIED_OWNER = 'unverified';

  function ownerIdForRecord(app) {
    if (app?.ownerBinding === true && typeof app.ownerId === 'string') {
      return app.ownerId;
    }
    if (
      app?.verified === true
      && Object.prototype.hasOwnProperty.call(app, 'signerIdentity')
      && (
        app.revoked === true
        || app.tampered === true
        || app.signer === 'integrity-only'
        || app.signer === 'self-signed'
        || typeof app.signerIdentity !== 'string'
        || !/^sha256:[a-f0-9]{64}$/i.test(app.signerIdentity)
      )
    ) {
      return UNVERIFIED_OWNER;
    }
    if (
      app?.verified === true
      && app.revoked !== true
      && app.tampered !== true
      && app.signer !== 'integrity-only'
      && app.signer !== 'self-signed'
      && typeof app.signerIdentity === 'string'
      && /^sha256:[a-f0-9]{64}$/i.test(app.signerIdentity)
    ) {
      return `signer:${app.signerIdentity.toLowerCase()}`;
    }
    if (
      app?.verified === true
      && app.revoked !== true
      && app.tampered !== true
      && typeof app.signer === 'string'
      && app.signer.trim()
      && app.signer !== 'integrity-only'
      && app.signer !== 'self-signed'
    ) {
      return `signer:${app.signer.trim()}`;
    }
    if (app?.source === 'local') return 'builtin';
    return UNVERIFIED_OWNER;
  }

  function canonicalAppId(appId) {
    try {
      return window.NovaAppIdAliases?.canonicalize?.(appId) || appId;
    } catch {
      return appId;
    }
  }

  function appRecordForId(appId) {
    const canonical = canonicalAppId(appId);
    try {
      const registered = typeof AppRegistry !== 'undefined'
        ? AppRegistry.getApp?.(canonical)
        : null;
      if (registered) return registered;
      const binding = typeof AppRegistry !== 'undefined'
        ? AppRegistry.getOwnerBinding?.(canonical)
        : null;
      if (binding) return binding;
    } catch {
      // Check the OS registry below.
    }
    try {
      return typeof OS !== 'undefined' ? OS.apps?.[canonical] || null : null;
    } catch {
      return null;
    }
  }

  function ownerIdForAppId(appId) {
    const record = appRecordForId(appId);
    return ownerIdForRecord(record);
  }

  function legacyOwnerIdForAppId(appId) {
    const record = appRecordForId(appId);
    if (record && Object.prototype.hasOwnProperty.call(record, 'legacyDataOwnerId')) {
      return record.legacyDataOwnerId;
    }
    return record?.ownerId || ownerIdForRecord(record);
  }

  function ownerToken(ownerId) {
    const bytes = new TextEncoder().encode(String(ownerId || UNVERIFIED_OWNER));
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const encoded = typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
    return encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function safeAppId(appId) {
    let segment = String(canonicalAppId(appId) || 'default').replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(segment)) {
      segment = segment.replace(/^[._-]+/, '');
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(segment)) segment = 'default';
    }
    return segment;
  }

  function dataSegment(appId, ownerId = ownerIdForAppId(appId)) {
    return `${safeAppId(appId)}--${ownerToken(ownerId)}`;
  }

  function legacyDataSegment(appId) {
    return safeAppId(appId);
  }

  function dataSegmentForAppId(appId) {
    const record = appRecordForId(appId);
    const ownerId = ownerIdForRecord(record);
    const mappedSegment = record?.dataSegmentByOwner?.[ownerId];
    if (typeof mappedSegment === 'string' && mappedSegment) return mappedSegment;
    const legacyOwnerId = record && Object.prototype.hasOwnProperty.call(record, 'legacyDataOwnerId')
      ? record.legacyDataOwnerId
      : record?.ownerId || ownerId;
    return ownerId === legacyOwnerId
      ? safeAppId(appId)
      : dataSegment(appId, ownerId);
  }

  function partitionId(appId, ownerId = ownerIdForAppId(appId)) {
    return `app_${safeAppId(appId)}_${ownerToken(ownerId)}`;
  }

  return Object.freeze({
    UNVERIFIED_OWNER,
    ownerIdForRecord,
    ownerIdForAppId,
    legacyOwnerIdForAppId,
    ownerToken,
    dataSegment,
    legacyDataSegment,
    dataSegmentForAppId,
    partitionId,
  });
})();

if (typeof window !== 'undefined') window.AppOwnership = AppOwnership;
if (typeof module !== 'undefined' && module.exports) module.exports = AppOwnership;

// above is unchanged; the export below re-exposes the top-level
// bindings so the entry serves module importers and the classic
// page identically (evalEntries strips exactly the export statement).

export { AppOwnership };
