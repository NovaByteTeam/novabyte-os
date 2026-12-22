/*!
 * @license Third-party components; see js/libraries/THIRD-PARTY-NOTICES.md.
 * Bundled: temporal-fmt 0.9.95
 */


// node_modules/temporal-fmt/dist/chunk-tgRfWwZu.js
var e = /* @__PURE__ */ Symbol.for("temporal-fmt.temporal-provider");
var o = globalThis;
var a = o[e] ??= { onTemporalChanged: [] };
function t(e5) {
  a.onTemporalChanged.push(e5);
}
function n(e5) {
  if (null != e5) {
    if ("object" != typeof e5) throw new TypeError(`temporal-fmt: setTemporal() expects a Temporal namespace object (or undefined to clear) \u2014 got ${typeof e5}. Pass the whole namespace: setTemporal(Temporal), not a single class or value.`);
    const o8 = e5;
    if (!["PlainDate", "PlainTime", "PlainDateTime", "ZonedDateTime", "Instant", "Duration", "PlainYearMonth", "PlainMonthDay"].some((e6) => {
      const a12 = o8[e6];
      return !!a12 && ("function" == typeof a12.from || "function" == typeof a12.fromEpochMilliseconds);
    })) throw new TypeError("temporal-fmt: setTemporal() got an object with no Temporal factories (expected at least one of PlainDate / PlainTime / PlainDateTime / ZonedDateTime / Instant / Duration, each with a from() method). Pass the whole namespace: setTemporal(Temporal).");
  }
  a.injectedTemporal = e5 ?? void 0;
  for (const e6 of a.onTemporalChanged) e6();
}
function l() {
  const e5 = a.injectedTemporal ?? globalThis.Temporal;
  if (!e5) throw new Error("temporal-fmt: parse() needs a Temporal implementation to construct its result. Call setTemporal(Temporal) once at startup, or assign one to globalThis.Temporal (native on Node 26+, or a polyfill like temporal-polyfill).");
  return e5;
}

// node_modules/temporal-fmt/dist/chunk-D84CEiwg.js
var e2 = class extends Error {
  code;
  input;
  format;
  token;
  position;
  expected;
  actual;
  reason;
  constructor(e5, t5) {
    super(e5), this.name = "TemporalFmtError", this.code = t5.code, this.input = t5.input, this.format = t5.format, this.token = t5.token, this.position = t5.position, this.expected = t5.expected, this.actual = t5.actual, this.reason = t5.reason;
    const o8 = Error.captureStackTrace;
    "function" == typeof o8 && o8(this, this.constructor);
  }
  toJSON() {
    return { name: this.name, message: this.message, code: this.code, input: this.input, format: this.format, token: this.token, position: this.position, expected: this.expected, actual: this.actual, reason: this.reason };
  }
};
var t2 = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `format string "${e5.format ?? ""}" has a syntax error${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "FORMAT_SYNTAX_ERROR", ...o8 }), this.name = "FormatSyntaxError";
  }
};
var o2 = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `token "${e5.token ?? ""}" is not a recognized temporal-fmt token${e5.format ? ` in format string "${e5.format}"` : ""}.`, { code: "UNKNOWN_TOKEN", ...o8 }), this.name = "UnknownTokenError";
  }
};
var r = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `input "${e5.input ?? ""}" does not match format "${e5.format ?? ""}"${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "PARSE_MISMATCH", ...o8 }), this.name = "ParseMismatchError";
  }
};
var n2 = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `input "${e5.input ?? ""}" does not describe a valid date${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "INVALID_DATE", ...o8 }), this.name = "InvalidDateError";
  }
};
var a2 = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `input "${e5.input ?? ""}" does not describe a valid time${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "INVALID_TIME", ...o8 }), this.name = "InvalidTimeError";
  }
};
var s = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `offset "${e5.actual ?? ""}" is invalid${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "INVALID_OFFSET", ...o8 }), this.name = "InvalidOffsetError";
  }
};
var i = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `time zone "${e5.actual ?? ""}" is not a recognized IANA time zone or fixed offset${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "INVALID_TIME_ZONE", ...o8 }), this.name = "InvalidTimeZoneError";
  }
};
var c = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `calendar "${e5.actual ?? ""}" is not supported${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "INVALID_CALENDAR", ...o8 }), this.name = "InvalidCalendarError";
  }
};
var l2 = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `input "${e5.input ?? ""}" is ambiguous${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "AMBIGUOUS_INPUT", ...o8 }), this.name = "AmbiguousInputError";
  }
};
var m = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `locale "${e5.actual ?? ""}" is not a valid BCP-47 tag${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "INVALID_LOCALE", ...o8 }), this.name = "InvalidLocaleError";
  }
};
var d = class extends e2 {
  constructor(e5) {
    const { message: t5, ...o8 } = e5;
    super(t5 ?? `duration is invalid${e5.reason ? `: ${e5.reason}` : ""}.`, { code: "INVALID_DURATION", ...o8 }), this.name = "InvalidDurationError";
  }
};
function h(e5, a12) {
  const i10 = e5.message;
  if (/unknown token|isn't a recognized token/.test(i10)) return new o2({ input: a12.input, format: a12.format, reason: i10 });
  if (/ambiguous/i.test(i10)) return new l2({ input: a12.input, format: a12.format, reason: i10 });
  if (/offset/.test(i10) && /out of range|exceeds|doesn't match the shape/i.test(i10)) return new s({ input: a12.input, format: a12.format, reason: i10 });
  if (/no valid pattern matches/i.test(i10)) return new r({ input: a12.input, format: a12.format, reason: i10 });
  if (/doesn't describe a valid date\/time|incomplete date|weekday token|quarter token/.test(i10)) return new n2({ input: a12.input, format: a12.format, reason: i10 });
  const c13 = i10.toLowerCase();
  return c13.includes("locale") && (c13.includes("produced no") || c13.includes("not a valid")) || c13.includes("cutoffs must be") ? new m({ input: a12.input, format: a12.format, reason: i10 }) : /format string exceeds maximum length|input exceeds maximum length|unterminated quote|isn't a recognized token/i.test(i10) ? new t2({ input: a12.input, format: a12.format, reason: i10 }) : new r({ input: a12.input, format: a12.format, reason: i10 });
}
var u = /* @__PURE__ */ new Map();
var f = [];
function g(e5) {
  f.push(e5);
}
function p(e5, t5) {
  if ("string" != typeof e5 || 0 === e5.length) throw new Error(`temporal-fmt: registerLocaleVocab requires a non-empty locale string, got ${String(e5)}.`);
  if (e5.length > 256) throw new RangeError("temporal-fmt: registerLocaleVocab locale is too long (maximum 256 characters).");
  if (null === t5 || "object" != typeof t5 || Array.isArray(t5)) throw new Error(`temporal-fmt: registerLocaleVocab requires a vocab object with monthLong/monthShort/weekdayLong/weekdayShort/dayPeriod arrays, got ${String(t5)}.`);
  !(function(e6, t6) {
    const o9 = [12, 13], r6 = [{ key: "weekdayLong", length: 7, label: "long weekday names" }, { key: "weekdayShort", length: 7, label: "short weekday names" }, { key: "dayPeriod", length: 2, label: "day period markers (AM/PM-equivalent)" }], n6 = (o10) => new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}": "${o10}" must have exactly 12 entries (or 13 for a leap-month calendar like Hebrew in a leap year) \u2014 got ${e6[o10]?.length}.`);
    for (const r7 of ["monthLong", "monthShort"]) {
      const a12 = e6[r7];
      if (void 0 === a12) throw new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}" is missing required field "${r7}".`);
      if (!Array.isArray(a12)) throw new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}": "${r7}" must be an array, got ${typeof a12}.`);
      if (!o9.includes(a12.length)) throw n6(r7);
    }
    if (e6.monthLong.length !== e6.monthShort.length) throw new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}": "monthLong" (${e6.monthLong.length} entries) and "monthShort" (${e6.monthShort.length} entries) must be the same length, or format() and parse() would disagree about which name belongs to which month.`);
    for (const { key: o10, length: n7, label: a12 } of r6) {
      const r7 = e6[o10];
      if (void 0 === r7) throw new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}" is missing required field "${o10}" (${a12}).`);
      if (!Array.isArray(r7)) throw new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}": "${o10}" must be an array, got ${typeof r7}.`);
      if (r7.length !== n7) throw new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}": "${o10}" must have exactly ${n7} entries (got ${r7.length}) \u2014 ${a12}.`);
    }
    for (const o10 of ["monthLong", "monthShort", "weekdayLong", "weekdayShort", "dayPeriod"]) {
      const r7 = e6[o10];
      for (let e7 = 0; e7 < r7.length; e7++) {
        const n7 = r7[e7];
        if ("string" != typeof n7 || 0 === n7.length) throw new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}": "${o10}[${e7}]" must be a non-empty string, got ${String(n7)}.`);
        if (n7.length > 256) throw new RangeError(`temporal-fmt: registerLocaleVocab for locale "${t6}": "${o10}[${e7}]" is too long (maximum 256 characters).`);
      }
    }
    if (I(e6.monthLong, "MMMM month", t6), I(e6.monthShort, "MMM month", t6), I(e6.weekdayLong, "EEEE weekday", t6), I(e6.weekdayShort, "EEE weekday", t6), e6.dayPeriod[0] === e6.dayPeriod[1]) throw new Error(`temporal-fmt: registerLocaleVocab for locale "${t6}": dayPeriod entries must differ (both are "${e6.dayPeriod[0]}"); otherwise parse() can't tell AM from PM.`);
  })(t5, e5);
  const o8 = E(e5);
  if (!u.has(o8) && u.size >= 500) throw new RangeError("temporal-fmt: registerLocaleVocab reached the 500-locale limit.");
  u.set(o8, { monthLong: [...t5.monthLong], monthShort: [...t5.monthShort], weekdayLong: [...t5.weekdayLong], weekdayShort: [...t5.weekdayShort], dayPeriod: [...t5.dayPeriod] }), L.delete(o8);
  for (const e6 of f) e6();
}
function w(e5) {
  return e5.replace(/_/g, "-");
}
var y = /* @__PURE__ */ new Map();
var $ = 500;
function E(e5) {
  const t5 = y.get(e5);
  if (void 0 !== t5) return t5;
  let o8;
  try {
    o8 = new Intl.Locale(e5.replace(/_/g, "-")).toString().toLowerCase();
  } catch {
    o8 = e5;
  }
  if (y.size >= $) {
    const e6 = y.keys().next().value;
    void 0 !== e6 && y.delete(e6);
  }
  return y.set(e5, o8), o8;
}
function k(e5) {
  try {
    new Intl.Locale(w(e5));
  } catch {
    throw new m({ actual: e5, reason: "not a valid BCP-47 locale tag" });
  }
}
var L = /* @__PURE__ */ new Map();
function b(e5, t5, o8) {
  const r6 = e5.formatToParts(t5), n6 = r6.findIndex((e6) => e6.type === o8);
  if (-1 === n6) throw new m({ message: `temporal-fmt: locale produced no "${o8}" part while building match vocabulary.` });
  let a12 = r6[n6].value;
  const s8 = r6[n6 - 1], i10 = r6[n6 + 1];
  return "literal" !== s8?.type || /\s/.test(s8.value) || (a12 = s8.value + a12), "literal" !== i10?.type || /\s/.test(i10.value) || (a12 += i10.value), a12;
}
function I(e5, t5, o8) {
  const r6 = /* @__PURE__ */ new Map();
  for (let n6 = 0; n6 < e5.length; n6++) {
    const a12 = r6.get(e5[n6]);
    if (void 0 !== a12) throw new Error(`temporal-fmt: locale "${o8}" renders ${t5} index ${a12} and ${n6} identically ("${e5[n6]}"). parse() can't reliably tell these apart for this locale/token, so this combination isn't supported.`);
    r6.set(e5[n6], n6);
  }
}
function v(e5) {
  const t5 = E(e5);
  return u.get(t5);
}
function x(e5) {
  k(e5);
  const t5 = E(e5), o8 = u.get(t5);
  if (o8) return o8;
  const r6 = L.get(t5);
  if (r6) return r6;
  const n6 = w(e5), a12 = new Intl.DateTimeFormat(n6, { month: "long", timeZone: "UTC" }), s8 = new Intl.DateTimeFormat(n6, { month: "short", timeZone: "UTC" }), i10 = [], c13 = [];
  for (let e6 = 0; e6 < 12; e6++) {
    const t6 = new Date(Date.UTC(2020, e6, 1));
    i10.push(b(a12, t6, "month")), c13.push(b(s8, t6, "month"));
  }
  I(i10, "MMMM month", e5), I(c13, "MMM month", e5);
  const l11 = new Intl.DateTimeFormat(n6, { weekday: "long", timeZone: "UTC" }), m12 = new Intl.DateTimeFormat(n6, { weekday: "short", timeZone: "UTC" }), d12 = [], h12 = [];
  for (let e6 = 0; e6 < 7; e6++) {
    const t6 = new Date(Date.UTC(2024, 0, 1 + e6));
    d12.push(b(l11, t6, "weekday")), h12.push(b(m12, t6, "weekday"));
  }
  I(d12, "EEEE weekday", e5), I(h12, "EEE weekday", e5);
  const f12 = new Intl.DateTimeFormat(n6, { hour: "numeric", hour12: true, timeZone: "UTC" }), g9 = b(f12, new Date(Date.UTC(2020, 0, 1, 1)), "dayPeriod"), p10 = b(f12, new Date(Date.UTC(2020, 0, 1, 13)), "dayPeriod"), y12 = { monthLong: i10, monthShort: c13, weekdayLong: d12, weekdayShort: h12, dayPeriod: [.../* @__PURE__ */ new Set([g9, p10])] };
  if (L.size >= 500) {
    const e6 = L.keys().next().value;
    void 0 !== e6 && L.delete(e6);
  }
  return L.set(t5, y12), y12;
}

// node_modules/temporal-fmt/dist/chunk-BOi8A8hh.js
var t3 = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
function n3(t5) {
  return t5 % 4 == 0 && t5 % 100 != 0 || t5 % 400 == 0;
}
function o3(t5) {
  return n3(t5) ? 366 : 365;
}
function r2(o8, r6, e5) {
  let u12 = t3[r6 - 1] + e5;
  return r6 > 2 && n3(o8) && (u12 += 1), u12;
}
function e3(t5, n6, o8) {
  const r6 = n6 <= 2 ? t5 - 1 : t5, e5 = Math.floor(r6 / 400), u12 = r6 - 400 * e5, a12 = n6 > 2 ? n6 - 3 : n6 + 9, c13 = Math.floor((153 * a12 + 2) / 5) + o8 - 1;
  return 146097 * e5 + (365 * u12 + Math.floor(u12 / 4) - Math.floor(u12 / 100) + c13) - 719468;
}
function u2(t5, n6, o8) {
  return ((e3(t5, n6, o8) + 3) % 7 + 7) % 7 + 1;
}
function a3(t5, n6, u12, a12) {
  const c13 = r2(t5, n6, u12) + (4 - a12);
  let f12, s8;
  c13 < 1 ? (f12 = t5 - 1, s8 = c13 + o3(f12)) : c13 > o3(t5) ? (f12 = t5 + 1, s8 = c13 - o3(t5)) : (f12 = t5, s8 = c13);
  const i10 = (function(t6) {
    return ((e3(t6, 1, 1) - e3(2e3, 1, 1) + 5) % 7 + 7) % 7 + 1;
  })(f12), l11 = 1 + (4 - i10 + 7) % 7;
  return { isoYear: f12, week: 1 + Math.floor((s8 - l11) / 7) };
}

// node_modules/temporal-fmt/dist/chunk-DDojEBbG.js
function m2(e5, t5, ...o8) {
  for (const r6 of o8) if (void 0 === e5[r6]) throw new t2({ token: t5, message: `temporal-fmt: token "${t5}" requires "${r6}", which this Temporal object doesn't have. (e.g. PlainDate has no time fields, PlainTime has no date fields)` });
}
function f2(e5) {
  if (void 0 !== e5.month) return e5.month;
  const t5 = "iso8601" === e5.calendarId || "gregory" === e5.calendarId ? /^M(\d{2})$/.exec(String(e5.monthCode)) : null;
  return t5 ? Number(t5[1]) : void 0;
}
function l3(e5, t5) {
  return "month" === t5 ? f2(e5) : e5[t5];
}
function h2(e5, t5) {
  const o8 = e5 < 0, n6 = String(Math.abs(e5)).padStart(t5, "0");
  return o8 ? "-" + n6 : n6;
}
h2.fraction = function(e5, t5) {
  return h2(1e6 * e5.millisecond + 1e3 * (e5.microsecond ?? 0) + (e5.nanosecond ?? 0), 9).slice(0, t5);
};
var y2 = "en-US";
var u3 = /* @__PURE__ */ new Map();
function S(e5, t5) {
  const o8 = JSON.stringify([E(e5), t5]);
  let n6 = u3.get(o8);
  if (n6) return n6;
  if (u3.size >= 500) {
    const e6 = u3.keys().next().value;
    void 0 !== e6 && u3.delete(e6);
  }
  try {
    n6 = new Intl.DateTimeFormat(w(e5), t5);
  } catch (t6) {
    throw new m({ actual: e5, reason: t6.message });
  }
  return u3.set(o8, n6), n6;
}
var g2;
function p2(t5, o8, n6, a12) {
  "iso8601" === t5?.calendarId && void 0 !== t5.year && void 0 === t5.day && "function" == typeof t5.toPlainDate && (t5 = t5.toPlainDate({ day: 1 }));
  const i10 = t5?.calendarId, c13 = { ...n6, calendar: i10 && "iso8601" !== i10 ? i10 : "gregory" }, d12 = t5.toLocaleString;
  if ("function" != typeof d12 || d12 === Object.prototype.toLocaleString) throw new Error(`temporal-fmt: locale-aware part "${a12}" needs a value that implements toLocaleString (a real Temporal object). A plain field bag cannot render locale-aware names \u2014 pass a Temporal.PlainDate/PlainDateTime/ZonedDateTime.`);
  const m12 = "month" === a12 && void 0 === t5.month;
  if (("month" === a12 || "weekday" === a12) && "gregory" === c13.calendar && (m12 || (1582 !== (l11 = t5).year ? Number(l11.year) < 1582 : 10 !== l11.month ? Number(l11.month) < 10 : Number(l11.day) < 15))) return (function(e5, t6, o9, n7) {
    const r6 = "month" === n7 ? new Date(Date.UTC(2020, f2(e5) - 1, 1)) : new Date(Date.UTC(2024, 0, e5.dayOfWeek)), a13 = S(t6, { ...o9, timeZone: "UTC" });
    return b(a13, r6, n7);
  })(t5, o8, c13, a12);
  var l11;
  const { toInstant: h12, timeZoneId: y12 } = t5, u12 = "function" == typeof h12 && "string" == typeof y12, p10 = u12 ? t5.toInstant() : void 0, w10 = S(o8, { ...c13, ...u12 ? { timeZone: y12 } : {} });
  let k10;
  if (u12) k10 = w10.formatToParts(p10.epochMilliseconds);
  else if ((function() {
    if (void 0 === g2) {
      g2 = false;
      try {
        const t6 = l();
        new Intl.DateTimeFormat("en-US", { day: "numeric" }).formatToParts(t6.PlainDate.from({ year: 1970, month: 1, day: 1 })), g2 = true;
      } catch {
      }
    }
    return g2;
  })() && t5.toString !== Object.prototype.toString) k10 = w10.formatToParts(t5);
  else {
    const e5 = t5.toZonedDateTime;
    if ("function" == typeof e5) {
      const n7 = e5.call(t5, "UTC").toInstant();
      k10 = S(o8, { ...c13, timeZone: "UTC" }).formatToParts(n7.epochMilliseconds);
    } else try {
      return d12.call(t5, w(o8), c13);
    } catch (e6) {
      throw e6 instanceof RangeError && S(o8, {}), e6;
    }
  }
  const x7 = k10.findIndex((e5) => e5.type === a12);
  if (-1 === x7) throw new Error(`temporal-fmt: locale "${o8}" produced no "${a12}" part for this token. This usually means the Temporal object is missing the field the token needs.`);
  let X3 = k10[x7].value;
  const D6 = k10[x7 - 1], T5 = k10[x7 + 1];
  return "literal" !== D6?.type || /\s/.test(D6.value) || (X3 = D6.value + X3), "literal" !== T5?.type || /\s/.test(T5.value) || (X3 += T5.value), X3;
}
function w2(e5, t5, o8, n6, r6, a12) {
  return r6 && void 0 !== a12 && a12 >= 0 && a12 < r6.length ? r6[a12] : p2(e5, t5, o8, n6);
}
function k2(e5, t5) {
  if ("+00:00" === e5 && ("X" === t5 || "XX" === t5 || "XXX" === t5)) return "Z";
  if (e5.length > 6) {
    if ("xxx" === t5) return e5;
    throw new Error(`temporal-fmt: token "${t5}" cannot represent the offset "${e5}", which has a seconds component. None of the X/XX/XXX/x/xx tokens support offset seconds; use "xxx" instead, which formats the full offset unchanged.`);
  }
  const o8 = e5[0], n6 = e5.slice(1, 3), r6 = e5.slice(4, 6);
  switch (t5) {
    case "X":
    case "x":
      return "00" === r6 ? `${o8}${n6}` : `${o8}${n6}${r6}`;
    case "XX":
    case "xx":
      return `${o8}${n6}${r6}`;
    case "XXX":
    case "xxx":
      return `${o8}${n6}:${r6}`;
  }
}
t(() => {
  g2 = void 0;
});
var x2 = [["yyyy", (e5) => h2(e5.year, 4), "year"], ["yy", (e5) => {
  if (e5.year < 0) throw new Error(`temporal-fmt: token "yy" doesn't support negative years (got ${e5.year}), since truncating to 2 digits would make it indistinguishable from a positive year. Use "yyyy" instead.`);
  return h2(e5.year % 100, 2);
}, "year"], ["y", (e5) => h2(e5.year, 0), "year"], ["MMMM", (e5, t5) => {
  const n6 = v(t5);
  return w2(e5, t5, { month: "long" }, "month", n6?.monthLong, f2(e5) - 1);
}, "month"], ["MMM", (e5, t5) => {
  const n6 = v(t5);
  return w2(e5, t5, { month: "short" }, "month", n6?.monthShort, f2(e5) - 1);
}, "month"], ["MM", (e5) => h2(f2(e5), 2), "month"], ["M", (e5) => String(f2(e5)), "month"], ["dd", (e5) => h2(e5.day, 2), "day"], ["d", (e5) => String(e5.day), "day"], ["EEEE", (e5, t5) => {
  const n6 = v(t5);
  return w2(e5, t5, { weekday: "long" }, "weekday", n6?.weekdayLong, e5.dayOfWeek - 1);
}, "dayOfWeek"], ["EEE", (e5, t5) => {
  const n6 = v(t5);
  return w2(e5, t5, { weekday: "short" }, "weekday", n6?.weekdayShort, e5.dayOfWeek - 1);
}, "dayOfWeek"], ["HH", (e5) => h2(e5.hour, 2), "hour"], ["H", (e5) => String(e5.hour), "hour"], ["hh", (e5) => h2(e5.hour % 12 || 12, 2), "hour"], ["h", (e5) => String(e5.hour % 12 || 12), "hour"], ["mm", (e5) => h2(e5.minute, 2), "minute"], ["m", (e5) => String(e5.minute), "minute"], ["ss", (e5) => h2(e5.second, 2), "second"], ["s", (e5) => String(e5.second), "second"], ["SSSSSSSSS", (e5) => h2.fraction(e5, 9), "millisecond"], ["SSSSSSSS", (e5) => h2.fraction(e5, 8), "millisecond"], ["SSSSSSS", (e5) => h2.fraction(e5, 7), "millisecond"], ["SSSSSS", (e5) => h2.fraction(e5, 6), "millisecond"], ["SSSSS", (e5) => h2.fraction(e5, 5), "millisecond"], ["SSSS", (e5) => h2.fraction(e5, 4), "millisecond"], ["SSS", (e5) => h2.fraction(e5, 3), "millisecond"], ["SS", (e5) => h2.fraction(e5, 2), "millisecond"], ["S", (e5) => h2.fraction(e5, 1), "millisecond"], ["a", (e5, t5) => (function(e6, t6) {
  const n6 = v(t6);
  if (n6) return e6 < 12 ? n6.dayPeriod[0] : n6.dayPeriod[1];
  const r6 = new Date(Date.UTC(1970, 0, 1, e6)), a12 = S(t6, { hour: "numeric", hour12: true, timeZone: "UTC" }).formatToParts(r6).find((e7) => "dayPeriod" === e7.type);
  if (!a12) throw new Error(`temporal-fmt: locale "${t6}" produced no "dayPeriod" part for token "a".`);
  return a12.value;
})(e5.hour, t5), "hour"], ["zzz", (e5) => e5.timeZoneId, "timeZoneId"], ["xxx", (e5) => k2(e5.offset, "xxx"), "offset"], ["xx", (e5) => k2(e5.offset, "xx"), "offset"], ["X", (e5) => k2(e5.offset, "X"), "offset"], ["XX", (e5) => k2(e5.offset, "XX"), "offset"], ["XXX", (e5) => k2(e5.offset, "XXX"), "offset"], ["x", (e5) => k2(e5.offset, "x"), "offset"], ["do", (e5) => {
  const t5 = e5.day, o8 = t5 % 10, n6 = t5 % 100;
  return n6 >= 11 && n6 <= 13 ? t5 + "th" : 1 === o8 ? t5 + "st" : 2 === o8 ? t5 + "nd" : 3 === o8 ? t5 + "rd" : t5 + "th";
}, "day"], ["Q", (e5) => String(Math.ceil(f2(e5) / 3)), "month"], ["QQQ", (e5) => "Q" + Math.ceil(f2(e5) / 3), "month"], ["ww", (e5) => {
  m2(e5, "ww", "year", "month", "day");
  const { week: t5 } = a3(e5.year, e5.month, e5.day, e5.dayOfWeek);
  return h2(t5, 2);
}, "dayOfWeek"], ["RRRR", (e5) => {
  m2(e5, "RRRR", "year", "month", "day");
  const { isoYear: t5 } = a3(e5.year, e5.month, e5.day, e5.dayOfWeek);
  return h2(t5, 4);
}, "dayOfWeek"], ["D", (e5) => (m2(e5, "D", "year", "month"), String(r2(e5.year, e5.month, e5.day))), "day"], ["DD", (e5) => (m2(e5, "DD", "year", "month"), h2(r2(e5.year, e5.month, e5.day), 2)), "day"], ["DDD", (e5) => (m2(e5, "DDD", "year", "month"), h2(r2(e5.year, e5.month, e5.day), 3)), "day"], ["LLLL", (e5, t5) => {
  const n6 = v(t5);
  return w2(e5, t5, { month: "long" }, "month", n6?.monthLong, f2(e5) - 1);
}, "month"], ["LLL", (e5, t5) => {
  const n6 = v(t5);
  return w2(e5, t5, { month: "short" }, "month", n6?.monthShort, f2(e5) - 1);
}, "month"], ["cccc", (e5, t5) => {
  const n6 = v(t5);
  return w2(e5, t5, { weekday: "long" }, "weekday", n6?.weekdayLong, e5.dayOfWeek - 1);
}, "dayOfWeek"], ["ccc", (e5, t5) => {
  const n6 = v(t5);
  return w2(e5, t5, { weekday: "short" }, "weekday", n6?.weekdayShort, e5.dayOfWeek - 1);
}, "dayOfWeek"], ["GGGG", (e5, t5) => p2(e5, t5, { era: "long" }, "era"), "year"], ["G", (e5, t5) => p2(e5, t5, { era: "short" }, "era"), "year"], ["zzzz", (e5, t5) => p2(e5, t5, { timeZoneName: "longGeneric" }, "timeZoneName"), "timeZoneId"], ["z", (e5, t5) => p2(e5, t5, { timeZoneName: "short" }, "timeZoneName"), "timeZoneId"]];

// node_modules/temporal-fmt/dist/chunk-DrY_zMe_.js
var i2 = x2.map(([t5]) => t5).sort((t5, n6) => n6.length - t5.length);
function l4(t5) {
  const n6 = [];
  let o8 = 0;
  for (; o8 < t5.length; ) {
    const r6 = t5[o8];
    if ("'" === r6) {
      if ("'" === t5[o8 + 1]) {
        m3(n6, "'", o8, o8 + 2), o8 += 2;
        continue;
      }
      let a12 = o8 + 1, r7 = "", s9 = false;
      for (; a12 < t5.length; ) {
        if ("'" === t5[a12]) {
          if ("'" === t5[a12 + 1]) {
            r7 += "'", a12 += 2;
            continue;
          }
          s9 = true, a12 += 1;
          break;
        }
        r7 += t5[a12], a12 += 1;
      }
      if (!s9) throw new t2({ format: t5, message: `temporal-fmt: unterminated quote in format string "${t5}"` });
      m3(n6, r7, o8, a12), o8 = a12;
      continue;
    }
    const s8 = i2.find((n7) => t5.startsWith(n7, o8));
    if (s8) {
      const e5 = s8[s8.length - 1];
      if (t5[o8 + s8.length] === e5) {
        let n7 = o8 + s8.length;
        for (; t5[n7] === e5; ) n7 += 1;
        throw new o2({ format: t5, token: t5.slice(o8, n7), message: `temporal-fmt: "${t5.slice(o8, n7)}" in format string "${t5}" isn't a recognized token \u2014 did you mean "${s8}"?` });
      }
      n6.push({ kind: "token", value: s8, start: o8, end: o8 + s8.length }), o8 += s8.length;
      continue;
    }
    m3(n6, r6, o8, o8 + 1), o8 += 1;
  }
  return n6;
}
function u4(t5) {
  return l4(t5).map(({ kind: t6, value: n6 }) => ({ kind: t6, value: n6 }));
}
function m3(t5, n6, e5, a12) {
  const o8 = t5[t5.length - 1];
  o8 && "literal" === o8.kind && o8.end === e5 ? (o8.value += n6, o8.end = a12) : t5.push({ kind: "literal", value: n6, start: e5, end: a12 });
}
var c2 = /* @__PURE__ */ new Set(["latn", "adlm", "ahom", "arab", "arabext", "bali", "beng", "bhks", "brah", "cakm", "cham", "deva", "fullwide", "gong", "gonm", "gujr", "guru", "hanidec", "hmng", "hmnp", "java", "kali", "khmr", "knda", "lana", "lanatham", "laoo", "lepc", "limb", "mathbold", "mathdbl", "mathmono", "mathsanb", "mathsans", "mlym", "modi", "mong", "mroo", "mtei", "mymr", "mymrshan", "mymrtlng", "newa", "nkoo", "olck", "orya", "osma", "rohg", "saur", "shrd", "sind", "sinh", "sora", "sund", "takr", "talu", "tamldec", "telu", "thai", "tirh", "tibt", "vaii", "wara", "wcho"]);
var f3 = /* @__PURE__ */ new Map();
var h3 = /* @__PURE__ */ new Map();
function g3(t5, e5) {
  return void 0 === t5 ? "latn" : "auto" === t5 ? (function(t6) {
    const n6 = E(t6), e6 = h3.get(n6);
    if (void 0 !== e6) return e6;
    let a12;
    try {
      a12 = new Intl.NumberFormat(w(t6)).resolvedOptions().numberingSystem;
    } catch (n7) {
      throw new m({ actual: t6, reason: n7.message });
    }
    const i10 = c2.has(a12) ? a12 : "latn";
    if (h3.size >= 500) {
      const t7 = h3.keys().next().value;
      void 0 !== t7 && h3.delete(t7);
    }
    return h3.set(n6, i10), i10;
  })(e5 ?? y2) : t5;
}
function d2(t5) {
  let n6 = f3.get(t5);
  if (n6) return n6;
  if ("latn" === t5) {
    n6 = {};
    for (let t6 = 0; t6 < 10; t6++) n6[String(t6)] = String(t6);
  } else {
    const e5 = new Intl.NumberFormat("en-US-u-nu-" + t5, { useGrouping: false });
    n6 = {};
    for (let t6 = 0; t6 < 10; t6++) n6[String(t6)] = e5.format(t6);
  }
  return f3.set(t5, n6), n6;
}
function p3(t5, n6) {
  if ("latn" === n6) return t5;
  if (!c2.has(n6)) throw new m({ actual: n6, reason: `numbering system "${n6}" is not supported. Supported: ${[...c2].join(", ")}.` });
  const e5 = d2(n6);
  let a12 = "";
  for (const n7 of t5) a12 += n7 >= "0" && n7 <= "9" ? e5[n7] ?? n7 : n7;
  return a12;
}
function b2(t5, n6) {
  if ("latn" === n6) return t5;
  if (!c2.has(n6)) throw new m({ actual: n6, reason: `numbering system "${n6}" is not supported.` });
  const e5 = d2(n6), a12 = {};
  for (const t6 of Object.keys(e5)) a12[e5[t6]] = t6;
  let r6 = "";
  for (const n7 of t5) r6 += a12[n7] ?? n7;
  return r6;
}
function k3(t5, n6) {
  const e5 = g3(n6.numberingSystem, n6.locale);
  return "latn" === e5 ? t5 : p3(t5, e5);
}
function w3(t5, n6) {
  const e5 = g3(n6.parseNumberingSystem, n6.locale);
  return "latn" === e5 ? t5 : b2(t5, e5);
}

