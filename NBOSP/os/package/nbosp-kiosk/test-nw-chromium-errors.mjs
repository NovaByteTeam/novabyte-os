import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

const syntaxOnly = process.argv[2] === "--syntax-only";
const [binaryArg, packageDirArg, reportArg] = syntaxOnly
  ? [
      process.execPath,
      process.cwd(),
      path.join(os.tmpdir(), "unused-report.json"),
    ]
  : process.argv.slice(2);
if (!syntaxOnly && (!binaryArg || !packageDirArg || !reportArg)) {
  throw new Error(
    "Usage: test-nw-chromium-errors.mjs <NW.js binary> <app package directory> <report.json>",
  );
}

const binaryPath = path.resolve(binaryArg);
const packageDir = path.resolve(packageDirArg);
const reportPath = path.resolve(reportArg);
if (!syntaxOnly && (!fs.existsSync(binaryPath) || !fs.existsSync(packageDir))) {
  throw new Error("NW.js binary or app package directory is missing");
}

const webServer = http.createServer((request, response) => {
  if (request.url === "/fixture") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(
      "<!doctype html><title>NBOSP runtime fixture</title><body>NBOSP_CHROMIUM_FIND_FIXTURE</body>",
    );
    return;
  }
  response.writeHead(404);
  response.end();
});
await new Promise((resolve, reject) => {
  webServer.once("error", reject);
  webServer.listen(0, "127.0.0.1", resolve);
});
const webPort = webServer.address().port;

const portProbe = net.createServer();
await new Promise((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});
const refusedPort = portProbe.address().port;
await new Promise((resolve, reject) => {
  portProbe.close((error) => (error ? reject(error) : resolve()));
});

const tempRoot = fs.mkdtempSync(
  path.join(os.tmpdir(), "nbosp-chromium-errors-"),
);
const appDir = path.join(tempRoot, "app");
const runtimeDir = path.join(tempRoot, "runtime");
const testBinaryPath = path.join(runtimeDir, path.basename(binaryPath));
const resultPath = path.join(appDir, "runtime-results.json");
fs.mkdirSync(appDir);
fs.mkdirSync(runtimeDir);

const fixtureUrl = `http://127.0.0.1:${webPort}/fixture`;
const refusedUrl = `http://127.0.0.1:${refusedPort}/unreachable`;
const refusedWebSocketUrl = `ws://127.0.0.1:${refusedPort}/unreachable`;

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Chromium runtime error probes</title>
  <style>
    html, body, #view-container { width: 100%; height: 100%; margin: 0; }
    webview { display: block; width: 640px; height: 480px; }
  </style>
