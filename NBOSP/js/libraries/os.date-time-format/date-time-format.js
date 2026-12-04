'use strict';

// os.date-time-format — locale-aware clock and date formatting.
//
// Extracted verbatim from js/core/utils/base-utils.js. Reads the global OS
// settings object at call time (clockFormat / timezone / region), exactly
// like the flat-module original.

const DAY_NAMES = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
const MONTH_NAMES = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);

// Cross-realm Date validator. `instanceof Date` fails for dates created in
// a different realm (iframes, jsdom tests), so we use the toString tag and
// check the time is not NaN.
function isValidDate(value) {
  if (value == null || typeof value !== 'object') return false;
  if (Object.prototype.toString.call(value) !== '[object Date]') return false;
  return !Number.isNaN(value.getTime());
}

// Format a Date as HH:MM (24h) or H:MM AM/PM (12h), honouring the
// clockFormat and timezone settings from the global OS object when present.
function formatTime(date) {
  if (!isValidDate(date)) {
    throw new TypeError('formatTime: expected a valid Date');
  }
  const use24 = (typeof OS !== 'undefined')
    && OS
    && OS.settings
    && typeof OS.settings.get === 'function'
    && OS.settings.get('clockFormat') === '24h';

  try {
    const tz = (typeof OS !== 'undefined' && OS.settings && typeof OS.settings.get === 'function')
      ? OS.settings.get('timezone')
      : undefined;
    const opts = { hour: 'numeric', minute: '2-digit', hour12: !use24 };
    if (tz) opts.timeZone = tz;
    const parts = new Intl.DateTimeFormat((typeof OS !== 'undefined' && OS.settings && typeof OS.settings.get === 'function') ? OS.settings.get('region') || navigator.language : navigator.language, opts).formatToParts(date);
    const hourPart = parts.find(p => p.type === 'hour');
    const minutePart = parts.find(p => p.type === 'minute');
    const dayPeriodPart = parts.find(p => p.type === 'dayPeriod');
    if (!hourPart || !minutePart) throw new Error('missing parts');
    if (use24) {
      return String(hourPart.value).padStart(2, '0') + ':' + minutePart.value;
    }
    return hourPart.value + ':' + minutePart.value + (dayPeriodPart ? ' ' + dayPeriodPart.value : '');
  } catch {
    const h = date.getHours();
    const m = date.getMinutes();
    if (use24) {
      return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    }
    const h12 = h % 12 || 12;
    const ampm = h < 12 ? 'AM' : 'PM';
    return h12 + ':' + String(m).padStart(2, '0') + ' ' + ampm;
  }
}

// Format a Date as locale-aware "short weekday short day short month",
// honouring the stored region and timezone when available.
function formatDate(date) {
  if (!isValidDate(date)) {
    throw new TypeError('formatDate: expected a valid Date');
  }
  try {
    const locale = (typeof OS !== 'undefined' && OS.settings && typeof OS.settings.get === 'function')
      ? OS.settings.get('region') || navigator.language
      : navigator.language;
    const tz = (typeof OS !== 'undefined' && OS.settings && typeof OS.settings.get === 'function')
      ? OS.settings.get('timezone')
      : undefined;
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (tz) opts.timeZone = tz;
    return new Intl.DateTimeFormat(locale, opts).format(date);
  } catch {
    return DAY_NAMES[date.getDay()] + ' ' + date.getDate() + ' ' + MONTH_NAMES[date.getMonth()];
  }
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.isValidDate = isValidDate;
  window.formatTime = formatTime;
  window.formatDate = formatDate;
} else if (typeof globalThis !== 'undefined') {
  globalThis.isValidDate = isValidDate;
  globalThis.formatTime = formatTime;
  globalThis.formatDate = formatDate;
}

export { isValidDate, formatTime, formatDate };
