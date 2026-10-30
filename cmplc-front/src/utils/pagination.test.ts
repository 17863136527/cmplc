import { describe, expect, it } from "vitest";
import { clampPage, getPageCount, mergeSubsetOrder, paginateItems } from "./pagination";

describe("pagination", () => {
  const items = Array.from({ length: 235 }, (_, index) => index + 1);

  it("uses stable one-based pages", () => {
    expect(getPageCount(items.length, 100)).toBe(3);
    expect(paginateItems(items, 1, 100)).toEqual(items.slice(0, 100));
    expect(paginateItems(items, 3, 100)).toEqual(items.slice(200));
  });

  it("clamps pages after filtering or deletion", () => {
    expect(clampPage(4, 235, 100)).toBe(3);
    expect(clampPage(3, 0, 100)).toBe(1);
    expect(clampPage(0, 235, 100)).toBe(1);
  });
});

describe("mergeSubsetOrder", () => {
  it("reorders only the rendered page while preserving all other records", () => {
    const allItems = [1, 2, 3, 4, 5, 6].map((id) => ({ id }));
    const pageItems = [3, 4, 5].map((id) => ({ id }));

    expect(mergeSubsetOrder(allItems, pageItems, 0, 2)).toEqual([1, 2, 4, 5, 3, 6]);
  });

  it("returns an empty order when the source index is invalid", () => {
    expect(mergeSubsetOrder([{ id: 1 }], [{ id: 1 }], 5, 0)).toEqual([]);
  });
});
