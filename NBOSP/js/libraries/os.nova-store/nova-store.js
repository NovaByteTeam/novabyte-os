// Binds os.signals-core signals to DOM elements. Libraries are standalone
// bundles that cannot import each other, so the caller hands over the
// signals module instead of this file bundling a second copy. A second copy
// would have its own tracking context and never see the app's signals.
//
//   const signals = await NovaLibraries.import('os.signals-core');
//   const { createScope } = await NovaLibraries.import('os.nova-store');
//   const scope = createScope(signals);
//
// A scope owns every effect and listener made through it, so tearing a
// screen down is one dispose() call and no detached element stays reachable.
export function createScope(signals) {
  if (!signals || typeof signals.effect !== 'function') {
    throw new TypeError('createScope: pass the os.signals-core module (it needs an effect function)');
  }
  const { effect } = signals;
  const stops = [];
  const abort = new AbortController();
  let disposed = false;

  function assertLive() {
    if (disposed) throw new Error('NovaStore scope is already disposed');
  }

  function readerFor(source) {
    return typeof source === 'function' ? source : () => source.value;
  }

  function run(callback) {
    assertLive();
    const stop = effect(callback);
    stops.push(stop);
    return stop;
  }

  function listen(target, type, handler, options) {
    assertLive();
    target.addEventListener(type, handler, { ...options, signal: abort.signal });
  }

  function bindProperty(element, property, source) {
    const read = readerFor(source);
    return run(() => {
      element[property] = read();
    });
  }

  function bindText(element, source) {
    return bindProperty(element, 'textContent', source);
  }

  // false and null remove the attribute; true sets it empty, like a
  // boolean attribute.
  function bindAttribute(element, name, source) {
    const read = readerFor(source);
    return run(() => {
      const value = read();
      if (value === false || value == null) element.removeAttribute(name);
      else element.setAttribute(name, value === true ? '' : String(value));
    });
  }

  // Signal to element, and element back to signal on `event`. Kit elements
  // only fire change/input for user edits, not for property writes, so the
  // two directions cannot feed each other.
  function bindModel(element, property, model, { event = 'change', parse } = {}) {
    bindProperty(element, property, model);
    listen(element, event, () => {
      const next = element[property];
      model.value = parse ? parse(next) : next;
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    abort.abort();
    for (const stop of stops.splice(0).reverse()) stop();
  }

  return Object.freeze({
    effect: run,
    listen,
    bindProperty,
    bindText,
    bindAttribute,
    bindModel,
    dispose,
  });
}
