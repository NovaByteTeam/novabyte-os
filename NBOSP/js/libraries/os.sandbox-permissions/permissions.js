'use strict';

// os.sandbox-permissions — manifest/permission helpers + MAC policy.
//
// Extracted verbatim from js/platform/security/app-sandbox.js.
// t (i18n helper),
// manifestForApp/hasNxfDeclaration, the grantedFor family (grantedFor,
// grantedForSandbox, executionAppForUnit, grantedForRun), the permission
// gates (isFullyUnrestricted, secretsPermitted, clipboard read/write,
// pushPermissionGranted, hasRootExecutionGrant) and the MacPolicy engine
// with macPolicySnapshot. This entry also creates SandboxStateKit — the
// shared sandbox state holder (activeSandboxes) that every other sandbox
// library const-binds at load.

const g = (typeof window !== 'undefined' ? window : globalThis);
g.SandboxStateKit = { activeSandboxes: new Map() };
const { activeSandboxes } = g.SandboxStateKit;

  // Shell i18n with English fallback — host-rendered dialogs (file picker,
  // developer-mode confirmation, default-app chooser, alarm editor) localise
  // through this. The engine loads after this module but dialogs render at
  // runtime, and tests run without it, so every call keeps an English value.
  function t(key, vars) {
    if (typeof window === 'undefined' || typeof window._t !== 'function') return undefined;
    try { return window._t(key, vars); } catch { return undefined; }
  }

  function manifestForApp(app) {
    return app?.manifest && typeof app.manifest === 'object' ? app.manifest : app;
  }

  function hasNxfDeclaration(app) {
    const manifest = manifestForApp(app);
    return !!manifest && Object.prototype.hasOwnProperty.call(manifest, 'nxf');
  }

  function grantedFor(app, permission) {
    if (!app?.id || typeof AppPermissionManager === 'undefined') return false;
    if (!hasNxfDeclaration(app)) {
      return AppPermissionManager.isGranted(permission, app.id) === true;
    }
    return typeof app.unit === 'string'
      && typeof AppPermissionManager.isGrantedForUnit === 'function'
      && AppPermissionManager.isGrantedForUnit(permission, app.id, app.unit) === true;
  }

  function grantedForSandbox(appId, unit, permission) {
    const app = (typeof AppRegistry !== 'undefined' && AppRegistry.getApp?.(appId))
      || (typeof OS !== 'undefined' && OS.apps?.[appId])
      || [...activeSandboxes.values()]
        .find(sandbox => sandbox.appId === appId && sandbox.unit === unit)?.manifest;
    if (!app) {
      if (unit) return false;
      return typeof AppPermissionManager !== 'undefined'
        && AppPermissionManager.isGranted(permission, appId) === true;
    }
    const appRecord = app.id ? app : { ...app, id: appId };
    return grantedFor({ ...appRecord, unit }, permission);
  }

  function executionAppForUnit(app, unitName) {
    const manifest = manifestForApp(app);
    if (!manifest || !Object.prototype.hasOwnProperty.call(manifest, 'nxf')) {
      return { app: { ...app, unit: unitName || 'main' }, isolated: false };
    }
    if (manifest.nxf !== 1 || !Array.isArray(manifest.units)) {
      throw new Error(`Unsupported or invalid NXF manifest for ${app.id}`);
    }
    if (typeof NXF === 'undefined' || typeof NXF.unitsOf !== 'function') {
      throw new Error(`NXF unit runtime is unavailable for ${app.id}`);
    }
    const units = NXF.unitsOf(manifest);
    const unit = unitName
      ? units.find(candidate => candidate.name === unitName)
      : units.find(candidate => candidate.run === 'window');
    if (!unit) throw new Error(`NXF unit "${unitName || 'window'}" is not declared for ${app.id}`);
    let executionApp = { ...app, unit: unit.name };
    if (unit.run !== 'window') {
      if (typeof unit.file !== 'string' || !NXF.isSafePath?.(unit.file) || typeof app.files?.[unit.file] !== 'string') {
        throw new Error(`NXF unit "${unit.name}" is missing its packaged file`);
      }
      let entry = `__nxf_runtime_${unit.name}.html`;
      while (Object.prototype.hasOwnProperty.call(app.files, entry)) entry = `_${entry}`;
      const sourcePath = JSON.stringify(unit.file).slice(1, -1);
      const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><script src="${sourcePath}"></script></body></html>`;
      executionApp = {
        ...executionApp,
        entry,
        files: { ...app.files, [entry]: g.SandboxIpcKit.encodeBase64Utf8(html) },
      };
    }
    return { app: executionApp, isolated: true, unit };
  }

  // ── MAC policy engine ("NB-MAC": the JS-side SELinux analog) ─────────────
  // The kernel route for per-app mandatory access control is a dead end in
  // this architecture (single browser process, single-user OS — see the
  // StorageLedger preamble and NOVAAPP.md "Linux per-app process mode"), so
  // the SELinux model is reimplemented in JS at the same chokepoint every
  // app call already funnels through: this bridge.
  //
  //   SELinux concept          NB-MAC equivalent
  //   ─────────────────────    ──────────────────────────────────────────
  //   domain (process type)    app → domain via `subjects` pinning, else
  //                            `untrusted_app` (default-deny posture)
  //   type (object class)      IPC endpoint family (nova:fs, nova:admin, …)
  //   allow src tgt:class perm `endpointGrants` rows: endpoint → ANY-of
  //                            permission list, or null (advisory)
  //   neverallow               verifyPolicy() rejects weakening rules
  //   avc audit log            rate-limited denial ring, debounced persist
  //   permissive mode          per-domain: log would-be denials, allow
  //
  // Enforcement contract (the part that makes rollout safe): a grant row is
  // ONLY seeded for endpoints whose handler permission check is
  // unconditional and context-free (verified against test_ipc_matrix.js's
  // MATRIX table — the granted/denied cases there assert the exact same
  // observable behavior with and without this layer). Path-dependent rules
  // (the fs family: app-owned paths need no grant, shared paths do) and
  // handler-internal checks stay handler-level — MAC passes those through
  // as `advisory` and the existing checks remain the boundary. The handler
  // checks are NOT removed anywhere: MAC is the uniform front door, the
  // handlers are defense in depth.
  //
  // What MAC adds over the scattered handler checks:
  //   1. default-deny posture — an endpoint with no policy row is refused
  //      for enforcing domains before it can reach any handler code;
  //   2. a single audit trail of every policy denial (avc-style);
  //   3. permissive mode per domain — new/unknown behavior can be rolled
  //      out log-first, exactly like real SELinux deployments;
  //   4. policy linting (verifyPolicy/verifyCoverage) so a policy that
  //      fails to cover every handler, or weakens a neverallow target,
  //      cannot ship.
  // Accounting is best-effort telemetry; every real boundary is still
  // enforced at the call site even if this module were deleted.
  const MacPolicy = (() => {
    'use strict';

    const MAC_AUDIT_STORAGE_KEY = 'novaOS_mac_audit';
    const MAC_AUDIT_LOG_MAX = 300;
    const MAC_SAVE_DEBOUNCE_MS = 400;
    // Rate limit for AUDIT WRITES only (a flood of denials must not turn
    // into a flood of localStorage churn). Denial decisions themselves are
    // never rate-limited — a denied call is always denied.
    const MAC_AUDIT_RATE_MAX = 60;
    const MAC_AUDIT_RATE_WINDOW_MS = 60 * 1000;

    const MAC_MODES = new Set(['enforcing', 'permissive']);
    const DOMAIN_UNTRUSTED = 'untrusted_app';
    const DOMAIN_PLATFORM = 'platform_module';

    // Family = first two segments of the endpoint type ("nova:fs" from
    // "nova:fs:read"). Documented in NOVAAPP.md; keep familyOf and the seed
    // data below in sync with API_HANDLERS (verifyCoverage enforces it).
    function familyOf(endpointType) {
      const parts = String(endpointType || '').split(':');
      return parts.length >= 2 ? `${parts[0]}:${parts[1]}` : String(endpointType || '');
    }

    // Seed grant table — mirrors the MATRIX table in tests/integration/ipc-matrix.suite.js
    // row for row (ANY-of semantics, same perms). Values:
    //   ['perm:a', 'perm:b'] — enforced here: requires ANY-of the grants
    //   null                 — advisory: handler-level checks are the boundary
    // Grant-coupled rows are exactly the context-free permission gates.
    const SEED_ENDPOINT_GRANTS = Object.freeze({
      // Notifications — every handler checks device:notifications.
      'nova:notifications:show': ['device:notifications'],
      'nova:notifications:clear': ['device:notifications'],
      'nova:notifications:post': ['device:notifications'],
      'nova:notifications:createChannel': ['device:notifications'],
      'nova:notifications:cancel': ['device:notifications'],
      'nova:notifications:cancelAll': ['device:notifications'],
      'nova:notifications:consumeActions': ['device:notifications'],
      // Clipboard.
      'nova:clipboard:read': ['clipboard:read'],
      'nova:clipboard:write': ['clipboard:write'],
      // Data portability (own-namespace export/backup — see the handlers
      // for why restore/import are caller-pinned and checksummed).
      'nova:data:export': ['data:export'],
      'nova:data:import': ['data:export'],
      'nova:data:backup': ['data:backup'],
      'nova:data:restore': ['data:backup'],
      // System settings read/write. checkIpc removes this requirement for
      // the wallpaper keys because the handler has a narrower exemption.
      'nova:settings:get': ['system:info'],
      'nova:settings:set': ['system:settings'],
      // App management (launch is any-of launch|apps, as in the handler).
      'nova:app:launch': ['system:app-launch', 'system:apps'],
      'nova:app:list': ['system:apps'],
      'nova:app:install': ['system:apps'],
      'nova:app:uninstall': ['system:apps'],
      'nova:app:openDefaultAppsSettings': ['system:apps'],
      // nova:app:requestDefault is user-mediated and ungated by design
      // (documented: "OS confirmation (no permission)"): the handler only
      // ever proposes the calling app for a category it declares support
      // for, and the OS confirmation dialog is the boundary. Without a
      // row the MAC front door default-denied the channel for every
      // sandboxed app before the handler could run.
      'nova:app:requestDefault': null,
      // nova:home:apps:launch and nova:home:openDefaultAppsSettings are
      // context-dependent, NOT context-free permission gates: both are
      // restricted to the currently selected Home app (isActiveHomeCaller),
      // and Home may always launch Settings/App Manager with no grant at
      // all (documented — the whole point of the Home surface). Requiring
      // system:app-launch/system:apps here denied those documented
      // grant-free Home flows at the MAC front door before the handler's
      // own caller/target checks could run; the handler stays the boundary.
      'nova:home:apps:launch': null,
      'nova:home:openDefaultAppsSettings': null,
      // Admin — also a neverallow target: rows here must never be weakened.
      'nova:admin:audit': ['admin:audit'],
      'nova:admin:system': ['admin:system'],
      'nova:admin:users': ['admin:users'],
      'nova:admin:apps': ['admin:apps'],
      // Mail.
      'nova:mail:read': ['mail:read'],
      'nova:mail:write': ['mail:write'],
      'nova:mail:session': ['mail:write'],
      'nova:mail:send': ['mail:send'],
      'nova:mail:delete': ['mail:delete'],
      // Network. ANY-of: the handler classifies the destination — internal
      // hosts require net:internal, everything else net:external — so the
      // MAC front door must accept either grant and let the handler decide,
      // exactly like the path-dependent fs:* rows. Requiring net:external
      // alone (the old row) locked internal-only apps out of their own
      // internal hosts entirely: MAC denied the call before the handler's
      // correct per-destination check could run.
      'nova:net:fetch': ['net:internal', 'net:external'],
      'nova:net:websocket': ['net:websocket'],
      'nova:vpn:register': ['vpn:provider'],
      'nova:vpn:remove': ['vpn:provider'],
      'nova:vpn:status': ['vpn:provider'],
      // Devices.
      'nova:device:geolocation': ['device:geolocation'],
      'nova:device:camera': ['device:camera'],
      'nova:device:microphone': ['device:microphone'],
      'nova:speech:start': ['device:microphone'],
      // Calendar / contacts.
      'nova:calendar:read': ['calendar:read'],
      'nova:calendar:write': ['calendar:write'],
      'nova:calendar:delete': ['calendar:delete'],
      'nova:contacts:read': ['contacts:read'],
      'nova:contacts:write': ['contacts:write'],
      'nova:contacts:delete': ['contacts:delete'],
      // Misc.
      'nova:system:info': ['system:info'],
      // Locale — ungated on purpose (coarse formatting facts only; see the
      // handler comment). Still an explicit advisory row so policy coverage
      // is a statement, not an accident.
      'nova:locale:get': null,
      // Taskbar badge.
      'nova:badge:set': ['system:badge'],
      'nova:badge:clear': ['system:badge'],
      'nova:nested-webview': ['sandbox:nested-webview'],
      'nova:ipc:register': ['apps:communicate'],
      'nova:ipc:unregister': ['apps:communicate'],
      'nova:ipc:invoke': ['apps:communicate'],
      'nova:ipc:reply': ['apps:communicate'],
      'nova:ipc:broadcast:subscribe': ['apps:communicate'],
      'nova:ipc:broadcast': ['apps:communicate'],
      'nova:background:stay-alive': ['system:background:live'],
      // Advisory endpoints inside otherwise grant-coupled families
      // (cleanup/passive forms, matrix rows assert they are ungated).
      'nova:app:info': null,
      'nova:home:apps:list': null,
      'nova:net:ws:send': null,
      'nova:net:ws:close': null,
      'nova:speech:stop': null,
      // Speech synthesis — ungated on purpose: output-only (no capture, no
      // data leaves the device), bounded by text/queue/process limits.
      'nova:tts:voices': null,
      'nova:tts:speak': null,
      'nova:tts:cancel': null,
      'nova:tts:pause': null,
      'nova:ipc:broadcast:unsubscribe': null,
      'nova:events:subscribe': null,
      'nova:events:unsubscribe': null,
      'nova:background:wake-done': null,
      // Path-dependent gate — the handler decides per-path (app-owned paths
      // need no grant, shared-tree paths do). Cannot be expressed as a flat
      // grant without breaking app-owned access; see test_storage_ledger.js
      // S5 which writes /data/<app>/ paths with zero grants.
      'nova:fs:read': null,
      'nova:fs:write': null,
      'nova:fs:delete': null,
      'nova:fs:list': null,
      'nova:media:query': null,
      'nova:fs:mkdir': null,
      'nova:fs:stat': null,
      'nova:fs:rename': null,
      'nova:fs:move': null,
      // Watch — context-free fs:watch grant at the front door PLUS the
      // per-path nova:fs:read access rules in the handler (watching is
      // reading). The unwatch counterpart is advisory: dropping your own
      // poller leaks nothing.
      'nova:fs:watch': ['fs:watch'],
      'nova:fs:unwatch': null,
      // Named alarms.
      'nova:alarms:create': ['system:schedule'],
      'nova:alarms:clear': ['system:schedule'],
      'nova:alarms:getAll': ['system:schedule'],
      // Secrets — encrypted per-app credential store.
      'nova:secrets:set': ['secrets:store'],
      'nova:secrets:get': ['secrets:store'],
      'nova:secrets:delete': ['secrets:store'],
      'nova:secrets:keys': ['secrets:store'],
      // Push delivery — registration/unregistration of the app's publish
      // token. The inbound nova:push:message direction is a host→guest
      // push, not a guest request, so it has no row here; the delivery
      // ladder re-checks the grant on every message before the app ever
      // sees one.
      'nova:push:register': ['push:receive'],
      'nova:push:unregister': ['push:receive'],
      // NovaByte Registry — reads (get/list/export) are registry.read,
      // writes (set/delete/import) are registry.write. The handler adds the
      // per-hive rules the flat grant can't express: apps write only their
      // own HKNA/<appId>/ subtree, HKNS writes need a system app, HKNU needs
      // registry.system, HKND additionally needs Developer Mode, and the
      // HKNS/security needs registry.system on top of either grant, except
      // permission records and per-app security-policy paths, which stay blocked.
      'nova:reg:get': ['registry.read'],
      'nova:reg:list': ['registry.read'],
      'nova:reg:export': ['registry.read'],
      'nova:reg:set': ['registry.write'],
      'nova:reg:delete': ['registry.write'],
      'nova:reg:import': ['registry.write'],
      // ── NBOSP 3.1 host services (os.nova-host-services) ──────────────
      // Every one of these handlers checks its permission unconditionally at
      // the top (context-free), so each gets a grant-coupled row — mirroring
      // the MATRIX rows in tests/integration/ipc-matrix.suite.js. The
      // ungated surfaces (nova:window:*, nova:display:getAll, nova:auth:verify)
      // stay advisory: family nova:window is already advisory below, and the
      // other two get explicit advisory rows so policy coverage is a
      // statement, not an accident (same treatment as nova:locale:get).
      'nova:tray:create': ['system:tray'],
      'nova:tray:update': ['system:tray'],
      'nova:tray:remove': ['system:tray'],
      'nova:shortcuts:register': ['system:shortcuts:global'],
      'nova:shortcuts:unregister': ['system:shortcuts:global'],
      'nova:widgets:update': ['system:widgets'],
      'nova:widgets:remove': ['system:widgets'],
      'nova:media:getDisplayMedia': ['device:screen-capture'],
      'nova:media:getSystemAudio': ['device:audio-loopback'],
      'nova:fs:retainHandle': ['fs:persist-handles'],
      'nova:fs:listHandles': ['fs:persist-handles'],
      'nova:fs:releaseHandle': ['fs:persist-handles'],
      'nova:fs:trash:list': ['fs:trash'],
      'nova:fs:trash:restore': ['fs:trash'],
      'nova:fs:trash:empty': ['fs:trash'],
      'nova:device:geolocation:watch': ['device:geolocation:background'],
      'nova:device:geolocation:unwatch': ['device:geolocation:background'],
      'nova:device:geolocation:addGeofence': ['device:geolocation:background'],
      'nova:device:geolocation:removeGeofence': ['device:geolocation:background'],
      'nova:background:startTask': ['system:background:task'],
      'nova:background:stopTask': ['system:background:task'],
      'nova:autofill:registerProvider': ['system:autofill'],
      'nova:autofill:reply': ['system:autofill'],
      // Autofill, requesting side: an app reports which of ITS OWN fields has
      // focus and the OS answers with a popup it draws itself. The app never
      // receives suggestions — only the single value the user picks — so no
      // grant applies; the host rate-limits these and ignores stale ids.
      'nova:autofill:focus': null,
      'nova:autofill:blur': null,
      'nova:autofill:scroll': null,
      'nova:autofill:key': null,
      // Ungated NBOSP 3.1 surfaces (advisory rows, like nova:locale:get):
      // display geometry facts and the user-mediated auth dialog.
      'nova:display:getAll': null,
      'nova:auth:verify': null,
      // NBOSP 3.2: live own-permission state peek — never prompts, only ever
      // answers about the caller's own grants, so no permission needed.
      'nova:permissions:query': null,
    });

    // Families with NO grant-coupled endpoints: every endpoint in them is
    // ungated or gated by handler-internal context (picker flows, dialogs,
    // key-value storage ownership, root-execution checks…). NOTE: for
    // two-segment types (nova:ready, nova:open-url, nova:request-permission,
    // …) familyOf() returns the full type, so those keys are the types.
    const SEED_ADVISORY_FAMILIES = Object.freeze([
      'nova:fs', 'nova:storage', 'nova:window', 'nova:appearance',
      'nova:ready', 'nova:dialog', 'nova:sysdialog', 'nova:overlay',
      'nova:context-menu', 'nova:share', 'nova:files', 'nova:email',
      'nova:open-url', 'nova:open-with', 'nova:download',
      'nova:wallpaper', 'nova:request-permission',
      'nova:permission-rate-limited', 'nova:audit', 'nova:locale',
    ]);

    // neverallow v1: the admin family is the platform's privilege anchor —
    // a policy may not make its endpoints advisory (grant-less) or park the
    // family in advisoryFamilies. verifyPolicy() enforces this on every
    // applied policy. (A *dropped* row is not a neverallow violation — no
    // rule means deny, which is stricter — it is a coverage gap caught by
    // verifyCoverage() against the handler table, asserted in tests.)
    const SEED_NEVERALLOW = Object.freeze([
      Object.freeze({ target: 'nova:admin', requireGrant: true, reason: 'admin endpoints must stay grant-coupled' }),
    ]);

    const DEFAULT_POLICY = Object.freeze({
      policyVersion: 1,
      domains: Object.freeze({
        [DOMAIN_UNTRUSTED]: Object.freeze({ mode: 'enforcing' }),
        [DOMAIN_PLATFORM]: Object.freeze({ mode: 'permissive' }),
      }),
      // seapp_contexts analog: pin a specific appId to a domain. Empty by
      // default — every sandboxed app starts as untrusted_app.
      subjects: Object.freeze({}),
      endpointGrants: SEED_ENDPOINT_GRANTS,
      advisoryFamilies: SEED_ADVISORY_FAMILIES,
      neverallow: SEED_NEVERALLOW,
    });

    let active = null;          // live policy (deep copy of seed or applied)
    let domainModes = null;     // domain → mode, derived from active.domains
    let auditState = null;
    let auditPersistTimer = null;
    const auditRateLog = new Map(); // appId → [timestamps] (audit writes only)

    function freshPolicy() {
      return {
        policyVersion: DEFAULT_POLICY.policyVersion,
        domains: { untrusted_app: { mode: 'enforcing' }, platform_module: { mode: 'permissive' } },
        subjects: {},
        endpointGrants: { ...DEFAULT_POLICY.endpointGrants },
        advisoryFamilies: [...DEFAULT_POLICY.advisoryFamilies],
        neverallow: DEFAULT_POLICY.neverallow.map((r) => ({ ...r })),
      };
    }

    function load() {
      if (active) return active;
      active = freshPolicy();
      domainModes = new Map(Object.entries(active.domains).map(([d, v]) => [d, v.mode]));
      return active;
    }

    function defaultAuditState() {
      return { version: 1, entries: [], dropped: 0 };
    }

    function loadAudit() {
      if (auditState) return auditState;
      try {
        const raw = localStorage.getItem(MAC_AUDIT_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        auditState = parsed && typeof parsed === 'object' && Array.isArray(parsed.entries)
          ? { version: 1, entries: parsed.entries.filter((e) => e && typeof e === 'object' && typeof e.t === 'number'), dropped: Math.max(0, Math.floor(Number(parsed.dropped) || 0)) }
          : defaultAuditState();
      } catch (e) {
        console.error('[MacPolicy] Could not read the MAC audit log — starting empty:', e);
        auditState = defaultAuditState();
      }
      return auditState;
    }

    function persistAudit() {
      if (auditPersistTimer) return;
      auditPersistTimer = setTimeout(() => {
        auditPersistTimer = null;
        try {
          localStorage.setItem(MAC_AUDIT_STORAGE_KEY, JSON.stringify(loadAudit()));
        } catch (e) {
          console.error('[MacPolicy] Could not persist the MAC audit log:', e);
        }
      }, MAC_SAVE_DEBOUNCE_MS);
    }

    function rateLimitedFor(appId) {
      const key = String(appId || '');
      const now = Date.now();
      const log = auditRateLog.get(key) || [];
      const fresh = log.filter((t) => now - t < MAC_AUDIT_RATE_WINDOW_MS);
      if (fresh.length >= MAC_AUDIT_RATE_MAX) {
        auditRateLog.set(key, fresh);
        return true;
      }
      fresh.push(now);
      auditRateLog.set(key, fresh);
      return false;
    }

    function recordAudit(entry) {
      const s = loadAudit();
      if (rateLimitedFor(entry.appId)) {
        s.dropped += 1;
        persistAudit();
        return false;
      }
      s.entries.unshift({ ...entry, t: Date.now() });
      if (s.entries.length > MAC_AUDIT_LOG_MAX) s.entries.length = MAC_AUDIT_LOG_MAX;
      persistAudit();
      return true;
    }

    function domainFor(appId) {
      const policy = load();
      return policy.subjects[String(appId || '')] || DOMAIN_UNTRUSTED;
    }

    function modeFor(domain) {
      return domainModes.get(domain) || 'enforcing';
    }

    function safeIsGranted(perm, appOrId) {
      try {
        if (appOrId && typeof appOrId === 'object') return grantedFor(appOrId, perm);
        return typeof AppPermissionManager !== 'undefined'
          && AppPermissionManager.isGranted(perm, appOrId) === true;
      } catch (e) {
        return false;
      }
    }

    // Resolve the policy row for an endpoint: exact endpoint row wins, then
    // the endpoint's family if it is advisory, otherwise undefined (which
    // means "no rule" → denied for enforcing domains — default deny).
    function resolveRow(endpointType) {
      const policy = load();
      const rows = policy.endpointGrants;
      if (Object.prototype.hasOwnProperty.call(rows, endpointType)) {
        return { grants: rows[endpointType], source: 'endpoint' };
      }
      const family = familyOf(endpointType);
      if (policy.advisoryFamilies.includes(family)) {
        return { grants: null, source: 'family' };
      }
      return { grants: undefined, source: 'none' };
    }

    // The bridge front-door check. Pure decision + audit; throws nothing.
    function checkIpc(appOrId, endpointType, payload) {
      const id = String(typeof appOrId === 'object' ? appOrId?.id || '' : appOrId || '');
      const type = String(endpointType || '');
      const domain = domainFor(id);
      const mode = modeFor(domain);
      const row = resolveRow(type);
      let grants = row.grants;
      // The settings handler exempts wallpaper keys from system:settings;
      // preserve that key-aware exception at the MAC front door too.
      if (type === 'nova:settings:set'
          && (payload?.key === 'wallpaperId' || payload?.key === 'customWallpaper')
          && Array.isArray(grants)) {
        grants = grants.filter(permission => permission !== 'system:settings');
        if (!grants.length) grants = null;
      }
      if (grants !== undefined) {
        if (grants === null) {
          return { allowed: true, advisory: true, domain, mode, endpoint: type };
        }
        const held = grants.some((p) => safeIsGranted(p, appOrId));
        if (held) {
          return { allowed: true, domain, mode, endpoint: type, rule: [...grants] };
        }
        const denial = {
          appId: id, domain, mode, endpoint: type, action: 'call',
          perms: [...grants], enforced: mode !== 'permissive',
          avc: `avc: denied { call } for app=${id || '(anonymous)'} endpoint=${type} domain=${domain} mode=${mode} required=${grants.join('|')}`,
        };
        recordAudit(denial);
        if (mode === 'permissive') {
          return { allowed: true, wouldDeny: true, domain, mode, endpoint: type, rule: [...grants] };
        }
        return { allowed: false, code: 'PERMISSION_DENIED', domain, mode, endpoint: type, rule: [...grants] };
      }
      // No policy row: default-deny for enforcing domains (this is the
      // property that keeps future endpoints locked until policy allows
      // them), audit and pass for permissive ones.
      const denial = {
        appId: id, domain, mode, endpoint: type, action: 'call',
        perms: [], enforced: mode !== 'permissive', noRule: true,
        avc: `avc: denied { call } for app=${id || '(anonymous)'} endpoint=${type} domain=${domain} mode=${mode} reason=no_policy_row`,
      };
      recordAudit(denial);
      if (mode === 'permissive') {
        return { allowed: true, wouldDeny: true, domain, mode, endpoint: type, noRule: true };
      }
      return { allowed: false, code: 'PERMISSION_DENIED', domain, mode, endpoint: type, noRule: true };
    }

    // ── Policy linting (the neverallow/coverage compiler) ────────────────

    function verifyPolicy(policy) {
      const errors = [];
      if (!policy || typeof policy !== 'object') {
        return { ok: false, errors: ['policy must be an object'] };
      }
      if (!policy.domains || typeof policy.domains !== 'object'
          || !Object.keys(policy.domains).length) {
        errors.push('domains must be a non-empty object');
      } else {
        for (const [name, def] of Object.entries(policy.domains)) {
          if (!/^[a-z_][a-z0-9_]*$/i.test(name)) errors.push(`bad domain name '${name}'`);
          if (!def || !MAC_MODES.has(def.mode)) errors.push(`domain '${name}' needs mode enforcing|permissive`);
        }
      }
      const subjects = policy.subjects || {};
      if (typeof subjects !== 'object') errors.push('subjects must be an object');
      for (const [appId, domain] of Object.entries(subjects)) {
        if (!policy.domains || !policy.domains[domain]) {
          errors.push(`subject '${appId}' pins unknown domain '${domain}'`);
        }
      }
      const rows = policy.endpointGrants;
      if (!rows || typeof rows !== 'object') {
        errors.push('endpointGrants must be an object');
      } else {
        for (const [endpoint, grants] of Object.entries(rows)) {
          if (!/^[a-z][a-z0-9:-]*$/i.test(endpoint)) errors.push(`bad endpoint key '${endpoint}'`);
          if (grants === null) continue;
          if (!Array.isArray(grants) || !grants.length || grants.some((g) => typeof g !== 'string' || !g.trim())) {
            errors.push(`endpoint '${endpoint}' needs null or a non-empty perm array`);
          }
        }
      }
      const families = policy.advisoryFamilies;
      if (!Array.isArray(families) || families.some((f) => typeof f !== 'string' || !f.trim())) {
        errors.push('advisoryFamilies must be an array of family names');
      }
      // neverallow: covered targets must stay grant-coupled.
      const neverallow = Array.isArray(policy.neverallow) ? policy.neverallow : [];
      for (const rule of neverallow) {
        if (!rule || typeof rule.target !== 'string') { errors.push('neverallow rule needs a target'); continue; }
        const looksLikeFamily = !rule.target.includes(':') || rule.target.split(':').length === 2;
        if (rule.requireGrant) {
          const violates = (key, grants) => grants === null || grants === undefined;
          if (looksLikeFamily) {
            if (Array.isArray(families) && families.includes(rule.target)) {
              errors.push(`neverallow violated: family '${rule.target}' is advisory (${rule.reason || 'must stay grant-coupled'})`);
            }
            for (const [endpoint, grants] of Object.entries(rows || {})) {
              if (familyOf(endpoint) === rule.target && violates(endpoint, grants)) {
                errors.push(`neverallow violated: endpoint '${endpoint}' is not grant-coupled (${rule.reason || 'must stay grant-coupled'})`);
              }
            }
          } else if (Object.prototype.hasOwnProperty.call(rows || {}, rule.target)
            && violates(rule.target, rows[rule.target])) {
            errors.push(`neverallow violated: endpoint '${rule.target}' is not grant-coupled (${rule.reason || 'must stay grant-coupled'})`);
          }
        }
      }
      return { ok: errors.length === 0, errors };
    }

    // Every handler type must resolve to a row or an advisory family — a
    // policy that fails coverage would default-deny existing handlers.
    function verifyCoverage(endpointTypes) {
      const uncovered = [];
      for (const type of endpointTypes || []) {
        if (resolveRow(type).grants === undefined) uncovered.push(type);
      }
      return { ok: uncovered.length === 0, uncovered };
    }

    function applyPolicy(policy) {
      const verdict = verifyPolicy(policy);
      if (!verdict.ok) {
        const err = new Error(`Invalid MAC policy: ${verdict.errors.join('; ')}`);
        err.policyErrors = verdict.errors;
        throw err;
      }
      active = {
        policyVersion: Math.max(1, Math.floor(Number(policy.policyVersion) || 1)),
        domains: JSON.parse(JSON.stringify(policy.domains)),
        subjects: JSON.parse(JSON.stringify(policy.subjects || {})),
        endpointGrants: JSON.parse(JSON.stringify(policy.endpointGrants)),
        advisoryFamilies: [...policy.advisoryFamilies],
        neverallow: JSON.parse(JSON.stringify(policy.neverallow || [])),
      };
      domainModes = new Map(Object.entries(active.domains).map(([d, v]) => [d, v.mode]));
      return true;
    }

    function setDomainMode(domain, mode) {
      if (!MAC_MODES.has(mode)) throw new Error(`Invalid MAC mode '${mode}'`);
      const policy = load();
      if (!policy.domains[domain]) throw new Error(`Unknown domain '${domain}'`);
      policy.domains[domain].mode = mode;
      domainModes.set(domain, mode);
      return mode;
    }

    function getAudit(limit) {
      const cap = Math.max(1, Math.min(MAC_AUDIT_LOG_MAX, Math.floor(Number(limit) || 100)));
      return loadAudit().entries.slice(0, cap);
    }

    function clearAudit() {
      auditState = defaultAuditState();
      persistAudit();
    }

    function getPolicyInfo() {
      const policy = load();
      const grantRows = Object.entries(policy.endpointGrants);
      const now = Date.now();
      const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
      const audit = loadAudit();
      return {
        policyVersion: policy.policyVersion,
        domains: Object.fromEntries(domainModes),
        subjects: Object.keys(policy.subjects).length,
        grantCoupledEndpoints: grantRows.filter(([, g]) => Array.isArray(g)).length,
        advisoryEndpoints: grantRows.filter(([, g]) => g === null).length,
        advisoryFamilies: policy.advisoryFamilies.length,
        neverallow: policy.neverallow.length,
        auditEntries: audit.entries.length,
        auditDropped: audit.dropped,
        denialsToday: audit.entries.filter((e) => e.enforced && e.t >= startOfDay.getTime()).length,
      };
    }

    function _resetForTests() {
      active = null;
      domainModes = null;
      auditState = null;
      if (auditPersistTimer) clearTimeout(auditPersistTimer);
      auditPersistTimer = null;
      auditRateLog.clear();
    }

    return {
      DEFAULT_POLICY,
      checkIpc,
      verifyPolicy,
      verifyCoverage,
      applyPolicy,
      setDomainMode,
      domainFor,
      getAudit,
      clearAudit,
      getPolicyInfo,
      _resetForTests,
    };
  })();

  // Only an app which passes UnrestrictedGate may execute in the host
  // document. Any package that falls back to a sandbox gets the same
  // permission-gated capabilities as every other sandboxed app.
  function isFullyUnrestricted(app) {
    return app?.__unrestrictedSandbox === true;
  }

  // Clipboard

  // The system clipboard is a shared, ambient, cross-app channel. It has
  // dedicated permissions rather than inheriting file access.
  function clipboardReadPermitted(app) {
    return grantedFor(app, 'clipboard:read');
  }
  function clipboardWritePermitted(app) {
    return grantedFor(app, 'clipboard:write');
  }

  // Host-side snapshot of the MAC policy engine for the Settings privacy
  // dashboard (mode, rule counts, avc denial feed). Same trust model as the
  // storage ledger snapshot: trusted host-tier direct call, deliberately NOT
  // reachable over the sandbox IPC bridge.
  async function macPolicySnapshot() {
    return {
      info: MacPolicy.getPolicyInfo(),
      denials: MacPolicy.getAudit(50),
    };
  }

  function declaredUnitForRun(app, run) {
    const manifest = manifestForApp(app);
    if (!hasNxfDeclaration(app) || manifest.nxf !== 1
      || !Array.isArray(manifest.units)
      || typeof NXF === 'undefined' || typeof NXF.unitsOf !== 'function') return null;
    return NXF.unitsOf(manifest).find(unit => unit.run === run) || null;
  }

  function grantedForRun(app, run, permission) {
    const unit = declaredUnitForRun(app, run);
    return grantedFor(unit ? { ...app, unit: unit.name } : app, permission);
  }

  // ── Secrets (secrets:store) ────────────────────────────────────────────
  // Encrypted per-app key/value store for small credentials, backed by the
  // AppSecrets module (AES-256-GCM, per-install master key, plaintext never
  // on disk). Deliberately NOT part of the app's portable namespace: the
  // data:export / data:backup surfaces read the storage service only, so a
  // backup envelope can never silently carry credentials. The Store module
  // enforces the same budgets (64 secrets, 8 KB values, 128-char keys).
  function secretsPermitted(app) {
    return grantedFor(app, 'secrets:store');
  }

  function pushUnitFor(app) {
    return declaredUnitForRun(app, 'push');
  }

  function pushPermissionGranted(app) {
    const unit = pushUnitFor(app) || declaredUnitForRun(app, 'window');
    if (hasNxfDeclaration(app)) {
      return typeof AppPermissionManager !== 'undefined'
        && typeof AppPermissionManager.isGrantedForUnit === 'function'
        && !!unit
        && AppPermissionManager.isGrantedForUnit('push:receive', app.id, unit.name) === true;
    }
    return typeof AppPermissionManager !== 'undefined'
      && AppPermissionManager.isGranted('push:receive', app.id) === true;
  }

  // ── Media leases (camera / microphone) ─────────────────────────────────
  // NW.js raises ONE generic 'media' permissionrequest and does not say whether
  // the guest asked for camera, microphone or both. The facade's getUserMedia
  // (window.nova / novaOS.media) first runs nova:device:camera|microphone for
  // each constraint it needs; each success records a short-lived lease here so
  // the webview gate can allow exactly the devices the app was authorised for
  // instead of demanding BOTH grants (which denied every mic-only or
  // camera-only app even though the user had allowed it).
  // 'screen' and 'system-audio' are the desktop-capture streams behind
  // nova:media:getDisplayMedia / getSystemAudio: the trusted host picker runs
  // first and the facade then calls getUserMedia with the chosen stream id,
  // which raises the same generic 'media' request.
  const MEDIA_LEASE_TTL_MS = 8000;
  const MEDIA_LEASE_KINDS = ['camera', 'microphone', 'screen', 'system-audio'];
  const mediaLeases = new Map(); // appId -> { camera|microphone|screen|system-audio: expiresAt }

  function recordMediaLease(appId, kind) {
    if (!appId || !MEDIA_LEASE_KINDS.includes(kind)) return;
    const lease = mediaLeases.get(appId) || {};
    lease[kind] = Date.now() + MEDIA_LEASE_TTL_MS;
    mediaLeases.set(appId, lease);
  }

  // Returns the device kinds with a live lease for this app ([] if none).
  function liveMediaLeaseKinds(appId) {
    const lease = mediaLeases.get(appId);
    if (!lease) return [];
    const now = Date.now();
    const kinds = MEDIA_LEASE_KINDS.filter(k => lease[k] > now);
    if (!kinds.length) mediaLeases.delete(appId);
    return kinds;
  }

  // Public lifecycle

  function hasRootExecutionGrant(app) {
    return !g.SandboxRootAuditKit.rootRevocationReloadScheduled
      && (app?.permissions || []).includes('system:root')
      && typeof AppPermissionManager !== 'undefined'
      && grantedFor(app, 'system:root') === true
      && typeof OS !== 'undefined'
      && OS.settings?.get?.('devMode') === true
      && OS.settings?.get?.('rootAccessEnabled') === true;
  }

const SandboxPermissionsKit = {
  recordMediaLease, liveMediaLeaseKinds, MacPolicy, clipboardReadPermitted, clipboardWritePermitted, declaredUnitForRun, executionAppForUnit, grantedFor, grantedForRun, grantedForSandbox, hasNxfDeclaration, hasRootExecutionGrant, isFullyUnrestricted, macPolicySnapshot, manifestForApp, pushPermissionGranted, pushUnitFor, secretsPermitted, t,
};
g.SandboxPermissionsKit = SandboxPermissionsKit;

export { SandboxPermissionsKit };

