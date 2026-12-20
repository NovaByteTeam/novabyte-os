# 19. Text-to-speech — `speechSynthesis`

**Goal.** Read text aloud with the standard Web Speech API. The OS backs it with the host's speech engine, so it works even where the browser has no voices of its own.

**Permissions.** None. Speech only plays sound and captures nothing.

## Code

```js
function loadVoices(timeoutMs = 1500) {
  const synth = window.speechSynthesis;
  const now = synth.getVoices();           // the first call starts the load
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => resolve(synth.getVoices());
    synth.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, timeoutMs);           // no engine: resolve with []
  });
}

async function speak(text) {
  const voices = await loadVoices();
  if (!voices.length) {
    showToast('No speech engine is installed on this device.');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voices.find(v => v.lang.startsWith('en')) || voices[0];
  utterance.rate = 1;
  utterance.onend = () => setSpeakingUi(false);
  utterance.onerror = (event) => {
    // 'canceled' is normal after speechSynthesis.cancel(); ignore it.
    if (event.error !== 'canceled') showToast('Speech failed: ' + event.error);
    setSpeakingUi(false);
  };
  setSpeakingUi(true);
  window.speechSynthesis.speak(utterance);
}

function stopSpeaking() {
  window.speechSynthesis.cancel();         // queued utterances get 'canceled'
}
```

## Rules

- `getVoices()` is empty until the first call finishes loading, as in Chromium. Wait for `voiceschanged`, with a timeout, before deciding that no voice exists.
- Budgets: **20,000 characters per utterance, 16 queued per app, 4 speaking host-wide** (api-reference §7.10). Split long text into sentences or paragraphs and queue them.
- `cancel()` delivers an `error` event with `canceled` to each cancelled utterance. A new `speak()` right after `cancel()` must not treat the old utterance's `canceled` as a failure of the new one; compare against the current utterance in your handlers.
- Word-level `boundary` and `mark` events are not produced.
- Speech stops when the app's window closes.

## Failure modes

| Cause | What the app sees |
|---|---|
| Host has no speech engine | `getVoices()` stays empty; calls pass through to the browser's own synthesis, which may also have no voices |
| Queue full, or the audio player could not start | `onerror` with `audio-busy` |
| Engine failed or exited non-zero | `onerror` with `synthesis-failed` |
| No engine and no browser fallback | `onerror` with `synthesis-unavailable` |
| `cancel()` | `onerror` with `canceled` |

---
