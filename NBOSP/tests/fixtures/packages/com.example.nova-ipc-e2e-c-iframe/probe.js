(function () {
  "use strict";

  const MARKER = "__NOVA_IPC_E2E__";
  const appId = "com.example.nova-ipc-e2e.c.iframe";
  let heartbeatPort = null;
  const emit = (kind, detail) => {
    const record = {
      marker: MARKER,
      kind,
      appId,
      runtime: "iframe",
      timestamp: new Date().toISOString(),
      detail,
    };
    console.log(MARKER + JSON.stringify(record));
    window.parent.postMessage(record, "*");
  };

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (data?.nova === "port" && event.ports?.[1]) heartbeatPort = event.ports[1];
    if (data?.marker !== MARKER || data.kind !== "e2e-hang") return;
    if (data.action === "silence-heartbeat") {
      if (!heartbeatPort) {
        emit("hang-phase", { phase: "heartbeat-port-missing" });
        return;
      }
      heartbeatPort.onmessage = () => {};
      emit("hang-phase", { phase: "heartbeat-silenced" });
    } else if (data.action === "busy-loop") {
      const durationMs = Math.max(1000, Math.min(Number(data.durationMs) || 10_000, 15_000));
      emit("hang-phase", { phase: "busy-loop-started", durationMs });
      const deadline = Date.now() + durationMs;
      while (Date.now() < deadline) {}
    }
  });

  emit("loaded", { runtime: "iframe" });
})();
