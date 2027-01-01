// NovaReg — NovaByte Registry Editor
//
// Dev-mode-only system app. Runs unrestricted in the OS page (same pattern
// as Console/devconsole), so it talks to window.NovaRegistry directly
// instead of going through the sandbox bridge. Sandboxed apps get the same
// store through nova:reg:* under the registry.* permission model; this
// editor is the trusted glass over it.
//
// regedit parity in this file: the pinned "(Default)" row, Ctrl+F search
// over keys/value names/data, favorites, rename (F2), copy path, a hex
// viewer for REG_BINARY, a dec/hex radix toggle for DWORD/QWORD, jump
// history, a Permissions dialog over the engine's ACLs, the write-audit
// panel, and hive snapshots (take/restore/delete — the engine already
// snapshots every boot).

// ── friendly names for well-known paths ────────────────────────────────
// The editor keeps raw paths everywhere (regedit parity); this catalog adds
// the plain-language layer on top: an info strip under the values header,
// plus tooltips in the tree and the find dialog. Entries store i18n keys
// (apps.novareg.keys.*) that keyInfo() resolves through _t() at render
// time, so a live language switch re-renders in the new language. Paths
// outside the catalog still resolve: HKNA/<appId> and HKNU/software/<appId>
// take their display name from the installed-app inventory
// (HKNS/apps/installed), and HKNU/settings/<key> humanizes the camelCase
// setting name — so third-party config gets a friendly name too.
const KEY_INFO = [
  // ── hives ──
  { path: 'HKNS', labelKey: 'apps.novareg.keys.hiveSystem', descriptionKey: 'apps.novareg.keys.hiveSystemDesc' },
  { path: 'HKNU', labelKey: 'apps.novareg.keys.hiveCurrentUser', descriptionKey: 'apps.novareg.keys.hiveCurrentUserDesc' },
  { path: 'HKNA', labelKey: 'apps.novareg.keys.hivePerAppConfig', descriptionKey: 'apps.novareg.keys.hivePerAppConfigDesc' },
  { path: 'HKND', labelKey: 'apps.novareg.keys.hiveDeveloperScratch', descriptionKey: 'apps.novareg.keys.hiveDeveloperScratchDesc' },
  // ── HKNS ──
  { path: 'HKNS/shell', labelKey: 'apps.novareg.keys.shellLookFeel', descriptionKey: 'apps.novareg.keys.shellLookFeelDesc' },
  { path: 'HKNS/shell/theme', labelKey: 'apps.novareg.keys.shellTheme' },
  { path: 'HKNS/shell/accentColor', labelKey: 'apps.novareg.keys.shellAccentColor' },
  { path: 'HKNS/shell/wallpaper', labelKey: 'apps.novareg.keys.shellWallpaper' },
  { path: 'HKNS/system', labelKey: 'apps.novareg.keys.systemState', descriptionKey: 'apps.novareg.keys.systemStateDesc' },
  { path: 'HKNS/system/devMode', labelKey: 'apps.novareg.keys.systemDevMode' },
  { path: 'HKNS/system/osVersion', labelKey: 'apps.novareg.keys.systemOsVersion' },
  { path: 'HKNS/system/boot', labelKey: 'apps.novareg.keys.systemBoot', descriptionKey: 'apps.novareg.keys.systemBootDesc' },
  { path: 'HKNS/system/boot/safeMode', labelKey: 'apps.novareg.keys.bootSafeMode' },
  { path: 'HKNS/system/boot/forceRecovery', labelKey: 'apps.novareg.keys.bootForceRecovery', descriptionKey: 'apps.novareg.keys.bootForceRecoveryDesc' },
  { path: 'HKNS/system/boot/manualRecovery', labelKey: 'apps.novareg.keys.bootManualRecovery', descriptionKey: 'apps.novareg.keys.bootManualRecoveryDesc' },
  { path: 'HKNS/system/boot/showRecovery', labelKey: 'apps.novareg.keys.bootShowRecovery' },
  { path: 'HKNS/system/boot/attempts', labelKey: 'apps.novareg.keys.bootAttempts', descriptionKey: 'apps.novareg.keys.bootAttemptsDesc' },
  { path: 'HKNS/system/boot/timeoutFlag', labelKey: 'apps.novareg.keys.bootWatchdog' },
  { path: 'HKNS/system/boot/homeLaunchPending', labelKey: 'apps.novareg.keys.bootHomeLaunch', descriptionKey: 'apps.novareg.keys.bootHomeLaunchDesc' },
  { path: 'HKNS/env', labelKey: 'apps.novareg.keys.env', descriptionKey: 'apps.novareg.keys.envDesc' },
  { path: 'HKNS/env/novaRoot', labelKey: 'apps.novareg.keys.envNovaRoot' },
  { path: 'HKNS/settings', labelKey: 'apps.novareg.keys.settingsSystem', descriptionKey: 'apps.novareg.keys.settingsSystemDesc' },
  { path: 'HKNS/security', labelKey: 'apps.novareg.keys.security', descriptionKey: 'apps.novareg.keys.securityDesc' },
  { path: 'HKNS/security/policy', labelKey: 'apps.novareg.keys.securityPolicy', descriptionKey: 'apps.novareg.keys.securityPolicyDesc' },
  { path: 'HKNS/security/policy/prohibitWallpaperChange', labelKey: 'apps.novareg.keys.policyProhibitWallpaper' },
  { path: 'HKNS/security/appPermissions', labelKey: 'apps.novareg.keys.securityAppPermissions' },
  { path: 'HKNS/security/meta', labelKey: 'apps.novareg.keys.securityMeta' },
  { path: 'HKNS/security/meta/lastSweep', labelKey: 'apps.novareg.keys.securityLastSweep', descriptionKey: 'apps.novareg.keys.securityLastSweepDesc' },
  { path: 'HKNS/security/bootPassword', labelKey: 'apps.novareg.keys.securityBootPassword' },
  { path: 'HKNS/security/lockPin', labelKey: 'apps.novareg.keys.securityLockPin' },
  { path: 'HKNS/security/pinSalt', labelKey: 'apps.novareg.keys.securityPinSalt' },
  { path: 'HKNS/security/biometricCredentialId', labelKey: 'apps.novareg.keys.securityBiometric' },
  { path: 'HKNS/security/rootAccessEnabled', labelKey: 'apps.novareg.keys.securityRootAccess' },
  { path: 'HKNS/apps', labelKey: 'apps.novareg.keys.appsCatalog', descriptionKey: 'apps.novareg.keys.appsCatalogDesc' },
  { path: 'HKNS/apps/installed', labelKey: 'apps.novareg.keys.appsInstalled' },
  { path: 'HKNS/apps/alarms', labelKey: 'apps.novareg.keys.appsAlarms' },
  { path: 'HKNS/apps/push', labelKey: 'apps.novareg.keys.appsPush' },
  { path: 'HKNS/apps/pushDeviceId', labelKey: 'apps.novareg.keys.appsPushDeviceId' },
  { path: 'HKNS/apps/store', labelKey: 'apps.novareg.keys.appsStore' },
  { path: 'HKNS/apps/store/updateIntervalMinutes', labelKey: 'apps.novareg.keys.appsStoreUpdateInterval' },
  { path: 'HKNS/apps/store/lastNotifiedAt', labelKey: 'apps.novareg.keys.appsStoreLastNotified', descriptionKey: 'apps.novareg.keys.appsStoreLastNotifiedDesc' },
  { path: 'HKNS/apps/webapps', labelKey: 'apps.novareg.keys.appsWebapps', descriptionKey: 'apps.novareg.keys.appsWebappsDesc' },
  { path: 'HKNS/apps/builtin', labelKey: 'apps.novareg.keys.appsBuiltin', descriptionKey: 'apps.novareg.keys.appsBuiltinDesc' },
  { path: 'HKNS/apps/share', labelKey: 'apps.novareg.keys.appsShare' },
  { path: 'HKNS/apps/share/inbound', labelKey: 'apps.novareg.keys.appsShareInbound', descriptionKey: 'apps.novareg.keys.appsShareInboundDesc' },
  // ── HKNU ──
  { path: 'HKNU/desktop', labelKey: 'apps.novareg.keys.userDesktop' },
  { path: 'HKNU/desktop/pins', labelKey: 'apps.novareg.keys.userDesktopPins' },
  { path: 'HKNU/shell', labelKey: 'apps.novareg.keys.userShellPrefs' },
  { path: 'HKNU/shell/bags', labelKey: 'apps.novareg.keys.userShellBags', descriptionKey: 'apps.novareg.keys.userShellBagsDesc' },
  { path: 'HKNU/shell/bags/windows', labelKey: 'apps.novareg.keys.userShellBagsWindows', descriptionKey: 'apps.novareg.keys.userShellBagsWindowsDesc' },
  { path: 'HKNU/shell/bags/files', labelKey: 'apps.novareg.keys.userShellBagsFiles', descriptionKey: 'apps.novareg.keys.userShellBagsFilesDesc' },
  { path: 'HKNU/shell/defaultApps', labelKey: 'apps.novareg.keys.userDefaultApps', descriptionKey: 'apps.novareg.keys.userDefaultAppsDesc' },
  { path: 'HKNU/shell/notifications', labelKey: 'apps.novareg.keys.userNotifications' },
  { path: 'HKNU/shell/notifications/channels', labelKey: 'apps.novareg.keys.userNotificationChannels' },
  { path: 'HKNU/shell/notifications/channelOverrides', labelKey: 'apps.novareg.keys.userNotificationOverrides' },
  { path: 'HKNU/shell/shortcuts', labelKey: 'apps.novareg.keys.userShortcuts' },
  { path: 'HKNU/settings', labelKey: 'apps.novareg.keys.userSettings', descriptionKey: 'apps.novareg.keys.userSettingsDesc' },
  { path: 'HKNU/apps', labelKey: 'apps.novareg.keys.userApps' },
  { path: 'HKNU/apps/disabled', labelKey: 'apps.novareg.keys.userAppsDisabled' },
  { path: 'HKNU/apps/boot', labelKey: 'apps.novareg.keys.userAppsBoot' },
  { path: 'HKNU/apps/showHidden', labelKey: 'apps.novareg.keys.userAppsShowHidden' },
  { path: 'HKNU/legacy', labelKey: 'apps.novareg.keys.userLegacy', descriptionKey: 'apps.novareg.keys.userLegacyDesc' },
  // ── HKND ──
  { path: 'HKND/_migration', labelKey: 'apps.novareg.keys.devMigration', descriptionKey: 'apps.novareg.keys.devMigrationDesc' },
  { path: 'HKND/_migration/registrySourceDone', labelKey: 'apps.novareg.keys.devMigrationLegacySettings' },
  { path: 'HKND/_migration/sysStateDone', labelKey: 'apps.novareg.keys.devMigrationSysState' },
  { path: 'HKND/_migration/appConfig', labelKey: 'apps.novareg.keys.devMigrationAppConfig' },
  { path: 'HKND/_migration/prefsDone', labelKey: 'apps.novareg.keys.devMigrationPrefs' },
  { path: 'HKND/_migration/legacySettingsDone', labelKey: 'apps.novareg.keys.devMigrationLegacySnapshot' },
  { path: 'HKND/_migration/bootFlags', labelKey: 'apps.novareg.keys.devMigrationBootFlags' },
  { path: 'HKND/_migration/permsBootstrapped', labelKey: 'apps.novareg.keys.devMigrationPerms', descriptionKey: 'apps.novareg.keys.devMigrationPermsDesc' },
  { path: 'HKND/events', labelKey: 'apps.novareg.keys.devEvents' },
  { path: 'HKND/events/filters', labelKey: 'apps.novareg.keys.devEventsFilters' },
  { path: 'HKND/events/views', labelKey: 'apps.novareg.keys.devEventsViews' },
  { path: 'HKND/events/alerts', labelKey: 'apps.novareg.keys.devEventsAlerts' },
  { path: 'HKND/events/sessions', labelKey: 'apps.novareg.keys.devEventsSessions' },
  { path: 'HKND/console', labelKey: 'apps.novareg.keys.devConsole' },
  { path: 'HKND/console/history', labelKey: 'apps.novareg.keys.devConsoleHistory' },
  { path: 'HKND/appmanager', labelKey: 'apps.novareg.keys.devAppManager' },
  { path: 'HKND/appmanager/log', labelKey: 'apps.novareg.keys.devAppManagerLog' },
  { path: 'HKND/com.nbosp.permissions/logCutoff', labelKey: 'apps.novareg.keys.devConsentLogCutoff', descriptionKey: 'apps.novareg.keys.devConsentLogCutoffDesc' },
  { path: 'HKND/overlay', labelKey: 'apps.novareg.keys.devOverlay' },
  { path: 'HKND/overlay/position', labelKey: 'apps.novareg.keys.devOverlayPosition' },
  { path: 'HKND/com.nbosp.novareg', labelKey: 'apps.novareg.keys.devNovaReg', descriptionKey: 'apps.novareg.keys.devNovaRegDesc' },
];

