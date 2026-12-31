// Calendar: a month with events, and the event editor dialog opened over it.
async function setup(window) {
  window.__novaHarnessSetup = async (window) => {
    window.localStorage.setItem('calendar_events_v2', JSON.stringify([
      { id: 'e1', date: '2027-01-04', title: 'Sprint planning', timeStart: '10:00', timeEnd: '11:00', color: '#58a6ff', desc: '' },
      { id: 'e2', date: '2027-01-04', title: 'Dentist', timeStart: '14:30', timeEnd: '', color: '#3fb950', desc: '' },
      { id: 'e3', date: '2027-01-07', title: 'Release 3.0.3', timeStart: '09:00', timeEnd: '', color: '#d29922', desc: 'Tag and sign the packages' },
      { id: 'e4', date: '2027-01-15', title: 'Design review', timeStart: '13:00', timeEnd: '14:00', color: '#a371f7', desc: '' },
      { id: 'e5', date: '2027-01-21', title: 'Team offsite', timeStart: '', timeEnd: '', color: '#f85149', desc: 'All day' },
    ]));
  };
}

export default {
  scenarios: {
    default: { setup },
    'new-event': {
      setup,
      async run(page) {
        await page.locator('nova-button', { hasText: 'New event' }).first().click();
        await page.waitForTimeout(300);
      },
    },
  },
};
