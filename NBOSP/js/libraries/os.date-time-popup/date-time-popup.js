'use strict';

const PICKER_TYPES = new Set(['date', 'time', 'datetime-local', 'month', 'week']);
const hasDocument = typeof document !== 'undefined' && typeof document.createElement === 'function';
const hasWindow = typeof window !== 'undefined';

function installDateTimePopup() {
  if (!hasDocument || !hasWindow || !document.addEventListener || window.__novaDateTimePopupInstalled) return;
  window.__novaDateTimePopupInstalled = true;

  let activeInput = null;
  let popup = null;
  let viewDate = new Date();
  let pointerInput = null;
  let focusPopup = false;
  let popupId = 0;

  const isPickerInput = input => input?.tagName === 'INPUT' && PICKER_TYPES.has(input.type);
  const usesNativePicker = input => input.closest('[data-nova-native-picker]') !== null;
  const pad = number => String(number).padStart(2, '0');
  const formatDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const formatMonth = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  const utcDate = (year, month, day) => {
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month, day);
    return date;
  };
  const formatWeek = date => {
    const thursday = utcDate(date.getFullYear(), date.getMonth(), date.getDate());
    thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
    const year = thursday.getUTCFullYear();
    const yearStart = utcDate(year, 0, 1);
    const week = Math.ceil((((thursday - yearStart) / 86400000) + 1) / 7);
    return `${String(year).padStart(4, '0')}-W${pad(week)}`;
  };
  const localDate = (year, month, day) => {
    const date = new Date(0);
    date.setHours(0, 0, 0, 0);
    date.setFullYear(year, month, day);
    return date;
  };
  function parseWeekStart(value) {
    const match = /^(\d{4})-W(\d{2})$/.exec(value);
    if (!match) return null;
    const year = Number(match[1]);
    const week = Number(match[2]);
    const lastWeek = Number(formatWeek(localDate(year, 11, 28)).slice(-2));
    if (week < 1 || week > lastWeek) return null;
    const date = utcDate(year, 0, 4);
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() || 7) + 1 + (week - 1) * 7);
    return localDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  }
  function weekSerial(value) {
    const date = parseWeekStart(value);
    return date ? utcDate(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 604800000 : null;
  }
  function weekIsDisabled(value) {
    const serial = weekSerial(value);
    if (serial === null) return true;
    const minimum = activeInput.min ? weekSerial(activeInput.min) : null;
    const maximum = activeInput.max ? weekSerial(activeInput.max) : null;
    if ((minimum !== null && serial < minimum) || (maximum !== null && serial > maximum)) return true;

    const stepAttribute = activeInput.getAttribute('step');
    if (stepAttribute === 'any') return false;
    const step = stepAttribute === null || stepAttribute === '' ? 1 : Number(stepAttribute);
    if (!Number.isFinite(step) || step <= 0) return false;
    const baseValue = (minimum !== null ? activeInput.min : null)
      || (weekSerial(activeInput.getAttribute('value') ?? '') !== null ? activeInput.getAttribute('value') : null)
      || '1970-W01';
    const base = weekSerial(baseValue);
    if (base === null) return false;
    const position = (serial - base) / step;
    return Math.abs(position - Math.round(position)) > 1e-8;
  }
  const timeIncludesSeconds = (input, value = input.value) => {
    if (value.split('T').at(-1).split(':').length > 2) return true;
    const stepAttribute = input.getAttribute('step');
    if (stepAttribute === 'any') return true;
    const step = stepAttribute === null || stepAttribute === '' ? 60 : Number(stepAttribute);
    return Number.isFinite(step) && step > 0 && step < 60;
  };
  const formatTime = (date, includeSeconds = false) =>
    `${pad(date.getHours())}:${pad(date.getMinutes())}${includeSeconds ? `:${pad(date.getSeconds())}` : ''}`;
  const formatSeconds = value => {
    const [whole, fraction] = String(value).split('.');
    return `${pad(Number(whole))}${fraction ? `.${fraction}` : ''}`;
  };

  function parseDate(input) {
    let value = input.value;
    if (input.type === 'week') return parseWeekStart(value) ?? new Date();
    if (input.type === 'datetime-local') value = value.split('T')[0];
    if (input.type === 'month' && value) value += '-01';
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return new Date();
  }

  function closePopup(restoreFocus = false) {
    if (popup) popup.remove();
    if (activeInput) {
      activeInput.setAttribute('aria-expanded', 'false');
      activeInput.removeAttribute('aria-controls');
      if (restoreFocus) activeInput.focus({ preventScroll: true });
    }
    activeInput = null;
    popup = null;
    focusPopup = false;
  }

  function positionPopup() {
    if (!popup || !activeInput) return;
    const rect = activeInput.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
    const margin = 8;
    const gap = 4;
    const width = Math.min(popup.dataset.pickerType === 'time' ? 240 : 288, Math.max(0, viewportWidth - margin * 2));
    const left = Math.min(Math.max(margin, rect.left), Math.max(margin, viewportWidth - width - margin));
    popup.style.width = `${width}px`;
    popup.style.left = `${left}px`;
    popup.style.right = 'auto';
    popup.style.maxHeight = 'none';
    const popupStyle = window.getComputedStyle(popup);
    const borderHeight = (Number.parseFloat(popupStyle.borderTopWidth) || 0) +
      (Number.parseFloat(popupStyle.borderBottomWidth) || 0);
    const naturalHeight = popup.scrollHeight + borderHeight;
    const availableBelow = Math.max(0, viewportHeight - rect.bottom - margin - gap);
    const availableAbove = Math.max(0, rect.top - margin - gap);
    const openAbove = availableBelow < naturalHeight && availableAbove > availableBelow;
    const availableHeight = openAbove ? availableAbove : availableBelow;
    popup.style.maxHeight = availableHeight < naturalHeight ? `${availableHeight}px` : 'none';
    if (openAbove) {
      popup.style.top = 'auto';
      popup.style.bottom = `${Math.max(margin, viewportHeight - rect.top + gap)}px`;
    } else {
      popup.style.bottom = 'auto';
      popup.style.top = `${Math.min(rect.bottom + gap, viewportHeight - margin)}px`;
    }
  }

  function commit(value, close = true) {
    if (!activeInput || (value !== '' && activeInput.min && value < activeInput.min) ||
        (value !== '' && activeInput.max && value > activeInput.max) ||
        (value !== '' && activeInput.type === 'week' && weekIsDisabled(value))) return;
    activeInput.value = value;
    activeInput.dispatchEvent(new Event('input', { bubbles: true }));
    activeInput.dispatchEvent(new Event('change', { bubbles: true }));
    if (close) closePopup(true);
    else renderPopup();
  }

  function button(parent, label, className, action, disabled = false) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = className;
    item.textContent = label;
    item.disabled = disabled;
    item.addEventListener('click', action);
    parent.appendChild(item);
    return item;
  }

  function addCalendar(parent) {
    const isMonth = activeInput.type === 'month';
    const isWeek = activeInput.type === 'week';
    const header = document.createElement('div');
    header.className = 'nova-date-time-header';
    const title = document.createElement('strong');
    title.className = 'nova-date-time-title';
    title.textContent = new Intl.DateTimeFormat(undefined, isMonth
      ? { year: 'numeric' }
      : { month: 'long', year: 'numeric' }).format(viewDate);
    button(header, '‹', 'nova-date-time-nav', () => {
      viewDate = isMonth
        ? new Date(viewDate.getFullYear() - 1, viewDate.getMonth(), 1)
        : new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
      renderPopup();
    });
    header.appendChild(title);
    button(header, '›', 'nova-date-time-nav', () => {
      viewDate = isMonth
        ? new Date(viewDate.getFullYear() + 1, viewDate.getMonth(), 1)
        : new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1);
      renderPopup();
    });
    parent.appendChild(header);

    const grid = document.createElement('div');
    grid.className = `nova-date-time-grid${isMonth ? ' nova-date-time-months' : isWeek ? ' nova-date-time-weeks' : ''}`;
    if (isWeek) {
      const firstDay = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
      const lastDay = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0);
      const firstWeek = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1 - ((firstDay.getDay() + 6) % 7));
      const lastWeek = new Date(viewDate.getFullYear(), viewDate.getMonth(), lastDay.getDate() - ((lastDay.getDay() + 6) % 7));
      const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
      for (let day = firstWeek; day <= lastWeek; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 7)) {
        const weekValue = formatWeek(day);
        const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 6);
        const label = `Week ${Number(weekValue.slice(-2))} · ${dateLabel.format(day)}–${dateLabel.format(end)}`;
        const item = button(grid, label, 'nova-date-time-cell nova-date-time-week-cell',
          () => commit(weekValue), weekIsDisabled(weekValue));
        item.dataset.pickerCell = '';
        item.dataset.value = weekValue;
        item.setAttribute('aria-pressed', String(weekValue === activeInput.value));
      }
    } else if (isMonth) {
      for (let month = 0; month < 12; month += 1) {
        const monthDate = new Date(viewDate.getFullYear(), month, 1);
        const value = formatMonth(monthDate);
        const label = new Intl.DateTimeFormat(undefined, { month: 'short' }).format(monthDate);
        const item = button(grid, label, 'nova-date-time-cell', () => commit(value), (activeInput.min && value < activeInput.min) || (activeInput.max && value > activeInput.max));
        item.dataset.pickerCell = '';
        item.setAttribute('aria-pressed', String(value === activeInput.value));
      }
    } else {
      const weekdays = document.createElement('div');
      weekdays.className = 'nova-date-time-weekdays';
      for (let day = 0; day < 7; day += 1) {
        const label = document.createElement('span');
        label.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(2024, 0, 7 + day));
        weekdays.appendChild(label);
      }
      parent.appendChild(weekdays);
      const firstDay = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
      const start = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1 - firstDay.getDay());
      const selectedDate = formatDate(parseDate(activeInput));
      const minimumDate = activeInput.min?.split('T')[0] ?? '';
      const maximumDate = activeInput.max?.split('T')[0] ?? '';
      for (let index = 0; index < 42; index += 1) {
        const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
        const value = formatDate(day);
        const item = button(grid, String(day.getDate()), 'nova-date-time-cell', () => {
          if (activeInput.type === 'datetime-local') {
            viewDate = day;
            const time = activeInput.value.split('T')[1] || formatTime(new Date(), timeIncludesSeconds(activeInput));
            commit(`${value}T${time}`, false);
          } else commit(value);
        }, (minimumDate && value < minimumDate) || (maximumDate && value > maximumDate));
        item.dataset.pickerCell = '';
        item.classList.toggle('outside-month', day.getMonth() !== viewDate.getMonth());
        item.setAttribute('aria-pressed', String(value === selectedDate));
      }
    }
    parent.appendChild(grid);
  }

  function addTime(parent) {
    const value = activeInput.value.split('T').at(-1) || '12:00';
    const [hour, minute, second = '00'] = value.split(':');
    const clockFormat = typeof OS !== 'undefined' ? OS?.settings?.get?.('clockFormat') : undefined;
    const use12HourClock = clockFormat !== '24h';
    const hourNumber = Number(hour || '12');
    const fields = document.createElement('div');
    fields.className = 'nova-date-time-fields nova-date-time-wheels';

    const addColumn = (label, values, selected) => {
      const column = document.createElement('div');
      column.className = 'nova-date-time-column';
      column.tabIndex = 0;
      column.setAttribute('role', 'listbox');
      column.setAttribute('aria-label', label);
      for (const value of values) {
        const option = document.createElement('div');
        option.className = 'nova-date-time-wheel-option';
        option.dataset.value = value;
        option.setAttribute('role', 'option');
        option.textContent = value;
        option.addEventListener('click', () => setValue(value));
        column.appendChild(option);
      }
      const options = [...column.children];
      const setValue = value => {
        if (!values.includes(value)) return;
        column.dataset.value = value;
        for (const option of options) {
          option.setAttribute('aria-selected', String(option.dataset.value === value));
        }
      };
      setValue(selected);
      column.addEventListener('keydown', event => {
        const index = values.indexOf(column.dataset.value);
        const nextIndex = event.key === 'ArrowDown' ? index + 1
          : event.key === 'ArrowUp' ? index - 1
            : event.key === 'Home' ? 0
              : event.key === 'End' ? values.length - 1
                : event.key === 'PageDown' ? Math.min(values.length - 1, index + 7)
                  : event.key === 'PageUp' ? Math.max(0, index - 7)
                    : index;
        if (nextIndex === index) return;
        event.preventDefault();
        setValue(values[nextIndex]);
        options[nextIndex].scrollIntoView?.({ block: 'nearest' });
      });
      fields.appendChild(column);
      return { element: column, get value() { return column.dataset.value; } };
    };

    const hourValues = use12HourClock
      ? Array.from({ length: 12 }, (_, index) => pad(index + 1))
      : Array.from({ length: 24 }, (_, index) => pad(index));
    const hourField = addColumn(
      'Hour',
      hourValues,
      pad(use12HourClock ? (hourNumber % 12 || 12) : hourNumber),
    );
    const minuteField = addColumn('Minute', Array.from({ length: 60 }, (_, index) => pad(index)), minute || '00');
    let secondField = null;
    if (timeIncludesSeconds(activeInput, value)) {
      const secondValues = Array.from({ length: 60 }, (_, index) => pad(index));
      const formattedSecond = formatSeconds(second);
      if (!secondValues.includes(formattedSecond)) secondValues.push(formattedSecond);
      secondField = addColumn('Second', secondValues, formattedSecond);
    }
    const periodField = use12HourClock
      ? addColumn('AM/PM', ['AM', 'PM'], hourNumber >= 12 ? 'PM' : 'AM')
      : null;
    parent.appendChild(fields);
    for (const column of fields.querySelectorAll('[role="listbox"]')) {
      column.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }

    const applyTime = () => {
      const selectedHour = Number(hourField.value);
      const minuteValue = Number(minuteField.value);
      const secondValue = secondField ? Number(secondField.value) : null;
      if (!Number.isInteger(selectedHour) ||
          (periodField ? selectedHour < 1 || selectedHour > 12 : selectedHour < 0 || selectedHour > 23) ||
          !Number.isInteger(minuteValue) || minuteValue < 0 || minuteValue > 59 ||
          (secondField && (!Number.isFinite(secondValue) || secondValue < 0 || secondValue >= 60))) return;
      const hourValue = periodField
        ? (selectedHour % 12) + (periodField.value === 'PM' ? 12 : 0)
        : selectedHour;
      const timeStep = activeInput.step === 'any' ? 0 : Number(activeInput.step);
      if (Number.isFinite(timeStep) && timeStep > 0) {
        const totalSeconds = hourValue * 3600 + minuteValue * 60 + (secondValue ?? 0);
        const minimumTime = activeInput.min?.split('T').at(-1);
        const [baseHour = 0, baseMinute = 0, baseSecond = 0] = (minimumTime || '00:00').split(':').map(Number);
        const stepPosition = (totalSeconds - (baseHour * 3600 + baseMinute * 60 + baseSecond)) / timeStep;
        if (Math.abs(stepPosition - Math.round(stepPosition)) > 1e-8) return;
      }
      const secondText = secondField ? `:${formatSeconds(secondField.value)}` : '';
      const time = `${pad(hourValue)}:${pad(minuteValue)}${secondText}`;
      const valueDate = activeInput.type === 'datetime-local'
        ? `${activeInput.value.split('T')[0] || formatDate(viewDate)}T${time}`
        : time;
      commit(valueDate);
    };
    button(parent, 'Set time', 'nova-date-time-action', applyTime);
  }

  function renderPopup() {
    if (!activeInput || !popup) return;
    popup.replaceChildren();
    const type = activeInput.type;
    if (type !== 'time') addCalendar(popup);
    if (type === 'time' || type === 'datetime-local') addTime(popup);

    const footer = document.createElement('div');
    footer.className = 'nova-date-time-footer';
    button(footer, type === 'month' ? 'This month' : type === 'week' ? 'This week' : type === 'time' ? 'Now' : 'Today', 'nova-date-time-action', () => {
      const now = new Date();
      const value = type === 'month' ? formatMonth(now)
        : type === 'week' ? formatWeek(now)
          : type === 'time' ? formatTime(now, timeIncludesSeconds(activeInput))
            : type === 'datetime-local' ? `${formatDate(now)}T${formatTime(now, timeIncludesSeconds(activeInput))}`
              : formatDate(now);
      commit(value);
    }, type === 'week' && weekIsDisabled(formatWeek(new Date())));
    button(footer, 'Clear', 'nova-date-time-action', () => commit(''));
    popup.appendChild(footer);
    positionPopup();
    const focusTarget = popup.querySelector('[aria-pressed="true"]:not(:disabled)') ||
      popup.querySelector('.nova-date-time-week-cell:not(:disabled)') ||
      popup.querySelector('.nova-date-time-wheels [role="listbox"]') ||
      popup.querySelector('button:not(:disabled)');
    if (focusPopup) focusTarget?.focus({ preventScroll: true });
  }

  function openPopup(input, shouldFocus = false) {
    closePopup();
    focusPopup = shouldFocus;
    activeInput = input;
    viewDate = parseDate(input);
    popup = document.createElement('div');
    popup.className = 'nova-date-time-popup';
    popup.id = `nova-date-time-popup-${++popupId}`;
    popup.dataset.pickerType = input.type;
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-label', `${input.type} picker`);
    popup.setAttribute('popover', 'manual');
    input.setAttribute('aria-haspopup', 'dialog');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', popup.id);
    const modal = input.closest('dialog[open]');
    (modal ?? document.body).appendChild(popup);
    if (typeof popup.showPopover === 'function') popup.showPopover();
    renderPopup();
  }

  document.addEventListener('pointerdown', event => {
    pointerInput = null;
    if (popup?.contains(event.target)) return;
    const input = event.target.closest?.('input');
    if (!isPickerInput(input) || input.disabled || input.readOnly || usesNativePicker(input)) {
      if (activeInput) closePopup();
      return;
    }
    event.preventDefault();
    pointerInput = input;
    if (activeInput === input) closePopup(true);
    else openPopup(input);
  }, true);

  document.addEventListener('click', event => {
    const input = event.target.closest?.('input');
    if (!isPickerInput(input) || input.disabled || input.readOnly || usesNativePicker(input)) return;
    event.preventDefault();
    if (event.detail !== 0 && pointerInput === input) {
      pointerInput = null;
      return;
    }
    if (activeInput !== input) openPopup(input, true);
  }, true);

  document.addEventListener('keydown', event => {
    const input = event.target.closest?.('input');
    if (isPickerInput(input) && !input.disabled && !input.readOnly && !usesNativePicker(input) &&
        (event.key === 'Enter' || event.key === ' ' || (event.altKey && event.key === 'ArrowDown'))) {
      event.preventDefault();
      if (activeInput === input) closePopup();
      else openPopup(input, true);
      return;
    }
    if (!activeInput || !popup) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closePopup(true);
      return;
    }
    if (event.key === 'Tab') {
      closePopup();
      return;
    }
    const cell = event.target.closest?.('[data-picker-cell]');
    if (!cell || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const cells = [...popup.querySelectorAll('[data-picker-cell]:not(:disabled)')];
    const index = cells.indexOf(cell);
    if (activeInput.type === 'week' && !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 :
      event.key === 'ArrowUp' ? (activeInput.type === 'month' ? -3 : activeInput.type === 'week' ? -1 : -7)
        : (activeInput.type === 'month' ? 3 : activeInput.type === 'week' ? 1 : 7);
    const next = cells[index + step];
    if (next) {
      event.preventDefault();
      next.focus({ preventScroll: true });
    }
  }, true);

  document.addEventListener('pointerdown', event => {
    if (popup && !popup.contains(event.target) && event.target !== activeInput) closePopup();
  });
  document.addEventListener('scroll', event => {
    if (popup && !(event.target?.nodeType && popup.contains(event.target))) closePopup();
  }, true);
  window.addEventListener('resize', positionPopup);
  window.addEventListener('blur', () => closePopup());
}

installDateTimePopup();

if (hasWindow) window.installDateTimePopup = installDateTimePopup;

export { installDateTimePopup };
