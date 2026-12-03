const PAGE_SIZE = 500;
const MAX_FILES = 5000;

export function queryAllFiles(type, mediaStore, files) {
  if (typeof mediaStore?.query !== 'function') {
    throw new Error('NovaByte MediaStore is unavailable');
  }

  const found = [];
  for (let offset = 0; offset < MAX_FILES; offset += PAGE_SIZE) {
    const page = mediaStore.query({ type, limit: PAGE_SIZE, offset });
    if (!Array.isArray(page)) throw new Error('NovaByte MediaStore returned an invalid page');
    found.push(...page.map(item => files?.get?.(item.id) || {
      ...item,
      type: 'file',
      content: null,
      parentId: null,
    }));
    if (page.length < PAGE_SIZE) break;
  }
  return found;
}
