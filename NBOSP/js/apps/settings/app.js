(function () {
'use strict';
(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.settings',
  name: 'Settings',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  version: '3.0.2',
  description: 'System Settings',
  defaultSize: [700, 500],
  minSize: [500, 400],
  async init(content, state, options = {}) {

    const systemSettings = window.NovaByteSystem?.settings;
    if (!systemSettings) {
      console.error('[Settings] NovaByte System settings API is unavailable');
      content.textContent = _t('settings.shared.systemUnavailable');
      return;
    }

    // The kit's toggle rows come from the nova-ui library (the manifest
    // declares it in "uses"; window.NovaLibraries is defined by the
    // trusted host and the webview guest alike). The import resolves to
    // the module namespace — the helper object is its NovaUI export.
    // Without the library — bare guest HTML, test harnesses —
    // buildToggleRow falls back to the hand-built role=switch button.
    let NovaUI = null;
    try {
      ({ NovaUI } = await window.NovaLibraries.import('os.nova-ui'));
    } catch (error) {
      console.warn('[Settings] os.nova-ui unavailable; toggle rows fall back to hand-built switches', error);
    }

    // One row builder for the plain toggles. The developer-mode row stays
    // hand-built: its confirm dialog has to be able to leave the switch
    // unflipped, which a self-flipping kit switch can not express.
    function buildToggleRow({ rowClass, labelText, ariaLabel, checked, signal, onChange }) {
      if (NovaUI) {
        return NovaUI.createNovaToggle({ label: labelText, ariaLabel, checked, rowClass, signal, onChange });
      }
      const row = createEl('div', { className: rowClass });
      row.appendChild(createEl('span', { textContent: labelText }));
      const btn = createEl('button', {
        className: 'toggle' + (checked ? ' active' : ''),
        role: 'switch',
        'aria-checked': String(checked),
        'aria-label': ariaLabel
      });
      btn.addEventListener('click', () => {
        const next = !btn.classList.contains('active');
        btn.classList.toggle('active', next);
        btn.setAttribute('aria-checked', String(next));
        onChange(next);
      }, { signal });
      row.appendChild(btn);
      return row;
    }
    function renderSectionIcon(container, sectionId, icon, size) {
      if (sectionId !== 'vpn') {
        container.innerHTML = svgIcon(icon, size);
        return;
      }
      const image = createEl('img', {
        src: '/assets/vpn-icon.svg',
        width: String(size),
        height: String(size),
        alt: '',
        draggable: 'false',
      });
      image.style.cssText = 'display:inline-block;vertical-align:middle;object-fit:contain;pointer-events:none;';
      container.replaceChildren(image);
    }

    // Runtime guard — this app needs NovaByte's filesystem services
    if ((typeof process === 'undefined' || process.platform !== 'linux')
        && !window.AppDirs?.getAppDataPath('com.nbosp.settings', 'files')) {
      content.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;flex-direction:column;gap:12px;font-family:var(--font-ui,sans-serif);color:var(--text-muted,#888);';
      const iconEl = createEl('div', { style: 'font-size:32px', textContent: '\u26A0\uFE0F' });
      const msg = createEl('div', { style: 'font-size:14px;text-align:center' });
      msg.appendChild(createEl('b', { textContent: 'com.nbosp.settings' }));
      msg.appendChild(createEl('br'));
      msg.appendChild(document.createTextNode(_t('settings.shared.appDataMissing')));
      msg.appendChild(createEl('br'));
      msg.appendChild(document.createTextNode(_t('settings.shared.requiresNovaByte')));
      content.append(iconEl, msg);
      return;
    }

    // Sidebar sections
    const SECTIONS = [
      { id: 'appearance',      nameKey: 'settings.sidebar.appearance',     icon: 'image'         },
      { id: 'accessibility',   nameKey: 'settings.sidebar.accessibility',  icon: 'eye'           },
      { id: 'desktop',         nameKey: 'settings.sidebar.desktop',        icon: 'layers'        },
      { id: 'system',          nameKey: 'settings.sidebar.system',         icon: 'processor'     },
      { id: 'date-and-region', nameKey: 'settings.sidebar.dateAndRegion',  icon: 'calendar'      },
      { id: 'connectivity',    nameKey: 'settings.sidebar.connectivity',   icon: 'globe'         },
      { id: 'vpn',             nameKey: 'settings.sidebar.vpn',            icon: 'vpn'           },
      { id: 'storage',         nameKey: 'settings.sidebar.storage',        icon: 'database'      },
      { id: 'notifications',   nameKey: 'settings.sidebar.notifications',  icon: 'bell'          },
      { id: 'privacy',         nameKey: 'settings.sidebar.privacy',        icon: 'lock'          },
      { id: 'autofill',        nameKey: 'settings.sidebar.autofill',       icon: 'autofill'      },
      { id: 'root',            nameKey: 'settings.sidebar.root',           icon: 'shield'        },
      { id: 'default-apps',    nameKey: 'settings.sidebar.defaultApps',    icon: 'default-apps'  },
      { id: 'about',           nameKey: 'settings.sidebar.about',          icon: 'info'          }
    ];

    const THEMES      = ['nova-dark', 'nova-light', 'nord', 'dracula', 'catppuccin', 'tokyo-night', 'gruvbox'];
    const THEME_NAMES = ['Nova Dark', 'Nova Light', 'Nord', 'Dracula', 'Catppuccin', 'Tokyo Night', 'Gruvbox'];

    const ACCENT_COLORS = ['#58a6ff', '#3fb950', '#f85149', '#d29922', '#bc8cff', '#ff7b72', '#79c0ff', '#56d4dd'];

    const PRESET_WALLPAPERS = window.WallpaperService.getPresets();

    const TASKBAR_SIZES = [
      { value: 'compact', labelKey: 'settings.desktop.sizeCompact' },
      { value: 'normal',  labelKey: 'settings.desktop.sizeNormal' },
      { value: 'large',   labelKey: 'settings.desktop.sizeLarge' }
    ];

    const ICON_SIZES = [
      { value: 84,  labelKey: 'settings.desktop.sizeNormal' },
      { value: 108, labelKey: 'settings.desktop.sizeLarge' },
      { value: 132, labelKey: 'settings.desktop.sizeXLarge' }
    ];

    const KEYBOARD_LAYOUTS = [
      { code: 'us', label: 'English (US)' },
      { code: 'gb', label: 'English (UK)' },
      { code: 'ca', label: 'English (Canada)' },
      { code: 'au', label: 'English (Australia)' },
      { code: 'de', label: 'German' },
      { code: 'fr', label: 'French' },
      { code: 'be', label: 'Belgian' },
      { code: 'es', label: 'Spanish' },
      { code: 'it', label: 'Italian' },
      { code: 'pt', label: 'Portuguese' },
      { code: 'br', label: 'Portuguese (Brazil)' },
      { code: 'nl', label: 'Dutch' },
      { code: 'se', label: 'Swedish' },
      { code: 'no', label: 'Norwegian' },
      { code: 'dk', label: 'Danish' },
      { code: 'fi', label: 'Finnish' },
      { code: 'pl', label: 'Polish' },
      { code: 'tr', label: 'Turkish' },
      { code: 'ru', label: 'Russian' },
      { code: 'ua', label: 'Ukrainian' },
      { code: 'jp', label: 'Japanese' }
    ];

    const SHORTCUTS_LIST = [
      { action: 'Open File Manager', key: 'Win+E'        },
      { action: 'Open Terminal',     key: 'Win+T'        },
      { action: 'Open Launchpad',    key: 'Win+Space'    },
      { action: 'Lock Screen',       key: 'Win+L'        },
      { action: 'Show Desktop',      key: 'Win+D'        },
      { action: 'Switch Apps',       key: 'Alt+Tab'      },
      { action: 'Close Window',      key: 'Alt+F4'       },
      { action: 'Fullscreen',        key: 'F11'          },
      { action: 'Screenshot',        key: 'Print Screen' },
      { action: 'New Tab (Browser)', key: 'Ctrl+T'       },
      { action: 'Close Tab',         key: 'Ctrl+W'       },
      { action: 'Find in Page',      key: 'Ctrl+F'       },
      { action: 'Quick Commands',    key: 'Ctrl+K'       }
    ];

    function getThirdPartyHomeApp() {
      const activeHomeAppId = window.__NOVA_ACTIVE_HOME_APP_ID__;
      const homeAppId = typeof activeHomeAppId === 'string' && activeHomeAppId
        ? activeHomeAppId
        : typeof DefaultApps !== 'undefined' ? DefaultApps.getDefault('home') : null;
      if (!homeAppId || homeAppId === 'com.nbosp.launcher') return null;
      return {
        id: homeAppId,
        name: (typeof OS !== 'undefined' && OS.apps?.[homeAppId]?.name) || homeAppId
      };
    }

    function createThirdPartyLauncherNotice(homeApp) {
      const notice = createEl('div', {
        role: 'status',
        style: 'padding:10px 12px;margin:0 0 12px;background:var(--accent-muted,rgba(88,166,255,0.12));border:1px solid var(--accent);border-radius:8px;color:var(--text-primary);font-size:12px;'
      });
      notice.textContent = _t('settings.desktop.thirdPartyLauncherNotice', { app: homeApp.name });
      return notice;
    }

    function disableBundledLauncherControls(group, homeApp) {
      if (!homeApp) return;
      for (const control of group.querySelectorAll('button, input, select')) {
        control.disabled = true;
      }
      for (const row of group.querySelectorAll('.nook-row, .nook-toggle-row')) {
        row.style.opacity = '0.55';
      }
      group.setAttribute('aria-disabled', 'true');
      group.insertBefore(createThirdPartyLauncherNotice(homeApp), group.children[1] || null);
    }

    const PERM_LABELS = {
      'fs:access': 'Manage all files (special access)', 'fs:metadata': 'Read shared file metadata', 'fs:watch': 'File change alerts',
      'fs:read:images': 'Read shared images', 'fs:read:video': 'Read shared videos', 'fs:read:audio': 'Read shared audio',
      'net:internal': 'Internal network', 'net:external': 'Public internet', 'net:websocket': 'Public WebSocket',
      'clipboard:read': 'Read clipboard', 'clipboard:write': 'Write clipboard',
      'data:export': 'Export this app\u2019s data', 'data:backup': 'Back up and restore this app\u2019s data', 'secrets:store': 'Secure secrets storage',
      'mail:read': 'Read emails', 'mail:write': 'Compose emails', 'mail:send': 'Send emails', 'mail:delete': 'Delete emails',
      'calendar:read': 'Read calendar', 'calendar:write': 'Edit calendar', 'calendar:delete': 'Delete events',
      'contacts:read': 'Read contacts', 'contacts:write': 'Edit contacts',
      'device:camera': 'Camera', 'device:microphone': 'Microphone',
      'device:geolocation': 'Location', 'device:notifications': 'Notifications',
      'system:info': 'System info', 'system:settings': 'System settings', 'system:apps': 'Manage apps', 'system:app-launch': 'Launch apps',
      'apps:communicate': 'Communicate with other apps',
      'system:background': 'Background tasks', 'system:background:live': 'Keep running in background', 'system:autostart': 'Start at launch',
      'system:badge': 'Taskbar badge', 'system:schedule': 'Named alarms', 'system:share-target': 'Receive shared content',
      'push:receive': 'Push from its own server',
      'admin:apps': 'Manage apps (admin)', 'admin:system': 'System administration', 'admin:users': 'Manage users', 'admin:audit': 'Audit logs',
      // NBOSP 3.1 host services (fallback labels only — the authoritative
      // labels live in AppPermissionManager.PERMISSION_CATEGORIES).
      'fs:persist-handles': 'Remember picked files', 'fs:write:media': 'Save media to shared folders', 'fs:trash': 'Manage the Trash',
      'device:screen-capture': 'Screen capture', 'device:audio-loopback': 'System audio', 'device:geolocation:background': 'Background location',
      'system:tray': 'Tray icon', 'system:shortcuts:global': 'Global shortcuts', 'system:widgets': 'Desktop widgets',
      'system:background:task': 'Long background tasks', 'system:autofill': 'Autofill provider'
    };

    const RISK_COLOR = {
      low: 'var(--text-success)',
      medium: 'var(--text-warning)',
      high: 'var(--text-danger)',
      critical: 'var(--text-danger)',
    };
    const RISK_BG = {
      low: 'color-mix(in srgb,var(--text-success) 10%,transparent)',
      medium: 'color-mix(in srgb,var(--text-warning) 10%,transparent)',
      high: 'color-mix(in srgb,var(--text-danger) 10%,transparent)',
      critical: 'color-mix(in srgb,var(--text-danger) 10%,transparent)',
    };
    const RISK_BORDER = {
      low: 'color-mix(in srgb,var(--text-success) 40%,transparent)',
      medium: 'color-mix(in srgb,var(--text-warning) 40%,transparent)',
      high: 'color-mix(in srgb,var(--text-danger) 40%,transparent)',
      critical: 'color-mix(in srgb,var(--text-danger) 40%,transparent)',
    };

    // Region data — declared once here, not rebuilt on every render.
    // Previously these lived inside renderDateAndRegion(), so every visit
    // to that tab re-allocated ~200 region entries, ~200 currency mappings,
    // ~400 timezone strings, and ~200 region→timezone pairs.
    const REGIONS = [
      { code: 'fa-AF', name: '\u0627\u0641\u063A\u0627\u0646\u0633\u062A\u0627\u0646' },
      { code: 'sv-AX', name: '\u00C5land' },
      { code: 'sq-AL', name: 'Albania' },
      { code: 'fr-DZ', name: 'Alg\u00E9rie' },
      { code: 'pt-AO', name: 'Angola' },
      { code: 'en-AG', name: 'Antigua and Barbuda' },
      { code: 'es-AR', name: 'Argentina' },
      { code: 'hy-AM', name: 'Hayast\u00E1n' },
      { code: 'en-AU', name: 'Australia' },
      { code: 'de-AT', name: '\u00D6sterreich' },
      { code: 'az-AZ', name: 'Az\u0259rbaycan' },
      { code: 'en-BS', name: 'Bahamas' },
      { code: 'ar-BH', name: '\u0627\u0644\u0628\u062D\u0631\u064A\u0646' },
      { code: 'bn-BD', name: '\u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6' },
      { code: 'en-BB', name: 'Barbados' },
      { code: 'be-BY', name: '\u0411\u0435\u043B\u0430\u0440\u0443\u0441\u044C' },
      { code: 'fr-BE', name: 'Belgique' },
      { code: 'en-BZ', name: 'Belize' },
      { code: 'en-BM', name: 'Bermuda' },
      { code: 'dz-BT', name: '\u0F60\u0F56\u0FB2\u0F74\u0F42\u0F0B\u0F61\u0F74\u0F62' },
      { code: 'es-BO', name: 'Bolivia' },
      { code: 'bs-BA', name: 'Bosna i Hercegovina' },
      { code: 'tn-BW', name: 'Botswana' },
      { code: 'pt-BR', name: 'Brasil' },
      { code: 'ms-BN', name: 'Brunei' },
      { code: 'bg-BG', name: '\u0411\u044A\u043B\u0433\u0430\u0440\u0438\u044F' },
      { code: 'fr-BF', name: 'Burkina Faso' },
      { code: 'fr-BI', name: 'Burundi' },
      { code: 'pt-CV', name: 'Cabo Verde' },
      { code: 'km-KH', name: '\u1780\u1798\u17D2\u1796\u17BB\u1787\u17B6' },
      { code: 'fr-CM', name: 'Cameroun' },
      { code: 'fr-CA', name: 'Canada' },
      { code: 'en-KY', name: 'Cayman Islands' },
      { code: 'fr-CF', name: 'RCA' },
      { code: 'fr-TD', name: 'Tchad' },
      { code: 'es-CL', name: 'Chile' },
      { code: 'zh-CN', name: '\u4E2D\u56FD' },
      { code: 'es-CO', name: 'Colombia' },
      { code: 'fr-CG', name: 'Congo' },
      { code: 'es-CR', name: 'Costa Rica' },
      { code: 'fr-CI', name: 'C\u00F4te d\'Ivoire' },
      { code: 'hr-HR', name: 'Hrvatska' },
      { code: 'es-CU', name: 'Cuba' },
      { code: 'el-CY', name: '\u039A\u03CD\u03C0\u03C1\u03BF\u03C2' },
      { code: 'cs-CZ', name: '\u010Cesk\u00E1 republika' },
      { code: 'da-DK', name: 'Danmark' },
      { code: 'ar-DJ', name: '\u062C\u064A\u0628\u0648\u062A\u064A' },
      { code: 'en-DM', name: 'Dominica' },
      { code: 'es-DO', name: 'Rep\u00FAblica Dominicana' },
      { code: 'fr-CD', name: 'RDC' },
      { code: 'es-EC', name: 'Ecuador' },
      { code: 'ar-EG', name: '\u0645\u0635\u0631' },
      { code: 'es-SV', name: 'El Salvador' },
      { code: 'ti-ER', name: 'Eritrea' },
      { code: 'et-EE', name: 'Eesti' },
      { code: 'am-ET', name: '\u12A2\u1275\u12EE\u1335\u12EB' },
      { code: 'fo-FO', name: 'F\u00F8royar' },
      { code: 'fj-FJ', name: 'Fiji' },
      { code: 'fi-FI', name: 'Suomi' },
      { code: 'fr-FR', name: 'France' },
      { code: 'ty-PF', name: 'Polyn\u00E9sie fran\u00E7aise' },
      { code: 'fr-GA', name: 'Gabon' },
      { code: 'en-GM', name: 'Gambia' },
      { code: 'ka-GE', name: '\u10E1\u10D0\u10E5\u10D0\u10E0\u10D7\u10D5\u10D4\u10DA\u10DD' },
      { code: 'de-DE', name: 'Deutschland' },
      { code: 'en-GH', name: 'Ghana' },
      { code: 'el-GR', name: '\u0395\u03BB\u03BB\u03AC\u03B4\u03B1' },
      { code: 'kl-GL', name: 'Kalaallit Nunaat' },
      { code: 'en-GD', name: 'Grenada' },
      { code: 'es-GT', name: 'Guatemala' },
      { code: 'fr-GG', name: 'Guernesey' },
      { code: 'pt-GW', name: 'Guin\u00E9-Bissau' },
      { code: 'fr-GY', name: 'Guyane' },
      { code: 'es-HN', name: 'Honduras' },
      { code: 'zh-HK', name: '\u9999\u6E2F' },
      { code: 'hu-HU', name: 'Magyarorsz\u00E1g' },
      { code: 'is-IS', name: '\u00CDsland' },
      { code: 'hi-IN', name: '\u092D\u093E\u0930\u0924' },
      { code: 'id-ID', name: 'Indonesia' },
      { code: 'fa-IR', name: '\u0627\u06CC\u0631\u0627\u0646' },
      { code: 'ar-IQ', name: '\u0627\u0644\u0639\u0631\u0627\u0642' },
      { code: 'ga-IE', name: '\u00C9ire' },
      { code: 'gv-IM', name: 'Ellan Vannin' },
      { code: 'he-IL', name: '\u05D9\u05E9\u05E8\u05D0\u05DC' },
      { code: 'it-IT', name: 'Italia' },
      { code: 'en-JM', name: 'Jamaica' },
      { code: 'ja-JP', name: '\u65E5\u672C' },
      { code: 'fr-JE', name: 'Jersey' },
      { code: 'ar-JO', name: '\u0627\u0644\u0623\u0631\u062F\u0646' },
      { code: 'kk-KZ', name: '\u049A\u0430\u0437\u0430\u049B\u0441\u0442\u0430\u043D' },
      { code: 'sw-KE', name: 'Kenya' },
      { code: 'en-KI', name: 'Kiribati' },
      { code: 'ar-KW', name: '\u0627\u0644\u0643\u0648\u064A\u062A' },
      { code: 'ky-KG', name: '\u041A\u044B\u0440\u0433\u044B\u0437\u0441\u0442\u0430\u043D' },
      { code: 'lo-LA', name: '\u0E9B\u0EB0\u0E97\u0EB4\u0E94\u0EA5\u0EB2\u0EA7' },
      { code: 'lv-LV', name: 'Latvija' },
      { code: 'ar-LB', name: '\u0644\u0628\u0646\u0627\u0646' },
      { code: 'en-LR', name: 'Liberia' },
      { code: 'ar-LY', name: '\u0644\u064A\u0628\u064A\u0627' },
      { code: 'lt-LT', name: 'Lietuva' },
      { code: 'lb-LU', name: 'L\u00EBtzebuerg' },
      { code: 'zh-MO', name: '\u6FB3\u9580' },
      { code: 'mg-MG', name: 'Madagascar' },
      { code: 'en-MW', name: 'Malawi' },
      { code: 'ms-MY', name: 'Malaysia' },
      { code: 'dv-MV', name: '\u078B\u07A8\u0788\u07AC\u0780\u07A8\u0783\u07A7\u0787\u07B0\u0796\u07AC' },
      { code: 'fr-ML', name: 'Mali' },
      { code: 'mt-MT', name: 'Malta' },
      { code: 'en-MH', name: 'Marshall Islands' },
      { code: 'ar-MR', name: '\u0645\u0648\u0631\u064A\u062A\u0627\u0646\u064A\u0627' },
      { code: 'fr-MU', name: 'Maurice' },
      { code: 'es-MX', name: 'M\u00E9xico' },
      { code: 'en-FM', name: 'Micronesia' },
      { code: 'ru-MD', name: 'Moldova' },
      { code: 'mn-MN', name: '\u041C\u043E\u043D\u0433\u043E\u043B' },
      { code: 'ar-MA', name: '\u0627\u0644\u0645\u063A\u0631\u0628' },
      { code: 'pt-MZ', name: 'Mo\u00E7ambique' },
      { code: 'my-MM', name: '\u1019\u103C\u1014\u103A\u1019\u102C' },
      { code: 'af-NA', name: 'Afrika (Namibi\u00EB)' },
      { code: 'en-NR', name: 'Nauru' },
      { code: 'ne-NP', name: '\u0928\u0947\u092A\u093E\u0932' },
      { code: 'nl-NL', name: 'Nederland' },
      { code: 'fr-NC', name: 'Nouvelle-Cal\u00E9donie' },
      { code: 'mi-NZ', name: 'Aotearoa' },
      { code: 'es-NI', name: 'Nicaragua' },
      { code: 'fr-NE', name: 'Niger' },
      { code: 'en-NG', name: 'Nigeria' },
      { code: 'ko-KP', name: '\uC870\uC120\uBBFC\uC8FC\uC8FC\uC758\uC778\uBBFC\uACF5\uD654\uAD6D' },
      { code: 'mk-MK', name: '\u041C\u0430\u043A\u0435\u0434\u043E\u043D\u0438\u0458\u0430' },
      { code: 'nb-NO', name: 'Norge' },
      { code: 'ar-OM', name: '\u0639\u064F\u0645\u0627\u0646' },
      { code: 'ur-PK', name: '\u067E\u0627\u06A9\u0633\u062A\u0627\u0646' },
      { code: 'en-PW', name: 'Palau' },
      { code: 'ar-PS', name: '\u0641\u0644\u0633\u0637\u064A\u0646' },
      { code: 'es-PA', name: 'Panam\u00E1' },
      { code: 'en-PG', name: 'Papua New Guinea' },
      { code: 'gn-PY', name: 'Paragu\u00E1i' },
      { code: 'es-PE', name: 'Per\u00FA' },
      { code: 'fil-PH', name: 'Pilipinas' },
      { code: 'pl-PL', name: 'Polska' },
      { code: 'pt-PT', name: 'Portugal' },
      { code: 'es-PR', name: 'Puerto Rico' },
      { code: 'ar-QA', name: '\u0642\u0637\u0631' },
      { code: 'fr-RE', name: 'R\u00E9union' },
      { code: 'ro-RO', name: 'Rom\u00E2nia' },
      { code: 'ru-RU', name: '\u0420\u043E\u0441\u0441\u0438\u044F' },
      { code: 'fr-RW', name: 'Rwanda' },
      { code: 'en-KN', name: 'Saint Kitts and Nevis' },
      { code: 'en-LC', name: 'Saint Lucia' },
      { code: 'en-VC', name: 'Saint Vincent' },
      { code: 'sm-WS', name: 'S\u0101moa' },
      { code: 'pt-ST', name: 'S\u00E3o Tom\u00E9 e Pr\u00EDncipe' },
      { code: 'ar-SA', name: 'Arab Saudi' },
      { code: 'fr-SN', name: 'S\u00E9n\u00E9gal' },
      { code: 'sr-RS', name: '\u0421\u0440\u0431\u0438\u0458\u0430' },
      { code: 'fr-SC', name: 'Seychelles' },
      { code: 'en-SL', name: 'Sierra Leone' },
      { code: 'zh-SG', name: '\u65B0\u52A0\u5761' },
      { code: 'sk-SK', name: 'Slovensko' },
      { code: 'sl-SI', name: 'Slovenija' },
      { code: 'en-SB', name: 'Solomon Islands' },
      { code: 'so-SO', name: 'Soomaaliya' },
      { code: 'zu-ZA', name: 'South Africa' },
      { code: 'ko-KR', name: '\uB300\uD55C\uBBFC\uAD6D' },
      { code: 'ar-SS', name: 'South Sudan' },
      { code: 'es-ES', name: 'Espa\u00F1a' },
      { code: 'si-LK', name: '\u0DC1\u0DCA\u200D\u0DBB\u0DD3 \u0DBD\u0D82\u0D9A\u0DCF' },
      { code: 'ar-SD', name: '\u0627\u0644\u0633\u0648\u062F\u0627\u0646' },
      { code: 'nl-SR', name: 'Suriname' },
      { code: 'sv-SE', name: 'Sverige' },
      { code: 'de-CH', name: 'Schweiz' },
      { code: 'ar-SY', name: '\u0633\u0648\u0631\u064A\u0627' },
      { code: 'zh-TW', name: '\u53F0\u7063' },
      { code: 'tg-TJ', name: '\u0422\u043E\u04B7\u0438\u043A\u0438\u0441\u0442\u043E\u043D' },
      { code: 'sw-TZ', name: 'Tanzania' },
      { code: 'th-TH', name: '\u0E44\u0E17\u0E22' },
      { code: 'pt-TL', name: 'Timor-Leste' },
      { code: 'to-TO', name: 'Tonga' },
      { code: 'en-TT', name: 'Trinidad and Tobago' },
      { code: 'ar-TN', name: '\u062A\u0648\u0646\u0633' },
      { code: 'tr-TR', name: 'T\u00FCrkiye' },
      { code: 'tk-TM', name: 'T\u00FCrkmenistan' },
      { code: 'en-TV', name: 'Tuvalu' },
      { code: 'sw-UG', name: 'Uganda' },
      { code: 'uk-UA', name: '\u0423\u043A\u0440\u0430\u0457\u043D\u0430' },
      { code: 'ar-AE', name: '\u0627\u0644\u0625\u0645\u0627\u0631\u0627\u062A' },
      { code: 'en-GB', name: 'United Kingdom' },
      { code: 'en-US', name: 'United States' },
      { code: 'es-UY', name: 'Uruguay' },
      { code: 'uz-UZ', name: 'O\'zbekiston' },
      { code: 'en-VU', name: 'Vanuatu' },
      { code: 'es-VE', name: 'Venezuela' },
      { code: 'vi-VN', name: 'Vi\u1EC7t Nam' },
      { code: 'fr-WF', name: 'Wallis et Futuna' },
      { code: 'ar-YE', name: '\u0627\u0644\u064A\u0645\u0646' },
      { code: 'en-ZM', name: 'Zambia' },
      { code: 'en-ZW', name: 'Zimbabwe' }
    ];

    // Maps a country code (the part after the hyphen in a region code,
    // e.g. 'DE' in 'de-DE') to its ISO 4217 currency code, so the region
    // preview reflects the selected region instead of always showing USD.
    const REGION_CURRENCY = {
      AE: 'AED', AF: 'AFN', AG: 'XCD', AL: 'ALL', AM: 'AMD', AO: 'AOA', AR: 'ARS', AT: 'EUR', AU: 'AUD', AX: 'EUR',
      AZ: 'AZN', BA: 'BAM', BB: 'BBD', BD: 'BDT', BE: 'EUR', BF: 'XOF', BG: 'BGN', BH: 'BHD', BI: 'BIF', BM: 'BMD',
      BN: 'BND', BO: 'BOB', BR: 'BRL', BS: 'BSD', BT: 'BTN', BW: 'BWP', BY: 'BYN', BZ: 'BZD', CA: 'CAD', CD: 'CDF',
      CF: 'XAF', CG: 'XAF', CH: 'CHF', CI: 'XOF', CL: 'CLP', CM: 'XAF', CN: 'CNY', CO: 'COP', CR: 'CRC', CU: 'CUP',
      CV: 'CVE', CY: 'EUR', CZ: 'CZK', DE: 'EUR', DJ: 'DJF', DK: 'DKK', DM: 'XCD', DO: 'DOP', DZ: 'DZD', EC: 'USD',
      EE: 'EUR', EG: 'EGP', ER: 'ERN', ES: 'EUR', ET: 'ETB', FI: 'EUR', FJ: 'FJD', FM: 'USD', FO: 'DKK', FR: 'EUR',
      GA: 'XAF', GB: 'GBP', GD: 'XCD', GE: 'GEL', GG: 'GBP', GH: 'GHS', GL: 'DKK', GM: 'GMD', GR: 'EUR', GT: 'GTQ',
      GW: 'XOF', GY: 'GYD', HK: 'HKD', HN: 'HNL', HR: 'EUR', HU: 'HUF', ID: 'IDR', IE: 'EUR', IL: 'ILS', IM: 'GBP',
      IN: 'INR', IQ: 'IQD', IR: 'IRR', IS: 'ISK', IT: 'EUR', JE: 'GBP', JM: 'JMD', JO: 'JOD', JP: 'JPY', KE: 'KES',
      KG: 'KGS', KH: 'KHR', KI: 'AUD', KN: 'XCD', KP: 'KPW', KR: 'KRW', KW: 'KWD', KY: 'KYD', KZ: 'KZT', LA: 'LAK',
      LB: 'LBP', LC: 'XCD', LK: 'LKR', LR: 'LRD', LT: 'EUR', LU: 'EUR', LV: 'EUR', LY: 'LYD', MA: 'MAD', MD: 'MDL',
      MG: 'MGA', MH: 'USD', MK: 'MKD', ML: 'XOF', MM: 'MMK', MN: 'MNT', MO: 'MOP', MR: 'MRU', MT: 'EUR', MU: 'MUR',
      MV: 'MVR', MW: 'MWK', MX: 'MXN', MY: 'MYR', MZ: 'MZN', NA: 'NAD', NC: 'XPF', NE: 'XOF', NG: 'NGN', NI: 'NIO',
      NL: 'EUR', NO: 'NOK', NP: 'NPR', NR: 'AUD', NZ: 'NZD', OM: 'OMR', PA: 'PAB', PE: 'PEN', PF: 'XPF', PG: 'PGK',
      PH: 'PHP', PK: 'PKR', PL: 'PLN', PR: 'USD', PS: 'ILS', PT: 'EUR', PW: 'USD', PY: 'PYG', QA: 'QAR', RE: 'EUR',
      RO: 'RON', RS: 'RSD', RU: 'RUB', RW: 'RWF', SA: 'SAR', SB: 'SBD', SC: 'SCR', SD: 'SDG', SE: 'SEK', SG: 'SGD',
      SI: 'EUR', SK: 'EUR', SL: 'SLE', SN: 'XOF', SO: 'SOS', SR: 'SRD', SS: 'SSP', ST: 'STN', SV: 'USD', SY: 'SYP',
      TD: 'XAF', TH: 'THB', TJ: 'TJS', TL: 'USD', TM: 'TMT', TN: 'TND', TO: 'TOP', TR: 'TRY', TT: 'TTD', TV: 'AUD',
      TW: 'TWD', TZ: 'TZS', UA: 'UAH', UG: 'UGX', US: 'USD', UY: 'UYU', UZ: 'UZS', VC: 'XCD', VE: 'VES', VN: 'VND',
      VU: 'VUV', WF: 'XPF', WS: 'WST', YE: 'YER', ZA: 'ZAR', ZM: 'ZMW', ZW: 'ZWL'
    };

    const TIMEZONES = [
      'Africa/Abidjan', 'Africa/Accra', 'Africa/Addis_Ababa', 'Africa/Algiers',
      'Africa/Asmara', 'Africa/Bamako', 'Africa/Bangui', 'Africa/Banjul',
      'Africa/Bissau', 'Africa/Blantyre', 'Africa/Brazzaville', 'Africa/Bujumbura',
      'Africa/Cairo', 'Africa/Casablanca', 'Africa/Dakar', 'Africa/Dar_es_Salaam',
      'Africa/Djibouti', 'Africa/Douala', 'Africa/Freetown', 'Africa/Gaborone',
      'Africa/Harare', 'Africa/Johannesburg', 'Africa/Juba', 'Africa/Kampala',
      'Africa/Khartoum', 'Africa/Kigali', 'Africa/Kinshasa', 'Africa/Lagos',
      'Africa/Libreville', 'Africa/Luanda', 'Africa/Lusaka', 'Africa/Maputo',
      'Africa/Mogadishu', 'Africa/Monrovia', 'Africa/Nairobi', 'Africa/Ndjamena',
      'Africa/Niamey', 'Africa/Nouakchott', 'Africa/Ouagadougou', 'Africa/Sao_Tome',
      'Africa/Tripoli', 'Africa/Tunis', 'Africa/Windhoek', 'America/Anchorage',
      'America/Antigua', 'America/Argentina/Buenos_Aires', 'America/Asuncion', 'America/Barbados',
      'America/Belize', 'America/Bogota', 'America/Caracas', 'America/Cayman',
      'America/Chicago', 'America/Costa_Rica', 'America/Denver', 'America/Dominica',
      'America/El_Salvador', 'America/Grenada', 'America/Guatemala', 'America/Guayaquil',
      'America/Guyana', 'America/Havana', 'America/Jamaica', 'America/La_Paz',
      'America/Lima', 'America/Los_Angeles', 'America/Managua', 'America/Mexico_City',
      'America/Montevideo', 'America/Nassau', 'America/New_York', 'America/Noronha',
      'America/Nuuk', 'America/Panama', 'America/Paramaribo', 'America/Phoenix',
      'America/Port_of_Spain', 'America/Puerto_Rico', 'America/Regina', 'America/Santiago',
      'America/Santo_Domingo', 'America/Sao_Paulo', 'America/St_Johns', 'America/St_Kitts',
      'America/St_Lucia', 'America/St_Vincent', 'America/Tegucigalpa', 'America/Tijuana',
      'America/Toronto', 'America/Vancouver', 'Antarctica/Casey', 'Antarctica/Davis',
      'Antarctica/DumontDUrville', 'Antarctica/Macquarie', 'Antarctica/Mawson', 'Antarctica/McMurdo',
      'Antarctica/Palmer', 'Antarctica/Rothera', 'Antarctica/South_Pole', 'Antarctica/Syowa',
      'Antarctica/Troll', 'Antarctica/Vostok', 'Asia/Aden', 'Asia/Almaty',
      'Asia/Amman', 'Asia/Anadyr', 'Asia/Ashgabat', 'Asia/Baghdad',
      'Asia/Bahrain', 'Asia/Baku', 'Asia/Bangkok', 'Asia/Barnaul',
      'Asia/Beirut', 'Asia/Bishkek', 'Asia/Brunei', 'Asia/Calcutta',
      'Asia/Chongqing', 'Asia/Colombo', 'Asia/Dacca', 'Asia/Damascus',
      'Asia/Dhaka', 'Asia/Dili', 'Asia/Dubai', 'Asia/Dushanbe',
      'Asia/Gaza', 'Asia/Harbin', 'Asia/Ho_Chi_Minh', 'Asia/Hong_Kong',
      'Asia/Irkutsk', 'Asia/Jakarta', 'Asia/Jayapura', 'Asia/Jerusalem',
      'Asia/Kabul', 'Asia/Kamchatka', 'Asia/Karachi', 'Asia/Kashgar',
      'Asia/Kathmandu', 'Asia/Katmandu', 'Asia/Kolkata', 'Asia/Krasnoyarsk',
      'Asia/Kuala_Lumpur', 'Asia/Kuwait', 'Asia/Macao', 'Asia/Macau',
      'Asia/Magadan', 'Asia/Makassar', 'Asia/Manila', 'Asia/Muscat',
      'Asia/Nicosia', 'Asia/Novokuznetsk', 'Asia/Novosibirsk', 'Asia/Omsk',
      'Asia/Phnom_Penh', 'Asia/Pyongyang', 'Asia/Qatar', 'Asia/Rangoon',
      'Asia/Riyadh', 'Asia/Sakhalin', 'Asia/Seoul', 'Asia/Shanghai',
      'Asia/Singapore', 'Asia/Taipei', 'Asia/Tashkent', 'Asia/Tbilisi',
      'Asia/Tehran', 'Asia/Thimbu', 'Asia/Thimphu', 'Asia/Tokyo',
      'Asia/Tomsk', 'Asia/Ulaanbaatar', 'Asia/Urumqi', 'Asia/Vientiane',
      'Asia/Vladivostok', 'Asia/Yakutsk', 'Asia/Yangon', 'Asia/Yekaterinburg',
      'Asia/Yerevan', 'Atlantic/Azores', 'Atlantic/Bermuda', 'Atlantic/Cape_Verde',
      'Atlantic/Faroe', 'Atlantic/Reykjavik', 'Atlantic/South_Georgia', 'Australia/Adelaide',
      'Australia/Brisbane', 'Australia/Currie', 'Australia/Darwin', 'Australia/Eucla',
      'Australia/Hobart', 'Australia/Lindeman', 'Australia/Lord_Howe', 'Australia/Melbourne',
      'Australia/Perth', 'Australia/Sydney', 'Europe/Amsterdam', 'Europe/Astrakhan',
      'Europe/Athens', 'Europe/Belfast', 'Europe/Belgrade', 'Europe/Berlin',
      'Europe/Bratislava', 'Europe/Brussels', 'Europe/Bucharest', 'Europe/Budapest',
      'Europe/Chisinau', 'Europe/Copenhagen', 'Europe/Dublin', 'Europe/Guernsey',
      'Europe/Helsinki', 'Europe/Isle_of_Man', 'Europe/Istanbul', 'Europe/Jersey',
      'Europe/Kaliningrad', 'Europe/Kyiv', 'Europe/Lisbon', 'Europe/Ljubljana',
      'Europe/London', 'Europe/Luxembourg', 'Europe/Madrid', 'Europe/Malta',
      'Europe/Minsk', 'Europe/Moscow', 'Europe/Oslo', 'Europe/Paris',
      'Europe/Prague', 'Europe/Riga', 'Europe/Rome', 'Europe/Sarajevo',
      'Europe/Saratov', 'Europe/Skopje', 'Europe/Sofia', 'Europe/Stockholm',
      'Europe/Tallinn', 'Europe/Tirane', 'Europe/Ulyanovsk', 'Europe/Vienna',
      'Europe/Vilnius', 'Europe/Volgograd', 'Europe/Warsaw', 'Europe/Zagreb',
      'Europe/Zurich', 'Indian/Antananarivo', 'Indian/Chagos', 'Indian/Christmas',
      'Indian/Cocos', 'Indian/Kerguelen', 'Indian/Mahe', 'Indian/Maldives',
      'Indian/Mauritius', 'Indian/Reunion', 'Pacific/Apia', 'Pacific/Auckland',
      'Pacific/Chuuk', 'Pacific/Efate', 'Pacific/Fiji', 'Pacific/Funafuti',
      'Pacific/Gambier', 'Pacific/Guadalcanal', 'Pacific/Guam', 'Pacific/Honolulu',
      'Pacific/Johnston', 'Pacific/Kiritimati', 'Pacific/Kosrae', 'Pacific/Kwajalein',
      'Pacific/Majuro', 'Pacific/Marquesas', 'Pacific/Midway', 'Pacific/Nauru',
      'Pacific/Niue', 'Pacific/Norfolk', 'Pacific/Noumea', 'Pacific/Pago_Pago',
      'Pacific/Palau', 'Pacific/Pohnpei', 'Pacific/Ponape', 'Pacific/Port_Moresby',
      'Pacific/Rarotonga', 'Pacific/Saipan', 'Pacific/Tahiti', 'Pacific/Tarawa',
      'Pacific/Tongatapu', 'Pacific/Truk', 'Pacific/Wallis', 'Pacific/Yap'
    ];

    // Region code → canonical IANA timezone, used to auto-switch the timezone
    // select when the user picks a new region.
    const REGION_TO_TIMEZONE = {
      'fa-AF': 'Asia/Kabul', 'sv-AX': 'Europe/Helsinki', 'sq-AL': 'Europe/Tirane', 'fr-DZ': 'Africa/Algiers',
      'pt-AO': 'Africa/Luanda', 'en-AG': 'America/Antigua', 'es-AR': 'America/Argentina/Buenos_Aires',
      'hy-AM': 'Asia/Yerevan', 'en-AU': 'Australia/Sydney', 'de-AT': 'Europe/Vienna', 'az-AZ': 'Asia/Baku',
      'en-BS': 'America/Nassau', 'ar-BH': 'Asia/Bahrain', 'bn-BD': 'Asia/Dhaka', 'en-BB': 'America/Barbados',
      'be-BY': 'Europe/Minsk', 'fr-BE': 'Europe/Brussels', 'en-BZ': 'America/Belize', 'en-BM': 'Atlantic/Bermuda',
      'dz-BT': 'Asia/Thimphu', 'es-BO': 'America/La_Paz', 'bs-BA': 'Europe/Sarajevo', 'tn-BW': 'Africa/Gaborone',
      'pt-BR': 'America/Sao_Paulo', 'ms-BN': 'Asia/Brunei', 'bg-BG': 'Europe/Sofia', 'fr-BF': 'Africa/Ouagadougou',
      'fr-BI': 'Africa/Bujumbura', 'pt-CV': 'Atlantic/Cape_Verde', 'km-KH': 'Asia/Phnom_Penh',
      'fr-CM': 'Africa/Douala', 'fr-CA': 'America/Toronto', 'en-KY': 'America/Cayman', 'fr-CF': 'Africa/Bangui',
      'fr-TD': 'Africa/Ndjamena', 'es-CL': 'America/Santiago', 'zh-CN': 'Asia/Shanghai', 'es-CO': 'America/Bogota',
      'fr-CG': 'Africa/Brazzaville', 'es-CR': 'America/Costa_Rica', 'fr-CI': 'Africa/Abidjan', 'hr-HR': 'Europe/Zagreb',
      'es-CU': 'America/Havana', 'el-CY': 'Asia/Nicosia', 'cs-CZ': 'Europe/Prague', 'da-DK': 'Europe/Copenhagen',
      'ar-DJ': 'Africa/Djibouti', 'en-DM': 'America/Dominica', 'es-DO': 'America/Santo_Domingo',
      'fr-CD': 'Africa/Kinshasa', 'es-EC': 'America/Guayaquil', 'ar-EG': 'Africa/Cairo', 'es-SV': 'America/El_Salvador',
      'ti-ER': 'Africa/Asmara', 'et-EE': 'Europe/Tallinn', 'am-ET': 'Africa/Addis_Ababa', 'fo-FO': 'Atlantic/Faroe',
      'fj-FJ': 'Pacific/Fiji', 'fi-FI': 'Europe/Helsinki', 'fr-FR': 'Europe/Paris', 'ty-PF': 'Pacific/Tahiti',
      'fr-GA': 'Africa/Libreville', 'en-GM': 'Africa/Banjul', 'ka-GE': 'Asia/Tbilisi', 'de-DE': 'Europe/Berlin',
      'en-GH': 'Africa/Accra', 'el-GR': 'Europe/Athens', 'kl-GL': 'America/Nuuk', 'en-GD': 'America/Grenada',
      'es-GT': 'America/Guatemala', 'fr-GG': 'Europe/Guernsey', 'pt-GW': 'Africa/Bissau', 'fr-GY': 'America/Guyana',
      'es-HN': 'America/Tegucigalpa', 'zh-HK': 'Asia/Hong_Kong', 'hu-HU': 'Europe/Budapest', 'is-IS': 'Atlantic/Reykjavik',
      'hi-IN': 'Asia/Kolkata', 'id-ID': 'Asia/Jakarta', 'fa-IR': 'Asia/Tehran', 'ar-IQ': 'Asia/Baghdad',
      'ga-IE': 'Europe/Dublin', 'gv-IM': 'Europe/Isle_of_Man', 'he-IL': 'Asia/Jerusalem', 'it-IT': 'Europe/Rome',
      'en-JM': 'America/Jamaica', 'ja-JP': 'Asia/Tokyo', 'fr-JE': 'Europe/Jersey', 'ar-JO': 'Asia/Amman',
      'kk-KZ': 'Asia/Almaty', 'sw-KE': 'Africa/Nairobi', 'en-KI': 'Pacific/Tarawa', 'ar-KW': 'Asia/Kuwait',
      'ky-KG': 'Asia/Bishkek', 'lo-LA': 'Asia/Vientiane', 'lv-LV': 'Europe/Riga', 'ar-LB': 'Asia/Beirut',
      'en-LR': 'Africa/Monrovia', 'ar-LY': 'Africa/Tripoli', 'lt-LT': 'Europe/Vilnius', 'lb-LU': 'Europe/Luxembourg',
      'zh-MO': 'Asia/Macau', 'mg-MG': 'Indian/Antananarivo', 'en-MW': 'Africa/Blantyre', 'ms-MY': 'Asia/Kuala_Lumpur',
      'dv-MV': 'Indian/Maldives', 'fr-ML': 'Africa/Bamako', 'mt-MT': 'Europe/Malta', 'en-MH': 'Pacific/Majuro',
      'ar-MR': 'Africa/Nouakchott', 'fr-MU': 'Indian/Mauritius', 'es-MX': 'America/Mexico_City', 'en-FM': 'Pacific/Chuuk',
      'ru-MD': 'Europe/Chisinau', 'mn-MN': 'Asia/Ulaanbaatar', 'ar-MA': 'Africa/Casablanca', 'pt-MZ': 'Africa/Maputo',
      'my-MM': 'Asia/Yangon', 'af-NA': 'Africa/Windhoek', 'en-NR': 'Pacific/Nauru', 'ne-NP': 'Asia/Kathmandu',
      'nl-NL': 'Europe/Amsterdam', 'fr-NC': 'Pacific/Noumea', 'mi-NZ': 'Pacific/Auckland', 'es-NI': 'America/Managua',
      'fr-NE': 'Africa/Niamey', 'en-NG': 'Africa/Lagos', 'ko-KP': 'Asia/Pyongyang', 'mk-MK': 'Europe/Skopje',
      'nb-NO': 'Europe/Oslo', 'ar-OM': 'Asia/Muscat', 'ur-PK': 'Asia/Karachi', 'en-PW': 'Pacific/Palau',
      'ar-PS': 'Asia/Gaza', 'es-PA': 'America/Panama', 'en-PG': 'Pacific/Port_Moresby', 'gn-PY': 'America/Asuncion',
      'es-PE': 'America/Lima', 'fil-PH': 'Asia/Manila', 'pl-PL': 'Europe/Warsaw', 'pt-PT': 'Europe/Lisbon',
      'es-PR': 'America/Puerto_Rico', 'ar-QA': 'Asia/Qatar', 'fr-RE': 'Indian/Reunion', 'ro-RO': 'Europe/Bucharest',
      'ru-RU': 'Europe/Moscow', 'fr-RW': 'Africa/Kigali', 'en-KN': 'America/St_Kitts', 'en-LC': 'America/St_Lucia',
      'en-VC': 'America/St_Vincent', 'sm-WS': 'Pacific/Apia', 'pt-ST': 'Africa/Sao_Tome', 'ar-SA': 'Asia/Riyadh',
      'fr-SN': 'Africa/Dakar', 'sr-RS': 'Europe/Belgrade', 'fr-SC': 'Indian/Mahe', 'en-SL': 'Africa/Freetown',
      'zh-SG': 'Asia/Singapore', 'sk-SK': 'Europe/Bratislava', 'sl-SI': 'Europe/Ljubljana', 'en-SB': 'Pacific/Guadalcanal',
      'so-SO': 'Africa/Mogadishu', 'zu-ZA': 'Africa/Johannesburg', 'ko-KR': 'Asia/Seoul', 'ar-SS': 'Africa/Juba',
      'es-ES': 'Europe/Madrid', 'si-LK': 'Asia/Colombo', 'ar-SD': 'Africa/Khartoum', 'nl-SR': 'America/Paramaribo',
      'sv-SE': 'Europe/Stockholm', 'de-CH': 'Europe/Zurich', 'ar-SY': 'Asia/Damascus', 'zh-TW': 'Asia/Taipei',
      'tg-TJ': 'Asia/Dushanbe', 'sw-TZ': 'Africa/Dar_es_Salaam', 'th-TH': 'Asia/Bangkok', 'pt-TL': 'Asia/Dili',
      'to-TO': 'Pacific/Tongatapu', 'en-TT': 'America/Port_of_Spain', 'ar-TN': 'Africa/Tunis', 'tr-TR': 'Europe/Istanbul',
      'tk-TM': 'Asia/Ashgabat', 'en-TV': 'Pacific/Funafuti', 'sw-UG': 'Africa/Kampala', 'uk-UA': 'Europe/Kyiv',
      'ar-AE': 'Asia/Dubai', 'en-GB': 'Europe/London', 'en-US': 'America/New_York', 'es-UY': 'America/Montevideo',
      'uz-UZ': 'Asia/Tashkent', 'en-VU': 'Pacific/Efate', 'es-VE': 'America/Caracas', 'vi-VN': 'Asia/Ho_Chi_Minh',
      'fr-WF': 'Pacific/Wallis', 'ar-YE': 'Asia/Aden', 'en-ZM': 'Africa/Lusaka', 'en-ZW': 'Africa/Harare'
    };

    // Keys that must never be restored from an imported JSON file — they're
    // machine/session-specific and overwriting them from an untrusted file
    // would be a security or stability hole.
    const IMPORT_PROTECTED_KEYS = new Set([
      'nova_manual_recovery', 'nova_safe_mode', 'nova_boot_attempts', 'nova_force_recovery'
    ]);
    // i18next is optional — load it once at init, not on every render
    // (superseded by the core NovaI18n engine, kept as a fallback probe so
    // nothing else in this file needs to change if the engine is absent)
    let i18n = null;
    try { i18n = require('i18next'); } catch { /* i18next not installed */ }
    const NovaI18n = window.NovaI18n || null;

    // State
    const validIds = new Set(SECTIONS.map(s => s.id));
    const opts = options || {};
    let currentSection = validIds.has(opts.section) ? opts.section : 'appearance';
    // Set when another app opened us via apps.openDefaultAppsSettings() —
    // used only to highlight a row / show an informational banner.
    const highlightCategory = typeof opts.highlightCategory === 'string' ? opts.highlightCategory : null;
    const requestingAppId   = typeof opts.requestingAppId   === 'string' ? opts.requestingAppId   : null;

    // Lifecycle — AbortController fires when init returns its cleanup.
    // Every addEventListener in this file passes { signal } so listeners
    // are torn down automatically. Async callbacks check isAlive() before
    // touching the DOM so a slow fetch can't update a detached tree.
    const lifecycle = new AbortController();
    const isAlive = () => !lifecycle.signal.aborted && content.isConnected;

    // Tracks overlays (pickers, dialogs, key-capture) mounted on document.body
    // so we can close them when the section changes or the app closes.
    const trackedOverlays = new Map(); // element -> AbortController
    let rootAuditRefreshTimer = null;

    function mountOverlay(el) {
      const ac = new AbortController();
      trackedOverlays.set(el, ac);
      document.body.appendChild(el);
      return ac;
    }

    function dismissOverlay(el) {
      const ac = trackedOverlays.get(el);
      if (ac) ac.abort();
      trackedOverlays.delete(el);
      if (el.isConnected) el.remove();
    }

    function closeAllOverlays() {
      for (const [el, ac] of trackedOverlays) {
        ac.abort();
        if (el.isConnected) el.remove();
      }
      trackedOverlays.clear();
    }

    // Small helper to log in dev mode only — replaces silent catch blocks
    const devLog = (...args) => {
      try { if (typeof OS !== 'undefined' && systemSettings.get('devMode')) console.warn('[Settings]', ...args); } catch { /* settings not ready */ }
    };

    // DOM skeleton
    const container   = createEl('div', { className: 'nook-container' });
    const sidebar     = createEl('nav', { className: 'nook-sidebar', 'aria-label': _t('settings.shared.sectionsAria') });
    const mainContent = createEl('div', { className: 'nook-content' });

    // Sidebar — built once; only the active class changes on navigation
    const sidebarBtns = new Map();

    function buildSidebar() {
      const brand = createEl('div', { className: 'nook-sidebar-brand' });
      const settingsIcon = window.__novaUnrestrictedPackage?.manifest?.icon
        || OS.apps?.['com.nbosp.settings']?.icon;
      if (settingsIcon) brand.innerHTML = svgIcon(settingsIcon, 18);
      brand.appendChild(createEl('span', {
        textContent: OS.apps?.['com.nbosp.settings']?.name || 'Settings'
      }));
      sidebar.appendChild(brand);

      const frag = document.createDocumentFragment();
      for (const s of SECTIONS) {
        const btn = createEl('button', {
          className: 'nook-section-btn',
          'aria-label': _t(s.nameKey),
          'aria-current': currentSection === s.id ? 'true' : 'false'
        });
        const iconSpan = createEl('span', { 'aria-hidden': 'true' });
        renderSectionIcon(iconSpan, s.id, s.icon, 16);
        btn.append(iconSpan, createEl('span', { textContent: _t(s.nameKey) }));
        // 2026-11-15: admin-only sections show a lock glyph for standard
        // accounts so the gating is visible from the sidebar itself.
        if (s.id === 'root' && !isAdminUser()) {
          const lockSpan = createEl('span', { 'aria-hidden': 'true', style: { display: 'inline-flex', alignItems: 'center', opacity: '0.55', marginLeft: '4px' } });
          lockSpan.innerHTML = svgIcon('lock', 11);
          btn.appendChild(lockSpan);
        }
        btn.addEventListener('click', () => {
          currentSection = s.id;
          updateSidebarActive();
          renderContent();
        }, { signal: lifecycle.signal });
        sidebarBtns.set(s.id, btn);
        frag.appendChild(btn);
      }
      sidebar.appendChild(frag);
      updateSidebarActive();
    }

    function updateSidebarActive() {
      for (const [id, btn] of sidebarBtns) {
        const active = id === currentSection;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-current', active ? 'true' : 'false');
      }
    }

    // Content router
    function renderContent() {
      if (!isAlive()) return;
      closeAllOverlays();
      mainContent.replaceChildren();
      // Reset section-specific inline layout before rebuilding the content.
      mainContent.style.padding = '';
      mainContent.dataset.currentTab = currentSection;
      const section = SECTIONS.find((item) => item.id === currentSection);
      mainContent.classList.toggle('has-page-header', !!section);
      if (section) {
        const pageHeader = createEl('header', { className: 'nook-page-header' });
        const pageIcon = createEl('div', { className: 'nook-page-icon', 'aria-hidden': 'true' });
        renderSectionIcon(pageIcon, section.id, section.icon, 22);
        const pageTitle = createEl('h2', {
          className: 'nook-page-title',
          textContent: _t(section.nameKey),
        });
        const pageIdentity = createEl('div', { className: 'nook-page-identity' });
        pageIdentity.append(
          createEl('span', {
            className: 'nook-page-kicker',
            textContent: OS.apps?.['com.nbosp.settings']?.name || 'Settings',
          }),
          pageTitle
        );
        pageHeader.append(pageIcon, pageIdentity);
        mainContent.appendChild(pageHeader);
      }
      switch (currentSection) {
        case 'appearance':        renderAppearance();      break;
        case 'accessibility':     renderAccessibility();   break;
        case 'system':            renderSystem();          break;
        case 'date-and-region':   renderDateAndRegion();   break;
        case 'connectivity':      renderConnectivity();   break;
        case 'vpn':               renderVpn();            break;
        case 'storage':           renderStorage();         break;
        case 'notifications':     renderNotifications();   break;
        case 'shortcuts':         renderShortcuts();       break;
        case 'privacy':           renderPrivacy();         break;
        case 'autofill':          renderAutofill();        break;
        case 'root':              renderRootAccess();      break;
        case 'default-apps':      renderDefaultApps();     break;
        case 'desktop':           renderDesktop();         break;
        case 'about':             renderAbout();           break;
        default:
          mainContent.appendChild(createEl('div', { className: 'empty-state', textContent: _t('settings.shared.sectionComingSoon') }));
      }
    }

    // Appearance
    function renderAppearance() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.appearance'), style: { marginBottom: '20px' } }));

      const wallpaperLocked = systemSettings.get('prohibitWallpaperChange');
      const currentTheme    = systemSettings.get('theme');
      const currentAccent   = systemSettings.get('accentColor');

      // Theme
      const themeGroup = createEl('div', { className: 'nook-group' });
      themeGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.appearance.theme') }));
      for (let i = 0; i < THEMES.length; i++) {
        const t = THEMES[i];
        const row = createEl('div', { className: 'nook-row' });
        row.appendChild(createEl('span', { className: 'nook-row-label', textContent: THEME_NAMES[i] }));
        const isActive = currentTheme === t;
        const btn = createEl('button', {
          className: 'btn btn-sm' + (isActive ? ' btn-primary' : ''),
          textContent: isActive ? _t('settings.shared.active') : _t('common.select'),
          'aria-pressed': String(isActive)
        });
        btn.addEventListener('click', () => {
          systemSettings.set('theme', t);
          renderContent();
        }, { signal: lifecycle.signal });
        row.appendChild(btn);
        themeGroup.appendChild(row);
      }
      mainContent.appendChild(themeGroup);

      // Accent color
      const accentGroup = createEl('div', { className: 'nook-group' });
      accentGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.appearance.accentColor') }));
      if (wallpaperLocked) {
        accentGroup.appendChild(createEl('div', {
          style: 'font-size:11px;color:var(--text-warning,#d29922);padding:4px 0;',
          textContent: _t('settings.appearance.accentRestricted')
        }));
      }
      const colorRow = createEl('div', { className: 'nook-row nook-accent-swatches' });
      for (const c of ACCENT_COLORS) {
        const selected = currentAccent === c;
        const btn = createEl('button', {
          className: 'btn btn-sm nook-accent-swatch',
          style: {
            width: '32px', height: '32px', background: c,
            border: selected ? '2px solid white' : 'none',
            borderRadius: '50%', padding: '0',
            opacity: wallpaperLocked ? '0.4' : '1',
            cursor: wallpaperLocked ? 'not-allowed' : 'pointer'
          },
          'aria-label': _t('settings.appearance.colorAria', { color: c }),
          'aria-pressed': String(selected),
          disabled: !!wallpaperLocked
        });
        if (!wallpaperLocked) {
          btn.addEventListener('click', () => {
            systemSettings.set('accentColor', c);
            renderContent();
          }, { signal: lifecycle.signal });
        }
        colorRow.appendChild(btn);
      }
      accentGroup.appendChild(colorRow);
      mainContent.appendChild(accentGroup);

      // Clock format
      const clockGroup = createEl('div', { className: 'nook-group' });
      clockGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.appearance.clock') }));
      const clockRow = buildToggleRow({
        rowClass: 'nook-row',
        labelText: _t('settings.appearance.timeFormat'),
        ariaLabel: _t('settings.appearance.toggle24hAria'),
        checked: systemSettings.get('clockFormat') === '24h',
        signal: lifecycle.signal,
        onChange: (next) => systemSettings.set('clockFormat', next ? '24h' : '12h'),
      });
      clockGroup.appendChild(clockRow);
      mainContent.appendChild(clockGroup);
    }

    // System
    function renderSystem() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.system'), style: { marginBottom: '20px' } }));

      // Multi-user machines manage accounts and PINs in the Users app; the
      // single-user username/PIN controls only apply while multi-user is off.
      const multiUser = typeof NovaUserScope !== 'undefined' && !!NovaUserScope?.enabled?.();

      if (multiUser) {
        const accountsGroup = createEl('div', { className: 'nook-group' });
        accountsGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.system.accounts') }));
        const accountsRow = createEl('div', { className: 'nook-row' });
        accountsRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.system.manageAccounts') }));
        const usersBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.system.openUsers') });
        usersBtn.addEventListener('click', () => {
          WM.createWindow('com.nbosp.users');
        }, { signal: lifecycle.signal });
        accountsRow.appendChild(usersBtn);
        accountsGroup.appendChild(accountsRow);

        // Voluntary PIN change for the signed-in account. The server wants the
        // current PIN here; only the forced post-reset flow skips it.
        if (typeof SessionManager !== 'undefined' && SessionManager?.changePin) {
          const myPinRow = createEl('div', { className: 'nook-row' });
          myPinRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.system.yourPin') }));
          const myPinBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.system.changePin') });
          myPinBtn.addEventListener('click', async () => {
            const currentPin = await showModal(_t('settings.system.changePin'), _t('settings.system.enterCurrentPin'), [
              { label: _t('common.cancel') }, { label: _t('common.next'), value: 'next' }
            ], 'password');
            if (!isAlive() || !currentPin) return;

            const pin1 = await showModal(_t('settings.system.newPin'), _t('settings.system.enterNewPin'), [
              { label: _t('common.cancel') }, { label: _t('common.next'), value: 'next' }
            ], 'password');
            if (!isAlive() || !pin1) return;
            if (!/^\d{4,6}$/.test(pin1)) {
              showModal(_t('settings.system.invalidPin'), _t('settings.system.pinMustBe4to6'));
              return;
            }

            const pin2 = await showModal(_t('settings.system.confirmPin'), _t('settings.system.reenterNewPin'), [
              { label: _t('common.cancel') }, { label: _t('settings.system.setPin'), value: 'confirm' }
            ], 'password');
            if (!isAlive()) return;
            if (pin1 !== pin2) {
              showModal(_t('settings.system.pinMismatch'), _t('settings.system.pinMismatchBody'));
              return;
            }

            const result = await SessionManager.changePin(currentPin, pin1);
            if (!isAlive()) return;
            if (!result?.ok) {
              showModal(_t('settings.system.pinNotChanged'), result?.message || _t('settings.system.pinChangeFailed'));
              return;
            }
            Notify.show({ title: _t('settings.system.pinUpdated'), body: _t('settings.system.pinUpdatedBody'), type: 'success', appName: 'Settings' });
          }, { signal: lifecycle.signal });
          myPinRow.appendChild(myPinBtn);
          accountsGroup.appendChild(myPinRow);

          // Passphrase: min length comes from the machine policy, so the server
          // does the length check and we just show its message.
          if (SessionManager.changePassphrase) {
            const phraseRow = createEl('div', { className: 'nook-row' });
            phraseRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.system.yourPassphrase') }));
            const phraseBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.system.changePassphrase') });
            phraseBtn.addEventListener('click', async () => {
              const current = await showModal(_t('settings.system.changePassphrase'), _t('settings.system.enterCurrentPassphrase'), [
                { label: _t('common.cancel') }, { label: _t('common.next'), value: 'next' }
              ], 'password');
              if (!isAlive() || !current) return;

              const phrase1 = await showModal(_t('settings.system.newPassphrase'), _t('settings.system.enterNewPassphrase'), [
                { label: _t('common.cancel') }, { label: _t('common.next'), value: 'next' }
              ], 'password');
              if (!isAlive() || !phrase1) return;

              const phrase2 = await showModal(_t('settings.system.confirmPassphrase'), _t('settings.system.reenterNewPassphrase'), [
                { label: _t('common.cancel') }, { label: _t('settings.system.setPassphrase'), value: 'confirm' }
              ], 'password');
              if (!isAlive()) return;
              if (phrase1 !== phrase2) {
                showModal(_t('settings.system.passphraseMismatch'), _t('settings.system.passphraseMismatchBody'));
                return;
              }

              const result = await SessionManager.changePassphrase(current, phrase1);
              if (!isAlive()) return;
              if (!result?.ok) {
                showModal(_t('settings.system.passphraseNotChanged'), result?.message || _t('settings.system.passphraseChangeFailed'));
                return;
              }
              Notify.show({ title: _t('settings.system.passphraseUpdated'), body: _t('settings.system.passphraseUpdatedBody'), type: 'success', appName: 'Settings' });
            }, { signal: lifecycle.signal });
            phraseRow.appendChild(phraseBtn);
            accountsGroup.appendChild(phraseRow);
          }
        }

        mainContent.appendChild(accountsGroup);
      } else {
        // User
        const userGroup = createEl('div', { className: 'nook-group' });
        userGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.system.user') }));
        const userRow = createEl('div', { className: 'nook-row' });
        const userLabel = createEl('label', { className: 'nook-row-label', htmlFor: 'system-username-input', textContent: _t('settings.system.username') });
        userRow.appendChild(userLabel);
        const userInput = createEl('input', {
          className: 'input', id: 'system-username-input', name: 'system-username',
          style: { width: '150px' }, value: OS.username
        });
        userInput.addEventListener('change', () => {
          systemSettings.set('username', userInput.value || 'user');
        }, { signal: lifecycle.signal });
        userRow.appendChild(userInput);
        userGroup.appendChild(userRow);
        mainContent.appendChild(userGroup);
      }

      // Lock screen
      const lockGroup = createEl('div', { className: 'nook-group' });
      lockGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.system.lockScreen') }));
      const pinRow = createEl('div', { className: 'nook-row' });
      pinRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.system.pinLock') }));

      const pinBtn = createEl('button', { className: 'btn btn-sm', textContent: OS.lockPin ? _t('settings.system.changePin') : _t('settings.system.setPin') });
      pinBtn.addEventListener('click', async () => {
        if (OS.lockPin) {
          const currentPin = await showModal(_t('settings.system.changePin'), _t('settings.system.enterCurrentPin'), [
            { label: _t('common.cancel') }, { label: _t('common.next'), value: 'next' }
          ], 'password');
          if (!isAlive()) return;
          if (!currentPin) return;
          const hash = await OS.workers.crypto.call('pbkdf2', currentPin, getPinSalt());
          if (hash !== OS.lockPin) {
            showModal(_t('settings.system.incorrectPin'), _t('settings.system.incorrectPinBody'));
            return;
          }
        }

        const pin1 = await showModal(OS.lockPin ? _t('settings.system.newPin') : _t('settings.system.setPin'), _t('settings.system.enter4DigitPin'), [
          { label: _t('common.cancel') }, { label: _t('common.next'), value: 'next' }
        ], 'password');
        if (!isAlive()) return;
        if (!pin1 || pin1.length !== 4 || !/^\d{4}$/.test(pin1)) {
          if (pin1) showModal(_t('settings.system.invalidPin'), _t('settings.system.pinExactly4'));
          return;
        }

        const pin2 = await showModal(_t('settings.system.confirmPin'), _t('settings.system.reenterPin'), [
          { label: _t('common.cancel') }, { label: _t('settings.system.setPin'), value: 'confirm' }
        ], 'password');
        if (!isAlive()) return;
        if (pin1 !== pin2) {
          showModal(_t('settings.system.pinMismatch'), _t('settings.system.pinMismatchBody'));
          return;
        }

        const wasSet  = !!OS.lockPin;
        const newHash = await OS.workers.crypto.call('pbkdf2', pin1, getPinSalt());
        if (!isAlive()) return;
        window.NovaByteSystem.security.setLockPin(newHash);
        Notify.show({ title: wasSet ? _t('settings.system.pinUpdated') : _t('settings.system.pinSet'), body: wasSet ? _t('settings.system.lockPinUpdatedBody') : _t('settings.system.lockPinSetBody'), type: 'success', appName: 'Settings' });
        renderContent();
      }, { signal: lifecycle.signal });
      pinRow.appendChild(pinBtn);

      if (OS.lockPin) {
        const removePinBtn = createEl('button', { className: 'btn btn-sm btn-danger', textContent: _t('common.remove'), style: { marginLeft: '8px' } });
        removePinBtn.addEventListener('click', async () => {
          const result = await showModal(_t('settings.system.removePin'), _t('settings.system.removePinQuestion'), [
            { label: _t('common.cancel') }, { label: _t('settings.system.removePin'), danger: true, value: 'confirm' }
          ]);
          if (!isAlive()) return;
          if (result === 'confirm') {
            window.NovaByteSystem.security.setLockPin(null);
            Notify.show({ title: _t('settings.system.pinRemoved'), body: _t('settings.system.pinRemovedBody'), type: 'success', appName: 'Settings' });
            renderContent();
          }
        }, { signal: lifecycle.signal });
        pinRow.appendChild(removePinBtn);
      }
      lockGroup.appendChild(pinRow);
      if (!multiUser) mainContent.appendChild(lockGroup);

      // Recovery
      const recoveryGroup = createEl('div', { className: 'nook-group' });
      recoveryGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.system.recovery') }));
      const recoveryRow = createEl('div', { className: 'nook-row' });
      recoveryRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.system.recoveryEnvironment') }));
      const recoveryBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.system.bootToRecovery'), style: { background: 'var(--accent)', color: 'var(--text-on-accent)' } });
      recoveryBtn.addEventListener('click', async () => {
        const confirmed = await showModal(
          _t('settings.system.bootToRecoveryEnv'),
          _t('settings.system.bootToRecoveryBody'),
          [{ label: _t('common.cancel') }, { label: _t('settings.system.bootToRecovery'), value: 'confirm', primary: true }]
        );
        if (!isAlive()) return;
        if (confirmed !== 'confirm') return;
        const recovery = window.NovaRecovery;
        if (typeof recovery?.request !== 'function') {
          Notify.show({
            title: _t('settings.system.recovery'),
            body: _t('settings.system.bootToRecoveryBody'),
            type: 'error',
            appName: 'Settings',
          });
          return;
        }
        recovery.request('manual');
      }, { signal: lifecycle.signal });
      recoveryRow.appendChild(recoveryBtn);

      // Developer Mode
      // Both Recovery and Developer Mode are administrator-only controls.
      // Show them together when the user is an admin, or show a single
      // unified lock panel when they're not — avoids the duplicate panel bug
      // that appeared when each section independently appended its own lock.
      if (isAdminUser()) {
        recoveryGroup.appendChild(recoveryRow);
        mainContent.appendChild(recoveryGroup);

        const devGroup = createEl('div', { className: 'nook-group' });
        devGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.system.developer') }));
        const devRow = createEl('div', { className: 'nook-toggle-row' });
        devRow.appendChild(createEl('span', { textContent: _t('settings.system.developerMode') }));
        const devOn = !!systemSettings.get('devMode');
        const devToggle = createEl('button', {
          className: 'toggle' + (devOn ? ' active' : ''),
          role: 'switch',
          'aria-checked': String(devOn),
          'aria-label': _t('settings.system.toggleDevModeAria')
        });
        devToggle.addEventListener('click', async () => {
          const next = !systemSettings.get('devMode');
          if (next) {
            const confirmed = await showDevModeWarning();
            if (!isAlive()) return;
            if (confirmed !== 'confirm') return;
          }
          window.NovaByteSystem.developer.setMode(next);
          devToggle.classList.toggle('active', next);
          devToggle.setAttribute('aria-checked', String(next));
          Notify.show({
            title: next ? _t('settings.system.devModeEnabled') : _t('settings.system.devModeDisabled'),
            body: next ? _t('settings.system.devModeOverlayHint') : undefined,
            type: 'info',
            appName: 'Settings'
          });
        }, { signal: lifecycle.signal });
        devRow.appendChild(devToggle);
        devGroup.appendChild(devRow);
        mainContent.appendChild(devGroup);
      } else {
        // Standard accounts see one unified lock panel covering both
        // Recovery and Developer Mode — not one panel per section.
        mainContent.appendChild(adminLockPanel());
      }
    }

    // Developer mode confirmation dialog — built with DOM nodes, tracked
    // for cleanup if the section changes while it's open.
    function showDevModeWarning() {
      return new Promise(resolve => {
        const overlay = createEl('div', {
          style: 'position:fixed;inset:0;z-index:99001;background:rgba(0,0,0,0.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;animation:fadeIn 150ms ease;'
        });
        const ac = mountOverlay(overlay);
        let settled = false;
        const finish = (v) => {
          if (settled) return;
          settled = true;
          dismissOverlay(overlay);
          resolve(v);
        };
        ac.signal.addEventListener('abort', () => finish(null));

        const dialog = createEl('div', {
          style: 'background:var(--bg-elevated,#1b1f23);border:1px solid var(--text-danger,#f85149);border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(248,81,73,0.25);padding:28px;max-width:520px;width:92%;animation:modalIn 200ms ease-out;'
        });

        const header = createEl('div', { style: 'display:flex;align-items:center;gap:12px;margin-bottom:16px;' });
        header.appendChild(createEl('span', { textContent: '\u26A0\uFE0F', style: 'font-size:22px;line-height:1;' }));
        header.appendChild(createEl('div', {
          textContent: _t('settings.system.devWarningTitle'),
          style: 'font-size:17px;font-weight:700;color:var(--text-danger,#f85149);letter-spacing:0.2px;'
        }));
        dialog.appendChild(header);

        const body = createEl('div', {
          style: 'font-size:14px;color:var(--text-secondary,#aaa);line-height:1.55;margin-bottom:18px;white-space:pre-line;max-height:340px;overflow-y:auto;padding-right:4px;'
        });
        body.textContent = _t('settings.system.devWarningBody');
          'Developer Mode is intended solely for development, debugging, and system maintenance. Enable it only when you understand the risks. Leave it disabled during normal use.';
        dialog.appendChild(body);

        const actions = createEl('div', { style: 'display:flex;gap:10px;justify-content:flex-end;' });
        const cancelBtn = createEl('button', { className: 'btn', textContent: _t('common.cancel') });
        const confirmBtn = createEl('button', { className: 'btn btn-danger', textContent: _t('settings.system.turnOnAnyway') });
        actions.append(cancelBtn, confirmBtn);
        dialog.appendChild(actions);
        overlay.appendChild(dialog);

        overlay.addEventListener('click', (e) => {
          if (e.target === overlay) { finish(null); return; }
          const btn = e.target.closest('button');
          if (btn && actions.contains(btn)) {
            finish(btn === confirmBtn ? 'confirm' : null);
          }
        }, { signal: ac.signal });

        confirmBtn.focus();
      });
    }

    // Date and Region
    function renderDateAndRegion() {
      mainContent.appendChild(createEl('h2', { textContent: NovaI18n ? NovaI18n.t('settings.dateRegion.title') : 'Date and Region', style: { marginBottom: '20px' } }));

      const savedRegion = systemSettings.get('region') || navigator.language || 'en-US';
      const currentRegion = REGIONS.some(r => r.code === savedRegion) ? savedRegion : 'en-US';

      const detectedTz = (typeof Intl !== 'undefined' && Intl.DateTimeFormat) ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';
      const savedTimezone = systemSettings.get('timezone') || detectedTz;
      const currentTimezone = TIMEZONES.includes(savedTimezone) ? savedTimezone : detectedTz;

      const t = (key, vars) => NovaI18n ? NovaI18n.t(key, vars) : key;

      // Language Display — the system-wide UI language, switching live
      // through the core NovaI18n engine. Options show each language in its
      // own native name (Español, 日本語, العربية, …) per OS convention.
      const languageGroup = createEl('div', { className: 'nook-group' });
      languageGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: t('settings.dateRegion.language') }));
      const languageRow = createEl('div', { className: 'nook-row' });
      languageRow.appendChild(createEl('label', {
        className: 'nook-row-label',
        htmlFor: 'language-display-select',
        textContent: t('settings.dateRegion.languageDisplay'),
      }));

      const languageSelect = document.createElement('select');
      languageSelect.className = 'input';
      languageSelect.id = 'language-display-select';
      languageSelect.setAttribute('aria-label', t('settings.dateRegion.languageDisplay'));
      const languages = NovaI18n?.getLanguages?.() || [{ code: 'en', nativeName: 'English' }];
      const currentLanguage = NovaI18n?.getLanguage?.() || systemSettings.get('language') || 'en';
      for (const language of languages) {
        const opt = document.createElement('option');
        opt.value = language.code;
        opt.textContent = language.nativeName || language.code;
        opt.selected = language.code === currentLanguage;
        languageSelect.appendChild(opt);
      }
      languageRow.appendChild(languageSelect);
      languageGroup.appendChild(languageRow);
      languageGroup.appendChild(createEl('p', {
        style: 'font-size:11px;color:var(--text-muted);padding:4px 0;',
        textContent: t('settings.dateRegion.languageHint'),
      }));
      languageSelect.addEventListener('change', async () => {
        const selected = languageSelect.value;
        if (NovaI18n?.changeLanguage) {
          try {
            await NovaI18n.changeLanguage(selected);
          } catch (err) {
            console.error('[Settings] Language switch failed:', err);
            Notify.show({
              title: t('common.error'),
              body: String(err?.message || err),
              type: 'error',
              appName: 'Settings'
            });
          }
        } else if (i18n) {
          try { await i18n.changeLanguage(selected); } catch (err) { devLog('i18next changeLanguage failed:', err); }
        }
        // renderContent() re-renders the panel in the new language; the
        // engine's languageChanged fan-out re-renders every other shell
        // surface at the same time.
        renderContent();
      }, { signal: lifecycle.signal });
      mainContent.appendChild(languageGroup);

      // Region select
      const regionGroup = createEl('div', { className: 'nook-group' });
      regionGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: t('settings.dateRegion.region') }));
      const regionRow = createEl('div', { className: 'nook-row' });
      const regionLabel = createEl('label', { className: 'nook-row-label', htmlFor: 'region-select', textContent: t('settings.dateRegion.regionFormat') });
      regionRow.appendChild(regionLabel);

      const regionSelect = document.createElement('select');
      regionSelect.className = 'input';
      regionSelect.id = 'region-select';
      const regionLanguage = typeof NovaI18n !== 'undefined' && typeof NovaI18n.getLanguage === 'function'
        ? NovaI18n.getLanguage()
        : navigator.language || 'en';
      const regionNames = typeof Intl.DisplayNames === 'function'
        ? new Intl.DisplayNames([regionLanguage], { type: 'region' })
        : null;
      for (const r of REGIONS) {
        const opt = document.createElement('option');
        opt.value = r.code;
        const regionCode = r.code.slice(r.code.lastIndexOf('-') + 1);
        opt.textContent = regionNames?.of(regionCode) || r.name;
        if (r.code === currentRegion) opt.selected = true;
        regionSelect.appendChild(opt);
      }
      regionRow.appendChild(regionSelect);
      regionGroup.appendChild(regionRow);
      mainContent.appendChild(regionGroup);

      // Timezone select
      const timezoneSelect = document.createElement('select');
      timezoneSelect.className = 'input';
      timezoneSelect.id = 'timezone-select';
      for (const tz of TIMEZONES) {
        const opt = document.createElement('option');
        opt.value = tz;
        opt.textContent = tz;
        if (tz === currentTimezone) opt.selected = true;
        timezoneSelect.appendChild(opt);
      }
      timezoneSelect.addEventListener('change', () => {
        systemSettings.set('timezone', timezoneSelect.value);
        renderContent();
      }, { signal: lifecycle.signal });

      const timezoneGroup = createEl('div', { className: 'nook-group' });
      timezoneGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: t('settings.dateRegion.timezone') }));
      const timezoneRow = createEl('div', { className: 'nook-row' });
      const tzLabel = createEl('label', { className: 'nook-row-label', htmlFor: 'timezone-select', textContent: t('settings.dateRegion.currentTimezone') });
      timezoneRow.appendChild(tzLabel);
      timezoneRow.appendChild(timezoneSelect);
      timezoneGroup.appendChild(timezoneRow);
      mainContent.appendChild(timezoneGroup);

      regionSelect.addEventListener('change', async () => {
        const selected = regionSelect.value;
        systemSettings.set('region', selected);
        const mappedTz = REGION_TO_TIMEZONE[selected];
        if (mappedTz && TIMEZONES.includes(mappedTz)) {
          systemSettings.set('timezone', mappedTz);
          timezoneSelect.value = mappedTz;
        }
        // Region is the date/currency format locale — the display language
        // is a separate, dedicated control (Language Display) above.
        renderContent();
      }, { signal: lifecycle.signal });

      // Keyboard layout
      const kbGroup = createEl('div', { className: 'nook-group' });
      kbGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: t('settings.dateRegion.keyboardLayout') }));
      const kbRow = createEl('div', { className: 'nook-row' });
      const isLinux = typeof process !== 'undefined' && process.platform === 'linux';
      if (isLinux) {
        const kbSelect = document.createElement('select');
        kbSelect.className = 'input';
        kbSelect.id = 'keyboard-layout-select';
        kbSelect.setAttribute('aria-label', _t('settings.shared.keyboardLayoutAria'));
        const configuredLayout = systemSettings.get('keyboardLayout');
        const savedLayout = KEYBOARD_LAYOUTS.some(layout => layout.code === configuredLayout)
          ? configuredLayout
          : 'us';
        for (const layout of KEYBOARD_LAYOUTS) {
          const option = document.createElement('option');
          option.value = layout.code;
          option.textContent = layout.label;
          option.selected = layout.code === savedLayout;
          kbSelect.appendChild(option);
        }
        const kbLabel = createEl('label', {
          className: 'nook-row-label',
          htmlFor: 'keyboard-layout-select',
          textContent: t('settings.dateRegion.inputLayout')
        });
        kbSelect.addEventListener('change', () => {
          const layout = KEYBOARD_LAYOUTS.find(item => item.code === kbSelect.value);
          if (!layout) return;
          try {
            systemSettings.set('keyboardLayout', layout.code);
            Notify.show({
              title: t('settings.dateRegion.keyboardSavedTitle'),
              body: t('settings.dateRegion.keyboardSavedBody', { layout: layout.label }),
              type: 'success',
              appName: 'Settings'
            });
          } catch (error) {
            console.error('[Settings] Failed to save keyboard layout:', error);
            Notify.show({
              title: t('settings.dateRegion.keyboardNotSavedTitle'),
              body: String(error?.message || error),
              type: 'error',
              appName: 'Settings'
            });
            kbSelect.value = systemSettings.get('keyboardLayout') || 'us';
          }
        }, { signal: lifecycle.signal });
        kbRow.append(kbLabel, kbSelect);
        kbGroup.appendChild(kbRow);
        kbGroup.appendChild(createEl('p', {
          style: 'font-size:11px;color:var(--text-muted);padding:4px 0;',
          textContent: t('settings.dateRegion.restartNote')
        }));
      } else {
        kbRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: t('settings.dateRegion.detectedLayout') }));
        const kbValue = createEl('span', {
          style: 'color:var(--text-primary);font-weight:500;',
          textContent: t('settings.dateRegion.detecting')
        });
        kbRow.appendChild(kbValue);
        kbGroup.appendChild(kbRow);

        if (navigator.keyboard && typeof navigator.keyboard.getLayoutMap === 'function') {
          navigator.keyboard.getLayoutMap().then(map => {
            if (!isAlive()) return;
            const a = map.get('KeyA');
            const q = map.get('KeyQ');
            let detected = 'Unknown';
            if (a === 'a' && q === 'q') detected = 'QWERTY';
            else if (a === 'q' && q === 'a') detected = 'AZERTY';
            else if (a === 'a' && q === 'w') detected = 'QWERTZ';
            else if (a) detected = 'Custom (' + a + ')';
            kbValue.textContent = detected;
          }).catch(() => { if (isAlive()) kbValue.textContent = t('settings.dateRegion.notAvailable'); });
        } else {
          kbValue.textContent = t('settings.dateRegion.notSupported');
        }
      }
      mainContent.appendChild(kbGroup);

      // Live preview
      const previewGroup = createEl('div', { className: 'nook-group' });
      previewGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: t('settings.dateRegion.livePreview') }));
      const previewRow = createEl('div', { style: 'padding:12px 0;font-size:12.5px;color:var(--text-secondary);', id: 'region-preview' });
      previewGroup.appendChild(previewRow);
      mainContent.appendChild(previewGroup);

      function getEffectiveLocale() {
        const i18nLanguage = NovaI18n?.getLanguage?.() || (i18n && typeof i18n.language === 'string' ? i18n.language : null);
        if (i18nLanguage) return i18nLanguage;
        return systemSettings.get('region') || navigator.language || 'en-US';
      }

      function updatePreview(region, timezone) {
        const previewEl = document.getElementById('region-preview');
        if (!previewEl || !isAlive()) return;
        const now = new Date();
        const locale = getEffectiveLocale();
        const tz = timezone || systemSettings.get('timezone');
        const opts = { dateStyle: 'full', timeStyle: 'long' };
        if (tz) opts.timeZone = tz;
        const dateStr = new Intl.DateTimeFormat(locale, opts).format(now);
        // Derive currency from the selected region's country code instead
        // of hardcoding USD, falling back to the locale and then USD.
        const effectiveRegion = region || locale;
        const countryCode = String(effectiveRegion).split('-')[1]?.toUpperCase();
        const currencyCode = (countryCode && REGION_CURRENCY[countryCode]) || 'USD';
        let currencyStr;
        try {
          currencyStr = new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode }).format(1234.56);
        } catch {
          // Intl throws on unrecognized currency codes — fall back to USD
          currencyStr = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(1234.56);
        }
        // Build via DOM nodes — safe even if date/currency strings contained markup
        const dtDiv = createEl('div', { style: 'margin-bottom:8px;' });
        dtDiv.appendChild(createEl('strong', { textContent: t('settings.dateRegion.dateAndTime') }));
        dtDiv.appendChild(document.createTextNode(dateStr));
        const curDiv = createEl('div');
        curDiv.appendChild(createEl('strong', { textContent: t('settings.dateRegion.currency') }));
        curDiv.appendChild(document.createTextNode(currencyStr));
        previewEl.replaceChildren(dtDiv, curDiv);
      }

      updatePreview(currentRegion);
    }

    // Connectivity
    function renderConnectivity() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.connectivity'), style: { marginBottom: '8px' } }));
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.connectivity.subtitle'),
        style: 'margin:0 0 20px;color:var(--text-muted);font-size:13px;'
      }));

      const connectivity = window.NovaByteSystem.hardware.network;
      const statusText = createEl('div', {
        role: 'status',
        'aria-live': 'polite',
        style: 'font-size:13px;color:var(--text-muted);'
      });
      const networkGroup = createEl('section', { className: 'nook-group' });
      networkGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.connectivity.internetConnection') }));
      const networkToggle = createEl('button', {
        className: 'btn btn-sm',
        textContent: _t('settings.connectivity.networkChecking'),
        disabled: true
      });
      const refreshNetwork = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.refreshStatus') });
      const networkControls = createEl('div', { className: 'nook-row', style: 'gap:8px;flex-wrap:wrap;' });
      networkControls.append(networkToggle, refreshNetwork);
      networkGroup.appendChild(networkControls);

      const wifiGroup = createEl('section', { className: 'nook-group' });
      wifiGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.connectivity.internetAndWifi') }));
      const wifiControls = createEl('div', { className: 'nook-row', style: 'gap:8px;flex-wrap:wrap;' });
      const wifiToggle = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.wifiChecking'), disabled: true });
      const wifiScan = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.scanNetworks') });
      const wifiDisconnect = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.disconnectWifi') });
      wifiControls.append(wifiToggle, wifiScan, wifiDisconnect);
      wifiGroup.appendChild(wifiControls);

      const wifiPassword = createEl('input', {
        type: 'password',
        autocomplete: 'current-password',
        placeholder: _t('settings.connectivity.wifiPasswordPlaceholder'),
        'aria-label': _t('settings.connectivity.wifiPasswordAria'),
        style: 'width:100%;max-width:320px;margin:8px 0;'
      });
      wifiGroup.appendChild(wifiPassword);
      const wifiList = createEl('div', { style: 'display:grid;gap:8px;margin-top:8px;' });
      wifiGroup.appendChild(wifiList);

      const bluetoothGroup = createEl('section', { className: 'nook-group' });
      bluetoothGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.connectivity.bluetooth') }));
      const bluetoothControls = createEl('div', { className: 'nook-row', style: 'gap:8px;flex-wrap:wrap;' });
      const bluetoothToggle = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.bluetoothChecking'), disabled: true });
      const bluetoothScan = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.scanDevices') });
      bluetoothControls.append(bluetoothToggle, bluetoothScan);
      bluetoothGroup.appendChild(bluetoothControls);
      const bluetoothList = createEl('div', { style: 'display:grid;gap:8px;margin-top:8px;' });
      bluetoothGroup.appendChild(bluetoothList);

      mainContent.append(statusText, networkGroup, wifiGroup, bluetoothGroup);

      if (!connectivity) {
        statusText.textContent = _t('settings.connectivity.serviceUnavailable');
        return;
      }

      const setStatus = (message, isError = false) => {
        statusText.textContent = message;
        statusText.style.color = isError ? 'var(--text-danger)' : 'var(--text-muted)';
      };
      const runAction = async (action, successMessage) => {
        setStatus(_t('settings.connectivity.working'));
        try {
          await action();
          if (!isAlive()) return;
          await refreshStatus();
          const summary = statusText.textContent;
          setStatus(`${successMessage}${summary ? ` ${summary}` : ''}`);
        } catch (error) {
          if (isAlive()) setStatus(error.message || String(error), true);
        }
      };

      async function refreshStatus() {
        try {
          const status = await connectivity.getStatus();
          if (!isAlive()) return;
          if (!status.supported) {
            setStatus(status.reason);
            return;
          }
          statusText.textContent = _t('settings.connectivity.statusLine', { connectivity: status.connectivity, networkState: status.networkState });
          networkToggle.disabled = status.networkEnabled === null;
          networkToggle.textContent = status.networkEnabled === null
            ? _t('settings.connectivity.networkingUnavailable')
            : _t('settings.connectivity.networkingState', { state: status.networkEnabled ? _t('settings.connectivity.on') : _t('settings.connectivity.off') });
          networkToggle.setAttribute('aria-pressed', String(status.networkEnabled === true));
          wifiToggle.disabled = status.wifiEnabled === null;
          wifiToggle.textContent = status.wifiEnabled === null
            ? _t('settings.connectivity.wifiUnavailable')
            : _t('settings.connectivity.wifiState', { state: status.wifiEnabled ? _t('settings.connectivity.on') : _t('settings.connectivity.off') });
          wifiToggle.setAttribute('aria-pressed', String(status.wifiEnabled === true));
          bluetoothToggle.disabled = status.bluetoothEnabled === null;
          bluetoothToggle.textContent = status.bluetoothEnabled === null
            ? _t('settings.connectivity.bluetoothUnavailable')
            : _t('settings.connectivity.bluetoothState', { state: status.bluetoothEnabled ? _t('settings.connectivity.on') : _t('settings.connectivity.off') });
          bluetoothToggle.setAttribute('aria-pressed', String(status.bluetoothEnabled === true));
          const errors = [status.wifiError, status.bluetoothError].filter(Boolean);
          if (errors.length) setStatus(_t('settings.connectivity.statusLineErrors', { connectivity: status.connectivity, errors: errors.join(' · ') }), true);
        } catch (error) {
          if (isAlive()) setStatus(error.message || String(error), true);
        }
      }

      networkToggle.addEventListener('click', () => {
        const currentlyEnabled = networkToggle.getAttribute('aria-pressed') === 'true';
        void runAction(() => connectivity.setNetworkingEnabled(!currentlyEnabled), _t('settings.connectivity.networkingUpdated'));
      }, { signal: lifecycle.signal });
      refreshNetwork.addEventListener('click', () => { void refreshStatus(); }, { signal: lifecycle.signal });

      wifiToggle.addEventListener('click', () => {
        const currentlyEnabled = wifiToggle.getAttribute('aria-pressed') === 'true';
        void runAction(() => connectivity.setWifiEnabled(!currentlyEnabled), _t('settings.connectivity.wifiUpdated'));
      }, { signal: lifecycle.signal });

      wifiScan.addEventListener('click', async () => {
        wifiScan.disabled = true;
        wifiList.replaceChildren();
        setStatus(_t('settings.connectivity.scanningWifi'));
        try {
          const networks = await connectivity.getWifiNetworks();
          if (!isAlive()) return;
          if (!networks.length) {
            wifiList.appendChild(createEl('div', {
              className: 'nook-row-label',
              textContent: _t('settings.connectivity.noNetworks')
            }));
          }
          for (const network of networks) {
            const row = createEl('div', {
              className: 'nook-row',
              style: 'gap:10px;flex-wrap:wrap;align-items:center;'
            });
            row.appendChild(createEl('span', {
              className: 'nook-row-label',
              textContent: _t('settings.connectivity.networkSummary', { ssid: network.ssid, security: network.security, signal: network.signal })
            }));
            const connect = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.connect') });
            connect.addEventListener('click', () => {
              void runAction(
                () => connectivity.connectWifi(network.ssid, wifiPassword.value),
                _t('settings.connectivity.connectedTo', { name: network.ssid })
              ).finally(() => { if (isAlive()) wifiPassword.value = ''; });
            }, { signal: lifecycle.signal });
            row.appendChild(connect);
            wifiList.appendChild(row);
          }
          setStatus(_t('settings.connectivity.foundNetworks', { count: networks.length }));
        } catch (error) {
          if (isAlive()) setStatus(error.message || String(error), true);
        } finally {
          wifiScan.disabled = false;
        }
      }, { signal: lifecycle.signal });

      wifiDisconnect.addEventListener('click', () => {
        void runAction(() => connectivity.disconnectWifi(), _t('settings.connectivity.wifiDisconnected'));
      }, { signal: lifecycle.signal });

      bluetoothToggle.addEventListener('click', () => {
        const currentlyEnabled = bluetoothToggle.getAttribute('aria-pressed') === 'true';
        void runAction(() => connectivity.setBluetoothEnabled(!currentlyEnabled), _t('settings.connectivity.bluetoothUpdated'));
      }, { signal: lifecycle.signal });

      bluetoothScan.addEventListener('click', async () => {
        bluetoothScan.disabled = true;
        bluetoothList.replaceChildren();
        setStatus(_t('settings.connectivity.scanningBluetooth'));
        try {
          const devices = await connectivity.scanBluetooth();
          if (!isAlive()) return;
          if (!devices.length) {
            bluetoothList.appendChild(createEl('div', {
              className: 'nook-row-label',
              textContent: _t('settings.connectivity.noDevices')
            }));
          }
          for (const device of devices) {
            const row = createEl('div', {
              className: 'nook-row',
              style: 'gap:8px;flex-wrap:wrap;align-items:center;'
            });
            row.appendChild(createEl('span', {
              className: 'nook-row-label',
              textContent: _t('settings.connectivity.deviceSummary', { name: device.name, address: device.address })
            }));
            const pair = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.pair') });
            if (device.paired) {
              const connect = createEl('button', {
                className: 'btn btn-sm',
                textContent: device.connected ? _t('settings.connectivity.connected') : _t('settings.connectivity.connect'),
                disabled: device.connected
              });
              if (!device.connected) {
                connect.addEventListener('click', () => {
                  void runAction(() => connectivity.connectBluetooth(device.address), _t('settings.connectivity.connectedTo', { name: device.name }));
                }, { signal: lifecycle.signal });
              }
              const disconnect = createEl('button', {
                className: 'btn btn-sm',
                textContent: _t('settings.connectivity.disconnect'),
                disabled: !device.connected
              });
              if (device.connected) {
                disconnect.addEventListener('click', () => {
                  void runAction(() => connectivity.disconnectBluetooth(device.address), _t('settings.connectivity.disconnectedFrom', { name: device.name }));
                }, { signal: lifecycle.signal });
              }
              const forget = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.connectivity.forget') });
              forget.addEventListener('click', () => {
                void runAction(() => connectivity.forgetBluetooth(device.address), _t('settings.connectivity.forgot', { name: device.name }));
              }, { signal: lifecycle.signal });
              row.append(connect, disconnect, forget);
            } else {
              pair.addEventListener('click', () => {
                void runAction(async () => {
                  await connectivity.pairBluetooth(device.address);
                  // Pairing alone does not connect. Follow with a
                  // best-effort connect so the success message ("Paired and
                  // connected") is actually true — many devices
                  // auto-connect during pairing, in which case this is a
                  // harmless no-op; a failure here is not a pairing failure.
                  try { await connectivity.connectBluetooth(device.address); } catch (_) { /* auto-connect already underway */ }
                }, _t('settings.connectivity.pairedWith', { name: device.name }));
              }, { signal: lifecycle.signal });
              row.appendChild(pair);
            }
            bluetoothList.appendChild(row);
          }
          setStatus(_t('settings.connectivity.foundDevices', { count: devices.length }));
        } catch (error) {
          if (isAlive()) setStatus(error.message || String(error), true);
        } finally {
          bluetoothScan.disabled = false;
        }
      }, { signal: lifecycle.signal });

      void refreshStatus();
    }

    function renderVpn() {
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.vpn.subtitle'),
        style: 'margin:0 0 20px;color:var(--text-muted);font-size:13px;'
      }));

      const statusText = createEl('div', {
        role: 'status',
        'aria-live': 'polite',
        style: 'font-size:13px;color:var(--text-muted);margin-bottom:12px;'
      });
      const refreshButton = createEl('button', {
        className: 'btn btn-sm',
        textContent: _t('settings.vpn.refresh')
      });

      const deviceGroup = createEl('section', { className: 'nook-group' });
      deviceGroup.appendChild(createEl('div', {
        className: 'nook-group-title',
        textContent: _t('settings.vpn.deviceTitle')
      }));
      deviceGroup.appendChild(createEl('p', {
        textContent: _t('settings.vpn.deviceHint'),
        style: 'margin:0 0 12px;color:var(--text-muted);font-size:13px;'
      }));
      const providerSelect = createEl('select', {
        className: 'form-select',
        'aria-label': _t('settings.vpn.providerAria'),
        style: 'max-width:100%;min-width:0;margin-bottom:12px;'
      });
      const actionRow = createEl('div', {
        className: 'nook-row',
        style: 'gap:8px;flex-wrap:wrap;'
      });
      const deviceToggle = createEl('button', {
        className: 'btn btn-sm',
        textContent: _t('settings.vpn.connect'),
        disabled: true
      });
      actionRow.append(deviceToggle, refreshButton);
      deviceGroup.append(statusText, providerSelect, actionRow);
      mainContent.appendChild(deviceGroup);

      const service = window.NovaVPNService;
      if (!service) {
        statusText.textContent = _t('settings.vpn.unavailable');
        return;
      }

      let currentStatus = { active: false, providerId: null };
      let providers = [];
      const refresh = async () => {
        deviceToggle.disabled = true;
        refreshButton.disabled = true;
        statusText.textContent = _t('settings.vpn.loading');
        try {
          const [status, registeredProviders] = await Promise.all([
            service.getStatus(),
            service.getProviders()
          ]);
          if (!isAlive()) return;
          currentStatus = status;
          providers = registeredProviders.filter((provider) => provider.granted);
          providerSelect.replaceChildren();
          for (const provider of providers) {
            providerSelect.appendChild(createEl('option', {
              value: provider.id,
              textContent: provider.name
            }));
          }
          if (currentStatus.active && providers.some((provider) => provider.id === currentStatus.providerId)) {
            providerSelect.value = currentStatus.providerId;
          }
          statusText.textContent = currentStatus.active
            ? _t('settings.vpn.activeFor', { name: providers.find((provider) => provider.id === currentStatus.providerId)?.name || currentStatus.providerId })
            : _t('settings.vpn.inactive');
          deviceToggle.textContent = currentStatus.active ? _t('settings.vpn.disconnect') : _t('settings.vpn.connect');
          deviceToggle.disabled = !currentStatus.active && !providers.length;
          if (!providers.length) {
            providerSelect.appendChild(createEl('option', {
              value: '',
              textContent: _t('settings.vpn.noProviders')
            }));
            providerSelect.disabled = true;
          } else {
            providerSelect.disabled = false;
          }
        } catch (error) {
          if (!isAlive()) return;
          statusText.textContent = _t('settings.vpn.error', { error: error?.message || String(error) });
          deviceToggle.disabled = true;
        } finally {
          refreshButton.disabled = false;
        }
      };

      refreshButton.addEventListener('click', () => { void refresh(); }, { signal: lifecycle.signal });
      deviceToggle.addEventListener('click', async () => {
        const selectedId = providerSelect.value;
        deviceToggle.disabled = true;
        try {
          if (currentStatus.active) {
            await service.deactivate();
          } else {
            await service.activate(selectedId);
          }
          await refresh();
        } catch (error) {
          statusText.textContent = _t('settings.vpn.error', { error: error?.message || String(error) });
          deviceToggle.disabled = false;
        }
      }, { signal: lifecycle.signal });

      void refresh();
    }

    // Storage
    async function renderStorage() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.storage'), style: { marginBottom: '20px' } }));

      try {
        const est = await navigator.storage.estimate();
        if (!isAlive()) return;

        const usageGroup = createEl('div', { className: 'nook-group' });
        usageGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.storage.usage') }));

        const usedRow = createEl('div', { className: 'nook-row' });
        usedRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.storage.used') }));
        usedRow.appendChild(createEl('span', { textContent: formatBytes(est.usage || 0) }));
        usageGroup.appendChild(usedRow);

        const quotaRow = createEl('div', { className: 'nook-row' });
        quotaRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.storage.quota') }));
        quotaRow.appendChild(createEl('span', { textContent: formatBytes(est.quota || 0) }));
        usageGroup.appendChild(quotaRow);

        const ratio = Math.min(100, (est.usage || 0) / (est.quota || 1) * 100);
        const bar  = createEl('div', { className: 'lens-bar' });
        const fill = createEl('div', { className: 'lens-bar-fill', style: { width: ratio + '%' } });
        bar.appendChild(fill);
        usageGroup.appendChild(bar);
        mainContent.appendChild(usageGroup);
      } catch (err) {
        devLog('storage.estimate() failed:', err);
        mainContent.appendChild(createEl('p', { textContent: _t('settings.storage.unavailable') }));
      }

      // 2026-11-15: per-account disk usage + quota (the Users app's numbers,
      // for the signed-in account; administrators additionally get the
      // machine total and a per-account breakdown). The group is created
      // synchronously so section layout stays stable while it loads.
      const accountGroup = createEl('div', { className: 'nook-group' });
      accountGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.storage.accountUsage') }));
      mainContent.appendChild(accountGroup);
      (async () => {
        let selfUsage = null;
        let adminUsage = null;
        try {
          const sm = window.SessionManager;
          if (typeof sm?.authFetch === 'function') {
            const self = await sm.authFetch('/api/auth/usage');
            if (self?.ok) selfUsage = self.json?.data?.usage ?? self.json?.usage ?? null;
            if (isAdminUser()) {
              const admin = await sm.authFetch('/api/auth/admin/usage');
              if (admin?.ok) adminUsage = admin.json?.data?.usage ?? admin.json?.usage ?? null;
            }
          }
        } catch (err) { devLog('account usage fetch failed:', err); }
        if (!isAlive() || !selfUsage) return;

        const usageRow = (label, used, quota, highlight) => {
          const row = createEl('div', { className: 'nook-row', style: { flexDirection: 'column', alignItems: 'stretch', gap: '4px', background: highlight ? 'color-mix(in srgb,var(--accent) 7%,transparent)' : undefined, borderRadius: highlight ? '8px' : undefined, padding: highlight ? '6px 8px' : undefined } });
          const top = createEl('div', { style: { display: 'flex', justifyContent: 'space-between', width: '100%' } });
          top.appendChild(createEl('span', { className: 'nook-row-label', textContent: label }));
          top.appendChild(createEl('span', { textContent: formatBytes(used) + (quota ? ' / ' + formatBytes(quota) : '') }));
          row.appendChild(top);
          if (quota) {
            const ratio = Math.min(100, used / quota * 100);
            const bar = createEl('div', { className: 'lens-bar', style: { width: '100%' } });
            bar.appendChild(createEl('div', { className: 'lens-bar-fill', style: { width: ratio + '%' } }));
            row.appendChild(bar);
          }
          return row;
        };

        if (Array.isArray(adminUsage) && adminUsage.length) {
          const totalBytes = adminUsage.reduce((sum, u) => sum + (u.usageBytes || 0), 0);
          accountGroup.appendChild(usageRow(_t('settings.storage.totalUsed'), totalBytes, 0, false));
          for (const u of adminUsage) {
            const isSelf = u.uid === selfUsage.uid;
            accountGroup.appendChild(usageRow(
              (u.displayName || u.username || u.uid) + (isSelf ? ' — ' + _t('settings.storage.yourUsage') : ''),
              u.usageBytes || 0, u.quotaBytes || 0, isSelf
            ));
          }
        } else {
          accountGroup.appendChild(usageRow(
            _t('settings.storage.yourUsage'),
            selfUsage.usedBytes || 0, selfUsage.quotaBytes || 0, false
          ));
        }
      })();

      // Per-app storage ledger (the "logical UID" accounting layer).
      // Settings reads AppSandbox.storageLedgerSnapshot() directly — trusted
      // host-tier access; apps can never see each other's numbers over IPC.
      const perAppGroup = createEl('div', { className: 'nook-group' });
      perAppGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.storage.perApp') }));
      perAppGroup.appendChild(createEl('p', {
        textContent: _t('settings.storage.perAppHint'),
        style: { margin: '0 0 8px', opacity: '0.75', fontSize: '12px' },
      }));
      mainContent.appendChild(perAppGroup);
      (async () => {
        let snapshot = null;
        try {
          if (typeof AppSandbox !== 'undefined' && AppSandbox.storageLedgerSnapshot) {
            snapshot = await AppSandbox.storageLedgerSnapshot();
          }
        } catch (err) {
          devLog('storage ledger snapshot failed:', err);
        }
        if (!isAlive()) return;
        const apps = snapshot?.apps || [];
        if (!apps.length) {
          perAppGroup.appendChild(createEl('p', {
            textContent: _t('settings.storage.perAppEmpty'),
            style: { margin: '0', opacity: '0.65', fontSize: '12px' },
          }));
          return;
        }
        for (const app of apps) {
          const knownName = (typeof OS !== 'undefined' && OS.apps?.[app.appId]?.name) || app.appId;
          const row = createEl('div', { className: 'nook-row', style: { alignItems: 'flex-start', flexDirection: 'column', gap: '2px' } });
          const top = createEl('div', { style: { display: 'flex', justifyContent: 'space-between', width: '100%' } });
          top.appendChild(createEl('span', { className: 'nook-row-label', textContent: knownName, title: app.appId }));
          top.appendChild(createEl('span', {
            textContent: formatBytes(app.kvUsage || 0) + ' / ' + formatBytes(app.budgets?.storageQuotaBytes || 0),
          }));
          row.appendChild(top);
          row.appendChild(createEl('div', {
            textContent: _t('settings.storage.ledgerStats', { written: formatBytes(app.bytesWritten || 0), read: formatBytes(app.bytesRead || 0), requests: app.requestCount || 0 }),
            style: { opacity: '0.65', fontSize: '11px' },
          }));
          const barRatio = Math.min(100, (app.kvUsage || 0) / (app.budgets?.storageQuotaBytes || 1) * 100);
          const bar = createEl('div', { className: 'lens-bar', style: { width: '100%' } });
          bar.appendChild(createEl('div', { className: 'lens-bar-fill', style: { width: barRatio + '%' } }));
          row.appendChild(bar);
          perAppGroup.appendChild(row);
        }
      })();

      // Clear data buttons
      const clearGroup = createEl('div', { className: 'nook-group' });
      clearGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.storage.clearData') }));

      const clearCacheBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.storage.clearCache') });
      clearCacheBtn.addEventListener('click', async () => {
        const cleared = [];

        if ('caches' in window) {
          try {
            const cacheNames = await caches.keys();
            if (cacheNames.length) {
              await Promise.all(cacheNames.map(n => caches.delete(n)));
              cleared.push(cacheNames.length > 1
                ? _t('settings.storage.swCaches', { count: cacheNames.length })
                : _t('settings.storage.swCache', { count: cacheNames.length }));
            }
          } catch (err) { devLog('caches.keys() failed:', err); }
        }

        try {
          const tempKeys = Object.keys(localStorage).filter(k =>
            k.includes('_cache') || k.includes('_temp') ||
            k === 'nova_boot_attempts' || k === 'nova_force_recovery'
          );
          if (tempKeys.length) {
            for (const k of tempKeys) localStorage.removeItem(k);
            cleared.push(tempKeys.length > 1
              ? _t('settings.storage.tempKeys', { count: tempKeys.length })
              : _t('settings.storage.tempKey', { count: tempKeys.length }));
          }
          // Registry copies of the same transient boot state (HKNS/system/boot/*).
          if (typeof RegistryBootState !== 'undefined') {
            RegistryBootState.clearFlags('attempts', 'forceRecovery', 'timeoutFlag');
          }
        } catch (err) { devLog('localStorage sweep failed:', err); }

        if (!isAlive()) return;
        if (cleared.length) {
          Notify.show({ title: _t('settings.storage.cacheCleared'), body: _t('settings.storage.removedList', { items: cleared.join(', ') }), type: 'success', appName: 'Settings' });
        } else {
          Notify.show({ title: _t('settings.storage.nothingToClear'), body: _t('settings.storage.cacheEmpty'), type: 'info', appName: 'Settings' });
        }
      }, { signal: lifecycle.signal });
      clearGroup.appendChild(clearCacheBtn);

      const wipeBtn = createEl('button', { className: 'btn btn-danger btn-sm', style: { marginLeft: '8px' }, textContent: _t('settings.storage.wipeAllData') });
      wipeBtn.addEventListener('click', async () => {
        const wipeConfirm = await showModal(_t('settings.storage.wipeAllData'), _t('settings.storage.wipeBody'), [
          { label: _t('common.cancel') }, { label: _t('settings.storage.wipeEverything'), danger: true, value: 'wipe' }
        ]);
        if (!isAlive()) return;
        if (wipeConfirm !== 'wipe') return;
        if (!isAdminUser()) return; // unreachable in practice — the button is admin-gated below
        Notify.show({ title: _t('settings.storage.wiping'), body: _t('settings.storage.wipingBody'), type: 'warning', appName: 'Settings' });
        try {
          // BUG (2026-11-15 audit, finding L2 / AUDIT.md SEC-05): this called
          // window.performFactoryReset() — a function that does not exist
          // anywhere (grep: only NovaFactoryReset does). "Wipe All Data"
          // always threw before wiping anything; the fixed Linux runtime
          // reset in js/core/services/factory-reset.js was never wired up.
          // Call it through its real global, and surface a clear error on
          // non-Linux runtimes (where it deliberately returns false) instead
          // of silently doing nothing.
          if (typeof window.NovaFactoryReset !== 'undefined'
            && typeof window.NovaFactoryReset.performLinuxFactoryReset === 'function') {
            const wiped = await window.NovaFactoryReset.performLinuxFactoryReset();
            if (!wiped) {
              throw new Error('Factory reset is only available on the NBOSP Linux runtime (/home/nbosp)');
            }
          } else {
            throw new Error('Factory reset service is unavailable');
          }
        } catch (err) {
          devLog('Factory reset failed:', err);
          if (isAlive()) Notify.show({ title: _t('settings.storage.resetFailed'), body: err.message, type: 'error', appName: 'Settings' });
        }
      }, { signal: lifecycle.signal });
      if (isAdminUser()) {
        clearGroup.appendChild(wipeBtn);
      } else {
        // 2026-11-15: the factory wipe is an administrator-only action.
        const lockNote = createEl('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: '8px', fontSize: '12px', color: 'var(--text-secondary, #8b949e)' } });
        lockNote.innerHTML = svgIcon('lock', 12) + '<span></span>';
        lockNote.lastElementChild.textContent = _t('settings.adminLock.title');
        clearGroup.appendChild(lockNote);
      }
      mainContent.appendChild(clearGroup);
    }

    // Desktop
    function renderDesktop() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.desktop'), style: { marginBottom: '20px' } }));

      // Wallpaper
      const wallpaperGroup = createEl('div', { className: 'nook-group nook-group--wide' });
      wallpaperGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.desktop.wallpaper') }));

      const presetRow = createEl('div', { className: 'nook-row' });
      presetRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.desktop.presetWallpapers') }));
      const presetContainer = createEl('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;' });

      const savedWallpaperId = systemSettings.get('wallpaperId');
      const currentWallpaperId = systemSettings.get('customWallpaper')
        ? null
        : PRESET_WALLPAPERS.some(wp => wp.id === savedWallpaperId) ? savedWallpaperId : 'stock-blue';

      // Direct references to cards for O(1) visual updates on click
      const wpCards = [];

      PRESET_WALLPAPERS.forEach((wp, idx) => {
        const isActive = currentWallpaperId === wp.id;
        const wpCard = createEl('div', {
          role: 'button',
          tabindex: '0',
          'aria-label': isActive
            ? _t('settings.desktop.wallpaperAriaActive', { name: wp.name })
            : _t('settings.desktop.wallpaperAria', { name: wp.name }),
          'aria-pressed': String(isActive),
          title: wp.name,
          style: 'width:64px;height:48px;border-radius:6px;cursor:pointer;border:2px solid ' + (isActive ? 'var(--accent)' : 'transparent') + ';background:' + wp.gradient + ';transition:all 0.15s;' + (isActive ? 'box-shadow:0 0 0 2px var(--window-bg), 0 0 8px var(--accent);' : 'opacity:0.7;')
        });

        function applyWallpaper() {
          if (systemSettings.set('wallpaperId', wp.id) === false ||
              systemSettings.set('customWallpaper', null) === false ||
              systemSettings.set('customWallpaperName', null) === false) {
            Notify.show({ title: _t('settings.desktop.wallpaperNotChanged'), body: _t('settings.desktop.wallpaperPolicyBody'), type: 'error', appName: 'Settings' });
            return;
          }
          wallpaperName.textContent = _t('settings.desktop.noCustomImage');
          for (let i = 0; i < wpCards.length; i++) {
            const on = i === idx;
            wpCards[i].style.borderColor = on ? 'var(--accent)' : 'transparent';
            wpCards[i].style.boxShadow   = on ? '0 0 0 2px var(--window-bg), 0 0 8px var(--accent)' : 'none';
            wpCards[i].style.opacity     = on ? '1' : '0.7';
            wpCards[i].setAttribute('aria-pressed', String(on));
          }
          Notify.show({ title: _t('settings.desktop.wallpaperChanged'), body: _t('settings.desktop.wallpaperApplied', { name: wp.name }), type: 'success', appName: 'Settings' });
        }

        wpCard.addEventListener('click', applyWallpaper, { signal: lifecycle.signal });
        wpCard.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); applyWallpaper(); }
        }, { signal: lifecycle.signal });

        wpCards.push(wpCard);
        presetContainer.appendChild(wpCard);
      });

      presetRow.appendChild(presetContainer);
      wallpaperGroup.appendChild(presetRow);

      const wallpaperRow = createEl('div', { className: 'nook-row', style: 'margin-top:16px;' });
      wallpaperRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.desktop.customImage') }));
      const wallpaperName = createEl('span', {
        id: 'custom-wallpaper-name',
        textContent: systemSettings.get('customWallpaper')
          ? (systemSettings.get('customWallpaperName') || _t('settings.desktop.customImageFallback'))
          : _t('settings.desktop.noCustomImage'),
        style: 'margin-left:8px;color:var(--text-secondary);font-size:12px;'
      });

      const wallpaperBtn = createEl('button', { className: 'btn btn-sm', id: 'wallpaper-upload', textContent: _t('settings.desktop.chooseImage') });
      wallpaperBtn.addEventListener('click', async () => {
        const file = await SystemDialogs.open({
          title: _t('settings.desktop.chooseWallpaper'),
          filter: (name, isDir) => isDir || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name),
        });
        if (!file || !isAlive()) return;
        const bytes = typeof file.content === 'string' ? Buffer.from(file.content, 'utf8') : Buffer.from(file.content);
        const mime = file.mimeType && file.mimeType.startsWith('image/') ? file.mimeType : 'image/png';
        const dataUrl = `data:${mime};base64,${bytes.toString('base64')}`;
        try {
          if (systemSettings.set('customWallpaper', dataUrl) === false ||
              systemSettings.set('customWallpaperName', file.name) === false ||
              systemSettings.set('wallpaperId', null) === false) {
            Notify.show({ title: _t('settings.desktop.wallpaperNotChanged'), body: _t('settings.desktop.wallpaperPolicyBody'), type: 'error', appName: 'Settings' });
            return;
          }
        } catch (error) {
          Notify.show({ title: _t('settings.desktop.wallpaperNotChanged'), body: error?.message || _t('settings.desktop.imageNotSupported'), type: 'error', appName: 'Settings' });
          return;
        }
        wallpaperName.textContent = file.name;
        Notify.show({ title: _t('settings.desktop.wallpaperChanged'), body: _t('settings.desktop.customWallpaperApplied'), type: 'success', appName: 'Settings' });
      }, { signal: lifecycle.signal });
      wallpaperRow.appendChild(wallpaperBtn);
      wallpaperRow.appendChild(wallpaperName);

      const resetBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.desktop.resetToDefault'), style: { marginLeft: '8px' } });
      resetBtn.addEventListener('click', () => {
        if (systemSettings.set('customWallpaper', null) === false ||
            systemSettings.set('customWallpaperName', null) === false ||
            systemSettings.set('wallpaperId', 'stock-blue') === false) {
          Notify.show({ title: _t('settings.desktop.wallpaperNotChanged'), body: _t('settings.desktop.wallpaperPolicyBody'), type: 'error', appName: 'Settings' });
          return;
        }
        wallpaperName.textContent = _t('settings.desktop.noCustomImage');
        for (let i = 0; i < wpCards.length; i++) {
          const on = i === 0;
          wpCards[i].style.borderColor = on ? 'var(--accent)' : 'transparent';
          wpCards[i].style.boxShadow   = on ? '0 0 0 2px var(--window-bg), 0 0 8px var(--accent)' : 'none';
          wpCards[i].style.opacity     = on ? '1' : '0.7';
          wpCards[i].setAttribute('aria-pressed', String(on));
        }
        Notify.show({ title: _t('settings.desktop.wallpaperReset'), body: _t('settings.desktop.defaultRestored'), type: 'success', appName: 'Settings' });
      }, { signal: lifecycle.signal });
      wallpaperRow.appendChild(resetBtn);
      wallpaperGroup.appendChild(wallpaperRow);
      mainContent.appendChild(wallpaperGroup);

      const lockWallpaperGroup = createEl('div', { className: 'nook-group nook-group--wide', style: { marginTop: '16px' } });
      lockWallpaperGroup.appendChild(createEl('div', {
        className: 'nook-group-title',
        textContent: `${_t('settings.desktop.wallpaper')} - Lock screen`,
      }));
      const lockPresetRow = createEl('div', { className: 'nook-row' });
      lockPresetRow.appendChild(createEl('span', {
        className: 'nook-row-label',
        textContent: _t('settings.desktop.presetWallpapers'),
      }));
      const lockPresetContainer = createEl('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;' });
      const lockWallpaperCards = [];
      const storedLockWallpaperId = systemSettings.get('lockWallpaperId');
      const storedLockCustomWallpaper = systemSettings.get('lockCustomWallpaper');
      let selectedLockWallpaperId = !storedLockCustomWallpaper && PRESET_WALLPAPERS.some(wp => wp.id === storedLockWallpaperId)
        ? storedLockWallpaperId
        : storedLockCustomWallpaper ? null : 'stock-blue';
      let resetLockButton;

      PRESET_WALLPAPERS.forEach((wp) => {
        const isActive = selectedLockWallpaperId === wp.id;
        const card = createEl('div', {
          role: 'button',
          tabindex: '0',
          'aria-label': `${_t('settings.desktop.wallpaperAria', { name: wp.name })} (Lock screen)`,
          'aria-pressed': String(isActive),
          title: wp.name,
          style: 'width:64px;height:48px;border-radius:6px;cursor:pointer;border:2px solid ' +
            (isActive ? 'var(--accent)' : 'transparent') + ';background:' + wp.gradient +
            ';transition:all 0.15s;' + (isActive ? 'box-shadow:0 0 0 2px var(--window-bg), 0 0 8px var(--accent);' : 'opacity:0.7;'),
        });

        const chooseLockWallpaper = () => {
          if (systemSettings.set('lockCustomWallpaper', null) === false ||
              systemSettings.set('lockCustomWallpaperName', null) === false ||
              systemSettings.set('lockWallpaperId', wp.id) === false) {
            Notify.show({
              title: _t('settings.desktop.wallpaperNotChanged'),
              body: _t('settings.desktop.wallpaperPolicyBody'),
              type: 'error',
              appName: 'Settings',
            });
            return;
          }
          selectedLockWallpaperId = wp.id;
          lockCustomDetails.querySelector('.nook-row-desc').textContent = _t('settings.desktop.noCustomImage');
          resetLockButton.style.display = 'none';
          for (const [index, lockCard] of lockWallpaperCards.entries()) {
            const active = PRESET_WALLPAPERS[index].id === selectedLockWallpaperId;
            lockCard.style.borderColor = active ? 'var(--accent)' : 'transparent';
            lockCard.style.boxShadow = active ? '0 0 0 2px var(--window-bg), 0 0 8px var(--accent)' : 'none';
            lockCard.style.opacity = active ? '1' : '0.7';
            lockCard.setAttribute('aria-pressed', String(active));
          }
        };
        card.addEventListener('click', chooseLockWallpaper, { signal: lifecycle.signal });
        card.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            chooseLockWallpaper();
          }
        }, { signal: lifecycle.signal });
        lockWallpaperCards.push(card);
        lockPresetContainer.appendChild(card);
      });

      lockPresetRow.appendChild(lockPresetContainer);
      lockWallpaperGroup.appendChild(lockPresetRow);

      const lockCustomRow = createEl('div', { className: 'nook-row nook-lock-wallpaper-custom' });
      const lockCustomDetails = createEl('div', { className: 'nook-lock-wallpaper-info' });
      lockCustomDetails.append(
        createEl('span', { className: 'nook-row-label', textContent: _t('settings.desktop.customImage') }),
        createEl('span', {
          className: 'nook-row-desc',
          textContent: storedLockCustomWallpaper
            ? (systemSettings.get('lockCustomWallpaperName') || _t('settings.desktop.customImageFallback'))
            : _t('settings.desktop.noCustomImage'),
        })
      );
      const lockCustomActions = createEl('div', { className: 'nook-lock-wallpaper-actions' });
      const lockUploadButton = createEl('button', {
        className: 'btn btn-sm',
        textContent: _t('settings.desktop.chooseImage'),
      });
      lockUploadButton.addEventListener('click', async () => {
        const file = await SystemDialogs.open({
          title: _t('settings.desktop.chooseWallpaper'),
          filter: (name, isDir) => isDir || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name),
        });
        if (!file || !isAlive()) return;
        try {
          const bytes = typeof file.content === 'string'
            ? new TextEncoder().encode(file.content)
            : new Uint8Array(file.content);
          const mime = file.mimeType?.startsWith('image/') ? file.mimeType : 'image/png';
          const base64 = typeof Buffer !== 'undefined'
            ? Buffer.from(bytes).toString('base64')
            : btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
          const image = `data:${mime};base64,${base64}`;
          if (systemSettings.set('lockCustomWallpaper', image) === false ||
              systemSettings.set('lockCustomWallpaperName', file.name) === false ||
              systemSettings.set('lockWallpaperId', null) === false) {
            throw new Error(_t('settings.desktop.wallpaperPolicyBody'));
          }
          lockCustomDetails.querySelector('.nook-row-desc').textContent = file.name;
          resetLockButton.style.display = '';
          selectedLockWallpaperId = null;
          lockWallpaperCards.forEach((card) => {
            card.setAttribute('aria-pressed', 'false');
            card.style.borderColor = 'transparent';
            card.style.boxShadow = 'none';
            card.style.opacity = '0.7';
          });
        } catch (error) {
          Notify.show({
            title: _t('settings.desktop.wallpaperNotChanged'),
            body: error?.message || _t('settings.desktop.imageNotSupported'),
            type: 'error',
            appName: 'Settings',
          });
        }
      }, { signal: lifecycle.signal });
      lockCustomActions.appendChild(lockUploadButton);
      resetLockButton = createEl('button', {
        className: 'btn btn-sm',
        textContent: _t('settings.desktop.resetToDefault'),
        style: { display: storedLockCustomWallpaper ? '' : 'none' },
      });
      resetLockButton.addEventListener('click', () => {
        if (systemSettings.set('lockCustomWallpaper', null) === false ||
            systemSettings.set('lockCustomWallpaperName', null) === false ||
            systemSettings.set('lockWallpaperId', 'stock-blue') === false) {
          Notify.show({
            title: _t('settings.desktop.wallpaperNotChanged'),
            body: _t('settings.desktop.wallpaperPolicyBody'),
            type: 'error',
            appName: 'Settings',
          });
          return;
        }
        lockCustomDetails.querySelector('.nook-row-desc').textContent = _t('settings.desktop.noCustomImage');
        selectedLockWallpaperId = 'stock-blue';
        lockWallpaperCards.forEach((card, index) => {
          const active = index === 0;
          card.setAttribute('aria-pressed', String(active));
          card.style.borderColor = active ? 'var(--accent)' : 'transparent';
          card.style.boxShadow = active ? '0 0 0 2px var(--window-bg), 0 0 8px var(--accent)' : 'none';
          card.style.opacity = active ? '1' : '0.7';
        });
        resetLockButton.style.display = 'none';
      }, { signal: lifecycle.signal });
      lockCustomActions.appendChild(resetLockButton);
      lockCustomRow.append(lockCustomDetails, lockCustomActions);
      lockWallpaperGroup.appendChild(lockCustomRow);
      mainContent.appendChild(lockWallpaperGroup);

      // Taskbar
      const clockGroup = createEl('div', { className: 'nook-group' });
      clockGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.desktop.taskbar') }));

      const tbClockRow = buildToggleRow({
        rowClass: 'nook-toggle-row',
        labelText: _t('settings.desktop.showClock'),
        ariaLabel: _t('settings.desktop.toggleClockAria'),
        checked: systemSettings.get('showTaskbarClock') !== false,
        signal: lifecycle.signal,
        onChange: (next) => {
          systemSettings.set('showTaskbarClock', next);
          const clockEl = document.getElementById('tray-clock');
          if (clockEl) clockEl.style.display = next ? 'flex' : 'none';
        },
      });
      clockGroup.appendChild(tbClockRow);

      // Taskbar size
      const sizeRow = createEl('div', { className: 'nook-row' });
      sizeRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.desktop.size') }));
      const currentSize = systemSettings.get('taskbarSize') || 'normal';
      for (const sz of TASKBAR_SIZES) {
        const active = currentSize === sz.value;
        const btn = createEl('button', {
          className: 'btn btn-sm' + (active ? ' btn-primary' : ''),
          textContent: _t(sz.labelKey), style: { marginRight: '8px' },
          'aria-pressed': String(active)
        });
        btn.addEventListener('click', () => {
          systemSettings.set('taskbarSize', sz.value);
          renderContent();
        }, { signal: lifecycle.signal });
        sizeRow.appendChild(btn);
      }
      clockGroup.appendChild(sizeRow);
      disableBundledLauncherControls(clockGroup, getThirdPartyHomeApp());

      mainContent.appendChild(clockGroup);
    }

    // Accessibility
    function renderAccessibility() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.accessibility'), style: { marginBottom: '20px' } }));

      // Reduce Motion
      const motionGroup = createEl('div', { className: 'nook-group' });
      motionGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.accessibility.motion') }));
      const motionRow = buildToggleRow({
        rowClass: 'nook-toggle-row',
        labelText: _t('settings.accessibility.reduceMotion'),
        ariaLabel: _t('settings.accessibility.toggleMotionAria'),
        checked: !!systemSettings.get('reduceMotion'),
        signal: lifecycle.signal,
        onChange: (next) => systemSettings.set('reduceMotion', next),
      });
      motionGroup.appendChild(motionRow);
      mainContent.appendChild(motionGroup);

      // Transparency
      const transparencyGroup = createEl('div', { className: 'nook-group' });
      transparencyGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.accessibility.transparency') }));
      const transparencyRow = buildToggleRow({
        rowClass: 'nook-toggle-row',
        labelText: _t('settings.accessibility.removeTransparency'),
        ariaLabel: _t('settings.accessibility.toggleTransparencyAria'),
        checked: !!systemSettings.get('removeTransparency'),
        signal: lifecycle.signal,
        onChange: (next) => systemSettings.set('removeTransparency', next),
      });
      transparencyGroup.appendChild(transparencyRow);
      mainContent.appendChild(transparencyGroup);
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.accessibility.transparencyHint'),
        style: { color: 'var(--text-secondary)', fontSize: '12px', marginTop: '-8px', marginBottom: '20px' }
      }));

      // Icon Size
      const iconSizeGroup = createEl('div', { className: 'nook-group' });
      iconSizeGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.accessibility.iconSize') }));
      const currentIconSize = Number(systemSettings.get('desktopIconSize')) || 84;
      for (const opt of ICON_SIZES) {
        const row = createEl('div', { className: 'nook-row' });
        row.appendChild(createEl('span', { textContent: _t(opt.labelKey) }));
        const active = currentIconSize === opt.value;
        const btn = createEl('button', {
          className: 'btn btn-sm' + (active ? ' btn-primary' : ''),
          textContent: active ? _t('settings.shared.active') : _t('common.select'),
          'aria-pressed': String(active)
        });
        btn.addEventListener('click', () => {
          systemSettings.set('desktopIconSize', opt.value);
          renderContent();
        }, { signal: lifecycle.signal });
        row.appendChild(btn);
        iconSizeGroup.appendChild(row);
      }
      disableBundledLauncherControls(iconSizeGroup, getThirdPartyHomeApp());
      mainContent.appendChild(iconSizeGroup);
    }

    // Notifications
    function renderNotifications() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.notifications'), style: { marginBottom: '4px' } }));
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.notifications.subtitle'),
        style: { color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '20px' }
      }));

      // Do Not Disturb
      const dndGroup = createEl('div', { className: 'nook-group' });
      dndGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.notifications.dnd') }));
      const dndRow = buildToggleRow({
        rowClass: 'nook-toggle-row',
        labelText: _t('settings.notifications.hideToasts'),
        ariaLabel: _t('settings.notifications.toggleDndAria'),
        checked: !!OS.dnd,
        signal: lifecycle.signal,
        onChange: (next) => {
          OS.dnd = next;
          systemSettings.set('doNotDisturb', next);
        },
      });
      dndGroup.appendChild(dndRow);
      mainContent.appendChild(dndGroup);
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.notifications.dndHint'),
        style: { color: 'var(--text-secondary)', fontSize: '12px', marginTop: '-8px', marginBottom: '20px' }
      }));

      // Notification channels
      mainContent.appendChild(createEl('h3', { textContent: _t('settings.notifications.appChannels'), style: { marginBottom: '8px' } }));
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.notifications.channelsHint'),
        style: { color: 'var(--text-secondary)', fontSize: '12px', marginBottom: '14px' }
      }));

      const notify = (typeof Notify !== 'undefined' && Notify.listAppsWithChannels) ? Notify : null;
      if (!notify) {
        const warn = createEl('div', { style: 'padding:16px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;color:var(--text-secondary);font-size:13px;' });
        warn.textContent = _t('settings.notifications.systemUnavailable');
        mainContent.appendChild(warn);
        return;
      }

      const devMode = !!systemSettings.get('devMode');
      const appIds = notify.listAppsWithChannels().filter(id => {
        if (devMode) return true;
        return !OS.apps?.[id]?.devOnly;
      }).sort();

      if (!appIds.length) {
        const empty = createEl('div', {
          style: 'padding:16px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;color:var(--text-muted);font-size:13px;'
        });
        empty.textContent = _t('settings.notifications.noChannels');
        mainContent.appendChild(empty);
        return;
      }

      // Segmented importance picker per channel, matching the button-group
      // pattern used elsewhere (Icon Size, taskbar size). Values mirror the
      // channel importance model in notifications/service.js.
      const IMPORTANCE_OPTIONS = [
        { value: 'none',    labelKey: 'settings.notifications.levelOff',   titleKey: 'settings.notifications.levelOffTitle' },
        { value: 'low',     labelKey: 'settings.notifications.levelLow',   titleKey: 'settings.notifications.levelLowTitle' },
        { value: 'default', labelKey: 'settings.notifications.levelNorm',  titleKey: 'settings.notifications.levelNormTitle' },
        { value: 'high',    labelKey: 'settings.notifications.levelHigh',  titleKey: 'settings.notifications.levelHighTitle' }
      ];

      for (const appId of appIds) {
        const entry   = OS.apps?.[appId];
        const appName = entry?.name || appId;
        const channels = notify.listChannels(appId);

        const card = createEl('div', {
          style: 'background:var(--bg-elevated);border:1px solid var(--border);border-radius:10px;margin-bottom:12px;overflow:hidden;'
        });
        const header = createEl('div', { style: 'display:flex;align-items:center;justify-content:space-between;padding:12px 14px;' });
        header.appendChild(createEl('div', { style: 'font-weight:600;font-size:13px;', textContent: appName }));
        const resetBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.notifications.reset') });
        resetBtn.addEventListener('click', () => {
          // Clear every override for this app — channels fall back to the
          // importances the developer declared.
          for (const ch of channels) notify.setChannelOverride(appId, ch.id, null);
          renderContent();
        }, { signal: lifecycle.signal });
        header.appendChild(resetBtn);
        card.appendChild(header);

        for (const ch of channels) {
          const row = createEl('div', { style: 'display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid var(--border-subtle);' });
          const info = createEl('div', { style: 'flex:1;min-width:0;' });
          info.appendChild(createEl('div', { style: 'font-size:13px;', textContent: ch.name }));
          if (ch.description) {
            info.appendChild(createEl('div', { style: 'font-size:11px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', textContent: ch.description }));
          }
          row.appendChild(info);

          const group = createEl('div', { style: 'display:flex;gap:6px;flex-shrink:0;' });
          for (const opt of IMPORTANCE_OPTIONS) {
            const active = ch.importance === opt.value;
            const btn = createEl('button', {
              className: 'btn btn-sm' + (active ? ' btn-primary' : ''),
              textContent: _t(opt.labelKey),
              title: _t(opt.titleKey),
              'aria-pressed': String(active)
            });
            btn.addEventListener('click', () => {
              if (active) return;
              // Picking the channel's own declared importance clears the
              // override entirely, so a future app-side declaration wins
              // again instead of being pinned by the user's old choice.
              if (opt.value === ch.declaredImportance) {
                notify.setChannelOverride(appId, ch.id, null);
              } else {
                notify.setChannelOverride(appId, ch.id, { enabled: ch.enabled, importance: opt.value });
              }
              renderContent();
            }, { signal: lifecycle.signal });
            group.appendChild(btn);
          }
          row.appendChild(group);
          card.appendChild(row);
        }
        mainContent.appendChild(card);
      }
    }

    // Autofill — the built-in vault and the apps that offer their own records
    const AUTOFILL_KINDS = [
      { kind: 'password', labelKey: 'settings.autofill.kindPassword', icon: 'lock' },
      { kind: 'card',     labelKey: 'settings.autofill.kindCard',     icon: 'archive' },
      { kind: 'address',  labelKey: 'settings.autofill.kindAddress',  icon: 'users' },
    ];
    // What the editor asks for, per kind. `secret` fields are masked in the
    // editor until the user reveals them and never shown in the clear in the
    // list.
    const AUTOFILL_FIELDS = {
      password: [
        { name: 'username', labelKey: 'settings.autofill.fieldUsername' },
        { name: 'password', labelKey: 'settings.autofill.fieldPassword', secret: true },
      ],
      card: [
        { name: 'cc-name',    labelKey: 'settings.autofill.fieldCcName' },
        { name: 'cc-number',  labelKey: 'settings.autofill.fieldCcNumber', secret: true },
        { name: 'cc-exp',     labelKey: 'settings.autofill.fieldCcExp' },
        { name: 'cc-csc',     labelKey: 'settings.autofill.fieldCcCsc', secret: true },
      ],
      address: [
        { name: 'name',            labelKey: 'settings.autofill.fieldName' },
        { name: 'street-address',  labelKey: 'settings.autofill.fieldStreet' },
        { name: 'address-level2',  labelKey: 'settings.autofill.fieldCity' },
        { name: 'postal-code',     labelKey: 'settings.autofill.fieldPostalCode' },
        { name: 'country-name',    labelKey: 'settings.autofill.fieldCountry' },
        { name: 'tel',             labelKey: 'settings.autofill.fieldPhone' },
        { name: 'email',           labelKey: 'settings.autofill.fieldEmail' },
      ],
    };
    // Fields never shown in the clear in the list.
    const AUTOFILL_SECRET_FIELD = /pass|secret|pin|cvv|csc|security.?code|otp|token|^cc-number$/i;
    const AUTOFILL_INPUT_STYLE = 'flex:1;min-width:0;padding:8px 10px;font:inherit;border-radius:8px;border:1px solid var(--border);background:var(--bg-sunken);color:var(--text-primary);';

    function autofillVaultKit() {
      const kit = typeof SandboxHostServicesKit !== 'undefined' ? SandboxHostServicesKit : null;
      return kit && typeof kit.AutofillVault?.list === 'function' ? kit.AutofillVault : null;
    }

    function autofillKindOf(entry) {
      return AUTOFILL_KINDS.find(item => item.kind === entry?.kind) || AUTOFILL_KINDS[0];
    }

    function autofillEntryTitle(entry) {
      if (entry.title) return entry.title;
      const shown = Object.entries(entry.fields || {}).find(([name]) => !AUTOFILL_SECRET_FIELD.test(name));
      return shown ? shown[1] : _t('settings.autofill.untitled');
    }

    function autofillEntrySubtitle(entry) {
      const names = (AUTOFILL_FIELDS[entry.kind] || [])
        .filter(field => entry.fields?.[field.name])
        .map(field => _t(field.labelKey));
      return names.join(' · ');
    }

    // One editable field: a label and an input; secret fields can be revealed.
    function autofillFieldInput(field, value, signal) {
      const wrap = createEl('label', { style: 'display:block;margin:10px 0 0;font-size:12px;color:var(--text-secondary);' });
      const row = createEl('div', { style: 'display:flex;gap:6px;align-items:center;margin-top:4px;' });
      const input = createEl('input', {
        type: field.secret ? 'password' : 'text',
        value: value || '',
        autocomplete: 'off',
        spellcheck: 'false',
        'data-autofill-field': field.name,
        'aria-label': _t(field.labelKey),
        style: AUTOFILL_INPUT_STYLE,
      });
      row.appendChild(input);
      if (field.secret) {
        const reveal = createEl('button', { type: 'button', className: 'btn btn-sm', textContent: _t('settings.autofill.reveal'), 'aria-pressed': 'false' });
        reveal.addEventListener('click', () => {
          const show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          reveal.textContent = _t(show ? 'settings.autofill.hide' : 'settings.autofill.reveal');
          reveal.setAttribute('aria-pressed', String(show));
        }, { signal });
        row.appendChild(reveal);
      }
      wrap.append(createEl('span', { textContent: _t(field.labelKey) }), row);
      return wrap;
    }

    // The add/edit dialog. Resolves to { kind, title, fields } with the raw
    // values (empty ones dropped), or null when cancelled.
    function autofillEditDialog(kind, entry = null) {
      const editing = !!entry?.id;
      const body = createEl('div', { 'data-autofill-editor': kind });
      const titleRow = autofillFieldInput({ name: '__title', labelKey: 'settings.autofill.fieldTitle' }, entry?.title || '', new AbortController().signal);
      titleRow.querySelector('input').removeAttribute('data-autofill-field');
      body.appendChild(titleRow);
      for (const field of AUTOFILL_FIELDS[kind]) {
        body.appendChild(autofillFieldInput(field, entry?.fields?.[field.name] || '', new AbortController().signal));
      }
      return showModal(editing ? _t('settings.autofill.edit') : _t('settings.autofill.addItem'), body, [
        { label: _t('common.cancel'), value: null },
        { label: _t('common.save'), primary: true, value: '__MODAL_SUBMIT_CUSTOM__' },
      ], null, '', {
        collect: () => {
          const fields = {};
          for (const input of body.querySelectorAll('input[data-autofill-field]')) {
            const value = input.value.trim();
            if (value) fields[input.getAttribute('data-autofill-field')] = value;
          }
          return { kind, title: titleRow.querySelector('input').value.trim(), fields };
        },
      });
    }

    async function autofillSaveEntry(vault, prior, draft) {
      if (!draft || !Object.keys(draft.fields || {}).length) {
        await showModal(_t('settings.autofill.addItem'), _t('settings.autofill.invalid'));
        return false;
      }
      try {
        await vault.put({ id: prior?.id, kind: draft.kind, title: draft.title, fields: draft.fields, createdAt: prior?.createdAt });
        if (typeof Notify !== 'undefined' && Notify.show) {
          Notify.show({ title: _t('settings.autofill.saved'), appName: OS.apps?.['com.nbosp.settings']?.name || 'Settings' });
        }
        return true;
      } catch (error) {
        devLog('autofill vault save failed', error);
        await showModal(_t('settings.autofill.addItem'), _t('settings.autofill.saveFailed'));
        return false;
      }
    }

    function renderAutofill() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.autofill'), style: { marginBottom: '4px' } }));
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.autofill.sub'),
        style: { color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '20px' }
      }));

      const vault = autofillVaultKit();
      if (!vault) {
        const warn = createEl('div', { style: 'padding:16px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;color:var(--text-secondary);font-size:13px;' });
        warn.textContent = _t('settings.autofill.systemUnavailable');
        mainContent.appendChild(warn);
        return;
      }

      // Master switch
      const switchGroup = createEl('div', { className: 'nook-group nook-group--wide' });
      switchGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.autofill.enabled') }));
      switchGroup.appendChild(buildToggleRow({
        rowClass: 'nook-toggle-row',
        labelText: _t('settings.autofill.enabled'),
        ariaLabel: _t('settings.autofill.enabled'),
        checked: vault.isEnabled(),
        signal: lifecycle.signal,
        onChange: (next) => { vault.setEnabled(next); renderContent(); },
      }));
      switchGroup.appendChild(createEl('p', {
        textContent: _t('settings.autofill.enabledHint'),
        style: { color: 'var(--text-secondary)', fontSize: '12px', margin: '6px 0 0' }
      }));
      mainContent.appendChild(switchGroup);

      // Vault
      const vaultGroup = createEl('div', { className: 'nook-group', 'data-autofill-vault': '' });
      vaultGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.autofill.vaultTitle') }));
      vaultGroup.appendChild(createEl('p', {
        textContent: _t('settings.autofill.vaultHint'),
        style: { color: 'var(--text-secondary)', fontSize: '12px', margin: '0 0 10px' }
      }));
      const toolbar = createEl('div', { style: 'display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap;' });
      const search = createEl('input', {
        type: 'search', placeholder: _t('settings.autofill.search'), 'aria-label': _t('settings.autofill.search'), autocomplete: 'off',
        style: 'flex:1;min-width:120px;padding:6px 10px;font:inherit;font-size:13px;border-radius:8px;border:1px solid var(--border);background:var(--bg-sunken);color:var(--text-primary);'
      });
      const addButtons = createEl('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;' });
      for (const item of AUTOFILL_KINDS) {
        const btn = createEl('button', { className: 'btn btn-sm', textContent: `+ ${_t(item.labelKey)}` });
        btn.addEventListener('click', async () => {
          const draft = await autofillEditDialog(item.kind);
          if (draft && await autofillSaveEntry(vault, null, draft)) renderContent();
        }, { signal: lifecycle.signal });
        addButtons.appendChild(btn);
      }
      toolbar.append(search, addButtons);
      vaultGroup.appendChild(toolbar);
      const list = createEl('div', { role: 'list', 'aria-label': _t('settings.autofill.vaultTitle') });
      vaultGroup.appendChild(list);
      mainContent.appendChild(vaultGroup);

      let currentEntries = [];
      const renderList = () => {
        if (!isAlive()) return;
        list.replaceChildren();
        const needle = String(search.value || '').trim().toLowerCase();
        const shown = currentEntries.filter(entry => !needle
          || autofillEntryTitle(entry).toLowerCase().includes(needle)
          || Object.values(entry.fields || {}).some(value => String(value).toLowerCase().includes(needle)));
        if (!shown.length) {
          list.appendChild(createEl('div', {
            style: 'padding:16px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;color:var(--text-muted);font-size:13px;',
            textContent: currentEntries.length ? _t('settings.autofill.noMatches') : _t('settings.autofill.vaultEmpty')
          }));
          return;
        }
        for (const entry of shown) {
          const row = createEl('div', { role: 'listitem', style: 'display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--border-subtle);border-radius:8px;margin-bottom:6px;' });
          const icon = createEl('span', { style: 'display:inline-flex;color:var(--text-secondary);flex-shrink:0;', 'aria-hidden': 'true' });
          icon.innerHTML = svgIcon(autofillKindOf(entry).icon, 16);
          const info = createEl('div', { style: 'flex:1;min-width:0;' });
          info.appendChild(createEl('div', { style: 'font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', textContent: autofillEntryTitle(entry) }));
          const subtitle = autofillEntrySubtitle(entry);
          info.appendChild(createEl('div', { style: 'font-size:11px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', textContent: `${_t(autofillKindOf(entry).labelKey)}${subtitle ? ' · ' + subtitle : ''}` }));
          const title = autofillEntryTitle(entry);
          const editBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.autofill.edit'), 'aria-label': `${_t('settings.autofill.edit')} ${title}` });
          editBtn.addEventListener('click', async () => {
            const draft = await autofillEditDialog(entry.kind, entry);
            if (draft && await autofillSaveEntry(vault, entry, draft)) renderContent();
          }, { signal: lifecycle.signal });
          const deleteBtn = createEl('button', { className: 'btn btn-sm btn-danger', textContent: _t('settings.autofill.delete'), 'aria-label': `${_t('settings.autofill.delete')} ${title}` });
          deleteBtn.addEventListener('click', async () => {
            const confirmed = await showModal(_t('settings.autofill.deleteTitle'), _t('settings.autofill.deleteBody', { title }), [
              { label: _t('common.cancel'), value: null },
              { label: _t('settings.autofill.delete'), value: true, danger: true },
            ]);
            if (!confirmed) return;
            try {
              await vault.remove(entry.id);
            } catch (error) {
              devLog('autofill vault delete failed', error);
              await showModal(_t('settings.autofill.deleteTitle'), _t('settings.autofill.deleteFailed'));
              return;
            }
            renderContent();
          }, { signal: lifecycle.signal });
          row.append(icon, info, editBtn, deleteBtn);
          list.appendChild(row);
        }
        if (currentEntries.length > 1) {
          const clearRow = createEl('div', { style: 'display:flex;justify-content:flex-end;margin-top:4px;' });
          const clearBtn = createEl('button', { className: 'btn btn-sm btn-danger', textContent: _t('settings.autofill.deleteAll') });
          clearBtn.addEventListener('click', async () => {
            const confirmed = await showModal(_t('settings.autofill.deleteAllTitle'), _t('settings.autofill.deleteAllBody'), [
              { label: _t('common.cancel'), value: null },
              { label: _t('settings.autofill.deleteAll'), value: true, danger: true },
            ]);
            if (!confirmed) return;
            await vault.clear();
            renderContent();
          }, { signal: lifecycle.signal });
          clearRow.appendChild(clearBtn);
          list.appendChild(clearRow);
        }
      };
      search.addEventListener('input', renderList, { signal: lifecycle.signal });
      vault.list().then((entries) => {
        currentEntries = Array.isArray(entries) ? entries : [];
        renderList();
      }).catch((error) => devLog('autofill vault list failed', error));

      // App providers
      const providerGroup = createEl('div', { className: 'nook-group', 'data-autofill-providers': '' });
      providerGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.autofill.providersTitle') }));
      providerGroup.appendChild(createEl('p', {
        textContent: _t('settings.autofill.providersHint'),
        style: { color: 'var(--text-secondary)', fontSize: '12px', margin: '0 0 10px' }
      }));
      let providers = [];
      try { providers = vault.providers(); } catch { providers = []; }
      if (!providers.length) {
        providerGroup.appendChild(createEl('div', {
          style: 'padding:12px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;color:var(--text-muted);font-size:13px;',
          textContent: _t('settings.autofill.noProviders')
        }));
      }
      for (const provider of providers) {
        const appName = OS.apps?.[provider.appId]?.name || provider.appId;
        const row = createEl('div', { style: 'display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--border-subtle);border-radius:8px;margin-bottom:6px;' });
        const info = createEl('div', { style: 'flex:1;min-width:0;' });
        info.appendChild(createEl('div', { style: 'font-size:13px;font-weight:600;', textContent: appName }));
        info.appendChild(createEl('div', { style: 'font-size:11px;color:var(--text-muted);', textContent: `${_t('settings.autofill.provides')} ${provider.types.join(', ')}` }));
        // The row already names the app, so the switch stands alone.
        const toggle = createEl('button', {
          className: 'toggle' + (provider.enabled ? ' active' : ''),
          role: 'switch',
          'aria-checked': String(provider.enabled),
          'aria-label': `${_t('settings.autofill.enabled')} ${appName}`,
          style: 'flex-shrink:0;'
        });
        toggle.addEventListener('click', () => {
          vault.setProviderEnabled(provider.appId, !provider.enabled);
          renderContent();
        }, { signal: lifecycle.signal });
        const forgetBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.autofill.forget') });
        forgetBtn.addEventListener('click', () => { vault.forgetProvider(provider.appId); renderContent(); }, { signal: lifecycle.signal });
        row.append(info, toggle, forgetBtn);
        providerGroup.appendChild(row);
      }
      mainContent.appendChild(providerGroup);
    }

    // Apps
    function renderApps() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.appPermissions.title'), style: { marginBottom: '4px' } }));
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.appPermissions.subtitle'),
        style: { color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '20px' }
      }));

      const mgr  = typeof AppPermissionManager !== 'undefined' ? AppPermissionManager : null;
      const pmap = typeof AppPermissionsMap    !== 'undefined' ? AppPermissionsMap    : null;

      if (!mgr || !pmap) {
        const warn = createEl('div', { style: 'padding:16px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;color:var(--text-secondary);font-size:13px;' });
        warn.textContent = 'Permission system not available.';
        mainContent.appendChild(warn);
        return;
      }

      const appIds = new Set(Object.keys(pmap));
      if (typeof OS !== 'undefined' && OS.apps) {
        for (const id of Object.keys(OS.apps)) {
          if (id.startsWith('wa_')) appIds.add(id);
        }
      }

      let novaApps = [];
      try { novaApps = (window.NovaAppPackageStore?.loadRegistry?.()) ?? JSON.parse(localStorage.getItem('nova_installed_apps') || '[]'); }
      catch (err) { devLog('nova_installed_apps parse failed:', err); novaApps = []; }
      const novaAppIds = new Set(novaApps.map(a => a.id));

      // System apps (manifest.system === true) are part of the OS image, not
      // user-installed packages. They render under BUILT-IN APPS (where the
      // rest of the built-ins live) rather than under INSTALLED PACKAGES,
      // so the user isn't misled into thinking they installed them.
      const systemNovaApps = novaApps.filter(a => a.system === true);
      const userNovaApps  = novaApps.filter(a => a.system !== true);
      const builtIns = [...appIds].filter(id => !id.startsWith('wa_') && !novaAppIds.has(id)).sort();
      const webApps  = [...appIds].filter(id =>  id.startsWith('wa_')).sort();

      const devMode = !!systemSettings.get('devMode');
      const visibleBuiltIns = builtIns.filter(id => {
        if (devMode) return true;
        const entry = OS.apps?.[id];
        return !entry?.devOnly;
      });

      // Dev-only apps (devconsole, sysaccess, packages, perf, …) are hidden
      // from every section unless Developer Mode is on — same rule the
      // launchpad and WM.createWindow use, applied here too so they don't
      // surface in the Permissions UI just because they're installed.
      const filterDev = list => devMode ? list : list.filter(a => !a.devOnly);
      const visibleSystemNovaApps = filterDev(systemNovaApps);
      const visibleUserNovaApps  = filterDev(userNovaApps);

      function buildAppCard(appId, novaData) {
        const entry   = (typeof OS !== 'undefined' && OS.apps) ? OS.apps[appId] : null;
        const appName = novaData?.name ?? entry?.name ?? appId;

        let dangerous, normal, appVersion, appVerified, appAuthor;
        if (novaData) {
          dangerous   = [...(novaData.permissions || []), ...(novaData.optionalPermissions || [])];
          normal      = [];
          appVersion  = novaData.version  || null;
          appVerified = entry?.verified === true || novaData.verified === true
            ? true
            : typeof novaData.verified === 'boolean' ? novaData.verified : null;
          appAuthor   = novaData.author    || null;
        } else {
          const mapEntry = pmap[appId];
          dangerous   = mapEntry?.dangerous ?? ['device:camera', 'device:microphone', 'device:geolocation'];
          normal      = mapEntry?.normal    ?? [];
          appVersion  = null;
          appVerified = null;
          appAuthor   = null;
        }

        if (dangerous.length === 0 && normal.length === 0 && !novaData && !appId.startsWith('wa_')) return null;

        const card = createEl('div', {
          style: 'background:var(--bg-elevated);border:1px solid var(--border);border-radius:10px;margin-bottom:12px;overflow:hidden;'
        });

        const header     = createEl('div', { style: 'display:flex;align-items:center;justify-content:space-between;padding:12px 14px;cursor:pointer;user-select:none;' });
        const headerLeft = createEl('div', { style: 'display:flex;align-items:center;gap:10px;' });

        // App icon — built via DOM API to avoid XSS from app-provided data URIs
        const iconEl = createEl('div', {
          style: 'width:34px;height:34px;border-radius:8px;background:var(--accent-muted,rgba(88,166,255,0.15));display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700;color:var(--accent);flex-shrink:0;overflow:hidden;'
        });
        const iconVal  = novaData?.icon ?? entry?.icon ?? null;
        const isEmoji  = iconVal && /\p{Emoji}/u.test(iconVal) && iconVal.length <= 4;
        const isSvgKey = iconVal && !isEmoji && /^[a-z][a-z0-9-]*$/.test(iconVal);
        const isDataUri = iconVal && typeof iconVal === 'string' && iconVal.startsWith('data:image/svg+xml;base64,');
        if (isSvgKey && typeof svgIcon === 'function') {
          iconEl.innerHTML = svgIcon(iconVal, 18);
          iconEl.style.color = 'var(--accent)';
        } else if (isEmoji) {
          iconEl.style.fontSize = '20px';
          iconEl.textContent = iconVal;
        } else if (isDataUri) {
          // Use DOM API + src property — safe even if the data URI contains quote chars
          iconEl.style.background = 'transparent';
          const img = createEl('img', { src: iconVal, width: 18, height: 18, alt: '', draggable: false });
          img.style.display = 'block';
          iconEl.replaceChildren(img);
        } else {
          iconEl.textContent = appName.charAt(0).toUpperCase();
        }
        headerLeft.appendChild(iconEl);

        const nameEl = createEl('div');
        nameEl.appendChild(createEl('div', { textContent: appName, style: 'font-weight:600;font-size:13.5px;color:var(--text-primary);' }));

        // Badge row — refreshed in-place on toggle
        const badgeRow = createEl('div', { style: 'display:flex;gap:4px;margin-top:3px;flex-wrap:wrap;' });
        function permLabel(permission) {
        if (mgr?.permissionLabel) return mgr.permissionLabel(permission);
        return PERM_LABELS[permission] ?? permission;
      }
      function permRiskLabel(risk) {
        if (mgr?.riskLabel) return mgr.riskLabel(risk);
        return risk.charAt(0).toUpperCase() + risk.slice(1);
      }

      function refreshBadges() {
          badgeRow.replaceChildren();
          const grantedCount = dangerous.filter(p => mgr.isGranted(p, appId)).length;
          const deniedCount  = dangerous.filter(p => mgr.isDenied ? mgr.isDenied(p, appId) : false).length;
          const pendingCount = dangerous.length - grantedCount - deniedCount;
          if (grantedCount > 0) badgeRow.appendChild(createEl('span', { textContent: _t('settings.appPermissions.badgeAllowed', { count: grantedCount }), style: 'font-size:10px;padding:1px 7px;border-radius:20px;background:color-mix(in srgb,var(--text-success) 12%,transparent);color:var(--text-success);border:1px solid color-mix(in srgb,var(--text-success) 30%,transparent);' }));
          if (deniedCount  > 0) badgeRow.appendChild(createEl('span', { textContent: _t('settings.appPermissions.badgeDenied', { count: deniedCount }),  style: 'font-size:10px;padding:1px 7px;border-radius:20px;background:color-mix(in srgb,var(--text-danger) 12%,transparent);color:var(--text-danger);border:1px solid color-mix(in srgb,var(--text-danger) 30%,transparent);' }));
          if (pendingCount > 0) badgeRow.appendChild(createEl('span', { textContent: _t('settings.appPermissions.badgeNotAsked', { count: pendingCount }), style: 'font-size:10px;padding:1px 7px;border-radius:20px;background:var(--bg-hover);color:var(--text-muted);border:1px solid var(--border-subtle);' }));
          if (dangerous.length === 0 && normal.length === 0)
            badgeRow.appendChild(createEl('span', { textContent: _t('settings.appPermissions.noPermissions'), style: 'font-size:10px;padding:1px 7px;border-radius:20px;background:var(--bg-hover);color:var(--text-muted);border:1px solid var(--border-subtle);' }));
          else if (dangerous.length === 0)
            badgeRow.appendChild(createEl('span', { textContent: _t('settings.appPermissions.noSensitivePermissions'), style: 'font-size:10px;padding:1px 7px;border-radius:20px;background:var(--bg-hover);color:var(--text-muted);border:1px solid var(--border-subtle);' }));
        }
        refreshBadges();

        if (appVersion || appAuthor || appVerified !== null) {
          const metaRow = createEl('div', { style: 'display:flex;gap:8px;margin-top:3px;align-items:center;flex-wrap:wrap;' });
          if (appVersion)        metaRow.appendChild(createEl('span', { textContent: 'v' + appVersion,  style: 'font-size:10px;color:var(--text-muted);font-family:monospace;' }));
          if (appAuthor)         metaRow.appendChild(createEl('span', { textContent: _t('settings.appPermissions.byAuthor', { author: appAuthor }), style: 'font-size:10px;color:var(--text-muted);' }));
          if (appVerified === true)  metaRow.appendChild(createEl('span', { textContent: '\u2713 ' + _t('settings.appPermissions.verified'),   style: 'font-size:10px;color:var(--text-success);' }));
          if (appVerified === false) metaRow.appendChild(createEl('span', { textContent: '\u26A0 ' + _t('settings.appPermissions.unverified'), style: 'font-size:10px;color:var(--text-warning);' }));
          nameEl.appendChild(metaRow);
        }
        nameEl.appendChild(badgeRow);
        headerLeft.appendChild(nameEl);
        header.appendChild(headerLeft);

        const chevron = createEl('span', { style: 'color:var(--text-muted);font-size:12px;transition:transform 0.2s;', textContent: '\u25B6', 'aria-hidden': 'true' });
        header.appendChild(chevron);
        card.appendChild(header);

        // Expandable body
        const body = createEl('div', { style: 'display:none;border-top:1px solid var(--border-subtle);' });

        // References to each permission's toggle for in-place sync
        const toggleEls = {};

        if (dangerous.length > 0) {
          const section = createEl('div', { style: 'padding:10px 14px 6px;' });
          section.appendChild(createEl('div', {
            textContent: _t('settings.appPermissions.sensitivePermissions'),
            style: 'font-size:10px;font-weight:700;letter-spacing:0.07em;color:var(--text-muted);margin-bottom:8px;text-transform:uppercase;'
          }));

          for (const perm of dangerous) {
            const cat       = AppPermissionManager.PERMISSION_CATEGORIES?.[perm];
            const risk      = cat?.risk ?? 'medium';
            const label     = permLabel(perm);
            const isGranted = mgr.isGranted(perm, appId);
            const isDenied  = mgr.isDenied ? mgr.isDenied(perm, appId) : false;

            const row = createEl('div', { style: 'display:flex;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-subtle);' });
            const left = createEl('div', { style: 'display:flex;align-items:center;gap:8px;' });

            const riskBadge = createEl('span', {
              textContent: permRiskLabel(risk),
              style: 'font-size:9px;padding:1px 6px;border-radius:20px;background:' + RISK_BG[risk] + ';color:' + RISK_COLOR[risk] + ';border:1px solid ' + RISK_BORDER[risk] + ';font-weight:600;'
            });
            const labelEl = createEl('div');
            labelEl.appendChild(createEl('div', { textContent: label, style: 'font-size:13px;color:var(--text-primary);font-weight:500;' }));
            labelEl.appendChild(createEl('div', { textContent: perm,  style: 'font-size:10px;color:var(--text-muted);font-family:monospace;' }));
            if (cat?.specialAccess) {
              labelEl.appendChild(createEl('div', {
                textContent: _t('settings.appPermissions.specialAccess'),
                style: 'font-size:10px;color:var(--text-muted);margin-top:2px;',
              }));
            }
            left.append(riskBadge, labelEl);
            row.appendChild(left);

            const toggleWrap  = createEl('label', { style: 'position:relative;display:inline-block;width:40px;height:22px;flex-shrink:0;cursor:pointer;' });
            const toggleInput = createEl('input', { type: 'checkbox' });
            toggleInput.style.cssText = 'opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:pointer;z-index:2;';
            toggleInput.checked = isGranted;
            toggleInput.setAttribute('aria-label', label);
            const slider = createEl('span', {
              style: 'position:absolute;inset:0;border-radius:22px;transition:background 0.2s;background:' + (isGranted ? 'var(--accent)' : (isDenied ? 'color-mix(in srgb,var(--text-danger) 30%,transparent)' : 'var(--bg-elevated)')) + ';border:1px solid var(--border-subtle);'
            });
            const knob = createEl('span', {
              style: 'position:absolute;top:2px;left:' + (isGranted ? '20px' : '2px') + ';width:16px;height:16px;border-radius:50%;background:' + (isGranted ? 'var(--text-on-accent)' : 'var(--bg-base)') + ';transition:left 0.2s;box-shadow:0 1px 3px rgba(0,0,0,0.3);'
            });
            slider.appendChild(knob);
            toggleWrap.append(toggleInput, slider);

            toggleEls[perm] = { toggleInput, slider, knob };

            toggleInput.addEventListener('change', async () => {
              if (toggleInput.checked) {
                // Clear any prior denial, then grant once
                if (mgr.resetPermission) await Promise.resolve(mgr.resetPermission(perm, appId)).catch(err => devLog('resetPermission failed:', err));
                await mgr.grantPermission(perm, appId, { permanent: true, reason: 'Manually granted via Settings', grantedBy: 'user' });
                slider.style.background = 'var(--accent)';
                knob.style.background = 'var(--text-on-accent)';
                knob.style.left = '20px';
              } else {
                await mgr.revokePermission(perm, appId);
                slider.style.background = 'color-mix(in srgb,var(--text-danger) 30%,transparent)';
                knob.style.background = 'var(--bg-base)';
                knob.style.left = '2px';
              }
              refreshBadges();
            });

            row.appendChild(toggleWrap);
            section.appendChild(row);
          }
          body.appendChild(section);
        }

        if (normal.length > 0) {
          const normSection = createEl('div', { style: 'padding:8px 14px 10px;' });
          normSection.appendChild(createEl('div', {
            textContent: _t('settings.appPermissions.automaticPermissions'),
            style: 'font-size:10px;font-weight:700;letter-spacing:0.07em;color:var(--text-muted);margin-bottom:6px;text-transform:uppercase;'
          }));
          const normList = createEl('div', { style: 'display:flex;flex-wrap:wrap;gap:5px;' });
          for (const perm of normal) {
            normList.appendChild(createEl('span', {
              textContent: permLabel(perm),
              style: 'font-size:11px;padding:2px 8px;border-radius:20px;background:color-mix(in srgb,var(--text-success) 8%,transparent);color:var(--text-success);border:1px solid color-mix(in srgb,var(--text-success) 20%,transparent);'
            }));
          }
          normSection.appendChild(normList);
          body.appendChild(normSection);
        }

        // Live per-app resource counts for the newer surfaces — visible in
        // the same detail view as the grants, never the values themselves
        // (secret VALUES are unreadable even here, by design).
        try {
          const liveCounts = [];
          if (mgr.isGranted && mgr.isGranted('secrets:store', appId) && typeof AppSecrets !== 'undefined' && AppSecrets.count) {
            const n = AppSecrets.count(appId);
            liveCounts.push(_t(n === 1 ? 'settings.appPermissions.secretOne' : 'settings.appPermissions.secretsMany', { count: n }));
          }
          if (mgr.isGranted && mgr.isGranted('system:schedule', appId)) {
            let alarmCount = 0;
            try {
              // Registry-backed (HKNS/apps/alarms); the localStorage key is
              // the pre-registry fallback.
              const state = (window.RegistrySystemState?.alarms?.())
                ?? JSON.parse(localStorage.getItem('nova_app_alarms') || '{"apps":{}}');
              const rec = state && state.apps && state.apps[appId];
              if (rec && rec.alarms) alarmCount = Object.keys(rec.alarms).length;
            } catch (_) {}
            liveCounts.push(_t(alarmCount === 1 ? 'settings.appPermissions.alarmOne' : 'settings.appPermissions.alarmsMany', { count: alarmCount }));
          }
          if (mgr.isGranted && mgr.isGranted('fs:watch', appId) && typeof AppSandbox !== 'undefined' && AppSandbox._internal && AppSandbox._internal.fsWatchers) {
            let watcherCount = 0;
            for (const w of AppSandbox._internal.fsWatchers.values()) if (w.appId === appId) watcherCount++;
            liveCounts.push(_t(watcherCount === 1 ? 'settings.appPermissions.watcherOne' : 'settings.appPermissions.watchersMany', { count: watcherCount }));
          }
          if (mgr.isGranted && mgr.isGranted('push:receive', appId) && typeof AppSandbox !== 'undefined'
            && AppSandbox._internal && AppSandbox._internal.loadPushState) {
            // Registration state + queued-message count — the token VALUE is
            // never shown here, same policy as secret values above.
            let pushState = { tokens: {}, queue: {} };
            try { pushState = AppSandbox._internal.loadPushState() || pushState; } catch (_) {}
            const registered = !!(pushState.tokens && pushState.tokens[appId]);
            const pushQueue = pushState.queue && Array.isArray(pushState.queue[appId]) ? pushState.queue[appId].length : 0;
            if (registered) liveCounts.push(_t('settings.appPermissions.pushRegistered'));
            if (pushQueue > 0) liveCounts.push(_t(pushQueue === 1 ? 'settings.appPermissions.queuedPushOne' : 'settings.appPermissions.queuedPushesMany', { count: pushQueue }));
          }
          if (liveCounts.length > 0) {
            const liveSection = createEl('div', { style: 'padding:0 14px 10px;' });
            liveSection.appendChild(createEl('div', {
              textContent: _t('settings.appPermissions.inUse'),
              style: 'font-size:10px;font-weight:700;letter-spacing:0.07em;color:var(--text-muted);margin-bottom:4px;text-transform:uppercase;'
            }));
            liveSection.appendChild(createEl('div', {
              textContent: liveCounts.join(' · '),
              style: 'font-size:11px;color:var(--text-muted);'
            }));
            body.appendChild(liveSection);
          }
        } catch (_) { /* counts are informational; never block the page */ }

        if (dangerous.length > 0) {
          const footer   = createEl('div', { style: 'padding:8px 14px;border-top:1px solid var(--border-subtle);display:flex;justify-content:flex-end;' });
          const resetBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.appPermissions.resetAll'), style: 'font-size:11px;' });
          resetBtn.addEventListener('click', async () => {
            if (mgr.resetPermission) {
              for (const p of dangerous) await mgr.resetPermission(p, appId);
            } else {
              await mgr.revokeAllPermissions(appId);
            }
            // Sync every toggle's checked state + slider/knob visuals now
            // that the underlying grants have been cleared.
            for (const p of dangerous) {
              const t = toggleEls[p];
              if (!t) continue;
              t.toggleInput.checked = false;
              t.slider.style.background = 'var(--bg-elevated)';
              t.knob.style.left = '2px';
            }
            Notify.show({ title: _t('settings.appPermissions.resetTitle'), body: _t('settings.appPermissions.resetBody', { app: appName }), type: 'info', appName: 'Settings' });
            refreshBadges();
          }, { signal: lifecycle.signal });
          footer.appendChild(resetBtn);
          body.appendChild(footer);
        }

        card.appendChild(body);

        let expanded = false;
        header.addEventListener('click', () => {
          expanded = !expanded;
          body.style.display       = expanded ? 'block' : 'none';
          chevron.style.transform  = expanded ? 'rotate(90deg)' : 'rotate(0deg)';
        }, { signal: lifecycle.signal });

        return card;
      }

      if (visibleBuiltIns.length > 0 || visibleSystemNovaApps.length > 0) {
        mainContent.appendChild(createEl('div', { textContent: _t('settings.appPermissions.builtInApps'), style: 'font-size:10px;font-weight:700;letter-spacing:0.07em;color:var(--text-muted);margin-bottom:10px;text-transform:uppercase;' }));
        for (const id of visibleBuiltIns) {
          const card = buildAppCard(id);
          if (card) mainContent.appendChild(card);
        }
        // Bundled .novaapp packages (manifest.system === true) are shipped
        // with the OS image — same tier as the built-ins, not user-installed.
        for (const novaData of visibleSystemNovaApps) {
          const card = buildAppCard(novaData.id, novaData);
          if (card) mainContent.appendChild(card);
        }
      }

      if (visibleUserNovaApps.length > 0) {
        mainContent.appendChild(createEl('div', { textContent: _t('settings.appPermissions.installedPackages'), style: 'font-size:10px;font-weight:700;letter-spacing:0.07em;color:var(--text-muted);margin:16px 0 10px;text-transform:uppercase;' }));
        for (const novaData of visibleUserNovaApps) {
          const card = buildAppCard(novaData.id, novaData);
          if (card) mainContent.appendChild(card);
        }
      }

      if (webApps.length > 0) {
        mainContent.appendChild(createEl('div', { textContent: _t('settings.appPermissions.webApps'), style: 'font-size:10px;font-weight:700;letter-spacing:0.07em;color:var(--text-muted);margin:16px 0 10px;text-transform:uppercase;' }));
        for (const id of webApps) {
          const card = buildAppCard(id);
          if (card) mainContent.appendChild(card);
        }
      }

      if (visibleBuiltIns.length === 0 && webApps.length === 0 && visibleSystemNovaApps.length === 0 && visibleUserNovaApps.length === 0) {
        const empty = createEl('div', { style: 'text-align:center;color:var(--text-muted);padding:40px 0;font-size:13px;' });
        empty.textContent = 'No apps found.';
        mainContent.appendChild(empty);
      }
    }

    // Default Apps
    function renderDefaultApps() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.defaultApps'), style: { marginBottom: '4px' } }));
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.defaultApps.subtitle'),
        style: { color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '20px' }
      }));

      if (typeof DefaultApps === 'undefined') {
        const warn = createEl('div', { style: 'padding:16px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;color:var(--text-secondary);font-size:13px;' });
        warn.textContent = _t('settings.defaultApps.systemUnavailable');
        mainContent.appendChild(warn);
        return;
      }

      // Banner shown when another app deep-linked here via
      // apps.openDefaultAppsSettings() — purely informational.
      if (requestingAppId && highlightCategory && DefaultApps.CATEGORIES[highlightCategory]) {
        const requestingName = (typeof OS !== 'undefined' && OS.apps?.[requestingAppId]?.name) || requestingAppId;
        const banner = createEl('div', {
          style: 'display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--accent-muted,rgba(88,166,255,0.12));border:1px solid var(--accent);border-radius:8px;margin-bottom:16px;font-size:12.5px;color:var(--text-primary);'
        });
        banner.textContent = _t('settings.defaultApps.requestBanner', { app: requestingName, category: DefaultApps.CATEGORIES[highlightCategory].name });
        mainContent.appendChild(banner);
      }

      const list = createEl('div', { style: 'display:flex;flex-direction:column;gap:2px;' });
      mainContent.appendChild(list);

      function iconFor(iconVal, name) {
        const el = createEl('div', {
          style: 'width:32px;height:32px;border-radius:8px;background:var(--accent-muted,rgba(88,166,255,0.15));display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;color:var(--accent);'
        });
        if (iconVal && typeof svgIcon === 'function') {
          el.innerHTML = svgIcon(iconVal, 16);
        } else {
          el.style.fontSize = '14px';
          el.style.fontWeight = '700';
          el.textContent = (name || '?').charAt(0).toUpperCase();
        }
        return el;
      }

      // One row per category: icon, category name, current default, Change button.
      // Rows self-refresh after a choice is made — no full section re-render.
      function buildCategoryRow(categoryId, category) {
        const isHighlighted = categoryId === highlightCategory;
        const row = createEl('div', {
          style: 'display:flex;align-items:center;justify-content:space-between;padding:12px 14px;background:var(--bg-elevated);border:1px solid ' + (isHighlighted ? 'var(--accent)' : 'var(--border)') + ';border-radius:10px;margin-bottom:8px;'
        });

        const left = createEl('div', { style: 'display:flex;align-items:center;gap:12px;' });
        const iconWrap = createEl('div');
        left.appendChild(iconWrap);

        const textWrap = createEl('div');
        textWrap.appendChild(createEl('div', { textContent: category.name, style: 'font-weight:600;font-size:13.5px;color:var(--text-primary);' }));
        const currentLabel = createEl('div', { style: 'font-size:12px;color:var(--text-muted);margin-top:2px;' });
        textWrap.appendChild(currentLabel);
        left.appendChild(textWrap);
        row.appendChild(left);

        const changeBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.defaultApps.change') });
        row.appendChild(changeBtn);

        function refreshCurrent() {
          const candidates = DefaultApps.getAppsForCategory(categoryId);
          const chosenId   = DefaultApps.getDefault(categoryId);
          const chosen     = candidates.find(a => a.id === chosenId) || candidates[0] || null;

          iconWrap.replaceChildren();
          iconWrap.appendChild(iconFor(chosen?.icon, chosen?.name));

          if (chosen) {
            currentLabel.textContent = chosen.name + (chosenId ? '' : _t('settings.defaultApps.systemDefaultSuffix'));
          } else {
            currentLabel.textContent = _t('settings.defaultApps.noAppAvailable');
          }
          changeBtn.disabled = candidates.length === 0;
          changeBtn.style.opacity = candidates.length === 0 ? '0.5' : '';
        }
        refreshCurrent();

        changeBtn.addEventListener('click', () => openPicker(categoryId, category, refreshCurrent), { signal: lifecycle.signal });

        return row;
      }

      // Picker popup — lists every app that declared support for this category.
      function openPicker(categoryId, category, onChosen) {
        const candidates = DefaultApps.getAppsForCategory(categoryId);
        const currentId  = DefaultApps.getDefault(categoryId);
        const selectedId = currentId || candidates[0]?.id || null;

        const overlay = createEl('div', {
          tabIndex: -1,
          style: 'position:fixed;inset:0;z-index:99001;background:rgba(0,0,0,0.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;'
        });
        const ac = mountOverlay(overlay);

        const card = createEl('div', {
          style: 'background:var(--bg-elevated);border:1px solid var(--border);border-radius:12px;width:360px;max-height:70vh;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,0.5);'
        });

        const header = createEl('div', { style: 'padding:16px 18px 12px;border-bottom:1px solid var(--border-subtle);' });
        header.appendChild(createEl('div', { textContent: _t('settings.defaultApps.pickerTitle', { category: category.name }), style: 'font-weight:600;font-size:14px;color:var(--text-primary);' }));
        header.appendChild(createEl('div', { textContent: _t('settings.defaultApps.pickerSubtitle'), style: 'font-size:11.5px;color:var(--text-muted);margin-top:2px;' }));
        card.appendChild(header);

        const body = createEl('div', { style: 'padding:8px;' });

        if (candidates.length === 0) {
          body.appendChild(createEl('div', {
            textContent: _t('settings.defaultApps.pickerEmpty'),
            style: 'padding:16px;text-align:center;color:var(--text-muted);font-size:12.5px;'
          }));
        }

        for (const app of candidates) {
          const optRow = createEl('div', {
            role: 'radio',
            tabindex: '0',
            'aria-checked': String(app.id === selectedId),
            style: `display:flex;align-items:center;gap:10px;padding:10px 10px;border-radius:8px;cursor:pointer;background:${app.id === selectedId ? 'var(--accent-muted, rgba(59,130,246,0.14))' : 'transparent'};`
          });
          optRow.addEventListener('mouseenter', () => {
            if (app.id !== selectedId) optRow.style.background = 'var(--bg-hover, rgba(255,255,255,0.05))';
          });
          optRow.addEventListener('mouseleave', () => {
            if (app.id !== selectedId) optRow.style.background = 'transparent';
          });

          optRow.appendChild(iconFor(app.icon, app.name));

          optRow.appendChild(createEl('div', { textContent: app.name, style: 'flex:1;font-size:13px;color:var(--text-primary);' }));

          const radio = createEl('div', {
            style: 'width:16px;height:16px;border-radius:50%;border:2px solid ' + (app.id === selectedId ? 'var(--accent)' : 'var(--border)') + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;'
          });
          if (app.id === selectedId) {
            radio.appendChild(createEl('div', { style: 'width:8px;height:8px;border-radius:50%;background:var(--accent);' }));
          }
          optRow.appendChild(radio);

          const choose = async () => {
            try {
              if (!DefaultApps.setDefault(categoryId, app.id)) {
                Notify.show({ title: _t('settings.defaultApps.notChanged'), body: _t('settings.defaultApps.noLongerAvailable'), type: 'error', appName: 'Nook' });
                return;
              }
              dismissOverlay(overlay);
              onChosen();
            } catch (err) {
              Notify.show({ title: _t('settings.defaultApps.notChanged'), body: err?.message || _t('settings.defaultApps.couldNotSave'), type: 'error', appName: 'Nook' });
            }
          };
          optRow.addEventListener('click', choose, { signal: ac.signal });
          optRow.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); }
          }, { signal: ac.signal });

          body.appendChild(optRow);
        }

        const resetRow = createEl('button', {
          type: 'button',
          textContent: _t('settings.defaultApps.useSystemDefault'),
          style: 'width:100%;text-align:start;padding:10px;border:0;border-radius:8px;background:transparent;color:var(--text-secondary);font-size:12.5px;cursor:pointer;'
        });
        resetRow.addEventListener('click', () => {
          try {
            if (!DefaultApps.setDefault(categoryId, null)) {
              Notify.show({ title: _t('settings.defaultApps.notChanged'), body: _t('settings.defaultApps.couldNotRestore'), type: 'error', appName: 'Nook' });
              return;
            }
            dismissOverlay(overlay);
            onChosen();
          } catch (err) {
            Notify.show({ title: _t('settings.defaultApps.notChanged'), body: err?.message || _t('settings.defaultApps.couldNotRestore'), type: 'error', appName: 'Nook' });
          }
        }, { signal: ac.signal });
        body.appendChild(resetRow);

        card.appendChild(body);
        overlay.appendChild(card);

        overlay.addEventListener('click', (e) => {
          if (e.target === overlay) dismissOverlay(overlay);
        }, { signal: ac.signal });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') dismissOverlay(overlay);
        }, { signal: ac.signal });
      }

      for (const [categoryId, category] of Object.entries(DefaultApps.CATEGORIES)) {
        list.appendChild(buildCategoryRow(categoryId, category));
      }
    }

    // Privacy & Security
    function renderPrivacy() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.privacy.title'), style: { marginBottom: '20px' } }));

      // Shared-file access audit (from the storage ledger). Shows which apps
      // touched files outside their own sandbox — the Android privacy
      // dashboard equivalent for the shared tree.
      const auditGroup = createEl('div', { className: 'nook-privacy-section' });
      auditGroup.appendChild(createEl('h3', { textContent: _t('settings.privacy.fileAccessAudit') }));
      auditGroup.appendChild(createEl('p', {
        textContent: _t('settings.privacy.fileAccessHint'),
        style: { margin: '0 0 8px', opacity: '0.75', fontSize: '12px' },
      }));
      mainContent.appendChild(auditGroup);
      (async () => {
        let snapshot = null;
        try {
          if (typeof AppSandbox !== 'undefined' && AppSandbox.storageLedgerSnapshot) {
            snapshot = await AppSandbox.storageLedgerSnapshot();
          }
        } catch (err) {
          devLog('access audit snapshot failed:', err);
        }
        if (!isAlive()) return;
        const events = snapshot?.accessLog || [];
        if (!events.length) {
          auditGroup.appendChild(createEl('p', {
            textContent: _t('settings.privacy.fileAccessEmpty'),
            style: { margin: '0', opacity: '0.65', fontSize: '12px' },
          }));
          return;
        }
        const KIND_LABELS = {
          'shared-file-read': _t('settings.privacy.readSharedFile'),
          'shared-file-write': _t('settings.privacy.wroteSharedFile'),
          'picked-file-read': _t('settings.privacy.readPickedFile'),
          'picked-file-write': _t('settings.privacy.wrotePickedFile'),
        };
        for (const ev of events.slice(0, 50)) {
          const appName = (typeof OS !== 'undefined' && OS.apps?.[ev.appId]?.name) || ev.appId;
          const when = new Date(ev.t).toLocaleString();
          const row = createEl('div', { className: 'nook-row', style: { alignItems: 'flex-start', flexDirection: 'column', gap: '2px' } });
          const top = createEl('div', { style: { display: 'flex', justifyContent: 'space-between', width: '100%' } });
          top.appendChild(createEl('span', { className: 'nook-row-label', textContent: appName, title: ev.appId }));
          top.appendChild(createEl('span', { textContent: KIND_LABELS[ev.kind] || ev.kind, style: { opacity: '0.8' } }));
          row.appendChild(top);
          row.appendChild(createEl('div', {
            textContent: (ev.detail || '') + ' · ' + when,
            style: { opacity: '0.65', fontSize: '11px', wordBreak: 'break-all' },
          }));
          auditGroup.appendChild(row);
        }
      })();

      // Security policy (NB-MAC). Shows the mandatory-access-control layer's
      // mode, rule coverage, and the avc denial feed. Settings reads
      // AppSandbox.macPolicySnapshot() directly — trusted host tier; the
      // snapshot is deliberately not reachable over app IPC.
      const macGroup = createEl('div', { className: 'nook-privacy-section' });
      macGroup.appendChild(createEl('h3', { textContent: _t('settings.privacy.macPolicy') }));
      macGroup.appendChild(createEl('p', {
        textContent: _t('settings.privacy.macPolicyHint'),
        style: { margin: '0 0 8px', opacity: '0.75', fontSize: '12px' },
      }));
      mainContent.appendChild(macGroup);
      (async () => {
        let snap = null;
        try {
          if (typeof AppSandbox !== 'undefined' && AppSandbox.macPolicySnapshot) {
            snap = await AppSandbox.macPolicySnapshot();
          }
        } catch (err) {
          devLog('mac policy snapshot failed:', err);
        }
        if (!isAlive()) return;
        if (!snap || !snap.info) {
          macGroup.appendChild(createEl('p', {
            textContent: _t('settings.privacy.macUnavailable'),
            style: { margin: '0', opacity: '0.65', fontSize: '12px' },
          }));
          return;
        }
        const info = snap.info;
        const modeLabel = (m) => (m === 'enforcing' ? _t('settings.privacy.macEnforcing') : _t('settings.privacy.macPermissive'));
        const statusRow = createEl('div', { className: 'nook-row', style: { alignItems: 'flex-start', flexDirection: 'column', gap: '2px' } });
        statusRow.appendChild(createEl('span', { className: 'nook-row-label', textContent: _t('settings.privacy.policyVersion', { version: info.policyVersion }) }));
        statusRow.appendChild(createEl('span', {
          textContent: _t('settings.privacy.macModeLine', { apps: modeLabel(info.domains?.untrusted_app), platform: modeLabel(info.domains?.platform_module) }),
          style: { opacity: '0.8' },
        }));
        statusRow.appendChild(createEl('div', {
          textContent: _t('settings.privacy.macCoverage', { grantCoupled: info.grantCoupledEndpoints, advisory: info.advisoryEndpoints, advisoryFamilies: info.advisoryFamilies, neverallow: info.neverallow }),
          style: { opacity: '0.65', fontSize: '11px' },
        }));
        statusRow.appendChild(createEl('div', {
          textContent: (info.denialsToday === 1
            ? _t('settings.privacy.denialsToday', { count: info.denialsToday })
            : _t('settings.privacy.denialsTodayPlural', { count: info.denialsToday }))
            + (info.auditDropped ? _t('settings.privacy.auditDropped', { count: info.auditDropped }) : ''),
          style: { opacity: '0.65', fontSize: '11px' },
        }));
        macGroup.appendChild(statusRow);
        const denials = snap.denials || [];
        if (!denials.length) {
          macGroup.appendChild(createEl('p', {
            textContent: _t('settings.privacy.noDenials'),
            style: { margin: '0', opacity: '0.65', fontSize: '12px' },
          }));
          return;
        }
        for (const d of denials.slice(0, 25)) {
          const appName = (typeof OS !== 'undefined' && OS.apps?.[d.appId]?.name) || d.appId || '(unknown)';
          const when = new Date(d.t).toLocaleString();
          const row = createEl('div', { className: 'nook-row', style: { alignItems: 'flex-start', flexDirection: 'column', gap: '2px' } });
          const top = createEl('div', { style: { display: 'flex', justifyContent: 'space-between', width: '100%' } });
          top.appendChild(createEl('span', { className: 'nook-row-label', textContent: appName, title: d.appId || '' }));
          top.appendChild(createEl('span', {
            textContent: (d.enforced ? _t('settings.privacy.denied') : _t('settings.privacy.wouldDeny')) + ' · ' + (d.endpoint || ''),
            style: { opacity: '0.8' },
          }));
          row.appendChild(top);
          row.appendChild(createEl('div', {
            textContent: (d.perms && d.perms.length ? _t('settings.privacy.requiresPerms', { perms: d.perms.join(' | ') }) : _t('settings.privacy.noPolicyRule')) + ' · ' + when,
            style: { opacity: '0.65', fontSize: '11px', wordBreak: 'break-all' },
          }));
          macGroup.appendChild(row);
        }
      })();

      // Data management
      const exportSection = createEl('div', { className: 'nook-privacy-section' });
      exportSection.appendChild(createEl('h3', { textContent: _t('settings.privacy.dataManagement') }));
      const exportActions = createEl('div', { className: 'nook-data-actions' });

      const exportBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.privacy.exportAllData') });
      exportBtn.addEventListener('click', async () => {
        exportBtn.disabled = true;
        const prevLabel = exportBtn.textContent;
        exportBtn.textContent = _t('settings.privacy.exporting');
        try {
          // Pull every real data domain, not just the in-memory settings cache.
          const isLinux = typeof process !== 'undefined' && process.platform === 'linux';
          const settings = systemSettings.exportSnapshot();
          const files = isLinux
            ? await FS.exportNodes()
            : await OS.workers.fs.call('getAllFiles');
          if (!isAlive()) return;

          // localStorage holds per-app data with no shared key prefix —
          // sweep it wholesale (this is a dedicated app window, not a shared origin).
          const localStorageData = {};
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            localStorageData[key] = localStorage.getItem(key);
          }

          const data = {
            settings,
            files,
            localStorage: localStorageData,
            version:    OS.version,
            exportDate: new Date().toISOString()
          };
          const json = JSON.stringify(data, null, 2);
          let delivered = false;
          let cancelled = false;
          if (typeof SystemDialogs !== 'undefined' && typeof SystemDialogs.saveContent === 'function') {
            const target = await SystemDialogs.saveContent({
              title: _t('settings.privacy.exportTo'),
              suggestedName: 'novabyte-export.json',
              accept: '.json,application/json'
            }, json);
            if (!target) cancelled = true;
            else delivered = true;
          } else if (typeof SystemDialogs !== 'undefined' && typeof SystemDialogs.save === 'function') {
            const target = await SystemDialogs.save({
              title: _t('settings.privacy.exportTo'),
              suggestedName: 'novabyte-export.json',
              accept: '.json,application/json'
            });
            if (!target) {
              cancelled = true; // user closed the dialog — no export, no toast
            } else {
              let fsMod = null;
              try { fsMod = (typeof require === 'function') ? require('fs') : null; } catch (_) { fsMod = null; }
              if (fsMod && typeof fsMod.promises?.writeFile === 'function') {
                await fsMod.promises.writeFile(target.path, json, 'utf8');
                delivered = true;
              }
            }
          }
          if (cancelled) return;
          if (!delivered) {
            const blob = new Blob([json], { type: 'application/json' });
            const url  = URL.createObjectURL(blob);
            const a    = createEl('a', { href: url, download: 'novabyte-export.json' });
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          }
          Notify.show({ title: _t('settings.privacy.dataExported'), body: _t('settings.privacy.dataExportedBody'), type: 'success', appName: 'Nook' });
        } catch (err) {
          Notify.show({ title: _t('settings.privacy.exportFailed'), body: err?.message || _t('settings.privacy.couldNotExport'), type: 'error', appName: 'Nook' });
        } finally {
          if (isAlive()) {
            exportBtn.disabled = false;
            exportBtn.textContent = prevLabel;
          }
        }
      }, { signal: lifecycle.signal });
      exportActions.appendChild(exportBtn);

      const importBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.privacy.importData') });
      importBtn.addEventListener('click', async () => {
        try {
          const picked = await SystemDialogs.open({
            title: _t('settings.privacy.importData'),
            startPath: (typeof os !== 'undefined' ? os.homedir() : null) || '/home/nbosp',
            accept: '.json',
            filter: (name, isDir) => isDir || name.endsWith('.json'),
          });
          if (!picked) return;
          const text = typeof picked.content === 'string' ? picked.content : picked.content.toString('utf8');
          const data = JSON.parse(text);

          const writes = [];
          let skippedSettings = [];
          const isLinux = typeof process !== 'undefined' && process.platform === 'linux';
          if (data.settings && typeof data.settings === 'object') {
            const result = await systemSettings.import(data.settings);
            skippedSettings = result.skipped;
          }
          if (Array.isArray(data.files) && data.files.length) {
            writes.push(isLinux
              ? FS.importNodes(data.files)
              : OS.workers.fs.call('putFiles', data.files));
          }

          // Wait for every fs-backed write to actually land before reporting success
          const results = await Promise.allSettled(writes);
          if (!isAlive()) return;
          const failed = results.some(r => r.status === 'rejected');

          if (data.localStorage && typeof data.localStorage === 'object') {
            for (const [k, v] of Object.entries(data.localStorage)) {
              // Skip machine/session-specific keys that must never be
              // restored from an untrusted file
              if (IMPORT_PROTECTED_KEYS.has(k)) {
                devLog('Skipping protected key during import:', k);
                continue;
              }
              try { localStorage.setItem(k, v); } catch (err) { devLog('localStorage.setItem failed for', k, err); }
            }
          }

          if (!isAlive()) return;
          if (failed || skippedSettings.length) {
            const details = [];
            if (failed) details.push(_t('settings.privacy.someDataNotSaved'));
            if (skippedSettings.length) details.push(_t('settings.privacy.settingsSkipped', { count: skippedSettings.length }));
            Notify.show({ title: _t('settings.privacy.importIncomplete'), body: details.join(' '), type: 'error', appName: 'Nook' });
          } else {
            Notify.show({ title: _t('settings.privacy.dataImported'), body: _t('settings.privacy.dataImportedBody'), type: 'success', appName: 'Nook' });
          }
        } catch (err) {
          devLog('Import failed:', err);
          Notify.show({ title: _t('settings.privacy.importFailed'), body: err?.message || _t('settings.privacy.couldNotImport'), type: 'error', appName: 'Nook' });
        }
      }, { signal: lifecycle.signal });
      exportActions.appendChild(importBtn);
      exportSection.appendChild(exportActions);
      mainContent.appendChild(exportSection);

      // Admin access — controls the server-side admin-state flag that
      // req.user.role derives from. Off by default. Turning this on doesn't
      // itself give any app access; it just makes the machine capable of
      // honoring an admin:*-granted app's requests.
      const adminSection = createEl('div', { className: 'nook-privacy-section' });
      adminSection.appendChild(createEl('h3', { textContent: _t('settings.privacy.adminAccess') }));
      adminSection.appendChild(createEl('p', {
        textContent: _t('settings.privacy.adminAccessHint'),
        style: { color: 'var(--text-secondary, #8b949e)', fontSize: '13px', marginBottom: '12px' }
      }));
      if (!isAdminUser()) {
        // 2026-11-15: the machine-wide admin-mode flag is administrator-only.
        adminSection.appendChild(adminLockPanel());
        mainContent.appendChild(adminSection);
        return;
      }
      const adminRow = createEl('div', { className: 'nook-toggle-row' });
      adminRow.appendChild(createEl('span', { textContent: _t('settings.privacy.enableAdminMode') }));
      const adminToggle = createEl('button', {
        className: 'toggle',
        role: 'switch',
        'aria-checked': 'false',
        'aria-label': _t('settings.privacy.toggleAdminAria'),
        disabled: true
      });
      adminRow.appendChild(adminToggle);
      adminSection.appendChild(adminRow);
      mainContent.appendChild(adminSection);

      // State lives server-side (not OS.settings/localStorage), so fetch the
      // current value and enable the control once known, rather than flash
      // an incorrect initial state.
      async function requestAdminMode(method = 'GET', body) {
        const sessionManager = window.SessionManager;
        if (typeof sessionManager?.authFetch === 'function') {
          const result = await sessionManager.authFetch('/api/security/admin-mode', { method, body });
          if (!result.ok) {
            throw new Error(result.json?.message || result.error || `Request failed (${result.status})`);
          }
          return result.json;
        }

        const headers = { 'Content-Type': 'application/json' };
        const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content || '';
        if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
        const response = await fetch('/api/security/admin-mode', {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body)
        });
        const json = await response.json();
        if (!response.ok) {
          throw new Error(json?.message || `Request failed (${response.status})`);
        }
        return json;
      }

      (async () => {
        try {
          const json = await requestAdminMode();
          if (!isAlive()) return;
          if (!json?.success) throw new Error(json?.message || 'Could not load admin status');
          adminToggle.classList.toggle('active', !!json.adminEnabled);
          adminToggle.setAttribute('aria-checked', String(!!json.adminEnabled));
        } catch (error) {
          if (!isAlive()) return;
          adminSection.appendChild(createEl('p', {
            textContent: _t('settings.privacy.adminStatusError', { message: error?.message || _t('settings.shared.requestFailed') }),
            style: { color: 'var(--danger, #f85149)', fontSize: '12px', marginTop: '8px' }
          }));
          return;
        }
        if (isAlive()) adminToggle.disabled = false;
      })();

      adminToggle.addEventListener('click', async () => {
        if (adminToggle.disabled) return;
        const next = !adminToggle.classList.contains('active');
        adminToggle.disabled = true;
        try {
          const json = await requestAdminMode('POST', { enabled: next });
          if (!isAlive()) return;
          if (!json?.success) throw new Error(json?.message || 'Request failed');
          adminToggle.classList.toggle('active', !!json.adminEnabled);
          adminToggle.setAttribute('aria-checked', String(!!json.adminEnabled));
          Notify.show({
            title: json.adminEnabled ? _t('settings.privacy.adminModeEnabled') : _t('settings.privacy.adminModeDisabled'),
            body: json.adminEnabled
              ? _t('settings.privacy.adminModeEnabledBody')
              : _t('settings.privacy.adminModeDisabledBody'),
            type: 'success', appName: 'Nook'
          });
        } catch (err) {
          if (!isAlive()) return;
          Notify.show({ title: _t('settings.privacy.adminModeUpdateFailed'), body: err?.message || _t('settings.privacy.tryAgain'), type: 'error', appName: 'Nook' });
        } finally {
          if (isAlive()) adminToggle.disabled = false;
        }
      }, { signal: lifecycle.signal });
    }

    // ── Admin gating (2026-11-15) ────────────────────────────────────
    // Root access, the Privacy admin-mode toggle, System's recovery-boot
    // toggle and Storage's factory wipe are administrator-only surfaces:
    // standard accounts get a lock panel with a sign-in affordance instead
    // of the controls (mirrors the Users app's roleDeniedSplash pattern).
    function isAdminUser() {
      try {
        return typeof SessionManager !== 'undefined'
          && typeof SessionManager.isAdmin === 'function'
          && SessionManager.isAdmin();
      } catch (_) { return false; }
    }

    function adminLockPanel() {
      const panel = createEl('div', { className: 'nook-group', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '26px 18px', gap: '8px', textAlign: 'center' } });
      const icon = createEl('div', { 'aria-hidden': 'true', style: { opacity: '0.7' } });
      icon.innerHTML = svgIcon('lock', 26);
      panel.appendChild(icon);
      panel.appendChild(createEl('div', { style: { fontSize: '14px', fontWeight: '600' }, textContent: _t('settings.adminLock.title') }));
      panel.appendChild(createEl('div', { style: { fontSize: '12.5px', color: 'var(--text-secondary, #8b949e)', maxWidth: '440px', lineHeight: '1.5' }, textContent: _t('settings.adminLock.body') }));
      const signIn = createEl('button', { className: 'btn btn-sm', style: { marginTop: '6px' }, textContent: _t('settings.adminLock.switchUser') });
      signIn.addEventListener('click', async () => {
        // LockScreenService.switchUser() suspends the current session before
        // showing the picker — showLoginPicker() alone silently bails while
        // a session is locally active (M10 guard), which is why this button
        // used to do nothing.
        try { await window.LockScreenService?.switchUser?.(); }
        catch (_) {
          try { await window.LockScreenService?.showLoginPicker?.(); } catch (_) { /* lock screen unavailable in this context */ }
        }
      }, { signal: lifecycle.signal });
      panel.appendChild(signIn);
      return panel;
    }

    function renderRootAccess() {
      mainContent.appendChild(createEl('h2', { textContent: _t('settings.sidebar.root'), style: { marginBottom: '8px' } }));
      mainContent.appendChild(createEl('p', {
        textContent: _t('settings.root.intro'),
        style: { color: 'var(--text-secondary, #8b949e)', fontSize: '13px', lineHeight: '1.55', marginBottom: '18px' }
      }));

      // 2026-11-15: Root access is an administrator-only surface — standard
      // accounts see the lock panel instead of the controls.
      if (!isAdminUser()) {
        mainContent.appendChild(adminLockPanel());
        return;
      }

      const devMode = systemSettings.get('devMode') === true;
      const rootEnabled = systemSettings.get('rootAccessEnabled') === true;
      const masterGroup = createEl('div', { className: 'nook-group' });
      masterGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.root.mode') }));

      if (!devMode) {
        masterGroup.appendChild(createEl('p', {
          textContent: _t('settings.root.enableDevModeFirst'),
          style: { color: 'var(--text-warning, #d29922)', fontSize: '13px', margin: '0' }
        }));
      } else {
        const masterRow = createEl('div', { className: 'nook-toggle-row' });
        masterRow.appendChild(createEl('span', { textContent: _t('settings.root.enableForDevice') }));
        const masterToggle = createEl('button', {
          className: 'toggle' + (rootEnabled ? ' active' : ''),
          role: 'switch',
          'aria-checked': String(rootEnabled),
          'aria-label': _t('settings.root.enableRootAccess')
        });
        masterToggle.addEventListener('click', async () => {
          const enable = !systemSettings.get('rootAccessEnabled');
          if (enable && await showRootModeWarning() !== 'confirm') return;
          if (!isAlive()) return;
          window.NovaByteSystem.developer.setRootAccess(enable);
          masterToggle.classList.toggle('active', enable);
          masterToggle.setAttribute('aria-checked', String(enable));
          Notify.show({
            title: enable ? _t('settings.root.enabled') : _t('settings.root.disabled'),
            body: enable
              ? _t('settings.root.enabledBody')
              : _t('settings.root.disabledBody'),
            type: enable ? 'warn' : 'info',
            appName: 'Settings'
          });
          if (!enable && typeof AppSandbox !== 'undefined'
            && AppSandbox.reloadAfterRootRevocation?.('Root Access was disabled')) return;
          renderContent();
        }, { signal: lifecycle.signal });
        masterRow.appendChild(masterToggle);
        masterGroup.appendChild(masterRow);
      }
      mainContent.appendChild(masterGroup);

      // Active root session (NovaRoot broker) — polkit-style session indicator.
      try {
        const ns = window.NovaRoot;
        if (ns && typeof ns.status === 'function') {
          const st = ns.status();
          const sessGroup = createEl('div', { className: 'nook-group' });
          sessGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.root.session') }));
          const sessRow = createEl('div', { className: 'nook-toggle-row' });
          sessRow.appendChild(createEl('span', {
            textContent: st.sessionActive
              ? _t('settings.root.sessionActive')
              : _t('settings.root.sessionInactive')
          }));
          if (st.sessionActive) {
            const endBtn = createEl('button', { className: 'btn btn-sm btn-danger', textContent: _t('settings.root.endSession') });
            endBtn.addEventListener('click', async () => {
              try { await window.NovaRoot.endSession(); } catch (error) {
                console.warn('[Settings] Ending root session failed:', error);
              }
              Notify.show({
                title: _t('settings.root.sessionEnded'),
                body: _t('settings.root.sessionEndedBody'),
                type: 'info',
                appName: 'Settings'
              });
              renderContent();
            }, { signal: lifecycle.signal });
            sessRow.appendChild(endBtn);
          }
          sessGroup.appendChild(sessRow);
          mainContent.appendChild(sessGroup);
        }
      } catch (error) {
        console.warn('[Settings] NovaRoot status unavailable:', error);
      }

      if (!devMode || !rootEnabled) {
        mainContent.appendChild(createEl('div', {
          className: 'empty-state',
          textContent: !devMode
            ? _t('settings.root.executionDisabledDevMode')
            : _t('settings.root.executionDisabled'),
          style: { height: 'auto', padding: '18px 0', alignItems: 'flex-start', justifyContent: 'flex-start' }
        }));
        return;
      }

      const rootAppsById = new Map();
      for (const app of (typeof AppRegistry !== 'undefined' ? AppRegistry.getAllApps() : [])) {
        if (app?.id) rootAppsById.set(app.id, app);
      }
      try {
        const installedPackages = (window.NovaAppPackageStore?.loadRegistry?.()) ?? JSON.parse(localStorage.getItem('nova_installed_apps') || '[]');
        if (Array.isArray(installedPackages)) {
          for (const app of installedPackages) {
            if (app?.id && !rootAppsById.has(app.id)) rootAppsById.set(app.id, app);
          }
        }
      } catch (error) {
        console.error('[Settings] Could not read installed packages for Root Access:', error);
      }
      const rootApps = [...rootAppsById.values()].filter(app => {
        const declared = [
          ...(Array.isArray(app.permissions) ? app.permissions : []),
          ...(Array.isArray(app.manifest?.permissions) ? app.manifest.permissions : [])
        ].includes('system:root');
        const granted = AppPermissionManager.getAppPermissions(app.id)
          .some(grant => grant.permission === 'system:root' && grant.granted === true);
        return declared || granted;
      });
      const appGroup = createEl('div', { className: 'nook-group' });
      appGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.root.appsRequesting') }));
      if (!rootApps.length) {
        appGroup.appendChild(createEl('p', {
          textContent: _t('settings.root.noRootApps'),
          style: { color: 'var(--text-secondary, #8b949e)', fontSize: '13px', margin: '0' }
        }));
      }
      for (const app of rootApps) {
        const row = createEl('div', { className: 'nook-toggle-row' });
        const details = createEl('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } });
        details.appendChild(createEl('span', { textContent: app.name || app.id }));
        details.appendChild(createEl('span', {
          textContent: app.id,
          style: { color: 'var(--text-secondary, #8b949e)', fontSize: '11px' }
        }));
        const rootGrant = AppPermissionManager.getAppPermissions(app.id)
          .find(grant => grant.permission === 'system:root' && grant.granted === true);
        const granted = !!rootGrant;
        const toggle = createEl('button', {
          className: 'toggle' + (granted ? ' active' : ''),
          role: 'switch',
          'aria-checked': String(granted),
          'aria-label': _t('settings.root.appToggleAria', { app: app.name || app.id }),
          disabled: !granted && (!devMode || !rootEnabled)
        });
        toggle.addEventListener('click', async () => {
          toggle.disabled = true;
          try {
            const existingGrant = AppPermissionManager.getAppPermissions(app.id)
              .some(grant => grant.permission === 'system:root' && grant.granted === true);
            if (existingGrant) {
              await AppPermissionManager.revokePermission('system:root', app.id);
              Notify.show({ title: _t('settings.root.revoked'), body: _t('settings.root.revokedBody', { app: app.name }), type: 'success', appName: 'Settings' });
              if (typeof AppSandbox !== 'undefined'
                && AppSandbox.reloadAfterRootRevocation?.(`Root access for ${app.id} was revoked`)) return;
            } else {
              if (!devMode || !rootEnabled) return;
              const grantedNow = await AppPermissionManager.requestPermission('system:root', app.id, { appName: app.name });
              if (!grantedNow) return;
            }
          } catch (err) {
            Notify.show({ title: _t('settings.root.updateFailed'), body: err?.message || _t('settings.root.tryAgain'), type: 'error', appName: 'Settings' });
          } finally {
            if (isAlive()) renderContent();
          }
        }, { signal: lifecycle.signal });
        row.append(details, toggle);
        appGroup.appendChild(row);
      }
      mainContent.appendChild(appGroup);

      const auditGroup = createEl('div', { className: 'nook-group' });
      auditGroup.appendChild(createEl('div', { className: 'nook-group-title', textContent: _t('settings.root.auditLog') }));
      auditGroup.appendChild(createEl('p', {
        textContent: _t('settings.root.auditHint'),
        style: { color: 'var(--text-secondary, #8b949e)', fontSize: '12px', lineHeight: '1.5' }
      }));
      const auditEntries = (typeof AppSandbox !== 'undefined' ? AppSandbox.getRootAuditLog?.() || [] : []).slice(0, 100);
      if (!auditEntries.length) {
        auditGroup.appendChild(createEl('p', {
          textContent: _t('settings.root.noActivity'),
          style: { color: 'var(--text-secondary, #8b949e)', fontSize: '12px', margin: '0' }
        }));
      } else {
        for (const entry of auditEntries) {
          const item = createEl('div', { className: 'nook-row' });
          const when = new Date(entry.timestamp).toLocaleString();
          item.appendChild(createEl('span', {
            textContent: `${when} — ${entry.appName || entry.appId}: ${entry.api}`,
            style: { fontSize: '12px', lineHeight: '1.45', overflowWrap: 'anywhere' }
          }));
          auditGroup.appendChild(item);
        }
      }
      mainContent.appendChild(auditGroup);
    }

    function showRootModeWarning() {
      return new Promise(resolve => {
        const overlay = createEl('div', {
          style: 'position:fixed;inset:0;z-index:99001;background:rgba(0,0,0,.72);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:16px;'
        });
        const ac = mountOverlay(overlay);
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          dismissOverlay(overlay);
          resolve(value);
        };
        ac.signal.addEventListener('abort', () => finish(null));
        const card = createEl('div', {
          style: 'background:var(--bg-elevated,#1b1f23);border:2px solid var(--text-danger,#f85149);border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.65);padding:24px;max-width:540px;width:100%;'
        });
        card.appendChild(createEl('h2', {
          textContent: _t('settings.root.confirmTitle'),
          style: { color: 'var(--text-danger, #f85149)', margin: '0 0 12px' }
        }));
        card.appendChild(createEl('p', {
          textContent: _t('settings.root.confirmBody1'),
          style: { color: 'var(--text-secondary, #c9d1d9)', fontSize: '13px', lineHeight: '1.55' }
        }));
        card.appendChild(createEl('p', {
          textContent: _t('settings.root.confirmBody2'),
          style: { color: 'var(--text-danger, #ff7b72)', fontSize: '13px', lineHeight: '1.55' }
        }));
        const actions = createEl('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '18px' } });
        const cancel = createEl('button', { className: 'btn', textContent: _t('common.cancel') });
        const enable = createEl('button', { className: 'btn btn-danger', textContent: _t('settings.root.enableRootAccess') });
        actions.append(cancel, enable);
        card.appendChild(actions);
        overlay.appendChild(card);
        overlay.addEventListener('click', event => {
          if (event.target === overlay || event.target === cancel) finish(null);
          else if (event.target === enable) finish('confirm');
        }, { signal: ac.signal });
        enable.focus();
      });
    }

    // Shortcuts
    function renderShortcuts() {
      mainContent.appendChild(createEl('h2', { textContent: 'Keyboard Shortcuts', style: { marginBottom: '20px' } }));
      const thirdPartyHomeApp = getThirdPartyHomeApp();
      if (thirdPartyHomeApp) mainContent.appendChild(createThirdPartyLauncherNotice(thirdPartyHomeApp));

      const searchWrapper = createEl('div', { className: 'nook-shortcuts-search' });
      const search        = createEl('input', { id: 'shortcuts-search-input', name: 'shortcuts-search', placeholder: 'Search shortcuts...', type: 'search' });
      searchWrapper.appendChild(search);
      mainContent.appendChild(searchWrapper);

      const table = createEl('table', { className: 'nook-shortcuts-table' });
      const thead = createEl('thead');
      const hRow  = createEl('tr');
      for (const text of ['Action', 'Shortcut', '']) hRow.appendChild(createEl('th', { textContent: text }));
      thead.appendChild(hRow);
      table.appendChild(thead);

      const tbody = createEl('tbody');

      // Parse custom shortcuts once — corrupt storage no longer crashes.
      // Registry-backed (HKNU/shell/shortcuts) via RegistryPrefs.
      let customShortcuts;
      try { customShortcuts = (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.shortcuts) ? RegistryPrefs.shortcuts() : {}; }
      catch (err) { devLog('custom shortcuts read failed:', err); customShortcuts = {}; }

      function captureKeyBinding(action) {
        return new Promise(resolve => {
          const overlay = createEl('div', {
            tabIndex: -1,
            style: 'position:fixed;inset:0;background:rgba(0,0,0,0.85);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;z-index:9999;outline:none'
          });
          const ac = mountOverlay(overlay);
          let settled = false;
          const finish = (value) => {
            if (settled) return;
            settled = true;
            dismissOverlay(overlay);
            resolve(value);
          };
          ac.signal.addEventListener('abort', () => finish(null));

          const msg      = createEl('div', { style: 'background:var(--bg-elevated);padding:30px 40px;border-radius:12px;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,0.5)' });
          const title    = createEl('h3', { style: 'margin-bottom:15px;color:var(--text-primary)', textContent: 'Rebind: ' + action });
          const subtitle = createEl('p',   { textContent: 'Press any key combination...', style: 'color:var(--text-secondary);margin-bottom:20px' });
          const captureEl = createEl('div', {
            textContent: 'Waiting...',
            style: 'font-family:var(--font-mono);font-size:18px;padding:10px 20px;background:var(--bg-sunken);border-radius:6px;color:var(--accent)'
          });
          msg.append(title, subtitle, captureEl);
          overlay.appendChild(msg);

          function keyHandler(e) {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') { finish(null); return; }
            const parts = [];
            if (e.ctrlKey)  parts.push('Ctrl');
            if (e.altKey)   parts.push('Alt');
            if (e.shiftKey) parts.push('Shift');
            if (e.metaKey)  parts.push('Win');
            if (e.key && !['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
              parts.push(e.key.length === 1 ? e.key.toUpperCase() : e.key);
            }
            if (parts.length > 0) {
              captureEl.textContent = parts.join('+');
              setTimeout(() => finish(parts.join('+')), 400);
            }
          }

          overlay.addEventListener('keydown', keyHandler, true);
          overlay.style.cursor = 'wait';
          requestAnimationFrame(() => overlay.focus());
        });
      }

      // Build rows and cache their text for fast search filtering
      const rows = [];
      const rowTexts = [];

      for (const s of SHORTCUTS_LIST) {
        const row      = createEl('tr');
        const actionTd = createEl('td', { textContent: s.action });
        const keyTd  = createEl('td');
        const keySpan = createEl('span', { className: 'nook-shortcut-key', textContent: customShortcuts[s.action] || s.key });
        keyTd.appendChild(keySpan);
        const rebindTd = createEl('td');
        const btn = createEl('button', { className: 'btn btn-sm nook-rebind-btn', textContent: 'Rebind' });
        const launcherOnlyShortcut = ['Open Launchpad', 'Show Desktop'].includes(s.action);
        if (thirdPartyHomeApp && launcherOnlyShortcut) {
          btn.disabled = true;
          row.style.opacity = '0.55';
          row.setAttribute('aria-disabled', 'true');
        }
        btn.addEventListener('click', async () => {
          const newKey = await captureKeyBinding(s.action);
          if (!isAlive()) return;
          if (newKey) {
            customShortcuts[s.action] = newKey;
            try { if (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.setShortcuts) RegistryPrefs.setShortcuts(customShortcuts); } catch (err) { devLog('shortcut save failed:', err); }
            keySpan.textContent = newKey;
            // Update cached search text so the new binding is findable
            const idx = rows.indexOf(row);
            if (idx !== -1) rowTexts[idx] = (s.action + ' ' + newKey).toLowerCase();
          }
        }, { signal: lifecycle.signal });
        rebindTd.appendChild(btn);
        row.append(actionTd, keyTd, rebindTd);
        tbody.appendChild(row);
        rows.push(row);
        rowTexts.push((s.action + ' ' + (customShortcuts[s.action] || s.key)).toLowerCase());
      }

      table.appendChild(tbody);
      mainContent.appendChild(table);

      // Search — uses cached text instead of re-reading textContent per keystroke
      search.addEventListener('input', () => {
        const query = search.value.toLowerCase();
        for (let i = 0; i < rows.length; i++) {
          rows[i].style.display = rowTexts[i].includes(query) ? '' : 'none';
        }
      }, { signal: lifecycle.signal });
    }

    // About
    function renderAbout() {
      const body = createEl('div', { className: 'nook-about-body' });
      const linuxInfo = {
        distribution: _t('settings.about.notLinux'),
        kernel: _t('settings.about.unavailable'),
        architecture: _t('settings.about.unavailable')
      };
      if (typeof process !== 'undefined' && process.platform === 'linux') {
        try {
          const os = require('os');
          const fs = require('fs');
          linuxInfo.kernel = os.release();
          linuxInfo.architecture = os.arch();
          linuxInfo.distribution = _t('settings.about.novabyteBuildroot');
          const releaseFile = fs.readFileSync('/etc/os-release', 'utf8');
          const prettyName = releaseFile.match(/^PRETTY_NAME=(.*)$/m)?.[1];
          if (prettyName) {
            linuxInfo.distribution = prettyName.replace(/^["']|["']$/g, '');
          }
        } catch (error) {
          console.warn('[Settings] Could not read Linux release details:', error);
        }
      }

      function mkSection(title, icon) {
        const wrap = createEl('div', { style: 'background:var(--bg-sunken);border:1px solid var(--border-subtle);border-radius:12px;overflow:hidden;' });
        const hdr  = createEl('div', { style: 'padding:11px 16px;border-bottom:1px solid var(--border-subtle);display:flex;align-items:center;gap:8px;background:rgba(255,255,255,0.025);' });
        hdr.appendChild(createEl('span', { textContent: icon,  style: 'font-size:13px;', 'aria-hidden': 'true' }));
        hdr.appendChild(createEl('span', { textContent: title, style: 'font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.09em;color:var(--text-muted);' }));
        const rows = createEl('div', { style: 'padding:0 16px;' });
        wrap.append(hdr, rows);
        return { wrap, rows };
      }

      function mkRow(label, value, last) {
        const row = createEl('div', { className: 'nook-about-row', style: 'display:flex;justify-content:space-between;align-items:center;padding:9px 0;font-size:12.5px;' + (last ? '' : 'border-bottom:1px solid var(--border-subtle);') });
        const lbl = createEl('span', { textContent: label, style: 'color:var(--text-secondary);margin-right:12px;' });
        const val = createEl('span', { className: 'nook-about-value', style: 'color:var(--text-primary);font-weight:500;text-align:right;' });
        val.textContent = value;
        row.append(lbl, val);
        return row;
      }

      // Software
      const { wrap: swWrap, rows: swRows } = mkSection(_t('settings.about.softwareInfo'), '\uD83D\uDCBF');

      const logoRow = createEl('div', { style: 'padding:18px 0 14px;display:flex;align-items:center;gap:14px;border-bottom:1px solid var(--border-subtle);' });
      const logoBox = createEl('div', { style: 'width:64px;height:64px;display:flex;align-items:center;justify-content:center;flex-shrink:0;' });
      logoBox.appendChild(createEl('img', {
        src: '/assets/icon.svg',
        width: 64,
        height: 64,
        alt: '',
        draggable: false,
        style: 'display:block;object-fit:contain;',
      }));
      const logoMeta = createEl('div');
      const lgTitle  = createEl('div', { style: 'font-size:17px;font-weight:800;background:linear-gradient(130deg,var(--text-primary) 25%,var(--accent) 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;margin-bottom:4px;line-height:1.15;', textContent: 'NovaByte' });
      const verBadge = createEl('div', { 'data-os-version': '', 'data-os-version-prefix': 'v', style: 'display:inline-flex;align-items:center;gap:5px;background:rgba(88,166,255,0.12);border:1px solid rgba(88,166,255,0.3);border-radius:20px;padding:2px 11px;font-size:11px;font-weight:700;color:var(--accent);margin-bottom:3px;', textContent: 'v' + OS.version });
      const tagline = createEl('div', { style: 'font-size:10.5px;color:var(--text-muted);font-style:italic;', textContent: '' });
      logoMeta.append(lgTitle, verBadge, tagline);
      logoRow.append(logoBox, logoMeta);
      swRows.appendChild(logoRow);
      swRows.appendChild(mkRow(_t('settings.about.operatingSystem'), linuxInfo.distribution));
      swRows.appendChild(mkRow(_t('settings.about.linuxKernel'), linuxInfo.kernel));
      swRows.appendChild(mkRow(_t('settings.about.architecture'), linuxInfo.architecture));

      // Version row — easter egg: 7 clicks launches Snake
      const novaVersionRow = createEl('div', {
        className: 'nook-row clickable',
        style: 'display:flex;justify-content:space-between;align-items:center;padding:9px 0;font-size:12.5px;border-bottom:1px solid var(--border-subtle);cursor:pointer;transition:background 0.15s;border-radius:6px;',
        role: 'button',
        tabindex: '0',
        'aria-label': _t('settings.about.versionAria')
      });
      novaVersionRow.addEventListener('mouseenter', () => { novaVersionRow.style.background = 'rgba(88,166,255,0.08)'; });
      novaVersionRow.addEventListener('mouseleave', () => { novaVersionRow.style.background = 'transparent'; });
      const novaVerLabel = createEl('span', { textContent: _t('settings.about.novabyteVersion'), style: 'color:var(--text-secondary);flex-shrink:0;margin-right:12px;' });
      const novaVerValue = createEl('span', { 'data-os-version': '', 'data-os-version-prefix': 'v', style: 'color:var(--text-primary);font-weight:500;text-align:right;max-width:65%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', textContent: 'v' + OS.version });
      novaVersionRow.append(novaVerLabel, novaVerValue);

      let clickCount = 0;
      let clickTimeout = null;
      function handleVersionClick() {
        clickCount++;
        if (clickCount >= 7) {
          clickCount = 0;
          if (clickTimeout) { clearTimeout(clickTimeout); clickTimeout = null; }
          window.NovaByteEasterEgg.launch();
          return;
        }
        if (clickTimeout) clearTimeout(clickTimeout);
        clickTimeout = setTimeout(() => { clickCount = 0; clickTimeout = null; }, 1500);
      }
      novaVersionRow.addEventListener('click', handleVersionClick, { signal: lifecycle.signal });
      novaVersionRow.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleVersionClick(); }
      }, { signal: lifecycle.signal });
      swRows.appendChild(novaVersionRow);
      swRows.appendChild(mkRow(_t('settings.about.buildDate'),  '2026-12-31'));

      const secRow      = createEl('div', { style: 'display:flex;justify-content:space-between;align-items:center;padding:9px 0;font-size:12.5px;border-top:1px solid var(--border-subtle);border-radius:6px;' });
      const secRowLeft  = createEl('div', { style: 'display:flex;align-items:center;gap:6px;' });
      secRowLeft.appendChild(createEl('span', { textContent: _t('settings.about.securityPatchLevel'), style: 'color:var(--text-secondary);' }));
      secRow.appendChild(secRowLeft);
      const secRowRight = createEl('div', { style: 'display:flex;align-items:center;gap:6px;' });
      const secBadge    = createEl('span', { style: 'display:inline-flex;align-items:center;gap:5px;background:color-mix(in srgb,var(--text-success) 12%,transparent);border:1px solid color-mix(in srgb,var(--text-success) 35%,transparent);border-radius:20px;padding:2px 10px;font-size:10.5px;font-weight:700;color:var(--text-success);', textContent: '\uD83D\uDD12 ' + (typeof OS !== 'undefined' && OS.securityPatch ? OS.securityPatch : '2026-12-21') });
      secRowRight.appendChild(secBadge);
      secRow.appendChild(secRowRight);
      swRows.appendChild(secRow);

      // Platform signature tier — the AOSP ro.build.tags-style label for
      // the active System signing key: 'test-keys' when the OS runs on the
      // committed public test pair (every default clone/fork build),
      // 'release-keys' when the operator rotated to an offline release key.
      // Shown next to the patch level so a test-key build can never
      // masquerade as a release-key one (see keys/README.md).
      const signatureTier = (typeof TrustStore !== 'undefined' && TrustStore?.systemSignatureTier)
        ? TrustStore.systemSignatureTier()
        : 'test-keys';
      const tierRow      = createEl('div', { style: 'display:flex;justify-content:space-between;align-items:center;padding:9px 0;font-size:12.5px;border-radius:6px;' });
      tierRow.appendChild(createEl('span', { textContent: _t('settings.about.platformSignature'), style: 'color:var(--text-secondary);' }));
      const tierBadge    = createEl('span', {
        style: signatureTier === 'release-keys'
          ? 'display:inline-flex;align-items:center;gap:5px;background:color-mix(in srgb,var(--text-success) 12%,transparent);border:1px solid color-mix(in srgb,var(--text-success) 35%,transparent);border-radius:20px;padding:2px 10px;font-size:10.5px;font-weight:700;color:var(--text-success);'
          : 'display:inline-flex;align-items:center;gap:5px;background:color-mix(in srgb,var(--text-warning) 12%,transparent);border:1px solid color-mix(in srgb,var(--text-warning) 35%,transparent);border-radius:20px;padding:2px 10px;font-size:10.5px;font-weight:700;color:var(--text-warning);',
        title: signatureTier === 'release-keys'
          ? _t('settings.about.signatureReleaseTitle')
          : _t('settings.about.signatureTestTitle'),
        textContent: signatureTier === 'release-keys' ? _t('settings.about.releaseKeys') : _t('settings.about.testKeys'),
      });
      const tierRowRight = createEl('div', { style: 'display:flex;align-items:center;gap:6px;' });
      tierRowRight.appendChild(tierBadge);
      tierRow.appendChild(tierRowRight);
      swRows.appendChild(tierRow);
      body.appendChild(swWrap);

      // Hardware
      const { wrap: hwWrap, rows: hwRows } = mkSection(_t('settings.about.hardware'), '\uD83D\uDDA5\uFE0F');
      const hardware = window.NovaByteSystem.hardware.getInventory();
      const graphicsSummary = hardware.supported
        ? hardware.graphics.map(device => [device.vendor, device.driver].filter(Boolean).join(' ')).filter(Boolean).join(', ') || _t('settings.about.noGraphics')
        : _t('settings.about.unavailable');
      [
        [_t('settings.about.screenResolution'), hardware.display?.resolution
          ? `${hardware.display.resolution.width}\u00D7${hardware.display.resolution.height}`
          : screen.width + '\u00D7' + screen.height,                                                               false],
        [_t('settings.about.colourDepth'),      screen.colorDepth + ' bit',                                                             false],
        [_t('settings.about.pixelRatio'),       window.devicePixelRatio + '\u00D7',                                                     false],
        [_t('settings.about.cpuCores'),         String(hardware.cpu?.logicalCores || navigator.hardwareConcurrency || _t('settings.about.unknown')),      false],
        [_t('settings.about.graphicsDevice'),   graphicsSummary,                                                                        false],
        [_t('settings.about.virtualization'),    hardware.virtualization?.vendor || _t('settings.about.notIdentified'),                                   false],
        [_t('settings.about.vmwareTools'),      hardware.vmwareTools?.running ? _t('settings.about.running') : hardware.vmwareTools?.installed ? _t('settings.about.installedNotRunning') : _t('settings.about.notDetected'), false],
        [_t('settings.about.deviceMemory'),     hardware.memory?.totalBytes
          ? `${(hardware.memory.totalBytes / (1024 ** 3)).toFixed(1)} GB`
          : navigator.deviceMemory ? _t('settings.about.memoryApprox', { value: navigator.deviceMemory }) : _t('settings.about.notReported'),                      false],
        [_t('settings.about.touchPoints'),      navigator.maxTouchPoints > 0 ? _t('settings.about.touchPointsValue', { count: navigator.maxTouchPoints }) : _t('settings.about.none'), true]
      ].forEach(([lbl, val, last]) => hwRows.appendChild(mkRow(lbl, val, last)));
      body.appendChild(hwWrap);

      // Environment
      const { wrap: envWrap, rows: envRows } = mkSection(_t('settings.about.environment'), '\uD83C\uDF10');
      let tz = _t('settings.about.unknown');
      try { tz = systemSettings.get('timezone') || Intl.DateTimeFormat().resolvedOptions().timeZone || _t('settings.about.unknown'); } catch { /* sandboxed */ }
      [
        [_t('settings.about.browser'),         detectBrowser(),                                                                          false],
        [_t('settings.about.platform'),        navigator.platform,                                                                        false],
        [_t('settings.about.region'),          systemSettings.get('region') || navigator.language,                                          false],
        [_t('settings.about.timezone'),        tz,                                                                                        false],
        [_t('settings.about.doNotTrack'),    navigator.doNotTrack === '1' ? _t('settings.about.enabledCheck') : _t('settings.about.notSet'),                             false],
        [_t('settings.about.cookies'),         navigator.cookieEnabled ? _t('settings.about.enabledCheck') : _t('settings.about.disabled'),                                 false],
        [_t('settings.about.serviceWorkers'), ('serviceWorker' in navigator) ? _t('settings.about.supportedCheck') : _t('settings.dateRegion.notSupported'),                    true]
      ].forEach(([lbl, val, last]) => envRows.appendChild(mkRow(lbl, val, last)));
      body.appendChild(envWrap);

      // Legal
      const { wrap: lgWrap, rows: lgRows } = mkSection(_t('settings.about.legal'), '\u2696\uFE0F');
      lgRows.appendChild(mkRow(_t('settings.about.licence'),   'Apache 2.0'));
      lgRows.appendChild(mkRow(_t('settings.about.copyright'), '\u00A9 2026 DirazCoder'));
      body.appendChild(lgWrap);

      // Copy system info
      const copyBtn = createEl('button', { className: 'btn btn-sm', textContent: _t('settings.about.copySystemInfo') });
      copyBtn.addEventListener('click', () => {
        let tzCopy = 'Unknown';
        try { tzCopy = systemSettings.get('timezone') || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unknown'; } catch { /* sandboxed */ }
        const lines = [
          'NovaByte v' + OS.version,
          'Operating System: ' + linuxInfo.distribution,
          'Linux Kernel: ' + linuxInfo.kernel,
          'Architecture: ' + linuxInfo.architecture,
          'Security Update: ' + (typeof OS !== 'undefined' && OS.securityPatch ? OS.securityPatch : '2026-12-21'),
          'Platform Signature: ' + ((typeof TrustStore !== 'undefined' && TrustStore?.systemSignatureTier) ? TrustStore.systemSignatureTier() : 'test-keys'),
          'Browser: '   + detectBrowser(),
          'Platform: '  + navigator.platform,
          'Screen: '    + screen.width + '\u00D7' + screen.height,
          'CPU Cores: ' + (hardware.cpu?.logicalCores || navigator.hardwareConcurrency || 'Unknown'),
          'Graphics: '  + graphicsSummary,
          'Virtualization: ' + (hardware.virtualization?.vendor || 'Not identified'),
          'Region: '    + (systemSettings.get('region') || navigator.language),
          'Timezone: '  + tzCopy
        ];
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(lines.join('\n')).then(
            () => Notify.show({ title: _t('settings.about.copied'), body: _t('settings.about.copiedBody'), type: 'success', appName: 'Nook' }),
            (err) => { devLog('clipboard.writeText failed:', err); Notify.show({ title: _t('settings.about.copyFailed'), body: _t('settings.about.clipboardUnavailable'), type: 'error', appName: 'Nook' }); }
          );
        } else {
          Notify.show({ title: _t('settings.about.copyFailed'), body: _t('settings.about.clipboardUnavailable'), type: 'error', appName: 'Nook' });
        }
      }, { signal: lifecycle.signal });
      body.appendChild(copyBtn);
      mainContent.appendChild(body);
    }

    // Bootstrap
    container.append(sidebar, mainContent);
    content.appendChild(container);

    buildSidebar();
    renderContent();

    // Re-render when relevant settings change elsewhere in the system.
    // Guarded with isAlive() so the handler is a no-op once this window
    // is closed (the listener itself is removed by the returned cleanup).
    if (typeof OS !== 'undefined' && OS.events && typeof OS.events.on === 'function') {
      // Live re-localisation — re-render this window when the OS language
      // changes. Wired exactly once per account mount (the app script can
      // be re-evaluated; an unguarded registration would stack listeners),
      // mirroring the launcher's __launcherLocaleWired pattern.
      if (!window.__settingsLocaleWired) {
        window.__settingsLocaleWired = true;
        OS.events.on('languageChanged', () => {
          try {
            window.NovaI18n?.applyStaticDom?.(document);
            // The sidebar is built once — re-label its buttons, then re-render
            // the currently visible section in the new language.
            for (const [id, btn] of sidebarBtns) {
              const section = SECTIONS.find(s => s.id === id);
              if (!section?.nameKey) continue;
              btn.setAttribute('aria-label', _t(section.nameKey));
              const labelSpan = btn.lastElementChild;
              if (labelSpan) labelSpan.textContent = _t(section.nameKey);
            }
            renderContent();
          } catch (error) { console.warn('[Settings] Language change re-render failed:', error); }
        });
      }
      const settingsHandler = ({ key }) => {
        if (!isAlive()) return;
        if (key === 'devMode' && ['apps', 'root'].includes(currentSection)) renderContent();
        if (key === 'region' && currentSection === 'about') renderContent();
      };
      OS.events.on('settings:changed', settingsHandler);
      const unsubscribeRootAudit = typeof AppSandbox !== 'undefined' && AppSandbox.subscribeRootAudit
        ? AppSandbox.subscribeRootAudit(() => {
          if (!isAlive() || currentSection !== 'root' || rootAuditRefreshTimer) return;
          rootAuditRefreshTimer = setTimeout(() => {
            rootAuditRefreshTimer = null;
            if (isAlive() && currentSection === 'root') renderContent();
          }, 750);
        })
        : null;

      // Return cleanup so the host can tear us down cleanly
      return () => {
        lifecycle.abort();
        closeAllOverlays();
        if (rootAuditRefreshTimer) clearTimeout(rootAuditRefreshTimer);
        unsubscribeRootAudit?.();
        try {
          if (typeof OS.events.off === 'function') OS.events.off('settings:changed', settingsHandler);
        } catch { /* off may not exist — listener is isAlive-guarded */ }
      };
    }
  }
});

})();
