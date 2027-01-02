// os.find-bar: one find bar per window, with swappable providers.
//
// A provider is { search(query, { signal }), next(), previous(), clear() }.
// search() resolves to { total, capped, notes }. next() and previous() return
// false when they step off the end, after dropping their own "current" mark, so
// the bar can carry on into the following provider. current is -1 until then.

const LIMIT = 1000;
const SLICE_MS = 8;
const FIELD_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'number']);
const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'TEXTAREA', 'SELECT', 'SVG', 'svg']);
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const shared = new Map();

// Folds case and Latin/Greek accents. Marks in other scripts (kana voicing,
// Indic vowel signs, the Cyrillic breve) change the letter, so they stay.
function foldGrapheme(grapheme) {
  if (/^\s+$/u.test(grapheme)) return ' ';
  const parts = grapheme.normalize('NFKD');
  const plain = /^[\p{Script=Latin}\p{Script=Greek}]/u.test(parts) ? parts.replace(/[\u0300-\u036f]/g, '') : parts;
  return plain.toLowerCase().replaceAll('ς', 'σ');
}

// starts[i] and ends[i] are the raw offsets behind folded code unit i. Both are
// -1 inside a grapheme, so a match can't begin or end halfway through one.
function fold(raw) {
  let text = '';
  const starts = [];
  const ends = [];
  for (const { segment, index } of segmenter.segment(raw)) {
    const folded = foldGrapheme(segment);
    if (folded === ' ' && text.endsWith(' ')) {
      ends[ends.length - 1] = index + segment.length;
      continue;
    }
    for (let i = 0; i < folded.length; i += 1) {
      starts.push(i === 0 ? index : -1);
      ends.push(i === folded.length - 1 ? index + segment.length : -1);
    }
    text += folded;
  }
  return { text, starts, ends };
}

function* occurrences(raw, needle) {
  const { text, starts, ends } = fold(raw);
  let from = 0;
  for (;;) {
    const at = text.indexOf(needle, from);
    if (at < 0) return;
    const last = at + needle.length - 1;
    if (starts[at] >= 0 && ends[last] >= 0) {
      yield [starts[at], ends[last]];
      from = last + 1;
    } else from = at + 1;
  }
}

const foldQuery = query => fold(query).text;

// Lets typing stay responsive on huge documents, and lets a newer keystroke
// abandon this search.
function createPacer(signal) {
  let since = performance.now();
  return async () => {
    signal?.throwIfAborted();
    if (performance.now() - since < SLICE_MS) return;
    await new Promise(resolve => setTimeout(resolve));
    signal?.throwIfAborted();
    since = performance.now();
  };
}

function highlight(name) {
  if (!globalThis.CSS?.highlights) return null;
  let set = shared.get(name);
  if (!set) {
    set = new globalThis.Highlight();
    if (name === 'nova-find-current') set.priority = 1;
    shared.set(name, set);
    CSS.highlights.set(name, set);
  }
  return set;
}

