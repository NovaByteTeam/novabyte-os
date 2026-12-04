'use strict';

// os.icons — inline SVG / asset icon rendering for the whole shell.
//
// Extracted verbatim from js/core/utils/base-utils.js. The icon lookup
// tables (UI_ICONS, ICON_MAP, ICON_SPECIAL), the render cache, the emoji
// detector and the icon-specific size coercer are all private to this job.
//
// Cross-library dependency (declared in manifest uses): os.text-safety
// provides escapeAttr / escapeIconText through the installed globals —
// exactly the identifiers the flat-module original resolved lexically from
// the same file. Resolving at call time keeps the entry loadable both as an
// ES module on the OS page (script order guarantees the dependency is
// installed first) and through the sandbox NovaLibraries blob loader (which
// executes manifest `uses` entries before this entry). os.image-error-ui's
// delegated listener is what makes the emitted data-hide-on-error images
// disappear; it is declared in `uses` for the same reason.

// Inline SVG paths for the small UI icon set. These return crisp scalable
// SVGs with no extra HTTP request, so they are checked first.
const UI_ICONS = Object.freeze({
  'x': '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  'plus': '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  'minus': '<line x1="5" y1="12" x2="19" y2="12"/>',
  'check': '<polyline points="20 6 9 17 4 12"/>',
  'chevron-left': '<polyline points="15 18 9 12 15 6"/>',
  'chevron-right': '<polyline points="9 18 15 12 9 6"/>',
  'chevron-up': '<polyline points="18 15 12 9 6 15"/>',
  'chevron-down': '<polyline points="6 9 12 15 18 9"/>',
  'arrow-left': '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
  'arrow-right': '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  'more-horizontal': '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  'corner-up-left': '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  'corner-up-right': '<polyline points="15 14 20 9 15 4"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/>',
  'maximize-2': '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
  'minimize-2': '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="10" y1="14" x2="3" y2="21"/><line x1="21" y1="3" x2="14" y2="10"/>',
  'align-left': '<line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/>',
  'align-center': '<line x1="21" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="21" y1="18" x2="3" y2="18"/>',
  'align-right': '<line x1="21" y1="7" x2="3" y2="7"/><line x1="21" y1="17" x2="3" y2="17"/><line x1="21" y1="12" x2="3" y2="12"/>',
  'square': '<rect x="3" y="3" width="18" height="18" rx="2"/>',
  'layout': '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/>',
  'skip-back': '<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/>',
  'skip-forward': '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>',
  'external-link': '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'
});

