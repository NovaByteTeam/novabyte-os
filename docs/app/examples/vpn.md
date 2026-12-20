# 25. VPN provider — register a constrained WireGuard profile

**Goal.** Register a restricted WireGuard provider that the user activates in Settings.

**Permissions.** `vpn:provider` (Critical). The app only registers a profile; activation remains user-controlled.

## Manifest

```json
{
  "permissions": ["vpn:provider"],
  "permissionReasons": {
    "vpn:provider": "Register a VPN profile only when you choose to add it."
  }
}
```

## Code

```js
const vpn = window.novaOS.vpn;
const profile = `# WireGuard profile text from an approved provider
[Interface]
PrivateKey = <redacted>
Address = 10.0.0.2/32

[Peer]
PublicKey = <redacted>
Endpoint = vpn.example.com:51820
AllowedIPs = 0.0.0.0/0
`;

const status = await vpn.getStatus();
if (!status.registered) {
  await vpn.registerProvider(profile);
}
// User activates it in Settings -> VPN.
const active = await vpn.getStatus();
console.log(active);
await vpn.removeProvider();
```

The raw `config` is expected to be a WireGuard profile string serialized as JSON; the host rejects profiles larger than 16 KiB and only installed sandboxed NovaApps may act as providers.

## What the user sees

The app can show whether a profile is registered and active. Settings → VPN is the activation surface. Removing the provider disconnects it.

## Failure modes

| Cause | Error |
|---|---|
| Missing grant | `PERMISSION_DENIED: vpn:provider permission required` |
| Invalid config | `INVALID_ARGS: config must be a WireGuard profile string` |
| Config > 16 KiB | `VPN_PROVIDER_ERROR: Provide a WireGuard configuration under 16 KiB.` |
| VPN boundary unavailable | `VPN_ENFORCEMENT_UNAVAILABLE: Could not enforce the VPN network boundary for this app` |
| Provider service failure | `VPN_PROVIDER_ERROR` |

---
