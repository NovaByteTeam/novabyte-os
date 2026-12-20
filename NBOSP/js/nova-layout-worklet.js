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

  async intrinsicSizes(children, edges, styleMap) {
    const type = (styleMap.get('--nova-layout-type')?.toString() ?? 'flow').trim().replace(/"/g, '') || 'flow';
    const gap = parseFloat(styleMap.get('--nova-layout-gap')) || 0;
    const sizes = await Promise.all(children.map(child => child.intrinsicSizes()));
    const minChildSize = sizes.reduce((max, size) => Math.max(max, size.minContentSize), 0);
    const maxChildSize = sizes.reduce((max, size) => Math.max(max, size.maxContentSize), 0);
    const multiplier = type === 'circular' ? 2 : type === 'equal-width' ? children.length : 1;
    const inlineGap = type === 'equal-width' ? gap * Math.max(children.length - 1, 0) : 0;
    const inlineEdges = edges.inlineStart + edges.inlineEnd;
    return {
      minContentSize: minChildSize * multiplier + inlineGap + inlineEdges,
      maxContentSize: maxChildSize * multiplier + inlineGap + inlineEdges,
    };
  }

  async layout(children, edges, constraintSpace, styleMap) {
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
      return {
        childFragments: fragments,
        autoBlockSize: fragments.reduce((max, fragment) => Math.max(max, fragment.blockSize), 0),
      };
    }

    // Flow children fill the container; circular items keep their intrinsic
    // widths so they can be positioned without overlapping.
    if (type === 'circular') {
      const sizes = await Promise.all(children.map(child => child.intrinsicSizes()));
      for (let index = 0; index < children.length; index += 1) {
        fragments.push(await children[index].layoutNextFragment({
          fixedInlineSize: sizes[index].maxContentSize,
        }));
      }

      const largest = fragments.reduce(
        (max, fragment) => Math.max(max, fragment.inlineSize, fragment.blockSize),
        0,
      );
      const diameter = Math.max(availableInline, largest * 2);
      const radius = Math.max((diameter - largest) / 2, 0);
      const count = fragments.length;
      fragments.forEach((fragment, index) => {
        const angle = count > 0 ? (index / count) * 2 * Math.PI : 0;
        fragment.inlineOffset = diameter / 2 + radius * Math.sin(angle) - fragment.inlineSize / 2;
        fragment.blockOffset = diameter / 2 - radius * Math.cos(angle) - fragment.blockSize / 2;
      });
      return {
        childFragments: fragments,
        autoBlockSize: Math.max(diameter, 0),
      };
    }

    for (const child of children) {
      fragments.push(await child.layoutNextFragment({ fixedInlineSize: availableInline }));
    }

    // flow: stack the fragments vertically with the gap between them.
    let blockOffset = 0;
    for (const fragment of fragments) {
      fragment.inlineOffset = 0;
      fragment.blockOffset = blockOffset;
      blockOffset += fragment.blockSize + gap;
    }
    return {
      childFragments: fragments,
      autoBlockSize: Math.max(blockOffset - (fragments.length > 0 ? gap : 0), 0),
    };
  }
});
