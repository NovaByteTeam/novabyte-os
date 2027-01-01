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
import { Editor, Node, mergeAttributes } from '@tiptap/core';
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
  { command: 'link', label: 'Link', aria: 'Insert link', active: editor => editor.isActive('link') },
  { command: 'image', label: 'Image', aria: 'Insert image', active: () => false },
  { separator: true },
  { command: 'undo', label: 'Undo', aria: 'Undo' },
  { command: 'redo', label: 'Redo', aria: 'Redo' },
];

// The default toolbar: every built-in command in its documented order.
const DEFAULT_TOOLBAR = TOOLBAR_ITEMS.map(item => (item.separator ? 'separator' : item.command));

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

// Inline image node, built from @tiptap/core's Node primitive so no extra
// package ships in the bundle. alt and title round-trip through the schema.
const NovaImage = Node.create({
  name: 'novaImage',
  inline: true,
  group: 'inline',
  draggable: true,
  addAttributes() {
    return {
      src: {},
      alt: { default: null },
      title: { default: null },
    };
  },
  parseHTML() {
    return [{ tag: 'img[src]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes)];
  },
  addCommands() {
    return {
      insertNovaImage: options => ({ commands }) => commands.insertContent({
        type: this.name,
        attrs: options,
      }),
    };
  },
});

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
  static get observedAttributes() { return ['disabled', 'toolbar']; }

  // The serialized HTML document. Setting it replaces the editor content;
  // like a native input, a programmatic write fires no input event.
  get value() {
    return this.__editor ? this.__editor.getHTML() : (this.getAttribute('value') ?? '');
  }

  set value(html) {
    if (this.__editor) this.__editor.commands.setContent(html ?? '', { emitUpdate: false });
    else this.setAttribute('value', html ?? '');
  }

  get disabled() {
    return this.hasAttribute('disabled');
  }
  set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

  // The toolbar list: command names and 'separator' entries. Defaults to
  // the built-in set; assigning a new list rebuilds the toolbar in place.
  // Unknown names are ignored, so a renamed command never breaks a page.
  get toolbar() {
    const raw = this.getAttribute('toolbar');
    if (!raw) return [...DEFAULT_TOOLBAR];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [...DEFAULT_TOOLBAR];
    } catch {
      return [...DEFAULT_TOOLBAR];
    }
  }
  set toolbar(items) {
    if (!Array.isArray(items)) this.removeAttribute('toolbar');
    else this.setAttribute('toolbar', JSON.stringify(items));
  }

  focus() { this.__editor?.commands.focus(); }

  // Inserts an image at the cursor. src is required; alt and title are
  // optional and serialize with the document.
  insertImage({ src, alt = '', title = '' } = {}) {
    if (typeof src !== 'string' || !src) return false;
    return this.__editor?.commands.insertNovaImage({ src, alt, title }) ?? false;
  }

  // Applies (or removes, with no href) a link on the current selection.
  setLink({ href } = {}) {
    if (!this.__editor) return false;
    if (typeof href !== 'string' || !href) return this.__editor.chain().focus().unsetLink().run();
    return this.__editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  }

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
    this.__toolbar = toolbar;
    this.__buildToolbar();

    const host = document.createElement('div');
    host.className = 'nova-rich-text-editor';
    host.setAttribute('aria-label', this.getAttribute('aria-label') || 'Rich text');
    this.__host = host;

    this.textContent = '';
    this.append(toolbar, host);

    this.__editor = new Editor({
      element: host,
      extensions: [StarterKit, NovaImage],
      content: initial,
      editable: !this.disabled,
      onUpdate: () => {
        this.dispatchEvent(new Event('input', { bubbles: true }));
      },
    });
    this.__editor.on('transaction', () => this.__syncToolbar());
    this.__syncToolbar();
  }

  // Builds the toolbar buttons from the current toolbar list. Link and
  // image are prompts on click — the small case apps can't build with
  // markup alone — and every other name runs its built-in command.
  __buildToolbar() {
    this.__buttons = [];
    this.__toolbar.textContent = '';
    const list = this.toolbar;
    for (const entry of list) {
      if (entry === 'separator') {
        const line = document.createElement('div');
        line.className = 'nova-menu-separator';
        line.setAttribute('role', 'separator');
        this.__toolbar.append(line);
        continue;
      }
      const item = TOOLBAR_ITEMS.find(candidate => candidate.command === entry);
      if (!item) continue;
      const button = makeToolbarButton(item);
      button.addEventListener('click', async () => {
        if (this.disabled || !this.__editor) return;
        if (item.command === 'link') {
          const href = await this.__askUrl({
            heading: 'Link URL',
            label: 'Link URL',
            initialValue: '',
            confirmLabel: 'Apply',
          });
          if (href === null) return;
          this.setLink({ href });
          return;
        }
        if (item.command === 'image') {
          const src = await this.__askUrl({
            heading: 'Image URL',
            label: 'Image URL',
            initialValue: '',
            confirmLabel: 'Insert',
          });
          if (src) this.insertImage({ src, alt: '' });
          return;
        }
        runCommand(this.__editor, item.command);
      });
      button.__novaRtActive = item.active ?? null;
      this.__buttons.push(button);
      this.__toolbar.append(button);
    }
  }

  // The link and image commands ask for a URL. With os.nova-ui loaded the
  // question appears in a NovaUI prompt; otherwise the browser's prompt()
  // is used.
  async __askUrl(options) {
    const NovaUI = globalThis.NovaUI
      ?? (await globalThis.NovaLibraries?.import?.('os.nova-ui'))?.NovaUI;
    if (NovaUI?.createNovaPrompt) return NovaUI.createNovaPrompt(options);
    return prompt(options.heading, options.initialValue);
  }

  disconnectedCallback() {
    // A move in the DOM (appendChild elsewhere) disconnects and reconnects
    // the element; the editor cannot survive that, so park the serialized
    // content in the value attribute first. connectedCallback reads it back
    // on the next insert, so a move never loses content.
    if (this.__editor) {
      try {
        this.setAttribute('value', this.__editor.getHTML());
      } catch {
        this.setAttribute('value', this.innerHTML);
      }
      this.__editor.destroy();
      this.__editor = null;
    }
    this.__novaReady = false;
  }

  attributeChangedCallback(name) {
    if (!this.__novaReady) return;
    if (name === 'toolbar') this.__buildToolbar();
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
