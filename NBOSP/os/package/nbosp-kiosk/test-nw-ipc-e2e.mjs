import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const NBOSP_DIR = path.resolve(SCRIPT_DIR, "../../..");
const REPO_ROOT = path.dirname(NBOSP_DIR);
const IPC_SOURCE_PATH = path.join(
  NBOSP_DIR,
  "js",
  "libraries",
  "os.sandbox-ipc",
  "ipc.js",
);
const STORAGE_SOURCE_PATH = path.join(
  NBOSP_DIR,
  "js",
  "libraries",
  "os.sandbox-storage",
  "storage.js",
);
const NETWORK_SOURCE_PATH = path.join(
  NBOSP_DIR,
  "js",
  "libraries",
  "os.sandbox-network",
  "network.js",
);
const REGISTRY_PATHS_SOURCE_PATH = path.join(
  NBOSP_DIR,
  "js",
  "libraries",
  "os.registry-paths",
  "paths.js",
);
const LIFECYCLE_SOURCE_PATH = path.join(
  NBOSP_DIR,
  "js",
  "libraries",
  "os.sandbox-lifecycle",
  "lifecycle.js",
);
const PERMISSIONS_SOURCE_PATH = path.join(
  NBOSP_DIR,
  "js",
  "libraries",
  "os.app-registry-state",
  "state.js",
);
// The raw channel reference is its own document since the API reference
// was split into docs/reference/; its channel tables sit under "## 5.x"
// headings.
const API_REFERENCE_PATH = path.join(REPO_ROOT, "docs", "reference", "raw-channels.md");
const FIXTURE_ROOT = path.join(
  NBOSP_DIR,
  "tests",
  "fixtures",
  "packages",
);
const MARKER = "__NOVA_IPC_E2E__";
const TRANSPORT_MARKER = "__NOVA_IPC_E2E_TRANSPORT__";
const ISOLATED_IPC_MARKER = "__NOVA_IPC__:";
const DEFAULT_CDP_PORT = 9222;
const DEFAULT_IPC_TIMEOUT_MS = 8000;
const GLOBAL_TIMEOUT_MS = 45 * 60 * 1000;

const CHANNEL_NAMES = Object.freeze([
  "nova:nested-webview",
  "nova:context-menu:show",
  "nova:context-menu:hide",
  "nova:overlay:show",
  "nova:overlay:hide",
  "nova:files:open",
  "nova:files:save",
  "nova:share",
  "nova:appearance:get",
  "nova:appearance:set",
  "nova:appearance:subscribe",
  "nova:appearance:unsubscribe",
  "nova:fs:read",
  "nova:fs:write",
  "nova:fs:watch",
  "nova:fs:unwatch",
  "nova:alarms:create",
  "nova:alarms:clear",
  "nova:alarms:getAll",
  "nova:push:register",
  "nova:push:unregister",
  "nova:secrets:set",
  "nova:secrets:get",
  "nova:secrets:delete",
  "nova:secrets:keys",
  "nova:fs:delete",
  "nova:fs:list",
  "nova:media:query",
  "nova:fs:mkdir",
  "nova:fs:stat",
  "nova:fs:rename",
  "nova:fs:move",
  "nova:notifications:show",
  "nova:notifications:clear",
  "nova:notifications:post",
  "nova:notifications:createChannel",
  "nova:notifications:cancel",
  "nova:notifications:cancelAll",
  "nova:notifications:consumeActions",
  "nova:settings:get",
  "nova:settings:set",
  "nova:wallpaper:set",
  "nova:reg:get",
  "nova:reg:set",
  "nova:reg:delete",
  "nova:reg:list",
  "nova:reg:export",
  "nova:reg:import",
  "nova:vpn:register",
  "nova:vpn:remove",
  "nova:vpn:status",
  "nova:request-permission",
  "nova:permission-rate-limited",
  "nova:window:close",
  "nova:window:minimize",
  "nova:window:maximize",
  "nova:window:setTitle",
  "nova:window:resize",
  "nova:window:getState",
  "nova:clipboard:read",
  "nova:clipboard:write",
  "nova:app:launch",
  "nova:ipc:register",
  "nova:ipc:unregister",
  "nova:ipc:invoke",
  "nova:ipc:reply",
  "nova:ipc:broadcast:subscribe",
  "nova:ipc:broadcast:unsubscribe",
  "nova:ipc:broadcast",
  "nova:email:open-link",
  "nova:open-url",
  "nova:open-with",
  "nova:app:requestDefault",
  "nova:app:openDefaultAppsSettings",
  "nova:home:openDefaultAppsSettings",
  "nova:home:apps:list",
  "nova:home:apps:launch",
  "nova:app:info",
  "nova:app:list",
  "nova:app:install",
  "nova:app:uninstall",
  "nova:admin:audit",
  "nova:admin:system",
  "nova:admin:users",
  "nova:admin:apps",
  "nova:mail:read",
  "nova:mail:write",
  "nova:mail:session",
  "nova:mail:send",
  "nova:mail:delete",
  "nova:events:subscribe",
  "nova:events:unsubscribe",
  "nova:background:wake-done",
  "nova:background:stay-alive",
  "nova:net:fetch",
  "nova:net:websocket",
  "nova:net:ws:send",
  "nova:net:ws:close",
  "nova:storage:get",
  "nova:storage:set",
  "nova:storage:delete",
  "nova:storage:clear",
  "nova:storage:keys",
  "nova:storage:usage",
  "nova:data:export",
  "nova:data:import",
  "nova:data:backup",
  "nova:data:restore",
  "nova:device:geolocation",
  "nova:device:camera",
  "nova:device:microphone",
  "nova:speech:start",
  "nova:speech:stop",
  "nova:tts:voices",
  "nova:tts:speak",
  "nova:tts:cancel",
  "nova:tts:pause",
  "nova:calendar:read",
  "nova:calendar:write",
  "nova:calendar:delete",
  "nova:contacts:read",
  "nova:contacts:write",
  "nova:contacts:delete",
  "nova:system:info",
  "nova:locale:get",
  "nova:badge:set",
  "nova:badge:clear",
  "nova:ready",
  "nova:dialog:open",
  "nova:dialog:save",
  "nova:sysdialog:open",
  "nova:sysdialog:save",
  "nova:audit:eval",
  "nova:download",
]);

const PERMISSIONS_BY_CHANNEL = Object.freeze({
  "nova:nested-webview": ["sandbox:nested-webview"],
  "nova:context-menu:show": ["sandbox:nested-webview"],
  "nova:context-menu:hide": ["sandbox:nested-webview"],
  "nova:overlay:show": ["sandbox:nested-webview"],
  "nova:overlay:hide": ["sandbox:nested-webview"],
  "nova:alarms:create": ["system:schedule"],
  "nova:alarms:clear": ["system:schedule"],
  "nova:alarms:getAll": ["system:schedule"],
  "nova:push:register": ["push:receive"],
  "nova:push:unregister": ["push:receive"],
  "nova:secrets:set": ["secrets:store"],
  "nova:secrets:get": ["secrets:store"],
  "nova:secrets:delete": ["secrets:store"],
  "nova:secrets:keys": ["secrets:store"],
  "nova:media:query": ["fs:read:images", "fs:read:audio", "fs:read:video"],
  "nova:notifications:show": ["device:notifications"],
  "nova:notifications:clear": ["device:notifications"],
  "nova:notifications:post": ["device:notifications"],
  "nova:notifications:createChannel": ["device:notifications"],
  "nova:notifications:cancel": ["device:notifications"],
  "nova:notifications:cancelAll": ["device:notifications"],
  "nova:notifications:consumeActions": ["device:notifications"],
  "nova:settings:get": ["system:info"],
  "nova:settings:set": ["system:settings"],
  "nova:reg:get": ["registry.read"],
  "nova:reg:set": ["registry.write"],
  "nova:reg:delete": ["registry.write"],
  "nova:reg:list": ["registry.read"],
  "nova:reg:export": ["registry.read"],
  "nova:reg:import": ["registry.write"],
  "nova:vpn:register": ["vpn:provider"],
  "nova:vpn:remove": ["vpn:provider"],
  "nova:vpn:status": ["vpn:provider"],
  "nova:clipboard:read": ["clipboard:read"],
  "nova:clipboard:write": ["clipboard:write"],
  "nova:app:launch": ["system:app-launch", "system:apps"],
  "nova:ipc:register": ["apps:communicate"],
  "nova:ipc:unregister": ["apps:communicate"],
  "nova:ipc:invoke": ["apps:communicate"],
  "nova:ipc:reply": ["apps:communicate"],
  "nova:ipc:broadcast:subscribe": ["apps:communicate"],
  "nova:ipc:broadcast:unsubscribe": ["apps:communicate"],
  "nova:ipc:broadcast": ["apps:communicate"],
  "nova:app:openDefaultAppsSettings": ["system:apps"],
  "nova:app:list": ["system:apps"],
  "nova:app:install": ["system:apps"],
  "nova:app:uninstall": ["system:apps"],
  "nova:admin:audit": ["admin:audit"],
  "nova:admin:system": ["admin:system"],
  "nova:admin:users": ["admin:users"],
  "nova:admin:apps": ["admin:apps"],
  "nova:mail:read": ["mail:read"],
  "nova:mail:write": ["mail:write"],
  "nova:mail:session": ["mail:write"],
  "nova:mail:send": ["mail:send"],
  "nova:mail:delete": ["mail:delete"],
  "nova:events:subscribe": ["system:events"],
  "nova:events:unsubscribe": ["system:events"],
  "nova:background:stay-alive": ["system:background:live"],
  "nova:net:fetch": ["net:internal", "net:external"],
  "nova:net:websocket": ["net:websocket"],
  "nova:net:ws:send": ["net:websocket"],
  "nova:net:ws:close": ["net:websocket"],
  "nova:data:export": ["data:export"],
  "nova:data:import": ["data:export"],
  "nova:data:backup": ["data:backup"],
  "nova:data:restore": ["data:backup"],
  "nova:device:geolocation": ["device:geolocation"],
  "nova:device:camera": ["device:camera"],
  "nova:device:microphone": ["device:microphone"],
  "nova:speech:start": ["device:microphone"],
  "nova:calendar:read": ["calendar:read"],
  "nova:calendar:write": ["calendar:write"],
  "nova:calendar:delete": ["calendar:delete"],
  "nova:contacts:read": ["contacts:read"],
  "nova:contacts:write": ["contacts:write"],
  "nova:contacts:delete": ["contacts:delete"],
  "nova:system:info": ["system:info"],
  "nova:badge:set": ["system:badge"],
  "nova:badge:clear": ["system:badge"],
});

const RESPONSE_SHAPES = Object.freeze({
  "nova:nested-webview": ["success"],
  "nova:context-menu:hide": ["success", "wasOpen"],
  "nova:overlay:hide": ["success", "wasOpen"],
  "nova:locale:get": ["locale", "region", "timeZone", "firstDayOfWeek"],
  "nova:appearance:unsubscribe": ["success"],
  "nova:fs:mkdir": ["success", "id", "path"],
  "nova:fs:rename": ["success", "name"],
  "nova:fs:move": ["success", "path"],
  "nova:wallpaper:set": ["success"],
  "nova:window:getState": [
    "success",
    "id",
    "x",
    "y",
    "width",
    "height",
    "maximized",
    "minimized",
  ],
  "nova:clipboard:read": ["success", "text"],
  "nova:email:open-link": ["success", "windowId"],
  "nova:app:list": ["success", "apps"],
  "nova:storage:clear": ["success"],
  "nova:badge:clear": ["success", "cleared"],
  "nova:ready": [
    "success",
    "appId",
    "permissions",
    "optionalPermissions",
    "osVersion",
  ],
  "nova:app:info": [
    "success",
    "id",
    "name",
    "version",
    "icon",
    "type",
    "permissions",
    "optionalPermissions",
  ],
});

const EXPECTED_VALID_ERROR_CODES = Object.freeze({
  "nova:context-menu:show": ["UNAVAILABLE"],
  "nova:fs:read": ["NOT_FOUND"],
  "nova:fs:delete": ["NOT_FOUND"],
  "nova:fs:list": ["NOT_FOUND"],
  "nova:fs:stat": ["NOT_FOUND"],
  "nova:fs:rename": ["NOT_FOUND"],
  "nova:fs:move": ["NOT_FOUND"],
  "nova:media:query": ["UNAVAILABLE"],
  "nova:settings:set": ["PERMISSION_DENIED"],
  "nova:reg:get": ["NOT_FOUND", "UNAVAILABLE"],
  "nova:reg:list": ["NOT_FOUND", "UNAVAILABLE"],
  "nova:reg:export": ["NOT_FOUND", "UNAVAILABLE"],
  "nova:reg:import": ["INVALID_ARGS", "UNAVAILABLE"],
  "nova:vpn:register": ["INVALID_ARGS"],
  "nova:app:install": ["INVALID_PACKAGE"],
  "nova:app:uninstall": ["INVALID_ARGS"],
  "nova:app:requestDefault": ["INVALID_ARGS"],
  "nova:home:apps:launch": ["PERMISSION_DENIED"],
  "nova:home:apps:list": ["PERMISSION_DENIED"],
  "nova:home:openDefaultAppsSettings": ["PERMISSION_DENIED"],
  "nova:open-with": ["NOT_FOUND"],
  "nova:email:open-link": ["PERMISSION_DENIED"],
  "nova:admin:audit": ["PERMISSION_DENIED"],
  "nova:admin:system": ["PERMISSION_DENIED"],
  "nova:admin:users": ["PERMISSION_DENIED"],
  "nova:admin:apps": ["PERMISSION_DENIED"],
  "nova:mail:read": ["UNAVAILABLE"],
  "nova:mail:write": ["UNAVAILABLE"],
  "nova:mail:session": ["UNAVAILABLE"],
  "nova:mail:send": ["INVALID_ARGS", "UNAVAILABLE"],
  "nova:mail:delete": ["UNAVAILABLE"],
  "nova:ipc:invoke": ["NOT_FOUND", "RATE_LIMITED"],
  "nova:ipc:reply": ["NOT_FOUND"],
  "nova:ipc:broadcast": ["RATE_LIMITED"],
  "nova:net:ws:send": ["NOT_FOUND", "RATE_LIMITED"],
  "nova:net:fetch": ["NETWORK_ERROR", "TIMEOUT"],
  "nova:net:websocket": ["CONNECT_FAILED", "TIMEOUT", "RESOURCE_LIMIT"],
  "nova:open-url": ["RATE_LIMITED", "UNAVAILABLE"],
  "nova:share": ["RATE_LIMITED", "UNAVAILABLE"],
  "nova:appearance:set": ["RATE_LIMITED"],
  "nova:notifications:show": ["RATE_LIMITED"],
  "nova:app:launch": ["RATE_LIMITED", "UNAVAILABLE"],
  "nova:badge:set": ["RATE_LIMITED"],
  "nova:data:import": ["INVALID_ARGS", "POLICY_BLOCKED"],
  "nova:data:restore": ["INVALID_ARGS", "POLICY_BLOCKED"],
  "nova:speech:start": ["UNAVAILABLE"],
  "nova:tts:speak": ["UNAVAILABLE"],
});

function readKnownPermissions() {
  const permissionsSource = fs.readFileSync(PERMISSIONS_SOURCE_PATH, "utf8");
  return new Set(extractArrayValues(
    permissionsSource,
    "const KNOWN_PERMISSIONS = new Set(",
  ));
}

const SOURCE_KNOWN_PERMISSIONS = readKnownPermissions();

function readDocumentedContracts() {
  const contracts = new Map();
  const sourceDocumentedFallbacks = new Map([
    ["nova:window:close", { permission: "None", rateLimit: "none", payload: "{}", response: "{success:true}", errors: "" }],
    ["nova:window:minimize", { permission: "None", rateLimit: "none", payload: "{}", response: "{success:true}", errors: "" }],
    ["nova:window:maximize", { permission: "None", rateLimit: "none", payload: "{}", response: "{success:true}", errors: "" }],
    ["nova:audit:eval", { permission: "Internal audit acknowledgement", rateLimit: "none", payload: "{preview?:string}", response: "{success:true}", errors: "" }],
  ]);
  let inChannelReference = false;
  for (const line of fs.readFileSync(API_REFERENCE_PATH, "utf8").split(/\r?\n/)) {
    if (/^## 5\./.test(line)) inChannelReference = true;
    else if (/^## /.test(line)) inChannelReference = false;
    if (!inChannelReference) continue;
    const channel = line.match(/^\|\s*`(nova:[^`]+)`\s*\|/)?.[1];
    if (!channel || !CHANNEL_NAMES.includes(channel)) continue;
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length < 8) continue;
    const previous = contracts.get(channel);
    const candidate = {
      permission: cells[3],
      rateLimit: cells[4],
      payload: cells[5],
      response: cells.slice(6, -1).join(" | "),
      errors: cells.slice(7, -1).join(" | "),
    };
    if (!previous || candidate.payload.length + candidate.response.length
      > previous.payload.length + previous.response.length) {
      contracts.set(channel, candidate);
    }
  }
  for (const [channel, contract] of sourceDocumentedFallbacks) {
    if (!contracts.has(channel)) contracts.set(channel, contract);
  }
  return contracts;
}

const DOCUMENTED_CONTRACTS = readDocumentedContracts();

function documentedResponseKeys(response) {
  if (typeof response !== "string") return [];
  const opening = response.indexOf("{");
  if (opening < 0) return [];
  const keys = [];
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let index = opening; index < response.length; index += 1) {
    const character = response[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === "`") {
      quote = character;
      continue;
    }
    if (character === "{" || character === "[") {
      depth += 1;
      continue;
    }
    if (character === "}" || character === "]") {
      depth -= 1;
      if (depth === 0) break;
      continue;
    }
    if (depth !== 1 || !/[A-Za-z_$]/.test(character)) continue;
    const match = response.slice(index).match(/^([A-Za-z_$][\w$]*)\s*:/);
    if (match) {
      keys.push(match[1]);
      index += match[0].length - 1;
    }
  }
  return [...new Set(keys)];
}

const CHANNEL_SPECS = Object.freeze(
  CHANNEL_NAMES.map((channel) => Object.freeze({
    channel,
    requiredPermissions: [...new Set([
      ...(PERMISSIONS_BY_CHANNEL[channel] || []),
      ...((DOCUMENTED_CONTRACTS.get(channel)?.permission || "")
        .match(/[A-Za-z][A-Za-z0-9._:-]*/g) || [])
        .filter((permission) => SOURCE_KNOWN_PERMISSIONS.has(permission)),
    ])],
    payload: {},
    documentedPermission: DOCUMENTED_CONTRACTS.get(channel)?.permission || null,
    documentedRateLimit: DOCUMENTED_CONTRACTS.get(channel)?.rateLimit || "none",
    documentedPayload: DOCUMENTED_CONTRACTS.get(channel)?.payload || null,
    responseShape: RESPONSE_SHAPES[channel]
      || DOCUMENTED_CONTRACTS.get(channel)?.response
      || null,
    responseKeys: RESPONSE_SHAPES[channel]
      || documentedResponseKeys(DOCUMENTED_CONTRACTS.get(channel)?.response || ""),
    expectedErrorCodes: [
      ...new Set(
        (DOCUMENTED_CONTRACTS.get(channel)?.errors || "")
          .match(/\b[A-Z][A-Z_]{2,}\b/g) || [],
      ),
    ],
    expectedValidErrorCodes: EXPECTED_VALID_ERROR_CODES[channel] || [],
  })),
);

const SMOKE_CHANNELS = Object.freeze([
  "nova:locale:get",
  "nova:ready",
  "nova:app:info",
]);

const EMPTY_PAYLOAD_CHANNELS = new Set([
  "nova:appearance:get",
  "nova:appearance:subscribe",
  "nova:appearance:unsubscribe",
  "nova:alarms:getAll",
  "nova:push:register",
  "nova:push:unregister",
  "nova:notifications:clear",
  "nova:notifications:cancelAll",
  "nova:notifications:consumeActions",
  "nova:vpn:remove",
  "nova:vpn:status",
  "nova:window:close",
  "nova:window:minimize",
  "nova:window:maximize",
  "nova:window:getState",
  "nova:clipboard:read",
  "nova:app:list",
  "nova:home:openDefaultAppsSettings",
  "nova:home:apps:list",
  "nova:app:info",
  "nova:admin:apps",
  "nova:events:unsubscribe",
  "nova:background:wake-done",
  "nova:storage:clear",
  "nova:storage:keys",
  "nova:storage:usage",
  "nova:data:backup",
  "nova:device:camera",
  "nova:device:microphone",
  "nova:tts:voices",
  "nova:tts:cancel",
  "nova:calendar:read",
  "nova:contacts:read",
  "nova:system:info",
  "nova:locale:get",
  "nova:badge:clear",
  "nova:ready",
]);

const CHANNEL_PAYLOAD_BUILDERS = Object.freeze({
  "nova:nested-webview": () => ({
    action: "annotation",
    command: "disable",
    id: "nvw_nova_ipc_e2e",
  }),
  "nova:context-menu:show": () => ({
    x: 8,
    y: 8,
    items: [{ label: "IPC E2E" }],
  }),
  "nova:context-menu:hide": () => ({}),
  "nova:overlay:show": () => ({ html: "<div>IPC E2E overlay</div>" }),
  "nova:overlay:hide": () => ({}),
  "nova:files:open": () => ({ title: "IPC E2E open", accept: [".txt"] }),
  "nova:files:save": () => ({
    content: "Nova IPC E2E\n",
    filename: "nova-ipc-e2e.txt",
    mimeType: "text/plain",
  }),
  "nova:share": () => ({
    title: "Nova IPC E2E",
    text: "IPC E2E probe",
    url: "https://localhost:3003/",
  }),
  "nova:appearance:set": () => ({ appearance: { theme: "nova-dark" } }),
  "nova:fs:read": () => ({ path: "nova-ipc-e2e-missing.txt" }),
  "nova:fs:write": () => ({
    path: "nova-ipc-e2e.txt",
    content: "Nova IPC E2E\n",
    mimeType: "text/plain",
  }),
  "nova:fs:watch": () => ({
    path: "nova-ipc-e2e.txt",
    watcherId: "w_nova_ipc_e2e",
  }),
  "nova:fs:unwatch": () => ({ watcherId: "w_nova_ipc_e2e" }),
  "nova:alarms:create": () => ({
    name: "nova-ipc-e2e",
    when: Date.now() + 60 * 60 * 1000,
  }),
  "nova:alarms:clear": () => ({ name: "nova-ipc-e2e" }),
  "nova:secrets:set": () => ({ key: "nova-ipc-e2e", value: "temporary-test-value" }),
  "nova:secrets:get": () => ({ key: "nova-ipc-e2e" }),
  "nova:secrets:delete": () => ({ key: "nova-ipc-e2e" }),
  "nova:secrets:keys": () => ({}),
  "nova:fs:delete": () => ({ path: "nova-ipc-e2e-missing.txt" }),
  "nova:fs:list": () => ({ path: "nova-ipc-e2e-missing-folder" }),
  "nova:media:query": () => ({ type: "all", offset: 0, limit: 10 }),
  "nova:fs:mkdir": () => ({ path: "nova-ipc-e2e", name: "child" }),
  "nova:fs:stat": () => ({ path: "nova-ipc-e2e-missing.txt" }),
  "nova:fs:rename": () => ({ path: "nova-ipc-e2e-missing.txt", name: "renamed.txt" }),
  "nova:fs:move": () => ({
    path: "nova-ipc-e2e-missing.txt",
    destPath: "nova-ipc-e2e-missing-folder",
  }),
  "nova:notifications:show": () => ({
    title: "Nova IPC E2E",
    body: "Temporary notification test",
    type: "info",
  }),
  "nova:notifications:post": () => ({
    channelId: "nova-ipc-e2e",
    tag: "nova-ipc-e2e",
    title: "Nova IPC E2E",
    body: "Temporary notification test",
  }),
  "nova:notifications:createChannel": () => ({
    id: "nova-ipc-e2e",
    name: "Nova IPC E2E",
    importance: "low",
  }),
  "nova:notifications:cancel": () => ({ tag: "nova-ipc-e2e" }),
  "nova:settings:get": () => ({ key: "theme" }),
  "nova:settings:set": () => ({ key: "novaIpcE2eInvalidWriteProbe", value: "unused" }),
  "nova:wallpaper:set": () => ({ key: "wallpaperId", value: "stock-blue" }),
  "nova:reg:get": () => ({ path: "HKNA/apps/com.example.nova-ipc-e2e" }),
  "nova:reg:set": () => ({
    path: "HKNA/apps/com.example.nova-ipc-e2e/nova-ipc-e2e",
    value: "temporary-test-value",
    type: "REG_SZ",
  }),
  "nova:reg:delete": () => ({
    path: "HKNA/apps/com.example.nova-ipc-e2e/nova-ipc-e2e-missing",
  }),
  "nova:reg:list": () => ({ path: "HKNA/apps/com.example.nova-ipc-e2e" }),
  "nova:reg:export": () => ({ path: "HKNA/apps/com.example.nova-ipc-e2e" }),
  "nova:reg:import": () => ({
    path: "HKNA/apps/com.example.nova-ipc-e2e/nova-ipc-e2e",
    data: {},
  }),
  "nova:vpn:register": () => ({ config: "" }),
  "nova:request-permission": ({ role }) => ({
    permission: role === "a" ? "clipboard:read" : "device:camera",
    reason: "Real-runtime IPC E2E permission-prompt test.",
    permanent: false,
  }),
  "nova:permission-rate-limited": () => ({ permission: "clipboard:read" }),
  "nova:window:setTitle": () => ({ title: "Nova IPC E2E" }),
  "nova:window:resize": () => ({ width: 800, height: 600 }),
  "nova:clipboard:write": () => ({ text: "Nova IPC E2E clipboard probe" }),
  "nova:app:launch": () => ({ appId: "com.nbosp.settings" }),
  "nova:ipc:register": () => ({ endpoint: "service:nova-ipc-e2e" }),
  "nova:ipc:unregister": () => ({ endpoint: "service:nova-ipc-e2e" }),
  "nova:ipc:invoke": () => ({
    targetAppId: "com.example.nova-ipc-e2e-provider-missing",
    endpoint: "service:nova-ipc-e2e",
    data: { probe: true },
  }),
  "nova:ipc:reply": () => ({
    callId: "nova-ipc-e2e-inactive-call",
    result: { probe: true },
  }),
  "nova:ipc:broadcast:subscribe": () => ({ action: "nova-ipc-e2e:test" }),
  "nova:ipc:broadcast:unsubscribe": () => ({ action: "nova-ipc-e2e:test" }),
  "nova:ipc:broadcast": () => ({
    action: "nova-ipc-e2e:test",
    data: { probe: true },
  }),
  "nova:email:open-link": () => ({ url: "https://localhost:3003/" }),
  "nova:open-url": () => ({ url: "https://localhost:3003/" }),
  "nova:open-with": () => ({ fileId: "nova-ipc-e2e-missing-file" }),
  "nova:app:requestDefault": () => ({ category: "nova-ipc-e2e-unsupported" }),
  "nova:app:openDefaultAppsSettings": () => ({ category: "browser" }),
  "nova:home:apps:launch": () => ({ appId: "com.nbosp.settings" }),
  "nova:app:install": () => ({ package: {} }),
  "nova:app:uninstall": ({ appId }) => ({ appId }),
  "nova:admin:audit": () => ({ limit: 1, offset: 0 }),
  "nova:admin:system": () => ({ action: "get" }),
  "nova:admin:users": () => ({ action: "policies.get" }),
  "nova:mail:read": () => ({ action: "account" }),
  "nova:mail:write": () => ({ action: "preview", html: "<p>IPC E2E preview</p>" }),
  "nova:mail:session": () => ({ action: "restore" }),
  "nova:mail:send": () => ({
    to: "",
    smtpHost: "",
    subject: "IPC E2E",
    text: "Delivery intentionally disabled by empty recipient.",
  }),
  "nova:mail:delete": () => ({ uids: ["nova-ipc-e2e-missing"], folder: "INBOX" }),
  "nova:events:subscribe": () => ({ event: "system:volumeChanged" }),
  "nova:background:stay-alive": () => ({ enabled: false }),
  "nova:net:fetch": () => ({
    url: "http://127.0.0.1:1/nova-ipc-e2e",
    method: "GET",
  }),
  "nova:net:websocket": () => ({ url: "ws://127.0.0.1:1/nova-ipc-e2e" }),
  "nova:net:ws:send": () => ({ wsId: "nova-ipc-e2e-missing-socket", data: "probe" }),
  "nova:net:ws:close": () => ({ wsId: "nova-ipc-e2e-missing-socket" }),
  "nova:storage:get": () => ({ key: "nova-ipc-e2e" }),
  "nova:storage:set": () => ({ key: "nova-ipc-e2e", value: "temporary-test-value" }),
  "nova:storage:delete": () => ({ key: "nova-ipc-e2e" }),
  "nova:data:export": () => ({ prefix: "nova-ipc-e2e" }),
  "nova:data:import": () => ({ envelope: { kind: "export", data: {}, checksum: "" } }),
  "nova:data:restore": () => ({
    envelope: { kind: "backup", data: {}, checksum: "" },
    clearFirst: false,
  }),
  "nova:device:geolocation": () => ({
    options: { timeout: 1000, enableHighAccuracy: false },
  }),
  "nova:speech:start": () => ({
    sessionId: "nova-ipc-e2e-speech",
    lang: "en-US",
    continuous: false,
    interimResults: false,
  }),
  "nova:speech:stop": () => ({ sessionId: "nova-ipc-e2e-speech", discard: true }),
  "nova:tts:speak": () => ({
    utteranceId: "nova-ipc-e2e-tts",
    text: "IPC E2E",
    lang: "en-US",
  }),
  "nova:tts:pause": () => ({ paused: true }),
  "nova:calendar:write": () => ({
    event: {
      id: "nova-ipc-e2e-event",
      title: "Nova IPC E2E",
      date: "2099-01-01",
      timeStart: "12:00",
      timeEnd: "12:05",
    },
  }),
  "nova:calendar:delete": () => ({ id: "nova-ipc-e2e-event" }),
  "nova:contacts:write": () => ({
    contact: {
      id: "nova-ipc-e2e-contact",
      name: "Nova IPC E2E",
      email: "ipc-e2e@example.invalid",
    },
  }),
  "nova:contacts:delete": () => ({ id: "nova-ipc-e2e-contact" }),
  "nova:badge:set": () => ({ text: "E2E" }),
  "nova:dialog:open": () => ({ title: "Nova IPC E2E open", accept: [".txt"] }),
  "nova:dialog:save": () => ({
    title: "Nova IPC E2E save",
    suggestedName: "nova-ipc-e2e.txt",
    content: "Nova IPC E2E\n",
    mimeType: "text/plain",
  }),
  "nova:sysdialog:open": () => ({ title: "Nova IPC E2E open", accept: [".txt"] }),
  "nova:sysdialog:save": () => ({
    title: "Nova IPC E2E save",
    suggestedName: "nova-ipc-e2e.txt",
    content: "Nova IPC E2E\n",
    mimeType: "text/plain",
  }),
  "nova:audit:eval": () => ({ preview: "IPC E2E audit acknowledgement" }),
  "nova:download": () => ({
    base64Data: "Tm92YSBJUCBFMkUK",
    mimeType: "text/plain",
    filename: "nova-ipc-e2e.txt",
  }),
});

