import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tools = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(tools, '..');
const librariesRoot = path.join(root, 'js', 'libraries');
const outputPath = path.resolve(root, '..', 'docs', 'reference', 'system-libraries.md');

const descriptions = {
  'os.date-time-popup': 'Native date and time popup helpers for app inputs.',
  'os.lit-html': 'HTML templates and rendering directives for app interfaces.',
  'os.lucide': 'Lucide icon data and helpers for rendering SVG icons.',
  'os.nitpicky-md': 'Markdown parsing, diagnostics, and sanitized HTML rendering.',
  'os.nova-charts': 'The `<nova-chart>` data visualization element ([guide](../ui/nova-charts.md)).',
  'os.nova-rich-text': 'The `<nova-rich-text>` editor element ([guide](../ui/nova-rich-text.md)).',
  'os.nova-store': 'Helpers for binding reactive state to element lifecycles.',
  'os.nova-ui': 'NovaByte UI components, design tokens, and helpers ([guide](../ui/nova-ui/index.md)).',
  'os.nova-vlist': 'Variable-height virtual lists for large collections.',
  'os.papaparse': 'CSV parsing and generation.',
  'os.select-popup': 'Native select popup helpers for app controls.',
  'os.signals-core': 'Signals, computed values, and effects for reactive state.',
  'os.temporal-fmt': 'Temporal-based formatting, parsing, arithmetic, and calendar utilities.',
  'os.zod': 'Runtime schema validation and typed parsing.',
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function generate() {
  const catalog = JSON.parse(await readFile(
    path.join(librariesRoot, 'novalib-manifest.json'),
    'utf8',
  ));
  assert(Array.isArray(catalog), 'novalib-manifest.json must contain an array');

  const libraries = await Promise.all(catalog
    .filter(entry => entry.systemOnly === false)
    .map(async entry => {
      const manifestPath = path.join(librariesRoot, entry.id, 'manifest.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      assert(manifest.id === entry.id, `Library id mismatch in ${manifestPath}`);
      assert(manifest.api === entry.api, `Library API mismatch in ${manifestPath}`);
      assert(typeof manifest.name === 'string', `Library name missing in ${manifestPath}`);
      assert(typeof manifest.version === 'string', `Library version missing in ${manifestPath}`);
      return { ...manifest, description: descriptions[entry.id] ?? 'Shared library for app use.' };
    }));

  libraries.sort((a, b) => a.id.localeCompare(b.id));
  const rows = libraries.map(library =>
    `| \`${library.id}\` | ${library.name} | ${library.description} | ${library.version} | ${library.api} |`);

  return [
    '# System libraries available to apps',
    '',
    'This catalog is generated from the shipped library manifests and the',
    '`novalib-manifest.json` app-availability flags. It lists only libraries',
    'that third-party apps may declare; system-only libraries are excluded.',
    '',
    'Declare a library in the app manifest `uses` array with its listed API',
    'version. The package version below is informational; app manifests pin the',
    'API version, not the package version.',
    '',
    '| Library id | Package | What it provides | Package version | API |',
    '|---|---|---|---:|---:|',
    ...rows,
    '',
    'Regenerate after changing library manifests with `npm run docs:libraries`',
    'from `NBOSP`. Check for stale generated output with',
    '`npm run docs:libraries:check`.',
    '',
  ].join('\n');
}

const generated = await generate();
if (process.argv.includes('--check')) {
  let current;
  try {
    current = await readFile(outputPath, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  assert(current === generated, 'System library docs are stale; run npm run docs:libraries');
  console.log('System library docs are up to date.');
} else {
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, generated);
  console.log(`Generated ${path.relative(root, outputPath)}.`);
}
