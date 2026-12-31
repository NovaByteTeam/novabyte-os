// Clock: the clock face, and the alarm editor dialog opened from the Alarms tab.
export default {
  scenarios: {
    default: {
      async setup(window) {
        window.__novaHarnessSetup = async (window) => {
          window.localStorage.setItem('nova_clock_alarms', JSON.stringify({ alarms: [
            { time: '07:00', label: 'Wake up', days: [1, 2, 3, 4, 5], enabled: true },
            { time: '09:30', label: 'Stand-up', days: [1, 3, 5], enabled: false },
            { time: '18:45', label: '', days: [0, 6], enabled: true },
          ] }));
        };
      },
    },
    alarm: {
      async setup(window) {
        window.__novaHarnessSetup = async (window) => {
          window.localStorage.setItem('nova_clock_alarms', JSON.stringify({ alarms: [
            { time: '07:00', label: 'Wake up', days: [1, 2, 3, 4, 5], enabled: true },
            { time: '09:30', label: 'Stand-up', days: [1, 3, 5], enabled: false },
            { time: '18:45', label: '', days: [0, 6], enabled: true },
          ] }));
        };
      },
      async run(page) {
        await page.locator('nova-tab', { hasText: 'Alarm' }).click();
        await page.waitForTimeout(150);
        await page.locator('nova-button[variant="primary"]').first().click();
        await page.waitForTimeout(300);
      },
    },
  },
};
