'use strict';

const crypto = require('crypto');

const SYSTEM_APP_HEADER = 'x-nova-system-app';
const SYSTEM_TIME_HEADER = 'x-nova-system-time';
const SYSTEM_SIGNATURE_HEADER = 'x-nova-system-signature';
const APP_ID_HEADER = 'x-nova-app-id';
const APP_TIME_HEADER = 'x-nova-app-time';
const APP_SIGNATURE_HEADER = 'x-nova-app-signature';
const SIGNATURE_MAX_AGE_MS = 30_000;

function isTrustedSystemAppRequest(req) {
    const secret = process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET;
    if (!secret) return false;

    const appId = req.get(SYSTEM_APP_HEADER);
    const timestamp = req.get(SYSTEM_TIME_HEADER);
    const signature = req.get(SYSTEM_SIGNATURE_HEADER);
    if (
        !appId ||
        !/^\d{13}$/.test(timestamp || '') ||
        !/^[a-f\d]{64}$/i.test(signature || '')
    ) {
        return false;
    }

    const requestTime = Number(timestamp);
    if (!Number.isSafeInteger(requestTime) || Math.abs(Date.now() - requestTime) > SIGNATURE_MAX_AGE_MS) {
        return false;
    }

    const expected = crypto
        .createHmac('sha256', secret)
        .update(`${timestamp}\n${appId}`)
        .digest();
    const received = Buffer.from(signature, 'hex');
    return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

function getTrustedAppProxyId(req) {
    const secret = process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET;
    if (!secret) return null;

    const appId = req.get(APP_ID_HEADER);
    const timestamp = req.get(APP_TIME_HEADER);
    const signature = req.get(APP_SIGNATURE_HEADER);
    if (
        !appId ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(appId) ||
        !/^\d{13}$/.test(timestamp || '') ||
        !/^[a-f\d]{64}$/i.test(signature || '')
    ) {
        return null;
    }

    const requestTime = Number(timestamp);
    if (!Number.isSafeInteger(requestTime) || Math.abs(Date.now() - requestTime) > SIGNATURE_MAX_AGE_MS) {
        return null;
    }

    const expected = crypto
        .createHmac('sha256', secret)
        .update(`${timestamp}\n${appId}\napp-proxy`)
        .digest();
    const received = Buffer.from(signature, 'hex');
    return received.length === expected.length && crypto.timingSafeEqual(received, expected)
        ? appId
        : null;
}

// Gate for /api routes that only the OS UI may call.
//
// Why the session, the CSRF token and a same-origin check are not enough
// here: on NW.js a <webview> ignores its `sandbox` attribute, so an app page
// is served from the OS UI's own origin and its fetches look exactly like the
// shell's. The app has its own cookie partition, but that only means it
// gets its OWN anonymous session — and csrfTokenMiddleware hands every
// session a CSRF token, which the app can read back from GET /. Origin and
// Referer are the OS origin for both. The one credential an app page cannot
// produce is the per-launch HMAC: the secret lives in the NW.js host
// process (scripts/startup.js) and never crosses into a guest.
//
// The OS UI's own calls are signed for it by system-fetch.js, which wraps
// window.fetch in the host page, so every legitimate caller that uses
// fetch() with a string URL needs no change. Callers that cannot carry
// headers (an <img>, an <iframe>) must not be put behind this gate.
//
// As with the app-serve routes above, the gate is enforced only when a
// launch secret exists. scripts/startup.js always creates one; without it
// (a server run on its own, the supertest harnesses) there is nothing to
// verify against and the route keeps its previous checks.
function requireSystemTrust(req, res, next) {
    if (process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET && !isTrustedSystemAppRequest(req)) {
        return res.status(403).json({ error: 'System trust required: this route is available only to the OS UI', code: 'SYSTEM_TRUST_REQUIRED' });
    }
    return next();
}

// URL-bound grant for GET /api/email-image.
//
// That route is the image source of sanitized email HTML, so it is requested
// by <img> elements that cannot carry the system signature. Instead of
// trusting whatever session asks, the sanitizer signs each remote image URL
// it rewrites (email/helpers.js) and the route accepts a URL only together
// with a valid grant for exactly that URL. An app page can therefore fetch
// only the images of an email it was already given, never an URL of its own.
// The grant needs no expiry: it is keyed by the per-launch secret, so it
// stops validating when the OS restarts, and email HTML is re-sanitized on
// every fetch.
const EMAIL_IMAGE_GRANT_CONTEXT = 'email-image';

function signEmailImageGrant(url) {
    const secret = process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET;
    if (!secret) return null;
    return crypto
        .createHmac('sha256', secret)
        .update(`${EMAIL_IMAGE_GRANT_CONTEXT}\n${url}`)
        .digest('base64url');
}

function hasValidEmailImageGrant(url, grant) {
    const secret = process.env.NBOSP_SYSTEM_API_RATE_LIMIT_SECRET;
    if (!secret) return true; // same fail-open rule as requireSystemTrust
    if (typeof grant !== 'string' || grant.length > 64) return false;
    const expected = Buffer.from(signEmailImageGrant(url));
    const received = Buffer.from(grant);
    if (received.length !== expected.length) return false;
    return crypto.timingSafeEqual(received, expected);
}

module.exports = { isTrustedSystemAppRequest, getTrustedAppProxyId, requireSystemTrust, signEmailImageGrant, hasValidEmailImageGrant };
