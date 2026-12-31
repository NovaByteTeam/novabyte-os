'use strict';

const securityRoutes        = require('../security/routes');
const authRoutes           = require('./security/auth-routes');
const emailRoutes           = require('../email/index');
const { setupEventsRoutes } = require('./core/events-routes');
const { setupPushRoutes }   = require('./core/push-routes');
const { requireSystemTrust } = require('./rate-limit-auth');

// Every route in these three families is called by the OS UI only (directly
// or through the sandbox IPC bridge, which runs in the host page). App pages
// share the OS UI's origin on NW.js, so the usual session/CSRF checks do not
// tell an app's request from the shell's; the per-launch signature does.
// See requireSystemTrust in server/rate-limit-auth.js.
//
// One email route stays reachable without the signature: GET
// /api/email/preview/:token is loaded as an <iframe src>, which cannot carry
// a header. It is protected by its own 192-bit random token, bound to the
// session that created it (email/controller.js).
const EMAIL_PREVIEW_PATH = /^\/preview\/[0-9a-f]{48}\/?$/;
function requireSystemTrustUnlessEmailPreview(req, res, next) {
    if (req.method === 'GET' && EMAIL_PREVIEW_PATH.test(req.path)) return next();
    return requireSystemTrust(req, res, next);
}

function mountRoutes(app) {
  if (securityRoutes) {
    app.use('/api/security', requireSystemTrust, securityRoutes);
  }
  if (authRoutes) {
    // Multi-user authentication family: login picker, PIN/passphrase/
    // WebAuthn login, session lifecycle, and the role-gated admin family.
    app.use('/api/auth', requireSystemTrust, authRoutes);
  }
  if (emailRoutes) {
    app.use('/api/email', requireSystemTrustUnlessEmailPreview, emailRoutes);
  }
  setupEventsRoutes(app);
  setupPushRoutes(app);
}

module.exports = { mountRoutes };
