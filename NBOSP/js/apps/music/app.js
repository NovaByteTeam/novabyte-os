// Music app for NovaByte OS.
//
// Scans the virtual file system for audio files, exposes a library list,
// and plays the selected track through a hidden <audio> element. Playback
// state is mirrored in a now-playing bar with seek, volume, shuffle and
// repeat controls. Preferences (shuffle, repeat, volume) persist across
// sessions in the NovaByte Registry (HKNA/com.nbosp.music/prefs), adopted
// from the legacy localStorage key.
//
// Host runtime is expected to provide these globals:
//   registerApp, createEl, svgIcon, lsSave, Notify, FS, AppDirs.

(() => {
  'use strict';

  // ---- Module-level constants ----

  const PREFS_KEY = 'nova_music_prefs';

  // Extensions we treat as audio when the stored MIME is missing or
  // generic. Kept in sync with EXT_TO_MIME below.
  const AUDIO_EXTENSIONS = new Set([
    'mp3', 'mp4', 'm4a', 'ogg', 'wav', 'flac', 'aac', 'opus', 'weba', 'webm',
  ]);

  const EXT_TO_MIME = Object.freeze({
    mp3: 'audio/mpeg',
    mp4: 'audio/mp4',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    flac: 'audio/flac',
    aac: 'audio/aac',
    opus: 'audio/ogg; codecs=opus',
    weba: 'audio/webm',
    webm: 'audio/webm',
  });
  const DEFAULT_VOLUME = 1;

  // The icon set's play and pause are full-colour images that get lost on the
  // primary button, so that button draws its own in the button's text colour.
  const transportIcon = (shape) =>
    `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${shape}</svg>`;
  const PLAY_ICON = transportIcon('<path d="M7 4l13 8-13 8z"/>');
  const PAUSE_ICON = transportIcon('<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>');

  // Volume changes can fire dozens of input events per second while the
  // user drags the slider; debounce disk writes so we don't thrash
  // localStorage or block the main thread on JSON.stringify.
  const VOLUME_AUTOSAVE_DELAY_MS = 400;

  // ---- Pure helpers (no closure state) ----

  // Lowercased extension without the dot. Empty string for files with
  // no extension or names that end in a dot.
  function extOf(name) {
    const idx = (name || '').lastIndexOf('.');
    return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
  }

  // Maps an audio filename to a MIME type the browser will accept.
  // Returns '' for unknown extensions so the browser sniffs from bytes.
  function mimeFromName(name) {
    return EXT_TO_MIME[extOf(name)] || '';
  }

  // Cheap pre-check before attempting Uint8Array.fromBase64. Avoids
  // throwing inside fromBase64 for plain-text content.
  function isLikelyBase64(str) {
    return (
      str.length > 0 &&
      str.length % 4 === 0 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(str)
    );
  }

  // Coerces whatever shape track.content happens to be into a typed
  // array we can wrap in a Blob. Returns null for unsupported shapes
  // or empty payloads.
  function normalizeBuffer(raw) {
    if (!raw) return null;
    if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) return raw;

    if (typeof raw === 'string') {
      // Prefer native base64 decoding when the string looks like base64;
      // otherwise treat it as UTF-8 text. Native decoding is constant-
      // time and avoids the per-byte charCodeAt loop the original used.
      if (isLikelyBase64(raw)) {
        try {
          return Uint8Array.fromBase64(raw);
        } catch {
          // fall through and treat as UTF-8 text
        }
      }
      return new TextEncoder().encode(raw);
    }

    if (typeof raw === 'object') {
      // Legacy shape: array-like object with numeric keys.
      const keys = Object.keys(raw);
      const out = new Uint8Array(keys.length);
      for (let i = 0; i < keys.length; i++) out[i] = raw[i] ?? 0;
      return out;
    }

    return null;
  }

  function loadPrefs(key) {
    // Prefs live in the NovaByte Registry (HKNA/com.nbosp.music/prefs);
    // the localStorage key is adopted once + kept as the fail-soft fallback.
    if (typeof window !== 'undefined' && window.NovaAppConfig) {
      try {
        const value = window.NovaAppConfig.get('com.nbosp.music', 'prefs', { legacyKey: key, fallback: null });
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      } catch (_) { /* fall through to legacy */ }
    }
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch (err) {
      // Corrupt JSON in storage is recoverable — start fresh.
      console.warn('[Music] Discarding unreadable prefs:', err);
      return {};
    }
  }

  function savePrefs(key, prefs) {
    if (typeof window !== 'undefined' && window.NovaAppConfig) {
      try {
        window.NovaAppConfig.set('com.nbosp.music', 'prefs', prefs, { legacyKey: key });
        return;
      } catch (_) { /* fall through to legacy */ }
    }
    try {
      lsSave(key, prefs);
    } catch (err) {
      // Quota / privacy mode / disabled storage — non-fatal, but log
      // so the user has a clue why their prefs "forgot" themselves.
      console.warn('[Music] Could not persist prefs:', err);
    }
  }

  // Formats seconds as m:ss or h:mm:ss. Falls back to 0:00 for NaN /
  // Infinity (which <audio> emits before metadata has loaded).
  function fmtTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  function clampVolume(v) {
    if (typeof v !== 'number' || Number.isNaN(v)) return DEFAULT_VOLUME;
    return Math.min(1, Math.max(0, v));
  }

  function stripExtension(name) {
    return (name || '').replace(/\.[^.]+$/, '');
  }

  // ---- App registration ----

  (window.__novaLink?.registerApp ?? registerApp)({
    id: 'com.nbosp.music',
    name: 'Music',
    version: '3.0.2',
    icon: window.__novaUnrestrictedPackage?.manifest?.icon || 'assets/icon.svg',
    description: 'Music Player',
    defaultSize: [520, 520],
    minSize: [360, 380],

    // WM passes launch options as the third init() argument; older hosts and
    // the app tests inject the opened-file id directly into `state`. Prefer
    // options (the real launch path) and keep state as the fallback so both
    // callers work.
    async init(content, state, options = {}) {
      // Bugfix: this used to read only state.fileId, but WM.createWindow
      // hands launch options to init() via the `options` argument — files
      // opened from Files/ desktop never reached the player.
      const openedFileId = (options && options.fileId) || state.fileId;
      // The OS grants each app a private data directory. If it is
      // missing we cannot do anything useful, so fail loudly instead of
      // rendering a half-broken UI.
      if (!window.AppDirs?.getAppDataPath('com.nbosp.music', 'files')) {
        renderAppDirMissing(content);
        return;
      }
      const mediaLibrary = await options.novaLibraries?.import('os.media');
      if (typeof mediaLibrary?.queryAllFiles !== 'function') {
        throw new Error('OS library os.media is unavailable');
      }

      const linuxNative = typeof process !== 'undefined' && process.platform === 'linux'
        && FS?.backend === 'linux-native';
      const nativeFs = linuxNative ? require('fs').promises : null;
      const prefs = loadPrefs(PREFS_KEY);

      const root = createEl('nova-vstack', { className: 'music-root', height: '100%', gap: '0' });
      content.appendChild(root);

      // Hidden <audio> drives all playback. We never expose it directly.
      const audio = document.createElement('audio');
      audio.style.display = 'none';
      audio.preload = 'metadata';
      root.appendChild(audio);

      // ---- Mutable playback state ----
      const tracks = [];
      let queue = [];
      let queueIdx = -1;
      let shuffle = Boolean(prefs.shuffle);
      let repeat = prefs.repeat === true;
      let volumeSaveTimer = null;

      // Object URLs we hand to <audio>. Cached per track id so flipping
      // back to a track is instant and free.
      const blobCache = new Map();
      let loadGeneration = 0;
      let initialFileHandled = false;

      // One AbortController for every listener we attach. Aborting it on
      // teardown drops every closure and lets the GC collect the DOM.
      const events = new AbortController();
      const on = (target, type, handler, opts) =>
        target.addEventListener(type, handler, { signal: events.signal, ...opts });

      // ---- Library header ----
      const libHeader = createEl('nova-toolbar');
      const libTitle = createEl('strong', { textContent: _t('apps.music.library.title') });
      const libCount = createEl('span', { className: 'nova-caption' });
      const refreshBtn = createEl('nova-button', {
        className: 'music-ctrl',
        title: _t('apps.music.library.rescan'),
      });
      refreshBtn.setAttribute('aria-label', _t('apps.music.library.rescan'));
      refreshBtn.innerHTML = svgIcon('refresh', 15);
      libHeader.append(libTitle, createEl('nova-spacer'), libCount, refreshBtn);
      root.appendChild(libHeader);

      // ---- Track list ----
      const trackList = createEl('nova-scroll', { axis: 'vertical', expand: true });
      root.appendChild(trackList);

      // ---- Now-playing bar ----
      const player = createEl('nova-vstack', { className: 'music-player', gap: '8' });

      // Track info row: album art + title/subtitle.
      const trackInfoRow = createEl('nova-hstack', { gap: '10' });
      const albumArt = createEl('div', { className: 'music-art' });
      albumArt.setAttribute('aria-hidden', 'true');
      albumArt.innerHTML = svgIcon('music', 18);
      const trackNameEl = createEl('div', { className: 'music-track-info' });
      const trackTitle = createEl('div', {
        className: 'music-track-title',
        textContent: _t('apps.music.player.noTrackSelected'),
      });
      trackNameEl.append(trackTitle);
      trackInfoRow.append(albumArt, trackNameEl);

      // Progress row: current time / seek slider / total time.
      const progressRow = createEl('nova-hstack', { gap: '8' });
      const timeCur = createEl('span', { className: 'nova-caption music-time music-time-current', textContent: '0:00' });
      const scrubSlider = createEl('nova-slider', {
        className: 'music-slider',
        min: '0',
        max: '0',
        step: 'any',
        value: '0',
        title: _t('apps.music.player.seek'),
      });
      const timeTotal = createEl('span', { className: 'nova-caption music-time', textContent: '0:00' });
      progressRow.append(timeCur, scrubSlider, timeTotal);

      // Controls row: shuffle / prev / play-pause / next / repeat / volume.
      const controlsRow = createEl('nova-hstack', { gap: '6', justify: 'center' });

      function ctrlBtn(icon, size, label) {
        const b = createEl('nova-button', {
          className: 'music-ctrl',
          title: label,
        });
        b.setAttribute('aria-label', label);
        b.innerHTML = svgIcon(icon, size);
        return b;
      }

      const shuffleBtn = ctrlBtn('shuffle', 14, _t('apps.music.controls.shuffle'));
      const prevBtn = ctrlBtn('skip-back', 16, _t('apps.music.controls.previousTrack'));
      const playPauseBtn = createEl('nova-button', {
        className: 'music-ctrl music-play',
        variant: 'primary',
        title: _t('apps.music.controls.playPause'),
      });
      playPauseBtn.setAttribute('aria-label', _t('apps.music.controls.play'));
      playPauseBtn.innerHTML = PLAY_ICON;
      const nextBtn = ctrlBtn('skip-forward', 16, _t('apps.music.controls.nextTrack'));
      const repeatBtn = ctrlBtn('repeat', 14, _t('apps.music.controls.repeat'));

      // Volume row.
      const volRow = createEl('nova-hstack', { className: 'music-volume', gap: '6' });
      const volIco = createEl('span', { className: 'nova-caption' });
      volIco.setAttribute('aria-hidden', 'true');
      volIco.innerHTML = svgIcon('sound', 14);
      const volSlider = createEl('nova-slider', {
        className: 'music-slider',
        min: '0',
        max: '1',
        step: '0.02',
        value: String(clampVolume(
          typeof OS !== 'undefined' && Number.isFinite(OS.volume)
            ? OS.volume / 100
            : prefs.volume,
        )),
      });
      volRow.append(volIco, volSlider);

      controlsRow.append(
        shuffleBtn,
        prevBtn,
        playPauseBtn,
        nextBtn,
        repeatBtn,
        createEl('nova-spacer'),
        volRow,
      );
      player.append(trackInfoRow, progressRow, controlsRow);
      root.appendChild(player);

      // nova-slider has no API for naming its inner input, so label it
      // directly; the host element carries no slider role.
      const labelSlider = (slider, label) =>
        slider.querySelector('input')?.setAttribute('aria-label', label);
      labelSlider(scrubSlider, _t('apps.music.player.seek'));
      labelSlider(volSlider, _t('apps.music.controls.volume'));

      // ---- Audio wiring ----

      audio.volume = clampVolume(parseFloat(volSlider.value));

      if (typeof OS !== 'undefined' && OS.events && OS.events.on) {
        OS.events.on('os:volumeChanged', function(evt) {
          const vol = (evt && evt.volume !== undefined) ? evt.volume : 80;
          const normalized = clampVolume(vol / 100);
          audio.volume = normalized;
          if (volSlider) volSlider.value = String(normalized);
          prefs.volume = normalized;
          savePrefs(PREFS_KEY, prefs);
        });
      }

      // Reflect playback state in the play/pause button label and ARIA.
      function syncPlayPauseLabel() {
        const playing = !audio.paused;
        playPauseBtn.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
        playPauseBtn.setAttribute('aria-label', playing ? _t('apps.music.controls.pause') : _t('apps.music.controls.play'));
      }

      // The on/off look of shuffle and repeat comes from aria-pressed in
      // style.css; only the state is written here.
      function syncShuffleBtn() {
        shuffleBtn.setAttribute('aria-pressed', String(shuffle));
      }

      function syncRepeatBtn() {
        repeatBtn.setAttribute('aria-pressed', String(repeat));
      }

      function syncScrubAria() {
        const cur = audio.currentTime || 0;
        const dur = audio.duration || 0;
        // min, max and value ride on the slider's own input; the readable
        // "m:ss of m:ss" text is ours.
        scrubSlider.querySelector('input')?.setAttribute(
          'aria-valuetext',
          _t('apps.music.player.timeOf', { current: fmtTime(cur), total: fmtTime(dur) }),
        );
      }

      on(audio, 'timeupdate', () => {
        if (!audio.duration) return;
        scrubSlider.value = String(audio.currentTime);
        timeCur.textContent = fmtTime(audio.currentTime);
        syncScrubAria();
      });
      on(audio, 'loadedmetadata', () => {
        scrubSlider.setAttribute('max', String(audio.duration || 0));
        timeTotal.textContent = fmtTime(audio.duration);
        syncScrubAria();
      });
      on(audio, 'play', syncPlayPauseLabel);
      on(audio, 'pause', syncPlayPauseLabel);
      on(audio, 'ended', () => {
        // Bugfix: this used to advance with playIdx(queueIdx + 1)
        // unconditionally, and playIdx wraps modulo — so after the last
        // track the queue restarted from track 0 forever even with repeat
        // OFF. Now: repeat loops the current track; shuffle jumps to a
        // uniformly random OTHER track; otherwise advance sequentially and
        // STOP at the end of the queue. (playIdx keeps its modulo wrap for
        // the manual prev/next buttons, where wrapping is expected.)
        if (repeat) {
          audio.currentTime = 0;
          playAudio();
        } else if (shuffle && queue.length > 1) {
          // Uniform over "every track except the current one": draw from
          // length-1 slots, then shift past queueIdx so the current track
          // can never be re-picked.
          let next = Math.floor(Math.random() * (queue.length - 1));
          if (next >= queueIdx) next += 1;
          playIdx(next);
        } else if (queueIdx + 1 < queue.length) {
          playIdx(queueIdx + 1);
        } else {
          stopAtEnd();
        }
      });
      on(audio, 'error', () => {
        const err = audio.error;
        console.warn('[Music] <audio> error:', err?.code, err?.message);
        Notify.show({
          title: _t('apps.music.notify.title'),
          body: _t('apps.music.notify.couldNotPlay', { name: queue[queueIdx]?.name ?? _t('apps.music.notify.trackFallback') }),
          type: 'error',
          appName: 'Music',
        });
      });

      // ---- Seek slider ----
      // The kit slider turns a click or drag into `input`; seek straight away
      // so the thumb and the fill stay under the pointer.
      on(scrubSlider, 'input', () => {
        if (audio.duration) audio.currentTime = parseFloat(scrubSlider.value);
      });

      on(scrubSlider, 'keydown', (e) => {
        if (!audio.duration) return;
        const step = e.shiftKey ? 30 : 5;
        switch (e.key) {
          case 'ArrowLeft':
            audio.currentTime = Math.max(0, audio.currentTime - step);
            e.preventDefault();
            break;
          case 'ArrowRight':
            audio.currentTime = Math.min(audio.duration, audio.currentTime + step);
            e.preventDefault();
            break;
          case 'Home':
            audio.currentTime = 0;
            e.preventDefault();
            break;
          case 'End':
            audio.currentTime = audio.duration;
            e.preventDefault();
            break;
        }
      });

      // ---- Volume slider ----
      // Update audio.volume on every input for live feedback, but only
      // persist on `change` (fires when the user releases the slider).
      // Even then we debounce the disk write so a fast drag doesn't
      // queue a dozen JSON.stringify calls.
      on(volSlider, 'input', () => {
        audio.volume = clampVolume(parseFloat(volSlider.value));
      });
      on(volSlider, 'change', () => {
        prefs.volume = audio.volume;
        if (volumeSaveTimer) clearTimeout(volumeSaveTimer);
        volumeSaveTimer = setTimeout(
          () => savePrefs(PREFS_KEY, prefs),
          VOLUME_AUTOSAVE_DELAY_MS,
        );
      });

      // ---- Play/pause button ----
      on(playPauseBtn, 'click', () => {
        if (audio.paused) {
          // If nothing is loaded yet, start the queue from the top so
          // the play button isn't a no-op on first interaction.
          if (!audio.src && queue.length) {
            playIdx(0);
          } else {
            playAudio();
          }
        } else {
          audio.pause();
        }
      });

      on(prevBtn, 'click', () => playIdx(queueIdx - 1));
      on(nextBtn, 'click', () => playIdx(queueIdx + 1));

      on(shuffleBtn, 'click', () => {
        shuffle = !shuffle;
        prefs.shuffle = shuffle;
        savePrefs(PREFS_KEY, prefs);
        syncShuffleBtn();
        // Rebuild the queue keeping the currently targeted track first
        // so the user doesn't lose their place.
        buildQueue(queue[queueIdx]?.id);
      });
      on(repeatBtn, 'click', () => {
        repeat = !repeat;
        prefs.repeat = repeat;
        savePrefs(PREFS_KEY, prefs);
        syncRepeatBtn();
      });

      on(refreshBtn, 'click', () => { void scanLibrary(); });

      // Initial toggle visuals.
      syncShuffleBtn();
      syncRepeatBtn();

      // ---- Playback helpers ----

      // Wrap audio.play() so rejections are reported consistently.
      // AbortError is normal — it fires when play() is interrupted by
      // pause() or by setting a new src mid-load.
      function playAudio() {
        return audio.play().catch((err) => {
          if (err?.name === 'AbortError') return;
          console.warn('[Music] Playback failed:', err);
          Notify.show({
            title: _t('apps.music.notify.title'),
            body: _t('apps.music.notify.couldNotPlay', { name: queue[queueIdx]?.name ?? _t('apps.music.notify.trackFallback') }),
            type: 'error',
            appName: 'Music',
          });
        });
      }

      async function getUrl(track) {
        if (!track) return null;
        const cached = blobCache.get(track.id);
        if (cached) return cached;

        let data;
        try {
          data = normalizeBuffer(track.content);
          if (!data && nativeFs && typeof track.id === 'string') {
            data = await nativeFs.readFile(track.id);
          }
        } catch (err) {
          console.warn('[Music] Could not read track content:', err);
          return null;
        }
        if (!data || data.byteLength === 0) return null;

        // Prefer a stored audio/* MIME; otherwise fall back to the
        // extension-derived one. A wrong MIME on the blob causes
        // NS_ERROR_DOM_MEDIA_METADATA_ERR in Firefox even when the
        // bytes themselves are valid.
        const storedMime = track.mimeType || '';
        const mime = storedMime.startsWith('audio/') ? storedMime : mimeFromName(track.name);

        try {
          const blob = new Blob([data], mime ? { type: mime } : undefined);
          const url = URL.createObjectURL(blob);
          blobCache.set(track.id, url);
          return url;
        } catch (err) {
          console.warn('[Music] Could not create object URL:', err);
          return null;
        }
      }

      function buildQueue(startId) {
        queue = [...tracks];
        if (shuffle) {
          // Fisher–Yates — unbiased shuffle.
          for (let i = queue.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [queue[i], queue[j]] = [queue[j], queue[i]];
          }
        }
        if (startId != null) {
          const si = queue.findIndex((t) => t.id === startId);
          if (si > -1) queueIdx = si;
        }
      }

      function playIdx(i) {
        if (!queue.length) return;
        queueIdx = ((i % queue.length) + queue.length) % queue.length;
        playTrack(queue[queueIdx]);
      }

      // End-of-queue stop: pause, rewind to 0:00 and refresh the player
      // chrome through the same helpers the play/pause path uses, so the
      // button, scrub bar and row suffixes all settle on "paused at start".
      function stopAtEnd() {
        audio.pause();
        audio.currentTime = 0;
        timeCur.textContent = fmtTime(0);
        scrubSlider.value = '0';
        syncPlayPauseLabel();
        syncScrubAria();
        renderList();
      }

      async function playTrack(track) {
        const generation = ++loadGeneration;
        const url = await getUrl(track);
        if (generation !== loadGeneration) return;
        if (!url) {
          Notify.show({
            title: _t('apps.music.notify.title'),
            body: _t('apps.music.notify.cannotLoad', { name: track.name }),
            type: 'error',
            appName: 'Music',
          });
          return;
        }
        audio.src = url;
        playAudio();
        trackTitle.textContent = stripExtension(track.name);
        // Reset total until the new metadata event fires — otherwise
        // the previous track's duration is shown briefly while loading.
        timeTotal.textContent = '0:00';
        renderList();
      }

      // ---- Library scan & render ----

      function isAudioFile(file) {
        return file?.type === 'file' && (
          file.mimeType?.startsWith('audio/') || AUDIO_EXTENSIONS.has(extOf(file.name))
        );
      }

      let libraryScanVersion = 0;
      function queryAllMedia() {
        return mediaLibrary.queryAllFiles('audio', window.NovaByteMediaStore, FS?.files);
      }

      async function scanLibrary() {
        const scanVersion = ++libraryScanVersion;
        try {
          const found = queryAllMedia();

          // A file opened from Files is a user-picked item and may live outside
          // Music; include only that explicit intent in addition to the library.
          const openedFile = openedFileId ? FS?.files?.get(openedFileId) : null;
          if (isAudioFile(openedFile) && !found.some(file => file.id === openedFile.id)) {
            found.push(openedFile);
          }
          // numeric: "Song 2" belongs before "Song 10".
          found.sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true }));

          if (scanVersion !== libraryScanVersion) return;
          tracks.length = 0;
          for (const track of found) tracks.push(track);
        } catch (err) {
          console.error('[Music] Library scan failed:', err);
          Notify.show({ title: _t('apps.music.notify.title'), body: _t('apps.music.notify.couldNotReadFolder', { message: err.message }), type: 'error', appName: 'Music' });
        }

        // Revoke object URLs for tracks that have disappeared — without
        // this the blobCache leaks one object URL per ever-loaded track.
        const validIds = new Set(tracks.map((t) => t.id));
        for (const [id, url] of blobCache) {
          if (!validIds.has(id)) {
            URL.revokeObjectURL(url);
            blobCache.delete(id);
          }
        }

        const n = tracks.length;
        libCount.textContent = n ? _t('apps.music.library.trackCount', { count: n, s: n > 1 ? 's' : '' }) : '';
        // Bugfix: every fs event re-ran scanLibrary, which rebuilt AND
        // re-shuffled the queue mid-playback — the "up next" order kept
        // changing under the user. Only rebuild (and re-shuffle) when the
        // player is idle; while a track is playing, keep the queue order the
        // user is listening through. The cursor still points at the current
        // track; a vanished track is skipped on the next manual interaction.
        if (!(!audio.paused && audio.src)) buildQueue(queue[queueIdx]?.id);
        renderList();

        if (!initialFileHandled && openedFileId) {
          initialFileHandled = true;
          // Bugfix: openedIdx was computed against the sorted `tracks` array
          // but played from the (possibly shuffled) `queue`, so with shuffle
          // on the WRONG track could autoplay. Look the id up IN the queue;
          // fall back to the old tracks-index behavior if it is absent.
          const openedIdx = queue.findIndex(track => track.id === openedFileId);
          if (openedIdx !== -1) {
            playIdx(openedIdx);
          } else {
            const trackIdx = tracks.findIndex(track => track.id === openedFileId);
            if (trackIdx !== -1) playIdx(trackIdx);
          }
        }
      }

      // ---- List rendering (with event delegation) ----
      //
      // We attach a fixed set of listeners to trackList and use data
      // attributes on each row to identify the track. This is O(1)
      // listeners regardless of library size and survives re-renders
      // without churning the AbortController.

      const ROW_SELECTOR = '[data-track-id]';

      on(trackList, 'click', (e) => {
        const row = e.target.closest(ROW_SELECTOR);
        if (!row) return;
        const track = tracks.find((t) => t.id === row.dataset.trackId);
        if (!track) return;
        if (row.dataset.current === 'true') {
          if (audio.paused) playAudio();
          else audio.pause();
        } else {
          buildQueue(track.id);
          playTrack(track);
        }
      });

      on(trackList, 'dblclick', (e) => {
        const row = e.target.closest(ROW_SELECTOR);
        if (!row) return;
        const track = tracks.find((t) => t.id === row.dataset.trackId);
        if (!track) return;
        buildQueue(track.id);
        playTrack(track);
      });

      on(trackList, 'keydown', (e) => {
        const row = e.target.closest(ROW_SELECTOR);
        if (!row) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          row.click();
        }
      });

      // Hover highlighting is the kit's (nova-list-item:hover).

      function renderList() {
        // replaceChildren is the modern, single-call way to clear and
        // optionally repopulate a container.
        trackList.replaceChildren();

        if (!tracks.length) {
          const center = createEl('nova-center', { fill: true });
          center.appendChild(createEl('nova-empty-state', {
            heading: _t('apps.music.library.noFiles'),
            hint: _t('apps.music.library.noFilesHint'),
          }));
          trackList.appendChild(center);
          return;
        }

        const currentId = queue[queueIdx]?.id;
        const list = createEl('nova-list', { 'aria-label': _t('apps.music.library.aria') });

        tracks.forEach((track, idx) => {
          const isCurrent = track.id === currentId;
          const isActuallyPlaying = isCurrent && !audio.paused;

          // The kit's select event stays silent on the already-selected
          // row, so activation rides on the delegated click listener above.
          const row = createEl('nova-list-item', {
            value: track.id,
            title: track.name,
            selected: isCurrent,
            dataset: { trackId: track.id, current: String(isCurrent) },
          });
          row.setAttribute(
            'aria-label',
            stripExtension(track.name) + (isCurrent ? (isActuallyPlaying ? _t('apps.music.list.playingSuffix') : _t('apps.music.list.pausedSuffix')) : ''),
          );

          const numEl = createEl('span', {
            className: 'nova-caption music-row-num',
            textContent: String(idx + 1).padStart(2, '0'),
          });

          const ico = createEl('span', {
            className: 'nova-caption music-row-icon',
            dataset: { current: String(isCurrent) },
            innerHTML: svgIcon(isActuallyPlaying ? 'pause' : 'music', 15),
          });
          ico.setAttribute('aria-hidden', 'true');

          const nameEl = createEl('span', {
            className: 'music-row-name',
            textContent: stripExtension(track.name),
          });

          row.append(numEl, ico, nameEl);
          list.appendChild(row);
        });

        trackList.appendChild(list);
      }

      // ---- Teardown ----
      // Everything we registered — listeners, object URLs, the audio
      // element itself — is owned by this init() invocation and must be
      // released when the OS closes the app.
      state.cleanups = state.cleanups ?? [];
      state.cleanups.push(() => {
        // Drop every listener we attached in one call. Closures over
        // audio, scrubSlider, etc. become collectable.
        events.abort();

        // Stop playback and release the current media resource.
        audio.pause();
        try {
          audio.src = '';
          audio.load();
        } catch {
          // Some engines throw when you set src to '' on a detached
          // element — non-fatal.
        }
        audio.remove();

        // Revoke every object URL we created.
        for (const url of blobCache.values()) URL.revokeObjectURL(url);
        blobCache.clear();

        // Cancel any pending volume autosave.
        if (volumeSaveTimer) clearTimeout(volumeSaveTimer);
      });
      if (typeof OS !== 'undefined' && OS.events?.on) {
        const refreshLibrary = () => { void scanLibrary(); };
        for (const event of ['fs:created', 'fs:updated', 'fs:moved', 'fs:deleted']) {
          OS.events.on(event, refreshLibrary);
        }
        state.cleanups.push(() => {
          for (const event of ['fs:created', 'fs:updated', 'fs:moved', 'fs:deleted']) {
            OS.events.off?.(event, refreshLibrary);
          }
        });
      }

      // ---- Live re-localisation ----
      // renderList() re-derives the track rows from `tracks` + queue state
      // through event delegation (no listener re-attachment), and the sync*
      // helpers re-label the player controls from the live <audio> state —
      // so playback, the loaded track and the seek/volume positions are
      // untouched by the switch.
      if (typeof OS !== 'undefined' && OS.events?.on) {
        const localeHandler = () => {
          try {
            window.NovaI18n?.applyStaticDom?.(content);
            const relabelCtrl = (btn, key) => {
              btn.title = _t(key);
              btn.setAttribute('aria-label', _t(key));
            };

            libTitle.textContent = _t('apps.music.library.title');
            relabelCtrl(refreshBtn, 'apps.music.library.rescan');
            const n = tracks.length;
            libCount.textContent = n ? _t('apps.music.library.trackCount', { count: n, s: n > 1 ? 's' : '' }) : '';
            if (!audio.src) trackTitle.textContent = _t('apps.music.player.noTrackSelected');

            scrubSlider.title = _t('apps.music.player.seek');
            labelSlider(scrubSlider, _t('apps.music.player.seek'));
            relabelCtrl(shuffleBtn, 'apps.music.controls.shuffle');
            relabelCtrl(prevBtn, 'apps.music.controls.previousTrack');
            relabelCtrl(nextBtn, 'apps.music.controls.nextTrack');
            relabelCtrl(repeatBtn, 'apps.music.controls.repeat');
            playPauseBtn.title = _t('apps.music.controls.playPause');
            labelSlider(volSlider, _t('apps.music.controls.volume'));
            syncPlayPauseLabel();
            syncScrubAria();
            renderList();
          } catch (error) {
            console.warn('[Music] Language change re-render failed:', error);
          }
        };
        typeof OS !== 'undefined' && OS.events.on('languageChanged', localeHandler);
        state.cleanups.push(() => OS.events.off?.('languageChanged', localeHandler));
      }

      // ---- Initial render ----
      scanLibrary();
    },
  });

  // ---- App data directory missing — friendly fallback UI ----
  //
  // Same shape as the other built-in apps: the app id as the heading and the
  // two-line warning as the hint, with every string set through textContent
  // by the kit's empty state.
  function renderAppDirMissing(content) {
    const warn = createEl('nova-center', { fill: true });
    warn.appendChild(createEl('nova-empty-state', {
      heading: 'com.nbosp.music',
      hint: _t('apps.music.guard.appDataMissing') + ' ' + _t('apps.music.guard.requiresNovaByte'),
    }));
    content.replaceChildren(warn);
  }
})();