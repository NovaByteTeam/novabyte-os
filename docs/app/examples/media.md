# 22. Camera, microphone, media, and speech recognition

**Goal.** Enumerate shared media, request a media stream, or recognize English speech in short sessions.

**Permissions.** `fs:metadata`, `fs:access`, or a matching media read grant for media queries; `device:camera` and/or `device:microphone` for capture and recognition. Microphone recognition requires only `device:microphone`.

## Manifest

```json
{
  "permissions": ["fs:metadata", "device:camera", "device:microphone"],
  "optionalPermissions": ["fs:read:images", "fs:read:audio"],
  "permissionReasons": {
    "fs:metadata": "List shared media metadata.",
    "device:camera": "Open the camera when you choose Scan.",
    "device:microphone": "Recognize speech when you start Dictation.",
    "fs:read:images": "Open a selected image.",
    "fs:read:audio": "Play a selected audio file."
  }
}
```

## Code

```js
const media = await window.novaOS.media.query({
  type: 'image',
  offset: 0,
  limit: 100
});

await window.novaOS.media.checkCamera();
await window.novaOS.media.checkMicrophone();

const stream = await window.novaOS.media.getUserMedia({
  video: true,
  audio: false
});
// Stop tracks when leaving the feature:
if (typeof stream.getTracks === 'function') {
  stream.getTracks().forEach((track) => track.stop());
}

const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Speech) {
  const recognition = new Speech();
  recognition.lang = 'en-US';
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onresult = (event) => {
    const result = event.results[event.resultIndex];
    const text = result[0].transcript;
    if (result.isFinal) {
      console.log('Final transcript:', text);
    } else {
      console.log('Interim transcript:', text);
    }
  };
  recognition.onerror = (event) => console.warn(event.error);
  recognition.onend = () => console.log('Recognition ended');
  recognition.start();
  // recognition.stop(); or recognition.abort();
} else {
  console.warn('Speech recognition is unavailable in this runtime.');
}
```

`media.query()` returns `{ files }` with no facade `success` field. It offsets a filtered shared-media index and caps `limit` at 500. `getUserMedia` requires at least one of `video` or `audio`; generic browser media prompts remain separate.

## What the user sees

A trusted app/device prompt may appear before camera or microphone use. Recognition displays no transcript UI by itself; the app owns the UI. A nested webview has a separate origin prompt and app-grant requirement.

## Failure modes

| Cause | Error |
|---|---|
| Missing device grant | `PERMISSION_DENIED` |
| No video/audio constraint | TypeError: `getUserMedia requires at least one of video/audio in constraints` |
| No camera/microphone device | Chromium `NotFoundError: Requested device not found` or native DOMException |
| Unsupported media query type | `INVALID_ARGS: type must be all, image, audio, or video` |
| Invalid recognition language | `LANGUAGE_UNSUPPORTED: Only English speech recognition is installed` |
| Recognition already active | `RESOURCE_LIMIT: Speech recognition is already in use` |
| Recognition denied/revoked | DOM-style `onerror.error` = `not-allowed` |
| No speech for 8 s / 60 s session | `onerror.error` = `no-speech`; session then ends |

---
