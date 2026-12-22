import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const omitted = new Set((process.env.npm_config_omit ?? '').split(',').filter(Boolean));
if (process.env.npm_config_production === 'true' || omitted.has('dev')) {
  console.log('[vendor] Keeping committed bundles; npm omitted development dependencies.');
  process.exit(0);
}

const esbuildPackage = path.join(root, 'node_modules', 'esbuild', 'package.json');
if (!existsSync(esbuildPackage)) {
  throw new Error('Cannot rebuild vendored libraries: run npm install with development dependencies.');
}

await import('./vendor-bundles.mjs');