// Aliases for icons served as cleanly named SVGs from /assets.
// Names that already resolve via UI_ICONS or ICON_SPECIAL above are omitted
// here because they would be unreachable.
const ICON_MAP = Object.freeze({
  'folder-open': 'safe',
  'pen-tool': 'pen',
  'globe': 'globe',
  'music': 'music',
  'image': 'picture',
  'calendar': 'calendar',
  'store': 'shop',
  'mail': 'mail',
  'monitor': 'monitor',
  'settings': 'gear',
  'alarm-clock': 'alarm-clock',
  'bell': 'bell',
  'shield': 'shield',
  'sliders': 'adjust',
  'users': 'people',
  'wifi': 'wi-fi',
  'clock': 'calendar',
  'database': 'server',
  'terminal': 'command-line',
  'trash': 'trash',
  'trash-2': 'trash',
  'folder': 'opened-folder',
  'file': 'document',
  'file-text': 'document',
  'document': 'document',
  'play': 'play',
  'volume-2': 'sound',
  'archive': 'archive',
  'search': 'magnifying-glass',
  'download': 'download',
  'save': 'save',
  'copy': 'copy',
  'star': 'star',
  'star-filled': 'rating',
  'rating': 'rating',
  'favorite': 'rating',
  'bookmark-filled': 'rating',
  'bookmark': 'bookmark',
  'refresh': 'refresh',
  'maximize': 'fullscreen',
  'info': 'info',
  'eye': 'eye',
  'zap': 'lightning',
  'shutdown': 'shutdown',
  'tag': 'tag',
  'edit-3': 'edit',
  'edit-pencil': 'edit-pencil',
  'edit-property': 'edit-property',
  'filter': 'filter',
  'bar-chart-2': 'bar-chart',
  'list-ordered': 'numbered-list',
  'message-square': 'chat',
  'check-circle': 'checkmark',
  'check-square': 'checkmark',
  'x-circle': 'cancel',
  'keyboard': 'keyboard',
  'layers': 'layers',
  'clipboard-list': 'paste',
  'clip-board': 'paste',
  'clipboard': 'paste',
  'paste': 'paste',
  'user': 'profile',
  'groups': 'people',
  'key': 'key',
  'hard-drive': 'database',
  'attention': 'info',
  'alert-triangle': 'info',
  'lock': 'lock',
  'plus-math': 'plus-math',
  'add': 'plus-math',
  'cpu': 'processor',
  'processor': 'processor',
  'command-line': 'command-line',
  'console': 'command-line',
  'administrative-tools': 'document',
  'maintenance': 'document',
  'registry-editor': 'document',
  'quill-pen': 'pen',
  'pen': 'pen',
  'reading-book-and-apple': 'document',
  'incognito': 'incognito',
  'gamepad-2': 'dice',
  'box': 'dice',
  'circle': 'dice',
  'bomb': 'bomb',
  'clover': 'clover',
  'timer': 'counter',
  'wallet': 'wallet',
  'file-code': 'document',
  'palette': 'color-palette',
  'type': 'quote',
  'qr-code': 'qr-code',
  'metronome': 'counter',
  'binary': 'barcode',
  'hash': 'barcode',
  'regex': 'document',
  'text': 'quote',
  'diff': 'layers',
  'briefcase': 'briefcase',
  'list': 'document',
  'move': 'arrow-right',
  'shuffle': 'shuffle',
  'repeat': 'repeat',
  'default-apps': 'services'
});

// Icons that use a distinct icon name. Checked before
// ICON_MAP so the special path wins when present.
const ICON_SPECIAL = Object.freeze({
  'shuffle': 'shuffle',
  'repeat': 'repeat-button',
  'pause': 'pause',
  'rename': 'rename',
  'maximize': 'fullscreen',
  'registry': 'registry',
});

// Cache of already-rendered icon HTML keyed by `${name}|${size}`. The output
// of svgIcon is a pure function of its inputs, so memoising it avoids both
// repeated string concatenation and repeated Map lookups for the common
// case of rendering the same icon many times in a list.
const iconCache = new Map();
const ICON_CACHE_LIMIT = 500;

// Keep shared UI icons at least 22px while retaining larger custom sizes.
function coerceIconSize(size) {
  const n = Number(size);
  if (Number.isFinite(n) && n > 0) return Math.max(n, 22);
  return 22;
}

// Matches a string that is (mostly) emoji rather than an icon-set key name
// like 'settings' or 'browser'. Icon keys are always plain ASCII letters/
// hyphens, so any string containing emoji/pictographic codepoints is
// unambiguously an emoji icon, not a lookup key.
const EMOJI_RE = /[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\uFE0F]/u;
function isEmoji(str) {
  return EMOJI_RE.test(str);
}

// --- Cross-library dependency: os.text-safety -----------------------------
// The flat-module original resolved escapeAttr / escapeIconText lexically
// from base-utils.js. They are owned by os.text-safety now; resolve them
// through the installed globals at call time (script order on the OS page
// and the NovaLibraries `uses` ordering in the sandbox both guarantee they
// exist before any svgIcon call).
function textSafetyScope() {
  const scope = (typeof window !== 'undefined' && window) || globalThis;
  if (typeof scope.escapeAttr === 'function' && typeof scope.escapeIconText === 'function') {
    return scope;
  }
  throw new Error('os.icons requires os.text-safety (escapeAttr/escapeIconText) to be loaded');
}

function escapeAttrRef(value) {
  return textSafetyScope().escapeAttr(value);
}

function escapeIconTextRef(value) {
  return textSafetyScope().escapeIconText(value);
}

