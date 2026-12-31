// Gallery: pictures of very different sizes, and the lightbox over the smallest one.
export default {
  scenarios: {
    default: {
      async setup(window) {
        window.__novaHarnessSetup = async (window, harness) => {
          const sizes = [
            ['tiny-icon.png', 48, 48, '#e05555'],
            ['wide-banner.png', 320, 120, '#3fb950'],
            ['tall-poster.png', 140, 480, '#58a6ff'],
            ['big-photo.png', 1024, 1024, '#d29922'],
            ['screenshot.png', 640, 400, '#a371f7'],
          ];
          const { createMemoryFs } = await import('/harness/stubs.js');
          const fs = createMemoryFs({ specialFolders: { pictures: 'pictures', trash: 'trash' }, trashId: 'trash' });
          fs.files.set('pictures', { id: 'pictures', parentId: fs.rootId, name: 'Pictures', type: 'folder' });
          fs.files.set('trash', { id: 'trash', parentId: fs.rootId, name: 'Trash', type: 'folder' });
          window.FS = fs;
          const bytes = await new Promise(resolve => {
            const png = (w, h, colour) => {
              const canvas = document.createElement('canvas');
              canvas.width = w; canvas.height = h;
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = colour; ctx.fillRect(0, 0, w, h);
              ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = 'bold 18px sans-serif';
              ctx.fillText(`${w}x${h}`, 8, 24);
              return Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0));
            };
            resolve(sizes.map(([name, w, h, colour]) => ({ name, w, h, colour, bytes: png(w, h, colour) })));
          });
          const ids = [];
          for (const [index, image] of bytes.entries()) {
            const node = await fs.createFile('pictures', image.name, image.bytes, 'image/png');
            node.modified = Date.now() - index * 60_000;
            ids.push(node.id);
          }
          window.NovaByteMediaStore = {
            query: ({ offset }) => (offset === 0 ? ids.map(id => ({ id })) : []),
          };
          harness.imageIds = ids;
        };
      },
      async run(page) {
        await page.locator('.gallery-card').first().click();
        await page.waitForTimeout(300);
      },
    },
  },
};
