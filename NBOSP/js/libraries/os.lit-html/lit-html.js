// NBOSP/node_modules/lit-html/lit-html.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var t = globalThis;
var i = (t6) => t6;
var s = t.trustedTypes;
var e = s ? s.createPolicy("lit-html", { createHTML: (t6) => t6 }) : void 0;
var h = "$lit$";
var o = `lit$${Math.random().toFixed(9).slice(2)}$`;
var n = "?" + o;
var r = `<${n}>`;
var l = document;
var c = () => l.createComment("");
var a = (t6) => null === t6 || "object" != typeof t6 && "function" != typeof t6;
var u = Array.isArray;
var d = (t6) => u(t6) || "function" == typeof t6?.[Symbol.iterator];
var f = "[ 	\n\f\r]";
var v = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g;
var _ = /-->/g;
var m = />/g;
var p = RegExp(`>|${f}(?:([^\\s"'>=/]+)(${f}*=${f}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g");
var g = /'/g;
var $ = /"/g;
var y = /^(?:script|style|textarea|title)$/i;
var x = (t6) => (i7, ...s5) => ({ _$litType$: t6, strings: i7, values: s5 });
var b = x(1);
var w = x(2);
var T = x(3);
var E = /* @__PURE__ */ Symbol.for("lit-noChange");
var A = /* @__PURE__ */ Symbol.for("lit-nothing");
var C = /* @__PURE__ */ new WeakMap();
var P = l.createTreeWalker(l, 129);
function V(t6, i7) {
  if (!u(t6) || !t6.hasOwnProperty("raw")) throw Error("invalid template strings array");
  return void 0 !== e ? e.createHTML(i7) : i7;
}
var N = (t6, i7) => {
  const s5 = t6.length - 1, e8 = [];
  let n7, l4 = 2 === i7 ? "<svg>" : 3 === i7 ? "<math>" : "", c7 = v;
  for (let i8 = 0; i8 < s5; i8++) {
    const s6 = t6[i8];
    let a2, u4, d4 = -1, f4 = 0;
    for (; f4 < s6.length && (c7.lastIndex = f4, u4 = c7.exec(s6), null !== u4); ) f4 = c7.lastIndex, c7 === v ? "!--" === u4[1] ? c7 = _ : void 0 !== u4[1] ? c7 = m : void 0 !== u4[2] ? (y.test(u4[2]) && (n7 = RegExp("</" + u4[2], "g")), c7 = p) : void 0 !== u4[3] && (c7 = p) : c7 === p ? ">" === u4[0] ? (c7 = n7 ?? v, d4 = -1) : void 0 === u4[1] ? d4 = -2 : (d4 = c7.lastIndex - u4[2].length, a2 = u4[1], c7 = void 0 === u4[3] ? p : '"' === u4[3] ? $ : g) : c7 === $ || c7 === g ? c7 = p : c7 === _ || c7 === m ? c7 = v : (c7 = p, n7 = void 0);
    const x2 = c7 === p && t6[i8 + 1].startsWith("/>") ? " " : "";
    l4 += c7 === v ? s6 + r : d4 >= 0 ? (e8.push(a2), s6.slice(0, d4) + h + s6.slice(d4) + o + x2) : s6 + o + (-2 === d4 ? i8 : x2);
  }
  return [V(t6, l4 + (t6[s5] || "<?>") + (2 === i7 ? "</svg>" : 3 === i7 ? "</math>" : "")), e8];
};
var S = class _S {
  constructor({ strings: t6, _$litType$: i7 }, e8) {
    let r5;
    this.parts = [];
    let l4 = 0, a2 = 0;
    const u4 = t6.length - 1, d4 = this.parts, [f4, v3] = N(t6, i7);
    if (this.el = _S.createElement(f4, e8), P.currentNode = this.el.content, 2 === i7 || 3 === i7) {
      const t7 = this.el.content.firstChild;
      t7.replaceWith(...t7.childNodes);
    }
    for (; null !== (r5 = P.nextNode()) && d4.length < u4; ) {
      if (1 === r5.nodeType) {
        if (r5.hasAttributes()) for (const t7 of r5.getAttributeNames()) if (t7.endsWith(h)) {
          const i8 = v3[a2++], s5 = r5.getAttribute(t7).split(o), e9 = /([.?@])?(.*)/.exec(i8);
          d4.push({ type: 1, index: l4, name: e9[2], strings: s5, ctor: "." === e9[1] ? I : "?" === e9[1] ? L : "@" === e9[1] ? z : H }), r5.removeAttribute(t7);
        } else t7.startsWith(o) && (d4.push({ type: 6, index: l4 }), r5.removeAttribute(t7));
        if (y.test(r5.tagName)) {
          const t7 = r5.textContent.split(o), i8 = t7.length - 1;
          if (i8 > 0) {
            r5.textContent = s ? s.emptyScript : "";
            for (let s5 = 0; s5 < i8; s5++) r5.append(t7[s5], c()), P.nextNode(), d4.push({ type: 2, index: ++l4 });
            r5.append(t7[i8], c());
          }
        }
      } else if (8 === r5.nodeType) if (r5.data === n) d4.push({ type: 2, index: l4 });
      else {
        let t7 = -1;
        for (; -1 !== (t7 = r5.data.indexOf(o, t7 + 1)); ) d4.push({ type: 7, index: l4 }), t7 += o.length - 1;
      }
      l4++;
    }
  }
  static createElement(t6, i7) {
    const s5 = l.createElement("template");
    return s5.innerHTML = t6, s5;
  }
};
function M(t6, i7, s5 = t6, e8) {
  if (i7 === E) return i7;
  let h8 = void 0 !== e8 ? s5._$Co?.[e8] : s5._$Cl;
  const o13 = a(i7) ? void 0 : i7._$litDirective$;
  return h8?.constructor !== o13 && (h8?._$AO?.(false), void 0 === o13 ? h8 = void 0 : (h8 = new o13(t6), h8._$AT(t6, s5, e8)), void 0 !== e8 ? (s5._$Co ??= [])[e8] = h8 : s5._$Cl = h8), void 0 !== h8 && (i7 = M(t6, h8._$AS(t6, i7.values), h8, e8)), i7;
}
var R = class {
  constructor(t6, i7) {
    this._$AV = [], this._$AN = void 0, this._$AD = t6, this._$AM = i7;
  }
  get parentNode() {
    return this._$AM.parentNode;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  u(t6) {
    const { el: { content: i7 }, parts: s5 } = this._$AD, e8 = (t6?.creationScope ?? l).importNode(i7, true);
    P.currentNode = e8;
    let h8 = P.nextNode(), o13 = 0, n7 = 0, r5 = s5[0];
    for (; void 0 !== r5; ) {
      if (o13 === r5.index) {
        let i8;
        2 === r5.type ? i8 = new k(h8, h8.nextSibling, this, t6) : 1 === r5.type ? i8 = new r5.ctor(h8, r5.name, r5.strings, this, t6) : 6 === r5.type && (i8 = new Z(h8, this, t6)), this._$AV.push(i8), r5 = s5[++n7];
      }
      o13 !== r5?.index && (h8 = P.nextNode(), o13++);
    }
    return P.currentNode = l, e8;
  }
  p(t6) {
    let i7 = 0;
    for (const s5 of this._$AV) void 0 !== s5 && (void 0 !== s5.strings ? (s5._$AI(t6, s5, i7), i7 += s5.strings.length - 2) : s5._$AI(t6[i7])), i7++;
  }
};
var k = class _k {
  get _$AU() {
    return this._$AM?._$AU ?? this._$Cv;
  }
  constructor(t6, i7, s5, e8) {
    this.type = 2, this._$AH = A, this._$AN = void 0, this._$AA = t6, this._$AB = i7, this._$AM = s5, this.options = e8, this._$Cv = e8?.isConnected ?? true;
  }
  get parentNode() {
    let t6 = this._$AA.parentNode;
    const i7 = this._$AM;
    return void 0 !== i7 && 11 === t6?.nodeType && (t6 = i7.parentNode), t6;
  }
  get startNode() {
    return this._$AA;
  }
  get endNode() {
    return this._$AB;
  }
  _$AI(t6, i7 = this) {
    t6 = M(this, t6, i7), a(t6) ? t6 === A || null == t6 || "" === t6 ? (this._$AH !== A && this._$AR(), this._$AH = A) : t6 !== this._$AH && t6 !== E && this._(t6) : void 0 !== t6._$litType$ ? this.$(t6) : void 0 !== t6.nodeType ? this.T(t6) : d(t6) ? this.k(t6) : this._(t6);
  }
  O(t6) {
    return this._$AA.parentNode.insertBefore(t6, this._$AB);
  }
  T(t6) {
    this._$AH !== t6 && (this._$AR(), this._$AH = this.O(t6));
  }
  _(t6) {
    this._$AH !== A && a(this._$AH) ? this._$AA.nextSibling.data = t6 : this.T(l.createTextNode(t6)), this._$AH = t6;
  }
  $(t6) {
    const { values: i7, _$litType$: s5 } = t6, e8 = "number" == typeof s5 ? this._$AC(t6) : (void 0 === s5.el && (s5.el = S.createElement(V(s5.h, s5.h[0]), this.options)), s5);
    if (this._$AH?._$AD === e8) this._$AH.p(i7);
    else {
      const t7 = new R(e8, this), s6 = t7.u(this.options);
      t7.p(i7), this.T(s6), this._$AH = t7;
    }
  }
  _$AC(t6) {
    let i7 = C.get(t6.strings);
    return void 0 === i7 && C.set(t6.strings, i7 = new S(t6)), i7;
  }
  k(t6) {
    u(this._$AH) || (this._$AH = [], this._$AR());
    const i7 = this._$AH;
    let s5, e8 = 0;
    for (const h8 of t6) e8 === i7.length ? i7.push(s5 = new _k(this.O(c()), this.O(c()), this, this.options)) : s5 = i7[e8], s5._$AI(h8), e8++;
    e8 < i7.length && (this._$AR(s5 && s5._$AB.nextSibling, e8), i7.length = e8);
  }
  _$AR(t6 = this._$AA.nextSibling, s5) {
    for (this._$AP?.(false, true, s5); t6 !== this._$AB; ) {
      const s6 = i(t6).nextSibling;
      i(t6).remove(), t6 = s6;
    }
  }
  setConnected(t6) {
    void 0 === this._$AM && (this._$Cv = t6, this._$AP?.(t6));
  }
};
var H = class {
  get tagName() {
    return this.element.tagName;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  constructor(t6, i7, s5, e8, h8) {
    this.type = 1, this._$AH = A, this._$AN = void 0, this.element = t6, this.name = i7, this._$AM = e8, this.options = h8, s5.length > 2 || "" !== s5[0] || "" !== s5[1] ? (this._$AH = Array(s5.length - 1).fill(new String()), this.strings = s5) : this._$AH = A;
  }
  _$AI(t6, i7 = this, s5, e8) {
    const h8 = this.strings;
    let o13 = false;
    if (void 0 === h8) t6 = M(this, t6, i7, 0), o13 = !a(t6) || t6 !== this._$AH && t6 !== E, o13 && (this._$AH = t6);
    else {
      const e9 = t6;
      let n7, r5;
      for (t6 = h8[0], n7 = 0; n7 < h8.length - 1; n7++) r5 = M(this, e9[s5 + n7], i7, n7), r5 === E && (r5 = this._$AH[n7]), o13 ||= !a(r5) || r5 !== this._$AH[n7], r5 === A ? t6 = A : t6 !== A && (t6 += (r5 ?? "") + h8[n7 + 1]), this._$AH[n7] = r5;
    }
    o13 && !e8 && this.j(t6);
  }
  j(t6) {
    t6 === A ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, t6 ?? "");
  }
};
var I = class extends H {
  constructor() {
    super(...arguments), this.type = 3;
  }
  j(t6) {
    this.element[this.name] = t6 === A ? void 0 : t6;
  }
};
var L = class extends H {
  constructor() {
    super(...arguments), this.type = 4;
  }
  j(t6) {
    this.element.toggleAttribute(this.name, !!t6 && t6 !== A);
  }
};
var z = class extends H {
  constructor(t6, i7, s5, e8, h8) {
    super(t6, i7, s5, e8, h8), this.type = 5;
  }
  _$AI(t6, i7 = this) {
    if ((t6 = M(this, t6, i7, 0) ?? A) === E) return;
    const s5 = this._$AH, e8 = t6 === A && s5 !== A || t6.capture !== s5.capture || t6.once !== s5.once || t6.passive !== s5.passive, h8 = t6 !== A && (s5 === A || e8);
    e8 && this.element.removeEventListener(this.name, this, s5), h8 && this.element.addEventListener(this.name, this, t6), this._$AH = t6;
  }
  handleEvent(t6) {
    "function" == typeof this._$AH ? this._$AH.call(this.options?.host ?? this.element, t6) : this._$AH.handleEvent(t6);
  }
};
var Z = class {
  constructor(t6, i7, s5) {
    this.element = t6, this.type = 6, this._$AN = void 0, this._$AM = i7, this.options = s5;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  _$AI(t6) {
    M(this, t6);
  }
};
var j = { M: h, P: o, A: n, C: 1, L: N, R, D: d, V: M, I: k, H, N: L, U: z, B: I, F: Z };
var B = t.litHtmlPolyfillSupport;
B?.(S, k), (t.litHtmlVersions ??= []).push("3.3.3");
var D = (t6, i7, s5) => {
  const e8 = s5?.renderBefore ?? i7;
  let h8 = e8._$litPart$;
  if (void 0 === h8) {
    const t7 = s5?.renderBefore ?? null;
    e8._$litPart$ = h8 = new k(i7.insertBefore(c(), t7), t7, void 0, s5 ?? {});
  }
  return h8._$AI(t6), h8;
};

// NBOSP/node_modules/lit-html/directive-helpers.js
/**
 * @license
 * Copyright 2020 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var { I: t2 } = j;
var i2 = (o13) => o13;
var n2 = (o13) => null === o13 || "object" != typeof o13 && "function" != typeof o13;
var e2 = { HTML: 1, SVG: 2, MATHML: 3 };
var l2 = (o13, t6) => void 0 === t6 ? void 0 !== o13?._$litType$ : o13?._$litType$ === t6;
var d2 = (o13) => null != o13?._$litType$?.h;
var c2 = (o13) => void 0 !== o13?._$litDirective$;
var f2 = (o13) => o13?._$litDirective$;
var r2 = (o13) => void 0 === o13.strings;
var s2 = () => document.createComment("");
var v2 = (o13, n7, e8) => {
  const l4 = o13._$AA.parentNode, d4 = void 0 === n7 ? o13._$AB : n7._$AA;
  if (void 0 === e8) {
    const i7 = l4.insertBefore(s2(), d4), n8 = l4.insertBefore(s2(), d4);
    e8 = new t2(i7, n8, o13, o13.options);
  } else {
    const t6 = e8._$AB.nextSibling, n8 = e8._$AM, c7 = n8 !== o13;
    if (c7) {
      let t7;
      e8._$AQ?.(o13), e8._$AM = o13, void 0 !== e8._$AP && (t7 = o13._$AU) !== n8._$AU && e8._$AP(t7);
    }
    if (t6 !== d4 || c7) {
      let o14 = e8._$AA;
      for (; o14 !== t6; ) {
        const t7 = i2(o14).nextSibling;
        i2(l4).insertBefore(o14, d4), o14 = t7;
      }
    }
  }
  return e8;
};
var u2 = (o13, t6, i7 = o13) => (o13._$AI(t6, i7), o13);
var m2 = {};
var p2 = (o13, t6 = m2) => o13._$AH = t6;
var M2 = (o13) => o13._$AH;
var h2 = (o13) => {
  o13._$AR(), o13._$AA.remove();
};
var j2 = (o13) => {
  o13._$AR();
};

// NBOSP/node_modules/lit-html/directive.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var t3 = { ATTRIBUTE: 1, CHILD: 2, PROPERTY: 3, BOOLEAN_ATTRIBUTE: 4, EVENT: 5, ELEMENT: 6 };
var e3 = (t6) => (...e8) => ({ _$litDirective$: t6, values: e8 });
var i3 = class {
  constructor(t6) {
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  _$AT(t6, e8, i7) {
    this._$Ct = t6, this._$AM = e8, this._$Ci = i7;
  }
  _$AS(t6, e8) {
    return this.update(t6, e8);
  }
  update(t6, e8) {
    return this.render(...e8);
  }
};

// NBOSP/node_modules/lit-html/async-directive.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var s3 = (i7, t6) => {
  const e8 = i7._$AN;
  if (void 0 === e8) return false;
  for (const i8 of e8) i8._$AO?.(t6, false), s3(i8, t6);
  return true;
};
var o2 = (i7) => {
  let t6, e8;
  do {
    if (void 0 === (t6 = i7._$AM)) break;
    e8 = t6._$AN, e8.delete(i7), i7 = t6;
  } while (0 === e8?.size);
};
var r3 = (i7) => {
  for (let t6; t6 = i7._$AM; i7 = t6) {
    let e8 = t6._$AN;
    if (void 0 === e8) t6._$AN = e8 = /* @__PURE__ */ new Set();
    else if (e8.has(i7)) break;
    e8.add(i7), c3(t6);
  }
};
function h3(i7) {
  void 0 !== this._$AN ? (o2(this), this._$AM = i7, r3(this)) : this._$AM = i7;
}
function n3(i7, t6 = false, e8 = 0) {
  const r5 = this._$AH, h8 = this._$AN;
  if (void 0 !== h8 && 0 !== h8.size) if (t6) if (Array.isArray(r5)) for (let i8 = e8; i8 < r5.length; i8++) s3(r5[i8], false), o2(r5[i8]);
  else null != r5 && (s3(r5, false), o2(r5));
  else s3(this, i7);
}
var c3 = (i7) => {
  i7.type == t3.CHILD && (i7._$AP ??= n3, i7._$AQ ??= h3);
};
var f3 = class extends i3 {
  constructor() {
    super(...arguments), this._$AN = void 0;
  }
  _$AT(i7, t6, e8) {
    super._$AT(i7, t6, e8), r3(this), this.isConnected = i7._$AU;
  }
  _$AO(i7, t6 = true) {
    i7 !== this.isConnected && (this.isConnected = i7, i7 ? this.reconnected?.() : this.disconnected?.()), t6 && (s3(this, i7), o2(this));
  }
  setValue(t6) {
    if (r2(this._$Ct)) this._$Ct._$AI(t6, this);
    else {
      const i7 = [...this._$Ct._$AH];
      i7[this._$Ci] = t6, this._$Ct._$AI(i7, this, 0);
    }
  }
  disconnected() {
  }
  reconnected() {
  }
};

// NBOSP/node_modules/lit-html/directives/private-async-helpers.js
/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var t4 = async (t6, s5) => {
  for await (const i7 of t6) if (false === await s5(i7)) return;
};
var s4 = class {
  constructor(t6) {
    this.G = t6;
  }
  disconnect() {
    this.G = void 0;
  }
  reconnect(t6) {
    this.G = t6;
  }
  deref() {
    return this.G;
  }
};
var i4 = class {
  constructor() {
    this.Y = void 0, this.Z = void 0;
  }
  get() {
    return this.Y;
  }
  pause() {
    this.Y ??= new Promise((t6) => this.Z = t6);
  }
  resume() {
    this.Z?.(), this.Y = this.Z = void 0;
  }
};

// NBOSP/node_modules/lit-html/directives/async-replace.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var o3 = class extends f3 {
  constructor() {
    super(...arguments), this._$CK = new s4(this), this._$CX = new i4();
  }
  render(i7, s5) {
    return E;
  }
  update(i7, [s5, r5]) {
    if (this.isConnected || this.disconnected(), s5 === this._$CJ) return E;
    this._$CJ = s5;
    let n7 = 0;
    const { _$CK: o13, _$CX: h8 } = this;
    return t4(s5, async (t6) => {
      for (; h8.get(); ) await h8.get();
      const i8 = o13.deref();
      if (void 0 !== i8) {
        if (i8._$CJ !== s5) return false;
        void 0 !== r5 && (t6 = r5(t6, n7)), i8.commitValue(t6, n7), n7++;
      }
      return true;
    }), E;
  }
  commitValue(t6, i7) {
    this.setValue(t6);
  }
  disconnected() {
    this._$CK.disconnect(), this._$CX.pause();
  }
  reconnected() {
    this._$CK.reconnect(this), this._$CX.resume();
  }
};
var h4 = e3(o3);

// NBOSP/node_modules/lit-html/directives/async-append.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var c4 = e3(class extends o3 {
  constructor(r5) {
    if (super(r5), r5.type !== t3.CHILD) throw Error("asyncAppend can only be used in child expressions");
  }
  update(r5, e8) {
    return this._$Ctt = r5, super.update(r5, e8);
  }
  commitValue(r5, e8) {
    0 === e8 && j2(this._$Ctt);
    const s5 = v2(this._$Ctt);
    u2(s5, r5);
  }
});

// NBOSP/node_modules/lit-html/directives/cache.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var d3 = (t6) => d2(t6) ? t6._$litType$.h : t6.strings;
var h5 = e3(class extends i3 {
  constructor(t6) {
    super(t6), this.et = /* @__PURE__ */ new WeakMap();
  }
  render(t6) {
    return [t6];
  }
  update(s5, [e8]) {
    const u4 = l2(this.it) ? d3(this.it) : null, h8 = l2(e8) ? d3(e8) : null;
    if (null !== u4 && (null === h8 || u4 !== h8)) {
      const e9 = M2(s5).pop();
      let o13 = this.et.get(u4);
      if (void 0 === o13) {
        const s6 = document.createDocumentFragment();
        o13 = D(A, s6), o13.setConnected(false), this.et.set(u4, o13);
      }
      p2(o13, [e9]), v2(o13, void 0, e9);
    }
    if (null !== h8) {
      if (null === u4 || u4 !== h8) {
        const t6 = this.et.get(h8);
        if (void 0 !== t6) {
          const i7 = M2(t6).pop();
          j2(s5), v2(s5, void 0, i7), p2(s5, [i7]);
        }
      }
      this.it = e8;
    } else this.it = void 0;
    return this.render(e8);
  }
});

// NBOSP/node_modules/lit-html/directives/choose.js
/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var r4 = (r5, o13, t6) => {
  for (const t7 of o13) if (t7[0] === r5) return (0, t7[1])();
  return t6?.();
};

// NBOSP/node_modules/lit-html/directives/guard.js
/**
 * @license
 * Copyright 2018 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var e4 = {};
var i5 = e3(class extends i3 {
  constructor() {
    super(...arguments), this.ot = e4;
  }
  render(r5, t6) {
    return t6();
  }
  update(t6, [s5, e8]) {
    if (Array.isArray(s5)) {
      if (Array.isArray(this.ot) && this.ot.length === s5.length && s5.every((r5, t7) => r5 === this.ot[t7])) return E;
    } else if (this.ot === s5) return E;
    return this.ot = Array.isArray(s5) ? Array.from(s5) : s5, this.render(s5, e8);
  }
});

// NBOSP/node_modules/lit-html/directives/if-defined.js
/**
 * @license
 * Copyright 2018 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var o4 = (o13) => o13 ?? A;

// NBOSP/node_modules/lit-html/directives/join.js
/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
function* o5(o13, t6) {
  const f4 = "function" == typeof t6;
  if (void 0 !== o13) {
    let i7 = -1;
    for (const n7 of o13) i7 > -1 && (yield f4 ? t6(i7) : t6), i7++, yield n7;
  }
}

// NBOSP/node_modules/lit-html/directives/keyed.js
/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var i6 = e3(class extends i3 {
  constructor() {
    super(...arguments), this.key = A;
  }
  render(r5, t6) {
    return this.key = r5, t6;
  }
  update(r5, [t6, e8]) {
    return t6 !== this.key && (p2(r5), this.key = t6), e8;
  }
});

// NBOSP/node_modules/lit-html/directives/live.js
/**
 * @license
 * Copyright 2020 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var l3 = e3(class extends i3 {
  constructor(r5) {
    if (super(r5), r5.type !== t3.PROPERTY && r5.type !== t3.ATTRIBUTE && r5.type !== t3.BOOLEAN_ATTRIBUTE) throw Error("The `live` directive is not allowed on child or event bindings");
    if (!r2(r5)) throw Error("`live` bindings can only contain a single expression");
  }
  render(r5) {
    return r5;
  }
  update(i7, [t6]) {
    if (t6 === E || t6 === A) return t6;
    const o13 = i7.element, l4 = i7.name;
    if (i7.type === t3.PROPERTY) {
      if (t6 === o13[l4]) return E;
    } else if (i7.type === t3.BOOLEAN_ATTRIBUTE) {
      if (!!t6 === o13.hasAttribute(l4)) return E;
    } else if (i7.type === t3.ATTRIBUTE && o13.getAttribute(l4) === t6 + "") return E;
    return p2(i7), t6;
  }
});

// NBOSP/node_modules/lit-html/directives/map.js
/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
function* o6(o13, f4) {
  if (void 0 !== o13) {
    let i7 = 0;
    for (const t6 of o13) yield f4(t6, i7++);
  }
}

// NBOSP/node_modules/lit-html/directives/range.js
/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
function* o7(o13, t6, e8 = 1) {
  const i7 = void 0 === t6 ? 0 : o13;
  t6 ??= o13;
  for (let o14 = i7; e8 > 0 ? o14 < t6 : t6 < o14; o14 += e8) yield o14;
}

// NBOSP/node_modules/lit-html/directives/ref.js
/**
 * @license
 * Copyright 2020 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var e5 = () => new h6();
var h6 = class {
};
var o8 = /* @__PURE__ */ new WeakMap();
var n4 = e3(class extends f3 {
  render(i7) {
    return A;
  }
  update(i7, [s5]) {
    const e8 = s5 !== this.G;
    return e8 && this.rt(void 0), (e8 || this.lt !== this.ct) && (this.G = s5, this.ht = i7.options?.host, this.rt(this.ct = i7.element)), A;
  }
  rt(t6) {
    if (void 0 !== this.G) if (this.isConnected || (t6 = void 0), "function" == typeof this.G) {
      const i7 = this.ht ?? globalThis;
      let s5 = o8.get(i7);
      void 0 === s5 && (s5 = /* @__PURE__ */ new WeakMap(), o8.set(i7, s5)), void 0 !== s5.get(this.G) && this.G.call(this.ht, void 0), s5.set(this.G, t6), void 0 !== t6 && this.G.call(this.ht, t6);
    } else this.G.value = t6;
  }
  get lt() {
    return "function" == typeof this.G ? o8.get(this.ht ?? globalThis)?.get(this.G) : this.G?.value;
  }
  disconnected() {
    this.lt === this.ct && this.rt(void 0);
  }
  reconnected() {
    this.rt(this.ct);
  }
});

// NBOSP/node_modules/lit-html/directives/repeat.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var u3 = (e8, s5, t6) => {
  const r5 = /* @__PURE__ */ new Map();
  for (let l4 = s5; l4 <= t6; l4++) r5.set(e8[l4], l4);
  return r5;
};
var c5 = e3(class extends i3 {
  constructor(e8) {
    if (super(e8), e8.type !== t3.CHILD) throw Error("repeat() can only be used in text expressions");
  }
  dt(e8, s5, t6) {
    let r5;
    void 0 === t6 ? t6 = s5 : void 0 !== s5 && (r5 = s5);
    const l4 = [], o13 = [];
    let i7 = 0;
    for (const s6 of e8) l4[i7] = r5 ? r5(s6, i7) : i7, o13[i7] = t6(s6, i7), i7++;
    return { values: o13, keys: l4 };
  }
  render(e8, s5, t6) {
    return this.dt(e8, s5, t6).values;
  }
  update(s5, [t6, r5, c7]) {
    const d4 = M2(s5), { values: p3, keys: a2 } = this.dt(t6, r5, c7);
    if (!Array.isArray(d4)) return this.ut = a2, p3;
    const h8 = this.ut ??= [], v3 = [];
    let m4, y2, x2 = 0, j3 = d4.length - 1, k2 = 0, w2 = p3.length - 1;
    for (; x2 <= j3 && k2 <= w2; ) if (null === d4[x2]) x2++;
    else if (null === d4[j3]) j3--;
    else if (h8[x2] === a2[k2]) v3[k2] = u2(d4[x2], p3[k2]), x2++, k2++;
    else if (h8[j3] === a2[w2]) v3[w2] = u2(d4[j3], p3[w2]), j3--, w2--;
    else if (h8[x2] === a2[w2]) v3[w2] = u2(d4[x2], p3[w2]), v2(s5, v3[w2 + 1], d4[x2]), x2++, w2--;
    else if (h8[j3] === a2[k2]) v3[k2] = u2(d4[j3], p3[k2]), v2(s5, d4[x2], d4[j3]), j3--, k2++;
    else if (void 0 === m4 && (m4 = u3(a2, k2, w2), y2 = u3(h8, x2, j3)), m4.has(h8[x2])) if (m4.has(h8[j3])) {
      const e8 = y2.get(a2[k2]), t7 = void 0 !== e8 ? d4[e8] : null;
      if (null === t7) {
        const e9 = v2(s5, d4[x2]);
        u2(e9, p3[k2]), v3[k2] = e9;
      } else v3[k2] = u2(t7, p3[k2]), v2(s5, d4[x2], t7), d4[e8] = null;
      k2++;
    } else h2(d4[j3]), j3--;
    else h2(d4[x2]), x2++;
    for (; k2 <= w2; ) {
      const e8 = v2(s5, v3[w2 + 1]);
      u2(e8, p3[k2]), v3[k2++] = e8;
    }
    for (; x2 <= j3; ) {
      const e8 = d4[x2++];
      null !== e8 && h2(e8);
    }
    return this.ut = a2, p2(s5, v3), E;
  }
});

// NBOSP/node_modules/lit-html/directives/template-content.js
/**
 * @license
 * Copyright 2020 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var o9 = e3(class extends i3 {
  constructor(t6) {
    if (super(t6), t6.type !== t3.CHILD) throw Error("templateContent can only be used in child bindings");
  }
  render(r5) {
    return this.vt === r5 ? E : (this.vt = r5, document.importNode(r5.content, true));
  }
});

// NBOSP/node_modules/lit-html/directives/unsafe-html.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var e6 = class extends i3 {
  constructor(i7) {
    if (super(i7), this.it = A, i7.type !== t3.CHILD) throw Error(this.constructor.directiveName + "() can only be used in child bindings");
  }
  render(r5) {
    if (r5 === A || null == r5) return this._t = void 0, this.it = r5;
    if (r5 === E) return r5;
    if ("string" != typeof r5) throw Error(this.constructor.directiveName + "() called with a non-string value");
    if (r5 === this.it) return this._t;
    this.it = r5;
    const s5 = [r5];
    return s5.raw = s5, this._t = { _$litType$: this.constructor.resultType, strings: s5, values: [] };
  }
};
e6.directiveName = "unsafeHTML", e6.resultType = 1;
var o10 = e3(e6);

// NBOSP/node_modules/lit-html/directives/unsafe-mathml.js
/**
 * @license
 * Copyright 2024 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var e7 = class extends e6 {
};
e7.directiveName = "unsafeMath", e7.resultType = 3;
var o11 = e3(e7);

// NBOSP/node_modules/lit-html/directives/unsafe-svg.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var t5 = class extends e6 {
};
t5.directiveName = "unsafeSVG", t5.resultType = 2;
var o12 = e3(t5);

// NBOSP/node_modules/lit-html/directives/until.js
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
var n5 = (t6) => !n2(t6) && "function" == typeof t6.then;
var h7 = 1073741823;
var c6 = class extends f3 {
  constructor() {
    super(...arguments), this._$Cwt = h7, this._$Cbt = [], this._$CK = new s4(this), this._$CX = new i4();
  }
  render(...s5) {
    return s5.find((t6) => !n5(t6)) ?? E;
  }
  update(s5, i7) {
    const e8 = this._$Cbt;
    let r5 = e8.length;
    this._$Cbt = i7;
    const o13 = this._$CK, c7 = this._$CX;
    this.isConnected || this.disconnected();
    for (let t6 = 0; t6 < i7.length && !(t6 > this._$Cwt); t6++) {
      const s6 = i7[t6];
      if (!n5(s6)) return this._$Cwt = t6, s6;
      t6 < r5 && s6 === e8[t6] || (this._$Cwt = h7, r5 = 0, Promise.resolve(s6).then(async (t7) => {
        for (; c7.get(); ) await c7.get();
        const i8 = o13.deref();
        if (void 0 !== i8) {
          const e9 = i8._$Cbt.indexOf(s6);
          e9 > -1 && e9 < i8._$Cwt && (i8._$Cwt = e9, i8.setValue(t7));
        }
      }));
    }
    return E;
  }
  disconnected() {
    this._$CK.disconnect(), this._$CX.pause();
  }
  reconnected() {
    this._$CK.reconnect(this), this._$CX.resume();
  }
};
var m3 = e3(c6);

// NBOSP/node_modules/lit-html/directives/when.js
/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
function n6(n7, r5, t6) {
  return n7 ? r5(n7) : t6?.(n7);
}
export {
  f3 as AsyncDirective,
  o3 as AsyncReplaceDirective,
  i3 as Directive,
  t3 as PartType,
  e2 as TemplateResultType,
  e6 as UnsafeHTMLDirective,
  c6 as UntilDirective,
  j as _$LH,
  c4 as asyncAppend,
  h4 as asyncReplace,
  h5 as cache,
  r4 as choose,
  j2 as clearPart,
  e5 as createRef,
  e3 as directive,
  M2 as getCommittedValue,
  f2 as getDirectiveClass,
  i5 as guard,
  b as html,
  o4 as ifDefined,
  v2 as insertPart,
  d2 as isCompiledTemplateResult,
  c2 as isDirectiveResult,
  n2 as isPrimitive,
  r2 as isSingleExpression,
  l2 as isTemplateResult,
  o5 as join,
  i6 as keyed,
  l3 as live,
  o6 as map,
  T as mathml,
  E as noChange,
  A as nothing,
  o7 as range,
  n4 as ref,
  h2 as removePart,
  D as render,
  c5 as repeat,
  u2 as setChildPartValue,
  p2 as setCommittedValue,
  w as svg,
  o9 as templateContent,
  o10 as unsafeHTML,
  o11 as unsafeMathML,
  o12 as unsafeSVG,
  m3 as until,
  n6 as when
};
