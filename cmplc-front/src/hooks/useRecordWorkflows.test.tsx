// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormEvent } from "react";
import { api } from "../api";
import { createCertificateForm, toCertificatePayload } from "../domain/certificateForm";
import type { Certificate, CertificateType } from "../types";
import { useRecordWorkflows } from "./useRecordWorkflows";

const type: CertificateType = { id: 1, name: "已改名的emark", kind: "emark", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 };
const certificate = (id: number): Certificate => ({
  ...toCertificatePayload({ ...createCertificateForm(), business_type: "拖拉机", name: `T${id}`, number: `T${id}`, type_id: "1", category: "零部件证书", component_type: "轮胎", tire_code: "TEST", tire_ply_rating: "8" }, null, null),
  id, type_kind: "emark",
});
const event = () => ({ preventDefault: vi.fn() }) as unknown as FormEvent;
const options = () => ({
  certificates: [certificate(1), certificate(2)], regulations: [], certificateTypes: [type], certificateLinks: [],
  tirePairings: [{ tire_certificate_id: 1, paired_tire_certificate_id: 2 }],
  setLoading: vi.fn(), fetchData: vi.fn().mockResolvedValue(undefined), notify: vi.fn(),
  setConfirmDialog: vi.fn(), setConfirmBusy: vi.fn(),
});

