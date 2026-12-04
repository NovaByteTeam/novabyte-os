'use strict';

// os.worker-factory — inline-blob web worker creation and lifecycle.
//
// Extracted verbatim from js/core/services/workers.js (shared-JavaScript-to-
// NovaLib refactor). Owns exactly one job: createWorker — turning a worker
// payload string into a live Worker with a pending-call map (id → resolve/
// reject), an onmessage drain, an onerror EventLog report, and a terminate()
// path. The entry keeps the classic-script contract: the factory is
// installed on window at load time exactly like the flat script it replaces,
// and the same binding is exported for ES-module consumers (NovaLibraries
// loader, vitest). EventLog integration is resolved at call time through the
// installed global, exactly like the flat file did.

function createWorker(code, name) {
  const blob = new Blob([code], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  const workerName = name || 'worker';
  let _id = 0;
  const pending = new Map();
  worker.onmessage = (e) => {
    const { id, result, error } = e.data;
    const p = pending.get(id);
    if (p) {
      pending.delete(id);
      if (error) p.reject(new Error(error));
      else p.resolve(result);
    }
  };
  worker.onerror = (e) => {
    console.error(`[Workers] Uncaught error in ${workerName} worker:`, e.message);
    if (typeof EventLog !== 'undefined') {
      EventLog.log({ app: 'Workers', category: 'system', severity: 'error', message: `Uncaught error in ${workerName} worker: ${e.message}`, data: { worker: workerName } });
    }
  };
  return {
    call(method, ...args) {
      const id = ++_id;
      return new Promise((resolve, reject) => {
        pending.set(id, {
          resolve,
          reject: (err) => {
            if (typeof EventLog !== 'undefined') {
              /* v8 ignore start */
              // err is always the `new Error(error)` built at the
              // onmessage site above, so err.message is never empty and
              // the `|| err` fallback is unreachable in practice.
              EventLog.log({ app: 'Workers', category: 'system', severity: 'error', message: `${workerName}.${method} failed: ${err?.message || err}`, data: { worker: workerName, method } });
              /* v8 ignore stop */
            }
            reject(err);
          },
        });
        worker.postMessage({ id, method, args });
      });
    },
    terminate() {
      worker.terminate();
      if (typeof EventLog !== 'undefined') {
        EventLog.log({ app: 'Workers', category: 'system', severity: 'info', message: `Terminated ${workerName} worker`, data: { worker: workerName } });
      }
    }
  };
}

// --- Classic-script global surface (preserved from workers.js) -------------
if (typeof window !== 'undefined') {
  window.createWorker = createWorker;
} else if (typeof globalThis !== 'undefined') {
  globalThis.createWorker = createWorker;
}

export { createWorker };
