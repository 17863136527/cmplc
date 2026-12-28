import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { api } from "../api";
import type { AttachmentRecordKind, Certificate, CertificateBundleExportMode, ImportPackageReport, RecordAttachment } from "../types";
import type { ToastKind } from "../components/ToastViewport";
import { formatApiError } from "../utils/attachments";

type Notify = (kind: ToastKind, title: string, detail?: string, duration?: number) => void;
type DataTransferOptions = {
  selectedCertificateIds: number[];
  setSelectedCertificateIds: Dispatch<SetStateAction<number[]>>;
  selectedRegulationIds: number[];
  setSelectedRegulationIds: Dispatch<SetStateAction<number[]>>;
  visibleCertificateIds: number[];
  visibleRegulationIds: number[];
  allVisibleCertificatesSelected: boolean;
  allVisibleRegulationsSelected: boolean;
  filteredCertificateIds: number[];
  setSelectionMode: Dispatch<SetStateAction<"export" | "delete" | null>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  fetchData: () => Promise<void>;
  refreshCertificateNumberConflicts: () => Promise<void>;
  notify: Notify;
};

const formatImportReport = (report: ImportPackageReport) => {
  const lines = [
    "增量导入完成！",
    `证书：导入 ${report.certificates_imported}，跳过 ${report.certificates_skipped}`,
    `年审记录：导入 ${report.annual_review_records_imported}，跳过 ${report.annual_review_records_skipped}`,
    `法规：导入 ${report.regulations_imported}，跳过 ${report.regulations_skipped}`,
    `证书类型：新增 ${report.certificate_types_created}`,
    `附件：导入 ${report.attachments_imported}`,
    `导入前自动备份：${report.pre_import_backup_path}`,
  ];
  if (report.missing_attachments.length > 0) lines.push(`缺失附件：${report.missing_attachments.join("、")}`);
  if (report.skipped_items.length > 0) {
    lines.push(`跳过项：${report.skipped_items.slice(0, 8).join("、")}${report.skipped_items.length > 8 ? "..." : ""}`);
  }
  return lines.join("\n");
};

