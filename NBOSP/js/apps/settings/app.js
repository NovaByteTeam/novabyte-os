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
      content.replaceChildren();
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', { heading: 'com.nbosp.settings', hint: _t('settings.shared.systemUnavailable') }));
      content.appendChild(warn);
      return;
    }

    // ── Building blocks from the kit ─────────────────────────────────
    // A Settings screen is a list: titled cards (nova-card) whose rows
    // (nova-row) pair a label and a description with kit controls —
    // switches, buttons, fields and selects. The helpers below keep every
    // section on the same kit elements.
    const signal = () => lifecycle.signal;

    // svgIcon returns markup, not an element: wrap it so a kit row, button
    // or card can hold an icon next to its text.
    function iconEl(name, size = 16, className = 'nk-icon') {
      return createEl('span', { className, innerHTML: svgIcon(name, size), 'aria-hidden': 'true' });
    }

    function renderSectionIcon(container, sectionId, icon, size) {
      if (sectionId !== 'vpn') {
        container.replaceChildren(iconEl(icon, size, 'nk-icon-plain'));
        return;
      }
      // svgIcon serves /assets paths as sized <img> markup.
      container.replaceChildren(iconEl('/assets/vpn-icon.svg', size, 'nk-icon-plain'));
    }

    // A kit text field or select keeps its native control inside and
    // forwards only a fixed set of attributes to it; anything else reaches
    // the control once the element is in the document.
    function fieldAttr(field, name, value) {
      field.setAttribute(name, value);
      queueMicrotask(() => field.querySelector('input, select')?.setAttribute(name, value));
    }

    // A titled card. Rows and other content are appended after the title.
    function settingsGroup(title, { wide = false, className = '' } = {}) {
      const card = createEl('nova-card', { className: ('nk-group' + (wide ? ' nk-group--wide' : '') + (className ? ' ' + className : '')).trim() });
      if (title) card.appendChild(createEl('div', { className: 'nova-title nk-group-title', textContent: title }));
      return card;
    }

    // The left side of a row: a label over an optional description.
    function settingsLabel(label, desc) {
      const text = createEl('nova-vstack', { className: 'nk-row-text', gap: '1' });
      text.appendChild(createEl('span', { className: 'nk-row-label', textContent: label }));
      // A description is a string, or an element the caller updates in place.
      if (desc) text.appendChild(typeof desc === 'string' ? createEl('span', { className: 'nova-caption nk-row-desc', textContent: desc }) : desc);
      return text;
    }

    // Puts controls on the right of a row; several share one wrapping row.
    function settingsControls(row, controls) {
      const list = controls.filter(Boolean);
      if (!list.length) return;
      if (list.length === 1) row.appendChild(list[0]);
      else row.appendChild(createEl('nova-hstack', { className: 'nk-controls', gap: 'normal', wrap: 'wrap' }, list));
    }

    // A row: label, optional description, then the control(s).
    function settingsRow(label, desc, ...controls) {
      const row = createEl('nova-row', { className: 'nk-row' });
      row.appendChild(settingsLabel(label, desc));
      settingsControls(row, controls);
      return row;
    }

    // A kit switch. A flip the app must be able to refuse (a confirmation
    // first) goes through onBeforeChange: returning false keeps the switch
    // where it was.
    function kitToggle({ checked = false, ariaLabel, disabled = false, onChange, onBeforeChange } = {}) {
      const toggle = createEl('nova-toggle', { checked, 'aria-label': ariaLabel, disabled });
      toggle.addEventListener('beforechange', event => {
        if (typeof onBeforeChange === 'function' && onBeforeChange(event.detail.checked) === false) event.preventDefault();
      }, { signal: lifecycle.signal });
      toggle.addEventListener('change', () => { onChange?.(toggle.checked); }, { signal: lifecycle.signal });
      return toggle;
    }

    // One row builder for the plain toggles.
    function buildToggleRow({ labelText, desc, ariaLabel, checked, onChange, onBeforeChange }) {
      return settingsRow(labelText, desc, kitToggle({ checked, ariaLabel, onChange, onBeforeChange }));
    }

    // A kit push button. `pressed` marks it as a toggle button.
    function kitButton(label, { id = null, variant = null, disabled = false, title = null, pressed = null, ariaLabel = null, onClick } = {}) {
      const button = createEl('nova-button', { id, variant, disabled, title });
      if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
      if (pressed !== null) button.setAttribute('aria-pressed', String(pressed));
      button.textContent = label;
      if (onClick) button.addEventListener('click', onClick, { signal: lifecycle.signal });
      return button;
    }

    // A kit text field.
    function kitField({ type = 'text', value, placeholder, maxlength, id, name, disabled = false, ariaLabel, autocomplete, spellcheck, className, onInput, onChange } = {}) {
      const field = createEl('nova-text-field', { type, value, placeholder, maxlength, id, name, disabled, className });
      for (const [attribute, attrValue] of Object.entries({ 'aria-label': ariaLabel, autocomplete, spellcheck })) {
        if (attrValue != null) fieldAttr(field, attribute, attrValue);
      }
      if (onInput) field.addEventListener('input', onInput, { signal: lifecycle.signal });
      if (onChange) field.addEventListener('change', onChange, { signal: lifecycle.signal });
      return field;
    }

    // Replaces a kit select's options. Options appended to a connected
    // element would be moved into its inner select on the next microtask,
    // so the inner select is filled directly when it exists.
    function setOptions(select, options) {
      const target = select.querySelector('select') ?? select;
      target.replaceChildren(...options.map(option => createEl('option', {
        value: option.value,
        textContent: option.label ?? option.textContent,
        selected: option.selected ? true : null,
      })));
    }

    // A kit single-choice select.
    function kitSelect({ options = [], value, ariaLabel, disabled = false, onChange } = {}) {
      const select = createEl('nova-select', { disabled });
      if (ariaLabel) fieldAttr(select, 'aria-label', ariaLabel);
      setOptions(select, options);
      if (value !== undefined) select.value = value;
      if (onChange) select.addEventListener('change', onChange, { signal: lifecycle.signal });
      return select;
    }

    // A kit segmented control: one choice out of a few short options.
    function kitSegmented({ options = [], value, ariaLabel, onChange } = {}) {
      const group = createEl('nova-segmented', { 'aria-label': ariaLabel });
      for (const option of options) {
        group.appendChild(createEl('nova-segment', { value: option.value, selected: option.value === value, title: option.title }, option.label));
      }
      group.addEventListener('change', () => onChange?.(group.value), { signal: lifecycle.signal });
      return group;
    }

    // A line of secondary text under a group or a row.
    const hint = text => createEl('p', { className: 'nova-caption nk-hint nk-wide', textContent: text });
    // A live region for service status lines.
    const statusLine = () => createEl('div', { className: 'nova-caption nk-status', role: 'status', 'aria-live': 'polite' });
    // A kit progress bar for a ratio between 0 and 1.
    function meter(ratio) {
      const progress = createEl('nova-progress', { max: '100', value: String(Math.round(Math.min(100, Math.max(0, ratio * 100)))) });
      progress.setAttribute('aria-hidden', 'true');
      return progress;
    }

    // Runtime guard — this app needs NovaByte's filesystem services
    if ((typeof process === 'undefined' || process.platform !== 'linux')
        && !window.AppDirs?.getAppDataPath('com.nbosp.settings', 'files')) {
      content.replaceChildren();
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.settings',
        hint: `${_t('settings.shared.appDataMissing')} ${_t('settings.shared.requiresNovaByte')}`,
      }));
      content.appendChild(warn);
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
      { id: 'notifications',   nameKey: 'settings.sidebar.notifications',   icon: 'bell'          },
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
      { value: 'normal',  labelKey: 'settings.desktop.sizeNormal'  },
      { value: 'large',   labelKey: 'settings.desktop.sizeLarge'   }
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
      return createEl('nova-banner', {
        className: 'nk-wide',
        textContent: _t('settings.desktop.thirdPartyLauncherNotice', { app: homeApp.name }),
      });
    }

    // A group whose controls belong to the bundled launcher is switched
    // off while another app is the home app.
    function disableBundledLauncherControls(group, homeApp) {
      if (!homeApp) return;
      for (const control of group.querySelectorAll('nova-button, nova-toggle, nova-text-field, nova-select, nova-segment, input, select')) {
        control.disabled = true;
      }
      for (const row of group.querySelectorAll('.nk-row')) {
        row.classList.add('nk-row-disabled');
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

    // How a permission's risk is shown: the kit badge's danger variant for
    // the two highest levels, the warning tint for medium and a neutral
    // badge for low.
    const RISK_VARIANT = { low: 'neutral', medium: 'warning', high: 'danger', critical: 'danger' };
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

    // Tracks overlays (dialogs, key-capture) mounted inside this window so
    // we can close them when the section changes or the app closes. A kit
    // modal renders in the top layer, so the window's clipping and transform
    // do not affect it, while the app's own stylesheet still applies.
    const trackedOverlays = new Map(); // element -> AbortController
    let rootAuditRefreshTimer = null;

    function mountOverlay(el) {
      const ac = new AbortController();
      trackedOverlays.set(el, ac);
      content.appendChild(el);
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

    // A kit modal over the window. `body` is the caller's content and
    // `actions` an array of { label, value, variant, danger }; the promise
    // settles with the chosen value, or null when the dialog is closed any
    // other way, and the dialog is removed either way.
    function openDialog({ heading, body, actions, onMount }) {
      return new Promise(resolve => {
        const modal = createEl('nova-modal', { heading });
        const footer = createEl('nova-hstack', { justify: 'end', gap: 'normal' });
        const ac = mountOverlay(modal);
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          dismissOverlay(modal);
          resolve(value);
        };
        ac.signal.addEventListener('abort', () => finish(null));
        for (const action of actions) {
          const button = kitButton(action.label, {
            variant: action.danger ? 'danger' : action.primary ? 'primary' : null,
            onClick: () => finish(action.value),
          });
          footer.appendChild(button);
        }
        modal.append(body, footer);
        modal.addEventListener('close', () => finish(null), { signal: ac.signal });
        modal.open = true;
        onMount?.(modal);
      });
    }

    // Small helper to log in dev mode only — replaces silent catch blocks
    const devLog = (...args) => {
      try { if (typeof OS !== 'undefined' && systemSettings.get('devMode')) console.warn('[Settings]', ...args); } catch { /* settings not ready */ }
    };

    // DOM skeleton: a sidebar of kit rows beside the scrolling page. The
    // page is a grid of cards that wraps from one column to two as the
    // window widens; titles, hints and wide cards span every column.
    const container   = createEl('nova-hstack', { className: 'nova-app nk-container', expand: true, wrap: 'nowrap', align: 'stretch', gap: '0' });
    const sidebar     = createEl('nova-sidebar', { className: 'nk-sidebar', 'aria-label': _t('settings.shared.sectionsAria') });
    const pageScroll  = createEl('nova-scroll', { className: 'nk-content', expand: true, axis: 'vertical' });
    const mainContent = createEl('nova-grid', { className: 'nk-page', 'min-item-size': '18rem', gap: 'normal' });
    container.append(sidebar, pageScroll);
    pageScroll.appendChild(mainContent);

    // Sidebar — built once; only the selected row changes on navigation
    const sidebarBtns = new Map(); // id -> { item, label }

    function buildSidebar() {
      const brand = createEl('nova-hstack', { className: 'nk-brand' });
      // A packaged icon path ("assets/icon.svg") only resolves from inside
      // the package; on its own it would ask for a file that does not exist.
      // The system's own icon is the same artwork.
      const packagedIcon = window.__novaUnrestrictedPackage?.manifest?.icon
        || OS.apps?.['com.nbosp.settings']?.icon;
      const settingsIcon = typeof packagedIcon === 'string' && !packagedIcon.startsWith('assets/')
        ? packagedIcon
        : '/assets/icon.svg';
      brand.appendChild(iconEl(settingsIcon, 18));
      brand.appendChild(createEl('span', {
        className: 'nova-title',
        textContent: OS.apps?.['com.nbosp.settings']?.name || 'Settings'
      }));
      sidebar.appendChild(brand);

      for (const s of SECTIONS) {
        const item = createEl('nova-list-item', {
          value: s.id,
          selected: currentSection === s.id,
          'aria-label': _t(s.nameKey),
        });
        const iconSpan = createEl('span', { 'aria-hidden': 'true' });
        renderSectionIcon(iconSpan, s.id, s.icon, 16);
        const label = createEl('span', { className: 'nk-sidebar-label', textContent: _t(s.nameKey) });
        item.append(iconSpan, label);
        // 2026-11-15: admin-only sections show a lock glyph for standard
        // accounts so the gating is visible from the sidebar itself.
        if (s.id === 'root' && !isAdminUser()) {
          item.appendChild(iconEl('lock', 11, 'nk-icon nk-sidebar-lock'));
        }
        item.addEventListener('click', () => {
          currentSection = s.id;
          updateSidebarActive();
          renderContent();
        }, { signal: lifecycle.signal });
        sidebarBtns.set(s.id, { item, label });
        sidebar.appendChild(item);
      }
      updateSidebarActive();
    }

    function updateSidebarActive() {
      for (const [id, { item }] of sidebarBtns) {
        item.toggleAttribute('selected', id === currentSection);
      }
    }

    // Content router
    function renderContent() {
      if (!isAlive()) return;
      closeAllOverlays();
      mainContent.replaceChildren();
      mainContent.dataset.currentTab = currentSection;
      const section = SECTIONS.find((item) => item.id === currentSection);
      if (section) {
        const pageHeader = createEl('nova-hstack', { className: 'nk-page-header nk-wide', gap: 'loose' });
        const pageIcon = createEl('span', { className: 'nk-page-icon', 'aria-hidden': 'true' });
        renderSectionIcon(pageIcon, section.id, section.icon, 22);
        const pageIdentity = createEl('nova-vstack', { className: 'nk-page-identity', gap: '1' });
        pageIdentity.append(
          createEl('span', {
            className: 'nova-caption nk-page-kicker',
            textContent: OS.apps?.['com.nbosp.settings']?.name || 'Settings',
          }),
          createEl('h2', { className: 'nova-title nk-page-title', textContent: _t(section.nameKey) }),
        );
        pageHeader.append(pageIcon, pageIdentity);
        mainContent.appendChild(pageHeader);
      }
      switch (currentSection) {
        case 'appearance':        renderAppearance();      break;
        case 'accessibility':     renderAccessibility();   break;
        case 'system':            renderSystem();          break;
        case 'date-and-region':   renderDateAndRegion();   break;
        case 'connectivity':      renderConnectivity();    break;
        case 'vpn':               renderVpn();             break;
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
          mainContent.appendChild(createEl('nova-empty-state', { className: 'nk-wide', heading: _t('settings.shared.sectionComingSoon') }));
      }
    }

    // Appearance
    function renderAppearance() {

      const wallpaperLocked = systemSettings.get('prohibitWallpaperChange');
      const currentTheme    = systemSettings.get('theme');
      const currentAccent   = systemSettings.get('accentColor');

      // Theme
      // The theme is one choice out of seven: a kit radio group.
      const themeGroup = settingsGroup(_t('settings.appearance.theme'));
      const themeChoices = createEl('nova-radio-group', { 'aria-label': _t('settings.appearance.theme') });
      for (let i = 0; i < THEMES.length; i++) {
        themeChoices.appendChild(createEl('nova-radio', { value: THEMES[i], checked: currentTheme === THEMES[i] }, THEME_NAMES[i]));
      }
      // The group reports a choice; choosing the current theme again is no-op.
      themeChoices.addEventListener('change', () => {
        systemSettings.set('theme', themeChoices.value);
        renderContent();
      }, { signal: lifecycle.signal });
      themeGroup.appendChild(themeChoices);
      mainContent.appendChild(themeGroup);

      // Accent color
      const accentGroup = settingsGroup(_t('settings.appearance.accentColor'));
      if (wallpaperLocked) {
        accentGroup.appendChild(createEl('nova-banner', { variant: 'warning', textContent: _t('settings.appearance.accentRestricted') }));
      }
      const colorRow = createEl('nova-hstack', { className: 'nk-row nk-accent-swatches', gap: 'normal', wrap: 'wrap' });
      for (const c of ACCENT_COLORS) {
        const selected = currentAccent === c;
        // The swatch is the colour itself; selection and lock state ride on
        // the kit button's attributes.
        const btn = kitButton('', {
          disabled: !!wallpaperLocked,
          pressed: selected,
          ariaLabel: _t('settings.appearance.colorAria', { color: c }),
          onClick: () => {
            systemSettings.set('accentColor', c);
            renderContent();
          },
        });
        btn.classList.add('nk-accent-swatch');
        btn.style.setProperty('--nk-swatch', c);
        colorRow.appendChild(btn);
      }
      accentGroup.appendChild(colorRow);
      mainContent.appendChild(accentGroup);

      // Clock format
      const clockGroup = settingsGroup(_t('settings.appearance.clock'));
      clockGroup.appendChild(buildToggleRow({
        labelText: _t('settings.appearance.timeFormat'),
        desc: systemSettings.get('clockFormat') === '24h' ? '14:30' : '2:30 PM',
        ariaLabel: _t('settings.appearance.toggle24hAria'),
        checked: systemSettings.get('clockFormat') === '24h',
        onChange: (next) => {
          systemSettings.set('clockFormat', next ? '24h' : '12h');
          renderContent();
        },
      }));
      mainContent.appendChild(clockGroup);
    }

    // System
    function renderSystem() {

      // Multi-user machines manage accounts and PINs in the Users app; the
      // single-user username/PIN controls only apply while multi-user is off.
      const multiUser = typeof NovaUserScope !== 'undefined' && !!NovaUserScope?.enabled?.();

      if (multiUser) {
        const accountsGroup = settingsGroup(_t('settings.system.accounts'));
        accountsGroup.appendChild(settingsRow(_t('settings.system.manageAccounts'), null, kitButton(_t('settings.system.openUsers'), {
          onClick: () => {
            WM.createWindow('com.nbosp.users');
          },
        })));

        // Voluntary PIN change for the signed-in account. The server wants the
        // current PIN here; only the forced post-reset flow skips it.
        if (typeof SessionManager !== 'undefined' && SessionManager?.changePin) {
          accountsGroup.appendChild(settingsRow(_t('settings.system.yourPin'), null, kitButton(_t('settings.system.changePin'), {
            onClick: async () => {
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
            },
          })));

          // Passphrase: min length comes from the machine policy, so the server
          // does the length check and we just show its message.
          if (SessionManager.changePassphrase) {
            accountsGroup.appendChild(settingsRow(_t('settings.system.yourPassphrase'), null, kitButton(_t('settings.system.changePassphrase'), {
              onClick: async () => {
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
              },
            })));
          }
        }

        mainContent.appendChild(accountsGroup);
      } else {
        // User
        const userGroup = settingsGroup(_t('settings.system.user'));
        const userInput = kitField({
          id: 'system-username-input', name: 'system-username', value: OS.username,
          ariaLabel: _t('settings.system.username'), className: 'nk-field nk-field-short',
          onChange: () => {
            systemSettings.set('username', userInput.value || 'user');
          },
        });
        userGroup.appendChild(settingsRow(_t('settings.system.username'), null, userInput));
        mainContent.appendChild(userGroup);
      }

      // Lock screen
      const lockGroup = settingsGroup(_t('settings.system.lockScreen'));
      const pinControls = [kitButton(OS.lockPin ? _t('settings.system.changePin') : _t('settings.system.setPin'), {
        onClick: async () => {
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
        },
      })];

      if (OS.lockPin) {
        pinControls.push(kitButton(_t('common.remove'), { variant: 'danger', onClick: async () => {
          const result = await showModal(_t('settings.system.removePin'), _t('settings.system.removePinQuestion'), [
            { label: _t('common.cancel') }, { label: _t('settings.system.removePin'), danger: true, value: 'confirm' }
          ]);
          if (!isAlive()) return;
          if (result === 'confirm') {
            window.NovaByteSystem.security.setLockPin(null);
            Notify.show({ title: _t('settings.system.pinRemoved'), body: _t('settings.system.pinRemovedBody'), type: 'success', appName: 'Settings' });
            renderContent();
          }
        } }));
      }
      lockGroup.appendChild(settingsRow(_t('settings.system.pinLock'), null, ...pinControls));
      if (!multiUser) mainContent.appendChild(lockGroup);

      // Recovery
      const recoveryGroup = settingsGroup(_t('settings.system.recovery'));
      const recoveryRow = settingsRow(_t('settings.system.recoveryEnvironment'), null, kitButton(_t('settings.system.bootToRecovery'), {
        variant: 'primary',
        onClick: async () => {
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
        },
      }));

      // Developer Mode
      // Both Recovery and Developer Mode are administrator-only controls.
      // Show them together when the user is an admin, or show a single
      // unified lock panel when they're not — avoids the duplicate panel bug
      // that appeared when each section independently appended its own lock.
      if (isAdminUser()) {
        recoveryGroup.appendChild(recoveryRow);
        mainContent.appendChild(recoveryGroup);

        const devGroup = settingsGroup(_t('settings.system.developer'));
        // The switch only flips on once the warning has been confirmed.
        const devToggle = kitToggle({
          checked: !!systemSettings.get('devMode'),
          ariaLabel: _t('settings.system.toggleDevModeAria'),
          onBeforeChange: (next) => {
            if (!next) return true;
            void (async () => {
              const confirmed = await showDevModeWarning();
              if (!isAlive() || confirmed !== 'confirm') return;
              window.NovaByteSystem.developer.setMode(true);
              devToggle.checked = true;
              Notify.show({
                title: _t('settings.system.devModeEnabled'),
                body: _t('settings.system.devModeOverlayHint'),
                type: 'info',
                appName: 'Settings'
              });
            })();
            return false;
          },
          onChange: (next) => {
            window.NovaByteSystem.developer.setMode(next);
            Notify.show({
              title: next ? _t('settings.system.devModeEnabled') : _t('settings.system.devModeDisabled'),
              body: next ? _t('settings.system.devModeOverlayHint') : undefined,
              type: 'info',
              appName: 'Settings'
            });
          },
        });
        devGroup.appendChild(settingsRow(_t('settings.system.developerMode'), null, devToggle));
        mainContent.appendChild(devGroup);
      } else {
        // Standard accounts see one unified lock panel covering both
        // Recovery and Developer Mode — not one panel per section.
        mainContent.appendChild(adminLockPanel());
      }
    }

    // Developer mode confirmation dialog — a kit modal tracked for cleanup
    // if the section changes while it's open.
    function showDevModeWarning() {
      const body = createEl('nova-vstack', { gap: 'normal' });
      const heading = createEl('nova-banner', { variant: 'danger', textContent: _t('settings.system.devWarningTitle') });
      const text = createEl('div', { className: 'nk-dialog-text', textContent: _t('settings.system.devWarningBody') });
      body.append(heading, text);
      return openDialog({
        heading: _t('settings.system.devWarningTitle'),
        body,
        actions: [
          { label: _t('common.cancel'), value: null },
          { label: _t('settings.system.turnOnAnyway'), value: 'confirm', danger: true },
        ],
        onMount: modal => modal.querySelectorAll('nova-button')[1]?.focus(),
      });
    }

    // Date and Region
    function renderDateAndRegion() {

      const savedRegion = systemSettings.get('region') || navigator.language || 'en-US';
      const currentRegion = REGIONS.some(r => r.code === savedRegion) ? savedRegion : 'en-US';

      const detectedTz = (typeof Intl !== 'undefined' && Intl.DateTimeFormat) ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';
      const savedTimezone = systemSettings.get('timezone') || detectedTz;
      const currentTimezone = TIMEZONES.includes(savedTimezone) ? savedTimezone : detectedTz;

      const t = (key, vars) => NovaI18n ? NovaI18n.t(key, vars) : key;

      // Language Display — the system-wide UI language, switching live
      // through the core NovaI18n engine. Options show each language in its
      // own native name (Español, 日本語, العربية, …) per OS convention.
      const languageGroup = settingsGroup(t('settings.dateRegion.language'));
      const languages = NovaI18n?.getLanguages?.() || [{ code: 'en', nativeName: 'English' }];
      const currentLanguage = NovaI18n?.getLanguage?.() || systemSettings.get('language') || 'en';
      const languageSelect = kitSelect({
        ariaLabel: t('settings.dateRegion.languageDisplay'),
        value: currentLanguage,
        options: languages.map(language => ({ value: language.code, label: language.nativeName || language.code })),
        onChange: async () => {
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
        },
      });
      languageGroup.append(
        settingsRow(t('settings.dateRegion.languageDisplay'), null, languageSelect),
        hint(t('settings.dateRegion.languageHint')),
      );
      mainContent.appendChild(languageGroup);

      // Region select
      const regionGroup = settingsGroup(t('settings.dateRegion.region'));
      const regionLanguage = typeof NovaI18n !== 'undefined' && typeof NovaI18n.getLanguage === 'function'
        ? NovaI18n.getLanguage()
        : navigator.language || 'en';
      const regionNames = typeof Intl.DisplayNames === 'function'
        ? new Intl.DisplayNames([regionLanguage], { type: 'region' })
        : null;
      const regionSelect = kitSelect({
        value: currentRegion,
        options: REGIONS.map(r => {
          const regionCode = r.code.slice(r.code.lastIndexOf('-') + 1);
          return { value: r.code, label: regionNames?.of(regionCode) || r.name };
        }),
        onChange: async () => {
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
        },
      });
      regionGroup.appendChild(settingsRow(t('settings.dateRegion.regionFormat'), null, regionSelect));
      mainContent.appendChild(regionGroup);

      // Timezone select
      const timezoneSelect = kitSelect({
        value: currentTimezone,
        options: TIMEZONES.map(tz => ({ value: tz, label: tz })),
        onChange: () => {
          systemSettings.set('timezone', timezoneSelect.value);
          renderContent();
        },
      });

      const timezoneGroup = settingsGroup(t('settings.dateRegion.timezone'));
      timezoneGroup.appendChild(settingsRow(t('settings.dateRegion.currentTimezone'), null, timezoneSelect));
      mainContent.appendChild(timezoneGroup);

      // Keyboard layout
      const kbGroup = settingsGroup(t('settings.dateRegion.keyboardLayout'));
      const isLinux = typeof process !== 'undefined' && process.platform === 'linux';
      if (isLinux) {
        const configuredLayout = systemSettings.get('keyboardLayout');
        const savedLayout = KEYBOARD_LAYOUTS.some(layout => layout.code === configuredLayout)
          ? configuredLayout
          : 'us';
        const kbSelect = kitSelect({
          ariaLabel: _t('settings.shared.keyboardLayoutAria'),
          value: savedLayout,
          options: KEYBOARD_LAYOUTS.map(layout => ({ value: layout.code, label: layout.label })),
          onChange: () => {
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
          },
        });
        kbGroup.append(
          settingsRow(t('settings.dateRegion.inputLayout'), null, kbSelect),
          hint(t('settings.dateRegion.restartNote')),
        );
      } else {
        const kbValue = createEl('span', { textContent: t('settings.dateRegion.detecting') });
        kbGroup.appendChild(settingsRow(t('settings.dateRegion.detectedLayout'), null, kbValue));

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
      const previewGroup = settingsGroup(t('settings.dateRegion.livePreview'));
      const previewRow = createEl('nova-vstack', { className: 'nk-preview', id: 'region-preview', gap: '1' });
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
        // Built via DOM nodes — safe even if date/currency strings contained markup
        const line = (label, value) => createEl('div', {}, [createEl('strong', { textContent: label }), document.createTextNode(value)]);
        previewEl.replaceChildren(line(t('settings.dateRegion.dateAndTime'), dateStr), line(t('settings.dateRegion.currency'), currencyStr));
      }

      updatePreview(currentRegion);
    }

    // Connectivity
    function renderConnectivity() {
      mainContent.appendChild(hint(_t('settings.connectivity.subtitle')));

      const connectivity = window.NovaByteSystem.hardware.network;
      const statusText = statusLine();
      const networkGroup = settingsGroup(_t('settings.connectivity.internetConnection'));
      const networkToggle = kitButton(_t('settings.connectivity.networkChecking'), { disabled: true });
      const refreshNetwork = kitButton(_t('settings.connectivity.refreshStatus'), {
        onClick: () => { void refreshStatus(); },
      });
      networkGroup.appendChild(createEl('nova-hstack', { className: 'nk-stack', gap: 'normal', wrap: 'wrap' }, [networkToggle, refreshNetwork]));

      const wifiGroup = settingsGroup(_t('settings.connectivity.internetAndWifi'));
      const wifiToggle = kitButton(_t('settings.connectivity.wifiChecking'), { disabled: true });
      const wifiScan = kitButton(_t('settings.connectivity.scanNetworks'), { onClick: scanWifi });
      const wifiDisconnect = kitButton(_t('settings.connectivity.disconnectWifi'), {
        onClick: () => {
          void runAction(() => connectivity.disconnectWifi(), _t('settings.connectivity.wifiDisconnected'));
        },
      });
      wifiGroup.appendChild(createEl('nova-hstack', { className: 'nk-stack', gap: 'normal', wrap: 'wrap' }, [wifiToggle, wifiScan, wifiDisconnect]));

      const wifiPassword = kitField({
        type: 'password',
        autocomplete: 'current-password',
        placeholder: _t('settings.connectivity.wifiPasswordPlaceholder'),
        ariaLabel: _t('settings.connectivity.wifiPasswordAria'),
        className: 'nk-field nk-field-full',
      });
      const wifiList = createEl('nova-vstack', { className: 'nk-stack nk-stack-top', gap: 'normal' });
      wifiGroup.append(wifiPassword, wifiList);

      const bluetoothGroup = settingsGroup(_t('settings.connectivity.bluetooth'));
      const bluetoothToggle = kitButton(_t('settings.connectivity.bluetoothChecking'), { disabled: true });
      const bluetoothScan = kitButton(_t('settings.connectivity.scanDevices'), { onClick: scanBluetooth });
      const bluetoothList = createEl('nova-vstack', { className: 'nk-stack nk-stack-top', gap: 'normal' });
      bluetoothGroup.append(createEl('nova-hstack', { className: 'nk-stack', gap: 'normal', wrap: 'wrap' }, [bluetoothToggle, bluetoothScan]), bluetoothList);

      mainContent.append(statusText, networkGroup, wifiGroup, bluetoothGroup);

      if (!connectivity) {
        statusText.textContent = _t('settings.connectivity.serviceUnavailable');
        return;
      }

      const setStatus = (message, isError = false) => {
        statusText.textContent = message;
        statusText.classList.toggle('nk-status-error', isError);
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
      wifiToggle.addEventListener('click', () => {
        const currentlyEnabled = wifiToggle.getAttribute('aria-pressed') === 'true';
        void runAction(() => connectivity.setWifiEnabled(!currentlyEnabled), _t('settings.connectivity.wifiUpdated'));
      }, { signal: lifecycle.signal });
      bluetoothToggle.addEventListener('click', () => {
        const currentlyEnabled = bluetoothToggle.getAttribute('aria-pressed') === 'true';
        void runAction(() => connectivity.setBluetoothEnabled(!currentlyEnabled), _t('settings.connectivity.bluetoothUpdated'));
      }, { signal: lifecycle.signal });

      async function scanWifi() {
        wifiScan.busy = true;
        wifiList.replaceChildren();
        setStatus(_t('settings.connectivity.scanningWifi'));
        try {
          const networks = await connectivity.getWifiNetworks();
          if (!isAlive()) return;
          if (!networks.length) {
            wifiList.appendChild(hint(_t('settings.connectivity.noNetworks')));
          }
          for (const network of networks) {
            wifiList.appendChild(settingsRow(
              _t('settings.connectivity.networkSummary', { ssid: network.ssid, security: network.security, signal: network.signal }),
              null,
              kitButton(_t('settings.connectivity.connect'), {
                onClick: () => {
                  void runAction(
                    () => connectivity.connectWifi(network.ssid, wifiPassword.value),
                    _t('settings.connectivity.connectedTo', { name: network.ssid })
                  ).finally(() => { if (isAlive()) wifiPassword.value = ''; });
                },
              }),
            ));
          }
          setStatus(_t('settings.connectivity.foundNetworks', { count: networks.length }));
        } catch (error) {
          if (isAlive()) setStatus(error.message || String(error), true);
        } finally {
          if (isAlive()) wifiScan.busy = false;
        }
      }

      async function scanBluetooth() {
        bluetoothScan.busy = true;
        bluetoothList.replaceChildren();
        setStatus(_t('settings.connectivity.scanningBluetooth'));
        try {
          const devices = await connectivity.scanBluetooth();
          if (!isAlive()) return;
          if (!devices.length) {
            bluetoothList.appendChild(hint(_t('settings.connectivity.noDevices')));
          }
          for (const device of devices) {
            const controls = [];
            if (device.paired) {
              const connect = kitButton(device.connected ? _t('settings.connectivity.connected') : _t('settings.connectivity.connect'), {
                disabled: device.connected,
                onClick: () => {
                  void runAction(() => connectivity.connectBluetooth(device.address), _t('settings.connectivity.connectedTo', { name: device.name }));
                },
              });
              const disconnect = kitButton(_t('settings.connectivity.disconnect'), {
                disabled: !device.connected,
                onClick: () => {
                  void runAction(() => connectivity.disconnectBluetooth(device.address), _t('settings.connectivity.disconnectedFrom', { name: device.name }));
                },
              });
              const forget = kitButton(_t('settings.connectivity.forget'), {
                onClick: () => {
                  void runAction(() => connectivity.forgetBluetooth(device.address), _t('settings.connectivity.forgot', { name: device.name }));
                },
              });
              controls.push(connect, disconnect, forget);
            } else {
              controls.push(kitButton(_t('settings.connectivity.pair'), {
                onClick: () => {
                  void runAction(async () => {
                    await connectivity.pairBluetooth(device.address);
                    // Pairing alone does not connect. Follow with a
                    // best-effort connect so the success message ("Paired and
                    // connected") is actually true — many devices
                    // auto-connect during pairing, in which case this is a
                    // harmless no-op; a failure here is not a pairing failure.
                    try { await connectivity.connectBluetooth(device.address); } catch (_) { /* auto-connect already underway */ }
                  }, _t('settings.connectivity.pairedWith', { name: device.name }));
                },
              }));
            }
            bluetoothList.appendChild(settingsRow(
              _t('settings.connectivity.deviceSummary', { name: device.name, address: device.address }),
              null,
              ...controls,
            ));
          }
          setStatus(_t('settings.connectivity.foundDevices', { count: devices.length }));
        } catch (error) {
          if (isAlive()) setStatus(error.message || String(error), true);
        } finally {
          if (isAlive()) bluetoothScan.busy = false;
        }
      }

      void refreshStatus();
    }

    function renderVpn() {
      mainContent.appendChild(hint(_t('settings.vpn.subtitle')));

      const statusText = statusLine();
      const refreshButton = kitButton(_t('settings.vpn.refresh'), {
        onClick: () => { void refresh(); },
      });

      const deviceGroup = settingsGroup(_t('settings.vpn.deviceTitle'));
      deviceGroup.appendChild(hint(_t('settings.vpn.deviceHint')));
      const providerSelect = kitSelect({ ariaLabel: _t('settings.vpn.providerAria') });
      const deviceToggle = kitButton(_t('settings.vpn.connect'), {
        disabled: true,
        onClick: async () => {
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
        },
      });
      deviceGroup.append(
        settingsRow(_t('settings.vpn.statusTitle'), null, statusText),
        settingsRow(_t('settings.vpn.providerAria'), null, providerSelect, deviceToggle, refreshButton),
      );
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
          setOptions(providerSelect, providers.map(provider => ({ value: provider.id, label: provider.name })));
          if (currentStatus.active && providers.some((provider) => provider.id === currentStatus.providerId)) {
            providerSelect.value = currentStatus.providerId;
          }
          statusText.textContent = currentStatus.active
            ? _t('settings.vpn.activeFor', { name: providers.find((provider) => provider.id === currentStatus.providerId)?.name || currentStatus.providerId })
            : _t('settings.vpn.inactive');
          deviceToggle.textContent = currentStatus.active ? _t('settings.vpn.disconnect') : _t('settings.vpn.connect');
          deviceToggle.disabled = !currentStatus.active && !providers.length;
          if (!providers.length) {
            setOptions(providerSelect, [{ value: '', label: _t('settings.vpn.noProviders') }]);
            providerSelect.disabled = true;
          } else {
            providerSelect.disabled = false;
          }
        } catch (error) {
          if (!isAlive()) return;
          statusText.textContent = _t('settings.vpn.error', { error: error?.message || String(error) });
          deviceToggle.disabled = true;
        } finally {
          if (isAlive()) refreshButton.disabled = false;
        }
      };

      void refresh();
    }

    // Storage
    async function renderStorage() {

      try {
        const est = await navigator.storage.estimate();
        if (!isAlive()) return;

        const usageGroup = settingsGroup(_t('settings.storage.usage'));
        usageGroup.append(
          settingsRow(_t('settings.storage.used'), null, createEl('span', { textContent: formatBytes(est.usage || 0) })),
          settingsRow(_t('settings.storage.quota'), null, createEl('span', { textContent: formatBytes(est.quota || 0) })),
          meter((est.usage || 0) / (est.quota || 1)),
        );
        mainContent.appendChild(usageGroup);
      } catch (err) {
        devLog('storage.estimate() failed:', err);
        mainContent.appendChild(hint(_t('settings.storage.unavailable')));
      }

      // 2026-11-15: per-account disk usage + quota (the Users app's numbers,
      // for the signed-in account; administrators additionally get the
      // machine total and a per-account breakdown). The group is created
      // synchronously so section layout stays stable while it loads.
      const accountGroup = settingsGroup(_t('settings.storage.accountUsage'));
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
          const row = createEl('nova-vstack', { className: 'nk-usage' + (highlight ? ' nk-usage-self' : ''), gap: '1' });
          const top = createEl('nova-hstack', { justify: 'space-between' }, [
            createEl('span', { className: 'nk-row-label', textContent: label }),
            createEl('span', { textContent: formatBytes(used) + (quota ? ' / ' + formatBytes(quota) : '') }),
          ]);
          row.appendChild(top);
          if (quota) row.appendChild(meter(used / quota));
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
      const perAppGroup = settingsGroup(_t('settings.storage.perApp'));
      perAppGroup.appendChild(hint(_t('settings.storage.perAppHint')));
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
          perAppGroup.appendChild(hint(_t('settings.storage.perAppEmpty')));
          return;
        }
        for (const app of apps) {
          const knownName = (typeof OS !== 'undefined' && OS.apps?.[app.appId]?.name) || app.appId;
          const row = createEl('nova-vstack', { className: 'nk-usage', gap: '1' });
          const top = createEl('nova-hstack', { justify: 'space-between' }, [
            createEl('span', { className: 'nk-row-label', textContent: knownName, title: app.appId }),
            createEl('span', {
              textContent: formatBytes(app.kvUsage || 0) + ' / ' + formatBytes(app.budgets?.storageQuotaBytes || 0),
            }),
          ]);
          row.append(
            top,
            createEl('span', {
              className: 'nova-caption',
              textContent: _t('settings.storage.ledgerStats', { written: formatBytes(app.bytesWritten || 0), read: formatBytes(app.bytesRead || 0), requests: app.requestCount || 0 }),
            }),
            meter((app.kvUsage || 0) / (app.budgets?.storageQuotaBytes || 1)),
          );
          perAppGroup.appendChild(row);
        }
      })();

      // Clear data buttons
      const clearGroup = settingsGroup(_t('settings.storage.clearData'));
      const clearRow = createEl('nova-hstack', { className: 'nk-stack', gap: 'normal', wrap: 'wrap' });

      const clearCacheBtn = kitButton(_t('settings.storage.clearCache'), {
        onClick: async () => {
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
        },
      });
      clearRow.appendChild(clearCacheBtn);

      if (isAdminUser()) {
        clearRow.appendChild(kitButton(_t('settings.storage.wipeAllData'), { variant: 'danger', onClick: async () => {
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
        } }));
      } else {
        // 2026-11-15: the factory wipe is an administrator-only action.
        clearRow.appendChild(createEl('nova-hstack', { className: 'nk-lock-note nova-caption', gap: 'tight' }, [
          iconEl('lock', 12),
          createEl('span', { textContent: _t('settings.adminLock.title') }),
        ]));
      }
      clearGroup.appendChild(clearRow);
      mainContent.appendChild(clearGroup);
    }

    // Desktop
    function renderDesktop() {

      // Wallpaper
      const wallpaperGroup = settingsGroup(_t('settings.desktop.wallpaper'), { wide: true });

      const savedWallpaperId = systemSettings.get('wallpaperId');
      const currentWallpaperId = systemSettings.get('customWallpaper')
        ? null
        : PRESET_WALLPAPERS.some(wp => wp.id === savedWallpaperId) ? savedWallpaperId : 'stock-blue';

      // A wallpaper card shows the wallpaper's own gradient; the active one
      // carries the pressed state and the kit's accent ring.
      const wpCards = [];
      const presetContainer = createEl('nova-hstack', { className: 'nk-stack nk-stack-top', gap: 'normal', wrap: 'wrap' });
      const markActiveCard = (cards, activeIndex) => {
        cards.forEach((card, index) => card.setAttribute('aria-pressed', String(index === activeIndex)));
      };

      PRESET_WALLPAPERS.forEach((wp, idx) => {
        const isActive = currentWallpaperId === wp.id;
        const wpCard = createEl('nova-button', {
          className: 'nk-wallpaper-card',
          title: wp.name,
          'aria-pressed': String(isActive),
          'aria-label': isActive
            ? _t('settings.desktop.wallpaperAriaActive', { name: wp.name })
            : _t('settings.desktop.wallpaperAria', { name: wp.name }),
        });
        wpCard.style.setProperty('--nk-wallpaper', wp.gradient);

        function applyWallpaper() {
          if (systemSettings.set('wallpaperId', wp.id) === false ||
              systemSettings.set('customWallpaper', null) === false ||
              systemSettings.set('customWallpaperName', null) === false) {
            Notify.show({ title: _t('settings.desktop.wallpaperNotChanged'), body: _t('settings.desktop.wallpaperPolicyBody'), type: 'error', appName: 'Settings' });
            return;
          }
          wallpaperName.textContent = _t('settings.desktop.noCustomImage');
          markActiveCard(wpCards, idx);
          Notify.show({ title: _t('settings.desktop.wallpaperChanged'), body: _t('settings.desktop.wallpaperApplied', { name: wp.name }), type: 'success', appName: 'Settings' });
        }

        wpCard.addEventListener('click', applyWallpaper, { signal: lifecycle.signal });
        wpCards.push(wpCard);
        presetContainer.appendChild(wpCard);
      });

      // The cards need the group's full width, so the label sits above them.
      wallpaperGroup.append(createEl('div', { className: 'nova-caption nk-caption', textContent: _t('settings.desktop.presetWallpapers') }), presetContainer);

      const wallpaperName = createEl('span', {
        id: 'custom-wallpaper-name',
        className: 'nova-caption nk-row-desc',
        textContent: systemSettings.get('customWallpaper')
          ? (systemSettings.get('customWallpaperName') || _t('settings.desktop.customImageFallback'))
          : _t('settings.desktop.noCustomImage'),
      });

      const wallpaperBtn = kitButton(_t('settings.desktop.chooseImage'), {
        id: 'wallpaper-upload',

        onClick: async () => {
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
        },
      });

      const resetBtn = kitButton(_t('settings.desktop.resetToDefault'), {
        onClick: () => {
          if (systemSettings.set('customWallpaper', null) === false ||
              systemSettings.set('customWallpaperName', null) === false ||
              systemSettings.set('wallpaperId', 'stock-blue') === false) {
            Notify.show({ title: _t('settings.desktop.wallpaperNotChanged'), body: _t('settings.desktop.wallpaperPolicyBody'), type: 'error', appName: 'Settings' });
            return;
          }
          wallpaperName.textContent = _t('settings.desktop.noCustomImage');
          markActiveCard(wpCards, 0);
          Notify.show({ title: _t('settings.desktop.wallpaperReset'), body: _t('settings.desktop.defaultRestored'), type: 'success', appName: 'Settings' });
        },
      });
      wallpaperGroup.appendChild(settingsRow(_t('settings.desktop.customImage'), wallpaperName, wallpaperBtn, resetBtn));
      mainContent.appendChild(wallpaperGroup);

      const lockWallpaperGroup = settingsGroup(`${_t('settings.desktop.wallpaper')} - Lock screen`, { wide: true });
      const lockPresetContainer = createEl('nova-hstack', { className: 'nk-stack nk-stack-top', gap: 'normal', wrap: 'wrap' });
      const lockWallpaperCards = [];
      const storedLockWallpaperId = systemSettings.get('lockWallpaperId');
      const storedLockCustomWallpaper = systemSettings.get('lockCustomWallpaper');
      let selectedLockWallpaperId = !storedLockCustomWallpaper && PRESET_WALLPAPERS.some(wp => wp.id === storedLockWallpaperId)
        ? storedLockWallpaperId
        : storedLockCustomWallpaper ? null : 'stock-blue';

      PRESET_WALLPAPERS.forEach((wp) => {
        const isActive = selectedLockWallpaperId === wp.id;
        const card = createEl('nova-button', {
          className: 'nk-wallpaper-card',
          title: wp.name,
          'aria-pressed': String(isActive),
          'aria-label': `${_t('settings.desktop.wallpaperAria', { name: wp.name })} (Lock screen)`,
        });
        card.style.setProperty('--nk-wallpaper', wp.gradient);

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
          lockCustomName.textContent = _t('settings.desktop.noCustomImage');
          resetLockButton.hidden = true;
          markActiveCard(lockWallpaperCards, PRESET_WALLPAPERS.findIndex(item => item.id === selectedLockWallpaperId));
        };
        card.addEventListener('click', chooseLockWallpaper, { signal: lifecycle.signal });
        lockWallpaperCards.push(card);
        lockPresetContainer.appendChild(card);
      });

      lockWallpaperGroup.append(createEl('div', { className: 'nova-caption nk-caption', textContent: _t('settings.desktop.presetWallpapers') }), lockPresetContainer);

      const lockCustomName = createEl('span', {
        className: 'nova-caption nk-row-desc',
        textContent: storedLockCustomWallpaper
          ? (systemSettings.get('lockCustomWallpaperName') || _t('settings.desktop.customImageFallback'))
          : _t('settings.desktop.noCustomImage'),
      });
      const lockUploadButton = kitButton(_t('settings.desktop.chooseImage'), {
        onClick: async () => {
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
            lockCustomName.textContent = file.name;
            resetLockButton.hidden = false;
            selectedLockWallpaperId = null;
            markActiveCard(lockWallpaperCards, -1);
          } catch (error) {
            Notify.show({
              title: _t('settings.desktop.wallpaperNotChanged'),
              body: error?.message || _t('settings.desktop.imageNotSupported'),
              type: 'error',
              appName: 'Settings',
            });
          }
        },
      });
      const resetLockButton = kitButton(_t('settings.desktop.resetToDefault'), {
        onClick: () => {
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
          lockCustomName.textContent = _t('settings.desktop.noCustomImage');
          selectedLockWallpaperId = 'stock-blue';
          markActiveCard(lockWallpaperCards, 0);
          resetLockButton.hidden = true;
        },
      });
      resetLockButton.hidden = !storedLockCustomWallpaper;
      // The description element is refreshed in place after an upload or
      // a reset.
      lockWallpaperGroup.appendChild(settingsRow(
        _t('settings.desktop.customImage'),
        lockCustomName,
        lockUploadButton,
        resetLockButton,
      ));
      mainContent.appendChild(lockWallpaperGroup);

      // Taskbar
      const clockGroup = settingsGroup(_t('settings.desktop.taskbar'));

      clockGroup.appendChild(buildToggleRow({
        labelText: _t('settings.desktop.showClock'),
        ariaLabel: _t('settings.desktop.toggleClockAria'),
        checked: systemSettings.get('showTaskbarClock') !== false,
        onChange: (next) => {
          systemSettings.set('showTaskbarClock', next);
          const clockEl = document.getElementById('tray-clock');
          if (clockEl) clockEl.style.display = next ? 'flex' : 'none';
        },
      }));

      // Taskbar size
      const currentSize = systemSettings.get('taskbarSize') || 'normal';
      clockGroup.appendChild(settingsRow(_t('settings.desktop.size'), null, kitSegmented({
        options: TASKBAR_SIZES.map(sz => ({ value: sz.value, label: _t(sz.labelKey) })),
        value: currentSize,
        ariaLabel: _t('settings.desktop.size'),
        onChange: next => {
          systemSettings.set('taskbarSize', next);
          renderContent();
        },
      })));
      disableBundledLauncherControls(clockGroup, getThirdPartyHomeApp());

      mainContent.appendChild(clockGroup);
    }

    // Accessibility
    function renderAccessibility() {

      // Reduce Motion
      const motionGroup = settingsGroup(_t('settings.accessibility.motion'));
      motionGroup.appendChild(buildToggleRow({
        labelText: _t('settings.accessibility.reduceMotion'),
        ariaLabel: _t('settings.accessibility.toggleMotionAria'),
        checked: !!systemSettings.get('reduceMotion'),
        onChange: (next) => systemSettings.set('reduceMotion', next),
      }));
      mainContent.appendChild(motionGroup);

      // Transparency
      const transparencyGroup = settingsGroup(_t('settings.accessibility.transparency'));
      transparencyGroup.appendChild(buildToggleRow({
        labelText: _t('settings.accessibility.removeTransparency'),
        ariaLabel: _t('settings.accessibility.toggleTransparencyAria'),
        checked: !!systemSettings.get('removeTransparency'),
        onChange: (next) => systemSettings.set('removeTransparency', next),
      }));
      mainContent.appendChild(transparencyGroup);
      mainContent.appendChild(hint(_t('settings.accessibility.transparencyHint')));

      // Icon Size
      const iconSizeGroup = settingsGroup(null);
      const currentIconSize = Number(systemSettings.get('desktopIconSize')) || 84;
      iconSizeGroup.appendChild(settingsRow(_t('settings.accessibility.iconSize'), null, kitSegmented({
        options: ICON_SIZES.map(opt => ({ value: opt.value, label: _t(opt.labelKey) })),
        value: currentIconSize,
        ariaLabel: _t('settings.accessibility.iconSize'),
        onChange: next => {
          // The segmented control reports strings; the setting takes an integer.
          systemSettings.set('desktopIconSize', Number(next));
          renderContent();
        },
      })));
      disableBundledLauncherControls(iconSizeGroup, getThirdPartyHomeApp());
      mainContent.appendChild(iconSizeGroup);
    }

    // Notifications
    function renderNotifications() {
      mainContent.appendChild(hint(_t('settings.notifications.subtitle')));

      // Do Not Disturb
      const dndGroup = settingsGroup(_t('settings.notifications.dnd'));
      dndGroup.appendChild(buildToggleRow({
        labelText: _t('settings.notifications.hideToasts'),
        ariaLabel: _t('settings.notifications.toggleDndAria'),
        checked: !!OS.dnd,
        onChange: (next) => {
          OS.dnd = next;
          systemSettings.set('doNotDisturb', next);
        },
      }));
      mainContent.appendChild(dndGroup);
      mainContent.appendChild(hint(_t('settings.notifications.dndHint')));

      // Notification channels
      mainContent.appendChild(createEl('div', { className: 'nova-title nk-section-heading nk-wide', textContent: _t('settings.notifications.appChannels') }));
      mainContent.appendChild(hint(_t('settings.notifications.channelsHint')));

      const notify = (typeof Notify !== 'undefined' && Notify.listAppsWithChannels) ? Notify : null;
      if (!notify) {
        mainContent.appendChild(createEl('nova-banner', { className: 'nk-wide', variant: 'warning', textContent: _t('settings.notifications.systemUnavailable') }));
        return;
      }

      const devMode = !!systemSettings.get('devMode');
      const appIds = notify.listAppsWithChannels().filter(id => {
        if (devMode) return true;
        return !OS.apps?.[id]?.devOnly;
      }).sort();

      if (!appIds.length) {
        mainContent.appendChild(createEl('nova-empty-state', { className: 'nk-wide', heading: _t('settings.notifications.noChannels') }));
        return;
      }

      // One choice per channel, matching the button-group pattern used
      // elsewhere (Icon Size, taskbar size). Values mirror the channel
      // importance model in notifications/service.js.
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

        // The app's name and its Reset button share the card's title row.
        const card = settingsGroup(null, { wide: true });
        card.appendChild(createEl('nova-hstack', { className: 'nk-card-header', justify: 'space-between', align: 'center' }, [
          createEl('div', { className: 'nova-title nk-group-title', textContent: appName }),
          kitButton(_t('settings.notifications.reset'), {
            onClick: () => {
              // Clear every override for this app — channels fall back to the
              // importances the developer declared.
              for (const ch of channels) notify.setChannelOverride(appId, ch.id, null);
              renderContent();
            },
          }),
        ]));

        for (const ch of channels) {
          card.appendChild(settingsRow(ch.name, ch.description, kitSegmented({
            options: IMPORTANCE_OPTIONS.map(opt => ({ value: opt.value, label: _t(opt.labelKey), title: _t(opt.titleKey) })),
            value: ch.importance,
            ariaLabel: ch.name,
            onChange: next => {
              if (next === ch.importance) return;
              // Picking the channel's own declared importance clears the
              // override entirely, so a future app-side declaration wins
              // again instead of being pinned by the user's old choice.
              if (next === ch.declaredImportance) {
                notify.setChannelOverride(appId, ch.id, null);
              } else {
                notify.setChannelOverride(appId, ch.id, { enabled: ch.enabled, importance: next });
              }
              renderContent();
            },
          })));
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

    // One editable field: a labelled kit text field; secret fields can be
    // revealed. Returns the field so callers can read its value.
    function autofillFieldInput(field, value, signal) {
      const wrap = createEl('nova-field', { label: _t(field.labelKey) });
      const input = kitField({
        type: field.secret ? 'password' : 'text',
        value: value || '',
        autocomplete: 'off',
        spellcheck: 'false',
        ariaLabel: _t(field.labelKey),
      });
      if (field.name !== '__title') fieldAttr(input, 'data-autofill-field', field.name);
      if (field.secret) {
        const row = createEl('nova-hstack', { className: 'nk-field-row', gap: 'tight' });
        const reveal = kitButton(_t('settings.autofill.reveal'), {
          pressed: false,
          onClick: () => {
            const show = input.querySelector('input').type === 'password';
            input.querySelector('input').type = show ? 'text' : 'password';
            input.setAttribute('type', show ? 'text' : 'password');
            reveal.textContent = _t(show ? 'settings.autofill.hide' : 'settings.autofill.reveal');
            reveal.setAttribute('aria-pressed', String(show));
          },
        });
        row.append(input, reveal);
        wrap.appendChild(row);
      } else {
        wrap.appendChild(input);
      }
      return { wrap, input };
    }

    // The add/edit dialog. Resolves to { kind, title, fields } with the raw
    // values (empty ones dropped), or null when cancelled.
    function autofillEditDialog(kind, entry = null) {
      const editing = !!entry?.id;
      const body = createEl('nova-vstack', { className: 'nk-dialog-body', 'data-autofill-editor': kind, gap: 'normal' });
      const titleField = autofillFieldInput({ name: '__title', labelKey: 'settings.autofill.fieldTitle' }, entry?.title || '', new AbortController().signal);
      body.appendChild(titleField.wrap);
      for (const field of AUTOFILL_FIELDS[kind]) {
        body.appendChild(autofillFieldInput(field, entry?.fields?.[field.name] || '', new AbortController().signal).wrap);
      }
      // The form is the app's own dialog, built from kit fields, so it is a
      // kit modal like the app's other dialogs; Save collects the fields.
      return openDialog({
        heading: editing ? _t('settings.autofill.edit') : _t('settings.autofill.addItem'),
        body,
        actions: [
          { label: _t('common.cancel'), value: null },
          { label: _t('common.save'), primary: true, value: 'save' },
        ],
        onMount: modal => titleField.input.querySelector('input')?.focus(),
      }).then(result => {
        if (result !== 'save') return null;
        const fields = {};
        for (const input of body.querySelectorAll('input[data-autofill-field]')) {
          const value = input.value.trim();
          if (value) fields[input.getAttribute('data-autofill-field')] = value;
        }
        return { kind, title: titleField.input.value.trim(), fields };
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
      mainContent.appendChild(hint(_t('settings.autofill.sub')));

      const vault = autofillVaultKit();
      if (!vault) {
        mainContent.appendChild(createEl('nova-banner', { className: 'nk-wide', variant: 'warning', textContent: _t('settings.autofill.systemUnavailable') }));
        return;
      }

      // Master switch
      const switchGroup = settingsGroup(_t('settings.autofill.enabled'), { wide: true });
      switchGroup.appendChild(buildToggleRow({
        labelText: _t('settings.autofill.enabled'),
        ariaLabel: _t('settings.autofill.enabled'),
        checked: vault.isEnabled(),
        onChange: (next) => { vault.setEnabled(next); renderContent(); },
      }));
      switchGroup.appendChild(hint(_t('settings.autofill.enabledHint')));
      mainContent.appendChild(switchGroup);

      // Vault
      const vaultGroup = settingsGroup(_t('settings.autofill.vaultTitle'), { className: 'nk-autofill-vault' });
      vaultGroup.setAttribute('data-autofill-vault', '');
      vaultGroup.appendChild(hint(_t('settings.autofill.vaultHint')));
      const search = kitField({
        type: 'search', placeholder: _t('settings.autofill.search'), ariaLabel: _t('settings.autofill.search'), autocomplete: 'off',
        className: 'nk-field nk-field-grow',
      });
      const addButtons = AUTOFILL_KINDS.map(item => kitButton(`+ ${_t(item.labelKey)}`, {
        onClick: async () => {
          const draft = await autofillEditDialog(item.kind);
          if (draft && await autofillSaveEntry(vault, null, draft)) renderContent();
        },
      }));
      vaultGroup.appendChild(createEl('nova-hstack', { className: 'nk-stack', gap: 'normal', wrap: 'wrap' }, [search, ...addButtons]));
      const list = createEl('nova-vstack', { className: 'nk-stack nk-stack-top', role: 'list', 'aria-label': _t('settings.autofill.vaultTitle'), gap: 'tight' });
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
          list.appendChild(createEl('nova-empty-state', {
            heading: currentEntries.length ? _t('settings.autofill.noMatches') : _t('settings.autofill.vaultEmpty'),
          }));
          return;
        }
        for (const entry of shown) {
          const kind = autofillKindOf(entry);
          const title = autofillEntryTitle(entry);
          const subtitle = autofillEntrySubtitle(entry);
          const row = createEl('nova-row', { className: 'nk-row', role: 'listitem' });
          const text = createEl('nova-hstack', { className: 'nk-row-text', gap: 'normal' }, [
            iconEl(kind.icon, 16),
            settingsLabel(title, `${_t(kind.labelKey)}${subtitle ? ' · ' + subtitle : ''}`),
          ]);
          const editBtn = kitButton(_t('settings.autofill.edit'), {
            ariaLabel: `${_t('settings.autofill.edit')} ${title}`,
            onClick: async () => {
              const draft = await autofillEditDialog(entry.kind, entry);
              if (draft && await autofillSaveEntry(vault, entry, draft)) renderContent();
            },
          });
          const deleteBtn = kitButton(_t('settings.autofill.delete'), {
            variant: 'danger',
            ariaLabel: `${_t('settings.autofill.delete')} ${title}`,
            onClick: async () => {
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
            },
          });
          row.append(text, createEl('nova-hstack', { className: 'nk-controls', gap: 'normal', wrap: 'wrap' }, [editBtn, deleteBtn]));
          list.appendChild(row);
        }
        if (currentEntries.length > 1) {
          list.appendChild(createEl('nova-hstack', { justify: 'end' }, [kitButton(_t('settings.autofill.deleteAll'), {
            variant: 'danger',
            onClick: async () => {
              const confirmed = await showModal(_t('settings.autofill.deleteAllTitle'), _t('settings.autofill.deleteAllBody'), [
                { label: _t('common.cancel'), value: null },
                { label: _t('settings.autofill.deleteAll'), value: true, danger: true },
              ]);
              if (!confirmed) return;
              await vault.clear();
              renderContent();
            },
          })]));
        }
      };
      search.addEventListener('input', renderList, { signal: lifecycle.signal });
      vault.list().then((entries) => {
        currentEntries = Array.isArray(entries) ? entries : [];
        renderList();
      }).catch((error) => devLog('autofill vault list failed', error));

      // App providers
      const providerGroup = settingsGroup(_t('settings.autofill.providersTitle'), { className: 'nk-autofill-providers' });
      providerGroup.setAttribute('data-autofill-providers', '');
      providerGroup.appendChild(hint(_t('settings.autofill.providersHint')));
      let providers = [];
      try { providers = vault.providers(); } catch { providers = []; }
      if (!providers.length) {
        providerGroup.appendChild(createEl('nova-empty-state', { heading: _t('settings.autofill.noProviders') }));
      }
      for (const provider of providers) {
        const appName = OS.apps?.[provider.appId]?.name || provider.appId;
        // The row already names the app, so the switch stands alone.
        providerGroup.appendChild(settingsRow(appName, `${_t('settings.autofill.provides')} ${provider.types.join(', ')}`,
          kitToggle({
            checked: provider.enabled,
            ariaLabel: `${_t('settings.autofill.enabled')} ${appName}`,
            onChange: () => { vault.setProviderEnabled(provider.appId, !provider.enabled); renderContent(); },
          }),
          kitButton(_t('settings.autofill.forget'), {
            onClick: () => { vault.forgetProvider(provider.appId); renderContent(); },
          }),
        ));
      }
      mainContent.appendChild(providerGroup);
    }

    // Apps
    function renderApps() {
      mainContent.appendChild(hint(_t('settings.appPermissions.subtitle')));

      const mgr  = typeof AppPermissionManager !== 'undefined' ? AppPermissionManager : null;
      const pmap = typeof AppPermissionsMap    !== 'undefined' ? AppPermissionsMap    : null;

      if (!mgr || !pmap) {
        mainContent.appendChild(createEl('nova-banner', { className: 'nk-wide', variant: 'warning', textContent: 'Permission system not available.' }));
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

      function permLabel(permission) {
        if (mgr?.permissionLabel) return mgr.permissionLabel(permission);
        return PERM_LABELS[permission] ?? permission;
      }
      function permRiskLabel(risk) {
        if (mgr?.riskLabel) return mgr.riskLabel(risk);
        return risk.charAt(0).toUpperCase() + risk.slice(1);
      }

      // One app: a kit disclosure whose body holds the badge summary, the
      // package details and one switch per sensitive permission.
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

        const card = createEl('nova-disclosure', { className: 'nk-app nk-wide', heading: appName });
        const body = createEl('nova-vstack', { gap: 'normal' });

        // Badge row — refreshed in-place on toggle
        const badgeRow = createEl('nova-hstack', { className: 'nk-badge-row', gap: 'tight', wrap: 'wrap' });
        function refreshBadges() {
          badgeRow.replaceChildren();
          const grantedCount = dangerous.filter(p => mgr.isGranted(p, appId)).length;
          const deniedCount  = dangerous.filter(p => mgr.isDenied ? mgr.isDenied(p, appId) : false).length;
          const pendingCount = dangerous.length - grantedCount - deniedCount;
          if (grantedCount > 0) badgeRow.appendChild(createEl('nova-badge', { className: 'nk-badge-success', textContent: _t('settings.appPermissions.badgeAllowed', { count: grantedCount }) }));
          if (deniedCount  > 0) badgeRow.appendChild(createEl('nova-badge', { variant: 'danger', textContent: _t('settings.appPermissions.badgeDenied', { count: deniedCount }) }));
          if (pendingCount > 0) badgeRow.appendChild(createEl('nova-badge', { variant: 'neutral', textContent: _t('settings.appPermissions.badgeNotAsked', { count: pendingCount }) }));
          if (dangerous.length === 0 && normal.length === 0)
            badgeRow.appendChild(createEl('nova-badge', { variant: 'neutral', textContent: _t('settings.appPermissions.noPermissions') }));
          else if (dangerous.length === 0)
            badgeRow.appendChild(createEl('nova-badge', { variant: 'neutral', textContent: _t('settings.appPermissions.noSensitivePermissions') }));
        }
        refreshBadges();

        // Package details: version, author and signature state.
        const meta = [
          appVersion ? 'v' + appVersion : null,
          appAuthor ? _t('settings.appPermissions.byAuthor', { author: appAuthor }) : null,
          appVerified === true ? '\u2713 ' + _t('settings.appPermissions.verified') : null,
          appVerified === false ? '\u26A0 ' + _t('settings.appPermissions.unverified') : null,
        ].filter(Boolean).join(' · ');

        const summary = createEl('nova-hstack', { gap: 'normal', align: 'center' });
        summary.append(badgeRow, createEl('nova-spacer'));
        if (dangerous.length > 0) {
          summary.appendChild(kitButton(_t('settings.appPermissions.resetAll'), {
            onClick: async () => {
              if (mgr.resetPermission) {
                for (const p of dangerous) await mgr.resetPermission(p, appId);
              } else {
                await mgr.revokeAllPermissions(appId);
              }
              // Sync every switch now that the underlying grants are cleared.
              for (const toggle of Object.values(toggleEls)) toggle.checked = false;
              Notify.show({ title: _t('settings.appPermissions.resetTitle'), body: _t('settings.appPermissions.resetBody', { app: appName }), type: 'info', appName: 'Settings' });
              refreshBadges();
            },
          }));
        }
        body.appendChild(summary);
        if (meta) body.appendChild(createEl('div', { className: 'nova-caption', textContent: meta }));

        // References to each permission's switch for in-place sync
        const toggleEls = {};

        if (dangerous.length > 0) {
          body.appendChild(createEl('div', { className: 'nova-caption nk-section-heading', textContent: _t('settings.appPermissions.sensitivePermissions') }));
          const rows = createEl('nova-group', { className: 'nk-rows' });
          for (const perm of dangerous) {
            const cat       = AppPermissionManager.PERMISSION_CATEGORIES?.[perm];
            const risk      = cat?.risk ?? 'medium';
            const label     = permLabel(perm);
            const isGranted = mgr.isGranted(perm, appId);
            const isDenied  = mgr.isDenied ? mgr.isDenied(perm, appId) : false;

            const riskBadge = createEl('nova-badge', { textContent: permRiskLabel(risk) });
            if (RISK_VARIANT[risk] === 'warning') riskBadge.classList.add('nk-badge-warning');
            else riskBadge.setAttribute('variant', RISK_VARIANT[risk] ?? 'neutral');

            const toggle = kitToggle({
              checked: isGranted,
              ariaLabel: label,
              onChange: async () => {
                if (toggle.checked) {
                  // Clear any prior denial, then grant once
                  if (mgr.resetPermission) await Promise.resolve(mgr.resetPermission(perm, appId)).catch(err => devLog('resetPermission failed:', err));
                  await mgr.grantPermission(perm, appId, { permanent: true, reason: 'Manually granted via Settings', grantedBy: 'user' });
                } else {
                  await mgr.revokePermission(perm, appId);
                }
                toggle.toggleAttribute('data-denied', !toggle.checked && !!mgr.isDenied?.(perm, appId));
                refreshBadges();
              },
            });
            toggle.toggleAttribute('data-denied', isDenied);
            toggleEls[perm] = toggle;

            const row = createEl('nova-row', { className: 'nk-row' });
            const text = createEl('nova-hstack', { className: 'nk-row-text', gap: 'normal' }, [riskBadge, settingsLabel(label, perm + (cat?.specialAccess ? ' · ' + _t('settings.appPermissions.specialAccess') : ''))]);
            row.append(text, toggle);
            rows.appendChild(row);
          }
          body.appendChild(rows);
        }

        if (normal.length > 0) {
          body.appendChild(createEl('div', { className: 'nova-caption nk-section-heading', textContent: _t('settings.appPermissions.automaticPermissions') }));
          const normList = createEl('nova-hstack', { className: 'nk-badge-row', gap: 'tight', wrap: 'wrap' });
          for (const perm of normal) {
            normList.appendChild(createEl('nova-badge', { className: 'nk-badge-success', textContent: permLabel(perm) }));
          }
          body.appendChild(normList);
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
            body.appendChild(settingsRow(_t('settings.appPermissions.inUse'), liveCounts.join(' · ')));
          }
        } catch (_) { /* counts are informational; never block the page */ }

        card.appendChild(body);
        return card;
      }

      const sectionHeading = text => createEl('div', { className: 'nova-title nk-section-heading nk-wide', textContent: text });

      if (visibleBuiltIns.length > 0 || visibleSystemNovaApps.length > 0) {
        mainContent.appendChild(sectionHeading(_t('settings.appPermissions.builtInApps')));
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
        mainContent.appendChild(sectionHeading(_t('settings.appPermissions.installedPackages')));
        for (const novaData of visibleUserNovaApps) {
          const card = buildAppCard(novaData.id, novaData);
          if (card) mainContent.appendChild(card);
        }
      }

      if (webApps.length > 0) {
        mainContent.appendChild(sectionHeading(_t('settings.appPermissions.webApps')));
        for (const id of webApps) {
          const card = buildAppCard(id);
          if (card) mainContent.appendChild(card);
        }
      }

      if (visibleBuiltIns.length === 0 && webApps.length === 0 && visibleSystemNovaApps.length === 0 && visibleUserNovaApps.length === 0) {
        mainContent.appendChild(createEl('nova-empty-state', { className: 'nk-wide', heading: 'No apps found.' }));
      }
    }

    // Default Apps
    function renderDefaultApps() {
      mainContent.appendChild(hint(_t('settings.defaultApps.subtitle')));

      if (typeof DefaultApps === 'undefined') {
        mainContent.appendChild(createEl('nova-banner', { className: 'nk-wide', variant: 'warning', textContent: _t('settings.defaultApps.systemUnavailable') }));
        return;
      }

      // Banner shown when another app deep-linked here via
      // apps.openDefaultAppsSettings() — purely informational.
      if (requestingAppId && highlightCategory && DefaultApps.CATEGORIES[highlightCategory]) {
        const requestingName = (typeof OS !== 'undefined' && OS.apps?.[requestingAppId]?.name) || requestingAppId;
        mainContent.appendChild(createEl('nova-banner', {
          className: 'nk-wide',
          textContent: _t('settings.defaultApps.requestBanner', { app: requestingName, category: DefaultApps.CATEGORIES[highlightCategory].name }),
        }));
      }

      const list = settingsGroup(null, { wide: true, className: 'nk-default-apps' });

      // An app's icon in a tinted box: its icon when it has one, else its
      // initial.
      function iconFor(iconVal, name) {
        const box = createEl('span', { className: 'nk-app-icon', 'aria-hidden': 'true' });
        if (iconVal && typeof svgIcon === 'function') {
          box.appendChild(iconEl(iconVal, 16, 'nk-icon-plain'));
        } else {
          box.textContent = (name || '?').charAt(0).toUpperCase();
        }
        return box;
      }

      // One row per category: icon, category name, current default, Change button.
      // Rows self-refresh after a choice is made — no full section re-render.
      function buildCategoryRow(categoryId, category) {
        const isHighlighted = categoryId === highlightCategory;
        const row = createEl('nova-row', { className: 'nk-row' + (isHighlighted ? ' nk-row-highlight' : '') });
        const iconWrap = createEl('span', { className: 'nk-icon' });
        const currentLabel = createEl('span', { className: 'nova-caption nk-row-desc' });
        const text = createEl('nova-hstack', { className: 'nk-row-text', gap: 'normal' }, [iconWrap, settingsLabel(category.name, currentLabel)]);

        const changeBtn = kitButton(_t('settings.defaultApps.change'), {
          onClick: () => openPicker(categoryId, category, refreshCurrent),
        });

        function refreshCurrent() {
          const candidates = DefaultApps.getAppsForCategory(categoryId);
          const chosenId   = DefaultApps.getDefault(categoryId);
          const chosen     = candidates.find(a => a.id === chosenId) || candidates[0] || null;

          iconWrap.replaceChildren(iconFor(chosen?.icon, chosen?.name));

          if (chosen) {
            currentLabel.textContent = chosen.name + (chosenId ? '' : _t('settings.defaultApps.systemDefaultSuffix'));
          } else {
            currentLabel.textContent = _t('settings.defaultApps.noAppAvailable');
          }
          changeBtn.disabled = candidates.length === 0;
        }
        refreshCurrent();

        row.append(text, changeBtn);
        return row;
      }

      // Picker dialog — a kit radio group over every app that declared
      // support for this category, plus the system default.
      function openPicker(categoryId, category, onChosen) {
        const candidates = DefaultApps.getAppsForCategory(categoryId);
        const currentId  = DefaultApps.getDefault(categoryId);
        const selectedId = currentId || candidates[0]?.id || null;
        // The dialog element arrives from onMount, before any choice can be made.
        let dialog = null;

        const body = createEl('nova-vstack', { gap: 'normal' });
        body.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('settings.defaultApps.pickerSubtitle') }));
        if (candidates.length === 0) {
          body.appendChild(createEl('nova-empty-state', { heading: _t('settings.defaultApps.pickerEmpty') }));
        } else {
          const group = createEl('nova-radio-group', { 'aria-label': category.name });
          for (const app of candidates) {
            group.appendChild(createEl('nova-radio', { className: 'nk-app-choice', value: app.id, checked: app.id === selectedId },
              [iconFor(app.icon, app.name), createEl('span', { textContent: app.name })]));
          }
          group.addEventListener('change', () => {
            const chosen = group.value;
            try {
              if (!DefaultApps.setDefault(categoryId, chosen)) {
                Notify.show({ title: _t('settings.defaultApps.notChanged'), body: _t('settings.defaultApps.noLongerAvailable'), type: 'error', appName: 'Nook' });
                return;
              }
              dismissOverlay(dialog);
              onChosen();
            } catch (err) {
              Notify.show({ title: _t('settings.defaultApps.notChanged'), body: err?.message || _t('settings.defaultApps.couldNotSave'), type: 'error', appName: 'Nook' });
            }
          }, { signal: lifecycle.signal });
          body.appendChild(group);
        }

        return openDialog({
          heading: _t('settings.defaultApps.pickerTitle', { category: category.name }),
          body,
          actions: [
            { label: _t('common.cancel'), value: null },
            { label: _t('settings.defaultApps.useSystemDefault'), value: 'system-default' },
          ],
          onMount: el => { dialog = el; },
        }).then(result => {
          if (result !== 'system-default') return;
          try {
            if (!DefaultApps.setDefault(categoryId, null)) {
              Notify.show({ title: _t('settings.defaultApps.notChanged'), body: _t('settings.defaultApps.couldNotRestore'), type: 'error', appName: 'Nook' });
              return;
            }
            onChosen();
          } catch (err) {
            Notify.show({ title: _t('settings.defaultApps.notChanged'), body: err?.message || _t('settings.defaultApps.couldNotRestore'), type: 'error', appName: 'Nook' });
          }
        });
      }

      for (const [categoryId, category] of Object.entries(DefaultApps.CATEGORIES)) {
        list.appendChild(buildCategoryRow(categoryId, category));
      }
      mainContent.appendChild(list);
    }

    // Privacy & Security
    function renderPrivacy() {

      // Shared-file access audit (from the storage ledger). Shows which apps
      // touched files outside their own sandbox — the Android privacy
      // dashboard equivalent for the shared tree.
      const auditGroup = settingsGroup(_t('settings.privacy.fileAccessAudit'));
      auditGroup.appendChild(hint(_t('settings.privacy.fileAccessHint')));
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
          auditGroup.appendChild(hint(_t('settings.privacy.fileAccessEmpty')));
          return;
        }
        const KIND_LABELS = {
          'shared-file-read': _t('settings.privacy.readSharedFile'),
          'shared-file-write': _t('settings.privacy.wroteSharedFile'),
          'picked-file-read': _t('settings.privacy.readPickedFile'),
          'picked-file-write': _t('settings.privacy.wrotePickedFile'),
        };
        const rows = createEl('nova-group', { className: 'nk-rows' });
        for (const ev of events.slice(0, 50)) {
          const appName = (typeof OS !== 'undefined' && OS.apps?.[ev.appId]?.name) || ev.appId;
          const when = new Date(ev.t).toLocaleString();
          rows.appendChild(settingsRow(appName, (ev.detail || '') + ' · ' + when, createEl('span', { className: 'nk-row-value', textContent: KIND_LABELS[ev.kind] || ev.kind })));
        }
        auditGroup.appendChild(rows);
      })();

      // Security policy (NB-MAC). Shows the mandatory-access-control layer's
      // mode, rule coverage, and the avc denial feed. Settings reads
      // AppSandbox.macPolicySnapshot() directly — trusted host tier; the
      // snapshot is deliberately not reachable over app IPC.
      const macGroup = settingsGroup(_t('settings.privacy.macPolicy'));
      macGroup.appendChild(hint(_t('settings.privacy.macPolicyHint')));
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
          macGroup.appendChild(hint(_t('settings.privacy.macUnavailable')));
          return;
        }
        const info = snap.info;
        const modeLabel = (m) => (m === 'enforcing' ? _t('settings.privacy.macEnforcing') : _t('settings.privacy.macPermissive'));
        // The policy's state is a report, not a control: its lines run the
        // full width of the group under their own label.
        const statusText = createEl('nova-vstack', { className: 'nk-stack nk-stack-top', gap: '1' }, [
          createEl('span', { className: 'nk-row-label', textContent: _t('settings.privacy.policyVersion', { version: info.policyVersion }) }),
          createEl('span', { textContent: _t('settings.privacy.macModeLine', { apps: modeLabel(info.domains?.untrusted_app), platform: modeLabel(info.domains?.platform_module) }) }),
          createEl('span', { className: 'nova-caption', textContent: _t('settings.privacy.macCoverage', { grantCoupled: info.grantCoupledEndpoints, advisory: info.advisoryEndpoints, advisoryFamilies: info.advisoryFamilies, neverallow: info.neverallow }) }),
          createEl('span', { className: 'nova-caption', textContent: (info.denialsToday === 1
            ? _t('settings.privacy.denialsToday', { count: info.denialsToday })
            : _t('settings.privacy.denialsTodayPlural', { count: info.denialsToday }))
            + (info.auditDropped ? _t('settings.privacy.auditDropped', { count: info.auditDropped }) : '') }),
        ]);
        macGroup.appendChild(statusText);
        const denials = snap.denials || [];
        if (!denials.length) {
          macGroup.appendChild(hint(_t('settings.privacy.noDenials')));
          return;
        }
        const rows = createEl('nova-group', { className: 'nk-rows' });
        for (const d of denials.slice(0, 25)) {
          const appName = (typeof OS !== 'undefined' && OS.apps?.[d.appId]?.name) || d.appId || '(unknown)';
          const when = new Date(d.t).toLocaleString();
          rows.appendChild(settingsRow(appName, (d.perms && d.perms.length ? _t('settings.privacy.requiresPerms', { perms: d.perms.join(' | ') }) : _t('settings.privacy.noPolicyRule')) + ' · ' + when,
            createEl('span', { className: 'nk-row-value', textContent: (d.enforced ? _t('settings.privacy.denied') : _t('settings.privacy.wouldDeny')) + ' · ' + (d.endpoint || '') })));
        }
        macGroup.appendChild(rows);
      })();

      // Data management
      const exportSection = settingsGroup(_t('settings.privacy.dataManagement'));
      const exportRow = createEl('nova-hstack', { className: 'nk-stack', gap: 'normal', wrap: 'wrap' });

      const exportBtn = kitButton(_t('settings.privacy.exportAllData'), {
        onClick: async () => {
          exportBtn.busy = true;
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
            if (isAlive()) exportBtn.busy = false;
          }
        },
      });
      exportRow.appendChild(exportBtn);

      const importBtn = kitButton(_t('settings.privacy.importData'), {
        onClick: async () => {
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
        },
      });
      exportRow.appendChild(importBtn);
      exportSection.appendChild(exportRow);
      mainContent.appendChild(exportSection);

      // Admin access — controls the server-side admin-state flag that
      // req.user.role derives from. Off by default. Turning this on doesn't
      // itself give any app access; it just makes the machine capable of
      // honoring an admin:*-granted app's requests.
      const adminSection = settingsGroup(_t('settings.privacy.adminAccess'));
      adminSection.appendChild(hint(_t('settings.privacy.adminAccessHint')));
      if (!isAdminUser()) {
        // 2026-11-15: the machine-wide admin-mode flag is administrator-only.
        adminSection.appendChild(adminLockPanel());
        mainContent.appendChild(adminSection);
        return;
      }
      const adminToggle = kitToggle({
        checked: false,
        disabled: true,
        ariaLabel: _t('settings.privacy.toggleAdminAria'),
        onChange: async () => {
          if (adminToggle.disabled) return;
          adminToggle.busy = true;
          try {
            const json = await requestAdminMode('POST', { enabled: adminToggle.checked });
            if (!isAlive()) return;
            if (!json?.success) throw new Error(json?.message || 'Request failed');
            adminToggle.checked = !!json.adminEnabled;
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
            if (isAlive()) adminToggle.busy = false;
          }
        },
      });
      adminSection.appendChild(settingsRow(_t('settings.privacy.enableAdminMode'), null, adminToggle));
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
          adminToggle.checked = !!json.adminEnabled;
        } catch (error) {
          if (!isAlive()) return;
          adminSection.appendChild(createEl('nova-banner', {
            variant: 'danger',
            textContent: _t('settings.privacy.adminStatusError', { message: error?.message || _t('settings.shared.requestFailed') }),
          }));
          return;
        }
        if (isAlive()) adminToggle.disabled = false;
      })();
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
      const panel = settingsGroup(null, { className: 'nk-lock-panel' });
      const state = createEl('nova-empty-state', {
        heading: _t('settings.adminLock.title'),
        hint: _t('settings.adminLock.body'),
      }, [kitButton(_t('settings.adminLock.switchUser'), {
        onClick: async () => {
          // LockScreenService.switchUser() suspends the current session before
          // showing the picker — showLoginPicker() alone silently bails while
          // a session is locally active (M10 guard), which is why this button
          // used to do nothing.
          try { await window.LockScreenService?.switchUser?.(); }
          catch (_) {
            try { await window.LockScreenService?.showLoginPicker?.(); } catch (_) { /* lock screen unavailable in this context */ }
          }
        },
      })]);
      panel.appendChild(state);
      return panel;
    }

    function renderRootAccess() {
      mainContent.appendChild(hint(_t('settings.root.intro')));

      // 2026-11-15: Root access is an administrator-only surface — standard
      // accounts see the lock panel instead of the controls.
      if (!isAdminUser()) {
        mainContent.appendChild(adminLockPanel());
        return;
      }

      const devMode = systemSettings.get('devMode') === true;
      const rootEnabled = systemSettings.get('rootAccessEnabled') === true;
      const masterGroup = settingsGroup(_t('settings.root.mode'));

      if (!devMode) {
        masterGroup.appendChild(createEl('nova-banner', { variant: 'warning', textContent: _t('settings.root.enableDevModeFirst') }));
      } else {
        const masterToggle = kitToggle({
          checked: rootEnabled,
          ariaLabel: _t('settings.root.enableRootAccess'),
          // Turning root on asks for confirmation first; the switch only
          // flips once the warning has been accepted.
          onBeforeChange: (enable) => {
            if (!enable) return true;
            void (async () => {
              if (await showRootModeWarning() !== 'confirm') return;
              if (!isAlive()) return;
              window.NovaByteSystem.developer.setRootAccess(true);
              masterToggle.checked = true;
              Notify.show({
                title: _t('settings.root.enabled'),
                body: _t('settings.root.enabledBody'),
                type: 'warn',
                appName: 'Settings'
              });
              renderContent();
            })();
            return false;
          },
          onChange: async (enable) => {
            window.NovaByteSystem.developer.setRootAccess(enable);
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
          },
        });
        masterGroup.appendChild(settingsRow(_t('settings.root.enableForDevice'), null, masterToggle));
      }
      mainContent.appendChild(masterGroup);

      // Active root session (NovaRoot broker) — polkit-style session indicator.
      try {
        const ns = window.NovaRoot;
        if (ns && typeof ns.status === 'function') {
          const st = ns.status();
          const sessGroup = settingsGroup(_t('settings.root.session'));
          const endBtn = st.sessionActive ? kitButton(_t('settings.root.endSession'), {
            variant: 'danger',
            onClick: async () => {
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
            },
          }) : null;
          sessGroup.appendChild(settingsRow(
            st.sessionActive ? _t('settings.root.sessionActive') : _t('settings.root.sessionInactive'),
            null,
            endBtn,
          ));
          mainContent.appendChild(sessGroup);
        }
      } catch (error) {
        console.warn('[Settings] NovaRoot status unavailable:', error);
      }

      if (!devMode || !rootEnabled) {
        mainContent.appendChild(createEl('nova-empty-state', {
          className: 'nk-wide nk-empty-inline',
          hint: !devMode ? _t('settings.root.executionDisabledDevMode') : _t('settings.root.executionDisabled'),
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
      const appGroup = settingsGroup(_t('settings.root.appsRequesting'));
      if (!rootApps.length) {
        appGroup.appendChild(hint(_t('settings.root.noRootApps')));
      }
      for (const app of rootApps) {
        const rootGrant = AppPermissionManager.getAppPermissions(app.id)
          .find(grant => grant.permission === 'system:root' && grant.granted === true);
        const granted = !!rootGrant;
        const toggle = kitToggle({
          checked: granted,
          disabled: !granted && (!devMode || !rootEnabled),
          ariaLabel: _t('settings.root.appToggleAria', { app: app.name || app.id }),
          onChange: async () => {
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
          },
        });
        appGroup.appendChild(settingsRow(app.name || app.id, app.id, toggle));
      }
      mainContent.appendChild(appGroup);

      const auditGroup = settingsGroup(_t('settings.root.auditLog'));
      auditGroup.appendChild(hint(_t('settings.root.auditHint')));
      const auditEntries = (typeof AppSandbox !== 'undefined' ? AppSandbox.getRootAuditLog?.() || [] : []).slice(0, 100);
      if (!auditEntries.length) {
        auditGroup.appendChild(hint(_t('settings.root.noActivity')));
      } else {
        for (const entry of auditEntries) {
          const when = new Date(entry.timestamp).toLocaleString();
          auditGroup.appendChild(settingsRow(`${when} — ${entry.appName || entry.appId}`, entry.api));
        }
      }
      mainContent.appendChild(auditGroup);
    }

    function showRootModeWarning() {
      const body = createEl('nova-vstack', { gap: 'normal' }, [
        createEl('div', { className: 'nk-dialog-text', textContent: _t('settings.root.confirmBody1') }),
        createEl('nova-banner', { variant: 'danger', textContent: _t('settings.root.confirmBody2') }),
      ]);
      return openDialog({
        heading: _t('settings.root.confirmTitle'),
        body,
        actions: [
          { label: _t('common.cancel'), value: null },
          { label: _t('settings.root.enableRootAccess'), value: 'confirm', danger: true },
        ],
      });
    }

    // Shortcuts
    function renderShortcuts() {
      const thirdPartyHomeApp = getThirdPartyHomeApp();
      if (thirdPartyHomeApp) mainContent.appendChild(createThirdPartyLauncherNotice(thirdPartyHomeApp));

      const search = kitField({
        id: 'shortcuts-search-input', name: 'shortcuts-search', placeholder: 'Search shortcuts...', type: 'search',
        ariaLabel: 'Search shortcuts...',
        className: 'nk-field nk-field-full nk-wide',
      });
      mainContent.appendChild(search);

      // A kit table of every shortcut; the key shows as a badge and the
      // last column holds the Rebind button.
      const table = createEl('nova-data-table', { className: 'nk-shortcuts-table nk-wide', 'aria-label': 'Keyboard shortcuts' });
      table.columns = [
        { key: 'action', label: 'Action' },
        { key: 'key', label: 'Shortcut' },
        { key: 'rebind', label: '' },
      ];

      // Parse custom shortcuts once — corrupt storage no longer crashes.
      // Registry-backed (HKNU/shell/shortcuts) via RegistryPrefs.
      let customShortcuts;
      try { customShortcuts = (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.shortcuts) ? RegistryPrefs.shortcuts() : {}; }
      catch (err) { devLog('custom shortcuts read failed:', err); customShortcuts = {}; }

      const launcherOnlyShortcut = action => ['Open Launchpad', 'Show Desktop'].includes(action);

      // The key-capture overlay: a kit modal that listens for the next key
      // combination and resolves to it, or null when cancelled.
      function captureKeyBinding(action) {
        return new Promise(resolve => {
          const captureEl = createEl('div', { className: 'nk-key-capture', textContent: 'Waiting...' });
          const modal = createEl('nova-modal', { heading: 'Rebind: ' + action });
          const body = createEl('nova-vstack', { gap: 'normal' }, [
            createEl('div', { className: 'nova-caption', textContent: 'Press any key combination...' }),
            captureEl,
          ]);
          modal.appendChild(body);
          const ac = mountOverlay(modal);
          let settled = false;
          const finish = (value) => {
            if (settled) return;
            settled = true;
            dismissOverlay(modal);
            resolve(value);
          };
          ac.signal.addEventListener('abort', () => finish(null));
          modal.addEventListener('close', () => finish(null), { signal: ac.signal });
          modal.addEventListener('keydown', e => {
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
          }, { signal: ac.signal, capture: true });
          modal.open = true;
        });
      }

      const showRows = () => {
        const query = String(search.value || '').toLowerCase();
        table.items = SHORTCUTS_LIST
          .map(s => ({ action: s.action, key: customShortcuts[s.action] || s.key }))
          .filter(item => !query || (item.action + ' ' + item.key).toLowerCase().includes(query));
      };

      table.renderCell = (value, { column, item }) => {
        if (column.key === 'key') {
          const badge = createEl('nova-badge', { variant: 'neutral', textContent: value });
          return badge;
        }
        if (column.key === 'rebind') {
          const locked = thirdPartyHomeApp && launcherOnlyShortcut(item.action);
          const btn = kitButton('Rebind', {
            disabled: !!locked,
            onClick: async () => {
              const newKey = await captureKeyBinding(item.action);
              if (!isAlive() || !newKey) return;
              customShortcuts[item.action] = newKey;
              try { if (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.setShortcuts) RegistryPrefs.setShortcuts(customShortcuts); } catch (err) { devLog('shortcut save failed:', err); }
              showRows();
            },
          });
          if (locked) btn.title = _t('settings.desktop.thirdPartyLauncherNotice', { app: thirdPartyHomeApp.name });
          return btn;
        }
        return value;
      };
      showRows();
      mainContent.appendChild(table);

      search.addEventListener('input', showRows, { signal: lifecycle.signal });
    }

    // About
    function renderAbout() {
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

      const mkRow = (label, value) => settingsRow(label, null, createEl('span', { className: 'nk-row-value', textContent: value }));

      // Software
      const swRows = settingsGroup(_t('settings.about.softwareInfo'), { wide: true });

      const logoRow = createEl('nova-hstack', { className: 'nk-about-logo', gap: 'loose' });
      logoRow.appendChild(createEl('img', { src: '/assets/icon.svg', width: 64, height: 64, alt: '', draggable: false, className: 'nk-about-logo-img' }));
      const logoMeta = createEl('nova-vstack', { gap: '1' });
      logoMeta.append(
        createEl('div', { className: 'nova-title', textContent: 'NovaByte' }),
        createEl('nova-badge', { 'data-os-version': '', 'data-os-version-prefix': 'v', textContent: 'v' + OS.version }),
      );
      logoRow.appendChild(logoMeta);
      swRows.append(
        logoRow,
        mkRow(_t('settings.about.operatingSystem'), linuxInfo.distribution),
        mkRow(_t('settings.about.linuxKernel'), linuxInfo.kernel),
        mkRow(_t('settings.about.architecture'), linuxInfo.architecture),
      );

      // Version row — easter egg: 7 clicks launches Snake
      const novaVerValue = createEl('span', { 'data-os-version': '', 'data-os-version-prefix': 'v', textContent: 'v' + OS.version });
      const novaVersionRow = mkRow(_t('settings.about.novabyteVersion'), '');
      novaVersionRow.setAttribute('action', '');
      novaVersionRow.setAttribute('aria-label', _t('settings.about.versionAria'));
      novaVersionRow.querySelector('.nk-row-value').appendChild(novaVerValue);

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
      swRows.append(novaVersionRow, mkRow(_t('settings.about.buildDate'),  '2027-01-01'));

      // Platform signature tier — the AOSP ro.build.tags-style label for
      // the active System signing key: 'test-keys' when the OS runs on the
      // committed public test pair (every default clone/fork build),
      // 'release-keys' when the operator rotated to an offline release key.
      // Shown next to the patch level so a test-key build can never
      // masquerade as a release-key one (see keys/README.md).
      const signatureTier = (typeof TrustStore !== 'undefined' && TrustStore?.systemSignatureTier)
        ? TrustStore.systemSignatureTier()
        : 'test-keys';
      const tierBadge = createEl('nova-badge', {
        className: signatureTier === 'release-keys' ? 'nk-badge-success' : 'nk-badge-warning',
        title: signatureTier === 'release-keys'
          ? _t('settings.about.signatureReleaseTitle')
          : _t('settings.about.signatureTestTitle'),
        textContent: signatureTier === 'release-keys' ? _t('settings.about.releaseKeys') : _t('settings.about.testKeys'),
      });
      swRows.append(
        settingsRow(_t('settings.about.securityPatchLevel'), null,
          createEl('nova-badge', { className: 'nk-badge-success', textContent: '\uD83D\uDD12 ' + (typeof OS !== 'undefined' && OS.securityPatch ? OS.securityPatch : '2026-12-21') })),
        settingsRow(_t('settings.about.platformSignature'), null, tierBadge),
      );
      mainContent.appendChild(swRows);

      // Hardware
      const hwRows = settingsGroup(_t('settings.about.hardware'), { wide: true });
      const hardware = window.NovaByteSystem.hardware.getInventory();
      const graphicsSummary = hardware.supported
        ? hardware.graphics.map(device => [device.vendor, device.driver].filter(Boolean).join(' ')).filter(Boolean).join(', ') || _t('settings.about.noGraphics')
        : _t('settings.about.unavailable');
      [
        [_t('settings.about.screenResolution'), hardware.display?.resolution
          ? `${hardware.display.resolution.width}\u00D7${hardware.display.resolution.height}`
          : screen.width + '\u00D7' + screen.height],
        [_t('settings.about.colourDepth'),      screen.colorDepth + ' bit'],
        [_t('settings.about.pixelRatio'),       window.devicePixelRatio + '\u00D7'],
        [_t('settings.about.cpuCores'),         String(hardware.cpu?.logicalCores || navigator.hardwareConcurrency || _t('settings.about.unknown'))],
        [_t('settings.about.graphicsDevice'),   graphicsSummary],
        [_t('settings.about.virtualization'),    hardware.virtualization?.vendor || _t('settings.about.notIdentified')],
        [_t('settings.about.vmwareTools'),      hardware.vmwareTools?.running ? _t('settings.about.running') : hardware.vmwareTools?.installed ? _t('settings.about.installedNotRunning') : _t('settings.about.notDetected')],
        [_t('settings.about.deviceMemory'),     hardware.memory?.totalBytes
          ? `${(hardware.memory.totalBytes / (1024 ** 3)).toFixed(1)} GB`
          : navigator.deviceMemory ? _t('settings.about.memoryApprox', { value: navigator.deviceMemory }) : _t('settings.about.notReported')],
        [_t('settings.about.touchPoints'),      navigator.maxTouchPoints > 0 ? _t('settings.about.touchPointsValue', { count: navigator.maxTouchPoints }) : _t('settings.about.none')]
      ].forEach(([lbl, val]) => hwRows.appendChild(mkRow(lbl, val)));
      mainContent.appendChild(hwRows);

      // Environment
      const envRows = settingsGroup(_t('settings.about.environment'), { wide: true });
      let tz = _t('settings.about.unknown');
      try { tz = systemSettings.get('timezone') || Intl.DateTimeFormat().resolvedOptions().timeZone || _t('settings.about.unknown'); } catch { /* sandboxed */ }
      [
        [_t('settings.about.browser'),         detectBrowser()],
        [_t('settings.about.platform'),        navigator.platform],
        [_t('settings.about.region'),          systemSettings.get('region') || navigator.language],
        [_t('settings.about.timezone'),        tz],
        [_t('settings.about.doNotTrack'),    navigator.doNotTrack === '1' ? _t('settings.about.enabledCheck') : _t('settings.about.notSet')],
        [_t('settings.about.cookies'),         navigator.cookieEnabled ? _t('settings.about.enabledCheck') : _t('settings.about.disabled')],
        [_t('settings.about.serviceWorkers'), ('serviceWorker' in navigator) ? _t('settings.about.supportedCheck') : _t('settings.dateRegion.notSupported')]
      ].forEach(([lbl, val]) => envRows.appendChild(mkRow(lbl, val)));
      mainContent.appendChild(envRows);

      // Legal
      const lgRows = settingsGroup(_t('settings.about.legal'), { wide: true });
      lgRows.append(
        mkRow(_t('settings.about.licence'),   'Apache 2.0'),
        mkRow(_t('settings.about.copyright'), '\u00A9 2026 DirazCoder'),
      );
      mainContent.appendChild(lgRows);

      // Copy system info
      const copyRow = createEl('nova-hstack', { className: 'nk-wide', justify: 'end' });
      copyRow.appendChild(kitButton(_t('settings.about.copySystemInfo'), {
        onClick: () => {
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
        },
      }));
      mainContent.appendChild(copyRow);
    }

    // Bootstrap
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
            // The sidebar is built once — re-label its rows, then re-render
            // the currently visible section in the new language.
            for (const [id, { item, label }] of sidebarBtns) {
              const section = SECTIONS.find(s => s.id === id);
              if (!section?.nameKey) continue;
              item.setAttribute('aria-label', _t(section.nameKey));
              label.textContent = _t(section.nameKey);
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
