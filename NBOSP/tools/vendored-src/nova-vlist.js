import {
  Virtualizer,
  observeElementRect,
  observeElementOffset,
  elementScroll,
} from '@tanstack/virtual-core';

// Variable-height virtual list. <nova-virtual-list> only does fixed rows, so
// this measures each rendered row and lets the virtualizer correct its
// estimate. Rows are positioned absolutely, so they must not use margins:
// the measured height would miss them.
//
// renderRow(item, index) returns a detached element. Rows are reused while
// their item object is the same, so treat items as immutable and replace
// an item to change its row.
export function createVariableList(host, options) {
  if (!(host instanceof Element)) {
    throw new TypeError('createVariableList: host must be an element');
  }
  const {
    renderRow,
    getKey = (item, index) => index,
    estimateSize = () => 64,
    overscan = 6,
    label = 'List',
    emptyText = '',
  } = options ?? {};
  if (typeof renderRow !== 'function') {
    throw new TypeError('createVariableList: renderRow is required');
  }

  let items = options.items ?? [];
  const rows = new Map();

  const scroller = document.createElement('div');
  scroller.className = 'nova-vlist';
  scroller.setAttribute('role', 'list');
  scroller.setAttribute('aria-label', label);
  // A focusable scroller gets arrow, page, Home and End scrolling for free.
  scroller.tabIndex = 0;

  const spacer = document.createElement('div');
  spacer.className = 'nova-vlist-spacer';

  const empty = document.createElement('p');
  empty.className = 'nova-vlist-empty';
  empty.setAttribute('role', 'status');

  scroller.append(spacer, empty);
  host.append(scroller);

  const config = {
    getScrollElement: () => scroller,
    // The virtualizer can ask about an index just past a shrinking list.
    estimateSize: index => (index < items.length ? estimateSize(items[index], index) : 64),
    getItemKey: index => (index < items.length ? getKey(items[index], index) : index),
    overscan,
    scrollToFn: elementScroll,
    observeElementRect,
    observeElementOffset,
    onChange: () => paint(),
  };

  const virtualizer = new Virtualizer({ ...config, count: items.length });

  function paint() {
    const live = new Set();
    spacer.style.blockSize = `${virtualizer.getTotalSize()}px`;

    for (const virtualItem of virtualizer.getVirtualItems()) {
      if (virtualItem.index >= items.length) continue;
      const item = items[virtualItem.index];

      let row = rows.get(virtualItem.key);
      if (!row || row.item !== item) {
        const element = renderRow(item, virtualItem.index);
        element.classList.add('nova-vlist-row');
        element.setAttribute('role', 'listitem');
        if (row) row.element.replaceWith(element);
        else spacer.append(element);
        row = { element, item };
        rows.set(virtualItem.key, row);
      }

      const { element } = row;
      element.dataset.index = String(virtualItem.index);
      element.setAttribute('aria-posinset', String(virtualItem.index + 1));
      element.setAttribute('aria-setsize', String(items.length));
      element.style.transform = `translateY(${virtualItem.start}px)`;
      virtualizer.measureElement(element);
      live.add(virtualItem.key);
    }

    for (const [key, row] of rows) {
      if (live.has(key)) continue;
      row.element.remove();
      rows.delete(key);
    }
    // A null node tells the virtualizer to drop measurements of removed rows.
    virtualizer.measureElement(null);

    empty.textContent = items.length === 0 ? emptyText : '';
  }

  // _didMount and _willUpdate are the hooks the framework adapters call;
  // virtual-core has no public entry point for a vanilla mount, which is
  // why the dependency is pinned exactly.
  const unmount = virtualizer._didMount();
  virtualizer._willUpdate();
  paint();

  function setItems(next) {
    items = next;
    virtualizer.setOptions({ ...config, count: items.length });
    virtualizer._willUpdate();
    paint();
  }

  function scrollToIndex(index, scrollOptions) {
    virtualizer.scrollToIndex(index, scrollOptions);
  }

  function destroy() {
    unmount();
    rows.clear();
    scroller.remove();
  }

  return Object.freeze({ element: scroller, setItems, scrollToIndex, destroy });
}
