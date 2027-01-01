// Vendor lit-html, @preact/signals-core and lucide as one ES module bundle each,
// packed as system libraries like the rest of js/libraries. The source
// packages stay devDependencies; the bundles are rebuilt after install or
// explicitly with:
//   node tools/vendor-bundles.mjs
import { build } from 'esbuild';
import { icons as lucideIcons } from 'lucide';
import * as nitpickyMd from 'nitpicky-md';
import * as temporalFmt from 'temporal-fmt';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tools = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(tools, '..');

async function installedVersion(name) {
  const packagePath = path.join(root, 'node_modules', ...name.split('/'), 'package.json');
  const manifest = JSON.parse(await readFile(packagePath, 'utf8'));
  if (typeof manifest.version !== 'string') {
    throw new Error(`Installed package ${name} has no version in ${packagePath}`);
  }
  return manifest.version;
}

const versions = Object.fromEntries(await Promise.all([
  'lit-html',
  '@preact/signals-core',
  'lucide',
  '@tiptap/core',
  '@tiptap/starter-kit',
  '@tiptap/pm',
  'uplot',
  '@tanstack/virtual-core',
  'temporal-fmt',
  'zod',
  'nitpicky-md',
  'dompurify',
  'papaparse',
].map(async name => [name, await installedVersion(name)])));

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

const temporalEntry = `export * from 'temporal-fmt';`;

const zodEntry = `export { z, ZodError } from 'zod';`;

const nitpickyExports = Object.keys(nitpickyMd)
  .filter(name => name !== 'render' && name !== 'renderNode');
const markdownEntry = `
export { ${nitpickyExports.join(', ')} } from 'nitpicky-md';
import { render as renderMarkdown } from 'nitpicky-md';
import createDOMPurify from 'dompurify';

const purifier = createDOMPurify(globalThis.window);

export function renderSafeMarkdown(markdown, options = {}) {
  if (typeof markdown !== 'string') throw new TypeError('markdown must be a string');
  return purifier.sanitize(renderMarkdown(markdown, options));
}

export function sanitizeHtml(html) {
  if (typeof html !== 'string') throw new TypeError('html must be a string');
  return purifier.sanitize(html);
}
`;

const papaParseEntry = `
import Papa from 'papaparse';

export const parse = Papa.parse;
export const unparse = Papa.unparse;
`;

// Keep Lucide's icon nodes as inert JSON data so importing this library does
// not eagerly construct thousands of arrays and objects.
const lucideDataParts = [];
const lucideIndex = Object.create(null);
const lucideOffsets = new Map();
let lucideOffset = 0;
for (const [name, iconNode] of Object.entries(lucideIcons)) {
  let offset = lucideOffsets.get(iconNode);
  if (offset === undefined) {
    const record = JSON.stringify(iconNode);
    offset = lucideOffset;
    lucideOffsets.set(iconNode, offset);
    lucideDataParts.push(record);
    lucideOffset += record.length + 1;
  }
  lucideIndex[name] = offset;
}

