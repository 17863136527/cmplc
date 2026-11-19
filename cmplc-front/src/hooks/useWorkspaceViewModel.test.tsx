// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CertificateType } from "../types";
import { createCertificateForm, toCertificatePayload } from "../domain/certificateForm";
import { useWorkspaceViewModel } from "./useWorkspaceViewModel";

const type: CertificateType = { id: 1, name: "Renamed", kind: "emark", default_validity_months: 12, reminder_days: 1, annual_review_enabled: true, annual_review_interval_months: 12, annual_review_reminder_days: 1 };
const certificate = (id: number) => ({
  ...toCertificatePayload({ ...createCertificateForm(), name: `T${id}`, number: `T${id}`, type_id: "1", category: "零部件证书", component_type: "轮胎", tire_code: "TEST", tire_ply_rating: "8", issue_date: "2025-11-17", expiry_date: "2026-11-17" }, null, null),
  id, type_kind: "emark",
});
const options = () => ({
  certificates: [certificate(1), certificate(2), certificate(3)], regulations: [], certificateTypes: [type],
  certificateLinks: [], tirePairings: [{ tire_certificate_id: 1, paired_tire_certificate_id: 2 }], annualReviewRecords: [],
  editingCertificate: certificate(3), searchQuery: "", selectedCategory: "", selectedRegion: "", selectedType: "",
  selectedEmarkCategory: "", selectedComponentType: "", selectedComponentDetail: "", selectedRopsKind: "", selectedPlatform: "",
  annualReviewFocus: false, selectedCertificateIds: [], selectedRegulationIds: [], certificatePage: 1, regulationPage: 1,
  setCertificatePage: vi.fn(), setRegulationPage: vi.fn(),
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 17, 23, 59));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("workspace date and pairing repairs", () => {
  it("resolves both pairing endpoints and excludes both occupied candidates", () => {
    const { result } = renderHook(() => useWorkspaceViewModel(options()));
    expect(result.current.getPairedTireCertificate(1)?.id).toBe(2);
    expect(result.current.getPairedTireCertificate(2)?.id).toBe(1);
    expect(result.current.pairableTireOptions).toEqual([]);
  });

  it("updates expiry, annual review, stats and filters across midnight", () => {
    const configuration = options();
    const { result, rerender } = renderHook(() => useWorkspaceViewModel(configuration));
    expect(result.current.processedCertificates[0].statusInfo.status).toBe("expiring");
    expect(result.current.processedCertificates[0].annualReviewStatus.kind).toBe("due_soon");
    act(() => vi.advanceTimersByTime(2 * 60 * 1000));
    expect(result.current.processedCertificates[0].statusInfo.status).toBe("expired");
    expect(result.current.processedCertificates[0].annualReviewStatus.kind).toBe("overdue");
    expect(result.current.stats.expired).toBe(3);
    expect(result.current.annualReviewAlerts).toHaveLength(3);
    configuration.annualReviewFocus = true;
    rerender();
    expect(result.current.filteredCertificates).toHaveLength(3);
  });

  it.each(["focus", "visibilitychange"])("refreshes a suspended page after %s", (event) => {
    const { result, unmount } = renderHook(() => useWorkspaceViewModel(options()));
    vi.setSystemTime(new Date(2026, 10, 19, 1, 0));
    act(() => {
      if (event === "focus") window.dispatchEvent(new Event("focus"));
      else {
        vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    expect(result.current.getStatus(certificate(1)).daysLeft).toBe(-2);
    expect(result.current.processedCertificates[0].annualReviewStatus.daysLeft).toBe(-2);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
