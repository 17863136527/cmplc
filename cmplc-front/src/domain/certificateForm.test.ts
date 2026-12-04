import { describe, expect, it } from "vitest";
import type { CertificateType } from "../types";
import { applyCertificateTypeChange, createCertificateForm, toCertificatePayload } from "./certificateForm";

const types: CertificateType[] = [
  { id: 1, name: "俄罗斯CU认证", kind: "", default_validity_months: 60, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
  { id: 2, name: "欧盟emark认证", kind: "emark", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
];

describe("certificate form pure logic", () => {
  it("uses the established default values", () => {
    expect(createCertificateForm()).toMatchObject({ category: "整车认证", is_perpetual: false, type_id: "" });
  });

  it("applies type defaults and emark category linkage", () => {
    const form = applyCertificateTypeChange(createCertificateForm(), "2", types, new Date("2026-07-11T00:00:00.000Z"));
    expect(form).toMatchObject({ category: "零部件证书", is_perpetual: true, expiry_date: "" });
  });

  it("calculates a finite default validity date", () => {
    const form = applyCertificateTypeChange(createCertificateForm(), "1", types, new Date("2026-07-11T00:00:00.000Z"));
    expect(form).toMatchObject({ issue_date: "2026-07-11", expiry_date: "2031-07-11", is_perpetual: false });
  });

  it("uses the local calendar at 00:30", () => {
    const form = applyCertificateTypeChange(createCertificateForm(), "1", types, new Date(2026, 10, 17, 0, 30));
    expect(form.issue_date).toBe("2026-11-17");
  });

  it.each([
    [new Date(2026, 0, 31, 0, 30), 1, "2026-02-28"],
    [new Date(2024, 0, 31, 0, 30), 1, "2024-02-29"],
    [new Date(2024, 1, 29, 0, 30), 12, "2025-02-28"],
  ])("clamps default validity to the target month end", (now, months, expected) => {
    const configured = [{ ...types[0], default_validity_months: months }];
    const form = applyCertificateTypeChange(createCertificateForm(), "1", configured, now);
    expect(form.expiry_date).toBe(expected);
  });

  it("keeps category and emark fields when editing an existing record", () => {
    const editing = createCertificateForm({
      name: "牌照灯证书",
      number: "E13*04806/19*0188*02",
      type_id: 2,
      category: "零部件证书",
      issue_date: "2024-01-31",
      expiry_date: null,
      annual_review_policy: "inherit",
      annual_review_anchor_date: null,
      annual_review_interval_months: null,
      annual_review_reminder_days: null,
      file_path: null,
      file_name: null,
      notes: null,
      platform: "F4000",
      manufacturer: "COBO",
      component_type: "灯具",
      component_detail: "牌照灯",
      model_type: null,
      model_variant: null,
      rops_kind: null,
      tire_code: null,
      tire_ply_rating: null,
      sort_order: null,
    });
    const form = applyCertificateTypeChange(editing, "1", types, new Date("2026-07-11T00:00:00.000Z"), true);
    expect(form).toMatchObject({
      type_id: "1",
      category: "零部件证书",
      manufacturer: "COBO",
      component_type: "灯具",
      component_detail: "牌照灯",
      issue_date: "2024-01-31",
    });
  });

  it("preserves category when editing an emark whole certificate and toggling through COC and back", () => {
    const cocType: CertificateType = {
      id: 3,
      name: "整机COC文件",
      kind: "coc",
      default_validity_months: null,
      reminder_days: 90,
      annual_review_enabled: false,
      annual_review_interval_months: 12,
      annual_review_reminder_days: 90,
    };
    const allTypes = [...types, cocType];
    const editingWhole = { ...createCertificateForm(), type_id: "2", category: "整机证书", related_component_ids: [10] };

    const viaCoc = applyCertificateTypeChange(editingWhole, "3", allTypes, new Date("2026-07-11T00:00:00.000Z"), true);
    expect(viaCoc.category).toBe("整机证书");
    expect(toCertificatePayload(viaCoc, null, null, cocType).category).toBe("");

    const backToEmark = applyCertificateTypeChange(viaCoc, "2", allTypes, new Date("2026-07-11T00:00:00.000Z"), true);
    expect(backToEmark.category).toBe("整机证书");
    expect(backToEmark.related_component_ids).toEqual([10]);
  });
});
