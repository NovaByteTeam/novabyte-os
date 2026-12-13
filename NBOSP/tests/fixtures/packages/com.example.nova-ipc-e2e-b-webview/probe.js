(function () {
  "use strict";
  const MARKER = "__NOVA_IPC_E2E__";
  const appId = "com.example.nova-ipc-e2e.b.webview";
  const runtime = "webview";
  const state = { appId, runtime, results: [] };
  window.__NOVA_IPC_E2E_STATE__ = state;
  window.addEventListener("message", (event) => {
    const data = event.data;
    if (data?.nova === "port") emit("handshake", { phase: "host-port-message" });
    if (data?.__novaBridge === "__NOVA_BRIDGE__"
      && data.kind === "claim-port-ack") {
      emit("handshake", { phase: "claim-port-ack" });
    }
  });
  const emit = (kind, detail) => {
    const record = { marker: MARKER, kind, appId, runtime, timestamp: new Date().toISOString(), detail };
    console.log(MARKER + JSON.stringify(record));
    if (runtime === "iframe") window.parent.postMessage(record, "*");
  };
  const INTERACTIVE_CHANNELS = new Set([
    "nova:context-menu:show",
    "nova:files:open",
    "nova:files:save",
    "nova:share",
    "nova:open-with",
    "nova:app:requestDefault",
    "nova:dialog:open",
    "nova:dialog:save",
    "nova:sysdialog:open",
    "nova:sysdialog:save",
    "nova:download",
  ]);
  const CONCURRENT_READ_ONLY_CHANNELS = new Set([
    "nova:locale:get",
    "nova:ready",
    "nova:app:info",
    "nova:app:list",
    "nova:appearance:get",
    "nova:fs:read",
    "nova:fs:list",
    "nova:fs:stat",
    "nova:media:query",
    "nova:alarms:getAll",
    "nova:secrets:get",
    "nova:secrets:keys",
    "nova:notifications:consumeActions",
    "nova:settings:get",
    "nova:reg:get",
    "nova:reg:list",
    "nova:reg:export",
    "nova:permission-rate-limited",
    "nova:window:getState",
    "nova:clipboard:read",
    "nova:storage:get",
    "nova:storage:keys",
    "nova:storage:usage",
    "nova:data:export",
    "nova:data:backup",
    "nova:device:camera",
    "nova:device:microphone",
    "nova:tts:voices",
    "nova:calendar:read",
    "nova:contacts:read",
    "nova:admin:audit",
    "nova:admin:system",
    "nova:admin:users",
    "nova:admin:apps",
    "nova:mail:read",
    "nova:mail:session",
  ]);
  async function runCases(cases) {
    const results = [];
    const interactive = [];
    const regular = [];
    const concurrent = [];
    for (const testCase of cases) {
      if (INTERACTIVE_CHANNELS.has(testCase.channel)) interactive.push(testCase);
      else if (CONCURRENT_READ_ONLY_CHANNELS.has(testCase.channel)) concurrent.push(testCase);
      else regular.push(testCase);
    }
    for (let index = 0; index < concurrent.length; index += 24) {
      results.push(...await Promise.all(
        concurrent.slice(index, index + 24).map(invoke),
      ));
    }
    for (const testCase of regular) results.push(await invoke(testCase));
    for (const testCase of interactive) results.push(await invoke(testCase));
    return results;
  }
  async function invoke(testCase) {
    const started = performance.now();
    let timer;
    try {
      const value = await Promise.race([
        Promise.resolve().then(() => window.nova.ipc(testCase.channel, testCase.payload)),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(new Error("Probe call deadline exceeded"), { probeOutcome: "hung" })), testCase.timeoutMs);
        }),
      ]);
      return { requestId: testCase.requestId, channel: testCase.channel, runtime, outcome: "resolved", value: value === undefined ? null : value, latencyMs: performance.now() - started };
    } catch (error) {
      return { requestId: testCase.requestId, channel: testCase.channel, runtime, outcome: error?.probeOutcome === "hung" ? "hung" : "rejected", code: error?.code || error?.name || null, message: error?.message || String(error), latencyMs: performance.now() - started };
    } finally {
      clearTimeout(timer);
    }
  }
  window.addEventListener("message", async (event) => {
    const command = event.data;
    if (!command || command.marker !== MARKER || command.kind !== "run") return;
    if (event.source !== window && event.source !== window.parent) return;
    const results = await runCases(Array.isArray(command.cases) ? command.cases : []);
    state.results.push(...results);
    emit("results", { commandId: command.commandId, results });
  });
  emit("loaded", {
    isolation: {
      origin: location.origin,
      parentIsSelf: window.parent === window,
      localStorage: (() => { try { return typeof localStorage; } catch (error) { return error.name; } })(),
    },
    novaIpcType: typeof window.nova?.ipc,
  });
  document.addEventListener("DOMContentLoaded", () => {
    const status = document.getElementById("probe-status");
    if (status) status.textContent = `Ready (${runtime})`;
  }, { once: true });
})();
