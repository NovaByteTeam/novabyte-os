'use strict';

// Second origin for iframe-runtime apps.
//
// Apps that opt into runtime "iframe" are served from https://127.0.0.1:<port>
// while the OS page lives on https://localhost:3003. Chromium treats those as
// different sites, and the NW.js node-remote pattern (https://localhost:*) does
// not match this origin, so nothing served here can reach Node or the host DOM.
// This server only serves files registered with runtime "iframe", GET/HEAD only,
// and has no access to any OS API.

const https = require('https');

const APP_ORIGIN_HOST = '127.0.0.1';

function buildAppCsp(hostOrigin) {
  return [
    'sandbox allow-scripts allow-forms allow-modals',
    "default-src 'none'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    "connect-src 'self'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    `frame-ancestors ${hostOrigin}`,
  ].join('; ');
}

function createAppOrigin({ registry, normalizePath, mime, getHostOrigin }) {
  const state = { origin: null, server: null };

  function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    let parts;
    try {
      parts = new URL(req.url, 'https://app-origin.invalid').pathname.split('/').map(decodeURIComponent);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const key = parts[1];
    const filePath = parts.slice(2).join('/') || 'index.html';
    const entry = typeof key === 'string' && /^sandbox_[\w.-]+$/.test(key) ? registry.get(key) : null;
    // Only the per-launch session key serves here. The stable alias key points at
    // the same entry object, and is deliberately not reachable on this origin.
    if (!entry || entry.runtime !== 'iframe' || entry.registeredBy !== key || filePath.includes('\0')) {
      res.writeHead(404).end();
      return;
    }
    entry.lastAccess = Date.now();
    const exact = Object.prototype.hasOwnProperty.call(entry.files, filePath);
    const normalized = normalizePath(filePath);
    const data = exact ? entry.files[filePath] : entry.normalizedFiles.get(normalized);
    if (typeof data !== 'string') {
      res.writeHead(404).end();
      return;
    }
    const ext = filePath.split('.').pop().toLowerCase();
    res.writeHead(200, {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'Content-Security-Policy': buildAppCsp(getHostOrigin()),
      // No <webview> permissionrequest gate covers this runtime, and NW.js grants
      // its own pages device access by default, so let Chromium enforce the
      // documented rule: device APIs are not available in the iframe runtime
      // (apps that hold a device permission run in a webview instead).
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), display-capture=()',
      // A sandboxed document has origin "null", so module scripts and fetch() of
      // its own files are cross-origin and need this.
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(req.method === 'HEAD' ? undefined : Buffer.from(data, 'base64'));
  }

  function start(tlsOptions, port) {
    return new Promise((resolve) => {
      const server = https.createServer(tlsOptions, handler);
      server.once('error', (error) => {
        console.warn(`[AppOrigin] iframe runtime unavailable: ${error.message}`);
        resolve(null);
      });
      server.listen(port, APP_ORIGIN_HOST, () => {
        state.server = server;
        state.origin = `https://${APP_ORIGIN_HOST}:${port}`;
        console.log(`[AppOrigin] serving iframe-runtime apps on ${state.origin}`);
        resolve(state.origin);
      });
    });
  }

  function close() {
    try { state.server?.close(); } catch (_) {}
    state.server = null;
    state.origin = null;
  }

  return { state, start, close, handler };
}

module.exports = { createAppOrigin, buildAppCsp };
