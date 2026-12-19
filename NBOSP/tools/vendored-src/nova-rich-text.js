// <nova-rich-text> source for os.nova-rich-text. This file is the esbuild
// entry that tools/vendor-bundles.mjs bundles into
// js/libraries/os.nova-rich-text/nova-rich-text.js together with Tiptap
// (ProseMirror core). The app-facing surface is element-only: attributes
// and properties like the rest of the kit — no public reactivity or
// template API, no signals library.
//
// The toolbar is built from nova-button when os.nova-ui is loaded (the
// recommended `uses` pair), and falls back to native buttons so the
// library still works standalone. Labels are text, never HTML, and content
// reaches ProseMirror through its schema parser, so an app page with a
// strict script-src CSP stays clean.
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';

// [command, label, ariaLabel, activeCheck] — activeCheck probes
// editor.isActive() to flip aria-pressed while the selection carries the
// mark or node.
const TOOLBAR_ITEMS = [
  { command: 'bold', label: 'B', aria: 'Bold', active: editor => editor.isActive('bold') },
  { command: 'italic', label: 'I', aria: 'Italic', active: editor => editor.isActive('italic') },
  { command: 'strike', label: 'S', aria: 'Strikethrough', active: editor => editor.isActive('strike') },
  { command: 'code', label: '<>', aria: 'Inline code', active: editor => editor.isActive('code') },
  { separator: true },
  { command: 'h1', label: 'H1', aria: 'Heading 1', active: editor => editor.isActive('heading', { level: 1 }) },
  { command: 'h2', label: 'H2', aria: 'Heading 2', active: editor => editor.isActive('heading', { level: 2 }) },
  { separator: true },
  { command: 'bulletList', label: '• List', aria: 'Bulleted list', active: editor => editor.isActive('bulletList') },
  { command: 'orderedList', label: '1. List', aria: 'Numbered list', active: editor => editor.isActive('orderedList') },
  { command: 'blockquote', label: '❝', aria: 'Blockquote', active: editor => editor.isActive('blockquote') },
  { command: 'codeBlock', label: 'Block', aria: 'Code block', active: editor => editor.isActive('codeBlock') },
  { separator: true },
  { command: 'undo', label: 'Undo', aria: 'Undo' },
  { command: 'redo', label: 'Redo', aria: 'Redo' },
];

function runCommand(editor, command) {
  const chain = editor.chain().focus();
  switch (command) {
    case 'bold': return chain.toggleBold().run();
    case 'italic': return chain.toggleItalic().run();
    case 'strike': return chain.toggleStrike().run();
    case 'code': return chain.toggleCode().run();
    case 'h1': return chain.toggleHeading({ level: 1 }).run();
    case 'h2': return chain.toggleHeading({ level: 2 }).run();
    case 'bulletList': return chain.toggleBulletList().run();
    case 'orderedList': return chain.toggleOrderedList().run();
    case 'blockquote': return chain.toggleBlockquote().run();
    case 'codeBlock': return chain.toggleCodeBlock().run();
    case 'undo': return editor.commands.undo();
    case 'redo': return editor.commands.redo();
    default: return false;
  }
}

function makeToolbarButton({ label, aria }) {
  // nova-button when the kit is loaded, a native button otherwise: the
  // element contract (click activates, aria-label names it) is identical.
  const button = typeof customElements !== 'undefined' && customElements.get('nova-button')
    ? document.createElement('nova-button')
    : document.createElement('button');
  if (button.tagName === 'BUTTON') button.type = 'button';
  button.textContent = label;
  button.setAttribute('aria-label', aria);
  button.setAttribute('data-nova-rt-command', aria.toLowerCase());
  return button;
}

const hasDom = typeof document !== 'undefined' && typeof HTMLElement !== 'undefined';

class NovaRichText extends (hasDom ? HTMLElement : class {}) {
  static get observedAttributes() { return ['disabled']; }

  // The serialized HTML document. Setting it replaces the editor content;
  // like a native input, a programmatic write fires no input event.
  get value() {
    return this.__editor ? this.__editor.getHTML() : (this.getAttribute('value') ?? '');
  }

  set value(html) {
    if (this.__editor) this.__editor.commands.setContent(html ?? '', { emitUpdate: false });
    else this.setAttribute('value', html ?? '');
  }

  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

  focus() { this.__editor?.commands.focus(); }

  connectedCallback() {
    if (this.__novaReady) return;
    this.__novaReady = true;

    // Initial content: the value attribute, else the element's light-DOM
    // children (the authored markup).
    const initial = this.getAttribute('value') ?? this.innerHTML;

    const toolbar = document.createElement('div');
    toolbar.className = 'nova-rich-text-toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', 'Formatting');
    this.__buttons = [];
    for (const item of TOOLBAR_ITEMS) {
      if (item.separator) {
        const line = document.createElement('div');
        line.className = 'nova-menu-separator';
        line.setAttribute('role', 'separator');
        toolbar.append(line);
        continue;
      }
      const button = makeToolbarButton(item);
      button.addEventListener('click', () => {
        if (this.disabled || !this.__editor) return;
        runCommand(this.__editor, item.command);
      });
      button.__novaRtActive = item.active ?? null;
      this.__buttons.push(button);
      toolbar.append(button);
    }
    this.__toolbar = toolbar;

    const host = document.createElement('div');
    host.className = 'nova-rich-text-editor';
    host.setAttribute('aria-label', this.getAttribute('aria-label') || 'Rich text');
    this.__host = host;

    this.textContent = '';
    this.append(toolbar, host);

    this.__editor = new Editor({
      element: host,
      extensions: [StarterKit],
      content: initial,
      editable: !this.disabled,
      onUpdate: () => {
        this.dispatchEvent(new Event('input', { bubbles: true }));
      },
    });
    this.__editor.on('transaction', () => this.__syncToolbar());
    this.__syncToolbar();
  }

  disconnectedCallback() {
    this.__editor?.destroy();
    this.__editor = null;
    this.__novaReady = false;
  }

  attributeChangedCallback() {
    if (!this.__novaReady) return;
    this.__editor?.setEditable(!this.disabled);
    for (const button of this.__buttons ?? []) {
      if (button.tagName === 'BUTTON') button.disabled = this.disabled;
      else button.toggleAttribute('disabled', this.disabled);
    }
  }

  __syncToolbar() {
    const editor = this.__editor;
    if (!editor) return;
    for (const button of this.__buttons ?? []) {
      const pressed = button.__novaRtActive ? button.__novaRtActive(editor) === true : false;
      button.setAttribute('aria-pressed', String(pressed));
      if (pressed) button.setAttribute('data-nova-rt-active', '');
      else button.removeAttribute('data-nova-rt-active');
    }
  }
}

if (hasDom && typeof customElements !== 'undefined' && !customElements.get('nova-rich-text')) {
  customElements.define('nova-rich-text', NovaRichText);
}

export { NovaRichText };
