(function () {
  "use strict";

  const MARKER = "__NOVA_IPC_E2E__";
  const appId = "com.example.nova-ipc-e2e.a.webview";
  const runtime = "webview";
  const state = { appId, runtime, events: [], results: [], heldIpcCalls: new Map() };
  window.__NOVA_IPC_E2E_STATE__ = state;

  function emit(kind, detail) {
    const record = {
      marker: MARKER,
      kind,
      appId,
      runtime,
      timestamp: new Date().toISOString(),
      detail,
    };
    console.log(MARKER + JSON.stringify(record));
    if (runtime === "iframe") window.parent.postMessage(record, "*");
  }

  window.addEventListener("message", async (event) => {
    const data = event.data;
    if (data?.nova === "port") emit("handshake", { phase: "host-port-message" });
    if (data?.__novaBridge === "__NOVA_BRIDGE__"
      && data.kind === "claim-port-ack") {
      emit("handshake", { phase: "claim-port-ack" });
    }
    if (data?.marker !== MARKER || data.kind !== "ipc-control") return;
    if (event.source !== window && event.source !== window.parent) return;
    if (data.action === "provide-held-endpoint") {
      await window.nova.ipc.provide("service:nova-ipc-e2e", ({ data: request }) =>
        new Promise((resolve) => {
          state.heldIpcCalls.set(request.testId, resolve);
          emit("ipc-call-held", { testId: request.testId, sourceAppId: request.sourceAppId });
        }));
      emit("ipc-provider-ready", { testId: data.testId });
    } else if (data.action === "invoke-held-endpoint") {
      emit("ipc-call-started", { testId: data.testId });
      try {
        const value = await window.nova.ipc.call(data.targetAppId || appId, "service:nova-ipc-e2e", {
          testId: data.testId,
        });
        emit("ipc-call-result", { testId: data.testId, outcome: "resolved", value });
      } catch (error) {
        emit("ipc-call-result", {
          testId: data.testId,
          outcome: "rejected",
          code: error?.code || error?.name || null,
          message: error?.message || String(error),
        });
      }
    } else if (data.action === "uninstall-target") {
      try {
        const value = await window.nova.ipc("nova:app:uninstall", {
          appId: data.targetAppId,
        });
        emit("ipc-uninstall-result", { testId: data.testId, outcome: "resolved", value });
      } catch (error) {
        emit("ipc-uninstall-result", {
          testId: data.testId,
          outcome: "rejected",
          code: error?.code || error?.name || null,
          message: error?.message || String(error),
        });
      }
    }
  });

  function observeIsolation() {
    let parentDom = "unavailable";
    let storage = "unavailable";
    try {
      parentDom = window.parent.document.documentElement
        ? "same-document"
        : "accessible";
    } catch (error) {
      parentDom = error.name;
    }
    try {
      localStorage.setItem("__nova_ipc_e2e_probe__", "1");
      localStorage.removeItem("__nova_ipc_e2e_probe__");
      storage = "available";
    } catch (error) {
      storage = error.name;
    }
    return {
      origin: location.origin,
      parentIsSelf: window.parent === window,
      parentDom,
      storage,
      csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.content || null,
    };
  }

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
    const burst = [];
    for (const testCase of cases) {
      if (INTERACTIVE_CHANNELS.has(testCase.channel)) interactive.push(testCase);
      else if (testCase.concurrent === true) burst.push(testCase);
      else if (CONCURRENT_READ_ONLY_CHANNELS.has(testCase.channel)) concurrent.push(testCase);
      else regular.push(testCase);
    }
    if (burst.length) results.push(...await Promise.all(burst.map(invoke)));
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
    const requestId = testCase.requestId;
    let timer;
    try {
      const value = await Promise.race([
        Promise.resolve().then(() => window.nova.ipc(
          testCase.channel,
          testCase.payload,
        )),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(
            new Error("Probe call deadline exceeded"),
            { probeOutcome: "hung" },
          )), testCase.timeoutMs);
        }),
      ]);
      return {
        requestId,
        channel: testCase.channel,
        runtime,
        outcome: "resolved",
        value: value === undefined ? null : value,
        latencyMs: performance.now() - started,
      };
    } catch (error) {
      return {
        requestId,
        channel: testCase.channel,
        runtime,
        outcome: error?.probeOutcome === "hung" ? "hung" : "rejected",
        code: error?.code || error?.name || null,
        message: error?.message || String(error),
        latencyMs: performance.now() - started,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  window.addEventListener("message", async (event) => {
    const command = event.data;
    if (!command || command.marker !== MARKER || command.kind !== "run") return;
    if (event.source !== window && event.source !== window.parent) return;

    const commandStarted = Date.now();
    const cases = Array.isArray(command.cases) ? command.cases : [];
    const results = await runCases(cases);
    state.results.push(...results);
    emit("results", {
      commandId: command.commandId,
      startedAt: new Date(commandStarted).toISOString(),
      completedAt: new Date().toISOString(),
      results,
    });
  });

  emit("loaded", {
    isolation: observeIsolation(),
    novaIpcType: typeof window.nova?.ipc,
  });

  const immediate = {
    requestId: `${appId}:load-immediate`,
    channel: "nova:locale:get",
    payload: {},
    timeoutMs: 2000,
  };
  invoke(immediate).then((result) => {
    state.results.push(result);
    emit("load-immediate", result);
  });

  setTimeout(() => {
    invoke({
      requestId: `${appId}:load-after-turn`,
      channel: "nova:locale:get",
      payload: {},
      timeoutMs: 2000,
    }).then((result) => {
      state.results.push(result);
      emit("load-after-turn", result);
    });
  }, 0);

  document.addEventListener("DOMContentLoaded", () => {
    const status = document.getElementById("probe-status");
    if (status) status.textContent = `Ready (${runtime})`;
  }, { once: true });
})();
