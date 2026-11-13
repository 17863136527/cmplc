import { describe, expect, it } from "vitest";
import type { Certificate, CertificateType } from "../types";
import { matchesCertificateTypeFilters, resolveCertificateCategoryForType, type CertificateTypeFilterState } from "./certificates";

const certificateTypes: CertificateType[] = [
  { id: 1, name: "欧盟emark认证", kind: "emark", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
  { id: 2, name: "ROPS OECD认证", kind: "rops", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
  { id: 3, name: "其他证书", kind: "", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
];

const createCertificate = (overrides: Partial<Certificate> = {}): Certificate => ({
  name: "测试证书",
  number: "TEST-1",
  type_id: 1,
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

const createFilterState = (overrides: Partial<CertificateTypeFilterState> = {}): CertificateTypeFilterState => ({
  selectedType: "",
  selectedEmarkCategory: "",
  selectedComponentType: "",
  selectedComponentDetail: "",
  selectedRopsKind: "",
  ...overrides,
});

describe("resolveCertificateCategoryForType", () => {
  it("defaults a generic category to an emark component certificate", () => {
    expect(resolveCertificateCategoryForType("整车认证", true)).toBe("零部件证书");
  });

  it("preserves an existing emark-specific category", () => {
    expect(resolveCertificateCategoryForType("整机证书", true)).toBe("整机证书");
    expect(resolveCertificateCategoryForType("零部件证书", true)).toBe("零部件证书");
  });

  it("returns specialized emark categories to the generic default", () => {
    expect(resolveCertificateCategoryForType("整机证书", false)).toBe("整车认证");
    expect(resolveCertificateCategoryForType("零部件证书", false)).toBe("整车认证");
  });

  it("preserves generic categories for non-emark types", () => {
    expect(resolveCertificateCategoryForType("机具认证", false)).toBe("机具认证");
  });
});

describe("matchesCertificateTypeFilters", () => {
  it("shows all types when no certificate type is selected", () => {
    expect(matchesCertificateTypeFilters(createCertificate({ type_id: 3 }), certificateTypes, createFilterState({ selectedComponentType: "灯具" }))).toBe(true);
  });

  it("treats emark by kind even when the type name was edited", () => {
    const renamedEmarkTypes: CertificateType[] = [
      { ...certificateTypes[0], name: "欧盟e-mark认证" },
      certificateTypes[1],
      certificateTypes[2],
    ];
    const lamp = createCertificate({ type_id: 1, category: "零部件证书", component_type: "灯具", component_detail: "前照灯" });
    expect(matchesCertificateTypeFilters(lamp, renamedEmarkTypes, createFilterState({ selectedType: "1", selectedEmarkCategory: "零部件证书", selectedComponentType: "灯具", selectedComponentDetail: "前照灯" }))).toBe(true);
  });

  it("filters EMark certificates through category, component and detail", () => {
    const lamp = createCertificate({ component_type: "灯具", component_detail: "前照灯" });
    const rearLamp = createCertificate({ component_type: "灯具", component_detail: "后照灯" });
    const whole = createCertificate({ category: "整机证书", component_type: null, component_detail: null });

    expect(matchesCertificateTypeFilters(lamp, certificateTypes, createFilterState({ selectedType: "1", selectedEmarkCategory: "零部件证书", selectedComponentType: "灯具", selectedComponentDetail: "前照灯" }))).toBe(true);
    expect(matchesCertificateTypeFilters(rearLamp, certificateTypes, createFilterState({ selectedType: "1", selectedEmarkCategory: "零部件证书", selectedComponentType: "灯具", selectedComponentDetail: "前照灯" }))).toBe(false);
    expect(matchesCertificateTypeFilters(whole, certificateTypes, createFilterState({ selectedType: "1", selectedEmarkCategory: "零部件证书" }))).toBe(false);
    expect(matchesCertificateTypeFilters(whole, certificateTypes, createFilterState({ selectedType: "1", selectedEmarkCategory: "整机证书" }))).toBe(true);
  });

  it("does not guess historical generic categories", () => {
    const legacyComponent = createCertificate({ category: "零部件认证", component_type: "灯具" });
    expect(matchesCertificateTypeFilters(legacyComponent, certificateTypes, createFilterState({ selectedType: "1", selectedEmarkCategory: "零部件证书" }))).toBe(false);
  });

  it("filters ROPS OECD certificates by ROPS kind and leaves other types unbranched", () => {
    const rops = createCertificate({ type_id: 2, category: "整车认证", rops_kind: "CODE 4(安全架)" });
    const otherRops = createCertificate({ type_id: 2, category: "整车认证", rops_kind: "CODE 7(窄轮距安全架)" });
    const otherType = createCertificate({ type_id: 3, category: "零部件认证", component_type: "灯具" });

    expect(matchesCertificateTypeFilters(rops, certificateTypes, createFilterState({ selectedType: "2", selectedRopsKind: "CODE 4(安全架)" }))).toBe(true);
    expect(matchesCertificateTypeFilters(otherRops, certificateTypes, createFilterState({ selectedType: "2", selectedRopsKind: "CODE 4(安全架)" }))).toBe(false);
    expect(matchesCertificateTypeFilters(otherType, certificateTypes, createFilterState({ selectedType: "3", selectedRopsKind: "CODE 4(安全架)" }))).toBe(true);
  });
});
