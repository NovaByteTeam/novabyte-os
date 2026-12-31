/*!
 * @license Third-party components; see js/libraries/THIRD-PARTY-NOTICES.md.
 * Bundled: nitpicky-md 0.1.2, DOMPurify 3.5.3
 */


// node_modules/nitpicky-md/dist/ast.js
function childNodes(node) {
  switch (node.type) {
    case "document":
    case "blockquote":
      return node.children;
    case "paragraph":
    case "heading":
    case "emphasis":
    case "strong":
    case "strikethrough":
    case "link":
    case "image":
      return node.children;
    case "list":
      return node.children;
    case "list-item":
      return node.children;
    case "table":
      return [node.header, ...node.body];
    case "table-row":
      return node.children;
    case "table-cell":
      return node.children;
    case "thematic-break":
    case "code-block":
    case "html-block":
    case "link-reference-definition":
    case "text":
    case "escape":
    case "entity":
    case "code-span":
    case "autolink":
    case "raw-html":
    case "soft-break":
    case "hard-break":
      return [];
    default:
      return node;
  }
}

// node_modules/nitpicky-md/dist/entities.generated.js
var namedEntities = {
  AElig: "\xC6",
  AMP: "&",
  Aacute: "\xC1",
  Abreve: "\u0102",
  Acirc: "\xC2",
  Acy: "\u0410",
  Afr: "\u{1D504}",
  Agrave: "\xC0",
  Alpha: "\u0391",
  Amacr: "\u0100",
  And: "\u2A53",
  Aogon: "\u0104",
  Aopf: "\u{1D538}",
  ApplyFunction: "\u2061",
  Aring: "\xC5",
  Ascr: "\u{1D49C}",
  Assign: "\u2254",
  Atilde: "\xC3",
  Auml: "\xC4",
  Backslash: "\u2216",
  Barv: "\u2AE7",
  Barwed: "\u2306",
  Bcy: "\u0411",
  Because: "\u2235",
  Bernoullis: "\u212C",
  Beta: "\u0392",
  Bfr: "\u{1D505}",
  Bopf: "\u{1D539}",
  Breve: "\u02D8",
  Bscr: "\u212C",
  Bumpeq: "\u224E",
  CHcy: "\u0427",
  COPY: "\xA9",
  Cacute: "\u0106",
  Cap: "\u22D2",
  CapitalDifferentialD: "\u2145",
  Cayleys: "\u212D",
  Ccaron: "\u010C",
  Ccedil: "\xC7",
  Ccirc: "\u0108",
  Cconint: "\u2230",
  Cdot: "\u010A",
  Cedilla: "\xB8",
  CenterDot: "\xB7",
  Cfr: "\u212D",
  Chi: "\u03A7",
  CircleDot: "\u2299",
  CircleMinus: "\u2296",
  CirclePlus: "\u2295",
  CircleTimes: "\u2297",
  ClockwiseContourIntegral: "\u2232",
  CloseCurlyDoubleQuote: "\u201D",
  CloseCurlyQuote: "\u2019",
  Colon: "\u2237",
  Colone: "\u2A74",
  Congruent: "\u2261",
  Conint: "\u222F",
  ContourIntegral: "\u222E",
  Copf: "\u2102",
  Coproduct: "\u2210",
  CounterClockwiseContourIntegral: "\u2233",
  Cross: "\u2A2F",
  Cscr: "\u{1D49E}",
  Cup: "\u22D3",
  CupCap: "\u224D",
  DD: "\u2145",
  DDotrahd: "\u2911",
  DJcy: "\u0402",
  DScy: "\u0405",
  DZcy: "\u040F",
  Dagger: "\u2021",
  Darr: "\u21A1",
  Dashv: "\u2AE4",
  Dcaron: "\u010E",
  Dcy: "\u0414",
  Del: "\u2207",
  Delta: "\u0394",
  Dfr: "\u{1D507}",
  DiacriticalAcute: "\xB4",
  DiacriticalDot: "\u02D9",
  DiacriticalDoubleAcute: "\u02DD",
  DiacriticalGrave: "`",
  DiacriticalTilde: "\u02DC",
  Diamond: "\u22C4",
  DifferentialD: "\u2146",
  Dopf: "\u{1D53B}",
  Dot: "\xA8",
  DotDot: "\u20DC",
  DotEqual: "\u2250",
  DoubleContourIntegral: "\u222F",
  DoubleDot: "\xA8",
  DoubleDownArrow: "\u21D3",
  DoubleLeftArrow: "\u21D0",
  DoubleLeftRightArrow: "\u21D4",
  DoubleLeftTee: "\u2AE4",
  DoubleLongLeftArrow: "\u27F8",
  DoubleLongLeftRightArrow: "\u27FA",
  DoubleLongRightArrow: "\u27F9",
  DoubleRightArrow: "\u21D2",
  DoubleRightTee: "\u22A8",
  DoubleUpArrow: "\u21D1",
  DoubleUpDownArrow: "\u21D5",
  DoubleVerticalBar: "\u2225",
  DownArrow: "\u2193",
  DownArrowBar: "\u2913",
  DownArrowUpArrow: "\u21F5",
  DownBreve: "\u0311",
  DownLeftRightVector: "\u2950",
  DownLeftTeeVector: "\u295E",
  DownLeftVector: "\u21BD",
  DownLeftVectorBar: "\u2956",
  DownRightTeeVector: "\u295F",
  DownRightVector: "\u21C1",
  DownRightVectorBar: "\u2957",
  DownTee: "\u22A4",
  DownTeeArrow: "\u21A7",
  Downarrow: "\u21D3",
  Dscr: "\u{1D49F}",
  Dstrok: "\u0110",
  ENG: "\u014A",
  ETH: "\xD0",
  Eacute: "\xC9",
  Ecaron: "\u011A",
  Ecirc: "\xCA",
  Ecy: "\u042D",
  Edot: "\u0116",
  Efr: "\u{1D508}",
  Egrave: "\xC8",
  Element: "\u2208",
  Emacr: "\u0112",
  EmptySmallSquare: "\u25FB",
  EmptyVerySmallSquare: "\u25AB",
  Eogon: "\u0118",
  Eopf: "\u{1D53C}",
  Epsilon: "\u0395",
  Equal: "\u2A75",
  EqualTilde: "\u2242",
  Equilibrium: "\u21CC",
  Escr: "\u2130",
  Esim: "\u2A73",
  Eta: "\u0397",
  Euml: "\xCB",
  Exists: "\u2203",
  ExponentialE: "\u2147",
  Fcy: "\u0424",
  Ffr: "\u{1D509}",
  FilledSmallSquare: "\u25FC",
  FilledVerySmallSquare: "\u25AA",
  Fopf: "\u{1D53D}",
  ForAll: "\u2200",
  Fouriertrf: "\u2131",
  Fscr: "\u2131",
  GJcy: "\u0403",
  GT: ">",
  Gamma: "\u0393",
  Gammad: "\u03DC",
  Gbreve: "\u011E",
  Gcedil: "\u0122",
  Gcirc: "\u011C",
  Gcy: "\u0413",
  Gdot: "\u0120",
  Gfr: "\u{1D50A}",
  Gg: "\u22D9",
  Gopf: "\u{1D53E}",
  GreaterEqual: "\u2265",
  GreaterEqualLess: "\u22DB",
  GreaterFullEqual: "\u2267",
  GreaterGreater: "\u2AA2",
  GreaterLess: "\u2277",
  GreaterSlantEqual: "\u2A7E",
  GreaterTilde: "\u2273",
  Gscr: "\u{1D4A2}",
  Gt: "\u226B",
  HARDcy: "\u042A",
  Hacek: "\u02C7",
  Hat: "^",
  Hcirc: "\u0124",
  Hfr: "\u210C",
  HilbertSpace: "\u210B",
  Hopf: "\u210D",
  HorizontalLine: "\u2500",
  Hscr: "\u210B",
  Hstrok: "\u0126",
  HumpDownHump: "\u224E",
  HumpEqual: "\u224F",
  IEcy: "\u0415",
  IJlig: "\u0132",
  IOcy: "\u0401",
  Iacute: "\xCD",
  Icirc: "\xCE",
  Icy: "\u0418",
  Idot: "\u0130",
  Ifr: "\u2111",
  Igrave: "\xCC",
  Im: "\u2111",
  Imacr: "\u012A",
  ImaginaryI: "\u2148",
  Implies: "\u21D2",
  Int: "\u222C",
  Integral: "\u222B",
  Intersection: "\u22C2",
  InvisibleComma: "\u2063",
  InvisibleTimes: "\u2062",
  Iogon: "\u012E",
  Iopf: "\u{1D540}",
  Iota: "\u0399",
  Iscr: "\u2110",
  Itilde: "\u0128",
  Iukcy: "\u0406",
  Iuml: "\xCF",
  Jcirc: "\u0134",
  Jcy: "\u0419",
  Jfr: "\u{1D50D}",
  Jopf: "\u{1D541}",
  Jscr: "\u{1D4A5}",
  Jsercy: "\u0408",
  Jukcy: "\u0404",
  KHcy: "\u0425",
  KJcy: "\u040C",
  Kappa: "\u039A",
  Kcedil: "\u0136",
  Kcy: "\u041A",
  Kfr: "\u{1D50E}",
  Kopf: "\u{1D542}",
  Kscr: "\u{1D4A6}",
  LJcy: "\u0409",
  LT: "<",
  Lacute: "\u0139",
  Lambda: "\u039B",
  Lang: "\u27EA",
  Laplacetrf: "\u2112",
  Larr: "\u219E",
  Lcaron: "\u013D",
  Lcedil: "\u013B",
  Lcy: "\u041B",
  LeftAngleBracket: "\u27E8",
  LeftArrow: "\u2190",
  LeftArrowBar: "\u21E4",
  LeftArrowRightArrow: "\u21C6",
  LeftCeiling: "\u2308",
  LeftDoubleBracket: "\u27E6",
  LeftDownTeeVector: "\u2961",
  LeftDownVector: "\u21C3",
  LeftDownVectorBar: "\u2959",
  LeftFloor: "\u230A",
  LeftRightArrow: "\u2194",
  LeftRightVector: "\u294E",
  LeftTee: "\u22A3",
  LeftTeeArrow: "\u21A4",
  LeftTeeVector: "\u295A",
  LeftTriangle: "\u22B2",
  LeftTriangleBar: "\u29CF",
  LeftTriangleEqual: "\u22B4",
  LeftUpDownVector: "\u2951",
  LeftUpTeeVector: "\u2960",
  LeftUpVector: "\u21BF",
  LeftUpVectorBar: "\u2958",
  LeftVector: "\u21BC",
  LeftVectorBar: "\u2952",
  Leftarrow: "\u21D0",
  Leftrightarrow: "\u21D4",
  LessEqualGreater: "\u22DA",
  LessFullEqual: "\u2266",
  LessGreater: "\u2276",
  LessLess: "\u2AA1",
  LessSlantEqual: "\u2A7D",
  LessTilde: "\u2272",
  Lfr: "\u{1D50F}",
  Ll: "\u22D8",
  Lleftarrow: "\u21DA",
  Lmidot: "\u013F",
  LongLeftArrow: "\u27F5",
  LongLeftRightArrow: "\u27F7",
  LongRightArrow: "\u27F6",
  Longleftarrow: "\u27F8",
  Longleftrightarrow: "\u27FA",
  Longrightarrow: "\u27F9",
  Lopf: "\u{1D543}",
  LowerLeftArrow: "\u2199",
  LowerRightArrow: "\u2198",
  Lscr: "\u2112",
  Lsh: "\u21B0",
  Lstrok: "\u0141",
  Lt: "\u226A",
  Map: "\u2905",
  Mcy: "\u041C",
  MediumSpace: "\u205F",
  Mellintrf: "\u2133",
  Mfr: "\u{1D510}",
  MinusPlus: "\u2213",
  Mopf: "\u{1D544}",
  Mscr: "\u2133",
  Mu: "\u039C",
  NJcy: "\u040A",
  Nacute: "\u0143",
  Ncaron: "\u0147",
  Ncedil: "\u0145",
  Ncy: "\u041D",
  NegativeMediumSpace: "\u200B",
  NegativeThickSpace: "\u200B",
  NegativeThinSpace: "\u200B",
  NegativeVeryThinSpace: "\u200B",
  NestedGreaterGreater: "\u226B",
  NestedLessLess: "\u226A",
  NewLine: "\n",
  Nfr: "\u{1D511}",
  NoBreak: "\u2060",
  NonBreakingSpace: "\xA0",
  Nopf: "\u2115",
  Not: "\u2AEC",
  NotCongruent: "\u2262",
  NotCupCap: "\u226D",
  NotDoubleVerticalBar: "\u2226",
  NotElement: "\u2209",
  NotEqual: "\u2260",
  NotEqualTilde: "\u2242\u0338",
  NotExists: "\u2204",
  NotGreater: "\u226F",
  NotGreaterEqual: "\u2271",
  NotGreaterFullEqual: "\u2267\u0338",
  NotGreaterGreater: "\u226B\u0338",
  NotGreaterLess: "\u2279",
  NotGreaterSlantEqual: "\u2A7E\u0338",
  NotGreaterTilde: "\u2275",
  NotHumpDownHump: "\u224E\u0338",
  NotHumpEqual: "\u224F\u0338",
  NotLeftTriangle: "\u22EA",
  NotLeftTriangleBar: "\u29CF\u0338",
  NotLeftTriangleEqual: "\u22EC",
  NotLess: "\u226E",
  NotLessEqual: "\u2270",
  NotLessGreater: "\u2278",
  NotLessLess: "\u226A\u0338",
  NotLessSlantEqual: "\u2A7D\u0338",
  NotLessTilde: "\u2274",
  NotNestedGreaterGreater: "\u2AA2\u0338",
  NotNestedLessLess: "\u2AA1\u0338",
  NotPrecedes: "\u2280",
  NotPrecedesEqual: "\u2AAF\u0338",
  NotPrecedesSlantEqual: "\u22E0",
  NotReverseElement: "\u220C",
  NotRightTriangle: "\u22EB",
  NotRightTriangleBar: "\u29D0\u0338",
  NotRightTriangleEqual: "\u22ED",
  NotSquareSubset: "\u228F\u0338",
  NotSquareSubsetEqual: "\u22E2",
  NotSquareSuperset: "\u2290\u0338",
  NotSquareSupersetEqual: "\u22E3",
  NotSubset: "\u2282\u20D2",
  NotSubsetEqual: "\u2288",
  NotSucceeds: "\u2281",
  NotSucceedsEqual: "\u2AB0\u0338",
  NotSucceedsSlantEqual: "\u22E1",
  NotSucceedsTilde: "\u227F\u0338",
  NotSuperset: "\u2283\u20D2",
  NotSupersetEqual: "\u2289",
  NotTilde: "\u2241",
  NotTildeEqual: "\u2244",
  NotTildeFullEqual: "\u2247",
  NotTildeTilde: "\u2249",
  NotVerticalBar: "\u2224",
  Nscr: "\u{1D4A9}",
  Ntilde: "\xD1",
  Nu: "\u039D",
  OElig: "\u0152",
  Oacute: "\xD3",
  Ocirc: "\xD4",
  Ocy: "\u041E",
  Odblac: "\u0150",
  Ofr: "\u{1D512}",
  Ograve: "\xD2",
  Omacr: "\u014C",
  Omega: "\u03A9",
  Omicron: "\u039F",
  Oopf: "\u{1D546}",
  OpenCurlyDoubleQuote: "\u201C",
  OpenCurlyQuote: "\u2018",
  Or: "\u2A54",
  Oscr: "\u{1D4AA}",
  Oslash: "\xD8",
  Otilde: "\xD5",
  Otimes: "\u2A37",
  Ouml: "\xD6",
  OverBar: "\u203E",
  OverBrace: "\u23DE",
  OverBracket: "\u23B4",
  OverParenthesis: "\u23DC",
  PartialD: "\u2202",
  Pcy: "\u041F",
  Pfr: "\u{1D513}",
  Phi: "\u03A6",
  Pi: "\u03A0",
  PlusMinus: "\xB1",
  Poincareplane: "\u210C",
  Popf: "\u2119",
  Pr: "\u2ABB",
  Precedes: "\u227A",
  PrecedesEqual: "\u2AAF",
  PrecedesSlantEqual: "\u227C",
  PrecedesTilde: "\u227E",
  Prime: "\u2033",
  Product: "\u220F",
  Proportion: "\u2237",
  Proportional: "\u221D",
  Pscr: "\u{1D4AB}",
  Psi: "\u03A8",
  QUOT: '"',
  Qfr: "\u{1D514}",
  Qopf: "\u211A",
  Qscr: "\u{1D4AC}",
  RBarr: "\u2910",
  REG: "\xAE",
  Racute: "\u0154",
  Rang: "\u27EB",
  Rarr: "\u21A0",
  Rarrtl: "\u2916",
  Rcaron: "\u0158",
  Rcedil: "\u0156",
  Rcy: "\u0420",
  Re: "\u211C",
  ReverseElement: "\u220B",
  ReverseEquilibrium: "\u21CB",
  ReverseUpEquilibrium: "\u296F",
  Rfr: "\u211C",
  Rho: "\u03A1",
  RightAngleBracket: "\u27E9",
  RightArrow: "\u2192",
  RightArrowBar: "\u21E5",
  RightArrowLeftArrow: "\u21C4",
  RightCeiling: "\u2309",
  RightDoubleBracket: "\u27E7",
  RightDownTeeVector: "\u295D",
  RightDownVector: "\u21C2",
  RightDownVectorBar: "\u2955",
  RightFloor: "\u230B",
  RightTee: "\u22A2",
  RightTeeArrow: "\u21A6",
  RightTeeVector: "\u295B",
  RightTriangle: "\u22B3",
  RightTriangleBar: "\u29D0",
  RightTriangleEqual: "\u22B5",
  RightUpDownVector: "\u294F",
  RightUpTeeVector: "\u295C",
  RightUpVector: "\u21BE",
  RightUpVectorBar: "\u2954",
  RightVector: "\u21C0",
  RightVectorBar: "\u2953",
  Rightarrow: "\u21D2",
  Ropf: "\u211D",
  RoundImplies: "\u2970",
  Rrightarrow: "\u21DB",
  Rscr: "\u211B",
  Rsh: "\u21B1",
  RuleDelayed: "\u29F4",
  SHCHcy: "\u0429",
  SHcy: "\u0428",
  SOFTcy: "\u042C",
  Sacute: "\u015A",
  Sc: "\u2ABC",
  Scaron: "\u0160",
  Scedil: "\u015E",
  Scirc: "\u015C",
  Scy: "\u0421",
  Sfr: "\u{1D516}",
  ShortDownArrow: "\u2193",
  ShortLeftArrow: "\u2190",
  ShortRightArrow: "\u2192",
  ShortUpArrow: "\u2191",
  Sigma: "\u03A3",
  SmallCircle: "\u2218",
  Sopf: "\u{1D54A}",
  Sqrt: "\u221A",
  Square: "\u25A1",
  SquareIntersection: "\u2293",
  SquareSubset: "\u228F",
  SquareSubsetEqual: "\u2291",
  SquareSuperset: "\u2290",
  SquareSupersetEqual: "\u2292",
  SquareUnion: "\u2294",
  Sscr: "\u{1D4AE}",
  Star: "\u22C6",
  Sub: "\u22D0",
  Subset: "\u22D0",
  SubsetEqual: "\u2286",
  Succeeds: "\u227B",
  SucceedsEqual: "\u2AB0",
  SucceedsSlantEqual: "\u227D",
  SucceedsTilde: "\u227F",
  SuchThat: "\u220B",
  Sum: "\u2211",
  Sup: "\u22D1",
  Superset: "\u2283",
  SupersetEqual: "\u2287",
  Supset: "\u22D1",
  THORN: "\xDE",
  TRADE: "\u2122",
  TSHcy: "\u040B",
  TScy: "\u0426",
  Tab: "	",
  Tau: "\u03A4",
  Tcaron: "\u0164",
  Tcedil: "\u0162",
  Tcy: "\u0422",
  Tfr: "\u{1D517}",
  Therefore: "\u2234",
  Theta: "\u0398",
  ThickSpace: "\u205F\u200A",
  ThinSpace: "\u2009",
  Tilde: "\u223C",
  TildeEqual: "\u2243",
  TildeFullEqual: "\u2245",
  TildeTilde: "\u2248",
  Topf: "\u{1D54B}",
  TripleDot: "\u20DB",
  Tscr: "\u{1D4AF}",
  Tstrok: "\u0166",
  Uacute: "\xDA",
  Uarr: "\u219F",
  Uarrocir: "\u2949",
  Ubrcy: "\u040E",
  Ubreve: "\u016C",
  Ucirc: "\xDB",
  Ucy: "\u0423",
  Udblac: "\u0170",
  Ufr: "\u{1D518}",
  Ugrave: "\xD9",
  Umacr: "\u016A",
  UnderBar: "_",
  UnderBrace: "\u23DF",
  UnderBracket: "\u23B5",
  UnderParenthesis: "\u23DD",
  Union: "\u22C3",
  UnionPlus: "\u228E",
  Uogon: "\u0172",
  Uopf: "\u{1D54C}",
  UpArrow: "\u2191",
  UpArrowBar: "\u2912",
  UpArrowDownArrow: "\u21C5",
  UpDownArrow: "\u2195",
  UpEquilibrium: "\u296E",
  UpTee: "\u22A5",
  UpTeeArrow: "\u21A5",
  Uparrow: "\u21D1",
  Updownarrow: "\u21D5",
  UpperLeftArrow: "\u2196",
  UpperRightArrow: "\u2197",
  Upsi: "\u03D2",
  Upsilon: "\u03A5",
  Uring: "\u016E",
  Uscr: "\u{1D4B0}",
  Utilde: "\u0168",
  Uuml: "\xDC",
  VDash: "\u22AB",
  Vbar: "\u2AEB",
  Vcy: "\u0412",
  Vdash: "\u22A9",
  Vdashl: "\u2AE6",
  Vee: "\u22C1",
  Verbar: "\u2016",
  Vert: "\u2016",
  VerticalBar: "\u2223",
  VerticalLine: "|",
  VerticalSeparator: "\u2758",
  VerticalTilde: "\u2240",
  VeryThinSpace: "\u200A",
  Vfr: "\u{1D519}",
  Vopf: "\u{1D54D}",
  Vscr: "\u{1D4B1}",
  Vvdash: "\u22AA",
  Wcirc: "\u0174",
  Wedge: "\u22C0",
  Wfr: "\u{1D51A}",
  Wopf: "\u{1D54E}",
  Wscr: "\u{1D4B2}",
  Xfr: "\u{1D51B}",
  Xi: "\u039E",
  Xopf: "\u{1D54F}",
  Xscr: "\u{1D4B3}",
  YAcy: "\u042F",
  YIcy: "\u0407",
  YUcy: "\u042E",
  Yacute: "\xDD",
  Ycirc: "\u0176",
  Ycy: "\u042B",
  Yfr: "\u{1D51C}",
  Yopf: "\u{1D550}",
  Yscr: "\u{1D4B4}",
  Yuml: "\u0178",
  ZHcy: "\u0416",
  Zacute: "\u0179",
  Zcaron: "\u017D",
  Zcy: "\u0417",
  Zdot: "\u017B",
  ZeroWidthSpace: "\u200B",
  Zeta: "\u0396",
  Zfr: "\u2128",
  Zopf: "\u2124",
  Zscr: "\u{1D4B5}",
  aacute: "\xE1",
  abreve: "\u0103",
  ac: "\u223E",
  acE: "\u223E\u0333",
  acd: "\u223F",
  acirc: "\xE2",
  acute: "\xB4",
  acy: "\u0430",
  aelig: "\xE6",
  af: "\u2061",
  afr: "\u{1D51E}",
  agrave: "\xE0",
  alefsym: "\u2135",
  aleph: "\u2135",
  alpha: "\u03B1",
  amacr: "\u0101",
  amalg: "\u2A3F",
  amp: "&",
  and: "\u2227",
  andand: "\u2A55",
  andd: "\u2A5C",
  andslope: "\u2A58",
  andv: "\u2A5A",
  ang: "\u2220",
  ange: "\u29A4",
  angle: "\u2220",
  angmsd: "\u2221",
  angmsdaa: "\u29A8",
  angmsdab: "\u29A9",
  angmsdac: "\u29AA",
  angmsdad: "\u29AB",
  angmsdae: "\u29AC",
  angmsdaf: "\u29AD",
  angmsdag: "\u29AE",
  angmsdah: "\u29AF",
  angrt: "\u221F",
  angrtvb: "\u22BE",
  angrtvbd: "\u299D",
  angsph: "\u2222",
  angst: "\xC5",
  angzarr: "\u237C",
  aogon: "\u0105",
  aopf: "\u{1D552}",
  ap: "\u2248",
  apE: "\u2A70",
  apacir: "\u2A6F",
  ape: "\u224A",
  apid: "\u224B",
  apos: "'",
  approx: "\u2248",
  approxeq: "\u224A",
  aring: "\xE5",
  ascr: "\u{1D4B6}",
  ast: "*",
  asymp: "\u2248",
  asympeq: "\u224D",
  atilde: "\xE3",
  auml: "\xE4",
  awconint: "\u2233",
  awint: "\u2A11",
  bNot: "\u2AED",
  backcong: "\u224C",
  backepsilon: "\u03F6",
  backprime: "\u2035",
  backsim: "\u223D",
  backsimeq: "\u22CD",
  barvee: "\u22BD",
  barwed: "\u2305",
  barwedge: "\u2305",
  bbrk: "\u23B5",
  bbrktbrk: "\u23B6",
  bcong: "\u224C",
  bcy: "\u0431",
  bdquo: "\u201E",
  becaus: "\u2235",
  because: "\u2235",
  bemptyv: "\u29B0",
  bepsi: "\u03F6",
  bernou: "\u212C",
  beta: "\u03B2",
  beth: "\u2136",
  between: "\u226C",
  bfr: "\u{1D51F}",
  bigcap: "\u22C2",
  bigcirc: "\u25EF",
  bigcup: "\u22C3",
  bigodot: "\u2A00",
  bigoplus: "\u2A01",
  bigotimes: "\u2A02",
  bigsqcup: "\u2A06",
  bigstar: "\u2605",
  bigtriangledown: "\u25BD",
  bigtriangleup: "\u25B3",
  biguplus: "\u2A04",
  bigvee: "\u22C1",
  bigwedge: "\u22C0",
  bkarow: "\u290D",
  blacklozenge: "\u29EB",
  blacksquare: "\u25AA",
  blacktriangle: "\u25B4",
  blacktriangledown: "\u25BE",
  blacktriangleleft: "\u25C2",
  blacktriangleright: "\u25B8",
  blank: "\u2423",
  blk12: "\u2592",
  blk14: "\u2591",
  blk34: "\u2593",
  block: "\u2588",
  bne: "=\u20E5",
  bnequiv: "\u2261\u20E5",
  bnot: "\u2310",
  bopf: "\u{1D553}",
  bot: "\u22A5",
  bottom: "\u22A5",
  bowtie: "\u22C8",
  boxDL: "\u2557",
  boxDR: "\u2554",
  boxDl: "\u2556",
  boxDr: "\u2553",
  boxH: "\u2550",
  boxHD: "\u2566",
  boxHU: "\u2569",
  boxHd: "\u2564",
  boxHu: "\u2567",
  boxUL: "\u255D",
  boxUR: "\u255A",
  boxUl: "\u255C",
  boxUr: "\u2559",
  boxV: "\u2551",
  boxVH: "\u256C",
  boxVL: "\u2563",
  boxVR: "\u2560",
  boxVh: "\u256B",
  boxVl: "\u2562",
  boxVr: "\u255F",
  boxbox: "\u29C9",
  boxdL: "\u2555",
  boxdR: "\u2552",
  boxdl: "\u2510",
  boxdr: "\u250C",
  boxh: "\u2500",
  boxhD: "\u2565",
  boxhU: "\u2568",
  boxhd: "\u252C",
  boxhu: "\u2534",
  boxminus: "\u229F",
  boxplus: "\u229E",
  boxtimes: "\u22A0",
  boxuL: "\u255B",
  boxuR: "\u2558",
  boxul: "\u2518",
  boxur: "\u2514",
  boxv: "\u2502",
  boxvH: "\u256A",
  boxvL: "\u2561",
  boxvR: "\u255E",
  boxvh: "\u253C",
  boxvl: "\u2524",
  boxvr: "\u251C",
  bprime: "\u2035",
  breve: "\u02D8",
  brvbar: "\xA6",
  bscr: "\u{1D4B7}",
  bsemi: "\u204F",
  bsim: "\u223D",
  bsime: "\u22CD",
  bsol: "\\",
  bsolb: "\u29C5",
  bsolhsub: "\u27C8",
  bull: "\u2022",
  bullet: "\u2022",
  bump: "\u224E",
  bumpE: "\u2AAE",
  bumpe: "\u224F",
  bumpeq: "\u224F",
  cacute: "\u0107",
  cap: "\u2229",
  capand: "\u2A44",
  capbrcup: "\u2A49",
  capcap: "\u2A4B",
  capcup: "\u2A47",
  capdot: "\u2A40",
  caps: "\u2229\uFE00",
  caret: "\u2041",
  caron: "\u02C7",
  ccaps: "\u2A4D",
  ccaron: "\u010D",
  ccedil: "\xE7",
  ccirc: "\u0109",
  ccups: "\u2A4C",
  ccupssm: "\u2A50",
  cdot: "\u010B",
  cedil: "\xB8",
  cemptyv: "\u29B2",
  cent: "\xA2",
  centerdot: "\xB7",
  cfr: "\u{1D520}",
  chcy: "\u0447",
  check: "\u2713",
  checkmark: "\u2713",
  chi: "\u03C7",
  cir: "\u25CB",
  cirE: "\u29C3",
  circ: "\u02C6",
  circeq: "\u2257",
  circlearrowleft: "\u21BA",
  circlearrowright: "\u21BB",
  circledR: "\xAE",
  circledS: "\u24C8",
  circledast: "\u229B",
  circledcirc: "\u229A",
  circleddash: "\u229D",
  cire: "\u2257",
  cirfnint: "\u2A10",
  cirmid: "\u2AEF",
  cirscir: "\u29C2",
  clubs: "\u2663",
  clubsuit: "\u2663",
  colon: ":",
  colone: "\u2254",
  coloneq: "\u2254",
  comma: ",",
  commat: "@",
  comp: "\u2201",
  compfn: "\u2218",
  complement: "\u2201",
  complexes: "\u2102",
  cong: "\u2245",
  congdot: "\u2A6D",
  conint: "\u222E",
  copf: "\u{1D554}",
  coprod: "\u2210",
  copy: "\xA9",
  copysr: "\u2117",
  crarr: "\u21B5",
  cross: "\u2717",
  cscr: "\u{1D4B8}",
  csub: "\u2ACF",
  csube: "\u2AD1",
  csup: "\u2AD0",
  csupe: "\u2AD2",
  ctdot: "\u22EF",
  cudarrl: "\u2938",
  cudarrr: "\u2935",
  cuepr: "\u22DE",
  cuesc: "\u22DF",
  cularr: "\u21B6",
  cularrp: "\u293D",
  cup: "\u222A",
  cupbrcap: "\u2A48",
  cupcap: "\u2A46",
  cupcup: "\u2A4A",
  cupdot: "\u228D",
  cupor: "\u2A45",
  cups: "\u222A\uFE00",
  curarr: "\u21B7",
  curarrm: "\u293C",
  curlyeqprec: "\u22DE",
  curlyeqsucc: "\u22DF",
  curlyvee: "\u22CE",
  curlywedge: "\u22CF",
  curren: "\xA4",
  curvearrowleft: "\u21B6",
  curvearrowright: "\u21B7",
  cuvee: "\u22CE",
  cuwed: "\u22CF",
  cwconint: "\u2232",
  cwint: "\u2231",
  cylcty: "\u232D",
  dArr: "\u21D3",
  dHar: "\u2965",
  dagger: "\u2020",
  daleth: "\u2138",
  darr: "\u2193",
  dash: "\u2010",
  dashv: "\u22A3",
  dbkarow: "\u290F",
  dblac: "\u02DD",
  dcaron: "\u010F",
  dcy: "\u0434",
  dd: "\u2146",
  ddagger: "\u2021",
  ddarr: "\u21CA",
  ddotseq: "\u2A77",
  deg: "\xB0",
  delta: "\u03B4",
  demptyv: "\u29B1",
  dfisht: "\u297F",
  dfr: "\u{1D521}",
  dharl: "\u21C3",
  dharr: "\u21C2",
  diam: "\u22C4",
  diamond: "\u22C4",
  diamondsuit: "\u2666",
  diams: "\u2666",
  die: "\xA8",
  digamma: "\u03DD",
  disin: "\u22F2",
  div: "\xF7",
  divide: "\xF7",
  divideontimes: "\u22C7",
  divonx: "\u22C7",
  djcy: "\u0452",
  dlcorn: "\u231E",
  dlcrop: "\u230D",
  dollar: "$",
  dopf: "\u{1D555}",
  dot: "\u02D9",
  doteq: "\u2250",
  doteqdot: "\u2251",
  dotminus: "\u2238",
  dotplus: "\u2214",
  dotsquare: "\u22A1",
  doublebarwedge: "\u2306",
  downarrow: "\u2193",
  downdownarrows: "\u21CA",
  downharpoonleft: "\u21C3",
  downharpoonright: "\u21C2",
  drbkarow: "\u2910",
  drcorn: "\u231F",
  drcrop: "\u230C",
  dscr: "\u{1D4B9}",
  dscy: "\u0455",
  dsol: "\u29F6",
  dstrok: "\u0111",
  dtdot: "\u22F1",
  dtri: "\u25BF",
  dtrif: "\u25BE",
  duarr: "\u21F5",
  duhar: "\u296F",
  dwangle: "\u29A6",
  dzcy: "\u045F",
  dzigrarr: "\u27FF",
  eDDot: "\u2A77",
  eDot: "\u2251",
  eacute: "\xE9",
  easter: "\u2A6E",
  ecaron: "\u011B",
  ecir: "\u2256",
  ecirc: "\xEA",
  ecolon: "\u2255",
  ecy: "\u044D",
  edot: "\u0117",
  ee: "\u2147",
  efDot: "\u2252",
  efr: "\u{1D522}",
  eg: "\u2A9A",
  egrave: "\xE8",
  egs: "\u2A96",
  egsdot: "\u2A98",
  el: "\u2A99",
  elinters: "\u23E7",
  ell: "\u2113",
  els: "\u2A95",
  elsdot: "\u2A97",
  emacr: "\u0113",
  empty: "\u2205",
  emptyset: "\u2205",
  emptyv: "\u2205",
  emsp: "\u2003",
  emsp13: "\u2004",
  emsp14: "\u2005",
  eng: "\u014B",
  ensp: "\u2002",
  eogon: "\u0119",
  eopf: "\u{1D556}",
  epar: "\u22D5",
  eparsl: "\u29E3",
  eplus: "\u2A71",
  epsi: "\u03B5",
  epsilon: "\u03B5",
  epsiv: "\u03F5",
  eqcirc: "\u2256",
  eqcolon: "\u2255",
  eqsim: "\u2242",
  eqslantgtr: "\u2A96",
  eqslantless: "\u2A95",
  equals: "=",
  equest: "\u225F",
  equiv: "\u2261",
  equivDD: "\u2A78",
  eqvparsl: "\u29E5",
  erDot: "\u2253",
  erarr: "\u2971",
  escr: "\u212F",
  esdot: "\u2250",
  esim: "\u2242",
  eta: "\u03B7",
  eth: "\xF0",
  euml: "\xEB",
  euro: "\u20AC",
  excl: "!",
  exist: "\u2203",
  expectation: "\u2130",
  exponentiale: "\u2147",
  fallingdotseq: "\u2252",
  fcy: "\u0444",
  female: "\u2640",
  ffilig: "\uFB03",
  fflig: "\uFB00",
  ffllig: "\uFB04",
  ffr: "\u{1D523}",
  filig: "\uFB01",
  fjlig: "fj",
  flat: "\u266D",
  fllig: "\uFB02",
  fltns: "\u25B1",
  fnof: "\u0192",
  fopf: "\u{1D557}",
  forall: "\u2200",
  fork: "\u22D4",
  forkv: "\u2AD9",
  fpartint: "\u2A0D",
  frac12: "\xBD",
  frac13: "\u2153",
  frac14: "\xBC",
  frac15: "\u2155",
  frac16: "\u2159",
  frac18: "\u215B",
  frac23: "\u2154",
  frac25: "\u2156",
  frac34: "\xBE",
  frac35: "\u2157",
  frac38: "\u215C",
  frac45: "\u2158",
  frac56: "\u215A",
  frac58: "\u215D",
  frac78: "\u215E",
  frasl: "\u2044",
  frown: "\u2322",
  fscr: "\u{1D4BB}",
  gE: "\u2267",
  gEl: "\u2A8C",
  gacute: "\u01F5",
  gamma: "\u03B3",
  gammad: "\u03DD",
  gap: "\u2A86",
  gbreve: "\u011F",
  gcirc: "\u011D",
  gcy: "\u0433",
  gdot: "\u0121",
  ge: "\u2265",
  gel: "\u22DB",
  geq: "\u2265",
  geqq: "\u2267",
  geqslant: "\u2A7E",
  ges: "\u2A7E",
  gescc: "\u2AA9",
  gesdot: "\u2A80",
  gesdoto: "\u2A82",
  gesdotol: "\u2A84",
  gesl: "\u22DB\uFE00",
  gesles: "\u2A94",
  gfr: "\u{1D524}",
  gg: "\u226B",
  ggg: "\u22D9",
  gimel: "\u2137",
  gjcy: "\u0453",
  gl: "\u2277",
  glE: "\u2A92",
  gla: "\u2AA5",
  glj: "\u2AA4",
  gnE: "\u2269",
  gnap: "\u2A8A",
  gnapprox: "\u2A8A",
  gne: "\u2A88",
  gneq: "\u2A88",
  gneqq: "\u2269",
  gnsim: "\u22E7",
  gopf: "\u{1D558}",
  grave: "`",
  gscr: "\u210A",
  gsim: "\u2273",
  gsime: "\u2A8E",
  gsiml: "\u2A90",
  gt: ">",
  gtcc: "\u2AA7",
  gtcir: "\u2A7A",
  gtdot: "\u22D7",
  gtlPar: "\u2995",
  gtquest: "\u2A7C",
  gtrapprox: "\u2A86",
  gtrarr: "\u2978",
  gtrdot: "\u22D7",
  gtreqless: "\u22DB",
  gtreqqless: "\u2A8C",
  gtrless: "\u2277",
  gtrsim: "\u2273",
  gvertneqq: "\u2269\uFE00",
  gvnE: "\u2269\uFE00",
  hArr: "\u21D4",
  hairsp: "\u200A",
  half: "\xBD",
  hamilt: "\u210B",
  hardcy: "\u044A",
  harr: "\u2194",
  harrcir: "\u2948",
  harrw: "\u21AD",
  hbar: "\u210F",
  hcirc: "\u0125",
  hearts: "\u2665",
  heartsuit: "\u2665",
  hellip: "\u2026",
  hercon: "\u22B9",
  hfr: "\u{1D525}",
  hksearow: "\u2925",
  hkswarow: "\u2926",
  hoarr: "\u21FF",
  homtht: "\u223B",
  hookleftarrow: "\u21A9",
  hookrightarrow: "\u21AA",
  hopf: "\u{1D559}",
  horbar: "\u2015",
  hscr: "\u{1D4BD}",
  hslash: "\u210F",
  hstrok: "\u0127",
  hybull: "\u2043",
  hyphen: "\u2010",
  iacute: "\xED",
  ic: "\u2063",
  icirc: "\xEE",
  icy: "\u0438",
  iecy: "\u0435",
  iexcl: "\xA1",
  iff: "\u21D4",
  ifr: "\u{1D526}",
  igrave: "\xEC",
  ii: "\u2148",
  iiiint: "\u2A0C",
  iiint: "\u222D",
  iinfin: "\u29DC",
  iiota: "\u2129",
  ijlig: "\u0133",
  imacr: "\u012B",
  image: "\u2111",
  imagline: "\u2110",
  imagpart: "\u2111",
  imath: "\u0131",
  imof: "\u22B7",
  imped: "\u01B5",
  in: "\u2208",
  incare: "\u2105",
  infin: "\u221E",
  infintie: "\u29DD",
  inodot: "\u0131",
  int: "\u222B",
  intcal: "\u22BA",
  integers: "\u2124",
  intercal: "\u22BA",
  intlarhk: "\u2A17",
  intprod: "\u2A3C",
  iocy: "\u0451",
  iogon: "\u012F",
  iopf: "\u{1D55A}",
  iota: "\u03B9",
  iprod: "\u2A3C",
  iquest: "\xBF",
  iscr: "\u{1D4BE}",
  isin: "\u2208",
  isinE: "\u22F9",
  isindot: "\u22F5",
  isins: "\u22F4",
  isinsv: "\u22F3",
  isinv: "\u2208",
  it: "\u2062",
  itilde: "\u0129",
  iukcy: "\u0456",
  iuml: "\xEF",
  jcirc: "\u0135",
  jcy: "\u0439",
  jfr: "\u{1D527}",
  jmath: "\u0237",
  jopf: "\u{1D55B}",
  jscr: "\u{1D4BF}",
  jsercy: "\u0458",
  jukcy: "\u0454",
  kappa: "\u03BA",
  kappav: "\u03F0",
  kcedil: "\u0137",
  kcy: "\u043A",
  kfr: "\u{1D528}",
  kgreen: "\u0138",
  khcy: "\u0445",
  kjcy: "\u045C",
  kopf: "\u{1D55C}",
  kscr: "\u{1D4C0}",
  lAarr: "\u21DA",
  lArr: "\u21D0",
  lAtail: "\u291B",
  lBarr: "\u290E",
  lE: "\u2266",
  lEg: "\u2A8B",
  lHar: "\u2962",
  lacute: "\u013A",
  laemptyv: "\u29B4",
  lagran: "\u2112",
  lambda: "\u03BB",
  lang: "\u27E8",
  langd: "\u2991",
  langle: "\u27E8",
  lap: "\u2A85",
  laquo: "\xAB",
  larr: "\u2190",
  larrb: "\u21E4",
  larrbfs: "\u291F",
  larrfs: "\u291D",
  larrhk: "\u21A9",
  larrlp: "\u21AB",
  larrpl: "\u2939",
  larrsim: "\u2973",
  larrtl: "\u21A2",
  lat: "\u2AAB",
  latail: "\u2919",
  late: "\u2AAD",
  lates: "\u2AAD\uFE00",
  lbarr: "\u290C",
  lbbrk: "\u2772",
  lbrace: "{",
  lbrack: "[",
  lbrke: "\u298B",
  lbrksld: "\u298F",
  lbrkslu: "\u298D",
  lcaron: "\u013E",
  lcedil: "\u013C",
  lceil: "\u2308",
  lcub: "{",
  lcy: "\u043B",
  ldca: "\u2936",
  ldquo: "\u201C",
  ldquor: "\u201E",
  ldrdhar: "\u2967",
  ldrushar: "\u294B",
  ldsh: "\u21B2",
  le: "\u2264",
  leftarrow: "\u2190",
  leftarrowtail: "\u21A2",
  leftharpoondown: "\u21BD",
  leftharpoonup: "\u21BC",
  leftleftarrows: "\u21C7",
  leftrightarrow: "\u2194",
  leftrightarrows: "\u21C6",
  leftrightharpoons: "\u21CB",
  leftrightsquigarrow: "\u21AD",
  leftthreetimes: "\u22CB",
  leg: "\u22DA",
  leq: "\u2264",
  leqq: "\u2266",
  leqslant: "\u2A7D",
  les: "\u2A7D",
  lescc: "\u2AA8",
  lesdot: "\u2A7F",
  lesdoto: "\u2A81",
  lesdotor: "\u2A83",
  lesg: "\u22DA\uFE00",
  lesges: "\u2A93",
  lessapprox: "\u2A85",
  lessdot: "\u22D6",
  lesseqgtr: "\u22DA",
  lesseqqgtr: "\u2A8B",
  lessgtr: "\u2276",
  lesssim: "\u2272",
  lfisht: "\u297C",
  lfloor: "\u230A",
  lfr: "\u{1D529}",
  lg: "\u2276",
  lgE: "\u2A91",
  lhard: "\u21BD",
  lharu: "\u21BC",
  lharul: "\u296A",
  lhblk: "\u2584",
  ljcy: "\u0459",
  ll: "\u226A",
  llarr: "\u21C7",
  llcorner: "\u231E",
  llhard: "\u296B",
  lltri: "\u25FA",
  lmidot: "\u0140",
  lmoust: "\u23B0",
  lmoustache: "\u23B0",
  lnE: "\u2268",
  lnap: "\u2A89",
  lnapprox: "\u2A89",
  lne: "\u2A87",
  lneq: "\u2A87",
  lneqq: "\u2268",
  lnsim: "\u22E6",
  loang: "\u27EC",
  loarr: "\u21FD",
  lobrk: "\u27E6",
  longleftarrow: "\u27F5",
  longleftrightarrow: "\u27F7",
  longmapsto: "\u27FC",
  longrightarrow: "\u27F6",
  looparrowleft: "\u21AB",
  looparrowright: "\u21AC",
  lopar: "\u2985",
  lopf: "\u{1D55D}",
  loplus: "\u2A2D",
  lotimes: "\u2A34",
  lowast: "\u2217",
  lowbar: "_",
  loz: "\u25CA",
  lozenge: "\u25CA",
  lozf: "\u29EB",
  lpar: "(",
  lparlt: "\u2993",
  lrarr: "\u21C6",
  lrcorner: "\u231F",
  lrhar: "\u21CB",
  lrhard: "\u296D",
  lrm: "\u200E",
  lrtri: "\u22BF",
  lsaquo: "\u2039",
  lscr: "\u{1D4C1}",
  lsh: "\u21B0",
  lsim: "\u2272",
  lsime: "\u2A8D",
  lsimg: "\u2A8F",
  lsqb: "[",
  lsquo: "\u2018",
  lsquor: "\u201A",
  lstrok: "\u0142",
  lt: "<",
  ltcc: "\u2AA6",
  ltcir: "\u2A79",
  ltdot: "\u22D6",
  lthree: "\u22CB",
  ltimes: "\u22C9",
  ltlarr: "\u2976",
  ltquest: "\u2A7B",
  ltrPar: "\u2996",
  ltri: "\u25C3",
  ltrie: "\u22B4",
  ltrif: "\u25C2",
  lurdshar: "\u294A",
  luruhar: "\u2966",
  lvertneqq: "\u2268\uFE00",
  lvnE: "\u2268\uFE00",
  mDDot: "\u223A",
  macr: "\xAF",
  male: "\u2642",
  malt: "\u2720",
  maltese: "\u2720",
  map: "\u21A6",
  mapsto: "\u21A6",
  mapstodown: "\u21A7",
  mapstoleft: "\u21A4",
  mapstoup: "\u21A5",
  marker: "\u25AE",
  mcomma: "\u2A29",
  mcy: "\u043C",
  mdash: "\u2014",
  measuredangle: "\u2221",
  mfr: "\u{1D52A}",
  mho: "\u2127",
  micro: "\xB5",
  mid: "\u2223",
  midast: "*",
  midcir: "\u2AF0",
  middot: "\xB7",
  minus: "\u2212",
  minusb: "\u229F",
  minusd: "\u2238",
  minusdu: "\u2A2A",
  mlcp: "\u2ADB",
  mldr: "\u2026",
  mnplus: "\u2213",
  models: "\u22A7",
  mopf: "\u{1D55E}",
  mp: "\u2213",
  mscr: "\u{1D4C2}",
  mstpos: "\u223E",
  mu: "\u03BC",
  multimap: "\u22B8",
  mumap: "\u22B8",
  nGg: "\u22D9\u0338",
  nGt: "\u226B\u20D2",
  nGtv: "\u226B\u0338",
  nLeftarrow: "\u21CD",
  nLeftrightarrow: "\u21CE",
  nLl: "\u22D8\u0338",
  nLt: "\u226A\u20D2",
  nLtv: "\u226A\u0338",
  nRightarrow: "\u21CF",
  nVDash: "\u22AF",
  nVdash: "\u22AE",
  nabla: "\u2207",
  nacute: "\u0144",
  nang: "\u2220\u20D2",
  nap: "\u2249",
  napE: "\u2A70\u0338",
  napid: "\u224B\u0338",
  napos: "\u0149",
  napprox: "\u2249",
  natur: "\u266E",
  natural: "\u266E",
  naturals: "\u2115",
  nbsp: "\xA0",
  nbump: "\u224E\u0338",
  nbumpe: "\u224F\u0338",
  ncap: "\u2A43",
  ncaron: "\u0148",
  ncedil: "\u0146",
  ncong: "\u2247",
  ncongdot: "\u2A6D\u0338",
  ncup: "\u2A42",
  ncy: "\u043D",
  ndash: "\u2013",
  ne: "\u2260",
  neArr: "\u21D7",
  nearhk: "\u2924",
  nearr: "\u2197",
  nearrow: "\u2197",
  nedot: "\u2250\u0338",
  nequiv: "\u2262",
  nesear: "\u2928",
  nesim: "\u2242\u0338",
  nexist: "\u2204",
  nexists: "\u2204",
  nfr: "\u{1D52B}",
  ngE: "\u2267\u0338",
  nge: "\u2271",
  ngeq: "\u2271",
  ngeqq: "\u2267\u0338",
  ngeqslant: "\u2A7E\u0338",
  nges: "\u2A7E\u0338",
  ngsim: "\u2275",
  ngt: "\u226F",
  ngtr: "\u226F",
  nhArr: "\u21CE",
  nharr: "\u21AE",
  nhpar: "\u2AF2",
  ni: "\u220B",
  nis: "\u22FC",
  nisd: "\u22FA",
  niv: "\u220B",
  njcy: "\u045A",
  nlArr: "\u21CD",
  nlE: "\u2266\u0338",
  nlarr: "\u219A",
  nldr: "\u2025",
  nle: "\u2270",
  nleftarrow: "\u219A",
  nleftrightarrow: "\u21AE",
  nleq: "\u2270",
  nleqq: "\u2266\u0338",
  nleqslant: "\u2A7D\u0338",
  nles: "\u2A7D\u0338",
  nless: "\u226E",
  nlsim: "\u2274",
  nlt: "\u226E",
  nltri: "\u22EA",
  nltrie: "\u22EC",
  nmid: "\u2224",
  nopf: "\u{1D55F}",
  not: "\xAC",
  notin: "\u2209",
  notinE: "\u22F9\u0338",
  notindot: "\u22F5\u0338",
  notinva: "\u2209",
  notinvb: "\u22F7",
  notinvc: "\u22F6",
  notni: "\u220C",
  notniva: "\u220C",
  notnivb: "\u22FE",
  notnivc: "\u22FD",
  npar: "\u2226",
  nparallel: "\u2226",
  nparsl: "\u2AFD\u20E5",
  npart: "\u2202\u0338",
  npolint: "\u2A14",
  npr: "\u2280",
  nprcue: "\u22E0",
  npre: "\u2AAF\u0338",
  nprec: "\u2280",
  npreceq: "\u2AAF\u0338",
  nrArr: "\u21CF",
  nrarr: "\u219B",
  nrarrc: "\u2933\u0338",
  nrarrw: "\u219D\u0338",
  nrightarrow: "\u219B",
  nrtri: "\u22EB",
  nrtrie: "\u22ED",
  nsc: "\u2281",
  nsccue: "\u22E1",
  nsce: "\u2AB0\u0338",
  nscr: "\u{1D4C3}",
  nshortmid: "\u2224",
  nshortparallel: "\u2226",
  nsim: "\u2241",
  nsime: "\u2244",
  nsimeq: "\u2244",
  nsmid: "\u2224",
  nspar: "\u2226",
  nsqsube: "\u22E2",
  nsqsupe: "\u22E3",
  nsub: "\u2284",
  nsubE: "\u2AC5\u0338",
  nsube: "\u2288",
  nsubset: "\u2282\u20D2",
  nsubseteq: "\u2288",
  nsubseteqq: "\u2AC5\u0338",
  nsucc: "\u2281",
  nsucceq: "\u2AB0\u0338",
  nsup: "\u2285",
  nsupE: "\u2AC6\u0338",
  nsupe: "\u2289",
  nsupset: "\u2283\u20D2",
  nsupseteq: "\u2289",
  nsupseteqq: "\u2AC6\u0338",
  ntgl: "\u2279",
  ntilde: "\xF1",
  ntlg: "\u2278",
  ntriangleleft: "\u22EA",
  ntrianglelefteq: "\u22EC",
  ntriangleright: "\u22EB",
  ntrianglerighteq: "\u22ED",
  nu: "\u03BD",
  num: "#",
  numero: "\u2116",
  numsp: "\u2007",
  nvDash: "\u22AD",
  nvHarr: "\u2904",
  nvap: "\u224D\u20D2",
  nvdash: "\u22AC",
  nvge: "\u2265\u20D2",
  nvgt: ">\u20D2",
  nvinfin: "\u29DE",
  nvlArr: "\u2902",
  nvle: "\u2264\u20D2",
  nvlt: "<\u20D2",
  nvltrie: "\u22B4\u20D2",
  nvrArr: "\u2903",
  nvrtrie: "\u22B5\u20D2",
  nvsim: "\u223C\u20D2",
  nwArr: "\u21D6",
  nwarhk: "\u2923",
  nwarr: "\u2196",
  nwarrow: "\u2196",
  nwnear: "\u2927",
  oS: "\u24C8",
  oacute: "\xF3",
  oast: "\u229B",
  ocir: "\u229A",
  ocirc: "\xF4",
  ocy: "\u043E",
  odash: "\u229D",
  odblac: "\u0151",
  odiv: "\u2A38",
  odot: "\u2299",
  odsold: "\u29BC",
  oelig: "\u0153",
  ofcir: "\u29BF",
  ofr: "\u{1D52C}",
  ogon: "\u02DB",
  ograve: "\xF2",
  ogt: "\u29C1",
  ohbar: "\u29B5",
  ohm: "\u03A9",
  oint: "\u222E",
  olarr: "\u21BA",
  olcir: "\u29BE",
  olcross: "\u29BB",
  oline: "\u203E",
  olt: "\u29C0",
  omacr: "\u014D",
  omega: "\u03C9",
  omicron: "\u03BF",
  omid: "\u29B6",
  ominus: "\u2296",
  oopf: "\u{1D560}",
  opar: "\u29B7",
  operp: "\u29B9",
  oplus: "\u2295",
  or: "\u2228",
  orarr: "\u21BB",
  ord: "\u2A5D",
  order: "\u2134",
  orderof: "\u2134",
  ordf: "\xAA",
  ordm: "\xBA",
  origof: "\u22B6",
  oror: "\u2A56",
  orslope: "\u2A57",
  orv: "\u2A5B",
  oscr: "\u2134",
  oslash: "\xF8",
  osol: "\u2298",
  otilde: "\xF5",
  otimes: "\u2297",
  otimesas: "\u2A36",
  ouml: "\xF6",
  ovbar: "\u233D",
  par: "\u2225",
  para: "\xB6",
  parallel: "\u2225",
  parsim: "\u2AF3",
  parsl: "\u2AFD",
  part: "\u2202",
  pcy: "\u043F",
  percnt: "%",
  period: ".",
  permil: "\u2030",
  perp: "\u22A5",
  pertenk: "\u2031",
  pfr: "\u{1D52D}",
  phi: "\u03C6",
  phiv: "\u03D5",
  phmmat: "\u2133",
  phone: "\u260E",
  pi: "\u03C0",
  pitchfork: "\u22D4",
  piv: "\u03D6",
  planck: "\u210F",
  planckh: "\u210E",
  plankv: "\u210F",
  plus: "+",
  plusacir: "\u2A23",
  plusb: "\u229E",
  pluscir: "\u2A22",
  plusdo: "\u2214",
  plusdu: "\u2A25",
  pluse: "\u2A72",
  plusmn: "\xB1",
  plussim: "\u2A26",
  plustwo: "\u2A27",
  pm: "\xB1",
  pointint: "\u2A15",
  popf: "\u{1D561}",
  pound: "\xA3",
  pr: "\u227A",
  prE: "\u2AB3",
  prap: "\u2AB7",
  prcue: "\u227C",
  pre: "\u2AAF",
  prec: "\u227A",
  precapprox: "\u2AB7",
  preccurlyeq: "\u227C",
  preceq: "\u2AAF",
  precnapprox: "\u2AB9",
  precneqq: "\u2AB5",
  precnsim: "\u22E8",
  precsim: "\u227E",
  prime: "\u2032",
  primes: "\u2119",
  prnE: "\u2AB5",
  prnap: "\u2AB9",
  prnsim: "\u22E8",
  prod: "\u220F",
  profalar: "\u232E",
  profline: "\u2312",
  profsurf: "\u2313",
  prop: "\u221D",
  propto: "\u221D",
  prsim: "\u227E",
  prurel: "\u22B0",
  pscr: "\u{1D4C5}",
  psi: "\u03C8",
  puncsp: "\u2008",
  qfr: "\u{1D52E}",
  qint: "\u2A0C",
  qopf: "\u{1D562}",
  qprime: "\u2057",
  qscr: "\u{1D4C6}",
  quaternions: "\u210D",
  quatint: "\u2A16",
  quest: "?",
  questeq: "\u225F",
  quot: '"',
  rAarr: "\u21DB",
  rArr: "\u21D2",
  rAtail: "\u291C",
  rBarr: "\u290F",
  rHar: "\u2964",
  race: "\u223D\u0331",
  racute: "\u0155",
  radic: "\u221A",
  raemptyv: "\u29B3",
  rang: "\u27E9",
  rangd: "\u2992",
  range: "\u29A5",
  rangle: "\u27E9",
  raquo: "\xBB",
  rarr: "\u2192",
  rarrap: "\u2975",
  rarrb: "\u21E5",
  rarrbfs: "\u2920",
  rarrc: "\u2933",
  rarrfs: "\u291E",
  rarrhk: "\u21AA",
  rarrlp: "\u21AC",
  rarrpl: "\u2945",
  rarrsim: "\u2974",
  rarrtl: "\u21A3",
  rarrw: "\u219D",
  ratail: "\u291A",
  ratio: "\u2236",
  rationals: "\u211A",
  rbarr: "\u290D",
  rbbrk: "\u2773",
  rbrace: "}",
  rbrack: "]",
  rbrke: "\u298C",
  rbrksld: "\u298E",
  rbrkslu: "\u2990",
  rcaron: "\u0159",
  rcedil: "\u0157",
  rceil: "\u2309",
  rcub: "}",
  rcy: "\u0440",
  rdca: "\u2937",
  rdldhar: "\u2969",
  rdquo: "\u201D",
  rdquor: "\u201D",
  rdsh: "\u21B3",
  real: "\u211C",
  realine: "\u211B",
  realpart: "\u211C",
  reals: "\u211D",
  rect: "\u25AD",
  reg: "\xAE",
  rfisht: "\u297D",
  rfloor: "\u230B",
  rfr: "\u{1D52F}",
  rhard: "\u21C1",
  rharu: "\u21C0",
  rharul: "\u296C",
  rho: "\u03C1",
  rhov: "\u03F1",
  rightarrow: "\u2192",
  rightarrowtail: "\u21A3",
  rightharpoondown: "\u21C1",
  rightharpoonup: "\u21C0",
  rightleftarrows: "\u21C4",
  rightleftharpoons: "\u21CC",
  rightrightarrows: "\u21C9",
  rightsquigarrow: "\u219D",
  rightthreetimes: "\u22CC",
  ring: "\u02DA",
  risingdotseq: "\u2253",
  rlarr: "\u21C4",
  rlhar: "\u21CC",
  rlm: "\u200F",
  rmoust: "\u23B1",
  rmoustache: "\u23B1",
  rnmid: "\u2AEE",
  roang: "\u27ED",
  roarr: "\u21FE",
  robrk: "\u27E7",
  ropar: "\u2986",
  ropf: "\u{1D563}",
  roplus: "\u2A2E",
  rotimes: "\u2A35",
  rpar: ")",
  rpargt: "\u2994",
  rppolint: "\u2A12",
  rrarr: "\u21C9",
  rsaquo: "\u203A",
  rscr: "\u{1D4C7}",
  rsh: "\u21B1",
  rsqb: "]",
  rsquo: "\u2019",
  rsquor: "\u2019",
  rthree: "\u22CC",
  rtimes: "\u22CA",
  rtri: "\u25B9",
  rtrie: "\u22B5",
  rtrif: "\u25B8",
  rtriltri: "\u29CE",
  ruluhar: "\u2968",
  rx: "\u211E",
  sacute: "\u015B",
  sbquo: "\u201A",
  sc: "\u227B",
  scE: "\u2AB4",
  scap: "\u2AB8",
  scaron: "\u0161",
  sccue: "\u227D",
  sce: "\u2AB0",
  scedil: "\u015F",
  scirc: "\u015D",
  scnE: "\u2AB6",
  scnap: "\u2ABA",
  scnsim: "\u22E9",
  scpolint: "\u2A13",
  scsim: "\u227F",
  scy: "\u0441",
  sdot: "\u22C5",
  sdotb: "\u22A1",
  sdote: "\u2A66",
  seArr: "\u21D8",
  searhk: "\u2925",
  searr: "\u2198",
  searrow: "\u2198",
  sect: "\xA7",
  semi: ";",
  seswar: "\u2929",
  setminus: "\u2216",
  setmn: "\u2216",
  sext: "\u2736",
  sfr: "\u{1D530}",
  sfrown: "\u2322",
  sharp: "\u266F",
  shchcy: "\u0449",
  shcy: "\u0448",
  shortmid: "\u2223",
  shortparallel: "\u2225",
  shy: "\xAD",
  sigma: "\u03C3",
  sigmaf: "\u03C2",
  sigmav: "\u03C2",
  sim: "\u223C",
  simdot: "\u2A6A",
  sime: "\u2243",
  simeq: "\u2243",
  simg: "\u2A9E",
  simgE: "\u2AA0",
  siml: "\u2A9D",
  simlE: "\u2A9F",
  simne: "\u2246",
  simplus: "\u2A24",
  simrarr: "\u2972",
  slarr: "\u2190",
  smallsetminus: "\u2216",
  smashp: "\u2A33",
  smeparsl: "\u29E4",
  smid: "\u2223",
  smile: "\u2323",
  smt: "\u2AAA",
  smte: "\u2AAC",
  smtes: "\u2AAC\uFE00",
  softcy: "\u044C",
  sol: "/",
  solb: "\u29C4",
  solbar: "\u233F",
  sopf: "\u{1D564}",
  spades: "\u2660",
  spadesuit: "\u2660",
  spar: "\u2225",
  sqcap: "\u2293",
  sqcaps: "\u2293\uFE00",
  sqcup: "\u2294",
  sqcups: "\u2294\uFE00",
  sqsub: "\u228F",
  sqsube: "\u2291",
  sqsubset: "\u228F",
  sqsubseteq: "\u2291",
  sqsup: "\u2290",
  sqsupe: "\u2292",
  sqsupset: "\u2290",
  sqsupseteq: "\u2292",
  squ: "\u25A1",
  square: "\u25A1",
  squarf: "\u25AA",
  squf: "\u25AA",
  srarr: "\u2192",
  sscr: "\u{1D4C8}",
  ssetmn: "\u2216",
  ssmile: "\u2323",
  sstarf: "\u22C6",
  star: "\u2606",
  starf: "\u2605",
  straightepsilon: "\u03F5",
  straightphi: "\u03D5",
  strns: "\xAF",
  sub: "\u2282",
  subE: "\u2AC5",
  subdot: "\u2ABD",
  sube: "\u2286",
  subedot: "\u2AC3",
  submult: "\u2AC1",
  subnE: "\u2ACB",
  subne: "\u228A",
  subplus: "\u2ABF",
  subrarr: "\u2979",
  subset: "\u2282",
  subseteq: "\u2286",
  subseteqq: "\u2AC5",
  subsetneq: "\u228A",
  subsetneqq: "\u2ACB",
  subsim: "\u2AC7",
  subsub: "\u2AD5",
  subsup: "\u2AD3",
  succ: "\u227B",
  succapprox: "\u2AB8",
  succcurlyeq: "\u227D",
  succeq: "\u2AB0",
  succnapprox: "\u2ABA",
  succneqq: "\u2AB6",
  succnsim: "\u22E9",
  succsim: "\u227F",
  sum: "\u2211",
  sung: "\u266A",
  sup: "\u2283",
  sup1: "\xB9",
  sup2: "\xB2",
  sup3: "\xB3",
  supE: "\u2AC6",
  supdot: "\u2ABE",
  supdsub: "\u2AD8",
  supe: "\u2287",
  supedot: "\u2AC4",
  suphsol: "\u27C9",
  suphsub: "\u2AD7",
  suplarr: "\u297B",
  supmult: "\u2AC2",
  supnE: "\u2ACC",
  supne: "\u228B",
  supplus: "\u2AC0",
  supset: "\u2283",
  supseteq: "\u2287",
  supseteqq: "\u2AC6",
  supsetneq: "\u228B",
  supsetneqq: "\u2ACC",
  supsim: "\u2AC8",
  supsub: "\u2AD4",
  supsup: "\u2AD6",
  swArr: "\u21D9",
  swarhk: "\u2926",
  swarr: "\u2199",
  swarrow: "\u2199",
  swnwar: "\u292A",
  szlig: "\xDF",
  target: "\u2316",
  tau: "\u03C4",
  tbrk: "\u23B4",
  tcaron: "\u0165",
  tcedil: "\u0163",
  tcy: "\u0442",
  tdot: "\u20DB",
  telrec: "\u2315",
  tfr: "\u{1D531}",
  there4: "\u2234",
  therefore: "\u2234",
  theta: "\u03B8",
  thetasym: "\u03D1",
  thetav: "\u03D1",
  thickapprox: "\u2248",
  thicksim: "\u223C",
  thinsp: "\u2009",
  thkap: "\u2248",
  thksim: "\u223C",
  thorn: "\xFE",
  tilde: "\u02DC",
  times: "\xD7",
  timesb: "\u22A0",
  timesbar: "\u2A31",
  timesd: "\u2A30",
  tint: "\u222D",
  toea: "\u2928",
  top: "\u22A4",
  topbot: "\u2336",
  topcir: "\u2AF1",
  topf: "\u{1D565}",
  topfork: "\u2ADA",
  tosa: "\u2929",
  tprime: "\u2034",
  trade: "\u2122",
  triangle: "\u25B5",
  triangledown: "\u25BF",
  triangleleft: "\u25C3",
  trianglelefteq: "\u22B4",
  triangleq: "\u225C",
  triangleright: "\u25B9",
  trianglerighteq: "\u22B5",
  tridot: "\u25EC",
  trie: "\u225C",
  triminus: "\u2A3A",
  triplus: "\u2A39",
  trisb: "\u29CD",
  tritime: "\u2A3B",
  trpezium: "\u23E2",
  tscr: "\u{1D4C9}",
  tscy: "\u0446",
  tshcy: "\u045B",
  tstrok: "\u0167",
  twixt: "\u226C",
  twoheadleftarrow: "\u219E",
  twoheadrightarrow: "\u21A0",
  uArr: "\u21D1",
  uHar: "\u2963",
  uacute: "\xFA",
  uarr: "\u2191",
  ubrcy: "\u045E",
  ubreve: "\u016D",
  ucirc: "\xFB",
  ucy: "\u0443",
  udarr: "\u21C5",
  udblac: "\u0171",
  udhar: "\u296E",
  ufisht: "\u297E",
  ufr: "\u{1D532}",
  ugrave: "\xF9",
  uharl: "\u21BF",
  uharr: "\u21BE",
  uhblk: "\u2580",
  ulcorn: "\u231C",
  ulcorner: "\u231C",
  ulcrop: "\u230F",
  ultri: "\u25F8",
  umacr: "\u016B",
  uml: "\xA8",
  uogon: "\u0173",
  uopf: "\u{1D566}",
  uparrow: "\u2191",
  updownarrow: "\u2195",
  upharpoonleft: "\u21BF",
  upharpoonright: "\u21BE",
  uplus: "\u228E",
  upsi: "\u03C5",
  upsih: "\u03D2",
  upsilon: "\u03C5",
  upuparrows: "\u21C8",
  urcorn: "\u231D",
  urcorner: "\u231D",
  urcrop: "\u230E",
  uring: "\u016F",
  urtri: "\u25F9",
  uscr: "\u{1D4CA}",
  utdot: "\u22F0",
  utilde: "\u0169",
  utri: "\u25B5",
  utrif: "\u25B4",
  uuarr: "\u21C8",
  uuml: "\xFC",
  uwangle: "\u29A7",
  vArr: "\u21D5",
  vBar: "\u2AE8",
  vBarv: "\u2AE9",
  vDash: "\u22A8",
  vangrt: "\u299C",
  varepsilon: "\u03F5",
  varkappa: "\u03F0",
  varnothing: "\u2205",
  varphi: "\u03D5",
  varpi: "\u03D6",
  varpropto: "\u221D",
  varr: "\u2195",
  varrho: "\u03F1",
  varsigma: "\u03C2",
  varsubsetneq: "\u228A\uFE00",
  varsubsetneqq: "\u2ACB\uFE00",
  varsupsetneq: "\u228B\uFE00",
  varsupsetneqq: "\u2ACC\uFE00",
  vartheta: "\u03D1",
  vartriangleleft: "\u22B2",
  vartriangleright: "\u22B3",
  vcy: "\u0432",
  vdash: "\u22A2",
  vee: "\u2228",
  veebar: "\u22BB",
  veeeq: "\u225A",
  vellip: "\u22EE",
  verbar: "|",
  vert: "|",
  vfr: "\u{1D533}",
  vltri: "\u22B2",
  vnsub: "\u2282\u20D2",
  vnsup: "\u2283\u20D2",
  vopf: "\u{1D567}",
  vprop: "\u221D",
  vrtri: "\u22B3",
  vscr: "\u{1D4CB}",
  vsubnE: "\u2ACB\uFE00",
  vsubne: "\u228A\uFE00",
  vsupnE: "\u2ACC\uFE00",
  vsupne: "\u228B\uFE00",
  vzigzag: "\u299A",
  wcirc: "\u0175",
  wedbar: "\u2A5F",
  wedge: "\u2227",
  wedgeq: "\u2259",
  weierp: "\u2118",
  wfr: "\u{1D534}",
  wopf: "\u{1D568}",
  wp: "\u2118",
  wr: "\u2240",
  wreath: "\u2240",
  wscr: "\u{1D4CC}",
  xcap: "\u22C2",
  xcirc: "\u25EF",
  xcup: "\u22C3",
  xdtri: "\u25BD",
  xfr: "\u{1D535}",
  xhArr: "\u27FA",
  xharr: "\u27F7",
  xi: "\u03BE",
  xlArr: "\u27F8",
  xlarr: "\u27F5",
  xmap: "\u27FC",
  xnis: "\u22FB",
  xodot: "\u2A00",
  xopf: "\u{1D569}",
  xoplus: "\u2A01",
  xotime: "\u2A02",
  xrArr: "\u27F9",
  xrarr: "\u27F6",
  xscr: "\u{1D4CD}",
  xsqcup: "\u2A06",
  xuplus: "\u2A04",
  xutri: "\u25B3",
  xvee: "\u22C1",
  xwedge: "\u22C0",
  yacute: "\xFD",
  yacy: "\u044F",
  ycirc: "\u0177",
  ycy: "\u044B",
  yen: "\xA5",
  yfr: "\u{1D536}",
  yicy: "\u0457",
  yopf: "\u{1D56A}",
  yscr: "\u{1D4CE}",
  yucy: "\u044E",
  yuml: "\xFF",
  zacute: "\u017A",
  zcaron: "\u017E",
  zcy: "\u0437",
  zdot: "\u017C",
  zeetrf: "\u2128",
  zeta: "\u03B6",
  zfr: "\u{1D537}",
  zhcy: "\u0436",
  zigrarr: "\u21DD",
  zopf: "\u{1D56B}",
  zscr: "\u{1D4CF}",
  zwj: "\u200D",
  zwnj: "\u200C"
};

