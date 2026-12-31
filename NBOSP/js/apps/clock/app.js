;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.clock',
  name: 'Clock',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Alarm · Clock · Timer · Stopwatch',
  defaultSize: [400, 600],
  minSize: [340, 480],

  init(content, state) {
    if (!window.AppDirs?.getAppDataPath('com.nbosp.clock', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.clock',
        hint: _t('apps.clock.appDataMissing') + ' ' + _t('apps.clock.requiresNovaByteOS'),
      }));
      content.appendChild(warn);
      return;
    }

    const SK = 'nbosp_clock_v1';

    // The alarm database lives in the NovaByte Registry
    // (HKNA/com.nbosp.clock/alarms); the localStorage key is adopted once +
    // kept as the fail-soft fallback. The background clock service reads
    // the same registry path, so alarms keep working app-free.
    function loadDb() {
      try {
        if (typeof window !== 'undefined' && window.NovaAppConfig) {
          const fromRegistry = window.NovaAppConfig.get('com.nbosp.clock', 'alarms', { legacyKey: SK, fallback: null });
          return fromRegistry && typeof fromRegistry === 'object' && !Array.isArray(fromRegistry) ? fromRegistry : {};
        }
        return JSON.parse(localStorage.getItem(SK) || '{}');
      } catch {
        return {};
      }
    }

    function saveDb() {
      try {
        if (typeof window !== 'undefined' && window.NovaAppConfig) {
          window.NovaAppConfig.set('com.nbosp.clock', 'alarms', db, { legacyKey: SK });
        } else {
          localStorage.setItem(SK, JSON.stringify(db));
        }
      } catch {}
    }

    const TIME_RE = /^\d{2}:\d{2}$/;

    function sanitiseAlarm(al) {
      return {
        id: typeof al?.id === 'string' ? al.id : Date.now().toString(36),
        time: typeof al?.time === 'string' ? al.time : '07:00',
        label: typeof al?.label === 'string' ? al.label : '',
        days: Array.isArray(al?.days)
          ? al.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
          : [],
        enabled: al?.enabled !== false,
      };
    }

    const db = loadDb();
    if (!Array.isArray(db.alarms)) db.alarms = [];
    db.alarms = db.alarms.map(sanitiseAlarm).filter(al => TIME_RE.test(al.time));

    function pad(n) { return String(Math.floor(n)).padStart(2, '0'); }

    // The user's 12/24h preference (Settings → clockFormat; default '12h').
    // Fully guarded so the app still renders when OS/settings are absent
    // (e.g. the app-test harness), matching the background service's reader.
    function use24h() {
      try {
        return typeof OS !== 'undefined' && OS?.settings?.get?.('clockFormat') === '24h';
      } catch { return false; }
    }

    const clockSvc = window.__NBOSP_BG?.clock;

    function syncClockState() {
      const s = clockSvc?.state;
      if (!s) {
        return {
          timer: { running: false, done: false, presetMs: 0, remainingMs: 0, endAt: 0 },
          stopwatch: { running: false, elapsedMs: 0, startedAt: 0, laps: [] },
        };
      }
      return {
        timer: { ...s.timer },
        stopwatch: {
          ...s.stopwatch,
          laps: Array.isArray(s.stopwatch?.laps) ? s.stopwatch.laps.slice() : [],
        },
      };
    }

    // Reuse one context.
    let _actx = null;
    function getAudioContext() {
      if (!_actx || _actx.state === 'closed') {
        _actx = new (window.AudioContext || window.webkitAudioContext)();
      }
      return _actx;
    }

    // Lets us cancel the queued tones.
    function beep(freq, dur) {
      const ids = [];
      function _beep(f, d, delayMs) {
        const id = setTimeout(() => {
          try {
            const actx = getAudioContext();
            const osc = actx.createOscillator();
            const gn = actx.createGain();
            osc.type = 'sine';
            osc.frequency.value = f || 880;
            gn.gain.setValueAtTime(0.3, actx.currentTime);
            gn.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + (d || 1.2));
            osc.connect(gn);
            gn.connect(actx.destination);
            osc.start();
            osc.stop(actx.currentTime + (d || 1.2));
          } catch {}
        }, delayMs);
        ids.push(id);
      }
      _beep(freq, dur, 0);
      _beep(1047, 0.8, 400);
      _beep(1319, 1.2, 800);
      return () => ids.forEach(clearTimeout);
    }

    // Keep cleanup around for teardown.
    let _cancelBeep = null;
    function fireAlarmBeep() {
      _cancelBeep?.();
      _cancelBeep = beep(880, 0.8);
    }

    const root = createEl('nova-vstack', { className: 'nbc-root', height: '100%', gap: '0' });
    content.appendChild(root);

    const TABS = ['alarm', 'clock', 'timer', 'stopwatch'];
    const LABELS = { alarm: _t('apps.clock.tabAlarm'), clock: _t('apps.clock.tabClock'), timer: _t('apps.clock.tabTimer'), stopwatch: _t('apps.clock.tabStopwatch') };
    let activeTab = 'clock';

    const tabBar = createEl('nova-toolbar', { className: 'nbc-tabbar' });
    const tabs   = createEl('nova-tabs');
    const body   = createEl('nova-vstack', { className: 'nbc-body', expand: true });
    root.append(tabBar, body);

    const clockSec = createEl('nova-vstack', { className: 'nbc-section', align: 'center', 'padding-block': '28 16', 'padding-inline': '16', gap: '0' });
    const alarmSec = createEl('nova-vstack', { className: 'nbc-section', gap: '0' });
    const timerSec = createEl('nova-vstack', { className: 'nbc-section', align: 'center', justify: 'center', padding: '20', gap: '18' });
    const swSec    = createEl('nova-vstack', { className: 'nbc-section', align: 'center', 'padding-block': '28 0', gap: '16' });

    const sections = { clock: clockSec, alarm: alarmSec, timer: timerSec, stopwatch: swSec };
    body.append(clockSec, alarmSec, timerSec, swSec);

    const tabEls = {};
    TABS.forEach(t => {
      const el = createEl('nova-tab', { value: t, textContent: LABELS[t] });
      el.addEventListener('click', () => switchTab(t));
      tabs.appendChild(el);
      tabEls[t] = el;
    });
    tabBar.appendChild(tabs);

    function switchTab(t) {
      activeTab = t;
      for (const id of TABS) {
        sections[id].classList.toggle('active', id === t);
        tabEls[id].toggleAttribute('selected', id === t);
      }
    }
    switchTab(activeTab);


    const NS_SVG = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS_SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 200 200');
    svg.setAttribute('class', 'nbc-clock-face');

    const tickMarkup = Array.from({ length: 60 }, (_, i) => {
      const angle = (i * 6 - 90) * Math.PI / 180;
      const major = i % 5 === 0;
      const r1 = major ? 76 : 83;
      const r2 = 91;
      const x1 = (100 + r1 * Math.cos(angle)).toFixed(3);
      const y1 = (100 + r1 * Math.sin(angle)).toFixed(3);
      const x2 = (100 + r2 * Math.cos(angle)).toFixed(3);
      const y2 = (100 + r2 * Math.sin(angle)).toFixed(3);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--nova-text-muted)" stroke-width="${major ? 2 : 1}" opacity="${major ? 0.9 : 0.35}"/>`;
    }).join('');

    svg.innerHTML =
      '<circle cx="100" cy="100" r="96" fill="none" stroke="var(--nova-border-subtle)" stroke-width="1.5"/>' +
      '<circle cx="100" cy="100" r="95" fill="var(--nova-bg-elevated)"/>' +
      tickMarkup +
      '<line id="nbc-hr" x1="100" y1="100" x2="100" y2="47" stroke="var(--nova-text)" stroke-width="5.5" stroke-linecap="round"/>' +
      '<line id="nbc-mn" x1="100" y1="100" x2="100" y2="24" stroke="var(--nova-text)" stroke-width="3" stroke-linecap="round"/>' +
      '<line id="nbc-sc" x1="100" y1="114" x2="100" y2="18" stroke="var(--nova-accent)" stroke-width="1.5" stroke-linecap="round"/>' +
      '<circle cx="100" cy="100" r="5" fill="var(--nova-accent)"/>' +
      '<circle cx="100" cy="100" r="2" fill="var(--nova-bg-elevated)"/>';

    // Hand refs live once; no need to query again.
    const hrHand = svg.querySelector('#nbc-hr');
    const mnHand = svg.querySelector('#nbc-mn');
    const scHand = svg.querySelector('#nbc-sc');

    const digitalEl = createEl('div', { className: 'nbc-digital' });
    const dateEl    = createEl('div', { className: 'nbc-date' });
    clockSec.append(svg, digitalEl, dateEl);

    let _lastClockSec = -1;
    let _lastAlarmMinute = '';

    function tickClock() {
      const now = new Date();
      const sec = now.getSeconds();
      const ms  = now.getMilliseconds();

      const h = (now.getHours() % 12) + now.getMinutes() / 60 + sec / 3600;
      const m = now.getMinutes() + sec / 60;
      const s = sec + ms / 1000;
      hrHand.setAttribute('transform', `rotate(${(h * 30).toFixed(2)} 100 100)`);
      mnHand.setAttribute('transform', `rotate(${(m * 6).toFixed(2)} 100 100)`);
      scHand.setAttribute('transform', `rotate(${(s * 6).toFixed(2)} 100 100)`);

      if (sec !== _lastClockSec) {
        _lastClockSec = sec;
        // Bugfix: the digital face used the locale-default 12/24h rendering,
        // ignoring the user's explicit clockFormat preference. Pass hour12
        // from the setting (re-read each second so a live change applies).
        const use24 = use24h();
        digitalEl.textContent = now.toLocaleTimeString([], {
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: !use24,
        });
        dateEl.textContent = now.toLocaleDateString([], {
          weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
        });

        if (sec === 0 && ms < 300) {
          const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
          if (timeStr !== _lastAlarmMinute) {
            _lastAlarmMinute = timeStr;
            const dow = now.getDay();
            let didDisable = false;
            for (const al of db.alarms) {
              if (!al.enabled || al.time !== timeStr) continue;
              if (al.days.length > 0 && !al.days.includes(dow)) continue;
              fireAlarmBeep();
              if (al.days.length === 0) { al.enabled = false; didDisable = true; }
            }
            if (didDisable) { saveDb(); renderAlarms(); }
          }
        }
      }
    }

    const clockInt = setInterval(tickClock, 250);
    state.cleanups?.push(() => clearInterval(clockInt));
    tickClock();


    const alarmHdr = createEl('nova-toolbar');
    alarmHdr.appendChild(createEl('span', { className: 'nova-title', textContent: _t('apps.clock.alarms') }));

    const addAlarmBtn = createEl('nova-button', { variant: 'primary' });
    addAlarmBtn.innerHTML = svgIcon('plus', 13) + ' ' + _t('apps.clock.add');
    alarmHdr.append(createEl('nova-spacer'), addAlarmBtn);
    alarmSec.appendChild(alarmHdr);

    const alarmList = createEl('nova-scroll', { axis: 'vertical', expand: true, padding: '12' });
    alarmSec.appendChild(alarmList);

    const DOW      = [_t('apps.clock.dayInitialSun'), _t('apps.clock.dayInitialMon'), _t('apps.clock.dayInitialTue'), _t('apps.clock.dayInitialWed'), _t('apps.clock.dayInitialThu'), _t('apps.clock.dayInitialFri'), _t('apps.clock.dayInitialSat')];
    const DOW_FULL = [_t('apps.clock.daySun'), _t('apps.clock.dayMon'), _t('apps.clock.dayTue'), _t('apps.clock.dayWed'), _t('apps.clock.dayThu'), _t('apps.clock.dayFri'), _t('apps.clock.daySat')];

    function renderAlarms() {
      alarmList.replaceChildren();

      const sorted = db.alarms
        .map((al, idx) => ({ idx, al: sanitiseAlarm(al) }))
        .filter(({ al }) => TIME_RE.test(al.time))
        .sort((a, b) => a.al.time.localeCompare(b.al.time));

      if (!sorted.length) {
        const empty = createEl('nova-center', { fill: true });
        empty.appendChild(createEl('nova-empty-state', { heading: _t('apps.clock.noAlarms') }));
        alarmList.appendChild(empty);
        return;
      }

      const group = createEl('nova-group');
      for (const { idx, al } of sorted) {
        const [hhS, mmS] = al.time.split(':');
        const hh = +hhS, mm = +mmS;
        // Bugfix: the alarm list was hard-coded to 12h and ignored the
        // clockFormat preference (the notification path had the inverse
        // bug — raw 24h). Render in the user's chosen format now.
        const use24 = use24h();
        const ampm = hh < 12 ? _t('apps.clock.am') : _t('apps.clock.pm');
        const h12  = hh % 12 || 12;

        const row  = createEl('nova-row');
        const left = createEl('nova-vstack', { className: 'nbc-alarm-main', gap: '0' });
        left.addEventListener('click', () => openAlarmModal(idx));

        const timeRow = createEl('nova-hstack', { align: 'baseline', gap: '5' });
        const timeEl  = createEl('div', { className: 'nbc-alarm-time', textContent: use24 ? `${pad(hh)}:${pad(mm)}` : `${h12}:${pad(mm)}` });
        timeEl.style.color = al.enabled ? 'var(--nova-text)' : 'var(--nova-text-muted)';
        timeRow.append(timeEl);
        if (!use24) {
          const ampmEl = createEl('div', { className: 'nbc-alarm-ampm', textContent: ampm });
          timeRow.append(ampmEl);
        }

        const meta = createEl('div', { className: 'nbc-alarm-meta' });
        const parts = [];
        if (al.label) parts.push(al.label);
        if (al.days.length === 0) parts.push(_t('apps.clock.repeatOnce'));
        else if (al.days.length === 7) parts.push(_t('apps.clock.repeatEveryDay'));
        else if (al.days.length === 5 && !al.days.includes(0) && !al.days.includes(6)) parts.push(_t('apps.clock.repeatWeekdays'));
        else parts.push(al.days.map(d => DOW[d]).join(' '));
        meta.textContent = parts.join(' · ');

        left.append(timeRow, meta);

        const toggle = createEl('nova-toggle', { checked: al.enabled });
        toggle.addEventListener('change', () => {
          db.alarms[idx].enabled = toggle.checked;
          saveDb();
          renderAlarms();
        });

        row.append(left, toggle);
        group.appendChild(row);
      }
      alarmList.appendChild(group);
    }

    // Track the open modal for teardown, plus its label nodes — a live
    // language switch re-labels the open editor through them instead of
    // rebuilding it (which would discard the user's half-entered draft).
    let _activeModal = null;
    let _activeModalTexts = null;

    function openAlarmModal(idx) {
      _activeModal?.remove();

      const isEdit = idx !== null && idx >= 0 && idx < db.alarms.length;
      const src = isEdit
        ? db.alarms[idx]
        : { time: '07:00', label: '', days: [1, 2, 3, 4, 5], enabled: true };
      const al = { ...src, days: [...src.days] };

      // The kit dialog opens in the top layer over the whole desktop, which
      // is how the host's own dialogs (and the sandboxed alarm editor) behave.
      const ov = createEl('nova-modal', {
        heading: isEdit ? _t('apps.clock.editAlarm') : _t('apps.clock.addAlarm'),
      });

      function closeModal() {
        ov.open = false;
        ov.remove();
        _activeModal = null;
        _activeModalTexts = null;
      }

      const box = createEl('nova-vstack', { className: 'nbc-alarm-form', gap: '14' });

      const timeInp = createEl('nova-text-field', {
        type: 'time',
        className: 'nbc-time-input',
        id: `alarm-time-${Date.now()}`,
        name: 'alarm-time',
      });
      timeInp.value = al.time;
      box.appendChild(timeInp);

      const labelInp = createEl('nova-text-field', {
        type: 'text',
        id: `alarm-label-${Date.now()}`,
        name: 'alarm-label',
        placeholder: _t('apps.clock.labelPlaceholder'),
      });
      labelInp.value = al.label;
      box.appendChild(labelInp);

      const repeat = createEl('nova-vstack', { gap: '8' });
      const repeatLbl = createEl('div', { className: 'nbc-repeat-label', textContent: _t('apps.clock.repeat') });
      repeat.appendChild(repeatLbl);

      const daysRow = createEl('nova-hstack', { className: 'nbc-days', gap: '4' });
      const dayBtns = DOW_FULL.map((d, i) => {
        const btn = createEl('nova-checkbox', { checked: al.days.includes(i), title: d, dataset: { i } });
        btn.textContent = d.charAt(0);
        daysRow.appendChild(btn);
        return btn;
      });
      repeat.appendChild(daysRow);
      box.appendChild(repeat);

      const acts = createEl('nova-hstack', { gap: '8', wrap: 'nowrap' });

      let delBtn = null;
      if (isEdit) {
        delBtn = createEl('nova-button', { textContent: _t('apps.clock.delete'), variant: 'danger' });
        delBtn.addEventListener('click', () => {
          db.alarms.splice(idx, 1);
          saveDb();
          renderAlarms();
          closeModal();
        });
        acts.appendChild(delBtn);
      }

      const rightActs  = createEl('nova-hstack', { gap: '8', wrap: 'nowrap' });
      const cancelBtn  = createEl('nova-button', { textContent: _t('common.cancel') });
      cancelBtn.addEventListener('click', closeModal);

      const saveBtn = createEl('nova-button', { textContent: _t('common.save'), variant: 'primary' });
      saveBtn.addEventListener('click', () => {
        const t = timeInp.value;
        if (!t || !TIME_RE.test(t)) return;
        const selDays = dayBtns.filter(b => b.checked).map(b => +b.dataset.i);
        const payload = { time: t, label: labelInp.value.trim().slice(0, 64), days: selDays, enabled: true };
        if (isEdit) {
          Object.assign(db.alarms[idx], payload);
        } else {
          db.alarms.push({ id: Date.now().toString(36), ...payload });
        }
        saveDb();
        renderAlarms();
        closeModal();
      });

      // Escape, the backdrop and the dialog's own close button all ask to close.
      ov.addEventListener('close', closeModal);

      rightActs.append(cancelBtn, saveBtn);
      acts.append(createEl('nova-spacer'), rightActs);
      box.appendChild(acts);
      ov.appendChild(box);
      content.appendChild(ov);
      ov.open = true;
      _activeModal = ov;
      _activeModalTexts = {
        isEdit, modal: ov, repeat: repeatLbl, label: labelInp,
        dayBtns, delete: delBtn, cancel: cancelBtn, save: saveBtn,
      };

      requestAnimationFrame(() => timeInp.focus());
    }

    addAlarmBtn.addEventListener('click', () => openAlarmModal(null));
    renderAlarms();


    let tiMs = 0, tiSet = 0, tiRun = false, tiDone = false;

    const tiDisplay = createEl('div', { className: 'nbc-timer-display', textContent: '00:00' });

    const tiInpRow = createEl('nova-hstack', { gap: '6' });

    function tiInp(max) {
      const el = createEl('nova-text-field', {
        type: 'number',
        min: '0',
        max: String(max),
        className: 'nbc-timer-inp',
        placeholder: '0',
      });
      el.addEventListener('input', () => {
        let v = parseInt(el.value, 10) || 0;
        if (v > max) { v = max; el.value = max; }
        syncTiFromInputs();
      });
      return el;
    }

    const tiH = tiInp(99), tiM = tiInp(59), tiS = tiInp(59);
    const mkColon = () => createEl('span', { className: 'nbc-timer-colon', textContent: ':' });
    const mkLbl   = t  => createEl('div',  { className: 'nbc-timer-unit', textContent: t });

    function col(inp, lbl) {
      const c = createEl('nova-vstack', { align: 'center', gap: '3' });
      c.append(inp, mkLbl(lbl));
      return c;
    }
    tiInpRow.append(col(tiH, 'h'), mkColon(), col(tiM, 'm'), mkColon(), col(tiS, 's'));

    function syncTiFromInputs() {
      tiSet = tiMs = (
        (parseInt(tiH.value, 10) || 0) * 3600 +
        (parseInt(tiM.value, 10) || 0) * 60  +
        (parseInt(tiS.value, 10) || 0)
      ) * 1000;
      clockSvc?.setTimerPreset?.(tiSet);
      clockSvc?.persist?.();
      renderTiDisplay();
    }

    function renderTiDisplay() {
      const st = syncClockState();
      tiRun  = !!st.timer.running;
      tiDone = !!st.timer.done;
      tiSet  = Math.max(0, Number(st.timer.presetMs) || 0);
      tiMs   = tiRun
        ? Math.max(0, Number(st.timer.endAt) - Date.now())
        : Math.max(0, Number(st.timer.remainingMs) || tiSet || 0);
      const h = Math.floor(tiMs / 3600000);
      const m = Math.floor((tiMs % 3600000) / 60000);
      const s = Math.floor((tiMs % 60000) / 1000);
      tiDisplay.textContent = h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
      tiDisplay.style.color = tiDone ? 'var(--nova-accent)' : 'var(--nova-text)';
    }

    const tiBtnRow = createEl('nova-hstack', { gap: '10' });
    const tiStart  = createEl('nova-button', { variant: 'primary', textContent: _t('apps.clock.start') });
    const tiReset  = createEl('nova-button', { textContent: _t('apps.clock.reset'), hidden: true });
    tiBtnRow.append(tiReset, tiStart);

    function renderTiBtns() {
      tiStart.textContent       = tiRun ? _t('apps.clock.pause') : tiDone ? _t('apps.clock.restart') : _t('apps.clock.start');
      tiReset.hidden            = !(tiMs !== tiSet || tiDone);
    }

    tiStart.addEventListener('click', () => {
      const st = syncClockState();
      if (!st.timer.presetMs && !st.timer.remainingMs && !tiSet) return;
      if (st.timer.running) {
        clockSvc?.pauseTimer?.();
      } else if (st.timer.done) {
        clockSvc?.restartTimer?.();
      } else {
        clockSvc?.startTimer?.(st.timer.remainingMs || tiSet || 0);
      }
      renderTiDisplay();
      renderTiBtns();
    });

    tiReset.addEventListener('click', () => {
      clockSvc?.resetTimer?.();
      const st = syncClockState();
      tiRun  = false;
      tiDone = false;
      tiMs   = Math.max(0, Number(st.timer.remainingMs) || st.timer.presetMs || 0);
      tiH.value = tiSet ? String(Math.floor(tiSet / 3600000))             || '' : '';
      tiM.value = tiSet ? String(Math.floor((tiSet % 3600000) / 60000))        : '';
      tiS.value = tiSet ? String(Math.floor((tiSet % 60000) / 1000))           : '';
      renderTiDisplay();
      renderTiBtns();
    });

    timerSec.append(tiDisplay, tiInpRow, tiBtnRow);
    renderTiDisplay();
    renderTiBtns();


    let swRun = false, swElapsed = 0, swStart = 0, swLaps = [];

    function swSync() {
      const st = syncClockState();
      swRun     = !!st.stopwatch.running;
      swElapsed = Math.max(0, Number(st.stopwatch.elapsedMs) || 0);
      swStart   = Math.max(0, Number(st.stopwatch.startedAt) || 0);
      swLaps    = Array.isArray(st.stopwatch.laps) ? st.stopwatch.laps.slice() : [];
    }

    function swCurrentMs() {
      return swRun ? swElapsed + (Date.now() - swStart) : swElapsed;
    }

    const swDisplay = createEl('div', { className: 'nbc-sw-display', textContent: '00:00.00' });

    const swBtnRow  = createEl('nova-hstack', { gap: '12' });
    const swStartBtn = createEl('nova-button', { textContent: _t('apps.clock.start'), variant: 'primary' });
    const swLapBtn   = createEl('nova-button', { textContent: _t('apps.clock.lap') });
    swBtnRow.append(swLapBtn, swStartBtn);

    const swLapWrap = createEl('nova-vstack', { className: 'nbc-laps', gap: '4', expand: true });
    const swLapHdr = createEl('nova-hstack', { className: 'nbc-lap-head', justify: 'space-between', gap: '6' });
    const mkHdrCell = (t, place) => createEl('span', { className: `nbc-lap-cell ${place}`, textContent: t });
    swLapHdr.append(mkHdrCell(_t('apps.clock.lap'), 'nbc-lap-start'), mkHdrCell(_t('apps.clock.split'), 'nbc-lap-mid'), mkHdrCell(_t('apps.clock.overall'), 'nbc-lap-end'));

    const swLapScroll = createEl('nova-scroll', { axis: 'vertical', expand: true });
    swLapWrap.append(swLapHdr, swLapScroll);
    swSec.append(swDisplay, swBtnRow, swLapWrap);

    function fmtSw(ms) {
      const m  = Math.floor(ms / 60000);
      const s  = Math.floor((ms % 60000) / 1000);
      const cs = Math.floor((ms % 1000) / 10);
      return `${pad(m)}:${pad(s)}.${pad(cs)}`;
    }

    // Smooth stopwatch redraw. Elapsed time is derived from Date.now() so there
    // is no drift — we just repaint the centiseconds each animation frame
    // instead of every 250ms (which made the display visibly stutter).
    let swRafId = null;
    function swStopRaf() {
      if (swRafId !== null) { cancelAnimationFrame(swRafId); swRafId = null; }
    }
    function swEnsureRaf() {
      if (swRafId !== null || !swRun) return;
      const loop = () => {
        if (!swRun) { swRafId = null; return; }
        swDisplay.textContent = fmtSw(swCurrentMs());
        swRafId = requestAnimationFrame(loop);
      };
      swRafId = requestAnimationFrame(loop);
    }

    function renderSwLaps() {
      if (!swLaps.length) { swLapScroll.replaceChildren(); return; }

      const splits     = swLaps.map((v, i) => v - (i > 0 ? swLaps[i - 1] : 0));
      const bestSplit  = Math.min(...splits);
      const worstSplit = Math.max(...splits);
      const group      = createEl('nova-group', { className: 'nbc-lap-table' });

      for (let ri = swLaps.length - 1; ri >= 0; ri--) {
        const split = splits[ri];
        const row   = createEl('nova-row');

        const lapLabel  = createEl('span', { className: 'nbc-lap-cell nbc-lap-start nbc-lap-label', textContent: _t('apps.clock.lapIndex', { index: ri + 1 }) });
        const splitEl   = createEl('span', { className: 'nbc-lap-cell nbc-lap-mid', textContent: fmtSw(split) });
        if (swLaps.length > 1) {
          if (split === bestSplit)  splitEl.classList.add('nbc-lap-best');
          else if (split === worstSplit) splitEl.classList.add('nbc-lap-worst');
        }
        const overallEl = createEl('span', { className: 'nbc-lap-cell nbc-lap-end nbc-lap-total', textContent: fmtSw(swLaps[ri]) });

        row.append(lapLabel, splitEl, overallEl);
        group.appendChild(row);
      }

      swLapScroll.replaceChildren(group);
    }

    swStartBtn.addEventListener('click', () => {
      const st = syncClockState();
      if (st.stopwatch.running) {
        clockSvc?.pauseStopwatch?.();
      } else {
        clockSvc?.startStopwatch?.();
      }
      swSync();
      swStartBtn.textContent = swRun ? _t('apps.clock.stop')  : _t('apps.clock.start');
      swLapBtn.textContent   = swRun ? _t('apps.clock.lap')   : _t('apps.clock.reset');
      if (swRun) {
        swEnsureRaf();
      } else {
        swStopRaf();
        swDisplay.textContent = fmtSw(swCurrentMs());
      }
    });

    swLapBtn.addEventListener('click', () => {
      const st = syncClockState();
      if (st.stopwatch.running) {
        clockSvc?.lapStopwatch?.();
        swSync();
        renderSwLaps();
      } else {
        clockSvc?.resetStopwatch?.();
        swStopRaf();
        swRun = false; swElapsed = 0; swStart = 0; swLaps = [];
        swLapScroll.innerHTML = '';
        swDisplay.textContent = '00:00.00';
        swStartBtn.textContent = _t('apps.clock.start');
        swLapBtn.textContent   = _t('apps.clock.lap');
      }
    });

    const mainInt = setInterval(() => {
      const st = syncClockState();

      tiRun  = !!st.timer.running;
      tiDone = !!st.timer.done;
      tiSet  = Math.max(0, Number(st.timer.presetMs) || 0);
      tiMs   = clockSvc?.timerMs?.()
        ?? (tiRun
          ? Math.max(0, Number(st.timer.endAt) - Date.now())
          : Math.max(0, Number(st.timer.remainingMs) || 0));

      if (tiRun || tiDone) {
        renderTiDisplay();
        renderTiBtns();
      }

      const swWasRun = swRun;
      swRun     = !!st.stopwatch.running;
      swElapsed = Math.max(0, Number(st.stopwatch.elapsedMs) || 0);
      swStart   = Math.max(0, Number(st.stopwatch.startedAt) || 0);
      if (Array.isArray(st.stopwatch.laps)) swLaps = st.stopwatch.laps.slice();

      if (swRun) {
        // Smooth redraw is driven by rAF; here we just make sure it's running
        // (e.g. when the stopwatch was started from elsewhere) and keep the
        // Start/Lap button labels accurate.
        swEnsureRaf();
        swStartBtn.textContent = _t('apps.clock.stop');
        swLapBtn.textContent   = _t('apps.clock.lap');
      } else if (swWasRun) {
        // Just stopped/paused elsewhere: final paint + cancel the loop.
        swStopRaf();
        swDisplay.textContent = fmtSw(swCurrentMs());
        swStartBtn.textContent = _t('apps.clock.start');
        swLapBtn.textContent   = _t('apps.clock.reset');
      }
    }, 250);

    state.cleanups?.push(() => {
      clearInterval(mainInt);
      clearInterval(clockInt);
      swStopRaf();
      _cancelBeep?.();
      _activeModal?.remove();
      _activeModal = null;
      if (_actx && _actx.state !== 'closed') _actx.close();
    });

    clockSvc?.ensureBooted?.();
    renderTiDisplay();
    renderTiBtns();
    swSync();
    swDisplay.textContent = fmtSw(swCurrentMs());
    renderSwLaps();

    // Live re-localisation — rebuild this window's UI when the OS language
    // changes, so an already-open app follows the switch in real time.
    // renderAlarms()/renderTiDisplay()/renderTiBtns()/renderSwLaps()
    // re-derive their DOM from db + the background clock service (idempotent,
    // no listener re-attachment); the tab bar, alarm header, stopwatch
    // controls and the open editor modal are static scaffolding, so they get
    // a targeted re-label pass instead. Timer inputs and the editor's
    // time/label values + day toggles are user data and stay untouched.
    if (typeof OS !== 'undefined' && OS.events?.on) {
      const localeHandler = () => {
        try {
          window.NovaI18n?.applyStaticDom?.(content);

          // Tab bar + alarm section header.
          LABELS.alarm = _t('apps.clock.tabAlarm');
          LABELS.clock = _t('apps.clock.tabClock');
          LABELS.timer = _t('apps.clock.tabTimer');
          LABELS.stopwatch = _t('apps.clock.tabStopwatch');
          for (const t of TABS) tabEls[t].textContent = LABELS[t];
          alarmHdr.children[0].textContent = _t('apps.clock.alarms');
          addAlarmBtn.innerHTML = svgIcon('plus', 13) + ' ' + _t('apps.clock.add');

          // Day-name tables are baked at init; refresh them in place so the
          // alarm list, lap rows and the open editor follow the switch.
          const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          DAYS.forEach((d, i) => {
            DOW[i] = _t('apps.clock.dayInitial' + d);
            DOW_FULL[i] = _t('apps.clock.day' + d);
          });

          // Timer + stopwatch surfaces (sync state first, as elsewhere).
          renderTiDisplay();
          renderTiBtns();
          swSync();
          renderSwLaps();
          swStartBtn.textContent = swRun ? _t('apps.clock.stop') : _t('apps.clock.start');
          swLapBtn.textContent = swRun ? _t('apps.clock.lap') : (swElapsed > 0 ? _t('apps.clock.reset') : _t('apps.clock.lap'));
          const lapHdrs = [_t('apps.clock.lap'), _t('apps.clock.split'), _t('apps.clock.overall')];
          Array.from(swLapHdr.children).forEach((cell, i) => {
            if (lapHdrs[i] !== undefined) cell.textContent = lapHdrs[i];
          });

          // Open editor modal — labels only; inputs + day toggles survive.
          if (_activeModal && _activeModalTexts) {
            const m = _activeModalTexts;
            m.modal.setAttribute('heading', m.isEdit ? _t('apps.clock.editAlarm') : _t('apps.clock.addAlarm'));
            m.label.setAttribute('placeholder', _t('apps.clock.labelPlaceholder'));
            m.repeat.textContent = _t('apps.clock.repeat');
            m.dayBtns.forEach((btn, i) => {
              btn.title = DOW_FULL[i];
              // First child only: the kit checkbox keeps a hidden form input after the label.
              btn.firstChild.textContent = DOW_FULL[i].charAt(0);
            });
            if (m.delete) m.delete.textContent = _t('apps.clock.delete');
            m.cancel.textContent = _t('common.cancel');
            m.save.textContent = _t('common.save');
          }

          renderAlarms();
        } catch (error) {
          console.warn('[Clock] Language change re-render failed:', error);
        }
      };
      typeof OS !== 'undefined' && OS.events.on('languageChanged', localeHandler);
      state.cleanups?.push(() => typeof OS !== 'undefined' && OS.events?.off?.('languageChanged', localeHandler));
    }
    switchTab('clock');
  },
});
