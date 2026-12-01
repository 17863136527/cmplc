import { describe, expect, it } from "vitest";
import {
  extractCertificateEntriesFromText,
  isMultiEntryOrTableInput,
  matchSubordinateCertificates,
  parseEmarkNumber,
} from "./emarkNumberMatch";
import type { Certificate } from "../types";

const makeCert = (overrides: Partial<Certificate>): Certificate => ({
  id: 1,
  name: "测试零部件",
  number: "e24*76/2014*3301*01",
  type_id: 2,
  type_name: "欧盟emark认证",
  type_kind: "emark",
  category: "零部件证书",
  issue_date: null,
  expiry_date: null,
  annual_review_policy: "inherit",
  annual_review_anchor_date: null,
  annual_review_interval_months: null,
  annual_review_reminder_days: null,
  file_path: null,
  file_name: null,
  notes: null,
  ...overrides,
});

describe("parseEmarkNumber", () => {
  it("parses EU small-e 4-part, 5-part, and extension-omitted numbers", () => {
    const p1 = parseEmarkNumber("e24*76/2014*3301*01");
    expect(p1.kind).toBe("eu_e");
    expect(p1.country).toBe("24");
    expect(p1.regulation).toBe("76/2014");
    expect(p1.approvalCoreNoZero).toBe("3301");
    expect(p1.extension).toBe("01");

    const p2 = parseEmarkNumber("e1*2015/208*2018/829*00123*02");
    expect(p2.kind).toBe("eu_e");
    expect(p2.country).toBe("1");
    expect(p2.regulation).toBe("2015/208");
    expect(p2.amendment).toBe("2018/829");
    expect(p2.approvalCoreNoZero).toBe("123");
    expect(p2.extension).toBe("02");

    const p3 = parseEmarkNumber("e24*76/2014*3301");
    expect(p3.approvalCoreNoZero).toBe("3301");
    expect(p3.extension).toBeNull();
  });

  it("parses UNECE big-E certificate and approval mark formats", () => {
    const p1 = parseEmarkNumber("E4*43R01/06*1234*02");
    expect(p1.kind).toBe("unece_E");
    expect(p1.country).toBe("4");
    expect(p1.regulation).toBe("43r");
    expect(p1.amendment).toBe("01/06");
    expect(p1.approvalCoreNoZero).toBe("1234");
    expect(p1.extension).toBe("02");

    const p2 = parseEmarkNumber("(E4) 43R-011234");
    expect(p2.kind).toBe("unece_E");
    expect(p2.country).toBe("4");
    expect(p2.regulation).toBe("43r");
    expect(p2.amendment).toBe("01");
    expect(p2.approvalCoreNoZero).toBe("1234");

    const p3 = parseEmarkNumber("E4 106R-000512 Ext.01");
    expect(p3.country).toBe("4");
    expect(p3.regulation).toBe("106r");
    expect(p3.approvalCoreNoZero).toBe("512");
    expect(p3.extension).toBe("01");

    const p4 = parseEmarkNumber("43R-011234");
    expect(p4.country).toBeNull();
    expect(p4.regulation).toBe("43r");
    expect(p4.approvalCoreNoZero).toBe("1234");
  });
});