// node_modules/nitpicky-md/dist/inline/entities.js
var isAlnum = (ch) => {
  if (ch === void 0) return false;
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57 || c >= 65 && c <= 90 || c >= 97 && c <= 122;
};
function decodeEntityAt(s, i) {
  if (s[i + 1] === "#") {
    let j2 = i + 2;
    let cp;
    const hex = s[j2] === "x" || s[j2] === "X";
    if (hex) j2++;
    let digits = 0;
    let value2 = 0;
    while (j2 < s.length) {
      const c = (s[j2] ?? "").charCodeAt(0);
      let d;
      if (hex) d = c >= 48 && c <= 57 ? c - 48 : c >= 97 && c <= 102 ? c - 87 : c >= 65 && c <= 70 ? c - 55 : -1;
      else d = c >= 48 && c <= 57 ? c - 48 : -1;
      if (d === -1) break;
      value2 = value2 * (hex ? 16 : 10) + d;
      digits++;
      j2++;
    }
    if (digits === 0 || digits > (hex ? 6 : 7) || s[j2] !== ";") return null;
    cp = value2;
    if (cp === 0 || cp > 1114111 || cp >= 55296 && cp <= 57343) cp = 65533;
    return {
      value: String.fromCodePoint(cp),
      end: j2 + 1
    };
  }
  let j = i + 1;
  while (j < s.length && isAlnum(s[j])) j++;
  if (j === i + 1) return null;
  if (s[j] !== ";") return null;
  const name = s.slice(i + 1, j);
  const value = Object.prototype.hasOwnProperty.call(namedEntities, name) ? namedEntities[name] : void 0;
  if (value === void 0) return null;
  return {
    value,
    end: j + 1
  };
}