beforeEach(() => {
  vi.spyOn(api, "getCertificateNumberConflicts").mockResolvedValue([]);
  vi.spyOn(api, "checkCertificateNumber").mockResolvedValue({ exact_matches: [], similar_candidates: [] });
  vi.spyOn(api, "addCertificate").mockResolvedValue(42);
  vi.spyOn(api, "updateCertificate").mockResolvedValue(undefined);
  vi.spyOn(api, "updateCertificateLinks").mockResolvedValue(undefined);
  vi.spyOn(api, "updateCertificateParentLinks").mockResolvedValue(undefined);
  vi.spyOn(api, "updateTirePairing").mockResolvedValue(undefined);
  vi.spyOn(api, "copyFileToAttachments").mockResolvedValue("objects/uploaded.pdf");
  vi.spyOn(api, "addRegulation").mockResolvedValue(7);
  vi.spyOn(api, "addCertificateType").mockResolvedValue(8);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("record repair workflows", () => {
  it("remembers EAC category after partial save and retries the correct role", async () => {
    const settings = {
      ...options(),
      certificateTypes: [{ ...type, kind: "eac", name: "俄罗斯CU认证" }],
      onEacCategorySaved: vi.fn(),
    };
    vi.mocked(api.updateCertificateLinks).mockRejectedValueOnce(new Error("relation failed"));
    const { result } = renderHook(() => useRecordWorkflows(settings));
    act(() => result.current.setCertForm({
      ...createCertificateForm(), name: "EAC", number: "EAC", type_id: "1",
      business_type: "收获机", category: "任意新分类", certificate_role: "whole", related_component_ids: [2],
    }));
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    expect(settings.onEacCategorySaved).toHaveBeenCalledWith("任意新分类");
    expect(result.current.editingCert?.id).toBe(42);
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    expect(api.addCertificate).toHaveBeenCalledTimes(1);
    expect(api.updateCertificateLinks).toHaveBeenCalledTimes(2);
    expect(api.updateCertificateParentLinks).not.toHaveBeenCalled();
  });
  it("preserves a zero-day type reminder through the normal save path", async () => {
    const { result } = renderHook(() => useRecordWorkflows(options()));
    act(() => result.current.setTypeForm((form) => ({ ...form, name: "zero reminder", reminder_days: "0" })));
    await act(async () => { await result.current.handleSaveType(event()); });
    expect(api.addCertificateType).toHaveBeenCalledWith(expect.objectContaining({ reminder_days: 0 }));
  });

  it("keeps pairing when editing the reverse endpoint", async () => {
    const { result } = renderHook(() => useRecordWorkflows(options()));
    act(() => result.current.handleEditCertificate(certificate(2)));
    expect(result.current.certForm.paired_tire_id).toBe("1");
    act(() => result.current.setCertForm((form) => ({ ...form, notes: "edited" })));
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    expect(api.updateTirePairing).toHaveBeenCalledWith(2, 1);
    expect(api.addCertificate).not.toHaveBeenCalled();
  });

  it("retains created ID and uploaded key after relation failure", async () => {
    const settings = options();
    vi.mocked(api.updateCertificateLinks).mockRejectedValueOnce(new Error("relation failed"));
    const { result } = renderHook(() => useRecordWorkflows(settings));
    act(() => result.current.setCertForm({ ...createCertificateForm(), business_type: "拖拉机", name: "new", number: "NEW", type_id: "1", category: "整机证书", model_type: "T", model_variant: "V", temp_src_path: "pending:file", file_name: "scan.pdf", related_component_ids: [2] }));
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    expect(result.current.editingCert?.id).toBe(42);
    expect(result.current.certForm.file_path).toBe("objects/uploaded.pdf");
    expect(result.current.certForm.temp_src_path).toBeNull();
    expect(settings.notify).toHaveBeenCalledWith("error", "证书主体已保存，关联尚未完成", expect.any(String));
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    expect(api.checkCertificateNumber).toHaveBeenLastCalledWith("NEW", 42);
    expect(api.addCertificate).toHaveBeenCalledTimes(1);
    expect(api.copyFileToAttachments).toHaveBeenCalledTimes(1);
    expect(api.updateCertificate).not.toHaveBeenCalled();
    expect(api.updateCertificateLinks).toHaveBeenCalledTimes(2);
  });

  it("retains uploaded key if record creation fails", async () => {
    vi.mocked(api.addCertificate).mockRejectedValueOnce(new Error("write failed"));
    const { result } = renderHook(() => useRecordWorkflows(options()));
    act(() => result.current.setCertForm({ ...createCertificateForm(), business_type: "拖拉机", name: "new", number: "NEW", type_id: "1", temp_src_path: "pending:file", file_name: "scan.pdf" }));
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    expect(api.copyFileToAttachments).toHaveBeenCalledTimes(1);
    expect(api.addCertificate).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.addCertificate).mock.calls[1][0].file_path).toBe("objects/uploaded.pdf");
  });

  it("skips completed relation steps when retrying a failed pairing", async () => {
    vi.mocked(api.updateTirePairing).mockRejectedValueOnce(new Error("pair failed"));
    const { result } = renderHook(() => useRecordWorkflows(options()));
    act(() => result.current.handleEditCertificate(certificate(2)));
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    expect(api.updateCertificate).toHaveBeenCalledTimes(1);
    expect(api.updateCertificateParentLinks).toHaveBeenCalledTimes(1);
    expect(api.updateTirePairing).toHaveBeenCalledTimes(2);
  });

  it("locks certificate submits before number checking finishes", async () => {
    let resolveCheck!: (value: { exact_matches: []; similar_candidates: [] }) => void;
    vi.mocked(api.checkCertificateNumber).mockReturnValue(new Promise((resolve) => { resolveCheck = resolve; }));
    const { result } = renderHook(() => useRecordWorkflows(options()));
    act(() => result.current.setCertForm({ ...createCertificateForm(), business_type: "拖拉机", name: "new", number: "NEW", type_id: "1" }));
    let first!: Promise<void>;
    act(() => { first = result.current.handleSaveCertificate(event()); void result.current.handleSaveCertificate(event()); });
    expect(api.checkCertificateNumber).toHaveBeenCalledTimes(1);
    expect(result.current.savingCertificate).toBe(true);
    await act(async () => { resolveCheck({ exact_matches: [], similar_candidates: [] }); await first; });
    expect(api.addCertificate).toHaveBeenCalledTimes(1);
    expect(result.current.savingCertificate).toBe(false);
  });

  it("locks duplicate regulation submits and releases after failure", async () => {
    let rejectSave!: (reason: Error) => void;
    vi.mocked(api.addRegulation).mockReturnValueOnce(new Promise((_resolve, reject) => { rejectSave = reject; }));
    const { result } = renderHook(() => useRecordWorkflows(options()));
    act(() => result.current.setRegForm((form) => ({ ...form, title: "law" })));
    let first!: Promise<void>;
    act(() => { first = result.current.handleSaveRegulation(event()); void result.current.handleSaveRegulation(event()); });
    expect(api.addRegulation).toHaveBeenCalledTimes(1);
    expect(result.current.savingRegulation).toBe(true);
    await act(async () => { rejectSave(new Error("failed")); await first; });
    expect(result.current.savingRegulation).toBe(false);
    await act(async () => { await result.current.handleSaveRegulation(event()); });
    expect(api.addRegulation).toHaveBeenCalledTimes(2);
  });

  it("reports refresh failure separately after saving", async () => {
    const settings = options();
    settings.fetchData.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useRecordWorkflows(settings));
    act(() => result.current.setCertForm({ ...createCertificateForm(), business_type: "拖拉机", name: "new", number: "NEW", type_id: "1" }));
    await act(async () => { await result.current.handleSaveCertificate(event()); });
    expect(result.current.showAddCert).toBe(false);
    expect(settings.notify).toHaveBeenCalledWith("warning", "证书已保存，列表刷新失败", expect.any(String));
    expect(settings.notify.mock.calls.some((call) => call[0] === "error")).toBe(false);
  });

  it("preserves merged placeholder parent links when retrying after a follow-up link failure", async () => {
    const settings = options();
    vi.mocked(api.updateCertificateParentLinks)
      .mockRejectedValueOnce(new Error("network blip"))
      .mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useRecordWorkflows(settings));
    act(() => result.current.setCertForm({
      ...createCertificateForm(),
      business_type: "拖拉机",
      name: "正式部件",
      number: "P-MERGE-1",
      type_id: "1",
      category: "零部件证书",
      component_type: "座椅",
      parent_whole_ids: [],
    }));

    // 首次合并提交：updateCertificate 成功，但 updateCertificateParentLinks 失败
    await act(async () => {
      await result.current.handleSaveCertificate(undefined, true, {
        id: 88,
        name: "待补充证书（P-MERGE-1）",
        number: "P-MERGE-1",
        certificate_type: "欧盟emark认证",
        is_placeholder: true,
        parent_whole_ids: [10, 20],
        parent_whole_names: ["整机A", "整机B"],
      });
    });
    expect(api.updateCertificateParentLinks).toHaveBeenLastCalledWith(88, [10, 20]);

    // 用户直接点击保存重试（不再传入 mergePlaceholder）：必须仍保留 [10, 20]，绝不清空为 []
    await act(async () => {
      await result.current.handleSaveCertificate(event(), true);
    });
    expect(api.updateCertificateParentLinks).toHaveBeenLastCalledWith(88, [10, 20]);
  });
});
