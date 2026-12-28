import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { api } from "../api";
import type { Certificate, CertificateLink, CertificateNumberCandidate, CertificateNumberConflictGroup, CertificateType, Regulation, TirePairing } from "../types";
import { applyCertificateTypeChange, createCertificateForm, toCertificatePayload, type CertificateFormState } from "../domain/certificateForm";
import { createTirePairingMap, isEacCertificateType, isEmarkCertificateType, isRopsCertificateType, isWholeCertificate } from "../domain/certificates";
import type { RegulationFormState } from "../components/RegulationFormModal";
import type { CertificateTypeFormState } from "../components/CertificateTypeModal";
import type { ConfirmDialogState } from "../components/ConfirmDialog";
import type { ToastKind } from "../components/ToastViewport";
import { formatApiError, hasBlockingAttachments, toAttachmentDrafts, toSavedAttachments } from "../utils/attachments";

type Notify = (kind: ToastKind, title: string, detail?: string, duration?: number) => void;
type RecordWorkflowOptions = {
  certificates: Certificate[];
  regulations: Regulation[];
  certificateTypes: CertificateType[];
  certificateLinks: CertificateLink[];
  tirePairings: TirePairing[];
  setLoading: Dispatch<SetStateAction<boolean>>;
  fetchData: () => Promise<void>;
  notify: Notify;
  setConfirmDialog: Dispatch<SetStateAction<ConfirmDialogState | null>>;
  setConfirmBusy: Dispatch<SetStateAction<boolean>>;
  onEacCategorySaved?: (label: string) => void;
};

const emptyRegulationForm = (): RegulationFormState => ({
  title: "",
  region: "欧盟",
  category: "整车",
  description: "",
  file_path: null,
  file_name: null,
  temp_src_path: null,
  attachments: [],
});
const emptyTypeForm = (): CertificateTypeFormState => ({
  name: "",
  default_validity_months: "60",
  is_perpetual: false,
  reminder_days: "90",
  annual_review_enabled: false,
  annual_review_interval_months: "12",
  annual_review_reminder_days: "90",
});

