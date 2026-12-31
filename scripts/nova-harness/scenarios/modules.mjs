// Modules: the list with reload history and safety overrides, the live
// editor, and the "stateful module" confirmation.
const SAFE_CODE = "export const bootState = () => ({ booted: true });\n";
const STATEFUL_CODE = "const BootState = window.BootState = (() => {\n  return { started: Date.now() };\n})();\n";

async function setup(window) {
  window.__novaHarnessSetup = async (window) => {
    // setup() is sent to the page as source, so it carries its own fixtures.
    const SAFE_CODE = "export const bootState = () => ({ booted: true });\n";
    window.OS.settings.set('devMode', true);
    const modules = [
      { id: 'os.boot-state', path: 'js/libraries/os.boot-state/boot-state.js' },
      { id: 'os.shell-clock', path: 'js/libraries/os.shell-clock/shell-clock.js' },
      { id: 'wm', path: 'js/apps/shell-ui/wm.js' },
      { id: 'os.fs-memory-tree', path: 'js/libraries/os.fs-memory-tree/memory-tree.js' },
      { id: 'os.registry-keys', path: 'js/libraries/os.registry-keys/keys.js' },
      { id: 'os.sandbox-ipc', path: 'js/libraries/os.sandbox-ipc/ipc.js' },
      { id: 'os.i18n', path: 'js/libraries/os.i18n/i18n.js' },
    ];
    window.localStorage.setItem('nbosp_modules_list', JSON.stringify(modules));
    window.localStorage.setItem('nbosp_modules_safety', JSON.stringify({
      'js/libraries/os.fs-memory-tree/memory-tree.js': 'safe',
      'js/apps/shell-ui/wm.js': 'unsafe',
    }));
    const now = Date.now();
    window.localStorage.setItem('nbosp_modules_history', JSON.stringify({
      'js/libraries/os.boot-state/boot-state.js': { prevCode: SAFE_CODE.replace('booted: true', 'booted: false'), newCode: SAFE_CODE, ts: now - 90_000 },
      'js/libraries/os.registry-keys/keys.js': { prevCode: null, newCode: SAFE_CODE, ts: now - 30_000 },
      'js/libraries/os.sandbox-ipc/ipc.js': { prevCode: SAFE_CODE, newCode: SAFE_CODE, ts: now - 1000 },
    }));
    // The trusted host can write module files; the harness only needs the
    // feature test to pass so the Edit buttons show.
    window.process = { cwd: () => '/', env: {}, platform: 'linux' };
    window.require = (name) => { throw new Error(`harness: require('${name}') is not available`); };
  };
}

async function route(page) {
  // The app fetches module sources from the server root (/js/...), which is
  // also where the real server serves them; the harness's own copy lives
  // under /nbosp/ and must not be intercepted.
  const isModuleSource = url => /^\/js\/.+\.js$/.test(new URL(url).pathname);
  const sourceFor = url => (new URL(url).pathname.endsWith('/shell-ui/wm.js') ? STATEFUL_CODE : SAFE_CODE);
  await page.route(isModuleSource, route => route.fulfill({ status: 200, contentType: 'text/javascript', body: sourceFor(route.request().url()) }));
}

export default {
  scenarios: {
    default: { setup, route },
    filtered: {
      setup, route,
      async run(page) {
        const field = page.locator('.window-content nova-text-field input').first();
        await field.click();
        await page.keyboard.type('registry', { delay: 30 });
      },
    },
    editor: {
      setup, route,
      async run(page) {
        await page.locator('.modules-row').first().locator('nova-button', { hasText: 'Edit' }).click();
        await page.waitForTimeout(400);
      },
    },
    confirm: {
      setup, route,
      async run(page) {
        await page.locator('.modules-row', { hasText: 'wm' }).locator('nova-button', { hasText: 'Reload' }).click();
        await page.waitForTimeout(300);
        const modal = page.locator('dialog.nova-modal-panel');
        if (!(await modal.isVisible())) throw new Error('The reload confirmation did not open');
      },
    },
  },
};
