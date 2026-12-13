import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

const [binaryArg, outputArg] = process.argv.slice(2);
if (!binaryArg || !outputArg) {
  throw new Error(
    "Usage: capture-doc-screenshots.mjs <NovaByte binary> <output directory>",
  );
}

const binaryPath = path.resolve(binaryArg);
const outputDir = path.resolve(outputArg);
assert.ok(await fs.stat(binaryPath).catch(() => null), `NovaByte binary not found: ${binaryPath}`);

await fs.mkdir(outputDir, { recursive: true });
const tempRoot = await fs.mkdtemp(path.join(outputDir, ".runtime-"));
const dataDir = path.join(tempRoot, "data");
const profileDir = path.join(tempRoot, "profile");
const fixtureDir = path.join(tempRoot, "fixtures");
const runtimeDir = path.join(tempRoot, "runtime");
await fs.mkdir(dataDir, { recursive: true });
await fs.mkdir(profileDir, { recursive: true });
await fs.mkdir(fixtureDir, { recursive: true });
await fs.mkdir(runtimeDir, { recursive: true });
const runtimeBinaryPath = path.join(runtimeDir, path.basename(binaryPath));
await fs.copyFile(binaryPath, runtimeBinaryPath);
for (const entry of await fs.readdir(path.dirname(binaryPath), { withFileTypes: true })) {
  if (entry.name === path.basename(binaryPath)) continue;
  await fs.symlink(
    path.join(path.dirname(binaryPath), entry.name),
    path.join(runtimeDir, entry.name),
    entry.isDirectory() ? "dir" : "file",
  );
}
await fs.writeFile(path.join(fixtureDir, "example.txt"), "Documentation screenshot fixture.\n");
await fs.writeFile(
  path.join(dataDir, ".env"),
  [
    "PORT=3003",
    "HOST=127.0.0.1",
    "HTTPS=false",
    `SESSION_SECRET=${crypto.randomBytes(64).toString("hex")}`,
    `NBOSP_CRED_KEY=${crypto.randomBytes(32).toString("hex")}`,
    "RATE_LIMIT_WINDOW_MS=900000",
    "RATE_LIMIT_MAX_REQUESTS=100",
    "CORS_ORIGIN=https://localhost:3003,https://127.0.0.1:3003",
    "",
  ].join("\n"),
);

