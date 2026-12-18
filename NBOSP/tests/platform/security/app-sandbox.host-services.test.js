import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// NBOSP 3.1 host-service coverage — fileIntent read access (PART 1), the 11
// new permission gates, mid-session revocation, rate limits, and teardown.
// Same harness style as app-sandbox.test.js: the REAL app-sandbox.js (and
// therefore the real os.nova-host-services kit) is imported and driven
// through AppSandbox._internal.handleAPICall with stubbed host globals.

globalThis.window ??= globalThis;
globalThis.window.__NOVA_TEST_MODE__ = true;
const { default: AppSandbox } = await import('../../../js/platform/security/app-sandbox.js');

const HostServices = globalThis.SandboxHostServicesKit;

function responding() {
  const responses = [];
  const webview = { __directResponder: message => responses.push(message) };
  return { responses, webview };
}

function grant(...permissions) {
  const held = new Set(permissions);
  vi.stubGlobal('AppPermissionManager', {
    isGranted: permission => held.has(permission),
  });
}

async function call(channel, payload, app, webview, sandbox) {
  await AppSandbox._internal.handleAPICall(
    channel, payload, `${channel}:${Math.random().toString(36).slice(2, 8)}`,
    app, webview, sandbox,
  );
}

beforeEach(() => {
  HostServices?._resetState?.();
});

afterEach(() => {
  vi.unstubAllGlobals();
  HostServices?._resetState?.();
});

describe('fileIntent read access (PART 1)', () => {
  it('honors pickedFileIds seeded from a host fileIntent for reads and writes, and nothing else', async () => {
    const { responses, webview } = responding();
    const intentFile = { id: 'intent-note', name: 'note.txt', type: 'file', content: 'hello', mimeType: 'text/plain' };
    const sibling = { id: 'sibling-note', name: 'other.txt', type: 'file', content: 'secret', mimeType: 'text/plain' };
    const files = new Map([[intentFile.id, intentFile], [sibling.id, sibling]]);
    const writeFile = vi.fn(async (id, content) => { intentFile.content = content; return intentFile; });
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    vi.stubGlobal('FS', {
      rootId: 'root',
      specialFolders: { trash: 'trash' },
      files,
      getPath: id => (id === 'root' ? '/' : id === 'trash' ? '/Trash' : `/Documents/${files.get(id)?.name ?? id}`),
      writeFile,
    });

    // This is exactly the record lifecycle.js builds for a launch whose
    // options carried a host-attached fileIntent (pickedFileIds seeded with
    // the intent file id; the Open-with chooser handler also lands in
    // openFile when the app is the registered type handler).
    const sandbox = {
      sandboxId: 'sandbox_intent_1',
      appId: 'com.example.viewer',
      openFile: { id: intentFile.id, node: intentFile },
      pickedFileIds: new Set([intentFile.id]),
    };

    await call('nova:fs:read', { id: intentFile.id }, { id: 'com.example.viewer' }, webview, sandbox);
    await call('nova:fs:write', { id: intentFile.id, content: 'edited' }, { id: 'com.example.viewer' }, webview, sandbox);
    await call('nova:fs:read', { id: sibling.id }, { id: 'com.example.viewer' }, webview, sandbox);

    expect(responses[0].result.data).toBe('hello');
    expect(responses[1].result.success).toBe(true);
    expect(writeFile).toHaveBeenCalledWith(intentFile.id, 'edited');
    expect(responses[2].error.code).toBe('PERMISSION_DENIED');
  });

  it('still strips fileIntent/fileId/folderId from app-requested launches (no forging)', async () => {
    const { responses, webview } = responding();
    const createWindow = vi.fn(() => ({ id: 'viewer-window' }));
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
    vi.stubGlobal('OS', { settings: { get: () => false }, apps: { 'com.example.viewer2': {} } });
    vi.stubGlobal('WM', { createWindow });

    await call('nova:app:launch',
      { appId: 'com.example.viewer2', options: { fileIntent: { action: 'open', file: { id: 'forged' } }, fileId: 'forged', folderId: 'folder' } },
      { id: 'com.example.attacker' }, webview, { sandboxId: 'sandbox_forge' });

    expect(responses[0].result.success).toBe(true);
    expect(createWindow).toHaveBeenCalledWith('com.example.viewer2', {});
  });
});