// node_modules/temporal-fmt/dist/chunk-C2XeGtbz.js
var a4 = 1e3;
var e4 = 1e5;

// node_modules/temporal-fmt/dist/format.js
var s2 = new Map(x2.map(([e5, t5, a12]) => [e5, { fn: t5, field: a12 }]));
var f4 = /* @__PURE__ */ new Map();
function m4(e5) {
  let t5 = f4.get(e5);
  if (t5) return t5;
  if (f4.size >= 500) {
    const e6 = f4.keys().next().value;
    void 0 !== e6 && f4.delete(e6);
  }
  t5 = u4(e5);
  for (const e6 of t5) Object.freeze(e6);
  return Object.freeze(t5), f4.set(e5, t5), t5;
}
function u5(a12, n6, f12 = {}) {
  if (n6.length > a4) throw new t2({ format: n6, message: `temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${n6.length}).` });
  if (null == a12) throw new t2({ input: String(a12), reason: `format() expected a Temporal.PlainDate / PlainTime / PlainDateTime / ZonedDateTime (or a TemporalLike field bag), got ${String(a12)}` });
  const u12 = f12 ?? {}, h12 = u12.locale ?? y2, c13 = m4(n6);
  let g9 = "";
  for (const e5 of c13) {
    if ("literal" === e5.kind) {
      g9 += e5.value;
      continue;
    }
    const o8 = s2.get(e5.value);
    if (!o8) throw new o2({ token: e5.value, format: n6, message: `temporal-fmt: unknown token "${e5.value}"` });
    if (void 0 === l3(a12, o8.field)) throw new t2({ format: n6, token: e5.value, message: `temporal-fmt: token "${e5.value}" requires "${o8.field}", which this Temporal object doesn't have. (e.g. PlainDate has no time fields, PlainTime has no date fields)` });
    g9 += o8.fn(a12, h12);
  }
  return k3(g9, u12);
}
function h4(a12, n6, f12 = {}) {
  if (n6.length > a4) throw new t2({ format: n6, message: `temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${n6.length}).` });
  if (null == a12) throw new t2({ input: String(a12), reason: `formatToParts() expected a Temporal.PlainDate / PlainTime / PlainDateTime / ZonedDateTime (or a TemporalLike field bag), got ${String(a12)}` });
  const u12 = f12 ?? {}, h12 = u12.locale ?? y2, c13 = m4(n6), g9 = [];
  for (const e5 of c13) {
    if ("literal" === e5.kind) {
      const t5 = g9[g9.length - 1];
      t5 && "literal" === t5.type ? t5.value += e5.value : g9.push({ type: "literal", value: e5.value });
      continue;
    }
    const l11 = s2.get(e5.value);
    if (!l11) throw new o2({ token: e5.value, format: n6, message: `temporal-fmt: unknown token "${e5.value}"` });
    if (void 0 === l3(a12, l11.field)) throw new t2({ format: n6, token: e5.value, message: `temporal-fmt: token "${e5.value}" requires "${l11.field}", which this Temporal object doesn't have. (e.g. PlainDate has no time fields, PlainTime has no date fields)` });
    g9.push({ type: "token", value: k3(l11.fn(a12, h12), u12), token: e5.value });
  }
  return g9;
}
function c3(a12) {
  if (a12.length > a4) throw new t2({ format: a12, message: `temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${a12.length}).` });
  const n6 = m4(a12);
  return { formatStr: a12, pieces: n6, format(l11, f12 = {}) {
    const m12 = f12 ?? {}, u12 = m12.locale ?? y2;
    let h12 = "";
    for (const e5 of n6) {
      if ("literal" === e5.kind) {
        h12 += e5.value;
        continue;
      }
      const o8 = s2.get(e5.value);
      if (!o8) throw new o2({ token: e5.value, format: a12, message: `temporal-fmt: unknown token "${e5.value}"` });
      if (void 0 === l3(l11, o8.field)) throw new t2({ format: a12, token: e5.value, message: `temporal-fmt: token "${e5.value}" requires "${o8.field}", which this Temporal object doesn't have. (e.g. PlainDate has no time fields, PlainTime has no date fields)` });
      h12 += o8.fn(l11, u12);
    }
    return k3(h12, m12);
  }, formatToParts(l11, f12 = {}) {
    const m12 = f12 ?? {}, u12 = m12.locale ?? y2, h12 = [];
    for (const e5 of n6) {
      if ("literal" === e5.kind) {
        const t5 = h12[h12.length - 1];
        t5 && "literal" === t5.type ? t5.value += e5.value : h12.push({ type: "literal", value: e5.value });
        continue;
      }
      const n7 = s2.get(e5.value);
      if (!n7) throw new o2({ token: e5.value, format: a12, message: `temporal-fmt: unknown token "${e5.value}"` });
      if (void 0 === l3(l11, n7.field)) throw new t2({ format: a12, token: e5.value, message: `temporal-fmt: token "${e5.value}" requires "${n7.field}", which this Temporal object doesn't have. (e.g. PlainDate has no time fields, PlainTime has no date fields)` });
      h12.push({ type: "token", value: k3(n7.fn(l11, u12), m12), token: e5.value });
    }
    return h12;
  } };
}
function d3(e5) {
  return s2.get(e5);
}

// node_modules/temporal-fmt/dist/chunk-Dut8IOfX.js
function y3(e5) {
  return e5.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function $2(e5, t5 = false) {
  const n6 = e5.map(y3);
  return t5 ? `(?:${n6.map(k4).join("|")})` : `(?:${n6.join("|")})`;
}
function k4(e5) {
  return e5.replace(/[a-zA-Z]/g, (e6) => `[${e6.toLowerCase()}${e6.toUpperCase()}]`);
}
var b3 = { X: "(?:Z|[+-]\\d{2}(?:\\d{2})?)", XX: "(?:Z|[+-]\\d{4})", XXX: "(?:Z|[+-]\\d{2}:\\d{2})", x: "[+-]\\d{2}(?:\\d{2})?", xx: "[+-]\\d{4}", xxx: "[+-]\\d{2}:\\d{2}" };
var x3;
var v2 = /^[+-]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?$/;
function N(e5) {
  if (v2.test(e5) || (x3 || (x3 = new Set(Intl.supportedValuesOf("timeZone")), x3.add("UTC")), x3).has(e5)) return true;
  try {
    return l().ZonedDateTime.from({ year: 2026, month: 1, day: 1, hour: 0, minute: 0, second: 0, timeZone: e5 }), true;
  } catch {
    return false;
  }
}
var M = { yy: "\\d{2}", MM: "(?:0[1-9]|1[0-2])", M: "(?:1[0-2]|[1-9])", dd: "(?:0[1-9]|[12]\\d|3[01])", d: "(?:[12]\\d|3[01]|[1-9])", HH: "(?:[01]\\d|2[0-3])", H: "(?:1\\d|2[0-3]|[0-9])", hh: "(?:0[1-9]|1[0-2])", h: "(?:1[0-2]|[1-9])", mm: "(?:[0-5]\\d)", m: "(?:[1-5]\\d|[0-9])", ss: "(?:[0-5]\\d)", s: "(?:[1-5]\\d|[0-9])", SSSSSSSSS: "\\d{1,9}", SSSSSSSS: "\\d{1,8}", SSSSSSS: "\\d{1,7}", SSSSSS: "\\d{1,6}", SSSSS: "\\d{1,5}", SSSS: "\\d{1,4}", SSS: "\\d{1,3}", SS: "\\d{1,2}", S: "\\d", Q: "[1-4]" };
var z = /* @__PURE__ */ new Set(["do", "ww", "RRRR", "D", "DD", "DDD", "LLLL", "LLL", "cccc", "ccc", "GGGG", "G", "zzzz", "z"]);
var E2 = /* @__PURE__ */ new Set(["yyyy", "yy", "y", "MM", "M", "dd", "d", "HH", "H", "hh", "h", "mm", "m", "ss", "s", "SSSSSSSSS", "SSSSSSSS", "SSSSSSS", "SSSSSS", "SSSSS", "SSSS", "SSS", "SS", "S"]);
var X = /* @__PURE__ */ new Set(["y"]);
function H(e5, t5, n6) {
  if ("yyyy" === e5) return void 0 !== n6 && E2.has(n6) ? "-?\\d{4}" : "-?\\d{4,}";
  if ("y" === e5) return "-?\\d+";
  const r6 = M[e5];
  if (r6) return r6;
  if ("QQQ" === e5) return "Q[1-4]";
  if (z.has(e5)) throw new o2({ token: e5, message: `temporal-fmt: token "${e5}" is format-only \u2014 it can't be parsed back into a value. Use a different token in the parse format string (e.g. "d" for "do", "MM" for "ww").` });
  const s8 = x(t5);
  switch (e5) {
    case "MMMM":
      return $2(s8.monthLong);
    case "MMM":
      return $2(s8.monthShort);
    case "EEEE":
      return $2(s8.weekdayLong);
    case "EEE":
      return $2(s8.weekdayShort);
    case "a":
      return $2(s8.dayPeriod, true);
    case "zzz":
      return "(?:UTC|[+-]\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d{1,9})?)?|[A-Za-z_]+(?:[+-]\\d{1,2})?(?:\\/[A-Za-z0-9_+-]+)*)";
    case "X":
    case "XX":
    case "XXX":
    case "x":
    case "xx":
    case "xxx":
      return b3[e5];
    default:
      throw new o2({ token: e5, message: `temporal-fmt: unknown token "${e5}"` });
  }
}
var P = /* @__PURE__ */ new Set(["M", "d", "H", "h", "m", "s"]);
var T = { M: [{ digits: 1, min: 1, max: 9 }, { digits: 2, min: 10, max: 12 }], d: [{ digits: 1, min: 1, max: 9 }, { digits: 2, min: 10, max: 31 }], H: [{ digits: 1, min: 0, max: 9 }, { digits: 2, min: 10, max: 23 }], h: [{ digits: 1, min: 1, max: 9 }, { digits: 2, min: 10, max: 12 }], m: [{ digits: 1, min: 0, max: 9 }, { digits: 2, min: 10, max: 59 }], s: [{ digits: 1, min: 0, max: 9 }, { digits: 2, min: 10, max: 59 }] };
function D(e5, t5) {
  const n6 = /* @__PURE__ */ new Map();
  return (function o8(a12, r6) {
    const s8 = `${a12}:${r6}`, i10 = n6.get(s8);
    if (i10) return i10;
    if (a12 === t5.length) {
      const t6 = r6 === e5.length ? [[]] : [];
      return n6.set(s8, t6), t6;
    }
    const m12 = t5[a12], d12 = T[m12];
    if (!d12) throw new Error(`temporal-fmt: internal error \u2014 "${m12}" is not an unpadded numeric token`);
    const f12 = [];
    for (const { digits: t6, min: n7, max: s9 } of d12) {
      if (r6 + t6 > e5.length) continue;
      const i11 = e5.slice(r6, r6 + t6);
      if (2 === t6 && "0" === i11[0]) continue;
      const m13 = Number(i11);
      if (!(m13 < n7 || m13 > s9)) {
        for (const e6 of o8(a12 + 1, r6 + t6)) if (f12.push([m13, ...e6]), 2 === f12.length) break;
        if (2 === f12.length) break;
      }
    }
    return n6.set(s8, f12), f12;
  })(0, 0);
}
function Z(e5) {
  return /^S{1,9}$/.test(e5);
}
function A(e5) {
  return e5.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function L2(e5) {
  return Math.ceil(Math.log2(Math.max(e5, 1)));
}
function O(e5) {
  return void 0 !== e5 && ("literal" === e5.kind ? /^[0-9]/.test(e5.value) : E2.has(e5.value));
}
function Q(e5, t5) {
  const n6 = [], o8 = [];
  let a12 = "", s8 = 0, i10 = 0, m12 = { names: [], tokens: [] };
  const d12 = (e6) => {
    if (1 === m12.tokens.length) {
      const n7 = m12.names[0], o9 = m12.tokens[0];
      a12 += `(?<${n7}>${H(o9, t5)})`, O(e6) && (i10 += 1);
    } else if (m12.tokens.length >= 2) {
      const t6 = "r" + s8++, n7 = m12.tokens.length;
      a12 += `(?<${t6}>\\d{${n7},${2 * n7}})`, o8.push({ groupName: t6, groupNames: m12.names, tokens: m12.tokens }), O(e6) && (i10 += L2(n7 + 1));
    }
    m12 = { names: [], tokens: [] };
  };
  for (const [o9, f12] of e5.entries()) {
    if ("literal" === f12.kind) {
      d12(f12), a12 += A(f12.value);
      continue;
    }
    if (P.has(f12.value)) {
      const e6 = "g" + s8++;
      n6.push({ name: e6, token: f12.value }), m12.names.push(e6), m12.tokens.push(f12.value);
      continue;
    }
    d12(f12);
    const u12 = "g" + s8++;
    n6.push({ name: u12, token: f12.value });
    const c13 = e5[o9 + 1], h12 = "token" === c13?.kind ? c13.value : void 0;
    if (Z(f12.value) && f12.value.length >= 2) {
      const t6 = e5[o9 - 1];
      (O(c13) || O(t6)) && (i10 += L2(f12.value.length));
    }
    if (X.has(f12.value) && O(c13)) throw new t2({ reason: `token "${f12.value}" has no fixed width \u2014 it can't be placed directly next to another digit-reading token or a literal that starts with a digit, since there's no way to tell where "${f12.value}" ends and the next field begins. Add a non-digit separator (e.g. "-" or " ") after it.` });
    "yyyy" === f12.value && void 0 === h12 && O(c13) ? a12 += `(?<${u12}>${H(f12.value, t5, "M")})` : a12 += `(?<${u12}>${H(f12.value, t5, h12)})`;
  }
  if (d12(void 0), i10 > 12) throw new t2({ reason: `format string has too many variable-width numeric tokens glued to digit-consuming neighbors (ambiguity score ${i10} > 12). This shape makes the regex engine backtrack exponentially on near-miss input. Add a non-digit separator between these tokens (e.g. "-" or " ") or use their padded forms (MM/dd/HH/mm/ss).` });
  return { regex: new RegExp(`^(?:${a12})$`, "ud"), groups: n6, ambiguousRuns: o8 };
}
var j = /* @__PURE__ */ new Map();
function R(e5, t5) {
  const o8 = JSON.stringify([E(t5), e5]);
  let a12 = j.get(o8);
  if (a12) return a12;
  if (j.size >= 500) {
    const e6 = j.keys().next().value;
    void 0 !== e6 && j.delete(e6);
  }
  return a12 = Q(u4(e5), t5), j.set(o8, a12), a12;
}
g(() => {
  j.clear();
});
var U = /* @__PURE__ */ new Map();
function C(e5, t5) {
  if ("Z" === e5) {
    if ("x" === t5 || "xx" === t5 || "xxx" === t5) throw new Error(`temporal-fmt: offset token "${t5}" doesn't accept "Z" \u2014 only the uppercase variants (X/XX/XXX) emit "Z" for UTC. Use "+00:00", "+0000", or "+00" depending on the variant's width.`);
    return "+00:00";
  }
  const n6 = e5[0];
  if ("+" !== n6 && "-" !== n6) throw new Error(`temporal-fmt: offset "${e5}" for token "${t5}" doesn't start with "+", "-", or "Z".`);
  const o8 = e5.slice(1);
  let a12, r6;
  if (2 === o8.length) {
    if ("X" !== t5 && "x" !== t5) throw new Error(`temporal-fmt: offset token "${t5}" can't match "${e5}" \u2014 it requires minutes, but "${e5}" has none.`);
    a12 = o8, r6 = "00";
  } else if (4 === o8.length) {
    if ("XXX" === t5 || "xxx" === t5) throw new Error(`temporal-fmt: offset token "${t5}" can't match "${e5}" \u2014 it requires a colon between hours and minutes (e.g. "${n6}${o8.slice(0, 2)}:${o8.slice(2)}").`);
    a12 = o8.slice(0, 2), r6 = o8.slice(2, 4);
  } else {
    if (5 !== o8.length || ":" !== o8[2]) throw new Error(`temporal-fmt: offset "${e5}" doesn't match the shape token "${t5}" accepts.`);
    if ("XXX" !== t5 && "xxx" !== t5) throw new Error(`temporal-fmt: offset token "${t5}" can't match "${e5}" \u2014 it doesn't use a colon (use "${n6}${o8.slice(0, 2)}${o8.slice(3)}" instead).`);
    a12 = o8.slice(0, 2), r6 = o8.slice(3, 5);
  }
  const s8 = Number(a12), i10 = Number(r6);
  if (s8 > 14) throw new s({ actual: e5, message: `temporal-fmt: offset hours ${s8} in "${e5}" out of range (max 14 \u2014 Kiritimati, Line Islands is +14:00).` });
  if (i10 > 59) throw new s({ actual: e5, message: `temporal-fmt: offset minutes ${i10} in "${e5}" out of range (max 59).` });
  if ("+" === n6 && 14 === s8 && 0 !== i10) throw new s({ actual: e5, message: `temporal-fmt: offset "${e5}" exceeds the maximum supported UTC offset of +14:00.` });
  if ("-" === n6 && (s8 > 12 || 12 === s8 && 0 !== i10)) throw new s({ actual: e5, message: `temporal-fmt: offset "${e5}" exceeds the maximum supported negative UTC offset of -12:00.` });
  return `${n6}${a12}:${r6}`;
}
function I2(e5, t5, n6) {
  e5[t5] = n6;
}
function q(e5, t5, n6, o8, r6) {
  const s8 = x(o8);
  switch (t5) {
    case "yyyy":
    case "y":
      I2(e5, "year", Number(n6));
      break;
    case "yy":
      I2(e5, "twoDigitYear", Number(n6));
      break;
    case "MM":
    case "M":
      I2(e5, "month", Number(n6));
      break;
    case "MMMM":
      I2(e5, "month", s8.monthLong.indexOf(n6) + 1);
      break;
    case "MMM":
      I2(e5, "month", s8.monthShort.indexOf(n6) + 1);
      break;
    case "dd":
    case "d":
      I2(e5, "day", Number(n6));
      break;
    case "EEEE":
      I2(e5, "weekdayRaw", n6), I2(e5, "weekdayExpected", s8.weekdayLong.indexOf(n6) + 1);
      break;
    case "EEE":
      I2(e5, "weekdayRaw", n6), I2(e5, "weekdayExpected", s8.weekdayShort.indexOf(n6) + 1);
      break;
    case "HH":
    case "H":
      I2(e5, "hour", Number(n6));
      break;
    case "hh":
    case "h":
      I2(e5, "hour12", Number(n6));
      break;
    case "mm":
    case "m":
      I2(e5, "minute", Number(n6));
      break;
    case "ss":
    case "s":
      I2(e5, "second", Number(n6));
      break;
    case "S":
    case "SS":
    case "SSS":
    case "SSSS":
    case "SSSSS":
    case "SSSSSS":
    case "SSSSSSS":
    case "SSSSSSSS":
    case "SSSSSSSSS": {
      const t6 = Number(n6.padEnd(9, "0"));
      I2(e5, "millisecond", Math.floor(t6 / 1e6)), I2(e5, "microsecond", Math.floor(t6 / 1e3) % 1e3), I2(e5, "nanosecond", t6 % 1e3);
      break;
    }
    case "a": {
      const t6 = s8.dayPeriod.findIndex((e6) => e6.toLowerCase() === n6.toLowerCase());
      if (t6 < 0) throw new Error(`temporal-fmt: unknown day period "${n6}" for locale "${o8}".`);
      I2(e5, "dayPeriodRaw", n6), I2(e5, "isPM", 1 === t6);
      break;
    }
    case "zzz":
      I2(e5, "timeZoneId", n6);
      break;
    case "X":
    case "XX":
    case "XXX":
    case "x":
    case "xx":
    case "xxx":
      I2(e5, "offsetString", C(n6, t5));
      break;
    case "Q":
      I2(e5, "quarter", Number(n6));
      break;
    case "QQQ":
      I2(e5, "quarter", Number(n6.slice(1)));
  }
}
function Y(e5, t5) {
  const n6 = t5.indexOf("d");
  if (-1 !== n6) {
    const t6 = e5.filter((e6) => e6[n6] <= 12);
    if (t6.length > 0) return t6[0];
  }
  return e5[0];
}
var _ = /* @__PURE__ */ Symbol("FAST_PARSE_MISS");
function G(n6, o8, u12 = {}) {
  const c13 = u12 ?? {};
  if (n6.length > a4) throw new t2({ format: n6, message: `temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${n6.length}).` });
  if (o8.length > e4) throw new t2({ input: o8, message: `temporal-fmt: input exceeds maximum length of ${e4} characters (got ${o8.length}).` });
  c13.parseNumberingSystem && (o8 = w3(o8, c13));
  const g9 = (function(t5, n7, o9) {
    if (o9.parseNumberingSystem || o9.lenient || void 0 !== o9.locale && o9.locale !== y2) return _;
    const a12 = l(), r6 = { overflow: "reject" };
    let m12;
    if ("yyyy-MM-dd" === t5) {
      if (m12 = /^(-?\d{4,})-(\d{2})-(\d{2})$/.exec(n7), !m12) return _;
      const e5 = Number(m12[2]), o10 = Number(m12[3]);
      if (e5 < 1 || e5 > 12 || o10 < 1 || o10 > 31) return _;
      try {
        return a12.PlainDate.from({ year: Number(m12[1]), month: Number(m12[2]), day: Number(m12[3]) }, r6);
      } catch (e6) {
        throw new n2({ input: n7, format: t5, message: `input "${n7}" doesn't describe a valid date/time: ${e6.message}` });
      }
    }
    if ("MM/dd/yyyy" === t5) {
      if (m12 = /^(\d{1,2})\/(\d{1,2})\/(-?\d{4,})$/.exec(n7), !m12) return _;
      const e5 = Number(m12[1]), o10 = Number(m12[2]);
      if (e5 < 1 || e5 > 12 || o10 < 1 || o10 > 31) return _;
      try {
        return a12.PlainDate.from({ year: Number(m12[3]), month: Number(m12[1]), day: Number(m12[2]) }, r6);
      } catch (e6) {
        throw new n2({ input: n7, format: t5, message: `input "${n7}" doesn't describe a valid date/time: ${e6.message}` });
      }
    }
    if ("HH:mm:ss.SSS" === t5) {
      if (m12 = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/.exec(n7), !m12) return _;
      if (Number(m12[1]) > 23 || Number(m12[2]) > 59 || Number(m12[3]) > 59) return _;
      try {
        return a12.PlainTime.from({ hour: Number(m12[1]), minute: Number(m12[2]), second: Number(m12[3]), millisecond: Number(m12[4]) }, r6);
      } catch (e5) {
        throw new n2({ input: n7, format: t5, message: `input "${n7}" doesn't describe a valid time: ${e5.message}` });
      }
    }
    if ("hh:mm:ss a" === t5) {
      if (m12 = /^(\d{2}):(\d{2}):(\d{2}) ([AaPp][Mm])$/.exec(n7), !m12) return _;
      const e5 = Number(m12[1]), o10 = Number(m12[2]), s8 = Number(m12[3]);
      if (e5 < 1 || e5 > 12 || o10 > 59 || s8 > 59) return _;
      const i10 = "PM" === m12[4].toUpperCase();
      try {
        return a12.PlainTime.from({ hour: e5 % 12 + (i10 ? 12 : 0), minute: o10, second: s8 }, r6);
      } catch (e6) {
        throw new n2({ input: n7, format: t5, message: `input "${n7}" doesn't describe a valid time: ${e6.message}` });
      }
    }
    if ("yyyy-MM-dd'T'HH:mm:ssxxx'['zzz']'" === t5) {
      if (m12 = /^(-?\d{4,})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})([+-]\d{2}:?\d{2})\[([A-Za-z_][A-Za-z0-9_+\-/]*)\]$/.exec(n7), !m12) return _;
      if (!N(m12[8])) throw new i({ input: n7, format: t5, actual: m12[8], reason: "not a recognized IANA time zone identifier" });
      const e5 = Number(m12[2]), o10 = Number(m12[3]), r7 = Number(m12[4]), u13 = Number(m12[5]), c14 = Number(m12[6]), h12 = m12[7].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2"), l11 = h12[0], g10 = Number(h12.slice(1, 3)), p10 = Number(h12.slice(4, 6));
      if (g10 > 14 || p10 > 59 || "+" === l11 && 14 === g10 && 0 !== p10 || "-" === l11 && 12 === g10 && 0 !== p10) return _;
      if (e5 < 1 || e5 > 12 || o10 < 1 || o10 > 31 || r7 > 23 || u13 > 59 || c14 > 59) return _;
      try {
        const i10 = { overflow: "reject", offset: "prefer" }, f12 = a12.ZonedDateTime.from({ year: Number(m12[1]), month: e5, day: o10, hour: r7, minute: u13, second: c14, timeZone: m12[8], offset: h12 }, i10);
        if (f12.hour !== r7 || f12.minute !== u13 || f12.second !== c14) throw new n2({ input: n7, format: t5, message: `"${m12[8]}" has no such wall-clock time on this date` });
        if (f12.offset !== h12) throw new r({ input: n7, format: t5, message: `has both a "zzz" zone (${m12[8]}) and an offset token (${h12}), but the zone's actual offset is ${f12.offset}` });
        return f12;
      } catch (e6) {
        if (e6 instanceof e2) throw e6;
        throw new n2({ input: n7, format: t5, reason: e6.message });
      }
    }
    if ("yyyy-MM-dd HH:mm:ss" === t5 || "yyyy-MM-dd'T'HH:mm:ss.SSS" === t5) {
      if (m12 = ("yyyy-MM-dd HH:mm:ss" === t5 ? /^(-?\d{4,})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/ : /^(-?\d{4,})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/).exec(n7), !m12) return _;
      const e5 = Number(m12[2]), o10 = Number(m12[3]), s8 = Number(m12[4]), i10 = Number(m12[5]), f12 = Number(m12[6]);
      if (e5 < 1 || e5 > 12 || o10 < 1 || o10 > 31 || s8 > 23 || i10 > 59 || f12 > 59) return _;
      try {
        const e6 = { year: Number(m12[1]), month: Number(m12[2]), day: Number(m12[3]), hour: Number(m12[4]), minute: Number(m12[5]), second: Number(m12[6]) };
        return "yyyy-MM-dd'T'HH:mm:ss.SSS" === t5 && (e6.millisecond = Number(m12[7])), a12.PlainDateTime.from(e6, r6);
      } catch (e6) {
        throw new n2({ input: n7, format: t5, message: `input "${n7}" doesn't describe a valid date/time: ${e6.message}` });
      }
    }
    return _;
  })(n6, o8, c13);
  if (g9 !== _) return g9;
  const y12 = c13.locale ?? y2, $5 = (function(e5) {
    k(e5);
    const t5 = E(e5);
    if (U.has(t5)) return U.get(t5);
    if (U.size >= 500) {
      const e6 = U.keys().next().value;
      void 0 !== e6 && U.delete(e6);
    }
    let n7;
    const o9 = t5.split("-"), a12 = o9.indexOf("u"), r6 = -1 === a12 ? -1 : o9.indexOf("ca", a12 + 1);
    if (-1 !== r6 && r6 + 1 < o9.length) {
      const e6 = new Intl.DateTimeFormat(t5).resolvedOptions().calendar;
      n7 = "gregory" === e6 ? void 0 : e6;
    }
    return U.set(t5, n7), n7;
  })(y12), k10 = R(n6, y12), b10 = k10.regex.exec(o8);
  if (!b10) throw new r({ input: o8, format: n6, reason: "no valid pattern matches the format string and input shape", message: "temporal-fmt: no valid pattern matches the format string and input shape" });
  if (0 === k10.groups.length) throw new r({ format: n6, reason: `format string "${n6}" has no tokens \u2014 nothing to parse into a value.`, message: `temporal-fmt: format string "${n6}" has no tokens \u2014 nothing to parse into a value.` });
  for (const { name: e5, token: t5 } of k10.groups) if ("zzz" === t5 && !N(b10.groups[e5])) throw new i({ input: o8, format: n6, actual: b10.groups[e5], reason: "not a recognized IANA time zone identifier" });
  const x7 = /* @__PURE__ */ new Map();
  for (const e5 of k10.ambiguousRuns) {
    const t5 = b10.groups[e5.groupName], a12 = D(t5, e5.tokens);
    if (0 === a12.length) throw new r({ input: o8, format: n6, reason: "no valid pattern matches the format string and input shape", message: "temporal-fmt: no valid pattern matches the format string and input shape" });
    if (a12.length > 1) {
      if (!c13.lenient) throw new l2({ input: o8, format: n6, message: `temporal-fmt: "${t5}" in format string "${n6}" is ambiguous \u2014 ${a12.length} different ways to read tokens "${e5.tokens.join("")}" (with no separator between them) are all individually valid (e.g. ${JSON.stringify(a12[0])} vs ${JSON.stringify(a12[1])}). parse() won't guess; add a separator between these tokens, or use their padded form (e.g. "MM" instead of "M") so each one has a fixed width. Pass { lenient: true } to opt into a documented heuristic that picks one.` });
      const r6 = Y(a12, e5.tokens);
      e5.groupNames.forEach((e6, t6) => x7.set(e6, String(r6[t6])));
    } else e5.groupNames.forEach((e6, t6) => x7.set(e6, String(a12[0][t6])));
  }
  const v8 = {};
  for (const { name: e5, token: t5 } of k10.groups) q(v8, t5, x7.get(e5) ?? b10.groups[e5], y12);
  const M6 = (function(e5) {
    if (void 0 !== e5.year && void 0 !== e5.twoDigitYear) throw new t2({ message: 'temporal-fmt: format string mixes a full-year token ("yyyy"/"y") with the two-digit "yy" token.' });
    return void 0 !== e5.year ? e5.year : void 0 !== e5.twoDigitYear ? e5.twoDigitYear <= 68 ? 2e3 + e5.twoDigitYear : 1900 + e5.twoDigitYear : void 0;
  })(v8), z5 = (function(e5, t5) {
    if (void 0 !== e5.hour && void 0 !== e5.hour12) throw new t2({ format: t5, message: `temporal-fmt: format string "${t5}" mixes a 24-hour token ("HH"/"H") with a 12-hour token ("hh"/"h").` });
    if (void 0 !== e5.hour) {
      if (void 0 !== e5.dayPeriodRaw) throw new t2({ format: t5, message: `temporal-fmt: format string "${t5}" mixes a 24-hour token ("HH"/"H") with a day-period token ("a"). Both describe the same field; use one or the other, not both.` });
      return e5.hour;
    }
    if (void 0 !== e5.hour12) {
      if (void 0 === e5.isPM) throw new t2({ format: t5, message: `temporal-fmt: format string "${t5}" uses a 12-hour token ("hh"/"h") without an "a" token, so parse() can't tell AM from PM.` });
      return e5.hour12 % 12 + (e5.isPM ? 12 : 0);
    }
  })(v8, n6), { month: E7, day: X3, minute: H3, second: P4, millisecond: T5, microsecond: Z2, nanosecond: A4, timeZoneId: L3, offsetString: O5, weekdayExpected: Q2, weekdayRaw: j7, quarter: C2 } = v8, I7 = void 0 !== M6 && void 0 !== E7 && void 0 !== X3;
  if ((void 0 !== M6 || void 0 !== E7 || void 0 !== X3) && !I7) throw new n2({ format: n6, message: `temporal-fmt: format string "${n6}" has an incomplete date \u2014 year, month, and day tokens must all be present together.` });
  const G2 = void 0 !== z5 || void 0 !== H3 || void 0 !== P4 || void 0 !== T5;
  if (!(void 0 === L3 || I7 && G2)) throw new t2({ format: n6, message: `temporal-fmt: format string "${n6}" has a "zzz" token but needs a full date and time to build a ZonedDateTime.` });
  if (!(void 0 === O5 || I7 && G2)) throw new t2({ format: n6, message: `temporal-fmt: format string "${n6}" has an offset token (X/XX/XXX/x/xx/xxx) but needs a full date and time to build a ZonedDateTime.` });
  if (void 0 !== Q2 && !I7) throw new t2({ format: n6, message: `temporal-fmt: format string "${n6}" has a weekday token ("EEEE"/"EEE") but needs a full date to validate it against.` });
  if (!I7 && !G2) throw new t2({ format: n6, message: `temporal-fmt: format string "${n6}" has no date or time tokens to parse.` });
  const J2 = l(), F3 = { hour: z5 ?? 0, minute: H3 ?? 0, second: P4 ?? 0, millisecond: T5 ?? 0, microsecond: Z2 ?? 0, nanosecond: A4 ?? 0 }, B3 = $5 ? { calendar: $5 } : {}, K3 = { overflow: "reject" };
  let V2;
  try {
    if (void 0 !== L3) {
      const e5 = { overflow: "reject", offset: "prefer" };
      if (V2 = J2.ZonedDateTime.from({ year: M6, month: E7, day: X3, ...F3, ...B3, timeZone: L3, ...void 0 !== O5 ? { offset: O5 } : {} }, e5), void 0 !== O5) {
        const e6 = V2;
        if (e6.hour !== F3.hour || e6.minute !== F3.minute || e6.second !== F3.second) throw new n2({ input: o8, format: n6, message: `"${L3}" has no such wall-clock time on this date \u2014 it falls in a DST gap, not an ambiguous or valid instant.` });
        const t5 = e6.offset;
        if (t5 !== O5) throw new r({ input: o8, format: n6, message: `has both a "zzz" zone (${L3}) and an offset token (${O5}), but the zone's actual offset at this date/time is ${t5}, not ${O5}.` });
      }
    } else {
      if (void 0 !== O5) throw new r({ input: o8, format: n6, message: `format string "${n6}" has an offset token but no "zzz" zone token. An offset does not identify a time zone by itself \u2014 add "zzz" to the pattern, or parse into a PlainDateTime/PlainDate/PlainTime if a zone isn't needed.` });
      V2 = I7 && G2 ? J2.PlainDateTime.from({ year: M6, month: E7, day: X3, ...F3, ...B3 }, K3) : I7 ? J2.PlainDate.from({ year: M6, month: E7, day: X3, ...B3 }, K3) : J2.PlainTime.from(F3, K3);
    }
  } catch (e5) {
    throw new n2({ input: o8, format: n6, message: `temporal-fmt: "${o8}" doesn't describe a valid date/time for format "${n6}": ${e5.message}` });
  }
  if (void 0 !== Q2) {
    const e5 = V2.dayOfWeek;
    if (e5 !== Q2) {
      const t5 = x(y12);
      throw new n2({ input: o8, format: n6, message: `temporal-fmt: "${j7}" doesn't match the actual weekday (${t5.weekdayLong[e5 - 1]}) for the parsed date.` });
    }
  }
  if (void 0 !== C2 && void 0 !== E7) {
    const e5 = Math.ceil(E7 / 3);
    if (C2 !== e5) throw new n2({ format: n6, message: `temporal-fmt: format string "${n6}" contains a quarter token (Q/QQQ) whose value (Q${C2}) disagrees with the parsed month's actual quarter \u2014 month ${E7} is in Q${e5}.` });
  }
  return V2;
}
function J(e5, t5, n6 = {}) {
  try {
    return { ok: true, value: G(e5, t5, n6) };
  } catch (n7) {
    return n7 instanceof e2 ? { ok: false, error: n7 } : { ok: false, error: h(n7, { input: t5, format: e5 }) };
  }
}
function F(e5, t5, n6 = {}) {
  try {
    return G(e5, t5, n6);
  } catch {
    return;
  }
}
function B(n6, o8, a12 = {}) {
  const d12 = a12 ?? {};
  if (n6.length > a4) throw new t2({ format: n6, message: `temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${n6.length}).` });
  if (o8.length > e4) throw new t2({ input: o8, message: `temporal-fmt: input exceeds maximum length of ${e4} characters (got ${o8.length}).` });
  d12.parseNumberingSystem && (o8 = w3(o8, d12));
  const f12 = R(n6, d12.locale ?? y2), u12 = f12.regex.exec(o8);
  if (!u12) throw new r({ input: o8, format: n6, reason: "no valid pattern matches the format string and input shape", message: "temporal-fmt: no valid pattern matches the format string and input shape" });
  if (0 === f12.groups.length) throw new r({ format: n6, reason: `format string "${n6}" has no tokens \u2014 nothing to parse into a value.`, message: `temporal-fmt: format string "${n6}" has no tokens \u2014 nothing to parse into a value.` });
  for (const { name: e5, token: t5 } of f12.groups) if ("zzz" === t5 && !N(u12.groups[e5])) throw new i({ input: o8, format: n6, actual: u12.groups[e5], reason: "not a recognized IANA time zone identifier" });
  const c13 = /* @__PURE__ */ new Map();
  for (const e5 of f12.ambiguousRuns) {
    const t5 = u12.groups[e5.groupName], a13 = D(t5, e5.tokens);
    if (0 === a13.length) throw new r({ input: o8, format: n6, reason: "no valid pattern matches the format string and input shape", message: "temporal-fmt: no valid pattern matches the format string and input shape" });
    if (a13.length > 1) {
      if (!d12.lenient) throw new l2({ input: o8, format: n6, message: `temporal-fmt: "${t5}" in format string "${n6}" is ambiguous \u2014 ${a13.length} different ways to read tokens "${e5.tokens.join("")}" (with no separator between them) are all individually valid (e.g. ${JSON.stringify(a13[0])} vs ${JSON.stringify(a13[1])}). parse() won't guess; add a separator between these tokens, or use their padded form (e.g. "MM" instead of "M") so each one has a fixed width. Pass { lenient: true } to opt into a documented heuristic that picks one.` });
      const r6 = Y(a13, e5.tokens);
      e5.groupNames.forEach((e6, t6) => c13.set(e6, String(r6[t6])));
    } else e5.groupNames.forEach((e6, t6) => c13.set(e6, String(a13[0][t6])));
  }
  const h12 = [], l11 = u12.indices, g9 = l11?.groups;
  let p10 = 0;
  for (const { name: e5, token: t5 } of f12.groups) {
    const n7 = c13.get(e5) ?? u12.groups[e5], o9 = !c13.has(e5) && g9?.[e5], a13 = o9 ? o9[0] : (u12.index ?? 0) + p10;
    h12.push({ token: t5, raw: n7, position: a13 }), p10 += n7.length;
  }
  return h12;
}
function K(t5, n6 = {}) {
  const o8 = n6 ?? {};
  if (t5.length > a4) throw new t2({ format: t5, message: `temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${t5.length}).` });
  const a12 = o8.locale ?? y2, s8 = R(t5, a12);
  return { formatStr: t5, pattern: s8, parse: (e5, n7 = {}) => G(t5, e5, { locale: a12, ...n7 }), safeParse: (e5, n7 = {}) => J(t5, e5, { locale: a12, ...n7 }), tryParse: (e5, n7 = {}) => F(t5, e5, { locale: a12, ...n7 }), parseToParts: (e5, n7 = {}) => B(t5, e5, { locale: a12, ...n7 }) };
}

