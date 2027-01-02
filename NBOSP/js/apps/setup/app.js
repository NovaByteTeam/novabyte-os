'use strict';

/**
 * com.nbosp.setup — NovaByte Setup, the first-boot wizard (AOSP-style).
 *
 * The whole first-run experience lives in this .novaapp instead of being
 * hardcoded into the lock screen: the lock screen only DETECTS "this
 * machine has no accounts" and launches this app full-screen. Everything
 * a person does on a fresh machine — keyboard layout, network,
 * date and region, data & privacy,
 * the owner account, appearance — is a step here, so developers can add,
 * reorder or replace steps without touching core boot code.
 *
 * It runs in the trusted host (unrestrictedEntry) because account
 * creation is a trusted verb: the wizard calls SessionManager.setupOwner
 * directly, the same call the lock screen's inline wizard used to make.
 * After the owner exists the account mount sequence runs; preferences
 * collected along the way (keyboard layout, guest access, theme, accent)
 * are applied once the owner's hive is the mounted settings store.
 *
 * Launching it later (from the App Manager, after setup is done) shows a
 * completed-state screen instead of the wizard — setup is a one-way door.
 *
 * Steps (bare bones, AOSP-like):
 *   1. Welcome        — language + keyboard-layout picker, Start
 *   2. Network        — connectivity check, skippable
 *   3. Date and Region — timezone and locale
 *   4. Data & privacy — per-account storage notice and guest access
 *   5. Owner account  — display name, username, PIN, passphrase
 *   6. Appearance     — theme + accent
 *   7. All set        — apply + finish
 */

// NovaI18n is a core engine script (js/core/core/i18n.js) that has always
// evaluated before the setup app can render — the wizard runs in the
// trusted host. The key-echo fallback only fires if localisation is
// offline entirely, which the boot log surfaces loudly.
var _t = window.NovaI18n?.t?.bind(window.NovaI18n) ?? ((key, vars) => window.NovaI18n?.t ? window.NovaI18n.t(key, vars) : key);