export function useDataTransfers({
  selectedCertificateIds,
  setSelectedCertificateIds,
  selectedRegulationIds,
  setSelectedRegulationIds,
  visibleCertificateIds,
  visibleRegulationIds,
  allVisibleCertificatesSelected,
  allVisibleRegulationsSelected,
  filteredCertificateIds,
  setSelectionMode,
  setLoading,
  fetchData,
  refreshCertificateNumberConflicts,
  notify,
}: DataTransferOptions) {
  const [exportingBundle, setExportingBundle] = useState(false);
  const bundleExportLock = useRef(false);
  const clearPackageSelection = () => {
    setSelectedCertificateIds([]);
    setSelectedRegulationIds([]);
  };
  const exitPackageExportMode = () => {
    clearPackageSelection();
    setSelectionMode(null);
  };

  return {
    exportingBundle,
    handleSaveAttachment: async (recordKind: AttachmentRecordKind, recordId: number, attachment?: RecordAttachment) => {
      try {
        const destination = await api.saveAttachment(recordKind, recordId, attachment
          ? { attachmentId: attachment.id, filePath: attachment.file_path }
          : undefined);
        if (destination) notify("success", "附件已另存为", destination, 6500);
      } catch (error) {
        notify("error", "附件另存为失败", formatApiError(error));
      }
    },
    handleExportCertificateBundle: async (certificate: Certificate, mode: CertificateBundleExportMode = "files") => {
      if (certificate.id === undefined || bundleExportLock.current) return;
      bundleExportLock.current = true;
      setExportingBundle(true);
      try {
        setLoading(true);
        const report = await api.exportCertificateBundle(certificate.id, mode);
        if (!report) return;
        const missing = mode === "files" && (report.missing_attachments.length > 0 || report.certificates_without_attachments > 0);
        const title = mode === "list" ? "整套证书清单导出成功" : "整套证书归档包导出成功";
        const summary = mode === "list" ? `清单包含 ${report.certificates_exported} 条证书。` : `证书 ${report.certificates_exported} 条，附件 ${report.attachments_exported} 个。`;
        const missingText = report.missing_attachments.length ? `\n缺件：${report.missing_attachments.join("、")}` : "";
        const unuploadedText = mode === "files" && report.certificates_without_attachments > 0
          ? `\n未上传附件的证书 ${report.certificates_without_attachments} 条，已保留清单记录。` : "";
        notify(missing ? "warning" : "success", missing ? "已导出，存在缺件" : title,
          `${summary}\n文件：${report.package_path}${missingText}${unuploadedText}`, missing ? 10000 : 7000);
      } catch (error) {
        notify("error", mode === "list" ? "整套证书清单导出失败" : "整套证书归档包导出失败", String(error));
      } finally {
        setLoading(false);
        bundleExportLock.current = false;
        setExportingBundle(false);
      }
    },
    toggleCertificateSelection: (id?: number) => {
      if (!id) return;
      setSelectedCertificateIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
    },
    toggleRegulationSelection: (id?: number) => {
      if (!id) return;
      setSelectedRegulationIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
    },
    toggleVisibleCertificates: () => setSelectedCertificateIds((current) => allVisibleCertificatesSelected
      ? current.filter((id) => !visibleCertificateIds.includes(id))
      : Array.from(new Set([...current, ...visibleCertificateIds]))),
    toggleVisibleRegulations: () => setSelectedRegulationIds((current) => allVisibleRegulationsSelected
      ? current.filter((id) => !visibleRegulationIds.includes(id))
      : Array.from(new Set([...current, ...visibleRegulationIds]))),
    clearPackageSelection,
    enterPackageExportMode: () => setSelectionMode("export"),
    enterBatchDeleteMode: () => setSelectionMode("delete"),
    exitPackageExportMode,
    handleExportSelectionPackage: async () => {
      if (selectedCertificateIds.length + selectedRegulationIds.length === 0) {
        notify("warning", "尚未选择导出内容", "请先勾选至少一条证书或法规。");
        return;
      }
      try {
        const destination = await api.selectExportPackageFile();
        if (!destination) return;
        setLoading(true);
        const report = await api.exportSelectionPackage(destination, selectedCertificateIds, selectedRegulationIds);
        const missingText = report.missing_attachments.length ? `\n缺失附件未打包：${report.missing_attachments.join("、")}` : "";
        notify("success", "分享包导出成功", `证书 ${report.certificates_exported} 条，年审记录 ${report.annual_review_records_exported} 条，法规 ${report.regulations_exported} 条，附件 ${report.attachments_exported} 个。\n文件：${report.package_path}${missingText}`, 7000);
        exitPackageExportMode();
      } catch (error) {
        notify("error", "分享包导出失败", String(error));
      } finally {
        setLoading(false);
      }
    },
    handleExportCertificateRelations: async (certificate: Certificate) => {
      if (typeof certificate.id !== "number") {
        notify("error", "无法导出关系表", "证书 ID 缺失。");
        return;
      }
      try {
        const destination = await api.selectExportRelationCsvFile(certificate.name);
        if (!destination) return;
        setLoading(true);
        notify("success", "关系表导出成功", await api.exportCertificateRelationCsv(certificate.id, destination), 6500);
      } catch (error) {
        notify("error", "关系表导出失败", String(error));
      } finally {
        setLoading(false);
      }
    },
    handleExportCertificateLedger: async () => {
      if (filteredCertificateIds.length === 0) {
        notify("warning", "没有可导出的证书", "请调整当前筛选条件。");
        return;
      }
      try {
        const destination = await api.selectExportCertificateLedgerCsvFile();
        if (!destination) return;
        setLoading(true);
        const exportedPath = await api.exportCertificateLedgerCsv(filteredCertificateIds, destination);
        notify("success", "证书台账导出成功", `共导出 ${filteredCertificateIds.length} 条证书。\n文件：${exportedPath}`, 7000);
      } catch (error) {
        notify("error", "证书台账导出失败", String(error));
      } finally {
        setLoading(false);
      }
    },
    handleImportPackage: async () => {
      try {
        const packagePath = await api.selectImportPackageFile();
        if (!packagePath) return;
        setLoading(true);
        const report = await api.importPackageIncremental(packagePath);
        notify("success", "增量导入完成", formatImportReport(report), 8500);
        clearPackageSelection();
        await fetchData();
        await refreshCertificateNumberConflicts();
      } catch (error) {
        notify("error", "增量导入失败", String(error));
      } finally {
        setLoading(false);
      }
    },
  };
}
