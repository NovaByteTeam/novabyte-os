import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

// App-facing API audit — the app guide documents that camera, microphone and
// geolocation are "not available in the iframe runtime". The <webview>
// permissionrequest gate does not cover this runtime, so the origin that
// serves iframe-runtime documents must have Chromium itself refuse them.

const require = createRequire(import.meta.url);
const { createAppOrigin } = require('../../server/core/app-origin.js');

const KEY = 'sandbox_app.origin-test';
const FILES = { 'index.html': Buffer.from('<!doctype html><title>App</title>').toString('base64') };

function makeOrigin() {
  const registry = new Map([[KEY, {
    runtime: 'iframe', registeredBy: KEY, files: FILES, normalizedFiles: new Map(), lastAccess: 0,
  }]]);
  return createAppOrigin({
    registry,
    normalizePath: value => value,
    mime: { html: 'text/html; charset=utf-8' },
    getHostOrigin: () => 'https://localhost:3003',
  });
}

function request(origin, method, url) {
  const res = {
    status: null, headers: null, body: null,
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = body ?? null; },
  };
  origin.handler({ method, url }, res);
  return res;
}

function allowlists(header) {
  return Object.fromEntries(header.split(',').map(directive => directive.trim().split('=')));
}

describe('iframe-runtime origin (server/core/app-origin.js)', () => {
  it('serves iframe-runtime documents with a deny-all device Permissions-Policy', () => {
    const res = request(makeOrigin(), 'GET', `https://127.0.0.1:4000/${KEY}/index.html`);

    expect(res.status).toBe(200);
    expect(res.body.toString()).toBe('<!doctype html><title>App</title>');
    const policy = allowlists(res.headers['Permissions-Policy']);
    expect(policy).toEqual({ camera: '()', microphone: '()', geolocation: '()', 'display-capture': '()' });
  });

  it('sends the same policy on HEAD and keeps the sandbox CSP intact', () => {
    const res = request(makeOrigin(), 'HEAD', `https://127.0.0.1:4000/${KEY}/index.html`);

    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
    expect(res.headers['Permissions-Policy']).toBe('camera=(), microphone=(), geolocation=(), display-capture=()');
    expect(res.headers['Content-Security-Policy']).toMatch(/^sandbox allow-scripts allow-forms allow-modals;/);
    expect(res.headers['Content-Security-Policy']).toContain("frame-ancestors https://localhost:3003");
  });
});
