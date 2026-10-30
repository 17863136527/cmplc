import { describe, expect, it } from "vitest";
import type { CertificateType } from "../types";
import { applyCertificateTypeChange, createCertificateForm } from "./certificateForm";

const types: CertificateType[] = [
  { id: 1, name: "俄罗斯CU认证", default_validity_months: 60, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
  { id: 2, name: "欧盟emark认证", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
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
});
