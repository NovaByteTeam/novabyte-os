// Browser: a speed dial with bookmarks and recent history, several tabs
// (one incognito), address-bar suggestions from the bookmarks and history,
// the bookmarks panel, the find bar and the settings page. There is no
// guest webview in the harness, so the viewport stays empty; the favicon
// and suggestion relays are answered by routes.
const BOOKMARKS = [
  { url: 'https://example.com', title: 'Example Domain', favicon: '', ts: 1762000000000 },
  { url: 'https://news.ycombinator.com', title: 'Hacker News', favicon: '', ts: 1762000100000 },
  { url: 'https://github.com', title: 'GitHub', favicon: '', ts: 1762000200000 },
  { url: 'https://developer.mozilla.org', title: 'MDN Web Docs', favicon: '', ts: 1762000300000 },
  { url: 'https://www.wikipedia.org', title: 'Wikipedia', favicon: '', ts: 1762000400000 },
];
const HISTORY = [
  { url: 'https://example.com/docs', title: 'Example Documentation', favicon: '', ts: 1762200000000 },
  { url: 'https://news.ycombinator.com/item?id=1', title: 'Show HN: A tiny browser', favicon: '', ts: 1762190000000 },
  { url: 'https://developer.mozilla.org/en-US/docs/Web/API/Webview', title: 'Webview API - MDN', favicon: '', ts: 1762180000000 },
  { url: 'https://github.com/NovaByteTeam/novabyte-os', title: 'NovaByteTeam/novabyte-os', favicon: '', ts: 1762170000000 },
  { url: 'https://www.wikipedia.org/wiki/Browser', title: 'Web browser - Wikipedia', favicon: '', ts: 1762160000000 },
];

const setup = new Function(`
  return async function setup(window) {
    window.__novaHarnessSetup = async (window, harness) => {
      window.localStorage.setItem('nbosp_browser_bookmarks', ${JSON.stringify(JSON.stringify(BOOKMARKS))});
      window.localStorage.setItem('nbosp_browser_history', ${JSON.stringify(JSON.stringify(HISTORY))});
      window.NovaAppConfig = undefined;
      window.NovaSystemWebview = undefined;
    };
  };
`)();

const FAVICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#58a6ff"/></svg>';

async function route(page) {
  await page.route('**/api/favicon*', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: FAVICON }));
  await page.route('**/api/proxy', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ status: 200, statusText: 'OK', headers: {}, body: '["nova",["novabyte","novabyte os"]]', bodyEncoding: 'utf8' }),
  }));
}

async function openMenuItem(page, label) {
  await page.locator('nova-button[aria-label="Menu"]').click();
  await page.locator('.ctx-item', { hasText: label }).first().click();
  await page.waitForTimeout(250);
}

export default {
  scenarios: {
    default: { setup, route },
    tabs: {
      setup, route,
      async run(page) {
        await page.locator('nova-button.browser-new-tab-btn').click();
        await page.locator('nova-button.browser-new-tab-btn').click();
        // Titles and favicons as a loaded page would leave them.
        await page.evaluate(() => {
          const strip = document.querySelector('nova-tabs.browser-tab-strip');
          const tabs = strip.querySelectorAll('nova-tab');
          tabs[0].querySelector('.tab-title').textContent = 'Example Documentation';
          tabs[0].querySelector('.tab-icon').innerHTML = '<img class="br-favicon" alt="" src="/api/favicon?domain=example.com">';
          tabs[1].querySelector('.tab-title').textContent = 'MDN Web Docs';
          tabs[1].querySelector('.tab-icon').innerHTML = '<img class="br-favicon" alt="" src="/api/favicon?domain=developer.mozilla.org">';
        });
        await page.waitForTimeout(200);
      },
    },
    omnibox: {
      setup, route,
      async run(page) {
        await page.locator('#browser-url-bar').click();
        await page.locator('#browser-url-bar').fill('no');
        await page.waitForTimeout(700);
      },
    },
    bookmarks: {
      setup, route,
      async run(page) {
        await openMenuItem(page, 'Bookmarks');
      },
    },
    find: {
      setup, route,
      async run(page) {
        await openMenuItem(page, 'Find in page');
      },
    },
    settings: {
      setup, route,
      async run(page) {
        await openMenuItem(page, 'Settings');
      },
    },
    'settings-privacy': {
      setup, route,
      async run(page) {
        await openMenuItem(page, 'Settings');
        await page.locator('nova-sidebar.br-settings-nav nova-list-item', { hasText: 'Privacy' }).click();
        await page.waitForTimeout(250);
      },
    },
    'settings-search': {
      setup, route,
      async run(page) {
        await openMenuItem(page, 'Settings');
        await page.locator('nova-sidebar.br-settings-nav nova-list-item', { hasText: 'Search' }).click();
        await page.waitForTimeout(250);
      },
    },
  },
};