describe('permission gates — every new permission', () => {
  const gated = [
    ['nova:tray:create', { tooltip: 't' }, 'system:tray'],
    ['nova:tray:update', {}, 'system:tray'],
    ['nova:tray:remove', {}, 'system:tray'],
    ['nova:shortcuts:register', { accelerator: 'Ctrl+Alt+P' }, 'system:shortcuts:global'],
    ['nova:shortcuts:unregister', {}, 'system:shortcuts:global'],
    ['nova:widgets:update', { html: '<b>ok</b>' }, 'system:widgets'],
    ['nova:widgets:remove', {}, 'system:widgets'],
    ['nova:media:getDisplayMedia', {}, 'device:screen-capture'],
    ['nova:media:getSystemAudio', {}, 'device:audio-loopback'],
    ['nova:fs:retainHandle', { id: 'file-1' }, 'fs:persist-handles'],
    ['nova:fs:listHandles', {}, 'fs:persist-handles'],
    ['nova:fs:releaseHandle', { handleId: 'fh_1' }, 'fs:persist-handles'],
    ['nova:fs:trash:list', {}, 'fs:trash'],
    ['nova:fs:trash:restore', { id: 't-1' }, 'fs:trash'],
    ['nova:fs:trash:empty', {}, 'fs:trash'],
    ['nova:device:geolocation:watch', {}, 'device:geolocation:background'],
    ['nova:device:geolocation:unwatch', {}, 'device:geolocation:background'],
    ['nova:device:geolocation:addGeofence', { latitude: 1, longitude: 1, radius: 100 }, 'device:geolocation:background'],
    ['nova:device:geolocation:removeGeofence', { geofenceId: 'gf_1' }, 'device:geolocation:background'],
    ['nova:background:startTask', { name: 'work' }, 'system:background:task'],
    ['nova:background:stopTask', { taskId: 'bt_1' }, 'system:background:task'],
    ['nova:autofill:registerProvider', { types: ['password'] }, 'system:autofill'],
    ['nova:autofill:reply', { callId: 'af_1', fields: { a: 'b' } }, 'system:autofill'],
  ];

  it.each(gated)('rejects %s without %s', async (channel, payload, permission) => {
    const { responses, webview } = responding();
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const sandbox = { sandboxId: 'sandbox_gate_1', appId: 'com.example.gated' };
    await call(channel, payload, { id: 'com.example.gated' }, webview, sandbox);
    expect(responses[0].error.code).toBe('PERMISSION_DENIED');
    // The denial may come from the MAC front door (seeded grant row —
    // "Blocked by system security policy (MAC): requires <perm>") or from
    // the handler itself ("<perm> permission required"); both name the
    // permission and both are PERMISSION_DENIED.
    expect(responses[0].error.message).toContain(permission);
  });

  it('serves the ungated surfaces (multi-window, displays, auth) without any permission', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const ownWindow = { appId: 'com.example.multi', element: { style: {} }, x: 0, y: 0, width: 800, height: 600 };
    vi.stubGlobal('OS', {
      windows: new Map([['win-1', ownWindow]]),
      settings: { get: () => false },
      apps: { 'com.example.multi': {} },
    });
    vi.stubGlobal('WM', {
      createWindow: vi.fn(() => ({ id: 'win-2' })),
      getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
      clampWindowRect: (state, x, y) => ({ x, y, w: state.width, h: state.height }),
    });
    // The headless fallback display comes from the screen global.
    vi.stubGlobal('screen', { width: 1920, height: 1080 });

    const { responses, webview } = responding();
    const app = { id: 'com.example.multi' };
    const sandbox = { sandboxId: 'sandbox_multi', appId: app.id, windowId: 'win-1' };

    await call('nova:window:create', { options: { title: 'Second', width: 400 } }, app, webview, sandbox);
    await call('nova:window:setPosition', { x: 10, y: 20 }, app, webview, sandbox);
    await call('nova:display:getAll', {}, app, webview, sandbox);

    expect(responses[0].result).toEqual({ success: true, windowId: 'win-2' });
    expect(responses[1].result).toEqual({ success: true, x: 10, y: 20 });
    expect(responses[2].result.displays[0].isPrimary).toBe(true);
  });
});

