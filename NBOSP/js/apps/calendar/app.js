;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.calendar', name: 'Calendar', icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  version: '3.0.2',
  description: 'Calendar & Scheduling',
  defaultSize: [860, 580], minSize: [600, 440],

  init(content, state) {
    // ── NovaByte runtime guard ──────────────────────────────────────────
    if (!window.AppDirs?.getAppDataPath('com.nbosp.calendar', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.calendar',
        hint: _t('apps.calendar.appDataMissing') + ' ' + _t('apps.calendar.requiresNovaByteOS'),
      }));
      content.appendChild(warn);
      return;
    }

    // ── Constants (frozen — no accidental mutation) ─────────────────────
    const STORE_KEY   = 'calendar_events_v2';
    const APP_ID      = 'com.nbosp.calendar';
    const DB_FILE     = 'events.json';
    const COLORS      = Object.freeze(['#58a6ff','#3fb950','#d29922','#f85149','#bc8cff','#ff7b72','#79c0ff','#56d364']);
    const textOnColor = color => {
      if (!/^#[\da-f]{6}$/i.test(color)) return 'var(--text-on-accent)';
      const channels = [0, 2, 4].map(i => parseInt(color.slice(i + 1, i + 3), 16) / 255);
      const luminance = channels
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
      return luminance > 0.179 ? '#000000' : '#ffffff';
    };
    const COLOR_NAMES = Object.freeze([_t('apps.calendar.colorBlue'), _t('apps.calendar.colorGreen'), _t('apps.calendar.colorYellow'), _t('apps.calendar.colorRed'), _t('apps.calendar.colorPurple'), _t('apps.calendar.colorSalmon'), _t('apps.calendar.colorSky'), _t('apps.calendar.colorLime')]);
    const VALID_VIEWS = Object.freeze(['month','week','day','agenda']);
    const DAYS_SHORT  = Object.freeze([_t('apps.calendar.daySun'), _t('apps.calendar.dayMon'), _t('apps.calendar.dayTue'), _t('apps.calendar.dayWed'), _t('apps.calendar.dayThu'), _t('apps.calendar.dayFri'), _t('apps.calendar.daySat')]);
    const DAYS_MINI   = Object.freeze([_t('apps.calendar.miniDaySun'), _t('apps.calendar.miniDayMon'), _t('apps.calendar.miniDayTue'), _t('apps.calendar.miniDayWed'), _t('apps.calendar.miniDayThu'), _t('apps.calendar.miniDayFri'), _t('apps.calendar.miniDaySat')]);

    // ── Date helpers ────────────────────────────────────────────────────
    // FIX: always derive date strings from local getters, never toISOString()
    // toISOString() returns UTC midnight, which is the previous day in UTC− zones.
    const toDateStr = d =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    // FIX: parse stored YYYY-MM-DD strings as local noon, not UTC midnight
    const parseDate = str => new Date(`${str}T12:00:00`);

    // FIX: immutable navigation — replaces mutating setMonth/setDate calls
    // which cause month-end overflow bugs (e.g. Jan 31 → setMonth(-1) → Dec 31 ✓
    // but Mar 31 → setMonth(1) → Mar 3 ✗ because Feb 31 overflows)
    const navMonth = (d, delta) => new Date(d.getFullYear(), d.getMonth() + delta, 1);
    const navWeek  = (d, delta) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta * 7);
    const navDay   = (d, delta) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);

    // ── Storage ─────────────────────────────────────────────────────────
    // Sandboxed apps use the permission-gated novaOS.calendar API, whose
    // shared source of truth is this localStorage key. AppDirs.syncKey keeps
    // the value backed up under Calendar's databases directory.
    function readLegacyDatabase() {
      const directory = AppDirs.getAppDataPath(APP_ID, 'databases');
      if (!directory) throw new Error('Calendar database directory is unavailable.');
      if (typeof process !== 'undefined' && process.platform === 'linux') {
        const path = require('path').join(directory, DB_FILE);
        const fs = require('fs');
        return fs.existsSync(path) ? fs.readFileSync(path, 'utf8') : null;
      }
      const file = FS.listDir(directory).find(node => node.name === DB_FILE && node.type === 'file');
      return typeof file?.content === 'string' ? file.content : null;
    }

    // SECURITY: sanitize every event loaded from storage to prevent CSS
    // injection via ev.color and corrupt/missing field crashes.
    function sanitizeEvent(ev) {
      if (!ev || typeof ev !== 'object') return null;
      if (typeof ev.title !== 'string' || !ev.title.trim()) return null;
      if (typeof ev.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date)) return null;
      return {
        id:        typeof ev.id === 'string' && ev.id ? ev.id : crypto.randomUUID(),
        title:     ev.title.trim(),
        date:      ev.date,
        timeStart: typeof ev.timeStart === 'string' ? ev.timeStart : '',
        timeEnd:   typeof ev.timeEnd   === 'string' ? ev.timeEnd   : '',
        desc:      typeof ev.desc      === 'string' ? ev.desc      : '',
        // SECURITY: only allow known colors — blocks CSS injection from tampered storage
        color:     COLORS.includes(ev.color) ? ev.color : COLORS[0],
      };
    }

    function loadEvents() {
      let raw = localStorage.getItem(STORE_KEY);
      try {
        if (raw === null) raw = readLegacyDatabase();
      } catch (error) {
        console.warn('[Calendar] Could not read saved events:', error);
      }
      try {
        const parsed = JSON.parse(raw ?? '[]');
        const valid = Array.isArray(parsed) ? parsed.map(sanitizeEvent).filter(Boolean) : [];
        if (localStorage.getItem(STORE_KEY) === null && raw !== null) saveEvents(valid);
        return valid;
      } catch (error) {
        console.warn('[Calendar] Ignoring unreadable event data:', error);
        return [];
      }
    }
    function saveEvents(evs) {
      try {
        lsSave(STORE_KEY, evs);
        return true;
      } catch (error) {
        console.error('[Calendar] Could not save events:', error);
        Notify?.show?.({ title: _t('apps.calendar.saveFailed'), body: error.message, type: 'error', appName: 'Calendar' });
        return false;
      }
    }

    // ── App state ───────────────────────────────────────────────────────
    let events   = loadEvents();
    let view     = 'month';
    let viewDate = new Date();

    // ── Root layout ─────────────────────────────────────────────────────
    const root = createEl('nova-hstack', { height: '100%', gap: '0', align: 'stretch', wrap: 'nowrap' });
    content.appendChild(root);

    // ── Sidebar ──────────────────────────────────────────────────────────
    const sidebar = createEl('nova-vstack', { className: 'calendar-sidebar', gap: '0' });

    const miniNav   = createEl('nova-vstack', { gap: '6', padding: '10px 12px 4px' });
    const miniHdr   = createEl('nova-hstack', { gap: '6', align: 'center', justify: 'space-between', wrap: 'nowrap' });
    const miniTitle = createEl('span', { className: 'calendar-mini-title' });
    const miniPrev  = createEl('nova-button', { 'aria-label': _t('apps.calendar.today') });
    const miniNext  = createEl('nova-button', { 'aria-label': _t('apps.calendar.today') });
    miniPrev.innerHTML = svgIcon('chevron-left', 12);
    miniNext.innerHTML = svgIcon('chevron-right', 12);
    miniHdr.append(miniPrev, miniTitle, miniNext);

    const miniGrid = createEl('div', { className: 'calendar-mini-grid' });
    DAYS_MINI.forEach(d => {
      miniGrid.appendChild(createEl('div', { className: 'calendar-mini-weekday', textContent: d }));
    });
    miniNav.append(miniHdr, miniGrid);

    const upcomingWrap  = createEl('nova-scroll', { className: 'calendar-upcoming', axis: 'vertical', padding: '8px 10px', expand: true });
    const upcomingTitle = createEl('div', { className: 'calendar-upcoming-title', textContent: _t('apps.calendar.upcoming') });
    const upcomingList  = createEl('nova-vstack', { className: 'calendar-upcoming-list' });
    upcomingWrap.append(upcomingTitle, upcomingList);

    const newEvtBtn = createEl('nova-button', { className: 'calendar-new-event', variant: 'primary' });
    newEvtBtn.innerHTML = svgIcon('plus', 12) + ' ' + _t('apps.calendar.newEvent');

    sidebar.append(miniNav, upcomingWrap, newEvtBtn);

    // ── Main panel ───────────────────────────────────────────────────────
    const main = createEl('nova-vstack', { className: 'calendar-main', gap: '0', expand: true });

    const toolbar   = createEl('nova-toolbar', { className: 'calendar-toolbar' });
    const prevBtn   = createEl('nova-button', { 'aria-label': _t('apps.calendar.today') }); prevBtn.innerHTML  = svgIcon('chevron-left', 16);
    const nextBtn   = createEl('nova-button', { 'aria-label': _t('apps.calendar.today') }); nextBtn.innerHTML  = svgIcon('chevron-right', 16);
    const todayBtn  = createEl('nova-button', { textContent: _t('apps.calendar.today') });
    const mainTitle = createEl('h3', { className: 'nova-title calendar-title' });

    const viewSeg = createEl('nova-segmented', { className: 'calendar-views', 'aria-label': 'View' });
    const VIEW_LABELS = { month: _t('apps.calendar.viewMonth'), week: _t('apps.calendar.viewWeek'), day: _t('apps.calendar.viewDay'), agenda: _t('apps.calendar.viewAgenda') };
    VALID_VIEWS.forEach(v => {
      viewSeg.appendChild(createEl('nova-segment', { value: v, 'data-view': v, textContent: VIEW_LABELS[v] }));
    });
    viewSeg.addEventListener('change', () => { view = viewSeg.value; renderMain(); updateViewBtns(); });

    toolbar.append(prevBtn, nextBtn, todayBtn, mainTitle, viewSeg);

    const contentArea = createEl('nova-scroll', { className: 'calendar-content', axis: 'vertical', expand: true });
    main.append(toolbar, contentArea);
    root.append(sidebar, main);

    // ── Mini-calendar ────────────────────────────────────────────────────
    function renderMini() {
      const y = viewDate.getFullYear(), m = viewDate.getMonth();
      miniTitle.textContent = viewDate.toLocaleDateString([], { month: 'short', year: 'numeric' });

      // O(1) per-day lookup instead of O(n) events.some() per day
      const eventDates = new Set(events.map(ev => ev.date));

      const today  = new Date();
      const todayY = today.getFullYear(), todayM = today.getMonth(), todayD = today.getDate();
      const firstDay = new Date(y, m, 1).getDay();
      const daysIn   = new Date(y, m + 1, 0).getDate();

      miniGrid.querySelectorAll('.mini-day').forEach(el => el.remove());

      const frag = document.createDocumentFragment();
      for (let i = 0; i < firstDay; i++) {
        frag.appendChild(createEl('div', { className: 'mini-day' }));
      }
      for (let d = 1; d <= daysIn; d++) {
        const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isToday = d === todayD && m === todayM && y === todayY;
        const hasDot  = eventDates.has(dateStr);
        const cell = createEl('div', {
          className: 'mini-day',
          textContent: String(d),
          style: isToday ? 'background:var(--nova-accent);color:var(--nova-on-accent);font-weight:700;' : ''
        });
        if (hasDot && !isToday) cell.style.textDecoration = 'underline';
        cell.addEventListener('click', () => {
          viewDate = new Date(y, m, d);
          view = 'day'; updateViewBtns(); renderAll();
        });
        frag.appendChild(cell);
      }
      miniGrid.appendChild(frag);
    }

    // ── Upcoming list ────────────────────────────────────────────────────
    function renderUpcoming() {
      const today = toDateStr(new Date()); // FIX: local date, not UTC
      const upcoming = events
        .filter(ev => ev.date >= today)
        .sort((a, b) => a.date.localeCompare(b.date) || a.timeStart.localeCompare(b.timeStart))
        .slice(0, 8);

      const frag = document.createDocumentFragment();
      if (!upcoming.length) {
        frag.appendChild(createEl('div', { className: 'nova-caption calendar-upcoming-empty', textContent: _t('apps.calendar.noUpcomingEvents') }));
      } else {
        upcoming.forEach(ev => {
          const item = createEl('nova-hstack', { className: 'calendar-upcoming-item', gap: '8', align: 'center', wrap: 'nowrap' });
          const bar  = createEl('div', { className: 'calendar-bar', style: `background:${ev.color};` });
          const info = createEl('nova-vstack', { className: 'calendar-upcoming-info', gap: '1' });
          info.appendChild(createEl('div', { className: 'calendar-event-title', textContent: ev.title }));
          info.appendChild(createEl('div', { className: 'nova-caption', textContent: ev.date + (ev.timeStart ? ' · ' + ev.timeStart : '') }));
          item.append(bar, info);
          item.addEventListener('click', () => openEventModal(parseDate(ev.date), ev)); // FIX: was new Date(ev.date) — UTC shift
          frag.appendChild(item);
        });
      }
      upcomingList.replaceChildren(frag); // replaceChildren: modern clear+append vs innerHTML = ''
    }

    // ── View buttons ──────────────────────────────────────────────────────
    function updateViewBtns() {
      viewSeg.value = view;
    }

    // ── Month view ───────────────────────────────────────────────────────
    function renderMonthView(y, m) {
      mainTitle.textContent = viewDate.toLocaleDateString([], { month: 'long', year: 'numeric' });
      const grid = createEl('div', { className: 'calendar-month-grid' });

      const hdrFrag = document.createDocumentFragment();
      DAYS_SHORT.forEach(day => {
        hdrFrag.appendChild(createEl('div', { className: 'calendar-weekday', textContent: day }));
      });
      grid.appendChild(hdrFrag);

      const today  = new Date();
      const todayY = today.getFullYear(), todayM = today.getMonth(), todayD = today.getDate();
      const firstDay = new Date(y, m, 1).getDay();
      const daysIn   = new Date(y, m + 1, 0).getDate();

      // O(1) per-cell lookup: group all events by date string upfront
      const byDate = Object.groupBy(events, ev => ev.date);

      const cellFrag = document.createDocumentFragment();
      for (let i = 0; i < firstDay; i++) {
        cellFrag.appendChild(createEl('div', { className: 'calendar-day calendar-day-blank' }));
      }
      for (let day = 1; day <= daysIn; day++) {
        const isToday = day === todayD && m === todayM && y === todayY;
        const dateStr  = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const dayEvs   = byDate[dateStr] ?? [];
        const cell = createEl('div', { className: 'calendar-day' + (isToday ? ' today' : '') });
        cell.appendChild(createEl('div', { className: 'calendar-day-number', textContent: String(day) }));
        dayEvs.slice(0, 3).forEach(ev => {
          // SECURITY: textContent only — never innerHTML with user data
          const label = (ev.timeStart ? ev.timeStart + ' ' : '') + ev.title;
          const evEl  = createEl('div', {
            className: 'calendar-chip', textContent: label, style: `background:${ev.color};color:${textOnColor(ev.color)};`,
          });
          evEl.addEventListener('click', e => { e.stopPropagation(); openEventModal(parseDate(dateStr), ev); });
          cell.appendChild(evEl);
        });
        cell.addEventListener('click', () => openEventModal(parseDate(dateStr), null));
        cell.addEventListener('mouseenter', () => { if (!isToday) cell.style.background = 'var(--nova-bg-elevated)'; });
        cell.addEventListener('mouseleave', () => { cell.style.background = ''; });
        cellFrag.appendChild(cell);
      }
      grid.appendChild(cellFrag);
      contentArea.replaceChildren(grid);
    }

    // ── Week view ────────────────────────────────────────────────────────
    function renderWeekView(y, m, d) {
      const dow = viewDate.getDay();
      // FIX: immutable — create a fresh Date for start of week
      const startOfWeek = new Date(y, m, d - dow);
      // FIX: Array.from with mapper (ES2015+) — cleaner than [...Array(7)].map(...)
      const days = Array.from({ length: 7 }, (_, i) =>
        new Date(startOfWeek.getFullYear(), startOfWeek.getMonth(), startOfWeek.getDate() + i)
      );

      mainTitle.textContent =
        days[0].toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' – ' +
        days[6].toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

      const today = new Date();
      const grid  = createEl('div', { className: 'calendar-week-grid' });

      // Corner + day headers
      grid.appendChild(createEl('div', { className: 'calendar-week-corner' }));
      days.forEach(dt => {
        const isToday = dt.toDateString() === today.toDateString();
        grid.appendChild(createEl('div', {
          className: 'calendar-week-day' + (isToday ? ' today' : ''),
          textContent: dt.toLocaleDateString([], { weekday: 'short', day: 'numeric' }),
        }));
      });

      // O(1) lookup
      const byDate = Object.groupBy(events, ev => ev.date);

      // FIX: All-day events row (no timeStart) — these were completely invisible before
      // because `parseInt('99') === hr` never matched any hour 0–23
      grid.appendChild(createEl('div', { className: 'calendar-week-gutter calendar-week-allday', textContent: _t('apps.calendar.allDay') }));
      days.forEach(dt => {
        // FIX: toDateStr (local) not toISOString (UTC) — prevents off-by-one in UTC− zones
        const dStr    = toDateStr(dt);
        const allDay  = (byDate[dStr] ?? []).filter(ev => !ev.timeStart);
        const cell    = createEl('div', { className: 'calendar-week-cell calendar-week-allday-cell' });
        allDay.forEach(ev => {
          const evEl = createEl('div', { className: 'calendar-chip calendar-week-chip', textContent: ev.title, style: `background:${ev.color};color:${textOnColor(ev.color)};` });
          evEl.addEventListener('click', () => openEventModal(dt, ev));
          cell.appendChild(evEl);
        });
        grid.appendChild(cell);
      });

      // Hourly rows
      for (let hr = 0; hr < 24; hr++) {
        grid.appendChild(createEl('div', {
          className: 'calendar-week-gutter',
          textContent: hr === 0 ? '12a' : hr < 12 ? hr + 'a' : hr === 12 ? '12p' : (hr - 12) + 'p',
        }));
        days.forEach(dt => {
          const dStr = toDateStr(dt); // FIX: local date string
          const cell = createEl('div', { className: 'calendar-week-cell calendar-week-hour' });
          // FIX: Number(ev.timeStart.split(':')[0]) — correct hour parse, handles '09:30' → 9
          // Old: parseInt(ev.timeStart || '99') — broke when timeStart was empty ('99' !== any hr)
          const hrEvs = (byDate[dStr] ?? []).filter(ev => ev.timeStart && Number(ev.timeStart.split(':')[0]) === hr);
          hrEvs.forEach(ev => {
            const evEl = createEl('div', { className: 'calendar-chip calendar-week-chip', textContent: ev.title, style: `background:${ev.color};color:${textOnColor(ev.color)};` });
            evEl.addEventListener('click', () => openEventModal(dt, ev));
            cell.appendChild(evEl);
          });
          grid.appendChild(cell);
        });
      }
      contentArea.replaceChildren(grid);
    }

    // ── Day view ─────────────────────────────────────────────────────────
    function renderDayView(y, m, d) {
      mainTitle.textContent = viewDate.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayEvs  = events
        .filter(ev => ev.date === dateStr)
        .sort((a, b) => a.timeStart.localeCompare(b.timeStart));

      const wrap = createEl('nova-vstack', { className: 'calendar-day-view', gap: '0' });
      if (!dayEvs.length) {
        wrap.appendChild(createEl('nova-empty-state', { heading: _t('apps.calendar.dayViewEmpty') }));
      } else {
        const list = createEl('nova-group', { className: 'calendar-day-list' });
        const frag = document.createDocumentFragment();
        dayEvs.forEach(ev => {
          const row  = createEl('nova-row', { className: 'calendar-event-row', role: 'button' });
          const bar  = createEl('div', { className: 'calendar-bar calendar-bar-tall', style: `background:${ev.color};` });
          const info = createEl('nova-vstack', { className: 'calendar-event-info', gap: '2' });
          info.appendChild(createEl('div', { className: 'calendar-event-title', textContent: ev.title }));
          if (ev.timeStart) info.appendChild(createEl('div', { className: 'nova-caption', textContent: ev.timeStart + (ev.timeEnd ? ' – ' + ev.timeEnd : '') }));
          if (ev.desc)      info.appendChild(createEl('div', { className: 'nova-caption calendar-event-desc', textContent: ev.desc }));
          row.append(bar, info);
          row.addEventListener('click', () => openEventModal(viewDate, ev));
          frag.appendChild(row);
        });
        list.appendChild(frag);
        wrap.appendChild(list);
      }
      wrap.addEventListener('click', e => { if (e.target === wrap) openEventModal(viewDate, null); });
      contentArea.replaceChildren(wrap);
    }

    // ── Agenda view ──────────────────────────────────────────────────────
    function renderAgendaView() {
      mainTitle.textContent = _t('apps.calendar.viewAgenda');
      const today  = toDateStr(new Date()); // FIX: local date
      const sorted = events
        .filter(ev => ev.date >= today)
        .sort((a, b) => a.date.localeCompare(b.date) || a.timeStart.localeCompare(b.timeStart));

      const wrap = createEl('nova-vstack', { className: 'calendar-agenda', gap: '8' });
      if (!sorted.length) {
        wrap.appendChild(createEl('nova-empty-state', { heading: _t('apps.calendar.agendaEmpty') }));
        contentArea.replaceChildren(wrap);
        return;
      }

      let lastDate = '';
      let group = null;
      sorted.forEach(ev => {
        if (ev.date !== lastDate) {
          lastDate = ev.date;
          wrap.appendChild(createEl('div', {
            className: 'calendar-agenda-date',
            textContent: parseDate(ev.date).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }),
          }));
          group = createEl('nova-group', { className: 'calendar-agenda-group' });
          wrap.appendChild(group);
        }
        const row  = createEl('nova-row', { className: 'calendar-event-row', role: 'button' });
        const bar  = createEl('div', { className: 'calendar-bar', style: `background:${ev.color};` });
        const info = createEl('nova-vstack', { className: 'calendar-event-info', gap: '1' });
        info.appendChild(createEl('div', { className: 'calendar-event-title', textContent: ev.title }));
        if (ev.timeStart) info.appendChild(createEl('div', { className: 'nova-caption', textContent: ev.timeStart + (ev.timeEnd ? ' – ' + ev.timeEnd : '') }));
        row.append(bar, info);
        row.addEventListener('click', () => openEventModal(parseDate(ev.date), ev)); // FIX: parseDate not new Date(ev.date)
        group.appendChild(row);
      });
      contentArea.replaceChildren(wrap);
    }

    // ── renderMain dispatcher ────────────────────────────────────────────
    function renderMain() {
      const y = viewDate.getFullYear(), m = viewDate.getMonth(), d = viewDate.getDate();
      if      (view === 'month')  renderMonthView(y, m);
      else if (view === 'week')   renderWeekView(y, m, d);
      else if (view === 'day')    renderDayView(y, m, d);
      else if (view === 'agenda') renderAgendaView();
    }

    // ── Event modal ──────────────────────────────────────────────────────
    function openEventModal(date, existing) {
      const isEdit = existing != null;

      // AbortController: all listeners attached with { signal } are torn down
      // in one call when the modal closes — no manual removeEventListener bookkeeping
      const ac    = new AbortController();
      const sig   = ac.signal;
      const close = () => { ac.abort(); modal.remove(); };
      const modal = createEl('nova-modal', { heading: isEdit ? _t('apps.calendar.editEvent') : _t('apps.calendar.newEvent') });
      modal.addEventListener('close', close, { signal: sig });

      // FIX: unique per-modal IDs prevent collisions if runtime ever mounts 2+ instances
      const uid = crypto.randomUUID().slice(0, 8);

      function field(labelText, inputId, el) {
        const wrap = createEl('nova-field', { label: labelText });
        if (inputId) el.id = inputId; // Accessibility: label → input association
        wrap.appendChild(el);
        return wrap;
      }

      const titleInp = createEl('nova-text-field', { placeholder: _t('apps.calendar.titlePlaceholder'), value: existing?.title ?? '', id: `evt-t-${uid}` });
      modal.appendChild(field(_t('apps.calendar.titleLabel'), `evt-t-${uid}`, titleInp));

      // FIX: toDateStr(date) — safe local date string even if `date` came from parseDate()
      const safeDate = (date instanceof Date && !isNaN(date)) ? toDateStr(date) : toDateStr(new Date());
      const dateInp  = createEl('nova-text-field', { type: 'date', value: safeDate, id: `evt-d-${uid}` });
      modal.appendChild(field(_t('apps.calendar.dateLabel'), `evt-d-${uid}`, dateInp));

      const timeStartInp = createEl('nova-text-field', { type: 'time', value: existing?.timeStart ?? '', id: `evt-ts-${uid}` });
      const timeEndInp   = createEl('nova-text-field', { type: 'time', value: existing?.timeEnd ?? '', id: `evt-te-${uid}` });
      const timeRow = createEl('nova-hstack', { className: 'calendar-time-row', gap: '8', wrap: 'nowrap', align: 'start' });
      timeRow.append(field(_t('apps.calendar.startLabel'), `evt-ts-${uid}`, timeStartInp), field(_t('apps.calendar.endLabel'), `evt-te-${uid}`, timeEndInp));
      modal.appendChild(timeRow);

      const descInp = createEl('textarea', { className: 'nova-textarea', id: `evt-dc-${uid}`, placeholder: _t('apps.calendar.descPlaceholder') });
      descInp.value = existing?.desc ?? '';
      modal.appendChild(field(_t('apps.calendar.descLabel'), `evt-dc-${uid}`, descInp));

      // Color picker
      const colorWrap = createEl('nova-vstack', { className: 'calendar-colors', gap: '6' });
      colorWrap.appendChild(createEl('div', { className: 'calendar-colors-label', textContent: _t('apps.calendar.colorLabel') }));
      const colorRow = createEl('nova-hstack', { gap: '6' });
      // SECURITY: validate color from existing event against known COLORS
      let selectedColor = (existing?.color && COLORS.includes(existing.color)) ? existing.color : COLORS[0];
      const colorBtns = COLORS.map((c, i) => {
        const cb = createEl('button', {
          className: 'calendar-swatch' + (c === selectedColor ? ' on' : ''),
          title: COLOR_NAMES[i],
          style: `background:${c};`,
        });
        cb.setAttribute('aria-label', COLOR_NAMES[i]);
        cb.addEventListener('click', () => {
          selectedColor = c;
          colorBtns.forEach((b, j) => b.classList.toggle('on', COLORS[j] === c));
        }, { signal: sig });
        colorRow.appendChild(cb);
        return cb;
      });
      colorWrap.appendChild(colorRow);
      modal.appendChild(colorWrap);

      // Save handler — shared between button click and Enter key
      async function handleSave() {
        const t = titleInp.value.trim();
        if (!t) { titleInp.focus(); return; }
        // FIX: validate date before saving — original allowed empty string date
        const dateVal = dateInp.value;
        if (!dateVal || !/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) { dateInp.focus(); return; }

        let nextEvents;
        if (isEdit) {
          const idx = events.findIndex(ev => ev.id === existing.id);
          if (idx === -1) return;
          // structuredClone for clean immutable update — no Object.assign mutation
          nextEvents = [...events];
          nextEvents[idx] = structuredClone({
            ...events[idx],
            title: t, date: dateVal,
            timeStart: timeStartInp.value, timeEnd: timeEndInp.value,
            desc: descInp.value.trim(), color: selectedColor,
          });
        } else {
          nextEvents = [...events, {
            id:        crypto.randomUUID(),   // FIX: UUID not Date.now() — no collision risk
            title:     t,
            date:      dateVal,
            timeStart: timeStartInp.value,
            timeEnd:   timeEndInp.value,
            desc:      descInp.value.trim(),
            color:     selectedColor,
          }];
        }
        if (!saveEvents(nextEvents)) return;
        events = nextEvents;
        close();
        renderAll();
        Notify?.show?.({ title: isEdit ? _t('apps.calendar.eventUpdated') : _t('apps.calendar.eventAdded'), body: t, type: 'success', appName: 'Calendar' });
      }

      // Keyboard: Enter in title submits
      titleInp.addEventListener('keydown', e => { if (e.key === 'Enter') handleSave(); }, { signal: sig });

      // Actions row
      const actions  = createEl('nova-hstack', { className: 'calendar-modal-actions', gap: '8', wrap: 'nowrap' });
      const saveBtn  = createEl('nova-button', { variant: 'primary', textContent: isEdit ? _t('apps.calendar.saveChanges') : _t('apps.calendar.addEvent') });
      const cancelBtn = createEl('nova-button', { textContent: _t('common.cancel') });
      saveBtn.addEventListener('click',   handleSave, { signal: sig });
      cancelBtn.addEventListener('click', close,      { signal: sig });

      if (isEdit) {
        const delBtn = createEl('nova-button', { variant: 'danger', textContent: _t('apps.calendar.delete') });
        delBtn.addEventListener('click', () => {
          const nextEvents = events.filter(ev => ev.id !== existing.id);
          if (!saveEvents(nextEvents)) return;
          events = nextEvents;
          close(); renderAll();
        }, { signal: sig });
        actions.appendChild(delBtn);
      }
      actions.append(createEl('nova-spacer'), cancelBtn, saveBtn);
      modal.appendChild(actions);
      content.appendChild(modal);
      modal.open = true;

      // FIX: requestAnimationFrame instead of setTimeout(..., 50) — no magic delay,
      // fires reliably after paint when the element is actually in the DOM
      requestAnimationFrame(() => titleInp.focus());
    }

    // ── Navigation handlers ──────────────────────────────────────────────
    prevBtn.addEventListener('click', () => {
      // FIX: assign new Date — never mutate viewDate in place
      if      (view === 'month') viewDate = navMonth(viewDate, -1);
      else if (view === 'week')  viewDate = navWeek(viewDate, -1);
      else                       viewDate = navDay(viewDate, -1);
      renderAll();
    });
    nextBtn.addEventListener('click', () => {
      if      (view === 'month') viewDate = navMonth(viewDate, 1);
      else if (view === 'week')  viewDate = navWeek(viewDate, 1);
      else                       viewDate = navDay(viewDate, 1);
      renderAll();
    });
    todayBtn.addEventListener('click',  () => { viewDate = new Date(); renderAll(); });
    miniPrev.addEventListener('click',  () => { viewDate = navMonth(viewDate, -1); renderAll(); });
    miniNext.addEventListener('click',  () => { viewDate = navMonth(viewDate,  1); renderAll(); });
    newEvtBtn.addEventListener('click', () => openEventModal(new Date(), null));

    function renderAll() { renderMini(); renderMain(); renderUpcoming(); updateViewBtns(); }
    if (typeof OS !== 'undefined' && OS.events?.on) {
      const onCalendarUpdated = () => {
        events = loadEvents();
        renderAll();
      };
      OS.events.on('calendar:updated', onCalendarUpdated);
      state.cleanups = state.cleanups || [];
      state.cleanups.push(() => OS.events.off('calendar:updated', onCalendarUpdated));
    }

    // Live language switching — the whole surface re-renders from renderAll(),
    // so one guarded listener is enough (wired only once per host page).
    if (typeof OS !== 'undefined' && OS.events?.on && !window.__calendarLocaleWired) {
      window.__calendarLocaleWired = true;
      OS.events.on('languageChanged', () => {
        try {
          window.NovaI18n?.applyStaticDom?.(document);
          renderAll();
        } catch (e) {
          console.warn('[Calendar] Language change re-render failed:', e);
        }
      });
    }
    renderAll();
  }
});