(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.setup',
  name: 'NovaByte Setup',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'First-boot setup wizard: keyboard layout, date and region, owner account, and appearance.',
  category: 'system',
  permissions: [],
  defaultSize: [920, 640],
  minSize: [560, 420],
  resizable: true,
  transparent: false,

  async init(content, state, options) {
    const ac = new AbortController();
    state.cleanups?.push(() => ac.abort());
    void options;

    const root = createEl('nova-vstack', { className: 'nvsetup-root', height: '100%', gap: '0' });
    content.appendChild(root);

    // ── Shared helpers ────────────────────────────────────────────────────
    const manager = (typeof SessionManager !== 'undefined') ? SessionManager : null;
    const multiUser = typeof NovaUserScope !== 'undefined' && NovaUserScope?.enabled?.();

    const pending = {
      keyboardLayout: 'us',
      networkSkipped: false,
      guestAccess: true,
      displayName: '',
      username: '',
      pin: '',
      passphrase: '',
      theme: 'nova-dark',
      accent: '#58a6ff',
      region: OS.settings.get('region') || navigator.language || 'en-US',
      timezone: OS.settings.get('timezone') ||
        ((typeof Intl !== 'undefined' && Intl.DateTimeFormat)
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
          : 'UTC'),
      language: (typeof window.NovaI18n?.getLanguage === 'function')
        ? window.NovaI18n.getLanguage()
        : (OS.settings.get('language') || 'en'),
    };

    const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
    const THEMES = [
      { id: 'nova-dark', label: 'Nova Dark' },
      { id: 'nova-light', label: 'Nova Light' },
      { id: 'nord', label: 'Nord' },
      { id: 'dracula', label: 'Dracula' },
      { id: 'catppuccin', label: 'Catppuccin' },
      { id: 'tokyo-night', label: 'Tokyo Night' },
      { id: 'gruvbox', label: 'Gruvbox' },
    ];
    const ACCENTS = ['#58a6ff', '#3fb950', '#f85149', '#d29922', '#bc8cff', '#ff7b72', '#79c0ff', '#56d4dd'];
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
      { code: 'jp', label: 'Japanese' },
    ];
    const REGIONS = [
      ['en-US', 'United States (English)'], ['en-GB', 'United Kingdom (English)'],
      ['en-CA', 'Canada (English)'], ['fr-CA', 'Canada (French)'],
      ['en-AU', 'Australia (English)'], ['de-DE', 'Germany (German)'],
      ['fr-FR', 'France (French)'], ['es-ES', 'Spain (Spanish)'],
      ['es-MX', 'Mexico (Spanish)'], ['pt-BR', 'Brazil (Portuguese)'],
      ['pt-PT', 'Portugal (Portuguese)'], ['it-IT', 'Italy (Italian)'],
      ['nl-NL', 'Netherlands (Dutch)'], ['sv-SE', 'Sweden (Swedish)'],
      ['ja-JP', 'Japan (Japanese)'], ['zh-CN', 'China (Chinese)'],
      ['zh-TW', 'Taiwan (Chinese)'], ['hi-IN', 'India (Hindi)'],
      ['ar-SA', 'Saudi Arabia (Arabic)'], ['ko-KR', 'South Korea (Korean)'],
    ];
    // Starting zone per region; countries with several get their most populous.
    const REGION_TIMEZONES = {
      'en-US': 'America/New_York', 'en-GB': 'Europe/London', 'en-CA': 'America/Toronto',
      'fr-CA': 'America/Toronto', 'en-AU': 'Australia/Sydney', 'de-DE': 'Europe/Berlin',
      'fr-FR': 'Europe/Paris', 'es-ES': 'Europe/Madrid', 'es-MX': 'America/Mexico_City',
      'pt-BR': 'America/Sao_Paulo', 'pt-PT': 'Europe/Lisbon', 'it-IT': 'Europe/Rome',
      'nl-NL': 'Europe/Amsterdam', 'sv-SE': 'Europe/Stockholm', 'ja-JP': 'Asia/Tokyo',
      'zh-CN': 'Asia/Shanghai', 'zh-TW': 'Asia/Taipei', 'hi-IN': 'Asia/Kolkata',
      'ar-SA': 'Asia/Riyadh', 'ko-KR': 'Asia/Seoul',
    };
    const TIMEZONES = (() => {
      let supported = [];
      try {
        if (typeof Intl.supportedValuesOf === 'function') supported = Intl.supportedValuesOf('timeZone');
      } catch (_) { /* use the detected zone when timezone enumeration is unavailable */ }
      const common = [
        'Africa/Cairo', 'Africa/Johannesburg', 'America/Los_Angeles',
        'America/New_York', 'America/Sao_Paulo', 'Asia/Dubai',
        'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney',
        'Europe/Berlin', 'Europe/London', 'Europe/Paris',
      ];
      return [...new Set(['UTC', pending.timezone, ...common, ...supported])].filter(Boolean).sort();
    })();

    // ── Step chrome ──────────────────────────────────────────────────────
    let step = 0;
    const LAST_STEP = 6;

    const top = createEl('nova-hstack', { className: 'nvsetup-top', gap: '10', align: 'center', justify: 'space-between', wrap: 'nowrap', padding: '22px 34px 12px' });
    const brand = createEl('nova-hstack', { className: 'nvsetup-brand', gap: '10', wrap: 'nowrap' });
    const logo = createEl('span', { className: 'nvsetup-logo', 'aria-hidden': 'true' });
    const setupIcon = window.__novaUnrestrictedPackage?.manifest?.icon
      || OS.apps?.['com.nbosp.setup']?.icon;
    if (setupIcon) logo.innerHTML = svgIcon(setupIcon, 22);
    brand.append(logo, createEl('span', { textContent: 'NovaByte Setup' }));
    const dots = createEl('nova-hstack', { className: 'nvsetup-progress', gap: '6', wrap: 'nowrap', role: 'progressbar', 'aria-label': _t('setup.progressAria') });
    for (let i = 0; i <= LAST_STEP; i++) {
      dots.appendChild(createEl('div', { className: 'nvsetup-dot' }));
    }
    top.append(brand, dots);
    root.appendChild(top);

    const body = createEl('nova-scroll', { className: 'nvsetup-body', axis: 'vertical', padding: '20px 40px 28px', expand: true });
    root.appendChild(body);

    const bottom = createEl('nova-hstack', { className: 'nvsetup-bottom', gap: '10', align: 'center', justify: 'space-between', wrap: 'nowrap' });
    const backBtn = createEl('nova-button', { textContent: _t('setup.back'), 'aria-label': _t('setup.backAria') });
    const skipBtn = createEl('nova-button', { textContent: _t('setup.skip'), 'aria-label': _t('setup.skipAria') });
    const nextBtn = createEl('nova-button', { variant: 'primary', textContent: _t('setup.next'), 'aria-label': _t('setup.nextAria') });
    bottom.append(backBtn, skipBtn, nextBtn);
    root.appendChild(bottom);

    function renderDots() {
      [...dots.children].forEach((dot, i) => dot.classList.toggle('on', i <= step));
    }

    function setButtons({ next = _t('setup.next'), nextDisabled = false, skip = false, back = true } = {}) {
      nextBtn.textContent = next;
      nextBtn.disabled = nextDisabled;
      skipBtn.style.visibility = skip ? 'visible' : 'hidden';
      backBtn.style.visibility = back ? 'visible' : 'hidden';
    }

    // ── Step 1: Welcome ───────────────────────────────────────────────────
    function stepWelcome() {
      const card = createEl('nova-vstack', { className: 'nvsetup-card', gap: '14' });
      const title = createEl('h1', { className: 'nvsetup-title', textContent: _t('setup.welcome.title') });
      const sub = createEl('div', { className: 'nvsetup-sub', textContent: _t('setup.welcome.sub') });

      // Language picker — switching re-localises the ENTIRE wizard live
      // (and every other shell surface) through NovaI18n.changeLanguage.
      // persist:false because the owner's registry hive is not mounted
      // yet — finish() writes the final choice with the other preferences.
      const languageField = createEl('nova-field', { className: 'nvsetup-layout', label: _t('setup.welcome.language') });
      const languageSelect = createEl('nova-select', {
        id: 'nvsetup-language',
        'aria-label': _t('setup.welcome.languageAria'),
      });
      const languages = (typeof window.NovaI18n?.getLanguages === 'function')
        ? window.NovaI18n.getLanguages()
        : [{ code: 'en' }];
      for (const language of languages) {
        languageSelect.appendChild(createEl('option', {
          value: language.code,
          textContent: language.nativeName || language.code,
        }));
      }
      languageSelect.value = pending.language;
      languageSelect.addEventListener('change', () => {
        pending.language = languageSelect.value;
        if (typeof window.NovaI18n?.changeLanguage === 'function') {
          window.NovaI18n.changeLanguage(languageSelect.value, { persist: false })
            .catch(err => console.warn('[NovaByteSetup] Language switch failed:', err));
        }
      });
      languageField.appendChild(languageSelect);

      const layoutField = createEl('nova-field', { className: 'nvsetup-layout', label: _t('setup.welcome.keyboardLayout') });
      const layoutSelect = createEl('nova-select', {
        id: 'nvsetup-keyboard-layout',
        'aria-label': _t('setup.welcome.keyboardAria'),
      });
      for (const layout of KEYBOARD_LAYOUTS) {
        layoutSelect.appendChild(createEl('option', {
          value: layout.code,
          textContent: layout.label,
        }));
      }
      layoutSelect.value = pending.keyboardLayout;
      layoutSelect.addEventListener('change', () => { pending.keyboardLayout = layoutSelect.value; });
      layoutField.appendChild(layoutSelect);

      card.append(title, sub, languageField, layoutField);
      body.replaceChildren(card);
      setButtons({ next: _t('setup.welcome.start'), back: false });
      title.setAttribute('tabindex', '-1');
      title.focus();
    }

    // ── Step 2: Network ──────────────────────────────────────────────────
    function stepNetwork() {
      const card = createEl('nova-vstack', { className: 'nvsetup-card nvsetup-center', gap: '14', align: 'center' });
      const icon = createEl('div', { className: 'nvsetup-neticon', textContent: '🌐', 'aria-hidden': 'true' });
      const title = createEl('h1', { className: 'nvsetup-title', textContent: _t('setup.network.title') });
      const sub = createEl('div', { className: 'nvsetup-sub', textContent: _t('setup.network.sub') });
      const status = createEl('div', { className: 'nvsetup-status', role: 'status', 'aria-live': 'polite' });

      const refresh = createEl('nova-button', { textContent: _t('setup.network.checkAgain'), 'aria-label': _t('setup.network.checkAgainAria') });
      refresh.addEventListener('click', () => check());

      card.append(icon, title, sub, status, refresh);
      body.replaceChildren(card);
      setButtons({ next: _t('setup.next'), skip: true });

      async function check() {
        status.className = 'nvsetup-status';
        status.textContent = _t('setup.network.checking');
        const nm = window.NovaByteSystem?.hardware?.network;
        if (nm && typeof nm.getStatus === 'function') {
          try {
            const s = await nm.getStatus();
            if (s?.connectivity === 'full') {
              status.className = 'nvsetup-status ok';
              status.textContent = _t('setup.network.connectedInternet');
            } else if (s?.connectivity === 'limited' || s?.connectivity === 'portal') {
              status.textContent = _t('setup.network.connectedNoInternet');
            } else if (/^connected/.test(String(s?.networkState || ''))) {
              status.className = 'nvsetup-status ok';
              status.textContent = _t('setup.network.connectedNetwork');
            } else {
              status.textContent = _t('setup.network.notConnected');
            }
            return;
          } catch (_) { /* fall through */ }
        }
        if (navigator.onLine) status.className = 'nvsetup-status ok';
        status.textContent = navigator.onLine ? _t('setup.network.connectedNetwork') : _t('setup.network.notConnected');
      }
      check();
    }

    // ── Step 3: Date and Region ───────────────────────────────────────────
    function stepDateAndRegion() {
      const card = createEl('nova-vstack', { className: 'nvsetup-card', gap: '14' });
      const title = createEl('h1', { className: 'nvsetup-title', textContent: _t('setup.region.title') });
      const sub = createEl('div', { className: 'nvsetup-sub', textContent: _t('setup.region.sub') });
      const regionField = createEl('nova-field', { className: 'nvsetup-layout', label: _t('setup.region.regionFormat') });
      const regionSelect = createEl('nova-select', {
        id: 'nvsetup-region',
        'aria-label': _t('setup.region.regionFormatAria'),
      });
      const regions = [...REGIONS];
      if (!regions.some(([code]) => code === pending.region)) {
        regions.push([pending.region, pending.region]);
      }
      for (const [code, label] of regions) {
        regionSelect.appendChild(createEl('option', { value: code, textContent: label }));
      }
      regionSelect.value = pending.region;
      regionSelect.addEventListener('change', () => { pending.region = regionSelect.value; });
      regionField.appendChild(regionSelect);

      const timezoneField = createEl('nova-field', { className: 'nvsetup-layout', label: _t('setup.region.timezone') });
      const timezoneSelect = createEl('nova-select', {
        id: 'nvsetup-timezone',
        'aria-label': _t('setup.region.timezone'),
      });
      const zones = [...new Set([...TIMEZONES, ...Object.values(REGION_TIMEZONES)])].sort();
      for (const timezone of zones) {
        timezoneSelect.appendChild(createEl('option', { value: timezone, textContent: timezone }));
      }
      const suggestTimezone = () => {
        const zone = REGION_TIMEZONES[pending.region];
        if (zone && !pending.timezonePicked) pending.timezone = zone;
        timezoneSelect.value = pending.timezone;
      };
      // A detected zone other than UTC is better than a guess from the region.
      if (pending.timezone === 'UTC') suggestTimezone();
      else timezoneSelect.value = pending.timezone;
      regionSelect.addEventListener('change', suggestTimezone);
      timezoneSelect.addEventListener('change', () => {
        pending.timezone = timezoneSelect.value;
        pending.timezonePicked = true;
      });
      timezoneField.appendChild(timezoneSelect);

      card.append(title, sub, regionField, timezoneField);
      body.replaceChildren(card);
      setButtons({ next: _t('setup.next') });
      title.setAttribute('tabindex', '-1');
      title.focus();
    }

    // ── Step 4: Data & privacy ────────────────────────────────────────────
    function stepPrivacy() {
      const card = createEl('nova-vstack', { className: 'nvsetup-card', gap: '14' });
      const title = createEl('h1', { className: 'nvsetup-title', textContent: _t('setup.privacy.title') });
      const sub = createEl('div', { className: 'nvsetup-sub', textContent: _t('setup.privacy.sub') });

      const note = createEl('nova-banner', { textContent: _t('setup.privacy.note') });

      const mkRow = (heading, small, value, key, onToggle) => {
        const row = createEl('nova-hstack', { className: 'nvsetup-row', gap: '10', wrap: 'nowrap' });
        const text = createEl('nova-vstack', { className: 'nvsetup-row-text', gap: '2' });
        text.append(
          createEl('b', { textContent: heading }),
          createEl('small', { textContent: small }),
        );
        const sw = createEl('nova-toggle', { checked: value, 'aria-label': heading });
        text.addEventListener('click', () => sw.click());
        sw.addEventListener('change', () => {
          pending[key] = sw.checked;
          onToggle?.(sw.checked);
        });
        row.append(text, sw);
        return row;
      };
      const guestRow = mkRow(_t('setup.privacy.guestAccess'), _t('setup.privacy.guestAccessSub'), pending.guestAccess, 'guestAccess');

      card.append(title, sub, note, guestRow);
      body.replaceChildren(card);
      setButtons({ next: _t('setup.next') });
      title.setAttribute('tabindex', '-1');
      title.focus();
    }

    // ── Step 5: Owner account ────────────────────────────────────────────
    function stepAccount() {
      const card = createEl('nova-vstack', { className: 'nvsetup-card', gap: '14' });
      const title = createEl('h1', { className: 'nvsetup-title', textContent: _t('setup.account.title') });
      const sub = createEl('div', { className: 'nvsetup-sub', textContent: _t('setup.account.sub') });

      const display = createEl('input', { className: 'nova-input nvsetup-input', type: 'text', placeholder: _t('setup.account.namePlaceholder'), autocomplete: 'name', maxLength: 64 });
      const username = createEl('input', { className: 'nova-input nvsetup-input', type: 'text', placeholder: _t('setup.account.usernamePlaceholder'), autocomplete: 'username', maxLength: 32, spellcheck: 'false' });
      const pin = createEl('input', { className: 'nova-input nvsetup-input', type: 'password', placeholder: _t('setup.account.pinPlaceholder'), inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6, autocomplete: 'new-password' });
      const pin2 = createEl('input', { className: 'nova-input nvsetup-input', type: 'password', placeholder: _t('setup.account.confirmPinPlaceholder'), inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6, autocomplete: 'new-password' });
      const pass = createEl('input', { className: 'nova-input nvsetup-input', type: 'password', placeholder: _t('setup.account.passphrasePlaceholder'), autocomplete: 'new-password' });

      const nameField = createEl('nova-field', { label: _t('setup.account.yourName') });
      nameField.appendChild(display);
      const userField = createEl('nova-field', { label: _t('setup.account.usernameLabel') });
      userField.appendChild(username);
      const credsGrid = createEl('nova-grid', { className: 'nvsetup-grid2', columns: '2', gap: '12' });
      const pinField = createEl('nova-field', { label: _t('setup.account.pin') });
      pinField.appendChild(pin);
      const pin2Field = createEl('nova-field', { label: _t('setup.account.confirmPin') });
      pin2Field.appendChild(pin2);
      credsGrid.append(pinField, pin2Field);
      const passField = createEl('nova-field', { label: _t('setup.account.passphraseLabel') });
      passField.appendChild(pass);

      const status = createEl('div', { className: 'nvsetup-status', role: 'status', 'aria-live': 'polite' });

      const validate = () => {
        pending.displayName = display.value.trim();
        pending.username = username.value.trim().toLowerCase();
        pending.pin = pin.value;
        pending.passphrase = pass.value;
        let ok = true;
        username.toggleAttribute('aria-invalid', !!pending.username && !USERNAME_RE.test(pending.username));
        if (!pending.displayName) { ok = false; }
        if (!USERNAME_RE.test(pending.username)) { ok = false; }
        if (!/^\d{4,6}$/.test(pending.pin)) { ok = false; }
        if (pending.pin !== pin2.value) { ok = false; }
        if (pending.passphrase && pending.passphrase.length < 8) { ok = false; }
        nextBtn.disabled = !ok;
        return ok;
      };
      for (const input of [display, username, pin, pin2, pass]) {
        input.addEventListener('input', () => { status.textContent = ''; validate(); });
      }

      card.append(title, sub, nameField, userField, credsGrid, passField, status);
      body.replaceChildren(card);
      setButtons({ next: _t('setup.account.createAccount'), nextDisabled: true });
      validate();
      // No explicit display.focus() here: wm.js's focusWindow already
      // auto-focuses the first input of a fresh window (with the
      // data-wm-autofocus focus-ring suppression applied).
    }

    async function createOwner(statusEl) {
      if (!manager || typeof manager.setupOwner !== 'function') {
        statusEl.textContent = _t('setup.account.sessionUnavailable');
        return false;
      }
      statusEl.textContent = _t('setup.account.creating');
      const result = await manager.setupOwner({
        displayName: pending.displayName,
        username: pending.username,
        pin: pending.pin,
        passphrase: pending.passphrase || undefined,
        avatar: String(pending.displayName).charAt(0).toUpperCase(),
      });
      if (result.ok) return true;
      statusEl.textContent = result.message || _t('setup.account.setupFailed');
      nextBtn.disabled = false;
      return false;
    }

    // ── Step 6: Appearance ────────────────────────────────────────────────
    function stepAppearance() {
      const card = createEl('nova-vstack', { className: 'nvsetup-card', gap: '14' });
      const title = createEl('h1', { className: 'nvsetup-title', textContent: _t('setup.appearance.title') });
      const sub = createEl('div', { className: 'nvsetup-sub', textContent: _t('setup.appearance.sub') });

      const themeLabel = createEl('div', { className: 'nvsetup-label', textContent: _t('setup.appearance.theme') });
      const themeRows = createEl('nova-grid', { className: 'nvsetup-theme-options', columns: '2', gap: '12' });
      for (const theme of THEMES) {
        const btn = createEl('nova-button', { className: 'nvsetup-theme', 'aria-pressed': String(pending.theme === theme.id), textContent: theme.label });
        btn.addEventListener('click', () => {
          pending.theme = theme.id;
          OS.settings.set('theme', theme.id);
          for (const other of themeRows.children) other.setAttribute('aria-pressed', 'false');
          btn.setAttribute('aria-pressed', 'true');
        });
        themeRows.appendChild(btn);
      }

      const accentLabel = createEl('div', { className: 'nvsetup-label', textContent: _t('setup.appearance.accent') });
      // The colour is the choice: a kit swatch picker, large for the
      // full-screen wizard, centred under its label like the theme grid.
      const swatches = createEl('nova-swatch-picker', {
        size: 'large',
        justify: 'center',
        'aria-label': _t('setup.appearance.accentAria'),
      }, ACCENTS.map(accent => createEl('nova-swatch', { value: accent, checked: accent === pending.accent })));
      swatches.addEventListener('change', () => {
        pending.accent = swatches.value;
        OS.settings.set('accentColor', pending.accent);
      });

      card.append(title, sub, themeLabel, themeRows, accentLabel, swatches);
      body.replaceChildren(card);
      setButtons({ next: _t('setup.next') });
      title.setAttribute('tabindex', '-1');
      title.focus();
    }

    // ── Step 7: All set ───────────────────────────────────────────────────
    function stepDone() {
      const card = createEl('nova-vstack', { className: 'nvsetup-done', gap: '12', align: 'center' });
      const big = createEl('div', { className: 'nvsetup-big', textContent: '\u2705', 'aria-hidden': 'true' });
      const title = createEl('h1', { className: 'nvsetup-title', textContent: _t('setup.done.title') });
      const sub = createEl('div', { className: 'nvsetup-sub', textContent: _t('setup.done.sub', {
        name: pending.displayName || 'owner',
        username: pending.username || 'owner',
      }) });
      card.append(big, title, sub);
      body.replaceChildren(card);
      setButtons({ next: _t('setup.done.finish'), skip: false, back: false });
      title.setAttribute('tabindex', '-1');
      title.focus();
    }

    async function finish() {
      // Preferences are applied AFTER the account mount: the owner's hive
      // is the mounted settings store by now, so these writes land in the
      // owner's own registry rather than the machine store.
      try {
        OS.settings.set('theme', pending.theme);
        OS.settings.set('accentColor', pending.accent);
        OS.settings.set('keyboardLayout', pending.keyboardLayout);
        OS.settings.set('region', pending.region);
        OS.settings.set('timezone', pending.timezone);
        OS.settings.set('language', pending.language);
        OS.settings.set('doNotDisturb', false);
      } catch (err) {
        console.warn('[NovaByteSetup] Preference apply failed:', err);
      }
      // Guest access is a machine policy — admin route, best effort.
      // PUT /admin/policies takes the patch DIRECTLY as the JSON body
      // (same contract as the Users app's policies.set); wrapping it in
      // a { policies: ... } envelope is rejected by setPolicies as an
      // unknown 'policies' key — 400 INVALID_POLICY.
      try {
        if (manager && typeof manager.authFetch === 'function' && manager.isAdmin?.()) {
          await manager.authFetch('/api/auth/admin/policies', {
            method: 'PUT',
            body: { guestAccess: pending.guestAccess === true },
          });
        }
      } catch (err) {
        console.warn('[NovaByteSetup] Guest-access policy apply failed:', err);
      }
      try {
        EventLog?.log?.({ app: 'NovaByte Setup', category: 'system', severity: 'info', message: 'First-boot setup complete', data: { username: pending.username } });
      } catch (_) { }

      // Close the wizard window — the desktop mounted by setupOwner is the
      // surface that remains. WM.closeWindow no-ops safely if the window is
      // already gone (e.g. the user closed it themselves mid-finish).
      try {
        if (typeof WM !== 'undefined' && typeof WM.closeWindow === 'function') {
          WM.closeWindow(state.id);
        }
      } catch (_) { }
    }

    // ── Completed state (launched after setup already ran) ────────────────
    async function renderCompleted() {
      root.replaceChildren();
      const wrap = createEl('nova-scroll', { className: 'nvsetup-body', axis: 'vertical', padding: '20px 40px 28px', expand: true });
      const card = createEl('nova-vstack', { className: 'nvsetup-done', gap: '12', align: 'center' });
      card.append(
        Object.assign(createEl('div', { className: 'nvsetup-big', textContent: '\uD83D\uDD27', 'aria-hidden': 'true' })),
        Object.assign(createEl('h1', { className: 'nvsetup-title', textContent: _t('setup.completed.title') })),
        Object.assign(createEl('div', { className: 'nvsetup-sub', textContent: _t('setup.completed.sub') })),
      );
      wrap.appendChild(card);
      root.appendChild(wrap);
      const bar = createEl('nova-hstack', { className: 'nvsetup-bottom', gap: '10', align: 'center', justify: 'flex-end', wrap: 'nowrap' });
      const close = createEl('nova-button', { variant: 'primary', textContent: _t('setup.completed.close'), 'aria-label': _t('setup.completed.closeAria') });
      close.addEventListener('click', () => {
        if (typeof WM !== 'undefined' && typeof WM.closeWindow === 'function') WM.closeWindow(state.id);
      });
      bar.appendChild(close);
      root.appendChild(bar);
    }

    // ── Step driver ───────────────────────────────────────────────────────
    const steps = [stepWelcome, stepNetwork, stepDateAndRegion, stepPrivacy, stepAccount, stepAppearance, stepDone];

    async function goTo(next) {
      if (next === step) return;
      if (next > step && step === 4) {
        // Leaving the account step: create the owner first.
        const statusEl = body.querySelector('.nvsetup-status');
        if (statusEl && !(await createOwner(statusEl))) return;
      }
      if (next === 6) {
        // Entering the final step: the mount sequence has already run
        // (setupOwner awaited it); nothing else to do here.
      }
      step = Math.min(Math.max(next, 0), LAST_STEP);
      renderDots();
      steps[step]();
    }

    nextBtn.addEventListener('click', () => {
      if (step === LAST_STEP) { nextBtn.disabled = true; finish(); return; }
      goTo(step + 1);
    });
    backBtn.addEventListener('click', () => { goTo(step - 1); });
    skipBtn.addEventListener('click', () => {
      if (step === 1) { pending.networkSkipped = true; goTo(step + 1); }
    });

    content.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.defaultPrevented && !nextBtn.disabled && step !== 3) { e.preventDefault(); nextBtn.click(); }
    });

    // ── Entry decision: wizard or completed state ───────────────────────
    if (!multiUser || !manager) {
      renderCompleted();
      return;
    }
    try {
      const accounts = await manager.listAccounts();
      const hasAccounts = Array.isArray(accounts?.users) && accounts.users.length > 0;
      if (hasAccounts) { renderCompleted(); return; }
    } catch (_) { /* fall through to the wizard — the picker will re-gate */ }

    renderDots();
    stepWelcome();

    // Live re-localisation: when the language changes on the Welcome step
    // (the only step that hosts the picker), re-render the current step and
    // the shared chrome so the wizard itself switches language instantly.
    try {
      OS.events?.on?.('languageChanged', () => {
        if (!content.isConnected) return;
        if (step === 0) {
          renderDots();
          steps[step]();
        }
        backBtn.textContent = _t('setup.back');
        backBtn.setAttribute('aria-label', _t('setup.backAria'));
        skipBtn.textContent = _t('setup.skip');
        skipBtn.setAttribute('aria-label', _t('setup.skipAria'));
        dots.setAttribute('aria-label', _t('setup.progressAria'));
      });
    } catch (_) { /* event bus unavailable (tests) */ }
  },
});