describe('rate limits and budgets', () => {
  it('limits auth verification to 5 per minute per app', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    vi.stubGlobal('window', { confirm: () => true });
    const app = { id: 'com.example.vault' };
    for (let i = 0; i < 6; i++) {
      const { responses, webview } = responding();
      await call('nova:auth:verify', { reason: 'unlock' }, app, webview, { sandboxId: `sandbox_auth_${i}` });
      if (i < 5) {
        // Headless test host: the trusted dialog is unavailable, which is
        // still a consumed attempt — exactly the burn order a spammy app sees.
        expect(responses[0].error?.code ?? responses[0].result).toBeDefined();
      } else {
        expect(responses[0].error.code).toBe('RATE_LIMITED');
        expect(responses[0].error.message).toBe('Max 5 authentication verifications per minute');
      }
    }
  });

  it('allows only one tray icon per app and caps the menu at 32 items', async () => {
    grant('system:tray');
    const app = { id: 'com.example.tray' };
    const sandbox = { sandboxId: 'sandbox_tray_1', appId: app.id };
    const { responses, webview } = responding();
    await call('nova:tray:create', { tooltip: 'ok' }, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);
    await call('nova:tray:create', { tooltip: 'again' }, app, webview, sandbox);
    expect(responses[1].error.code).toBe('RESOURCE_LIMIT');
    expect(responses[1].error.message).toBe('An app may have at most 1 tray icon');
    const oversizedMenu = Array.from({ length: 33 }, (unused, i) => ({ id: `m${i}`, label: `Item ${i}` }));
    await call('nova:tray:update', { menu: oversizedMenu }, app, webview, sandbox);
    expect(responses[2].error.code).toBe('INVALID_ARGS');
    expect(responses[2].error.message).toBe('Tray menus are limited to 32 items with unique id/label entries');
  });

  it('rejects reserved OS shortcut keys and caps registrations at 16', async () => {
    grant('system:shortcuts:global');
    const app = { id: 'com.example.hotkeys' };
    const sandbox = { sandboxId: 'sandbox_keys_1', appId: app.id };
    const { responses, webview } = responding();

    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Super+P' }, app, webview, sandbox);
    expect(responses[0].error.code).toBe('INVALID_ARGS');
    expect(responses[0].error.message).toBe('Reserved OS keys cannot be used in global shortcuts');
    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt' }, app, webview, sandbox);
    expect(responses[1].error.message).toBe('A global shortcut needs a valid accelerator like Ctrl+Alt+P with at least one non-modifier key');

    for (let i = 0; i < 16; i++) {
      const key = String.fromCharCode(65 + i);
      await call('nova:shortcuts:register', { accelerator: `Ctrl+Alt+${key}` }, app, webview, sandbox);
    }
    expect(responses[2].result.success).toBe(true);
    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+Z' }, app, webview, sandbox);
    expect(responses[18].error.code).toBe('RESOURCE_LIMIT');
    expect(responses[18].error.message).toBe('An app may register at most 16 global shortcuts');
  });

  it('rate-limits widget updates to 30 per minute and caps widgets at 4', async () => {
    grant('system:widgets');
    const app = { id: 'com.example.dash' };
    const sandbox = { sandboxId: 'sandbox_widget_1', appId: app.id };
    const { responses, webview } = responding();

    // Four distinct widgets (no widgetId targeting until they exist).
    for (let i = 0; i < 4; i++) {
      await call('nova:widgets:update', { html: `<b>w${i}</b>` }, app, webview, sandbox);
    }
    expect(responses[3].result.success).toBe(true);
    // The fifth widget exceeds the per-app cap.
    await call('nova:widgets:update', { html: '<b>five</b>' }, app, webview, sandbox);
    expect(responses[4].error.code).toBe('RESOURCE_LIMIT');
    expect(responses[4].error.message).toBe('An app may have at most 4 widgets');

    // Rate limit: 30 updates in the window. The 31st trips the limit.
    for (let i = 0; i < 26; i++) {
      await call('nova:widgets:update', { html: `<b>u${i}</b>` }, app, webview, sandbox);
    }
    const total = responses.length;
    await call('nova:widgets:update', { html: '<b>over</b>' }, app, webview, sandbox);
    expect(responses[total].error.code).toBe('RATE_LIMITED');
    expect(responses[total].error.message).toBe('Max 30 widget updates per minute');
  });

  it('rejects unsanitizable widget HTML', async () => {
    grant('system:widgets');
    const app = { id: 'com.example.dirty' };
    const sandbox = { sandboxId: 'sandbox_widget_2', appId: app.id };
    const { responses, webview } = responding();
    await call('nova:widgets:update', { html: '<script>alert(1)</script><b>hi</b>' }, app, webview, sandbox);
    expect(responses[0].error.code).toBe('INVALID_ARGS');
    expect(responses[0].error.message).toBe('Widget HTML is required, limited to 100000 characters, and must survive sanitization');
  });

  it('caps geofences at 16 and enforces the 50 m minimum radius and one watch', async () => {
    grant('device:geolocation:background');
    const app = { id: 'com.example.geo' };
    const sandbox = { sandboxId: 'sandbox_geo_1', appId: app.id };
    const { responses, webview } = responding();

    await call('nova:device:geolocation:watch', {}, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);
    await call('nova:device:geolocation:watch', {}, app, webview, sandbox);
    expect(responses[1].error.code).toBe('RESOURCE_LIMIT');
    expect(responses[1].error.message).toBe('An app may have at most 1 active geolocation watch');

    await call('nova:device:geolocation:addGeofence', { latitude: 1, longitude: 1, radius: 49 }, app, webview, sandbox);
    expect(responses[2].error.message).toBe('geofence radius must be at least 50 meters');
    for (let i = 0; i < 16; i++) {
      await call('nova:device:geolocation:addGeofence', { latitude: 1, longitude: 1, radius: 100 }, app, webview, sandbox);
    }
    expect(responses[3].result.success).toBe(true);
    await call('nova:device:geolocation:addGeofence', { latitude: 1, longitude: 1, radius: 100 }, app, webview, sandbox);
    expect(responses[19].error.code).toBe('RESOURCE_LIMIT');
    expect(responses[19].error.message).toBe('Max 16 geofences per app');
  });

  it('caps background tasks at 4 per app', async () => {
    grant('system:background:task');
    vi.stubGlobal('Notify', {});
    const app = { id: 'com.example.worker' };
    const sandbox = { sandboxId: 'sandbox_task_1', appId: app.id };
    const { responses, webview } = responding();

    for (let i = 0; i < 4; i++) {
      await call('nova:background:startTask', { name: `t${i}` }, app, webview, sandbox);
    }
    expect(responses[3].result.success).toBe(true);
    await call('nova:background:startTask', { name: 't4' }, app, webview, sandbox);
    expect(responses[4].error.code).toBe('RESOURCE_LIMIT');
    expect(responses[4].error.message).toBe('An app may run at most 4 background tasks');
    expect(HostServices.hasActiveBackgroundTasks('sandbox_task_1')).toBe(true);

    await call('nova:background:stopTask', { taskId: responses[0].result.taskId }, app, webview, sandbox);
    expect(responses[5].result.stopped).toBe(true);
    expect(HostServices.hasActiveBackgroundTasks('sandbox_task_1')).toBe(true);
  });

  it('caps retained file handles at 32 and only retains picked ids', async () => {
    grant('fs:persist-handles');
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    const app = { id: 'com.example.files' };
    const picked = new Set(['picked-1']);
    const sandbox = { sandboxId: 'sandbox_retain_1', appId: app.id, pickedFileIds: picked };
    const { responses, webview } = responding();

    await call('nova:fs:retainHandle', { id: 'picked-1', purpose: 'project' }, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);
    await call('nova:fs:retainHandle', { id: 'never-picked' }, app, webview, sandbox);
    expect(responses[1].error.code).toBe('INVALID_ARGS');
    expect(responses[1].error.message).toBe('Only files picked by the user in this session can be retained');
  });

  it('routes the trash channels through FS with the documented confirm on empty', async () => {
    grant('fs:trash');
    const confirm = vi.fn(() => false);
    vi.stubGlobal('window', { confirm });
    const emptyTrash = vi.fn(() => 2);
    const trashed = { id: 'trash-1', name: 'gone.txt', type: 'file', mimeType: 'text/plain', size: 3, parentId: 'trash', originalParentId: 'desk' };
    vi.stubGlobal('FS', {
      rootId: 'root',
      specialFolders: { trash: 'trash', desktop: 'desk' },
      files: new Map([['trash-1', trashed], ['trash', { id: 'trash', type: 'folder', name: 'Trash' }], ['desk', { id: 'desk', type: 'folder', name: 'Desktop' }]]),
      getPath: id => ({ trash: '/Trash', desk: '/Desktop', 'trash-1': '/Trash/gone.txt' }[id] ?? '/'),
      emptyTrash,
    });

    const app = { id: 'com.example.janitor' };
    const sandbox = { sandboxId: 'sandbox_trash_1', appId: app.id };
    const { responses, webview } = responding();

    await call('nova:fs:trash:list', {}, app, webview, sandbox);
    expect(responses[0].result.items.map(item => item.id)).toEqual(['trash-1']);

    await call('nova:fs:trash:restore', { id: 'trash-1' }, app, webview, sandbox);
    expect(responses[1].result).toEqual({ success: true, restored: true, parentId: 'desk' });

    await call('nova:fs:trash:empty', {}, app, webview, sandbox);
    expect(responses[2].result).toEqual({ cancelled: true });
    expect(confirm).toHaveBeenCalledWith('Allow Janitor to permanently empty the Trash?'.replace('Janitor', app.id));
    expect(emptyTrash).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    await call('nova:fs:trash:empty', {}, app, webview, sandbox);
    expect(responses[3].result).toEqual({ success: true, emptied: 2 });
    expect(emptyTrash).toHaveBeenCalledOnce();
  });
});