// ::highlight() rules in the document don't reach into shadow trees.
function styleShadowRoot(root) {
  if (!root.adoptedStyleSheets || root.__novaFindStyled) return;
  root.__novaFindStyled = true;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('::highlight(nova-find){background:#ffe066;color:#111}'
    + '::highlight(nova-find-current){background:#ff8c1a;color:#111}'
    + '[data-nova-find-current]{outline:3px solid #ff8c1a}');
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

function reveal(target) {
  const element = target.startContainer ? target.startContainer.parentElement : target;
  element?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

function composedChildren(element) {
  if (element.shadowRoot) {
    styleShadowRoot(element.shadowRoot);
    return element.shadowRoot.childNodes;
  }
  if (element.localName === 'slot') {
    const assigned = element.assignedNodes();
    if (assigned.length) return assigned;
  }
  if (element.localName === 'details' && !element.open) {
    return [...element.children].filter(child => child.localName === 'summary').slice(0, 1);
  }
  return element.childNodes;
}

// Screen-reader-only text is in the layout but nobody can see it.
const isClippedAway = style => style.position === 'absolute' && style.overflow === 'hidden'
  && parseFloat(style.width) <= 1 && parseFloat(style.height) <= 1;

// Splits a subtree into runs of text that read as one line of thought: inline
// tags join, anything block-like (cells included) separates.
function collect(root, isOwned) {
  const blocks = [];
  const fields = [];
  const notes = new Set();
  let run = [];
  const flush = () => {
    if (run.length) blocks.push(run);
    run = [];
  };
  const visit = (node, visible) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (visible && node.data) run.push(node);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.classList.contains('nova-find')) return;
    const style = getComputedStyle(node);
    if (style.display === 'none' || node.hasAttribute('inert') || node.hidden
      || style.contentVisibility === 'hidden' || Number(style.opacity || 1) === 0 || isClippedAway(style)) return;
    const shown = style.visibility !== 'hidden' && style.visibility !== 'collapse';
    const tag = node.tagName;
    if (isOwned(node)) {
      flush();
      return;
    }
    const joins = style.display === 'inline' || style.display === 'contents' || style.display === '';
    if (!joins || tag === 'BR') flush();

    if (tag === 'INPUT') {
      const type = (node.getAttribute('type') || 'text').toLowerCase();
      if (type === 'password') notes.add('Password fields are not searched.');
      else if (shown && FIELD_TYPES.has(type)) fields.push({ element: node, value: node.value, after: blocks.length });
    } else if (tag === 'TEXTAREA') {
      if (shown) fields.push({ element: node, value: node.value, after: blocks.length });
    } else if (tag === 'SELECT') {
      const label = node.selectedOptions?.[0]?.label;
      if (shown && label) fields.push({ element: node, value: label, after: blocks.length });
    } else if (tag === 'CANVAS') notes.add('Drawings and charts are not searched.');
    else if (tag === 'IFRAME' || tag === 'WEBVIEW') notes.add('Embedded pages are not searched.');
    else if (tag === 'IMG' && node.width >= 96) notes.add('Text inside images is not searched.');

    if (!SKIPPED_TAGS.has(tag)) {
      for (const child of composedChildren(node)) visit(child, shown);
    }
    if (!joins) flush();
  };
  visit(root, true);
  flush();
  return { blocks, fields, notes };
}

function rangeFor(nodes, offsets, start, end) {
  let first = 0;
  while (first < nodes.length - 1 && offsets[first + 1] <= start) first += 1;
  let last = first;
  while (last < nodes.length - 1 && offsets[last + 1] < end) last += 1;
  const range = document.createRange();
  range.setStart(nodes[first], start - offsets[first]);
  range.setEnd(nodes[last], end - offsets[last]);
  return range;
}

export function createTextProvider(root, { isOwned = () => false, onReveal } = {}) {
  let matches = [];
  let current = -1;
  const unmark = () => {
    const match = matches[current];
    if (!match) return;
    if (match.range) {
      highlight('nova-find-current')?.delete(match.range);
      highlight('nova-find')?.add(match.range);
    } else match.element.removeAttribute('data-nova-find-current');
  };
  const mark = index => {
    unmark();
    current = index;
    const match = matches[current];
    if (!match) return;
    const target = match.range ?? match.element;
    if (match.range) {
      highlight('nova-find')?.delete(match.range);
      highlight('nova-find-current')?.add(match.range);
    } else match.element.setAttribute('data-nova-find-current', '');
    reveal(target);
    onReveal?.(target);
  };
  const step = delta => {
    const index = current < 0 ? (delta > 0 ? 0 : matches.length - 1) : current + delta;
    if (index < 0 || index >= matches.length) {
      unmark();
      current = -1;
      return false;
    }
    mark(index);
    return true;
  };
  const clear = () => {
    unmark();
    for (const { range } of matches) if (range) highlight('nova-find')?.delete(range);
    matches = [];
    current = -1;
  };

  return {
    get current() { return current; },
    async search(query, { signal } = {}) {
      clear();
      const needle = foldQuery(query);
      const { blocks, fields, notes } = collect(root, isOwned);
      const found = [];
      let capped = false;
      const add = match => {
        if (found.length < LIMIT) found.push(match);
        else capped = true;
      };
      const pause = createPacer(signal);
      let field = 0;
      const addFieldsUpTo = position => {
        for (; field < fields.length && fields[field].after <= position; field += 1) {
          const { element, value } = fields[field];
          for (const [start] of occurrences(value, needle)) add({ element, start });
        }
      };
      for (let i = 0; needle && i < blocks.length && !capped; i += 1) {
        await pause();
        addFieldsUpTo(i);
        const nodes = blocks[i];
        const offsets = [];
        let raw = '';
        for (const node of nodes) {
          offsets.push(raw.length);
          raw += node.data;
        }
        for (const [start, end] of occurrences(raw, needle)) add({ range: rangeFor(nodes, offsets, start, end) });
      }
      if (needle) addFieldsUpTo(blocks.length);
      signal?.throwIfAborted();
      matches = found;
      for (const { range } of matches) if (range) highlight('nova-find')?.add(range);
      return { total: matches.length, capped, notes: [...notes] };
    },
    next: () => step(1),
    previous: () => step(-1),
    clear,
  };
}

