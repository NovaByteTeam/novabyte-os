// Vendor lit-html and @preact/signals-core as one ES module bundle each,
// packed as system libraries like the rest of js/libraries. The sources
// stay devDependencies; the bundles are committed artifacts, rebuilt only
// by this script:
//   node tools/vendor-bundles.mjs
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tools = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(tools, '..');

// lit-html 3 keeps `if` and friends as separate directive modules; the
// bundle carries the stable set so apps import one file and get everything.
const directives = [
  'async-append', 'async-replace', 'cache', 'choose', 'guard', 'if-defined',
  'join', 'keyed', 'live', 'map', 'range', 'ref', 'repeat',
  'template-content', 'unsafe-html', 'unsafe-mathml', 'unsafe-svg', 'until', 'when',
];

const litEntry = `
export * from 'lit-html';
export * from 'lit-html/async-directive.js';
export * from 'lit-html/directive-helpers.js';
${directives.map(d => `export * from 'lit-html/directives/${d}.js';`).join('\n')}
`;

const signalsEntry = `
export { signal, computed, effect, batch, untracked, Signal } from '@preact/signals-core';
`;

const litManifest = {
  id: 'os.lit-html',
  name: 'lit-html',
  version: '3.3.3',
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'lit-html.js',
  exports: ['html', 'svg', 'mathml', 'render', 'nothing', 'AsyncDirective', 'directive',
    'asyncAppend', 'asyncReplace', 'cache', 'choose', 'guard', 'ifDefined', 'join', 'keyed',
    'live', 'map', 'range', 'ref', 'repeat', 'templateContent', 'unsafeHTML', 'unsafeMathML',
    'unsafeSVG', 'until', 'when'],
};

const signalsManifest = {
  id: 'os.signals-core',
  name: 'signals-core',
  version: '1.15.0',
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'signals-core.js',
  exports: ['signal', 'computed', 'effect', 'batch', 'untracked', 'Signal'],
};

const common = {
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  // Vendored artifacts stay readable so reviews and stack traces make sense;
  // the sources are pinned in package.json and the bundle is committed.
  minify: false,
  legalComments: 'inline',
};

await mkdir(path.join(root, 'js', 'libraries', 'os.lit-html'), { recursive: true });
await build({
  ...common,
  stdin: { contents: litEntry, resolveDir: root, sourcefile: 'lit-html-entry.js' },
  outfile: path.join(root, 'js', 'libraries', 'os.lit-html', 'lit-html.js'),
});
await writeFile(
  path.join(root, 'js', 'libraries', 'os.lit-html', 'manifest.json'),
  JSON.stringify(litManifest, null, 2) + '\n',
);

await mkdir(path.join(root, 'js', 'libraries', 'os.signals-core'), { recursive: true });
await build({
  ...common,
  stdin: { contents: signalsEntry, resolveDir: root, sourcefile: 'signals-core-entry.js' },
  outfile: path.join(root, 'js', 'libraries', 'os.signals-core', 'signals-core.js'),
});
await writeFile(
  path.join(root, 'js', 'libraries', 'os.signals-core', 'manifest.json'),
  JSON.stringify(signalsManifest, null, 2) + '\n',
);

console.log('vendored os.lit-html and os.signals-core');
