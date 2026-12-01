import { describe, expect, it } from "vitest";
import { EMARK_COMPONENT_DETAIL_OPTIONS, ROPS_KIND_OPTIONS } from "../constants";
import { normalizeRopsKind, ROPS_COMPONENT_TYPE_NAME } from "./rops";

describe("ROPS kind options and legacy normalization", () => {
  it("uses clean CODE options without parenthetical descriptions for both ROPS and emark ROPS", () => {
    expect(ROPS_KIND_OPTIONS).toEqual(["CODE 4", "CODE 6", "CODE 7"]);
    expect(EMARK_COMPONENT_DETAIL_OPTIONS[ROPS_COMPONENT_TYPE_NAME]).toEqual(["CODE 4", "CODE 6", "CODE 7"]);
  });

  it("normalizes legacy parenthetical ROPS values", () => {
    expect(normalizeRopsKind("CODE 4(安全架)")).toBe("CODE 4");
    expect(normalizeRopsKind("CODE 4(驾驶室)")).toBe("CODE 4");
    expect(normalizeRopsKind("CODE 6(窄轮距前置安全架)")).toBe("CODE 6");
    expect(normalizeRopsKind("CODE 7(窄轮距安全架)")).toBe("CODE 7");
    expect(normalizeRopsKind("CODE 4（驾驶室）")).toBe("CODE 4");
    expect(normalizeRopsKind("CODE 7")).toBe("CODE 7");
    expect(normalizeRopsKind("")).toBe("");
    expect(normalizeRopsKind(null)).toBe("");
  });
});
