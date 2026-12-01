import { describe, expect, it } from "vitest";
import { PLATFORMS } from "../constants";
import {
  canonicalPlatformName,
  certificateHasPlatform,
  getPlatformAliasTarget,
  mergePlatformOptions,
  parsePlatformList,
  serializePlatformList,
} from "./platforms";

describe("platforms utilities", () => {
  it("contains updated default platform list without legacy M6000及以上", () => {
    expect(PLATFORMS).not.toContain("M6000及以上");
    expect(PLATFORMS).toEqual(expect.arrayContaining(["M6000", "M7000", "M8000", "E8000", "F3000"]));
  });

  it("normalizes legacy M6000及以上 alias (case-insensitively) and deduplicates against catalog", () => {
    expect(canonicalPlatformName(" M6000及以上 ")).toBe("M6000");
    expect(canonicalPlatformName("m6000及以上")).toBe("M6000");
    expect(getPlatformAliasTarget("m6000及以上")).toBe("M6000");
    expect(parsePlatformList("P4000、M6000及以上,m6000", ["P4000", "M6000"])).toEqual(["P4000", "M6000"]);
    expect(serializePlatformList(["m6000及以上", "m6000", "F3000"], ["M6000", "F3000"])).toBe("M6000、F3000");
    expect(mergePlatformOptions(["M6000", "P1000"], ["m6000", "Custom1"])).toEqual(["M6000", "P1000", "Custom1"]);
    expect(certificateHasPlatform("P4000、m6000及以上", "M6000")).toBe(true);
    expect(certificateHasPlatform("m6000", "M6000")).toBe(true);
  });
});