export function useRecordWorkflows({
  certificates,
  regulations,
  certificateTypes,
  certificateLinks,
  tirePairings,
  setLoading,
  fetchData,
  notify,
  setConfirmDialog,
  setConfirmBusy,
  onEacCategorySaved,
}: RecordWorkflowOptions) {
  const [showAddCert, setShowAddCert] = useState(false);
  const [showAddReg, setShowAddReg] = useState(false);
  const [showAddType, setShowAddType] = useState(false);
  const [editingCert, setEditingCert] = useState<Certificate | null>(null);
  const [editingReg, setEditingReg] = useState<Regulation | null>(null);
  const [editingType, setEditingType] = useState<CertificateType | null>(null);
  const [viewingReg, setViewingReg] = useState<Regulation | null>(null);
  const [viewingCert, setViewingCert] = useState<Certificate | null>(null);
  const [certForm, setCertForm] = useState<CertificateFormState>(() => createCertificateForm());
  const [regForm, setRegForm] = useState<RegulationFormState>(() => emptyRegulationForm());
  const [typeForm, setTypeForm] = useState<CertificateTypeFormState>(() => emptyTypeForm());
  const [numberConflicts, setNumberConflicts] = useState<CertificateNumberConflictGroup[]>([]);
  const [savingCertificate, setSavingCertificate] = useState(false);
  const [savingRegulation, setSavingRegulation] = useState(false);
  const certificateSaveLock = useRef(false);
  const regulationSaveLock = useRef(false);
  const savedCertificate = useRef<Certificate | null>(null);
  const savedLinks = useRef<string | null>(null);
  const savedPairing = useRef<string | null>(null);
  const mergedParentIdsRef = useRef<number[] | null>(null);
  const pairedIds = useMemo(() => createTirePairingMap(tirePairings), [tirePairings]);

  const selectedCertificateType = certificateTypes.find((item) => item.id === Number(certForm.type_id));
  const isEmark = isEmarkCertificateType(selectedCertificateType);
  const isRops = isRopsCertificateType(selectedCertificateType);
  const isEmarkWholeCertificate = isEmark && certForm.category === "整机证书";
  const isEmarkTireCertificate = isEmark && certForm.category === "零部件证书" && certForm.component_type === "轮胎";
  const isEmarkRopsComponentCertificate = isEmark && certForm.category === "零部件证书" && certForm.component_type === "翻车保护结构(ROPS)";
  const isEmarkGlassCertificate = isEmark && certForm.category === "零部件证书" && certForm.component_type === "玻璃";
  const isEmarkLampOrCouplingCertificate = isEmark && certForm.category === "零部件证书" && (certForm.component_type === "灯具" || certForm.component_type === "机械联结装置");
  const isCreatingCertificate = !editingCert;
  const isCompletingPlaceholder = Boolean(editingCert?.is_placeholder);
  const enforceRequiredFields = isCreatingCertificate || isCompletingPlaceholder;

  const refreshCertificateNumberConflicts = useCallback(async () => {
    try {
      setNumberConflicts(await api.getCertificateNumberConflicts());
    } catch (error) {
      console.error("Failed to load certificate number conflicts", error);
    }
  }, []);
  useEffect(() => { void refreshCertificateNumberConflicts(); }, [refreshCertificateNumberConflicts]);

  const getPairedTireCertificate = (certificateId?: number) => {
    if (typeof certificateId !== "number") return null;
    const pairedId = pairedIds.get(certificateId);
    return certificates.find((item) => item.id === pairedId) || null;
  };
  const getLinkedComponentCertificates = (certificateId?: number) => typeof certificateId === "number"
    ? certificateLinks.filter((link) => link.whole_certificate_id === certificateId).map((link) => certificates.find((item) => item.id === link.component_certificate_id)).filter((item): item is Certificate => Boolean(item))
    : [];
  const getParentWholeCertificates = (certificateId?: number) => typeof certificateId === "number"
    ? certificateLinks.filter((link) => link.component_certificate_id === certificateId).map((link) => certificates.find((item) => item.id === link.whole_certificate_id)).filter((item): item is Certificate => Boolean(item))
    : [];

  const handleSaveCertificate = async (
    event?: FormEvent,
    skipNumberCheck = false,
    mergePlaceholder?: CertificateNumberCandidate,
  ) => {
    event?.preventDefault();
    if (certificateSaveLock.current) return;
    certificateSaveLock.current = true;
    setSavingCertificate(true);
    let recordSaved = false;
    let loadingStarted = false;
    try {
      if (!certForm.name.trim() || !certForm.number.trim() || !certForm.type_id) {
        notify("warning", "请完善证书信息", "证书名称、编号和证书类型均为必填项。");
        return;
      }
      if (enforceRequiredFields && !certForm.business_type) {
        notify("warning", "请选择业务类型");
        return;
      }
      const categoryRequired = enforceRequiredFields || Boolean(editingCert?.category?.trim());
      if (isEacCertificateType(selectedCertificateType) && ((categoryRequired && !certForm.category.trim()) || !certForm.certificate_role)) {
        notify("warning", "请完善 EAC 分类与证书层级");
        return;
      }
      if (enforceRequiredFields && isEmarkWholeCertificate && (!certForm.model_type.trim() || !certForm.model_variant.trim())) {
        notify("warning", "请完善整机信息", "欧盟 emark 整机证书需要填写型式(type)和变型(variant)。");
        return;
      }
      if (enforceRequiredFields && isRops && !certForm.rops_kind.trim()) {
        notify("warning", "请选择 ROPS 种类");
        return;
      }
      if (enforceRequiredFields && isEmark && certForm.category === "零部件证书" && !certForm.component_type.trim()) {
        notify("warning", "请选择零部件类型");
        return;
      }
      if (enforceRequiredFields && isEmarkTireCertificate && !certForm.tire_code.trim()) {
        notify("warning", "请完善轮胎信息", "轮胎代号为必填项。");
        return;
      }
      if (enforceRequiredFields && isEmarkRopsComponentCertificate && !certForm.component_detail.trim()) {
        notify("warning", "请选择 ROPS 零部件种类");
        return;
      }
      if (enforceRequiredFields && isEmarkGlassCertificate && !certForm.component_detail.trim()) {
        notify("warning", "请选择玻璃类型");
        return;
      }
      if (enforceRequiredFields && isEmarkLampOrCouplingCertificate && !certForm.component_detail.trim()) {
        notify("warning", "请选择零部件细分类型");
        return;
      }
      if (hasBlockingAttachments(certForm.attachments ?? [])) {
        notify("warning", "请等待附件上传完成", "存在正在上传或上传失败的附件，请处理后再保存。");
        return;
      }
      if (!skipNumberCheck) {
        try {
          const numberCheck = await api.checkCertificateNumber(certForm.number, savedCertificate.current?.id ?? editingCert?.id ?? null);
          if (numberCheck.exact_matches.length > 0) {
            const existing = numberCheck.exact_matches[0];
            if (isCreatingCertificate && existing.is_placeholder && !isWholeCertificate(certForm, selectedCertificateType)) {
              const parentText = existing.parent_whole_names && existing.parent_whole_names.length > 0
                ? `（已关联整机：${existing.parent_whole_names.join("、")}）`
                : "";
              setConfirmDialog({
                title: "发现同编号的待补充占位证书",
                description: `编号 ${existing.number} 已存在自动创建的占位记录${parentText}。确认后将直接用当前表单内容补全该占位证书，并自动保留其既有整机关联。`,
                confirmLabel: "合并并补全证书",
                candidates: [existing],
                onConfirm: async () => {
                  setConfirmBusy(true);
                  try {
                    await handleSaveCertificate(undefined, true, existing);
                    setConfirmDialog(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                },
              });
              return;
            }
            notify("warning", "证书编号已存在", `已有记录：${existing.number} / ${existing.name}`);
            return;
          }
          if (numberCheck.similar_candidates.length > 0) {
            setConfirmDialog({
              title: "发现格式相近的证书编号",
              description: "仅分隔符不同的编号可能表示同一证书。确认后仍会保存当前记录。",
              confirmLabel: "仍然保存",
              candidates: numberCheck.similar_candidates,
              onConfirm: async () => {
                setConfirmBusy(true);
                try {
                  await handleSaveCertificate(undefined, true);
                  setConfirmDialog(null);
                } finally {
                  setConfirmBusy(false);
                }
              },
            });
            return;
          }
        } catch (error) {
          notify("error", "证书编号检查失败", String(error));
          return;
        }
      }

      loadingStarted = true;
      setLoading(true);
      let finalFilePath = certForm.file_path;
      if (certForm.temp_src_path) {
        finalFilePath = await api.copyFileToAttachments(certForm.temp_src_path);
        setCertForm((current) => ({ ...current, file_path: finalFilePath, temp_src_path: null }));
      }
      const mergeTarget = mergePlaceholder
        ? (certificates.find((item) => item.id === mergePlaceholder.id) ?? ({ id: mergePlaceholder.id, is_placeholder: true } as Certificate))
        : null;
      const currentCertificate = savedCertificate.current ?? editingCert ?? mergeTarget;
      const certificate = toCertificatePayload(certForm, currentCertificate, finalFilePath, selectedCertificateType);
      if (savedCertificate.current
        && isWholeCertificate(savedCertificate.current, selectedCertificateType) !== isWholeCertificate(certificate, selectedCertificateType)) {
        savedLinks.current = null;
      }
      let savedCertificateId = currentCertificate?.id;
      if (!currentCertificate) savedCertificateId = await api.addCertificate(certificate);
      else if (JSON.stringify(certificate) !== JSON.stringify(savedCertificate.current)) await api.updateCertificate(certificate);
      recordSaved = true;
      const snapshot = { ...certificate, id: savedCertificateId };
      savedCertificate.current = snapshot;
      setEditingCert(snapshot);
      if (isEacCertificateType(selectedCertificateType) && certificate.category.trim()) {
        onEacCategorySaved?.(certificate.category.trim());
      }
      let createdPlaceholderCount = 0;
      if (typeof savedCertificateId === "number") {
        const whole = isWholeCertificate(certForm, selectedCertificateType);
        const placeholderInputs = whole
          ? certForm.pending_placeholders.map((item) => ({
            number: item.number,
            component_type: item.component_type || null,
          }))
          : [];
        const baseMergedParentIds = !whole && mergePlaceholder
          ? Array.from(new Set([...(mergePlaceholder.parent_whole_ids ?? []), ...certForm.parent_whole_ids]))
          : mergedParentIdsRef.current;
        if (!whole && mergePlaceholder) {
          mergedParentIdsRef.current = baseMergedParentIds;
          setCertForm((current) => ({ ...current, parent_whole_ids: baseMergedParentIds ?? [] }));
        }
        const targetParentIds = !whole
          ? Array.from(new Set([...(baseMergedParentIds ?? []), ...certForm.parent_whole_ids]))
          : certForm.parent_whole_ids;
        const linksKey = JSON.stringify([
          savedCertificateId,
          whole,
          whole ? certForm.related_component_ids : targetParentIds,
          placeholderInputs,
        ]);
        if (savedLinks.current !== linksKey) {
          if (whole) {
            const linkResult = await api.updateCertificateLinks(savedCertificateId, certForm.related_component_ids, placeholderInputs);
            createdPlaceholderCount = linkResult?.created_placeholders?.length ?? 0;
          } else {
            await api.updateCertificateParentLinks(savedCertificateId, targetParentIds);
          }
          savedLinks.current = linksKey;
        }
        if (isEmarkTireCertificate) {
          const pairedId = certForm.paired_tire_id ? parseInt(certForm.paired_tire_id) : null;
          const pairingKey = JSON.stringify([savedCertificateId, pairedId]);
          if (savedPairing.current !== pairingKey) {
            await api.updateTirePairing(savedCertificateId, pairedId);
            savedPairing.current = pairingKey;
          }
        } else if (currentCertificate?.id && (getPairedTireCertificate(currentCertificate.id) || savedPairing.current !== null)) {
          const pairingKey = JSON.stringify([currentCertificate.id, null]);
          if (savedPairing.current !== pairingKey) {
            await api.updateTirePairing(currentCertificate.id, null);
            savedPairing.current = pairingKey;
          }
        }
      }
      setShowAddCert(false);
      const toastTitle = mergePlaceholder || isCompletingPlaceholder
        ? "占位证书已补全"
        : editingCert
          ? "证书已更新"
          : "证书已添加";
      const toastDetail = createdPlaceholderCount > 0
        ? `${certForm.name}（已自动创建 ${createdPlaceholderCount} 条待补充零部件占位证书并建立关联）`
        : mergePlaceholder
          ? `${certForm.name}（已合并占位记录并保留既有整机关联）`
          : certForm.name;
      notify("success", toastTitle, toastDetail);
      setEditingCert(null);
      savedCertificate.current = null;
      mergedParentIdsRef.current = null;
      try {
        await fetchData();
        await refreshCertificateNumberConflicts();
      } catch (error) {
        notify("warning", "证书已保存，列表刷新失败", String(error));
      }
    } catch (error) {
      const detail = formatApiError(error);
      notify("error", recordSaved ? "证书主体已保存，关联尚未完成" : "证书保存失败", recordSaved ? `${detail}。已保留记录和附件，再次保存可继续完成。` : detail);
    } finally {
      if (loadingStarted) setLoading(false);
      certificateSaveLock.current = false;
      setSavingCertificate(false);
    }
  };

  const confirmDelete = (
    dialog: Omit<ConfirmDialogState, "onConfirm">,
    action: () => Promise<void>,
    successTitle: string,
    errorTitle: string,
    successDetail?: string,
    afterRefresh?: () => Promise<void>,
  ) => setConfirmDialog({
    ...dialog,
    onConfirm: async () => {
      setConfirmBusy(true);
      setLoading(true);
      try {
        await action();
        await fetchData();
        await afterRefresh?.();
        setConfirmDialog(null);
        notify("success", successTitle, successDetail);
      } catch (error) {
        notify("error", errorTitle, String(error));
      } finally {
        setConfirmBusy(false);
        setLoading(false);
      }
    },
  });

  const handleSaveRegulation = async (event: FormEvent) => {
    event.preventDefault();
    if (regulationSaveLock.current) return;
    if (!regForm.title) {
      notify("warning", "请填写法规标题");
      return;
    }
    if (hasBlockingAttachments(regForm.attachments ?? [])) {
      notify("warning", "请等待附件上传完成", "存在正在上传或上传失败的附件，请处理后再保存。");
      return;
    }
    regulationSaveLock.current = true;
    setSavingRegulation(true);
    setLoading(true);
    try {
      let finalFilePath = regForm.file_path;
      if (regForm.temp_src_path) {
        finalFilePath = await api.copyFileToAttachments(regForm.temp_src_path);
        setRegForm((current) => ({ ...current, file_path: finalFilePath, temp_src_path: null }));
      }
      const savedAttachments = toSavedAttachments(regForm.attachments ?? []);
      const effectiveAttachments = savedAttachments.length > 0
        ? savedAttachments
        : (finalFilePath ? [{ file_path: finalFilePath, file_name: regForm.file_name || finalFilePath.slice(finalFilePath.lastIndexOf("/") + 1) }] : []);
      const primary = effectiveAttachments[0] ?? null;
      const regulation: Regulation = {
        id: editingReg?.id,
        title: regForm.title,
        region: regForm.region,
        category: regForm.category,
        file_path: primary?.file_path ?? null,
        file_name: primary?.file_name ?? null,
        attachments: effectiveAttachments,
        description: regForm.description || null,
        sort_order: editingReg?.sort_order ?? null,
      };
      if (editingReg) await api.updateRegulation(regulation);
      else await api.addRegulation(regulation);
      setShowAddReg(false);
      notify("success", editingReg ? "法规已更新" : "法规已收录", regForm.title);
      setEditingReg(null);
      try {
        await fetchData();
      } catch (error) {
        notify("warning", "法规已保存，列表刷新失败", formatApiError(error));
      }
    } catch (error) {
      notify("error", "法规保存失败", formatApiError(error));
    } finally {
      setLoading(false);
      regulationSaveLock.current = false;
      setSavingRegulation(false);
    }
  };
  const handleSaveType = async (event: FormEvent) => {
    event.preventDefault();
    if (!typeForm.name) {
      notify("warning", "请填写证书类型名称");
      return;
    }
    setLoading(true);
    try {
      const reminderDays = Number.parseInt(typeForm.reminder_days);
      const certificateType: CertificateType = {
        id: editingType?.id,
        name: typeForm.name,
        kind: editingType?.kind ?? "",
        default_validity_months: typeForm.is_perpetual ? null : parseInt(typeForm.default_validity_months) || null,
        reminder_days: Number.isFinite(reminderDays) ? reminderDays : 90,
        annual_review_enabled: typeForm.annual_review_enabled,
        annual_review_interval_months: parseInt(typeForm.annual_review_interval_months) || 12,
        annual_review_reminder_days: Number.parseInt(typeForm.annual_review_reminder_days) || 0,
      };
      if (editingType) await api.updateCertificateType(certificateType);
      else await api.addCertificateType(certificateType);
      setShowAddType(false);
      setEditingType(null);
      setTypeForm(emptyTypeForm());
      notify("success", editingType ? "证书类型已更新" : "证书类型已添加", typeForm.name);
      void fetchData();
    } catch (error) {
      notify("error", "证书类型保存失败", String(error));
    } finally {
      setLoading(false);
    }
  };

  return {
    savingCertificate,
    savingRegulation,
    showAddCert,
    setShowAddCert,
    showAddReg,
    setShowAddReg,
    showAddType,
    setShowAddType,
    editingCert,
    setEditingCert,
    editingReg,
    setEditingReg,
    editingType,
    setEditingType,
    viewingReg,
    setViewingReg,
    viewingCert,
    setViewingCert,
    certForm,
    setCertForm,
    regForm,
    setRegForm,
    typeForm,
    setTypeForm,
    numberConflicts,
    refreshCertificateNumberConflicts,
    isEmark,
    isRops,
    isEmarkWholeCertificate,
    isEmarkTireCertificate,
    isCreatingCertificate,
    handleTypeChange: (typeId: string) => setCertForm((current) => applyCertificateTypeChange(current, typeId, certificateTypes, new Date(), Boolean(editingCert))),
    handleSaveCertificate,
    handleEditCertificate: (certificate: Certificate) => {
      savedCertificate.current = null;
      savedLinks.current = null;
      savedPairing.current = null;
      mergedParentIdsRef.current = null;
      setEditingCert(certificate);
      setCertForm(createCertificateForm(certificate, {
        relatedComponentIds: getLinkedComponentCertificates(certificate.id).map((item) => item.id).filter((id): id is number => typeof id === "number"),
        parentWholeIds: getParentWholeCertificates(certificate.id).map((item) => item.id).filter((id): id is number => typeof id === "number"),
        pairedTireId: getPairedTireCertificate(certificate.id)?.id,
      }));
      setShowAddCert(true);
    },
    handleDeleteCertificate: (id?: number) => {
      if (!id) return;
      const certificate = certificates.find((item) => item.id === id);
      confirmDelete(
        { title: "删除证书", description: `确定删除“${certificate?.name || "该证书"}”吗？此操作不可撤销。`, confirmLabel: "删除证书", tone: "danger" },
        () => api.deleteCertificate(id),
        "证书已删除",
        "证书删除失败",
        certificate?.name,
        refreshCertificateNumberConflicts,
      );
    },
    handleSaveRegulation,
    handleEditRegulation: (regulation: Regulation) => {
      setEditingReg(regulation);
      setRegForm({
        title: regulation.title,
        region: regulation.region,
        category: regulation.category,
        description: regulation.description || "",
        file_path: regulation.file_path,
        file_name: regulation.file_name,
        temp_src_path: null,
        attachments: toAttachmentDrafts(regulation),
      });
      setShowAddReg(true);
    },
    handleDeleteRegulation: (id?: number) => {
      if (!id) return;
      const regulation = regulations.find((item) => item.id === id);
      confirmDelete(
        { title: "删除法规", description: `确定删除“${regulation?.title || "该法规"}”吗？此操作不可撤销。`, confirmLabel: "删除法规", tone: "danger" },
        () => api.deleteRegulation(id),
        "法规已删除",
        "法规删除失败",
        regulation?.title,
      );
    },
    handleBatchDeleteCertificates: (ids: number[], afterRefresh?: () => Promise<void>) => {
      if (!ids.length) return;
      confirmDelete(
        { title: "批量删除证书", description: `确定删除选中的 ${ids.length} 本证书吗？此操作不可撤销。`, confirmLabel: "删除证书", tone: "danger" },
        async () => { await api.batchDeleteCertificates(ids); },
        "证书已批量删除",
        "证书批量删除失败",
        `${ids.length} 本`,
        afterRefresh,
      );
    },
    handleBatchDeleteRegulations: (ids: number[], afterRefresh?: () => Promise<void>) => {
      if (!ids.length) return;
      confirmDelete(
        { title: "批量删除法规", description: `确定删除选中的 ${ids.length} 部法规吗？此操作不可撤销。`, confirmLabel: "删除法规", tone: "danger" },
        async () => { await api.batchDeleteRegulations(ids); },
        "法规已批量删除",
        "法规批量删除失败",
        `${ids.length} 部`,
        afterRefresh,
      );
    },
    handleSaveType,
    handleEditType: (type: CertificateType) => {
      setEditingType(type);
      setTypeForm({
        name: type.name,
        default_validity_months: type.default_validity_months?.toString() || "",
        is_perpetual: type.default_validity_months === null,
        reminder_days: type.reminder_days.toString(),
        annual_review_enabled: type.annual_review_enabled,
        annual_review_interval_months: type.annual_review_interval_months.toString(),
        annual_review_reminder_days: type.annual_review_reminder_days.toString(),
      });
      setShowAddType(true);
    },
    handleDeleteType: (id?: number) => {
      if (!id) return;
      const type = certificateTypes.find((item) => item.id === id);
      confirmDelete(
        { title: "删除证书类型", description: `确定删除“${type?.name || "该类型"}”吗？若已有证书使用此类型，系统会拒绝删除。`, confirmLabel: "删除类型", tone: "danger" },
        () => api.deleteCertificateType(id),
        "证书类型已删除",
        "证书类型删除失败",
        type?.name,
      );
    },
    openNewCertModal: () => {
      savedCertificate.current = null;
      savedLinks.current = null;
      savedPairing.current = null;
      mergedParentIdsRef.current = null;
      setEditingCert(null);
      setCertForm(createCertificateForm());
      setShowAddCert(true);
    },
    openNewRegModal: () => { setEditingReg(null); setRegForm(emptyRegulationForm()); setShowAddReg(true); },
    openNewTypeModal: () => { setEditingType(null); setTypeForm(emptyTypeForm()); setShowAddType(true); },
  };
}
