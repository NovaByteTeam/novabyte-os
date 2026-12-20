# 24. Admin console — audit, users, apps, and system settings

**Goal.** Build an administrative console behind the machine admin policy.

**Permissions.** `admin:audit`, `admin:users`, `admin:apps`, or `admin:system`, each also requiring the machine's **Admin Access** flag. In multi-user mode, account operations additionally require an administrator role session.

## Manifest

```json
{
  "permissions": ["admin:audit", "admin:users", "admin:apps", "admin:system"],
  "permissionReasons": {
    "admin:audit": "Read machine audit logs.",
    "admin:users": "Manage local accounts and sessions.",
    "admin:apps": "Review app permissions.",
    "admin:system": "Read and change machine security settings."
  }
}
```

## Code

```js
const admin = window.novaOS.admin;

try {
  const audit = await admin.auditQuery({
    limit: 50,
    offset: 0,
    action: 'login',
    success: true
  });

  const apps = await admin.appsList();
  const users = await admin.usersList();

  const settings = await admin.systemGet();
  // Show editable backend fields listed in the response.
  await admin.systemSet({ passwordMinLength: 12 });

  if (users.sessions?.length) {
    await admin.usersRevoke(users.sessions[0].id);
  }
} catch (error) {
  if (error.code === 'PERMISSION_DENIED') {
    showAdminGate('Enable Admin Access and sign in as an administrator.');
  }
}
```

The facade filter object is sent as the raw top-level payload; unknown filter keys are ignored and backend validation applies. Raw account/policy actions are available through `nova:admin:users`, but the legacy `usersList`/`usersRevoke` facades cover ordinary session lists and revocation.

## What the user sees

A standard prompt may appear for each admin permission. The app itself should then show a clear Admin Access/admin-session gate instead of silently retrying server calls.

## Failure modes

| Cause | Error |
|---|---|
| Machine Admin Access is off | `PERMISSION_DENIED: This machine is not in admin mode — enable it in Settings first` |
| Missing admin permission | matching `PERMISSION_DENIED: admin:* permission required` |
| No administrator account session | `PERMISSION_DENIED: An administrator account is required for account management` |
| Missing revoke session id | `INVALID_ARGS: sessionId is required for action "revoke"` |
| Missing system settings object | `INVALID_ARGS: settings object is required for action "set"` |
| Unknown session | `NOT_FOUND: Session not found` |

---