// For virtual lists and paged data: searches what the source holds, then asks
// it to bring a row on screen. source is { count(), texts(index), reveal(index) },
// where reveal resolves to one element per string that texts() returned.
export function createDataProvider(source, { onReveal } = {}) {
  let matches = [];
  let current = -1;
  let needle = '';
  let painted = null;
  let turn = 0;
  const unpaint = () => {
    turn += 1;
    if (painted) highlight('nova-find-current')?.delete(painted);
    painted = null;
  };
  const show = async () => {
    unpaint();
    const mine = turn;
    const { row, part, nth } = matches[current];
    const elements = await source.reveal(row);
    const element = elements?.[part];
    if (mine !== turn || !element) return;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes = [];
    const offsets = [];
    let raw = '';
    while (walker.nextNode()) {
      nodes.push(walker.currentNode);
      offsets.push(raw.length);
      raw += walker.currentNode.data;
    }
    const span = [...occurrences(raw, needle)][nth];
    if (!span) return;
    painted = rangeFor(nodes, offsets, ...span);
    highlight('nova-find-current')?.add(painted);
    onReveal?.(painted);
  };
  const step = delta => {
    const index = current < 0 ? (delta > 0 ? 0 : matches.length - 1) : current + delta;
    if (index < 0 || index >= matches.length) {
      unpaint();
      current = -1;
      return false;
    }
    current = index;
    void show();
    return true;
  };
  const clear = () => {
    unpaint();
    matches = [];
    current = -1;
  };

  return {
    get current() { return current; },
    async search(query, { signal } = {}) {
      clear();
      needle = foldQuery(query);
      const found = [];
      let capped = false;
      const pause = createPacer(signal);
      const total = needle ? source.count() : 0;
      for (let row = 0; row < total && !capped; row += 1) {
        await pause();
        source.texts(row).forEach((text, part) => {
          let nth = 0;
          for (const _ of occurrences(text, needle)) {
            if (found.length < LIMIT) found.push({ row, part, nth: nth++ });
            else capped = true;
          }
        });
      }
      matches = found;
      return { total: matches.length, capped, notes: [] };
    },
    next: () => step(1),
    previous: () => step(-1),
    clear,
  };
}

