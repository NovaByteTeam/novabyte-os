;(window.__novaLink?.registerApp ?? registerApp)({
  id: 'com.nbosp.packages',
  name: 'Packages',
  version: '3.0.2',
  icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
  description: 'Sign and verify app packages for NovaByte OS',
  category: 'developer',
  devOnly: true,
  defaultSize: [520, 620],
  minSize: [420, 420],
  // Signing/verifying packages is a security-sensitive operation — keep
  // this isolated from the read-only inspection apps and gate it behind
  // settings-level trust, same as before. The form fields here are local
  // to this window only; nothing is persisted or sent anywhere on submit.
  init(content, state, options) {
    if (!window.AppDirs?.getAppDataPath('com.nbosp.packages', 'files')) {
      const warn = createEl('nova-center', { fill: true });
      warn.appendChild(createEl('nova-empty-state', {
        heading: 'com.nbosp.packages',
        hint: _t('apps.packages.appDataMissing') + ' ' + _t('apps.packages.requiresNovaByte'),
      }));
      content.appendChild(warn);
      return;
    }

    if (!OS.settings.get('devMode')) {
      const locked = createEl('nova-center', { fill: true });
      locked.appendChild(createEl('nova-empty-state', { heading: _t('apps.packages.devModeRequired') }));
      content.appendChild(locked);
      return;
    }

    const root = createEl('nova-vstack', { height: '100%', gap: '0' });
    content.appendChild(root);

    // All listeners in this app (tab buttons, form submits) are torn down
    // together via this controller. The original file registered no
    // cleanup at all — state.cleanups is the real teardown hook the window
    // manager calls on close (confirmed against wm.js, same pattern used
    // by every other dev app in this file), so nothing here was ever
    // released before. That also meant DOM output was appended forever
    // with no cap on repeated clicks, which this rewrite fixes by writing
    // into a single persistent result box instead of appending <pre>s.
    const ac = new AbortController();
    state.cleanups.push(() => ac.abort());

    const TABS = [
      { id: 'sign', name: _t('apps.packages.tabSign') },
      { id: 'verify', name: _t('apps.packages.tabVerify') },
      { id: 'install', name: _t('apps.packages.tabInstall') },
    ];

    const tabBar = createEl('nova-tabs', { 'aria-label': 'Packages' });
    const panels = {};
    const scroll = createEl('nova-scroll', { axis: 'vertical', padding: '16', expand: true });

    function showTab(id) {
      Object.values(panels).forEach(p => { p.hidden = p !== panels[id]; });
    }

    TABS.forEach((tab, i) => {
      tabBar.appendChild(createEl('nova-tab', { value: tab.id, selected: i === 0, textContent: tab.name }));

      const panel = createEl('nova-vstack', { className: 'packages-panel', gap: '10', hidden: i !== 0 });
      panels[tab.id] = panel;
      scroll.appendChild(panel);
    });

    tabBar.addEventListener('select', e => showTab(e.detail.value), { signal: ac.signal });
    root.append(tabBar, scroll);

    // Last package produced by Sign / successfully parsed by Verify — lets
    // Install tab work with either directly instead of requiring a manual
    // JSON copy/paste round-trip through the textarea every time.
    let lastSignedPackage = null;
    let lastVerifiedPackage = null;

    function field(label, placeholder, value) {
      const wrap = createEl('nova-field', { label });
      const input = createEl('nova-text-field', { className: 'packages-mono', placeholder, value: value || '' });
      wrap.appendChild(input);
      return { wrap, input };
    }

    function resultBox() {
      return createEl('pre', { className: 'packages-result', hidden: true });
    }

    function showResult(box, ok, obj) {
      box.hidden = false;
      box.classList.toggle('ok', ok);
      box.classList.toggle('bad', !ok);
      box.textContent = JSON.stringify(obj, null, 2);
    }

    // Export controls for a produced/verified package — Copy (clipboard) and
    // Download (SystemDialogs save). getPkg() is called at
    // click time (not once at build time) since the underlying package can
    // change after a re-sign or re-verify; returns null when there's
    // nothing to export yet, which both handlers treat as a no-op rather
    // than exporting "undefined".
    function exportButtons(getPkg, filenamePrefix, suffix = '.novaapp.json') {
      const row = createEl('nova-hstack', { className: 'packages-actions', gap: '8', wrap: 'nowrap' });
      const copyBtn = createEl('nova-button', { textContent: _t('apps.packages.copyBtn') });
      const downloadBtn = createEl('nova-button', { textContent: _t('apps.packages.downloadBtn') });

      copyBtn.addEventListener('click', async () => {
        const pkg = getPkg();
        if (!pkg) return;
        try {
          await navigator.clipboard.writeText(JSON.stringify(pkg, null, 2));
          const prev = copyBtn.textContent;
          copyBtn.textContent = _t('apps.packages.copiedBtn');
          setTimeout(() => { copyBtn.textContent = prev; }, 1200);
        } catch (e) {
          const prev = copyBtn.textContent;
          copyBtn.textContent = _t('apps.packages.copyFailedBtn');
          setTimeout(() => { copyBtn.textContent = prev; }, 1200);
        }
      }, { signal: ac.signal });

      downloadBtn.addEventListener('click', async () => {
        const pkg = getPkg();
        if (!pkg) return;
        const id = (pkg.manifest && pkg.manifest.id) || 'package';
        try {
          await SystemDialogs.saveContent({
            title: _t('apps.packages.downloadBtn'),
            suggestedName: `${filenamePrefix}-${id}${suffix}`,
            accept: '.json',
          }, JSON.stringify(pkg, null, 2));
        } catch (error) {
          console.error('[Packages] Export failed:', error);
          Notify.show({ title: _t('apps.sysdialog.saveFailed'), body: error.message, type: 'error', appName: 'Packages' });
        }
      }, { signal: ac.signal });

      row.appendChild(copyBtn);
      row.appendChild(downloadBtn);
      return row;
    }

    // ── Sign tab ──────────────────────────────────────────────────────────
    // Multi-method signing: Ed25519 (default), ML-DSA-65, Ed448,
    // ECDSA P-256/P-384, RSA-PSS 4096, or Custom. Integrity is embedded
    // by default (BLAKE3) for tamper detection even without a signature.
    (function buildSignTab() {
      const panel = panels.sign;
      const idF = field(_t('apps.packages.appIdLabel'), 'com.test.app', 'com.test.app');
      const nameF = field(_t('apps.packages.appNameLabel'), _t('apps.packages.appNamePlaceholder'), _t('apps.packages.appNamePlaceholder'));
      const versionF = field(_t('apps.packages.versionLabel'), '1.0.0', '1.0.0');
      const entryF = field(_t('apps.packages.entryFileLabel'), 'index.html', 'index.html');
      [idF, nameF, versionF, entryF].forEach(f => panel.appendChild(f.wrap));

      const methods = AppPackage.listSigningMethods ? AppPackage.listSigningMethods() : [{ id: 'ed25519', label: 'Ed25519' }];
      const integrityMethods = AppPackage.listIntegrityMethods ? AppPackage.listIntegrityMethods() : [{ id: 'blake3', label: 'BLAKE3' }, { id: 'sha256', label: 'SHA-256' }, { id: 'sha512', label: 'SHA-512' }, { id: 'none', label: 'None' }];

      const methodRow = createEl('nova-field', { label: _t('apps.packages.signingMethodLabel') });
      const methodSelect = createEl('nova-select');
      methods.forEach(m => {
        const opt = createEl('option', { value: m.id, textContent: m.label + (m.experimental ? _t('apps.packages.experimentalSuffix') : ''), selected: m.id === 'ed25519' });
        methodSelect.appendChild(opt);
      });
      methodRow.appendChild(methodSelect);
      panel.appendChild(methodRow);

      const integrityRow = createEl('nova-field', { label: _t('apps.packages.integrityLabel') });
      const integritySelect = createEl('nova-select');
      integrityMethods.forEach(m => {
        const opt = createEl('option', { value: m.id, textContent: m.label, selected: m.id === 'blake3' });
        integritySelect.appendChild(opt);
      });
      integrityRow.appendChild(integritySelect);
      panel.appendChild(integrityRow);

      let devKeyPair = null;
      const keyNote = createEl('p', { className: 'nova-caption packages-note', textContent: _t('apps.packages.generatingKeypair') });
      panel.appendChild(keyNote);

      const customKeyWrap = createEl('nova-field', { className: 'hidden', label: _t('apps.packages.customKeyLabel') });
      const customKeyArea = createEl('textarea', { className: 'nova-textarea packages-mono packages-key', placeholder: _t('apps.packages.customKeyPlaceholder') });
      customKeyWrap.appendChild(customKeyArea);
      panel.appendChild(customKeyWrap);

      const pubKeyWrap = createEl('nova-vstack', { className: 'hidden', gap: '6' });
      const pubKeyField = createEl('nova-field', { label: _t('apps.packages.generatedPubKeyLabel') });
      const pubKeyArea = createEl('textarea', { className: 'nova-textarea packages-mono packages-key', readonly: true, rows: 3 });
      pubKeyField.appendChild(pubKeyArea);
      pubKeyWrap.appendChild(pubKeyField);

      // Local-only, human-clicked trust action. This never runs automatically
      // and is never invoked from inside a package's own code — it's a
      // devMode-gated button in this app, same trust model as Console.
      // Clicking it adds THIS key to THIS clone's in-memory TrustStore for
      // the rest of the current session only (see trust-store.js: add() is
      // not persisted to disk here, so a restart clears it). It never
      // touches any other clone/fork/machine — packages signed with this
      // key still show as Unverified everywhere else, as they should.
      const trustLocalBtn = createEl('nova-button', { textContent: _t('apps.packages.trustLocalBtn') });
      const trustLocalNote = createEl('div', { className: 'nova-caption' });
      trustLocalBtn.addEventListener('click', () => {
        if (!devKeyPair || typeof TrustStore === 'undefined' || !TrustStore.add) {
          trustLocalNote.textContent = _t('apps.packages.trustStoreUnavailable');
          return;
        }
        TrustStore.add({
          name: _t('apps.packages.localDevKeyName'),
          id: `local-dev-${Date.now()}`,
          publicKey: devKeyPair.publicJwk,
          description: _t('apps.packages.localDevKeyDesc'),
        });
        trustLocalNote.textContent = _t('apps.packages.trustedLocallyNote');
        trustLocalBtn.disabled = true;
        trustLocalBtn.textContent = _t('apps.packages.trustedLocallyBtn');
      }, { signal: ac.signal });
      pubKeyWrap.appendChild(trustLocalBtn);
      pubKeyWrap.appendChild(trustLocalNote);
      // Reuse the same Copy/Download row used for packages, so a dev can
      // hand this public key to a teammate, who adds it via the same
      // "Trust this key locally" flow on their own machine — never
      // auto-applied on their end, always their own click.
      pubKeyWrap.appendChild(exportButtons(() => devKeyPair?.publicJwk || null, 'signer-pubkey', '.json'));
      panel.appendChild(pubKeyWrap);

      async function refreshKeypair() {
        const method = methodSelect.value;
        pubKeyWrap.classList.add('hidden');
        customKeyWrap.classList.add('hidden');
        if (method === 'custom') {
          keyNote.textContent = _t('apps.packages.customModeNote');
          customKeyWrap.classList.remove('hidden');
          devKeyPair = null;
          return;
        }
        keyNote.textContent = _t('apps.packages.generatingKeypairShort');
        try {
          devKeyPair = await AppPackage.generateSigningKeyPair(method);
          pubKeyArea.value = JSON.stringify(devKeyPair.publicJwk, null, 2);
          pubKeyWrap.classList.remove('hidden');
          keyNote.textContent = _t('apps.packages.keypairReadyNote', { method });
        } catch (e) {
          keyNote.textContent = _t('apps.packages.keypairFailedNote', { message: e.message });
          devKeyPair = null;
        }
      }

      methodSelect.addEventListener('change', refreshKeypair);
      (async () => { await refreshKeypair(); })();

      // Files to package
      panel.appendChild(createEl('div', { className: 'packages-section-title', textContent: _t('apps.packages.filesLabel') }));
      const filesWrap = createEl('nova-vstack', { className: 'packages-files', gap: '8' });
      panel.appendChild(filesWrap);

      function addFileRow(path, content) {
        const row = createEl('nova-card', { className: 'packages-file', 'data-role': 'file-row' });
        const pathLine = createEl('nova-hstack', { gap: '6', align: 'center', wrap: 'nowrap' });
        const pathInput = createEl('nova-text-field', { className: 'packages-mono', placeholder: _t('apps.packages.pathPlaceholder'), value: path || '' });
        const removeBtn = createEl('nova-button', { className: 'packages-file-remove', textContent: '✕', title: _t('apps.packages.removeFileTitle'), 'aria-label': _t('apps.packages.removeFileTitle') });
        removeBtn.addEventListener('click', () => {
          if (filesWrap.children.length > 1) row.remove();
        }, { signal: ac.signal });
        pathLine.appendChild(pathInput);
        pathLine.appendChild(removeBtn);
        row.appendChild(pathLine);
        const contentArea = createEl('textarea', { className: 'nova-textarea packages-mono packages-file-content', placeholder: _t('apps.packages.fileContentPlaceholder') });
        contentArea.value = content || '';
        row.appendChild(contentArea);
        filesWrap.appendChild(row);
      }
      addFileRow('index.html', '<h1>Hello</h1>');

      const fileBtnRow = createEl('nova-hstack', { className: 'packages-actions', gap: '8', wrap: 'nowrap' });
      const addFileBtn = createEl('nova-button', { textContent: _t('apps.packages.addFileBtn') });
      addFileBtn.addEventListener('click', () => addFileRow('', ''), { signal: ac.signal });
      fileBtnRow.appendChild(addFileBtn);

      // Multi-file import — reads real files from disk via SystemDialogs
      // (multiple: true), so a dev packaging more than one or two files
      // doesn't have to hand-create a row and paste content for each.
      // Flat multi-select, file.name as the path. Text files only,
      // matching what the file-row textareas can hold; binary files
      // aren't representable here.
      const importBtn = createEl('nova-button', { textContent: _t('apps.packages.importFilesBtn') });
      importBtn.addEventListener('click', async () => {
        const fileList = await SystemDialogs.open({ title: _t('apps.packages.importFilesTitle'), multiple: true });
        if (!fileList?.length) return;
        // Clear the single default placeholder row ('index.html') only if
        // it's still untouched, so importing doesn't silently discard a
        // file a dev already started editing by hand.
        const existingRows = [...filesWrap.querySelectorAll('[data-role="file-row"]')];
        if (existingRows.length === 1) {
          const p = existingRows[0].querySelector('input').value.trim();
          const c = existingRows[0].querySelector('textarea').value;
          if (p === 'index.html' && c === '<h1>Hello</h1>') existingRows[0].remove();
        }
        for (const file of fileList) {
          try {
            if (typeof file.content !== 'string') throw new Error('binary file — text only');
            addFileRow(file.name, file.content);
          } catch (e) {
            addFileRow(file.name, `/* Could not read file: ${e.message} */`);
          }
        }
      }, { signal: ac.signal });
      fileBtnRow.appendChild(importBtn);
      panel.appendChild(fileBtnRow);

      const signBtn = createEl('nova-button', { className: 'packages-primary', variant: 'primary', textContent: _t('apps.packages.createSignBtn') });
      const box = resultBox();

      const signedExports = exportButtons(() => lastSignedPackage, 'signed');
      signedExports.hidden = true;

      signBtn.addEventListener('click', async () => {
        signBtn.disabled = true;
        signBtn.textContent = _t('apps.packages.signingBtn');
        try {
          const entry = entryF.input.value.trim() || 'index.html';
          const manifest = { id: idF.input.value.trim(), name: nameF.input.value.trim(), version: versionF.input.value.trim(), entry };
          const validation = AppPackage.validateManifest(manifest);
          if (!validation.valid) {
            showResult(box, false, { error: _t('apps.packages.errManifestInvalid'), errors: validation.errors });
            return;
          }

          const files = {};
          const dupPaths = [];
          [...filesWrap.querySelectorAll('[data-role="file-row"]')].forEach(row => {
            const p = row.querySelector('input').value.trim();
            const c = row.querySelector('textarea').value;
            if (!p) return;
            if (files.hasOwnProperty(p)) dupPaths.push(p);
            files[p] = c;
          });
          if (!Object.keys(files).length) {
            showResult(box, false, { error: _t('apps.packages.errFileRequired') });
            return;
          }
          if (dupPaths.length) {
            showResult(box, false, { error: _t('apps.packages.errDuplicatePaths', { paths: [...new Set(dupPaths)].join(', ') }) });
            return;
          }
          if (!files.hasOwnProperty(entry)) {
            showResult(box, false, { error: _t('apps.packages.errEntryNotPackaged', { entry }) });
            return;
          }

          const signingMethod = methodSelect.value;
          const integrityMethod = integritySelect.value;
          const createOpts = { integrityMethod };
          let privateKey = null;
          if (signingMethod === 'custom') {
            privateKey = customKeyArea.value.trim();
            if (!privateKey) {
              showResult(box, false, { error: _t('apps.packages.errCustomKeyRequired') });
              return;
            }
            createOpts.signingKey = privateKey;
            createOpts.signingMethod = 'custom';
            createOpts.signerName = 'custom';
          } else if (devKeyPair) {
            createOpts.signingKey = devKeyPair.privateKey;
            createOpts.signingMethod = signingMethod;
            createOpts.signerName = 'local-dev-' + signingMethod;
          } else {
            showResult(box, false, { error: _t('apps.packages.errKeypairNotReady') });
            return;
          }

          const pkg = await AppPackage.createPackage(manifest, files, createOpts);
          const info = AppPackage.inspectPackage(pkg);
          let verified = false;
          let verifyDetail = 'no-signature';
          if (pkg.signature && pkg.signing) {
            if (signingMethod === 'custom') {
              verifyDetail = 'custom (not auto-verifiable)';
            } else if (devKeyPair) {
              verified = await AppPackage.verifyPackage(pkg, devKeyPair.publicKey, signingMethod);
              verifyDetail = verified ? 'verified' : 'failed';
            }
          }
          const intOk = await AppPackage.verifyIntegrity(pkg);
          lastSignedPackage = pkg;
          signedExports.hidden = false;
          lastSignedPackage.__devPublicJwk = devKeyPair?.publicJwk || null;
          showResult(box, true, {
            info, verified, verifyDetail, integrityVerified: intOk,
            signingMethod: pkg.signing?.method || null,
            integrityMethod: pkg.integrity?.method || null,
            warnings: validation.warnings,
            fullPackage: pkg,
            publicKeyJwk: devKeyPair?.publicJwk || null,
          });
        } catch (e) {
          showResult(box, false, { error: e.message });
        } finally {
          signBtn.disabled = false;
          signBtn.textContent = _t('apps.packages.createSignBtn');
        }
      }, { signal: ac.signal });

      panel.appendChild(signBtn);
      panel.appendChild(box);
      panel.appendChild(signedExports);
    })();

    // ── Verify tab ────────────────────────────────────────────────────────
    (function buildVerifyTab() {
      const panel = panels.verify;

      // Local trust/revocation overview. Read-only list of what THIS clone's
      // TrustStore currently holds this session, plus a way to revoke a
      // specific signature (see trust-store.js revoke()/unrevoke() — keyed
      // by exact signature string, not app id/name, since those are
      // dev-controlled and spoofable). This panel only ever reads/writes
      // this session's local TrustStore; it has no effect on any other
      // clone or fork.
      const trustPanel = createEl('nova-vstack', { className: 'packages-block', gap: '6' });
      const trustHeader = createEl('nova-hstack', { justify: 'space-between', align: 'center', wrap: 'nowrap' });
      trustHeader.appendChild(createEl('div', { className: 'packages-section-title', textContent: _t('apps.packages.trustedSignersLabel') }));
      const refreshTrustBtn = createEl('nova-button', { textContent: _t('apps.packages.refreshTrustBtn') });
      trustHeader.appendChild(refreshTrustBtn);
      trustPanel.appendChild(trustHeader);
      const trustList = createEl('nova-group', { className: 'packages-mono packages-list' });
      trustPanel.appendChild(trustList);

      function renderTrustList() {
        trustList.innerHTML = '';
        const entries = (typeof TrustStore !== 'undefined' && TrustStore.list) ? TrustStore.list() : [];
        if (!entries.length) {
          trustList.appendChild(createEl('nova-row', { className: 'nova-caption', textContent: _t('apps.packages.trustNone') }));
          return;
        }
        entries.forEach(e => {
          const row = createEl('nova-row');
          row.appendChild(createEl('span', { textContent: `${e.name || e.id}`, title: JSON.stringify(e.publicKey) }));
          row.appendChild(createEl('span', { className: 'nova-caption', textContent: e.id === 'novabyte-trusted-signing-v1' ? _t('apps.packages.builtInTag') : '' }));
          trustList.appendChild(row);
        });
      }
      refreshTrustBtn.addEventListener('click', renderTrustList, { signal: ac.signal });
      renderTrustList();
      panel.appendChild(trustPanel);

      // Revocation: revoke/unrevoke a specific package's signature by its
      // exact pkg.signature string (see trust-store.js — signature is the
      // only safe key here; id/name/version are dev-controlled fields a
      // bad actor could reuse). This does NOT touch the signer's key —
      // every other package signed with that key remains trusted, which
      // is the intended narrow scope (see revoke() doc comment).
      const revokePanel = createEl('nova-card', { className: 'packages-card' });
      revokePanel.appendChild(createEl('div', { className: 'packages-section-title', textContent: _t('apps.packages.revokePanelTitle') }));
      const sigField = createEl('nova-field');
      const sigInput = createEl('nova-text-field', { className: 'packages-mono', placeholder: _t('apps.packages.revokeSigPlaceholder') });
      sigField.appendChild(sigInput);
      const reasonField = createEl('nova-field');
      const reasonInput = createEl('nova-text-field', { placeholder: _t('apps.packages.revokeReasonPlaceholder') });
      reasonField.appendChild(reasonInput);
      revokePanel.append(sigField, reasonField);
      const revokeRow = createEl('nova-hstack', { gap: '8', align: 'center', wrap: 'nowrap' });
      const revokeBtn = createEl('nova-button', { variant: 'danger', textContent: _t('apps.packages.revokeBtn') });
      const unrevokeBtn = createEl('nova-button', { textContent: _t('apps.packages.unrevokeBtn') });
      const revokeNote = createEl('span', { className: 'nova-caption' });
      revokeBtn.addEventListener('click', () => {
        const sig = sigInput.value.trim();
        if (!sig) { revokeNote.textContent = _t('apps.packages.pasteSignatureFirst'); return; }
        try {
          TrustStore.revoke(sig, reasonInput.value.trim() || null);
          revokeNote.textContent = _t('apps.packages.revokedNote');
        } catch (e) {
          revokeNote.textContent = _t('apps.packages.revokeErrorNote', { message: e.message });
        }
      }, { signal: ac.signal });
      unrevokeBtn.addEventListener('click', () => {
        const sig = sigInput.value.trim();
        if (!sig) { revokeNote.textContent = _t('apps.packages.pasteSignatureFirst'); return; }
        const ok = TrustStore.unrevoke ? TrustStore.unrevoke(sig) : false;
        revokeNote.textContent = ok ? _t('apps.packages.unrevokedNote') : _t('apps.packages.notOnRevocationList');
      }, { signal: ac.signal });
      revokeRow.appendChild(revokeBtn);
      revokeRow.appendChild(unrevokeBtn);
      revokeRow.appendChild(revokeNote);
      revokePanel.appendChild(revokeRow);
      panel.appendChild(revokePanel);

      const jsonField = createEl('nova-field', { label: _t('apps.packages.packageJsonLabel') });
      const textarea = createEl('textarea', { className: 'nova-textarea packages-mono packages-code', placeholder: _t('apps.packages.verifyPlaceholder') });
      jsonField.appendChild(textarea);
      panel.appendChild(jsonField);

      const keyF = field(_t('apps.packages.publicKeyLabel'), '{"kty":"OKP","crv":"Ed25519",...}', '');
      panel.appendChild(keyF.wrap);
      panel.appendChild(createEl('p', { className: 'nova-caption packages-note', textContent: _t('apps.packages.verificationNote') }));

      const methodRow = createEl('nova-field', { label: _t('apps.packages.signingMethodLabel') });
      const methodSelect = createEl('nova-select');
      const methods = AppPackage.listSigningMethods ? AppPackage.listSigningMethods() : [{ id: 'ed25519', label: 'Ed25519' }];
      methods.forEach(m => {
        const opt = createEl('option', { value: m.id, textContent: m.label + (m.experimental ? _t('apps.packages.experimentalSuffix') : ''), selected: m.id === 'ed25519' });
        methodSelect.appendChild(opt);
      });
      methodRow.appendChild(methodSelect);
      panel.appendChild(methodRow);

      const verifyBtn = createEl('nova-button', { className: 'packages-primary', variant: 'primary', textContent: _t('apps.packages.validateVerifyBtn') });
      const box = resultBox();

      const verifiedExports = exportButtons(() => lastVerifiedPackage, 'verified');
      verifiedExports.hidden = true;

      verifyBtn.addEventListener('click', async () => {
        const raw = textarea.value.trim();
        if (!raw) {
          showResult(box, false, { error: _t('apps.packages.errPasteJsonFirst') });
          return;
        }
        let pkg;
        try {
          pkg = JSON.parse(raw);
        } catch {
          showResult(box, false, { error: _t('apps.packages.errInvalidJson') });
          return;
        }
        let publicKeyJwk = null;
        let signingMethod = methodSelect.value;
        if (keyF.input.value.trim()) {
          try {
            publicKeyJwk = JSON.parse(keyF.input.value.trim());
          } catch {
            showResult(box, false, { error: _t('apps.packages.errInvalidJwk') });
            return;
          }
        }
        try {
          const validation = AppPackage.validateManifest(pkg.manifest || {});
          const hasSignature = !!pkg.signature;
          let signatureVerified = false;
          let verifyError = null;
          if (hasSignature && publicKeyJwk) {
            try {
              signatureVerified = await AppPackage.verifyPackage(pkg, publicKeyJwk, signingMethod);
            } catch (e) {
              verifyError = e.message;
            }
          }
          const intOk = await AppPackage.verifyIntegrity(pkg);
          const effectiveVerified = signatureVerified || (!hasSignature && intOk);
          showResult(box, validation.valid && effectiveVerified, {
            manifestValid: validation.valid,
            errors: validation.errors,
            warnings: validation.warnings,
            hasSignature,
            signingMethod: pkg.signing?.method || signingMethod || null,
            integrityMethod: pkg.integrity?.method || null,
            signatureVerified,
            integrityVerified: intOk,
            verifyError,
          });

          // File preview — AppPackage.extractPackage decodes pkg.files
          // (base64-encoded per-file content, confirmed in app-package.js's
          // createPackage/extractPackage pair) back to raw bytes. Shown
          // regardless of signature validity: you may want to see what's
          // inside a package specifically because you don't trust it yet,
          // not only after it's already confirmed safe.
          filesPreview.innerHTML = '';
          if (pkg.files && typeof pkg.files === 'object' && Object.keys(pkg.files).length) {
            try {
              const extracted = AppPackage.extractPackage(pkg);
              Object.entries(extracted).forEach(([path, bytes]) => {
                const fileBox = createEl('nova-vstack', { className: 'packages-file-preview', gap: '2' });
                fileBox.appendChild(createEl('div', { className: 'nova-caption packages-mono', textContent: path }));
                let text;
                try {
                  text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
                } catch {
                  text = _t('apps.packages.binaryContentNote', { count: bytes.length });
                }
                const MAX_PREVIEW = 5000;
                const truncated = text.length > MAX_PREVIEW;
                fileBox.appendChild(createEl('pre', {
                  className: 'packages-preview packages-mono',
                  textContent: truncated ? text.slice(0, MAX_PREVIEW) + '\n' + _t('apps.packages.truncatedSuffix') : text,
                }));
                filesPreview.appendChild(fileBox);
              });
            } catch (e) {
              filesPreview.appendChild(createEl('div', { className: 'packages-error', textContent: _t('apps.packages.errExtractFiles', { message: e.message }) }));
            }
          }

          lastVerifiedPackage = pkg; // handed to Install tab below
          verifiedExports.hidden = false;
        } catch (e) {
          showResult(box, false, { error: e.message });
        }
      }, { signal: ac.signal });

      panel.appendChild(verifyBtn);
      panel.appendChild(box);
      panel.appendChild(verifiedExports);

      const filesPreview = createEl('nova-vstack', { className: 'packages-block', gap: '8' });
      panel.appendChild(filesPreview);
    })();

    // ── Install tab ──────────────────────────────────────────────────────
    // AppPackage.installPackage/uninstallPackage exist and are exported
    // (confirmed in app-package.js) but had no UI anywhere in this file —
    // Sign and Verify could produce and validate a package but never
    // actually install one, which is the actual point of a packaging tool.
    (function buildInstallTab() {
      const panel = panels.install;
      panel.appendChild(createEl('p', { className: 'nova-caption packages-note', textContent: _t('apps.packages.installTabNote') }));

      const sourceRow = createEl('nova-hstack', { className: 'packages-actions', gap: '8', wrap: 'wrap' });
      const useSignedBtn = createEl('nova-button', { textContent: _t('apps.packages.useSignedBtn') });
      const useVerifiedBtn = createEl('nova-button', { textContent: _t('apps.packages.useVerifiedBtn') });
      sourceRow.appendChild(useSignedBtn);
      sourceRow.appendChild(useVerifiedBtn);
      panel.appendChild(sourceRow);

      const jsonField = createEl('nova-field', { label: _t('apps.packages.packageJsonLabel') });
      const textarea = createEl('textarea', { className: 'nova-textarea packages-mono packages-code packages-code-short', placeholder: _t('apps.packages.installPlaceholder') });
      jsonField.appendChild(textarea);
      panel.appendChild(jsonField);

      useSignedBtn.addEventListener('click', () => {
        if (!lastSignedPackage) return;
        textarea.value = JSON.stringify(lastSignedPackage, null, 2);
      }, { signal: ac.signal });
      useVerifiedBtn.addEventListener('click', () => {
        if (!lastVerifiedPackage) return;
        textarea.value = JSON.stringify(lastVerifiedPackage, null, 2);
      }, { signal: ac.signal });

      // NOTE: installPackage() no longer takes a typed "verification key" —
      // verification now checks the package's signature against every
      // public key in TrustStore (the same list NBOSP itself ships), so a
      // package either matches a trusted signer or it doesn't. There's
      // nothing to type in here.
      const optRow = createEl('nova-vstack', { className: 'packages-options', gap: '4' });
      const skipVerifyCb = createEl('nova-checkbox', { textContent: _t('apps.packages.skipVerifyLabel') });
      optRow.appendChild(skipVerifyCb);
      const allowUnverifiedCb = createEl('nova-checkbox', { textContent: _t('apps.packages.allowUnverifiedLabel') });
      optRow.appendChild(allowUnverifiedCb);
      const forceCb = createEl('nova-checkbox', { textContent: _t('apps.packages.forceOverwriteLabel') });
      optRow.appendChild(forceCb);
      panel.appendChild(optRow);

      const installBtn = createEl('nova-button', { className: 'packages-primary', variant: 'primary', textContent: _t('apps.packages.installPackageBtn') });
      const box = resultBox();

      installBtn.addEventListener('click', async () => {
        const raw = textarea.value.trim();
        if (!raw) {
          showResult(box, false, { error: _t('apps.packages.errPasteJsonOrButton') });
          return;
        }
        let pkg;
        try {
          pkg = JSON.parse(raw);
        } catch {
          showResult(box, false, { error: _t('apps.packages.errInvalidJson') });
          return;
        }

        // AppRegistry is referenced with optional chaining inside
        // app-package.js itself (AppRegistry?.registerApp(...)), meaning
        // even that module's own author didn't assume it's always present.
        // Check explicitly here too, rather than letting installPackage's
        // internal `?.` silently produce a "success" with `app: undefined`.
        if (typeof AppRegistry === 'undefined' || !AppRegistry) {
          showResult(box, false, { error: _t('apps.packages.errNoAppRegistry') });
          return;
        }

        installBtn.disabled = true;
        installBtn.textContent = _t('apps.packages.installingBtn');
        try {
          const existing = AppRegistry.getApp?.(pkg.manifest.id) || OS?.apps?.[pkg.manifest.id];
          const currentVersion = existing?.manifest?.version || existing?.version;
          const isDowngrade = AppPackage.compareVersions?.(pkg.manifest.version, currentVersion) === -1;
          if (isDowngrade && !window.confirm(_t('apps.packages.downgradeConfirm', {
            current: currentVersion,
            next: pkg.manifest.version,
          }))) {
            return;
          }
          const options = {
            skipVerify: skipVerifyCb.checked,
            trustStore: (typeof TrustStore !== 'undefined' && TrustStore.list) ? TrustStore.list() : [],
            revocationCheck: (typeof TrustStore !== 'undefined' && TrustStore.isRevoked) ? TrustStore.isRevoked : undefined,
            allowUnverified: allowUnverifiedCb.checked,
            allowIntegrityFallback: allowUnverifiedCb.checked,
            force: forceCb.checked,
            source: 'packages-app',
            allowDowngrade: isDowngrade,
          };
          const result = await AppPackage.installPackage(pkg, options);
          if (!result?.success || !result.app) {
            showResult(box, false, { error: _t('apps.packages.errInstallFailed', { error: result?.error || _t('apps.packages.errorUnknown') }) });
            return;
          }

          const PackageStore = window.NovaAppPackageStore || null;
          const appData = {
            id: pkg.manifest.id,
            name: pkg.manifest.name,
            version: pkg.manifest.version,
            entry: pkg.manifest.entry,
            icon: pkg.manifest.icon,
            description: pkg.manifest.description || '',
            category: pkg.manifest.category || 'other',
            permissions: pkg.manifest.permissions || [],
            optionalPermissions: pkg.manifest.optionalPermissions || [],
            allowNestedWebview: pkg.manifest.allowNestedWebview === true,
            manifest: pkg.manifest,
            files: pkg.files || {},
            signature: pkg.signature,
            verified: result.verified,
            signer: result.signer,
            source: 'packages-app',
            installedDate: new Date().toISOString(),
          };

          if (PackageStore?.toMetadata && PackageStore?.loadRegistry && PackageStore?.saveRegistry) {
            try {
              const meta = PackageStore.toMetadata(appData);
              const list = PackageStore.loadRegistry();
              const idx = list.findIndex(a => a.id === appData.id);
              const entry = { ...(idx > -1 ? list[idx] : {}), ...meta, ...appData, id: appData.id };
              if (idx > -1) list[idx] = entry; else list.push(entry);
              PackageStore.saveRegistry(list);
            } catch (e) {
              console.warn('[Packages] Failed to persist installed app files:', e);
            }
          }

          const registered = result.app || OS.apps[appData.id];
          const resolvedIcon = appData.icon || registered?.icon || '/assets/no_app_icon.svg';
          if (appData.icon && !/^data:|^https?:\/\//i.test(appData.icon) && appData.files[appData.icon]) {
            const encoded = appData.files[appData.icon];
            const ext = (appData.icon.split('.').pop() || '').toLowerCase();
            const mime = ext === 'svg' ? 'image/svg+xml'
              : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
              : ext === 'gif' ? 'image/gif'
              : ext === 'webp' ? 'image/webp'
              : ext === 'ico' ? 'image/x-icon'
              : 'image/png';
            appData.icon = `data:${mime};base64,${encoded}`;
          }

          const cfg = {
            id: appData.id,
            name: appData.name,
            icon: appData.icon,
            description: appData.description,
            version: appData.version,
            entry: appData.entry,
            defaultSize: [800, 600],
            minSize: [400, 300],
            maxSize: null,
            resizable: true,
            frame: true,
            sandbox: { allowSameOrigin: false, allowScripts: true, allowForms: true, allowPopups: false },
            categories: [appData.category || 'other'],
            permissions: appData.permissions,
            optionalPermissions: appData.optionalPermissions,
            allowNestedWebview: appData.allowNestedWebview,
            manifest: pkg.manifest,
            // See the matching comment in nova-app-launcher.js's buildNovaAppConfig —
            // same missing field, this install path builds its own separate
            // config object instead of sharing that one.
            handles: appData.handles ?? appData.manifest?.handles ?? undefined,
            init: (content, state, options) => AppRegistry.launchApp(appData.id, content, state, options),
          };
          OS.apps[appData.id] = cfg;
          const ri = APP_REGISTRY.findIndex(a => a.id === appData.id);
          if (ri > -1) APP_REGISTRY[ri] = cfg; else APP_REGISTRY.push(cfg);

          showResult(box, true, { ...result, persisted: true, message: _t('apps.packages.installedRegisteredMsg', { app: appData.name, version: appData.version }) });
          if (typeof renderLaunchpad === 'function') renderLaunchpad();
          if (typeof WM !== 'undefined' && WM.updateTaskbar) WM.updateTaskbar();
          if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
          Notify.show({ title: _t('apps.packages.appInstalledTitle'), body: _t('apps.packages.appInstalledBody', { app: appData.name, version: appData.version }), type: 'success', appName: 'Packages' });
        } catch (e) {
          showResult(box, false, { error: e.message });
        } finally {
          installBtn.disabled = false;
          installBtn.textContent = _t('apps.packages.installPackageBtn');
        }
      }, { signal: ac.signal });

      panel.appendChild(installBtn);
      panel.appendChild(box);
    })();

    showTab(TABS[0].id);
  }
});