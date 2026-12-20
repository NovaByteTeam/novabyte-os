# admin (4)

All four `admin:*` permissions share one extra gate layer: the grant itself requires an **admin-role session** when multi-user is on, and server-mediated `/api` calls additionally need the machine **Admin Access** flag in Settings → Privacy. This is checked against the explicit machine flag on every request; an admin-role session or an app grant alone does not enable it. Some operations also require administrator eligibility. On single-user machines the client-side session check passes for everyone, so the grant and server flag are the effective gates.

## `admin:apps` — Risk: high — Category: admin
- **User-visible label:** "Manage apps (admin)"
- **What it unlocks:** `nova:admin:apps` — facades `nova.admin.appsList` / `novaOS.admin.appsList`.
- **Extra gates:** admin session + Admin Access flag (see above).
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const managed = await nova.admin.appsList();
  ```
- **What the user sees:** standard dialog — "Manage apps (admin)" · reason · Risk · HIGH · admin.
- **On denial:** app runs; `nova:admin:apps` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** vs `system:apps` — `admin:apps` is the administrative surface (admin-session gated), `system:apps` the per-user manager; don't request both unless you build an admin console.

## `admin:users` — Risk: critical — Category: admin
- **User-visible label:** "Manage users"
- **What it unlocks:** `nova:admin:users` with actions `list` and `revoke` (session revocation) — facades `nova.admin.usersList` / `nova.admin.usersRevoke(sessionId)` and the `novaOS.admin` mirrors.
- **Extra gates:** admin session + Admin Access flag.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const users = await nova.admin.usersList();
  await nova.admin.usersRevoke('sess_123');
  ```
- **What the user sees:** standard dialog — "Manage users" · reason · Risk · CRITICAL · admin.
- **On denial:** app runs; `nova:admin:users` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** the most destructive admin grant; request only for user-management tooling.

## `admin:system` — Risk: critical — Category: admin
- **User-visible label:** "System administration"
- **What it unlocks:** `nova:admin:system` with actions `get` and `set` — facades `nova.admin.systemGet` / `nova.admin.systemSet(settings)` and the `novaOS.admin` mirrors.
- **Extra gates:** admin session + Admin Access flag.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const state = await nova.admin.systemGet();
  await nova.admin.systemSet({ maintenance: true });
  ```
- **What the user sees:** standard dialog — "System administration" · reason · Risk · CRITICAL · admin.
- **On denial:** app runs; `nova:admin:system` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** see `admin:apps`; system-wide administration is the broadest of the four.

## `admin:audit` — Risk: high — Category: admin
- **User-visible label:** "Audit logs"
- **What it unlocks:** `nova:admin:audit` — facade `nova.admin.auditQuery(filters)` / `novaOS.admin.auditQuery(filters)`.
- **Extra gates:** admin session + Admin Access flag.
- **How to request:** manifest and/or runtime.
- **Working example:**
  ```js
  const entries = await nova.admin.auditQuery({ limit: 50 });
  ```
- **What the user sees:** standard dialog — "Audit logs" · reason · Risk · HIGH · admin.
- **On denial:** app runs; `nova:admin:audit` rejects with `PERMISSION_DENIED`.
- **Limits tied to this permission:** none documented on the channel.
- **Overlap guidance:** read-only observation; the least destructive admin grant.
