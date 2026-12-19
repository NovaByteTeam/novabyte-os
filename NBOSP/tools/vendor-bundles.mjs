// Vendor lit-html, @preact/signals-core and lucide as one ES module bundle each,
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

// lucide ships ~2,500 icons as data. Apps only need the renderer and the
// icon map: createElement(icons.Home) returns an <svg> built with DOM calls,
// and createIcons({ icons }) swaps <i data-lucide="home"> placeholders.
const lucideEntry = `
export { createElement, createIcons, icons } from 'lucide';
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

const lucideManifest = {
  id: 'os.lucide',
  name: 'lucide',
  version: '1.94.0',
  kind: 'library',
  api: 1,
  systemOnly: false,
  entry: 'lucide.js',
  exports: ['createElement', 'createIcons', 'icons'],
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
  banner: { js: iscBanner('lucide 1.94.0, Copyright (c) 2026 Lucide Icons and Contributors; a subset of the icons derives from Feather, MIT, Copyright (c) 2013-present Cole Bemis') },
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
  version: '3.35.3',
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
  version: '1.6.32',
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
  version: '3.19.17',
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
 * @license MIT — this bundle ships third-party software under the MIT license.
 * Bundled: ${names}
 * Full license texts: js/libraries/THIRD-PARTY-NOTICES.md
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
.nova-chart-body .uplot { font-family: var(--nova-font); }
.nova-chart-body .u-legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--nova-space-5);
  font-size: var(--nova-font-size-caption);
  color: var(--nova-text-2);
}
.nova-chart-body .u-legend .u-series { display: inline-flex; align-items: center; gap: var(--nova-space-2); padding: 0; }
.nova-chart-body .u-legend .u-marker { width: var(--nova-space-4); height: var(--nova-space-4); border-radius: 50%; }
.nova-chart-body .u-axis { color: var(--nova-text-2); }
.nova-chart-body .u-cursor-x,
.nova-chart-body .u-cursor-pt { pointer-events: none; }
.nova-chart-body .u-select { background: var(--nova-accent-muted); }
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
  banner: { js: licenseBanner('@tiptap/core 3.35.3, @tiptap/starter-kit 3.35.3, @tiptap/pm 3.35.3 (ProseMirror 1.44.x), Copyright (c) 2025 Tiptap GmbH / Marijn Haverbeke and others') },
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
  banner: { js: licenseBanner('uPlot 1.6.32, Copyright (c) 2025 Leon Sorokin') },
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
  banner: { js: licenseBanner('@tanstack/virtual-core 3.19.17, Copyright (c) 2021-present Tanner Linsley') },
});
await writeFile(
  path.join(root, 'js', 'libraries', 'os.nova-vlist', 'manifest.json'),
  JSON.stringify(vlistManifest, null, 2) + '\n',
);
await writeFile(
  path.join(root, 'js', 'libraries', 'os.nova-vlist', 'nova-vlist.css'),
  vlistCss,
);

// The full MIT texts for everything bundled by this script that does not
// carry an esbuild-visible license comment of its own.
const MIT_TEXT = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
const ISC_TEXT = 'Permission to use, copy, modify, and/or distribute this software for any\npurpose with or without fee is hereby granted, provided that the above\ncopyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES\nWITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF\nMERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR\nANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES\nWHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN\nACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF\nOR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.';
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
`;
await writeFile(
  path.join(root, 'js', 'libraries', 'THIRD-PARTY-NOTICES.md'),
  thirdPartyNotices,
);

console.log('vendored os.lit-html, os.signals-core, os.lucide, os.nova-rich-text, os.nova-charts and os.nova-vlist');
