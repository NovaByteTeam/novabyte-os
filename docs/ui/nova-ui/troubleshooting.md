# 7. Troubleshooting

These are the messages the runtime reports when a library can't be
resolved, usually in the app's console or on its error page.

| Message | Cause | Fix |
|---|---|---|
| `Apps using third-party libraries must have a valid trusted package signature` | The app declares a third-party library in `uses` but isn't signed by a signer in the OS trust store. Apps that only use `os.*` libraries such as `os.nova-ui` don't need a signature. | Sign the package with a trusted key and reinstall. See [`build.md`](../../app/build.md). |
| `Apps using libraries must not have a revoked package signature` | The app's signature is on the revocation list. | Rebuild and re-sign with a different key. |
| `System library "os.nova-ui" is missing from the OS catalog` | The OS has no record of the library for this app. This also happens when an app was installed before its libraries were stored. | Reinstall the app so its libraries are resolved and stored. Check the id is spelled `os.nova-ui`. |
| `System library "os.nova-ui" API does not match the OS catalog` | The `api` in your manifest differs from the version the OS ships. | Declare `api: 1`. |
| `Invalid library references: ...` | The `uses` array failed validation, for example a system library that carries a hash or a third-party library that carries an `api`. | Fix the entry to match section 1. |
| `Library "<id>" has an invalid or untrusted signature` | The library package itself failed signature verification. | For a third-party library, rebuild and re-sign it with a trusted key. |
