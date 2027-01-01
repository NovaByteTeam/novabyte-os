(function () {
  'use strict';

  const APP_ID = 'com.nbosp.install';
  const INSTALLER = '/usr/bin/nbosp-install';

  function formatSize(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    return `${value.toFixed(unit ? 1 : 0)} ${units[unit]}`;
  }

  function listDisks() {
    const fs = require('fs');
    const names = fs.readdirSync('/sys/block')
      .filter(name => /^(sd[a-z]|vd[a-z]|nvme\d+n\d+|mmcblk\d+)$/.test(name));

    return names.flatMap(name => {
      const device = `/dev/${name}`;
      try {
        if (!fs.statSync(device).isBlockDevice()) return [];
        const sectors = Number(fs.readFileSync(`/sys/block/${name}/size`, 'utf8').trim());
        if (!Number.isSafeInteger(sectors) || sectors <= 0) return [];
        const modelPath = `/sys/block/${name}/device/model`;
        let model = '';
        try {
          model = fs.readFileSync(modelPath, 'utf8').trim().replace(/\s+/g, ' ');
        } catch (error) {
          if (error.code !== 'ENOENT') {
            console.warn(`[Install NovaByte] Could not read the model for ${device}:`, error);
          }
        }
        return [{ device, model, size: sectors * 512 }];
      } catch (error) {
        console.error(`[Install NovaByte] Could not inspect ${device}:`, error);
        return [];
      }
    });
  }

  async function removeInstallerDesktopShortcut() {
    const desktopFolder = FS.specialFolders?.desktop;
    if (!desktopFolder) throw new Error(_t('apps.install.errors.desktopFolderUnavailable'));

    const iconPositions = OS.settings.get('desktopIconPositions') || {};
    let removed = 0;
    for (const file of FS.listDir(desktopFolder)) {
      if (!file.name.endsWith('.lnk') || file.mimeType !== 'application/x-app-shortcut') continue;
      let shortcut;
      try {
        shortcut = JSON.parse(file.content || '{}');
      } catch {
        continue;
      }
      if (shortcut?.type !== 'app-shortcut' || shortcut?.target !== APP_ID) continue;
      await FS.permanentDelete(file.id);
      delete iconPositions[`file:${file.id}`];
      removed++;
    }

    OS.settings.set('desktopIconPositions', iconPositions);
    if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
    return removed;
  }

  async function removeInstallerFromSession() {
    window.__novaInstallCompleted = true;
    let cleanupError = null;
    try {
      await removeInstallerDesktopShortcut();
    } catch (error) {
      cleanupError = error;
      console.error('[Install NovaByte] Could not remove its desktop shortcut:', error);
    }

    OS.settings.set(
      'pinnedApps',
      (OS.settings.get('pinnedApps') || []).filter(id => id !== APP_ID)
    );

    if (typeof WM !== 'undefined' && WM.closeWindow && OS.windows) {
      const windowIds = [];
      for (const [windowId, windowState] of OS.windows) {
        if (windowState.appId === APP_ID) windowIds.push(windowId);
      }
      await Promise.all(windowIds.map(windowId => WM.closeWindow(windowId, { forceKill: true })));
    }

    if (typeof AppRegistry !== 'undefined' && AppRegistry.unregisterApp) {
      AppRegistry.unregisterApp(APP_ID);
    }
    if (OS.apps) delete OS.apps[APP_ID];
    const registryIndex = APP_REGISTRY.findIndex(app => app.id === APP_ID);
    if (registryIndex !== -1) APP_REGISTRY.splice(registryIndex, 1);
    if (typeof WM !== 'undefined') WM.updateTaskbar?.();
    if (typeof renderDesktopIcons === 'function') renderDesktopIcons();
    if (typeof renderLaunchpad === 'function') renderLaunchpad();
    if (cleanupError) throw cleanupError;
  }

  (window.__novaLink?.registerApp ?? registerApp)({
    id: APP_ID,
    name: 'Install NovaByte',
    icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
    version: '3.0.2',
    description: 'Install NovaByte OS to a selected disk.',
    defaultSize: [680, 520],
    minSize: [400, 520],
    init(content) {
      content.replaceChildren();
      if (typeof process === 'undefined' || process.platform !== 'linux') {
        content.textContent = _t('apps.install.guard.linuxOnly');
        return;
      }
      if (window.SessionManager?.state?.().role !== 'owner') {
        content.textContent = _t('apps.install.guard.ownerOnly');
        return;
      }
      const root = createEl('nova-vstack', {
        height: '100%',
        gap: 'clamp(8px, 2vh, 18px)',
        padding: 'clamp(12px, 4vw, 28px)'
      });
      const header = createEl('nova-vstack', { className: 'nbosp-installer-header', gap: '8' });
      const title = createEl('h1', { className: 'nova-title', textContent: _t('apps.install.header.title') });
      const description = createEl('p', {
        className: 'nova-caption',
        textContent: _t('apps.install.header.description')
      });
      header.append(title, description);

      const stages = [_t('apps.install.stages.chooseDisk'), _t('apps.install.stages.reviewConfirm'), _t('apps.install.stages.installing'), _t('apps.install.stages.complete')];
      const progressLabel = createEl('div', { className: 'nova-caption nbosp-installer-progress-label' });
      const progressBar = createEl('nova-progress', { max: stages.length });
      let disks = [];
      let selectedDevice = '';
      let step = 0;
      let installOutput = '';
      let running = false;
      let installationFailed = false;
      const body = createEl('nova-vstack', {
        className: 'nbosp-installer-body',
        gap: '12',
        expand: true
      });
      const footer = createEl('nova-hstack', {
        className: 'nbosp-installer-footer',
        gap: '12',
        align: 'stretch'
      });
      const backButton = createEl('nova-button', {
        textContent: _t('common.back')
      });
      const nextButton = createEl('nova-button', {
        variant: 'primary',
        textContent: _t('apps.install.buttons.continue')
      });
      const refreshDisks = () => {
        try {
          disks = listDisks();
        } catch (error) {
          console.error('[Install NovaByte] Disk discovery failed:', error);
          disks = [];
        }
      };
      const selectedDisk = () => disks.find(disk => disk.device === selectedDevice);
      const appendOutput = text => {
        const readable = String(text)
          .replace(/\x1B(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1B\\))/g, '')
          .replace(/[\u2580-\u259f]/g, '#')
          .replace(/\r\n?/g, '\n');
        // mkfs.ext4 redraws its counters with backspaces even into a pipe. Apply
        // them to the whole buffer, since a redraw can span two chunks.
        let merged = `${installOutput}${readable}`;
        let previous;
        do {
          previous = merged;
          merged = merged.replace(/[^\n\x08]\x08/g, '');
        } while (merged !== previous);
        installOutput = merged.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').slice(-16000);
        const output = body.querySelector('pre');
        if (output) {
          output.textContent = installOutput;
          output.scrollTop = output.scrollHeight;
        }
      };
      const renderProgress = () => {
        progressLabel.textContent = _t('apps.install.progress.step', { current: Math.min(step + 1, stages.length), total: stages.length, stage: stages[step] });
        progressBar.setAttribute('value', Math.min(step + 1, stages.length));
        progressBar.setAttribute('aria-label', progressLabel.textContent);
      };
      const renderStep = () => {
        renderProgress();
        body.replaceChildren();
        backButton.hidden = step === 0 || step === 3 || running;
        backButton.textContent = _t('common.back');
        nextButton.hidden = step === 2 || step === 3;
        nextButton.disabled = step === 0 ? !selectedDisk() : false;

        if (step === 0) {
          const explanation = createEl('p', {
            className: 'nova-caption',
            textContent: _t('apps.install.steps.choose.explanation')
          });
          const diskSelect = createEl('nova-select', {
            'aria-label': _t('apps.install.steps.choose.diskAria')
          });
          const placeholder = document.createElement('option');
          placeholder.value = '';
          placeholder.textContent = disks.length ? _t('apps.install.steps.choose.selectDisk') : _t('apps.install.steps.choose.noDisks');
          placeholder.disabled = disks.length > 0;
          diskSelect.appendChild(placeholder);
          for (const disk of disks) {
            const option = document.createElement('option');
            option.value = disk.device;
            option.textContent = `${disk.device}${disk.model ? ` — ${disk.model}` : ''} (${formatSize(disk.size)})`;
            diskSelect.appendChild(option);
          }
          diskSelect.value = selectedDevice;
          diskSelect.addEventListener('change', () => {
            selectedDevice = diskSelect.value;
            nextButton.disabled = !selectedDisk();
          });
          const refreshButton = createEl('nova-button', {
            textContent: _t('apps.install.steps.choose.refresh')
          });
          refreshButton.addEventListener('click', () => {
            refreshDisks();
            if (!selectedDisk()) selectedDevice = '';
            renderStep();
          });
          const safety = createEl('nova-banner', {
            variant: 'warning',
            textContent: _t('apps.install.steps.choose.safety')
          });
          body.append(explanation, diskSelect, refreshButton, safety);
          nextButton.textContent = _t('apps.install.steps.choose.reviewDisk');
        } else if (step === 1) {
          const disk = selectedDisk();
          if (!disk) {
            step = 0;
            renderStep();
            return;
          }
          const warning = createEl('nova-banner', {
            variant: 'danger',
            textContent: _t('apps.install.steps.confirm.warning')
          });
          const summary = createEl('nova-card', {
            className: 'nbosp-installer-summary',
            textContent: `${disk.device}${disk.model ? ` — ${disk.model}` : ''}\n${formatSize(disk.size)}`
          });
          const prompt = createEl('p', {
            className: 'nova-caption',
            textContent: _t('apps.install.steps.confirm.prompt', { device: disk.device })
          });
          const confirmation = createEl('nova-text-field', { placeholder: `ERASE ${disk.device}` });
          confirmation.addEventListener('input', () => {
            nextButton.disabled = confirmation.value.trim() !== `ERASE ${disk.device}`;
          });
          body.append(warning, summary, prompt, confirmation);
          // nova-text-field does not pass these on to its inner input.
          const confirmationInput = confirmation.querySelector('input');
          confirmationInput.setAttribute('aria-label', _t('apps.install.steps.confirm.confirmAria', { device: disk.device }));
          confirmationInput.autocomplete = 'off';
          confirmationInput.spellcheck = false;
          nextButton.textContent = _t('apps.install.steps.confirm.eraseAndInstall');
          nextButton.disabled = true;
        } else if (step === 2) {
          const status = createEl('div', {
            className: 'nbosp-installer-status',
            textContent: _t('apps.install.steps.installing.status', { device: selectedDevice })
          });
          const output = createEl('pre', {
            className: 'nbosp-installer-output',
            textContent: installOutput || _t('apps.install.steps.installing.starting')
          });
          body.append(status, output);
          nextButton.hidden = true;
          startInstallation(status);
        } else {
          body.append(
            createEl('h2', { className: 'nova-title', textContent: _t('apps.install.steps.done.title') }),
            createEl('p', {
              className: 'nova-caption',
              textContent: _t('apps.install.steps.done.body', { device: selectedDevice })
            })
          );
          nextButton.hidden = true;
          backButton.hidden = true;
        }
      };
      const startInstallation = status => {
        if (running) return;
        if (window.SessionManager?.state?.().role !== 'owner') {
          status.textContent = _t('apps.install.guard.ownerOnly');
          return;
        }
        running = true;
        backButton.hidden = true;
        installOutput = '';
        const childProcess = require('child_process');
        let child;
        try {
          child = childProcess.spawn(INSTALLER, [selectedDevice, `ERASE:${selectedDevice}`], {
            stdio: ['ignore', 'pipe', 'pipe']
          });
        } catch (error) {
          running = false;
          installationFailed = true;
          console.error('[Install NovaByte] Could not start installer:', error);
          status.textContent = _t('apps.install.errors.startFailed');
          appendOutput(`${error.message}\n`);
          backButton.hidden = false;
          backButton.textContent = _t('apps.install.errors.backToSelection');
          return;
        }

        let finished = false;
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', appendOutput);
        child.stderr.on('data', appendOutput);
        child.on('error', error => {
          if (finished) return;
          finished = true;
          running = false;
          installationFailed = true;
          console.error('[Install NovaByte] Installer process failed:', error);
          status.textContent = _t('apps.install.errors.processFailed');
          appendOutput(`${error.message}\n`);
          backButton.hidden = false;
          backButton.textContent = _t('apps.install.errors.backToSelection');
        });
        child.on('close', async code => {
          if (finished) return;
          finished = true;
          running = false;
          if (code !== 0) {
            installationFailed = true;
            status.textContent = _t('apps.install.errors.exitCode', { code: code ?? 'unknown' });
            backButton.hidden = false;
            backButton.textContent = _t('apps.install.errors.backToSelection');
            // The status and Back button shrink the log. Keep the last lines, which say why it failed, in view.
            const output = body.querySelector('pre');
            if (output) output.scrollTop = output.scrollHeight;
            return;
          }

          step = 3;
          renderStep();
          Notify.show({
            title: _t('apps.install.notify.completeTitle'),
            body: _t('apps.install.notify.completeBody', { device: selectedDevice }),
            type: 'success',
            appName: 'Install NovaByte'
          });
          try {
            await removeInstallerFromSession();
          } catch (error) {
            console.error('[Install NovaByte] Could not remove itself from the live session:', error);
            Notify.show({
              title: _t('apps.install.notify.cleanupFailedTitle'),
              body: error?.message || String(error),
              type: 'warning',
              appName: 'Install NovaByte'
            });
          }
        });
      };

      backButton.addEventListener('click', () => {
        if (installationFailed) {
          installationFailed = false;
          step = 0;
          selectedDevice = '';
          renderStep();
        } else if (step > 0 && step < 3 && !running) {
          step--;
          renderStep();
        }
      });
      nextButton.addEventListener('click', () => {
        if (step === 0 && selectedDisk()) {
          step = 1;
          renderStep();
        } else if (step === 1 && selectedDisk()) {
          const confirmation = body.querySelector('nova-text-field');
          if (confirmation?.value.trim() === `ERASE ${selectedDevice}`) {
            step = 2;
            renderStep();
          }
        }
      });
      footer.append(backButton, nextButton);
      root.append(header, progressLabel, progressBar, body, footer);
      content.append(root);
      refreshDisks();
      renderStep();
    }
  });
})();
