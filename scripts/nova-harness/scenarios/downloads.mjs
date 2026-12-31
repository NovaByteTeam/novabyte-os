// Downloads: a list with one item per status, and the empty state.
export default {
  scenarios: {
    default: {
      async setup(window) {
        window.__novaHarnessSetup = async (window) => {
          const now = Date.now();
          window.Downloads = {
            items: [
              { id: 'd1', name: 'NovaByte-3.0.2-linux-x64.tar.gz', url: 'https://novabyte.test/get/NovaByte-3.0.2-linux-x64.tar.gz', size: 84213210, ts: now - 3600_000, status: 'done' },
              { id: 'd2', name: 'wallpaper-nord.zip', url: 'https://example.test/wallpapers/nord.zip', size: 2408003, ts: now - 7200_000, status: 'done' },
              { id: 'd3', name: 'sample-track.mp3', url: 'https://example.test/audio/sample-track.mp3', size: 5300000, ts: now, status: 'downloading' },
              { id: 'd4', name: 'broken-link.iso', url: 'https://example.test/missing/broken-link.iso', size: 0, ts: now - 86_400_000, status: 'failed' },
            ],
            getAll() { return this.items; },
            subscribe() { return () => {}; },
            remove(id) { this.items = this.items.filter(item => item.id !== id); },
            clearCompleted() { this.items = this.items.filter(item => item.status !== 'done'); },
          };
        };
      },
    },
    empty: {
      async setup(window) {
        window.__novaHarnessSetup = async (window) => {
          window.Downloads = { getAll: () => [], subscribe() { return () => {}; } };
        };
      },
    },
  },
};
