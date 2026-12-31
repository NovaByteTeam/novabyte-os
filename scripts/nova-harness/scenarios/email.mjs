// Email: two accounts behind the mail API (served in place of the server),
// a two-page inbox, a message with attachments, the composer, the setup
// wizard and the accounts manager.
const NOW = Date.now();
const ago = minutes => new Date(NOW - minutes * 60_000).toISOString();

const ACCOUNTS = [
  {
    id: 'work', name: 'Work', email: 'dana@novabyte.test', type: 'imap', host: 'mail.novabyte.test', port: '993',
    ssl: true, user: 'dana@novabyte.test', smtpHost: 'smtp.novabyte.test', smtpPort: '587', signature: 'Dana',
    syncInterval: 0, color: '#58a6ff', folders: null,
  },
  {
    id: 'home', name: 'Personal', email: 'danahome@example.test', type: 'imap', host: 'imap.example.test', port: '993',
    ssl: true, user: 'danahome@example.test', smtpHost: '', smtpPort: '587', signature: '', syncInterval: 0,
    color: '#3fb950', folders: null,
  },
];

const MESSAGES = [
  { uid: 101, from: 'NovaByte Team', subject: 'Welcome to NovaByte OS 3.0', date: ago(35), seen: false },
  { uid: 102, from: 'Priya Natarajan', subject: 'Design review notes — Thursday', date: ago(180), seen: false },
  { uid: 103, from: 'Build Bot', subject: 'Nightly build 4256 passed', date: ago(60 * 5), seen: true },
  { uid: 104, from: 'Marcus Webb', subject: 'Quarterly invoice and renewal', date: ago(60 * 26), seen: true, attachments: [{ filename: 'invoice-Q4.pdf', size: 182_000 }] },
  { uid: 105, from: 'Aiko Tanaka', subject: 'Photos from the offsite', date: ago(60 * 49), seen: true },
  { uid: 106, from: 'Calendar', subject: 'Standup at 09:30', date: ago(60 * 24 * 4), seen: true },
  { uid: 107, from: 'Support', subject: 'Your ticket #4821 was updated', date: ago(60 * 24 * 6), seen: true },
  { uid: 108, from: 'Lena Fischer', subject: '', date: ago(60 * 24 * 9), seen: true },
];

const FULL = {
  104: {
    subject: 'Quarterly invoice and renewal',
    from: 'Marcus Webb <marcus@webb.example>',
    to: 'dana@novabyte.test',
    cc: 'accounts@novabyte.test',
    date: ago(60 * 26),
    text: 'Hi Dana,\n\nAttached is the invoice for the quarter and the renewal order.\n\nMarcus',
    attachments: [{ filename: 'invoice-Q4.pdf', size: 182_000 }, { filename: 'renewal.xlsx', size: 48_200 }],
  },
  105: {
    subject: 'Photos from the offsite',
    from: 'Aiko Tanaka <aiko@example.test>',
    to: 'dana@novabyte.test',
    date: ago(60 * 49),
    html: '<h2 style="margin:0 0 12px">Offsite photos</h2><p>The album is shared with the whole team. A few favourites:</p><ul><li>The harbour at dawn</li><li>The workshop whiteboard</li></ul><p><a href="https://example.test/album">Open the album</a></p>',
  },
};

async function serve(page, messages = MESSAGES, pages = 2) {
  await page.route('**/api/email/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/email', '');
    const reply = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/restore') return reply({ restored: true });
    if (path === '/csrf-token') return reply({ csrfToken: 'harness' });
    if (path === '/folders') return reply({ folders: null });
    if (path === '/messages' || path === '/search') {
      const page_no = Number(url.searchParams.get('page') || 1);
      return reply({ messages: page_no === 1 ? messages : messages.slice(0, 3), pages });
    }
    if (path === '/message') {
      const uid = Number(url.searchParams.get('uid'));
      return reply(FULL[uid] ?? { ...MESSAGES.find(m => m.uid === uid), text: 'Plain text body.' });
    }
    if (path === '/batch' || path === '/send') return reply({ ok: true });
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not stubbed"}' });
  });
}

// setup() travels to the page as source, so the account seed is inlined
// into the function rather than read from this module's scope.
const setup = new Function(`
  return async function setup(window) {
    window.__novaHarnessSetup = async (window) => {
      window.localStorage.setItem('nbosp_email_accts_v2', ${JSON.stringify(JSON.stringify(ACCOUNTS))});
      if (window.Notification) window.Notification.requestPermission = async () => 'default';
    };
  };
`)();

export default {
  scenarios: {
    inbox: { setup, route: page => serve(page) },
    'inbox-light': { setup, route: page => serve(page) },
    reader: {
      setup,
      route: page => serve(page),
      async run(page) {
        await page.locator('.em-msg-row', { hasText: 'Quarterly invoice' }).first().click();
        await page.waitForSelector('.em-text-body');
      },
    },
    'reader-html': {
      setup,
      route: page => serve(page),
      async run(page) {
        await page.locator('.em-msg-row', { hasText: 'Photos from the offsite' }).first().click();
        await page.waitForSelector('.em-reader-body iframe');
      },
    },
    selected: {
      setup,
      route: page => serve(page),
      async run(page) {
        await page.locator('.em-msg-check').nth(0).click();
        await page.locator('.em-msg-check').nth(1).click();
        await page.waitForTimeout(200);
      },
    },
    empty: {
      setup,
      route: page => serve(page, [], 1),
    },
    compose: {
      setup,
      route: page => serve(page),
      async run(page) {
        await page.locator('nova-button', { hasText: 'Compose' }).click();
        await page.locator('.em-cc-toggle').click();
        await page.locator('.em-cinput input').first().fill('priya@example.test');
        await page.locator('#email-body-input').fill('Hi Priya,\n\nHere are the notes.\n\nDana');
        await page.waitForTimeout(300);
      },
    },
    setup: {
      async setup(window) {
        window.__novaHarnessSetup = async (window) => {
          window.localStorage.setItem('nbosp_email_accts_v2', '[]');
        };
      },
      route: page => serve(page),
    },
    accounts: {
      setup,
      route: page => serve(page),
      async run(page) {
        await page.locator('.em-sb-manage').click();
        await page.waitForSelector('dialog.nova-modal-panel[open]');
        await page.waitForTimeout(300);
      },
    },
  },
};