const lucideData = lucideDataParts.join('\n');
const lucideEntry = `
import { createElement, createIcons as renderIcons } from 'lucide';

const iconData = ${JSON.stringify(lucideData)};
const iconIndex = ${JSON.stringify(lucideIndex)};
const iconNames = Object.keys(iconIndex);
const iconCache = new Map();

function getIconNode(name) {
  if (!Object.hasOwn(iconIndex, name)) return undefined;
  const offset = iconIndex[name];
  if (iconCache.has(offset)) return iconCache.get(offset);
  const end = iconData.indexOf('\\n', offset);
  const iconNode = JSON.parse(iconData.slice(offset, end === -1 ? undefined : end));
  iconCache.set(offset, iconNode);
  return iconNode;
}

const icons = new Proxy(Object.create(null), {
  get(_target, name) {
    return typeof name === 'string' ? getIconNode(name) : undefined;
  },
  has(_target, name) {
    return typeof name === 'string' && Object.hasOwn(iconIndex, name);
  },
  ownKeys() {
    return iconNames;
  },
  getOwnPropertyDescriptor(_target, name) {
    if (typeof name !== 'string' || !Object.hasOwn(iconIndex, name)) return undefined;
    return { enumerable: true, configurable: true, get: () => getIconNode(name) };
  },
});

function toPascalCase(string) {
  let out = '';
  let upperNext = false;
  for (const ch of string) {
    if (ch === '-' || ch === '_' || ch <= ' ') {
      upperNext = out.length > 0;
      continue;
    }
    if (out.length === 0) out += ch.toLowerCase();
    else out += upperNext ? ch.toUpperCase() : ch;
    upperNext = false;
  }
  return out.charAt(0).toUpperCase() + out.slice(1);
}

function createIcons(options = {}) {
  const {
    icons: iconSet = {},
    nameAttr = 'data-lucide',
    attrs = {},
    root = document,
    inTemplates,
  } = options;
  const availableNames = iconSet === icons ? iconNames : Object.keys(iconSet);
  if (!availableNames.length) {
    return renderIcons({ icons: iconSet, nameAttr, attrs, root, inTemplates });
  }

  const requestedIcons = Object.create(null);
  function collectIcons(container) {
    for (const element of container.querySelectorAll(\`[\${nameAttr}]\`)) {
      const name = element.getAttribute(nameAttr);
      if (name !== null) {
        const key = toPascalCase(name);
        requestedIcons[key] = iconSet[key];
      }
    }
    if (nameAttr === 'data-lucide') {
      for (const element of container.querySelectorAll('[icon-name]')) {
        const name = element.getAttribute('icon-name');
        if (name !== null) {
          const key = toPascalCase(name);
          requestedIcons[key] = iconSet[key];
        }
      }
    }
    if (inTemplates) {
      for (const template of container.querySelectorAll('template')) {
        collectIcons(template.content);
      }
    }
  }
  collectIcons(root);

  // Lucide validates that an icon map was supplied even when there are no
  // matching placeholders. Keep that behavior without decoding an icon.
  if (!Object.keys(requestedIcons).length) requestedIcons[availableNames[0]] = undefined;
  return renderIcons({ icons: requestedIcons, nameAttr, attrs, root, inTemplates });
}

export { createElement, createIcons, icons };
`;

const litManifest = {
  id: 'os.lit-html',
  name: 'lit-html',
  version: versions['lit-html'],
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
  version: versions['@preact/signals-core'],
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'signals-core.js',
  exports: ['signal', 'computed', 'effect', 'batch', 'untracked', 'Signal'],
};

const lucideManifest = {
  id: 'os.lucide',
  name: 'lucide',
  version: versions.lucide,
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'lucide.js',
  exports: ['createElement', 'createIcons', 'icons'],
};

const temporalManifest = {
  id: 'os.temporal-fmt',
  name: 'temporal-fmt',
  version: versions['temporal-fmt'],
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'temporal-fmt.js',
  exports: Object.keys(temporalFmt),
};

const zodManifest = {
  id: 'os.zod',
  name: 'zod',
  version: versions.zod,
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'zod.js',
  exports: ['z', 'ZodError'],
};

const markdownManifest = {
  id: 'os.nitpicky-md',
  name: 'nitpicky-md',
  version: versions['nitpicky-md'],
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'nitpicky-md.js',
  exports: [...nitpickyExports, 'renderSafeMarkdown', 'sanitizeHtml'],
};

