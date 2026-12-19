// Optimized Modal service using high-efficiency delegated handling to limit active closures
// Localised strings — NovaI18n core engine (js/core/core/i18n.js) evaluated
// before this service script; identity fallback for stripped-down contexts.
var _t = (typeof window !== 'undefined' && typeof window._t === 'function')
  ? window._t
  : (key, vars) => key;

const ModalService = {
  /**
   * Central core utility to generate and display fully flexible, optimized modals or prompts
   */
  show(title, body, actions, inputType, defaultInputValue = '', options = {}) {
    return new Promise((resolve) => {
      // System dialogs are a host-level surface. Keep the modal portal outside
      // any app window/webview stacking context so Settings confirmations can
      // never become visually trapped inside the Settings content surface.
      let modalRoot = document.getElementById('system-modal-root');
      if (!modalRoot) {
        modalRoot = document.createElement('div');
        modalRoot.id = 'system-modal-root';
        Object.assign(modalRoot.style, {
          position: 'fixed',
          inset: '0',
          width: '100vw',
          height: '100vh',
          zIndex: '2147483000',
          pointerEvents: 'none',
          isolation: 'isolate',
        });
        document.body.appendChild(modalRoot);
      }

      // The modal is the kit's nova-sheet: the element is the overlay, the
      // panel carries role=dialog, aria-modal and the heading, and Escape,
      // the backdrop and the header close button all dispatch close. The
      // panel picks up the host's .modal-dialog chrome class and the variant
      // dataset after connection (see below). Content goes straight into
      // the sheet — the connection step adopts it into the panel.
      const overlay = createEl('nova-sheet', { heading: title || '' });
      overlay.style.pointerEvents = 'auto';
      const variant = options && options.variant ? String(options.variant) : null;

      // Append textual information or an existing detached DOM branch
      let bodyDiv = null;
      if (typeof body === 'string') {
        bodyDiv = createEl('div', { className: 'modal-body', textContent: body });
        overlay.appendChild(bodyDiv);
      } else if (body instanceof HTMLElement) {
        bodyDiv = createEl('div', { className: 'modal-body' });
        if (variant === 'developer-warning') bodyDiv.style.padding = '0 0 18px 0';
        bodyDiv.appendChild(body);
        overlay.appendChild(bodyDiv);
      }

      // Optional selection value owned by a custom body (used by native
      // Settings pickers such as Default Apps). Body rows can carry
      // [data-modal-value] and the modal's primary action submits the current
      // selection without requiring the guest app to render its own overlay.
      let bodySelection;
      if (bodyDiv) {
        const selected = bodyDiv.querySelector('[data-modal-selected="true"]');
        if (selected) bodySelection = selected.getAttribute('data-modal-value');
        bodyDiv.addEventListener('click', (e) => {
          const option = e.target.closest?.('[data-modal-value]');
          if (!option || !bodyDiv.contains(option)) return;
          bodySelection = option.getAttribute('data-modal-value');
          for (const el of bodyDiv.querySelectorAll('[data-modal-value]')) {
            const on = el === option;
            el.setAttribute('data-modal-selected', on ? 'true' : 'false');
            el.setAttribute('aria-checked', on ? 'true' : 'false');
            if (el.dataset.modalSelectedStyle === 'radio') {
              el.style.borderColor = on ? 'var(--accent)' : 'transparent';
              el.style.background = on ? 'var(--accent-muted)' : 'transparent';
              const dot = el.querySelector('[data-modal-radio-dot]');
              if (dot) {
                dot.style.opacity = on ? '1' : '0';
                /* v8 ignore start — defensive: an in-tree element always has a
                   parentElement (null only when the parent is the Document,
                   which radio dots never are); guarded for stripped contexts. */
                if (dot.parentElement) dot.parentElement.style.borderColor = on ? 'var(--accent)' : 'var(--border)';
                /* v8 ignore stop */
              }
            }
          }
        });
      }

      // Combined dynamic Input Layer (Supports standard field inputs as well as prompt mode)
      let modalInput = null;
      if (inputType || defaultInputValue) {
        const inputWrap = createEl('div', { className: 'modal-body', style: 'padding-top: 0;' });
        modalInput = createEl('input', {
          id: 'modal-input-field',
          name: 'modal-input',
          className: 'input',
          type: inputType || 'text',
          value: defaultInputValue,
          style: 'width: 100%; margin-top: 4px;',
          'aria-label': title || _t('shell.modal.inputAria')
        });
        inputWrap.appendChild(modalInput);
        overlay.appendChild(inputWrap);
      }

      // Render the actions layout block
      const actionsDiv = createEl('div', { className: 'modal-actions' });
      const buttonArray = actions || [{ label: _t('common.ok'), primary: true, value: true }];
      const btnLen = buttonArray.length;

      for (let i = 0; i < btnLen; i++) {
        const act = buttonArray[i];
        const btn = createEl('button', {
          className: 'btn' + (act.primary ? ' btn-primary' : '') + (act.danger ? ' btn-danger' : ''),
          textContent: act.label
        });
        
        // Pass resolution values down straight to the DOM node context
        btn._actionValue = act.value;
        btn._actionLabel = act.label;
        btn._hasExplicitValue = act.value !== undefined;
        
        actionsDiv.appendChild(btn);
      }
      overlay.appendChild(actionsDiv);

      // Central Clean Closure Resolution
      const terminateModal = (outputValue) => {
        overlay.remove();
        resolve(outputValue);
      };

      // The sheet contract: Escape on the panel, a backdrop click and the
      // header close button all dispatch close — the modal resolves null,
      // exactly what the old Escape/backdrop handlers did.
      overlay.addEventListener('close', () => terminateModal(null));

      // Event Delegation: Intercept clicks on the overlay to reduce functional allocations
      overlay.addEventListener('click', (e) => {
        const target = e.target;
        
        // Fired when selecting the transparent background area outside the modal bounds
        if (target === overlay) {
          return terminateModal(null);
        }

        // Fired when clicking an option button inside the modal dialog box
        const btn = target.closest('button');
        if (btn && actionsDiv.contains(btn)) {
          if (modalInput) {
            const actionValue = btn._hasExplicitValue ? btn._actionValue : btn._actionLabel;
            return terminateModal(actionValue === null ? null : modalInput.value);
          }
          const actionValue = btn._hasExplicitValue ? btn._actionValue : btn._actionLabel;
          if (actionValue === '__MODAL_SUBMIT_SELECTION__') {
            return terminateModal(bodySelection ?? null);
          }
          if (actionValue === '__MODAL_SUBMIT_CUSTOM__') {
            let value = null;
            try { value = typeof options?.collect === 'function' ? options.collect(bodyDiv) : null; }
            catch { value = null; }
            return terminateModal(value);
          }
          return terminateModal(actionValue);
        }
      });

      // Efficient capture of key presses on the input fields
      if (modalInput) {
        modalInput.addEventListener('keydown', (e) => {
          const key = e.key;
          if (key === 'Enter') {
            e.preventDefault();
            terminateModal(modalInput.value);
          } else if (key === 'Escape') {
            e.preventDefault();
            terminateModal(null);
          }
        });
      }

      // Portal the overlay into the host-level modal root in one paint.
      modalRoot.appendChild(overlay);
      // Connection built the sheet panel: give it the host's dialog chrome
      // class and the variant tagging, then open it — which focuses the
      // panel so Tab lands inside (the sheet's own contract).
      const panel = overlay.querySelector('.nova-sheet-panel');
      if (panel) {
        panel.classList.add('modal-dialog');
        if (variant) {
          panel.dataset.modalVariant = variant;
          if (variant === 'developer-warning') {
            Object.assign(panel.style, {
              background: 'var(--bg-elevated,#1b1f23)',
              border: '1px solid var(--text-danger,#f85149)',
              borderRadius: '12px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(248,81,73,0.25)',
              padding: '28px',
              maxWidth: '520px',
              width: '92%',
            });
          }
        }
      }
      overlay.open = true;

      // Manage view element focus thresholds safely — the sheet header's
      // close button exists now, so the first ACTION button is queried
      // explicitly instead of "whatever button is first".
      if (modalInput) {
        modalInput.focus();
        if (defaultInputValue) modalInput.select();
      } else {
        overlay.querySelector('.modal-actions button')?.focus();
      }
    });
  }
};

// Global backward compatibility layer mapping directly to our optimized architecture.
// Forwards every argument: window callers can pass defaultInputValue and the
// options bag (variant, collect) exactly like the in-realm ModalService.show
// call below — dropping them here made those paths unreachable from the shell.
function showModal(title, body, actions, inputType, ...rest) {
  return ModalService.show(title, body, actions, inputType, ...rest);
}

function showPrompt(title, defaultValue) {
  return ModalService.show(
    title, 
    null, 
    [
      // value:null keeps the Cancel resolution independent of its label —
      // callers treat it exactly like Escape/overlay-dismiss, and the
      // button text can be localised without changing the return contract.
      { label: _t('common.cancel'), value: null }, 
      { label: _t('common.ok'), primary: true, value: true }
    ], 
    'text', 
    defaultValue
  );
}

// Bind cleanly across global namespaces
window.showModal = showModal;
// Fixed to expose globally so external features can invoke it correctly
window.showPrompt = showPrompt;