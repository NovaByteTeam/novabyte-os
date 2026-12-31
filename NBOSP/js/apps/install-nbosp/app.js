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
    minSize: [400, 320],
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
      Object.assign(content.style, {
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 'clamp(8px, 2vh, 18px)',
        padding: 'clamp(12px, 4vw, 28px)',
        height: '100%',
        minWidth: '0',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-ui, sans-serif)'
      });

      const header = createEl('div', { style: 'display:flex;flex-direction:column;gap:8px' });
      const title = createEl('h1', {
        textContent: _t('apps.install.header.title'),
        style: 'font-size:24px;margin:0'
      });
      const description = createEl('p', {
        textContent: _t('apps.install.header.description'),
        style: 'margin:0;line-height:1.5;color:var(--text-secondary)'
      });
      header.append(title, description);

      const progressLabel = createEl('div', {
        style: 'font-size:13px;color:var(--text-secondary);font-weight:600'
      });
      const progressTrack = createEl('div', {
        style: 'display:flex;gap:6px'
      });
      let disks = [];
      let selectedDevice = '';
      let step = 0;
      let installOutput = '';
      let running = false;
      let installationFailed = false;
      const stages = [_t('apps.install.stages.chooseDisk'), _t('apps.install.stages.reviewConfirm'), _t('apps.install.stages.installing'), _t('apps.install.stages.complete')];
      const body = createEl('div', {
        className: 'nbosp-installer-body',
        style: 'display:flex;flex:1;min-height:0;min-width:0;flex-direction:column;gap:12px;overflow-y:auto;overscroll-behavior:contain'
      });
      const footer = createEl('div', {
        className: 'nbosp-installer-footer',
        style: 'display:flex;flex:0 0 auto;flex-wrap:wrap;align-items:stretch;gap:12px;margin-top:auto'
      });
      const backButton = createEl('button', {
        textContent: _t('common.back'),
        style: 'box-sizing:border-box;flex:1 1 150px;min-width:0;padding:10px 16px;border:1px solid var(--border);border-radius:7px;background:transparent;color:var(--text-primary);white-space:normal;line-height:1.35;cursor:pointer'
      });
      const nextButton = createEl('button', {
        textContent: _t('apps.install.buttons.continue'),
        style: 'box-sizing:border-box;flex:1 1 150px;min-width:0;padding:10px 18px;border:0;border-radius:7px;background:var(--accent);color:var(--text-on-accent);font-weight:600;white-space:normal;line-height:1.35;cursor:pointer'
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
        progressTrack.replaceChildren();
        stages.forEach((label, index) => {
          progressTrack.appendChild(createEl('div', {
            'aria-label': label,
            style: `height:4px;flex:1;border-radius:4px;background:${index <= step ? 'var(--accent)' : 'var(--border)'}`
          }));
        });
      };
      const renderStep = () => {
        renderProgress();
        body.replaceChildren();
        backButton.hidden = step === 0 || step === 3 || running;
        nextButton.hidden = step === 2 || step === 3;
        nextButton.disabled = step === 0 ? !selectedDisk() : false;

        if (step === 0) {
          const explanation = createEl('p', {
            textContent: _t('apps.install.steps.choose.explanation'),
            style: 'line-height:1.55;color:var(--text-secondary)'
          });
          const diskSelect = createEl('select', {
            'aria-label': _t('apps.install.steps.choose.diskAria'),
            style: 'box-sizing:border-box;width:100%;min-width:0;padding:10px 12px;border:1px solid var(--border);border-radius:7px;background:var(--bg-secondary);color:var(--text-primary);font:inherit'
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
          const refreshButton = createEl('button', {
            textContent: _t('apps.install.steps.choose.refresh'),
            style: 'align-self:flex-start;padding:8px 12px;border:1px solid var(--border);border-radius:7px;background:transparent;color:var(--text-primary);cursor:pointer'
          });
          refreshButton.addEventListener('click', () => {
            refreshDisks();
            if (!selectedDisk()) selectedDevice = '';
            renderStep();
          });
          const safety = createEl('div', {
            textContent: _t('apps.install.steps.choose.safety'),
            style: 'padding:14px;border:1px solid var(--text-warning,#d29922);border-radius:8px;color:var(--text-warning,#d29922);line-height:1.5'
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
          const warning = createEl('div', {
            textContent: _t('apps.install.steps.confirm.warning'),
            style: 'padding:16px;border:1px solid var(--text-danger,#f85149);border-radius:8px;color:var(--text-danger,#f85149);font-weight:700;line-height:1.5'
          });
          const summary = createEl('div', {
            textContent: `${disk.device}${disk.model ? ` — ${disk.model}` : ''}\n${formatSize(disk.size)}`,
            style: 'padding:16px;border-radius:8px;background:var(--bg-secondary);white-space:pre-line;line-height:1.6;font-family:var(--font-mono,monospace)'
          });
          const prompt = createEl('p', {
            textContent: _t('apps.install.steps.confirm.prompt', { device: disk.device }),
            style: 'line-height:1.5;color:var(--text-secondary)'
          });
          const confirmation = document.createElement('input');
          confirmation.type = 'text';
          confirmation.autocomplete = 'off';
          confirmation.spellcheck = false;
          confirmation.setAttribute('aria-label', _t('apps.install.steps.confirm.confirmAria', { device: disk.device }));
          confirmation.placeholder = `ERASE ${disk.device}`;
          Object.assign(confirmation.style, {
            boxSizing: 'border-box',
            width: '100%',
            padding: '12px',
            color: 'var(--text-primary)',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border)',
            borderRadius: '7px',
            font: 'inherit'
          });
          confirmation.addEventListener('input', () => {
            nextButton.disabled = confirmation.value.trim() !== `ERASE ${disk.device}`;
          });
          body.append(warning, summary, prompt, confirmation);
          nextButton.textContent = _t('apps.install.steps.confirm.eraseAndInstall');
          nextButton.disabled = true;
        } else if (step === 2) {
          const status = createEl('div', {
            textContent: _t('apps.install.steps.installing.status', { device: selectedDevice }),
            style: 'font-weight:600;line-height:1.5'
          });
          const output = createEl('pre', {
            textContent: installOutput || _t('apps.install.steps.installing.starting'),
            style: 'box-sizing:border-box;flex:1;min-height:100px;overflow:auto;margin:0;padding:14px;border-radius:8px;background:var(--bg-secondary);white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 var(--font-mono,monospace)'
          });
          body.append(status, output);
          nextButton.hidden = true;
          startInstallation(status);
        } else {
          body.append(
            createEl('div', { textContent: _t('apps.install.steps.done.title'), style: 'font-size:20px;font-weight:700' }),
            createEl('p', {
              textContent: _t('apps.install.steps.done.body', { device: selectedDevice }),
              style: 'line-height:1.6;color:var(--text-secondary)'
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
          const confirmation = body.querySelector('input');
          if (confirmation?.value.trim() === `ERASE ${selectedDevice}`) {
            step = 2;
            renderStep();
          }
        }
      });
      footer.append(backButton, nextButton);
      content.append(header, progressLabel, progressTrack, body, footer);
      refreshDisks();
      renderStep();
    }
  });
})();
