// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import type { Certificate, CertificateBundleExportReport } from "../types";
import { createCertificateForm, toCertificatePayload } from "../domain/certificateForm";
import { useDataTransfers } from "./useDataTransfers";

const certificate: Certificate = { ...toCertificatePayload({ ...createCertificateForm(), name: "Whole", type_id: "1" }, null, null), id: 1 };
const report: CertificateBundleExportReport = { package_path: "assembly.csv", export_mode: "list", certificates_exported: 4, certificates_without_attachments: 1, attachments_exported: 0, missing_attachments: [] };
const options = () => ({
  selectedCertificateIds: [], setSelectedCertificateIds: vi.fn(), selectedRegulationIds: [], setSelectedRegulationIds: vi.fn(),
  visibleCertificateIds: [], visibleRegulationIds: [], allVisibleCertificatesSelected: false, allVisibleRegulationsSelected: false,
  filteredCertificateIds: [], setPackageExportMode: vi.fn(), setLoading: vi.fn(), fetchData: vi.fn(),
  refreshCertificateNumberConflicts: vi.fn(), notify: vi.fn(),
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("assembly export workflow", () => {
  it("warns when an archive contains records with no uploaded attachment", async () => {
    vi.spyOn(api, "exportCertificateBundle").mockResolvedValue({ ...report, export_mode: "files", package_path: "assembly.zip", attachments_exported: 3 });
    const configuration = options();
    const { result } = renderHook(() => useDataTransfers(configuration));
    await act(async () => { await result.current.handleExportCertificateBundle(certificate, "files"); });
    expect(configuration.notify).toHaveBeenCalledWith("warning", "已导出，存在缺件", expect.stringContaining("未上传附件的证书 1 条"), 10000);
  });

  it("passes the list mode and gives list-specific feedback", async () => {
    vi.spyOn(api, "exportCertificateBundle").mockResolvedValue(report);
    const configuration = options();
    const { result } = renderHook(() => useDataTransfers(configuration));
    await act(async () => { await result.current.handleExportCertificateBundle(certificate, "list"); });
    expect(api.exportCertificateBundle).toHaveBeenCalledWith(1, "list");
    expect(configuration.notify).toHaveBeenCalledWith("success", "整套证书清单导出成功", expect.stringContaining("清单包含 4 条证书"), 7000);
    expect(result.current.exportingBundle).toBe(false);
  });

  it("blocks repeated export while pending and allows retry after failure", async () => {
    let reject!: (error: Error) => void;
    const request = vi.spyOn(api, "exportCertificateBundle").mockReturnValueOnce(new Promise((_resolve, rejectRequest) => { reject = rejectRequest; })).mockResolvedValue(report);
    const configuration = options();
    const { result } = renderHook(() => useDataTransfers(configuration));
    let pending!: Promise<void>;
    act(() => { pending = result.current.handleExportCertificateBundle(certificate, "files"); void result.current.handleExportCertificateBundle(certificate, "files"); });
    expect(request).toHaveBeenCalledTimes(1);
    expect(result.current.exportingBundle).toBe(true);
    await act(async () => { reject(new Error("offline")); await pending; });
    expect(result.current.exportingBundle).toBe(false);
    expect(configuration.notify).toHaveBeenCalledWith("error", "整套证书归档包导出失败", expect.any(String));
    await act(async () => { await result.current.handleExportCertificateBundle(certificate, "list"); });
    expect(request).toHaveBeenCalledTimes(2);
  });
});
