// Terminal (web shell): the welcome screen, then a few commands.
async function setup(window) {
  window.__novaHarnessSetup = async (window) => {
    const { createMemoryFs } = await import('/harness/stubs.js');
    const fs = createMemoryFs({ specialFolders: { desktop: 'desktop', documents: 'documents', pictures: 'pictures' } });
    for (const [id, name] of [['desktop', 'Desktop'], ['documents', 'Documents'], ['pictures', 'Pictures']]) {
      fs.files.set(id, { id, parentId: fs.rootId, name, type: 'folder', modified: Date.now() });
    }
    await fs.createFile('documents', 'notes.md', '# Notes\n- ship NovaUI\n', 'text/markdown');
    await fs.createFile('documents', 'todo.txt', 'convert the terminal\n', 'text/plain');
    await fs.createFile('pictures', 'wallpaper-nord.png', new Uint8Array(20480), 'image/png');
    fs.getPath = () => '/';
    window.FS = fs;
  };
}

async function run(page, commands) {
  const input = page.locator('input.shell-input');
  await input.click();
  for (const command of commands) {
    await page.keyboard.type(command, { delay: 15 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }
}

export default {
  scenarios: {
    default: {
      setup,
      async run(page) {
        await run(page, ['ls', 'help']);
      },
    },
    neofetch: {
      setup,
      async run(page) {
        await run(page, ['cd Documents', 'ls -la', 'echo "Hello from NovaByte" > greeting.txt', 'cat greeting.txt', 'neofetch']);
      },
    },
  },
};
