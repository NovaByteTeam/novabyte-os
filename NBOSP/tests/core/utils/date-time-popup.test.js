// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDateTimePopup } from '../../../js/libraries/os.date-time-popup/date-time-popup.js';

function picker(type, value) {
  const input = document.createElement('input');
  input.type = type;
  input.value = value;
  document.body.appendChild(input);
  return input;
}

function openPicker(input) {
  const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
  input.dispatchEvent(event);
  return event;
}

function useClockFormat(clockFormat) {
  globalThis.OS = { settings: { get: key => key === 'clockFormat' ? clockFormat : undefined } };
}

function timeColumn(popup, label) {
  return popup.querySelector(`[role="listbox"][aria-label="${label}"]`);
}

function chooseTimeValue(popup, label, value) {
  const option = [...timeColumn(popup, label).querySelectorAll('[role="option"]')]
    .find(item => item.dataset.value === value);
  option?.click();
}

describe('NovaUI native date and time popups', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    delete globalThis.OS;
    installDateTimePopup();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the styled month grid and commits input and change events', () => {
    const input = picker('month', '2026-03');
    const inputEvent = vi.fn();
    const changeEvent = vi.fn();
    input.addEventListener('input', inputEvent);
    input.addEventListener('change', changeEvent);

    expect(openPicker(input).defaultPrevented).toBe(true);
    const popup = document.querySelector('.nova-date-time-popup');
    expect(popup.getAttribute('role')).toBe('dialog');
    expect(popup.querySelectorAll('.nova-date-time-months button')).toHaveLength(12);
    popup.querySelectorAll('.nova-date-time-months button')[3].click();

    expect(input.value).toBe('2026-04');
    expect(inputEvent).toHaveBeenCalledOnce();
    expect(changeEvent).toHaveBeenCalledOnce();
    expect(document.querySelector('.nova-date-time-popup')).toBeNull();
  });

  it('promotes the picker over an open modal with the popover top layer', () => {
    const showPopover = vi.fn();
    const originalShowPopover = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      configurable: true,
      value: showPopover,
    });
    const modal = document.createElement('dialog');
    modal.open = true;
    const input = document.createElement('input');
    input.type = 'date';
    input.value = '2026-06-15';
    modal.append(input);
    document.body.append(modal);

    try {
      openPicker(input);

      const popup = document.querySelector('.nova-date-time-popup');
      expect(popup.parentElement).toBe(modal);
      expect(popup.getAttribute('popover')).toBe('manual');
      expect(showPopover).toHaveBeenCalledOnce();
      popup.querySelector('.nova-date-time-cell').click();
      expect(document.querySelector('.nova-date-time-popup')).toBeNull();
    } finally {
      if (originalShowPopover) Object.defineProperty(HTMLElement.prototype, 'showPopover', originalShowPopover);
      else delete HTMLElement.prototype.showPopover;
    }
  });

  it('selects ISO week values across week-year boundaries', () => {
    const input = picker('week', '2020-W53');
    const inputEvent = vi.fn();
    const changeEvent = vi.fn();
    input.addEventListener('input', inputEvent);
    input.addEventListener('change', changeEvent);

    openPicker(input);
    let popup = document.querySelector('.nova-date-time-popup');
    const selectedWeek = popup.querySelector('.nova-date-time-week-cell[aria-pressed="true"]');
    expect(selectedWeek.dataset.value).toBe('2020-W53');
    expect(selectedWeek.textContent).toContain('Week 53');

    popup.querySelectorAll('.nova-date-time-nav')[1].click();
    popup = document.querySelector('.nova-date-time-popup');
    const firstWeek = [...popup.querySelectorAll('.nova-date-time-week-cell')]
      .find(item => item.dataset.value === '2021-W01');
    expect(firstWeek).toBeDefined();
    firstWeek.click();

    expect(input.value).toBe('2021-W01');
    expect(inputEvent).toHaveBeenCalledOnce();
    expect(changeEvent).toHaveBeenCalledOnce();
    expect(document.querySelector('.nova-date-time-popup')).toBeNull();

  });

  it('respects week bounds and step alignment', () => {
    const input = picker('week', '2021-W01');
    input.min = '2020-W53';
    input.max = '2021-W02';
    input.step = '2';
    openPicker(input);

    const weeks = new Map([...document.querySelectorAll('.nova-date-time-week-cell')]
      .map(item => [item.dataset.value, item]));
    expect(weeks.get('2020-W53').disabled).toBe(false);
    expect(weeks.get('2021-W01').disabled).toBe(true);
    expect(weeks.get('2021-W02').disabled).toBe(false);
    expect(weeks.get('2021-W03').disabled).toBe(true);

    weeks.get('2021-W02').click();
    expect(input.value).toBe('2021-W02');
  });

  it('opens the week grid from the keyboard and moves by week', () => {
    const input = picker('week', '2021-W01');
    const open = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(open);

    expect(open.defaultPrevented).toBe(true);
    expect(document.activeElement.dataset.value).toBe('2021-W01');
    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(document.activeElement.dataset.value).toBe('2021-W02');
  });

  it('commits a calendar date and a custom time for datetime-local', () => {
    useClockFormat('24h');
    const input = picker('datetime-local', '2026-06-15T09:15');
    openPicker(input);
    const popup = document.querySelector('.nova-date-time-popup');
    popup.querySelectorAll('.nova-date-time-nav')[1].click();
    const nextMonthPopup = document.querySelector('.nova-date-time-popup');
    const day = [...nextMonthPopup.querySelectorAll('.nova-date-time-grid:not(.nova-date-time-months) button')]
      .find(cell => cell.textContent === '2' && !cell.classList.contains('outside-month'));
    expect(day).toBeDefined();
    day.click();
    expect(input.value).toBe('2026-07-02T09:15');

    chooseTimeValue(nextMonthPopup, 'Hour', '14');
    chooseTimeValue(nextMonthPopup, 'Minute', '30');
    nextMonthPopup.querySelector('.nova-date-time-action').click();
    expect(input.value).toBe('2026-07-02T14:30');
    expect(document.querySelector('.nova-date-time-popup')).toBeNull();
  });

  it('respects date bounds and provides a standalone time picker', () => {
    useClockFormat('24h');
    const date = picker('date', '2026-07-15');
    date.min = '2026-07-10';
    date.max = '2026-07-20';
    openPicker(date);
    const dates = [...document.querySelectorAll('.nova-date-time-grid:not(.nova-date-time-months) button')]
      .filter(cell => !cell.classList.contains('outside-month'));
    expect(dates.find(cell => cell.textContent === '9').disabled).toBe(true);
    expect(dates.find(cell => cell.textContent === '10').disabled).toBe(false);
    dates.find(cell => cell.textContent === '18').click();
    expect(date.value).toBe('2026-07-18');

    const time = picker('time', '09:15');
    time.min = '08:00';
    time.max = '16:00';
    openPicker(time);
    const popup = document.querySelector('.nova-date-time-popup');
    chooseTimeValue(popup, 'Hour', '14');
    chooseTimeValue(popup, 'Minute', '30');
    popup.querySelector('.nova-date-time-action').click();
    expect(time.value).toBe('14:30');

    const seconds = picker('time', '09:15:30');
    seconds.step = '1';
    openPicker(seconds);
    const secondsPopup = document.querySelector('.nova-date-time-popup');
    const secondsHour = timeColumn(secondsPopup, 'Hour');
    const secondsMinute = timeColumn(secondsPopup, 'Minute');
    const second = timeColumn(secondsPopup, 'Second');
    expect(second).toBeDefined();
    expect([secondsHour.dataset.value, secondsMinute.dataset.value, second.dataset.value]).toEqual(['09', '15', '30']);
    chooseTimeValue(secondsPopup, 'Hour', '09');
    chooseTimeValue(secondsPopup, 'Minute', '15');
    chooseTimeValue(secondsPopup, 'Second', '45');
    secondsPopup.querySelector('.nova-date-time-action').click();
    expect(seconds.value).toBe('09:15:45');
  });

  it('follows the 12-hour OS clock setting and commits the converted hour', () => {
    useClockFormat('12h');
    const input = picker('time', '12:00');
    openPicker(input);
    const popup = document.querySelector('.nova-date-time-popup');
    const hour = timeColumn(popup, 'Hour');
    const minute = timeColumn(popup, 'Minute');
    const period = timeColumn(popup, 'AM/PM');

    expect([hour.dataset.value, minute.dataset.value, period.dataset.value]).toEqual(['12', '00', 'PM']);
    expect(hour.children).toHaveLength(12);
    expect(minute.children).toHaveLength(60);
    expect(timeColumn(popup, 'Second')).toBeNull();
    chooseTimeValue(popup, 'Hour', '03');
    chooseTimeValue(popup, 'Minute', '45');
    popup.querySelector('.nova-date-time-action').click();
    expect(input.value).toBe('15:45');

    openPicker(input);
    const reopened = document.querySelector('.nova-date-time-popup');
    const reopenedHour = timeColumn(reopened, 'Hour');
    const reopenedMinute = timeColumn(reopened, 'Minute');
    const reopenedPeriod = timeColumn(reopened, 'AM/PM');
    expect([reopenedHour.dataset.value, reopenedMinute.dataset.value, reopenedPeriod.dataset.value]).toEqual(['03', '45', 'PM']);
    chooseTimeValue(reopened, 'AM/PM', 'AM');
    reopened.querySelector('.nova-date-time-action').click();
    expect(input.value).toBe('03:45');
  });

  it('leaves a picker native when data-nova-native-picker is on an ancestor', () => {
    const root = document.createElement('div');
    root.setAttribute('data-nova-native-picker', '');
    const input = picker('date', '2026-06-15');
    root.appendChild(input);
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
    input.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(document.querySelector('.nova-date-time-popup')).toBeNull();
  });

  it('does not open a picker for read-only inputs', () => {
    const input = picker('date', '2026-06-15');
    input.readOnly = true;

    expect(openPicker(input).defaultPrevented).toBe(false);
    expect(document.querySelector('.nova-date-time-popup')).toBeNull();
  });

  it('opens from the keyboard and returns focus after Escape', () => {
    const input = picker('date', '2026-06-15');
    const open = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(open);
    expect(open.defaultPrevented).toBe(true);

    const popup = document.querySelector('.nova-date-time-popup');
    const close = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    popup.querySelector('button').dispatchEvent(close);
    expect(close.defaultPrevented).toBe(true);
    expect(document.querySelector('.nova-date-time-popup')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('stays open when its content scrolls and closes when the page scrolls', () => {
    const input = picker('date', '2026-06-15');
    openPicker(input);
    const popup = document.querySelector('.nova-date-time-popup');

    popup.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(document.querySelector('.nova-date-time-popup')).not.toBeNull();

    document.dispatchEvent(new Event('scroll'));
    expect(document.querySelector('.nova-date-time-popup')).toBeNull();
  });

  it('measures at the final width before limiting the popup height', () => {
    const input = picker('date', '2026-06-15');
    let bounds = { left: 400, top: 580, right: 430, bottom: 600 };
    input.getBoundingClientRect = () => bounds;
    const widthDescriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    const heightDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    const clientWidthDescriptor = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth');
    const clientHeightDescriptor = Object.getOwnPropertyDescriptor(document.documentElement, 'clientHeight');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 600 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 0 });
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 0 });

    try {
      openPicker(input);
      const popup = document.querySelector('.nova-date-time-popup');
      Object.defineProperty(popup, 'scrollHeight', {
        configurable: true,
        get: () => popup.style.width === '288px' ? 320 : 500,
      });
      window.dispatchEvent(new Event('resize'));

      expect(popup.style.width).toBe('288px');
      expect(popup.style.maxHeight).toBe('none');
      expect(popup.style.left).toBe('304px');
      expect(popup.style.bottom).toBe('224px');

      bounds = { left: 400, top: 200, right: 430, bottom: 220 };
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 400 });
      window.dispatchEvent(new Event('resize'));
      expect(popup.style.maxHeight).toBe('188px');
      expect(popup.style.bottom).toBe('204px');
    } finally {
      if (widthDescriptor) Object.defineProperty(window, 'innerWidth', widthDescriptor);
      else delete window.innerWidth;
      if (heightDescriptor) Object.defineProperty(window, 'innerHeight', heightDescriptor);
      else delete window.innerHeight;
      if (clientWidthDescriptor) Object.defineProperty(document.documentElement, 'clientWidth', clientWidthDescriptor);
      else delete document.documentElement.clientWidth;
      if (clientHeightDescriptor) Object.defineProperty(document.documentElement, 'clientHeight', clientHeightDescriptor);
      else delete document.documentElement.clientHeight;
    }
  });
});