</head>
<body>
  <div id="view-container"></div>
  <script>
    const observations = [];
    const toErrorRecord = error => ({
      name: error && typeof error.name === 'string' ? error.name : typeof error,
      message: error && typeof error.message === 'string' ? error.message : String(error),
      code: error && error.code !== undefined ? error.code : null
    });
    const eventFields = event => {
      const fields = {};
      for (const key of [
        'url', 'isTopLevel', 'reason', 'code', 'errorCode', 'errorDescription',
        'validatedURL', 'targetUrl', 'message'
      ]) {
        if (event[key] !== undefined) fields[key] = event[key];
      }
      return fields;
    };
    const saveAndQuit = () => {
      const report = {
        runtime: {
          userAgent: navigator.userAgent,
          nwVersion: process.versions.nw || null,
          chromiumVersion: process.versions.chromium || process.versions.chrome || null,
          platform: process.platform,
          arch: process.arch,
          mediaDevicesGetUserMedia: typeof navigator.mediaDevices?.getUserMedia === 'function',
          webviewFind: typeof document.createElement('webview').find === 'function'
        },
        observations
      };
      require('node:fs').writeFileSync(
        ${JSON.stringify(resultPath)},
        JSON.stringify(report, null, 2)
      );
      nw.App.quit();
    };
    const capturePromise = async (name, operation, timeoutMs = 10000) => {
      let timeout;
      try {
        const value = await Promise.race([
          Promise.resolve().then(operation),
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(Object.assign(
              new Error('Chromium probe timed out after ' + timeoutMs + ' ms'),
              { probeTimeout: true }
            )), timeoutMs);
          })
        ]);
        observations.push({
          scenario: name,
          outcome: 'resolved',
          value: value === undefined ? null : value
        });
      } catch (error) {
        observations.push({
          scenario: name,
          outcome: error && error.probeTimeout ? 'timeout' : 'rejected',
          error: toErrorRecord(error)
        });
      } finally {
        clearTimeout(timeout);
      }
    };

    (async () => {
      await capturePromise('media-empty-constraints', () => (
        navigator.mediaDevices.getUserMedia({})
      ));
      await capturePromise('media-camera-request', () => (
        navigator.mediaDevices.getUserMedia({ video: true })
      ));
      await capturePromise('fetch-connection-refused', () => fetch(${JSON.stringify(refusedUrl)}));

      const socketOutcome = await new Promise(resolve => {
        let errorEvent = null;
        const socket = new WebSocket(${JSON.stringify(refusedWebSocketUrl)});
        const timer = setTimeout(() => resolve({
          scenario: 'websocket-connection-refused',
          outcome: 'timeout',
          readyState: socket.readyState,
          errorEvent
        }), 8000);
        socket.addEventListener('error', event => {
          errorEvent = {
            type: event.type,
            constructor: event.constructor.name,
            message: typeof event.message === 'string' ? event.message : null,
            readyState: socket.readyState
          };
        });
        socket.addEventListener('close', event => {
          clearTimeout(timer);
          resolve({
            scenario: 'websocket-connection-refused',
            outcome: 'closed',
            errorEvent,
            close: {
              code: event.code,
              reason: event.reason,
              wasClean: event.wasClean,
              readyState: socket.readyState
            }
          });
        }, { once: true });
      });
      observations.push(socketOutcome);

      const view = document.createElement('webview');
      const container = document.getElementById('view-container');
      view.setAttribute('partition', 'persist:nbosp-chromium-error-probe');
      view.style.cssText = 'display:block;width:640px;height:480px';
      const fixtureEvents = [];
      for (const type of ['loadstart', 'loadcommit', 'loadstop', 'loadabort', 'loaderror']) {
        view.addEventListener(type, event => {
          fixtureEvents.push({
            type,
            fields: eventFields(event)
          });
        });
      }
      const failedNavigation = new Promise(resolve => {
        const events = [];
        let settleTimer;
        const timeout = setTimeout(() => resolve({
          scenario: 'webview-connection-refused',
          outcome: 'timeout',
          url: refusedUrl,
          events
        }), 12000);
        const record = event => {
          if (!String(event.url || '').includes(String(${refusedPort}))) return;
          events.push({
            type: event.type,
            fields: eventFields(event)
          });
          clearTimeout(settleTimer);
          settleTimer = setTimeout(() => {
            clearTimeout(timeout);
            resolve({
              scenario: 'webview-connection-refused',
              outcome: 'events',
              events
            });
          }, 250);
        };
        view.addEventListener('loadabort', record);
        view.addEventListener('loaderror', record);
      });
      const loaded = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(
          'Webview fixture failed to load within 10 seconds; events='
            + JSON.stringify(fixtureEvents)
        )), 10000);
        view.addEventListener('loadstop', () => {
          clearTimeout(timer);
          resolve();
        }, { once: true });
        for (const type of ['loadabort', 'loaderror']) {
          view.addEventListener(type, event => {
            reject(new Error(
              'Webview fixture emitted ' + type + ': ' + JSON.stringify(eventFields(event))
            ));
          }, { once: true });
        }
      });
      container.appendChild(view);
      view.src = ${JSON.stringify(fixtureUrl)};
      await loaded;

      const findResult = await new Promise((resolve, reject) => {
        try {
          view.find('NBOSP_CHROMIUM_FIND_FIXTURE', {}, resolve);
        } catch (error) {
          reject(error);
        }
      });
      observations.push({
        scenario: 'webview-find-result',
        outcome: 'callback',
        result: findResult
      });
      view.src = ${JSON.stringify(refusedUrl)};
      observations.push(await failedNavigation);
      saveAndQuit();
    })().catch(error => {
      observations.push({
        scenario: 'harness',
        outcome: 'rejected',
        error: toErrorRecord(error)
      });
      saveAndQuit();
    });
  </script>
