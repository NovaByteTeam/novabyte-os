#!/usr/bin/env node
// Lists what an app links: node tools/nova-ldd.mjs <app-folder>
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// The validation library expects the OS globals; only the link table is used here.
globalThis.AppPackageKit = { AppPackage: {}, _getNxf: () => null };
const { resolveLinks } = await import('../js/libraries/os.package-validation/validation.js');

const appDir = process.argv[2];
if (!appDir) {
  console.error('usage: nova-ldd <app-folder>');
  process.exit(2);
}
const { link = [] } = JSON.parse(await readFile(path.join(appDir, 'manifest.json'), 'utf8'));
if (!Array.isArray(link)) {
  console.error('link must be an array');
  process.exit(1);
}
for (const request of link) {
  const { errors } = resolveLinks([request]);
  console.log(`${request}  => ${errors.length ? 'not found' : 'found'}`);
}
const { errors } = resolveLinks(link);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
