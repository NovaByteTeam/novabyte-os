'use strict';

// nova-layout worklet (os.nova-ui). Loaded by nova-ui.js with
// CSS.layoutWorklet.addModule() when the engine ships the CSS Layout API
// (--enable-blink-features=CSSLayoutAPI in NBOSP/package.json). This is a
// plain packaged ES module: no eval, no imports, no dynamic code — nothing
// a strict app CSP (script-src 'self' blob:) would reject.
//
// Kept deliberately cheap. The worklet spec warns that layout() runs on the
// hot path, so the three shapes below do linear passes only and never
// measure more than once per child.
//
// Container shapes via --nova-layout-type on the <nova-layout> element:
//   flow        vertical stack with --nova-layout-gap between children
//   circular    children placed on a circle around the container centre
//   equal-width every child gets the same slice of the inline size

registerLayout('nova-layout', class {
  static get inputProperties() {
    return ['--nova-layout-type', '--nova-layout-gap'];
  }

  async *layout(children, edges, constraintSpace, styleMap) {
    const type = (styleMap.get('--nova-layout-type')?.toString() ?? 'flow').trim().replace(/"/g, '') || 'flow';
    const gap = parseFloat(styleMap.get('--nova-layout-gap')) || 0;
    const availableInline = Math.max(
      (constraintSpace.fixedInlineSize ?? constraintSpace.maxInlineSize ?? 0)
        - edges.inlineStart - edges.inlineEnd,
      0,
    );

    const fragments = [];
    if (type === 'equal-width') {
      // Equal slices of the row: every child gets the same inline size, so
      // the intrinsic widths stop competing.
      const slice = children.length > 0
        ? Math.max((availableInline - gap * (children.length - 1)) / children.length, 0)
        : 0;
      let inlineOffset = 0;
      for (const child of children) {
        const fragment = await child.layoutNextFragment({ fixedInlineSize: slice });
        fragment.inlineOffset = inlineOffset;
        fragments.push(fragment);
        inlineOffset += slice + gap;
      }
      yield { childFragments: fragments };
      return;
    }

    // flow and circular measure children at the container's inline size
    // first; circular then repositions the fragments around the centre.
    for (const child of children) {
      fragments.push(await child.layoutNextFragment({ fixedInlineSize: availableInline }));
    }

    if (type === 'circular') {
      const largest = fragments.reduce(
        (max, fragment) => Math.max(max, fragment.inlineSize, fragment.blockSize),
        0,
      );
      const diameter = Math.max(availableInline, largest * 2);
      const radius = diameter / 2;
      const count = fragments.length;
      fragments.forEach((fragment, index) => {
        const angle = count > 0 ? (index / count) * 2 * Math.PI : 0;
        fragment.inlineOffset = radius + radius * Math.sin(angle) - fragment.inlineSize / 2;
        fragment.blockOffset = radius - radius * Math.cos(angle) - fragment.blockSize / 2;
      });
      yield {
        childFragments: fragments,
        blockSize: Math.max(diameter, 0),
        autoBlockSize: false,
      };
      return;
    }

    // flow: stack the fragments vertically with the gap between them.
    let blockOffset = 0;
    for (const fragment of fragments) {
      fragment.inlineOffset = 0;
      fragment.blockOffset = blockOffset;
      blockOffset += fragment.blockSize + gap;
    }
    yield {
      childFragments: fragments,
      blockSize: Math.max(blockOffset - (fragments.length > 0 ? gap : 0), 0),
      autoBlockSize: false,
    };
  }
});