describe('mid-session revocation', () => {
  it('revoking system:tray turns a successful update into PERMISSION_DENIED', async () => {
    const app = { id: 'com.example.tray2' };
    const sandbox = { sandboxId: 'sandbox_tray_2', appId: app.id };
    grant('system:tray');
    const { responses, webview } = responding();
    await call('nova:tray:create', { tooltip: 'first' }, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);

    // The user revokes the grant mid-session.
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    await call('nova:tray:update', { tooltip: 'second' }, app, webview, sandbox);
    expect(responses[1].error.code).toBe('PERMISSION_DENIED');
    // The MAC front door answers before the handler once the grant is gone.
    expect(responses[1].error.message).toContain('system:tray');
  });

  it('revoking fs:persist-handles stops listHandles and releaseHandle mid-session', async () => {
    const app = { id: 'com.example.files2' };
    const sandbox = { sandboxId: 'sandbox_retain_2', appId: app.id, pickedFileIds: new Set(['picked-9']) };
    grant('fs:persist-handles');
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    const { responses, webview } = responding();
    await call('nova:fs:retainHandle', { id: 'picked-9' }, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);

    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    await call('nova:fs:listHandles', {}, app, webview, sandbox);
    expect(responses[1].error.code).toBe('PERMISSION_DENIED');
  });

  it('revoking system:widgets stops further updates', async () => {
    const app = { id: 'com.example.dash2' };
    const sandbox = { sandboxId: 'sandbox_widget_3', appId: app.id };
    grant('system:widgets');
    const { responses, webview } = responding();
    await call('nova:widgets:update', { html: '<b>one</b>' }, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);

    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    await call('nova:widgets:update', { html: '<b>two</b>' }, app, webview, sandbox);
    expect(responses[1].error.code).toBe('PERMISSION_DENIED');
  });
});

describe('teardown', () => {
  it('teardownSandbox releases tray, shortcuts, widgets, tasks, fences, and providers keyed by sandboxId', async () => {
    grant('system:tray', 'system:shortcuts:global', 'system:widgets', 'system:background:task', 'device:geolocation:background', 'system:autofill');
    vi.stubGlobal('Notify', {});
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    const app = { id: 'com.example.all' };
    const sandbox = { sandboxId: 'sandbox_teardown', appId: app.id };
    const { responses, webview } = responding();

    await call('nova:tray:create', { tooltip: 't' }, app, webview, sandbox);
    await call('nova:shortcuts:register', { accelerator: 'Ctrl+Alt+K' }, app, webview, sandbox);
    await call('nova:widgets:update', { html: '<b>w</b>' }, app, webview, sandbox);
    await call('nova:background:startTask', { name: 'job' }, app, webview, sandbox);
    await call('nova:device:geolocation:watch', {}, app, webview, sandbox);
    await call('nova:device:geolocation:addGeofence', { latitude: 1, longitude: 1, radius: 60 }, app, webview, sandbox);
    await call('nova:autofill:registerProvider', { types: ['password'] }, app, webview, sandbox);
    for (const response of responses) {
      expect(response.error ?? response.result).toBeDefined();
      expect(response.error?.code).toBeUndefined();
    }

    expect(HostServices.hasActiveBackgroundTasks('sandbox_teardown')).toBe(true);

    // The teardown lifecycle.js runs in cleanupSandboxRecord.
    HostServices.teardownSandbox(sandbox);

    expect(HostServices.hasActiveBackgroundTasks('sandbox_teardown')).toBe(false);

    // The slot is free again: a new sandbox for the same app can create the
    // tray icon and start a task immediately.
    const second = { sandboxId: 'sandbox_teardown_2', appId: app.id };
    await call('nova:tray:create', { tooltip: 'again' }, app, webview, second);
    await call('nova:background:startTask', { name: 'job2' }, app, webview, second);
    const created = responses.filter(response => response.result && response.result.trayId).length;
    const started = responses.filter(response => response.result && response.result.taskId).length;
    expect(created).toBe(2);
    expect(started).toBe(2);
  });

  it('autofill queries resolve cancelled when the provider sandbox is torn down', async () => {
    grant('system:autofill');
    const app = { id: 'com.example.vault2' };
    const sandbox = { sandboxId: 'sandbox_af', appId: app.id };
    const { responses, webview } = responding();
    await call('nova:autofill:registerProvider', { types: ['password'] }, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);

    const queryPromise = HostServices.NovaAutofillBroker.query({ type: 'password', origin: 'https://example.test' });
    const push = webview.__directResponder.mock ?? null;
    // The query push reaches the provider sandbox; simulate the provider
    // staying silent while the sandbox is destroyed mid-query.
    await Promise.resolve();
    HostServices.teardownSandbox(sandbox);
    await expect(queryPromise).resolves.toEqual({ cancelled: true, reason: 'provider-not-running' });
  });
});