// node_modules/temporal-fmt/dist/calendarUtils.js
function o4(e5, n6) {
  for (const t5 of n6) if ("number" != typeof e5[t5]) throw new Error(`temporal-fmt: calendar helper requires "${String(t5)}", which this value doesn't have. Pass a Temporal.PlainDate / PlainDateTime / ZonedDateTime.`);
}
function a5(n6) {
  o4(n6, ["year", "month"]);
  const { year: t5, month: r6 } = n6;
  if (!Number.isInteger(r6) || r6 < 1 || r6 > 12) throw new Error(`temporal-fmt: daysInMonth() month must be an integer from 1 to 12 (got ${String(r6)}).`);
  if (!Number.isInteger(t5)) throw new Error(`temporal-fmt: daysInMonth() year must be an integer (got ${String(t5)}).`);
  return 2 === r6 && n3(t5) ? 29 : [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][r6 - 1];
}
function m5(n6) {
  return o4(n6, ["year"]), n3(n6.year) ? 366 : 365;
}
function i3(e5) {
  return 12;
}
function u6(n6) {
  return o4(n6, ["year"]), n3(n6.year);
}
function y4(e5) {
  return false;
}
function d4(e5) {
  return o4(e5, ["year", "month", "day"]), r2(e5.year, e5.month, e5.day);
}
function f5(e5) {
  const n6 = e5.dayOfWeek;
  if (!Number.isInteger(n6) || n6 < 1 || n6 > 7) throw new Error(`temporal-fmt: dayOfWeek must use Temporal's ISO numbering 1 (Mon) through 7 (Sun) \u2014 got ${String(n6)}. (JS Date#getDay() uses 0=Sun..6=Sat: use dayOfWeek || 7, or dayOfWeekFromCivil().)`);
  return n6;
}
function s3(e5) {
  return o4(e5, ["year", "month", "day", "dayOfWeek"]), a3(e5.year, e5.month, e5.day, f5(e5)).week;
}
function h5(e5) {
  return o4(e5, ["year", "month", "day", "dayOfWeek"]), a3(e5.year, e5.month, e5.day, f5(e5)).isoYear;
}
function c4(e5, n6 = {}) {
  o4(e5, ["month"]);
  const t5 = n6.startMonth ?? 1;
  if ((function(e6) {
    if (!Number.isInteger(e6) || e6 < 1 || e6 > 12) throw new Error(`temporal-fmt: getQuarter's startMonth must be an integer from 1 to 12 (got ${e6}).`);
  })(t5), 1 === t5) return Math.ceil(e5.month / 3);
  const r6 = (e5.month - t5 + 12) % 12 + 1;
  return Math.ceil(r6 / 3);
}
function l5(e5) {
  return o4(e5, ["month"]), e5.month;
}
function p4(e5) {
  return o4(e5, ["dayOfWeek"]), f5(e5);
}
var g4 = /* @__PURE__ */ new Set(["day", "month", "quarter", "year", "hour", "minute", "second"]);
function b4(e5, n6) {
  if ("string" != typeof e5 || !g4.has(e5)) throw new Error(`temporal-fmt: ${n6}() unit must be one of day|month|quarter|year|hour|minute|second (got ${String(e5)}).`);
}
function w4(e5) {
  return e5 - (e5 - 1) % 3;
}
function O2(e5) {
  return "day" === e5 || "month" === e5 || "quarter" === e5 || "year" === e5;
}
function k5(e5) {
  "number" == typeof e5.dayOfWeek && "number" == typeof e5.year && "number" == typeof e5.month && "number" == typeof e5.day && (e5.dayOfWeek = u2(e5.year, e5.month, e5.day));
}
function S2(e5, n6) {
  b4(n6, "startOf");
  const t5 = { ...I3(e5) };
  return "year" === n6 ? (t5.month = 1, t5.day = 1) : "quarter" === n6 ? (t5.month = w4(t5.month), t5.day = 1) : "month" === n6 && (t5.day = 1), k5(t5), O2(n6) ? (t5.hour = 0, t5.minute = 0, t5.second = 0, t5.millisecond = 0) : "hour" === n6 ? (t5.minute = 0, t5.second = 0, t5.millisecond = 0) : "minute" === n6 ? (t5.second = 0, t5.millisecond = 0) : "second" === n6 && (t5.millisecond = 0), t5;
}
function W(e5, n6) {
  b4(n6, "endOf");
  const t5 = { ...I3(e5) };
  return "year" === n6 ? (t5.month = 12, t5.day = a5({ year: t5.year, month: 12 })) : "quarter" === n6 ? (t5.month = w4(t5.month) + 2, t5.day = a5({ year: t5.year, month: t5.month })) : "month" === n6 && (t5.day = a5({ year: t5.year, month: t5.month })), k5(t5), O2(n6) ? (t5.hour = 23, t5.minute = 59, t5.second = 59, t5.millisecond = 999) : "hour" === n6 ? (t5.minute = 59, t5.second = 59, t5.millisecond = 999) : "minute" === n6 ? (t5.second = 59, t5.millisecond = 999) : "second" === n6 && (t5.millisecond = 999), t5;
}
function I3(e5) {
  if ("object" != typeof e5 || null === e5) throw new Error(`temporal-fmt: expected a date-carrying Temporal value, got ${String(e5)}.`);
  const n6 = e5, t5 = {};
  if ("number" == typeof n6.year && (t5.year = n6.year), "number" == typeof n6.month && (t5.month = n6.month), "number" == typeof n6.day && (t5.day = n6.day), "number" == typeof n6.hour && (t5.hour = n6.hour), "number" == typeof n6.minute && (t5.minute = n6.minute), "number" == typeof n6.second && (t5.second = n6.second), "number" == typeof n6.millisecond && (t5.millisecond = n6.millisecond), "number" == typeof n6.dayOfWeek && (t5.dayOfWeek = n6.dayOfWeek), "string" == typeof n6.calendarId && (t5.calendarId = n6.calendarId), void 0 === t5.year || void 0 === t5.month || void 0 === t5.day) throw new Error("temporal-fmt: value is missing year/month/day fields \u2014 pass a Temporal.PlainDate / PlainDateTime / ZonedDateTime.");
  return t5;
}