function buildChannelPayload(channel, context) {
  const builder = CHANNEL_PAYLOAD_BUILDERS[channel];
  if (builder) return builder(context);
  assert.ok(
    EMPTY_PAYLOAD_CHANNELS.has(channel),
    `No source-backed payload builder for ${channel}`,
  );
  return {};
}

const IFRAME_INCOMPATIBLE_PERMISSIONS = new Set([
  "device:camera",
  "device:microphone",
  "device:geolocation",
  "system:background:live",
  "vpn:provider",
  "sandbox:nested-webview",
  "sandbox:escape-popups",
  "sandbox:same-origin",
]);
const NEVER_AUTO_GRANT_PERMISSIONS = new Set([
  "system:root",
  "fs:access",
]);
const ADMIN_CHANNELS = Object.freeze([
  "nova:admin:audit",
  "nova:admin:system",
  "nova:admin:users",
  "nova:admin:apps",
]);
const CLOSE_WINDOW_CHANNEL = "nova:window:close";
const UNVERIFIED_ASSUMPTIONS = [
  "The NW.js remote-debugging endpoint is available at 127.0.0.1:9222; package.json configures that port.",
  "The first browser page whose URL host is localhost:3003 is the OS host page and exposes the production MyAppsManager and WM lexical globals.",
  "The CI system trust store accepts the NovaByte test signing key used by nxf.mjs pack for these fixtures.",
  "The host DOM exposes app guests with the source-confirmed data-app-id attribute and iframe runtime guests with data-runtime=\"iframe\".",
  "NW.js dispatches webview console-message events for guest console.log as source comments describe; the harness observes but cannot locally verify the NW.js event timing.",
  "Playwright's CDP attach exposes the OS page and its cross-origin iframe postMessages as assumed by the harness.",
  "The iframe origin is the documented https://127.0.0.1:3004; a CI port override is not set.",
  "The source-confirmed permission grant button [data-action=\"grant\"] is the active visible prompt when the harness requests one; the harness handles the source-confirmed root checkbox when present.",
  "The SystemDialogs selectors read from its DOM builder identify the active modal and actions in the selected NW.js build; file chooser timing and accessibility remain unverified.",
  "The first NW.js page at localhost:3003 is the production app host; NW.js target names and CDP target timing still need CI observation.",
  "The external watchdog relaunches the copied NW.js binary with the same profile and CDP port; the test reconnects to that endpoint and verifies persisted suspect blocklisting, but this restart sequence is not locally runnable here.",
  "The iframe busy-loop recovery, in-flight teardown, cross-app storage, admin-mode authorization, and real SystemDialogs DOM behavior need CI observation.",
];

function extractObjectBlock(source, declaration) {
  const start = source.indexOf(declaration);
  assert.notEqual(start, -1, `Could not find ${declaration}`);
  const opening = source.indexOf("{", start);
  assert.notEqual(opening, -1, `Could not find object body for ${declaration}`);
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let index = opening; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    // Comments are skipped: an apostrophe or a brace in a comment is not
    // part of the object.
    if (character === "/" && source[index + 1] === "/") {
      const newline = source.indexOf("\n", index);
      index = newline === -1 ? source.length : newline;
      continue;
    }
    if (character === "/" && source[index + 1] === "*") {
      const close = source.indexOf("*/", index + 2);
      index = close === -1 ? source.length : close + 1;
      continue;
    }
    if (character === "'" || character === '"' || character === "`") {
      quote = character;
      continue;
    }
    if (character === "{") depth += 1;
    else if (character === "}" && --depth === 0) return source.slice(opening + 1, index);
  }
  throw new Error(`Unclosed object body for ${declaration}`);
}

function readHandlerNames() {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const body = extractObjectBlock(source, "const API_HANDLERS =");
  return [...body.matchAll(/^\s*(?:get\s+)?['"]([^'"]+)['"]\s*(?::|\()/gm)]
    .map((match) => match[1]);
}

function extractArrayValues(source, declaration) {
  const start = source.indexOf(declaration);
  assert.notEqual(start, -1, `Could not find ${declaration}`);
  const opening = source.indexOf("[", start);
  assert.notEqual(opening, -1, `Could not find array body for ${declaration}`);
  let depth = 0;
  let quote = null;
  let value = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  const values = [];
  for (let index = opening; index < source.length; index += 1) {
    const character = source[index];
    if (lineComment) {
      if (character === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (character === "*" && source[index + 1] === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) {
        value += character;
        escaped = false;
      }
      else if (character === "\\") escaped = true;
      else if (character === quote) {
        values.push(value);
        value = "";
        quote = null;
      } else value += character;
      continue;
    }
    if (character === "/" && source[index + 1] === "/") {
      lineComment = true;
      index += 1;
      continue;
    }
    if (character === "/" && source[index + 1] === "*") {
      blockComment = true;
      index += 1;
      continue;
    }
    if (character === "'" || character === '"' || character === "`") {
      quote = character;
      continue;
    }
    if (character === "[") depth += 1;
    else if (character === "]" && --depth === 0) {
      return values;
    }
  }
  throw new Error(`Unclosed array body for ${declaration}`);
}

function readAuxiliaryIpcSurfaces(source = fs.readFileSync(IPC_SOURCE_PATH, "utf8")) {
  const aliases = extractObjectBlock(
    source,
    "const LEGACY_VFS_CHANNEL_ALIASES = Object.freeze(",
  );
  return {
    guestForbidden: extractArrayValues(source, "const GUEST_FORBIDDEN_IPC_APIS = new Set("),
    isolatedProcessTypes: extractArrayValues(source, "const ISOLATED_PROCESS_API_TYPES = new Set("),
    legacyAliases: [...aliases.matchAll(/['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/g)]
      .map((match) => ({ alias: match[1], channel: match[2] })),
  };
}

function assertSpecCoverage() {
  const actual = readHandlerNames();
  const duplicateSpecs = CHANNEL_NAMES.filter(
    (channel, index) => CHANNEL_NAMES.indexOf(channel) !== index,
  );
  const missing = actual.filter((channel) => !CHANNEL_NAMES.includes(channel));
  const stale = CHANNEL_NAMES.filter((channel) => !actual.includes(channel));
  assert.deepEqual(duplicateSpecs, [], "IPC spec table contains duplicate channels");
  assert.deepEqual(
    missing,
    [],
    `API_HANDLERS channels have no spec row: ${missing.join(", ")}`,
  );
  assert.deepEqual(
    stale,
    [],
    `IPC spec table contains channels not in API_HANDLERS: ${stale.join(", ")}`,
  );
  assert.equal(CHANNEL_SPECS.length, actual.length);
  assert.deepEqual(
    actual.filter((channel) => channel.startsWith("nova:admin:")).sort(),
    [...ADMIN_CHANNELS].sort(),
    "Admin-gate scenarios must cover every source-registered admin channel",
  );
  const missingPayloads = actual.filter((channel) =>
    !CHANNEL_PAYLOAD_BUILDERS[channel] && !EMPTY_PAYLOAD_CHANNELS.has(channel));
  const stalePayloads = Object.keys(CHANNEL_PAYLOAD_BUILDERS).filter((channel) =>
    !actual.includes(channel));
  assert.deepEqual(
    missingPayloads,
    [],
    `API_HANDLERS channels have no valid-payload case: ${missingPayloads.join(", ")}`,
  );
  assert.deepEqual(
    stalePayloads,
    [],
    `Payload builders reference channels not in API_HANDLERS: ${stalePayloads.join(", ")}`,
  );
  for (const channel of EMPTY_PAYLOAD_CHANNELS) {
    assert.ok(actual.includes(channel), `Empty-payload case references unknown channel ${channel}`);
  }
  const missingResponseShapes = CHANNEL_SPECS
    .filter((spec) => !spec.responseKeys.length && spec.channel !== "nova:ipc:invoke")
    .map((spec) => spec.channel);
  assert.deepEqual(
    missingResponseShapes,
    [],
    `API_HANDLERS channels have no documented response fields: ${missingResponseShapes.join(", ")}`,
  );

  for (const [channel, permissions] of Object.entries(PERMISSIONS_BY_CHANNEL)) {
    assert.ok(actual.includes(channel), `Permission mapping references unknown channel ${channel}`);
    for (const permission of permissions) {
      assert.ok(
        SOURCE_KNOWN_PERMISSIONS.has(permission),
        `${channel} references unknown permission ${permission}`,
      );
    }
  }

  const lifecycleSource = fs.readFileSync(LIFECYCLE_SOURCE_PATH, "utf8");
  for (const permission of IFRAME_INCOMPATIBLE_PERMISSIONS) {
    assert.ok(
      lifecycleSource.includes(`'${permission}'`),
      `Iframe incompatibility ${permission} is no longer present in lifecycle source`,
    );
  }
  const auxiliary = readAuxiliaryIpcSurfaces();
  for (const channel of auxiliary.guestForbidden) {
    assert.ok(!actual.includes(channel), `Guest-forbidden IPC unexpectedly registered: ${channel}`);
  }
  for (const channel of auxiliary.isolatedProcessTypes) {
    assert.ok(actual.includes(channel), `Isolated-process type is not in API_HANDLERS: ${channel}`);
  }
  for (const mapping of auxiliary.legacyAliases) {
    assert.ok(
      actual.includes(mapping.channel),
      `Legacy alias ${mapping.alias} targets unknown channel ${mapping.channel}`,
    );
  }
  const undocumented = actual.filter((channel) => !DOCUMENTED_CONTRACTS.has(channel));
  assert.deepEqual(
    undocumented,
    [],
    `API_HANDLERS channels missing from docs/api-reference.md: ${undocumented.join(", ")}`,
  );
  return actual;
}

function validateFixtures() {
  const ids = [
    "com.example.nova-ipc-e2e-a-webview",
    "com.example.nova-ipc-e2e-a-iframe",
    "com.example.nova-ipc-e2e-b-webview",
    "com.example.nova-ipc-e2e-b-iframe",
    "com.example.nova-ipc-e2e-c-iframe",
    "com.example.nova-ipc-e2e-d-iframe",
  ];
  for (const id of ids) {
    const folder = path.join(FIXTURE_ROOT, id);
    const manifest = JSON.parse(
      fs.readFileSync(path.join(folder, "manifest.json"), "utf8"),
    );
    assert.ok(fs.existsSync(path.join(folder, "index.html")), `${id} has no entry page`);
    assert.ok(fs.existsSync(path.join(folder, "probe.js")), `${id} has no external probe script`);
    for (const htmlFile of fs.readdirSync(folder).filter((name) => name.endsWith(".html"))) {
      const html = fs.readFileSync(path.join(folder, htmlFile), "utf8");
      assert.doesNotMatch(html, /<script(?:\s[^>]*)?>\s*[^<]/i, `${id}/${htmlFile} uses an inline script`);
    }
    const html = fs.readFileSync(path.join(folder, "index.html"), "utf8");
    assert.match(html, /<script\s+src=["']probe\.js["']/i, `${id} does not load probe.js`);
    assert.equal(
      manifest.unrestrictedEntry,
      undefined,
      `${id} must use a production sandbox, not unrestricted host rendering`,
    );
    if (id.includes("-iframe")) {
      assert.equal(manifest.runtime, "iframe", `${id} must opt into iframe runtime`);
      assert.deepEqual(
        manifest.permissions.filter((permission) =>
          IFRAME_INCOMPATIBLE_PERMISSIONS.has(permission)),
        [],
        `${id} required permissions force a webview fallback`,
      );
    } else {
      assert.equal(manifest.runtime, undefined, `${id} must use the default webview runtime`);
      if (id.includes("-a-")) {
        assert.equal(
          manifest.allowNestedWebview,
          true,
          `${id} must opt in for A webview nested-webview coverage`,
        );
      } else {
        assert.equal(manifest.allowNestedWebview, undefined, `${id} must not opt in to nested webviews`);
      }
    }
    if (id.includes("-a-")) {
      const knownPermissions = [...SOURCE_KNOWN_PERMISSIONS]
        .filter((permission) => permission !== "system:root")
        .sort();
      assert.deepEqual(
        [...manifest.optionalPermissions].sort(),
        knownPermissions,
        `${id} optionalPermissions must match the source catalog except the non-optional root permission`,
      );
      assert.ok(
        !manifest.optionalPermissions.includes("system:root"),
        `${id} cannot request system:root optionally; source requires an unrestricted required permission`,
      );
      assert.deepEqual(
        manifest.ipc,
        {
          exports: ["service:nova-ipc-e2e"],
          receives: ["nova-ipc-e2e:test"],
        },
        `${id} must declare the app IPC endpoint and broadcast used by the probes`,
      );
    } else {
      assert.deepEqual(manifest.permissions, [], `${id} must have no permissions`);
      assert.deepEqual(manifest.optionalPermissions || [], [], `${id} must have no optional permissions`);
    }
  }
}

function validateYamlFiles() {
  const ignoredDirectories = new Set([".git", "node_modules"]);
  const files = [];
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) visit(filePath);
      } else if (entry.isFile() && /\.ya?ml$/i.test(entry.name)) {
        files.push(filePath);
      }
    }
  };
  visit(REPO_ROOT);
  assert.ok(files.length, "No YAML files found to syntax-check");
  for (const filePath of files) {
    const source = fs.readFileSync(filePath, "utf8");
    const document = YAML.parseDocument(source, { uniqueKeys: true });
    assert.deepEqual(
      document.errors,
      [],
      `Invalid YAML in ${path.relative(REPO_ROOT, filePath)}: ${document.errors.map((error) => error.message).join("; ")}`,
    );
  }
  return files.map((filePath) => path.relative(REPO_ROOT, filePath));
}

function syntaxOnly() {
  const channels = assertSpecCoverage();
  validateFixtures();
  const yamlFiles = validateYamlFiles();
  const rateLimits = {
    appearance: readAppearanceSetLimit(),
    share: readShareLimit(),
    defaultApps: readDefaultAppsRateLimit(),
    appIpc: readAppIpcRateLimit(),
    badge: readBadgeRateLimit(),
    openUrl: readOpenUrlRateLimit(),
    appLaunch: readIpcNumericConstant("LAUNCH_RATE_LIMIT_MAX"),
    alarms: readIpcNumericConstant("ALARMS_MAX_PER_APP"),
    notifications: readIpcNumericConstant("NOTIF_RATE_LIMIT_MAX"),
    notificationUpdates: readIpcNumericConstant("NOTIF_UPDATE_RATE_LIMIT_MAX"),
    notificationChannels: readIpcNumericConstant("NOTIF_CHANNEL_LIMIT"),
    filesystemWatchers: readSourceNumericConstant(STORAGE_SOURCE_PATH, "FS_WATCH_MAX_PER_APP"),
    websocketsPerApp: readSourceNumericConstant(NETWORK_SOURCE_PATH, "APP_WEBSOCKET_MAX_PER_APP"),
    websocketSendsPerSecond: readSourceNumericConstant(NETWORK_SOURCE_PATH, "APP_WEBSOCKET_MAX_SENDS_PER_SECOND"),
    registryValueBytes: readSourceNumericConstant(REGISTRY_PATHS_SOURCE_PATH, "MAX_VALUE_BYTES"),
    registryPathDepth: readSourceNumericConstant(REGISTRY_PATHS_SOURCE_PATH, "MAX_DEPTH"),
  };
  console.log(
    `IPC E2E source contract valid: ${channels.length} API_HANDLERS channels, ${CHANNEL_SPECS.length} spec rows, six real-runtime probe packages, exercised quota thresholds ${JSON.stringify(rateLimits)}, and ${yamlFiles.length} YAML files.`,
  );
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function httpJson(url, timeoutMs = 1000) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, { timeout: timeoutMs }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on("timeout", () => request.destroy(new Error(`HTTP timeout: ${url}`)));
    request.on("error", reject);
  });
}

async function waitForCdp(port, child, deadline) {
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`NW.js exited before CDP was ready (exit ${child.exitCode})`);
    }
    try {
      return await httpJson(`http://127.0.0.1:${port}/json/version`, 750);
    } catch (error) {
      lastError = error;
      await delay(250);
    }
  }
  throw new Error(`Timed out waiting for NW.js CDP: ${lastError?.message || "unknown error"}`);
}

async function waitForCdpEndpoint(port, deadline) {
  let lastError;
  while (Date.now() < deadline) {
    try {
      return await httpJson(`http://127.0.0.1:${port}/json/version`, 750);
    } catch (error) {
      lastError = error;
      await delay(250);
    }
  }
  throw new Error(`Timed out waiting for restarted NW.js CDP: ${lastError?.message || "unknown error"}`);
}

async function waitForCdpUnavailable(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await httpJson(`http://127.0.0.1:${port}/json/version`, 500);
    } catch {
      return;
    }
    await delay(200);
  }
  throw new Error(`NW.js CDP remained available for ${timeoutMs} ms after the watchdog trip`);
}

async function assertCdpStaysUnavailable(port, durationMs) {
  const deadline = Date.now() + durationMs;
  while (Date.now() < deadline) {
    let reachable = false;
    try {
      await httpJson(`http://127.0.0.1:${port}/json/version`, 500);
      reachable = true;
    } catch {}
    if (reachable) throw new Error("NW.js relaunched after the watchdog restart limit was reached");
    await delay(250);
  }
}

async function findHostPage(browser, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const candidate of browser.contexts().flatMap((context) => context.pages())) {
      try {
        const location = await withDeadline(
          () => candidate.evaluate(() => ({
            host: location.hostname,
            port: location.port,
          })),
          1000,
          "Inspect CDP page location",
        );
        if (location.host === "localhost" && location.port === "3003") return candidate;
      } catch {}
    }
    await delay(250);
  }
  throw new Error("Could not find the OS page at localhost:3003 through CDP");
}

function attachPageDiagnostics(page, report, logPaths) {
  page.on("response", (response) => {
    const url = new URL(response.url());
    const csp = response.headers()["content-security-policy"] || null;
    if (url.hostname === "127.0.0.1" && csp?.startsWith("sandbox allow-scripts ")) {
      report.appOriginResponses.push({
        url: response.url(),
        status: response.status(),
        csp,
        timestamp: new Date().toISOString(),
      });
    }
  });
  page.on("console", (message) => {
    const item = `${new Date().toISOString()} ${message.type()}: ${message.text()}`;
    report.hostConsole.push(item);
    fs.appendFileSync(logPaths.host, `${item}\n`);
  });
  page.on("pageerror", (error) => {
    const item = `${new Date().toISOString()} pageerror: ${error.stack || error.message}`;
    report.hostConsole.push(item);
    fs.appendFileSync(logPaths.host, `${item}\n`);
  });
}

async function reserveCdpPort(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });
}

function appendStream(stream, file, onChunk) {
  const output = fs.createWriteStream(file, { flags: "a" });
  stream.on("data", (chunk) => {
    output.write(chunk);
    onChunk(chunk.toString("utf8"));
  });
  stream.on("end", () => output.end());
  return output;
}

function copyRuntime(binaryPath, runtimeDir) {
  fs.mkdirSync(runtimeDir, { recursive: true });
  const distributionDir = path.dirname(binaryPath);
  const runtimeBinary = path.join(runtimeDir, path.basename(binaryPath));
  fs.copyFileSync(binaryPath, runtimeBinary);
  for (const entry of fs.readdirSync(distributionDir, { withFileTypes: true })) {
    if (entry.name === path.basename(binaryPath) || entry.name === "package.nw") continue;
    const sourcePath = path.join(distributionDir, entry.name);
    const targetPath = path.join(runtimeDir, entry.name);
    fs.symlinkSync(sourcePath, targetPath, entry.isDirectory() ? "dir" : "file");
  }
  return runtimeBinary;
}

function findProfileNwPids(profileDir, runtimeBinary) {
  if (process.platform !== "linux" || !fs.existsSync("/proc")) return [];
  const expectedProfileArgument = `--user-data-dir=${profileDir}`;
  const pids = [];
  for (const entry of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const argumentsList = fs.readFileSync(path.join("/proc", entry, "cmdline"))
        .toString("utf8")
        .split("\0")
        .filter(Boolean);
      if (argumentsList.includes(runtimeBinary)
        && argumentsList.includes(expectedProfileArgument)) {
        pids.push(Number(entry));
      }
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "EACCES") throw error;
    }
  }
  return pids;
}