// Return HTML markup for an icon. Three cases:
//   1. Inline SVG (UI_ICONS) — scalable, no HTTP request.
//   2. data: URL — escaped and embedded as <img>.
//   3. icons8 PNG — fallback for the broad icon set.
//
// All <img> output uses data-hide-on-error instead of an inline onerror
// handler so the file is CSP-compliant (script-src without 'unsafe-inline').
function svgIcon(name, size) {
  const safeSize = coerceIconSize(size);

  if (typeof name === 'string' && name.startsWith('data:')) {
    // Escape characters that would break out of the src attribute. Valid
    // data: URLs never contain raw " or <, but we defend against malformed
    // input.
    const safeSrc = escapeAttrRef(name);
    return '<img src="' + safeSrc + '" width="' + safeSize + '" height="' + safeSize +
      '" style="display:inline-block;vertical-align:middle;object-fit:contain;pointer-events:none;"' +
      ' draggable="false" alt="" aria-hidden="true" data-hide-on-error>';
  }

  if (typeof name === 'string' && name.startsWith('/assets/')) {
    // Only serve straight, traversal-free asset paths; anything else the
    // caller smuggled in (quotes, tags, query fragments) is escaped so it
    // cannot break out of the src attribute.
    if (/^\/assets\/[A-Za-z0-9._\/-]+$/.test(name)) {
      return '<img src="' + name + '" width="' + safeSize + '" height="' + safeSize +
        '" style="display:inline-block;vertical-align:middle;object-fit:contain;pointer-events:none;"' +
        ' draggable="false" alt="" aria-hidden="true">';
    }
    const safeAsset = escapeAttrRef(name);
    return '<img src="' + safeAsset + '" width="' + safeSize + '" height="' + safeSize +
      '" style="display:inline-block;vertical-align:middle;object-fit:contain;pointer-events:none;"' +
      ' draggable="false" alt="" aria-hidden="true" data-hide-on-error>';
  }

  // Web apps (WebAppManager) store their icon as a plain emoji character
  // (e.g. the '🌐' default) rather than a UI_ICONS key or icons8 name.
  // Without this check that string falls through to the icons8 <img>
  // branch below, requests a nonexistent '/assets/🌐.svg', 404s,
  // and gets hidden by data-hide-on-error — leaving pinned web apps with
  // no icon on the desktop/taskbar. Render emoji as text instead.
  if (typeof name === 'string' && isEmoji(name)) {
    // Emoji detection is a contains-test, not a whitelist: a string like
    // '\u{1F310}<img src=x onerror=…>' qualifies as "emoji". Escape the
    // whole string for element content so any payload rides along as
    // visible text instead of live markup.
    const safeEmoji = escapeIconTextRef(name);
    return '<span style="display:inline-flex;align-items:center;justify-content:center;' +
      'width:' + safeSize + 'px;height:' + safeSize + 'px;font-size:' + Math.round(safeSize * 0.82) +
      'px;line-height:1;" aria-hidden="true">' + safeEmoji + '</span>';
  }

  const cacheKey = name + '|' + safeSize;
  const cached = iconCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let html;
  if (UI_ICONS[name]) {
    html = '<svg width="' + safeSize + '" height="' + safeSize +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
      ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      UI_ICONS[name] + '</svg>';
  } else {
    const specialName = ICON_SPECIAL[name];
    const i8name = specialName || ICON_MAP[name] || name;
    // Unknown keys fall through to an icons8 URL built from the raw
    // string — escape it: an attacker-chosen key must not be able to
    // break out of the src attribute (quote-escape → attribute
    // injection) even though it only produces a 404-ing image.
    const localPath = '/assets/' + (specialName || i8name) + '.svg';
    const safePath = escapeAttrRef(localPath);
    html = '<img src="' + safePath + '" width="' + safeSize + '" height="' + safeSize +
      '" style="display:inline-block;vertical-align:middle;object-fit:contain;pointer-events:none;"' +
      ' draggable="false" alt="" aria-hidden="true" data-hide-on-error>';
  }

  if (iconCache.size < ICON_CACHE_LIMIT) {
    iconCache.set(cacheKey, html);
  }
  return html;
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.svgIcon = svgIcon;
  window.coerceIconSize = coerceIconSize;
  window.isEmoji = isEmoji;
} else if (typeof globalThis !== 'undefined') {
  globalThis.svgIcon = svgIcon;
  globalThis.coerceIconSize = coerceIconSize;
  globalThis.isEmoji = isEmoji;
}

export { svgIcon, coerceIconSize, isEmoji };
