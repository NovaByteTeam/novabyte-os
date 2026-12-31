// NovaReg: the key tree over a small registry, the value list, the write
// audit, the find dialog, the value editor, the ACL dialog and a popover.
async function setup(window) {
  window.__novaHarnessSetup = async (window) => {
    window.OS.settings.set('devMode', true);
    const now = Date.now();
    const value = (data, type = 'REG_SZ') => ({ data, type, lastModified: Date.now() - 3600_000 });
    const key = (keys, values = {}) => ({ keys, values });
    const tree = {
      HKNS: key({
        shell: key({
          wallpaper: key({}, { '(default)': value('stock-blue'), id: value('wallpaper-nord'), scale: value('cover') }),
          theme: key({}, { '(default)': value('nova-dark'), accentColor: value('#58a6ff'), windowRadius: value(12, 'REG_DWORD'), reduceMotion: value(false, 'REG_BOOL') }),
          taskbar: key({}, { '(default)': value(''), style: value('windows'), autoHide: value(false, 'REG_BOOL'), pinnedApps: value(['com.nbosp.files', 'com.nbosp.browser'], 'REG_JSON') }),
        }),
        apps: key({ installed: key({}, { '(default)': value([{ id: 'com.nbosp.files', name: 'Files' }], 'REG_JSON'), count: value(42, 'REG_DWORD') }) }),
        security: key({ trust: key({}, { '(default)': value('', 'REG_BINARY'), signers: value(['NovaByte System'], 'REG_JSON') }) }),
        network: key({}, { '(default)': value(''), proxy: value('http://proxy.lan:8080', 'REG_EXPAND_SZ'), hosts: value(['a.test', 'b.test'], 'REG_MULTI_SZ') }),
      }),
      HKNU: key({
        software: key({
          'com.nbosp.files': key({ view: key({}, { '(default)': value(''), sort: value('name'), hidden: value(false, 'REG_BOOL') }) }),
          'com.nbosp.textedit': key({}, { '(default)': value(''), font: value('monospace'), recent: value(['/Documents/notes.md'], 'REG_JSON') }),
        }),
        user: key({}, { '(default)': value(''), name: value('user'), region: value('en-US') }),
      }),
      HKNA: key({
        'com.nbosp.clock': key({ alarms: key({}, { '(default)': value('', 'REG_BINARY'), 'alarm-1': value('{"time":"07:00","label":"Wake up"}', 'REG_JSON') }) }),
        'com.nbosp.contacts': key({}, { '(default)': value(''), lastBackup: value(1767000000000, 'REG_QWORD') }),
      }),
      HKND: key({ 'com.nbosp.novareg': key({}, { favorites: value([{ path: 'HKNS/shell/theme' }], 'REG_JSON'), history: value(['HKNS/shell/theme'], 'REG_JSON') }) }),
    };
    const nodeAt = (path) => path.split('/').reduce((node, part) => node?.keys?.[part] ?? node?.[part], tree);
    const auditLog = [
      { ts: now - 60_000, actor: 'com.nbosp.settings', action: 'set', path: 'HKNS/shell/theme/accentColor', before: '#58a6ff', after: '#7c3aed' },
      { ts: now - 120_000, actor: 'com.nbosp.settings', action: 'set', path: 'HKNS/shell/theme/reduceMotion', before: false, after: true },
      { ts: now - 600_000, actor: 'com.nbosp.textedit', action: 'set', path: 'HKNU/software/com.nbosp.textedit/recent', before: null, after: '["/Documents/notes.md"]' },
      { ts: now - 7_200_000, actor: 'com.nbosp.files', action: 'remove', path: 'HKNU/software/com.nbosp.files/view/sort', before: 'date', after: null },
    ];
    const acl = { 'HKNU/software/com.nbosp.files': { owner: 'com.nbosp.files', entries: [{ id: 'com.nbosp.files', rights: ['read', 'write'], inherit: true }] } };
    const snaps = { HKNS: [{ id: 's1', label: 'before-update', ts: now - 86_400_000, bytes: 20480 }] };
    window.NovaRegistry = {
      HIVES: ['HKNS', 'HKNU', 'HKNA', 'HKND'],
      VALUE_TYPES: ['REG_SZ', 'REG_EXPAND_SZ', 'REG_MULTI_SZ', 'REG_BOOL', 'REG_DWORD', 'REG_QWORD', 'REG_JSON', 'REG_BINARY'],
      DEFAULT_VALUE_NAME: '(default)',
      get: (path) => { const parts = path.split('/'); const name = parts.pop(); return nodeAt(parts.join('/'))?.values?.[name]?.data; },
      set: (path, data) => { const parts = path.split('/'); const name = parts.pop(); const node = nodeAt(parts.join('/')); if (node) node.values[name] = { data, type: 'REG_SZ', lastModified: Date.now() }; },
      list: (path) => { const node = path.includes('/') ? nodeAt(path) : tree[path]; return node ? { path, keys: Object.keys(node.keys), values: node.values, link: null } : null; },
      export: (path) => JSON.parse(JSON.stringify(path.includes('/') ? nodeAt(path) : tree[path])),
      expand: (text) => text.replace('%USERPROFILE%', '/home/user'),
      audit: () => auditLog,
      getAcl: (path) => acl[path] ?? null,
      effectiveAcl: (path) => acl[path] ?? { owner: null, entries: [] },
      setAcl: (path, value) => { if (value) acl[path] = value; else delete acl[path]; },
      snapshots: (hive) => snaps[hive] ?? [],
      saveSnapshot: (hive, label) => { const snap = { id: `s${(snaps[hive] ?? []).length + 1}`, label, ts: Date.now(), bytes: 20480 }; (snaps[hive] ??= []).push(snap); return snap; },
    };
    window.localStorage.setItem('nbosp_modules_list', '[]');
  };
}

export default {
  scenarios: {
    default: { setup },
    audit: {
      setup,
      async run(page) {
        await page.locator('nova-button', { hasText: 'Audit' }).click();
        await page.waitForTimeout(300);
      },
    },
    find: {
      setup,
      async run(page) {
        await page.locator('nova-button', { hasText: 'Find' }).click();
        await page.locator('dialog.nova-modal-panel nova-text-field input').fill('theme');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
      },
    },
    'value-editor': {
      setup,
      async run(page) {
        await page.locator('.novareg-key', { hasText: 'shell' }).first().click();
        await page.waitForTimeout(200);
        await page.locator('.novareg-key', { hasText: 'theme' }).first().click();
        await page.waitForTimeout(200);
        await page.locator('.novareg-value', { hasText: 'accentColor' }).first().dblclick();
        await page.waitForTimeout(300);
      },
    },
    permissions: {
      setup,
      async run(page) {
        await page.locator('.novareg-key', { hasText: 'HKNU' }).click();
        await page.waitForTimeout(150);
        await page.locator('.novareg-key', { hasText: 'software' }).click();
        await page.waitForTimeout(150);
        await page.locator('.novareg-key', { hasText: 'com.nbosp.files' }).click();
        await page.waitForTimeout(200);
        await page.locator('nova-button', { hasText: 'Permissions' }).click();
        await page.waitForTimeout(300);
      },
    },
    snapshots: {
      setup,
      async run(page) {
        await page.locator('nova-button', { hasText: 'Snapshot' }).click();
        await page.waitForTimeout(300);
      },
    },
  },
};