async function stopProfileNwProcesses(profileDir, runtimeBinary) {
  if (process.platform !== "linux" || !runtimeBinary) return;
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const pids = findProfileNwPids(profileDir, runtimeBinary);
    if (!pids.length) return;
    for (const pid of pids) {
      try {
        process.kill(pid, "SIGTERM");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
    await delay(250);
  }
  for (const pid of findProfileNwPids(profileDir, runtimeBinary)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
}

function packProbePackages(tempRoot) {
  const packages = new Map();
  for (const folderName of [
    "com.example.nova-ipc-e2e-a-webview",
    "com.example.nova-ipc-e2e-a-iframe",
    "com.example.nova-ipc-e2e-b-webview",
    "com.example.nova-ipc-e2e-b-iframe",
    "com.example.nova-ipc-e2e-c-iframe",
    "com.example.nova-ipc-e2e-d-iframe",
  ]) {
    const output = path.join(tempRoot, `${folderName}.novaapp`);
    const result = spawnSync(
      process.execPath,
      [
        path.join(NBOSP_DIR, "nxf.mjs"),
        "pack",
        path.join(FIXTURE_ROOT, folderName),
        "--output",
        output,
      ],
      { cwd: NBOSP_DIR, encoding: "utf8", timeout: 30_000 },
    );
    if (result.error || result.status !== 0 || !fs.existsSync(output)) {
      throw new Error(
        `NXF could not pack ${folderName}:\n${result.stderr || ""}\n${result.stdout || ""}\n${result.error?.message || ""}`,
      );
    }
    packages.set(folderName, readJson(output));
  }
  return packages;
}

function newReport({ binaryPath, packageDir, repeats, smoke, tempRoot }) {
  return {
    UNVERIFIED_ASSUMPTIONS: UNVERIFIED_ASSUMPTIONS,
    status: "running",
    startedAt: new Date().toISOString(),
    completedAt: null,
    mode: smoke ? "smoke" : "full",
    repeatCount: repeats,
    expectedChannelCount: CHANNEL_SPECS.length,
    ipcSourceSurfaces: readAuxiliaryIpcSurfaces(),
    expectedOutcomesPerChannel: smoke ? null : repeats * 2,
    runtime: null,
    assumptions: UNVERIFIED_ASSUMPTIONS,
    unverifiedAssumptions: UNVERIFIED_ASSUMPTIONS,
    inputs: { binaryPath, packageDir, tempRoot },
    transport: [],
    appOriginResponses: [],
    permissions: [],
    permissionDialogIntent: null,
    rateLimits: [],
    malformedPayloads: [],
    rootPermissionTests: [],
    hostOnlyOperations: [],
    notApplicableChecks: [],
    revocations: [],
    teardownTests: [],
    hangScenarios: [],
    adminGateTests: [],
    destructiveTests: [],
    dialogScenarios: [],
    dialogIntent: null,
    concurrency: [],
    isolation: [],
    dialogActions: [],
    auxiliaryOutcomes: [],
    channels: CHANNEL_SPECS.flatMap((spec) =>
      ["webview", "iframe"].map((runtime) => ({
        channel: spec.channel,
        runtime,
        requiredPermissions: spec.requiredPermissions,
        documentedRateLimit: spec.documentedRateLimit,
        expectedResponseShape: spec.responseShape,
        outcomes: [],
        status: "not-run",
        failureRate: 0,
        latencyMs: { p50: null, p95: null, max: null },
        consoleExcerpt: [],
      })),
    ),
    differences: [],
    runtimeFailures: [],
    failures: [],
    skips: [],
    logs: {},
  };
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

function summarizeReport(report) {
  for (const row of report.channels) {
    const failures = row.outcomes.filter((outcome) => outcome.status === "fail");
    const skipped = row.outcomes.filter((outcome) => outcome.status === "skip");
    const executed = row.outcomes.length - skipped.length;
    const latencies = row.outcomes
      .filter((outcome) => outcome.status !== "skip")
      .map((outcome) => outcome.latencyMs)
      .filter(Number.isFinite);
    row.failureRate = executed ? failures.length / executed : 0;
    row.skippedCount = skipped.length;
    row.latencyMs = {
      p50: percentile(latencies, 0.5),
      p95: percentile(latencies, 0.95),
      max: latencies.length ? Math.max(...latencies) : null,
    };
    if (failures.length) row.status = "fail";
    else if (skipped.length) row.status = "skipped";
    else if (row.outcomes.length) row.status = "pass";
  }
  const byChannel = new Map();
  for (const row of report.channels) {
    const pair = byChannel.get(row.channel) || {};
    pair[row.runtime] = row;
    byChannel.set(row.channel, pair);
  }
  report.differences = [...byChannel.entries()].map(([channel, pair]) => ({
    channel,
    webview: pair.webview?.status || "not-run",
    iframe: pair.iframe?.status || "not-run",
    differs: pair.webview?.status !== pair.iframe?.status,
  }));
  report.failures = [
    ...report.channels.flatMap((row) =>
      row.outcomes
        .filter((outcome) => outcome.status === "fail")
        .map((outcome) => ({
          channel: row.channel,
          runtime: row.runtime,
          ...outcome,
          consoleExcerpt: row.consoleExcerpt.find((entry) =>
            entry.requestId === outcome.requestId) || [],
        }))),
    ...(report.runtimeFailures || []),
  ];
  report.failures.push(...(report.auxiliaryOutcomes || [])
    .filter((outcome) => outcome.status === "fail")
    .map((outcome) => ({ ...outcome })));
  if (report.fatalError) report.failures.unshift(report.fatalError);
  return report;
}

function appendSummary(report) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  const failingRows = report.channels.filter((row) => row.status === "fail");
  const runtimeFailureGroups = new Map();
  for (const failure of report.runtimeFailures || []) {
    if (!failure.channel || !failure.runtime) continue;
    const key = `${failure.channel}\0${failure.runtime}`;
    const group = runtimeFailureGroups.get(key) || {
      channel: failure.channel,
      runtime: failure.runtime,
      codes: new Set(),
      count: 0,
    };
    group.codes.add(failure.code || "UNKNOWN");
    group.count += 1;
    runtimeFailureGroups.set(key, group);
  }
  const channelFailures = new Map(failingRows.map((row) => [
    `${row.channel}\0${row.runtime}`,
    {
      channel: row.channel,
      runtime: row.runtime,
      codes: new Set(row.outcomes
        .filter((outcome) => outcome.status === "fail")
        .map((outcome) => outcome.code || "UNKNOWN")),
      failureRate: row.failureRate,
    },
  ]));
  for (const [key, group] of runtimeFailureGroups) {
    const existing = channelFailures.get(key);
    if (existing) {
      for (const code of group.codes) existing.codes.add(code);
    } else {
      channelFailures.set(key, {
        ...group,
        failureRate: 1,
      });
    }
  }
  const lines = [
    `## Nova IPC E2E (${report.mode})`,
    "",
    `Status: **${report.status}** · Channels: ${CHANNEL_SPECS.length} · Repeats: ${report.repeatCount}`,
    "",
    "| Channel | Runtime | Error code | Failure rate |",
    "|---|---|---|---:|",
  ];
  if (!channelFailures.size) {
    lines.push("| — | — | — | 0% |");
  } else {
    for (const row of channelFailures.values()) {
      lines.push(
        `| \`${row.channel}\` | ${row.runtime} | \`${[...row.codes].join(", ")}\` | ${(row.failureRate * 100).toFixed(1)}% |`,
      );
    }
  }
  const skips = report.skips || [];
  if (skips.length) {
    lines.push("", `### Explicitly skipped checks (${skips.length})`, "");
    lines.push("| Scenario | Channel | Runtime | Reason |", "|---|---|---|---|");
    for (const skip of skips) {
      lines.push(
        `| ${skip.scenario || "scenario"} | ${skip.channel || "—"} | ${skip.runtime || "—"} | ${skip.reason || "Not exercised"} |`,
      );
    }
  }
  const notApplicable = report.notApplicableChecks || [];
  if (notApplicable.length) {
    lines.push("", `### Not applicable (${notApplicable.length})`, "");
    lines.push("| Scenario | Channel | Runtime | Reason |", "|---|---|---|---|");
    for (const check of notApplicable) {
      lines.push(
        `| ${check.scenario || "scenario"} | ${check.channel || "—"} | ${check.runtime || "—"} | ${check.reason || "Not applicable"} |`,
      );
    }
  }
  fs.appendFileSync(summaryPath, `${lines.join("\n")}\n\n`);
}

function recordFailure(report, error, cdpTargets = []) {
  const failure = {
    timestamp: new Date().toISOString(),
    name: error?.name || "Error",
    message: error?.message || String(error),
    stack: error?.stack || null,
    cdpTargets,
    hostConsole: report.hostConsole?.slice(-100) || [],
    guestConsole: report.guestConsole?.slice(-100) || [],
    nwStdout: report.nwStdout?.slice(-100) || [],
    nwStderr: report.nwStderr?.slice(-100) || [],
  };
  report.fatalError = failure;
}

async function captureCdpTargets(port) {
  try {
    return (await httpJson(`http://127.0.0.1:${port}/json/list`)).map((target) => ({
      id: target.id,
      type: target.type,
      title: target.title,
      url: target.url,
    }));
  } catch (error) {
    return [{ captureError: error.message }];
  }
}

async function withDeadline(operation, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} exceeded ${timeoutMs} ms`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function guestSelector(appId, runtime) {
  assert.match(appId, /^[A-Za-z0-9._-]+$/, "Unexpected app ID characters");
  const escapedId = appId;
  return runtime === "iframe"
    ? `iframe[data-app-id="${escapedId}"][data-runtime="iframe"]`
    : `webview[data-app-id="${escapedId}"]`;
}

function guestSelectorInWindow(appId, runtime, windowId) {
  assert.match(String(windowId), /^[A-Za-z0-9._-]+$/, "Unexpected window ID characters");
  return `[data-window-id="${windowId}"] ${guestSelector(appId, runtime)}`;
}

async function installProbe(page, pkg, appId) {
  await withDeadline(async () => page.evaluate(async ({ pkgText, id }) => {
    if (typeof MyAppsManager === "undefined"
      || typeof MyAppsManager.installFromFile !== "function") {
      throw new Error("Production MyAppsManager.installFromFile is unavailable");
    }
    await MyAppsManager.installFromFile(pkgText, { force: true });
    const app = AppRegistry?.getApp?.(id);
    if (!app) throw new Error(`App Manager did not register ${id}`);
    return { id: app.id, name: app.name };
  }, { pkgText: JSON.stringify(pkg), id: appId }), 30_000, `Install ${appId}`);
}

async function launchProbe(page, appId, runtime) {
  const launch = await withDeadline(
    () => page.evaluate(async (id) => {
      if (typeof MyAppsManager === "undefined"
        || typeof MyAppsManager.launchApp !== "function") {
        throw new Error("Production MyAppsManager.launchApp is unavailable");
      }
      const launched = await MyAppsManager.launchApp(id);
      return { windowId: launched?.window?.id || launched?.window?.windowId || null };
    }, appId),
    20_000,
    `Launch ${appId}`,
  );
  assert.ok(launch.windowId, `Production launcher returned no window ID for ${appId}`);
  const selector = guestSelector(appId, runtime);
  await withDeadline(
    () => page.locator(selector).waitFor({ state: "attached", timeout: 15_000 }),
    16_000,
    `Wait for ${runtime} guest ${appId}`,
  );
  const observedRuntime = await page.locator(selector).evaluate((element) => {
    if (element.tagName.toLowerCase() === "iframe") return element.dataset.runtime;
    return "webview";
  });
  assert.equal(
    observedRuntime,
    runtime,
    `${appId} requested ${runtime} but the launcher rendered ${observedRuntime}`,
  );
  return { ...launch, selector };
}

async function launchAdditionalProbeWindow(page, appId, runtime) {
  const launched = await withDeadline(
    () => page.evaluate(async (id) => {
      const result = await MyAppsManager.launchApp(id);
      return { windowId: result?.window?.id || result?.window?.windowId || null };
    }, appId),
    20_000,
    `Launch additional ${runtime} probe window ${appId}`,
  );
  assert.ok(launched.windowId, `No additional window ID returned for ${appId}`);
  const selector = guestSelectorInWindow(appId, runtime, launched.windowId);
  await withDeadline(
    () => page.locator(selector).waitFor({ state: "attached", timeout: 15_000 }),
    16_000,
    `Wait for additional ${runtime} guest window ${launched.windowId}`,
  );
  return { ...launched, selector };
}

async function sendIpcControl(page, selector, action, testId, extra = {}) {
  const command = { marker: MARKER, kind: "ipc-control", action, testId, ...extra };
  await withDeadline(
    () => page.locator(selector).evaluate((element, payload) => {
      if (element.tagName.toLowerCase() === "iframe") {
        element.contentWindow.postMessage(payload, "*");
        return;
      }
      return new Promise((resolve, reject) => {
        if (typeof element.executeScript !== "function") {
          reject(new Error("Chromium webview.executeScript is unavailable"));
          return;
        }
        try {
          element.executeScript({
            code: `window.postMessage(${JSON.stringify(payload)}, "*")`,
            mainWorld: true,
          }, resolve);
        } catch (error) {
          reject(error);
        }
      });
    }, command),
    5000,
    `Send ${action} control message to ${testId}`,
  );
}

async function waitForIpcControlMessage(page, appId, runtime, kind, testId, timeoutMs) {
  return withDeadline(
    () => page.waitForFunction(
      ({ id, expectedRuntime, expectedKind, expectedTestId }) => {
        const host = window.__NOVA_IPC_E2E__;
        const events = expectedRuntime === "iframe"
          ? (host?.messages || []).map((entry) => entry.data)
          : (host?.guestConsole || []).map((entry) => entry.parsed);
        return events.find((entry) => entry?.marker === "__NOVA_IPC_E2E__"
          && entry.appId === id
          && entry.kind === expectedKind
          && entry.detail?.testId === expectedTestId) || false;
      },
      { id: appId, expectedRuntime: runtime, expectedKind: kind, expectedTestId: testId },
      { timeout: timeoutMs },
    ).then((handle) => handle.jsonValue()),
    timeoutMs + 500,
    `Wait for ${runtime} guest event ${kind} (${testId})`,
  );
}

async function instrumentHost(page) {
  await page.addInitScript(({ marker, transportMarker }) => {
    if (location.hostname !== "127.0.0.1") return;
    let handshakeCallStarted = false;
    window.addEventListener("message", (event) => {
      const data = event.data;
      const phase = data?.nova === "port"
        ? "host-port-message"
        : data?.__novaBridge === "__NOVA_BRIDGE__"
          && data.kind === "claim-port-ack"
          ? "claim-port-ack"
          : null;
      if (!phase) return;
      window.parent.postMessage({
        marker: transportMarker,
        kind: "handshake",
        phase,
        timestamp: new Date().toISOString(),
      }, "*");
      if (data?.nova === "port"
        && !handshakeCallStarted
        && typeof window.nova?.ipc === "function") {
        handshakeCallStarted = true;
        const requestId = `iframe-handshake-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        window.parent.postMessage({
          marker: transportMarker,
          kind: "handshake-call-start",
          phase: "during-claim-port",
          requestId,
          timestamp: new Date().toISOString(),
        }, "*");
        let call;
        try {
          call = window.nova.ipc("nova:locale:get", {});
        } catch (error) {
          call = Promise.reject(error);
        }
        Promise.resolve(call).then(
          (value) => window.parent.postMessage({
            marker: transportMarker,
            kind: "handshake-call-result",
            phase: "during-claim-port",
            requestId,
            outcome: "resolved",
            value,
            timestamp: new Date().toISOString(),
          }, "*"),
          (error) => window.parent.postMessage({
            marker: transportMarker,
            kind: "handshake-call-result",
            phase: "during-claim-port",
            requestId,
            outcome: "rejected",
            code: error?.code || error?.name || null,
            message: error?.message || String(error),
            timestamp: new Date().toISOString(),
          }, "*"),
        );
      }
    }, true);
  }, { marker: MARKER, transportMarker: TRANSPORT_MARKER });
  await page.evaluate(({ marker, transportMarker, ipcMarker }) => {
    const state = window.__NOVA_IPC_E2E__ || {
      messages: [],
      guestConsole: [],
      transport: [],
      attachedGuests: new WeakSet(),
    };
    window.__NOVA_IPC_E2E__ = state;
    window.addEventListener("message", (event) => {
      const data = event.data;
      if (data?.marker === marker) {
        state.messages.push({
          timestamp: new Date().toISOString(),
          origin: event.origin,
          sourceIsFrame: event.source !== window,
          data,
        });
      } else if (data?.marker === transportMarker) {
        const frame = [...document.querySelectorAll("iframe")]
          .find((candidate) => candidate.contentWindow === event.source);
        state.messages.push({
          timestamp: new Date().toISOString(),
          origin: event.origin,
          sourceIsFrame: true,
          data: { ...data, appId: frame?.dataset.appId || null },
        });
      }
    });
    const attach = (element) => {
      if (element.tagName !== "WEBVIEW" || state.attachedGuests.has(element)) return;
      state.attachedGuests.add(element);
      element.addEventListener("console-message", (event) => {
        const message = String(event.message || "");
        if (message.startsWith(ipcMarker)) {
          let parsed;
          try { parsed = JSON.parse(message.slice(ipcMarker.length)); } catch {}
          if (parsed) state.transport.push({
            timestamp: new Date().toISOString(),
            appId: element.dataset.appId || null,
            phase: "webview-console-message",
            ...parsed,
          });
        }
        if (!message.startsWith(marker)) return;
        let parsed;
        try { parsed = JSON.parse(message.slice(marker.length)); } catch {}
        state.guestConsole.push({
          timestamp: new Date().toISOString(),
          appId: element.dataset.appId || null,
          level: event.level ?? null,
          message,
          parsed: parsed || null,
        });
        if (parsed) state.messages.push({
          timestamp: new Date().toISOString(),
          sourceIsFrame: false,
          data: parsed,
        });
      });
    };
    document.querySelectorAll("webview").forEach(attach);
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element) {
            attach(node);
            node.querySelectorAll?.("webview").forEach(attach);
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }, {
    marker: MARKER,
    transportMarker: TRANSPORT_MARKER,
    ipcMarker: ISOLATED_IPC_MARKER,
  });
}

async function sendCommand(page, appId, runtime, command) {
  const selector = guestSelector(appId, runtime);
  const message = { marker: MARKER, kind: "run", ...command };
  if (runtime === "iframe") {
    await page.locator(selector).evaluate(
      (frame, payload) => frame.contentWindow.postMessage(payload, "*"),
      message,
    );
  } else {
    const code = `window.postMessage(${JSON.stringify(message)}, "*")`;
    await page.locator(selector).evaluate((webview, source) =>
      new Promise((resolve, reject) => {
        if (typeof webview.executeScript !== "function") {
          reject(new Error("Chromium webview.executeScript is unavailable"));
          return;
        }
        try {
          webview.executeScript({ code: source, mainWorld: true }, resolve);
        } catch (error) {
          reject(error);
        }
      }), code);
  }
}

async function waitForProbeMessage(page, appId, runtime, kind, timeoutMs) {
  const marker = MARKER;
  return withDeadline(
    () => page.waitForFunction(
      ({ id, expectedRuntime, expectedKind, markerValue }) => {
        const messages = window.__NOVA_IPC_E2E__?.messages || [];
        return messages.find((entry) => entry.data?.marker === markerValue
          && entry.data?.appId === id
          && entry.data?.runtime === expectedRuntime
          && entry.data?.kind === expectedKind) || false;
      },
      { id: appId, expectedRuntime: runtime, expectedKind: kind, markerValue: marker },
      { timeout: timeoutMs },
    ).then((handle) => handle.jsonValue()),
    timeoutMs + 500,
    `Wait for ${appId} ${runtime} message ${kind}`,
  );
}

async function waitForHangPhase(page, appId, phase, timeoutMs) {
  return withDeadline(
    () => page.waitForFunction(
      ({ id, expectedPhase, marker }) => (window.__NOVA_IPC_E2E__?.messages || [])
        .find((entry) => entry.data?.marker === marker
          && entry.data?.appId === id
          && entry.data?.kind === "hang-phase"
          && entry.data?.detail?.phase === expectedPhase) || false,
      { id: appId, expectedPhase: phase, marker: MARKER },
      { timeout: timeoutMs },
    ).then((handle) => handle.jsonValue()),
    timeoutMs + 500,
    `Wait for iframe hang phase ${phase}`,
  );
}

async function waitForIframeHandshake(page, appId, phase, timeoutMs) {
  return withDeadline(
    () => page.waitForFunction(
      ({ id, expectedPhase, marker }) => (window.__NOVA_IPC_E2E__?.messages || [])
        .find((entry) => entry.data?.marker === marker
          && entry.data?.appId === id
          && entry.data?.phase === expectedPhase) || false,
      { id: appId, expectedPhase: phase, marker: TRANSPORT_MARKER },
      { timeout: timeoutMs },
    ).then((handle) => handle.jsonValue()),
    timeoutMs + 500,
    `Wait for iframe ${appId} handshake phase ${phase}`,
  );
}

async function waitForTransportMessage(page, appId, kind, timeoutMs) {
  return withDeadline(
    () => page.waitForFunction(
      ({ id, expectedKind, marker }) => (window.__NOVA_IPC_E2E__?.messages || [])
        .find((entry) => entry.data?.marker === marker
          && entry.data?.appId === id
          && entry.data?.kind === expectedKind) || false,
      { id: appId, expectedKind: kind, marker: TRANSPORT_MARKER },
      { timeout: timeoutMs },
    ).then((handle) => handle.jsonValue()),
    timeoutMs + 500,
    `Wait for iframe ${appId} transport message ${kind}`,
  );
}

async function grantPermissionThroughUi(page, report, appId, runtime, permission) {
  const commandId = `${appId}:grant:${permission}:${crypto.randomUUID()}`;
  const requestId = `${appId}:permission:${crypto.randomUUID()}`;
  report.permissionDialogIntent = { appId, permission, action: "grant" };
  try {
    await withDeadline(
      () => sendCommand(page, appId, runtime, {
        commandId,
        cases: [{
          requestId,
          channel: "nova:request-permission",
          payload: {
            permission,
            reason: "Automated real-runtime IPC contract test in a throwaway profile.",
          },
          timeoutMs: 30_000,
        }],
      }),
      10_000,
      `Request ${permission} permission for ${appId}`,
    );
    const state = await withDeadline(
      () => page.waitForFunction(
        ({ command, marker }) => {
          const result = (window.__NOVA_IPC_E2E__?.messages || []).find((entry) => (
            entry.data?.marker === marker
            && entry.data?.kind === "results"
            && entry.data?.detail?.commandId === command
          ));
          const grantButton = [...document.querySelectorAll('button[data-action="grant"]')]
            .find((button) => button.isConnected && button.getClientRects().length);
          return result ? { result: true } : grantButton ? { prompt: true } : false;
        },
        { command: commandId, marker: MARKER },
        { timeout: 15_000 },
      ).then((handle) => handle.jsonValue()),
      15_500,
      `Wait for ${permission} permission prompt or result`,
    );
    let rootAcknowledgement = false;
    if (state.prompt) {
      const rootConfirmation = await page.evaluate(() => {
        const grant = [...document.querySelectorAll('button[data-action="grant"]')]
          .find((button) => button.isConnected && button.getClientRects().length);
        if (!grant) throw new Error("Permission grant button disappeared");
        let dialog = grant;
        while (dialog && dialog !== document.body
          && !dialog.querySelector('input[type="checkbox"]')) {
          dialog = dialog.parentElement;
        }
        const checkbox = dialog?.querySelector('input[type="checkbox"]');
        if (grant.disabled && !checkbox) {
          throw new Error("Disabled grant button has no source-confirmed acknowledgement checkbox");
        }
        if (checkbox && grant.disabled) checkbox.click();
        return {
          hasRootAcknowledgement: Boolean(checkbox),
          enabled: !grant.disabled,
        };
      });
      if (!rootConfirmation.enabled) {
        throw new Error(`Permission grant button remained disabled for ${permission}`);
      }
      rootAcknowledgement = rootConfirmation.hasRootAcknowledgement;
      await page.locator('button[data-action="grant"]').last().click();
    }
    const [result] = await waitForCommandResults(
      page,
      appId,
      runtime,
      commandId,
      30_000,
    );
    assert.equal(result?.requestId, requestId);
    assert.equal(result?.outcome, "resolved", `${permission} request did not resolve`);
    assert.equal(
      result.value?.granted,
      true,
      `Real permission prompt did not grant ${permission}: ${result.message || ""}`,
    );
    report.dialogActions.push({
      timestamp: new Date().toISOString(),
      action: "grant-permission",
      appId,
      runtime,
      permission,
      requestId,
      source: "real permission-prompt host DOM",
    });
    return {
      permission,
      appId,
      runtime,
      commandId,
      outcome: result.outcome,
      granted: result.value.granted,
      rootAcknowledgement,
      timestamp: new Date().toISOString(),
    };
  } finally {
    report.permissionDialogIntent = null;
  }
}

async function probeRootPermissionGate(page, report, { appId, runtime, repeat }) {
  const commandId = `${appId}:root-gate:${crypto.randomUUID()}`;
  const requestId = `${appId}:root-permission:${crypto.randomUUID()}`;
  report.permissionDialogIntent = {
    appId,
    permission: "system:root",
    action: "deny",
  };
  const entry = {
    appId,
    runtime,
    repeat,
    permission: "system:root",
    requestId,
    timestamp: new Date().toISOString(),
    status: "fail",
  };
  try {
    await withDeadline(
      () => sendCommand(page, appId, runtime, {
        commandId,
        cases: [{
          requestId,
          channel: "nova:request-permission",
          payload: {
            permission: "system:root",
            reason: "Verify the root-access gate in a throwaway profile.",
          },
          timeoutMs: 30_000,
        }],
      }),
      10_000,
      `Request the explicitly gated system:root permission for ${appId}`,
    );
    const state = await withDeadline(
      () => page.waitForFunction(
        ({ command, marker }) => {
          const result = (window.__NOVA_IPC_E2E__?.messages || []).find((message) =>
            message.data?.marker === marker
            && message.data?.kind === "results"
            && message.data?.detail?.commandId === command);
          const denyButton = [...document.querySelectorAll('button[data-action="deny"]')]
            .find((button) => button.isConnected && button.getClientRects().length);
          return result ? { result: true } : denyButton ? { prompt: true } : false;
        },
        { command: commandId, marker: MARKER },
        { timeout: 15_000 },
      ).then((handle) => handle.jsonValue()),
      15_500,
      "Wait for the root permission gate or its explicit consent prompt",
    );
    if (state.prompt) {
      await page.locator('button[data-action="deny"]').last().click();
      entry.dialogAction = "deny";
    } else {
      entry.dialogAction = "root-mode-gated-without-prompt";
    }
    const [result] = await waitForCommandResults(page, appId, runtime, commandId, 30_000);
    entry.actual = result;
    entry.status = result?.requestId === requestId
      && result.outcome === "resolved"
      && result.value?.granted === false
      ? "pass"
      : "fail";
    if (entry.status === "fail") {
      entry.message = "Root permission must remain denied unless an explicit root grant is made.";
    }
  } catch (error) {
    entry.message = error.message;
  } finally {
    report.permissionDialogIntent = null;
  }
  report.rootPermissionTests.push(entry);
  if (entry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "ROOT_PERMISSION_GATE_CONTRACT",
      ...entry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  }
}

async function waitForCommandResults(page, appId, runtime, commandId, timeoutMs) {
  const message = await withDeadline(
    () => page.waitForFunction(
      ({ id, expectedRuntime, command, markerValue }) => {
        const messages = window.__NOVA_IPC_E2E__?.messages || [];
        return messages.find((entry) => {
          const data = entry.data;
          return data?.marker === markerValue
            && data.appId === id
            && data.runtime === expectedRuntime
            && data.kind === "results"
            && data.detail?.commandId === command;
        }) || false;
      },
      { id: appId, expectedRuntime: runtime, command: commandId, markerValue: MARKER },
      { timeout: timeoutMs },
    ).then((handle) => handle.jsonValue()),
    timeoutMs + 500,
    `IPC command ${commandId} (${runtime})`,
  );
  return message.data.detail.results;
}

function validateSmokeResult(channel, result) {
  assert.equal(result.channel, channel);
  assert.ok(Number.isFinite(result.latencyMs) && result.latencyMs >= 0);
  assert.notEqual(result.outcome, "hung", `${channel} hung`);
  assert.equal(result.outcome, "resolved", `${channel} should resolve in smoke`);
  assert.ok(result.value && typeof result.value === "object", `${channel} returned no object`);
  for (const field of RESPONSE_SHAPES[channel] || []) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(result.value, field),
      `${channel} response is missing ${field}`,
    );
  }
}

async function startRevocationServer() {
  const seen = new Set();
  const waiters = new Map();
  const server = http.createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "*");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    const requestId = new URL(request.url, "http://127.0.0.1").pathname.slice(1);
    seen.add(requestId);
    waiters.get(requestId)?.();
    response.setHeader("Content-Type", "application/json");
    const timer = setTimeout(() => {
      if (!response.destroyed) response.end(JSON.stringify({ ok: true }));
    }, 12_000);
    response.on("close", () => clearTimeout(timer));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    urlFor(requestId) {
      return `http://127.0.0.1:${address.port}/${encodeURIComponent(requestId)}`;
    },
    waitForRequest(requestId, timeoutMs) {
      if (seen.has(requestId)) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiters.delete(requestId);
          reject(new Error(`Timed out waiting for revocation probe request ${requestId}`));
        }, timeoutMs);
        waiters.set(requestId, () => {
          clearTimeout(timer);
          waiters.delete(requestId);
          resolve();
        });
      });
    },
    close() {
      server.closeAllConnections();
      return new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    },
  };
}

