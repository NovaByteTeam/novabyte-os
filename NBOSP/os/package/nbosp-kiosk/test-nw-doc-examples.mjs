import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

const syntaxOnly = process.argv[2] === "--syntax-only";
const [binaryArg, reportArg] = syntaxOnly
  ? [process.execPath, path.join(os.tmpdir(), "unused-doc-examples-report.json")]
  : process.argv.slice(2);
if (!syntaxOnly && (!binaryArg || !reportArg)) {
  throw new Error(
    "Usage: test-nw-doc-examples.mjs <NW.js binary> <report.json>",
  );
}

const docsDir = path.resolve(process.cwd(), "..", "docs");
const docsTestPath = path.resolve(process.cwd(), "tests/docs.test.js");
const reportPath = path.resolve(reportArg);
const docsTestSource = fs.readFileSync(docsTestPath, "utf8");
const docFilesMatch = docsTestSource.match(/const DOC_FILES = \[([\s\S]*?)\];/);
assert.ok(docFilesMatch, "Could not locate docs-test file inventory");
const docFiles = [...docFilesMatch[1].matchAll(/'([^']+)'/g)].map(
  (match) => match[1],
);
assert.ok(docFiles.length > 0, "Docs-test file inventory is empty");
// The docs-test inventory names documents, not paths: some are an alias for
// a file in a subfolder and some are several files joined in order
// (see readDoc in tests/docs.test.js). Resolve them the same way.
const layoutMatch = docsTestSource.match(
  /const DOC_ALIASES = (\{[\s\S]*?\n\});\n+const DOC_CONCATENATIONS = (\{[\s\S]*?\n\});\n/,
);
assert.ok(layoutMatch, "Could not locate docs-test document layout");
const [docAliases, docConcatenations] = layoutMatch
  .slice(1)
  .map((literal) => new vm.Script(`(${literal})`, {
    filename: "docs-test-document-layout.js",
  }).runInNewContext());
const readDoc = (name) => {
  const parts = docConcatenations[name];
  if (parts) return parts.map(({ file }) => readDoc(file)).join("\n\n");
  return fs.readFileSync(
    path.join(docsDir, docAliases[name] ?? name),
    "utf8",
  );
};
const fencePattern =
  /^[ \t]{0,3}```([^\r\n`]*)\r?\n([\s\S]*?)^[ \t]{0,3}```[ \t]*$/gm;
const examples = [];

for (const file of docFiles) {
  const markdown = readDoc(file);
  let exampleNumber = 0;
  for (const match of markdown.matchAll(fencePattern)) {
    if (match[1].trim().toLowerCase() !== "js") continue;
    exampleNumber += 1;
    examples.push({
      file,
      example: exampleNumber,
      source: match[2].trim(),
    });
  }
}
assert.ok(examples.length > 0, "No JavaScript documentation examples found");

const factoryMatch = docsTestSource.match(
  /function makeMockNovaBridge\([\s\S]*?\r?\n}\r?\n\r?\nasync function executeJavaScriptExample/,
);
assert.ok(factoryMatch, "Could not locate docs-test Nova API mock");
const bridgeFactorySource = factoryMatch[0].replace(
  /\r?\n\r?\nasync function executeJavaScriptExample$/,
  "",
);
new vm.Script(`(${bridgeFactorySource})`, {
  filename: "docs-test-nova-bridge.js",
});

const runnerScript = `
const fs = require("node:fs");
const examples = ${JSON.stringify(examples)};
const bridgeFactorySource = ${JSON.stringify(bridgeFactorySource)};
const reportPath = ${JSON.stringify(reportPath)};
const concurrency = 8;
const startedAt = Date.now();
const runtime = {
  nodeVersion: process.versions.node,
  nwVersion: process.versions.nw || null,
  chromiumVersion: process.versions.chromium || process.versions.chrome || null,
  platform: process.platform,
  arch: process.arch,
  hardwareConcurrency: navigator.hardwareConcurrency || null,
};
const results = new Array(examples.length);
const inFlight = new Map();
let nextIndex = 0;
const writeReport = report => {
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\\n");
};
const normalize = source => source.replace(
  /^\\s*export\\s+(?=(?:async\\s+)?function|const|let|class)\\s*/gm,
  ""
);

