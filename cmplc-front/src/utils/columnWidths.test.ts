import { describe, expect, it } from "vitest";
import { calculateColumnMinimum } from "./columnWidths";

const measureByLength = (text: string) => text.length * 10;

describe("calculateColumnMinimum", () => {
  it("uses the header when it is wider than every value", () => {
    expect(calculateColumnMinimum({
      header: "法规分类",
      values: ["整车", "机具"],
      measureText: measureByLength,
    })).toBe(80);
  });

  it("includes content adornment for protected badge columns", () => {
    expect(calculateColumnMinimum({
      header: "类型",
      values: ["欧盟emark认证", "ROPS OECD认证"],
      contentAdornment: 18,
      measureText: measureByLength,
    })).toBe(160);
  });

  it("never returns less than the configured floor", () => {
    expect(calculateColumnMinimum({
      header: "短",
      values: [],
      floor: 96,
      measureText: measureByLength,
    })).toBe(96);
  });
});
