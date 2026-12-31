'use strict';

// os.package-validation — manifest and package-file validation.
//
// Extracted verbatim from js/platform/core/app-package.js.
// validateManifest (the
// full manifest contract incl. icon size cap, IPC endpoint/action patterns
// and permission surfaces) and validatePackageFiles (with the nxf unit-file
// pass). _getNxf resolves through the AppPackageKit installed by
// os.package-key-operations.

const { AppPackage, _getNxf } = (typeof window !== 'undefined' ? window : globalThis).AppPackageKit;

  // ─── Manifest validation ────────────────────────────────────────────────────

  // Icons are a small UI asset — a legitimate high-res PNG/SVG as a data:
  // URI comfortably fits well under this. Anything past it is either a
  // mistake (wrong file embedded) or a deliberate attempt to bloat the
  // manifest / waste memory on every render of the app list, launcher,
  // taskbar, etc. — icon strings get parsed and rendered repeatedly across
  // many UI surfaces (see the App Manager package's svgIcon()/createEl() call sites),
  // so an oversized one has an outsized cost relative to its purpose.
  const MAX_ICON_DATA_URI_BYTES = 512 * 1024; // 512KB
  const IPC_ENDPOINT_PATTERN = /^(?:service|provider):[a-z0-9][a-z0-9._-]{0,127}$/;
  const IPC_ACTION_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,127}$/;

  // Bridge namespaces an app may import as "nova:<name>", with the version each
  // one is at. Every name must exist on window.nova, except "os", which is the
  // whole window.novaOS facade.
  const LINKABLE = Object.freeze({
    ipc: 1,
    files: 1,
    share: 1,
    data: 1,
    appearance: 1,
    contextMenu: 1,
    overlay: 1,
    app: 1,
    home: 1,
    wallpaper: 1,
    vpn: 1,
    requestPermission: 1,
    openUrl: 1,
    openWith: 1,
    onEvent: 1,
    onBackgroundWake: 1,
    backgroundWakeDone: 1,
    stayAliveInBackground: 1,
    websocket: 1,
    getUserMedia: 1,
    calendar: 1,
    contacts: 1,
    apps: 1,
    admin: 1,
    mail: 1,
    browser: 1,
    os: 1,
  });

  function resolveLinks(link) {
    const names = [], errors = [];
    if (link === undefined) return { names, errors };
    if (!Array.isArray(link)) return { names, errors: ['link must be an array'] };
    for (const request of link) {
      const [, name, version] = /^([A-Za-z]+)(?:@(\d+))?$/.exec(typeof request === 'string' ? request : '') || [];
      if (!name || !Object.hasOwn(LINKABLE, name)) {
        errors.push(`cannot link "${request}": no such library`);
      } else if (version !== undefined && Number(version) !== LINKABLE[name]) {
        errors.push(`cannot link "${request}": only ${name}@${LINKABLE[name]} is available`);
      } else if (names.includes(name)) {
        errors.push(`"${name}" is linked twice`);
      } else {
        names.push(name);
      }
    }
    return { names, errors };
  }

  // Host APIs a trusted app (unrestrictedEntry) may list in "hostLink". The host
  // runs classic scripts, so these arrive on window.__novaLink, not as imports.
  const HOST_LINKABLE = Object.freeze([
    'APP_REGISTRY', 'AppDirs', 'AppPermissionManager', 'AppPermissionsMap',
    'AppSandbox', 'AppSecrets', 'ContextMenu', 'DefaultApps', 'EventLog', 'FS',
    'FrameSecurity', 'Notify', 'NovaAppBadges', 'NovaAppPackageStore',
    'NovaUserScope', 'OS', 'RegistryBootState', 'RegistryPrefs', 'SandboxHostServicesKit',
    'SearchIndex', 'SessionManager', 'SystemDialogs', 'TrustStore', 'WM', 'WebAppManager',
    '_t', 'buildNovaAppConfig', 'buildWebAppEntry', 'createEl', 'debounce',
    'detectBrowser', 'formatBytes', 'generateId', 'getPinSalt', 'lsSave',
    'openWebApp', 'registerApp', 'showModal', 'showOpenWithDialog',
    'showPrompt', 'svgIcon', 'throttleRAF',
  ]);

  function resolveHostLinks(link) {
    if (link === undefined) return { names: [], errors: [] };
    if (!Array.isArray(link)) return { names: [], errors: ['hostLink must be an array'] };
    const errors = link
      .filter(name => !HOST_LINKABLE.includes(name))
      .map(name => `cannot host-link "${name}": no such host API`);
    if (new Set(link).size !== link.length) errors.push('hostLink repeats a name');
    return { names: errors.length ? [] : link.slice(), errors };
  }

  function validateManifest(manifest) {
    const errors = [], warnings = [];
    if (!manifest || typeof manifest !== 'object') {
      return { valid: false, errors: ['Manifest is missing or not an object'], warnings: [] };
    }
    ['id', 'name', 'version', 'entry'].forEach(f => {
      if (!manifest[f]) errors.push(`Missing required field: ${f}`);
    });
    if (manifest.buildNumber !== undefined
      && (!Number.isSafeInteger(manifest.buildNumber) || manifest.buildNumber < 1)) {
      errors.push('buildNumber must be a positive safe integer');
    }
    if (manifest.stores !== undefined) {
      if (!manifest.stores || typeof manifest.stores !== 'object' || Array.isArray(manifest.stores)) {
        errors.push('stores must be an object');
      } else {
        const supportedStores = new Set(['files', 'secrets', 'alarms', 'config']);
        for (const [storeName, policy] of Object.entries(manifest.stores)) {
          if (!supportedStores.has(storeName)) {
            errors.push(`stores.${storeName} is not supported`);
            continue;
          }
          if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
            errors.push(`stores.${storeName} must be an object`);
            continue;
          }
          for (const key of Object.keys(policy)) {
            if (key !== 'onUninstall') errors.push(`stores.${storeName}.${key} is not supported`);
          }
          if (policy.onUninstall !== undefined && !['delete', 'keep'].includes(policy.onUninstall)) {
            errors.push(`stores.${storeName}.onUninstall must be "delete" or "keep"`);
          }
        }
      }
    }

    // SECURITY (2026-11-12 audit, finding F7/L3): entry/guestEntry and
    // package file keys are package-controlled strings. Resolution is
    // object-key/Map-based, so traversal cannot reach the host filesystem
    // today — but this shape gate makes that invariant explicit at
    // validation time instead of holding by accident, and covers paths
    // (like nova:app:install) that historically skipped validation.
    const SAFE_PACKAGE_PATH_RE = /^[\w@.\/-][\w@. \/-]{0,255}$/;
    const FORBIDDEN_PATH_CHARS = /[\u0000-\u001f\u007f\\:]/;
    const isUnsafePackagePath = (value) => {
      if (typeof value !== 'string' || value.length === 0) return false;
      if (FORBIDDEN_PATH_CHARS.test(value)) return true;
      if (value.startsWith('/')) return true;
      const segments = value.split('/');
      return segments.some(seg => seg === '.' || seg === '..' || seg === '');
    };
    const checkPackagePath = (value, label) => {
      if (typeof value !== 'string' || value.length === 0) return; // presence handled above
      if (isUnsafePackagePath(value) || !SAFE_PACKAGE_PATH_RE.test(value)) {
        errors.push(`Invalid ${label} "${value}": no absolute paths, traversal, backslashes, ':' or control characters`);
      }
    };
    if (manifest.entry) checkPackagePath(manifest.entry, 'entry');
    if (manifest.guestEntry) checkPackagePath(manifest.guestEntry, 'guestEntry');
    if (manifest.icon && typeof manifest.icon === 'string' && !String(manifest.icon).startsWith('data:')) {
      // Non-data icons are rendered via svgIcon()/img attributes in the
      // privileged shell. Accept the shapes that render inertly: absolute
      // /assets/... paths (svgIcon whitelists the charset), plain relative
      // asset keys, and short non-ASCII (emoji) strings that svgIcon
      // renders as escaped text. Anything else is a warning — svgIcon()'s
      // escaping is the second line of defence, so this is defence in
      // depth, not the only gate.
      const iconValue = String(manifest.icon);
      const iconIsSafe = /^\/assets\/[A-Za-z0-9._\/-]+$/.test(iconValue)
        || SAFE_PACKAGE_PATH_RE.test(iconValue)
        || (/[^\u0000-\u007F]/.test(iconValue) && iconValue.length <= 12);
      if (!iconIsSafe) {
        warnings.push('Icon is neither a data: URI, a plain asset path, nor an emoji; it will be rendered as escaped text');
      }
    }
    if (manifest.id) {
      // SECURITY (2026-11-15 audit, finding H5): the reverse-domain rule
      // used to live inside a negated `!startsWith('webapp_')` branch — so
      // ANY id beginning with `webapp_` skipped format validation entirely,
      // and arbitrary characters (quotes, angle brackets) flowed into
      // registry ids and privileged-shell templates (my-apps-manager
      // interpolated the raw id into data-app-id attributes). Validate
      // BOTH shapes: reverse-domain ids, and webapp_ shortcut ids with the
      // same charset nova-app-launcher.js's serving-alias regex documents
      // (lowercase alphanumerics, dot, underscore, dash; bounded length).
      if (manifest.id.startsWith('webapp_')) {
        if (!/^webapp_[a-z0-9._-]{1,112}$/.test(manifest.id)) {
          errors.push(`Invalid app ID "${manifest.id}". webapp_ ids may only use lowercase letters, digits, dots, underscores and dashes.`);
        }
      } else if (!/^[a-z][a-z0-9]*(\.[a-z0-9]+)+$/.test(manifest.id)) {
        errors.push(`Invalid app ID "${manifest.id}". Must be reverse domain format.`);
      }
    }
    if (manifest.type === 'webapp') {
      // A webapp package is only a launcher for a remote site, so the target
      // must be explicit: absolute http(s), no embedded credentials. Relative
      // URLs would resolve against the OS's own origin.
      if (typeof manifest.url !== 'string' || !manifest.url.trim()) {
        errors.push('webapp packages must declare an absolute "url"');
      } else {
        try {
          const target = new URL(manifest.url);
          if (target.protocol !== 'http:' && target.protocol !== 'https:') {
            errors.push('webapp url must use http: or https:');
          }
          if (target.username || target.password) {
            errors.push('webapp url must not contain credentials');
          }
        } catch {
          errors.push('webapp url must be an absolute URL');
        }
      }
    }
    if (manifest.version && !/^\d+\.\d+\.\d+$/.test(manifest.version))
      warnings.push(`Version "${manifest.version}" doesn't follow semver (x.y.z)`);
    if (manifest.handles !== undefined) {
      const handles = manifest.handles;
      if (!handles || typeof handles !== 'object' || Array.isArray(handles)) {
        errors.push('handles must be an object');
      } else {
        for (const key of Object.keys(handles)) {
          if (!['protocols', 'extensions', 'mimeTypes', 'roles'].includes(key)) {
            errors.push(`handles.${key} is not supported`);
          }
        }
        const definitions = [
          ['protocols', value => /^[a-z][a-z0-9+.-]*:?$/i.test(value.trim())],
          ['extensions', value => /^\.[a-z0-9][a-z0-9._+-]*$/i.test(value.trim())],
          ['mimeTypes', value => /^[a-z0-9!#$&^_.+-]+\/(?:[a-z0-9!#$&^_.+-]+|\*)$/i.test(value.split(';', 1)[0].trim())],
          ['roles', value => value.trim().toLowerCase() === 'home'],
        ];
        for (const [key, isValid] of definitions) {
          if (handles[key] === undefined) continue;
          if (!Array.isArray(handles[key]) || handles[key].length > 100) {
            errors.push(`handles.${key} must be an array of at most 100 strings`);
            continue;
          }
          handles[key].forEach((value, index) => {
            if (typeof value !== 'string' || !isValid(value)) {
              errors.push(`handles.${key}[${index}] is invalid`);
            }
          });
        }
      }
    }
    if (manifest.shareTarget !== undefined) {
      const shareTarget = manifest.shareTarget;
      if (!shareTarget || typeof shareTarget !== 'object' || Array.isArray(shareTarget)) {
        errors.push('shareTarget must be an object');
      } else {
        for (const key of Object.keys(shareTarget)) {
          if (key !== 'mimeTypes') errors.push(`shareTarget.${key} is not supported`);
        }
        if (shareTarget.mimeTypes !== undefined) {
          if (!Array.isArray(shareTarget.mimeTypes) || shareTarget.mimeTypes.length > 20) {
            errors.push('shareTarget.mimeTypes must be an array of at most 20 MIME patterns');
          } else {
            const seenMime = new Set();
            shareTarget.mimeTypes.forEach((value, index) => {
              const base = typeof value === 'string' ? value.split(';', 1)[0].trim() : '';
              const valid = /^\*\/\*$/.test(base) || /^[a-z0-9!#$&^_.+-]+\/(?:[a-z0-9!#$&^_.+-]+|\*)$/i.test(base);
              if (!valid) {
                errors.push(`shareTarget.mimeTypes[${index}] is invalid`);
              } else if (seenMime.has(base.toLowerCase())) {
                errors.push(`shareTarget.mimeTypes[${index}] is duplicated`);
              } else {
                seenMime.add(base.toLowerCase());
              }
            });
          }
        }
      }
    }
    if (manifest.ipc !== undefined) {
      const ipcManifest = manifest.ipc;
      if (!ipcManifest || typeof ipcManifest !== 'object' || Array.isArray(ipcManifest)) {
        errors.push('ipc must be an object');
      } else {
        for (const key of Object.keys(ipcManifest)) {
          if (!['exports', 'receives'].includes(key)) errors.push(`ipc.${key} is not supported`);
        }
        for (const [key, pattern] of [
          ['exports', IPC_ENDPOINT_PATTERN],
          ['receives', IPC_ACTION_PATTERN],
        ]) {
          const values = ipcManifest[key];
          if (values === undefined) continue;
          if (!Array.isArray(values) || values.length > 100) {
            errors.push(`ipc.${key} must be an array of at most 100 strings`);
            continue;
          }
          const seen = new Set();
          values.forEach((value, index) => {
            if (typeof value !== 'string' || !pattern.test(value)) {
              errors.push(`ipc.${key}[${index}] is invalid`);
            } else if (seen.has(value)) {
              errors.push(`ipc.${key}[${index}] is duplicated`);
            } else {
              seen.add(value);
            }
          });
        }
      }
    }
    if (manifest.permissions !== undefined && !Array.isArray(manifest.permissions)) {
      errors.push('permissions must be an array');
    } else if (manifest.permissions) {
      const valid = Object.values((typeof AppPermissionManager !== 'undefined' && AppPermissionManager?.PERMISSION_TYPES) || {});
      manifest.permissions.forEach(p => {
        if (valid.length > 0 && !valid.includes(p)) warnings.push(`Unknown permission: ${p}`);
      });
    }
    if (manifest.permissionReasons !== undefined) {
      // permissionReasons maps permission strings to the developer's
      // declared reason for needing them — the text the OS shows in the
      // grant dialogs (with an explicit fallback when a permission has no
      // entry). Shape errors reject the package; unknown keys and reasons
      // for permissions the manifest doesn't declare are warnings, matching
      // how the permissions array itself treats unknown strings. The length
      // cap mirrors AppPermissionManager.MAX_REASON_LENGTH (the dialog
      // truncates rather than wraps); app-registry.js truncates for the
      // non-package path, so packages are held to the stricter standard.
      const reasons = manifest.permissionReasons;
      if (!reasons || typeof reasons !== 'object' || Array.isArray(reasons)) {
        errors.push('permissionReasons must be an object mapping permission strings to reason strings');
      } else {
        const validPerms = Object.values((typeof AppPermissionManager !== 'undefined' && AppPermissionManager?.PERMISSION_TYPES) || {});
        const legacyAliases = (typeof AppPermissionManager !== 'undefined' && AppPermissionManager?.LEGACY_PERMISSION_ALIASES) || {};
        const reasonCap = (typeof AppPermissionManager !== 'undefined' && AppPermissionManager?.MAX_REASON_LENGTH) || 500;
        const declaredPerms = new Set([
          ...(Array.isArray(manifest.permissions) ? manifest.permissions : []),
          ...(Array.isArray(manifest.optionalPermissions) ? manifest.optionalPermissions : []),
        ]);
        for (const [key, value] of Object.entries(reasons)) {
          if (typeof key !== 'string' || !key.trim()) {
            errors.push('permissionReasons keys must be non-empty permission strings');
            continue;
          }
          const canonical = Object.prototype.hasOwnProperty.call(legacyAliases, key) ? legacyAliases[key] : key;
          if (validPerms.length > 0 && !validPerms.includes(canonical)) {
            warnings.push(`Unknown permission in permissionReasons: ${key}`);
          }
          if (typeof value !== 'string' || !value.trim()) {
            errors.push(`permissionReasons["${key}"] must be a non-empty string`);
          } else if (value.trim().length > reasonCap) {
            errors.push(`permissionReasons["${key}"] exceeds ${reasonCap} characters`);
          } else if (!declaredPerms.has(key) && !declaredPerms.has(canonical)) {
            warnings.push(`permissionReasons declares "${key}", which is not in permissions or optionalPermissions`);
          }
        }
      }
    }
    const requestsRoot = Array.isArray(manifest.permissions) && manifest.permissions.includes('system:root');
    const rootEntry = manifest.unrestrictedEntry;
    if (rootEntry !== undefined && (typeof rootEntry !== 'string'
      || !/^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[a-z0-9_./-]+\.js$/i.test(rootEntry))) {
      errors.push('unrestrictedEntry must name a packaged JavaScript file without parent-directory segments');
    }
    if (requestsRoot && typeof rootEntry !== 'string') {
      errors.push('system:root requires unrestrictedEntry to name a packaged JavaScript file');
    }
    if (Array.isArray(manifest.optionalPermissions) && manifest.optionalPermissions.includes('system:root')) {
      errors.push('system:root must be declared as a required permission, not optionalPermissions');
    }
    if (typeof manifest.icon === 'string' && manifest.icon.startsWith('data:')) {
      // .length on a data: URI string is a fine proxy for its encoded byte
      // size here — off by a small constant factor at most (base64 framing
      // overhead), nowhere near enough to matter against a 512KB cap.
      if (manifest.icon.length > MAX_ICON_DATA_URI_BYTES) {
        errors.push(`Icon data URI exceeds ${MAX_ICON_DATA_URI_BYTES} byte limit (got ~${manifest.icon.length} bytes) — use a smaller image or reference a file in the package instead`);
      }
    }
    if (manifest.defaultSize &&
        (!Array.isArray(manifest.defaultSize) || manifest.defaultSize.length !== 2))
      errors.push('defaultSize must be [width, height]');
    if (manifest.minSize &&
        (!Array.isArray(manifest.minSize) || manifest.minSize.length !== 2))
      errors.push('minSize must be [width, height]');
    if (manifest.maxSize &&
        (!Array.isArray(manifest.maxSize) || manifest.maxSize.length !== 2))
      errors.push('maxSize must be [width, height]');
    errors.push(...resolveLinks(manifest.link).errors);
    errors.push(...resolveHostLinks(manifest.hostLink).errors);
    const nxf = _getNxf();
    if (nxf) {
      const unitCheck = nxf.validateManifest(manifest);
      errors.push(...unitCheck.errors);
      warnings.push(...unitCheck.warnings);
    }
    return { valid: errors.length === 0, errors, warnings };
  }

  function validatePackageFiles(manifest, files) {
    const errors = [];
    if (!files || typeof files !== 'object' || Array.isArray(files)) {
      return ['Package files must be an object'];
    }
    if (typeof manifest?.entry !== 'string' || typeof files[manifest.entry] !== 'string') {
      errors.push(`Package entry "${manifest?.entry || ''}" is missing from files`);
    }
    return errors;
  }


// --- Facade attachment -------------------------------------------------------
AppPackage.validateManifest = validateManifest;
AppPackage.validatePackageFiles = validatePackageFiles;
AppPackage.resolveLinks = resolveLinks;
AppPackage.LINKABLE = LINKABLE;
AppPackage.resolveHostLinks = resolveHostLinks;

export { validateManifest, validatePackageFiles, resolveLinks, resolveHostLinks };