async function runExample(example) {
  const frame = document.createElement("iframe");
  const loaded = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Example iframe failed to load within 5000 ms")),
      5000,
    );
    frame.addEventListener("load", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
    frame.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("Example iframe failed to load"));
    }, { once: true });
  });
  frame.src = "about:blank";
  document.body.appendChild(frame);

  try {
    await loaded;
    const runtimeWindow = frame.contentWindow;
    if (!runtimeWindow) throw new Error("Example iframe has no window");
    const createBridge = runtimeWindow.eval("(" + bridgeFactorySource + ")");
    const bridge = createBridge({ runtimeWindow });
    const code = "(async () => {\\n" + normalize(example.source) + "\\n})()";
    let timer;
    try {
      await Promise.race([
        Promise.resolve(runtimeWindow.eval(code)),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Example execution timed out after 5000 ms")), 5000);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
    await Promise.resolve();
    await Promise.resolve();
    if (bridge.violations.length) {
      throw new Error("API mock violations: " + bridge.violations.join("; "));
    }
    return { file: example.file, example: example.example, status: "passed" };
  } catch (error) {
    return {
      file: example.file,
      example: example.example,
      status: "failed",
      error: error && typeof error.message === "string" ? error.message : String(error)
    };
  } finally {
    frame.remove();
  }
}

(async () => {
  try {
    writeReport({
      status: "running",
      runtime,
      concurrency,
      startedAt: new Date(startedAt).toISOString(),
      completed: 0,
      total: examples.length,
      inFlight: [],
      failures: []
    });
    const workers = Array.from({ length: concurrency }, async () => {
      while (nextIndex < examples.length) {
        const index = nextIndex++;
        const example = examples[index];
        inFlight.set(index, { file: example.file, example: example.example });
        writeReport({
          status: "running",
          runtime,
          concurrency,
          startedAt: new Date(startedAt).toISOString(),
          elapsedMs: Date.now() - startedAt,
          completed: results.filter(Boolean).length,
          total: examples.length,
          inFlight: [...inFlight.entries()].map(([index, value]) => ({ index, ...value })),
          failures: results.filter(result => result?.status === "failed")
        });
        try {
          results[index] = await runExample(example);
        } catch (error) {
          results[index] = {
            file: example.file,
            example: example.example,
            status: "failed",
            error: "Runner error: " + (error && typeof error.message === "string" ? error.message : String(error))
          };
        } finally {
          inFlight.delete(index);
        }
        writeReport({
          status: "running",
          runtime,
          concurrency,
          startedAt: new Date(startedAt).toISOString(),
          elapsedMs: Date.now() - startedAt,
          completed: results.filter(Boolean).length,
          total: examples.length,
          inFlight: [...inFlight.entries()].map(([index, value]) => ({ index, ...value })),
          failures: results.filter(result => result?.status === "failed")
        });
      }
    });
    await Promise.all(workers);
    const report = {
      status: "passed",
      runtime,
      concurrency,
      startedAt: new Date(startedAt).toISOString(),
      elapsedMs: Date.now() - startedAt,
      total: examples.length,
      passed: results.filter(result => result.status === "passed").length,
      inFlight: [],
      failures: results.filter(result => result.status === "failed"),
      results
    };
    writeReport(report);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    const report = {
      status: "failed",
      runtime,
      concurrency,
      startedAt: new Date(startedAt).toISOString(),
      elapsedMs: Date.now() - startedAt,
      completed: results.filter(Boolean).length,
      total: examples.length,
      inFlight: [...inFlight.entries()].map(([index, value]) => ({ index, ...value })),
      failures: results.filter(result => result?.status === "failed"),
      fatalError: {
        name: error?.name || "Error",
        message: error?.message || String(error),
        stack: error?.stack || null
      }
    };
    writeReport(report);
    console.error(error);
  } finally {
    nw.App.quit();
  }
})();
`;

const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>NovaByte documentation examples</title></head>
<body><script src="runner.js"></script></body>
</html>`;
try {
  new vm.Script(runnerScript, { filename: "docs-examples-runner.js" });
} catch (error) {
  throw new Error(`Generated documentation runner is invalid: ${error.message}`);
}
if (syntaxOnly) {
  console.log(`Documentation runtime runner is valid (${examples.length} JavaScript examples).`);
  process.exit(0);
}

const binaryPath = path.resolve(binaryArg);
assert.ok(fs.existsSync(binaryPath), `NW.js binary not found: ${binaryPath}`);
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "nbosp-doc-examples-"));
const appDir = path.join(tempRoot, "app");
const runtimeDir = path.join(tempRoot, "runtime");
const testBinaryPath = path.join(runtimeDir, path.basename(binaryPath));
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.mkdirSync(appDir);
fs.mkdirSync(runtimeDir);
fs.writeFileSync(path.join(appDir, "index.html"), html);
fs.writeFileSync(path.join(appDir, "runner.js"), runnerScript);
fs.writeFileSync(
  path.join(appDir, "package.json"),
  JSON.stringify({ name: "nbosp-doc-examples", main: "index.html", nodejs: true }),
);

let childResult;
let report;
try {
  fs.copyFileSync(binaryPath, testBinaryPath);
  for (const entry of fs.readdirSync(path.dirname(binaryPath), {
    withFileTypes: true,
  })) {
    if (entry.name === path.basename(binaryPath) || entry.name === "package.nw") {
      continue;
    }
    const sourcePath = path.join(path.dirname(binaryPath), entry.name);
    fs.symlinkSync(
      sourcePath,
      path.join(runtimeDir, entry.name),
      entry.isDirectory() ? "dir" : "file",
    );
  }

  childResult = spawnSync(
    testBinaryPath,
    ["--disable-gpu", "--no-sandbox", appDir],
    {
      cwd: runtimeDir,
      encoding: "utf8",
      timeout: 180_000,
    },
  );

  if (fs.existsSync(reportPath)) {
    report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  }
  const reportSummary = report
    ? `report status: ${report.status ?? "unknown"}; completed: ${report.completed ?? report.passed ?? 0}/${report.total ?? examples.length}; failures: ${report.failures?.length ?? 0}`
    : "report status: missing";
  const diagnostics = [
    reportSummary,
    report ? `report: ${JSON.stringify(report)}` : "",
    `status: ${childResult.status}`,
    `signal: ${childResult.signal}`,
    childResult.error ? `spawn error: ${childResult.error.message}` : "",
    childResult.stderr,
    childResult.stdout,
  ]
    .filter(Boolean)
    .join("\n");
  assert.equal(childResult.error, undefined, diagnostics);
  assert.equal(childResult.status, 0, diagnostics);
  assert.ok(report, `NW.js produced no documentation-example report.\n${diagnostics}`);
  assert.ok(report.runtime && typeof report.runtime.platform === "string", diagnostics);
  assert.equal(report.status, "passed", diagnostics);
  assert.equal(report.runtime.platform, "linux");
  assert.equal(report.runtime.arch, "x64");
  assert.match(report.runtime.nodeVersion, /^26\./);
  assert.equal(report.runtime.nwVersion, "0.123.0");
  assert.equal(report.total, examples.length);
  assert.equal(report.passed, examples.length, JSON.stringify(report.failures, null, 2));
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
