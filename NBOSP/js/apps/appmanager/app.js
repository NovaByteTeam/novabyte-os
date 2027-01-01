(function () {
  const APP_MANAGER_ID = 'com.nbosp.appmanager';
  const DEV_ONLY_APP_IDS = new Set([
    'com.nbosp.devconsole',
    'com.nbosp.events',
    'com.nbosp.inspector',
    'com.nbosp.modules',
    'com.nbosp.packages',
    'com.nbosp.perf',
    'com.nbosp.permissions',
    'com.nbosp.sysaccess',
  ]);
  const osSvgIcon = window.svgIcon;

  function navigateInitialWebview(webview, url) {
    if (typeof window.NovaSystemWebview?.navigateInitial === 'function') {
      window.NovaSystemWebview.navigateInitial(webview, url);
    } else {
      webview.src = url;
    }
  }

  function svgIcon(name, size = 16) {
    if (typeof osSvgIcon !== 'function') {
      throw new Error('NovaByte icon renderer is unavailable');
    }

    return osSvgIcon(name, size);
  }

  // Used only by the legacy launch fallback below. Keep its v2 storage
  // facade aligned with AppSandbox while routing through the fallback bridge.
  function buildNovaOSCompatShim() {
    return `window.novaOS = Object.freeze({
      apiVersion: 2,
      capabilities: Object.freeze({
        has: function(name) { return typeof name === 'string' && name === 'storage.v2'; },
      }),
      storage: Object.freeze({
        get: function(key) {
          return window.nova.ipc('nova:storage:get', { key: key }).then(function(result) {
            return result && Object.prototype.hasOwnProperty.call(result, 'value') ? result.value : null;
          });
        },
        set: function(key, value) {
          return window.nova.ipc('nova:storage:set', { key: key, value: value }).then(function() {});
        },
        remove: function(key) {
          return window.nova.ipc('nova:storage:delete', { key: key }).then(function() {});
        },
        clear: function() {
          return window.nova.ipc('nova:storage:clear', {}).then(function() {});
        },
        keys: function() {
          return window.nova.ipc('nova:storage:keys', {}).then(function(result) {
            return result && Array.isArray(result.keys) ? result.keys : [];
          });
        },
      }),
    });`;
  }

  function resolvePackageIcon(appData) {
    const icon = appData?.icon;
    if (typeof icon !== 'string' || !icon || /^(?:data:|https?:\/\/|\/)/i.test(icon)) {
      return icon || '/assets/no_app_icon.svg';
    }

    const encoded = appData.files?.[icon];
    if (!encoded) return icon;

    const extension = icon.split('.').pop()?.toLowerCase();
    const mime = extension === 'svg' ? 'image/svg+xml'
      : extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
      : extension === 'gif' ? 'image/gif'
      : extension === 'webp' ? 'image/webp'
      : 'image/png';
    return `data:${mime};base64,${encoded}`;
  }

// ── Shared Nova app launch config (hoisted to module scope) ──────────────
// buildNovaAppConfig() and its helpers used to live entirely inside
// init(content) below, meaning they only existed once a user actually
// opened the App Manager window. boot.js needs the exact same rendering
// logic (files/entry wiring, permission gating, trust/tamper checks,
// sandboxed webview launch) to correctly re-register previously-installed
// apps at boot time — before App Manager has ever been opened. Hoisting
// these to the top level and exposing buildNovaAppConfig on window lets
// boot.js reuse the real implementation instead of a second, incomplete
// hand-rolled one that was missing files/entry/init entirely.
//
// The one thing that doesn't hoist as-is is the AbortController: the
// original version closed over a single `ac` created once per App-Manager-
// window-open and shared across every launch from that window. Each call
// to buildNovaAppConfig() now creates its own AbortController scoped to
// that one launch instead — every call already gets its own webview and
// listeners, so a per-launch controller is more correct than the old
// per-window one, not a shortcut.
    function buildSandboxCSP(appData) {
      const base = "default-src 'self' blob: data: 'unsafe-inline' 'unsafe-eval'; " +
        "script-src 'self' blob: 'unsafe-inline' 'unsafe-eval'; " +
        "style-src 'self' 'unsafe-inline' blob: data:; " +
        "img-src 'self' blob: data: https:; " +
        "font-src 'self' blob: data:; " +
        "connect-src 'self' blob: http://localhost:* https://localhost:*";

      let frameSrc = '';
      if (appData?.url) {
        try {
          const parsed = new URL(appData.url);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            // Scope to exactly this app's declared origin — not a wildcard —
            // so one app can't use this allowance to frame arbitrary sites.
            frameSrc = '; frame-src ' + parsed.origin;
          } else {
            console.warn('[AppManager] app declares non-http(s) url, ignoring for frame-src:', appData.url);
          }
        } catch (e) {
          console.warn('[AppManager] app declares invalid url, ignoring for frame-src:', appData.url);
        }
      }

      const escaped = (base + frameSrc).replace(/"/g, '&quot;');
      return '<meta http-equiv="Content-Security-Policy" content="' + escaped + '">\n';
    }
    // ── System-impersonation gate ─────────────────────────────────────────
// A package can claim `manifest.system === true` freely — that field is
// just JSON the installer writes, anyone can set it. What actually makes
// `system` meaningful downstream (isTrustedTransparentSystemApp in
// app-sandbox.js, the System badge here) is verified===true AND
// signer==='NovaByte System'. So an untrusted OR tampered package that
// also claims system:true isn't an ordinary "unknown publisher" case —
// there's no legitimate reason for a real NovaByte System package to
// ever fail verification, since js/apps/novaapp-manifest.json (fetched
// below) is the actual, non-installable list of ids allowed to carry that
// claim; nothing an install flow does can add an entry to it. A failure
// on that specific combination means either a bug in a real release, or
// something pretending to be one — both warrant a hard stop, not a
// one-click "Install Anyway" meant for ambiguous unknown-publisher cases.
let _firstPartyManifestCache = null;
async function _getFirstPartyAppIds() {
  if (_firstPartyManifestCache) return _firstPartyManifestCache;
  try {
    const response = await fetch('js/apps/novaapp-manifest.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`manifest ${response.status}`);
    const parsed = await response.json();
    _firstPartyManifestCache = new Set(
      Array.isArray(parsed) ? parsed.filter(x => x?.id).map(x => x.id) : []
    );
  } catch (e) {
    console.warn('[AppManager] Could not load first-party manifest for impersonation check:', e);
    // Fail closed: if the manifest can't be read, treat the id list as
    // empty rather than skip the check — an empty set still catches any
    // package claiming system:true, since none can match an empty list.
    _firstPartyManifestCache = new Set();
  }
  return _firstPartyManifestCache;
}

/**
 * Returns true if this package should be hard-blocked as a suspected
 * system-app impersonation attempt, rather than routed through the
 * ordinary untrusted/tamper dialogs.
 *
 * Fires when the package claims manifest.system===true AND either:
 *   - its id matches a real first-party id but verification/integrity
 *     failed (a genuine NovaByte System package should never fail this), or
 *   - its id does NOT match any first-party id at all (nothing but the
 *     four ids in novaapp-manifest.json has any legitimate claim to
 *     system:true — a fifth id claiming it has no honest explanation).
 */
async function isSuspectedSystemImpersonation(pkg, { verified, integrityStatus }) {
  if (pkg?.manifest?.system !== true) return false;
  const firstPartyIds = await _getFirstPartyAppIds();
  const claimedId = pkg?.manifest?.id;
  const isKnownId = firstPartyIds.has(claimedId);
  const trustOk = verified === true;
  const integrityOk = integrityStatus !== 'failed';
  if (!isKnownId) return true;
  return !(trustOk && integrityOk);
}

// ── Install and launch gates ─────────────────────────────────────────────
// The dialogs below gate the install flow (processFile) and the launch of an
// installed package (buildNovaAppConfig().init). Each is a kit nova-modal over
// the page whose promise settles once the user has answered. They are built
// from kit elements and kit classes only: boot.js launches installed packages
// through the same init from any window, so nothing here may depend on App
// Manager's own stylesheet being loaded for the window it opens over.

// A message in a launched app's window when its launch was refused or failed.
function launchNotice(contentEl, message, { danger = false } = {}) {
  contentEl.replaceChildren();
  const center = createEl('nova-center', { fill: true, padding: 'normal' });
  center.appendChild(createEl('nova-banner', {
    variant: danger ? 'danger' : null,
    textContent: message,
  }));
  contentEl.appendChild(center);
}

// Opens a kit modal with a body stack and a button row for the caller to fill.
function openGate(heading) {
  const modal = createEl('nova-modal', { heading });
  const body = createEl('nova-vstack', { gap: 'normal' });
  const buttons = createEl('nova-hstack', { justify: 'end', gap: 'normal' });
  modal.append(body, buttons);
  document.body.appendChild(modal);
  modal.open = true;
  return { modal, body, buttons };
}

// Closes a gate and settles its promise. Every close path (a button, the
// modal's own close button, Escape, the backdrop) goes through here, so the
// answer is decided by the caller in one place.
function closeGate(modal, resolve, answer) {
  modal.open = false;
  modal.remove();
  resolve(answer);
}

// The first line of a gate: the package name, its id in a muted span and a
// sentence from the catalogue. The name and id are package data and go in as
// text; only the catalogue sentence is markup.
function gateSummary(appData, fallbackNameKey, sentence) {
  const line = createEl('div');
  line.appendChild(createEl('b', { textContent: appData?.name || appData?.id || _t(fallbackNameKey) }));
  if (appData?.id) {
    line.appendChild(createEl('span', { className: 'nova-caption', textContent: ` (${appData.id})` }));
  }
  line.appendChild(createEl('span', { innerHTML: ` ${sentence}` }));
  return line;
}

// A tinted notice inside a gate: a short title over a paragraph. The text
// comes from the locale catalogue, which may carry simple emphasis (<i>); it
// is never package data, so it is set as markup.
function gateNotice(variant, title, text) {
  const banner = createEl('nova-banner', { variant });
  const stack = createEl('nova-vstack', { gap: '1' });
  stack.appendChild(createEl('div', { className: 'nova-caption', textContent: title }));
  stack.appendChild(createEl('div', { innerHTML: text }));
  banner.appendChild(stack);
  return banner;
}

// A card of label/value rows describing the package. A row whose value is
// null is left out.
function gateDetails(rows) {
  const card = createEl('nova-card');
  card.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.appmanager.packageDetails') }));
  const group = createEl('nova-vstack', { gap: '0' });
  for (const [label, value] of rows) {
    if (value === null) continue;
    group.appendChild(createEl('nova-row', {}, [
      createEl('span', { className: 'nova-caption am-info-label', textContent: label }),
      createEl('span', { className: 'am-info-value', textContent: value }),
    ]));
  }
  card.appendChild(group);
  return card;
}

// A kit text field forwards only a fixed set of attributes to its <input>;
// anything else reaches the input once the field is in the document.
function gateFieldAttr(field, name, value) {
  field.setAttribute(name, value);
  queueMicrotask(() => field.querySelector('input')?.setAttribute(name, value));
}

// The type-to-confirm field of the tamper gates. The caller enables its
// install button from isConfirmed() on every input event.
function gateConfirm(inputId) {
  const phrase = 'install tampered';
  const label = _t('apps.appmanager.tamperConfirmLabel', { phrase });
  const stack = createEl('nova-vstack', { gap: '1' });
  stack.appendChild(createEl('label', { for: inputId, innerHTML: label }));
  const input = createEl('nova-text-field', { id: inputId, placeholder: phrase });
  gateFieldAttr(input, 'aria-label', label.replace(/<[^>]+>/g, ''));
  gateFieldAttr(input, 'autocomplete', 'off');
  gateFieldAttr(input, 'spellcheck', 'false');
  stack.appendChild(input);
  return {
    stack,
    input,
    isConfirmed: () => input.value.trim().toLowerCase() === phrase,
  };
}

function showSystemImpersonationDialog(appData) {
  return new Promise(resolve => {
    const { modal, body, buttons } = openGate(_t('apps.appmanager.impersonationTitle'));
    body.append(
      gateSummary(appData, 'apps.appmanager.fallbackPackageName', _t('apps.appmanager.impersonationBody')),
      gateNotice('danger', _t('apps.appmanager.impersonationWhyTitle'), _t('apps.appmanager.impersonationWhyBody')),
    );
    const okayBtn = createEl('nova-button', { variant: 'danger', textContent: _t('apps.appmanager.okayBtn') });
    buttons.appendChild(okayBtn);
    okayBtn.addEventListener('click', () => closeGate(modal, resolve, false));
    modal.addEventListener('close', () => closeGate(modal, resolve, false));
  });
}

function showUntrustedAppDialog(appData, { onLaunchAnyway } = {}) {
  return new Promise(resolve => {
    const safeId = appData.id || '';
    const safeVersion = appData.version || _t('apps.appmanager.versionUnknown');
    const isRevoked = !!appData.revoked;
    const hasSignature = !!appData.signature;
    const integrityStatus = appData.integrityStatus || 'unavailable';
    const integrityLabel = integrityStatus === 'ok' ? _t('apps.appmanager.integrityPassed')
      : integrityStatus === 'failed' ? _t('apps.appmanager.integrityFailed')
      : _t('apps.appmanager.integrityUnavailable');

    let title, summary, cautionText, variant, cautionTitle;
    if (isRevoked) {
      title = _t('apps.appmanager.untrustedRevokedTitle');
      summary = _t('apps.appmanager.untrustedRevokedSummary');
      cautionTitle = _t('apps.appmanager.whySeriousTitle');
      cautionText = _t('apps.appmanager.untrustedRevokedCaution');
      variant = 'danger';
    } else if (hasSignature) {
      title = _t('apps.appmanager.untrustedUnknownTitle');
      summary = _t('apps.appmanager.untrustedUnknownSummary');
      cautionTitle = _t('apps.appmanager.whatThisMeansTitle');
      cautionText = _t('apps.appmanager.untrustedUnknownCaution');
      variant = 'warning';
    } else {
      title = _t('apps.appmanager.untrustedUnsignedTitle');
      summary = _t('apps.appmanager.untrustedUnsignedSummary');
      cautionTitle = _t('apps.appmanager.whatThisMeansTitle');
      cautionText = _t('apps.appmanager.untrustedUnsignedCaution');
      variant = 'warning';
    }

    const { modal, body, buttons } = openGate(title);
    body.append(
      gateSummary(appData, 'apps.appmanager.fallbackAppName', summary),
      gateNotice(variant, cautionTitle, cautionText),
    );

    // The package details stay behind "More Info", and the bypass only
    // appears together with them.
    const details = gateDetails([
      [_t('apps.appmanager.detailPackageId'), safeId || _t('apps.appmanager.versionUnknown')],
      [_t('apps.appmanager.detailVersion'), safeVersion],
      [_t('apps.appmanager.detailSignature'), isRevoked ? _t('apps.appmanager.sigRevoked')
        : hasSignature ? _t('apps.appmanager.sigUnrecognised') : _t('apps.appmanager.sigNone')],
      [_t('apps.appmanager.detailIntegrity'), integrityLabel],
      [_t('apps.appmanager.detailRevocationReason'), isRevoked ? _t('apps.appmanager.revocationReasonValue') : null],
    ]);
    details.appendChild(createEl('div', {
      className: 'nova-caption',
      innerHTML: `${_t('apps.appmanager.moreInfoTrustNote')}${isRevoked ? ' ' + _t('apps.appmanager.moreInfoRevokedNote') : ''} ${_t('apps.appmanager.moreInfoFooter')}`,
    }));
    details.hidden = true;
    body.appendChild(details);

    // The two ids are stable hooks for the tests.
    const moreBtn = createEl('nova-button', { id: 'nb-untrusted-more-btn', textContent: _t('apps.appmanager.moreInfoBtn') });
    const cancelBtn = createEl('nova-button', { textContent: _t('common.cancel') });
    const launchBtn = createEl('nova-button', {
      id: 'nb-untrusted-launch-btn',
      variant: 'danger',
      hidden: true,
      textContent: isRevoked ? _t('apps.appmanager.installDespiteRevocation') : _t('apps.appmanager.installAnyway'),
    });
    buttons.append(moreBtn, createEl('nova-spacer'), cancelBtn, launchBtn);

    moreBtn.addEventListener('click', () => {
      const show = details.hidden;
      details.hidden = !show;
      launchBtn.hidden = !show;
      moreBtn.textContent = show ? _t('apps.appmanager.lessInfoBtn') : _t('apps.appmanager.moreInfoBtn');
    });
    cancelBtn.addEventListener('click', () => closeGate(modal, resolve, false));
    launchBtn.addEventListener('click', () => {
      if (typeof onLaunchAnyway === 'function') onLaunchAnyway();
      closeGate(modal, resolve, true);
    });
    modal.addEventListener('close', () => closeGate(modal, resolve, false));
  });
}

    // ── Tamper-detected dialog ────────────────────────────────────────
    // Shown when AppPackage.verifyIntegrity() fails — i.e. the package's
    // contents no longer match the BLAKE3/SHA hash that was embedded at
    // build time. This is a DIFFERENT risk from showUntrustedAppDialog:
    // that dialog answers "do we know who signed this?", this one answers
    // "does the content match what was signed?". A package can be validly
    // signed by a fully trusted publisher and still fail this check if it
    // was corrupted or altered after signing — so a trusted signer does
    // NOT make this warning go away, and the two dialogs are intentionally
    // not merged.
    //
    // Because this indicates the file itself may have been altered
    // (rather than just "nobody vouched for the publisher"), there is no
    // one-click "Install Anyway" to match showUntrustedAppDialog's pattern.
    // Proceeding requires typing a confirmation phrase — friction that's
    // proportionate to "this specific file may not be what it claims to be."
    // Closing the dialog any other way (its close button, Escape, the
    // backdrop) is the same as cancelling.
    function showTamperDetectedDialog(appData, { mismatchedFiles = [] } = {}) {
      return new Promise(resolve => {
        const fileList = mismatchedFiles.slice(0, 8).join(', ')
          + (mismatchedFiles.length > 8 ? ', ' + _t('apps.appmanager.andMoreFiles', { count: mismatchedFiles.length - 8 }) : '');
        const { modal, body, buttons } = openGate(_t('apps.appmanager.tamperTitle'));
        const details = gateDetails([
          [_t('apps.appmanager.detailPackageId'), appData.id || _t('apps.appmanager.versionUnknown')],
          [_t('apps.appmanager.detailVersion'), appData.version || _t('apps.appmanager.versionUnknown')],
          [_t('apps.appmanager.detailAffectedFiles'), fileList || null],
        ]);
        // The failed integrity check is the point of this dialog, so it is a
        // danger notice of its own rather than a table row.
        details.appendChild(gateNotice('danger', _t('apps.appmanager.detailIntegrity'), _t('apps.appmanager.integrityFailed')));
        const confirm = gateConfirm('nb-tamper-confirm-input');
        body.append(
          gateSummary(appData, 'apps.appmanager.fallbackAppName', _t('apps.appmanager.tamperSummary')),
          gateNotice('danger', _t('apps.appmanager.whySeriousTitle'), _t('apps.appmanager.tamperWhyBody')),
          details,
          confirm.stack,
        );

        const cancelBtn = createEl('nova-button', { textContent: _t('common.cancel') });
        const installBtn = createEl('nova-button', { variant: 'danger', disabled: true, textContent: _t('apps.appmanager.installDespiteTampering') });
        buttons.append(cancelBtn, installBtn);

        confirm.input.addEventListener('input', () => { installBtn.disabled = !confirm.isConfirmed(); });
        cancelBtn.addEventListener('click', () => closeGate(modal, resolve, false));
        installBtn.addEventListener('click', () => {
          if (installBtn.disabled) return;
          closeGate(modal, resolve, true);
        });
        modal.addEventListener('close', () => closeGate(modal, resolve, false));
        confirm.input.focus();
      });
    }

    // ── Malicious file dialog ──────────────────────────────────────────
    // Shown when Scanner.scanText() flags a file inside a .novaapp package
    // during install. Deliberately NOT the same shape as the trust/tamper
    // dialogs above: those are "proceed at your own risk" gates with a
    // type-to-confirm override, because a valid-but-untrusted signature or
    // a hash mismatch is ambiguous — it could be a legitimate publishing
    // mistake. A Scanner hit is not ambiguous in the same way: it means a
    // file inside the package matched a known-bad pattern (disguised
    // executable, embedded script in a rendered file, obfuscated code,
    // packed binary masquerading as text). There's no legitimate reason
    // for that to be present, so this dialog only acknowledges and cancels
    // — no path to install anyway.
    function showMaliciousFileDialog(appData, { fileName, reason } = {}) {
      return new Promise(resolve => {
        const safeFile = fileName || _t('apps.appmanager.fallbackFileName');
        const safeReason = reason || _t('apps.appmanager.maliciousDefaultReason');
        const { modal, body, buttons } = openGate(_t('apps.appmanager.maliciousTitle'));
        const found = createEl('nova-banner', { variant: 'danger' });
        const foundStack = createEl('nova-vstack', { gap: '1' });
        foundStack.appendChild(createEl('div', { className: 'nova-caption', textContent: _t('apps.appmanager.maliciousFoundTitle') }));
        const line = createEl('div');
        line.append(createEl('b', { textContent: safeFile }), document.createTextNode(` — ${safeReason}`));
        foundStack.appendChild(line);
        found.appendChild(foundStack);
        body.append(
          gateSummary(appData, 'apps.appmanager.fallbackAppName', _t('apps.appmanager.maliciousSummary')),
          found,
          createEl('div', { className: 'nova-caption', textContent: _t('apps.appmanager.maliciousHeuristicNote') }),
        );

        const cancelBtn = createEl('nova-button', { variant: 'danger', textContent: _t('apps.appmanager.cancelInstallBtn') });
        buttons.appendChild(cancelBtn);
        cancelBtn.addEventListener('click', () => closeGate(modal, resolve));
        modal.addEventListener('close', () => closeGate(modal, resolve));
      });
    }

    // ── Combined trust + integrity dialog ─────────────────────────────
    // Used ONLY when BOTH checks fail at once — i.e. exactly the 3 real
    // combos: unsigned+tampered, untrusted-signer+tampered, revoked+tampered.
    // (verified+tampered has no trust problem, so it still uses the plain
    // showTamperDetectedDialog alone — no combo needed there.)
    // This is a single popup with two distinct labeled sections (trust
    // issue, then integrity issue) rather than two dialogs chained, and
    // rather than one blended paragraph — the two questions ("who signed
    // this?" and "does it match what was signed?") stay visually separate
    // so neither reads as explaining away the other. Always requires
    // typing "install tampered" to proceed, same bar as tamper alone,
    // since tampering is present in every case this dialog covers.
    function showCombinedTrustIntegrityDialog(appData, { mismatchedFiles = [] } = {}) {
      return new Promise(resolve => {
        const isRevoked = !!appData.revoked;
        const hasSignature = !!appData.signature;
        const fileList = mismatchedFiles.slice(0, 8).join(', ')
          + (mismatchedFiles.length > 8 ? ', ' + _t('apps.appmanager.andMoreFiles', { count: mismatchedFiles.length - 8 }) : '');

        // Same 3-way trust sub-state branch as showUntrustedAppDialog,
        // reused here for the top section's copy only.
        let trustTitle, trustSummary, trustSignatureLabel;
        if (isRevoked) {
          trustTitle = _t('apps.appmanager.comboTrustRevokedTitle');
          trustSummary = _t('apps.appmanager.comboRevokedSummary');
          trustSignatureLabel = _t('apps.appmanager.sigRevoked');
        } else if (hasSignature) {
          trustTitle = _t('apps.appmanager.comboTrustUnknownTitle');
          trustSummary = _t('apps.appmanager.comboUnknownSummary');
          trustSignatureLabel = _t('apps.appmanager.sigUnrecognised');
        } else {
          trustTitle = _t('apps.appmanager.comboTrustUnsignedTitle');
          trustSummary = _t('apps.appmanager.comboUnsignedSummary');
          trustSignatureLabel = _t('apps.appmanager.sigNone');
        }

        const { modal, body, buttons } = openGate(_t('apps.appmanager.twoProblemsTitle', { trust: trustTitle }));
        const details = gateDetails([
          [_t('apps.appmanager.detailPackageId'), appData.id || _t('apps.appmanager.versionUnknown')],
          [_t('apps.appmanager.detailVersion'), appData.version || _t('apps.appmanager.versionUnknown')],
          [_t('apps.appmanager.detailSignature'), trustSignatureLabel],
          [_t('apps.appmanager.detailAffectedFiles'), fileList || null],
        ]);
        const confirm = gateConfirm('nb-combo-confirm-input');
        body.append(
          gateSummary(appData, 'apps.appmanager.fallbackAppName', _t('apps.appmanager.comboSummary')),
          gateNotice('warning', _t('apps.appmanager.trustIssueLabel', { trust: trustTitle }), trustSummary),
          gateNotice('danger', _t('apps.appmanager.integrityIssueLabel'), _t('apps.appmanager.comboIntegrityBody')),
          details,
          confirm.stack,
        );

        const cancelBtn = createEl('nova-button', { textContent: _t('common.cancel') });
        const installBtn = createEl('nova-button', { variant: 'danger', disabled: true, textContent: _t('apps.appmanager.installDespiteBoth') });
        buttons.append(cancelBtn, installBtn);

        confirm.input.addEventListener('input', () => { installBtn.disabled = !confirm.isConfirmed(); });
        cancelBtn.addEventListener('click', () => closeGate(modal, resolve, false));
        installBtn.addEventListener('click', () => {
          if (installBtn.disabled) return;
          closeGate(modal, resolve, true);
        });
        modal.addEventListener('close', () => closeGate(modal, resolve, false));
        confirm.input.focus();
      });
    }
    function buildNovaAppConfig(appData) {
      const appId = appData.id;
      console.log('[AppManager][DIAG] launch appId=', JSON.stringify(appId), 'partition=', 'persist:app_' + appId);

      const isSystemSigned = appData.verified === true &&
        appData.signer === 'NovaByte System' &&
        appData.manifest?.system === true;

      return {
        id: appId,
        name: appData.name,
        icon: resolvePackageIcon(appData),
        description: appData.description || '',
        defaultSize: appData.defaultSize || [800, 560],
        minSize: appData.minSize || [400, 300],
        minSecurityPatch: appData.minSecurityPatch || null,
        permissions: appData.permissions || [],
        optionalPermissions: appData.optionalPermissions || [],
        entry: appData.entry || 'index.html',
        unrestrictedEntry: appData.unrestrictedEntry || appData.manifest?.unrestrictedEntry || null,
        files: appData.files || {},
        sandbox: appData.sandbox || { allowScripts: true, allowForms: true, allowPopups: false },
        type: appData.type || (appData.manifest?.type === 'webapp' ? 'webapp' : 'package'),
        url: appData.url || appData.manifest?.url || undefined,
        // Keep developer tools hidden and unlaunchable unless Developer Mode is enabled.
        devOnly: appData.devOnly === true || appData.manifest?.devOnly === true,
        // Preserve the package lifecycle/trust metadata on the live OS.app
        // object. Boot and App Manager hydrate the same package record, but
        // previously this config builder dropped verified/signer/source, so
        // apps loaded from js/apps/*.novaapp appeared Unverified after restart
        // and were treated as built-ins by IPC uninstall.
        source: appData.source || 'file',
        verified: appData.verified === true,
        signer: appData.signer || null,
        revoked: appData.revoked === true,
        tampered: appData.tampered === true,
        system: isSystemSigned,
        signature: appData.signature || null,
        signing: appData.signing || null,
        integrity: appData.integrity || null,
        novabyte_app: appData.novabyte_app,
        compiled_at: appData.compiled_at,
        manifest: appData.manifest || undefined,
        resizable: appData.resizable !== false,
        transparent: !!appData.transparent,
        alwaysOnTop: !!appData.alwaysOnTop,
        startMinimized: !!appData.startMinimized,
        frame: appData.frame !== false,
        // Capability manifest (js/apps/default-apps/service.js reads this
        // to offer the app as a Default Apps candidate). Was missing here —
        // same bug class as app-registry.js's registerApp()/initialize(),
        // just in this install path's separate config builder instead.
        handles: appData.handles ?? appData.manifest?.handles ?? undefined,
        allowNestedWebview: appData.allowNestedWebview === true
          || appData.manifest?.allowNestedWebview === true,

        async init(contentEl, state, options) {
          // Scoped to this one launch — see the header comment above for
          // why this replaced the old per-window `ac` from init(content).
          const ac = new AbortController();
          try { await window.AppDirs?.ensureAppDataFolder?.(appId); } catch (_e) { /* best-effort */ }
          console.log('[AM.init]', appId, 'AppSandbox?', typeof AppSandbox, 'FrameSecurity?', typeof FrameSecurity);

          // ── Permission gate (parent-side, before iframe loads) ──
          // Matches the pattern already used for built-in apps (see
          // app-permissions-bootstrap.js's _wrapAppInit): prompt for any
          // missing permission so the user's decision gets recorded, but
          // never block the app from launching on a denial. A denied
          // permission just means that specific capability fails
          // gracefully at call time — every host-side handler already
          // checks AppPermissionManager.isGranted() before acting and
          // returns PERMISSION_DENIED if not, so there's nothing left
          // for this gate to protect by refusing to launch at all.
          //
          // This previously called requestAll() and refused to launch the
          // app if any permission — required or optional — came back
          // denied, which meant denying even one optional permission
          // (e.g. notifications) made the entire app unusable rather than
          // just disabling that one feature.
          const requiredPerms = appData.permissions || [];
          const optionalPerms = appData.optionalPermissions || [];
          const allDangerous = [...requiredPerms, ...optionalPerms];

          if (allDangerous.length > 0 && typeof AppPermissionManager !== 'undefined') {
            const mgr = AppPermissionManager;
            const missing = allDangerous.filter(p => !mgr.isGranted(p, appId) && !(mgr.isDenied && mgr.isDenied(p, appId)));
            if (missing.length > 0) {
              await mgr.requestAll(missing, appId, appData.name || appId);
            }
          }

          if (typeof AppSandbox !== 'undefined' && typeof AppSandbox.launch === 'function') {
            console.log('[AM.init] TAKING AppSandbox.launch branch for', appId);
            const sandboxApp = {
              id: appId,
              name: appData.name,
              icon: resolvePackageIcon(appData),
              entry: appData.entry || 'index.html',
              unrestrictedEntry: appData.unrestrictedEntry || appData.manifest?.unrestrictedEntry || null,
              files: appData.files || {},
              sandbox: appData.sandbox || { allowScripts: true, allowForms: true, allowPopups: false },
              permissions: appData.permissions || [],
              optionalPermissions: appData.optionalPermissions || [],
              type: appData.type || (appData.manifest?.type === 'webapp' ? 'webapp' : 'package'),
              url: appData.url || appData.manifest?.url || undefined,
              // Keep developer tools hidden and unlaunchable unless Developer Mode is enabled.
              devOnly: appData.devOnly === true || appData.manifest?.devOnly === true,
              // Preserve the signed-package identity required by the unrestricted
              // gate. Without these fields the gate rejects the app and silently
              // leaves the sandboxed entry active.
              source: appData.source || 'file',
              verified: appData.verified === true,
              signer: appData.signer || null,
              revoked: appData.revoked === true,
              tampered: appData.tampered === true,
              integrity: appData.integrity || null,
              signature: appData.signature || null,
              signing: appData.signing || null,
              novabyte_app: appData.novabyte_app,
              compiled_at: appData.compiled_at,
              // Manifest opt-in for nested <webview> creation — see
              // isNestedWebviewPermitted() in app-sandbox.js. Must also hold
              // the 'sandbox:nested-webview' grant; this alone doesn't enable it.
              allowNestedWebview: appData.allowNestedWebview === true
                || appData.manifest?.allowNestedWebview === true,
              // These three were previously dropped here, so app-sandbox.js's
              // app.transparent check (the html/body background injection)
              // and isTrustedTransparentSystemApp() gate (transparent + system
              // + verified + signer) could never pass regardless of what the
              // manifest declared — the window chrome (wm.js) reads a
              // different, separately-populated app object and had these
              // fields all along, which is why the titlebar alone looked
              // right while the content stayed opaque.
              transparent: appData.transparent === true,
              system: appData.manifest?.system === true,
              verified: appData.verified === true,
              signer: appData.signer,
              manifest: appData.manifest,
            };
            try {
              return await AppSandbox.launch(sandboxApp, contentEl, state || {}, options || {});
            } catch (launchErr) {
              console.error('[AM.init] AppSandbox.launch THREW for', appId, '- falling through to legacy path:', launchErr);
              throw launchErr;
            }
          }
          console.log('[AM.init] TAKING LEGACY FALLBACK branch for', appId, '- AppSandbox was', typeof AppSandbox, typeof AppSandbox !== 'undefined' ? '(launch: ' + typeof AppSandbox.launch + ')' : '');

          // ── Private data shim injected into iframe ────────────
          const appDataPath = (() => { try { return window.AppDirs?.getAppDataPath?.(appId, 'files'); } catch { return null; } })();
          const safeAppId = JSON.stringify(appId);
          const safeAppDataPath = JSON.stringify(appDataPath);

          const bridgeScript = `(function(){
            try{
              if(!window.__novaPrivateStore) window.__novaPrivateStore={};
              var s=window.__novaPrivateStore;
              s.appId=${safeAppId};
              s.appDataPath=${safeAppDataPath};
              s.getAppDataPath=function(){return ${safeAppDataPath}};
              s.lsKey=function(k){return'nova_app_'+${safeAppId}+'_'+k};
              s.get=function(k){try{var v=localStorage.getItem(this.lsKey(k));return v?JSON.parse(v):null}catch{return null}};
              s.set=function(k,v){try{localStorage.setItem(this.lsKey(k),JSON.stringify(v))}catch{/*quota*/}};
              s.del=function(k){localStorage.removeItem(this.lsKey(k))};
            }catch(e){console.warn('[NovaAppBridge] init failed:',e)}
          })();`;

          const bridgeStyle = '<style>#nv-bridge-shim{display:none}</style>';
          const bridgeScriptTag = '<script id="nv-bridge-shim">' + bridgeScript + '<\/script>';

          const entryKey = appData.entry || 'index.html';
          const entryB64 = appData.files?.[entryKey];

          if (!entryB64) {
            launchNotice(contentEl, _t('apps.appmanager.entryNotFound'), { danger: true });
            return;
          }

          // ── Blob URL tracking for memory cleanup ──
          let blobUrl = null;

          try {
            let html = decodeURIComponent(escape(atob(entryB64)));
            let pkgData = null;

            // ── SECURITY: Removed require('vm').runInThisContext() — this executes
            //    arbitrary untrusted code in the main context, equivalent to eval().
            //    Obfuscated packages that aren't valid JSON are now rejected outright. ──
            if (appData._wasObfuscated) {
                if (typeof contentEl?.innerHTML === 'string') {
                    launchNotice(contentEl, _t('apps.appmanager.obfuscatedBlocked'), { danger: true });
                }
                console.warn('[AppManager] Obfuscated package blocked:', appId);
                return;
            }

            // Re-verify integrity at every launch, not just at install time —
            // stored files can be altered after install (storage corruption,
            // a bad sync/restore, manual tampering with installedApps), and
            // a package that was fine when installed is not guaranteed to
            // still be fine now. Mirrors the same up-front computation the
            // install path does, so both dialogs below can reflect the
            // CURRENT state rather than a stale install-time snapshot.
            let launchIntegrityStatus = 'unavailable'; // 'ok' | 'failed' | 'unavailable'
            let launchMismatchedFiles = [];
            // Same 'none'/missing-digest gate as the install path: a package
            // that never recorded hashes has nothing to re-verify, and
            // verifyIntegrity() now fails those closed — reporting
            // 'unavailable' here keeps Studio-default (None) packages from
            // tripping the tamper dialog on every launch.
            if (appData.integrity && appData.integrity.method && appData.integrity.method !== 'none'
              && appData.integrity.payloadHash
              && typeof AppPackage !== 'undefined' && typeof AppPackage.verifyIntegrity === 'function') {
                // Reconstruct the same pkg shape the install path verifies
                // against (manifest + files + signature + integrity), not a
                // narrower subset — AppPackage's internals aren't in this
                // file, so there's no way to confirm it only reads files+integrity.
                const pkgLike = { manifest: appData, files: appData.files, signature: appData.signature, integrity: appData.integrity };
                try {
                    const integrityOk = await AppPackage.verifyIntegrity(pkgLike);
                    launchIntegrityStatus = integrityOk ? 'ok' : 'failed';
                } catch (_) { launchIntegrityStatus = 'failed'; }

                if (launchIntegrityStatus === 'failed' && typeof AppPackage.computeIntegrity === 'function') {
                    try {
                        const fresh = await AppPackage.computeIntegrity(pkgLike, appData.integrity.method);
                        launchMismatchedFiles = Object.keys(appData.integrity.fileHashes || {})
                            .filter(f => fresh.fileHashes?.[f] !== appData.integrity.fileHashes[f]);
                    } catch (_) { /* best-effort only */ }
                }
            }

            // Trust and/or integrity failure gate. Four shapes possible:
            //  - both pass              -> no dialog, launches straight through
            //  - trust fails only       -> showUntrustedAppDialog alone
            //  - integrity fails only   -> showTamperDetectedDialog alone
            //  - both fail              -> showCombinedTrustIntegrityDialog
            //    (one popup, not two chained) — this is the only case that
            //    needs the combined dialog; a trusted-but-tampered app has
            //    no trust problem to combine, so it still uses tamper alone.
            const trustFailed = appData.verified === false;
            const integrityFailed = launchIntegrityStatus === 'failed';

            if (trustFailed && integrityFailed && !options?.userAllowedUnverified && !options?.userAllowedTampered) {
                if (typeof contentEl?.innerHTML === 'string') {
                    contentEl.replaceChildren();
                }
                const proceeded = await showCombinedTrustIntegrityDialog(appData, { mismatchedFiles: launchMismatchedFiles });
                if (!proceeded) {
                    if (typeof contentEl?.innerHTML === 'string') {
                        launchNotice(contentEl, _t('apps.appmanager.launchCancelled'));
                    }
                    return;
                }
                return buildNovaAppConfig(appData).init(contentEl, state, { ...options, userAllowedUnverified: true, userAllowedTampered: true });
            }

            // Unverified (unsigned, or signed by no one in the trust store)
            // apps now get a dialog with a real choice instead of a dead
             // end. `options.userAllowedUnverified` lets the "Install Anyway"
            // path re-enter init() without looping the dialog forever.
            // Only reached here if integrity is NOT also failing (the
            // combo case above already handled that and returned).
            if (trustFailed && !options?.userAllowedUnverified) {
                if (typeof contentEl?.innerHTML === 'string') {
                    contentEl.replaceChildren();
                }
                const proceeded = await showUntrustedAppDialog({ ...appData, integrityStatus: launchIntegrityStatus });
                if (!proceeded) {
                    if (typeof contentEl?.innerHTML === 'string') {
                        launchNotice(contentEl, _t('apps.appmanager.launchCancelled'));
                    }
                    return;
                }
                // Re-run init with the user's explicit one-time override.
                return buildNovaAppConfig(appData).init(contentEl, state, { ...options, userAllowedUnverified: true });
            }

            // Tamper block — separate from signature trust, same as the
            // install path. Only reached here if trust is NOT also failing
            // (the combo case above already handled that). A trusted
            // signer does NOT skip this: trust and tamper are independent
            // axes, so it's possible to see only this dialog (trusted
            // publisher, corrupted local copy), only the one above
            // (untrusted publisher, unmodified files), the combined dialog
            // (both at once), or neither (the common case).
            if (integrityFailed && !options?.userAllowedTampered) {
                if (typeof contentEl?.innerHTML === 'string') {
                    contentEl.replaceChildren();
                }
                const proceeded = await showTamperDetectedDialog(appData, { mismatchedFiles: launchMismatchedFiles });
                if (!proceeded) {
                    if (typeof contentEl?.innerHTML === 'string') {
                        launchNotice(contentEl, _t('apps.appmanager.launchCancelled'));
                    }
                    return;
                }
                return buildNovaAppConfig(appData).init(contentEl, state, { ...options, userAllowedTampered: true });
            }

            if (pkgData && !appData.manifest) {
              appData.manifest = pkgData;
              appData.name = appData.name || pkgData.name || appData.id;
              appData.description = appData.description || pkgData.description || '';
              appData.icon = appData.icon || pkgData.icon || '/assets/no_app_icon.svg';
              appData.defaultSize = appData.defaultSize || pkgData.defaultSize || [800, 560];
              appData.minSize = appData.minSize || pkgData.minSize || [400, 300];
            }

            // Canonical session-key shape, matching generateSandboxId() in
            // app-sandbox.js: sandbox_<appId>_<unique>. The previous version
            // mangled dots to underscores here — pointless (the server's
            // registry regex accepts dots) and, worse, it made this session
            // key fail the server's appId ownership binding for the stable
            // per-app serving alias, which compares the key prefix against
            // the literal app id.
            const sandboxId = 'sandbox_' + appId + '_' + Date.now();
            // Stable per-app serving alias eligibility (server/core/index.js
            // also publishes these files under sandbox_<appId> with no unique
            // suffix so bundled files keep a URL that survives relaunches —
            // pre-registered OAuth/redirect callback URLs need that). Only
            // platform-shaped app ids qualify; anything else degrades to
            // session-only serving, exactly as before the alias existed.
            const stableAppId = (typeof appId === 'string' && appId.length <= 128
              && /^(?:webapp_[a-z0-9._-]{1,112}|[a-z][a-z0-9]*(?:\.[a-z0-9]+)+)$/.test(appId)) ? appId : null;

            // ── Attempt sandboxed serve via API ──
            let serveFailed = false;
            try {
              const shimmedFiles = Object.assign({}, appData.files);
              let serveHtml = html;
              const relaxed = buildSandboxCSP(appData);
              const inline = '<script>(function(){var o=window.location.origin;window.nova={ipc:function(t,e){var r=new Promise(function(r,s){var a="s"+Math.random().toString(36).slice(2)+Date.now().toString(36),n=setTimeout(function(){p.has(a)&&(p.delete(a),s(TypeError("timeout "+t)))},3e4);p.set(a,{resolve:r,reject:s,timer:n}),window.parent.postMessage({type:t,requestId:a,payload:e||{}},o)});return r}};' + buildNovaOSCompatShim() + 'var p=new Map;window.addEventListener("message",function(t){if(t.origin!==o)return;var e=t.data;if(!e||!e.requestId)return;if(e.type==="nova:ready:response"&&e.result){var r=e.result.permissions||[];try{window.allowedPermissions=r,window.__novaPermResponse=e.result}catch(t){}}var s=p.get(e.requestId);if(!s)return;clearTimeout(s.timer),p.delete(e.requestId),e.error?s.reject(TypeError(e.error.message||String(e.error))):s.resolve(e.result)});window.__novaPrivateStore={}})<\/script>\n';
              if (!/<head[\s>]/i.test(serveHtml)) {
                serveHtml = inline + '\n' + relaxed + '\n' + serveHtml;
              } else {
                serveHtml = serveHtml.replace(/<head(\s[^>]*)?>/i, function(m){return m+"\n"+relaxed+inline});
              }
              console.log('[AppManager] shim injected, len now:', serveHtml.length, 'has shim marker:', serveHtml.includes('__novaPrivateStore'));
              shimmedFiles[entryKey] = btoa(
                encodeURIComponent(serveHtml).replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
              );

              const regRes = await fetch('/api/apps/serve/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sandboxId, files: shimmedFiles, appId: stableAppId || undefined })
              });

              if (regRes.ok) {
                const regData = await regRes.json();
                console.log('[AppManager] serve registered, baseUrl:', regData.baseUrl);
                // IMPORTANT: partition must be set on the <webview> BEFORE src.
                // Chromium's guest_view (shared by both Electron and NW.js
                // webviews) provisions the guest process's storage partition
                // at first-navigation time. If src is present when the
                // element is created/attached and partition is applied a
                // moment later in the same attribute pass, the guest can
                // already be resolving navigation against the default
                // ephemeral/unpartitioned session — so the attribute exists
                // in the DOM (looks correct on inspection) but never
                // actually took effect, and storage keeps resetting every
                // launch despite this code looking right. Setting partition
                // first, then src as a separate step, avoids that race.
                const webview = createEl('webview', {
                  // "persist:" + a stable per-app key reuses the same
                  // on-disk partition every launch, so app-local storage
                  // (localStorage/IndexedDB/__novaPrivateStore) actually
                  // persists like a real installed app. Keyed by appId
                  // (not sandboxId, which is intentionally unique per
                  // launch via Date.now() and would defeat this entirely)
                  // so every launch of the same app lands in the same
                  // partition.
                  partition: 'persist:' + (window.AppRegistry?.getApp?.(appId)?.partitionId || 'app_' + appId),
                  style: 'width:100%;height:100%;border:none;display:block;'
                });

                if (webview.tagName !== 'WEBVIEW' && typeof FrameSecurity !== 'undefined' && typeof FrameSecurity.securifyFrame === 'function') {
                  FrameSecurity.securifyFrame(webview);
                }

                contentEl.style.padding = '0';
                contentEl.appendChild(webview);
                // src set AFTER DOM attachment — matches browser.js's
                // getOrCreateWebview/navigate pattern (the one place in
                // this codebase where webview partitioning is confirmed to
                // actually persist). NW.js's <webview> custom element only
                // seems to fully back its guest process once connected to
                // the document; setting src pre-append can start
                // navigation against an unpartitioned session even with
                // partition already present as an attribute.
                navigateInitialWebview(webview, window.location.origin + regData.baseUrl + '/' + entryKey);

                webview.addEventListener('load', () => {
                  if (pkgData) {
                    try {
                      // SECURITY: Use specific origin instead of '*' for postMessage
                      const origin = new URL(webview.src).origin;
                      webview.contentWindow.postMessage({ type: '__nova_pkg_data', data: pkgData }, origin);
                    } catch (_e) { /* cross-origin — expected */ }
                  }
                }, { once: true, signal: ac.signal });

                return;
              }
              serveFailed = true;
            } catch (_regErr) {
              serveFailed = true;
            }

            // ── Fallback: inline HTML with blob URL ──
            console.log('[AppManager] serve failed, falling back to blob URL');
            let wrappedHtml = html
              .replace(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi, '')
              .replace(/<script[^>]+src=["'][^"']+["'][^>]*><\/script>/gi, '');

            for (const [relPath, raw] of Object.entries(appData.files)) {
              if (relPath === entryKey || !raw || typeof raw !== 'string') continue;
              const lower = relPath.toLowerCase();
              let tag = null;
              if (lower.endsWith('.css')) {
                tag = '<style data-ninline>\n' + raw + '\n</style>';
              } else if (lower.endsWith('.js') || lower.endsWith('.mjs')) {
                tag = '<script data-ninline>\n' + raw + '\n<\/script>';
              }
              if (!tag) continue;
              wrappedHtml = wrappedHtml.replace(/<head(\s[^>]*)?>/i, (match) => match + '\n' + tag);
            }

            const relaxed = buildSandboxCSP(appData);
            const inline = '<script>(function(){var o=window.location.origin;window.nova={ipc:function(t,e){var r=new Promise(function(r,s){var a="s"+Math.random().toString(36).slice(2)+Date.now().toString(36),n=setTimeout(function(){p.has(a)&&(p.delete(a),s(TypeError("timeout "+t)))},3e4);p.set(a,{resolve:r,reject:s,timer:n}),window.parent.postMessage({type:t,requestId:a,payload:e||{}},o)});return r}};' + buildNovaOSCompatShim() + 'var p=new Map;window.addEventListener("message",function(t){if(t.origin!==o)return;var e=t.data;if(!e||!e.requestId)return;if(e.type==="nova:ready:response"&&e.result){var r=e.result.permissions||[];try{window.allowedPermissions=r,window.__novaPermResponse=e.result}catch(t){}}var s=p.get(e.requestId);if(!s)return;clearTimeout(s.timer),p.delete(e.requestId),e.error?s.reject(TypeError(e.error.message||String(e.error))):s.resolve(e.result)});window.__novaPrivateStore={}})<\/script>\n';
            if (!/<head[\s>]/i.test(wrappedHtml)) {
              wrappedHtml = inline + '\n' + relaxed + '\n' + wrappedHtml;
            } else {
              wrappedHtml = wrappedHtml.replace(/<head(\s[^>]*)?>/i, (match) => match + '\n' + relaxed + inline);
            }
            wrappedHtml = wrappedHtml.replace(/<head(\s[^>]*)?>/i, (match) => match + '\n' + bridgeScriptTag);

            const blob = new Blob([wrappedHtml], { type: 'text/html' });
            blobUrl = URL.createObjectURL(blob);
            // partition must be set before src — see the register-success
            // branch above for why (guest storage session is provisioned
            // at first navigation, not on later attribute updates).
            const webview = createEl('webview', {
              // Same persistent partition as the primary path for
              // consistency, but be aware this fallback likely still won't
              // actually persist storage: blob: URLs get a fresh unique
              // origin every single createObjectURL() call, and localStorage
              // is partitioned by origin first — the webview partition
              // controls which disk-backed session cookies/storage live
              // in, but only helps if the origin asking for that storage
              // is itself stable across launches, which a blob: URL isn't.
              // This path only runs when /api/apps/serve/register fails,
              // so it's a degraded fallback, not the persistence fix —
              // if apps are landing here regularly, that failure itself
              // is the bug to chase next.
              partition: 'persist:' + (window.AppRegistry?.getApp?.(appId)?.partitionId || 'app_' + appId),
              style: 'width:100%;height:100%;border:none;display:block;'
            });

            if (webview.tagName !== 'WEBVIEW' && typeof FrameSecurity !== 'undefined' && typeof FrameSecurity.securifyFrame === 'function') {
              FrameSecurity.securifyFrame(webview);
            }

            contentEl.style.padding = '0';
            contentEl.appendChild(webview);
            // src set after DOM attachment — see primary path above.
            navigateInitialWebview(webview, blobUrl);

            // ── Revoke blob URL after load to free memory ──
            webview.addEventListener('load', () => {
              if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
              if (pkgData) {
                try {
                  const origin = new URL(webview.src).origin;
                  webview.contentWindow.postMessage({ type: '__nova_pkg_data', data: pkgData }, origin);
                } catch (_e) { /* cross-origin */ }
              }
            }, { once: true, signal: ac.signal });

          } catch (e) {
            launchNotice(contentEl, _t('apps.appmanager.failedToLoadApp', { message: e.message }), { danger: true });
          }
        }
      };
    }

    // Exposed so boot.js can reuse the exact same launch logic when
    // re-registering previously-installed apps at boot time, instead of a
    // separate incomplete implementation that never carried files/entry
    // through. See the header comment above for the full story.
    window.buildNovaAppConfig = buildNovaAppConfig;
(window.__novaLink?.registerApp ?? registerApp)({
  id: APP_MANAGER_ID,
  name: 'App Manager',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Install, manage, and customise .novaapp packages and web apps',
  defaultSize: [980, 640],
  minSize: [720, 480],
  // Routes a dropped file straight into the install flow, no matter which
  // tab/view is currently showing. Without this, only the empty-state drop
  // zone inside renderDetail() could catch a drop — anywhere else in the
  // window, the window manager's generic content-level drop handler would
  // take over instead (since no onDrop meant "no app-specific handling"),
  // silently writing the .novaapp file into the Files vault and opening it
  // there rather than installing it.
  async onDrop(file, state) {
    if (!file || typeof file.name !== 'string') return;
    if (!file.name.endsWith('.novaapp')) {
      Notify.show({ title: _t('apps.appmanager.invalidFileTitle'), body: _t('apps.appmanager.invalidFileBody'), type: 'error', appName: 'App Manager' });
      return;
    }
    const processFile = state?.content?._novaAppProcessFile;
    if (typeof processFile === 'function') {
      processFile(file);
    } else {
      // App Manager window isn't fully initialized yet (rare timing edge,
      // e.g. dropping mid-boot) — fail loudly rather than silently no-op.
      Notify.show({ title: _t('apps.appmanager.notReadyTitle'), body: _t('apps.appmanager.notReadyBody'), type: 'error', appName: 'App Manager' });
    }
  },
  async init(content, state, options = {}) {
    // ── NovaByte runtime guard — refuses to launch without AppDirs ──
    if (!window.AppDirs?.getAppDataPath(APP_MANAGER_ID, 'files')) {
      content.replaceChildren();
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.appmanager',
        hint: `${_t('apps.appmanager.appDataMissing')} ${_t('apps.appmanager.requiresNovaByte')}`,
      }));
      content.appendChild(warn);
      return;
    }
    const appManagementLibrary = options.novaLibraries
      ? await options.novaLibraries.import('os.app-management')
      : null;

    const APPS_KEY = 'nova_installed_apps';
    const HIDDEN_SYSTEM_APP_IDS = new Set([
      'com.nbosp.devconsole',
      'com.nbosp.events',
      'com.nbosp.inspector',
      'com.nbosp.modules',
      'com.nbosp.packages',
      'com.nbosp.perf',
      'com.nbosp.permissions',
      'com.nbosp.sysaccess',
      'com.nbosp.launcher',
      'com.nbosp.setup',
      'com.nbosp.novareg',
    ]);
    const LOG_KEY = 'nova_appmanager_log'; // legacy seed + fallback; live path is HKND/appmanager/log

    // ── AbortController for clean teardown of all listeners ──
    const ac = new AbortController();
    const listenerOpts = { signal: ac.signal };

    // ── Helpers ────────────────────────────────────────────────────
    const PackageStore = window.NovaAppPackageStore || null;
    const isSystemService = app =>
      app?.systemService === true || app?.headlessSystemService === true ||
      app?.manifest?.systemService === true;
    const isManagedSystemPackage = app => isSystemService(app);

    // svgIcon returns markup, not an element: wrap it so a kit row, button
    // or chip can hold an icon next to its text.
    function iconEl(name, size = 16, className = 'am-icon') {
      return createEl('span', { className, innerHTML: svgIcon(name, size), 'aria-hidden': 'true' });
    }

    // A kit text field keeps its <input> inside and forwards only a fixed set
    // of attributes to it; anything else reaches the input once the field is
    // in the document.
    function fieldAttr(field, name, value) {
      field.setAttribute(name, value);
      queueMicrotask(() => field.querySelector('input')?.setAttribute(name, value));
    }

    // An app's icon in a bordered box: its package image when it has one,
    // otherwise the shell's icon for its name (or the placeholder).
    function appIcon(app, className, size) {
      const box = createEl('span', { className, 'aria-hidden': 'true' });
      const iconSrc = resolveIcon(app);
      if (iconSrc) {
        const img = createEl('img', { src: iconSrc, draggable: 'false' });
        img.onerror = () => { box.replaceChildren(iconEl('/assets/no_app_icon.svg', size, 'am-icon-plain')); };
        box.appendChild(img);
      } else {
        box.appendChild(iconEl(app.icon || '/assets/no_app_icon.svg', size, 'am-icon-plain'));
      }
      return box;
    }

    // A centred message inside the list or the detail area. Catalogue
    // strings may carry simple markup (strong, code, br), so `html` is set
    // as markup; it comes from the locale catalogue, never from package data.
    function emptyState({ heading = null, html = null, icon = null, iconSize = 28 }) {
      const center = createEl('nova-center', { fill: true });
      const state = createEl('nova-empty-state', { heading });
      if (icon) state.appendChild(iconEl(icon, iconSize, 'am-empty-icon'));
      if (html) state.appendChild(createEl('div', { className: 'am-empty-text', innerHTML: html }));
      center.appendChild(state);
      return center;
    }

    // An action of a detail bar: a kit button with an icon and a label.
    function makeActionBtn(label, iconName, { variant = null, disabled = false, title = null } = {}, onClick) {
      const btn = createEl('nova-button', { variant, disabled, title });
      btn.append(iconEl(iconName, 12), createEl('span', { textContent: label }));
      btn.addEventListener('click', onClick, listenerOpts);
      return btn;
    }

    // A detail dialog (permissions, app info): a kit modal owned by this
    // window. The app owns `open`, so every close path removes it.
    function makeDetailDialog(title, description) {
      const dialog = createEl('nova-modal', { heading: title });
      const dialogBody = createEl('nova-vstack', { className: 'am-dialog-body', gap: 'normal' });
      if (description) {
        dialogBody.appendChild(createEl('div', { className: 'nova-caption am-dialog-desc', textContent: description }));
      }
      const closeBtn = createEl('nova-button', { textContent: _t('common.close') });
      const footer = createEl('nova-hstack', { justify: 'end' });
      footer.appendChild(closeBtn);
      const close = () => { dialog.open = false; dialog.remove(); };
      closeBtn.addEventListener('click', close, listenerOpts);
      dialog.addEventListener('close', close, listenerOpts);
      dialog.append(dialogBody, footer);
      root.appendChild(dialog);
      dialog.open = true;
      closeBtn.focus();
      return { dialog, body: dialogBody };
    }

    // Builds the CSP injected into sandboxed app HTML. Only the webapp
    // template needs frame-src — everything else gets none, since no other
    // template embeds external content. We validate appData.url rather than
    // trusting it outright: it's written by the app's own creator (or by
    // hand-editing manifest.json), not vetted, so a malformed or javascript:
    // value here must not end up unescaped inside an HTML attribute.

    function resolveIcon(app) {
      if (!app?.icon || typeof app.icon !== 'string') return null;
      if (/^data:|^https?:\/\//i.test(app.icon)) return app.icon;
      if (/^\/assets\/[A-Za-z0-9._/-]+$/.test(app.icon)) return app.icon;
      const files = app.files || app._files || {};
      const encoded = files[app.icon];
      if (encoded && typeof encoded === 'string') {
        const ext = (app.icon.split('.').pop() || '').toLowerCase();
        const mime = ext === 'svg' ? 'image/svg+xml'
          : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
          : ext === 'gif' ? 'image/gif'
          : ext === 'webp' ? 'image/webp'
          : ext === 'ico' ? 'image/x-icon'
          : 'image/png';
        return `data:${mime};base64,${encoded}`;
      }
      return null;
    }

    async function getStoredApps() {
      try {
        const list = PackageStore?.loadRegistry
          ? PackageStore.loadRegistry()
          : JSON.parse(localStorage.getItem(APPS_KEY) || '[]');
        const installed = PackageStore?.hydrateApps ? await PackageStore.hydrateApps(list) : list;
        const services = window.SystemServiceLoader?.listLoadedServices?.() || [];
        const serviceIds = new Set(services.map(service => service.id));
        const apps = [
          ...installed.filter(app => !serviceIds.has(app.id) && !isManagedSystemPackage(app)),
          ...services,
        ].map(app => {
          const registered = OS.apps?.[app.id];
          if (app.source === 'system-bundle' && registered?.source === 'system-bundle' &&
              typeof registered.icon === 'string' && registered.icon) {
            return { ...app, icon: registered.icon };
          }
          return app;
        });
        const knownIds = new Set(apps.map(app => app.id));
        for (const [id, entry] of Object.entries(OS.apps || {})) {
          if (knownIds.has(id) || id.startsWith('wa_') || id.startsWith('webapp_') ||
              isManagedSystemPackage(entry)) continue;
          apps.push({
            ...entry,
            id,
            source: 'system',
            system: true,
            builtin: true,
            version: entry.version || entry.manifest?.version || 'System',
            permissions: entry.permissions || entry.manifest?.permissions || [],
            optionalPermissions: entry.optionalPermissions || entry.manifest?.optionalPermissions || [],
          });
        }
        return apps;
      } catch (e) {
        console.warn('[AppManager] Failed to load installed packages:', e);
        return [];
      }
    }

    function saveStoredApps(list) {
      try {
        if (PackageStore?.saveRegistry) {
          PackageStore.saveRegistry(list.filter(app => !app.builtin && !isManagedSystemPackage(app)));
        } else {
          localStorage.setItem(APPS_KEY, JSON.stringify(list.filter(app => !app.builtin && !isManagedSystemPackage(app))));
        }
      } catch (e) {
        if (e.name === 'QuotaExceededError' || e.code === 22) {
          console.warn('[AppManager] localStorage quota exceeded while saving app metadata.');
        } else {
          console.warn('[AppManager] Failed to save installed app metadata:', e);
        }
      }
    }

    // Install log lives in the dev hive (HKND/appmanager/log); the scoped
    // localStorage key is the pre-registry seed and the fail-soft fallback.
    function getLog() {
      const r = (typeof window !== 'undefined' && window.NovaRegistry && typeof window.NovaRegistry.get === 'function')
        ? window.NovaRegistry : null;
      if (r) {
        try {
          const stored = r.get('HKND/appmanager/log');
          if (stored !== undefined) return Array.isArray(stored) ? stored : [];
        } catch { /* fall through to legacy */ }
      }
      try { return JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); }
      catch { return []; }
    }

    function pushLog(entry) {
      const log = getLog();
      log.unshift({ ...entry, ts: Date.now() });
      if (log.length > 200) log.length = 200;
      try {
        const r = (typeof window !== 'undefined' && window.NovaRegistry && typeof window.NovaRegistry.get === 'function')
          ? window.NovaRegistry : null;
        if (r) {
          try { r.set('HKND/appmanager/log', log, { type: 'REG_JSON', source: 'appmanager' }); return; }
          catch { /* fall through to legacy */ }
        }
        localStorage.setItem(LOG_KEY, JSON.stringify(log));
      }
      catch { /* quota — discard oldest silently */ }
    }

    function getPinned() { return OS.settings.get('pinnedApps') || []; }
    function getDisabled() {
      // Registry-backed (HKNU/apps/disabled) — RegistryPrefs normalizes both
      // legacy entry shapes (id strings and { id } objects).
      try { return (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.disabledApps) ? RegistryPrefs.disabledApps() : []; }
      catch { return []; }
    }
    function setDisabled(list) {
      try { if (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.setDisabledApps) RegistryPrefs.setDisabledApps(list); }
      catch { /* quota */ }
    }
    function getBootApps() {
      try { return (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.bootApps) ? RegistryPrefs.bootApps() : []; }
      catch { return []; }
    }
    function setBootApps(list) {
      try { if (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.setBootApps) RegistryPrefs.setBootApps(list); }
      catch { /* quota */ }
    }


    // ── URL host extraction (cached per URL string) ──
    const hostCache = new Map();
    function extractHost(urlStr) {
      if (hostCache.has(urlStr)) return hostCache.get(urlStr);
      let host = urlStr;
      try { host = new URL(urlStr).host; } catch { /* not a valid URL */ }
      hostCache.set(urlStr, host);
      return host;
    }

    // ── Debounced search input ──
    function debounce(fn, ms) {
      let timer = 0;
      return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), ms);
      };
    }

    // ── Untrusted-app dialog ──────────────────────────────────────────
    // Shown whenever a package's signature doesn't match any entry in
    // TrustStore. Replaces the old hard block that just printed a static
    // "blocked" message with no way forward — the user should be able to
    // see *why* it's untrusted and still choose to run it if they want,
    // the same way browsers let you click through an unknown-publisher
    // warning rather than refusing outright.
    //
    // trust-store.js defines three distinct untrusted states:
    //   1. No signature at all            → unsigned package
    //   2. Signature from unknown pub      → not in trust store
    //   3. Revoked signature               → cryptographically valid but individually pulled
    // This dialog surfaces each state accurately so the user can make an
    // informed decision rather than seeing a single generic warning.


    function registerNovaApp(appData) {
      if (!appData?.files) {
        console.warn('[AppManager] Package files missing for', appData?.id, '- app was not registered');
        return;
      }

      if (appData.icon && !/^data:|^https?:\/\//i.test(appData.icon) && appData.files[appData.icon]) {
        const encoded = appData.files[appData.icon];
        const ext = (appData.icon.split('.').pop() || '').toLowerCase();
        const mime = ext === 'svg' ? 'image/svg+xml'
          : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
          : ext === 'gif' ? 'image/gif'
          : ext === 'webp' ? 'image/webp'
          : ext === 'ico' ? 'image/x-icon'
          : 'image/png';
        appData = { ...appData, icon: `data:${mime};base64,${encoded}` };
      }

      const cfg = buildNovaAppConfig(appData);
      OS.apps[appData.id] = cfg;
      const ri = APP_REGISTRY.findIndex(a => a.id === appData.id);
      if (ri > -1) APP_REGISTRY[ri] = cfg;
      else APP_REGISTRY.push(cfg);
    }

    let installedApps = await getStoredApps();
    installedApps
      .filter(app => !app.builtin && !isManagedSystemPackage(app))
      .forEach(registerNovaApp);

    let lastInstalledSignature = computeInstalledSignature();

    function computeInstalledSignature() {
      try {
        const list = PackageStore?.loadRegistry
          ? PackageStore.loadRegistry()
          : JSON.parse(localStorage.getItem(APPS_KEY) || '[]');
        return list.map(a => [
          a.id || '', a.version || '', a.verified === true ? '1' : '0',
          a.signer || '', a.system === true ? '1' : '0',
          a.revoked === true ? '1' : '0', a.tampered === true ? '1' : '0',
          a.signature || ''
        ].join(':')).sort().join('|');
      } catch {
        return '';
      }
    }

    async function syncInstalledApps() {
      const sig = computeInstalledSignature();
      if (sig === lastInstalledSignature) return;
      lastInstalledSignature = sig;

      const fresh = await getStoredApps();
      const oldById = new Map(installedApps.map(a => [a.id, a]));
      const newById = new Map(fresh.map(a => [a.id, a]));

      for (const app of fresh) {
        if (app.builtin || isManagedSystemPackage(app)) continue;
        const prev = oldById.get(app.id);
        if (!prev || prev.version !== app.version) {
          registerNovaApp(app);
        }
      }

      installedApps = fresh;
      if (selectedPkgId && !newById.has(selectedPkgId)) {
        selectedPkgId = null;
      }
      if (typeof renderList === 'function') renderList();
      if (typeof renderDetail === 'function') renderDetail();
    }

    window.addEventListener('storage', e => {
      if (e.key === APPS_KEY) syncInstalledApps();
    });
    // The inventory lives in the registry now (system packages in
    // HKNS/apps/installed, the account's own installs in HKNU/apps/installed)
    // — live-sync on registry writes too (NovaReg, reg CLI, other windows).
    if (window.OS?.events?.on) {
      OS.events.on('nova:reg:changed', (event) => {
        if (event && (event.path === 'HKNS/apps/installed' || event.path === 'HKNU/apps/installed')) syncInstalledApps();
      });
    }

    setInterval(syncInstalledApps, 2000);

    // ── Shared state ───────────────────────────────────────────────
    let activeTab = 'packages';
    let selectedPkgId = null;

    // ── Root layout ────────────────────────────────────────────────
    // The window is a column of kit elements: the tab row over the active
    // panel. The content area is the window's scroll container, so the root
    // fills it.
    const root = createEl('nova-vstack', { className: 'nova-app am-root', height: '100%', gap: '0' });
    content.appendChild(root);

    // ── Tab bar ────────────────────────────────────────────────────
    const TABS = [
      { id: 'packages', label: _t('apps.appmanager.tabApps'), icon: 'package' },
      { id: 'webapps', label: _t('apps.appmanager.tabWebApps'), icon: 'globe' }
    ];
    const tabBtns = {};
    const tabBar = createEl('nova-tabs', { className: 'am-tabs', 'aria-label': _t('apps.appmanager.tabsAria') });
    for (const t of TABS) {
      const tab = createEl('nova-tab', { value: t.id, selected: t.id === activeTab });
      tab.append(iconEl(t.icon, 14), createEl('span', { textContent: t.label }));
      tabBtns[t.id] = tab;
      tabBar.appendChild(tab);
    }
    // One listener serves both tabs: a kit tab reports its value on select.
    tabBar.addEventListener('select', event => switchTab(event.detail.value), listenerOpts);
    root.appendChild(tabBar);

    function refreshTabStyles() {
      for (const tab of Object.values(tabBtns)) {
        tab.toggleAttribute('selected', tab.getAttribute('value') === activeTab);
      }
    }

    const body = createEl('nova-hstack', { className: 'am-body', expand: true, align: 'stretch' });
    root.appendChild(body);

    function switchTab(id) {
      activeTab = id;
      refreshTabStyles();
      body.replaceChildren();
      if (id === 'packages') renderPackagesPanel();
      else renderWebAppsPanel();
    }

    // ══════════════════════════════════════════════════════════════
    // PACKAGES PANEL
    // ══════════════════════════════════════════════════════════════
    function renderPackagesPanel() {
      // A split view: the sidebar (search, install, the app list) beside
      // the detail of the selected app.
      const panel = createEl('nova-hstack', { className: 'am-panel', expand: true, wrap: 'nowrap', align: 'stretch', gap: '0' });

      // ── Sidebar ────────────────────────────────────────────────
      const sidebar = createEl('nova-sidebar', { className: 'am-sidebar', 'aria-label': _t('apps.appmanager.tabApps') });

      // Toolbar: search + install
      const toolbar = createEl('nova-hstack', { className: 'am-toolbar' });
      const searchEl = createEl('nova-text-field', {
        type: 'search', id: 'app-installer-search-input', name: 'app-installer-search',
        placeholder: _t('apps.appmanager.searchPlaceholder'),
        className: 'am-search'
      });
      fieldAttr(searchEl, 'aria-label', _t('apps.appmanager.searchPlaceholder'));
      const installBtn = createEl('nova-button', { variant: 'primary' });
      installBtn.append(iconEl('plus', 12), createEl('span', { textContent: _t('apps.appmanager.installBtnLabel') }));
      toolbar.append(searchEl, installBtn);
      sidebar.appendChild(toolbar);

      const listEl = createEl('nova-scroll', { className: 'am-list', expand: true, axis: 'vertical' });
      sidebar.appendChild(listEl);

      // ── Detail panel ───────────────────────────────────────────
      const detail = createEl('nova-vstack', { className: 'am-detail', expand: true, gap: '0' });

      // Pick paths only, then read one package at a time in processFile. Returning
      // full file contents here duplicates large package buffers in the UI.
      installBtn.addEventListener('click', async () => {
        const picked = await SystemDialogs.open({
          title: _t('apps.appmanager.installDialogTitle'),
          multiple: true,
          pathOnly: true,
          accept: '.novaapp',
          filter: (name, isDir) => isDir || name.endsWith('.novaapp'),
        });
        if (!picked?.length) return;
        if (picked.length > 1) await processFiles(picked);
        else await processFile(picked[0]);
      }, listenerOpts);

      // ── Use disabled Set for O(1) lookups instead of Array.includes ──
      // Developer tools and the built-in launcher can be inspected on demand.
      // Registry-backed (HKNU/apps/showHidden) — RegistryPrefs preserves the
      // legacy '1'/'0' encoding and the old nova_show_system_apps default.
      let showHiddenApps = (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.showHiddenApps) ? RegistryPrefs.showHiddenApps() : false;
      const showHiddenChk = createEl('nova-checkbox', {
        id: 'app-manager-show-hidden',
        className: 'am-show-hidden',
        checked: showHiddenApps,
        textContent: _t('apps.appmanager.showHiddenApps')
      });
      showHiddenChk.addEventListener('change', () => {
        showHiddenApps = showHiddenChk.checked;
        try { if (typeof RegistryPrefs !== 'undefined' && RegistryPrefs.setShowHiddenApps) RegistryPrefs.setShowHiddenApps(showHiddenApps); } catch {}
        renderList();
      }, listenerOpts);
      sidebar.appendChild(showHiddenChk);
      // ── Verification badge ──────────────────────────────────────────────
      // Reads app.verified/app.signer/app.revoked. verified/signer are set
      // once at install time from AppPackage.verifyAgainstTrustStore's
      // result (see processFile) and never re-derived here. revoked,
      // however, CAN change after install — see boot.js's post-install
      // revocation scan, which flags app.revoked = true on restart if
      // NovaByte pulls a signature after the app was already installed.
      // That scan deliberately does NOT flip app.verified back to false
      // (verified reflects what was true when installed, revoked reflects
      // current trust status), so this badge must check revoked FIRST —
      // otherwise a revoked app keeps showing "✓ Verified" forever, which
      // would flatly contradict the revocation warning the user already
      // saw on boot.
      // Returns the kit badges for an app's trust state, in the order the
      // comment above sets: revoked before verified, tampered independent.
      function verifyBadges(app, { compact = false } = {}) {
        const badges = [];
        const isSystemSigned = app?.verified === true &&
          app?.signer === 'NovaByte System' &&
          app?.manifest?.system === true;
        if (isSystemSigned) {
          badges.push(createEl('nova-badge', { textContent: _t('apps.appmanager.badgeSystem'), title: _t('apps.appmanager.badgeSystemTitle') }));
        }
        if (app.tampered) {
          badges.push(createEl('nova-badge', { variant: 'danger', textContent: _t('apps.appmanager.badgeTampered'), title: _t('apps.appmanager.badgeTamperedTitle') }));
        }
        if (app.revoked) {
          badges.push(createEl('nova-badge', { variant: 'danger', textContent: _t('apps.appmanager.badgeRevoked'), title: _t('apps.appmanager.badgeRevokedTitle') }));
        }
        if (app.verified && !app.revoked) {
          // A green check beside "Tampered" reads as safe. In a list row,
          // "System" already says the signature verified.
          if (app.tampered || (compact && isSystemSigned)) return badges;
          badges.push(createEl('nova-badge', {
            className: 'am-badge-success',
            textContent: _t('apps.appmanager.badgeVerified'),
            title: _t('apps.appmanager.badgeVerifiedTitle', { signer: app.signer || _t('apps.appmanager.badgeVerifiedFallbackSigner') }),
          }));
        } else if (!app.revoked) {
          // Not verified and not revoked (revoked already implies "not a
          // trusted signer" via its own pill above, so don't also stack
          // "Unverified" on top of "Revoked" — that'd be saying the same
          // thing twice). This has to be an explicit check, not a
          // badges.length===0 fallback: tampered is independent of trust
          // status, so a tampered+unverified app must show BOTH, and a
          // length-based fallback would never fire once tampered pushed
          // something into the array first.
          badges.push(createEl('nova-badge', { variant: 'neutral', textContent: _t('apps.appmanager.badgeUnverified'), title: _t('apps.appmanager.badgeUnverifiedTitle') }));
        } else {
          // Revoked, and this WAS verified at install time (app.verified
          // is still true underneath — see the comment above this
          // function: revoked deliberately doesn't flip verified back to
          // false, since verified is a historical record of install-time
          // trust). But the badge is about CURRENT trust status, not
          // history, so a revoked signer shows as Unverified here even
          // though the underlying data still remembers it was once
          // legitimately signed.
          badges.push(createEl('nova-badge', { variant: 'neutral', textContent: _t('apps.appmanager.badgeUnverified'), title: _t('apps.appmanager.badgeUnverifiedRevokedTitle') }));
        }
        return badges;
      }

      // Selecting a row opens its detail; the kit row reports its value.
      listEl.addEventListener('select', event => {
        selectedPkgId = event.detail.value;
        renderList();
        renderDetail();
      }, listenerOpts);

      function renderList() {
        listEl.replaceChildren();
        const q = searchEl.value.trim().toLowerCase();
        const disabledSet = new Set(getDisabled());
        let visible = installedApps.filter(app => {
          if (isSystemService(app)) return showHiddenApps;
          return showHiddenApps || !(app.system === true && HIDDEN_SYSTEM_APP_IDS.has(app.id));
        });

        if (q) {
          visible = visible.filter(a =>
            a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q)
          );
        }

        // Sort only visible items (not the source array)
        const sorted = [...visible].sort((a, b) => a.name.localeCompare(b.name));

        if (!sorted.length) {
          // Catalogue strings may carry simple markup (strong, code, br);
          // they come from the locale catalogue, never from package data.
          listEl.appendChild(emptyState(q
            ? { heading: _t('apps.appmanager.noAppsMatch') }
            : showHiddenApps
              ? { heading: _t('apps.appmanager.emptyNoPackages'), html: _t('apps.appmanager.emptyClickInstall'), icon: 'package', iconSize: 28 }
              : { html: _t('apps.appmanager.emptyHiddenHint'), icon: 'package', iconSize: 28 }));
          return;
        }

        // ── Build list with DocumentFragment for batch DOM write ──
        const fragment = document.createDocumentFragment();

        sorted.forEach(app => {
          const isSel = app.id === selectedPkgId;
          const isDis = disabledSet.has(app.id);
          const item = createEl('nova-list-item', {
            className: `am-item${isDis ? ' am-item-disabled' : ''}`,
            value: app.id,
            selected: isSel,
          });
          const meta = createEl('nova-vstack', { className: 'am-item-meta', gap: '2' });
          const subtitle = createEl('nova-hstack', { className: 'am-item-subtitle nova-caption', wrap: 'wrap' });
          subtitle.appendChild(createEl('span', {
            textContent: `v${app.version || '1.0.0'}${isDis ? _t('apps.appmanager.disabledTag') : ''}`,
          }));
          subtitle.append(...verifyBadges(app, { compact: true }));
          // The name is package data: it goes in as text.
          meta.append(createEl('span', { className: 'am-item-name', textContent: app.name }), subtitle);
          item.append(appIcon(app, 'am-item-icon', 17), meta);

          fragment.appendChild(item);
        });

        listEl.appendChild(fragment);
      }

      async function confirmPackageUpdate(pkg, currentVersion) {
        const manifest = pkg.manifest;
        const appName = manifest.name || manifest.id;
        const nextVersion = manifest.version || '1.0.0';
        const isDowngrade = typeof AppPackage !== 'undefined'
          && AppPackage.compareVersions?.(nextVersion, currentVersion) === -1;
        // The system modal shows kit elements: the package icon between the
        // current and the incoming version, and a warning for a downgrade.
        // svgIcon sizes its own markup, so no app stylesheet is needed here.
        const body = createEl('nova-vstack', { gap: 'normal' });
        const iconSrc = resolveIcon({ ...manifest, files: pkg.files });
        const versions = createEl('nova-hstack', {
          gap: 'normal',
          'aria-label': `v${currentVersion || '1.0.0'} to v${nextVersion}`,
        });
        versions.append(
          createEl('span', { 'aria-hidden': 'true', innerHTML: svgIcon(iconSrc || manifest.icon || 'package', 28) }),
          createEl('nova-badge', { variant: 'neutral', textContent: `v${currentVersion || '1.0.0'}` }),
          createEl('span', { className: 'nova-caption', 'aria-hidden': 'true', innerHTML: svgIcon('arrow-right', 16) }),
          createEl('nova-badge', { textContent: `v${nextVersion}` }),
        );
        body.appendChild(versions);
        if (isDowngrade) {
          body.appendChild(createEl('nova-banner', {
            variant: 'warning',
            textContent: _t('apps.appmanager.downgradeWarning', { current: currentVersion, next: nextVersion }),
          }));
        }

        const result = await showModal(
          isDowngrade
            ? _t('apps.appmanager.downgradeTitle', { app: appName })
            : `${_t('apps.appmanager.updateLabel')} ${appName}`,
          body,
          [
            { label: _t('common.cancel'), value: null },
            {
              label: isDowngrade ? _t('apps.appmanager.downgradeLabel') : _t('apps.appmanager.updateLabel'),
              value: 'confirm',
              primary: true,
              danger: isDowngrade,
            },
          ],
          null,
          '',
          { variant: 'app-update' }
        );
        return result === 'confirm';
      }

      function renderDetail() {
        detail.replaceChildren();
        const app = installedApps.find(a => a.id === selectedPkgId);

        if (!app) {
          const drop = emptyState({
            heading: _t('apps.appmanager.dropZoneTitle'),
            html: _t('apps.appmanager.dropZoneBody'),
            icon: 'package',
            iconSize: 44,
          });
          drop.classList.add('am-drop-zone');
          drop.addEventListener('dragover', e => {
            e.preventDefault();
            drop.classList.add('is-dragover');
          }, listenerOpts);
          drop.addEventListener('dragleave', () => drop.classList.remove('is-dragover'), listenerOpts);
          drop.addEventListener('drop', e => {
            // Intentionally NOT calling processFile here, and NOT stopping
            // propagation: this zone only owns the visual highlight reset.
            // The actual install is handled once, centrally, by the
            // registerApp-level onDrop hook (via wm.js's content listener),
            // so every .novaapp drop — whether it lands here or anywhere
            // else in the window — goes through the same Scanner check
            // before install, with no risk of firing processFile twice.
            e.preventDefault();
            drop.classList.remove('is-dragover');
          }, listenerOpts);

          detail.appendChild(drop);
          return;
        }

        const disabledSet = new Set(getDisabled());
        const isDis = disabledSet.has(app.id);
        // isBoot reflects reality, not just the stored preference list:
        // list membership alone doesn't mean the grant still holds — it can
        // be revoked from the Permissions section, or expire via the 30-day
        // unused-app sweep, independently of this list. If the grant is
        // gone, the button should show "off" immediately on next render
        // rather than keep claiming "Starts at Boot" for an entry that
        // launchAutostartApps() will silently skip at next boot anyway.
        const hasAutostartGrant = typeof AppPermissionManager !== 'undefined' &&
          AppPermissionManager.isGranted('system:autostart', app.id);
        const isBoot = getBootApps().includes(app.id) && hasAutostartGrant;
        // The boot toggle itself should only ever appear for an app that
        // actually declared system:autostart in its manifest (required or
        // optional) — same principle as every other permission in this
        // list: a permission being *requestable* at all is gated by the
        // app asking for it up front, not by whatever buttons App Manager
        // happens to render. Without this, any installed app could be
        // pushed into requesting a permission it never declared, purely
        // because the button existed — that's App Manager granting
        // capabilities on the app's behalf, not the app asking for them.
        const declaresAutostart =
          (app.permissions || []).includes('system:autostart') ||
          (app.optionalPermissions || []).includes('system:autostart');

        // ── Header ─────────────────────────────────────────────
        const header = createEl('nova-hstack', { className: 'am-detail-header' });
        const hIcon = appIcon(app, `am-detail-icon${isDis ? ' am-item-disabled' : ''}`, 28);
        const hMeta = createEl('nova-vstack', { className: 'am-detail-meta', gap: '2' });
        const hSub = createEl('nova-hstack', { className: 'am-detail-subtitle nova-caption', wrap: 'wrap' });
        hSub.appendChild(createEl('span', {
          textContent: `v${app.version || '1.0.0'} · ${app.author || _t('apps.appmanager.unknownAuthor')}`,
        }));
        hSub.append(...verifyBadges(app));
        // Name and author are package data: they go in as text.
        hMeta.append(createEl('div', { className: 'nova-title am-detail-name', textContent: app.name }), hSub);
        header.append(hIcon, hMeta);
        detail.appendChild(header);

        // ── Actions ─────────────────────────────────────────────

        function getEffectivePermissions() {
          const manager = typeof AppPermissionManager !== 'undefined' ? AppPermissionManager : null;
          const permissionMap = window.AppPermissionsMap?.[app.id] || {};
          const registered = OS.apps?.[app.id] || {};
          const declarations = [
            ...(Array.isArray(app.permissions) ? app.permissions : []),
            ...(Array.isArray(app.optionalPermissions) ? app.optionalPermissions : []),
            ...(Array.isArray(app.manifest?.permissions) ? app.manifest.permissions : []),
            ...(Array.isArray(app.manifest?.optionalPermissions) ? app.manifest.optionalPermissions : []),
            ...(Array.isArray(registered.permissions) ? registered.permissions : []),
            ...(Array.isArray(registered.manifest?.permissions) ? registered.manifest.permissions : []),
            ...(Array.isArray(permissionMap.normal) ? permissionMap.normal : []),
            ...(Array.isArray(permissionMap.dangerous) ? permissionMap.dangerous : []),
            ...(manager?.getAppPermissions(app.id) || []).map(grant => grant.permission),
          ];
          return [...new Set(declarations.filter(permission => typeof permission === 'string'))].sort();
        }

        function openPermissionsDialog() {
          const manager = typeof AppPermissionManager !== 'undefined' ? AppPermissionManager : null;
          const permissions = getEffectivePermissions();
          const { body: dialogBody } = makeDetailDialog(_t('apps.appmanager.permissionsLabel'), _t('apps.appmanager.permissionsDialogDesc', { app: app.name }));
          if (!manager) {
            dialogBody.appendChild(createEl('nova-banner', {
              variant: 'warning',
              textContent: _t('apps.appmanager.permissionsManagerUnavailable'),
            }));
            return;
          }
          if (!permissions.length) {
            dialogBody.appendChild(createEl('div', {
              className: 'nova-caption',
              textContent: _t('apps.appmanager.noPermissions'),
            }));
            return;
          }

          // One row per permission: its label and id on the left, a kit
          // switch on the right. A denied permission shows its switch in the
          // danger tint so "asked and refused" reads differently from "never
          // asked".
          const rows = new Map();
          const list = createEl('nova-group', { className: 'am-perm-list' });
          function refreshPermission(permission) {
            const row = rows.get(permission);
            if (!row) return;
            const granted = manager.isGranted(permission, app.id);
            const denied = manager.isDenied(permission, app.id);
            row.toggle.checked = granted;
            row.toggle.setAttribute('aria-label', _t('apps.appmanager.permissionAria', { permission: manager.permissionLabel ? manager.permissionLabel(permission) : (manager.PERMISSION_CATEGORIES[permission]?.label || permission), app: app.name }));
            row.toggle.toggleAttribute('data-denied', denied);
          }

          for (const permission of permissions) {
            const metadata = manager.PERMISSION_CATEGORIES[permission];
            const label = manager.permissionLabel ? manager.permissionLabel(permission) : (metadata?.label || permission);
            const row = createEl('nova-row', { className: 'am-perm-row' });
            const text = createEl('nova-vstack', { className: 'am-perm-text', gap: '1' });
            text.append(
              createEl('span', { textContent: label }),
              createEl('span', { className: 'nova-caption', textContent: permission }),
            );
            const toggle = createEl('nova-toggle', { className: 'am-perm-toggle' });
            rows.set(permission, { toggle });
            refreshPermission(permission);
            toggle.addEventListener('change', async () => {
              toggle.busy = true;
              try {
                if (toggle.checked) {
                  if (manager.isDenied(permission, app.id)) await manager.resetPermission(permission, app.id);
                  if (permission === manager.PERMISSION_TYPES.SYSTEM_ROOT) {
                    await manager.requestPermission(permission, app.id, {
                      appName: app.name,
                      reason: _t('apps.appmanager.rootPermissionReason'),
                    });
                  } else {
                    await manager.grantPermission(permission, app.id, {
                      permanent: true,
                      reason: _t('apps.appmanager.manualGrantReason'),
                      grantedBy: 'user',
                    });
                  }
                } else {
                  await manager.revokePermission(permission, app.id);
                }
              } catch (error) {
                Notify.show({ title: _t('apps.appmanager.permissionNotChangedTitle'), body: error?.message || String(error), type: 'error', appName: 'App Manager' });
              } finally {
                // The switch shows the manager's answer, not the user's flip.
                refreshPermission(permission);
                toggle.busy = false;
              }
            }, listenerOpts);
            row.append(text, toggle);
            list.appendChild(row);
          }
          dialogBody.appendChild(list);
          const resetBtn = createEl('nova-button', { textContent: _t('apps.appmanager.resetAllPermissions') });
          // A stack stretches its children; the row keeps the button at its
          // own width on the left.
          const resetRow = createEl('nova-hstack');
          resetRow.appendChild(resetBtn);
          resetBtn.addEventListener('click', async () => {
            resetBtn.busy = true;
            try {
              await Promise.all(permissions.map(permission => manager.resetPermission(permission, app.id)));
              permissions.forEach(refreshPermission);
              Notify.show({ title: _t('apps.appmanager.permissionsResetTitle'), body: _t('apps.appmanager.permissionsResetBody', { app: app.name }), type: 'info', appName: 'App Manager' });
            } catch (error) {
              Notify.show({ title: _t('apps.appmanager.permissionsNotResetTitle'), body: error?.message || String(error), type: 'error', appName: 'App Manager' });
            } finally {
              resetBtn.busy = false;
            }
          }, listenerOpts);
          dialogBody.appendChild(resetRow);
        }

        function openAppInfoDialog() {
          const { body: dialogBody } = makeDetailDialog(_t('apps.appmanager.appInfoTitle'), app.name);
          const files = app.files || app._files;
          let packageBytes = 0;
          if (files && typeof files === 'object') {
            for (const value of Object.values(files)) {
              if (typeof value !== 'string') continue;
              const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
              packageBytes += Math.max(0, Math.floor(value.length * 3 / 4) - padding);
            }
          }
          const formatBytes = bytes => {
            if (!bytes) return app.size || _t('apps.appmanager.notAvailable');
            const units = ['B', 'KB', 'MB', 'GB'];
            let amount = bytes;
            let unit = 0;
            while (amount >= 1024 && unit < units.length - 1) {
              amount /= 1024;
              unit++;
            }
            return `${amount.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
          };
          const formatTime = value => {
            if (!value) return _t('apps.appmanager.notAvailable');
            const date = new Date(value);
            return Number.isNaN(date.getTime()) ? _t('apps.appmanager.notAvailable') : date.toLocaleString();
          };
          const sourceName = value => ({
            store: _t('apps.appmanager.sourceStore'),
            file: _t('apps.appmanager.sourceAppManager'),
            'app-manager': _t('apps.appmanager.sourceAppManager'),
            local: _t('apps.appmanager.sourceAppManager'),
            system: _t('apps.appmanager.sourceSystem'),
          }[value] || (typeof value === 'string' && value ? value : _t('apps.appmanager.notAvailable')));
          const details = [
            [_t('apps.appmanager.infoAppName'), app.name || _t('apps.appmanager.notAvailable')],
            [_t('apps.appmanager.infoAppVersion'), app.version || _t('apps.appmanager.notAvailable')],
            [_t('apps.appmanager.infoPackageId'), app.id],
            [_t('apps.appmanager.infoSize'), formatBytes(packageBytes)],
            [_t('apps.appmanager.infoInstallSource'), sourceName(app.source || (app.system ? 'system' : null))],
            [_t('apps.appmanager.infoInstalled'), formatTime(app.installedAt)],
            [_t('apps.appmanager.infoLastUpdateSource'), sourceName(app.lastUpdateSource)],
            [_t('apps.appmanager.infoLastUpdated'), formatTime(app.lastUpdatedAt)],
            [_t('apps.appmanager.infoDeveloper'), app.author || _t('apps.appmanager.notAvailable')],
            [_t('apps.appmanager.infoDescription'), app.description || _t('apps.appmanager.notAvailable')],
          ];
          const list = createEl('nova-group', { className: 'am-info-list' });
          for (const [label, value] of details) {
            list.appendChild(createEl('nova-row', {}, [
              createEl('span', { className: 'nova-caption am-info-label', textContent: label }),
              createEl('span', { className: 'am-info-value', textContent: String(value) }),
            ]));
          }
          dialogBody.appendChild(list);
        }

        async function forceStopApp({ notifyUser = true } = {}) {
          if (app.id === APP_MANAGER_ID) return;
          const windowIds = [...OS.windows.entries()]
            .filter(([, state]) => state.appId === app.id)
            .map(([windowId]) => windowId);
          await Promise.all(windowIds.map(windowId => WM.closeWindow(windowId, { forceKill: true })));
          const remainingSandboxes = window.AppSandbox?.getAllSandboxes?.()
            .filter(sandbox => sandbox.appId === app.id) || [];
          for (const sandbox of remainingSandboxes) {
            window.AppSandbox.terminateBackground(sandbox.sandboxId);
          }
          if (notifyUser) {
            Notify.show({ title: _t('apps.appmanager.appStoppedTitle'), body: _t('apps.appmanager.appStoppedBody', { app: app.name }), type: 'success', appName: 'App Manager' });
          }
        }

        async function clearAppData() {
          if (app.id === APP_MANAGER_ID) return;
          const result = await showModal(
            _t('apps.appmanager.clearDataLabel'),
            _t('apps.appmanager.clearDataBody', { app: app.name }),
            [{ label: _t('common.cancel') }, { label: _t('apps.appmanager.clearDataLabel'), value: 'confirm', primary: true }]
          );
          if (result !== 'confirm') return;
          await forceStopApp({ notifyUser: false });
          if (!window.AppSandbox?.clearAppPartition || !window.AppSandbox?.storageClear) {
            throw new Error(_t('apps.appmanager.errorStorageUnavailable'));
          }
          await window.AppSandbox.clearAppPartition(app.id);
          await window.AppSandbox.storageClear(app.id);
          // Counters reset; budget overrides survive (configuration, not data).
          try { window.AppSandbox.storageLedger?.resetForApp(app.id); } catch (e) { console.warn('[AppManager] ledger reset failed:', e); }
          if (window.AppDirs?.clearAppData) {
            const cleared = await window.AppDirs.clearAppData(app.id);
            if (!cleared) throw new Error(_t('apps.appmanager.errorFilesNotCleared'));
          } else if (window.AppDirs?.removeAppData) {
            await window.AppDirs.removeAppData(app.id);
            await window.AppDirs.ensureAppDataFolder?.(app.id);
          }
          for (const [storageKey, metadata] of Object.entries(window.AppDirs?.LS_MAP || {})) {
            if (metadata.pkg === app.id) localStorage.removeItem(storageKey);
          }
          Notify.show({ title: _t('apps.appmanager.dataClearedTitle'), body: _t('apps.appmanager.dataClearedBody', { app: app.name }), type: 'success', appName: 'App Manager' });
        }

        const managedService = isManagedSystemPackage(app);
        const firstBootOnly = app.id === 'com.nbosp.setup';
        // Launch is the primary action, and only for an app this window can
        // open: a managed service, the first-boot setup, the managed home,
        // App Manager itself and a disabled app all show it disabled.
        const launchBlocked = managedService || firstBootOnly || app.id === 'com.nbosp.launcher'
          || app.id === APP_MANAGER_ID || isDis;
        const launchBtn = makeActionBtn(
          managedService
            ? _t('apps.appmanager.managedByOs')
            : firstBootOnly
              ? _t('apps.appmanager.firstBootOnly')
              : app.id === 'com.nbosp.launcher'
              ? _t('apps.appmanager.openManagedHome')
              : (app.id === APP_MANAGER_ID) ? _t('apps.appmanager.alreadyRunning') : (isDis ? _t('apps.appmanager.launchDisabled') : _t('apps.appmanager.launchLabel')),
          'play',
          { variant: launchBlocked ? null : 'primary', disabled: launchBlocked },
          () => {
            if (launchBlocked) return;
            if ((app.devOnly === true || app.manifest?.devOnly === true || DEV_ONLY_APP_IDS.has(app.id)) &&
                OS.settings.get('devMode') !== true) {
              window.showModal(
                _t('apps.appmanager.devModeRequiredTitle'),
                _t('apps.appmanager.devModeRequiredBody', { app: app.name }),
                [{ label: _t('common.ok'), primary: true, value: true }]
              );
              return;
            }
            WM.createWindow(app.id);
          }
        );

        const toggleBlocked = managedService || app.id === APP_MANAGER_ID;
        const toggleBtn = makeActionBtn(
          managedService ? _t('apps.appmanager.managedByOs') : isDis ? _t('apps.appmanager.enableLabel') : _t('apps.appmanager.disableLabel'),
          isDis ? 'done' : 'no-entry',
          { disabled: toggleBlocked },
          () => {
            if (toggleBlocked) return;
            const d = getDisabled();
            setDisabled(isDis ? d.filter(id => id !== app.id) : [...d, app.id]);
            selectedPkgId = app.id;
            renderList();
            renderDetail();
            Notify.show({
              title: isDis ? _t('apps.appmanager.appEnabledTitle') : _t('apps.appmanager.appDisabledTitle'),
              body: isDis ? _t('apps.appmanager.appEnabledBody', { app: app.name }) : _t('apps.appmanager.appDisabledBody', { app: app.name }),
              type: 'success', appName: 'App Manager'
            });
          }
        );

        const uninstBtn = makeActionBtn(
          app.system ? _t('apps.appmanager.systemAppLabel') : _t('apps.appmanager.uninstallLabel'),
          app.system ? 'lock' : 'trash',
          {
            variant: app.system ? null : 'danger',
            disabled: app.system === true,
            title: app.system ? _t('apps.appmanager.systemAppNoUninstallTitle') : null,
          },
          () => doUninstall(app.id)
        );

        const permissionsBtn = makeActionBtn(
          _t('apps.appmanager.permissionsLabel'),
          'shield',
          {},
          openPermissionsDialog
        );
        const appInfoBtn = makeActionBtn(
          _t('apps.appmanager.appInfoTitle'),
          'info',
          {},
          openAppInfoDialog
        );
        const clearDataBtn = makeActionBtn(
          _t('apps.appmanager.clearDataLabel'),
          'trash',
          { variant: 'danger' },
          async () => {
            try {
              await clearAppData();
            } catch (error) {
              Notify.show({ title: _t('apps.appmanager.couldNotClearDataTitle'), body: error?.message || String(error), type: 'error', appName: 'App Manager' });
            }
          }
        );
        const clearDefaultsBtn = makeActionBtn(
          _t('apps.appmanager.clearDefaultsLabel'),
          'refresh',
          {},
          () => {
            if (typeof DefaultApps === 'undefined' || !DefaultApps.clearDefaultsForApp(app.id)) {
              Notify.show({ title: _t('apps.appmanager.defaultsNotClearedTitle'), body: _t('apps.appmanager.defaultsNotClearedBody'), type: 'error', appName: 'App Manager' });
              return;
            }
            Notify.show({ title: _t('apps.appmanager.defaultsClearedTitle'), body: _t('apps.appmanager.defaultsClearedBody', { app: app.name }), type: 'success', appName: 'App Manager' });
          }
        );
        const forceStopBtn = makeActionBtn(
          _t('apps.appmanager.forceStopLabel'),
          'no-entry',
          { variant: 'danger' },
          async () => {
            try {
              await forceStopApp();
            } catch (error) {
              Notify.show({ title: _t('apps.appmanager.couldNotStopTitle'), body: error?.message || String(error), type: 'error', appName: 'App Manager' });
            }
          }
        );
        if (app.id === APP_MANAGER_ID || managedService) {
          clearDataBtn.disabled = true;
          clearDataBtn.title = managedService
            ? _t('apps.appmanager.tooltipServiceNoData')
            : _t('apps.appmanager.tooltipCannotClearOwn');
        }
        if (app.id === APP_MANAGER_ID || managedService) {
          forceStopBtn.disabled = true;
          forceStopBtn.title = managedService
            ? _t('apps.appmanager.tooltipServiceNoStop')
            : _t('apps.appmanager.tooltipCannotStopSelf');
        }

        const bootBtn = makeActionBtn(
          isBoot ? _t('apps.appmanager.startsAtBoot') : _t('apps.appmanager.startAtBoot'),
          isBoot ? 'done' : 'shutdown',
          {},
          async () => {
            if (isBoot) {
              // Turning it off is just a preference change — no permission
              // implications, so no dialog. The system:autostart grant
              // itself is untouched; revoking that is a separate action in
              // the Permissions section, same as any other permission.
              setBootApps(getBootApps().filter(id => id !== app.id));
              selectedPkgId = app.id;
              renderList();
              renderDetail();
              Notify.show({ title: _t('apps.appmanager.removedFromBootTitle'), body: _t('apps.appmanager.removedFromBootBody', { app: app.name }), type: 'success', appName: 'App Manager' });
              return;
            }

            // Turning it on requires the actual grant, same as any other
            // permission — being in this list is a user preference, not
            // authorization by itself (see launchAutostartApps() in
            // boot.js, which checks both). isGranted() first so an app that
            // already holds the grant (e.g. declared it in its manifest and
            // was granted at install) doesn't get re-prompted here.
            const mgr = typeof AppPermissionManager !== 'undefined' ? AppPermissionManager : null;
            let granted = mgr ? mgr.isGranted('system:autostart', app.id) : false;
            if (mgr && !granted) {
              granted = await mgr.requestPermission('system:autostart', app.id, {
                appName: app.name,
                reason: _t('apps.appmanager.autostartPermissionReason'),
              });
            }
            if (!granted) {
              Notify.show({ title: _t('apps.appmanager.permissionRequiredTitle'), body: _t('apps.appmanager.permissionRequiredBody', { app: app.name }), type: 'warn', appName: 'App Manager' });
              return;
            }
            setBootApps([...getBootApps().filter(id => id !== app.id), app.id]);
            selectedPkgId = app.id;
            renderList();
            renderDetail();
            Notify.show({ title: _t('apps.appmanager.addedToBootTitle'), body: _t('apps.appmanager.addedToBootBody', { app: app.name }), type: 'success', appName: 'App Manager' });
          }
        );

        const actionBar = createEl('nova-hstack', { className: 'am-detail-actions', wrap: 'wrap' });
        actionBar.append(
          launchBtn,
          permissionsBtn,
          appInfoBtn,
          clearDataBtn,
          clearDefaultsBtn,
          forceStopBtn,
          ...(managedService || app.builtin || app.id === 'com.nbosp.launcher' ? [] : [toggleBtn]),
          ...(declaresAutostart ? [bootBtn] : []),
          uninstBtn
        );
        detail.appendChild(actionBar);

        // ── Info ────────────────────────────────────────────────
        const bodyEl = createEl('nova-scroll', { className: 'am-detail-body', expand: true, axis: 'vertical', padding: '18 20' });
        const sections = createEl('nova-vstack', { gap: 'normal' });
        if (app.description) {
          sections.appendChild(createEl('div', {
            className: 'am-detail-text',
            textContent: app.description // textContent — safe, no HTML injection
          }));
        }
        if (managedService) {
          sections.appendChild(createEl('div', {
            className: 'nova-caption',
            textContent: _t('apps.appmanager.managedServiceNote')
          }));
        }

        // Permissions
        const allPerms = [
          ...(app.permissions || []).map(p => ({ p, req: true })),
          ...(app.optionalPermissions || []).map(p => ({ p, req: false }))
        ];

        if (allPerms.length) {
          const section = createEl('nova-vstack', { gap: 'normal' });
          section.appendChild(createEl('div', {
            className: 'nova-caption am-section-title',
            textContent: _t('apps.appmanager.permissionsLabel'),
          }));
          const row = createEl('nova-hstack', { gap: 'tight', wrap: 'wrap' });

          // A permission chip is tinted by how much it exposes: file-system
          // and admin access are dangers, location and settings are warnings
          // and the rest take the accent.
          function permChip(p, req) {
            const chip = createEl('nova-badge', { textContent: p + (req ? '' : _t('apps.appmanager.optionalSuffix')) });
            if (['fs:access', 'admin:system'].includes(p)) chip.setAttribute('variant', 'danger');
            else if (['device:geolocation', 'system:settings'].includes(p)) chip.classList.add('am-badge-warning');
            return chip;
          }

          allPerms.forEach(({ p, req }) => { row.appendChild(permChip(p, req)); });
          section.appendChild(row);
          sections.appendChild(section);
        }

        bodyEl.appendChild(sections);
        detail.appendChild(bodyEl);
      }

      /**
       * Shut every running instance of one app down: open windows (forceKill —
       * a background-live grant must not turn this into an orphaned webview)
       * and backgrounded sandboxes. Used by the replace flow so an update
       * never swaps files under a live process; returns whether any window
       * was open (the caller may relaunch the app after the swap).
       */
      async function closeRunningAppInstances(appId) {
        let hadWindows = false;
        try {
          if (typeof WM !== 'undefined' && WM.closeWindow && typeof OS !== 'undefined' && OS.windows) {
            const openWindowIds = [];
            for (const [wid, wstate] of OS.windows) {
              if (wstate.appId === appId) openWindowIds.push(wid);
            }
            hadWindows = openWindowIds.length > 0;
            await Promise.all(openWindowIds.map(wid => WM.closeWindow(wid, { forceKill: true })));
          }
        } catch (_) { /* best-effort shutdown */ }
        try {
          if (typeof AppSandbox !== 'undefined' && AppSandbox.getAllSandboxes) {
            for (const sandbox of AppSandbox.getAllSandboxes()) {
              if (sandbox.appId === appId && sandbox.backgrounded) {
                AppSandbox.terminateBackground(sandbox.sandboxId);
                if (typeof Notify !== 'undefined' && Notify.unpin) Notify.unpin(`pin_bg_${appId}`);
              }
            }
          }
        } catch (_) { /* best-effort shutdown */ }
        return hadWindows;
      }

      async function processFile(file, { quietSuccess = false } = {}) {
        if (!file.name.endsWith('.novaapp')) {
          Notify.show({ title: _t('apps.appmanager.invalidFileTitle'), body: _t('apps.appmanager.invalidFileBody'), type: 'error', appName: 'App Manager' });
          return 'failed';
        }

        try {
            let raw;
            // NB: synthetic File objects created via `new File(...)` under NW.js
            // still carry a string `.path`, but it is '' — readFile('') throws
            // ENOENT open ''. Only trust the native fast-path for non-empty paths;
            // anything else falls through to the file.text() branch.
            if (typeof file.path === 'string' && file.path) {
              if (typeof require !== 'function') throw new Error(_t('apps.appmanager.errorNativeAccess'));
              raw = await require('fs').promises.readFile(file.path, 'utf8');
            } else if (typeof file.text === 'function') {
              raw = await file.text();
            } else {
              raw = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(reader.error || new Error(_t('apps.appmanager.errorCouldNotRead')));
                reader.readAsText(file);
              });
            }
            let pkg;

            try {
              pkg = JSON.parse(raw);
            } catch (_) {
              // SECURITY: Removed require('vm').runInThisContext() — this was executing
              // arbitrary untrusted code in the main context (equivalent to eval()).
              // Obfuscated packages must now be in valid JSON format.
              throw new Error(_t('apps.appmanager.errorNotValidJson'));
            }

            if (!pkg.manifest?.id || !pkg.manifest?.name || !pkg.manifest?.version) {
              throw new Error(_t('apps.appmanager.errorMissingManifestFields'));
            }
            if (typeof pkg.manifest.entry !== 'string'
              || typeof pkg.files?.[pkg.manifest.entry] !== 'string') {
              throw new Error(`Package entry "${pkg.manifest.entry || ''}" is missing from files`);
            }

            // ── Malware/heuristic scan ──
            // Runs before trust/integrity checks: a valid signature or
            // matching hash says nothing about whether the *contents* are
            // safe to run, only who signed them / whether they've changed
            // since. Scan every file entry in the package, not just the
            // manifest's declared entry point — a payload could be stashed
            // in any bundled file.
            const packageScanner = window.Scanner || globalThis.Scanner;
            if (typeof packageScanner?.scanBase64 !== 'function') {
              throw new Error('Package content scanner is unavailable; installation was refused');
            }
            if (pkg.files && typeof pkg.files === 'object') {
              for (const [relPath, rawB64] of Object.entries(pkg.files)) {
                if (typeof rawB64 !== 'string') {
                  throw new Error(`Package file "${relPath}" is not encoded text; installation was refused`);
                }
                let verdict;
                try {
                  verdict = await packageScanner.scanBase64(relPath, rawB64);
                } catch (err) {
                  throw new Error(`Package content scan failed for "${relPath}": ${err?.message || err}`);
                }
                if (!verdict.safe) {
                  await showMaliciousFileDialog(pkg.manifest, { fileName: relPath, reason: verdict.reason });
                  return;
                }
              }
            }

            // ── Signature verification against the trust store ──
            // SECURITY: The previous implementation's fallback accepted any
            // package where `signature === sha256(payload)` — that's not a
            // verification, it's an attacker computing the hash of their own
            // (arbitrary, unmodified) payload and pasting it into the
            // signature field, which will always match. It proved nothing
            // about who published the package. Real verification requires
            // checking against a public key from a trust store: only the
            // holder of the matching PRIVATE key could have produced a
            // signature that validates, so this can't be self-satisfied.
            // ── Integrity check — computed up front, before the trust-store
            // check, purely so BOTH dialogs below can show it as a package
            // detail. Trust (who signed it) and integrity (is it unmodified)
            // are separate axes — a package can fail one without failing the
            // other — so this result is informational at this point; the
            // actual "block install" decision for tampering still happens
            // in its own step further down, with its own harder confirmation.
            let integrityStatus = 'unavailable'; // 'ok' | 'failed' | 'unavailable'
            let mismatchedFiles = [];
            // A block recorded with method 'none' (or without a payload
            // digest) has no hashes to compare — verifyIntegrity() now fails
            // it closed, so gate the status on a real recorded method here
            // and keep reporting 'unavailable' (never hashed) rather than
            // 'failed' (tampered) for those packages.
            if (pkg.integrity && pkg.integrity.method && pkg.integrity.method !== 'none'
              && pkg.integrity.payloadHash
              && typeof AppPackage !== 'undefined' && typeof AppPackage.verifyIntegrity === 'function') {
              try {
                const integrityOk = await AppPackage.verifyIntegrity(pkg);
                integrityStatus = integrityOk ? 'ok' : 'failed';
              } catch (_) { integrityStatus = 'failed'; }

              if (integrityStatus === 'failed') {
                // verifyIntegrity() only returns a boolean, so recompute
                // per-file hashes here purely to show the user which
                // file(s) look altered — this list is informational only.
                try {
                  const fresh = await AppPackage.computeIntegrity(pkg, pkg.integrity.method);
                  mismatchedFiles = Object.keys(pkg.integrity.fileHashes || {})
                    .filter(f => fresh.fileHashes?.[f] !== pkg.integrity.fileHashes[f]);
                } catch (_) { /* best-effort only */ }
              }
            }

            let verified = false;
            let signer = null;
            let result = null;
            try {
              if (typeof AppPackage !== 'undefined' && typeof AppPackage.verifyAgainstTrustStore === 'function'
                  && typeof TrustStore !== 'undefined') {
                const revocationCheck = typeof TrustStore.isRevoked === 'function' ? TrustStore.isRevoked : undefined;
                result = await AppPackage.verifyAgainstTrustStore(pkg, TrustStore.list(), revocationCheck);
                verified = result.trusted;
                signer = result.signer;
                if (result.revoked) {
                  // Cryptographically valid, but this specific signed
                  // package was individually pulled — surface that
                  // distinction rather than just showing the generic
                  // "Unverified" state, since the two mean very different
                  // things to a user deciding whether to proceed.
                  signer = null;
                  console.warn('[AppManager] Package signature is on the revocation list — refusing trust regardless of otherwise-valid signature.');
                }
              }
            } catch (_) { verified = false; }

            // ── System-impersonation hard block ──
            // Checked BEFORE the ordinary trust/integrity dialogs below.
            // Those dialogs assume ambiguity ("could be a legit unsigned
            // dev app") and offer a bypass. A package claiming system:true
            // that fails verification has no such ambiguous legitimate
            // case, so it never reaches that bypass-capable branch at all.
            if (await isSuspectedSystemImpersonation(pkg, { verified, integrityStatus })) {
              await showSystemImpersonationDialog(pkg.manifest);
              return;
            }

            // Trust and/or integrity failure gate. Same four shapes as the
            // launch path, and for the same reason: a combo (both fail)
            // gets ONE dialog instead of two chained ones; either failing
            // alone still uses its own existing single dialog unchanged.
            const trustFailed = !verified;
            const integrityFailed = integrityStatus === 'failed';

            if (trustFailed && integrityFailed) {
              const proceeded = await showCombinedTrustIntegrityDialog(
                { ...pkg.manifest, signature: pkg.signature, revoked: result?.revoked, integrityStatus },
                { mismatchedFiles }
              );
              if (!proceeded) return;
            } else if (trustFailed) {
              const proceeded = await showUntrustedAppDialog(
                { ...pkg.manifest, signature: pkg.signature, revoked: result?.revoked, integrityStatus },
                {}
              );
              if (!proceeded) return;
            } else if (integrityFailed) {
              // ── Tamper block — separate from signature trust ──
              // A valid, trusted signature only proves who signed the
              // ORIGINAL package; it says nothing about whether these bytes
              // are still that original. Deliberately not folded into
              // showUntrustedAppDialog: that dialog answers "do we trust
              // the publisher?", this one answers "is this still what the
              // publisher shipped?" — reached here only when trust passed
              // but bytes were altered afterward (trusted signer, tampered).
              const proceeded = await showTamperDetectedDialog(pkg.manifest, { mismatchedFiles });
              if (!proceeded) return;
            }

            // Resolve and persist the app's shared libraries with the install.
            // Without the records the launch-time bootstrap sees an empty
            // library catalog and rejects every `uses` entry. Resolving
            // before the replace step means a failure leaves the old install alone.
            const resolvedLibraries = typeof AppPackage !== 'undefined' && typeof AppPackage.resolveLibraries === 'function'
              ? await AppPackage.resolveLibraries(pkg, {
                trustStore: typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function'
                  ? TrustStore.list()
                  : [],
                revocationCheck: typeof TrustStore !== 'undefined' && typeof TrustStore.isRevoked === 'function'
                  ? TrustStore.isRevoked
                  : undefined,
              })
              : { packages: [], hashes: [] };

            // ── Handle replacement of existing install ──
            const idx = installedApps.findIndex(a => a.id === pkg.manifest.id);
            const previousInstall = idx > -1 ? installedApps[idx] : null;
            const installedBuild = previousInstall?.manifest?.buildNumber ?? previousInstall?.buildNumber;
            if (pkg.manifest?.buildNumber !== undefined || installedBuild !== undefined) {
              if (typeof AppPackage === 'undefined' || typeof AppPackage.assertBuildCounter !== 'function') {
                throw new Error('Build counter verification is unavailable; package install was refused');
              }
              await AppPackage.assertBuildCounter(pkg, previousInstall, {
                verified,
                signerIdentity: result?.signerIdentity,
                trustStore: typeof TrustStore !== 'undefined' && typeof TrustStore.list === 'function'
                  ? TrustStore.list()
                  : [],
                revocationCheck: typeof TrustStore !== 'undefined' && typeof TrustStore.isRevoked === 'function'
                  ? TrustStore.isRevoked
                  : undefined,
              });
            }
            const replacingSystemApp = !!previousInstall &&
              (previousInstall.system === true || previousInstall.source === 'system-bundle' || previousInstall.builtin);
            if (replacingSystemApp) {
              // A system app only stays a system app (trusted launch, survives
              // reboot) if the package is first-party signed, intact, and
              // physically swapped into the bundled apps folder. Anything
              // weaker would install as a 'file' source and get overwritten by
              // boot reconcile, so refuse it instead of half-replacing.
              const firstParty = verified === true && signer === 'NovaByte System'
                && pkg.manifest?.system === true && !integrityFailed && integrityStatus === 'ok';
              const watcher = window.NovaPackageWatcher;
              if (!firstParty || typeof watcher?.replaceBundle !== 'function') {
                throw new Error(_t('apps.appmanager.errorCannotReplaceSystem'));
              }
              const confirmSystem = await confirmPackageUpdate(pkg, previousInstall.version);
              if (!confirmSystem) return;
              const swap = await watcher.replaceBundle(pkg.manifest.id, raw);
              if (!swap.ok) throw new Error(_t('apps.appmanager.errorCannotReplaceSystem'));
              lastInstalledSignature = null;
              await syncInstalledApps();
              selectedPkgId = pkg.manifest.id;
              renderList();
              renderDetail();
              if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
              if (!quietSuccess) {
                Notify.show({ title: _t('apps.appmanager.appInstalledTitle'), body: _t('apps.appmanager.appInstalledBody', { app: pkg.manifest.name, version: pkg.manifest.version }), type: 'success', appName: 'App Manager' });
              }
              return 'installed';
            }
            if (idx > -1) {
              if (!await confirmPackageUpdate(pkg, installedApps[idx].version)) return;
              // Close-first (2026-11-16): the running app must be shut down
              // BEFORE its registry entry, package files and store record are
              // swapped — otherwise the open window keeps executing the old
              // code against a half-replaced install, and backgrounded
              // sandboxes survive the registry delete entirely.
              await closeRunningAppInstances(pkg.manifest.id);
              delete OS.apps[pkg.manifest.id];
              const ri = APP_REGISTRY.findIndex(a => a.id === pkg.manifest.id);
              if (ri > -1) APP_REGISTRY.splice(ri, 1);
              if (PackageStore?.removeApp) await PackageStore.removeApp(pkg.manifest.id, { updateRegistry: false });
              installedApps.splice(idx, 1);
            }

            // IMPORTANT: do not mutate pkg.files after signature verification.
            // The package signature covers the exact manifest + file map. Older
            // code inlined CSS/JS here after verification, which changed the
            // signed file set and made a correctly signed package look
            // unverified on the next startup. AppSandbox already serves the
            // package files together, so no post-verification rewriting is
            // necessary.

            const system = verified === true &&
              signer === 'NovaByte System' &&
              pkg.manifest?.system === true;
            const appData = {
              novabyte_app: pkg.novabyte_app,
              compiled_at: pkg.compiled_at,
              ...pkg.manifest,
              manifest: pkg.manifest,
              files: pkg.files,
              signature: pkg.signature,
              signing: pkg.signing,
              integrity: pkg.integrity || null,
              verified,
              signer,
              signerIdentity: result?.signerIdentity || null,
              system,
              // SECURITY (2026-11-12 audit, finding F2): never inherit the
              // previous install's source on replace. Bundled system apps
              // carry source 'system-bundle', and the UnrestrictedGate's
              // provenance check trusts exactly that value — inheriting it
              // here would let a replacement install masquerade as
              // boot-reconciled system content. A package installed
              // through this dialog is a FILE install, period; only
              // boot.reconcileBundledNovaApps() may mint 'system-bundle'.
              source: 'file',
              installedAt: previousInstall?.installedAt || Date.now(),
              lastUpdateSource: previousInstall ? 'file' : null,
              lastUpdatedAt: previousInstall ? Date.now() : previousInstall?.lastUpdatedAt || null,
              revoked: result?.revoked || false,
              tampered: integrityFailed
            };
            if (PackageStore?.installApp) {
              Object.assign(appData, await PackageStore.installApp({
                ...appData,
                libraryPackages: resolvedLibraries.packages,
                libraryHashes: resolvedLibraries.hashes,
              }));
            }
            installedApps.push(appData);
            saveStoredApps(installedApps);
             registerNovaApp(appData);
             pushLog({ action: 'install', appId: appData.id, label: `${appData.name} v${appData.version} installed` });
             selectedPkgId = appData.id;
             try { await window.AppDirs?.ensureAppDataFolder?.(appData.id); } catch (_e) { /* best-effort */ }
            renderList();
            renderDetail();
            if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
            if (typeof WM !== 'undefined' && typeof WM.updateTaskbar === 'function') WM.updateTaskbar();
            if (!quietSuccess) {
              Notify.show({ title: _t('apps.appmanager.appInstalledTitle'), body: _t('apps.appmanager.appInstalledBody', { app: appData.name, version: appData.version }), type: 'success', appName: 'App Manager' });
            }
            return 'installed';
        } catch (err) {
            Notify.show({ title: _t('apps.appmanager.installFailedTitle'), body: String(err.message || err), type: 'error', appName: 'App Manager' });
            return 'failed';
        }
      }

      async function processFiles(files) {
        // The kit's busy state blocks a second click and shows a spinner.
        installBtn.busy = true;
        let installed = 0;
        let failed = 0;
        let skipped = 0;
        try {
          for (const file of files) {
            const result = await processFile(file, { quietSuccess: true });
            if (result === 'installed') installed++;
            else if (result === 'failed') failed++;
            else skipped++;
          }
        } finally {
          installBtn.busy = false;
        }
        const parts = [_t('apps.appmanager.batchInstalled', { count: installed })];
        if (failed) parts.push(_t('apps.appmanager.batchFailed', { count: failed }));
        if (skipped) parts.push(_t('apps.appmanager.batchSkipped', { count: skipped }));
        Notify.show({
          title: _t('apps.appmanager.batchCompleteTitle'),
          body: parts.join(', ') + '.',
          type: failed ? 'error' : 'success',
          appName: 'App Manager'
        });
      }

      // Exposed so the registerApp-level onDrop hook (below, outside this
      // closure) can route a dropped .novaapp straight into the install
      // flow, regardless of which tab/view is currently showing — the
      // in-page drop zone above only exists in the empty "no app selected"
      // state, so without this a drop anywhere else in the window would
      // fall through to the window manager's generic fallback instead.
      content._novaAppProcessFile = processFile;

      async function doUninstall(appId) {
        const app = installedApps.find(a => a.id === appId);
        if (!app) return;

        // System apps are not user-removable, full stop — matches the
        // original bundled-.js behavior before these were repackaged as
        // .novaapp. This check lives here (not just in the button) so it
        // holds regardless of what calls doUninstall.
        if (app.system) {
          Notify.show({
            title: _t('apps.appmanager.cannotUninstallTitle'),
            body: _t('apps.appmanager.cannotUninstallBody', { app: app.name }),
            type: 'error', appName: 'App Manager'
          });
          return;
        }

        const uninstallResult = await showModal(
          _t('apps.appmanager.uninstallDialogTitle'),
          _t('apps.appmanager.uninstallDialogBody', { app: app.name, version: app.version }),
          [{ label: _t('common.cancel') }, { label: _t('apps.appmanager.uninstallLabel'), value: 'confirm', danger: true }]
        );
        if (uninstallResult !== 'confirm') return;

        let removalResult;
        try {
          if (typeof appManagementLibrary?.uninstallApp !== 'function') {
            throw new Error('OS library os.app-management is unavailable');
          }
          removalResult = await appManagementLibrary.uninstallApp(appId);
        } catch (e) {
          console.error('[AppManager] Failed to uninstall app', appId, e);
          Notify.show({
            title: _t('apps.appmanager.uninstallFailedTitle'),
            body: e?.message || String(e),
            type: 'error',
            appName: 'App Manager',
          });
          return false;
        }
        pushLog({ action: 'uninstall', appId: app.id, label: `${app.name} v${app.version} uninstalled` });

        installedApps = installedApps.filter(a => a.id !== appId);
        saveStoredApps(installedApps);
        delete OS.apps[appId];
        const ri = APP_REGISTRY.findIndex(a => a.id === appId);
        if (ri > -1) APP_REGISTRY.splice(ri, 1);

        if (WM.updateTaskbar) WM.updateTaskbar();
        if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
        selectedPkgId = null;
        renderList();
        renderDetail();
        if (typeof refreshStats === 'function') refreshStats();
        if (removalResult?.cleanupErrors?.length) {
          Notify.show({
            title: _t('apps.appmanager.appUninstalledTitle'),
            body: removalResult.cleanupErrors.map(error => `${error.step}: ${error.message}`).join('; '),
            type: 'warn',
            appName: 'App Manager',
          });
        }
        Notify.show({ title: _t('apps.appmanager.appUninstalledTitle'), body: _t('apps.appmanager.appUninstalledBody', { app: app.name }), type: 'success', appName: 'App Manager' });
        return true;
      }

      // ── Debounced search to avoid excessive re-renders ──
      searchEl.addEventListener('input', debounce(renderList, 150), listenerOpts);
      panel.addEventListener('dragover', e => e.preventDefault(), listenerOpts);
      panel.addEventListener('drop', e => {
        // Intentionally NOT calling processFile here, and NOT stopping
        // propagation — see the matching comment on the empty-state drop
        // zone in renderDetail(). This listener predates that one and was
        // the actual cause of files getting processed twice (once here,
        // once via the registerApp-level onDrop that fires when the event
        // bubbles to wm.js's content listener): both ran processFile
        // independently, so a single drop showed the install/warning
        // dialog twice. Now there's exactly one path — this just prevents
        // the browser's default "navigate to dropped file" behavior.
        e.preventDefault();
      }, listenerOpts);

      panel.append(sidebar, detail);
      body.appendChild(panel);
      renderList();
      renderDetail();
    }

    // ══════════════════════════════════════════════════════════════
    // WEB APPS PANEL
    // ══════════════════════════════════════════════════════════════
    function renderWebAppsPanel() {
      const wam = typeof WebAppManager !== 'undefined' ? WebAppManager : null;

      function getAllWebApps() { return wam ? wam.getAllApps() : []; }

      // The same split as the packages tab: the list of web apps beside
      // the add form or the selected app's detail.
      const panel = createEl('nova-hstack', { className: 'am-panel', expand: true, wrap: 'nowrap', align: 'stretch', gap: '0' });

      // ── Sidebar ──────────────────────────────────────────────────
      const sidebar = createEl('nova-sidebar', { className: 'am-sidebar', 'aria-label': _t('apps.appmanager.tabWebApps') });

      const toolbar = createEl('nova-hstack', { className: 'am-toolbar' });
      const searchEl = createEl('nova-text-field', {
        type: 'search', id: 'notes-tasks-search-input', name: 'notes-tasks-search',
        placeholder: _t('apps.appmanager.searchPlaceholder'),
        className: 'am-search'
      });
      fieldAttr(searchEl, 'aria-label', _t('apps.appmanager.searchPlaceholder'));
      const addBtn = createEl('nova-button', { variant: 'primary' });
      addBtn.append(iconEl('plus', 12), createEl('span', { textContent: _t('apps.appmanager.addLabel') }));
      toolbar.append(searchEl, addBtn);
      sidebar.appendChild(toolbar);

      const listEl = createEl('nova-scroll', { className: 'am-list', expand: true, axis: 'vertical' });
      sidebar.appendChild(listEl);

      // ── Right panel ──────────────────────────────────────────────
      const right = createEl('nova-vstack', { className: 'am-detail', expand: true, gap: '0' });

      let selectedWebId = null;

      function launchWebApp(wa) {
        // Delegates to the shared helper in registry.js so every launch
        // path (this Open button, launchpad, desktop shortcut, taskbar)
        // builds the window identically. See registry.js openWebApp().
        if (typeof window.openWebApp === 'function') {
          window.openWebApp(wa.id);
          return;
        }
        // Fallback if registry.js hasn't loaded for some reason.
        const tempId = 'webapp_' + wa.id;
        if (!OS.apps[tempId] && typeof window.buildWebAppEntry === 'function') {
          OS.apps[tempId] = window.buildWebAppEntry(wa);
        }
        WM.createWindow(tempId);
      }

      // A web app's icon: its image when it has a URL or data icon, the
      // character it stores (an emoji) when it does not, else a globe.
      function webIcon(wa, className, size) {
        const box = createEl('span', { className, 'aria-hidden': 'true' });
        if (wa.icon && /^data:|^https?:\/\//i.test(wa.icon)) {
          const img = createEl('img', { src: wa.icon, draggable: 'false' });
          img.onerror = () => { box.replaceChildren(iconEl('globe', size)); };
          box.appendChild(img);
        } else {
          box.appendChild(iconEl(wa.icon || 'globe', size));
        }
        return box;
      }

      // Selecting a row opens its detail; the kit row reports its value.
      listEl.addEventListener('select', event => {
        selectedWebId = event.detail.value;
        renderList();
        renderDetail();
      }, listenerOpts);

      function renderList() {
        listEl.replaceChildren();
        const q = searchEl.value.trim().toLowerCase();
        let apps = getAllWebApps();
        if (q) apps = apps.filter(a =>
          a.name.toLowerCase().includes(q) || (a.url || '').toLowerCase().includes(q)
        );

        if (!apps.length) {
          listEl.appendChild(emptyState({
            heading: q ? _t('apps.appmanager.webNoMatches') : null,
            html: q ? null : _t('apps.appmanager.webEmptyHint'),
            icon: q ? null : 'globe',
          }));
          return;
        }

        // ── Batch DOM write with DocumentFragment ──
        const fragment = document.createDocumentFragment();

        apps.forEach(wa => {
          const isSel = wa.id === selectedWebId;
          const host = extractHost(wa.url);
          const item = createEl('nova-list-item', {
            className: 'am-item am-web-item',
            value: wa.id,
            selected: isSel,
          });
          const meta = createEl('nova-vstack', { className: 'am-item-meta', gap: '2' });
          meta.append(
            createEl('span', { className: 'am-item-name', textContent: wa.name }),
            createEl('span', { className: 'am-item-subtitle nova-caption', textContent: host }),
          );
          item.append(webIcon(wa, 'am-item-icon', 16), meta);

          fragment.appendChild(item);
        });

        listEl.appendChild(fragment);
      }

      function renderDetail() {
        right.replaceChildren();
        const wa = getAllWebApps().find(a => a.id === selectedWebId);

        if (!wa) {
          // ── Add form ────────────────────────────────────────────
          const wrap = createEl('nova-scroll', { className: 'am-web-scroll', expand: true, axis: 'vertical', padding: '28' });
          const card = createEl('nova-card', { className: 'am-web-card' });
          const form = createEl('nova-vstack', { gap: 'normal' });
          form.appendChild(createEl('nova-vstack', { gap: '1' }, [
            createEl('div', { className: 'nova-title', textContent: _t('apps.appmanager.addWebAppTitle') }),
            createEl('div', { className: 'nova-caption', textContent: _t('apps.appmanager.addWebAppSub') }),
          ]));

          const urlField = createEl('nova-field', { label: _t('apps.appmanager.urlLabel') });
          const urlInp = createEl('nova-text-field', {
            type: 'url', id: 'web-app-url-input', name: 'web-app-url', placeholder: 'https://example.com',
          });
          urlField.appendChild(urlInp);
          const nameField = createEl('nova-field', { label: _t('apps.appmanager.nameLabel') });
          const nameInp = createEl('nova-text-field', {
            type: 'text', id: 'web-app-name-input', name: 'web-app-name', placeholder: _t('apps.appmanager.namePlaceholder'),
          });
          nameField.appendChild(nameInp);

          // ── Custom icon (optional) ──────────────────────────────
          // Icons are stored inline as a data: URL string (see
          // WebAppManager.LIMITS.MAX_ICON_LENGTH — currently 2048 chars),
          // so any uploaded image must be downscaled + compressed to fit.
          // If the user skips this, addApp() falls back to a DuckDuckGo
          // favicon lookup automatically.
          let customIconDataUrl = null; // set once a valid image is processed

          const iconField = createEl('nova-field', { label: _t('apps.appmanager.iconOptionalLabel') });
          const iconRow = createEl('nova-hstack', { gap: 'normal' });
          const iconPreview = createEl('span', { className: 'am-icon-preview', 'aria-hidden': 'true' });
          iconPreview.appendChild(iconEl('globe', 16));
          const iconPickBtn = createEl('nova-button', { textContent: _t('apps.appmanager.chooseImageBtn') });
          const iconClearBtn = createEl('nova-button', { textContent: _t('common.remove'), hidden: true });

          // Downscale + compress an uploaded image into a small square data
          // URL that fits under MAX_ICON_LENGTH. Tries a shrinking sequence
          // of sizes/qualities since source images vary wildly in detail.
          function processIconFile(file) {
            iconField.removeAttribute('error');
            if (!file.type.startsWith('image/')) {
              iconField.setAttribute('error', _t('apps.appmanager.iconNotImageError'));
              return;
            }
            const MAX_ICON_LEN = 2048; // mirrors WebAppManager.LIMITS.MAX_ICON_LENGTH
            const img = new Image();
            const objectUrl = URL.createObjectURL(file);
            img.onload = () => {
              URL.revokeObjectURL(objectUrl);
              const attempts = [
                [64, 0.7], [48, 0.7], [40, 0.6], [32, 0.6], [24, 0.5]
              ];
              let result = null;
              for (const [size, quality] of attempts) {
                const canvas = document.createElement('canvas');
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext('2d');
                // Cover-fit the source image into the square canvas.
                const scale = Math.max(size / img.width, size / img.height);
                const dw = img.width * scale, dh = img.height * scale;
                ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
                const dataUrl = canvas.toDataURL('image/jpeg', quality);
                if (dataUrl.length <= MAX_ICON_LEN) { result = dataUrl; break; }
              }
              if (!result) {
                iconField.setAttribute('error', _t('apps.appmanager.iconTooComplexError'));
                return;
              }
              customIconDataUrl = result;
              iconPreview.replaceChildren(createEl('img', { src: result, draggable: 'false' }));
              iconClearBtn.hidden = false;
            };
            img.onerror = () => {
              URL.revokeObjectURL(objectUrl);
              iconField.setAttribute('error', _t('apps.appmanager.iconUnreadableError'));
            };
            img.src = objectUrl;
          }

          iconPickBtn.addEventListener('click', async () => {
            const picked = await SystemDialogs.open({
              title: _t('apps.appmanager.chooseIconTitle'),
              filter: (name, isDir) => isDir || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name),
            });
            if (!picked) return;
            processIconFile(new File([picked.content], picked.name, { type: picked.mimeType }));
          }, listenerOpts);
          iconClearBtn.addEventListener('click', () => {
            customIconDataUrl = null;
            iconField.removeAttribute('error');
            iconPreview.replaceChildren(iconEl('globe', 16));
            iconClearBtn.hidden = true;
          }, listenerOpts);

          iconRow.append(iconPreview, iconPickBtn, iconClearBtn);
          iconField.appendChild(iconRow);

          const saveBtn = createEl('nova-button', { variant: 'primary' });
          saveBtn.append(iconEl('plus', 13), createEl('span', { textContent: _t('apps.appmanager.addWebAppTitle') }));
          saveBtn.addEventListener('click', () => {
            const url = urlInp.value.trim();
            const name = nameInp.value.trim();
            urlField.removeAttribute('error');
            nameField.removeAttribute('error');

            if (!url) { urlField.setAttribute('error', _t('apps.appmanager.urlRequiredError')); return; }
            // SECURITY (2026-11-15 audit, finding M12): parse alone accepted
            // data:/file:/any-scheme URLs, which become the webview src at
            // launch (only javascript:/vbscript: were blocked downstream).
            // Enforce http(s) here — WebAppManager.addApp now rejects them
            // too, so the form's error message is the user-facing half of
            // the same gate.
            let parsedUrl;
            try { parsedUrl = new URL(url); } catch { urlField.setAttribute('error', _t('apps.appmanager.invalidUrlError')); return; }
            if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
              urlField.setAttribute('error', _t('apps.appmanager.invalidUrlError'));
              return;
            }
            if (!name) { nameField.setAttribute('error', _t('apps.appmanager.nameRequiredError')); return; }

            const addedApp = wam ? wam.addApp({ name, url, icon: customIconDataUrl || undefined }) : null;
            if (addedApp) {
              Notify.show({ title: _t('apps.appmanager.appAddedTitle'), body: _t('apps.appmanager.appAddedBody', { name }), type: 'success', appName: 'App Manager' });
              selectedWebId = addedApp.id;
              renderList();
              renderDetail();
            }
          }, listenerOpts);

          form.append(urlField, nameField, iconField, saveBtn);
          card.appendChild(form);
          wrap.appendChild(card);
          right.appendChild(wrap);
          return;
        }

        // ── Detail view ─────────────────────────────────────────────
        const host = extractHost(wa.url);
        const header = createEl('nova-hstack', { className: 'am-detail-header' });
        const meta = createEl('nova-vstack', { className: 'am-detail-meta', gap: '2' });
        meta.append(
          createEl('div', { className: 'nova-title am-detail-name', textContent: wa.name }),
          createEl('div', { className: 'nova-caption am-detail-subtitle', textContent: host }),
        );
        header.append(webIcon(wa, 'am-detail-icon', 24), meta);
        right.appendChild(header);

        const actionBar = createEl('nova-hstack', { className: 'am-detail-actions', wrap: 'wrap' });
        function mkBtn(label, icon, { variant = null } = {}, fn) {
          const button = makeActionBtn(label, icon, { variant }, fn);
          actionBar.appendChild(button);
          return button;
        }

        mkBtn(_t('common.open'), 'external-link', { variant: 'primary' }, () => launchWebApp(wa));
        mkBtn(_t('common.remove'), 'trash', { variant: 'danger' }, async () => {
          const removeResult = await showModal(
            _t('apps.appmanager.removeWebAppTitle'),
            _t('apps.appmanager.removeWebAppBody', { name: wa.name }),
            [{ label: _t('common.cancel') }, { label: _t('common.remove'), value: 'confirm', danger: true }]
          );
          if (removeResult !== 'confirm') return;
          // removeWebApp (registry.js) also unpins from taskbar and deletes
          // any desktop .lnk shortcut — not just the WebAppManager record —
          // so nothing is left behind with a dead reference.
          if (typeof window.removeWebApp === 'function') {
            await window.removeWebApp(wa.id);
          } else if (wam) {
            wam.removeApp(wa.id);
          }
          selectedWebId = null;
          renderList();
          renderDetail();
          Notify.show({ title: _t('apps.appmanager.removedTitle'), body: _t('apps.appmanager.removedBody', { name: wa.name }), type: 'success', appName: 'App Manager' });
        });

        right.appendChild(actionBar);
      }

      addBtn.addEventListener('click', () => { selectedWebId = null; renderList(); renderDetail(); }, listenerOpts);
      searchEl.addEventListener('input', debounce(renderList, 150), listenerOpts);
      panel.append(sidebar, right);
      body.appendChild(panel);
      renderList();
      renderDetail();
    }

    // ── Boot ────────────────────────────────────────────────────────
    refreshTabStyles();
    switchTab('packages');

    // Live language switching: rebuild the active panel so labels resolve
    // through _t() in the new language. Guarded so only one App Manager
    // window registers a listener.
    if (!window.__appmanagerLocaleWired && OS.events?.on) {
      window.__appmanagerLocaleWired = true;
      OS.events.on('languageChanged', () => {
        try {
          window.NovaI18n?.applyStaticDom?.(document);
          switchTab(activeTab);
        } catch (e) { console.warn('[App Manager] Language change re-render failed:', e); }
      });
    }
  }
});
})();