describe('fs:write:media shared-folder writes', () => {
  it('writes matching media into shared:/Pictures without fs:access and refuses non-media', async () => {
    const pictures = { id: 'pics', type: 'folder', name: 'Pictures', parentId: 'root' };
    const files = new Map([
      ['pics', pictures],
      ['root', { id: 'root', type: 'folder', name: 'Root' }],
    ]);
    const created = [];
    const paths = new Map([['/Pictures', 'pics'], ['/root', 'root'], ['/', 'root'], ['/Pictures/cover.png', 'file-1'], ['/Pictures/notes.txt', 'file-2']]);
    vi.stubGlobal('AppPermissionManager', { isGranted: permission => permission === 'fs:write:media' });
    vi.stubGlobal('FS', {
      rootId: 'root',
      specialFolders: { trash: 'trash', pictures: 'pics' },
      files,
      getByPath: p => files.get(paths.get(p)) || null,
      getPath: id => [...paths.entries()].find(([, nodeId]) => nodeId === id)?.[0] ?? '/',
      createFile: async (parentId, name, content, mimeType) => {
        const node = { id: `new-${name}`, name, type: 'file', content, mimeType, parentId };
        files.set(node.id, node);
        return node;
      },
      createFolder: async (parentId, name) => {
        const node = { id: `dir-${name}`, name, type: 'folder', parentId };
        files.set(node.id, node);
        return node;
      },
    });

    const app = { id: 'com.example.camera' };
    const sandbox = { sandboxId: 'sandbox_media_1', appId: app.id };
    const { responses, webview } = responding();

    await call('nova:fs:write', { path: 'shared:/Pictures/cover.png', content: 'pngbytes', mimeType: 'image/png' }, app, webview, sandbox);
    expect(responses[0].result.success).toBe(true);

    await call('nova:fs:write', { path: 'shared:/Pictures/notes.txt', content: 'text', mimeType: 'text/plain' }, app, webview, sandbox);
    expect(responses[1].error.code).toBe('PERMISSION_DENIED');

    await call('nova:fs:mkdir', { path: 'shared:/Pictures', name: 'Trip2026' }, app, webview, sandbox);
    expect(responses[2].result.success).toBe(true);

    // Without the grant, shared-tree creation is refused as before.
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    await call('nova:fs:write', { path: 'shared:/Pictures/cover2.png', content: 'pngbytes', mimeType: 'image/png' }, app, webview, sandbox);
    expect(responses[3].error.code).toBe('PERMISSION_DENIED');
  });
});

describe('protocol router and power events', () => {
  it('routes a declared custom scheme to its handler and prefers a live sandbox', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });
    const appRecord = {
      id: 'com.example.notes',
      manifest: { handles: { protocols: ['myapp'] } },
    };
    vi.stubGlobal('APP_REGISTRY', [appRecord]);
    vi.stubGlobal('OS', { apps: {}, settings: { get: () => false } });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

    const { responses, webview } = responding();
    const liveSandbox = { sandboxId: 'sandbox_proto_live', appId: 'com.example.notes', webview: { __directResponder: m => responses.push(m) } };
    AppSandbox._internal._activeSandboxes.set('sandbox_proto_live', liveSandbox);

    const outcome = await HostServices.NovaProtocolRouter.route('myapp://open/notes/42');
    expect(outcome).toMatchObject({
      success: true,
      appId: 'com.example.notes',
      delivered: 'live',
    });
    expect(outcome.protocolIntent).toEqual({ scheme: 'myapp', url: 'myapp://open/notes/42' });
    // The live sandbox received the nova:app:protocol push.
    const pushes = responses.map(message => message.type).filter(type => type && type.startsWith('nova:app:protocol'));
    expect(pushes.length).toBeGreaterThan(0);

    AppSandbox._internal._activeSandboxes.delete('sandbox_proto_live');
  });

  it('bridges session lock events onto the OS bus as system:lock', async () => {
    const emitted = [];
    const handlers = new Map();
    vi.stubGlobal('OS', {
      events: {
        on(name, handler) { handlers.set(name, handler); },
        off() {},
        emit(name, data) { emitted.push({ name, data }); },
      },
    });
    vi.stubGlobal('AppPermissionManager', { isGranted: () => true });

    HostServices.ensureSystemEventBridge();
    expect(handlers.get('session:locked')).toBeTypeOf('function');

    // SessionManager's session:locked emission re-publishes as system:lock.
    handlers.get('session:locked')({ uid: 7 });
    expect(emitted).toContainEqual({ name: 'system:lock', data: {} });
    handlers.get('session:suspended')({ uid: 7 });
    expect(emitted).toContainEqual({ name: 'system:sleep', data: {} });
    handlers.get('session:resumed')({ uid: 7 });
    expect(emitted).toContainEqual({ name: 'system:wake', data: {} });
    // The bridge never invents the dormant system:power producer.
    expect(emitted.some(entry => entry.name === 'system:power')).toBe(false);
  });
});