const child = spawn(
  runtimeBinaryPath,
  [
    "--no-sandbox",
    "--disable-gpu",
    "--ignore-certificate-errors",
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=9222",
    `--user-data-dir=${profileDir}`,
  ],
  {
    cwd: runtimeDir,
    env: {
      ...process.env,
      NBOSP_DATA_DIR: dataDir,
      NBOSP_ALLOW_WINDOW_CLOSE: "1",
      HTTPS: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let childOutput = "";
for (const stream of [child.stdout, child.stderr]) {
  stream.setEncoding("utf8");
  stream.on("data", chunk => {
    childOutput = `${childOutput}${chunk}`.slice(-12_000);
  });
}

async function waitForExit(timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  return Promise.race([
    once(child, "exit").then(() => true),
    delay(timeoutMs).then(() => false),
  ]);
}

async function closeBrowser(timeoutMs) {
  if (!browser?.isConnected()) return;
  let timer;
  try {
    await Promise.race([
      browser.close(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Playwright CDP connection did not close within ${timeoutMs} ms`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

let browser;
try {
  const cdpUrl = "http://127.0.0.1:9222";
  const deadline = Date.now() + 180_000;
  let cdpReady = false;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`NovaByte exited before CDP was ready.\n${childOutput}`);
    }
    try {
      const response = await fetch(`${cdpUrl}/json/version`);
      if (response.ok) {
        cdpReady = true;
        break;
      }
    } catch {
      await delay(500);
      continue;
    }
    await delay(500);
  }
  assert.ok(cdpReady, `NovaByte CDP endpoint did not start.\n${childOutput}`);

  browser = await chromium.connectOverCDP(cdpUrl, { timeout: 30_000 });
  const context = browser.contexts()[0];
  assert.ok(context, "NovaByte did not expose a Playwright browser context");

  let page;
  const pageDeadline = Date.now() + 180_000;
  while (Date.now() < pageDeadline) {
    page = context.pages().find(candidate => {
      try {
        return new URL(candidate.url()).port === "3003";
      } catch {
        return false;
      }
    });
    if (page) break;
    if (child.exitCode !== null) throw new Error(`NovaByte exited before its desktop page opened.\n${childOutput}`);
    await delay(500);
  }
  assert.ok(page, `NovaByte did not open its localhost desktop page.\n${childOutput}`);

  await page.waitForFunction(
    () => document.body?.classList.contains("os-booted"),
    undefined,
    { timeout: 180_000 },
  );

  const setupResult = await page.evaluate(async () => {
    if (window.SessionManager?.active?.()) return { ok: true };
    if (typeof window.SessionManager?.setupOwner !== "function") {
      throw new Error("First-boot account setup is unavailable");
    }
    return window.SessionManager.setupOwner({
      displayName: "Documentation Preview",
      username: "docs-preview",
      pin: "2468",
      passphrase: "Temporary documentation screenshot account",
    });
  });
  assert.equal(setupResult?.ok, true, `Could not create the isolated screenshot account: ${JSON.stringify(setupResult)}`);
  await page.evaluate(async () => {
    const setupWindows = [...window.OS.windows.values()]
      .filter(state => state.appId === "com.nbosp.setup");
    await Promise.all(setupWindows.map(state =>
      window.WM.closeWindow(state.id, { forceKill: true }),
    ));
  });

  await page.waitForFunction(
    () => window.SessionManager?.active?.() === true
      && (!document.getElementById("lock-screen")
        || getComputedStyle(document.getElementById("lock-screen")).display === "none"),
    undefined,
    { timeout: 90_000 },
  );

  const capture = async (name, ready) => {
    await ready();
    const file = path.join(outputDir, `${name}.png`);
    await page.screenshot({ path: file, animations: "disabled" });
    const stat = await fs.stat(file);
    assert.ok(stat.size > 0, `Screenshot was empty: ${file}`);
  };

  await capture("desktop", async () => {});

  await page.evaluate(() => {
    window.__docsPermissionRequest = window.AppPermissionManager.requestPermission(
      "fs:read:images",
      "com.example.docs-photo-editor",
      {
        appName: "Photo Editor",
        reason: "Add a photo from your shared library.",
      },
    );
  });
  await capture("permission-consent", () => page.waitForFunction(
    () => [...document.body.children].some(node => node.style.zIndex === "100000"),
  ));
  await page.locator('button[data-action="deny"]').click();
  await page.waitForFunction(() => ![...document.body.children].some(node => node.style.zIndex === "100000"));
  await page.evaluate(() => window.__docsPermissionRequest);

  await page.evaluate(startPath => {
    window.__docsFileDialog = window.SystemDialogs.open({
      title: "Choose a document",
      startPath,
    });
  }, fixtureDir);
  await capture("file-picker", () => page.locator(".system-file-dialog").waitFor({ state: "visible" }));
  await page.locator(".system-file-dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.waitForFunction(() => !document.querySelector(".system-file-dialog"));
  await page.evaluate(() => window.__docsFileDialog);

  await page.evaluate(() => {
    const candidates = window.DefaultApps.getAppsForFile({
      extension: ".txt",
      mimeType: "text/plain",
    });
    if (!candidates.length) throw new Error("No installed text app is available for the open-with screenshot");
    window.__docsOpenWithDialog = window.showOpenWithDialog({
      id: "/tmp/example.txt",
      name: "example.txt",
      mimeType: "text/plain",
    });
  });
  await capture("open-with", () => page.locator(".nova-open-with-dialog").waitFor({ state: "visible" }));
  await page.locator(".nova-open-with-dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.waitForFunction(() => !document.querySelector(".nova-open-with-dialog"));
  await page.evaluate(() => window.__docsOpenWithDialog);

  await page.evaluate(() => {
    window.__docsSitePermissionPrompt = window.showModal(
      "Location access",
      "Allow https://example.com to access your location?",
      [
        { label: "Block", value: false },
        { label: "Allow", value: true, primary: true },
      ],
    );
  });
  await capture("site-origin-consent", () => page.locator(".modal-overlay").waitFor({ state: "visible" }));
  await page.getByRole("button", { name: "Block" }).click();
  await page.waitForFunction(() => !document.querySelector(".modal-overlay"));
  await page.evaluate(() => window.__docsSitePermissionPrompt);

  await page.evaluate(() => {
    window.__docsAdminAccessGate = window.showModal(
      "Admin Access required",
      "Enable Admin Access and sign in as an administrator.",
      [
        { label: "Not now", value: false },
        { label: "Open Settings", value: true, primary: true },
      ],
    );
  });
  await capture("admin-access-gate", () => page.locator(".modal-overlay").waitFor({ state: "visible" }));
  await page.getByRole("button", { name: "Not now" }).click();
  await page.waitForFunction(() => !document.querySelector(".modal-overlay"));
  await page.evaluate(() => window.__docsAdminAccessGate);

  await fs.writeFile(
    path.join(outputDir, "manifest.json"),
    `${JSON.stringify({
      source: "full NovaByte desktop runtime",
      generatedAt: new Date().toISOString(),
      screenshots: [
        { file: "desktop.png", description: "The desktop after first-boot setup." },
        { file: "permission-consent.png", description: "Production app permission consent dialog." },
        { file: "file-picker.png", description: "Production system file picker." },
        { file: "open-with.png", description: "Production open-with chooser." },
        { file: "site-origin-consent.png", description: "Production host modal with browser-origin permission prompt copy." },
        { file: "admin-access-gate.png", description: "Representative app-level Admin Access gate using the host modal; this is not a standardized OS dialog." },
      ],
    }, null, 2)}\n`,
  );

  await page.evaluate(() => window.nw?.App?.quit?.());
  console.log(`Captured NovaByte documentation screenshots in ${outputDir}`);
} finally {
  let exited = await waitForExit(5_000);
  if (!exited && child.exitCode === null && child.signalCode === null) {
    child.kill("SIGTERM");
    exited = await waitForExit(5_000);
  }
  if (!exited && child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
    exited = await waitForExit(5_000);
  }
  try {
    await closeBrowser(5_000);
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
  assert.ok(exited, "NovaByte did not exit after screenshot capture");
}
