// tests/apps/music.test.js — window app: library scan via MediaStore, track
// row activation, shuffle/repeat/volume preferences, corrupt-pref recovery.
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { resetTestStorage } from '../setup.js';
import { loadWindowApp, initApp, settle } from '../helpers/app-harness.js';
import { queryAllFiles } from '../../js/libraries/os.media/media.js';

const PREFS_KEY = 'nova_music_prefs';
const novaLibraries = { import: async () => ({ queryAllFiles }) };

function initMusic(app, window, state = {}) {
  return initApp(app, { window, state, options: { novaLibraries } });
}

// jsdom has no createObjectURL and media play()/pause() are "not implemented"
// (play() returns undefined, which would crash `audio.play().catch(...)`).
// The real host (NW.js/Chromium) provides all of these — patch equivalents in.
function patchBrowserMedia(window) {
  if (typeof window.URL.createObjectURL !== 'function') {
    let n = 0;
    window.URL.createObjectURL = () => `blob:mock/${++n}`;
    window.URL.revokeObjectURL = () => {};
  }
  const play = vi.fn(function play() {
    this.dispatchEvent(new window.Event('play'));
    return Promise.resolve();
  });
  window.HTMLMediaElement.prototype.play = play;
  window.HTMLMediaElement.prototype.pause = function pause() {
    this.dispatchEvent(new window.Event('pause'));
  };
  return play;
}

// MediaStore query fixture — { type:'audio', limit, offset } → page array.
function makeMediaStore(items) {
  return {
    query: ({ offset = 0 }) => (offset === 0 ? items : []),
  };
}

function makeNotify() {
  const calls = [];
  return { calls, show: (n) => calls.push(n) };
}

async function loadMusic({ media = [], openedFile = null, state = {}, notify = makeNotify() } = {}) {
  // scanLibrary prefers the FS.files record for each MediaStore hit, so the
  // fixture must live there to keep its content bytes.
  const fsFiles = new Map([...media, ...(openedFile ? [openedFile] : [])].map((t) => [t.id, { ...t, type: 'file' }]));
  const loaded = await loadWindowApp('music', {
    stubs: {
      extra: {
        FS: { files: fsFiles },
        NovaByteMediaStore: makeMediaStore(media),
        Notify: notify,
      },
    },
  });
  const play = patchBrowserMedia(loaded.window);
  const content = initMusic(loaded.app, loaded.window, state);
  await settle(10);
  return { ...loaded, content, play };
}

// Track records as they live in FS.files — content must be decodable by
// normalizeBuffer() (plain UTF-8 text here, the same path text-based
// fixtures take in the real app).
const TRACKS = [
  { id: 'm2', name: 'b-side.flac', mimeType: 'audio/flac', content: 'fake-flac-bytes' },
  { id: 'm1', name: 'Aurora.wav', mimeType: 'audio/wav', content: 'fake-wav-bytes' },
];