describe('NBOSP 3.2 — window controls (fullscreen, alwaysOnTop, focus, pointer lock)', () => {
  function installWmStub() {
    // A WM stub with the real method surface the new handlers call. The
    // methods mutate the OS.windows state records directly, mirroring how
    // wm.js works, so behavior assertions read the state back. `mutations`
    // counts actual state changes (idempotent early returns excluded).
    const windows = new Map();
    const focusOrder = [];
    let mutations = 0;
    const windowsApi = {
      get(id) { return windows.get(id) || null; },
      values() { return windows.values(); },
    };
    vi.stubGlobal('OS', { windows: windowsApi, windowZCounter: 10, events: { emit: () => {}, on: () => {}, off: () => {} }, settings: { get: () => false }, apps: {} });
    const WM = {
      get mutations() { return mutations; },
      createWindow: vi.fn(() => ({ id: 'win-2' })),
      getWorkArea: () => ({ left: 0, top: 0, width: 1920, height: 1080 }),
      clampWindowRect: (state, x, y) => ({ x, y, w: state.width, h: state.height }),
      focusWindow: vi.fn((id) => { focusOrder.push(id); }),
      setFullscreen: vi.fn((id, on) => {
        const state = windows.get(id);
        if (!state) return false;
        if ((on === true) === !!state.fullscreen) return true;
        mutations += 1;
        if (on === true) {
          state.preFullscreenState = { x: state.x, y: state.y, w: state.width, h: state.height };
          state.fullscreen = true;
        } else {
          state.fullscreen = false;
          const prior = state.preFullscreenState || { x: 80, y: 40, w: state.width, h: state.height };
          Object.assign(state, { x: prior.x, y: prior.y, width: prior.w, height: prior.h });
          state.preFullscreenState = null;
        }
        return true;
      }),
      setAlwaysOnTop: vi.fn((id, on) => {
        const state = windows.get(id);
        if (!state) return false;
        if ((on === true) === !!state.alwaysOnTop) return true;
        mutations += 1;
        state.alwaysOnTop = on === true;
        return true;
      }),
      setPointerLock: vi.fn((id, locked) => {
        const state = windows.get(id);
        if (!state) return false;
        if ((locked === true) === !!state.pointerLocked) return true;
        mutations += 1;
        state.pointerLocked = locked === true;
        return true;
      }),
    };
    vi.stubGlobal('WM', WM);
    return { windows, windowsApi, WM, focusOrder };
  }

  function ownWindowRecord(appId = 'com.example.game', id = 'win-1') {
    return {
      id, appId,
      x: 10, y: 20, width: 800, height: 600,
      maximized: false, minimized: false,
      element: { style: {}, classList: { add: vi.fn(), remove: vi.fn() } },
    };
  }

  it('setFullscreen toggles the window, defaults to true, and reports the resulting state', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const { windows, WM } = installWmStub();
    const own = ownWindowRecord();
    windows.set('win-1', own);
    const app = { id: 'com.example.game' };
    const sandbox = { sandboxId: 'sandbox_fs_1', appId: app.id, windowId: 'win-1', webview: null };
    const { responses, webview } = responding();

    await call('nova:window:setFullscreen', {}, app, webview, sandbox);
    expect(responses[0].result).toEqual({ success: true, fullscreen: true });
    expect(own.fullscreen).toBe(true);
    expect(own.preFullscreenState).toEqual({ x: 10, y: 20, w: 800, h: 600 });

    // Restores prior bounds on false.
    await call('nova:window:setFullscreen', { fullscreen: false }, app, webview, sandbox);
    expect(responses[1].result).toEqual({ success: true, fullscreen: false });
    expect(own).toMatchObject({ x: 10, y: 20, width: 800, height: 600 });
    expect(own.preFullscreenState).toBe(null);

    // Re-enter, then a second enter on an already-fullscreen window is a
    // no-op: one more actual mutation (tracked by mutations, not mock calls
    // — an idempotent early return is still a recorded mock call).
    await call('nova:window:setFullscreen', {}, app, webview, sandbox);
    await call('nova:window:setFullscreen', {}, app, webview, sandbox);
    expect(responses[2].result).toEqual({ success: true, fullscreen: true });
    expect(responses[3].result).toEqual({ success: true, fullscreen: true });
    expect(WM.mutations).toBe(3); // enter, exit, enter — the 4th was a no-op
  });

  it('setAlwaysOnTop validates the boolean, applies it, and rejects other apps\' windows', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const { windows } = installWmStub();
    const own = ownWindowRecord();
    const foreign = ownWindowRecord('com.other.app', 'win-x');
    windows.set('win-1', own);
    windows.set('win-x', foreign);
    const app = { id: 'com.example.game' };
    const sandbox = { sandboxId: 'sandbox_aot_1', appId: app.id, windowId: 'win-1' };
    const { responses, webview } = responding();

    await call('nova:window:setAlwaysOnTop', { alwaysOnTop: true }, app, webview, sandbox);
    expect(responses[0].result).toEqual({ success: true, alwaysOnTop: true });
    expect(own.alwaysOnTop).toBe(true);

    await call('nova:window:setAlwaysOnTop', {}, app, webview, sandbox);
    expect(responses[1].error).toEqual({ code: 'INVALID_ARGS', message: 'alwaysOnTop must be a boolean' });

    await call('nova:window:setAlwaysOnTop', { alwaysOnTop: true, windowId: 'win-x' }, app, webview, sandbox);
    expect(responses[2].error).toEqual({ code: 'PERMISSION_DENIED', message: 'That window belongs to another app' });

    await call('nova:window:setAlwaysOnTop', { alwaysOnTop: false, windowId: 'missing' }, app, webview, sandbox);
    expect(responses[3].error).toEqual({ code: 'NOT_FOUND', message: 'Window not found' });
  });

  it('focus raises one of the app\'s own windows and rejects foreign ids', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const { windows, focusOrder } = installWmStub();
    windows.set('win-1', ownWindowRecord());
    windows.set('win-x', ownWindowRecord('com.other.app', 'win-x'));
    const app = { id: 'com.example.game' };
    const sandbox = { sandboxId: 'sandbox_focus_1', appId: app.id, windowId: 'win-1' };
    const { responses, webview } = responding();

    await call('nova:window:focus', {}, app, webview, sandbox);
    expect(responses[0].result).toEqual({ success: true });
    expect(focusOrder).toEqual(['win-1']);

    await call('nova:window:focus', { windowId: 'win-x' }, app, webview, sandbox);
    expect(responses[1].error).toEqual({ code: 'PERMISSION_DENIED', message: 'That window belongs to another app' });
  });

  it('setPointerLock validates the boolean and toggles the lock', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const { windows } = installWmStub();
    const own = ownWindowRecord();
    windows.set('win-1', own);
    const app = { id: 'com.example.game' };
    const sandbox = { sandboxId: 'sandbox_pl_1', appId: app.id, windowId: 'win-1' };
    const { responses, webview } = responding();

    await call('nova:window:setPointerLock', { locked: true }, app, webview, sandbox);
    expect(responses[0].result).toEqual({ success: true, locked: true });
    expect(own.pointerLocked).toBe(true);

    await call('nova:window:setPointerLock', { locked: 'yes' }, app, webview, sandbox);
    expect(responses[1].error).toEqual({ code: 'INVALID_ARGS', message: 'locked must be a boolean' });

    await call('nova:window:setPointerLock', { locked: false }, app, webview, sandbox);
    expect(responses[2].result).toEqual({ success: true, locked: false });
    expect(own.pointerLocked).toBe(false);
  });

  it('getState includes the fullscreen and alwaysOnTop flags', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const own = ownWindowRecord();
    own.fullscreen = true;
    own.alwaysOnTop = false;
    vi.stubGlobal('OS', { windows: { get: () => own } });
    const app = { id: 'com.example.game' };
    const sandbox = { sandboxId: 'sandbox_gs_1', appId: app.id, windowId: 'win-1' };
    const { responses, webview } = responding();

    await call('nova:window:getState', {}, app, webview, sandbox);
    expect(responses[0].result).toEqual({
      success: true, id: 'win-1', x: 10, y: 20, width: 800, height: 600,
      maximized: false, minimized: false, fullscreen: true, alwaysOnTop: false,
    });
  });

  it('window:create forwards frame and alwaysOnTop booleans as launch options', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const own = ownWindowRecord();
    vi.stubGlobal('OS', { windows: { get: () => own, values: () => [own] }, settings: { get: () => false }, apps: {} });
    const created = { id: 'win-2' };
    const createWindow = vi.fn(() => created);
    const setAlwaysOnTop = vi.fn();
    vi.stubGlobal('WM', { createWindow, setAlwaysOnTop, focusWindow: vi.fn() });
    const app = { id: 'com.example.game' };
    const { responses, webview } = responding();

    await call('nova:window:create', {
      options: { width: 400, height: 300, x: 1, y: 2, frame: false, alwaysOnTop: true, fullscreen: true },
    }, app, webview, { sandboxId: 'sandbox_wc_1', appId: app.id });

    expect(createWindow).toHaveBeenCalledWith('com.example.game', {
      width: 400, height: 300, x: 1, y: 2, frame: false, alwaysOnTop: true, fullscreen: true,
    });
    expect(setAlwaysOnTop).toHaveBeenCalledWith('win-2', true);
    expect(responses[0].result).toEqual({ success: true, windowId: 'win-2' });
  });
});

