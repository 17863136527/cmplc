import { useState, type Dispatch, type DragEvent, type SetStateAction } from "react";
import { api, stagePendingFile } from "../api";
import type { CertificateFormState } from "../domain/certificateForm";
import type { RegulationFormState } from "../components/RegulationFormModal";
import type { ToastKind } from "../components/ToastViewport";

type Notify = (kind: ToastKind, title: string, detail?: string, duration?: number) => void;
type AttachmentTarget = "certificate" | "regulation";

type AttachmentInputOptions = {
  showCertificateForm: boolean;
  showRegulationForm: boolean;
  setCertificateForm: Dispatch<SetStateAction<CertificateFormState>>;
  setRegulationForm: Dispatch<SetStateAction<RegulationFormState>>;
  notify: Notify;
};

export function useAttachmentInput({
  setCertificateForm,
  setRegulationForm,
  notify,
}: AttachmentInputOptions) {
  const [isDraggingCert, setIsDraggingCert] = useState(false);
  const [isDraggingReg, setIsDraggingReg] = useState(false);

  const applyFile = (target: AttachmentTarget, file: File) => {
    const update = { temp_src_path: stagePendingFile(file), file_name: file.name };
    if (target === "certificate") {
      setCertificateForm((current) => ({ ...current, ...update }));
      setIsDraggingCert(false);
      return;
    }
    setRegulationForm((current) => ({ ...current, ...update }));
    setIsDraggingReg(false);
  };

  const selectFile = (target: AttachmentTarget) => {
    const input = document.createElement("input");
    input.type = "file";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) applyFile(target, file);
    };
    input.click();
  };

  const handleDrop = (target: AttachmentTarget, event: DragEvent) => {
    event.preventDefault();
    if (target === "certificate") setIsDraggingCert(false);
    else setIsDraggingReg(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) {
      notify("warning", "无法读取拖拽文件", "请改用文件选择按钮添加附件。");
      return;
    }
    applyFile(target, file);
  };

  return {
    isDraggingCert,
    isDraggingReg,
    handleOpenFile: async (filePath: string | null) => {
      if (!filePath) return;
      try {
        await api.openAttachment(filePath);
      } catch (error) {
        notify("error", "打开文件失败", String(error));
      }
    },
    handleSelectFileForCert: () => selectFile("certificate"),
    handleSelectFileForReg: () => selectFile("regulation"),
    handleDragOverCert: (event: DragEvent) => {
      event.preventDefault();
      setIsDraggingCert(true);
    },
    handleDragLeaveCert: () => setIsDraggingCert(false),
    handleDropCert: (event: DragEvent) => handleDrop("certificate", event),
    handleDragOverReg: (event: DragEvent) => {
      event.preventDefault();
      setIsDraggingReg(true);
    },
    handleDragLeaveReg: () => setIsDraggingReg(false),
    handleDropReg: (event: DragEvent) => handleDrop("regulation", event),
  };
}