async function startWebSocketProbeServer() {
  const sockets = new Set();
  const server = http.createServer();
  server.on("upgrade", (request, socket) => {
    const key = request.headers["sec-websocket-key"];
    if (typeof key !== "string") {
      socket.destroy();
      return;
    }
    const accept = createHash("sha1")
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    socket.write([
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${accept}`,
      "",
      "",
    ].join("\r\n"));
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => sockets.delete(socket));
    socket.on("data", () => {});
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    url: `ws://127.0.0.1:${address.port}/nova-ipc-e2e`,
    async close() {
      for (const socket of sockets) socket.destroy();
      server.closeAllConnections();
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    },
  };
}

const CANCELLABLE_CHANNELS = new Set([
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

function responseConformsToSpec(spec, value) {
  if (spec.channel === "nova:ipc:invoke") {
    try {
      JSON.stringify(value);
      return true;
    } catch {
      return false;
    }
  }
  if (!value || typeof value !== "object") return false;
  if (value.cancelled === true) return CANCELLABLE_CHANNELS.has(spec.channel);
  return spec.responseKeys.every((key) =>
    Object.prototype.hasOwnProperty.call(value, key));
}

function shuffle(items) {
  const values = [...items];
  for (let index = values.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [values[index], values[other]] = [values[other], values[index]];
  }
  return values;
}

async function invokeSingleChannel(page, appId, runtime, channel, payload, phase) {
  const commandId = `${appId}:${phase}:${crypto.randomUUID()}`;
  const requestId = `${commandId}:request`;
  await withDeadline(
    () => sendCommand(page, appId, runtime, {
      commandId,
      cases: [{ requestId, channel, payload, timeoutMs: DEFAULT_IPC_TIMEOUT_MS }],
    }),
    10_000,
    `Send ${phase} ${channel} to ${appId}`,
  );
  const [result] = await waitForCommandResults(
    page,
    appId,
    runtime,
    commandId,
    DEFAULT_IPC_TIMEOUT_MS * 3,
  );
  assert.equal(result?.requestId, requestId, `${phase} response requestId mismatch`);
  assert.equal(result?.channel, channel, `${phase} response channel mismatch`);
  assert.notEqual(result?.outcome, "hung", `${phase} ${channel} hung`);
  return result;
}

async function probePermissionRevocation(page, report, server, { appId, runtime, repeat }) {
  const channel = "nova:net:fetch";
  const requestId = `${appId}:revocation:${crypto.randomUUID()}`;
  const commandId = `${appId}:revocation-command:${crypto.randomUUID()}`;
  const endpointId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  try {
    await withDeadline(
      () => sendCommand(page, appId, runtime, {
        commandId,
        cases: [{
          requestId,
          channel,
          payload: { url: server.urlFor(endpointId), method: "GET" },
          timeoutMs: 25_000,
        }],
      }),
      10_000,
      `Send revocation probe ${requestId}`,
    );
    await server.waitForRequest(endpointId, 5000);
    await withDeadline(
      () => page.evaluate(async ({ id, permission }) => {
        if (typeof window.AppPermissionManager?.revokePermission !== "function") {
          throw new Error("Production AppPermissionManager.revokePermission is unavailable");
        }
        await window.AppPermissionManager.revokePermission(permission, id);
      }, { id: appId, permission: "net:internal" }),
      10_000,
      `Revoke net:internal while ${requestId} is in flight`,
    );
    const [result] = await waitForCommandResults(page, appId, runtime, commandId, 30_000);
    const passed = result?.requestId === requestId
      && result?.channel === channel
      && result?.outcome === "rejected"
      && result.code === "PERMISSION_DENIED";
    const entry = {
      appId,
      runtime,
      repeat,
      channel,
      permission: "net:internal",
      requestId,
      commandId,
      expected: { outcome: "rejected", code: "PERMISSION_DENIED" },
      actual: result || null,
      status: passed ? "pass" : "fail",
      startedAt,
      completedAt: new Date().toISOString(),
    };
    report.revocations.push(entry);
    if (!passed) {
      report.runtimeFailures.push({
        timestamp: entry.completedAt,
        code: result?.outcome === "hung" ? "IPC_TIMEOUT" : "REVOCATION_IN_FLIGHT",
        message: "An IPC call already in flight did not reject with PERMISSION_DENIED after its permission was revoked.",
        requestId,
        channel,
        runtime,
        handshakePhase: report.transport.at(-1)?.phase || "command-after-launch",
        hostConsole: report.hostConsole?.slice(-30) || [],
        guestConsole: report.guestConsole?.slice(-30) || [],
        cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
      });
    }
  } catch (error) {
    const entry = {
      appId,
      runtime,
      repeat,
      channel,
      permission: "net:internal",
      requestId,
      commandId,
      status: "fail",
      message: error.message,
      startedAt,
      completedAt: new Date().toISOString(),
    };
    report.revocations.push(entry);
    report.runtimeFailures.push({
      timestamp: entry.completedAt,
      code: "REVOCATION_SCENARIO_FAILED",
      ...entry,
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  }
}

async function probeInFlightAppTeardown(
  page,
  report,
  { appId, runtime, repeat, callerWindowId },
  teardownAction,
) {
  const testId = `${appId}:${teardownAction}-in-flight:${crypto.randomUUID()}`;
  const expectedMessage = teardownAction === "close"
    ? "An app sandbox closed before the IPC request completed"
    : "Target app did not respond before the IPC timeout";
  const entry = {
    appId,
    runtime,
    repeat,
    testId,
    channel: "nova:ipc:invoke",
    operation: `${teardownAction} provider guest while app IPC is pending`,
    expected: {
      outcome: "rejected",
      code: "REMOTE_ERROR",
      message: expectedMessage,
    },
    startedAt: new Date().toISOString(),
    status: "fail",
  };
  let providerWindowId = null;
  try {
    await page.evaluate((id) => {
      const state = window.__NOVA_IPC_E2E__;
      state.messages = state.messages.filter((message) => message.data?.appId !== id);
      state.guestConsole = state.guestConsole.filter((message) => message.appId !== id);
    }, appId);
    const provider = await launchAdditionalProbeWindow(page, appId, runtime);
    providerWindowId = provider.windowId;
    await waitForProbeMessage(page, appId, runtime, "loaded", 15_000);
    await sendIpcControl(page, provider.selector, "provide-held-endpoint", testId);
    await waitForIpcControlMessage(page, appId, runtime, "ipc-provider-ready", testId, 10_000);
    await sendIpcControl(
      page,
      guestSelectorInWindow(appId, runtime, callerWindowId),
      "invoke-held-endpoint",
      testId,
    );
    await waitForIpcControlMessage(page, appId, runtime, "ipc-call-held", testId, 10_000);
    if (teardownAction === "close") {
      await closeProbe(page, providerWindowId);
      providerWindowId = null;
    } else {
      await page.locator(provider.selector).evaluate((element) => {
        if (element.tagName.toLowerCase() === "iframe") element.contentWindow.location.reload();
        else if (typeof element.reload === "function") element.reload();
        else throw new Error("Guest reload is unavailable");
      });
    }
    const result = await waitForIpcControlMessage(
      page,
      appId,
      runtime,
      "ipc-call-result",
      testId,
      teardownAction === "reload" ? readAppIpcTimeoutMs() + 5000 : 10_000,
    );
    entry.actual = result.detail;
    entry.completedAt = result.timestamp;
    entry.status = result.detail?.outcome === "rejected"
      && result.detail?.code === "REMOTE_ERROR"
      && result.detail?.message === expectedMessage
      ? "pass"
      : "fail";
  } catch (error) {
    entry.message = error.message;
    entry.completedAt = new Date().toISOString();
  } finally {
    if (providerWindowId) {
      try { await closeProbe(page, providerWindowId); } catch (error) {
        entry.cleanupError = error.message;
      }
    }
    report.teardownTests.push(entry);
    if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: entry.completedAt || new Date().toISOString(),
        code: `IPC_${teardownAction.toUpperCase()}_IN_FLIGHT_CONTRACT`,
        ...entry,
        hostConsole: report.hostConsole.slice(-30),
        guestConsole: report.guestConsole.slice(-30),
        cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
      });
    }
  }
}

async function probeInFlightAppUninstall(page, report) {
  const callerAppId = "com.example.nova-ipc-e2e.a.iframe";
  const targetAppId = "com.example.nova-ipc-e2e.a.webview";
  const testId = `${callerAppId}:uninstall-in-flight:${crypto.randomUUID()}`;
  const entry = {
    appId: callerAppId,
    targetAppId,
    runtime: "iframe",
    targetRuntime: "webview",
    channel: "nova:ipc:invoke",
    operation: "uninstall provider app while app IPC is pending",
    expected: {
      outcome: "rejected",
      code: "REMOTE_ERROR",
      message: "An app sandbox closed before the IPC request completed",
    },
    startedAt: new Date().toISOString(),
    status: "fail",
  };
  let callerWindowId = null;
  let providerWindowId = null;
  try {
    for (const id of [callerAppId, targetAppId]) {
      await page.evaluate((appId) => {
        const state = window.__NOVA_IPC_E2E__;
        state.messages = state.messages.filter((message) => message.data?.appId !== appId);
        state.guestConsole = state.guestConsole.filter((message) => message.appId !== appId);
      }, id);
    }
    const caller = await launchProbe(page, callerAppId, "iframe");
    callerWindowId = caller.windowId;
    await waitForProbeMessage(page, callerAppId, "iframe", "loaded", 15_000);
    const provider = await launchAdditionalProbeWindow(page, targetAppId, "webview");
    providerWindowId = provider.windowId;
    await waitForProbeMessage(page, targetAppId, "webview", "loaded", 15_000);

    await sendIpcControl(page, provider.selector, "provide-held-endpoint", testId);
    await waitForIpcControlMessage(
      page,
      targetAppId,
      "webview",
      "ipc-provider-ready",
      testId,
      10_000,
    );
    await sendIpcControl(
      page,
      caller.selector,
      "invoke-held-endpoint",
      testId,
      { targetAppId },
    );
    await waitForIpcControlMessage(
      page,
      callerAppId,
      "iframe",
      "ipc-call-started",
      testId,
      5000,
    );
    await waitForIpcControlMessage(
      page,
      targetAppId,
      "webview",
      "ipc-call-held",
      testId,
      10_000,
    );
    await sendIpcControl(
      page,
      caller.selector,
      "uninstall-target",
      testId,
      { targetAppId },
    );
    const [uninstallResult, callResult] = await Promise.all([
      waitForIpcControlMessage(
        page,
        callerAppId,
        "iframe",
        "ipc-uninstall-result",
        testId,
        20_000,
      ),
      waitForIpcControlMessage(
        page,
        callerAppId,
        "iframe",
        "ipc-call-result",
        testId,
        20_000,
      ),
    ]);
    const removed = await withDeadline(
      () => page.evaluate((id) =>
        !APP_REGISTRY.some((app) => app.id === id),
      targetAppId),
      5000,
      `Verify in-flight uninstall removed ${targetAppId}`,
    );
    entry.actual = { uninstall: uninstallResult.detail, call: callResult.detail };
    entry.completedAt = callResult.timestamp;
    entry.removedFromRegistry = removed;
    entry.status = uninstallResult.detail?.outcome === "resolved"
      && uninstallResult.detail?.value?.success === true
      && uninstallResult.detail?.value?.removed === true
      && callResult.detail?.outcome === "rejected"
      && callResult.detail?.code === "REMOTE_ERROR"
      && callResult.detail?.message === entry.expected.message
      && removed
      ? "pass"
      : "fail";
    if (entry.status === "pass") providerWindowId = null;
  } catch (error) {
    entry.message = error.message;
    entry.completedAt = new Date().toISOString();
  } finally {
    if (providerWindowId) {
      try { await closeProbe(page, providerWindowId); } catch (error) {
        entry.providerCleanupError = error.message;
      }
    }
    if (callerWindowId) {
      try { await closeProbe(page, callerWindowId); } catch (error) {
        entry.callerCleanupError = error.message;
      }
    }
    report.teardownTests.push(entry);
    if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: entry.completedAt || new Date().toISOString(),
        code: "IPC_UNINSTALL_IN_FLIGHT_CONTRACT",
        ...entry,
        hostConsole: report.hostConsole.slice(-30),
        guestConsole: report.guestConsole.slice(-30),
        cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
      });
    }
  }
}

function readAppearanceSetLimit() {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const start = source.indexOf("async function handleAppearanceSet(");
  const end = source.indexOf("async function handleAppearanceSubscribe(", start);
  assert.ok(start >= 0 && end > start, "Could not locate appearance:set rate-limit source");
  const match = source.slice(start, end).match(/recentUpdates\.length\s*>=\s*(\d+)/);
  assert.ok(match, "Could not parse appearance:set rate-limit threshold");
  const limit = Number(match[1]);
  assert.ok(Number.isSafeInteger(limit) && limit > 0);
  return limit;
}

function readShareLimit() {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const start = source.indexOf("function handleShare(");
  assert.ok(start >= 0, "Could not locate nova:share handler");
  const match = source.slice(start, start + 5000).match(/recent\.length\s*>=\s*(\d+)/);
  assert.ok(match, "Could not parse nova:share rate-limit threshold");
  const limit = Number(match[1]);
  assert.ok(Number.isSafeInteger(limit) && limit > 0);
  return limit;
}

function readDefaultAppsRateLimit() {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const match = source.match(/const DEFAULT_APPS_RATE_LIMIT_MAX\s*=\s*(\d+)\s*;/);
  assert.ok(match, "Could not parse default-app rate-limit threshold");
  const limit = Number(match[1]);
  assert.ok(Number.isSafeInteger(limit) && limit >= 2);
  return limit;
}

function readAppIpcTimeoutMs() {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const match = source.match(/const APP_IPC_TIMEOUT_MS\s*=\s*([\d_]+)\s*;/);
  assert.ok(match, "Could not parse app IPC timeout");
  const timeoutMs = Number(match[1].replaceAll("_", ""));
  assert.ok(Number.isSafeInteger(timeoutMs) && timeoutMs > 0);
  return timeoutMs;
}

function readAppIpcRateLimit() {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const start = source.indexOf("function appIpcRateLimit(");
  const end = source.indexOf("\n  }", start);
  assert.ok(start >= 0 && end > start, "Could not locate app IPC rate-limit source");
  const match = source.slice(start, end).match(/recent\.length\s*>=\s*(\d+)/);
  assert.ok(match, "Could not parse app IPC rate-limit threshold");
  const limit = Number(match[1]);
  assert.ok(Number.isSafeInteger(limit) && limit > 0);
  return limit;
}

function readBadgeRateLimit() {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const match = source.match(/const BADGE_RATE_MAX\s*=\s*(\d+)\s*;/);
  assert.ok(match, "Could not parse badge rate-limit threshold");
  const limit = Number(match[1]);
  assert.ok(Number.isSafeInteger(limit) && limit > 0);
  return limit;
}

function readIpcNumericConstant(name) {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const match = source.match(new RegExp(`const ${name}\\s*=\\s*(\\d+)\\s*;`));
  assert.ok(match, `Could not parse ${name} from IPC source`);
  const value = Number(match[1]);
  assert.ok(Number.isSafeInteger(value) && value > 0);
  return value;
}

function readSourceNumericConstant(sourcePath, name) {
  const source = fs.readFileSync(sourcePath, "utf8");
  const match = source.match(new RegExp(`\\b${name}\\s*(?:=|:)\\s*([\\d\\s*]+)[,;]`));
  assert.ok(match, `Could not parse ${name} from ${path.relative(REPO_ROOT, sourcePath)}`);
  const factors = match[1].trim().split(/\s*\*\s*/).map(Number);
  assert.ok(
    factors.length > 0
      && factors.every((factor) => Number.isSafeInteger(factor) && factor > 0),
    `Invalid numeric expression for ${name}`,
  );
  const value = factors.reduce((product, factor) => product * factor, 1);
  assert.ok(Number.isSafeInteger(value) && value > 0);
  return value;
}

function readOpenUrlRateLimit() {
  const source = fs.readFileSync(IPC_SOURCE_PATH, "utf8");
  const start = source.indexOf("async function handleOpenUrl(");
  const end = source.indexOf("\n  function handleShare(", start);
  assert.ok(start >= 0 && end > start, "Could not locate open-url rate-limit source");
  const match = source.slice(start, end).match(/openTimes\.length\s*>=\s*(\d+)/);
  assert.ok(match, "Could not parse open-url rate-limit threshold");
  const limit = Number(match[1]);
  assert.ok(Number.isSafeInteger(limit) && limit > 0);
  return limit;
}

async function probeSubscriptionQuotas(page, report, { appId, runtime, repeat }) {
  const plans = [
    ["nova:appearance:subscribe", "nova:appearance:unsubscribe", {}],
    ["nova:events:subscribe", "nova:events:unsubscribe", { event: "system:volumeChanged" }],
  ];
  for (const [channel, cleanupChannel, payload] of plans) {
    const entry = {
      appId,
      runtime,
      repeat,
      channel,
      sourceLimit: 1,
      timestamp: new Date().toISOString(),
      status: "fail",
    };
    try {
      const first = await invokeSingleChannel(
        page, appId, runtime, channel, payload, "subscription-quota-first",
      );
      if (first.outcome === "rejected" && first.code === "UNAVAILABLE") {
        entry.status = "not-applicable";
        entry.reason = "The production event service is unavailable, so no subscription can consume the documented sandbox quota.";
        entry.first = first;
      } else {
        const duplicate = await invokeSingleChannel(
          page, appId, runtime, channel, payload, "subscription-quota-duplicate",
        );
        entry.first = first;
        entry.duplicate = duplicate;
        entry.status = first.outcome === "resolved"
          && duplicate.outcome === "rejected"
          && duplicate.code === "ALREADY_SUBSCRIBED"
          ? "pass"
          : "fail";
      }
    } catch (error) {
      entry.message = error.message;
    } finally {
      try {
        entry.cleanup = await invokeSingleChannel(
          page, appId, runtime, cleanupChannel, payload, "subscription-quota-cleanup",
        );
        if (entry.status === "pass"
          && (entry.cleanup.outcome !== "resolved" || entry.cleanup.value?.success !== true)) {
          entry.status = "fail";
        }
      } catch (error) {
        entry.status = "fail";
        entry.cleanupError = error.message;
      }
    }
    report.rateLimits.push(entry);
    if (entry.status === "not-applicable") {
      report.notApplicableChecks.push({
        channel,
        runtime,
        reason: entry.reason,
        timestamp: entry.timestamp,
      });
    }
    if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: new Date().toISOString(),
        code: "SUBSCRIPTION_QUOTA_CONTRACT",
        ...entry,
        hostConsole: report.hostConsole.slice(-20),
        guestConsole: report.guestConsole.slice(-20),
      });
    }
  }
}

async function probeFilesystemWatcherQuota(page, report, { appId, runtime, repeat }) {
  const limit = readSourceNumericConstant(STORAGE_SOURCE_PATH, "FS_WATCH_MAX_PER_APP");
  const path = "nova-ipc-e2e-watch-quota.txt";
  const seed = await invokeSingleChannel(
    page,
    appId,
    runtime,
    "nova:fs:write",
    { path, content: "watch quota probe\n", mimeType: "text/plain" },
    "fs-watch-quota-seed",
  );
  const entry = {
    appId,
    runtime,
    repeat,
    channel: "nova:fs:watch",
    sourceLimit: limit,
    path,
    attempts: [],
    status: "fail",
    timestamp: new Date().toISOString(),
  };
  const watcherIds = [];
  try {
    assert.equal(seed.outcome, "resolved", "Could not create the app-owned watch target");
    const priorWatch = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:fs:unwatch",
      { watcherId: "w_nova_ipc_e2e" },
      "fs-watch-quota-clear-spec-watcher",
    );
    assert.equal(priorWatch.outcome, "resolved");
    const commandId = `${appId}:fs-watch-quota:${randomUUID()}`;
    const cases = Array.from({ length: limit + 1 }, (_, index) => {
      const watcherId = `w_nova_quota_${randomUUID().replaceAll("-", "").slice(0, 10)}_${index}`;
      watcherIds.push(watcherId);
      return {
        requestId: `${commandId}:${index}`,
        channel: "nova:fs:watch",
        payload: { path, watcherId },
        timeoutMs: DEFAULT_IPC_TIMEOUT_MS,
      };
    });
    await sendCommand(page, appId, runtime, { commandId, cases });
    const results = await waitForCommandResults(
      page,
      appId,
      runtime,
      commandId,
      DEFAULT_IPC_TIMEOUT_MS * 3,
    );
    const byRequestId = new Map(results.map((result) => [result.requestId, result]));
    entry.attempts = cases.map((testCase, index) => {
      const result = byRequestId.get(testCase.requestId);
      const shouldLimit = index === limit;
      const passed = shouldLimit
        ? result?.outcome === "rejected" && result.code === "RATE_LIMITED"
        : result?.outcome === "resolved"
          && result.value?.success === true
          && result.value?.watcherId === watcherIds[index];
      return {
        attempt: index + 1,
        requestId: testCase.requestId,
        expected: shouldLimit ? "RATE_LIMITED" : "resolved watcher registration",
        actual: result?.outcome === "rejected" ? result.code : result?.outcome || "missing",
        status: passed ? "pass" : "fail",
      };
    });
    entry.status = entry.attempts.length === limit + 1
      && entry.attempts.every((attempt) => attempt.status === "pass")
      ? "pass"
      : "fail";
  } catch (error) {
    entry.message = error.message;
  } finally {
    for (const watcherId of watcherIds) {
      const cleanup = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:fs:unwatch",
        { watcherId },
        "fs-watch-quota-cleanup",
      );
      if (cleanup.outcome !== "resolved") {
        entry.cleanupError = cleanup.message || cleanup.code || cleanup.outcome;
        entry.status = "fail";
      }
    }
  }
  report.rateLimits.push(entry);
  if (entry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: entry.timestamp,
      code: "FILESYSTEM_WATCHER_QUOTA_CONTRACT",
      ...entry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
    });
  }
}

async function probeRegistryQuotas(page, report, { appId, runtime, repeat }) {
  const maxBytes = readSourceNumericConstant(REGISTRY_PATHS_SOURCE_PATH, "MAX_VALUE_BYTES");
  const maxDepth = readSourceNumericConstant(REGISTRY_PATHS_SOURCE_PATH, "MAX_DEPTH");
  const path = `HKNU/software/${appId}/ipc-e2e-${randomUUID()}`;
  const overDepthPath = `HKNU/${Array.from({ length: maxDepth + 1 }, (_, index) => `d${index}`).join("/")}`;
  const value = "x".repeat(maxBytes + 1);
  const oversized = await invokeSingleChannel(
    page,
    appId,
    runtime,
    "nova:reg:set",
    { path, value, type: "REG_SZ" },
    "registry-value-quota",
  );
  const deep = await invokeSingleChannel(
    page,
    appId,
    runtime,
    "nova:reg:set",
    { path: overDepthPath, value: "depth probe", type: "REG_SZ" },
    "registry-depth-quota",
  );
  const entry = {
    appId,
    runtime,
    repeat,
    channel: "nova:reg:set",
    sourceLimits: { maxValueBytes: maxBytes, maxPathDepth: maxDepth },
    oversizedValue: {
      expected: { outcome: "rejected", code: "QUOTA_EXCEEDED" },
      actual: oversized,
      status: oversized.outcome === "rejected" && oversized.code === "QUOTA_EXCEEDED"
        ? "pass" : "fail",
    },
    pathDepth: {
      expected: { outcome: "rejected", code: "INVALID_ARGS" },
      actual: deep,
      status: deep.outcome === "rejected" && deep.code === "INVALID_ARGS"
        ? "pass" : "fail",
    },
    status: oversized.outcome === "rejected" && oversized.code === "QUOTA_EXCEEDED"
      && deep.outcome === "rejected" && deep.code === "INVALID_ARGS"
      ? "pass" : "fail",
    timestamp: new Date().toISOString(),
  };
  if (oversized.outcome === "resolved") {
    const cleanup = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:reg:delete",
      { path },
      "registry-quota-cleanup",
    );
    entry.cleanup = cleanup;
    if (cleanup.outcome !== "resolved" || cleanup.value?.success !== true) {
      entry.status = "fail";
    }
  }
  report.rateLimits.push(entry);
  if (entry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: entry.timestamp,
      code: "REGISTRY_QUOTA_CONTRACT",
      ...entry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
    });
  }
}

async function probeWebSocketQuotas(page, report, { appId, runtime, repeat }, server) {
  const maxConnections = readSourceNumericConstant(
    NETWORK_SOURCE_PATH,
    "APP_WEBSOCKET_MAX_PER_APP",
  );
  const maxSends = readSourceNumericConstant(
    NETWORK_SOURCE_PATH,
    "APP_WEBSOCKET_MAX_SENDS_PER_SECOND",
  );
  const entry = {
    appId,
    runtime,
    repeat,
    channel: "nova:net:websocket",
    sourceLimits: { maxConnections, maxSendsPerSecond: maxSends },
    connections: [],
    sends: [],
    status: "fail",
    timestamp: new Date().toISOString(),
  };
  const wsIds = [];
  try {
    for (let index = 1; index <= maxConnections; index += 1) {
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:net:websocket",
        { url: server.url },
        `websocket-quota-open-${index}`,
      );
      if (result.outcome === "resolved" && result.value?.success === true
        && typeof result.value.wsId === "string") {
        wsIds.push(result.value.wsId);
      }
      entry.connections.push({
        attempt: index,
        expected: "resolved open connection",
        actual: result.outcome === "rejected" ? result.code : result,
        status: result.outcome === "resolved"
          && result.value?.success === true
          && typeof result.value.wsId === "string"
          ? "pass" : "fail",
      });
    }
    const overLimit = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:net:websocket",
      { url: server.url },
      "websocket-quota-over-limit",
    );
    entry.connections.push({
      attempt: maxConnections + 1,
      expected: { outcome: "rejected", code: "RESOURCE_LIMIT" },
      actual: overLimit,
      status: overLimit.outcome === "rejected" && overLimit.code === "RESOURCE_LIMIT"
        ? "pass" : "fail",
    });

    if (wsIds.length) {
      const commandId = `${appId}:websocket-send-quota:${randomUUID()}`;
      const cases = Array.from({ length: maxSends + 1 }, (_, index) => ({
        requestId: `${commandId}:${index}`,
        channel: "nova:net:ws:send",
        payload: { wsId: wsIds[0], data: `quota-probe-${index}` },
        timeoutMs: DEFAULT_IPC_TIMEOUT_MS,
        concurrent: true,
      }));
      await sendCommand(page, appId, runtime, { commandId, cases });
      const results = await waitForCommandResults(
        page,
        appId,
        runtime,
        commandId,
        DEFAULT_IPC_TIMEOUT_MS * 3,
      );
      const byRequestId = new Map(results.map((result) => [result.requestId, result]));
      entry.sends = cases.map((testCase, index) => {
        const result = byRequestId.get(testCase.requestId);
        const limited = index === maxSends;
        const passed = limited
          ? result?.outcome === "rejected" && result.code === "RATE_LIMITED"
          : result?.outcome === "resolved" && result.value?.success === true;
        return {
          attempt: index + 1,
          requestId: testCase.requestId,
          expected: limited ? "RATE_LIMITED" : "resolved {success:true}",
          actual: result?.outcome === "rejected" ? result.code : result?.outcome || "missing",
          status: passed ? "pass" : "fail",
        };
      });
    }
    entry.status = wsIds.length === maxConnections
      && entry.connections.every((attempt) => attempt.status === "pass")
      && entry.sends.length === maxSends + 1
      && entry.sends.every((attempt) => attempt.status === "pass")
      ? "pass"
      : "fail";
  } catch (error) {
    entry.message = error.message;
  } finally {
    for (const wsId of wsIds) {
      const closed = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:net:ws:close",
        { wsId },
        "websocket-quota-cleanup",
      );
      if (closed.outcome !== "resolved" || closed.value?.success !== true) {
        entry.cleanupError = closed.message || closed.code || closed.outcome;
        entry.status = "fail";
      }
    }
  }
  report.rateLimits.push(entry);
  if (entry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: entry.timestamp,
      code: "WEBSOCKET_QUOTA_CONTRACT",
      ...entry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
    });
  }
}

async function probePermissionPromptRateLimit(page, report, { appId, runtime, repeat }) {
  const permission = "clipboard:read";
  const promptActionsBefore = report.dialogActions.filter((entry) =>
    entry.action === "deny-permission").length;
  const attempts = [];
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const result = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:request-permission",
      {
        permission,
        reason: "Verify the production permission-prompt burst limit.",
        permanent: false,
      },
      `permission-prompt-rate-${attempt}`,
    );
    attempts.push({
      attempt,
      requestId: result.requestId,
      expected: { outcome: "resolved", granted: false },
      actual: result,
      status: result.outcome === "resolved" && result.value?.granted === false
        ? "pass" : "fail",
      promptDenyCount: report.dialogActions.filter((entry) =>
        entry.action === "deny-permission").length - promptActionsBefore,
    });
  }
  const limited = await invokeSingleChannel(
    page,
    appId,
    runtime,
    "nova:permission-rate-limited",
    { permission },
    "permission-prompt-rate-status",
  );
  const deniedPromptCount = report.dialogActions.filter((entry) =>
    entry.action === "deny-permission").length - promptActionsBefore;
  const entry = {
    appId,
    runtime,
    repeat,
    channel: "nova:request-permission",
    relatedStatusChannel: "nova:permission-rate-limited",
    sourceLimit: 3,
    attempts,
    deniedPromptCount,
    status: attempts.every((attempt) => attempt.status === "pass")
      && attempts.slice(0, 3).every((attempt) => attempt.promptDenyCount === attempt.attempt)
      && attempts[3].promptDenyCount === 3
      && limited.outcome === "resolved"
      && limited.value?.limited === true
      && Number.isFinite(limited.value?.retryAfterMs)
      && limited.value.retryAfterMs > 0
      ? "pass"
      : "fail",
    statusResult: limited,
    timestamp: new Date().toISOString(),
  };
  report.rateLimits.push(entry);
  if (entry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: entry.timestamp,
      code: "PERMISSION_PROMPT_RATE_LIMIT_CONTRACT",
      ...entry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
    });
  }
}