describe("matchSubordinateCertificates", () => {
  const certs = [
    makeCert({ id: 1, name: "前照灯", number: "e24*76/2014*3301*01", component_type: "灯具", manufacturer: "雷沃灯具" }),
    makeCert({ id: 2, name: "前挡风玻璃", number: "E4*43R01/06*1234*01", component_type: "玻璃", manufacturer: "福耀" }),
    makeCert({ id: 3, name: "农用轮胎", number: "E4*106R00/18*00512*00", component_type: "轮胎" }),
    makeCert({ id: 4, name: "制动系统", number: "e1*2015/208*00123*00", component_type: "发动机" }),
    makeCert({ id: 5, name: "整机证书", number: "e24*167/2013*00001*00", category: "整机证书" }),
  ];

  it("matches EU small-e certificates across different extension and amendment versions", () => {
    const extMatches = matchSubordinateCertificates("e24*76/2014*3301*02", certs);
    expect(extMatches[0].certificate.id).toBe(1);
    expect(extMatches[0].matchKind).toBe("version");
    expect(extMatches[0].reasonLabel).toContain("*02 ↔ *01");

    const amendMatches = matchSubordinateCertificates("e1*2015/208*2018/829*123*03", certs);
    expect(amendMatches[0].certificate.id).toBe(4);
    expect(amendMatches[0].matchKind).toBe("version");
  });

  it("matches UNECE big-E certificates across extension, supplement, and approval mark short forms", () => {
    const markMatches = matchSubordinateCertificates("(E4) 43R-011234", certs);
    expect(markMatches[0].certificate.id).toBe(2);
    expect(markMatches[0].matchKind).toBe("version");

    const shortNoCountry = matchSubordinateCertificates("43R-011234", certs);
    expect(shortNoCountry[0].certificate.id).toBe(2);
    expect(shortNoCountry[0].matchKind).toBe("regulation_core");

    const tireExt = matchSubordinateCertificates("E4 106R-000512 Ext.01", certs);
    expect(tireExt[0].certificate.id).toBe(3);
    expect(tireExt[0].matchKind).toBe("version");
  });

  it("supports partial number and Chinese name/manufacturer search while excluding whole certificates", () => {
    expect(matchSubordinateCertificates("3301", certs)[0].certificate.id).toBe(1);
    expect(matchSubordinateCertificates("福耀", certs)[0].certificate.id).toBe(2);
    expect(matchSubordinateCertificates("e24*167/2013*00001*00", certs)).toEqual([]);
  });
});

describe("extractCertificateEntriesFromText (copied whole-machine component tables)", () => {
  it("extracts E/e-mark numbers from pasted Excel/PDF tables and infers component types", () => {
    const pastedTable = [
      "序号\t部件名称\t证书编号\t生产厂家\t有效期",
      "1\t前照灯 Headlamp\te24*76/2014*3301*02\t某灯具厂\t2029-01-01",
      "2\t前挡风玻璃 Windscreen\tE4*43R01/08*1234*02\t福耀玻璃\t长期",
      "3. 轮胎 Tyre 14.9R24: E4 106R-000512 Ext.01 / e24*54/2014*8801*01",
      "4. 驾驶员座椅 (Seat)  e24*25/2014*1501*01 (Ext.02)",
    ].join("\n");

    expect(isMultiEntryOrTableInput(pastedTable)).toBe(true);
    const extracted = extractCertificateEntriesFromText(pastedTable);
    expect(extracted).toEqual([
      { number: "e24*76/2014*3301*02", inferredComponentType: "灯具" },
      { number: "E4*43R01/08*1234*02", inferredComponentType: "玻璃" },
      { number: "E4 106R-000512 Ext.01", inferredComponentType: "轮胎" },
      { number: "e24*54/2014*8801*01", inferredComponentType: "轮胎" },
      { number: "e24*25/2014*1501*01 (Ext.02)", inferredComponentType: "座椅" },
    ]);
  });

  it("keeps plain non-emark codes working and strips leading list numbers", () => {
    expect(extractCertificateEntriesFromText("1. OECD-ROPS-4-2502")).toEqual([
      { number: "OECD-ROPS-4-2502", inferredComponentType: "翻车保护结构(ROPS)" },
    ]);
    expect(isMultiEntryOrTableInput("e24*76/2014*3301*01")).toBe(false);
  });

  it("handles spaces around asterisks without truncating and keeps plain codes on mixed lines", () => {
    const entries = extractCertificateEntriesFromText("e24*76/2014*3301 * 02\tOECD-ROPS-4-2502");
    expect(entries.map((item) => item.number)).toEqual([
      "e24*76/2014*3301*02",
      "OECD-ROPS-4-2502",
    ]);
  });

  it("does not misclassify distinct UNECE approvals as version matches when series segment is omitted", () => {
    const a = parseEmarkNumber("E4*43R*1234*02");
    const b = parseEmarkNumber("E4*43R*5678*02");
    expect(a.approvalCoreNoZero).toBe("1234");
    expect(a.extension).toBe("02");
    expect(b.approvalCoreNoZero).toBe("5678");
    expect(b.extension).toBe("02");

    const matches = matchSubordinateCertificates("E4*43R*1234*02", [
      makeCert({ id: 501, name: "不同玻璃", number: "E4*43R*5678*02", component_type: "玻璃" }),
    ]);
    expect(matches.some((m) => m.matchKind === "version" || m.score >= 85)).toBe(false);
  });
});