// node_modules/nitpicky-md/dist/html.js
function renderHtml(root) {
  let out = "";
  const stack = [];
  const emit = (s) => {
    out += s;
  };
  const pushNode = (node, tight, lastInParent = false) => {
    stack.push({
      kind: "node",
      node,
      tight,
      lastInParent
    });
  };
  const pushText = (text2) => {
    stack.push({
      kind: "text",
      text: text2
    });
  };
  const pushCell = (node, tag, align2) => {
    stack.push({
      kind: "cell",
      node,
      tag,
      align: align2
    });
  };
  pushNode(root, false);
  while (stack.length > 0) {
    const f = stack.pop();
    if (!f) break;
    if (f.kind === "text") {
      emit(f.text);
      continue;
    }
    if (f.kind === "cell") {
      const align2 = f.align !== "none" ? ` align="${f.align}"` : "";
      emit(`<${f.tag}${align2}>`);
      pushText(`</${f.tag}>
`);
      pushChildren(f.node, false);
      continue;
    }
    const node = f.node;
    const tight = f.tight;
    const lastInParent = f.lastInParent;
    switch (node.type) {
      case "document":
        pushChildren(node, false);
        break;
      case "blockquote":
        emit("<blockquote>\n");
        pushText("</blockquote>\n");
        pushChildren(node, false);
        break;
      case "list": {
        const tag = node.ordered ? "ol" : "ul";
        if (node.ordered && node.start !== 1) emit(`<${tag} start="${node.start}">`);
        else emit(`<${tag}>`);
        emit("\n");
        pushText(`</${tag}>
`);
        pushChildren(node, node.tight);
        break;
      }
      case "list-item": {
        const inner = node.children;
        const first = inner[0];
        emit(tight && first?.type === "paragraph" || inner.length === 0 ? "<li>" : "<li>\n");
        if (node.checked !== void 0) emit(node.checked ? '<input checked="" disabled="" type="checkbox"> ' : '<input disabled="" type="checkbox"> ');
        pushText("</li>\n");
        pushChildren(node, tight);
        break;
      }
      case "paragraph":
        if (tight) {
          if (!lastInParent) pushText("\n");
          pushChildren(node, false);
        } else {
          emit("<p>");
          pushText("</p>\n");
          pushChildren(node, false);
        }
        break;
      case "heading":
        emit(`<h${node.depth}>`);
        pushText(`</h${node.depth}>
`);
        pushChildren(node, false);
        break;
      case "thematic-break":
        emit("<hr />\n");
        break;
      case "code-block": {
        let info = "";
        if (node.info !== void 0 && node.info !== "") {
          const first = node.info.split(/[ \t]+/)[0] ?? "";
          if (first !== "") info = ` class="language-${escapeAttr(first)}"`;
        }
        emit(`<pre><code${info}>`);
        pushText(escapeText(node.literal ?? "") + "</code></pre>\n");
        break;
      }
      case "html-block": {
        const lit = node.literal ?? "";
        pushText(lit.endsWith("\n") || lit === "" ? lit : lit + "\n");
        break;
      }
      case "table": {
        emit("<table>\n<thead>\n<tr>\n");
        pushText("</table>\n");
        if (node.body.length > 0) pushText("</tbody>\n");
        for (let i = node.body.length - 1; i >= 0; i--) {
          const row = node.body[i];
          if (!row) continue;
          pushText("</tr>\n");
          const cells = row.children;
          for (let j = cells.length - 1; j >= 0; j--) {
            const c = cells[j];
            const align2 = node.alignments[j] ?? "none";
            if (c) pushCell(c, "td", align2);
          }
          pushText("<tr>\n");
        }
        if (node.body.length > 0) pushText("<tbody>\n");
        pushText("</tr>\n</thead>\n");
        const headerCells = node.header.children;
        for (let i = headerCells.length - 1; i >= 0; i--) {
          const c = headerCells[i];
          const align2 = node.alignments[i] ?? "none";
          if (c) pushCell(c, "th", align2);
        }
        break;
      }
      case "table-row":
      case "table-cell":
        break;
      case "text":
        emit(escapeText(node.value ?? ""));
        break;
      case "escape":
        emit(escapeText(node.value ?? ""));
        break;
      case "entity":
        emit(escapeText(node.value ?? ""));
        break;
      case "code-span":
        emit("<code>");
        pushText(escapeText(node.value ?? "") + "</code>");
        break;
      case "emphasis":
        emit("<em>");
        pushText("</em>");
        pushChildren(node, false);
        break;
      case "strong":
        emit("<strong>");
        pushText("</strong>");
        pushChildren(node, false);
        break;
      case "strikethrough":
        emit("<del>");
        pushText("</del>");
        pushChildren(node, false);
        break;
      case "link":
        emit(`<a href="${escapeHref(node.destination ?? "")}"`);
        if (node.title !== void 0) emit(` title="${escapeAttr(node.title)}"`);
        emit(">");
        pushText("</a>");
        pushChildren(node, false);
        break;
      case "image":
        emit(`<img src="${escapeHref(node.destination ?? "")}" alt="${escapeAttr(flattenAlt(node.children))}"`);
        if (node.title !== void 0) emit(` title="${escapeAttr(node.title)}"`);
        emit(" />");
        break;
      case "autolink":
        emit(`<a href="${escapeHref(node.destination ?? "")}">${escapeText(node.value ?? "")}</a>`);
        break;
      case "raw-html":
        emit(node.value ?? "");
        break;
      case "soft-break":
        emit("\n");
        break;
      case "hard-break":
        emit("<br />\n");
    }
  }
  return out;
  function pushChildren(node, tightList) {
    const kids = childList(node);
    for (let i = kids.length - 1; i >= 0; i--) {
      const c = kids[i];
      if (c) pushNode(c, tightList, i === kids.length - 1);
    }
  }
}
function childList(node) {
  switch (node.type) {
    case "document":
    case "blockquote":
    case "paragraph":
    case "heading":
    case "emphasis":
    case "strong":
    case "strikethrough":
    case "link":
    case "image":
      return node.children;
    case "list":
      return node.children;
    case "list-item":
      return node.children;
    case "table-row":
      return node.children;
    case "table-cell":
      return node.children;
    default:
      return [];
  }
}
function escapeText(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function escapeAttr(s) {
  return escapeText(s);
}
var HREF_SAFE = /[A-Za-z0-9-_.+~!#$&*,;=@?/:()%]/;
function escapeHref(s) {
  let out = "";
  for (const ch of s) if (ch === "&") out += "&amp;";
  else if (ch === "'") out += "&#x27;";
  else if (ch !== "\n" && HREF_SAFE.test(ch)) out += ch;
  else if (ch === "\n") out += "%0A";
  else {
    const cp = ch.codePointAt(0) ?? 0;
    const bytes = [];
    if (cp < 128) bytes.push(cp);
    else if (cp < 2048) bytes.push(192 | cp >> 6, 128 | cp & 63);
    else if (cp < 65536) bytes.push(224 | cp >> 12, 128 | cp >> 6 & 63, 128 | cp & 63);
    else bytes.push(240 | cp >> 18, 128 | cp >> 12 & 63, 128 | cp >> 6 & 63, 128 | cp & 63);
    for (const b of bytes) out += "%" + b.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}
function flattenAlt(children) {
  let out = "";
  const walk = (nodes) => {
    for (const n of nodes) switch (n.type) {
      case "text":
      case "escape":
      case "entity":
      case "code-span":
      case "autolink":
        out += n.value ?? "";
        break;
      case "soft-break":
        out += "\n";
        break;
      case "hard-break":
        out += "\n";
        break;
      case "image":
      case "link":
      case "emphasis":
      case "strong":
      case "strikethrough":
        walk(n.children);
    }
  };
  walk(children ?? []);
  return out;
}

// node_modules/nitpicky-md/dist/compare.js
var commonmarkProfile = {
  name: "nitpicky/commonmark",
  render(md) {
    return renderHtmlViaApi(md, "commonmark");
  },
  tokens(md) {
    return astToTokensViaApi(md, "commonmark");
  }
};
var gfmProfile = {
  name: "nitpicky/gfm",
  render(md) {
    return renderHtmlViaApi(md, "gfm");
  },
  tokens(md) {
    return astToTokensViaApi(md, "gfm");
  }
};
var renderViaApi;
var astViaApi;
function bindRenderer(fn, ast) {
  renderViaApi = fn;
  astViaApi = ast;
}
function renderHtmlViaApi(md, dialect) {
  if (!renderViaApi) throw new Error("compare() needs bindRenderer -- call it from api.ts");
  return renderViaApi(md, dialect);
}
function astToTokensViaApi(md, dialect) {
  if (!astViaApi) throw new Error("compare() needs bindRenderer -- call it from api.ts");
  return astToTokens(astViaApi(md, dialect));
}
var VOID = /* @__PURE__ */ new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
]);
var PRE_ISH = /* @__PURE__ */ new Set([
  "pre",
  "code",
  "textarea",
  "script",
  "style"
]);
var BOOLEAN_ATTRS = /* @__PURE__ */ new Set([
  "checked",
  "disabled",
  "readonly",
  "required",
  "selected",
  "autofocus",
  "multiple",
  "novalidate"
]);
function normalizeHtml(html2) {
  const roots = [];
  const stack = [];
  const top = () => stack.length > 0 ? stack[stack.length - 1]?.children ?? [] : roots;
  let i = 0;
  while (i < html2.length) {
    const lt = html2.indexOf("<", i);
    if (lt === -1) {
      pushText(html2.slice(i), void 0);
      break;
    }
    if (lt > i) pushText(html2.slice(i, lt), void 0);
    if (html2.startsWith("<!--", lt)) {
      const close = html2.indexOf("-->", lt + 4);
      i = close === -1 ? html2.length : close + 3;
      continue;
    }
    if (html2[lt + 1] === "/") {
      const gt2 = html2.indexOf(">", lt);
      const name = html2.slice(lt + 2, gt2 === -1 ? html2.length : gt2).trim().toLowerCase().split(/[\s/]/)[0] ?? "";
      i = gt2 === -1 ? html2.length : gt2 + 1;
      for (let k = stack.length - 1; k >= 0; k--) if (stack[k]?.tag === name) {
        stack.length = k;
        break;
      }
      continue;
    }
    const gt = findTagEnd(html2, lt);
    if (gt === -1) {
      pushText(html2.slice(lt), void 0);
      break;
    }
    const raw = html2.slice(lt + 1, gt);
    i = gt + 1;
    const parsed = parseTagBody(raw);
    if (!parsed) continue;
    const token = {
      tag: parsed.name,
      attrs: parsed.attrs,
      children: []
    };
    top().push(token);
    if (!VOID.has(parsed.name) && !parsed.selfClosed) stack.push(token);
  }
  function pushText(raw, span) {
    const parentTag = stack[stack.length - 1]?.tag;
    let text2 = decodeEntities(raw);
    if (!PRE_ISH.has(parentTag ?? "")) text2 = text2.trim();
    if (text2 === "") return;
    const last = top()[top().length - 1];
    if (last?.tag === "#text") {
      last.text = `${last.text ?? ""}${PRE_ISH.has(parentTag ?? "") ? "" : " "}${text2}`;
      return;
    }
    const textToken = {
      tag: "#text",
      attrs: [],
      children: [],
      text: text2
    };
    if (span !== void 0) textToken.span = span;
    top().push(textToken);
  }
  function decodeEntities(s) {
    let out = "";
    let j = 0;
    while (j < s.length) {
      if (s[j] === "&") {
        const ent = decodeEntityAt(s, j);
        if (ent) {
          out += ent.value;
          j = ent.end;
          continue;
        }
      }
      out += s[j] ?? "";
      j++;
    }
    return out;
  }
  return roots;
}
function findTagEnd(html2, from) {
  let i = from + 1;
  let quote = "";
  while (i < html2.length) {
    const ch = html2[i] ?? "";
    if (quote !== "") {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ">") return i;
    i++;
  }
  return -1;
}
function parseTagBody(raw) {
  const selfClosed = raw.endsWith("/");
  const body = selfClosed ? raw.slice(0, -1) : raw;
  const nameMatch = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(body);
  if (!nameMatch) return null;
  const name = (nameMatch[0] ?? "").toLowerCase();
  const rest = body.slice(name.length);
  const attrs = [];
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|[^\s"'>]+))?/g;
  let m;
  while ((m = attrRe.exec(rest)) !== null) {
    const an = (m[1] ?? "").toLowerCase();
    let av;
    if (m[2] !== void 0) {
      av = m[3] !== void 0 ? m[3] : m[4] !== void 0 ? m[4] : m[2];
      av = av.replace(/&(#?[a-zA-Z0-9]+);?/g, (whole, ent) => {
        const decoded = decodeEntityAt(`&${ent};`, 0);
        return decoded ? decoded.value : whole;
      });
    }
    if (av === "" && BOOLEAN_ATTRS.has(an)) av = void 0;
    if (an === "style" && av !== void 0) {
      const align2 = /text-align:\s*(center|left|right)/i.exec(av);
      if (align2) {
        attrs.push({
          name: "align",
          value: (align2[1] ?? "").toLowerCase()
        });
        continue;
      }
    }
    if (an === "align" && av !== void 0) {
      attrs.push({
        name: "align",
        value: av.toLowerCase()
      });
      continue;
    }
    attrs.push({
      name: an,
      value: av
    });
  }
  attrs.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return {
    name,
    attrs,
    selfClosed
  };
}
function astToTokens(node) {
  const tokens = normalizeHtml(renderHtml(node));
  const spans = [];
  collectSpans(node, spans);
  let k = 0;
  const attach = (tokensArr) => {
    for (const t of tokensArr) {
      if (t.tag !== "#text" && k < spans.length) {
        const sp = spans[k];
        if (sp !== void 0) t.span = sp;
        k++;
      }
      attach(t.children);
    }
  };
  attach(tokens);
  return tokens;
}
function collectSpans(node, out) {
  const s = node.span;
  const CONTAINERS = /* @__PURE__ */ new Set([
    "document",
    "paragraph",
    "heading",
    "blockquote",
    "list",
    "list-item",
    "table",
    "table-row",
    "table-cell",
    "link-reference-definition"
  ]);
  if (s?.start && s.end && !CONTAINERS.has(node.type)) out.push({
    start: s.start.offset,
    end: s.end.offset
  });
  for (const c of childNodes(node)) collectSpans(c, out);
}
function compare(md, engines, options) {
  const baseline = options?.baseline ?? commonmarkProfile;
  const trees = /* @__PURE__ */ new Map();
  const getTree = (e) => {
    const hit = trees.get(e.name);
    if (hit) return hit;
    const tree = e.tokens ? e.tokens(md) : normalizeHtml(e.render(md));
    trees.set(e.name, tree);
    return tree;
  };
  const baseTree = getTree(baseline);
  const divergences = [];
  for (const engine of engines) {
    if (engine.name === baseline.name) continue;
    const tree = getTree(engine);
    const diffs = [];
    diffTrees(baseTree, tree, "document", diffs);
    for (const d of diffs) {
      const div = {
        engines: [baseline.name, engine.name],
        path: d.path,
        description: d.description
      };
      if (d.spanTag !== void 0) div.span = d.spanTag;
      divergences.push(div);
    }
  }
  return {
    engineNames: engines.map((e) => e.name),
    divergences
  };
}
function tokenKey(t) {
  if (t.tag === "#text") return `#text ${JSON.stringify(t.text ?? "")}`;
  const attrs = t.attrs.map((a) => a.value === void 0 ? a.name : `${a.name}=${JSON.stringify(a.value)}`).join(" ");
  return `<${t.tag}${attrs ? " " + attrs : ""}>`;
}
function diffTrees(a, b, path, out) {
  const ops = align(a, b);
  for (const op of ops) if (op.kind === "same") diffTrees(op.a.children, op.b.children, `${path} > ${op.a.tag}`, out);
  else if (op.kind === "missing") out.push({
    path,
    description: `${baselineName} renders ${tokenKey(op.a)}; other engine does not`,
    spanTag: op.a.span
  });
  else out.push({
    path,
    description: `other engine renders ${tokenKey(op.b)}; ${baselineName} does not`,
    spanTag: op.b.span
  });
}
var baselineName = "baseline";
function align(a, b) {
  const ka = a.map(tokenKey);
  const kb = b.map(tokenKey);
  const n = ka.length;
  const m = kb.length;
  if (n * m > 4e6) return [...a.map((t) => ({
    kind: "missing",
    a: t
  })), ...b.map((t) => ({
    kind: "extra",
    b: t
  }))];
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  const at = (x, y) => dp[x]?.[y] ?? 0;
  for (let i2 = n - 1; i2 >= 0; i2--) for (let j2 = m - 1; j2 >= 0; j2--) {
    const row = dp[i2];
    if (row === void 0) continue;
    row[j2] = ka[i2] === kb[j2] ? at(i2 + 1, j2 + 1) + 1 : Math.max(at(i2 + 1, j2), at(i2, j2 + 1));
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) if (ka[i] === kb[j]) {
    const at2 = a[i];
    const bt = b[j];
    if (at2 && bt) ops.push({
      kind: "same",
      a: at2,
      b: bt
    });
    i++;
    j++;
  } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
    const at2 = a[i];
    if (at2) ops.push({
      kind: "missing",
      a: at2
    });
    i++;
  } else {
    const bt = b[j];
    if (bt) ops.push({
      kind: "extra",
      b: bt
    });
    j++;
  }
  while (i < n) {
    const at2 = a[i];
    if (at2) ops.push({
      kind: "missing",
      a: at2
    });
    i++;
  }
  while (j < m) {
    const bt = b[j];
    if (bt) ops.push({
      kind: "extra",
      b: bt
    });
    j++;
  }
  return ops;
}

// node_modules/nitpicky-md/dist/provenance.js
var CM = "https://spec.commonmark.org/0.31.2/";
var GFM = "https://github.github.com/gfm/";
var RULE_SPECS = {
  document: {
    section: "\xA73",
    title: "Blocks and inlines",
    url: `${CM}#blocks-and-inlines`
  },
  paragraph: {
    section: "\xA74.8",
    title: "Paragraphs",
    url: `${CM}#paragraphs`
  },
  "atx-heading": {
    section: "\xA74.2",
    title: "ATX headings",
    url: `${CM}#atx-headings`
  },
  "setext-heading": {
    section: "\xA74.3",
    title: "Setext headings",
    url: `${CM}#setext-headings`
  },
  "thematic-break": {
    section: "\xA74.1",
    title: "Thematic breaks",
    url: `${CM}#thematic-breaks`
  },
  "indented-code": {
    section: "\xA74.4",
    title: "Indented code blocks",
    url: `${CM}#indented-code-blocks`
  },
  "fenced-code": {
    section: "\xA74.5",
    title: "Fenced code blocks",
    url: `${CM}#fenced-code-blocks`
  },
  "html-block": {
    section: "\xA74.6",
    title: "HTML blocks",
    url: `${CM}#html-blocks`
  },
  blockquote: {
    section: "\xA75.1",
    title: "Block quotes",
    url: `${CM}#block-quotes`
  },
  list: {
    section: "\xA75.3",
    title: "Lists",
    url: `${CM}#lists`
  },
  "list-item": {
    section: "\xA75.2",
    title: "List items",
    url: `${CM}#list-items`
  },
  "link-reference-definition": {
    section: "\xA74.7",
    title: "Link reference definitions",
    url: `${CM}#link-reference-definitions`
  },
  table: {
    section: "GFM Tables",
    title: "Tables (extension)",
    url: `${GFM}#tables-extension-`
  },
  "table-row": {
    section: "GFM Tables",
    title: "Tables (extension)",
    url: `${GFM}#tables-extension-`
  },
  "table-cell": {
    section: "GFM Tables",
    title: "Tables (extension)",
    url: `${GFM}#tables-extension-`
  },
  text: {
    section: "\xA76",
    title: "Inlines",
    url: `${CM}#inlines`
  },
  escape: {
    section: "\xA72.4",
    title: "Backslash escapes",
    url: `${CM}#backslash-escapes`
  },
  entity: {
    section: "\xA72.5",
    title: "Entity and numeric character references",
    url: `${CM}#entity-and-numeric-character-references`
  },
  "code-span": {
    section: "\xA76.1",
    title: "Code spans",
    url: `${CM}#code-spans`
  },
  emphasis: {
    section: "\xA76.2",
    title: "Emphasis and strong emphasis",
    url: `${CM}#emphasis-and-strong-emphasis`
  },
  strong: {
    section: "\xA76.2",
    title: "Emphasis and strong emphasis",
    url: `${CM}#emphasis-and-strong-emphasis`
  },
  strikethrough: {
    section: "GFM Strikethrough",
    title: "Strikethrough (extension)",
    url: `${GFM}#strikethrough-extension-`
  },
  link: {
    section: "\xA76.3",
    title: "Links",
    url: `${CM}#links`
  },
  image: {
    section: "\xA76.4",
    title: "Images",
    url: `${CM}#images`
  },
  autolink: {
    section: "\xA76.5",
    title: "Autolinks",
    url: `${CM}#autolinks`
  },
  "raw-html": {
    section: "\xA76.6",
    title: "Raw HTML",
    url: `${CM}#raw-html`
  },
  "soft-break": {
    section: "\xA76.8",
    title: "Soft line breaks",
    url: `${CM}#soft-line-breaks`
  },
  "hard-break": {
    section: "\xA76.7",
    title: "Hard line breaks",
    url: `${CM}#hard-line-breaks`
  }
};
var REASON_NOTES = {
  "no-heading-marker": "no # characters start the line",
  "no-fence-marker": "no ``` or ~~~ starts the line",
  "no-start-condition": "none of the seven html block start conditions matched",
  "not-an-underline": "not a run of = or - followed only by whitespace",
  "no-marker": "no list marker here",
  "no-delimiter-row-match": "no delimiter row matched the header cell count",
  "no-matching-backtick-run": "no backtick run of the same length follows",
  "not-uri-or-email": "not a valid uri or email autolink",
  "invalid-tag-syntax": "not a valid html tag",
  "no-opener": "no matching opening delimiter found",
  "no-matching-tilde-run": "no matching ~~ run found",
  "no-destination-or-title": "the (...) part did not parse as destination + title",
  "reference-undefined": "no definition exists for that label",
  "empty-label": "the label is empty",
  "rule-of-three": "rule of three blocked the pairing (CommonMark \xA76.2)"
};
function reasonNote(reason) {
  if (!reason) return void 0;
  return REASON_NOTES[reason] ?? reason;
}

// node_modules/nitpicky-md/dist/explain.js
function resolvePosition(text2, pos) {
  if (typeof pos === "number") return pos;
  const lines = text2.split("\n");
  const line = lines[pos.line - 1] ?? "";
  let offset = 0;
  for (let i = 0; i < pos.line - 1; i++) offset += (lines[i] ?? "").length + 1;
  let units = 0;
  let cp = 0;
  while (cp < pos.column - 1 && units < line.length) {
    const c = line.codePointAt(units);
    if (c === void 0) break;
    units += c > 65535 ? 2 : 1;
    cp++;
  }
  return offset + units;
}
function explainAt(document, trace, offset, position) {
  const path = [];
  let current = document;
  path.push(current);
  for (; ; ) {
    let descended = false;
    for (const child of childNodes(current)) {
      const s = child.span;
      if (s.start.offset <= offset && offset < s.end.offset) {
        path.push(child);
        current = child;
        descended = true;
        break;
      }
    }
    if (!descended) break;
  }
  const node = path[path.length - 1] ?? document;
  const rule = node.rule ?? node.type;
  const spec = RULE_SPECS[rule];
  const spanStart = node.span.start.offset;
  const spanEnd = node.span.end.offset;
  const block = [...path].reverse().find((n) => n.type !== "text") ?? node;
  const blockStart = block.span.start.offset;
  const blockEnd = block.span.end.offset;
  const accepted = [];
  const rejected = [];
  for (const e of trace) {
    if (e.start === void 0) continue;
    if (e.verdict === "accepted") {
      if (e.construct === rule || e.start >= spanStart && e.start < spanEnd) accepted.push(e);
    } else if (e.start >= blockStart && e.start <= blockEnd) rejected.push(e);
  }
  const nodeIsInline = path.length > 1 && path[path.length - 2]?.type === "paragraph";
  rejected.sort((a, b) => {
    if (nodeIsInline) {
      const ai = a.phase === "inline" ? 0 : 1;
      const bi = b.phase === "inline" ? 0 : 1;
      if (ai !== bi) return ai - bi;
    }
    return Math.abs((a.start ?? 0) - offset) - Math.abs((b.start ?? 0) - offset);
  });
  return {
    position,
    path,
    rule,
    spec,
    accepted,
    rejected,
    summary: buildSummary(node, path, rejected, spec)
  };
}
function buildSummary(node, path, rejected, spec) {
  const parent = path[path.length - 2];
  const bits = [];
  const value = node.value;
  switch (node.type) {
    case "text":
      bits.push(parent?.type === "paragraph" || parent?.type === "heading" ? "plain text" : `plain text inside a ${parent?.type ?? "document"}`);
      break;
    case "emphasis":
    case "strong":
    case "strikethrough":
      bits.push(`${node.type} formatting`);
      break;
    case "code-span":
      bits.push("code span");
      break;
    case "link":
    case "image": {
      const v = node;
      bits.push(`${node.type} (${v.variant ?? "inline"} form)`);
      break;
    }
    case "autolink":
      bits.push("autolink");
      break;
    case "raw-html":
      bits.push("raw html passed through verbatim");
      break;
    case "escape":
      bits.push(`escaped character (renders literally as ${JSON.stringify(value ?? "")})`);
      break;
    case "entity":
      bits.push("character reference (decoded)");
      break;
    case "soft-break":
      bits.push("soft line break (renders as a newline)");
      break;
    case "hard-break":
      bits.push("hard line break (renders as <br />)");
      break;
    default:
      bits.push(node.type.replace(/-/g, " "));
  }
  if (spec) bits.push(`from ${spec.section} ${spec.title}`);
  const r = rejected.find((e) => e.reason !== void 0);
  if (r) {
    const note = reasonNote(r.reason);
    bits.push(`not ${r.construct}: ${note ?? r.reason ?? "it did not match"}`);
  }
  return bits.join("; ");
}
function formatExplanation(result) {
  const lines = [];
  const p = result.position;
  lines.push(`${p.line}:${p.column} (offset ${p.offset})`);
  lines.push(`  ${result.summary}`);
  if (result.path.length > 1) lines.push(`  path: ${result.path.map((n) => n.type).join(" > ")}`);
  if (result.spec) lines.push(`  rule: ${result.rule} (${result.spec.section}, ${result.spec.url})`);
  for (const e of result.rejected.slice(0, 5)) {
    const note = reasonNote(e.reason);
    const ref = e.spec !== void 0 ? ` (${e.spec})` : "";
    lines.push(`  tried ${e.construct}: rejected${note ? ` -- ${note}` : ""}${ref}`);
  }
  return lines.join("\n");
}

// node_modules/nitpicky-md/dist/normalize.js
function normalizeSource(src) {
  let text2 = src;
  if (text2.includes("\r")) text2 = text2.replace(/\r\n?/g, "\n");
  if (text2.includes("\0")) text2 = text2.replace(/\0/g, "\uFFFF");
  const lines = text2.split("\n");
  const lineStarts = [];
  let off = 0;
  for (const line of lines) {
    lineStarts.push(off);
    off += line.length + 1;
  }
  return {
    text: text2,
    lines,
    lineStarts,
    columnCache: /* @__PURE__ */ new Map()
  };
}
function columnsOf(doc, lineIdx) {
  const hit = doc.columnCache.get(lineIdx);
  if (hit) return hit;
  const line = doc.lines[lineIdx] ?? "";
  const cols = new Uint32Array(line.length + 1);
  let col = 1;
  for (let i = 0; i < line.length; ) {
    cols[i] = col;
    const cp = line.codePointAt(i);
    if (cp === void 0) break;
    i += cp > 65535 ? 2 : 1;
    col++;
  }
  cols[line.length] = col;
  doc.columnCache.set(lineIdx, cols);
  return cols;
}
function positionAt(doc, offset) {
  let lo = 0;
  let hi = doc.lineStarts.length - 1;
  while (lo < hi) {
    const mid = lo + hi + 1 >> 1;
    if ((doc.lineStarts[mid] ?? 0) <= offset) lo = mid;
    else hi = mid - 1;
  }
  const start = doc.lineStarts[lo] ?? 0;
  const line = doc.lines[lo] ?? "";
  const inLine = Math.min(offset - start, line.length);
  const col = columnsOf(doc, lo)[inLine] ?? 1;
  return {
    offset,
    line: lo + 1,
    column: col
  };
}

// node_modules/nitpicky-md/dist/unicode-tables.generated.js
var punctuationRanges = [
  [33, 47],
  [58, 64],
  [91, 96],
  [123, 126],
  [161, 169],
  [171, 172],
  [174, 177],
  [180, 180],
  [182, 184],
  [187, 187],
  [191, 191],
  [215, 215],
  [247, 247],
  [706, 709],
  [722, 735],
  [741, 747],
  [749, 749],
  [751, 767],
  [885, 885],
  [894, 894],
  [900, 901],
  [903, 903],
  [1014, 1014],
  [1154, 1154],
  [1370, 1375],
  [1417, 1418],
  [1421, 1423],
  [1470, 1470],
  [1472, 1472],
  [1475, 1475],
  [1478, 1478],
  [1523, 1524],
  [1542, 1551],
  [1563, 1563],
  [1565, 1567],
  [1642, 1645],
  [1748, 1748],
  [1758, 1758],
  [1769, 1769],
  [1789, 1790],
  [1792, 1805],
  [2038, 2041],
  [2046, 2047],
  [2096, 2110],
  [2142, 2142],
  [2184, 2184],
  [2404, 2405],
  [2416, 2416],
  [2546, 2547],
  [2554, 2555],
  [2557, 2557],
  [2678, 2678],
  [2800, 2801],
  [2928, 2928],
  [3059, 3066],
  [3191, 3191],
  [3199, 3199],
  [3204, 3204],
  [3407, 3407],
  [3449, 3449],
  [3572, 3572],
  [3647, 3647],
  [3663, 3663],
  [3674, 3675],
  [3841, 3863],
  [3866, 3871],
  [3892, 3892],
  [3894, 3894],
  [3896, 3896],
  [3898, 3901],
  [3973, 3973],
  [4030, 4037],
  [4039, 4044],
  [4046, 4058],
  [4170, 4175],
  [4254, 4255],
  [4347, 4347],
  [4960, 4968],
  [5008, 5017],
  [5120, 5120],
  [5741, 5742],
  [5787, 5788],
  [5867, 5869],
  [5941, 5942],
  [6100, 6102],
  [6104, 6107],
  [6144, 6154],
  [6464, 6464],
  [6468, 6469],
  [6622, 6655],
  [6686, 6687],
  [6816, 6822],
  [6824, 6829],
  [6990, 6991],
  [7002, 7018],
  [7028, 7039],
  [7164, 7167],
  [7227, 7231],
  [7294, 7295],
  [7360, 7367],
  [7379, 7379],
  [8125, 8125],
  [8127, 8129],
  [8141, 8143],
  [8157, 8159],
  [8173, 8175],
  [8189, 8190],
  [8208, 8231],
  [8240, 8286],
  [8314, 8318],
  [8330, 8334],
  [8352, 8385],
  [8448, 8449],
  [8451, 8454],
  [8456, 8457],
  [8468, 8468],
  [8470, 8472],
  [8478, 8483],
  [8485, 8485],
  [8487, 8487],
  [8489, 8489],
  [8494, 8494],
  [8506, 8507],
  [8512, 8516],
  [8522, 8525],
  [8527, 8527],
  [8586, 8587],
  [8592, 9257],
  [9280, 9290],
  [9372, 9449],
  [9472, 10101],
  [10132, 11123],
  [11126, 11263],
  [11493, 11498],
  [11513, 11516],
  [11518, 11519],
  [11632, 11632],
  [11776, 11822],
  [11824, 11869],
  [11904, 11929],
  [11931, 12019],
  [12032, 12245],
  [12272, 12287],
  [12289, 12292],
  [12296, 12320],
  [12336, 12336],
  [12342, 12343],
  [12349, 12351],
  [12443, 12444],
  [12448, 12448],
  [12539, 12539],
  [12688, 12689],
  [12694, 12703],
  [12736, 12773],
  [12783, 12783],
  [12800, 12830],
  [12842, 12871],
  [12880, 12880],
  [12896, 12927],
  [12938, 12976],
  [12992, 13311],
  [19904, 19967],
  [42128, 42182],
  [42238, 42239],
  [42509, 42511],
  [42611, 42611],
  [42622, 42622],
  [42738, 42743],
  [42752, 42774],
  [42784, 42785],
  [42889, 42890],
  [43048, 43051],
  [43062, 43065],
  [43124, 43127],
  [43214, 43215],
  [43256, 43258],
  [43260, 43260],
  [43310, 43311],
  [43359, 43359],
  [43457, 43469],
  [43486, 43487],
  [43612, 43615],
  [43639, 43641],
  [43742, 43743],
  [43760, 43761],
  [43867, 43867],
  [43882, 43883],
  [44011, 44011],
  [64297, 64297],
  [64434, 64466],
  [64830, 64847],
  [64912, 64913],
  [64968, 64975],
  [65020, 65023],
  [65040, 65049],
  [65072, 65106],
  [65108, 65126],
  [65128, 65131],
  [65281, 65295],
  [65306, 65312],
  [65339, 65344],
  [65371, 65381],
  [65504, 65510],
  [65512, 65518],
  [65532, 65533],
  [65792, 65794],
  [65847, 65855],
  [65913, 65929],
  [65932, 65934],
  [65936, 65948],
  [65952, 65952],
  [66e3, 66044],
  [66463, 66463],
  [66512, 66512],
  [66927, 66927],
  [67671, 67671],
  [67703, 67704],
  [67871, 67871],
  [67903, 67903],
  [68176, 68184],
  [68223, 68223],
  [68296, 68296],
  [68336, 68342],
  [68409, 68415],
  [68505, 68508],
  [68974, 68974],
  [69006, 69007],
  [69293, 69293],
  [69328, 69336],
  [69461, 69465],
  [69510, 69513],
  [69703, 69709],
  [69819, 69820],
  [69822, 69825],
  [69952, 69955],
  [70004, 70005],
  [70085, 70088],
  [70093, 70093],
  [70107, 70107],
  [70109, 70111],
  [70200, 70205],
  [70313, 70313],
  [70612, 70613],
  [70615, 70616],
  [70731, 70735],
  [70746, 70747],
  [70749, 70749],
  [70854, 70854],
  [71105, 71127],
  [71233, 71235],
  [71264, 71276],
  [71353, 71353],
  [71484, 71487],
  [71739, 71739],
  [72004, 72006],
  [72162, 72162],
  [72255, 72262],
  [72346, 72348],
  [72350, 72354],
  [72448, 72457],
  [72673, 72673],
  [72769, 72773],
  [72816, 72817],
  [73463, 73464],
  [73539, 73551],
  [73685, 73713],
  [73727, 73727],
  [74864, 74868],
  [77809, 77810],
  [92782, 92783],
  [92917, 92917],
  [92983, 92991],
  [92996, 92997],
  [93549, 93551],
  [93847, 93850],
  [94178, 94178],
  [113820, 113820],
  [113823, 113823],
  [117760, 117999],
  [118010, 118012],
  [118016, 118451],
  [118458, 118480],
  [118496, 118512],
  [118608, 118723],
  [118784, 119029],
  [119040, 119078],
  [119081, 119140],
  [119146, 119148],
  [119171, 119172],
  [119180, 119209],
  [119214, 119274],
  [119296, 119361],
  [119365, 119365],
  [119552, 119638],
  [120513, 120513],
  [120539, 120539],
  [120571, 120571],
  [120597, 120597],
  [120629, 120629],
  [120655, 120655],
  [120687, 120687],
  [120713, 120713],
  [120745, 120745],
  [120771, 120771],
  [120832, 121343],
  [121399, 121402],
  [121453, 121460],
  [121462, 121475],
  [121477, 121483],
  [123215, 123215],
  [123647, 123647],
  [124415, 124415],
  [125278, 125279],
  [126124, 126124],
  [126128, 126128],
  [126254, 126254],
  [126704, 126705],
  [126976, 127019],
  [127024, 127123],
  [127136, 127150],
  [127153, 127167],
  [127169, 127183],
  [127185, 127221],
  [127245, 127405],
  [127462, 127490],
  [127504, 127547],
  [127552, 127560],
  [127568, 127569],
  [127584, 127589],
  [127744, 128728],
  [128732, 128748],
  [128752, 128764],
  [128768, 128985],
  [128992, 129003],
  [129008, 129008],
  [129024, 129035],
  [129040, 129095],
  [129104, 129113],
  [129120, 129159],
  [129168, 129197],
  [129200, 129211],
  [129216, 129217],
  [129232, 129240],
  [129280, 129623],
  [129632, 129645],
  [129648, 129660],
  [129664, 129674],
  [129678, 129734],
  [129736, 129736],
  [129741, 129756],
  [129759, 129770],
  [129775, 129784],
  [129792, 129938],
  [129940, 130031],
  [130042, 130042]
];
var spaceSeparatorRanges = [
  [32, 32],
  [160, 160],
  [5760, 5760],
  [8192, 8202],
  [8239, 8239],
  [8287, 8287],
  [12288, 12288]
];

// node_modules/nitpicky-md/dist/case-folds.generated.js
var caseFoldOverrides = [
  [181, "\u03BC"],
  [223, "ss"],
  [329, "\u02BCn"],
  [383, "s"],
  [496, "j\u030C"],
  [837, "\u03B9"],
  [912, "\u03B9\u0308\u0301"],
  [944, "\u03C5\u0308\u0301"],
  [962, "\u03C3"],
  [976, "\u03B2"],
  [977, "\u03B8"],
  [981, "\u03C6"],
  [982, "\u03C0"],
  [1008, "\u03BA"],
  [1009, "\u03C1"],
  [1013, "\u03B5"],
  [1415, "\u0565\u0582"],
  [5112, "\u13F0"],
  [5113, "\u13F1"],
  [5114, "\u13F2"],
  [5115, "\u13F3"],
  [5116, "\u13F4"],
  [5117, "\u13F5"],
  [7296, "\u0432"],
  [7297, "\u0434"],
  [7298, "\u043E"],
  [7299, "\u0441"],
  [7300, "\u0442"],
  [7301, "\u0442"],
  [7302, "\u044A"],
  [7303, "\u0463"],
  [7304, "\uA64B"],
  [7830, "h\u0331"],
  [7831, "t\u0308"],
  [7832, "w\u030A"],
  [7833, "y\u030A"],
  [7834, "a\u02BE"],
  [7835, "\u1E61"],
  [7838, "ss"],
  [8016, "\u03C5\u0313"],
  [8018, "\u03C5\u0313\u0300"],
  [8020, "\u03C5\u0313\u0301"],
  [8022, "\u03C5\u0313\u0342"],
  [8064, "\u1F00\u03B9"],
  [8065, "\u1F01\u03B9"],
  [8066, "\u1F02\u03B9"],
  [8067, "\u1F03\u03B9"],
  [8068, "\u1F04\u03B9"],
  [8069, "\u1F05\u03B9"],
  [8070, "\u1F06\u03B9"],
  [8071, "\u1F07\u03B9"],
  [8072, "\u1F00\u03B9"],
  [8073, "\u1F01\u03B9"],
  [8074, "\u1F02\u03B9"],
  [8075, "\u1F03\u03B9"],
  [8076, "\u1F04\u03B9"],
  [8077, "\u1F05\u03B9"],
  [8078, "\u1F06\u03B9"],
  [8079, "\u1F07\u03B9"],
  [8080, "\u1F20\u03B9"],
  [8081, "\u1F21\u03B9"],
  [8082, "\u1F22\u03B9"],
  [8083, "\u1F23\u03B9"],
  [8084, "\u1F24\u03B9"],
  [8085, "\u1F25\u03B9"],
  [8086, "\u1F26\u03B9"],
  [8087, "\u1F27\u03B9"],
  [8088, "\u1F20\u03B9"],
  [8089, "\u1F21\u03B9"],
  [8090, "\u1F22\u03B9"],
  [8091, "\u1F23\u03B9"],
  [8092, "\u1F24\u03B9"],
  [8093, "\u1F25\u03B9"],
  [8094, "\u1F26\u03B9"],
  [8095, "\u1F27\u03B9"],
  [8096, "\u1F60\u03B9"],
  [8097, "\u1F61\u03B9"],
  [8098, "\u1F62\u03B9"],
  [8099, "\u1F63\u03B9"],
  [8100, "\u1F64\u03B9"],
  [8101, "\u1F65\u03B9"],
  [8102, "\u1F66\u03B9"],
  [8103, "\u1F67\u03B9"],
  [8104, "\u1F60\u03B9"],
  [8105, "\u1F61\u03B9"],
  [8106, "\u1F62\u03B9"],
  [8107, "\u1F63\u03B9"],
  [8108, "\u1F64\u03B9"],
  [8109, "\u1F65\u03B9"],
  [8110, "\u1F66\u03B9"],
  [8111, "\u1F67\u03B9"],
  [8114, "\u1F70\u03B9"],
  [8115, "\u03B1\u03B9"],
  [8116, "\u03AC\u03B9"],
  [8118, "\u03B1\u0342"],
  [8119, "\u03B1\u0342\u03B9"],
  [8124, "\u03B1\u03B9"],
  [8126, "\u03B9"],
  [8130, "\u1F74\u03B9"],
  [8131, "\u03B7\u03B9"],
  [8132, "\u03AE\u03B9"],
  [8134, "\u03B7\u0342"],
  [8135, "\u03B7\u0342\u03B9"],
  [8140, "\u03B7\u03B9"],
  [8146, "\u03B9\u0308\u0300"],
  [8147, "\u03B9\u0308\u0301"],
  [8150, "\u03B9\u0342"],
  [8151, "\u03B9\u0308\u0342"],
  [8162, "\u03C5\u0308\u0300"],
  [8163, "\u03C5\u0308\u0301"],
  [8164, "\u03C1\u0313"],
  [8166, "\u03C5\u0342"],
  [8167, "\u03C5\u0308\u0342"],
  [8178, "\u1F7C\u03B9"],
  [8179, "\u03C9\u03B9"],
  [8180, "\u03CE\u03B9"],
  [8182, "\u03C9\u0342"],
  [8183, "\u03C9\u0342\u03B9"],
  [8188, "\u03C9\u03B9"],
  [42973, "\u0277"],
  [42978, "\u027C"],
  [43884, "\uAB4B"],
  [43885, "\uAB4C"],
  [43888, "\u13A0"],
  [43889, "\u13A1"],
  [43890, "\u13A2"],
  [43891, "\u13A3"],
  [43892, "\u13A4"],
  [43893, "\u13A5"],
  [43894, "\u13A6"],
  [43895, "\u13A7"],
  [43896, "\u13A8"],
  [43897, "\u13A9"],
  [43898, "\u13AA"],
  [43899, "\u13AB"],
  [43900, "\u13AC"],
  [43901, "\u13AD"],
  [43902, "\u13AE"],
  [43903, "\u13AF"],
  [43904, "\u13B0"],
  [43905, "\u13B1"],
  [43906, "\u13B2"],
  [43907, "\u13B3"],
  [43908, "\u13B4"],
  [43909, "\u13B5"],
  [43910, "\u13B6"],
  [43911, "\u13B7"],
  [43912, "\u13B8"],
  [43913, "\u13B9"],
  [43914, "\u13BA"],
  [43915, "\u13BB"],
  [43916, "\u13BC"],
  [43917, "\u13BD"],
  [43918, "\u13BE"],
  [43919, "\u13BF"],
  [43920, "\u13C0"],
  [43921, "\u13C1"],
  [43922, "\u13C2"],
  [43923, "\u13C3"],
  [43924, "\u13C4"],
  [43925, "\u13C5"],
  [43926, "\u13C6"],
  [43927, "\u13C7"],
  [43928, "\u13C8"],
  [43929, "\u13C9"],
  [43930, "\u13CA"],
  [43931, "\u13CB"],
  [43932, "\u13CC"],
  [43933, "\u13CD"],
  [43934, "\u13CE"],
  [43935, "\u13CF"],
  [43936, "\u13D0"],
  [43937, "\u13D1"],
  [43938, "\u13D2"],
  [43939, "\u13D3"],
  [43940, "\u13D4"],
  [43941, "\u13D5"],
  [43942, "\u13D6"],
  [43943, "\u13D7"],
  [43944, "\u13D8"],
  [43945, "\u13D9"],
  [43946, "\u13DA"],
  [43947, "\u13DB"],
  [43948, "\u13DC"],
  [43949, "\u13DD"],
  [43950, "\u13DE"],
  [43951, "\u13DF"],
  [43952, "\u13E0"],
  [43953, "\u13E1"],
  [43954, "\u13E2"],
  [43955, "\u13E3"],
  [43956, "\u13E4"],
  [43957, "\u13E5"],
  [43958, "\u13E6"],
  [43959, "\u13E7"],
  [43960, "\u13E8"],
  [43961, "\u13E9"],
  [43962, "\u13EA"],
  [43963, "\u13EB"],
  [43964, "\u13EC"],
  [43965, "\u13ED"],
  [43966, "\u13EE"],
  [43967, "\u13EF"],
  [64256, "ff"],
  [64257, "fi"],
  [64258, "fl"],
  [64259, "ffi"],
  [64260, "ffl"],
  [64261, "st"],
  [64262, "st"],
  [64275, "\u0574\u0576"],
  [64276, "\u0574\u0565"],
  [64277, "\u0574\u056B"],
  [64278, "\u057E\u0576"],
  [64279, "\u0574\u056D"],
  [122688, "\u{1DF41}"],
  [122696, "\u{1DF49}"],
  [122698, "\u{1DF4B}"],
  [122701, "\u{1DF4E}"],
  [122705, "\u{1DF52}"],
  [122728, "\u{1DF69}"],
  [122730, "\u{1DF6B}"],
  [122732, "\u{1DF6D}"],
  [122734, "\u{1DF6F}"],
  [122738, "\u{1DF73}"],
  [122740, "\u{1DF75}"],
  [122742, "\u{1DF77}"],
  [122744, "\u{1DF79}"],
  [122746, "\u{1DF7B}"],
  [122748, "\u{1DF7D}"],
  [122750, "\u{1DF7F}"],
  [122773, "ss"]
];

// node_modules/nitpicky-md/dist/unicode.js
var ASCII_WS = /* @__PURE__ */ new Set([
  9,
  10,
  12,
  13
]);
function inRanges(ranges, cp) {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = lo + hi >> 1;
    const r = ranges[mid];
    if (r === void 0) return false;
    if (cp < r[0]) hi = mid - 1;
    else if (cp > r[1]) lo = mid + 1;
    else return true;
  }
  return false;
}
function codePointAt(text2, i) {
  return text2.codePointAt(i) ?? -1;
}
function isUnicodeWhitespaceCp(cp) {
  return ASCII_WS.has(cp) || inRanges(spaceSeparatorRanges, cp);
}
function isUnicodePunctuationCp(cp) {
  return inRanges(punctuationRanges, cp);
}
function isAsciiPunctuation(ch) {
  const c = ch.charCodeAt(0);
  return c >= 33 && c <= 47 || c >= 58 && c <= 64 || c >= 91 && c <= 96 || c >= 123 && c <= 126;
}
function isAsciiLetter(ch) {
  const c = ch.charCodeAt(0);
  return c >= 97 && c <= 122 || c >= 65 && c <= 90;
}
function isDigit(ch) {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}
function foldCase(cp) {
  if (cp < 128) {
    const ch = String.fromCharCode(cp);
    return ch >= "A" && ch <= "Z" ? ch.toLowerCase() : ch;
  }
  let lo = 0;
  let hi = caseFoldOverrides.length - 1;
  while (lo <= hi) {
    const mid = lo + hi >> 1;
    const entry = caseFoldOverrides[mid];
    if (!entry) break;
    if (cp < entry[0]) hi = mid - 1;
    else if (cp > entry[0]) lo = mid + 1;
    else return entry[1] ?? "";
  }
  return String.fromCodePoint(cp).toLowerCase();
}