async function probeAlarmAndSecretQuotas(page, report, { appId, runtime, repeat }) {
  const alarmLimit = readIpcNumericConstant("ALARMS_MAX_PER_APP");
  const alarmNames = [];
  const alarmEntry = {
    appId, runtime, repeat, channel: "nova:alarms:create",
    sourceLimit: alarmLimit, status: "fail", timestamp: new Date().toISOString(),
  };
  try {
    const current = await invokeSingleChannel(
      page, appId, runtime, "nova:alarms:getAll", {}, "alarm-quota-baseline",
    );
    assert.equal(current.outcome, "resolved", "Could not read the app alarm quota baseline");
    const baseline = current.value?.alarms;
    assert.ok(Array.isArray(baseline), "Alarm baseline did not return an alarms array");
    assert.ok(baseline.length <= alarmLimit, "App already exceeds the documented alarm cap");
    alarmEntry.baselineCount = baseline.length;
    for (let index = 0; index < alarmLimit - baseline.length; index += 1) {
      const name = `e2e-${crypto.randomUUID().slice(0, 8)}-${index}`;
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:alarms:create",
        { name, when: Date.now() + 60 * 60 * 1000 },
        `alarm-quota-${index + 1}`,
      );
      alarmNames.push(name);
      if (result.outcome !== "resolved" || result.value?.success !== true) {
        throw new Error(`Alarm ${index + 1} failed before the cap: ${result.code || result.outcome}`);
      }
    }
    const limited = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:alarms:create",
      { name: `e2e-over-${crypto.randomUUID().slice(0, 8)}`, when: Date.now() + 60 * 60 * 1000 },
      "alarm-quota-over-limit",
    );
    alarmEntry.limitResult = limited;
    alarmEntry.status = limited.outcome === "rejected" && limited.code === "RATE_LIMITED"
      ? "pass"
      : "fail";
  } catch (error) {
    alarmEntry.message = error.message;
  } finally {
    alarmEntry.cleanup = [];
    for (const name of alarmNames) {
      try {
        const result = await invokeSingleChannel(
          page, appId, runtime, "nova:alarms:clear", { name }, "alarm-quota-cleanup",
        );
        alarmEntry.cleanup.push(result);
        if (result.outcome !== "resolved" || result.value?.success !== true) {
          alarmEntry.status = "fail";
        }
      } catch (error) {
        alarmEntry.status = "fail";
        alarmEntry.cleanup.push({ outcome: "rejected", message: error.message });
      }
    }
  }
  report.rateLimits.push(alarmEntry);
  if (alarmEntry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "ALARM_QUOTA_CONTRACT",
      ...alarmEntry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
    });
  }

  const secretsSource = fs.readFileSync(
    path.join(NBOSP_DIR, "js", "libraries", "os.app-secrets", "app-secrets.js"),
    "utf8",
  );
  const secretLimitMatch = secretsSource.match(/const MAX_PER_APP\s*=\s*(\d+)\s*;/);
  assert.ok(secretLimitMatch, "Could not parse AppSecrets per-app quota");
  const secretLimit = Number(secretLimitMatch[1]);
  const secretKeys = [];
  const secretEntry = {
    appId, runtime, repeat, channel: "nova:secrets:set",
    sourceLimit: secretLimit, status: "fail", timestamp: new Date().toISOString(),
  };
  try {
    const current = await invokeSingleChannel(
      page, appId, runtime, "nova:secrets:keys", {}, "secret-quota-baseline",
    );
    assert.equal(current.outcome, "resolved", "Could not read the app secret quota baseline");
    const baseline = current.value?.keys;
    assert.ok(Array.isArray(baseline), "Secret baseline did not return a keys array");
    assert.ok(baseline.length <= secretLimit, "App already exceeds the documented secret cap");
    secretEntry.baselineCount = baseline.length;
    for (let index = 0; index < secretLimit - baseline.length; index += 1) {
      const key = `e2e-${crypto.randomUUID().slice(0, 8)}-${index}`;
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:secrets:set",
        { key, value: "temporary quota probe" },
        `secret-quota-${index + 1}`,
      );
      secretKeys.push(key);
      if (result.outcome !== "resolved" || result.value?.success !== true) {
        throw new Error(`Secret ${index + 1} failed before the cap: ${result.code || result.outcome}`);
      }
    }
    const limited = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:secrets:set",
      { key: `e2e-over-${crypto.randomUUID()}`, value: "temporary quota probe" },
      "secret-quota-over-limit",
    );
    secretEntry.limitResult = limited;
    secretEntry.status = limited.outcome === "rejected" && limited.code === "RATE_LIMITED"
      ? "pass"
      : "fail";
  } catch (error) {
    secretEntry.message = error.message;
  } finally {
    secretEntry.cleanup = [];
    for (const key of secretKeys) {
      try {
        const result = await invokeSingleChannel(
          page, appId, runtime, "nova:secrets:delete", { key }, "secret-quota-cleanup",
        );
        secretEntry.cleanup.push(result);
        if (result.outcome !== "resolved" || result.value?.success !== true) {
          secretEntry.status = "fail";
        }
      } catch (error) {
        secretEntry.status = "fail";
        secretEntry.cleanup.push({ outcome: "rejected", message: error.message });
      }
    }
  }
  report.rateLimits.push(secretEntry);
  if (secretEntry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "SECRET_QUOTA_CONTRACT",
      ...secretEntry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
    });
  }
}

async function probeNotificationRateLimits(page, report, { appId, runtime, repeat }) {
  const newPostLimit = readIpcNumericConstant("NOTIF_RATE_LIMIT_MAX");
  const updateLimit = readIpcNumericConstant("NOTIF_UPDATE_RATE_LIMIT_MAX");
  const existingShow = report.channels.find((row) =>
    row.channel === "nova:notifications:show" && row.runtime === runtime)
    ?.outcomes.some((outcome) => outcome.repeat === repeat
      && outcome.role === "a"
      && outcome.outcome === "resolved") ? 1 : 0;
  const existingNewPost = report.channels.find((row) =>
    row.channel === "nova:notifications:post" && row.runtime === runtime)
    ?.outcomes.some((outcome) => outcome.repeat === repeat
      && outcome.role === "a"
      && outcome.outcome === "resolved") ? 1 : 0;
  const channelId = "nova-ipc-e2e";
  const statusFor = (results) => results.every((attempt) => attempt.status === "pass")
    ? "pass" : "fail";
  const runThreshold = async ({ channel, limit, priorCalls, payloadFor, expectedSuccess }) => {
    const attempts = [];
    for (let attempt = priorCalls + 1; attempt <= limit + 1; attempt += 1) {
      const limited = attempt === limit + 1;
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        channel,
        payloadFor(attempt),
        `notification-rate-${channel}-${attempt}`,
      );
      const passed = limited
        ? result.outcome === "rejected" && result.code === "RATE_LIMITED"
        : result.outcome === "resolved" && expectedSuccess(result.value);
      attempts.push({
        attempt,
        requestId: result.requestId,
        expected: limited ? "RATE_LIMITED" : "resolved notification",
        actual: result.outcome === "rejected" ? result.code : result.outcome,
        status: passed ? "pass" : "fail",
        latencyMs: result.latencyMs,
      });
      if (result.outcome === "rejected" && result.code === "UNAVAILABLE") {
        return { status: "not-applicable", attempts, reason: "The production notification host service is unavailable in this runtime." };
      }
    }
    return { status: statusFor(attempts), attempts };
  };
  const show = await runThreshold({
    channel: "nova:notifications:show",
    limit: newPostLimit,
    priorCalls: existingShow,
    payloadFor: (attempt) => ({
      title: `IPC E2E notification ${attempt}`,
      body: "Temporary rate-limit probe",
      type: "info",
    }),
    expectedSuccess: (value) => value?.success === true,
  });
  report.rateLimits.push({
    appId, runtime, repeat, channel: "nova:notifications:show",
    sourceLimit: newPostLimit, priorCalls: existingShow, ...show,
    timestamp: new Date().toISOString(),
  });

  const newPosts = await runThreshold({
    channel: "nova:notifications:post",
    limit: newPostLimit,
    priorCalls: existingNewPost,
    payloadFor: (attempt) => ({
      channelId,
      tag: `nova-ipc-e2e-new-${attempt}`,
      title: `IPC E2E post ${attempt}`,
      body: "Temporary rate-limit probe",
    }),
    expectedSuccess: (value) => value?.success === true,
  });
  report.rateLimits.push({
    appId, runtime, repeat, channel: "nova:notifications:post:new",
    sourceLimit: newPostLimit, priorCalls: existingNewPost, ...newPosts,
    timestamp: new Date().toISOString(),
  });

  const updates = await runThreshold({
    channel: "nova:notifications:post",
    limit: updateLimit,
    priorCalls: 0,
    payloadFor: (attempt) => ({
      channelId,
      tag: "nova-ipc-e2e",
      title: `IPC E2E update ${attempt}`,
      body: "Temporary update quota probe",
    }),
    expectedSuccess: (value) => value?.success === true,
  });
  report.rateLimits.push({
    appId, runtime, repeat, channel: "nova:notifications:post:update",
    sourceLimit: updateLimit, priorCalls: 0, ...updates,
    timestamp: new Date().toISOString(),
  });
  try {
    await invokeSingleChannel(
      page, appId, runtime, "nova:notifications:clear", {}, "notification-rate-cleanup",
    );
  } catch (error) {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "NOTIFICATION_RATE_CLEANUP",
      appId,
      runtime,
      message: error.message,
    });
  }
  for (const entry of report.rateLimits.filter((candidate) =>
    candidate.appId === appId
    && candidate.runtime === runtime
    && candidate.repeat === repeat
    && [
      "nova:notifications:show",
      "nova:notifications:post:new",
      "nova:notifications:post:update",
    ].includes(candidate.channel))) {
    if (entry.status === "not-applicable") {
      report.notApplicableChecks.push({
        channel: entry.channel,
        runtime,
        reason: entry.reason,
        timestamp: entry.timestamp,
      });
    } else if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: entry.timestamp,
        code: "NOTIFICATION_RATE_LIMIT_CONTRACT",
        ...entry,
        hostConsole: report.hostConsole.slice(-20),
        guestConsole: report.guestConsole.slice(-20),
      });
    }
  }
}

async function probeNotificationChannelQuota(page, report, { appId, runtime, repeat }) {
  const limit = readIpcNumericConstant("NOTIF_CHANNEL_LIMIT");
  const baseline = await withDeadline(
    () => page.evaluate((id) => {
      if (typeof Notify?.listChannels !== "function") {
        throw new Error("Production notification channel registry is unavailable");
      }
      return Notify.listChannels(id).length;
    }, appId),
    5000,
    "Read production notification channel quota baseline",
  );
  assert.ok(baseline <= limit, `App already exceeds the ${limit}-channel quota`);
  const attempts = [];
  for (let index = 0; index <= limit - baseline; index += 1) {
    const shouldLimit = index === limit - baseline;
    const id = `e2e-limit-${runtime}-${index}-${crypto.randomUUID().slice(0, 6)}`;
    const result = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:notifications:createChannel",
      { id, name: `E2E channel ${index}`, importance: "low" },
      `notification-channel-quota-${index + 1}`,
    );
    const expectedCode = shouldLimit ? "LIMIT_REACHED" : null;
    const passed = shouldLimit
      ? result.outcome === "rejected" && result.code === expectedCode
      : result.outcome === "resolved" && result.value?.success === true;
    attempts.push({
      attempt: index + 1,
      requestId: result.requestId,
      expected: expectedCode || "resolved channel creation",
      actual: result.outcome === "rejected" ? result.code : result.outcome,
      status: passed ? "pass" : "fail",
      latencyMs: result.latencyMs,
    });
  }
  const entry = {
    appId,
    runtime,
    repeat,
    channel: "nova:notifications:createChannel",
    sourceLimit: limit,
    baselineCount: baseline,
    attempts,
    status: attempts.every((attempt) => attempt.status === "pass") ? "pass" : "fail",
    timestamp: new Date().toISOString(),
    cleanup: "Channels have no app-facing delete operation; their scope is the sacrificial profile and app.",
  };
  report.rateLimits.push(entry);
  if (entry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: entry.timestamp,
      code: "NOTIFICATION_CHANNEL_QUOTA",
      ...entry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
    });
  }
}

async function probeOpenAndLaunchRateLimits(page, report, { appId, runtime, repeat }) {
  const plans = [
    {
      channel: "nova:open-url",
      limit: readOpenUrlRateLimit(),
      payload: { url: "http://127.0.0.1:1/nova-ipc-e2e-rate-limit" },
    },
    {
      channel: "nova:app:launch",
      limit: readIpcNumericConstant("LAUNCH_RATE_LIMIT_MAX"),
      payload: { appId: "com.nbosp.settings" },
    },
  ];
  for (const plan of plans) {
    const row = report.channels.find((candidate) =>
      candidate.channel === plan.channel && candidate.runtime === runtime);
    const priorCalls = row?.outcomes.filter((outcome) => outcome.role === "a"
      && outcome.repeat === repeat
      && (outcome.outcome === "resolved"
        || (plan.channel === "nova:open-url"
          && ["UNAVAILABLE", "ERROR"].includes(outcome.code)))).length || 0;
    assert.ok(priorCalls < plan.limit, `${plan.channel} reached its rate limit before the dedicated boundary probe`);
    const attempts = [];
    for (let attempt = priorCalls + 1; attempt <= plan.limit + 1; attempt += 1) {
      const shouldLimit = attempt === plan.limit + 1;
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        plan.channel,
        plan.payload,
        `documented-rate-limit-${attempt}`,
      );
      if (result.outcome === "resolved" && typeof result.value?.windowId === "string") {
        await closeProbe(page, result.value.windowId);
      }
      const passed = shouldLimit
        ? result.outcome === "rejected" && result.code === "RATE_LIMITED"
        : result.outcome === "resolved"
          && responseConformsToSpec(
            CHANNEL_SPECS.find((spec) => spec.channel === plan.channel),
            result.value,
          );
      attempts.push({
        attempt,
        requestId: result.requestId,
        expected: shouldLimit ? "RATE_LIMITED" : "resolved documented response",
        actual: result.outcome === "rejected" ? result.code : result.outcome,
        status: passed ? "pass" : "fail",
        latencyMs: result.latencyMs,
      });
    }
    const entry = {
      appId,
      runtime,
      repeat,
      channel: plan.channel,
      sourceLimit: plan.limit,
      priorCalls,
      attempts,
      status: attempts.every((attempt) => attempt.status === "pass") ? "pass" : "fail",
      timestamp: new Date().toISOString(),
    };
    report.rateLimits.push(entry);
    if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: entry.timestamp,
        code: "OPEN_OR_LAUNCH_RATE_LIMIT_CONTRACT",
        ...entry,
        hostConsole: report.hostConsole.slice(-20),
        guestConsole: report.guestConsole.slice(-20),
        cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
      });
    }
  }
}

async function probeAppearanceRateLimit(page, report, { appId, runtime, repeat }) {
  const limit = readAppearanceSetLimit();
  const channel = "nova:appearance:set";
  const spec = CHANNEL_SPECS.find((entry) => entry.channel === channel);
  const priorCalls = report.channels.find((row) =>
    row.channel === channel && row.runtime === runtime)
    ?.outcomes.filter((outcome) => outcome.role === "a"
      && outcome.outcome === "resolved").length || 0;
  assert.ok(priorCalls < limit, `${channel} reached its rate limit before the dedicated boundary probe`);
  const results = [];
  for (let attempt = 1; attempt <= limit - priorCalls + 1; attempt += 1) {
    const result = await invokeSingleChannel(
      page,
      appId,
      runtime,
      channel,
      buildChannelPayload(channel, { appId, role: "a", repeat }),
      `rate-limit-${attempt}`,
    );
    const expected = attempt === limit - priorCalls + 1 ? "RATE_LIMITED" : "resolved";
    const actual = result.outcome === "rejected" ? result.code : result.outcome;
    const conforms = attempt === limit - priorCalls + 1
      ? result.outcome === "rejected" && result.code === expected
      : result.outcome === "resolved" && responseConformsToSpec(spec, result.value);
    results.push({
      attempt,
      requestId: result.requestId,
      expected,
      actual,
      status: conforms ? "pass" : "fail",
      latencyMs: result.latencyMs,
    });
  }
  const failures = results.filter((result) => result.status === "fail");
  report.rateLimits.push({
    appId,
    runtime,
    channel,
    sourceLimit: limit,
    baselineRequests: priorCalls,
    attempts: results,
    status: failures.length ? "fail" : "pass",
    timestamp: new Date().toISOString(),
  });
  if (failures.length) {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "RATE_LIMIT_CONTRACT",
      appId,
      runtime,
      channel,
      failures,
    });
  }
}

async function probeBadgeRateLimit(page, report, { appId, runtime, repeat }) {
  const limit = readBadgeRateLimit();
  const priorCalls = 2;
  const attempts = [];
  for (let attempt = 1; attempt <= limit - priorCalls + 1; attempt += 1) {
    const result = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:badge:set",
      { text: "E2E" },
      `badge-rate-limit-${attempt}`,
    );
    const expectedLimited = attempt === limit - priorCalls + 1;
    const passed = expectedLimited
      ? result.outcome === "rejected" && result.code === "RATE_LIMITED"
      : result.outcome === "resolved" && result.value?.success === true;
    attempts.push({
      attempt,
      requestId: result.requestId,
      expected: expectedLimited ? "RATE_LIMITED" : "resolved {success:true}",
      actual: result.outcome === "rejected" ? result.code : result.outcome,
      status: passed ? "pass" : "fail",
      latencyMs: result.latencyMs,
    });
  }
  const clearResult = await invokeSingleChannel(
    page,
    appId,
    runtime,
    "nova:badge:clear",
    {},
    "badge-rate-limit-cleanup",
  );
  const entry = {
    appId,
    runtime,
    repeat,
    channel: "nova:badge:set",
    sourceLimit: limit,
    priorCalls,
    attempts,
    cleanup: clearResult,
    status: attempts.every((attempt) => attempt.status === "pass")
      && clearResult.outcome === "resolved"
      && clearResult.value?.success === true
      ? "pass"
      : "fail",
    timestamp: new Date().toISOString(),
  };
  report.rateLimits.push(entry);
  if (entry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: entry.timestamp,
      code: "BADGE_RATE_LIMIT_CONTRACT",
      ...entry,
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  }
}

async function probeAppIpcRateLimits(page, report, { appId, runtime, repeat }) {
  const limit = readAppIpcRateLimit();
  const plans = [
    {
      channel: "nova:ipc:invoke",
      payload: {
        targetAppId: "com.example.nova-ipc-e2e-rate-limit-missing",
        endpoint: "service:nova-ipc-e2e",
        data: { probe: true },
      },
      baselineCodes: new Set(["NOT_FOUND", "UNAVAILABLE"]),
      priorCalls: runtime === "iframe" ? 4 : 3,
    },
    {
      channel: "nova:ipc:broadcast",
      payload: { action: "nova-ipc-e2e:rate-limit", data: { probe: true } },
      baselineCodes: new Set(),
      priorCalls: runtime === "iframe" ? 1 : 0,
    },
  ];
  for (const plan of plans) {
    const attempts = [];
    for (let attempt = 1; attempt <= limit + 1; attempt += 1) {
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        plan.channel,
        plan.payload,
        `app-ipc-rate-limit-${attempt}`,
      );
      const limited = result.outcome === "rejected" && result.code === "RATE_LIMITED";
      const expectedBaseline = plan.channel === "nova:ipc:invoke"
        ? result.outcome === "rejected" && plan.baselineCodes.has(result.code)
        : result.outcome === "resolved" && result.value?.delivered === 0;
      attempts.push({
        attempt,
        requestId: result.requestId,
        expected: limited ? "RATE_LIMITED" : "source-defined missing-endpoint/no-subscriber result",
        actual: result.outcome === "rejected" ? result.code : result.outcome,
        status: limited || expectedBaseline ? "pass" : "fail",
        latencyMs: result.latencyMs,
      });
      if (limited) break;
    }
    const rateLimitEntry = {
      appId,
      runtime,
      repeat,
      channel: plan.channel,
      sourceLimit: limit,
      attempts,
      expectedBaselineAttempts: Math.max(0, limit - plan.priorCalls),
      observedBaselineAttempts: attempts.length - 1,
      status: attempts.at(-1)?.actual === "RATE_LIMITED"
        && attempts.length - 1 === Math.max(0, limit - plan.priorCalls)
        && attempts.every((attempt) => attempt.status === "pass")
        ? "pass"
        : "fail",
      timestamp: new Date().toISOString(),
    };
    report.rateLimits.push(rateLimitEntry);
    if (rateLimitEntry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: rateLimitEntry.timestamp,
        code: "APP_IPC_RATE_LIMIT_CONTRACT",
        ...rateLimitEntry,
        hostConsole: report.hostConsole.slice(-20),
        guestConsole: report.guestConsole.slice(-20),
        cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
      });
    }
  }
}

async function probeMalformedPayloadContracts(page, report, { appId, runtime, role, repeat }) {
  const cases = [
    { channel: "nova:appearance:set", payload: { appearance: { unknownPreference: true } }, code: "INVALID_ARGS" },
    { channel: "nova:fs:write", payload: { path: "nova-ipc-e2e-malformed.txt" }, code: "INVALID_ARGS" },
    { channel: "nova:fs:mkdir", payload: { path: "/data", name: "" }, code: "INVALID_ARGS" },
    { channel: "nova:fs:rename", payload: { path: "/data/nova-ipc-e2e-missing.txt", name: "" }, code: "INVALID_ARGS" },
    { channel: "nova:media:query", payload: { type: "not-a-media-type" }, code: "INVALID_ARGS" },
    { channel: "nova:files:open", payload: { accept: [".txt", 7] }, code: "INVALID_ARGS" },
    { channel: "nova:files:save", payload: null, code: "INVALID_ARGS" },
    { channel: "nova:files:save", payload: { content: "x".repeat(10_000_001) }, code: "INVALID_ARGS" },
    { channel: "nova:dialog:open", payload: { accept: [".txt", {}] }, code: "INVALID_ARGS" },
    { channel: "nova:sysdialog:open", payload: { accept: [".txt", false] }, code: "INVALID_ARGS" },
    { channel: "nova:sysdialog:save", payload: { accept: [null] }, code: "INVALID_ARGS" },
    { channel: "nova:reg:import", payload: { path: "", data: {} }, code: "INVALID_ARGS" },
    { channel: "nova:vpn:register", payload: { config: 7 }, code: "INVALID_ARGS" },
    { channel: "nova:app:install", payload: { package: null }, code: "INVALID_ARGS" },
    { channel: "nova:app:uninstall", payload: {}, code: "INVALID_ARGS" },
    { channel: "nova:app:requestDefault", payload: { category: "nova-ipc-e2e-unsupported" }, code: "INVALID_ARGS" },
    { channel: "nova:mail:send", payload: { to: "", smtpHost: "", subject: "", text: "" }, code: "INVALID_ARGS" },
    { channel: "nova:ipc:broadcast", payload: { action: "", data: {} }, code: "INVALID_ARGS" },
    { channel: "nova:app:launch", payload: {}, code: "INVALID_ARGS" },
    { channel: "nova:net:fetch", payload: null, code: "INVALID_ARGS" },
    { channel: "nova:net:websocket", payload: null, code: "INVALID_ARGS" },
    { channel: "nova:storage:set", payload: { key: "/", value: "invalid" }, code: "INVALID_ARGS" },
    { channel: "nova:alarms:create", payload: { name: "", when: Date.now() + 60_000 }, code: "INVALID_ARGS" },
    { channel: "nova:secrets:set", payload: { key: "nova-ipc-e2e-malformed", value: 7 }, code: "INVALID_ARGS" },
    { channel: "nova:calendar:write", payload: { event: { date: "2099-01-01" } }, code: "INVALID_ARGS" },
    { channel: "nova:contacts:write", payload: { contact: { email: "ipc-e2e@example.invalid" } }, code: "INVALID_ARGS" },
    { channel: "nova:badge:set", payload: { count: -1 }, code: "INVALID_ARGS" },
    { channel: "nova:data:import", payload: null, code: "INVALID_ARGS" },
    { channel: "nova:data:restore", payload: null, code: "INVALID_ARGS" },
    { channel: "nova:download", payload: null, code: "INVALID_ARGS" },
    { channel: "nova:download", payload: [], code: "INVALID_ARGS" },
    { channel: "nova:download", payload: "wrong-type", code: "INVALID_ARGS" },
    { channel: "nova:share", payload: { text: "bad URL", url: "javascript:alert(1)" }, code: "INVALID_ARGS" },
  ];
  const configuredChannels = new Set(cases.map((testCase) => testCase.channel));
  for (const spec of CHANNEL_SPECS) {
    if (configuredChannels.has(spec.channel) || spec.channel === CLOSE_WINDOW_CHANNEL) continue;
    cases.push({
      channel: spec.channel,
      payload: null,
      code: spec.expectedErrorCodes.includes("INVALID_ARGS") ? "INVALID_ARGS" : null,
      source: "source-complete null-payload probe",
    });
  }
  for (const [index, testCase] of cases.entries()) {
    const spec = CHANNEL_SPECS.find((entry) => entry.channel === testCase.channel);
    const deniedPermission = spec?.requiredPermissions.find((permission) =>
      role === "b"
      || NEVER_AUTO_GRANT_PERMISSIONS.has(permission)
      || (runtime === "iframe" && IFRAME_INCOMPATIBLE_PERMISSIONS.has(permission)));
    const entry = {
      appId,
      runtime,
      repeat,
      channel: testCase.channel,
      malformedKind: testCase.payload === null
        ? "null"
        : Array.isArray(testCase.payload)
          ? "array"
          : typeof testCase.payload === "string"
            ? "string"
            : JSON.stringify(testCase.payload).length > 10_000_000
              ? "oversize"
              : "wrong-field-type",
      expectedCode: deniedPermission
        ? "PERMISSION_DENIED"
        : testCase.code || "documented response or documented typed error",
      source: testCase.source || "explicit source-derived invalid-field case",
      timestamp: new Date().toISOString(),
    };
    try {
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        testCase.channel,
        testCase.payload,
        `malformed-${index}`,
      );
      entry.requestId = result.requestId;
      entry.actual = result;
      const expectedCode = deniedPermission
        ? "PERMISSION_DENIED"
        : testCase.code;
      if (expectedCode) {
        entry.status = result.outcome === "rejected" && result.code === expectedCode
          ? "pass"
          : "fail";
      } else {
        const documentedErrors = new Set([
          ...(spec?.expectedErrorCodes || []),
          ...(spec?.expectedValidErrorCodes || []),
        ]);
        entry.status = result.outcome === "resolved"
          ? responseConformsToSpec(spec, result.value) ? "pass" : "fail"
          : result.outcome === "rejected" && documentedErrors.has(result.code)
            ? "pass"
            : "fail";
      }
      if (entry.status === "fail") {
        entry.message = deniedPermission
          ? `Permission denial for ${deniedPermission} must occur before payload validation.`
          : "Malformed payload did not produce INVALID_ARGS or a documented response/error.";
      }
    } catch (error) {
      entry.status = "fail";
      entry.message = error.message;
    }
    report.malformedPayloads.push(entry);
    if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: new Date().toISOString(),
        code: "MALFORMED_PAYLOAD_CONTRACT",
        ...entry,
        hostConsole: report.hostConsole.slice(-20),
        guestConsole: report.guestConsole.slice(-20),
        cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
      });
    }
  }
  report.malformedPayloads.push({
    appId,
    runtime,
    repeat,
    channel: CLOSE_WINDOW_CHANNEL,
    malformedKind: "not-applicable",
    expectedCode: "not applicable: source contract has an empty payload",
    status: "not-applicable",
    reason: "nova:window:close has no payload fields to invalidate; its real zero-argument action is exercised last for this app.",
    timestamp: new Date().toISOString(),
  });
  for (const spec of CHANNEL_SPECS) {
    assert.ok(
      report.malformedPayloads.some((entry) =>
        entry.appId === appId
        && entry.runtime === runtime
        && entry.repeat === repeat
        && entry.channel === spec.channel),
      `Malformed payload probe missing for ${spec.channel} (${runtime})`,
    );
  }
}

