(() => {
  // Calculator — the C7 fixture for the properties-plus-light-DOM pattern.
  //
  // One engine (HardcoreParser + the key actions), two mounts:
  //
  //   mountNova     — the fixture itself: kit elements, state on vendored
  //                   signals, the grid rendered by vendored lit-html. It
  //                   runs wherever the platform provides window.NovaLibraries
  //                   (the manifest declares all three libraries in "uses").
  //   mountClassic  — the plain-DOM mount that needs nothing but native
  //                   elements. It keeps the bare guest HTML path and test
  //                   harnesses working unchanged, and it is the fallback
  //                   when the libraries are unavailable.
  //
  // The parser is allocation-light on purpose: char-code scanning, no
  // regex, no token array.

  function createEl(tag, properties = {}) {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(properties)) {
      if (key === 'style') {
        element.style.cssText = value;
      } else if (key in element) {
        element[key] = value;
      } else {
        element.setAttribute(key, value);
      }
    }
    return element;
  }

  // ── Allocation-Light Character-Code Parser ───────────────────────────────
  class HardcoreParser {
    #s = '';
    #len = 0;
    #i = 0;

    evaluate(raw) {
      this.#s = String(raw);
      this.#len = this.#s.length;
      this.#i = 0;

      const v = this.#addSub();
      this.#skip();

      if (this.#i < this.#len) throw new SyntaxError();
      // NaN check: v !== v; Infinity/-Infinity check (also catches ÷0)
      if (v !== v || v === Infinity || v === -Infinity) throw new RangeError();
      return v;
    }

    #skip() {
      while (this.#i < this.#len) {
        const c = this.#s.charCodeAt(this.#i);
        if (c === 32 || c === 9 || c === 13 || c === 10) {
          this.#i++;
        } else {
          break;
        }
      }
    }

    // #eat advances #i only on a match; returns false without consuming otherwise.
    // Loop termination in #mulDiv/#addSub depends on this non-consuming false path.
    #eat(code) {
      this.#skip();
      if (this.#i < this.#len && this.#s.charCodeAt(this.#i) === code) {
        this.#i++;
        return true;
      }
      return false;
    }

    #num() {
      this.#skip();
      let v = 0;
      let decimals = -1;
      let sawDigit = false;

      while (this.#i < this.#len) {
        const c = this.#s.charCodeAt(this.#i);
        if (c >= 48 && c <= 57) { // '0'-'9'
          sawDigit = true;
          v = v * 10 + (c - 48);
          if (decimals >= 0) decimals++;
          this.#i++;
        } else if (c === 46) { // '.'
          if (decimals >= 0) throw new SyntaxError();
          decimals = 0;
          this.#i++;
        } else {
          break;
        }
      }

      if (!sawDigit) throw new SyntaxError();
      return decimals > 0 ? v / Math.pow(10, decimals) : v;
    }

    #primary(depth = 0) {
      if (depth > 1000) throw new SyntaxError();
      if (this.#eat(43)) return  this.#primary(depth + 1); // '+'
      if (this.#eat(45)) return -this.#primary(depth + 1); // '-'
      if (this.#eat(40)) {                        // '('
        const v = this.#addSub(depth);
        if (!this.#eat(41)) throw new SyntaxError(); // ')'
        return v;
      }
      return this.#num();
    }

    #mulDiv(depth = 0) {
      let v = this.#primary(depth);
      while (this.#i < this.#len) {
        if      (this.#eat(215)) v *= this.#primary(depth); // '×'
        else if (this.#eat(247)) v /= this.#primary(depth); // '÷'
        else if (this.#eat(37))  v %= this.#primary(depth); // '%'
        else break;
      }
      return v;
    }

    #addSub(depth = 0) {
      let v = this.#mulDiv(depth);
      while (this.#i < this.#len) {
        if      (this.#eat(43)) v += this.#mulDiv(depth); // '+'
        else if (this.#eat(45)) v -= this.#mulDiv(depth); // '-'
        else break;
      }
      return v;
    }
  }

  const LABELS = [
    'C', '⌫', '%', '÷',
    '7', '8', '9', '×',
    '4', '5', '6', '−',
    '1', '2', '3', '+',
    '0', '.', '(', ')',
  ];

  // One key-action switch shared by both mounts; the handlers come from the
  // active engine.
  function handleKeyAction(key, engine) {
    switch (key) {
      case '=':  engine.equals(); break;
      case 'C':  engine.clearAll(); break;
      case '⌫': engine.backspace(); break;
      default:   engine.append(key === '−' ? '-' : key); break;
    }
  }

  // ── The fixture mount: kit elements, signals, lit-html ───────────────────
  function mountNova(content, parser, { lit, signals }) {
    const { html, render } = lit;
    const { signal, effect } = signals;

    content.style.cssText = 'display:flex;flex-direction:column;height:100%;padding:14px;background:var(--bg-base);gap:10px;';

    const style = document.createElement('style');
    style.textContent = `
      #calculator-display { width: 100%; }
      #calculator-display input {
        height: 58px; font-size: 28px; font-weight: 600;
        text-align: right; font-family: var(--nova-font-mono);
      }
      #calculator-grid { gap: 6px; }
      #calculator-grid nova-button { height: 42px; font-size: 16px; font-weight: 600; }
    `;
    content.append(style);

    const display = createEl('nova-text-field', {
      id:        'calculator-display',
      name:      'calculator-display',
      placeholder: '0',
    });
    display.setAttribute('readonly', '');

    const result = createEl('div', {
      className: 'nova-caption',
      style: 'min-height:18px;padding:0 4px;text-align:right;font-family:var(--nova-font-mono);',
    });

    const grid = createEl('div', {
      id: 'calculator-grid',
      style: 'display:grid;grid-template-columns:repeat(4,1fr);flex:none;align-content:start;',
    });

    // ── State on signals; the display and result line are effects of it ────
    const expr = signal('');
    const evaluated = signal(false);

    const engine = {
      append(v) {
        const c = v.charCodeAt(0);
        if (evaluated.value && ((c >= 48 && c <= 57) || c === 46)) expr.value = '';
        evaluated.value = false;
        expr.value += v;
      },
      clearAll() {
        evaluated.value = false;
        expr.value = '';
      },
      backspace() {
        evaluated.value = false;
        expr.value = expr.value.slice(0, -1);
      },
      equals() {
        if (!expr.value) return;
        try {
          expr.value = String(parser.evaluate(expr.value));
          evaluated.value = true;
        } catch {
          result.textContent = '= Error: Invalid expression';
        }
      },
    };

    // ── Event wiring ─────────────────────────────────────────────────────────
    const ac = new AbortController();
    const { signal: abort } = ac;

    content.addEventListener('keydown', (e) => {
      const k = e.key;
      switch (k) {
        case '*': e.preventDefault(); engine.append('×'); break;
        case '/': e.preventDefault(); engine.append('÷'); break;
        case '+': case '-': case '(': case ')':
        case '%': case '.': case '0': case '1': case '2': case '3':
        case '4': case '5': case '6': case '7': case '8': case '9':
          e.preventDefault(); engine.append(k); break;
        case '−': e.preventDefault(); engine.append('-'); break;
        case 'Enter': case '=': e.preventDefault(); engine.equals(); break;
        case 'Backspace': e.preventDefault(); engine.backspace(); break;
        case 'Escape':    e.preventDefault(); engine.clearAll(); break;
      }
    }, { signal: abort });

    // ── Mount ─────────────────────────────────────────────────────────────────
    content.append(display, result, grid);

    // The grid is the declarative part: one template, twenty-one buttons.
    // Labels are the buttons' own content; the event binds per button, so
    // no data-key delegation is needed (data-key stays for tests).
    render(html`
      ${LABELS.map(label => html`
        <nova-button data-key=${label} @click=${() => handleKeyAction(label, engine)}>${label}</nova-button>
      `)}
      <nova-button data-key="=" @click=${() => engine.equals()} style="grid-column:1/-1">=</nova-button>
    `, grid);

    content.tabIndex = 0;
    requestAnimationFrame(() => content.focus());

    // Runs once now and again on every coalesced signal write.
    effect(() => {
      const value = expr.value;
      display.value = value;
      const input = display.querySelector('input');
      if (input) input.scrollLeft = 9999;
      if (!value) { result.textContent = 'Ready'; return; }
      try {
        result.textContent = `= ${parser.evaluate(value)}`;
      } catch {
        result.textContent = '= Error: Invalid expression';
      }
    });

    return () => ac.abort();
  }

  // ── The fallback mount: plain DOM, no libraries ──────────────────────────
  function mountClassic(content, parser) {
    const parser_ = parser;

    // ── DOM construction ─────────────────────────────────────────────────────
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;padding:14px;background:var(--bg-base);gap:10px;';

    const display = createEl('input', {
      id:        'calculator-display',
      name:      'calculator-display',
      type:      'text',
      value:     '',
      readonly:  'readonly',
      inputMode: 'none',
      placeholder: '0',
      style: 'width:100%;height:58px;border:1px solid var(--border-default);border-radius:14px;background:var(--bg-elevated);color:var(--text-primary);font-size:28px;font-weight:600;text-align:right;padding:0 14px;outline:none;font-family:var(--nova-font-mono);box-sizing:border-box;'
    });

    const result = createEl('div', {
      textContent: 'Ready',
      style: 'min-height:18px;font-size:11px;color:var(--text-muted);padding:0 4px;font-family:var(--nova-font-mono);text-align:right;'
    });

    const buttons = createEl('div', {
      style: 'display:grid;grid-template-columns:repeat(4,1fr);gap:6px;flex:none;align-content:start;'
    });

    // ── Helpers ───────────────────────────────────────────────────────────────
    // Single scroll helper — was duplicated in update() and equals()
    const scrollEnd = () => { display.scrollLeft = 9999; };

    // Unified result line formatter — prefixes both success and error
    // consistently so the display line always reads as "= value" or "= Error: …"
    const setResult = (text, isError = false) => {
      result.textContent = isError ? `= Error: ${text}` : `= ${text}`;
    };

    // ── Action logic ──────────────────────────────────────────────────────────
    let isEvaluated = false;
    let expr = '';

    const update = () => {
      display.value = expr;
      scrollEnd();

      if (!expr) { result.textContent = 'Ready'; return; }

      try {
        setResult(String(parser_.evaluate(expr)));
      } catch {
        setResult('Invalid expression', true);
      }
    };

    const engine = {
      append(v) {
        const c = v.charCodeAt(0);
        if (isEvaluated && ((c >= 48 && c <= 57) || c === 46)) expr = '';
        isEvaluated = false;
        expr    += v;
        update();
      },
      clearAll() {
        expr     = '';
        isEvaluated = false;
        update();
      },
      backspace() {
        isEvaluated = false;
        expr     = expr.slice(0, -1);
        update();
      },
      equals() {
        if (!expr) return;
        try {
          const out = parser_.evaluate(expr);
          expr     = String(out);
          isEvaluated = true;
          display.value = expr;
          scrollEnd();
          setResult(expr);
        } catch {
          setResult('Invalid expression', true);
        }
      },
    };

    // ── Button layout ─────────────────────────────────────────────────────────
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < LABELS.length; i++) {
      fragment.appendChild(createEl('button', {
        textContent: LABELS[i],
        'data-key':  LABELS[i],
        style: 'height:42px;border:1px solid var(--border-default);border-radius:12px;background:var(--bg-overlay);color:var(--text-primary);font-size:16px;font-weight:600;cursor:pointer;transition:transform 0.05s ease;'
      }));
    }

    fragment.appendChild(createEl('button', {
      textContent: '=',
      'data-key':  '=',
      style: 'height:42px;border:1px solid var(--accent);border-radius:12px;background:var(--accent);color:var(--text-on-accent);font-size:16px;font-weight:700;cursor:pointer;grid-column:1/-1;transition:transform 0.05s ease;'
    }));

    buttons.appendChild(fragment);

    // ── Event wiring ─────────────────────────────────────────────────────────
    const ac = new AbortController();
    const { signal } = ac;

    buttons.addEventListener('click', ({ target }) => {
      const btn = target.closest('[data-key]');
      if (btn) handleKeyAction(btn.dataset.key, engine);
    }, { signal });

    let pressedBtn = null;
    buttons.addEventListener('pointerdown', ({ target }) => {
      const btn = target.closest('[data-key]');
      if (!btn) return;
      pressedBtn = btn;
      btn.style.transform = 'scale(0.98)';
    }, { signal });

    const releaseBtn = () => {
      if (!pressedBtn) return;
      pressedBtn.style.transform = '';
      pressedBtn = null;
    };

    buttons.addEventListener('pointerup',     releaseBtn, { signal });
    buttons.addEventListener('pointercancel', releaseBtn, { signal });
    buttons.addEventListener('pointerleave',  releaseBtn, { signal });

    content.addEventListener('keydown', (e) => {
      const k = e.key;
      switch (k) {
        case '*': e.preventDefault(); engine.append('×'); break;
        case '/': e.preventDefault(); engine.append('÷'); break;
        case '+': case '-': case '(': case ')':
        case '%': case '.': case '0': case '1': case '2': case '3':
        case '4': case '5': case '6': case '7': case '8': case '9':
          e.preventDefault(); engine.append(k); break;
        case '−': e.preventDefault(); engine.append('-'); break;
        case 'Enter': case '=': e.preventDefault(); engine.equals(); break;
        case 'Backspace': e.preventDefault(); engine.backspace(); break;
        case 'Escape':    e.preventDefault(); engine.clearAll(); break;
      }
    }, { signal });

    // ── Mount ─────────────────────────────────────────────────────────────────
    content.append(display, result, buttons);
    content.tabIndex = 0;
    requestAnimationFrame(() => content.focus());
    update();

    return () => ac.abort();
  }

  function mountCalculator(content, libraries) {
    const parser = new HardcoreParser();
    return libraries
      ? mountNova(content, parser, libraries)
      : mountClassic(content, parser);
  }

  // The platform defines window.NovaLibraries for apps whose manifest
  // declares "uses", on the trusted host (launchUnrestrictedHostApp defines
  // it around the entry script and init) and in the webview guest
  // (libraryLoaderScript) alike. Without it — bare guest HTML, test
  // harnesses — the classic mount runs synchronously so the app is up the
  // moment the script finishes, and both fallback paths warn: a silent
  // fallback once made the host run mountClassic while everything upstream
  // reported success.
  function resolveLibraries() {
    const libraries = window.NovaLibraries;
    if (typeof libraries?.import !== 'function') return null;
    return Promise.all([
      libraries.import('os.lit-html'),
      libraries.import('os.signals-core'),
    ]).then(([lit, signals]) => ({ lit, signals }));
  }

  function mountRoot(root, state) {
    const libraries = resolveLibraries();
    if (!libraries) {
      console.warn('[Calculator] window.NovaLibraries is unavailable; using the classic mount');
      state?.cleanups?.push(mountCalculator(root));
      return;
    }
    libraries.then(resolved => {
      state?.cleanups?.push(mountCalculator(root, resolved));
    }).catch(error => {
      console.warn('[Calculator] library import failed; using the classic mount', error);
      state?.cleanups?.push(mountCalculator(root));
    });
  }

  if (window.__novaUnrestrictedPackage?.id === 'com.nbosp.calculator' &&
      typeof registerApp === 'function') {
    registerApp({
      id: 'com.nbosp.calculator',
      name: 'Calculator',
      version: '3.0.2',
      icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
      category: 'utilities',
      permissions: [],
      defaultSize: [320, 440],
      minSize: [280, 380],
      resizable: true,
      init(content, state) {
        const root = document.createElement('main');
        root.id = 'calculator-root';
        root.setAttribute('aria-label', 'Calculator');
        root.style.cssText = 'width:100%;height:100%;';
        content.appendChild(root);
        mountRoot(root, state);
      },
    });
  } else {
    const root = document.getElementById('calculator-root');
    if (!root) throw new Error('Calculator root element is missing');
    let cleanup = null;
    const libraries = resolveLibraries();
    if (!libraries) {
      console.warn('[Calculator] window.NovaLibraries is unavailable; using the classic mount');
      cleanup = mountCalculator(root);
    } else {
      libraries.then(resolved => {
        cleanup = mountCalculator(root, resolved);
      }).catch(error => {
        console.warn('[Calculator] library import failed; using the classic mount', error);
        cleanup = mountCalculator(root);
      });
    }
    window.addEventListener('pagehide', () => {
      if (typeof cleanup === 'function') cleanup();
    }, { once: true });
  }
})();
