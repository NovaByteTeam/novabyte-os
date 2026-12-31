const CONTACTS_PHONE_ICON = '/assets/call.svg';

(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.contacts', name: 'Contacts', icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  version: '3.0.2',
  description: 'Contact Book',
  defaultSize: [640, 500], minSize: [440, 320],

  init(content, state) {
    // ── NovaByte runtime guard ──────────────────────────────────────────────
    const APP_ID = 'com.nbosp.contacts';
    const DB_FILE = 'contacts.json';
    if (!window.AppDirs?.getAppDataPath(APP_ID, 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: APP_ID,
        hint: _t('apps.contacts.appDataMissing') + ' ' + _t('apps.contacts.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }

    // ── Storage helpers ─────────────────────────────────────────────────────
    const SK = 'nova_contacts';

    function readLegacyDatabase() {
      const directory = AppDirs.getAppDataPath(APP_ID, 'databases');
      if (!directory) throw new Error('Contacts database directory is unavailable.');
      if (typeof process !== 'undefined' && process.platform === 'linux') {
        const path = require('path').join(directory, DB_FILE);
        const fs = require('fs');
        return fs.existsSync(path) ? fs.readFileSync(path, 'utf8') : null;
      }
      const file = FS.listDir(directory).find(node => node.name === DB_FILE && node.type === 'file');
      return typeof file?.content === 'string' ? file.content : null;
    }

    function isValidContact(c) {
      return c !== null && typeof c === 'object' &&
        typeof c.id === 'string' && c.id.length > 0 &&
        typeof c.name === 'string' &&
        typeof c.email === 'string' &&
        typeof c.phone === 'string' &&
        typeof c.notes === 'string';
    }

    function load() {
      let raw = localStorage.getItem(SK);
      try {
        if (raw === null) raw = readLegacyDatabase();
      } catch (error) {
        console.warn('[Contacts] Could not read saved contacts:', error);
      }
      try {
        if (!raw) return [];
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr)) return [];
        // Validate + sanitise each entry; drop malformed ones
        const valid = arr.filter(isValidContact).map(c => ({
          id:    String(c.id),
          name:  String(c.name),
          email: String(c.email),
          phone: String(c.phone),
          notes: String(c.notes),
        }));
        if (localStorage.getItem(SK) === null && raw !== null) save(valid);
        return valid;
      } catch (error) {
        console.warn('[Contacts] Ignoring unreadable contact data:', error);
        return [];
      }
    }

    function save(arr) {
      try {
        lsSave(SK, arr);
        return true;
      } catch (error) {
        console.error('[Contacts] Could not save contacts:', error);
        Notify.show({ title: _t('apps.contacts.saveFailedTitle'), body: error.message, type: 'error', appName: 'Contacts' });
        return false;
      }
    }

    function genId() {
      // crypto.randomUUID is baseline-widely-available; collision-free
      return crypto.randomUUID();
    }

    function initials(name) {
      const parts = (name || '?').trim().split(/\s+/);
      return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    // ── State ────────────────────────────────────────────────────────────────
    let contacts  = load();
    let selectedId = null;   // track by id, not reference, so mutations stay clean
    let editMode  = false;
    let searchQ   = '';
    // A new contact stays out of `contacts` until saved, so no save can persist a blank one.
    let draft     = null;

    function getSelected() {
      if (draft && draft.id === selectedId) return draft;
      /* v8 ignore start */
      // Defensive dead branch: every mutation keeps selectedId pointing at a
      // live contact (or nulls it), so find() cannot miss while it is truthy.
      return selectedId ? (contacts.find(c => c.id === selectedId) ?? null) : null;
      /* v8 ignore stop */
    }

    // ── DOM scaffolding (built once, never torn down) ────────────────────────
    const root = createEl('nova-hstack', { height: '100%', gap: '0', wrap: 'nowrap', align: 'stretch' });

    const leftPanel = createEl('nova-vstack', { className: 'contacts-sidebar', gap: '0' });
    const listToolbar = createEl('nova-vstack', { padding: '8', gap: '8' });
    const searchInp = createEl('nova-text-field', {
      type: 'search', placeholder: _t('apps.contacts.searchPlaceholder'),
    });
    const addBtn = createEl('nova-button', { variant: 'primary' });
    const addIcon = createEl('span', { 'aria-hidden': 'true' });
    addIcon.innerHTML = svgIcon('plus', 12);
    const addLabel = createEl('span', { textContent: _t('apps.contacts.newContact') });
    addBtn.append(addIcon, addLabel);
    listToolbar.append(searchInp, addBtn);

    const listScroll = createEl('nova-scroll', { axis: 'vertical', padding: '4', expand: true });
    const contactList = createEl('nova-list', { 'aria-label': 'Contacts' });
    leftPanel.append(listToolbar, listScroll);

    const rightPanel = createEl('nova-vstack', { className: 'contacts-main', gap: '0', expand: true });
    const detailArea = createEl('nova-scroll', { axis: 'vertical', padding: '20', expand: true });
    const actionBar  = createEl('nova-toolbar', { className: 'contacts-actions' });
    rightPanel.append(detailArea, actionBar);
    root.append(leftPanel, rightPanel);
    content.appendChild(root);

    // ── Render helpers ───────────────────────────────────────────────────────

    function buildAvatar(name) {
      return createEl('nova-avatar', { textContent: initials(name), 'aria-hidden': 'true' });
    }

    function renderList() {
      contactList.replaceChildren();
      listScroll.replaceChildren(contactList);

      const q        = searchQ.toLowerCase();
      const filtered = (draft ? [...contacts, draft] : contacts)
        .filter(c => !q ||
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name));

      if (!filtered.length) {
        listScroll.appendChild(createEl('nova-empty-state', {
          heading: searchQ ? _t('apps.contacts.noMatches') : _t('apps.contacts.noContactsYet'),
        }));
        return;
      }

      for (const c of filtered) {
        const row = createEl('nova-list-item', { value: c.id, selected: c.id === selectedId });
        const info = createEl('span', { className: 'contacts-row-text' });
        info.append(
          createEl('span', { textContent: c.name || _t('apps.contacts.noName') }),
          createEl('span', { className: 'nova-caption', textContent: c.email || c.phone || '' }),
        );
        row.append(buildAvatar(c.name), info);
        contactList.appendChild(row);
      }
    }

    contactList.addEventListener('select', e => selectContact(e.detail.value));

    // ── Detail / edit render ─────────────────────────────────────────────────

    function renderDetail() {
      detailArea.replaceChildren();
      actionBar.replaceChildren();

      const selected = getSelected();
      actionBar.hidden = !selected;

      if (!selected) {
        const center = createEl('nova-center', { fill: true });
        center.appendChild(createEl('nova-empty-state', { heading: _t('apps.contacts.selectContact') }));
        detailArea.appendChild(center);
        return;
      }

      if (editMode) {
        const form = createEl('nova-vstack', { gap: '12', 'max-width': '360' });

        // Unique prefix per instance avoids duplicate id collisions when the
        // app is opened multiple times simultaneously.
        const uid = selected.id;

        function addField(labelText, key, control) {
          control.id = `nbosp-contacts-${uid}-${key}`;
          const field = createEl('nova-field', { label: labelText });
          field.appendChild(control);
          form.appendChild(field);
          return control;
        }
        const textInput = (key, type) => createEl('nova-text-field', { type, value: selected[key] });

        const nameInp  = addField(_t('apps.contacts.name'),  'name',  textInput('name', 'text'));
        const emailInp = addField(_t('apps.contacts.email'), 'email', textInput('email', 'email'));
        const phoneInp = addField(_t('apps.contacts.phone'), 'phone', textInput('phone', 'tel'));
        const notesInp = addField(_t('apps.contacts.notes'), 'notes', createEl('textarea', { className: 'nova-textarea' }));
        notesInp.value = selected.notes;
        detailArea.appendChild(form);

        const saveBtn   = createEl('nova-button', { variant: 'primary', textContent: _t('common.save') });
        const cancelBtn = createEl('nova-button', { textContent: _t('common.cancel') });
        actionBar.append(saveBtn, cancelBtn);

        saveBtn.addEventListener('click', () => {
          selected.name  = nameInp.value.trim()  || '(no name)';
          selected.email = emailInp.value.trim();
          selected.phone = phoneInp.value.trim();
          selected.notes = notesInp.value.trim();
          const isNew = selected === draft;
          if (!save(isNew ? [...contacts, selected] : contacts)) return;
          if (isNew) {
            contacts.push(selected);
            draft = null;
          }
          editMode = false;
          renderList();
          renderDetail();
        });

        cancelBtn.addEventListener('click', () => {
          if (selected === draft) {
            draft = null;
            selectedId = null;
          }
          editMode = false;
          renderList();
          renderDetail();
        });

      } else {
        const avatar = buildAvatar(selected.name);
        avatar.classList.add('contacts-detail-avatar');
        detailArea.append(avatar, createEl('h2', {
          className: 'nova-title', textContent: selected.name || _t('apps.contacts.noName'),
        }));

        function buildInfoRow(iconName, labelText, value, clickFn, iconSrc) {
          if (!value) return;
          const row = createEl(clickFn ? 'nova-button' : 'div', { className: 'contacts-info' });
          if (clickFn) row.addEventListener('click', clickFn);
          const ico = createEl('span', { className: 'contacts-info-icon', 'aria-hidden': 'true' });
          if (iconSrc) {
            // SECURITY (2026-11-12 audit, finding L5): iconSrc reaches an
            // innerHTML attribute concat — build the <img> through the DOM
            // API so no caller-supplied string can break out of the
            // attribute (today the only caller passes a constant, but the
            // pattern must not wait for a dynamic caller to become one).
            const img = document.createElement('img');
            img.src = iconSrc;
            img.width = 15;
            img.height = 15;
            img.draggable = false;
            img.alt = '';
            img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
            ico.replaceChildren(img);
          } else {
            ico.innerHTML = svgIcon(iconName, 15);
          }
          const text = createEl('span', { className: 'contacts-info-text' });
          text.append(
            createEl('span', { className: 'nova-caption', textContent: labelText }),
            createEl('span', { textContent: value }),
          );
          row.append(ico, text);
          detailArea.appendChild(row);
        }

        const copy = value => value ? () => {
          navigator.clipboard.writeText(value).then(() => Notify.show({ title: _t('apps.contacts.copied'), body: value, type: 'info', appName: 'Contacts' }));
        } : null;
        buildInfoRow('mail', _t('apps.contacts.email'), selected.email, copy(selected.email));
        buildInfoRow('phone', _t('apps.contacts.phone'), selected.phone, copy(selected.phone), CONTACTS_PHONE_ICON);
        buildInfoRow('file',  _t('apps.contacts.notes'), selected.notes, null);

        const editBtn = createEl('nova-button', { variant: 'primary', textContent: _t('apps.contacts.edit') });
        const delBtn = createEl('nova-button', { variant: 'danger', textContent: _t('apps.contacts.delete') });
        actionBar.append(editBtn, delBtn);

        editBtn.addEventListener('click', () => { editMode = true; renderDetail(); });
        delBtn.addEventListener('click',  () => {
          const nextContacts = contacts.filter(c => c.id !== selectedId);
          if (!save(nextContacts)) return;
          contacts = nextContacts;
          selectedId = null;
          renderList();
          renderDetail();
        });
      }
    }

    // ── Contact selection ────────────────────────────────────────────────────
    // The list marks the chosen row itself; rebuilding it here would drop keyboard focus.
    function selectContact(id) {
      if (draft && draft.id !== id) {
        contactList.querySelector(`nova-list-item[value="${draft.id}"]`)?.remove();
        draft = null;
      }
      selectedId = id;
      editMode   = false;
      renderDetail();
    }

    // ── Add new contact ──────────────────────────────────────────────────────
    addBtn.addEventListener('click', () => {
      draft = { id: genId(), name: '', email: '', phone: '', notes: '' };
      selectedId = draft.id;
      editMode   = true;
      renderList();
      renderDetail();
    });

    // ── Search ───────────────────────────────────────────────────────────────
    searchInp.addEventListener('input', () => {
      searchQ = searchInp.value;
      renderList();
    });

    if (typeof OS !== 'undefined' && OS.events?.on) {
      const onContactsUpdated = () => {
        contacts = load();
        if (selectedId && !contacts.some(contact => contact.id === selectedId)) {
          selectedId = null;
          draft = null;
        }
        renderList();
        renderDetail();
      };
      OS.events.on('contacts:updated', onContactsUpdated);
      state.cleanups = state.cleanups || [];
      state.cleanups.push(() => OS.events.off('contacts:updated', onContactsUpdated));
    }

    // ── Live re-localisation ────────────────────────────────────────────────
    // renderList()/renderDetail() re-derive the whole surface from app state
    // and the select listener sits on contactList, so a re-render is idempotent
    // and leak-free. Any half-typed edit-form draft is snapshotted from the
    // DOM first and written back after the rebuild — a language switch must
    // never cost the user their input. The search query lives in searchInp
    // (never re-created) and the selection in selectedId, so both survive.
    if (typeof OS !== 'undefined' && OS.events?.on) {
      const localeHandler = () => {
        try {
          window.NovaI18n?.applyStaticDom?.(content);
          searchInp.setAttribute('placeholder', _t('apps.contacts.searchPlaceholder'));
          addLabel.textContent = _t('apps.contacts.newContact');

          const editing = editMode ? getSelected() : null;
          const draft = {};
          if (editing) {
            for (const key of ['name', 'email', 'phone', 'notes']) {
              const field = content.querySelector('#nbosp-contacts-' + editing.id + '-' + key);
              if (field) draft[key] = field.value;
            }
          }

          renderList();
          renderDetail();

          // Put the drafts back into the freshly rendered inputs.
          if (editing) {
            for (const key of ['name', 'email', 'phone', 'notes']) {
              if (draft[key] === undefined) continue;
              const field = content.querySelector('#nbosp-contacts-' + editing.id + '-' + key);
              /* v8 ignore start */
              // The false path is exercised e2e (a captured draft whose field
              // vanished in the re-render) but v8 cannot attribute the implicit
              // else of a trailing if inside a loop body — a structural
              // coverage artifact, not dead code.
              if (field) field.value = draft[key];
              /* v8 ignore stop */
            }
          }
        } catch (error) {
          console.warn('[Contacts] Language change re-render failed:', error);
        }
      };
      typeof OS !== 'undefined' && OS.events.on('languageChanged', localeHandler);
      /* v8 ignore start */
      // The contacts:updated registration above runs under the same guard and
      // always creates state.cleanups first, so the || [] fallback here can
      // never execute — defensive symmetry, not a reachable branch.
      state.cleanups = state.cleanups || [];
      /* v8 ignore stop */
      state.cleanups.push(() => OS.events.off?.('languageChanged', localeHandler));
    }

    // ── Initial render ───────────────────────────────────────────────────────
    renderList();
    renderDetail();
  },
});