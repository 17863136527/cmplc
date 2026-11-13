import { useCallback, useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { api } from "../api";
import type { Certificate, CertificateLink, CertificateNumberConflictGroup, CertificateType, Regulation, TirePairing } from "../types";
import { applyCertificateTypeChange, createCertificateForm, toCertificatePayload, type CertificateFormState } from "../domain/certificateForm";
import { isEmarkCertificateType, isRopsCertificateType, isWholeCertificateCategory } from "../domain/certificates";
import type { RegulationFormState } from "../components/RegulationFormModal";
import type { CertificateTypeFormState } from "../components/CertificateTypeModal";
import type { ConfirmDialogState } from "../components/ConfirmDialog";
import type { ToastKind } from "../components/ToastViewport";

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
};

const emptyRegulationForm = (): RegulationFormState => ({
  title: "",
  region: "欧盟",
  category: "整车",
  description: "",
  file_path: null,
  file_name: null,
  temp_src_path: null,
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

  const selectedCertificateType = certificateTypes.find((item) => item.id === Number(certForm.type_id));
  const isEmark = isEmarkCertificateType(selectedCertificateType);
  const isRops = isRopsCertificateType(selectedCertificateType);
  const isEmarkWholeCertificate = isEmark && certForm.category === "整机证书";
  const isEmarkTireCertificate = isEmark && certForm.category === "零部件证书" && certForm.component_type === "轮胎";
  const isEmarkRopsComponentCertificate = isEmark && certForm.category === "零部件证书" && certForm.component_type === "翻车保护结构(ROPS)";
  const isEmarkGlassCertificate = isEmark && certForm.category === "零部件证书" && certForm.component_type === "玻璃";
  const isCreatingCertificate = !editingCert;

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
    const pairedId = tirePairings.find((item) => item.tire_certificate_id === certificateId)?.paired_tire_certificate_id;
    return certificates.find((item) => item.id === pairedId) || null;
  };
  const getLinkedComponentCertificates = (certificateId?: number) => typeof certificateId === "number"
    ? certificateLinks.filter((link) => link.whole_certificate_id === certificateId).map((link) => certificates.find((item) => item.id === link.component_certificate_id)).filter((item): item is Certificate => Boolean(item))
    : [];
  const getParentWholeCertificates = (certificateId?: number) => typeof certificateId === "number"
    ? certificateLinks.filter((link) => link.component_certificate_id === certificateId).map((link) => certificates.find((item) => item.id === link.whole_certificate_id)).filter((item): item is Certificate => Boolean(item))
    : [];

  const handleSaveCertificate = async (event?: FormEvent, skipNumberCheck = false) => {
    event?.preventDefault();
    if (!certForm.name.trim() || !certForm.number.trim() || !certForm.type_id) {
      notify("warning", "请完善证书信息", "证书名称、编号和证书类型均为必填项。");
      return;
    }
    if (isCreatingCertificate && isEmarkWholeCertificate && (!certForm.model_type.trim() || !certForm.model_variant.trim())) {
      notify("warning", "请完善整机信息", "欧盟 emark 整机证书需要填写型式(type)和变型(variant)。");
      return;
    }
    if (isCreatingCertificate && isRops && !certForm.rops_kind.trim()) {
      notify("warning", "请选择 ROPS 种类");
      return;
    }
    if (isCreatingCertificate && isEmarkTireCertificate && (!certForm.tire_code.trim() || !certForm.tire_ply_rating.trim())) {
      notify("warning", "请完善轮胎信息", "轮胎代号和层级均为必填项。");
      return;
    }
    if (isCreatingCertificate && isEmarkRopsComponentCertificate && !certForm.component_detail.trim()) {
      notify("warning", "请选择 ROPS 零部件种类");
      return;
    }
    if (isCreatingCertificate && isEmarkGlassCertificate && !certForm.component_detail.trim()) {
      notify("warning", "请选择玻璃类型");
      return;
    }
    if (!skipNumberCheck) {
      try {
        const numberCheck = await api.checkCertificateNumber(certForm.number, editingCert?.id ?? null);
        if (numberCheck.exact_matches.length > 0) {
          const existing = numberCheck.exact_matches[0];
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

    setLoading(true);
    try {
      let finalFilePath = certForm.file_path;
      if (certForm.temp_src_path) finalFilePath = await api.copyFileToAttachments(certForm.temp_src_path);
      const certificate = toCertificatePayload(certForm, editingCert, finalFilePath);
      let savedCertificateId = editingCert?.id;
      if (editingCert) await api.updateCertificate(certificate);
      else savedCertificateId = await api.addCertificate(certificate);
      if (typeof savedCertificateId === "number") {
        if (isWholeCertificateCategory(certForm.category)) {
          await api.updateCertificateLinks(savedCertificateId, certForm.related_component_ids);
        } else {
          await api.updateCertificateParentLinks(savedCertificateId, certForm.parent_whole_ids);
        }
        if (isEmarkTireCertificate) {
          await api.updateTirePairing(savedCertificateId, certForm.paired_tire_id ? parseInt(certForm.paired_tire_id) : null);
        } else if (editingCert?.id && getPairedTireCertificate(editingCert.id)) {
          await api.updateTirePairing(editingCert.id, null);
        }
      }
      setShowAddCert(false);
      notify("success", editingCert ? "证书已更新" : "证书已添加", certForm.name);
      setEditingCert(null);
      await fetchData();
      await refreshCertificateNumberConflicts();
    } catch (error) {
      notify("error", "证书保存失败", String(error));
    } finally {
      setLoading(false);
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
    if (!regForm.title) {
      notify("warning", "请填写法规标题");
      return;
    }
    setLoading(true);
    try {
      let finalFilePath = regForm.file_path;
      if (regForm.temp_src_path) finalFilePath = await api.copyFileToAttachments(regForm.temp_src_path);
      const regulation: Regulation = {
        id: editingReg?.id,
        title: regForm.title,
        region: regForm.region,
        category: regForm.category,
        file_path: finalFilePath,
        file_name: regForm.file_name,
        description: regForm.description || null,
        sort_order: editingReg?.sort_order ?? null,
      };
      if (editingReg) await api.updateRegulation(regulation);
      else await api.addRegulation(regulation);
      setShowAddReg(false);
      notify("success", editingReg ? "法规已更新" : "法规已收录", regForm.title);
      setEditingReg(null);
      void fetchData();
    } catch (error) {
      notify("error", "法规保存失败", String(error));
    } finally {
      setLoading(false);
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
      const certificateType: CertificateType = {
        id: editingType?.id,
        name: typeForm.name,
        kind: editingType?.kind ?? "",
        default_validity_months: typeForm.is_perpetual ? null : parseInt(typeForm.default_validity_months) || null,
        reminder_days: parseInt(typeForm.reminder_days) || 90,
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
      setRegForm({ title: regulation.title, region: regulation.region, category: regulation.category, description: regulation.description || "", file_path: regulation.file_path, file_name: regulation.file_name, temp_src_path: null });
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
    openNewCertModal: () => { setEditingCert(null); setCertForm(createCertificateForm()); setShowAddCert(true); },
    openNewRegModal: () => { setEditingReg(null); setRegForm(emptyRegulationForm()); setShowAddReg(true); },
    openNewTypeModal: () => { setEditingType(null); setTypeForm(emptyTypeForm()); setShowAddType(true); },
  };
}
