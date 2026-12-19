// NovaUI third-party fixture — the guest-side consumer the platform tests
// against. A third party ships a classic script, reads window.NovaLibraries
// (the bootstrap defines it from the manifest "uses"), imports the vendored
// bundles and renders kit elements through lit templates driven by signals.
// When the libraries are missing, it degrades to a danger banner instead of
// a broken page.
(async () => {
  const root = document.getElementById('fixture-root');
  if (!root) throw new Error('Fixture root element is missing');

  const libraries = window.NovaLibraries;
  if (typeof libraries?.import !== 'function') {
    root.innerHTML = '';
    const banner = document.createElement('nova-banner');
    banner.setAttribute('variant', 'danger');
    banner.setAttribute('text', 'NovaLibraries is unavailable — declare the libraries under manifest "uses".');
    root.append(banner);
    return;
  }

  const [lit, signals] = await Promise.all([
    libraries.import('os.lit-html'),
    libraries.import('os.signals-core'),
  ]);
  const { html, render } = lit;
  const { signal, effect } = signals;

  // State lives on signals; one effect re-renders the whole template so the
  // DOM is always a pure function of the state.
  const clicks = signal(0);
  const items = signal(['alpha', 'beta']);

  effect(() => {
    render(html`
      <div class="nova-stack" style="gap:12px;">
        <nova-banner variant="info" text="Vendored primitives loaded through manifest uses."></nova-banner>
        <nova-button id="fx-inc" @click=${() => {
          clicks.value += 1;
          items.value = [...items.value, 'item ' + (items.value.length + 1)];
        }}>Add item</nova-button>
        <div id="fx-count" class="nova-caption">Clicked ${clicks.value} times</div>
        <ul id="fx-list">
          ${items.value.map(item => html`<li>${item}</li>`)}
        </ul>
      </div>
    `, root);
  });
})();