function humanizeSettingName(name) {
  return String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
}

// Resolve the friendly name for a key path. `resolveAppName` (optional) maps
// an app id to a display name; NovaReg passes the installed-inventory lookup.
// Specific resolvers win over generic inheritance: HKNA/<appId>,
// HKNU/software/<appId> and HKNU/settings/<key> resolve dynamically even
// though their parents are cataloged; everything else takes the longest
// matching catalog prefix, and a path below a catalog entry renders as
// "<entry label> → <rest>" so children inherit a sensible name.
function keyInfo(path, resolveAppName) {
  if (typeof path !== 'string' || !path) return null;
  const seg = path.split('/');
  if (seg[0] === 'HKNU' && seg[1] === 'software') {
    const appName = seg[2] && resolveAppName ? resolveAppName(seg[2]) : null;
    const root = !seg[2] ? _t('apps.novareg.keys.appUserData')
      : appName ? _t('apps.novareg.keys.appUserDataNamed', { app: appName })
      : _t('apps.novareg.keys.appUserDataId', { id: seg[2] });
    const label = seg.length > 3 ? root + ' → ' + seg.slice(3).join(' / ') : root;
    return { label, description: _t('apps.novareg.keys.appUserDataDesc') };
  }
  if (seg[0] === 'HKNA' && seg[1]) {
    const appName = resolveAppName ? resolveAppName(seg[1]) : null;
    const root = appName ? _t('apps.novareg.keys.appConfigNamed', { app: appName }) : _t('apps.novareg.keys.appConfigId', { id: seg[1] });
    return {
      label: seg.length > 2 ? root + ' → ' + seg.slice(2).join(' / ') : root,
      description: _t('apps.novareg.keys.appConfigDesc'),
    };
  }
  if (seg[0] === 'HKNU' && seg[1] === 'settings' && seg[2]) {
    return { label: humanizeSettingName(seg.slice(2).join(' ')), description: _t('apps.novareg.keys.userSettingDesc') };
  }
  let best = null;
  for (const entry of KEY_INFO) {
    if (path === entry.path || path.startsWith(entry.path + '/')) {
      if (!best || entry.path.length > best.path.length) best = entry;
    }
  }
  if (best) {
    const label = _t(best.labelKey);
    const description = best.descriptionKey ? _t(best.descriptionKey) : '';
    if (best.path === path) return { label, description };
    const rest = path.slice(best.path.length + 1);
    return { label: label + ' → ' + rest.split('/').join(' / '), description };
  }
  return null;
}

