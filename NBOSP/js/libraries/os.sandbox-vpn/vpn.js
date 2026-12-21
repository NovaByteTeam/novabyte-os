'use strict';

// os.sandbox-vpn — VPN provider handlers + boundary enforcement.
//
// Extracted verbatim from js/platform/security/app-sandbox.js.
// handleVpnRegister/
// handleVpnRemove/handleVpnStatus, isVpnProviderGranted, isVpnBoundaryRequired,
// isExternalFramesPermitted, buildVpnBoundaryPolicy and enforceVpnBoundary.

const g = (typeof window !== 'undefined' ? window : globalThis);
const { grantedFor } = g.SandboxPermissionsKit;
const { activeSandboxes } = g.SandboxStateKit;
const { log, respond, respondError } = g.SandboxIpcKit;

  async function handleVpnRegister({ payload, requestId, app, webview }) {
    if (!grantedFor(app, 'vpn:provider')) {
      return respondError(webview, 'nova:vpn:register', requestId, 'PERMISSION_DENIED', 'vpn:provider permission required');
    }
    if (typeof payload?.config !== 'string') {
      return respondError(webview, 'nova:vpn:register', requestId, 'INVALID_ARGS', 'config must be a WireGuard profile string');
    }
    try {
      if (!await g.SandboxLifecycleKit.AppSandbox.enforceVpnBoundary(app.id)) {
        return respondError(webview, 'nova:vpn:register', requestId, 'VPN_ENFORCEMENT_UNAVAILABLE', 'Could not enforce the VPN network boundary for this app');
      }
      const result = await window.NovaVPNService.registerProvider(app.id, payload.config);
      return respond(webview, 'nova:vpn:register', requestId, result);
    } catch (error) {
      return respondError(webview, 'nova:vpn:register', requestId, 'VPN_PROVIDER_ERROR', error?.message || String(error));
    }
  }

  async function handleVpnRemove({ requestId, app, webview }) {
    if (!grantedFor(app, 'vpn:provider')) {
      return respondError(webview, 'nova:vpn:remove', requestId, 'PERMISSION_DENIED', 'vpn:provider permission required');
    }
    try {
      const result = await window.NovaVPNService.removeProvider(app.id);
      return respond(webview, 'nova:vpn:remove', requestId, result);
    } catch (error) {
      return respondError(webview, 'nova:vpn:remove', requestId, 'VPN_PROVIDER_ERROR', error?.message || String(error));
    }
  }

  async function handleVpnStatus({ requestId, app, webview }) {
    if (!grantedFor(app, 'vpn:provider')) {
      return respondError(webview, 'nova:vpn:status', requestId, 'PERMISSION_DENIED', 'vpn:provider permission required');
    }
    try {
      const [providers, status] = await Promise.all([
        window.NovaVPNService.getProviders(),
        window.NovaVPNService.getStatus(),
      ]);
      return respond(webview, 'nova:vpn:status', requestId, {
        registered: providers.some((provider) => provider.id === app.id),
        active: status.active && status.providerId === app.id,
      });
    } catch (error) {
      return respondError(webview, 'nova:vpn:status', requestId, 'VPN_PROVIDER_ERROR', error?.message || String(error));
    }
  }

  function isVpnProviderGranted(app) {
    try {
      return !!app?.id && grantedFor(app, 'vpn:provider');
    } catch (_) {
      return false;
    }
  }

  function isVpnBoundaryRequired(app) {
    return isVpnProviderGranted(app)
      || window.NovaVPNService?.isActiveForSync?.(app?.id) === true;
  }

  function isExternalFramesPermitted(app) {
    if (isVpnProviderGranted(app)) return false;
    if (g.SandboxWebviewKit.isNestedWebviewPermitted(app)) return 'http: https:';
    return g.SandboxWebviewKit.isIframePermitted(app) && 'https:';
  }

  function buildVpnBoundaryPolicy() {
    return "default-src 'self' blob: data:; script-src 'self' blob: 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' blob: data:; img-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self' blob:; frame-src 'none'; form-action 'self'; object-src 'none'; base-uri 'self'; media-src 'self' blob: data:; worker-src 'self' blob:; prefetch-src 'none'";
  }

  async function enforceVpnBoundary(appId) {
    const targets = [...activeSandboxes.values()].filter((sandbox) => sandbox.appId === appId);
    if (!targets.length) return false;
    const source = `(() => {
      const policy = ${JSON.stringify(buildVpnBoundaryPolicy())};
      let meta = document.querySelector('meta[data-nova-vpn-boundary]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.httpEquiv = 'Content-Security-Policy';
        meta.dataset.novaVpnBoundary = 'true';
        (document.head || document.documentElement).prepend(meta);
      }
      meta.content = policy;
      for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) {
        Object.defineProperty(globalThis, name, { value: undefined, configurable: false, writable: false });
      }
      return true;
    })()`;
    for (const sandbox of targets) {
      if (typeof sandbox.webview?.executeScript !== 'function') {
        log('error', `Cannot enforce VPN boundary for ${appId}: webview execution is unavailable`);
        return false;
      }
      try {
        const applied = await new Promise((resolve, reject) => {
          try {
            // SECURITY (2026-12-21 audit, finding H1): the kill switch used
            // to run in the isolated world, where deleting
            // RTCPeerConnection never touched the guest's real main-world
            // global — WebRTC egress bypassed the VPN tunnel entirely.
            sandbox.webview.executeScript({ code: source, mainWorld: true }, (results) => {
              resolve(Array.isArray(results) && results[0] === true);
            });
          } catch (error) {
            reject(error);
          }
        });
        if (!applied) {
          log('error', `Could not enforce VPN boundary for ${appId}: webview rejected the policy`);
          return false;
        }
      } catch (error) {
        log('error', `Could not enforce VPN boundary for ${appId}`, error);
        return false;
      }
    }
    return true;
  }

const SandboxVpnKit = {
  buildVpnBoundaryPolicy, enforceVpnBoundary, handleVpnRegister, handleVpnRemove, handleVpnStatus, isExternalFramesPermitted, isVpnBoundaryRequired, isVpnProviderGranted,
};
g.SandboxVpnKit = SandboxVpnKit;

export { SandboxVpnKit };