</body>
</html>`;

fs.writeFileSync(
  path.join(appDir, "package.json"),
  JSON.stringify({
    name: "nbosp-chromium-runtime-errors",
    main: "index.html",
    nodejs: true,
  }),
);
const inlineScript = html.match(/<script>([\s\S]*)<\/script>/)?.[1];
assert.ok(inlineScript, "Chromium probe page must contain its test script");
try {
  new vm.Script(inlineScript, { filename: "chromium-runtime-errors.html" });
} catch (error) {
  await new Promise((resolve) => webServer.close(() => resolve()));
  fs.rmSync(tempRoot, { recursive: true, force: true });
  throw error;
}
if (syntaxOnly) {
  await new Promise((resolve) => webServer.close(() => resolve()));
  fs.rmSync(tempRoot, { recursive: true, force: true });
  console.log("Chromium runtime probe page syntax is valid.");
  process.exit(0);
}
fs.writeFileSync(path.join(appDir, "index.html"), html);

const distributionDir = path.dirname(binaryPath);
let childResult;
let report;
try {
  fs.copyFileSync(binaryPath, testBinaryPath);
  for (const entry of fs.readdirSync(distributionDir, {
    withFileTypes: true,
  })) {
    if (entry.name === path.basename(binaryPath) || entry.name === "package.nw")
      continue;
    const sourcePath = path.join(distributionDir, entry.name);
    fs.symlinkSync(
      sourcePath,
      path.join(runtimeDir, entry.name),
      entry.isDirectory() ? "dir" : "file",
    );
  }

  childResult = spawnSync(
    testBinaryPath,
    ["--disable-gpu", "--no-sandbox", "--deny-permission-prompts", appDir],
    {
      cwd: runtimeDir,
      encoding: "utf8",
      timeout: 45_000,
    },
  );

  if (fs.existsSync(resultPath)) {
    report = JSON.parse(fs.readFileSync(resultPath, "utf8"));
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
  }

  const diagnostics = [
    `status: ${childResult.status}`,
    `signal: ${childResult.signal}`,
    childResult.error ? `spawn error: ${childResult.error.message}` : "",
    childResult.stderr,
    childResult.stdout,
  ]
    .filter(Boolean)
    .join("\n");
  assert.equal(childResult.status, 0, diagnostics);
  assert.ok(
    report,
    `Chromium runtime probe produced no report.\n${diagnostics}`,
  );
  assert.equal(report.runtime.platform, "linux");
  assert.equal(report.runtime.arch, "x64");
  assert.equal(report.runtime.mediaDevicesGetUserMedia, true);
  assert.equal(report.runtime.webviewFind, true);
  assert.match(report.runtime.userAgent, /Chrome\/158\./);
  assert.ok(
    report.runtime.nwVersion === "0.121.0" ||
      report.runtime.userAgent.includes("NW.js/0.121.0"),
    `Expected NW.js 0.121.0, got ${JSON.stringify(report.runtime)}`,
  );

  const observation = (name) =>
    report.observations.find((item) => item.scenario === name);
  assert.equal(observation("media-empty-constraints")?.outcome, "rejected");
  assert.equal(
    observation("media-empty-constraints")?.error?.name,
    "TypeError",
  );
  assert.equal(
    observation("media-empty-constraints")?.error?.message,
    "Failed to execute 'getUserMedia' on 'MediaDevices': At least one of audio and video must be requested",
  );
  assert.equal(observation("media-empty-constraints")?.error?.code, null);
  assert.equal(observation("media-camera-request")?.outcome, "rejected");
  assert.equal(
    observation("media-camera-request")?.error?.name,
    "NotFoundError",
  );
  assert.equal(
    observation("media-camera-request")?.error?.message,
    "Requested device not found",
  );
  assert.equal(observation("media-camera-request")?.error?.code, 8);
  assert.equal(observation("fetch-connection-refused")?.outcome, "rejected");
  assert.equal(
    observation("fetch-connection-refused")?.error?.name,
    "TypeError",
  );
  assert.equal(
    observation("fetch-connection-refused")?.error?.message,
    "Failed to fetch",
  );
  assert.equal(observation("fetch-connection-refused")?.error?.code, null);
  assert.equal(observation("websocket-connection-refused")?.outcome, "closed");
  assert.deepEqual(observation("websocket-connection-refused")?.errorEvent, {
    type: "error",
    constructor: "Event",
    message: null,
    readyState: 3,
  });
  assert.equal(observation("websocket-connection-refused")?.close?.code, 1006);
  assert.equal(observation("websocket-connection-refused")?.close?.reason, "");
  assert.equal(
    observation("websocket-connection-refused")?.close?.wasClean,
    false,
  );
  assert.equal(
    observation("websocket-connection-refused")?.close?.readyState,
    3,
  );
  const failedNavigation = observation("webview-connection-refused");
  assert.ok(
    failedNavigation?.events?.some((event) =>
      ["loadabort", "loaderror"].includes(event.type),
    ),
    `Missing Chromium webview failure event: ${JSON.stringify(report.observations)}`,
  );
  const failedNavigationFields = failedNavigation.events.find(
    (event) =>
      typeof (event.fields.errorCode ?? event.fields.code) === "number",
  )?.fields;
  assert.ok(failedNavigationFields, JSON.stringify(failedNavigation.events));
  assert.equal(
    typeof (failedNavigationFields.errorCode ?? failedNavigationFields.code),
    "number",
  );
  assert.equal(
    typeof (
      failedNavigationFields.errorDescription ?? failedNavigationFields.reason
    ),
    "string",
  );
  assert.equal(observation("webview-find-result")?.outcome, "callback");
} finally {
  await new Promise((resolve) => webServer.close(() => resolve()));
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