(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.novareg',
  name: 'NovaReg',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Edit the NovaByte Registry',
  category: 'developer',
  version: '1.2.0',
  devOnly: true,
  defaultSize: [960, 600],
  minSize: [640, 420],

  init(content, state, options) {
    if (!window.NovaRegistry || typeof window.NovaRegistry.get !== 'function') {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: _t('apps.novareg.engineUnavailable'),
        hint: _t('apps.novareg.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }

    if (!OS.settings.get('devMode')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', { heading: _t('apps.novareg.devModeRequired') }));
      content.appendChild(warn);
      return;
    }

    const Reg = window.NovaRegistry;
    const SELF = 'com.nbosp.novareg';
    const DEV_KEY = (name) => 'HKND/' + SELF + '/' + name;
    const ac = new AbortController();

    const HIVES = Reg.HIVES || ['HKNS', 'HKNU', 'HKNA', 'HKND'];
    const TYPES = Reg.VALUE_TYPES || ['REG_SZ', 'REG_EXPAND_SZ', 'REG_MULTI_SZ', 'REG_BOOL', 'REG_DWORD', 'REG_QWORD', 'REG_JSON', 'REG_BINARY'];
    const DEFAULT_NAME = Reg.DEFAULT_VALUE_NAME || '(default)';

    // Editor state — selectedPath is the KEY path highlighted in the tree
    // (a hive root at minimum); selectedValue is a value name in the table
    // (or DEFAULT_NAME for the pinned (Default) row).
    let selectedPath = 'HKNS';
    let selectedValue = null;
    let expanded = { HKNS: true };     // key path -> bool
    let treeCache = {};                // key path -> { keys: [...], values: {...} }
    let statusMessage = _t('apps.novareg.statusReady');
    let filterText = '';
    let auditVisible = false;
    let dwordRadix = 10;               // 10 | 16 — editor radix for DWORD/QWORD

    // Editor scratch state (favorites, jump history) lives in the HKND dev
    // hive so it survives restarts but never ships in prod builds.
    function devLoad(name, fallback) {
      try {
        const value = Reg.get(DEV_KEY(name));
        return value === undefined ? fallback : value;
      } catch (_) { return fallback; }
    }
    function devSave(name, value) {
      try { Reg.set(DEV_KEY(name), value, { type: 'REG_JSON', actor: SELF }); } catch (_) {}
    }
    let favorites = devLoad('favorites', []);   // [{ path }]
    let jumpHistory = devLoad('history', []);   // [path]

    const root = createEl('nova-vstack', { className: 'nova-app novareg-root', height: '100%', gap: '0' });
    content.appendChild(root);

    // ── helpers ────────────────────────────────────────────────────────
    const el = (tag, attrs, text) => createEl(tag, text === undefined ? attrs : { ...attrs, textContent: text });
    const svg = (name, size) => {
      const span = createEl('span', { className: 'novareg-icon', 'aria-hidden': 'true' });
      span.innerHTML = svgIcon(name, size);
      return span;
    };

    function setStatus(message) {
      statusMessage = message;
      const where = selectedPath + (selectedValue ? '  ·  value: ' + selectedValue : '');
      statusBar.textContent = where + '  —  ' + statusMessage;
    }

    function keyOf(path) { return path.split('/').slice(0, -1).join('/') || path.split('/')[0]; }
    function errorMessage(err) { return (err && err.message) ? err.message : String(err); }

    // Display names for HKNA/<appId> and HKNU/software/<appId> come from the
    // installed-app inventory (system packages in HKNS, the account's own in HKNU); cached until a registry
    // change invalidates it. Everything else resolves through the static
    // keyInfo catalog at the top of this file.
    let inventoryCache = null;
    function appDisplayName(appId) {
      if (!inventoryCache) {
        let installed = null;
        try { installed = window.RegistrySystemState?.installedApps?.() ?? Reg.get('HKNS/apps/installed'); } catch (_) { /* unreadable — fall through */ }
        inventoryCache = Array.isArray(installed) ? installed : [];
      }
      const hit = inventoryCache.find((app) => app && app.id === appId);
      return (hit && typeof hit.name === 'string' && hit.name) || null;
    }
    function infoOf(path) { return keyInfo(path, appDisplayName); }

    function rememberJump(path) {
      jumpHistory = jumpHistory.filter((p) => p !== path).concat([path]).slice(-20);
      devSave('history', jumpHistory);
      renderHistoryDatalist();
    }

    function pushFavorite(path) {
      if (favorites.some((f) => f.path === path)) return;
      favorites.push({ path });
      devSave('favorites', favorites);
      renderFavoritesMenu();
    }
    function removeFavorite(path) {
      favorites = favorites.filter((f) => f.path !== path);
      devSave('favorites', favorites);
      renderFavoritesMenu();
    }
    function isFavorite(path) { return favorites.some((f) => f.path === path); }

    // ── base64 ↔ hex for the REG_BINARY viewer ─────────────────────────
    function b64ToBytes(b64) {
      const clean = String(b64 || '').replace(/\s+/g, '');
      const bin = atob(clean);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    function bytesToB64(bytes) {
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin);
    }
    function toHexGrid(bytes) {
      const rows = [];
      for (let i = 0; i < bytes.length; i += 16) {
        const slice = Array.from(bytes.slice(i, i + 16));
        const hex = slice.map((b) => b.toString(16).padStart(2, '0')).join(' ');
        const ascii = slice.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '·')).join('');
        rows.push(i.toString(16).padStart(8, '0') + '  ' + hex.padEnd(47) + '  ' + ascii);
      }
      return rows.join('\n');
    }
    function parseHexToB64(text) {
      const clean = text.replace(/0x/gi, ' ').replace(/[^0-9a-fA-F]/g, '');
      if (clean.length % 2 !== 0) throw new Error(_t('apps.novareg.errOddHexDigits'));
      const bytes = new Uint8Array(clean.length / 2);
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
      return bytesToB64(bytes);
    }

    // ── toolbar ────────────────────────────────────────────────────────
    const toolbar = el('nova-toolbar', { className: 'novareg-toolbar' });

    const historyDatalist = createEl('datalist', { id: 'novareg-jump-history' });
    function renderHistoryDatalist() {
      historyDatalist.replaceChildren(...jumpHistory.slice().reverse().map((path) => createEl('option', { value: path })));
    }

    const jumpInput = el('nova-text-field', {
      className: 'novareg-jump novareg-mono',
      placeholder: _t('apps.novareg.jumpPlaceholder'),
      'aria-label': _t('apps.novareg.jumpPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false',
    });
    // The field offers jump history the way a native input with a datalist
    // does; the kit has no attribute for the list, so the inner input gets it.
    const jumpWrap = el('nova-vstack', { expand: true, 'min-width': '14rem' });
    jumpWrap.append(jumpInput, historyDatalist);
    jumpInput.querySelector('input')?.setAttribute('list', historyDatalist.id);
    const jumpBtn = el('nova-button', { variant: 'primary' }, _t('apps.novareg.goBtn'));
    const filterInput = el('nova-text-field', {
      className: 'novareg-filter',
      placeholder: _t('apps.novareg.filterPlaceholder'),
      'aria-label': _t('apps.novareg.filterPlaceholder'),
      autocomplete: 'off',
    });
    const filterWrap = el('nova-vstack', { width: '9rem' });
    filterWrap.appendChild(filterInput);
    const newKeyBtn = el('nova-button', {}, _t('apps.novareg.newKeyBtn'));
    const newValueBtn = el('nova-button', {}, _t('apps.novareg.newValueBtn'));
    const newLinkBtn = el('nova-button', {}, _t('apps.novareg.newLinkBtn'));
    const renameBtn = el('nova-button', {}, _t('common.rename'));
    const deleteBtn = el('nova-button', { variant: 'danger' }, _t('apps.novareg.deleteBtn'));
    const copyPathBtn = el('nova-button', {}, _t('apps.novareg.copyPathBtn'));
    const findBtn = el('nova-button', {}, _t('apps.novareg.findBtn'));
    const favBtn = el('nova-button', {}, _t('apps.novareg.favBtn'));
    const favoritesListBtn = el('nova-button', {}, _t('apps.novareg.favoritesListBtn'));
    const permBtn = el('nova-button', {}, _t('apps.novareg.permBtn'));
    const snapBtn = el('nova-button', {}, _t('apps.novareg.snapBtn'));
    const auditBtn = el('nova-button', { 'aria-pressed': 'false' }, _t('apps.novareg.auditBtn'));
    const exportBtn = el('nova-button', {}, _t('apps.novareg.exportBtn'));
    const importBtn = el('nova-button', {}, _t('apps.novareg.importBtn'));

    toolbar.append(jumpWrap, jumpBtn, filterWrap, newKeyBtn, newValueBtn, newLinkBtn, renameBtn, deleteBtn, copyPathBtn, findBtn, favBtn, favoritesListBtn, permBtn, snapBtn, auditBtn, exportBtn, importBtn);

    // ── main split ─────────────────────────────────────────────────────
    const main = el('nova-hstack', { className: 'novareg-main', expand: true, wrap: 'nowrap', align: 'stretch' });
    const treePane = el('nova-sidebar', { className: 'novareg-tree', 'aria-label': _t('apps.novareg.treeLabel') });
    const treeList = el('nova-list', { 'aria-label': _t('apps.novareg.treeLabel') });
    treePane.appendChild(treeList);
    const valuePane = el('nova-vstack', { className: 'novareg-values', expand: true, gap: '0' });

    const valueHeader = el('nova-toolbar', { className: 'novareg-ellipsis' });
    // Friendly-name strip — what the selected key IS, in plain language.
    const valueHeaderInfo = el('nova-hstack', {
      className: 'novareg-info', hidden: true, wrap: 'nowrap', gap: '8', padding: '0 10 6',
    });
    const valueTable = el('nova-scroll', { className: 'novareg-table', expand: true, axis: 'vertical', padding: '4 10' });
    valuePane.append(valueHeader, valueHeaderInfo, valueTable);

    // Audit panel (bottom pane, toggleable).
    const auditPane = el('nova-vstack', { className: 'novareg-audit', hidden: true, height: '180', gap: '0' });
    const auditHeader = el('nova-toolbar');
    const auditTable = el('nova-data-table', { className: 'novareg-mono', 'aria-label': _t('apps.novareg.auditTitle') });
    auditTable.columns = [
      { key: 'ts', label: _t('apps.novareg.auditColTime') },
      { key: 'actor', label: _t('apps.novareg.auditColActor') },
      { key: 'action', label: _t('apps.novareg.auditColAction'), width: 90 },
      { key: 'path', label: _t('apps.novareg.auditColPath'), width: 220 },
      { key: 'before', label: _t('apps.novareg.auditColBefore'), width: 140 },
      { key: 'after', label: _t('apps.novareg.auditColAfter'), width: 140 },
    ];
    auditHeader.append(el('strong', {}, _t('apps.novareg.auditTitle')), createEl('nova-spacer'));
    const auditRefreshBtn = el('nova-button', {}, _t('common.refresh'));
    auditHeader.appendChild(auditRefreshBtn);
    auditPane.append(auditHeader, auditTable);

    main.append(treePane, valuePane);

    // ── status bar ─────────────────────────────────────────────────────
    const statusBar = el('div', { className: 'nova-caption novareg-status novareg-ellipsis', role: 'status' });

    root.append(toolbar, main, auditPane, statusBar);

    let activePopover = null;
    let activeDialog = null;

    function dismissTransient(node) {
      if (!node) return;
      if (node === activeDialog) closeDialog();
      else if (node === activePopover) {
        activePopover = null;
        node.remove();
      } else node.remove();
    }

    // Opening a dialog replaces whatever popover or dialog was open.
    function prepareTransient() {
      dismissTransient(activePopover);
      closeDialog();
      return true;
    }

    function trackTransient(trigger, node) {
      if (node.localName === 'nova-popover') activePopover = node;
    }

    function closeDialog() {
      const dialog = activeDialog;
      activeDialog = null;
      dialog?.remove();
    }

    // ── tree rendering (lazy: children load on expand) ─────────────────
    function nodeLabel(path) { return path.split('/').pop(); }

    function makeKeyRow(path, depth) {
      const row = el('nova-list-item', { className: 'novareg-key novareg-mono', value: path });
      row.style.setProperty('--novareg-depth', String(depth));
      const listing = treeCache[path];
      const hasChildren = listing ? (listing.keys.length > 0 || !expanded[path]) : true;
      const isOpen = !!expanded[path];
      const caret = hasChildren ? svg(isOpen ? 'chevron-down' : 'chevron-right', 12) : el('span', { className: 'nova-caption novareg-caret' }, '·');
      const label = el('span', { className: 'novareg-ellipsis' }, nodeLabel(path));
      row.append(caret, label);
      if (path === selectedPath) row.setAttribute('selected', '');
      if (isFavorite(path)) {
        row.appendChild(svg('star', 12));
      }
      const info = infoOf(path);
      row.title = info ? info.label + '\n' + path + (info.description ? '\n' + info.description : '') : path;
      // A newly chosen row reports itself through the list's select event;
      // the row that is already selected stays silent, so its own click
      // toggles it.
      row.addEventListener('click', () => {
        if (path === selectedPath) openKey(path);
      }, { signal: ac.signal });
      return row;
    }

    function openKey(path) {
      expanded[path] = !expanded[path];
      selectedPath = path;
      selectedValue = null;
      refresh().then(() => setStatus(_t('apps.novareg.statusBrowsing', { path })));
    }
    treeList.addEventListener('select', (event) => openKey(event.detail.value), { signal: ac.signal });

    function renderTreeNode(path, depth, container) {
      container.appendChild(makeKeyRow(path, depth));
      if (!expanded[path]) return;
      const listing = treeCache[path];
      const keys = (listing ? listing.keys : []).filter((k) => !filterText || k.toLowerCase().includes(filterText));
      for (const child of keys) renderTreeNode(path + '/' + child, depth + 1, container);
    }

    function renderTree() {
      treeList.replaceChildren();
      for (const hive of HIVES) {
        if (filterText && hive.toLowerCase().includes(filterText) === false && !expanded[hive]) continue;
        renderTreeNode(hive, 0, treeList);
      }
    }

    // ── value table ────────────────────────────────────────────────────
    function preview(data) {
      let text;
      try { text = typeof data === 'string' ? data : JSON.stringify(data); } catch (_) { text = String(data); }
      return text.length > 200 ? text.slice(0, 200) + '…' : text;
    }

    function makeValueRow(name, entry, isDefault) {
      const row = el('nova-list-item', { className: 'novareg-value', value: name });
      if (selectedValue === name) row.setAttribute('selected', '');
      const displayName = isDefault ? _t('apps.novareg.defaultValueName') : name;
      const nameSpan = isDefault ? el('strong', {}, displayName) : el('span', { className: 'novareg-mono novareg-ellipsis' }, displayName);
      const typeSpan = el('nova-badge', { variant: 'neutral' }, entry ? entry.type : 'REG_SZ');
      let dataText = entry ? preview(entry.data) : _t('apps.novareg.valueNotSet');
      if (entry && entry.type === 'REG_EXPAND_SZ') dataText += '  → ' + preview(Reg.expand(entry.data));
      const dataSpan = el('span', {
        className: entry ? 'novareg-mono novareg-ellipsis' : 'nova-caption novareg-ellipsis',
      }, dataText);
      const modSpan = el('span', { className: 'nova-caption novareg-mod' }, entry && entry.lastModified ? new Date(entry.lastModified).toLocaleTimeString() : '');
      row.append(nameSpan, typeSpan, dataSpan, modSpan);
      row.title = _t('apps.novareg.rowEditHint', { path: selectedPath + '/' + name });
        row.addEventListener('dblclick', () => openValueEditor(isDefault ? DEFAULT_NAME : name, entry, isDefault), { signal: ac.signal });
      return row;
    }

    function refreshValues() {
      const listing = treeCache[selectedPath];
      const values = listing ? listing.values : {};
      const names = Object.keys(values).filter((n) => n !== DEFAULT_NAME).sort();
      valueHeader.replaceChildren(el('strong', { className: 'novareg-ellipsis' }, selectedPath + '  (' + names.length + ' ' + _t(names.length === 1 ? 'apps.novareg.valueSingular' : 'apps.novareg.valuePlural') + (listing && listing.link ? ' · ' + _t('apps.novareg.linkedTo', { target: listing.link }) : '') + ')'));
      const info = infoOf(selectedPath);
      valueHeaderInfo.hidden = !info;
      valueHeaderInfo.replaceChildren();
      if (info) {
        valueHeaderInfo.appendChild(el('strong', {}, info.label));
        if (info.description) valueHeaderInfo.appendChild(el('span', { className: 'nova-caption novareg-ellipsis' }, info.description));
      }
      valueTable.replaceChildren();
      const list = el('nova-list', { 'aria-label': selectedPath });
      list.addEventListener('select', (event) => {
        selectedValue = event.detail.value;
        renderTree();
        refreshValues();
        setStatus(_t('apps.novareg.statusSelected', { name: selectedValue === DEFAULT_NAME ? _t('apps.novareg.defaultValueName') : selectedValue }));
      }, { signal: ac.signal });
      // The pinned (Default) row — every key owns one, regedit-style.
      list.appendChild(makeValueRow(DEFAULT_NAME, values[DEFAULT_NAME] || null, true));
      if (!names.length) {
        list.appendChild(el('div', { className: 'nova-caption novareg-note' }, _t('apps.novareg.noOtherValues')));
      } else {
        for (const name of names) list.appendChild(makeValueRow(name, values[name], false));
      }
      valueTable.appendChild(list);
    }

    // ── data refresh ───────────────────────────────────────────────────
    async function refresh() {
      // Ensure every expanded path (and the selection) has a cached listing.
      const wanted = new Set([selectedPath]);
      for (const path of Object.keys(expanded)) if (expanded[path]) wanted.add(path);
      for (const hive of HIVES) wanted.add(hive);
      for (const path of wanted) {
        try {
          treeCache[path] = Reg.list(path);
        } catch (err) {
          delete treeCache[path];
          statusMessage = _t('apps.novareg.statusListFailed', { message: errorMessage(err) });
        }
      }
      renderTree();
      refreshValues();
      setStatus(statusMessage);
      if (auditVisible) renderAudit();
    }

    // ── toolbar actions ────────────────────────────────────────────────
    function jump() {
      const raw = jumpInput.value.trim();
      if (!raw) return;
      try {
        const listing = Reg.list(raw);
        const normalized = listing ? listing.path : null;
        if (!normalized) { setStatus(_t('apps.novareg.statusNoSuchKey', { path: raw })); return; }
        // Expand every ancestor so the tree shows the jump target.
        const parts = normalized.split('/');
        for (let i = 1; i <= parts.length; i++) expanded[parts.slice(0, i).join('/')] = true;
        selectedPath = normalized;
        selectedValue = null;
        rememberJump(normalized);
        refresh().then(() => setStatus(_t('apps.novareg.statusJumpedTo', { path: normalized })));
      } catch (err) { setStatus(errorMessage(err)); }
    }
    jumpBtn.addEventListener('click', jump, { signal: ac.signal });
    jumpInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') jump(); }, { signal: ac.signal });
    filterInput.addEventListener('input', () => {
      filterText = filterInput.value.trim().toLowerCase();
      for (const hive of HIVES) expanded[hive] = true;
      renderTree();
    }, { signal: ac.signal });

    newKeyBtn.addEventListener('click', () => {
      openPromptDialog(_t('apps.novareg.newKeyTitle', { path: selectedPath }), _t('apps.novareg.keyNameLabel'), (name) => {
        try {
          Reg.import(selectedPath, { keys: { [name]: { keys: {}, values: {} } }, values: {} }, { actor: SELF });
          expanded[selectedPath] = true;
          expanded[selectedPath + '/' + name] = true;
          refresh().then(() => setStatus(_t('apps.novareg.statusCreatedKey', { path: selectedPath + '/' + name })));
        } catch (err) { setStatus(errorMessage(err)); }
      });
    }, { signal: ac.signal });

    newValueBtn.addEventListener('click', () => openValueEditor(null, null, false), { signal: ac.signal });

    newLinkBtn.addEventListener('click', () => {
      if (HIVES.includes(selectedPath)) { setStatus(_t('apps.novareg.statusHiveNoLink')); return; }
      openPromptDialog(_t('apps.novareg.newLinkTitle', { path: selectedPath }), _t('apps.novareg.linkNameLabel'), (name) => {
        openPromptDialog(_t('apps.novareg.linkTargetTitle', { path: selectedPath + '/' + name }), _t('apps.novareg.linkTargetLabel'), (target) => {
          try {
            Reg.setLink(selectedPath + '/' + name, target, { actor: SELF });
            expanded[selectedPath] = true;
            refresh().then(() => setStatus(_t('apps.novareg.statusLinked', { path: selectedPath + '/' + name, target })));
          } catch (err) { setStatus(errorMessage(err)); }
        });
      });
    }, { signal: ac.signal });

    renameBtn.addEventListener('click', () => {
      if (HIVES.includes(selectedPath) && !selectedValue) { setStatus(_t('apps.novareg.statusCannotRenameHive')); return; }
      if (selectedValue) {
        if (selectedValue === DEFAULT_NAME) { setStatus(_t('apps.novareg.statusDefaultNoRename')); return; }
        openPromptDialog(_t('apps.novareg.renameValueTitle', { name: selectedValue }), _t('apps.novareg.newNameLabel'), (name) => {
          try {
            const result = Reg.rename(selectedPath + '/' + selectedValue, name, { actor: SELF });
            selectedValue = name;
            refresh().then(() => setStatus(_t('apps.novareg.statusRenamedTo', { path: result.path })));
          } catch (err) { setStatus(errorMessage(err)); }
        });
        return;
      }
      openPromptDialog(_t('apps.novareg.renameKeyTitle', { path: selectedPath }), _t('apps.novareg.newNameLabel'), (name) => {
        try {
          const result = Reg.rename(selectedPath, name, { actor: SELF });
          selectedPath = result.path;
          delete expanded[selectedPath];
          refresh().then(() => setStatus(_t('apps.novareg.statusRenamedKeyTo', { path: result.path })));
        } catch (err) { setStatus(errorMessage(err)); }
      });
    }, { signal: ac.signal });

    copyPathBtn.addEventListener('click', async () => {
      const path = selectedPath + (selectedValue ? '/' + selectedValue : '');
      try {
        await navigator.clipboard.writeText(path);
        setStatus(_t('apps.novareg.statusCopied', { path }));
      } catch (err) { setStatus(_t('apps.novareg.statusClipboardUnavailable', { message: errorMessage(err) })); }
    }, { signal: ac.signal });

    deleteBtn.addEventListener('click', async () => {
      if (selectedValue) {
        const valuePath = selectedPath + '/' + selectedValue;
        if (!(await confirmDialog(_t('apps.novareg.confirmDeleteValue', { name: selectedValue }), _t('apps.novareg.deleteBtn')))) return;
        try {
          Reg.remove(valuePath, { recursive: false, actor: SELF });
          selectedValue = null;
          refresh().then(() => setStatus(_t('apps.novareg.statusDeleted', { path: valuePath })));
        } catch (err) { setStatus(errorMessage(err)); }
        return;
      }
      if (HIVES.includes(selectedPath)) { setStatus(_t('apps.novareg.statusCannotDeleteHive')); return; }
      if (!(await confirmDialog(_t('apps.novareg.confirmDeleteKey', { path: selectedPath }), _t('apps.novareg.deleteBtn')))) return;
      try {
        Reg.remove(selectedPath, { recursive: true, actor: SELF });
        const parent = keyOf(selectedPath);
        selectedPath = parent || selectedPath.split('/')[0];
        selectedValue = null;
        refresh().then(() => setStatus(_t('apps.novareg.statusDeletedKey', { path: selectedPath })));
      } catch (err) { setStatus(errorMessage(err)); }
    }, { signal: ac.signal });

    favBtn.addEventListener('click', () => {
      if (isFavorite(selectedPath)) removeFavorite(selectedPath);
      else pushFavorite(selectedPath);
      renderTree();
      setStatus(isFavorite(selectedPath) ? _t('apps.novareg.statusFavorited', { path: selectedPath }) : _t('apps.novareg.statusRemovedFavorite', { path: selectedPath }));
    }, { signal: ac.signal });

    // Favorites + Snapshots dropdowns share a tiny popover helper.
    // A kit popover anchored to its button; the kit closes it on an
    // outside click, Escape or scroll.
    let popoverSeq = 0;
    function openPopover(anchor, build) {
      const sameOpen = activePopover?.getAttribute('for') === anchor.id;
      prepareTransient();
      if (sameOpen) return null;
      anchor.id ||= 'novareg-popover-' + (++popoverSeq);
      const pop = el('nova-popover', { for: anchor.id, placement: 'bottom-start' });
      const list = el('nova-list');
      build(list, pop);
      pop.appendChild(list);
      content.appendChild(pop);
      trackTransient(anchor, pop);
      pop.show();
      return pop;
    }

    function popoverItem(pop, label, onClick, danger) {
      const item = el('nova-list-item', danger ? { className: 'novareg-danger' } : {}, label);
      item.addEventListener('click', () => { dismissTransient(activePopover); onClick(); }, { signal: ac.signal });
      pop.appendChild(item);
      return item;
    }

    function renderFavoritesMenu() { /* rebuilt on open */ }
    favoritesListBtn.addEventListener('click', () => {
      openPopover(favoritesListBtn, (pop) => {
        if (!favorites.length) pop.appendChild(el('div', { className: 'nova-caption novareg-note' }, _t('apps.novareg.noFavorites')));
        for (const fav of favorites.slice().reverse()) {
          popoverItem(pop, '★ ' + fav.path, () => {
            jumpInput.value = fav.path;
            jump();
          });
        }
        if (favorites.some((f) => f.path === selectedPath)) {
          popoverItem(pop, _t('apps.novareg.removeCurrentFavorite'), () => { removeFavorite(selectedPath); renderTree(); }, true);
        }
      });
    }, { signal: ac.signal });

    snapBtn.addEventListener('click', () => {
      const hive = selectedPath.split('/')[0];
      openPopover(snapBtn, (list, pop) => {
        popoverItem(list, _t('apps.novareg.takeSnapshotOf', { hive }), () => {
          openPromptDialog(_t('apps.novareg.snapshotTitle', { hive }), _t('apps.novareg.snapshotLabelOptional'), (label) => {
            try {
              const snap = Reg.saveSnapshot(hive, label, { actor: SELF });
              setStatus(_t('apps.novareg.snapshotSaved', { id: snap.id, hive }));
            } catch (err) { setStatus(errorMessage(err)); }
          });
        });
        let snaps = [];
        try { snaps = Reg.snapshots(hive); } catch (_) { /* ignore */ }
        if (!snaps.length) list.appendChild(el('div', { className: 'nova-caption novareg-note' }, _t('apps.novareg.noSnapshotsOf', { hive })));
        for (const snap of snaps.slice().reverse()) {
          const row = el('nova-list-item', { className: 'novareg-snapshot' });
          const label = el('span', { className: 'novareg-ellipsis' }, snap.label + ' · ' + new Date(snap.ts).toLocaleString() + ' · ' + Math.round(snap.bytes / 1024) + ' KB');
          const restoreB = el('nova-button', {}, _t('apps.novareg.restoreBtn'));
          const delB = el('nova-button', { 'aria-label': _t('common.delete'), title: _t('common.delete') });
          delB.innerHTML = svgIcon('x', 14);
          restoreB.addEventListener('click', async () => {
            dismissTransient(pop);
            if (!(await confirmDialog(_t('apps.novareg.confirmRestore', { hive, label: snap.label }), _t('apps.novareg.restoreBtn')))) return;
            try {
              Reg.restoreSnapshot(hive, snap.id, { actor: SELF });
              refresh().then(() => setStatus(_t('apps.novareg.statusRestoredFrom', { hive, label: snap.label })));
            } catch (err) { setStatus(errorMessage(err)); }
          }, { signal: ac.signal });
          delB.addEventListener('click', () => {
            dismissTransient(pop);
            try { Reg.deleteSnapshot(hive, snap.id); setStatus(_t('apps.novareg.snapshotDeleted')); }
            catch (err) { setStatus(errorMessage(err)); }
          }, { signal: ac.signal });
          row.append(label, createEl('nova-spacer'), restoreB, delB);
          list.appendChild(row);
        }
      });
    }, { signal: ac.signal });

    // ── audit panel ────────────────────────────────────────────────────
    function renderAudit() {
      let entries = [];
      try { entries = Reg.audit(150); } catch (_) { /* ignore */ }
      auditTable.items = entries.map((entry) => ({
        ts: new Date(entry.ts).toLocaleTimeString(),
        actor: entry.actor,
        action: entry.action,
        path: entry.path,
        before: entry.before === null ? '—' : String(entry.before ?? ''),
        after: entry.after === null ? '—' : String(entry.after ?? ''),
      }));
      auditTable.hidden = !entries.length;
      auditEmpty.hidden = entries.length > 0;
    }
    const auditEmpty = el('nova-empty-state', { heading: _t('apps.novareg.noWrites') });
    auditPane.appendChild(auditEmpty);
    auditRefreshBtn.addEventListener('click', renderAudit, { signal: ac.signal });
    auditBtn.addEventListener('click', () => {
      auditVisible = !auditVisible;
      auditPane.hidden = !auditVisible;
      auditBtn.setAttribute('aria-pressed', String(auditVisible));
      if (auditVisible) renderAudit();
    }, { signal: ac.signal });

    // ── find (Ctrl+F) ──────────────────────────────────────────────────
    function searchTree(rootPath, query, opts) {
      const results = [];
      const q = query.toLowerCase();
      const visit = (path, node) => {
        if (results.length >= 200 || !node) return;
        if (opts.keys && nodeLabel(path).toLowerCase().includes(q)) results.push({ path, kind: 'key' });
        for (const [name, entry] of Object.entries(node.values || {})) {
          if (results.length >= 200) return;
          const displayName = name === DEFAULT_NAME ? '(Default)' : name;
          if (opts.valueNames && displayName.toLowerCase().includes(q)) {
            results.push({ path: path + '/' + name, kind: 'value name' });
          }
          if (opts.data) {
            let text;
            try { text = typeof entry.data === 'string' ? entry.data : JSON.stringify(entry.data); } catch (_) { text = ''; }
            if (text && text.toLowerCase().includes(q)) results.push({ path: path + '/' + name, kind: 'data' });
          }
        }
        for (const [name, child] of Object.entries(node.keys || {})) visit(path + '/' + name, child);
      };
      try { visit(rootPath, Reg.export(rootPath)); } catch (_) { /* unreadable subtree — skip */ }
      return results;
    }

    function openFindDialog() {
      const { box } = dialogShell(_t('apps.novareg.findTitle'));
      const query = el('nova-text-field', {
        placeholder: _t('apps.novareg.searchPlaceholder'),
        'aria-label': _t('apps.novareg.findTitle'),
        type: 'search',
      });
      const scopeRow = el('nova-hstack', { wrap: 'nowrap', gap: '12' });
      const scopeSel = el('nova-select', { 'aria-label': _t('apps.novareg.findScopeCurrent') });
      for (const opt of ['Current key subtree', 'All hives']) {
        scopeSel.appendChild(el('option', {
          value: opt,
          textContent: opt === 'All hives' ? _t('apps.novareg.findScopeAll') : _t('apps.novareg.findScopeCurrent'),
        }));
      }
      const keysC = el('nova-checkbox', { checked: true }, _t('apps.novareg.findKeys'));
      const namesC = el('nova-checkbox', { checked: true }, _t('apps.novareg.findValueNames'));
      const dataC = el('nova-checkbox', { checked: true }, _t('apps.novareg.dataLabel'));
      scopeRow.append(scopeSel, keysC, namesC, dataC);
      const resultsBox = el('nova-scroll', { className: 'novareg-results', axis: 'vertical', 'max-height': '14rem' });
      const results = el('nova-list', { 'aria-label': _t('apps.novareg.findTitle') });
      resultsBox.appendChild(results);
      const info = el('div', { className: 'nova-caption novareg-info-line', role: 'status' });
      const search = () => {
        const q = query.value.trim();
        results.replaceChildren();
        if (!q) { info.textContent = _t('apps.novareg.typeSearchText'); return; }
        const opts = { keys: keysC.checked, valueNames: namesC.checked, data: dataC.checked };
        const scopes = scopeSel.value === 'All hives' ? HIVES : [selectedPath];
        let found = [];
        for (const scope of scopes) found = found.concat(searchTree(scope, q, opts));
        info.textContent = found.length ? _t('apps.novareg.matchCount', { count: found.length }) + (found.length >= 200 ? _t('apps.novareg.matchesCapped') : '') : _t('apps.novareg.noMatches');
        for (const result of found) {
          const row = el('nova-list-item', { className: 'novareg-result', value: result.path });
          row.appendChild(el('span', { className: 'nova-caption novareg-kind' }, result.kind));
          row.appendChild(el('span', { className: 'novareg-mono novareg-ellipsis' }, result.path));
          const keyPath = result.kind === 'key' ? result.path : keyOf(result.path);
          const finfo = infoOf(keyPath);
          row.title = finfo ? finfo.label + (finfo.description ? ' — ' + finfo.description : '') : keyPath;
          row.addEventListener('click', () => {
            closeDialog();
            jumpInput.value = result.kind === 'key' ? result.path : keyOf(result.path);
            jump();
            if (result.kind !== 'key') {
              selectedValue = result.path.split('/').pop();
              refreshValues();
            }
          }, { signal: ac.signal });
          results.appendChild(row);
        }
      };
      query.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); }, { signal: ac.signal });
      [keysC, namesC, dataC, scopeSel].forEach((n) => n.addEventListener('change', search, { signal: ac.signal }));
      const runBtn = el('nova-button', { variant: 'primary' }, _t('apps.novareg.searchBtn'));
      runBtn.addEventListener('click', search, { signal: ac.signal });
      const runRow = el('nova-hstack', { wrap: 'nowrap' });
      runRow.appendChild(runBtn);
      box.append(query, scopeRow, runRow, resultsBox, info);
      query.focus();
    }
    findBtn.addEventListener('click', () => openFindDialog(), { signal: ac.signal });
    content.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openFindDialog();
      } else if (e.key === 'F2' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        renameBtn.click();
      }
    }, { signal: ac.signal });

    // ── permissions dialog (engine ACLs) ───────────────────────────────
    permBtn.addEventListener('click', () => {
      if (HIVES.includes(selectedPath)) { setStatus(_t('apps.novareg.statusAclHiveRoot')); return; }
      const { box } = dialogShell(_t('apps.novareg.permissionsTitle', { path: selectedPath }));

      let effective = null;
      try { effective = Reg.effectiveAcl(selectedPath); } catch (_) { /* ignore */ }
      const effWrap = el('nova-vstack', { className: 'novareg-ellipsis', gap: '2' });
      effWrap.appendChild(el('strong', {}, _t('apps.novareg.aclEffectiveTitle')));
      if (effective && effective.entries.length) {
        if (effective.owner) effWrap.appendChild(el('div', { className: 'nova-caption' }, _t('apps.novareg.aclOwner', { owner: effective.owner })));
        for (const entry of effective.entries) {
          effWrap.appendChild(el('div', { className: 'nova-caption novareg-ellipsis' }, entry.id + ' → ' + (entry.rights.join(', ') || _t('apps.novareg.aclNoRights'))));
        }
      } else {
        effWrap.appendChild(el('div', { className: 'nova-caption' }, _t('apps.novareg.aclNoAcl')));
      }

      const current = Reg.getAcl(selectedPath);
      const ownerField = el('nova-field', { label: _t('apps.novareg.aclOwnerPlaceholder') });
      const ownerInput = el('nova-text-field', { value: current?.owner || '' });
      ownerField.appendChild(ownerInput);
      const rowsWrap = el('nova-vstack', { className: 'novareg-rows', gap: '6', 'max-height': '10rem' });
      const entryRows = [];

      function addEntryRow(entry) {
        const row = el('nova-hstack', { wrap: 'nowrap', gap: '6' });
        const idField = el('nova-field', { label: _t('apps.novareg.aclIdPlaceholder'), expand: true });
        const id = el('nova-text-field', { value: entry?.id || '' });
        idField.appendChild(id);
        const read = el('nova-checkbox', { checked: !!entry?.rights?.includes('read'), 'aria-label': _t('apps.novareg.aclRead') }, 'R');
        const write = el('nova-checkbox', { checked: !!entry?.rights?.includes('write'), 'aria-label': _t('apps.novareg.aclWrite') }, 'W');
        const inherit = el('nova-checkbox', { checked: entry ? entry.inherit !== false : true }, _t('apps.novareg.aclInherit'));
        const del = el('nova-button', { 'aria-label': _t('common.delete'), title: _t('common.delete') });
        del.innerHTML = svgIcon('x', 14);
        row.append(idField, read, write, inherit, del);
        const record = { id, read, write, inherit, row };
        del.addEventListener('click', () => { row.remove(); entryRows.splice(entryRows.indexOf(record), 1); }, { signal: ac.signal });
        rowsWrap.appendChild(row);
        entryRows.push(record);
      }
      for (const entry of current?.entries || []) addEntryRow(entry);

      const addRowBtn = el('nova-button', {}, _t('apps.novareg.addEntryBtn'));
      addRowBtn.addEventListener('click', () => addEntryRow(null), { signal: ac.signal });
      const addRow = el('nova-hstack', { wrap: 'nowrap' });
      addRow.appendChild(addRowBtn);
      const errorLine = el('div', { className: 'nova-caption novareg-error', role: 'alert' });
      const clearBtn = el('nova-button', {}, _t('apps.novareg.clearAclBtn'));
      const { row: btnRow, save } = closeButtonRow(box);
      btnRow.prepend(clearBtn, createEl('nova-spacer'));
      clearBtn.addEventListener('click', () => {
        try {
          Reg.setAcl(selectedPath, null, { actor: SELF });
          closeDialog();
          refresh().then(() => setStatus(_t('apps.novareg.statusAclCleared', { path: selectedPath })));
        } catch (err) { errorLine.textContent = errorMessage(err); }
      }, { signal: ac.signal });
      save.addEventListener('click', () => {
        const entries = entryRows.map((record) => {
          const rights = [];
          if (record.read.checked) rights.push('read');
          if (record.write.checked) rights.push('write');
          return { id: record.id.value.trim(), rights, inherit: record.inherit.checked };
        }).filter((entry) => entry.id);
        try {
          Reg.setAcl(selectedPath, { owner: ownerInput.value.trim() || null, entries }, { actor: SELF });
          closeDialog();
          refresh().then(() => setStatus(_t('apps.novareg.statusAclSaved', { path: selectedPath, count: entries.length })));
        } catch (err) { errorLine.textContent = errorMessage(err); }
      }, { signal: ac.signal });

      box.append(effWrap, ownerField, rowsWrap, addRow, errorLine, btnRow);
    }, { signal: ac.signal });

    // ── export / import (JSON or .nvreg text via window.NovaRegFile) ───
    exportBtn.addEventListener('click', async () => {
      try {
        const useText = typeof window.NovaRegFile === 'object' && window.NovaRegFile;
        const data = Reg.export(selectedPath);
        let ext;
        let text;
        if (useText) {
          text = window.NovaRegFile.stringify(selectedPath, data);
          ext = 'nvreg';
        } else {
          text = JSON.stringify(data, null, 2);
          ext = 'json';
        }
        const destination = await SystemDialogs.saveContent({
          title: _t('apps.novareg.exportBtn'),
          suggestedName: 'nova-registry-' + selectedPath.replace(/[\\/]/g, '-') + '.' + ext,
          accept: `.${ext}`,
        }, text);
        if (destination) {
          setStatus(useText ? _t('apps.novareg.exportedNvreg', { path: selectedPath }) : _t('apps.novareg.exportedJson', { path: selectedPath }));
        }
      } catch (err) { setStatus(errorMessage(err)); }
    }, { signal: ac.signal });

    importBtn.addEventListener('click', async () => {
      let file;
      try {
        file = await SystemDialogs.open({
          title: _t('apps.novareg.importDialogTitle'),
          accept: '.json,.nvreg,application/json,text/plain',
        });
      } catch (err) {
        setStatus(_t('apps.novareg.statusImportFailed', { message: errorMessage(err) }));
        return;
      }
      if (!file) return;
      try {
        const text = typeof file.content === 'string' ? file.content : file.content.toString('utf8');
        const isNvreg = /\.nvreg$/i.test(file.name) || (!text.trim().startsWith('{') && typeof window.NovaRegFile === 'object');
        let data;
        if (isNvreg && window.NovaRegFile) data = window.NovaRegFile.parse(text).tree;
        else data = JSON.parse(text);
        try { Reg.saveSnapshot(selectedPath.split('/')[0], 'before-import', { actor: SELF }); } catch (_) {}
        const result = Reg.import(selectedPath, data, { actor: SELF });
        expanded[selectedPath] = true;
        refresh().then(() => setStatus(_t('apps.novareg.statusImported', { count: result.merged, path: selectedPath })));
      } catch (err) { setStatus(_t('apps.novareg.statusImportFailed', { message: errorMessage(err) })); }
    }, { signal: ac.signal });

    if (options?.importFile) {
      const file = options.importFile;
      refresh().then(async () => {
        try {
          const text = typeof file.content === 'string' ? file.content : file.content.toString('utf8');
          const parsed = window.NovaRegFile.parse(text);
          const targetPath = parsed.root;
          const segments = typeof targetPath === 'string' ? targetPath.split('/') : [];
          if (!segments.length || !HIVES.includes(segments[0]) ||
              segments.some((part) => !part || part === '.' || part === '..')) {
            throw new Error('The registry file does not declare a valid root path.');
          }
          const prompt = `${_t('apps.novareg.importDialogTitle')}\n${file.name}\n${targetPath}`;
          if (!(await confirmDialog(prompt, _t('apps.novareg.importBtn')))) return;
          try { Reg.saveSnapshot(segments[0], 'before-import', { actor: SELF }); } catch (_) {}
          const result = Reg.import(targetPath, parsed.tree, { actor: SELF });
          selectedPath = targetPath;
          selectedValue = null;
          expanded[targetPath] = true;
          refresh().then(() => setStatus(_t('apps.novareg.statusImported', {
            count: result.merged,
            path: targetPath,
          })));
        } catch (err) {
          setStatus(_t('apps.novareg.statusImportFailed', { message: errorMessage(err) }));
        }
      }).catch((err) => setStatus(_t('apps.novareg.statusImportFailed', { message: errorMessage(err) })));
    }

    // Live refresh — one debounced listener on the registry change event.
    let refreshTimer = null;
    OS.events.on('nova:reg:changed', () => {
      inventoryCache = null; // HKNA app display names may have changed
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { refresh(); }, 120);
    });
    state.cleanups.push(() => ac.abort());

    // Live language switching: re-render the tree/values/audit so the
    // friendly-name layer (resolved through _t() at render time) follows a
    // languageChanged event. Guarded so multiple NovaReg windows register
    // exactly one listener.
    if (!window.__novaregLocaleWired && OS.events?.on) {
      window.__novaregLocaleWired = true;
      OS.events.on('languageChanged', () => {
        try {
          window.NovaI18n?.applyStaticDom?.(document);
          refresh();
        } catch (e) { console.warn('[NovaReg] Language change re-render failed:', e); }
      });
    }

    // ── dialogs (value editor + prompt) ────────────────────────────────
    function dialogShell(titleText) {
      prepareTransient();
      const modal = el('nova-modal', { heading: titleText });
      const box = el('nova-vstack', { className: 'novareg-dialog', gap: '8' });
      modal.appendChild(box);
      modal.addEventListener('close', closeDialog, { signal: ac.signal });
      activeDialog = modal;
      content.appendChild(modal);
      modal.open = true;
      return { box };
    }

    function closeButtonRow(box, onCancel) {
      const row = el('nova-hstack', { wrap: 'nowrap', gap: '8', justify: 'end' });
      const cancel = el('nova-button', {}, _t('common.cancel'));
      const save = el('nova-button', { variant: 'primary' }, _t('common.save'));
      cancel.addEventListener('click', () => { closeDialog(); onCancel && onCancel(); }, { signal: ac.signal });
      row.append(cancel, save);
      return { row, save };
    }

    // A yes/no question in the kit dialog; closing it any other way is "no".
    function confirmDialog(message, confirmLabel) {
      return new Promise((resolve) => {
        const { box } = dialogShell(_t('common.confirm'));
        const finish = (yes) => { closeDialog(); resolve(yes); };
        const row = el('nova-hstack', { wrap: 'nowrap', gap: '8', justify: 'end' });
        const no = el('nova-button', {}, _t('common.cancel'));
        const yes = el('nova-button', { variant: 'danger' }, confirmLabel);
        no.addEventListener('click', () => finish(false), { signal: ac.signal });
        yes.addEventListener('click', () => finish(true), { signal: ac.signal });
        row.append(no, yes);
        box.append(el('p', { className: 'novareg-confirm-text' }, message), row);
      });
    }

    function openPromptDialog(titleText, labelText, onSubmit) {
      const { box } = dialogShell(titleText);
      const input = el('nova-text-field', {
        className: 'novareg-mono',
        placeholder: _t('apps.novareg.namePlaceholder'),
        autocomplete: 'off',
        spellcheck: 'false',
      });
      const field = el('nova-field', { label: labelText });
      field.appendChild(input);
      box.append(field);
      const { row, save } = closeButtonRow(box);
      box.appendChild(row);
      const submit = () => {
        const name = input.value.trim();
        if (!name || /[\/\\]/.test(name) || name === '.' || name === '..') {
          field.setAttribute('error', _t('apps.novareg.invalidValueName'));
          return;
        }
        closeDialog();
        onSubmit(name);
      };
      save.addEventListener('click', submit, { signal: ac.signal });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); }, { signal: ac.signal });
      input.focus();
    }

    function coerceForType(type, rawText) {
      switch (type) {
        case 'REG_SZ': case 'REG_EXPAND_SZ': return rawText;
        case 'REG_BOOL': return rawText === 'true';
        case 'REG_DWORD': case 'REG_QWORD': {
          const text = rawText.trim();
          const value = dwordRadix === 16 && /^[0-9a-fA-F]+$/.test(text) ? parseInt(text, 16) : Number(text);
          if (!Number.isFinite(value)) throw new Error(_t('apps.novareg.errNotANumber'));
          return value;
        }
        case 'REG_MULTI_SZ': return rawText.split('\n').filter((line, index, all) => !(line === '' && index === all.length - 1));
        case 'REG_JSON': return JSON.parse(rawText);
        case 'REG_BINARY': return rawText.replace(/\s+/g, '');
        default: return rawText;
      }
    }

    function openValueEditor(name, entry, isDefaultRow) {
      const isNew = !name;
      const title = isNew ? _t('apps.novareg.newValueTitle', { path: selectedPath }) : _t('apps.novareg.editValueTitle', { path: selectedPath + '/' + name });
      const { box } = dialogShell(title);

      const nameInput = el('nova-text-field', {
        className: 'novareg-mono',
        value: name === DEFAULT_NAME ? '' : (name || ''),
        disabled: !isNew,
        autocomplete: 'off',
        spellcheck: 'false',
      });
      if (isDefaultRow) nameInput.value = DEFAULT_NAME;
      const nameField = el('nova-field', { label: isDefaultRow ? _t('apps.novareg.nameDefaultLabel') : _t('apps.novareg.nameLabel') });
      nameField.appendChild(nameInput);

      const typeSelect = el('nova-select', {});
      for (const t of TYPES) typeSelect.appendChild(el('option', { value: t, textContent: t }));
      const typeField = el('nova-field', { label: _t('apps.novareg.typeLabel') });
      typeField.appendChild(typeSelect);
      const dataInput = createEl('textarea', { className: 'nova-textarea novareg-data novareg-mono', spellcheck: 'false' });
      const dataField = el('nova-field', { label: _t('apps.novareg.dataLabel') });
      const boolWrap = el('nova-select', {});
      for (const b of ['false', 'true']) boolWrap.appendChild(el('option', { value: b, textContent: b }));

      // Radix toggle for DWORD/QWORD (regedit shows hex by default).
      const radixWrap = el('nova-hstack', { wrap: 'nowrap', gap: '8', hidden: true });
      const radix = el('nova-segmented', { 'aria-label': _t('apps.novareg.inputRadix') });
      radix.append(el('nova-segment', { value: 'dec' }, 'dec'), el('nova-segment', { value: 'hex' }, 'hex'));
      radixWrap.append(el('span', { className: 'nova-caption' }, _t('apps.novareg.inputRadix')), radix);
      radix.addEventListener('change', () => {
        // Read the value in the radix it was typed in before switching.
        const current = coerceForType(typeSelect.value, dataInput.value);
        dwordRadix = radix.value === 'hex' ? 16 : 10;
        if (Number.isFinite(current)) dataInput.value = dwordRadix === 16 ? current.toString(16) : String(current);
      }, { signal: ac.signal });

      // REG_MULTI_SZ: one string per line.
      const multiHint = el('div', { className: 'nova-caption', hidden: true }, _t('apps.novareg.oneStringPerLine'));
      // REG_EXPAND_SZ: live expanded preview.
      const expandHint = el('div', { className: 'nova-caption novareg-preview', hidden: true });
      const updateExpandHint = () => {
        expandHint.hidden = typeSelect.value !== 'REG_EXPAND_SZ';
        if (expandHint.hidden) return;
        let expandedText;
        try { expandedText = Reg.expand(dataInput.value); } catch (_) { expandedText = dataInput.value; }
        expandHint.textContent = _t('apps.novareg.expandedPreview', { text: expandedText });
      };
      dataInput.addEventListener('input', () => { updateExpandHint(); }, { signal: ac.signal });

      // REG_BINARY: hex grid viewer + hex edit mode.
      const binWrap = el('nova-vstack', { gap: '4', hidden: true });
      const hexGrid = createEl('pre', { className: 'novareg-hex novareg-mono' });
      const binEditBtn = el('nova-button', {}, _t('apps.novareg.editAsHex'));
      binEditBtn.addEventListener('click', async () => {
        let hexOnly;
        try {
          const bytes = b64ToBytes(dataInput.value.trim() || '');
          hexOnly = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join(' ');
        } catch (err) {
          dataField.setAttribute('error', _t('apps.novareg.hexParseFailed', { message: errorMessage(err) }));
          return;
        }
        // The kit prompt when the page has the kit's helpers, the browser's otherwise.
        const kit = options.novaLibraries ? await options.novaLibraries.import('os.nova-ui').catch(() => null) : null;
        const prompt = kit?.NovaUI?.createNovaPrompt;
        const edited = typeof prompt === 'function'
          ? await prompt({ heading: _t('apps.novareg.editAsHex'), label: _t('apps.novareg.hexBytesPrompt'), initialValue: hexOnly, confirmLabel: _t('common.save') })
          : window.prompt(_t('apps.novareg.hexBytesPrompt'), hexOnly);
        if (edited !== null) dataInput.value = parseHexToB64(edited);
        paintBinary();
      }, { signal: ac.signal });
      function paintBinary() {
        try {
          const bytes = b64ToBytes(dataInput.value.trim() || '');
          hexGrid.textContent = bytes.length ? toHexGrid(bytes) : _t('apps.novareg.binaryEmpty');
        } catch (_) { hexGrid.textContent = _t('apps.novareg.invalidBase64'); }
      }
      dataInput.addEventListener('input', () => { if (typeSelect.value === 'REG_BINARY') paintBinary(); }, { signal: ac.signal });
      binWrap.append(hexGrid, binEditBtn);

      function syncEditorForType(type) {
        dataInput.hidden = type === 'REG_BOOL';
        boolWrap.hidden = type !== 'REG_BOOL';
        radixWrap.hidden = !(type === 'REG_DWORD' || type === 'REG_QWORD');
        multiHint.hidden = type !== 'REG_MULTI_SZ';
        binWrap.hidden = type !== 'REG_BINARY';
        dataField.setAttribute('label', type === 'REG_JSON' ? _t('apps.novareg.dataJson')
          : type === 'REG_BINARY' ? _t('apps.novareg.dataBase64')
          : type === 'REG_MULTI_SZ' ? _t('apps.novareg.dataOnePerLine')
          : _t('apps.novareg.dataLabel'));
        if (type === 'REG_BINARY') paintBinary();
        updateExpandHint();
      }
      typeSelect.addEventListener('change', () => syncEditorForType(typeSelect.value), { signal: ac.signal });

      if (entry) {
        typeSelect.value = entry.type;
        if (entry.type === 'REG_BOOL') boolWrap.value = entry.data ? 'true' : 'false';
        else if (entry.type === 'REG_JSON') dataInput.value = JSON.stringify(entry.data, null, 2);
        else if (entry.type === 'REG_MULTI_SZ') dataInput.value = (entry.data || []).join('\n');
        else if (entry.type === 'REG_DWORD' || entry.type === 'REG_QWORD') {
          dwordRadix = 16;
          dataInput.value = Number(entry.data).toString(16);
        }
        else dataInput.value = String(entry.data);
      } else {
        typeSelect.value = 'REG_SZ';
      }
      radix.value = dwordRadix === 16 ? 'hex' : 'dec';
      syncEditorForType(typeSelect.value);

      box.append(nameField, typeField, dataField, boolWrap, radixWrap, multiHint, expandHint, binWrap);
      dataField.append(dataInput);

      const { row, save } = closeButtonRow(box);
      box.appendChild(row);
      save.addEventListener('click', () => {
        let valueName = (nameInput.value || '').trim();
        if (isDefaultRow && !valueName) valueName = DEFAULT_NAME;
        if (!valueName || /[\/\\]/.test(valueName) || valueName === '.' || valueName === '..') {
          nameField.setAttribute('error', _t('apps.novareg.invalidValueName')); return;
        }
        nameField.removeAttribute('error');
        let value;
        try {
          value = typeSelect.value === 'REG_BOOL' ? (boolWrap.value === 'true') : coerceForType(typeSelect.value, dataInput.value);
        } catch (err) {
          dataField.setAttribute('error', _t('apps.novareg.invalidDataFor', { type: typeSelect.value, message: errorMessage(err) })); return;
        }
        dataField.removeAttribute('error');
        try {
          Reg.set(selectedPath + '/' + valueName, value, { type: typeSelect.value, actor: SELF });
          // Live-apply mapped shell keys exactly like the sandbox handler
          // does for nova:reg:set — the settings:changed fan-out repaints
          // wallpaper/theme/accent/pins immediately.
          const settingsKey = Reg.SETTINGS_PATH_TO_KEY && Reg.SETTINGS_PATH_TO_KEY[selectedPath + '/' + valueName];
          if (settingsKey && typeof OS.settings?.set === 'function') {
            try { OS.settings.set(settingsKey, value); } catch (_) { /* non-fatal */ }
          }
          closeDialog();
          selectedValue = valueName;
          refresh().then(() => setStatus(_t('apps.novareg.statusSavedValue', { path: selectedPath + '/' + valueName })));
        } catch (err) {
          dataField.setAttribute('error', errorMessage(err));
        }
      }, { signal: ac.signal });

      if (isNew) nameInput.focus(); else dataInput.focus();
    }

    // ── go ─────────────────────────────────────────────────────────────
    renderHistoryDatalist();
    refresh();
  },
});
