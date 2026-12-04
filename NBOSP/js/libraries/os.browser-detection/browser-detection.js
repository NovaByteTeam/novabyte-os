'use strict';

// os.browser-detection — best-effort client browser identification.
//
// Extracted verbatim from js/core/utils/base-utils.js.

// Best-effort browser detection. Uses navigator.userAgentData.brands when
// available, then falls back to UA-string sniffing with the ordering bugs
// from the original fixed (Opera and Brave are now checked before Chrome).
// Returns one of: Edge, Brave, Chrome, Firefox, Safari, Opera, Chromium,
// Unknown.
function detectBrowser() {
  // User-Agent Client Hints are the modern, less-spoofable path.
  const uaData = (typeof navigator !== 'undefined') ? navigator.userAgentData : null;
  if (uaData && Array.isArray(uaData.brands)) {
    const brands = uaData.brands.map((b) => b.brand.toLowerCase());
    if (brands.includes('microsoft edge')) return 'Edge';
    if (brands.includes('opera')) return 'Opera';
    if (brands.includes('brave')) return 'Brave';
    if (brands.includes('chromium')) return 'Chromium';
    if (brands.includes('google chrome')) return 'Chrome';
  }

  // Brave is detectable via navigator.brave (an async boolean). We can't
  // await here, so we accept the synchronous shape and skip if it is a
  // promise — the UA string never contains "Brave/".
  if (typeof navigator !== 'undefined' && typeof navigator.brave === 'object' && navigator.brave !== null && typeof navigator.brave.isBrave === 'function') {
    // navigator.brave.isBrave() resolves to true on Brave. We cannot wait,
    // but its mere presence is a strong signal.
    return 'Brave';
  }

  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';

  if (ua.includes('Edg/')) return 'Edge';
  if (ua.includes('OPR/') || ua.includes('Opera/')) return 'Opera';
  if (ua.includes('Brave/')) return 'Brave';
  if (ua.includes('Firefox/')) return 'Firefox';
  if (ua.includes('Chrome/') && !ua.includes('Chromium/')) return 'Chrome';
  if (ua.includes('Chromium/')) return 'Chromium';
  // Safari's UA contains "Safari/" but also "Chrome/" when spoofing; the
  // Chrome branch above already filtered that out.
  if (ua.includes('Safari/')) return 'Safari';

  return 'Unknown';
}

// --- Classic-script global surface (preserved from base-utils.js) ---------
if (typeof window !== 'undefined') {
  window.detectBrowser = detectBrowser;
} else if (typeof globalThis !== 'undefined') {
  globalThis.detectBrowser = detectBrowser;
}

export { detectBrowser };
