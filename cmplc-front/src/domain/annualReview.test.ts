import { describe, expect, it } from "vitest";
import { addMonthsClamped, getAnnualReviewStatus } from "./annualReview";
import type { AnnualReviewRecord, Certificate, CertificateType } from "../types";

const type: CertificateType = {
  id: 1,
  name: "测试类型",
  kind: "",
  default_validity_months: null,
  reminder_days: 90,
  annual_review_enabled: true,
  annual_review_interval_months: 12,
  annual_review_reminder_days: 90,
};

const certificate = (overrides: Partial<Certificate> = {}): Certificate => ({
  id: 10,
  name: "测试证书",
  number: "TEST-10",
  type_id: 1,
  category: "整车认证",
  issue_date: "2025-01-15",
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

describe("annual review schedule", () => {
  it("respects disabled inherited and custom policies", () => {
    expect(getAnnualReviewStatus(certificate(), { ...type, annual_review_enabled: false }, [], new Date(2025, 0, 1)).kind).toBe("disabled");
    expect(getAnnualReviewStatus(certificate({ annual_review_policy: "disabled" }), type, [], new Date(2025, 0, 1)).kind).toBe("disabled");
    const custom = getAnnualReviewStatus(certificate({
      annual_review_policy: "custom",
      annual_review_anchor_date: "2025-02-01",
      annual_review_interval_months: 6,
      annual_review_reminder_days: 30,
    }), type, [], new Date(2025, 6, 15));
    expect(custom.nextDueDate).toBe("2025-08-01");
    expect(custom.kind).toBe("due_soon");
  });

  it("reports missing issue date and exact reminder boundaries", () => {
    expect(getAnnualReviewStatus(certificate({ issue_date: null }), type, [], new Date(2025, 0, 1)).kind).toBe("missing_date");
    expect(getAnnualReviewStatus(certificate(), type, [], new Date(2025, 9, 17)).kind).toBe("due_soon");
    expect(getAnnualReviewStatus(certificate(), type, [], new Date(2026, 0, 16)).kind).toBe("overdue");
  });

  it("clamps month ends and leap days", () => {
    expect(addMonthsClamped("2025-01-31", 1)).toBe("2025-02-28");
    expect(addMonthsClamped("2024-02-29", 12)).toBe("2025-02-28");
  });

  it("keeps the due-date cadence after a late completion", () => {
    const records: AnnualReviewRecord[] = [{
      id: 1,
      certificate_id: 10,
      scheduled_due_date: "2026-01-15",
      completed_date: "2026-03-20",
      notes: null,
    }];
    const status = getAnnualReviewStatus(certificate(), type, records, new Date(2026, 3, 1));
    expect(status.nextDueDate).toBe("2027-01-15");
  });
});
