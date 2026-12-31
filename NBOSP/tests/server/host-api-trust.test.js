import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// Host-only /api routes must refuse a request that carries no per-launch
// system signature once a launch secret exists.
//
// Threat model (verified on NW.js 0.123.0, see commit 704567e2): a <webview>
// ignores its `sandbox` attribute, so an app page is served from the OS UI's
// own origin. Its fetch() calls to /api/* therefore carry the OS origin in
// Origin/Referer, and because it has its own cookie partition it obtains its
// own anonymous session — with a CSRF token, since csrfTokenMiddleware issues
// one to every session. Neither the session, nor CSRF, nor a same-origin
// check separates an app page from the shell. The signature does: the secret
// never enters a guest.
//
// This suite mounts the REAL routers through the REAL mountRoutes() and the
// real proxy setups, with only the session stubbed (the guard runs before
// any handler reads it).

const dataDir = mkdtempSync(join(tmpdir(), 'nova-trust-'));
const envSnapshot = { ...process.env };
process.env.NBOSP_DATA_DIR = dataDir;
process.env.NBOSP_CRED_KEY = 'e'.repeat(64);
process.env.SESSION_SECRET = 'f'.repeat(128);

const require = createRequire(import.meta.url);
const express = require('express');
const request = require('supertest');
const { createHmac } = require('node:crypto');
const { mountRoutes } = require('../../server/routes.js');
const { setupFrameCheckProxy, setupAppNetworkProxy, setupEmailImageProxy } = require('../../server/proxies.js');
const { signEmailImageGrant } = require('../../server/rate-limit-auth.js');
const { sanitizeEmailHtml } = require('../../email/helpers.js');

const SECRET = 'a'.repeat(64);
// Exactly the headers os.system-fetch stamps on the OS UI's /api/ fetches.
const signed = (appId = 'com.nbosp.os-shell') => {
  const timestamp = String(Date.now());
  return {
    'X-Nova-System-App': appId,
    'X-Nova-System-Time': timestamp,
    'X-Nova-System-Signature': createHmac('sha256', SECRET).update(`${timestamp}\n${appId}`).digest('hex'),
  };
};
// What an app page at the OS origin sends: the origin matches, and it has a
// session (its own) with a CSRF token.
const appPage = { Origin: 'https://localhost:3003', Referer: 'https://localhost:3003/', 'X-CSRF-Token': 't' };