// node_modules/nitpicky-md/dist/inline/raw-html.js
var isTagNameChar = (ch) => isAsciiLetter(ch) || isDigit(ch) || ch === "-";
var isAttrNameChar = (ch) => isAsciiLetter(ch) || isDigit(ch) || ch === "_" || ch === ":" || ch === "." || ch === "-";
var GapScanner = class {
  text;
  i;
  newlines = 0;
  ok = true;
  constructor(text2, i) {
    this.text = text2;
    this.i = i;
  }
  /** consume [ \t\n]* ; returns false if it would exceed one newline */
  scan() {
    for (; this.i < this.text.length; ) {
      const ch = this.text[this.i];
      if (ch === " " || ch === "	") this.i++;
      else if (ch === "\n") {
        if (this.newlines >= 1) return this.fail();
        this.newlines++;
        this.i++;
      } else break;
    }
    return this.i;
  }
  fail() {
    this.ok = false;
    return this.i;
  }
};
function scanTagName(text2, i) {
  if (i >= text2.length || !isAsciiLetter(text2[i] ?? "")) return -1;
  i++;
  while (i < text2.length && isTagNameChar(text2[i] ?? "")) i++;
  return i;
}
function scanOpenTag(text2, start) {
  let i = scanTagName(text2, start + 1);
  if (i === -1) return -1;
  for (; ; ) {
    const gap = new GapScanner(text2, i);
    const j = gap.scan();
    if (!gap.ok) return -1;
    if (text2[j] === ">") return j + 1;
    if (text2[j] === "/") {
      if (text2[j + 1] === ">") return j + 2;
      return -1;
    }
    if (j === i) return -1;
    const nch = text2[j] ?? "";
    if (!(isAsciiLetter(nch) || nch === "_" || nch === ":")) return -1;
    let k = j + 1;
    while (k < text2.length && isAttrNameChar(text2[k] ?? "")) k++;
    i = k;
    const gap2 = new GapScanner(text2, i);
    const m = gap2.scan();
    if (!gap2.ok) return -1;
    if (text2[m] === "=") {
      const gap3 = new GapScanner(text2, m + 1);
      const v = gap3.scan();
      if (!gap3.ok) return -1;
      const q = text2[v] ?? "";
      if (q === '"' || q === "'") {
        const close = text2.indexOf(q, v + 1);
        if (close === -1) return -1;
        i = close + 1;
      } else {
        let u = v;
        let ok = false;
        while (u < text2.length) {
          const c = text2[u] ?? "";
          if (c === " " || c === "	" || c === "\n" || c === '"' || c === "'" || c === "=" || c === "<" || c === ">" || c === "`") break;
          ok = true;
          u++;
        }
        if (!ok) return -1;
        i = u;
      }
    }
  }
}
function scanClosingTag(text2, start) {
  if (text2[start + 1] !== "/") return -1;
  const i = scanTagName(text2, start + 2);
  if (i === -1) return -1;
  const gap = new GapScanner(text2, i);
  const j = gap.scan();
  if (!gap.ok || text2[j] !== ">") return -1;
  return j + 1;
}
function scanHtmlTag(text2, start) {
  const ch = text2[start + 1];
  if (ch === "/") return scanClosingTag(text2, start);
  if (ch === "?" || ch === "!") {
    if (text2.startsWith("<!--", start)) {
      if (text2.startsWith("<!-->", start)) return start + 5;
      if (text2.startsWith("<!--->", start)) return start + 6;
      const close2 = text2.indexOf("-->", start + 4);
      return close2 === -1 ? -1 : close2 + 3;
    }
    if (text2.startsWith("<![CDATA[", start)) {
      const close2 = text2.indexOf("]]>", start + 9);
      return close2 === -1 ? -1 : close2 + 3;
    }
    if (ch === "!") {
      if (text2.length > start + 2 && isAsciiLetter(text2[start + 2] ?? "")) {
        const close2 = text2.indexOf(">", start + 2);
        return close2 === -1 ? -1 : close2 + 1;
      }
      return -1;
    }
    const close = text2.indexOf("?>", start + 2);
    return close === -1 ? -1 : close + 2;
  }
  if (ch !== void 0 && isAsciiLetter(ch)) return scanOpenTag(text2, start);
  return -1;
}

