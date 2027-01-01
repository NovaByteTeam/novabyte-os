// Events: a live log with events from before and after this session, the
// "This session" filter, and the compare picker over recorded sessions.
// The module-scope helpers run in Node; only setup() is sent to the page.
async function pushCurrentEvents(page) {
  await page.evaluate(() => {
    const log = window.__novaHarness.log;
    for (const [app, category, message] of [
      ['EventLog', 'events', 'EventLog service started'],
      ['AppRegistry', 'apps', 'Registered com.nbosp.events'],
      ['WindowManager', 'windows', 'Window com.nbosp.events opened'],
    ]) log.log({ app, category, message, severity: 'info' });
  });
  await page.waitForTimeout(200);
}

async function setup(window) {
  window.__novaHarnessSetup = async (window, harness) => {
    window.OS.settings.set('devMode', true);
    const now = Date.now();
    const levels = ['info', 'info', 'warn', 'error'];
    const older = [
      ['Kernel', 'boot', 'Boot stage 3 complete in 412 ms'],
      ['AppRegistry', 'apps', 'Registered com.nbosp.files'],
      ['AppPermissionManager', 'permissions', 'Denied net:external → com.nbosp.email'],
      ['NovaRegistry', 'registry', 'Hive HKNU mounted for user'],
      ['NetworkMonitor', 'network', 'Interface eth0 link up'],
      ['AppSandbox', 'sandbox', 'Sandbox com.nbosp.browser created'],
      ['Kernel', 'boot', 'Worker fs ready'],
    ].map(([app, category, message], index) => ({
      id: `old-${index}`, timestamp: now - 2 * 3600_000 + index * 1000, severity: levels[index % levels.length], app, category, message,
    }));
    const listeners = new Set();
    const log = {
      events: older,
      getAll: () => log.events,
      getCategories: () => [...new Set(log.events.map(event => event.category))],
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      clear() { log.events = []; },
      log(entry) {
        log.events.push({ id: `n-${log.events.length}`, timestamp: Date.now(), severity: 'info', ...entry });
        for (const listener of listeners) listener(log.events);
      },
    };
    window.EventLog = log;
    window.localStorage.setItem('nova_events_sessions', JSON.stringify([
      { id: 'session_2026-12-30_0900', startedAt: now - 30 * 3600_000, eventCount: 4 },
      { id: 'session_2026-12-31_2115', startedAt: now - 8 * 3600_000, eventCount: 7 },
    ]));
    harness.log = log;
  };
}

export default {
  scenarios: {
    default: { setup, run: pushCurrentEvents },
    menu: { setup, async run(page) { await page.locator('.events-more .nova-menu-trigger').click();
      await page.locator('.nova-menu-item').nth(1).hover(); } },
    session: {
      setup,
      async run(page) {
        await pushCurrentEvents(page);
        const timeRange = page.locator('select.events-select').filter({ has: page.locator('option[value="session"]') });
        await timeRange.evaluate(select => {
          select.value = 'session';
          select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await page.waitForTimeout(200);
        const text = await page.locator('.window-content').innerText();
        if (!text.includes('EventLog service started') || text.includes('Boot stage 3 complete')) {
          throw new Error('The This-session filter shows the wrong events');
        }
      },
    },
    compare: {
      setup,
      async run(page) {
        await pushCurrentEvents(page);
        await page.locator('.events-more .nova-menu-trigger').click();
        await page.locator('.nova-menu-item', { hasText: 'Compare' }).click();
        await page.waitForTimeout(200);
        await page.locator('.modal-dialog nova-list-item').last().click();
        await page.waitForTimeout(300);
      },
    },
  },
};
