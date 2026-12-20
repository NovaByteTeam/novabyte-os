# 18. Dev workflow — build, install, inspect

Build the project as a `.novaapp` using [`build.md`](../build.md). Install that
package through App Manager, launch it, and check the app console for errors.
For trust and release guidance, see [`build.md`](../build.md). For
troubleshooting, see [`guide.md`](../guide.md) §11.

If a feature fails, check the relevant permission and manifest opt-in, verify
the method and argument shapes in [`api-reference.md`](../../reference/index.md), and
handle the returned error in the app. Test granted, denied, and revoked
permission states before distributing the package.