let app;
beforeAll(() => {
  app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.session = { id: 'app-own-session', csrfToken: 't' }; next(); });
  setupFrameCheckProxy(app);
  setupAppNetworkProxy(app);
  setupEmailImageProxy(app);
  mountRoutes(app);
});
afterEach(() => { delete process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET; });
afterAll(() => {
  for (const [key, value] of Object.entries(envSnapshot)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  rmSync(dataDir, { recursive: true, force: true });
});

const TRUST = { error: 'System trust required: this route is available only to the OS UI', code: 'SYSTEM_TRUST_REQUIRED' };

describe('host-only /api routes refuse unsigned requests once a launch secret exists', () => {
  it('security family: GET /api/security/admin-mode', async () => {
    process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET = SECRET;
    const unsigned = await request(app).get('/api/security/admin-mode').set(appPage).expect(403);
    expect(unsigned.body).toEqual(TRUST);
    // The OS UI's own signed request is accepted.
    await request(app).get('/api/security/admin-mode').set(signed()).expect(200);
    // A stale timestamp is no signature.
    const stale = String(Date.now() - 60_000);
    await request(app).get('/api/security/admin-mode').set({
      'X-Nova-System-App': 'com.nbosp.os-shell', 'X-Nova-System-Time': stale,
      'X-Nova-System-Signature': createHmac('sha256', SECRET).update(`${stale}\ncom.nbosp.os-shell`).digest('hex'),
    }).expect(403);
  });

  it('auth family: GET /api/auth/session and POST /api/auth/login', async () => {
    process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET = SECRET;
    await request(app).get('/api/auth/session').set(appPage).expect(403);
    // First-boot account creation must stay closed to an app page even though
    // login/setup are CSRF-exempt by design.
    await request(app).post('/api/auth/setup').set(appPage).send({}).expect(403);
    await request(app).get('/api/auth/session').set(signed()).expect(200);
  });

  it('email family: every route except the token-bound preview document', async () => {
    process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET = SECRET;
    await request(app).get('/api/email/csrf-token').set(appPage).expect(403);
    await request(app).post('/api/email/preview').set(appPage).send({ html: '<b>x</b>' }).expect(403);
    await request(app).get('/api/email/folders').set(appPage).expect(403);
    await request(app).get('/api/email/csrf-token').set(signed()).expect(200);

    // GET /api/email/preview/:token is an <iframe src> and cannot carry a
    // header: it stays reachable, protected by its own token + session binding.
    const token = '0'.repeat(48);
    const preview = await request(app).get(`/api/email/preview/${token}`).set(appPage).expect(404);
    expect(preview.text).toContain('Preview not found for this session');
    // Only that exact shape is exempt.
    await request(app).get('/api/email/preview/not-a-token').set(appPage).expect(403);
    await request(app).post(`/api/email/preview/${token}`).set(appPage).send({}).expect(403);
  });

  it('proxy family: /api/frame-check and /api/proxy', async () => {
    process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET = SECRET;
    const frame = await request(app).get('/api/frame-check').query({ url: 'https://example.test/' }).set(appPage).expect(403);
    expect(frame.body).toEqual(TRUST);
    const proxy = await request(app).post('/api/proxy').set(appPage)
      .send({ url: 'https://example.test/', method: 'GET' }).expect(403);
    expect(proxy.body).toEqual(TRUST);
    // Signed: past the gate, the route's own validation answers.
    await request(app).get('/api/frame-check').query({ url: 'not-a-url' }).set(signed()).expect(400);
    await request(app).post('/api/proxy').set(signed()).send({ url: 'http://example.test/', method: 'GET' }).expect(400);
  });

  it('/api/email-image accepts a URL only with a grant issued for that exact URL', async () => {
    process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET = SECRET;
    const url = 'http://127.0.0.1/x.png';
    await request(app).get('/api/email-image').query({ url }).set(appPage).expect(403);
    await request(app).get('/api/email-image').query({ url, grant: signEmailImageGrant('http://127.0.0.1/other.png') }).expect(403);
    // Valid grant: the gate opens and the proxy's own SSRF check answers
    // (a loopback target yields the transparent fallback image, never 403).
    await request(app).get('/api/email-image').query({ url, grant: signEmailImageGrant(url) }).expect(200);
  });

  it('sanitized email HTML carries a grant the proxy accepts', async () => {
    process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET = SECRET;
    const html = sanitizeEmailHtml('<img src="http://127.0.0.1/a.png?x=1&y=2">');
    const src = html.match(/src="([^"]+)"/)[1].replace(/&amp;/g, '&');
    const parsed = new URL(src, 'https://localhost:3003');
    expect(parsed.pathname).toBe('/api/email-image');
    expect(parsed.searchParams.get('url')).toBe('http://127.0.0.1/a.png?x=1&y=2');
    expect(parsed.searchParams.get('grant')).toMatch(/^[\w-]{43}$/);
    await request(app).get(`${parsed.pathname}${parsed.search}`).expect(200);
  });
});

describe('host-only /api routes without a launch secret', () => {
  it('keep their previous checks: the signature gate does not apply', async () => {
    delete process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET;
    await request(app).get('/api/security/admin-mode').set(appPage).expect(200);
    await request(app).get('/api/auth/session').set(appPage).expect(200);
    await request(app).get('/api/email/csrf-token').set(appPage).expect(200);
    // Without a secret the sanitizer issues no grant and the proxy asks none.
    const html = sanitizeEmailHtml('<img src="http://127.0.0.1/a.png">');
    expect(html).not.toContain('grant=');
    await request(app).get('/api/email-image').query({ url: 'http://127.0.0.1/a.png' }).expect(200);
  });
});
