# 37. Raw IPC catalog — networking, VPN, geolocation, camera, microphone, and speech

**Goal.** Show raw network, VPN, device, and speech channels.

**Permissions.** `net:external`, `net:internal`, `net:websocket`, `vpn:provider`, `device:geolocation`, `device:camera`, `device:microphone`. Speech synthesis needs no grant; speech recognition needs `device:microphone`.

```js
async function ipc(type, payload) {
  try {
    return await window.nova.ipc(type, payload);
  } catch (error) {
    console.warn(type, error.code, error.message);
  }
}

await ipc('nova:net:fetch', {
  url: 'https://example.com/api',
  method: 'GET',
  headers: {},
  body: null,
  bodyEncoding: 'utf8'
});

const socket = await ipc('nova:net:websocket', {
  url: 'wss://socket.example.com/feed',
  protocols: []
});
if (socket?.wsId) {
  await ipc('nova:net:ws:send', {
    wsId: socket.wsId,
    data: { op: 'subscribe', channel: 'prices' }
  });
  await ipc('nova:net:ws:close', {
    wsId: socket.wsId,
    code: 1000,
    reason: 'done'
  });
}

await ipc('nova:vpn:register', {
  config: `[Interface]
PrivateKey = <redacted>
Address = 10.0.0.2/32

[Peer]
PublicKey = <redacted>
Endpoint = vpn.example.com:51820
AllowedIPs = 0.0.0.0/0`
});
await ipc('nova:vpn:status', {});
await ipc('nova:vpn:remove', {});

await ipc('nova:device:geolocation', {
  options: { timeout: 10000, enableHighAccuracy: true, maximumAge: 60000 }
});
await ipc('nova:device:camera', {});
await ipc('nova:device:microphone', {});

await ipc('nova:speech:start', {
  sessionId: 'dictation-1',
  lang: 'en-US',
  continuous: false,
  interimResults: true
});
await ipc('nova:speech:stop', { sessionId: 'dictation-1', discard: false });

await ipc('nova:tts:voices', {});
await ipc('nova:tts:speak', {
  utteranceId: 'utterance-1',
  text: 'Hello',
  lang: 'en-US',
  voice: undefined,
  rate: 1,
  pitch: 1,
  volume: 1
});
await ipc('nova:tts:pause', { paused: true });
await ipc('nova:tts:pause', { paused: false });
await ipc('nova:tts:cancel', { utteranceId: 'utterance-1' });

// Raw channel inventory covered:
// nova:net:fetch, nova:net:websocket, nova:net:ws:send,
// nova:net:ws:close; nova:vpn:register,remove,status;
// nova:device:geolocation,camera,microphone;
// nova:speech:start,stop,nova:tts:voices,speak,pause,cancel.
// Pushed socket/speech/tts events:
// nova:net:ws:message,nova:net:ws:error,nova:net:ws:close;
// nova:speech:event,nova:tts:event.
```

Public HTTPS uses `net:external` and WSS; private/localhost/first-party destinations use `net:internal` plus `net:websocket` for sockets.

## Failure modes

| Channel | Typical errors |
|---|---|
| Fetch/WebSocket | `INVALID_ARGS`, `PERMISSION_DENIED`, `TIMEOUT`, `PAYLOAD_TOO_LARGE`, `NETWORK_ERROR`, `CONNECT_FAILED`, `RESOURCE_LIMIT` |
| VPN | `PERMISSION_DENIED`, `INVALID_ARGS`, `VPN_PROVIDER_ERROR`, `VPN_ENFORCEMENT_UNAVAILABLE` |
| Geolocation/device | `PERMISSION_DENIED`, `UNAVAILABLE`, `GEOLOCATION_ERROR`, `TIMEOUT` |
| Speech/TTS | `LANGUAGE_UNSUPPORTED`, `RESOURCE_LIMIT`, `UNAVAILABLE`, `INVALID_ARGS` |

---