async function probeDialogPaths(page, report, { appId, runtime, repeat }) {
  const downloadsPath = path.join(report.inputs.profileDir, "Downloads");
  const hostOpenFile = "nova-ipc-e2e-host-open.txt";
  const vfsFile = `nova-ipc-e2e-${runtime}-dialog-save-confirm.txt`;
  const actions = ["confirm", "cancel"];
  const plans = [
    { channel: "nova:dialog:save" },
    { channel: "nova:dialog:open" },
    { channel: "nova:files:save" },
    { channel: "nova:files:open", fileName: hostOpenFile },
    { channel: "nova:sysdialog:save" },
    { channel: "nova:sysdialog:open", fileName: hostOpenFile },
    { channel: "nova:share" },
    { channel: "nova:download" },
  ];
  for (const plan of plans) {
    for (const action of actions) {
      const fileName = plan.channel === "nova:dialog:open"
        || plan.channel === "nova:dialog:save"
        ? vfsFile
        : `nova-ipc-e2e-${runtime}-${plan.channel.slice(5).replaceAll(":", "-")}-${action}.txt`;
      const payload = {
        "nova:dialog:save": {
          title: "IPC E2E VFS save",
          suggestedName: vfsFile,
          content: "Nova IPC E2E VFS file\n",
          mimeType: "text/plain",
        },
        "nova:dialog:open": { title: "IPC E2E VFS open", accept: [".txt"] },
        "nova:files:save": {
          title: "IPC E2E files save",
          filename: fileName,
          content: "Nova IPC E2E host file\n",
          mimeType: "text/plain",
          startPath: downloadsPath,
        },
        "nova:files:open": {
          title: "IPC E2E files open",
          accept: [".txt"],
          startPath: downloadsPath,
        },
        "nova:sysdialog:save": {
          title: "IPC E2E system save",
          suggestedName: fileName,
          content: "Nova IPC E2E host file\n",
          mimeType: "text/plain",
          startPath: downloadsPath,
        },
        "nova:sysdialog:open": {
          title: "IPC E2E system open",
          accept: [".txt"],
          startPath: downloadsPath,
        },
        "nova:share": {
          title: "Nova IPC E2E",
          text: "IPC E2E share confirmation",
          url: "https://localhost:3003/",
        },
        "nova:download": {
          base64Data: "Tm92YSBJUCBFMkUK",
          mimeType: "text/plain",
          filename: fileName,
        },
      }[plan.channel];
      report.dialogIntent = {
        appId,
        runtime,
        repeat,
        channel: plan.channel,
        action,
        fileName: plan.fileName || fileName,
        holdForMs: plan.channel === "nova:dialog:save" && action === "confirm" ? 1500 : 0,
        timestamp: new Date().toISOString(),
      };
      const entry = {
        appId,
        runtime,
        repeat,
        channel: plan.channel,
        action,
        fileName: report.dialogIntent.fileName,
        timestamp: report.dialogIntent.timestamp,
      };
      try {
        const dialogCall = invokeSingleChannel(
          page,
          appId,
          runtime,
          plan.channel,
          payload,
          `dialog-${action}`,
        );
        if (report.dialogIntent.holdForMs) {
          await withDeadline(
            () => page.locator("#system-modal-root .nsec-overlay").waitFor({ state: "visible" }),
            5000,
            "Wait for the real VFS picker before exercising a concurrent channel",
          );
          const concurrentResult = await invokeSingleChannel(
            page,
            appId,
            runtime,
            "nova:locale:get",
            {},
            "dialog-open-concurrent-locale",
          );
          const concurrentPass = concurrentResult.outcome === "resolved"
            && responseConformsToSpec(
              CHANNEL_SPECS.find((spec) => spec.channel === "nova:locale:get"),
              concurrentResult.value,
            );
          report.concurrency.push({
            appId,
            runtime,
            repeat,
            channel: "nova:locale:get",
            whileDialogOpen: plan.channel,
            requestId: concurrentResult.requestId,
            status: concurrentPass ? "pass" : "fail",
            actual: concurrentResult,
            timestamp: new Date().toISOString(),
          });
          if (!concurrentPass) {
            report.runtimeFailures.push({
              timestamp: new Date().toISOString(),
              code: "IPC_BLOCKED_BY_DIALOG",
              appId,
              runtime,
              requestId: concurrentResult.requestId,
              channel: "nova:locale:get",
              actual: concurrentResult,
              cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
            });
          }
        }
        const result = await dialogCall;
        entry.requestId = result.requestId;
        entry.actual = result;
        const cancelled = result.outcome === "resolved"
          && (result.value?.cancelled === true
            || (plan.channel === "nova:download"
              && result.value?.success === false
              && result.value?.cancelled === true));
        const confirmed = result.outcome === "resolved" && (
          plan.channel === "nova:share"
            ? result.value?.cancelled === false && result.value?.action === "Copy"
            : plan.channel === "nova:download"
              ? result.value?.success === true
              : plan.channel.startsWith("nova:files:")
                ? result.value?.cancelled === false && typeof result.value?.file?.path === "string"
                : plan.channel.startsWith("nova:sysdialog:")
                  ? result.value?.success === true && typeof result.value?.file?.path === "string"
                  : result.value?.success === true && typeof result.value?.file?.name === "string"
        );
        entry.status = action === "cancel" ? (cancelled ? "pass" : "fail")
          : (confirmed ? "pass" : "fail");
        entry.expected = action === "cancel"
          ? "resolved cancellation result"
          : "resolved confirmed action with the documented result fields";
        if (report.dialogIntent.responderError) {
          entry.status = "fail";
          entry.responderError = report.dialogIntent.responderError;
        }
      } catch (error) {
        entry.status = "fail";
        entry.message = error.message;
      } finally {
        report.dialogIntent = null;
      }
      report.dialogScenarios.push(entry);
      if (entry.status === "fail") {
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: "DIALOG_PATH_CONTRACT",
          ...entry,
          hostConsole: report.hostConsole.slice(-20),
          guestConsole: report.guestConsole.slice(-20),
          cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
        });
      }
    }
  }
  const limit = readShareLimit();
  const baselineRequests = 3;
  assert.ok(limit >= baselineRequests, "nova:share rate limit is below the known baseline requests");
  const attempts = [];
  for (let attempt = baselineRequests + 1; attempt <= limit + 1; attempt += 1) {
    const shouldLimit = attempt === limit + 1;
    report.dialogIntent = {
      appId,
      runtime,
      repeat,
      channel: "nova:share",
      action: "cancel",
      timestamp: new Date().toISOString(),
    };
    let result;
    try {
      result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:share",
        { title: "Nova IPC E2E rate limit", text: "Rate-limit probe" },
        `share-rate-limit-${attempt}`,
      );
    } finally {
      report.dialogIntent = null;
    }
    const passed = shouldLimit
      ? result.outcome === "rejected" && result.code === "RATE_LIMITED"
      : result.outcome === "resolved" && result.value?.cancelled === true;
    attempts.push({
      attempt,
      requestId: result.requestId,
      expected: shouldLimit ? "RATE_LIMITED" : "resolved cancellation",
      actual: result.outcome === "rejected" ? result.code : result.outcome,
      status: passed ? "pass" : "fail",
      latencyMs: result.latencyMs,
    });
  }
  const failedAttempts = attempts.filter((attempt) => attempt.status === "fail");
  report.rateLimits.push({
    appId,
    runtime,
    channel: "nova:share",
    sourceLimit: limit,
    baselineRequests,
    attempts,
    status: failedAttempts.length ? "fail" : "pass",
    timestamp: new Date().toISOString(),
  });
  if (failedAttempts.length) {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "SHARE_RATE_LIMIT_CONTRACT",
      appId,
      runtime,
      channel: "nova:share",
      failures: failedAttempts,
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  }
}

async function probeOpenWithAndDefaultPaths(page, report, { appId, runtime, repeat }) {
  const filePath = "/data/nova-ipc-e2e-open-with.txt";
  const fileResult = await invokeSingleChannel(
    page,
    appId,
    runtime,
    "nova:fs:write",
    {
      path: filePath,
      content: "Nova IPC E2E open-with fixture\n",
      mimeType: "text/plain",
    },
    "open-with-create-file",
  );
  assert.equal(fileResult.outcome, "resolved", "Could not create the VFS file for open-with");
  assert.equal(fileResult.value?.success, true);
  assert.equal(typeof fileResult.value?.id, "string", "VFS write did not return a file ID");

  for (const action of ["cancel", "confirm"]) {
    const entry = {
      appId,
      runtime,
      repeat,
      channel: "nova:open-with",
      action,
      requestId: null,
      status: "fail",
      timestamp: new Date().toISOString(),
    };
    report.dialogIntent = { ...entry, fileName: "nova-ipc-e2e-open-with.txt" };
    try {
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:open-with",
        { fileId: fileResult.value.id },
        `open-with-${action}`,
      );
      entry.requestId = result.requestId;
      entry.actual = result;
      if (action === "cancel") {
        entry.status = result.outcome === "resolved" && result.value?.cancelled === true
          ? "pass"
          : "fail";
      } else {
        entry.status = result.outcome === "resolved"
          && result.value?.success === true
          && result.value?.appId === appId
          ? "pass"
          : "fail";
        if (result.value?.windowId) await closeProbe(page, result.value.windowId);
      }
    } catch (error) {
      entry.message = error.message;
    } finally {
      report.dialogIntent = null;
    }
    report.dialogScenarios.push(entry);
    if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: new Date().toISOString(),
        code: "OPEN_WITH_DIALOG_CONTRACT",
        ...entry,
        hostConsole: report.hostConsole.slice(-20),
        guestConsole: report.guestConsole.slice(-20),
        cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
      });
    }
  }

  const category = "texteditor";
  const defaultState = await withDeadline(
    () => page.evaluate(({ id, categoryId }) => ({
      isCandidate: DefaultApps.getAppsForCategory(categoryId).some((candidate) => candidate.id === id),
      previous: DefaultApps.getDefault(categoryId),
    }), { id: appId, categoryId: category }),
    5000,
    "Inspect source-backed default-app candidates",
  );
  assert.equal(
    defaultState.isCandidate,
    true,
    `${appId} must be a production DefaultApps candidate for ${category}`,
  );
  const limit = readDefaultAppsRateLimit();
  assert.ok(limit >= 2, "Default-app request limit is too small for confirm/cancel coverage");
  const attempts = [];
  const recordDefaultDialog = (entry) => {
    report.dialogScenarios.push(entry);
    if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: entry.timestamp,
        code: "REQUEST_DEFAULT_DIALOG_CONTRACT",
        ...entry,
        hostConsole: report.hostConsole.slice(-20),
        guestConsole: report.guestConsole.slice(-20),
      });
    }
  };
  const requestDefault = async (action, attempt) => {
    report.dialogIntent = {
      appId,
      runtime,
      repeat,
      channel: "nova:app:requestDefault",
      action,
      timestamp: new Date().toISOString(),
    };
    try {
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:app:requestDefault",
        { category },
        `request-default-${attempt}`,
      );
      return result;
    } finally {
      report.dialogIntent = null;
    }
  };
  try {
    const cancelled = await requestDefault("cancel", 1);
    const cancelPass = cancelled.outcome === "resolved" && cancelled.value?.cancelled === true;
    recordDefaultDialog({
      appId,
      runtime,
      repeat,
      channel: "nova:app:requestDefault",
      action: "cancel",
      requestId: cancelled.requestId,
      actual: cancelled,
      status: cancelPass ? "pass" : "fail",
      timestamp: new Date().toISOString(),
    });

    const confirmed = await requestDefault("confirm", 2);
    const confirmPass = confirmed.outcome === "resolved"
      && confirmed.value?.success === true
      && confirmed.value?.categoryId === category
      && confirmed.value?.appId === appId
      && confirmed.value?.alreadyDefault === false;
    recordDefaultDialog({
      appId,
      runtime,
      repeat,
      channel: "nova:app:requestDefault",
      action: "confirm",
      requestId: confirmed.requestId,
      actual: confirmed,
      status: confirmPass ? "pass" : "fail",
      timestamp: new Date().toISOString(),
    });

    await withDeadline(
      () => page.evaluate(({ categoryId, previous }) =>
        DefaultApps.setDefault(categoryId, previous),
      { categoryId: category, previous: defaultState.previous }),
      5000,
      "Restore default-app preference after confirmation test",
    );
    for (let attempt = 3; attempt <= limit; attempt += 1) {
      const result = await requestDefault("cancel", attempt);
      const passed = result.outcome === "resolved" && result.value?.cancelled === true;
      attempts.push({
        attempt,
        requestId: result.requestId,
        expected: "resolved cancellation",
        actual: result.outcome === "rejected" ? result.code : result.outcome,
        status: passed ? "pass" : "fail",
        latencyMs: result.latencyMs,
      });
    }
    const limited = await requestDefault("cancel", limit + 1);
    const limitedPass = limited.outcome === "rejected" && limited.code === "RATE_LIMITED";
    attempts.push({
      attempt: limit + 1,
      requestId: limited.requestId,
      expected: "RATE_LIMITED",
      actual: limited.outcome === "rejected" ? limited.code : limited.outcome,
      status: limitedPass ? "pass" : "fail",
      latencyMs: limited.latencyMs,
    });
    const appSettings = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:app:openDefaultAppsSettings",
      { category },
      "shared-default-app-settings-rate-limit",
    );
    const homeSettings = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:home:openDefaultAppsSettings",
      {},
      "home-default-app-settings-caller-gate",
    );
    const sharedSettingsLimitPass = appSettings.outcome === "rejected"
      && appSettings.code === "RATE_LIMITED";
    const homeCallerGatePass = homeSettings.outcome === "rejected"
      && homeSettings.code === "PERMISSION_DENIED";
    const rateLimitEntry = {
      appId,
      runtime,
      channel: "nova:app:requestDefault",
      sourceLimit: limit,
      baselineRequests: 2,
      attempts,
      sharedSettingsPath: {
        channel: "nova:app:openDefaultAppsSettings",
        expected: "RATE_LIMITED after shared requestDefault budget is exhausted",
        actual: appSettings,
        status: sharedSettingsLimitPass ? "pass" : "fail",
      },
      homeSettingsPath: {
        channel: "nova:home:openDefaultAppsSettings",
        expected: "PERMISSION_DENIED for a non-Home caller before rate-limit check",
        actual: homeSettings,
        status: homeCallerGatePass ? "pass" : "fail",
      },
      status: attempts.every((attempt) => attempt.status === "pass")
        && sharedSettingsLimitPass
        && homeCallerGatePass
        ? "pass" : "fail",
      timestamp: new Date().toISOString(),
    };
    report.rateLimits.push(rateLimitEntry);
    if (rateLimitEntry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: rateLimitEntry.timestamp,
        code: "DEFAULT_APP_RATE_LIMIT_CONTRACT",
        ...rateLimitEntry,
      });
    }
  } finally {
    await withDeadline(
      () => page.evaluate(({ categoryId, previous }) =>
        DefaultApps.setDefault(categoryId, previous),
      { categoryId: category, previous: defaultState.previous }),
      5000,
      "Restore default-app preference",
    );
  }
}

async function probeConcurrentCalls(page, report, { appId, runtime, role, repeat }) {
  const safeChannels = [
    "nova:locale:get",
    "nova:appearance:get",
    "nova:storage:get",
    "nova:storage:usage",
  ];
  const cases = Array.from({ length: 32 }, (_, index) => {
    const channel = safeChannels[index % safeChannels.length];
    return {
      requestId: `${appId}:${repeat}:concurrent:${index}:${crypto.randomUUID()}`,
      channel,
      payload: buildChannelPayload(channel, { appId, role, repeat }),
      timeoutMs: DEFAULT_IPC_TIMEOUT_MS,
    };
  });
  const commandId = `${appId}:${repeat}:concurrent:${crypto.randomUUID()}`;
  await withDeadline(
    () => sendCommand(page, appId, runtime, { commandId, cases }),
    10_000,
    `Send concurrent IPC batch ${commandId}`,
  );
  const results = await waitForCommandResults(
    page,
    appId,
    runtime,
    commandId,
    30_000,
  );
  const byRequestId = new Map(results.map((result) => [result.requestId, result]));
  const uniqueIds = new Set(results.map((result) => result.requestId));
  const failures = [];
  for (const testCase of cases) {
    const result = byRequestId.get(testCase.requestId);
    const spec = CHANNEL_SPECS.find((entry) => entry.channel === testCase.channel);
    if (uniqueIds.size !== cases.length
      || result?.channel !== testCase.channel
      || result?.outcome !== "resolved"
      || !responseConformsToSpec(spec, result.value)) {
      failures.push({
        requestId: testCase.requestId,
        channel: testCase.channel,
        outcome: result?.outcome || "missing",
        code: result?.code || null,
        message: result?.message || null,
      });
    }
  }
  report.concurrency.push({
    appId,
    runtime,
    repeat,
    requested: cases.length,
    received: results.length,
    uniqueRequestIds: uniqueIds.size,
    status: failures.length ? "fail" : "pass",
    failures,
    timestamp: new Date().toISOString(),
  });
  if (failures.length) {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "CONCURRENT_IPC_MISMATCH",
      appId,
      runtime,
      message: `${failures.length}/${cases.length} concurrent IPC responses were missing, misrouted, or malformed`,
      failures,
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  }
}

async function probeAppScopedDataRestore(page, report, { appId, runtime, repeat }) {
  const key = `nova-ipc-e2e-restore-${runtime}-${crypto.randomUUID()}`;
  const originalValue = `before-${crypto.randomUUID()}`;
  const changedValue = `after-${crypto.randomUUID()}`;
  const extraKey = `${key}-removed`;
  const entry = {
    appId,
    runtime,
    repeat,
    operation: "app-scoped data backup and clear-first restore",
    profilePath: report.inputs.profileDir,
    timestamp: new Date().toISOString(),
    status: "fail",
  };
  try {
    const seeded = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:storage:set",
      { key, value: originalValue },
      "restore-seed",
    );
    assert.equal(seeded.outcome, "resolved");
    const backup = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:data:backup",
      {},
      "restore-backup",
    );
    assert.equal(backup.outcome, "resolved", "Probe app backup failed");
    const envelope = backup.value?.envelope;
    assert.equal(envelope?.kind, "backup");
    assert.equal(envelope?.appId, appId);
    assert.equal(envelope?.storage?.[key], originalValue);

    for (const [storageKey, value] of [[key, changedValue], [extraKey, "remove me"]]) {
      const changed = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:storage:set",
        { key: storageKey, value },
        "restore-mutate",
      );
      assert.equal(changed.outcome, "resolved");
    }

    const restore = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:data:restore",
      { envelope, clearFirst: true },
      "restore-clear-first",
    );
    const restored = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:storage:get",
      { key },
      "restore-verify-retained",
    );
    const removed = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:storage:get",
      { key: extraKey },
      "restore-verify-cleared",
    );
    entry.actual = { restore, restored, removed };
    entry.status = restore.outcome === "resolved"
      && restore.value?.success === true
      && restore.value?.cleared === true
      && restored.outcome === "resolved"
      && restored.value?.value === originalValue
      && removed.outcome === "resolved"
      && removed.value?.value === null
      ? "pass"
      : "fail";
    const cleanup = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:storage:delete",
      { key },
      "restore-cleanup",
    );
    entry.cleanup = cleanup;
    if (cleanup.outcome !== "resolved" || cleanup.value?.success !== true) {
      entry.status = "fail";
      entry.cleanupError = "Could not remove the restore probe's temporary storage key.";
    }
  } catch (error) {
    entry.message = error.message;
  }
  entry.completedAt = new Date().toISOString();
  report.destructiveTests.push(entry);
  if (entry.status === "fail") {
    report.runtimeFailures.push({
      timestamp: entry.completedAt,
      code: "APP_SCOPED_DATA_RESTORE",
      ...entry,
      hostConsole: report.hostConsole.slice(-20),
      guestConsole: report.guestConsole.slice(-20),
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  }
}

async function probeStorageIsolation(page, packages, report, { appId, runtime, repeat, windowId }) {
  const companions = ["webview", "iframe"];
  const launchedCompanions = [];
  const isolationKey = `nova-ipc-e2e-isolation-${repeat}-${runtime}`;
  const primaryValue = `primary-${runtime}-${crypto.randomUUID()}`;
  try {
    const primarySet = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:storage:set",
      { key: isolationKey, value: primaryValue },
      "isolation-primary-set",
    );
    assert.equal(primarySet.outcome, "resolved", "Primary app could not seed private storage");
    for (const companionRuntime of companions) {
      const companionAppId = `com.example.nova-ipc-e2e.b.${companionRuntime}`;
      const folderName = `com.example.nova-ipc-e2e-b-${companionRuntime}`;
      await installProbe(page, packages.get(folderName), companionAppId);
      const companion = await launchProbe(page, companionAppId, companionRuntime);
      launchedCompanions.push({ appId: companionAppId, windowId: companion.windowId, runtime: companionRuntime });
      await waitForProbeMessage(page, companionAppId, companionRuntime, "loaded", 15_000);
      const beforeWrite = await invokeSingleChannel(
        page,
        companionAppId,
        companionRuntime,
        "nova:storage:get",
        { key: isolationKey },
        "isolation-companion-read",
      );
      assert.equal(beforeWrite.outcome, "resolved");
      assert.equal(beforeWrite.value?.value, null, `${companionRuntime} app saw another app's storage`);
      const companionValue = `companion-${companionRuntime}-${crypto.randomUUID()}`;
      const companionSet = await invokeSingleChannel(
        page,
        companionAppId,
        companionRuntime,
        "nova:storage:set",
        { key: isolationKey, value: companionValue },
        "isolation-companion-set",
      );
      assert.equal(companionSet.outcome, "resolved");
      const primaryRead = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:storage:get",
        { key: isolationKey },
        "isolation-primary-read",
      );
      assert.equal(primaryRead.value?.value, primaryValue, `${companionRuntime} write leaked into primary app`);
      report.isolation.push({
        primaryAppId: appId,
        primaryRuntime: runtime,
        companionAppId,
        companionRuntime,
        storageKey: isolationKey,
        status: "pass",
        timestamp: new Date().toISOString(),
      });
    }
    const simultaneousApps = [
      { appId, runtime, role: "a" },
      ...launchedCompanions.map(({ appId: companionAppId, runtime: companionRuntime }) => ({
        appId: companionAppId,
        runtime: companionRuntime,
        role: "b",
      })),
    ];
    const simultaneousResults = await Promise.all(simultaneousApps.map((app) =>
      invokeSingleChannel(
        page,
        app.appId,
        app.runtime,
        "nova:locale:get",
        {},
        "cross-runtime-simultaneous-locale",
      ),
    ));
    const simultaneousFailures = simultaneousResults.flatMap((result, index) => {
      const app = simultaneousApps[index];
      return result.outcome === "resolved"
        && responseConformsToSpec(
          CHANNEL_SPECS.find((spec) => spec.channel === "nova:locale:get"),
          result.value,
        )
        ? []
        : [{
          appId: app.appId,
          runtime: app.runtime,
          requestId: result.requestId,
          outcome: result.outcome,
          code: result.code || null,
          message: result.message || null,
        }];
    });
    report.concurrency.push({
      appId,
      runtime,
      repeat,
      channel: "nova:locale:get",
      simultaneousApps: simultaneousApps.map(({ appId: id, runtime: appRuntime }) => ({
        appId: id,
        runtime: appRuntime,
      })),
      requested: simultaneousApps.length,
      received: simultaneousResults.length,
      status: simultaneousFailures.length ? "fail" : "pass",
      failures: simultaneousFailures,
      timestamp: new Date().toISOString(),
    });
    assert.deepEqual(simultaneousFailures, [], "Same-channel calls crossed app/runtime boundaries");
  } catch (error) {
    report.isolation.push({
      primaryAppId: appId,
      primaryRuntime: runtime,
      storageKey: isolationKey,
      status: "fail",
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    throw error;
  } finally {
    for (const companion of launchedCompanions.reverse()) {
      await closeProbe(page, companion.windowId);
    }
    if (windowId) await page.waitForTimeout(100);
  }
}

async function probeChannels(page, report, { appId, runtime, role, channels, repeat }) {
  const cases = [];
  for (const channel of channels) {
    let payload = buildChannelPayload(channel, { appId, role, repeat });
    if (role === "a" && channel === "nova:data:import") {
      const exported = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:data:export",
        { prefix: "nova-ipc-e2e" },
        "data-import-export-prerequisite",
      );
      assert.equal(exported.outcome, "resolved", "Could not produce an export envelope for data:import");
      payload = { envelope: exported.value?.envelope };
    } else if (role === "a" && channel === "nova:data:restore") {
      const backup = await invokeSingleChannel(
        page,
        appId,
        runtime,
        "nova:data:backup",
        {},
        "data-restore-backup-prerequisite",
      );
      assert.equal(backup.outcome, "resolved", "Could not produce a backup envelope for data:restore");
      payload = { envelope: backup.value?.envelope, clearFirst: false };
    }
    cases.push({
      requestId: `${appId}:${repeat}:${crypto.randomUUID()}`,
      channel,
      payload,
      timeoutMs: DEFAULT_IPC_TIMEOUT_MS,
    });
  }
  const commandId = `${appId}:${repeat}:${crypto.randomUUID()}`;
  const sentAt = new Date().toISOString();
  const commandTimeoutMs = Math.min(
    GLOBAL_TIMEOUT_MS,
    Math.max(30_000, (DEFAULT_IPC_TIMEOUT_MS + 1000) * cases.length + 5000),
  );
  let results;
  try {
    await withDeadline(
      () => sendCommand(page, appId, runtime, { commandId, cases }),
      10_000,
      `Send ${runtime} IPC batch ${commandId}`,
    );
    results = await waitForCommandResults(
      page,
      appId,
      runtime,
      commandId,
      commandTimeoutMs,
    );
  } catch (error) {
    for (const testCase of cases) {
      const row = report.channels.find(
        (entry) => entry.channel === testCase.channel && entry.runtime === runtime,
      );
      row.outcomes.push({
        repeat,
        role,
        requestId: testCase.requestId,
        status: "fail",
        outcome: "hung",
        code: "IPC_TIMEOUT",
        message: error.message,
        latencyMs: Date.now() - Date.parse(sentAt),
        startedAt: sentAt,
        completedAt: new Date().toISOString(),
      });
    }
    throw error;
  }
  const resultMap = new Map(results.map((result) => [result.requestId, result]));
  for (const testCase of cases) {
    const result = resultMap.get(testCase.requestId);
    const row = report.channels.find(
      (entry) => entry.channel === testCase.channel && entry.runtime === runtime,
    );
    assert.ok(row, `Missing report row ${testCase.channel} × ${runtime}`);
    const spec = CHANNEL_SPECS.find((entry) => entry.channel === testCase.channel);
    if (result?.outcome === "resolved"
      && typeof result.value?.windowId === "string"
      && ["nova:app:launch", "nova:open-url", "nova:email:open-link"].includes(testCase.channel)) {
      await closeProbe(page, result.value.windowId);
    }
    const permissionProtected = (spec?.requiredPermissions.length || 0) > 0;
    const expectedDenied = role === "b"
      || (role === "a" && runtime === "iframe"
        && spec?.requiredPermissions.some((permission) =>
          IFRAME_INCOMPATIBLE_PERMISSIONS.has(permission)))
      || spec?.requiredPermissions.some((permission) =>
        NEVER_AUTO_GRANT_PERMISSIONS.has(permission));
    const isExpectedPermissionDenial = expectedDenied
      && permissionProtected
      && result?.outcome === "rejected"
      && result.code === "PERMISSION_DENIED";
    const responseMatches = result?.outcome === "resolved"
      && responseConformsToSpec(spec, result.value);
    const isExpectedValidError = result?.outcome === "rejected"
      && Boolean(result.code)
      && ((spec?.expectedValidErrorCodes || []).includes(result.code)
        || (result.code === "RATE_LIMITED"
          && spec?.documentedRateLimit
          && spec.documentedRateLimit !== "none"));
    const status = result?.outcome === "hung"
      ? "fail"
        : isExpectedPermissionDenial
        ? "pass"
        : permissionProtected
          ? !expectedDenied && role === "a" && (responseMatches || isExpectedValidError) ? "pass" : "fail"
          : responseMatches || isExpectedValidError ? "pass" : "fail";
    const outcome = {
      repeat,
      role,
      requestId: testCase.requestId,
      status,
      outcome: result?.outcome || "missing",
      code: result?.code || null,
      message: result?.message || null,
      latencyMs: result?.latencyMs ?? null,
      startedAt: sentAt,
      completedAt: new Date().toISOString(),
      ...(expectedDenied ? {
        permissionGate: "expected-permission-denial",
      } : {}),
    };
    row.outcomes.push(outcome);
    if (status === "fail") {
      let guestMessages;
      try {
        guestMessages = await withDeadline(
          () => page.evaluate((id) =>
            (window.__NOVA_IPC_E2E__?.guestConsole || [])
              .filter((entry) => entry.appId === id)
              .slice(-12),
          appId),
          1000,
          `Capture ${runtime} failure console`,
        );
      } catch (error) {
        guestMessages = [{ captureError: error.message }];
      }
      const cdpTargets = await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT);
      row.consoleExcerpt.push({
        timestamp: new Date().toISOString(),
        appId,
        requestId: testCase.requestId,
        channel: testCase.channel,
        runtime,
        handshakePhase: report.transport.at(-1)?.phase || "command-after-launch",
        messages: guestMessages,
        hostConsole: report.hostConsole?.slice(-20) || [],
        nwStdout: report.nwStdout?.slice(-20) || [],
        nwStderr: report.nwStderr?.slice(-20) || [],
        cdpTargets,
      });
      report.runtimeFailures.push({
        timestamp: new Date().toISOString(),
        channel: testCase.channel,
        runtime,
        appId,
        requestId: testCase.requestId,
        code: outcome.code,
        outcome: outcome.outcome,
        message: outcome.message,
        guestConsole: guestMessages,
        cdpTargets,
      });
    }
  }
}

