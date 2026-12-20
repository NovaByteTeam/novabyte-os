# Startup ordering — register queued-event handlers first

Alarms, inbound shares, and push messages can be queued while the app is
closed. The host flushes queued events immediately after the `nova:ready`
response, so install listeners synchronously before awaiting unrelated setup:

```js
const stopAlarm = window.novaOS.alarms.onAlarm(handleAlarm);
const stopShare = window.novaOS.share.onInbound(handleShare);
const stopPush = window.novaOS.push.onMessage(handlePush);

function handleAlarm(event) { console.log('alarm', event.name); }
function handleShare(share) { console.log('share', share.sourceAppId); }
function handlePush(message) { console.log('push', message.id); }
async function loadAppState(info) { console.log('starting', info.appId); }

async function start() {
  const info = await window.novaOS.ready.get();
  await loadAppState(info);
}

void start();
```

Likewise, await `nova.ipc.provide(endpoint, handler)` before advertising the
provider as ready to other apps. A caller made before the provider registers
is not held for later delivery.