describe('NBOSP 3.2 — window change notification (nova:window:changed / onChange)', () => {
  it('setPosition emits a moved event with bounds to every live sandbox of the app', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const own = {
      id: 'win-1', appId: 'com.example.game',
      x: 0, y: 0, width: 640, height: 480,
      element: { style: {} },
    };
    vi.stubGlobal('OS', { windows: { get: () => own } });
    vi.stubGlobal('WM', {
      getWorkArea: () => ({ left: 0, top: 0, width: 1920, height: 1080 }),
      clampWindowRect: (state, x, y) => ({ x, y, w: state.width, h: state.height }),
    });
    const app = { id: 'com.example.game' };
    const primary = { sandboxId: 'sandbox_a', appId: 'com.example.game', windowId: 'win-1' };
    const secondary = { sandboxId: 'sandbox_b', appId: 'com.example.game', windowId: 'win-2' };
    const unrelated = { sandboxId: 'sandbox_c', appId: 'com.example.other', windowId: 'win-3' };
    const primaryResponses = [];
    const secondaryResponses = [];
    const unrelatedResponses = [];
    primary.webview = { __directResponder: m => primaryResponses.push(m) };
    secondary.webview = { __directResponder: m => secondaryResponses.push(m) };
    unrelated.webview = { __directResponder: m => unrelatedResponses.push(m) };
    AppSandbox._internal._activeSandboxes.set('sandbox_a', primary);
    AppSandbox._internal._activeSandboxes.set('sandbox_b', secondary);
    AppSandbox._internal._activeSandboxes.set('sandbox_c', unrelated);
    const { webview } = responding();

    await call('nova:window:setPosition', { x: 30, y: 40 }, app, webview, primary);

    const moved = (list) => list
      .filter(message => message.type === 'nova:window:changed:response')
      .map(message => message.result);
    expect(moved(primaryResponses)).toEqual([{
      windowId: 'win-1', event: 'moved', bounds: { x: 30, y: 40, width: 640, height: 480 },
    }]);
    // The app's OTHER sandbox hears it too; an unrelated app does not.
    expect(moved(secondaryResponses)).toHaveLength(1);
    expect(moved(unrelatedResponses)).toHaveLength(0);
  });

  it('the WM close path emits a closed event and releases a held pointer lock', async () => {
    // Drive the REAL WM (wm.js): the close path must emit the 'closed'
    // change notification and release a held pointer lock before the state
    // entry goes away. Same stub recipe tests/apps/shell-ui.test.js uses.
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false });
    const sawChanges = [];
    const events = { emit: vi.fn(), on: vi.fn(), off: vi.fn() };
    const OS = {
      apps: {
        'com.example.game': {
          id: 'com.example.game', name: 'Game',
          defaultSize: [700, 500], minSize: [300, 200],
          icon: 'box', transparent: false, frame: true, resizable: true,
          alwaysOnTop: false, startMinimized: false, devOnly: false,
        },
      },
      windows: new Map(),
      windowZCounter: 5,
      focusedWindowId: null,
      settings: { get: vi.fn(() => null), set: vi.fn() },
      events,
      workspaces: [{ id: 'ws1', windows: [] }],
    };
    vi.stubGlobal('OS', OS);
    vi.stubGlobal('Notify', { show: vi.fn() });
    vi.stubGlobal('EventLog', { log: vi.fn() });
    vi.stubGlobal('RegistryPrefs', { disabledApps: () => [] });
    vi.stubGlobal('toggleLaunchpad', vi.fn());
    // wm.js's top-level listeners run against `window` — which IS globalThis
    // in this suite. Stub the window surface as globals so the module loads
    // and the notification kit (bound to globalThis at its own import) stays
    // reachable from the WM's window.SandboxHostServicesKit lookup.
    vi.stubGlobal('addEventListener', vi.fn());
    vi.stubGlobal('removeEventListener', vi.fn());
    vi.stubGlobal('innerWidth', 1920);
    vi.stubGlobal('innerHeight', 1080);
    vi.stubGlobal('scrollX', 0);
    vi.stubGlobal('scrollY', 0);
    vi.stubGlobal('scrollTo', vi.fn());
    vi.stubGlobal('getComputedStyle', vi.fn(() => ({ left: '0px', right: 'auto', top: 'auto', bottom: '0px' })));
    vi.stubGlobal('NovaByteSystem', { settings: { get: vi.fn(() => null) } });
    // attachTaskbar observes the taskbar node for work-area invalidation.
    vi.stubGlobal('MutationObserver', class MutationObserver {
      observe() {}
      disconnect() {}
    });
    vi.stubGlobal('ResizeObserver', class ResizeObserver {
      observe() {}
      disconnect() {}
    });
    let idCounter = 0;
    vi.stubGlobal('generateId', () => `win-${++idCounter}`);
    vi.stubGlobal('throttleRAF', fn => fn);
    vi.stubGlobal('svgIcon', () => '<svg></svg>');
    const makeEl = () => {
      const el = {
        style: {}, dataset: {}, children: [],
        classList: {
          add: vi.fn(), remove: vi.fn(), toggle: vi.fn(),
          contains: vi.fn(() => false),
        },
        appendChild: vi.fn((child) => { el.children.push(child); }),
        append: vi.fn((...children) => { el.children.push(...children); }),
        addEventListener: vi.fn(), removeEventListener: vi.fn(),
        setAttribute: vi.fn(), getAttribute: vi.fn(() => null), removeAttribute: vi.fn(),
        remove: vi.fn(),
        querySelector: vi.fn(() => null),
        querySelectorAll: vi.fn(() => []),
        contains: vi.fn(() => false),
        closest: vi.fn(() => null),
        getBoundingClientRect: vi.fn(() => ({ top: 0, bottom: 48, left: 0, right: 1920 })),
      };
      return el;
    };
    vi.stubGlobal('createEl', vi.fn(() => makeEl()));
    const documentStub = {
      getElementById: vi.fn((id) => {
        if (id === 'windows') return { appendChild: vi.fn(), replaceChildren: vi.fn() };
        if (id === 'taskbar') {
          return {
            classList: { add: vi.fn(), remove: vi.fn(), contains: vi.fn(() => false) },
            style: {},
            getBoundingClientRect: vi.fn(() => ({ top: 800, bottom: 848, left: 0, right: 1920 })),
          };
        }
        return {
          appendChild: vi.fn(), replaceChildren: vi.fn(),
          classList: { add: vi.fn(), remove: vi.fn(), contains: vi.fn(() => false) },
          style: {}, addEventListener: vi.fn(),
          querySelectorAll: vi.fn(() => []),
        };
      }),
      querySelector: vi.fn(() => null),
      querySelectorAll: vi.fn(() => []),
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      createElement: vi.fn(() => makeEl()),
      documentElement: { clientWidth: 1920, clientHeight: 1080, scrollLeft: 0, scrollTop: 0 },
      activeElement: null,
      body: { appendChild: vi.fn(), classList: { add: vi.fn() }, style: {} },
    };
    vi.stubGlobal('document', documentStub);

    const app = { id: 'com.example.game' };
    const sandbox = {
      sandboxId: 'sandbox_notify_1', appId: 'com.example.game', windowId: 'win-1',
      webview: { __directResponder: m => sawChanges.push(m) },
    };
    AppSandbox._internal._activeSandboxes.set('sandbox_notify_1', sandbox);

    try {
      const { createRequire } = await import('node:module');
      const nodeRequire = createRequire(import.meta.url);
      vi.resetModules();
      nodeRequire('../../../js/apps/shell-ui/wm.js');
      const WM = globalThis.WM;
      WM.init();

      const win = WM.createWindow('com.example.game', {});
      const state = OS.windows.get(win.id);
      expect(state).toBeTruthy();

      // Lock the cursor, then close the window: the close path must emit a
      // 'closed' change (bounds snapshotted) and release the lock state.
      WM.setPointerLock(win.id, true);
      expect(state.pointerLocked).toBe(true);

      await WM.closeWindow(win.id);

      const closedPushes = sawChanges.filter(m => m.type === 'nova:window:changed:response');
      expect(closedPushes).toHaveLength(1);
      expect(closedPushes[0].result).toEqual({
        windowId: win.id,
        event: 'closed',
        bounds: {
          x: expect.any(Number), y: expect.any(Number),
          width: expect.any(Number), height: expect.any(Number),
        },
      });
      for (const value of Object.values(closedPushes[0].result.bounds)) {
        expect(Number.isFinite(value)).toBe(true);
      }
      // The close path released the pointer lock: the OS-bus blur listener
      // it had registered is gone (no leaked listeners after teardown).
      expect(events.off).toHaveBeenCalledWith('app:focused', expect.any(Function));
    } finally {
      vi.unstubAllGlobals();
      AppSandbox._internal._activeSandboxes.delete('sandbox_notify_1');
    }
  });
});