async function probeAuxiliaryIpcSurfaces(page, report, { appId, runtime, repeat }) {
  const surfaces = readAuxiliaryIpcSurfaces();
  const cases = surfaces.guestForbidden.map((channel) => ({
    requestId: `${appId}:forbidden:${crypto.randomUUID()}`,
    channel,
    payload: {},
    timeoutMs: DEFAULT_IPC_TIMEOUT_MS,
  }));
  const commandId = `${appId}:forbidden:${repeat}:${crypto.randomUUID()}`;
  await withDeadline(
    () => sendCommand(page, appId, runtime, { commandId, cases }),
    10_000,
    `Send guest-forbidden IPC batch ${commandId}`,
  );
  const results = await waitForCommandResults(
    page,
    appId,
    runtime,
    commandId,
    DEFAULT_IPC_TIMEOUT_MS * 3,
  );
  const resultsById = new Map(results.map((result) => [result.requestId, result]));
  for (const testCase of cases) {
    const result = resultsById.get(testCase.requestId);
    const status = result?.outcome === "rejected"
      && result.code === "PERMISSION_DENIED" ? "pass" : "fail";
    report.auxiliaryOutcomes.push({
      repeat,
      appId,
      runtime,
      channel: testCase.channel,
      requestId: testCase.requestId,
      expectedCode: "PERMISSION_DENIED",
      status,
      outcome: result?.outcome || "missing",
      code: result?.code || null,
      message: result?.message || null,
      latencyMs: result?.latencyMs ?? null,
      timestamp: new Date().toISOString(),
    });
    if ([
      "nova:system:data:clear",
      "nova:system:data:restore",
      "nova:system:boot-recovery",
    ].includes(testCase.channel)) {
      report.hostOnlyOperations.push({
        channel: testCase.channel,
        runtime,
        appId,
        requestId: testCase.requestId,
        status: "guest-denied",
        hostOperationInvoked: false,
        reason: "The source classifies this as guest-forbidden and it is not an API_HANDLERS entry; this probe verifies the production guest denial without invoking host-only clear/recovery actions.",
        timestamp: new Date().toISOString(),
      });
    }
  }
  const aliasCases = surfaces.legacyAliases.map(({ alias }) => ({
    requestId: `${appId}:legacy:${crypto.randomUUID()}`,
    channel: alias,
    payload: {},
    timeoutMs: DEFAULT_IPC_TIMEOUT_MS,
  }));
  const aliasCommandId = `${appId}:legacy:${repeat}:${crypto.randomUUID()}`;
  await withDeadline(
    () => sendCommand(page, appId, runtime, { commandId: aliasCommandId, cases: aliasCases }),
    10_000,
    `Send legacy VFS alias batch ${aliasCommandId}`,
  );
  const aliasResults = await waitForCommandResults(
    page,
    appId,
    runtime,
    aliasCommandId,
    DEFAULT_IPC_TIMEOUT_MS * 3,
  );
  const aliasesById = new Map(aliasResults.map((result) => [result.requestId, result]));
  for (const testCase of aliasCases) {
    const result = aliasesById.get(testCase.requestId);
    const status = result?.outcome !== "hung"
      && result?.outcome !== undefined
      && result.code !== "UNKNOWN_API" ? "pass" : "fail";
    report.auxiliaryOutcomes.push({
      repeat,
      appId,
      runtime,
      channel: testCase.channel,
      requestId: testCase.requestId,
      expectedCode: "not UNKNOWN_API",
      status,
      outcome: result?.outcome || "missing",
      code: result?.code || null,
      message: result?.message || null,
      latencyMs: result?.latencyMs ?? null,
      timestamp: new Date().toISOString(),
    });
  }
}

async function probeHostOnlySystemActions(page, report, packages) {
  const entry = {
    timestamp: new Date().toISOString(),
    profilePath: report.inputs.profileDir,
    invocation: "production host-side SandboxIpcKit handlers through the real OS page",
    status: "fail",
  };
  const invokeHostHandler = async (handlerName, requestId, payload = {}) =>
    withDeadline(
      () => page.evaluate(async ({ method, id, body }) => {
        const handler = window.SandboxIpcKit?.[method];
        if (typeof handler !== "function") {
          throw new Error(`Production host handler ${method} is unavailable`);
        }
        return new Promise((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error(`${method} did not return a typed host response`)),
            45_000,
          );
          const webview = {
            dataset: { appId: "com.example.nova-ipc-e2e-host" },
            __directResponder(message) {
              clearTimeout(timer);
              resolve(message);
            },
          };
          Promise.resolve(handler({
            payload: body,
            requestId: id,
            webview,
          })).catch((error) => {
            clearTimeout(timer);
            reject(error);
          });
        });
      }, { method: handlerName, id: requestId, body: payload }),
      50_000,
      `Invoke production host-only handler ${handlerName}`,
    );
  try {
    const recovery = await invokeHostHandler(
      "handleSystemBootRecovery",
      `ipc-e2e-recovery-${crypto.randomUUID()}`,
    );
    entry.recovery = recovery;
    assert.equal(recovery.error?.code, "UNAVAILABLE");
    assert.match(
      recovery.error?.message || "",
      /Could not start the recovery handoff/,
      "CI's throwaway HOME must not trigger the real NBOSP reboot handoff",
    );
    entry.recoveryStatus = "pass";

    const clear = await invokeHostHandler(
      "handleSystemDataClear",
      `ipc-e2e-profile-clear-${crypto.randomUUID()}`,
      { mode: "all" },
    );
    entry.clear = clear;
    assert.equal(clear.error, null);
    assert.equal(clear.result?.success, true);
    assert.equal(clear.result?.mode, "all");
    assert.ok(Array.isArray(clear.result?.cleared));
    entry.clearStatus = "pass";

    await withDeadline(
      () => page.waitForFunction(
        () => typeof MyAppsManager !== "undefined"
          && typeof WM !== "undefined"
          && typeof AppRegistry !== "undefined",
        { timeout: 60_000 },
      ),
      61_000,
      "Wait for OS host services after sacrificial full-profile clear reload",
    );
    await instrumentHost(page);
    report.adminMode = await readAdminMode(page);
    await installProbe(
      page,
      packages.get("com.example.nova-ipc-e2e-a-iframe"),
      "com.example.nova-ipc-e2e.a.iframe",
    );
    await installProbe(
      page,
      packages.get("com.example.nova-ipc-e2e-b-iframe"),
      "com.example.nova-ipc-e2e.b.iframe",
    );
    entry.reinstalledWatchdogFixtures = true;
    entry.status = "pass";
  } catch (error) {
    entry.message = error.message;
  }
  entry.completedAt = new Date().toISOString();
  report.hostOnlyOperations.push(entry);
  if (entry.status !== "pass") {
    report.runtimeFailures.push({
      timestamp: entry.completedAt,
      code: "HOST_ONLY_SYSTEM_ACTIONS",
      ...entry,
      hostConsole: report.hostConsole.slice(-30),
      guestConsole: report.guestConsole.slice(-30),
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  }
}

async function closeProbe(page, windowId) {
  if (!windowId) return;
  await withDeadline(
    () => page.evaluate(async (id) => {
      if (typeof WM?.closeWindow !== "function") {
        throw new Error("Production WM.closeWindow is unavailable");
      }
      await WM.closeWindow(id, { forceKill: true });
    }, windowId),
    10_000,
    `Close probe window ${windowId}`,
  );
}

async function probeSacrificialAppUninstall(page, report, runtime, sourceRuntime = runtime) {
  const appId = `com.example.nova-ipc-e2e.a.${sourceRuntime}`;
  const targetAppId = `com.example.nova-ipc-e2e.b.${runtime}`;
  let windowId = null;
  const entry = {
    appId,
    targetAppId,
    runtime,
    sourceRuntime,
    timestamp: new Date().toISOString(),
    profilePath: report.inputs.profileDir,
    status: "fail",
  };
  try {
    const launched = await launchProbe(page, appId, sourceRuntime);
    windowId = launched.windowId;
    await waitForProbeMessage(page, appId, sourceRuntime, "loaded", 15_000);
    const result = await invokeSingleChannel(
      page,
      appId,
      sourceRuntime,
      "nova:app:uninstall",
      { appId: targetAppId },
      "sacrificial-profile-uninstall",
    );
    entry.requestId = result.requestId;
    entry.actual = result;
    const removedFromRegistry = await withDeadline(
      () => page.evaluate((id) => {
        if (!Array.isArray(APP_REGISTRY)) {
          throw new Error("Production APP_REGISTRY is unavailable after uninstall");
        }
        return !APP_REGISTRY.some((record) => record.id === id);
      }, targetAppId),
      5000,
      `Verify sacrificial uninstall of ${targetAppId}`,
    );
    entry.removedFromRegistry = removedFromRegistry;
    entry.status = result.outcome === "resolved"
      && result.value?.success === true
      && result.value?.removed === true
      && Array.isArray(result.value?.cleanupErrors)
      && removedFromRegistry
      ? "pass"
      : "fail";
    if (entry.status === "fail") {
      report.runtimeFailures.push({
        timestamp: new Date().toISOString(),
        code: "SACRIFICIAL_UNINSTALL",
        ...entry,
        cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
      });
    }
  } catch (error) {
    entry.message = error.message;
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "SACRIFICIAL_UNINSTALL_FAILED",
      ...entry,
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  } finally {
    if (windowId) {
      try {
        await closeProbe(page, windowId);
      } catch (error) {
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: "SACRIFICIAL_UNINSTALL_CLEANUP",
          appId,
          runtime,
          message: error.message,
        });
      }
    }
    report.destructiveTests.push(entry);
  }
}

async function readAdminMode(page) {
  const result = await withDeadline(
    () => page.evaluate(async () => {
      const response = await fetch("/api/security/admin-mode");
      return { status: response.status, body: await response.json() };
    }),
    5000,
    "Read machine admin mode",
  );
  assert.equal(result.status, 200, "GET /api/security/admin-mode failed");
  assert.equal(result.body?.success, true);
  assert.equal(typeof result.body.adminEnabled, "boolean");
  return {
    endpoint: "GET /api/security/admin-mode",
    adminEnabled: result.body.adminEnabled,
    observedAt: new Date().toISOString(),
  };
}

async function setAdminModeFromHost(page, report, enabled) {
  const result = await withDeadline(
    () => page.evaluate(async (nextValue) => {
      const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content || "";
      const response = await fetch("/api/security/admin-mode", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: JSON.stringify({ enabled: nextValue }),
      });
      return { status: response.status, body: await response.json() };
    }, enabled),
    10_000,
    `Set real machine admin mode to ${enabled}`,
  );
  assert.equal(result.status, 200, `Admin mode endpoint rejected ${enabled}: ${result.body?.message || ""}`);
  assert.equal(result.body?.success, true);
  assert.equal(result.body.adminEnabled, enabled);
  report.adminMode = {
    adminEnabled: result.body.adminEnabled,
    observedAt: new Date().toISOString(),
    endpoint: "POST /api/security/admin-mode (host page with its CSRF token)",
  };
  return result.body;
}

async function probeAdminGateOrdering(page, packages, report, { appId, runtime, repeat }) {
  const companionAppId = `com.example.nova-ipc-e2e.b.${runtime}`;
  const folderName = `com.example.nova-ipc-e2e-b-${runtime}`;
  const tests = [];
  let companionWindowId = null;
  let adminModeEnabled = report.adminMode?.adminEnabled === true;
  const record = (channel, gate, result, passed, expected, testAppId = companionAppId) => {
    const outcome = {
      appId: testAppId,
      runtime,
      repeat,
      channel,
      gate,
      expected,
      actual: result || null,
      status: passed ? "pass" : "fail",
      timestamp: new Date().toISOString(),
    };
    tests.push(outcome);
    if (!passed) {
      report.runtimeFailures.push({
        timestamp: outcome.timestamp,
        code: "ADMIN_GATE_CONTRACT",
        ...outcome,
      });
    }
  };
  try {
    if (adminModeEnabled) {
      await setAdminModeFromHost(page, report, false);
      adminModeEnabled = false;
      report.adminMode = await readAdminMode(page);
    }
    await installProbe(page, packages.get(folderName), companionAppId);
    const companion = await launchProbe(page, companionAppId, runtime);
    companionWindowId = companion.windowId;
    await waitForProbeMessage(page, companionAppId, runtime, "loaded", 15_000);

    for (const channel of ADMIN_CHANNELS) {
      const permission = CHANNEL_SPECS.find((spec) => spec.channel === channel)?.requiredPermissions[0];
      assert.ok(permission, `${channel} has no source-mapped admin permission`);
      const result = await invokeSingleChannel(page, companionAppId, runtime, channel, {}, "admin-gate-no-grant-off");
      record(
        channel,
        "permission-denied-before-admin-mode",
        result,
        result.outcome === "rejected"
          && result.code === "PERMISSION_DENIED"
          && result.message?.includes(`${permission} permission required`),
        { outcome: "rejected", code: "PERMISSION_DENIED", messageIncludes: `${permission} permission required` },
      );
    }

    await setAdminModeFromHost(page, report, true);
    adminModeEnabled = true;
    report.adminMode = await readAdminMode(page);
    for (const channel of ADMIN_CHANNELS) {
      const permission = CHANNEL_SPECS.find((spec) => spec.channel === channel)?.requiredPermissions[0];
      const result = await invokeSingleChannel(page, companionAppId, runtime, channel, {}, "admin-gate-no-grant-on");
      record(
        channel,
        "permission-denied-before-admin-mode-when-enabled",
        result,
        result.outcome === "rejected"
          && result.code === "PERMISSION_DENIED"
          && result.message?.includes(`${permission} permission required`),
        { outcome: "rejected", code: "PERMISSION_DENIED", messageIncludes: `${permission} permission required` },
      );
    }

    for (const channel of ADMIN_CHANNELS) {
      const permission = CHANNEL_SPECS.find((spec) => spec.channel === channel)?.requiredPermissions[0];
      report.permissions.push(
        await grantPermissionThroughUi(page, report, appId, runtime, permission),
      );
    }

    await setAdminModeFromHost(page, report, false);
    adminModeEnabled = false;
    report.adminMode = await readAdminMode(page);
    for (const channel of ADMIN_CHANNELS) {
      const result = await invokeSingleChannel(page, appId, runtime, channel, {}, "admin-gate-grant-off");
      record(
        channel,
        "admin-mode-denied-after-permission-grant",
        result,
        result.outcome === "rejected"
          && result.code === "PERMISSION_DENIED"
          && result.message?.includes("This machine is not in admin mode"),
        { outcome: "rejected", code: "PERMISSION_DENIED", messageIncludes: "This machine is not in admin mode" },
        appId,
      );
    }

    await setAdminModeFromHost(page, report, true);
    adminModeEnabled = true;
    report.adminMode = await readAdminMode(page);
    for (const channel of ADMIN_CHANNELS) {
      const result = await invokeSingleChannel(
        page,
        appId,
        runtime,
        channel,
        buildChannelPayload(channel, { appId, role: "a", repeat }),
        "admin-gate-both-enabled",
      );
      const spec = CHANNEL_SPECS.find((entry) => entry.channel === channel);
      const sessionGate = channel === "nova:admin:users"
        && result.outcome === "rejected"
        && result.code === "PERMISSION_DENIED"
        && result.message?.includes("An administrator account is required");
      const typedBackendResult = result.outcome === "rejected"
        && result.code === "UNAVAILABLE";
      record(
        channel,
        "permission-and-admin-mode-enabled",
        result,
        (result.outcome === "resolved" && responseConformsToSpec(spec, result.value))
          || sessionGate
          || typedBackendResult,
        {
          outcome: "resolved with documented response, a later admin-session gate, or typed backend-unavailable error",
          responseKeys: spec.responseKeys,
          laterSessionGate: channel === "nova:admin:users",
        },
        appId,
      );
    }
    const malformedAdminSettings = await invokeSingleChannel(
      page,
      appId,
      runtime,
      "nova:admin:system",
      { action: "set", settings: null },
      "admin-malformed-settings",
    );
    record(
      "nova:admin:system",
      "malformed-admin-settings",
      malformedAdminSettings,
      malformedAdminSettings.outcome === "rejected"
        && malformedAdminSettings.code === "INVALID_ARGS",
      { outcome: "rejected", code: "INVALID_ARGS" },
      appId,
    );
  } catch (error) {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "ADMIN_GATE_SCENARIO_FAILED",
      appId,
      companionAppId,
      runtime,
      repeat,
      message: error.message,
      cdpTargets: await captureCdpTargets(report.runtime?.cdpPort || DEFAULT_CDP_PORT),
    });
  } finally {
    if (adminModeEnabled) {
      try {
        await setAdminModeFromHost(page, report, false);
        report.adminMode = await readAdminMode(page);
      } catch (error) {
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: "ADMIN_MODE_RESTORE_FAILED",
          runtime,
          message: error.message,
        });
      }
    }
    if (companionWindowId) {
      try {
        await closeProbe(page, companionWindowId);
      } catch (error) {
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: "ADMIN_PROBE_CLEANUP_FAILED",
          runtime,
          message: error.message,
        });
      }
    }
  }
  report.adminGateTests.push({
    appId,
    companionAppId,
    runtime,
    repeat,
    tests,
    status: tests.length === ADMIN_CHANNELS.length * 4 + 1
      && tests.every((test) => test.status === "pass")
      ? "pass"
      : "fail",
    timestamp: new Date().toISOString(),
  });
}

function startSystemDialogResponder(page, report) {
  let stopped = false;
  let responding = false;
  let confirmNextShare = true;
  const timer = setInterval(async () => {
    if (stopped || responding) return;
    responding = true;
    try {
      const permissionDeny = page.locator('button[data-action="deny"]:visible').last();
      if (report.permissionDialogIntent?.action !== "grant"
        && await withDeadline(() => permissionDeny.count(), 1000, "Find permission denial button")) {
        await permissionDeny.click();
        report.dialogActions.push({
          timestamp: new Date().toISOString(),
          action: "deny-permission",
          source: "real permission-prompt host DOM",
        });
        return;
      }
      if (report.dialogIntent?.holdForMs
        && Date.now() - Date.parse(report.dialogIntent.timestamp) < report.dialogIntent.holdForMs) {
        return;
      }
      const openWithDialog = page.locator("dialog.nova-open-with-dialog").last();
      if (await withDeadline(() => openWithDialog.count(), 1000, "Find production open-with dialog")) {
        const intent = report.dialogIntent;
        const buttons = openWithDialog.locator("form button");
        const action = intent?.action || "cancel";
        const button = action === "confirm" ? buttons.last() : buttons.first();
        await button.click();
        report.dialogActions.push({
          timestamp: new Date().toISOString(),
          action: action === "confirm" ? "confirm-open-with" : "cancel-open-with",
          ...(intent ? {
            appId: intent.appId,
            runtime: intent.runtime,
            channel: intent.channel,
            requestedAction: intent.action,
          } : {}),
          source: "real open-with <dialog> host DOM",
        });
        return;
      }
      if (report.dialogIntent?.channel === "nova:app:requestDefault") {
        const defaultDialog = page.locator(
          "#system-modal-root .modal-overlay[role='dialog']",
        ).last();
        if (await withDeadline(() => defaultDialog.count(), 1000, "Find default-app confirmation modal")) {
          const buttons = defaultDialog.locator(".modal-actions button");
          const action = report.dialogIntent.action;
          await (action === "confirm" ? buttons.last() : buttons.first()).click();
          report.dialogActions.push({
            timestamp: new Date().toISOString(),
            action: action === "confirm" ? "confirm-request-default" : "cancel-request-default",
            appId: report.dialogIntent.appId,
            runtime: report.dialogIntent.runtime,
            channel: report.dialogIntent.channel,
            requestedAction: action,
            source: "real ModalService host DOM",
          });
          return;
        }
      }
      const shareDialog = page.locator('[role="dialog"][aria-label="Share"]').last();
      if (await withDeadline(() => shareDialog.count(), 1000, "Find share sheet")) {
        const intent = report.dialogIntent;
        const action = intent?.action || (confirmNextShare ? "confirm" : "cancel");
        if (action === "confirm") {
          const copyButton = shareDialog.getByRole("button", { name: "Copy", exact: true });
          if (!await withDeadline(() => copyButton.count(), 1000, "Find share Copy action")) {
            throw new Error("Source-confirmed share sheet has no Copy action");
          }
          await copyButton.click();
          report.dialogActions.push({
            timestamp: new Date().toISOString(),
            action: "confirm-share-copy",
            ...(intent ? {
              appId: intent.appId,
              runtime: intent.runtime,
              channel: intent.channel,
              requestedAction: intent.action,
            } : {}),
            source: "real share-sheet host DOM",
          });
        } else {
          await page.keyboard.press("Escape");
          report.dialogActions.push({
            timestamp: new Date().toISOString(),
            action: "cancel-share",
            ...(intent ? {
              appId: intent.appId,
              runtime: intent.runtime,
              channel: intent.channel,
              requestedAction: intent.action,
            } : {}),
            source: "real share-sheet host DOM",
          });
        }
        if (!intent) confirmNextShare = !confirmNextShare;
        return;
      }
      const contextMenu = page.locator(".context-menu").last();
      if (await withDeadline(() => contextMenu.count(), 1000, "Find host context menu")) {
        const bounds = await contextMenu.boundingBox();
        const viewport = page.viewportSize();
        if (!bounds || !viewport) throw new Error("Host context-menu bounds are unavailable");
        const outsideX = bounds.x > 4
          ? Math.floor(bounds.x - 2)
          : Math.min(viewport.width - 1, Math.ceil(bounds.x + bounds.width + 2));
        const outsideY = bounds.y > 4
          ? Math.floor(bounds.y - 2)
          : Math.min(viewport.height - 1, Math.ceil(bounds.y + bounds.height + 2));
        await page.mouse.click(outsideX, outsideY);
        report.dialogActions.push({
          timestamp: new Date().toISOString(),
          action: "cancel-context-menu",
          source: "real host context-menu DOM",
        });
        return;
      }
      const systemDialog = page.locator("#system-modal-root .system-file-dialog").last();
      if (await withDeadline(() => systemDialog.count(), 1000, "Find SystemDialogs modal")) {
        const title = await systemDialog.locator(".system-file-dialog-title").innerText();
        const nameInput = systemDialog.locator(".system-file-dialog-footer input");
        const isSave = await nameInput.getAttribute("readonly") === null;
        const intent = report.dialogIntent;
        const action = intent?.action || (isSave ? "confirm" : "cancel");
        if (action === "cancel") {
          await systemDialog.locator(".system-file-dialog-footer button").first().click();
        } else if (isSave) {
          await nameInput.fill(intent?.fileName || `nova-ipc-e2e-${crypto.randomUUID()}.txt`);
          await systemDialog.locator(".system-file-dialog-footer button").last().click();
        } else {
          const item = systemDialog.getByLabel(intent?.fileName || "nova-ipc-e2e-host-open.txt", { exact: true });
          if (!await item.count()) return;
          await item.click();
          await systemDialog.locator(".system-file-dialog-footer button").last().click();
        }
        report.dialogActions.push({
          timestamp: new Date().toISOString(),
          title,
          action: action === "confirm" ? (isSave ? "confirm-save" : "confirm-open") : "cancel",
          ...(intent ? {
            appId: intent.appId,
            runtime: intent.runtime,
            channel: intent.channel,
            requestedAction: intent.action,
          } : {}),
          source: "real SystemDialogs host DOM",
        });
        return;
      }
      const appDialog = page.locator("#system-modal-root .nsec-overlay").last();
      if (!await withDeadline(() => appDialog.count(), 1000, "Find app file picker")) return;
      const title = await appDialog.locator("h3").innerText();
      const nameInput = appDialog.locator('input[type="text"]');
      const isSave = (await nameInput.count()) > 0;
      const buttons = appDialog.locator("button");
      const intent = report.dialogIntent;
      const action = intent?.action || (isSave ? "confirm" : "cancel");
      if (action === "cancel") {
        const buttonCount = await buttons.count();
        if (buttonCount < 1) throw new Error("App file picker has no Cancel button");
        await buttons.first().click();
      } else if (isSave) {
        await nameInput.fill(intent?.fileName || `nova-ipc-e2e-${crypto.randomUUID()}.txt`);
        await buttons.last().click();
      } else {
        if (!intent?.fileName) throw new Error("App picker confirm needs a requested filename");
        const item = appDialog.getByText(intent.fileName, { exact: true });
        if (!await item.count()) return;
        await item.click();
        await buttons.last().click();
      }
      report.dialogActions.push({
        timestamp: new Date().toISOString(),
        title,
        action: action === "confirm" ? (isSave ? "confirm-save" : "confirm-open") : "cancel",
        ...(intent ? {
          appId: intent.appId,
          runtime: intent.runtime,
          channel: intent.channel,
          requestedAction: intent.action,
        } : {}),
        source: "real app file-picker host DOM",
      });
    } catch (error) {
      if (report.dialogIntent && !report.dialogIntent.responderError) {
        report.dialogIntent.responderError = error.message;
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: "DIALOG_RESPONDER_FAILED",
          ...report.dialogIntent,
          message: error.message,
        });
      }
      report.dialogActions.push({
        timestamp: new Date().toISOString(),
        action: "responder-error",
        message: error.message,
        ...(report.dialogIntent ? {
          appId: report.dialogIntent.appId,
          runtime: report.dialogIntent.runtime,
          channel: report.dialogIntent.channel,
          requestedAction: report.dialogIntent.action,
        } : {}),
      });
    } finally {
      responding = false;
    }
  }, 250);
  timer.unref();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

async function reloadProbe(page, appId, runtime, selector) {
  await page.evaluate(({ appId: id, runtime: guestRuntime, guestSelector: guest }) => {
    const state = window.__NOVA_IPC_E2E__;
    state.messages = state.messages.filter((entry) => entry.data?.appId !== id);
    const element = document.querySelector(guest);
    if (!element) throw new Error(`Guest disappeared before reload: ${id}`);
    if (guestRuntime === "iframe") element.contentWindow.location.reload();
    else if (typeof element.reload === "function") element.reload();
    else throw new Error("Chromium webview.reload is unavailable");
  }, { appId, runtime, selector });
}

