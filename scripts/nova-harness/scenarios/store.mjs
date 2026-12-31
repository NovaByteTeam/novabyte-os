// Store: a populated catalog served in place of the publisher API, with two
// apps already installed (one of them a version behind).
const COLOURS = ['#58a6ff', '#3fb950', '#d29922', '#f85149', '#a371f7', '#39c5cf', '#f778ba', '#8b949e'];
const icon = (letter, colour) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="22" fill="${colour}"/><text x="48" y="66" font-family="sans-serif" font-size="52" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`,
)}`;

const CATALOG = [
  ['com.novabyte.notes', 'Notes', '2.4.1', 'NovaByte Team', 'A fast, offline-first notebook with folders, tags and full-text search.', ['productivity'], 1_842_000],
  ['com.novabyte.paint', 'Paint', '1.9.0', 'Lumen Labs', 'Sketch, annotate and edit images with layers, brushes and a vector pen.', ['creativity', 'graphics'], 7_310_000],
  ['com.acme.weather', 'Weather', '3.2.0', 'Acme Software', 'Hourly forecasts, severe-weather alerts and live radar for your locations.', ['utilities'], 980_000],
  ['com.novabyte.player', 'Media Player', '5.0.2', 'NovaByte Team', 'Plays music and video with playlists, equaliser and subtitle support.', ['media', 'entertainment'], 12_640_000],
  ['com.pixel.forge', 'Pixel Forge', '0.8.3', 'Pixel Forge Studio', 'A pixel-art editor with animation timelines, palettes and tile maps.', ['creativity'], 4_120_000],
  ['com.acme.calculatorpro', 'Calculator Pro', '2.1.7', 'Acme Software', 'Scientific and programmer calculator with a history tape and unit conversion.', ['utilities', 'productivity'], 640_000],
  ['com.openchat.talk', 'Talk', '1.3.0', 'OpenChat Project', 'Encrypted messaging and calls with rooms, threads and file sharing.', ['communication', 'social'], 15_900_000],
  ['com.novabyte.tasks', 'Tasks', '4.2.0', 'NovaByte Team', 'Plan your day with lists, reminders and shared projects that sync across devices.', ['productivity'], 2_210_000],
].map(([id, name, version, author, description, categories, size], index) => ({
  app_id: id, name, version, author, description, categories, size,
  icon: icon(name[0], COLOURS[index]),
  file: `https://packages.novabyte.test/${id}-${version}.novaapp`,
  screenshots: [], links: [], release_notes: `${version}: stability improvements and a refreshed interface.`,
  version_history: [{ version, notes: 'Current release' }],
}));

const INSTALLED = [
  { id: 'com.novabyte.notes', name: 'Notes', version: '2.3.0', source: 'store', installedAt: Date.now() - 20 * 86_400_000 },
  { id: 'com.acme.weather', name: 'Weather', version: '3.2.0', source: 'store', installedAt: Date.now() - 3 * 86_400_000 },
];

export default {
  scenarios: {
    default: {
      async setup(window) {
        window.__novaHarnessSetup = async (window) => {
          window.localStorage.setItem('nova_installed_apps', JSON.stringify([
            { id: 'com.novabyte.notes', name: 'Notes', version: '2.3.0', source: 'store', installedAt: Date.now() - 20 * 86_400_000 },
            { id: 'com.acme.weather', name: 'Weather', version: '3.2.0', source: 'store', installedAt: Date.now() - 3 * 86_400_000 },
          ]));
          window.TrustStore = { list: () => [], isRevoked: () => false };
        };
      },
      async route(page) {
        await page.route('**/rest/v1/publisher_catalog_apps*', route => route.fulfill({
          status: 200, contentType: 'application/json', body: JSON.stringify(CATALOG),
        }));
        await page.route('https://packages.novabyte.test/**', route => route.fulfill({ status: 404 }));
      },
    },
    detail: {
      async setup(window) {
        window.__novaHarnessSetup = async (window) => {
          window.localStorage.setItem('nova_installed_apps', JSON.stringify([
            { id: 'com.novabyte.notes', name: 'Notes', version: '2.3.0', source: 'store', installedAt: Date.now() - 20 * 86_400_000 },
            { id: 'com.acme.weather', name: 'Weather', version: '3.2.0', source: 'store', installedAt: Date.now() - 3 * 86_400_000 },
          ]));
          window.TrustStore = { list: () => [], isRevoked: () => false };
        };
      },
      async route(page) {
        await page.route('**/rest/v1/publisher_catalog_apps*', route => route.fulfill({
          status: 200, contentType: 'application/json', body: JSON.stringify(CATALOG),
        }));
      },
      async run(page) {
        await page.locator('.app-card').filter({ hasText: 'Media Player' }).locator('.app-card-open').click();
        await page.waitForTimeout(400);
      },
    },
  },
};