const papaParseManifest = {
  id: 'os.papaparse',
  name: 'papaparse',
  version: versions.papaparse,
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'papaparse.js',
  exports: ['parse', 'unparse'],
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

const iscBanner = names => `/*!
 * @license ISC (with MIT-licensed Feather-derived icons) — this bundle ships
 * third-party software.
 * Bundled: ${names}
 * Full license texts: js/libraries/THIRD-PARTY-NOTICES.md
 */
`;

await mkdir(path.join(root, 'js', 'libraries', 'os.lucide'), { recursive: true });
await build({
  ...common,
  stdin: { contents: lucideEntry, resolveDir: root, sourcefile: 'lucide-entry.js' },
  outfile: path.join(root, 'js', 'libraries', 'os.lucide', 'lucide.js'),
  // Every icon module repeats the same ISC line; the banner below carries it once.
  legalComments: 'none',
  banner: { js: iscBanner(`lucide ${versions.lucide}, Copyright (c) 2026 Lucide Icons and Contributors; a subset of the icons derives from Feather, MIT, Copyright (c) 2013-present Cole Bemis`) },
});
await writeFile(
  path.join(root, 'js', 'libraries', 'os.lucide', 'manifest.json'),
  JSON.stringify(lucideManifest, null, 2) + '\n',
);

// ── NovaUI heavy companions ───────────────────────────────────────────────
// <nova-rich-text> (Tiptap / ProseMirror) and <nova-chart> (uPlot + SVG).
// Unlike the two vendored bundles above, these carry our own element code:
// the entry files live in tools/vendored-src/ and are bundled verbatim, so
// the app-facing surface stays element-only (attributes and properties —
// no public signals/template/reactivity API). Library packages may only
// contain the entry .js, .css files and manifest.json, so the license
// notices ride inside the bundles (legalComments: 'inline') and in
// js/libraries/THIRD-PARTY-NOTICES.md.

const richTextManifest = {
  id: 'os.nova-rich-text',
  name: 'nova-rich-text',
  version: versions['@tiptap/core'],
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'nova-rich-text.js',
  styles: ['nova-rich-text.css'],
  exports: ['NovaRichText'],
};

const chartsManifest = {
  id: 'os.nova-charts',
  name: 'nova-charts',
  version: versions.uplot,
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'nova-charts.js',
  styles: ['nova-charts.css'],
  exports: ['NovaChart'],
};

const vlistManifest = {
  id: 'os.nova-vlist',
  name: 'nova-vlist',
  version: versions['@tanstack/virtual-core'],
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'nova-vlist.js',
  styles: ['nova-vlist.css'],
  exports: ['createVariableList'],
};

// Upstream dists carry no esbuild-recognizable legal comments, so the MIT
// notices are prepended explicitly. Full license texts live in
// js/libraries/THIRD-PARTY-NOTICES.md (committed next to the catalog; the
// packer only accepts .js/.css inside library directories).
const licenseBanner = names => `/*!
 * @license Third-party components; see js/libraries/THIRD-PARTY-NOTICES.md.
 * Bundled: ${names}
 */
`;

const richTextCss = `/* os.nova-rich-text — toolbar and editor chrome. All colours come from
   the os.nova-ui token set; the library expects the app to also load
   os.nova-ui (declare both in the manifest "uses"). */
nova-rich-text {
  display: flex;
  flex-direction: column;
  gap: var(--nova-space-4);
  min-width: 0;
  color: var(--nova-text);
  font-family: var(--nova-font);
  font-size: var(--nova-font-size);
}
.nova-rich-text-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--nova-space-2);
  padding: var(--nova-space-2);
  border: var(--nova-border-width) solid var(--nova-border);
  border-radius: var(--nova-r-control);
  background: var(--nova-bg-elevated);
}
.nova-rich-text-toolbar .nova-menu-separator {
  width: var(--nova-border-width);
  height: var(--nova-control-height);
  margin: 0 var(--nova-space-2);
  background: var(--nova-border);
}
.nova-rich-text-toolbar [data-nova-rt-active] {
  background: var(--nova-accent-muted);
  color: var(--nova-accent);
}
.nova-rich-text-toolbar [aria-pressed="false"] { font-weight: normal; }
.nova-rich-text-editor {
  min-height: var(--nova-textarea-min-height);
  padding: var(--nova-space-6);
  border: var(--nova-border-width) solid var(--nova-border);
  border-radius: var(--nova-r-control);
  background: var(--nova-bg-elevated);
  color: var(--nova-text);
  outline: 0;
  overflow-y: auto;
  line-height: var(--nova-line-height);
}
.nova-rich-text-editor .ProseMirror {
  outline: 0;
  min-height: inherit;
}
.nova-rich-text-editor p:first-child { margin-top: 0; }
.nova-rich-text-editor p:last-child { margin-bottom: 0; }
.nova-rich-text-editor pre,
.nova-rich-text-editor code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  background: var(--nova-bg-sunken);
  border-radius: var(--nova-r-control);
}
.nova-rich-text-editor pre { padding: var(--nova-space-4) var(--nova-space-5); overflow-x: auto; }
.nova-rich-text-editor code { padding: 0 var(--nova-space-2); }
.nova-rich-text-editor blockquote {
  margin: 0 0 0 var(--nova-space-5);
  padding-left: var(--nova-space-5);
  border-left: 2px solid var(--nova-border-strong);
  color: var(--nova-text-2);
}
.nova-rich-text[disabled] .nova-rich-text-editor {
  opacity: var(--nova-disabled-opacity);
  pointer-events: none;
}
`;

const chartsCss = `/* os.nova-charts — the chart body plus the uPlot chrome, restyled with the
   --nova-* token set (uPlot's own stylesheet is intentionally not shipped;
   these rules replace it). */
nova-chart {
  display: block;
  min-width: 0;
  color: var(--nova-text);
  font-family: var(--nova-font);
  font-size: var(--nova-font-size);
}
.nova-chart-body {
  position: relative;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--nova-space-4);
}
.nova-chart-svg { max-width: 100%; height: auto; }
.nova-chart-svg path[data-nova-slice-index]:focus { outline: none; }
.nova-chart-svg path[data-nova-slice-index]:focus-visible {
  outline: none;
  filter: drop-shadow(0 0 2px var(--nova-focus-ring-color));
}
.nova-chart-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--nova-space-5);
  color: var(--nova-text-2);
  font-size: var(--nova-font-size-caption);
}
.nova-chart-legend-item { display: inline-flex; align-items: center; gap: var(--nova-space-2); }
.nova-chart-legend-dot {
  width: var(--nova-space-4);
  height: var(--nova-space-4);
  border-radius: 50%;
}
/* uPlot chrome (its built-in stylesheet is replaced by token-driven rules). */
.nova-chart-body .uplot,
.nova-chart-body .uplot *,
.nova-chart-body .uplot *::before,
.nova-chart-body .uplot *::after { box-sizing: border-box; }
.nova-chart-body .uplot {
  width: min-content;
  line-height: 1.5;
  font-family: var(--nova-font);
}
.nova-chart-body .uplot .u-title { text-align: center; }
.nova-chart-body .uplot .u-wrap {
  position: relative;
  min-width: 0;
  user-select: none;
}
.nova-chart-body .uplot .u-over,
.nova-chart-body .uplot .u-under { position: absolute; }
.nova-chart-body .uplot .u-under { overflow: hidden; }
.nova-chart-body .uplot canvas {
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
}
.nova-chart-body .uplot .u-axis { position: absolute; color: var(--nova-text-2); }
.nova-chart-body .u-legend {
  margin: var(--nova-space-4) auto 0;
  border-spacing: 0;
  font-size: var(--nova-font-size-caption);
  text-align: center;
  color: var(--nova-text-2);
}
.nova-chart-body .u-legend th {
  padding: var(--nova-space-2);
  font-weight: var(--nova-font-weight-title);
}
.nova-chart-body .u-legend th > * {
  display: inline-block;
  vertical-align: middle;
}
.nova-chart-body .u-legend .u-marker {
  width: var(--nova-space-4);
  height: var(--nova-space-4);
  margin-right: var(--nova-space-2);
  background-clip: padding-box !important;
}
.nova-chart-body .u-legend.u-inline { display: block; }
.nova-chart-body .u-legend.u-inline * { display: inline-block; }
.nova-chart-body .u-legend.u-inline tr { margin-right: var(--nova-space-5); }
.nova-chart-body .u-series th { cursor: pointer; }
.nova-chart-body .u-legend .u-off > * { opacity: 0.3; }
.nova-chart-body .u-select { position: absolute; pointer-events: none; background: var(--nova-accent-muted); }
.nova-chart-body .u-cursor-x,
.nova-chart-body .u-cursor-y,
.nova-chart-body .u-cursor-pt {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
  will-change: transform;
}
.nova-chart-body .u-cursor-pt {
  border: 0 solid;
  border-radius: 50%;
  background-clip: padding-box !important;
}
.nova-chart-body .u-hz .u-cursor-x,
.nova-chart-body .u-vt .u-cursor-y {
  height: 100%;
  border-right: 1px dashed var(--nova-border-strong);
}
.nova-chart-body .u-hz .u-cursor-y,
.nova-chart-body .u-vt .u-cursor-x {
  width: 100%;
  border-bottom: 1px dashed var(--nova-border-strong);
}
.nova-chart-body .u-axis.u-off,
.nova-chart-body .u-select.u-off,
.nova-chart-body .u-cursor-x.u-off,
.nova-chart-body .u-cursor-y.u-off,
.nova-chart-body .u-cursor-pt.u-off { display: none; }
`;

const vlistCss = `/* os.nova-vlist — scroller, spacer and absolutely positioned rows. Colours
   come from the os.nova-ui token set when the app also loads it; the
   fallbacks are system colours. */
.nova-vlist {
  position: relative;
  block-size: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  /* The virtualizer corrects scroll position itself; native anchoring would fight it. */
  overflow-anchor: none;
  contain: strict;
}

.nova-vlist:focus-visible {
  outline: 2px solid var(--nova-accent, Highlight);
  outline-offset: -2px;
}

.nova-vlist-spacer {
  position: relative;
  inline-size: 100%;
}

.nova-vlist-row {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
}

.nova-vlist-empty {
  margin: 0;
  padding: 24px;
  text-align: center;
  color: var(--nova-text-muted, GrayText);
}

.nova-vlist-empty:empty {
  display: none;
}
`;

await mkdir(path.join(root, 'js', 'libraries', 'os.nova-rich-text'), { recursive: true });
await build({
  ...common,
  entryPoints: [path.join(root, 'tools', 'vendored-src', 'nova-rich-text.js')],
  outfile: path.join(root, 'js', 'libraries', 'os.nova-rich-text', 'nova-rich-text.js'),
  banner: { js: licenseBanner(`@tiptap/core ${versions['@tiptap/core']}, @tiptap/starter-kit ${versions['@tiptap/starter-kit']}, @tiptap/pm ${versions['@tiptap/pm']} (ProseMirror), Copyright (c) 2025 Tiptap GmbH / Marijn Haverbeke and others`) },
});
await writeFile(
  path.join(root, 'js', 'libraries', 'os.nova-rich-text', 'manifest.json'),
  JSON.stringify(richTextManifest, null, 2) + '\n',
);
await writeFile(
  path.join(root, 'js', 'libraries', 'os.nova-rich-text', 'nova-rich-text.css'),
  `${richTextCss}`,
);

await mkdir(path.join(root, 'js', 'libraries', 'os.nova-charts'), { recursive: true });
await build({
  ...common,
  entryPoints: [path.join(root, 'tools', 'vendored-src', 'nova-charts.js')],
  outfile: path.join(root, 'js', 'libraries', 'os.nova-charts', 'nova-charts.js'),
  banner: { js: licenseBanner(`uPlot ${versions.uplot}, Copyright (c) 2025 Leon Sorokin`) },
});
await writeFile(
  path.join(root, 'js', 'libraries', 'os.nova-charts', 'manifest.json'),
  JSON.stringify(chartsManifest, null, 2) + '\n',
);
await writeFile(
  path.join(root, 'js', 'libraries', 'os.nova-charts', 'nova-charts.css'),
  `${chartsCss}`,
);

await mkdir(path.join(root, 'js', 'libraries', 'os.nova-vlist'), { recursive: true });
await build({
  ...common,
  entryPoints: [path.join(root, 'tools', 'vendored-src', 'nova-vlist.js')],
  outfile: path.join(root, 'js', 'libraries', 'os.nova-vlist', 'nova-vlist.js'),
  banner: { js: licenseBanner(`@tanstack/virtual-core ${versions['@tanstack/virtual-core']}, Copyright (c) 2021-present Tanner Linsley`) },
});
await writeFile(
  path.join(root, 'js', 'libraries', 'os.nova-vlist', 'manifest.json'),
  JSON.stringify(vlistManifest, null, 2) + '\n',
);
await writeFile(
  path.join(root, 'js', 'libraries', 'os.nova-vlist', 'nova-vlist.css'),
  vlistCss,
);

for (const bundle of [
  { directory: 'os.temporal-fmt', filename: 'temporal-fmt.js', entry: temporalEntry, manifest: temporalManifest },
  { directory: 'os.zod', filename: 'zod.js', entry: zodEntry, manifest: zodManifest },
  { directory: 'os.nitpicky-md', filename: 'nitpicky-md.js', entry: markdownEntry, manifest: markdownManifest },
  { directory: 'os.papaparse', filename: 'papaparse.js', entry: papaParseEntry, manifest: papaParseManifest },
]) {
  const outputDirectory = path.join(root, 'js', 'libraries', bundle.directory);
  await mkdir(outputDirectory, { recursive: true });
  await build({
    ...common,
    stdin: { contents: bundle.entry, resolveDir: root, sourcefile: `${bundle.filename}.entry.js` },
    outfile: path.join(outputDirectory, bundle.filename),
    banner: {
      js: licenseBanner(
        bundle.directory === 'os.temporal-fmt'
          ? `temporal-fmt ${versions['temporal-fmt']}`
          : bundle.directory === 'os.zod'
            ? `Zod ${versions.zod}`
            : bundle.directory === 'os.nitpicky-md'
              ? `nitpicky-md ${versions['nitpicky-md']}, DOMPurify ${versions.dompurify}`
              : `Papa Parse ${versions.papaparse}`,
      ),
    },
  });
  await writeFile(
    path.join(outputDirectory, 'manifest.json'),
    JSON.stringify(bundle.manifest, null, 2) + '\n',
  );
}

// The full MIT texts for everything bundled by this script that does not
// carry an esbuild-visible license comment of its own.
const MIT_TEXT = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
const ISC_TEXT = 'Permission to use, copy, modify, and/or distribute this software for any\npurpose with or without fee is hereby granted, provided that the above\ncopyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES\nWITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF\nMERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR\nANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES\nWHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN\nACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF\nOR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.';
async function installedLicense(name, filename = 'LICENSE') {
  const licensePath = path.join(root, 'node_modules', ...name.split('/'), filename);
  return (await readFile(licensePath, 'utf8')).trim();
}

const thirdPartyNotices = `# Third-party notices for vendored bundles

The bundles under \`js/libraries/\` ship third-party software. This file
holds the license texts the bundles carry only as header comments (the
library packer accepts nothing but JavaScript, CSS and manifest.json inside
a library directory, so the full texts live here instead).

## @tiptap/core, @tiptap/starter-kit, @tiptap/pm (bundled in os.nova-rich-text)

MIT License. Copyright (c) 2025, Tiptap GmbH. The bundle also contains the
ProseMirror packages (@tiptap/pm re-exports prosemirror-view 1.44.4 and
friends), MIT License, Copyright (C) 2015-2017 by Marijn Haverbeke
<marijn@haverbeke.berlin> and others.

${MIT_TEXT}

## uPlot (bundled in os.nova-charts)

MIT License. Copyright (c) 2025, Leon Sorokin.

${MIT_TEXT}

## @tanstack/virtual-core (bundled in os.nova-vlist)

MIT License. Copyright (c) 2021-present, Tanner Linsley.

${MIT_TEXT}

## lucide (bundled in os.lucide)

ISC License. Copyright (c) 2026, Lucide Icons and Contributors.

${ISC_TEXT}

Some Lucide icons are derived from the Feather project, MIT License,
Copyright (c) 2013-present, Cole Bemis.

${MIT_TEXT}

## temporal-fmt ${versions['temporal-fmt']}

${await installedLicense('temporal-fmt')}

## Zod ${versions.zod}

${await installedLicense('zod')}

## nitpicky-md ${versions['nitpicky-md']}

${await installedLicense('nitpicky-md')}

## DOMPurify ${versions.dompurify} (Apache-2.0 option)

${await installedLicense('dompurify')}

## Papa Parse ${versions.papaparse}

${await installedLicense('papaparse')}
`;
await writeFile(
  path.join(root, 'js', 'libraries', 'THIRD-PARTY-NOTICES.md'),
  thirdPartyNotices,
);

console.log('vendored os.lit-html, os.signals-core, os.lucide, os.nova-rich-text, os.nova-charts, os.nova-vlist, os.temporal-fmt, os.zod, os.nitpicky-md and os.papaparse');