async function runForProbe(
  page,
  report,
  packages,
  runtime,
  role,
  channels,
  repeat,
  revocationServer,
  webSocketProbeServer,
) {
  const appId = `com.example.nova-ipc-e2e.${role}.${runtime}`;
  const folderName = `com.example.nova-ipc-e2e-${role}-${runtime}`;
  await installProbe(page, packages.get(folderName), appId);
  const launched = await launchProbe(page, appId, runtime);
  const loaded = await waitForProbeMessage(page, appId, runtime, "loaded", 15_000);
  const isolation = loaded.data.detail?.isolation;
  assert.ok(isolation, `${appId} did not report its isolation observations`);
  if (runtime === "iframe") {
    assert.equal(loaded.origin, "null", "iframe guest must have an opaque origin");
    assert.equal(isolation.origin, "null", "iframe location.origin must be opaque");
    assert.equal(isolation.parentIsSelf, false, "iframe must not alias its parent window");
    assert.equal(isolation.parentDom, "SecurityError", "iframe must not access the host DOM");
    assert.equal(isolation.storage, "SecurityError", "iframe must not access parent storage");
    const frameUrl = await page.locator(launched.selector).evaluate((frame) => frame.src);
    const cspResponse = report.appOriginResponses.find((entry) => entry.url === frameUrl);
    assert.ok(cspResponse, `No app-origin response was captured for ${frameUrl}`);
    assert.equal(cspResponse.status, 200, `iframe app-origin response failed: ${frameUrl}`);
    assert.match(
      cspResponse.csp || "",
      /^sandbox allow-scripts allow-forms allow-modals(?:;|$)/,
      `iframe app-origin response is missing its source-defined CSP sandbox: ${frameUrl}`,
    );
    for (const phase of ["host-port-message", "claim-port-ack"]) {
      const handshake = await waitForIframeHandshake(page, appId, phase, 5000);
      assert.equal(handshake.origin, "null", `${phase} must originate from the opaque iframe origin`);
      report.transport.push({
        appId,
        runtime,
        repeat,
        phase,
        timestamp: handshake.timestamp,
        origin: handshake.origin,
      });
    }
    const duringHandshake = await waitForTransportMessage(
      page,
      appId,
      "handshake-call-result",
      5000,
    );
    assert.equal(duringHandshake.origin, "null");
    assert.equal(
      duringHandshake.data.outcome,
      "resolved",
      `iframe IPC call during claim-port handshake ${duringHandshake.data.outcome}: ${duringHandshake.data.code || ""}`,
    );
    validateSmokeResult("nova:locale:get", {
      channel: "nova:locale:get",
      outcome: duringHandshake.data.outcome,
      value: duringHandshake.data.value,
      latencyMs: 0,
    });
    report.transport.push({
      appId,
      runtime,
      repeat,
      phase: duringHandshake.data.phase,
      timestamp: duringHandshake.data.timestamp,
      requestId: duringHandshake.data.requestId,
      outcome: duringHandshake.data.outcome,
      origin: duringHandshake.origin,
    });
  } else {
    assert.equal(isolation.parentIsSelf, true, "webview guest must not reference the OS window");
    assert.equal(isolation.parentDom, "same-document", "webview guest parent should be its own document");
    assert.equal(isolation.storage, "available", "webview guest storage partition is unavailable");
    assert.match(isolation.csp || "", /default-src\s+'self'/i, "webview guest CSP meta is missing");
  }
  report.transport.push({
    appId,
    runtime,
    repeat,
    phase: "loaded",
    timestamp: loaded.timestamp,
    isolation: loaded.data.detail?.isolation || null,
    novaIpcType: loaded.data.detail?.novaIpcType || null,
    guestOrigin: loaded.origin || null,
    handshake: runtime === "iframe"
      ? "observed opaque-origin host-port and claim-port-ack postMessages; IPC response verifies transferred-port round trip"
      : "isolated transport console-message request; resolved IPC verifies host dispatch and executeScript reply",
  });
  if (role === "a" && channels.length > SMOKE_CHANNELS.length) {
    const requiredPermissions = [...new Set(channels.flatMap((channel) =>
      CHANNEL_SPECS.find((spec) => spec.channel === channel)?.requiredPermissions || []))];
    for (const permission of requiredPermissions) {
      if ((runtime === "iframe" && IFRAME_INCOMPATIBLE_PERMISSIONS.has(permission))
        || NEVER_AUTO_GRANT_PERMISSIONS.has(permission)
        || (permission.startsWith("admin:")
          && report.adminMode?.adminEnabled === false)) {
        report.permissions.push({
          appId,
          runtime,
          repeat,
          permission,
          outcome: "not-requested",
          reason: runtime === "iframe" && IFRAME_INCOMPATIBLE_PERMISSIONS.has(permission)
            ? "Expected iframe denial for source-documented webview-only permission."
            : permission.startsWith("admin:")
              ? "Machine admin mode is disabled in this fresh profile; no administrator session is available to isolate the permission gate."
              : "High-risk permission is not auto-granted by the E2E harness.",
        });
        continue;
      }
      report.permissions.push({
        ...await grantPermissionThroughUi(page, report, appId, runtime, permission),
        repeat,
      });
    }
  }
  if (role === "a") {
    const immediate = await waitForProbeMessage(
      page,
      appId,
      runtime,
      "load-immediate",
      5000,
    );
    report.transport.push({
      appId,
      runtime,
      repeat,
      phase: "immediate-load-call",
      timestamp: immediate.timestamp,
      result: immediate.data.detail,
    });
    validateSmokeResult("nova:locale:get", immediate.data.detail);
    if (runtime === "webview") {
      const isolatedRequests = await page.evaluate((id) =>
        (window.__NOVA_IPC_E2E__?.transport || [])
          .filter((entry) => entry.appId === id && entry.type === "nova:locale:get"),
      appId);
      assert.ok(
        isolatedRequests.length > 0,
        "No isolated-world IPC console-message was observed for the immediate call",
      );
      report.transport.push(...isolatedRequests.map((entry) => ({
        appId,
        runtime,
        repeat,
        phase: entry.phase,
        timestamp: entry.timestamp,
        channel: entry.type,
        requestId: entry.requestId,
      })));
    }
    const afterTurn = await waitForProbeMessage(
      page,
      appId,
      runtime,
      "load-after-turn",
      5000,
    );
    validateSmokeResult("nova:locale:get", afterTurn.data.detail);
    report.transport.push({
      appId,
      runtime,
      repeat,
      phase: "handshake-queued-call-after-turn",
      timestamp: afterTurn.timestamp,
      result: afterTurn.data.detail,
    });
  }
  if (role === "a" && repeat === 1 && channels.length > SMOKE_CHANNELS.length) {
    const teardownContext = {
      appId,
      runtime,
      repeat,
      callerWindowId: launched.windowId,
    };
    for (const teardownAction of ["close", "reload"]) {
      await probeInFlightAppTeardown(page, report, teardownContext, teardownAction);
    }
  }
  const finalChannels = channels.filter((channel) => channel === CLOSE_WINDOW_CHANNEL);
  const ordinaryChannels = channels.filter((channel) => channel !== CLOSE_WINDOW_CHANNEL);
  if (ordinaryChannels.length) {
    await probeChannels(page, report, {
      appId,
      runtime,
      role,
      channels: ordinaryChannels,
      repeat,
    });
  }
  if (role === "a"
    && repeat === 1
    && channels.includes("nova:data:restore")) {
    await probeAppScopedDataRestore(page, report, { appId, runtime, repeat });
  }
  if (role === "a" && repeat === 1 && channels.includes("nova:appearance:set")) {
    await probeAppearanceRateLimit(page, report, { appId, runtime, repeat });
  }
  if (role === "a"
    && repeat === 1
    && channels.includes("nova:dialog:save")) {
    await probeRootPermissionGate(page, report, { appId, runtime, repeat });
    await probeMalformedPayloadContracts(page, report, { appId, runtime, role, repeat });
    await probeSubscriptionQuotas(page, report, { appId, runtime, repeat });
    await probeFilesystemWatcherQuota(page, report, { appId, runtime, repeat });
    await probeRegistryQuotas(page, report, { appId, runtime, repeat });
    await probeAlarmAndSecretQuotas(page, report, { appId, runtime, repeat });
    await probeNotificationRateLimits(page, report, { appId, runtime, repeat });
    await probeNotificationChannelQuota(page, report, { appId, runtime, repeat });
    await probeOpenAndLaunchRateLimits(page, report, { appId, runtime, repeat });
    if (webSocketProbeServer) {
      await probeWebSocketQuotas(page, report, { appId, runtime, repeat }, webSocketProbeServer);
    }
    await probeDialogPaths(page, report, { appId, runtime, repeat });
    await probeOpenWithAndDefaultPaths(page, report, { appId, runtime, repeat });
  }
  if (role === "b"
    && repeat === 1
    && channels.includes("nova:dialog:save")) {
    await probePermissionPromptRateLimit(page, report, { appId, runtime, repeat });
    await probeMalformedPayloadContracts(page, report, { appId, runtime, role, repeat });
  }
  if (!channels.every((channel) => SMOKE_CHANNELS.includes(channel))) {
    await probeConcurrentCalls(page, report, { appId, runtime, role, repeat });
    if (role === "a" && repeat === 1) {
      await probeStorageIsolation(page, packages, report, {
        appId,
        runtime,
        repeat,
        windowId: launched.windowId,
      });
    }
  }
  if (role === "b" && channels.length > SMOKE_CHANNELS.length) {
    await probeAuxiliaryIpcSurfaces(page, report, { appId, runtime, repeat });
  }
  if (role === "a"
    && repeat === report.repeatCount
    && channels.includes("nova:admin:apps")) {
    await probeAdminGateOrdering(page, packages, report, { appId, runtime, repeat });
  }
  if (role === "a"
    && repeat === report.repeatCount
    && channels.includes("nova:net:fetch")
    && revocationServer) {
    await probePermissionRevocation(page, report, revocationServer, { appId, runtime, repeat });
  }
  await reloadProbe(page, appId, runtime, launched.selector);
  const reloaded = await waitForProbeMessage(page, appId, runtime, "loaded", 15_000);
  report.transport.push({
    appId,
    runtime,
    repeat,
    phase: "reload-loaded",
    timestamp: reloaded.timestamp,
    origin: reloaded.origin || null,
  });
  if (role === "a") {
    const reloadCall = await waitForProbeMessage(
      page,
      appId,
      runtime,
      "load-immediate",
      5000,
    );
    validateSmokeResult("nova:locale:get", reloadCall.data.detail);
    report.transport.push({
      appId,
      runtime,
      repeat,
      phase: "reload-immediate-call",
      timestamp: reloadCall.timestamp,
      result: reloadCall.data.detail,
    });
  }
  if (finalChannels.length) {
    await probeChannels(page, report, {
      appId,
      runtime,
      role,
      channels: finalChannels,
      repeat,
    });
  }
  report.guestConsole.push(...await page.evaluate((id) =>
    (window.__NOVA_IPC_E2E__?.guestConsole || []).filter((entry) => entry.appId === id),
  appId));
  if (!finalChannels.length) await closeProbe(page, launched.windowId);
}

async function probeIframeWatchdogRestart(state, report, packages, {
  chromium,
  cdpPort,
  logPaths,
  writeReport,
}) {
  const victims = [
    { appId: "com.example.nova-ipc-e2e.a.iframe", folder: "com.example.nova-ipc-e2e-a-iframe" },
    { appId: "com.example.nova-ipc-e2e.b.iframe", folder: "com.example.nova-ipc-e2e-b-iframe" },
    { appId: "com.example.nova-ipc-e2e.c.iframe", folder: "com.example.nova-ipc-e2e-c-iframe" },
    { appId: "com.example.nova-ipc-e2e.d.iframe", folder: "com.example.nova-ipc-e2e-d-iframe" },
  ];
  try {
    state.stopDialogResponder?.();
    state.stopDialogResponder = null;
    for (const victim of victims.slice(2)) {
      await installProbe(state.page, packages.get(victim.folder), victim.appId);
    }

    for (const [index, victim] of victims.entries()) {
      const terminal = index === victims.length - 1;
      const scenario = {
        appId: victim.appId,
        runtime: "iframe",
        restartNumber: index + 1,
        terminalRestartLimitProbe: terminal,
        startedAt: new Date().toISOString(),
        status: "fail",
        phases: [],
      };
      report.hangScenarios.push(scenario);
      try {
        for (const previous of victims.slice(0, index)) {
          const blocked = await launchProbe(state.page, previous.appId, "webview");
          const actualRuntime = await state.page.locator(blocked.selector)
            .getAttribute("data-runtime");
          assert.equal(actualRuntime, "webview", `${previous.appId} was not blocklisted after watchdog restart`);
          scenario.phases.push({
            phase: "prior-suspect-blocklisted",
            appId: previous.appId,
            timestamp: new Date().toISOString(),
            observedRuntime: actualRuntime,
            status: "pass",
          });
          await closeProbe(state.page, blocked.windowId);
        }

        const hungLaunch = await launchProbe(state.page, victim.appId, "iframe");
        await waitForProbeMessage(state.page, victim.appId, "iframe", "loaded", 15_000);
        const frame = state.page.locator(hungLaunch.selector);
        await frame.evaluate((element) => element.contentWindow.postMessage({
          marker: "__NOVA_IPC_E2E__",
          kind: "e2e-hang",
          action: "silence-heartbeat",
        }, "*"));
        const silenced = await waitForHangPhase(
          state.page,
          victim.appId,
          "heartbeat-silenced",
          5000,
        );
        scenario.phases.push({
          phase: "heartbeat-silenced",
          timestamp: silenced.timestamp,
          status: "pass",
        });

        await withDeadline(
          () => state.page.locator('[role="alertdialog"][data-nova-not-responding]')
            .waitFor({ state: "visible", timeout: 15_000 }),
          15_500,
          "Wait for the production iframe not-responding alertdialog",
        );
        scenario.phases.push({
          phase: "host-flagged-not-responding",
          timestamp: new Date().toISOString(),
          selector: '[role="alertdialog"][data-nova-not-responding]',
          status: "pass",
        });

        state.stopDialogResponder?.();
        state.stopDialogResponder = null;
        await frame.evaluate((element) => element.contentWindow.postMessage({
          marker: "__NOVA_IPC_E2E__",
          kind: "e2e-hang",
          action: "busy-loop",
          durationMs: 10_000,
        }, "*"));
        const busyLoop = await waitForHangPhase(
          state.page,
          victim.appId,
          "busy-loop-started",
          3000,
        );
        scenario.phases.push({
          phase: "real-iframe-busy-loop-started",
          timestamp: busyLoop.timestamp,
          durationMs: busyLoop.data.detail.durationMs,
          status: "pass",
        });
        await waitForCdpUnavailable(cdpPort, 25_000);
        scenario.phases.push({
          phase: "watchdog-terminated-nwjs",
          timestamp: new Date().toISOString(),
          status: "pass",
        });

        if (terminal) {
          await assertCdpStaysUnavailable(cdpPort, 12_000);
          scenario.phases.push({
            phase: "restart-limit-reached-no-relaunch",
            timestamp: new Date().toISOString(),
            restartCount: 3,
            status: "pass",
          });
          report.runtime.watchdogRestartLimitReached = true;
        } else {
          const version = await waitForCdpEndpoint(cdpPort, Date.now() + 60_000);
          try { await state.browser.close(); } catch {}
          state.browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
          state.page = await findHostPage(state.browser, 60_000);
          attachPageDiagnostics(state.page, report, logPaths);
          await withDeadline(
            () => state.page.waitForFunction(
              () => typeof MyAppsManager !== "undefined"
                && typeof WM !== "undefined"
                && typeof AppRegistry !== "undefined",
              { timeout: 60_000 },
            ),
            61_000,
            "Wait for host services after the watchdog restart",
          );
          await instrumentHost(state.page);
          report.adminMode = await readAdminMode(state.page);
          state.stopDialogResponder = startSystemDialogResponder(state.page, report);
          report.runtime.watchdogRestartCount = (report.runtime.watchdogRestartCount || 0) + 1;
          report.runtime.lastRestartVersion = version.Browser || null;
          scenario.phases.push({
            phase: "cdp-reconnected-after-watchdog-restart",
            timestamp: new Date().toISOString(),
            nwVersion: version.Browser || null,
            status: "pass",
          });
        }
        scenario.status = "pass";
      } catch (error) {
        scenario.message = error.message;
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: terminal ? "IFRAME_WATCHDOG_RESTART_LIMIT" : "IFRAME_WATCHDOG_SCENARIO",
          appId: victim.appId,
          runtime: "iframe",
          restartNumber: index + 1,
          message: error.message,
          phases: scenario.phases,
          hostConsole: report.hostConsole.slice(-30),
          guestConsole: report.guestConsole.slice(-30),
          cdpTargets: await captureCdpTargets(cdpPort),
        });
        throw error;
      } finally {
        scenario.completedAt = new Date().toISOString();
        writeReport();
      }

      if (index === 2) {
        for (const targetRuntime of ["webview", "iframe"]) {
          await probeSacrificialAppUninstall(
            state.page,
            report,
            targetRuntime,
            "webview",
          );
          writeReport();
        }
      }
    }
    report.notApplicableChecks.push({
      scenario: "typed IPC result across watchdog process termination",
      status: "not-applicable",
      reason: "A watchdog restart destroys the entire NW.js process and every guest JavaScript realm; no caller remains to observe a Promise rejection. The test verifies process termination, restart count, blocklisting, and that the job does not hang.",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    report.runtimeFailures.push({
      timestamp: new Date().toISOString(),
      code: "IFRAME_WATCHDOG_SEQUENCE",
      message: error.message,
      hostConsole: report.hostConsole.slice(-30),
      guestConsole: report.guestConsole.slice(-30),
      cdpTargets: await captureCdpTargets(cdpPort),
    });
    throw error;
  } finally {
    writeReport();
  }
}

async function run() {
  const rawArgs = process.argv.slice(2);
  const smoke = rawArgs.includes("--smoke");
  const repeatsArg = Number.parseInt(process.env.NBOSP_IPC_E2E_REPEATS || "1", 10);
  const repeats = Number.isSafeInteger(repeatsArg) && repeatsArg > 0 ? repeatsArg : 1;
  const args = rawArgs.filter((argument) => argument !== "--smoke");
  const [binaryArg, packageDirArg, reportArg] = args;
  assert.ok(
    binaryArg && packageDirArg && reportArg,
    "Usage: test-nw-ipc-e2e.mjs [--smoke] <NW.js binary> <OS package directory> <report.json>",
  );

  const binaryPath = path.resolve(binaryArg);
  const packageDir = path.resolve(packageDirArg);
  const reportPath = path.resolve(reportArg);
  assert.ok(fs.existsSync(binaryPath), `NW.js binary not found: ${binaryPath}`);
  assert.ok(fs.existsSync(packageDir), `OS package directory not found: ${packageDir}`);
  const cdpPort = Number.parseInt(
    process.env.NBOSP_IPC_E2E_CDP_PORT || String(DEFAULT_CDP_PORT),
    10,
  );
  assert.ok(Number.isInteger(cdpPort) && cdpPort > 0 && cdpPort < 65536);
  await reserveCdpPort(cdpPort);

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "nbosp-ipc-e2e-"));
  const runtimeDir = path.join(tempRoot, "runtime");
  const profileDir = path.join(tempRoot, "profile");
  const downloadsDir = path.join(profileDir, "Downloads");
  const report = newReport({ binaryPath, packageDir, repeats, smoke, tempRoot });
  report.inputs.profileDir = profileDir;
  const logPaths = {
    host: path.join(tempRoot, "host-console.log"),
    guest: path.join(tempRoot, "guest-console.log"),
    stdout: path.join(tempRoot, "nw-stdout.log"),
    stderr: path.join(tempRoot, "nw-stderr.log"),
  };
  const artifactLogPaths = {
    host: `${reportPath}.host-console.log`,
    guest: `${reportPath}.guest-console.log`,
    stdout: `${reportPath}.nw-stdout.log`,
    stderr: `${reportPath}.nw-stderr.log`,
  };
  report.logs = artifactLogPaths;
  report.hostConsole = [];
  report.guestConsole = [];
  report.nwStdout = [];
  report.nwStderr = [];
  let child;
  let runtimeBinary;
  let browser;
  let page;
  let revocationServer;
  let webSocketProbeServer;
  let stopDialogResponder;
  let globalTimer;
  let timedOut = false;

  const writeReport = () => writeJson(reportPath, summarizeReport(report));
  const stopChild = async () => {
    if (!child || child.exitCode !== null) return;
    child.kill("SIGTERM");
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      delay(5000),
    ]);
    if (child.exitCode === null) child.kill("SIGKILL");
  };

  try {
    globalTimer = setTimeout(() => {
      timedOut = true;
      child?.kill("SIGTERM");
      void stopProfileNwProcesses(profileDir, runtimeBinary).catch((error) => {
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: "NWJS_TIMEOUT_CLEANUP_FAILED",
          message: error.message,
        });
      });
    }, smoke ? 8 * 60 * 1000 : GLOBAL_TIMEOUT_MS);
    globalTimer.unref();
    const packages = packProbePackages(tempRoot);
    if (!smoke) {
      revocationServer = await startRevocationServer();
      webSocketProbeServer = await startWebSocketProbeServer();
    }
    runtimeBinary = copyRuntime(binaryPath, runtimeDir);
    fs.mkdirSync(path.join(profileDir, ".config"), { recursive: true });
    fs.mkdirSync(downloadsDir, { recursive: true });
    fs.writeFileSync(
      path.join(downloadsDir, "nova-ipc-e2e-host-open.txt"),
      "Nova IPC E2E host picker fixture\n",
    );
    fs.writeFileSync(
      path.join(profileDir, ".config", "user-dirs.dirs"),
      'XDG_DOWNLOAD_DIR="$HOME/Downloads"\n',
    );
    child = spawn(
      runtimeBinary,
      [
        "--disable-gpu",
        "--no-sandbox",
        `--user-data-dir=${profileDir}`,
        `--remote-debugging-port=${cdpPort}`,
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-audio-capture",
        "--use-fake-device-for-video-capture",
        packageDir,
      ],
      {
        cwd: runtimeDir,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          HOME: profileDir,
          USERPROFILE: profileDir,
          XDG_CONFIG_HOME: path.join(profileDir, ".config"),
          XDG_DATA_HOME: path.join(profileDir, ".local", "share"),
        },
      },
    );
    appendStream(child.stdout, logPaths.stdout, (chunk) => {
      report.nwStdout.push(chunk);
      if (report.nwStdout.length > 200) report.nwStdout.shift();
    });
    appendStream(child.stderr, logPaths.stderr, (chunk) => {
      report.nwStderr.push(chunk);
      if (report.nwStderr.length > 200) report.nwStderr.shift();
    });
    const version = await waitForCdp(
      cdpPort,
      child,
      Date.now() + (smoke ? 60_000 : 90_000),
    );
    const { chromium } = await import("playwright-core");
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
    report.runtime = {
      platform: process.platform,
      arch: process.arch,
      nwVersion: version.Browser || null,
      userAgent: version["User-Agent"] || null,
      cdpPort,
    };
    const deadline = Date.now() + (smoke ? 60_000 : 90_000);
    while (Date.now() < deadline && !page) {
      if (child.exitCode !== null) throw new Error(`NW.js exited (${child.exitCode}) during startup`);
      for (const candidate of browser.contexts().flatMap((context) => context.pages())) {
        try {
          const location = await candidate.evaluate(() => ({
            host: location.hostname,
            port: location.port,
          }));
          if (location.host === "localhost" && location.port === "3003") {
            page = candidate;
            break;
          }
        } catch {}
      }
      if (!page) await delay(250);
    }
    assert.ok(page, "Could not find the OS page at localhost:3003 through CDP");
    page.on("response", (response) => {
      const url = new URL(response.url());
      const csp = response.headers()["content-security-policy"] || null;
      if (url.hostname === "127.0.0.1" && csp?.startsWith("sandbox allow-scripts ")) {
        report.appOriginResponses.push({
          url: response.url(),
          status: response.status(),
          csp,
          timestamp: new Date().toISOString(),
        });
      }
    });
    page.on("console", (message) => {
      const item = `${new Date().toISOString()} ${message.type()}: ${message.text()}`;
      report.hostConsole.push(item);
      fs.appendFileSync(logPaths.host, `${item}\n`);
    });
    page.on("pageerror", (error) => {
      const item = `${new Date().toISOString()} pageerror: ${error.stack || error.message}`;
      report.hostConsole.push(item);
      fs.appendFileSync(logPaths.host, `${item}\n`);
    });
    await withDeadline(
      () => page.waitForFunction(
        () => typeof MyAppsManager !== "undefined"
          && typeof WM !== "undefined"
          && typeof AppRegistry !== "undefined",
        { timeout: 60_000 },
      ),
      61_000,
      "Wait for OS app-manager services",
    );
    await instrumentHost(page);
    report.adminMode = await readAdminMode(page);
    stopDialogResponder = startSystemDialogResponder(page, report);

    const channels = smoke
      ? SMOKE_CHANNELS
      : CHANNEL_SPECS.map((spec) => spec.channel);
    const activeRuntimes = ["webview", "iframe"];
    for (let repeat = 1; repeat <= (smoke ? 1 : repeats); repeat += 1) {
      for (const runtime of activeRuntimes) {
        const order = smoke ? channels : shuffle(channels);
        await runForProbe(
          page, report, packages, runtime, "a", order, repeat,
          revocationServer, webSocketProbeServer,
        );
        await runForProbe(
          page, report, packages, runtime, "b", order, repeat,
          revocationServer, webSocketProbeServer,
        );
        writeReport();
      }
      if (!smoke && repeat === 1) {
        await probeInFlightAppUninstall(page, report);
        const uninstallDriverId = "com.example.nova-ipc-e2e.a.webview";
        const uninstallDriverExists = await page.evaluate((id) =>
          Boolean(AppRegistry?.getApp?.(id)),
        uninstallDriverId);
        if (!uninstallDriverExists) {
          await installProbe(
            page,
            packages.get("com.example.nova-ipc-e2e-a-webview"),
            uninstallDriverId,
          );
        }
        const driverLaunch = await launchProbe(page, uninstallDriverId, "webview");
        await waitForProbeMessage(page, uninstallDriverId, "webview", "loaded", 15_000);
        if (!uninstallDriverExists) {
          for (const permission of ["apps:communicate", "system:apps"]) {
            report.permissions.push(await grantPermissionThroughUi(
              page,
              report,
              uninstallDriverId,
              "webview",
              permission,
            ));
          }
        }
        await probeBadgeRateLimit(page, report, {
          appId: uninstallDriverId,
          runtime: "webview",
          repeat,
        });
        await probeAppIpcRateLimits(page, report, {
          appId: uninstallDriverId,
          runtime: "webview",
          repeat,
        });
        await closeProbe(page, driverLaunch.windowId);

        const iframeDriverId = "com.example.nova-ipc-e2e.a.iframe";
        const iframeDriverLaunch = await launchProbe(page, iframeDriverId, "iframe");
        await waitForProbeMessage(page, iframeDriverId, "iframe", "loaded", 15_000);
        await probeBadgeRateLimit(page, report, {
          appId: iframeDriverId,
          runtime: "iframe",
          repeat,
        });
        await probeAppIpcRateLimits(page, report, {
          appId: iframeDriverId,
          runtime: "iframe",
          repeat,
        });
        await closeProbe(page, iframeDriverLaunch.windowId);
        writeReport();
      }
    }

    if (!smoke) {
      await probeHostOnlySystemActions(page, report, packages);
      writeReport();
      const runtimeState = { browser, page, child, stopDialogResponder };
      await probeIframeWatchdogRestart(runtimeState, report, packages, {
        chromium,
        cdpPort,
        logPaths,
        writeReport,
      });
      browser = runtimeState.browser;
      page = runtimeState.page;
      stopDialogResponder = runtimeState.stopDialogResponder;

      for (const row of report.channels) {
        if (row.outcomes.length === repeats * 2) continue;
        row.outcomes.push({
          status: "fail",
          outcome: "not-exercised",
          code: "NOT_EXERCISED",
          message: `Expected ${repeats * 2} granted/denied runs, observed ${row.outcomes.length}`,
          completedAt: new Date().toISOString(),
        });
      }
    }

    report.cdpTargets = await captureCdpTargets(cdpPort);
    report.status = report.runtimeFailures.length
      || report.channels.some((row) => row.outcomes.some((outcome) => outcome.status === "fail"))
      ? "failed"
      : report.skips.length
        ? "passed-with-skips"
        : "passed";
    if (timedOut) {
      report.status = "failed";
      throw new Error("Global NW.js IPC E2E deadline elapsed");
    }
  } catch (error) {
    report.status = "failed";
    let cdpTargets = [];
    try {
      cdpTargets = (await httpJson(`http://127.0.0.1:${cdpPort}/json/list`))
        .map((target) => ({ id: target.id, type: target.type, title: target.title, url: target.url }));
    } catch {}
    recordFailure(report, error, cdpTargets);
  } finally {
    clearTimeout(globalTimer);
    stopDialogResponder?.();
    if (page) {
      try {
        report.guestConsole = await withDeadline(
          () => page.evaluate(() => window.__NOVA_IPC_E2E__?.guestConsole || []),
          1000,
          "Capture guest console",
        );
      } catch (error) {
        report.guestConsole.push({
          timestamp: new Date().toISOString(),
          captureError: error.message,
        });
      }
    }
    try { await browser?.close(); } catch {}
    await stopChild();
    try {
      await stopProfileNwProcesses(profileDir, runtimeBinary);
    } catch (error) {
      report.runtimeFailures.push({
        timestamp: new Date().toISOString(),
        code: "NWJS_CLEANUP_FAILED",
        message: error.message,
      });
    }
    if (revocationServer) {
      try {
        await revocationServer.close();
      } catch (error) {
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: "REVOCATION_SERVER_CLEANUP",
          message: error.message,
        });
      }
    }
    if (webSocketProbeServer) {
      try {
        await webSocketProbeServer.close();
      } catch (error) {
        report.runtimeFailures.push({
          timestamp: new Date().toISOString(),
          code: "WEBSOCKET_PROBE_SERVER_CLEANUP",
          message: error.message,
        });
      }
    }
    report.completedAt = new Date().toISOString();
    summarizeReport(report);
    if (report.status !== "failed" && report.failures.length) report.status = "failed";
    if (report.status !== "failed" && report.skips.length) {
      report.status = "passed-with-skips";
    }
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    const guestLog = report.guestConsole.map((entry) => JSON.stringify(entry)).join("\n");
    const logContents = {
      host: fs.existsSync(logPaths.host) ? fs.readFileSync(logPaths.host, "utf8") : "",
      guest: guestLog ? `${guestLog}\n` : "",
      stdout: fs.existsSync(logPaths.stdout) ? fs.readFileSync(logPaths.stdout, "utf8") : "",
      stderr: fs.existsSync(logPaths.stderr) ? fs.readFileSync(logPaths.stderr, "utf8") : "",
    };
    for (const [name, file] of Object.entries(artifactLogPaths)) {
      fs.writeFileSync(file, logContents[name]);
    }
    writeReport();
    appendSummary(report);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
  if (report.status === "failed") {
    console.error(JSON.stringify({
      status: report.status,
      mode: report.mode,
      failures: report.failures,
      transport: report.transport,
      cdpTargets: report.cdpTargets || [],
      logs: report.logs,
    }, null, 2));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      status: report.status,
      mode: report.mode,
      repeatCount: report.repeatCount,
      channels: CHANNEL_SPECS.length,
      runtimes: ["webview", "iframe"],
      skippedChecks: report.skips.length,
      report: reportPath,
      logs: report.logs,
    }, null, 2));
  }
}

if (process.argv.includes("--syntax-only")) {
  syntaxOnly();
} else {
  assertSpecCoverage();
  validateFixtures();
  await run();
}