describe("'Music' app (js/apps/music)", () => {
  beforeEach(() => resetTestStorage());

  it('registers a full app descriptor with the host', async () => {
    const { app } = await loadWindowApp('music');
    expect(app).toBeTruthy();
    expect(app.id).toBe('com.nbosp.music');
    expect(app.name).toBe('Music');
    expect(app.version).toBe('3.0.2');
    expect(app.description).toBe('Music Player');
    expect(app.icon).toBe('assets/icon.svg');
    expect(app.defaultSize).toEqual([520, 520]);
    expect(app.minSize).toEqual([360, 380]);
    expect(typeof app.init).toBe('function');
  });

  it('shows the missing-data-directory fallback when AppDirs is absent', async () => {
    const { app, window } = await loadWindowApp('music', { stubs: { AppDirs: null } });
    const content = initApp(app, { window, state: {} });
    expect(content.textContent).toContain('App data directory missing.');
    expect(content.querySelector('b').textContent).toBe('com.nbosp.music');
  });

  it('renders the player shell with an empty-library state', async () => {
    const { content } = await loadMusic({ media: [] });
    expect(content.textContent).toContain('Library');
    expect(content.textContent).toContain('No audio files found');
    expect(content.textContent).toContain('Save audio files via Files to play them here');
    // Track counter stays blank for an empty library (source: libCount ternary).
    const counter = [...content.querySelectorAll('span')].find((s) => s.textContent === '');
    expect(counter).toBeTruthy();
    const playBtn = [...content.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Play');
    expect(playBtn).toBeTruthy();
    const seek = content.querySelector('[role="slider"][aria-label="Seek"]');
    expect(seek.getAttribute('aria-valuetext')).toBe('0:00 of 0:00');
    expect(content.querySelector('input[type="range"][aria-label="Volume"]').value).toBe('1');
  });

  it('scans the MediaStore, counts tracks and sorts them by name', async () => {
    const { content } = await loadMusic({ media: TRACKS });
    const counter = [...content.querySelectorAll('span')].find((s) => s.textContent === '2 tracks');
    expect(counter).toBeTruthy();
    const rows = [...content.querySelectorAll('[data-track-id]')];
    expect(rows.map((r) => r.dataset.trackId)).toEqual(['m1', 'm2']); // Aurora < b-side
    expect(rows[0].textContent).toContain('Aurora');
    expect(rows[0].getAttribute('aria-label')).toBe('Aurora'); // extension stripped
  });

  it('plays a track when its row is clicked (src swap + title update)', async () => {
    const { content, window } = await loadMusic({ media: TRACKS });
    const audio = content.querySelector('audio');
    const row = content.querySelector('[data-track-id="m1"]');

    row.click();
    await settle(10);

    expect(audio.src).toMatch(/^blob:mock\//);
    const title = [...content.querySelectorAll('div')].find((d) => d.textContent === 'Aurora');
    expect(title).toBeTruthy();
    const current = content.querySelector('[data-track-id="m1"]');
    expect(current.dataset.current).toBe('true');
    // Pause event never fired (play() resolves without a real play state
    // change in jsdom), so the row is marked current-but-paused.
    expect(current.getAttribute('aria-label')).toBe('Aurora, paused');
    // Second click on the current row toggles pause instead of reloading.
    current.click();
    await settle(10);
    expect(audio.src).toMatch(/^blob:mock\//); // src untouched — no re-load
  });

  it('autoplays a file opened from Files even outside the Music library', async () => {
    const openedFile = { id: 'opened-track', name: 'voice.aac', mimeType: 'audio/aac', content: 'opened-audio-bytes' };
    const { content, play } = await loadMusic({
      media: TRACKS,
      openedFile,
      state: { fileId: openedFile.id },
    });
    const audio = content.querySelector('audio');
    const row = content.querySelector('[data-track-id="opened-track"]');

    expect(row).toBeTruthy();
    expect(row.dataset.current).toBe('true');
    expect(audio.src).toMatch(/^blob:mock\//);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('autoplays the opened file when it arrives via the WM options argument', async () => {
    // Regression: WM.createWindow hands launch options to init() as its third
    // argument — the app used to read only state.fileId, so files opened from
    // Files/desktop never reached the player.
    const openedFile = { id: 'opened-track', name: 'voice.aac', mimeType: 'audio/aac', content: 'opened-audio-bytes' };
    const fsFiles = new Map([...TRACKS, openedFile].map((t) => [t.id, { ...t, type: 'file' }]));
    const loaded = await loadWindowApp('music', {
      stubs: {
        extra: {
          FS: { files: fsFiles },
          NovaByteMediaStore: makeMediaStore(TRACKS),
          Notify: makeNotify(),
        },
      },
    });
    const play = patchBrowserMedia(loaded.window);
    const content = loaded.document.createElement('div');
    loaded.app.init(content, { cleanups: [] }, {
      novaLibraries,
      fileId: openedFile.id,
    });
    await settle(10);

    const audio = content.querySelector('audio');
    const row = content.querySelector('[data-track-id="opened-track"]');
    expect(row).toBeTruthy();
    expect(row.dataset.current).toBe('true');
    expect(audio.src).toMatch(/^blob:mock\//);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('stops at the end of the queue when the last track ends (repeat off)', async () => {
    // Regression: 'ended' used to call playIdx(queueIdx + 1), whose modulo
    // wrap restarted the queue from track 0 forever even with repeat OFF.
    const { content, window, play } = await loadMusic({ media: TRACKS });
    const audio = content.querySelector('audio');

    content.querySelector('[data-track-id="m1"]').click();
    await settle(10);

    // Mid-queue, 'ended' still advances sequentially.
    audio.dispatchEvent(new window.Event('ended'));
    await settle(10);
    expect(content.querySelector('[data-track-id="m2"]').dataset.current).toBe('true');
    expect(play).toHaveBeenCalledTimes(2);

    // At the end of the queue playback stops: no wrap back to track 0.
    const srcAtEnd = audio.src;
    audio.dispatchEvent(new window.Event('ended'));
    await settle(10);
    expect(audio.src).toBe(srcAtEnd); // m2's blob, not reloaded/restarted
    expect(play).toHaveBeenCalledTimes(2); // stopAtEnd pauses, never replays
    expect(content.querySelector('[data-track-id="m1"]').dataset.current).toBe('false');
    expect(content.querySelector('[data-track-id="m2"]').dataset.current).toBe('true');
    // Player chrome settles on "paused at 0:00".
    const playBtn = [...content.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Play');
    expect(playBtn).toBeTruthy();
    expect(audio.currentTime).toBe(0);
  });

  it('loops the current track when repeat is on', async () => {
    const { content, window, play } = await loadMusic({ media: TRACKS });
    const audio = content.querySelector('audio');
    const repeatBtn = [...content.querySelectorAll('button')].find((b) => b.title === 'Repeat');
    repeatBtn.click();

    content.querySelector('[data-track-id="m1"]').click();
    await settle(10);
    const callsBefore = play.mock.calls.length;

    audio.dispatchEvent(new window.Event('ended'));
    await settle(10);
    // Repeat replays the SAME track: no src swap, one more play() call.
    expect(play.mock.calls.length).toBe(callsBefore + 1);
    expect(content.querySelector('[data-track-id="m1"]').dataset.current).toBe('true');
    expect(content.querySelector('[data-track-id="m2"]').dataset.current).toBe('false');
  });

  it('notifies via Notify when the MediaStore service is unavailable', async () => {
    const notify = makeNotify();
    const loaded = await loadWindowApp('music', {
      stubs: { extra: { FS: { files: new Map() }, Notify: notify } },
    });
    patchBrowserMedia(loaded.window);
    initMusic(loaded.app, loaded.window);
    await settle(20);

    expect(notify.calls.some((n) => n.title === 'Music' &&
      n.body.includes('Could not read the Music folder: NovaByte MediaStore is unavailable'))).toBe(true);
  });

  it('toggles shuffle and repeat, persisting each to localStorage', async () => {
    const { content, window } = await loadMusic({ media: TRACKS });
    const shuffleBtn = [...content.querySelectorAll('button')].find((b) => b.title === 'Shuffle');
    const repeatBtn = [...content.querySelectorAll('button')].find((b) => b.title === 'Repeat');

    shuffleBtn.click();
    expect(shuffleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(shuffleBtn.style.color).toBe('var(--text-success)');
    let prefs = JSON.parse(window.localStorage.getItem(PREFS_KEY));
    expect(prefs.shuffle).toBe(true);

    repeatBtn.click();
    expect(repeatBtn.getAttribute('aria-pressed')).toBe('true');
    expect(repeatBtn.style.color).toBe('var(--text-success)');
    prefs = JSON.parse(window.localStorage.getItem(PREFS_KEY));
    expect(prefs.repeat).toBe(true);

    shuffleBtn.click();
    expect(shuffleBtn.getAttribute('aria-pressed')).toBe('false');
    expect(JSON.parse(window.localStorage.getItem(PREFS_KEY)).shuffle).toBe(false);
  });

  it('applies volume live on input and debounces the persisted write', async () => {
    const { content, window } = await loadMusic({ media: [] });
    const slider = content.querySelector('input[type="range"][aria-label="Volume"]');
    const audio = content.querySelector('audio');

    slider.value = '0.5';
    slider.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(audio.volume).toBeCloseTo(0.5);
    // Nothing persisted yet — the change event owns the debounced save.
    expect(window.localStorage.getItem(PREFS_KEY)).toBeNull();

    slider.dispatchEvent(new window.Event('change', { bubbles: true }));
    await settle(500); // VOLUME_AUTOSAVE_DELAY_MS = 400

    const prefs = JSON.parse(window.localStorage.getItem(PREFS_KEY));
    expect(prefs.volume).toBeCloseTo(0.5);
  });

  it('recovers from corrupt or out-of-range persisted prefs', async () => {
    // Corrupt JSON in storage: loadPrefs() catches and starts fresh.
    const { app, window } = await loadWindowApp('music', {
      stubs: {
        extra: { FS: { files: new Map() }, NovaByteMediaStore: makeMediaStore([]) },
      },
    });
    patchBrowserMedia(window);
    window.localStorage.setItem(PREFS_KEY, '{oops-not-json');
    const content = initMusic(app, window);
    await settle();
    expect(content.querySelector('input[type="range"][aria-label="Volume"]').value).toBe('1');

    // Out-of-range numeric volume is clamped into [0,1].
    const loaded2 = await loadWindowApp('music', {
      stubs: {
        extra: { FS: { files: new Map() }, NovaByteMediaStore: makeMediaStore([]) },
      },
    });
    patchBrowserMedia(loaded2.window);
    loaded2.window.localStorage.setItem(PREFS_KEY, JSON.stringify({ volume: 7 }));
    const content2 = initMusic(loaded2.app, loaded2.window);
    await settle();
    expect(content2.querySelector('input[type="range"][aria-label="Volume"]').value).toBe('1');
  });
});
