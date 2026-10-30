export const DEFAULT_PAGE_SIZE = 100;

export const getPageCount = (totalItems: number, pageSize = DEFAULT_PAGE_SIZE) =>
  Math.max(1, Math.ceil(Math.max(0, totalItems) / Math.max(1, pageSize)));

export const clampPage = (page: number, totalItems: number, pageSize = DEFAULT_PAGE_SIZE) =>
  Math.min(Math.max(1, Math.trunc(page) || 1), getPageCount(totalItems, pageSize));

export const paginateItems = <T>(items: T[], page: number, pageSize = DEFAULT_PAGE_SIZE) => {
  const safePage = clampPage(page, items.length, pageSize);
  const start = (safePage - 1) * pageSize;
  return items.slice(start, start + pageSize);
};

export const mergeSubsetOrder = <T extends { id?: number }>(
  allItems: T[],
  subsetItems: T[],
  sourceIndex: number,
  targetIndex: number,
) => {
  const reorderedSubset = [...subsetItems];
  const [draggedItem] = reorderedSubset.splice(sourceIndex, 1);
  if (!draggedItem) return [];
  reorderedSubset.splice(targetIndex, 0, draggedItem);

  const subsetIds = new Set(
    subsetItems.map((item) => item.id).filter((id): id is number => typeof id === "number"),
  );
  let subsetCursor = 0;

  return allItems
    .map((item) => {
      if (typeof item.id !== "number") return null;
      if (!subsetIds.has(item.id)) return item.id;
      const nextItem = reorderedSubset[subsetCursor++];
      return typeof nextItem?.id === "number" ? nextItem.id : item.id;
    })
    .filter((id): id is number => typeof id === "number");
};