// node_modules/nitpicky-md/dist/block/html-blocks.js
var TYPE1 = /^<(?:pre|script|style|textarea)(?=[ \t>]|$)/i;
var TYPE2 = /^<!--/;
var TYPE3 = /^<\?/;
var TYPE4 = /^<![A-Za-z]/;
var TYPE5 = /^<!\[CDATA\[/;
var TYPE6 = /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h1|h2|h3|h4|h5|h6|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[ \t>]|\/>|$)/i;
function htmlBlockStart(line, ns, canInterruptParagraph) {
  const rest = line.slice(ns);
  if (TYPE1.test(rest)) return 1;
  if (TYPE2.test(rest)) return 2;
  if (TYPE3.test(rest)) return 3;
  if (TYPE4.test(rest)) return 4;
  if (TYPE5.test(rest)) return 5;
  if (TYPE6.test(rest)) return 6;
  if (!canInterruptParagraph && rest.startsWith("<")) {
    const end = scanHtmlTag(rest, 0);
    if (end !== -1 && /^[ \t]*$/.test(rest.slice(end))) {
      if (rest.startsWith("</")) return 7;
      const lower = /^<\/?([A-Za-z][A-Za-z0-9-]*)/.exec(rest)?.[1]?.toLowerCase() ?? "";
      if (lower !== "pre" && lower !== "script" && lower !== "style" && lower !== "textarea") return 7;
    }
  }
  return null;
}
function htmlBlockEnd(type, content) {
  switch (type) {
    case 1:
      return /<\/(?:pre|script|style|textarea)>/i.test(content);
    case 2:
      return content.includes("-->");
    case 3:
      return content.includes("?>");
    case 4:
      return content.includes(">");
    case 5:
      return content.includes("]]>");
    case 6:
    case 7:
      return false;
  }
}

// node_modules/nitpicky-md/dist/block/starts.js
function scanAtxHeading(line, ns) {
  let hashes = 0;
  let i = ns;
  while (line[i] === "#") {
    hashes++;
    i++;
  }
  if (hashes < 1 || hashes > 6) return null;
  const after = line[i];
  if (after !== void 0 && after !== " " && after !== "	") return null;
  let start = i;
  while (start < line.length && (line[start] === " " || line[start] === "	")) start++;
  let end = line.length;
  while (end > start && (line[end - 1] === " " || line[end - 1] === "	")) end--;
  let cs = end;
  while (cs > start && line[cs - 1] === "#") cs--;
  if (cs < end) {
    if (cs === start || line[cs - 1] === " " || line[cs - 1] === "	") {
      end = cs;
      while (end > start && (line[end - 1] === " " || line[end - 1] === "	")) end--;
    }
  }
  return {
    depth: hashes,
    contentOffset: start,
    contentEnd: end
  };
}
function scanSetextUnderline(line, ns) {
  const ch = line[ns];
  if (ch !== "=" && ch !== "-") return null;
  let i = ns;
  while (line[i] === ch) i++;
  let j = i;
  while (j < line.length && (line[j] === " " || line[j] === "	")) j++;
  if (j !== line.length) return null;
  return ch === "=" ? 1 : 2;
}
function scanThematicBreak(line, ns) {
  const ch = line[ns];
  if (ch !== "-" && ch !== "_" && ch !== "*") return null;
  let count = 0;
  for (let i = ns; i < line.length; i++) {
    const c = line[i];
    if (c === ch) count++;
    else if (c !== " " && c !== "	") return false;
  }
  return count >= 3;
}
function scanFence(line, ns, column) {
  const ch = line[ns];
  if (ch !== "`" && ch !== "~") return null;
  let len = 0;
  let i = ns;
  while (line[i] === ch) {
    len++;
    i++;
  }
  if (len < 3) return null;
  const info = line.slice(i);
  if (ch === "`" && info.includes("`")) return null;
  return {
    char: ch,
    length: len,
    column,
    info
  };
}
function scanListMarker(line, ns, column, canInterruptParagraph, nearMiss) {
  const ch = line[ns] ?? "";
  let ordered = false;
  let start = 0;
  let bullet = "-";
  let delimiter = ".";
  let afterMarker;
  if (ch === "-" || ch === "+" || ch === "*") {
    bullet = ch;
    afterMarker = ns + 1;
  } else if (isDigit(ch)) {
    let i2 = ns;
    let digits = 0;
    while (i2 < line.length && isDigit(line[i2] ?? "")) {
      start = start * 10 + (line.charCodeAt(i2) - 48);
      digits++;
      i2++;
    }
    if (digits > 9) return null;
    const d = line[i2] ?? "";
    if (d !== "." && d !== ")") return null;
    ordered = true;
    delimiter = d;
    afterMarker = i2 + 1;
  } else return null;
  let i = afterMarker;
  let col = column + (afterMarker - ns);
  let spaces = 0;
  while (i < line.length) {
    const c = line[i] ?? "";
    if (c === " ") {
      spaces++;
      col++;
      i++;
    } else if (c === "	") {
      const width = 4 - col % 4;
      spaces += width;
      col += width;
      i++;
    } else break;
  }
  const blank = i >= line.length;
  if (!blank && spaces === 0) return null;
  let contentCol;
  if (blank || spaces > 4) contentCol = column + (afterMarker - ns) + 1;
  else contentCol = col;
  if (canInterruptParagraph) {
    if (blank) return null;
    if (ordered && start !== 1) {
      nearMiss({
        code: "list-interrupt-needs-start-1",
        offset: ns
      });
      return null;
    }
  }
  return {
    ordered,
    start,
    bullet,
    delimiter,
    afterMarkerCol: column + (afterMarker - ns),
    contentCol,
    blankAfter: blank
  };
}

// node_modules/nitpicky-md/dist/inline/links.js
function unescape(s) {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "\\" && i + 1 < s.length && isAsciiPunctuation(s[i + 1] ?? "")) {
      out += s[i + 1];
      i += 2;
    } else if (ch === "&") {
      const ent = decodeEntityAt(s, i);
      if (ent) {
        out += ent.value;
        i = ent.end;
      } else {
        out += ch;
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}
function scanLinkDestination(s, i) {
  if (s[i] === "<") {
    let j2 = i + 1;
    let raw2 = "";
    while (j2 < s.length) {
      const ch = s[j2] ?? "";
      if (ch === ">") return {
        value: unescape(raw2),
        end: j2 + 1,
        raw: s.slice(i, j2 + 1)
      };
      if (ch === "\n" || ch === "<") return null;
      if (ch === "\\" && j2 + 1 < s.length && isAsciiPunctuation(s[j2 + 1] ?? "")) {
        raw2 += s.slice(j2, j2 + 2);
        j2 += 2;
        continue;
      }
      raw2 += ch;
      j2++;
    }
    return null;
  }
  let j = i;
  let depth = 0;
  let raw = "";
  while (j < s.length) {
    const ch = s[j] ?? "";
    const cp = codePointAt(s, j);
    if (ch === "\\" && j + 1 < s.length && isAsciiPunctuation(s[j + 1] ?? "")) {
      raw += s.slice(j, j + 2);
      j += 2;
      continue;
    }
    if (ch === "(") {
      depth++;
      raw += ch;
      j++;
      continue;
    }
    if (ch === ")") {
      if (depth === 0) break;
      depth--;
      raw += ch;
      j++;
      continue;
    }
    if (cp <= 32 || cp === 127) break;
    raw += ch;
    j++;
  }
  if (j === i) return null;
  return {
    value: unescape(raw),
    end: j,
    raw
  };
}
function scanLinkTitle(s, i) {
  const open = s[i];
  if (open !== '"' && open !== "'" && open !== "(") return null;
  const close = open === "(" ? ")" : open;
  let j = i + 1;
  let raw = "";
  while (j < s.length) {
    const ch = s[j] ?? "";
    if (ch === close) return {
      value: unescape(raw),
      end: j + 1,
      raw: s.slice(i, j + 1)
    };
    if (ch === "\\" && j + 1 < s.length && isAsciiPunctuation(s[j + 1] ?? "")) {
      raw += s.slice(j, j + 2);
      j += 2;
      continue;
    }
    raw += ch;
    j++;
  }
  return null;
}
function scanLinkLabel(s, i) {
  if (s[i] !== "[") return null;
  let j = i + 1;
  while (j < s.length) {
    const ch = s[j] ?? "";
    if (ch === "\\") {
      j += 2;
      continue;
    }
    if (ch === "[") return null;
    if (ch === "]") {
      const raw = s.slice(i + 1, j);
      if (raw.length === 0 || raw.length > 999) return null;
      return {
        raw,
        end: j + 1
      };
    }
    j++;
  }
  return null;
}
function normalizeLabel(raw) {
  let out = "";
  let pendingSpace = false;
  let started = false;
  let i = 0;
  while (i < raw.length) {
    const cp = codePointAt(raw, i);
    const w = cp > 65535 ? 2 : 1;
    if (isUnicodeWhitespaceCp(cp)) {
      if (started) pendingSpace = true;
      i += w;
      continue;
    }
    if (pendingSpace) {
      out += " ";
      pendingSpace = false;
    }
    started = true;
    out += String.fromCodePoint(cp);
    i += w;
  }
  let folded = "";
  for (let k = 0; k < out.length; ) {
    const cp = codePointAt(out, k);
    folded += foldCase(cp);
    k += cp > 65535 ? 2 : 1;
  }
  return folded;
}

// node_modules/nitpicky-md/dist/block/parser.js
var CODE_INDENT = 4;
var BlockPhase = class {
  doc;
  root;
  stack = [];
  refMap = /* @__PURE__ */ new Map();
  nearMisses = [];
  line = "";
  lineNo = 0;
  lineStart = 0;
  offset = 0;
  column = 0;
  partialTab = false;
  blank = false;
  indent = 0;
  nextNonspace = 0;
  nextNonspaceColumn = 0;
  /** shared end-of-line position object so ancestor end updates stay cheap */
  lineEndPos = null;
  /** a container prefix or closing fence was consumed this line */
  lineHadMarker = false;
  /** near-miss sink; created once so trace-off allocates nothing per line */
  noteNearMiss = (nm) => {
    this.nearMisses.push(nm);
  };
  /** record a construct attempt; free when not tracing */
  tried(construct2, accepted, reason, spec) {
    if (!this.trace) return;
    const event = {
      construct: construct2,
      phase: "block",
      verdict: accepted ? "accepted" : "rejected",
      start: this.lineStart + this.nextNonspace
    };
    if (reason !== void 0) event.reason = reason;
    if (spec !== void 0) event.spec = spec;
    this.trace.push(event);
  }
  trace;
  gfm;
  constructor(doc, gfm, trace) {
    this.doc = doc;
    this.gfm = gfm;
    this.trace = trace;
    this.root = this.draft("document", "document", 0);
    this.stack.push(this.root);
  }
  run() {
    const lastIdx = this.doc.lines.length - 1;
    for (let i = 0; i < this.doc.lines.length; i++) {
      if (i === lastIdx && (this.doc.lines[i] ?? "") === "" && this.doc.text.endsWith("\n")) break;
      this.incorporate(i);
    }
    this.closeTo(0);
    this.root.span.end = positionAt(this.doc, this.doc.text.length);
    return {
      root: this.root,
      refMap: this.refMap,
      nearMisses: this.nearMisses
    };
  }
  findNextNonspace() {
    let i = this.offset;
    let cols = 0;
    while (i < this.line.length) {
      const ch = this.line[i] ?? "";
      if (ch === " ") {
        cols++;
        i++;
      } else if (ch === "	") {
        cols += 4 - (this.column + cols) % 4;
        i++;
      } else break;
    }
    this.blank = i >= this.line.length;
    this.nextNonspace = i;
    this.nextNonspaceColumn = this.column + cols;
    this.indent = this.nextNonspaceColumn - this.column;
  }
  /** advance exactly to `target` column, splitting a tab when it straddles */
  advanceToColumn(target) {
    while (this.column < target && this.offset < this.line.length) if ((this.line[this.offset] ?? "") === "	") {
      const nextStop = this.column + (4 - this.column % 4);
      if (nextStop <= target) {
        this.column = nextStop;
        this.offset++;
      } else {
        this.partialTab = true;
        this.column = target;
        return;
      }
    } else {
      this.column++;
      this.offset++;
    }
    if (this.column > target) this.column = target;
  }
  /** rest of the line; a split tab materializes its remainder as spaces */
  restOfLine() {
    if (this.partialTab && this.line[this.offset] === "	") {
      const remainder = 4 - this.column % 4;
      this.partialTab = false;
      return {
        text: " ".repeat(remainder) + this.line.slice(this.offset + 1),
        offset: this.offset
      };
    }
    this.partialTab = false;
    return {
      text: this.line.slice(this.offset),
      offset: this.offset
    };
  }
  at(i) {
    return this.line[i] ?? "";
  }
  draft(type, rule, offsetInLine) {
    const pos = positionAt(this.doc, this.lineStart + Math.min(offsetInLine, this.line.length));
    return {
      type,
      rule,
      span: {
        start: pos,
        end: pos
      },
      children: [],
      lastLineBlank: false,
      lastLineChecked: false,
      startLine: this.lineNo
    };
  }
  top() {
    const t = this.stack[this.stack.length - 1];
    if (!t) throw new Error("block stack underflow");
    return t;
  }
  /** pop the top block and finalize it (bare pops lose code/html content) */
  closeTop() {
    const d = this.stack.pop();
    if (d) this.finalize(d, this.top());
  }
  closeTo(idx) {
    while (this.stack.length > idx + 1) {
      const d = this.stack.pop();
      if (!d) break;
      this.finalize(d, this.stack[this.stack.length - 1]);
    }
  }
  canContain(d, child) {
    switch (d.type) {
      case "document":
      case "blockquote":
      case "list-item":
        return child !== "list-item";
      case "list":
        return child === "list-item";
      default:
        return false;
    }
  }
  /** attach `d` under the nearest open block that can contain it */
  attach(d) {
    while (!this.canContain(this.top(), d.type)) {
      const closed = this.stack.pop();
      if (!closed) throw new Error("attach: stack emptied");
      this.finalize(closed, this.top());
    }
    this.top().children.push(d);
    this.stack.push(d);
  }
  endPos() {
    if (!this.lineEndPos) this.lineEndPos = positionAt(this.doc, this.lineStart + this.line.length);
    return this.lineEndPos;
  }
  setEnd(d) {
    if (d.span.end.offset < this.endPos().offset) d.span.end = this.endPos();
  }
  extendAncestors() {
    for (const d of this.stack) this.setEnd(d);
  }
  incorporate(lineIdx) {
    this.line = this.doc.lines[lineIdx] ?? "";
    this.lineNo = lineIdx + 1;
    this.lineStart = this.doc.lineStarts[lineIdx] ?? 0;
    this.offset = 0;
    this.column = 0;
    this.partialTab = false;
    this.lineEndPos = null;
    this.findNextNonspace();
    let matched = 0;
    this.lineHadMarker = false;
    for (let i = 1; i < this.stack.length; i++) {
      const d2 = this.stack[i];
      if (!d2 || !this.checkContinue(d2)) break;
      matched = i;
      this.findNextNonspace();
    }
    const allMatched = matched === this.stack.length - 1;
    const tip = this.top();
    if (allMatched) {
      if (tip.type === "code-block" && tip.fenceChar !== void 0) {
        this.fencedLine(tip);
        return;
      }
      if (tip.type === "code-block") {
        const rest2 = this.restOfLine();
        this.pushLine(tip, rest2);
        this.setEnd(tip);
        this.extendAncestors();
        return;
      }
      if (tip.type === "html-block") {
        if (this.blank && (tip.htmlType === 6 || tip.htmlType === 7)) {
          this.closeTop();
          return;
        }
        this.htmlLine(tip);
        return;
      }
      if (!this.blank && this.gfm && tip.type === "table") {
        if (this.wouldStartBlock()) this.closeTop();
        else {
          this.tableRowLine(tip);
          return;
        }
      }
      if (this.blank && this.gfm && tip.type === "table") {
        this.closeTop();
        return;
      }
    }
    const lazyPossible = !allMatched && !this.blank && tip.type === "paragraph";
    if (this.blank) {
      this.closeTo(matched);
      if (this.lineHadMarker) this.extendAncestors();
      const t = this.top();
      if (t.type === "html-block" && (t.htmlType === 6 || t.htmlType === 7)) this.closeTo(this.stack.length - 2);
      return;
    }
    let base = matched;
    let searching = true;
    let lineConsumed = false;
    while (searching) {
      this.findNextNonspace();
      if (this.blank) break;
      const interruptsPara = (this.stack[base]?.type ?? "") === "paragraph";
      const ns = this.nextNonspace;
      const ch = this.at(ns);
      if (this.indent >= CODE_INDENT && this.top().type !== "paragraph") {
        this.closeTo(base);
        const d2 = this.draft("code-block", "indented-code", ns);
        d2.variant = "indented";
        this.attach(d2);
        this.advanceToColumn(this.column + CODE_INDENT);
        const rest2 = this.restOfLine();
        this.pushLine(d2, rest2);
        this.setEnd(d2);
        this.extendAncestors();
        searching = false;
        lineConsumed = true;
        continue;
      }
      if (ch === ">" && this.indent <= 3) {
        this.closeTo(base);
        const d2 = this.draft("blockquote", "blockquote", ns);
        this.attach(d2);
        this.setEnd(d2);
        base = this.stack.length - 1;
        this.offset = ns + 1;
        this.column = this.nextNonspaceColumn + 1;
        if (this.at(this.offset) === " " || this.at(this.offset) === "	") {
          this.advanceToColumn(this.column + 1);
          this.partialTab = false;
        }
        continue;
      }
      if (this.indent <= 3) {
        const atx = scanAtxHeading(this.line, ns);
        if (!atx && !interruptsPara && !lazyPossible) {
          let h = 0;
          while (this.at(ns + h) === "#") h++;
          if (h >= 1 && h <= 6) {
            const after = this.at(ns + h);
            if (after !== void 0 && after !== " " && after !== "	") this.nearMisses.push({
              code: "atx-missing-space",
              offset: this.lineStart + ns
            });
          }
        }
        this.tried("atx-heading", atx !== null, atx ? void 0 : "no-heading-marker", "CommonMark 0.31.2 \xA74.2");
        if (atx) {
          this.closeTo(base);
          const d2 = this.draft("heading", "atx-heading", ns);
          d2.variant = "atx";
          d2.depth = atx.depth;
          d2.lines = [this.line.slice(atx.contentOffset, atx.contentEnd)];
          d2.lineOffsets = [this.lineStart + atx.contentOffset];
          d2.lineNos = [this.lineNo];
          this.attach(d2);
          this.setEnd(d2);
          this.extendAncestors();
          this.closeTop();
          searching = false;
          lineConsumed = true;
          continue;
        }
        const fence = scanFence(this.line, ns, this.indent);
        this.tried("fenced-code", fence !== null, fence ? void 0 : "no-fence-marker", "CommonMark 0.31.2 \xA74.5");
        if (fence) {
          this.closeTo(base);
          const d2 = this.draft("code-block", "fenced-code", ns);
          d2.variant = "fenced";
          d2.fenceChar = fence.char;
          d2.fenceLength = fence.length;
          d2.fenceColumn = fence.column;
          d2.infoRaw = fence.info;
          d2.lines = [];
          d2.lineOffsets = [];
          d2.lineNos = [];
          this.attach(d2);
          this.setEnd(d2);
          searching = false;
          lineConsumed = true;
          continue;
        }
        const htmlType = htmlBlockStart(this.line, ns, interruptsPara || lazyPossible);
        this.tried("html-block", htmlType !== null, htmlType === null ? "no-start-condition" : `type-${htmlType}`, "CommonMark 0.31.2 \xA74.6");
        if (htmlType === null && (interruptsPara || lazyPossible) && this.at(ns) === "<") {
          const tagEnd = scanHtmlTag(this.line, ns);
          if (tagEnd !== -1 && /^[ \t]*$/.test(this.line.slice(tagEnd))) this.nearMisses.push({
            code: "html-block-in-paragraph",
            offset: this.lineStart + ns
          });
        }
        if (htmlType !== null) {
          this.closeTo(base);
          const d2 = this.draft("html-block", "html-block", ns);
          d2.htmlType = htmlType;
          d2.lines = [this.line.slice(this.offset)];
          d2.lineOffsets = [this.lineStart + this.offset];
          d2.lineNos = [this.lineNo];
          this.attach(d2);
          this.setEnd(d2);
          this.extendAncestors();
          if (htmlBlockEnd(htmlType, this.line.slice(ns))) this.closeTop();
          searching = false;
          lineConsumed = true;
          continue;
        }
        if (interruptsPara) {
          const level = scanSetextUnderline(this.line, ns);
          this.tried("setext-heading", level !== null, level ? void 0 : "not-an-underline", "CommonMark 0.31.2 \xA74.3");
          if (level) {
            const para = this.top();
            this.extractRefDefs(para, this.stack[base - 1]);
            if ((para.lines ?? []).length === 0) {
            } else {
              para.type = "heading";
              para.rule = "setext-heading";
              para.variant = "setext";
              para.depth = level;
              this.setEnd(para);
              this.extendAncestors();
              this.closeTop();
              searching = false;
              lineConsumed = true;
              continue;
            }
          }
        }
        const thematic = scanThematicBreak(this.line, ns);
        this.tried("thematic-break", thematic, void 0, "CommonMark 0.31.2 \xA74.1");
        if (thematic) {
          this.closeTo(base);
          const d2 = this.draft("thematic-break", "thematic-break", ns);
          this.attach(d2);
          this.setEnd(d2);
          this.extendAncestors();
          this.closeTop();
          searching = false;
          lineConsumed = true;
          continue;
        }
        const marker = scanListMarker(this.line, ns, this.nextNonspaceColumn, interruptsPara, this.noteNearMiss);
        this.tried("list-item", marker !== null, marker ? void 0 : "no-marker", "CommonMark 0.31.2 \xA74.7");
        if (marker) {
          if (ns > 0 && this.stack.length > base + 1) {
            const closing = this.stack[base + 1];
            if (closing && closing.type === "list-item" && (closing.contentCol ?? 0) - this.column === 1) this.nearMisses.push({
              code: "list-nesting-under-indent",
              offset: this.lineStart + ns
            });
          }
          this.closeTo(base);
          const parent = this.top();
          if (!(parent.type === "list" && this.listCompatible(parent, marker))) {
            const list = this.draft("list", "list", ns);
            list.ordered = marker.ordered;
            list.marker = marker.bullet;
            list.delimiter = marker.ordered ? marker.delimiter : void 0;
            list.start = marker.ordered ? marker.start : void 0;
            list.tight = true;
            this.attach(list);
          }
          const item = this.draft("list-item", "list-item", ns);
          item.contentCol = marker.contentCol - this.column;
          this.attach(item);
          base = this.stack.length - 1;
          this.setEnd(item);
          this.extendAncestors();
          this.offset = ns;
          this.column = this.nextNonspaceColumn;
          this.advanceToColumn(marker.contentCol);
          continue;
        }
        if (this.gfm && interruptsPara) {
          const madeTable = this.tryStartTable();
          this.tried("table", madeTable, madeTable ? void 0 : "no-delimiter-row-match", "GFM Tables (extension)");
          if (madeTable) {
            this.extendAncestors();
            searching = false;
            lineConsumed = true;
            continue;
          }
        }
      }
      searching = false;
    }
    if (lineConsumed) return;
    const tipNow = this.top();
    if (tipNow.type === "paragraph" && (allMatched || lazyPossible)) {
      const rest2 = this.restOfLine();
      this.pushLine(tipNow, rest2);
      this.setEnd(tipNow);
      this.extendAncestors();
      return;
    }
    this.closeTo(base);
    if (this.blank) return;
    const d = this.draft("paragraph", "paragraph", this.offset);
    d.lines = [];
    d.lineOffsets = [];
    d.lineNos = [];
    const rest = this.restOfLine();
    if (this.gfm && this.maybeTaskItem(rest)) {
      this.setEnd(this.top());
      this.extendAncestors();
      return;
    }
    this.attach(d);
    this.pushLine(d, rest);
    this.setEnd(d);
    this.extendAncestors();
  }
  /**
  * gfm tables break at the start of another block-level element; probe the
  * starts without side effects before committing a row.
  */
  wouldStartBlock() {
    if (this.indent > 3) return true;
    const ns = this.nextNonspace;
    if (this.at(ns) === ">") return true;
    if (scanAtxHeading(this.line, ns) !== null) return true;
    if (scanFence(this.line, ns, this.nextNonspaceColumn) !== null) return true;
    if (htmlBlockStart(this.line, ns, false) !== null) return true;
    if (scanThematicBreak(this.line, ns)) return true;
    if (scanListMarker(this.line, ns, this.nextNonspaceColumn, false, () => {
    }) !== null) return true;
    return false;
  }
  listCompatible(list, m) {
    if (list.ordered !== m.ordered) return false;
    if (m.ordered) return list.delimiter === m.delimiter;
    return list.marker === m.bullet;
  }
  pushLine(d, rest) {
    const lines = d.lines ??= [];
    const offs = d.lineOffsets ??= [];
    const nos = d.lineNos ??= [];
    if (d.type === "paragraph") {
      const m = /^[ \t]+/.exec(rest.text);
      const lead = m ? m[0].length : 0;
      if (lines.length === 0) d.span.start = positionAt(this.doc, this.lineStart + rest.offset + lead);
      lines.push(rest.text.slice(lead));
      offs.push(this.lineStart + rest.offset + lead);
    } else {
      lines.push(rest.text);
      offs.push(this.lineStart + rest.offset);
    }
    nos.push(this.lineNo);
  }
  fencedLine(d) {
    const fenceCol = d.fenceColumn ?? 0;
    if (this.indent <= 3) {
      const ch = this.at(this.nextNonspace);
      if (ch === "`" || ch === "~") {
        let len = 0;
        let i2 = this.nextNonspace;
        while (this.at(i2) === ch) {
          len++;
          i2++;
        }
        let j = i2;
        while (this.at(j) === " " || this.at(j) === "	") j++;
        if (j === this.line.length && len >= 3) {
          if (ch === d.fenceChar && len >= (d.fenceLength ?? 0)) {
            d.fenceClosed = true;
            this.setEnd(d);
            this.extendAncestors();
            this.closeTop();
            return;
          }
          if (ch !== d.fenceChar) this.nearMisses.push({
            code: "fence-close-wrong-char",
            offset: this.lineStart + this.nextNonspace
          });
          else if (len < (d.fenceLength ?? 0)) this.nearMisses.push({
            code: "fence-close-too-short",
            offset: this.lineStart + this.nextNonspace,
            detail: (d.fenceChar ?? "`").repeat(d.fenceLength ?? 3)
          });
        }
      }
    }
    const rest = this.restOfLine();
    let text2 = "";
    let col = 0;
    let i = 0;
    while (col < fenceCol && i < rest.text.length) {
      const c = rest.text[i] ?? "";
      if (c === " ") {
        col++;
        i++;
      } else if (c === "	") {
        const next = col + (4 - col % 4);
        if (next <= fenceCol) {
          col = next;
          i++;
        } else {
          text2 += " ".repeat(next - fenceCol);
          col = next;
          i++;
        }
      } else break;
    }
    text2 += rest.text.slice(i);
    this.pushLine(d, {
      text: text2,
      offset: rest.offset + i
    });
    this.setEnd(d);
    this.extendAncestors();
  }
  htmlLine(d) {
    const rest = this.restOfLine();
    this.pushLine(d, rest);
    this.setEnd(d);
    this.extendAncestors();
    if (htmlBlockEnd(d.htmlType, rest.text)) {
      this.extendAncestors();
      this.closeTop();
    }
  }
  tableRowLine(table) {
    const rest = this.restOfLine();
    const row = this.draft("table-row", "table-row", this.offset);
    const split = splitTableRow(rest.text);
    const width = (table.alignments ?? []).length;
    const cells = split.cells.slice(0, width);
    const starts = split.starts.slice(0, width);
    while (cells.length < width) {
      cells.push("");
      starts.push(rest.text.length);
    }
    row.cells = cells;
    row.cellStarts = starts;
    row.lineOffset = this.lineStart + rest.offset;
    row.lineNo = this.lineNo;
    row.span.start = positionAt(this.doc, this.lineStart + rest.offset);
    row.span.end = positionAt(this.doc, this.lineStart + this.line.length);
    (table.body ??= []).push(row);
    this.setEnd(table);
    this.extendAncestors();
  }
  tryStartTable() {
    const para = this.top();
    const lines = para.lines ?? [];
    if (lines.length !== 1) return false;
    const headerLine = lines[0] ?? "";
    const candidate = this.line.slice(this.nextNonspace);
    const delim = parseDelimiterRow(candidate);
    if (!delim) {
      const t = candidate.trim();
      if (headerLine.includes("|") && (t.startsWith("|") || t.startsWith(":") || t.startsWith("-")) && t.includes("-") && t.includes("|")) this.nearMisses.push({
        code: "table-delimiter-malformed",
        offset: this.lineStart + this.nextNonspace
      });
      return false;
    }
    const headerCells = splitTableRow(headerLine).cells;
    if (headerCells.length !== delim.length) {
      if (headerLine.includes("|")) this.nearMisses.push({
        code: "table-cell-count-mismatch",
        offset: this.lineStart + this.nextNonspace,
        detail: `header ${headerCells.length}, delimiter ${delim.length}`
      });
      return false;
    }
    if (headerCells.length === 0) return false;
    const headerRow = this.draft("table-row", "table-row", 0);
    headerRow.startLine = para.startLine;
    headerRow.span.start = para.span.start;
    headerRow.span.end = positionAt(this.doc, (para.lineOffsets?.[0] ?? this.lineStart) + headerLine.length);
    const headerSplit = splitTableRow(headerLine);
    headerRow.cells = headerSplit.cells;
    headerRow.cellStarts = headerSplit.starts;
    headerRow.lineOffset = para.lineOffsets?.[0] ?? this.lineStart;
    headerRow.lineNo = para.lineNos?.[0] ?? this.lineNo;
    para.type = "table";
    para.rule = "table";
    para.alignments = delim.map((c) => cellAlignment(c));
    para.header = headerRow;
    para.body = [];
    para.lines = void 0;
    para.lineOffsets = void 0;
    para.lineNos = void 0;
    this.setEnd(para);
    this.extendAncestors();
    return true;
  }
  /**
  * gfm task list marker on the first line of a list item's first block.
  * mutates `rest` to drop the marker; returns true when nothing remains.
  */
  maybeTaskItem(rest) {
    const item = this.top();
    if (item.type !== "list-item" || item.children.length > 0) return false;
    const m = /^ {0,3}\[([ xX])\](?=[ \t]|$)/.exec(rest.text);
    if (!m) return false;
    item.checked = m[1] !== " ";
    item.taskMarker = {
      start: positionAt(this.doc, this.lineStart + rest.offset),
      end: positionAt(this.doc, this.lineStart + rest.offset + m[0].length)
    };
    const after = rest.text.slice(m[0].length);
    const hadGap = after.startsWith(" ") || after.startsWith("	");
    rest.text = hadGap ? after.slice(1) : after;
    rest.offset += m[0].length + (hadGap ? 1 : 0);
    return rest.text === "";
  }
  checkContinue(d) {
    switch (d.type) {
      case "document":
        return true;
      case "blockquote":
        if (this.blank) return false;
        if (this.indent > 3) return false;
        if (this.at(this.nextNonspace) !== ">") return false;
        this.lineHadMarker = true;
        this.setEnd(d);
        this.offset = this.nextNonspace + 1;
        this.column = this.nextNonspaceColumn + 1;
        if (this.at(this.offset) === " " || this.at(this.offset) === "	") {
          this.advanceToColumn(this.column + 1);
          this.partialTab = false;
        }
        return true;
      case "list":
        return true;
      case "list-item":
        if (this.blank) {
          if (d.children.length === 0 && d.startLine === this.lineNo - 1) return false;
          this.offset = this.nextNonspace;
          this.column = this.nextNonspaceColumn;
          this.partialTab = false;
          return true;
        }
        if (this.indent < (d.contentCol ?? 0)) return false;
        this.advanceToColumn(this.column + (d.contentCol ?? 0));
        this.partialTab = false;
        return true;
      case "paragraph":
        return !this.blank;
      case "code-block":
        if (d.fenceChar !== void 0) return true;
        if (this.blank) {
          if (this.indent >= CODE_INDENT) this.advanceToColumn(this.column + CODE_INDENT);
          else {
            this.offset = this.nextNonspace;
            this.column = this.nextNonspaceColumn;
          }
          this.partialTab = false;
          return true;
        }
        if (this.indent >= CODE_INDENT) {
          this.advanceToColumn(this.column + CODE_INDENT);
          this.partialTab = false;
          return true;
        }
        return false;
      case "html-block":
        return true;
      case "table":
        return !this.blank;
      default:
        return false;
    }
  }
  finalize(d, parent) {
    switch (d.type) {
      case "paragraph":
        this.extractRefDefs(d, parent);
        if ((d.lines ?? []).length === 0) {
          const kids = parent?.children;
          if (kids) {
            const i = kids.indexOf(d);
            if (i !== -1) kids.splice(i, 1);
          }
        }
        return;
      case "code-block": {
        const lines = d.lines ?? [];
        if (d.fenceChar === void 0) {
          while (lines.length > 0 && (lines[lines.length - 1] ?? "").trim() === "") lines.pop();
          if (lines.length > 0) {
            const lastLineNo = d.lineNos?.[lines.length - 1] ?? this.lineNo;
            const lineStart = this.doc.lineStarts[lastLineNo - 1] ?? 0;
            const docLine = this.doc.lines[lastLineNo - 1] ?? "";
            d.span.end = positionAt(this.doc, lineStart + docLine.length);
          }
        } else if (d.fenceClosed !== true) this.nearMisses.push({
          code: "fence-unclosed",
          offset: d.span.start.offset,
          detail: (d.fenceChar ?? "`").repeat(d.fenceLength ?? 3)
        });
        d.literal = lines.length > 0 ? lines.join("\n") + "\n" : "";
        d.info = d.infoRaw !== void 0 && d.infoRaw.trim() !== "" ? unescapeInfo(d.infoRaw) : void 0;
        d.lines = void 0;
        d.lineOffsets = void 0;
        d.lineNos = void 0;
        return;
      }
      case "html-block": {
        const lines = d.lines ?? [];
        d.literal = lines.length > 0 ? lines.join("\n") + "\n" : "";
        d.lines = void 0;
        return;
      }
      case "list-item": {
        const last = d.children[d.children.length - 1];
        if (last) d.span.end = last.span.end;
        return;
      }
      case "list": {
        let loose = false;
        const items = d.children;
        for (let i = 0; i < items.length && !loose; i++) {
          const item = items[i];
          const nextItem = items[i + 1];
          if (item && nextItem && item.span.end.line !== nextItem.span.start.line - 1) loose = true;
          if (item) {
            const ch = item.children;
            for (let j = 0; j < ch.length && !loose; j++) {
              const c = ch[j];
              const nc = ch[j + 1];
              if (c && nc && c.span.end.line !== nc.span.start.line - 1) loose = true;
            }
          }
        }
        d.tight = !loose;
        const lastItem = items[items.length - 1];
        if (lastItem) d.span.end = lastItem.span.end;
        return;
      }
      case "document":
        d.span.end = positionAt(this.doc, this.doc.text.length);
        return;
      default:
        return;
    }
  }
  extractRefDefs(para, parent) {
    const lines = para.lines ?? [];
    if (lines.length === 0 || (lines[0] ?? "")[0] !== "[") return;
    const offsets = para.lineOffsets ?? [];
    const nos = para.lineNos ?? [];
    const content = lines.join("\n");
    const starts = [];
    let at = 0;
    for (const line of lines) {
      starts.push(at);
      at += line.length + 1;
    }
    let idx = 0;
    let consumed = 0;
    const defs = [];
    while (idx < lines.length) {
      const r = scanRefDef(content, starts[idx] ?? 0);
      if (!r) break;
      const def = this.draft("link-reference-definition", "link-reference-definition", 0);
      def.startLine = nos[idx] ?? this.lineNo;
      def.span.start = positionAt(this.doc, offsets[idx] ?? 0);
      const lastIdx = idx + r.lineCount - 1;
      def.span.end = positionAt(this.doc, (offsets[lastIdx] ?? 0) + (lines[lastIdx] ?? "").length);
      def.normalizedLabel = r.normalizedLabel;
      def.destination = r.destination;
      def.title = r.title;
      defs.push(def);
      if (!this.refMap.has(r.normalizedLabel)) this.refMap.set(r.normalizedLabel, {
        normalizedLabel: r.normalizedLabel,
        destination: r.destination,
        title: r.title,
        span: def.span
      });
      idx += r.lineCount;
      consumed = idx;
    }
    if (consumed > 0) {
      para.lines = lines.slice(consumed);
      para.lineOffsets = offsets.slice(consumed);
      para.lineNos = nos.slice(consumed);
      const newStart = offsets[consumed];
      if (newStart !== void 0) para.span.start = positionAt(this.doc, newStart);
      if (parent) {
        const kids = parent.children;
        const at2 = kids.indexOf(para);
        if (at2 !== -1) kids.splice(at2, 0, ...defs);
      }
    }
  }
};
function scanRefDef(content, from = 0) {
  if (content[from] !== "[") return null;
  const label = scanLinkLabel(content, from);
  if (!label) return null;
  let i = label.end;
  if (content[i] !== ":") return null;
  i++;
  const gap1 = scanWs(content, i, 1);
  if (gap1.newlines > 1) return null;
  i = gap1.end;
  const dest = scanLinkDestination(content, i);
  if (!dest) return null;
  let title;
  let consumed = dest.end;
  const gap2 = scanWs(content, dest.end, 1);
  if (gap2.end > dest.end) {
    const t = scanLinkTitle(content, gap2.end);
    if (t && tailToEol(content, t.end).trim() === "") {
      title = t.value;
      consumed = t.end;
    }
  }
  if (title === void 0 && tailToEol(content, dest.end).trim() !== "") return null;
  const normalizedLabel = normalizeLabel(label.raw);
  if (normalizedLabel === "") return null;
  return {
    normalizedLabel,
    destination: dest.value,
    title,
    lineCount: 1 + countNewlines(content, from, consumed)
  };
}
function scanWs(s, i, maxNewlines) {
  let j = i;
  let n = 0;
  while (j < s.length) {
    const ch = s[j] ?? "";
    if (ch === " " || ch === "	") j++;
    else if (ch === "\n") {
      if (n >= maxNewlines) break;
      n++;
      j++;
    } else break;
  }
  return {
    end: j,
    newlines: n
  };
}
function tailToEol(s, i) {
  const nl = s.indexOf("\n", i);
  return nl === -1 ? s.slice(i) : s.slice(i, nl);
}
function countNewlines(s, from, to) {
  let n = 0;
  for (let i = from; i < to; i++) if (s[i] === "\n") n++;
  return n;
}
function unescapeInfo(infoRaw) {
  const trimmed = infoRaw.trim();
  let out = "";
  let i = 0;
  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (ch === "\\" && i + 1 < trimmed.length && isAsciiPunctuation(trimmed[i + 1] ?? "")) {
      out += trimmed[i + 1];
      i += 2;
    } else if (ch === "&") {
      const ent = decodeEntityAt(trimmed, i);
      if (ent) {
        out += ent.value;
        i = ent.end;
      } else {
        out += ch;
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}
function splitTableRow(line) {
  const cells = [];
  const starts = [];
  let cur = "";
  let curStart = -1;
  const s = line;
  let i = s.startsWith("|") ? 1 : 0;
  const begin = () => {
    if (curStart === -1) curStart = i;
  };
  while (i < s.length) {
    const ch = s[i] ?? "";
    if (ch === "\\" && s[i + 1] === "|") {
      begin();
      cur += "|";
      i += 2;
      continue;
    }
    if (ch === "|") {
      cells.push(cur);
      starts.push(curStart === -1 ? i : curStart);
      cur = "";
      curStart = -1;
      i++;
      continue;
    }
    begin();
    cur += ch;
    i++;
  }
  if (s.length > 0 && s.endsWith("|") && !s.endsWith("\\|")) {
  } else if (cur !== "") {
    cells.push(cur);
    starts.push(curStart === -1 ? s.length : curStart);
  }
  return {
    cells,
    starts
  };
}
function parseDelimiterRow(line) {
  const { cells } = splitTableRow(line);
  if (cells.length === 0) return null;
  for (const c of cells) if (!/^[ \t]*:?-+:?[ \t]*$/.test(c)) return null;
  return cells;
}
function cellAlignment(cell) {
  const left = cell.trimStart().startsWith(":");
  const right = cell.trimEnd().endsWith(":");
  if (left && right) return "center";
  if (left) return "left";
  if (right) return "right";
  return "none";
}
function parseBlocks(doc, gfm, trace) {
  return new BlockPhase(doc, gfm, trace).run();
}

// node_modules/nitpicky-md/dist/gfm/autolinks.js
var TRAILING_PUNCT = /* @__PURE__ */ new Set([
  "?",
  "!",
  ".",
  ",",
  ":",
  "*",
  "_",
  "~"
]);
var LOCAL = new Set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._+-".split(""));
var DOMAIN = new Set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_".split(""));
function atBoundary(s, i) {
  if (i === 0) return true;
  const ch = s[i - 1] ?? "";
  if (ch === "*" || ch === "_" || ch === "~" || ch === "(") return true;
  return isUnicodeWhitespaceCp(codePointAt(s, i - 1));
}
function gfmAutolinkAt(s, i) {
  if (!atBoundary(s, i)) return null;
  const lower = s.slice(i, i + 8).toLowerCase();
  let schemeLen = 0;
  let isWww = false;
  if (lower.startsWith("www.")) {
    isWww = true;
    schemeLen = 4;
  } else if (lower.startsWith("http://")) schemeLen = 7;
  else if (lower.startsWith("https://")) schemeLen = 8;
  else if (lower.startsWith("ftp://")) schemeLen = 6;
  if (schemeLen === 0) return null;
  let j = i + schemeLen;
  if (isWww) {
    if (j >= s.length) return null;
    const d = scanValidDomain(s, j);
    if (!d) return null;
    j = d.end;
  } else {
    if (j >= s.length) return null;
    const d = scanValidDomain(s, j);
    if (!d) return null;
    j = d.end;
  }
  while (j < s.length) {
    const ch = s[j] ?? "";
    if (ch === " " || ch === "	" || ch === "\n" || ch === "<") break;
    j++;
  }
  while (j > i && TRAILING_PUNCT.has(s[j - 1] ?? "")) j--;
  while (j > i && s[j - 1] === ")") {
    let opens = 0;
    let closes = 0;
    for (let k = i; k < j; k++) {
      const c = s[k] ?? "";
      if (c === "(") opens++;
      else if (c === ")") closes++;
    }
    if (closes > opens) j--;
    else break;
  }
  if (j > i && s[j - 1] === ";") {
    let k = j - 2;
    while (k >= i && /[a-zA-Z0-9]/.test(s[k] ?? "")) k--;
    if (k >= i && s[k] === "&") j = k;
  }
  if (j <= i + schemeLen && isWww) return null;
  const text2 = s.slice(i, j);
  return {
    end: j,
    variant: isWww ? "www" : "uri",
    destination: isWww ? "http://" + text2 : text2
  };
}
function gfmEmailAt(s, i) {
  if (s[i] !== "@") return null;
  let start = i;
  while (start > 0 && LOCAL.has(s[start - 1] ?? "")) start--;
  if (start === i) return null;
  if (!atBoundary(s, start)) return null;
  let j = i + 1;
  let lastDot = -1;
  let segStart = j;
  for (; ; ) {
    if (j < s.length && DOMAIN.has(s[j] ?? "")) {
      j++;
      continue;
    }
    if (j < s.length && s[j] === ".") {
      if (j === segStart) break;
      lastDot = j;
      j++;
      segStart = j;
      continue;
    }
    break;
  }
  if (lastDot === -1) return null;
  if (lastDot === j - 1) j = lastDot;
  const domain = s.slice(i + 1, j);
  if (domain === "") return null;
  const last = domain[domain.length - 1] ?? "";
  if (last === "-" || last === "_" || last === ".") return null;
  const local = s.slice(start, i);
  if (local === "") return null;
  return {
    local,
    domain
  };
}
function scanValidDomain(s, i) {
  let j = i;
  let dots = 0;
  let segLen = 0;
  const segments = [];
  for (; ; ) {
    const ch = s[j] ?? "";
    if (DOMAIN.has(ch)) {
      j++;
      segLen++;
      continue;
    }
    if (ch === "." && segLen > 0) {
      segments.push(segLen);
      dots++;
      j++;
      segLen = 0;
      continue;
    }
    break;
  }
  if (segLen > 0) segments.push(segLen);
  else if (dots > 0) {
    dots--;
    j--;
  }
  if (dots < 1) return null;
  let idx = i;
  let seg = 0;
  const underscored = [];
  let cur = false;
  while (idx < j) {
    const ch = s[idx] ?? "";
    if (ch === ".") {
      underscored.push(cur);
      cur = false;
      seg++;
    } else if (ch === "_") cur = true;
    idx++;
  }
  if (seg === underscored.length) underscored.push(cur);
  const n = underscored.length;
  if (n >= 2) {
    if (underscored[n - 1] || underscored[n - 2]) return null;
  } else if (n === 1 && underscored[0]) return null;
  return { end: j };
}

// node_modules/nitpicky-md/dist/inline/parser.js
var InlineRun = class {
  doc;
  content;
  lineMap;
  refs;
  gfm;
  nearMisses;
  head = null;
  tail = null;
  delims = [];
  brackets = [];
  /** openers_bottom, keyed like cmark: char / closer-can-open / closer-len%3 */
  bottoms = /* @__PURE__ */ new Map();
  pending = "";
  pendingStart = 0;
  i = 0;
  trace;
  constructor(doc, content, lineMap, refs, gfm, nearMisses, trace) {
    this.doc = doc;
    this.content = content;
    this.lineMap = lineMap;
    this.refs = refs;
    this.gfm = gfm;
    this.nearMisses = nearMisses;
    this.trace = trace;
  }
  tried(construct2, accepted, reason, spec) {
    if (!this.trace) return;
    const event = {
      construct: construct2,
      phase: "inline",
      verdict: accepted ? "accepted" : "rejected",
      start: this.posAt(this.i).offset
    };
    if (reason !== void 0) event.reason = reason;
    if (spec !== void 0) event.spec = spec;
    this.trace.push(event);
  }
  parse() {
    this.scan();
    this.processEmphasis(0);
    for (const d of this.delims) {
      if (d.dead) continue;
      if (d.canOpen && d.len > 0 && d.ch !== "~" && d.origLen >= 2) this.nearMisses.push({
        code: "emphasis-unclosed",
        offset: this.posAt(d.node.contentIdx ?? 0).offset,
        detail: d.ch
      });
    }
    const out = [];
    let n = this.head;
    while (n) {
      const next = n.next ?? null;
      delete n.prev;
      delete n.next;
      delete n.contentIdx;
      out.push(n);
      n = next;
    }
    return out;
  }
  posAt(idx) {
    let lo = 0;
    let hi = this.lineMap.length - 1;
    while (lo < hi) {
      const mid = lo + hi + 1 >> 1;
      if ((this.lineMap[mid]?.start ?? 0) <= idx) lo = mid;
      else hi = mid - 1;
    }
    const line = this.lineMap[lo];
    if (!line) return positionAt(this.doc, idx);
    const u = Math.min(idx - line.start, line.docLen);
    return positionAt(this.doc, line.offset + u);
  }
  append(n) {
    n.prev = this.tail;
    n.next = null;
    if (this.tail) this.tail.next = n;
    else this.head = n;
    this.tail = n;
  }
  node(type, rule, from, to) {
    return {
      type,
      rule,
      contentIdx: from,
      span: {
        start: this.posAt(from),
        end: this.posAt(to)
      },
      prev: null,
      next: null
    };
  }
  textNode(value, from) {
    const n = this.node("text", "text", from, from + value.length);
    n.value = value;
    return n;
  }
  /** unlink n; keeps head/tail valid (a removed head orphans the walk) */
  removeNode(n) {
    if (this.head === n) this.head = n.next ?? null;
    if (this.tail === n) this.tail = n.prev ?? null;
    if (n.prev) n.prev.next = n.next;
    if (n.next) n.next.prev = n.prev;
    n.prev = null;
    n.next = null;
  }
  flushPending() {
    if (this.pending === "") return;
    this.append(this.textNode(this.pending, this.pendingStart));
    this.pending = "";
    this.pendingStart = this.i;
  }
  pushText(s) {
    this.pending += s;
  }
  scan() {
    const s = this.content;
    while (this.i < s.length) {
      const ch = s[this.i] ?? "";
      if (this.gfm) {
        const al = gfmAutolinkAt(s, this.i);
        if (al) {
          this.flushPending();
          const n = this.node("autolink", "autolink", this.i, al.end);
          n.variant = al.variant === "www" ? "uri" : "uri";
          n.destination = al.destination;
          n.value = s.slice(this.i, al.end);
          this.append(n);
          this.i = al.end;
          this.pendingStart = this.i;
          continue;
        }
        if (ch === "@") {
          const email = gfmEmailAt(s, this.i);
          if (email) {
            const localStart = this.i - email.local.length;
            while (this.tail && (this.tail.contentIdx ?? 0) >= localStart) {
              const reclaimed = this.tail;
              this.removeNode(reclaimed);
              for (let k = this.delims.length - 1; k >= 0; k--) {
                const d = this.delims[k];
                if (d && d.node === reclaimed) d.dead = true;
              }
            }
            const keep = localStart > this.pendingStart ? this.pending.slice(0, localStart - this.pendingStart) : "";
            this.pending = "";
            if (keep !== "") this.append(this.textNode(keep, this.pendingStart));
            const n = this.node("autolink", "autolink", localStart, this.i + email.domain.length + 1);
            n.variant = "email";
            n.destination = "mailto:" + email.local + "@" + email.domain;
            n.value = email.local + "@" + email.domain;
            this.append(n);
            this.i += email.domain.length + 1;
            this.pendingStart = this.i;
            continue;
          }
        }
      }
      switch (ch) {
        case "\\": {
          const next = s[this.i + 1];
          if (next === "\n") {
            this.pending = this.pending.replace(/ +$/, "");
            this.flushPending();
            const n = this.node("hard-break", "hard-break", this.i, this.i + 2);
            n.variant = "backslash";
            this.append(n);
            this.i += 2;
            this.pendingStart = this.i;
          } else if (next !== void 0 && isAsciiPunctuation(next)) {
            this.flushPending();
            const n = this.node("escape", "escape", this.i, this.i + 2);
            n.value = next;
            this.append(n);
            this.i += 2;
            this.pendingStart = this.i;
          } else {
            this.pushText("\\");
            this.i++;
          }
          break;
        }
        case "`": {
          let len = 0;
          let j = this.i;
          while (s[j] === "`") {
            len++;
            j++;
          }
          let k = j;
          let found = -1;
          while (k < s.length) if (s[k] === "`") {
            let runLen = 0;
            while (s[k + runLen] === "`") runLen++;
            if (runLen === len) {
              found = k;
              break;
            }
            k += runLen;
          } else k++;
          if (found === -1) {
            this.tried("code-span", false, "no-matching-backtick-run", "CommonMark 0.31.2 \xA76.1");
            this.pushText(s.slice(this.i, j));
            this.i = j;
          } else {
            this.tried("code-span", true, void 0, "CommonMark 0.31.2 \xA76.1");
            this.flushPending();
            let inner = s.slice(j, found).replace(/\n/g, " ");
            if (inner.length >= 2 && inner[0] === " " && inner[inner.length - 1] === " " && inner.trim() !== "") inner = inner.slice(1, -1);
            const n = this.node("code-span", "code-span", this.i, found + len);
            n.value = inner;
            this.append(n);
            this.i = found + len;
            this.pendingStart = this.i;
          }
          break;
        }
        case "<": {
          const auto = scanClassicAutolink(s, this.i);
          this.tried("autolink", auto !== null, auto ? void 0 : "not-uri-or-email", "CommonMark 0.31.2 \xA76.5");
          if (auto) {
            this.flushPending();
            const n = this.node("autolink", "autolink", this.i, auto.end);
            n.variant = auto.variant;
            n.destination = auto.destination;
            n.value = auto.text;
            this.append(n);
            this.i = auto.end;
            this.pendingStart = this.i;
            break;
          }
          const tagEnd = scanHtmlTag(s, this.i);
          this.tried("raw-html", tagEnd !== -1, tagEnd === -1 ? "invalid-tag-syntax" : void 0, "CommonMark 0.31.2 \xA76.6");
          if (tagEnd === -1 && this.i + 1 < s.length && /[A-Za-z!/]/.test(s[this.i + 1] ?? "")) {
            const gt = s.indexOf(">", this.i);
            const lt = s.indexOf("<", this.i + 1);
            if (!(gt !== -1 && lt !== -1 && lt < gt)) this.nearMisses.push({
              code: "raw-html-malformed",
              offset: this.posAt(this.i).offset
            });
          }
          if (tagEnd !== -1) {
            this.flushPending();
            const n = this.node("raw-html", "raw-html", this.i, tagEnd);
            n.value = s.slice(this.i, tagEnd);
            this.append(n);
            this.i = tagEnd;
            this.pendingStart = this.i;
            break;
          }
          this.pushText("<");
          this.i++;
          break;
        }
        case "&": {
          const ent = decodeEntityAt(s, this.i);
          if (ent) {
            this.flushPending();
            const n = this.node("entity", "entity", this.i, ent.end);
            n.raw = s.slice(this.i, ent.end);
            n.value = ent.value;
            this.append(n);
            this.i = ent.end;
            this.pendingStart = this.i;
          } else {
            this.pushText("&");
            this.i++;
          }
          break;
        }
        case "*":
        case "_":
        case "~":
          if (ch === "~" && !this.gfm) {
            this.pushText("~");
            this.i++;
            break;
          }
          this.handleDelimiter(ch);
          break;
        case "!":
          if (s[this.i + 1] === "[") {
            this.flushPending();
            const run = this.textNode("![", this.i);
            this.append(run);
            this.brackets.push({
              node: run,
              image: true,
              delimTop: this.delims.length,
              active: true
            });
            this.i += 2;
            this.pendingStart = this.i;
          } else {
            this.pushText("!");
            this.i++;
          }
          break;
        case "[": {
          this.flushPending();
          const run = this.textNode("[", this.i);
          this.append(run);
          this.brackets.push({
            node: run,
            image: false,
            delimTop: this.delims.length,
            active: true
          });
          this.i++;
          this.pendingStart = this.i;
          break;
        }
        case "]":
          this.handleCloseBracket();
          break;
        case "\n": {
          const spaces = countTrailingSpaces(this.pending);
          this.pending = spaces > 0 ? this.pending.slice(0, -spaces) : this.pending;
          if (spaces >= 2) {
            const from = this.i - spaces;
            this.flushPending();
            const n = this.node("hard-break", "hard-break", from, this.i + 1);
            n.variant = "spaces";
            this.append(n);
          } else {
            this.flushPending();
            const n = this.node("soft-break", "soft-break", this.i, this.i + 1);
            this.append(n);
          }
          this.i++;
          this.pendingStart = this.i;
          break;
        }
        default:
          this.pushText(ch);
          this.i++;
      }
    }
    this.pending = this.pending.replace(/[ \t]+$/, "");
    this.flushPending();
    if (this.tail && this.tail.type === "text") this.tail.value = (this.tail.value ?? "").replace(/[ \t]+$/, "");
  }
  handleDelimiter(ch) {
    const s = this.content;
    let len = 0;
    let j = this.i;
    while (s[j] === ch) {
      len++;
      j++;
    }
    if (ch === "~" && len > 2) {
      this.pushText(s.slice(this.i, j));
      this.i = j;
      return;
    }
    const beforeCp = this.i > 0 ? codePointBefore(s, this.i) : -1;
    const afterCp = j < s.length ? codePointAt(s, j) : -1;
    const beforeWs = beforeCp === -1 || isUnicodeWhitespaceCp(beforeCp);
    const beforePunct = beforeCp !== -1 && isUnicodePunctuationCp(beforeCp);
    const afterWs = afterCp === -1 || isUnicodeWhitespaceCp(afterCp);
    const afterPunct = afterCp !== -1 && isUnicodePunctuationCp(afterCp);
    const leftFlanking = !afterWs && (!afterPunct || beforeWs || beforePunct);
    const rightFlanking = !beforeWs && (!beforePunct || afterWs || afterPunct);
    let canOpen;
    let canClose;
    if (ch === "_") {
      canOpen = leftFlanking && (!rightFlanking || beforePunct);
      canClose = rightFlanking && (!leftFlanking || afterPunct);
    } else {
      canOpen = leftFlanking;
      canClose = rightFlanking;
    }
    this.flushPending();
    const run = this.textNode(s.slice(this.i, j), this.i);
    this.append(run);
    this.delims.push({
      ch,
      node: run,
      origLen: len,
      len,
      canOpen,
      canClose
    });
    this.i = j;
    this.pendingStart = this.i;
  }
  /** emphasis per the spec appendix, with cmark's openers_bottom guard.
  *  removals are tombstones, never splice(): splicing shifts every later
  *  index (invalidating bottoms and delimTop snapshots) and turns a `*a*`
  *  storm quadratic -- two O(n) memmoves per pair cost us 2s at 64k delims
  *  (CI caught it; see tests/unit/adversarial.spec.ts). a tombstone is one
  *  dead-slot skip, so the pass stays linear. */
  processEmphasis(bottom) {
    let closerIdx = bottom;
    while (closerIdx < this.delims.length) {
      const closer = this.delims[closerIdx];
      if (!closer || closer.dead || !closer.canClose) {
        closerIdx++;
        continue;
      }
      const key2 = `${closer.ch}:${closer.canOpen ? 1 : 0}:${closer.origLen % 3}`;
      const floor = this.bottoms.get(key2) ?? bottom;
      let openerIdx = closerIdx - 1;
      let matched = -1;
      while (openerIdx >= floor) {
        const opener2 = this.delims[openerIdx];
        if (!opener2) break;
        if (opener2.dead) {
          openerIdx--;
          continue;
        }
        if (opener2.ch === closer.ch && opener2.canOpen) {
          if (closer.ch === "~" && opener2.len !== closer.len) {
            openerIdx--;
            continue;
          }
          if (!((closer.canOpen || opener2.canClose) && (opener2.origLen + closer.origLen) % 3 === 0 && !(opener2.origLen % 3 === 0 && closer.origLen % 3 === 0))) {
            matched = openerIdx;
            break;
          }
        }
        openerIdx--;
      }
      if (matched === -1) {
        if (this.trace) this.trace.push({
          construct: "emphasis",
          phase: "inline",
          verdict: "rejected",
          reason: closer.ch === "~" ? "no-matching-tilde-run" : "no-opener",
          start: closer.node.contentIdx ?? 0,
          spec: "CommonMark 0.31.2 \xA76.2"
        });
        this.bottoms.set(key2, Math.max(floor, closerIdx - 1));
        if (!closer.canOpen) closer.dead = true;
        closerIdx++;
        continue;
      }
      const opener = this.delims[matched];
      if (!opener) break;
      const use = opener.len >= 2 && closer.len >= 2 ? 2 : 1;
      if (this.trace) this.trace.push({
        construct: closer.ch === "~" ? "strikethrough" : use === 2 ? "strong" : "emphasis",
        phase: "inline",
        verdict: "accepted",
        start: (opener.node.contentIdx ?? 0) + opener.len - use,
        end: (closer.node.contentIdx ?? 0) + use,
        spec: closer.ch === "~" ? "GFM Strikethrough (extension)" : "CommonMark 0.31.2 \xA76.2"
      });
      const inner = [];
      let n = opener.node.next ?? null;
      while (n && n !== closer.node) {
        const next = n.next ?? null;
        delete n.prev;
        delete n.next;
        inner.push(n);
        n = next;
      }
      const type = closer.ch === "~" ? "strikethrough" : use === 2 ? "strong" : "emphasis";
      const emph = this.node(type, type, (opener.node.contentIdx ?? 0) + opener.len - use, (closer.node.contentIdx ?? 0) + use);
      emph.children = inner;
      emph.prev = opener.node;
      emph.next = closer.node;
      opener.node.next = emph;
      closer.node.prev = emph;
      if (this.tail === closer.node) this.tail = emph;
      if (opener.len === use) {
        this.removeNode(opener.node);
        opener.node = emph;
        opener.len = 0;
      } else {
        opener.node.value = (opener.node.value ?? "").slice(0, opener.len - use);
        opener.node.span.end = this.posAt((opener.node.contentIdx ?? 0) + opener.len - use);
        opener.len -= use;
      }
      if (closer.len === use) {
        this.removeNode(closer.node);
        closer.len = 0;
      } else {
        closer.node.value = (closer.node.value ?? "").slice(use);
        closer.node.contentIdx = (closer.node.contentIdx ?? 0) + use;
        closer.node.span.start = this.posAt(closer.node.contentIdx ?? 0);
        closer.len -= use;
      }
      for (let k = matched + 1; k < closerIdx; k++) {
        const d = this.delims[k];
        if (d) d.dead = true;
      }
      if (closer.len === 0) closer.dead = true;
      if (opener.len === 0) opener.dead = true;
      closerIdx = opener.len === 0 ? matched : matched + 1;
    }
  }
  handleCloseBracket() {
    const s = this.content;
    const closeStart = this.i;
    this.flushPending();
    const b = this.brackets[this.brackets.length - 1];
    if (!b) {
      this.pushText("]");
      this.i++;
      return;
    }
    if (!b.active) {
      this.brackets.pop();
      this.pushText("]");
      this.i++;
      return;
    }
    if (s[this.i + 1] === "(") {
      const parsed = this.scanInlineLinkTail(this.i + 2);
      if (parsed) {
        this.tried("link", true, `variant-inline`, "CommonMark 0.31.2 \xA76.3");
        this.makeLinkOrImage(b, parsed.destination, parsed.title, "inline", void 0, parsed.end);
        return;
      }
      this.nearMisses.push({
        code: "link-inline-malformed",
        offset: this.posAt(closeStart).offset
      });
      this.tried("link", false, "no-destination-or-title", "CommonMark 0.31.2 \xA76.3");
    }
    if (s[this.i + 1] === "[") {
      const lbl = scanLinkLabel(s, this.i + 1);
      if (lbl) {
        const norm = normalizeLabel(lbl.raw);
        const def = norm === "" ? void 0 : this.refs.get(norm);
        if (def) {
          this.tried("link", true, "variant-reference", "CommonMark 0.31.2 \xA76.3");
          this.makeLinkOrImage(b, def.destination, def.title, "reference", lbl.raw, lbl.end);
          return;
        }
        if (looksLikeReferenceAttempt(lbl.raw, this.content, this.i + 1, false)) this.nearMisses.push({
          code: "link-reference-undefined",
          offset: this.posAt(this.i + 1).offset
        });
        this.tried("link", false, norm === "" ? "empty-label" : "reference-undefined", "CommonMark 0.31.2 \xA76.3");
        this.brackets.pop();
        this.pushText("]");
        this.i++;
        return;
      }
      if (s[this.i + 2] === "]") {
        const raw = rawTextBetween(this.content, b.node, closeStart, b.image);
        const norm = normalizeLabel(raw);
        const def = norm === "" ? void 0 : this.refs.get(norm);
        if (def) {
          this.makeLinkOrImage(b, def.destination, def.title, "collapsed", raw, closeStart + 3);
          return;
        }
      }
    }
    {
      const raw = rawTextBetween(this.content, b.node, closeStart, b.image);
      const norm = normalizeLabel(raw);
      const def = norm === "" ? void 0 : this.refs.get(norm);
      if (def) {
        this.tried(b.image ? "image" : "link", true, "variant-shortcut", "CommonMark 0.31.2 \xA76.3");
        this.makeLinkOrImage(b, def.destination, def.title, "shortcut", raw, closeStart + 1);
        return;
      }
      if (looksLikeReferenceAttempt(raw, this.content, closeStart, b.image) && (this.content.startsWith("](", closeStart + 1) || this.content.startsWith("][", closeStart + 1))) this.nearMisses.push({
        code: "link-reference-undefined",
        offset: b.node.span.start.offset
      });
      this.tried(b.image ? "image" : "link", false, norm === "" ? "empty-label" : "reference-undefined", "CommonMark 0.31.2 \xA76.3");
    }
    this.brackets.pop();
    this.pushText("]");
    this.i++;
  }
  scanInlineLinkTail(from) {
    const s = this.content;
    const ws1 = scanLinkWs(s, from);
    if (ws1.blank) return null;
    let destEnd;
    let destination = "";
    if (s[ws1.end] === ")") destEnd = ws1.end;
    else {
      const d = scanLinkDestination(s, ws1.end);
      if (!d) return null;
      destination = d.value;
      destEnd = d.end;
    }
    const ws2 = scanLinkWs(s, destEnd);
    if (ws2.blank) return null;
    let title;
    let end = ws2.end;
    const tch = s[ws2.end] ?? "";
    if (ws2.end > destEnd && (tch === '"' || tch === "'" || tch === "(")) {
      const t = scanLinkTitle(s, ws2.end);
      if (t) {
        title = t.value;
        const ws3 = scanLinkWs(s, t.end);
        if (ws3.blank) return null;
        end = ws3.end;
      }
    }
    if (s[end] !== ")") return null;
    return {
      destination,
      title,
      end: end + 1
    };
  }
  makeLinkOrImage(b, destination, title, variant, label, endIdx) {
    this.processEmphasis(b.delimTop);
    this.delims.length = b.delimTop;
    this.bottoms.clear();
    const kids = [];
    let n = b.node.next ?? null;
    while (n) {
      const next = n.next ?? null;
      delete n.prev;
      delete n.next;
      delete n.contentIdx;
      kids.push(n);
      n = next;
    }
    const isImage = b.image;
    const node = this.node(isImage ? "image" : "link", isImage ? "image" : "link", b.node.contentIdx ?? 0, endIdx);
    node.variant = variant;
    node.destination = destination;
    node.title = title;
    node.label = label;
    node.children = kids;
    node.prev = b.node.prev ?? null;
    node.next = null;
    if (b.node.prev) b.node.prev.next = node;
    else this.head = node;
    this.tail = node;
    this.brackets.pop();
    this.i = endIdx;
    this.pendingStart = this.i;
    if (!isImage) {
      for (const br of this.brackets) if (!br.image && br.active) {
        br.active = false;
        if (this.trace) this.trace.push({
          construct: "link",
          phase: "inline",
          verdict: "rejected",
          reason: "link-inside-link",
          start: br.node.span.start.offset,
          spec: "CommonMark 0.31.2 \xA76.3"
        });
      }
    }
  }
};
function countTrailingSpaces(s) {
  let n = 0;
  for (let i = s.length - 1; i >= 0; i--) if (s[i] === " ") n++;
  else break;
  return n;
}
function codePointBefore(s, i) {
  return s.codePointAt(i - 1) ?? -1;
}
function looksLikeReferenceAttempt(raw, content, closeStart, image) {
  const trimmed = raw.trim();
  if (!image && /^![A-Z][A-Z ]*$/.test(trimmed)) return false;
  if (trimmed.length <= 2) return false;
  if (/^[,;]/.test(trimmed)) return false;
  if (content[closeStart + 1] === "_") return false;
  return true;
}
function rawTextBetween(content, opener, closeStart, image) {
  return content.slice((opener.contentIdx ?? 0) + (image ? 2 : 1), closeStart);
}
function scanLinkWs(s, i) {
  let j = i;
  let newlines = 0;
  while (j < s.length) {
    const ch = s[j] ?? "";
    if (ch === " " || ch === "	") j++;
    else if (ch === "\n") {
      newlines++;
      if (newlines >= 2) return {
        end: j,
        blank: true
      };
      j++;
    } else break;
  }
  return {
    end: j,
    blank: false
  };
}
function scanClassicAutolink(s, i) {
  const close = s.indexOf(">", i + 1);
  if (close === -1) return null;
  const inner = s.slice(i + 1, close);
  if (inner.includes("\n") || inner.includes("<")) return null;
  if (/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.exec(inner)) return {
    variant: "email",
    destination: "mailto:" + inner,
    text: inner,
    end: close + 1
  };
  const colon = inner.indexOf(":");
  if (colon >= 2 && colon <= 32 && /^[A-Za-z][A-Za-z0-9+.-]*$/.test(inner.slice(0, colon))) {
    for (const ch of inner.slice(colon + 1)) {
      const c = ch.codePointAt(0) ?? 0;
      if (c < 32 || c === 127 || isUnicodeWhitespaceCp(c)) return null;
    }
    return {
      variant: "uri",
      destination: inner,
      text: inner,
      end: close + 1
    };
  }
  return null;
}

// node_modules/nitpicky-md/dist/trace.js
function createRecorder() {
  const events = [];
  return {
    push(event) {
      if (events.length < 1e6) events.push(event);
    },
    get events() {
      return events;
    }
  };
}

// node_modules/nitpicky-md/dist/diagnostics.js
var RULES = {
  "fence-unclosed": {
    severity: "error",
    message: () => "fenced code block never closes",
    fix: (nm) => ({
      start: -1,
      end: -1,
      replacement: `
${nm.detail ?? "```"}`
    })
  },
  "fence-close-wrong-char": {
    severity: "error",
    message: () => "closing fence uses a different character than the opening fence"
  },
  "atx-missing-space": {
    severity: "error",
    message: () => "heading needs a space between the #s and the text",
    fix: (nm) => ({
      start: nm.offset + 1,
      end: nm.offset + 1,
      replacement: " "
    })
  },
  "emphasis-unclosed": {
    severity: "warn",
    message: (nm) => `unmatched ${nm.detail ?? "*"} delimiter: emphasis opened but never closed`
  },
  "link-inline-malformed": {
    severity: "error",
    message: () => "link syntax is broken: `](` found but no complete destination/title/`)` follows"
  },
  "link-reference-undefined": {
    severity: "error",
    message: () => "double-bracket link: the inner bracket never resolves, so it renders literally"
  },
  "table-delimiter-malformed": {
    severity: "error",
    message: () => "table delimiter row is malformed: cells must be `---` with optional `:` alignment"
  },
  "table-cell-count-mismatch": {
    severity: "error",
    message: (nm) => `delimiter row doesn't match the header row (${nm.detail ?? "cell counts differ"})`
  },
  "list-interrupt-needs-start-1": {
    severity: "info",
    message: () => "only lists starting at 1 can interrupt a paragraph (hard-wrapped numbers stay text)"
  },
  "raw-html-malformed": {
    severity: "warn",
    message: () => "this looks like an HTML tag but the syntax doesn't parse as one"
  }
};
function key(nm) {
  return `${nm.code}@${nm.offset}`;
}
function distillDiagnostics(nearMisses, source) {
  const doc = normalizeSource(source);
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const nm of nearMisses) {
    const k = key(nm);
    if (seen.has(k)) continue;
    seen.add(k);
    const rule = RULES[nm.code];
    if (!rule) continue;
    const start = positionAt(doc, nm.offset);
    const end = positionAt(doc, nm.offset + spanLength(nm));
    const diagnostic = {
      code: nm.code,
      severity: rule.severity,
      message: rule.message(nm, end),
      span: {
        start,
        end
      }
    };
    if (rule.fix) {
      const raw = rule.fix(nm);
      let fix = raw;
      if (nm.code === "fence-unclosed" && raw) fix = {
        start: doc.text.length,
        end: doc.text.length,
        replacement: raw.replacement
      };
      if (fix !== void 0 && fix.start >= 0) diagnostic.fix = fix;
    }
    out.push(diagnostic);
  }
  return out.sort((a, b) => a.span.start.offset - b.span.start.offset);
}
function spanLength(nm) {
  switch (nm.code) {
    case "fence-unclosed":
      return 3;
    case "atx-missing-space":
      return 1;
    case "fence-close-too-short":
      return (nm.detail ?? "```").length - 1;
    default:
      return 1;
  }
}

// node_modules/nitpicky-md/dist/api.js
bindRenderer((md, dialect) => render(md, { dialect }), (md, dialect) => parse(md, { dialect }));
function parse(md, options) {
  return parseFull(md, options).document;
}
function render(md, options) {
  return renderHtml(parse(md, options));
}
function analyze(md, options) {
  const { document, internals } = parseFull(md, options);
  return {
    document,
    diagnostics: distillDiagnostics(internals.nearMisses, md)
  };
}
function explain(md, position, options) {
  const { document, internals } = parseFull(md, {
    ...options,
    trace: true
  });
  const offset = resolvePosition(md, position);
  const pos = positionAt(normalizeSource(md), offset);
  return explainAt(document, internals.trace, offset, pos);
}
function parseFull(md, options) {
  const gfm = (options?.dialect ?? "commonmark") === "gfm";
  const recorder = options?.trace === true ? createRecorder() : void 0;
  const doc = normalizeSource(md);
  const blocks = parseBlocks(doc, gfm, recorder);
  runInlines(doc, blocks.root, blocks.refMap, gfm, blocks.nearMisses, recorder);
  return {
    document: blocks.root,
    internals: {
      refMap: blocks.refMap,
      nearMisses: blocks.nearMisses,
      trace: recorder ? recorder.events : []
    }
  };
}
function runInlines(doc, root, refs, gfm, nearMisses, trace) {
  const posAtDoc = (offset) => positionAt(doc, offset);
  const stack = [root];
  while (stack.length > 0) {
    const d = stack.pop();
    if (!d) continue;
    if (d.type === "paragraph" || d.type === "heading") {
      const lines = d.lines ?? [];
      if (lines.length > 0) {
        const lineMap = [];
        let at = 0;
        for (let i = 0; i < lines.length; i++) {
          const off = d.lineOffsets?.[i] ?? 0;
          const lineNo = d.lineNos?.[i] ?? 1;
          const docLine = doc.lines[lineNo - 1] ?? "";
          const lineStart = doc.lineStarts[lineNo - 1] ?? 0;
          lineMap.push({
            start: at,
            offset: off,
            lineNo,
            docLen: Math.max(0, docLine.length - (off - lineStart))
          });
          at += (lines[i] ?? "").length + 1;
        }
        const content = lines.join("\n");
        d.children = new InlineRun(doc, content, lineMap, refs, gfm, nearMisses, trace).parse();
      }
      d.lines = void 0;
      d.lineOffsets = void 0;
      d.lineNos = void 0;
    } else if (d.type === "table-row") {
      const cells = d.cells ?? [];
      const starts = d.cellStarts ?? cells.map(() => 0);
      const base = d.lineOffset ?? 0;
      const lineNo = d.lineNo ?? 1;
      const docLine = doc.lines[lineNo - 1] ?? "";
      const lineStart = doc.lineStarts[lineNo - 1] ?? 0;
      const kids = [];
      for (let i = 0; i < cells.length; i++) {
        const rawCell = cells[i] ?? "";
        const cell = rawCell.trim();
        const cellStart = starts[i] ?? 0;
        const lead = rawCell.length - rawCell.trimStart().length;
        const cellOffset = base + cellStart + lead;
        const lineMap = [{
          start: 0,
          offset: cellOffset,
          lineNo,
          docLen: Math.max(0, docLine.length - (cellOffset - lineStart))
        }];
        const run = new InlineRun(doc, cell, lineMap, refs, gfm, nearMisses, trace);
        const cellNode = {
          type: "table-cell",
          rule: "table-cell",
          span: {
            start: posAtDoc(cellOffset),
            end: posAtDoc(cellOffset + cell.length)
          },
          children: run.parse()
        };
        kids.push(cellNode);
      }
      d.children = kids;
      d.cells = void 0;
      d.cellStarts = void 0;
    } else {
      const kids = [...d.children ?? [], ...d.body ?? []];
      for (const k of kids) stack.push(k);
      if (d.header) stack.push(d.header);
    }
  }
}

// node_modules/dompurify/dist/purify.es.mjs
/*! @license DOMPurify 3.5.3 | (c) Cure53 and other contributors | Released under the Apache license 2.0 and Mozilla Public License 2.0 | github.com/cure53/DOMPurify/blob/3.5.3/LICENSE */
function _OverloadYield(e, d) {
  this.v = e, this.k = d;
}
function _arrayLikeToArray(r, a) {
  (null == a || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a); e < a; e++) n[e] = r[e];
  return n;
}
function _iterableToArrayLimit(r, l) {
  var t = null == r ? null : "undefined" != typeof Symbol && r[Symbol.iterator] || r["@@iterator"];
  if (Array.isArray(r) && (null == t || t === ("undefined" != typeof Symbol && [][Symbol.iterator]) || t === []["@@iterator"])) return r;
  if (null != t) {
    var e, n, i, a, o = [], u = true, f = false;
    try {
      if (i = (t = t.call(r)).next, 0 === l) {
        if (Object(t) !== t) return;
        u = false;
      } else for (; !(u = (e = i.call(t)).done) && (o.push(e.value), o.length !== l); u = true) ;
    } catch (r2) {
      f = true, n = r2;
    } finally {
      try {
        if (!u && null != (a = t.return) && (a = a.call(t), Object(a) !== a)) return;
      } finally {
        if (f) throw n;
      }
    }
    return o;
  }
}
function _nonIterableRest() {
  throw new TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
/*! regenerator-runtime -- Copyright (c) 2014-present, Facebook, Inc. -- license (MIT): https://github.com/babel/babel/blob/main/packages/babel-helpers/LICENSE */
function _slicedToArray(r, e) {
  return _iterableToArrayLimit(r, e) || _unsupportedIterableToArray(r, e) || _nonIterableRest();
}
function _unsupportedIterableToArray(r, a) {
  if (r) {
    if ("string" == typeof r) return _arrayLikeToArray(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return "Object" === t && r.constructor && (t = r.constructor.name), "Map" === t || "Set" === t ? Array.from(r) : "Arguments" === t || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray(r, a) : void 0;
  }
}
function AsyncGenerator(e) {
  var t, n;
  function resume(t2, n2) {
    try {
      var r = e[t2](n2), o = r.value, u = o instanceof _OverloadYield;
      Promise.resolve(u ? o.v : o).then(function(n3) {
        if (u) {
          var i = "return" === t2 && o.k ? t2 : "next";
          if (!o.k || n3.done) return resume(i, n3);
          n3 = e[i](n3).value;
        }
        settle(!!r.done, n3);
      }, function(e2) {
        resume("throw", e2);
      });
    } catch (e2) {
      settle(2, e2);
    }
  }
  function settle(e2, r) {
    2 === e2 ? t.reject(r) : t.resolve({
      value: r,
      done: e2
    }), (t = t.next) ? resume(t.key, t.arg) : n = null;
  }
  this._invoke = function(e2, r) {
    return new Promise(function(o, u) {
      var i = {
        key: e2,
        arg: r,
        resolve: o,
        reject: u,
        next: null
      };
      n ? n = n.next = i : (t = n = i, resume(e2, r));
    });
  }, "function" != typeof e.return && (this.return = void 0);
}
AsyncGenerator.prototype["function" == typeof Symbol && Symbol.asyncIterator || "@@asyncIterator"] = function() {
  return this;
}, AsyncGenerator.prototype.next = function(e) {
  return this._invoke("next", e);
}, AsyncGenerator.prototype.throw = function(e) {
  return this._invoke("throw", e);
}, AsyncGenerator.prototype.return = function(e) {
  return this._invoke("return", e);
};
var entries = Object.entries;
var objectKeys = Object.keys;
var setPrototypeOf = Object.setPrototypeOf;
var getPrototypeOf = Object.getPrototypeOf;
var getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
var freeze = Object.freeze;
var seal = Object.seal;
var create = Object.create;
var apply = Reflect.apply;
var construct = Reflect.construct;
var NODE_TYPE = {
  element: 1,
  text: 3,
  processingInstruction: 7,
  comment: 8,
  document: 9,
  documentFragment: 11
};
var arrayForEach = unapply(Array.prototype.forEach);
var arrayLastIndexOf = unapply(Array.prototype.lastIndexOf);
var arrayPop = unapply(Array.prototype.pop);
var arrayPush = unapply(Array.prototype.push);
var arraySlice = unapply(Array.prototype.slice);
var arraySplice = unapply(Array.prototype.splice);
var arrayIsArray = Array.isArray;
var setCreate = unconstruct(Set);
var setAdd = unapply(Set.prototype.add);
var setHas = unapply(Set.prototype.has);
var setDelete = unapply(Set.prototype.delete);
var mapCreate = unconstruct(Map);
var mapGet = unapply(Map.prototype.get);
var mapSet = unapply(Map.prototype.set);
var stringToLowerCase = unapply(String.prototype.toLowerCase);
var stringToString = unapply(String.prototype.toString);
var stringMatch = unapply(String.prototype.match);
var stringReplace = unapply(String.prototype.replace);
var stringIndexOf = unapply(String.prototype.indexOf);
var stringTrim = unapply(String.prototype.trim);
var numberToString = unapply(Number.prototype.toString);
var booleanToString = unapply(Boolean.prototype.toString);
var bigintToString = typeof BigInt === "undefined" ? null : unapply(BigInt.prototype.toString);
var symbolToString = typeof Symbol === "undefined" ? null : unapply(Symbol.prototype.toString);
var objectHasOwnProperty = unapply(Object.prototype.hasOwnProperty);
var objectToString = unapply(Object.prototype.toString);
var regExpTestRaw = RegExp.prototype.test;
var regExpTest = function regExpTest2(regExp, value) {
  if (regExp instanceof RegExp) regExp.lastIndex = 0;
  return apply(regExpTestRaw, regExp, [value]);
};
var typeErrorCreate = unconstruct(TypeError);
function unapply(func) {
  return function(thisArg) {
    for (var _len = arguments.length, args = new Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) args[_key - 1] = arguments[_key];
    return apply(func, thisArg, args);
  };
}
function unconstruct(Func) {
  return function() {
    for (var _len2 = arguments.length, args = new Array(_len2), _key2 = 0; _key2 < _len2; _key2++) args[_key2] = arguments[_key2];
    return construct(Func, args);
  };
}
function addToSet(set, array) {
  let transformCaseFunc = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : stringToLowerCase;
  setPrototypeOf(set, null);
  if (!arrayIsArray(array)) return set;
  let l = array.length;
  while (l--) {
    const element = array[l];
    set[typeof element === "string" ? transformCaseFunc(element) : element] = true;
  }
  return set;
}
function cleanArray(array) {
  const copy = [];
  for (let index = 0; index < array.length; index++) copy[index] = objectHasOwnProperty(array, index) ? array[index] : null;
  return copy;
}
function clone(object) {
  const newObject = create(null);
  for (const _ref of entries(object)) {
    var _ref2 = _slicedToArray(_ref, 2);
    const property = _ref2[0];
    const value = _ref2[1];
    if (arrayIsArray(value)) newObject[property] = cleanArray(value);
    else if (value && typeof value === "object" && value.constructor === Object) newObject[property] = clone(value);
    else newObject[property] = value;
  }
  return newObject;
}
function cloneSet(set) {
  const newSet = create(null);
  const keys = objectKeys(set);
  let l = keys.length;
  while (l--) newSet[keys[l]] = set[keys[l]];
  return newSet;
}
function stringifyValue(value) {
  switch (typeof value) {
    case "string":
      return value;
    case "number":
      return numberToString(value);
    case "boolean":
      return booleanToString(value);
    case "bigint":
      return bigintToString ? bigintToString(value) : "0";
    case "symbol":
      return symbolToString ? symbolToString(value) : "Symbol()";
    case "undefined":
      return objectToString(value);
    case "function":
    case "object": {
      if (value === null) return objectToString(value);
      const valueAsRecord = value;
      const valueToString = lookupGetter(valueAsRecord, "toString");
      if (typeof valueToString === "function") {
        const stringified = valueToString(valueAsRecord);
        return typeof stringified === "string" ? stringified : objectToString(stringified);
      }
      return objectToString(value);
    }
    default:
      return objectToString(value);
  }
}
function lookupGetter(object, prop) {
  while (object !== null) {
    const desc = getOwnPropertyDescriptor(object, prop);
    if (desc) {
      if (desc.get) return unapply(desc.get);
      if (typeof desc.value === "function") return unapply(desc.value);
    }
    object = getPrototypeOf(object);
  }
  function fallbackValue() {
    return null;
  }
  return fallbackValue;
}
function lookupAccessor(object, prop) {
  while (object !== null) {
    const desc = getOwnPropertyDescriptor(object, prop);
    if (desc) return desc.get ? unapply(desc.get) : null;
    object = getPrototypeOf(object);
  }
  return null;
}
function isRegex(value) {
  if (!value) return false;
  try {
    regExpTest(value, "");
    return true;
  } catch (_unused) {
    return false;
  }
}
var html$1 = freeze([
  "a",
  "abbr",
  "acronym",
  "address",
  "area",
  "article",
  "aside",
  "audio",
  "b",
  "bdi",
  "bdo",
  "big",
  "blink",
  "blockquote",
  "body",
  "br",
  "button",
  "canvas",
  "caption",
  "center",
  "cite",
  "code",
  "col",
  "colgroup",
  "content",
  "data",
  "datalist",
  "dd",
  "decorator",
  "del",
  "details",
  "dfn",
  "dialog",
  "dir",
  "div",
  "dl",
  "dt",
  "element",
  "em",
  "fieldset",
  "figcaption",
  "figure",
  "font",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "header",
  "hgroup",
  "hr",
  "html",
  "i",
  "img",
  "input",
  "ins",
  "kbd",
  "label",
  "legend",
  "li",
  "main",
  "map",
  "mark",
  "marquee",
  "menu",
  "menuitem",
  "meter",
  "nav",
  "nobr",
  "ol",
  "optgroup",
  "option",
  "output",
  "p",
  "picture",
  "pre",
  "progress",
  "q",
  "rp",
  "rt",
  "ruby",
  "s",
  "samp",
  "search",
  "section",
  "select",
  "shadow",
  "slot",
  "small",
  "source",
  "spacer",
  "span",
  "strike",
  "strong",
  "style",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "template",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "time",
  "tr",
  "track",
  "tt",
  "u",
  "ul",
  "var",
  "video",
  "wbr"
]);
var svg$1 = freeze([
  "svg",
  "a",
  "altglyph",
  "altglyphdef",
  "altglyphitem",
  "animatecolor",
  "animatemotion",
  "animatetransform",
  "circle",
  "clippath",
  "defs",
  "desc",
  "ellipse",
  "filter",
  "font",
  "g",
  "glyph",
  "glyphref",
  "hkern",
  "image",
  "line",
  "lineargradient",
  "marker",
  "mask",
  "metadata",
  "mpath",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "radialgradient",
  "rect",
  "stop",
  "style",
  "switch",
  "symbol",
  "text",
  "textpath",
  "title",
  "tref",
  "tspan",
  "view",
  "vkern"
]);
var svgFilters = freeze([
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feDistantLight",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feImage",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "fePointLight",
  "feSpecularLighting",
  "feSpotLight",
  "feTile",
  "feTurbulence"
]);
var svgDisallowed = freeze([
  "animate",
  "color-profile",
  "cursor",
  "discard",
  "font-face",
  "font-face-format",
  "font-face-name",
  "font-face-src",
  "font-face-uri",
  "foreignobject",
  "hatch",
  "hatchpath",
  "mesh",
  "meshgradient",
  "meshpatch",
  "meshrow",
  "missing-glyph",
  "script",
  "set",
  "solidcolor",
  "unknown",
  "use"
]);
var mathMl$1 = freeze([
  "math",
  "menclose",
  "merror",
  "mfenced",
  "mfrac",
  "mglyph",
  "mi",
  "mlabeledtr",
  "mmultiscripts",
  "mn",
  "mo",
  "mover",
  "mpadded",
  "mphantom",
  "mroot",
  "mrow",
  "ms",
  "mspace",
  "msqrt",
  "mstyle",
  "msub",
  "msup",
  "msubsup",
  "mtable",
  "mtd",
  "mtext",
  "mtr",
  "munder",
  "munderover",
  "mprescripts"
]);
var mathMlDisallowed = freeze([
  "maction",
  "maligngroup",
  "malignmark",
  "mlongdiv",
  "mscarries",
  "mscarry",
  "msgroup",
  "mstack",
  "msline",
  "msrow",
  "semantics",
  "annotation",
  "annotation-xml",
  "none"
]);
var text = freeze(["#text"]);
var html = freeze([
  "accept",
  "action",
  "align",
  "alt",
  "autocapitalize",
  "autocomplete",
  "autopictureinpicture",
  "autoplay",
  "background",
  "bgcolor",
  "border",
  "capture",
  "cellpadding",
  "cellspacing",
  "checked",
  "cite",
  "class",
  "clear",
  "color",
  "cols",
  "colspan",
  "command",
  "commandfor",
  "controls",
  "controlslist",
  "coords",
  "crossorigin",
  "datetime",
  "decoding",
  "default",
  "dir",
  "disabled",
  "disablepictureinpicture",
  "disableremoteplayback",
  "download",
  "draggable",
  "enctype",
  "enterkeyhint",
  "exportparts",
  "face",
  "for",
  "headers",
  "height",
  "hidden",
  "high",
  "href",
  "hreflang",
  "id",
  "inert",
  "inputmode",
  "integrity",
  "ismap",
  "kind",
  "label",
  "lang",
  "list",
  "loading",
  "loop",
  "low",
  "max",
  "maxlength",
  "media",
  "method",
  "min",
  "minlength",
  "multiple",
  "muted",
  "name",
  "nonce",
  "noshade",
  "novalidate",
  "nowrap",
  "open",
  "optimum",
  "part",
  "pattern",
  "placeholder",
  "playsinline",
  "popover",
  "popovertarget",
  "popovertargetaction",
  "poster",
  "preload",
  "pubdate",
  "radiogroup",
  "readonly",
  "rel",
  "required",
  "rev",
  "reversed",
  "role",
  "rows",
  "rowspan",
  "spellcheck",
  "scope",
  "selected",
  "shape",
  "size",
  "sizes",
  "slot",
  "span",
  "srclang",
  "start",
  "src",
  "srcset",
  "step",
  "style",
  "summary",
  "tabindex",
  "title",
  "translate",
  "type",
  "usemap",
  "valign",
  "value",
  "width",
  "wrap",
  "xmlns"
]);
var svg = freeze([
  "accent-height",
  "accumulate",
  "additive",
  "alignment-baseline",
  "amplitude",
  "ascent",
  "attributename",
  "attributetype",
  "azimuth",
  "basefrequency",
  "baseline-shift",
  "begin",
  "bias",
  "by",
  "class",
  "clip",
  "clippathunits",
  "clip-path",
  "clip-rule",
  "color",
  "color-interpolation",
  "color-interpolation-filters",
  "color-profile",
  "color-rendering",
  "cx",
  "cy",
  "d",
  "dx",
  "dy",
  "diffuseconstant",
  "direction",
  "display",
  "divisor",
  "dominant-baseline",
  "dur",
  "edgemode",
  "elevation",
  "end",
  "exponent",
  "fill",
  "fill-opacity",
  "fill-rule",
  "filter",
  "filterunits",
  "flood-color",
  "flood-opacity",
  "font-family",
  "font-size",
  "font-size-adjust",
  "font-stretch",
  "font-style",
  "font-variant",
  "font-weight",
  "fx",
  "fy",
  "g1",
  "g2",
  "glyph-name",
  "glyphref",
  "gradientunits",
  "gradienttransform",
  "height",
  "href",
  "id",
  "image-rendering",
  "in",
  "in2",
  "intercept",
  "k",
  "k1",
  "k2",
  "k3",
  "k4",
  "kerning",
  "keypoints",
  "keysplines",
  "keytimes",
  "lang",
  "lengthadjust",
  "letter-spacing",
  "kernelmatrix",
  "kernelunitlength",
  "lighting-color",
  "local",
  "marker-end",
  "marker-mid",
  "marker-start",
  "markerheight",
  "markerunits",
  "markerwidth",
  "maskcontentunits",
  "maskunits",
  "max",
  "mask",
  "mask-type",
  "media",
  "method",
  "mode",
  "min",
  "name",
  "numoctaves",
  "offset",
  "operator",
  "opacity",
  "order",
  "orient",
  "orientation",
  "origin",
  "overflow",
  "paint-order",
  "path",
  "pathlength",
  "patterncontentunits",
  "patterntransform",
  "patternunits",
  "pointer-events",
  "points",
  "preservealpha",
  "preserveaspectratio",
  "primitiveunits",
  "r",
  "rx",
  "ry",
  "radius",
  "refx",
  "refy",
  "repeatcount",
  "repeatdur",
  "restart",
  "result",
  "rotate",
  "scale",
  "seed",
  "shape-rendering",
  "slope",
  "specularconstant",
  "specularexponent",
  "spreadmethod",
  "startoffset",
  "stddeviation",
  "stitchtiles",
  "stop-color",
  "stop-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-opacity",
  "stroke",
  "stroke-width",
  "style",
  "surfacescale",
  "systemlanguage",
  "tabindex",
  "tablevalues",
  "targetx",
  "targety",
  "transform",
  "transform-origin",
  "text-anchor",
  "text-decoration",
  "text-orientation",
  "text-rendering",
  "textlength",
  "type",
  "u1",
  "u2",
  "unicode",
  "values",
  "vector-effect",
  "viewbox",
  "visibility",
  "version",
  "vert-adv-y",
  "vert-origin-x",
  "vert-origin-y",
  "width",
  "word-spacing",
  "wrap",
  "writing-mode",
  "xchannelselector",
  "ychannelselector",
  "x",
  "x1",
  "x2",
  "xmlns",
  "y",
  "y1",
  "y2",
  "z",
  "zoomandpan"
]);
var mathMl = freeze([
  "accent",
  "accentunder",
  "align",
  "bevelled",
  "close",
  "columnalign",
  "columnlines",
  "columnspacing",
  "columnspan",
  "denomalign",
  "depth",
  "dir",
  "display",
  "displaystyle",
  "encoding",
  "fence",
  "frame",
  "height",
  "href",
  "id",
  "largeop",
  "length",
  "linethickness",
  "lquote",
  "lspace",
  "mathbackground",
  "mathcolor",
  "mathsize",
  "mathvariant",
  "maxsize",
  "minsize",
  "movablelimits",
  "notation",
  "numalign",
  "open",
  "rowalign",
  "rowlines",
  "rowspacing",
  "rowspan",
  "rspace",
  "rquote",
  "scriptlevel",
  "scriptminsize",
  "scriptsizemultiplier",
  "selection",
  "separator",
  "separators",
  "stretchy",
  "subscriptshift",
  "supscriptshift",
  "symmetric",
  "voffset",
  "width",
  "xmlns"
]);
var xml = freeze([
  "xlink:href",
  "xml:id",
  "xlink:title",
  "xml:space",
  "xmlns:xlink"
]);
var MUSTACHE_EXPR = seal(/{{[\w\W]*|^[\w\W]*}}/g);
var ERB_EXPR = seal(/<%[\w\W]*|^[\w\W]*%>/g);
var TMPLIT_EXPR = seal(/\${[\w\W]*/g);
var TMPL_MARKER = seal(/{{|}}|\${|<%|%>/);
var TMPL_MARKER_TRAILING = seal(/[{}%$<]+$/g);
var NON_WHITESPACE = seal(/[^\t\n\f\r ]/);
var NUL = seal(/\u0000/g);
var DATA_ATTR = seal(/^data-[\-\w.\u00B7-\uFFFF]+$/);
var ARIA_ATTR = seal(/^aria-[\-\w]+$/);
var IS_ALLOWED_URI = seal(/^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i);
var IS_SCRIPT_OR_DATA = seal(/^(?:\w+script|data):/i);
var ATTR_WHITESPACE = seal(/[\u0000-\u0020\u00A0\u1680\u180E\u2000-\u2029\u205F\u3000]/g);
var DOCTYPE_NAME = seal(/^html$/i);
var CUSTOM_ELEMENT = seal(/^[a-z][.\w]*(-[.\w]+)+$/i);
var ELEMENT_MARKUP_PROBE = seal(/<[/\w!]/g);
var COMMENT_MARKUP_PROBE = seal(/<[/\w]/g);
var COMMENT_UNSAFE = seal(/<[/\w]|^-?>|--!?>|<!-$/g);
var FALLBACK_TAG_CLOSE = seal(/<\/no(script|embed|frames)/i);
var SELF_CLOSING_TAG = seal(/\/>/i);
var ATTR_VALUE_BREAKOUT = seal(/((--!?|])>)|<\/(style|script|title|xmp|textarea|noscript|iframe|noembed|noframes)/i);
var LEADING_WHITESPACE = seal(/^[\r\n\t ]+/);
var TMPL_NAME_CHARS = seal(/[{}$%<]/);
function createInPlaceSanitizer(env) {
  const getAttributes = env.getAttributes, getAttributeNode = env.getAttributeNode, getChildNodes = env.getChildNodes, getLastChild = env.getLastChild, getPreviousSibling = env.getPreviousSibling, getParentNode = env.getParentNode, getShadowRoot = env.getShadowRoot, removeChild = env.removeChild, MutationObserver = env.MutationObserver, readNodeType = env.readNodeType, readNodeName = env.readNodeName, isDocumentFragment = env.isDocumentFragment, stripAttributeNode = env.stripAttributeNode, isPatchLinkageAttribute = env.isPatchLinkageAttribute, transformCase = env.transformCase, isAllowedAttribute = env.isAllowedAttribute, isSafeForXml = env.isSafeForXml, getRemoved = env.getRemoved, createNodeIterator = env.createNodeIterator, sanitizeNode = env.sanitizeNode, runShadowNodeHooks = env.runShadowNodeHooks;
  let visitedNodes = null;
  let returnCounts = null;
  const saveTracking = function saveTracking2() {
    return {
      visitedNodes,
      returnCounts
    };
  };
  const startTracking = function startTracking2() {
    visitedNodes = setCreate();
    returnCounts = mapCreate();
  };
  const restoreTracking = function restoreTracking2(saved) {
    visitedNodes = saved.visitedNodes;
    returnCounts = saved.returnCounts;
  };
  const walkTree = function walkTree2(root, visit) {
    let intoShadow = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : false;
    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (visit(node) === false) continue;
      if (intoShadow && readNodeType(node) === NODE_TYPE.element) {
        const shadowRoot = getShadowRoot(node);
        if (isDocumentFragment(shadowRoot)) stack.push(shadowRoot);
      }
      let child = getLastChild(node);
      while (child) {
        stack.push(child);
        child = getPreviousSibling(child);
      }
    }
  };
  const stripAttributes = function stripAttributes2(element, keepAllowed) {
    const attributes = getAttributes(element);
    if (!attributes) return;
    for (let i = attributes.length - 1; i >= 0; --i) {
      const attribute = attributes[i];
      const name = attribute && attribute.name;
      if (typeof name === "string" && !(keepAllowed && isAllowedAttribute(name))) stripAttributeNode(element, attribute, name);
    }
  };
  const neutralizeSubtree = function neutralizeSubtree2(root) {
    walkTree(root, (node) => {
      if (readNodeType(node) === NODE_TYPE.element) stripAttributes(node, true);
    });
  };
  const removeChildren = function removeChildren2(parent) {
    const childNodes2 = getChildNodes(parent);
    if (childNodes2) arrayForEach(arraySlice(childNodes2), (child) => {
      try {
        removeChild(parent, child);
      } catch (_) {
      }
    });
  };
  const neutralizeRoot = function neutralizeRoot2(root) {
    walkTree(root, (node) => {
      if (readNodeType(node) === NODE_TYPE.element) stripAttributes(node, true);
    }, true);
    removeChildren(root);
    if (readNodeType(root) === NODE_TYPE.element) {
      stripAttributes(root, false);
      const shadowRoot = getShadowRoot(root);
      if (isDocumentFragment(shadowRoot)) removeChildren(shadowRoot);
    }
  };
  const collectLiveNodes = function collectLiveNodes2(root) {
    const nodes = [];
    walkTree(root, (node) => {
      nodes.push(node);
    }, true);
    return nodes;
  };
  const observeMirrorTargets = function observeMirrorTargets2(before) {
    let observer = null;
    if (!MutationObserver) return observer;
    arrayForEach(before, (node) => {
      if (readNodeType(node) === NODE_TYPE.element && transformCase(readNodeName(node)) === "selectedcontent") {
        observer = observer || new MutationObserver(() => void 0);
        observer.observe(node, { childList: true });
      }
    });
    return observer;
  };
  const neutralizeMirrorCopies = function neutralizeMirrorCopies2(observer) {
    arrayForEach(observer.takeRecords(), (record) => {
      arrayForEach(record.addedNodes, neutralizeSubtree);
      arrayForEach(record.removedNodes, neutralizeSubtree);
    });
    observer.disconnect();
  };
  const neutralizeEscapedElements = function neutralizeEscapedElements2(root, before) {
    const reachable = setCreate();
    arrayForEach(collectLiveNodes(root), (node) => {
      if (readNodeType(node) === NODE_TYPE.element) setAdd(reachable, node);
    });
    arrayForEach(before, (node) => {
      if (readNodeType(node) === NODE_TYPE.element && !setHas(reachable, node)) stripAttributes(node, true);
    });
  };
  const neutralizeDiscarded = function neutralizeDiscarded2(root, before) {
    let rootRemoved = false;
    arrayForEach(getRemoved(), (entry) => {
      if (objectHasOwnProperty(entry, "element")) {
        const element = entry.element;
        rootRemoved = rootRemoved || element === root;
        neutralizeSubtree(element);
      }
    });
    neutralizeEscapedElements(root, before);
    return rootRemoved;
  };
  const failClosed = function failClosed2(root, before) {
    neutralizeRoot(root);
    neutralizeDiscarded(root, before);
  };
  const MAX_UNVISITED_ROUNDS = 8;
  const TREE_KEPT_CHANGING = "the tree kept changing during in-place sanitization; refusing to return it";
  const markVisited = function markVisited2(node) {
    if (!visitedNodes) return;
    setAdd(visitedNodes, node);
    const returns = mapGet(returnCounts, node);
    if (returns === void 0) return;
    if (returns >= MAX_UNVISITED_ROUNDS) throw typeErrorCreate(TREE_KEPT_CHANGING);
    mapSet(returnCounts, node, returns + 1);
  };
  const unmarkVisited = function unmarkVisited2(node) {
    if (!visitedNodes) return;
    setDelete(visitedNodes, node);
    if (mapGet(returnCounts, node) === void 0) mapSet(returnCounts, node, 0);
  };
  const sanitizeUnvisitedIn = function sanitizeUnvisitedIn2(container, inShadow, root, original) {
    const iterator = createNodeIterator(container);
    let node;
    while (node = iterator.nextNode()) {
      if (!setHas(original, node) || setHas(visitedNodes, node)) continue;
      if (inShadow) runShadowNodeHooks(node);
      sanitizeNode(node, root);
    }
  };
  return {
    saveTracking,
    startTracking,
    restoreTracking,
    markVisited,
    unmarkVisited,
    neutralizeSubtree,
    neutralizePatchLinkage: function neutralizePatchLinkage(root) {
      if (!isSafeForXml()) return;
      walkTree(root, (node) => {
        const nodeType = readNodeType(node);
        if (nodeType === NODE_TYPE.processingInstruction || nodeType === NODE_TYPE.comment && regExpTest(COMMENT_MARKUP_PROBE, node.data)) {
          const parentNode = node === root ? null : getParentNode(node);
          if (parentNode) {
            arrayPush(getRemoved(), { element: node });
            removeChild(parentNode, node);
          }
          return false;
        }
        if (nodeType === NODE_TYPE.element) {
          const element = node;
          const patchsrc = getAttributeNode(element, "patchsrc");
          if (patchsrc) stripAttributeNode(element, patchsrc, "patchsrc");
          const linkage = getAttributeNode(element, "for");
          if (linkage && isPatchLinkageAttribute("for", transformCase(readNodeName(node)))) stripAttributeNode(element, linkage, "for");
        }
        return true;
      });
    },
    collectLiveNodes,
    observeMirrorTargets,
    neutralizeMirrorCopies,
    sanitizeUnvisitedNodes: function sanitizeUnvisitedNodes(root, before) {
      const visited = visitedNodes;
      let original = null;
      const getOriginal = () => {
        if (!original) {
          original = setCreate();
          arrayForEach(before, (beforeNode) => {
            setAdd(original, beforeNode);
          });
        }
        return original;
      };
      for (let round = 0; ; round++) {
        const live = collectLiveNodes(root);
        const containers = [root];
        let pending = false;
        arrayForEach(live, (node) => {
          if (readNodeType(node) === NODE_TYPE.documentFragment) arrayPush(containers, node);
          else if (!pending && !setHas(visited, node)) pending = setHas(getOriginal(), node);
        });
        if (!pending) return;
        if (round >= MAX_UNVISITED_ROUNDS) throw typeErrorCreate(TREE_KEPT_CHANGING);
        arrayForEach(containers, (container, index) => {
          sanitizeUnvisitedIn(container, index > 0, root, getOriginal());
        });
      }
    },
    neutralizeDiscarded,
    failClosed
  };
}
var LITERAL_TEXT_ELEMENTS = freeze(addToSet({}, [
  "style",
  "script",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
  "noscript"
]));
var ESCAPABLE_TEXT_ELEMENTS = freeze(addToSet({}, ["textarea", "title"]));
var VOID_ELEMENTS = freeze(addToSet({}, [
  "area",
  "base",
  "basefont",
  "bgsound",
  "br",
  "col",
  "embed",
  "frame",
  "hr",
  "img",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
]));
var getGlobal = function getGlobal2() {
  return typeof window === "undefined" ? null : window;
};
var _createTrustedTypesPolicy = function _createTrustedTypesPolicy2(trustedTypes, purifyHostElement) {
  if (typeof trustedTypes !== "object" || typeof trustedTypes.createPolicy !== "function") return null;
  let suffix = null;
  const ATTR_NAME = "data-tt-policy-suffix";
  if (purifyHostElement && purifyHostElement.hasAttribute(ATTR_NAME)) suffix = purifyHostElement.getAttribute(ATTR_NAME);
  const policyName = "dompurify" + (suffix ? "#" + suffix : "");
  try {
    return trustedTypes.createPolicy(policyName, {
      createHTML(html2) {
        return html2;
      },
      createScriptURL(scriptUrl) {
        return scriptUrl;
      }
    });
  } catch (_) {
    console.warn("TrustedTypes policy " + policyName + " could not be created.");
    return null;
  }
};
var _createHooksMap = function _createHooksMap2() {
  return {
    afterSanitizeAttributes: [],
    afterSanitizeElements: [],
    afterSanitizeShadowDOM: [],
    beforeSanitizeAttributes: [],
    beforeSanitizeElements: [],
    beforeSanitizeShadowDOM: [],
    uponSanitizeAttribute: [],
    uponSanitizeElement: [],
    uponSanitizeShadowNode: []
  };
};
var _resolveSetOption = function _resolveSetOption2(cfg, key2, fallback, options) {
  const base = objectHasOwnProperty(options, "base") ? options.base : null;
  return objectHasOwnProperty(cfg, key2) && arrayIsArray(cfg[key2]) ? addToSet(base ? cloneSet(base) : {}, cfg[key2], options.transform) : fallback;
};
var _resolveObjectOption = function _resolveObjectOption2(cfg, key2, fallback) {
  const value = objectHasOwnProperty(cfg, key2) ? cfg[key2] : void 0;
  return value && typeof value === "object" ? clone(value) : fallback;
};
function createDOMPurify() {
  let window2 = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : getGlobal();
  const DOMPurify = (root) => createDOMPurify(root);
  DOMPurify.version = "3.5.3";
  DOMPurify.removed = [];
  if (!window2 || !window2.document || window2.document.nodeType !== NODE_TYPE.document || !window2.Element) {
    DOMPurify.isSupported = false;
    return DOMPurify;
  }
  let document = window2.document;
  const originalDocument = document;
  const HTMLTemplateElement = window2.HTMLTemplateElement, Node = window2.Node, Element = window2.Element, NodeFilter = window2.NodeFilter, DOMParser = window2.DOMParser, MutationObserver = window2.MutationObserver, trustedTypes = window2.trustedTypes;
  const ElementPrototype = Element.prototype;
  const removeChild = lookupGetter(ElementPrototype, "removeChild");
  const removeAttributeNode = lookupGetter(ElementPrototype, "removeAttributeNode");
  const getAttributeNode = lookupGetter(ElementPrototype, "getAttributeNode");
  const getNextSibling = lookupGetter(ElementPrototype, "nextSibling");
  const closest = lookupGetter(ElementPrototype, "closest");
  const getChildNodes = lookupGetter(ElementPrototype, "childNodes");
  const getLastChild = lookupGetter(ElementPrototype, "lastChild");
  const getPreviousSibling = lookupGetter(ElementPrototype, "previousSibling");
  const getParentNode = lookupGetter(ElementPrototype, "parentNode");
  const getShadowRoot = lookupGetter(ElementPrototype, "shadowRoot");
  const getAttributes = lookupGetter(ElementPrototype, "attributes");
  const getLocalName = lookupGetter(ElementPrototype, "localName");
  const getNodeType = Node && Node.prototype ? lookupGetter(Node.prototype, "nodeType") : null;
  const getNodeName = Node && Node.prototype ? lookupGetter(Node.prototype, "nodeName") : null;
  const getOwnerDocument = Node && Node.prototype ? lookupGetter(Node.prototype, "ownerDocument") : null;
  const _readNodeType = function _readNodeType2(node) {
    return getNodeType ? getNodeType(node) : node.nodeType;
  };
  const _readNodeName = function _readNodeName2(node) {
    return getNodeName ? getNodeName(node) : node.nodeName;
  };
  const hostScript = originalDocument.currentScript;
  const currentScript = hostScript && getNodeName && stringToLowerCase(getNodeName(hostScript)) === "script" ? hostScript : null;
  const getNamespaceURI = lookupAccessor(ElementPrototype, "namespaceURI");
  const _readNamespaceURI = function _readNamespaceURI2(element) {
    return getNamespaceURI ? getNamespaceURI(element) : element.namespaceURI;
  };
  const _readAttributes = function _readAttributes2(node) {
    return _readNodeType(node) === NODE_TYPE.element ? getAttributes(node) : null;
  };
  if (typeof HTMLTemplateElement === "function") {
    const template = document.createElement("template");
    if (template.content && template.content.ownerDocument) document = template.content.ownerDocument;
  }
  let trustedTypesPolicy;
  let emptyHTML = "";
  let defaultTrustedTypesPolicy;
  let defaultTrustedTypesPolicyResolved = false;
  let IN_TRUSTED_TYPES_POLICY = 0;
  const _assertNotInTrustedTypesPolicy = function _assertNotInTrustedTypesPolicy2() {
    if (IN_TRUSTED_TYPES_POLICY > 0) throw typeErrorCreate('A configured TRUSTED_TYPES_POLICY callback (createHTML or createScriptURL) must not call DOMPurify.sanitize, as that causes infinite recursion. Do not pass a policy whose callbacks wrap DOMPurify as TRUSTED_TYPES_POLICY; see the "DOMPurify and Trusted Types" section of the README.');
  };
  const _callTrustedTypesPolicy = function _callTrustedTypesPolicy2(method, value) {
    _assertNotInTrustedTypesPolicy();
    IN_TRUSTED_TYPES_POLICY++;
    try {
      return trustedTypesPolicy[method](value);
    } finally {
      IN_TRUSTED_TYPES_POLICY--;
    }
  };
  const _createTrustedHTML = function _createTrustedHTML2(html2) {
    return _callTrustedTypesPolicy("createHTML", html2);
  };
  const _createTrustedScriptURL = function _createTrustedScriptURL2(scriptUrl) {
    return _callTrustedTypesPolicy("createScriptURL", scriptUrl);
  };
  const _signOutput = function _signOutput2(html2) {
    return trustedTypesPolicy && RETURN_TRUSTED_TYPE ? _createTrustedHTML(html2) : html2;
  };
  const _getDefaultTrustedTypesPolicy = function _getDefaultTrustedTypesPolicy2() {
    if (!defaultTrustedTypesPolicyResolved) {
      defaultTrustedTypesPolicy = _createTrustedTypesPolicy(trustedTypes, currentScript);
      defaultTrustedTypesPolicyResolved = true;
    }
    return defaultTrustedTypesPolicy;
  };
  const _document = document, implementation = _document.implementation, createNodeIterator = _document.createNodeIterator, createDocumentFragment = _document.createDocumentFragment, getElementsByTagName = _document.getElementsByTagName;
  const importNode = originalDocument.importNode, createElementNS = originalDocument.createElementNS;
  let hooks = _createHooksMap();
  DOMPurify.isSupported = Boolean(implementation) && typeof implementation.createDocument === "function";
  const MUSTACHE_EXPR$1 = MUSTACHE_EXPR, ERB_EXPR$1 = ERB_EXPR, TMPLIT_EXPR$1 = TMPLIT_EXPR, DATA_ATTR$1 = DATA_ATTR, ARIA_ATTR$1 = ARIA_ATTR, IS_SCRIPT_OR_DATA$1 = IS_SCRIPT_OR_DATA, ATTR_WHITESPACE$1 = ATTR_WHITESPACE, CUSTOM_ELEMENT$1 = CUSTOM_ELEMENT;
  let IS_ALLOWED_URI$1 = IS_ALLOWED_URI;
  let ALLOWED_TAGS = null;
  const DEFAULT_ALLOWED_TAGS = addToSet({}, [
    ...html$1,
    ...svg$1,
    ...svgFilters,
    ...mathMl$1,
    ...text
  ]);
  let ALLOWED_ATTR = null;
  const DEFAULT_ALLOWED_ATTR = addToSet({}, [
    ...html,
    ...svg,
    ...mathMl,
    ...xml
  ]);
  let CUSTOM_ELEMENT_HANDLING = null;
  let FORBID_TAGS = null;
  let FORBID_ATTR = null;
  let extraTagCheck = null;
  let extraAttrCheck = null;
  let ALLOW_ARIA_ATTR = true;
  let ALLOW_DATA_ATTR = true;
  let ALLOW_UNKNOWN_PROTOCOLS = false;
  let ALLOW_SELF_CLOSE_IN_ATTR = true;
  let SAFE_FOR_TEMPLATES = false;
  let SAFE_FOR_XML = true;
  let WHOLE_DOCUMENT = false;
  let SET_CONFIG = false;
  let SET_CONFIG_ALLOWED_TAGS = null;
  let SET_CONFIG_ALLOWED_ATTR = null;
  let FORCE_BODY = false;
  let RETURN_DOM = false;
  let RETURN_DOM_FRAGMENT = false;
  let RETURN_TRUSTED_TYPE = false;
  let SANITIZE_DOM = true;
  let SANITIZE_NAMED_PROPS = false;
  const SANITIZE_NAMED_PROPS_PREFIX = "user-content-";
  let KEEP_CONTENT = true;
  let IN_PLACE = false;
  let SANITIZED_SHADOW_ROOTS = null;
  let USE_PROFILES = false;
  let FORBID_CONTENTS = null;
  const DEFAULT_FORBID_CONTENTS = addToSet({}, [
    "annotation-xml",
    "audio",
    "colgroup",
    "desc",
    "foreignobject",
    "head",
    "iframe",
    "math",
    "mi",
    "mn",
    "mo",
    "ms",
    "mtext",
    "noembed",
    "noframes",
    "noscript",
    "plaintext",
    "script",
    "selectedcontent",
    "style",
    "svg",
    "template",
    "thead",
    "title",
    "video",
    "xmp"
  ]);
  let DATA_URI_TAGS = null;
  const DEFAULT_DATA_URI_TAGS = addToSet({}, [
    "audio",
    "video",
    "img",
    "source",
    "image",
    "track"
  ]);
  let URI_SAFE_ATTRIBUTES = null;
  const DEFAULT_URI_SAFE_ATTRIBUTES = addToSet({}, [
    "alt",
    "class",
    "for",
    "id",
    "label",
    "name",
    "pattern",
    "placeholder",
    "role",
    "summary",
    "title",
    "value",
    "style",
    "xmlns"
  ]);
  const MATHML_NAMESPACE = "http://www.w3.org/1998/Math/MathML";
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
  const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
  let NAMESPACE = HTML_NAMESPACE;
  let ALLOWED_NAMESPACES = null;
  const DEFAULT_ALLOWED_NAMESPACES = addToSet({}, [
    MATHML_NAMESPACE,
    SVG_NAMESPACE,
    HTML_NAMESPACE
  ], stringToString);
  const DEFAULT_MATHML_TEXT_INTEGRATION_POINTS = freeze(addToSet({}, [
    "mi",
    "mo",
    "mn",
    "ms",
    "mtext"
  ]));
  let MATHML_TEXT_INTEGRATION_POINTS = null;
  const DEFAULT_HTML_INTEGRATION_POINTS = freeze(addToSet({}, ["annotation-xml"]));
  let HTML_INTEGRATION_POINTS = null;
  const DEFAULT_CUSTOM_ELEMENT_HANDLING = freeze(create(null));
  const COMMON_SVG_AND_HTML_ELEMENTS = addToSet({}, [
    "title",
    "style",
    "font",
    "a",
    "script"
  ]);
  let PARSER_MEDIA_TYPE = null;
  const SUPPORTED_PARSER_MEDIA_TYPES = ["application/xhtml+xml", "text/html"];
  const DEFAULT_PARSER_MEDIA_TYPE = "text/html";
  let transformCaseFunc = null;
  let CONFIG = null;
  let ACTIVE_CONFIG = null;
  const formElement = document.createElement("form");
  const isRegexOrFunction = function isRegexOrFunction2(testValue) {
    return testValue instanceof RegExp || testValue instanceof Function;
  };
  const _parseConfig = function _parseConfig2() {
    let cfg = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : {};
    if (!cfg || typeof cfg !== "object") cfg = {};
    cfg = clone(cfg);
    PARSER_MEDIA_TYPE = SUPPORTED_PARSER_MEDIA_TYPES.indexOf(cfg.PARSER_MEDIA_TYPE) === -1 ? DEFAULT_PARSER_MEDIA_TYPE : cfg.PARSER_MEDIA_TYPE;
    transformCaseFunc = PARSER_MEDIA_TYPE === "application/xhtml+xml" ? stringToString : stringToLowerCase;
    ALLOWED_TAGS = _resolveSetOption(cfg, "ALLOWED_TAGS", DEFAULT_ALLOWED_TAGS, { transform: transformCaseFunc });
    ALLOWED_ATTR = _resolveSetOption(cfg, "ALLOWED_ATTR", DEFAULT_ALLOWED_ATTR, { transform: transformCaseFunc });
    ALLOWED_NAMESPACES = _resolveSetOption(cfg, "ALLOWED_NAMESPACES", DEFAULT_ALLOWED_NAMESPACES, { transform: stringToString });
    URI_SAFE_ATTRIBUTES = _resolveSetOption(cfg, "ADD_URI_SAFE_ATTR", DEFAULT_URI_SAFE_ATTRIBUTES, {
      transform: transformCaseFunc,
      base: DEFAULT_URI_SAFE_ATTRIBUTES
    });
    DATA_URI_TAGS = _resolveSetOption(cfg, "ADD_DATA_URI_TAGS", DEFAULT_DATA_URI_TAGS, {
      transform: transformCaseFunc,
      base: DEFAULT_DATA_URI_TAGS
    });
    FORBID_CONTENTS = _resolveSetOption(cfg, "FORBID_CONTENTS", DEFAULT_FORBID_CONTENTS, { transform: transformCaseFunc });
    FORBID_TAGS = _resolveSetOption(cfg, "FORBID_TAGS", create(null), { transform: transformCaseFunc });
    FORBID_ATTR = _resolveSetOption(cfg, "FORBID_ATTR", create(null), { transform: transformCaseFunc });
    USE_PROFILES = objectHasOwnProperty(cfg, "USE_PROFILES") ? cfg.USE_PROFILES && typeof cfg.USE_PROFILES === "object" ? clone(cfg.USE_PROFILES) : cfg.USE_PROFILES : false;
    ALLOW_ARIA_ATTR = cfg.ALLOW_ARIA_ATTR !== false;
    ALLOW_DATA_ATTR = cfg.ALLOW_DATA_ATTR !== false;
    ALLOW_UNKNOWN_PROTOCOLS = cfg.ALLOW_UNKNOWN_PROTOCOLS || false;
    ALLOW_SELF_CLOSE_IN_ATTR = cfg.ALLOW_SELF_CLOSE_IN_ATTR !== false;
    SAFE_FOR_TEMPLATES = cfg.SAFE_FOR_TEMPLATES || false;
    SAFE_FOR_XML = cfg.SAFE_FOR_XML !== false;
    WHOLE_DOCUMENT = cfg.WHOLE_DOCUMENT || false;
    RETURN_DOM = cfg.RETURN_DOM || false;
    RETURN_DOM_FRAGMENT = cfg.RETURN_DOM_FRAGMENT || false;
    RETURN_TRUSTED_TYPE = cfg.RETURN_TRUSTED_TYPE || false;
    FORCE_BODY = cfg.FORCE_BODY || false;
    SANITIZE_DOM = cfg.SANITIZE_DOM !== false;
    SANITIZE_NAMED_PROPS = cfg.SANITIZE_NAMED_PROPS || false;
    KEEP_CONTENT = cfg.KEEP_CONTENT !== false;
    IN_PLACE = cfg.IN_PLACE || false;
    IS_ALLOWED_URI$1 = isRegex(cfg.ALLOWED_URI_REGEXP) ? cfg.ALLOWED_URI_REGEXP : IS_ALLOWED_URI;
    NAMESPACE = typeof cfg.NAMESPACE === "string" ? cfg.NAMESPACE : HTML_NAMESPACE;
    MATHML_TEXT_INTEGRATION_POINTS = _resolveObjectOption(cfg, "MATHML_TEXT_INTEGRATION_POINTS", DEFAULT_MATHML_TEXT_INTEGRATION_POINTS);
    HTML_INTEGRATION_POINTS = _resolveObjectOption(cfg, "HTML_INTEGRATION_POINTS", DEFAULT_HTML_INTEGRATION_POINTS);
    const customElementHandling = _resolveObjectOption(cfg, "CUSTOM_ELEMENT_HANDLING", DEFAULT_CUSTOM_ELEMENT_HANDLING);
    CUSTOM_ELEMENT_HANDLING = create(null);
    if (objectHasOwnProperty(customElementHandling, "tagNameCheck") && isRegexOrFunction(customElementHandling.tagNameCheck)) CUSTOM_ELEMENT_HANDLING.tagNameCheck = customElementHandling.tagNameCheck;
    if (objectHasOwnProperty(customElementHandling, "attributeNameCheck") && isRegexOrFunction(customElementHandling.attributeNameCheck)) CUSTOM_ELEMENT_HANDLING.attributeNameCheck = customElementHandling.attributeNameCheck;
    if (objectHasOwnProperty(customElementHandling, "allowCustomizedBuiltInElements") && typeof customElementHandling.allowCustomizedBuiltInElements === "boolean") CUSTOM_ELEMENT_HANDLING.allowCustomizedBuiltInElements = customElementHandling.allowCustomizedBuiltInElements;
    seal(CUSTOM_ELEMENT_HANDLING);
    if (SAFE_FOR_TEMPLATES) ALLOW_DATA_ATTR = false;
    if (RETURN_DOM_FRAGMENT) RETURN_DOM = true;
    if (USE_PROFILES) {
      if ((objectHasOwnProperty(cfg, "ALLOWED_TAGS") || objectHasOwnProperty(cfg, "ALLOWED_ATTR")) && typeof console !== "undefined" && typeof console.warn === "function") console.warn("DOMPurify: USE_PROFILES overrides ALLOWED_TAGS and ALLOWED_ATTR. Do not use these options together.");
      ALLOWED_TAGS = addToSet({}, text);
      ALLOWED_ATTR = create(null);
      if (USE_PROFILES.html === true) {
        addToSet(ALLOWED_TAGS, html$1);
        addToSet(ALLOWED_ATTR, html);
      }
      if (USE_PROFILES.svg === true) {
        addToSet(ALLOWED_TAGS, svg$1);
        addToSet(ALLOWED_ATTR, svg);
        addToSet(ALLOWED_ATTR, xml);
      }
      if (USE_PROFILES.svgFilters === true) {
        addToSet(ALLOWED_TAGS, svgFilters);
        addToSet(ALLOWED_ATTR, svg);
        addToSet(ALLOWED_ATTR, xml);
      }
      if (USE_PROFILES.mathMl === true) {
        addToSet(ALLOWED_TAGS, mathMl$1);
        addToSet(ALLOWED_ATTR, mathMl);
        addToSet(ALLOWED_ATTR, xml);
      }
    }
    extraTagCheck = null;
    extraAttrCheck = null;
    if (objectHasOwnProperty(cfg, "ADD_TAGS")) {
      if (typeof cfg.ADD_TAGS === "function") extraTagCheck = cfg.ADD_TAGS;
      else if (arrayIsArray(cfg.ADD_TAGS)) {
        if (ALLOWED_TAGS === DEFAULT_ALLOWED_TAGS) ALLOWED_TAGS = cloneSet(ALLOWED_TAGS);
        addToSet(ALLOWED_TAGS, cfg.ADD_TAGS, transformCaseFunc);
      }
    }
    if (objectHasOwnProperty(cfg, "ADD_ATTR")) {
      if (typeof cfg.ADD_ATTR === "function") extraAttrCheck = cfg.ADD_ATTR;
      else if (arrayIsArray(cfg.ADD_ATTR)) {
        if (ALLOWED_ATTR === DEFAULT_ALLOWED_ATTR) ALLOWED_ATTR = cloneSet(ALLOWED_ATTR);
        addToSet(ALLOWED_ATTR, cfg.ADD_ATTR, transformCaseFunc);
      }
    }
    if (objectHasOwnProperty(cfg, "ADD_FORBID_CONTENTS") && arrayIsArray(cfg.ADD_FORBID_CONTENTS)) {
      if (FORBID_CONTENTS === DEFAULT_FORBID_CONTENTS) FORBID_CONTENTS = cloneSet(FORBID_CONTENTS);
      addToSet(FORBID_CONTENTS, cfg.ADD_FORBID_CONTENTS, transformCaseFunc);
    }
    if (KEEP_CONTENT) ALLOWED_TAGS["#text"] = true;
    if (WHOLE_DOCUMENT) addToSet(ALLOWED_TAGS, [
      "html",
      "head",
      "body"
    ]);
    if (ALLOWED_TAGS.table) {
      ALLOWED_TAGS.tbody = true;
      delete FORBID_TAGS.tbody;
    }
    if (cfg.TRUSTED_TYPES_POLICY) {
      if (typeof cfg.TRUSTED_TYPES_POLICY.createHTML !== "function") throw typeErrorCreate('TRUSTED_TYPES_POLICY configuration option must provide a "createHTML" hook.');
      if (typeof cfg.TRUSTED_TYPES_POLICY.createScriptURL !== "function") throw typeErrorCreate('TRUSTED_TYPES_POLICY configuration option must provide a "createScriptURL" hook.');
      const previousTrustedTypesPolicy = trustedTypesPolicy;
      trustedTypesPolicy = cfg.TRUSTED_TYPES_POLICY;
      try {
        emptyHTML = _createTrustedHTML("");
      } catch (error) {
        trustedTypesPolicy = previousTrustedTypesPolicy;
        throw error;
      }
    } else if (cfg.TRUSTED_TYPES_POLICY === null) {
      trustedTypesPolicy = void 0;
      emptyHTML = "";
    } else {
      if (trustedTypesPolicy === void 0) trustedTypesPolicy = _getDefaultTrustedTypesPolicy();
      if (trustedTypesPolicy && typeof emptyHTML === "string") emptyHTML = _createTrustedHTML("");
    }
    CONFIG = freeze(cfg);
  };
  const ALL_SVG_TAGS = addToSet({}, [
    ...svg$1,
    ...svgFilters,
    ...svgDisallowed
  ]);
  const ALL_MATHML_TAGS = addToSet({}, [...mathMl$1, ...mathMlDisallowed]);
  const _checkSvgNamespace = function _checkSvgNamespace2(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === HTML_NAMESPACE) return tagName === "svg";
    if (parentNamespace === MATHML_NAMESPACE) return tagName === "svg" && (parentTagName === "annotation-xml" || MATHML_TEXT_INTEGRATION_POINTS[parentTagName]);
    return Boolean(ALL_SVG_TAGS[tagName]);
  };
  const _checkMathMlNamespace = function _checkMathMlNamespace2(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === HTML_NAMESPACE) return tagName === "math";
    if (parentNamespace === SVG_NAMESPACE) return tagName === "math" && HTML_INTEGRATION_POINTS[parentTagName];
    return Boolean(ALL_MATHML_TAGS[tagName]);
  };
  const _checkHtmlNamespace = function _checkHtmlNamespace2(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === SVG_NAMESPACE && !HTML_INTEGRATION_POINTS[parentTagName]) return false;
    if (parentNamespace === MATHML_NAMESPACE && !MATHML_TEXT_INTEGRATION_POINTS[parentTagName]) return false;
    return !ALL_MATHML_TAGS[tagName] && (COMMON_SVG_AND_HTML_ELEMENTS[tagName] || !ALL_SVG_TAGS[tagName]);
  };
  const _hasDisallowedLocalName = function _hasDisallowedLocalName2(element) {
    const localName = getLocalName(element);
    if (typeof localName !== "string") return false;
    const localTag = transformCaseFunc(localName);
    if (localTag === transformCaseFunc(_readNodeName(element)) || !DEFAULT_ALLOWED_NAMESPACES[_readNamespaceURI(element)]) return false;
    return Boolean(FORBID_TAGS[localTag] || !ALLOWED_TAGS[localTag] && !(extraTagCheck && extraTagCheck(localTag)));
  };
  const _checkValidNamespace = function _checkValidNamespace2(element) {
    if (_hasDisallowedLocalName(element)) return false;
    const elementNamespace = _readNamespaceURI(element);
    const tagName = stringToLowerCase(_readNodeName(element));
    const parentNode = getParentNode(element);
    let parentNamespace = NAMESPACE;
    let parentTagName = "template";
    if (parentNode && _readNodeType(parentNode) === NODE_TYPE.element) {
      parentNamespace = _readNamespaceURI(parentNode);
      parentTagName = stringToLowerCase(_readNodeName(parentNode));
    }
    if (!ALLOWED_NAMESPACES[elementNamespace]) return false;
    if (elementNamespace === SVG_NAMESPACE) return _checkSvgNamespace(tagName, parentNamespace, parentTagName);
    if (elementNamespace === MATHML_NAMESPACE) return _checkMathMlNamespace(tagName, parentNamespace, parentTagName);
    if (elementNamespace === HTML_NAMESPACE) return _checkHtmlNamespace(tagName, parentNamespace, parentTagName);
    return PARSER_MEDIA_TYPE === "application/xhtml+xml";
  };
  const _forceRemove = function _forceRemove2(node) {
    arrayPush(DOMPurify.removed, { element: node });
    inPlaceTree.unmarkVisited(node);
    const parentNode = node ? getParentNode(node) : null;
    if (!parentNode) throw typeErrorCreate("a node selected for removal could not be detached from its tree and cannot be safely returned; refusing to sanitize in place");
    removeChild(parentNode, node);
  };
  const _stripAttributeNode = function _stripAttributeNode2(element, attribute, name) {
    try {
      removeAttributeNode(element, attribute);
    } catch (_) {
      try {
        element.removeAttribute(name);
      } catch (_2) {
      }
    }
  };
  const _removeAttribute = function _removeAttribute2(name, element, attr) {
    if (!attr) try {
      attr = getAttributeNode(element, name);
    } catch (_) {
      attr = null;
    }
    arrayPush(DOMPurify.removed, {
      attribute: attr || null,
      from: element
    });
    if (attr) _stripAttributeNode(element, attr, name);
    else try {
      element.removeAttribute(name);
    } catch (_) {
    }
    if (name === "is") {
      if (RETURN_DOM || RETURN_DOM_FRAGMENT) try {
        _forceRemove(element);
      } catch (_) {
      }
      else try {
        element.setAttribute(name, "");
      } catch (_) {
      }
    }
  };
  const _isPatchLinkageAttribute = function _isPatchLinkageAttribute2(lcName, lcTag) {
    if (!SAFE_FOR_XML) return false;
    if (lcName === "patchsrc") return true;
    return lcName === "for" && lcTag !== "label" && lcTag !== "output";
  };
  const inPlaceTree = createInPlaceSanitizer({
    getAttributes,
    getAttributeNode,
    getChildNodes,
    getLastChild,
    getPreviousSibling,
    getParentNode,
    getShadowRoot,
    removeChild,
    MutationObserver,
    readNodeType: _readNodeType,
    readNodeName: _readNodeName,
    isDocumentFragment: (value) => _isDocumentFragment(value),
    stripAttributeNode: _stripAttributeNode,
    isPatchLinkageAttribute: _isPatchLinkageAttribute,
    transformCase: (name) => transformCaseFunc(name),
    isAllowedAttribute: (name) => Boolean(ALLOWED_ATTR[transformCaseFunc(name)]),
    isSafeForXml: () => SAFE_FOR_XML,
    getRemoved: () => DOMPurify.removed,
    createNodeIterator: (root) => _createNodeIterator(root),
    sanitizeNode(node, root) {
      _sanitizeNode(node, root);
    },
    runShadowNodeHooks(node) {
      _executeHooks(hooks.uponSanitizeShadowNode, node, null);
    }
  });
  const _removeForceBodyMarker = function _removeForceBodyMarker2(body) {
    const marker = getChildNodes(body)[0];
    if (marker && stringToLowerCase(_readNodeName(marker)) === "remove") _forceRemove(marker);
  };
  const _initDocument = function _initDocument2(dirty) {
    let doc = null;
    let leadingWhitespace = null;
    if (FORCE_BODY) dirty = "<remove></remove>" + dirty;
    else {
      const matches = stringMatch(dirty, LEADING_WHITESPACE);
      leadingWhitespace = matches && matches[0];
    }
    if (PARSER_MEDIA_TYPE === "application/xhtml+xml" && NAMESPACE === HTML_NAMESPACE) dirty = '<html xmlns="http://www.w3.org/1999/xhtml"><head></head><body>' + dirty + "</body></html>";
    const dirtyPayload = trustedTypesPolicy ? _createTrustedHTML(dirty) : dirty;
    if (NAMESPACE === HTML_NAMESPACE) try {
      doc = new DOMParser().parseFromString(dirtyPayload, PARSER_MEDIA_TYPE);
    } catch (_) {
    }
    if (!doc || !doc.documentElement) {
      doc = implementation.createDocument(NAMESPACE, "template", null);
      try {
        doc.documentElement.innerHTML = dirtyPayload;
      } catch (_) {
      }
    }
    const body = doc.body || doc.documentElement;
    if (FORCE_BODY) _removeForceBodyMarker(body);
    if (dirty && leadingWhitespace) body.insertBefore(document.createTextNode(leadingWhitespace), body.childNodes[0] || null);
    if (NAMESPACE === HTML_NAMESPACE) return getElementsByTagName.call(doc, WHOLE_DOCUMENT ? "html" : "body")[0];
    return WHOLE_DOCUMENT ? doc.documentElement : body;
  };
  const _createNodeIterator = function _createNodeIterator2(root) {
    let characterDataOnly = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : false;
    const doc = getOwnerDocument ? getOwnerDocument(root) : root.ownerDocument;
    return createNodeIterator.call(doc || root, root, (characterDataOnly ? 0 : NodeFilter.SHOW_ELEMENT) | NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_TEXT | NodeFilter.SHOW_PROCESSING_INSTRUCTION | NodeFilter.SHOW_CDATA_SECTION, null);
  };
  const _stripTemplateExpressions = function _stripTemplateExpressions2(value) {
    value = stringReplace(value, MUSTACHE_EXPR$1, " ");
    value = stringReplace(value, ERB_EXPR$1, " ");
    value = stringReplace(value, TMPLIT_EXPR$1, " ");
    return value;
  };
  const _scrubTemplateExpressions2 = function _scrubTemplateExpressions(node) {
    var _node$querySelectorAl;
    _scrubOwnCharacterData(node);
    const templates = (_node$querySelectorAl = node.querySelectorAll) === null || _node$querySelectorAl === void 0 ? void 0 : _node$querySelectorAl.call(node, "template");
    if (templates) arrayForEach(templates, (tmpl) => {
      if (_isDocumentFragment(tmpl.content)) _scrubTemplateExpressions2(tmpl.content);
    });
  };
  const TABLE_STRUCTURE = "table,tbody,thead,tfoot,tr,colgroup";
  const TABLE_PARTS = "caption,col,colgroup,tbody,td,tfoot,th,thead,tr";
  const TABLE_REORDERING_PARTS = "caption caption,caption col,caption colgroup,caption tbody,caption td,caption tfoot,caption th,caption thead,caption tr,td caption,td col,td colgroup,td tbody,td td,td tfoot,td th,td thead,td tr,th caption,th col,th colgroup,th tbody,th td,th tfoot,th th,th thead,th tr";
  const TABLE_ROOTS = addToSet({}, [
    "table",
    "tbody",
    "thead",
    "tfoot",
    "tr",
    "colgroup"
  ]);
  const TABLE_CONTENT = addToSet({}, [
    "caption",
    "colgroup",
    "col",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "td",
    "th",
    "style",
    "script",
    "template"
  ]);
  const _fosterTableContent = function _fosterTableContent2(root) {
    var _root$querySelectorAl;
    if (PARSER_MEDIA_TYPE === "application/xhtml+xml") return;
    const structures = (_root$querySelectorAl = root.querySelectorAll) === null || _root$querySelectorAl === void 0 ? void 0 : _root$querySelectorAl.call(root, TABLE_STRUCTURE);
    if (!structures || structures.length === 0) return;
    arrayForEach(structures, (structure) => {
      arrayForEach(arraySlice(getChildNodes(structure)), (child) => {
        const nodeType = _readNodeType(child);
        if (!(nodeType === NODE_TYPE.text ? regExpTest(NON_WHITESPACE, child.data) : nodeType === NODE_TYPE.element && !TABLE_CONTENT[stringToLowerCase(_readNodeName(child))])) return;
        let table = structure;
        while (table && stringToLowerCase(_readNodeName(table)) !== "table") table = table === root ? null : getParentNode(table);
        const tableParent = table && table !== root ? getParentNode(table) : null;
        if (tableParent) try {
          tableParent.insertBefore(child, table);
        } catch (_) {
        }
      });
    });
  };
  const _tablePartReorders = function _tablePartReorders2(root) {
    var _root$querySelectorAl2, _root$querySelectorAl3;
    if (PARSER_MEDIA_TYPE === "application/xhtml+xml") return false;
    if (_readNodeType(root) === NODE_TYPE.element && TABLE_ROOTS[stringToLowerCase(_readNodeName(root))]) return true;
    const bareParts = (_root$querySelectorAl2 = root.querySelectorAll) === null || _root$querySelectorAl2 === void 0 ? void 0 : _root$querySelectorAl2.call(root, TABLE_PARTS);
    let reorders = false;
    if (bareParts) arrayForEach(bareParts, (part) => {
      reorders = reorders || !closest(part, "table");
    });
    if (reorders) return true;
    const parts = (_root$querySelectorAl3 = root.querySelectorAll) === null || _root$querySelectorAl3 === void 0 ? void 0 : _root$querySelectorAl3.call(root, TABLE_REORDERING_PARTS);
    if (!parts || parts.length === 0) return false;
    arrayForEach(parts, (part) => {
      if (reorders) return;
      const parent = getParentNode(part);
      const nearest = parent && _readNodeType(parent) === NODE_TYPE.element ? closest(parent, "table,caption,td,th") : null;
      if (nearest && stringToLowerCase(_readNodeName(nearest)) !== "table") reorders = true;
    });
    return reorders;
  };
  const MARKER_TAIL_CHARS = "{}%$<";
  const MARKER_HEAD_CHARS = "{}%>";
  const _mayFormMarker = function _mayFormMarker2(trailing, leading) {
    return stringIndexOf(trailing, "{") !== -1 && stringIndexOf(leading, "{") !== -1 || stringIndexOf(trailing, "}") !== -1 && stringIndexOf(leading, "}") !== -1 || stringIndexOf(trailing, "$") !== -1 && stringIndexOf(leading, "{") !== -1 || stringIndexOf(trailing, "<") !== -1 && stringIndexOf(leading, "%") !== -1 || stringIndexOf(trailing, "%") !== -1 && stringIndexOf(leading, ">") !== -1;
  };
  const _scrubOwnCharacterData = function _scrubOwnCharacterData2(node) {
    _fosterTableContent(node);
    node.normalize();
    const walker = _createNodeIterator(node, true);
    let previousText = null;
    const trailingHalfNodes = [];
    let trailingChars = "";
    let leadingChars = "";
    let currentNode = walker.nextNode();
    while (currentNode) {
      let data = currentNode.data;
      if (regExpTest(NUL, data)) {
        data = stringReplace(data, NUL, "");
        currentNode.data = data;
      }
      if (regExpTest(TMPL_MARKER, data)) {
        data = _stripTemplateExpressions(data);
        currentNode.data = data;
      }
      if (data && _readNodeType(currentNode) === NODE_TYPE.text) {
        const first = data[0];
        const last = data.slice(-1);
        if (stringIndexOf(MARKER_TAIL_CHARS, last) !== -1) {
          trailingChars += last;
          arrayPush(trailingHalfNodes, currentNode);
        }
        if (stringIndexOf(MARKER_HEAD_CHARS, first) !== -1) leadingChars += first;
        if (previousText) {
          const tail = previousText.data;
          const boundary = tail[tail.length - 1] + data[0];
          if (regExpTest(TMPL_MARKER, boundary)) previousText.data = _stripTemplateExpressions(tail + data[0]);
        }
        previousText = currentNode;
      }
      currentNode = walker.nextNode();
    }
    if (_mayFormMarker(trailingChars, leadingChars) && _tablePartReorders(node)) arrayForEach(trailingHalfNodes, (textNode) => {
      textNode.data = stringReplace(textNode.data, TMPL_MARKER_TRAILING, "");
    });
  };
  const _isClobbered = function _isClobbered2(element) {
    const realTagName = getNodeName ? getNodeName(element) : null;
    if (typeof realTagName !== "string") return false;
    if (transformCaseFunc(realTagName) !== "form") return false;
    return typeof element.nodeName !== "string" || typeof element.textContent !== "string" || typeof element.removeChild !== "function" || element.attributes !== getAttributes(element) || typeof element.removeAttribute !== "function" || typeof element.removeAttributeNode !== "function" || typeof element.getAttributeNode !== "function" || typeof element.setAttribute !== "function" || typeof element.namespaceURI !== "string" || typeof element.insertBefore !== "function" || typeof element.hasChildNodes !== "function" || element.nodeType !== getNodeType(element) || element.childNodes !== getChildNodes(element);
  };
  const _nodeTypeOf = function _nodeTypeOf2(value) {
    if (!getNodeType || typeof value !== "object" || value === null) return null;
    try {
      const nodeType = getNodeType(value);
      return typeof nodeType === "number" ? nodeType : null;
    } catch (_) {
      return null;
    }
  };
  const _isDocumentFragment = function _isDocumentFragment2(value) {
    return _nodeTypeOf(value) === NODE_TYPE.documentFragment;
  };
  const _isNode = function _isNode2(value) {
    return _nodeTypeOf(value) !== null;
  };
  function _executeHooks(hooks2, currentNode, data) {
    if (hooks2.length === 0) return;
    arrayForEach(hooks2, (hook) => {
      hook.call(DOMPurify, currentNode, data, CONFIG);
    });
  }
  const _isMalformedElement = function _isMalformedElement2(currentNode, tagName) {
    const isVoid = Boolean(VOID_ELEMENTS[tagName]);
    const literal = Boolean(LITERAL_TEXT_ELEMENTS[tagName]);
    if (!isVoid && !literal && !ESCAPABLE_TEXT_ELEMENTS[tagName]) return false;
    if (_readNamespaceURI(currentNode) !== HTML_NAMESPACE) return false;
    if (isVoid) return currentNode.hasChildNodes();
    if (_isNode(currentNode.firstElementChild)) return true;
    return literal && typeof currentNode.textContent === "string" && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.textContent);
  };
  const _failsProbeWithoutComments = function _failsProbeWithoutComments2(element) {
    const others = [];
    let hasComment = false;
    let hasElement = false;
    arrayForEach(arraySlice(getChildNodes(element)), (child) => {
      const childType = _readNodeType(child);
      if (childType === NODE_TYPE.comment) hasComment = true;
      else if (childType === NODE_TYPE.element) hasElement = true;
      else arrayPush(others, child);
    });
    if (!hasComment || hasElement) return true;
    try {
      const copy = createElementNS.call(getOwnerDocument(element), _readNamespaceURI(element), getLocalName(element));
      arrayForEach(others, (child) => {
        copy.appendChild(child.cloneNode());
      });
      return regExpTest(ELEMENT_MARKUP_PROBE, copy.innerHTML);
    } catch (_) {
      return true;
    }
  };
  const _isUnsafeNode = function _isUnsafeNode2(currentNode, tagName, nodeType, root) {
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.element && !(tagName === "body" && getParentNode(currentNode) === root) && currentNode.hasChildNodes() && !_isNode(currentNode.firstElementChild) && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.textContent) && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.innerHTML) && _failsProbeWithoutComments(currentNode)) return true;
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.element && _isMalformedElement(currentNode, tagName)) return true;
    if (nodeType === NODE_TYPE.processingInstruction) return true;
    if (SAFE_FOR_TEMPLATES && nodeType === NODE_TYPE.element && regExpTest(TMPL_NAME_CHARS, tagName)) return true;
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.comment && regExpTest(COMMENT_UNSAFE, currentNode.data)) return true;
    return false;
  };
  const _matchesNameCheck = function _matchesNameCheck2(check, name) {
    if (check instanceof RegExp) return regExpTest(check, name);
    if (check instanceof Function) {
      for (var _len = arguments.length, args = new Array(_len > 2 ? _len - 2 : 0), _key = 2; _key < _len; _key++) args[_key - 2] = arguments[_key];
      return Boolean(check(name, ...args));
    }
    return false;
  };
  const _sanitizeDisallowedNode = function _sanitizeDisallowedNode2(currentNode, tagName, root) {
    if (!FORBID_TAGS[tagName] && _isBasicCustomElement(tagName) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, tagName)) return false;
    if (KEEP_CONTENT && !FORBID_CONTENTS[tagName] && !FORBID_CONTENTS[stringToLowerCase(tagName)]) {
      const parentNode = getParentNode(currentNode);
      const childNodes2 = getChildNodes(currentNode);
      if (childNodes2 && parentNode && currentNode !== root) {
        const children = arraySlice(childNodes2);
        for (let i = children.length - 1; i >= 0; --i) parentNode.insertBefore(children[i], getNextSibling(currentNode));
      }
    }
    _forceRemove(currentNode);
    return true;
  };
  const _forkSharedAllowlist = function _forkSharedAllowlist2(hookList, set, defaultSet, setConfigSet) {
    if (hookList.length === 0) return set;
    return set === defaultSet || set === setConfigSet ? cloneSet(set) : set;
  };
  const _handleHookDetachedNode = function _handleHookDetachedNode2(currentNode, root) {
    if (currentNode === root || getParentNode(currentNode) !== null) return false;
    if (IN_PLACE) inPlaceTree.neutralizeSubtree(currentNode);
    inPlaceTree.unmarkVisited(currentNode);
    return true;
  };
  const _sanitizeElements = function _sanitizeElements2(currentNode, root) {
    inPlaceTree.markVisited(currentNode);
    _executeHooks(hooks.beforeSanitizeElements, currentNode, null);
    if (_handleHookDetachedNode(currentNode, root)) return true;
    if (_isClobbered(currentNode)) {
      _forceRemove(currentNode);
      return true;
    }
    const tagName = transformCaseFunc(_readNodeName(currentNode));
    const nodeType = _readNodeType(currentNode);
    ALLOWED_TAGS = _forkSharedAllowlist(hooks.uponSanitizeElement, ALLOWED_TAGS, DEFAULT_ALLOWED_TAGS, SET_CONFIG_ALLOWED_TAGS);
    _executeHooks(hooks.uponSanitizeElement, currentNode, {
      tagName,
      allowedTags: ALLOWED_TAGS
    });
    if (_handleHookDetachedNode(currentNode, root)) return true;
    if (_isUnsafeNode(currentNode, tagName, nodeType, root)) {
      _forceRemove(currentNode);
      return true;
    }
    if ((FORBID_TAGS[tagName] || !ALLOWED_TAGS[tagName] && !(extraTagCheck && extraTagCheck(tagName))) && _sanitizeDisallowedNode(currentNode, tagName, root)) return true;
    if (nodeType === NODE_TYPE.element && !_checkValidNamespace(currentNode)) {
      _forceRemove(currentNode);
      return true;
    }
    if ((tagName === "noscript" || tagName === "noembed" || tagName === "noframes") && regExpTest(FALLBACK_TAG_CLOSE, currentNode.innerHTML)) {
      _forceRemove(currentNode);
      return true;
    }
    if (SAFE_FOR_TEMPLATES && nodeType === NODE_TYPE.text) {
      const text2 = currentNode.textContent;
      const content = _stripTemplateExpressions(text2);
      if (text2 !== content) {
        arrayPush(DOMPurify.removed, { element: currentNode.cloneNode() });
        currentNode.textContent = content;
      }
    }
    _executeHooks(hooks.afterSanitizeElements, currentNode, null);
    return _handleHookDetachedNode(currentNode, root);
  };
  const _isValidAttribute = function _isValidAttribute2(lcTag, lcName, value) {
    if (FORBID_ATTR[lcName]) return false;
    if (_isPatchLinkageAttribute(lcName, lcTag)) return false;
    if (SANITIZE_DOM && (lcName === "id" || lcName === "name") && (value in document || value in formElement)) return false;
    if (ALLOW_DATA_ATTR && regExpTest(DATA_ATTR$1, lcName)) return true;
    if (ALLOW_ARIA_ATTR && regExpTest(ARIA_ATTR$1, lcName)) return true;
    if (!(ALLOWED_ATTR[lcName] || extraAttrCheck && extraAttrCheck(lcName, lcTag))) return _isBasicCustomElement(lcTag) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, lcTag) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.attributeNameCheck, lcName, lcTag) || lcName === "is" && CUSTOM_ELEMENT_HANDLING.allowCustomizedBuiltInElements && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, value);
    if (URI_SAFE_ATTRIBUTES[lcName]) return true;
    const compactValue = stringReplace(value, ATTR_WHITESPACE$1, "");
    if (regExpTest(IS_ALLOWED_URI$1, compactValue)) return true;
    if ((lcName === "src" || lcName === "xlink:href" || lcName === "href") && lcTag !== "script" && stringIndexOf(value, "data:") === 0 && DATA_URI_TAGS[lcTag]) return true;
    if (ALLOW_UNKNOWN_PROTOCOLS && !regExpTest(IS_SCRIPT_OR_DATA$1, compactValue)) return true;
    return !value;
  };
  const RESERVED_CUSTOM_ELEMENT_NAMES = addToSet({}, [
    "annotation-xml",
    "color-profile",
    "font-face",
    "font-face-format",
    "font-face-name",
    "font-face-src",
    "font-face-uri",
    "missing-glyph"
  ]);
  const _isBasicCustomElement = function _isBasicCustomElement2(tagName) {
    return !RESERVED_CUSTOM_ELEMENT_NAMES[stringToLowerCase(tagName)] && regExpTest(CUSTOM_ELEMENT$1, tagName);
  };
  const _applyTrustedTypesToAttribute = function _applyTrustedTypesToAttribute2(lcTag, lcName, namespaceURI, value) {
    if (trustedTypesPolicy && typeof trustedTypes === "object" && typeof trustedTypes.getAttributeType === "function" && !namespaceURI) switch (trustedTypes.getAttributeType(lcTag, lcName)) {
      case "TrustedHTML":
        return _createTrustedHTML(value);
      case "TrustedScriptURL":
        return _createTrustedScriptURL(value);
    }
    return value;
  };
  const _setAttributeValue = function _setAttributeValue2(currentNode, name, namespaceURI, value) {
    try {
      if (namespaceURI) currentNode.setAttributeNS(namespaceURI, name, value);
      else currentNode.setAttribute(name, value);
      if (_isClobbered(currentNode)) {
        _forceRemove(currentNode);
        return false;
      }
      return true;
    } catch (_) {
      _removeAttribute(name, currentNode);
      return false;
    }
  };
  const _isUnsafeAttributeValue = function _isUnsafeAttributeValue2(name, value) {
    if (SAFE_FOR_XML && regExpTest(ATTR_VALUE_BREAKOUT, value)) return true;
    if (SAFE_FOR_TEMPLATES && regExpTest(TMPL_NAME_CHARS, name)) return true;
    return stringToLowerCase(name) === "attributename" && stringIndexOf(value, "href") !== -1;
  };
  const _sanitizeAttributes = function _sanitizeAttributes2(currentNode, root) {
    _executeHooks(hooks.beforeSanitizeAttributes, currentNode, null);
    if (_handleHookDetachedNode(currentNode, root)) return;
    const attributes = _readAttributes(currentNode);
    if (!attributes || _isClobbered(currentNode)) return;
    ALLOWED_ATTR = _forkSharedAllowlist(hooks.uponSanitizeAttribute, ALLOWED_ATTR, DEFAULT_ALLOWED_ATTR, SET_CONFIG_ALLOWED_ATTR);
    const hookEvent = {
      attrName: "",
      attrValue: "",
      keepAttr: true,
      allowedAttributes: ALLOWED_ATTR,
      forceKeepAttr: void 0
    };
    let l = attributes.length;
    const lcTag = transformCaseFunc(_readNodeName(currentNode));
    while (l--) {
      const attr = attributes[l];
      if (!attr) continue;
      const name = attr.name, namespaceURI = attr.namespaceURI, attrValue = attr.value;
      const lcName = transformCaseFunc(name);
      const initValue = attrValue;
      let value = name === "value" ? initValue : stringTrim(initValue);
      let recreatedNamedProp = false;
      hookEvent.attrName = lcName;
      hookEvent.attrValue = value;
      hookEvent.keepAttr = true;
      hookEvent.forceKeepAttr = void 0;
      _executeHooks(hooks.uponSanitizeAttribute, currentNode, hookEvent);
      value = hookEvent.attrValue;
      if (attr.ownerElement === null && !getAttributeNode(currentNode, name)) continue;
      if (SANITIZE_NAMED_PROPS && (lcName === "id" || lcName === "name") && stringIndexOf(value, SANITIZE_NAMED_PROPS_PREFIX) !== 0) {
        _removeAttribute(name, currentNode, attr);
        value = SANITIZE_NAMED_PROPS_PREFIX + value;
        recreatedNamedProp = true;
      }
      if (_isUnsafeAttributeValue(name, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (hookEvent.forceKeepAttr) continue;
      if (!hookEvent.keepAttr) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (!ALLOW_SELF_CLOSE_IN_ATTR && regExpTest(SELF_CLOSING_TAG, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (SAFE_FOR_TEMPLATES) value = _stripTemplateExpressions(value);
      if (!_isValidAttribute(lcTag, lcName, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      value = _applyTrustedTypesToAttribute(lcTag, lcName, namespaceURI, value);
      if (value !== initValue) {
        if (!recreatedNamedProp && !namespaceURI && getAttributeNode(currentNode, name) !== attr) {
          _removeAttribute(name, currentNode, attr);
          recreatedNamedProp = true;
        }
        if (_setAttributeValue(currentNode, name, namespaceURI, value) && recreatedNamedProp) arrayPop(DOMPurify.removed);
      }
    }
    _executeHooks(hooks.afterSanitizeAttributes, currentNode, null);
    _handleHookDetachedNode(currentNode, root);
  };
  const _sanitizeNode = function _sanitizeNode2(node, root) {
    _sanitizeElements(node, root);
    _sanitizeAttributes(node, root);
    if (_isDocumentFragment(node.content)) _sanitizeShadowDOM2(node.content);
  };
  const _sanitizeMirrorCopies = function _sanitizeMirrorCopies2(root) {
    var _root$querySelectorAl4;
    if (!ALLOWED_TAGS.selectedcontent && !extraTagCheck) return;
    const mirrors = (_root$querySelectorAl4 = root.querySelectorAll) === null || _root$querySelectorAl4 === void 0 ? void 0 : _root$querySelectorAl4.call(root, "selectedcontent");
    if (!mirrors || mirrors.length === 0) return;
    arrayForEach(arraySlice(mirrors), (mirror) => {
      const iterator = _createNodeIterator(mirror);
      let node = iterator.nextNode();
      while (node = iterator.nextNode()) _sanitizeNode(node, mirror);
    });
  };
  const _isSanitizedShadowRoot = function _isSanitizedShadowRoot2(shadowRoot) {
    return SANITIZED_SHADOW_ROOTS !== null && setHas(SANITIZED_SHADOW_ROOTS, shadowRoot);
  };
  const _sanitizeShadowDOM2 = function _sanitizeShadowDOM(fragment) {
    if (SANITIZED_SHADOW_ROOTS) setAdd(SANITIZED_SHADOW_ROOTS, fragment);
    let shadowNode = null;
    const shadowIterator = _createNodeIterator(fragment);
    _executeHooks(hooks.beforeSanitizeShadowDOM, fragment, null);
    while (shadowNode = shadowIterator.nextNode()) {
      _executeHooks(hooks.uponSanitizeShadowNode, shadowNode, null);
      _sanitizeNode(shadowNode, fragment);
      if (_readNodeType(shadowNode) === NODE_TYPE.element) {
        const innerSr = getShadowRoot(shadowNode);
        if (_isDocumentFragment(innerSr) && !_isSanitizedShadowRoot(innerSr)) {
          _sanitizeAttachedShadowRoots(innerSr);
          _sanitizeShadowDOM2(innerSr);
        }
      }
    }
    _sanitizeMirrorCopies(fragment);
    if (SAFE_FOR_TEMPLATES) _scrubOwnCharacterData(fragment);
    _executeHooks(hooks.afterSanitizeShadowDOM, fragment, null);
  };
  const _sanitizeAttachedShadowRoots = function _sanitizeAttachedShadowRoots2(root) {
    const stack = [{
      node: root,
      shadow: null
    }];
    while (stack.length > 0) {
      const item = stack.pop();
      if (item.shadow) {
        if (!_isSanitizedShadowRoot(item.shadow)) _sanitizeShadowDOM2(item.shadow);
        continue;
      }
      const node = item.node;
      const isElement = _readNodeType(node) === NODE_TYPE.element;
      let child = getLastChild(node);
      while (child) {
        stack.push({
          node: child,
          shadow: null
        });
        child = getPreviousSibling(child);
      }
      if (isElement) {
        const rootName = getNodeName ? getNodeName(node) : null;
        if (typeof rootName === "string" && transformCaseFunc(rootName) === "template") {
          const content = node.content;
          if (_isDocumentFragment(content)) stack.push({
            node: content,
            shadow: null
          });
        }
        const sr = getShadowRoot(node);
        if (_isDocumentFragment(sr)) stack.push({
          node: null,
          shadow: sr
        }, {
          node: sr,
          shadow: null
        });
      }
    }
  };
  const _sanitize = function _sanitize2(dirty) {
    let cfg = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {};
    let body = null;
    let importedNode = null;
    let currentNode = null;
    let returnNode = null;
    if (!dirty) dirty = "";
    if (typeof dirty !== "string" && !_isNode(dirty)) {
      dirty = stringifyValue(dirty);
      if (typeof dirty !== "string") throw typeErrorCreate("dirty is not a string, aborting");
    }
    if (!DOMPurify.isSupported) return dirty;
    if (SET_CONFIG) {
      ALLOWED_TAGS = SET_CONFIG_ALLOWED_TAGS;
      ALLOWED_ATTR = SET_CONFIG_ALLOWED_ATTR;
    } else _parseConfig(cfg);
    ACTIVE_CONFIG = CONFIG;
    DOMPurify.removed = [];
    const inPlace = IN_PLACE && typeof dirty !== "string" && _isNode(dirty);
    let inPlaceNodes = [];
    const outerTracking = inPlaceTree.saveTracking();
    SANITIZED_SHADOW_ROOTS = _isNode(dirty) ? setCreate() : null;
    if (inPlace) {
      inPlaceTree.neutralizePatchLinkage(dirty);
      inPlaceNodes = inPlaceTree.collectLiveNodes(dirty);
      const nn = _readNodeName(dirty);
      if (typeof nn === "string") {
        const tagName = transformCaseFunc(nn);
        let tagAllowed = Boolean(ALLOWED_TAGS[tagName]) && !FORBID_TAGS[tagName];
        if (!tagAllowed && !FORBID_TAGS[tagName]) try {
          tagAllowed = Boolean(extraTagCheck && extraTagCheck(tagName)) || _readNodeType(dirty) === NODE_TYPE.element && _readNamespaceURI(dirty) === HTML_NAMESPACE && _isBasicCustomElement(tagName) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, tagName);
        } catch (error) {
          inPlaceTree.failClosed(dirty, inPlaceNodes);
          throw error;
        }
        if (!tagAllowed) {
          inPlaceTree.failClosed(dirty, inPlaceNodes);
          throw typeErrorCreate("root node is forbidden and cannot be sanitized in-place");
        }
      }
      if (_isClobbered(dirty)) {
        inPlaceTree.failClosed(dirty, inPlaceNodes);
        throw typeErrorCreate("root node is clobbered and cannot be sanitized in-place");
      }
      inPlaceTree.startTracking();
    } else if (_isNode(dirty)) {
      body = _initDocument("<!---->");
      const scratchDocument = body.ownerDocument;
      importedNode = scratchDocument.importNode(dirty, true);
      const isHtmlElement = importedNode.nodeType === NODE_TYPE.element && _readNamespaceURI(importedNode) === HTML_NAMESPACE;
      if (isHtmlElement && scratchDocument.body && importedNode.nodeName === "BODY") {
        scratchDocument.documentElement.replaceChild(importedNode, scratchDocument.body);
        body = importedNode;
      } else if (isHtmlElement && importedNode.nodeName === "HTML") {
        scratchDocument.replaceChild(importedNode, scratchDocument.documentElement);
        body = importedNode;
      } else body.appendChild(importedNode);
      _sanitizeAttachedShadowRoots(body);
    } else {
      if (!RETURN_DOM && !SAFE_FOR_TEMPLATES && !WHOLE_DOCUMENT && stringIndexOf(dirty, "<") === -1) return _signOutput(dirty);
      body = _initDocument(dirty);
      if (!body) return RETURN_DOM ? null : RETURN_TRUSTED_TYPE ? emptyHTML : "";
    }
    const walkRoot = inPlace ? dirty : body;
    let mirrorObserver = null;
    try {
      if (inPlace) {
        mirrorObserver = inPlaceTree.observeMirrorTargets(inPlaceNodes);
        _sanitizeAttachedShadowRoots(dirty);
      }
      const nodeIterator = _createNodeIterator(walkRoot);
      while (currentNode = nodeIterator.nextNode()) _sanitizeNode(currentNode, walkRoot);
      if (inPlace) inPlaceTree.sanitizeUnvisitedNodes(dirty, inPlaceNodes);
      else _sanitizeMirrorCopies(body);
    } catch (error) {
      if (inPlace) inPlaceTree.failClosed(dirty, inPlaceNodes);
      throw error;
    } finally {
      if (mirrorObserver) inPlaceTree.neutralizeMirrorCopies(mirrorObserver);
      inPlaceTree.restoreTracking(outerTracking);
    }
    if (inPlace) {
      if (inPlaceTree.neutralizeDiscarded(dirty, inPlaceNodes)) throw typeErrorCreate("a node selected for removal could not be safely returned; refusing to sanitize in place");
      if (SAFE_FOR_TEMPLATES) _scrubTemplateExpressions2(dirty);
      return dirty;
    }
    if (RETURN_DOM) {
      if (SAFE_FOR_TEMPLATES) _scrubTemplateExpressions2(body);
      if (RETURN_DOM_FRAGMENT) {
        returnNode = createDocumentFragment.call(body.ownerDocument);
        while (body.firstChild) returnNode.appendChild(body.firstChild);
      } else returnNode = body;
      if (ALLOWED_ATTR.shadowroot || ALLOWED_ATTR.shadowrootmode) returnNode = importNode.call(originalDocument, returnNode, true);
      return returnNode;
    }
    if (SAFE_FOR_TEMPLATES) _scrubOwnCharacterData(body);
    let serializedHTML = WHOLE_DOCUMENT ? body.outerHTML : body.innerHTML;
    if (WHOLE_DOCUMENT && ALLOWED_TAGS["!doctype"] && body.ownerDocument && body.ownerDocument.doctype && body.ownerDocument.doctype.name && regExpTest(DOCTYPE_NAME, body.ownerDocument.doctype.name)) serializedHTML = "<!DOCTYPE " + body.ownerDocument.doctype.name + ">\n" + serializedHTML;
    return _signOutput(serializedHTML);
  };
  DOMPurify.sanitize = function(dirty) {
    let cfg = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {};
    const outerConfig = ACTIVE_CONFIG;
    const outerTags = ALLOWED_TAGS;
    const outerAttr = ALLOWED_ATTR;
    const outerRemoved = DOMPurify.removed;
    const outerShadowRoots = SANITIZED_SHADOW_ROOTS;
    ACTIVE_CONFIG = null;
    try {
      return _sanitize(dirty, cfg);
    } finally {
      ACTIVE_CONFIG = outerConfig;
      SANITIZED_SHADOW_ROOTS = outerShadowRoots;
      if (outerConfig) {
        if (!SET_CONFIG) _parseConfig(outerConfig);
        ALLOWED_TAGS = outerTags;
        ALLOWED_ATTR = outerAttr;
        DOMPurify.removed = outerRemoved;
      }
    }
  };
  DOMPurify.setConfig = function() {
    let cfg = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : {};
    _parseConfig(cfg);
    SET_CONFIG = true;
    SET_CONFIG_ALLOWED_TAGS = ALLOWED_TAGS;
    SET_CONFIG_ALLOWED_ATTR = ALLOWED_ATTR;
  };
  DOMPurify.clearConfig = function() {
    CONFIG = null;
    SET_CONFIG = false;
    SET_CONFIG_ALLOWED_TAGS = null;
    SET_CONFIG_ALLOWED_ATTR = null;
    trustedTypesPolicy = defaultTrustedTypesPolicy;
    emptyHTML = "";
  };
  DOMPurify.isValidAttribute = function(tag, attr, value) {
    if (!CONFIG) _parseConfig({});
    const lcTag = transformCaseFunc(tag);
    const lcName = transformCaseFunc(attr);
    if (typeof value === "string" && (_isUnsafeAttributeValue(attr, value) || !ALLOW_SELF_CLOSE_IN_ATTR && regExpTest(SELF_CLOSING_TAG, value))) return false;
    return _isValidAttribute(lcTag, lcName, value);
  };
  DOMPurify.addHook = function(entryPoint, hookFunction) {
    if (typeof hookFunction !== "function") return;
    if (!objectHasOwnProperty(hooks, entryPoint)) return;
    arrayPush(hooks[entryPoint], hookFunction);
  };
  DOMPurify.removeHook = function(entryPoint, hookFunction) {
    if (!objectHasOwnProperty(hooks, entryPoint)) return;
    if (hookFunction !== void 0) {
      const index = arrayLastIndexOf(hooks[entryPoint], hookFunction);
      return index === -1 ? void 0 : arraySplice(hooks[entryPoint], index, 1)[0];
    }
    return arrayPop(hooks[entryPoint]);
  };
  DOMPurify.removeHooks = function(entryPoint) {
    if (!objectHasOwnProperty(hooks, entryPoint)) return;
    hooks[entryPoint] = [];
  };
  DOMPurify.removeAllHooks = function() {
    hooks = _createHooksMap();
  };
  return DOMPurify;
}
var purify_default = createDOMPurify();

// nitpicky-md.js.entry.js
var purifier = purify_default(globalThis.window);
function renderSafeMarkdown(markdown, options = {}) {
  if (typeof markdown !== "string") throw new TypeError("markdown must be a string");
  return purifier.sanitize(render(markdown, options));
}
function sanitizeHtml(html2) {
  if (typeof html2 !== "string") throw new TypeError("html must be a string");
  return purifier.sanitize(html2);
}
export {
  analyze,
  childNodes,
  commonmarkProfile,
  compare,
  explain,
  formatExplanation,
  gfmProfile,
  parse,
  parseFull,
  renderSafeMarkdown,
  sanitizeHtml
};