// NW.js <webview> has its own find, as the Browser app already uses. It only
// sees what the guest has rendered, which the note says out loud.
export function createWebviewProvider(webview, { onCount } = {}) {
  let query = '';
  let total = 0;
  let current = -1;
  const notes = ['Only what this app has drawn so far is searched.'];
  const find = backward => new Promise(resolve => {
    let settled = false;
    const done = result => {
      if (settled || result?.canceled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(done, 1500);
    try {
      const returned = webview.find(query, { backward }, done);
      returned?.then?.(done, () => done());
    } catch {
      done();
    }
  });
  const apply = result => {
    if (typeof result?.numberOfMatches !== 'number') return false;
    total = result.numberOfMatches;
    current = result.activeMatchOrdinal - 1;
    return true;
  };
  const step = backward => {
    if (!total) return false;
    void find(backward).then(result => {
      if (apply(result)) onCount?.(current, total);
    });
    return true;
  };
  const clear = () => {
    total = 0;
    current = -1;
    try {
      webview.stopFinding?.('clear');
    } catch {
      // A guest that navigated or closed has nothing left to clear.
    }
  };

  return {
    // The guest wraps around by itself, so stepping never "leaves" it.
    get current() { return current; },
    async search(text, { signal } = {}) {
      clear();
      query = text;
      if (!query) return { total: 0, capped: false, notes: [] };
      const answered = apply(await find(false));
      signal?.throwIfAborted();
      if (!answered) return { total: 0, capped: false, notes: ['This app could not be searched.'], failed: true };
      return { total, capped: false, notes };
    },
    next: () => step(false),
    previous: () => step(true),
    clear,
  };
}

const registered = new WeakMap();

// Apps with paged or canvas content hang their own provider off an element.
export function registerProvider(element, provider) {
  registered.set(element, provider);
  return () => registered.delete(element);
}

const ownsContent = element => registered.has(element) || Boolean(element.novaFindSource)
  || element.localName === 'webview';

function providersFor(root, onReveal, onCount) {
  const owned = [];
  const walk = element => {
    if (element !== root && ownsContent(element)) {
      const style = getComputedStyle(element);
      if (style.display !== 'none' && style.visibility !== 'hidden' && !element.closest('[hidden], [inert]')) owned.push(element);
      return;
    }
    for (const child of element.shadowRoot?.children ?? []) walk(child);
    for (const child of element.children) walk(child);
  };
  walk(root);
  const text = createTextProvider(root, { isOwned: element => element !== root && ownsContent(element), onReveal });
  return [text, ...owned.map(element => {
    if (registered.has(element)) return registered.get(element);
    if (element.novaFindSource) return createDataProvider(element.novaFindSource, { onReveal });
    return createWebviewProvider(element, { onCount });
  })];
}

const icon = (label, glyph) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.textContent = glyph;
  return button;
};

export function createFindBar({ host, root, onClose, isStale }) {
  const returnFocus = document.activeElement;
  const element = document.createElement('div');
  element.className = 'nova-find';
  element.setAttribute('role', 'search');
  element.setAttribute('aria-label', 'Find in window');
  const input = document.createElement('input');
  input.type = 'text';
  input.setAttribute('aria-label', 'Find in window');
  input.placeholder = 'Find';
  input.autocomplete = 'off';
  input.spellcheck = false;
  const count = document.createElement('span');
  count.className = 'nova-find-count';
  count.setAttribute('role', 'status');
  const previousButton = icon('Previous match', '↑');
  const nextButton = icon('Next match', '↓');
  const closeButton = icon('Close find bar', '✕');
  const note = document.createElement('p');
  note.className = 'nova-find-note';
  note.setAttribute('role', 'status');
  element.append(input, count, previousButton, nextButton, closeButton, note);
  host.append(element);

  let providers = [];
  let results = [];
  let active = -1;
  let controller = null;
  let timer = null;
  let composing = false;
  let destroyed = false;

  // Stays out of the way of the match the user is looking at.
  const avoid = target => {
    element.classList.remove('nova-find-low');
    const match = target.getBoundingClientRect?.();
    const bar = element.getBoundingClientRect();
    if (match && match.bottom > bar.top && match.top < bar.bottom
      && match.right > bar.left && match.left < bar.right) element.classList.add('nova-find-low');
  };

  const totals = () => results.reduce((sum, result) => sum + result.total, 0);
  const report = () => {
    const total = totals();
    let position = 0;
    if (active >= 0) {
      position = results.slice(0, active).reduce((sum, result) => sum + result.total, 0) + providers[active].current + 1;
    }
    const capped = results.some(result => result.capped);
    if (!input.value) count.textContent = '';
    else if (results.some(result => result.failed) && !total) count.textContent = 'Can\u2019t search';
    else if (!total) count.textContent = 'No results';
    else count.textContent = `${position}/${total}${capped ? '+' : ''}`;
    note.textContent = input.value ? [...new Set(results.flatMap(result => result.notes))].join(' ') : '';
  };
  const onCount = () => report();

  const move = delta => {
    if (!totals()) return;
    const direction = delta > 0 ? 'next' : 'previous';
    let index = active < 0 ? (delta > 0 ? 0 : providers.length - 1) : active;
    for (let tries = 0; tries <= providers.length; tries += 1) {
      if (results[index]?.total && providers[index][direction]()) {
        active = index;
        break;
      }
      index = (index + delta + providers.length) % providers.length;
    }
    report();
  };

  // place is the ordinal to return to after the content changed underneath.
  const run = async (place = 0) => {
    clearTimeout(timer);
    timer = null;
    controller?.abort();
    const mine = controller = new AbortController();
    for (const provider of providers) provider.clear();
    providers = providersFor(root, avoid, onCount);
    results = [];
    active = -1;
    const query = input.value;
    if (query) count.textContent = 'Searching\u2026';
    try {
      for (const provider of providers) {
        results.push(await provider.search(query, { signal: mine.signal }));
        mine.signal.throwIfAborted();
      }
    } catch (error) {
      if (mine.signal.aborted) return;
      count.textContent = 'Can\u2019t search';
      note.textContent = 'Search failed in this window.';
      throw error;
    }
    const total = totals();
    let remaining = total ? Math.min(place, total - 1) : 0;
    active = results.findIndex(result => {
      if (remaining < result.total) return true;
      remaining -= result.total;
      return false;
    });
    // Webviews select their own first match during search().
    if (active >= 0 && providers[active].current < 0) {
      for (let i = 0; i <= remaining; i += 1) providers[active].next();
    }
    report();
  };

  const position = () => active < 0 ? 0
    : results.slice(0, active).reduce((sum, result) => sum + result.total, 0) + providers[active].current;
  // Throttled rather than debounced: a window that never stops changing
  // would otherwise never be searched again.
  const refresh = () => {
    if (!input.value || timer !== null || composing) return;
    timer = setTimeout(() => void run(position()), 200);
  };

  const changes = new MutationObserver(records => {
    // A modal opened over this bar, which could no longer be clicked.
    if (isStale?.()) return destroy({ restoreFocus: false });
    const ours = record => element.contains(record.target) || ownedAncestor(record.target);
    if (!records.every(ours)) refresh();
  });
  const ownedAncestor = node => {
    for (let at = node; at && at !== root; at = at.parentNode) {
      if (at.nodeType === Node.ELEMENT_NODE && ownsContent(at)) return true;
    }
    return false;
  };
  changes.observe(root, {
    subtree: true, childList: true, characterData: true,
    attributes: true, attributeFilter: ['hidden', 'inert', 'open', 'class', 'style'],
  });
  const onFieldInput = event => {
    if (!element.contains(event.target)) refresh();
  };
  root.addEventListener('input', onFieldInput);
  root.addEventListener('nova-find-data', refresh);
  root.addEventListener('loadstop', refresh, true);

  const destroy = ({ restoreFocus = true } = {}) => {
    if (destroyed) return;
    destroyed = true;
    clearTimeout(timer);
    controller?.abort();
    changes.disconnect();
    removal.disconnect();
    root.removeEventListener('input', onFieldInput);
    root.removeEventListener('nova-find-data', refresh);
    root.removeEventListener('loadstop', refresh, true);
    for (const provider of providers) provider.clear();
    const hadFocus = element.contains(document.activeElement);
    element.remove();
    if (restoreFocus && hadFocus && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    onClose?.();
  };
  // Closing the window or the modal takes the bar with it.
  const removal = new MutationObserver(() => {
    if (!element.isConnected) destroy({ restoreFocus: false });
  });
  for (let at = host; at; at = at.parentNode) removal.observe(at, { childList: true });

  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => {
    composing = false;
    void run();
  });
  input.addEventListener('input', event => {
    if (!composing && !event.isComposing) void run();
  });
  element.addEventListener('keydown', event => {
    if (event.altKey) return;
    event.stopPropagation();
    if (event.isComposing || composing || event.keyCode === 229) return;
    const command = event.ctrlKey || event.metaKey;
    if (event.key === 'Escape') {
      event.preventDefault();
      destroy();
    } else if (command && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      input.select();
    } else if ((command && event.key.toLowerCase() === 'g') || (event.key === 'Enter' && event.target === input)) {
      event.preventDefault();
      move(event.shiftKey ? -1 : 1);
    }
  });
  previousButton.addEventListener('click', () => move(-1));
  nextButton.addEventListener('click', () => move(1));
  closeButton.addEventListener('click', () => destroy());

  input.focus();
  return Object.freeze({
    element,
    input,
    focus: () => {
      input.focus();
      input.select();
    },
    destroy,
  });
}

const bars = new WeakMap();

// The topmost open modal inside a scope wins: the rest of the window can't be
// clicked, and a bar outside the dialog couldn't be either.
function scopeFor(target) {
  const shellModals = document.querySelectorAll('#system-modal-root .modal-dialog');
  if (shellModals.length) {
    const dialog = shellModals[shellModals.length - 1];
    return { host: dialog, root: dialog };
  }
  const windows = globalThis.OS?.windows;
  const win = target?.closest?.('.app-window') ?? windows?.get(globalThis.OS.focusedWindowId)?.element;
  if (!win) return null;
  // A closed sheet keeps aria-modal on its hidden panel, so only count what is shown.
  const modals = [...win.querySelectorAll('nova-modal[open] > dialog, nova-sheet[open], dialog[open], [aria-modal="true"]')]
    .filter(element => element.checkVisibility?.({ visibilityProperty: true }) ?? true);
  const modal = modals[modals.length - 1];
  if (modal) return { host: modal, root: modal };
  const content = win.querySelector('.window-content');
  return content ? { host: win, root: content } : null;
}

export function openFind(target = document.activeElement) {
  const scope = scopeFor(target);
  if (!scope) return null;
  let bar = bars.get(scope.host);
  if (bar) {
    bar.focus();
    return bar;
  }
  bar = createFindBar({
    ...scope,
    onClose: () => bars.delete(scope.host),
    isStale: () => {
      const now = scopeFor(scope.root);
      return Boolean(now) && now.host !== scope.host;
    },
  });
  bars.set(scope.host, bar);
  return bar;
}

// Runs in the guest, where the host cannot hear keys. The worst a hostile page
// can do by printing the marker itself is open a find bar.
const GUEST_MARKER = '__nova_find_shortcut__';
const GUEST_RELAY = `(() => {
  if (window.__novaFindRelay) return;
  window.__novaFindRelay = true;
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)
      || event.key.toLowerCase() !== 'f') return;
    event.preventDefault();
    console.log('${GUEST_MARKER}');
  });
})()`;

export function installFindShortcut() {
  const onKeydown = event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey
      || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return;
    // Ctrl+F belongs to the shell running in a terminal.
    if (event.target.closest?.('.xterm')) return;
    // Lock screen, launcher and other surfaces outside a window keep the key.
    if (event.target !== document.body && !event.target.closest?.('.app-window, #system-modal-root')) return;
    if (openFind(event.target)) event.preventDefault();
  };
  const onGuestLoad = event => {
    const webview = event.target;
    if (webview.localName !== 'webview' || !webview.closest('.app-window')) return;
    webview.executeScript?.({ code: GUEST_RELAY });
    if (webview.__novaFindHooked) return;
    webview.__novaFindHooked = true;
    webview.addEventListener('consolemessage', message => {
      if (message.message === GUEST_MARKER) openFind(webview);
    });
  };
  // window, not document: every app and shell handler gets to claim the key first.
  window.addEventListener('keydown', onKeydown);
  document.addEventListener('loadstop', onGuestLoad, true);
  return () => {
    window.removeEventListener('keydown', onKeydown);
    document.removeEventListener('loadstop', onGuestLoad, true);
  };
}

if (typeof window !== 'undefined' && !window.NovaFind) {
  window.NovaFind = Object.freeze({ open: openFind, registerProvider });
  installFindShortcut();
}