// node_modules/temporal-fmt/dist/chunk-FIinBo_k.js
var c5 = { y: { longSingular: "year", longPlural: "years", shortSingular: "yr", shortPlural: "yrs", field: "years", intlUnit: "year" }, o: { longSingular: "month", longPlural: "months", shortSingular: "mo", shortPlural: "mos", field: "months", intlUnit: "month" }, w: { longSingular: "week", longPlural: "weeks", shortSingular: "wk", shortPlural: "wks", field: "weeks", intlUnit: "week" }, d: { longSingular: "day", longPlural: "days", shortSingular: "d", shortPlural: "d", field: "days", intlUnit: "day" }, h: { longSingular: "hour", longPlural: "hours", shortSingular: "h", shortPlural: "h", field: "hours", intlUnit: "hour" }, m: { longSingular: "minute", longPlural: "minutes", shortSingular: "m", shortPlural: "m", field: "minutes", intlUnit: "minute" }, s: { longSingular: "second", longPlural: "seconds", shortSingular: "s", shortPlural: "s", field: "seconds", intlUnit: "second" }, S: { longSingular: "millisecond", longPlural: "milliseconds", shortSingular: "ms", shortPlural: "ms", field: "milliseconds", intlUnit: "millisecond" } };
var h6 = Object.keys(c5).flatMap((n6) => [n6 + n6 + n6, n6 + n6, n6]).sort((n6, e5) => e5.length - n6.length);
function d5(n6, e5) {
  const t5 = n6[n6.length - 1];
  t5 && "literal" === t5.kind ? t5.value += e5 : n6.push({ kind: "literal", value: e5 });
}
function m6(n6, e5) {
  const t5 = n6[e5];
  if (null == t5) return 0;
  if ("number" == typeof t5 && Number.isFinite(t5)) return t5;
  const o8 = Number(t5);
  if (!Number.isFinite(o8)) throw new Error(`temporal-fmt: duration field "${e5}" is not a finite number (got ${String(t5)}).`);
  return o8;
}
var f6 = /* @__PURE__ */ new Map();
function g5(n6, e5, t5) {
  const i10 = `${E(n6)}|${e5}|${t5}`, a12 = f6.get(i10);
  if (a12) return a12;
  if (f6.size >= 200) {
    const n7 = f6.keys().next().value;
    void 0 !== n7 && f6.delete(n7);
  }
  let u12;
  try {
    u12 = new Intl.NumberFormat(w(n6), { style: "unit", unit: e5, unitDisplay: t5 });
  } catch (e6) {
    throw new m({ actual: n6, reason: e6.message });
  }
  return f6.set(i10, u12), u12;
}
function p5(n6, e5, t5 = {}) {
  return w5(n6, e5, t5).map((n7) => n7.value).join("");
}
function w5(e5, o8, r6 = {}) {
  const s8 = r6 ?? {};
  if (null === e5 || "object" != typeof e5) throw new Error(`temporal-fmt: formatDuration() expects a Temporal.Duration or a plain field bag, got ${String(e5)}.`);
  if (o8.length > a4) throw new Error(`temporal-fmt: duration format string exceeds maximum length of ${a4} characters (got ${o8.length}).`);
  const i10 = true === s8.showZeroValues, a12 = s8.locale, u12 = void 0 !== a12, l11 = (function(n6) {
    const e6 = [];
    let o9 = 0;
    for (; o9 < n6.length; ) {
      const r7 = n6[o9];
      if ("'" === r7) {
        if ("'" === n6[o9 + 1]) {
          d5(e6, "'"), o9 += 2;
          continue;
        }
        let r8 = o9 + 1, s10 = "", i11 = false;
        for (; r8 < n6.length; ) {
          if ("'" === n6[r8]) {
            if ("'" === n6[r8 + 1]) {
              s10 += "'", r8 += 2;
              continue;
            }
            i11 = true, r8 += 1;
            break;
          }
          s10 += n6[r8], r8 += 1;
        }
        if (!i11) throw new t2({ format: n6, reason: "unterminated quote" });
        d5(e6, s10), o9 = r8;
        continue;
      }
      const s9 = h6.find((e7) => n6.startsWith(e7, o9));
      if (s9) {
        if (n6[o9 + s9.length] === s9[0]) throw new t2({ format: n6, token: s9[0].repeat(4), reason: `token runs longer than three characters are not duration tokens (max is '${s9[0].repeat(3)}')` });
        const r8 = s9[0], i11 = 1 === s9.length ? "numeric" : 2 === s9.length ? "short" : "long";
        e6.push({ kind: "token", value: s9, unit: r8, form: i11 }), o9 += s9.length;
        continue;
      }
      d5(e6, r7), o9 += 1;
    }
    return e6;
  })(o8), f12 = [];
  for (const n6 of l11) {
    if ("literal" === n6.kind) {
      f12.push({ kind: "literal", value: n6.value });
      continue;
    }
    const t5 = c5[n6.unit];
    if (!t5) throw new Error(`temporal-fmt: unknown duration token "${n6.value}"`);
    const o9 = m6(e5, t5.field);
    if (0 !== o9 || i10) if ("numeric" !== n6.form) {
      if (u12) {
        const e6 = "short" === n6.form ? "short" : "long", r7 = g5(a12, t5.intlUnit, e6);
        f12.push({ kind: "token", value: r7.format(o9), token: n6.value });
        continue;
      }
      "short" === n6.form ? f12.push({ kind: "token", value: o9 + (1 === o9 || -1 === o9 ? t5.shortSingular : t5.shortPlural), token: n6.value }) : f12.push({ kind: "token", value: o9 + " " + (1 === o9 || -1 === o9 ? t5.longSingular : t5.longPlural), token: n6.value });
    } else f12.push({ kind: "token", value: String(o9), token: n6.value });
    else f12.push({ kind: "token", value: "", token: n6.value });
  }
  return f12;
}
var y5 = { day: 864e5, hour: 36e5, minute: 6e4, second: 1e3, millisecond: 1 };
function k6(n6, e5) {
  const t5 = e5 ?? {};
  if ("string" != typeof t5.unit || !Object.prototype.hasOwnProperty.call(y5, t5.unit)) throw new Error(`temporal-fmt: round() unit must be one of day|hour|minute|second|millisecond (got ${String(t5.unit)}).`);
  const o8 = I3(n6), r6 = t5.mode ?? "nearest", s8 = (t5.roundingIncrement ?? 1) * y5[t5.unit];
  if (s8 <= 0) throw new Error(`temporal-fmt: round() requires a positive roundingIncrement (got ${t5.roundingIncrement}).`);
  var i10;
  const l11 = (function(n7, e6, t6) {
    const o9 = n7 / t6;
    let r7;
    switch (e6) {
      case "nearest":
        r7 = Math.round(o9);
        break;
      case "floor":
        r7 = Math.floor(o9);
        break;
      case "ceil":
        r7 = Math.ceil(o9);
        break;
      case "trunc":
        r7 = Math.trunc(o9);
    }
    return r7 * t6;
  })(e3((i10 = o8).year, i10.month, i10.day) * y5.day + (i10.hour ?? 0) * y5.hour + (i10.minute ?? 0) * y5.minute + (i10.second ?? 0) * y5.second + (i10.millisecond ?? 0), r6, s8);
  return (function(n7, e6) {
    const t6 = y5.day, o9 = Math.floor(n7 / t6);
    let r7 = n7 - o9 * t6;
    r7 < 0 && (r7 += t6);
    const s9 = Math.floor(r7 / y5.hour), i11 = Math.floor(r7 % y5.hour / y5.minute), a12 = Math.floor(r7 % y5.minute / y5.second), u12 = r7 % y5.second, l12 = o9 + 719468, c13 = Math.trunc((l12 >= 0 ? l12 : l12 - 146096) / 146097), h12 = l12 - 146097 * c13, d12 = Math.floor((h12 - Math.floor(h12 / 1460) + Math.floor(h12 / 36524) - Math.floor(h12 / 146096)) / 365), m12 = d12 + 400 * c13, f12 = h12 - (365 * d12 + Math.floor(d12 / 4) - Math.floor(d12 / 100)), g9 = Math.floor((5 * f12 + 2) / 153), p10 = g9 < 10 ? g9 + 3 : g9 - 9;
    return { ...e6, year: p10 <= 2 ? m12 + 1 : m12, month: p10, day: f12 - Math.floor((153 * g9 + 2) / 5) + 1, hour: s9, minute: i11, second: a12, millisecond: u12 };
  })(l11, o8);
}
function b5(n6, e5, t5 = 1) {
  return k6(n6, { unit: e5, mode: "floor", roundingIncrement: t5 });
}
function $3(n6, e5, t5 = 1) {
  return k6(n6, { unit: e5, mode: "ceil", roundingIncrement: t5 });
}
function v3(n6, e5, t5 = 1) {
  return k6(n6, { unit: e5, mode: "trunc", roundingIncrement: t5 });
}
function S3(n6, e5, t5) {
  if (Number.isInteger(n6)) return BigInt(n6) * e5;
  const o8 = n6 * Number(e5);
  if (Number.isFinite(o8)) {
    const n7 = Math.round(o8), e6 = Math.abs(o8) * 2 ** -50;
    if (Number.isSafeInteger(n7) && Math.abs(n7 - o8) <= e6) return BigInt(n7);
  }
  throw new d({ reason: `field "${t5}" (${n6}) cannot be converted to nanoseconds exactly \u2014 the value is either too large for a fractional unit or finer than a nanosecond; use smaller units` });
}
var M2 = { years: 0n, months: 0n, weeks: 0n, days: 86400000000000n, hours: 3600000000000n, minutes: 60000000000n, seconds: 1000000000n, milliseconds: 1000000n, microseconds: 1000n, nanoseconds: 1n };
function D2(n6, e5) {
  const t5 = e5 ?? {};
  if ("string" != typeof t5.unit || !Object.prototype.hasOwnProperty.call(M2, t5.unit)) throw new d({ reason: `roundDuration() unit must be one of days|hours|minutes|seconds|milliseconds|microseconds|nanoseconds (got ${String(t5.unit)})` });
  const o8 = t5.mode ?? "nearest", r6 = t5.roundingIncrement ?? 1;
  if ("number" != typeof r6 || !Number.isInteger(r6) || r6 < 1) throw new d({ reason: `temporal-fmt: roundDuration() requires a positive roundingIncrement (got ${String(r6)})` + (Number.isInteger(r6) ? "" : " \u2014 fractional increments aren't supported here (use round() for those)") });
  const s8 = BigInt(r6);
  if ("years" === (a12 = t5.unit) || "months" === a12 || "weeks" === a12) throw new Error(`temporal-fmt: roundDuration() to "${t5.unit}" requires a Temporal.Duration with a relativeTo \u2014 this helper operates on plain field bags without calendar context. Use Temporal.Duration.prototype.round() directly.`);
  var a12;
  let u12 = 0n;
  for (const e6 of ["days", "hours", "minutes", "seconds", "milliseconds", "microseconds", "nanoseconds"]) u12 += S3(n6[e6] ?? 0, M2[e6], e6);
  const l11 = s8 * M2[t5.unit], c13 = u12 < 0n ? -1n : 1n, h12 = u12 < 0n ? -u12 : u12, d12 = h12 / l11, m12 = h12 % l11;
  let f12;
  switch (o8) {
    case "nearest":
      f12 = 2n * m12 >= l11 ? d12 + 1n : d12;
      break;
    case "floor":
      f12 = c13 < 0n && m12 > 0n ? d12 + 1n : d12;
      break;
    case "ceil":
      f12 = c13 > 0n && m12 > 0n ? d12 + 1n : d12;
      break;
    case "trunc":
      f12 = d12;
  }
  const g9 = c13 * f12 * l11, p10 = { ...n6 };
  let w10 = g9;
  const y12 = ["days", "hours", "minutes", "seconds", "milliseconds", "microseconds", "nanoseconds"], k10 = y12.indexOf(t5.unit);
  for (let n7 = k10 + 1; n7 < y12.length; n7++) p10[y12[n7]] = 0;
  for (let n7 = 0; n7 <= k10; n7++) {
    const e6 = y12[n7], t6 = M2[e6];
    if (0n === t6) continue;
    const o9 = w10 / t6;
    w10 -= o9 * t6, p10[e6] = Number(o9);
  }
  return p10;
}
function P2(n6) {
  return n6.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function x4(n6, e5, t5 = {}) {
  return w5(n6, e5, t5).map((n7) => "token" === n7.kind ? { type: "token", value: n7.value, token: n7.token } : { type: "literal", value: n7.value });
}
function I4(n6) {
  if ("string" != typeof n6) throw new d({ input: String(n6), reason: "parseISODuration() expects a string" });
  if (n6.length > e4) throw new d({ input: n6, reason: `input exceeds maximum length of ${e4} characters (got ${n6.length})` });
  const t5 = /^(-)?P(?:(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(n6);
  if (!t5) throw new d({ input: n6, reason: "does not match ISO 8601 duration grammar ([-]P[n]Y[n]M[n]W[n]DT[n]H[n]M[n]S)" });
  if (t5.slice(2).every((n7) => void 0 === n7)) throw new d({ input: n6, reason: 'duration has no fields (use "P0D" for zero duration)' });
  const o8 = (n7) => void 0 === n7 ? 0 : Number(n7), r6 = (n7) => "-" === t5[1] && 0 !== n7 ? -n7 : n7, s8 = { years: o8(t5[2]), months: o8(t5[3]), weeks: o8(t5[4]), days: o8(t5[5]), hours: o8(t5[6]), minutes: o8(t5[7]), seconds: o8(t5[8]) };
  for (const [e5, t6] of Object.entries(s8)) if (!Number.isFinite(t6)) throw new d({ input: n6, reason: `duration field "${e5}" is not a finite number (got ${String(t6)})` });
  return { years: r6(s8.years), months: r6(s8.months), weeks: r6(s8.weeks), days: r6(s8.days), hours: r6(s8.hours), minutes: r6(s8.minutes), seconds: r6(s8.seconds) };
}
function N2(n6) {
  const e5 = { years: n6.years ?? 0, months: n6.months ?? 0, weeks: n6.weeks ?? 0, days: n6.days ?? 0, hours: n6.hours ?? 0, minutes: n6.minutes ?? 0, seconds: n6.seconds ?? 0, milliseconds: n6.milliseconds ?? 0, microseconds: n6.microseconds ?? 0, nanoseconds: n6.nanoseconds ?? 0 }, t5 = Object.values(e5).filter((n7) => 0 !== n7).map((n7) => n7 < 0 ? -1 : 1);
  if (t5.some((n7) => n7 < 0) && t5.some((n7) => n7 > 0)) throw new d({ reason: "mixed-sign durations cannot be represented in ISO 8601 \u2014 all nonzero fields must share one sign. Balance the duration first (balanceDuration) or negate it as a whole (subtractDuration)." });
  const o8 = t5.includes(-1), r6 = Math.abs(e5.years), s8 = Math.abs(e5.months), a12 = Math.abs(e5.weeks), u12 = Math.abs(e5.days), l11 = Math.abs(e5.hours), c13 = Math.abs(e5.minutes);
  for (const [n7, t6] of Object.entries(e5)) if ("number" != typeof t6 || !Number.isFinite(t6)) throw new d({ reason: `duration field "${n7}" is not a finite number (got ${String(t6)}).` });
  const h12 = 1e6 * Math.abs(e5.milliseconds) + 1e3 * Math.abs(e5.microseconds) + Math.abs(e5.nanoseconds);
  let d12 = null;
  if (0 !== e5.seconds || 0 !== h12) {
    const n7 = 1e9 * Math.abs(e5.seconds) + h12;
    if (!Number.isFinite(n7)) throw new d({ reason: `duration field "seconds" (${e5.seconds}) is too large to serialize as ISO 8601 nanoseconds` });
    const t6 = Math.floor(n7 / 1e9), o9 = n7 % 1e9;
    d12 = 0 === o9 ? String(t6) : `${t6}.${String(o9).padStart(9, "0").replace(/0+$/, "")}`;
  }
  const m12 = [(o8 ? "-" : "") + "P"];
  return r6 && m12.push(`${r6}Y`), s8 && m12.push(`${s8}M`), a12 && m12.push(`${a12}W`), u12 && m12.push(`${u12}D`), (l11 || c13 || null !== d12) && (m12.push("T"), l11 && m12.push(`${l11}H`), c13 && m12.push(`${c13}M`), null !== d12 && m12.push(`${d12}S`)), 1 === m12.length && m12.push("0D"), m12.join("");
}
function j2(n6, e5) {
  const t5 = n6[n6.length - 1];
  t5 && "literal" === t5.kind ? t5.value += e5 : n6.push({ kind: "literal", value: e5 });
}
var O3 = ["milliseconds", "millisecond", "seconds", "minutes", "hours", "months", "weeks", "years", "second", "minute", "hour", "month", "week", "year", "days", "day", "yrs", "yr", "hrs", "hr", "mins", "min", "secs", "sec", "mos", "mo", "wks", "wk", "ms", "d", "h", "m", "s"].sort((n6, e5) => e5.length - n6.length);
var T2 = /* @__PURE__ */ new Map();
function F2(n6) {
  const e5 = T2.get(n6);
  if (e5) return e5;
  const t5 = /* @__PURE__ */ new Set();
  for (const e6 of ["year", "month", "week", "day", "hour", "minute", "second", "millisecond"]) for (const o9 of ["short", "long"]) for (const r6 of [1, 2]) try {
    const s8 = new Intl.NumberFormat(n6, { style: "unit", unit: e6, unitDisplay: o9 }).format(r6).replace(/^[\d\s.,\u00A0\u202F\u2007\u2009']+/u, "").replace(/[\s\u00A0\u202F]+$/u, "");
    s8.length > 0 && s8.length <= 40 && /^\p{L}+$/u.test(s8) && t5.add(s8);
  } catch {
  }
  const o8 = [...t5].slice(0, 64);
  if (T2.size >= 32) {
    const n7 = T2.keys().next().value;
    void 0 !== n7 && T2.delete(n7);
  }
  return T2.set(n6, o8), o8;
}
var U2 = /* @__PURE__ */ new Map();
function E3(o8, r6, s8 = {}) {
  if ("string" != typeof o8 || "string" != typeof r6) throw new t2({ input: String(o8), format: String(r6), reason: "parseDuration() expects (input: string, formatStr: string[, options])" });
  if (r6.length > a4) throw new t2({ format: r6, reason: `format string exceeds maximum length of ${a4} characters (got ${r6.length})` });
  if (o8.length > e4) throw new t2({ input: o8, format: r6, reason: `input exceeds maximum length of ${e4} characters (got ${o8.length})` });
  const a12 = s8 ?? {}, u12 = `${a12.locale ?? ""}\0${r6}`;
  let l11 = U2.get(u12);
  if (!l11) {
    if (l11 = (function(n6, e5) {
      const o9 = (function(n7) {
        const e6 = ["y", "o", "w", "d", "h", "m", "s", "S"].flatMap((n8) => [n8 + n8 + n8, n8 + n8, n8]).sort((n8, e7) => e7.length - n8.length), o10 = [];
        let r8 = 0;
        for (; r8 < n7.length; ) {
          const s10 = n7[r8];
          if ("'" === s10) {
            if ("'" === n7[r8 + 1]) {
              j2(o10, "'"), r8 += 2;
              continue;
            }
            let e7 = r8 + 1, s11 = "", i12 = false;
            for (; e7 < n7.length; ) {
              if ("'" === n7[e7]) {
                if ("'" === n7[e7 + 1]) {
                  s11 += "'", e7 += 2;
                  continue;
                }
                i12 = true, e7 += 1;
                break;
              }
              s11 += n7[e7], e7 += 1;
            }
            if (!i12) throw new t2({ format: n7, reason: "unterminated quote" });
            j2(o10, s11), r8 = e7;
            continue;
          }
          const i11 = e6.find((e7) => n7.startsWith(e7, r8));
          if (i11) {
            if (n7[r8 + i11.length] === i11[0]) throw new t2({ format: n7, token: i11[0].repeat(4), reason: `token runs longer than three characters are not duration tokens (max is '${i11[0].repeat(3)}')` });
            o10.push({ kind: "token", value: i11, unit: i11[0] }), r8 += i11.length;
          } else j2(o10, s10), r8 += 1;
        }
        return o10;
      })(n6), r7 = [], s9 = (void 0 === e5 ? O3 : [.../* @__PURE__ */ new Set([...O3, ...F2(e5)])].sort((n7, e6) => e6.length - n7.length)).map(P2).join("|");
      let i10 = "", a13 = false;
      for (const e6 of o9) {
        if ("literal" === e6.kind) {
          i10 += P2(e6.value), a13 = false;
          continue;
        }
        if (a13) throw new t2({ format: n6, token: e6.value, reason: 'adjacent value tokens with no separating literal \u2014 the split between them is ambiguous. Add a separator (e.g. "h:mm", not "hmm") or quote the literal text.' });
        const o10 = e6.unit, u13 = 1 === e6.value.length ? "numeric" : 2 === e6.value.length ? "short" : "long", l12 = "y" === o10 ? "years" : "o" === o10 ? "months" : "w" === o10 ? "weeks" : "d" === o10 ? "days" : "h" === o10 ? "hours" : "m" === o10 ? "minutes" : "s" === o10 ? "seconds" : "S" === o10 ? "milliseconds" : null;
        if (null === l12) throw new t2({ format: n6, token: e6.value, reason: "unknown duration token" });
        i10 += "numeric" === u13 ? "(-?\\d+)" : `(\\d+)\\s*(?:${s9})?`, r7.push({ unit: l12, form: u13 }), a13 = true;
      }
      return { re: new RegExp(`^${i10}$`, "u"), groupSpecs: r7 };
    })(r6, a12.locale), U2.size >= 200) {
      const n6 = U2.keys().next().value;
      void 0 !== n6 && U2.delete(n6);
    }
    U2.set(u12, l11);
  }
  const c13 = l11.re.exec(o8);
  if (!c13) throw new t2({ input: o8, format: r6, reason: "does not match duration format" });
  const h12 = {};
  return l11.groupSpecs.forEach((n6, e5) => {
    const t5 = c13[e5 + 1], r7 = Number(t5);
    if (!Number.isFinite(r7)) throw new d({ input: o8, reason: `token for ${n6.unit} matched "${t5}" but isn't a finite number` });
    h12[n6.unit] = r7;
  }), h12;
}
function q2(n6) {
  const e5 = [["days", 86400000000000n], ["hours", 3600000000000n], ["minutes", 60000000000n], ["seconds", 1000000000n], ["milliseconds", 1000000n], ["microseconds", 1000n], ["nanoseconds", 1n]];
  let t5 = 0n;
  for (const [o9, r7] of e5) {
    const e6 = n6[o9];
    "number" == typeof e6 && (t5 += S3(e6, r7, o9));
  }
  const o8 = { ...n6 };
  let r6 = t5;
  for (const [n7, t6] of e5) {
    const e6 = r6 / t6;
    r6 -= e6 * t6, o8[n7] = Number(e6);
  }
  return o8;
}
function z2(n6, e5) {
  const t5 = { days: 86400000000000n, hours: 3600000000000n, minutes: 60000000000n, seconds: 1000000000n, milliseconds: 1000000n, microseconds: 1000n, nanoseconds: 1n };
  let o8 = 0n;
  for (const e6 of Object.keys(t5)) {
    const r7 = n6[e6];
    "number" == typeof r7 && (o8 += S3(r7, t5[e6], e6));
  }
  const r6 = t5[e5];
  if (!r6) throw new d({ reason: `totalDuration() does not support unit "${e5}" (calendar-bound units need a relativeTo)` });
  return Number(o8) / Number(r6);
}
function W2(n6, e5, t5) {
  const o8 = (n7) => 0 !== (n7.years ?? 0) || 0 !== (n7.months ?? 0) || 0 !== (n7.weeks ?? 0);
  if (!o8(n6) && !o8(e5)) {
    const t6 = B2(n6), o9 = B2(e5);
    return t6 < o9 ? -1 : t6 > o9 ? 1 : 0;
  }
  if (null == t5) throw new d({ reason: "compareDuration() needs a relativeTo reference (a Temporal.PlainDate / PlainDateTime / ZonedDateTime, or an ISO string) when either duration has calendar units (years/months/weeks) \u2014 their length depends on the calendar position they anchor to." });
  const r6 = l();
  if (!r6.Duration || "function" != typeof r6.Duration.compare) throw new d({ reason: "comparing calendar-bound durations needs a Temporal implementation with Duration.compare \u2014 call setTemporal() with one." });
  try {
    return r6.Duration.compare(n6, e5, { relativeTo: t5 });
  } catch (n7) {
    throw new d({ reason: `Temporal.Duration.compare failed: ${n7.message}` });
  }
}
function B2(n6) {
  const e5 = { days: 86400000000000n, hours: 3600000000000n, minutes: 60000000000n, seconds: 1000000000n, milliseconds: 1000000n, microseconds: 1000n, nanoseconds: 1n };
  let t5 = 0n;
  for (const o8 of Object.keys(e5)) {
    const r6 = n6[o8];
    "number" == typeof r6 && (t5 += S3(r6, e5[o8], o8));
  }
  return t5;
}
function A2(n6, e5) {
  const t5 = ["years", "months", "weeks", "days", "hours", "minutes", "seconds", "milliseconds", "microseconds", "nanoseconds"], o8 = {};
  for (const r6 of t5) o8[r6] = (n6[r6] ?? 0) + (e5[r6] ?? 0);
  return o8;
}
function H2(n6, e5) {
  return A2(n6, (function(n7) {
    const e6 = {};
    for (const t5 of Object.keys(n7)) e6[t5] = -(n7[t5] ?? 0);
    return e6;
  })(e5));
}

// node_modules/temporal-fmt/dist/chunk-BD8cTe9x.js
function r3(e5) {
  return I3(e5);
}
function t4(e5) {
  "number" == typeof e5.dayOfWeek && "number" == typeof e5.year && "number" == typeof e5.month && "number" == typeof e5.day && (e5.dayOfWeek = u2(e5.year, e5.month, e5.day));
}
function n4(s8, a12, o8) {
  if ("number" != typeof a12 || !Number.isInteger(a12)) throw new RangeError(`temporal-fmt: add() amount must be a whole number of ${o8} (got ${String(a12)}). Use Temporal.Duration arithmetic for sub-unit precision.`);
  let n6 = { ...r3(s8) };
  switch (o8) {
    case "years": {
      n6.year = (n6.year ?? 0) + a12;
      const s9 = a5({ year: n6.year, month: n6.month });
      n6.day > s9 && (n6.day = s9), t4(n6);
      break;
    }
    case "months": {
      const s9 = 12 * (n6.year ?? 0) + (n6.month ?? 1) - 1 + a12;
      n6.year = Math.floor(s9 / 12), n6.month = s9 - 12 * n6.year + 1;
      const o9 = a5({ year: n6.year, month: n6.month });
      n6.day > o9 && (n6.day = o9), t4(n6);
      break;
    }
    case "weeks":
      n6 = c6(n6, 7 * a12);
      break;
    case "days":
      n6 = c6(n6, a12);
      break;
    case "hours":
      n6 = u7(n6, 36e5 * a12);
      break;
    case "minutes":
      n6 = u7(n6, 6e4 * a12);
      break;
    case "seconds":
      n6 = u7(n6, 1e3 * a12);
      break;
    case "milliseconds":
      n6 = u7(n6, a12);
  }
  return n6;
}
function c6(e5, s8) {
  const o8 = e3(e5.year, e5.month, e5.day) + s8 + 719468, r6 = Math.trunc((o8 >= 0 ? o8 : o8 - 146096) / 146097), n6 = o8 - 146097 * r6, c13 = Math.floor((n6 - Math.floor(n6 / 1460) + Math.floor(n6 / 36524) - Math.floor(n6 / 146096)) / 365), u12 = c13 + 400 * r6, m12 = n6 - (365 * c13 + Math.floor(c13 / 4) - Math.floor(c13 / 100)), h12 = Math.floor((5 * m12 + 2) / 153), i10 = m12 - Math.floor((153 * h12 + 2) / 5) + 1, y12 = h12 < 10 ? h12 + 3 : h12 - 9, f12 = y12 <= 2 ? u12 + 1 : u12, l11 = { ...e5, year: f12, month: y12, day: i10 };
  return t4(l11), l11;
}
function u7(e5, s8) {
  const a12 = 864e5, o8 = 36e5, r6 = 6e4, t5 = 1e3, n6 = (e5.hour ?? 0) * o8 + (e5.minute ?? 0) * r6 + (e5.second ?? 0) * t5 + (e5.millisecond ?? 0) + s8, u12 = Math.floor(n6 / a12);
  let m12 = n6 % a12;
  m12 < 0 && (m12 += a12);
  const h12 = Math.floor(m12 / o8), i10 = Math.floor(m12 % o8 / r6), y12 = Math.floor(m12 % r6 / t5), f12 = m12 % t5, l11 = { ...e5, hour: h12, minute: i10, second: y12, millisecond: f12 };
  return 0 !== u12 ? c6(l11, u12) : l11;
}
function m7(e5, s8, a12) {
  return n4(e5, -s8, a12);
}
var h7 = (e5, s8) => n4(e5, s8, "years");
var i4 = (e5, s8) => n4(e5, s8, "months");
var y6 = (e5, s8) => n4(e5, s8, "weeks");
var f7 = (e5, s8) => n4(e5, s8, "days");
var l6 = (e5, s8) => n4(e5, s8, "hours");
var d6 = (e5, s8) => n4(e5, s8, "minutes");
var b6 = (e5, s8) => n4(e5, s8, "seconds");
var M3 = (e5, s8) => n4(e5, s8, "milliseconds");
var k7 = (e5, s8) => m7(e5, s8, "years");
var p6 = (e5, s8) => m7(e5, s8, "months");
var w6 = (e5, s8) => m7(e5, s8, "weeks");
var g6 = (e5, s8) => m7(e5, s8, "days");
var j3 = (e5, s8) => m7(e5, s8, "hours");
var x5 = (e5, s8) => m7(e5, s8, "minutes");
var O4 = (e5, s8) => m7(e5, s8, "seconds");
var U3 = (e5, s8) => m7(e5, s8, "milliseconds");
function W3(e5, s8, a12) {
  const o8 = r3(e5), t5 = r3(s8);
  if ("years" === a12) return t5.year - o8.year;
  if ("months" === a12) return 12 * t5.year + t5.month - 1 - (12 * o8.year + o8.month - 1);
  if ("weeks" === a12 || "days" === a12) {
    const e6 = $4(o8), s9 = $4(t5) - e6;
    return "weeks" === a12 ? Math.trunc(s9 / 7) : s9;
  }
  const n6 = q3(o8), c13 = q3(t5) - n6;
  switch (a12) {
    case "hours":
      return Math.trunc(c13 / 36e5);
    case "minutes":
      return Math.trunc(c13 / 6e4);
    case "seconds":
      return Math.trunc(c13 / 1e3);
    case "milliseconds":
      return c13;
  }
}
function $4(e5) {
  return e3(e5.year, e5.month, e5.day);
}
function q3(e5) {
  return 864e5 * $4(e5) + 36e5 * (e5.hour ?? 0) + 6e4 * (e5.minute ?? 0) + 1e3 * (e5.second ?? 0) + (e5.millisecond ?? 0);
}
var v4 = (e5, s8) => W3(e5, s8, "years");
var z3 = (e5, s8) => W3(e5, s8, "months");
var A3 = (e5, s8) => W3(e5, s8, "weeks");
var D3 = (e5, s8) => W3(e5, s8, "days");
var E4 = (e5, s8) => W3(e5, s8, "hours");
var I5 = (e5, s8) => W3(e5, s8, "minutes");
var N3 = (e5, s8) => W3(e5, s8, "seconds");
var R2 = (e5, s8) => W3(e5, s8, "milliseconds");

// node_modules/temporal-fmt/dist/chunk-RznbtuM-.js
function r4(e5) {
  return 864e5 * e3(e5.year, e5.month, e5.day) + 36e5 * (e5.hour ?? 0) + 6e4 * (e5.minute ?? 0) + 1e3 * (e5.second ?? 0) + (e5.millisecond ?? 0);
}
function o5(e5) {
  if ("object" != typeof e5 || null === e5) throw new Error(`temporal-fmt: expected a date-carrying Temporal value, got ${String(e5)}.`);
  const t5 = e5;
  if ("number" != typeof t5.year || "number" != typeof t5.month || "number" != typeof t5.day) throw new Error("temporal-fmt: value is missing year/month/day fields \u2014 pass a Temporal.PlainDate / PlainDateTime / ZonedDateTime.");
  return t5;
}
function a6(e5) {
  if ("object" != typeof e5 || null === e5) return null;
  const t5 = e5;
  return "bigint" == typeof t5.epochNanoseconds ? t5.epochNanoseconds : "number" == typeof t5.epochMilliseconds && Number.isFinite(t5.epochMilliseconds) ? t5.epochMilliseconds : null;
}
function u8(e5, t5) {
  const n6 = o5(e5), u12 = o5(t5), i10 = a6(e5), s8 = a6(t5);
  if (null !== i10 && null !== s8) return i10 < s8 ? -1 : i10 > s8 ? 1 : 0;
  const c13 = r4(n6), f12 = r4(u12);
  return c13 < f12 ? -1 : c13 > f12 ? 1 : 0;
}
function i5(e5, t5) {
  return 0 === u8(e5, t5);
}
function s4(e5, t5) {
  return u8(e5, t5) < 0;
}
function c7(e5, t5) {
  return u8(e5, t5) > 0;
}
function f8(e5) {
  if (!Array.isArray(e5) || 0 === e5.length) throw new Error("temporal-fmt: min() requires a non-empty array of values.");
  let t5 = e5[0];
  for (let n6 = 1; n6 < e5.length; n6++) u8(e5[n6], t5) < 0 && (t5 = e5[n6]);
  return t5;
}
function l7(e5) {
  if (!Array.isArray(e5) || 0 === e5.length) throw new Error("temporal-fmt: max() requires a non-empty array of values.");
  let t5 = e5[0];
  for (let n6 = 1; n6 < e5.length; n6++) u8(e5[n6], t5) > 0 && (t5 = e5[n6]);
  return t5;
}
function m8(e5, t5, n6) {
  return u8(e5, t5) < 0 ? t5 : u8(e5, n6) > 0 ? n6 : e5;
}
function y7(e5, t5, n6) {
  return u8(e5, t5) >= 0 && u8(e5, n6) <= 0;
}
function h8(t5) {
  const n6 = I3(t5);
  return { year: n6.year, month: n6.month, day: n6.day };
}
function d7(e5, t5) {
  return e5.year === t5.year && e5.month === t5.month && e5.day === t5.day;
}
function p7(e5, t5) {
  return d7(h8(e5), h8(t5));
}
function g7(e5) {
  return d7(h8(e5), (function() {
    const e6 = /* @__PURE__ */ new Date();
    return { year: e6.getFullYear(), month: e6.getMonth() + 1, day: e6.getDate() };
  })());
}
function w7(e5) {
  return d7(h8(e5), (function() {
    const e6 = /* @__PURE__ */ new Date();
    return e6.setDate(e6.getDate() + 1), { year: e6.getFullYear(), month: e6.getMonth() + 1, day: e6.getDate() };
  })());
}
function D4(e5) {
  return d7(h8(e5), (function() {
    const e6 = /* @__PURE__ */ new Date();
    return e6.setDate(e6.getDate() - 1), { year: e6.getFullYear(), month: e6.getMonth() + 1, day: e6.getDate() };
  })());
}
function b7(e5, r6) {
  const o8 = h8(e5), a12 = h8(r6);
  return (function(e6, r7, o9, a13, u12, i10) {
    const s8 = (e7, n6, r8) => e3(e7, n6, r8), c13 = s8(e6, r7, o9), f12 = s8(a13, u12, i10);
    if (Math.abs(c13 - f12) >= 7) return false;
    const l11 = (e7, t5, r8) => u2(e7, t5, r8);
    return c13 - (l11(e6, r7, o9) - 1) == f12 - (l11(a13, u12, i10) - 1);
  })(o8.year, o8.month, o8.day, a12.year, a12.month, a12.day);
}
function M4(e5, t5) {
  const n6 = h8(e5), r6 = h8(t5);
  return n6.year === r6.year && n6.month === r6.month;
}
function k8(e5, t5) {
  const n6 = h8(e5), r6 = h8(t5);
  return n6.year === r6.year && Math.ceil(n6.month / 3) === Math.ceil(r6.month / 3);
}
function T3(e5, t5) {
  return h8(e5).year === h8(t5).year;
}
function j4(e5) {
  if ("object" != typeof e5 || null === e5) throw new Error(`temporal-fmt: isWeekend() expected a Temporal value, got ${String(e5)}.`);
  const t5 = e5;
  if ("number" != typeof t5.dayOfWeek) throw new Error("temporal-fmt: isWeekend() needs a value with a dayOfWeek field (PlainDate / PlainDateTime / ZonedDateTime).");
  return 6 === t5.dayOfWeek || 7 === t5.dayOfWeek;
}
function v5(e5) {
  return !j4(e5);
}

// node_modules/temporal-fmt/dist/relativeTime.js
var a7 = /* @__PURE__ */ new Map();
function o6(o8, c13, s8 = {}) {
  const m12 = s8 ?? {}, u12 = (function(t5, e5) {
    const o9 = `${t5}|${e5}`;
    let c14 = a7.get(o9);
    if (c14) return c14;
    if (a7.size >= 100) {
      const t6 = a7.keys().next().value;
      void 0 !== t6 && a7.delete(t6);
    }
    try {
      c14 = new Intl.RelativeTimeFormat(w(t5), { numeric: e5 });
    } catch (e6) {
      throw new m({ actual: t5, reason: e6.message });
    }
    return a7.set(o9, c14), c14;
  })(m12.locale ?? y2, m12.numeric ?? "auto"), i10 = -D3(o8, c13), h12 = Math.abs(i10);
  return 0 === h12 ? u12.format(0, "day") : h12 < 7 ? u12.format(i10, "day") : h12 < 30 ? u12.format(-Math.trunc(-i10 / 7), "week") : h12 < 365 ? u12.format(-Math.trunc(-i10 / 30), "month") : u12.format(-Math.trunc(-i10 / 365), "year");
}
function c8(t5, e5 = {}) {
  const n6 = e5 ?? {}, r6 = /* @__PURE__ */ new Date();
  return o6(t5, { year: r6.getFullYear(), month: r6.getMonth() + 1, day: r6.getDate() }, n6);
}

// node_modules/temporal-fmt/dist/localeRegistry.js
var n5 = /* @__PURE__ */ new Map();
function o7(t5) {
  try {
    return new Intl.Locale(t5.replace(/_/g, "-")).toString().toLowerCase();
  } catch {
    return t5;
  }
}
function a8(t5, a12) {
  if ("string" != typeof t5 || 0 === t5.length) throw new m({ actual: String(t5), reason: "locale string must be non-empty" });
  if (t5.length > 256) throw new m({ actual: t5, reason: `locale tag must be at most 256 characters (got ${t5.length})` });
  if (null === a12 || "object" != typeof a12 || Array.isArray(a12)) throw new m({ actual: String(a12), reason: "registerLocale() requires a vocab object" });
  !(function(t6, e5) {
    const n6 = (t7, n7, o8) => {
      if (void 0 !== t7) {
        if (!Array.isArray(t7)) throw new m({ actual: String(t7), reason: `locale "${e5}": "${n7}" must be an array` });
        if (t7.length !== o8) throw new m({ actual: e5, reason: `locale "${e5}": "${n7}" must have ${o8} entries (got ${t7.length})` });
        for (let o9 = 0; o9 < t7.length; o9++) {
          if ("string" != typeof t7[o9] || 0 === t7[o9].length) throw new m({ actual: e5, reason: `locale "${e5}": "${n7}[${o9}]" must be a non-empty string (got ${String(t7[o9])})` });
          if (t7[o9].length > 256) throw new m({ actual: e5, reason: `locale "${e5}": "${n7}[${o9}]" must be at most 256 characters (got ${t7[o9].length})` });
        }
      }
    };
    n6(t6.quartersLong, "quartersLong", 4), n6(t6.quartersShort, "quartersShort", 4), n6(t6.erasLong, "erasLong", 2), n6(t6.erasShort, "erasShort", 2), n6(t6.ordinals, "ordinals", 4);
  })(a12, t5), p(t5, a12);
  const c13 = o7(t5);
  n5.set(c13, s5(a12));
}
function s5(t5) {
  const r6 = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]), e5 = {};
  for (const [n6, o8] of Object.entries(t5)) if (!r6.has(n6)) if (Array.isArray(o8)) e5[n6] = o8.map((t6) => t6);
  else if (null !== o8 && "object" == typeof o8) {
    const t6 = {};
    for (const [e6, n7] of Object.entries(o8)) r6.has(e6) || (t6[e6] = Array.isArray(n7) ? n7.slice() : n7);
    e5[n6] = t6;
  } else e5[n6] = o8;
  return e5;
}
function c9(r6) {
  const e5 = o7(r6), a12 = n5.get(e5);
  if (a12) return s5(a12);
  try {
    return { ...x(r6) };
  } catch {
    return;
  }
}
function i6(t5) {
  const r6 = o7(t5);
  return n5.has(r6);
}

// node_modules/temporal-fmt/dist/interval.js
function a9(n6, e5, r6 = "closed") {
  if (u8(n6, e5) > 0) throw new Error("temporal-fmt: interval start must be \u2264 end (got start > end). Pass them in chronological order.");
  return { start: n6, end: e5, bounds: r6 };
}
function d8(n6, e5) {
  if (u8(n6.start, n6.end) > 0) throw new Error(`temporal-fmt: ${e5}() got an inverted interval (start > end). Pass endpoints in chronological order, or build it with interval().`);
}
function u9(t5) {
  return "closed" === t5 || "half-open-end" === t5;
}
function i7(t5) {
  return "closed" === t5 || "half-open-start" === t5;
}
function l8(n6, e5) {
  d8(n6, "contains");
  const r6 = u8(e5, n6.start), o8 = u8(e5, n6.end), s8 = u9(n6.bounds) ? r6 >= 0 : r6 > 0, a12 = i7(n6.bounds) ? o8 <= 0 : o8 < 0;
  return s8 && a12;
}
function c10(t5, n6) {
  return f9(t5, n6);
}
function f9(n6, e5) {
  d8(n6, "intersects"), d8(e5, "intersects");
  const r6 = u8(n6.start, e5.start) >= 0 ? n6.start : e5.start, o8 = u8(n6.end, e5.end) <= 0 ? n6.end : e5.end, s8 = u8(r6, o8);
  return s8 < 0 || !(s8 > 0) && l8(n6, r6) && l8(e5, r6);
}
function p8(n6, e5) {
  return d8(n6, "isBefore"), d8(e5, "isBefore"), u8(n6.end, e5.start) < 0;
}
function h9(n6, e5) {
  return d8(n6, "isAfter"), d8(e5, "isAfter"), u8(n6.start, e5.end) > 0;
}
function m9(n6, e5) {
  if (d8(n6, "intersection"), d8(e5, "intersection"), !f9(n6, e5)) return null;
  const r6 = u8(n6.start, e5.start) > 0, o8 = r6 ? n6.start : e5.start, s8 = u8(n6.end, e5.end) < 0, a12 = s8 ? n6.end : e5.end, l11 = r6 ? u9(n6.bounds) : (u8(e5.start, n6.start) > 0 || u9(n6.bounds)) && u9(e5.bounds), c13 = s8 ? i7(n6.bounds) : (u8(n6.end, e5.end) > 0 || i7(n6.bounds)) && i7(e5.bounds);
  return { start: o8, end: a12, bounds: l11 ? c13 ? "closed" : "half-open-end" : c13 ? "half-open-start" : "open" };
}
function b8(n6, e5) {
  if (d8(n6, "union"), d8(e5, "union"), !f9(n6, e5)) return null;
  const r6 = u8(n6.start, e5.start) < 0, o8 = r6 ? n6.start : e5.start, s8 = u8(n6.end, e5.end) > 0, a12 = s8 ? n6.end : e5.end, l11 = r6 ? u9(n6.bounds) : u8(e5.start, n6.start) < 0 ? u9(e5.bounds) : u9(n6.bounds) || u9(e5.bounds), c13 = s8 ? i7(n6.bounds) : u8(n6.end, e5.end) < 0 ? i7(e5.bounds) : i7(n6.bounds) || i7(e5.bounds);
  return { start: o8, end: a12, bounds: l11 ? c13 ? "closed" : "half-open-end" : c13 ? "half-open-start" : "open" };
}
function g8(n6, e5) {
  if (d8(n6, "difference"), d8(e5, "difference"), !f9(n6, e5)) return [n6];
  const r6 = [];
  if (u8(n6.start, e5.start) < 0) {
    const t5 = l8(n6, e5.start) && !l8(e5, e5.start);
    r6.push({ start: n6.start, end: e5.start, bounds: u9(n6.bounds) ? t5 ? "closed" : "half-open-end" : t5 ? "half-open-start" : "open" });
  }
  if (u8(n6.end, e5.end) > 0) {
    const t5 = l8(n6, e5.end) && !l8(e5, e5.end);
    r6.push({ start: e5.end, end: n6.end, bounds: t5 ? i7(n6.bounds) ? "closed" : "half-open-end" : i7(n6.bounds) ? "half-open-start" : "open" });
  }
  return r6;
}
var y8 = g8;
function w8(n6) {
  if (0 === n6.length) return [];
  const e5 = [...n6].sort((n7, e6) => u8(n7.start, e6.start)), r6 = [{ ...e5[0] }];
  for (let n7 = 1; n7 < e5.length; n7++) {
    const o8 = e5[n7], s8 = r6[r6.length - 1], a12 = 0 === u8(s8.end, o8.start) && (i7(s8.bounds) || u9(o8.bounds));
    if (f9(s8, o8) || a12) {
      const n8 = u8(o8.end, s8.end);
      n8 > 0 ? (s8.end = o8.end, s8.bounds = u9(s8.bounds) ? i7(o8.bounds) ? "closed" : "half-open-end" : i7(o8.bounds) ? "half-open-start" : "open") : 0 === n8 && (s8.bounds = u9(s8.bounds) ? i7(s8.bounds) || i7(o8.bounds) ? "closed" : "half-open-end" : i7(s8.bounds) || i7(o8.bounds) ? "half-open-start" : "open");
    } else r6.push({ ...o8 });
  }
  return r6;
}
var v6 = 864e13;
function j5(t5, n6) {
  if (d8(t5, "splitInterval"), !Number.isSafeInteger(n6) || n6 <= 0) throw new RangeError(`temporal-fmt: splitInterval requires a positive safe integer n (got ${String(n6)}).`);
  if (n6 > 1e5) throw new RangeError(`temporal-fmt: splitInterval caps at 100000 slices (got ${n6}) \u2014 split into stages, or use recurrence() for calendar-bound slices.`);
  if (1 === n6) return [t5];
  const e5 = I3(t5.start), o8 = I3(t5.end), s8 = I6(e5), a12 = I6(o8);
  if (Math.abs(s8) > v6 || Math.abs(a12) > v6) throw new RangeError("temporal-fmt: splitInterval() endpoints are outside the representable Date range (approximately \xB1275,760 years). Split the interval into smaller ranges first.");
  const l11 = (a12 - s8) / n6, c13 = [], f12 = u9(t5.bounds), p10 = i7(t5.bounds);
  for (let t6 = 0; t6 < n6; t6++) {
    const r6 = s8 + t6 * l11, d12 = t6 === n6 - 1 ? a12 : r6 + l11, u12 = 0 !== t6 || f12, i10 = t6 === n6 - 1 && p10;
    c13.push({ start: M5(r6, e5), end: M5(d12, o8), bounds: u12 ? i10 ? "closed" : "half-open-end" : i10 ? "half-open-start" : "open" });
  }
  return c13;
}
function I6(t5) {
  return 864e5 * e3(t5.year, t5.month, t5.day) + 36e5 * (t5.hour ?? 0) + 6e4 * (t5.minute ?? 0) + 1e3 * (t5.second ?? 0) + (t5.millisecond ?? 0);
}
function M5(t5, n6) {
  const e5 = 864e5, r6 = Math.floor(t5 / e5);
  let o8 = t5 % e5;
  o8 < 0 && (o8 += e5);
  const s8 = Math.floor(o8 / 36e5), a12 = Math.floor(o8 % 36e5 / 6e4), d12 = Math.floor(o8 % 6e4 / 1e3), u12 = o8 % 1e3, i10 = new Date(r6 * e5);
  return { ...n6, year: i10.getUTCFullYear(), month: i10.getUTCMonth() + 1, day: i10.getUTCDate(), hour: s8, minute: a12, second: d12, millisecond: u12 };
}
function k9(t5, e5, r6 = {}) {
  try {
    return `${u5(t5.start, e5, r6)} \u2013 ${u5(t5.end, e5, r6)}`;
  } catch (n6) {
    try {
      const n7 = new Intl.DateTimeFormat(w(r6.locale ?? "en-US"), {}), e6 = E5(t5.start), s8 = E5(t5.end);
      return n7.formatRange(e6, s8);
    } catch {
      throw n6;
    }
  }
}
function D5(t5, n6, r6 = {}) {
  const o8 = h4(t5.start, n6, r6), s8 = h4(t5.end, n6, r6), a12 = [...o8];
  return a12.push({ type: "literal", value: " \u2013 " }), a12.push(...s8), a12;
}
function E5(t5) {
  const n6 = t5;
  if ("function" == typeof n6?.toInstant) return new Date(n6.toInstant().epochMilliseconds);
  if ("number" == typeof n6?.year && "number" == typeof n6?.month && "number" == typeof n6?.day) return new Date(Date.UTC(n6.year, n6.month - 1, n6.day, n6.hour ?? 0, n6.minute ?? 0, n6.second ?? 0, n6.millisecond ?? 0));
  throw new Error(`temporal-fmt: formatRange() expected Temporal values with year/month/day, got ${typeof t5}.`);
}

// node_modules/temporal-fmt/dist/recurrence.js
function a10(e5, n6) {
  return 2 === n6 && (e5 % 4 == 0 && e5 % 100 != 0 || e5 % 400 == 0) ? 29 : [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][n6 - 1];
}
function i8(e5, n6, r6) {
  return ((e3(e5, n6, r6) + 3) % 7 + 7) % 7 + 1;
}
function u10(e5, n6, t5, r6) {
  const o8 = a10(e5, n6);
  if (r6 > 0) {
    const a12 = 1 + (t5 - i8(e5, n6, 1) + 7) % 7 + 7 * (r6 - 1);
    return a12 <= o8 ? a12 : null;
  }
  const u12 = o8 - (i8(e5, n6, o8) - t5 + 7) % 7 + 7 * (r6 + 1);
  return u12 >= 1 ? u12 : null;
}
var y9 = /* @__PURE__ */ new Set(["secondly", "minutely", "hourly", "daily", "weekly", "monthly", "yearly"]);
function l9(o8, l11) {
  const s8 = (function(e5) {
    if ("object" != typeof e5 || null === e5 || Array.isArray(e5)) throw new RangeError(`temporal-fmt: recurrence() expects a rule object, got ${String(e5)}.`);
    const n6 = e5.frequency;
    if ("string" != typeof n6 || !y9.has(n6)) throw new RangeError(`temporal-fmt: recurrence rule.frequency must be one of secondly|minutely|hourly|daily|weekly|monthly|yearly (got ${String(n6)}).`);
    const t5 = (e6) => null == e6 ? void 0 : Array.isArray(e6) ? e6.slice() : [e6], r6 = { frequency: n6, interval: e5.interval, count: e5.count, until: e5.until, byWeekday: t5(e5.byWeekday), byWeekdayOrdinal: t5(e5.byWeekdayOrdinal), byMonthDay: t5(e5.byMonthDay), byMonth: t5(e5.byMonth), byWeek: t5(e5.byWeek), exDates: Array.isArray(e5.exDates) ? e5.exDates.slice() : e5.exDates, rDates: Array.isArray(e5.rDates) ? e5.rDates.slice() : e5.rDates };
    if ("weekly" === n6 && r6.byWeekdayOrdinal && r6.byWeekdayOrdinal.length > 0) throw new RangeError("temporal-fmt: BYDAY ordinal prefixes (2MO, -1FR) are invalid with FREQ=WEEKLY \u2014 RFC 5545 \xA73.3.10 (use plain weekdays, or a monthly/yearly frequency).");
    return r6;
  })(l11);
  if (void 0 !== s8.count && (!Number.isSafeInteger(s8.count) || s8.count < 1)) throw new RangeError(`temporal-fmt: recurrence rule count must be a positive safe integer (got ${String(s8.count)}).`);
  const d12 = void 0 !== s8.interval && null !== s8.interval ? s8.interval : 1;
  if (!Number.isSafeInteger(d12) || d12 < 1) throw new RangeError(`temporal-fmt: recurrence rule interval must be a positive safe integer (got ${String(s8.interval)}).`);
  if (s8.byMonthDay && s8.byMonthDay.some((e5) => !Number.isSafeInteger(e5) || 0 === e5 || e5 < -31 || e5 > 31)) throw new RangeError("temporal-fmt: recurrence rule byMonthDay entries must be nonzero integers in [-31, 31].");
  if (s8.byWeekday && s8.byWeekday.some((e5) => !Number.isSafeInteger(e5) || e5 < 1 || e5 > 7)) throw new RangeError("temporal-fmt: recurrence rule byWeekday entries must be ISO weekdays 1 (Mon) through 7 (Sun).");
  if (s8.byMonth && s8.byMonth.some((e5) => !Number.isSafeInteger(e5) || e5 < 1 || e5 > 12)) throw new RangeError("temporal-fmt: recurrence rule byMonth entries must be months 1 through 12.");
  if (s8.byWeekdayOrdinal && s8.byWeekdayOrdinal.some((e5) => !Number.isSafeInteger(e5.ordinal) || 0 === e5.ordinal || e5.ordinal < -53 || e5.ordinal > 53 || !Number.isSafeInteger(e5.weekday) || e5.weekday < 1 || e5.weekday > 7)) throw new RangeError("temporal-fmt: recurrence rule byWeekdayOrdinal entries need a nonzero ordinal in [-53, 53] and an ISO weekday 1-7.");
  const f12 = [];
  let c13 = false, h12 = true;
  const m12 = I3(o8), b10 = e3(m12.year, m12.month, m12.day);
  let g9 = o8;
  s8.byWeekday && s8.byWeekday.length > 0 && "number" != typeof o8.dayOfWeek && (g9 = { ...m12, dayOfWeek: i8(m12.year, m12.month, m12.day) });
  let p10 = 0;
  function k10(e5) {
    const t5 = e5, r6 = !!s8.byWeekdayOrdinal && s8.byWeekdayOrdinal.length > 0 && ("monthly" === s8.frequency || "yearly" === s8.frequency);
    if (s8.byWeekday && s8.byWeekday.length > 0 && !r6 && !s8.byWeekday.includes(t5.dayOfWeek ?? 0)) return false;
    if (r6) {
      const e6 = !!s8.byWeekday && s8.byWeekday.length > 0 && s8.byWeekday.includes(t5.dayOfWeek ?? 0), n6 = (s8.byWeekdayOrdinal ?? []).some((e7) => {
        if ("yearly" === s8.frequency && !(s8.byMonth && s8.byMonth.length > 0)) {
          const n7 = (function(e8, n8, t6) {
            const r7 = [];
            for (let t7 = 1; t7 <= 12; t7++) for (let o9 = 1; o9 <= a10(e8, t7); o9++) i8(e8, t7, o9) === n8 && r7.push({ month: t7, day: o9 });
            return r7[t6 > 0 ? t6 - 1 : r7.length + t6] ?? null;
          })(t5.year, e7.weekday, e7.ordinal);
          return null !== n7 && n7.month === t5.month && n7.day === t5.day;
        }
        return u10(t5.year, t5.month, e7.weekday, e7.ordinal) === t5.day;
      });
      if (!e6 && !n6) return false;
    }
    if (s8.byMonthDay && s8.byMonthDay.length > 0) {
      const e6 = t5.day ?? 0, n6 = a10(t5.year ?? 0, t5.month ?? 0);
      if (!(s8.byMonthDay ?? []).some((t6) => t6 > 0 ? t6 === e6 : t6 + n6 + 1 === e6)) return false;
    }
    return !(s8.byMonth && s8.byMonth.length > 0 && !s8.byMonth.includes(t5.month ?? 0) || s8.exDates && s8.exDates.some((t6) => 0 === u8(t6, e5)));
  }
  let w10 = [], R3 = 0;
  function v8() {
    const e5 = R3;
    let n6, t5;
    if (R3++, "monthly" === s8.frequency) {
      const r7 = 12 * m12.year + m12.month - 1 + e5 * d12;
      n6 = Math.floor(r7 / 12), t5 = [r7 - 12 * n6 + 1];
    } else n6 = m12.year + e5 * d12, t5 = s8.byMonth && s8.byMonth.length > 0 ? [...s8.byMonth].sort((e6, n7) => e6 - n7) : [m12.month];
    const r6 = "yearly" === s8.frequency && s8.byWeekdayOrdinal && s8.byWeekdayOrdinal.length > 0 && !(s8.byMonth && s8.byMonth.length > 0), o9 = r6 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : t5, y12 = [];
    if (r6) {
      if (s8.byWeekday && s8.byWeekday.length > 0) for (const e6 of o9) {
        const t6 = a10(n6, e6);
        for (let r7 = 1; r7 <= t6; r7++) s8.byWeekday.includes(i8(n6, e6, r7)) && y12.push({ month: e6, day: r7 });
      }
      for (const e6 of s8.byWeekdayOrdinal) {
        const t6 = [];
        for (const r8 of o9) {
          const o10 = a10(n6, r8);
          for (let a12 = 1; a12 <= o10; a12++) i8(n6, r8, a12) === e6.weekday && t6.push({ month: r8, day: a12 });
        }
        const r7 = t6[e6.ordinal > 0 ? e6.ordinal - 1 : t6.length + e6.ordinal];
        void 0 !== r7 && y12.push(r7);
      }
    } else for (const e6 of t5) {
      const t6 = a10(n6, e6);
      if (s8.byMonthDay && s8.byMonthDay.length > 0) for (const n7 of s8.byMonthDay) {
        const r7 = n7 > 0 ? n7 : t6 + 1 + n7;
        r7 >= 1 && r7 <= t6 && y12.push({ month: e6, day: r7 });
      }
      else if (s8.byWeekdayOrdinal && s8.byWeekdayOrdinal.length > 0) {
        for (const t7 of s8.byWeekdayOrdinal) {
          const r7 = u10(n6, e6, t7.weekday, t7.ordinal);
          null !== r7 && y12.push({ month: e6, day: r7 });
        }
        if (s8.byWeekday && s8.byWeekday.length > 0) for (let r7 = 1; r7 <= t6; r7++) s8.byWeekday.includes(i8(n6, e6, r7)) && y12.push({ month: e6, day: r7 });
      } else if (s8.byWeekday && s8.byWeekday.length > 0) for (let r7 = 1; r7 <= t6; r7++) s8.byWeekday.includes(i8(n6, e6, r7)) && y12.push({ month: e6, day: r7 });
      else m12.day <= t6 && y12.push({ month: e6, day: m12.day });
    }
    y12.sort((e6, n7) => e6.month - n7.month || e6.day - n7.day);
    const l12 = /* @__PURE__ */ new Set();
    w10 = y12.filter(({ month: e6, day: n7 }) => {
      const t6 = `${e6}-${n7}`;
      return !l12.has(t6) && (l12.add(t6), true);
    }).map(({ month: e6, day: t6 }) => ({ ...m12, year: n6, month: e6, day: t6, dayOfWeek: i8(n6, e6, t6) }));
  }
  function E7(o9) {
    let a12 = o9, i10 = 0;
    const u12 = "weekly" === s8.frequency && !!s8.byWeekday && s8.byWeekday.length > 0, y12 = "monthly" === s8.frequency || "yearly" === s8.frequency, l12 = "secondly" === s8.frequency ? "seconds" : "minutely" === s8.frequency ? "minutes" : "hourly" === s8.frequency ? "hours" : "daily" === s8.frequency ? "days" : "weeks", f13 = "secondly" === s8.frequency || "minutely" === s8.frequency || "hourly" === s8.frequency, h13 = !!s8.byWeekday && s8.byWeekday.length > 0 || !!s8.byMonthDay && s8.byMonthDay.length > 0 || !!s8.byMonth && s8.byMonth.length > 0;
    for (; ; ) {
      if (i10++, i10 > 25e4) return c13 = true, { value: a12, found: false };
      {
        const e5 = a12;
        if (e3(e5.year, e5.month, e5.day) - b10 > 146097) return c13 = true, { value: a12, found: false };
      }
      if (u12) {
        if (a12 = n4(a12, 1, "days"), d12 > 1) {
          const e5 = I3(a12), n6 = e3(e5.year, e5.month, e5.day);
          if (Math.floor((n6 - b10) / 7) % d12 !== 0) continue;
        }
      } else if (y12) {
        if (0 === w10.length && (v8(), 0 === w10.length)) continue;
        if (a12 = w10.shift(), u8(a12, o9) <= 0) continue;
      } else if (f13 && h13 && !k10(a12)) {
        const n6 = a12;
        let t5 = 86400 - (3600 * (n6.hour ?? 0) + 60 * (n6.minute ?? 0) + (n6.second ?? 0));
        t5 <= 0 && (t5 = 86400);
        const r6 = "seconds" === l12 ? 1 : "minutes" === l12 ? 60 : 3600, o10 = Math.max(1, Math.ceil(t5 / (d12 * r6)));
        a12 = n4(a12, o10, l12);
      } else a12 = n4(a12, d12, l12);
      if (s8.until && u8(a12, s8.until) > 0) return c13 = true, { value: a12, found: false };
      if (k10(a12)) break;
    }
    return { value: a12, found: true };
  }
  const W4 = [];
  {
    const e5 = (s8.rDates ?? []).map((e6) => I3(e6));
    e5.sort((e6, t5) => u8(e6, t5)), W4.push(...e5);
  }
  let M6 = 0;
  function O5() {
    for (; M6 < W4.length; ) {
      const e5 = W4[M6];
      if (M6++, !(u8(e5, m12) < 0 || s8.exDates && s8.exDates.some((t5) => 0 === u8(t5, e5)) || s8.until && u8(e5, s8.until) > 0)) return e5;
    }
  }
  let N4 = O5(), S4 = null;
  function D6(e5) {
    return p10++, void 0 !== s8.count && p10 >= s8.count && (c13 = true), (function(e6) {
      f12.push(e6), f12.length > 1e4 && f12.shift();
    })(e5), { value: e5, done: false };
  }
  function $5() {
    if (c13) return null;
    if (h12) {
      if (h12 = false, k10(g9)) return s8.until && u8(g9, s8.until) > 0 ? (c13 = true, null) : { value: g9, found: true };
      const e6 = E7(g9);
      return e6.found ? (g9 = e6.value, { value: g9, found: true }) : null;
    }
    const e5 = E7(g9);
    return e5.found ? (g9 = e5.value, { value: g9, found: true }) : null;
  }
  return { next() {
    for (; ; ) {
      if (void 0 !== s8.count && p10 >= s8.count) return { value: void 0, done: true };
      let e5 = null;
      if (null !== S4 ? (e5 = { value: S4, found: true }, S4 = null) : e5 = $5(), null === e5) {
        if (void 0 !== N4) {
          const e6 = N4;
          return N4 = O5(), D6(e6);
        }
        return { value: void 0, done: true };
      }
      if (void 0 !== N4) {
        const t5 = u8(N4, e5.value);
        if (t5 < 0) {
          const n6 = N4;
          return N4 = O5(), S4 = e5.value, D6(n6);
        }
        0 === t5 && (N4 = O5());
      }
      return g9 = e5.value, D6(e5.value);
    }
  }, previous: () => 0 === f12.length ? { value: void 0, done: true } : { value: f12.pop(), done: false } };
}
function s6(e5, n6) {
  if ("number" != typeof n6 || !Number.isSafeInteger(n6) || n6 < 0) throw new RangeError(`temporal-fmt: take() expects a non-negative safe integer count (got ${String(n6)}).`);
  if (n6 > 1e5) throw new RangeError(`temporal-fmt: take() caps at 100000 occurrences \u2014 take(iter, ${n6}) on an unbounded rule (no count/until) would never finish. Bound the rule with count/until, or use between() for a date range.`);
  const t5 = [];
  for (let r6 = 0; r6 < n6; r6++) {
    const n7 = e5.next();
    if (n7.done) break;
    t5.push(n7.value);
  }
  return t5;
}
function d9(e5, n6) {
  if ("number" != typeof n6 || !Number.isSafeInteger(n6) || n6 < 0) throw new RangeError(`temporal-fmt: skip() expects a non-negative safe integer count (got ${String(n6)}).`);
  if (n6 > 1e6) throw new RangeError("temporal-fmt: skip() was asked to skip more than 1000000 occurrences \u2014 that's not a bounded operation; use take() on a count/until-bounded rule instead.");
  for (let t6 = 0; t6 < n6 && !e5.next().done; t6++) ;
  const t5 = [];
  for (; t5.length < 1e5; ) {
    const n7 = e5.next();
    if (n7.done) return t5;
    t5.push(n7.value);
  }
  throw new RangeError("temporal-fmt: skip() collected 100000 occurrences and the rule is still producing \u2014 add a count or until to the rule, or use take(iter, n) for a bounded read.");
}
function f10(e5, t5, r6, o8) {
  const a12 = l9(e5, t5), i10 = [];
  let u12 = 0;
  for (; ; ) {
    if (u12++ > 1e6) throw new RangeError("temporal-fmt: between() walked more than 1000000 occurrences without reaching rangeEnd \u2014 pass a start closer to the range, or bound the rule with count/until.");
    const e6 = a12.next();
    if (e6.done) break;
    if (u8(e6.value, o8) >= 0) break;
    u8(e6.value, r6) >= 0 && i10.push(e6.value);
  }
  return i10;
}
function c11(e5) {
  const n6 = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(e5.trim());
  if (!n6) throw new RangeError(`temporal-fmt: RRULE UNTIL must be a date ("20240110") or UTC date-time ("20240110T153000Z") \u2014 got "${e5}".`);
  const t5 = Number(n6[1]), r6 = Number(n6[2]), o8 = Number(n6[3]);
  if (r6 < 1 || r6 > 12 || o8 < 1 || o8 > 31) throw new RangeError(`temporal-fmt: RRULE UNTIL carries an out-of-range date "${e5}".`);
  const a12 = void 0 !== n6[4] ? Number(n6[4]) : void 0, i10 = void 0 !== n6[5] ? Number(n6[5]) : void 0, u12 = void 0 !== n6[6] ? Number(n6[6]) : void 0;
  if (void 0 !== a12 && (a12 > 23 || i10 > 59 || u12 > 59)) throw new RangeError(`temporal-fmt: RRULE UNTIL carries an out-of-range time "${e5}".`);
  return { year: t5, month: r6, day: o8, hour: a12, minute: i10, second: u12 };
}
function h10(e5) {
  if ("string" != typeof e5) throw new RangeError(`temporal-fmt: RRULE must be a string (got ${typeof e5}).`);
  if (e5.length > e4) throw new RangeError(`temporal-fmt: RRULE input exceeds maximum length of ${e4} characters (got ${e5.length}).`);
  const n6 = e5.trim().toUpperCase().replace(/^RRULE:/, "").split(";"), t5 = { frequency: "daily", interval: 1 };
  let r6 = false;
  const a12 = /* @__PURE__ */ new Set(["SECONDLY", "MINUTELY", "HOURLY", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"]);
  for (const o8 of n6) {
    if (!o8) continue;
    const n7 = o8.indexOf("=");
    if (n7 < 0) continue;
    const i10 = o8.slice(0, n7), u12 = o8.slice(n7 + 1);
    switch (i10) {
      case "FREQ":
        if (r6) throw new RangeError(`temporal-fmt: RRULE FREQ must appear at most once (got "${e5}").`);
        if (!a12.has(u12)) throw new RangeError(`temporal-fmt: unsupported RRULE frequency "${u12}".`);
        r6 = true, t5.frequency = u12.toLowerCase();
        break;
      case "INTERVAL": {
        const e6 = Number(u12);
        if (!Number.isSafeInteger(e6) || e6 < 1) throw new RangeError(`temporal-fmt: RRULE INTERVAL must be a positive safe integer (got "${u12}").`);
        t5.interval = e6;
        break;
      }
      case "COUNT": {
        const e6 = Number(u12);
        if (!Number.isSafeInteger(e6) || e6 < 1) throw new RangeError(`temporal-fmt: RRULE COUNT must be a positive safe integer (got "${u12}").`);
        t5.count = e6;
        break;
      }
      case "UNTIL":
        t5.until = c11(u12);
        break;
      case "BYDAY": {
        const e6 = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 }, n8 = [], r7 = [];
        for (const t6 of u12.split(",")) {
          const o9 = t6.match(/^([+-]?\d{1,2})?([A-Z]{2})$/);
          if (!o9 || void 0 === e6[o9[2]]) throw new RangeError(`temporal-fmt: RRULE BYDAY contains an invalid weekday "${t6}".`);
          const a13 = e6[o9[2]];
          if (void 0 !== o9[1]) {
            const e7 = Number(o9[1]);
            if (!Number.isSafeInteger(e7) || 0 === e7 || e7 < -53 || e7 > 53) throw new RangeError(`temporal-fmt: RRULE BYDAY ordinal out of range in "${t6}".`);
            r7.push({ ordinal: e7, weekday: a13 });
          } else n8.push(a13);
        }
        t5.byWeekday = n8, r7.length > 0 && (t5.byWeekdayOrdinal = r7);
        break;
      }
      case "BYMONTHDAY": {
        const e6 = u12.split(",").map(Number);
        if (e6.some((e7) => !Number.isInteger(e7) || 0 === e7 || e7 < -31 || e7 > 31)) throw new RangeError("temporal-fmt: RRULE BYMONTHDAY contains an out-of-range value.");
        t5.byMonthDay = e6;
        break;
      }
      case "BYMONTH": {
        const e6 = u12.split(",").map(Number);
        if (e6.some((e7) => !Number.isInteger(e7) || e7 < 1 || e7 > 12)) throw new RangeError("temporal-fmt: RRULE BYMONTH contains an out-of-range value.");
        t5.byMonth = e6;
        break;
      }
    }
  }
  if (!r6) throw new RangeError(`temporal-fmt: RRULE requires FREQ (RFC 5545 \xA73.3.10) \u2014 got "${e5}". An RRULE without FREQ doesn't describe any recurrence.`);
  if ("weekly" === t5.frequency && t5.byWeekdayOrdinal && t5.byWeekdayOrdinal.length > 0) throw new RangeError(`temporal-fmt: BYDAY ordinal prefixes (2MO, -1FR) are invalid with FREQ=WEEKLY in "${e5}" \u2014 RFC 5545 \xA73.3.10.`);
  return t5;
}
function m10(e5) {
  const n6 = [`FREQ=${String(e5.frequency).toUpperCase()}`];
  void 0 !== e5.interval && 1 !== e5.interval && n6.push(`INTERVAL=${e5.interval}`), void 0 !== e5.count && n6.push(`COUNT=${e5.count}`), void 0 !== e5.until && n6.push(`UNTIL=${(function(e6) {
    if ("string" == typeof e6) return e6;
    const n7 = I3(e6), t6 = `${String(n7.year).padStart(4, "0")}${String(n7.month).padStart(2, "0")}${String(n7.day).padStart(2, "0")}`;
    return void 0 !== n7.hour || void 0 !== n7.minute || void 0 !== n7.second ? `${t6}T${String(n7.hour ?? 0).padStart(2, "0")}${String(n7.minute ?? 0).padStart(2, "0")}${String(n7.second ?? 0).padStart(2, "0")}Z` : t6;
  })(e5.until)}`);
  const t5 = { 1: "MO", 2: "TU", 3: "WE", 4: "TH", 5: "FR", 6: "SA", 7: "SU" };
  if (e5.byWeekday && e5.byWeekday.length > 0 && n6.push(`BYDAY=${e5.byWeekday.map((e6) => t5[e6] ?? String(e6)).join(",")}`), e5.byWeekdayOrdinal && e5.byWeekdayOrdinal.length > 0) {
    const r6 = e5.byWeekdayOrdinal.map((e6) => `${e6.ordinal}${t5[e6.weekday] ?? String(e6.weekday)}`);
    e5.byWeekday && e5.byWeekday.length > 0 ? n6[n6.length - 1] = `BYDAY=${[...e5.byWeekday.map((e6) => t5[e6] ?? String(e6)), ...r6].join(",")}` : n6.push(`BYDAY=${r6.join(",")}`);
  }
  return e5.byMonthDay && e5.byMonthDay.length > 0 && n6.push(`BYMONTHDAY=${e5.byMonthDay.join(",")}`), e5.byMonth && e5.byMonth.length > 0 && n6.push(`BYMONTH=${e5.byMonth.join(",")}`), n6.join(";");
}

// node_modules/temporal-fmt/dist/timezone.js
function r5(o8, t5, n6 = {}) {
  const r6 = l(), i10 = n6.disambiguation ?? "compatible", a12 = { overflow: n6.overflow ?? "constrain", disambiguation: i10, offset: n6.offset ?? "prefer" };
  try {
    return r6.ZonedDateTime.from({ year: o8.year, month: o8.month, day: o8.day, hour: o8.hour ?? 0, minute: o8.minute ?? 0, second: o8.second ?? 0, millisecond: o8.millisecond ?? 0, microsecond: o8.microsecond ?? 0, nanosecond: o8.nanosecond ?? 0, timeZone: t5 }, a12);
  } catch (e5) {
    const n7 = e5.message;
    if (/no such (wall-clock )?time/i.test(n7) && "reject" === i10) throw new Error(`temporal-fmt: "${t5}" has no such wall-clock time on ${o8.year}-${o8.month}-${o8.day}T${o8.hour ?? 0}:${o8.minute ?? 0} \u2014 it falls in a DST gap. Pass { disambiguation: 'compatible' | 'earlier' | 'later' } to pick an instant.`);
    throw e5;
  }
}
function i9(e5) {
  const o8 = e5;
  if ("string" != typeof o8?.timeZoneId) throw new Error(`temporal-fmt: getTimeZone() expected a ZonedDateTime, got ${typeof e5}.`);
  return o8.timeZoneId;
}
function a11(e5) {
  const o8 = e5;
  if ("string" != typeof o8?.offset) throw new Error(`temporal-fmt: getOffset() expected a ZonedDateTime, got ${typeof e5}.`);
  return o8.offset;
}
function s7(e5) {
  const o8 = e5;
  if ("number" == typeof o8?.offsetNanoseconds) return o8.offsetNanoseconds;
  if ("string" == typeof o8?.offset) {
    const e6 = o8.offset.match(/^([+-])(\d{2}):(\d{2})$/);
    if (!e6) throw new Error(`temporal-fmt: getOffsetNanoseconds() couldn't parse offset "${o8.offset}".`);
    return ("-" === e6[1] ? -1 : 1) * (3600 * Number(e6[2]) + 60 * Number(e6[3])) * 1e9;
  }
  throw new Error(`temporal-fmt: getOffsetNanoseconds() expected a ZonedDateTime, got ${typeof e5}.`);
}
function m11(o8) {
  const t5 = o8;
  if ("string" != typeof t5?.timeZoneId || "string" != typeof t5?.offset || "number" != typeof t5?.year) throw new Error(`temporal-fmt: isDST() expected a ZonedDateTime, got ${typeof o8}.`);
  const n6 = l(), r6 = { disambiguation: "compatible" }, i10 = n6.ZonedDateTime.from({ year: t5.year, month: 1, day: 1, hour: 12, timeZone: t5.timeZoneId }, r6), a12 = n6.ZonedDateTime.from({ year: t5.year, month: 7, day: 1, hour: 12, timeZone: t5.timeZoneId }, r6), s8 = void 0 !== i10.offsetNanoseconds ? Number(i10.offsetNanoseconds) / 1e9 : f11(i10.offset), m12 = void 0 !== a12.offsetNanoseconds ? Number(a12.offsetNanoseconds) / 1e9 : f11(a12.offset);
  if (s8 === m12) return false;
  const c13 = Math.min(s8, m12);
  return f11(t5.offset) !== c13;
}
function f11(e5) {
  const o8 = /^([+-])(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/.exec(e5);
  return o8 ? ("-" === o8[1] ? -1 : 1) * (3600 * Number(o8[2]) + 60 * Number(o8[3]) + Number(o8[4] ?? 0)) : 0;
}
function c12(e5) {
  return y10(e5, 1);
}
function d10(e5) {
  return y10(e5, -1);
}
var u11 = 732;
function y10(t5, n6) {
  const r6 = t5;
  if ("string" != typeof r6?.timeZoneId || "number" != typeof r6.year || "number" != typeof r6.month || "number" != typeof r6.day) throw new Error(`temporal-fmt: ${n6 > 0 ? "getNextTransition" : "getPreviousTransition"}() expected a ZonedDateTime, got ${typeof t5}.`);
  const i10 = l(), a12 = r6.timeZoneId, s8 = { hour: r6.hour ?? 0, minute: r6.minute ?? 0, second: r6.second ?? 0, millisecond: r6.millisecond ?? 0 }, m12 = (e5) => {
    try {
      return i10.ZonedDateTime.from({ ...e5, ...s8, timeZone: a12 }, { disambiguation: "compatible" }).offset;
    } catch {
      return;
    }
  };
  let f12 = { year: r6.year, month: r6.month, day: r6.day }, c13 = m12(f12);
  if (void 0 !== c13) for (let e5 = 0; e5 < u11; e5++) {
    const e6 = n4(f12, n6, "days"), t6 = m12(e6);
    if (void 0 !== t6 && t6 !== c13) {
      const o8 = n6 > 0 ? c13 : t6;
      return h11(i10, a12, { ...n6 > 0 ? f12 : e6, ...s8 }, o8);
    }
    void 0 !== t6 && (c13 = t6), f12 = e6;
  }
}
function h11(e5, t5, n6, r6) {
  const i10 = e5.ZonedDateTime.from.bind(e5.ZonedDateTime), a12 = { disambiguation: "compatible" }, s8 = (e6) => n4(n6, e6, "minutes"), m12 = (e6) => {
    try {
      return i10({ ...s8(e6), timeZone: t5 }, a12).offset;
    } catch {
      return;
    }
  };
  let f12 = 0, c13 = 1440;
  for (; c13 - f12 > 1; ) {
    const e6 = Math.floor((f12 + c13) / 2), o8 = m12(e6);
    void 0 === o8 || o8 === r6 ? f12 = e6 : c13 = e6;
  }
  const d12 = s8(c13);
  try {
    return i10({ year: d12.year, month: d12.month, day: d12.day, hour: d12.hour, minute: d12.minute, second: d12.second ?? 0, millisecond: d12.millisecond ?? 0, timeZone: t5 }, a12);
  } catch {
    return;
  }
}
function l10(r6, i10) {
  const a12 = r6;
  if ("string" != typeof a12?.timeZoneId || "number" != typeof a12.year || "number" != typeof a12.month || "number" != typeof a12.day) throw new Error(`temporal-fmt: getTransitions() expected a ZonedDateTime for start, got ${typeof r6}.`);
  const s8 = i10;
  if ("number" != typeof s8?.year || "number" != typeof s8?.month || "number" != typeof s8?.day) throw new Error(`temporal-fmt: getTransitions() expected a date-carrying value for end, got ${typeof i10}.`);
  const m12 = l(), f12 = a12.timeZoneId, c13 = { hour: a12.hour ?? 0, minute: a12.minute ?? 0, second: a12.second ?? 0, millisecond: a12.millisecond ?? 0 }, d12 = (e5) => {
    try {
      return m12.ZonedDateTime.from({ ...e5, ...c13, timeZone: f12 }, { disambiguation: "compatible" }).offset;
    } catch {
      return;
    }
  }, u12 = [];
  let y12 = { year: a12.year, month: a12.month, day: a12.day }, l11 = d12(y12);
  if (void 0 === l11) return u12;
  const p10 = e3(s8.year, s8.month, s8.day);
  let g9 = 0;
  for (; e3(y12.year, y12.month, y12.day) < p10; ) {
    if (g9++ > 15e4) throw new RangeError("temporal-fmt: getTransitions() refuses ranges longer than ~400 years \u2014 narrow the [start, end] window.");
    const e5 = n4(y12, 1, "days"), n6 = d12(e5);
    if (void 0 !== n6 && n6 !== l11) {
      const e6 = h11(m12, f12, { ...y12, ...c13 }, l11);
      if (void 0 !== e6) {
        if (u8(e6, i10) > 0) break;
        u8(e6, r6) >= 0 && u12.push(e6);
      }
      l11 = n6;
    } else void 0 !== n6 && (l11 = n6);
    y12 = e5;
  }
  return u12;
}
function p9(o8, t5) {
  const n6 = l(), r6 = n6.ZonedDateTime.from({ ...o8, timeZone: t5 }, { disambiguation: "earlier", offset: "ignore" }), i10 = n6.ZonedDateTime.from({ ...o8, timeZone: t5 }, { disambiguation: "later", offset: "ignore" }), a12 = (e5) => e5.year === o8.year && e5.month === o8.month && e5.day === o8.day && e5.hour === o8.hour && e5.minute === o8.minute && e5.second === o8.second && e5.millisecond === o8.millisecond;
  return a12(r6) && a12(i10) ? r6.toInstant().epochNanoseconds === i10.toInstant().epochNanoseconds ? [r6] : [r6, i10] : [];
}

// node_modules/temporal-fmt/dist/legacy.js
var x6 = /* @__PURE__ */ new Map();
function w9(r6, t5, o8 = {}) {
  try {
    if (r6.length > a4) throw new Error(`temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${r6.length}).`);
    if (t5.length > e4) return false;
    const f12 = (function(r7, t6) {
      const o9 = t6 + "\0" + r7, n6 = x6.get(o9);
      if (n6) return n6;
      if (x6.size >= 500) {
        const r8 = x6.keys().next().value;
        void 0 !== r8 && x6.delete(r8);
      }
      const e5 = Q(u4(r7), t6);
      return x6.set(o9, e5), e5;
    })(r6, o8.locale ?? y2), c13 = f12.regex.exec(t5);
    if (!c13) return false;
    for (const { name: r7, token: t6 } of f12.groups) if ("zzz" === t6) {
      if (!N(c13.groups?.[r7] ?? "")) return false;
    } else if ("x" === t6 || "xx" === t6 || "xxx" === t6 || "X" === t6 || "XX" === t6 || "XXX" === t6) {
      const o9 = c13.groups?.[r7];
      if (void 0 !== o9) try {
        C(o9, t6);
      } catch {
        return false;
      }
    }
    for (const r7 of f12.ambiguousRuns) {
      const o9 = c13.indices?.groups?.[r7.groupName];
      if (!o9 || 0 === D(t5.slice(o9[0], o9[1]), r7.tokens).length) return false;
    }
    return true;
  } catch (r7) {
    if (r7 instanceof e2) throw new Error(r7.message);
    throw r7;
  }
}
function P3(r6) {
  try {
    return r6();
  } catch (r7) {
    if (r7 instanceof e2) throw new Error(r7.message);
    throw r7;
  }
}
function j6(r6) {
  return r6.ok ? r6 : { ok: false, error: new Error(r6.error.message) };
}
function d11(r6, o8, n6 = {}) {
  return P3(() => u5(r6, o8, n6));
}
function y11(r6, t5, n6 = {}) {
  return P3(() => h4(r6, t5, n6));
}
function T4(t5) {
  const o8 = P3(() => c3(t5));
  return { ...o8, format: (r6, t6) => P3(() => o8.format(r6, t6)), formatToParts: (r6, t6) => P3(() => o8.formatToParts(r6, t6)) };
}
function X2(r6, t5, o8 = {}) {
  return P3(() => G(r6, t5, o8));
}
function z4(r6, t5, o8 = {}) {
  return j6(J(r6, t5, o8));
}
function E6(r6, t5, o8 = {}) {
  return F(r6, t5, o8);
}
function v7(r6, t5, o8 = {}) {
  return P3(() => B(r6, t5, o8));
}
function b9(r6, t5 = {}) {
  const o8 = P3(() => K(r6, t5));
  return { ...o8, parse: (r7, t6) => P3(() => o8.parse(r7, t6)), safeParse: (r7, t6) => j6(o8.safeParse(r7, t6)), tryParse: (r7, t6) => o8.tryParse(r7, t6), parseToParts: (r7, t6) => P3(() => o8.parseToParts(r7, t6)) };
}

// node_modules/temporal-fmt/dist/index.js
function K2(e5, t5) {
  if (null === e5 || "object" != typeof e5) throw new Error(`temporal-fmt: formatDistance expects Temporal values, got ${t5} = ${String(e5)}.`);
  const n6 = e5, r6 = "number" == typeof n6.year, o8 = "number" == typeof n6.month, a12 = "number" == typeof n6.day;
  if (r6 !== o8 || o8 !== a12) throw new Error(`temporal-fmt: formatDistance got a ${t5} with a partial date (some of year/month/day missing). Pass a full Temporal.PlainDate / PlainDateTime / ZonedDateTime.`);
  if (r6) {
    const e6 = n6.year, r7 = n6.month, o9 = n6.day;
    if (!Number.isFinite(e6) || !Number.isInteger(e6) || e6 < V || e6 > ee) throw new n2({ input: t5, reason: `year ${e6} is outside the ${V}..${ee} range Temporal can represent` });
    if (!Number.isInteger(r7) || r7 < 1 || r7 > 12) throw new n2({ input: t5, reason: `month ${r7} is not in 1..12` });
    const a13 = 2 === r7 && n3(e6) ? 29 : [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][r7 - 1];
    if (!Number.isInteger(o9) || o9 < 1 || o9 > a13) throw new n2({ input: t5, reason: `day ${o9} is not valid for year ${e6}, month ${r7} (max ${a13})` });
  }
  return { year: r6 ? n6.year : void 0, month: o8 ? n6.month : void 0, day: a12 ? n6.day : void 0, hour: "number" == typeof n6.hour ? n6.hour : void 0, minute: "number" == typeof n6.minute ? n6.minute : void 0, second: "number" == typeof n6.second ? n6.second : void 0, millisecond: "number" == typeof n6.millisecond ? n6.millisecond : void 0, epochMilliseconds: "number" == typeof n6.epochMilliseconds ? n6.epochMilliseconds : void 0 };
}
var V = -271821;
var ee = 275760;
var te = 1e3;
var ne = 6e4;
var re = 36e5;
var oe = 864e5;
function ae(e5) {
  if ("number" == typeof e5.epochMilliseconds) return e5.epochMilliseconds;
  if (void 0 === e5.year || void 0 === e5.month || void 0 === e5.day) throw new Error("temporal-fmt: formatDistance needs a Temporal value with year/month/day fields (PlainDate, PlainDateTime, or ZonedDateTime). A PlainTime or other shape has no anchor date to diff against.");
  const t5 = (n6 = e5.year, r6 = e5.month, o8 = e5.day, e3(n6, r6, o8) - e3(2e3, 1, 1));
  var n6, r6, o8;
  const a12 = e5.hour ?? 0, i10 = e5.minute ?? 0, s8 = e5.second ?? 0, l11 = e5.millisecond ?? 0;
  return t5 * oe + a12 * re + i10 * ne + s8 * te + l11;
}
var ie = { seconds: 60, minutes: 60, hours: 24, days: 30, months: 365 };
var se = /* @__PURE__ */ new Map();
function le(e5, t5, n6 = {}) {
  const r6 = n6 ?? {}, o8 = K2(e5, "date1"), a12 = K2(t5, "date2"), i10 = ae(o8) - ae(a12), s8 = Math.abs(i10), l11 = (function(e6) {
    const t6 = { ...ie, ...e6 };
    for (const e7 of Object.keys(t6)) {
      const n8 = t6[e7];
      if ("number" != typeof n8 || !Number.isFinite(n8) || n8 <= 0) throw new Error(`temporal-fmt: formatDistance cutoff "${e7}" must be a positive finite number (got ${String(n8)}).`);
    }
    const n7 = t6.seconds * te, r7 = t6.minutes * ne, o9 = t6.hours * re, a13 = t6.days * oe, i11 = t6.months * oe;
    if (!(n7 <= r7 && r7 <= o9 && o9 <= a13 && a13 <= i11)) throw new Error(`temporal-fmt: formatDistance cutoffs must be monotonically non-decreasing in equivalent ms (seconds \u2264 minutes \u2264 hours \u2264 days \u2264 months). Got: seconds=${t6.seconds}s, minutes=${t6.minutes}min, hours=${t6.hours}h, days=${t6.days}d, months=${t6.months}d \u2014 pick a sequence where each boundary is at least as large as the one before it.`);
    return [{ maxMs: n7, unit: "second" }, { maxMs: r7, unit: "minute" }, { maxMs: o9, unit: "hour" }, { maxMs: a13, unit: "day" }, { maxMs: i11, unit: "month" }];
  })(r6.cutoffs);
  let m12 = "year";
  for (const { maxMs: e6, unit: t6 } of l11) if (s8 < e6) {
    m12 = t6;
    break;
  }
  const c13 = (function(e6) {
    switch (e6) {
      case "second":
        return te;
      case "minute":
        return ne;
      case "hour":
        return re;
      case "day":
        return oe;
      case "week":
        return 6048e5;
      case "month":
        return 2592e6;
      case "quarter":
        return 78624e5;
      case "year":
        return 31536e6;
      default:
        throw new Error(`temporal-fmt: formatDistance hit unhandled unit "${String(e6)}".`);
    }
  })(m12), d12 = i10 / c13, u12 = d12 < 0 ? -Math.round(-d12) : Math.round(d12), f12 = r6.numeric ?? "auto";
  return (function(e6, t6) {
    const n7 = `${(function(e7) {
      try {
        return new Intl.Locale(e7.replace(/_/g, "-")).toString().toLowerCase();
      } catch {
        return e7;
      }
    })(e6)}|${t6}`;
    let r7 = se.get(n7);
    if (r7) return r7;
    if (se.size >= 100) {
      const e7 = se.keys().next().value;
      void 0 !== e7 && se.delete(e7);
    }
    try {
      r7 = new Intl.RelativeTimeFormat(w(e6), { numeric: t6 });
    } catch (t7) {
      throw new m({ actual: e6, reason: t7.message });
    }
    return se.set(n7, r7), r7;
  })(r6.locale ?? y2, f12).format(u12, m12);
}
function me(e5, t5 = {}) {
  const n6 = t5 ?? {};
  if (null !== e5 && "object" == typeof e5 && "number" == typeof e5.epochMilliseconds) return le(e5, { epochMilliseconds: Date.now() }, n6);
  const r6 = /* @__PURE__ */ new Date();
  return le(e5, { year: r6.getFullYear(), month: r6.getMonth() + 1, day: r6.getDate(), hour: r6.getHours(), minute: r6.getMinutes(), second: r6.getSeconds(), millisecond: r6.getMilliseconds() }, n6);
}
function ce(e5) {
  return "object" == typeof e5 && null !== e5;
}
function de(e5) {
  return (t5) => {
    try {
      return e5(t5);
    } catch {
      return false;
    }
  };
}
function ue(e5, t5) {
  return "function" == typeof e5[t5];
}
function fe(e5, t5) {
  return !!ce(e5) && e5[Symbol.toStringTag] === `Temporal.${t5}`;
}
var pe = de(function(e5) {
  if (fe(e5, "PlainDate")) return true;
  if (!ce(e5)) return false;
  const t5 = e5;
  return "number" == typeof t5.year && "number" == typeof t5.month && "number" == typeof t5.day && void 0 === t5.hour && ue(t5, "toPlainDateTime") && ue(t5, "withCalendar");
});
var he = de(function(e5) {
  if (fe(e5, "PlainTime")) return true;
  if (!ce(e5)) return false;
  const t5 = e5;
  return "number" == typeof t5.hour && void 0 === t5.year && !ue(t5, "withCalendar") && !ue(t5, "toPlainDate") && !ue(t5, "toPlainDateTime");
});
var ge = de(function(e5) {
  if (fe(e5, "PlainDateTime")) return true;
  if (!ce(e5)) return false;
  const t5 = e5;
  return "number" == typeof t5.year && "number" == typeof t5.month && "number" == typeof t5.day && "number" == typeof t5.hour && ue(t5, "withPlainTime") && !ue(t5, "toInstant");
});
var ye = de(function(e5) {
  if (fe(e5, "ZonedDateTime")) return true;
  if (!ce(e5)) return false;
  const t5 = e5;
  return "number" == typeof t5.year && "number" == typeof t5.month && "number" == typeof t5.day && "number" == typeof t5.hour && ue(t5, "withTimeZone") && ue(t5, "toInstant");
});
var ve = de(function(e5) {
  if (fe(e5, "Instant")) return true;
  if (!ce(e5)) return false;
  const t5 = e5;
  return ue(t5, "toZonedDateTimeISO") && !ue(t5, "toInstant") && void 0 === t5.year;
});
var we = de(function(e5) {
  if (fe(e5, "PlainYearMonth")) return true;
  if (!ce(e5)) return false;
  const t5 = e5;
  return "number" == typeof t5.year && "number" == typeof t5.month && void 0 === t5.day && ue(t5, "toPlainDate");
});
var Se = de(function(e5) {
  if (fe(e5, "PlainMonthDay")) return true;
  if (!ce(e5)) return false;
  const t5 = e5;
  return void 0 === t5.year && void 0 === t5.month && "number" == typeof t5.day && "string" == typeof t5.monthCode && ue(t5, "toPlainDate");
});
var be = de(function(e5) {
  return !!fe(e5, "Duration") || !!ce(e5) && ue(e5, "total");
});
var Te = de(function(e5) {
  if (!ce(e5)) return false;
  const t5 = e5[Symbol.toStringTag];
  if ("string" == typeof t5 && t5.startsWith("Temporal.")) return true;
  const n6 = e5;
  return ue(n6, "toInstant") || ue(n6, "toPlainDate") || ue(n6, "toPlainDateTime") || ue(n6, "toPlainTime") || ue(n6, "toPlainYearMonth") || ue(n6, "toPlainMonthDay") || ue(n6, "toZonedDateTime") || ue(n6, "toZonedDateTimeISO") || ue(n6, "withCalendar") || ue(n6, "withPlainTime") || ue(n6, "withTimeZone") || ue(n6, "total");
});
function Me(e5, t5, n6) {
  if (!t5(e5)) throw new Error(`temporal-fmt: expected a Temporal.${n6}, got ${(function(e6) {
    if (null === e6) return "null";
    if (Array.isArray(e6)) return "array";
    if ("object" == typeof e6) {
      const t6 = e6.constructor;
      return t6 && "string" == typeof t6.name && "Object" !== t6.name ? `instance of ${t6.name}` : "plain object";
    }
    return typeof e6;
  })(e5)}.`);
}
function $e(e5) {
  Me(e5, Te, "object (Instant, PlainDate, PlainTime, PlainDateTime, ZonedDateTime, Duration, PlainYearMonth, or PlainMonthDay)");
}
function ke(e5) {
  Me(e5, ve, "Instant");
}
function De(e5) {
  Me(e5, pe, "PlainDate");
}
function Ce(e5) {
  Me(e5, he, "PlainTime");
}
function xe(e5) {
  Me(e5, ge, "PlainDateTime");
}
function Ee(e5) {
  Me(e5, ye, "ZonedDateTime");
}
function ze(e5) {
  Me(e5, we, "PlainYearMonth");
}
function Re(e5) {
  Me(e5, Se, "PlainMonthDay");
}
function Pe(e5) {
  Me(e5, be, "Duration");
}
var Oe = { year: ["PlainDate", "PlainDateTime", "ZonedDateTime", "PlainYearMonth"], month: ["PlainDate", "PlainDateTime", "ZonedDateTime", "PlainYearMonth", "PlainMonthDay"], day: ["PlainDate", "PlainDateTime", "ZonedDateTime", "PlainMonthDay"], hour: ["PlainTime", "PlainDateTime", "ZonedDateTime"], minute: ["PlainTime", "PlainDateTime", "ZonedDateTime"], second: ["PlainTime", "PlainDateTime", "ZonedDateTime"], millisecond: ["PlainTime", "PlainDateTime", "ZonedDateTime"], dayOfWeek: ["PlainDate", "PlainDateTime", "ZonedDateTime"], timeZoneId: ["ZonedDateTime"], offset: ["ZonedDateTime"] };
var Fe = { yyyy: { meaning: "Four-digit year (preserves sign for BCE; no truncation).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.year, roundTripSafe: true }, yy: { meaning: "Two-digit year (year % 100). Throws on negative years.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.year, roundTripSafe: false }, y: { meaning: "Unpadded year, any width (preserves sign for BCE; no truncation, no minimum digits). Cannot sit directly next to another digit-reading token or a literal starting with a digit \u2014 there would be no way to tell where it ends.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.year, roundTripSafe: true }, MMMM: { meaning: 'Long month name (locale-aware, e.g. "January", "janvier").', formatCapable: true, parseCapable: true, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.month, roundTripSafe: true }, MMM: { meaning: 'Short month name (locale-aware, e.g. "Jan", "janv.").', formatCapable: true, parseCapable: true, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.month, roundTripSafe: true }, MM: { meaning: "Two-digit month (01-12, zero-padded).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.month, roundTripSafe: true }, M: { meaning: "One- or two-digit month (1-12, no padding).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.month, roundTripSafe: true }, dd: { meaning: "Two-digit day-of-month (01-31, zero-padded).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.day, roundTripSafe: true }, d: { meaning: "One- or two-digit day-of-month (1-31, no padding).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.day, roundTripSafe: true }, EEEE: { meaning: 'Long weekday name (locale-aware, e.g. "Monday", "lundi"). Parse cross-checks against the parsed date.', formatCapable: true, parseCapable: true, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.dayOfWeek, roundTripSafe: true }, EEE: { meaning: 'Short weekday name (locale-aware, e.g. "Mon", "lun."). Parse cross-checks against the parsed date.', formatCapable: true, parseCapable: true, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.dayOfWeek, roundTripSafe: true }, HH: { meaning: "Two-digit hour, 24-hour clock (00-23, zero-padded).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.hour, roundTripSafe: true }, H: { meaning: "One- or two-digit hour, 24-hour clock (0-23, no padding).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.hour, roundTripSafe: true }, hh: { meaning: "Two-digit hour, 12-hour clock (01-12, zero-padded). Requires `a` token on parse.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.hour, roundTripSafe: true }, h: { meaning: "One- or two-digit hour, 12-hour clock (1-12, no padding). Requires `a` token on parse.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.hour, roundTripSafe: true }, mm: { meaning: "Two-digit minute (00-59, zero-padded).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.minute, roundTripSafe: true }, m: { meaning: "One- or two-digit minute (0-59, no padding).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.minute, roundTripSafe: true }, ss: { meaning: "Two-digit second (00-59, zero-padded).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.second, roundTripSafe: true }, s: { meaning: "One- or two-digit second (0-59, no padding).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.second, roundTripSafe: true }, S: { meaning: "Fractional second, 1 digit (tenths of a second).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, SS: { meaning: "Fractional second, 2 digits (hundredths of a second).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, SSS: { meaning: "Fractional second, 3 digits (milliseconds).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, SSSS: { meaning: "Fractional second, 4 digits (tens of microseconds).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, SSSSS: { meaning: "Fractional second, 5 digits (hundred-thousandths of a second).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, SSSSSS: { meaning: "Fractional second, 6 digits (microseconds).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, SSSSSSS: { meaning: "Fractional second, 7 digits (tens of nanoseconds).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, SSSSSSSS: { meaning: "Fractional second, 8 digits (hundred-millionths of a second).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, SSSSSSSSS: { meaning: "Fractional second, 9 digits (nanoseconds).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.millisecond, roundTripSafe: true }, a: { meaning: 'Day period (locale-aware: "AM"/"PM", "\u5348\u524D"/"\u5348\u5F8C", etc.). Required alongside 12-hour tokens on parse.', formatCapable: true, parseCapable: true, localeSensitive: true, calendarSensitive: false, timezoneSensitive: false, supportedTypes: Oe.hour, roundTripSafe: true }, zzz: { meaning: 'IANA time zone id (e.g. "America/New_York") or fixed offset ("+05:30"). Requires full date+time on parse.', formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.timeZoneId, roundTripSafe: true }, X: { meaning: "Numeric UTC offset, short (Z for UTC, \xB1HH[MM] otherwise). Minutes omitted when zero.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.offset, roundTripSafe: true }, XX: { meaning: "Numeric UTC offset, no colon (Z for UTC, \xB1HHMM otherwise).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.offset, roundTripSafe: true }, XXX: { meaning: "Numeric UTC offset, with colon (Z for UTC, \xB1HH:MM otherwise).", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.offset, roundTripSafe: true }, x: { meaning: "Numeric UTC offset, short, never Z (always \xB1HH[MM]). Lowercase variant of X.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.offset, roundTripSafe: true }, xx: { meaning: "Numeric UTC offset, no colon, never Z (always \xB1HHMM). Lowercase variant of XX.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.offset, roundTripSafe: true }, xxx: { meaning: "Numeric UTC offset, with colon, never Z (always \xB1HH:MM). Lowercase variant of XXX.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.offset, roundTripSafe: true }, do: { meaning: 'Ordinal day-of-month with English suffix ("1st", "2nd", "3rd", "4th", ... 21st, 22nd, ...). Format-only \u2014 not parseable.', formatCapable: true, parseCapable: false, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.day, roundTripSafe: false }, Q: { meaning: "Quarter as a digit (1-4). Derived from month.", formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.month, roundTripSafe: true }, QQQ: { meaning: 'Quarter with "Q" prefix ("Q1".."Q4"). Derived from month.', formatCapable: true, parseCapable: true, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.month, roundTripSafe: true }, ww: { meaning: "ISO 8601 week number (01-53). Format-only \u2014 week alone can't reconstruct a date.", formatCapable: true, parseCapable: false, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.dayOfWeek, roundTripSafe: false }, RRRR: { meaning: "ISO 8601 week-numbering year (4-digit, may differ from calendar year at year boundaries). Format-only.", formatCapable: true, parseCapable: false, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.dayOfWeek, roundTripSafe: false }, D: { meaning: "Day of year, unpadded (1-366). Format-only \u2014 parsing requires resolving against a year.", formatCapable: true, parseCapable: false, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.day.filter((e5) => "PlainMonthDay" !== e5), roundTripSafe: false }, DD: { meaning: "Day of year, 2-digit minimum (01-366). Format-only.", formatCapable: true, parseCapable: false, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.day.filter((e5) => "PlainMonthDay" !== e5), roundTripSafe: false }, DDD: { meaning: "Day of year, 3-digit zero-padded (001-366). Format-only.", formatCapable: true, parseCapable: false, localeSensitive: false, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.day.filter((e5) => "PlainMonthDay" !== e5), roundTripSafe: false }, LLLL: { meaning: "Stand-alone long month name (nominative case in Slavic locales). Identical to MMMM in most locales.", formatCapable: true, parseCapable: false, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.month, roundTripSafe: true }, LLL: { meaning: "Stand-alone short month name. Identical to MMM in most locales.", formatCapable: true, parseCapable: false, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.month, roundTripSafe: true }, cccc: { meaning: "Stand-alone long weekday name. Identical to EEEE in most locales.", formatCapable: true, parseCapable: false, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.dayOfWeek, roundTripSafe: true }, ccc: { meaning: "Stand-alone short weekday name. Identical to EEE in most locales.", formatCapable: true, parseCapable: false, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.dayOfWeek, roundTripSafe: true }, GGGG: { meaning: 'Long era name (locale-aware, e.g. "Anno Domini"/"Before Christ"). Format-only.', formatCapable: true, parseCapable: false, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.year, roundTripSafe: false }, G: { meaning: 'Short era name (locale-aware, e.g. "AD"/"BC"). Format-only.', formatCapable: true, parseCapable: false, localeSensitive: true, calendarSensitive: true, timezoneSensitive: false, supportedTypes: Oe.year, roundTripSafe: false }, zzzz: { meaning: 'Localized long timezone name (e.g. "Eastern Standard Time"). Format-only.', formatCapable: true, parseCapable: false, localeSensitive: true, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.timeZoneId, roundTripSafe: false }, z: { meaning: 'Localized short timezone name (e.g. "EST"). Format-only.', formatCapable: true, parseCapable: false, localeSensitive: true, calendarSensitive: false, timezoneSensitive: true, supportedTypes: Oe.timeZoneId, roundTripSafe: false } };
var Ie = Object.keys(Fe);
function Ne(e5) {
  if (e5.length > a4) throw new t2({ format: e5, message: `temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${e5.length}).` });
  return u4(e5);
}
function je() {
  return x2.map(([e5]) => ({ name: e5, metadata: Fe[e5] }));
}
function Le(e5) {
  return Fe[e5];
}
function Ae(e5) {
  if (e5.length > a4) throw new Error(`temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${e5.length}).`);
  const t5 = l4(e5), n6 = [], r6 = /* @__PURE__ */ new Set(), o8 = /* @__PURE__ */ new Set();
  let a12 = true, i10 = false, s8 = false, l11 = false, m12 = true;
  const c13 = [], d12 = [], u12 = () => {
    d12.length >= 2 && c13.push({ code: "AMBIGUOUS_NUMERIC_RUN", message: `Adjacent unpadded numeric tokens "${d12.join("")}" with no separator can be ambiguous to parse. Add a separator or use the padded form (e.g. "MM" instead of "M").` }), d12.length = 0;
  };
  for (const e6 of t5) {
    if ("literal" === e6.kind) {
      u12();
      continue;
    }
    const t6 = Fe[e6.value];
    if (!t6) {
      c13.push({ code: "UNKNOWN_TOKEN_NO_METADATA", message: `Token "${e6.value}" is recognized by the tokenizer but has no metadata entry in tokenMetadata.ts \u2014 this is a bug in temporal-fmt.` });
      continue;
    }
    n6.push({ name: e6.value, position: e6.start, metadata: t6 });
    const f13 = d3(e6.value);
    if (f13 && r6.add(f13.field), 1 === n6.length) for (const e7 of t6.supportedTypes) o8.add(e7);
    else {
      const e7 = /* @__PURE__ */ new Set();
      for (const n7 of o8) t6.supportedTypes.includes(n7) && e7.add(n7);
      o8.clear();
      for (const t7 of e7) o8.add(t7);
    }
    t6.parseCapable || (a12 = false, c13.push({ code: "FORMAT_ONLY_TOKEN", message: `Token "${e6.value}" is format-only \u2014 it can't be parsed back into a value. Use a parse-capable variant (e.g. "d" instead of "do") if you need round-trip.` })), t6.localeSensitive && (i10 = true), t6.calendarSensitive && (s8 = true), t6.timezoneSensitive && (l11 = true), t6.roundTripSafe || (m12 = false), P.has(e6.value) ? d12.push(e6.value) : u12();
  }
  u12();
  const f12 = n6.map((e6) => e6.name), p10 = f12.some((e6) => "hh" === e6 || "h" === e6), h12 = f12.some((e6) => "HH" === e6 || "H" === e6), g9 = f12.some((e6) => "a" === e6);
  p10 && !g9 && c13.push({ code: "TWELVE_HOUR_WITHOUT_A", message: `12-hour token ("hh"/"h") used without an "a" (AM/PM) token \u2014 parse() can't tell AM from PM and throws at runtime.` }), p10 && h12 && c13.push({ code: "MIXED_12_AND_24_HOUR", message: "Mixing 24-hour and 12-hour tokens \u2014 parse() refuses to guess which is authoritative and throws at runtime." });
  const y12 = f12.some((e6) => "X" === e6 || "XX" === e6 || "XXX" === e6 || "x" === e6 || "xx" === e6 || "xxx" === e6), v8 = f12.some((e6) => "zzz" === e6);
  return y12 && v8 && c13.push({ code: "ZZZ_WITH_OFFSET_TOKEN", message: `Format string has both "zzz" and an offset token \u2014 parse() cross-checks them and throws if the parsed offset disagrees with the zone's actual offset.` }), y12 && !r6.has("year") && c13.push({ code: "OFFSET_WITHOUT_FULL_DATE", message: "Offset token used without a full date \u2014 parse() needs a complete date and time to build a ZonedDateTime and throws at runtime otherwise." }), { tokens: n6, requiredFields: [...r6].sort(), compatibleTypes: [...o8].sort(), parseable: a12, localeSensitive: i10, calendarSensitive: s8, timezoneSensitive: l11, ambiguous: c13.some((e6) => "AMBIGUOUS_NUMERIC_RUN" === e6.code), roundTripSafe: m12 && a12, warnings: c13 };
}
function He(e5) {
  const t5 = Ae(e5), n6 = [];
  n6.push(`Format string: "${e5}"`), n6.push(`Tokens (${t5.tokens.length}):`);
  for (const e6 of t5.tokens) n6.push(`  ${e6.name} @${e6.position} \u2014 ${e6.metadata.meaning}`);
  if (t5.requiredFields.length > 0 && n6.push(`Required fields: ${t5.requiredFields.join(", ")}`), t5.compatibleTypes.length > 0 && n6.push(`Compatible Temporal types: ${t5.compatibleTypes.join(", ")}`), n6.push("Parseable: " + (t5.parseable ? "yes" : "no")), n6.push("Locale-sensitive: " + (t5.localeSensitive ? "yes" : "no")), n6.push("Calendar-sensitive: " + (t5.calendarSensitive ? "yes" : "no")), n6.push("Timezone-sensitive: " + (t5.timezoneSensitive ? "yes" : "no")), n6.push("Ambiguous: " + (t5.ambiguous ? "yes" : "no")), n6.push("Round-trip safe: " + (t5.roundTripSafe ? "yes" : "no")), t5.warnings.length > 0) {
    n6.push("Warnings:");
    for (const e6 of t5.warnings) n6.push(`  [${e6.code}] ${e6.message}`);
  }
  return n6.join("\n");
}
function Ue(e5) {
  if (e5.length > a4) return false;
  try {
    return u4(e5), true;
  } catch {
    return false;
  }
}
function We(e5) {
  return Ae(e5);
}
function Ze(e5) {
  return d3(e5)?.field;
}
function Ge(e5) {
  for (let t5 = 0; t5 < e5.length; t5++) {
    const n6 = e5.charCodeAt(t5);
    if (n6 < 48 || n6 > 57) return false;
  }
  return true;
}
function qe(e5) {
  if (e5.length < 5) return;
  const t5 = e5.slice(-9);
  if (9 === t5.length && ("+" === t5[0] || "-" === t5[0]) && ":" === t5[3] && ":" === t5[6] && Ge(t5.slice(1, 3)) && Ge(t5.slice(4, 6)) && Ge(t5.slice(7, 9))) return t5;
  const n6 = e5.slice(-7);
  if (7 === n6.length && ("+" === n6[0] || "-" === n6[0]) && Ge(n6.slice(1, 3)) && Ge(n6.slice(3, 5)) && Ge(n6.slice(5, 7))) return n6;
  const r6 = e5.slice(-6);
  if (6 === r6.length && ("+" === r6[0] || "-" === r6[0]) && ":" === r6[3] && Ge(r6.slice(1, 3)) && Ge(r6.slice(4, 6))) return r6;
  const o8 = e5.slice(-5);
  return 5 === o8.length && ("+" === o8[0] || "-" === o8[0]) && Ge(o8.slice(1, 3)) && Ge(o8.slice(3, 5)) ? o8 : void 0;
}
var _e = 864e19;
function Xe(e5) {
  const t5 = l();
  if ("string" != typeof e5) throw new n2({ input: String(e5), reason: "parseISO() expects a string" });
  if (e5.length > e4) throw new n2({ input: e5, reason: `parseISO() input exceeds maximum length of ${e4} characters (got ${e5.length})` });
  const n6 = (function(e6) {
    let t6 = e6;
    return t6 = t6.replace(/^(\d{4}-\d{2}-\d{2})t/i, "$1T"), t6 = t6.replace(/(\.\d{9})\d+/, "$1"), t6;
  })(e5);
  try {
    if (/^\d{4}-\d{2}-\d{2}T/i.test(n6) || /T\d{2}:\d{2}/i.test(n6)) {
      const e6 = n6.endsWith("]") && n6.lastIndexOf("[") >= 0, r6 = /[zZ]$/.test(n6), o8 = qe(n6), a12 = void 0 !== o8;
      if (e6 || r6 || a12) {
        let i10 = n6;
        return r6 ? i10 = i10.slice(0, -1) + "+00:00[UTC]" : !e6 && a12 && o8 && (i10 = `${i10}[${o8}]`), t5.ZonedDateTime.from(i10, { overflow: "reject" });
      }
      return t5.PlainDateTime.from(n6, { overflow: "reject" });
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(n6)) return t5.PlainDate.from(n6, { overflow: "reject" });
    if (/^\d{2}:\d{2}/.test(n6)) {
      if (n6.endsWith("]") && n6.lastIndexOf("[") >= 0 || /[zZ]$/.test(n6) || void 0 !== qe(n6)) throw new Error("time-only strings cannot carry an offset or a zone \u2014 an offset needs a date to anchor to");
      return t5.PlainTime.from(n6);
    }
    throw new Error(`temporal-fmt: parseISO("${e5}") doesn't look like an ISO 8601 string.`);
  } catch (t6) {
    throw new n2({ input: e5, reason: t6.message });
  }
}
function Ye(e5) {
  const t5 = e5;
  if ("function" != typeof t5?.toString) throw new t2({ reason: `formatISO() expects a Temporal value with toString(), got ${typeof e5}.` });
  return t5.toString();
}
function Qe(e5) {
  if ("string" != typeof e5) throw new t2({ input: String(e5), reason: "parseRFC3339() expects a string" });
  if (e5.length > e4) throw new t2({ input: e5, reason: `input exceeds maximum length of ${e4} characters (got ${e5.length})` });
  const t5 = e5.indexOf("T"), n6 = e5.indexOf("t");
  if (!(10 === (t5 >= 0 ? t5 : n6) && e5.length >= 20 && "-" === e5[4] && "-" === e5[7] && ":" === e5[13] && ":" === e5[16] && Ge(e5.slice(0, 4)) && Ge(e5.slice(5, 7)) && Ge(e5.slice(8, 10)) && Ge(e5.slice(11, 13)) && Ge(e5.slice(14, 16)) && Ge(e5.slice(17, 19)))) throw new t2({ input: e5, reason: "does not match RFC 3339 date-time grammar" });
  let r6 = 19;
  if ("." === e5[19] && (r6 = e5.indexOf("Z", 20), r6 < 0 && (r6 = e5.indexOf("z", 20)), r6 < 0 && (r6 = e5.length - 6), !Ge(e5.slice(20, r6)) || r6 - 20 > 9)) throw new t2({ input: e5, reason: "fractional seconds exceed nanosecond precision (max 9 digits) \u2014 RFC 3339 profile" });
  const o8 = e5.slice(r6);
  if ("Z" !== o8 && "z" !== o8 && (6 !== o8.length || "+" !== o8[0] && "-" !== o8[0] || ":" !== o8[3] || !Ge(o8.slice(1, 3)) || !Ge(o8.slice(4, 6)))) throw new t2({ input: e5, reason: "does not match RFC 3339 date-time grammar" });
  return Xe(e5.replace(/[tT]/, "T").replace(/[zZ]$/, "+00:00"));
}
function Je(e5) {
  let t5 = Ye(e5);
  const n6 = t5.lastIndexOf("[");
  n6 >= 0 && t5.endsWith("]") && (t5 = t5.slice(0, n6));
  const r6 = t5.endsWith("Z") ? t5.length - 1 : t5.length - 6, o8 = t5.indexOf("."), a12 = o8 >= 0 ? t5.slice(o8 + 1, r6) : "";
  if (o8 >= 0 && (0 === a12.length || !Ge(a12))) throw new t2({ input: t5, reason: "value did not produce RFC 3339-compliant output" });
  const i10 = t5.slice(r6);
  if (!(t5.length >= 20 && "-" === t5[4] && "-" === t5[7] && "T" === t5[10] && ":" === t5[13] && ":" === t5[16] && Ge(t5.slice(0, 4)) && Ge(t5.slice(5, 7)) && Ge(t5.slice(8, 10)) && Ge(t5.slice(11, 13)) && Ge(t5.slice(14, 16)) && Ge(t5.slice(17, 19)) && ("Z" === i10 || 6 === i10.length && ("+" === i10[0] || "-" === i10[0]) && ":" === i10[3] && Ge(i10.slice(1, 3)) && Ge(i10.slice(4, 6))))) throw new t2({ input: t5, reason: "value did not produce RFC 3339-compliant output" });
  return t5;
}
function Be(e5) {
  if ("string" != typeof e5) throw new t2({ input: String(e5), reason: "parseRFC2822() expects a string" });
  if (e5.length > e4) throw new t2({ input: e5, reason: `input exceeds maximum length of ${e4} characters (got ${e5.length})` });
  const t5 = e5.trim(), n6 = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], r6 = /* @__PURE__ */ new Set(["GMT", "UT", "EST", "EDT", "CST", "CDT", "MST", "MDT", "PST", "PDT"]);
  let o8 = t5;
  if (o8.length >= 5 && "," === o8[3]) {
    if (!n6.includes(o8.slice(0, 3))) throw new t2({ input: e5, reason: "not a valid RFC 2822 date" });
    o8 = o8.slice(4).trimStart();
  }
  const a12 = o8.split(/\s+/), i10 = a12[3], s8 = a12[4], l11 = 3 === (i10?.split(":").length ?? 0), m12 = i10?.split(":") ?? [], c13 = m12.length === (l11 ? 3 : 2) && m12.every((e6) => Ge(e6)) && 2 === m12[0].length && 2 === m12[1].length && (2 === m12.length || 2 === m12[2].length), d12 = void 0 !== s8 && (5 === s8.length && ("+" === s8[0] || "-" === s8[0]) && Ge(s8.slice(1)) || r6.has(s8));
  if (5 !== a12.length || !["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].includes(a12[1] ?? "") || !Ge(a12[0] ?? "") || 1 !== a12[0].length && 2 !== a12[0].length || !Ge(a12[2] ?? "") || 2 !== a12[2].length && 4 !== a12[2].length || !c13 || !d12) throw new t2({ input: e5, reason: "not a valid RFC 2822 date" });
  const u12 = Date.parse(e5);
  if (Number.isNaN(u12)) throw new t2({ input: e5, reason: "not a valid RFC 2822 date" });
  return nt().fromEpochMilliseconds(u12);
}
function Ke(e5) {
  const t5 = e5;
  let n6;
  if ("function" == typeof t5?.toEpochMilliseconds) n6 = t5.toEpochMilliseconds();
  else if ("number" == typeof t5?.epochMilliseconds) n6 = t5.epochMilliseconds;
  else if ("function" == typeof t5?.toInstant) {
    const e6 = t5.toInstant();
    "number" == typeof e6.epochMilliseconds && (n6 = e6.epochMilliseconds);
  }
  if (void 0 === n6) throw new t2({ reason: `formatRFC2822() expects a value with epochMilliseconds, toEpochMilliseconds(), or toInstant(), got ${typeof e5}.` });
  if ("number" != typeof n6 || !Number.isFinite(n6)) throw new t2({ reason: `formatRFC2822() expects a finite epochMilliseconds value (got ${String(n6)}).` });
  return (function(e6) {
    const t6 = new Date(e6);
    return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][t6.getUTCDay()]}, ${String(t6.getUTCDate()).padStart(2, "0")} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][t6.getUTCMonth()]} ${t6.getUTCFullYear()} ${String(t6.getUTCHours()).padStart(2, "0")}:${String(t6.getUTCMinutes()).padStart(2, "0")}:${String(t6.getUTCSeconds()).padStart(2, "0")} +0000`;
  })(n6);
}
function Ve(e5) {
  if ("string" != typeof e5) throw new t2({ input: String(e5), reason: "parseHTTPDate() expects a string" });
  if (e5.length > e4) throw new t2({ input: e5, reason: `input exceeds maximum length of ${e4} characters (got ${e5.length})` });
  const t5 = e5.trim(), n6 = "(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)", r6 = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)", o8 = new RegExp(`^${n6}, \\d{2} ${r6} \\d{4} \\d{2}:\\d{2}:\\d{2} GMT$`), a12 = new RegExp(`^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), \\d{2}-${r6}-\\d{2} \\d{2}:\\d{2}:\\d{2} GMT$`), i10 = new RegExp(`^${n6} ${r6} (?:\\d{2}| \\d) \\d{2}:\\d{2}:\\d{2} \\d{4}$`), s8 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (o8.test(t5)) {
    const n7 = Date.parse(t5);
    if (Number.isNaN(n7)) throw new t2({ input: e5, reason: "not a valid HTTP-date" });
    return nt().fromEpochMilliseconds(n7);
  }
  if (a12.test(t5)) {
    const n7 = Date.parse(t5);
    if (Number.isNaN(n7)) throw new t2({ input: e5, reason: "not a valid HTTP-date" });
    return nt().fromEpochMilliseconds(n7);
  }
  if (i10.test(t5)) {
    const n7 = t5.split(/\s+/), r7 = s8.indexOf(n7[1]), o9 = Number(n7[2]), [a13, i11, l11] = n7[3].split(":").map(Number), m12 = Number(n7[4]), c13 = Date.UTC(m12, r7, o9, a13, i11, l11);
    if (Number.isNaN(c13)) throw new t2({ input: e5, reason: "not a valid HTTP-date" });
    return nt().fromEpochMilliseconds(c13);
  }
  throw new t2({ input: e5, reason: "not a valid HTTP-date (RFC 7231 allows only IMF-fixdate, RFC 850, and asctime)" });
}
function et(e5) {
  const t5 = e5?.toInstant?.() ?? e5, n6 = "object" == typeof t5 && null !== t5 && "epochMilliseconds" in t5 ? t5.epochMilliseconds : (() => {
    throw new t2({ reason: `formatHTTPDate() expects an Instant or ZonedDateTime, got ${typeof e5}.` });
  })();
  if ("number" != typeof n6 || !Number.isFinite(n6)) throw new t2({ reason: `formatHTTPDate() expects a finite epochMilliseconds value (got ${String(n6)}).` });
  const r6 = new Date(n6);
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][r6.getUTCDay()]}, ${String(r6.getUTCDate()).padStart(2, "0")} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][r6.getUTCMonth()]} ${r6.getUTCFullYear()} ${String(r6.getUTCHours()).padStart(2, "0")}:${String(r6.getUTCMinutes()).padStart(2, "0")}:${String(r6.getUTCSeconds()).padStart(2, "0")} GMT`;
}
function tt(e5) {
  const t5 = e5;
  if ("function" == typeof t5?.toInstant) {
    const e6 = t5.toInstant();
    return "bigint" == typeof e6.epochNanoseconds ? { epochMilliseconds: e6.epochMilliseconds, epochNanoseconds: e6.epochNanoseconds } : { epochMilliseconds: e6.epochMilliseconds, epochNanoseconds: 1000000n * BigInt(e6.epochMilliseconds) };
  }
  if ("bigint" == typeof t5?.epochNanoseconds) return { epochMilliseconds: Number(t5.epochNanoseconds / 1000000n), epochNanoseconds: t5.epochNanoseconds };
  if ("number" == typeof t5?.epochMilliseconds) return { epochMilliseconds: t5.epochMilliseconds, epochNanoseconds: 1000000n * BigInt(t5.epochMilliseconds) };
  throw new t2({ reason: `expected an Instant or ZonedDateTime, got ${typeof e5}.` });
}
function nt() {
  const e5 = l().Instant;
  if (!e5) throw new Error("temporal-fmt: Temporal.Instant is not available in this implementation.");
  return e5;
}
function rt(e5, t5) {
  if ("number" != typeof e5 || !Number.isFinite(e5)) throw new n2({ input: String(e5), reason: `fromUnix*() expects a finite number of ${t5}` });
  if (Math.abs(e5) > 864e13) throw new n2({ input: String(e5), reason: `${t5} is outside the representable Instant range (\xB18.64e21 ns \u2248 \xB1273,790 years from 1970-01-01)` });
  return e5;
}
function ot(e5) {
  return tt(e5).epochMilliseconds / 1e3;
}
function at(e5) {
  if ("number" != typeof e5 || !Number.isFinite(e5)) throw new n2({ input: String(e5), reason: "fromUnixSeconds() expects a finite number of seconds" });
  return nt().fromEpochMilliseconds(rt(1e3 * e5, "seconds"));
}
function it(e5) {
  return nt().fromEpochMilliseconds(rt(e5, "milliseconds"));
}
function st(e5) {
  if ("number" != typeof e5 || !Number.isFinite(e5)) throw new n2({ input: String(e5), reason: "fromUnixMicroseconds() expects a finite number of microseconds" });
  return nt().fromEpochNanoseconds(lt(1000n * BigInt(Math.trunc(e5)), "microseconds"));
}
function lt(e5, t5) {
  if ("bigint" != typeof e5) throw new n2({ input: String(e5), reason: `fromUnix*() expects a bigint of ${t5}` });
  if (e5 > BigInt(_e) || e5 < -BigInt(Math.trunc(_e))) throw new n2({ input: e5.toString(), reason: `${t5} value is outside the representable Instant range (\xB18.64e21 ns \u2248 \xB1273,790 years from 1970-01-01)` });
  return e5;
}
function mt(e5) {
  return nt().fromEpochNanoseconds(lt(e5, "nanoseconds"));
}
function ct(e5) {
  return tt(e5).epochMilliseconds;
}
function dt(e5) {
  const { epochNanoseconds: t5 } = tt(e5);
  return Number(t5 / 1000n);
}
function ut(e5) {
  return tt(e5).epochNanoseconds;
}
function ft(e5) {
  if ("string" != typeof e5) throw new t2({ input: String(e5), reason: "parseSQL() expects a string" });
  if (e5.length > e4) throw new t2({ input: e5, reason: `input exceeds maximum length of ${e4} characters (got ${e5.length})` });
  const t5 = e5.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t5)) return G("yyyy-MM-dd", t5);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(t5)) return G("yyyy-MM-dd HH:mm:ss", t5);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(t5)) return Xe(t5);
  throw new t2({ input: e5, reason: "not a recognized SQL date/time format" });
}
function pt(e5) {
  const t5 = e5;
  return u5(e5, "number" == typeof t5?.hour ? "yyyy-MM-dd HH:mm:ss" : "yyyy-MM-dd");
}
var ht = [];
function gt(e5) {
  if (null === e5 || "object" != typeof e5 || Array.isArray(e5)) throw new Error("temporal-fmt: registerRelativeGrammar requires a grammar object with a language and matchers array.");
  if ("string" != typeof e5.language || 0 === e5.language.length) throw new Error("temporal-fmt: registerRelativeGrammar requires a non-empty language string.");
  if (e5.language.length > 35) throw new RangeError(`temporal-fmt: registerRelativeGrammar language tags must be at most 35 characters (got ${e5.language.length}).`);
  if (!Array.isArray(e5.matchers) || 0 === e5.matchers.length) throw new Error("temporal-fmt: registerRelativeGrammar requires at least one matcher.");
  if (e5.matchers.length > 1e3) throw new RangeError(`temporal-fmt: registerRelativeGrammar accepts at most 1000 matchers (got ${e5.matchers.length}).`);
  if (!e5.matchers.every((e6) => "function" == typeof e6)) throw new Error("temporal-fmt: registerRelativeGrammar matchers must all be functions.");
  const t5 = { ...e5, language: e5.language.toLowerCase() }, n6 = ht.findIndex((e6) => e6.language === t5.language);
  if (n6 >= 0) ht[n6] = t5;
  else {
    if (ht.length >= 100) throw new RangeError("temporal-fmt: registerRelativeGrammar reached the 100-grammar limit.");
    ht.push(t5);
  }
}
function yt() {
  return ht.map((e5) => e5.language);
}
function vt(e5) {
  return e5.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function wt(e5, t5) {
  if (e5 === t5) return 0;
  if (0 === e5.length) return t5.length;
  if (0 === t5.length) return e5.length;
  let n6 = new Array(t5.length + 1), r6 = new Array(t5.length + 1);
  for (let e6 = 0; e6 <= t5.length; e6++) n6[e6] = e6;
  for (let o8 = 1; o8 <= e5.length; o8++) {
    r6[0] = o8;
    for (let a12 = 1; a12 <= t5.length; a12++) {
      const i10 = e5[o8 - 1] === t5[a12 - 1] ? 0 : 1;
      r6[a12] = Math.min(n6[a12] + 1, r6[a12 - 1] + 1, n6[a12 - 1] + i10);
    }
    [n6, r6] = [r6, n6];
  }
  return n6[t5.length];
}
var St;
function bt(e5) {
  if ("number" != typeof e5.year) throw new Error("temporal-fmt: parseRelative reference date is missing year.");
  return e5.year;
}
function Tt(e5) {
  if ("number" != typeof e5.month) throw new Error("temporal-fmt: parseRelative reference date is missing month.");
  return e5.month;
}
function Mt(e5) {
  if ("number" != typeof e5.day) throw new Error("temporal-fmt: parseRelative reference date is missing day.");
  return e5.day;
}
function $t(e5) {
  const t5 = e5.dayOfWeek;
  if ("number" != typeof t5) throw new Error("temporal-fmt: parseRelative needs a reference date exposing dayOfWeek (a Temporal.PlainDate / PlainDateTime / ZonedDateTime).");
  return t5;
}
function kt(e5) {
  return [...e5.map(vt)].sort((e6, t5) => t5.length - e6.length).map((e6) => e6.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
}
function Dt(e5, t5, n6, r6) {
  return e5.PlainDate.from({ year: t5, month: n6, day: r6 }, { overflow: "reject" });
}
function Ct(e5, t5, n6) {
  return e5.PlainDate.from({ year: bt(t5), month: Tt(t5), day: Mt(t5) }).add({ days: n6 });
}
function xt(e5, t5, n6, r6) {
  const o8 = e5.PlainDate.from({ year: bt(t5), month: Tt(t5), day: Mt(t5) }), a12 = {};
  return "day" === r6 && (a12.days = n6), "week" === r6 && (a12.weeks = n6), "month" === r6 && (a12.months = n6), "year" === r6 && (a12.years = n6), o8.add(a12);
}
function Et(e5, t5, n6) {
  if ("next" === e5) {
    let e6 = n6 - t5;
    return e6 <= 0 && (e6 += 7), e6;
  }
  if ("last" === e5) {
    let e6 = n6 - t5;
    return e6 >= 0 && (e6 -= 7), e6;
  }
  return n6 - t5;
}
function zt(e5, t5, n6, r6) {
  const o8 = bt(t5), a12 = e5.PlainDate.from({ year: o8, month: Tt(t5), day: Mt(t5) });
  if (!e5.PlainDate.compare) throw new Error("temporal-fmt: parseRelative needs Temporal.PlainDate.compare to resolve month-day phrases; the active implementation does not expose it.");
  try {
    const t6 = e5.PlainDate.from({ year: o8, month: n6, day: r6 }, { overflow: "reject" });
    return e5.PlainDate.compare(t6, a12) >= 0 ? t6 : e5.PlainDate.from({ year: o8 + 1, month: n6, day: r6 }, { overflow: "reject" });
  } catch (t6) {
    try {
      return e5.PlainDate.from({ year: o8 + 1, month: n6, day: r6 }, { overflow: "reject" });
    } catch {
      throw new Error(`temporal-fmt: parseRelative can't resolve month ${n6} day ${r6} \u2014 it isn't a valid date in either ${o8} or ${o8 + 1}. Original error: ${t6.message}`);
    }
  }
}
function Rt(e5, t5) {
  const n6 = vt(e5), r6 = t5.findIndex((e6) => vt(e6) === n6);
  if (r6 < 0) throw new Error(`temporal-fmt: parseRelative internal error \u2014 weekday "${e5}" not in names list.`);
  return r6 + 1;
}
function Pt(e5, t5, n6 = []) {
  const r6 = vt(e5), o8 = t5.findIndex((e6) => vt(e6) === r6);
  if (o8 >= 0) return o8 + 1;
  const a12 = n6.findIndex((e6) => vt(e6) === r6);
  if (a12 >= 0) return a12 + 1;
  throw new Error(`temporal-fmt: parseRelative internal error \u2014 month "${e5}" not in names list.`);
}
var Ot = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
var Ft = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
var It = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var Nt = { supportedHint: 'Supported: weekday refs ("next Tuesday"), day offsets ("today"/"tomorrow"/"yesterday"), unit offsets ("in 3 days", "2 weeks ago"), and month-day ("March 5th").', matchers: [{ pattern: /^today$/i, resolve: (e5, t5) => Dt(t5.temporal, bt(t5.reference), Tt(t5.reference), Mt(t5.reference)) }, { pattern: /^tomorrow$/i, resolve: (e5, t5) => Ct(t5.temporal, t5.reference, 1) }, { pattern: /^yesterday$/i, resolve: (e5, t5) => Ct(t5.temporal, t5.reference, -1) }, { pattern: new RegExp(`^(next|last|this)\\s+(${kt(Ot)})$`, "i"), resolve: (e5, t5) => {
  const n6 = e5[1].toLowerCase(), r6 = Rt(e5[2], Ot), o8 = $t(t5.reference);
  return Ct(t5.temporal, t5.reference, Et(n6, o8, r6));
} }, { pattern: /^(in\s+)?(\d+)\s+(day|week|month|year)s?(?:\s+ago)?$/i, resolve: (e5, t5) => {
  const n6 = e5[1], r6 = e5[2], o8 = e5[3].toLowerCase(), a12 = !!n6, i10 = /\bago\b/i.test(e5[0]);
  if (!a12 && !i10) throw new Error(`temporal-fmt: parseRelative can't tell whether "${e5[0]}" is past or future \u2014 use "in ${r6} ${o8}s" or "${r6} ${o8}s ago".`);
  if (a12 && i10) throw new Error(`temporal-fmt: parseRelative got contradictory direction markers in "${e5[0]}" \u2014 "in N ${o8}s" is future and "N ${o8}s ago" is past; use one or the other.`);
  const s8 = a12 ? 1 : -1;
  return xt(t5.temporal, t5.reference, s8 * Number(r6), o8);
} }, { pattern: new RegExp(`^(${kt([...Ft, ...It])})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?$`, "i"), resolve: (e5, t5) => {
  const n6 = Pt(e5[1], Ft, It), r6 = Number(e5[2]);
  return zt(t5.temporal, t5.reference, n6, r6);
} }] };
var jt = ["lunes", "martes", "mi\xE9rcoles", "jueves", "viernes", "s\xE1bado", "domingo"];
var Lt = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
var At = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
var Ht = { supportedHint: 'Frases soportadas: referencias de d\xEDa de la semana ("el pr\xF3ximo lunes", "el lunes pasado", "este martes"), offsets de d\xEDa ("hoy"/"ma\xF1ana"/"ayer"), offsets de unidad ("en 3 d\xEDas", "hace 2 semanas"), y mes-d\xEDa ("5 de marzo").', matchers: [{ pattern: /^hoy$/i, resolve: (e5, t5) => Dt(t5.temporal, bt(t5.reference), Tt(t5.reference), Mt(t5.reference)) }, { pattern: /^ma[ñn]ana$/i, resolve: (e5, t5) => Ct(t5.temporal, t5.reference, 1) }, { pattern: /^ayer$/i, resolve: (e5, t5) => Ct(t5.temporal, t5.reference, -1) }, { pattern: new RegExp(`^(?:el\\s+)?(?:(pr[o\xF3]ximo|pasado)\\s+(${kt(jt)})|(${kt(jt)})\\s+(pr[o\xF3]ximo|pasado)|este\\s+(${kt(jt)}))$`, "i"), resolve: (e5, t5) => {
  let n6, r6;
  e5[1] && e5[2] ? (n6 = e5[1], r6 = e5[2]) : e5[3] && e5[4] ? (r6 = e5[3], n6 = e5[4]) : (n6 = "este", r6 = e5[5]);
  const o8 = "proximo" === vt(n6) ? "next" : "este" === n6.toLowerCase() ? "this" : "last", a12 = Rt(r6, jt), i10 = $t(t5.reference);
  return Ct(t5.temporal, t5.reference, Et(o8, i10, a12));
} }, { pattern: new RegExp("^(?:(en|dentro\\s+de)\\s+(\\d+)\\s+(d[i\xED]a|semana|mes|a[\xF1n]o)s?|(\\d+)\\s+(d[i\xED]a|semana|mes|a[\xF1n]o)s?\\s+(hace))$", "i"), resolve: (e5, t5) => {
  let n6, r6, o8;
  e5[1] && e5[2] && e5[3] ? (n6 = e5[2], r6 = e5[3], o8 = 1) : (n6 = e5[4], r6 = e5[5], o8 = -1);
  const a12 = Jt(r6);
  return xt(t5.temporal, t5.reference, o8 * Number(n6), a12);
} }, { pattern: new RegExp("^hace\\s+(\\d+)\\s+(d[i\xED]a|semana|mes|a[\xF1n]o)s?$", "i"), resolve: (e5, t5) => {
  const n6 = Number(e5[1]), r6 = Jt(e5[2]);
  return xt(t5.temporal, t5.reference, -n6, r6);
} }, { pattern: new RegExp("^(\\d+)\\s+(d[i\xED]a|semana|mes|a[\xF1n]o)s?$", "i"), resolve: (e5, t5) => {
  throw new Error(`temporal-fmt: parseRelative no puede decidir si "${e5[0]}" es pasado o futuro \u2014 usa "en ${e5[1]} ${e5[2]}s" o "hace ${e5[1]} ${e5[2]}s".`);
} }, { pattern: new RegExp(`^(\\d{1,2})\\.?\\s+de\\s+(${kt([...Lt, ...At])})(?:\\s+de\\s+(\\d{4}))?$`, "i"), resolve: (e5, t5) => {
  const n6 = Number(e5[1]), r6 = Pt(e5[2], Lt, At);
  return zt(t5.temporal, t5.reference, r6, n6);
} }] };
var Ut = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
var Wt = ["janvier", "f\xE9vrier", "mars", "avril", "mai", "juin", "juillet", "ao\xFBt", "septembre", "octobre", "novembre", "d\xE9cembre"];
var Zt = ["janv.", "f\xE9vr.", "mars", "avr.", "mai", "juin", "juil.", "ao\xFBt", "sept.", "oct.", "nov.", "d\xE9c."];
var Gt = { supportedHint: `Phrases prises en charge : r\xE9f\xE9rences de jour de la semaine ("lundi prochain", "mardi dernier", "ce mercredi"), d\xE9calages de jour ("aujourd'hui"/"demain"/"hier"), d\xE9calages d'unit\xE9 ("dans 3 jours", "il y a 2 semaines"), et mois-jour ("5 mars").`, matchers: [{ pattern: /^aujourd'hui$/i, resolve: (e5, t5) => Dt(t5.temporal, bt(t5.reference), Tt(t5.reference), Mt(t5.reference)) }, { pattern: /^demain$/i, resolve: (e5, t5) => Ct(t5.temporal, t5.reference, 1) }, { pattern: /^hier$/i, resolve: (e5, t5) => Ct(t5.temporal, t5.reference, -1) }, { pattern: new RegExp(`^(?:(${kt(Ut)})\\s+(prochain|dernier)|ce\\s+(${kt(Ut)}))$`, "i"), resolve: (e5, t5) => {
  let n6, r6;
  e5[1] && e5[2] ? (r6 = e5[1], n6 = "prochain" === e5[2].toLowerCase() ? "next" : "last") : (n6 = "this", r6 = e5[3]);
  const o8 = Rt(r6, Ut), a12 = $t(t5.reference);
  return Ct(t5.temporal, t5.reference, Et(n6, a12, o8));
} }, { pattern: new RegExp("^il\\s+y\\s+a\\s+(\\d+)\\s+(jour|semaine|mois|an|ann[e\xE9e]e)s?$", "i"), resolve: (e5, t5) => {
  const n6 = Number(e5[1]), r6 = Jt(e5[2]);
  return xt(t5.temporal, t5.reference, -n6, r6);
} }, { pattern: new RegExp("^dans\\s+(\\d+)\\s+(jour|semaine|mois|an|ann[e\xE9e]e)s?$", "i"), resolve: (e5, t5) => {
  const n6 = Number(e5[1]), r6 = Jt(e5[2]);
  return xt(t5.temporal, t5.reference, n6, r6);
} }, { pattern: new RegExp("^(\\d+)\\s+(jour|semaine|mois|an|ann[e\xE9e]e)s?$", "i"), resolve: (e5, t5) => {
  throw new Error(`temporal-fmt: parseRelative ne peut pas d\xE9terminer si "${e5[0]}" est pass\xE9 ou futur \u2014 utilisez "dans ${e5[1]} ${e5[2]}s" ou "il y a ${e5[1]} ${e5[2]}s".`);
} }, { pattern: new RegExp(`^(\\d{1,2})\\s+(${kt([...Wt, ...Zt])})(?:\\s+(\\d{4}))?$`, "i"), resolve: (e5, t5) => {
  const n6 = Number(e5[1]), r6 = Pt(e5[2], Wt, Zt);
  return zt(t5.temporal, t5.reference, r6, n6);
} }] };
var qt = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
var _t = ["Januar", "Februar", "M\xE4rz", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
var Xt = ["Jan", "Feb", "M\xE4r", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
var Yt = { supportedHint: 'Unterst\xFCtzte Phrasen: Wochentag-Bez\xFCge ("n\xE4chsten Dienstag", "letzten Freitag", "diesen Montag"), Tages-Offsets ("heute"/"morgen"/"gestern"), Einheiten-Offsets ("in 3 Tagen", "vor 2 Wochen"), und Monat-Tag ("5. M\xE4rz").', matchers: [{ pattern: /^heute$/i, resolve: (e5, t5) => Dt(t5.temporal, bt(t5.reference), Tt(t5.reference), Mt(t5.reference)) }, { pattern: /^morgen$/i, resolve: (e5, t5) => Ct(t5.temporal, t5.reference, 1) }, { pattern: /^gestern$/i, resolve: (e5, t5) => Ct(t5.temporal, t5.reference, -1) }, { pattern: new RegExp(`^(n(?:ae|a|\xE4)chsten|letzten|diesen)\\s+(${kt(qt)})$`, "i"), resolve: (e5, t5) => {
  const n6 = vt(e5[1]), r6 = "nachsten" === n6 || "naechsten" === n6 ? "next" : "diesen" === n6 ? "this" : "last", o8 = Rt(e5[2], qt), a12 = $t(t5.reference);
  return Ct(t5.temporal, t5.reference, Et(r6, a12, o8));
} }, { pattern: new RegExp("^vor\\s+(\\d+)\\s+(Tag(?:e|n|en)?|Woche(?:n)?|Monat(?:e|n|en)?|Jahr(?:e|n|en)?)$", "i"), resolve: (e5, t5) => {
  const n6 = Number(e5[1]), r6 = Jt(e5[2]);
  return xt(t5.temporal, t5.reference, -n6, r6);
} }, { pattern: new RegExp("^in\\s+(\\d+)\\s+(Tag(?:e|n|en)?|Woche(?:n)?|Monat(?:e|n|en)?|Jahr(?:e|n|en)?)$", "i"), resolve: (e5, t5) => {
  const n6 = Number(e5[1]), r6 = Jt(e5[2]);
  return xt(t5.temporal, t5.reference, n6, r6);
} }, { pattern: new RegExp("^(\\d+)\\s+(Tag(?:e|n|en)?|Woche(?:n)?|Monat(?:e|n|en)?|Jahr(?:e|n|en)?)$", "i"), resolve: (e5, t5) => {
  throw new Error(`temporal-fmt: parseRelative kann nicht erkennen, ob "${e5[0]}" Vergangenheit oder Zukunft ist \u2014 verwende "in ${e5[1]} ${e5[2]}" oder "vor ${e5[1]} ${e5[2]}".`);
} }, { pattern: new RegExp(`^(\\d{1,2})\\.?\\s+(${kt([..._t, ...Xt, "Maerz", "Maer"])})(?:\\s+(\\d{4}))?$`, "i"), resolve: (e5, t5) => {
  const n6 = Number(e5[1]), r6 = Pt(e5[2], _t, Xt);
  return zt(t5.temporal, t5.reference, r6, n6);
} }] };
var Qt = { en: Nt, es: Ht, fr: Gt, de: Yt };
function Jt(e5) {
  const t5 = vt(e5);
  if ("day" === t5 || "week" === t5 || "month" === t5 || "year" === t5) return t5;
  if ("dia" === t5) return "day";
  if ("semana" === t5) return "week";
  if ("mes" === t5) return "month";
  if ("ano" === t5 || "a\xF1o" === t5) return "year";
  if ("jour" === t5) return "day";
  if ("semaine" === t5) return "week";
  if ("mois" === t5) return "month";
  if ("an" === t5 || "annee" === t5) return "year";
  if ("tag" === t5 || "tagen" === t5) return "day";
  if ("woche" === t5 || "wochen" === t5) return "week";
  if ("monat" === t5 || "monaten" === t5) return "month";
  if ("jahr" === t5 || "jahren" === t5) return "year";
  throw new Error(`temporal-fmt: parseRelative internal error \u2014 unrecognized unit word "${e5}".`);
}
function Bt(e5, t5, n6 = {}) {
  const r6 = t5, o8 = l(), a12 = (e5 ?? "").trim().replace(/\s+/g, " ");
  if (0 === a12.length) throw new Error("temporal-fmt: parseRelative got an empty input string.");
  if (a12.length > 4096) throw new RangeError("temporal-fmt: parseRelative input is too large (maximum 4096 characters).");
  const i10 = vt(a12), s8 = n6 ?? {}, l11 = (function(e6) {
    if (!e6) return Nt;
    try {
      const t6 = new Intl.Locale(e6.replace(/_/g, "-")).language.toLowerCase();
      return Qt[t6] ?? Nt;
    } catch {
      return Nt;
    }
  })(s8.locale), m12 = { temporal: o8, reference: r6 }, c13 = (function(e6, t6, n7) {
    const r7 = e6.toLowerCase();
    for (const e7 of ht) if (e7.language === r7) for (const r8 of e7.matchers) {
      let e8;
      try {
        e8 = r8(t6);
      } catch {
        continue;
      }
      if (null === e8) continue;
      const o9 = l();
      if (e8.resolve) try {
        const t7 = e8.resolve(n7);
        return o9.PlainDate.from(t7, { overflow: "reject" });
      } catch {
        continue;
      }
      return o9.PlainDate.from({ year: e8.year ?? n7.year, month: e8.month ?? n7.month, day: e8.day ?? n7.day }, { overflow: "reject" });
    }
    return null;
  })((function(e6) {
    if (!e6) return "en";
    try {
      return new Intl.Locale(e6.replace(/_/g, "-")).language.toLowerCase();
    } catch {
      return "en";
    }
  })(s8.locale), a12, { year: r6.year, month: r6.month, day: r6.day, dayOfWeek: r6.dayOfWeek });
  if (null !== c13) return c13;
  const d12 = (e6) => {
    for (const t6 of l11.matchers) {
      const n7 = e6.match(t6.pattern);
      if (n7) return t6.resolve(n7, m12);
    }
    return Kt;
  }, u12 = d12(i10);
  if (u12 !== Kt) return u12;
  if (s8.fuzzy) {
    if (l11 !== Nt) throw new Error("temporal-fmt: parseRelative's { fuzzy: true } option currently only supports English. Pass no locale (or locale: 'en'), or omit { fuzzy: true } for this locale.");
    const e6 = (function(e7) {
      const t6 = (St || (St = Object.freeze([...Ot, ...Ft, ...It, "today", "tomorrow", "yesterday", "next", "last", "this", "in", "ago", "day", "days", "week", "weeks", "month", "months", "year", "years"].map(vt))), St), n7 = e7.split(" ");
      if (e7.length > 4096 || n7.length > 32) throw new RangeError("temporal-fmt: parseRelative fuzzy input is too large (maximum 4096 characters and 32 words).");
      let r7 = false;
      const o9 = n7.map((e8) => {
        if (/^\d+(?:st|nd|rd|th)?$/.test(e8)) return e8;
        if (t6.includes(e8)) return e8;
        let n8, o10 = 3;
        for (const r8 of t6) {
          const t7 = wt(e8, r8);
          t7 < o10 && (o10 = t7, n8 = r8);
        }
        return void 0 !== n8 && o10 <= 2 ? (r7 = true, n8) : e8;
      });
      return r7 ? o9.join(" ") : void 0;
    })(i10);
    if (void 0 !== e6) {
      const t6 = d12(e6);
      if (t6 !== Kt) return t6;
    }
  }
  throw new Error(`temporal-fmt: parseRelative doesn't recognize "${a12}". ` + l11.supportedHint);
}
var Kt = /* @__PURE__ */ Symbol("temporal-fmt: parseRelative no match");
var Vt = Object.freeze({ locale: y2, numberingSystem: "latn", firstDayOfWeek: 1, roundingMode: "nearest", disambiguation: "compatible", overflow: "reject", parseLenient: false, durationShowZeroValues: false });
function en(e5 = {}) {
  const t5 = { ...Vt, ...e5 };
  if ("string" != typeof t5.locale || 0 === t5.locale.length) throw new Error(`temporal-fmt: config.locale must be a non-empty string (got ${String(t5.locale)}).`);
  if (void 0 !== t5.numberingSystem && "string" != typeof t5.numberingSystem) throw new Error(`temporal-fmt: config.numberingSystem must be a string (got ${String(t5.numberingSystem)}).`);
  if (1 !== t5.firstDayOfWeek && 7 !== t5.firstDayOfWeek) throw new Error(`temporal-fmt: config.firstDayOfWeek must be 1 (Monday) or 7 (Sunday) (got ${t5.firstDayOfWeek}).`);
  if (!["nearest", "floor", "ceil", "trunc"].includes(t5.roundingMode)) throw new Error(`temporal-fmt: config.roundingMode "${t5.roundingMode}" is not recognized.`);
  if (!["compatible", "earlier", "later", "reject"].includes(t5.disambiguation)) throw new Error(`temporal-fmt: config.disambiguation "${t5.disambiguation}" is not recognized.`);
  if (!["constrain", "reject"].includes(t5.overflow)) throw new Error(`temporal-fmt: config.overflow "${t5.overflow}" is not recognized.`);
  return Object.freeze(t5);
}
function tn(e5, t5) {
  if (!e5) return t5;
  const n6 = {};
  return void 0 === t5.locale && (n6.locale = e5.locale), void 0 === t5.calendar && void 0 !== e5.calendar && (n6.calendar = e5.calendar), void 0 === t5.timezone && void 0 !== e5.timezone && (n6.timezone = e5.timezone), void 0 === t5.numberingSystem && (n6.numberingSystem = e5.numberingSystem), void 0 === t5.lenient && e5.parseLenient && (n6.lenient = true), { ...t5, ...n6 };
}
function nn(e5 = {}) {
  const t5 = e5 ?? {}, n6 = new Set(t5.weekend ?? [6, 7]), r6 = { ...t5.workingHours ?? {} };
  for (let e6 = 1; e6 <= 7; e6++) void 0 === r6[e6] && (r6[e6] = n6.has(e6) ? 0 : 8);
  return { weekend: n6, holidays: t5.holidays, workingHours: r6, halfDays: new Set(t5.halfDays ?? []) };
}
function rn(e5, t5) {
  const n6 = t5;
  let r6 = n6.dayOfWeek;
  if ("number" == typeof n6.year && "number" == typeof n6.month && "number" == typeof n6.day && (r6 = u2(n6.year, n6.month, n6.day)), "number" != typeof r6) throw new Error("temporal-fmt: isBusinessDay() needs a value with dayOfWeek (or year/month/day to compute it).");
  return !(e5.weekend.has(r6) || e5.holidays && e5.holidays.isHoliday(t5));
}
function on(e5, t5) {
  let n6 = n4(t5, 1, "days");
  for (let t6 = 0; t6 < sn; t6++) {
    if (rn(e5, n6)) return n6;
    n6 = n4(n6, 1, "days");
  }
  throw new Error(`temporal-fmt: nextBusinessDay() found no business day within ${sn} days \u2014 likely a misconfigured calendar (e.g. all days are weekends or holidays).`);
}
function an(e5, t5) {
  let n6 = n4(t5, -1, "days");
  for (let t6 = 0; t6 < sn; t6++) {
    if (rn(e5, n6)) return n6;
    n6 = n4(n6, -1, "days");
  }
  throw new Error(`temporal-fmt: previousBusinessDay() found no business day within ${sn} days \u2014 likely a misconfigured calendar.`);
}
var sn = 732;
var ln = 1e5;
function mn(e5) {
  if (!Number.isSafeInteger(e5)) throw new RangeError(`temporal-fmt: business-day count must be a finite safe integer (got ${e5}).`);
}
function cn(e5, t5) {
  const n6 = e5, r6 = t5;
  return 1e4 * n6.year + 100 * n6.month + n6.day - (1e4 * r6.year + 100 * r6.month + r6.day);
}
function dn(e5, t5, n6) {
  if (mn(n6), 0 === n6) return t5;
  const r6 = n6 > 0 ? 1 : -1, o8 = Math.abs(n6);
  if (o8 > ln) throw new RangeError("temporal-fmt: addBusinessDays() exceeded the 100000-day limit.");
  let a12 = t5;
  for (let t6 = 0; t6 < o8; t6++) a12 = r6 > 0 ? on(e5, a12) : an(e5, a12);
  return a12;
}
function un(e5, t5, n6) {
  return mn(n6), dn(e5, t5, -n6);
}
function fn(e5, t5, n6) {
  const r6 = cn(n6, t5);
  if (0 === r6) return 0;
  const o8 = r6 > 0 ? 1 : -1;
  let a12 = t5, i10 = 0, s8 = 0;
  for (; 0 !== cn(a12, n6); ) {
    if (a12 = n4(a12, o8, "days"), s8++, s8 > ln) throw new RangeError("temporal-fmt: differenceInBusinessDays() exceeded the 100000-day traversal limit.");
    rn(e5, a12) && (i10 += o8);
  }
  return i10;
}
function pn(e5) {
  if (!Array.isArray(e5)) throw new Error(`temporal-fmt: createHolidayCalendar() expects an array of holiday specs, got ${String(e5)}.`);
  const t5 = /* @__PURE__ */ new Map();
  function n6(n7) {
    let r6 = t5.get(n7);
    if (r6) return r6;
    if (t5.size >= 1e3) {
      const e6 = t5.keys().next().value;
      void 0 !== e6 && t5.delete(e6);
    }
    return r6 = e5.map((e6) => {
      let t6;
      return t6 = e6.compute ? e6.compute(n7) : { month: e6.month, day: e6.day }, { ...t6, name: e6.name };
    }), t5.set(n7, r6), r6;
  }
  return { isHoliday(e6) {
    const t6 = e6;
    if ("number" != typeof t6.year || "number" != typeof t6.month || "number" != typeof t6.day) throw new Error("temporal-fmt: isHoliday() needs a value with year/month/day.");
    return n6(t6.year).some((e7) => e7.month === t6.month && e7.day === t6.day);
  }, holidaysBetween(e6, t6) {
    const r6 = e6, o8 = t6;
    if ("number" != typeof r6?.year || "number" != typeof o8?.year) throw new Error("temporal-fmt: holidaysBetween() needs start/end values with year/month/day.");
    if (o8.year - r6.year > 5e3) throw new RangeError(`temporal-fmt: holidaysBetween() year range (${r6.year}\u2013${o8.year}) exceeds the 5000-year limit. Split the query into smaller ranges.`);
    const a12 = [];
    for (let e7 = r6.year; e7 <= o8.year; e7++) {
      const t7 = n6(e7);
      for (const n7 of t7) {
        const t8 = { year: e7, month: n7.month, day: n7.day };
        u8(t8, r6) >= 0 && u8(t8, o8) <= 0 && a12.push({ year: e7, month: n7.month, day: n7.day });
      }
    }
    return a12;
  } };
}
function hn(e5, t5) {
  let n6 = n4(t5, 1, "days");
  for (let t6 = 0; t6 < 1825; t6++) {
    if (e5.isHoliday(n6)) return n6;
    n6 = n4(n6, 1, "days");
  }
}
function gn(e5, t5) {
  let n6 = n4(t5, -1, "days");
  for (let t6 = 0; t6 < 1825; t6++) {
    if (e5.isHoliday(n6)) return n6;
    n6 = n4(n6, -1, "days");
  }
}
function yn(e5, t5, n6) {
  return e5.holidaysBetween(t5, n6);
}
function vn(e5 = {}) {
  const t5 = e5 ?? {}, n6 = [...x2], r6 = /* @__PURE__ */ new Set();
  for (const e6 of t5.tokens ?? []) r6.add(e6.name);
  for (const e6 of t5.tokens ?? []) {
    const t6 = n6.findIndex(([t7]) => t7 === e6.name);
    t6 >= 0 ? n6[t6] = [e6.name, e6.handler, e6.field] : n6.push([e6.name, e6.handler, e6.field]);
  }
  n6.sort((e6, t6) => t6[0].length - e6[0].length);
  const o8 = new Map(n6.map(([e6, t6, n7]) => [e6, { handler: t6, field: n7 }])), a12 = n6.map(([e6]) => e6);
  function i10(e6) {
    const t6 = [];
    let n7 = 0;
    for (; n7 < e6.length; ) {
      const r7 = e6[n7];
      if ("'" === r7) {
        if ("'" === e6[n7 + 1]) {
          s8(t6, "'"), n7 += 2;
          continue;
        }
        let r8 = n7 + 1, o10 = "", a13 = false;
        for (; r8 < e6.length; ) {
          if ("'" === e6[r8]) {
            if ("'" === e6[r8 + 1]) {
              o10 += "'", r8 += 2;
              continue;
            }
            a13 = true, r8 += 1;
            break;
          }
          o10 += e6[r8], r8 += 1;
        }
        if (!a13) throw new Error(`temporal-fmt: unterminated quote in format string "${e6}"`);
        s8(t6, o10), n7 = r8;
        continue;
      }
      const o9 = a12.find((t7) => e6.startsWith(t7, n7));
      if (o9) {
        const r8 = o9[o9.length - 1];
        if (e6[n7 + o9.length] === r8) {
          let t7 = n7 + o9.length;
          for (; e6[t7] === r8; ) t7 += 1;
          throw new o2({ token: e6.slice(n7, t7), format: e6, message: `temporal-fmt: "${e6.slice(n7, t7)}" in format string "${e6}" isn't a recognized token \u2014 did you mean "${o9}"?` });
        }
        t6.push({ kind: "token", value: o9 }), n7 += o9.length;
        continue;
      }
      s8(t6, r7), n7 += 1;
    }
    return t6;
  }
  function s8(e6, t6) {
    const n7 = e6[e6.length - 1];
    n7 && "literal" === n7.kind ? n7.value += t6 : e6.push({ kind: "literal", value: t6 });
  }
  const l11 = t5.defaultLocale ?? y2;
  return { format(e6, t6, n7 = {}) {
    if (t6.length > a4) throw new Error(`temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${t6.length}).`);
    const r7 = n7.locale ?? l11, a13 = i10(t6);
    let s9 = "";
    for (const t7 of a13) {
      if ("literal" === t7.kind) {
        s9 += t7.value;
        continue;
      }
      const n8 = o8.get(t7.value);
      if (!n8) throw new Error(`temporal-fmt: unknown token "${t7.value}"`);
      if (void 0 === e6[n8.field]) throw new Error(`temporal-fmt: token "${t7.value}" requires "${String(n8.field)}", which this Temporal object doesn't have.`);
      s9 += n8.handler(e6, r7);
    }
    return s9;
  }, formatToParts(e6, t6, n7 = {}) {
    if (t6.length > a4) throw new Error(`temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${t6.length}).`);
    const r7 = n7.locale ?? l11, a13 = i10(t6), s9 = [];
    for (const t7 of a13) {
      if ("literal" === t7.kind) {
        const e7 = s9[s9.length - 1];
        e7 && "literal" === e7.type ? e7.value += t7.value : s9.push({ type: "literal", value: t7.value });
        continue;
      }
      const n8 = o8.get(t7.value);
      if (!n8) throw new Error(`temporal-fmt: unknown token "${t7.value}"`);
      if (void 0 === e6[n8.field]) throw new Error(`temporal-fmt: token "${t7.value}" requires "${String(n8.field)}".`);
      s9.push({ type: "token", value: n8.handler(e6, r7), token: t7.value });
    }
    return s9;
  }, compileFormat(e6) {
    if (e6.length > a4) throw new Error(`temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${e6.length}).`);
    const t6 = i10(e6);
    return { formatStr: e6, pieces: t6.map((e7) => e7), format(e7, n7 = {}) {
      const r7 = n7.locale ?? l11;
      let a13 = "";
      for (const n8 of t6) {
        if ("literal" === n8.kind) {
          a13 += n8.value;
          continue;
        }
        const t7 = o8.get(n8.value);
        if (!t7) throw new Error(`temporal-fmt: unknown token "${n8.value}"`);
        if (void 0 === e7[t7.field]) throw new Error(`temporal-fmt: token "${n8.value}" requires "${String(t7.field)}".`);
        a13 += t7.handler(e7, r7);
      }
      return a13;
    }, formatToParts(e7, n7 = {}) {
      const r7 = n7.locale ?? l11, a13 = [];
      for (const n8 of t6) {
        if ("literal" === n8.kind) {
          const e8 = a13[a13.length - 1];
          e8 && "literal" === e8.type ? e8.value += n8.value : a13.push({ type: "literal", value: n8.value });
          continue;
        }
        const t7 = o8.get(n8.value);
        if (!t7) throw new Error(`temporal-fmt: unknown token "${n8.value}"`);
        if (void 0 === e7[t7.field]) throw new Error(`temporal-fmt: token "${n8.value}" requires "${String(t7.field)}".`);
        a13.push({ type: "token", value: t7.handler(e7, r7), token: n8.value });
      }
      return a13;
    } };
  } };
}
function wn(e5) {
  return /^y+$/.test(e5) ? "Year" : /^[ML]+$/.test(e5) ? "Month" : /^[decD]+$/.test(e5) ? "Day" : /^[Ec]+$/.test(e5) ? "Weekday" : /^[Qq]+$/.test(e5) ? "Quarter" : /^[Gg]+$/.test(e5) ? "Era" : /^[Hh]+$/.test(e5) ? "Hour" : /^m+$/.test(e5) ? "Minute" : /^s+$/.test(e5) ? "Second" : /^S+$/.test(e5) ? "Fractional Second" : "a" === e5 ? "Day Period" : "z" === e5 || "zzz" === e5 || "zzzz" === e5 ? "Time Zone" : /^[Xx]+$/.test(e5) ? "UTC Offset" : "do" === e5 ? "Ordinal Day" : "ww" === e5 || "RRRR" === e5 ? "ISO Week" : "Other";
}
function Sn() {
  return Ie.map((e5) => {
    const t5 = Fe[e5];
    return { label: e5, detail: t5.meaning, documentation: [t5.meaning, "", `Format-capable: ${t5.formatCapable}`, `Parse-capable: ${t5.parseCapable}`, `Locale-sensitive: ${t5.localeSensitive}`, `Calendar-sensitive: ${t5.calendarSensitive}`, `Timezone-sensitive: ${t5.timezoneSensitive}`, `Round-trip safe: ${t5.roundTripSafe}`, `Supported types: ${t5.supportedTypes.join(", ")}`].join("\n"), family: wn(e5) };
  });
}
function bn() {
  const e5 = {};
  for (const t5 of Ie) {
    const n6 = Fe[t5];
    e5[t5] = { signature: t5, summary: n6.meaning, details: ["Format-capable: " + (n6.formatCapable ? "yes" : "no"), "Parse-capable: " + (n6.parseCapable ? "yes" : "no"), "Locale-sensitive: " + (n6.localeSensitive ? "yes" : "no"), "Calendar-sensitive: " + (n6.calendarSensitive ? "yes" : "no"), "Timezone-sensitive: " + (n6.timezoneSensitive ? "yes" : "no"), "Round-trip safe: " + (n6.roundTripSafe ? "yes" : "no"), `Supported types: ${n6.supportedTypes.join(", ")}`].join("\n") };
  }
  return e5;
}
function Tn(e5) {
  const t5 = Ae(e5), n6 = [];
  for (const r6 of t5.warnings) {
    let t6, o8 = r6.message;
    "TWELVE_HOUR_WITHOUT_A" === r6.code ? t6 = 'Add an "a" token (e.g. "h:mm a") or use "H:mm" for 24-hour.' : "MIXED_12_AND_24_HOUR" === r6.code ? t6 = 'Pick one form: "HH:mm" for 24-hour or "h:mm a" for 12-hour.' : "AMBIGUOUS_NUMERIC_RUN" === r6.code ? t6 = 'Add a separator or use padded forms (e.g. "MM" instead of "M").' : "FORMAT_ONLY_TOKEN" === r6.code && (t6 = 'Use a parse-capable variant (e.g. "d" instead of "do").'), n6.push({ startColumn: 0, endColumn: e5.length, severity: "warning", message: o8, code: r6.code, suggestion: t6 });
  }
  return n6;
}
var Mn = [{ from: "YYYY", to: "yyyy" }, { from: "YY", to: "yy" }, { from: "MMMM", to: "MMMM" }, { from: "MMM", to: "MMM" }, { from: "MM", to: "MM" }, { from: "M", to: "M" }, { from: "DD", to: "dd" }, { from: "D", to: "d" }, { from: "Do", to: null, notes: `Ordinal day (AdvancedFormat) \u2014 use temporal-fmt's own "do" token instead.` }, { from: "dddd", to: "EEEE" }, { from: "ddd", to: "EEE" }, { from: "dd", to: null, notes: 'Min-name weekday (e.g. "Tu") \u2014 temporal-fmt has no equivalent width.' }, { from: "d", to: null, notes: 'Numeric weekday (0-6) \u2014 no temporal-fmt equivalent; not the same as "d" here, which is day-of-month.' }, { from: "HH", to: "HH" }, { from: "H", to: "H" }, { from: "hh", to: "hh" }, { from: "h", to: "h" }, { from: "kk", to: null, notes: "Hour 1-24 (AdvancedFormat) \u2014 no temporal-fmt equivalent." }, { from: "k", to: null, notes: "Hour 1-24 (AdvancedFormat) \u2014 no temporal-fmt equivalent." }, { from: "mm", to: "mm" }, { from: "m", to: "m" }, { from: "ss", to: "ss" }, { from: "s", to: "s" }, { from: "SSS", to: "SSS" }, { from: "SS", to: "SS" }, { from: "S", to: "S" }, { from: "A", to: "a", notes: "Uppercase AM/PM in Day.js \u2014 temporal-fmt is always lowercase." }, { from: "a", to: "a" }, { from: "ZZ", to: "XX", notes: "Numeric UTC offset, no colon." }, { from: "Z", to: "XXX", notes: "Numeric UTC offset with colon." }, { from: "X", to: null, notes: "Unix timestamp (seconds) \u2014 use fromUnixSeconds() instead." }, { from: "x", to: null, notes: "Unix timestamp (ms) \u2014 use fromUnixMilliseconds() instead." }, { from: "Qo", to: null, notes: "Ordinal quarter (AdvancedFormat) \u2014 no temporal-fmt equivalent." }, { from: "Q", to: "Q" }, { from: "Mo", to: null, notes: "Ordinal month (AdvancedFormat) \u2014 no temporal-fmt equivalent." }, { from: "ww", to: null, notes: `Locale-aware week of year \u2014 temporal-fmt's "ww" is a strict ISO week number and disagrees with Day.js's locale week for the same date. Compute locale weeks separately if needed.` }, { from: "wo", to: null, notes: "Ordinal locale week (AdvancedFormat) \u2014 no temporal-fmt equivalent." }, { from: "w", to: null, notes: 'Unpadded locale week of year \u2014 see the "ww" note; temporal-fmt has only ISO weeks.' }, { from: "gg", to: null, notes: "Two-digit locale week-numbering year \u2014 no temporal-fmt equivalent (RRRR is 4-digit ISO)." }, { from: "gggg", to: "RRRR", notes: "Week-numbering year \u2014 mapped, but Day.js's is locale-week-based while RRRR is strict ISO; values can differ at year boundaries." }, { from: "L", to: null, notes: "Localized date format (AdvancedFormat) \u2014 write the format string out explicitly." }, { from: "LL", to: null, notes: "Localized date format (AdvancedFormat) \u2014 write the format string out explicitly." }, { from: "LLL", to: null, notes: "Localized date format (AdvancedFormat) \u2014 write the format string out explicitly." }, { from: "LLLL", to: null, notes: "Localized date format (AdvancedFormat) \u2014 write the format string out explicitly." }, { from: "LT", to: null, notes: "Localized time format (AdvancedFormat) \u2014 write the format string out explicitly." }, { from: "LTS", to: null, notes: "Localized time format (AdvancedFormat) \u2014 write the format string out explicitly." }];
var $n = [{ from: "yyyy", to: "yyyy" }, { from: "yy", to: "yy" }, { from: "y", to: "y", notes: 'Unpadded calendar year, opt-in via useAdditionalWeekYearTokens \u2014 temporal-fmt has the same "y" token.' }, { from: "MMMM", to: "MMMM" }, { from: "MMM", to: "MMM" }, { from: "MM", to: "MM" }, { from: "M", to: "M" }, { from: "LLLL", to: "LLLL" }, { from: "LLL", to: "LLL" }, { from: "dd", to: "dd" }, { from: "d", to: "d" }, { from: "do", to: "do" }, { from: "DDD", to: "DDD" }, { from: "DD", to: "DD" }, { from: "D", to: "D", notes: `Day-of-year, opt-in via useAdditionalDayOfYearTokens \u2014 matches temporal-fmt's own "D" already.` }, { from: "EEEE", to: "EEEE" }, { from: "EEE", to: "EEE" }, { from: "eeee", to: null, notes: "Locale-aware numeric weekday \u2014 no temporal-fmt equivalent." }, { from: "cccc", to: "cccc" }, { from: "ccc", to: "ccc" }, { from: "HH", to: "HH" }, { from: "H", to: "H" }, { from: "hh", to: "hh" }, { from: "h", to: "h" }, { from: "mm", to: "mm" }, { from: "m", to: "m" }, { from: "ss", to: "ss" }, { from: "s", to: "s" }, { from: "SSS", to: "SSS" }, { from: "SS", to: "SS" }, { from: "S", to: "S" }, { from: "a", to: "a" }, { from: "aaa", to: "a" }, { from: "XXX", to: "XXX" }, { from: "XX", to: "XX" }, { from: "X", to: "X", notes: `Opt-in via useAdditionalDayOfYearTokens-adjacent rules in date-fns v3+; matches temporal-fmt's own "X" already.` }, { from: "xxx", to: "xxx" }, { from: "xx", to: "xx" }, { from: "x", to: "x" }, { from: "zzzz", to: "zzzz" }, { from: "zzz", to: "zzz" }, { from: "z", to: "z" }, { from: "QQQ", to: "QQQ" }, { from: "Q", to: "Q" }, { from: "QQQQ", to: null, notes: 'Long quarter name \u2014 temporal-fmt has Q (numeric) and QQQ ("Q1"-style) only.' }, { from: "Qo", to: null, notes: "Ordinal quarter \u2014 no temporal-fmt equivalent." }, { from: "GGGG", to: "GGGG" }, { from: "GGG", to: null, notes: 'Abbreviated era \u2014 temporal-fmt only has "G" (short) and "GGGG" (long).' }, { from: "GG", to: null, notes: 'Abbreviated era \u2014 temporal-fmt only has "G" (short) and "GGGG" (long).' }, { from: "G", to: "G" }, { from: "ww", to: null, notes: `Local week of year \u2014 temporal-fmt's "ww" is a strict ISO week number and disagrees with date-fns's locale week for the same date. Compute locale weeks separately if needed.` }, { from: "w", to: null, notes: `Unpadded local week number \u2014 temporal-fmt's "ww" is ISO-week and always 2-digit.` }, { from: "RRRR", to: "RRRR" }, { from: "R", to: null, notes: `Unpadded ISO week-numbering year \u2014 temporal-fmt's "RRRR" is always 4-digit.` }, { from: "Y", to: null, notes: 'Week-numbering year (locale week rules), opt-in \u2014 no temporal-fmt equivalent; "RRRR" is ISO week-numbering, a different rule set.' }, { from: "PPPP", to: null, notes: "Localized composite format \u2014 write the format string out explicitly." }, { from: "PPP", to: null, notes: "Localized composite format \u2014 write the format string out explicitly." }, { from: "PP", to: null, notes: "Localized composite format \u2014 write the format string out explicitly." }, { from: "P", to: null, notes: "Localized composite format \u2014 write the format string out explicitly." }, { from: "pppp", to: null, notes: "Localized composite format \u2014 write the format string out explicitly." }, { from: "ppp", to: null, notes: "Localized composite format \u2014 write the format string out explicitly." }, { from: "pp", to: null, notes: "Localized composite format \u2014 write the format string out explicitly." }, { from: "p", to: null, notes: "Localized composite format \u2014 write the format string out explicitly." }];
function kn(e5, t5) {
  let n6 = t5;
  return void 0 === n6 && (n6 = l().PlainDateTime.from({ year: 2026, month: 8, day: 4, hour: 15, minute: 45, second: 30, millisecond: 123 })), u5(n6, e5, { locale: "en-US" });
}
function Dn(e5) {
  return "README.md#token-reference";
}
function Cn(e5, t5) {
  const n6 = [];
  let r6 = 0;
  for (; r6 < e5.length; ) {
    const o8 = t5.find((t6) => e5.startsWith(t6, r6));
    if (o8) {
      n6.push({ kind: "token", value: o8 }), r6 += o8.length;
      continue;
    }
    const a12 = n6[n6.length - 1];
    a12 && "literal" === a12.kind ? a12.value += e5[r6] : n6.push({ kind: "literal", value: e5[r6] }), r6 += 1;
  }
  return n6;
}
function xn(e5, t5, n6, r6) {
  if (e5.length > a4) throw new RangeError(`temporal-fmt: format string exceeds maximum length of ${a4} characters (got ${e5.length}).`);
  const o8 = new Map(t5.map((e6) => [e6.from, e6.to])), a12 = [...o8.keys()].sort((e6, t6) => t6.length - e6.length), i10 = "brackets" === r6 ? (function(e6) {
    const t6 = [];
    let n7 = 0;
    for (; n7 < e6.length; ) if ("[" === e6[n7]) {
      const r7 = e6.indexOf("]", n7 + 1);
      if (-1 === r7) {
        t6.push({ kind: "literal", value: e6.slice(n7) });
        break;
      }
      t6.push({ kind: "literal", value: e6.slice(n7 + 1, r7) }), n7 = r7 + 1;
    } else {
      let r7 = n7;
      for (; r7 < e6.length && "[" !== e6[r7]; ) r7 += 1;
      t6.push({ kind: "token", value: e6.slice(n7, r7) }), n7 = r7;
    }
    return t6;
  })(e5) : (function(e6) {
    const t6 = [];
    let n7 = 0;
    for (; n7 < e6.length; ) if ("'" === e6[n7]) {
      let r7 = n7 + 1, o9 = "";
      for (; r7 < e6.length; ) {
        if ("'" === e6[r7]) {
          if ("'" === e6[r7 + 1]) {
            o9 += "'", r7 += 2;
            continue;
          }
          r7 += 1;
          break;
        }
        o9 += e6[r7], r7 += 1;
      }
      t6.push({ kind: "literal", value: o9 }), n7 = r7;
    } else {
      let r7 = n7;
      for (; r7 < e6.length && "'" !== e6[r7]; ) r7 += 1;
      t6.push({ kind: "token", value: e6.slice(n7, r7) }), n7 = r7;
    }
    return t6;
  })(e5), s8 = [], l11 = (e6) => {
    if ("" === e6) return;
    const t6 = s8[s8.length - 1];
    t6 && "quotedLiteral" === t6.kind ? t6.value += e6 : s8.push({ kind: "quotedLiteral", value: e6 });
  }, m12 = (e6) => {
    const t6 = s8[s8.length - 1];
    t6 && "raw" === t6.kind ? t6.value += e6 : s8.push({ kind: "raw", value: e6 });
  };
  for (const t6 of i10) if ("literal" !== t6.kind) for (const i11 of Cn(t6.value, a12)) if ("token" === i11.kind) {
    const t7 = o8.get(i11.value);
    if (null == t7) throw new Error(`temporal-fmt: "${i11.value}" has no ${n6} -> temporal-fmt mapping (in format string "${e5}"). Write the equivalent temporal-fmt token in by hand, or wrap it in ${"brackets" === r6 ? "brackets" : "quotes"} if it was meant as literal text.`);
    m12(t7);
  } else /[a-zA-Z]/.test(i11.value) ? l11(i11.value) : m12(i11.value);
  else /[a-zA-Z']/.test(t6.value) ? l11(t6.value) : m12(t6.value);
  return s8.map((e6) => "quotedLiteral" === e6.kind ? `'${e6.value.replace(/'/g, "''")}'` : e6.value).join("");
}
function En(e5) {
  return xn(e5, Mn, "Day.js", "brackets");
}
function zn(e5) {
  return xn(e5, $n, "date-fns", "quotes");
}
export {
  Ie as ALL_TOKEN_NAMES,
  l2 as AmbiguousInputError,
  $n as DATE_FNS_TO_TEMPORAL_FMT,
  Mn as DAYJS_TO_TEMPORAL_FMT,
  Vt as DEFAULT_CONFIG,
  z as FORMAT_ONLY_TOKENS,
  t2 as FormatSyntaxError,
  c as InvalidCalendarError,
  n2 as InvalidDateError,
  d as InvalidDurationError,
  m as InvalidLocaleError,
  s as InvalidOffsetError,
  a2 as InvalidTimeError,
  i as InvalidTimeZoneError,
  r as ParseMismatchError,
  c2 as SUPPORTED_NUMBERING_SYSTEMS,
  Fe as TOKEN_METADATA,
  e2 as TemporalFmtError,
  o2 as UnknownTokenError,
  n4 as add,
  dn as addBusinessDays,
  f7 as addDays,
  A2 as addDuration,
  l6 as addHours,
  M3 as addMilliseconds,
  d6 as addMinutes,
  i4 as addMonths,
  b6 as addSeconds,
  y6 as addWeeks,
  h7 as addYears,
  Ae as analyzeFormat,
  k3 as applyNumbering,
  w3 as applyParseNumbering,
  I3 as asDateFieldView,
  Pe as assertDuration,
  ke as assertInstant,
  De as assertPlainDate,
  xe as assertPlainDateTime,
  Re as assertPlainMonthDay,
  Ce as assertPlainTime,
  ze as assertPlainYearMonth,
  $e as assertTemporal,
  Ee as assertZonedDateTime,
  q2 as balanceDuration,
  f10 as between,
  $3 as ceil,
  m8 as clamp,
  u8 as compare,
  W2 as compareDuration,
  c3 as compileFormat,
  K as compileParser,
  p3 as convertDigits,
  b2 as convertDigitsToAscii,
  nn as createBusinessCalendar,
  en as createConfig,
  vn as createFormatter,
  pn as createHolidayCalendar,
  d4 as dayOfYear,
  a5 as daysInMonth,
  m5 as daysInYear,
  W3 as difference,
  fn as differenceInBusinessDays,
  D3 as differenceInDays,
  E4 as differenceInHours,
  R2 as differenceInMilliseconds,
  I5 as differenceInMinutes,
  z3 as differenceInMonths,
  N3 as differenceInSeconds,
  A3 as differenceInWeeks,
  v4 as differenceInYears,
  W as endOf,
  He as explainFormat,
  Ze as fieldForToken,
  b5 as floor,
  u5 as format,
  le as formatDistance,
  me as formatDistanceToNow,
  p5 as formatDuration,
  x4 as formatDurationToParts,
  et as formatHTTPDate,
  Ye as formatISO,
  N2 as formatISODuration,
  Ke as formatRFC2822,
  Je as formatRFC3339,
  m10 as formatRRule,
  k9 as formatRange,
  D5 as formatRangeToParts,
  o6 as formatRelative,
  c8 as formatRelativeToNow,
  pt as formatSQL,
  h4 as formatToParts,
  st as fromUnixMicroseconds,
  it as fromUnixMilliseconds,
  mt as fromUnixNanoseconds,
  at as fromUnixSeconds,
  Sn as getAutocompleteData,
  Dn as getDocUrl,
  bn as getHoverDocs,
  Tn as getInlineDiagnostics,
  c9 as getLocale,
  l5 as getMonth,
  c12 as getNextTransition,
  a11 as getOffset,
  s7 as getOffsetNanoseconds,
  d10 as getPreviousTransition,
  c4 as getQuarter,
  i9 as getTimeZone,
  l10 as getTransitions,
  p4 as getWeekday,
  i6 as hasLocale,
  yn as holidaysBetween,
  m9 as intersection,
  f9 as intersects,
  a9 as interval,
  l8 as intervalContains,
  g8 as intervalDifference,
  h9 as intervalIsAfter,
  p8 as intervalIsBefore,
  y8 as intervalSubtract,
  c7 as isAfter,
  s4 as isBefore,
  y7 as isBetween,
  rn as isBusinessDay,
  m11 as isDST,
  be as isDuration,
  i5 as isEqual,
  ve as isInstant,
  y4 as isLeapMonth,
  u6 as isLeapYear,
  pe as isPlainDate,
  ge as isPlainDateTime,
  Se as isPlainMonthDay,
  he as isPlainTime,
  we as isPlainYearMonth,
  p7 as isSameDay,
  M4 as isSameMonth,
  k8 as isSameQuarter,
  b7 as isSameWeek,
  T3 as isSameYear,
  Te as isTemporal,
  g7 as isToday,
  w7 as isTomorrow,
  Ue as isValidFormat,
  v5 as isWeekday,
  j4 as isWeekend,
  D4 as isYesterday,
  ye as isZonedDateTime,
  T4 as legacyCompileFormat,
  b9 as legacyCompileParser,
  d11 as legacyFormat,
  y11 as legacyFormatToParts,
  w9 as legacyMatchesFormat,
  X2 as legacyParse,
  v7 as legacyParseToParts,
  z4 as legacySafeParse,
  E6 as legacyTryParse,
  yt as listRegisteredGrammars,
  je as listTokens,
  w9 as matchesFormat,
  l7 as max,
  w8 as mergeIntervals,
  tn as mergeWithConfig,
  f8 as min,
  i3 as monthsInYear,
  on as nextBusinessDay,
  hn as nextHoliday,
  c10 as overlaps,
  G as parse,
  E3 as parseDuration,
  Ve as parseHTTPDate,
  Xe as parseISO,
  I4 as parseISODuration,
  Be as parseRFC2822,
  Qe as parseRFC3339,
  h10 as parseRRule,
  Bt as parseRelative,
  ft as parseSQL,
  B as parseToParts,
  p9 as possibleInstantsFor,
  kn as previewFormat,
  an as previousBusinessDay,
  gn as previousHoliday,
  l9 as recurrence,
  a8 as registerLocale,
  p as registerLocaleVocab,
  gt as registerRelativeGrammar,
  r5 as resolveZoned,
  k6 as round,
  D2 as roundDuration,
  D2 as roundDurationAlias,
  J as safeParse,
  n as setTemporal,
  d9 as skip,
  j5 as splitInterval,
  S2 as startOf,
  m7 as subtract,
  un as subtractBusinessDays,
  g6 as subtractDays,
  H2 as subtractDuration,
  j3 as subtractHours,
  U3 as subtractMilliseconds,
  x5 as subtractMinutes,
  p6 as subtractMonths,
  O4 as subtractSeconds,
  w6 as subtractWeeks,
  k7 as subtractYears,
  s6 as take,
  dt as toUnixMicroseconds,
  ct as toUnixMilliseconds,
  ut as toUnixNanoseconds,
  ot as toUnixSeconds,
  Le as tokenInfo,
  Ne as tokenizeFormat,
  z2 as totalDuration,
  zn as translateDateFnsFormatString,
  En as translateDayjsFormatString,
  v3 as truncate,
  F as tryParse,
  b8 as union,
  We as validateFormat,
  s3 as weekOfYear,
  h5 as weekYear
};