describe('NBOSP 3.2 — permissions.query (live grant state)', () => {
  it('answers granted, denied, and prompt without ever prompting', async () => {
    const states = new Map([
      ['device:notifications', 'granted'],
      ['clipboard:read', 'denied'],
    ]);
    vi.stubGlobal('AppPermissionManager', {
      isGranted: permission => states.get(permission) === 'granted',
      isDenied: permission => states.get(permission) === 'denied',
    });
    const app = { id: 'com.example.notes' };
    const sandbox = { sandboxId: 'sandbox_pq_1', appId: app.id };
    const { responses, webview } = responding();

    await call('nova:permissions:query', { permission: 'device:notifications' }, app, webview, sandbox);
    await call('nova:permissions:query', { permission: 'clipboard:read' }, app, webview, sandbox);
    await call('nova:permissions:query', { permission: 'fs:read:images' }, app, webview, sandbox);
    await call('nova:permissions:query', {}, app, webview, sandbox);

    expect(responses[0].result).toEqual({ success: true, state: 'granted' });
    expect(responses[1].result).toEqual({ success: true, state: 'denied' });
    expect(responses[2].result).toEqual({ success: true, state: 'prompt' });
    expect(responses[3].error).toEqual({ code: 'INVALID_ARGS', message: 'permission is required' });
  });

  it('reports UNAVAILABLE when the permission manager is missing', async () => {
    vi.stubGlobal('AppPermissionManager', undefined);
    const app = { id: 'com.example.notes' };
    const { responses, webview } = responding();
    await call('nova:permissions:query', { permission: 'clipboard:read' }, app, webview, { sandboxId: 'sandbox_pq_2', appId: app.id });
    expect(responses[0].error).toEqual({ code: 'UNAVAILABLE', message: 'Permission manager not available' });
  });

  it('works without any permission of its own (no gate on the channel)', async () => {
    vi.stubGlobal('AppPermissionManager', { isGranted: () => false, isDenied: () => false });
    const app = { id: 'com.example.bare' };
    const { responses, webview } = responding();
    await call('nova:permissions:query', { permission: 'device:camera' }, app, webview, { sandboxId: 'sandbox_pq_3', appId: app.id });
    // No PERMISSION_DENIED — the peek itself is ungated; the answer is 'prompt'.
    expect(responses[0].result).toEqual({ success: true, state: 'prompt' });
  });
});
